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

// The pump wash as particles: white water boiling up behind the stern and
// thrown a little way back (k: how much, 0..1).
export function washParticles(S, dt, acc, x, y, z, nvx, nvz, dx, dy, dz, sp, k, scale) {
  acc.v = (acc.v || 0) + 2600 * Math.pow(Math.max(k, 0), 0.7) * scale * dt;
  let n = acc.v | 0;
  acc.v -= n;
  if (n > 120) n = 120;
  for (let i = 0; i < n; i++) {
    const a = 0.25 + rnd() * 0.45;
    const ex = dx + rs() * a, ey = dy * (0.5 + rnd() * 0.8), ez = dz + rs() * a;
    const sv = sp * (0.45 + rnd() * 0.6);
    const vx = nvx + ex * sv, vy = ey * sv, vz = nvz + ez * sv;
    const t = rnd() * dt;
    S.emit(x + vx * t + rs() * 0.25, y + rnd() * 0.08, z + vz * t + rs() * 0.25, vx, vy, vz,
      0.7 + rnd() * 0.7, 0.09 + rnd() * 0.06, 0.4 + rnd() * 0.45, 1, 0.9, 0.95, 0.2);
  }
  return n;
}

// A ski's rooster tail, the way a jet boat's works (updateBoat): the water
// leaves about as fast backwards as the ski goes forwards, so it is thrown up
// where it left and hangs there while the ski rides away from it. It is all
// the jet you see: it leaves the nozzle as one thick, tight body of water,
// and the longer it flies the more it fans out, swells and breaks up, until
// the top drifts off as mist that the wind carries away. R (0..1): how big,
// from the speed and the gas (tailSize); k (0..1): how much water the jet is
// throwing at all, so slow it is still a small kick of water off the stern.
// It stands up to about half as tall as a boat's. dx, dz: the way the nozzle
// points (unit, flat); speed: the ski's; tall: a trim kit throws it higher.
// jet: the jet itself as it leaves the nozzle (unit x, y, z and speed s, from
// streamVel), and vy the nozzle's own up and down speed: the water goes at
// least where the jet's own physics throws it, so trimmed up, with the bow
// up or coming off a bump it climbs as high and as far as the jet sends it.
export function tailSize(flow, speed, trimN) {
  return clamp(flow * smoothstep(6, 26, speed) * (0.8 + 0.2 * trimN), 0, 1);
}
export function tailParticles(S, dt, acc, x, y, z, vx, vy, vz, dx, dz, speed, R, tall, scale, tint, k = 0, jet = null) {
  const W = Math.max(R, 0.15 * k);
  if (W < 0.03) return 0;
  // (thrown higher than the tail by the jet itself: more water, so a taller
  // tail is just as thick)
  const lift = jet ? clamp((vy + jet.y * jet.s) / ((4 + 10 * W) * tall) - 1, 0, 1) : 0;
  acc.t = (acc.t || 0) + (300 + 3400 * W) * (1 + 0.8 * lift) * scale * dt;
  let n = acc.t | 0;
  acc.t -= n;
  if (n > 340) n = 340;
  S.setTint(tint);
  const big = 0.65 + 0.45 * W;
  const jh = jet ? Math.hypot(jet.x, jet.z) : 0;
  for (let i = 0; i < n; i++) {
    const core = rnd() < 0.72;
    // (the core leaves at nearly one speed and one angle, so it rises as one
    // body of water; the fringe is thrown more loosely round it)
    let up = (4 + 13 * W * (core ? 0.62 + 0.26 * rnd() : 0.42 + 0.5 * rnd())) * tall;
    let back = speed * 0.93 + 1 + (core ? 1.5 : 3) * rnd();
    let drag = core ? 0.08 : 0.26;
    // (thrown about as much sideways as up and down, so it is a round jet
    // seen from in front or behind, not a flat sheet: tight at the nozzle,
    // and the longer it flies the wider it gets)
    let side = rs() * (core ? 0.3 + 1.4 * W : 0.6 + 2.6 * W);
    if (jet) {
      // (the jet's own throw, as the jet stream had it: where that is higher,
      // the water flies its arc, with its air drag and its scatter, a: how
      // fast the jet fans out, so some of it is thrown higher still)
      const sv = jet.s * (core ? 0.8 + 0.3 * rnd() : 0.6 + 0.45 * rnd());
      const a = (jet.a || 0) * (core ? 0.15 + rnd() * 0.6 : 0.5 + rnd() * rnd() * 2.4);
      const ju = vy + (jet.y + rs() * a * 0.8 + a * 0.2) * sv;
      if (ju > up) {
        up = ju;
        back = Math.max(back, jh * sv);
        drag = core ? 0.55 : 0.95;
        // (and its scatter is round too: as wide as it is tall)
        side = rs() * a * sv * 1.25;
      }
    }
    const ex = vx + dx * back - dz * side, ez = vz + dz * back + dx * side;
    const t = rnd() * dt;
    // (thick from the start: the water leaves the nozzle as one chunky jet)
    S.emit(x + ex * t + rs() * 0.04, y + rnd() * 0.08, z + ez * t + rs() * 0.04, ex, up, ez,
      (core ? 2.4 + rnd() * 1.0 : 2.9 + rnd() * 1.4) * (0.6 + 0.4 * W),
      core ? 0.25 + rnd() * 0.12 : 0.24 + rnd() * 0.14, (core ? 1.2 + rnd() * 0.8 : 1.9 + rnd() * 1.3) * big,
      core ? 1 : 0.9, drag, core ? 1 : 0.82, 0.2);
  }
  S.setTint(null);
  // (the mist: light, slow to fall, and the first to go with the wind)
  acc.m = (acc.m || 0) + (24 + 210 * W) * scale * dt;
  let m = acc.m | 0;
  acc.m -= m;
  if (m > 24) m = 24;
  for (let i = 0; i < m; i++) {
    const carry = 0.05 + rnd() * 0.08;
    S.emit(x + rs() * 0.2, y + 0.25, z + rs() * 0.2, vx * carry + rs() * 1.3, (3.5 + 9 * W) * tall * (0.6 + rnd() * 0.5), vz * carry + rs() * 1.3,
      (2.8 + rnd() * 2.2) * (0.7 + W * 0.4), 0.4, (1.8 + rnd() * 1.7) * (0.7 + 0.4 * W), 0.3, 0.85, 0.24, 0.02);
  }
  return n;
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
      this.acc.jet += rate * dt;
      this.acc.jet -= this.acc.jet | 0;
      const boost = 1 + trimK * 1.15;
      // The jet as one connected stream of water: a rope at the nozzle that
      // spreads into spray and mist as it flies. Held together longer when it
      // comes out clean in the air with the trim up.
      if (this.jet) {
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
      // hanging mist around the tail
      if (!phys.spec.boat) this.acc.mist += rate * (0.035 + e * 0.04) * dt;
      let m = this.acc.mist | 0;
      this.acc.mist -= m;
      for (let i = 0; i < m; i++) {
        const sv = vjet * (0.35 + rnd() * 0.4);
        S.emit(
          nx + rs() * 0.1, ny + rnd() * 0.1, nz + rs() * 0.1,
          nv.x * 0.4 + (jd.x + rs() * 0.25) * sv, nv.y * 0.3 + (jd.y * boost + rnd() * 0.25) * sv, nv.z * 0.4 + (jd.z + rs() * 0.25) * sv,
          (1.5 + rnd() * 1.3) * (1 + trimK * 0.4), 0.2, (0.8 + rnd() * 0.75) * (1 + trimK * 0.4), 0.3, 1.4, 0.14, 0.03
        );
      }
      // hitting the gas with the nozzle clear of the water: the pump coughs
      // out everything it has in one fat burst
      const rising = T.power - this.prevPower;
      const sp_jet = phys.spec.jet;
      if (e > 0.45 && rising > 0.012 && this.burstCool <= 0 && T.pumpLoad > 0.4) {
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
      this.rooster = flow * out * clamp(jd.y * 3.2, 0, 1);

      // Pump wash: with the nozzle under the surface the jet boils up behind
      // the stern and throws a low plume back, bigger the harder the pump is
      // working and the closer to the surface it is.
      if (this.wash) {
        // (it boils under a rooster tail too, whenever the nozzle is near the
        // surface: the white water underneath the arch)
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
        // (drawn as particles too: a low boil of white water off the stern)
        washParticles(S, dt, this.wAcc, nx - (hx / hl) * 0.25, T.waterAtNozzle + 0.04, nz - (hz / hl) * 0.25, nv.x * 0.55, nv.z * 0.55,
          ((hx / hl) * wv) / wl, up / wl, ((hz / hl) * wv) / wl, wl, this.washAmt, dn);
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
    // under way (outboards and inboards alike): the higher the prop runs, the
    // taller the tail, until it comes clear of the water
    const runSub = sub <= 0 ? 0 : sub < 0.5 ? sub * 2 : 1 - (sub - 0.5) * 1.1;
    // a jet boat: the nozzle trimmed up throws the jet itself into the air
    const jetDrive = sp.drive === 'jet';
    const run = jetDrive ? pw * smoothstep(5, 20, T.speed) * Math.pow(0.12 + 0.88 * trimN, 1.3) * Math.max(T.pumpLoad, 0.3) : pw * spdK * (0.3 + 0.7 * trimN) * runSub * Math.max(T.pumpLoad, 0.5);
    // sitting still trimmed up: only an outboard can lift its prop to the
    // surface and throw the standing blast; an inboard's drive stays down
    const outboard = sp.drive !== 'inboard' && !jetDrive;
    const stand = outboard ? pw * half * (1 - spdK * 0.8) : 0;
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
    this.acc.jet += (jetDrive ? 420 + 4200 * R : 220 + 1700 * R) * nOff * dn * dt * (jetDrive ? (pw > 0.03 ? 1 : 0.15) : 0.08 + 0.92 * kick) * (sub > 0 || jetDrive ? 1 : 0);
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
        const up = (5 + 20 * R * (0.55 + 0.45 * rnd())) * ((sp.rooster || 3) / 3.2) * (core ? 1 : 0.85);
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
    this.acc.mist += (jetDrive ? 60 + 700 * R : 40 + 420 * R) * nOff * dn * dt * (pw > 0.03 ? 1 : 0);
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
        F.stamp(x, z, 0.7 + 0.5 * pw, (0.1 + pw * 1.6) * dt * 2.4 * mv, (0.4 + pw) * dt * 4);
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
