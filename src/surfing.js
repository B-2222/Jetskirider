// Surfing: off the ski or the boat with a surfboard, paddle into the line-up,
// sit and wait for a set, catch a wave, pop up and ride it. Pure JS (no
// three.js): the board and rider physics, and the judging, so they can be
// tested on their own (tools: node, the real Waves and Surf).
//
// The physics, in short:
// - The board planes on the water's surface. Gravity pulls it down the slope
//   it is sitting on, and the slope moves: a wave face rolling in at 8.5 m/s
//   (SURF.c). Drag is against the water, and the water near a breaking crest
//   is itself surging forward, so a board paddled hard near the peak gets
//   picked up and carried: that is catching a wave. Too far out, where the
//   face is still gentle, it just rolls under you.
// - Standing, the fins and the rail stop it sliding sideways, so it goes
//   through the water the way it points, and the water on a wave is moving:
//   at the foot of it hardly at all (so the wave comes up under you and
//   lifts you onto its face), from half way up nearly as fast as the wave
//   (so up there you go over the wave the way the board points). Speed is
//   the slope under the board: down the face you gain it, up it you spend
//   it, and low on the face the wave lifting you keeps feeding it (about
//   11 m/s on a good wave, which is what it takes to stay ahead of a curl
//   peeling at 7.5 m/s). Down, a turn off the bottom, and back up: that is
//   how you make speed, as it is on a real wave.
// - Turns are banked: the harder you lean on the rail, the tighter it turns
//   (a = g tan(lean), up to about 1.6 g on a shortboard, as measured on real
//   surfers through bottom turns). Ask for more than the fins can hold
//   (weight on the tail) and the tail lets go in a fan of spray.
// - Off the lip you fly; land with the board under you and going your way,
//   or it's a wipeout. The lip landing on you, going over the falls, a nose
//   dive on a late drop, or a rail caught at low speed: a wipeout too, and
//   the bigger the wave the longer it holds you down.
//
// Controls (inp): fwd (paddle / weight forward), back (sit up / weight back),
// steer (-1 left .. 1 right), act (held: Space, X, the TRICK button), and
// actHit (pressed this step): pop up, duck dive, pump, grab.

import { SURF, SHAPE } from './surf.js';

const G = 9.81;
const DEG = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// How the water on a wave is drawn in with it (SurfRider.drawIn): top: how
// much of the wave's speed it has from half way up the face (f1) to the top;
// f0: where on the face (0 its foot, 1 its top) it starts to. power: what
// the wave lifting you gives a board holding a line low on a steep face
// (m2/s3): its drag is set so that it does nine tenths of its top speed there
export const DRAW = { top: 0.9, f0: -0.05, f1: 0.55, power: 30 };
const drawK = (frac) => DRAW.top * smooth(DRAW.f0, DRAW.f1, frac);
const wrap = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
// A critically damped spring, stepped exactly: o[kx] eases to the target with
// no kink at either end and no overshoot, carrying on from the speed it has
// (o[kv]). wn: how quick (it is nine tenths of the way there after 3.9 / wn s)
const springTo = (o, kx, kv, target, wn, dt) => {
  const e = Math.exp(-wn * dt);
  const d0 = o[kx] - target;
  const b = o[kv] + wn * d0;
  o[kx] = target + (d0 + b * dt) * e;
  o[kv] = (o[kv] - wn * b * dt) * e;
};

// The boards. L, W, T: length, width, thickness (m); vol: litres. paddle:
// a flat-out paddle (m/s; sprints measured on surfers are 1.8 to 1.9).
// lean: the hardest rail angle (tan of it is the most g a turn can pull).
// rail: seconds from rail to rail. drag: planing drag (per metre). pivot:
// how much weight on the tail tightens a turn. spin: in the air (rad/s).
// top: how fast it goes down the line on a steep face (m/s over the wave).
// pearl: how easily the nose digs on a steep drop (not used any more). feet: where your back and
// front foot go (m from the middle). flip: end over end in the air (rad/s; a
// longboard doesn't). pick: how early a wave picks it up as you paddle in
// (volume and length: the bigger the board, the gentler the face it gets
// going on).
export const BOARDS = [
  {
    id: 'short', name: "6'0\" SHORTBOARD", short: 'SHORTBOARD', L: 1.83, W: 0.49, T: 0.062, vol: 28, fins: 3, tail: 'squash',
    nose: 0.3, rocker: [0.13, 0.065], top: 13, paddle: 1.8, lean: 58 * DEG, rail: 0.2, drag: 0.026, pivot: 1, spin: 8.2, flip: 7.8, pick: 0.85, pearl: 1, duck: true,
    feet: [-0.5, 0.12], deck: 0xf2efe6, rails: 0x2f80c8, pad: 0x26292e,
    about: 'Quick from rail to rail and the tightest turns. Harder to catch waves on.',
  },
  {
    id: 'fish', name: "5'8\" FISH", short: 'FISH', L: 1.73, W: 0.535, T: 0.066, vol: 34, fins: 2, tail: 'swallow',
    nose: 0.36, rocker: [0.09, 0.045], top: 14, paddle: 1.9, lean: 52 * DEG, rail: 0.25, drag: 0.021, pivot: 0.8, spin: 7.2, flip: 6.8, pick: 1.0, pearl: 0.85, duck: true,
    feet: [-0.46, 0.13], deck: 0xf7e7c4, rails: 0xe0663a, pad: 0x3a2c24,
    about: 'Wide and flat: fast down the line and easy to catch waves. Skates in the big ones.',
  },
  {
    id: 'step', name: "6'10\" STEP-UP", short: 'STEP-UP', L: 2.08, W: 0.49, T: 0.07, vol: 38, fins: 3, tail: 'pin',
    nose: 0.26, rocker: [0.15, 0.075], top: 13.5, paddle: 1.95, lean: 55 * DEG, rail: 0.28, drag: 0.024, pivot: 0.75, spin: 6.0, flip: 5.6, pick: 1.0, pearl: 0.55, duck: true,
    feet: [-0.6, 0.12], deck: 0xeef2f4, rails: 0x1d2d44, pad: 0x1b1d20,
    about: 'Longer, with a pin tail and more rocker: for the big sets and late drops.',
  },
  {
    id: 'long', name: "9'2\" LONGBOARD", short: 'LONGBOARD', L: 2.79, W: 0.57, T: 0.076, vol: 72, fins: 1, tail: 'square',
    nose: 0.46, rocker: [0.11, 0.05], top: 11.5, paddle: 2.2, lean: 40 * DEG, rail: 0.55, drag: 0.027, pivot: 0.45, spin: 3.2, flip: 0, pick: 1.4, pearl: 0.7, duck: false,
    feet: [-0.78, 0.0], deck: 0xf4ead8, rails: 0x3f8f6b, pad: null, nose10: true,
    about: 'Catches anything and glides. Walk to the nose (hold W while you trim) to hang ten.',
  },
];
export const boardById = (id) => BOARDS.find((b) => b.id === id) || BOARDS[0];

// how long the various states take (s)
const POP_T = 0.38; // prone to standing (the long one is a bit slower)
const SIT_T = 0.45; // lying down or sitting up
const DUCK_T = 1.05;
const TURTLE_T = 1.45;
// how far behind the break (in tube lengths, SURF.curl) the barrel shuts on
// whoever is still in it
export const TUBE_SHUT = 1.36;

export class SurfRider {
  // env: { sample(x, z, t, out) -> { h, nx, nz, vy, ux, uz, foam },
  //        surf: the Surf (where the waves are), depth(x, z) -> m of water }
  constructor(board, env) {
    this.env = env;
    this.surf = env.surf;
    this.setBoard(board);
    this.x = this.y = this.z = 0;
    this.vx = this.vy = this.vz = 0;
    this.yaw = 0;
    this.lean = 0; // rail angle, + is the right rail down
    this.slip = 0; // sideways speed (m/s)
    this.mode = 'sit';
    this.modeT = 0;
    this.prev = 'sit';
    this.t = 0;
    this.weight = 0; // -1 back .. 1 forward
    this.crouch = 0;
    this.stroke = 0; // paddling phase (0..1, an arm each half)
    this.stroking = 0;
    this.pumpCool = 0;
    this.pumpT = 0;
    this.caught = false;
    this.caughtT = 0;
    this.rideT = 0;
    this.barrelT = 0;
    this.turnRate = 0;
    this.nose = 0; // a longboard: how far up the board you've walked (0..1)
    // (pop: how well the take-off was timed, 0..1; sec: how steep the section
    // was; gk: which grab, 1 indy, 2 stalefish, 3 double)
    this.air = { t: 0, spin: 0, flip: 0, h0: 0, top: 0, grab: 0, grabT: 0, lock: 0, pop: 0, sec: 0, gk: 0, tk: 0, tLeft: 1, ox: 0, oy: 0, oz: 0, ovx: 0, ovy: 0, ovz: 0 };
    this.wob = 0; // a sketchy landing: the board wobbles under you (s left)
    this.airArm = 0; // an air asked for on the way up the face (s left)
    this.lipNear = false;
    this.wipe = { t: 0, hold: 0, why: '', big: 0, spin: 0 };
    this.barrel = 0; // 0..1: inside the tube
    this.spray = 0; // how much the rail is throwing (for the effects)
    this.events = [];
    this.wi = { w: null, sl: 0, l: 0, s: 0, q: -1, amp: 0, frac: 0, side: 1, dc: 0, reach: 0, foam: 0 };
    this._w = {};
    this._q = -1;
    this.lipK = 0;
    this.headroom = 99; // up to the roof of the tube, m
    this.lipLand = false;
    this.slope = 0; // down the slope along the board (+ = nose down)
    this.pitch = 0; // board pitch and roll for drawing
    this.roll = 0;
    // (how fast each is changing, so that they ease: the lean, the pitch, the
    // tilt the water gives the board (bankS), and how much of the lean shows)
    this.leanV = 0;
    this.pitchV = 0;
    this.bankS = 0;
    this.bankV = 0;
    // the lean as it is seen, where it was let go of in one step (lying down
    // at the end of a ride): leanD
    this.leanOff = 0;
    this.leanOffV = 0;
    this.holdK = 0; // held at the top of the wave (0..1, eased)
    // coming down from an air the board sinks in a little and comes up again
    // (it does not stop dead): how far under it is seen, and how fast (yD)
    this.dip = 0;
    this.dipV = 0;
    this.steerR = 0; // riding: the steering, ramped (-1..1)
    this.bvx = this.bvz = 0; // the speed you had as you got up, easing into the ride's
    this.turnS = 0; // how fast the board is coming round (rad/s), eased
    // the board seen swinging round to the way it is going, after it was put
    // there in one step (touching down from an air, getting to your feet)
    this.yawOff = 0;
    this.yawOffV = 0;
    this.yawOffW = 12;
    this.kick = 0; // speed a pump has still to give (m/s)
    this.landC = 0; // knees taking a landing (0..1, eases off)
    this.vS = 0; // speed in the direction the waves travel
    this.U = 0; // riding: speed over the wave's face, the way the board points
    this.carry = 0; // riding: how much of the wave's own speed you have (0..1)
    this.tube = 0; // in the barrel: how deep (0 just in .. 1 where it shuts)
    this.soupT = 0; // riding: seconds in the white water
    // a tow-in: the rope's handle (where it is, how it's moving, how long the
    // rope is) while you hang on, set from outside every frame
    this.tow = null;
    this.towUp = 0; // 0 lying on the board holding on .. 1 up and riding
    this.ropeT = 0; // how hard the rope is pulling (m/s²)
  }

  setBoard(b) {
    this.board = b;
    this.popT = POP_T * (b.L > 2.4 ? 1.35 : 1);
  }

  place(x, z, yaw, t) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.vx = this.vz = this.vy = this.slip = this.lean = 0;
    this.leanV = this.pitchV = this.bankV = this.turnS = this.yawOff = this.yawOffV = this.kick = this.landC = 0;
    this.leanOff = this.leanOffV = this.holdK = this.bvx = this.bvz = this.dip = this.dipV = 0;
    const w = this.env.sample(x, z, t, this._w);
    this.y = w.h;
    this.setMode('sit');
    this.t = t;
  }

  setMode(m) {
    if (m === this.mode) return;
    this.prev = this.mode;
    this.mode = m;
    this.modeT = 0;
    // (riding starts from whatever speed you have: ride() works it out)
    if (m === 'ride') this._fresh = true;
  }

  emit(type, d = {}) {
    d.type = type;
    this.events.push(d);
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }

  get standing() {
    return this.mode === 'ride' || this.mode === 'air' || this.mode === 'pop' || (this.mode === 'tow' && this.towUp > 0.6);
  }

  // where you are on the wave nearest you: sl (m in front of its crest; + is
  // the face), q (how far the break has gone at your spot: <0 not broken,
  // 0..1.4 an open curl, more is whitewater), amp (its height here), frac (how
  // high up the face, 0 trough .. 1 crest), side (+1 or -1: which way along the
  // crest is open face, away from the peak), dc (m ahead of the curl)
  waveInfo(x, z, t) {
    const S = this.surf;
    const o = this.wi;
    S.update(t);
    const rx = x - S.cx, rz = z - S.cz;
    const s = rx * S.dx + rz * S.dz;
    const l = rx * S.nx + rz * S.nz;
    o.s = s;
    o.l = l;
    o.w = null;
    o.q = -1;
    o.amp = 0;
    o.frac = 0;
    o.reach = 0;
    let best = 0;
    for (let i = 0; i < S.count; i++) {
      const w = S.waves[i];
      const sl = s - w.sc;
      if (sl < -95 || sl > 70 || w.amp < 0.05) continue;
      const env = S.env(w, l);
      if (env <= 0) continue;
      const prof = sl > 0 ? Math.exp(-(sl * sl) / (w.faceW * w.faceW)) : Math.exp(-(sl * sl) / (w.backW * w.backW));
      const k = w.amp * env * (0.15 + prof);
      if (k > best) {
        best = k;
        o.w = w;
        o.sl = sl;
        o.amp = w.amp * env;
      }
    }
    if (o.w) {
      const w = o.w;
      const al = Math.abs(l - w.lp);
      o.side = l - w.lp >= 0 ? 1 : -1;
      if (w.pd >= 0 && al < w.pd) o.q = (w.pd - al) / w.curl;
      o.dc = w.pd >= 0 ? al - w.pd : al + 30;
      const e = S.eval(x, z, t, this._e || (this._e = {}));
      o.frac = o.amp > 0.05 ? clamp(e.h / o.amp, -0.3, 1.3) : 0;
      o.reach = e.q >= 0 ? e.reach : 0;
      o.foam = e.foam;
    }
    return o;
  }

  // The water near the crest of a wave that's about to break runs forward
  // nearly as fast as the wave itself (that's what breaking is: the crest
  // outrunning the wave). The ocean model's current tops out at three
  // quarters of the wave speed; up the top of a steep, breaking face this
  // adds the rest, so a board paddled into the right spot gets taken.
  surge(w, wi) {
    const W = wi.w;
    if (!W || wi.amp < 0.5 || wi.sl < -1.5 || wi.sl > W.faceW * 2.2 || wi.q >= 1.4) return;
    const near = smooth(-32, -4, W.sc - W.sb);
    const up = smooth(0.3, 0.92, wi.frac);
    const u = SURF.c * 0.3 * near * up * smooth(0.5, 1.2, wi.amp);
    w.ux += this.surf.dx * u;
    w.uz += this.surf.dz * u;
  }

  // one physics step. Returns nothing; read the state, and this.events.
  step(dt, t, inp) {
    this.t = t;
    this.modeT += dt;
    const b = this.board;
    const w = this.env.sample(this.x, this.z, t, this._w);
    const wi = this.waveInfo(this.x, this.z, t);
    const S = this.surf;
    this.surge(w, wi);
    this.surfY = w.h;
    this._turnIn = inp.steer;
    this._fwd = inp.fwd;
    this._back = inp.back;
    // (the slope: h rises along (gx, gz))
    const gx = -w.nx, gz = -w.nz;
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    const rx = Math.sin(this.yaw), rz = Math.cos(this.yaw);
    this.slope = -(gx * fx + gz * fz);
    this.vS = this.vx * S.dx + this.vz * S.dz;
    this.pumpCool -= dt;
    this.pumpT = Math.max(0, this.pumpT - dt);
    const m = this.mode;

    // --- the things that put you off ------------------------------------
    if (m !== 'wipe' && m !== 'duck' && wi.w) {
      // the lip throwing right where you are (at the crest, as it pitches),
      // and you're not going with it: over the falls (standing, only if
      // you've stalled up there: a fast hit off the lip is a re-entry)
      const prone = m === 'sit' || m === 'lie' || m === 'paddle' || m === 'pop';
      // (lying down only: standing, the board comes round off the top by itself)
      // (a soft wave has no lip to throw you: its crest crumbles under you)
      const atLip = prone && wi.w.lip > 0 && wi.q >= 0 && wi.q < 1.3 && wi.sl > -1.2 && wi.sl < 1.6 && this.vS < SURF.c * 0.7;
      if (atLip && wi.amp > 1.0) return this.wipeout('OVER THE FALLS', wi.amp, 1);
      // the section collapsing on you: in the pocket when the tube shuts,
      // or the lip coming down on your head
      // (not on the rope on the way out the back: the ski drags you up and
      // over it, or through it)
      const out = m === 'tow' && this.vS < -1;
      // (riding a wave, the only way the wave itself gets you is the barrel
      // shutting with you in it: ride(). On the rope it still can)
      if (m === 'tow' && this.towUp > 0.6 && !out && wi.q >= 1.4 && this._q >= 0 && this._q < 1.4 && wi.sl > -1.5 && wi.sl < wi.reach + 1.2 && wi.amp > 1.0)
        return this.wipeout('CLOSED OUT ON', wi.amp, 1);
      if (m === 'tow' && this.towUp > 0.6 && this.lipLand && this.lipK > 0.35 && !out) return this.wipeout('THE LIP LANDED ON YOU', wi.amp, 1);
      // whitewater rolling over you lying down or sitting: duck under it, or
      // it takes you for a ride
      const soupH = wi.q >= 1.4 ? wi.amp * 0.48 * Math.exp(-(wi.q * wi.w.curl) / wi.w.vp / 18) : 0;
      if ((m === 'sit' || m === 'paddle' || m === 'lie') && soupH > 0.95 && wi.sl > -3 && wi.sl < 5 && wi.foam > 0.2)
        return this.wipeout('CAUGHT INSIDE', soupH, 0);
    }
    this._q = wi.q;

    switch (m) {
      case 'sit':
      case 'lie':
      case 'paddle':
      case 'pop':
        this.prone(dt, t, inp, w, wi, fx, fz, rx, rz);
        break;
      case 'ride':
        this.ride(dt, t, inp, w, wi, fx, fz);
        break;
      case 'tow':
        this.towed(dt, t, inp, w, wi, fx, fz, rx, rz);
        break;
      case 'air':
        this.fly(dt, t, inp, w, wi);
        break;
      case 'duck':
        this.duck(dt, t, inp, w, wi, fx, fz);
        break;
      case 'wipe':
        this.held(dt, t, inp, w, wi);
        break;
    }
    // (the board seen swinging round to where a landing or a pop-up put it)
    if (this.yawOff || this.yawOffV) {
      springTo(this, 'yawOff', 'yawOffV', 0, this.yawOffW, dt);
      if (Math.abs(this.yawOff) < 1e-3 && Math.abs(this.yawOffV) < 1e-2) this.yawOff = this.yawOffV = 0;
    }
    // The board's attitude, for drawing. It lies on the water under it, with
    // a little give, and it keeps the turning speed it has through a change of
    // mode: leaving the lip and touching down again do not kink it.
    const sp = this.speed;
    const yd = this.yaw + this.yawOff;
    const fxd = Math.cos(yd), fzd = -Math.sin(yd);
    const nf = -(gx * fxd + gz * fzd); // nose-down slope along the board
    const nr = -(gx * fzd * -1 + gz * fxd);
    let pitch = Math.atan(-nf);
    let bank = Math.atan(nr);
    let wn = 26;
    if (m === 'sit') pitch += 0.2; // (your weight on the tail lifts the nose)
    else if (m === 'paddle' || m === 'lie') pitch += 0.05 * smooth(2, 0, sp);
    else if (m === 'ride' || m === 'pop' || m === 'tow') pitch += -0.06 * this.weight + 0.04 * (1 - smooth(3, 6, sp));
    const flying = this.mode === 'air';
    if (flying) {
      // (nose up off the lip, level over the top, nose down to meet the water:
      // and through the last of the fall it comes round to lie on the water
      // it is about to meet, so it does not snap onto it as it lands)
      const k = smooth(0.12, 0.3, this.air.t) * smooth(0.34, 0.06, this.air.tLeft ?? 1);
      pitch = lerp(clamp(Math.atan2(this.vy, Math.max(4, sp)) * 0.7, -0.6, 0.6), pitch, k);
      bank *= k;
      wn = 4 + 3 * smooth(0, 0.25, this.air.t) + 12 * k;
    } else if (this.mode === 'ride' && t - (this.landAt || -9) < 0.3) wn = 15;
    springTo(this, 'pitch', 'pitchV', pitch, wn, dt);
    springTo(this, 'bankS', 'bankV', bank, wn, dt);
    if (this.dip || this.dipV) {
      springTo(this, 'dip', 'dipV', 0, 9, dt);
      if (Math.abs(this.dip) < 1e-3 && Math.abs(this.dipV) < 1e-2) this.dip = this.dipV = 0;
    }
    if (this.leanOff || this.leanOffV) {
      springTo(this, 'leanOff', 'leanOffV', 0, 11, dt);
      if (Math.abs(this.leanOff) < 1e-3 && Math.abs(this.leanOffV) < 1e-2) this.leanOff = this.leanOffV = 0;
    }
    this.roll = this.bankS + this.leanD;
  }

  // the way the board is seen to point (see yawOff)
  get drawYaw() {
    return this.yaw + this.yawOff;
  }

  // how high the board is seen (see dip)
  get yD() {
    return this.y + this.dip;
  }

  // the lean as it is seen (see leanOff)
  get leanD() {
    return this.lean + this.leanOff;
  }

  // off the rail in one step: the board is seen to roll level over the next
  // few tenths of a second
  leanDrop() {
    this.leanOff += this.lean;
    this.leanOffV += this.leanV;
    this.lean = 0;
    this.leanV = 0;
  }

  // lying, sitting, paddling, popping up: low and slow, until a wave takes you
  prone(dt, t, inp, w, wi, fx, fz, rx, rz) {
    const b = this.board;
    const m = this.mode;
    const sp = this.speed;
    let V = this.vx * fx + this.vz * fz;
    let Wl = this.vx * rx + this.vz * rz;
    // the water under you, and how it moves (sitting up, your legs hang down
    // where the swell's water barely moves: a wave lifts you and goes by)
    const sitting = m === 'sit';
    const kU = sitting ? 0.4 : 1;
    const ux = w.ux * kU, uz = w.uz * kU;
    const uf = ux * fx + uz * fz, ur = ux * rx + uz * rz;
    const vf = V - uf, vr = Wl - ur;
    // gravity down the slope you're on (and the wave rising under you)
    const gg = 1 + w.nx * w.nx + w.nz * w.nz;
    const af = (G * (w.nx * fx + w.nz * fz)) / gg * (sitting ? 0.4 : 1);
    const ar = (G * (w.nx * rx + w.nz * rz)) / gg * (sitting ? 0.4 : 1);
    // drag: a lot while you're pushing water, much less once you're planing
    const plane = smooth(2.6, 4.8, Math.abs(vf));
    const lin = sitting ? 1.7 : lerp(1.0, 0.16, plane);
    const quad = sitting ? 0.25 : lerp(0.12, 0.045, plane) * (b.L > 2.4 ? 0.85 : 1);
    let thrust = 0;
    // paddling: alternate arms, each stroke a push
    const paddling = (m === 'paddle' || m === 'lie') && inp.fwd > 0.3;
    this.stroking += ((paddling ? 1 : 0) - this.stroking) * Math.min(1, dt * 6);
    if (m === 'paddle' || m === 'lie') {
      const rate = 0.95 + 0.2 * inp.fwd; // strokes a second, each arm
      if (paddling || this.stroke % 0.5 > 0.02) this.stroke = (this.stroke + dt * rate) % 1;
      const ph = (this.stroke % 0.5) * 2; // this arm's stroke, 0..1
      const pull = ph > 0.18 && ph < 0.68 ? Math.sin(((ph - 0.18) / 0.5) * Math.PI) : 0;
      const vp = b.paddle * (0.55 + 0.45 * inp.fwd);
      // (each arm pulls for half its stroke: pi times the drag at full speed
      // averages out to holding that speed)
      thrust = paddling ? (lin * vp + quad * vp * vp) * pull * Math.PI : 0;
      // (a stroke does little once the wave has you)
      thrust *= 1 - smooth(3, 6, V);
      // The last hard strokes into a wave: as it lifts the tail the board
      // tips, gets up and planes sooner than paddling on the flat ever would,
      // and from there the face does the rest. The bigger the board (b.pick),
      // the gentler the face it gets going on; pointing along the beach
      // instead of at it, far less.
      if (paddling && wi.w && wi.amp > 0.5 && wi.sl > -1 && wi.sl < wi.w.faceW * 2.2) {
        const S = this.surf;
        const along = fx * S.dx + fz * S.dz;
        // (a soft roller is the easiest wave there is to get onto: it picks
        // a board up on a gentler slope, and smaller)
        const soft = wi.w.lip > 0 ? 0 : 1;
        const k = smooth(0.07 - 0.035 * soft, 0.26 - 0.12 * soft, this.slope) * smooth(0.5 - 0.15 * soft, 1.0 - 0.35 * soft, wi.amp) * smooth(0.45, 0.85, along) * inp.fwd;
        thrust += 5.2 * b.pick * (this.easy ? 1.3 : 1) * (1 + 0.7 * soft) * k * (1 - smooth(SURF.c * 0.8, SURF.c * 0.98, V));
      }
    }
    let dV = af + thrust - (lin + quad * Math.abs(vf)) * vf;
    // fins (and a body lying on the board) keep it from going sideways
    const kLat = sitting ? 1.4 : lerp(2.2, 6, plane);
    let dW = ar - kLat * vr;
    V += dV * dt;
    Wl += dW * dt;
    this.vx = V * fx + Wl * rx;
    this.vz = V * fz + Wl * rz;
    // turning: kicking round sitting up, paddling with one arm, or leaning
    // a little once the wave's got you
    let turn = 0;
    // (sitting up with the tail sunk, a kick of the legs spins a board round
    // in a second or so: it's how you turn for a wave)
    if (sitting) turn = -inp.steer * 2.6 * (b.L > 2.4 ? 0.7 : 1);
    else if (m === 'pop') turn = -inp.steer * 0.6;
    else turn = -inp.steer * lerp(1.25, 0.9, plane) * (b.L > 2.4 ? 0.75 : 1);
    this.yaw = wrap(this.yaw + turn * dt);
    // the speed swings round with the board once it's moving (the fins)
    this.rotateVel(turn * dt * smooth(0.3, 2.5, Math.abs(V)) * 0.85);
    this.lean += (inp.steer * 0.12 * plane - this.lean) * Math.min(1, dt * 6);
    this.move(dt, t, w);
    this.slip = Wl;

    // caught: moving with the wave on its face
    const onFace = wi.w && wi.sl > -0.5 && wi.sl < wi.w.faceW * 1.6 && wi.amp > 0.45 && this.slope > 0.06;
    const vS = this.vx * this.surf.dx + this.vz * this.surf.dz;
    const caught = !!onFace && vS > SURF.c * 0.84 && m !== 'sit';
    if (caught && !this.caught) {
      this.emit('catch', { amp: wi.amp });
      this.caughtT = 0;
    }
    if (!caught && this.caught && m !== 'pop') this.emit('missed');
    this.caught = caught;
    if (caught) this.caughtT += dt;

    // the controls
    if (m === 'sit') {
      if (inp.fwd > 0.3 || inp.actHit) this.setMode('lie');
    } else if (m === 'lie') {
      // (lying down: paddle straight away)
      if (this.modeT > SIT_T) this.setMode('paddle');
    } else if (m === 'paddle') {
      if (inp.back > 0.5 && !caught && this.speed < 1.6) this.setMode('sit');
      else if (inp.actHit) {
        if (caught || V > 3.2) {
          this.setMode('pop');
          this.emit('pop', { late: this.slope > 0.8 });
        } else if (this.speed > 0.6 || !b.duck) {
          this.setMode('duck');
          this.emit('duck', { turtle: !b.duck });
        } else this.emit('hint', { k: 'duck' });
      }
      // a late drop still lying down: the nose buries
      // (too slow to get up before the wave stands on end: it stands you up)
      if (caught && this.caughtT > 0.9 && this.slope > 0.9) {
        this.setMode('pop');
        this.emit('pop', { late: true });
      }
    } else if (m === 'pop') {
      // (a nose dive if the drop's too steep for the board as you jump up)
      if (this.modeT >= this.popT) {
        if (this.speed < 2.6 && !caught) return this.wipeout('TOO EARLY', 0.4, 0);
        this.setMode('ride');
        this.rideT = 0;
        this.rideAmp = this.fadeT = 0;
        this.barrelT = 0;
        this.nose = 0;
        this.emit('stand', { amp: wi.amp, late: this.slope > 0.75 });
      }
    }
  }

  // How much of the wave's own speed the water at a spot has: 0 still, 1 going
  // in with the wave. Out in front of a wave and at the foot of it the water
  // hardly moves: the wave comes up under you there. From half way up its
  // face the water is going in nearly as fast as the wave is, and so is the
  // white water: up there you go over the wave the way the board points.
  // Behind the crest it is left behind again.
  drawIn(wi) {
    const W = wi.w;
    if (!W || wi.amp < 0.35) return 0;
    let k = drawK(wi.frac) * smooth(-2.6, -0.4, wi.sl);
    if (wi.q >= SHAPE.bore0 && wi.sl > -2) k = Math.max(k, 0.9 * smooth(0.2, 0.5, wi.foam || 0));
    return k * smooth(0.25, 0.6, wi.amp);
  }

  // The line that holds a height on the face (frac: 0 its foot, 1 its top) at
  // the speed you have: radians toward the beach from dead along the wave
  lineFor(frac) {
    const k = drawK(frac) * smooth(0.25, 0.6, this.wi.amp) * (this.carry ?? 1);
    return Math.asin(clamp((SURF.c * (1 - k)) / Math.max(3, (this.U || 0) * 0.86), 0, 0.97));
  }

  // Standing up and riding a wave.
  //
  // The board goes through the water the way it points: the rail and the
  // fins see to that. What moves under it is the water (drawIn). So:
  //   - Point along the wave and it comes up under you: you go up its face.
  //     Point at the beach and you run down it and out in front, where there
  //     is no slope to drive you, and it catches you up again.
  //   - In between, every line has its own height on the face. Angle the
  //     board a little more toward the beach and you sit lower; a little
  //     more along the wave, higher. It finds that height by itself.
  //   - Speed is the slope under the board, as on a skateboard on a ramp.
  //     Holding a line you are always pointing a little downhill on a hill
  //     that keeps coming up under you, and that is what drives you: the
  //     steeper the face, the faster. Going up it costs speed, coming down
  //     it gives it back, and the water's drag takes the rest.
  //   W: weight forward, a little faster. S: stall (the way into the barrel).
  //   Space: a pump for speed; going up the face, an air off the top.
  // Fast up the face you fly off the top without asking. Otherwise the board
  // comes round off the top and back down by itself: you can't fall out the
  // back by mistake (hold S over the top to kick out on purpose). The one way
  // the wave itself gets you is the barrel shutting with you still in it.
  ride(dt, t, inp, w, wi, fx, fz) {
    const b = this.board, S = this.surf, W = wi.w;
    const long = b.L > 2.4;
    const Dx = S.dx, Dz = S.dz, C = SURF.c;
    const on = !!W && wi.amp > 0.35 && wi.sl > -3 && wi.sl < 2.6 * W.amp + 8;
    if (this._fresh) this.carry = on ? 1 : 0;
    this.carry = clamp(this.carry + (on ? 5 : -0.7) * dt, 0, 1);
    // the water under the board: how much of the wave's speed it has
    const beta = this.drawIn(wi) * this.carry;
    if (this._fresh) {
      // just up (or just down from an air, or off the rope): the speed you
      // have through the water, and the board pointing the way it is going
      this._fresh = false;
      const ux = this.vx - Dx * C * beta, uz = this.vz - Dz * C * beta;
      const u = Math.hypot(ux, uz);
      if (u > 2.5) {
        // (it is seen to swing round to that, not jump: yawOff)
        const y0 = this.yaw;
        this.yaw = Math.atan2(-uz, ux);
        this.yawOff = wrap(this.yawOff + y0 - this.yaw);
        fx = Math.cos(this.yaw);
        fz = -Math.sin(this.yaw);
      }
      this.U = Math.max(u, 2);
      this.soupT = 0;
      this.offT = 0;
      this.reT = 0;
      this.topT = 0;
      this.turnS = 0;
      this.kick = 0;
      this.holdK = 0;
      this.popBuf = 0;
      this.steerR = clamp(this.lean / b.lean, -1, 1);
      this._v0 = true;
      this.bvx = this.vx;
      this.bvz = this.vz;
    }
    this.rideT = (this.rideT || 0) + dt;
    let U = this.U;
    // weight: forward to trim and go, back to stall
    const wt = clamp(inp.fwd - inp.back, -1, 1);
    this.weight += (wt - this.weight) * Math.min(1, dt * 7);
    const back = Math.max(0, -this.weight), fwd = Math.max(0, this.weight);
    // a longboard in trim: walk to the nose (hold forward), back when you turn
    if (b.nose10) {
      const trimming = Math.abs(this.lean) < 0.3 && U > 4.5 && inp.fwd > 0.5 && Math.abs(inp.steer) < 0.3;
      this.nose = clamp(this.nose + (trimming ? 0.45 : -1.4) * dt, 0, 1);
    }
    // the water under the board: its slope along the board (+ = nose down),
    // and how steep it is
    const s = w.nx * fx + w.nz * fz;
    const ca = 1 / Math.sqrt(1 + s * s);
    const grade = Math.hypot(w.nx, w.nz);
    const steep = smooth(0.1, 0.75, grade) * smooth(0.35, 0.9, wi.amp) * this.carry;
    // which way the board points: at the beach (+) or out to sea (-)
    const down = fx * Dx + fz * Dz;
    // how fast you are going up the face (m/s across it, + = up it): the wave
    // coming in under the board, less the board's own way in
    const rise = C * (1 - beta) - U * ca * down;
    // (pointing along the wave, or out to sea: nothing stops it short of the top)
    const over = U * ca * down < 0.8;
    // the lip overhead: how much room under it, and whether this is the barrel
    const c = S.canopy(this.x, this.z, t, this._cn || (this._cn = {}));
    const roofed = c.roof !== Infinity;
    const room = roofed ? w.h - c.e.h + c.roof - this.y : 99;
    const wasIn = this.barrelT || 0;
    // (properly under it: the lip is over the water a metre further out too,
    // not just its edge over your head)
    const deep = roofed && S.canopy(this.x + Dx, this.z + Dz, t, this._cm || (this._cm = {})).roof !== Infinity;
    this.barrel = deep ? c.open * smooth(0.1, 0.35, c.e.q) * smooth(Math.max(1.1, 0.2 * SURF.A0), Math.max(1.6, 0.32 * SURF.A0), wi.amp) : 0;
    const tubed = this.barrel > 0.2;
    if (tubed) {
      this.barrelT = wasIn + dt;
      this.tube = clamp(c.e.q / TUBE_SHUT, 0, 1);
    } else if (this.barrel <= 0.05) {
      this.barrelT = 0;
      this.tube = 0;
    }
    // the barrel shutting with you in it
    if (wasIn > 0.4 && wi.q >= TUBE_SHUT && wi.sl > -0.5 && wi.sl < wi.reach + 1.5) return this.wipeout('THE BARREL CLOSED', wi.amp, 1);

    // --- the rail and the turn ------------------------------------------------
    // lean it over (it takes a moment to roll a board from rail to rail), and
    // it comes round: quicker when it is going slower, or with weight on the tail
    // (it eases onto its rail and off it again: no jolt at either end)
    // (from the key itself, not the game's ramped steering: it is ramped
    // here, as quickly as this board rolls, and the lean follows that on a
    // spring. A key pressed or let go starts and stops the roll gently, and
    // the board is on its rail about as soon as it ever was)
    const rr = 1.6 / b.rail;
    this.steerR += clamp((inp.steerRaw ?? inp.steer) - this.steerR, -rr * dt, rr * dt);
    let leanT = this.steerR * b.lean * (0.5 + 0.5 * smooth(2, 6, U));
    let leanW = (4.4 / b.rail) * (1 + 0.5 * back);
    let turnF = null; // the board coming round by itself off the top (rad/s)

    // --- the top of the wave --------------------------------------------------
    this.airArm = Math.max(0, (this.airArm || 0) - dt);
    this.topT = Math.max(0, (this.topT || 0) - dt);
    this.popBuf = Math.max(0, (this.popBuf || 0) - dt);
    const clear = room > 3; // nothing overhead
    // (an air needs a run-up: down the face and back up since the last one)
    if (wi.frac < 0.6 && t - (this.landAt || -9) > 0.55) this.runUp = true;
    const rising = on && over && rise > 1.2 && this.vy > 0.5 && wi.amp > 0.7 && clear;
    // (going up it with the speed for an air: Space sets one up, and it goes
    // when you get to the top)
    const noAir = this.easy && !this.airOk; // (Surf School: only in its airs lesson)
    this.lipNear = rising && wi.frac > 0.3 && U > 5 && !noAir && !!this.runUp;
    let armed = false;
    // (pressed before the board had come round to go up the face: it still
    // counts, as the early pop it was, once it has)
    if (inp.actHit && this.rideT > 0.4 && !noAir && this.runUp && U > 5 && wi.amp > 0.7 && this.airArm <= 0) {
      this.popBuf = 1.2;
      this.popAt = t;
      this.popFrac = wi.frac;
    }
    if (this.popBuf > 0 && this.lipNear) {
      this.airArm = this.popBuf;
      this.popBuf = 0;
      armed = inp.actHit;
    }
    let hold = false; // at the top, or under the roof: no further up
    if (on && rise > 0.5 && wi.frac > 0.72 && (over || wi.frac > 0.93) && wi.sl > -2.6 && this.rideT > 0.4) {
      // (how fast the board itself is climbing the face, m/s upward: its
      // speed and how straight up it you are pointing, not the wave lifting you)
      const up = Math.max(0, -s * ca * U);
      const fast = this.vy > 3 && up > 2.5 && U > 6.5 && this.runUp;
      if (clear && !noAir && wi.amp > 0.7 && wi.sl > -0.6 && (this.airArm > 0 || fast)) {
        this.runUp = false;
        // off the top and into the air. How high depends on how you hit it:
        // how fast you came up the face, how steep the section is (the pocket
        // by the curl throws you, the soft shoulder barely does), and the
        // pop: the action pressed right at the lip is the most of it, pressed
        // early is less, and not at all is a hop off the top
        const since = this.airArm > 0 ? t - (this.popAt || 0) : 9;
        const pf = this.popFrac || 0;
        const pop = this.airArm > 0 ? (since < 0.26 || pf > 0.6 ? 1 : since < 0.55 || pf > 0.45 ? 0.75 : 0.55) : 0;
        const sec = smooth(20, 3, wi.dc) * smooth(0.8, 2, wi.amp);
        // (the lip goes in with the wave and takes you with it, so you come
        // down on the face you left, not out the back; you keep the speed you
        // had along the wave, and in the pocket it throws you on down the
        // line, ahead of the curl that is coming)
        let al = U * ca * (fx * S.nx + fz * S.nz);
        if (al * wi.side > 0) al = wi.side * Math.max(Math.abs(al), (wi.w.vp + 0.5) * smooth(12, 4, wi.dc));
        // (the speed you came up the face with is the height you get: the pop
        // turns more of it, and the throw of the section, into height. The
        // wave coming up under you gives a little too)
        const lift = Math.min(6, grade * C * (1 - beta));
        const fastK = Math.max(0, U - 5);
        const raw = 0.6 + 0.5 * up + 0.15 * lift + 0.5 * sec + 0.14 * fastK + pop * (0.9 + 0.3 * up + 0.9 * sec + 0.25 * fastK) + 0.1 * Math.min(wi.amp, 5);
        // (more of everything is always higher, but it gets harder: no two
        // airs come out the same, and none goes into orbit)
        // (and a small wave has less to throw you with)
        const vyL = Math.max(2.2, 9.4 * (1 - Math.exp(-raw / 7.5)) * (0.62 + 0.38 * smooth(0.7, 2.2, wi.amp)));
        const out = C * this.carry + 0.6 + 0.9 * pop;
        // (the way you go through the air is set here, in one go. What is seen
        // is that path plus a small offset (ox, oy, oz) that starts out moving
        // the way you were going up the face, still rising as fast as the face
        // was lifting you, and is back to nothing three tenths of a second on:
        // nothing jumps as you leave the water, and you come down exactly
        // where the path says. You keep moving through this step, too)
        const A = this.air;
        this.yaw = wrap(this.yaw + this.turnS * dt);
        const v0x = this.vx, v0z = this.vz, v0y = clamp(this.vy, 0, 12);
        this.x += v0x * dt;
        this.z += v0z * dt;
        const h2 = this.env.sample(this.x, this.z, t, this._w).h;
        this.y = Math.max(this.y + v0y * dt, h2 + 0.02);
        this.vx = S.nx * al + Dx * out;
        this.vz = S.nz * al + Dz * out;
        this.vy = vyL;
        A.ox = A.oy = A.oz = 0;
        A.ovx = v0x - this.vx;
        A.ovy = v0y - vyL;
        A.ovz = v0z - this.vz;
        this.airArm = 0;
        this.reT = 0;
        this.takeOff(this.y, true, pop, sec, true);
        return;
      }
      // (over the back on purpose: the tail dug in, and pointing along the
      // wave or out to sea. Pointing at the beach you are never left behind)
      if (inp.back < 0.5 || !clear || down > 0.25) {
        // not leaving it: the board comes round off the top and back down
        hold = true;
        // (come up it with some pace: a turn off the top, carried on round
        // until the board points back down the face, the way it was going)
        if (rise > 2.2 && !(this.reT > 0)) {
          const ln = fx * S.nx + fz * S.nz;
          this.reT = 0.5;
          this.reSide = Math.abs(ln) > 0.25 ? Math.sign(ln) : wi.side || 1;
        }
        let d = wrap(Math.atan2(-Dz, Dx) - this.yaw);
        // (pointing straight up it: round toward the open face)
        if (Math.abs(d) > 2.8) d = Math.abs(d) * (wrap(Math.atan2(-S.nz * wi.side, S.nx * wi.side) - this.yaw) >= 0 ? 1 : -1);
        turnF = clamp(d * 8, -1, 1) * (long ? 3.6 : 5.4);
        leanT = -(turnF / (long ? 3.6 : 5.4)) * b.lean;
        leanW = 11;
        if (this.topT <= 0 && (rise > 1.6 || Math.abs(d) > 0.6)) this.emit('top', { v: U });
        this.topT = 0.35;
      }
    }
    if (this.reT > 0) {
      // (off the top: round until it points down the face, about 45 degrees
      // from along the wave. You have it back in half a second at most)
      this.reT -= dt;
      const cs = 0.7 * this.reSide, sn = 0.71;
      const d = wrap(Math.atan2(-(S.nz * cs + Dz * sn), S.nx * cs + Dx * sn) - this.yaw);
      if (Math.abs(d) < 0.12 || !on || wi.frac < 0.45) this.reT = 0;
      else {
        turnF = clamp(d * 8, -1, 1) * (long ? 3.6 : 5.4);
        leanT = -(turnF / (long ? 3.6 : 5.4)) * b.lean;
        leanW = 11;
      }
    }
    springTo(this, 'lean', 'leanV', leanT, leanW, dt);
    let turn = -(this.lean / b.lean) * (long ? 1.9 : 3.3) * (1 - 0.3 * smooth(7, 13, U)) * (1 + 0.5 * back * b.pivot) * (1 - 0.35 * this.nose);
    // (just down from a sketchy landing: it wobbles under you, and you fight it)
    if (this.wob > 0) {
      this.wob -= dt;
      turn += Math.sin(this.rideT * 21) * 1.9 * clamp(this.wob / 0.7, 0, 1);
    }
    if (turnF != null) turn = turnF;
    else if (roofed && room < 1 && rise > 0) {
      // under the lip: the roof stops you going up, and the board comes onto
      // the line that holds its height in the tube
      hold = true;
      const a = Math.asin(clamp((C * (1 - beta)) / Math.max(1, U * ca), 0, 0.94));
      const cs = Math.cos(a) * wi.side, sn = Math.sin(a);
      const d = wrap(Math.atan2(-(S.nz * cs + Dz * sn), S.nx * cs + Dx * sn) - this.yaw);
      turn += clamp(d * 5, -3, 3) * (1 - smooth(0.4, 1, room));
    }
    // (the board has some weight to it: how fast it is coming round cannot
    // jump, so off the top it swings round, it does not flick)
    const tacc = turnF != null ? 36 : 60;
    this.turnS += clamp(turn - this.turnS, -tacc * dt, tacc * dt);
    turn = this.turnS;

    // --- speed ----------------------------------------------------------------
    // the board's top speed down the line on a steep face (a bit more on a
    // big wave), and the drag that holds it to about nine tenths of that
    // there: low on a steep face, holding a line, the wave coming up under
    // you drives the board at about 30 / speed (m/s2)
    const topV = (b.top || 13) * (0.8 + 0.2 * smooth(1, 3.5, wi.amp));
    const vq = 0.9 * topV;
    const kd = (DRAW.power / vq - 0.12 * vq) / (vq * vq);
    let dU;
    if (tubed) {
      // in the barrel the wind through it carries you along, not as fast as
      // the tube is running: hands off you slip deeper, slowly near the mouth
      // and quicker the further back you are (shut in, in a quarter of a
      // minute or so), weight forward and you come out, stall and you go deep
      // in a hurry. Right at the back the foam ball has hold of the tail, and
      // weight forward is not enough any more: you have to pump your way out
      // (that is how fast you go along the tube: the board is angled a little
      // across it, so its own speed is a little more)
      const al = Math.max(0.5, Math.abs(fx * S.nx + fz * S.nz) * ca);
      const want = (wi.w.vp * (0.9 - 0.14 * smooth(0.5, 0.9, wi.q) + 0.5 * fwd - 0.34 * back) - 2.2 * smooth(0.95, 1.25, wi.q)) / al;
      dU = (want - U) / (U < want ? 0.9 : 2.4) - (back * (1.2 + 0.15 * U)) / al - 0.02 * Math.abs(turn) * U;
    } else {
      // the slope the board is on (none of it while it is held at the top or
      // under the roof), the water's drag (more of it off a wave, less with
      // your weight forward), the tail dug in, and the turn
      const sg = hold && s < 0 ? 0 : s;
      dU = G * sg * ca - (kd * U + 0.12 + 0.42 * (1 - this.carry)) * U * (1 - 0.14 * fwd) - back * (2.6 + 0.8 * U) - 0.02 * Math.abs(turn) * U;
      // (on any wave at all the board planes: a walking pace is never all
      // you have, however gentle the wave)
      dU += 1.3 * this.carry * (1 - smooth(3, 5, U)) * (1 - back);
    }
    // a pump: a push off the face
    if (inp.actHit && !armed && this.pumpCool <= 0 && this.rideT > 0.3) {
      this.kick += 1.3 * (1 - smooth(topV * 0.95, topV * 1.3, U)) * (0.4 + 0.6 * steep);
      this.pumpCool = 0.45;
      this.pumpT = 0.35;
      this.emit('pump');
    }
    // (a pump comes on over a tenth of a second, not all in one step)
    if (this.kick > 0.001) {
      const gk = this.kick * (1 - Math.exp(-dt / 0.05));
      U += gk;
      this.kick -= gk;
    }
    U = clamp(U + dU * dt, 0, topV * 1.45);
    this.U = U;

    // --- moving ---------------------------------------------------------------
    // through the water the way it points, and the water going in under it
    this.yaw = wrap(this.yaw + turn * dt);
    this.turnRate = turn;
    let hx = Math.cos(this.yaw) * U * ca + Dx * C * beta, hz = -Math.sin(this.yaw) * U * ca + Dz * C * beta;
    // (held at the top or under the roof, it stops climbing over a tenth of a
    // second, not dead: it goes in with the wave)
    this.holdK = clamp(this.holdK + (hold ? dt : -dt) / 0.11, 0, 1);
    if (this.holdK > 0) {
      const left = C - (hx * Dx + hz * Dz); // (how fast the wave is leaving it)
      if (left > 0) {
        const hk = smooth(0, 1, this.holdK);
        hx += Dx * left * hk;
        hz += Dz * left * hk;
      }
    }
    this.vx = hx;
    this.vz = hz;
    // (the way you are going over the wave itself, for the judges and for
    // where you look: down its face (+) or up it, along it, and as a heading)
    {
      const ux = hx - Dx * C, uz = hz - Dz * C;
      const u = Math.hypot(ux, uz);
      if (u > 1.5 && this.carry > 0.5) {
        this.wDown = (ux * Dx + uz * Dz) / u;
        this.wLine = (ux * S.nx + uz * S.nz) / u;
        this.wYaw = Math.atan2(-uz, ux);
      } else {
        this.wDown = Math.cos(this.yaw) * Dx - Math.sin(this.yaw) * Dz;
        this.wLine = Math.cos(this.yaw) * S.nx - Math.sin(this.yaw) * S.nz;
        this.wYaw = this.yaw;
      }
    }
    // (just up, or just down from an air: you go from the speed you had to
    // this over a couple of tenths of a second, not in one step)
    if (this._v0) {
      this._v0 = false;
      this.bvx -= this.vx;
      this.bvz -= this.vz;
      const bl = Math.hypot(this.bvx, this.bvz);
      if (bl > 5) {
        this.bvx *= 5 / bl;
        this.bvz *= 5 / bl;
      }
    }
    if (this.bvx || this.bvz) {
      const e = Math.exp(-dt / 0.14);
      this.bvx *= e;
      this.bvz *= e;
      if (Math.abs(this.bvx) + Math.abs(this.bvz) < 0.02) this.bvx = this.bvz = 0;
      this.vx += this.bvx;
      this.vz += this.bvz;
    }
    this.slip = 0;
    // spray off the rail: carves, a hit off the top, the tail dug in
    this.spray = clamp((Math.abs(turn) * U) / 16 + (hold && !roofed ? 0.9 : 0) + back * 0.35, 0, 1.5) * smooth(3, 6, U);
    // crouch: in the tube (right down under a low roof), pumping, a hard turn
    const tuck = tubed ? clamp((1.72 - room) / 0.4, 0, 1.6) : 0;
    // (and down over the board, loading up for the pop off the lip)
    const want = Math.max(this.barrel * 0.9, tuck, this.pumpT > 0 ? 0.5 : 0, smooth(1.2, 3, Math.abs(turn)) * 0.55, back * 0.3, this.airArm > 0 ? 0.95 : 0, this.landC);
    this.crouch += (want - this.crouch) * Math.min(1, dt * (this.landC > 0.25 ? 18 : 6));
    this.landC = Math.max(0, this.landC - dt * 2.4);
    if (this.move(dt, t, w)) return;

    // --- the end of the ride ------------------------------------------------
    // over the back of the wave, on purpose: kicked out
    if (W && wi.sl < (inp.back > 0.5 ? -1.2 : -3) && wi.frac > 0.2 && rise > -1 && this.rideT > 0.6) {
      this.emit('kick');
      this.setMode('paddle');
      this.leanDrop();
      return;
    }
    // the white water has you: it is over
    const soup = on && wi.q >= SHAPE.bore0 && wi.foam > 0.3 && wi.sl < 2.2 * wi.amp + 1;
    this.soupT = soup ? this.soupT + dt : Math.max(0, this.soupT - dt);
    if (this.soupT > 1.1) {
      this.emit('end', { why: 'soup' });
      this.setMode('paddle');
      this.leanDrop();
      return;
    }
    // the wave has run out under you (a third of what it was at its biggest):
    // that is the ride
    this.rideAmp = Math.max(this.rideAmp || 0, wi.amp);
    this.fadeT = on && wi.amp < Math.max(0.4, 0.3 * this.rideAmp) && this.barrel < 0.1 ? (this.fadeT || 0) + dt : 0;
    if (this.fadeT > 0.7 && this.rideT > 1.5) {
      this.emit('end', { why: 'faded' });
      this.setMode('paddle');
      this.leanDrop();
      return;
    }
    // off the wave and out of speed, or the wave has gone on without you and
    // you are slowing down: lie down and paddle. (Stalled on a wave you are
    // still on it, and out in front of one it is coming for you)
    this.offT = this.carry < 0.3 ? (this.offT || 0) + dt : 0;
    const gone = !W || wi.sl < -3 || wi.amp < 0.35;
    if (this.rideT > 0.8 && this.carry < 0.5 && (U < 1.7 || (gone && this.offT > 0.9 && U < 5))) {
      this.emit('end', { why: 'flat' });
      this.setMode('paddle');
      this.leanDrop();
    }
  }
  // standing up behind a tow rope: the board planing over the sea as it lies,
  // pulled along (the rope's pull is added by towed())
  glide(dt, t, inp, w, wi, fx, fz, rx, rz, towing = false) {
    const b = this.board;
    this.rideT = (this.rideT || 0) + dt;
    let V = this.vx * fx + this.vz * fz;
    let Wl = this.vx * rx + this.vz * rz;
    const ux = w.ux, uz = w.uz;
    const uf = ux * fx + uz * fz, ur = ux * rx + uz * rz;
    const vf = V - uf, vr = Wl - ur;
    const gg = 1 + w.nx * w.nx + w.nz * w.nz;
    const af = (G * (w.nx * fx + w.nz * fz)) / gg;
    const ar = (G * (w.nx * rx + w.nz * rz)) / gg;
    // weight: forward to trim and go, back to stall and turn on the tail
    const wt = clamp(inp.fwd - inp.back, -1, 1);
    this.weight += (wt - this.weight) * Math.min(1, dt * 7);
    const back = Math.max(0, -this.weight), fwd = Math.max(0, this.weight);
    // a longboard in trim: walk to the nose (hold forward), back when you turn
    if (b.nose10) {
      const trim = Math.abs(this.lean) < 0.3 && V > 4.5 && inp.fwd > 0.5 && Math.abs(inp.steer) < 0.3;
      this.nose = clamp(this.nose + (trim ? 0.45 : -1.4) * dt, 0, 1);
    }
    // the rail: lean into the turn (it takes a moment to roll the board over)
    const target = inp.steer * b.lean * (0.55 + 0.45 * smooth(2.5, 7, V));
    const rate = (b.lean / b.rail) * (1 + 0.5 * back);
    this.lean += clamp(target - this.lean, -rate * dt, rate * dt);
    // banked turn: a = g tan(lean); planing slowly, the tail swings it round
    const plane = smooth(2.2, 4.5, V);
    const aLat = G * Math.tan(this.lean) * plane;
    let turn = -aLat / Math.max(V, 3);
    turn *= 1 + 0.75 * back * b.pivot;
    turn += -inp.steer * 1.1 * (1 - plane) * (b.L > 2.4 ? 0.7 : 1);
    const maxTurn = (3.4 * (b.L > 2.4 ? 0.55 : 1) + 1.6 * back * b.pivot) * (1 - 0.35 * this.nose);
    turn = clamp(turn, -maxTurn, maxTurn);
    // how hard the fins can hold before the tail lets go (weight on the
    // tail: less)
    const grip = G * Math.tan(b.lean) * 1.12 * (1 - 0.38 * back * b.pivot);
    const carry = clamp(turn, -grip / Math.max(V, 1), grip / Math.max(V, 1));
    // drag: planing (less in trim, more on the tail), a hump below planing
    // speed, the turn itself, and the board sliding sideways
    let k = b.drag * (1 - 0.12 * fwd - 0.15 * this.nose + 0.9 * back);
    let drag = (k * Math.abs(vf) + 0.06) * vf;
    drag += 0.55 * (1 - smooth(1.6, 3.6, V)) * V;
    drag += 0.11 * Math.abs(carry * V) * Math.sign(V);
    // an air: go up the face fast and pop (Space) on the way up: it holds for
    // the half second or so it takes to get there, and the lip throws you as
    // you reach it (no need to hit the button on the exact frame)
    // (not in Surf School: the button there is for pumping, and nothing else)
    const rising = this.vy > 0.45 && V > 5.5 && wi.amp > 0.7 && !towing && !this.easy;
    this.airArm = Math.max(0, (this.airArm || 0) - dt);
    let armed = false;
    if (inp.actHit && rising && wi.frac > 0.45 && this.rideT > 0.4) {
      this.airArm = 0.75;
      armed = true;
    }
    this.lipNear = rising && wi.frac > 0.45;
    const lip = rising && wi.frac > 0.8 && wi.sl > -0.7 && wi.sl < 1.8;
    if (this.airArm > 0 && lip) {
      this.airArm = 0;
      this.vy = clamp(1.6 + 0.5 * this.vy + 0.3 * (V - 5.5) + 0.2 * Math.min(wi.amp, 4), 3.2, 6.6);
      this.y += 0.05;
      // (the lip is going in with the wave, and takes you with it: you come
      // down on the face you left, not out the back)
      const S = this.surf;
      const vS = this.vx * S.dx + this.vz * S.dz;
      const push = Math.max(0, SURF.c * 1.12 - vS);
      this.vx += S.dx * push;
      this.vz += S.dz * push;
      this.takeOff(this.y, true);
      return;
    }
    // pumping: a push off the face (Space), or just rhythm on a longboard
    if (inp.actHit && !armed && this.pumpCool <= 0 && this.rideT > 0.3) {
      const face = smooth(0.08, 0.3, this.slope + 0.15 * Math.abs(Math.sin(this.yaw)));
      const dv = 0.75 * (1 - smooth(8, 13, V)) * (0.35 + 0.65 * face);
      V += dv;
      this.pumpCool = 0.5;
      this.pumpT = 0.35;
      this.emit('pump');
    }
    V += (af - drag) * dt;
    // sideways: the fins and rail bite (a lot), the slope pushes
    const kLat = lerp(2.5, 11, plane) * (1 - 0.45 * back * b.pivot);
    Wl += (ar - kLat * vr) * dt;
    const vx = V * fx + Wl * rx, vz = V * fz + Wl * rz;
    this.vx = vx;
    this.vz = vz;
    // turn the board, and the speed with it as far as the fins hold
    this.yaw = wrap(this.yaw + turn * dt);
    this.rotateVel(carry * dt);
    this.turnRate = turn;
    // (sliding sideways through the water, not just carried by it)
    const slipRel = Wl - ur;
    this.slip = slipRel;
    // spray off the rail: hard carves, and the tail letting go
    const slide = Math.abs(turn - carry) * V;
    this.spray = clamp(Math.abs(aLat) / 14 + slide / 10 + Math.abs(slipRel) / 4, 0, 1.5) * smooth(4, 7, V);
    // crouch: in the tube, pumping, pulling a hard turn
    // (and right down, tucked under the roof of a small tube)
    const tuck = this.barrel > 0.1 ? clamp((1.72 - this.headroom) / 0.4, 0, 1.6) : 0;
    const want = Math.max(this.barrel * 0.9, tuck, this.pumpT > 0 ? 0.5 : 0, smooth(0.5, 1.4, Math.abs(aLat) / G) * 0.55, back * 0.25);
    this.crouch += (want - this.crouch) * Math.min(1, dt * 6);
    const air = this.move(dt, t, w);
    if (air) return;
    // in the barrel?
    // (a wave you'd fit inside: the last knee-high dribble of one has no tube)
    this.barrel = this.surf.barrelAt(this.x, this.z, t) * smooth(Math.max(1.1, 0.2 * SURF.A0), Math.max(1.6, 0.32 * SURF.A0), this.wi.amp);
    if (this.barrel > 0.2) {
      this.barrelT = (this.barrelT || 0) + dt;
      // (the air and the foam ball blowing out of the tube push you along it,
      // which is what gets a surfer who pulled in deep back out)
      if (V > 2) {
        const push = 1.6 * this.barrel * (1 - smooth(9, 13, V));
        this.vx += fx * push * dt;
        this.vz += fz * push * dt;
      }
    }
    else if (this.barrel <= 0.05) this.barrelT = 0;

    // --- falls --------------------------------------------------------------
    // a rail caught: leaning hard, going nowhere, or sliding sideways
    const railing = Math.abs(slipRel) > 3.2 && Math.abs(this.lean) > 30 * DEG && plane > 0.5;
    this.railT = railing ? (this.railT || 0) + dt : 0;
    if (this.railT > 0.2) return this.wipeout('CAUGHT A RAIL', wi.amp, 0.5);
    // a nose dive straight after a late take-off
    if (towing) return;
    if (this.rideT < 0.6 && this.slope > 1.0 / b.pearl && this.vS < SURF.c * 0.92 && this.weight > -0.3) return this.wipeout('PEARLED', wi.amp, 0.7);
    // --- the end of the ride ----------------------------------------------
    // over the back of the wave, on purpose: kicked out
    if (wi.w && wi.sl < -1.2 && this.vS < SURF.c * 0.85 && wi.frac > 0.25) {
      this.emit('kick');
      this.setMode('paddle');
      this.leanDrop();
      return;
    }
    // out of wave and out of speed: lie down and paddle
    if (V < 1.7 && this.rideT > 0.8) {
      this.emit('end', { why: wi.amp > 0.4 ? 'stall' : 'flat' });
      this.setMode('paddle');
      this.leanDrop();
    }
  }

  // leaving the water: off the lip (Space), or flung off the top of one
  takeOff(h0, lip, pop = 0, sec = 0, ease = false) {
    const A = this.air;
    A.tk = ease ? 1 : 0; // (coming round to the way you fly: 1 down to 0)
    A.tLeft = 1;
    A.t = 0;
    A.spin = 0;
    A.flip = 0;
    A.h0 = h0;
    A.top = 0;
    A.grab = A.grabT = 0;
    A.gk = 0;
    A.pop = pop;
    A.sec = sec;
    this.wob = 0;
    // (a key you were already holding as you left the water, to trim or to
    // stall, doesn't flip you: let it go and press it in the air)
    A.lock = (this._fwd > 0.3 ? 1 : 0) | (this._back > 0.3 ? 2 : 0);
    // (the board keeps coming round as it was, for a moment)
    this.spinRate = ease ? clamp(this.turnS || 0, -5, 5) : 0;
    this.flipRate = 0;
    this.airArm = 0;
    this.emit('launch', { vy: this.vy, lip: !!lip, pop, sec });
    this.setMode('air');
  }

  // in the air, off the lip: steer spins it, forward and back flip it
  // (forward: a front flip; back: a backflip), the action held grabs the rail
  fly(dt, t, inp, w, wi) {
    const A = this.air;
    const b = this.board;
    A.t += dt;
    this.vy -= G * dt;
    if (A.tk > 0) {
      // (off the lip: the offset from the path, easing away. See the launch)
      const ox = A.ox, oy = A.oy, oz = A.oz;
      springTo(A, 'ox', 'ovx', 0, 10, dt);
      springTo(A, 'oy', 'ovy', 0, 10, dt);
      springTo(A, 'oz', 'ovz', 0, 10, dt);
      A.tk -= dt / 0.6;
      if (A.tk <= 0) A.ox = A.oy = A.oz = 0;
      this.x += A.ox - ox;
      this.y += A.oy - oy;
      this.z += A.oz - oz;
    }
    const sp = this.speed;
    const dr = 1 - 0.006 * sp * dt;
    this.vx *= dr;
    this.vz *= dr;
    // the way you're going over the water under you (it's moving too, as
    // fast as it is where you are over the wave: drawIn): the way the board
    // has to point, nose or tail first, to land
    const S = this.surf;
    const bw = SURF.c * this.drawIn(wi) * this.carry;
    const rvx = this.vx - S.dx * bw, rvz = this.vz - S.dz * bw;
    const going = Math.hypot(rvx, rvz) > 1.5 ? Math.atan2(-rvz, rvx) : this.yaw;
    let off = wrap(going - this.yaw);
    const spun = Math.abs(A.spin) / DEG;
    if (Math.abs(off) > Math.PI / 2 && spun > 130) off = wrap(off + Math.PI);
    // (how long until you're down)
    const fall = Math.max(0, this.y - w.h);
    const tLeft = (this.vy + Math.sqrt(this.vy * this.vy + 2 * G * fall)) / G;
    A.tLeft = tLeft;
    // spin with the steering. Hands off, you bring the board round under you
    // to the way you're going, as anyone would. Still holding it, you go
    // round as far as there's the air for: lined up to land, nose or tail
    // first, without the time for another half turn, you hold it there
    const steering = Math.abs(inp.steer) > 0.2;
    const set = steering && spun > 130 && Math.abs(off) < 0.5 && tLeft * b.spin < Math.PI * 0.85;
    const want = steering && !set ? -inp.steer * b.spin : clamp(off * 5, -3, 3);
    this.spinRate = (this.spinRate || 0) + clamp(want - (this.spinRate || 0), -30 * dt, 30 * dt);
    this.yaw = wrap(this.yaw + this.spinRate * dt);
    if (steering && !set) A.spin += this.spinRate * dt;
    // flips: held, it goes round; let go and you finish the turn you're in
    // (or come back out of one barely started)
    if (inp.fwd < 0.3) A.lock &= ~1;
    if (inp.back < 0.3) A.lock &= ~2;
    const fl = b.flip ? clamp((A.lock & 2 ? 0 : inp.back) - (A.lock & 1 ? 0 : inp.fwd), -1, 1) : 0;
    const left = wrap(A.flip); // (from the nearest time the right way up)
    // (round once and still holding it: you only go round again if there's
    // the height left to get all the way)
    const again = Math.abs(A.flip) < 4 || Math.abs(left) > 0.5 || tLeft * b.flip > Math.PI * 1.8;
    const wantF = Math.abs(fl) > 0.3 && again ? fl * b.flip : clamp(-left * 6, -b.flip * 0.85, b.flip * 0.85);
    this.flipRate = (this.flipRate || 0) + clamp(wantF - (this.flipRate || 0), -45 * dt, 45 * dt);
    A.flip += this.flipRate * dt;
    if (inp.act) {
      // (which grab: both rails in a flip, the front hand in a spin, the back
      // hand on the toe rail going straight)
      if (A.grab <= 0.001) A.gk = Math.abs(this.flipRate) > 1 ? 3 : steering ? 2 : 1;
      A.grabT += dt;
    }
    A.grab = inp.act ? Math.min(1, A.grab + dt * 6) : Math.max(0, A.grab - dt * 5);
    // (the body through it: legs straight as you leave the lip, knees up over
    // the top, legs reaching for the water as it comes up)
    const tuck = Math.abs(this.flipRate) > 1 ? 1.1 : A.t < 0.13 ? 0.08 : tLeft < 0.2 ? 0.3 : 0.78 + 0.3 * A.grab;
    this.crouch += (tuck - this.crouch) * Math.min(1, dt * 10);
    springTo(this, 'lean', 'leanV', inp.steer * 0.15, 4, dt);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;
    const ws = this.env.sample(this.x, this.z, t, this._w);
    // (how high: the path's height, not the offset's)
    A.top = Math.max(A.top, this.y - (A.tk > 0 ? A.oy : 0) - A.h0);
    // (coming down on the lip itself, thrown out under you: it takes you over
    // with it)
    if (this.vy < 0 && A.t > 0.25) {
      const cn = S.canopy(this.x, this.z, t, this._cn || (this._cn = {}));
      if (cn.roof !== Infinity && cn.open > 0.5) {
        const base = ws.h - cn.e.h;
        if (this.y <= base + cn.top && this.y > base + cn.roof) {
          this.emit('crash', { spin: Math.abs(A.spin) / DEG, h: A.top, flips: 0 });
          return this.wipeout('LANDED ON THE LIP', Math.max(0.8, wi.amp), 0.8);
        }
      }
    }
    if (this.y <= ws.h) this.land(ws, wi);
  }

  // Down again. You come down the right way up and not side on, and you ride
  // away: nose first or tail first, it comes round on the water. A flip not
  // finished, or the board across the way you are going: a wipeout.
  land(ws, wi) {
    const A = this.air, S = this.surf;
    this.y = ws.h;
    // (the water you came down on, and how fast it is going in: drawIn)
    const bw = SURF.c * this.drawIn(wi) * this.carry;
    const cx = S.dx * bw, cz = S.dz * bw;
    const rvx = this.vx - cx, rvz = this.vz - cz;
    const sp = Math.hypot(rvx, rvz);
    const vel = sp > 1.5 ? Math.atan2(-rvz, rvx) : this.yaw;
    const off = wrap(this.yaw - vel);
    const spinDeg = Math.abs(A.spin) / DEG;
    // (a flip counts once you're most of the way round: within 65 degrees of
    // the right way up, you get your feet down)
    const tilt = Math.abs(wrap(A.flip));
    const flips = Math.round(A.flip / (Math.PI * 2));
    // (side on: only if you were spinning it, and stopped half way)
    const across = spinDeg > 60 && Math.abs(Math.abs(off) - Math.PI / 2) < 0.42;
    if (tilt > 1.15 || across) {
      this.emit('crash', { spin: spinDeg, h: A.top, flips });
      return this.wipeout(tilt > 1.15 ? 'LANDED ON YOUR HEAD' : 'SIDEWAYS LANDING', Math.max(0.6, wi.amp), 0.6);
    }
    const rev = Math.abs(off) > Math.PI / 2;
    const hit = Math.max(0, -this.vy);
    // how you came down. Clean: the board pointing the way you are going
    // (nose or tail first) and level. Sketchy: well off line, still tipped
    // over from a flip, or dropped from a height onto the flat out in front
    // of the wave (the face going down takes the drop; the flat doesn't)
    const offA = Math.min(Math.abs(off), Math.PI - Math.abs(off));
    const flat = !wi.w || wi.amp < 0.5 ? 1 : smooth(0.22, 0.05, wi.frac);
    const thump = hit * (0.45 + 0.55 * flat);
    const sketchy = offA > 0.5 || tilt > 0.6 || thump > 6.4;
    const clean = !sketchy && offA < 0.28 && tilt < 0.35;
    // (the board comes round to the way you are going, and the drop is speed.
    // Seen from outside it swings round to that over the next few tenths of
    // a second, carrying on from however fast it was spinning: yawOff)
    this.yawOff = wrap(this.yawOff + this.yaw - vel);
    this.yawOffV = this.spinRate || 0;
    this.yawOffW = Math.abs(this.yawOff) > 1.2 ? 5 : 9;
    this.dipV = -clamp(0.45 * Math.max(0, -this.vy), 0, 4.5);
    this.yaw = wrap(vel);
    // (a heavy landing costs some of it: down the face it's nearly free, on
    // the flat it isn't)
    const U = Math.max(sketchy ? 3.6 : 4.5, (sp * (rev ? 0.85 : 1) + 0.22 * hit - 0.33 * thump) * (sketchy ? 0.72 : 1));
    this.landAt = this.t;
    this.wob = sketchy ? 0.7 : 0;
    // (knees take it: down over the next few steps, then up again)
    this.landC = clamp(0.35 + thump / 12, 0.45, 0.8);
    this.vx = cx + Math.cos(this.yaw) * U;
    this.vz = cz - Math.sin(this.yaw) * U;
    this.vy = 0;
    this.spinRate = 0;
    this.flipRate = 0;
    A.flip = 0;
    this.emit('land', { spin: spinDeg, h: A.top, t: A.t, grab: A.grabT, gk: A.gk, pop: A.pop, rev, hit, thump, flips, tilt, clean, sketchy });
    this.setMode('ride');
    // (just down: no air straight off it)
    this.rideT = Math.max(this.rideT || 0, 0.7);
  }

  // duck dive (push the nose under, the whitewater goes over), or on a
  // longboard a turtle roll (roll under it, hang on)
  duck(dt, t, inp, w, wi, fx, fz) {
    // (easy, in Surf School: down a bit longer, so the timing needn't be perfect)
    const T = (this.board.duck ? DUCK_T : TURTLE_T) * (this.easy ? 1.6 : 1);
    const u = this.modeT / T;
    // under the surge, the water barely moves you; your speed bleeds off
    const k = Math.exp(-dt * 1.2);
    this.vx = this.vx * k + w.ux * 0.12 * dt;
    this.vz = this.vz * k + w.uz * 0.12 * dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const depth = (this.board.duck ? 0.85 : 0.35) * Math.sin(Math.PI * clamp(u, 0, 1));
    this.y = w.h - depth;
    this.vy = 0;
    this.lean = this.board.duck ? 0 : Math.PI * Math.sin(Math.PI * clamp(u, 0, 1)) * 0.98;
    if (u >= 1) {
      this.leanDrop();
      this.setMode('paddle');
    }
  }

  // wiped out: held under, washed along, then up again for air
  held(dt, t, inp, w, wi) {
    const W = this.wipe;
    W.t += dt;
    // fight for the surface: each push of the action button gets you up quicker
    if (inp.actHit && W.t > 0.4) W.hold = Math.min(W.hold, Math.max(W.t + 0.3, W.hold - 0.22));
    // a second wave's whitewater landing on you before you're up
    if (wi.q >= 1.4 && wi.amp > 1.4 && wi.sl > -3 && wi.sl < 4 && W.t > W.hold - 0.6 && !W.second) {
      W.second = true;
      W.hold += 1.2 + 0.5 * wi.amp;
      this.emit('twoWave');
    }
    const k = Math.exp(-dt * 1.4);
    const carry = W.t < W.hold ? 0.55 : 0.2;
    this.vx = this.vx * k + w.ux * carry * dt * 1.6;
    this.vz = this.vz * k + w.uz * carry * dt * 1.6;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const under = W.t < W.hold ? smooth(0, 0.35, W.t) * (1 - smooth(W.hold - 0.45, W.hold, W.t)) : 0;
    this.y = w.h - (0.6 + 0.9 * W.big) * under;
    this.vy = 0;
    if (W.t > W.hold + 0.25) {
      // back on the board, facing back out to sea
      const S = this.surf;
      if (Math.hypot(this.x - S.cx, this.z - S.cz) < 520) {
        // (the board is seen to come round to that: yawOff)
        const y0 = this.yaw;
        this.yaw = Math.atan2(S.dz, -S.dx);
        this.yawOff = wrap(this.yawOff + y0 - this.yaw);
        this.yawOffW = 5;
      }
      this.vx = this.vz = 0;
      this.leanDrop();
      this.crouch = 0;
      this.nose = 0;
      this.setMode('paddle');
      this.emit('surface', { held: W.hold });
    }
  }

  // grab the rope of a craft (sitting or paddling, next to its stern)
  startTow(tow) {
    this.tow = tow;
    this.towUp = 0;
    this.ropeT = 0;
    this.rideT = 0;
    this.caught = false;
    this.nose = 0;
    this.setMode('tow');
    this.emit('grab');
  }

  // let go of the rope (or it's gone): riding on if you're up, else paddling
  letGo(wi, why = 'go') {
    this.tow = null;
    this.ropeT = 0;
    const up = this.towUp > 0.6;
    this.towUp = 0;
    if (up && this.speed > 3) {
      // (the board planes on the way it's going: no rope to point it now)
      this.yaw = Math.atan2(-this.vz, this.vx);
      this.setMode('ride');
      // (already up and going: no pearling it like a late drop)
      this.rideT = 0.7;
      this.rideAmp = this.fadeT = 0;
      this.barrelT = 0;
      this.emit('release', { why, wave: !!(wi && wi.w && wi.amp > 0.7 && wi.sl > -1 && wi.sl < wi.w.faceW * 1.8) });
    } else {
      this.setMode('paddle');
      this.leanDrop();
      this.emit('release', { why, wave: false });
    }
  }

  // towed: the rope pulls you along (lying on the board until there's enough
  // speed to stand up on it), the board planing as it would on a wave
  towed(dt, t, inp, w, wi, fx, fz, rx, rz) {
    const T = this.tow;
    // (letting go, you still go along with the water this step: stand still
    // for even one and a fast wave rises under you like a ramp)
    const off = (why) => {
      this.letGo(wi, why);
      this.move(dt, t, w);
    };
    if (!T) return off('gone');
    if (inp.actHit && this.modeT > 0.4) return off('go');
    // the rope: from the handle on the craft to your hands. Slack, it does
    // nothing; past its length it pulls, harder the further it stretches
    const dx = this.x - T.hx, dz = this.z - T.hz;
    const d = Math.hypot(dx, dz) || 1e-3;
    const ux = dx / d, uz = dz / d;
    const e = d - T.len;
    if (d > T.len + 14) return off('snap');
    if (e > 0) {
      const vr = (this.vx - T.hvx) * ux + (this.vz - T.hvz) * uz; // (+ pulling apart)
      // (a tow rope, not a bungee: once you're closing on the ski it stops
      // pulling, so it doesn't sling you past it)
      const ten = clamp(40 * e + 7 * Math.max(0, vr), 0, 38) * (1 - smooth(0.5, 3, -vr));
      this.vx -= ux * ten * dt;
      this.vz -= uz * ten * dt;
      this.ropeT = ten;
      // (it hardly stretches)
      if (e > 2.2) {
        this.x -= ux * (e - 2.2);
        this.z -= uz * (e - 2.2);
      }
    } else this.ropeT = 0;
    // the way the rope pulls (the board swings round to it unless you carve)
    const ropeYaw = Math.atan2(uz, -ux);
    const sp = this.speed;
    this.towUp = sp > 3.4 ? Math.min(1, this.towUp + dt / 0.55) : this.towUp >= 1 ? 1 : Math.max(0, this.towUp - dt * 0.5);
    if (this.towUp < 1) {
      // lying on it, hanging on: the board skims along on its belly
      let V = this.vx * fx + this.vz * fz;
      let Wl = this.vx * rx + this.vz * rz;
      const vf = V - (w.ux * fx + w.uz * fz), vr = Wl - (w.ux * rx + w.uz * rz);
      const plane = smooth(2.6, 4.8, Math.abs(vf));
      V -= (lerp(1.0, 0.25, plane) + lerp(0.12, 0.05, plane) * Math.abs(vf)) * vf * dt;
      Wl -= lerp(2.2, 6, plane) * vr * dt;
      this.vx = V * fx + Wl * rx;
      this.vz = V * fz + Wl * rz;
      const a = wrap(ropeYaw - this.yaw) * Math.min(1, dt * 3) * (this.ropeT > 0 ? 1 : 0.3);
      this.yaw = wrap(this.yaw + a);
      this.rotateVel(a * 0.5);
      this.lean += (0 - this.lean) * Math.min(1, dt * 6);
      this.crouch += (0.3 - this.crouch) * Math.min(1, dt * 4);
      this.stroking = 0;
      this.move(dt, t, w);
      this.slip = Wl;
      this.spray = 0;
      this.turnRate = 0;
      return;
    }
    // up: ride it, with the rope as well (no pumping or airs on the rope)
    const keep = inp.actHit;
    inp.actHit = false;
    this.glide(dt, t, inp, w, wi, fx, fz, rx, rz, true);
    inp.actHit = keep;
    if (this.mode !== 'tow') return;
    // (not carving: the board points where the rope pulls)
    if (Math.abs(inp.steer) < 0.3 && this.ropeT > 0) {
      const a = wrap(ropeYaw - this.yaw) * Math.min(1, dt * 2.2);
      this.yaw = wrap(this.yaw + a);
      this.rotateVel(a * 0.6);
    }
  }

  wipeout(why, amp, big) {
    const W = this.wipe;
    W.t = 0;
    W.why = why;
    W.second = false;
    W.big = clamp(big * smooth(0.6, 3.2, amp), 0, 1);
    // held down longer the bigger it is (a small one: a second or so)
    W.hold = clamp(0.7 + (big ? 1.25 : 0.55) * amp, 0.8, 6.5);
    W.spin = (Math.random() < 0.5 ? -1 : 1) * (3 + 4 * W.big);
    this.caught = false;
    this.barrel = 0;
    this.tube = 0;
    this.barrelT = 0;
    this.spray = 0;
    this.tow = null;
    this.towUp = 0;
    this.ropeT = 0;
    this.emit('wipe', { why, amp, big: W.big, hold: W.hold, from: this.mode });
    this.setMode('wipe');
  }

  // turn the velocity about the vertical by a
  rotateVel(a) {
    if (!a) return;
    const c = Math.cos(a), s = Math.sin(a);
    const vx = this.vx, vz = this.vz;
    // (yaw is counter-clockwise from above: x' = x c + z s, z' = -x s + z c)
    this.vx = vx * c + vz * s;
    this.vz = -vx * s + vz * c;
  }

  // move along the water
  move(dt, t, w) {
    const y0 = this.y;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    // (aground: the sand stops you)
    if (this.env.depth && this.env.depth(this.x, this.z) < 0.35) {
      this.x -= this.vx * dt;
      this.z -= this.vz * dt;
      this.vx *= -0.2;
      this.vz *= -0.2;
      if (this.mode === 'ride') {
        this.emit('end', { why: 'beach' });
        this.setMode('paddle');
      }
    }
    const w2 = this.env.sample(this.x, this.z, t, this._w);
    const h = w2.h;
    // (riding a wave, the board holds the face until it leaves it off the top:
    // ride())
    const vy = (h - y0) / dt;
    this.vy = this.mode === 'ride' || this.mode === 'tow' ? lerp(this.vy, vy, 0.5) : vy;
    this.y = h;
    return false;
  }

  // drawing: where the board is, and how much it's under the water
  submerged() {
    if (this.mode === 'duck') return 1;
    if (this.mode === 'wipe') return this.wipe.t < this.wipe.hold ? 1 : 0;
    return 0;
  }
}

// ---------------------------------------------------------------- judging
// Picks out the manoeuvres from what the rider does on the wave, and scores
// each wave out of ten the way surf judges do (WSL bands: 0-1.9 poor, 2-4.9
// fair, 5-6.4 good, 6.5-7.9 very good, 8-10 excellent): commitment and
// difficulty, variety, the big moves, speed and flow, and the size of the
// wave. A heat is your best two waves, out of twenty.
export const BANDS = [
  [8, 'EXCELLENT'],
  [6.5, 'VERY GOOD'],
  [5, 'GOOD'],
  [2, 'FAIR'],
  [0, 'POOR'],
];
export const bandOf = (s) => BANDS.find((b) => s >= b[0])[1];
// A wave is judged on its best stretch, this long (s): about as long as the
// longest wave used to last. So a wall that runs for a minute cannot add a
// dozen small moves up into a perfect score: what you do on the rest of it
// counts, but only a little (REST each, REST_MAX at most). A ride shorter
// than this is all one stretch, and scores as it always did. A move you
// repeat is worth less each time, as ever, but only while the last one is
// inside this stretch: on a long wave your moves stay worth doing all the
// way down it.
export const JUDGE_SPAN = 22, JUDGE_REST = 0.15, JUDGE_REST_MAX = 1.5;

// What a wave pays, by its score, on top of what each move paid as you did
// it: nothing for a poor one, about a bronze medal's worth a minute for good
// ones, and a bonus for an excellent wave (8 and up) and a bigger one for a
// near-perfect one (9 and up).
//   2.0 $40 · 4.0 $160 · 5.0 $250 · 6.0 $360 · 7.0 $490 · 8.0 $840 · 9.0 $1,310
export const WAVE_PAY = { from: 2, per: 100, pow: 2.6, excellent: 5000, perfect: 15000 };
export const wavePay = (score) => {
  if (!(score >= WAVE_PAY.from)) return 0;
  const bonus = score >= 9 ? WAVE_PAY.perfect : score >= 8 ? WAVE_PAY.excellent : 0;
  return Math.round((WAVE_PAY.per * Math.pow(score, WAVE_PAY.pow) + bonus) / 50) * 50;
};

export class SurfJudge {
  constructor(onMove) {
    this.onMove = onMove || (() => {});
    this.waves = []; // scores this session
    this.ride = null;
  }

  // a new ride: you just stood up on a wave
  start(rider, late) {
    const wi = rider.wi;
    this.ride = {
      t: 0, amp: Math.max(0.4, wi.amp), moves: [], kinds: {}, maxV: 0, dist: 0, late: !!late,
      turn: null, lastHead: null, barrel: 0, depth: 0, spatT: 0, bestBarrel: 0, floatT: 0, floating: false, noseT: 0, x: rider.x, z: rider.z,
    };
    if (late && wi.amp > 1.4) this.move('LATE DROP', 0.7, rider);
  }

  // a manoeuvre: q is how good, roughly 0.5 (fine) to 3.5 (huge)
  move(name, q, rider, kind = name) {
    const R = this.ride;
    if (!R) return;
    // (the same thing again counts for less. On a long wave it comes back to
    // its full worth once the last one is JUDGE_SPAN seconds behind you)
    let n = 0;
    for (const m of R.moves) if (m.kind === kind && m.t > R.t - JUDGE_SPAN) n++;
    R.kinds[kind] = (R.kinds[kind] || 0) + 1;
    const val = q * Math.pow(0.6, n);
    R.moves.push({ name, q: val, kind, t: R.t });
    this.onMove(name, val, R.amp);
  }

  update(dt, rider) {
    const R = this.ride;
    if (!R) return;
    if (rider.mode !== 'ride' && rider.mode !== 'air') return;
    R.t += dt;
    const sp = rider.speed;
    R.maxV = Math.max(R.maxV, sp);
    R.dist += sp * dt;
    const wi = rider.wi;
    const S = rider.surf;
    const fx = Math.cos(rider.yaw), fz = -Math.sin(rider.yaw);
    // which way you're going over the wave: down its face (+) or up it (-),
    // and along the line away from the curl (+) or back toward it (-)
    const riding = rider.mode === 'ride' && rider.wDown != null;
    const down = riding ? rider.wDown : fx * S.dx + fz * S.dz;
    const line = (riding ? rider.wLine : fx * S.nx + fz * S.nz) * wi.side;
    const lean = Math.abs(rider.lean);
    if (rider.mode === 'ride') {
      // a turn: track it from where it starts until the board stops coming round
      const rate = rider.turnRate || 0;
      const turning = Math.abs(rate) > 0.9 && lean > 18 * DEG;
      if (turning) {
        if (!R.turn) R.turn = { t: 0, yaw0: rider.yaw, frac0: wi.frac, down0: down, line0: line, dc0: wi.dc, maxLean: 0, maxV: sp, slide: 0, lip: 0, sgn: Math.sign(rate) };
        const T = R.turn;
        if (Math.sign(rate) === T.sgn) {
          T.t += dt;
          T.maxLean = Math.max(T.maxLean, lean);
          T.maxV = Math.max(T.maxV, sp);
          T.slide = Math.max(T.slide, rider.spray);
          if (wi.frac > 0.82 && (wi.q >= 0 || wi.foam > 0.15)) T.lip = 1;
          T.ang = Math.abs(wrap(rider.yaw - T.yaw0));
          T.down1 = down;
          T.line1 = line;
          T.frac1 = wi.frac;
        } else this.endTurn(rider);
      } else if (R.turn) this.endTurn(rider);
      // a floater: up and over the falling section, then back down
      const onTop = wi.frac > 0.86 && (wi.q >= 1.0 || wi.foam > 0.35);
      if (onTop) {
        R.floatT += dt;
        R.floating = R.floatT > 0.45;
      } else {
        if (R.floating && wi.frac < 0.6) this.move('FLOATER', 0.9 + 0.3 * smooth(1, 3, R.amp), rider);
        if (wi.frac < 0.7) {
          R.floatT = 0;
          R.floating = false;
        }
      }
      // the barrel: how long you're in it and how deep, scored when you come
      // out of it (one that shuts on you counts for nothing)
      R.spatT = Math.max(0, R.spatT - dt);
      if (rider.barrel > 0.2) {
        R.barrel += dt;
        R.depth += rider.tube * dt;
      } else if (R.barrel > 0 && rider.barrel < 0.05) {
        if (R.barrel > 0.6) {
          const s = R.barrel, deep = R.depth / s;
          this.move((s > 2.5 && deep > 0.5 ? 'DEEP BARREL ' : 'BARREL ') + s.toFixed(1) + ' s', 1.0 + 0.5 * Math.min(s, 6) + 2.5 * deep * smooth(1, 4, s), rider, 'BARREL');
          // (the spit went off behind you and blew you out of it)
          if (R.spatT > 0) this.move('SPAT OUT', 0.9, rider, 'SPIT');
          R.bestBarrel = Math.max(R.bestBarrel, s);
        }
        R.barrel = 0;
        R.depth = 0;
      }
      // hanging on the nose (a longboard)
      if (rider.nose > 0.9) R.noseT += dt;
      else if (R.noseT > 0) {
        if (R.noseT > 2.4) this.move('HANG TEN', 1.3 + 0.2 * Math.min(R.noseT, 5), rider, 'NOSE');
        else if (R.noseT > 1.0) this.move('HANG FIVE', 0.9, rider, 'NOSE');
        R.noseT = 0;
      }
    }
  }

  // the barrel spat with you in it
  spat() {
    const R = this.ride;
    if (R && R.barrel > 0.4) R.spatT = 2.5;
  }

  // how long you have been in the barrel you are in now, s
  get tubeT() {
    return this.ride ? this.ride.barrel : 0;
  }

  endTurn(rider) {
    const R = this.ride;
    const T = R.turn;
    R.turn = null;
    if (!T || T.t < 0.12 || !T.ang) return;
    const deg = T.ang / DEG;
    const power = smooth(5, 11, T.maxV) * 0.6 + smooth(25 * DEG, 50 * DEG, T.maxLean) * 0.5;
    // bottom turn: low on the face, from going down to going back up it
    if (T.frac0 < 0.45 && T.down0 > 0.1 && T.down1 < -0.1 && deg > 35) return this.move('BOTTOM TURN', 0.45 + power, rider);
    // a cutback: out on the shoulder, all the way round back toward the curl
    if (T.line0 > 0.25 && T.line1 < -0.2 && deg > 90 && T.dc0 > 5) return this.move(deg > 200 ? 'ROUNDHOUSE CUTBACK' : 'CUTBACK', (deg > 200 ? 1.4 : 1.0) + power, rider, 'CUTBACK');
    // up top, from going up to coming back down: a snap if it's sharp (and
    // the tail lets go), a re-entry if you hit the lip
    if (T.frac0 > 0.55 && T.down0 < 0.05 && T.down1 > 0.15 && deg > 45) {
      if (T.lip) return this.move('RE-ENTRY', 1.3 + power + 0.4 * T.slide, rider);
      if (T.t < 0.6 && T.slide > 0.6) return this.move('SNAP', 1.0 + power + 0.3 * T.slide, rider);
      return this.move('TOP TURN', 0.7 + power, rider);
    }
    if (deg > 60 && T.maxLean > 35 * DEG && T.maxV > 7) this.move('CARVE', 0.5 + power * 0.6, rider);
  }

  // in the air, landed
  landed(rider, e) {
    if (!this.ride) return;
    const h = e.h;
    const spin = e.spin;
    const flips = e.flips || 0;
    if (h < 0.3 && spin < 120 && !flips) return;
    // the spin, the flip, and what the two make together
    let sName = '', sQ = 0;
    if (spin > 660) [sName, sQ] = ['720', 4.2];
    else if (spin > 480) [sName, sQ] = ['540', 3.3];
    else if (spin > 300) [sName, sQ] = ['360', 2.7];
    else if (spin > 130 && e.rev) [sName, sQ] = ['AIR REVERSE', 2.1];
    else if (spin > 130) [sName, sQ] = ['ALLEY-OOP', 2.2];
    let name, q;
    if (flips) {
      const n = Math.abs(flips);
      name = (n > 1 ? 'DOUBLE ' : '') + (flips > 0 ? 'BACKFLIP' : 'FRONT FLIP');
      q = (flips > 0 ? 2.8 : 3.0) + 2.2 * (n - 1);
      if (sName) {
        // (a flip with a spin in it: a rodeo)
        name = (n > 1 ? 'DOUBLE ' : '') + 'RODEO ' + (spin > 300 ? sName : 'FLIP');
        q += 0.6 * sQ;
      }
    } else if (sName) [name, q] = [sName, sQ];
    else [name, q] = h > 2.6 ? ['HUGE AIR', 1.9] : h > 1.5 ? ['BIG AIR', 1.5] : h > 0.6 ? ['AIR', 1.1] : ['CHOP HOP', 0.5];
    // (height counts on top of whatever you did up there)
    q += 0.5 * smooth(0.5, 1.6, h) + 0.6 * smooth(1.6, 3.2, h);
    const gn = ['', 'INDY', 'SLOB', 'DOUBLE GRAB'][e.gk || 1];
    if (e.grab > 0.7) {
      name += ' TWEAKED ' + gn;
      q += 0.8;
    } else if (e.grab > 0.25) {
      name += ' ' + gn;
      q += 0.4;
    }
    // (ridden out clean is worth more; a sketchy one, less)
    if (e.clean && h > 0.6) q *= 1.12;
    if (e.sketchy) {
      q *= 0.7;
      name = 'SKETCHY ' + name;
    }
    this.move(name, q, rider, flips ? 'FLIP' : 'AIR');
  }

  // the ride's over (kicked out, ran out of wave, or wiped out): its score
  finish(rider, wiped) {
    const R = this.ride;
    this.ride = null;
    if (!R) return null;
    if (R.turn) R.turn = null;
    // a ride that never got going
    if (R.t < 1.2 && !R.moves.length) return null;
    // the moves: the best ones count most (judges look for the biggest and
    // the combination of them), plus variety, speed and length
    const sum = (ms) => {
      let c = 0;
      ms.map((m) => m.q).sort((a, b) => b - a).forEach((q, i) => (c += q * (i < 3 ? 1 : 0.4)));
      return c;
    };
    // (the best stretch of the ride: its moves and how many kinds of them,
    // and a little for the moves outside it. A ride shorter than JUDGE_SPAN
    // is one stretch, so all of it counts)
    let core = 0;
    for (const m0 of R.moves) {
      const inside = [], kinds = new Set();
      let rest = 0;
      for (const m of R.moves) {
        if (m.t >= m0.t && m.t <= m0.t + JUDGE_SPAN) {
          inside.push(m);
          kinds.add(m.kind);
        } else rest += m.q;
      }
      const c = sum(inside) + Math.min(JUDGE_REST_MAX, rest * JUDGE_REST) + 0.25 * Math.max(0, kinds.size - 1);
      if (c > core) core = c;
    }
    const flow = 0.4 * smooth(2, 14, R.t) + 0.35 * smooth(6, 12, R.maxV);
    // the wave itself: commitment on a big one is worth more
    const size = 0.72 + 0.2 * clamp(R.amp, 0.5, 4.5);
    let raw = (core + flow) * size;
    // falling at the end costs the last move
    if (wiped && R.moves.length) raw -= R.moves[R.moves.length - 1].q * size * 0.6;
    // (the scale tightens toward the top: a 10 is the wave of the day)
    let score = 10 * (1 - Math.exp(-Math.max(0, raw) / 10));
    score = clamp(Math.round(score * 100) / 100, 0.1, 9.99);
    const res = { score, band: bandOf(score), moves: R.moves.map((m) => m.name), t: R.t, amp: R.amp, maxV: R.maxV, wiped, barrel: R.bestBarrel };
    this.waves.push(score);
    return res;
  }

  // the heat: your best two waves
  heat() {
    const s = this.waves.slice().sort((a, b) => b - a);
    return { a: s[0] || 0, b: s[1] || 0, total: (s[0] || 0) + (s[1] || 0), n: s.length };
  }
}

// --- tow-ins -----------------------------------------------------------------
// The rope (how long it is: tow ropes are short, so the surfer is right in the
// ski's wake and can be slung onto the face).
export const ROPE_LEN = 9;

// The tow buddy: a ski that comes over when there's no mate to drive. Pure
// driving (no engine physics): it picks you up, tows you out the back, waits
// outside the break for a set, then runs you in ahead of a wave so that, a
// rope's length behind it, you're on the face just as it stands up. Let go
// and it peels off over the shoulder, then shadows you from behind the wave,
// the way real tow drivers do: the moment you fall (or the ride's done) it
// races in, and is there when you come up, to get you out before the next
// one lands.
export class TowBot {
  constructor(env, L = 3.4) {
    this.env = env;
    this.surf = env.surf;
    this.L = L;
    this.x = this.z = this.y = 0;
    this.yaw = 0;
    this.v = 0;
    this.vx = this.vz = 0;
    this.steer = 0;
    this.thr = 0;
    this.pitch = 0;
    this.roll = 0;
    this.mode = 'come';
    this.modeT = 0;
    this.wave = -1; // the wave it's running you into (its k)
    this.side = 1; // which way along the crest it runs
    this.hold = { s: 0, l: 0, a: 0 };
    this.call = ''; // what it's telling you ('' none, 'go' let go now)
    this.mine = true; // (the rope you're on is its, not a mate's)
    this._w = {};
  }

  place(x, z, yaw, t) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.v = this.vx = this.vz = 0;
    this.y = this.env.sample(x, z, t, this._w).h;
    this.setMode('come');
  }

  setMode(m) {
    this.mode = m;
    this.modeT = 0;
    if (m === 'come' || m === 'rescue') this.appr = null;
    this.offT = 0;
  }

  // the tow point, at the back of the ski
  stern(out) {
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    out.x = this.x - fx * (this.L / 2 + 0.1);
    out.z = this.z - fz * (this.L / 2 + 0.1);
    out.y = this.y + 0.45;
    out.vx = this.vx;
    out.vz = this.vz;
    return out;
  }

  sOf(x, z) {
    const S = this.surf;
    return (x - S.cx) * S.dx + (z - S.cz) * S.dz;
  }

  lOf(x, z) {
    const S = this.surf;
    return (x - S.cx) * S.nx + (z - S.cz) * S.nz;
  }

  at(s, l, out) {
    const S = this.surf;
    out.x = S.cx + S.dx * s + S.nx * l;
    out.z = S.cz + S.dz * s + S.nz * l;
    return out;
  }

  // steer for (tx, tz) at speed v (it slows for a hard turn)
  drive(dt, tx, tz, vWant, turnMax = 1.3) {
    const want = Math.atan2(-(tz - this.z), tx - this.x);
    const err = wrap(want - this.yaw);
    // (and no harder than a ski can carve: about 1.7 g)
    const tm = Math.min(turnMax, 17 / Math.max(this.v, 1));
    const tr = clamp(err * 2.4, -tm, tm) * clamp(0.3 + this.v / 5, 0.3, 1);
    this.yaw = wrap(this.yaw + tr * dt);
    this.turn = tr;
    this.steer += (clamp(-err * 1.4, -1, 1) - this.steer) * Math.min(1, dt * 5);
    const vw = vWant * (1 - 0.55 * smooth(0.7, 1.8, Math.abs(err)));
    this.v += clamp(vw - this.v, -7 * dt, 5 * dt);
    this.thr = clamp(vw > this.v - 0.3 ? 0.25 + vw / 18 : 0, 0, 1);
  }

  // steer for a velocity: vs shoreward, vl along the crest
  head(dt, vs, vl, turnMax = 1.6) {
    const S = this.surf;
    // (not up the beach: along it instead)
    if (vs > 0 && this.env.depth) {
      const ax = this.x + (S.dx * vs + S.nx * vl) * 1.6, az = this.z + (S.dz * vs + S.nz * vl) * 1.6;
      if (this.env.depth(ax, az) < 1.6) {
        vl = (Math.sign(vl) || this.side) * Math.max(8, Math.hypot(vs, vl) * 0.8);
        vs = -3;
      }
    }
    this.drive(dt, this.x + (S.dx * vs + S.nx * vl) * 2, this.z + (S.dz * vs + S.nz * vl) * 2, Math.hypot(vs, vl), turnMax);
  }

  // pull up next to them: straight there as fast as it can still stop, then
  // in alongside so the stern ends up right by them (not over the top of
  // them). True once it's there.
  pullUp(dt, r, vMax) {
    const dx = r.x - this.x, dz = r.z - this.z;
    const dr = Math.hypot(dx, dz) || 1;
    const vAt = (d) => Math.min(vMax, Math.sqrt(2 * 4.6 * d));
    if (dr > 13 || !this.appr) {
      this.appr = { x: dx / dr, z: dz / dr };
      this.drive(dt, r.x, r.z, Math.max(2, vAt(Math.max(0, dr - 5))), 1.6);
      if (dr > 13) return false;
    }
    const A = this.appr;
    const tx = r.x + A.x * (this.L / 2 + 0.6) - A.z * 1.4, tz = r.z + A.z * (this.L / 2 + 0.6) + A.x * 1.4;
    const d = Math.hypot(tx - this.x, tz - this.z);
    // (right by them: just hold it there)
    if (d < 1.2 || (d < 2.6 && this.v < 0.8)) {
      this.idle(dt, this.yaw);
      return true;
    }
    this.drive(dt, tx, tz, clamp(vAt(Math.max(0, d - 0.4)) * 0.75, 0.8, 8), 1.6);
    return false;
  }

  // idle: coast to a stop, swinging round to face (yaw)
  idle(dt, yaw) {
    this.v = Math.max(0, this.v - 3.5 * dt);
    const err = wrap(yaw - this.yaw);
    this.yaw = wrap(this.yaw + clamp(err, -0.7 * dt, 0.7 * dt));
    this.turn = 0;
    this.steer *= Math.exp(-dt * 4);
    this.thr = Math.abs(err) > 0.2 ? 0.12 : 0;
  }

  // the wave this run is for (or null if it's gone)
  runWave() {
    const S = this.surf;
    for (let i = 0; i < S.count; i++) if (S.waves[i].k === this.wave) return S.waves[i];
    return null;
  }

  // the next wave worth towing into: big, coming at the hold, not broken
  pick(t) {
    const S = this.surf;
    S.update(t);
    const s0 = this.sOf(this.x, this.z);
    let best = null;
    for (let i = 0; i < S.count; i++) {
      const w = S.waves[i];
      const gap = s0 - w.sc;
      if (gap < 12 || gap > 34 || w.pd >= 0 || w.amp < SURF.A0 * 0.75) continue;
      if (!best || w.amp > best.amp) best = w;
    }
    return best;
  }

  // r: the SurfRider
  update(dt, t, r) {
    const S = this.surf;
    S.update(t);
    this.modeT += dt;
    this.call = '';
    const towing = r.mode === 'tow' && this.mine;
    const p = this._p || (this._p = {});
    const down = r.mode === 'wipe';
    const riding = r.mode === 'ride' || r.mode === 'air' || r.mode === 'pop';
    // (a mate's got them on a rope: stay put)
    switch (r.mode === 'tow' && !this.mine ? 'stay' : this.mode) {
      case 'stay':
        this.idle(dt, this.yaw);
        this.appr = null;
        break;
      case 'come': {
        // run up to them and idle in alongside
        if (towing) this.setMode('out');
        else if (riding) this.setMode('follow');
        else if (this.pullUp(dt, r, 15)) this.setMode('wait');
        break;
      }
      case 'wait': {
        this.idle(dt, this.yaw);
        this.appr = null;
        const st = this.stern(p);
        if (towing) this.setMode('out');
        else if (riding && this.modeT > 1) this.setMode('follow');
        else if (down) this.setMode('rescue');
        else if (Math.hypot(st.x - r.x, st.z - r.z) > 6 && this.modeT > 2) this.setMode('come');
        break;
      }
      case 'out': {
        // tow them out the back to wait outside for a set: straight out,
        // through the break (round by the channel beside it is the safe way,
        // and takes half a minute: the rope drags them over what's breaking)
        if (!towing) {
          this.setMode('come');
          break;
        }
        if (this.modeT < 0.05) {
          this.hold.s = SURF.sBreak - 45 - 8 * (SURF.A0 / 2.4);
          this.hold.l = clamp(this.lOf(this.x, this.z), -40, 40);
          this.hold.a = 0;
        }
        const sNow = this.sOf(this.x, this.z), lNow = this.lOf(this.x, this.z);
        const h = this.at(this.hold.s, this.hold.l, p);
        const d = Math.hypot(h.x - this.x, h.z - this.z);
        // (gently while they get up on it)
        this.drive(dt, h.x, h.z, r.towUp < 1 ? 7 : clamp(d * 0.4, 5, 14));
        if (d < 22) {
          this.hold.a = Math.atan2(lNow - this.hold.l, sNow - this.hold.s);
          this.setMode('hold');
        }
        break;
      }
      case 'hold': {
        // slow laps outside the break (keeping them up on the rope), watching
        // for a set
        if (!towing) {
          this.setMode('come');
          break;
        }
        const R = 24;
        this.hold.a += (5 / R) * dt;
        const h = this.at(this.hold.s + Math.cos(this.hold.a) * R, this.hold.l + Math.sin(this.hold.a) * R, p);
        this.drive(dt, h.x, h.z, 5.5);
        const w = this.modeT > 1.5 ? this.pick(t) : null;
        if (w) {
          this.wave = w.k;
          // (run toward the side of the peak it's on, or the longer wall)
          const l0 = this.lOf(this.x, this.z);
          this.side = w.way || (Math.abs(l0 - w.lp) > 6 ? Math.sign(l0 - w.lp) : Math.sign(w.lc - w.lp) || 1);
          this.setMode('run');
        }
        break;
      }
      case 'run': {
        // shoreward ahead of it, so that a rope's length behind, they're on
        // the face as it stands up; then along the line, slinging them in
        const w = this.runWave();
        if (!w || !towing || this.modeT > 16) {
          this.setMode('away');
          break;
        }
        const s0 = this.sOf(this.x, this.z), l0 = this.lOf(this.x, this.z);
        const sr = this.sOf(r.x, r.z);
        const fw = Math.max(2, w.faceW);
        // where they should be: up the face, a little below the crest
        const want = w.sc + 0.4 * fw;
        // (the ski: far enough ahead of that to put them there, at the
        // wave's own speed, closing on that spot)
        const sT = want + ROPE_LEN * 0.85;
        const vs = clamp(SURF.c + 0.7 * (sT - s0), SURF.c - 2.5, SURF.c + 6);
        // along the crest: off the peak toward the shoulder, faster once
        // they're on it (and going: the wave has them)
        const slr = sr - w.sc;
        let on = slr > -0.5 && slr < fw * 1.2 && r.wi.amp > 0.8 && r.speed > SURF.c * 0.8;
        // (or gliding along in front of it with the rope slack, and the curl
        // coming: that's the moment too, any later and it shuts on them)
        const lead = (this.lOf(r.x, r.z) - w.lp) * this.side - Math.max(0, w.pd);
        if (!on && w.pd > 0 && lead < 24 && slr > 0 && slr < fw * 2.6 && r.speed > SURF.c * 0.92 && r.ropeT < 4) on = true;
        this.onT = on ? (this.onT || 0) + dt : 0;
        // (and always a bit ahead of the curl as it peels along)
        const lT = w.lp + this.side * Math.max(8 + 6 * Math.min(1, this.modeT / 4), w.pd + 16);
        // (on it: off down the line, so they let go already going along the wall)
        const vl = clamp((lT - l0) * 0.5, -5, 5) + this.side * (on ? 8 : w.pd > 0 ? 4 : 2);
        this.drive(dt, this.x + (S.dx * vs + S.nx * vl), this.z + (S.dz * vs + S.nz * vl), Math.hypot(vs, vl), 1.6);
        if (this.onT > 0.6) this.call = 'go';
        break;
      }
      case 'away': {
        // off along the wave and over the shoulder: the wave goes by under it
        const w = this.runWave();
        this.head(dt, lerp(SURF.c, 0, smooth(0.5, 1.8, this.modeT)), this.side * 12);
        this.offT = riding ? 0 : (this.offT || 0) + dt;
        if (down || this.offT > 0.5) this.setMode('rescue');
        else if (towing) this.setMode('out');
        else if (!w || w.sc - this.sOf(this.x, this.z) > 8 || this.modeT > 5) this.setMode('follow');
        break;
      }
      case 'follow': {
        // behind the wave they're on, off to the open side of them, where it
        // can be with them in a few seconds
        const w = r.wi.w;
        const s0 = this.sOf(this.x, this.z), l0 = this.lOf(this.x, this.z);
        const sr = this.sOf(r.x, r.z), lr = this.lOf(r.x, r.z);
        const sT = (w ? w.sc - w.backW * 0.7 : sr) - 10, lT = lr + (w ? r.wi.side : this.side) * 8;
        const vs = clamp((riding && w ? SURF.c : 0) + 0.6 * (sT - s0), -6, SURF.c + 6);
        const vl = clamp((riding ? r.vx * S.nx + r.vz * S.nz : 0) + 0.6 * (lT - l0), -12, 12);
        if (Math.hypot(vs, vl) > 1) this.head(dt, vs, vl);
        else this.idle(dt, this.yaw);
        // (the ride's over, or they've come off: in we go)
        this.offT = riding ? 0 : (this.offT || 0) + dt;
        if (towing) this.setMode('out');
        else if (down || this.offT > 0.5) this.setMode('rescue');
        break;
      }
      case 'rescue': {
        // flat out to them, and there for when they come up for air
        const there = this.pullUp(dt, r, 20);
        if (towing) this.setMode('out');
        else if (riding) this.setMode('follow');
        else if (there && !down) this.setMode('wait');
        break;
      }
    }
    // move, on the water
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    this.vx = fx * this.v;
    this.vz = fz * this.v;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const w = this.env.sample(this.x, this.z, t, this._w);
    this.y = w.h;
    const nf = w.nx * fx + w.nz * fz;
    const nr = w.nx * Math.sin(this.yaw) + w.nz * Math.cos(this.yaw);
    const pitch = Math.atan(-nf) + 0.06 * smooth(4, 12, this.v) * (1 - smooth(14, 20, this.v));
    const roll = Math.atan(nr) - clamp((this.turn || 0) * this.v * 0.04, -0.45, 0.45);
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * 6);
    this.roll += (roll - this.roll) * Math.min(1, dt * 5);
  }
}
