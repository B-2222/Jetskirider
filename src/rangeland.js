// IRONBARK RANGE: a 4WD park in the hills behind a dam. Three long tracks
// leave the camp on the north shore and come back to it: white sand
// country to the west (soft climbs under the gums), tall wet forest up the
// middle valley (orange clay, washouts between granite slabs, a chute into
// a bog hole), and bare rock in the east (boulder fields, ledges, smooth
// shelves split by cracks).
//
// Plain maths (no three.js), the same contract as coastland.js: the
// terrain grid, the 4WD physics, the mini map and the renderer all read the
// same land. heightAt() is the ground, rockAt() the boulders and ledges on
// it, carGround() both with the grip under the tyre.
//
// The tracks come first and the hills are fitted to them: each track is
// drawn like a turtle's path (so far, then turn, climbing this much), the
// broad shape of the land is pulled to the tracks' heights, and the ruts,
// washouts, walls and whoops are cut into it along the way.
//
// Axes: +x east, +z south (the dam), -z north (up the range).

import { makeNoise2D, smoothstep, clamp, lerp, makeRng } from './util.js';
import { TRAILS } from './rangetracks.js';

const N = makeNoise2D(7331);
const N2 = makeNoise2D(1213);
const sm = smoothstep;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

export const RANGE_SIZE = 4096;
const HALF = RANGE_SIZE / 2;
// the camp: a gravel pad on the north shore of the dam, where every track
// starts and ends
export const CAMP = { x: 0, z: 300, w: 96, d: 46, y: 6 };
// the dam: an oval of still water south of the camp
export const DAM = { x: 0, z: 830, rx: 800, rz: 460 };
// the box the detailed ground covers (64 m chunks)
export const RPARK = { x0: -1600, x1: 1600, z0: -1728, z1: 448 };

// grip (mu) and rolling drag (rr) by surface; the kinds are the coast's, so
// the dust, the sounds and the tyre pressures all know them
export const RSURF = {
  sand: { mu: 0.6, rr: 0.09 }, // soft, dry white sand
  beach: { mu: 0.8, rr: 0.03 }, // firm wet sand at the dam's edge
  track: { mu: 0.76, rr: 0.035 }, // packed sand and gravel
  heath: { mu: 0.68, rr: 0.065 }, // off the track: leaf litter and scrub
  clay: { mu: 0.8, rr: 0.024 }, // orange clay, dry
  rock: { mu: 0.98, rr: 0.015 }, // granite
  mud: { mu: 0.3, rr: 0.15 },
  bank: { mu: 0.6, rr: 0.06 },
  seal: { mu: 1.0, rr: 0.012 },
  dirt: { mu: 0.86, rr: 0.03 },
};

export const GRADES = {
  green: { name: 'GREEN', col: '#3fa35a', hex: 0x3fa35a },
  blue: { name: 'BLUE', col: '#3b82d6', hex: 0x3b82d6 },
  black: { name: 'BLACK', col: '#20242a', hex: 0x20242a },
  red: { name: 'RED', col: '#d43a2f', hex: 0xd43a2f },
};

const cr = (a, b, c, d, t) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);

// ---------------------------------------------------------------- the land
export class RangeLand {
  constructor() {
    this.range = true;
    this.size = RANGE_SIZE;
    this.res = 640;
    this.rng = makeRng(90210);
    this.tracks = [];
    this.zones = [];
    this.ponds = [];
    this.rocks = [];
    this.slabs = [];
    this.rockCell = 16;
    this.rockMap = new Map();
    this.cell = 24;
    this.grid = new Map();
    this._o = { h: 0, kind: 'heath', mu: 0.7, rr: 0.06 };
    this._q = {};
    for (const def of TRAILS) this.addTrack(def);
    this.loop = this.tracks[0]; // (the land jobs' stops go along it)
    // the camp's pad is the car park (a rig left there is safe), with bays
    // for a 4WD and trailer along its south side
    this.park = { x: CAMP.x, z: CAMP.z, w: CAMP.w, d: CAMP.d };
    this.bays = [-30, -20, 20, 30].map((x) => ({ x: CAMP.x + x, z: CAMP.z + 12, w: 3.4, l: 16 }));
    this.buildMacro();
    this.ready = true;
    for (const T of this.tracks) this.dress(T);
    this.buildCourses();
  }

  // ---- the dam: 1 at its middle, 0 well up the bank
  damE(x, z) {
    const e = Math.hypot((x - DAM.x) / DAM.rx, (z - DAM.z) / DAM.rz);
    return e + 0.05 * N.noise(x / 170, z / 170);
  }

  // ---- what kind of country this is: sand in the west, rock in the east,
  // forest between and beyond
  biome(x, z, o) {
    const wx = x + 90 * N.noise(x / 330, z / 330) + 40 * N2.noise(x / 90, z / 90);
    o.sand = sm(-300, -480, wx);
    o.rock = sm(300, 520, wx);
    return o;
  }

  // ---- the land's own broad shape, before the tracks pull it about
  natural(x, z) {
    const d = Math.hypot(x - CAMP.x, z - CAMP.z);
    const b = this.biome(x, z, this._b || (this._b = {}));
    let h = 6 + 0.05 * d * sm(0, 500, d);
    // ridges and gullies, bigger further out
    const r1 = 1 - Math.abs(N.fbm(x / 430, z / 430, 3));
    h += (38 * r1 * r1 - 12) * sm(120, 700, d);
    h += 14 * N2.fbm(x / 170, z / 170, 2) * sm(100, 500, d);
    // the rock country stands higher; the sand country rolls
    h += 34 * b.rock * sm(200, 900, d);
    h += 7 * b.sand * Math.sin(x / 61 + 2 * N.noise(z / 140, 5)) * sm(150, 400, d);
    // the far hills ring the lot
    const ex = Math.max(0, Math.abs(x) - 1500), ez = Math.max(0, -z - 1650, z - 1450);
    h += 0.07 * (ex + ez) + 70 * sm(0, 600, ex + ez) * (0.55 + 0.45 * N.fbm(x / 380, z / 380, 2));
    // the dam's bowl: low banks, then down under the water
    const e = this.damE(x, z);
    h = lerp(h, 1.6 + 2.5 * sm(1.15, 1.5, e), sm(1.55, 1.12, e));
    if (e < 1.12) h = lerp(h, -0.5 - 8 * sm(0.99, 0.45, e), sm(1.12, 0.99, e));
    return h;
  }

  // ---- tracks: straight legs between the points, the corners rounded off.
  // def.pts: [x, z, grade, notes] is the leg that leaves that point (grade is
  // rise over run; notes.r the corner's radius at the point, notes.y pins
  // its height, notes.prof a shape [[metres, grade], ...] from the leg's
  // start, notes.off and notes.len where along the leg the notes hold).
  // Legs that share the very same notes are one stretch.
  addTrack(def) {
    const step = 1.5;
    const P = def.pts, np = P.length;
    const px = [], pz = [], legOf = [];
    // each corner: where its arc starts and ends
    const cor = [];
    for (let i = 1; i < np - 1; i++) {
      const ax = P[i][0] - P[i - 1][0], az = P[i][1] - P[i - 1][1], bx = P[i + 1][0] - P[i][0], bz = P[i + 1][1] - P[i][1];
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
      const d0x = ax / la, d0z = az / la, d1x = bx / lb, d1z = bz / lb;
      const turn = Math.atan2(d0x * d1z - d0z * d1x, d0x * d1x + d0z * d1z); // + to the right
      const R0 = (P[i][3] && P[i][3].r) || def.r || 30;
      const half = Math.abs(turn) / 2;
      const t = Math.min(R0 * Math.tan(half), 0.46 * la, 0.46 * lb);
      const R = half > 1e-4 ? t / Math.tan(half) : 1e9;
      cor[i] = { t, R, turn, d0x, d0z, d1x, d1z };
    }
    let carry = 0, leg = 0;
    const put = (x, z) => {
      px.push(x);
      pz.push(z);
      legOf.push(leg);
    };
    put(P[0][0], P[0][1]);
    let cx = P[0][0], cz = P[0][1];
    const line = (x1, z1) => {
      const L = Math.hypot(x1 - cx, z1 - cz);
      if (L < 1e-6) return;
      const dx = (x1 - cx) / L, dz = (z1 - cz) / L;
      let d = step - carry;
      while (d <= L) {
        put(cx + dx * d, cz + dz * d);
        d += step;
      }
      carry = L - (d - step);
      cx = x1;
      cz = z1;
    };
    for (let i = 1; i < np; i++) {
      const c = cor[i];
      if (!c) {
        line(P[i][0], P[i][1]);
        break;
      }
      line(P[i][0] - c.d0x * c.t, P[i][1] - c.d0z * c.t);
      // the arc (its first half is the leg before, its second the leg after)
      const sgn = Math.sign(c.turn) || 1;
      const ox = cx + -c.d0z * sgn * c.R, oz = cz + c.d0x * sgn * c.R;
      const a0 = Math.atan2(cz - oz, cx - ox), len = Math.abs(c.turn) * c.R;
      let d = step - carry;
      while (d <= len) {
        if (d > len / 2) leg = i;
        const a = a0 + (sgn * d) / c.R;
        put(ox + Math.cos(a) * c.R, oz + Math.sin(a) * c.R);
        d += step;
      }
      leg = i;
      carry = len - (d - step);
      cx = P[i][0] + c.d1x * c.t;
      cz = P[i][1] + c.d1z * c.t;
    }
    const n = px.length;
    const xs = Float32Array.from(px), zs = Float32Array.from(pz), hs = new Float32Array(n), ss = new Float32Array(n);
    for (let i = 1; i < n; i++) ss[i] = ss[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    // where each leg starts along it
    const legS = new Float32Array(np);
    for (let i = n - 1; i >= 0; i--) legS[legOf[i]] = ss[i];
    legS[0] = 0;
    legS[np - 1] = ss[n - 1];
    // heights: each leg's shape, then its grade for the rest of it
    const legY = new Float32Array(np);
    legY[0] = def.y ?? CAMP.y;
    const shapes = [];
    for (let i = 0; i < np - 1; i++) {
      const o = P[i][3] || {}, len = legS[i + 1] - legS[i];
      const prof = (o.prof || []).map((p) => [Math.min(p[0], len), p[1]]);
      const used = prof.reduce((a, p) => a + p[0], 0), rise = prof.reduce((a, p) => a + p[0] * p[1], 0);
      const pin = P[i + 1][3] && P[i + 1][3].y;
      const rest = Math.max(0, len - used);
      const g = pin !== undefined ? (rest > 1 ? (pin - legY[i] - rise) / rest : 0) : P[i][2] || 0;
      legY[i + 1] = legY[i] + rise + g * rest;
      shapes.push([...prof, [rest + 1, g]]);
    }
    for (let i = 0; i < n; i++) {
      const l = Math.min(legOf[i], np - 2);
      let d = ss[i] - legS[l], y = legY[l];
      for (const [len, g] of shapes[l]) {
        const u = Math.min(d, len);
        y += u * g;
        d -= u;
        if (d <= 0) break;
      }
      hs[i] = y;
    }
    // the stretches and the signs
    const zones = [], marks = [];
    for (let i = 0; i < np - 1; i++) {
      const o = P[i][3];
      if (!o) continue;
      const keys = Object.keys(o).filter((k) => !['r', 'y', 'prof', 'off', 'len'].includes(k));
      if (!keys.length) continue;
      const prev = zones[zones.length - 1];
      if (prev && prev.p === o) {
        prev.s1 = legS[i + 1];
        continue;
      }
      const s0 = legS[i] + (o.off || 0);
      const zr = { s0, s1: o.len ? Math.min(legS[i + 1], s0 + o.len) : legS[i + 1], p: o };
      zones.push(zr);
      if (o.name) marks.push({ s: s0 - 6, name: o.name, sub: o.sub });
    }
    for (const zr of zones) if (zr.p.gate) marks.push({ s: zr.s1 + 4, gate: true });
    // round off the changes of grade (a sudden 30 degree face catches the bull bar)
    const tmp = new Float32Array(n);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        let a = 0, w = 0;
        for (let k = -3; k <= 3; k++) {
          const j = clamp(i + k, 0, n - 1);
          a += hs[j];
          w++;
        }
        tmp[i] = a / w;
      }
      hs.set(tmp);
    }
    const T = { id: def.id, name: def.name, grade: def.grade, w: def.w || 2.4, surf: def.surf || 'clay', pay: def.pay || 0, par: def.par || null, blurb: def.blurb || '', deep: def.deep || 0, xs, zs, hs, ss, n, L: ss[n - 1], zones: [], zi: new Int16Array(n).fill(-1), marks };
    const ti = this.tracks.length;
    this.tracks.push(T);
    for (const zr of zones) {
      const Z = { t: T, s0: zr.s0, s1: zr.s1, p: zr.p, y0: this.trackH(T, zr.s0), y1: this.trackH(T, zr.s1), ph: this.rng() * 50, ph2: this.rng() * 50, i: this.zones.length };
      Z.fade = Math.min(Z.p.fade ?? 5, (Z.s1 - Z.s0) / 2.2);
      this.zones.push(Z);
      T.zones.push(Z);
      for (let i = 0; i < n; i++) if (ss[i] >= Z.s0 - 1e-3 && ss[i] < Z.s1) T.zi[i] = Z.i;
    }
    // bucket the segments
    const pad = 16;
    for (let i = 0; i < n - 1; i++) {
      const x0 = Math.min(xs[i], xs[i + 1]) - pad, x1 = Math.max(xs[i], xs[i + 1]) + pad;
      const z0 = Math.min(zs[i], zs[i + 1]) - pad, z1 = Math.max(zs[i], zs[i + 1]) + pad;
      for (let cx = Math.floor(x0 / this.cell); cx <= Math.floor(x1 / this.cell); cx++) {
        for (let cz = Math.floor(z0 / this.cell); cz <= Math.floor(z1 / this.cell); cz++) {
          const key = cx * 8192 + cz;
          let l = this.grid.get(key);
          if (!l) this.grid.set(key, (l = []));
          l.push(ti, i);
        }
      }
    }
    return T;
  }

  // the nearest track point: { t, i, s, lat (+ = right of travel), h, d, w, rx, rz }
  nearestTrack(x, z, maxD = 10, out = null) {
    const l = this.grid.get(Math.floor(x / this.cell) * 8192 + Math.floor(z / this.cell));
    if (!l) {
      if (maxD <= 16) return null;
      return this.nearestWide(x, z, maxD, out);
    }
    let best = maxD * maxD, bt = null, bi = 0, bu = 0, blat = 0, brx = 0, brz = 0;
    for (let k = 0; k < l.length; k += 2) {
      const t = this.tracks[l[k]], i = l[k + 1];
      const ax = t.xs[i], az = t.zs[i];
      const vx = t.xs[i + 1] - ax, vz = t.zs[i + 1] - az;
      const L2 = vx * vx + vz * vz || 1;
      let u = ((x - ax) * vx + (z - az) * vz) / L2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const px = ax + vx * u - x, pz = az + vz * u - z;
      const d2 = px * px + pz * pz;
      if (d2 < best) {
        best = d2;
        bt = t;
        bi = i;
        bu = u;
        const ll = Math.sqrt(L2);
        blat = ((x - ax) * -vz + (z - az) * vx) / ll;
        brx = -vz / ll;
        brz = vx / ll;
      }
    }
    if (!bt) return maxD > 16 ? this.nearestWide(x, z, maxD, out) : null;
    const o = out || {};
    o.t = bt;
    o.i = bi;
    o.s = bt.ss[bi] + (bt.ss[bi + 1] - bt.ss[bi]) * bu;
    o.h = bt.hs[bi] + (bt.hs[bi + 1] - bt.hs[bi]) * bu;
    o.lat = blat;
    o.d = Math.sqrt(best);
    o.w = bt.w;
    o.rx = brx;
    o.rz = brz;
    return o;
  }

  // (a wide search: every track, every fourth point)
  nearestWide(x, z, maxD, out) {
    let best = maxD * maxD, bt = null, bi = 0;
    for (const t of this.tracks) {
      for (let i = 0; i < t.n; i += 4) {
        const dx = t.xs[i] - x, dz = t.zs[i] - z, d2 = dx * dx + dz * dz;
        if (d2 < best) {
          best = d2;
          bt = t;
          bi = i;
        }
      }
    }
    if (!bt) return null;
    const i = Math.min(bi, bt.n - 2);
    const vx = bt.xs[i + 1] - bt.xs[i], vz = bt.zs[i + 1] - bt.zs[i], ll = Math.hypot(vx, vz) || 1;
    const o = out || {};
    o.t = bt;
    o.i = i;
    o.s = bt.ss[bi];
    o.h = bt.hs[bi];
    o.lat = ((x - bt.xs[i]) * -vz + (z - bt.zs[i]) * vx) / ll;
    o.d = Math.sqrt(best);
    o.w = bt.w;
    o.rx = -vz / ll;
    o.rz = vx / ll;
    return o;
  }

  // the designed height of a track s metres along
  trackH(T, s) {
    const i = this.indexAt(T, s);
    const u = clamp((s - T.ss[i]) / Math.max(1e-6, T.ss[i + 1] - T.ss[i]), 0, 1);
    return T.hs[i] + (T.hs[i + 1] - T.hs[i]) * u;
  }
  indexAt(T, s) {
    // (the points are evenly spaced: guess, then walk)
    let i = clamp(Math.floor((s / T.L) * (T.n - 1)), 0, T.n - 2);
    while (i > 0 && T.ss[i] > s) i--;
    while (i < T.n - 2 && T.ss[i + 1] < s) i++;
    return i;
  }

  // a point `s` metres along a track: position, direction and its right side
  trackPoint(t, s) {
    const i = this.indexAt(t, s);
    const u = clamp((s - t.ss[i]) / Math.max(1e-6, t.ss[i + 1] - t.ss[i]), 0, 1);
    const x = t.xs[i] + (t.xs[i + 1] - t.xs[i]) * u, z = t.zs[i] + (t.zs[i + 1] - t.zs[i]) * u;
    const dx = t.xs[i + 1] - t.xs[i], dz = t.zs[i + 1] - t.zs[i];
    const l = Math.hypot(dx, dz) || 1;
    return { x, z, y: t.hs[i] + (t.hs[i + 1] - t.hs[i]) * u, dx: dx / l, dz: dz / l, rx: -dz / l, rz: dx / l, yaw: Math.atan2(-dz, dx) };
  }

  // ---- the broad shape: the land's own, pulled to the tracks' heights
  // (worked out once on a 16 m grid, read back smooth)
  buildMacro() {
    const GS = (this.GS = 16), GN = (this.GN = RANGE_SIZE / GS + 1);
    const G = (this.G = new Float32Array(GN * GN));
    // anchors: along every track, and over the camp
    const A = [];
    for (const T of this.tracks) {
      for (let s = 0; s <= T.L; s += 12) {
        const p = this.trackPoint(T, s);
        A.push(p.x, p.z, p.y);
      }
    }
    for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) A.push(CAMP.x + i * 16, CAMP.z + j * 12, CAMP.y);
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) G[j * GN + i] = this.natural(i * GS - HALF, j * GS - HALF);
    // pull the grid towards the anchors: each grid point moves by the
    // weighted mean of what the anchors within reach are out by
    const fit = (R, w0) => {
      const cell = R * 1.5, reach = 3 * R, nb = 2;
      const map = new Map();
      const res = new Float32Array(A.length / 3);
      for (let k = 0; k < A.length; k += 3) {
        res[k / 3] = A[k + 2] - this.macro(A[k], A[k + 1]);
        const key = Math.floor(A[k] / cell) * 8192 + Math.floor(A[k + 1] / cell);
        let l = map.get(key);
        if (!l) map.set(key, (l = []));
        l.push(k);
      }
      const add = new Float32Array(GN * GN);
      for (let j = 0; j < GN; j++) {
        const z = j * GS - HALF;
        for (let i = 0; i < GN; i++) {
          const x = i * GS - HALF;
          let sw = w0, sr = 0;
          const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
          for (let a = -nb; a <= nb; a++) {
            for (let b = -nb; b <= nb; b++) {
              const l = map.get((cx + a) * 8192 + cz + b);
              if (!l) continue;
              for (const k of l) {
                const dx = A[k] - x, dz = A[k + 1] - z, d2 = dx * dx + dz * dz;
                if (d2 >= reach * reach) continue;
                const f = 1 - d2 / (reach * reach);
                const w = (Math.exp(-d2 / (R * R)) + 0.15 / (1 + d2 / (R * R * 0.02))) * f * f;
                sw += w;
                sr += w * res[k / 3];
              }
            }
          }
          add[j * GN + i] = sr / sw;
        }
      }
      for (let k = 0; k < G.length; k++) G[k] += add[k];
    };
    // broad hills first, then the lie of the land close to each track
    fit(210, 0.6);
    fit(70, 0.12);
    fit(26, 0.05);
    // (the dam stays a dam)
    for (let j = 0; j < GN; j++) {
      for (let i = 0; i < GN; i++) {
        const x = i * GS - HALF, z = j * GS - HALF, e = this.damE(x, z);
        if (e < 1.5) G[j * GN + i] = lerp(G[j * GN + i], this.natural(x, z), sm(1.5, 1.2, e));
      }
    }
  }

  macro(x, z) {
    const GS = this.GS, GN = this.GN, G = this.G;
    const fx = (x + HALF) / GS, fz = (z + HALF) / GS;
    const i = clamp(Math.floor(fx), 1, GN - 3), j = clamp(Math.floor(fz), 1, GN - 3);
    const tx = clamp(fx - i, 0, 1), tz = clamp(fz - j, 0, 1);
    let o = (j - 1) * GN + i;
    const a = cr(G[o - 1], G[o], G[o + 1], G[o + 2], tx);
    o += GN;
    const b = cr(G[o - 1], G[o], G[o + 1], G[o + 2], tx);
    o += GN;
    const c = cr(G[o - 1], G[o], G[o + 1], G[o + 2], tx);
    o += GN;
    const d = cr(G[o - 1], G[o], G[o + 1], G[o + 2], tx);
    return cr(a, b, c, d, tz);
  }

  // how much of the zone you are in (it fades in and out at its ends)
  zoneK(Z, s) {
    return sm(Z.s0, Z.s0 + Z.fade, s) * (1 - sm(Z.s1 - Z.fade, Z.s1, s));
  }

  // ---- the ground, in full detail, and what it is
  ev(x, z, o) {
    let h = this.macro(x, z);
    const b = this.biome(x, z, this._b2 || (this._b2 = {}));
    // the lie of it: hummocks in the forest, low dunes in the sand, lumpy rock
    h += 0.16 * N.noise(x / 6, z / 6);
    if (b.sand > 0) h += b.sand * (0.5 * N2.noise(x / 23, z / 23) + 0.1 * N.noise(x / 2.6, z / 2.6));
    if (b.rock > 0) h += b.rock * (1.1 * N2.fbm(x / 21, z / 21, 3) + 0.3 * Math.abs(N.noise(x / 5, z / 5)));
    let kind = b.rock > 0.55 ? 'rock' : b.sand > 0.5 ? 'sand' : 'heath';
    let mu = 0, rr = 0;
    o.zone = null;
    o.trk = 0;
    const q = this.nearestTrack(x, z, 15, this._q);
    if (q) {
      const T = q.t;
      const Z = T.zi[q.i] >= 0 ? this.zones[T.zi[q.i]] : null;
      const p = Z ? Z.p : null;
      const k = Z ? this.zoneK(Z, q.s) : 0;
      const hw = lerp(T.w, (p && p.wide) || T.w, k);
      const lat = q.lat, a = Math.abs(lat), s = q.s;
      let ht = q.h;
      const surf = (p && p.surf) || T.surf;
      const bare = surf === 'rock';
      // two wheel ruts and a crown (bare rock has none)
      // (a washout has scoured its ruts away)
      const rut = bare ? 0 : lerp(surf === 'sand' ? 0.13 : 0.09, (p && (p.ruts ?? (p.washout ? 0 : undefined))) ?? (surf === 'sand' ? 0.13 : 0.09), k);
      if (rut > 0) {
        ht -= rut * Math.exp(-(((a - 0.8) / 0.3) ** 2));
        // (the crown between them is never so proud of the ruts that a diff
        // hangs up on it: deep ruts are a trough, its middle sunk as well)
        ht += Math.min(0.4 * rut, 0.14 - rut) * Math.exp(-((a / 0.42) ** 2));
        // holes and corrugations
        ht += 0.16 * Math.min(0, N.noise(x / 2.4, z / 2.4) + 0.38);
        if (surf === 'sand') ht += 0.035 * Math.sin(s * 2.3) * sm(0.2, 0.8, N.noise(s / 37, 1.3));
      }
      if (rut < 0.07) ht += 0.07 * (1 - rut / 0.07) * N.noise(x / 1.9, z / 1.9);
      let wall = 0; // (how much higher the edges stand: a cutting)
      let blendW = 9;
      if (k > 0) {
        if (p.whoops) {
          // sand whoops: humps the wheels take one side then the other
          const L = p.whoopL || 5.4;
          ht += k * p.whoops * (Math.sin((s * TAU) / L + (lat > 0 ? 0 : 1.9) + Z.ph) * 0.75 + 0.25 * Math.sin((s * TAU) / (L * 0.53)));
        }
        // bumps: the whole track rises and falls (both wheels together)
        if (p.bumps) ht += k * p.bumps * (Math.sin((s * TAU) / (p.bumpL || 7) + Z.ph) + 0.4 * Math.sin((s * TAU) / ((p.bumpL || 7) * 0.47) + Z.ph2));
        if (p.bars) {
          // water bars: a hump across the track every so often
          const u = (((s - Z.s0) % 26) + 26) % 26;
          ht += k * p.bars * Math.exp(-(((u - 13) / 1.5) ** 2));
        }
        if (p.twist) ht += k * p.twist * Math.sin((s * TAU) / 8.5 + Z.ph) * clamp(lat / 1.1, -1, 1);
        if (p.camber) ht -= k * p.camber * clamp(lat, -hw - 1, hw + 1);
        if (p.washout) {
          // washouts: a deep gutter that wanders across the track, and a
          // smaller one on the other side
          // (the big one is a wide V: straddle it, or drop one side in and
          // lean; where it is deepest it is too wide for the belly to hang
          // up on its edge)
          const c = 1.2 * Math.sin(s / 15 + Z.ph) + 0.4 * Math.sin(s / 6.1 + Z.ph2);
          const D = p.washout * (0.6 + 0.4 * Math.sin(s / 9.3 + Z.ph2 * 2));
          // (its sides no steeper than 1 in 2: with a wheel anywhere on them
          // the middle of the axle still clears the ground)
          const half = Math.max(0.5 + 0.4 * D, 1.72 * D);
          ht -= k * D * Math.pow(Math.max(0, 1 - Math.abs(lat - c) / half), 1.1);
          const c2 = -0.8 * c + 0.5 * Math.sin(s / 6.1 + Z.ph);
          ht -= k * 0.3 * D * Math.max(0, 1 - Math.abs(lat - c2) / 0.6);
        }
        if (p.slick) {
          // smooth shelves split by cracks
          const v = Math.abs(N2.noise(x / (p.slickL || 5.2) + Z.ph, z / (p.slickL || 5.2)));
          ht += k * p.slick * (Math.pow(v, 0.85) - 0.3) + k * 0.25 * p.slick * N.noise(x / 2.2, z / 2.2);
        }
        if (p.slot) {
          // a chute: the floor drops between walls barely wider than the car
          const rim = lerp(Z.y0, Z.y1, (s - Z.s0) / (Z.s1 - Z.s0));
          const top = Math.max(rim, ht) + 0.5 * k;
          const fw = p.slot; // (half the floor)
          wall = (top - ht) * sm(fw, fw + 0.85, a + 0.12 * N.noise(s / 1.7, lat > 0 ? 3 : 9));
          blendW = 6;
        }
        if (p.walls) wall = Math.max(wall, k * p.walls * sm(hw - 0.2, hw + 1.1, a));
        if (p.ford) ht -= k * p.ford * sm(1, 0.2, Math.abs((s - (Z.s0 + Z.s1) / 2) / ((Z.s1 - Z.s0) / 2)));
      }
      const w = 1 - sm(hw + 0.6 + (wall > 0 ? 1.2 : 0), hw + 0.6 + blendW, q.d);
      if (w > 0) {
        // a low bank of pushed-up dirt either side
        const berm = bare ? 0 : 0.16 * Math.exp(-(((a - hw - 0.35) / 0.45) ** 2));
        h = lerp(h, ht + wall + berm, w);
        if (a < hw + 0.5) {
          kind = surf === 'sand' ? (k > 0 && p.soft ? 'sand' : 'track') : surf;
          if (k > 0.5) {
            if (p.mu) mu = p.mu;
            if (p.rr) rr = p.rr;
          }
          o.trk = 1;
        } else if (wall > 0.3) kind = 'clay';
        o.zone = Z;
      }
    }
    // the camp: a level gravel pad
    const kp = this.padK(x, z, 12);
    if (kp > 0) {
      h = lerp(h, CAMP.y + 0.03 * N.noise(x / 1.5, z / 1.5), kp);
      if (kp > 0.9) kind = 'track';
    }
    // bog holes and fords: mud under the water
    if (o.zone && this.ponds.length) {
      const wl = this.pondAt(x, z);
      if (wl > h - 0.05) {
        kind = 'mud';
        mu = (o.zone.p.pondMu ?? 0.42);
        rr = 0.09;
      }
    }
    if (h < 0.5 && this.damE(x, z) < 1.2) kind = 'beach';
    o.h = h;
    o.kind = kind;
    const S = RSURF[kind];
    o.mu = mu || S.mu;
    o.rr = rr || S.rr;
    return o;
  }

  heightAt(x, z) {
    if (!this.ready) return this.natural(x, z);
    return this.ev(x, z, this._o).h;
  }
  groundHeight(x, z) {
    return this.ev(x, z, this._o).h;
  }

  padK(x, z, m) {
    return sm(CAMP.w / 2 + m, CAMP.w / 2, Math.abs(x - CAMP.x)) * sm(CAMP.d / 2 + m, CAMP.d / 2, Math.abs(z - CAMP.z));
  }

  // ---- boulders and ledges
  bucket(o, x, z, r) {
    const c = this.rockCell;
    for (let cx = Math.floor((x - r) / c); cx <= Math.floor((x + r) / c); cx++) {
      for (let cz = Math.floor((z - r) / c); cz <= Math.floor((z + r) / c); cz++) {
        const key = cx * 8192 + cz;
        let l = this.rockMap.get(key);
        if (!l) this.rockMap.set(key, (l = []));
        l.push(o);
      }
    }
  }

  // a boulder: a dome hgt above the ground here (kind: its look)
  addRock(x, z, r, hgt, kind) {
    const R = this.rng;
    const g = this.heightAt(x, z);
    // (its look goes with the country it is in)
    if (!kind) kind = this.biome(x, z, this._b4 || (this._b4 = {})).rock > 0.5 ? 'sandstone' : 'granite';
    const rk = { x, z, r, top: g + hgt, base: g, rot: R() * TAU, sx: 0.8 + R() * 0.5, kind, seed: R() };
    this.rocks.push(rk);
    this.bucket(rk, x, z, r * 1.4);
    return rk;
  }

  // a ledge: a slab of rock across a track from s0 to s1 (lat0..lat1 across
  // it), its top a plane from top0 to top1, its front and back faces skewed
  // by a0 and a1 so one wheel meets the face first. face: { run, h, end }
  // slopes one end (0 the near end, 1 the far) down by h over run metres: a
  // steep rock face a tyre can claw up, where a square edge that tall would
  // stop it dead.
  addLedge(T, s0, s1, top0, top1, a0, a1, lat0, lat1, kind, face = null) {
    const mid = (s0 + s1) / 2;
    const p = this.trackPoint(T, mid);
    if (!kind) kind = this.biome(p.x, p.z, this._b4 || (this._b4 = {})).rock > 0.5 ? 'sandstone' : 'granite';
    const lc = (lat0 + lat1) / 2, hw = (lat1 - lat0) / 2;
    const L = { slab: true, ox: p.x + p.rx * lc, oz: p.z + p.rz * lc, fx: p.dx, fz: p.dz, rx: p.rx, rz: p.rz, u0: s0 - mid, u1: s1 - mid, t0: Math.tan(a0), t1: Math.tan(a1), top0, top1, hw, lip: 0.07, kind };
    L.yaw = Math.atan2(-p.dz, p.dx);
    if (face && face.h > 0.02) {
      L.fr = Math.min(0.45, face.run / (s1 - s0)); // (as a share of its length)
      L.faceH = face.h;
      L.faceEnd = face.end ? 1 : 0;
    }
    this.slabs.push(L);
    this.bucket(L, L.ox, L.oz, Math.hypot((s1 - s0) / 2 + hw * 0.6, hw) + 1);
    return L;
  }

  slabAt(L, x, z) {
    const dx = x - L.ox, dz = z - L.oz;
    const u = dx * L.fx + dz * L.fz, v = dx * L.rx + dz * L.rz;
    const a = L.u0 + v * L.t0, b = L.u1 + v * L.t1;
    const e = Math.min(u - a, b - u, L.hw - Math.abs(v));
    if (e <= 0) return -99;
    const k = (u - a) / (b - a);
    let y = L.top0 + (L.top1 - L.top0) * k;
    if (L.fr) {
      const d = L.faceEnd ? 1 - k : k;
      if (d < L.fr) y -= L.faceH * (1 - d / L.fr);
    }
    if (e < L.lip) y -= L.lip - Math.sqrt(L.lip * L.lip - (L.lip - e) * (L.lip - e));
    return y;
  }

  rockAt(x, z) {
    const list = this.rockMap.get(Math.floor(x / this.rockCell) * 8192 + Math.floor(z / this.rockCell));
    if (!list) return -99;
    let h = -99;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r.slab) {
        const y = this.slabAt(r, x, z);
        if (y > h) h = y;
        continue;
      }
      const dx = x - r.x, dz = z - r.z;
      const c = Math.cos(r.rot), s = Math.sin(r.rot);
      const u = (dx * c + dz * s) / (r.r * r.sx), v = (-dx * s + dz * c) / r.r;
      const d2 = u * u + v * v;
      if (d2 >= 1) continue;
      const y = r.top - r.r * 1.44 * (1 - Math.sqrt(1 - d2));
      if (y > h) h = y;
    }
    return h;
  }

  // ---- what the turtle's notes ask for along a track: boulders, ledges,
  // ponds (once the ground is there to stand them on)
  dress(T) {
    const R = this.rng;
    const at = (s, lat) => {
      const p = this.trackPoint(T, s);
      return [p.x + p.rx * lat, p.z + p.rz * lat];
    };
    for (const Z of T.zones) {
      const p = Z.p, len = Z.s1 - Z.s0;
      if (p.rocks) {
        // boulders on the wheel lines, one side then the other, and bigger
        // ones crowding the edges
        for (let s = Z.s0 + 3, k = 0; s < Z.s1 - 3; s += (2.2 + R() * 1.6) / p.rocks, k++) {
          const side = k % 2 ? 1 : -1;
          const big = p.rockR || 0.5;
          const r = big * (0.75 + R() * 0.6);
          this.addRock(...at(s, side * (0.35 + R() * 0.9)), r, r * (0.5 + R() * 0.3), p.rockKind);
        }
      }
      if (p.sides) {
        for (let s = Z.s0 + 1; s < Z.s1 - 1; s += (2.6 + R() * 2.2) / p.sides) {
          for (const side of [-1, 1]) {
            if (R() > 0.8) continue;
            const r = 0.7 + R() * 0.9;
            this.addRock(...at(s + R(), side * ((p.wide || T.w) + 0.7 + r * 0.6 + R() * 0.8)), r, r * (0.6 + R() * 0.45), p.rockKind);
          }
        }
      }
      if (p.steps) {
        // a staircase: slabs up the climb, each flat on top so its front
        // stands proud by what the track has climbed over its length
        const n = Math.max(1, Math.round(len / p.steps)), Ls = len / n;
        const hw = (p.wide || T.w) + 1.2;
        for (let k = 0; k < n; k++) {
          const a = Z.s0 + k * Ls, b = a + Ls;
          const sk = (j) => (j % 2 ? 1 : -1) * (p.skew ?? 0.24);
          const rise = this.trackH(T, b) - this.trackH(T, a);
          const up = rise >= 0;
          // (going up: level with the ground at its back, proud at its front)
          const top = up ? this.trackH(T, b) + 0.02 : this.trackH(T, a) + 0.02;
          // (p.face: the run of its sloped face; none is a square edge)
          const face = p.face ? { run: p.face, h: Math.abs(rise) + 0.1, end: up ? 0 : 1 } : null;
          this.addLedge(T, a, b + 0.3, top - (up ? 0.06 : 0), top - (up ? 0 : 0.06), sk(k), sk(k + 1), -hw, hw, p.rockKind, face);
        }
      }
      if (p.ledges) {
        // single ledges: [metres into the zone, length, lat0, lat1, skew]
        for (const [ds, ln, l0, l1, skw] of p.ledges) {
          const a = Z.s0 + ds, b = a + ln;
          const top = Math.max(this.trackH(T, a), this.trackH(T, b)) + 0.02;
          this.addLedge(T, a, b, top, top, skw || 0, -(skw || 0) * 0.6, l0, l1, p.rockKind);
        }
      }
      if (p.pond) {
        // standing water: level with the rim less p.pond, between the walls
        const lo = Math.min(...Array.from({ length: Math.ceil(len) + 1 }, (_, i) => this.trackH(T, Z.s0 + i)));
        const level = lo + p.pond;
        const m = this.trackPoint(T, (Z.s0 + Z.s1) / 2);
        this.ponds.push({ x: m.x, z: m.z, r: len / 2 + 6, level, zone: Z, t: T });
      }
    }
  }

  // standing water away from the dam (bog holes, fords), or -1e9
  pondAt(x, z) {
    for (let i = 0; i < this.ponds.length; i++) {
      const P = this.ponds[i];
      const dx = x - P.x, dz = z - P.z;
      if (dx * dx + dz * dz > P.r * P.r) continue;
      const q = this.nearestTrack(x, z, 6, this._qp || (this._qp = {}));
      if (!q || q.t !== P.t || q.s < P.zone.s0 || q.s > P.zone.s1) continue;
      return P.level;
    }
    return -1e9;
  }

  surfaceAt(x, z) {
    return this.ev(x, z, this._o).kind;
  }

  // for the 4WD: ground height (with boulders), grip and drag
  carGround(x, z, o) {
    const e = this.ev(x, z, this._o);
    let h = e.h, kind = e.kind, mu = e.mu, rr = e.rr;
    const r = this.rockAt(x, z);
    if (r > h) {
      h = r;
      kind = 'rock';
      mu = RSURF.rock.mu;
      rr = RSURF.rock.rr;
    }
    o.h = h;
    o.mu = mu;
    o.rr = rr;
    o.kind = kind;
    return o;
  }

  // ---- colours for the land mesh (noTrack: the land shader draws the
  // tracks itself; the cover is left in this.coverK for it)
  colorAt(x, z, h, slope, n, c, noTrack = false) {
    const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const b = this.biome(x, z, this._b3 || (this._b3 = {}));
    const e = this.damE(x, z);
    const litter = [0.115, 0.1, 0.055], moss = [0.05, 0.085, 0.03], sand = [0.76, 0.66, 0.49], scrub = [0.1, 0.125, 0.055], granite = [0.31, 0.235, 0.155], lichen = [0.19, 0.135, 0.09], dry = [0.33, 0.27, 0.12], clay = [0.5, 0.24, 0.09];
    // forest floor: leaf litter, greener in the gullies
    let col = mix(litter, moss, sm(-0.3, 0.5, N.fbm(x / 60, z / 60, 2)) * 0.8);
    this.coverK = 1;
    // sand country: white sand, grey-green scrub in patches
    if (b.sand > 0) {
      // (heath in clumps with clean edges: half-covered sand reads as grey)
      // (far away the mesh is too coarse to hold a clump's edge, and they
      // turn to speckle: there the heath is a soft wash over the sand)
      // (colorCell: the mesh's cell size, set by the range's own ground; the
      // far scenery beyond the park does not say, and it is coarse)
      const sc = (this.colorCell ?? 99) > 2.5 ? sm(-0.12, 0.3, N.fbm(x / 18, z / 18, 2)) * 0.8 : sm(0.04, 0.16, N.fbm(x / 18, z / 18, 2) + 0.12 * N2.noise(x / 2.3, z / 2.3));
      col = mix(col, mix(sand, scrub, sc * 0.9), b.sand);
    }
    // rock country: granite, dark with lichen in streaks, dry grass in the hollows
    if (b.rock > 0) {
      let r = mix(granite, lichen, sm(0.0, 0.6, N2.fbm(x / 9, z / 9, 2)) * 0.7);
      r = mix(r, dry, sm(0.25, 0.6, N.fbm(x / 26, z / 26, 2)) * (1 - sm(0.2, 0.5, slope)) * 0.8);
      col = mix(col, r, b.rock);
      this.coverK *= 1 - b.rock;
    }
    // steep ground anywhere is bare: clay banks in the forest, rock up high
    const steep = sm(0.5, 0.9, slope);
    col = mix(col, b.rock > 0.3 || h > 95 ? granite : mix(clay, [0.36, 0.2, 0.1], n), steep * 0.85);
    this.coverK *= 1 - steep;
    if (!noTrack) {
      const q = this.nearestTrack(x, z, 6, this._q3 || (this._q3 = {}));
      if (q) {
        const k = 1 - sm(q.w - 0.3, q.w + 1.4, q.d);
        const surf = q.t.surf;
        const base = surf === 'sand' ? [0.78, 0.69, 0.52] : surf === 'rock' ? [0.36, 0.28, 0.19] : [0.52, 0.27, 0.11];
        col = mix(col, base, k);
      }
    }
    // the camp's gravel, the dam's wet edge and its bed
    const kp = this.padK(x, z, 6);
    if (kp > 0) col = mix(col, [0.33, 0.29, 0.23], kp);
    if (e < 1.2) {
      col = mix(col, [0.42, 0.36, 0.26], sm(1.2, 1.06, e));
      if (h < 0.3) col = mix(col, [0.2, 0.2, 0.15], sm(0.3, -2.5, h));
    }
    c.setRGB(col[0], col[1], col[2]);
  }

  // what the land shader needs to draw the track here
  // (h: the ground here, for how far it is cut down below the track's level)
  trackAttr(x, z, o, h) {
    const q = this.nearestTrack(x, z, 14, this._q4 || (this._q4 = {}));
    o.cut = 0;
    if (!q) {
      o.lat = 14;
      o.s = o.rx = o.rz = o.w = o.surf = o.wet = 0;
      o.hw = 2.4;
      return o;
    }
    const T = q.t;
    const Z = T.zi[q.i] >= 0 ? this.zones[T.zi[q.i]] : null;
    const k = Z ? this.zoneK(Z, q.s) : 0;
    o.lat = q.lat;
    o.s = q.s;
    o.rx = q.rx;
    o.rz = q.rz;
    o.hw = lerp(T.w, (Z && Z.p.wide) || T.w, k);
    o.w = (1 - sm(o.hw + 2.5, o.hw + 5.5, q.d)) * (1 - this.padK(x, z, 3));
    const surf = (Z && Z.p.surf) || T.surf;
    o.surf = surf === 'sand' ? 0 : surf === 'rock' ? 2 : 1; // sand, clay, rock
    o.wet = Z && (Z.p.wet || Z.p.pond) ? k : 0;
    if (h !== undefined && Z && Z.p.washout && q.d < o.hw + 0.5) o.cut = clamp((q.h - h - 0.05) / (0.75 * Z.p.washout), 0, 1) * k;
    return o;
  }

  // ---- the courses: gates along each track, in order
  buildCourses() {
    this.courses = this.tracks
      .filter((T) => T.pay)
      .map((T) => {
        const gates = [];
        const add = (s, kind) => {
          const p = this.trackPoint(T, s);
          const Z = T.zi[this.indexAt(T, s)] >= 0 ? this.zones[T.zi[this.indexAt(T, s)]] : null;
          gates.push({ s, x: p.x, z: p.z, y: p.y, yaw: p.yaw, dx: p.dx, dz: p.dz, rx: p.rx, rz: p.rz, hw: ((Z && Z.p.wide) || T.w) + 1.4, kind });
        };
        const forced = T.marks.filter((m) => m.gate).map((m) => m.s);
        const START = 14, END = T.L - 12;
        add(START, 'start');
        let last = START;
        const cuts = [...forced.filter((s) => s > START + 30 && s < END - 30), END].sort((a, b) => a - b);
        for (const c of cuts) {
          // (even gaps of about 85 m between the ones the track asks for)
          const n = Math.max(1, Math.round((c - last) / 85));
          for (let k = 1; k <= n; k++) add(last + ((c - last) * k) / n, c === END && k === n ? 'finish' : 'gate');
          last = c;
        }
        return { id: T.id, name: T.name, grade: T.grade, pay: T.pay, par: T.par, blurb: T.blurb, deep: T.deep, track: T, gates, L: T.L };
      });
  }

  // the mini map: each track in its grade's colour
  paintMap(g, Np, size) {
    const px = (v) => (v / size + 0.5) * Np;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (const t of this.tracks) {
      g.strokeStyle = t.grade === 'black' ? '#15181c' : (GRADES[t.grade] || GRADES.green).col;
      g.lineWidth = 1.5;
      g.beginPath();
      for (let i = 0; i < t.n; i += 3) (i ? g.lineTo : g.moveTo).call(g, px(t.xs[i]), px(t.zs[i]));
      g.lineTo(px(t.xs[t.n - 1]), px(t.zs[t.n - 1]));
      g.stroke();
    }
  }

  // where a 4WD can be dropped: the camp, and the start of each track
  carSpots() {
    const out = [{ name: 'Camp', x: CAMP.x, z: CAMP.z + 6, yaw: Math.PI / 2 }];
    for (const c of this.courses) {
      const p = this.trackPoint(c.track, 4);
      out.push({ name: c.name, x: p.x, z: p.z, yaw: p.yaw });
    }
    return out;
  }

  covered(x, z) {
    return x > RPARK.x0 + 8 && x < RPARK.x1 - 8 && z > RPARK.z0 + 8 && z < RPARK.z1 - 8;
  }
}
