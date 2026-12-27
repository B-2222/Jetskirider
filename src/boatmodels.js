// Boats, built in code: the drivable ones (a 37 ft centre-console cat after
// a 37 ft power cat, a 50 ft luxury RIB, an offshore
// racer and a go-fast) and the traffic (speedboat, cruiser, yacht
// under sail, fishing boat, wakeboard boat, ferry, container ship, patrol).
//
// Every boat is a group with the bow along +x, the waterline at y = 0 and the
// middle of the hull at the origin. A boat's `drives` are its outboards,
// surface drives, stern legs, pods or jet units (src/boatmotors.js): each has
// a `pivot` (trim, about z), a `steer` (about y) and a `prop` (spins about
// x), so the drivable boats show them working.

import * as THREE from 'three';
import { MAKER } from './brand.js';
import { lerp, clamp } from './util.js';
import { BoatHelm } from './cockpit.js';
import { col, DEG, sm, tint, merge, box, cyl, tube, soft, profile, canvasTex } from './boatgeo.js';
import { outboard, surfaceDrive, sternLeg, pod, shaftDrive, motorBracket, exhaustTips, engineHatch, spinProp, updateRams, tiltRange, driveAngle } from './boatmotors.js';
export { merge, soft };

// ------------------------------------------------------------------ hulls
// A planing hull. o:
//   L, B (beam), F (freeboard at the transom), rise (sheer rise to the bow),
//   D (keel below the waterline), dead (deadrise degrees), bs (where the plan
//   starts to narrow), nose (taper: >1 = long sharp nose), keelUp (where the
//   forefoot starts to sweep up), flare (topside flare at the bow),
//   top/bottom colours, stripe + stripeY (a band on the topsides), cat (twin)
// Returns { geo, sheerY(u), halfW(u) (deck edge), keelY(u), L, B, x(u) }.
// Topside uvs: u along the hull (reversed on the port side so liveries read
// the right way), v from the chine (0) to the sheer (1).
export function hullGeo(o) {
  const N = 64;
  const L = o.L, B = o.B, F = o.F, D = o.D;
  const dead = (o.dead ?? 22) * DEG;
  const bs = o.bs ?? 0.5;
  const nose = o.nose ?? 1;
  const ku = o.keelUp ?? 0.55;
  const flareK = o.flare ?? 0.1;
  const plan = (u) => {
    let k = 1;
    if (u > bs) k = Math.pow(Math.max(0, 1 - Math.pow((u - bs) / (1 - bs), 2)), 0.5 * nose);
    if (u < 0.03) k *= 0.985;
    return Math.max(k, 0.004);
  };
  const sheerY = (u) => F + (o.rise ?? F * 0.4) * Math.pow(Math.max(0, (u - 0.25) / 0.75), 1.7);
  const stemY = sheerY(1) * 0.92;
  const keelY = (u) => (u < ku ? -D : -D + (stemY + D) * Math.pow((u - ku) / (1 - ku), 2.1));
  const half = (u) => (B / 2) * plan(u);
  // deck edge: the topsides flare out toward the bow
  const halfDeck = (u) => (o.cat ? B / 2 * Math.max(plan(u), u > 0.92 ? 0 : 0.0) * 1 : half(u) * (1 + flareK * sm(0.45, 0.9, u)));
  // a stripe is painted into a texture on the topsides (crisp at any size)
  const tex = o.stripe !== undefined ? stripeTex(o.top ?? 0xf4f5f3, o.stripe, o.stripeV ?? [0.4, 0.55]) : null;
  const top = tex ? col(0xffffff) : col(o.top ?? 0xf4f5f3), bot = col(o.bottom ?? 0xf0f0ee);
  // one side's section, sheer to keel: [w, y, isTopside]
  const section = (u) => {
    const w = half(u);
    const ws = halfDeck(u);
    const sy = sheerY(u);
    const ky = keelY(u);
    const cy = Math.min(ky + w * Math.tan(dead), sy - 0.12 - 0.15 * (1 - sm(0.8, 1, u)));
    return [
      [ws, sy, 1],
      [ws * 0.995 + w * 0.005, sy - (sy - cy) * 0.35, 1],
      [w * 1.0, cy + 0.035, 1], // chine (topsides end)
      [w * 0.985, cy, 0], // chine flat
      [w * 0.7, ky + (cy - ky) * 0.66, 0], // outer strake
      [w * 0.68, ky + (cy - ky) * 0.66 - 0.025, 0],
      [w * 0.4, ky + (cy - ky) * 0.38, 0], // inner strake
      [w * 0.385, ky + (cy - ky) * 0.38 - 0.02, 0],
      [0, ky, 0], // keel
    ];
  };
  const K = 9;
  const pos = [], colr = [], uvs = [], idx = [];
  const offs = o.cat ? [-(B / 2 - B * 0.2), B / 2 - B * 0.2] : [0];
  const wScale = o.cat ? 0.4 : 1;
  for (const zo of offs) {
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const sec = section(u);
        for (let k = 0; k < K; k++) {
          const [w, y, topside] = sec[k];
          const x = (u - 0.5) * L;
          const z = zo + side * w * wScale;
          pos.push(x, y, z);
          const c = topside ? top : bot;
          colr.push(c.r, c.g, c.b);
          const v = topside ? (y - sec[2][1]) / Math.max(0.05, sec[0][1] - sec[2][1]) : 0;
          // (sides: a picture for each, port in the bottom half)
          uvs.push(side > 0 ? u : 1 - u, !topside ? 0 : !o.sides ? v : side > 0 ? 0.52 + 0.47 * v : 0.03 + 0.46 * v);
        }
      }
      for (let i = 0; i < N; i++) for (let k = 0; k < K - 1; k++) {
        if (k === 2 || k === 4 || k === 6) continue; // crisp chine and strakes
        if (k === 1 && o.sides) continue; // (in finer rows, below)
        const a = base + i * K + k, b = a + K, c2 = a + 1, d = b + 1;
        if (side > 0) idx.push(a, b, c2, c2, b, d);
        else idx.push(a, c2, b, c2, d, b);
      }
      // pressed sides: the tall row in four, or the lines in the picture ripple
      // where the hull tapers to the bow
      if (o.sides) {
        const R = 4, m = pos.length / 3;
        for (let i = 0; i <= N; i++) for (let r = 1; r < R; r++) {
          const a = base + i * K + 1, b = a + 1, f = r / R;
          for (const [arr, n] of [[pos, 3], [colr, 3], [uvs, 2]]) for (let q = 0; q < n; q++) arr.push(arr[a * n + q] * (1 - f) + arr[b * n + q] * f);
        }
        const at = (i, r) => (r === 0 ? base + i * K + 1 : r === R ? base + i * K + 2 : m + i * (R - 1) + r - 1);
        for (let i = 0; i < N; i++) for (let r = 0; r < R; r++) {
          const a = at(i, r), b = at(i + 1, r), c2 = at(i, r + 1), d = at(i + 1, r + 1);
          if (side > 0) idx.push(a, b, c2, c2, b, d);
          else idx.push(a, c2, b, c2, d, b);
        }
      }
      // the strake steps and the chine flat as their own crisp strips
      for (const k of [2, 4, 6]) for (let i = 0; i < N; i++) {
        const s0 = pos.length / 3;
        for (const [ii, kk] of [[i, k], [i + 1, k], [i, k + 1], [i + 1, k + 1]]) {
          const j = base + ii * K + kk;
          pos.push(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]);
          colr.push(colr[j * 3], colr[j * 3 + 1], colr[j * 3 + 2]);
          uvs.push(0, 0);
        }
        if (side > 0) idx.push(s0, s0 + 1, s0 + 2, s0 + 2, s0 + 1, s0 + 3);
        else idx.push(s0, s0 + 2, s0 + 1, s0 + 2, s0 + 3, s0 + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const parts = [g];
  // transom: slightly raked, with the bottom's V shape
  {
    const sec = section(0);
    const pts = [...sec.map(([w, y]) => [w * wScale, y]), ...sec.slice().reverse().map(([w, y]) => [-w * wScale, y])];
    // (cut down in the middle for a small motor: notch: [half its width, how deep])
    if (o.notch) {
      const [nw, nh] = o.notch, sy = sec[0][1];
      pts.push([-nw, sy], [-nw + 0.03, sy - nh], [nw - 0.03, sy - nh], [nw, sy]);
    }
    for (const zo of offs) {
      const shp = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z + zo, y)));
      const tg = new THREE.ShapeGeometry(shp).rotateY(-Math.PI / 2).translate(-L / 2, 0, 0);
      if (o.sides) tg.getAttribute('uv').array.fill(0); // (plain sheet: none of the topsides' picture)
      parts.push(tint(tg, o.transom ?? o.top ?? 0xf4f5f3));
    }
    if (o.cat) parts.push(box(0.06, F * 0.5, B - 2 * B * 0.2 * 1.0, -L / 2 + 0.03, F * 0.72, 0, o.transom ?? o.top ?? 0xf4f5f3));
  }
  if (o.cat) parts.push(box(L * 0.9, 0.08, B * 0.62, -L * 0.04, F * 0.42, 0, bot)); // tunnel roof
  // rub rail along the sheer
  if (o.rail !== false) {
    const rc = col(o.rail ?? 0x2b2f33);
    const rp = [], rcol = [];
    for (const s of [1, -1]) for (let i = 0; i < N; i++) {
      const u0 = i / N, u1 = (i + 1) / N;
      const w0 = (o.cat ? B / 2 : halfDeck(u0)) * 1.006 + 0.03, w1 = (o.cat ? B / 2 : halfDeck(u1)) * 1.006 + 0.03;
      const a = [(u0 - 0.5) * L, sheerY(u0) - 0.02, s * w0], b = [(u1 - 0.5) * L, sheerY(u1) - 0.02, s * w1];
      const a2 = [a[0], a[1] - 0.1, a[2] * 0.995], b2 = [b[0], b[1] - 0.1, b[2] * 0.995];
      for (const p of s > 0 ? [a, a2, b, b, a2, b2] : [a, b, a2, a2, b, b2]) {
        rp.push(...p);
        rcol.push(rc.r, rc.g, rc.b);
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rg.setAttribute('color', new THREE.Float32BufferAttribute(rcol, 3));
    rg.computeVertexNormals();
    parts.push(rg);
  }
  const hd = o.cat ? (u) => (B / 2) * (u > 0.8 ? Math.max(0.02, plan(u) * 1.0 + 0) : 1) : halfDeck;
  // half the hull's width inside, at u along it and height y (a flared bow is
  // a good deal narrower lower down)
  const at = o.cat ? null : (u, y) => {
    const s = section(u);
    if (y >= s[0][1]) return s[0][0];
    for (let k = 0; k < s.length - 1; k++) if (y <= s[k][1] && y >= s[k + 1][1]) return lerp(s[k + 1][0], s[k][0], (y - s[k + 1][1]) / Math.max(1e-4, s[k][1] - s[k + 1][1]));
    return 0;
  };
  return { geo: merge(parts), tex, sheerY, halfW: hd, at, keelY, L, B, x: (u) => (u - 0.5) * L, u: (x) => x / L + 0.5 };
}

// topsides texture: the hull colour with a stripe between v0 and v1 (v = 0 at
// the chine, 1 at the sheer); the bottom rows stay white so the vertex colours
// of the bottom show through
const STRIPES = new Map();
function stripeTex(topC, stripeC, [v0, v1]) {
  const key = topC + '|' + stripeC + '|' + v0 + '|' + v1;
  if (STRIPES.has(key)) return STRIPES.get(key);
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#' + col(topC).getHexString();
  g.fillRect(0, 0, 4, 256);
  g.fillStyle = '#' + col(stripeC).getHexString();
  g.fillRect(0, 256 * (1 - v1), 4, 256 * (v1 - v0));
  g.fillStyle = '#ffffff';
  g.fillRect(0, 250, 4, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  STRIPES.set(key, t);
  return t;
}
// the hull's material: the shared gloss, or its own with the stripe texture
function hullMat(h, base = MAT.hull) {
  if (!h.tex) return base;
  const m = base.clone();
  m.map = h.tex;
  return m;
}

// A deck over the hull from u0 to u1: crowned across the beam, following
// the hull's outline. inset shrinks it from the edge (for gunwale caps).
export function deckGeo(h, u0, u1, crown, c, o = {}) {
  const N = 40, M = 10;
  const pos = [], colr = [], idx = [];
  const cc = col(c);
  const inset = o.inset ?? 0, drop = o.drop ?? 0;
  for (let i = 0; i <= N; i++) {
    const u = u0 + ((u1 - u0) * i) / N;
    const w = Math.max(0.01, h.halfW(u) - inset);
    const y0 = h.sheerY(u) - drop;
    for (let j = 0; j <= M; j++) {
      const s = (j / M) * 2 - 1;
      pos.push(h.x(u), y0 + crown * (1 - s * s) * Math.min(1, w / (h.B * 0.3)), s * w);
      colr.push(cc.r, cc.g, cc.b);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + M + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// An open cockpit from u0 to u1: a sole sunk `depth` below the sheer, inner
// gunwale walls and padded or capped gunwale tops (width gw).
export function cockpitGeo(h, u0, u1, depth, gw, c, cap, sole) {
  const parts = [];
  const N = 24;
  const C = col(c), CAP = col(cap ?? c), SOLE = col(sole ?? c);
  const wall = [], wc = [], capP = [], cc = [];
  // the foot of the walls and the sole's edges stay inside a flared bow
  const foot = (u, w) => (h.at ? Math.min(w, Math.max(0.02, h.at(u, h.sheerY(u) - depth) - 0.015)) : w);
  for (let i = 0; i < N; i++) {
    const ua = u0 + ((u1 - u0) * i) / N, ub = u0 + ((u1 - u0) * (i + 1)) / N;
    const xa = h.x(ua), xb = h.x(ub);
    const wa = h.halfW(ua) - gw, wb = h.halfW(ub) - gw;
    const ya = h.sheerY(ua), yb = h.sheerY(ub);
    const fa = foot(ua, wa), fb = foot(ub, wb);
    for (const s of [1, -1]) {
      // the inner wall
      const q = [[xa, ya, s * wa], [xa, ya - depth, s * fa], [xb, yb, s * wb], [xb, yb, s * wb], [xa, ya - depth, s * fa], [xb, yb - depth, s * fb]];
      for (const p of s > 0 ? q : [q[0], q[2], q[1], q[3], q[5], q[4]]) {
        wall.push(...p);
        wc.push(C.r, C.g, C.b);
      }
      // the gunwale cap
      const ea = h.halfW(ua) * 1.005, eb = h.halfW(ub) * 1.005;
      const r = [[xa, ya + 0.01, s * wa], [xb, yb + 0.01, s * wb], [xa, ya + 0.01, s * ea], [xa, ya + 0.01, s * ea], [xb, yb + 0.01, s * wb], [xb, yb + 0.01, s * eb]];
      for (const p of s > 0 ? r : [r[0], r[2], r[1], r[3], r[5], r[4]]) {
        capP.push(...p);
        cc.push(CAP.r, CAP.g, CAP.b);
      }
    }
  }
  for (const [p, c2] of [[wall, wc], [capP, cc]]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c2, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
  // the sole
  const sp = [], sc = [];
  for (let i = 0; i < N; i++) {
    const ua = u0 + ((u1 - u0) * i) / N, ub = u0 + ((u1 - u0) * (i + 1)) / N;
    const xa = h.x(ua), xb = h.x(ub);
    const wa = foot(ua, h.halfW(ua) - gw), wb = foot(ub, h.halfW(ub) - gw);
    const ya = h.sheerY(ua) - depth, yb = h.sheerY(ub) - depth;
    for (const p of [[xa, ya, -wa], [xa, ya, wa], [xb, yb, -wb], [xb, yb, -wb], [xa, ya, wa], [xb, yb, wb]]) {
      sp.push(...p);
      sc.push(SOLE.r, SOLE.g, SOLE.b);
    }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  sg.computeVertexNormals();
  parts.push(sg);
  return merge(parts);
}

// a curved windscreen standing on the deck at u, wrapping round to the sides
export function windscreen(h, u, height, rake, wrapU, frameC) {
  const N = 18;
  const pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * 2 - 1; // -1 port .. 1 starboard
    // round the front at u, sweep back along the sides by wrapU
    const uu = u - wrapU * t * t;
    const w = h.halfW(uu) * 0.94 * t;
    const x = h.x(uu), y = h.sheerY(uu) + 0.02;
    pos.push(x, y, w, x - rake * height, y + height, w * 0.96);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const frame = [];
  for (let i = 0; i < N; i++) {
    const a = [pos[i * 6 + 3], pos[i * 6 + 4], pos[i * 6 + 5]], b = [pos[(i + 1) * 6 + 3], pos[(i + 1) * 6 + 4], pos[(i + 1) * 6 + 5]];
    frame.push(tube(a, b, 0.022, frameC ?? 0xdfe3e6, 6));
  }
  return { glass: g, frame: merge(frame) };
}

// ------------------------------------------------------------------ materials
export const MAT = {
  hull: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.0, clearcoat: 0.9, clearcoatRoughness: 0.1, side: THREE.DoubleSide }),
  solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }),
  soft: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
  engine: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.95 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x2a3a44, roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }),
  window: new THREE.MeshStandardMaterial({ color: 0x14222c, roughness: 0.1, metalness: 0.5, emissive: 0x000000 }),
  lightR: new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
  lightG: new THREE.MeshBasicMaterial({ color: 0x2aff6a }),
  lightW: new THREE.MeshBasicMaterial({ color: 0xffffff }),
};
// lit windows and navigation lights at night
export function setBoatNight(k) {
  MAT.window.emissive.setRGB(1.0 * k, 0.78 * k, 0.45 * k);
  for (const m of [MAT.lightR, MAT.lightG, MAT.lightW]) m.visible = k > 0.15;
}

function mesh(geo, mat = MAT.solid, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}
// navigation lights: red to port (-z), green to starboard (+z), white aft
function navLights(group, h, y, mastY) {
  const g = new THREE.SphereGeometry(0.07, 8, 6);
  const u = 0.86;
  const r = new THREE.Mesh(g, MAT.lightR);
  r.position.set(h.x(u), h.sheerY(u) + 0.08, -h.halfW(u) * 0.9);
  const gr = new THREE.Mesh(g, MAT.lightG);
  gr.position.set(h.x(u), h.sheerY(u) + 0.08, h.halfW(u) * 0.9);
  const w = new THREE.Mesh(g, MAT.lightW);
  w.position.set(h.x(0.3), mastY, 0);
  group.add(r, gr, w);
}
// a seat: base, cushion and a backrest
function seat(x, y, z, w, d, c, cushion, back = 0.45) {
  return [soft(d, 0.42, w, x, y + 0.21, z, c, 0.06), soft(d * 0.96, 0.13, w * 0.96, x, y + 0.48, z, cushion, 0.06), soft(0.14, back, w * 0.92, x - d * 0.42, y + 0.5 + back / 2, z, cushion, 0.06)];
}

// ------------------------------------------------------------------ the drivable boats
// Each returns { group, drives, L, B, hull, helm: {x, y, z}, stand }

// The 37 ft cat: a stepped-hull power cat, grey topsides, a white
// deck, a T-top with outriggers and a rocket launcher of rods, three V8s.
export function buildCat37(o = {}) {
  const hullC = o.hull ?? 0x646d74, deckC = 0xf3f3f0, cowl = o.cowl ?? 0x9ea5aa;
  const L = 11.3, B = 3.45;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 1.3, rise: 0.55, D: 0.62, dead: 22, bs: 0.46, nose: 1.15, keelUp: 0.5, flare: 0.06, top: hullC, bottom: 0xf3f3f1, cat: true, rail: 0x22262a });
  group.add(mesh(h.geo, hullMat(h)));
  // decks: a crowned foredeck, the cockpit, a low aft deck over the motor well
  const parts = [];
  parts.push(deckGeo(h, 0.7, 1.0, 0.08, deckC));
  parts.push(cockpitGeo(h, 0.08, 0.7, 0.62, 0.2, deckC, deckC, 0xe6e4dd));
  parts.push(deckGeo(h, 0.0, 0.08, 0.02, deckC));
  // forward seating in the bow, with cushions
  const ub = h.x(0.62), yb = h.sheerY(0.62) - 0.62;
  parts.push(soft(1.3, 0.42, 1.9, ub, yb + 0.21, 0, deckC, 0.08), soft(1.25, 0.12, 1.85, ub, yb + 0.48, 0, 0x2b3a46, 0.05));
  // the console: raked front, rounded top, a dash and a grab rail
  const cx = h.x(0.5), cy = h.sheerY(0.5) - 0.62;
  parts.push(profile([[cx - 0.75, cy], [cx + 0.75, cy], [cx + 0.55, cy + 1.05], [cx + 0.2, cy + 1.32], [cx - 0.75, cy + 1.32]], 1.4, 0, deckC, 0.08));
  parts.push(soft(0.55, 0.05, 1.2, cx + 0.2, cy + 1.36, 0, 0x14161a, 0.02));
  // leaning post with a cushioned seat
  const lx = h.x(0.33); // leaning post (the driver stands between it and the console)
  parts.push(profile([[lx - 0.45, cy], [lx + 0.45, cy], [lx + 0.4, cy + 0.95], [lx - 0.45, cy + 0.95]], 1.5, 0, deckC, 0.07), soft(0.6, 0.16, 1.45, lx, cy + 1.03, 0, 0x2b3a46, 0.06), soft(0.14, 0.45, 1.4, lx - 0.32, cy + 1.3, 0, 0x2b3a46, 0.06));
  // the transom: a bench and the motor well wall
  parts.push(soft(0.55, 0.45, 2.4, h.x(0.12), cy + 0.22, 0, deckC, 0.06), soft(0.5, 0.12, 2.35, h.x(0.12), cy + 0.5, 0, 0x2b3a46, 0.05));
  group.add(mesh(merge(parts), MAT.hull));
  // windscreen on the console
  const ws = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 1.36).rotateZ(-0.55).translate(cx + 0.38, cy + 1.55, 0), MAT.glass);
  group.add(ws);
  // T-top: four legs, the top with its canvas edge, radar, antennas, rods, outriggers
  const tt = [];
  const tx = cx - 0.2, ty = cy + 2.6;
  for (const sx of [-0.55, 0.7]) for (const sz of [-0.66, 0.66]) tt.push(tube([tx + sx, cy + 1.0, sz], [tx + sx * 0.9, ty, sz * 0.93], 0.045, 0xe8ebee));
  tt.push(tube([tx - 0.52, ty - 0.18, -0.63], [tx - 0.52, ty - 0.18, 0.63], 0.035, 0xe8ebee)); // (up under the top, clear of your head)
  const top = [soft(2.7, 0.12, 2.0, tx + 0.1, ty + 0.05, 0, deckC, 0.05), soft(2.72, 0.16, 2.02, tx + 0.1, ty - 0.08, 0, 0x2b3a46, 0.02)];
  top.push(cyl(0.34, 0.38, 0.24, tx + 0.15, ty + 0.25, 0, 0xf6f6f4, 18), cyl(0.12, 0.14, 0.14, tx - 0.6, ty + 0.17, 0, 0x2b2f33, 10));
  group.add(mesh(merge(top), MAT.hull));
  tt.push(tube([tx - 0.9, ty + 0.1, 0.55], [tx - 0.95, ty + 2.4, 0.6], 0.016, 0xf6f6f4, 6), tube([tx - 0.9, ty + 0.1, -0.55], [tx - 0.95, ty + 1.8, -0.6], 0.016, 0xf6f6f4, 6));
  for (let i = 0; i < 5; i++) {
    const zz = -0.6 + i * 0.3;
    tt.push(tube([tx - 1.15, ty + 0.05, zz], [tx - 3.3, ty + 2.3, zz * 2.3], 0.017, 0x1b1f24, 5));
    tt.push(cyl(0.035, 0.035, 0.12, tx - 1.25, ty + 0.15, zz, 0xd9a441, 8)); // the reels
  }
  tt.push(tube([tx + 0.5, ty + 0.1, 0.95], [tx - 1.6, ty + 4.6, 1.55], 0.025, 0xc9ccd0, 5), tube([tx + 0.5, ty + 0.1, -0.95], [tx - 1.6, ty + 4.6, -1.55], 0.025, 0xc9ccd0, 5));
  // bow rail
  const rail = [];
  for (let i = 0; i < 10; i++) {
    const u0 = 0.66 + i * 0.033, u1 = u0 + 0.033;
    for (const s of [1, -1]) rail.push(tube([h.x(u0), h.sheerY(u0) + 0.45, s * h.halfW(u0) * 0.9], [h.x(u1), h.sheerY(u1) + 0.45, s * h.halfW(u1) * 0.9], 0.02, 0xd0d4d8, 6));
    if (i % 3 === 0) for (const s of [1, -1]) rail.push(tube([h.x(u0), h.sheerY(u0), s * h.halfW(u0) * 0.9], [h.x(u0), h.sheerY(u0) + 0.45, s * h.halfW(u0) * 0.9], 0.018, 0xd0d4d8, 6));
  }
  group.add(mesh(merge([...tt, ...rail]), MAT.metal));
  // three outboards on a bracket built off the transom, their cavitation
  // plates level with the keels (the port one turns the other way)
  const drives = [];
  {
    const sz = 1.0, shaft = 0.78, bd = 0.45;
    const my = -0.62 - 0.04 + shaft * sz;
    // (under it: each hull's V, and a pod down into the tunnel for the middle motor)
    const t22 = Math.tan(22 * DEG);
    const under = (z) => Math.min(-0.62 + 0.04 + Math.abs(Math.abs(z) - 1.035) * t22, Math.abs(z) < 0.34 ? -0.62 + 0.08 + Math.max(0, Math.abs(z) - 0.2) * 0.8 : 9);
    group.add(mesh(merge(motorBracket(-L / 2, bd, my + 0.1, 1.25, under, hullC, 0xf3f3f1, 0xdedcd4)), MAT.hull));
    for (const zz of [-0.78, 0, 0.78]) {
      const ob = outboard({ cowl, lower: 0x2b2f33, size: sz, shaft, hp: '425', type: 'V8', accent: '#2a2e33', ink: '#15181b', pin: '#f3f3f0', hand: zz < 0 ? -1 : 1 });
      ob.group.position.set(-L / 2 - bd - 0.09 * sz, my, zz);
      group.add(ob.group);
      drives.push(ob);
    }
  }
  navLights(group, h, 0, ty + 0.7);
  return { group, drives, L, B, hull: h, helm: { x: lx + 0.62, y: cy, z: 0 }, wheel: { x: cx - 0.86, y: cy + 1.12 }, stand: true, deckY: cy };
}

// The 50 ft RIB: a deep-V RIB with charcoal tubes, teak decks,
// cream sunpads, a white hardtop on swept pillars and twin white V8s.
export function buildRib50(o = {}) {
  const tubeC = o.tube ?? 0x2a2e33, topC = 0xf6f6f4, cowl = o.cowl ?? 0xf3f3f1, teak = 0xb68558, cream = 0xece6d8;
  const L = 15.2, B = 4.25;
  const group = new THREE.Group();
  const h = hullGeo({ L: L * 0.97, B: B * 0.78, F: 0.9, rise: 0.55, D: 0.78, dead: 23, bs: 0.42, nose: 1.1, keelUp: 0.52, top: 0xf6f6f4, bottom: 0xf6f6f4, rail: false });
  group.add(mesh(h.geo, hullMat(h)));
  // the tubes: they sweep round the hull and lift at the bow
  const tubes = [];
  for (const s of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const u = 0.02 + (i / 40) * 0.97;
      const w = h.halfW(u) + 0.12;
      pts.push(new THREE.Vector3(h.x(u), h.sheerY(u) - 0.12 + 0.28 * sm(0.75, 1, u), s * w));
    }
    tubes.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.38, 16, false), tubeC));
    // tube end cones at the stern
    tubes.push(tint(new THREE.SphereGeometry(0.38, 14, 10).scale(1.4, 1, 1).translate(h.x(0.02) - 0.15, h.sheerY(0.02) - 0.12, s * (h.halfW(0.02) + 0.12)), tubeC));
    // the rub strake and a handline
    const strake = pts.map((p) => new THREE.Vector3(p.x, p.y - 0.12, p.z * 1.09));
    tubes.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strake), 60, 0.06, 6, false), 0x5a5f66));
  }
  tubes.push(tint(new THREE.SphereGeometry(0.4, 14, 12).translate(h.x(0.995), h.sheerY(0.995) + 0.16, 0), tubeC));
  group.add(mesh(merge(tubes), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, clearcoat: 0.3 })));
  // teak deck, a sunpad forward, the helm console, a bench, the aft sunpad
  const parts = [deckGeo(h, 0.0, 1.0, 0.04, teak)];
  const yd = h.sheerY(0.5) + 0.05;
  parts.push(soft(2.8, 0.36, 2.3, h.x(0.76), yd + 0.18, 0, topC, 0.1), soft(2.7, 0.16, 2.2, h.x(0.76), yd + 0.42, 0, cream, 0.08));
  parts.push(soft(0.5, 0.2, 1.1, h.x(0.76) - 1.2, yd + 0.6, 0.5, 0x6b4a2e, 0.08), soft(0.5, 0.2, 1.1, h.x(0.76) - 1.2, yd + 0.6, -0.5, 0x6b4a2e, 0.08));
  const cx = h.x(0.55);
  parts.push(profile([[cx - 0.9, yd], [cx + 0.9, yd], [cx + 0.75, yd + 0.85], [cx + 0.3, yd + 1.1], [cx - 0.9, yd + 1.1]], 1.9, 0, topC, 0.12));
  parts.push(soft(0.6, 0.05, 1.5, cx + 0.3, yd + 1.14, 0, 0x14161a, 0.02));
  parts.push(...seat(h.x(0.45) - 0.1, yd, 0.55, 1.0, 0.68, topC, cream, 0.55), ...seat(h.x(0.45) - 0.1, yd, -0.55, 1.0, 0.68, topC, cream, 0.55));
  parts.push(soft(1.6, 0.85, 2.2, h.x(0.34), yd + 0.42, 0, topC, 0.12), soft(1.0, 0.08, 1.6, h.x(0.34), yd + 0.88, 0, teak, 0.03)); // wet bar
  parts.push(soft(2.6, 0.4, 2.5, h.x(0.15), yd + 0.2, 0, topC, 0.1), soft(2.5, 0.16, 2.4, h.x(0.15), yd + 0.46, 0, cream, 0.08));
  group.add(mesh(merge(parts), MAT.hull));
  // the hardtop: swept pillars and a long top with a dark glass panel
  const ht = [];
  for (const s of [1, -1]) ht.push(profile([[cx + 0.75, yd + 0.85], [cx + 0.95, yd + 0.85], [cx - 0.6, yd + 2.3], [cx - 0.85, yd + 2.3]], 0.12, s * 1.05, topC, 0.03));
  ht.push(soft(3.6, 0.14, 2.5, cx - 0.9, yd + 2.36, 0, topC, 0.07));
  group.add(mesh(merge(ht), MAT.hull));
  group.add(mesh(soft(2.0, 0.02, 1.6, cx - 0.9, yd + 2.44, 0, 0x14222c, 0.01), MAT.window));
  const w = windscreen(h, 0.62, 0.42, 0.6, 0.05, 0xdfe3e6);
  group.add(new THREE.Mesh(w.glass.translate(0, yd + 0.85 - h.sheerY(0.62), 0), MAT.glass));
  // twin V12 outboards on the transom, counter-rotating
  const drives = [];
  for (const zz of [-0.58, 0.58]) {
    const sz = 1.05, shaft = 0.78;
    const av = -0.78 - 0.04 + 0.15 * Math.abs(zz) * Math.tan(23 * DEG);
    const ob = outboard({ cowl, lower: 0xd8dade, size: sz, shaft, hp: '600', type: 'V12', accent: '#2a2e33', ink: '#2a2e33', pin: '#9aa1a8', hand: zz < 0 ? -1 : 1, blades: 4 });
    ob.group.position.set(-L * 0.485 - 0.09 * sz, av + shaft * sz, zz);
    group.add(ob.group);
    drives.push(ob);
  }
  navLights(group, h, 0, yd + 2.6);
  return { group, drives, L, B, hull: h, helm: { x: h.x(0.45) - 0.05, y: yd + 0.5, z: 0.55 }, sit: { seat: 0.05, floor: -0.54, foot: 0.46, x: -0.08 }, stand: false, deckY: yd };
}

// An offshore racer: a long stepped V in race orange running into yellow,
// flames down the topsides, a white running bottom, an open two-seat
// cockpit and twin surface drives.
export function buildRacer(o = {}) {
  const L = 12.4, B = 2.55;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 0.95, rise: 0.3, D: 0.5, dead: 24, bs: 0.33, nose: 1.6, keelUp: 0.46, flare: 0.04, top: 0xffffff, bottom: 0xf4f4f2, rail: 0x14161a });
  const c0 = o.c0 ?? '#ff3d0f', c1 = o.c1 ?? '#ffcc1a';
  const tex = canvasTex(2048, 256, (g, w, hh) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, c0);
    gr.addColorStop(0.55, '#ff8a12');
    gr.addColorStop(1, c1);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, hh);
    // flames licking forward
    for (let k = 0; k < 2; k++) {
      g.fillStyle = k ? 'rgba(255,245,170,.5)' : 'rgba(255,210,60,.55)';
      for (let i = 0; i < 12; i++) {
        const x = w * 0.42 + i * 90 + k * 30, y = hh * (0.45 + 0.18 * Math.sin(i * 1.9 + k));
        g.beginPath();
        g.moveTo(x - 160, y + 40);
        g.bezierCurveTo(x - 40, y + 20, x + 40, y - 30, x + 170, y - 14);
        g.bezierCurveTo(x + 40, y + 6, x - 20, y + 40, x - 160, y + 66);
        g.fill();
      }
    }
    // a black sheer stripe and the sponsor-style panels
    g.fillStyle = '#14161a';
    g.fillRect(0, 0, w, hh * 0.09);
    g.fillStyle = 'rgba(20,22,26,.85)';
    g.font = 'italic 900 54px Arial Black, sans-serif';
    g.fillText('JETSKI RIDER', w * 0.06, hh * 0.42);
    g.font = 'italic 700 30px Arial, sans-serif';
    g.fillText('Factory Racing Team', w * 0.065, hh * 0.62);
    // a white running bottom below the chine
    g.fillStyle = '#f4f4f2';
    g.fillRect(0, hh * 0.95, w, hh * 0.05);
    // the race number in a white oval
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(w * 0.56, hh * 0.56, 150, 78, 0, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = '#111';
    g.stroke();
    g.fillStyle = '#111';
    g.font = '900 96px Arial Black, sans-serif';
    g.textAlign = 'center';
    g.fillText(o.number ?? 'R1-07', w * 0.56, hh * 0.56 + 34);
  });
  const hullMat = new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide });
  group.add(mesh(h.geo, hullMat));
  // the deck: a long crowned foredeck in yellow, a black cockpit opening, an orange aft deck
  const parts = [];
  parts.push(deckGeo(h, 0.42, 1.0, 0.32, 0xffc21a));
  parts.push(deckGeo(h, 0.0, 0.22, 0.18, 0xff5a12));
  parts.push(cockpitGeo(h, 0.22, 0.42, 0.55, 0.14, 0x14161a, 0xffa012, 0x1b1d22));
  // two race seats with headrests and padded bolsters
  for (const zz of [-0.45, 0.45]) {
    const sx = h.x(0.31), sy = h.sheerY(0.31) - 0.55;
    parts.push(soft(0.7, 0.4, 0.62, sx, sy + 0.2, zz, 0xffd21f, 0.12), soft(0.2, 0.85, 0.6, sx - 0.32, sy + 0.62, zz, 0xffd21f, 0.1), soft(0.9, 0.42, 0.55, sx - 0.9, sy + 0.62, zz, 0xff7a12, 0.18));
  }
  // the engine bay: twin raised hatches split by a black seam, each with an
  // air scoop and a slatted vent, and a race wing across the transom
  {
    const xa = h.x(0.035), xb = h.x(0.195), xc = (xa + xb) / 2, len = xb - xa;
    const ys = h.sheerY(0.11);
    for (const zz of [-0.55, 0.55]) {
      parts.push(soft(len, 0.14, 0.86, xc, ys + 0.15, zz, 0xff6a14, 0.06));
      parts.push(soft(0.55, 0.16, 0.42, xc + len * 0.28, ys + 0.27, zz, 0x14161a, 0.06), soft(0.06, 0.1, 0.36, xc + len * 0.28 + 0.27, ys + 0.27, zz, 0x050607, 0.02));
      for (let k = 0; k < 4; k++) parts.push(soft(0.06, 0.03, 0.6, xc - len * 0.18 - k * 0.14, ys + 0.235, zz, 0x14161a, 0.012));
    }
    parts.push(soft(len, 0.05, 0.08, xc, ys + 0.2, 0, 0x14161a, 0.02));
    const xw = h.x(0.02), yw = h.sheerY(0.02);
    for (const zz of [-0.7, 0.7]) parts.push(profile([[xw - 0.18, yw + 0.1], [xw + 0.12, yw + 0.1], [xw - 0.02, yw + 0.66], [xw - 0.2, yw + 0.66]], 0.07, zz, 0x14161a, 0.02));
    parts.push(soft(0.56, 0.07, 2.1, xw - 0.12, yw + 0.7, 0, 0x14161a, 0.03));
    for (const zz of [-1.06, 1.06]) parts.push(soft(0.66, 0.28, 0.04, xw - 0.12, yw + 0.66, zz, 0xffc21a, 0.015));
  }
  group.add(mesh(merge(parts), MAT.hull));
  // a low smoked screen over the cockpit
  const ws = windscreen(h, 0.43, 0.32, 1.3, 0.04, 0x14161a);
  group.add(new THREE.Mesh(ws.glass, MAT.glass), mesh(ws.frame, MAT.metal));
  const drives = [];
  for (const zz of [-0.42, 0.42]) {
    const by = -0.5 + Math.abs(zz) * Math.tan(24 * DEG) + 0.08;
    const sd = surfaceDrive({ color: 0x1b1f24, drop: Math.max(0, by + 0.44), blades: 5, hand: zz < 0 ? -1 : 1 });
    sd.group.position.set(-L / 2, by, zz);
    group.add(sd.group);
    drives.push(sd);
  }
  // the dry exhausts out through the transom, one over each drive
  group.add(mesh(merge(exhaustTips(-L / 2, [[0.24, -0.42], [0.24, 0.42]], 0.1, 0x1d1f22)), MAT.metal));
  navLights(group, h, 0, h.sheerY(0.3) + 1.0);
  return { group, drives, L, B, hull: h, helm: { x: h.x(0.31), y: h.sheerY(0.31) - 0.55, z: 0.45 }, stand: false, deckY: h.sheerY(0.31) - 0.55, seated: true };
}

// A go-fast: a very long sharp nose, champagne deck over bronze
// topsides with a gold pinstripe, a wraparound screen, a vented engine hatch.
export function buildCigarette(o = {}) {
  const L = 14.2, B = 2.75;
  const group = new THREE.Group();
  const deckC = o.top ?? 0xd6bf8c, hullC = o.hull ?? 0x5a3214;
  const h = hullGeo({ L, B, F: 0.95, rise: 0.22, D: 0.52, dead: 24, bs: 0.26, nose: 1.85, keelUp: 0.42, flare: 0.03, top: hullC, bottom: 0xece8de, stripe: 0xe8c068, stripeV: [0.7, 0.76], rail: 0xe8c068 });
  const metallic = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.0, clearcoat: 0.45, clearcoatRoughness: 0.15, envMapIntensity: 0.4, side: THREE.DoubleSide });
  group.add(mesh(h.geo, hullMat(h, metallic)));
  const parts = [];
  parts.push(deckGeo(h, 0.47, 1.0, 0.24, deckC));
  parts.push(deckGeo(h, 0.0, 0.24, 0.16, deckC));
  parts.push(cockpitGeo(h, 0.24, 0.47, 0.5, 0.16, 0xf1ece0, deckC, 0x2a2018));
  // the engine hatch: a raised lid over both engines with a seam round it,
  // slatted vents either side and flush pulls
  parts.push(...engineHatch(h.x(0.12), h.sheerY(0.12) + 0.11, 0, h.x(0.21) - h.x(0.03), 1.5, deckC, { h: 0.09, slat: 0x2b2f33 }));
  // the cockpit: bolsters, a big rear sunpad, a dash
  for (const zz of [-0.48, 0.48]) parts.push(...seat(h.x(0.38), h.sheerY(0.38) - 0.5, zz, 0.62, 0.7, 0xf1ece0, 0xf6f2e8, 0.5));
  parts.push(soft(1.4, 0.4, B * 0.62, h.x(0.29), h.sheerY(0.29) - 0.3, 0, 0xf6f2e8, 0.14));
  parts.push(soft(0.45, 0.32, 1.6, h.x(0.45), h.sheerY(0.45) - 0.05, 0, 0x2a2018, 0.06));
  group.add(mesh(merge(parts), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.2, clearcoat: 1, side: THREE.DoubleSide })));
  const ws = windscreen(h, 0.48, 0.38, 1.2, 0.07, 0xe8c068);
  group.add(new THREE.Mesh(ws.glass, MAT.glass), mesh(ws.frame, MAT.metal));
  const drives = [];
  for (const zz of [-0.5, 0.5]) {
    const by = -0.52 + Math.abs(zz) * Math.tan(24 * DEG) + 0.08;
    const sd = surfaceDrive({ color: 0x2b2f33, drop: Math.max(0, by + 0.44), blades: 5, hand: zz < 0 ? -1 : 1 });
    sd.group.position.set(-L / 2, by, zz);
    group.add(sd.group);
    drives.push(sd);
  }
  // two chrome exhaust tips per engine, out through the transom over the drives
  group.add(mesh(merge(exhaustTips(-L / 2, [[0.16, -0.66], [0.16, -0.34], [0.16, 0.34], [0.16, 0.66]], 0.075)), MAT.metal));
  navLights(group, h, 0, h.sheerY(0.3) + 1.1);
  return { group, drives, L, B, hull: h, helm: { x: h.x(0.38), y: h.sheerY(0.38) - 0.5, z: 0.48 }, sit: { seat: 0.55 }, stand: false, deckY: h.sheerY(0.38) - 0.5, seated: true };
}

// ------------------------------------------------------------------ the really fast ones
// a closed bubble canopy: a stretched half-capsule of glass over a cockpit,
// with a frame round its base and a spine down the middle
function canopy(group, x, y, z, len, wid, hgt, frameC) {
  const g = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(len / 2, hgt, wid / 2).translate(x, y, z);
  group.add(new THREE.Mesh(g, MAT.glass));
  const fr = [];
  const N = 24;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    fr.push(tube([x + Math.cos(a0) * len / 2, y + 0.01, z + Math.sin(a0) * wid / 2], [x + Math.cos(a1) * len / 2, y + 0.01, z + Math.sin(a1) * wid / 2], 0.03, frameC, 6));
  }
  for (let i = 0; i < 10; i++) {
    const t0 = -0.92 + (i / 10) * 1.84, t1 = -0.92 + ((i + 1) / 10) * 1.84;
    fr.push(tube([x + t0 * len / 2, y + hgt * Math.sqrt(1 - t0 * t0), z], [x + t1 * len / 2, y + hgt * Math.sqrt(1 - t1 * t1), z], 0.022, frameC, 6));
  }
  group.add(mesh(merge(fr), MAT.metal));
}

// The 43 ft console: a 43 ft deep-V centre console in gloss
// black with a red and white interior, five black and red 450 hp outboards,
// red T-top legs under a black hardtop with an open-array radar, horns and
// tower speakers, four helm seats, a five-seat bench aft and a bow lounge.
let MX_LOGO = null;
function mxDecals() {
  if (MX_LOGO) return;
  const mat = (t) => new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.3, metalness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  MX_LOGO = mat(canvasTex(1024, 96, (g, w, hh) => {
    g.font = '900 60px "Arial Black", Arial, sans-serif';
    g.textBaseline = 'middle';
    g.fillStyle = '#c9ccd0';
    g.fillText('LIGHTS OUT', 290, hh / 2 + 4);
    // a row of start lights, the last one gone out
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.arc(44 + i * 62, hh / 2, 21, 0, Math.PI * 2);
      g.fillStyle = i < 3 ? '#d71920' : '#2a2c30';
      g.fill();
    }
  }));
}
export function buildMx37(o = {}) {
  const L = 13.1, B = 3.5, D = 0.62;
  const hullC = 0x0b0c0e, redC = 0xc8141c, whiteC = 0xf2f0ec, darkC = 0x111214, soleC = 0x1c1d20;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 1.3, rise: 0.5, D, dead: 24, bs: 0.42, nose: 1.35, keelUp: 0.48, flare: 0.08, top: hullC, bottom: 0x15171a, rail: 0x0e0f11, transom: hullC });
  const paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
  group.add(mesh(h.geo, hullMat(h, paint)));
  mxDecals();
  // the name on both sides, aft of the console
  for (const sd of [1, -1]) {
    const u = 0.36;
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.225), MX_LOGO);
    pl.position.set(h.x(u), h.sheerY(u) - 0.34, sd * (h.halfW(u) + 0.014));
    if (sd < 0) pl.rotation.y = Math.PI;
    group.add(pl);
  }
  const parts = [];
  // decks: the aft deck over the motor well (round hatches), the foredeck,
  // and one long red-walled cockpit from the bench to the bow lounge
  parts.push(deckGeo(h, 0.0, 0.1, 0.03, darkC));
  parts.push(deckGeo(h, 0.88, 1.0, 0.08, darkC));
  parts.push(cockpitGeo(h, 0.1, 0.88, D, 0.16, redC, darkC, soleC));
  for (const zz of [-0.95, 0, 0.95]) parts.push(cyl(0.36, 0.36, 0.02, h.x(0.05), h.sheerY(0.05) + 0.04, zz, 0x24262a, 24));
  // a red and white bolster seat facing forward: a black base, red cushion
  // with a white middle, a red back with a white insert and two raised horns
  const seatRW = (x, y, z, w, back) => [
    soft(0.55, 0.36, w, x, y + 0.18, z, darkC, 0.05),
    soft(0.56, 0.14, w, x, y + 0.43, z, redC, 0.06),
    soft(0.34, 0.03, w * 0.44, x + 0.03, y + 0.505, z, whiteC, 0.012),
    soft(0.16, back, w, x - 0.26, y + 0.5 + back / 2, z, redC, 0.06),
    soft(0.035, back * 0.72, w * 0.44, x - 0.165, y + 0.48 + back * 0.52, z, whiteC, 0.012),
    soft(0.16, 0.16, 0.12, x - 0.26, y + 0.53 + back, z - w / 2 + 0.07, redC, 0.05),
    soft(0.16, 0.16, 0.12, x - 0.26, y + 0.53 + back, z + w / 2 - 0.07, redC, 0.05),
  ];
  // the five-seat bench across the stern
  {
    const u = 0.14, x = h.x(u), y = h.sheerY(u) - D;
    for (let i = 0; i < 5; i++) parts.push(...seatRW(x, y, -1.22 + i * 0.61, 0.58, 0.5));
  }
  const cx = h.x(0.53), cy = h.sheerY(0.53) - D;
  // the console: black, raked, with a dash and two screens
  parts.push(profile([[cx - 0.65, cy], [cx + 0.7, cy], [cx + 0.5, cy + 1.0], [cx + 0.15, cy + 1.25], [cx - 0.65, cy + 1.25]], 1.5, 0, darkC, 0.07));
  parts.push(soft(0.52, 0.05, 1.3, cx + 0.12, cy + 1.29, 0, 0x0a0b0c, 0.02));
  for (const zz of [-0.34, 0.34]) parts.push(box(0.03, 0.34, 0.55, cx + 0.33, cy + 1.42, zz, 0x0d1a24));
  parts.push(soft(1.1, 0.06, 0.05, cx, cy + 0.62, 0.77, redC, 0.02), soft(1.1, 0.06, 0.05, cx, cy + 0.62, -0.77, redC, 0.02));
  // four helm seats (the driver second from the right) and the black
  // module behind them that the rear T-top legs stand on
  const lx = cx - 1.35;
  for (const zz of [-0.93, -0.31, 0.31, 0.93]) parts.push(...seatRW(lx, cy, zz, 0.58, 0.62));
  const mx = cx - 2.25;
  parts.push(soft(0.7, 0.95, 2.0, mx, cy + 0.475, 0, 0x0c0d0f, 0.06), soft(0.72, 0.04, 2.02, mx, cy + 0.6, 0, redC, 0.015));
  // the bow lounge: red backs against the hull, white cushions, a sunpad
  for (let i = 0; i < 4; i++) {
    const u0 = 0.62 + i * 0.055, u = u0 + 0.0275;
    const x = h.x(u), y = h.sheerY(u) - D, hw = h.halfW(u) - 0.16;
    const len = h.x(u0 + 0.055) - h.x(u0) - 0.02;
    for (const sd of [1, -1]) {
      parts.push(soft(len, 0.4, 0.5, x, y + 0.2, sd * (hw - 0.27), redC, 0.05));
      parts.push(soft(len, 0.12, 0.48, x, y + 0.46, sd * (hw - 0.28), whiteC, 0.05));
      parts.push(soft(len, 0.38, 0.12, x, y + 0.72, sd * (hw - 0.07), redC, 0.05));
    }
  }
  {
    const u = 0.855, hw = h.halfW(u) - 0.2;
    parts.push(soft(0.7, 0.42, hw * 2, h.x(u), h.sheerY(u) - D + 0.21, 0, redC, 0.06), soft(0.68, 0.12, hw * 2 - 0.06, h.x(u), h.sheerY(u) - D + 0.47, 0, whiteC, 0.06));
  }
  // the T-top: thick red legs swept back, a black hardtop with a red edge
  const tx = cx - 0.55, ty = cy + 2.45;
  const legs = [];
  for (const sd of [1, -1]) {
    legs.push(tube([cx + 0.35, cy + 1.02, sd * 0.62], [tx + 1.15, ty - 0.08, sd * 1.0], 0.07, redC, 10));
    legs.push(tube([mx + 0.22, cy + 0.94, sd * 0.82], [tx - 1.05, ty - 0.08, sd * 1.0], 0.07, redC, 10));
    legs.push(tube([tx + 0.75, ty - 0.75, sd * 0.9], [tx - 0.7, ty - 0.08, sd * 1.0], 0.045, redC, 8));
  }
  legs.push(tube([tx + 0.85, ty - 0.55, -0.93], [tx + 0.85, ty - 0.55, 0.93], 0.045, redC, 8));
  parts.push(...legs);
  parts.push(soft(3.0, 0.07, 2.6, tx, ty + 0.035, 0, darkC, 0.03), soft(3.02, 0.08, 2.62, tx, ty - 0.035, 0, redC, 0.02));
  // on top: an open-array radar, two pairs of horns, a light, two antennas
  parts.push(box(0.26, 0.18, 0.26, tx - 0.35, ty + 0.16, 0, darkC), soft(0.24, 0.13, 1.6, tx - 0.35, ty + 0.32, 0, 0x0a0b0c, 0.05));
  for (const zz of [-0.78, -0.58, 0.58, 0.78]) parts.push(cyl(0.075, 0.02, 0.46, tx + 0.45, ty + 0.17, zz, 0x15171a, 12, 0, -Math.PI / 2));
  parts.push(box(0.1, 0.08, 1.7, tx + 0.35, ty + 0.1, 0, 0x15171a));
  parts.push(box(0.16, 0.11, 0.3, tx + 1.3, ty + 0.12, 0.7, 0x2a2c30), box(0.01, 0.08, 0.26, tx + 1.39, ty + 0.12, 0.7, 0xf4f6f8));
  for (const sd of [1, -1]) parts.push(tube([tx + 0.95, ty + 0.1, sd * 1.12], [tx - 1.9, ty + 0.62, sd * 1.18], 0.013, 0xd8dadc, 5));
  // tower speakers hung under the back edge, facing aft
  for (const zz of [-0.84, -0.52, 0.52, 0.84]) {
    parts.push(cyl(0.115, 0.115, 0.34, tx - 1.32, ty - 0.24, zz, 0x2a2c30, 16, 0, Math.PI / 2));
    parts.push(cyl(0.1, 0.1, 0.01, tx - 1.5, ty - 0.24, zz, 0x8a8f96, 16, 0, Math.PI / 2));
  }
  parts.push(box(0.08, 0.1, 1.9, tx - 1.32, ty - 0.1, 0, 0x2a2c30));
  group.add(mesh(merge(parts), MAT.hull));
  const ws = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 1.36).rotateZ(-0.62).translate(cx + 0.32, cy + 1.45, 0), MAT.glass);
  group.add(ws);
  // five black and red 450s on a bracket across the transom (the outer
  // ones mounted a little higher, where the V of the bottom is)
  const drives = [];
  {
    const sz = 1.12, shaft = 0.78, bd = 0.42;
    const zs = [-1.32, -0.66, 0, 0.66, 1.32];
    const t24 = Math.tan(24 * DEG);
    const my = zs.map((zz) => -D - 0.04 + 0.15 * Math.abs(zz) * t24 + shaft * sz);
    group.add(mesh(merge(motorBracket(-L / 2, bd, Math.max(...my) + 0.1, 1.62, (z) => -D + 0.05 + Math.abs(z) * t24, hullC, 0x15171a, 0x1c1d20)), MAT.hull));
    zs.forEach((zz, i) => {
      const ob = outboard({ cowl: 0x111214, lower: 0x16171a, size: sz, shaft, hp: '450', type: 'V8', style: 'panel', accent: '#c8141c', ink: '#0c0d0f', hand: zz < 0 ? -1 : 1 });
      ob.group.position.set(-L / 2 - bd - 0.09 * sz, my[i], zz);
      group.add(ob.group);
      drives.push(ob);
    });
  }
  navLights(group, h, 0, ty + 0.4);
  return { group, drives, L, B, hull: h, helm: { x: lx + 0.02, y: cy, z: 0.31 }, wheel: { x: cx - 0.78, y: cy + 1.0 }, sit: { seat: 0.51, floor: -0.03 }, stand: false, seated: true, deckY: cy };
}

// A jet drag boat: a low 24 ft metal-flake blue hull, the driver in a
// glass capsule up front, a nitro hemi behind with a huge blower, a
// bug-catcher scoop and chrome zoomie pipes, and a big jet unit.
export function buildJetHydro(o = {}) {
  const L = 7.3, B = 2.3;
  const blue = 0x1546c8, chromeC = 0xd9dde1, blackC = 0x15171b;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 0.62, rise: 0.14, D: 0.34, dead: 16, bs: 0.36, nose: 1.7, keelUp: 0.4, flare: 0.03, top: blue, bottom: 0xcfd4d9, stripe: chromeC, stripeV: [0.8, 0.88], rail: chromeC, transom: blue });
  const flake = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
  group.add(mesh(h.geo, hullMat(h, flake)));
  const deck = [deckGeo(h, 0.74, 1.0, 0.16, blue), deckGeo(h, 0.0, 0.5, 0.06, blue)];
  group.add(mesh(merge(deck), flake));
  const parts = [];
  parts.push(cockpitGeo(h, 0.5, 0.74, 0.5, 0.12, blackC, blue, blackC));
  const yd = h.sheerY(0.6) - 0.5;
  parts.push(soft(0.62, 0.36, 0.62, h.x(0.6), yd + 0.18, 0, blackC, 0.1), soft(0.18, 0.8, 0.6, h.x(0.6) - 0.32, yd + 0.6, 0, blackC, 0.08));
  // the motor: block, the blower on top with its ribs, the bug-catcher scoop
  const ex = h.x(0.3), ey = h.sheerY(0.3);
  parts.push(soft(1.2, 0.42, 0.82, ex, ey + 0.16, 0, blackC, 0.06));
  group.add(mesh(merge(parts), MAT.hull));
  const chrome = [soft(1.0, 0.34, 0.52, ex + 0.05, ey + 0.52, 0, chromeC, 0.06)];
  for (let k = 0; k < 7; k++) chrome.push(soft(0.04, 0.36, 0.56, ex - 0.38 + k * 0.13, ey + 0.52, 0, 0xb9bec4, 0.012));
  chrome.push(soft(0.56, 0.06, 0.5, ex + 0.08, ey + 0.72, 0, chromeC, 0.02));
  // zoomie headers: four a side, up and back
  for (const s of [1, -1]) for (let k = 0; k < 4; k++) {
    const x0 = ex + 0.36 - k * 0.24;
    chrome.push(tube([x0, ey + 0.2, s * 0.42], [x0 - 0.12, ey + 0.32, s * 0.56], 0.045, chromeC, 8), tube([x0 - 0.12, ey + 0.32, s * 0.56], [x0 - 0.5, ey + 0.72, s * 0.66], 0.05, chromeC, 8));
    chrome.push(cyl(0.06, 0.07, 0.05, x0 - 0.52, ey + 0.74, s * 0.665, 0x9aa1a8, 10, 0, 0.9));
  }
  group.add(mesh(merge(chrome), MAT.metal));
  const scoop = [soft(0.5, 0.34, 0.46, ex + 0.12, ey + 0.92, 0, blackC, 0.06), soft(0.04, 0.24, 0.36, ex + 0.38, ey + 0.94, 0, 0x050607, 0.02)];
  group.add(mesh(merge(scoop), MAT.engine));
  canopy(group, h.x(0.62), h.sheerY(0.62) - 0.01, 0, 1.9, 1.02, 1.0, chromeC);
  const jet = jetUnit(0xc9ccd0);
  jet.group.scale.setScalar(1.2);
  jet.group.position.set(-L / 2 - 0.14, -0.14, 0);
  group.add(jet.group);
  navLights(group, h, 0, ey + 1.2);
  return { group, drives: [jet], L, B, hull: h, helm: { x: h.x(0.6), y: yd, z: 0 }, sit: { seat: 0.36, foot: 0.68 }, stand: false, seated: true, deckY: yd };
}

// A 50 ft offshore race catamaran with two turbines: white and carbon with a
// red stripe, a closed fighter canopy over the cockpit, the turbine pods
// behind it with their intakes, exhaust stacks over the transom and a wing.
export function buildTurbineCat(o = {}) {
  const L = 15.2, B = 3.6;
  const white = 0xf4f5f3, carbon = 0x1b1d22, red = 0xd22a1f;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 1.05, rise: 0.28, D: 0.55, dead: 18, bs: 0.3, nose: 1.65, keelUp: 0.45, flare: 0.02, top: white, bottom: carbon, stripe: red, stripeV: [0.32, 0.5], rail: carbon, cat: true, transom: white });
  group.add(mesh(h.geo, hullMat(h)));
  const parts = [];
  parts.push(deckGeo(h, 0.56, 1.0, 0.12, white));
  parts.push(deckGeo(h, 0.0, 0.36, 0.06, white));
  parts.push(cockpitGeo(h, 0.36, 0.56, 0.55, 0.62, carbon, white, carbon));
  const yd = h.sheerY(0.46) - 0.55;
  for (const zz of [-0.55, 0.55]) parts.push(soft(0.66, 0.4, 0.6, h.x(0.46), yd + 0.2, zz, 0x15171b, 0.1), soft(0.18, 0.85, 0.58, h.x(0.46) - 0.33, yd + 0.64, zz, 0x15171b, 0.08));
  // the turbine pods with their round intakes
  const ys = h.sheerY(0.2);
  for (const zz of [-0.85, 0.85]) {
    parts.push(soft(3.4, 0.52, 1.0, h.x(0.2), ys + 0.24, zz, white, 0.2), soft(3.4, 0.03, 0.18, h.x(0.2), ys + 0.5, zz, red, 0.01));
    parts.push(cyl(0.34, 0.36, 0.2, h.x(0.2) + 1.72, ys + 0.3, zz, carbon, 18, 0, Math.PI / 2), cyl(0.26, 0.26, 0.22, h.x(0.2) + 1.74, ys + 0.3, zz, 0x050607, 16, 0, Math.PI / 2));
  }
  // the wing: two fins and the aerofoil across the top
  const xw = h.x(0.03), yw = h.sheerY(0.03);
  for (const zz of [-1.35, 1.35]) parts.push(profile([[xw - 0.3, yw], [xw + 0.5, yw], [xw + 0.1, yw + 1.0], [xw - 0.35, yw + 1.0]], 0.07, zz, carbon, 0.02));
  parts.push(soft(0.8, 0.09, 3.0, xw - 0.1, yw + 1.04, 0, red, 0.03));
  group.add(mesh(merge(parts), MAT.hull));
  // exhaust stacks
  const stacks = [];
  for (const zz of [-0.85, 0.85]) stacks.push(cyl(0.24, 0.28, 0.7, h.x(0.06), ys + 0.6, zz, 0x6f767d, 16, 0, 0.5), cyl(0.2, 0.2, 0.72, h.x(0.06), ys + 0.6, zz, 0x101114, 14, 0, 0.5));
  group.add(mesh(merge(stacks), MAT.metal));
  canopy(group, h.x(0.46), h.sheerY(0.46) - 0.01, 0, 3.0, 2.3, 0.95, red);
  const drives = [];
  for (const zz of [-1.08, 1.08]) {
    const by = -0.55 + 0.08;
    const sd = surfaceDrive({ color: 0x1b1f24, drop: Math.max(0, by + 0.44), blades: 6, hand: zz < 0 ? -1 : 1 });
    sd.group.position.set(-L / 2, by, zz);
    group.add(sd.group);
    drives.push(sd);
  }
  navLights(group, h, 0, yw + 1.2);
  return { group, drives, L, B, hull: h, helm: { x: h.x(0.46), y: yd, z: 0.55 }, stand: false, seated: true, deckY: yd };
}

// An unlimited hydroplane: a narrow centre hull with two sponsons out front
// joined by a flat wing deck, the cockpit canopy up front, the turbine cowl
// and its intake behind, and a tail wing on two fins over the transom.
export function buildHydro(o = {}) {
  const L = 9.4, B = 1.6;
  const white = 0xf6f7f9, navy = 0x14264d, red = 0xd22a1f;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 0.55, rise: 0.06, D: 0.22, dead: 6, bs: 0.4, nose: 1.2, keelUp: 0.55, flare: 0, top: white, bottom: 0xe6e8eb, stripe: navy, stripeV: [0.15, 0.55], rail: red, transom: white });
  group.add(mesh(h.geo, hullMat(h)));
  // the sponsons, out each side at the front
  const sh = hullGeo({ L: 4.2, B: 0.85, F: 0.52, rise: 0.06, D: 0.28, dead: 10, bs: 0.35, nose: 1.4, keelUp: 0.45, flare: 0, top: navy, bottom: 0xe6e8eb, rail: red, transom: navy });
  const sx = L / 2 - 2.3;
  const parts = [];
  for (const zz of [-1.45, 1.45]) {
    group.add(mesh(sh.geo.clone().translate(sx, 0, zz), MAT.hull));
    parts.push(deckGeo(sh, 0, 1, 0.05, white).translate(sx, 0, zz));
  }
  // the wing deck between them (the air trap under it lifts the boat)
  parts.push(soft(3.7, 0.08, 2.9, sx - 0.15, 0.5, 0, white, 0.03), soft(3.7, 0.02, 0.14, sx - 0.15, 0.545, 0.6, red, 0.005), soft(3.7, 0.02, 0.14, sx - 0.15, 0.545, -0.6, red, 0.005));
  parts.push(deckGeo(h, 0.0, 0.62, 0.08, white), deckGeo(h, 0.8, 1.0, 0.1, white));
  parts.push(cockpitGeo(h, 0.62, 0.8, 0.42, 0.1, 0x15171b, white, 0x15171b));
  const yd = h.sheerY(0.7) - 0.42;
  parts.push(soft(0.6, 0.36, 0.6, h.x(0.7), yd + 0.18, 0, 0x15171b, 0.1), soft(0.18, 0.8, 0.58, h.x(0.7) - 0.31, yd + 0.6, 0, 0x15171b, 0.08));
  // the turbine cowl, a navy stripe down it and the intake on top
  const ys = h.sheerY(0.45);
  parts.push(soft(3.1, 0.46, 1.15, h.x(0.45), ys + 0.2, 0, white, 0.18), soft(3.1, 0.03, 0.3, h.x(0.45), ys + 0.43, 0, navy, 0.01));
  parts.push(soft(0.75, 0.42, 0.56, h.x(0.58), ys + 0.58, 0, navy, 0.08), soft(0.04, 0.3, 0.42, h.x(0.58) + 0.38, ys + 0.6, 0, 0x050607, 0.02));
  // the tail: two fins and the wing on top
  const xt = h.x(0.06), yt = h.sheerY(0.06);
  for (const zz of [-0.62, 0.62]) parts.push(profile([[xt - 0.45, yt], [xt + 0.55, yt], [xt + 0.05, yt + 1.3], [xt - 0.4, yt + 1.3]], 0.06, zz, navy, 0.02));
  parts.push(soft(0.85, 0.08, 2.5, xt - 0.17, yt + 1.33, 0, red, 0.03), soft(0.2, 0.25, 0.06, xt - 0.3, yt + 1.18, 0, navy, 0.02));
  group.add(mesh(merge(parts), MAT.hull));
  canopy(group, h.x(0.71), h.sheerY(0.71) - 0.01, 0, 1.7, 1.06, 0.95, red);
  // the turbine's exhaust out the back of its cowl
  group.add(mesh(merge(exhaustTips(h.x(0.45) - 1.5, [[ys + 0.2, 0]], 0.17, 0x8a9096)), MAT.metal));
  const sd = surfaceDrive({ color: 0x1b1f24, drop: 0.26, blades: 5 });
  sd.group.position.set(-L / 2, -0.14, 0);
  group.add(sd.group);
  navLights(group, h, 0, yt + 1.5);
  return { group, drives: [sd], L, B, hull: h, helm: { x: h.x(0.7), y: yd, z: 0 }, stand: false, seated: true, deckY: yd };
}

// ------------------------------------------------------------------ traffic boats
export function buildSpeedboat(o = {}) {
  const L = 7.4, B = 2.5, c = o.color ?? 0x1f5a8a;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 0.9, rise: 0.35, D: 0.45, dead: 21, bs: 0.5, top: 0xf4f5f3, stripe: c, stripeV: [0.3, 0.62] });
  group.add(mesh(h.geo, hullMat(h)));
  const parts = [deckGeo(h, 0.72, 1.0, 0.1, 0xf4f5f3), cockpitGeo(h, 0.04, 0.72, 0.55, 0.14, 0xf1f1ee, 0xf4f5f3, 0xd8d2c4)];
  const y0 = h.sheerY(0.4) - 0.55;
  parts.push(...seat(h.x(0.52), y0, 0.55, 0.62, 0.6, 0xf1f1ee, c), ...seat(h.x(0.52), y0, -0.55, 0.62, 0.6, 0xf1f1ee, c));
  parts.push(soft(0.8, 0.45, 1.9, h.x(0.14), y0 + 0.22, 0, 0xf1f1ee, 0.06), soft(0.75, 0.13, 1.85, h.x(0.14), y0 + 0.5, 0, c, 0.05));
  parts.push(soft(0.45, 0.55, 0.7, h.x(0.62), y0 + 0.28, 0.55, 0xf1f1ee, 0.08));
  group.add(mesh(merge(parts), MAT.hull));
  const ws = windscreen(h, 0.68, 0.36, 0.7, 0.06, 0xdfe3e6);
  group.add(new THREE.Mesh(ws.glass, MAT.glass), mesh(ws.frame, MAT.metal));
  let drv;
  if (o.inboard) {
    // a wakeboard boat: the engine inside under a hatch at the stern, the
    // prop under the hull with its strut and rudder, the exhausts out the
    // transom and a swim platform over them
    const sb = [soft(0.62, 0.55, 1.5, h.x(0.035), y0 + 0.28, 0, 0xf1f1ee, 0.08), ...engineHatch(h.x(0.035), y0 + 0.55, 0, 0.56, 1.4, 0xf1f1ee, { h: 0.05 })];
    sb.push(soft(0.62, 0.08, B * 0.82, -L / 2 - 0.3, 0.3, 0, 0xd8d2c4, 0.03));
    group.add(mesh(merge(sb), MAT.hull));
    group.add(mesh(merge(exhaustTips(-L / 2, [[0.16, -0.32], [0.16, 0.32]], 0.05)), MAT.metal));
    drv = shaftDrive({ len: 1.1, rise: 0.2, R: 0.19, hullY: 0.25 });
    drv.group.position.set(-L / 2 + 0.95, -0.45 - 0.24, 0);
  } else {
    drv = outboard({ cowl: 0x1b1f24, lower: 0x1b1f24, size: 0.8, hp: '250', type: 'V8', accent: '#8a9199', ink: '#e8ebee', pin: '#c9ccd0' });
    drv.group.position.set(-L / 2 - 0.09 * 0.8, -0.45 - 0.04 + 0.78 * 0.8, 0);
  }
  group.add(drv.group);
  navLights(group, h, 0, h.sheerY(0.3) + 1.2);
  return { group, drives: [drv], L, B, hull: h };
}

export function buildCruiser(o = {}) {
  const L = 11.5, B = 3.7;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 1.4, rise: 0.5, D: 0.8, dead: 19, bs: 0.55, top: 0xf6f6f4, stripe: o.color ?? 0x24436b, stripeV: [0.42, 0.56] });
  group.add(mesh(h.geo, hullMat(h)));
  const y0 = h.sheerY(0.5);
  group.add(mesh(merge([deckGeo(h, 0, 1, 0.08, 0xe9e4d8), profile([[h.x(0.18), y0], [h.x(0.68), y0], [h.x(0.6), y0 + 1.3], [h.x(0.25), y0 + 1.4], [h.x(0.18), y0 + 1.4]], 3.0, 0, 0xf6f6f4, 0.2), profile([[h.x(0.22), y0 + 1.4], [h.x(0.5), y0 + 1.4], [h.x(0.45), y0 + 2.2], [h.x(0.22), y0 + 2.2]], 2.4, 0, 0xf6f6f4, 0.15)]), MAT.hull));
  group.add(mesh(merge([box(L * 0.4, 0.5, 3.05, h.x(0.42), y0 + 0.85, 0, 0x14222c), box(L * 0.22, 0.4, 2.45, h.x(0.36), y0 + 1.8, 0, 0x14222c)]), MAT.window));
  // twin sterndrives: the hatch over the engines in the aft deck, the
  // exhausts out the transom, and the legs under the swim platform
  const aft = [...engineHatch(h.x(0.085), h.sheerY(0.085) + 0.06, 0, 1.3, 1.9, 0xe9e4d8, { h: 0.05 })];
  aft.push(soft(0.95, 0.1, B * 0.86, -L / 2 - 0.42, 0.44, 0, 0xc9a77a, 0.03));
  group.add(mesh(merge(aft), MAT.hull));
  group.add(mesh(merge(exhaustTips(-L / 2, [[0.2, -1.2], [0.2, -0.98], [0.2, 0.98], [0.2, 1.2]], 0.06)), MAT.metal));
  const drives = [];
  for (const zz of [-0.62, 0.62]) {
    const sl = sternLeg({ color: 0x24272b, size: 1.2, hand: zz < 0 ? -1 : 1 });
    sl.group.position.set(-L / 2, -0.8 + 0.06 + 0.63 * 1.2, zz);
    group.add(sl.group);
    drives.push(sl);
  }
  navLights(group, h, 0, y0 + 3.0);
  return { group, drives, L, B, hull: h };
}

export function buildSailboat(o = {}) {
  const L = 12, B = 3.8;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 1.1, rise: 0.35, D: 0.7, dead: 14, bs: 0.5, top: o.color ?? 0x1f3f63, bottom: 0xf2f2f0, rail: 0xc9b48f });
  group.add(mesh(h.geo, hullMat(h)));
  const y0 = h.sheerY(0.5);
  group.add(mesh(merge([deckGeo(h, 0, 1, 0.08, 0xd8cdb8), soft(4.2, 0.6, 2.4, h.x(0.5), y0 + 0.3, 0, 0xf6f6f4, 0.2)]), MAT.hull));
  group.add(mesh(merge([box(1.6, 1.8, 0.2, 0.2, -1.4, 0, 0x2b2f33), cyl(0.07, 0.1, 15.5, 0.8, y0 + 7.6, 0, 0xe3e6e8, 8), cyl(0.06, 0.06, 4.8, -1.6, y0 + 1.3, 0, 0xe3e6e8, 6, 0, Math.PI / 2)]), MAT.metal));
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute([0.75, y0 + 1.4, 0, 0.75, y0 + 15.0, 0, -3.9, y0 + 1.4, 0.35, 1.0, y0 + 1.0, 0, 1.0, y0 + 13.8, 0, L * 0.47, y0 + 0.5, 0], 3));
  sail.computeVertexNormals();
  const sm2 = new THREE.Mesh(sail, new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.8, side: THREE.DoubleSide }));
  sm2.castShadow = true;
  group.add(sm2);
  navLights(group, h, 0, y0 + 15.4);
  return { group, drives: [], L, B, hull: h, heel: 0.14 };
}

export function buildFishing(o = {}) {
  const L = 17, B = 5.4;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 2.0, rise: 1.0, D: 1.6, dead: 12, bs: 0.62, top: o.color ?? 0x8a2f2a, bottom: 0x2b2f33, stripe: 0xf1f1ee, stripeV: [0.82, 0.9] });
  group.add(mesh(h.geo, hullMat(h)));
  const y0 = h.sheerY(0.5);
  const parts = [deckGeo(h, 0, 1, 0.1, 0x8d949a), soft(4.2, 2.6, 4.0, L * 0.18, y0 + 1.3, 0, 0xf1f1ee, 0.15), box(3.0, 0.3, 4.2, L * 0.18, y0 + 2.75, 0, 0x2b2f33)];
  parts.push(box(0.25, 5.2, 0.25, -L * 0.25, y0 + 2.6, 1.8, 0xe07b26), box(0.25, 5.2, 0.25, -L * 0.25, y0 + 2.6, -1.8, 0xe07b26), box(0.3, 0.3, 3.9, -L * 0.25, y0 + 5.2, 0, 0xe07b26));
  parts.push(tube([-1, y0 + 3.2, 1.6], [-2, y0 + 9.5, 6.0], 0.08, 0xc9ccd0), tube([-1, y0 + 3.2, -1.6], [-2, y0 + 9.5, -6.0], 0.08, 0xc9ccd0));
  parts.push(cyl(0.8, 0.8, 3.0, -L * 0.36, y0 + 0.9, 0, 0x2f7fa8, 14, Math.PI / 2));
  group.add(mesh(merge(parts), MAT.solid));
  group.add(mesh(box(3.6, 0.7, 4.05, L * 0.18, y0 + 2.1, 0, 0x14222c), MAT.window));
  navLights(group, h, 0, y0 + 6.0);
  return { group, drives: [], L, B, hull: h };
}

export function buildWakeboat(o = {}) {
  const b = buildSpeedboat({ color: o.color ?? 0xd9a441, inboard: true });
  const dy = b.hull.sheerY(0.45);
  b.group.add(mesh(merge([tube([0.6, dy, 1.1], [-0.2, dy + 2.0, 0.9], 0.05, 0x2b2f33), tube([0.6, dy, -1.1], [-0.2, dy + 2.0, -0.9], 0.05, 0x2b2f33), soft(0.9, 0.12, 2.0, -0.25, dy + 2.05, 0, 0x2b2f33, 0.04)]), MAT.metal));
  b.tow = { x: -0.25, y: dy + 2.05 };
  return b;
}

export function buildFerry() {
  const F = 72;
  const group = new THREE.Group();
  const h = hullGeo({ L: F, B: 16.5, F: 3.6, rise: 1.6, D: 3.2, dead: 8, bs: 0.7, top: 0xf4f6f8, bottom: 0x1f5a8a, stripe: 0x1f5a8a, stripeV: [0.0, 0.3], rail: false });
  group.add(mesh(h.geo, hullMat(h)));
  const parts = [deckGeo(h, 0, 1, 0.1, 0x9aa3aa), soft(F * 0.68, 3.4, 15, -2, 5.3, 0, 0xf4f6f8, 0.4), soft(F * 0.52, 3, 13.5, -4, 8.5, 0, 0xf4f6f8, 0.4), soft(11, 3, 11, 12, 11.4, 0, 0xf4f6f8, 0.3), cyl(2.3, 2.7, 6, -12, 13.0, 0, 0xc9262c, 16), cyl(2.35, 2.35, 1.2, -12, 16.4, 0, 0x1b1f24, 16)];
  group.add(mesh(merge(parts), MAT.solid));
  group.add(mesh(merge([box(F * 0.66, 1.3, 15.15, -2, 5.8, 0, 0x14222c), box(F * 0.5, 1.2, 13.65, -4, 8.8, 0, 0x14222c), box(11.1, 1.2, 11.15, 12, 11.8, 0, 0x14222c)]), MAT.window));
  navLights(group, h, 0, 18);
  return { group, drives: [], L: F, B: 16.5, hull: h };
}

export function buildCargo(o = {}) {
  const L = 190, B = 30;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 9, rise: 3, D: 10, dead: 4, bs: 0.82, top: o.color ?? 0x24436b, bottom: 0x8a2a22, stripe: 0xf1f1ee, stripeV: [0.04, 0.12], rail: false });
  group.add(mesh(h.geo, hullMat(h)));
  const parts = [deckGeo(h, 0, 1, 0.2, 0x5a5f63), soft(16, 20, 26, -80, 19, 0, 0xf1f1ee, 0.5), box(18, 2, 32, -80, 28, 0, 0xf1f1ee), cyl(3, 3.4, 10, -90, 30, 0, 0xc9262c, 14)];
  const cols = [0xc46a3c, 0x2f7fa8, 0xd9a441, 0x6f9e9a, 0x8a2f2a, 0x3b5f3a, 0xe3e3e0];
  let k = 0;
  for (let x = -65; x < 72; x += 13) for (let z = -11; z <= 11; z += 2.5) {
    const n = 2 + ((k * 7) % 4);
    parts.push(box(12.2, 2.6 * n, 2.4, x, 9 + 1.3 * n, z, cols[k++ % cols.length]));
  }
  group.add(mesh(merge(parts), MAT.solid));
  group.add(mesh(box(16.2, 1.6, 26.2, -80, 26, 0, 0x14222c), MAT.window));
  navLights(group, h, 0, 33);
  return { group, drives: [], L, B, hull: h };
}

export function buildPatrol() {
  const L = 11, B = 3.6;
  const group = new THREE.Group();
  const h = hullGeo({ L, B: B * 0.8, F: 1.0, rise: 0.4, D: 0.6, dead: 22, top: 0x2b2f33, bottom: 0x1b1f24, rail: false });
  group.add(mesh(h.geo, hullMat(h)));
  const t = [];
  for (const s of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 30; i++) {
      const u = 0.02 + (i / 30) * 0.96;
      pts.push(new THREE.Vector3(h.x(u), h.sheerY(u) - 0.1 + 0.2 * sm(0.78, 1, u), s * (h.halfW(u) + 0.12)));
    }
    t.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 50, 0.4, 12, false), 0xff6a13));
  }
  group.add(mesh(merge(t), MAT.soft));
  const y0 = h.sheerY(0.5);
  group.add(mesh(merge([deckGeo(h, 0, 1, 0.04, 0x5d646b), soft(3.4, 1.7, 2.4, 0.3, y0 + 0.85, 0, 0xf6f6f4, 0.15), soft(3.9, 0.3, 2.8, 0.2, y0 + 1.85, 0, 0x2b2f33, 0.08)]), MAT.solid));
  group.add(mesh(box(3.0, 0.7, 2.42, 0.4, y0 + 1.25, 0, 0x14222c), MAT.window));
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.4, 0.7), new THREE.MeshStandardMaterial({ color: 0x2a5cff, emissive: 0x2a6cff, emissiveIntensity: 4 }));
  bar.position.set(0.2, y0 + 2.2, 0);
  group.add(bar);
  const ob = outboard({ cowl: 0x1b1f24, lower: 0x1b1f24, size: 0.9, hp: '300', type: 'V8', accent: '#ff6a13', ink: '#e8ebee' });
  ob.group.position.set(-L / 2 - 0.09 * 0.9, -0.6 - 0.04 + 0.78 * 0.9, 0);
  group.add(ob.group);
  navLights(group, h, 0, y0 + 2.4);
  return { group, drives: [ob], L, B, hull: h, bar };
}

// a jet unit at the transom: the housing, and the steering nozzle with its
// trim deflector (the same interface as a drive: group, pivot, steer, prop)
export function jetUnit(c = 0x9aa1a8) {
  const steer = new THREE.Group();
  const pivot = new THREE.Group();
  steer.add(pivot);
  const housing = new THREE.Mesh(merge([soft(0.5, 0.42, 0.56, 0.1, 0, 0, c, 0.08), cyl(0.2, 0.22, 0.3, -0.12, 0, 0, c, 14, 0, Math.PI / 2)]), MAT.metal);
  housing.castShadow = true;
  steer.add(housing);
  const nozzle = new THREE.Mesh(merge([cyl(0.15, 0.19, 0.42, -0.42, 0, 0, 0x6f767d, 14, 0, Math.PI / 2), soft(0.3, 0.04, 0.46, -0.6, 0.2, 0, 0x6f767d, 0.015)]), MAT.metal);
  nozzle.castShadow = true;
  pivot.add(nozzle);
  const prop = new THREE.Group();
  prop.position.set(-0.66, 0, 0);
  pivot.add(prop);
  return { group: steer, pivot, steer, prop, kind: 'jet' };
}

// A classic blown jet boat (a 21 ft closed-bow V-drive jet): a white hull
// with a red and orange stripe down the side, a long pointed bow deck, a low
// wraparound screen, bench seats in the cockpit, and the supercharged big
// block in the back with its chrome blower and injector hat sticking up
// through the engine cover, under a black tow bar. A jet unit at the transom.
export function buildJetboat(o = {}) {
  const L = 6.6, B = 2.25;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 0.78, rise: 0.2, D: 0.4, dead: 21, bs: 0.34, nose: 1.45, keelUp: 0.42, flare: 0.05, top: 0xf6f6f4, bottom: 0xf1f1ee, stripe: o.color ?? 0xe23a1f, stripeV: [0.5, 0.78], rail: 0xd9dde1 });
  group.add(mesh(h.geo, hullMat(h)));
  // the stripe on the bow deck: red with an orange pinstripe, like the hull
  const deckTex = canvasTex(512, 128, (g, w, hh) => {
    g.fillStyle = '#f6f6f4';
    g.fillRect(0, 0, w, hh);
    g.fillStyle = '#e23a1f';
    g.fillRect(0, hh * 0.3, w, hh * 0.4);
    g.fillStyle = '#ff8a1e';
    g.fillRect(0, hh * 0.26, w, hh * 0.04);
    g.fillRect(0, hh * 0.7, w, hh * 0.04);
  });
  const bow = deckGeo(h, 0.58, 1.0, 0.14, 0xffffff);
  {
    // uvs: along the deck, and across it (the stripe runs down the middle)
    const p = bow.getAttribute('position');
    const uv = new Float32Array(p.count * 2);
    for (let k = 0; k < p.count; k++) {
      uv[k * 2] = (p.getX(k) - h.x(0.58)) / (h.x(1) - h.x(0.58));
      uv[k * 2 + 1] = 0.5 + p.getZ(k) / 1.4;
    }
    bow.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  group.add(mesh(bow, new THREE.MeshPhysicalMaterial({ map: deckTex, vertexColors: true, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 })));
  const parts = [];
  parts.push(deckGeo(h, 0.0, 0.2, 0.06, 0xf6f6f4));
  parts.push(cockpitGeo(h, 0.2, 0.58, 0.52, 0.12, 0xf1efe8, 0xe23a1f, 0x2b2f33));
  const yd = h.sheerY(0.4) - 0.52;
  // a pair of bucket seats up front and a bench behind, red and white tuck-and-roll
  for (const zz of [-0.4, 0.4]) parts.push(soft(0.55, 0.3, 0.55, h.x(0.48), yd + 0.15, zz, 0xf4f1ea, 0.12), soft(0.16, 0.62, 0.54, h.x(0.48) - 0.3, yd + 0.5, zz, 0xe23a1f, 0.08));
  parts.push(soft(0.5, 0.34, 1.6, h.x(0.3), yd + 0.17, 0, 0xf4f1ea, 0.12), soft(0.14, 0.55, 1.58, h.x(0.3) - 0.25, yd + 0.46, 0, 0xe23a1f, 0.07));
  // the engine cover over the transom, with the blower stack poking through
  const ex = h.x(0.1), ey = h.sheerY(0.1);
  parts.push(soft(1.25, 0.3, 1.5, ex, ey + 0.05, 0, 0xf6f6f4, 0.14), soft(1.2, 0.04, 0.5, ex, ey + 0.21, 0, 0xe23a1f, 0.02));
  group.add(mesh(merge(parts), MAT.hull));
  const chrome = [soft(0.55, 0.28, 0.42, ex + 0.05, ey + 0.38, 0, 0xd9dde1, 0.05), soft(0.6, 0.06, 0.48, ex + 0.05, ey + 0.55, 0, 0xc9ccd0, 0.02)];
  for (let k = -2; k <= 2; k++) chrome.push(cyl(0.035, 0.035, 0.24, ex + 0.05 + k * 0.1, ey + 0.7, 0, 0xd9dde1, 8));
  chrome.push(soft(0.62, 0.12, 0.44, ex + 0.05, ey + 0.84, 0, 0x1b1f24, 0.04), cyl(0.05, 0.05, 0.5, ex - 0.3, ey + 0.3, 0.6, 0xd9dde1, 8, 0, 0.7), cyl(0.05, 0.05, 0.5, ex - 0.3, ey + 0.3, -0.6, 0xd9dde1, 8, 0, 0.7));
  group.add(mesh(merge(chrome), MAT.metal));
  // the black tow bar over the engine
  const bar = [];
  const bx0 = h.x(0.2), bt = ey + 1.05;
  for (const zz of [-0.95, 0.95]) bar.push(cyl(0.04, 0.04, bt - yd - 0.3, bx0, (bt + yd + 0.3) / 2, zz, 0x1b1f24, 8));
  bar.push(cyl(0.04, 0.04, 1.9, bx0, bt, 0, 0x1b1f24, 8, Math.PI / 2));
  group.add(mesh(merge(bar), MAT.metal));
  const ws = windscreen(h, 0.57, 0.26, 1.25, 0.02, 0xd9dde1);
  group.add(new THREE.Mesh(ws.glass, MAT.glass), mesh(ws.frame, MAT.metal));
  const jet = jetUnit(0xc9ccd0);
  jet.group.position.set(-L / 2 - 0.12, -0.12, 0);
  group.add(jet.group);
  navLights(group, h, 0, bt + 0.1);
  return { group, drives: [jet], L, B, hull: h, helm: { x: h.x(0.48) + 0.05, y: yd, z: 0.4 }, sit: { seat: 0.3, foot: 0.58 }, stand: false, seated: true, deckY: yd };
}

// balconies, cabin windows and a white band between decks, for the cruise
// ship's sides (uvs in metres: 6 m per bay, 2.9 m per deck)
let CRUISE_TEX = null;
function cruiseTex() {
  if (CRUISE_TEX) return CRUISE_TEX;
  const t = canvasTex(256, 128, (g, w, hh) => {
    g.fillStyle = '#f7f8fa';
    g.fillRect(0, 0, w, hh);
    // the glass doors and the balcony glass in front
    g.fillStyle = '#22394d';
    g.fillRect(18, 20, w - 36, 72);
    g.fillStyle = 'rgba(160,205,230,.55)';
    g.fillRect(18, 22, (w - 36) * 0.48, 66);
    g.fillStyle = '#e9edf1';
    g.fillRect(w / 2 - 3, 20, 6, 72);
    g.fillStyle = 'rgba(190,220,235,.45)';
    g.fillRect(8, 74, w - 16, 34);
    g.fillStyle = '#dfe3e7';
    g.fillRect(8, 72, w - 16, 4);
    g.fillRect(0, 0, 8, hh);
    g.fillRect(w - 8, 0, 8, hh);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  CRUISE_TEX = new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, metalness: 0.05, emissive: 0x000000 });
  return CRUISE_TEX;
}
// a box with its sides mapped in metres (top and bottom plain white)
function deckBox(w, hgt, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, hgt, d).translate(x, y, z);
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const nx = n.getX(i), ny = n.getY(i);
    if (Math.abs(ny) > 0.5) uv.setXY(i, 0.02, 0.02);
    else uv.setXY(i, (Math.abs(nx) > 0.5 ? p.getZ(i) : p.getX(i)) / 6, p.getY(i) / 2.9);
  }
  return g;
}

// A 150 m cruise ship: a white hull with a navy boot top and portholes, eight
// decks of balconies stepping down at the stern, a bridge with wings, a big
// raked funnel, orange lifeboats along both sides, and the pool deck on top
// with two pools, loungers and a water slide.
export function buildCruise(o = {}) {
  const L = 150, B = 22;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 6.5, rise: 2.4, D: 6, dead: 5, bs: 0.76, nose: 1.15, keelUp: 0.5, flare: 0.05, top: 0xf6f7f9, bottom: 0x8a2a22, stripe: 0x1d2a44, stripeV: [0.0, 0.2], rail: false });
  group.add(mesh(h.geo, hullMat(h)));
  const parts = [deckGeo(h, 0, 1, 0.3, 0xd9cdb5)];
  const F = h.sheerY(0.5) + 0.2;
  const deck = 2.9;
  const decks = [];
  // the superstructure: eight decks, stepping back at the stern
  for (let k = 0; k < 8; k++) {
    const aft = -66 + Math.max(0, k - 3) * 7;
    const fwd = 46 - Math.max(0, k - 5) * 6;
    const wid = B - 0.6 - (k > 6 ? 2 : 0);
    decks.push(deckBox(fwd - aft, deck, wid, (fwd + aft) / 2, F + deck * (k + 0.5), 0));
  }
  // the bridge and its wings, forward on the top deck
  decks.push(deckBox(9, deck, B + 4, 44, F + deck * 7.5, 0));
  group.add(mesh(merge(decks), cruiseTex()));
  // bridge windows
  const bw = mesh(merge([box(0.3, 1.4, B + 3.6, 48.6, F + deck * 7.6, 0, 0x14222c), box(8.6, 1.4, 0.3, 44, F + deck * 7.6, (B + 4) / 2 + 0.01, 0x14222c), box(8.6, 1.4, 0.3, 44, F + deck * 7.6, -(B + 4) / 2 - 0.01, 0x14222c)]), MAT.window);
  bw.userData.fpHide = true; // (from inside the bridge you look out through them)
  group.add(bw);
  // a curved glass front on the lower decks
  for (let k = 0; k < 6; k++) parts.push(tint(new THREE.CylinderGeometry((B - 0.6) / 2, (B - 0.6) / 2, deck - 0.05, 24, 1, false, 0, Math.PI).rotateY(0).translate(46, F + deck * (k + 0.5), 0), 0xf7f8fa));
  // portholes along the hull
  const holes = [];
  for (let x = -66; x < 56; x += 3.2) for (const zz of [-1, 1]) holes.push(box(1.0, 0.8, 0.1, x, 3.6, zz * (h.halfW(h.u ? h.u(x) : 0.5) + 0.02), 0x14222c));
  group.add(mesh(merge(holes), MAT.window));
  // lifeboats under the overhang of the fourth deck
  for (let x = -40; x <= 30; x += 10) for (const zz of [-1, 1]) {
    parts.push(soft(8.2, 2.4, 3.0, x, F + deck * 2.3, zz * (B / 2 - 1.2), 0xff7a1a, 1.0), soft(7, 0.9, 2.6, x, F + deck * 2.3 + 1.4, zz * (B / 2 - 1.2), 0xf6f7f9, 0.4));
  }
  // the funnel, raked back, with a navy cap and a red band
  const fx = -38, fy = F + deck * 8;
  parts.push(profile([[fx - 7, fy], [fx + 7, fy], [fx + 3, fy + 13], [fx - 9, fy + 13]], 8, 0, 0xf6f7f9, 0.8));
  parts.push(profile([[fx + 2.4, fy + 10.5], [fx + 3.6, fy + 10.5], [fx + 3, fy + 13], [fx - 9, fy + 13], [fx - 8.6, fy + 10.5]], 8.1, 0, 0x1d2a44, 0.6));
  parts.push(profile([[fx + 3.6, fy + 8], [fx + 4.4, fy + 8], [fx + 3.8, fy + 10.2], [fx - 8.5, fy + 10.2], [fx - 8.3, fy + 8]], 8.15, 0, 0xc9262c, 0.4));
  // the pool deck: two pools, loungers, a water slide, a mast on the bridge
  const top = F + deck * 8;
  parts.push(box(22, 0.25, 9, -8, top + 0.13, 0, 0x2fb6d6), box(12, 0.25, 7, 18, top + 0.13, 0, 0x2fb6d6), box(26, 0.12, 13, -8, top + 0.04, 0, 0xc9b48f), box(16, 0.12, 11, 18, top + 0.04, 0, 0xc9b48f));
  for (let x = -22; x <= 28; x += 2.6) for (const zz of [-8.2, 8.2]) parts.push(box(1.9, 0.35, 0.8, x, top + 0.3, zz, 0xf6f7f9));
  {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = i * 0.32, r = 3.2;
      pts.push(new THREE.Vector3(-54 + Math.cos(a) * r, top + 12 - i * 0.29, Math.sin(a) * r));
    }
    parts.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.55, 10, false), 0xf2c14e));
    parts.push(cyl(0.4, 0.4, 12, -54, top + 6, 0, 0xd9dde1, 8), box(4, 0.4, 4, -54, top + 12.2, 0, 0xd9dde1));
  }
  parts.push(cyl(0.35, 0.5, 9, 42, top + deck + 4.5, 0, 0xd9dde1, 8), box(0.3, 0.3, 6, 42, top + deck + 7.5, 0, 0xd9dde1));
  group.add(mesh(merge(parts), MAT.solid));
  // the name on the bow
  const name = canvasTex(1024, 128, (g, w, hh) => {
    g.fillStyle = 'rgba(0,0,0,0)';
    g.clearRect(0, 0, w, hh);
    g.fillStyle = '#1d2a44';
    g.font = 'italic 800 92px Georgia, serif';
    g.textAlign = 'center';
    g.fillText(o.name ?? 'AURORA STAR', w / 2, 96);
  });
  for (const zz of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(22, 2.75), new THREE.MeshStandardMaterial({ map: name, transparent: true, roughness: 0.5 }));
    const u = 0.84;
    m.position.set(h.x(u), h.sheerY(u) - 1.6, zz * (h.halfW(u) + 0.08));
    m.rotation.y = zz > 0 ? 0 : Math.PI;
    group.add(m);
  }
  // twin azimuth pods under the stern, each with a pulling prop
  const drives = [];
  for (const zz of [-4.5, 4.5]) {
    const pd = pod({ color: 0x2b2f33, size: 3.6, hand: zz < 0 ? -1 : 1 });
    pd.group.position.set(-L / 2 + 10, -6 + Math.abs(zz) * Math.tan(5 * DEG), zz);
    group.add(pd.group);
    drives.push(pd);
  }
  navLights(group, h, 0, top + deck + 9);
  return { group, drives, L, B, hull: h, helm: { x: 47.0, y: F + deck * 7, z: 0 }, wheel: { x: 47.5, y: F + deck * 7 + 1.0 }, stand: true, deckY: F + deck * 7, mat: cruiseTex() };
}

// a harbour tug: a short, beamy black and red hull ringed with tyre fenders,
// a tall wheelhouse with windows all round, a mast and a towing hook aft
export function buildTug() {
  const L = 24, B = 8;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 2.2, rise: 1.2, D: 3, dead: 10, bs: 0.6, nose: 0.9, top: 0x1b1f24, bottom: 0x8a2a22, stripe: 0xc9262c, stripeV: [0.78, 0.92], rail: false });
  group.add(mesh(h.geo, hullMat(h)));
  const y0 = h.sheerY(0.5);
  const parts = [deckGeo(h, 0, 1, 0.1, 0x5a5f63), soft(9, 3, 6.4, 1.5, y0 + 1.5, 0, 0xf1f1ee, 0.3), soft(6, 2.6, 5.6, 2.5, y0 + 4.3, 0, 0xf1f1ee, 0.25), soft(6.6, 0.4, 6.2, 2.5, y0 + 5.8, 0, 0xc9262c, 0.1), cyl(0.9, 1.1, 4, -1.5, y0 + 6.2, 0, 0xc9262c, 12), cyl(0.95, 0.95, 0.6, -1.5, y0 + 8.4, 0, 0x1b1f24, 12), cyl(0.15, 0.15, 6, 3.5, y0 + 8.5, 0, 0xd9dde1, 8), box(1.4, 1.4, 1.4, -7, y0 + 0.9, 0, 0x2b2f33)];
  // tyre fenders all round
  for (let u = 0.06; u < 0.95; u += 0.06) for (const sd of [-1, 1]) parts.push(tint(new THREE.TorusGeometry(0.5, 0.22, 8, 14).rotateY(Math.PI / 2).translate(h.x(u), h.sheerY(u) - 0.9, sd * (h.halfW(u) + 0.15)), 0x15171a));
  group.add(mesh(merge(parts), MAT.solid));
  group.add(mesh(merge([box(5.7, 1.1, 5.65, 2.5, y0 + 4.6, 0, 0x14222c), box(8.7, 1, 6.45, 1.5, y0 + 2, 0, 0x14222c)]), MAT.window));
  navLights(group, h, 0, y0 + 11.5);
  return { group, drives: [], L, B, hull: h };
}

// ------------------------------------------------------------------ the tinny
// Pressed aluminium sides: the swages running fore and aft, the ribs' rivet
// lines, a few years of scuffs, and its name toward the bow.
function tinTex(cw) {
  const key = 'tin|' + cw.hull + '|' + cw.accent;
  if (STRIPES.has(key)) return STRIPES.get(key);
  const W = 1024, H = 256;
  const base = col(cw.hull);
  const bare = base.getHSL({}).l > 0.45;
  const t = canvasTex(W, H, (g) => {
    g.fillStyle = '#' + base.getHexString();
    g.fillRect(0, 0, W, H);
    // the sheet is never quite one shade
    for (let i = 0; i < 90; i++) {
      const x = (i * 397) % W, w = 30 + ((i * 53) % 120);
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
      g.fillRect(x, 0, w, H - 14);
    }
    // swages: a rolled edge catching the light, its shadow under it
    for (const v of [0.24, 0.46, 0.68, 0.88]) {
      const y = H * (1 - v);
      const gr = g.createLinearGradient(0, y - 9, 0, y + 11);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.35, bare ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.28)');
      gr.addColorStop(0.55, 'rgba(0,0,0,0.12)');
      gr.addColorStop(0.8, bare ? 'rgba(20,26,32,0.55)' : 'rgba(0,0,0,0.55)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, y - 9, W, 20);
    }
    // the ribs behind it, riveted through
    for (let i = 1; i < 10; i++) {
      const x = (W * i) / 10;
      for (let y = 12; y < H - 16; y += 15) {
        g.fillStyle = 'rgba(0,0,0,0.34)';
        g.fillRect(x + 1, y + 1, 4, 4);
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.fillRect(x, y, 3, 3);
      }
    }
    // scuffs from jetties and boat ramps
    g.strokeStyle = bare ? 'rgba(40,46,52,0.3)' : 'rgba(210,215,220,0.24)';
    for (let i = 0; i < 26; i++) {
      const x = (i * 211) % W, y = H * 0.55 + ((i * 67) % (H * 0.42));
      g.lineWidth = 1 + (i % 2);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 20 + ((i * 31) % 70), y - 4 + ((i * 13) % 9));
      g.stroke();
    }
    // the name, and a painted flash along the top strake
    g.fillStyle = '#' + col(cw.accent).getHexString();
    g.fillRect(0, 2, W, 9);
    g.font = 'italic 900 74px Arial, sans-serif';
    g.textAlign = 'center';
    g.lineWidth = 7;
    g.strokeStyle = bare ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.6)';
    for (const x of [W * 0.62]) {
      g.strokeText('BASHER', x, 152);
      g.fillText('BASHER', x, 152);
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  STRIPES.set(key, t);
  return t;
}
// A 13 ft pressed-tin runabout: open from the transom to a little foredeck,
// three thwarts across it, a 40 on the back steered by its tiller, a fuel tank
// and an esky strapped down.
// a panel right across the hull at u, from y0 up to y1, cut to its shape
function bulkhead(h, u, thick, y0, y1, k, c) {
  const g = box(thick, y1 - y0, 2, h.x(u), (y0 + y1) / 2, 0, c);
  const p = g.attributes.position, mid = (y0 + y1) / 2;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sign(p.getZ(i)) * (h.at(u, p.getY(i) > mid ? y1 : y0) * k - 0.004));
  return g;
}

export function buildTinny(o = {}) {
  const cw = o.cw || { hull: 0xb9bfc4, deck: 0x9aa1a6, accent: 0x2f6fd0, seat: 0x2a2e33, trim: 0xd9dde0 };
  const L = 4.0, B = 1.58, F = 0.42;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F, rise: 0.25, D: 0.16, dead: 10, bs: 0.46, nose: 0.86, keelUp: 0.6, flare: 0.1, top: 0xffffff, bottom: 0xf2f4f5, transom: 0xffffff, rail: false });
  const bare = col(cw.hull).getHSL({}).l > 0.45;
  const hm = new THREE.MeshStandardMaterial({ vertexColors: true, map: tinTex(cw), roughness: bare ? 0.36 : 0.5, metalness: bare ? 0.62 : 0.15, side: THREE.DoubleSide });
  group.add(mesh(h.geo, hm));
  const tin = cw.deck, dark = 0x1b1e21, edge = bare ? 0xdde1e4 : cw.trim;
  const uB = 0.86; // the foredeck starts here
  const depth = 0.4, gw = 0.045;
  const parts = [cockpitGeo(h, 0.012, uB, depth, gw, tin, edge, tin)];
  const fy = (u) => h.sheerY(u) - depth; // the floor
  // a rolled gunwale all the way round
  for (const s of [1, -1]) for (let i = 0; i < 20; i++) {
    const a = i / 20, b2 = (i + 1) / 20;
    parts.push(tube([h.x(a), h.sheerY(a) + 0.004, s * h.halfW(a)], [h.x(b2), h.sheerY(b2) + 0.004, s * h.halfW(b2)], 0.022, edge, 7));
  }
  // the ribs up each side and across the floor
  for (let u = 0.1; u < uB - 0.03; u += 0.095) {
    const w = h.halfW(u) - gw;
    parts.push(box(0.035, 0.022, w * 2, h.x(u), fy(u) + 0.011, 0, edge));
    for (const s of [1, -1]) parts.push(box(0.035, depth, 0.02, h.x(u), fy(u) + depth / 2, s * (w - 0.008), edge));
  }
  // the transom: a doubler where the motor clamps on, its cap and two knees
  parts.push(box(0.03, 0.44, B * 0.96, -L / 2 + 0.03, 0.2, 0, tin), box(0.05, 0.34, 0.5, -L / 2 + 0.05, 0.24, 0, dark), box(0.075, 0.028, B * 0.99, -L / 2 + 0.02, F + 0.006, 0, edge));
  for (const s of [1, -1]) parts.push(box(0.2, 0.026, 0.16, -L / 2 + 0.12, F - 0.004, s * (B / 2 - 0.1), edge));
  // the foredeck, its bulkhead, a bow eye and a cleat
  parts.push(deckGeo(h, uB, 0.998, 0.02, edge));
  parts.push(bulkhead(h, uB, 0.025, fy(uB), h.sheerY(uB), 0.97, tin));
  parts.push(tint(new THREE.TorusGeometry(0.05, 0.014, 6, 14).translate(h.x(0.985), h.sheerY(0.98) - 0.12, 0), 0x8b9196));
  parts.push(tube([h.x(0.92) - 0.07, h.sheerY(0.92) + 0.06, 0], [h.x(0.92) + 0.07, h.sheerY(0.92) + 0.06, 0], 0.012, 0x8b9196, 6), box(0.03, 0.05, 0.03, h.x(0.92), h.sheerY(0.92) + 0.03, 0, 0x8b9196));
  // the thwarts: folded sheet with a lip down each edge, a post under the middle
  const bench = (u, wid, top) => {
    const w = h.halfW(u) - gw - 0.004, x = h.x(u);
    parts.push(box(wid, 0.022, w * 2, x, top, 0, edge));
    for (const s of [1, -1]) parts.push(box(0.018, 0.06, w * 2, x + s * (wid / 2), top - 0.028, 0, edge));
    parts.push(box(wid * 0.7, top - fy(u), 0.05, x, fy(u) + (top - fy(u)) / 2, 0, tin));
    return x;
  };
  const xAft = bench(0.165, 0.32, 0.31);
  bench(0.47, 0.27, 0.32);
  bench(0.73, 0.25, 0.37);
  group.add(mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: bare ? 0.55 : 0.4, side: THREE.DoubleSide })));
  // what lives in it: a pad on the driver's seat, the fuel tank and its line,
  // an esky, a rope on the bow, all tied down
  const gear = [];
  gear.push(soft(0.3, 0.05, 0.44, xAft, 0.345, 0.3, cw.seat, 0.022));
  gear.push(soft(0.44, 0.22, 0.28, -0.72, 0.14, -0.42, 0xc42a1c, 0.045), cyl(0.035, 0.035, 0.05, -0.62, 0.27, -0.42, dark, 10), box(0.05, 0.225, 0.29, -0.82, 0.142, -0.42, dark));
  gear.push(tube([-0.92, 0.2, -0.42], [-1.72, 0.06, -0.3], 0.012, dark, 6), tube([-1.72, 0.06, -0.3], [-1.93, 0.36, -0.12], 0.012, dark, 6));
  gear.push(soft(0.34, 0.26, 0.5, 0.42, 0.19, 0.1, 0xeef1f2, 0.03), soft(0.35, 0.07, 0.51, 0.42, 0.345, 0.1, cw.accent, 0.025), box(0.36, 0.34, 0.035, 0.42, 0.212, 0.24, dark), box(0.36, 0.34, 0.035, 0.42, 0.212, -0.04, dark));
  for (let k = 0; k < 3; k++) gear.push(tint(new THREE.TorusGeometry(0.11 - k * 0.008, 0.013, 6, 18).rotateX(Math.PI / 2).translate(1.1, fy(0.79) + 0.02 + k * 0.022, 0.02), 0xe9dfb8));
  group.add(mesh(merge(gear), MAT.solid));
  // the motor: small, steered by the arm in the driver's left hand
  const d = outboard({ size: 0.58, shaft: 0.92, cowl: 0x15171a, lower: 0x24282c, hp: '40', type: '2-STROKE', accent: '#' + col(cw.accent).getHexString(), ink: '#f2f4f5' });
  d.group.position.set(-L / 2 - 0.03, F - 0.01, 0);
  group.add(d.group);
  const arm = [tube([0.0, 0.3, 0], [0.34, 0.34, 0], 0.05, 0x24282c, 10), tube([0.3, 0.335, 0], [0.72, 0.43, 0], 0.034, 0x24282c, 10), tube([0.7, 0.425, 0], [0.98, 0.488, 0], 0.044, 0x0c0d0e, 12), box(0.02, 0.05, 0.05, 0.71, 0.428, 0, 0xc42a1c)];
  d.steer.add(mesh(merge(arm), MAT.dark || MAT.soft));
  const tiller = new THREE.Object3D();
  tiller.position.set(0.86, 0.46, 0);
  d.steer.add(tiller);
  // the driver's other hand: on the gunwale beside them
  const rail = new THREE.Object3D();
  rail.position.set(xAft + 0.34, h.sheerY(0.25) + 0.03, h.halfW(0.25) - 0.02);
  group.add(rail);
  const anchors = {
    seat: [xAft - 0.02, 0.45, 0.3],
    footL: [xAft + 0.72, 0.05, 0.12], footR: [xAft + 0.7, 0.05, 0.44],
  };
  return { group, drives: [d], L, B, hull: h, helm: { x: xAft, y: 0.02, z: 0.3 }, stand: false, seated: true, deckY: 0.02, tiller, rail, anchors, sink: 0.05 };
}

// The other tinny: a 14 ft plate-and-pressed runabout the way they come off the
// trailer at any boat ramp. Bright bare alloy, five long pressed strakes, thick
// square gunwales, a cut-down transom with a boarding step, bent-tube rails, a
// carpeted casting deck up front and a quiet 15 with a tiller on the back.
function alloyTex(cw, bump) {
  const key = 'alloy|' + bump + '|' + (bump ? '' : cw.hull + '|' + cw.accent + '|' + cw.trim);
  if (STRIPES.has(key)) return STRIPES.get(key);
  const W = 2048, H = 512, S = H / 2;
  const base = col(cw.hull), bare = base.getHSL({}).l > 0.45;
  const strakes = [0.1, 0.235, 0.37, 0.5, 0.62];
  const t = canvasTex(W, H, (g) => {
    g.fillStyle = bump ? '#808080' : '#' + base.getHexString();
    g.fillRect(0, 0, W, H);
    for (const port of [false, true]) {
      // (as you look at that side: the bow to the right to starboard, to the
      // left to port)
      const X = (u) => (port ? 1 - u : u) * W;
      const Y = (v) => (port ? H - (0.03 + 0.46 * v) * H : H - (0.52 + 0.47 * v) * H);
      if (bump) {
        // (each strip laps over the one under it: a step down, then flat)
        for (const v of strakes) {
          const y = Y(v), gr = g.createLinearGradient(0, y - 22, 0, y + 5);
          gr.addColorStop(0, '#808080');
          gr.addColorStop(0.8, '#c8c8c8');
          gr.addColorStop(1, '#808080');
          g.fillStyle = gr;
          g.fillRect(0, y - 22, W, 27);
        }
        continue;
      }
      // the sheet: rolled lengthwise, never quite one shade
      for (let i = 0; i < 150; i++) {
        const u = ((i * 0.6180339) % 1) * 1.1 - 0.1, v = (i * 0.7548776) % 1, w = 0.06 + ((i * 0.569) % 1) * 0.3;
        g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(30,26,20,0.045)';
        g.fillRect(Math.min(X(u), X(u + w)), Y(v), w * W, 2 + (i % 3) * 2);
      }
      for (let i = 0; i < 12; i++) {
        const x = X((i + 0.5) / 12), gr = g.createLinearGradient(x - 90, 0, x + 90, 0);
        const c = i % 2 ? '255,255,255' : '40,34,26';
        gr.addColorStop(0, `rgba(${c},0)`);
        gr.addColorStop(0.5, `rgba(${c},${bare ? 0.1 : 0.05})`);
        gr.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = gr;
        g.fillRect(x - 90, Y(1), 180, S);
      }
      // each strake's shadow, and a little grime along it
      for (const v of strakes) {
        const y = Y(v), gr = g.createLinearGradient(0, y - 7, 0, y + 14);
        gr.addColorStop(0, 'rgba(255,255,255,0)');
        gr.addColorStop(0.3, bare ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.2)');
        gr.addColorStop(0.42, 'rgba(24,22,18,0.42)');
        gr.addColorStop(1, 'rgba(24,22,18,0)');
        g.fillStyle = gr;
        g.fillRect(0, y - 7, W, 21);
      }
      // the model, stencilled on forward
      const ink = bare ? '#141414' : '#eef0f1';
      const c = document.createElement('canvas');
      c.width = 680;
      c.height = 90;
      const q = c.getContext('2d');
      q.font = '900 76px "Times New Roman", Times, serif';
      q.textBaseline = 'middle';
      q.fillStyle = ink;
      let x = 6;
      for (const ch of '430 LARRIKIN') {
        const cwid = q.measureText(ch).width;
        q.fillText(ch, x, 47);
        // (the bridges that hold a stencil together)
        if (ch !== ' ') {
          q.globalCompositeOperation = 'destination-out';
          if ('ILK'.includes(ch)) q.fillRect(x, 45, cwid, 4);
          else q.fillRect(x + cwid * 0.5 - 2, 0, 4.5, 90);
          q.globalCompositeOperation = 'source-over';
        }
        x += cwid + 2;
      }
      g.drawImage(c, 0, 0, x, 90, X(0.645) - x / 2, Y(0.79) - 45, x, 90);
      // the maker's sticker, back by the stern
      g.save();
      g.translate(X(0.125), Y(0.8));
      g.transform(1, 0, -0.18, 1, 0, 0);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(-124, -34, 252, 72);
      g.fillStyle = '#c9ced2';
      g.fillRect(-126, -37, 252, 72);
      const gr = g.createLinearGradient(0, -31, 0, 30);
      gr.addColorStop(0, '#e2322a');
      gr.addColorStop(1, '#b3130f');
      g.fillStyle = gr;
      g.fillRect(-119, -30, 238, 58);
      g.font = 'italic 900 41px Arial Black, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 6;
      g.strokeStyle = '#5c0906';
      g.strokeText(MAKER, 0, 1, 222);
      g.fillStyle = '#ffffff';
      g.fillText(MAKER, 0, 1, 222);
      g.restore();
      // its registration, small, at the bow
      g.fillStyle = ink;
      g.font = '700 30px Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('JR 430', X(0.835), Y(0.8));
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  if (bump) t.colorSpace = THREE.NoColorSpace;
  STRIPES.set(key, t);
  return t;
}
export function buildLarrikin(o = {}) {
  const cw = o.cw || { hull: 0xbdbab2, deck: 0xb3b0a8, accent: 0xd3261d, seat: 0x34383c, trim: 0xd9d8d3 };
  const L = 4.3, B = 1.84, F = 0.5;
  const group = new THREE.Group();
  const cut = 0.15, well = 0.42; // the transom's cut-down middle
  const h = hullGeo({ L, B, F, rise: 0.36, D: 0.17, dead: 11, bs: 0.4, nose: 0.8, keelUp: 0.56, flare: 0.17, top: 0xffffff, bottom: 0xf6f4ef, transom: 0xf1efe9, rail: false, sides: true, notch: [well, cut] });
  const bare = col(cw.hull).getHSL({}).l > 0.45;
  const metal = (r, m) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: r, metalness: m, side: THREE.DoubleSide });
  const hm = metal(bare ? 0.34 : 0.42, bare ? 0.72 : 0.2);
  hm.map = alloyTex(cw, false);
  hm.bumpMap = alloyTex(cw, true);
  hm.bumpScale = 2.4;
  group.add(mesh(h.geo, hm));
  const tin = bare ? cw.deck : 0xaeb1b2, edge = bare ? 0xcac7bf : cw.trim, tube0 = 0xd9dadb, dark = 0x1b1e21;
  const carpet = 0x33363b;
  const depth = 0.47, gw = 0.055;
  const uB = 0.845, uC = 0.6; // the bow bulkhead; the casting deck starts
  const fy = (u) => h.sheerY(u) - depth;
  const cd = 0.2; // (how far the casting deck is below the gunwale)
  const parts = [cockpitGeo(h, 0.012, uC, depth, gw, tin, edge, tin), cockpitGeo(h, uC, uB, cd, gw, tin, edge, carpet)];
  // the gunwale: a thick square capping, rolled over at its outside edge
  for (const s of [1, -1]) for (let i = 0; i < 26; i++) {
    const a = i / 26, b2 = (i + 1) / 26;
    for (const [dy, dw, r] of [[0.004, 0.004, 0.026], [-0.032, 0.006, 0.02], [0.012, -0.05, 0.015]]) {
      if (dw < 0 && b2 > 0.94) continue;
      parts.push(tube([h.x(a), h.sheerY(a) + dy, s * Math.max(0, h.halfW(a) + dw)], [h.x(b2), h.sheerY(b2) + dy, s * Math.max(0, h.halfW(b2) + dw)], r, edge, 7));
    }
  }
  // wide pressed ribs up the sides, a rail along the lining
  for (let u = 0.15; u < uB - 0.02; u += 0.105) {
    for (const s of [1, -1]) {
      const w = h.halfW(u) - gw, w2 = h.halfW(u + 0.016) - gw;
      const ang = Math.atan2((w2 - w) * s, 0.016 * L), dp = u < uC ? depth : cd;
      parts.push(tint(soft(0.085, dp - 0.02, 0.045, 0, 0, 0, edge, 0.018).rotateY(-ang).translate(h.x(u), h.sheerY(u) - dp / 2, s * (w - 0.012)), edge));
    }
  }
  // the floor: a checker-plate sheet with its bearers under it
  for (let u = 0.12; u < uC; u += 0.06) parts.push(box(0.018, 0.01, (h.halfW(u) - gw) * 2 - 0.05, h.x(u), fy(u) + 0.006, 0, bare ? 0xa09e97 : 0x9a9d9f));
  // the transom: two full-height quarters with lids, the cut-down middle, and
  // a well in front of the motor
  const qx = -L / 2 + 0.17, qw = h.halfW(0.03) - well;
  for (const s of [1, -1]) {
    parts.push(box(0.34, F - 0.03, qw - 0.02, qx, F / 2, s * (well + qw / 2), tin));
    parts.push(soft(0.37, 0.03, qw + 0.02, qx, F + 0.008, s * (well + qw / 2), edge, 0.012));
  }
  parts.push(box(0.05, 0.42, well * 2, -L / 2 + 0.03, F - cut - 0.2, 0, tin), box(0.075, 0.03, well * 2, -L / 2 + 0.028, F - cut, 0, edge));
  parts.push(box(0.28, 0.02, well * 2, -L / 2 + 0.19, F - 0.33, 0, tin), box(0.02, 0.3, well * 2, -L / 2 + 0.33, F - 0.38, 0, tin));
  // the boarding step on the port side
  parts.push(soft(0.24, 0.035, 0.36, -L / 2 - 0.12, 0.05, -0.64, edge, 0.012));
  for (const z of [-0.5, -0.78]) parts.push(profileBracket(-L / 2, 0.04, z, edge));
  // the foredeck, its cleat, the bow eye
  parts.push(deckGeo(h, uB, 0.998, 0.025, edge));
  parts.push(tint(new THREE.TorusGeometry(0.045, 0.013, 6, 14).translate(h.x(0.965), h.sheerY(0.97) - 0.2, 0), 0x8b9196));
  // the thwarts: folded sheet with a lip down each edge
  const bench = (u, wid, top) => {
    const w = h.halfW(u) - gw - 0.004, x = h.x(u);
    parts.push(soft(wid, 0.03, w * 2, x, top - 0.004, 0, edge, 0.01));
    for (const s of [1, -1]) parts.push(box(0.018, 0.08, w * 2, x + s * (wid / 2 - 0.006), top - 0.045, 0, edge));
    parts.push(box(wid * 0.72, top - fy(u), 0.06, x, fy(u) + (top - fy(u)) / 2, 0, tin));
    return x;
  };
  const xAft = bench(0.2, 0.34, 0.33);
  bench(0.45, 0.3, 0.35);
  // the casting deck's step up
  parts.push(box(0.025, h.sheerY(uC) - cd - fy(uC), (h.halfW(uC) - gw) * 2, h.x(uC), (h.sheerY(uC) - cd + fy(uC)) / 2, 0, tin));
  group.add(mesh(merge(parts), metal(0.38, bare ? 0.7 : 0.5)));
  // carpet: the casting deck, and the bulkhead at the bow
  const cp = [];
  {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = lerp(uC, uB, i / n), b2 = lerp(uC, uB, (i + 1) / n), xa = h.x(a), xb = h.x(b2);
      const wa = h.halfW(a) - gw + 0.004, wb = h.halfW(b2) - gw + 0.004, ya = h.sheerY(a) - cd + 0.006, yb = h.sheerY(b2) - cd + 0.006;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([xa, ya, -wa, xa, ya, wa, xb, yb, -wb, xb, yb, -wb, xa, ya, wa, xb, yb, wb], 3));
      g.computeVertexNormals();
      cp.push(tint(g, carpet));
    }
    cp.push(bulkhead(h, uB, 0.03, h.sheerY(uB) - cd - 0.02, h.sheerY(uB) + 0.01, 0.975, carpet));
    cp.push(box(0.05, 0.03, (h.halfW(uC) - gw) * 2, h.x(uC), h.sheerY(uC) - cd - 0.01, 0, carpet));
    // a hatch in the deck, with its latch
    cp.push(box(0.36, 0.008, 0.46, h.x(0.71), h.sheerY(0.71) - cd + 0.012, 0, 0x2b2e32));
  }
  group.add(mesh(merge(cp), MAT.soft));
  // bent tube: a rail each side of the bow, the split one at the stem, grab
  // rails amidships and by the stern, and the ladder rail down to the step
  const rails = [];
  const rail = (pts, r = 0.0135) => rails.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.18), pts.length * 7, r, 7), tube0));
  const on = (u, inn, up, s) => [h.x(u), h.sheerY(u) + up, s * Math.max(0.02, h.halfW(u) - inn)];
  for (const s of [1, -1]) {
    rail([on(0.7, 0.03, 0, s), on(0.712, 0.03, 0.1, s), on(0.735, 0.035, 0.125, s), on(0.82, 0.04, 0.13, s), on(0.9, 0.045, 0.125, s), on(0.915, 0.045, 0.09, s), on(0.92, 0.045, 0, s)]);
    rail([on(0.935, 0.03, 0, s), on(0.945, 0.03, 0.11, s), on(0.96, 0.025, 0.135, s), on(0.985, 0.02, 0.12, s), on(0.992, 0.0, 0.0, s)]);
    rail([on(0.33, 0.03, 0, s), on(0.337, 0.03, 0.06, s), on(0.35, 0.03, 0.08, s), on(0.42, 0.03, 0.08, s), on(0.433, 0.03, 0.06, s), on(0.44, 0.03, 0, s)]);
  }
  rail([on(0.1, 0.05, 0, -1), on(0.103, 0.05, 0.07, -1), on(0.11, 0.05, 0.1, -1), on(0.02, 0.05, 0.1, -1), on(0.008, 0.05, 0.07, -1), on(0.004, 0.05, 0, -1)]);
  rail([[-L / 2 + 0.02, F + 0.01, -0.8], [-L / 2 - 0.05, F + 0.0, -0.8], [-L / 2 - 0.09, F - 0.06, -0.8], [-L / 2 - 0.2, 0.1, -0.8], [-L / 2 - 0.21, 0.05, -0.8]]);
  const uK = 0.9;
  rails.push(tube([h.x(uK) - 0.08, h.sheerY(uK) + 0.075, 0], [h.x(uK) + 0.08, h.sheerY(uK) + 0.075, 0], 0.013, tube0, 7), cyl(0.014, 0.02, 0.05, h.x(uK) - 0.03, h.sheerY(uK) + 0.045, 0, tube0, 8), cyl(0.014, 0.02, 0.05, h.x(uK) + 0.03, h.sheerY(uK) + 0.045, 0, tube0, 8));
  group.add(mesh(merge(rails), MAT.metal));
  // what lives in it: the driver's pad, the fuel tank and its line
  const gear = [];
  gear.push(soft(0.32, 0.045, 0.46, xAft, 0.355, 0.3, cw.seat, 0.02));
  gear.push(soft(0.42, 0.2, 0.28, -0.98, fy(0.27) + 0.12, -0.44, 0xc42a1c, 0.045), cyl(0.035, 0.035, 0.05, -0.9, fy(0.27) + 0.24, -0.44, dark, 10), box(0.05, 0.205, 0.29, -1.08, fy(0.27) + 0.122, -0.44, dark));
  gear.push(tube([-1.18, 0.2, -0.4], [-1.86, 0.2, -0.3], 0.012, dark, 6), tube([-1.86, 0.2, -0.3], [-2.1, 0.4, -0.12], 0.012, dark, 6));
  group.add(mesh(merge(gear), MAT.solid));
  // the motor: a quiet little four-stroke in silver, steered by its tiller
  const d = outboard({ size: 0.56, shaft: 0.86, cowl: 0x727b84, lower: 0x68717a, hp: '15', type: MAKER, style: 'four', accent: '#15181b', ink: '#111417' });
  d.group.position.set(-L / 2 - 0.03, F - cut + 0.03, 0);
  group.add(d.group);
  const arm = [tube([0.0, 0.3, 0], [0.34, 0.36, 0], 0.045, 0x24282c, 10), tube([0.3, 0.352, 0], [0.76, 0.5, 0], 0.032, 0x24282c, 10), tube([0.74, 0.494, 0], [1.04, 0.588, 0], 0.043, 0x0c0d0e, 12), box(0.02, 0.05, 0.05, 0.75, 0.497, 0, 0xc42a1c), soft(0.16, 0.2, 0.05, -0.1, 0.12, 0.3, 0x1b1e21, 0.02)];
  d.steer.add(mesh(merge(arm), MAT.dark || MAT.soft));
  const tiller = new THREE.Object3D();
  tiller.position.set(0.92, 0.56, 0);
  d.steer.add(tiller);
  const hand = new THREE.Object3D();
  hand.position.set(xAft + 0.36, h.sheerY(0.29) + 0.035, h.halfW(0.29) - 0.03);
  group.add(hand);
  const anchors = {
    seat: [xAft - 0.02, 0.435, 0.3],
    footL: [xAft + 0.72, 0.07, 0.12], footR: [xAft + 0.7, 0.07, 0.44],
  };
  return { group, drives: [d], L, B, hull: h, helm: { x: xAft, y: 0.03, z: 0.3 }, stand: false, seated: true, deckY: 0.03, tiller, rail: hand, anchors, sink: 0.05 };
}
// a little gusset under a step
function profileBracket(x, y, z, c) {
  const g = new THREE.BufferGeometry();
  const w = 0.008, p = [[x, y - 0.16], [x, y], [x - 0.2, y]];
  const v = [];
  for (const s of [w, -w]) v.push(...p.flatMap(([a, b]) => [a, b, z + s]));
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex([0, 1, 2, 3, 5, 4, 0, 2, 3, 3, 2, 5]);
  g.computeVertexNormals();
  return tint(g, c);
}

// ------------------------------------------------------------------ the king tinny
// What plate alloy looks like when somebody has spent real money on it: the
// colourway's paint (matte black, mostly), three torn slashes of colour
// running back from the bow, the name in letters a foot high under a crown,
// and what is hung on the back, on the quarter.
function kingTex(cw) {
  const key = 'king|' + cw.hull + '|' + cw.accent;
  if (STRIPES.has(key)) return STRIPES.get(key);
  const W = 2048, H = 512, S = H / 2;
  const base = col(cw.hull), l = base.getHSL({}).l;
  const dark = l < 0.3, bare = !dark && l < 0.82;
  const acc = '#' + col(cw.accent).getHexString();
  const ink = dark ? '#f1f3f4' : '#121416';
  const t = canvasTex(W, H, (g) => {
    g.fillStyle = '#' + base.getHexString();
    g.fillRect(0, 0, W, H);
    for (const port of [false, true]) {
      // (as you look at that side: the bow to the right to starboard, to the
      // left to port)
      const X = (u) => (port ? 1 - u : u) * W;
      const Y = (v) => (port ? H - (0.03 + 0.46 * v) * H : H - (0.52 + 0.47 * v) * H);
      g.save();
      g.beginPath();
      g.rect(0, Y(1), W, Y(0) - Y(1));
      g.clip();
      // the sheet: brushed lengthwise if it is bare, a matte coat that is not
      // quite even if it is painted
      for (let i = 0; i < (bare ? 170 : 60); i++) {
        const u = ((i * 0.6180339) % 1) * 1.1 - 0.1, v = (i * 0.7548776) % 1, w = 0.06 + ((i * 0.569) % 1) * 0.3;
        g.fillStyle = i % 2 ? `rgba(255,255,255,${bare ? 0.06 : 0.022})` : `rgba(10,12,14,${bare ? 0.05 : 0.03})`;
        g.fillRect(Math.min(X(u), X(u + w)), Y(v), w * W, bare ? 2 + (i % 3) * 2 : 10 + (i % 4) * 9);
      }
      // the welded seams between the plates, hardly there
      for (const u of [0.31, 0.63]) {
        g.fillStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.1)';
        g.fillRect(X(u) - 2, Y(1), 4, S);
      }
      // three slashes back from the bow, each thinning to a point
      const slash = (k, fill, dv) => {
        const v0 = 0.08 + 0.26 * k + dv, th = 0.2, tail = 0.36 + 0.1 * k, vt = 0.05 + 0.09 * k + dv;
        g.fillStyle = fill;
        g.beginPath();
        g.moveTo(X(1.0), Y(v0 + th));
        g.bezierCurveTo(X(0.86), Y(v0 + th * 0.9), X(tail + 0.2), Y(vt + 0.1), X(tail), Y(vt));
        g.bezierCurveTo(X(tail + 0.24), Y(vt + 0.01), X(0.88), Y(v0 + 0.02), X(1.0), Y(v0));
        g.closePath();
        g.fill();
      };
      for (let k = 0; k < 3; k++) slash(k, dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.3)', -0.018);
      for (let k = 0; k < 3; k++) slash(k, acc, 0);
      // a fine line of the colour under the gunwale, and one along the chine
      g.fillStyle = acc;
      g.fillRect(0, Y(0.955), W, 5);
      g.fillStyle = dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.28)';
      g.fillRect(0, Y(0.06), W, 3);
      // the name, and the crown over its first letter
      g.save();
      g.translate(X(0.45), Y(0.47));
      g.transform(1, 0, -0.2, 1, 0, 0);
      g.font = '900 100px Arial Black, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.fillStyle = acc;
      g.fillText('KING BASHER', 7, 7);
      g.lineWidth = 9;
      g.strokeStyle = dark ? '#0b0c0d' : '#f4f5f6';
      g.strokeText('KING BASHER', 0, 0);
      g.fillStyle = ink;
      g.fillText('KING BASHER', 0, 0);
      const wName = g.measureText('KING BASHER').width;
      g.translate(-wName / 2 + 34, -64);
      g.fillStyle = acc;
      g.beginPath();
      for (const [x, y] of [[-34, 14], [-40, -16], [-21, 0], [-11, -22], [0, 0], [11, -22], [21, 0], [40, -16], [34, 14]]) g.lineTo(x, y);
      g.closePath();
      g.fill();
      g.fillRect(-34, 18, 68, 7);
      g.restore();
      // what is on the back of it
      g.save();
      g.translate(X(0.1), Y(0.5));
      g.transform(1, 0, -0.2, 1, 0, 0);
      g.strokeStyle = acc;
      g.lineWidth = 7;
      g.strokeRect(-96, -52, 192, 104);
      g.font = '900 86px Arial Black, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = acc;
      g.fillText('V8', 0, 4);
      g.restore();
      g.restore();
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  STRIPES.set(key, t);
  return t;
}
// Tread plate: little raised bars, each at right angles to the ones beside it
function treadTex(bump) {
  const key = 'tread|' + bump;
  if (STRIPES.has(key)) return STRIPES.get(key);
  const N = 256, c = 32;
  const t = canvasTex(N, N, (g) => {
    g.fillStyle = bump ? '#5a5a5a' : '#b4b9bd';
    g.fillRect(0, 0, N, N);
    if (!bump) for (let i = 0; i < 64; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
      g.fillRect(0, (i * 53) % N, N, 1 + (i % 3));
    }
    const bar = (i, j, dx, dy, fill, rx, ry) => {
      g.save();
      g.translate((i + 0.5) * c + dx, (j + 0.5) * c + dy);
      g.rotate((((i + j) % 2 ? 1 : -1) * Math.PI) / 4);
      g.fillStyle = fill;
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    for (let i = 0; i < N / c; i++) for (let j = 0; j < N / c; j++) {
      if (bump) bar(i, j, 0, 0, '#ffffff', 12.5, 3.4);
      else {
        bar(i, j, 1.6, 2, 'rgba(18,22,26,0.5)', 12.5, 3.6);
        bar(i, j, 0, 0, '#d9dde0', 12.5, 3.4);
        bar(i, j, -0.7, -0.9, 'rgba(255,255,255,0.75)', 9, 1.5);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (bump) t.colorSpace = THREE.NoColorSpace;
  STRIPES.set(key, t);
  return t;
}
// a sheet of it between stations [x, y, half width] (its pattern the same
// size wherever it is laid)
function treadSheet(pts, z0 = 0) {
  const pos = [], uv = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [xa, ya, wa] = pts[i], [xb, yb, wb] = pts[i + 1];
    for (const [x, y, z] of [[xa, ya, -wa], [xa, ya, wa], [xb, yb, -wb], [xb, yb, -wb], [xa, ya, wa], [xb, yb, wb]]) {
      pos.push(x, y, z + z0);
      uv.push(x / 0.3, (z + z0) / 0.3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return tint(g, 0xffffff);
}

// The dear one: 16 ft of plate alloy, wide and deep, with tread-plate decks,
// a casting deck and black rails up front, two padded boxes to sit on, and a
// V8 on the transom that stands taller than whoever is driving it. What is
// not tied down (an esky, a fuel tank, three rods in their holders) comes
// back as `loose`: BoatModel throws it about when the boat slams.
export function buildKingBasher(o = {}) {
  const cw = o.cw || { hull: 0x15171a, deck: 0xb9bdc1, accent: 0xa4f01e, seat: 0x16181b, trim: 0x1a1c1f };
  const L = 4.9, B = 2.1, F = 0.62;
  const group = new THREE.Group();
  const lum = col(cw.hull).getHSL({}).l, dark = lum < 0.3, bare = !dark && lum < 0.82;
  const h = hullGeo({ L, B, F, rise: 0.3, D: 0.2, dead: 15, bs: 0.42, nose: 0.86, keelUp: 0.55, flare: 0.14, top: 0xffffff, bottom: dark ? 0xffffff : bare ? 0xf2f3f4 : 0x9aa2a8, transom: 0xffffff, rail: false, sides: true });
  const metal = (r, m) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: r, metalness: m, side: THREE.DoubleSide });
  const hm = metal(bare ? 0.34 : dark ? 0.62 : 0.4, bare ? 0.72 : 0.12);
  hm.map = kingTex(cw);
  group.add(mesh(h.geo, hm));
  const tin = cw.deck, cap = cw.trim, black = 0x17191c, acc = cw.accent, steel = 0xc9cdd1;
  const depth = 0.5, gw = 0.1, cd = 0.22;
  const uC = 0.6, uB = 0.87; // the casting deck starts; the bow bulkhead
  const fy = (u) => h.sheerY(u) - depth; // the floor
  const cy = (u) => h.sheerY(u) - cd; // the casting deck
  const inW = (u) => h.halfW(u) - gw;
  const parts = [cockpitGeo(h, 0.012, uC, depth, gw, tin, cap, tin), cockpitGeo(h, uC, uB, cd, gw, tin, cap, tin)];
  // the step up to the casting deck, with a locker door in it
  parts.push(box(0.03, cy(uC) - fy(uC), inW(uC) * 2, h.x(uC), (cy(uC) + fy(uC)) / 2, 0, tin));
  // the foredeck and the bulkhead under it
  parts.push(deckGeo(h, uB, 0.998, 0.03, cap));
  parts.push(bulkhead(h, uB, 0.03, cy(uB) - 0.02, h.sheerY(uB) + 0.012, 0.975, tin));
  // the transom: plate doubled where the motor bolts on, capped, with a knee
  // in each corner
  parts.push(box(0.035, F - 0.06, B * 0.95, -L / 2 + 0.03, F / 2 + 0.03, 0, tin), box(0.09, 0.03, B * 0.985, -L / 2 + 0.03, F + 0.012, 0, cap), box(0.07, 0.46, 0.66, -L / 2 + 0.05, F - 0.2, 0, black));
  for (const s of [1, -1]) parts.push(box(0.26, 0.03, 0.2, -L / 2 + 0.15, F - 0.004, s * (B / 2 - 0.13), cap));
  // a long pocket down each side
  for (const s of [1, -1]) for (const [ua, ub] of [[0.06, 0.24], [0.24, 0.42], [0.42, 0.58]]) {
    const a = [h.x(ua), fy(ua) + 0.22, s * (inW(ua) - 0.085)], b2 = [h.x(ub), fy(ub) + 0.22, s * (inW(ub) - 0.085)];
    const len = Math.hypot(b2[0] - a[0], b2[2] - a[2]) + 0.01, ang = Math.atan2(-(b2[2] - a[2]), b2[0] - a[0]);
    for (const [wd, ht, dy, dz] of [[0.17, 0.014, 0, 0], [0.012, 0.07, 0.03, -0.085]]) {
      parts.push(tint(new THREE.BoxGeometry(len, ht, wd).translate(0, dy, s * dz).rotateY(ang).translate((a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2, (a[2] + b2[2]) / 2), tin));
    }
  }
  // two welded boxes to sit on: the driver's by the motor, another forward
  const xS = h.x(0.155), zS = 0.5, topS = fy(0.155) + 0.34;
  const xP = h.x(0.4), zP = -0.46, topP = fy(0.4) + 0.34;
  for (const [x, z, top, u] of [[xS, zS, topS, 0.155], [xP, zP, topP, 0.4]]) {
    parts.push(soft(0.46, top - fy(u), 0.52, x, (top + fy(u)) / 2, z, tin, 0.018));
    parts.push(box(0.012, 0.2, 0.34, x + 0.232, (top + fy(u)) / 2, z, black)); // its door
  }
  // the bow: a roller on a plate out over the stem, a cleat, the bow eye
  parts.push(box(0.3, 0.025, 0.13, h.x(1) + 0.03, h.sheerY(1) + 0.02, 0, tin), cyl(0.035, 0.035, 0.1, h.x(1) + 0.14, h.sheerY(1) + 0.045, 0, black, 10, Math.PI / 2));
  parts.push(tube([h.x(0.935) - 0.08, h.sheerY(0.935) + 0.085, 0], [h.x(0.935) + 0.08, h.sheerY(0.935) + 0.085, 0], 0.013, steel, 7), cyl(0.014, 0.02, 0.06, h.x(0.935) - 0.03, h.sheerY(0.935) + 0.055, 0, steel, 8), cyl(0.014, 0.02, 0.06, h.x(0.935) + 0.03, h.sheerY(0.935) + 0.055, 0, steel, 8));
  parts.push(tint(new THREE.TorusGeometry(0.05, 0.014, 6, 14).translate(h.x(0.972), h.sheerY(0.97) - 0.22, 0), steel));
  // a boarding platform each side of the motor, on its brackets
  for (const s of [1, -1]) {
    parts.push(box(0.36, 0.028, 0.5, -L / 2 - 0.18, 0.2, s * 0.7, tin));
    for (const dz of [-0.2, 0.2]) parts.push(profileBracket(-L / 2 - 0.005, 0.186, s * 0.7 + dz, tin).scale(1, 1, 1));
  }
  group.add(mesh(merge(parts), metal(0.4, 0.62)));
  // tread plate: the floor, the casting deck, the platforms
  const tread = [];
  {
    const st = [];
    for (let i = 0; i <= 12; i++) {
      const u = lerp(0.016, uC, i / 12);
      st.push([h.x(u), fy(u) + 0.006, Math.min(inW(u), Math.max(0.02, h.at(u, fy(u)) - 0.015)) - 0.004]);
    }
    tread.push(treadSheet(st));
    const sc = [];
    for (let i = 0; i <= 10; i++) {
      const u = lerp(uC, uB, i / 10);
      sc.push([h.x(u), cy(u) + 0.006, inW(u) - 0.004]);
    }
    tread.push(treadSheet(sc));
    for (const s of [1, -1]) tread.push(treadSheet([[-L / 2 - 0.355, 0.2155, 0.245], [-L / 2 - 0.005, 0.2155, 0.245]], s * 0.7));
  }
  const tm = new THREE.MeshStandardMaterial({ vertexColors: true, map: treadTex(false), bumpMap: treadTex(true), bumpScale: 1.6, roughness: 0.34, metalness: 0.78 });
  group.add(mesh(merge(tread), tm));
  // paint and padding: the cushions (a band of the colour across each), the
  // hatches, the rubbing strip in the colour right round the gunwale
  const trim = [];
  for (const [x, z, top] of [[xS, zS, topS], [xP, zP, topP]]) {
    trim.push(soft(0.45, 0.075, 0.5, x, top + 0.036, z, cw.seat, 0.03), soft(0.452, 0.077, 0.07, x, top + 0.036, z, acc, 0.03));
  }
  trim.push(box(0.4, 0.008, 0.5, h.x(0.73), cy(0.73) + 0.012, 0, black), box(0.05, 0.014, 0.1, h.x(0.73) - 0.14, cy(0.73) + 0.018, 0, steel));
  trim.push(box(0.26, 0.01, 0.32, h.x(0.925) - 0.14, h.sheerY(0.91) + 0.034, 0, black));
  trim.push(box(0.016, 0.2, 0.4, h.x(uC) - 0.018, (cy(uC) + fy(uC)) / 2, 0, black));
  for (const s of [1, -1]) for (let i = 0; i < 26; i++) {
    const a = i / 26, b2 = (i + 1) / 26;
    trim.push(tube([h.x(a), h.sheerY(a) - 0.012, s * (h.halfW(a) + 0.012)], [h.x(b2), h.sheerY(b2) - 0.012, s * (h.halfW(b2) + 0.012)], 0.02, acc, 7));
  }
  group.add(mesh(merge(trim), MAT.solid));
  // black tube: the bow rails, a grab rail by each seat, the rod holders
  const rails = [];
  const rail = (pts, r = 0.015) => rails.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.18), pts.length * 7, r, 7), black));
  const on = (u, inn, up, s) => [h.x(u), h.sheerY(u) + up, s * Math.max(0.02, h.halfW(u) - inn)];
  for (const s of [1, -1]) {
    rail([on(0.64, 0.05, 0, s), on(0.652, 0.05, 0.13, s), on(0.685, 0.05, 0.175, s), on(0.8, 0.055, 0.19, s), on(0.9, 0.055, 0.185, s), on(0.955, 0.04, 0.17, s), on(0.985, 0.012, 0.15, s), on(0.992, 0.0, 0.0, s)]);
    rails.push(tube(on(0.8, 0.055, 0, s), on(0.8, 0.055, 0.19, s), 0.013, black, 7));
    rail([on(0.33, 0.05, 0, s), on(0.337, 0.05, 0.065, s), on(0.352, 0.05, 0.085, s), on(0.43, 0.05, 0.085, s), on(0.445, 0.05, 0.065, s), on(0.452, 0.05, 0, s)]);
  }
  rail([on(0.115, 0.05, 0, 1), on(0.122, 0.05, 0.07, 1), on(0.137, 0.05, 0.09, 1), on(0.235, 0.05, 0.09, 1), on(0.25, 0.05, 0.07, 1), on(0.257, 0.05, 0, 1)]);
  // (the rods stand in three tubes welded inside the port gunwale)
  const rodAt = [0.085, 0.135, 0.185].map((u) => [h.x(u), h.sheerY(u) - 0.02, -(inW(u) - 0.035)]);
  for (const [x, y, z] of rodAt) rails.push(tube([x + 0.05, y - 0.26, z], [x, y, z], 0.028, black, 9), tint(new THREE.TorusGeometry(0.028, 0.008, 6, 12).rotateX(Math.PI / 2).translate(x, y, z), steel));
  group.add(mesh(merge(rails), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.55 })));

  // ---- what is loose in it
  const loose = [];
  // the esky: against the casting deck's step until the bow comes up
  {
    const g = new THREE.Group();
    const w = 0.42, ht = 0.36, len = 0.7; // (across the boat it is `len`)
    const body = [soft(w, ht, len, 0, ht / 2, 0, 0xf1f3f4, 0.035), box(w + 0.012, 0.03, 0.05, 0, ht * 0.45, len * 0.3, black), box(w + 0.012, 0.03, 0.05, 0, ht * 0.45, -len * 0.3, black)];
    for (const s of [1, -1]) body.push(soft(0.16, 0.04, 0.03, 0, ht * 0.72, s * (len / 2 + 0.012), black, 0.012));
    g.add(mesh(merge(body), MAT.solid));
    // its lid, hinged along the forward edge
    const lid = new THREE.Group();
    lid.position.set(w / 2 - 0.01, ht, 0);
    lid.add(mesh(merge([soft(w + 0.014, 0.06, len + 0.014, -w / 2 + 0.01, 0.03, 0, acc, 0.025), box(0.05, 0.05, 0.1, -w + 0.012, 0.012, 0, black)]), MAT.solid));
    g.add(lid);
    const x0 = h.x(uC) - 0.26;
    g.position.set(x0, fy(0.55) + 0.008, 0.26);
    group.add(g);
    loose.push({ obj: g, lid, slide: 0.42, hop: 0.85, tilt: 0.5, home: g.position.clone() });
  }
  // the fuel tank, with a hose that is nowhere near big enough
  {
    const g = new THREE.Group();
    const body = [soft(0.5, 0.24, 0.32, 0, 0.12, 0, 0xc8281a, 0.05), cyl(0.04, 0.04, 0.045, 0.13, 0.26, 0, black, 10), box(0.2, 0.03, 0.05, -0.08, 0.262, 0, black), box(0.012, 0.03, 0.05, 0.02, 0.25, 0, black), box(0.012, 0.03, 0.05, -0.18, 0.25, 0, black)];
    body.push(tube([-0.2, 0.2, 0.06], [-0.3, 0.3, 0.3], 0.013, black, 6), tube([-0.3, 0.3, 0.3], [-0.36, 0.5, 0.42], 0.013, black, 6));
    g.add(mesh(merge(body), MAT.solid));
    g.position.set(-L / 2 + 0.42, fy(0.08) + 0.008, -0.5);
    group.add(g);
    loose.push({ obj: g, slide: 0.07, hop: 1, tilt: 0.9, home: g.position.clone() });
  }
  // three rods: the butt in its tube, the rest of it whipping about
  rodAt.forEach(([x, y, z], i) => {
    const g = new THREE.Group();
    const len = 1.75 + 0.14 * ((i * 2) % 3), wrap = [acc, 0xe9ecee, 0xd4a72c][i];
    const rod = [tube([0, -0.05, 0], [0, 0.32, 0], 0.024, 0x1c1d1f, 8), tube([0, 0.32, 0], [0, 0.4, 0], 0.021, wrap, 8)];
    // the blank, thinner all the way up, and its guides
    const n = 6;
    for (let k = 0; k < n; k++) {
      const a = 0.4 + ((len - 0.4) * k) / n, b2 = 0.4 + ((len - 0.4) * (k + 1)) / n;
      rod.push(tint(new THREE.CylinderGeometry(0.017 - 0.002 * (k + 1), 0.017 - 0.002 * k, b2 - a, 6).translate(0, (a + b2) / 2, 0), k % 2 ? wrap : 0xe6e9eb));
      rod.push(tint(new THREE.TorusGeometry(0.022 - 0.002 * k, 0.004, 4, 8).rotateY(Math.PI / 2).translate(0.03 - 0.003 * k, b2 - 0.01, 0), steel));
    }
    // the reel under it
    rod.push(cyl(0.05, 0.05, 0.06, 0.075, 0.22, 0, 0x2b2e32, 12, Math.PI / 2), cyl(0.04, 0.04, 0.068, 0.075, 0.22, 0, wrap, 12, Math.PI / 2), box(0.05, 0.06, 0.02, 0.035, 0.22, 0, 0x2b2e32), tube([0.075, 0.22, 0.034], [0.1, 0.18, 0.08], 0.007, steel, 5));
    g.add(mesh(merge(rod), MAT.solid, false));
    g.position.set(x, y, z);
    g.rotation.set(-0.06, 0, 0.19 + 0.05 * i); // raked aft, a touch outboard
    group.add(g);
    loose.push({ obj: g, rod: true, rest: g.rotation.clone(), k: 52 - 7 * i, ph: i * 1.7 });
  });

  // ---- the motor: black, with the colour down its side, and a tiller as
  // thick as your wrist
  const d = outboard({ size: 0.92, shaft: 0.86, cowl: 0x131416, lower: 0x1b1d20, hp: '450', type: 'V8', style: 'panel', accent: '#' + col(acc).getHexString(), ink: '#0c0d0f' });
  d.group.position.set(-L / 2 - 0.03, F - 0.01, 0);
  group.add(d.group);
  const arm = [tube([0.0, 0.2, 0], [0.36, 0.215, 0], 0.052, 0x24282c, 10), tube([0.32, 0.213, 0], [0.66, 0.262, 0], 0.036, 0x24282c, 10), tube([0.64, 0.259, 0], [0.9, 0.298, 0], 0.045, 0x0c0d0e, 12), box(0.022, 0.055, 0.055, 0.65, 0.262, 0, 0xc42a1c), soft(0.16, 0.1, 0.12, 0.08, 0.2, 0, 0x1b1d20, 0.03)];
  d.steer.add(mesh(merge(arm), MAT.dark || MAT.soft));
  const tiller = new THREE.Object3D();
  tiller.position.set(0.79, 0.282, 0);
  d.steer.add(tiller);
  // the driver's other hand: on the rail beside them
  const hand = new THREE.Object3D();
  hand.position.set(...on(0.2, 0.05, 0.09, 1));
  group.add(hand);
  const anchors = {
    seat: [xS - 0.02, topS + 0.15, zS],
    footL: [xS + 0.72, fy(0.3) + 0.04, zS - 0.18], footR: [xS + 0.7, fy(0.3) + 0.04, zS + 0.14],
  };
  return { group, drives: [d], L, B, hull: h, helm: { x: xS, y: fy(0.155), z: zS }, stand: false, seated: true, deckY: fy(0.155), tiller, rail: hand, anchors, sink: 0.05, loose };
}

export const TRAFFIC_BUILDERS = {
  tinny: buildTinny,
  larrikin: buildLarrikin,
  kingbasher: buildKingBasher,
  tug: buildTug,
  jetboat: buildJetboat,
  cruise: buildCruise,
  speedboat: buildSpeedboat,
  cruiser: buildCruiser,
  sail: buildSailboat,
  fishing: buildFishing,
  wakeboat: buildWakeboat,
  ferry: buildFerry,
  cargo: buildCargo,
  patrol: buildPatrol,
  cat37: buildCat37,
  rib50: buildRib50,
  racer: buildRacer,
  cigarette: buildCigarette,
  mx37: buildMx37,
  jethydro: buildJetHydro,
  turbinecat: buildTurbineCat,
  hydro: buildHydro,
};

// ------------------------------------------------------------------ a boat you drive
// Wraps a drivable boat so the game can use it like a jet ski model: the
// drives trim, steer and spin with the physics, a wheel at the helm turns,
// and the rider stands or sits at it (anchors + grips for rider.js).
export class BoatModel {
  constructor(spec, cw) {
    const b = TRAFFIC_BUILDERS[spec.boat]({ cw: cw || spec.colorways[0] });
    this.b = b;
    this.spec = spec;
    this.group = new THREE.Group();
    // line the hull's bottom up with the physics hull (about 0.4 m under its origin)
    const dy = -0.4 - b.hull.keelY(0.3) - (b.sink || 0);
    b.group.position.y = dy;
    this.group.add(b.group);
    this.group.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = !o.userData.noShadow;
        o.receiveShadow = true;
      }
    });
    this.drives = b.drives;
    this.offsets = b.drives.map((d) => d.group.position.z);
    // how far each drive tilts at the top of the trim range (so the prop you
    // see comes up as far as the physics lifts it), and where the props are
    // (the spray comes off them: effects.js)
    for (const d of b.drives) d.tiltMax = tiltRange(d, spec);
    const props = b.drives.filter((d) => d.kind !== 'jet').map((d) => d.prop);
    this.props = props.length ? props : null;
    // for other players' view of this boat (multiplayer.js aims its spray from here)
    const mid = b.drives[Math.floor(b.drives.length / 2)];
    this.nozzleExit = mid.prop;
    this.nozzlePitch = mid.pivot;
    // (what is not tied down in it: rattle())
    this.loose = b.loose || null;
    // a tinny: no wheel, the driver sits by the motor with a hand on its tiller
    if (b.tiller) {
      const at = (p) => new THREE.Vector3(p[0], p[1] + dy, p[2]);
      const A = b.anchors;
      this.tiller = true;
      this.gripL = b.tiller;
      this.gripR = b.rail;
      this.anchors = { standup: false, boat: true, tiller: true, seat: at(A.seat), footL: at(A.footL), footR: at(A.footR), footBackL: at(A.footL), footBackR: at(A.footR) };
      return;
    }
    // the wheel the driver holds
    const H = b.helm, stand = !!b.stand;
    const wheel = new THREE.Group();
    // (sat down: how high the cushion and the sole are over the helm, and how
    // far ahead the feet go)
    const S = { seat: 0.4, floor: 0, foot: 0.6, x: 0, ...(b.sit || {}) };
    const W = b.wheel || { x: H.x + 0.52, y: H.y + S.seat + 0.26 };
    wheel.position.set(W.x, W.y, H.z);
    wheel.rotation.z = stand ? -0.6 : -1.1;
    const spin = new THREE.Group();
    wheel.add(spin);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 8, 28).rotateY(Math.PI / 2), MAT.metal);
    const hub = new THREE.Mesh(merge([cyl(0.04, 0.05, 0.08, 0, 0, 0, 0x1b1f24, 10, 0, Math.PI / 2), box(0.02, 0.36, 0.03, 0, 0, 0, 0xc9ccd0), box(0.02, 0.03, 0.36, 0, 0, 0, 0xc9ccd0)]), MAT.metal);
    spin.add(rim, hub);
    const column = new THREE.Mesh(cyl(0.03, 0.03, 0.3, -0.15, 0, 0, 0x1b1f24, 8, 0, Math.PI / 2), MAT.metal);
    wheel.add(column);
    b.group.add(wheel);
    this.wheel = spin;
    this.gripL = new THREE.Object3D();
    this.gripR = new THREE.Object3D();
    this.gripL.position.set(0, 0.06, -0.17);
    this.gripR.position.set(0, 0.06, 0.17);
    spin.add(this.gripL, this.gripR);
    // where the driver's hips and feet go (in the boat's own frame)
    const fy = H.y + dy;
    this.anchors = stand
      ? {
          standup: true,
          boat: true,
          seat: new THREE.Vector3(H.x - 0.08, fy + 0.86, H.z),
          footL: new THREE.Vector3(H.x + 0.12, fy, H.z - 0.17),
          footR: new THREE.Vector3(H.x + 0.05, fy, H.z + 0.17),
          footBackL: new THREE.Vector3(H.x - 0.2, fy, H.z - 0.17),
          footBackR: new THREE.Vector3(H.x - 0.25, fy, H.z + 0.17),
        }
      : {
          standup: false,
          boat: true,
          seat: new THREE.Vector3(H.x + S.x, fy + S.seat + 0.1, H.z),
          footL: new THREE.Vector3(H.x + S.foot, fy + S.floor + 0.02, H.z - 0.14),
          footR: new THREE.Vector3(H.x + S.foot, fy + S.floor + 0.02, H.z + 0.14),
          footBackL: new THREE.Vector3(H.x + S.foot - 0.16, fy + S.floor + 0.02, H.z - 0.14),
          footBackR: new THREE.Vector3(H.x + S.foot - 0.16, fy + S.floor + 0.02, H.z + 0.14),
        };
  }

  // first person: your own hands on a proper wheel, gauges and a throttle
  // (built the first time you look from the helm)
  setFirstPerson(on, rider) {
    if (this.tiller || on === !!this.fpOn) return; // (in a tinny you just look out of the driver's own eyes)
    this.fpOn = on;
    if (on && !this.helm) {
      this.helm = new BoatHelm(this, this.spec, rider);
      this.b.group.add(this.helm.group);
    }
    if (this.helm) this.helm.group.visible = on;
    this.wheel.parent.visible = !on;
    this.b.group.traverse((o) => {
      if (o.userData.fpHide) o.visible = !on;
    });
  }

  update(T, dt) {
    const trim = T.trimAngle || 0, steer = T.steerAngle || 0;
    if (this.fpOn) this.helm.update(T, dt);
    // the shaft turns with the revs (slowly at idle, astern in reverse)
    const rn = Math.min(1, Math.max(0, ((T.rpmN ?? 0.11) - 0.11) / 0.89));
    const rate = (T.reverse > 0.05 ? -1 : 1) * (12 + 240 * rn);
    const tU = this.spec.trimUp || 0;
    for (const d of this.drives) {
      // trimmed out the lower unit swings up and aft (and on up through the
      // tilt range at the top of it)
      d.pivot.rotation.z = -(d.kind === 'jet' ? trim : driveAngle(d, trim, tU));
      d.steer.rotation.y = steer * 1.15;
      if (d.kind === 'jet') d.prop.rotation.x += (8 + 140 * (T.rpmN || 0)) * dt;
      else spinProp(d, rate, dt);
      if (d.rams) updateRams(d);
    }
    if (this.wheel) this.wheel.rotation.x = steer * 5; // (seen from the helm: clockwise for a right turn)
    if (this.loose) this.rattle(dt);
  }

  // Gear that is not tied down. It slides aft as the bow comes up, hops and
  // tips when the hull slams and rattles back to where it lives, and a rod
  // whips in its holder. All of it is worked out from how this boat itself
  // is moving, so another player's does the same. Leaves how hard the last
  // knock was in `jolt` (0 if none this frame).
  rattle(dt) {
    this.jolt = 0;
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    const R = this._rt || (this._rt = { on: false, th: 0, w: 0, fall: 0, drop: 0, y: 0, vy: 0, cool: 0, q: new THREE.Quaternion(), p: new THREE.Vector3() });
    const q = this.group.getWorldQuaternion(R.q);
    const y = this.group.getWorldPosition(R.p).y;
    const th = Math.atan2(2 * (q.x * q.y + q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z)); // bow up +
    const w = R.on ? clamp((th - R.th) / dt, -12, 12) : 0;
    const vy = R.on ? clamp((y - R.y) / dt, -30, 30) : 0;
    const wd = R.on ? clamp((w - R.w) / dt, -70, 70) : 0;
    // a knock: the bow was coming down fast and has stopped, or the whole
    // boat was falling and has stopped (how fast, remembered for a moment:
    // the water takes a few frames to stop it)
    const keep = Math.exp(-dt / 0.3);
    R.fall = Math.min(R.fall * keep, w);
    R.drop = Math.min(R.drop * keep, vy);
    R.cool -= dt;
    let jolt = 0;
    if (R.on && R.cool <= 0) {
      if (th < 0.3 && w > -0.6 && R.fall < -1.1) jolt = clamp((-R.fall - 0.6) / 2.2, 0.15, 1.2);
      if (th < 0.6 && vy > -0.8 && R.drop < -2.5) jolt = Math.max(jolt, clamp((-R.drop - 1.5) / 5, 0.15, 1.2));
      if (jolt) {
        R.cool = 0.22;
        R.fall = R.drop = 0;
      }
    }
    R.on = true;
    R.th = th; R.w = w; R.y = y; R.vy = vy;
    this.jolt = jolt;
    // (a small knock still shifts everything: the square root of it)
    const sn = Math.sin(th), cs = Math.max(Math.cos(th), 0.2), rnd = Math.random, j = Math.sqrt(jolt);
    for (const it of this.loose) {
      if (it.rod) {
        // a rod: sprung in its holder, hardly damped, lagging whatever the boat does
        const c = 0.17 * Math.sqrt(it.k);
        if (it.a === undefined) it.a = it.va = it.b = it.vb = 0;
        if (jolt) {
          it.va += (rnd() - 0.25) * j * 9;
          it.vb += (rnd() - 0.5) * j * 7;
        }
        it.va += (-it.k * it.a - c * it.va - 0.5 * wd + 3 * sn) * dt;
        it.vb += (-it.k * it.b - c * it.vb) * dt;
        it.a = clamp(it.a + it.va * dt, -0.5, 0.5);
        it.b = clamp(it.b + it.vb * dt, -0.35, 0.35);
        it.obj.rotation.z = it.rest.z + it.a;
        it.obj.rotation.x = it.rest.x + it.b;
        continue;
      }
      if (it.s === undefined) it.s = it.vs = it.y = it.vy = it.rx = it.vrx = it.rz = it.vrz = it.la = it.lv = 0;
      const up = it.y > 0.004;
      if (jolt) {
        // (only what is sitting on the floor can be thrown off it)
        if (!up) it.vy = Math.min(it.vy + j * it.hop * (2.6 + rnd() * 0.8) * cs, 3);
        it.vs += j * 0.5;
        it.vrx += (rnd() - 0.5) * j * it.tilt * 14;
        it.vrz += (rnd() - 0.5) * j * it.tilt * 11;
        if (it.lid && jolt > 0.2) it.lv += j * (7 + rnd() * 3);
      }
      // along the floor: downhill when the bow is up, home again when it is not
      it.vs += (-9.8 * sn * 0.55 - 16 * it.s - (up ? 1 : 6) * it.vs) * dt;
      it.s += it.vs * dt;
      if (it.s < -it.slide) {
        // (it fetches up against whatever is behind it)
        if (it.vs < -0.5 && !up) it.vy += 0.45;
        it.s = -it.slide;
        it.vs = 0;
      } else if (it.s > 0.015) {
        it.s = 0.015;
        it.vs = 0;
      }
      // off the floor and back down on to it
      if (up || it.vy > 0) {
        it.vy -= 9.8 * cs * dt;
        it.y += it.vy * dt;
        if (it.y > 0.4) {
          // (it never leaves the boat)
          it.y = 0.4;
          it.vy = Math.min(it.vy, 0);
        }
        if (it.y <= 0) {
          it.y = 0;
          it.vy = it.vy < -0.9 ? -it.vy * 0.3 : 0;
        }
      }
      const k = up ? 30 : 150, c = up ? 3 : 11;
      it.vrx += (-k * it.rx - c * it.vrx) * dt;
      it.vrz += (-k * it.rz - c * it.vrz) * dt;
      it.rx = clamp(it.rx + it.vrx * dt, -0.5, 0.5);
      it.rz = clamp(it.rz + it.vrz * dt, -0.5, 0.5);
      it.obj.position.set(it.home.x + it.s, it.home.y + it.y, it.home.z);
      it.obj.rotation.set(it.rx, 0, it.rz);
      if (it.lid) {
        // its lid flies open and drops shut again
        if (it.la > 0 || it.lv > 0) {
          it.lv += (-9 - 30 * it.la - 2.5 * it.lv) * dt;
          it.la += it.lv * dt;
          if (it.la >= 1.25) {
            it.la = 1.25;
            it.lv = Math.min(it.lv, 0);
          } else if (it.la <= 0) {
            it.la = 0;
            it.lv = it.lv < -2 ? -it.lv * 0.25 : 0;
          }
        }
        it.lid.rotation.z = -it.la;
      }
    }
  }

  dispose() {
    if (this.helm) {
      this.helm.dispose();
      this.helm.group.removeFromParent();
    }
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}
