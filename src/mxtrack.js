// THE MX TRACK: a motocross circuit cut into the heath inside the Coast
// Track loop, on the Turquoise Coast. About 920 m of brown dirt, 8 m wide:
// a start straight with a gate and a timing line, banked berms in every
// corner, a whoops section, two tabletops, a double, a step-up, a roller
// and a rhythm section. A paddock on the south side, reached by a short
// track off the Coast Track. 4WDs can drive it too (nothing steeper than
// 30 degrees, and the gaps have floors).
//
// Plain maths like coastland.js: the land asks it for the height, the
// surface and the colours; the scene (mxscene.js) puts up the props; the
// lap timing reads where you are along it (near()).
//
// The same class lays out the JUMP PARK beside it (jumppark.js: big
// freestyle jumps on a loop of their own). The MX track owns it, and
// answers for both wherever the land asks about dirt, height or cover.

import { smoothstep, clamp } from './util.js';
import { JUMP_PARK } from './jumppark.js';

const sm = smoothstep;
const D2R = Math.PI / 180;

export const MX_W = 4; // half the track's width
// the line: straights (S, metres) and corners (R/L, radius, degrees) from
// the east end of the start straight, heading west. It closes on itself.
const START = { x: -90, z: -8, dx: -1, dz: 0 };
const PLAN = [
  ['S', 130], // 0 the start straight
  ['R', 22, 90], // 1 the first turn (a big berm)
  ['S', 170], // 2 whoops, then the big tabletop
  ['R', 20, 90], // 3
  ['S', 130], // 4 the double, then the step-up
  ['R', 18, 90], // 5
  ['S', 50], // 6 a roller
  ['R', 16, 90], // 7
  ['S', 76], // 8 the rhythm section
  ['L', 16, 90], // 9
  ['S', 36], // 10
  ['L', 16, 90], // 11
  ['S', 76], // 12 the small tabletop
  ['R', 18, 90], // 13
  ['S', 24], // 14
  ['R', 18, 90], // 15 onto the start straight
];
// the jumps and bumps: on which straight, how far along it
const FEAT = [
  { seg: 2, at: 20, kind: 'whoops', n: 10, pitch: 6.2, h: 0.42 },
  { seg: 2, at: 106, kind: 'table', up: 21, h: 2.2, top: 10, down: 16 },
  { seg: 4, at: 40, kind: 'double', up: 22, h: 1.7, back: 30, gap: 13, up2: 25, h2: 1.9, top: 1.2, down: 13 },
  { seg: 4, at: 86, kind: 'step', up: 24, h: 1.6, top: 12, down: 12 },
  { seg: 6, at: 19, kind: 'roller', len: 12, h: 0.9 },
  { seg: 8, at: 12, kind: 'roller', n: 3, len: 9, h: 0.85 }, // the rhythm section: roll it or jump it
  { seg: 12, at: 24, kind: 'table', up: 19, h: 1.5, top: 8, down: 14 },
];
// the start/finish line and the checkpoints (a lap counts only with every
// one passed, in order): which straight, how far along it
const LINE = { seg: 0, at: 20 };
const CPS = [
  { seg: 2, at: 96 },
  { seg: 4, at: 76 },
  { seg: 8, at: 55 },
  { seg: 12, at: 58 },
];
// the paddock: flat dirt beside the start straight (on its south side)
export const MX_PADDOCK = { x: -152, z: 22, w: 76, d: 24 };
// the way in: off the Coast Track (see coastland.js TRACKS)
export const MX_WAY = [[-160, 104], [-158, 74], [-155, 46], [-154, 34]];

const STEP = 1; // centre line samples (m)
const FS = 0.25; // feature profile samples (m)

// what makes a track: where it starts, its plan, its jumps, its line and
// checkpoints, its paddock, half its width, how its berms stand
const MX_DEF = { start: START, plan: PLAN, feat: FEAT, line: LINE, cps: CPS, paddock: MX_PADDOCK, hw: MX_W, bermMax: 1.5, bermK: 24 };

export class MxTrack {
  constructor(land, def = MX_DEF) {
    this.land = land;
    this.def = def;
    this.hw = def.hw;
    // (big: jumps the size of hills, whose sides run a long way out)
    this.big = !!def.big;
    this.side = def.side || 0;
    this.buildLine();
    this.buildBase();
    this.buildFeatures();
    this.buildBerms();
    this.buildGrid();
    // the paddock sits level with the start straight beside it
    const P = def.paddock;
    this.padH = P ? this.baseAt(P.s != null ? P.s : this.nearS(P.x, P.z - P.d / 2 - 12)) : 0;
    if (def === MX_DEF) {
      this.park = new MxTrack(land, JUMP_PARK);
      // (the park's dirt is drawn as the MX track's is: as a stretch of it
      // with no lines across, where its racing line runs down the middle)
      let best = 1e9;
      for (let s = this.lineS + 12; s < this.segS[1] - 8; s += 0.5) {
        const rl = Math.abs(1.5 * Math.sin(s * 0.0205 + 0.7) + 0.6 * Math.sin(s * 0.057));
        if (rl < best) {
          best = rl;
          this.plainS = s;
        }
      }
    }
  }

  // ---- the centre line: exact straights and arcs, sampled every metre
  buildLine() {
    const START = this.def.start, PLAN = this.def.plan;
    let x = START.x, z = START.z, dx = START.dx, dz = START.dz;
    const xs = [x], zs = [z], ks = [0];
    this.segS = [];
    let s = 0;
    for (const p of PLAN) {
      this.segS.push(s);
      if (p[0] === 'S') {
        const n = Math.round(p[1] / STEP);
        for (let i = 1; i <= n; i++) {
          xs.push(x + dx * i * STEP);
          zs.push(z + dz * i * STEP);
          ks.push(0);
        }
        x += dx * n * STEP;
        z += dz * n * STEP;
        s += n * STEP;
      } else {
        const r = p[1], ang = p[2] * D2R, sg = p[0] === 'R' ? 1 : -1;
        // (right of travel is (-dz, dx); a right turn swings towards it)
        const rx = -dz, rz = dx;
        const cx = x + rx * r * sg, cz = z + rz * r * sg;
        const len = r * ang, n = Math.max(2, Math.round(len / STEP));
        for (let i = 1; i <= n; i++) {
          const a = (ang * i) / n;
          const ddx = dx * Math.cos(a) + rx * sg * Math.sin(a), ddz = dz * Math.cos(a) + rz * sg * Math.sin(a);
          // the point: the centre, back out along the new right side
          xs.push(cx - -ddz * r * sg);
          zs.push(cz - ddx * r * sg);
          ks.push(sg / r);
        }
        const ndx = dx * Math.cos(ang) + rx * sg * Math.sin(ang), ndz = dz * Math.cos(ang) + rz * sg * Math.sin(ang);
        dx = ndx;
        dz = ndz;
        x = xs[xs.length - 1];
        z = zs[zs.length - 1];
        s += len;
      }
    }
    // (it closes on the start: drop the duplicate end point)
    this.closeErr = Math.hypot(x - START.x, z - START.z);
    xs.pop();
    zs.pop();
    ks.pop();
    const n = xs.length;
    this.n = n;
    this.xs = Float32Array.from(xs);
    this.zs = Float32Array.from(zs);
    this.kap = Float32Array.from(ks);
    this.ss = new Float32Array(n + 1);
    for (let i = 1; i <= n; i++) {
      const j = i % n;
      this.ss[i] = this.ss[i - 1] + Math.hypot(this.xs[j] - this.xs[i - 1], this.zs[j] - this.zs[i - 1]);
    }
    this.L = this.ss[n];
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) {
      x0 = Math.min(x0, this.xs[i]);
      x1 = Math.max(x1, this.xs[i]);
      z0 = Math.min(z0, this.zs[i]);
      z1 = Math.max(z1, this.zs[i]);
    }
    const P = this.def.paddock;
    if (P) {
      x0 = Math.min(x0, P.x - P.w / 2);
      x1 = Math.max(x1, P.x + P.w / 2);
      z0 = Math.min(z0, P.z - P.d / 2);
      z1 = Math.max(z1, P.z + P.d / 2);
    }
    this.box = { x0, x1, z0, z1 };
    const m = (this.margin = this.hw + Math.max(12, this.side + 4));
    this.bx0 = x0 - m;
    this.bx1 = x1 + m;
    this.bz0 = z0 - m;
    this.bz1 = z1 + m;
    this.lineS = this.def.line ? this.sOf(this.def.line) : 0;
    this.cps = (this.def.cps || []).map((c) => this.sOf(c));
  }

  sOf(c) {
    return this.segS[c.seg] + c.at;
  }

  // ---- the graded base: the natural ground along the line, smoothed hard
  buildBase() {
    const n = this.n, hs = new Float32Array(n);
    for (let i = 0; i < n; i++) hs[i] = this.land.base(this.xs[i], this.zs[i], false);
    const tmp = new Float32Array(n);
    const R = this.def.smooth || 24;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < n; i++) {
        let a = 0;
        for (let k = -R; k <= R; k++) a += hs[(i + k + n) % n];
        tmp[i] = a / (2 * R + 1);
      }
      hs.set(tmp);
    }
    this.hs = hs;
  }

  // ---- the jumps: one height profile along the line
  buildFeatures() {
    const m = Math.ceil(this.L / FS) + 2;
    const f = new Float32Array(m);
    const put = (s0, pts) => {
      for (let k = 0; k < pts.length - 1; k++) {
        const [a, ha] = pts[k], [b, hb] = pts[k + 1];
        for (let i = Math.ceil((s0 + a) / FS); i <= Math.floor((s0 + b) / FS); i++) {
          const u = (i * FS - s0 - a) / Math.max(1e-6, b - a);
          const h = ha + (hb - ha) * u;
          if (h > f[i]) f[i] = h;
        }
      }
    };
    const run = (deg, h) => h / Math.tan(deg * D2R);
    this.jumps = [];
    for (const F of this.def.feat) {
      const s0 = this.segS[F.seg] + F.at;
      if (F.kind === 'jump') {
        // a big jump: a curved take-off up to its lip, a saddle of dirt
        // across the gap (lower than both ends: come up short and you land
        // in it), the landing hill with a flat top, a long way down its far
        // side into a hollow below the grade, and the climb back out
        const a = F.ang * D2R, R = F.R;
        const L1 = R * Math.sin(a), H = R * (1 - Math.cos(a));
        const hk = H + (F.rise || 0);
        const sag = F.sag ?? 1.2;
        const fl = Math.max(0, H - sag), fr = Math.max(0, hk - sag);
        const xb = L1 + (H - fl) / Math.tan(55 * D2R); // the foot of the lip's back
        const xk = L1 + F.gap; // the knuckle
        const xf = xk - (hk - fr) / Math.tan(40 * D2R);
        const xt = xk + (F.top ?? 3);
        const d = F.down * D2R, Rr = F.runR || 16, dip = F.dip || 0;
        // (the knuckle's rounded over, not a corner)
        const Rk = F.kR || 9, xr = xt + Rk * Math.sin(d), hr = hk - Rk * (1 - Math.cos(d));
        const hb = -dip + Rr * (1 - Math.cos(d)); // where the slope starts to ease
        const xs = xr + (hr - hb) / Math.tan(d);
        const xe = xs + Rr * Math.sin(d);
        const out = dip > 0 ? F.out || 30 : 0;
        const prof = (x) => {
          if (x <= 0) return 0;
          if (x <= L1) return R - Math.sqrt(R * R - x * x);
          if (x <= xb) return H + ((fl - H) * (x - L1)) / (xb - L1);
          if (x <= xf) return fl + ((fr - fl) * (x - xb)) / Math.max(1e-6, xf - xb);
          if (x <= xk) return fr + ((hk - fr) * (x - xf)) / (xk - xf);
          if (x <= xt) return hk;
          if (x <= xr) return hk - (Rk - Math.sqrt(Rk * Rk - (x - xt) * (x - xt)));
          if (x <= xs) return hr - (x - xr) * Math.tan(d);
          if (x <= xe) {
            const u = xe - x;
            return -dip + Rr - Math.sqrt(Rr * Rr - u * u);
          }
          if (x <= xe + out) return -dip * (0.5 + 0.5 * Math.cos((Math.PI * (x - xe)) / out));
          return 0;
        };
        for (let i = Math.ceil(s0 / FS); i <= Math.floor((s0 + xe + out) / FS); i++) f[i] = prof(i * FS - s0);
        this.jumps.push({ kind: F.kind, name: F.name, s0, s1: s0 + xe + out, lip: s0 + L1, h: H, hk, knuckle: s0 + xk, land0: s0 + xt, land1: s0 + xe, ang: F.ang, dip, gap: F.gap, real: fl <= 0.01, send: F.send || 0, run: Math.min(F.at - 4, F.run || 36) });
      } else if (F.kind === 'whoops') {
        for (let i = Math.ceil(s0 / FS); i <= Math.floor((s0 + F.n * F.pitch) / FS); i++) {
          const u = (i * FS - s0) / F.pitch;
          f[i] = Math.max(f[i], F.h * (0.5 - 0.5 * Math.cos(u * Math.PI * 2)));
        }
        this.jumps.push({ kind: F.kind, s0, s1: s0 + F.n * F.pitch });
      } else if (F.kind === 'roller') {
        const n = F.n || 1;
        for (let i = Math.ceil(s0 / FS); i <= Math.floor((s0 + F.len * n) / FS); i++) {
          const u = (i * FS - s0) / F.len;
          f[i] = Math.max(f[i], F.h * (0.5 - 0.5 * Math.cos(u * Math.PI * 2)));
        }
        this.jumps.push({ kind: n > 1 ? 'rhythm' : F.kind, s0, s1: s0 + F.len * n });
      } else if (F.kind === 'table' || F.kind === 'step') {
        const a = run(F.up, F.h), b = a + F.top, c = b + run(F.down, F.h);
        put(s0, [[0, 0], [a, F.h], [b, F.h], [c, 0]]);
        this.jumps.push({ kind: F.kind, s0, s1: s0 + c, lip: s0 + a, h: F.h });
      } else if (F.kind === 'double') {
        const lip = run(F.up, F.h), back = lip + run(F.back, F.h);
        const crest = lip + F.gap, foot = crest - run(F.up2, F.h2), top = crest + F.top, end = top + run(F.down, F.h2);
        put(s0, [[0, 0], [lip, F.h], [back, 0]]);
        put(s0, [[foot, 0], [crest, F.h2], [top, F.h2], [end, 0]]);
        this.jumps.push({ kind: F.kind, s0, s1: s0 + end, lip: s0 + lip, h: F.h });
      } else if (F.kind === 'rhythm') {
        for (let k = 0; k < F.n; k++) {
          const a = run(F.up, F.h), b = a + F.top, c = b + run(F.down, F.h);
          put(s0 + k * F.gap, [[0, 0], [a, F.h], [b, F.h], [c, 0]]);
        }
        this.jumps.push({ kind: F.kind, s0, s1: s0 + (F.n - 1) * F.gap + 6 });
      }
    }
    // round the lips and the feet a touch (a groomed jump, not a box)
    const g = f.slice();
    for (let i = 2; i < m - 2; i++) g[i] = (f[i - 2] + f[i - 1] * 2 + f[i] * 2 + f[i + 1] * 2 + f[i + 2]) / 8;
    this.feat = g;
  }

  // ---- the berms: how tall the outside wall stands, signed (+: a right
  // turn, its wall on the left), ramping in and out of each corner
  buildBerms() {
    const n = this.n, b = new Float32Array(n);
    const R = 7;
    for (let i = 0; i < n; i++) {
      let a = 0;
      for (let k = -R; k <= R; k++) a += this.kap[(i + k + n) % n];
      const kk = a / (2 * R + 1);
      b[i] = Math.sign(kk) * Math.min(this.def.bermMax, Math.abs(kk) * this.def.bermK);
    }
    this.berm = b;
  }

  // ---- a grid of the line's pieces for quick lookups
  buildGrid() {
    this.cell = 16;
    this.grid = new Map();
    const m = this.margin;
    for (let i = 0; i < this.n; i++) {
      const j = (i + 1) % this.n;
      const x0 = Math.min(this.xs[i], this.xs[j]) - m, x1 = Math.max(this.xs[i], this.xs[j]) + m;
      const z0 = Math.min(this.zs[i], this.zs[j]) - m, z1 = Math.max(this.zs[i], this.zs[j]) + m;
      for (let cx = Math.floor(x0 / this.cell); cx <= Math.floor(x1 / this.cell); cx++) {
        for (let cz = Math.floor(z0 / this.cell); cz <= Math.floor(z1 / this.cell); cz++) {
          const key = cx * 8192 + cz;
          let l = this.grid.get(key);
          if (!l) this.grid.set(key, (l = []));
          l.push(i);
        }
      }
    }
  }

  // the nearest point on the line: { s, lat (+: right of travel), d, rx, rz, dx, dz }
  near(x, z, o = {}) {
    if (x < this.bx0 || x > this.bx1 || z < this.bz0 || z > this.bz1) return null;
    const l = this.grid.get(Math.floor(x / this.cell) * 8192 + Math.floor(z / this.cell));
    if (!l) return null;
    let best = 1e18, bi = -1, bu = 0;
    for (let k = 0; k < l.length; k++) {
      const i = l[k], j = (i + 1) % this.n;
      const ax = this.xs[i], az = this.zs[i];
      const vx = this.xs[j] - ax, vz = this.zs[j] - az;
      const L2 = vx * vx + vz * vz || 1;
      let u = ((x - ax) * vx + (z - az) * vz) / L2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const px = ax + vx * u - x, pz = az + vz * u - z;
      const d2 = px * px + pz * pz;
      if (d2 < best) {
        best = d2;
        bi = i;
        bu = u;
      }
    }
    if (bi < 0) return null;
    const j = (bi + 1) % this.n;
    const vx = this.xs[j] - this.xs[bi], vz = this.zs[j] - this.zs[bi];
    const len = Math.hypot(vx, vz) || 1;
    o.i = bi;
    o.u = bu;
    o.s = this.ss[bi] + (this.ss[bi + 1] - this.ss[bi]) * bu;
    o.dx = vx / len;
    o.dz = vz / len;
    o.rx = -o.dz;
    o.rz = o.dx;
    o.lat = (x - this.xs[bi]) * o.rx + (z - this.zs[bi]) * o.rz;
    o.d = Math.sqrt(best);
    return o;
  }

  nearS(x, z) {
    const q = this.near(x, z, {});
    return q ? q.s : 0;
  }

  // a point s metres along: position, direction, right side, yaw
  pointAt(s) {
    s = ((s % this.L) + this.L) % this.L;
    let lo = 0, hi = this.n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.ss[mid] <= s) lo = mid;
      else hi = mid;
    }
    const i = lo, j = (i + 1) % this.n;
    const u = (s - this.ss[i]) / Math.max(1e-6, this.ss[i + 1] - this.ss[i]);
    const x = this.xs[i] + (this.xs[j] - this.xs[i]) * u, z = this.zs[i] + (this.zs[j] - this.zs[i]) * u;
    const dx = this.xs[j] - this.xs[i], dz = this.zs[j] - this.zs[i];
    const l = Math.hypot(dx, dz) || 1;
    return { x, z, dx: dx / l, dz: dz / l, rx: -dz / l, rz: dx / l, yaw: Math.atan2(-dz, dx), i };
  }

  // the graded line's height, the jumps, the berm, all at s
  baseAt(s) {
    const t = (((s % this.L) + this.L) % this.L) / STEP;
    const i = Math.floor(t), u = t - i;
    const a = this.hs[i % this.n], b = this.hs[(i + 1) % this.n];
    return a + (b - a) * u;
  }
  featAt(s) {
    const t = clamp(s / FS, 0, this.feat.length - 1.001);
    const i = Math.floor(t), u = t - i;
    return this.feat[i] + (this.feat[i + 1] - this.feat[i]) * u;
  }
  bermAt(s) {
    const t = (((s % this.L) + this.L) % this.L) / STEP;
    const i = Math.floor(t), u = t - i;
    const a = this.berm[i % this.n], b = this.berm[(i + 1) % this.n];
    return a + (b - a) * u;
  }

  // on the run at a big jump, or on its take-off: the pace it was built
  // for (m/s; less as the take-off climbs, as a bike rolling up it loses).
  // 0 anywhere else.
  sendAt(x, z) {
    if (x < this.bx0 || x > this.bx1 || z < this.bz0 || z > this.bz1) return 0;
    const q = this.near(x, z, this._q5 || (this._q5 = {}));
    if (!q || q.d > this.hw + 1) return 0;
    for (let i = 0; i < this.jumps.length; i++) {
      const J = this.jumps[i];
      if (J.send > 0 && q.s > J.s0 - J.run && q.s < J.lip + 0.5) return Math.sqrt(Math.max(9, J.send * J.send - 19.62 * Math.max(0, this.featAt(q.s))));
    }
    return 0;
  }

  // how much (x, z) is the paddock, with a margin
  padK(x, z, m) {
    const P = this.def.paddock;
    if (!P) return 0;
    return sm(P.w / 2 + m, P.w / 2, Math.abs(x - P.x)) * sm(P.d / 2 + m, P.d / 2, Math.abs(z - P.z));
  }

  // the track's ground here, given the land's: h back if it's off the track
  heightAt(x, z, h) {
    h = this.heightOwn(x, z, h);
    return this.park ? this.park.heightOwn(x, z, h) : h;
  }

  heightOwn(x, z, h) {
    if (x < this.bx0 || x > this.bx1 || z < this.bz0 || z > this.bz1) return h;
    const pk = this.padK(x, z, 7);
    if (pk > 0) h = h + (this.padH - h) * pk;
    const q = this.near(x, z, this._q || (this._q = {}));
    if (!q) return h;
    const hw = this.hw, d = q.d;
    const B = this.bermAt(q.s), H = Math.abs(B);
    // (u: across the track towards the outside of the corner)
    const u = B >= 0 ? -q.lat : q.lat;
    const reach = hw + Math.max(8, this.side + 0.5) + (H > 0.05 && u > 0 ? 3.5 : 0);
    if (d > reach) return h;
    let ht = this.baseAt(q.s);
    // the berm: the outside of the corner banked up, steepest at the top,
    // then a crest and its back down into the heath
    if (H > 0.02) {
      if (u <= hw) {
        const t = clamp((u + hw) / (2 * hw), 0, 1);
        ht += H * t * t;
      } else ht += H * (1 - sm(hw + 0.9, hw + 4.5, u));
    }
    // the jumps, falling away steeply at their sides (a jump the size of a
    // hill: at the slope loose dirt lies at, however far out that takes it)
    const ft = this.featAt(q.s);
    const fs = this.big ? ft * (1 - sm(hw - 0.3, hw - 0.3 + Math.max(2.5, Math.min(this.side, 1.55 * Math.abs(ft))), d)) : 0;
    if (!this.big) ht += ft * (1 - sm(hw - 0.3, hw + 2.2, d));
    // the groomer's windrow of loose dirt down each edge (a berm has its own)
    const outer = H > 0.25 && u > 0;
    if (!outer) ht += 0.2 * Math.exp(-(((d - hw - 0.75) / 0.38) ** 2));
    // cut into the heath: blend back to the land over a few metres
    const w = 1 - sm(outer ? hw + 4.5 : hw + 1.4, outer ? hw + 11 : hw + 8, d);
    return h + (ht - h) * w + fs;
  }

  // dirt here? (the track, its berms and the paddock)
  isDirt(x, z) {
    return this.dirtOwn(x, z) || (!!this.park && this.park.dirtOwn(x, z));
  }

  dirtOwn(x, z) {
    if (x < this.bx0 || x > this.bx1 || z < this.bz0 || z > this.bz1) return false;
    if (this.padK(x, z, 0.5) > 0.5) return true;
    const q = this.near(x, z, this._q2 || (this._q2 = {}));
    if (!q) return false;
    return q.d < this.dirtW(q);
  }
  // how wide the dirt runs at this point (on this side)
  dirtW(q) {
    const B = this.bermAt(q.s), u = B >= 0 ? -q.lat : q.lat;
    let w = this.hw + 1.25;
    if (Math.abs(B) > 0.25 && u > 0) w = this.hw + 3.6;
    const ft = this.featAt(q.s);
    if (ft > 0.15) w = Math.max(w, this.hw + 2.4);
    // (a hill of a jump is dirt all the way down its sides)
    if (this.big) w = Math.max(w, this.hw + 0.6 + Math.min(this.side, 1.55 * Math.abs(ft)));
    return w;
  }

  // for the land's colours and shader: how much it's track (k), where
  // across (lat) and along (s) it is; cleared: the bare ground round it
  attr(x, z, o) {
    this.attrOwn(x, z, o);
    if (this.park && o.k <= 0 && o.pad <= 0) {
      this.park.attrOwn(x, z, o);
      o.s = this.plainS;
      // (its dirt's wider: the edges are drawn where its own edges are)
      o.lat *= this.hw / this.park.hw;
    }
    return o;
  }

  attrOwn(x, z, o) {
    o.k = 0;
    o.lat = 0;
    o.s = 0;
    o.pad = 0;
    if (x < this.bx0 || x > this.bx1 || z < this.bz0 || z > this.bz1) return o;
    o.pad = this.padK(x, z, 1.5);
    const q = this.near(x, z, this._q3 || (this._q3 = {}));
    if (!q) return o;
    const w = this.dirtW(q);
    o.k = 1 - sm(w - 0.6, w + 1.4, q.d);
    o.lat = q.lat;
    o.s = q.s;
    o.feat = this.featAt(q.s);
    return o;
  }

  // the cleared ground round the whole facility (0..1): few shrubs
  cleared(x, z) {
    const c = this.clearedOwn(x, z);
    return this.park ? Math.max(c, this.park.clearedOwn(x, z)) : c;
  }

  clearedOwn(x, z) {
    const b = this.box;
    const ex = Math.max(0, b.x0 - 14 - x, x - b.x1 - 14), ez = Math.max(0, b.z0 - 14 - z, z - b.z1 - 10);
    return 1 - sm(0, 18, Math.hypot(ex, ez));
  }

  // room for a shrub, a rock or a post here?
  clearOf(x, z, gap = 0) {
    return this.clearOwn(x, z, gap) && (!this.park || this.park.clearOwn(x, z, gap));
  }

  clearOwn(x, z, gap = 0) {
    if (x < this.bx0 - gap || x > this.bx1 + gap || z < this.bz0 - gap || z > this.bz1 + gap) return true;
    if (this.padK(x, z, 4 + gap) > 0) return false;
    const q = this.near(x, z, this._q4 || (this._q4 = {}));
    return !q || q.d > this.dirtW(q) + 2.5 + gap;
  }
}
