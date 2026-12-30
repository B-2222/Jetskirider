// Everything wet that the ski throws around: the jet stream and rooster tail,
// bow spray, the wall of water in a powerslide, landing splashes, brake braking
// spray, and the foam wake left on the surface.

import * as THREE from 'three';
import { clamp, smoothstep } from './util.js';
import { NOZZLE_SWING } from './jetski.js';

const _pv = new THREE.Vector3();

const rnd = Math.random;
const rs = () => rnd() * 2 - 1;

// The way the jet's water leaves (unit x, y, z and speed s, relative to the
// nozzle): along the stream, but always back at least as fast as the ski is
// going (so the water stays behind it, as it does on a jet boat) and up off
// the water at a few metres a second at least.
export function streamVel(dx, dy, dz, sp, speed, flow, o) {
  const hl = Math.hypot(dx, dz) || 1;
  const hs = Math.max(sp * hl, speed * 0.9 + 3);
  const us = Math.max(sp * dy, 3 + 4 * flow);
  const s = Math.hypot(hs, us) || 1;
  o.x = ((dx / hl) * hs) / s;
  o.z = ((dz / hl) * hs) / s;
  o.y = us / s;
  o.s = s;
  return o;
}

// A stand-up's jet: it leaves under the water and stays there, so there is
// no rooster tail, only white water boiling up behind the stern. It is thrown
// back about as fast as the craft goes (so it stays where it came up) and
// kicked out to the side with the nozzle in a turn. k (0..1): how hard the
// pump is working; dx, dz: the way the nozzle points (unit, flat).
export function boilParticles(S, dt, acc, x, y, z, vx, vz, dx, dz, speed, k, scale, tint) {
  if (k < 0.02) return 0;
  acc.b = (acc.b || 0) + (220 + 1500 * k) * scale * dt;
  let n = acc.b | 0;
  acc.b -= n;
  if (n > 120) n = 120;
  S.setTint(tint);
  const rx = -dz, rz = dx;
  const fast = Math.min(1, speed / 20);
  for (let i = 0; i < n; i++) {
    const back = speed * 0.93 + 0.6 + 1.8 * rnd();
    const side = rs() * (0.25 + 0.9 * rnd()) * (0.5 + 0.5 * k);
    const ex = vx + dx * back + rx * side, ez = vz + dz * back + rz * side;
    const t = rnd() * dt;
    // (only just up off the surface, and soon back in, leaving foam)
    S.emit(x + ex * t + rs() * 0.15, y + rnd() * 0.06, z + ez * t + rs() * 0.15, ex, (0.5 + rnd()) * (0.6 + 0.4 * k), ez,
      0.7 + rnd() * 0.6, 0.2 + rnd() * 0.1, (0.6 + rnd() * 0.7) * (0.8 + 0.4 * fast), 0.35, 0.5, 0.9, 0.3);
  }
  S.setTint(null);
  return n;
}

// A ski's rooster tail, made the way a jet boat's is (updateBoat): the jet
// leaves about as fast backwards as the ski goes forwards, so in the world
// the water is thrown straight up where it left and hangs there while the ski
// rides away from it: one smooth white plume that rises, spreads and falls
// back as a curtain, in big soft drops slow to fade, with a veil of mist
// hanging off the top. R (0..1): how big, from the speed and the gas
// (tailSize); k (0..1): how much water the jet is throwing at all, so slow it
// is still a small kick of water off the stern. It stands about half as tall
// as a boat's. dx, dz: the way the nozzle points (unit, flat, so it swings
// with the bars); speed: the ski's; tall: a trim kit throws it higher.
// jet: the jet itself as it leaves the nozzle (unit x, y, z and speed s, from
// streamVel), and vy the nozzle's own up and down speed: trimmed up, with
// the bow up or coming off a bump the jet throws the water higher, and the
// plume goes as high as the jet sends it.
export function tailSize(flow, speed, trimN) {
  return clamp(flow * smoothstep(6, 26, speed) * (0.8 + 0.2 * trimN), 0, 1);
}
export function tailParticles(S, dt, acc, x, y, z, vx, vy, vz, dx, dz, speed, R, tall, scale, tint, k = 0, jet = null) {
  const W = Math.max(R, 0.15 * k);
  if (W < 0.03) return 0;
  // how fast the top of it leaves: the tail's own throw, or the jet's where
  // that is higher (lift: how much higher, so a taller plume is as thick:
  // more water, and bigger drops rather than ever more of them)
  const base = (4.5 + 12.5 * W) * tall;
  const U = Math.max(base, jet ? vy + jet.y * jet.s : 0);
  const lift = clamp(U / base - 1, 0, 1);
  // (thinned spray, on a phone or far away: fewer drops again, each bigger)
  const few = 0.55 + 0.45 * clamp(scale, 0, 1);
  acc.t = (acc.t || 0) + (360 + 3800 * W) * (1 + 0.45 * lift) * scale * few * dt;
  let n = acc.t | 0;
  acc.t -= n;
  if (n > 340) n = 340;
  S.setTint(tint);
  const rx = -dz, rz = dx;
  const big = ((0.7 + 0.5 * W) * (1 + 0.4 * lift)) / Math.sqrt(few);
  const life = (0.6 + 0.4 * W) * (1 + 0.25 * lift);
  for (let i = 0; i < n; i++) {
    const core = rnd() < 0.6;
    // (all of it thrown up, some higher and some lower, so it fills in as
    // one curtain under the top; the fringe a little lower and looser)
    const up = U * (0.55 + 0.45 * rnd()) * (core ? 1 : 0.86);
    const back = speed * 0.93 + 1 + 3 * rnd();
    // (round: it spreads sideways as it rises, more the higher it goes)
    const side = rs() * (0.35 + (core ? 1.3 : 3.4) * W * rnd()) * (1 + 0.7 * lift);
    const ex = vx + dx * back + rx * side, ez = vz + dz * back + rz * side;
    const t = rnd() * dt;
    // (big and slow to fade, so the plume reads as one white curtain)
    S.emit(x + ex * t + rs() * 0.12, y + rnd() * 0.2, z + ez * t + rs() * 0.12, ex, up, ez,
      (core ? 3.0 + rnd() * 1.3 : 3.5 + rnd() * 1.5) * life,
      core ? 0.28 + rnd() * 0.18 : 0.45 + rnd() * 0.35, (core ? 1.4 + rnd() * 1.2 : 2.4 + rnd() * 1.6) * big,
      1, core ? 0.06 : 0.18, core ? 1 : 0.84, 0.25);
  }
  S.setTint(null);
  // a veil of mist hanging off the top, left behind with the water
  acc.m = (acc.m || 0) + (50 + 600 * W) * (1 + 0.5 * lift) * scale * dt;
  let m = acc.m | 0;
  acc.m -= m;
  if (m > 30) m = 30;
  for (let i = 0; i < m; i++) {
    const carry = 0.06 + rnd() * 0.08;
    const sw = rs() * 2.6;
    S.emit(x + rs() * 0.3, y + 0.3, z + rs() * 0.3, vx * carry + rx * sw, U * (0.45 + 0.42 * rnd()), vz * carry + rz * sw,
      (3.2 + rnd() * 2.2) * (0.7 + 0.4 * W), 0.55, (3.0 + rnd() * 2.6) * (0.8 + 0.3 * W), 0.3, 0.9, 0.26, 0.03);
  }
  return n;
}

// How fast a drop has to leave the water to climb h metres against the air
// (k: how hard the air slows it, the spray's own drag; g: how hard it falls).
function launchSpeed(h, k, g = 9.81) {
  let lo = 0, hi = 3 * k * h + 4 * Math.sqrt(2 * g * h) + 1;
  for (let i = 0; i < 14; i++) {
    const u = (lo + hi) / 2;
    if (u / k - (g / (k * k)) * Math.log(1 + (u * k) / g) < h) lo = u;
    else hi = u;
  }
  return (lo + hi) / 2;
}

// Tinny bashing: the water a light tin boat throws while it stands on its
// stern. Worked out from how the hull sits, so your own boat and everyone
// else's look the same. o: px, py, pz, fx, fy, fz (the bow), uy, fhx, fhz
// (heading), vx, vz, L, B, wy (water level), power; st keeps the little it has
// to remember; dn thins it out on slower machines and far away.
export function bashSpray(S, F, st, dt, dn, o) {
  const th = Math.atan2(o.fy, o.uy);
  const was = st.th ?? th;
  st.th = th;
  const rate = dt > 0 ? (th - was) / dt : 0;
  st.dug = Math.max(0, (st.dug || 0) - dt);
  const spd = Math.hypot(o.vx, o.vz);
  const rx = -o.fhz, rz = o.fhx;
  const up = smoothstep(0.3, 0.85, th) * (o.uy > -0.2 ? 1 : 0);
  if (th > 0.3) st.top = Math.max(st.top || 0, th);
  // where the hull goes into the water: up its length from the transom
  const along = clamp((o.wy - o.py) / Math.max(o.fy, 0.15), -0.55 * o.L, 0.4 * o.L);
  const cx = o.px + o.fx * along, cz = o.pz + o.fz * along;
  const hb = o.B * 0.5;
  let out = 0;

  // the stern digs in: a wall of water goes up behind it
  // (timed over the rise, not frame to frame: other players' boats arrive a
  // few times a second and move unevenly in between)
  st.rise = th < 0.08 ? 0 : (st.rise ?? 9) + dt;
  if (th > 0.26 && was <= 0.26 && st.rise < 0.45 && spd > 3.5 && st.dug <= 0) {
    st.dug = 0.7;
    st.digT = 0.24;
    st.digK = clamp(0.5 + (0.18 / Math.max(st.rise, 0.05)) * 0.2 + spd * 0.02, 0.5, 1.25);
  }
  if (st.digT > 0) {
    st.digT -= dt;
    const k = st.digK;
    st.a0 = (st.a0 || 0) + 2300 * k * dn * dt;
    let n = st.a0 | 0;
    st.a0 -= n;
    if (n > 160) n = 160;
    for (let i = 0; i < n; i++) {
      const side = rs();
      const core = rnd() < 0.62;
      const v = (5 + 8.5 * rnd()) * k;
      const back = spd * (0.45 + 0.35 * rnd()) + 1.5 * rnd();
      const bk = 0.8 + rnd() * 0.9;
      S.emit(cx - o.fhx * bk + rx * side * hb, o.wy + 0.05, cz - o.fhz * bk + rz * side * hb,
        o.vx - o.fhx * back + rx * side * (1.2 + 3.4 * rnd()), v * (core ? 1 : 0.7), o.vz - o.fhz * back + rz * side * (1.2 + 3.4 * rnd()),
        1.1 + rnd() * 1.0, core ? 0.13 + rnd() * 0.1 : 0.26 + rnd() * 0.2, core ? 0.5 + rnd() * 0.6 : 1.0 + rnd() * 0.9,
        1, core ? 0.18 : 0.5, core ? 0.95 : 0.55, 0.22);
    }
    F.stamp(cx - o.fhx * 0.8, cz - o.fhz * 0.8, 1.5, dt * 7 * k, dt * 6 * k);
    out = 1;
  }

  // running along on it: sheets peeling off both sides of the hull, and the
  // motor boiling up a mound right behind
  if (up > 0.02 && spd > 1.5) {
    const run = smoothstep(1.5, 9, spd);
    st.a1 = (st.a1 || 0) + 950 * up * run * dn * dt;
    let n = st.a1 | 0;
    st.a1 -= n;
    if (n > 60) n = 60;
    for (let i = 0; i < n; i++) {
      const s = rnd() < 0.5 ? -1 : 1;
      const w = 0.35 + rnd() * 0.65;
      const sv = (2.2 + spd * (0.16 + 0.3 * rnd())) * w;
      const big = rnd() < 0.16;
      S.emit(cx + rx * s * hb * w, o.wy + 0.04, cz + rz * s * hb * w,
        o.vx * (0.62 + 0.36 * rnd()) + rx * s * sv, 1.4 + spd * (0.1 + 0.2 * rnd()), o.vz * (0.62 + 0.36 * rnd()) + rz * s * sv,
        0.7 + rnd() * 0.8, big ? 0.15 : 0.06 + rnd() * 0.05, big ? 0.7 + rnd() * 0.5 : 0.24 + rnd() * 0.3, 1, big ? 1 : 0.4, big ? 0.2 : 0.9, 0.12);
    }
    st.a2 = (st.a2 || 0) + (260 + 1250 * o.power) * up * dn * dt;
    n = st.a2 | 0;
    st.a2 -= n;
    if (n > 70) n = 70;
    for (let i = 0; i < n; i++) {
      const core = rnd() < 0.6;
      const b = 0.9 + rnd() * 1.3;
      const back = 1.5 + spd * (0.4 + 0.45 * rnd());
      S.emit(cx - o.fhx * b + rx * rs() * 0.45, o.wy + 0.04, cz - o.fhz * b + rz * rs() * 0.45,
        o.vx - o.fhx * back + rx * rs() * 1.6, (2.2 + 4.6 * rnd()) * (0.45 + 0.55 * o.power) * (core ? 1 : 0.7), o.vz - o.fhz * back + rz * rs() * 1.6,
        0.8 + rnd() * 0.8, core ? 0.13 + rnd() * 0.08 : 0.24 + rnd() * 0.18, core ? 0.45 + rnd() * 0.5 : 0.8 + rnd() * 0.8, 1, core ? 0.2 : 0.5, core ? 0.92 : 0.55, 0.2);
    }
    F.stamp(cx - o.fhx * 0.5, cz - o.fhz * 0.5, 0.85, up * dt * 6, up * dt * 6);
    out = Math.max(out, up * run * 0.7);
  }

  // skidding round flat: the side of the hull shoves up a wall of water
  const lat = o.vx * rx + o.vz * rz;
  const skid = smoothstep(2.2, 7.5, Math.abs(lat)) * (1 - smoothstep(0.3, 0.6, Math.abs(th))) * smoothstep(0.75, 0.3, o.py - o.wy);
  if (skid > 0.02) {
    const s = lat > 0 ? 1 : -1, a = Math.abs(lat);
    st.a3 = (st.a3 || 0) + 1700 * skid * dn * dt;
    let n = st.a3 | 0;
    st.a3 -= n;
    if (n > 110) n = 110;
    for (let i = 0; i < n; i++) {
      const lx = (rnd() * 0.95 - 0.55) * o.L; // (heaviest off the stern quarter)
      const aft = clamp(0.5 - lx / o.L, 0, 1);
      const core = rnd() < 0.7;
      const v = a * (0.7 + 0.5 * rnd());
      S.emit(o.px + o.fhx * lx + rx * s * hb, o.wy + 0.05, o.pz + o.fhz * lx + rz * s * hb,
        o.vx * 0.45 + rx * s * v * 0.75, (1.6 + a * (0.35 + 0.55 * rnd())) * (0.55 + 0.6 * aft) * (core ? 1 : 0.8), o.vz * 0.45 + rz * s * v * 0.75,
        0.9 + rnd() * 0.9, core ? 0.12 + rnd() * 0.1 : 0.24 + rnd() * 0.18, core ? 0.45 + rnd() * 0.55 : 0.9 + rnd() * 0.8, 1, core ? 0.2 : 0.5, core ? 0.94 : 0.55, 0.2);
    }
    for (let i = 0; i < 2; i++) F.stamp(o.px + o.fhx * rs() * o.L * 0.45 + rx * s * hb, o.pz + o.fhz * rs() * o.L * 0.45 + rz * s * hb, 0.7, skid * dt * 5, skid * dt * 5);
    out = Math.max(out, skid * 0.8);
  }

  // and down it comes: flat on its belly, water out from under both sides and
  // ahead of the bow
  if (th < 0.13 && was >= 0.13 && st.top > 0.5) {
    const k = clamp((st.top - 0.35) / 0.75, 0.25, 1.15) * clamp(0.55 - rate * 0.12, 0.6, 1.2);
    st.slam = k;
    st.top = 0;
    const n = Math.min(520, 430 * k * dn) | 0;
    for (let i = 0; i < n; i++) {
      const s = rnd() < 0.5 ? -1 : 1;
      const a = rnd();
      const lx = (a * 0.9 - 0.38) * o.L; // (most of it from the front half)
      const fore = clamp(lx / (o.L * 0.5), 0, 1);
      const wd = hb * (1 - 0.7 * fore * fore);
      const v = (3 + 7 * rnd()) * k;
      const big = rnd() < 0.2;
      S.emit(o.px + o.fhx * lx + rx * s * wd, o.wy + 0.06, o.pz + o.fhz * lx + rz * s * wd,
        o.vx * (0.7 + 0.3 * rnd()) + rx * s * v + o.fhx * fore * v * 0.7, (1.2 + 4.2 * rnd() * (0.5 + 0.5 * fore)) * k, o.vz * (0.7 + 0.3 * rnd()) + rz * s * v + o.fhz * fore * v * 0.7,
        0.9 + rnd() * 0.9, big ? 0.2 : 0.08 + rnd() * 0.07, big ? 0.9 + rnd() * 0.7 : 0.32 + rnd() * 0.42, 1, big ? 0.9 : 0.35, big ? 0.26 : 0.92, 0.16);
    }
    for (let i = 0; i < 9; i++) F.stamp(o.px + o.fhx * (i / 8 - 0.4) * o.L + rx * rs() * hb * 1.4, o.pz + o.fhz * (i / 8 - 0.4) * o.L + rz * rs() * hb * 1.4, 1.0 + rnd() * 0.6, 0.5 + 0.5 * k, 0.6);
    out = 1;
  } else if (th < 0.05) st.top = 0;
  return out;
}

export class SkiEffects {
  constructor(spray, foam, world) {
    this.spray = spray;
    this.foam = foam;
    this.world = world;
    this.acc = { jet: 0, mist: 0, brake: 0 };
    this.sideAcc = new Float32Array(16);
    this.prevPower = 0;
    this.burstCool = 0;
    this.density = 1;
    this.sprayLevel = 0; // 0..1, for audio
    // the jet itself and the pump wash: set by the game (JetStream)
    this.jet = null;
    this.wash = null;
    this.mega = 1; // admin extra: mega spray
    this.pAcc = {}; // the jet's rooster tail (see tailParticles)
    this.wAcc = {}; // and the pump wash's
    this.jetOut = 0; // how much jet is out in the air, and how much wash (shared online)
    this.washAmt = 0;
  }

  update(dt, phys, time) {
    if (phys.spec.boat) {
      this.updateBoat(dt, phys, time);
      if (phys.spec.bash) {
        const T = phys.tele, o = this._bo || (this._bo = {});
        o.px = phys.px; o.py = phys.py; o.pz = phys.pz;
        o.fx = T.fx; o.fy = T.fy; o.fz = T.fz; o.uy = T.uy;
        o.fhx = phys.fhx; o.fhz = phys.fhz;
        o.vx = phys.vx; o.vz = phys.vz;
        o.L = phys.spec.L; o.B = phys.spec.B;
        o.wy = this.world.waterHeight(phys.px, phys.pz, phys.time);
        o.power = T.power * T.pumpLoad;
        this.bashOut = bashSpray(this.spray, this.foam, this.bashSt || (this.bashSt = {}), dt, this.density, o);
      }
      // (a jet boat also gets the jet ski's stream: the smooth curtain at the
      // core of its rooster tail, with the thrown fan around it)
      if (phys.spec.drive !== 'jet') return this.updateHull(dt, phys, time);
    }
    const T = phys.tele;
    const S = this.spray;
    const F = this.foam;
    const dn = this.density;
    const fhx = phys.fhx, fhz = phys.fhz;
    const rhx = -fhz, rhz = fhx;
    let level = 0;

    // ------------------------------------------------------------------ jet
    // water still in the pump keeps the jet going for a moment after the
    // intake leaves the water (a hop at speed doesn't cut it dead)
    this.held = Math.max(T.pumpLoad, (this.held || 0) * Math.exp(-dt / 0.3));
    // a boat's prop running right at the surface (trimmed or tilted up) throws
    // water whether or not it is driving the boat: the standing-start blast
    const atSurface = phys.spec.boat ? clamp(1 - Math.abs(T.nozzleDepth + 0.08) / 0.42, 0, 1) : 0;
    const flow = clamp(T.power * Math.max(this.held, atSurface), 0, 1);
    const e = T.exposure;
    const d = Math.max(T.nozzleDepth, 0);
    // the jet leaves along the nozzle as it is drawn (swinging further than
    // the physics steering angle, so steering shows in the stream)
    const jd0 = T.jetDir;
    const sw = Math.sin((T.steerAngle || 0) * (NOZZLE_SWING - 1));
    const jdx = jd0.x + T.rx * sw, jdz = jd0.z + T.rz * sw;
    const jdl = Math.hypot(jdx, jd0.y, jdz) || 1;
    const jd = (this._jd || (this._jd = { x: 0, y: 0, z: 0 }));
    jd.x = jdx / jdl;
    jd.y = jd0.y / jdl;
    jd.z = jdz / jdl;
    let out = e + (1 - e) * Math.exp(-d / 0.15) * clamp(0.4 + jd.y * 3.2, 0.3, 1.4);
    out = clamp(out, 0, 1);
    const reversing = T.reverse > 0.05;
    // a stand-up's jet stays in the water: no rooster tail (boilParticles)
    const standup = !!phys.spec.standup;
    this.burstCool -= dt;
    this.rooster = 0;
    if (this.tailNet) this.tailNet.on = false;

    if (flow > 0.015 && !reversing) {
      // TRIM-X: a kit throws a taller, heavier rooster tail when trimmed up
      const rx = phys.spec.rooster || 1;
      const vjet = T.jetSpeed * (0.5 + 0.5 * out) * (1 + (rx - 1) * 0.22 * clamp(T.trimAngle / (phys.spec.trimUp || 1), 0, 1));
      const nv = T.nozzleVel;
      const nx = T.nozzle.x, nz = T.nozzle.z;
      const ny = Math.max(T.nozzle.y, T.waterAtNozzle + 0.02);
      // how far the jet is aimed at the sky (trim up and bow up): the rooster
      const trimK = clamp(jd.y * 3, 0, 1);
      // how far up this ski is trimmed in its own range (most skis trim far
      // less than the starter ski, but trimmed right up they still throw a tall tail)
      const trimN = clamp(T.trimAngle / (phys.spec.trimUp || 1), 0, 1);
      const trimLift = Math.max(0, trimN - trimK) * 0.5 + (rx - 1) * 0.4 * trimN;
      const rate = 5600 * Math.pow(flow, 0.75) * (0.06 + 0.94 * out) * dn * (1 + trimK * 0.9) * (1 + e * 0.6) * (1 + (rx - 1) * trimN);
      const boost = 1 + trimK * 1.15;
      // The jet as one connected stream of water: a rope at the nozzle that
      // spreads into spray and mist as it flies. Held together longer when it
      // comes out clean in the air with the trim up.
      if (this.jet && standup) {
        // (a stand-up throws none of it into the air)
        this.jet.last = null;
        this.jetOut = 0;
      } else if (this.jet) {
        // trimmed up the jet climbs, and leaving right at the waterline it
        // kicks up off the surface: that is what throws the rooster tail high
        const kick = (1 - e) * Math.exp(-d / 0.12) * (0.08 + 0.2 * trimK);
        const ly = jd.y * (1 + trimK * 1.25) + kick + trimLift * (1 - e * 0.5);
        const ll = Math.hypot(jd.x, ly, jd.z) || 1;
        const mg = this.mega;
        let fdx = jd.x / ll, fdy = ly / ll, fdz = jd.z / ll, fsp = vjet * (1 + 0.2 * (mg - 1));
        let fam = Math.min(1, flow * out * mg * (1 + (rx - 1) * 0.5 * trimN));
        let fsw = (0.8 + 0.5 * (1 - e) - trimK * 0.15 + Math.min(T.speed, 30) / 80) * Math.sqrt(mg) * (1 + (rx - 1) * 0.3 * trimN);
        if (phys.spec.boat) {
          // A jet boat flat out is going faster than its own jet: water
          // leaving at jet speed would still be carried forward, over the
          // boat. Its stream leaves at least as fast back as the boat goes
          // forward (as the fan of spray round it does), so in the world it
          // goes straight up where it left and hangs behind as one rooster
          // tail with the spray, rising as high as the spray does.
          const R = this.boatR || 0;
          const hl = Math.hypot(fdx, fdz) || 1;
          const hs = Math.max(fsp * hl, T.speed * 0.93 + 2);
          const us = Math.max(fsp * fdy, (5 + 16 * R) * ((phys.spec.rooster || 3) / 3.2));
          const sp2 = Math.hypot(hs, us);
          fdx = ((fdx / hl) * hs) / sp2;
          fdz = ((fdz / hl) * hs) / sp2;
          fdy = us / sp2;
          fsp = sp2;
          // (and a big body of water, not a thin rope)
          fam = Math.max(fam, Math.min(1, R * 1.2));
          fsw *= 1.5 + R;
        }
        // one stream per engine (boats with two or three drives)
        const jets = this.jets || [this.jet];
        const offs = this.jetOffsets || [0];
        for (let k = 0; k < jets.length; k++) {
          const o = offs[k] || 0;
          jets[k].feed(dt, nx + rhx * o, ny, nz + rhz * o, nv.x, nv.y, nv.z, fdx, fdy, fdz, fsp, fam, fsw);
        }
        this.jetOut = flow * out;
        // What you see of the jet: its rooster tail, the way a jet boat's
        // is (the streams above are not drawn; they are what sprays other
        // riders and leaves the foam). A jet boat's is its fan, from updateBoat.
        if (!phys.spec.boat) {
          // (at speed the nozzle is always throwing water, however it sits)
          const outV = Math.max(out, 0.6 * smoothstep(3, 10, T.speed));
          // (and always thrown back and up out of the water: a jet that left
          // slower than the ski goes would fall straight back in under it)
          const v = streamVel(fdx, fdy, fdz, fsp, T.speed, flow, this._sv || (this._sv = {}));
          // (how fast the jet fans out: looser when it leaves under the water)
          v.a = (0.075 + 0.1 * (1 - e) + 0.03 * flow + trimK * 0.06 * (1 - e * 0.5)) * 1.3 * Math.sqrt(mg);
          const R = tailSize(flow * (0.55 + 0.45 * outV), T.speed, trimN);
          const jh = Math.hypot(jd.x, jd.z) || 1;
          const tall = (1 + (rx - 1) * 0.3 * trimN) * (1 + 0.15 * smoothstep(25, 60, T.speed));
          const sc = mg * (1 + (rx - 1) * trimN * 0.5);
          const k = Math.min(1, flow * outV);
          tailParticles(S, dt, this.pAcc, nx, ny, nz, nv.x, nv.y, nv.z, jd.x / jh, jd.z / jh, T.speed, R, tall, dn * sc, this.jet.tint, k, v);
          // (all of it, so everyone else's game draws the very same tail:
          // multiplayer.js sends it)
          const N = this.tailNet || (this.tailNet = {});
          Object.assign(N, { on: true, t: performance.now(), x: v.x, y: v.y, z: v.z, s: v.s, a: v.a, R, k, tall, sc, mist: rate * (0.035 + e * 0.04) / Math.max(dn, 0.05), vjet, boost });
        }
      }
      // (no second, lower stream of mist and wash under the rooster tail: it
      // trailed straight behind and did not swing with the nozzle; the tail
      // has its own veil of mist)
      // hitting the gas with the nozzle clear of the water: the pump coughs
      // out everything it has in one fat burst (not a stand-up: its jet
      // stays in the water)
      const rising = T.power - this.prevPower;
      const sp_jet = phys.spec.jet;
      if (!standup && e > 0.45 && rising > 0.012 && this.burstCool <= 0 && T.pumpLoad > 0.4) {
        this.burstCool = 0.55;
        const nb = (520 * dn) | 0;
        for (let i = 0; i < nb; i++) {
          const sp = 0.04 + rnd() * rnd() * 0.3;
          const sv = sp_jet * (0.45 + rnd() * 0.75) + 6;
          const dx = jd.x + rs() * sp, dy = jd.y + rs() * sp * 0.7 + 0.12, dz = jd.z + rs() * sp;
          S.emit(nx, ny, nz, nv.x + dx * sv, nv.y + dy * sv, nv.z + dz * sv, 1.0 + rnd() * 1.4, 0.07 + rnd() * 0.07, 0.3 + rnd() * 0.45, 1, 0.45, 0.9, 0.15);
        }
      }
      level += flow * out;
      this.rooster = standup ? 0 : flow * out * clamp(jd.y * 3.2, 0, 1);

      // A stand-up's jet in the water: white water boiling up behind it,
      // kicked out to the side with the nozzle in a turn
      if (standup) {
        const jh = Math.hypot(jd.x, jd.z) || 1;
        boilParticles(S, dt, this.wAcc, nx, T.waterAtNozzle + 0.04, nz, nv.x, nv.z, jd.x / jh, jd.z / jh, T.speed, flow, dn * this.mega, this.jet ? this.jet.tint : null);
      }

      // Pump wash: with the nozzle under the surface the jet boils up behind
      // the stern, bigger the harder the pump is working and the closer to
      // the surface it is (not drawn: it leaves foam and wets other riders).
      if (this.wash) {
        const nd = T.nozzleDepth;
        const shallow = nd >= 0 ? Math.exp(-nd / 0.3) : 1 - smoothstep(0, 0.4, -nd);
        const hx = jd.x, hz = jd.z;
        const hl = Math.hypot(hx, hz) || 1;
        const up = (1.0 + 4.2 * flow) * (0.4 + 0.6 * Math.min(1, T.speed / 12));
        const wv = vjet * 0.42;
        const wl = Math.hypot(wv, up) || 1;
        this.washAmt = Math.min(1, flow * shallow * clamp(flow * 1.6, 0, 1) * 0.85 * this.mega);
        this.wash.feed(dt, nx - (hx / hl) * 0.25, T.waterAtNozzle + 0.04, nz - (hz / hl) * 0.25, nv.x * 0.55, 0, nv.z * 0.55,
          ((hx / hl) * wv) / wl, up / wl, ((hz / hl) * wv) / wl, wl, this.washAmt, 1);
      }
      // prop wash on the surface right behind the pump
      if (T.wet > 0.05 || d > 0) {
        const wx = nx - fhx * 0.5, wz = nz - fhz * 0.5;
        const mv2 = clamp(1.6 - T.speed / 22, 0.55, 1.6); // slow = water piles up, fast = stretched thin
        F.stamp(wx, wz, 0.4 + 0.25 * flow, (0.25 + flow * 1.3) * dt * 2.6 * mv2, (0.3 + flow) * dt * 4);
        F.stamp(wx - fhx * 0.9 + rs() * 0.3, wz - fhz * 0.9 + rs() * 0.3, 0.45 + 0.3 * flow, flow * dt * 1.6 * mv2, flow * dt * 5);
      }
    }
    if (!(flow > 0.015 && !reversing)) {
      // pump idle: no water to follow (and no bridge to wherever it starts next)
      for (const j of this.jets || [this.jet]) if (j) j.last = null;
      if (this.wash) this.wash.last = null;
      this.jetOut = this.washAmt = 0;
    }
    this.prevPower += (T.power - this.prevPower) * Math.min(1, dt * 6);
    return this.updateHull(dt, phys, time, level);
  }

  // A boat's prop rooster tail: a tall, narrow plume straight up behind each
  // drive. Trimmed out the prop wash is aimed upward and the prop runs nearer
  // the surface, so the plume climbs; tilted right up at a standstill the gas
  // blasts water up and back behind the boat.
  updateBoat(dt, phys) {
    const T = phys.tele;
    this.held = Math.max(T.pumpLoad, (this.held || 0) * Math.exp(-dt / 0.3));
    const S = this.spray, F = this.foam, dn = this.density;
    const fhx = phys.fhx, fhz = phys.fhz, rhx = -fhz, rhz = fhx;
    const sp = phys.spec;
    // how much of the prop is in the water: 1 all the way under, 0.5 half
    // out (where it throws the most water), 0 clear of the water (nothing)
    const sub = clamp(0.5 + T.nozzleDepth / 0.44, 0, 1);
    // (a broad sweet spot: full spray from well in to mostly out, fading as
    // the prop sinks deep, and nothing once it is right out of the water)
    const half = smoothstep(-0.24, -0.12, T.nozzleDepth) * (1 - smoothstep(0.18, 0.4, T.nozzleDepth));
    const atSurface = half;
    const trimN = clamp(T.trimAngle / (sp.trimUp || 1), 0, 1);
    const spdK = smoothstep(4, 18, T.speed);
    const pw = T.power;
    // (ULTRA: an idling motor leaves the water clear, so the prop shows)
    const idle = F.clearIdle ? Math.min(1, pw * 20) : 1;
    // under way (outboards and inboards alike): the higher the prop runs, the
    // taller the tail, until it comes clear of the water
    const runSub = sub <= 0 ? 0 : sub < 0.5 ? sub * 2 : 1 - (sub - 0.5) * 1.1;
    // a jet boat: the nozzle trimmed up throws the jet itself into the air
    const jetDrive = sp.drive === 'jet';
    // A propeller boat's tail under way comes from two things. The blades
    // sling water up once they break the surface: the most with the prop half
    // out, hardly any with it right under (a surface drive is never right
    // under). And the wash, aimed up by the trim (less whatever the bow has
    // risen, which points the drive back down), breaks out of the water
    // behind the boat: the nearer the surface the prop runs and the steeper
    // it is aimed, the less of its push is lost on the way up. Trimmed in,
    // the wash stays under the water and there is only a low kick off the
    // prop; trimmed out the tail grows; tilted right up, with the prop half
    // out, it is at its tallest.
    const low = sp.surface ? 0.3 : 0.07;
    const throwK = sub < 0.5 ? runSub : low + (1 - low) * Math.pow(clamp((runSub - 0.45) / 0.55, 0, 1), 1.5);
    const aim = clamp(T.jetDir.y, 0, 0.9);
    const reach = Math.max(T.nozzleDepth, 0) / Math.max(aim / Math.sqrt(1 - aim * aim), 0.03);
    const washK = Math.exp(-reach / (3 + 0.3 * sp.L)) * smoothstep(0, 0.16, aim) * Math.min(1, sub * 2.5);
    // (the water already on its way up keeps coming for a moment: a prop
    // skipping in and out of the water over a chop still throws one tail)
    // (a very light hull skips its prop out of the water at speed however it
    // is trimmed, which would throw a tail all the time: on a craft that
    // asks for it the tail goes as the trim comes in, and is all there by
    // this much trim out)
    const trimGate = sp.tailTrim ? smoothstep(0, sp.tailTrim, trimN) : 1;
    const now = Math.pow(pw, 0.8) * spdK * clamp(0.6 * washK + throwK, 0, 1) * trimGate;
    this.tailRun = jetDrive ? 0 : now + ((this.tailRun || 0) - now) * Math.exp(-dt / (now > (this.tailRun || 0) ? 0.07 : 0.45));
    const run = jetDrive ? pw * smoothstep(5, 20, T.speed) * Math.pow(0.12 + 0.88 * trimN, 1.3) * Math.max(T.pumpLoad, 0.3) : this.tailRun;
    // sitting still trimmed up: only an outboard can lift its prop to the
    // surface and throw the standing blast; an inboard's drive stays down
    const outboard = sp.drive !== 'inboard' && !jetDrive;
    const stand = outboard ? pw * half * (1 - spdK * 0.8) * (1 - spdK * (1 - trimGate)) : 0; // (under way, trimmed in: gone with the tail)
    const R = clamp(Math.max(run, stand * 1.15), 0, 1);
    // how much of it is the standing blast (prop thrashing at the surface with
    // the boat barely moving): that throws the water up in a steep arc
    const sK = R > 0.01 ? clamp((stand * 1.15) / R, 0, 1) * (1 - spdK) : 0;
    const tall = (sp.rooster || 1.6) / 1.8;
    this.rooster = R * smoothstep(0.15, 0.6, trimN);
    this.jetOut = R;
    this.boatR = R;
    this.washAmt = 0;
    const offs = this.jetOffsets || [0];
    // where each prop is: the props on the boat's model where it has them
    // (so the water comes off the props you see, wherever they are tilted
    // to), otherwise the physics prop and each engine's offset
    const spots = this._spots || (this._spots = []);
    spots.length = offs.length;
    for (let k = 0; k < offs.length; k++) {
      const q = spots[k] || (spots[k] = { x: 0, z: 0 });
      const pr = this.props && this.props[k];
      if (pr) {
        pr.getWorldPosition(_pv);
        q.x = _pv.x;
        q.z = _pv.z;
      } else {
        q.x = T.nozzle.x + rhx * offs[k];
        q.z = T.nozzle.z + rhz * offs[k];
      }
    }
    // (spray for at most three and a half engines' worth: five outboards
    // share it out, so a big rig does not cost twice the frame)
    const nOff = Math.min(offs.length, 3.5);
    const vx = phys.vx, vz = phys.vz;
    const fwd = T.speed;
    // the plume, per drive
    // (a prop only kicks the water up once the gas is on: at idle it just
    // boils gently behind the stern)
    const kick = smoothstep(0.02, 0.35, pw);
    // (a cammed motor at idle: the pump coughs a boil of white water out with
    // each bark and hardly stirs the water between them)
    const lopes = sp.lope && pw <= 0.03;
    const cough = lopes ? 0.06 + 0.6 * (T.lope || 0) : 1, coughUp = lopes ? 0.2 + 0.4 * (T.lope || 0) : 1;
    this.acc.jet += (jetDrive ? 420 + 4200 * R : 220 + 1700 * R) * nOff * dn * dt * (jetDrive ? (pw > 0.03 ? 1 : 0.15 * cough) : 0.08 * idle + 0.92 * kick) * (sub > 0 || jetDrive ? 1 : 0);
    let n = this.acc.jet | 0;
    this.acc.jet -= n;
    if (n > 700) n = 700;
    const wy = T.waterAtNozzle + 0.02;
    if (jetDrive) {
      // The jet leaves the nozzle about as fast backwards as the boat goes
      // forwards, so in the world the water hardly moves along: it is thrown
      // straight up where it left the boat and the boat drives away from it.
      // A huge fan stays behind, rising for a couple of seconds and spreading
      // wide into mist at the top, then falling back as a white curtain.
      const jv = T.speed * 0.93;
      // (thrown the way the nozzle points: it swings with the wheel)
      const jl = Math.hypot(T.jetDir.x, T.jetDir.z) || 1;
      const jhx = T.jetDir.x / jl, jhz = T.jetDir.z / jl;
      // (in the rider's jet colour, if they have one)
      S.setTint(this.jetTint !== undefined ? this.jetTint : this.jet ? this.jet.tint : null);
      for (let i = 0; i < n; i++) {
        const px = T.nozzle.x, pz = T.nozzle.z;
        const core = rnd() < 0.55;
        const up = (5 + 20 * R * (0.55 + 0.45 * rnd())) * ((sp.rooster || 3) / 3.2) * (core ? 1 : 0.85) * coughUp;
        const back = jv + 1 + 3 * rnd();
        const side = rs() * (0.3 + (core ? 1.1 : 3.2) * R * rnd());
        const ex = vx + jhx * back + rhx * side, ez = vz + jhz * back + rhz * side;
        const k = rnd() * dt;
        // (big and slow to fade, so the fan reads as one white curtain)
        S.emit(px + ex * k + rs() * 0.15, wy + rnd() * 0.25, pz + ez * k + rs() * 0.15, ex, up, ez,
          (core ? 3.2 + rnd() * 1.4 : 3.8 + rnd() * 1.6) * (0.6 + 0.4 * R), core ? 0.3 + rnd() * 0.2 : 0.5 + rnd() * 0.4, (core ? 1.6 + rnd() * 1.4 : 2.8 + rnd() * 1.8) * (0.7 + 0.5 * R),
          1, core ? 0.06 : 0.18, core ? 1 : 0.84, 0.25);
      }
      S.setTint(null);
      n = 0;
    }
    // A propeller boat. Barely moving (and idling) the water comes off the
    // prop backwards and up and goes along with the boat, as below. Under way
    // that fades out and the real rooster tail takes over (propTail).
    if (!jetDrive && spdK > 0) {
      n = (n * (1 - spdK) + rnd()) | 0;
      this.propTail(dt, phys, spots, R, kick, wy);
    }
    for (let i = 0; i < n; i++) {
      const q = spots[i % spots.length];
      const px = q.x, pz = q.z;
      // the water leaves the prop backwards (relative to the boat) and up
      const back = (2.5 + 7 * (1 - spdK) * (0.4 + atSurface) * (1 - 0.55 * sK)) * (0.3 + 0.7 * kick) + 3.5 * R;
      const up = (1.2 * (0.5 + 0.5 * kick) + 11 * R * (0.55 + 0.45 * rnd()) + 6 * sK * R * (0.6 + 0.4 * rnd())) * tall;
      const side = rs() * (0.35 + 0.9 * R) * (1 - 0.35 * sK);
      const ex = vx - fhx * back + rhx * side, ez = vz - fhz * back + rhz * side;
      const k = rnd() * dt;
      const core = rnd() < 0.7;
      S.emit(px + ex * k + rs() * 0.12, wy + rnd() * 0.15, pz + ez * k + rs() * 0.12, ex, up * (core ? 1 : 0.75), ez,
        (0.9 + rnd() * 0.9) * (0.7 + R * 0.6), core ? 0.12 + rnd() * 0.08 : 0.2 + rnd() * 0.15, (core ? 0.45 + rnd() * 0.45 : 0.7 + rnd() * 0.8) * (0.8 + R * 0.5),
        1, core ? 0.12 : 0.35, core ? 0.95 : 0.7, 0.2);
    }
    // the standing blast: trimmed right up with the boat barely moving, the
    // prop thrashes at the surface and throws a white column almost straight
    // up, far higher than the boat, with a cloud of mist hanging off the top
    const col = outboard ? pw * smoothstep(0.15, 0.85, half) * (1 - spdK) : 0;
    this.standCol = col;
    if (col > 0.02) {
      this.acc.col = (this.acc.col || 0) + (380 + 820 * col) * nOff * dn * dt;
      let c = this.acc.col | 0;
      this.acc.col -= c;
      if (c > 400) c = 400;
      for (let i = 0; i < c; i++) {
        const q = spots[i % spots.length];
        const px = q.x, pz = q.z;
        const up = (8 + 10 * col * (0.55 + 0.45 * rnd())) * tall;
        const back = 0.8 + 2.6 * rnd();
        const side = rs() * 1.3;
        const ex = vx - fhx * back + rhx * side, ez = vz - fhz * back + rhz * side;
        const core = rnd() < 0.6;
        S.emit(px + rs() * 0.18, wy + rnd() * 0.2, pz + rs() * 0.18, ex, up * (core ? 1 : 0.8), ez,
          2.2 + rnd() * 1.3, core ? 0.18 + rnd() * 0.12 : 0.3 + rnd() * 0.2, core ? 0.9 + rnd() * 0.9 : 1.4 + rnd() * 1.4,
          1, core ? 0.14 : 0.3, core ? 0.85 : 0.6, 0.25);
      }
      this.acc.colMist = (this.acc.colMist || 0) + (70 + 230 * col) * nOff * dn * dt;
      let cm = this.acc.colMist | 0;
      this.acc.colMist -= cm;
      for (let i = 0; i < cm; i++) {
        const q = spots[i % spots.length];
        const up = (6 + 7 * rnd()) * tall * Math.sqrt(col);
        S.emit(q.x + rs() * 0.4, wy + 0.4, q.z + rs() * 0.4, vx - fhx * (0.6 + rnd()) + rhx * rs() * 1.2, up, vz - fhz * (0.6 + rnd()) + rhz * rs() * 1.2,
          3.2 + rnd() * 1.8, 0.8 + rnd() * 0.5, 3.4 + rnd() * 2.6, 0.3, 0.55, 0.26, 0.02);
      }
    }
    // a veil of mist hanging off the top of the tail
    // (a propeller boat's, under way, is part of its tail: propTail)
    this.acc.mist += (jetDrive ? 60 + 700 * R : (40 + 420 * R) * (1 - spdK)) * nOff * dn * dt * (pw > 0.03 ? 1 : 0);
    let m = this.acc.mist | 0;
    this.acc.mist -= m;
    for (let i = 0; i < m; i++) {
      const q = spots[i % spots.length];
      const up = jetDrive ? (5 + 13 * R) * (0.55 + rnd() * 0.5) : (2 + 9 * R) * tall * (0.6 + rnd() * 0.5);
      const carry = jetDrive ? 0.06 + rnd() * 0.08 : 0.82 + rnd() * 0.1; // (the jet's mist is left behind with it)
      if (jetDrive) S.emit(T.nozzle.x + rs() * 0.3, wy + 0.3, T.nozzle.z + rs() * 0.3, vx * carry + rhx * rs() * 3, up, vz * carry + rhz * rs() * 3, (3.5 + rnd() * 2.5) * (0.7 + R * 0.4), 0.6, 3.5 + rnd() * 3, 0.3, 0.9, 0.26, 0.03);
      else S.emit(q.x + rs() * 0.2, wy + 0.3, q.z + rs() * 0.2, vx * carry + rhx * rs(), up, vz * carry + rhz * rs(),
        (1.6 + rnd() * 1.4) * (0.8 + R * 0.5), 0.35, 1.3 + rnd() * 1.4, 0.35, 1.2, 0.18, 0.03);
    }
    // the prop wash boiling white behind the transom, stretched out at speed
    if (T.wet > 0.05) {
      for (const q of spots) {
        const x = q.x - fhx * 0.35, z = q.z - fhz * 0.35;
        const mv = clamp(1.6 - fwd / 22, 0.5, 1.6);
        F.stamp(x, z, 0.7 + 0.5 * pw, (0.1 * idle + pw * 1.6) * dt * 2.4 * mv, (0.1 + 0.3 * idle + pw) * dt * 4);
      }
    }
    // a hard shot of gas with the prop at the surface: it coughs out a wall of water
    const rising = pw - this.prevPower;
    if (outboard && atSurface > 0.45 && rising > 0.015 && this.burstCool <= 0 && spdK < 0.4) {
      this.burstCool = 0.6;
      const nb = (420 * dn) | 0;
      for (let i = 0; i < nb; i++) {
        const q = spots[i % spots.length];
        const sv = 6 + rnd() * 9;
        S.emit(q.x, wy, q.z, vx - fhx * sv * 0.8 + rhx * rs() * 2, sv * (0.5 + rnd() * 0.6) * tall, vz - fhz * sv * 0.8 + rhz * rs() * 2, 1.0 + rnd() * 1.4, 0.1 + rnd() * 0.08, 0.4 + rnd() * 0.5, 1, 0.4, 0.9, 0.2);
      }
    }
    this.burstCool -= dt;
    this.prevPower += (pw - this.prevPower) * Math.min(1, dt * 6);
    if (jetDrive) return;
    for (const j of this.jets || [this.jet]) if (j) j.last = null;
    if (this.wash) this.wash.last = null;
  }

  // A propeller boat's rooster tail under way. The prop pushes its water back
  // about as fast as the boat goes forward, so over the water it hardly moves
  // along at all: it goes up where it left the prop and the boat drives out
  // from under it. From the boat that is a narrow white column standing right
  // behind the motor; from the side, a long low arch trailing far behind. It
  // leaves fast and as fine spray, which the air stops in under a second: it
  // climbs steeply, hangs at the top and drifts down as a curtain. Heavier
  // lumps fall out of the bottom of it close behind the boat, froth piles up
  // round the leg and is dragged along with it, and a veil of mist is left
  // hanging after the boat has gone. R (0..1): how big a tail; kick: how much
  // of it the gas is throwing (none at idle).
  propTail(dt, phys, spots, R, kick, wy) {
    const S = this.spray, sp = phys.spec, dn = this.density;
    const fhx = phys.fhx, fhz = phys.fhz, rhx = -fhz, rhz = fhx;
    const vx = phys.vx, vz = phys.vz;
    const V = Math.hypot(vx, vz);
    const nOff = Math.min(spots.length, 3.5);
    // (the faster the boat, the longer the stretch of water each second's
    // spray is spread along: more of it, so the tail stays one piece)
    const fast = clamp(V / 33, 1, 2.2);
    this.acc.tail = (this.acc.tail || 0) + (220 + 1700 * R) * kick * smoothstep(4, 18, V) * Math.sqrt(nOff) * fast * dn * dt;
    let n = this.acc.tail | 0;
    this.acc.tail -= n;
    if (n > 420) n = 420;
    // how high the top of it stands at its biggest: head high off a tinny, a
    // few metres over the motors of a big outboard boat, as high as a house
    // behind a race boat
    const H = 3 * Math.pow(sp.rooster || 1.6, 1.3) * (0.08 + 0.92 * Math.pow(R, 0.9));
    // (thinned spray, on a phone or far away: fewer drops, each bigger)
    const fat = clamp(Math.pow(Math.max(dn, 0.05), -0.35), 1, 1.7);
    const big = clamp(0.45 + 0.1 * H, 0.5, 1.6) * fat;
    // (the more water a tail throws, the heavier it is: the air stops a small
    // one at once, a race boat's flies further and comes down harder)
    const kf = clamp(4.3 - 0.13 * H, 2.4, 4);
    const uFine = launchSpeed(H, kf), uLump = launchSpeed(H * 0.75, 1.5);
    // (how long the fine spray is in the air: up, then drifting down; and no
    // tail is drawn longer than a couple of hundred metres)
    const air = Math.log(1 + (uFine * kf) / 9.81) / kf + (H * kf) / 9.81 + 1 / kf;
    const cap = clamp(170 / Math.max(V, 1), 1.5, 3.4);
    for (let i = 0; i < n; i++) {
      const q = spots[i % spots.length];
      const pick = rnd();
      const tau = rnd() * dt;
      let c, up, side, life, s0, s1, drag, alpha, foam;
      if (pick < 0.3) {
        // the root of the column: fine fast streaks of water straight off
        // the prop, gone in half a second
        c = 0.3 * rnd();
        up = uFine * (0.45 + 0.55 * rnd());
        side = rs() * (0.4 + 1.8 * R * rnd());
        life = 0.28 + rnd() * 0.35;
        s0 = 0.1 + rnd() * 0.06;
        s1 = (0.45 + rnd() * 0.4) * big;
        drag = kf;
        alpha = 0.95;
        foam = 0.1;
      } else if (pick < 0.72) {
        // the white spray the tail is made of: thrown up, some higher and
        // some lower, so it fills in as one curtain under the top
        const f = 0.45 + 0.55 * Math.pow(rnd(), 0.6);
        // (the air dragged along behind the boat takes it a little way too)
        c = 0.25 * rnd();
        up = uFine * f;
        side = rs() * (0.5 + 2.6 * R * rnd());
        life = Math.min(air * (0.35 + 0.65 * f) * (0.7 + 0.3 * rnd()), cap);
        s0 = 0.3 + rnd() * 0.15;
        s1 = (1.5 + rnd() * 1.1) * big;
        drag = kf * (0.87 + 0.27 * rnd());
        alpha = 0.95;
        foam = 0.22;
      } else if (pick < 0.88) {
        // heavier lumps: not as high, and soon down again close behind
        c = 0.08 + 0.22 * rnd();
        up = uLump * (0.5 + 0.5 * rnd());
        side = rs() * (0.4 + 1.2 * R);
        life = Math.min(0.8 + rnd() * 0.7 + 0.08 * H, cap);
        s0 = 0.2 + rnd() * 0.1;
        s1 = (0.8 + rnd() * 0.7) * big;
        drag = 1.2 + rnd() * 0.6;
        alpha = 0.9;
        foam = 0.25;
      } else {
        // froth piled up round the leg, thrown out to both sides of the
        // motor and dragged along with the boat
        c = 0.55 + 0.35 * rnd();
        up = (3 + 6 * rnd()) * Math.sqrt(big) * (0.5 + 0.5 * R);
        side = (rnd() < 0.5 ? -1 : 1) * (1.2 + 3.2 * rnd()) * (0.5 + 0.5 * R);
        life = 0.45 + rnd() * 0.45;
        s0 = 0.22 + rnd() * 0.1;
        s1 = (0.6 + rnd() * 0.6) * big;
        drag = 3.5 + rnd() * 1.5;
        alpha = 0.8;
        foam = 0.15;
      }
      const ex = vx * c + rhx * side, ez = vz * c + rhz * side;
      // (left along the boat's path through the frame, not in one clump)
      S.emit(q.x + (ex - vx) * tau + rs() * 0.12, wy + up * tau + rnd() * 0.15, q.z + (ez - vz) * tau + rs() * 0.12, ex, up, ez,
        life, s0, s1, 1, drag, alpha, foam);
    }
    // the veil of mist: lighter than the spray, so it stops sooner, hangs at
    // the top of the tail and is left behind with it
    this.acc.veil = (this.acc.veil || 0) + (16 + 110 * R) * Math.sqrt(nOff) * dn * dt * smoothstep(0.03, 0.2, R) * kick;
    let m = this.acc.veil | 0;
    this.acc.veil -= m;
    if (m > 12) m = 12;
    const uMist = launchSpeed(H, 2.6, 9.81 * 0.3);
    for (let i = 0; i < m; i++) {
      const q = spots[i % spots.length];
      const c = 0.03 + 0.12 * rnd();
      const sw = rs() * (1 + 2 * R);
      const tau = rnd() * dt;
      const ex = vx * c + rhx * sw, ez = vz * c + rhz * sw;
      S.emit(q.x + (ex - vx) * tau + rs() * 0.3, wy + 0.3, q.z + (ez - vz) * tau + rs() * 0.3, ex, uMist * (0.55 + 0.45 * rnd()), ez,
        Math.min((2.8 + rnd() * 2.2) * (0.6 + 0.4 * R), cap * 1.4), 0.5 * big, (2.6 + rnd() * 2.2) * big, 0.3, 2.6, 0.2, 0.02);
    }
  }

  updateHull(dt, phys, time, level0 = 0) {
    const T = phys.tele;
    const S = this.spray;
    const F = this.foam;
    const dn = this.density;
    const fhx = phys.fhx, fhz = phys.fhz;
    const rhx = -fhz, rhz = fhx;
    let level = level0;
    const reversing = T.reverse > 0.05;
    const flow = clamp(T.power * (this.held || 0), 0, 1);

    // ---------------------------------------------------------- brake braking
    if (reversing && flow > 0.03) {
      const nv = T.nozzleVel;
      const rate = 1500 * flow * dn;
      this.acc.brake += rate * dt;
      let n = this.acc.brake | 0;
      this.acc.brake -= n;
      const vj = T.jetSpeed * 0.55;
      for (let i = 0; i < n; i++) {
        const side = rnd() < 0.5 ? -1 : 1;
        const a = 0.3 + rnd() * 0.7;
        const dx = T.fx * a + T.rx * side * (0.5 + rnd() * 0.5), dz = T.fz * a + T.rz * side * (0.5 + rnd() * 0.5);
        const sv = vj * (0.5 + rnd() * 0.6);
        S.emit(T.nozzle.x, Math.max(T.nozzle.y, T.waterAtNozzle + 0.03), T.nozzle.z,
          nv.x * 0.6 + dx * sv, 1.5 + rnd() * 4 + nv.y, nv.z * 0.6 + dz * sv,
          0.8 + rnd() * 1.0, 0.07, 0.3 + rnd() * 0.4, 1, 0.5, 0.8, 0.12);
      }
      F.stamp(T.nozzle.x, T.nozzle.z, 1.1, flow * dt * 10, flow * dt * 7);
      level += flow * 0.6;
    }

    // ---------------------------------------------------- hull + slide spray
    const pts = phys.points;
    const PP = phys.ptPos, PV = phys.ptVel, PD = phys.ptDepth;
    const spd = T.speed;
    let leadL = false, leadR = false;
    // side points are stored stern->bow per side; walk bow->stern so the first
    // wet one on each side is where the hull meets the water
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      if (p.deck || p.z === 0) continue;
      const depth = PD[i];
      if (depth <= 0.005 || depth > 0.42) continue;
      const side = p.z > 0 ? 1 : -1;
      const x = PP[i * 3], z = PP[i * 3 + 2];
      const wy = PP[i * 3 + 1] + depth;
      const pvx = PV[i * 3], pvz = PV[i * 3 + 2];
      const up = pvx * fhx + pvz * fhz;
      const vp = pvx * rhx + pvz * rhz;
      const isLead = side > 0 ? !leadR : !leadL;
      if (side > 0) leadR = true;
      else leadL = true;

      // forward-speed spray off the chine
      let rate = 0;
      if (up > 3.5) rate = (isLead ? 34 : 5) * (up - 3.5);
      if (rate > 420) rate = 420;
      // sideways slide: the leading side shovels water
      const leading = side * vp > 1.5;
      let sRate = 0;
      if (leading) sRate = 30 * (Math.abs(vp) - 1.5) * (0.6 + Math.min(spd, 20) * 0.03);
      if (sRate > 380) sRate = 380;
      // sliding backwards: transom + bow plough
      if (up < -2) sRate += 16 * (-up - 2);

      this.sideAcc[i] += (rate + sRate) * dt * dn;
      let n = this.sideAcc[i] | 0;
      this.sideAcc[i] -= n;
      if (n > 80) n = 80;
      const fr = rate / (rate + sRate + 1e-3);
      const avp = Math.abs(vp);
      for (let k = 0; k < n; k++) {
        if (rnd() < fr) {
          const o = 1.2 + up * (0.12 + rnd() * 0.16);
          const u2 = 0.9 + up * (0.05 + rnd() * 0.1);
          S.emit(x + rs() * 0.25 * fhx, wy + 0.03, z + rs() * 0.25 * fhz,
            pvx * (0.55 + rnd() * 0.3) + rhx * side * o, u2, pvz * (0.55 + rnd() * 0.3) + rhz * side * o,
            0.6 + rnd() * 0.8, 0.05 + rnd() * 0.04, 0.18 + rnd() * 0.25, 1, 0.5, 0.85, 0.08);
        } else {
          const o = (avp * (0.75 + rnd() * 0.7) + 1.5) * (leading ? side : rs());
          const u2 = 1.6 + avp * (0.3 + rnd() * 0.5) + Math.abs(Math.min(up, 0)) * 0.3 * rnd();
          const big = rnd() < 0.12;
          S.emit(x + rs() * 0.5 * fhx, wy + 0.03, z + rs() * 0.5 * fhz,
            pvx * 0.3 + rhx * o, u2, pvz * 0.3 + rhz * o,
            0.8 + rnd() * 1.1, big ? 0.15 : 0.06 + rnd() * 0.05, big ? 0.7 + rnd() * 0.5 : 0.22 + rnd() * 0.3, 1, big ? 1.2 : 0.4, big ? 0.16 : 0.9, 0.1);
        }
      }
      level += (rate + sRate) * 0.0012;

      // wake foam
      const mv = Math.hypot(pvx, pvz);
      if (mv > 1.5) {
        const k = clamp(mv / 16, 0, 1.2) + clamp(avp / 8, 0, 0.9);
        F.stamp(x + rs() * 0.12, z + rs() * 0.12, 0.26 + Math.min(avp, 8) * 0.03, k * dt * (1.3 + Math.min(avp, 6) * 0.12), k * dt * 1.6);
      }
    }
    // keel wash under the hull centre
    if (T.wet > 0.1 && spd > 2) {
      const k = clamp(spd / 18, 0, 1);
      F.stamp(phys.px - fhx * 0.6, phys.pz - fhz * 0.6, 0.38, k * dt * 1.3, k * dt * 2.6);
    }

    // --------------------------------------------------------- carve spray
    // Banked over in a turn the hull bottom faces outward and peels a sheet
    // of water off the outside. Faster and steeper = bigger fan.
    {
      const bank = Math.abs(T.roll);
      const carve = clamp((bank - 0.12) / 0.5, 0, 1.3) * clamp((T.u - 6) / 18, 0, 1.6) * Math.min(1, T.wet * 3);
      if (carve > 0.02) {
        const out = T.roll > 0 ? -1 : 1; // rolled right (right turn) -> spray goes left
        this.acc.carve = (this.acc.carve || 0) + 620 * carve * dn * dt;
        let n = this.acc.carve | 0;
        this.acc.carve -= n;
        const L = phys.spec.L;
        const wy = this.world.waterHeight(phys.px, phys.pz, phys.time);
        for (let i = 0; i < n; i++) {
          const along = (rnd() * 0.75 - 0.3) * L;
          const o = (2.5 + spd * (0.16 + rnd() * 0.3) * (0.5 + carve * 0.5)) * out;
          S.emit(phys.px + fhx * along + rhx * out * 0.35, wy + 0.04, phys.pz + fhz * along + rhz * out * 0.35,
            phys.vx * (0.55 + rnd() * 0.3) + rhx * o, 1.2 + spd * (0.07 + rnd() * 0.12) * carve, phys.vz * (0.55 + rnd() * 0.3) + rhz * o,
            0.6 + rnd() * 0.9, 0.05 + rnd() * 0.05, 0.2 + rnd() * 0.3, 1, 0.45, 0.9, 0.1);
        }
        F.stamp(phys.px + rhx * out * 0.6, phys.pz + rhz * out * 0.6, 0.5, carve * dt * 3, carve * dt * 2.5);
        level += carve * 0.4;
      }
    }

    // ------------------------------------------------------- landing splash
    if (T.impact > 2.4) {
      const im = Math.min(T.impact, 14);
      const n = (Math.min(45 * im, 480) * dn) | 0;
      const L = phys.spec.L * 0.5, B = phys.spec.B * 0.5;
      const wy = this.world.waterHeight(phys.px, phys.pz, phys.time);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const lx = Math.cos(a) * L * (0.6 + rnd() * 0.4), lz = Math.sin(a) * B * (0.8 + rnd() * 0.3);
        const ox = fhx * lx + rhx * lz, oz = fhz * lx + rhz * lz;
        const ol = Math.hypot(ox, oz) + 1e-3;
        const sp = (1.5 + im * (0.25 + rnd() * 0.5));
        const big = rnd() < 0.12;
        S.emit(phys.px + ox, wy + 0.05, phys.pz + oz,
          phys.vx * 0.55 + (ox / ol) * sp, 1.5 + im * (0.25 + rnd() * 0.55), phys.vz * 0.55 + (oz / ol) * sp,
          0.8 + rnd() * 1.2, big ? 0.18 : 0.06 + rnd() * 0.06, big ? 0.8 + rnd() * 0.6 : 0.25 + rnd() * 0.35, 1, big ? 1.2 : 0.4, big ? 0.16 : 0.9, 0.12);
      }
      for (let i = 0; i < 10; i++) {
        F.stamp(phys.px + rs() * L, phys.pz + rs() * L, 1.2 + rnd() * 0.8, 0.5 + im * 0.07, 0.5);
      }
      this.lastImpact = im;
      this.impactFlag = im;
      T.impact = 0;
    } else if (T.impact > 0) {
      this.smallImpact = T.impact;
      T.impact = 0;
    }
    this.sprayLevel = clamp(level, 0, 1);
  }
}
