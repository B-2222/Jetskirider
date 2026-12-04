// TURQUOISE COAST: a stretch of the WA coast north of Perth. A calm,
// sheltered bay with a white sand beach (skis and boats ride in it, and can
// run up onto the sand), the big bare white dunes the area is famous for,
// and behind the beach a 4WD park cut through low coastal heath and
// limestone: sand tracks, a limestone rock garden, axle twisters, a mud bog,
// a creek crossing, and an orange clay ridge with three graded hill climbs
// (green, blue, black) up to a lookout.
//
// Plain maths (no three.js): the terrain grid, the 4WD physics, the minimap
// and the renderer all read the same land. heightAt() is the full-detail
// ground (ruts, shelves, twisters); carGround() adds the boulders and says
// what the surface is (sand, clay, rock, mud...), which the tyres use.
//
// Axes: +z is out to sea, -z is inland.

import { makeNoise2D, smoothstep, clamp, lerp, makeRng } from './util.js';

const N = makeNoise2D(6117);
const N2 = makeNoise2D(911);
const sm = smoothstep;
const TAU = Math.PI * 2;

export const SHORE = 260; // the waterline at the middle of the bay
export const CAR_PARK = { x: 0, z: 118, w: 70, d: 34 };
// the boat ramp: a sealed road from the car park down through the dunes,
// then a concrete ramp into a dredged channel in the bay
export const RAMP = { x: 24, hw: 3.5 };
export const RIDGE_TOP = -705; // the crest line of the clay ridge
export const RIDGE_H = 44;

// surfaces: grip (mu) and rolling drag (rr) for the tyres
export const SURF = {
  sand: { mu: 0.62, rr: 0.085 }, // soft, dry, deep
  beach: { mu: 0.8, rr: 0.03 }, // firm wet sand at the waterline
  track: { mu: 0.74, rr: 0.035 }, // packed sand two-track
  heath: { mu: 0.7, rr: 0.06 }, // off the track: low scrub and sand
  clay: { mu: 0.88, rr: 0.022 }, // the orange ridge
  rock: { mu: 0.95, rr: 0.015 }, // limestone
  mud: { mu: 0.3, rr: 0.15 },
  bank: { mu: 0.6, rr: 0.06 }, // the creek's wet, sandy banks
  seal: { mu: 1.0, rr: 0.012 }, // the car park
};

// ---------------------------------------------------------------- tracks
// control points (x, z); each track is a Catmull-Rom spline sampled every 2 m
const TRACKS = [
  {
    id: 'loop',
    name: 'Coast Track',
    w: 2.6,
    closed: true,
    pts: [[0, 112], [-160, 104], [-330, 86], [-480, 40], [-560, -40], [-590, -130], [-560, -210], [-470, -262], [-360, -285], [-250, -298], [-130, -310], [0, -330], [110, -326], [215, -300], [330, -240], [420, -170], [520, -90], [640, -10], [720, 70], [640, 140], [470, 150], [300, 140], [160, 124]],
  },
  { id: 'beach', name: 'Beach access', w: 3, pts: [[0, 112], [6, 150], [4, 190], [0, 230], [-4, 262]] },
  { id: 'spur', name: 'To the hill climbs', w: 2.6, pts: [[0, -330], [-6, -400], [-4, -460], [0, -500]] },
  { id: 'base', name: 'Ridge base', w: 3, pts: [[-210, -505], [-100, -500], [0, -500], [100, -500], [210, -505]] },
  { id: 'top', name: 'Ridge top', w: 3, pts: [[-230, -735], [-120, -728], [0, -730], [120, -728], [230, -735]] },
];
// the three hill climbs up the ridge face: x, grade (deg), name, colour
export const CLIMBS = [
  { x: -150, deg: 15, name: 'Green climb', grade: 'green' },
  { x: 0, deg: 24, name: 'Blue climb', grade: 'blue' },
  { x: 150, deg: 32, name: 'Black climb', grade: 'black' },
];
// the park's features along the loop: [from s, to s] filled in at build
export const FEATURES = {
  rock: { name: 'Limestone rock garden', x: -575, z: -120, r: 95 },
  twist: { name: 'Axle twisters', x: -300, z: -292, r: 70 },
  bog: { name: 'Mud bog', x: -10, z: -330, r: 34 },
  creek: { name: 'Creek crossing', x: 230, z: -292, r: 40 },
  dunes: { name: 'The big dunes', x: 900, z: -120, r: 420 },
};

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
function sampleSpline(pts, closed, step = 2) {
  const P = closed ? pts : [pts[0], ...pts, pts[pts.length - 1]];
  const n = closed ? P.length : P.length - 3;
  const out = [];
  for (let i = 0; i < n; i++) {
    const g = (k) => P[closed ? (i + k - 1 + P.length) % P.length : i + k];
    const a = g(0), b = g(1), c = g(2), d = g(3);
    const len = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const m = Math.max(1, Math.ceil(len / step));
    for (let j = 0; j < m; j++) {
      const t = j / m;
      out.push([catmull(a[0], b[0], c[0], d[0], t), catmull(a[1], b[1], c[1], d[1], t)]);
    }
  }
  if (!closed) out.push(pts[pts.length - 1].slice());
  else out.push(out[0].slice());
  return out;
}

// ---------------------------------------------------------------- the land
export class CoastLand {
  constructor() {
    this.size = 4096;
    this.res = 768;
    this.rng = makeRng(4207);
    this.buildTracks();
    this.buildRocks();
  }

  // ---- the coast: where the water's edge is, for this x
  shoreZ(x) {
    const ax = Math.abs(x);
    // a sheltered crescent between two limestone points
    let z = SHORE + 0.00034 * x * x + 5 * N.noise(x / 120, 3.1);
    const point = Math.exp(-(((ax - 780) / 110) ** 2));
    z += 330 * point;
    // past the points the coast runs straight on
    z = ax > 780 ? Math.max(z, lerp(SHORE + 0.00034 * 780 * 780, 520, sm(780, 1400, ax)) + 330 * point) : z;
    return z;
  }

  // ---- the natural ground (no tracks or features)
  base(x, z, detail = true) {
    const zs = this.shoreZ(x);
    const d = zs - z; // metres inland (negative: out to sea)
    if (d < 0) {
      // the sea floor: a shallow sandy bay with seagrass, deeper outside the points
      const shelter = 1 - sm(650, 900, Math.abs(x));
      let h = -lerp(0.5, 4.5, sm(0, 160, -d)) - lerp(0, 5, sm(140, 520, -d)) - (1 - shelter) * 10 * sm(60, 500, -d);
      h -= sm(500, 1400, -d) * 14;
      if (detail) h += 0.35 * N.noise(x / 22, z / 22);
      if (d > -14) h = lerp(h, 0.15 + 0.012 * d, sm(-14, 0, d)); // the swash slope
      return h;
    }
    // beach face, berm, dry sand
    let h = 1.9 * sm(0, 34, d) + 0.015 * d * (1 - sm(0, 34, d));
    // the foredune
    const fore = sm(55, 85, d) * (1 - sm(105, 150, d)) * (5 + 2.5 * N.fbm(x / 60, 2.1, 2));
    // behind: low rolling heath on sand over limestone
    const heath = sm(95, 170, d) * (6 + 5 * N.fbm(x / 260, z / 260, 3) + 1.6 * N.fbm(x / 48, z / 48, 2));
    h += Math.max(fore, heath * 0.75) + heath * 0.25;
    // the clay ridge: a steep face up to a plateau, low hills behind
    const rf = sm(RIDGE_TOP + 70, RIDGE_TOP, z); // 0 at the base, 1 at the crest
    const ridge = RIDGE_H * Math.pow(rf, 1.15) * (1 - 0.25 * sm(500, 900, Math.abs(x)));
    h += ridge + sm(RIDGE_TOP, RIDGE_TOP - 400, z) * 10 * (0.5 + 0.5 * N.fbm(x / 300, z / 300, 2));
    // the big white dunes (east): bare transverse dunes up to ~28 m
    const dz = this.duneK(x, z);
    if (dz > 0) {
      const w = 0.55; // the wind's angle
      const a = (x * Math.cos(w) + z * Math.sin(w)) / 95 + 0.9 * N.fbm(x / 210, z / 210, 2);
      const crest = Math.pow(1 - Math.abs(Math.sin(a * Math.PI)), 1.6); // sharp crests, wide troughs
      const big = 0.55 + 0.45 * N.fbm(x / 340 + 5, z / 340, 2);
      h += dz * (26 * crest * big + 6 * N.fbm(x / 120, z / 120, 2));
    }
    // the far hills
    const ex = Math.max(0, Math.abs(x) - 1300), ez = Math.max(0, -z - 950);
    h += 0.05 * (ex + ez) + 40 * sm(0, 700, ex + ez) * (0.5 + 0.5 * N.fbm(x / 400, z / 400, 2));
    if (detail) {
      h += 0.18 * N.noise(x / 6, z / 6) * sm(30, 60, d); // hummocks
    }
    return h;
  }

  // how much this is the dune field
  duneK(x, z) {
    const dx = (x - 900) / 470, dz = (z + 120) / 330;
    return sm(1.0, 0.6, Math.hypot(dx, dz)) * sm(40, 110, this.shoreZ(x) - z);
  }

  // ---- tracks
  buildTracks() {
    this.tracks = [];
    this.cell = 24;
    this.grid = new Map();
    const climbs = CLIMBS.map((c) => {
      const len = (RIDGE_H + 2) / Math.tan((c.deg * Math.PI) / 180);
      const zTop = RIDGE_TOP - 18;
      return { id: 'climb-' + c.grade, name: c.name, w: 3, climb: c, pts: [[c.x, zTop + len + 26], [c.x, zTop + len], [c.x, zTop], [c.x, zTop - 14]] };
    });
    for (const t of [...TRACKS, ...climbs]) {
      const p = sampleSpline(t.pts, !!t.closed, t.climb ? 1 : 2);
      const n = p.length;
      const xs = new Float32Array(n), zs = new Float32Array(n), ss = new Float32Array(n), hs = new Float32Array(n);
      let s = 0;
      for (let i = 0; i < n; i++) {
        xs[i] = p[i][0];
        zs[i] = p[i][1];
        if (i) s += Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
        ss[i] = s;
        hs[i] = this.base(xs[i], zs[i], false);
      }
      // grade it: the track follows a smoothed version of the ground
      const sm2 = new Float32Array(n);
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < n; i++) {
          let a = 0, w = 0;
          for (let k = -6; k <= 6; k++) {
            const j = t.closed ? (i + k + n) % n : clamp(i + k, 0, n - 1);
            a += hs[j];
            w++;
          }
          sm2[i] = a / w;
        }
        hs.set(sm2);
      }
      if (t.climb) {
        // a straight graded climb from the base to the crest
        const c = t.climb;
        const k = Math.tan((c.deg * Math.PI) / 180);
        const zTop = RIDGE_TOP - 18;
        const len = (RIDGE_H + 2) / k;
        const hTop = this.base(c.x, zTop, false);
        for (let i = 0; i < n; i++) {
          const along = zs[i] - zTop; // metres before the crest
          if (along >= len) hs[i] = hTop - len * k;
          else if (along > 0) hs[i] = hTop - along * k;
          else hs[i] = hTop;
        }
        // round off the foot of the climb (a sudden 32° face catches the bull
        // bar); the crest stays put so the ridge-top track meets it level
        for (let pass = 0; pass < 4; pass++) {
          const tmp = hs.slice();
          for (let i = 3; i < n - 3; i++) if (zs[i] - zTop > len * 0.5) hs[i] = (tmp[i - 3] + tmp[i - 2] + tmp[i - 1] + tmp[i] + tmp[i + 1] + tmp[i + 2] + tmp[i + 3]) / 7;
        }
      }
      // tracks through the car park run in level with it
      for (let i = 0; i < n; i++) {
        const kp = this.padK(xs[i], zs[i], 28);
        if (kp > 0) hs[i] = lerp(hs[i], this.padH(), kp);
      }
      const tr = { ...t, xs, zs, ss, hs, n, L: s };
      const ti = this.tracks.length;
      this.tracks.push(tr);
      // bucket the segments
      for (let i = 0; i < n - 1; i++) {
        const x0 = Math.min(xs[i], xs[i + 1]) - 12, x1 = Math.max(xs[i], xs[i + 1]) + 12;
        const z0 = Math.min(zs[i], zs[i + 1]) - 12, z1 = Math.max(zs[i], zs[i + 1]) + 12;
        for (let cx = Math.floor(x0 / this.cell); cx <= Math.floor(x1 / this.cell); cx++) {
          for (let cz = Math.floor(z0 / this.cell); cz <= Math.floor(z1 / this.cell); cz++) {
            const key = cx * 8192 + cz;
            let l = this.grid.get(key);
            if (!l) this.grid.set(key, (l = []));
            l.push(ti, i);
          }
        }
      }
    }
    this.loop = this.tracks[0];
    // where along the loop each feature sits
    for (const f of Object.values(FEATURES)) {
      const q = this.nearestTrack(f.x, f.z, 400);
      f.s = q && q.t === this.loop ? q.s : 0;
    }
  }

  // the nearest track point: { t, s, lat (+ = right of travel), h, d, w }
  nearestTrack(x, z, maxD = 10, out = null) {
    const l = this.grid.get(Math.floor(x / this.cell) * 8192 + Math.floor(z / this.cell));
    if (!l && maxD <= this.cell) return null;
    let best = maxD * maxD, bt = null, bi = 0, bu = 0, blat = 0, brx = 0, brz = 0;
    const scan = (list) => {
      for (let k = 0; k < list.length; k += 2) {
        const t = this.tracks[list[k]], i = list[k + 1];
        const ax = t.xs[i], az = t.zs[i], bx = t.xs[i + 1], bz = t.zs[i + 1];
        const vx = bx - ax, vz = bz - az;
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
          // right of travel: (vx, vz) turned right is (-vz, vx) in this frame (+z right of +x)
          const l = Math.sqrt(L2);
          blat = ((x - ax) * -vz + (z - az) * vx) / l;
          brx = -vz / l;
          brz = vx / l;
        }
      }
    };
    if (l) scan(l);
    else {
      // (a wide search: every track)
      for (let ti = 0; ti < this.tracks.length; ti++) {
        const t = this.tracks[ti];
        const all = [];
        for (let i = 0; i < t.n - 1; i++) all.push(ti, i);
        scan(all);
      }
    }
    if (!bt) return null;
    const o = out || {};
    o.t = bt;
    o.s = bt.ss[bi] + (bt.ss[bi + 1] - bt.ss[bi]) * bu;
    o.h = bt.hs[bi] + (bt.hs[bi + 1] - bt.hs[bi]) * bu;
    o.lat = blat;
    o.d = Math.sqrt(best);
    o.w = bt.w;
    o.rx = brx; // the right of travel (lat grows this way)
    o.rz = brz;
    return o;
  }

  // ---- boulders: limestone, mostly in the rock garden and on the points
  buildRocks() {
    this.rocks = [];
    this.rockCell = 16;
    this.rockMap = new Map();
    const R = this.rng;
    const add = (x, z, r, hgt, kind = 'lime') => {
      const g = this.heightAt(x, z);
      const rk = { x, z, r, top: g + hgt, rot: R() * TAU, sx: 0.8 + R() * 0.5, kind };
      this.rocks.push(rk);
      const c = this.rockCell;
      for (let cx = Math.floor((x - r * 1.4) / c); cx <= Math.floor((x + r * 1.4) / c); cx++) {
        for (let cz = Math.floor((z - r * 1.4) / c); cz <= Math.floor((z + r * 1.4) / c); cz++) {
          const key = cx * 8192 + cz;
          let l = this.rockMap.get(key);
          if (!l) this.rockMap.set(key, (l = []));
          l.push(rk);
        }
      }
    };
    // the rock garden: boulders on and beside the track (some you must
    // climb over, the big ones you pick a line round)
    const F = FEATURES.rock;
    const q = {};
    for (let i = 0; i < 260; i++) {
      const a = R() * TAU, rr = Math.sqrt(R()) * F.r;
      const x = F.x + Math.cos(a) * rr, z = F.z + Math.sin(a) * rr;
      const t = this.nearestTrack(x, z, 12, q);
      const onTrack = t && t.d < t.w + 1;
      const r = onTrack ? 0.35 + R() * 0.5 : 0.5 + R() * 1.4;
      add(x, z, r, r * (0.45 + R() * 0.35));
    }
    // scattered limestone through the heath
    for (let i = 0; i < 420; i++) {
      const x = -1000 + R() * 2200, z = -900 + R() * 1050;
      if (this.duneK(x, z) > 0.2) continue;
      const t = this.nearestTrack(x, z, 8, q);
      if (t && t.d < t.w + 3) continue;
      const r = 0.4 + R() * 1.3;
      add(x, z, r, r * (0.4 + R() * 0.4));
    }
    // the limestone points at the ends of the bay
    for (let i = 0; i < 260; i++) {
      const s = R() < 0.5 ? -1 : 1;
      const x = s * (720 + R() * 140), z = this.shoreZ(x) - 30 + R() * 90;
      const r = 1 + R() * 2.6;
      add(x, z, r, r * (0.4 + R() * 0.5));
    }
  }

  // the top of a boulder here, or -99
  rockAt(x, z) {
    const list = this.rockMap.get(Math.floor(x / this.rockCell) * 8192 + Math.floor(z / this.rockCell));
    if (!list) return -99;
    let h = -99;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const dx = x - r.x, dz = z - r.z;
      // a squashed ellipse in plan
      const c = Math.cos(r.rot), s = Math.sin(r.rot);
      const u = (dx * c + dz * s) / (r.r * r.sx), v = (-dx * s + dz * c) / r.r;
      const d2 = u * u + v * v;
      if (d2 >= 1) continue;
      const y = r.top - (r.top - (r.top - r.r * 1.6)) * (1 - Math.sqrt(1 - d2)) * 0.9;
      if (y > h) h = y;
    }
    return h;
  }

  // ---- the ground, in full detail
  heightAt(x, z) {
    let h = this.base(x, z);
    const zs = this.shoreZ(x);
    const inland = zs - z;
    // the rock garden: stepped limestone shelves
    {
      const F = FEATURES.rock;
      const k = sm(F.r + 20, F.r - 10, Math.hypot(x - F.x, z - F.z));
      if (k > 0) {
        const n = N2.fbm(x / 11, z / 11, 3) * 2.2;
        const step = Math.floor(n * 3) / 3; // shelves about 0.33 m high
        const frac = n * 3 - Math.floor(n * 3);
        const edge = sm(0.0, 0.12, frac); // each shelf has a sharp lip
        h += k * (step + (edge - 1) * 0.04 + 0.6) * 0.75;
      }
    }
    // tracks: graded two-tracks with ruts and a crown, cut into the land
    const q = this.nearestTrack(x, z, 9, this._q || (this._q = {}));
    if (q) {
      const hw = q.w;
      const w = 1 - sm(hw, hw + 5, q.d);
      if (w > 0) {
        let ht = q.h;
        const a = Math.abs(q.lat);
        // two wheel ruts and a raised centre
        ht -= 0.09 * Math.exp(-(((a - 0.8) / 0.32) ** 2));
        ht += 0.04 * Math.exp(-((a / 0.4) ** 2));
        // corrugations and holes (sand tracks get chopped up)
        ht += 0.05 * Math.sin(q.s * 1.9) * sm(0.3, 0.9, N.noise(q.s / 40, 1.3));
        ht += 0.18 * Math.min(0, N.noise(x / 2.5, z / 2.5) + 0.35) * (q.t.climb ? (q.s < 40 ? 1 : 1.6) : 1); // washouts (the black climb has ledges)
        // axle twisters: mounds that swap sides
        if (q.t === this.loop) {
          const T = FEATURES.twist;
          const tk = sm(T.r, T.r - 20, Math.abs(q.s - T.s));
          if (tk > 0) ht += tk * 0.55 * Math.sin((q.s * TAU) / 9) * clamp(q.lat / 1.1, -1, 1) + tk * 0.25;
        }
        if (q.t.climb && q.t.climb.grade === 'black') {
          // rock ledges: steps a tyre can climb in low range, each with a short ramp
          const v = N2.noise(q.s / 6, 2) * 2.2, f = Math.floor(v);
          ht += 0.2 * (f + sm(0.5, 1, v - f)) * sm(34, 50, q.s) * (1 - sm(q.t.L - 40, q.t.L - 20, q.s));
        }
        h = lerp(h, ht, w);
        // banks either side where the track is cut in
      }
    }
    // the car park: a flat sealed pad behind the foredune (the tracks run
    // in level with it: see buildTracks)
    const kp = this.padK(x, z, 10);
    if (kp > 0) h = lerp(h, this.padH(), kp);
    // the boat ramp (and its channel, which only ever cuts deeper)
    const rk = this.rampK(x, z, 6);
    if (rk > 0) {
      const hr = this.rampH(z);
      h = z > this.rampGeom().zE ? lerp(h, Math.min(h, hr), rk) : lerp(h, hr, rk);
    }
    // the mud bog: a long hollow with a flat muddy floor
    {
      const B = FEATURES.bog;
      const k = sm(B.r, B.r * 0.55, Math.hypot((x - B.x) * 0.7, z - B.z));
      if (k > 0) h = lerp(h, Math.min(h, this.bogFloor()), k);
    }
    // the creek: a channel across the track with sloping banks
    {
      const C = FEATURES.creek;
      const c = this.creekDist(x, z);
      if (c < 12) {
        // a flat sandy bed about 0.7 m under the water, and banks that ramp
        // up at about 13° (steep enough to need some momentum)
        const bed = this.creekLevel() - 0.7 + 0.12 * N.noise(x / 4, z / 4);
        const k = 1 - sm(6, 12, c);
        h = lerp(h, Math.min(h, bed + clamp((c - 2.5) / 9.5, 0, 1) * 2.2), k);
      }
      void C;
    }
    // wet sand at the waterline is flat and firm
    if (inland > -2 && inland < 4) h += 0;
    return h;
  }

  // the car park's level, and how far into it (x, z) is, with a margin
  padH() {
    if (this._pad === undefined) this._pad = this.base(CAR_PARK.x, CAR_PARK.z, false);
    return this._pad;
  }
  padK(x, z, m) {
    const cp = CAR_PARK;
    return sm(cp.w / 2 + m, cp.w / 2, Math.abs(x - cp.x)) * sm(cp.d / 2 + m, cp.d / 2, Math.abs(z - cp.z));
  }

  // the ramp's line: the road starts in the car park (z0), the concrete
  // starts at zA (above the beach) and ends at zE in about 2 m of water,
  // then a channel runs out to zC
  rampGeom() {
    if (!this._ramp) {
      const zs = this.shoreZ(RAMP.x);
      this._ramp = { z0: CAR_PARK.z + CAR_PARK.d / 2 - 4, zA: zs - 12, zE: zs + 20, zC: zs + 60, hT: 1.2, hE: -2.0, shore: zs };
    }
    return this._ramp;
  }
  rampH(z) {
    const r = this.rampGeom();
    if (z < r.zA) return lerp(this.padH(), r.hT, sm(r.z0, r.zA, z));
    if (z < r.zE) return r.hT + ((r.hE - r.hT) * (z - r.zA)) / (r.zE - r.zA);
    return r.hE - (z - r.zE) * 0.02;
  }
  // how much (x, z) is the ramp road, with a margin either side
  rampK(x, z, m) {
    const r = this.rampGeom();
    if (z < r.z0 - 1 || z > r.zC) return 0;
    return sm(RAMP.hw + m, RAMP.hw, Math.abs(x - RAMP.x)) * sm(r.z0 - 1, r.z0 + 3, z) * (1 - sm(r.zE + 20, r.zC, z));
  }
  onRamp(x, z) {
    const r = this.rampGeom();
    return Math.abs(x - RAMP.x) < RAMP.hw + 0.3 && z > r.z0 && z < r.zE + 2;
  }

  bogFloor() {
    if (this._bog === undefined) this._bog = this.base(FEATURES.bog.x, FEATURES.bog.z, false) - 1.1;
    return this._bog;
  }
  bogLevel() {
    return this.bogFloor() + 0.42;
  }
  // the creek runs north-south across the loop
  creekDist(x, z) {
    const C = FEATURES.creek;
    if (Math.abs(z - C.z) > 90) return 99;
    const cx = C.x + 14 * Math.sin((z - C.z) / 25);
    return Math.abs(x - cx);
  }
  creekLevel() {
    if (this._creek === undefined) this._creek = this.base(FEATURES.creek.x, FEATURES.creek.z, false) - 0.6;
    return this._creek;
  }

  // standing water away from the sea (the bog and the creek), or -1e9
  pondAt(x, z) {
    const B = FEATURES.bog;
    if (Math.hypot((x - B.x) * 0.7, z - B.z) < B.r * 0.8) return this.bogLevel();
    const C = FEATURES.creek;
    if (Math.abs(z - C.z) < 80 && this.creekDist(x, z) < 6) return this.creekLevel();
    return -1e9;
  }

  // what's under a tyre here
  surfaceAt(x, z, h) {
    if (this.onRamp(x, z)) return 'seal';
    const inland = this.shoreZ(x) - z;
    if (inland < 4) return 'beach';
    const cp = CAR_PARK;
    if (Math.abs(x - cp.x) < cp.w / 2 && Math.abs(z - cp.z) < cp.d / 2) return 'seal';
    const B = FEATURES.bog;
    if (Math.hypot((x - B.x) * 0.7, z - B.z) < B.r * 0.85) return 'mud';
    if (Math.abs(z - FEATURES.creek.z) < 80) {
      const cd = this.creekDist(x, z);
      if (cd < 2.6) return 'mud';
      if (cd < 11) return 'bank';
    }
    const F = FEATURES.rock;
    if (Math.hypot(x - F.x, z - F.z) < F.r - 5) return 'rock';
    const q = this.nearestTrack(x, z, 5, this._q2 || (this._q2 = {}));
    if (q && q.d < q.w + 0.6) return q.t.climb || z < RIDGE_TOP + 90 ? 'clay' : 'track';
    if (z < RIDGE_TOP + 75) return 'clay';
    if (this.duneK(x, z) > 0.25 || inland < 120) return 'sand';
    return 'heath';
  }

  // for the 4WD: ground height (with boulders), grip and drag
  carGround(x, z, o) {
    let h = this.heightAt(x, z);
    let kind = this.surfaceAt(x, z, h);
    const r = this.rockAt(x, z);
    if (r > h) {
      h = r;
      kind = 'rock';
    }
    const s = SURF[kind];
    o.h = h;
    o.mu = s.mu;
    o.rr = s.rr;
    o.kind = kind;
    return o;
  }

  // ---- colours for the land mesh
  // (noTrack: the land shader draws the tracks, see trackAttr; the heath
  // cover is left in this.heathK for it too)
  colorAt(x, z, h, slope, n, c, noTrack = false) {
    this.heathK = 0;
    const inland = this.shoreZ(x) - z;
    const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const whiteSand = [0.74, 0.7, 0.6], wetSand = [0.38, 0.35, 0.28], heath = [0.05, 0.072, 0.03], heathDry = [0.15, 0.135, 0.065], lime = [0.42, 0.4, 0.35], clay = [0.56, 0.27, 0.11], track = [0.72, 0.66, 0.54], mud = [0.17, 0.12, 0.08], seal = [0.035, 0.035, 0.038], sea = [0.6, 0.6, 0.52];
    if (inland < 0) {
      // the sea floor: white sand with dark seagrass meadows
      let col = sea;
      const grass = sm(0.15, 0.35, N.fbm(x / 70, z / 70, 3)) * sm(40, 120, -inland);
      col = mix(col, [0.08, 0.12, 0.06], grass * 0.85);
      col = mix(col, [0.3, 0.32, 0.3], sm(300, 900, -inland));
      c.setRGB(col[0], col[1], col[2]);
      return;
    }
    let col = mix(wetSand, whiteSand, sm(1, 10, inland));
    // the heath: grey-green scrub over pale sand, patchy
    // (pale sand shows between the shrubs, in patches)
    const scrubK = sm(80, 150, inland + 25 * N.noise(x / 40, z / 40)) * (1 - this.duneK(x, z)) * (0.9 + 0.1 * sm(-0.35, 0.2, N.fbm(x / 13, z / 13, 2)));
    col = mix(col, mix(heath, heathDry, sm(-0.2, 0.7, N.fbm(x / 35, z / 35, 3))), scrubK * 0.95);
    this.heathK = scrubK * (1 - sm(RIDGE_TOP + 95, RIDGE_TOP + 60, z));
    // limestone where it's steep or in the rock garden
    const F = FEATURES.rock;
    const rk = Math.max(sm(F.r, F.r - 25, Math.hypot(x - F.x, z - F.z)), sm(0.55, 0.9, slope) * (z > RIDGE_TOP + 90 ? 1 : 0));
    col = mix(col, lime, rk * 0.9);
    // the clay ridge
    const ck = sm(RIDGE_TOP + 90, RIDGE_TOP + 55, z);
    col = mix(col, mix(clay, [0.4, 0.22, 0.1], sm(0.4, 0.9, n)), ck * (0.55 + 0.45 * sm(0.3, 0.7, slope)));
    // tracks
    const q = noTrack ? null : this.nearestTrack(x, z, 6, this._q3 || (this._q3 = {}));
    if (q) {
      const k = 1 - sm(q.w - 0.3, q.w + 1.6, q.d);
      const base = q.t.climb || z < RIDGE_TOP + 85 ? [0.62, 0.31, 0.13] : track;
      const rut = Math.exp(-(((Math.abs(q.lat) - 0.8) / 0.35) ** 2));
      col = mix(col, mix(base, [base[0] * 0.75, base[1] * 0.75, base[2] * 0.72], rut * 0.6), k);
    }
    // mud
    const B = FEATURES.bog;
    col = mix(col, mud, sm(B.r * 1.0, B.r * 0.7, Math.hypot((x - B.x) * 0.7, z - B.z)));
    const cd = this.creekDist(x, z);
    if (cd < 12) col = mix(col, mud, (1 - sm(5, 11, cd)) * 0.85);
    // the car park
    const cp = CAR_PARK;
    if (Math.abs(x - cp.x) < cp.w / 2 && Math.abs(z - cp.z) < cp.d / 2) col = seal;
    // the ramp road (sealed) and the concrete ramp, grooved across for grip
    if (this.onRamp(x, z)) {
      const r = this.rampGeom();
      const conc = [0.46, 0.45, 0.41];
      const k = sm(r.zA - 8, r.zA - 2, z);
      col = mix(seal, mix(conc, [0.36, 0.35, 0.32], 0.5 + 0.5 * Math.sin(z * 7)), k);
      if (Math.abs(Math.abs(x - RAMP.x) - RAMP.hw + 0.25) < 0.12 && z < r.zA - 2) col = [0.8, 0.78, 0.7]; // edge lines
    }
    c.setRGB(col[0], col[1], col[2]);
  }

  // what the land shader needs to draw the track here: the signed distance
  // from its centre line (lat), how far along it is (s), which way is right
  // (rx, rz), how much track to draw (w: 0 in the car park, the bog, the
  // creek and away from any track) and its surface (clay, rock, else sand)
  trackAttr(x, z, o) {
    const q = this.nearestTrack(x, z, 12, this._q4 || (this._q4 = {}));
    if (!q) {
      o.lat = 12;
      o.s = o.rx = o.rz = o.w = o.clay = o.rock = 0;
      return o;
    }
    o.lat = q.lat;
    o.s = q.s;
    o.rx = q.rx;
    o.rz = q.rz;
    let w = 1 - sm(4, 7, q.d);
    w *= 1 - this.padK(x, z, 3);
    if (this.rampK(x, z, 2) > 0) w *= 1 - this.rampK(x, z, 2);
    const B = FEATURES.bog;
    w *= sm(B.r * 0.75, B.r * 1.05, Math.hypot((x - B.x) * 0.7, z - B.z));
    w *= sm(6, 11, this.creekDist(x, z));
    o.w = w;
    o.clay = q.t.climb || z < RIDGE_TOP + 85 ? 1 : 0;
    const F = FEATURES.rock;
    o.rock = sm(F.r - 5, F.r - 20, Math.hypot(x - F.x, z - F.z));
    return o;
  }

  // a point `s` metres along a track: position, direction and its right side
  trackPoint(t, s) {
    let i = 0;
    while (i < t.n - 2 && t.ss[i + 1] < s) i++;
    const u = (s - t.ss[i]) / Math.max(1e-6, t.ss[i + 1] - t.ss[i]);
    const x = t.xs[i] + (t.xs[i + 1] - t.xs[i]) * u, z = t.zs[i] + (t.zs[i + 1] - t.zs[i]) * u;
    const dx = t.xs[i + 1] - t.xs[i], dz = t.zs[i + 1] - t.zs[i];
    const l = Math.hypot(dx, dz) || 1;
    return { x, z, dx: dx / l, dz: dz / l, rx: -dz / l, rz: dx / l, yaw: Math.atan2(-dz, dx) };
  }

  // where a 4WD can be dropped: the car park, below the climbs, before the rocks
  carSpots() {
    const r = this.trackPoint(this.loop, Math.max(0, FEATURES.rock.s - 135));
    const blue = CLIMBS[1];
    const zBase = RIDGE_TOP - 18 + (RIDGE_H + 2) / Math.tan((blue.deg * Math.PI) / 180);
    return [
      { name: 'Car park', x: CAR_PARK.x + 20, z: CAR_PARK.z - 6, yaw: Math.PI }, // (facing west, along the Coast Track)
      { name: 'Hill climbs', x: blue.x, z: zBase + 60, yaw: Math.PI / 2 },
      { name: 'Rock garden', x: r.x, z: r.z, yaw: r.yaw },
    ];
  }

  // the physics ground: exact inside the park (the grid's 5 m cells would
  // smooth the ruts away), the grid's own sample outside
  groundHeight(x, z) {
    return this.heightAt(x, z);
  }

  // the detailed land mesh (coastscene.js) covers the park and the beach
  covered(x, z) {
    return x > PARK.x0 + 8 && x < PARK.x1 - 8 && z > PARK.z0 + 8 && z < PARK.z1 - 8;
  }
}

// the box the detailed chunked mesh covers
export const PARK = { x0: -1024, x1: 1408, z0: -960, z1: 512 };
