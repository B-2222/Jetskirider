// Dirt bike physics. It extends the 4WD's (so the camera, the HUD, online
// play and everything that asks "is this a car?" work with it unchanged)
// but runs its own step. Pure JS, no three.js.
//
// Body frame (as for everything else): +X forward, +Y up, +Z right, origin
// at the centre of mass of the bike and its rider together.
//
// What it models
//  - A rigid body on two wheels, each on its own suspension (the forks and
//    the shock), with progressive springs, valved damping and a hydraulic
//    bottoming cone at the end of the stroke.
//  - Thin tyres with a round profile: as the bike leans the contact patch
//    rolls round onto the side of the tyre, so leaning over really does
//    move the bike's weight off its wheels' line, and the tyres have to
//    push sideways to hold it up (that is what makes a bike turn).
//  - The rider balancing it. You steer by asking for a lean: the rider
//    leans the bike over towards the lean the corner needs for its speed
//    and grip, and the front wheel turns as far as that lean asks for (at
//    walking pace you just turn the bars). They countersteer into slides,
//    put a foot down when stopped, and can't save a front wheel that has
//    washed out (that's a lowside).
//  - Tyres that grip harder the more they slip, up to a peak, then slide
//    (longways and sideways share the same grip: spin the back tyre and it
//    steps out). Knobblies dig into loose ground.
//  - The engine: a torque curve, a clutch that slips below its bite point
//    (so you can launch it without stalling), five or six gears, a rev
//    limiter and engine braking. The back wheel and the crank spin up
//    together, so in the air the throttle lifts the nose and the back
//    brake drops it, like the real thing.
//  - Front and back brakes: the front stops you (and can stand you on the
//    nose), the back locks up and slides.
//  - The rider's weight: lean back to wheelie or lift the nose in the air,
//    forward to keep the front down or nose it over.
//  - Tricks in the air. Hold your weight back (or forward) off a jump
//    with the air to get round and the rider throws a backflip (or a
//    front flip), tucking up harder the less time there is, and stops it
//    at the landing's angle; let go early and they bring it back. Steer
//    and they whip it: lay it over and swing the back out, then pull it
//    straight again before the ground. A brake pulled once you're up is
//    not a brake any more but a trick: the lever a Superman (hands on the
//    bars, body out behind), the pedal a no-hander. Land still stretched
//    out or with your hands off and you're off.
//  - Crashes: landing crooked, nose first or on the back fender, casing a
//    jump flat, lean past what the tyres can hold, looping a wheelie,
//    going over the bars, hitting something hard, the bars or the rider
//    touching down. The rider is thrown off and the bike falls over and
//    slides along on its bars, pegs and plastics.

import { clamp, damp, smoothstep, wrapAngle } from './util.js';
import { CarPhysics, HARD } from './carphysics.js';

const G = 9.81;
const RPM = 60 / (2 * Math.PI); // rad/s -> rpm

// knobblies: how much better (or worse) they grip than a 4WD's tyres on
// each surface (the world's grip is for 4WD tyres)
const KNOB = { sand: 1.22, beach: 1.12, track: 1.3, heath: 1.22, clay: 1.18, rock: 0.95, lime: 0.95, mud: 1.55, bank: 1.22, seal: 0.95, ramp: 1.05, dirt: 1.2 };
// what a sliding tyre keeps of its peak grip, per surface
const SLIDE = { seal: 0.72, ramp: 0.72, rock: 0.8, lime: 0.8, clay: 0.8, dirt: 0.8, track: 0.82, heath: 0.86, beach: 0.86, bank: 0.88, mud: 0.9, sand: 0.94 };

// a stop's spring force given how fast it is being pushed in (as for the 4WD)
// (a bike's: the tyre and the rider's legs soak up most of a big hit)
function stopForce(spring, pv, c, cMax) {
  if (pv >= 0) return spring + Math.min(cMax, c * pv);
  const back = spring * (1 - 0.85 * Math.min(1, -pv / 0.4));
  return Math.max(0, back + Math.max(-0.5 * back, c * pv));
}

function torqueAt(curve, rpm) {
  if (rpm <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    if (rpm <= curve[i][0]) {
      const [r0, t0] = curve[i - 1], [r1, t1] = curve[i];
      return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
    }
  }
  return curve[curve.length - 1][1];
}

const TAU = Math.PI * 2;
// how far out the back's held in a slide the rider asked for (rad: 24°)
const SLIDE_AIM = 0.42;
// a pop off a lip: pulled back this long before it leaves, in full or
// not at all (s); how much of the climb it adds, and the most (m/s)
// (and how much of that it gives back in speed along the ground, so it
// lands where the jump was built to be landed)
const POP_T0 = 0.3, POP_T1 = 0.6, POP_K = 0.12, POP_MOST = 1.9, POP_HOLD = 0.85;

// what the rider's up to in the air
const airState = () => ({
  on: false,
  tLand: 0, // seconds until the wheels touch (worked out a few times a second)
  want: 0.06, // the angle to land at: the slope it's coming down on, a touch nose-up
  pT: 0,
  hc: 1, hs: 0, // the nose's heading against the axle's, from when it could last be told
  thU: 0, th0: 0, pWas: 0, // pitch, counted on round past upside down
  flip: 0, // +1 a backflip under way, -1 a front flip
  n: 0, base: 0, hold: 0, pre: false,
  out: 0, // just round: stopping it for the landing
  tk: 0, // tucked up
  wh: 0, whK: 0, whT: 0, // a whip (-1 left .. 1 right), the strength it takes, how long it's been held
  nh: 0, sm: 0, // hands off, and stretched out behind
  // held on, each goes a step further: a Superman lets go of the bars for
  // the back of the seat, a no-hander lies right back along it
  smT: 0, nhT: 0, sg: 0, lz: 0,
  nc: 0, ncOn: 0, // a Nac-Nac (the lever pulled with the bike whipped): -1 left .. 1 right
  lf: false, lr: false, fbWas: false, rbWas: false, // the brakes, pulled in the air
  try: 0,
});

export class BikePhysics extends CarPhysics {
  // (CarPhysics's constructor calls setSpec before this class's own fields
  // could be set, so everything of the bike's own is made in here)
  setSpec(spec) {
    this.spec = spec;
    const c = spec.car;
    if (!this.bk) {
      this.bk = true;
      this.down = 0; // seconds since the rider came off (0: riding)
      this.crashed = ''; // why, for the game to read (it clears it)
      this.contactsWas = 2;
      this.airWas = 0;
      this.muSeen = 0.9;
      this.backT = 0;
      this.popT = 0; // a clutch pop: the front coming up
      this.leanWas = 0;
      this.sl = { on: 0, dir: 1, k: 0, t: 0 }; // a slide asked for with the back brake
      this.pullT = 9; // how long since they pulled back (for a pop off a lip)
      this.popped = false;
      this.stun = 0; // knocked about by a heavy landing: off the gas for a moment
      this.wob = 0; // a landing that wasn't straight: the bars shaking in their hands
      this.wobT = 0;
      this.yTrim = 0; // the bars going in a touch further, for the tyres' slip
      this.carve = 0; // weight forward in a turn
      this.landFirst = -1;
      this.vWas = 0;
      this.decel = 0;
      this.wheelie = 0;
      this.stoppie = 0;
      this.airS = airState();
      this.wheels = [];
    }
    this.m = spec.mass;
    this.Ix = c.Ix;
    this.Iy = c.Iy;
    this.Iz = c.Iz;
    // how fast the rider gets it round (rad/s, untucked: half as fast again tucked right up)
    this.flipRate = 3.6 + 0.26 * ((spec.stats && spec.stats.tricks) || 8);
    this.R = c.Rr;
    this.cgH = c.cgH;
    this.top = spec.top;
    this.psi = c.psi;
    // (swapped in the garage while rolling, off a bike with more gears: this one's top gear)
    if (this.gear > c.gears.length) this.gear = c.gears.length;
    this.awd = false;
    this.low = false;
    this.lock = 0;
    const m = this.m;
    for (let i = 0; i < 2; i++) {
      const front = i === 0;
      const w = this.wheels[i] || (this.wheels[i] = { d: 0, dv: 0, om: 0, ang: 0, contact: false, fz: 0, slip: 0, steer: 0, cx: 0, cy: 0, cz: 0, hx: 0, hy: 0, hz: 0, mud: 0, surf: 'dirt', sink: 0, water: 0, fl: 0, ft: 0, pen: 0 });
      const W = m * G * (front ? c.frontShare : 1 - c.frontShare); // static load
      const ms = (W / G) * 0.86; // (the wheel itself isn't sprung)
      const hz = front ? c.hzF : c.hzR;
      const k = ms * Math.pow(2 * Math.PI * hz, 2);
      const travel = front ? c.travelF : c.travelR;
      const sag = front ? c.sagF : c.sagR;
      const R = front ? c.Rf : c.Rr;
      const yRest = -(c.cgH - R); // the hub at rest
      w.i = i;
      w.axle = i;
      w.side = 0;
      w.front = front;
      w.x = front ? c.a : -c.b;
      w.z = 0;
      w.R = R;
      w.bump = travel - sag; // (from rest up to full compression)
      w.yTop = yRest + w.bump; // the hub at full compression
      w.dMax = travel; // fully extended
      w.dRest = w.bump;
      w.d0 = w.dRest + W / k; // spring free length (its preload holds the bike up at rest)
      w.k = k;
      w.kp = (14 * k) / travel; // the progressive end of the stroke (air in the forks, the linkage)
      w.c = 2 * c.zeta * Math.sqrt(k * ms);
      w.W = W;
      w.Tb = front ? c.brakeF : c.brakeR;
      w.Iw = front ? c.IwF : c.IwR;
      w.steers = front;
    }
  }

  // ---------------------------------------------------------------- controls
  // (a bike has none of the 4WD's levers)
  toggleLow() {
    return false;
  }

  cycleLock() {
    return false;
  }

  toggleDrive() {
    return false;
  }

  shiftUp() {
    this.manual = true;
    if (this.gear >= this.spec.car.gears.length) return false;
    this.gear++;
    this.shiftT = 0.09;
    return true;
  }

  shiftDown() {
    this.manual = true;
    const C = this.spec.car;
    if (this.gear <= 1) return false;
    const rpmLower = Math.max(0, this.wheels[1].om) * C.gears[this.gear - 2] * RPM;
    if (rpmLower > C.redline * 1.05) return false;
    this.gear--;
    this.shiftT = 0.09;
    return true;
  }

  // up on both wheels, square to the slope under them, rider back on
  reset(x, z, yaw = 0) {
    const C = this.spec.car;
    const hx = Math.cos(yaw), hz = -Math.sin(yaw);
    const hf = this.ground(x + hx * C.a, z + hz * C.a).h;
    const hr = this.ground(x - hx * C.b, z - hz * C.b).h;
    const pitch = Math.atan2(hf - hr, C.wb);
    // yaw about Y, then pitch about the new Z (no roll: upright)
    const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), spp = Math.sin(pitch / 2);
    this.qx = sy * spp;
    this.qy = sy * cp;
    this.qz = cy * spp;
    this.qw = cy * cp;
    this.px = x;
    this.pz = z;
    // high enough that neither tyre starts in the ground
    const { qx, qy, qz, qw } = this;
    const fx = 1 - 2 * (qy * qy + qz * qz), fy = 2 * (qx * qy + qz * qw), fz = 2 * (qx * qz - qy * qw);
    const ux = 2 * (qx * qy - qz * qw), uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz + qx * qw);
    const rl = Math.hypot(fx, fz) || 1;
    let py = -1e9;
    for (const w of this.wheels) {
      const by = w.yTop - w.bump;
      const wx = x + fx * w.x + ux * by, wz = z + fz * w.x + uz * by;
      const off = fy * w.x + uy * by;
      for (let k = -4; k <= 4; k++) {
        const s = k * 0.2 * w.R;
        const need = this.ground(wx + (fx / rl) * s, wz + (fz / rl) * s).h + Math.sqrt(w.R * w.R - s * s);
        py = Math.max(py, need - off);
      }
    }
    this.py = py + 0.01;
    this.vx = this.vy = this.vz = 0;
    this.wx = this.wy = this.wz = 0;
    for (const w of this.wheels) {
      w.d = w.bump;
      w.dv = 0;
      w.om = 0;
      w.contact = false;
      w.pen = 0;
      w.anc = false;
    }
    this.gear = 1;
    this.shiftT = 0;
    this.popT = 0;
    this.leanWas = 0;
    this.sl.on = this.sl.k = this.sl.t = 0;
    this.pullT = 9;
    this.popped = false;
    this.stun = this.wob = this.wobT = 0;
    this.yTrim = 0;
    this.carve = 0;
    this.drowned = false;
    this.steerAngle = 0;
    this.down = 0;
    this.crashed = '';
    this.contactsWas = 2;
    this.airWas = 0;
    this.decel = 0;
    this.vWas = 0;
    this.wheelie = 0;
    this.stoppie = 0;
    Object.assign(this.airS, airState());
    this.fhx = Math.cos(yaw);
    this.fhz = -Math.sin(yaw);
    this.tele.airTime = 0;
    this.tele.impact = 0;
    this.frozen = false;
  }

  // (upside down in a flip the nose points back the way it came: then it's
  // the heading the step worked out)
  get yaw() {
    const { qx, qy, qz, qw } = this;
    const fx = 1 - 2 * (qy * qy + qz * qz), fz = 2 * (qx * qz - qy * qw);
    const uy = 1 - 2 * (qx * qx + qz * qz);
    if (uy > 0.35 && fx * fx + fz * fz > 0.25) return Math.atan2(-fz, fx);
    return Math.atan2(-this.fhz, this.fhx);
  }

  // in the air: when and where it comes down, and how the ground lies there
  airAhead(fhx, fhz) {
    const A = this.airS, C = this.spec.car;
    const g = G * (1 - (this.fun.lowGrav || 0));
    const lift = C.cgH + 0.1; // (the wheels hang down a little)
    const STEP = 0.07;
    let prev = this.py - lift - this.ground(this.px, this.pz).h;
    let tHit = 4;
    for (let i = 1; i <= 57; i++) {
      const t = i * STEP;
      const cl = this.py + this.vy * t - 0.5 * g * t * t - lift - this.ground(this.px + this.vx * t, this.pz + this.vz * t).h;
      if (cl <= 0) {
        tHit = prev > 0 ? t - STEP + (STEP * prev) / (prev - cl) : t - STEP;
        break;
      }
      prev = cl;
    }
    A.tLand = Math.max(0, tHit);
    const lx = this.px + this.vx * tHit, lz = this.pz + this.vz * tHit;
    const sA = this.ground(lx + fhx * 1.2, lz + fhz * 1.2).h, sB = this.ground(lx - fhx * 1.2, lz - fhz * 1.2).h;
    // (coming up short into the face of the next jump they don't match its
    // slope: the front goes in first and the forks take it)
    A.want = clamp(Math.atan2(sA - sB, 2.4) + 0.06, -0.6, 0.2);
  }

  // the rider comes off (the game reads `crashed` and throws them clear)
  crash(why) {
    if (this.down > 0) return;
    this.down = 1e-6;
    this.crashed = why;
  }

  // ---------------------------------------------------------------- step
  step(dt) {
    this.time += dt;
    if (this.frozen) return;
    const sp = this.spec, C = sp.car, c = this.ctrl, T = this.tele, m = this.m;
    const { qx, qy, qz, qw } = this;
    // body axes in the world
    const fx = 1 - 2 * (qy * qy + qz * qz), fy = 2 * (qx * qy + qz * qw), fz = 2 * (qx * qz - qy * qw);
    const ux = 2 * (qx * qy - qz * qw), uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz + qx * qw);
    const rx = 2 * (qx * qz + qy * qw), ry = 2 * (qy * qz - qx * qw), rz = 1 - 2 * (qx * qx + qy * qy);
    const toW = (bx, by, bz, o) => {
      o.x = this.px + fx * bx + ux * by + rx * bz;
      o.y = this.py + fy * bx + uy * by + ry * bz;
      o.z = this.pz + fz * bx + uz * by + rz * bz;
      return o;
    };
    const P = this._p || (this._p = { x: 0, y: 0, z: 0 });
    let Fx = 0, Fy = -m * G, Fz = 0;
    let Tx = 0, Ty = 0, Tz = 0;
    const addF = (x, y, z, ax, ay, az) => {
      Fx += ax;
      Fy += ay;
      Fz += az;
      const dx = x - this.px, dy = y - this.py, dz = z - this.pz;
      Tx += dy * az - dz * ay;
      Ty += dz * ax - dx * az;
      Tz += dx * ay - dy * ax;
    };
    const velAt = (x, y, z, o) => {
      const dx = x - this.px, dy = y - this.py, dz = z - this.pz;
      o.x = this.vx + this.wy * dz - this.wz * dy;
      o.y = this.vy + this.wz * dx - this.wx * dz;
      o.z = this.vz + this.wx * dy - this.wy * dx;
      return o;
    };
    const V = this._v || (this._v = { x: 0, y: 0, z: 0 });
    // the rider turning the bike in the air about a line of their choosing
    // (k: rad/s2). A bike's harder to turn end over end than to spin or
    // roll, so a plain push about a line that isn't one of its own axes
    // would send it off about another as well: laid over in a whip, the
    // swing of the back would drop the nose.
    const turn = (ax, ay, az, k) => {
      const af = (ax * fx + ay * fy + az * fz) * k * this.Ix, au = (ax * ux + ay * uy + az * uz) * k * this.Iy, ar = (ax * rx + ay * ry + az * rz) * k * this.Iz;
      Tx += fx * af + ux * au + rx * ar;
      Ty += fy * af + uy * au + ry * ar;
      Tz += fz * af + uz * au + rz * ar;
    };
    const hl = Math.hypot(fx, fz) || 1;
    let fhx = fx / hl, fhz = fz / hl;
    // (upside down in a flip, or with the nose at the sky, the nose no longer
    // says which way the bike's heading: the axle does, turned by however
    // far the two were apart when the nose last could)
    const A = this.airS;
    {
      const rl = Math.hypot(rx, rz);
      if (rl > 0.3) {
        const hx = rz / rl, hz = -rx / rl;
        if ((uy > 0.35 && hl > 0.5) || this.contactsWas > 0 || this.down > 0) {
          A.hc = hx * fhx + hz * fhz;
          A.hs = hx * fhz - hz * fhx;
        } else {
          fhx = hx * A.hc - hz * A.hs;
          fhz = hx * A.hs + hz * A.hc;
        }
      }
    }
    this.fhx = fhx;
    this.fhz = fhz;
    const vFwd = this.vx * fhx + this.vz * fhz;
    const vLat = this.vx * -fhz + this.vz * fhx; // (+: sliding to the right)
    const speed = Math.hypot(this.vx, this.vz);
    const ws = this.wheels;
    const wf = ws[0], wr = ws[1];
    const grounded = this.contactsWas > 0;
    if (this.down > 0) this.down += dt;
    const down = this.down > 0;

    // --- the rider's hands and feet ------------------------------------------
    let gas = down || this.drowned ? 0 : clamp(c.throttle, 0, 1);
    // (knocked about by a heavy landing: it's a moment before they've got
    // hold of it again)
    if (this.stun > 0) {
      this.stun -= dt;
      gas *= 0.15;
    }
    let fb = down ? 0.15 : clamp(c.brake, 0, 1); // front brake (the lever)
    let rb = down ? 0.3 : clamp(c.handbrake || 0, 0, 1); // back brake (the pedal)
    const leanIn = down ? 0 : clamp(c.lean || 0, -1, 1); // the rider's weight: + forward, - back
    // (the nose's angle, counted on round past straight up: the same as
    // asin(fy) until it's on its back)
    const pitch = Math.atan2(fy, fx * fhx + fz * fhz);
    // --- up in the air ---------------------------------------------------------
    const air0 = !grounded && !down;
    if (air0) {
      if (!A.on) {
        A.on = true;
        A.pT = 0;
        A.thU = A.th0 = A.pWas = pitch;
        A.flip = A.n = A.hold = A.out = 0;
        // (already hauling on it as it left the lip; not if that pull was the
        // pop: then it's a flip only if they keep hold of it)
        A.pre = Math.abs(leanIn) > 0.5 && !this.popped;
        this.popped = false;
      }
      A.thU += wrapAngle(pitch - A.pWas);
      A.pWas = pitch;
      if ((A.pT -= dt) <= 0) {
        this.airAhead(fhx, fhz);
        A.pT = 1 / 24;
      } else A.tLand = Math.max(0, A.tLand - dt);
    } else if (A.on) {
      A.on = false;
      A.flip = A.n = A.hold = A.out = 0;
      A.tLand = 0;
    }
    // a brake pulled once you're up there is a trick: the lever a Superman,
    // the pedal a no-hander (held from the ground, it's still a brake; and
    // with too little air left for one, a brake's all it is). Coming in to
    // land the rider gets back on by themselves, and what you're still
    // holding is a brake again: braking for the corner after a jump is not
    // a crash.
    {
      const fP = !down && c.brake > 0.5, rP = !down && (c.handbrake || 0) > 0.5;
      if (air0 && this.airWas > 0.04) {
        if (fP && !A.fbWas) A.lf = true;
        if (rP && !A.rbWas) A.lr = true;
      }
      if (!fP || !air0) A.lf = false;
      if (!rP || !air0) A.lr = false;
      A.fbWas = fP;
      A.rbWas = rP;
      const room = this.airWas > 0.22 && A.tLand > 0.55, late = A.tLand < 0.3;
      // (the lever with the bike whipped over: a Nac-Nac, a leg swung off
      // over the back of it. It's one or the other for as long as it's held.)
      if (A.lf && !A.ncOn && A.sm < 0.1 && Math.abs(A.wh) > 0.45) A.ncOn = A.wh > 0 ? 1 : -1;
      if (!A.lf) A.ncOn = 0;
      const nc = !!A.ncOn && !late && (room || Math.abs(A.nc) > 0.1);
      const sm = A.lf && !A.ncOn && !late && (room || A.sm > 0.1), nh = A.lr && !late && (room || A.nh > 0.1);
      A.sm = damp(A.sm, sm ? 1 : 0, sm ? 0.09 : 0.07, dt);
      A.nh = damp(A.nh, nh ? 1 : 0, nh ? 0.07 : 0.06, dt);
      A.nc = damp(A.nc, nc ? A.ncOn : 0, nc ? 0.09 : 0.07, dt);
      // (held: the next step. Not both at once: hands off and stretched out
      // is a Rock Solid already.)
      A.smT = sm && A.sm > 0.85 ? A.smT + dt : 0;
      A.nhT = nh && A.nh > 0.85 ? A.nhT + dt : 0;
      const sg = sm && !nh && A.smT > 0.45 && A.tLand > 0.5, lz = nh && !sm && A.nhT > 0.45 && A.tLand > 0.5;
      A.sg = damp(A.sg, sg ? 1 : 0, sg ? 0.1 : 0.07, dt);
      A.lz = damp(A.lz, lz ? 1 : 0, lz ? 0.11 : 0.07, dt);
      if (sm || nc) fb = 0;
      if (nh) rb = 0;
      A.try = air0 && this.airWas > 0.3 && !late && ((A.lf && !sm && !nc) || (A.lr && !nh)) ? 1 : 0;
      A.tk = damp(A.tk, A.flip ? 1 : 0, A.flip ? 0.12 : 0.1, dt);
    }
    // the rider's wrist: with the front coming up they roll off the gas
    // (leaning back, they hold it up at the balance point instead; push it
    // past that and it loops). A keyboard's gas is all or nothing: this is
    // what a real rider's hand does with it.
    // (where it's heading in a quarter of a second: they feel it coming)
    const pRate = this.wx * rx + this.wy * ry + this.wz * rz;
    const pAhead = pitch + clamp(pRate, -3, 3) * 0.3;
    const bal = leanIn < -0.2 ? 0.36 + 0.14 * -leanIn : leanIn > 0.2 ? -0.02 : 0.14;
    const lofted = !wf.contact && wr.contact && grounded && !down;
    // --- a slide, asked for ------------------------------------------------------
    // Stamp the back brake with the bars turned and the back steps out;
    // get on the gas and keep the bars turned and it stays out there, the
    // back tyre spinning and throwing dirt, the rider steering it on the
    // throttle. Straighten up (or roll off for a moment) and it hooks up
    // and drives out. Without that stamp the rider keeps it tidy, as before.
    const SL = this.sl;
    {
      const sIn = down ? 0 : clamp(c.steer, -1, 1);
      const stamp = !down && (c.handbrake || 0) > 0.5;
      if (!SL.on && stamp && grounded && speed > 6 && Math.abs(sIn) > 0.3) {
        SL.on = SL.dir = Math.sign(sIn);
        SL.t = 0;
      }
      if (SL.on) {
        SL.t = stamp || gas > 0.3 ? 0 : SL.t + dt;
        if (down || speed < 3.5 || Math.abs(sIn) < 0.2 || Math.sign(sIn) !== SL.on || SL.t > 0.35 || this.airWas > 0.3) SL.on = 0;
      }
      SL.k = damp(SL.k, SL.on ? 1 : 0, SL.on ? 0.1 : 0.2, dt);
    }
    const slK = SL.k;
    // (how far out they hold it: more with the brake still on, backing it in)
    const slAim = SL.on ? SLIDE_AIM + 0.12 * rb : 0;
    // the back stepping out: they steer it with the gas, easing off as it
    // comes round so a slide doesn't become a spin
    const slideA = speed > 3 ? Math.abs(Math.atan2(vLat, Math.max(1, Math.abs(vFwd)))) : 0;
    {
      const a0 = 0.18 + (SLIDE_AIM + 0.02 - 0.18) * slK;
      if (wr.sliding && slideA > a0) gas *= 1 - 0.85 * clamp((slideA - a0) / (0.3 - 0.12 * slK), 0, 1);
    }
    // leaned over, only as much gas as the tyres have grip to spare for.
    // The back tyre is holding its share of the corner already, and every
    // bit of drive takes load off the front (which is holding the rest):
    // too much and the back steps out or the front pushes wide. They allow
    // a touch more than that, since a little slide is how you steer a dirt
    // bike on the gas. Upright you can spin it all you like.
    {
      const leanNow = Math.min(1.1, Math.abs(Math.asin(clamp(-ry, -1, 1))));
      const lk = clamp((leanNow - 0.1) / 0.2, 0, 1);
      if (lk > 0 && wr.contact && wr.N > 0 && grounded && !down) {
        const ay = G * Math.tan(leanNow); // (the corner this lean is holding)
        const muR = Math.max(0.2, wr.mu || 0.9), muF = Math.max(0.2, wf.mu || muR);
        const needR = (m * ay * C.a) / C.wb, needF = (m * ay * C.b) / C.wb;
        const limR = muR * wr.N;
        const flR = Math.sqrt(Math.max(0, limR * limR - needR * needR)) * 1.08 + 40;
        const flF = Math.max(0, (m * C.frontShare * (G - ay / (muF * 1.06)) * C.wb) / C.cgH) + 60;
        const rpmNow = Math.max(C.idle, Math.max(0, wr.om) * C.gears[this.gear - 1] * RPM);
        const full = (torqueAt(C.torque, rpmNow) * C.gears[this.gear - 1] * C.eff) / wr.R;
        const gMax = full > 1 ? Math.pow(clamp(Math.min(flR, flF) / full, 0, 1), 1 / 0.85) : 1;
        // (in a slide they asked for, it's the spinning that holds it out)
        gas = gas * (1 - lk) + Math.min(gas, gMax + (1 - gMax) * 0.9 * slK) * lk;
      }
    }
    // in the air the rider keeps the back wheel from screaming (or it
    // lands spinning far faster than the bike's going and fires it off);
    // leaning back, they rev it on purpose to lift the nose
    // (and coming out of a flip, whatever they're leaning)
    if (!grounded && (leanIn > -0.2 || A.out > 0) && wr.om * wr.R > Math.max(0, vFwd) * 1.05 + 1) gas = 0;
    if (lofted) {
      gas *= 1 - 0.95 * clamp((pAhead - bal) / 0.18, 0, 1);
      // and a dab of the back brake brings it down if it's going over
      rb = Math.max(rb, 0.9 * clamp((pAhead - bal - 0.1) / 0.2, 0, 1));
    }
    // stopped, holding the brake: feet down, walk it backwards
    if (!down && fb > 0.3 && gas < 0.1 && vFwd < 0.6 && grounded) this.backT += dt;
    else this.backT = 0;
    const paddle = this.backT > 0.35;
    if (paddle) fb = 0;

    // --- gearbox, clutch and engine ------------------------------------------
    const gears = C.gears;
    const omR = wr.om;
    // throwing their weight back on the gas: a wheelie. They knock it down
    // a gear if the engine has the revs for it and pop the clutch, and the
    // front comes up; once it's up they hold that gear rather than shift
    const backNow = leanIn < -0.4 && gas > 0.5;
    if (backNow && this.leanWas > -0.2 && wf.contact && wr.contact && grounded && vFwd > 2) {
      this.popT = 0.32;
      if (!this.manual && this.gear > 1) {
        const rpmL = Math.max(0, omR) * gears[this.gear - 2] * RPM;
        if (rpmL < C.shiftUp * 0.96) {
          this.gear--;
          this.shiftT = 0.05;
        }
      }
    }
    // (pulling back as it gets to a lip: see the pop, where it leaves the ground)
    if (grounded && !down && leanIn < -0.5 && this.leanWas >= -0.5) this.pullT = 0;
    else this.pullT += dt;
    this.leanWas = leanIn;
    if (this.popT > 0) this.popT = backNow && grounded ? this.popT - dt : 0;
    const holdGear = leanIn < -0.2 && gas > 0.5 && !wf.contact && wr.contact;
    if (!this.manual && this.shiftT <= 0) {
      const rpmW = Math.max(0, omR) * gears[this.gear - 1] * RPM;
      const up = holdGear ? C.redline * 0.995 : gas > 0.5 ? C.shiftUp : C.shiftUp * 0.8;
      if (this.gear < gears.length && rpmW > up && wr.contact) {
        this.gear++;
        this.shiftT = 0.11;
      } else if (this.gear > 1) {
        const lower = (rpmW * gears[this.gear - 2]) / gears[this.gear - 1];
        const dn = gas > 0.8 ? C.shiftDown * 1.12 : C.shiftDown * 0.85;
        if (rpmW < dn && lower < C.shiftUp * 0.93) {
          this.gear--;
          this.shiftT = 0.09;
        }
      }
      if (speed < 1.2 && this.gear > 1) this.gear = 1;
    }
    if (this.shiftT > 0) this.shiftT -= dt;
    const shifting = this.shiftT > 0;
    const ratio = gears[this.gear - 1];
    // the clutch bites at idle off the gas, higher up the more gas you give
    // it, so a flat-out launch slips it at the top of the torque
    const bite = C.idle * 1.3 + (C.clutchRpm - C.idle * 1.3) * Math.pow(gas, 0.7);
    const engine = (om) => {
      if (this.drowned) return { T: 0, rpmE: 0, locked: false };
      const rT = om * ratio * RPM;
      // (slipping, the engine runs at the clutch's bite: idle off the gas)
      const rE = rT >= bite ? rT : gas > 0.02 ? bite : C.idle;
      let Te;
      if (gas > 0.02) {
        Te = torqueAt(C.torque, rE) * Math.pow(gas, 0.85) * this.fun.turbo;
        Te *= clamp((C.redline * 1.01 - rE) / (C.redline * 0.035), 0, 1); // the limiter
      } else if (rT > C.idle * 1.1) {
        // off the gas the engine holds you back (a four-stroke much more)
        Te = -C.engineBrake * (clamp((rT - C.idle * 1.1) / 700, 0, 1) * 0.6 + 0.4 * (rT / C.redline));
      } else Te = 0; // (the clutch slips at idle: no creep, no stall)
      if (shifting) Te *= 0.12;
      // (rolling backwards off the gas: the clutch is in. On the gas the
      // engine's turning forwards and the slipping clutch drives the wheel
      // forwards, so it pulls away up a hill or after paddling back)
      if (om < 0 && gas <= 0.02) Te = 0;
      return { T: Te * ratio * C.eff, rpmE: rE, locked: rT >= bite };
    };
    const e0 = engine(omR);
    const eps = 0.05;
    const kE = Math.max(0, -(engine(omR + eps).T - e0.T) / eps);
    this.rpm = this.drowned ? 0 : clamp(e0.rpmE, C.idle * 0.95, C.redline * 1.02);
    // (it revs up and down at its own pace while the clutch slips)
    this.rpmShown = damp(this.rpmShown, this.rpm, e0.locked ? 0.025 : 0.06, dt);
    // the crank spins with the back wheel once the clutch bites
    const IwR = wr.Iw + (e0.locked ? C.Ie * ratio * ratio * 0.6 : 0);

    // --- lean, balance and steering ------------------------------------------
    const lean = Math.asin(clamp(-ry, -1, 1)); // (+: leaned to the right)
    const wRoll = this.wx * fx + this.wy * fy + this.wz * fz;
    const st = down ? 0 : clamp(c.steer, -1, 1); // (+: right)
    const v = Math.max(0, vFwd);
    const kHi = clamp((v - 2.5) / 4.5, 0, 1); // 0 at walking pace, 1 from 25 km/h
    // the corner this speed and grip allow: as tight as the bars let it at
    // low speed, as hard as the tyres hold at speed
    const mu = clamp(this.muSeen, 0.35, 1.2);
    const rMin = C.wb / Math.tan(C.steerMax * (0.85 + 0.15 * (this.carve || 0)));
    // (they leave grip spare for the gas: on it, they stand it up a little
    // and drive out; and with the back stepping out a long way they stand
    // it up some more, so the tyres catch again instead of letting go)
    const gasIn = down ? 0 : clamp(c.throttle, 0, 1);
    // (not in a slide they asked for: there they keep it laid in)
    const slideK = grounded && (wr.sliding || wf.sliding) ? clamp((slideA - 0.12 - 0.42 * slK) / 0.35, 0, 1) : 0;
    // (a berm, the ground banked up into the turn, holds the bike up: they
    // lean harder on it and carry the speed round; off-camber, less)
    let tB = 0;
    if (grounded && Math.abs(c.steer || 0) > 0.05 && v > 4) {
      const hR = this.ground(this.px - fhz * 0.7, this.pz + fhx * 0.7).h;
      const hL = this.ground(this.px + fhz * 0.7, this.pz - fhx * 0.7).h;
      tB = clamp((Math.sign(c.steer) * (hL - hR)) / 1.4, -0.3, 0.45);
    }
    // (weight forward in a turn, sat up on the tank with the inside foot
    // out: the front's loaded and its knobs bite, so they turn tighter and can
    // stay on the gas round it)
    const carveIn = grounded && leanIn > 0.2 && Math.abs(st) > 0.1 && v > 2 ? leanIn : 0;
    this.carve = damp(this.carve || 0, carveIn, 0.08, dt);
    const cv = this.carve;
    const mu0 = mu * 0.88 * (1 + 0.1 * cv) * (1 - 0.14 * gasIn * (1 - 0.6 * cv)) * (1 - 0.35 * slideK);
    const aGrip = G * (tB > 0 ? Math.min(1.5, (mu0 + tB) / (1 - mu0 * tB)) : mu0 * (1 + tB));
    const aMax = Math.min(aGrip, (v * v) / rMin);
    let leanT = Math.atan2(st * aMax, G);
    // at walking pace: the lean the bars' turn needs, no more
    const dDirect = -st * C.steerMax;
    const leanSlow = Math.atan2((v * v * Math.tan(-dDirect)) / C.wb, G);
    leanT = leanSlow + (leanT - leanSlow) * kHi;
    // (and only as far over as there's a tyre under them to lean on: skipping
    // across whoops, or down a landing on one wheel, they keep it up near
    // straight however hard you're steering, and lean it in once it's settled)
    const on = grounded && wf.contact && wr.contact ? clamp(((this.nK ?? 1) - 0.35) / 0.4, 0, 1) : 0;
    const was = this.settled ?? 1;
    this.settled = damp(was, on, on > was ? 0.14 : 0.05, dt);
    if (v > 5) {
      const most = 0.3 + 1.1 * this.settled;
      leanT = clamp(leanT, -most, most);
    }
    // the steering: at speed the front wheel turns as far as the lean asks
    // for (a bike in a steady corner is balanced: its lean and its turn
    // agree); slow, you turn the bars
    const dLean = -Math.atan((C.wb * G * Math.tan(lean)) / Math.max(v * v, 4));
    // (not in a slide they asked for: there it's the back that turns it)
    let dWant = (dDirect + (dLean - dDirect) * kHi) * (1 - 0.6 * slK * kHi);
    // countersteer into a slide (the back steps out: the bars turn into it)
    const beta = speed > 3 ? Math.atan2(vLat, Math.max(1, Math.abs(vFwd))) : 0;
    // (only with the back wheel down: it's the back that's stepping out;
    // and leaned into a corner, only past the few degrees both tyres slip in
    // any hard turn, which isn't a slide)
    const bSl = Math.sign(beta) * Math.max(0, Math.abs(beta) - 0.07 * (1 - 0.6 * slK) * clamp((Math.abs(lean) - 0.08) / 0.2, 0, 1));
    // (in a slide they asked for the front wheel is pointed right down the
    // way the bike's going: it rolls, it doesn't push, and it's the back
    // that does the sliding)
    if (wr.contact) dWant += clamp(-bSl, -0.45 - 0.15 * slK, 0.45 + 0.15 * slK) * (0.75 + 0.25 * slK) * kHi;
    // and they steer the turn the lean asks for: with the tyres slipping a
    // little, the bars go in a touch further than the geometry says, until
    // the bike's turning as fast as its lean balances (then the tyres hold
    // it up, not the rider)
    // (in a corner, with the weight on the tyres: not skipping over whoops)
    const kY = grounded && wf.contact && wr.contact && v > 4 && slideK < 0.5 ? clamp((Math.abs(lean) - 0.06) / 0.12, 0, 1) * clamp(((this.nK ?? 1) - 0.55) / 0.3, 0, 1) : 0;
    if (kY > 0) {
      // (the turn about the vertical: a lean balances G tan(lean) / v of it;
      // no harder than the grip they're riding to)
      const yr = this.wy;
      const yEq = -Math.sign(lean) * Math.min(G * Math.tan(Math.min(Math.abs(lean), 1.1)), aMax * 1.05) / v;
      const dY = (-(yr - yEq) * C.wb) / v;
      if (wf.sliding || wr.sliding) this.yTrim = damp(this.yTrim || 0, 0, 0.15, dt);
      else this.yTrim = clamp((this.yTrim || 0) + dY * kY * dt, -0.035, 0.035);
      dWant += (clamp(dY, -0.06, 0.06) * 0.45 * kY + this.yTrim) * kHi;
    } else this.yTrim = damp(this.yTrim || 0, 0, 0.08, dt);
    // (with the front wheel off the ground, in the air or coming down off a
    // whoop back wheel first, the rider keeps the bars nearly straight:
    // landing the front with them turned at speed would snap it sideways)
    this.fUp = damp(this.fUp || 0, down || wf.contact ? 0 : 1, 0.06, dt);
    if (!grounded) dWant = dDirect * 0.12;
    else if (this.fUp > 0.01 && v > 3) dWant += (dDirect * 0.12 - dWant) * this.fUp;
    // (down on the front wheel alone, a bit sideways: the fork's trail swings
    // it round to follow where the bike's going. Held straight, it'd shove
    // the front across and the back would come right round)
    if (wf.contact && !wr.contact && grounded && v > 4) {
      const kT = clamp((Math.abs(beta) - 0.05) / 0.1, 0, 1);
      dWant += (clamp(-beta, -0.5, 0.5) + dDirect * 0.08 - dWant) * kT;
    }
    if (paddle) dWant = dDirect;
    dWant = clamp(dWant, -C.steerMax, C.steerMax);
    this.steerAngle = damp(this.steerAngle, dWant, 0.035, dt);
    const dl = this.steerAngle;

    // the rider holding it up: a push towards the lean they want, much
    // weaker in the air, a foot down when stopped; a front tyre that has
    // washed out can't be saved
    const mgh = m * G * C.cgH;
    // a whip: steer in the air and they lay it over and swing the back
    // out, and pull it straight again in time for the ground
    {
      const on = air0 && !A.flip && A.out <= 0 && Math.abs(st) > 0.35 && this.airWas > 0.18 && A.tLand > (Math.abs(A.wh) > 0.15 ? 0.62 : 0.9);
      A.wh = damp(A.wh, on ? st : 0, on ? 0.12 : 0.08, dt);
      A.whK = air0 ? Math.max(Math.abs(A.wh), damp(A.whK, 0, 0.3, dt)) : 0;
      // (held, it keeps going over: flat, and right round side on)
      A.whT = on ? A.whT + dt : Math.max(0, A.whT - dt * 3);
    }
    const whBig = smoothstep(0.2, 0.75, A.whT);
    const whK = clamp(A.whK * 1.4, 0, 1);
    if (!down) {
      let Kp = 6 * mgh, Kd = 1.1 * mgh;
      if (!grounded) {
        // (in the air: weak, but quick enough to square it up for the landing;
        // throwing a whip and bringing it back, with everything they've got)
        Kp *= 0.06;
        Kd *= 0.1;
        Kp += (this.Ix * 70 - Kp) * whK;
        Kd += (this.Ix * 13 - Kd) * whK;
      } else if (v < 1.5) {
        // (a foot down)
        Kp *= 2.2;
        Kd *= 1.4;
      }
      // (in a slide they asked for, the inside foot's out and skimming the
      // dirt: that's what holds it up if the front lets go as well)
      const wash = (wf.sliding && wf.contact ? clamp((wf.slideV || 0) / 2.5, 0, 0.85) : 0) * (1 - 0.9 * slK);
      Kp *= 1 - wash;
      Kd *= 1 - wash * 0.6;
      // (the rider can only push it over as hard as the tyres push back: over
      // whoops and bumps, with the wheels skipping light, much less)
      this.nK = damp(this.nK ?? 1, clamp(((wf.N || 0) + (wr.N || 0)) / (m * G * 0.75), 0.12, 1), 0.05, dt);
      if (grounded) {
        Kp *= this.nK;
        Kd *= 0.4 + 0.6 * this.nK;
      }
      // (in the air they bring it upright for the landing, keeping a little
      // of the lean for the corner they're coming down into)
      // (on its back in a flip the same push tips it the other way)
      const leanAir = leanT * 0.3 * (1 - Math.min(1, Math.abs(A.wh) * 2)) + A.wh * (1.05 + 0.25 * whBig);
      // (laid flat in a whip they've still got all of it to pull it back with)
      let tq = Kp * ((grounded ? leanT : leanAir) - lean) * (grounded ? 1 : Math.max(clamp(uy * 2.5, -1, 1), A.flip || A.out > 0 ? -1 : whK)) - Kd * wRoll;
      const cap = (grounded ? 1.6 * Math.max(0.3, this.nK) : 0.25 + 1.1 * whK) * mgh;
      tq = clamp(tq, -cap, cap);
      Tx += fx * tq;
      Ty += fy * tq;
      Tz += fz * tq;
      // and they line it up with where it's going, so it lands straight
      // (hips and a bit of body English: slow, but enough over a jump)
      if (!grounded && this.airWas > 0.04) {
        const hv = Math.hypot(this.vx, this.vz);
        if (hv > 4) {
          const crs = fhz * this.vx - fhx * this.vz, dot = fhx * this.vx + fhz * this.vz;
          // (a whip: the nose swung in the way it's laid over)
          const yb = Math.atan2(crs, dot) - A.wh * (0.8 + 0.4 * whBig);
          const ty = clamp(yb * (1300 + 1100 * whK) - this.wy * (300 + 160 * whK), -850 - 900 * whK, 850 + 900 * whK);
          turn(0, 1, 0, ty / this.Iy);
        }
      }
    }
    // a slide held on the gas and the bars: the rider keeps the bike's
    // turning to what its lean says, so the back steps out and comes back
    // instead of coming all the way round
    if (!down && grounded && v > 4 && (wr.sliding || wf.sliding || slK > 0.02)) {
      const yr = this.wx * ux + this.wy * uy + this.wz * uz;
      const lMost = 1.1 - 0.44 * slK;
      let yEq = -(G * Math.tan(clamp(lean, -lMost, lMost))) / v;
      // (asked for: they swing the back out to where they want it, hold it
      // there, and bring it back in line when they're done with it)
      const out = -SL.dir * beta;
      if (slK > 0.02) yEq -= SL.dir * 3.4 * (slAim - out) * slK * clamp((v - 4) / 3, 0, 1);
      const cap = 900 + 900 * slK;
      const ty = clamp(-(yr - yEq) * (900 + 500 * slK), -cap, cap);
      Tx += ux * ty;
      Ty += uy * ty;
      Tz += uz * ty;
    }
    // a landing that wasn't straight, or on the nose: the bars shake in the
    // rider's hands and the bike weaves under them until they've got it back
    T.wobble = 0;
    if (this.wob > 0.02) {
      this.wobT += dt;
      const env = this.wob * Math.exp(-this.wobT / 0.34);
      if (env < 0.02 || down) this.wob = 0;
      else {
        const s = Math.sin(this.wobT * 21) * env;
        T.wobble = s;
        if (grounded && !down) {
          const k = clamp(v / 10, 0.3, 1);
          const ty = s * 620 * k, tr = Math.cos(this.wobT * 21) * env * 0.42 * mgh * k;
          Tx += ux * ty + fx * tr;
          Ty += uy * ty + fy * tr;
          Tz += uz * ty + fz * tr;
        }
      }
    }
    // the rider's weight: back lifts the front (and the nose in the air),
    // forward holds it down. On the ground it shifts the load between the
    // wheels; in the air, throwing it about turns the bike.
    if (!down) {
      let pt;
      // (in the air they pitch it about the level line across the bike, not
      // its own axle: laid over in a whip the axle points at the ground, and
      // turning it about that would swing the nose round as well)
      let pR = pRate;
      if (grounded) {
        // (back: only so far, once the front's up it's the gas that holds it)
        // (forward in a turn they weight the outside peg too: the front's
        // loaded without the back going light)
        pt = -leanIn * 75 * G * (leanIn > 0 ? 0.3 * (1 - 0.7 * (this.carve || 0)) : 0.26) * (leanIn < 0 && lofted ? clamp((bal - pitch) / 0.15, 0, 1) : 1);
        // (the clutch pop: the flywheel's spin dumped into the back wheel
        // in one go, a kick that lifts the front, gone once it's up)
        if (this.popT > 0) pt += 75 * G * 0.5 * (this.popT / 0.32) * clamp((bal - pitch) / 0.2, 0, 1);
        // (with no lean asked for, a wheelie you didn't mean gets the rider
        // forward over the bars)
        if (leanIn === 0 && !wf.contact && wr.contact && pitch > 0.35) pt -= (pitch - 0.35) * 600;
      } else {
        pt = 0;
        pR = this.wx * -fhz + this.wz * fhx;
        const want = A.want, tL = A.tLand;
        const wB = this.flipRate, wM = wB * 1.5;
        const held = Math.abs(leanIn) > 0.5;
        const dirIn = leanIn < 0 ? 1 : -1; // (back: the nose up and over)
        if (!A.flip) {
          // hauling back (or forward) off the lip, or for a moment once up,
          // with the air to get it all the way round: they go for the flip
          A.hold = held ? A.hold + dt : 0;
          if (!held) A.pre = false;
          const need = (TAU - 0.4) / wM + 0.32;
          if (held && A.out <= 0 && this.airWas > 0.1 && A.hold > (A.pre ? 0.05 : 0.16) && tL > need && Math.abs(lean) < 0.5 && !this.drowned) {
            A.flip = dirIn;
            A.n = 1;
            A.base = Math.round((A.thU - want) / TAU);
          } else if (held && A.hold > 0.2 && this.airWas > 0.3 && tL < need && !A.pre && !A.n && A.out <= 0) A.try = 1; // (asked for one there's no air left for)
        }
        if (A.flip) {
          // round to the landing's angle, as many times as they've gone for
          let left = (want + TAU * (A.base + A.n * A.flip) - A.thU) * A.flip;
          const going = held && dirIn === A.flip;
          // (still holding on as it comes round, with the air for another)
          if (going && left < 1.7 && tL - left / wM > (TAU - 0.4) / wM + 0.3) {
            A.n++;
            left += TAU;
          }
          if (!going && A.n === 1 && left > 4.6) {
            // (let go before it was a quarter round: they bring it back)
            A.flip = 0;
            A.out = 0.7;
          } else if (left < 0.14) {
            A.flip = 0;
            A.out = 0.55;
          } else {
            // as fast as it needs to get round in the air there is (tucked
            // right up if that's what it takes), easing off as it comes
            // round to spot the landing
            const w = Math.min(clamp(left / Math.max(0.1, tL - 0.14), wB * (going ? 1 : 0.8), wM), 1.3 + 4.6 * left);
            pt = this.Iz * clamp(8 * (A.flip * w - pR), -40, 40);
          }
        }
        if (!A.flip) {
          let e0 = wrapAngle(want - pitch);
          if (A.out > 0) {
            // (just round: they stop it dead at the landing's angle)
            A.out -= dt;
            pt = this.Iz * clamp(60 * e0 - 14 * pR, -42, 42);
          } else if (Math.abs(leanIn) < 0.2) {
            // (left alone, the rider lines it up with the ground where it's
            // going to come down, a touch nose-up, back wheel first; kicked
            // nose down off the top of a landing, they throw everything back
            // to catch it)
            // (throwing a whip they hold the nose where it was: laying it
            // over and swinging it round would drop it otherwise)
            // (and on a big jump the bike flies the way it's going: nose up
            // on the way up, level over the top, and only then down to meet
            // the landing, not pointed at it from the moment it leaves)
            {
              const hv = Math.hypot(this.vx, this.vz);
              const path = clamp(Math.atan2(this.vy, Math.max(hv, 3)) * 0.8 + 0.06, -0.7, 0.75);
              e0 = wrapAngle(want + (path - want) * smoothstep(0.35, 1.0, tL) - pitch);
            }
            const dive = clamp((e0 - 0.12) / 0.3, 0, 1);
            pt = -leanIn * 430 + clamp(e0 * (280 + 260 * dive + 2300 * whK) - pR * (110 + 70 * dive + 550 * whK), -300 - 1300 * whK, 300 + 450 * dive + 1300 * whK);
          } else {
            // (their weight thrown back or forward: the nose up or down
            // from there, as far as leaning will take it; less of it as the
            // ground comes up)
            const e = wrapAngle(clamp(want - leanIn * 0.55 * clamp(tL / 0.45, 0.45, 1), -0.95, 0.95) - pitch);
            pt = clamp(e * 900 - pR * 240, -430, 430);
          }
        }
      }
      // (on the ground the rider's legs soak up the pitching)
      if (grounded) {
        pt -= pRate * 140;
        Tx += rx * pt;
        Ty += ry * pt;
        Tz += rz * pt;
      } else turn(-fhz, 0, fhx, pt / this.Iz);
    }

    // --- wheels: contact and suspension travel --------------------------------
    const H = this._h || (this._h = { x: 0, y: 0, z: 0 });
    let contacts = 0, wetWheels = 0, slipSum = 0, scrape = 0, squeal = 0;
    const NS = 9, STEP = 0.2;
    const hs = this._hs || (this._hs = new Float64Array(NS));
    const rc = C.crown;
    for (const w of ws) {
      const R = w.R, Rp = R - rc;
      const sa = w.steers ? dl : 0;
      w.steer = sa;
      const cs = Math.cos(sa), sn = Math.sin(sa);
      // the wheel's forward and its axle
      const wfx = fx * cs - rx * sn, wfy = fy * cs - ry * sn, wfz = fz * cs - rz * sn;
      const ax = rx * cs + fx * sn, ay = ry * cs + fy * sn, az = rz * cs + fz * sn;
      // straight down in the wheel's plane (where the bottom of the tyre is)
      let dx = ax * ay, dy = -1 + ay * ay, dz = az * ay;
      const cphi = Math.sqrt(Math.max(0.0025, 1 - ay * ay)); // (the wheel's lean, cos)
      dx /= cphi;
      dy /= cphi;
      dz /= cphi;
      toW(w.x, w.yTop, 0, P);
      const dPrev = w.d;
      const hx0 = P.x - ux * dPrev, hz0 = P.z - uz * dPrev;
      const bx0 = hx0 + dx * Rp, bz0 = hz0 + dz * Rp; // under the tyre (leaned: off to the side)
      const rl = Math.hypot(wfx, wfz) || 1;
      const rdx = wfx / rl, rdz = wfz / rl;
      let need = -1e9, kBest = 0;
      const gBest = w.gs || (w.gs = { h: 0, mu: 0, rr: 0, kind: 'dirt' });
      for (let k = 0; k < NS; k++) {
        const s = (k - (NS - 1) / 2) * STEP * Rp;
        const g = this.ground(bx0 + rdx * s, bz0 + rdz * s);
        const hh = (hs[k] = g.h + Math.sqrt(Rp * Rp - s * s) * cphi + rc);
        if (hh > need) {
          need = hh;
          kBest = k;
          gBest.h = g.h;
          gBest.mu = g.mu;
          gBest.rr = g.rr;
          gBest.kind = g.kind;
        }
      }
      let sBest = (kBest - (NS - 1) / 2) * STEP * Rp;
      if (kBest > 0 && kBest < NS - 1) {
        const y0 = hs[kBest - 1], y1 = hs[kBest], y2 = hs[kBest + 1];
        const den = y0 - 2 * y1 + y2;
        if (den < -1e-9) {
          const dk = clamp((0.5 * (y0 - y2)) / den, -0.5, 0.5);
          sBest += dk * STEP * Rp;
          need = Math.min(y1 + 0.01, y1 - 0.25 * (y0 - y2) * dk);
        }
      }
      const upY = Math.max(0.15, uy);
      let dC = (P.y - need) / upY;
      let pen = 0;
      w.contact = dC < w.dMax && !this.drownedBody;
      if (dC < 0) {
        pen = -dC;
        dC = 0;
      }
      w.d = w.contact ? dC : Math.min(w.dMax, dPrev + (w.dMax - dPrev) * Math.min(1, dt * 40));
      w.dv = (w.d - dPrev) / dt;
      w.penV = (pen - (w.pen || 0)) / dt;
      H.x = P.x - ux * w.d;
      H.y = P.y - uy * w.d;
      H.z = P.z - uz * w.d;
      w.hx = H.x;
      w.hy = H.y;
      w.hz = H.z;
      w.surf = w.contact ? gBest.kind : 'air';
      w.wfx = wfx;
      w.wfy = wfy;
      w.wfz = wfz;
      if (!w.contact) {
        w.fz = 0;
        w.C = 0;
        w.Cy = 0;
        w.pen = 0;
        w.N = 0;
        continue;
      }
      contacts++;
      // the ground's slope under the tyre, and the tyre's own edge contact
      const e = 0.2;
      const cx0 = H.x + dx * Rp + rdx * sBest, cz0 = H.z + dz * Rp + rdz * sBest;
      const gx = (this.ground(cx0 + e, cz0).h - this.ground(cx0 - e, cz0).h) / (2 * e);
      const gz = (this.ground(cx0, cz0 + e).h - this.ground(cx0, cz0 - e).h) / (2 * e);
      const latx = -rdz, latz = rdx;
      const slopeL = gx * latx + gz * latz;
      const edge = Math.abs(sBest) > 0.06 * Rp;
      const slopeF = edge ? sBest / Math.sqrt(Math.max(1e-4, Rp * Rp - sBest * sBest)) : gx * rdx + gz * rdz;
      let nx = -slopeF * rdx - slopeL * latx, ny = 1, nz = -slopeF * rdz - slopeL * latz;
      const nl = 1 / Math.hypot(nx, ny, nz);
      nx *= nl;
      ny *= nl;
      nz *= nl;
      w.nx = nx;
      w.ny = ny;
      w.nz = nz;
      // the contact patch: round the tyre's profile, then its crown
      w.cx = cx0 - nx * rc;
      w.cy = H.y + dy * Rp - ny * rc;
      w.cz = cz0 - nz * rc;
      w.pen = pen;
      w.g = gBest;
      const wl = this.waterAt(H.x, H.z);
      w.water = clamp((wl - w.cy) / (2 * R), 0, 1.5);
      if (w.water > 0.05) wetWheels++;
    }

    // --- springs and dampers ----------------------------------------------------
    for (const w of ws) {
      if (!w.contact) {
        w.fz = 0;
        continue;
      }
      const comp = w.dMax - w.d; // how far into its stroke
      let fs = w.k * (w.d0 - w.d);
      // (the back: the chain's pull on the swingarm holds it up under power)
      if (!w.front && w.fl > 0) fs += 0.8 * w.fl * (C.cgH / C.wb);
      const dv = -w.dv; // (compressing: positive)
      const pr = comp - 0.62 * w.dMax;
      // (the end of the stroke gives back less than it took)
      if (pr > 0) fs += w.kp * pr * pr * (dv < 0 ? 0.55 : 1);
      // valved: firm for slow movements, blowing off softer for sharp hits
      const av = Math.abs(dv), KNEE = 1.5;
      // (rebound has no blow-off: it holds the bike from springing back up)
      const dvS = av < KNEE || dv < 0 ? dv : KNEE + (av - KNEE) * 0.6;
      let damper = w.c * (dv > 0 ? 0.9 : 2.6) * dvS;
      // the hydraulic bottoming cone in the last third of the stroke
      const zB = clamp(1 - w.d / (0.35 * w.dMax), 0, 1);
      if (dv > 0) damper *= 1 + 7 * zB * zB;
      let bump = 0;
      if (w.pen > 0) {
        const x = w.pen;
        bump = stopForce(160000 * x + 4e6 * x * x, w.penV, 9000, 30000);
      }
      let F = fs + damper + bump;
      if (F > 45000) F = 45000;
      // (springing back faster than the rebound lets it, the shock pulls the
      // bike down against the wheel's own weight: the ground feels nothing)
      if (F < 0) addF(w.hx, w.hy, w.hz, ux * Math.max(F, -0.45 * w.W), uy * Math.max(F, -0.45 * w.W), uz * Math.max(F, -0.45 * w.W));
      w.fz = Math.max(0, F);
    }

    // --- tyres --------------------------------------------------------------------
    let muSum = 0, muN = 0;
    for (const w of ws) {
      w.fl = 0;
      w.ft = 0;
      if (!w.contact || w.fz <= 0) {
        w.C = 0;
        w.Cy = 0;
        w.vl = 0;
        w.vt = 0;
        continue;
      }
      // the wheel's rolling and sideways directions on the ground
      let tlx = w.wfx, tly = w.wfy, tlz = w.wfz;
      const dn = tlx * w.nx + tly * w.ny + tlz * w.nz;
      tlx -= w.nx * dn;
      tly -= w.ny * dn;
      tlz -= w.nz * dn;
      const tll = 1 / (Math.hypot(tlx, tly, tlz) || 1);
      tlx *= tll;
      tly *= tll;
      tlz *= tll;
      // sideways: the rolling direction x the normal (points right)
      const ttx = tly * w.nz - tlz * w.ny, tty = tlz * w.nx - tlx * w.nz, ttz = tlx * w.ny - tly * w.nx;
      w.tl = w.tl || [0, 0, 0];
      w.tt = w.tt || [0, 0, 0];
      w.tl[0] = tlx;
      w.tl[1] = tly;
      w.tl[2] = tlz;
      w.tt[0] = ttx;
      w.tt[1] = tty;
      w.tt[2] = ttz;
      velAt(w.cx, w.cy, w.cz, V);
      w.vl = V.x * tlx + V.y * tly + V.z * tlz;
      w.vt = V.x * ttx + V.y * tty + V.z * ttz;
      const g = w.g;
      let mu = g.mu * (KNOB[g.kind] ?? 1.15) * (C.grip || 1) * (1 - 0.3 * Math.min(1, w.water));
      // (weight forward in a turn: the front bites, the back a little)
      if (this.carve > 0.01) mu *= 1 + this.carve * 0.12;
      // the ground pushes along its normal: the spring takes the part along
      // the bike's up, the forks and swingarm the rest
      w.N = w.fz / Math.max(0.3, w.nx * ux + w.ny * uy + w.nz * uz);
      addF(w.cx, w.cy, w.cz, w.nx * w.N, w.ny * w.N, w.nz * w.N);
      // load sensitivity: twice the load grips less than twice as hard
      mu *= clamp(1 - 0.07 * (w.N / w.W - 1), 0.72, 1.12);
      w.mu = mu;
      muSum += mu * w.N;
      muN += w.N;
      const sb = SLIDE[g.kind] ?? 0.82;
      w.kS = sb + (1 - sb) * Math.exp(-(w.slideV || 0) / 2.5);
      const sRef = 0.18 + 0.05 * Math.abs(w.vl);
      w.C = (mu * w.N) / sRef;
      const sLat = Math.max(0.25, 0.1 * Math.abs(w.vl));
      w.Cy = (mu * w.N) / sLat;
    }
    if (muN > 0) this.muSeen += (muSum / muN - this.muSeen) * Math.min(1, dt * 3);

    // --- the wheels' spin: engine, brakes and the tyres' pull ---------------------
    // Each wheel: Iw (om1 - om0)/dt = drive - brake - R fl, with the tyre
    // linear until it runs out of grip (then it slides at what it can hold)
    const spin = (w, tau, kEw, Tb, Iw) => {
      const R = w.R, om0 = w.om;
      const Cc = w.C || 0;
      const A = Iw / dt + kEw + R * R * Cc;
      const base = (Iw / dt) * om0 + kEw * om0 + tau + R * Cc * (w.vl || 0);
      let om1 = base / A;
      if (Tb > 0) {
        const dir = Math.sign(om1 || w.vl || 1);
        const ob = (base - dir * Tb) / A;
        om1 = Math.sign(ob) !== dir ? 0 : ob;
      }
      let fl = Cc * (R * om1 - (w.vl || 0));
      let ft = -(w.Cy || 0) * (w.vt || 0);
      const lim = (w.mu || 0) * (w.N || 0);
      const tot = Math.hypot(fl, ft);
      w.sliding = false;
      if (Cc > 0 && tot > lim) {
        // past the peak: the tread slides, and holds less the faster it goes
        const k = (lim * (w.kS || 0.85)) / tot;
        fl *= k;
        ft *= k;
        w.sliding = true;
        // the wheel with the tyre only pulling what it can
        const net = tau - R * fl;
        if (Tb > 0 && Math.abs(om0) < 0.05 && Math.abs(net) <= Tb) om1 = 0;
        else {
          const dir = Math.sign(om0 || net || 1);
          om1 = om0 + (dt * (net - (Tb > 0 ? dir * Tb : 0))) / (Iw + kEw * dt);
          if (Tb > 0 && Math.sign(om1) !== dir && Math.abs(om0) > 0) om1 = 0;
        }
      }
      // the frame takes the other side of the wheel's spin-up (in the air
      // the gas lifts the nose and the brake drops it)
      const spinUp = (Iw * (om1 - om0)) / dt;
      w.om = om1;
      w.fl = fl;
      w.ft = ft;
      return spinUp;
    };
    // the rider's hand on the lever: squeezed to just short of locking the
    // front (a locked front can't steer, it slides straight on), and gentler
    // leaned over or turning in, where the tyre's holding the corner too and
    // a handful takes the weight off the back, which then swings round to
    // the low side and runs the bike wide. They brake with the back instead
    // and back it into the turn, sliding it but not locking it solid.
    let brF = wf.Tb * fb, brR = wr.Tb * rb;
    if (!down && grounded && speed > 2) {
      const ay = G * Math.tan(Math.min(1.1, Math.abs(lean)));
      const lkT = Math.max(clamp((Math.abs(lean) - 0.05) / 0.4, 0, 1), clamp((Math.abs(st) - 0.15) / 0.5, 0, 1) * 0.7);
      if (fb > 0 && wf.contact && wf.N > 0) {
        const limF = (wf.mu || 1) * wf.N;
        const needF = Math.min(limF * 0.95, (m * ay * C.b) / C.wb);
        const cap = Math.sqrt(limF * limF - needF * needF) * wf.R * 0.92 * (1 - 0.55 * lkT);
        if (brF > cap) {
          const rbAdd = (lkT * (brF - cap)) / Math.max(1, wf.Tb);
          rb = Math.min(1, rb + rbAdd * 0.8);
          brR = wr.Tb * rb;
          brF = cap;
        }
      }
      // (stamped on to slide it, it locks: that's the point)
      if (rb > 0 && wr.contact && wr.N > 0 && lkT > 0 && !SL.on) {
        const limR = (wr.mu || 1) * wr.N;
        const needR = Math.min(limR * 0.95, (m * ay * C.a) / C.wb);
        brR = Math.min(brR, Math.sqrt(limR * limR - needR * needR) * wr.R * (1 + 2.5 * (1 - lkT)));
      }
    }
    const sF = spin(wf, 0, 0, brF, wf.Iw);
    const sR = spin(wr, e0.T, kE, brR, IwR);
    // (the axle points right: a wheel spinning up pushes the frame nose-up)
    {
      const cs = Math.cos(dl), sn = Math.sin(dl);
      const axF = rx * cs + fx * sn, ayF = ry * cs + fy * sn, azF = rz * cs + fz * sn;
      const k = clamp(sF, -3000, 3000), kr = clamp(sR * (wr.Iw + C.Ie * ratio) / IwR, -3000, 3000);
      Tx += axF * k + rx * kr;
      Ty += ayF * k + ry * kr;
      Tz += azF * k + rz * kr;
    }
    for (const w of ws) {
      if (!w.contact || !(w.C > 0)) {
        w.slip = 0;
        w.slideV = 0;
        w.ang += w.om * dt;
        continue;
      }
      let fl = w.fl;
      const ft = w.ft;
      // rolling drag (soft sand and mud)
      const rr = w.g.rr * (w.g.kind === 'sand' ? 0.9 : 0.75) * w.N * Math.tanh((w.vl || 0) / 0.4);
      fl -= rr;
      w.fl = fl;
      w.slip = Math.abs(w.R * w.om - w.vl);
      slipSum += w.slip;
      w.slideV = w.sliding ? Math.hypot(w.R * w.om - w.vl, w.vt) : 0;
      const hard = HARD[w.g.kind] || 0;
      if (hard) squeal = Math.max(squeal, hard * clamp((w.slideV - 1.2) / 6, 0, 1));
      const [tlx, tly, tlz] = w.tl, [ttx, tty, ttz] = w.tt;
      addF(w.cx, w.cy, w.cz, tlx * fl + ttx * ft, tly * fl + tty * ft, tlz * fl + ttz * ft);
      // (leaned over, the tyres touch down outboard of the weight, so
      // braking twists the bike out of the turn: the rider holds most of
      // that, with the bars and their body)
      if (fl < 0 && !down) {
        const ox = w.cx - this.px, oz = w.cz - this.pz;
        Ty -= 0.75 * (oz * tlx - ox * tlz) * fl;
      }
      w.ang += w.om * dt;
    }

    // feet down, walking it backwards
    if (paddle) {
      const want = -1.1;
      const f = clamp((want - vFwd) * m * 3, -m * 1.5, m * 1.5);
      Fx += fhx * f;
      Fz += fhz * f;
    }

    // stopped (on the brakes, or stood on a slope): the tyres hold like
    // rubber does, a little give and then they grip
    const parked = gas < 0.05 && !paddle && contacts === 2 && speed < 0.4 && (fb + rb > 0.05 || uy < 0.995);
    for (const w of ws) {
      if (!parked || !w.contact || !(w.N > 0)) {
        w.anc = false;
        continue;
      }
      if (!w.anc) {
        w.anc = true;
        w.ax = w.cx;
        w.ay = w.cy;
        w.az = w.cz;
      }
      velAt(w.cx, w.cy, w.cz, V);
      let ex = w.cx - w.ax, ey = w.cy - w.ay, ez = w.cz - w.az;
      const en = ex * w.nx + ey * w.ny + ez * w.nz;
      ex -= w.nx * en;
      ey -= w.ny * en;
      ez -= w.nz * en;
      const vn = V.x * w.nx + V.y * w.ny + V.z * w.nz;
      const K = 12000, Cd = 1200;
      let sx = -K * ex - Cd * (V.x - w.nx * vn), sy = -K * ey - Cd * (V.y - w.ny * vn), sz = -K * ez - Cd * (V.z - w.nz * vn);
      const lim = w.mu * w.N, mag = Math.hypot(sx, sy, sz);
      if (mag > lim) {
        const k = lim / mag;
        sx *= k;
        sy *= k;
        sz *= k;
        const el = Math.hypot(ex, ey, ez);
        if (el > 1e-6) {
          const keep = Math.min(1, lim / K / el);
          w.ax = w.cx - ex * keep;
          w.ay = w.cy - ey * keep;
          w.az = w.cz - ez * keep;
        }
      }
      addF(w.cx, w.cy, w.cz, sx, sy, sz);
    }

    // --- the bike (and the rider) against the ground --------------------------------
    const pts = C.hull;
    const hp = this._hullPen && this._hullPen.length === pts.length ? this._hullPen : (this._hullPen = new Float64Array(pts.length));
    let hit = 0, hitWhat = '';
    for (let k = 0; k < pts.length; k++) {
      const pt = pts[k];
      // (once they're off, the rider's no longer on it)
      if (down && pt.kind === 'rider') {
        hp[k] = 0;
        continue;
      }
      const [bx, by, bz] = pt.p;
      toW(bx, by, bz, P);
      const g = this.ground(P.x, P.z);
      const pen = g.h - P.y;
      if (pen <= 0) {
        hp[k] = 0;
        continue;
      }
      const e = 0.15;
      let nx = -(this.ground(P.x + e, P.z).h - this.ground(P.x - e, P.z).h) / (2 * e);
      let nz = -(this.ground(P.x, P.z + e).h - this.ground(P.x, P.z - e).h) / (2 * e);
      const sl = Math.hypot(nx, nz);
      if (sl > 1.33) {
        nx *= 1.33 / sl;
        nz *= 1.33 / sl;
      }
      const nl = 1 / Math.hypot(nx, 1, nz);
      nx *= nl;
      nz *= nl;
      const ny = nl;
      const pn = pen * ny;
      const pv = (pn - hp[k]) / dt;
      hp[k] = pn;
      velAt(P.x, P.y, P.z, V);
      const N = stopForce(40000 * pn + 6e5 * pn * pn, pv, 2600, 9000);
      const vn = V.x * nx + V.y * ny + V.z * nz;
      const tx = V.x - nx * vn, ty = V.y - ny * vn, tz = V.z - nz * vn;
      const vt = Math.hypot(tx, ty, tz);
      const fr = vt > 1e-3 ? Math.min(0.5 * N, vt * 900) / vt : 0;
      addF(P.x, P.y, P.z, nx * N - tx * fr, ny * N - ty * fr, nz * N - tz * fr);
      scrape += N;
      if ((pt.kind === 'bar' || pt.kind === 'body' || pt.kind === 'rider') && N > hit) {
        hit = N;
        hitWhat = pt.kind;
      }
    }

    // --- water: drag, and an engine that drowns -------------------------------------
    let depth = 0;
    {
      const wl = this.waterAt(this.px, this.pz);
      const g0 = this.ground(this.px, this.pz).h;
      depth = Math.max(0, wl - g0);
      if (wl > this.py - C.cgH) {
        const sub = clamp((wl - (this.py - C.cgH)) / 1.1, 0, 1);
        const kd = 160 * sub;
        Fx -= this.vx * kd * (1 + Math.abs(this.vx) * 0.5);
        Fz -= this.vz * kd * (1 + Math.abs(this.vz) * 0.5);
        Fy += m * G * 0.25 * sub - this.vy * kd * 2;
        toW(C.intake[0], C.intake[1], C.intake[2], P);
        if (!this.drowned && this.waterAt(P.x, P.z) > P.y) this.drowned = true;
      }
    }

    // --- air ------------------------------------------------------------------------
    {
      const v2 = this.vx * this.vx + this.vy * this.vy + this.vz * this.vz;
      const vv = Math.sqrt(v2);
      if (vv > 0.1) {
        const k = 0.5 * 1.2 * C.Cd * C.A * vv;
        Fx -= k * this.vx;
        Fy -= k * this.vy;
        Fz -= k * this.vz;
      }
    }
    // --- the jump park's lips: an even send --------------------------------------
    // On the run at one of its big jumps, on the gas and somewhere near the
    // pace the jump was built for, the bikes are evened out: a 125 held
    // flat and a 450 held flat leave the lip at the same speed, and come
    // down on the same slope. Off the gas, or well short of the pace, it's
    // all yours (roll it and you'll case it).
    this.sendV = 0;
    if (this.world.sendAt && wr.contact && !down && gasIn > 0.5) {
      const vd = this.world.sendAt(this.px, this.pz);
      if (vd > 0) {
        const v = this.vx * fx + this.vy * fy + this.vz * fz;
        const r = v / vd;
        const win = clamp((r - 0.78) / 0.06, 0, 1) * clamp((1.3 - r) / 0.06, 0, 1) * clamp((gasIn - 0.5) / 0.3, 0, 1);
        const a = clamp((vd - v) * 6, -8, 5.5) * win;
        Fx += fx * m * a;
        Fy += fy * m * a;
        Fz += fz * m * a;
        this.sendV = vd;
      }
    }
    if (contacts === 0 && this.fun.lowGrav) Fy += m * G * this.fun.lowGrav;

    // --- integrate ------------------------------------------------------------------
    const ax_ = Fx / m, ay_ = Fy / m, az_ = Fz / m;
    const vyWas = this.vy;
    this.vx += ax_ * dt;
    this.vy += ay_ * dt;
    this.vz += az_ * dt;
    this.px += this.vx * dt;
    this.py += this.vy * dt;
    this.pz += this.vz * dt;
    const tbx = (Tx * fx + Ty * fy + Tz * fz) / this.Ix;
    const tby = (Tx * ux + Ty * uy + Tz * uz) / this.Iy;
    const tbz = (Tx * rx + Ty * ry + Tz * rz) / this.Iz;
    this.wx += (fx * tbx + ux * tby + rx * tbz) * dt;
    this.wy += (fy * tbx + uy * tby + ry * tbz) * dt;
    this.wz += (fz * tbx + uz * tby + rz * tbz) * dt;
    const ad = Math.exp(-dt * (contacts ? 0.6 : 0.25));
    this.wx *= ad;
    this.wy *= ad;
    this.wz *= ad;
    const wlen = Math.hypot(this.wx, this.wy, this.wz);
    if (wlen > 14) {
      const k = 14 / wlen;
      this.wx *= k;
      this.wy *= k;
      this.wz *= k;
    }
    const hh = 0.5 * dt;
    const dqx = (this.wx * qw + this.wy * qz - this.wz * qy) * hh;
    const dqy = (this.wy * qw + this.wz * qx - this.wx * qz) * hh;
    const dqz = (this.wz * qw + this.wx * qy - this.wy * qx) * hh;
    const dqw = -(this.wx * qx + this.wy * qy + this.wz * qz) * hh;
    const nqx = qx + dqx, nqy = qy + dqy, nqz = qz + dqz, nqw = qw + dqw;
    const ql = 1 / Math.hypot(nqx, nqy, nqz, nqw);
    this.qx = nqx * ql;
    this.qy = nqy * ql;
    this.qz = nqz * ql;
    this.qw = nqw * ql;

    // --- did that put you on the ground? -----------------------------------------------
    const air = contacts === 0;
    if (!air) this.wheelie = !wf.contact && wr.contact ? this.wheelie + dt : 0;
    // (stood on its nose on the front brake)
    this.stoppie = !air && !down && wf.contact && !wr.contact && fb > 0.2 && speed > 2 && pitch < -0.1 ? this.stoppie + dt : 0;
    // leaving the ground: a pop. Pull back just as the bike gets to the lip
    // and the rider springs up off the pegs with the suspension coming
    // back: it leaves higher than it would have, the steeper the lip the
    // more. (Too early is a wheelie up the face and no pop at all; and
    // still pulling once it's up is a backflip.)
    if (!down && contacts === 0 && this.contactsWas > 0) {
      T.pop = 0;
      if (this.pullT < POP_T1 && this.vy > 2.5 && speed > 6) {
        const q = 1 - smoothstep(POP_T0, POP_T1, this.pullT);
        // (up, not along: it goes higher and hangs longer, and comes down
        // about where it would have, on the landing that was built for it)
        const vy1 = this.vy + Math.min(POP_MOST, this.vy * POP_K) * q;
        const kx = 1 - POP_HOLD * (1 - this.vy / vy1);
        this.vx *= kx;
        this.vz *= kx;
        this.vy = vy1;
        T.pop = q;
        T.pops = (T.pops || 0) + 1;
        this.popped = true;
      }
    }
    if (!down) {
      // landing: how square it came down to the slope
      if (contacts > 0 && this.contactsWas === 0 && this.airWas > 0.25) {
        const hA = this.ground(this.px + fhx * 1.2, this.pz + fhz * 1.2).h;
        const hB = this.ground(this.px - fhx * 1.2, this.pz - fhz * 1.2).h;
        const slope = Math.atan2(hA - hB, 2.4);
        const rel = pitch - slope;
        // how hard, square to the slope
        const sn = 1 / Math.hypot(1, (hA - hB) / 2.4);
        const vIn = -(vyWas * sn - vFwd * ((hA - hB) / 2.4) * sn);
        T.landV = vIn;
        T.lands = (T.lands || 0) + 1;
        T.landAir = this.airWas;
        if (vIn > 12.5) this.crash('CASED IT');
        // (still stretched out behind it, or with their hands in the air)
        else if (A.sm > 0.35 || A.nh > 0.5 || Math.abs(A.nc) > 0.4) this.crash('BAILED');
        else if (Math.abs(lean) > 0.62 && vIn > 3) this.crash('CRASHED');
        else if (rel < -0.62 && wf.contact && !wr.contact) this.crash('OVER THE BARS');
        else if (rel > 0.95) this.crash('LOOPED OUT');
        // and short of a crash, how it came down still counts: flat and
        // heavy out of the sky and the bike stops dead under them for a
        // moment; not pointing the way it's going, or front wheel first, and
        // the bars shake; wheels together down the slope and it just flows
        T.landHv = T.landCk = T.landNs = T.landGood = 0;
        if (!this.down) {
          const hv = clamp((vIn - 8.6) / 3.6, 0, 1);
          const ck = clamp((slideA - 0.2) / 0.45, 0, 1);
          const ns = clamp((-rel - 0.3) / 0.3, 0, 1);
          const lose = 0.2 * hv + 0.1 * ck + 0.08 * ns;
          this.vx *= 1 - lose;
          this.vz *= 1 - lose;
          if (hv > 0.12) this.stun = Math.max(this.stun, 0.12 + 0.4 * hv);
          const wb = Math.max(ck, ns * 0.75, hv * 0.45);
          if (wb > 0.1 && wb > this.wob * Math.exp(-this.wobT / 0.34)) {
            this.wob = wb;
            this.wobT = 0;
          }
          T.landHv = hv;
          T.landCk = ck;
          T.landNs = ns;
          T.landGood = vIn < 5.6 && slideA < 0.14 && Math.abs(rel) < 0.26 && Math.abs(lean) < 0.2 && slope < -0.1 && this.airWas > 0.8 ? 1 : 0;
        }
      }
      if (!this.down) {
        if (contacts > 0 && Math.abs(lean) > 1.15) this.crash('LOWSIDE');
        // (upside down on purpose is not a crash until it touches something)
        else if (pitch > 1.2 && (contacts > 0 || (this.airWas < 0.3 && !A.flip))) this.crash('LOOPED OUT');
        else if (pitch < -1.0 && (contacts > 0 || (this.airWas < 0.3 && !A.flip))) this.crash('OVER THE BARS');
        else if (uy < 0.15 && (contacts > 0 || scrape > 0 || !(A.flip || A.out > 0 || (A.whK > 0.25 && uy > -0.2)))) this.crash('CRASHED');
        else if (speed > 6 && slideA > 1.2 && contacts > 0) this.crash('LOWSIDE');
        else if (hit > m * G * (hitWhat === 'rider' ? 0.25 : 0.55)) this.crash(hitWhat === 'bar' ? 'LOWSIDE' : 'CRASHED');
        else if (this.drowned) this.crash('DROWNED IT');
      }
      // a sudden stop (a rock, a tree, a wall)
      const dec = speed > 0.5 ? -(ax_ * this.vx + az_ * this.vz) / speed : 0;
      this.decel += (dec - this.decel) * Math.min(1, dt * 25);
      if (!this.down && this.decel > 42) this.crash('HIT IT');
    }
    this.vWas = speed;
    this.contactsWas = contacts;
    this.airWas = air ? this.airWas + dt : 0;

    // --- telemetry ------------------------------------------------------------------
    T.speed = speed;
    T.u = vFwd;
    T.v = vLat;
    T.slip = speed > 1.5 ? Math.atan2(vLat, Math.abs(vFwd)) : 0;
    T.pitch = pitch;
    T.roll = lean;
    T.lean = lean;
    T.leanT = leanT;
    T.yawRate = this.wx * ux + this.wy * uy + this.wz * uz;
    T.airborne = air;
    T.airTime = air ? T.airTime + dt : 0;
    T.ground = contacts / 2;
    T.wet = wetWheels / 2;
    T.rpmN = clamp(0.11 + (0.89 * (this.rpmShown - C.idle)) / (C.redline - C.idle), 0.05, 1.05);
    T.brakeLight = fb > 0.05 || rb > 0.05 ? 1 : 0;
    T.frontBrake = fb;
    T.rearBrake = rb;
    T.handbrake = rb;
    T.awd = false;
    T.manual = this.manual;
    T.boostLeft = 0;
    T.boosting = false;
    T.boost = 0;
    T.rpm = this.rpmShown;
    T.power = this.drowned || down ? 0 : gas;
    T.thrustN = T.power;
    T.steerAngle = dl;
    T.reverse = paddle ? 1 : 0;
    T.gear = this.gear;
    T.low = false;
    T.lock = 0;
    T.lockName = 'OPEN';
    T.wheels = ws;
    T.scrape = scrape;
    T.depth = depth;
    T.drowned = this.drowned;
    T.wheelSlip = slipSum / 2;
    T.squeal = squeal;
    T.burnout = 0;
    T.clutch = e0.locked ? 0 : 1;
    T.shifting = shifting;
    T.wheelie = this.wheelie;
    T.stoppie = this.stoppie;
    // the air: how far round it's been since the lip (rad, + backwards: it
    // keeps the last jump's until the next), and what the rider's doing
    if (A.on) T.rot = A.thU - A.th0;
    T.flip = A.flip;
    T.whip = A.wh;
    T.nohand = A.nh;
    T.sman = A.sm;
    T.tuck = A.tk;
    T.sgrab = A.sg;
    T.lazy = A.lz;
    T.nac = A.nc;
    T.whipBig = whBig;
    T.tLand = air ? A.tLand : 0;
    T.trickTry = A.try;
    T.slideK = slK; // a slide held on purpose, and which way the bars are turned
    T.slideDir = SL.dir;
    T.down = this.down;
    T.lean = lean;
    T.leanIn = 0;
    T.rider = leanIn;
    T.surface = wr.surf === 'air' ? wf.surf : wr.surf;
    T.fx = fx; T.fy = fy; T.fz = fz; T.ux = ux; T.uy = uy; T.uz = uz; T.rx = rx; T.ry = ry; T.rz = rz;
    // the end of the exhaust (high on the right, behind the seat)
    toW(C.exhaust[0], C.exhaust[1], C.exhaust[2], P);
    T.nozzle.x = P.x; T.nozzle.y = P.y; T.nozzle.z = P.z;
    T.nozzleVel.x = this.vx; T.nozzleVel.y = this.vy; T.nozzleVel.z = this.vz;
    T.gLong = (ax_ * fhx + az_ * fhz) / G;
    T.gLat = (ax_ * -fhz + az_ * fhx) / G;
    const imp = Math.max(0, -this.vy) * (scrape > 3000 ? 1 : 0);
    if (imp > T.impact) T.impact = imp;
  }
}
