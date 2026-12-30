// The bird's eye picture behind the map screen: one small low-poly world with
// every map in it as a place of its own. A mainland along the back (the 4WD
// hills, the forest lake, the canyon, the white-sand coast, the harbour town
// and the storm cliffs) and the open sea in front of it (the surf beach, the
// palm lagoon, the volcano and its reef, and the lone outer reef).
//
// It is drawn once, with the game's own renderer, into a picture the page
// keeps (so it costs nothing while the map screen is open, on a phone too).
// All the light and shade is worked out here and put straight into the
// colours, so the picture is the same on every device and graphics setting.
import * as THREE from 'three';

// where each map sits in the little world: [x, height of its label's foot, z]
// (x to the right, z towards you; the sea is at height 0)
export const PLACES = {
  range: [-47, 9, -45],
  lake: [-1, 4, -44],
  gorge: [45, 15, -40],
  coast: [-49, 2.5, -19],
  harbour: [0, 3.5, -15],
  storm: [52, 9, -12],
  beach: [-25, 3, 9],
  bay: [13, 5, 19],
  bombie: [-42, 8.5, 26],
  // (the point break: its pin shows once the map itself is in the game)
  point: [-15.5, 5, 31.5],
  reef: [47, 16, 23],
};

// ---------------------------------------------------------------- helpers
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (x, y) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
const vnoise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
};
const fbm = (x, y) => vnoise(x, y) * 0.58 + vnoise(x * 2.1 + 5.2, y * 2.1 + 9.1) * 0.3 + vnoise(x * 4.3 + 17, y * 4.3 + 3) * 0.12;
// a smooth dome: 1 in the middle, 0 from r out
const dome = (dx, dz, r) => {
  const q = 1 - (dx * dx + dz * dz) / (r * r);
  return q > 0 ? q * q : 0;
};
const hump = (d, at, w) => Math.exp(-((d - at) / w) * ((d - at) / w));
// an islet or a rock: its height where it stands, and nothing at all outside it
const rise = (v, sink) => (v > 1e-4 ? v - sink : -99);
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hex = (n) => [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
// how far a point is from a bent line [[x, z], ...], and how far along it (0..1)
function alongLine(pts, x, z) {
  let best = Infinity, at = 0, len = 0;
  const lens = [];
  for (let i = 0; i < pts.length - 1; i++) lens.push(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]));
  const total = lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const vx = bx - ax, vz = bz - az;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
    const d = Math.hypot(x - ax - vx * t, z - az - vz * t);
    if (d < best) {
      best = d;
      at = (len + lens[i] * t) / total;
    }
    len += lens[i];
  }
  return { d: best, s: at };
}
const lineDist = (pts, x, z) => alongLine(pts, x, z).d;

// ------------------------------------------------------------ the land
// the mainland's shore: how far towards you the land comes at each x
const coastZ = (x) =>
  -13 + 4 * Math.sin(x * 0.055 + 0.6) + 2.2 * Math.sin(x * 0.13 + 2)
  - 6 * Math.exp(-(((x + 47) / 11) ** 2)) // the Turquoise Coast's bay
  + 2.5 * Math.exp(-((x / 13) ** 2)) // the harbour town's point
  + 4.5 * Math.exp(-(((x - 53) / 9) ** 2)); // the storm headland

const LAKE = { x: -1, z: -42, rx: 14, rz: 7.6, level: 1.7 };
const DAM = { x: -37, z: -35, rx: 6.5, rz: 3.2, level: 2.3 };
// the canyon's river, from the mountains down to the sea
const RIVER = [[53, -74], [50, -60], [46, -50], [47, -41], [42, -33], [40, -25], [37, -17], [36, -9]];
const BREAKWATERS = [[[-12.5, -11], [-10.5, -5], [-5, -2.6]], [[12.5, -10], [10.5, -4.5], [5.5, -2.6]]];
const CANALS = [[[-5.5, -9], [-5.5, -19]], [[4.5, -9], [4.5, -20]], [[-9, -16.5], [9.5, -16.5]]];
const WAVE = { x: -41, z: 27.5 }; // the lone reef, and the wave that stands on it
const POINT = { x: -9, z: 30 }; // the point break's island
const STACKS = [[44, -3.5, 1.5, 5.5], [49.5, -0.5, 1.2, 4.2], [57.5, -2.5, 1.6, 6.2], [62, -6, 1.2, 4]];
// tracks through the hills: the 4WD park's three, and the coast's sand tracks
const TRACKS = [
  { c: 0xa9512a, w: 0.8, p: [[-41, -37], [-46, -39], [-52, -37], [-57, -41], [-55, -47], [-49, -50], [-44, -46], [-41, -41]] },
  { c: 0xa9512a, w: 0.8, p: [[-41, -37], [-37, -42], [-39, -49], [-45, -54], [-52, -55]] },
  { c: 0xc9682f, w: 0.75, p: [[-52, -37], [-60, -35], [-64, -40], [-62, -47]] },
  { c: 0xf2e6c4, w: 0.75, p: [[-62, -21], [-56, -24], [-50, -27], [-44, -25], [-39, -27], [-34, -24]] },
  { c: 0xf2e6c4, w: 0.7, p: [[-50, -27], [-52, -32], [-58, -30], [-61, -26]] },
];
// (the motocross loop on the coast)
const MX = [[-43, -29], [-40, -31], [-38, -29.5], [-39.5, -27.6], [-42, -27.2], [-43, -29]];

// what stands where: 0 sea, and the places by name
function region(x, z) {
  const d = coastZ(x) - z;
  if (d > -3) {
    if (x > 30 && d > 14) return 'gorge';
    if (x > 34) return 'storm';
    if (x < -22 && d > 11) return 'range';
    if (x < -24) return 'coast';
    if (Math.abs(x) < 18 && d < 13) return 'harbour';
    return 'lake';
  }
  if (x > 36 && d > -15) return 'storm';
  if (Math.abs(x) < 16 && d > -12) return 'harbour';
  if (Math.hypot(x - 47, z - 23) < 20) return 'reef';
  if (Math.hypot(x - 13, z - 19) < 16) return 'bay';
  if (Math.abs(x + 25) < 22 && Math.abs(z - 9) < 9) return 'beach';
  if (Math.hypot(x + 54, z - 23) < 19) return 'bombie';
  if (Math.hypot((x - POINT.x) / 15.5, (z - POINT.z) / 11) < 1) return 'point';
  return 'sea';
}

// The height of the ground (below 0 is sea bed), and any water that lies on
// it above sea level: { h, w: water level or null, k: which water }
function ground(x, z) {
  const d = coastZ(x) - z; // how far inland
  let h, w = null, k = '';
  if (d < 0) {
    // off the mainland: the bed slopes away (slowly in the Turquoise Coast's bay)
    const slow = Math.exp(-(((x + 47) / 14) ** 2));
    h = Math.max(-7, d * lerp(0.42, 0.075, slow) - 0.05);
  } else {
    h = 0.35 + Math.min(d, 6) * 0.2 + sm(3, 18, d) * 2.4 * fbm(x * 0.09, z * 0.09);
    // the ranges along the back
    h += sm(24, 64, d) * (8 + 17 * fbm(x * 0.045 + 3, z * 0.045 + 7));
    // IRONBARK RANGE: steep rolling hills
    h += dome(x + 47, z + 45, 25) * (3.2 + 7 * fbm(x * 0.16, z * 0.16 + 4));
    // GLASS LAKE: a ring of forest hills, two gaps in it
    const lx = (x - LAKE.x) / LAKE.rx, lz = (z - LAKE.z) / LAKE.rz, lr = Math.hypot(lx, lz), la = Math.atan2(lz, lx);
    const gap = 1 - 0.85 * Math.max(Math.exp(-(((la - 1.35) / 0.3) ** 2)), Math.exp(-(((la + 2.4) / 0.28) ** 2)));
    // (low at the front, so the lake shows from where the picture is taken)
    h += 7.5 * hump(lr, 1.5, 0.36) * (0.55 + 0.8 * fbm(x * 0.2 + 7, z * 0.2)) * gap * (0.22 + 0.78 * sm(-0.35, 0.55, -lz / (lr || 1)));
    // THE GORGE: high schist mountains
    h += dome(x - 46, z + 42, 27) * (9 + 13 * fbm(x * 0.11 + 9, z * 0.11));
    // STORM COAST: cliffs straight out of the sea
    const ws = Math.exp(-(((x - 53) / 17) ** 2));
    h = lerp(h, Math.max(h, 5.5 + 3.5 * fbm(x * 0.22, z * 0.22 + 2)), ws * sm(0, 1.4, d));
    // HARBOUR CITY: flat ground for the town
    const wc = Math.exp(-((x / 13.5) ** 2)) * sm(0.2, 2.2, d) * (1 - sm(9, 15, d));
    h = lerp(h, 0.85, wc);
    // TURQUOISE COAST: dunes behind the beach
    const wt = Math.exp(-(((x + 49) / 15) ** 2)) * sm(1.5, 4, d) * (1 - sm(7, 12, d));
    h += wt * 2.4 * Math.abs(Math.sin(x * 0.55 + z * 0.35 + 3 * fbm(x * 0.2, z * 0.2)));
    // the lake itself, and the 4WD park's dam
    if (lr < 1) {
      w = LAKE.level;
      k = 'lake';
      h = Math.min(h, LAKE.level - 0.5 - 1.5 * (1 - lr));
    } else h = Math.max(h, lerp(LAKE.level - 0.3, h, sm(1, 1.25, lr)));
    const dr = Math.hypot((x - DAM.x) / DAM.rx, (z - DAM.z) / DAM.rz);
    if (dr < 1.25) {
      h = lerp(DAM.level - 0.9, h, sm(0.85, 1.25, dr));
      if (dr < 1.05) {
        w = DAM.level;
        k = 'dam';
      }
    }
    // the canyon: a river cut deep into the mountains, down in steps
    const r = alongLine(RIVER, x, z);
    if (r.d < 7) {
      const level = Math.max(0, 11 * (1 - sm(0.12, 0.93, r.s)) - 0.6 * Math.abs(Math.sin(r.s * 26)));
      const bed = level - 0.6;
      h = lerp(bed, h, Math.pow(sm(1.5, 7, r.d), 0.55));
      if (r.d < 2.2 && level > 0.05) {
        w = level;
        k = 'river';
      } else if (r.d < 2.2) h = Math.min(h, -0.4);
    }
    // the town's canals
    for (const c of CANALS) {
      if (lineDist(c, x, z) < 0.75) {
        h = -0.7;
        break;
      }
    }
  }
  // the harbour's breakwaters and the storm coast's sea stacks
  for (const b of BREAKWATERS) {
    const bd = lineDist(b, x, z);
    if (bd < 1.5) h = Math.max(h, 1.05 - bd * 0.75);
  }
  for (const s of STACKS) {
    const q = 1 - Math.hypot(x - s[0], z - s[1]) / s[2];
    if (q > 0) h = Math.max(h, s[3] * q ** 0.7 * 1.25 - 0.4);
  }

  // BREAKER BEACH: a long sand island, curved round a bay that faces the swell
  {
    const dx = x + 25, cz = 8 + 0.011 * dx * dx, dz = z - cz;
    const e = Math.max(Math.pow(Math.abs(dx) / 19, 3), Math.abs(dz + 0.4) / 4.1);
    if (e < 1) h = Math.max(h, 3.1 * Math.pow(1 - e, 0.75) * (0.4 + 0.6 * Math.exp(-(((dz + 1.7) / 1.5) ** 2))) + 0.05);
    else if (e < 4) h = Math.max(h, -(e - 1) * (dz > 0 ? 1.5 : 3.2));
  }
  // PALM BAY: a horseshoe island round a lagoon, with a green hill at its back
  {
    const dx = x - 13, dz = z - 19, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
    let da = Math.abs(a - 0.75);
    if (da > Math.PI) da = Math.PI * 2 - da;
    const f = 2.7 * hump(r, 8.6, 2.5) * sm(0.45, 1.05, da) + 5.2 * dome(dx + 2.5, dz + 7.4, 6.2) * (0.7 + 0.5 * fbm(x * 0.3, z * 0.3)) + 0.5 * fbm(x * 0.4, z * 0.4) - 0.25;
    if (r < 19) {
      const hh = f > 0.7 ? (f - 0.7) * 1.7 + 0.05 : Math.max(r < 7.6 ? -0.8 : -7, -(0.7 - f) * 3.2);
      h = Math.max(h, hh < 0 ? lerp(hh, -9, sm(12.5, 19, r)) : hh);
    }
  }
  // THUNDER REEF: a volcano, and a ring of reef out in front of it
  {
    const dx = x - 47, dz = z - 23, r = Math.hypot(dx, dz);
    if (r < 22) {
      let v = 16.5 * Math.pow(Math.max(0, 1 - r / 11.5), 1.25) * (0.86 + 0.3 * fbm(x * 0.33, z * 0.33)) - 4.6 * dome(dx, dz, 2.4);
      if (r > 9.5) v = Math.max(v - (r - 9.5) * 0.9, -7);
      // the reef flat, and the ring where it comes up to break
      const shelf = -0.85 + 0.75 * hump(r, 16.4, 0.9) * sm(-0.3, 0.5, dz / r + 0.25);
      h = Math.max(h, v, r < 18.5 ? shelf : -7);
    }
    // two islets off its side
    h = Math.max(h, rise(4.5 * dome(x - 63, z - 14, 3.4), 0.6), rise(3 * dome(x - 33, z - 33, 2.6), 0.5));
  }
  // THE BOMBIE: a wild cape, and one lone reef well off it
  {
    const dx = x + 58, dz = z - 17;
    h = Math.max(h, rise(9.5 * dome(dx, dz * 1.25, 10.5) * (0.5 + 1.0 * fbm(x * 0.28 + 3, z * 0.28)), 0.9));
    const rf = dome(x - WAVE.x, z - WAVE.z, 8);
    h = Math.max(h, rise(3.4 * dome(x + 48.5, z - 13, 2.6), 0.5), rf > 0 ? -1.1 - 5 * (1 - rf) : -99);
  }
  // THE POINT BREAK: a low green island. A long headland on its left reaches
  // out into the swell, a sandy bay lies in its lee, a second headland
  // closes the bay
  {
    const dx = x - POINT.x, dz = z - POINT.z;
    if (Math.abs(dx) < 19 && Math.abs(dz) < 14) {
      const n = 0.78 + 0.45 * fbm(x * 0.3 + 2, z * 0.3 + 8);
      const back = 2.5 * dome(dx * 0.72, (dz + 3.4) * 1.75, 8.4);
      const west = 4.9 * dome((dx + 7.6) * 1.2, (dz - 0.3) * 0.86, 6.3) * n;
      const east = 3.3 * dome((dx - 8.6) * 1.3, (dz + 0.8) * 1.0, 4.7) * n;
      const f = Math.max(back, west, east);
      // (the shallows round it, deepest out past the headlands)
      const sh = Math.sqrt(dome(dx * 0.92, (dz - 0.5) * 1.2, 15.5));
      h = Math.max(h, f > 0.3 ? (f - 0.3) * 1.25 + 0.04 : sh > 0 ? -0.45 - 6.5 * (1 - sh) - (0.3 - f) * 1.2 : -99);
    }
  }
  return { h, w, k };
}

// --------------------------------------------------------------- colours
const SUN = (() => {
  const v = [-0.52, 0.72, 0.46], l = Math.hypot(...v);
  return v.map((c) => c / l);
})();
const C = {
  deep: hex(0x0f62ad), mid: hex(0x1c9bd8), shallow: hex(0x48dccf), foam: hex(0xf2fbff),
  sand: hex(0xf0dca6), white: hex(0xf7efd9), wet: hex(0xcdb98a),
  grass: hex(0x6fb84c), tropic: hex(0x52c24a), forest: hex(0x3d8f4e), heath: hex(0x96a55b), olive: hex(0x7f9148),
  earth: hex(0xc27a3f), clay: hex(0xdb8a41), rock: hex(0x8a8d92), schist: hex(0x7b7f8a), tussock: hex(0xb8a058), snow: hex(0xf4f8fb),
  basalt: hex(0x30363d), moss: hex(0x4b6a50), lava: hex(0x46403b), ash: hex(0x5a4d44), glow: hex(0xff7a1f),
  town: hex(0xcfc8b8), haze: hex(0xcfe5f1), lake: hex(0x93d6f2), river: hex(0x5fd9cc), dam: hex(0x4f9d93), canal: hex(0x2f8f96),
};

function landColor(x, z, h, ny, reg) {
  const n = fbm(x * 0.35 + 11, z * 0.35 + 5);
  const steep = 1 - sm(0.72, 0.9, ny);
  let c;
  if (reg === 'gorge') {
    c = mix3(C.tussock, C.schist, sm(0.35, 0.6, n) * 0.6 + steep * 0.7);
    c = mix3(c, C.snow, sm(14.5, 18.5, h + n * 3) * (1 - steep * 0.35));
  } else if (reg === 'storm') {
    c = mix3(C.moss, C.basalt, clamp(steep * 1.3 + sm(0.5, 0.7, n) * 0.4 + (h < 3 ? 0.8 : 0), 0, 1));
  } else if (reg === 'range') {
    c = mix3(C.olive, C.earth, sm(0.38, 0.62, n));
    c = mix3(c, C.clay, steep * 0.55);
  } else if (reg === 'coast') {
    c = mix3(C.heath, C.white, clamp(1 - sm(1.2, 3.4, h) + sm(0.62, 0.8, n) * 0.5, 0, 1));
    c = mix3(c, C.clay, dome(x + 60, z + 31, 6) * 0.9);
  } else if (reg === 'harbour') {
    c = mix3(C.town, C.grass, sm(1.3, 2.2, h));
  } else if (reg === 'reef') {
    c = mix3(C.tropic, C.lava, sm(2.2, 6.5, h + n * 2));
    c = mix3(c, C.ash, sm(11, 14, h));
    c = mix3(c, C.glow, dome(x - 47, z - 23, 2.1) * (h < 12.6 ? 1 : 0.25));
  } else if (reg === 'bay') {
    c = mix3(C.tropic, C.grass, n);
  } else if (reg === 'beach') {
    c = mix3(C.sand, C.heath, sm(1.5, 2.4, h) * sm(0.3, 0.5, n));
  } else if (reg === 'bombie') {
    c = mix3(C.moss, C.rock, clamp(steep * 1.4 + sm(0.45, 0.7, n) * 0.5, 0, 1));
  } else if (reg === 'point') {
    c = mix3(C.grass, C.heath, sm(0.3, 0.62, n));
    c = mix3(c, C.forest, sm(2.2, 4.4, h) * 0.45);
  } else {
    c = mix3(C.grass, C.forest, sm(0.35, 0.65, n));
    c = mix3(c, C.rock, steep * (h > 13 ? 0.8 : 0.3));
    c = mix3(c, C.snow, sm(21, 25, h + n * 3));
  }
  // sand round every shore (not under the cliffs)
  if (reg !== 'storm' && reg !== 'bombie' && reg !== 'harbour') c = mix3(reg === 'coast' ? C.white : C.sand, c, sm(0.45, 1.25, h + (n - 0.5) * 0.5));
  if (h < 0.02) c = mix3(c, C.wet, 0.6);
  return c;
}

function seaColor(depth, x, z, reg) {
  let c = depth < 1.6 ? mix3(C.shallow, C.mid, sm(0.3, 1.6, depth)) : mix3(C.mid, C.deep, sm(1.6, 5.5, depth));
  // the storm's dark water, the harbour's green
  const st = Math.exp(-(((x - 53) / 19) ** 2)) * Math.exp(-(((z + 4) / 13) ** 2));
  c = mix3(c, [0.15, 0.27, 0.34], st * 0.78);
  c = mix3(c, [0.16, 0.52, 0.55], dome(x, z + 7, 9) * 0.55);
  // a hint of swell lines, running in towards the land
  const sw = Math.sin(z * 1.15 + 1.6 * fbm(x * 0.07, z * 0.07) + x * 0.06);
  const k = 1 + 0.035 * sw * sm(1, 4, depth);
  return [c[0] * k, c[1] * k, c[2] * k];
}

// ------------------------------------------------------------- the mesh
// Triangles go into two flat lists (corners and colours). Every triangle is
// lit here from its own slope, and faded a little into the haze far away.
function builder(cam, reach) {
  const P = [], K = [];
  const tri = (ax, ay, az, bx, by, bz, cx, cy, cz, col, o = 1, flat = 0) => {
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    // (seen from above: turn a face that looks away up the right way)
    if (ny < 0 && !flat) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const lit = flat ? 1 : 0.46 + 0.62 * Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) + 0.06 * ny;
    const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3;
    const far = Math.hypot(mx - cam[0], my - cam[1], mz - cam[2]);
    // (haze by how far it is beyond the middle of the world, however far back the camera stands)
    const hz = Math.pow(sm(reach * 1.12, reach * 2.05, far), 1.1) * 0.86;
    const k = lit * o;
    const r = lerp(Math.min(1, col[0] * k), C.haze[0], hz), g = lerp(Math.min(1, col[1] * k), C.haze[1], hz), b = lerp(Math.min(1, col[2] * k), C.haze[2], hz);
    P.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    K.push(r, g, b, r, g, b, r, g, b);
  };
  const quad = (a, b, c, d, col, o, flat) => {
    tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], col, o, flat);
    tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], col, o, flat);
  };
  // a pointed shape: a cone, or with few sides a pyramid
  const cone = (x, y, z, r, hgt, col, sides = 5, rot = 0) => {
    for (let i = 0; i < sides; i++) {
      const a0 = rot + (i / sides) * Math.PI * 2, a1 = rot + ((i + 1) / sides) * Math.PI * 2;
      tri(x + Math.cos(a0) * r, y, z + Math.sin(a0) * r, x + Math.cos(a1) * r, y, z + Math.sin(a1) * r, x, y + hgt, z, col);
    }
  };
  // a box on the ground, turned by rot; top: its roof colour
  const box = (x, y, z, w, hgt, d, col, rot = 0, top = col) => {
    const c = Math.cos(rot), s = Math.sin(rot);
    const p = (px, py, pz) => [x + px * c - pz * s, y + py, z + px * s + pz * c];
    const a = p(-w / 2, 0, -d / 2), b = p(w / 2, 0, -d / 2), cc = p(w / 2, 0, d / 2), dd = p(-w / 2, 0, d / 2);
    const e = p(-w / 2, hgt, -d / 2), f = p(w / 2, hgt, -d / 2), g = p(w / 2, hgt, d / 2), hh = p(-w / 2, hgt, d / 2);
    quad(a, b, f, e, col);
    quad(b, cc, g, f, col);
    quad(cc, dd, hh, g, col);
    quad(dd, a, e, hh, col);
    quad(e, f, g, hh, top);
  };
  // a rough ball (a bush, a tree top, a puff of smoke): eight faces
  const blob = (x, y, z, rx, ry, rz, col, rot = 0, o = 1) => {
    const c = Math.cos(rot), s = Math.sin(rot);
    const ring = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.6;
      const px = Math.cos(a) * rx, pz = Math.sin(a) * rz;
      ring.push([x + px * c - pz * s, y, z + px * s + pz * c]);
    }
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      tri(a[0], a[1], a[2], b[0], b[1], b[2], x, y + ry, z, col, o);
      tri(a[0], a[1], a[2], b[0], b[1], b[2], x, y - ry * 0.7, z, col, o * 0.8, 1);
    }
  };
  // a rounder ball, for clouds and smoke: a belt of six, a cap, a flat base
  const ball = (x, y, z, rx, ry, rz, col, rot = 0, o = 1) => {
    const belt = [], cap = [];
    for (let i = 0; i < 6; i++) {
      const a = rot + (i / 6) * Math.PI * 2;
      belt.push([x + Math.cos(a) * rx, y, z + Math.sin(a) * rz]);
      cap.push([x + Math.cos(a + 0.5) * rx * 0.62, y + ry * 0.68, z + Math.sin(a + 0.5) * rz * 0.62]);
    }
    for (let i = 0; i < 6; i++) {
      const a = belt[i], b = belt[(i + 1) % 6], c = cap[i], d = cap[(i + 1) % 6];
      tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], col, o);
      tri(b[0], b[1], b[2], d[0], d[1], d[2], c[0], c[1], c[2], col, o);
      tri(c[0], c[1], c[2], d[0], d[1], d[2], x, y + ry, z, col, o);
      tri(a[0], a[1], a[2], b[0], b[1], b[2], x, y - ry * 0.45, z, col, o * 0.72, 1);
    }
  };
  return { P, K, tri, quad, cone, box, blob, ball };
}

// One side of the net of ground points: even steps of CELL between a and b,
// then longer and longer steps out to lo and hi (far away needs less detail).
const CELL = 1.55, GROW = 0.04;
function ruler(lo, a, b, hi) {
  const reach = (span) => Math.ceil((-1 + Math.sqrt(1 + 4 * GROW * (span / CELL))) / (2 * GROW));
  const k0 = reach(a - lo), mid = Math.round((b - a) / CELL), k1 = reach(hi - b), end = a + mid * CELL;
  const out = (k) => CELL * (k + GROW * k * k), back = (span) => (-1 + Math.sqrt(1 + 4 * GROW * (span / CELL))) / (2 * GROW);
  return {
    n: k0 + mid + k1,
    at: (i) => (i < k0 ? a - out(k0 - i) : i <= k0 + mid ? a + (i - k0) * CELL : end + out(i - k0 - mid)),
    // (which step of the net a spot falls in, with the part of a step left over)
    index: (v) => (v < a ? k0 - back(a - v) : v <= end ? k0 + (v - a) / CELL : k0 + mid + back(v - end)),
  };
}

function build(camPos, reach) {
  const B = builder(camPos, reach);
  const { tri, quad, cone, box, blob, ball } = B;
  const R = rng(20261230);
  const rnd = (a, b) => a + (b - a) * R();

  // --- the ground: a net of points, jiggled so the facets are not a grid
  const RX = ruler(-235, -80, 80, 235), RZ = ruler(-205, -72, 50, 84);
  const nx = RX.n, nz = RZ.n;
  const px = new Float32Array((nx + 1) * (nz + 1)), pz = new Float32Array(px.length), ph = new Float32Array(px.length), pw = new Float32Array(px.length);
  const pk = new Array(px.length);
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const id = j * (nx + 1) + i;
      const x = RX.at(i) + (hash(i, j) - 0.5) * CELL * 0.62, z = RZ.at(j) + (hash(i + 31, j + 7) - 0.5) * CELL * 0.62;
      const g = ground(x, z);
      px[id] = x;
      pz[id] = z;
      ph[id] = g.h;
      pw[id] = g.w === null ? NaN : g.w;
      pk[id] = g.k;
    }
  }
  // is this spot in the shadow of higher ground? (a short walk towards the sun)
  const hAt = (x, z) => {
    const fi = clamp(RX.index(x), 0, nx - 1.001), fj = clamp(RZ.index(z), 0, nz - 1.001);
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, id = j * (nx + 1) + i;
    return lerp(lerp(ph[id], ph[id + 1], u), lerp(ph[id + nx + 1], ph[id + nx + 2], u), v);
  };
  const shade = (x, y, z) => {
    for (let s = 1; s <= 9; s++) {
      const t = s * 1.5;
      if (hAt(x + SUN[0] * t, z + SUN[2] * t) > y + SUN[1] * t + 0.25) return 0.7;
    }
    return 1;
  };
  const trackAt = (x, z) => {
    if (x > -20 || z > -15) return null;
    for (const t of TRACKS) if (lineDist(t.p, x, z) < t.w) return hex(t.c);
    if (lineDist(MX, x, z) < 0.4) return hex(0xb9793f);
    return null;
  };

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 2, d = a + nx + 1;
      for (const [p, q, r] of (i + j) % 2 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) {
        const hi = Math.max(ph[p], ph[q], ph[r]), lo = Math.min(ph[p], ph[q], ph[r]);
        const mx = (px[p] + px[q] + px[r]) / 3, mz = (pz[p] + pz[q] + pz[r]) / 3, mh = (ph[p] + ph[q] + ph[r]) / 3;
        const reg = region(mx, mz);
        // the land (and the first of the sea bed, under the clear shallows)
        if (hi > -0.25) {
          // its slope, for the colour
          const ux = px[q] - px[p], uy = ph[q] - ph[p], uz = pz[q] - pz[p], vx = px[r] - px[p], vy = ph[r] - ph[p], vz = pz[r] - pz[p];
          const ny = Math.abs(uz * vx - ux * vz) / (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) || 1);
          const col = trackAt(mx, mz) || landColor(mx, mz, mh, ny, reg);
          tri(px[p], ph[p], pz[p], px[q], ph[q], pz[q], px[r], ph[r], pz[r], col, shade(mx, mh, mz) * (0.97 + 0.06 * hash(i * 3 + 1, j * 5)));
        }
        // the sea
        if (lo < 0) {
          const depth = -mh;
          let col = seaColor(Math.max(0.05, depth), mx, mz, reg);
          // white water where it meets the land
          if (hi > -0.32) col = mix3(col, C.foam, reg === 'storm' || reg === 'bombie' ? 0.75 : 0.5);
          const o = 0.975 + 0.05 * hash(i * 7 + 3, j * 3 + 1);
          tri(px[p], 0, pz[p], px[q], 0, pz[q], px[r], 0, pz[r], col, o, 1);
        }
        // water up on the land: the lake, the dam, the river
        const wn = (isNaN(pw[p]) ? 0 : 1) + (isNaN(pw[q]) ? 0 : 1) + (isNaN(pw[r]) ? 0 : 1);
        if (wn > 0) {
          const lv = (v) => (isNaN(pw[v]) ? Math.max(isNaN(pw[p]) ? -9 : pw[p], isNaN(pw[q]) ? -9 : pw[q], isNaN(pw[r]) ? -9 : pw[r]) : pw[v]);
          const kind = pk[p] || pk[q] || pk[r];
          let col = kind === 'lake' ? C.lake : kind === 'dam' ? C.dam : C.river;
          if (kind === 'river') {
            // white water on the steps
            const s = alongLine(RIVER, mx, mz).s;
            col = mix3(col, C.foam, 0.75 * sm(0.55, 0.95, Math.abs(Math.sin(s * 26))));
          } else if (kind === 'lake') col = mix3(col, C.foam, 0.35 * sm(0.5, 1, Math.sin(mx * 0.5 + mz * 0.2)));
          tri(px[p], lv(p), pz[p], px[q], lv(q), pz[q], px[r], lv(r), pz[r], col, 0.98 + 0.04 * hash(i, j * 9), 1);
        }
      }
    }
  }

  // the sea beyond the net, out to the sky
  {
    const G = 14, x0 = -900, x1 = 900, z0 = -700, z1 = 300;
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const xa = lerp(x0, x1, i / G), xb = lerp(x0, x1, (i + 1) / G), za = lerp(z0, z1, j / G), zb = lerp(z0, z1, (j + 1) / G);
        quad([xa, -0.06, za], [xb, -0.06, za], [xb, -0.06, zb], [xa, -0.06, zb], C.deep, 1, 1);
      }
    }
  }

  // --- things on the land -------------------------------------------------
  const gh = (x, z) => ground(x, z).h;
  const shadow = (x, z, r, y = gh(x, z)) => {
    // a soft dark patch on the side away from the sun
    const cx = x - SUN[0] * r * 0.9, cz = z - SUN[2] * r * 0.9;
    const col = [0.1, 0.16, 0.14];
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI * 2, a1 = ((i + 1) / 6) * Math.PI * 2;
      tri(cx + Math.cos(a0) * r, y + 0.06, cz + Math.sin(a0) * r * 0.8, cx + Math.cos(a1) * r, y + 0.06, cz + Math.sin(a1) * r * 0.8, cx, y + 0.06, cz, col, 1, 1);
    }
  };
  const tree = (x, z, s, col) => {
    const y = gh(x, z);
    shadow(x, z, 0.5 * s, y);
    box(x, y, z, 0.12 * s, 0.5 * s, 0.12 * s, hex(0x6b4a2c));
    blob(x, y + 0.85 * s, z, 0.52 * s, 0.6 * s, 0.52 * s, col, R() * 3);
  };
  const pine = (x, z, s, col = hex(0x2f7a48)) => {
    const y = gh(x, z);
    shadow(x, z, 0.42 * s, y);
    box(x, y, z, 0.1 * s, 0.3 * s, 0.1 * s, hex(0x5a3d25));
    cone(x, y + 0.25 * s, z, 0.5 * s, 0.9 * s, col, 5, R() * 3);
    cone(x, y + 0.75 * s, z, 0.36 * s, 0.85 * s, [col[0] * 1.08, col[1] * 1.08, col[2] * 1.08], 5, R() * 3);
  };
  const palm = (x, z, s) => {
    const y = gh(x, z), lean = rnd(-0.35, 0.35) * s, lz = rnd(-0.25, 0.25) * s, top = [x + lean, y + 1.45 * s, z + lz];
    shadow(x + lean * 0.5, z, 0.45 * s, y);
    const tr = hex(0x8a6a44);
    quad([x - 0.07 * s, y, z], [x + 0.07 * s, y, z], [top[0] + 0.05 * s, top[1], top[2]], [top[0] - 0.05 * s, top[1], top[2]], tr, 1, 1);
    quad([x, y, z - 0.07 * s], [x, y, z + 0.07 * s], [top[0], top[1], top[2] + 0.05 * s], [top[0], top[1], top[2] - 0.05 * s], [tr[0] * 0.8, tr[1] * 0.8, tr[2] * 0.8], 1, 1);
    const lf = hex(0x3fae46), a0 = R() * 6;
    for (let i = 0; i < 6; i++) {
      const a = a0 + (i / 6) * Math.PI * 2, ex = Math.cos(a), ez = Math.sin(a), wx = -ez * 0.2 * s, wz = ex * 0.2 * s;
      const mid = [top[0] + ex * 0.5 * s, top[1] + 0.16 * s, top[2] + ez * 0.5 * s], end = [top[0] + ex * 0.95 * s, top[1] - 0.3 * s, top[2] + ez * 0.95 * s];
      const k = 0.85 + 0.3 * R();
      tri(top[0], top[1], top[2], mid[0] + wx, mid[1], mid[2] + wz, mid[0] - wx, mid[1], mid[2] - wz, lf, k);
      tri(mid[0] + wx, mid[1], mid[2] + wz, mid[0] - wx, mid[1], mid[2] - wz, end[0], end[1], end[2], lf, k * 0.9);
    }
  };
  // scatter n of something over a patch, wherever the test says it fits
  const scatter = (n, x0, x1, z0, z1, ok, put) => {
    for (let i = 0, tries = 0; i < n && tries < n * 30; tries++) {
      const x = rnd(x0, x1), z = rnd(z0, z1), g = ground(x, z);
      if (g.w !== null || g.h < 0.5 || !ok(x, z, g.h)) continue;
      put(x, z, g.h);
      i++;
    }
  };
  const slope = (x, z) => Math.hypot(gh(x + 0.6, z) - gh(x - 0.6, z), gh(x, z + 0.6) - gh(x, z - 0.6)) / 1.2;

  // GLASS LAKE: pines all round
  scatter(230, -22, 20, -58, -30, (x, z, h) => region(x, z) === 'lake' && h > 1.9 && h < 12 && slope(x, z) < 1.3, (x, z) => pine(x, z, rnd(0.9, 1.5)));
  // the ranges behind everything: dark forest on the lower slopes
  scatter(260, -140, 140, -92, -52, (x, z, h) => h > 3 && h < 17 && slope(x, z) < 1.2 && region(x, z) !== 'gorge', (x, z) => pine(x, z, rnd(1.2, 2), hex(0x2c6e46)));
  // IRONBARK RANGE: gums and scrub
  scatter(150, -72, -24, -62, -29, (x, z, h) => region(x, z) === 'range' && !trackAt(x, z) && slope(x, z) < 1.4, (x, z) => (R() < 0.7 ? tree(x, z, rnd(0.8, 1.3), hex(R() < 0.5 ? 0x5f8f4a : 0x76904a)) : blob(x, gh(x, z) + 0.15, z, 0.45, 0.35, 0.45, hex(0x8a9a50), R() * 3)));
  // TURQUOISE COAST: low heath
  scatter(120, -72, -26, -34, -17, (x, z, h) => region(x, z) === 'coast' && h > 1.6 && !trackAt(x, z), (x, z) => blob(x, gh(x, z) + 0.12, z, rnd(0.35, 0.6), rnd(0.25, 0.4), rnd(0.35, 0.6), hex(R() < 0.5 ? 0x7c9450 : 0x8fa860), R() * 3));
  // the country between the places
  scatter(170, -30, 34, -34, -12, (x, z, h) => (region(x, z) === 'lake' || region(x, z) === 'harbour') && h > 1.5 && Math.abs(x) > 14 && slope(x, z) < 1, (x, z) => tree(x, z, rnd(0.8, 1.3), hex(R() < 0.5 ? 0x58a548 : 0x479a4c)));
  // THE GORGE: tussock and a few beech on the lower walls
  scatter(70, 28, 66, -60, -18, (x, z, h) => region(x, z) === 'gorge' && h < 9 && slope(x, z) < 1.5 && lineDist(RIVER, x, z) > 2.6, (x, z) => (R() < 0.5 ? pine(x, z, rnd(0.8, 1.2), hex(0x3a7c50)) : blob(x, gh(x, z) + 0.1, z, 0.4, 0.3, 0.4, C.tussock, R() * 3)));
  // STORM COAST: bent, dark trees on the cliff tops
  scatter(45, 36, 72, -30, -9, (x, z, h) => region(x, z) === 'storm' && h > 5 && slope(x, z) < 1, (x, z) => pine(x, z, rnd(0.7, 1.1), hex(0x23493a)));
  // PALM BAY and the volcano's shore: palms
  scatter(75, 0, 26, 6, 32, (x, z, h) => region(x, z) === 'bay' && h > 0.7 && h < 3.4, (x, z) => palm(x, z, rnd(0.95, 1.4)));
  scatter(60, 2, 22, 6, 18, (x, z, h) => region(x, z) === 'bay' && h > 1.6, (x, z) => blob(x, gh(x, z) + 0.2, z, rnd(0.6, 1), rnd(0.5, 0.8), rnd(0.6, 1), hex(R() < 0.5 ? 0x3faf4a : 0x55c452), R() * 3));
  scatter(46, 34, 60, 10, 36, (x, z, h) => region(x, z) === 'reef' && h > 0.7 && h < 3, (x, z) => palm(x, z, rnd(0.9, 1.3)));
  scatter(50, 36, 58, 12, 34, (x, z, h) => region(x, z) === 'reef' && h > 1.5 && h < 6, (x, z) => blob(x, gh(x, z) + 0.2, z, rnd(0.6, 0.95), rnd(0.5, 0.75), rnd(0.6, 0.95), hex(0x3f9f48), R() * 3));
  // BREAKER BEACH: pines along the dune
  scatter(60, -46, -4, 2, 12, (x, z, h) => region(x, z) === 'beach' && h > 1.9, (x, z) => pine(x, z, rnd(0.8, 1.2), hex(0x3a8a52)));
  // THE BOMBIE's cape: scrub
  scatter(40, -70, -46, 16, 34, (x, z, h) => region(x, z) === 'bombie' && h > 1.5 && slope(x, z) < 1.2, (x, z) => blob(x, gh(x, z) + 0.15, z, rnd(0.5, 0.8), rnd(0.35, 0.55), rnd(0.5, 0.8), hex(0x4f7a4c), R() * 3));

  // --- HARBOUR CITY: the town, the docks, the light
  {
    const walls = [0xf2d9b0, 0xe9b08a, 0xf4e6c8, 0xd98f6a, 0xbfd3df, 0xf0c36f, 0xe6e0d2];
    const roofs = [0xc4573a, 0xb04a34, 0x8e4a3a, 0x4a6274, 0xd06a40];
    for (let gx = -11; gx <= 11; gx += 1.7) {
      for (let gz = -22; gz <= -8.4; gz += 1.7) {
        const x = gx + rnd(-0.25, 0.25), z = gz + rnd(-0.25, 0.25), g = ground(x, z);
        if (g.h < 0.6 || g.h > 1.4 || region(x, z) !== 'harbour') continue;
        if (CANALS.some((c) => lineDist(c, x, z) < 1.25)) continue;
        const tall = Math.exp(-((x / 6) ** 2)) * Math.exp(-(((z + 14) / 4) ** 2));
        const hgt = rnd(0.7, 1.2) + tall * rnd(0.6, 2.6), w = rnd(1.0, 1.35), d = rnd(1.0, 1.35);
        shadow(x, z, 0.75, g.h);
        box(x, g.h, z, w, hgt, d, hex(walls[Math.floor(R() * walls.length)]), 0, hex(roofs[Math.floor(R() * roofs.length)]));
      }
    }
    // the towers in the middle of town
    for (const [x, z, w, hgt, col] of [[-1.6, -13.4, 1.25, 4.8, 0x8fc4e6], [0.4, -14.6, 1.15, 6.2, 0xdfe9ee], [1.9, -12.9, 1.1, 3.9, 0x6fa8cf], [-2.9, -15.2, 1.05, 3.4, 0xf0e6d0], [2.6, -15.4, 1.1, 4.4, 0x9bd0e8], [-0.4, -11.9, 1.0, 3.0, 0xe8d9b8]]) {
      const y = gh(x, z);
      if (y < 0.4) continue;
      shadow(x, z, 1.1, y);
      box(x, y, z, w, hgt, w, hex(col), 0.2, hex(0x3b4a57));
    }
    // little bridges over the canals
    for (const [x, z, rot] of [[-5.5, -12.5, 0], [4.5, -13, 0], [-1, -16.5, Math.PI / 2], [7, -16.5, Math.PI / 2], [4.5, -18.5, 0]]) box(x, 0.75, z, 1.9, 0.22, 0.6, hex(0xb9b2a4), rot);
    // the container terminal and its cranes
    const cols = [0xd9483b, 0x2f7fd0, 0xf0b23a, 0x3fa56b, 0xe8e2d4];
    for (let i = 0; i < 16; i++) {
      const x = 12.5 + (i % 4) * 1.15, z = -11.5 - Math.floor(i / 4) * 0.75;
      if (gh(x, z) > 0.3) box(x, gh(x, z), z, 1, 0.42 * (1 + Math.floor(R() * 2)), 0.5, hex(cols[Math.floor(R() * cols.length)]));
    }
    for (const x of [13, 15.4]) {
      const z = -9.6, y = gh(x, z), red = hex(0xe0523a);
      box(x - 0.5, y, z, 0.16, 2.3, 0.16, red);
      box(x + 0.5, y, z, 0.16, 2.3, 0.16, red);
      box(x, y + 2.3, z + 0.9, 1.3, 0.2, 3.2, red);
    }
    // the lighthouse on the end of the breakwater
    {
      const x = -5, z = -2.6, y = gh(x, z);
      cone(x, y, z, 0.5, 0.4, hex(0xd8d2c4), 8);
      for (let i = 0; i < 4; i++) {
        const r0 = 0.36 - i * 0.03, col = hex(i % 2 ? 0xe0483a : 0xf6f4ee);
        box(x, y + 0.3 + i * 0.55, z, r0 * 1.6, 0.55, r0 * 1.6, col, Math.PI / 4);
      }
      cone(x, y + 2.5, z, 0.42, 0.45, hex(0x2c3a44), 6);
      blob(x, y + 2.45, z, 0.2, 0.2, 0.2, hex(0xfff3b0), 0, 1.3);
    }
    // a ship coming in, and boats in the basin
    {
      const x = 2.5, z = 3.5, hull = hex(0x2c3e50);
      box(x, 0, z, 5.4, 0.6, 1.3, hull, 0.25, hex(0x9c3a2e));
      box(x + 1.5, 0.6, z + 0.4, 1.2, 0.9, 0.9, hex(0xf2efe8), 0.25);
      for (let i = 0; i < 3; i++) box(x - 1.4 + i * 0.9, 0.6, z - 0.3 + i * 0.23, 0.8, 0.4, 0.8, hex(cols[i]), 0.25);
      // its wake
      tri(x - 2.7, 0.03, z - 0.7, x - 8.5, 0.03, z - 3.4, x - 8.2, 0.03, z - 0.6, C.foam, 0.97, 1);
    }
    for (let i = 0; i < 7; i++) {
      const x = rnd(-8, 8), z = rnd(-8, -4.5);
      if (gh(x, z) < -0.5) box(x, 0, z, 0.9, 0.2, 0.36, hex(0xf6f4ee), R() * 3, hex(i % 2 ? 0x2f7fd0 : 0xe0483a));
    }
  }

  // --- BREAKER BEACH: the lifeguard tower, umbrellas, and the surf
  {
    const x = -25, z = 10.6, y = gh(x, z);
    for (const [ox, oz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) box(x + ox, y, z + oz, 0.08, 0.8, 0.08, hex(0xf6f4ee));
    box(x, y + 0.8, z, 0.95, 0.6, 0.95, hex(0xf2c230), 0, hex(0xe0483a));
    for (let i = 0; i < 9; i++) {
      const ux = rnd(-38, -12), uz = 8 + 0.011 * (ux + 25) ** 2 + rnd(1.3, 2.3), uy = gh(ux, uz);
      if (uy < 0.25) continue;
      box(ux, uy, uz, 0.05, 0.5, 0.05, hex(0xf6f4ee));
      cone(ux, uy + 0.45, uz, 0.42, 0.25, hex([0xe0483a, 0x2f9fe0, 0xf2c230, 0xff7fb0][i % 4]), 6);
    }
    // lines of surf rolling in on the bar
    for (let k = 0; k < 4; k++) {
      for (let i = -15; i < 15; i += 1.5) {
        const xa = -25 + i, xb = xa + 1.5, zf = (xx) => 8 + 0.011 * (xx + 25) ** 2 + 5.2 + k * 1.75 + 0.35 * Math.sin(xx * 0.6 + k * 2);
        if (hash(i + k * 13, k) < 0.2) continue;
        const wd = 0.3 + 0.12 * (3 - k);
        quad([xa, 0.05, zf(xa)], [xb, 0.05, zf(xb)], [xb, 0.05, zf(xb) + wd], [xa, 0.05, zf(xa) + wd], C.foam, k === 0 ? 1 : 0.95, 1);
      }
    }
  }

  // --- PALM BAY: ramps, buoys and a ski cutting across the lagoon
  {
    const ramp = (x, z, rot) => {
      const c = Math.cos(rot), s = Math.sin(rot), p = (a, y, b) => [x + a * c - b * s, y, z + a * s + b * c];
      const yel = hex(0xf5c426), dk = hex(0xc9951c);
      quad(p(-0.7, 0.02, -0.45), p(-0.7, 0.02, 0.45), p(0.7, 0.75, 0.45), p(0.7, 0.75, -0.45), yel);
      quad(p(0.7, 0.75, -0.45), p(0.7, 0.75, 0.45), p(0.7, 0, 0.45), p(0.7, 0, -0.45), dk);
      tri(...p(-0.7, 0, 0.45), ...p(0.7, 0.75, 0.45), ...p(0.7, 0, 0.45), dk);
    };
    ramp(12.5, 19.5, 0.3);
    ramp(16, 16.5, 2.2);
    ramp(21.5, 24.5, -0.6);
    for (let i = 0; i < 6; i++) blob(9.5 + i * 1.15, 0.12, 22.6 + 0.5 * Math.sin(i * 1.3), 0.17, 0.2, 0.17, hex(i % 2 ? 0xff7a1f : 0xf6f4ee));
    // the ski and its wake
    const sx = 17.5, sz = 21.5;
    box(sx, 0.02, sz, 0.85, 0.22, 0.34, hex(0xe0304a), 0.5, hex(0x20242a));
    tri(sx - 0.4, 0.04, sz - 0.2, sx - 3.6, 0.04, sz - 1.25, sx - 3.3, 0.04, sz - 2.3, C.foam, 1, 1);
    // a jetty on the lagoon's shore
    box(8.3, 0.25, 15.3, 0.5, 0.12, 2.6, hex(0xa98458), 0.5);
  }

  // --- THUNDER REEF: smoke from the crater, breakers on the ring
  {
    for (let i = 0; i < 8; i++) ball(47 + i * i * 0.2 + rnd(-0.4, 0.4), 14.4 + i * 1.35, 23 - i * 0.3 + rnd(-0.3, 0.3), 1.1 + i * 0.42, 0.9 + i * 0.3, 1.0 + i * 0.36, mix3(hex(0x6a625b), hex(0xe6eaec), i / 7), R() * 3, 1.05);
    for (let a = -0.15; a < Math.PI + 0.15; a += 0.12) {
      if (hash(Math.round(a * 50), 5) < 0.18) continue;
      const r0 = 16.9 + 0.5 * Math.sin(a * 5), r1 = r0 + 0.75, b = a + 0.12;
      quad([47 + Math.cos(a) * r0, 0.05, 23 + Math.sin(a) * r0], [47 + Math.cos(b) * r0, 0.05, 23 + Math.sin(b) * r0], [47 + Math.cos(b) * r1, 0.05, 23 + Math.sin(b) * r1], [47 + Math.cos(a) * r1, 0.05, 23 + Math.sin(a) * r1], C.foam, 1, 1);
    }
  }

  // --- THE BOMBIE: one giant wave standing up on the lone reef
  {
    // (u runs along the crest, v the way the wave is going: towards you and a little to the right)
    const TH = 0.42, ux = Math.cos(TH), uz = -Math.sin(TH), vx = Math.sin(TH), vz = Math.cos(TH);
    const at = (u, v, y) => [WAVE.x + u * ux + v * vx, y, WAVE.z + u * uz + v * vz];
    const N = 26, L = 17, H = 6.3, BRK = -0.21; // (left of BRK it has broken; just right of it the lip is coming over)
    // how high the crest stands along it, how far its ends hang back, and its face from lip to trough
    const top = (u) => H * Math.pow(Math.max(0, Math.cos((u / L) * Math.PI)), 0.7);
    const lag = (u) => -5.2 * (u / (L / 2)) ** 2;
    const KEY = [[0, 1, 0x9aeaf4], [0.9, 0.9, 0x58cdec], [2.0, 0.7, 0x2ba8df], [3.3, 0.44, 0x1785c9], [4.8, 0.2, 0x0f66ae], [6.4, 0.02, 0x0b529a]];
    const FACE = [];
    for (let b = 0; b < KEY.length - 1; b++) {
      for (let s = 0; s < 2; s++) FACE.push([lerp(KEY[b][0], KEY[b + 1][0], s / 2), lerp(KEY[b][1], KEY[b + 1][1], s / 2), mix3(hex(KEY[b][2]), hex(KEY[b + 1][2]), s / 2)]);
    }
    FACE.push([6.4, 0.02, hex(0x0b529a)]);
    const shade = hex(0x0d58a2), white = [0.95, 0.985, 1], mist = [0.84, 0.93, 0.98];
    for (let i = 0; i < N; i++) {
      const u0 = (i / N - 0.5) * L, u1 = ((i + 1) / N - 0.5) * L, h0 = top(u0), h1 = top(u1), g0 = lag(u0), g1 = lag(u1), um = (u0 + u1) / 2 / L;
      // its back, in its own shade: a long easy slope up out of the sea
      quad(at(u0, g0 - 8.5, 0.02), at(u1, g1 - 8.5, 0.02), at(u1, g1 - 3.6, h1 * 0.55), at(u0, g0 - 3.6, h0 * 0.55), C.deep, 1, 1);
      quad(at(u0, g0 - 3.6, h0 * 0.55), at(u1, g1 - 3.6, h1 * 0.55), at(u1, g1, h1), at(u0, g0, h0), shade, 1, 1);
      // the face, lip to trough (a little lighter towards the open shoulder), and the dark water it draws up at its foot
      const lite = 1 + 0.1 * sm(-0.1, 0.45, um);
      for (let b = 0; b < FACE.length - 1; b++) {
        const [va, ya, ca] = FACE[b], [vb, yb] = FACE[b + 1];
        quad(at(u0, g0 + va, h0 * ya), at(u1, g1 + va, h1 * ya), at(u1, g1 + vb, h1 * yb), at(u0, g0 + vb, h0 * yb), ca, lite, 1);
      }
      quad(at(u0, g0 + 6.4, 0.02), at(u1, g1 + 6.4, 0.02), at(u1, g1 + 7.7, 0.02), at(u0, g0 + 7.7, 0.02), hex(0x0d5aa6), 1, 1);
      if (um < BRK) {
        // broken: a wall of white water, tumbling out in front with a ragged edge
        const r0 = 3.7 + 2.1 * hash(i, 7), r1 = 3.7 + 2.1 * hash(i + 1, 7);
        quad(at(u0, g0 - 0.5, h0 * 1.02), at(u1, g1 - 0.5, h1 * 1.02), at(u1, g1 + 1.9, h1 * 0.6), at(u0, g0 + 1.9, h0 * 0.6), white, 1, 1);
        quad(at(u0, g0 + 1.9, h0 * 0.6), at(u1, g1 + 1.9, h1 * 0.6), at(u1, g1 + r1, 0.05), at(u0, g0 + r0, 0.05), mist, 1, 1);
      } else if (um < BRK + 0.2) {
        // coming over: a thick lip thrown out ahead of the crest, and the dark of the barrel under it
        const t0 = 1 - sm(BRK, BRK + 0.2, u0 / L), t1 = 1 - sm(BRK, BRK + 0.2, u1 / L);
        quad(at(u0, g0 + 0.5, h0 * 0.93), at(u1, g1 + 0.5, h1 * 0.93), at(u1, g1 + 0.9 + 2.3 * t1, h1 * (0.9 - 0.42 * t1)), at(u0, g0 + 0.9 + 2.3 * t0, h0 * (0.9 - 0.42 * t0)), hex(0x0a4585), 1, 1);
        quad(at(u0, g0 - 0.4, h0 * 1.01), at(u1, g1 - 0.4, h1 * 1.01), at(u1, g1 + 0.5 + 1.9 * t1, h1 * (1 - 0.14 * t1)), at(u0, g0 + 0.5 + 1.9 * t0, h0 * (1 - 0.14 * t0)), white, 1, 1);
        quad(at(u0, g0 + 0.5 + 1.9 * t0, h0 * (1 - 0.14 * t0)), at(u1, g1 + 0.5 + 1.9 * t1, h1 * (1 - 0.14 * t1)), at(u1, g1 + 0.9 + 2.3 * t1, h1 * (0.9 - 0.42 * t1)), at(u0, g0 + 0.9 + 2.3 * t0, h0 * (0.9 - 0.42 * t0)), mist, 1, 1);
      } else {
        // not yet: a white feathering crest, thinner out along the shoulder
        const w0 = 0.75 * (1 - sm(0.12, 0.5, u0 / L)) + 0.12, w1 = 0.75 * (1 - sm(0.12, 0.5, u1 / L)) + 0.12;
        quad(at(u0, g0 - 0.3, h0 * 1.01), at(u1, g1 - 0.3, h1 * 1.01), at(u1, g1 + w1, h1 * 0.955), at(u0, g0 + w0, h0 * 0.955), white, 1, 1);
      }
    }
    // the water running up the open face in streaks
    for (let j = 0; j < 9; j++) {
      const u = L * (BRK + 0.24 + j * 0.052), hh = top(u), g = lag(u), w = 0.11, sl = 0.5;
      for (let b = 2; b < FACE.length - 2; b++) {
        const [va, ya] = FACE[b], [vb, yb] = FACE[b + 1];
        quad(at(u + sl * (va / 6.4), g + va, hh * ya + 0.03), at(u + sl * (va / 6.4) + w, g + va, hh * ya + 0.03), at(u + sl * (vb / 6.4) + w, g + vb, hh * yb + 0.03), at(u + sl * (vb / 6.4), g + vb, hh * yb + 0.03), hex(0x7fdcf2), 1, 1);
      }
    }
    // the white water boiling out in front of where it broke, and the foam it leaves on the reef
    for (let i = 0; i < 16; i++) {
      const u = rnd(-L * 0.46, L * BRK), p = at(u, lag(u) + rnd(2.4, 5.4), rnd(0.1, 0.4)), s = rnd(0.5, 0.95);
      ball(p[0], p[1], p[2], s, s * 0.62, s * 0.85, C.foam, R() * 3, 1.03);
    }
    for (let i = 0; i < 6; i++) {
      const u = rnd(-L * 0.42, L * (BRK + 0.03)), p = at(u, lag(u) + rnd(1.2, 2.2), top(u) * rnd(0.5, 0.8)), s = rnd(0.6, 1.0);
      ball(p[0], p[1], p[2], s, s * 0.6, s * 0.8, C.foam, R() * 3, 1.04);
    }
    for (let k = 0; k < 3; k++) {
      for (let j = 0; j < 8; j++) {
        if (hash(j, k + 40) < 0.25) continue;
        const u0 = -L * 0.5 + j * 1.2 + k * 0.4, u1 = u0 + 0.95, v = 7.0 + k * 1.35;
        quad(at(u0, lag(u0) + v, 0.04), at(u1, lag(u1) + v, 0.04), at(u1, lag(u1) + v + 0.3, 0.04), at(u0, lag(u0) + v + 0.3, 0.04), C.foam, 0.97, 1);
      }
    }
    // spray blown back off the top
    for (let i = 0; i < 12; i++) {
      const u = rnd(-L * 0.3, L * 0.28), p = at(u, lag(u) - rnd(0.6, 2.6), top(u) + rnd(0.15, 0.9)), s = rnd(0.28, 0.5);
      blob(p[0], p[1], p[2], s, s * 0.6, s, C.foam, R() * 3, 1.02);
    }
    // a surfer's line drawn down the open face, and the ski that towed them in, out on the shoulder
    {
      const a = L * 0.3, b = L * 0.06;
      for (let j = 0; j < 6; j++) {
        const ta = j / 6, tb = (j + 1) / 6, ua = lerp(a, b, ta), ub = lerp(a, b, tb), fa = lerp(1.0, 3.6, ta), fb = lerp(1.0, 3.6, tb);
        const ya = top(ua) * lerp(0.86, 0.4, ta) + 0.06, yb = top(ub) * lerp(0.86, 0.4, tb) + 0.06;
        quad(at(ua, lag(ua) + fa, ya), at(ub, lag(ub) + fb, yb), at(ub, lag(ub) + fb + 0.24, yb - 0.05), at(ua, lag(ua) + fa + 0.08, ya - 0.02), C.foam, 1, 1);
      }
      const s = at(b, lag(b) + 3.7, top(b) * 0.4 + 0.1);
      box(s[0], s[1], s[2], 0.75, 0.12, 0.26, hex(0xf5c426), 2.2);
      box(s[0], s[1] + 0.12, s[2], 0.2, 0.55, 0.2, hex(0x20242a), 2.2);
    }
    const sk = at(L * 0.47, 7.4, 0.02);
    box(sk[0], 0.02, sk[2], 0.9, 0.24, 0.36, hex(0xf5c426), 2.4, hex(0x20242a));
    tri(sk[0] + 0.4, 0.04, sk[2] + 0.1, sk[0] + 3.6, 0.04, sk[2] + 1.6, sk[0] + 3.9, 0.04, sk[2] + 0.5, C.foam, 1, 1);
  }
  // --- STORM COAST: the cloud that never leaves, rain and a bolt
  {
    const cl = [[52, 20, -10, 7.5, 4.4, 5.5], [45, 19.4, -12.5, 5.6, 3.4, 4.4], [59.5, 19.6, -9, 6, 3.6, 4.6], [49, 21, -15.5, 6, 3.6, 4.4], [56, 21, -4.5, 5, 3, 4], [41, 18.6, -8, 4, 2.4, 3.2], [64, 19, -13, 4.2, 2.6, 3.4]];
    for (const [x, y, z, rx, ry, rz] of cl) ball(x, y, z, rx, ry, rz, hex(0x566373), R() * 3, 1);
    // its shadow on the sea and the cliffs is in the dark water colour; rain:
    for (let i = 0; i < 70; i++) {
      const x = rnd(42, 63), z = rnd(-16, -1), y = rnd(7, 18), len = rnd(1.4, 2.6);
      quad([x, y, z], [x + 0.07, y, z], [x - 0.45 + 0.07, y - len, z + 0.2], [x - 0.45, y - len, z + 0.2], hex(0xbfd6e4), 1, 1);
    }
    const bolt = [[53, 19.5, -6], [52.2, 16.5, -5.6], [53.3, 15, -5.3], [52, 11.5, -4.8], [52.9, 10.2, -4.6], [51.8, 6.5, -4.2]];
    for (let i = 0; i < bolt.length - 1; i++) {
      const a = bolt[i], b = bolt[i + 1], w = 0.26 - i * 0.03;
      quad([a[0] - w, a[1], a[2]], [a[0] + w, a[1], a[2]], [b[0] + w * 0.8, b[1], b[2]], [b[0] - w * 0.8, b[1], b[2]], hex(0xfff6b8), 1.1, 1);
    }
  }

  // --- THE GORGE: a bridge over the canyon, white water below the last drop
  {
    const a = alongLine(RIVER, 41.5, -31);
    box(41.6, Math.max(0, 11 * (1 - sm(0.12, 0.93, a.s))) + 2.6, -31, 6.4, 0.25, 0.7, hex(0x8a6a48), 0.25);
    for (let i = 0; i < 5; i++) blob(36.3 + rnd(-0.8, 0.8), 0.15, -9.5 + rnd(-1, 1.4), 0.5, 0.25, 0.5, C.foam, R() * 3);
  }

  // --- IRONBARK RANGE and the TURQUOISE COAST: camps and things on wheels
  {
    const tent = (x, z, col) => cone(x, gh(x, z), z, 0.55, 0.6, hex(col), 4, 0.8);
    tent(-41.5, -36.2, 0xf2a03a);
    tent(-40.2, -37.4, 0x3f8fd0);
    tent(-42.6, -37.6, 0xe6e0d2);
    const car = (x, z, rot, col) => {
      const y = gh(x, z);
      box(x, y + 0.12, z, 0.9, 0.3, 0.46, hex(col), rot);
      box(x - 0.1 * Math.cos(rot), y + 0.42, z - 0.1 * Math.sin(rot), 0.5, 0.24, 0.42, hex(0x1c2228), rot, hex(col));
    };
    car(-52, -37.2, 0.3, 0xf6f4ee);
    car(-45, -53.6, -0.6, 0xd9483b);
    car(-56, -24.2, 0.4, 0xf2c230);
    car(-39.3, -27, 0.2, 0x3fa56b);
    // the motocross track's start gate and two jumps
    box(-43, gh(-43, -29) + 0.0, -29, 0.12, 0.7, 1.2, hex(0xe0483a), 0.4);
    cone(-39.8, gh(-39.8, -30.6), -30.6, 0.7, 0.55, hex(0xb9793f), 4, 0.6);
    cone(-40.6, gh(-40.6, -27.4), -27.4, 0.7, 0.5, hex(0xb9793f), 4, 0.2);
  }

  // --- GLASS LAKE: a jetty, a ramp and a ski drawing a line across the mirror
  {
    box(-8.5, LAKE.level + 0.12, -38.4, 0.45, 0.1, 2.4, hex(0xa98458), 0.2);
    box(1.5, LAKE.level, -44.5, 0.75, 0.2, 0.3, hex(0x34c0e0), 0.1, hex(0x20242a));
    tri(1.1, LAKE.level + 0.03, -44.6, -3.4, LAKE.level + 0.03, -44.4, -3.2, LAKE.level + 0.03, -45.4, C.foam, 1, 1);
  }

  // --- THE POINT BREAK: scrub on the headlands, and the swell peeling down
  // the inside of the point into the bay (last here, so that adding it moved
  // nothing else in the picture)
  {
    scatter(54, POINT.x - 16, POINT.x + 14, POINT.z - 10, POINT.z + 10, (x, z, h) => region(x, z) === 'point' && h > 1.25, (x, z) => blob(x, gh(x, z) + 0.15, z, rnd(0.5, 0.9), rnd(0.4, 0.62), rnd(0.5, 0.9), hex(R() < 0.5 ? 0x3f9a4a : 0x5fb552), R() * 3));
    scatter(7, POINT.x - 8, POINT.x + 7, POINT.z - 6, POINT.z - 1, (x, z, h) => region(x, z) === 'point' && h > 0.8 && h < 1.6, (x, z) => pine(x, z, rnd(0.7, 1), hex(0x3a8a52)));
    // each line of surf starts off the tip of the point and runs down its inside edge, later and later
    for (let k = 0; k < 4; k++) {
      const a = [POINT.x - 9 + k * 1.2, POINT.z + 6.9 - k * 1.95], b = [POINT.x + 1.6 + k * 1.2, POINT.z + 5.9 - k * 1.75], n = 8;
      for (let j = 0; j < n; j++) {
        const t0 = j / n, t1 = (j + 0.84) / n, bow = (t) => 0.8 * Math.sin(t * Math.PI), wd = 0.46 - 0.24 * t0;
        const p0 = [lerp(a[0], b[0], t0), lerp(a[1], b[1], t0) + bow(t0)], p1 = [lerp(a[0], b[0], t1), lerp(a[1], b[1], t1) + bow(t1)];
        // (only on the water: so each line starts at the rocks of the point)
        if (gh(p0[0], p0[1]) > -0.3 || gh(p1[0], p1[1]) > -0.3 || gh(p0[0], p0[1] + wd) > -0.3) continue;
        quad([p0[0], 0.05, p0[1]], [p1[0], 0.05, p1[1]], [p1[0], 0.05, p1[1] + wd], [p0[0], 0.05, p0[1] + wd], C.foam, 1, 1);
      }
    }
    // a ski on the first one
    box(POINT.x - 2.2, 0.03, POINT.z + 7.6, 0.8, 0.22, 0.32, hex(0x34c0e0), -0.2, hex(0x20242a));
  }

  return B;
}

// --------------------------------------------------------- the picture
// Where the camera stands so that every place fits in the free part of the
// picture (the part the map's card and the title are not in front of): a
// wide screen is fitted by its height, a narrow one by its width. The rest
// of the picture is more of the same sea and land around it.
const HALF_W = 79, HALF_H = 50;
function cameraFor(w, h, free) {
  const cam = new THREE.PerspectiveCamera(30, free.w / free.h, 2, 1500);
  const t = Math.tan((cam.fov * Math.PI) / 360);
  const look = new THREE.Vector3(-1, 0, -15), dir = new THREE.Vector3(0, 0.74, 0.675).normalize();
  const dist = Math.max(HALF_W / (t * (free.w / free.h)), HALF_H / t);
  cam.position.copy(look).addScaledVector(dir, dist);
  cam.lookAt(look);
  cam.userData.reach = dist;
  cam.setViewOffset(free.w, free.h, -free.x, -free.y, w, h);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

// Draw the world w by h pixels with the game's renderer. free: the part of
// the picture the places must fit in, in pixels { x, y, w, h } (all of it
// when left out). Returns the picture (a canvas, or null if it could not be
// drawn) and where each map's pin goes on it, as parts of its width and
// height: { canvas, at: { bay: [x, y], ... } }.
export function drawWorld(renderer, w, h, free) {
  w = Math.max(64, Math.round(w));
  h = Math.max(64, Math.round(h));
  if (!free || !(free.w > 40) || !(free.h > 40)) free = { x: 0, y: 0, w, h };
  const cam = cameraFor(w, h, free);
  const at = {};
  const v = new THREE.Vector3();
  for (const [id, p] of Object.entries(PLACES)) {
    v.set(p[0], p[1], p[2]).project(cam);
    at[id] = [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5];
  }
  let geo = null, mat = null, rt = null;
  try {
    const B = build([cam.position.x, cam.position.y, cam.position.z], cam.userData.reach);
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(B.P), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(B.K), 3));
    mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(mesh);
    rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, depthBuffer: true });
    const prev = renderer.getRenderTarget();
    const col = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    const px = new Uint8Array(w * h * 4);
    try {
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0x0f62ad, 1);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    } finally {
      renderer.setRenderTarget(prev);
      renderer.setClearColor(col, alpha);
    }
    // (the picture comes back bottom row first)
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    // (nothing came back: a lost graphics context)
    let any = 0;
    for (let i = 0; i < 4000 && !any; i++) any = img.data[(i * 9973 * 4) % img.data.length];
    if (!any) return { canvas: null, at };
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    ctx.putImageData(img, 0, 0);
    return { canvas, at };
  } catch (e) {
    console.warn('jetski: map picture', e);
    return { canvas: null, at };
  } finally {
    if (geo) geo.dispose();
    if (mat) mat.dispose();
    if (rt) rt.dispose();
  }
}
