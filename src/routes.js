// Where the boats go on each map, and how fast. Pure data and maths (no
// three.js): the game and the tools both use it.
//
// Each boat runs a loop. A loop starts as an ellipse [cx, cz, rx, rz, turn]
// and every point is nudged out to deep, clear water (away from islands,
// shallows, ramps, the race circle and the breaking surf). The boat's place
// on its loop is worked out from the shared world clock, so everyone online
// sees the same boats in the same places, and each loop takes a whole number
// of laps per hour so nothing jumps when the clock wraps round.

// type: what it is (boatmodels.js); v: cruising speed m/s; dir: 1 or -1 round the loop
export const TRAFFIC = {
  bay: [
    { type: 'speedboat', loop: [80, 120, 640, 520, 0.3], v: 16, dir: 1 },
    { type: 'cat37', loop: [-50, 120, 760, 600, -0.4], v: 15, dir: -1 },
    { type: 'sail', loop: [-120, 520, 300, 170, 0.5], v: 3.5, dir: 1 },
    { type: 'sail', loop: [380, -560, 260, 140, -0.3], v: 3.2, dir: -1 },
    { type: 'cruiser', loop: [150, 150, 1080, 820, 0.1], v: 8.5, dir: 1 },
    { type: 'ferry', loop: [0, 0, 1620, 1500, 0.6], v: 9, dir: 1 },
    { type: 'cargo', loop: [0, 120, 1880, 1820, 0], v: 7.5, dir: -1 },
    { type: 'cigarette', loop: [100, 0, 1420, 1340, -0.8], v: 26, dir: 1 },
  ],
  reef: [
    { type: 'fishing', loop: [520, 420, 360, 220, 0.4], v: 4.5, dir: 1 },
    { type: 'rib50', loop: [150, 150, 900, 700, 0.2], v: 17, dir: -1 },
    { type: 'speedboat', loop: [380, 300, 520, 380, -0.6], v: 15, dir: 1 },
    { type: 'sail', loop: [600, 950, 300, 160, 0.2], v: 3.5, dir: -1 },
    { type: 'cargo', loop: [-150, 150, 1640, 1560, 0.3], v: 7.5, dir: 1 },
    { type: 'racer', loop: [-100, 50, 1560, 1450, 0.3], v: 30, dir: -1 },
  ],
  lake: [
    { type: 'sail', loop: [-60, 120, 520, 360, 0.4], v: 3.2, dir: 1 },
    { type: 'sail', loop: [120, -200, 380, 260, -0.5], v: 3, dir: -1 },
    { type: 'sail', loop: [220, 380, 260, 180, 0.9], v: 2.8, dir: 1 },
    { type: 'wakeboat', loop: [-80, -60, 640, 420, 0.2], v: 9.5, dir: 1 },
    { type: 'speedboat', loop: [0, 80, 780, 700, -0.3], v: 15, dir: -1 },
  ],
  storm: [
    { type: 'fishing', loop: [-100, 450, 650, 300, 0.1], v: 4.5, dir: 1 },
    { type: 'cargo', loop: [0, 1350, 1850, 420, 0], v: 7, dir: -1 },
    { type: 'patrol', loop: [-300, 300, 520, 380, -0.3], v: 8, dir: 1 },
  ],
  beach: [
    { type: 'fishing', loop: [-200, 1250, 650, 160, 0], v: 4.5, dir: 1 },
    { type: 'speedboat', loop: [150, 1080, 900, 200, 0.05], v: 16, dir: -1 },
    { type: 'sail', loop: [500, 1000, 260, 130, 0.3], v: 3.4, dir: 1 },
    { type: 'cargo', loop: [0, 1780, 1900, 160, 0], v: 7.5, dir: 1 },
    { type: 'cat37', loop: [-300, 1150, 1100, 260, -0.05], v: 15, dir: 1 },
  ],
  // (well out to sea: the bay and the point are for the surf)
  point: [
    { type: 'fishing', loop: [900, 900, 420, 240, 0.3], v: 4.5, dir: 1 },
    { type: 'sail', loop: [-700, 1300, 280, 160, -0.2], v: 3.4, dir: -1 },
    { type: 'cargo', loop: [200, 1500, 1500, 300, 0.1], v: 7.5, dir: 1 },
  ],
  gorge: [], // only jet skis on the river
  // (paths are laid by hand round the quays, through the harbour mouth)
  harbour: [
    { type: 'ferry', path: [[330, -150], [290, 40], [200, 300], [130, 560], [160, 820], [380, 1120], [640, 1160], [700, 960], [420, 760], [205, 575], [250, 300], [350, 40], [330, -150]], v: 8, dir: 1 },
    { type: 'tug', path: [[380, 240], [230, 400], [60, 320], [120, 120], [300, 60], [380, 240]], v: 4.5, dir: 1 },
    { type: 'speedboat', path: [[-380, 420], [-150, 500], [40, 430], [-60, 300], [-160, 260], [-400, 280], [-380, 420]], v: 13, dir: 1 },
    { type: 'cargo', loop: [0, 1350, 1450, 160, 0], v: 7, dir: -1 },
    { type: 'cruise', loop: [100, 1180, 1250, 220, 0.05], v: 7.5, dir: 1 },
    { type: 'sail', loop: [-450, 950, 260, 110, 0.2], v: 3.4, dir: 1 },
    { type: 'cigarette', loop: [200, 1250, 1350, 300, -0.05], v: 26, dir: 1 },
  ],
};

// how each kind of boat sits, moves and makes waves
export const BOAT_KIND = {
  speedboat: { draft: 2.5, deck: 1.3, A: 0.5, lam: 5.5, tanT: 0.26, len: 170, foam: 0.9, trim: 3, bob: 1 },
  cruiser: { draft: 3.5, deck: 3.2, A: 0.75, lam: 7.5, tanT: 0.3, len: 240, foam: 0.8, trim: 1.5, bob: 0.8 },
  sail: { draft: 3.5, deck: 1.4, A: 0.12, lam: 3, tanT: 0.35, len: 60, foam: 0.15, trim: 0, bob: 0.9 },
  fishing: { draft: 5, deck: 3.5, A: 0.55, lam: 7, tanT: 0.35, len: 220, foam: 0.6, trim: 0.5, bob: 0.6 },
  wakeboat: { draft: 2.5, deck: 1.3, A: 0.95, lam: 6.5, tanT: 0.27, len: 200, foam: 0.8, trim: 4, bob: 1 },
  ferry: { draft: 9, deck: 8, A: 1.1, lam: 12, tanT: 0.35, len: 420, foam: 1, trim: 0, bob: 0.25 },
  cargo: { draft: 16, deck: 12, A: 1.5, lam: 18, tanT: 0.35, len: 650, foam: 0.7, trim: 0, bob: 0.08 },
  patrol: { draft: 2.5, deck: 1.4, A: 0.5, lam: 5.5, tanT: 0.26, len: 160, foam: 0.9, trim: 3, bob: 1 },
  cat37: { draft: 2.5, deck: 1.5, A: 0.7, lam: 6.5, tanT: 0.27, len: 220, foam: 0.95, trim: 3, bob: 0.9 },
  rib50: { draft: 2.8, deck: 1.3, A: 0.8, lam: 7, tanT: 0.27, len: 240, foam: 0.95, trim: 3, bob: 0.85 },
  racer: { draft: 2.5, deck: 1.1, A: 0.6, lam: 6, tanT: 0.2, len: 260, foam: 1, trim: 4, bob: 1 },
  cigarette: { draft: 2.5, deck: 1.1, A: 0.7, lam: 6.5, tanT: 0.22, len: 260, foam: 1, trim: 4, bob: 1 },
  tinny: { draft: 1, deck: 0.5, A: 0.2, lam: 3.4, tanT: 0.28, len: 80, foam: 0.7, trim: 3, bob: 1.1 },
  larrikin: { draft: 1, deck: 0.55, A: 0.2, lam: 3.5, tanT: 0.28, len: 80, foam: 0.65, trim: 3, bob: 1.1 },
  // (a racing cat: two narrow tubes that hardly touch the water, so less wave than a tinny and two thin lines of foam)
  squall: { draft: 0.8, deck: 0.5, A: 0.14, lam: 3.2, tanT: 0.26, len: 90, foam: 0.6, trim: 2, bob: 1.15 },
  jetboat: { draft: 1.5, deck: 0.8, A: 0.45, lam: 5, tanT: 0.26, len: 150, foam: 0.95, trim: 3, bob: 1 },
  taipan: { draft: 1.2, deck: 0.6, A: 0.32, lam: 4.4, tanT: 0.23, len: 160, foam: 0.9, trim: 3, bob: 1 }, // a light pad hull: a low, narrow wake
  lumpy: { draft: 1.4, deck: 0.7, A: 0.4, lam: 4.8, tanT: 0.26, len: 140, foam: 0.95, trim: 3, bob: 1 },
  cruise: { draft: 7, deck: 6.5, A: 1.6, lam: 16, tanT: 0.35, len: 620, foam: 0.85, trim: 0, bob: 0.1 },
  tug: { draft: 4, deck: 2.4, A: 0.8, lam: 8, tanT: 0.33, len: 220, foam: 0.8, trim: 1, bob: 0.5 },
};

// rough sizes for clearance before the models exist
const SIZE = { tug: [24, 8], tinny: [4, 1.6], larrikin: [4.3, 1.84], squall: [4.2, 2.0], jetboat: [6.6, 2.25], cruise: [150, 22], speedboat: [7.4, 2.5], cruiser: [11.5, 3.7], sail: [12, 3.8], fishing: [17, 5.4], wakeboat: [7.4, 2.5], ferry: [72, 16.5], cargo: [190, 30], patrol: [11, 3.6], cat37: [11.3, 3.45], rib50: [15.2, 4.2], racer: [12.2, 2.6], cigarette: [14, 2.75] };

// keep-clear circles: [x, z, r]
export function obstaclesFor(map, zone) {
  const out = [];
  for (const r of map.ramps || []) out.push([r[0], r[1], 45]);
  if (map.race && map.race.circle) out.push([map.race.circle[0], map.race.circle[1], 60]);
  if (zone && !map.noZone) out.push([zone.x, zone.z, zone.rOut + 60]);
  if (map.spawn) out.push([map.spawn.x, map.spawn.z, 70]);
  return out;
}

// A signed distance field (metres) to the nearest water too shallow for this
// draft (or a keep-clear circle, or the edge of the world): positive out on
// the water, negative on land, so even a point on an island knows the way out.
const FIELDS = new Map();
function fieldFor(depthAt, obstacles, minD) {
  const key = minD + '|' + obstacles.length;
  if (FIELDS.has(key)) return FIELDS.get(key);
  const G = 256, SZ = 4096, cs = SZ / G;
  const bad = new Uint8Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = (i + 0.5) * cs - SZ / 2, z = (j + 0.5) * cs - SZ / 2;
    let b = Math.abs(x) > 1960 || Math.abs(z) > 1960 || depthAt(x, z) < minD;
    if (!b) for (const [ox, oz, r] of obstacles) if (Math.hypot(x - ox, z - oz) < r) { b = true; break; }
    bad[j * G + i] = b ? 1 : 0;
  }
  // two-pass chamfer distance, once to the bad cells and once to the good ones
  const dt = (target) => {
    const d = new Float32Array(G * G).fill(1e9);
    for (let k = 0; k < G * G; k++) if (bad[k] === target) d[k] = 0;
    const A = 1, D = Math.SQRT2;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const k = j * G + i;
      if (i > 0) d[k] = Math.min(d[k], d[k - 1] + A);
      if (j > 0) d[k] = Math.min(d[k], d[k - G] + A);
      if (i > 0 && j > 0) d[k] = Math.min(d[k], d[k - G - 1] + D);
      if (i < G - 1 && j > 0) d[k] = Math.min(d[k], d[k - G + 1] + D);
    }
    for (let j = G - 1; j >= 0; j--) for (let i = G - 1; i >= 0; i--) {
      const k = j * G + i;
      if (i < G - 1) d[k] = Math.min(d[k], d[k + 1] + A);
      if (j < G - 1) d[k] = Math.min(d[k], d[k + G] + A);
      if (i < G - 1 && j < G - 1) d[k] = Math.min(d[k], d[k + G + 1] + D);
      if (i > 0 && j < G - 1) d[k] = Math.min(d[k], d[k + G - 1] + D);
    }
    return d;
  };
  const toBad = dt(1), toGood = dt(0);
  const f = new Float32Array(G * G);
  for (let k = 0; k < G * G; k++) f[k] = (bad[k] ? -toGood[k] : toBad[k]) * cs;
  const at = (x, z) => {
    const fx = Math.min(Math.max((x + SZ / 2) / cs - 0.5, 0), G - 1.001), fz = Math.min(Math.max((z + SZ / 2) / cs - 0.5, 0), G - 1.001);
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * G + i;
    const a = f[k] + (f[k + 1] - f[k]) * tx, b = f[k + G] + (f[k + G + 1] - f[k + G]) * tx;
    return a + (b - a) * tz;
  };
  FIELDS.set(key, at);
  return at;
}

// just the water (deeper than minD), for boats that go where they like
export function waterField(depthAt, minD) {
  return fieldFor(depthAt, [], minD);
}

// build a boat's loop: { pts: [[x, z]...], cum: [...], len, v, laps }
export function buildRoute(spec, depthAt, obstacles = []) {
  if (spec.path) return pathRoute(spec);
  const [cx, cz, rx, rz, rot] = spec.loop;
  const k = BOAT_KIND[spec.type];
  const [L, B] = SIZE[spec.type];
  const minD = k.draft;
  const clear = B * 1.5 + 8 + L * 0.3 + spec.v * 1.2; // fast boats get more room
  const dist = fieldFor(depthAt, obstacles, minD);
  const N = 96;
  const c = Math.cos(rot), s = Math.sin(rot);
  let pts = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 * (spec.dir || 1);
    const ex = Math.cos(a) * rx, ez = Math.sin(a) * rz;
    pts.push([cx + ex * c - ez * s, cz + ex * s + ez * c]);
  }
  // relax: push points out of the field's danger, smooth the loop, repeat
  const e = 8;
  for (let it = 0; it < 260; it++) {
    for (const p of pts) {
      const d = dist(p[0], p[1]);
      if (d < clear) {
        let gx = dist(p[0] + e, p[1]) - dist(p[0] - e, p[1]);
        let gz = dist(p[0], p[1] + e) - dist(p[0], p[1] - e);
        const gl = Math.hypot(gx, gz) || 1;
        const step = Math.min(clear - d, 14);
        p[0] += (gx / gl) * step;
        p[1] += (gz / gl) * step;
      }
    }
    if (it >= 230) continue; // the last passes only push out (smoothing shrinks a loop)
    const k2 = it < 200 ? 0.35 : 0.15;
    pts = pts.map((p, i) => {
      const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N];
      return [p[0] * (1 - k2) + (a[0] + b[0]) * 0.5 * k2, p[1] * (1 - k2) + (a[1] + b[1]) * 0.5 * k2];
    });
  }
  // a dense, smooth polyline (Catmull-Rom) with distances along it
  const dense = [];
  for (let i = 0; i < N; i++) {
    const p0 = pts[(i - 1 + N) % N], p1 = pts[i], p2 = pts[(i + 1) % N], p3 = pts[(i + 2) % N];
    for (let t = 0; t < 1; t += 0.25) {
      const t2 = t * t, t3 = t2 * t;
      const f = (a, b, cc, d) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const len = cum[cum.length - 1];
  // a whole number of laps an hour (the world clock wraps every hour)
  const laps = Math.max(1, Math.round((3600 * spec.v) / len));
  return { pts: dense, cum, len, laps, v: (laps * len) / 3600, minD };
}

// a loop laid by hand (already clear of everything): smoothed, as it is
function pathRoute(spec) {
  const P = spec.path, n = P.length - 1; // (closed: the last point is the first)
  const dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const seg = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.ceil(seg / 10));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      const f = (a, b, cc, d) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if ((spec.dir || 1) < 0) dense.reverse();
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const len = cum[cum.length - 1];
  const laps = Math.max(1, Math.round((3600 * spec.v) / len));
  return { pts: dense, cum, len, laps, v: (laps * len) / 3600, minD: BOAT_KIND[spec.type].draft };
}

// where a boat is at time t: { x, z, dx, dz } (dx, dz = heading)
export function routeAt(r, t, phase = 0) {
  const per = 3600 / r.laps;
  const f = ((((t / per + phase) % 1) + 1) % 1) * r.len;
  // binary search the distance table
  let lo = 0, hi = r.cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (r.cum[m] <= f) lo = m;
    else hi = m;
  }
  const n = r.pts.length;
  const a = r.pts[lo % n], b = r.pts[(lo + 1) % n];
  const seg = r.cum[lo + 1] - r.cum[lo] || 1;
  const k = (f - r.cum[lo]) / seg;
  let dx = b[0] - a[0], dz = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  // a slightly smoothed heading (look a bit ahead)
  const c = r.pts[(lo + 4) % n];
  let hx = c[0] - a[0], hz = c[1] - a[1];
  const hl = Math.hypot(hx, hz) || 1;
  return { x: a[0] + dx * k, z: a[1] + dz * k, dx: hx / hl, dz: hz / hl };
}
