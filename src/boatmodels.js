// Boats, built in code: the drivable ones (a 37 ft centre-console cat, a
// 50 ft luxury RIB, an offshore racer, a cigarette go-fast) and the traffic
// (speedboats, cruisers, yachts under sail, fishing boats, a wakeboard boat,
// ferries, container ships, the harbour patrol).
//
// Every boat is a group with the bow along +x, the waterline at y = 0 and
// the middle of the hull at the origin. A boat's `drives` are the outboards
// or sterndrives: each has a `pivot` (trim, about z), a `steer` (about y)
// and a `prop` (spins about x), so the drivable boats can show them working.

import * as THREE from 'three';

const col = (c) => (c instanceof THREE.Color ? c : new THREE.Color(c));
const DEG = Math.PI / 180;

// ------------------------------------------------------------------ geometry helpers
function tint(g, c) {
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  const cc = col(c);
  for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export function merge(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const a of ['position', 'normal', 'color', 'uv']) {
    if (!geos.every((g) => g.getAttribute(a))) continue;
    const size = geos[0].getAttribute(a).itemSize;
    let n = 0;
    for (const g of geos) n += g.getAttribute(a).array.length;
    const arr = new Float32Array(n);
    let o = 0;
    for (const g of geos) {
      arr.set(g.getAttribute(a).array, o);
      o += g.getAttribute(a).array.length;
    }
    out.setAttribute(a, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
const box = (w, h, d, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const cyl = (r0, r1, h, x, y, z, c, seg = 12, rx = 0, rz = 0) => tint(new THREE.CylinderGeometry(r0, r1, h, seg).rotateX(rx).rotateZ(rz).translate(x, y, z), c);
// a tube between two points
function tube(a, b, r, c, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return tint(g, c);
}
// a rounded slab (cushions, consoles): a box with its top edges bevelled
function slab(w, h, d, x, y, z, c, r = 0.08) {
  const s = new THREE.Shape();
  const hw = w / 2, hh = h / 2;
  s.moveTo(-hw, -hh);
  s.lineTo(hw, -hh);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 3 });
  g.translate(0, 0, -d / 2);
  g.translate(x, y, z);
  return tint(g, c);
}

// ------------------------------------------------------------------ hulls
// A planing hull from cross sections. o:
//   L, B (beam), F (freeboard at the stern), D (keel depth below the waterline)
//   dead (deadrise, degrees), bowStart (where the plan starts to narrow, 0..1),
//   nose (plan taper power: >1 = long pointed nose), sheer (bow rise, m),
//   top/bottom/stripe colours, stripeY (boot stripe height), cat (twin hulls)
// Returns { geo, deckY(u), halfW(u) } with uvs (u along, v up) on the topsides.
export function hullGeo(o) {
  const N = 44;
  const L = o.L, B = o.B, F = o.F, D = o.D;
  const dead = (o.dead ?? 22) * DEG;
  const bs = o.bowStart ?? 0.55;
  const nose = o.nose ?? 1;
  const halfW = (u) => {
    let w = B / 2;
    if (u > bs) w *= Math.pow(Math.max(0, 1 - Math.pow((u - bs) / (1 - bs), 2)), 0.5 * nose);
    if (u < 0.04) w *= 0.97;
    return Math.max(w, 0.02);
  };
  const sheerY = (u) => F + (o.sheer ?? F * 0.35) * Math.pow(Math.max(0, (u - 0.35) / 0.65), 1.6);
  const keelY = (u) => {
    const k = -D;
    // the forefoot sweeps up to the stem
    return u > 0.7 ? k + (sheerY(1) * 0.55 - k) * Math.pow((u - 0.7) / 0.3, 1.8) : k;
  };
  const top = col(o.top ?? 0xf4f5f3), bot = col(o.bottom ?? 0xf0f0ee), stripe = col(o.stripe ?? o.top ?? 0xf4f5f3);
  const stripeY = o.stripeY ?? 0.18;
  // section points from the sheer down to the keel (one side, +z)
  const section = (u) => {
    const w = halfW(u);
    const sy = sheerY(u);
    const ky = keelY(u);
    const chineY = Math.min(ky + w * Math.tan(dead), sy - 0.15);
    const flare = 1 + 0.08 * Math.max(0, (u - 0.5) / 0.5);
    return [
      [w * flare, sy], // sheer
      [w * (flare * 0.6 + 0.4), (sy + chineY) * 0.5 + 0.05],
      [w, chineY + 0.03], // chine (topsides end)
      [w * 0.985, chineY], // chine flat
      [w * 0.62, ky + (chineY - ky) * 0.58], // strake
      [w * 0.3, ky + (chineY - ky) * 0.28],
      [0, ky], // keel
    ];
  };
  const pos = [], colr = [], uvs = [], idx = [];
  const K = 7;
  const offs = o.cat ? [-(B / 2 - B * 0.19), B / 2 - B * 0.19] : [0];
  const wScale = o.cat ? 0.38 : 1;
  for (const zo of offs) {
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const sec = section(u);
        for (let k = 0; k < K; k++) {
          const [w, y] = sec[k];
          const x = (u - 0.5) * L;
          // on a cat each demi-hull is narrow; the inner topsides run up into the tunnel
          const z = zo + side * w * wScale;
          pos.push(x, y, z);
          const c = k <= 2 ? (y < stripeY + 0.12 && y > stripeY - 0.12 && o.stripe ? stripe : top) : bot;
          colr.push(c.r, c.g, c.b);
          uvs.push(u, k <= 2 ? (y + D) / (F + D + 1) : 0);
        }
      }
      for (let i = 0; i < N; i++) for (let k = 0; k < K - 1; k++) {
        const a = base + i * K + k, b = a + K, c2 = a + 1, d = b + 1;
        if (k === 2) continue; // crisp chine: the flat is its own strip
        if (side > 0) idx.push(a, b, c2, c2, b, d);
        else idx.push(a, c2, b, c2, d, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // transom and deck as separate pieces
  const parts = [g];
  const deckC = col(o.deck ?? 0xe9e6de);
  const deckPos = [], deckCol = [];
  const halfDeck = (u) => (o.cat ? B / 2 : halfW(u) * (1 + 0.08 * Math.max(0, (u - 0.5) / 0.5)));
  for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N;
    const x0 = (u0 - 0.5) * L, x1 = (u1 - 0.5) * L;
    const y0 = sheerY(u0) - 0.02, y1 = sheerY(u1) - 0.02;
    const w0 = halfDeck(u0) * 0.995, w1 = halfDeck(u1) * 0.995;
    for (const p of [[x0, y0, -w0], [x1, y1, -w1], [x0, y0, w0], [x0, y0, w0], [x1, y1, -w1], [x1, y1, w1]]) {
      deckPos.push(...p);
      deckCol.push(deckC.r, deckC.g, deckC.b);
    }
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
  dg.setAttribute('color', new THREE.Float32BufferAttribute(deckCol, 3));
  dg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((deckPos.length / 3) * 2), 2));
  dg.computeVertexNormals();
  parts.push(dg);
  // transom: a flat face at the stern
  {
    const sec = section(0);
    const sh = new THREE.Shape();
    const pts = [...sec.map(([w, y]) => [w * wScale, y]), ...sec.slice().reverse().map(([w, y]) => [-w * wScale, y])];
    if (o.cat) {
      // two demi-hull transoms joined under the deck
      const zo = B / 2 - B * 0.19;
      for (const s of [-1, 1]) {
        const shp = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z + s * zo, y)));
        const tg = new THREE.ShapeGeometry(shp).rotateY(-Math.PI / 2).translate(-L / 2, 0, 0);
        parts.push(tint(tg, top));
      }
      parts.push(box(0.05, F * 0.55, B - B * 0.38 * 2 * 0.5, -L / 2, F * 0.72, 0, top));
    } else {
      pts.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
      const tg = new THREE.ShapeGeometry(sh).rotateY(-Math.PI / 2).translate(-L / 2, 0, 0);
      parts.push(tint(tg, top));
    }
  }
  if (o.cat) {
    // the tunnel roof between the hulls
    parts.push(box(L * 0.92, 0.08, B * 0.5, -L * 0.03, F * 0.45, 0, bot));
  }
  // rub rail along the sheer
  if (o.rail !== false) {
    const rc = col(o.rail ?? 0x2b2f33);
    const rp = [], rcCol = [];
    for (const s of [1, -1]) for (let i = 0; i < N; i++) {
      const u0 = i / N, u1 = (i + 1) / N;
      const a = [(u0 - 0.5) * L, sheerY(u0), s * halfDeck(u0) * 1.012];
      const b = [(u1 - 0.5) * L, sheerY(u1), s * halfDeck(u1) * 1.012];
      const a2 = [a[0], a[1] - 0.09, a[2]], b2 = [b[0], b[1] - 0.09, b[2]];
      for (const p of s > 0 ? [a, a2, b, b, a2, b2] : [a, b, a2, a2, b, b2]) {
        rp.push(...p);
        rcCol.push(rc.r, rc.g, rc.b);
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rg.setAttribute('color', new THREE.Float32BufferAttribute(rcCol, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((rp.length / 3) * 2), 2));
    rg.computeVertexNormals();
    parts.push(rg);
  }
  return { geo: merge(parts.map((p) => (p.getAttribute('uv') ? p : (p.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.getAttribute('position').count * 2), 2)), p)))), sheerY, halfW: halfDeck, keelY };
}

// ------------------------------------------------------------------ outboards and sterndrives
// An outboard on its transom bracket. Returns { group, pivot, steer, prop }.
// size ~ 1 for a big V8 (about 1.1 m tall cowl)
export function outboard(cowl = 0x9aa1a7, size = 1) {
  const s = size;
  const steer = new THREE.Group(); // turns about y at the bracket
  const pivot = new THREE.Group(); // trims about z at the bracket
  steer.add(pivot);
  const parts = [];
  // cowling: a rounded, tall shape
  const cg = new THREE.SphereGeometry(0.5, 18, 12);
  cg.scale(0.72 * s, 0.95 * s, 0.52 * s);
  cg.translate(-0.42 * s, 0.6 * s, 0);
  parts.push(tint(cg, cowl));
  parts.push(box(0.62 * s, 0.34 * s, 0.5 * s, -0.42 * s, 0.22 * s, 0, cowl));
  parts.push(box(0.6 * s, 0.05 * s, 0.53 * s, -0.42 * s, 0.4 * s, 0, 0x1b1f24)); // the cowl seam
  // midsection and the leg down to the gearcase
  parts.push(box(0.38 * s, 0.5 * s, 0.3 * s, -0.36 * s, -0.18 * s, 0, 0x2b2f33));
  parts.push(box(0.3 * s, 0.85 * s, 0.17 * s, -0.36 * s, -0.75 * s, 0, cowl));
  // anti-ventilation (cavitation) plate
  parts.push(box(0.56 * s, 0.025 * s, 0.38 * s, -0.42 * s, -1.0 * s, 0, cowl));
  // gearcase torpedo and skeg
  parts.push(cyl(0.085 * s, 0.085 * s, 0.6 * s, -0.36 * s, -1.22 * s, 0, cowl, 12, 0, Math.PI / 2));
  const nose = new THREE.SphereGeometry(0.085 * s, 10, 8).translate(-0.06 * s, -1.22 * s, 0);
  parts.push(tint(nose, cowl));
  parts.push(box(0.26 * s, 0.24 * s, 0.03 * s, -0.42 * s, -1.4 * s, 0, cowl));
  // bracket on the transom
  parts.push(box(0.14 * s, 0.42 * s, 0.4 * s, -0.04 * s, 0.05 * s, 0, 0x2b2f33));
  const body = new THREE.Mesh(merge(parts), MAT.engine);
  body.castShadow = true;
  pivot.add(body);
  // the propeller: three blades on a hub, spinning about x
  const prop = new THREE.Group();
  prop.position.set(-0.7 * s, -1.22 * s, 0);
  const blades = [cyl(0.06 * s, 0.07 * s, 0.14 * s, 0, 0, 0, 0xc9ccd0, 10, 0, Math.PI / 2)];
  for (let i = 0; i < 3; i++) {
    const bl = new THREE.BoxGeometry(0.03 * s, 0.24 * s, 0.13 * s);
    bl.translate(0, 0.14 * s, 0);
    bl.rotateY(0.45);
    bl.rotateX((i * Math.PI * 2) / 3);
    blades.push(tint(bl, 0xc9ccd0));
  }
  const pm = new THREE.Mesh(merge(blades), MAT.metal);
  prop.add(pm);
  pivot.add(prop);
  return { group: steer, pivot, steer, prop };
}

// a surface-piercing sterndrive (racers and go-fasts): low, long, the prop half out of the water
export function sterndrive(c = 0x2b2f33) {
  const steer = new THREE.Group();
  const pivot = new THREE.Group();
  steer.add(pivot);
  const parts = [box(0.7, 0.22, 0.26, -0.3, 0.05, 0, c), box(0.18, 0.5, 0.12, -0.55, -0.18, 0, c), box(0.55, 0.03, 0.26, -0.55, -0.12, 0, c), cyl(0.07, 0.07, 0.5, -0.6, -0.36, 0, c, 10, 0, Math.PI / 2)];
  const body = new THREE.Mesh(merge(parts), MAT.engine);
  pivot.add(body);
  const prop = new THREE.Group();
  prop.position.set(-0.9, -0.36, 0);
  const blades = [cyl(0.06, 0.07, 0.12, 0, 0, 0, 0xd9a441, 10, 0, Math.PI / 2)];
  for (let i = 0; i < 5; i++) {
    const bl = new THREE.BoxGeometry(0.025, 0.26, 0.11).translate(0, 0.15, 0).rotateY(0.5).rotateX((i * Math.PI * 2) / 5);
    blades.push(tint(bl, 0xd9a441));
  }
  prop.add(new THREE.Mesh(merge(blades), MAT.metal));
  pivot.add(prop);
  return { group: steer, pivot, steer, prop };
}

// ------------------------------------------------------------------ materials
export const MAT = {
  hull: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.0, clearcoat: 0.8, clearcoatRoughness: 0.12, side: THREE.DoubleSide }),
  solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }),
  soft: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
  engine: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.15, clearcoat: 0.6 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.9 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x1a2a33, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  window: new THREE.MeshStandardMaterial({ color: 0x14222c, roughness: 0.1, metalness: 0.5, emissive: 0x000000 }),
  lightR: new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
  lightG: new THREE.MeshBasicMaterial({ color: 0x2aff6a }),
  lightW: new THREE.MeshBasicMaterial({ color: 0xffffff }),
};
// lit windows at night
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
// navigation lights: red to port (-z, the left looking forward), green to starboard, white aft
function navLights(group, L, B, y, mastY) {
  const g = new THREE.SphereGeometry(0.09, 8, 6);
  const r = new THREE.Mesh(g, MAT.lightR);
  r.position.set(L * 0.36, y, -B * 0.42);
  const gr = new THREE.Mesh(g, MAT.lightG);
  gr.position.set(L * 0.36, y, B * 0.42);
  const w = new THREE.Mesh(g, MAT.lightW);
  w.position.set(-L * 0.1, mastY, 0);
  group.add(r, gr, w);
}

// ------------------------------------------------------------------ the drivable boats
// Each returns { group, drives, L, B, helm: {x, y, z}, stand }

// 37 ft centre-console catamaran: triple outboards, T-top with a radar, rods
export function buildCat37(o = {}) {
  const hullC = o.hull ?? 0x8f969c, topC = o.top ?? 0xf4f5f3, cowl = o.cowl ?? 0x9aa1a7;
  const L = 11.3, B = 3.45;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 1.25, D: 0.62, dead: 20, bowStart: 0.5, sheer: 0.55, top: hullC, bottom: 0xf2f2f0, cat: true, deck: 0xe6e3da, rail: 0x2b2f33 });
  group.add(mesh(h.geo, MAT.hull));
  const dy = h.sheerY(0.5);
  const parts = [];
  // gunwales and the cockpit
  parts.push(box(L * 0.7, 0.42, 0.18, -L * 0.08, dy + 0.21, B / 2 - 0.09, topC), box(L * 0.7, 0.42, 0.18, -L * 0.08, dy + 0.21, -B / 2 + 0.09, topC));
  // the console with its windscreen frame
  parts.push(slab(1.5, 1.25, 1.35, 0.1, dy + 0.62, 0, topC, 0.12));
  parts.push(box(0.5, 0.06, 1.3, 0.55, dy + 1.3, 0, 0x1b1f24)); // the dash
  // leaning post with seats and a livewell
  parts.push(slab(1.0, 0.9, 1.5, -1.3, dy + 0.45, 0, topC), slab(0.6, 0.18, 1.45, -1.3, dy + 0.98, 0, 0x2b3a46, 0.07));
  // forward seating
  parts.push(slab(1.4, 0.5, 1.6, L * 0.27, dy + 0.25, 0, topC), slab(1.35, 0.14, 1.55, L * 0.27, dy + 0.56, 0, 0x2b3a46, 0.06));
  // transom: the motor well and splash board
  parts.push(box(0.5, 0.55, B * 0.9, -L / 2 + 0.3, dy + 0.27, 0, topC));
  group.add(mesh(merge(parts), MAT.solid));
  // T-top: four legs, the top, a radar dome and an antenna; rods in the holders
  const tt = [];
  const tx = -0.15, ty = dy + 2.35;
  for (const sx of [-0.5, 0.75]) for (const sz of [-0.62, 0.62]) tt.push(tube([tx + sx, dy + 0.1, sz], [tx + sx * 0.9, ty, sz * 0.92], 0.045, 0xdfe3e6));
  tt.push(slab(2.6, 0.1, 1.85, tx + 0.1, ty + 0.04, 0, topC, 0.05));
  tt.push(cyl(0.32, 0.36, 0.22, tx + 0.15, ty + 0.2, 0, 0xf1f1ee, 16));
  tt.push(cyl(0.02, 0.025, 2.2, tx - 0.9, ty + 1.15, 0.5, 0xf1f1ee, 6));
  for (let i = 0; i < 5; i++) {
    const zz = -0.6 + i * 0.3;
    tt.push(tube([tx - 1.1, ty + 0.05, zz], [tx - 3.4, ty + 2.4, zz * 2.2], 0.018, 0x1b1f24, 5));
  }
  // outriggers up
  tt.push(tube([tx + 0.4, ty + 0.1, 0.92], [tx - 1.5, ty + 4.5, 1.5], 0.025, 0xc9ccd0, 5), tube([tx + 0.4, ty + 0.1, -0.92], [tx - 1.5, ty + 4.5, -1.5], 0.025, 0xc9ccd0, 5));
  group.add(mesh(merge(tt), MAT.metal));
  const ws = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 1.3).rotateZ(-0.5).translate(0.88, dy + 1.45, 0), MAT.glass);
  group.add(ws);
  // three outboards
  const drives = [];
  for (const zz of [-0.75, 0, 0.75]) {
    const ob = outboard(cowl, 1);
    ob.group.position.set(-L / 2 - 0.05, dy - 0.25, zz);
    group.add(ob.group);
    drives.push(ob);
  }
  navLights(group, L, B, dy + 0.15, ty + 0.6);
  return { group, drives, L, B, helm: { x: -0.55, y: dy + 0.1, z: 0 }, stand: true, deckY: dy };
}

// 50 ft luxury RIB: dark tubes, a hardtop, sunpads and teak, twin outboards
export function buildRib50(o = {}) {
  const tubeC = o.tube ?? 0x2b2f33, topC = o.top ?? 0xf6f6f4, cowl = o.cowl ?? 0xf1f1ee;
  const L = 15.2, B = 4.2;
  const group = new THREE.Group();
  const h = hullGeo({ L: L * 0.97, B: B * 0.8, F: 0.85, D: 0.75, dead: 22, bowStart: 0.48, sheer: 0.5, top: 0xf6f6f4, bottom: 0xf6f6f4, deck: 0xc69a6b, rail: false });
  group.add(mesh(h.geo, MAT.hull));
  const dy = h.sheerY(0.5);
  // the tubes: a sweep round the hull, pointing up at the bow
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const w = h.halfW(u) * 1.0 + 0.05;
    pts.push(new THREE.Vector3((u - 0.5) * L * 0.97, h.sheerY(u) - 0.18 + 0.2 * Math.max(0, (u - 0.75) / 0.25), w));
  }
  const tubes = [];
  for (const s of [1, -1]) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y, p.z * s)));
    tubes.push(tint(new THREE.TubeGeometry(curve, 60, 0.36, 12, false), tubeC));
  }
  // the bow cap joining the tubes
  tubes.push(tint(new THREE.SphereGeometry(0.38, 12, 10).translate(L * 0.485, h.sheerY(1) + 0.02, 0), tubeC));
  group.add(mesh(merge(tubes), MAT.soft));
  // deck furniture: sunpads, the helm, the hardtop, a wet bar
  const parts = [];
  parts.push(slab(3.0, 0.32, 2.2, L * 0.27, dy + 0.16, 0, 0xf1efe9), slab(2.9, 0.12, 2.1, L * 0.27, dy + 0.38, 0, 0xb5875a, 0.05));
  parts.push(slab(1.8, 1.1, 1.8, 0.6, dy + 0.55, 0, topC, 0.15)); // console
  parts.push(slab(1.1, 0.5, 2.6, -1.0, dy + 0.25, 0, topC), slab(1.0, 0.14, 2.5, -1.0, dy + 0.56, 0, 0xb5875a, 0.06)); // helm bench
  parts.push(slab(2.2, 0.5, 2.6, -L * 0.3, dy + 0.25, 0, topC), slab(2.1, 0.14, 2.5, -L * 0.3, dy + 0.56, 0, 0xb5875a, 0.06)); // aft sunpad
  group.add(mesh(merge(parts), MAT.solid));
  // hardtop on two swept pillars
  const ht = [];
  ht.push(tube([1.0, dy + 1.0, 1.05], [-0.4, dy + 2.25, 1.0], 0.07, topC), tube([1.0, dy + 1.0, -1.05], [-0.4, dy + 2.25, -1.0], 0.07, topC));
  ht.push(slab(3.4, 0.14, 2.5, -0.6, dy + 2.3, 0, topC, 0.07));
  group.add(mesh(merge(ht), MAT.hull));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 1.75).rotateZ(-0.7).translate(1.55, dy + 1.25, 0), MAT.glass));
  const drives = [];
  for (const zz of [-0.55, 0.55]) {
    const ob = outboard(cowl, 1.05);
    ob.group.position.set(-L * 0.485 - 0.05, dy - 0.2, zz);
    group.add(ob.group);
    drives.push(ob);
  }
  navLights(group, L, B, dy + 0.4, dy + 2.6);
  return { group, drives, L, B, helm: { x: -0.6, y: dy + 0.1, z: 0 }, stand: false, deckY: dy };
}

// a canvas livery for a hull's topsides (u along the hull, v up)
function livery(draw, w = 1024, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// offshore racer: a long stepped V hull in race orange and yellow, an open cockpit, surface drives
export function buildRacer(o = {}) {
  const L = 12.2, B = 2.6;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 0.95, D: 0.55, dead: 24, bowStart: 0.38, nose: 1.5, sheer: 0.25, top: 0xffffff, bottom: 0xeef0f2, deck: 0xffffff, rail: 0x1b1f24 });
  const tex = livery((g, w, hh) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, o.c0 ?? '#ff4a12');
    gr.addColorStop(1, o.c1 ?? '#ffd21f');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, hh);
    // flames licking forward along the hull
    g.fillStyle = 'rgba(255,240,140,.55)';
    for (let i = 0; i < 9; i++) {
      const x = w * 0.32 + i * 46, y = hh * 0.52 + Math.sin(i * 1.7) * 20;
      g.beginPath();
      g.moveTo(x - 60, y + 30);
      g.quadraticCurveTo(x + 20, y + 10, x + 90, y - 18);
      g.quadraticCurveTo(x + 20, y + 22, x - 60, y + 46);
      g.fill();
    }
    // the race number in a white oval
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(w * 0.6, hh * 0.52, 74, 46, 0, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = '#111';
    g.stroke();
    g.fillStyle = '#111';
    g.font = '900 58px Arial Black, sans-serif';
    g.textAlign = 'center';
    g.fillText(o.number ?? 'JR-7', w * 0.6, hh * 0.52 + 20);
    // the white running bottom below the chine
    g.fillStyle = '#f4f4f2';
    g.fillRect(0, hh * 0.86, w, hh * 0.14);
  });
  const hm = mesh(h.geo, new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide }));
  group.add(hm);
  const dy = h.sheerY(0.4);
  const parts = [];
  // the long deck with a raised canopy fairing and the cockpit tub
  parts.push(slab(L * 0.55, 0.28, B * 0.8, L * 0.18, dy + 0.12, 0, o.c1n ?? 0xffc531, 0.14));
  parts.push(slab(2.6, 0.5, B * 0.75, -1.6, dy + 0.18, 0, 0x14161a, 0.1));
  // race seats (two bolsters) and the headrest fairings
  for (const zz of [-0.42, 0.42]) parts.push(slab(0.6, 0.75, 0.55, -1.9, dy + 0.55, zz, 0xffd21f, 0.18), slab(0.9, 0.35, 0.5, -2.7, dy + 0.4, zz, 0xff6a13, 0.15));
  group.add(mesh(merge(parts), MAT.hull));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, B * 0.7).rotateZ(-0.9).translate(-0.85, dy + 0.48, 0), MAT.glass));
  const drives = [];
  for (const zz of [-0.45, 0.45]) {
    const sd = sterndrive(0x1b1f24);
    sd.group.position.set(-L / 2, -0.05, zz);
    group.add(sd.group);
    drives.push(sd);
  }
  navLights(group, L, B, dy + 0.2, dy + 1.0);
  return { group, drives, L, B, helm: { x: -1.9, y: dy + 0.1, z: 0.42 }, stand: false, deckY: dy, seated: true };
}

// cigarette go-fast: a very long pointed nose, low windscreen, metallic champagne over bronze
export function buildCigarette(o = {}) {
  const L = 14.0, B = 2.75;
  const group = new THREE.Group();
  const topC = o.top ?? 0xd8cdb4, hullC = o.hull ?? 0x6b4a2a;
  const h = hullGeo({ L, B, F: 0.9, D: 0.55, dead: 24, bowStart: 0.3, nose: 1.8, sheer: 0.2, top: hullC, bottom: 0xe9e5dc, stripe: 0xc9b48a, stripeY: 0.55, deck: topC, rail: 0xc9b48a });
  const hm = mesh(h.geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide }));
  group.add(hm);
  const dy = h.sheerY(0.4);
  const parts = [];
  // the long sculpted deck over the engines and the nose
  parts.push(slab(L * 0.45, 0.22, B * 0.85, L * 0.2, dy + 0.08, 0, topC, 0.1));
  parts.push(slab(3.2, 0.35, B * 0.85, -L * 0.33, dy + 0.12, 0, topC, 0.12)); // engine hatch
  for (let i = 0; i < 6; i++) parts.push(box(0.5, 0.04, 0.05, -L * 0.36 + i * 0.12, dy + 0.31, 0.45, 0x2b2f33), box(0.5, 0.04, 0.05, -L * 0.36 + i * 0.12, dy + 0.31, -0.45, 0x2b2f33));
  // cockpit tub with bolsters and a sun pad
  parts.push(slab(3.0, 0.4, B * 0.78, -1.2, dy + 0.1, 0, 0x2a2018, 0.12));
  for (const zz of [-0.45, 0.45]) parts.push(slab(0.65, 0.65, 0.6, -0.4, dy + 0.42, zz, 0xf1efe9, 0.18));
  parts.push(slab(1.2, 0.35, B * 0.7, -2.0, dy + 0.3, 0, 0xf1efe9, 0.12));
  group.add(mesh(merge(parts), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.45, clearcoat: 1, side: THREE.DoubleSide })));
  // the wraparound windscreen
  const wg = new THREE.CylinderGeometry(1.25, 1.25, 0.32, 20, 1, true, -Math.PI * 0.42, Math.PI * 0.84).rotateY(Math.PI / 2).scale(0.75, 1, 1);
  group.add(new THREE.Mesh(wg.translate(0.2, dy + 0.5, 0), MAT.glass));
  const drives = [];
  for (const zz of [-0.5, 0.5]) {
    const sd = sterndrive(0x2b2f33);
    sd.group.position.set(-L / 2, -0.05, zz);
    group.add(sd.group);
    drives.push(sd);
  }
  navLights(group, L, B, dy + 0.2, dy + 1.1);
  return { group, drives, L, B, helm: { x: -0.4, y: dy + 0.1, z: 0.45 }, stand: false, deckY: dy, seated: true };
}

// ------------------------------------------------------------------ traffic boats
export function buildSpeedboat(o = {}) {
  const L = 7.4, B = 2.5, c = o.color ?? 0x1f5a8a;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 0.85, D: 0.45, dead: 21, bowStart: 0.5, top: 0xf4f5f3, stripe: c, stripeY: 0.45, deck: 0xe9e6de });
  group.add(mesh(h.geo, MAT.hull));
  const dy = h.sheerY(0.5);
  group.add(mesh(merge([slab(1.0, 0.7, 0.6, 0.6, dy + 0.35, 0.6, 0xf4f5f3), slab(1.0, 0.7, 0.6, 0.6, dy + 0.35, -0.6, 0xf4f5f3), slab(1.6, 0.45, 2.0, -2.0, dy + 0.22, 0, 0xe9e6de), slab(1.5, 0.12, 1.9, -2.0, dy + 0.5, 0, c, 0.05)]), MAT.solid));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.35, 2.1).rotateZ(-0.6).translate(1.15, dy + 0.85, 0), MAT.glass));
  const ob = outboard(0x1b1f24, 0.85);
  ob.group.position.set(-L / 2 - 0.05, dy - 0.25, 0);
  group.add(ob.group);
  navLights(group, L, B, dy + 0.1, dy + 1.2);
  return { group, drives: [ob], L, B };
}

export function buildCruiser(o = {}) {
  const L = 11.5, B = 3.7;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 1.35, D: 0.8, dead: 19, bowStart: 0.55, top: 0xf6f6f4, stripe: o.color ?? 0x24436b, stripeY: 0.55, deck: 0xd8cdb8 });
  group.add(mesh(h.geo, MAT.hull));
  const dy = h.sheerY(0.5);
  group.add(mesh(merge([slab(5.4, 1.5, 3.1, -0.9, dy + 0.75, 0, 0xf6f6f4, 0.3), slab(3.4, 1.0, 2.6, -1.4, dy + 1.95, 0, 0xf6f6f4, 0.25)]), MAT.hull));
  group.add(mesh(merge([box(5.0, 0.55, 3.14, -0.8, dy + 1.0, 0, 0x14222c), box(3.0, 0.4, 2.64, -1.2, dy + 2.0, 0, 0x14222c)]), MAT.window));
  navLights(group, L, B, dy + 0.3, dy + 3.2);
  return { group, drives: [], L, B };
}

export function buildSailboat(o = {}) {
  const L = 12, B = 3.8;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 1.1, D: 0.7, dead: 12, bowStart: 0.5, top: o.color ?? 0x1f3f63, bottom: 0xf2f2f0, deck: 0xd8cdb8 });
  group.add(mesh(h.geo, MAT.hull));
  const dy = h.sheerY(0.5);
  group.add(mesh(merge([slab(4.2, 0.65, 2.4, -0.4, dy + 0.32, 0, 0xf6f6f4, 0.2)]), MAT.solid));
  // keel, mast, boom, mainsail and jib
  const parts = [box(1.6, 1.8, 0.2, 0.2, -1.4, 0, 0x2b2f33), cyl(0.07, 0.1, 15.5, 0.8, dy + 7.6, 0, 0xe3e6e8, 8), cyl(0.06, 0.06, 4.8, -1.6, dy + 1.3, 0, 0xe3e6e8, 6, 0, Math.PI / 2)];
  group.add(mesh(merge(parts), MAT.metal));
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute([0.75, dy + 1.4, 0, 0.75, dy + 15.0, 0, -3.9, dy + 1.4, 0.35, 1.0, dy + 1.0, 0, 1.0, dy + 13.8, 0, L * 0.47, dy + 0.5, 0], 3));
  sail.computeVertexNormals();
  const sm = new THREE.Mesh(sail, new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.8, side: THREE.DoubleSide }));
  sm.castShadow = true;
  group.add(sm);
  navLights(group, L, B, dy + 0.2, dy + 15.4);
  return { group, drives: [], L, B, heel: 0.14 };
}

export function buildFishing(o = {}) {
  const L = 17, B = 5.4;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 2.0, D: 1.6, dead: 12, bowStart: 0.62, sheer: 1.0, top: o.color ?? 0x8a2f2a, bottom: 0x2b2f33, stripe: 0xf1f1ee, stripeY: 1.6, deck: 0x8d949a });
  group.add(mesh(h.geo, MAT.hull));
  const dy = h.sheerY(0.5);
  const parts = [slab(4.2, 2.6, 4.0, L * 0.18, dy + 1.3, 0, 0xf1f1ee, 0.15), box(3.0, 0.3, 4.2, L * 0.18, dy + 2.75, 0, 0x2b2f33)];
  // gantry, outrigger booms and a net drum
  parts.push(box(0.25, 5.2, 0.25, -L * 0.25, dy + 2.6, 1.8, 0xe07b26), box(0.25, 5.2, 0.25, -L * 0.25, dy + 2.6, -1.8, 0xe07b26), box(0.3, 0.3, 3.9, -L * 0.25, dy + 5.2, 0, 0xe07b26));
  parts.push(tube([-1, dy + 3.2, 1.6], [-2, dy + 9.5, 6.0], 0.08, 0xc9ccd0), tube([-1, dy + 3.2, -1.6], [-2, dy + 9.5, -6.0], 0.08, 0xc9ccd0));
  parts.push(cyl(0.8, 0.8, 3.0, -L * 0.36, dy + 0.9, 0, 0x2f7fa8, 14, Math.PI / 2));
  group.add(mesh(merge(parts), MAT.solid));
  group.add(mesh(box(3.6, 0.7, 4.05, L * 0.18, dy + 2.1, 0, 0x14222c), MAT.window));
  navLights(group, L, B, dy + 2.9, dy + 6.0);
  return { group, drives: [], L, B };
}

export function buildWakeboat(o = {}) {
  const b = buildSpeedboat({ color: o.color ?? 0xd9a441 });
  const dy = 0.95;
  // the tower the rope runs from
  b.group.add(mesh(merge([tube([0.2, dy, 1.1], [-0.4, dy + 2.0, 0.9], 0.05, 0x2b2f33), tube([0.2, dy, -1.1], [-0.4, dy + 2.0, -0.9], 0.05, 0x2b2f33), box(0.9, 0.12, 2.0, -0.45, dy + 2.05, 0, 0x2b2f33)]), MAT.metal));
  b.tow = { x: -0.45, y: dy + 2.05 };
  return b;
}

export function buildFerry(o = {}) {
  const F = 72;
  const group = new THREE.Group();
  const h = hullGeo({ L: F, B: 16.5, F: 3.6, D: 3.2, dead: 8, bowStart: 0.7, sheer: 1.6, top: 0xf4f6f8, bottom: 0x1f5a8a, stripe: 0x1f5a8a, stripeY: 0.9, deck: 0x9aa3aa });
  group.add(mesh(h.geo, MAT.hull));
  const parts = [
    slab(F * 0.68, 3.4, 15, -2, 5.3, 0, 0xf4f6f8, 0.4), slab(F * 0.52, 3, 13.5, -4, 8.5, 0, 0xf4f6f8, 0.4), slab(11, 3, 11, 12, 11.4, 0, 0xf4f6f8, 0.3),
    cyl(2.3, 2.7, 6, -12, 13.0, 0, 0xc9262c, 16), cyl(2.35, 2.35, 1.2, -12, 16.4, 0, 0x1b1f24, 16),
  ];
  group.add(mesh(merge(parts), MAT.solid));
  group.add(mesh(merge([box(F * 0.66, 1.3, 15.15, -2, 5.8, 0, 0x14222c), box(F * 0.5, 1.2, 13.65, -4, 8.8, 0, 0x14222c), box(11.1, 1.2, 11.15, 12, 11.8, 0, 0x14222c)]), MAT.window));
  navLights(group, F, 16.5, 4.0, 18);
  return { group, drives: [], L: F, B: 16.5 };
}

export function buildCargo(o = {}) {
  const L = 190, B = 30;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 9, D: 10, dead: 4, bowStart: 0.82, sheer: 3, top: o.color ?? 0x24436b, bottom: 0x8a2a22, stripe: 0xf1f1ee, stripeY: 1.5, deck: 0x5a5f63, rail: false });
  group.add(mesh(h.geo, MAT.hull));
  const parts = [slab(16, 20, 26, -80, 19, 0, 0xf1f1ee, 0.5), box(18, 2, 32, -80, 28, 0, 0xf1f1ee), cyl(3, 3.4, 10, -90, 30, 0, 0xc9262c, 14)];
  const cols = [0xc46a3c, 0x2f7fa8, 0xd9a441, 0x6f9e9a, 0x8a2f2a, 0x3b5f3a, 0xe3e3e0];
  let k = 0;
  for (let x = -65; x < 72; x += 13) for (let z = -11; z <= 11; z += 2.5) {
    const n = 2 + ((k * 7) % 4);
    parts.push(box(12.2, 2.6 * n, 2.4, x, 9 + 1.3 * n, z, cols[k++ % cols.length]));
  }
  group.add(mesh(merge(parts), MAT.solid));
  group.add(mesh(box(16.2, 1.6, 26.2, -80, 26, 0, 0x14222c), MAT.window));
  navLights(group, L, B, 10, 33);
  return { group, drives: [], L, B };
}

export function buildPatrol(o = {}) {
  const L = 11, B = 3.6;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F: 1.0, D: 0.6, dead: 22, top: 0x2b2f33, bottom: 0x1b1f24, deck: 0x5d646b, rail: false });
  group.add(mesh(h.geo, MAT.hull));
  const dy = h.sheerY(0.5);
  const t = [];
  for (const s of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 30; i++) {
      const u = i / 30;
      pts.push(new THREE.Vector3((u - 0.5) * L, h.sheerY(u) - 0.1 + 0.15 * Math.max(0, (u - 0.8) / 0.2), s * (h.halfW(u) + 0.05)));
    }
    t.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.4, 10, false), 0xff6a13));
  }
  group.add(mesh(merge(t), MAT.soft));
  group.add(mesh(merge([slab(3.4, 1.7, 2.6, 0.3, dy + 0.85, 0, 0xf6f6f4, 0.15), box(3.9, 0.3, 3.0, 0.2, dy + 1.85, 0, 0x2b2f33)]), MAT.solid));
  group.add(mesh(box(3.0, 0.7, 2.62, 0.4, dy + 1.25, 0, 0x14222c), MAT.window));
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.4, 0.7), new THREE.MeshStandardMaterial({ color: 0x2a5cff, emissive: 0x2a6cff, emissiveIntensity: 4 }));
  bar.position.set(0.2, dy + 2.2, 0);
  group.add(bar);
  const ob = outboard(0x1b1f24, 0.9);
  ob.group.position.set(-L / 2 - 0.05, dy - 0.25, 0);
  group.add(ob.group);
  navLights(group, L, B, dy + 0.2, dy + 2.4);
  return { group, drives: [ob], L, B, bar };
}

export const TRAFFIC_BUILDERS = {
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
};
