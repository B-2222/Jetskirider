// 4WD physics. Pure JS (no three.js) so it can be tested headless, and it
// speaks the same language as the jet ski physics (px/py/pz, quaternion,
// tele, ctrl, step, reset), so the camera, the HUD and online play work
// with it unchanged.
//
// Body frame (as for the skis): +X forward, +Y up, +Z right. The origin is
// the centre of mass.
//
// What it models
//  - The body: a 6-DOF rigid body on four wheels.
//  - Solid axles front and rear, like a real old 4WD: each wheel
//    has its own travel (bump to full droop) and its own coil and shock, but
//    the two ends of an axle are tied together. The coils sit inboard of the
//    wheels, so the axle twists much more easily than it lifts: it flexes
//    over rocks and keeps the body level, and when it runs out of droop a
//    wheel lifts clean off the ground.
//  - Tyres that roll over edges (the contact is found round the tyre, so a
//    step pushes back until the wheel climbs it), with grip that builds with
//    slip and lets go past the peak, longways and sideways together.
//  - The drivetrain: engine torque curve, an automatic with a torque
//    converter, high and low range, a centre diff and front and rear diffs
//    that are open (all the torque goes where it is easiest: a wheel in the
//    air spins and you stop) or locked (the wheels turn together and you
//    crawl out). All four wheels and the diffs are solved together each step.
//  - Diff housings that hang under the axles and catch on rocks; the body
//    scrapes, high-centres and rolls over.
//  - Surfaces: sand, clay, mud, limestone, each with its own grip and drag.
//  - Water: drag, a little float, and an engine that drowns if the air
//    intake goes under.

import { clamp, smoothstep, damp } from './util.js';

const G = 9.81;
const RHO_W = 1000;

// default surface (when the world does not say)
const DIRT = { h: 0, mu: 0.85, rr: 0.03, kind: 'dirt' };
// How much grip a tyre keeps once it is sliding, as a share of its peak, on
// each surface (it falls away the faster it slides). Rubber on bitumen drops
// a long way past the peak (that is what lets a burnout or a powerslide keep
// going once it breaks loose; rock a little less, soft lugs bite into it);
// loose sand and mud pile up in front of a sliding tyre, so there it hardly
// drops at all.
const SLIDE = { seal: 0.7, ramp: 0.7, rock: 0.86, lime: 0.86, clay: 0.8, dirt: 0.84, track: 0.86, heath: 0.9, beach: 0.88, bank: 0.92, mud: 0.92, sand: 0.97 };
// surfaces hard enough to smoke and squeal a sliding tyre
export const HARD = { seal: 1, ramp: 1, rock: 0.6, lime: 0.6, clay: 0.15 };
// how far a diff housing sinks into soft ground before it bears on it (m)
const DIFF_GIVE = 0.08;

// A stop (a bump stop, the chassis on a rock): its spring force, given how
// fast it is being pushed in (pv, m/s). It soaks up a hit (damped going in)
// and gives back much less than it took (the spring is weaker while it is
// springing back out fast), else it is a trampoline that fires the car up.
// At rest it holds the full spring force.
function stopForce(spring, pv, c, cMax) {
  if (pv >= 0) return spring + Math.min(cMax, c * pv);
  const back = spring * (1 - 0.6 * Math.min(1, -pv / 0.5));
  return Math.max(0, back + Math.max(-0.5 * back, c * pv));
}

export const LOCKS = ['OPEN', 'CENTRE', 'CENTRE + REAR', 'ALL LOCKED'];
// what each setting locks: centre, rear, front
const LOCK_PARTS = { OPEN: [0, 0, 0], CENTRE: [1, 0, 0], 'CENTRE + REAR': [1, 1, 0], 'ALL LOCKED': [1, 1, 1], REAR: [0, 1, 0], 'REAR + FRONT': [0, 1, 1] };
// the settings a car has (C.locks), or the full set
export const locksOf = (C) => C.locks || LOCKS;

// solve A x = b (n x n, row-major, in place); returns x in b
function solve(A, b, n) {
  for (let c = 0; c < n; c++) {
    let p = c, best = Math.abs(A[c * n + c]);
    for (let r = c + 1; r < n; r++) {
      const v = Math.abs(A[r * n + c]);
      if (v > best) {
        best = v;
        p = r;
      }
    }
    if (best < 1e-12) continue;
    if (p !== c) {
      for (let k = 0; k < n; k++) {
        const t = A[c * n + k];
        A[c * n + k] = A[p * n + k];
        A[p * n + k] = t;
      }
      const t = b[c];
      b[c] = b[p];
      b[p] = t;
    }
    const d = A[c * n + c];
    for (let r = c + 1; r < n; r++) {
      const f = A[r * n + c] / d;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r * n + k] -= f * A[c * n + k];
      b[r] -= f * b[c];
    }
  }
  for (let c = n - 1; c >= 0; c--) {
    let s = b[c];
    for (let k = c + 1; k < n; k++) s -= A[c * n + k] * b[k];
    const d = A[c * n + c];
    b[c] = Math.abs(d) < 1e-12 ? 0 : s / d;
  }
  return b;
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

const RPM = 60 / (2 * Math.PI); // rad/s -> rpm

export class CarPhysics {
  constructor(spec, world) {
    this.world = world;
    this.px = this.py = this.pz = 0;
    this.vx = this.vy = this.vz = 0;
    this.qx = this.qy = this.qz = 0;
    this.qw = 1;
    this.wx = this.wy = this.wz = 0;
    this.ctrl = { throttle: 0, brake: 0, steer: 0, lean: 0, trimCmd: 0, trick: 0, handbrake: 0 };
    this.fun = { lowGrav: 0, turbo: 1 };
    this.assist = 0;
    this.trim = 0;
    this.als = false;
    this.time = 0;
    this.fhx = 1;
    this.fhz = 0;
    this.frozen = false;
    // the drivetrain
    this.gear = 1; // 1..n forward, -1 reverse
    this.low = false;
    this.lock = 0; // index into LOCKS
    this.awd = true; // false: rear wheels only (2WD)
    this.manual = false; // true: E/Q change gear, the gearbox leaves it alone
    this.boostLeft = 1; // the boost bottle, 0..1
    this.boosting = false;
    this.shiftT = 0;
    this.rpm = 800;
    this.rpmShown = 800;
    this.drowned = false;
    this.revHold = 0;
    this.steerAngle = 0;
    this.wheels = [];
    this._g = { h: 0, mu: 0.85, rr: 0.03, kind: 'dirt' };
    this._A = new Float64Array(64);
    this._b = new Float64Array(8);
    this.tele = {
      speed: 0, u: 0, v: 0, slip: 0, pitch: 0, roll: 0, yawRate: 0,
      airborne: false, airTime: 0, wet: 0, ground: 0, tuck: 0,
      pumpLoad: 0, nozzleDepth: 1, exposure: 0, thrustN: 0, rpmN: 0.1, power: 0,
      jetSpeed: 0, trimAngle: 0, steerAngle: 0, impact: 0, reverse: 0,
      fx: 1, fy: 0, fz: 0, ux: 0, uy: 1, uz: 0, rx: 0, ry: 0, rz: 1,
      nozzle: { x: 0, y: 0, z: 0 }, jetDir: { x: -1, y: 0, z: 0 }, nozzleVel: { x: 0, y: 0, z: 0 },
      waterAtNozzle: 0, gLat: 0, gLong: 0, boost: 0, als: false, lcArmed: false, lcLaunch: 0, superman: 0,
      subT: 0, leanIn: 0, unhooked: false,
      // 4WD
      car: true, gear: 1, low: false, lock: 0, rpm: 800, wheels: null, scrape: 0, depth: 0, drowned: false,
      surface: 'dirt', wheelSlip: 0, bump: 0, awd: true, manual: false, boostLeft: 1, boosting: false, handbrake: 0,
    };
    this.setSpec(spec);
  }

  get yaw() {
    // heading of the body's forward axis (0 = +X, turning left is positive)
    const { qx, qy, qz, qw } = this;
    const fx = 1 - 2 * (qy * qy + qz * qz);
    const fz = 2 * (qx * qz - qy * qw);
    return Math.atan2(-fz, fx);
  }

  setSpec(spec) {
    this.spec = spec;
    const c = spec.car;
    this.m = spec.mass;
    const L = spec.L, B = spec.B, H = c.H || 1.9;
    this.Ix = (this.m * (B * B + H * H)) / 12; // roll
    this.Iy = (this.m * (L * L + B * B)) / 12; // yaw
    this.Iz = (this.m * (L * L + H * H)) / 12; // pitch
    const lift = c.lift || 0; // a lift kit raises the body (and the centre of mass)
    const R = c.R;
    const cgH = c.cgH + lift;
    const a = c.wb * (1 - c.frontShare); // CoM to the front axle
    const b = c.wb * c.frontShare; // CoM to the rear axle
    this.R = R;
    this.cgH = cgH;
    // wheel centre at rest, in the body frame; the top of travel is `bump` above it
    const yRest = -(cgH - R);
    const ks = [];
    for (const [ax, x, share] of [[0, a, c.frontShare], [1, -b, 1 - c.frontShare]]) {
      const W = (this.m * G * share) / 2; // static load per wheel
      const mc = W / G;
      const hz = (ax === 0 ? c.hzF : c.hzR) || c.hz;
      const k = mc * Math.pow(2 * Math.PI * hz, 2);
      const bump = (ax === 0 ? c.bumpF : c.bumpR) ?? c.bump;
      // (a lift kit comes with longer shocks: more droop)
      const droop = ((ax === 0 ? c.droopF : c.droopR) ?? c.droop) + Math.max(0, c.liftKit || 0) * 0.8;
      ks.push(k);
      for (const side of [-1, 1]) {
        const i = ax * 2 + (side > 0 ? 1 : 0);
        const w = this.wheels[i] || (this.wheels[i] = { d: 0, dv: 0, om: 0, ang: 0, contact: false, fz: 0, slip: 0, steer: 0, cx: 0, cy: 0, cz: 0, hx: 0, hy: 0, hz: 0, mud: 0, surf: 'dirt', sink: 0, water: 0, fl: 0, ft: 0 });
        w.i = i;
        w.axle = ax;
        w.side = side;
        w.x = x;
        w.z = (side * c.track) / 2;
        w.yTop = yRest + bump;
        w.bump = bump;
        w.dMax = bump + droop;
        w.d0 = bump + W / k; // spring free position (preload holds the static load at rest)
        w.k = k;
        w.c = 2 * c.zeta * Math.sqrt(k * mc);
        w.W = W;
        w.Tb = ax === 0 ? c.brakeF : c.brakeR;
        w.steers = ax === 0;
      }
    }
    // coils sit inboard: a solid axle twists more easily than it lifts. An
    // independent end (each wheel on its own arms) twists as stiffly as it
    // lifts: each corner just has its own coil.
    const solidK = Math.pow(c.springTrack / c.track, 2);
    this.rollKA = [c.indepF ? 1 : solidK, c.indepR ? 1 : solidK];
    this.rollK = solidK;
    // sway bars: they stiffen the axle's twist on the road (less body roll),
    // and mostly let go in low range so the axles can flex right out (a
    // little is kept: on a steep side slope the body would lean too far)
    this.swayK = [c.swayF || 0, c.swayR || 0];
    this.Iw = c.Iw || 3.2;
    this.top = spec.top;
    this.psi = c.psi || 32;
    // (swapped in the garage while rolling, out of a car with more gears than
    // this one: its top gear, not one it hasn't got)
    if (this.gear > c.gears.length) this.gear = c.gears.length;
    if (this.spec !== this._specWas) {
      // a new car: its own drive (a part-time 4WD starts in 2H) and locks
      if (!this._specWas || this._specWas.id !== this.spec.id) {
        this.awd = !(c.drive === 'rwd' || c.drive === 'part');
        this.lock = c.lockStart || 0;
      }
      this._specWas = this.spec;
      if (this.lock >= locksOf(c).length) this.lock = 0;
    }
  }

  // ---------------------------------------------------------------- tyres
  // what the tyre pressure does on this surface: let them down and the tyre
  // spreads out (floats on sand, wraps round rocks, but drags on the road);
  // pump them up and it rolls easy on hard ground and digs in on soft
  static tyreFactor(kind, psi, o) {
    const low = (32 - psi) / 20; // +1 at 12 psi, -0.65 at 45 psi
    const soft = kind === 'sand' || kind === 'beach' || kind === 'heath' || kind === 'mud' || kind === 'bank';
    const rock = kind === 'rock' || kind === 'lime';
    if (soft) {
      o.mu = 1 + 0.3 * low;
      o.rr = clamp(1 - 0.55 * low, 0.35, 1.6);
    } else if (rock) {
      o.mu = 1 + 0.18 * low;
      o.rr = 1 + 0.25 * Math.max(0, low);
    } else {
      o.mu = 1 + 0.04 * low;
      o.rr = 1 + 0.8 * Math.max(0, low) - 0.15 * Math.max(0, -low);
    }
    return o;
  }

  // put it down on its wheels, sat on the slope of the ground under them
  reset(x, z, yaw = 0) {
    this.px = x;
    this.pz = z;
    const C = this.spec.car;
    const hx = Math.cos(yaw), hz = -Math.sin(yaw); // forward
    const sx = -hz, sz = hx; // right
    const hAt = (w) => this.ground(x + hx * w.x + sx * w.z, z + hz * w.x + sz * w.z).h;
    const h = this.wheels.map(hAt);
    const pitch = Math.atan2((h[0] + h[1]) / 2 - (h[2] + h[3]) / 2, C.wb);
    const roll = Math.atan2((h[0] + h[2]) / 2 - (h[1] + h[3]) / 2, C.track);
    // yaw about Y, then pitch about the new Z, then roll about the new X
    const mul = (a, b) => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
    const q = mul(mul([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [0, 0, Math.sin(pitch / 2), Math.cos(pitch / 2)]), [Math.sin(roll / 2), 0, 0, Math.cos(roll / 2)]);
    [this.qx, this.qy, this.qz, this.qw] = q;
    const [qx, qy, qz, qw] = q;
    const fx = 1 - 2 * (qy * qy + qz * qz), fy = 2 * (qx * qy + qz * qw), fz = 2 * (qx * qz - qy * qw);
    const ux = 2 * (qx * qy - qz * qw), uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz + qx * qw);
    const rx = 2 * (qx * qz + qy * qw), ry = 2 * (qy * qz - qx * qw), rz = 1 - 2 * (qx * qx + qy * qy);
    // high enough that no tyre starts in the ground (found round the tyre,
    // the same way the wheels find it when driving)
    const R = this.R;
    const rl = Math.hypot(fx, fz) || 1;
    let py = -1e9;
    for (const w of this.wheels) {
      const by = w.yTop - w.bump; // the hub at rest
      const wx = x + fx * w.x + ux * by + rx * w.z, wz = z + fz * w.x + uz * by + rz * w.z;
      const off = fy * w.x + uy * by + ry * w.z;
      for (let k = -4; k <= 4; k++) {
        const s = k * 0.225 * R;
        const need = this.ground(wx + (fx / rl) * s, wz + (fz / rl) * s).h + Math.sqrt(R * R - s * s);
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
    }
    this.gear = 1;
    this.shiftT = 0;
    this.drowned = false;
    this.steerAngle = 0;
    this.tele.airTime = 0;
    this.frozen = false;
  }

  // ---------------------------------------------------------------- controls
  toggleLow() {
    if (!this.spec.car.low) return false; // (a race truck has no low range)
    if (this.tele.speed > 3) return false; // (only when nearly stopped, like the real thing)
    this.low = !this.low;
    this.gear = Math.min(this.gear, 1) || 1;
    return true;
  }

  cycleLock() {
    if (this.tele.speed > 4) return false;
    this.lock = (this.lock + 1) % locksOf(this.spec.car).length;
    return true;
  }

  // 2WD (rear wheels only) or 4WD; the hubs and transfer case want it slow
  toggleDrive() {
    if (this.tele.speed > 8) return false;
    this.awd = !this.awd;
    if (!this.awd && this.low) this.low = false; // (low range is a 4WD thing)
    return true;
  }

  // E/Q: up or down a gear (and the gearbox stops changing on its own).
  // Returns false if it won't go: a downshift that would over-rev, or
  // reverse while still rolling forward.
  shiftUp() {
    this.manual = true;
    const n = this.spec.car.gears.length;
    if (this.gear < 0) {
      if (this.tele.u < -1) return false;
      this.gear = 1;
    } else if (this.gear < n) this.gear++;
    else return false;
    this.shiftT = 0.28;
    return true;
  }

  shiftDown() {
    this.manual = true;
    const C = this.spec.car;
    if (this.gear > 1) {
      const range = this.low && C.low ? C.low : 1;
      const rpmLower = (Math.max(0, this.tele.u) / this.R) * C.gears[this.gear - 2] * C.final * range * RPM;
      if (rpmLower > C.redline * 1.04) return false;
      this.gear--;
    } else if (this.gear === 1) {
      if (this.tele.u > 1) return false;
      this.gear = -1;
    } else return false;
    this.shiftT = 0.28;
    return true;
  }

  setAuto() {
    this.manual = false;
  }

  // ---------------------------------------------------------------- world
  ground(x, z) {
    const W = this.world;
    const o = this._g;
    if (W.carGround) return W.carGround(x, z, o);
    o.h = W.groundAt ? W.groundAt(x, z) : 0;
    o.mu = DIRT.mu;
    o.rr = DIRT.rr;
    o.kind = DIRT.kind;
    return o;
  }

  waterAt(x, z) {
    const W = this.world;
    if (W.carWater) return W.carWater(x, z, this.time);
    if (W.waterHeight) return W.waterHeight(x, z, this.time);
    return -1e9;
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
    // forward speed along the heading (for steering, gears and brakes)
    const hl = Math.hypot(fx, fz) || 1;
    const fhx = fx / hl, fhz = fz / hl;
    this.fhx = fhx;
    this.fhz = fhz;
    const vFwd = this.vx * fhx + this.vz * fhz;
    const speed = Math.hypot(this.vx, this.vz);

    // --- steering (Ackermann; less lock at speed, like a real steering box)
    const lockMax = C.steerMax / (1 + Math.max(0, Math.abs(vFwd) - 4) / 14);
    let want = -c.steer * lockMax; // (positive steer = right; the angle is about +Y, so right is negative)
    // A driver's hands: a real driver feels the front tyres and never winds
    // on more lock than they can use (past that they only scrub and the nose
    // ploughs wide), and lets the wheel run back through their fingers when
    // the tail steps out. Keys and thumbs can't feel that, so the wheel is
    // held to what the front tyres can take: the way the front axle is
    // travelling, plus or minus a little more than the slip angle where the
    // tyres grip hardest. Slow (parking, crawling) it is all yours.
    {
      const help = (C.steerHelp ?? 1) * smoothstep(2.5, 7, vFwd);
      if (help > 0) {
        const vR = this.vx * -fhz + this.vz * fhx; // sideways (to the right)
        const yawR = this.wx * ux + this.wy * uy + this.wz * uz; // turning left is positive
        const a = C.wb * (1 - C.frontShare);
        const phi = Math.atan2(-(vR - yawR * a), Math.max(1, vFwd)); // where the front axle is going (left positive)
        const peak = Math.atan2(Math.max(0.3, 0.15 * vFwd), vFwd); // (as the tyres: see sLat below)
        // (on bitumen and rock a tyre pushed past its peak lets go with a
        // snap, so stay well inside it; sand and mud pile up against a
        // sliding tyre and it hardly matters, so there it runs a little over
        // and the fronts scrub and throw dust)
        const sb = SLIDE[this.wheels[0].surf] ?? 0.84;
        const over = (C.steerOver ?? 1) * (0.74 + 0.36 * clamp((sb - 0.7) / 0.27, 0, 1));
        const room = peak * over + (1 - help) * C.steerMax;
        want = clamp(want, Math.max(-C.steerMax, phi - room), Math.min(C.steerMax, phi + room));
      }
    }
    this.steerAngle = damp(this.steerAngle, want, 0.09, dt);
    const dl = this.steerAngle;
    const tanD = Math.tan(Math.abs(dl));
    const turnR = tanD > 1e-4 ? C.wb / tanD : 1e9;
    const sInner = Math.atan(C.wb / Math.max(0.5, turnR - C.track / 2));
    const sOuter = Math.atan(C.wb / (turnR + C.track / 2));

    // --- gearbox and engine (torque at the wheels, all four together) -------
    const gears = C.gears;
    const range = this.low && C.low ? C.low : 1;
    // which way: hold the brake when stopped to back up; the gas takes you
    // forward again (both at once, stopped: a burnout, in a forward gear)
    if (c.throttle > 0.5 && c.brake > 0.5 && Math.abs(vFwd) < 0.6 && !this.manual) {
      if (this.gear < 0) this.gear = 1;
      this.revHold = 0;
    } else if (this.gear > 0 && c.brake > 0.3 && c.throttle < 0.1 && Math.abs(vFwd) < 0.6) {
      this.revHold += dt;
      if (this.revHold > 0.25) {
        this.gear = -1;
        this.revHold = 0;
      }
    } else if (this.gear < 0 && c.throttle > 0.3 && c.brake < 0.1 && Math.abs(vFwd) < 0.6) {
      this.revHold += dt;
      if (this.revHold > 0.25) {
        this.gear = 1;
        this.revHold = 0;
      }
    } else this.revHold = 0;
    const reverse = this.gear < 0;
    let gas = reverse ? c.brake : c.throttle;
    // A driver's right foot: when the tail is out a long way and still going,
    // a driver eases off to hold the slide instead of spinning. Keys are all
    // or nothing, so past a good drift angle the gas is eased for you. (Only
    // at speed: donuts and burnouts are all yours.)
    if (reverse || speed <= 6) this._beta = undefined;
    else if ((C.driftHelp ?? 1) > 0) {
      const beta = Math.abs(Math.atan2(this.vx * -fhz + this.vz * fhx, Math.max(1, vFwd)));
      // (and sooner if it is coming round fast: where it will be in a moment)
      const rate = clamp((beta - (this._beta ?? beta)) / dt, -3, 3);
      this._betaV = damp(this._betaV || 0, rate, 0.06, dt);
      const soon = beta + (C.driftLead ?? 0.3) * Math.max(0, this._betaV);
      this._beta = beta;
      gas *= 1 - (C.driftHelp ?? 1) * 0.92 * smoothstep(C.driftAt ?? 0.4, (C.driftAt ?? 0.4) + 0.3, soon) * smoothstep(6, 10, speed);
    }
    // And in 2WD: a big engine through two wheels on dirt only spins them,
    // and the car with it. With the wheel straight (or catching a slide) the
    // gas is eased to keep the driven tyres biting. Steer into it and you
    // get the lot: donuts are still yours, and so is a burnout. (In 4WD all
    // of it is yours always: climbing rock needs the wheels to scrabble.)
    if (!reverse && !this.awd && (C.launchHelp ?? 1) > 0 && gas > 0 && c.brake < 0.3 && !(c.handbrake > 0.3)) {
      let spin = 0;
      for (const w of this.wheels) if (w.contact) spin = Math.max(spin, C.R * w.om - vFwd);
      const yawR = this.wx * ux + this.wy * uy + this.wz * uz; // turning left is positive
      const into = c.steer * yawR < 0.05 ? smoothstep(0.3, 0.7, Math.abs(c.steer)) : 0; // steering the way it is turning
      const lim = (C.launchSlip ?? 1) + 0.12 * Math.abs(vFwd);
      gas *= 1 - (C.launchHelp ?? 1) * 0.88 * smoothstep(lim, lim + 3, spin) * (1 - into);
    }
    // And on a steep climb: first gear in low range can put more through the
    // back wheels than it takes to stand the car on its tail. A driver feels
    // the nose go light and breathes off; keys can't. So as the front wheels
    // come off the ground with the car a long way back (or getting there
    // fast), the gas is eased until they are carrying weight again.
    // (Only for the cars that ask for it: the old ones drive as they did.)
    if (!reverse && (C.noseHelp ?? 0) > 0 && gas > 0) {
      const ws = this.wheels;
      const light = 1 - clamp((ws[0].fz + ws[1].fz) / (0.16 * this.m * 9.81), 0, 1);
      if (light > 0 && (ws[2].contact || ws[3].contact)) {
        const tip = Math.atan2(C.wb * C.frontShare, C.cgH); // where the weight is over the back axle
        const up = Math.asin(clamp(fy, -1, 1)) + 0.35 * Math.max(0, this.wx * rx + this.wy * ry + this.wz * rz);
        gas *= 1 - C.noseHelp * 0.97 * light * smoothstep(tip - 0.6, tip - 0.2, up);
      }
    }
    const brakeFoot = reverse ? c.throttle : c.brake;
    const hb = c.handbrake || 0; // the handbrake: rear wheels only
    const brakeIn = Math.max(brakeFoot, hb);
    // a burnout: on the gas and the brake together, nearly stopped, in 2WD,
    // the brake holds the front wheels only (a line lock) and the back ones
    // spin up. (In 4WD the front axle would just be dragged along by the
    // back one, so there all four brakes hold it and nothing happens.)
    const burn = !reverse && !this.awd && gas > 0.5 && brakeFoot > 0.5 && Math.abs(vFwd) < 2.5;
    this.burning = burn;
    this.burnTry = !reverse && this.awd && gas > 0.5 && brakeFoot > 0.5 && Math.abs(vFwd) < 0.5;
    const awd = this.awd;
    // the boost bottle: a shot of extra torque while it lasts, then it fills again
    this.boosting = !!(c.boost > 0.5 && gas > 0.1 && this.boostLeft > 0 && !this.drowned);
    if (this.boosting) this.boostLeft = Math.max(0, this.boostLeft - dt / (C.boostTime || 5));
    else this.boostLeft = Math.min(1, this.boostLeft + dt / (C.boostFill || 16));
    const boostK = this.boosting ? 1 + (C.boostK ?? 0.8) : 1;
    const gr = reverse ? -C.rev : gears[this.gear - 1];
    const ratio = gr * C.final * range; // engine turns per wheel turn (signed)
    // the wheels' average speed (what the gearbox sees through the centre diff)
    // (in 2WD the front wheels just roll: the gearbox sees the back ones)
    let omAvg = 0;
    if (awd) {
      for (const w of this.wheels) omAvg += w.om;
      omAvg /= 4;
    } else omAvg = (this.wheels[2].om + this.wheels[3].om) / 2;
    const omT = omAvg * ratio; // gearbox input, rad/s (positive when driving the way the gear wants)
    const rpmT = omT * RPM;
    // automatic: up and down through the gears. It goes by the wheels'
    // speed, but won't change up while they spin in mud (you want the
    // torque) or while you coast down a hill (you want the engine braking).
    if (!reverse && this.shiftT <= 0 && !this.manual) {
      const up = c.throttle > 0.6 ? C.shiftUp : C.shiftUp * 0.72;
      const down = c.throttle > 0.85 ? C.shiftDown * 1.35 : C.shiftDown;
      const rpmGround = (Math.max(0, vFwd) / this.R) * ratio * RPM;
      const coastDown = gas < 0.05 && fy < -0.06;
      if (this.gear < gears.length && rpmT > up && rpmGround > up * 0.75 && !coastDown) {
        this.gear++;
        this.shiftT = 0.35;
      } else if (this.gear > 1 && rpmT < down) {
        // (down a gear when it lugs, or kick down for a push; never into a
        // gear that would want to change straight back up)
        const lower = (rpmT * gears[this.gear - 2]) / gears[this.gear - 1];
        if (lower < up * 0.92) {
          this.gear--;
          this.shiftT = 0.3;
        }
      }
    }
    if (this.shiftT > 0) this.shiftT -= dt;
    // the engine's torque at the wheels for a given average wheel speed.
    // (It's solved together with the wheels below, using how fast it falls
    // off with speed, so the limiter and engine braking stay smooth even
    // with all four wheels in the air.)
    const shifting = this.shiftT > 0;
    const engine = (om) => {
      if (this.drowned) return { T: 0, rpmE: 0 };
      const rT = om * ratio * RPM;
      // the torque converter: below its stall speed the engine runs ahead of
      // the gearbox and the converter multiplies the torque
      const stall = C.idle + (C.stall - C.idle) * gas;
      const rE = Math.max(rT, stall);
      const slipFrac = clamp(1 - Math.max(0, rT) / rE, 0, 1);
      const conv = 1 + (C.conv - 1) * slipFrac;
      let Te;
      if (gas > 0.02) {
        Te = torqueAt(C.torque, rE) * gas * conv * this.fun.turbo * boostK;
        Te *= clamp((C.redline * 1.02 - rT) / (C.redline * 0.05), 0, 1); // the limiter
      } else {
        // off the gas: the engine holds the wheels back, all the way to its
        // full braking a few hundred rpm over idle (in low range, through
        // all that gearing, this is what crawls you down a steep hill). It
        // can't run backwards, so rolling back against the gear it fights
        // from the start.
        const eb = C.engineBrake * (this.low ? 1.8 : 1);
        if (rT > C.idle * 1.05) Te = -eb * clamp((rT - C.idle * 1.05) / 400, 0, 1);
        else if (rT < 0) Te = eb * clamp(-rT / 250, 0, 1);
        else Te = 0;
      }
      if (shifting) Te *= 0.25;
      return { T: Te * ratio * C.eff, rpmE: rE };
    };
    const e0 = engine(omAvg);
    const eps = 0.05 * Math.sign(ratio || 1);
    const kE = Math.max(0, -(engine(omAvg + eps).T - e0.T) / eps);
    const Twheel = e0.T;
    const rpmE = e0.rpmE;
    this.rpm = this.drowned ? 0 : Math.max(C.idle * 0.95, Math.min(C.redline * 1.03, rpmE));
    this.rpmShown = damp(this.rpmShown, this.rpm, 0.08, dt);

    // --- wheels: contact, suspension, tyre coefficients ---------------------
    const ws = this.wheels;
    const R = this.R;
    const H = this._h || (this._h = { x: 0, y: 0, z: 0 });
    const CP = this._cp || (this._cp = { x: 0, y: 0, z: 0 });
    let contacts = 0, wetWheels = 0, slipSum = 0, scrape = 0, squeal = 0;
    const NS = 9, STEP = 0.225; // samples round the tyre, -0.9R..0.9R
    const hs = this._hs || (this._hs = new Float64Array(NS));
    for (const w of ws) {
      // steer angle for this wheel
      let st = 0;
      if (w.steers && Math.abs(dl) > 1e-4) {
        const turningLeft = dl > 0; // (positive angle = left)
        const inner = turningLeft ? w.side < 0 : w.side > 0;
        st = Math.sign(dl) * (inner ? sInner : sOuter);
      }
      w.steer = st;
      const cs = Math.cos(st), sn = Math.sin(st);
      // the wheel's forward direction (rotated about the body's up axis)
      const wfx = fx * cs - rx * sn, wfy = fy * cs - ry * sn, wfz = fz * cs - rz * sn;
      // mount (top of travel), and the hub hanging below it along -up
      toW(w.x, w.yTop, w.z, P);
      const dPrev = w.d;
      // where the wheel would sit: hub at the current travel, then find the
      // ground under it (round the tyre, along its rolling direction)
      const hx0 = P.x - ux * dPrev, hz0 = P.z - uz * dPrev;
      const rl = Math.hypot(wfx, wfz) || 1;
      const rdx = wfx / rl, rdz = wfz / rl;
      let need = -1e9, kBest = 0;
      const gBest = w.gs || (w.gs = { h: 0, mu: 0, rr: 0, kind: 'dirt' });
      for (let k = 0; k < NS; k++) {
        const s = (k - (NS - 1) / 2) * STEP * R;
        const g = this.ground(hx0 + rdx * s, hz0 + rdz * s);
        const hh = (hs[k] = g.h + Math.sqrt(R * R - s * s));
        if (hh > need) {
          need = hh;
          kBest = k;
          gBest.h = g.h;
          gBest.mu = g.mu;
          gBest.rr = g.rr;
          gBest.kind = g.kind;
        }
      }
      // (the true high point lies between samples: fit a parabola through
      // the best one and its neighbours, so a smooth slope reads true)
      let sBest = (kBest - (NS - 1) / 2) * STEP * R;
      if (kBest > 0 && kBest < NS - 1) {
        const y0 = hs[kBest - 1], y1 = hs[kBest], y2 = hs[kBest + 1];
        const den = y0 - 2 * y1 + y2;
        if (den < -1e-9) {
          const dk = clamp((0.5 * (y0 - y2)) / den, -0.5, 0.5);
          sBest += dk * STEP * R;
          need = Math.min(y1 + 0.01, y1 - (0.25 * (y0 - y2) * dk));
        }
      }
      // travel that puts the tyre on the ground (measured down from the mount)
      const upY = Math.max(0.15, uy);
      let dC = (P.y - need) / upY;
      let pen = 0;
      w.contact = dC < w.dMax;
      if (dC < 0) {
        pen = -dC; // past the bump stop
        dC = 0;
      }
      w.d = w.contact ? dC : Math.min(w.dMax, dPrev + (w.dMax - dPrev) * Math.min(1, dt * 30));
      w.dv = (w.d - dPrev) / dt;
      // how fast it is being shoved into the bump stop (the travel itself
      // stops moving once it is up against it)
      w.penV = (pen - (w.pen || 0)) / dt;
      // hub and contact point
      H.x = P.x - ux * w.d;
      H.y = P.y - uy * w.d;
      H.z = P.z - uz * w.d;
      w.hx = H.x;
      w.hy = H.y;
      w.hz = H.z;
      w.surf = gBest ? gBest.kind : 'air';
      if (!w.contact) {
        w.fz = 0;
        w.C = 0;
        w.Cy = 0;
        w.pen = 0;
        continue;
      }
      contacts++;
      // the ground's slope here, and the tyre's own edge contact
      const e = 0.2;
      const cx0 = H.x + rdx * sBest, cz0 = H.z + rdz * sBest;
      const gx = (this.ground(cx0 + e, cz0).h - this.ground(cx0 - e, cz0).h) / (2 * e);
      const gz = (this.ground(cx0, cz0 + e).h - this.ground(cx0, cz0 - e).h) / (2 * e);
      // normal: the terrain's slope sideways; longways, the tyre's edge if it
      // is resting on one (a step, a rock), else the terrain's slope
      const latx = -rdz, latz = rdx;
      const slopeL = gx * latx + gz * latz;
      const edge = Math.abs(sBest) > 0.06 * R;
      const slopeF = edge ? sBest / Math.sqrt(R * R - sBest * sBest) : gx * rdx + gz * rdz;
      let nx = -slopeF * rdx - slopeL * latx, ny = 1, nz = -slopeF * rdz - slopeL * latz;
      const nl = 1 / Math.hypot(nx, ny, nz);
      nx *= nl;
      ny *= nl;
      nz *= nl;
      w.nx = nx;
      w.ny = ny;
      w.nz = nz;
      CP.x = H.x - nx * R;
      CP.y = H.y - ny * R;
      CP.z = H.z - nz * R;
      w.cx = CP.x;
      w.cy = CP.y;
      w.cz = CP.z;
      w.pen = pen;
      w.g = gBest;
      // water round the wheel
      const wl = this.waterAt(H.x, H.z);
      w.water = clamp((wl - CP.y) / (2 * R), 0, 1.5);
      if (w.water > 0.05) wetWheels++;
    }

    // suspension forces: per axle, the coils resist lifting the axle more
    // than twisting it
    for (let ax = 0; ax < 2; ax++) {
      const L = ws[ax * 2], Rw = ws[ax * 2 + 1];
      const eL = L.d0 - L.d, eR = Rw.d0 - Rw.d; // coil squeeze (more = more force)
      const heave = (eL + eR) / 2, twist = (eL - eR) / 2;
      const k = L.k, rk = this.rollKA[ax] + this.swayK[ax] * (this.low ? 0.15 : 1);
      const fL = k * (heave + rk * twist), fR = k * (heave - rk * twist);
      for (const [w, fs] of [[L, fL], [Rw, fR]]) {
        if (!w.contact) {
          w.fz = 0;
          continue;
        }
        const dv = -w.dv; // compressing = positive
        // the shocks are valved like real ones: firm for the slow movements
        // of the body, then they blow off and go much softer for a sharp hit
        // (a rock edge) instead of slamming it straight into the body
        const av = Math.abs(dv), KNEE = 0.35;
        const dvS = av < KNEE ? dv : Math.sign(dv) * (KNEE + (av - KNEE) * 0.3);
        let damper = w.c * (dv > 0 ? 0.75 : 1.35) * dvS;
        // the bump stop (and the tyre squashing), harder the more it squashes.
        // It soaks up a hit and gives back much less than it took (else it
        // is a trampoline and fires the car into the air)
        let bump = 0;
        if (w.pen > 0) {
          // (a urethane stop: it starts soft, a cushion for the first few
          // centimetres, then firms up fast)
          const x = w.pen;
          bump = stopForce(90000 * x + 2.5e6 * x * x + 3e7 * x * x * x, w.penV, 20000, 60000);
        }
        if (C.bypass) {
          // race shocks: bypass tubes keep the middle of the travel soft and
          // stiffen the last part of it, then a hydraulic bump stop catches
          // the landing before the rubber does
          const zB = clamp(1 - w.d / (0.4 * w.bump), 0, 1);
          if (dv > 0) damper *= 1 + 5 * zB * zB;
          const xs = Math.max(0, C.bypass - w.d);
          if (xs > 0) bump += Math.max(0, 160000 * xs + 9000 * dv);
        }
        let F = Math.max(0, fs + damper + bump);
        if (F > 140000) F = 140000;
        w.fz = F; // (along the body's up: what the coil and the bump stop hold)
      }
    }

    // tyre coefficients (for the drivetrain solve)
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
      const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
      let tlx = fx * cs - rx * sn, tly = fy * cs - ry * sn, tlz = fz * cs - rz * sn;
      const dn = tlx * w.nx + tly * w.ny + tlz * w.nz;
      tlx -= w.nx * dn;
      tly -= w.ny * dn;
      tlz -= w.nz * dn;
      const tll = 1 / (Math.hypot(tlx, tly, tlz) || 1);
      tlx *= tll;
      tly *= tll;
      tlz *= tll;
      // sideways = normal x rolling direction (points right)
      const ttx = w.ny * tlz - w.nz * tly, tty = w.nz * tlx - w.nx * tlz, ttz = w.nx * tly - w.ny * tlx;
      w.tl = [tlx, tly, tlz];
      w.tt = [-ttx, -tty, -ttz];
      velAt(w.cx, w.cy, w.cz, V);
      w.vl = V.x * tlx + V.y * tly + V.z * tlz;
      w.vt = -(V.x * ttx + V.y * tty + V.z * ttz);
      const g = w.g;
      // mud and water take grip away; sand and mud drag
      const tf = CarPhysics.tyreFactor(g.kind, this.psi, this._tf || (this._tf = { mu: 1, rr: 1 }));
      let mu = g.mu * tf.mu * (C.grip || 1) * (1 - 0.35 * Math.min(1, w.water)); // (race tyres grip harder)
      w.mu = mu;
      w.rrK = tf.rr;
      // the ground pushes along its normal; the coil takes the part along
      // the body's up and the axle's links take the rest (so a car sat on a
      // slope, or nose down, doesn't push itself along, and a ledge in
      // front of a tyre pushes back until the tyre climbs it)
      w.N = w.fz / Math.max(0.3, w.nx * ux + w.ny * uy + w.nz * uz);
      addF(w.hx, w.hy, w.hz, w.nx * w.N, w.ny * w.N, w.nz * w.N);
      // load sensitivity: a tyre pressed down harder grips more, but not in
      // proportion (twice the load is less than twice the grip), so weight
      // thrown onto the outside tyres in a corner, or the front under
      // brakes, costs grip overall: that is what makes a heavy 4WD push wide
      mu *= clamp(1 - 0.06 * (w.N / w.W - 1), 0.75, 1.12); // (soft off-road tyres: mild)
      w.mu = mu;
      // what it keeps once it slides (less the faster it is sliding)
      const sb = SLIDE[g.kind] ?? 0.84;
      w.kS = sb + (1 - sb) * Math.exp(-(w.slideV || 0) / 2.5);
      const sRef = 0.22 + 0.06 * Math.abs(w.vl);
      w.C = (mu * w.N) / sRef;
      const sLat = Math.max(0.3, 0.15 * Math.abs(w.vl));
      w.Cy = (mu * w.N) / sLat;
    }

    // --- the drivetrain solve: four wheel speeds and four drive torques ------
    // wheel: Iw (om' - om)/dt = tau - brake + R*C*(v - R*om')  (tyre linear)
    // diffs: open = equal torque either side; locked = equal speed.
    // (a part-time 4WD has no centre diff: in 4WD the axles are locked together)
    const lp = LOCK_PARTS[locksOf(C)[this.lock]] || LOCK_PARTS.OPEN;
    const lockC = !!lp[0] || (C.drive === 'part' && awd), lockR = !!lp[1], lockF = !!lp[2];
    const Iw = this.Iw;
    const sat = [false, false, false, false];
    const satT = [0, 0, 0, 0]; // tyre torque on the wheel when saturated
    const brk = [0, 0, 0, 0]; // 0 = brake as a hold (implicit), else constant brake torque
    // the most each brake can hold: the pedal on all four, the handbrake
    // (much harder, it locks them) on the back two
    const tbm = this._tbm || (this._tbm = [0, 0, 0, 0]);
    for (let i = 0; i < 4; i++) {
      let foot = ws[i].Tb * brakeFoot * (burn && i >= 2 ? 0.06 : 1);
      // ABS: the pedal never asks a tyre for more than it can grip, so the
      // wheels keep turning and you can still steer (under walking pace it
      // lets them lock, to hold the car)
      if (C.abs && ws[i].C > 0 && Math.abs(vFwd) > 2) foot = Math.min(foot, ws[i].mu * ws[i].N * R * 0.92);
      tbm[i] = Math.max(foot, i >= 2 ? (C.hbT || 4500) * hb : 0);
    }
    const om1 = [0, 0, 0, 0];
    for (let it = 0; it < 5; it++) {
      const A = this._A, bb = this._b;
      A.fill(0);
      for (let i = 0; i < 4; i++) {
        const w = ws[i];
        const hold = tbm[i] > 1;
        const cb = hold && !brk[i] ? tbm[i] / 0.03 : 0; // brake: holds the wheel, up to its max
        const drag = 0.15 + w.water * 6;
        let diag = Iw / dt + cb + drag, rhs = (Iw * w.om) / dt;
        if (sat[i]) rhs += satT[i];
        else if (w.C > 0) {
          diag += R * R * w.C;
          rhs += R * w.C * w.vl;
        }
        if (brk[i]) rhs -= brk[i];
        A[i * 8 + i] = diag;
        A[i * 8 + 4 + i] = -1;
        bb[i] = rhs;
      }
      // front diff (in 2WD: no drive to the front at all)
      if (!awd) A[4 * 8 + 4] = 1;
      else if (lockF) {
        A[4 * 8 + 0] = 1;
        A[4 * 8 + 1] = -1;
      } else {
        A[4 * 8 + 4] = 1;
        A[4 * 8 + 5] = -1;
      }
      bb[4] = 0;
      // rear diff
      if (lockR) {
        A[5 * 8 + 2] = 1;
        A[5 * 8 + 3] = -1;
      } else {
        A[5 * 8 + 6] = 1;
        A[5 * 8 + 7] = -1;
      }
      bb[5] = 0;
      // centre diff (50:50 open, or locked; in 2WD the other front wheel is free too)
      if (!awd) A[6 * 8 + 5] = 1;
      else if (lockC) {
        A[6 * 8 + 0] = 1;
        A[6 * 8 + 1] = 1;
        A[6 * 8 + 2] = -1;
        A[6 * 8 + 3] = -1;
      } else {
        A[6 * 8 + 4] = 1;
        A[6 * 8 + 5] = 1;
        A[6 * 8 + 6] = -1;
        A[6 * 8 + 7] = -1;
      }
      bb[6] = 0;
      // the engine's torque, shared out (and falling off as the wheels speed up)
      A[7 * 8 + 4] = A[7 * 8 + 5] = A[7 * 8 + 6] = A[7 * 8 + 7] = 1;
      if (awd) A[7 * 8 + 0] = A[7 * 8 + 1] = A[7 * 8 + 2] = A[7 * 8 + 3] = kE / 4;
      else A[7 * 8 + 2] = A[7 * 8 + 3] = kE / 2;
      bb[7] = Twheel + kE * omAvg;
      solve(A, bb, 8);
      let again = false;
      for (let i = 0; i < 4; i++) om1[i] = bb[i];
      // a brake that would need more than it has: slipping at its max
      // (settled first: until then the wheel's speed, and so which way its
      // tyre would slide, is only a guess made with the brake holding it)
      let brakeNew = false;
      for (let i = 0; i < 4; i++) {
        if (tbm[i] > 1 && !brk[i]) {
          const cb = tbm[i] / 0.03;
          if (Math.abs(cb * om1[i]) > tbm[i] * 1.001) {
            brk[i] = Math.sign(om1[i] || ws[i].om) * tbm[i];
            again = brakeNew = true;
          }
        }
      }
      for (let i = 0; i < 4 && !brakeNew; i++) {
        const w = ws[i];
        // a tyre past its grip: it slides, at what it can hold
        if (!sat[i] && w.C > 0) {
          const fl = w.C * (R * om1[i] - w.vl);
          const ft = -w.Cy * w.vt;
          const lim = w.mu * w.N;
          const tot = Math.hypot(fl, ft);
          if (tot > lim) {
            const k = (lim * (w.kS || 0.88)) / tot; // (a sliding tyre holds less than the peak)
            sat[i] = true;
            satT[i] = -R * fl * k;
            again = true;
          }
        }
      }
      if (!again) break;
    }
    // a slipping brake that would carry the wheel past a stop this step
    // holds it there instead (it doesn't drive it backwards)
    for (let i = 0; i < 4; i++) if (brk[i] && om1[i] * brk[i] < 0) om1[i] = 0;

    // --- tyre forces on the body ---------------------------------------------
    for (let i = 0; i < 4; i++) {
      const w = ws[i];
      w.om = om1[i];
      if (!w.contact || !(w.C > 0)) {
        w.slip = 0;
        w.slideV = 0;
        w.sliding = false;
        continue;
      }
      let fl = w.C * (R * w.om - w.vl);
      let ft = -w.Cy * w.vt;
      const lim = w.mu * w.N;
      const tot = Math.hypot(fl, ft);
      if (sat[i]) {
        // sliding (locked by the handbrake, or spinning under power): the
        // grip goes along the way the tyre slides, so a locked or spinning
        // wheel has little left for cornering and the tail comes round
        const flS = -satT[i] / R;
        const ftMax = Math.sqrt(Math.max(0, lim * lim - flS * flS));
        ft = tot > 1e-6 ? Math.max(-ftMax, Math.min(ftMax, (ft * lim * (w.kS || 0.88)) / tot)) : 0;
        fl = flS;
      } else if (tot > lim) {
        const k = lim / tot;
        ft *= k;
        fl *= k;
      }
      // rolling drag (soft sand and mud)
      const rr = w.g.rr * (w.rrK || 1) * w.N * Math.tanh(w.vl / 0.4);
      fl -= rr;
      w.fl = fl;
      w.ft = ft;
      w.slip = Math.abs(R * w.om - w.vl);
      slipSum += w.slip;
      // how fast the tread is sliding over the ground (0 while it grips):
      // for the grip it keeps, the smoke and the squeal
      w.sliding = sat[i];
      w.slideV = sat[i] ? Math.hypot(R * w.om - w.vl, w.vt) : 0;
      const hard = HARD[w.g.kind] || 0;
      if (hard) squeal = Math.max(squeal, hard * clamp((w.slideV - 1.2) / 6, 0, 1));
      // a solid axle passes its tyres' push into the body through its links,
      // near axle height (the roll centre), so apply it there: the body
      // leans a sensible amount in corners instead of falling over
      const ay = 0.5 * R;
      const px = w.cx + w.nx * ay, py = w.cy + w.ny * ay, pz = w.cz + w.nz * ay;
      const [tlx, tly, tlz] = w.tl, [ttx, tty, ttz] = w.tt;
      addF(px, py, pz, tlx * fl + ttx * ft, tly * fl + tty * ft, tlz * fl + ttz * ft);
    }
    for (const w of ws) w.ang += w.om * dt;

    // parked (on the brakes, or stopped on a hill off the gas): a tyre that
    // isn't rolling grips like rubber does, a little give and then it holds,
    // up to what the ground can take (the slip model alone would creep)
    const parked = gas < 0.05 && contacts >= 3 && speed < 0.4 && (brakeIn > 0.05 || uy < 0.995);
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
      const K = 150000, Cd = 12000;
      let sx = -K * ex - Cd * (V.x - w.nx * vn), sy = -K * ey - Cd * (V.y - w.ny * vn), sz = -K * ez - Cd * (V.z - w.nz * vn);
      const lim = w.mu * w.N, mag = Math.hypot(sx, sy, sz);
      if (mag > lim) {
        const k = lim / mag;
        sx *= k;
        sy *= k;
        sz *= k;
        // (it slips: the grip point follows the tyre)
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

    // --- the body and diff housings against the ground -----------------------
    const pts = C.hull;
    const hp = this._hullPen && this._hullPen.length === pts.length ? this._hullPen : (this._hullPen = new Float64Array(pts.length));
    for (let k = 0; k < pts.length; k++) {
      const [bx, by, bz] = pts[k];
      toW(bx, by, bz, P);
      const g = this.ground(P.x, P.z);
      const pen = g.h - P.y;
      if (pen <= 0) {
        hp[k] = 0;
        continue;
      }
      // the rock's face here: it pushes back out along it (a sill or a
      // bumper against the side of a boulder is shoved back, not only up)
      const e = 0.15;
      let nx = -(this.ground(P.x + e, P.z).h - this.ground(P.x - e, P.z).h) / (2 * e);
      let nz = -(this.ground(P.x, P.z + e).h - this.ground(P.x, P.z - e).h) / (2 * e);
      const sl = Math.hypot(nx, nz);
      if (sl > 1.33) {
        nx *= 1.33 / sl; // (no steeper than about 53 degrees: a sharp lip reads
        nz *= 1.33 / sl; // as a slope, not a wall)
      }
      const nl = 1 / Math.hypot(nx, 1, nz);
      nx *= nl;
      nz *= nl;
      const ny = nl;
      const pn = pen * ny; // (how deep, across the face)
      const pv = (pn - hp[k]) / dt;
      hp[k] = pn;
      velAt(P.x, P.y, P.z, V);
      const N = stopForce(180000 * pn, pv, 14000, 40000);
      // scraping: steel on rock and dirt, along the face
      const vn = V.x * nx + V.y * ny + V.z * nz;
      const tx = V.x - nx * vn, ty = V.y - ny * vn, tz = V.z - nz * vn;
      const vt = Math.hypot(tx, ty, tz);
      const fr = vt > 1e-3 ? Math.min(0.55 * N, vt * 6000) / vt : 0;
      addF(P.x, P.y, P.z, nx * N - tx * fr, ny * N - ty * fr, nz * N - tz * fr);
      scrape += N;
    }
    // the diff housings hang under each axle's middle
    for (let ax = 0; ax < 2; ax++) {
      if (ax === 0 ? C.indepF : C.indepR) continue;
      const L = ws[ax * 2], Rw = ws[ax * 2 + 1];
      const x = (L.hx + Rw.hx) / 2 - ux * C.diffDrop, y = (L.hy + Rw.hy) / 2 - uy * C.diffDrop, z = (L.hz + Rw.hz) / 2 - uz * C.diffDrop;
      const g = this.ground(x, z);
      let pen = g.h - y;
      const dp = this._diffPen || (this._diffPen = [0, 0]);
      if (pen <= 0) {
        dp[ax] = 0;
        continue;
      }
      // soft ground gives: a diff ploughs a groove through the crown of a
      // sand or clay track (it costs a little drag) before it bears on it.
      // Rock does not give at all.
      let plough = 0;
      if (!HARD[g.kind] || g.kind === 'clay') {
        plough = Math.min(pen, DIFF_GIVE);
        pen -= plough;
        velAt(x, y, z, V);
        const vp = Math.hypot(V.x, V.z);
        if (vp > 1e-3) {
          const fp = Math.min(22000 * plough, vp * 5000) / vp;
          addF(x, y, z, -V.x * fp, 0, -V.z * fp);
        }
        if (pen <= 0) {
          dp[ax] = 0;
          continue;
        }
      }
      const pv = (pen - dp[ax]) / dt;
      dp[ax] = pen;
      velAt(x, y, z, V);
      const N = stopForce(200000 * pen, pv, 15000, 40000);
      const vh = Math.hypot(V.x, V.z);
      const fr = vh > 1e-3 ? Math.min(0.5 * N, vh * 6000) / vh : 0;
      addF(x, y, z, -V.x * fr, N, -V.z * fr);
      scrape += N;
    }

    // --- water: drag, a little float, a drowning engine ----------------------
    let depth = 0;
    {
      const wl = this.waterAt(this.px, this.pz);
      const g0 = this.ground(this.px, this.pz).h;
      depth = Math.max(0, wl - g0);
      if (wl > this.py - this.cgH - 0.5) {
        // body sample points: buoyancy (it is not sealed: it floats a little,
        // then fills) and drag
        const vol = sp.L * sp.B * 0.9 * 0.12;
        for (const [bx, bz] of [[1.6, -0.7], [1.6, 0.7], [-1.7, -0.7], [-1.7, 0.7]]) {
          toW(bx, -0.35, bz, P);
          const wlh = this.waterAt(P.x, P.z);
          const sub = clamp((wlh - (P.y - 0.4)) / 1.3, 0, 1);
          if (sub <= 0) continue;
          velAt(P.x, P.y, P.z, V);
          const buoy = (RHO_W * G * vol * sub) / 4;
          const kd = 380 * sub;
          addF(P.x, P.y, P.z, -V.x * kd * Math.abs(V.x) * 0.6 - V.x * kd, buoy - V.y * kd * 2, -V.z * kd * Math.abs(V.z) * 0.6 - V.z * kd);
        }
        // the air intake (a snorkel lifts it)
        toW(C.intake[0], C.intake[1] + (C.snorkel ? 1.0 : 0), C.intake[2], P);
        if (!this.drowned && this.waterAt(P.x, P.z) > P.y) this.drowned = true;
      }
    }

    // --- air ------------------------------------------------------------------
    {
      const v2 = this.vx * this.vx + this.vy * this.vy + this.vz * this.vz;
      const v = Math.sqrt(v2);
      if (v > 0.1) {
        const k = 0.5 * 1.2 * C.Cd * C.A * v;
        Fx -= k * this.vx;
        Fy -= k * this.vy;
        Fz -= k * this.vz;
      }
    }

    if (contacts === 0 && this.fun.lowGrav) Fy += m * G * this.fun.lowGrav; // moon jumps

    // --- a trailer on the tow ball: its weight up and down hills, its rolling
    // drag, a bit of tongue weight and (smoothed, so it can't feed back on
    // itself) its inertia. tow = { m, x, y (the ball, body frame), tfx, tfz
    // (the trailer's heading), slope (its nose-up sine), rr }
    const tw = this.tow;
    if (tw && tw.m > 0) {
      const hb = toW(tw.x, tw.y, 0, this._hb || (this._hb = { x: 0, y: 0, z: 0 }));
      velAt(hb.x, hb.y, hb.z, V);
      const vT = V.x * tw.tfx + V.z * tw.tfz;
      const aT = tw.vWas === undefined ? 0 : (vT - tw.vWas) / dt;
      tw.vWas = vT;
      tw.aF = (tw.aF || 0) + (clamp(aT, -15, 15) - (tw.aF || 0)) * Math.min(1, dt * 3);
      const Mi = Math.min(tw.m, 0.7 * m);
      const pull = -tw.m * G * (tw.slope || 0) - tw.m * G * (tw.rr ?? 0.02) * Math.tanh(vT / 0.4) - Mi * tw.aF;
      addF(hb.x, hb.y, hb.z, tw.tfx * pull, -tw.m * G * 0.07, tw.tfz * pull);
    }

    // --- integrate --------------------------------------------------------------
    const ax_ = Fx / m, ay_ = Fy / m, az_ = Fz / m;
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
    // a touch of angular damping (bushes, the axles' own inertia)
    const ad = Math.exp(-dt * 0.4);
    this.wx *= ad;
    this.wy *= ad;
    this.wz *= ad;
    const wl = Math.hypot(this.wx, this.wy, this.wz);
    if (wl > 12) {
      const k = 12 / wl;
      this.wx *= k;
      this.wy *= k;
      this.wz *= k;
    }
    const hx = 0.5 * dt;
    const dqx = (this.wx * qw + this.wy * qz - this.wz * qy) * hx;
    const dqy = (this.wy * qw + this.wz * qx - this.wx * qz) * hx;
    const dqz = (this.wz * qw + this.wx * qy - this.wy * qx) * hx;
    const dqw = -(this.wx * qx + this.wy * qy + this.wz * qz) * hx;
    const nqx = qx + dqx, nqy = qy + dqy, nqz = qz + dqz, nqw = qw + dqw;
    const ql = 1 / Math.hypot(nqx, nqy, nqz, nqw);
    this.qx = nqx * ql;
    this.qy = nqy * ql;
    this.qz = nqz * ql;
    this.qw = nqw * ql;

    // --- telemetry --------------------------------------------------------------
    const air = contacts === 0;
    T.speed = speed;
    T.u = vFwd;
    T.v = this.vx * -fhz + this.vz * fhx;
    T.slip = speed > 1.5 ? Math.atan2(T.v, Math.abs(vFwd)) : 0;
    T.pitch = Math.asin(clamp(fy, -1, 1));
    T.roll = -Math.asin(clamp(ry, -1, 1));
    T.yawRate = this.wx * ux + this.wy * uy + this.wz * uz;
    T.airborne = air;
    T.airTime = air ? T.airTime + dt : 0;
    T.ground = contacts / 4;
    T.wet = wetWheels / 4;
    // (on the same scale as a ski's: 0.11 at idle, 1 at the redline, so the
    // engine sound and the gauge read it the same way)
    T.rpmN = clamp(0.11 + (0.89 * (this.rpmShown - C.idle)) / (C.redline - C.idle), 0.05, 1.05);
    T.brakeLight = brakeFoot > 0.05 ? 1 : 0;
    T.handbrake = hb;
    T.awd = awd;
    T.manual = this.manual;
    T.boostLeft = this.boostLeft;
    T.boosting = this.boosting;
    T.boost = this.boosting ? 1 : 0;
    T.rpm = this.rpmShown;
    T.power = this.drowned ? 0 : clamp(gas, 0, 1);
    T.thrustN = T.power;
    T.steerAngle = dl;
    T.reverse = reverse ? 1 : 0;
    T.gear = this.gear;
    T.low = this.low;
    T.lock = this.lock;
    T.lockName = locksOf(C)[this.lock] || 'OPEN';
    T.wheels = ws;
    T.scrape = scrape;
    T.depth = depth;
    T.drowned = this.drowned;
    T.wheelSlip = slipSum / 4;
    T.squeal = squeal; // a tyre sliding on bitumen or rock (0..1)
    T.burnout = this.burning ? 1 : 0;
    T.surface = ws[2].surf;
    T.fx = fx; T.fy = fy; T.fz = fz; T.ux = ux; T.uy = uy; T.uz = uz; T.rx = rx; T.ry = ry; T.rz = rz;
    // the exhaust (under the back, left side) stands in for the jet's nozzle
    toW(-sp.L * 0.48, -0.45, -0.55, P);
    T.nozzle.x = P.x; T.nozzle.y = P.y; T.nozzle.z = P.z;
    T.nozzleVel.x = this.vx; T.nozzleVel.y = this.vy; T.nozzleVel.z = this.vz;
    T.gLong = (ax_ * fhx + az_ * fhz) / G;
    T.gLat = (ax_ * -fhz + az_ * fhx) / G;
    const imp = Math.max(0, -this.vy) * (scrape > 30000 ? 1 : 0);
    if (imp > T.impact) T.impact = imp;
  }
}
