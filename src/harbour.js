// HARBOUR CITY: a harbour town on a river mouth. Stone quays with vertical
// walls, two canals through the old town under seven stone bridges (one of
// them only 2.3 m high), a marina inside a line of no-wake buoys, a container
// terminal, two rock breakwaters with a lighthouse and a green beacon, and the
// river winding up into the hills behind.
//
// Plain maths (no three.js): the terrain grid, the physics, the spray, the
// boat routes and the mini map all read it. x = east, z = south (north is -z).
//
// The quays are solid slabs (harbourscene.js draws them): the terrain under
// them stays deep so nothing ramps up a quay wall, and the walls themselves
// are a signed distance field (sdf) the game pushes riders out of.

import { makeNoise2D, smoothstep } from './util.js';

const sm = smoothstep;
const N2 = makeNoise2D(8128);

export const rng = (seed) => {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

// a smooth curve through points (Catmull-Rom), n steps per span
export function smooth(pts, n = 8) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// the two sides of a thick line: [left, right]
export function sides(line, w) {
  const L = [], R = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const nx = dz, nz = -dx;
    L.push([line[i][0] + nx * w * 0.5, line[i][1] + nz * w * 0.5]);
    R.push([line[i][0] - nx * w * 0.5, line[i][1] - nz * w * 0.5]);
  }
  return [L, R];
}

// a thick line as a closed polygon with rounded ends
export function ribbon(line, w) {
  const [L, R] = sides(line, w);
  const cap = (p, q, steps = 6) => {
    const out = [];
    const a0 = Math.atan2(p[1] - q[1], p[0] - q[0]);
    for (let k = 1; k < steps; k++) {
      const a = a0 + Math.PI / 2 - (Math.PI * k) / steps;
      out.push([p[0] + Math.cos(a) * w * 0.5, p[1] + Math.sin(a) * w * 0.5]);
    }
    return out;
  };
  const n = line.length;
  return [...L, ...cap(line[n - 1], line[n - 2]), ...R.reverse(), ...cap(line[0], line[1])];
}

// keep the part of a polygon south of z = zc (Sutherland-Hodgman)
export function clipNorth(poly, zc) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ain = a[1] >= zc, bin = b[1] >= zc;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (zc - a[1]) / (b[1] - a[1]);
      out.push([a[0] + (b[0] - a[0]) * t, zc]);
    }
  }
  return out;
}

// ------------------------------------------------------------------ water
export const QUAY = 2.2; // quay top above the still water
export const RIVER_W = 46;
export const RIVER = smooth([[-560, -180], [-548, -300], [-592, -440], [-560, -600], [-626, -760], [-600, -920], [-660, -1080], [-648, -1320], [-700, -1500]], 10);
const [riverL, riverR] = sides(RIVER, RIVER_W);
export const CANAL_W = 24;
export const TOWN_N = -870; // north of this the land is hills (the terrain), south of it quays (slabs)

// ------------------------------------------------------------------ land
export const WEST = [[-1600, -1600], ...riverL.slice().reverse().filter((p) => p[1] > -1600), [-700, -180], [-700, 300], [-760, 420], [-1600, 420]];
export const MID = (() => {
  const east = riverR.filter((p) => p[1] > -1600);
  return [[east[east.length - 1][0], -1600], [1600, -1600], [1600, 262], [420, 262], [420, -180], [162, -180], [162, -772], [-162, -772], [-162, -180], ...east];
})();
export const ISLAND = [[-138, -748], [138, -748], [138, -180], [-138, -180]];
export const BW_EAST = smooth([[790, 262], [705, 335], [600, 440], [470, 522], [330, 562], [286, 570]], 6);
export const BW_WEST = smooth([[-770, 330], [-560, 420], [-330, 505], [-100, 556], [44, 574]], 6);
export const BW_W = 22;
export const LIGHTHOUSE = [286, 570];
export const BEACON = [44, 574];

// ------------------------------------------------------------------ places
export const BRIDGES = [
  { x: -150, z: -330, along: 'x', name: 'Fish Market Bridge', clear: 4.2 },
  { x: -150, z: -520, along: 'x', name: 'The Limbo', clear: 2.3, low: true },
  { x: -150, z: -690, along: 'x', name: 'Bell Bridge', clear: 4.6 },
  { x: 150, z: -330, along: 'x', name: 'Customs Bridge', clear: 4.2 },
  { x: 150, z: -520, along: 'x', name: 'Lantern Bridge', clear: 4.0 },
  { x: 150, z: -690, along: 'x', name: 'Mill Bridge', clear: 4.4 },
  { x: 0, z: -760, along: 'z', name: 'Top Bridge', clear: 4.0 },
];
export const BRIDGE_HALF = 22; // half the length of a bridge, bank to bank
export const BRIDGE_W = 9; // its width
export const MARINA = { x0: -700, x1: -440, z0: -180, z1: 330, piers: [-120, -50, 20, 90, 160, 230], pierX0: -700, pierX1: -540 };
export const NO_WAKE = { x0: -700, x1: -440, z0: -180, z1: 330 }; // inside the yellow buoys
export const TERMINAL = { quayX: 420, z0: -180, z1: 262, cranes: [-110, 0, 110], yard: [470, -160, 760, 220] };
export const CARGO_SHIP = { x: 401, z: -55, len: 172, beam: 27 };
export const FERRY_PIER = { x: 305, z: -180, len: 70 };
export const BARGE = { x: -250, z: 150, len: 46, beam: 14, yaw: 0.35 };
export const KICKERS = [
  [-262, 172, -Math.PI / 2 + 0.35],
  [120, 230, Math.PI],
  [610, 640, 2.6],
];
export const CHURCH = { x: 0, z: -470 };
export const CLOCK = { x: 330, z: -230 };

// pontoons: [x0, z0, x1, z1] rectangles
export const PIERS = [
  ...MARINA.piers.map((pz) => [MARINA.pierX0, pz - 1.6, MARINA.pierX1, pz + 1.6]),
  [MARINA.pierX0, -170, MARINA.pierX0 + 8, 300], // the walkway along the shore
  [FERRY_PIER.x - 4, FERRY_PIER.z, FERRY_PIER.x + 4, FERRY_PIER.z + FERRY_PIER.len],
];

// ------------------------------------------------------------------ buildings
const FACADES = [0xd9a441, 0xe8dcc0, 0xc46a3c, 0x9bb08a, 0x8fa3b5, 0xeef0ec, 0xd8c39a, 0x6f9e9a, 0xb8aea0, 0xe3c48d, 0xa8b7a0];
function block(out, R, x0, z0, x1, z1, opts = {}) {
  const { floors = [3, 6], tall = 0 } = opts;
  const W = x1 - x0, D = z1 - z0;
  if (W < 10 || D < 10) return;
  const lot = (x, z, w, d, ax) => {
    const f = floors[0] + Math.floor(R() * (floors[1] - floors[0] + 1)) + (R() < tall ? 3 : 0);
    out.push({ x, z, w: (ax === 'x' ? w : d) - 0.5, d: (ax === 'x' ? d : w) - 0.5, h: f * 3.3, color: FACADES[Math.floor(R() * FACADES.length)], roof: R() < 0.75 ? 'pitch' : 'flat', ax });
  };
  const row = (a0, a1, fixed, d, ax) => {
    let a = a0;
    while (a < a1 - 5) {
      let w = Math.min(a1 - a, 8 + R() * 8);
      if (a1 - (a + w) < 6) w = a1 - a;
      if (ax === 'x') lot(a + w / 2, fixed, w, d, 'x');
      else lot(fixed, a + w / 2, w, d, 'z');
      a += w;
    }
  };
  const d = 12 + R() * 4;
  if (W < 2 * d + 8 || D < 2 * d + 8) {
    if (W >= D) row(x0, x1, (z0 + z1) / 2, D, 'x');
    else row(z0, z1, (x0 + x1) / 2, W, 'z');
    return;
  }
  row(x0, x1, z0 + d / 2, d, 'x');
  row(x0, x1, z1 - d / 2, d, 'x');
  row(z0 + d, z1 - d, x0 + d / 2, d, 'z');
  row(z0 + d, z1 - d, x1 - d / 2, d, 'z');
}

export function riverX(z) {
  let best = RIVER[0], bd = 1e9;
  for (const p of RIVER) {
    const d = Math.abs(p[1] - z);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best[0];
}

// the hills behind the town (0 at the town, rising to the north), with the river valley
export function hillAt(x, z) {
  const k = sm(860, 1280, -z);
  const v = sm(40, 160, Math.abs(x - riverX(z)));
  return k * (38 + 22 * Math.sin(x / 170) + 14 * Math.sin(x / 61 + z / 90)) * v + 3 * N2.fbm(x / 90, z / 90, 3) * k;
}

const ZCUTS = [-196, -265, -330, -420, -520, -605, -690, -771];
const STREET = 8;
let BUILDINGS = null;
export function buildings() {
  if (BUILDINGS) return BUILDINGS;
  const R = rng(9182);
  const out = [];
  const bands = [
    [-134, -6, -748, [3, 5], 0],
    [6, 134, -748, [3, 5], 0],
    [-262, -167, -771, [3, 6], 0.1],
    [-394, -270, -771, [4, 7], 0.15],
    [-530, -402, -771, [3, 6], 0.05],
    [167, 262, -771, [3, 6], 0.1],
    [270, 410, -771, [4, 8], 0.2],
  ];
  for (const [bx0, bx1, zN, floors, tall] of bands) {
    for (let i = 0; i < ZCUTS.length - 1; i++) {
      const z1 = ZCUTS[i] - (i ? STREET / 2 : 0);
      let z0 = Math.max(ZCUTS[i + 1] + STREET / 2, zN);
      if (i === ZCUTS.length - 2) z0 = zN;
      let x0 = bx0;
      const x1 = bx1;
      const zm = (z0 + z1) / 2;
      const rb = Math.max(riverX(z0), riverX(z1), riverX(zm)) + RIVER_W / 2 + 14;
      if (x0 < rb) x0 = rb;
      if (bx0 === 270 && z1 > -270) continue; // the ferry terminal square
      // leave the church square on the island
      if (bx0 === -134 && i === 3) continue;
      if (bx0 === 6 && i === 3) continue;
      block(out, R, x0, z0, x1, z1, { floors, tall });
    }
  }
  for (const [x0, x1] of [[-500, -300], [-292, -170], [-162, 0], [8, 162], [170, 410]]) block(out, R, Math.max(x0, riverX(-812) + RIVER_W / 2 + 14), -846, x1, -782, { floors: [3, 5] });
  // the yacht club and sheds along the marina shore
  for (let i = 0; i < 6; i++) out.push({ x: -722, z: -140 + i * 80, w: 26, d: 40, h: 7 + (i % 2) * 3, color: i === 0 ? 0xeef0ec : 0xb8aea0, roof: i === 0 ? 'flat' : 'pitch', ax: 'z' });
  // terminal sheds
  out.push({ x: 640, z: -205, w: 300, d: 30, h: 14, color: 0x8fa3b5, roof: 'flat', ax: 'x' });
  // houses up the hills
  const RH = rng(733);
  for (let i = 0; i < 170; i++) {
    const x = -1100 + RH() * 2300, z = -900 - RH() * 380;
    if (Math.abs(x - riverX(z)) < 80) continue;
    out.push({ x, z, w: 9 + RH() * 6, d: 8 + RH() * 5, h: 5 + RH() * 4, color: FACADES[Math.floor(RH() * FACADES.length)], roof: 'pitch', ax: RH() < 0.5 ? 'x' : 'z', hill: true });
  }
  BUILDINGS = out;
  return out;
}
export const buildingBase = (b) => (b.hill ? QUAY + hillAt(b.x, b.z) - 1 : QUAY);

// moored boats in the marina: { x, z, yaw, len, sail }
export function berths() {
  const R = rng(5150);
  const out = [];
  const M = MARINA;
  for (const pz of M.piers) {
    for (let x = M.pierX0 + 14; x < M.pierX1 - 4; x += 10.5) {
      for (const s of [-1, 1]) {
        if (R() < 0.22) continue;
        const len = 9 + R() * 7;
        // bow out from the pontoon (boats lie north-south between the piers)
        out.push({ x, z: pz + s * (2.4 + len / 2), yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2, len, beam: len * 0.33, sail: R() < 0.45 });
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ the land
const sq = (v) => v * v;
export class Harbour {
  constructor() {
    this.size = 3200;
    this.res = 1024;
    // a 2 m grid over the town: what is solid, and how far to the nearest wall
    this.cell = 2;
    this.gn = 1600; // 3200 m
    this.org = -1600;
    const n = this.gn;
    this.kind = new Uint8Array(n * n); // 0 water, 1 quay / land, 2 breakwater, 3 pontoon
    this.quays = [WEST, MID, ISLAND];
    this.fill(WEST, 1);
    this.fill(MID, 1);
    this.fill(ISLAND, 1);
    this.breakwaters = [ribbon(BW_EAST, BW_W), ribbon(BW_WEST, BW_W)];
    for (const p of this.breakwaters) this.fill(p, 2);
    for (const [x0, z0, x1, z1] of PIERS) this.fill([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 3);
    // moored barge and the container ship are solid too
    this.fillBox(BARGE.x, BARGE.z, BARGE.len, BARGE.beam, BARGE.yaw, 1);
    this.fillBox(CARGO_SHIP.x, CARGO_SHIP.z, CARGO_SHIP.beam, CARGO_SHIP.len, 0, 1);
    for (const b of berths()) this.fillBox(b.x, b.z, b.beam, b.len, 0, 3);
    this.sdfBuild();
    this.solidBuild();
  }

  idx(x, z) {
    const i = Math.floor((x - this.org) / this.cell), j = Math.floor((z - this.org) / this.cell);
    if (i < 0 || j < 0 || i >= this.gn || j >= this.gn) return -1;
    return j * this.gn + i;
  }

  // even-odd scanline fill of a polygon into the grid
  fill(poly, k) {
    const n = this.gn, c = this.cell, o = this.org;
    let zmin = Infinity, zmax = -Infinity;
    for (const p of poly) {
      zmin = Math.min(zmin, p[1]);
      zmax = Math.max(zmax, p[1]);
    }
    const j0 = Math.max(0, Math.floor((zmin - o) / c)), j1 = Math.min(n - 1, Math.ceil((zmax - o) / c));
    const xs = [];
    for (let j = j0; j <= j1; j++) {
      const z = o + (j + 0.5) * c;
      xs.length = 0;
      for (let a = 0; a < poly.length; a++) {
        const p = poly[a], q = poly[(a + 1) % poly.length];
        if ((p[1] <= z) !== (q[1] <= z)) xs.push(p[0] + ((z - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
      }
      xs.sort((u, v) => u - v);
      for (let m = 0; m + 1 < xs.length; m += 2) {
        const i0 = Math.max(0, Math.ceil((xs[m] - o) / c - 0.5)), i1 = Math.min(n - 1, Math.floor((xs[m + 1] - o) / c - 0.5));
        for (let i = i0; i <= i1; i++) this.kind[j * n + i] = k;
      }
    }
  }

  fillBox(cx, cz, len, beam, yaw, k) {
    const c = Math.cos(yaw), s = Math.sin(yaw), hl = len / 2, hb = beam / 2;
    const P = [[-hl, -hb], [hl, -hb], [hl, hb], [-hl, hb]].map(([a, b]) => [cx + a * c - b * s, cz + a * s + b * c]);
    this.fill(P, k);
  }

  // signed distance (m) to the nearest wall: positive out on the water
  sdfBuild() {
    const n = this.gn, N = n * n, c = this.cell;
    const INF = 1e9;
    const dist = (solid) => {
      const d = new Float32Array(N);
      for (let i = 0; i < N; i++) d[i] = (this.kind[i] > 0) === solid ? 0 : INF;
      const a = c, b = c * Math.SQRT2;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i;
        let v = d[k];
        if (v === 0) continue;
        if (i > 0) v = Math.min(v, d[k - 1] + a);
        if (j > 0) {
          v = Math.min(v, d[k - n] + a);
          if (i > 0) v = Math.min(v, d[k - n - 1] + b);
          if (i < n - 1) v = Math.min(v, d[k - n + 1] + b);
        }
        d[k] = v;
      }
      for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) {
        const k = j * n + i;
        let v = d[k];
        if (v === 0) continue;
        if (i < n - 1) v = Math.min(v, d[k + 1] + a);
        if (j < n - 1) {
          v = Math.min(v, d[k + n] + a);
          if (i < n - 1) v = Math.min(v, d[k + n + 1] + b);
          if (i > 0) v = Math.min(v, d[k + n - 1] + b);
        }
        d[k] = v;
      }
      return d;
    };
    const toLand = dist(true), toWater = dist(false);
    this.sdf = new Float32Array(N);
    // (cell centres: half a cell either side of the edge)
    for (let i = 0; i < N; i++) this.sdf[i] = this.kind[i] > 0 ? -toWater[i] + c * 0.5 : toLand[i] - c * 0.5;
  }

  // bilinear signed distance, and its gradient (the way out of the wall)
  dist(x, z) {
    const c = this.cell, n = this.gn;
    const fx = (x - this.org) / c - 0.5, fz = (z - this.org) / c - 0.5;
    if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return 50;
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j;
    const d = this.sdf, k = j * n + i;
    const a = d[k] + (d[k + 1] - d[k]) * tx;
    const b = d[k + n] + (d[k + n + 1] - d[k + n]) * tx;
    return a + (b - a) * tz;
  }

  normal(x, z, out) {
    const e = 1.2;
    const gx = this.dist(x + e, z) - this.dist(x - e, z);
    const gz = this.dist(x, z + e) - this.dist(x, z - e);
    const l = Math.hypot(gx, gz) || 1;
    out.x = gx / l;
    out.z = gz / l;
    return out;
  }

  kindAt(x, z) {
    const k = this.idx(x, z);
    return k < 0 ? 0 : this.kind[k];
  }

  inCanal(x, z) {
    return z < -175 && z > -790 && (Math.abs(x + 150) < 14 || Math.abs(x - 150) < 14 || (z < -745 && Math.abs(x) < 165));
  }

  inRiver(x, z) {
    return z < -170 && Math.abs(x - riverX(z)) < RIVER_W / 2 + 6;
  }

  inMarina(x, z) {
    return x > NO_WAKE.x0 && x < NO_WAKE.x1 && z > NO_WAKE.z0 && z < NO_WAKE.z1;
  }

  // the bottom under the water (negative), by part of the harbour
  floor(x, z) {
    if (this.inCanal(x, z)) return -5.2;
    if (this.inRiver(x, z)) return -4.2 - 0.6 * N2.noise(x / 40, z / 40);
    if (this.inMarina(x, z)) return -8.8 + 0.4 * N2.noise(x / 30, z / 30);
    // inside the breakwaters a dredged basin, outside it shelves off to the deep
    const out = sm(560, 1150, z + 0.15 * Math.abs(x));
    const edge = sm(1250, 1550, Math.max(Math.abs(x), z < 0 ? -z : 0));
    return -9 - 18 * out - 10 * edge + 1.2 * N2.fbm(x / 120, z / 120, 3);
  }

  // terrain height (the grid). Under the quays it stays deep (the slabs hide it);
  // north of the town it is the hills.
  heightAt(x, z) {
    const k = this.kindAt(x, z);
    if (k === 0) return this.floor(x, z);
    if (k === 1 && z < TOWN_N + 14) {
      // (the climb from deep to the hills happens under the slab's north edge)
      const h = QUAY + hillAt(x, z);
      return z < TOWN_N + 2 ? h : -7 + (h + 7) * sm(TOWN_N + 14, TOWN_N + 2, z);
    }
    return -7;
  }

  // how deep the still water is here (negative on land): boats, wildlife and the mini map
  depthAt(x, z) {
    const k = this.kindAt(x, z);
    if (k !== 0) return -QUAY;
    return -this.floor(x, z);
  }

  // land height as the mini map shades it
  mapHeight(x, z) {
    const k = this.kindAt(x, z);
    if (k === 0) return this.floor(x, z);
    if (k === 2) return 3.6;
    if (k === 3) return 0.9;
    return QUAY + (z < TOWN_N ? hillAt(x, z) : 0);
  }

  // something solid to stand on (for a rider who comes down on a quay):
  // only well inside the edge, so the walls push riders out instead
  rockAt(x, z) {
    if (this.dist(x, z) > -2.5) return -1e9;
    const k = this.kindAt(x, z);
    if (k === 1) return z < TOWN_N ? -1e9 : QUAY;
    if (k === 2) return 3.6;
    return -1e9;
  }

  // ---------------------------------------------------------------- bridges
  // which bridge this is under (or on), and where across it
  bridgeAt(x, z) {
    for (const b of BRIDGES) {
      const u = b.along === 'x' ? x - b.x : z - b.z; // along the bridge (across the canal)
      const v = b.along === 'x' ? z - b.z : x - b.x; // along the canal
      if (Math.abs(u) < BRIDGE_HALF && Math.abs(v) < BRIDGE_W / 2) return { b, u, v };
    }
    return null;
  }

  // the underside of a bridge arch at u across the canal (12 m half span)
  archUnder(b, u) {
    const t = Math.min(1, Math.abs(u) / (CANAL_W / 2));
    const s = Math.sqrt(Math.max(0, 1 - t * t));
    return -1 + (b.clear + 1) * (b.low ? Math.pow(s, 0.55) : s);
  }

  // the walking surface on top of a bridge at u
  deckTop(b, u) {
    const top = b.clear + 1.5;
    const t = Math.min(1, Math.abs(u) / BRIDGE_HALF);
    return top + 0.6 * (1 - t) - 0.2 * t;
  }

  // the lowest thing overhead here (Infinity if open sky)
  ceilingAt(x, z) {
    const r = this.bridgeAt(x, z);
    if (!r || Math.abs(r.u) > CANAL_W / 2) return Infinity;
    return this.archUnder(r.b, r.u);
  }

  // ---------------------------------------------------------------- spray
  // the top of whatever solid is here, on a 2 m grid: quays, roofs, bridge
  // decks, the breakwaters (spray lands on them instead of going through)
  solidBuild() {
    const n = this.gn, c = this.cell;
    this.top = new Float32Array(n * n).fill(-1e9);
    for (let k = 0; k < n * n; k++) {
      const kd = this.kind[k];
      if (!kd) continue;
      const z = this.org + (Math.floor(k / n) + 0.5) * c, x = this.org + ((k % n) + 0.5) * c;
      this.top[k] = kd === 2 ? 3.6 : kd === 3 ? 0.9 : z < TOWN_N ? QUAY + hillAt(x, z) : QUAY;
    }
    const raise = (x0, z0, x1, z1, h) => {
      const i0 = Math.max(0, Math.floor((x0 - this.org) / c)), i1 = Math.min(n - 1, Math.floor((x1 - this.org) / c));
      const j0 = Math.max(0, Math.floor((z0 - this.org) / c)), j1 = Math.min(n - 1, Math.floor((z1 - this.org) / c));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.top[j * n + i] < h) this.top[j * n + i] = h;
    };
    for (const b of buildings()) {
      const w = b.ax === 'x' ? b.w : b.d, d = b.ax === 'x' ? b.d : b.w;
      const ridge = b.roof === 'pitch' ? Math.min(w, d) * 0.2 : 0.8;
      raise(b.x - w / 2, b.z - d / 2, b.x + w / 2, b.z + d / 2, buildingBase(b) + b.h + ridge);
    }
    this.bridgeCells = new Map(); // grid cell -> bridge (decks over the water)
    for (const b of BRIDGES) {
      for (let u = -BRIDGE_HALF; u <= BRIDGE_HALF; u += 1) for (let v = -BRIDGE_W / 2; v <= BRIDGE_W / 2; v += 1) {
        const x = b.along === 'x' ? b.x + u : b.x + v, z = b.along === 'x' ? b.z + v : b.z + u;
        const k = this.idx(x, z);
        if (k < 0) continue;
        if (Math.abs(u) <= CANAL_W / 2 + 1) this.bridgeCells.set(k, b);
        const t = this.deckTop(b, u) + 1.1;
        if (this.top[k] < t && Math.abs(u) > CANAL_W / 2 + 1) this.top[k] = t;
      }
    }
    // the tallest solid in each 32 m tile (so spray far above it skips the test)
    this.tile = 16;
    const tn = Math.ceil(n / this.tile);
    this.tileTop = new Float32Array(tn * tn).fill(-1e9);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const t = (Math.floor(j / this.tile)) * tn + Math.floor(i / this.tile);
      const h = this.top[j * n + i];
      if (h > this.tileTop[t]) this.tileTop[t] = h;
    }
    for (const [k] of this.bridgeCells) {
      const j = Math.floor(k / n), i = k % n;
      const t = Math.floor(j / this.tile) * tn + Math.floor(i / this.tile);
      this.tileTop[t] = Math.max(this.tileTop[t], 9);
    }
  }

  // the top of the solid at (x, z) for something at height y (a bridge deck
  // only counts from above), or -1e9
  solidAt(x, z, y = 99) {
    const k = this.idx(x, z);
    if (k < 0) return -1e9;
    const b = this.bridgeCells.get(k);
    if (b) {
      const u = b.along === 'x' ? x - b.x : z - b.z;
      const under = this.archUnder(b, u);
      if (y > under + 0.3) return this.deckTop(b, u) + (Math.abs((b.along === 'x' ? z - b.z : x - b.x)) > BRIDGE_W / 2 - 0.7 ? 1.1 : 0);
    }
    return this.top[k];
  }

  // the tallest solid within r of (x, z)
  solidMaxNear(x, z, r) {
    const n = this.gn, tn = Math.ceil(n / this.tile), ts = this.tile * this.cell;
    const i0 = Math.max(0, Math.floor((x - r - this.org) / ts)), i1 = Math.min(tn - 1, Math.floor((x + r - this.org) / ts));
    const j0 = Math.max(0, Math.floor((z - r - this.org) / ts)), j1 = Math.min(tn - 1, Math.floor((z + r - this.org) / ts));
    let m = -1e9;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) m = Math.max(m, this.tileTop[j * tn + i]);
    return m;
  }

  // ---------------------------------------------------------------- looks
  colorAt(x, z, h, slope, n, c) {
    const k = this.kindAt(x, z);
    let r, g, b;
    if (k === 0) {
      // the bottom: silt in the canals and basin, sand out to sea
      const s = sm(-12, -4, h);
      r = 0.2 + 0.18 * s;
      g = 0.18 + 0.14 * s;
      b = 0.13 + 0.07 * s;
    } else {
      // the hills: grass, darker as they climb, rock where steep
      const hk = sm(4, 60, h);
      r = 0.2 - 0.07 * hk + 0.04 * n;
      g = 0.26 - 0.05 * hk + 0.04 * n;
      b = 0.1 - 0.03 * hk;
      const rk = sm(0.55, 0.9, slope);
      r += (0.32 - r) * rk;
      g += (0.3 - g) * rk;
      b += (0.27 - b) * rk;
    }
    c.setRGB(r, g, b);
  }
}

// ------------------------------------------------------------------ routes
export const FERRY_LOOP = smooth([[330, -150], [300, 40], [210, 330], [165, 560], [230, 820], [420, 1120], [700, 1180], [760, 960], [430, 700], [250, 520], [330, 260], [370, 40], [330, -150]], 8);
export const PATROL_LOOP = smooth([[-470, -120], [-560, -150], [-660, -150], [-680, 300], [-560, 320], [-470, 260], [-470, -120]], 6);
export const HARBOUR_RACE = {
  name: 'Canal Sprint',
  clear: 2.3, // (The Limbo's on the way: anything taller can't get round)
  circle: [70, -70],
  // round the corners at the canal mouths, up Canal A, across the top under
  // Top Bridge, down Canal B (narrow gates: the canals are 24 m wide)
  gates: [[0, -150, 26], [-150, -166, 18], [-150, -300, 18], [-150, -460, 18], [-150, -620, 18], [-108, -760, 18], [40, -760, 18], [108, -760, 18], [150, -620, 18], [150, -460, 18], [150, -300, 18], [150, -166, 18]],
  medals: [110, 92, 78], // (autopilot laps with a wall hit or two: Shenanigan 99 s, Bettong 93 s, DUGITE 325 99 s)
};
