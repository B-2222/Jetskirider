// Jet ski rigid-body physics. Pure JS (no three.js) so it can be tested headless.
//
// Body frame:  +X forward (bow), +Y up, +Z starboard (right).
// The origin is the centre of mass, level with the bond line, 40% of the hull
// length ahead of the transom.
//
// Model summary
//  - 6-DOF rigid body, quaternion orientation.
//  - Hull sampled at 11 points. Each wet point produces buoyancy, heave
//    damping, slam, planing lift, longitudinal drag and a tyre-like lateral
//    "grip" force that saturates and breaks loose (that is the powerslide).
//  - Because grip is produced per point, the centre of lateral resistance
//    moves with attitude: bow planted -> the stern whips round (180s);
//    bow high (trim up / wheelie) -> loose, flat slides.
//  - The jet pump thrust acts at the steering nozzle along the nozzle axis
//    (steer yaw + trim pitch). No water at the intake grate = no thrust.

import { clamp, smoothstep, damp, sign } from './util.js';

const G = 9.81;
// stand-ups: how much faster than its normal rate a rider can tuck a flip or
// roll to get it round before a smaller jump comes down
const TUCK = 1.4;
// stand-ups: extra height (in hull lengths) a flip or roll needs, because the
// bow, stern, pole and rider swing down below the hull as it goes round
const ROT_ALLOW = 0.22;
const SUB_MAX = 0.45; // depth at which a hull point counts as fully submerged
const ARM_K = 0.45;

function buildPoints(spec) {
  const L = spec.L;
  const B = spec.B;
  const sb = spec.sternBias;
  // A tunnel hull (an inflatable racing cat) rides on two tubes set wide
  // apart, the same distance apart from end to end, with nothing in the water
  // between them: the three points down the middle sit up under its floor,
  // carry little and grip nothing, and only touch when it slams.
  const tn = spec.tunnel;
  const P = [];
  const add = (x, y, z, w, wl, rocker, lift) => P.push({ x: x * L, y, z: z * B, w, wl, rocker, lift, deck: false });
  for (const s of [-1, 1]) {
    add(-0.35, -0.33, (tn ? tn.half : 0.33) * s, 0.11, 0.1 * sb, 0.0, 0.55);
    add(-0.13, -0.35, (tn ? tn.half : 0.36) * s, 0.12, 0.11 * sb, 0.0, 0.9);
    add(0.11, -0.35, (tn ? tn.half : 0.35) * s, 0.11, 0.13, 0.012, 1.5);
    add(0.34, -0.29, (tn ? tn.half : 0.26) * s, 0.08, 0.09, 0.075, 1.6);
  }
  const th = tn ? tn.h : 0, tw = tn ? 0.5 : 1, tg = tn ? 0 : 1;
  add(0.53, -0.12 + th, 0, 0.06 * tw, 0.08 * tg, 0.2, 1.6);
  add(-0.24, -0.42 + th, 0, 0.06 * tw, 0.08 * sb * tg, 0.0, 0.8);
  add(0.18, -0.42 + th, 0, 0.04 * tw, 0.16 * tg, 0.02, 1.5);
  let sw = 0;
  let swl = 0;
  for (const p of P) {
    sw += p.w;
    swl += p.wl;
  }
  for (const p of P) {
    p.w /= sw;
    p.wl /= swl;
  }
  // Deck points: only float the hull when it is upside down.
  for (const [x, z] of [
    [0.3, 0],
    [-0.2, 0.3],
    [-0.2, -0.3],
  ]) {
    P.push({ x: x * L, y: 0.42, z: z * B, w: 0.3, wl: 0, rocker: 0, lift: 0, deck: true });
  }
  return P;
}

export class SkiPhysics {
  constructor(spec, world) {
    this.world = world;
    this.setSpec(spec);
    // a line out: { kind: 'anchor', x, z, rode } holds the bow on an anchor;
    // { kind: 'raft', x, z, yaw } holds the hull alongside another boat
    this.moor = null;
    // a push (m/s² world x/z) while the hull sits on the sand: shoving off
    this.shove = null;
    this.px = 0;
    this.py = 0;
    this.pz = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.qx = 0;
    this.qy = 0;
    this.qz = 0;
    this.qw = 1;
    this.wx = 0;
    this.wy = 0;
    this.wz = 0;
    this.ctrl = { throttle: 0, brake: 0, steer: 0, lean: 0, trimCmd: 0, trick: 0 };
    this.subT = 0; // stand-up: how long the nose has been buried
    this.bs = null; // a tinny up on its stern (bashStep)
    this.superman = 0; // sit-down: rider stretched out behind the ski in the air (0..1)
    this.airOkS = false; // stand-up: this flight is long enough to stretch out
    this.airOkF = false; // stand-up: ... and long enough to flip or roll
    this.airDriven = false; // stand-up: the rider threw a rotation this flight
    // admin fun extras: lighter gravity in the air, more pump for everyone
    this.fun = { lowGrav: 0, turbo: 1 };
    // wave-riding help (0..1): the game turns it up in the wave zone. It keeps
    // the deck up against the face the water makes and softens the shove of
    // the whitewater, so a wave can be ridden without being rolled over.
    this.assist = 0;
    this.wobble = 1; // stand-up: which way, and how much, this flip drifts off square
    this.roll0 = 0;
    this.airLeft = 0; // predicted time to touchdown, s
    this.airLeftRot = 0; // stand-up: the same, leaving room to go round
    this.predT = 0;
    // time a flip or roll needs, fully tucked, to get round far enough to ride
    // away (~300°)
    this.trickNeed = spec.standup ? 6.0 / (spec.flipRate * TUCK) + 0.12 : 99;
    this.airEnd = 0; // predicted touchdown, in seconds of air time
    this.airPitch = 0; // pitch and roll turned this flight, rad
    this.airRoll = 0;
    this._sf = {};
    this.trim = 0; // -1 (bow down) .. +1 (bow up)
    this.steerAngle = 0;
    this.rpmN = 0.1;
    this.pumpLoad = 1;
    this.boost = 0; // turbo boost 0..1 (turbo skis only)
    this.als = false; // rolling anti-lag switched on
    this.alsT = 0;
    this.lcArmed = false; // launch control: on the line, revs held
    this.lcLaunch = 0; // seconds of managed launch left
    this.lcTrimSave = 0;
    this.leanIn = 0;
    this.powLag = 0;
    this.fhx = 1;
    this.fhz = 0;
    this.time = 0;
    this.frozen = false;
    this._s = {};
    this._n = { x: 0, y: 1, z: 0 };
    const n = this.points.length;
    this.ptPos = new Float32Array(n * 3);
    this.ptVel = new Float32Array(n * 3);
    this.ptDepth = new Float32Array(n);
    this.tele = {
      speed: 0, u: 0, v: 0, slip: 0, pitch: 0, roll: 0, yawRate: 0,
      airborne: false, airTime: 0, wet: 0, ground: 0, tuck: 0,
      pumpLoad: 1, nozzleDepth: 0.1, exposure: 0, thrustN: 0, rpmN: 0.1,
      jetSpeed: 0, trimAngle: 0, steerAngle: 0, impact: 0, reverse: 0,
      fx: 1, fy: 0, fz: 0, ux: 0, uy: 1, uz: 0, rx: 0, ry: 0, rz: 1,
      nozzle: { x: 0, y: 0, z: 0 },
      jetDir: { x: -1, y: 0, z: 0 },
      nozzleVel: { x: 0, y: 0, z: 0 },
      waterAtNozzle: 0,
      gLat: 0, gLong: 0,
    };
  }

  setSpec(spec) {
    this.spec = spec;
    this.points = buildPoints(spec);
    this.m = spec.mass;
    // Water forces scale with hull size, not with mass, so a heavy ski sits
    // deeper, reacts slower and stays planted while a light one skips around.
    this.mh = 300 * (spec.L * spec.B) / (2.79 * 1.18);
    this.Ix = spec.mass * Math.pow(spec.B * 0.34, 2); // roll
    this.Iy = spec.mass * Math.pow(spec.L * 0.27, 2); // yaw
    this.Iz = spec.mass * Math.pow(spec.L * 0.265, 2); // pitch
    const light = spec.style === 'spark';
    this.leanRate = spec.leanRate ?? (light ? 1.5 : 0.7); // how fast the rider can roll the hull onto its side
    this.unhook = spec.unhook ?? (light ? 0.28 : 0.36); // grip left once the V is out of the water
    this.carve = spec.carve ?? (light ? 1.0 : 0.95); // full-lock demand as a fraction of grip
    this.hopK = spec.hop ?? (light ? 1 : 0.5);
    // a stand-up's pump sits much closer to its (high, rider-heavy) centre of mass
    this.nozzleL = { x: -0.4 * spec.L, y: spec.standup ? -0.12 : -0.245, z: 0 };
    this.intakeL = { x: -0.17 * spec.L, y: -0.45, z: 0 };
    // Quadratic drag solved so that thrust == drag at the rated top speed.
    this.vFree = spec.top * 1.06;
    const tTop = spec.thrust * (1 - 0.78 * Math.pow(spec.top / this.vFree, 2));
    this.dragQ = (tTop - 0.45 * spec.top * spec.top) / (spec.top * spec.top) / spec.mass;
    this.dragK = 1;
    // Boats: a bigger hull carries more per square metre, and the "nozzle" is
    // the propeller on the outboard's (or drive's) lower unit, behind the
    // transom and below the hull. Its depth decides whether it bites or
    // ventilates.
    if (spec.boat) {
      this.mh *= spec.hullK || 1;
      if (spec.drive === 'jet') {
        // a jet boat: water in through the intake under the hull, out of the
        // nozzle at the transom, right at the waterline (like a jet ski)
        this.nozzleL = { x: -0.5 * spec.L - 0.3, y: -0.18, z: 0 };
        this.intakeL = { x: -0.32 * spec.L, y: -0.42, z: 0 };
      } else {
        this.nozzleL = { x: -0.5 * spec.L - (spec.propX ?? 0.7), y: spec.propY ?? -0.62, z: 0 };
        this.intakeL = { x: this.nozzleL.x, y: this.nozzleL.y, z: 0 };
      }
    }
    if (this.ptPos && this.ptPos.length !== this.points.length * 3) {
      this.ptPos = new Float32Array(this.points.length * 3);
      this.ptVel = new Float32Array(this.points.length * 3);
      this.ptDepth = new Float32Array(this.points.length);
    }
  }

  // the start of it: the stern digs in and the water running under the hull
  // throws the bow up, harder the faster it is going, and off a slam (it is
  // bouncing up already)
  bashKick(b, th, w) {
    // (goMax: past that speed a cat's kick stops growing, the wind does the rest)
    const rate = this.spec.bash.kick * Math.sqrt(Math.min(b.go, this.spec.bash.goMax ?? 9)) * (b.popK > 1 ? 1.24 + 0.2 * (b.popK - 1) : 1);
    return clamp(16 * (rate - w), 0, 20) * smoothstep(0, 0.06, b.t) * smoothstep(0.7, 0.45, b.t) * smoothstep(0.42, 0.24, th);
  }

  // How a boat stood on its stern swings, in rad/s² (bow up +). It turns
  // about the bottom edge of its transom, which stays at the water:
  //   weight  the centre of mass is `r` up the hull from that edge and `h` off
  //           the bottom, so it pulls the bow down until r cos = h sin, about
  //           72 degrees, the balance point; past that it goes over backwards
  //   motor   the prop pushes along the hull a little below that edge, which
  //           lifts the bow: on the gas it balances nearer 60
  //   water   what still runs under the tail props it up, less as it stands
  //   driver  can only lean back or forward and work the gas, so the boat has
  //           to be near its balance already for them to keep it there
  //   way     a boat that slows down throws its weight, and its bow, forward
  // (measured off film: up to 65 degrees in a second, over the top and down
  // again in about half of one, the stern in the water all the way)
  //   wind    (a tunnel hull only) stood up, the whole floor between its tubes
  //           faces the wind, which pushes on the middle of it: `air`, in
  //           m/s². Fast enough and that is more than its crew can lean
  //           against, and it goes over backwards
  bashSwing(b, th, w, push, slow, air = 0) {
    const B = this.spec.bash;
    const L = this.spec.L, r = 0.28 * L, h = 0.35, q = r * r + h * h + 0.055 * L * L;
    const s = Math.sin(th), c = Math.cos(th);
    let a = (-G * (r * c - h * s) + push * (0.25 + 0.12 * Math.max(this.trim, 0)) + air * 0.5 * L) / q - 0.35 * w;
    if (b.st === 'up') {
      a += 2.6 * Math.min(b.go, B.goMax ?? 9) * (1 - smoothstep(0.2, 1.0, th)) + this.bashKick(b, th, w);
      // (a cat's crew are on it from much lower: at speed it balances low)
      a += clamp(9 * (b.want - th) - 4.5 * w, -(B.back ?? 1.7), 0.7 + 0.7 * b.hold) * (this.spec.tunnel ? smoothstep(0.16, 0.4, th) : smoothstep(0.55, 0.9, th));
      // too slow for the water to carry it: the stern sinks and it is over
      a -= 3 * (1 - b.sup) * smoothstep(0.5, 0.8, th);
    } else if (b.st === 'over') a -= (slow * (r * s + h * c)) / q; // (nobody is holding it now)
    else a -= (B.down ?? 0.4) + (this.ctrl.lean > 0.3 ? 1.2 : 0) + (slow * (r * s + h * c)) / q;
    return a;
  }

  // A racing cat's crew, saving it. Well below its blow-over speed
  // (tunnel.blow, m/s) one of them always gets forward in time to stop the bow
  // standing on end, however the button is mashed; a little above it nobody
  // can, and it goes over. (An angular acceleration, nose down; the speed is
  // the one it had with its nose down.)
  crewCatch(th, w) {
    const A = this.spec.tunnel;
    const can = smoothstep(A.blow * 1.08, A.blow * 0.92, this.tunV ?? 0) * smoothstep(0.87, 1.15, th);
    return can > 0 ? A.crew * can * clamp(6 * (th - 0.87) + 5 * w, 0, 14) : 0;
  }

  // Where a tunnel hull stood on its stern balances at `v` m/s: its weight
  // pulling the bow down against the wind on its floor and half its motor's
  // push. Steep when it is slow, lower and lower the faster it goes (65
  // degrees at 30 km/h, 46 at 80, 25 flat out); above that angle the wind is
  // winning, and the crew can only lean against so much of it.
  windBalance(v) {
    const sp = this.spec, A = sp.tunnel, L = sp.L, r = 0.28 * L, h = 0.35;
    const kw = A.k * A.c1 * v * v * 0.5 * L, kp = 0.5 * (sp.thrust / sp.mass) * (sp.bash.push ?? 1) * 0.25;
    let lo = 0.1, hi = 1.25;
    for (let i = 0; i < 9; i++) {
      const th = (lo + hi) / 2;
      if (G * (r * Math.cos(th) - h * Math.sin(th)) > kw * Math.sin(th) + kp) lo = th;
      else hi = th;
    }
    return (lo + hi) / 2;
  }

  reset(x, z, yaw = 0) {
    this.px = x;
    this.pz = z;
    this.world.sample(x, z, this.time, this._s);
    this.py = Math.max(this._s.water, this._s.ground) + 0.2;
    this.vx = this.vy = this.vz = 0;
    this.wx = this.wy = this.wz = 0;
    this.qx = 0;
    this.qz = 0;
    this.qy = Math.sin(yaw / 2);
    this.qw = Math.cos(yaw / 2);
    this.steerAngle = 0;
    this.rpmN = 0.1;
    this.tele.airTime = 0;
    this.airOkS = this.airOkF = this.airDriven = false;
    this.airLeft = 0;
    this.airHeld = null;
    this.bs = null;
    this.frozen = false;
  }

  // ---- tinny bashing -------------------------------------------------------
  // A light tin boat with too much motor. Pull back with some way on and the
  // stern digs in, the bow is thrown up and the boat runs along on its transom
  // for as long as there's gas, way and balance: a 40 pushes nearly as hard as
  // the boat weighs and can hold it there, a 15 cannot and it comes down when
  // the way runs out. Let go (or ease the gas) and it pivots down flat on its
  // belly; pull back again on the bounce and the next one goes up harder: that
  // rhythm is the bashing.
  //
  // This works out what the driver is doing with it; bashSwing and step() have
  // the forces. bs.st: 'flat' | 'up' | 'drop'; bs.up 0..1 how far it is stood up;
  // bs.want the angle it is held at; bs.lean which way it is tipping (rad,
  // right side down +); bs.chain bounces in a row, timed off the slam.
  bashStep(dt, th, wPitch, wet, air, ucm, power, sN) {
    const sp = this.spec, B = sp.bash, c = this.ctrl, T = this.tele;
    const b = this.bs || (this.bs = { st: 'flat', t: 0, up: 0, want: 0, lean: 0, chain: 0, since: 9, dropT: 0, top: 0, go: 0, sup: 1, hold: 0, edge: 0, popK: 0, held: 0, off: 0, dry: 0, upT: 0, seed: 0.37 });
    b.t += dt;
    b.since += dt;
    b.up = smoothstep(0.4, 0.8, th);
    b.sup = smoothstep(3.5, 6.5, ucm); // how well the water carries it
    b.hold = c.throttle > 0.5 ? 1 : 0;
    const spd = Math.abs(ucm);
    const pull = c.lean < -0.3;
    if (!pull) b.held = 0;
    const drive = clamp(power * 1.25, 0, 1);
    // how steep it will go: hardly at all standing still, all the way with a
    // bit of way on; and only as far as the gas holds it
    const way = smoothstep(2.2, 6.5, b.st === 'up' ? spd + 2.2 : spd);
    if (b.st === 'flat') {
      if (!pull) b.spent = false;
      if (pull && !b.spent && !air && ucm > 1 && c.throttle > 0.15) {
        // on the bounce: the hull is still coming back up from the slam
        const timed = b.since < 0.62 && b.held < 0.9;
        b.chain = timed ? Math.min(b.chain + 1, 99) : way > 0.6 ? 1 : 0;
        b.st = 'up';
        b.t = b.upT = 0;
        b.top = 0;
        b.lean *= 0.3;
        // which way it wants to fall this time
        b.seed = (b.seed * 7.13 + 0.381) % 1;
        b.go = Math.min((ucm / 14.5) ** 2, 1.2);
        b.popK = 1 + 0.22 * Math.min(b.chain - 1, 4);
        if (way > 0.6) T.dig = Math.max(T.dig || 0, 0.55 + 0.12 * Math.min(b.chain, 5));
      }
    }
    if (pull) b.held += dt;
    b.dry = air && this.pumpLoad < 0.4 ? b.dry + dt : 0; // clean out of the water, motor and all
    // a cat with the wind under its floor: once it is past straight up nobody
    // gets it back, and it goes over on to its back
    if (sp.tunnel && b.st !== 'over' && th > 1.5 && T.fy > 0.6) {
      b.st = 'over';
      b.t = 0;
      b.chain = 0;
      b.lost = true;
      T.lost = 1;
      T.blown = 1;
    }
    if (b.st === 'up') {
      b.top = Math.max(b.top, th);
      const stood = th > 0.62;
      if (stood) b.upT += dt;
      const steep = Math.min(B.hold + B.step * Math.max(0, Math.min(b.chain, 5) - 1), B.max);
      // (it rocks a little on its stern: nobody holds one dead still)
      const rock = 0.045 * Math.sin(b.t * 3.7) + 0.03 * Math.sin(b.t * 6.1 + 1);
      b.want = (steep + rock) * (0.3 + 0.7 * way) * (0.42 + 0.58 * smoothstep(0.1, 0.8, drive));
      // (a cat's crew hold it where the wind lets them: lower the faster it goes)
      if (sp.tunnel) b.want = Math.min(b.want, this.windBalance(spd) - (B.under ?? 0.05) + rock);
      // balance: a boat stood on its transom falls to one side sooner or later,
      // slowly at first; steer against it. (A bigger bounce is harder to hold.)
      if (stood) {
        const slip = B.tip * (0.25 + 1.15 * smoothstep(0.6, 6, b.upT) + 0.05 * Math.min(b.chain, 6));
        const push = (b.seed < 0.5 ? -1 : 1) * 0.05 + 0.05 * Math.sin(b.t * 1.7 + b.seed * 6);
        b.lean += (slip * b.lean + push + sN * 0.95) * dt;
        b.lean = clamp(b.lean, -1.2, 1.2);
      } else b.lean = damp(b.lean, sN * 0.12, 0.3, dt);
      const lost = Math.abs(b.lean) > 0.72;
      // let go, off the gas, run out of way, or tipped off it
      if (!pull) b.off += dt;
      else b.off = 0;
      // (or it is on its way down whatever the driver does)
      const going = wPitch < -0.35 && b.top > 0.55 && th < b.top - 0.2;
      // (no way on, so it never came up: let go and try again)
      if (b.t > 1.3 && th < 0.3) b.spent = true;
      if (b.off > 0.07 || lost || going || b.spent || c.throttle < 0.12 && th > 0.4 || (b.t > 1 && spd < 2.2 && th > 0.5) || b.dry > 0.35) {
        b.st = th > 0.5 ? 'drop' : 'flat';
        b.t = b.dropT = 0;
        b.from = Math.max(th, 0);
        if (lost) {
          b.lost = true;
          b.chain = 0;
          T.lost = 1;
        }
        if (b.st === 'flat') b.since = 9;
      }
    } else if (b.st === 'drop') {
      b.dropT += dt;
      b.lean = damp(b.lean, 0, b.lost ? 0.5 : 0.22, dt);
      // caught again before it is down: straight back up (no bounce to use)
      if (pull && b.held < 0.05 && th > 0.6 && !b.lost) {
        b.st = 'up';
        b.t = 0.5;
        b.off = 0;
      } else if (th < 0.2 && (wet > 0.35 || b.dropT > 1.4)) {
        // down flat: the slam, harder from higher and with the weight forward
        const hit = clamp((b.from - 0.3) / 0.8, 0, 1.2) * (0.75 + 0.05 * Math.max(0, -wPitch) * 2) * (c.lean > 0.3 ? 1.3 : 1) * (B.soft ?? 1);
        T.slam = Math.max(T.slam || 0, hit);
        b.slam = hit;
        b.since = 0;
        // (pulling a touch early still counts as on the bounce)
        if (b.held < 0.3) b.held = 0;
        b.lost = false;
        b.st = 'flat';
        b.t = 0;
      }
    } else if (b.st === 'over') {
      b.lean = damp(b.lean, 0, 0.3, dt);
      // on its back (the bow now points the other way), or it never went
      if (th < 0.25 || b.t > 3) {
        b.lost = false;
        b.st = 'flat';
        b.t = 0;
        b.since = 9;
      }
    }
    T.stand = b.st === 'up' && th > 0.62 ? b.upT : 0;
    T.bash = b.chain;
    T.standLean = b.lean;
    T.up = b.up;
    return b;
  }

  // Stand-ups: the rate to throw a flip at, with `togo` radians still to turn.
  // Normally the ski's own rate; on a smaller jump the rider tucks tighter
  // (up to TUCK times faster) to get round before the predicted touchdown.
  tuckRate(base, togo) {
    if (togo <= 0) return base;
    const left = this.airEnd - this.tele.airTime;
    return clamp((togo * 0.95) / Math.max(left - 0.1, 0.05), base, base * TUCK);
  }

  // Seconds until a ski flying from here (ballistic) touches water or ground.
  // lowOff = height of the centre of mass above the lowest point of the hull.
  flightLeft(t, lowOff) {
    const o = this._sf;
    for (let s = 0.05; s <= 2.4; s += 0.05) {
      const y = this.py + this.vy * s - 0.5 * G * s * s - lowOff;
      this.world.sample(this.px + this.vx * s, this.pz + this.vz * s, t + s, o);
      if (y < Math.max(o.water, o.ground)) return s;
    }
    return 2.4;
  }

  get yaw() {
    return Math.atan2(-this.fhz, this.fhx);
  }

  step(dt) {
    if (this.frozen) return;
    const sp = this.spec;
    const m = this.m;
    const c = this.ctrl;
    const T = this.tele;
    this.time += dt;
    const t = this.time;

    // --- basis vectors -----------------------------------------------------
    const qx = this.qx, qy = this.qy, qz = this.qz, qw = this.qw;
    const fx = 1 - 2 * (qy * qy + qz * qz), fy = 2 * (qx * qy + qw * qz), fz = 2 * (qx * qz - qw * qy);
    const ux = 2 * (qx * qy - qw * qz), uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz + qw * qx);
    const rx = 2 * (qx * qz + qw * qy), ry = 2 * (qy * qz - qw * qx), rz = 1 - 2 * (qx * qx + qy * qy);
    // horizontal heading; when the hull is near vertical keep the last good one
    let fl = Math.hypot(fx, fz);
    if (fl > 0.25) {
      const s = uy >= -0.2 ? 1 : 1;
      this.fhx = (fx / fl) * s;
      this.fhz = (fz / fl) * s;
    } else {
      // derive heading from the up vector (tail-stand): heading is opposite to
      // where the deck faces horizontally.
      const ul = Math.hypot(ux, uz);
      if (ul > 0.3) {
        const sgn = fy > 0 ? -1 : 1;
        this.fhx = (ux / ul) * sgn;
        this.fhz = (uz / ul) * sgn;
      }
    }
    if (sp.bash && uy > 0) {
      // a boat standing on its stern: the bow points at the sky, so take the
      // heading from the thwarts (it holds at any pitch, and however it tips)
      const rl = Math.hypot(rx, rz);
      if (rl > 0.25) {
        this.fhx = rz / rl;
        this.fhz = -rx / rl;
      }
    }
    const fhx = this.fhx, fhz = this.fhz;
    const rhx = -fhz, rhz = fhx; // right, horizontal
    const upright = smoothstep(0.0, 0.5, uy);

    // --- launch control -----------------------------------------------------
    // Brake + gas at a standstill: the brake gate sits in neutral and the engine
    // holds launch revs on the two-step. Let go of the brake to launch: the
    // gate lifts with the revs already up (and boost built on a turbo), and
    // the trim is held bow-down until the hull is on the plane.
    const spdNow = Math.hypot(this.vx, this.vz);
    if (sp.launchControl && c.brake > 0.5 && c.throttle > 0.5 && (spdNow < 2 || this.lcArmed)) {
      if (!this.lcArmed) this.lcTrimSave = this.trim;
      this.lcArmed = true;
      this.lcLaunch = 0;
    } else if (this.lcArmed) {
      this.lcArmed = false;
      if (c.throttle > 0.5 && c.brake <= 0.5) this.lcLaunch = 3.2;
    }
    if (this.lcLaunch > 0) {
      this.lcLaunch -= dt;
      if (c.throttle < 0.3 || spdNow > sp.top * 0.7) this.lcLaunch = 0;
    }
    // stand-ups have no reverse: the lever only cuts the throttle
    const brake = this.lcArmed || sp.standup ? 0 : c.brake;
    // --- actuators ----------------------------------------------------------
    this.steerAngle = damp(this.steerAngle, c.steer * sp.steerMax, 0.045, dt);
    // (a boat's power trim is slower: hold the switch and the outboard
    // creeps up or down, the last part of its travel is the tilt)
    this.trim = sp.standup ? 0 : clamp(this.trim + c.trimCmd * dt * (sp.boat && sp.drive !== 'jet' ? (this.trim > 0.69 ? 0.2 : sp.trimRate ?? 0.55) : 1.6), -1, 1); // stand-ups have no trim
    if (this.lcArmed || this.lcLaunch > 1.4) this.trim = damp(this.trim, -1, 0.12, dt);
    else if (this.lcLaunch > 0) this.trim = damp(this.trim, this.lcTrimSave, 0.35, dt);
    const trimAngle = this.trim > 0 ? this.trim * sp.trimUp : this.trim * sp.trimDown;
    const delta = this.steerAngle;

    const thr = brake > 0.05 || (sp.standup && c.brake > 0.05) ? 0 : c.throttle;
    const demand = Math.max(thr, brake * 0.75);
    let rpmT = 0.11 + 0.89 * demand;
    if (this.lcArmed) rpmT = sp.launchRpm ?? 0.62;
    if (this.pumpLoad < 0.45 && demand > 0.15) rpmT = Math.min(1.05, rpmT + 0.3); // pump unloads, engine flares
    this.rpmN = damp(this.rpmN, rpmT, rpmT > this.rpmN ? 0.13 : 0.28, dt);
    let power = Math.pow(clamp((this.rpmN - 0.11) / 0.89, 0, 1), 1.7);
    {
      // throttle feathering near the tail-stand balance point
      const lim = (sp.bash && this.bs && this.bs.st === 'up' ? sp.bash.max + 0.15 : c.lean < 0 ? sp.wheelieMax : 0.5) + 0.12;
      power *= 0.12 + 0.88 * smoothstep(lim + 0.12, lim - 0.14, Math.asin(clamp(fy, -1, 1)) + 0.12 * (this.wx * rx + this.wy * ry + this.wz * rz));
    }
    // Turbo: power builds as the turbo spools. On the line the two-step and
    // anti-lag build boost before you go; rolling anti-lag keeps it up when
    // you lift, so the next stab of throttle hits straight away.
    let alsActive = false;
    if (sp.turbo) {
      const rf = clamp((this.rpmN - 0.11) / 0.89, 0, 1);
      let want = thr * smoothstep(0.25, 0.7, rf) * (0.5 + 0.5 * this.pumpLoad);
      if (this.lcArmed) want = 0.95;
      alsActive = this.lcArmed || (this.als && spdNow > 3 && thr < 0.4);
      if (alsActive && !this.lcArmed) {
        this.alsT += dt;
        want = Math.max(want, 0.82 * (1 - smoothstep(3, 4.5, this.alsT)));
      } else if (!this.lcArmed) this.alsT = 0;
      this.boost = damp(this.boost, want, want > this.boost ? 0.75 : 0.3, dt);
      power *= 0.5 + 0.5 * this.boost;
    } else this.boost = 0;

    // Throttle hit with the trim up: the jet is aimed at the sky, the stern
    // squats, the bow snaps up and the whole ski hops off the water.
    this.powLag = damp(this.powLag, power, 0.22, dt);
    const trimFrac = clamp(this.trim, 0, 1);
    const hop = Math.max(0, power - this.powLag) * trimFrac * this.hopK * this.pumpLoad;

    // Leaning in: holding full lock on the gas, the rider rolls the hull onto
    // its side. Once the V bottom comes out of the water the hull unhooks and
    // slides. Heavy skis take longer to tip; Shift (weight forward) helps.
    const rollNow = -Math.asin(clamp(ry, -1, 1));
    {
      // c.lean > 0 is the slide button: only then does the rider throw the
      // hull over. Without it the ski stays hooked up and carves.
      const want = c.lean > 0.5 && Math.abs(c.steer) > 0.3 && Math.hypot(this.vx, this.vz) > 4;
      const rate = want ? this.leanRate * (1 + trimFrac * 0.5) : -2.5;
      this.leanIn = clamp(this.leanIn + rate * dt, 0, 1);
    }
    const unhooked = this.leanIn * smoothstep(0.3, 0.65, Math.abs(rollNow)) * upright;
    // Carving (not sliding), the banked V and chine bite harder the more the
    // hull leans into the turn. Trim down plants the bow for more bite,
    // trim up lifts it and loosens the turn.
    const carveBite = (1 - this.leanIn) * smoothstep(0.04, 0.42, Math.abs(rollNow));
    const trimBite = 1 + 0.3 * Math.max(-this.trim, 0) - 0.22 * Math.max(this.trim, 0);
    // a stand-up's narrow hull rails even harder when it is leaned over
    const gripMul = (1 - (1 - this.unhook) * unhooked) * (1 + (sp.standup ? 1.4 : 0.9) * carveBite) * trimBite;

    let Fx = 0, Fy = -m * G, Fz = 0;
    let Tx = 0, Ty = 0, Tz = 0;
    const addForce = (ax, ay, az, bx, by, bz) => {
      // force (bx,by,bz) at world offset (ax,ay,az)
      Fx += bx; Fy += by; Fz += bz;
      Tx += ay * bz - az * by;
      Ty += az * bx - ax * bz;
      Tz += ax * by - ay * bx;
    };

    const ucm = this.vx * fhx + this.vz * fhz;
    const vcm = this.vx * rhx + this.vz * rhz;

    // --- hull points --------------------------------------------------------
    const S = this._s;
    const N = this._n;
    let wet = 0, groundN = 0, impact = 0, wetStern = 0, latCap = 0, lowY = 1e9;
    const pts = this.points;
    // (stood on its stern a tinny pushes water, it does not plane on it)
    const liftK = sp.bash && this.bs ? 1 - 0.72 * this.bs.up : 1;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const ox = p.x * fx + p.y * ux + p.z * rx;
      const oy = p.x * fy + p.y * uy + p.z * ry;
      const oz = p.x * fz + p.y * uz + p.z * rz;
      const wxp = this.px + ox, wyp = this.py + oy, wzp = this.pz + oz;
      const pvx = this.vx + this.wy * oz - this.wz * oy;
      const pvy = this.vy + this.wz * ox - this.wx * oz;
      const pvz = this.vz + this.wx * oy - this.wy * ox;
      this.world.sample(wxp, wzp, t, S);
      const depth = S.water - wyp;
      this.ptPos[i * 3] = wxp; this.ptPos[i * 3 + 1] = wyp; this.ptPos[i * 3 + 2] = wzp;
      this.ptVel[i * 3] = pvx; this.ptVel[i * 3 + 1] = pvy; this.ptVel[i * 3 + 2] = pvz;
      this.ptDepth[i] = depth;
      if (!p.deck && wyp < lowY) lowY = wyp;

      // solid ground / ramps
      const pen = S.ground - wyp;
      if (pen > 0 && !p.deck) {
        this.world.groundNormal(wxp, wzp, N);
        const vn = pvx * N.x + pvy * N.y + pvz * N.z;
        let fn = m * p.w * (900 * pen * N.y - 42 * vn);
        if (fn > 0) {
          fn = Math.min(fn, m * p.w * 400);
          const tx = pvx - N.x * vn, ty = pvy - N.y * vn, tz = pvz - N.z * vn;
          const tl = Math.hypot(tx, ty, tz);
          const fr = (-S.mu * fn) / Math.max(tl, 0.6);
          addForce(ox, oy, oz, N.x * fn + tx * fr, N.y * fn + ty * fr, N.z * fn + tz * fr);
          groundN += p.w;
        }
      }

      if (depth <= 0) continue;
      const sub = Math.min(depth / SUB_MAX, 1);
      const relVy = pvy - S.vy;
      if (p.deck) {
        addForce(ox, oy, oz, 0, m * p.w * (G * 3 * sub - 5 * relVy * sub), 0);
        continue;
      }
      wet += p.w * Math.min(1, depth / 0.12);
      if (p.x < 0) wetStern += p.w * Math.min(1, depth / 0.1);

      // buoyancy + heave damping + slam
      let fyp = G * 3.0 * sub - 8.5 * relVy * (0.35 + 0.65 * sub);
      if (relVy < 0) {
        fyp += 2.6 * relVy * relVy * (0.3 + 0.7 * sub);
        if (depth < 0.25 && -relVy > impact) impact = -relVy;
      }

      // planing lift
      // speed through the water (moving water on a breaking wave carries the hull)
      const curK = this.assist > 0 ? 1 - 0.5 * this.assist : 1;
      const wcx = (S.ux || 0) * curK, wcz = (S.uz || 0) * curK;
      const up = (pvx - wcx) * fhx + (pvz - wcz) * fhz;
      if (up > 0.5 && upright > 0.1) {
        const slope = -(S.nx * fhx + S.nz * fhz);
        let aoa = fy + p.rocker + 0.035 + slope * 0.8 * Math.min(1, 24 / up) - relVy / Math.max(up, 4);
        aoa = clamp(aoa, -0.05, 0.42);
        fyp += Math.min(1.05 * p.lift * up * Math.min(up, 13) * aoa * Math.sqrt(sub), 60) * upright * liftK;
      }
      addForce(ox, oy, oz, 0, this.mh * p.w * fyp, 0);

      // horizontal hydrodynamics (applied at CoM height: yaw torque only)
      const vp = (pvx - wcx) * rhx + (pvz - wcz) * rhz;
      const wetL = 0.3 + 0.7 * Math.sqrt(sub);
      let fu = -((sp.linDrag ?? 0.16) * up + this.dragQ * this.dragK * up * Math.abs(up)) * wetL * p.w * 0.82;
      if (up < 0) fu *= 1.7;
      const gripSub = Math.min(1, depth / 0.05);
      const vpk = 1.3 + 0.075 * Math.abs(ucm);
      const axs = Math.abs(vp / vpk);
      // tyre-like: builds to a peak, holds, then lets go progressively
      let g = axs < 1 ? (2 * axs) / (1 + axs * axs) : 1 - (1 - sp.slide) * smoothstep(1.2, 4.5, axs);
      const fl2 = -sign(vp) * (sp.grip * gripMul * g + 0.045 * vp * vp) * gripSub * p.wl;
      addForce(ox, 0, oz, fu * fhx * m, 0, fu * fhz * m);
      // Lateral force keeps only part of its yaw lever: enough for the centre
      // of lateral resistance to matter (planted bow = tail-happy) without
      // making the hull a weathervane.
      addForce(ox * ARM_K, 0, oz * ARM_K, fl2 * rhx * m, 0, fl2 * rhz * m);
      latCap += gripSub * p.wl;
    }
    wet = Math.min(wet * 1.15, 1);
    // (stood up, all that is in the water is the edge of the transom)
    if (sp.bash && this.bs) wet = Math.max(wet, 0.14 * this.bs.edge);
    wetStern = Math.min(wetStern * 2.2, 1);

    // --- jet pump -----------------------------------------------------------
    const il = this.intakeL;
    // Trimming an outboard out swings the lower unit up and aft: the prop
    // runs nearer the surface (more so on a high-mounted race setup)
    // (the top of the range is the tilt zone: the prop climbs right up to the surface)
    const prop = sp.boat && sp.drive !== 'jet';
    const rise = prop ? (Math.max(0, Math.min(this.trim, 0.7)) / 0.7) * (sp.propRise ?? 0.2) + (Math.max(0, this.trim - 0.7) / 0.3) * (sp.tiltRise ?? 0.42) : 0;
    const ily = il.y + rise;
    const ix = il.x * fx + ily * ux, iy = il.x * fy + ily * uy, iz = il.x * fz + ily * uz;
    this.world.sample(this.px + ix, this.pz + iz, t, S);
    // a prop bites by how deep it runs: near the surface it starts to suck
    // air down (ventilation), the revs flare and the thrust drops away
    // (surface drives are made to run half out of the water and keep biting)
    const pd = S.water - (this.py + iy);
    let load = prop ? (sp.surface ? smoothstep(-0.24, 0.06, pd) : smoothstep(-0.14, 0.2, pd)) : smoothstep(-0.07, 0.04, pd);
    // (an outboard barely moving with its prop near the surface sucks air
    // down and spins in froth: it throws water but hardly pushes. Under way
    // the flow keeps it biting, which is why a trimmed-out prop still drives)
    // (trimmed anywhere in its running range the prop is still well under
    // and drives the boat off, bow high; it is tilted up past that, with the
    // prop at the surface, that it only throws water. A tinny's short leg
    // froths sooner.)
    if (prop && sp.drive === 'outboard') {
      const flow = smoothstep(4, 13, Math.hypot(this.vx, this.vz));
      load = Math.min(load, flow + (1 - flow) * (sp.bash ? smoothstep(0.16, 0.42, pd) : smoothstep(0.0, 0.17, pd)));
    }
    if (S.ground > S.water - 0.06) load = 0;
    this.pumpLoad = damp(this.pumpLoad, load, load > this.pumpLoad ? 0.03 : 0.09, dt);

    const nl = this.nozzleL;
    const nly = nl.y + rise;
    const nx = nl.x * fx + nly * ux, ny = nl.x * fy + nly * uy, nz = nl.x * fz + nly * uz;
    this.world.sample(this.px + nx, this.pz + nz, t, S);
    const nozzleDepth = S.water - (this.py + ny);
    T.waterAtNozzle = S.water;

    const ct = Math.cos(trimAngle), st = Math.sin(trimAngle);
    const cd = Math.cos(delta), sd = Math.sin(delta);
    // direction the water leaves the nozzle (body frame): aft, up with trim,
    // and to the side the bars are turned.
    const jl = { x: -ct * cd, y: st, z: ct * sd };
    const jx = jl.x * fx + jl.y * ux + jl.z * rx;
    const jy = jl.x * fy + jl.y * uy + jl.z * ry;
    const jz = jl.x * fz + jl.y * uz + jl.z * rz;

    let thrust = 0;
    let reverse = 0;
    if (this.lcArmed) {
      // launch control: gate in neutral, no net thrust
      thrust = 0;
    } else if (brake > 0.05) {
      // brake: the reverse gate drops over the jet and throws it forward + down
      reverse = brake;
      const tr = sp.thrust * 0.62 * power * this.pumpLoad;
      const lim = ucm < -4 ? smoothstep(-7, -4, ucm) : 1;
      addForce(nx, ny, nz,
        (-fx * 0.92 + ux * 0.28 - rx * sd * 0.6) * tr * lim,
        (-fy * 0.92 + uy * 0.28 - ry * sd * 0.6) * tr * lim,
        (-fz * 0.92 + uz * 0.28 - rz * sd * 0.6) * tr * lim);
      thrust = tr;
    } else {
      const tb = this.fun.turbo;
      const top = sp.top * Math.sqrt(tb);
      // (a prop trimmed so far out that it sucks air slips: the revs go up
      // and the boat gives away some of its top speed for the rooster tail)
      const slipTop = prop && !sp.bash ? top * (1 - (sp.ventLoss ?? 0.12) * smoothstep(0.85, 0.3, this.pumpLoad)) : top;
      const fall = clamp(1 - 0.78 * Math.pow(Math.max(ucm, 0) / (this.vFree * Math.sqrt(tb)), 2), 0.1, 1) * smoothstep(slipTop * 1.07, slipTop * 0.97, ucm);
      // Net forward thrust falls away with boat speed, but the sideways and
      // vertical components come from deflecting the whole jet (gross
      // momentum flux), so steering and trim stay powerful at speed.
      const gross = sp.thrust * power * this.pumpLoad * tb;
      thrust = gross * fall;
      const a = -jl.x * thrust, b = -jl.y * gross * 0.85, d = -jl.z * gross * 0.8;
      addForce(nx, ny, nz, fx * a + ux * b, fy * a + uy * b, fz * a + uz * b);
      Fx += rx * d; Fy += ry * d; Fz += rz * d;
    }

    // --- the air under a tunnel hull -----------------------------------------
    // An inflatable racing cat is two tubes with a floor between them: a wing,
    // close to the water. Level and fast, the air rammed into the tunnel
    // carries part of the boat (c0), so it runs on less of its tubes. Let the
    // bow come up, or let it fall, and the whole floor meets the wind (c1):
    // flat out that is most of the boat's weight, and it pushes ahead of the
    // middle, so a nose that is rising keeps rising. That is why they float
    // off waves, come down on their tails, and blow over backwards.
    let airN = 0, airSa = 0;
    if (sp.tunnel) {
      const A = sp.tunnel;
      const va = Math.hypot(this.vx, this.vy, this.vz);
      // (how fast it was going the last time its nose was down: that decides
      // whether the crew can still save it, see crewCatch)
      if (fy < 0.5) this.tunV = va;
      if (va > 2) {
        // the air coming up into the floor (m/s), and along the hull bow first
        const vn = -(this.vx * ux + this.vy * uy + this.vz * uz);
        const vf = this.vx * fx + this.vy * fy + this.vz * fz;
        const sa = (airSa = vn / va); // the sine of the angle the floor meets it at
        // (the cushion needs the back of the tunnel shut by the water, and the bow into the wind)
        const cush = A.c0 * wetStern * smoothstep(1, 6, vf) * upright;
        airN = clamp(A.k * va * va * (cush + A.c1 * (sa > 0 ? sa : 0.3 * sa)), -0.5 * G, 1.6 * G);
        // nearly edge on it pushes well ahead of the middle, square on nearer to it
        const xa = sp.L * (A.arm - (A.arm - (A.aft ?? 0.08)) * Math.min(1, Math.abs(sa) * 1.5));
        addForce(fx * xa, fy * xa, fz * xa, ux * airN * m, uy * airN * m, uz * airN * m);
      }
    }
    T.airN = airN;

    // --- steering ----------------------------------------------------------
    // The deflected jet shoves the stern sideways and the hull hooks up and
    // carves. Hooked up, yaw rate follows the bars up to the grip limit; push
    // past it and the stern breaks loose and the ski rotates much faster
    // (powerslide). Off the throttle there is very little steering, exactly
    // like the real thing.
    const sN = delta / sp.steerMax;
    const yawRateR = -(this.wx * ux + this.wy * uy + this.wz * uz);
    // a tinny up on its stern: `up` hands the hull's own steering and banking
    // over to balancing it on its transom
    const th = sp.bash ? Math.atan2(fy, uy) : 0; // true pitch, past straight up too
    const bs = sp.bash ? this.bashStep(dt, th, this.wx * rx + this.wy * ry + this.wz * rz, wet, wet < 0.02 && groundN < 0.02, ucm, power, sN) : null;
    const up = bs && uy > -0.2 ? bs.up : 0;
    {
      const jetFrac = Math.sqrt(power * this.pumpLoad) * (brake > 0.05 ? 0.6 : 1) * (this.lcArmed ? 0 : 1);
      const au = Math.abs(ucm);
      const spdH = Math.hypot(this.vx, this.vz);
      // trim down plants the bow and tightens the line; trim up frees it
      const trimTurn = 1 + 0.3 * Math.max(-this.trim, 0) - 0.12 * Math.max(this.trim, 0);
      const rHook = trimTurn * Math.min((au + 5 * jetFrac) / sp.turnR, (sp.grip * this.carve * trimBite * 1.35) / Math.max(au, 1), ((sp.gMax || 1.4) * G) / Math.max(au, 1));
      const slipA = spdH > 2 ? Math.abs(Math.atan2(vcm, Math.abs(ucm) + 0.5)) : 0;
      const li = this.leanIn;
      // only a committed slide lets the stern come round; otherwise the rider
      // eases the bars as soon as the hull starts to slip and it stays hooked up
      const loose = Math.max(smoothstep(0.16, 0.55, slipA), unhooked * 0.7) * smoothstep(3, 7, spdH) * smoothstep(0, 0.35, li);
      // (a boat has no rider easing off at the limit: the helm stays where you put it)
      let hold = sp.boat && sp.drive !== 'jet' ? 1 : 1 - (1 - smoothstep(0, 0.35, li)) * smoothstep(0.14, 0.36, slipA) * 0.85;
      // a light stand-up would chatter on and off the limit: ease in and out smoothly
      if (sp.standup) hold = this.holdS = damp(this.holdS ?? 1, hold, hold < (this.holdS ?? 1) ? 0.06 : 0.25, dt);
      const rLoose = 0.8 + 1.7 * jetFrac;
      const rCmd = sN * (rHook + (Math.max(rLoose, rHook) - rHook) * loose) * hold;
      const auth = (1 - up) * wetStern * upright * (sp.boat && sp.drive !== 'jet' ? 0.4 * clamp(au / 6, 0, 1) + 0.6 * jetFrac : 0.16 * clamp(au / 6, 0, 1) + 0.84 * jetFrac);
      // grippier hulls resist rotation harder, so the jet has to push harder
      const ts = this.Iy * 7.5 * (1 + (sp.grip * gripMul) / 16) * (rCmd - yawRateR) * auth * (sp.yawK ?? 1);
      // turn about the vertical: about the hull's own axis this would start
      // rolling the ski over once it is banked hard in a slide
      Ty -= ts * (sp.standup ? smoothstep(0.05, 0.45, uy) : Math.max(uy, 0));
      T.rCmd = rCmd;
    }

    // --- banking: the V hull + rider lean the ski into the turn -------------
    const aLat = yawRateR * Math.max(ucm, 0);
    // On a stand-up the rider leans the whole ski into the turn with their
    // body, so it banks much harder than a sit-down.
    const bankRaw = sp.boat
      ? clamp(Math.atan2(aLat, G) * (sp.bankK ?? 0.3) + sN * 0.04 * clamp(ucm / 8, 0, 1), -(sp.bankMax ?? 0.28), sp.bankMax ?? 0.28) + (sp.bash ? Math.sign(sN) * this.leanIn * 0.2 : 0)
      : sp.standup
        ? clamp(Math.atan2(aLat, G) * 0.85 + sN * 0.22 * clamp(ucm / 7, 0, 1), -0.72, 0.72) + Math.sign(sN) * this.leanIn * 0.3
        : clamp(Math.atan2(aLat, G) * 0.75 + sN * 0.1 * clamp(ucm / 8, 0, 1), -0.6, 0.6) + Math.sign(sN) * this.leanIn * 0.55;
    this.bankS = damp(this.bankS || 0, clamp(bankRaw, -0.85, 0.85), 0.22, dt);
    let bankT = this.bankS;
    // A pad-bottom speedboat trimmed out at speed is balanced on a strip of
    // its bottom no wider than a plank: it rocks from chine to chine, a little
    // further each time (chine walk), and weaves a touch with it. It comes in
    // about half way up the speed range once the bow is trimmed up, grows with
    // both, swells and eases rather than ticking like a clock, and goes when
    // the trim comes in, the speed comes off, or the wheel is over: in a turn
    // the hull lies on its side, which steadies it, so it never costs grip.
    let walkT = 0;
    if (sp.chineWalk) {
      const onPad = smoothstep(0.08, 0.68, this.trim) * (0.85 + 0.15 * smoothstep(0.7, 1, this.trim));
      const fast = smoothstep(sp.top * 0.45, sp.top * 0.9, Math.abs(ucm));
      const want = onPad * fast * (1 - smoothstep(0.25, 0.7, Math.abs(sN))) * upright;
      const a0 = this.walkA || 0;
      // (skipping from chop to chop it goes on rocking: it only settles in the water)
      this.walkA = damp(a0, want, want > a0 ? 1.1 : Math.abs(sN) > 0.3 ? 0.15 : 0.4, dt);
      const ph = (this.walkP = (this.walkP || 0) + dt * (7.6 + 2.2 * fast));
      const swell = 0.8 + 0.13 * Math.sin(ph * 0.17) + 0.07 * Math.sin(ph * 0.41 + 1);
      walkT = sp.chineWalk * this.walkA * swell;
      // (how hard it takes to rock it that far depends on how much hull is in
      // the water: pushed harder while it falls short, and hardly at all when
      // the chop is throwing it about already)
      const off = Math.abs(Math.asin(clamp(ry, -1, 1)));
      this.walkE = Math.max(off, damp(this.walkE || 0, 0, 0.6, dt));
      this.walkG = walkT > 0.01 ? clamp((this.walkG || 1) + (5 * dt * (walkT - this.walkE)) / 0.16, 0.3, 7) : 1;
      // (it drops on to one chine, sits there a moment, and is thrown to the other)
      // (and it does not bank into its own weave)
      bankT = bankT * (1 - Math.min(1, walkT * 9)) + walkT * this.walkG * (Math.sin(ph) + 0.14 * Math.sin(3 * ph));
      Ty += this.Iy * 24 * walkT * Math.cos(ph) * Math.max(uy, 0) * Math.min(1, wet * 4);
    }
    const roll = -Math.asin(clamp(ry, -1, 1));
    const wRoll = this.wx * fx + this.wy * fy + this.wz * fz;
    const bankK = (wet * 0.85 + 0.15 * Math.min(1, groundN * 3)) * upright;
    const li = this.leanIn;
    let tb = ((150 + 90 * li) * (bankT - roll) - (24 + 14 * li) * wRoll) * Math.max(bankK, 0.55 * li * upright * Math.min(1, wet * 4 + groundN * 4));
    // the rider can only shove so hard, and never past the point of no return
    // (so little of a walking hull is in the water that the chines throw it
    // about far harder than its rider could)
    const tw = walkT > 0 ? clamp(420 * (bankT - roll) - 14 * wRoll, -130, 130) * Math.min(1, walkT * 25) * Math.min(1, wet * 6) : 0;
    tb = this.Ix * (clamp(tb, -42, 42) + tw) * smoothstep(1.35, 1.05, Math.abs(roll));
    // Leaned past ~50 degrees the wide hull and the rider's weight want to
    // bring it back up; only a big, violent hit should put it on its side.
    tb -= Math.sign(roll) * this.Ix * 34 * smoothstep(0.85, 1.3, Math.abs(roll)) * Math.min(1, wet * 3 + groundN * 3) * smoothstep(-0.2, 0.15, uy);
    tb *= 1 - up;
    Tx += fx * tb; Ty += fy * tb; Tz += fz * tb;
    if (up > 0) {
      // Up on the transom it tips about the way it is going, not about its own
      // keel (which points at the sky), and turns about straight up. Worked out
      // as the turn wanted, then put through the hull's own inertia so one
      // does not set off the other.
      const k = up * Math.min(1, wet * 7 + this.pumpLoad * 0.5);
      const wTip = this.wx * fhx + this.wz * fhz;
      const aTip = clamp(46 * (bs.lean - roll) - 11 * wTip, -26, 26) * k;
      // it carves toward the side it leans to
      const turn = 0.5 * sN + 1.1 * clamp(bs.lean, -0.6, 0.6);
      const aTurn = clamp(5 * (-turn - this.wy), -14, 14) * k;
      const af = aTip * (fhx * fx + fhz * fz) + aTurn * fy;
      const au2 = aTip * (fhx * ux + fhz * uz) + aTurn * uy;
      const ar = aTip * (fhx * rx + fhz * rz) + aTurn * ry;
      this._bashR = this.Iz * ar;
      Tx += this.Ix * af * fx + this.Iy * au2 * ux + this.Iz * ar * rx;
      Ty += this.Ix * af * fy + this.Iy * au2 * uy + this.Iz * ar * ry;
      Tz += this.Ix * af * fz + this.Iy * au2 * uz + this.Iz * ar * rz;
    }

    // --- wave-riding help -----------------------------------------------------
    if (this.assist > 0 && (wet > 0.05 || groundN > 0.05)) {
      const k = this.assist;
      const Sa = this._sa || (this._sa = {});
      this.world.sample(this.px, this.pz, t, Sa);
      // where the deck should face: the water's surface, leaned toward straight up
      let tx = (Sa.nx || 0) * 0.5, ty = 1, tz = (Sa.nz || 0) * 0.5;
      const tl = Math.hypot(tx, ty, tz);
      tx /= tl; ty /= tl; tz /= tl;
      // turn the up axis toward it (roll and pitch only), and calm the wobble
      const ax = uy * tz - uz * ty, ay = uz * tx - ux * tz, az = ux * ty - uy * tx;
      const off = Math.hypot(ax, ay, az);
      const gain = 26 * k * (0.35 + 0.65 * smoothstep(0.15, 0.7, off)) * Math.min(1, wet * 2.5 + groundN * 2);
      const aR = (ax * fx + ay * fy + az * fz) * gain, aP = (ax * rx + ay * ry + az * rz) * gain;
      const wR = this.wx * fx + this.wy * fy + this.wz * fz, wP = this.wx * rx + this.wy * ry + this.wz * rz;
      const tR = this.Ix * (aR - 4.5 * k * wR), tP = this.Iz * (aP - 3 * k * wP);
      Tx += fx * tR + rx * tP; Ty += fy * tR + ry * tP; Tz += fz * tR + rz * tP;
    }

    // A hard carve scrubs speed: the banked hull and the deflected jet turn
    // forward speed into turning, so a full-lock turn tightens as it slows.
    {
      const scrub = 0.2 * Math.abs(aLat) * Math.min(1, wet * 2.2) * upright * (1 - 0.6 * this.leanIn);
      const sg = Math.sign(ucm);
      Fx -= fhx * sg * scrub * m; Fz -= fhz * sg * scrub * m;
    }

    // --- rider weight -------------------------------------------------------
    // lean > 0 = weight forward (nose down), lean < 0 = pull back (nose up)
    const air = wet < 0.02 && groundN < 0.02;
    if (air && this.fun.lowGrav) Fy += m * G * this.fun.lowGrav; // moon jumps
    // Is there time left in this flight for a trick? The sea is a known
    // function of time, so follow the ski's arc forward and find where it
    // meets the water (a wave rising to meet it, or the back of one falling
    // away). A trick can only START while there is time to finish it: a
    // Superman (sit-downs) needs a medium jump, a flip or roll (stand-ups) a
    // big one. Once allowed it stays allowed for the flight, so it never cuts
    // out mid-air. Chop and slide hops never come close.
    if (!air) {
      this.airOkS = this.airOkF = this.airDriven = false;
      this.airLeft = 0;
      this.predT = 0;
      this.airPitch = this.airRoll = 0;
    } else if (!(sp.standup ? this.airOkF : this.airOkS) && T.airTime < 0.6) {
      this.predT -= dt;
      if (!this.wasAir || (T.airTime > 0.12 && this.predT <= 0)) {
        this.predT = 0.04;
        this.airLeft = this.flightLeft(t, this.py - lowY);
        // going round, the deck, pole and rider swing down below the hull, so
        // a flip or roll has to be done with the ski that much higher up
        const leftRot = (this.airLeftRot = sp.standup ? this.flightLeft(t, this.py - lowY + ROT_ALLOW * sp.L) : this.airLeft);
        this.airEnd = T.airTime + leftRot;
        if (T.airTime > 0.12) {
          if (this.airLeft >= 0.45) this.airOkS = true;
          if (leftRot >= this.trickNeed) this.airOkF = true;
        }
      }
    }
    let tp;
    const pitchNow = Math.asin(clamp(fy, -1, 1));
    const wPitch = this.wx * rx + this.wy * ry + this.wz * rz;
    if (c.lean < 0 && !air) {
      // pulling back: the rider hunts for the balance point instead of
      // looping the ski over backwards
      const target = sp.wheelieMax * -c.lean;
      tp = clamp(this.Iz * (26 * (target - pitchNow) - 7 * wPitch), -sp.leanTorque * 1.4, sp.leanTorque);
    } else {
      tp = -c.lean * sp.leanTorque * (air ? 0.75 : 0.3);
    }
    // engine + rider sit aft of the centre of buoyancy: static bow-up trim
    tp += m * G * (sp.standup ? 0.1 : 0.17) * wet * upright;
    // sliding backwards the bow trips and digs in, the stern lifts
    if (ucm < -0.8) tp -= this.Iz * 15 * Math.min(-ucm - 0.8, 6) / 6 * wet * upright;
    // sliding hard sideways also loads the bow a little
    tp -= this.Iz * 1.4 * Math.min(Math.abs(vcm), 10) / 10 * wet * upright * clamp(1 - this.trim, 0, 1);
    tp += this.Iz * 6 * hop * (wetStern * 0.8 + 0.2);
    // not pulling back: the rider's weight keeps the bow from standing up
    {
      // a stand-up rider is right over the bars and keeps the nose down sooner
      const p0 = sp.standup ? 0.16 : 0.35;
      if (c.lean >= 0 && (!air || (sp.standup && T.airTime < 0.25)) && pitchNow > p0) tp -= Math.min(this.Iz * (24 * (pitchNow - p0) + 5 * Math.max(wPitch, 0)), sp.leanTorque * 2.2 * (sp.rideStab || 1));
    }
    // At real speed the rider is braced and working the ski flat: without it
    // a 150 km/h hull would kite or stuff its nose on the first bit of chop.
    const stab = c.lean === 0 && !air ? smoothstep(17, 32, Math.abs(ucm)) * upright : 0;
    if (stab > 0) {
      const sK = sp.rideStab || 1; // race builds: a braced rider on a stiffer hull
      tp += clamp(this.Iz * (20 * (0.05 - pitchNow) - 7 * wPitch), -sp.leanTorque * 3 * sK, sp.leanTorque * 3 * sK) * stab;
    }
    // Race builds (a long ride plate, sponsons, the rider soaking up the chop
    // with their legs): at very high speed the hull settles instead of
    // porpoising and rocking. Only on the water: in the air it is all yours.
    if (sp.rideDamp && !air) {
      const k = sp.rideDamp * smoothstep(18, 36, Math.abs(ucm)) * Math.min(1, wet * 2) * upright;
      tp -= this.Iz * k * wPitch;
      const tr = -this.Ix * k * 0.6 * wRoll;
      Tx += fx * tr; Ty += fy * tr; Tz += fz * tr;
    }
    if (sp.boat) {
      // A boat's attitude comes from the hull, the drive trim and the
      // throttle: trimmed out the bow rides higher on less wetted hull,
      // trimmed in it is planted. Over-trimmed at speed too little hull is
      // left in the water to hold it and it porpoises.
      const spdB = Math.abs(ucm);
      const wetK = Math.min(1, wet * 3) * upright;
      tp = m * G * (sp.cgAft ?? 0.17) * wetK;
      // a big motor hung off the back of a very light hull: sat still it
      // settles back on the motor with its bow in the air (craft that ask for
      // it; the buoyancy gives about two thirds of the angle asked for). Gone
      // as soon as it is moving and the hull takes over
      if (sp.restPitch) tp += this.Iz * (90 * (sp.restPitch - pitchNow) - 12 * wPitch) * (1 - smoothstep(1.5, 6, spdB)) * wetK;
      const flat = bs && bs.st !== 'flat' ? 0 : 1; // (bashing: the hull no longer has the say)
      // (a hull is up on the plane by a speed that goes with its length,
      // however fast it can go flat out: a 300 km/h boat does not ride bow
      // high to 150. The tinnies keep their own.)
      // (planeV: a light hull that is up and running long before that)
      const pv = sp.planeV ?? (sp.bash ? 1e9 : Math.sqrt(G * sp.L));
      const plane = flat * smoothstep(Math.min(sp.top * 0.28, pv), Math.min(sp.top * 0.5, pv * 1.7), spdB) * wetK;
      const run = Math.max(0, Math.min(this.trim, 0.7)) / 0.7; // the running trim range
      const target = 0.035 + (sp.trimLift ?? 0.09) * run + 0.03 * Math.max(0, this.trim - 0.7) / 0.3 - (sp.trimTuck ?? 0.05) * Math.max(-this.trim, 0);
      tp += this.Iz * ((sp.pitchK ?? 60) * (target - pitchNow) - 11 * wPitch) * plane;
      // a very light hull that rides on its last metre skips from chop to
      // chop: the air packed under it and the weight of the motor hold it
      // near its running attitude between touches, so the bow does not kite
      // (craft that ask for it)
      if (sp.airHold) tp += this.Iz * sp.airHold * (16 * (target - pitchNow) - 6 * wPitch) * (1 - wetK) * flat * smoothstep(14, 30, spdB) * upright;
      // over-trimmed at speed: a rhythmic bounce of the bow (porpoising)
      const over = smoothstep(0.62, 1, this.trim) * smoothstep(sp.top * 0.6, sp.top * 0.9, spdB) * plane;
      this.porp = (this.porp || 0) + dt * 8.2;
      tp += this.Iz * 7 * over * Math.sin(this.porp);
      T.porpoise = over;
      // the hole shot: the bow climbs over its own bow wave until the hull planes (trim in keeps it lower)
      const hole = smoothstep(1, 4, spdB) * (1 - smoothstep(Math.min(sp.top * 0.3, pv * 1.05), Math.min(sp.top * 0.55, pv * 1.85), spdB)) * wetK;
      tp += this.Iz * (sp.holeLift ?? 8) * power * this.pumpLoad * (1 + 0.6 * this.trim) * hole;
      // never so far it goes over backwards
      // (a big hull's stern sinks into its own hole and holds the bow: it
      // climbs to ten degrees or so, a few more trimmed out, not to forty)
      if (sp.bash) {
        if (pitchNow > 0.3 && flat) tp -= this.Iz * 30 * (pitchNow - 0.3) * wetK;
        // (a racing cat skimming on the tips of its tubes has next to no hull
        // in the water to hold its bow down, and flat out the wind and the
        // motor are both lifting it: its crew go forward as the nose comes
        // up, unless you are pulling back)
        if (sp.tunnel && flat && c.lean > -0.3 && pitchNow > 0.12 && bs.since > 0.5) tp -= this.Iz * sp.tunnel.crew * Math.min(30 * (pitchNow - 0.12) + 4 * Math.max(wPitch, 0), 10) * (1 - Math.min(1, wet * 3)) * upright;
      } else {
        const lim = (sp.bowMax ?? 0.15) + 0.09 * clamp(this.trim, 0, 1);
        if (pitchNow > lim) tp -= this.Iz * (70 * (pitchNow - lim) + 9 * Math.max(wPitch, 0)) * wetK;
      }
      if (bs && bs.st === 'up') {
        tp += this.Iz * this.bashKick(bs, th, wPitch) * Math.min(1, wet * 4 + this.pumpLoad * 0.5);
      } else if (bs && bs.st === 'flat' && bs.since < 0.5) {
        // still bouncing from the slam
        tp += this.Iz * 9 * (bs.slam || 0) * smoothstep(0.02, 0.1, bs.since) * smoothstep(0.32, 0.12, bs.since) * Math.min(1, wet * 7 + this.pumpLoad * 0.6);
      }
      // trimmed out a little less hull drags, trimmed in more
      this.dragK = 1 - 0.1 * run + 0.14 * Math.max(-this.trim, 0);
      // (a hull that only comes into its own on the last metre of its bottom
      // drags a lot more of itself along until it is trimmed up on to it)
      if (sp.trimDrag) this.dragK += sp.trimDrag * clamp((0.5 - this.trim) / 1.5, 0, 1);
      // getting up on the plane the hull is pushing uphill, over its own bow
      // wave: the higher the bow, the more of the boat's weight the motor is
      // lifting instead of driving (why you trim in for the hole shot)
      if (!sp.bash && pitchNow > 0.02 && spdB > 0.5) {
        const d = m * G * Math.tan(Math.min(pitchNow, 0.45)) * (1 - plane) * wetK * flat * smoothstep(0.5, 3, spdB);
        Fx -= fhx * d * Math.sign(ucm); Fz -= fhz * d * Math.sign(ucm);
      }
    }
    if (bs) {
      // off the gas a light flat-bottomed boat drops off the plane and stops
      if (wet > 0.05 && bs.st === 'flat') {
        const d = m * 0.24 * ucm * smoothstep(0.12, 0.02, power);
        Fx -= fhx * d; Fz -= fhz * d;
      }
      // (stood up, the flat transom does not slide sideways either)
      if (up > 0.05 && wet > 0.02) {
        const side = m * up * 1.6 * vcm;
        Fx -= rhx * side; Fz -= rhz * side;
      }
    }
    // --- stand-up: sink the nose, then pop out of the water --------------------
    // Freestyle riders bury the bow at low speed (weight forward, no steering),
    // then let it go or yank back: the buoyant nose shoots up and the ski
    // launches, which is how flat-water backflips are done.
    if (sp.standup) {
      const bowDepth = this.ptDepth[8];
      const subbing = !air && c.lean > 0.5 && Math.abs(c.steer) < 0.35 && Math.hypot(this.vx, this.vz) < (this.subT > 0 ? 13 : 9) && c.throttle > 0.2;
      if (subbing) {
        tp -= this.Iz * 9 * upright;
        Fy -= m * 3 * upright;
        // a buried nose is a big brake: the ski stops accelerating
        if (bowDepth > 0.12) {
          const u = Math.max(ucm, 0);
          Fx -= fhx * u * m * 2.4;
          Fz -= fhz * u * m * 2.4;
        }
        if (bowDepth > 0.22) this.subT = Math.min(1.4, this.subT + dt);
      } else if (this.subT > 0.3 && !air && c.lean < 0.2) {
        // let go: the buried, buoyant hull drives up out of the water for a
        // moment (a push over a quarter second, not an instant kick, so the
        // water's drag on the way up is part of it)
        this.popT = 0.26;
        this.popK = Math.min(1, this.subT);
        this.subT = 0;
        T.pop = 1;
      } else this.subT = Math.max(0, this.subT - dt * 2);
      if (this.popT > 0) {
        this.popT -= dt;
        const k = this.popK;
        // only while the hull is still in the water pushing up
        const inWater = Math.min(1, wet * 4 + 0.15);
        Fy += m * (25 + 18 * k) * (sp.popK || 1) * upright * inWater;
        tp += this.Iz * (6 + 4 * k) * inWater;
      }
    }
    // stretched out off the tray (Superman), only in the air

    // Air tricks only count when pressed after leaving the water, and only off
    // a real launch (a wave, ramp or nose-sink pop with ~0.6 s of air, never a
    // skip off the chop). The slide button is never a trick button, so
    // starting a powerslide over chop can never roll the ski. (Pulling back
    // at the lip of a real launch is how a backflip is thrown, so that one
    // may be held through take-off.)
    if (air && !this.wasAir) this.airHeld = { lean: c.lean, steer: sN, trick: c.trick, vy: this.vy };
    if (!air) this.airHeld = null;
    let aLean = c.lean;
    let aSteer = sN;
    let aTrick = c.trick > 0.5;
    if (this.airHeld) {
      const h = this.airHeld;
      if (h.lean < -0.3 && c.lean >= -0.3) h.lean = 0;
      if (Math.abs(h.steer) > 0.3 && Math.abs(sN) <= 0.3) h.steer = 0;
      if (h.trick > 0.5 && c.trick <= 0.5) h.trick = 0;
      if (!sp.standup && h.lean < -0.3 && c.lean < -0.3 && h.vy < 3.8) aLean = 0;
      if (Math.abs(h.steer) > 0.3 && Math.abs(sN) > 0.3) aSteer = 0;
      if (h.trick > 0.5) aTrick = false;
      // a strong launch, or a medium one that has already been airborne for
      // half a second (skips off the chop are over long before that).
      // Stand-ups go by the predicted flight instead: a Superman needs a
      // medium jump, a flip or roll a big one.
      const real = T.airTime > 0.12 && (h.vy >= 3.8 || (T.airTime > 0.45 && h.vy >= 2.5));
      const okS = this.airOkS;
      // stand-ups: pull back in the air and the flip starts, however much air
      // is left (too little and you under-rotate: that is on you)
      const okF = sp.standup ? T.airTime > 0.06 : real;
      if (!okF) {
        aLean = Math.max(aLean, 0);
        aSteer = 0;
      }
      if (!okS) aTrick = false;
      // and only START while there is still time to finish it: a press late in
      // the flight does nothing (a trick already under way carries on)
      const leftNow = this.airEnd - T.airTime;
      if (!sp.standup && this.superman < 0.1 && leftNow < 0.35) {
        aLean = Math.max(aLean, 0);
        aSteer = sp.standup ? 0 : aSteer;
        aTrick = false;
      }
    } else aTrick = false;
    // asked for a trick this jump cannot fit (too small, or too late): the
    // game says so
    // (only for a fresh press in the air: holding pull-back off the water
    // through a hop is a wheelie, not a flip attempt)
    const held = this.airHeld && (sp.standup ? this.airHeld.lean < -0.3 : this.airHeld.trick > 0.5);
    const asked = !held && (sp.standup ? c.lean < -0.5 : c.trick > 0.5);
    const got = sp.standup ? aLean < -0.3 : aTrick;
    T.trickTry = !sp.standup && air && T.airTime > 0.3 && asked && !got && !this.airDriven && this.superman < 0.1 ? 1 : 0;
    // sit-downs: trick button in the air = Superman (hands on the bars, legs
    // kicked out behind the ski); get back on the seat before you land
    this.superman = damp(this.superman, !sp.standup && air && aTrick ? 1 : 0, aTrick ? 0.09 : 0.07, dt);
    if (air && sp.standup) {
      // Stand-ups flip: pull back and the rider throws the ski round with the
      // pole; steer to spin. Let go and a rotation that is under way carries
      // on (you cannot stop a flip in mid-air); once upright the rider
      // settles it to land.
      const K = 8;
      const settle = smoothstep(0.2, 0.45, T.airTime) * smoothstep(0.15, 0.5, uy);
      // a ski that left the face rotating on its own (looping out) the rider fights
      const fight = this.airDriven ? 0 : 1 - smoothstep(0.3, 0.7, uy);
      // The flip aims to come round to slightly nose-up for the landing
      // (the ski left the lip already pitched up, so that is a little under a
      // full turn from take-off). Holding on with air to spare commits to a
      // double.
      const TWO_PI = Math.PI * 2;
      if (aLean < -0.3 && !this.airDriven) {
        // every flip drifts a little off square one way or the other
        const h = Math.sin(this.time * 12.9898 + this.px * 0.0781) * 43758.5453;
        const r = h - Math.floor(h);
        this.wobble = (r < 0.5 ? -1 : 1) * (0.45 + r * 0.9);
        this.pitch0 = pitchNow - this.airPitch;
        this.roll0 = this.airRoll;
        this.flipN = 1;
      }
      const goal = TWO_PI * (this.flipN || 1) + (0.12 - (this.pitch0 || 0));
      const done0 = TWO_PI * ((this.flipN || 1) - 1);
      const prog = this.airDriven ? clamp((this.airPitch - done0) / (goal - done0), 0, 1) : 0; // how far round this flip is
      const left = goal - this.airPitch;
      if (this.airDriven && aLean < -0.3 && prog > 0.8 && this.airEnd - T.airTime - left / (sp.flipRate * TUCK) > TWO_PI / (sp.flipRate * TUCK) + 0.25) {
        this.flipN++; // plenty of air left and still pulling: go round again
      }
      if (aLean < -0.3 && left > 0.05) {
        // thrown hard, fastest upside down, easing off as the rider untucks
        // and spots the landing
        const shape = 0.78 + 0.44 * Math.sin(Math.PI * prog);
        const want = -aLean * Math.min(this.tuckRate(sp.flipRate, left) * shape, 0.6 + 4.5 * left);
        // spinning up the rider throws it; slowing down they untuck, quicker
        tp = this.Iz * (want < wPitch ? 10 : 5.5) * (want - wPitch);
        this.airDriven = true;
      } else if (this.airDriven && left < 0.15) {
        // round: the rider stops it at the landing attitude
        tp = this.Iz * (10 * (0.12 - pitchNow) - 9 * wPitch);
      } else if (this.airDriven && Math.abs(wPitch) > 2.2 && uy < 0.6) {
        // let go: the rider untucks, so a tucked-up fast flip slows to the
        // ski's normal rate and carries on round
        tp = -this.Iz * (0.6 * wPitch + 4 * (wPitch - clamp(wPitch, -sp.flipRate, sp.flipRate)));
      } else tp = this.Iz * ((6 * (0.04 - clamp(aLean, -1, 1) * 0.25 - pitchNow) - 3.5 * wPitch) * settle + (5 * (0.04 - pitchNow) - 4 * wPitch) * fight);
      // roll: the rider soaks it up. Mid-flip the ski leans a little off
      // axis and comes back square by the end (no flip is perfectly square).
      // (an off-square lean that peaks upside down and is gone by the end)
      const low = 1 - smoothstep(0.3, 0.7, uy);
      const lean = this.airDriven && prog < 1 ? this.wobble * 0.2 * Math.sin(Math.PI * prog) : 0;
      const tr = this.Ix * ((9 * -roll - 4.5 * wRoll) * settle - 6 * wRoll * smoothstep(0.2, 0.5, uy) + (this.airDriven ? (7 * (lean - (this.airRoll - (this.roll0 || 0))) - 5 * wRoll) * low : (5 * -roll - 4 * wRoll) * fight));
      if (Math.abs(aSteer) > 0.15) {
        const ts = this.Iy * K * (aSteer * sp.spinRate - yawRateR);
        Tx -= ux * ts; Ty -= uy * ts; Tz -= uz * ts;
      }
      Tx += fx * tr; Ty += fy * tr; Tz += fz * tr;
      // how tucked up the rider is: in as the flip starts, out to land
      T.tuck = this.airDriven ? smoothstep(0, 0.12, prog) * (1 - smoothstep(0.6, 0.9, prog)) : 0;
    } else if (air && !(bs && bs.st !== 'flat' && this.pumpLoad > 0.2)) { // (a tinny hopping on its stern still has its motor in)
      // Out of the water there is nothing to push against, so no flips, rolls
      // or spins can be started up here. Whatever rotation the ski had when it
      // left the water carries on: a flat 360 is thrown by turning hard into
      // the lip. The rider can only shift weight to nudge the nose up or down
      // (pull back / lean forward) and settle the ski for the landing, and
      // much less of that while stretched out in a Superman.
      const settle = smoothstep(0.2, 0.45, T.airTime) * smoothstep(0.12, 0.5, uy) * (1 - 0.6 * this.superman);
      const pitchT = 0.06 - clamp(c.lean, -1, 1) * 0.28;
      tp = this.Iz * (4 * (pitchT - pitchNow) - 2.5 * wPitch) * settle;
      // (a racing cat's crew: one of them goes forward as the nose comes up,
      // unless you are pulling back, and both go forward when you lean)
      if (sp.tunnel && c.lean > -0.3) tp -= this.Iz * sp.tunnel.crew * (5 * smoothstep(0.2, 0.6, pitchNow) + 1.0 * Math.max(c.lean, 0)) * settle * smoothstep(1.5, 1.2, pitchNow);
      // (pulling back they are both in the stern and nobody is holding the nose
      // down: past where they put it, the wind has most of the say)
      else if (sp.tunnel && pitchNow > pitchT) tp += this.Iz * 2.5 * (pitchNow - pitchT) * settle;
      if (sp.tunnel) tp -= this.Iz * this.crewCatch(pitchNow, wPitch) * smoothstep(0.05, 0.3, uy);
      // (hands off, one of them is always forward before the nose gets away,
      // at any speed and however short the hop: it floats, it does not go
      // over. Past about 75 degrees it is too late for anybody.)
      if (sp.tunnel && c.lean > -0.3 && !(bs && bs.st === 'over')) tp -= this.Iz * sp.tunnel.crew * clamp(20 * (pitchNow - 0.45) + 4 * Math.max(wPitch, 0), 0, 12) * smoothstep(1.5, 1.2, pitchNow);
      // the rider's weight soaks up any roll the ski took off with straight
      // away, so a slide that gets a bit of air does not keep rolling over
      const tr = this.Ix * ((4.5 * -roll - 2.5 * wRoll) * settle - 7 * wRoll * smoothstep(-0.1, 0.3, uy));
      Tx += fx * tr; Ty += fy * tr; Tz += fz * tr;
    }
    Tx += rx * tp; Ty += ry * tp; Tz += rz * tp;

    // --- aero + angular damping --------------------------------------------
    const spd = Math.hypot(this.vx, this.vy, this.vz);
    Fx -= 0.45 * spd * this.vx; Fy -= 0.45 * spd * this.vy; Fz -= 0.45 * spd * this.vz;
    {
      const wr = wRoll, wyaw = this.wx * ux + this.wy * uy + this.wz * uz, wp = this.wx * rx + this.wy * ry + this.wz * rz;
      const kR = 0.2 + 1.6 * wet, kY = 0.12 + 0.75 * wet, kP = 0.2 + 2.6 * wet;
      const dr = -this.Ix * kR * wr, dy = -this.Iy * (kY * wyaw + 0.5 * wet * wyaw * Math.abs(wyaw)), dp = -this.Iz * kP * wp;
      Tx += fx * dr + ux * dy + rx * dp;
      Ty += fy * dr + uy * dy + ry * dp;
      Tz += fz * dr + uz * dy + rz * dp;
    }

    // Leaving the water mid-turn on a real launch, the rider throws the ski
    // round at the lip. Only a turn that is already happening gets carried
    // into the air: no turn at take-off, no spin.
    // A stand-up rider who is already pulling back at the lip pops the flip.
    if (sp.standup && air && !this.wasAir && c.lean < -0.4 && this.vy > 3.8) {
      this.wx += rx * 2.0; this.wy += ry * 2.0; this.wz += rz * 2.0;
    }
    if (air && !this.wasAir && this.vy > 2.5 && Math.abs(sN) > 0.5 && Math.abs(yawRateR) > 0.6 && Math.sign(sN) === Math.sign(yawRateR)) {
      const cap = sp.style === 'spark' || sp.standup ? 4.6 : 3.6;
      const want = Math.sign(yawRateR) * Math.min(Math.abs(yawRateR) * 1.7, cap);
      const dY = want - yawRateR;
      if (Math.sign(dY) === Math.sign(yawRateR)) {
        this.wx -= ux * dY; this.wy -= uy * dY; this.wz -= uz * dY;
      }
    }
    this.wasAir = air;

    // --- a tinny on its stern: pivoting on the edge of its transom -----------
    if (bs && bs.st === 'flat') bs.edge = 0;
    else if (bs) {
      const w = smoothstep(0.1, 0.34, th);
      bs.edge = 0;
      if (w > 0) {
        const r0 = 0.5 * sp.L, h0 = 0.33;
        const ex = -r0 * fx - h0 * ux, ey = -r0 * fy - h0 * uy, ez = -r0 * fz - h0 * uz;
        this.world.sample(this.px + ex, this.pz + ez, t, S);
        const deep = S.water - (this.py + ey);
        bs.edge = w * smoothstep(-0.1, 0.02, deep);
        const push = (thrust / m) * (sp.bash.push ?? 1);
        const sth = Math.sin(th), cth = Math.cos(th);
        // the hull's weight goes on the water through its sloping bottom, and
        // that pushes back as well as up: it only keeps its speed while the
        // motor pushes about as hard as the boat weighs
        // (a tunnel hull's floor is square to the wind up here: it pushes on
        // the middle of the floor, holds the boat back and helps carry it)
        const wind = sp.tunnel ? clamp(sp.tunnel.k * ucm * Math.abs(ucm) * sp.tunnel.c1 * sth, 0, 1.6 * G) : 0;
        const slow = clamp((0.8 * (0.85 * G * sth - push)) / Math.max(cth, 0.35), -1.5, 6) * smoothstep(0.15, 0.6, th) * smoothstep(1, 4, ucm) + wind * sth;
        const along = Fx * fhx + Fz * fhz;
        const df = (-m * slow - along) * w * smoothstep(0.2, 0.5, th);
        Fx += fhx * df; Fz += fhz * df;
        // the swing itself
        const wp = this.wx * rx + this.wy * ry + this.wz * rz;
        let alpha = this.bashSwing(bs, th, wp, push, slow, wind);
        // (a cat that has hopped clear of the water on its way down is not
        // swinging on anything: its crew set it down level, tails first)
        if (sp.tunnel && bs.st === 'drop') {
          const fly = smoothstep(-0.05, -0.3, deep);
          alpha += (clamp(5 * (0.12 - th) - 3.2 * wp, -7, 3) - alpha) * fly;
        }
        if (sp.tunnel && bs.st !== 'over') alpha -= this.crewCatch(th, wp);
        const dt2 = (this.Iz * alpha - (Tx * rx + Ty * ry + Tz * rz) + (up > 0 ? this._bashR : 0)) * w;
        Tx += rx * dt2; Ty += ry * dt2; Tz += rz * dt2;
        // the water carries that edge: it can push it up, never hold it down
        const vEdge = this.vy + this.wz * ex - this.wx * ez;
        const sink = 0.1 + 0.25 * (1 - bs.sup);
        const carry = alpha * (r0 * cth - h0 * sth) - wp * wp * (r0 * sth + h0 * cth) + 130 * (deep - sink) - 21 * (vEdge - (S.vy || 0));
        const want = m * Math.max(carry, -G + push * sth + wind * cth);
        Fy += (want - Fy) * w;
      }
    }

    // --- lines and shoving off ---------------------------------------------
    const mo = this.moor;
    if (mo) {
      const kh = 0.15 + 0.85 * Math.min(1, wet * 3); // a line only holds a floating hull
      if (mo.kind === 'anchor') {
        // the rode is made fast at the bow eye; slack until it comes tight
        const bl = sp.L * 0.47;
        const ox = fx * bl, oy = fy * bl, oz = fz * bl;
        const dx = mo.x - (this.px + ox), dz = mo.z - (this.pz + oz);
        const d = Math.hypot(dx, dz);
        if (d > mo.rode && d > 1e-3) {
          const nx2 = dx / d, nz2 = dz / d;
          const bvx = this.vx + this.wy * oz - this.wz * oy, bvz = this.vz + this.wx * oy - this.wy * ox;
          const away = -(bvx * nx2 + bvz * nz2);
          const f = Math.min(m * (3.2 * (d - mo.rode) + 2.4 * Math.max(0, away)), m * 9) * kh;
          addForce(ox, oy, oz, nx2 * f, 0, nz2 * f);
        }
        // a breeze to stream back on the rode (the hull swings bow to wind)
        if (mo.wx !== undefined) {
          Fx += m * mo.wx * kh;
          Fz += m * mo.wz * kh;
        }
      } else if (mo.kind === 'raft') {
        // tied alongside: fenders and lines hold it there, parallel
        const dx = mo.x - this.px, dz = mo.z - this.pz;
        const k = Math.min(1, Math.hypot(dx, dz) / 6);
        Fx += m * (2.6 * dx - 2.2 * (this.vx - (mo.vx || 0))) * kh * (1 - 0.5 * k);
        Fz += m * (2.6 * dz - 2.2 * (this.vz - (mo.vz || 0))) * kh * (1 - 0.5 * k);
        let e = Math.atan2(-fhz, fhx) - mo.yaw;
        while (e > Math.PI) e -= 2 * Math.PI;
        while (e < -Math.PI) e += 2 * Math.PI;
        const ty = -this.Iy * (2.4 * e + 2.0 * this.wy) * kh;
        Ty += ty;
      }
    }
    if (this.shove && groundN > 0.02) {
      Fx += m * this.shove.x;
      Fz += m * this.shove.z;
    }

    // --- integrate ----------------------------------------------------------
    const ax = Fx / m, ay = Fy / m, az = Fz / m;
    this.vx += ax * dt; this.vy += ay * dt; this.vz += az * dt;
    this.px += this.vx * dt; this.py += this.vy * dt; this.pz += this.vz * dt;

    const tbx = (Tx * fx + Ty * fy + Tz * fz) / this.Ix;
    const tby = (Tx * ux + Ty * uy + Tz * uz) / this.Iy;
    const tbz = (Tx * rx + Ty * ry + Tz * rz) / this.Iz;
    this.wx += (fx * tbx + ux * tby + rx * tbz) * dt;
    this.wy += (fy * tbx + uy * tby + ry * tbz) * dt;
    this.wz += (fz * tbx + uz * tby + rz * tbz) * dt;
    const wl = Math.hypot(this.wx, this.wy, this.wz);
    if (wl > 14) {
      const k = 14 / wl;
      this.wx *= k; this.wy *= k; this.wz *= k;
    }
    const hx = 0.5 * dt;
    const dqx = (this.wx * qw + this.wy * qz - this.wz * qy) * hx;
    const dqy = (this.wy * qw + this.wz * qx - this.wx * qz) * hx;
    const dqz = (this.wz * qw + this.wx * qy - this.wy * qx) * hx;
    const dqw = -(this.wx * qx + this.wy * qy + this.wz * qz) * hx;
    let nqx = qx + dqx, nqy = qy + dqy, nqz = qz + dqz, nqw = qw + dqw;
    const ql = 1 / Math.hypot(nqx, nqy, nqz, nqw);
    this.qx = nqx * ql; this.qy = nqy * ql; this.qz = nqz * ql; this.qw = nqw * ql;

    // --- telemetry ----------------------------------------------------------
    T.speed = Math.hypot(this.vx, this.vz);
    T.u = ucm; T.v = vcm;
    T.slip = T.speed > 1.5 ? Math.atan2(vcm, Math.abs(ucm)) : 0;
    T.pitch = Math.asin(clamp(fy, -1, 1));
    T.roll = roll;
    T.yawRate = yawRateR;
    T.wet = wet;
    T.ground = groundN;
    T.airborne = air;
    T.airTime = air ? T.airTime + dt : 0;
    T.pumpLoad = this.pumpLoad;
    T.nozzleDepth = nozzleDepth;
    T.exposure = smoothstep(0.07, -0.05, nozzleDepth);
    T.thrustN = thrust / sp.thrust;
    T.power = power;
    T.rpmN = this.rpmN;
    T.jetSpeed = (9 + (sp.jet - 9) * power) * (0.25 + 0.75 * this.pumpLoad);
    T.trimAngle = trimAngle;
    T.steerAngle = delta;
    T.reverse = reverse;
    T.boost = this.boost;
    T.als = alsActive;
    T.lcArmed = this.lcArmed;
    T.lcLaunch = this.lcLaunch;
    T.superman = this.superman;
    if (!air || !sp.standup) T.tuck = 0;
    if (air) {
      this.airPitch += wPitch * dt;
      this.airRoll += wRoll * dt;
    }
    T.subT = this.subT;
    T.leanIn = this.leanIn;
    T.unhooked = unhooked;
    if (impact > T.impact) T.impact = impact;
    T.fx = fx; T.fy = fy; T.fz = fz; T.ux = ux; T.uy = uy; T.uz = uz; T.rx = rx; T.ry = ry; T.rz = rz;
    T.nozzle.x = this.px + nx; T.nozzle.y = this.py + ny; T.nozzle.z = this.pz + nz;
    T.jetDir.x = jx; T.jetDir.y = jy; T.jetDir.z = jz;
    T.nozzleVel.x = this.vx + this.wy * nz - this.wz * ny;
    T.nozzleVel.y = this.vy + this.wz * nx - this.wx * nz;
    T.nozzleVel.z = this.vz + this.wx * ny - this.wy * nx;
    T.gLong = (ax * fhx + az * fhz) / G;
    T.gLat = (ax * rhx + az * rhz) / G;
  }
}
