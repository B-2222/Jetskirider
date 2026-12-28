// The 4WDs, built in code. The first is a 1990s
// wagon, stock: boxy body with soft edges, a chrome grille between square
// headlights, a body-colour bumper with amber corners, dark flares, a
// two-tone lower body with pinstripes, roof rails, right-hand drive.
//
// Same frame as the physics (src/carphysics.js): +X forward, +Y up, +Z
// right, origin at the centre of mass, the ground 0.95 m below at rest. The
// wheels, axles, coils and shocks move with the suspension: update() reads
// each wheel's travel, steer and spin from the physics (or from the numbers
// another player sends).

import * as THREE from 'three';
import { CarCockpit } from './cockpit.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (v) => clamp(v, 0, 1);
const col = (c) => (c instanceof THREE.Color ? c : new THREE.Color(c));
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------ geometry helpers
function tint(g, c) {
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  const cc = col(c);
  for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function withUv(g) {
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  return g;
}
function merge(list) {
  const geos = list.map((g) => withUv(g.index ? g.toNonIndexed() : g));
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
function tube(a, b, r, c, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return tint(g, c);
}
// a side profile (x, y points) extruded across the car, edges rounded
function profile(pts, width, z, c, r = 0.05, seg = 3) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, width - 2 * r), bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: seg, curveSegments: 8 });
  g.translate(0, 0, z - (width - 2 * r) / 2);
  g.computeVertexNormals();
  return tint(g, c);
}
// darken the paint toward the sills: red dust and a few years of it
function dust(g, y0, y1, c, k) {
  const p = g.getAttribute('position'), cl = g.getAttribute('color');
  const d = col(c);
  for (let i = 0; i < p.count; i++) {
    const t = sm(y0, y1, p.getY(i)) * k;
    cl.setXYZ(i, cl.getX(i) + (d.r - cl.getX(i)) * t, cl.getY(i) + (d.g - cl.getY(i)) * t, cl.getZ(i) + (d.b - cl.getZ(i)) * t);
  }
  return g;
}
// an arc of points (for wheel arches)
function arc(cx, cy, r, a0, a1, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

// ------------------------------------------------------------------ materials
export const CAR_MAT = {
  trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.75 }),
  rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x18242b, roughness: 0.07, metalness: 0, transparent: true, opacity: 0.42, side: THREE.DoubleSide }), // (clear enough to see who is driving)
  inside: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
  head: new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.1, metalness: 0.3, emissive: 0x000000 }),
  spot: new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.1, metalness: 0.3, emissive: 0x000000 }),
  amber: new THREE.MeshStandardMaterial({ color: 0xd88a22, roughness: 0.25, emissive: 0x2a1500 }),
};
// glass is clear looking straight through it and a mirror of the sky looking
// along it (so a window seen at a slant shows cloud, not the seats)
CAR_MAT.glass.onBeforeCompile = (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = mix(diffuseColor.a, 0.94, pow(1.0 - min(1.0, abs(dot(normalize(vViewPosition), normal))), 3.0));\n#include <opaque_fragment>');
};
// the paint: colour under a clear coat. It is held a little under full
// strength so a white body keeps its shading in the midday sun instead of
// burning out to one flat white.
const carPaint = (o) => new THREE.MeshPhysicalMaterial({ vertexColors: true, color: 0xd9d9d9, metalness: 0.05, ...o });
// headlights at night (the spotties too, for the bush tracks)
export function setCarNight(k) {
  CAR_MAT.head.emissive.setRGB(1.6 * k, 1.5 * k, 1.25 * k);
  CAR_MAT.spot.emissive.setRGB(1.4 * k, 1.35 * k, 1.1 * k);
}

function mesh(geo, mat, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// light graphics (phones, school laptops): the cabins stay closed and dark,
// no driver inside. main.js sets it; every CarModel follows in its update.
export const CAR_VIEW = { lite: false };

// Real window openings. A cabin is one solid block with the glass laid on
// its faces, so nothing inside it could ever show. This gives the block its
// own paint that is thrown away inside each window: you see the driver, the
// seats and out the far side, and the sun comes in (the shadow pass makes
// the same holes). The inside of the shell is drawn dark, as trim.
// cells: [y0, y1, xa, ka, xb, kb, za, zb, bothSides] in the car's own frame:
// between y0 and y1, behind xb + kb (y - y0) and ahead of xa + ka (y - y0),
// with z (or |z|) between za and zb.
function windowCut(geo, base, key, cells) {
  const f = (v) => (Object.is(v, -0) ? 0 : v).toFixed(4);
  const test = cells
    .map(([y0, y1, xa, ka, xb, kb, za, zb, both]) => {
      const z = both ? 'abs(p.z)' : 'p.z', h = `(p.y - (${f(y0)}))`;
      return `(p.y > ${f(y0)} && p.y < ${f(y1)} && p.x > ${f(xa)} + (${f(ka)}) * ${h} && p.x < ${f(xb)} + (${f(kb)}) * ${h} && ${z} > ${f(za)} && ${z} < ${f(zb)})`;
    })
    .join(' || ');
  const on = { value: 1 };
  const patch = (paint) => (sh) => {
    sh.uniforms.uWinOn = on;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWinP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWinP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWinP;\nuniform float uWinOn;\nbool inWin(vec3 p) { return ${test}; }`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uWinOn > 0.5 && inWin(vWinP)) discard;');
    if (paint) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(0.085, 0.085, 0.09);');
  };
  const mat = base.clone();
  mat.side = THREE.DoubleSide;
  mat.onBeforeCompile = patch(true);
  mat.customProgramCacheKey = () => 'carwin-' + key;
  const m = mesh(geo, mat);
  m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.customDepthMaterial.onBeforeCompile = patch(false);
  m.customDepthMaterial.customProgramCacheKey = () => 'carwin-d-' + key;
  return { mesh: m, on };
}

// ------------------------------------------------------------------ wheel
// a 285/75R16 mud terrain on a white steel rim. Axle along +Z, face at +Z.
function wheelGeo(R, rimR, w, rimC, rimStyle = 'steel') {
  // tyre: a lathe of the section (sidewall bulge, square shoulders)
  const hw = w / 2;
  const sec = [
    [rimR * 0.98, -hw * 0.82],
    [rimR + 0.03, -hw * 0.95],
    [R - 0.07, -hw * 1.02],
    [R - 0.025, -hw * 0.97],
    [R, -hw * 0.82],
    [R, hw * 0.82],
    [R - 0.025, hw * 0.97],
    [R - 0.07, hw * 1.02],
    [rimR + 0.03, hw * 0.95],
    [rimR * 0.98, hw * 0.82],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const tyre = tint(new THREE.LatheGeometry(sec, 40).rotateX(Math.PI / 2), 0x1d1d1f);
  // lugs: big staggered blocks across the tread, spilling onto the shoulders
  const lugs = [];
  const N = 22;
  for (let i = 0; i < N; i++) {
    for (const [side, off] of [[-1, 0], [1, 0.5]]) {
      const a = ((i + off) / N) * Math.PI * 2;
      const g = new THREE.BoxGeometry(0.075, 0.03, hw * 0.92);
      g.translate(0, R + 0.008, side * hw * 0.5);
      g.rotateZ(a);
      lugs.push(tint(g, 0x232325));
    }
    // shoulder blocks
    const a = (i / N) * Math.PI * 2;
    for (const side of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.05, 0.05, 0.03);
      g.translate(0, R - 0.035, side * hw * 1.0);
      g.rotateZ(a + 0.07);
      lugs.push(tint(g, 0x232325));
    }
  }
  // the rim: dished face with eight holes and a hub
  const face = tint(new THREE.CylinderGeometry(rimR, rimR, 0.02, 32).rotateX(Math.PI / 2).translate(0, 0, hw * 0.55), rimC);
  const barrel = tint(new THREE.CylinderGeometry(rimR, rimR, w * 0.86, 32, 1, true).rotateX(Math.PI / 2), rimC);
  const holes = [];
  if (rimStyle === 'sunray') {
    // a ring of round holes near the edge (the classic white sunray steelie)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      holes.push(tint(new THREE.CylinderGeometry(0.026, 0.026, 0.024, 12).rotateX(Math.PI / 2).translate(Math.cos(a) * rimR * 0.74, Math.sin(a) * rimR * 0.74, hw * 0.56), 0x2a2a2a));
    }
    holes.push(tint(new THREE.TorusGeometry(rimR * 0.5, 0.012, 6, 28).translate(0, 0, hw * 0.57), rimC));
  } else if (rimStyle === 'beadlock') {
    // a race beadlock: a bolted outer ring and a dark face
    holes.push(tint(new THREE.TorusGeometry(rimR * 0.97, 0.022, 6, 36).translate(0, 0, hw * 0.58), 0x2b2d30));
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      holes.push(tint(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * rimR * 0.97, Math.sin(a) * rimR * 0.97, hw * 0.6), 0xb0b3b6));
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const g = new THREE.BoxGeometry(rimR * 0.62, 0.05, 0.022).translate(rimR * 0.42, 0, 0).rotateZ(a).translate(0, 0, hw * 0.565);
      holes.push(tint(g, 0x18191b));
    }
  } else {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const g = new THREE.CylinderGeometry(0.028, 0.028, 0.024, 10).rotateX(Math.PI / 2);
      g.scale(1, 1.5, 1);
      g.rotateZ(a);
      g.translate(Math.cos(a + Math.PI / 2) * rimR * 0.66, Math.sin(a + Math.PI / 2) * rimR * 0.66, hw * 0.56);
      holes.push(tint(g, 0x2a2a2a));
    }
  }
  const hub = tint(new THREE.CylinderGeometry(0.065, 0.075, 0.06, 16).rotateX(Math.PI / 2).translate(0, 0, hw * 0.6), 0xb9bcbf);
  const nuts = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    nuts.push(tint(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * 0.1, Math.sin(a) * 0.1, hw * 0.58), 0x9a9c9e));
  }
  return {
    rubber: merge([tyre, ...lugs]),
    rim: merge([face, barrel, ...holes, hub, ...nuts]),
  };
}

// a coil spring of unit length along -Y (scaled to the gap)
function coilGeo(r, wire, turns, c) {
  const pts = [];
  const n = turns * 18;
  for (let i = 0; i <= n; i++) {
    const a = (i / 18) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, -i / n, Math.sin(a) * r));
  }
  return tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, wire, 5, false), c);
}

// ------------------------------------------------------------------ the 80
// A 1990s wagon: a high flat bonnet and a blunt face (grille bars
// between square headlights, corner lamps wrapping round), soft rounded
// corners, big glass leaning in toward the roof, wide flat flares, the waist
// crease and a grey lower moulding, barn doors with tall corner tail lights.
function outline80(ra, fa, yArch, archR, sill, xR, xF, y, r) {
  // (the bevel grows the shape by r all round: the outline sits r inside)
  const R = archR + r, sl = sill + r;
  const dy = sl - yArch;
  const dx = Math.sqrt(R * R - dy * dy);
  const s = Math.atan2(dy, dx);
  const over = (cx) => arc(cx, yArch, R, Math.PI - s, s, 20);
  return [
    [xR + 0.06 + r, sl],
    [ra - dx, sl],
    ...over(ra),
    [ra + dx, sl],
    [fa - dx, sl],
    ...over(fa),
    [fa + dx, sl],
    [xF - 0.2 - r, sl],
    [xF - 0.13 - r, y(0.62)], // the face (behind the bar)
    [xF - 0.12 - r, y(0.96)],
    [xF - 0.15 - r, y(1.07) - r], // the rounded nose
    [xF - 0.3, y(1.11) - r],
    [0.84, y(1.16) - r], // a long, near flat bonnet
    [0.74, y(1.2) - r], // the cowl
    [xR + 0.06 + r, y(1.21) - r], // the waist, straight back
    [xR + 0.03 + r, y(1.13)],
    [xR + 0.03 + r, y(0.66)],
    [xR + 0.06 + r, y(0.56)],
  ];
}

export function buildLC80(spec, cw) {
  const C = spec.car;
  const g = new THREE.Group();
  const paint = col(cw.hull), roofC = col(cw.deck ?? cw.hull), accent = col(cw.accent), trimC = col(cw.trim || '#222222'), seatC = col(cw.seat || '#3a3530');
  const rusty = cw.name === 'Rust Bucket';
  const paintMat = carPaint({ roughness: rusty ? 0.7 : 0.4, clearcoat: rusty ? 0 : 0.75, clearcoatRoughness: 0.14 });
  const G = -C.cgH; // the ground, at rest
  const y = (h) => G + h; // height above the ground -> body frame
  const fa = C.wb * (1 - C.frontShare), ra = -C.wb * C.frontShare; // axle x
  // the body is built round the stock wheels (yArch); a lift kit or taller
  // tyres put the wheels further down from it (yHub)
  const R0 = C.R0 ?? C.R;
  const yArch = y(R0);
  const yHub = -(C.cgH + (C.lift || 0)) + C.R;
  const archR = 0.56, sill = y(0.47);
  const xF = fa + 0.84, xR = ra - 1.1; // bumper faces
  const HW = 0.89; // half width of the body (the flares stick out past it)
  const dirt = 0x8a5a3a;
  const waist = y(1.21), roof = y(1.86);
  const shade = (c, k) => col(c).clone().multiplyScalar(k);

  // --- lower body: nose, bonnet, guards, doors, quarters; arches cut out
  const rL = 0.11;
  const lower = profile(outline80(ra, fa, yArch, archR, sill, xR, xF, y, rL), HW * 2, 0, paint, rL, 4);
  dust(lower, y(0.78), y(0.46), dirt, 0.45);
  g.add(mesh(lower, paintMat));

  // --- the glasshouse: raked screen, flat roof, upright tail; it leans in
  // toward the roof (tumblehome)
  const rG = 0.08, gw = HW - 0.035, TH = 0.085;
  const hwAt = (yy) => gw * (1 - TH * clamp01((yy - waist) / (roof - waist)));
  const cab = profile(
    [
      [0.76 - rG, waist],
      [0.34, roof - 0.07],
      [0.2, roof - rG],
      [xR + 0.16, roof - rG],
      [xR + 0.04 + rG, roof - 0.1],
      [xR + 0.04 + rG, waist],
    ],
    gw * 2,
    0,
    roofC,
    rG,
    4,
  );
  {
    const p = cab.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - TH * clamp01((p.getY(i) - waist) / (roof - waist))));
    cab.computeVertexNormals();
  }
  // the rain gutters along the roof
  for (const s of [-1, 1]) g.add(mesh(box(xR + 0.12 - 0.22, 0.025, 0.025, (0.22 + xR + 0.12) / 2, roof - 0.04, s * (hwAt(roof) + 0.005), trimC), CAR_MAT.trim));

  // --- glass: windscreen, front and rear door, the big quarter, barn doors
  const glass = [];
  const yb = waist + 0.035, yt = roof - 0.12, ym = (yb + yt) / 2;
  let cabWin;
  {
    // laid on the bevelled screen face: the cab's raked edge pushed out by rG
    const ax = 0.76 - rG, ay = waist, bx = 0.34, by = roof - 0.07;
    const len = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / len, dy = (by - ay) / len;
    const nx = dy, ny = -dx; // outward (forward and up)
    const o = rG + 0.006, t0 = 0.05, t1 = len - 0.07;
    const x0 = ax + dx * t0 + nx * o, y0 = ay + dy * t0 + ny * o, x1 = ax + dx * t1 + nx * o, y1 = ay + dy * t1 + ny * o;
    const w = (hwAt((y0 + y1) / 2) - 0.06) * 2;
    glass.push(new THREE.PlaneGeometry(t1 - t0, w).rotateX(-Math.PI / 2).rotateZ(Math.atan2(y1 - y0, x1 - x0) - Math.PI).translate((x0 + x1) / 2, (y0 + y1) / 2, 0));
    // the same windows, opened up in the cabin's paint
    const zS = gw * (1 - TH) - 0.09, hb = (yt - yb - 0.04) / 2;
    cabWin = windowCut(cab, paintMat, 'lc80', [
      [yb, yt, -0.5, 0, 0.66, (0.31 - 0.66) / (yt - yb), zS, 9, 1],
      [yb, yt, -1.42, 0, -0.6, 0, zS, 9, 1],
      [yb, yt, xR + 0.26, 0.04 / (yt - yb), -1.56, 0, zS, 9, 1],
      [y0, y1, x0 - 0.07, (x1 - x0) / (y1 - y0), 9, 0, -1, w / 2, 1],
      [ym + 0.01 - hb, ym + 0.01 + hb, -9, 0, xR + 0.11, 0, -0.73, -0.11, 0],
      [ym + 0.01 - hb, ym + 0.01 + hb, -9, 0, xR + 0.11, 0, -0.01, 0.73, 0],
    ]);
    g.add(cabWin.mesh);
  }
  const ang = Math.atan((gw * TH) / (roof - waist));
  const win = (pts, s) => {
    const sh = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
    return new THREE.ShapeGeometry(sh).translate(0, -ym, 0).rotateX(-s * ang).translate(0, ym, s * (hwAt(ym) + 0.006));
  };
  for (const s of [-1, 1]) {
    // (the front door glass follows the screen pillar)
    glass.push(win([[0.66, yb], [0.31, yt], [-0.5, yt], [-0.5, yb]], s));
    glass.push(win([[-0.6, yb], [-0.6, yt], [-1.42, yt], [-1.42, yb]], s));
    glass.push(win([[-1.56, yb], [-1.56, yt], [xR + 0.3, yt], [xR + 0.26, yb]], s));
  }
  // barn doors (60/40)
  for (const [zc, w] of [[-0.42, 0.62], [0.36, 0.74]]) glass.push(new THREE.PlaneGeometry(w, yt - yb - 0.04).rotateY(-Math.PI / 2).translate(xR + 0.04 + rG - 0.08 - 0.004, ym + 0.01, zc));
  g.add(mesh(merge(glass.map((x) => tint(x, 0xffffff))), CAR_MAT.glass, false));

  // black bits round the glass: the B pillar, belt rubbers, shut lines
  const frame = [];
  for (const s of [-1, 1]) {
    const zz = s * (hwAt(ym) + 0.009);
    frame.push(tint(new THREE.BoxGeometry(0.09, yt - yb + 0.04, 0.012).rotateX(-s * ang).translate(-0.55, ym, zz), trimC)); // B pillar
    frame.push(box(3.2, 0.028, 0.02, -0.85, waist + 0.02, s * (gw + 0.004), trimC)); // belt rubber
    // door shut lines (front door, rear door with its cut round the arch)
    for (const x of [0.71, -0.56]) frame.push(box(0.008, waist - sill - 0.06, 0.006, x, (waist + sill) / 2, s * (HW + 0.003), 0x151515));
    frame.push(box(0.008, waist - y(0.98), 0.006, -1.5, (waist + y(0.98)) / 2, s * (HW + 0.003), 0x151515));
    // door handles
    for (const x of [0.02, -0.98]) frame.push(box(0.15, 0.03, 0.025, x, y(1.08), s * (HW + 0.012), shade(trimC, 1.4)));
    // the fuel flap (left rear quarter)
    if (s < 0) frame.push(box(0.16, 0.12, 0.006, -1.95, y(1.06), s * (HW + 0.004), shade(paint, 0.8)));
  }
  frame.push(box(0.006, waist - y(0.6), 0.008, xR + 0.03 + rL - 0.12, (waist + y(0.6)) / 2, -0.06, 0x111111)); // barn door split
  g.add(mesh(merge(frame), CAR_MAT.trim));

  // --- the shoulder crease, the two-tone lower body and the pinstripes
  const side = [];
  const stripes = rusty ? [] : [[0.745, 0xb8862e], [0.77, 0x7a4a22], [0.79, 0xd8a443]];
  for (const s of [-1, 1]) {
    side.push(box(xF - xR - 0.55, 0.022, 0.012, (xF + xR) / 2 - 0.08, y(1.0), s * (HW + 0.004), shade(paint, 0.82)));
    const zz = s * (HW + 0.005);
    // [x0, x1] runs between the arches, ahead of the front one, behind the rear
    for (const [x0, x1] of [[ra + archR + 0.1, fa - archR - 0.1], [fa + archR + 0.12, xF - 0.24], [xR + 0.12, ra - archR - 0.1]]) {
      side.push(box(x1 - x0, 0.2, 0.012, (x0 + x1) / 2, y(0.62), zz, accent));
      for (const [h, c] of stripes) side.push(box(x1 - x0, 0.012, 0.012, (x0 + x1) / 2, y(h), zz, c));
    }
  }
  g.add(mesh(merge(side), CAR_MAT.trim));

  // --- wide flat flares round the arches, steps, mud flaps
  const flares = [];
  for (const ax of [ra, fa]) {
    for (const s of [-1, 1]) {
      const yS = sill + 0.02;
      const Ri = archR + 0.005, Ro = archR + 0.105;
      const si = Math.asin(clamp((yS - yArch) / Ri, -1, 1)), so = Math.asin(clamp((yS - yArch) / Ro, -1, 1));
      const pts = [...arc(ax, yArch, Ro, Math.PI - so, so, 20), ...arc(ax, yArch, Ri, si, Math.PI - si, 20)];
      const f = profile(pts, 0.075, s * (HW + 0.025), trimC, 0.02, 2);
      flares.push(f);
    }
    // the wheel well: a dark liner so the arch doesn't show body colour inside
    // (a cylinder about y turned to lie along z: theta = pi ends up on top)
    const liner = new THREE.CylinderGeometry(archR - 0.02, archR - 0.02, HW * 2 - 0.04, 20, 1, true, Math.PI - 1.35, 2.7);
    liner.rotateX(Math.PI / 2);
    liner.translate(ax, yArch, 0);
    g.add(mesh(tint(liner, 0x0f0f0f), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), false));
  }
  for (const s of [-1, 1]) {
    flares.push(box(fa - ra - 2 * archR - 0.16, 0.045, 0.2, (fa + ra) / 2, y(0.43), s * (HW - 0.0), 0x1c1c1c)); // side steps
    flares.push(box(0.02, 0.26, 0.3, ra - archR - 0.08, y(0.33), s * (HW - 0.1), 0x161616)); // mud flaps
    flares.push(box(0.02, 0.22, 0.3, fa - archR + 0.02, y(0.36), s * (HW - 0.1), 0x161616));
  }
  g.add(mesh(merge(flares), CAR_MAT.trim));

  // mirrors on the doors
  const mir = [];
  for (const s of [-1, 1]) {
    mir.push(box(0.1, 0.05, 0.08, 0.56, y(1.28), s * (HW + 0.03), trimC));
    mir.push(box(0.07, 0.17, 0.22, 0.53, y(1.33), s * (HW + 0.15), trimC));
  }
  g.add(mesh(merge(mir), CAR_MAT.trim));

  // --- the face: a wide chrome grille between square headlights, clear
  // park lamps at the corners
  const xf = xF - 0.12; // the face plane
  const chrome = 0xd2d5d7;
  const grille = [box(0.03, 0.19, 0.84, xf - 0.005, y(0.925), 0, 0x111214)];
  for (let i = 0; i < 5; i++) grille.push(box(0.022, 0.02, 0.8, xf + 0.014, y(0.85 + i * 0.038), 0, chrome));
  grille.push(box(0.026, 0.215, 0.026, xf + 0.014, y(0.925), -0.425, chrome), box(0.026, 0.215, 0.026, xf + 0.014, y(0.925), 0.425, chrome));
  grille.push(box(0.026, 0.024, 0.876, xf + 0.014, y(1.03), 0, chrome), box(0.026, 0.02, 0.876, xf + 0.014, y(0.82), 0, chrome));
  g.add(mesh(merge(grille), CAR_MAT.metal));
  const heads = [];
  for (const s of [-1, 1]) heads.push(box(0.03, 0.17, 0.3, xf + 0.012, y(0.93), s * 0.6, 0xffffff));
  for (const s of [-1, 1]) heads.push(box(0.03, 0.17, 0.085, xf + 0.008, y(0.93), s * 0.81, 0xffffff), box(0.1, 0.15, 0.02, xf - 0.06, y(0.93), s * (HW - 0.005), 0xffffff)); // park lamps, wrapping round
  g.add(mesh(merge(heads), CAR_MAT.head, false));
  const bez = [];
  for (const s of [-1, 1]) {
    bez.push(box(0.022, 0.2, 0.45, xf + 0.0, y(0.93), s * 0.655, 0xc3c6c8)); // chrome surround
    bez.push(box(0.03, 0.18, 0.012, xf + 0.014, y(0.93), s * 0.763, 0xa9adb0)); // the split
  }
  g.add(mesh(merge(bez), CAR_MAT.metal));

  // --- the bumper: body colour, wrapping round the corners, amber
  // indicators in its ends, a black lip, the plate and two tow hooks
  const bmp = profile(
    [
      [xF - 0.2, y(0.59)],
      [xF - 0.08, y(0.6)],
      [xF - 0.065, y(0.69)],
      [xF - 0.08, y(0.775)],
      [xF - 0.2, y(0.78)],
    ],
    HW * 2 - 0.04,
    0,
    paint,
    0.04,
    3,
  );
  dust(bmp, y(0.66), y(0.55), dirt, 0.3);
  g.add(mesh(bmp, paintMat));
  const bmpT = [box(0.08, 0.05, HW * 2 - 0.12, xF - 0.08, y(0.555), 0, 0x1b1b1c)]; // the lip
  bmpT.push(box(0.012, 0.11, 0.38, xF - 0.016, y(0.685), 0, 0xf2f2ee), box(0.014, 0.03, 0.38, xF - 0.014, y(0.71), 0, 0x1f3a7a)); // the plate
  for (const s of [-1, 1]) bmpT.push(box(0.12, 0.05, 0.04, xF - 0.04, y(0.5), s * 0.5, 0x2a2a2a)); // tow hooks
  g.add(mesh(merge(bmpT), CAR_MAT.trim));
  const amb = [];
  for (const s of [-1, 1]) {
    amb.push(box(0.02, 0.055, 0.22, xF - 0.03, y(0.72), s * (HW - 0.15), 0xffffff));
    amb.push(box(0.12, 0.055, 0.02, xF - 0.11, y(0.72), s * (HW + 0.005), 0xffffff)); // round the corner
  }
  g.add(mesh(merge(amb), CAR_MAT.amber, false));

  // --- the back: tall corner tail lights, the step bar, the hitch, barn
  // door hardware and the plate
  const xb = xR + 0.03 + rL - 0.11; // the rear face
  // tall clusters on the corners: tail and stop up top, then the
  // indicator, the reverse lamp and a reflector, wrapping round the side
  const tails = [], ambers = [], revs = [];
  for (const s of [-1, 1]) {
    const zc = s * (HW - 0.075), zs = s * (HW + 0.003);
    tails.push(box(0.03, 0.24, 0.15, xb - 0.012, y(1.06), zc, 0xb81a1a), box(0.12, 0.24, 0.02, xb + 0.05, y(1.06), zs, 0xb81a1a));
    ambers.push(box(0.03, 0.1, 0.15, xb - 0.012, y(0.885), zc, 0xffffff), box(0.12, 0.1, 0.02, xb + 0.05, y(0.885), zs, 0xffffff));
    revs.push(box(0.03, 0.075, 0.15, xb - 0.012, y(0.795), zc, 0xf4f4f0));
    tails.push(box(0.03, 0.05, 0.15, xb - 0.012, y(0.725), zc, 0x8a1010)); // reflector
    revs.push(box(0.034, 0.012, 0.16, xb - 0.014, y(0.94), zc, 0x2a2a2a), box(0.034, 0.012, 0.16, xb - 0.014, y(0.835), zc, 0x2a2a2a)); // the bezel bars
  }
  const tailMesh = mesh(merge(tails), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0x330000 }), false);
  g.add(tailMesh, mesh(merge(ambers), CAR_MAT.amber, false), mesh(merge(revs), CAR_MAT.trim, false));
  // the stock bumper: body colour, wrapping round, a black step on top
  const rb = profile(
    [
      [xR + 0.16, y(0.5)],
      [xR + 0.02, y(0.51)],
      [xR - 0.01, y(0.58)],
      [xR + 0.02, y(0.66)],
      [xR + 0.16, y(0.67)],
    ],
    HW * 2 - 0.04,
    0,
    paint,
    0.04,
    3,
  );
  dust(rb, y(0.6), y(0.48), dirt, 0.35);
  g.add(mesh(rb, paintMat));
  const rear = [box(0.12, 0.025, 0.8, xR + 0.04, y(0.715), 0, 0x1e1e1e), box(0.26, 0.06, 0.08, xR - 0.14, y(0.5), 0, 0x2a2a2a), cyl(0.03, 0.03, 0.05, xR - 0.24, y(0.56), 0, 0x8a8a8a, 10)];
  // a wiper on the right-hand door glass, a badge on the left
  rear.push(tint(new THREE.BoxGeometry(0.015, 0.5, 0.025).rotateX(0.9).translate(xb - 0.03, waist + 0.2, 0.45), 0x151515));
  rear.push(box(0.01, 0.03, 0.3, xb - 0.012, y(1.03), -0.42, 0xc9cccf), box(0.01, 0.02, 0.18, xb - 0.012, y(0.98), -0.48, 0xc9cccf));
  rear.push(box(0.012, 0.02, HW * 2 - 0.35, xb - 0.01, waist - 0.02, 0, 0x8c8c8c)); // the chrome strip under the glass
  rear.push(box(0.02, 0.03, 0.13, xb - 0.012, y(1.1), 0.2, 0x9a9a9a)); // handle
  rear.push(box(0.012, 0.15, 0.48, xb - 0.01, y(0.8), 0.36, 0xf2f2ee)); // the plate
  rear.push(box(0.014, 0.04, 0.48, xb - 0.012, y(0.86), 0.36, 0x1f3a7a));
  for (const yy of [0.82, 1.5]) for (const zz of [-0.8, 0.8]) rear.push(box(0.04, 0.07, 0.05, xb - 0.01, y(yy), zz, 0x1a1a1a)); // hinges
  g.add(mesh(merge(rear), CAR_MAT.metal));

  // --- the roof's pressed ribs
  const ribs = [];
  for (const zz of [-0.45, -0.15, 0.15, 0.45]) ribs.push(box(xR + 0.2 - 0.14, 0.012, 0.05, (0.14 + xR + 0.2) / 2, roof + 0.003, zz, shade(roofC, 0.86)));
  g.add(mesh(merge(ribs), paintMat));

  // --- roof rails along the gutters
  const rails = [];
  const rx0 = 0.05, rx1 = xR + 0.3, rz = hwAt(roof) - 0.08;
  for (const s2 of [-1, 1]) {
    rails.push(box(rx0 - rx1, 0.035, 0.035, (rx0 + rx1) / 2, roof + 0.07, s2 * rz, 0x1c1d1e));
    for (const xx of [rx0 - 0.04, (rx0 + rx1) / 2, rx1 + 0.04]) rails.push(box(0.1, 0.07, 0.05, xx, roof + 0.03, s2 * rz, 0x1c1d1e));
  }
  g.add(mesh(merge(rails), CAR_MAT.trim));

  // --- under it: chassis rails, fuel tank, exhaust
  const under = [];
  for (const s of [-1, 1]) under.push(box(xF - xR - 0.4, 0.14, 0.08, (xF + xR) / 2, y(0.5), s * 0.45, 0x161616));
  under.push(box(0.9, 0.22, 0.75, ra + 0.62, y(0.5), 0, 0x1a1a1a)); // tank
  under.push(box(0.5, 0.2, 0.4, 0.1, y(0.42), -0.05, 0x202020)); // transfer case
  under.push(tube([0.6, y(0.4), -0.35], [xR + 0.1, y(0.4), -0.55], 0.03, 0x3a3a3a));
  g.add(mesh(merge(under), CAR_MAT.trim));

  // --- inside (seen through the glass): dash, seats, the wheel on the right
  const inside = [box(0.36, 0.22, gw * 2 - 0.2, 0.5, y(1.15), 0, 0x1c1c1c)];
  for (const s of [-1, 1]) {
    inside.push(box(0.5, 0.12, 0.5, -0.2, y(0.85), s * 0.42, seatC));
    inside.push(box(0.12, 0.62, 0.5, -0.45, y(1.15), s * 0.42, seatC));
    inside.push(box(0.1, 0.12, 0.24, -0.46, y(1.52), s * 0.42, seatC)); // head rests
  }
  inside.push(box(0.55, 0.12, 1.5, -1.2, y(0.85), 0, seatC));
  inside.push(box(0.12, 0.58, 1.5, -1.45, y(1.12), 0, seatC));
  inside.push(box(0.74 - (xR + 0.1), 0.02, gw * 2 - 0.04, (0.74 + xR + 0.1) / 2, waist + 0.012, 0, 0x121212)); // the dark of the cabin under the window line
  g.add(mesh(merge(inside), CAR_MAT.inside, false));
  const steerWheel = new THREE.Group();
  steerWheel.position.set(0.24, y(1.3), 0.42);
  steerWheel.rotation.z = -1.05;
  const swSpin = new THREE.Group();
  swSpin.add(mesh(merge([tint(new THREE.TorusGeometry(0.19, 0.018, 6, 24).rotateY(Math.PI / 2), 0x1a1a1a), box(0.02, 0.3, 0.03, 0, 0, 0, 0x222222)]), CAR_MAT.trim, false));
  steerWheel.add(swSpin);
  g.add(steerWheel);

  // --- wheels, axles, coils, shocks (moving parts)
  const wg = wheelGeo(C.R, 0.205, C.tyreW || 0.285, cw.rim ?? (rusty ? 0xb7b1a6 : 0xe9e9e6));
  // the spare slung under the floor at the back (stock)
  {
    const sp = new THREE.Group();
    sp.position.set(xR + 0.5, y(0.5), 0);
    const f = new THREE.Group();
    f.rotation.x = Math.PI / 2; // lying flat
    f.add(mesh(wg.rubber, CAR_MAT.rubber), mesh(wg.rim, CAR_MAT.metal));
    sp.add(f);
    g.add(sp);
  }
  const { corners, axles, springs, springTopY } = runningGear(g, C, fa, ra, yHub, yArch, wg);
  return { group: g, corners, axles, springs, steerWheel: swSpin, tail: tailMesh, yHub, yArch, springTopY, cabWin };
}

// ------------------------------------------------------------------ the GQ
// A square early-90s wagon: flat sides, an upright windscreen, a vertical
// nose with square headlights in a black grille, square black flares, a
// snorkel up the left pillar, the spare on the back door, a two-tone band
// along the bottom and white sunray steelies.
export function buildGQ(spec, cw) {
  const C = spec.car;
  const g = new THREE.Group();
  const paint = col(cw.hull), accent = col(cw.accent), trimC = col(cw.trim || '#222222'), seatC = col(cw.seat || '#3a3530');
  const paintMat = carPaint({ roughness: 0.45, clearcoat: 0.65, clearcoatRoughness: 0.18 });
  const G = -C.cgH;
  const y = (h) => G + h;
  const fa = C.wb * (1 - C.frontShare), ra = -C.wb * C.frontShare;
  const R0 = C.R0 ?? C.R;
  const yArch = y(R0);
  const yHub = -(C.cgH + (C.lift || 0)) + C.R;
  const archR = 0.56, sill = y(0.5);
  const xF = fa + 0.84, xR = ra - 1.08;
  const HW = 0.9;
  const dirt = 0x8a5a3a;

  // --- lower body: square nose, flat bonnet, flat sides, arches cut out
  {
    const dy = sill - yArch;
    const dx = Math.sqrt(archR * archR - dy * dy);
    const sA = Math.atan2(dy, dx);
    const over = (cx) => arc(cx, yArch, archR, Math.PI - sA, sA, 14);
    const pts = [
      [xR + 0.04, sill],
      [ra - dx, sill],
      ...over(ra),
      [ra + dx, sill],
      [fa - dx, sill],
      ...over(fa),
      [fa + dx, sill],
      [xF - 0.06, sill],
      [xF - 0.02, y(0.78)],
      [xF - 0.02, y(1.1)],
      [xF - 0.09, y(1.16)],
      [0.64, y(1.2)],
      [0.58, y(1.24)],
      [xR + 0.04, y(1.24)],
      [xR + 0.02, y(0.88)],
    ];
    const lower = profile(pts, HW * 2 - 0.02, 0, paint, 0.045, 2);
    dust(lower, y(0.75), y(0.48), dirt, 0.4);
    g.add(mesh(lower, paintMat));
  }

  // --- the cabin: an upright screen and a long flat roof
  const cab = [
    [0.6, y(1.22)],
    [0.28, y(1.81)],
    [0.18, y(1.86)],
    [xR + 0.12, y(1.87)],
    [xR + 0.05, y(1.82)],
    [xR + 0.05, y(1.22)],
  ];
  // (its windows are real openings: side glass, the screen, the back doors)
  const cabWin = windowCut(profile(cab, HW * 2 - 0.12, 0, paint, 0.04, 2), paintMat, 'gq', [
    [y(1.3), y(1.76), -0.53, 0, 0.52, (0.24 - 0.52) / 0.46, 0.75, 9, 1],
    [y(1.3), y(1.76), -1.47, 0, -0.63, 0, 0.75, 9, 1],
    [y(1.34), y(1.76), Math.max(-2.52, xR + 0.13), 0, -1.6, 0, 0.75, 9, 1],
    [y(1.29), y(1.8), 0.48 + (-0.32 / 0.59) * (1.29 - 1.55) - 0.07, -0.32 / 0.59, 9, 0, -1, HW - 0.13, 1],
    [y(1.31), y(1.77), -9, 0, xR + 0.1, 0, -0.69, -0.07, 0],
    [y(1.31), y(1.77), -9, 0, xR + 0.1, 0, 0.0, 0.76, 0],
  ]);
  g.add(cabWin.mesh);
  for (const s of [-1, 1]) g.add(mesh(box(2.7, 0.03, 0.03, -1.15, y(1.87), s * (HW - 0.08), trimC), CAR_MAT.trim)); // gutters

  // --- glass
  const glass = [];
  const wsA = Math.atan2(0.59, -0.32), wsLen = Math.hypot(0.32, 0.59);
  glass.push(new THREE.BoxGeometry(wsLen - 0.06, 0.012, HW * 2 - 0.26).rotateZ(wsA).translate(0.44 + 0.04, y(1.515) + 0.035, 0));
  for (const s of [-1, 1]) {
    const zz = s * (HW - 0.06 + 0.006);
    const fd = new THREE.Shape([new THREE.Vector2(0.52, y(1.3)), new THREE.Vector2(0.24, y(1.76)), new THREE.Vector2(-0.53, y(1.76)), new THREE.Vector2(-0.53, y(1.3))]);
    glass.push(new THREE.ShapeGeometry(fd).translate(0, 0, zz));
    glass.push(new THREE.PlaneGeometry(0.84, 0.46).translate(-1.05, y(1.53), zz)); // rear door
    glass.push(new THREE.PlaneGeometry(0.92, 0.42).translate(-2.06, y(1.55), zz)); // the big quarter window
  }
  glass.push(new THREE.PlaneGeometry(0.62, 0.46).rotateY(-Math.PI / 2).translate(xR + 0.004, y(1.54), -0.38));
  glass.push(new THREE.PlaneGeometry(0.76, 0.46).rotateY(-Math.PI / 2).translate(xR + 0.004, y(1.54), 0.38));
  g.add(mesh(merge(glass.map((x) => tint(x, 0xffffff))), CAR_MAT.glass, false));

  // pillars, belt line, handles, shut lines
  const frame = [];
  for (const s of [-1, 1]) {
    const zz = s * (HW - 0.055);
    frame.push(box(0.08, 0.5, 0.02, -0.58, y(1.52), zz, trimC)); // B
    frame.push(box(0.12, 0.5, 0.02, -1.54, y(1.52), zz, trimC)); // C
    frame.push(box(3.0, 0.03, 0.02, -1.05, y(1.28), zz, trimC));
    frame.push(box(0.12, 0.03, 0.03, -0.66, y(1.13), s * (HW + 0.01), trimC));
    frame.push(box(0.12, 0.03, 0.03, -1.5, y(1.13), s * (HW + 0.01), trimC));
    for (const x of [0.55, -0.6, -1.58]) frame.push(box(0.008, 0.66, 0.006, x, y(0.92), s * (HW + 0.002), 0x111111));
    frame.push(box(0.05, 0.03, 0.006, 0.82, y(1.0), s * (HW + 0.004), 0xd88a22)); // side repeater
  }
  frame.push(box(0.006, 0.98, 0.008, xR + 0.012, y(1.02), 0.0, 0x111111));
  g.add(mesh(merge(frame), CAR_MAT.trim));

  // --- the two-tone band and a pinstripe
  const band = [];
  for (const s of [-1, 1]) {
    const zz = s * (HW + 0.003);
    const segs = [
      [xR + 0.06, ra - archR - 0.02],
      [ra + archR + 0.02, fa - archR - 0.02],
      [fa + archR + 0.02, xF - 0.08],
    ];
    for (const [x0, x1] of segs) {
      band.push(box(x1 - x0, 0.16, 0.004, (x0 + x1) / 2, y(0.6), zz, accent));
      band.push(box(x1 - x0, 0.016, 0.004, (x0 + x1) / 2, y(0.72), zz, accent));
    }
  }
  g.add(mesh(merge(band), paintMat));

  // --- square black flares, wheel wells, steps, flaps
  const flares = [];
  for (const ax of [ra, fa]) {
    for (const s of [-1, 1]) {
      const t = new THREE.TorusGeometry(archR - 0.005, 0.075, 4, 7, Math.PI * 0.94);
      t.rotateZ(Math.PI * 0.03);
      t.scale(1, 1, 0.72);
      t.translate(ax, yArch, s * (HW + 0.0));
      flares.push(tint(t, 0x1c1c1c));
    }
    const liner = new THREE.CylinderGeometry(archR - 0.07, archR - 0.07, HW * 2 - 0.04, 20, 1, true, Math.PI - 1.3, 2.6);
    liner.rotateX(Math.PI / 2);
    liner.translate(ax, yArch, 0);
    g.add(mesh(tint(liner, 0x0f0f0f), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), false));
  }
  for (const s of [-1, 1]) {
    flares.push(box(fa - ra - 2 * archR - 0.12, 0.05, 0.24, (fa + ra) / 2, y(0.44), s * (HW - 0.02), 0x1c1c1c));
    flares.push(box(0.02, 0.28, 0.3, ra - archR - 0.04, y(0.34), s * (HW - 0.12), 0x161616));
    flares.push(box(0.02, 0.24, 0.3, fa - archR + 0.04, y(0.37), s * (HW - 0.12), 0x161616));
  }
  g.add(mesh(merge(flares), CAR_MAT.trim));

  // big square mirrors
  const mir = [];
  for (const s of [-1, 1]) {
    mir.push(box(0.05, 0.03, 0.14, 0.46, y(1.32), s * (HW + 0.06), 0x1c1c1c));
    mir.push(box(0.05, 0.2, 0.17, 0.44, y(1.42), s * (HW + 0.16), 0x1c1c1c));
  }
  g.add(mesh(merge(mir), CAR_MAT.trim));

  // --- the nose: one black panel, square headlights either end of the grille
  const grille = [box(0.04, 0.26, HW * 2 - 0.08, xF + 0.02, y(0.96), 0, 0x141414)];
  for (let i = 0; i < 5; i++) grille.push(box(0.02, 0.014, 0.66, xF + 0.045, y(0.87 + i * 0.045), 0, 0x55595c));
  g.add(mesh(merge(grille), CAR_MAT.metal));
  const heads = [];
  for (const s of [-1, 1]) heads.push(box(0.03, 0.17, 0.24, xF + 0.035, y(0.97), s * 0.6, 0xffffff));
  g.add(mesh(merge(heads), CAR_MAT.head, false));
  const amb = [];
  for (const s of [-1, 1]) amb.push(box(0.03, 0.07, 0.14, xF + 0.03, y(0.79), s * 0.68, 0xffffff));
  g.add(mesh(merge(amb), CAR_MAT.amber, false));

  // --- a triple-hoop steel bar with two round spotties
  const bar = [];
  const barC = 0x2a2c2e;
  bar.push(box(0.2, 0.24, HW * 2 + 0.06, xF + 0.06, y(0.6), 0, barC));
  bar.push(box(0.14, 0.06, HW * 2 + 0.02, xF + 0.08, y(0.46), 0, 0x1a1a1a));
  for (const z0 of [-0.3, 0.3]) bar.push(tube([xF + 0.1, y(0.72), z0], [xF + 0.08, y(1.16), z0], 0.035, barC));
  bar.push(tube([xF + 0.08, y(1.16), -0.3], [xF + 0.08, y(1.16), 0.3], 0.035, barC));
  for (const s of [-1, 1]) {
    bar.push(tube([xF + 0.1, y(0.72), s * 0.82], [xF + 0.02, y(1.06), s * 0.84], 0.03, barC));
    bar.push(tube([xF + 0.02, y(1.06), s * 0.84], [xF + 0.08, y(1.12), s * 0.36], 0.03, barC));
  }
  g.add(mesh(merge(bar), CAR_MAT.metal));
  const spots = [], spotBody = [];
  for (const s of [-1, 1]) {
    spotBody.push(cyl(0.095, 0.08, 0.12, xF + 0.08, y(1.25), s * 0.2, 0x151515, 18, 0, Math.PI / 2));
    spots.push(cyl(0.085, 0.085, 0.01, xF + 0.145, y(1.25), s * 0.2, 0xffffff, 18, 0, Math.PI / 2));
  }
  g.add(mesh(merge(spotBody), CAR_MAT.trim));
  g.add(mesh(merge(spots), CAR_MAT.spot, false));
  g.add(mesh(merge([tube([xF + 0.06, y(1.12), 0.7], [xF - 0.02, y(2.2), 0.7], 0.008, 0x111111, 5)]), CAR_MAT.trim, false)); // UHF aerial

  // --- the snorkel: up the left-hand pillar to a ram head above the roof
  {
    const zz = -(HW + 0.07);
    const sn = [
      tube([0.95, y(1.0), zz], [0.95, y(1.19), zz], 0.055, 0x1a1a1a),
      tube([0.95, y(1.19), zz], [0.6, y(1.3), zz], 0.055, 0x1a1a1a),
      tube([0.6, y(1.3), zz], [0.3, y(1.9), zz], 0.055, 0x1a1a1a),
      box(0.22, 0.13, 0.15, 0.33, y(1.98), zz, 0x1a1a1a),
      box(0.02, 0.09, 0.12, 0.45, y(1.98), zz, 0x2c2c2c),
      box(0.1, 0.04, 0.1, 0.6, y(1.26), zz + 0.05, 0x1a1a1a),
    ];
    g.add(mesh(merge(sn), CAR_MAT.trim));
  }

  // --- the back: tall corner lights, step bar, hitch, barn doors, the spare on the door
  const tails = [];
  for (const s of [-1, 1]) tails.push(box(0.03, 0.42, 0.13, xR - 0.0, y(1.06), s * (HW - 0.07), 0xb81a1a));
  const tailMesh = mesh(merge(tails), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0x330000 }), false);
  g.add(tailMesh);
  const rear = [box(0.18, 0.18, HW * 2, xR - 0.03, y(0.58), 0, 0x1e1e1e), box(0.28, 0.06, 0.08, xR - 0.16, y(0.5), 0, 0x2a2a2a), cyl(0.03, 0.03, 0.05, xR - 0.27, y(0.56), 0, 0x8a8a8a, 10)];
  rear.push(box(0.01, 0.02, HW * 2 - 0.2, xR + 0.035, y(1.27), 0, 0x8c8c8c));
  rear.push(box(0.012, 0.15, 0.5, xR + 0.03, y(0.8), -0.4, 0xf2f2ee));
  rear.push(box(0.014, 0.04, 0.5, xR + 0.028, y(0.86), -0.4, 0x7a1a1a));
  for (const yy of [0.95, 1.58]) for (const zz of [-0.84, 0.84]) rear.push(box(0.04, 0.08, 0.05, xR + 0.03, y(yy), zz, 0x1a1a1a));
  // the wheel carrier on the right-hand door
  rear.push(box(0.04, 0.5, 0.06, xR - 0.02, y(1.05), 0.42, 0x1c1c1c));
  g.add(mesh(merge(rear), CAR_MAT.metal));

  // --- a flat tray rack with jerry cans and a swag
  const rack = [];
  const rC = 0x1c1d1e, rY = y(1.98), rx0 = 0.05, rx1 = xR + 0.25, rz = HW - 0.05;
  for (const s2 of [-1, 1]) {
    rack.push(box(rx0 - rx1, 0.04, 0.04, (rx0 + rx1) / 2, rY, s2 * rz, rC));
    for (const xx of [rx0 - 0.15, (rx0 + rx1) / 2, rx1 + 0.15]) rack.push(box(0.06, 0.12, 0.05, xx, y(1.92), s2 * (HW - 0.08), rC));
  }
  for (let k = 0; k <= 10; k++) rack.push(box(0.03, 0.025, rz * 2, rx1 + ((rx0 - rx1) * k) / 10, rY, 0, rC));
  g.add(mesh(merge(rack), CAR_MAT.trim));
  g.add(
    mesh(
      merge([
        box(0.34, 0.32, 0.18, -1.95, rY + 0.18, -0.5, 0x3d5a2e), // jerry cans
        box(0.34, 0.32, 0.18, -1.95, rY + 0.18, -0.3, 0xb3261e),
        cyl(0.17, 0.17, 1.1, -0.9, rY + 0.18, 0.15, 0x2d3a4a, 14, Math.PI / 2), // a swag
        box(1.0, 0.03, 0.12, -0.6, rY + 0.03, -0.62, 0x6b5a3a), // a shovel handle
        box(0.24, 0.02, 0.18, -0.05, rY + 0.03, -0.62, 0x3a3a3a),
      ]),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    ),
  );

  // --- under it
  const under = [];
  for (const s of [-1, 1]) under.push(box(xF - xR - 0.4, 0.14, 0.08, (xF + xR) / 2, y(0.52), s * 0.46, 0x161616));
  under.push(box(0.9, 0.22, 0.75, ra + 0.6, y(0.52), 0, 0x1a1a1a));
  under.push(box(0.5, 0.2, 0.4, 0.1, y(0.44), -0.05, 0x202020));
  under.push(tube([0.6, y(0.42), -0.35], [xR + 0.1, y(0.42), -0.55], 0.03, 0x3a3a3a));
  g.add(mesh(merge(under), CAR_MAT.trim));

  // --- inside
  const inside = [box(0.4, 0.25, HW * 2 - 0.25, 0.44, y(1.16), 0, 0x1c1c1c)];
  for (const s of [-1, 1]) {
    inside.push(box(0.5, 0.12, 0.5, -0.25, y(0.86), s * 0.42, seatC));
    inside.push(box(0.12, 0.65, 0.5, -0.5, y(1.16), s * 0.42, seatC));
  }
  inside.push(box(0.55, 0.12, 1.5, -1.25, y(0.86), 0, seatC));
  inside.push(box(0.12, 0.6, 1.5, -1.5, y(1.13), 0, seatC));
  for (const s of [-1, 1]) inside.push(box(0.1, 0.12, 0.24, -0.51, y(1.54), s * 0.42, seatC)); // head rests
  inside.push(box(0.6 - (xR + 0.06), 0.02, HW * 2 - 0.16, (0.6 + xR + 0.06) / 2, y(1.289), 0, 0x121212)); // the dark of the cabin under the window line
  g.add(mesh(merge(inside), CAR_MAT.inside, false));
  const steerWheel = new THREE.Group();
  steerWheel.position.set(0.2, y(1.32), 0.42);
  steerWheel.rotation.z = -1.15;
  const swSpin = new THREE.Group();
  swSpin.add(mesh(merge([tint(new THREE.TorusGeometry(0.2, 0.018, 6, 24).rotateY(Math.PI / 2), 0x1a1a1a), box(0.02, 0.3, 0.03, 0, 0, 0, 0x222222)]), CAR_MAT.trim, false));
  steerWheel.add(swSpin);
  g.add(steerWheel);

  // --- wheels: white sunray steelies; the spare hangs on the door
  const wg = wheelGeo(C.R, 0.195, C.tyreW || 0.27, 0xe9e9e4, 'sunray');
  {
    const sp = new THREE.Group();
    sp.position.set(xR - 0.2, y(1.08), 0.42);
    const f = new THREE.Group();
    f.rotation.y = -Math.PI / 2;
    f.add(mesh(wg.rubber, CAR_MAT.rubber), mesh(wg.rim, CAR_MAT.metal));
    sp.add(f);
    g.add(sp);
  }
  const { corners, axles, springs, springTopY } = runningGear(g, C, fa, ra, yHub, yArch, wg, { coilC: 0x2f4a86, shockC: 0x1c1c1c, springTop: 0.34 });
  return { group: g, corners, axles, springs, steerWheel: swSpin, tail: tailMesh, yHub, yArch, springTopY, cabWin };
}

// ------------------------------------------------------------------ the desert truck
// A desert race truck: fibreglass nose and fenders, a cab with a roof scoop
// and a light bar, two spares in the bed under the cage. Long travel: A-arms
// and coilovers up front, a four-link rear axle on big bypass shocks. The
// arms, links and shocks are aimed at the wheels every frame (gear()).
const _down = new THREE.Vector3(0, -1, 0), _dir = new THREE.Vector3();
// point a part built along -Y (unit length) from `top` to `bot`
function aim(o, top, bot) {
  o.position.copy(top);
  _dir.subVectors(bot, top);
  const L = _dir.length() || 1e-3;
  o.quaternion.setFromUnitVectors(_down, _dir.multiplyScalar(1 / L));
  o.scale.set(1, L, 1);
}
// a seven-segment race number, drawn in boxes on the x-y plane
function raceNumber(text, x0, y0, z, h, dir, c) {
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abfgcd' };
  const w = h * 0.55, t = h * 0.14, out = [];
  [...text].forEach((ch, k) => {
    const cx = x0 + dir * k * (w + h * 0.22);
    const segs = SEG[ch] || '';
    const put = (s, sx, sy, ww, hh) => segs.includes(s) && out.push(box(ww, hh, 0.006, cx + dir * sx, y0 + sy, z, c));
    put('a', 0, h / 2 - t / 2, w, t);
    put('g', 0, 0, w, t);
    put('d', 0, -h / 2 + t / 2, w, t);
    put('f', -w / 2 + t / 2, h / 4, t, h / 2);
    put('b', w / 2 - t / 2, h / 4, t, h / 2);
    put('e', -w / 2 + t / 2, -h / 4, t, h / 2);
    put('c', w / 2 - t / 2, -h / 4, t, h / 2);
  });
  return out;
}

export function buildTrophy(spec, cw) {
  const C = spec.car;
  const g = new THREE.Group();
  const paint = col(cw.hull), roofC = col(cw.deck ?? cw.hull), accent = col(cw.accent), trimC = col(cw.trim || '#1a1a1a'), seatC = col(cw.seat || '#222222');
  const paintMat = carPaint({ roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.08 });
  const G = -C.cgH;
  const y = (h) => G + h;
  const fa = C.wb * (1 - C.frontShare), ra = -C.wb * C.frontShare;
  const R0 = C.R0 ?? C.R;
  const yArch = y(R0);
  const yHub = -(C.cgH + (C.lift || 0)) + C.R;
  const xF = fa + 1.05, xR = ra - 1.25;
  const tubeC = 0x2a2c2f;
  const dirt = 0x9a7350;

  // --- the nose: a long low bonnet between two tall fenders
  {
    const hood = profile(
      [
        [0.5, y(0.78)],
        [xF - 0.22, y(0.78)],
        [xF - 0.02, y(0.9)],
        [xF - 0.04, y(1.04)],
        [xF - 0.3, y(1.12)],
        [0.62, y(1.24)],
        [0.5, y(1.25)],
      ],
      1.36, 0, paint, 0.05, 2,
    );
    g.add(mesh(hood, paintMat));
    const archF = 0.7, archY = y(0.6);
    for (const s of [-1, 1]) {
      const pts = [[0.45, y(0.6)], ...arc(fa, archY, archF, Math.PI, 0, 18), [xF - 0.16, y(0.6)], [xF - 0.1, y(0.72)], [xF - 0.14, y(0.98)], [fa + 0.62, y(1.18)], [fa + 0.3, y(1.32)], [fa - 0.05, y(1.37)], [fa - 0.4, y(1.36)], [fa - 0.7, y(1.31)], [0.45, y(1.27)]];
      const f = profile(pts, 0.44, s * 0.89, paint, 0.05, 2);
      dust(f, y(0.9), y(0.62), dirt, 0.35);
      g.add(mesh(f, paintMat));
    }
  }

  // --- doors and the cab
  let cabWin;
  {
    const doors = profile([[-0.76, y(0.64)], [0.5, y(0.64)], [0.56, y(0.8)], [0.56, y(1.24)], [-0.76, y(1.24)]], 1.72, 0, paint, 0.04, 2);
    dust(doors, y(0.85), y(0.62), dirt, 0.35);
    g.add(mesh(doors, paintMat));
    // (open windows: the nets, the screen and the back window)
    cabWin = windowCut(profile([[0.56, y(1.22)], [0.06, y(1.84)], [-0.04, y(1.89)], [-0.62, y(1.89)], [-0.7, y(1.84)], [-0.72, y(1.22)]], 1.5, 0, roofC, 0.04, 2), paintMat, 'trophy', [
      [y(1.3), y(1.8), -0.6, 0, 0.48, -0.8, 0.66, 9, 1],
      [y(1.29), y(1.82), 0.345 + (-0.5 / 0.62) * (1.29 - 1.56) - 0.07, -0.5 / 0.62, 9, 0, -1, 0.65, 1],
      [y(1.38), y(1.78), -9, 0, -0.69, 0, -1, 0.55, 1],
    ]);
    g.add(cabWin.mesh);
  }

  // --- the bed sides: high cut-outs over the rear wheels for all that travel
  {
    const archR = 0.74, aY = y(0.72), bot = y(0.86);
    const dy = bot - aY, dx = Math.sqrt(archR * archR - dy * dy), sA = Math.atan2(dy, dx);
    const pts = [[xR + 0.02, bot], [ra - dx, bot], ...arc(ra, aY, archR, Math.PI - sA, sA, 16), [ra + dx, bot], [-0.74, bot], [-0.74, y(1.32)], [ra + 0.25, y(1.52)], [ra - 0.45, y(1.52)], [xR + 0.12, y(1.36)], [xR + 0.02, y(1.3)]];
    for (const s of [-1, 1]) {
      const p = profile(pts, 0.14, s * 0.92, paint, 0.04, 2);
      dust(p, y(1.05), y(0.86), dirt, 0.3);
      g.add(mesh(p, paintMat));
    }
    g.add(mesh(merge([box(-0.76 - xR, 0.04, 1.56, (xR - 0.76) / 2, y(1.1), 0, 0x232426)]), CAR_MAT.trim));
  }

  // --- glass: the screen, side windows and the back window
  {
    const gl = [];
    const wsA = Math.atan2(0.62, -0.5), wsLen = Math.hypot(0.5, 0.62);
    gl.push(new THREE.BoxGeometry(wsLen - 0.08, 0.012, 1.3).rotateZ(wsA).translate(0.31 + 0.035, y(1.53) + 0.03, 0));
    for (const s of [-1, 1]) {
      const sh = new THREE.Shape([new THREE.Vector2(0.48, y(1.3)), new THREE.Vector2(0.08, y(1.8)), new THREE.Vector2(-0.6, y(1.8)), new THREE.Vector2(-0.6, y(1.3))]);
      gl.push(new THREE.ShapeGeometry(sh).translate(0, 0, s * 0.756));
    }
    gl.push(new THREE.PlaneGeometry(1.1, 0.4).rotateY(-Math.PI / 2).translate(-0.765, y(1.58), 0));
    g.add(mesh(merge(gl.map((x) => tint(x, 0xffffff))), CAR_MAT.glass, false));
    // window nets and the pillar
    const net = [];
    for (const s of [-1, 1]) {
      const zz = s * 0.762;
      for (let k = 0; k < 6; k++) net.push(box(0.008, 0.46, 0.006, -0.55 + k * 0.1, y(1.53), zz, 0x111111));
      for (let k = 0; k < 4; k++) net.push(box(0.6, 0.008, 0.006, -0.27, y(1.36 + k * 0.12), zz, 0x111111));
      net.push(box(0.06, 0.6, 0.02, -0.66, y(1.53), zz, roofC.clone().multiplyScalar(0.6)));
    }
    g.add(mesh(merge(net), CAR_MAT.trim, false));
  }

  // --- livery: a sweep down the doors, hood stripes, number boards
  {
    const liv = [];
    for (const s of [-1, 1]) {
      const zz = s * 0.863;
      const sw = new THREE.BoxGeometry(1.28, 0.09, 0.006).rotateZ(0.07).translate(-0.12, y(1.15), zz);
      liv.push(tint(sw, accent));
      liv.push(tint(new THREE.BoxGeometry(1.28, 0.025, 0.006).rotateZ(0.07).translate(-0.12, y(1.065), zz), accent));
      // number board on the door
      liv.push(box(0.56, 0.34, 0.006, -0.18, y(0.84), zz, 0xf2f2ee));
      liv.push(box(0.6, 0.38, 0.004, -0.18, y(0.84), s * 0.861, accent));
      liv.push(...raceNumber('27', -0.18 - s * 0.11, y(0.84), s * 0.867, 0.24, s, 0x121212));
      // bed side: an accent line along the top edge, over the wheel
      const edge = [[-0.74, y(1.285)], [ra + 0.25, y(1.485)], [ra - 0.45, y(1.485)], [xR + 0.12, y(1.325)]];
      for (let k = 0; k < 3; k++) {
        const [x0, y0] = edge[k], [x1, y1] = edge[k + 1];
        liv.push(tint(new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) + 0.02, 0.05, 0.006).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2, s * 0.993), accent));
      }
    }
    for (const zz of [-0.14, 0.14]) {
      const st = new THREE.BoxGeometry(1.85, 0.006, 0.1).rotateZ(-0.065).translate(1.545, y(1.18) + 0.053, zz);
      liv.push(tint(st, accent));
    }
    g.add(mesh(merge(liv), paintMat));
  }

  // --- front: race lights in the nose, a tube bumper, a skid plate
  {
    const heads = [];
    for (const s of [-1, 1]) heads.push(box(0.02, 0.05, 0.36, xF + 0.035, y(0.97), s * 0.36, 0xffffff));
    for (const s of [-1, 1]) heads.push(box(0.02, 0.1, 0.16, xF + 0.13, y(0.83), s * 0.44, 0xffffff)); // bumper pods
    g.add(mesh(merge(heads), CAR_MAT.head, false));
    const nose = [box(0.03, 0.1, 0.5, xF - 0.02, y(0.86), 0, 0x111111)];
    for (let k = 0; k < 3; k++) nose.push(box(0.02, 0.012, 0.46, xF - 0.005, y(0.83 + k * 0.03), 0, 0x3a3a3a));
    for (const s of [-1, 1]) nose.push(box(0.1, 0.14, 0.2, xF + 0.06, y(0.83), s * 0.44, 0x161616));
    g.add(mesh(merge(nose), CAR_MAT.trim));
    const bump = [];
    bump.push(tube([xF + 0.1, y(0.72), -0.72], [xF + 0.1, y(0.72), 0.72], 0.035, accent));
    for (const s of [-1, 1]) {
      bump.push(tube([xF + 0.1, y(0.72), s * 0.72], [fa + 0.55, y(0.62), s * 0.5], 0.03, accent));
      bump.push(tube([xF + 0.1, y(0.72), s * 0.3], [xF - 0.12, y(1.0), s * 0.3], 0.03, accent));
    }
    g.add(mesh(merge(bump), CAR_MAT.metal));
    g.add(mesh(merge([box(1.1, 0.03, 0.8, fa + 0.3, y(0.52), 0, 0x3a3c3f), tint(new THREE.BoxGeometry(0.5, 0.03, 0.8).rotateZ(0.3).translate(xF - 0.04, y(0.6), 0), 0x3a3c3f)]), CAR_MAT.metal));
  }

  // --- roof: light bar, scoop, mirrors
  {
    const lb = [box(0.12, 0.1, 1.34, 0.02, y(2.0), 0, 0x161616)];
    for (const s of [-1, 1]) lb.push(box(0.05, 0.12, 0.05, -0.02, y(1.94), s * 0.55, 0x161616));
    lb.push(box(0.36, 0.13, 0.44, -0.34, y(1.95), 0, roofC.clone().multiplyScalar(0.85)));
    lb.push(box(0.02, 0.09, 0.38, -0.155, y(1.95), 0, 0x0c0c0c));
    for (const s of [-1, 1]) {
      lb.push(box(0.04, 0.03, 0.12, 0.42, y(1.34), s * 0.82, 0x161616));
      lb.push(box(0.04, 0.1, 0.14, 0.41, y(1.4), s * 0.9, 0x161616));
    }
    g.add(mesh(merge(lb), CAR_MAT.trim));
    g.add(mesh(merge([box(0.012, 0.07, 1.26, 0.085, y(2.0), 0, 0xffffff)]), CAR_MAT.spot, false));
  }

  // --- the cage over the bed, the tail light bar, the rear bumper
  const tl = [box(0.03, 0.05, 1.2, xR + 0.13, y(1.42), 0, 0xd01818)];
  for (const s of [-1, 1]) tl.push(box(0.03, 0.12, 0.12, xR + 0.14, y(1.0), s * 0.62, 0xd01818));
  const tailMesh = mesh(merge(tl), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0x330000 }), false);
  g.add(tailMesh);
  {
    const cg = [];
    const stay = (s) => [[-0.66, y(1.88), s * 0.66], [xR + 0.18, y(1.36), s * 0.74]];
    for (const s of [-1, 1]) {
      const [a, b2] = stay(s);
      cg.push(tube(a, b2, 0.032, tubeC));
      cg.push(tube([xR + 0.18, y(1.36), s * 0.74], [xR + 0.18, y(0.9), s * 0.74], 0.03, tubeC));
      cg.push(tube([-0.8, y(1.12), s * 0.74], [-1.08, y(1.76), s * 0.67], 0.03, tubeC)); // shock tower legs
      cg.push(tube([-1.75, y(1.12), s * 0.74], [-1.27, y(1.716), s * 0.685], 0.03, tubeC));
    }
    for (const [xx, yy, zz] of [[-1.62, 1.6, 0.7], [xR + 0.18, 1.36, 0.74], [xR + 0.18, 0.92, 0.74]]) cg.push(tube([xx, y(yy), -zz], [xx, y(yy), zz], 0.03, tubeC));
    // inside the cab: the A pillars and the halo
    for (const s of [-1, 1]) cg.push(tube([0.5, y(1.26), s * 0.68], [0.04, y(1.82), s * 0.66], 0.025, tubeC));
    g.add(mesh(merge(cg), CAR_MAT.metal));
    g.add(mesh(merge([box(0.03, 0.08, 0.08, xR + 0.13, y(1.5), -0.2, 0xffffff), box(0.03, 0.08, 0.08, xR + 0.13, y(1.5), 0.2, 0xffffff)]), CAR_MAT.amber, false));
    const rb = [tube([xR - 0.02, y(0.8), -0.78], [xR - 0.02, y(0.8), 0.78], 0.035, accent)];
    for (const s of [-1, 1]) rb.push(tube([xR - 0.02, y(0.8), s * 0.78], [xR + 0.18, y(0.92), s * 0.74], 0.03, accent));
    g.add(mesh(merge(rb), CAR_MAT.metal));
    // a receiver and tow ball for the boat trailer
    const [hx, hy] = C.hitch || [xR - 0.2, y(0.74)];
    g.add(mesh(merge([box(xR + 0.25 - hx, 0.07, 0.07, (xR + 0.25 + hx) / 2 + 0.03, hy - 0.06, 0, 0x1e1e1e), box(0.03, 0.12, 0.2, xR + 0.25, hy - 0.04, 0, 0x1e1e1e), cyl(0.028, 0.028, 0.05, hx, hy - 0.01, 0, 0x8a8a8a, 10), tint(new THREE.SphereGeometry(0.03, 10, 8).translate(hx, hy + 0.03, 0), 0x8a8a8a)]), CAR_MAT.metal));
  }

  // --- under it: rails, engine and box, exhausts, the fuel cell
  {
    const u = [];
    for (const s of [-1, 1]) {
      u.push(tube([fa + 0.7, y(0.62), s * 0.42], [ra + 0.9, y(0.62), s * 0.44], 0.04, tubeC));
      u.push(tube([ra + 0.9, y(0.62), s * 0.44], [ra + 0.45, y(1.06), s * 0.46], 0.04, tubeC));
      u.push(tube([ra + 0.45, y(1.06), s * 0.46], [xR + 0.2, y(1.06), s * 0.46], 0.04, tubeC));
    }
    u.push(box(1.0, 0.42, 0.62, fa - 0.25, y(0.9), 0, 0x1c1c1c)); // the V8
    u.push(box(0.7, 0.26, 0.36, 0.25, y(0.74), 0, 0x252525)); // the race box
    u.push(box(0.5, 0.3, 1.0, -0.98, y(1.26), 0, 0x1b1b1b)); // the fuel cell behind the cab
    u.push(box(1.2, 0.03, 0.9, 0.0, y(0.6), 0, 0x3a3c3f)); // belly skid
    g.add(mesh(merge(u), CAR_MAT.trim));
    const ex = [];
    for (const s of [-1, 1]) ex.push(tube([fa - 0.4, y(0.72), s * 0.32], [xR + 0.05, y(0.98), s * 0.28], 0.04, 0xa8a8a8));
    for (const s of [-1, 1]) ex.push(cyl(0.05, 0.05, 0.1, xR + 0.02, y(0.98), s * 0.28, 0x707070, 12, 0, Math.PI / 2));
    g.add(mesh(merge(ex), CAR_MAT.metal));
  }

  // --- inside: two race seats, the dash, a wheel on the left
  {
    const ins = [box(0.3, 0.22, 1.36, 0.42, y(1.2), 0, 0x161616)];
    for (const s of [-1, 1]) {
      ins.push(box(0.46, 0.1, 0.42, -0.3, y(0.92), s * 0.36, seatC));
      ins.push(box(0.12, 0.72, 0.44, -0.53, y(1.26), s * 0.36, seatC));
      ins.push(box(0.14, 0.2, 0.08, -0.5, y(1.5), s * 0.36 + 0.18, seatC));
      ins.push(box(0.14, 0.2, 0.08, -0.5, y(1.5), s * 0.36 - 0.18, seatC));
    }
    ins.push(box(1.26, 0.02, 1.46, -0.09, y(1.287), 0, 0x121212)); // the dark of the cab under the window line
    g.add(mesh(merge(ins), CAR_MAT.inside, false));
  }
  const steerWheel = new THREE.Group();
  steerWheel.position.set(0.18, y(1.36), -0.36);
  steerWheel.rotation.z = -1.1;
  const swSpin = new THREE.Group();
  swSpin.add(mesh(merge([tint(new THREE.TorusGeometry(0.17, 0.018, 6, 24).rotateY(Math.PI / 2), 0x1a1a1a), box(0.02, 0.26, 0.03, 0, 0, 0, 0x222222), box(0.02, 0.03, 0.26, 0, 0.02, 0, 0x222222)]), CAR_MAT.trim, false));
  steerWheel.add(swSpin);
  g.add(steerWheel);

  // --- wheels: 40s on beadlocks; two spares leaning in the bed
  const wg = wheelGeo(C.R, 0.216, C.tyreW || 0.34, 0xb9bcbf, 'beadlock');
  for (const xs of [-1.35, -2.2]) {
    const sp = new THREE.Group();
    sp.position.set(xs, y(1.12) + 0.42 * (C.R / 0.51), 0);
    const tilt = new THREE.Group();
    tilt.rotation.z = (Math.PI * 2) / 3;
    const f = new THREE.Group();
    f.rotation.y = Math.PI / 2;
    f.add(mesh(wg.rubber, CAR_MAT.rubber), mesh(wg.rim, CAR_MAT.metal));
    tilt.add(f);
    sp.add(tilt);
    g.add(sp);
  }
  
  // the wheels themselves (each on its own corner: up/down, steer, spin)
  const corners = [];
  for (const [x, s] of [[fa, -1], [fa, 1], [ra, -1], [ra, 1]]) {
    const corner = new THREE.Group();
    corner.position.set(x, yHub, (s * C.track) / 2);
    const spin = new THREE.Group();
    const flip = new THREE.Group();
    if (s < 0) flip.rotation.y = Math.PI;
    flip.add(mesh(wg.rubber, CAR_MAT.rubber), mesh(wg.rim, CAR_MAT.metal));
    spin.add(flip);
    corner.add(spin);
    // the brake disc and (up front) the upright that steers
    const hubParts = [cyl(0.17, 0.17, 0.025, 0, 0, -s * 0.12, 0x6a6c6e, 20, Math.PI / 2), box(0.12, 0.08, 0.06, 0.12, 0.08, -s * 0.13, 0xb02020)];
    if (x > 0) hubParts.push(box(0.08, 0.38, 0.08, 0, 0.02, -s * 0.2, 0x2a2c2f));
    corner.add(mesh(merge(hubParts), CAR_MAT.metal));
    g.add(corner);
    corners.push({ corner, spin, x, z: (s * C.track) / 2 });
  }

  // --- front: upper and lower A-arms on each side (pivot inboard, swing in y-z)
  const armGeo = (s, spread, r) => merge([tube([spread, 0, 0], [0, 0, s], r, tubeC), tube([-spread, 0, 0], [0, 0, s], r, tubeC), box(0.08, 0.05, 0.06, 0, 0, s, 0x3a3c3f)]);
  const arms = [];
  for (const s of [-1, 1]) {
    for (const [yy, zIn, zOut, off, spread] of [[0.56, 0.38, 0.8, -0.14, 0.22], [0.88, 0.45, 0.83, 0.18, 0.17]]) {
      const o = mesh(armGeo(s, spread, 0.026), CAR_MAT.metal);
      o.position.set(fa, y(yy), s * zIn);
      g.add(o);
      arms.push({ o, s, zIn, zOut, off, corner: corners[s < 0 ? 0 : 1].corner });
    }
  }
  // links and shafts (unit length along -Y, aimed between two points)
  const rodG = (r, c) => merge([cyl(r, r, 1, 0, -0.5, 0, c, 8)]);
  const coilover = (c) => merge([cyl(0.045, 0.045, 0.55, 0, -0.275, 0, 0x2a2c2f, 10), cyl(0.018, 0.018, 0.5, 0, -0.75, 0, 0xc9ccd0, 8), coilGeo(0.08, 0.014, 7, c)]);
  const bypassG = merge([cyl(0.052, 0.052, 0.6, 0, -0.3, 0, 0xb8bcc0, 12), cyl(0.012, 0.012, 0.44, 0.065, -0.3, 0, 0xc9a227, 6), cyl(0.012, 0.012, 0.44, -0.035, -0.3, 0.056, 0xc9a227, 6), cyl(0.012, 0.012, 0.44, -0.035, -0.3, -0.056, 0xc9a227, 6), cyl(0.02, 0.02, 0.4, 0, -0.8, 0, 0xd8dbde, 8)]);
  const coilG = coilover(accent);
  const shocks = [];
  const add = (geo, top, bot) => {
    const o = mesh(geo, CAR_MAT.metal);
    g.add(o);
    shocks.push({ o, top, bot });
    return o;
  };
  const V = (a, b2, c) => new THREE.Vector3(a, b2, c);
  // front: a coilover and a bypass per side, down to the lower arm
  for (const s of [-1, 1]) {
    add(coilG, V(fa - 0.06, y(1.18), s * 0.5), { arm: arms[s < 0 ? 0 : 2], t: 0.74, dx: -0.06 });
    add(bypassG, V(fa + 0.12, y(1.16), s * 0.52), { arm: arms[s < 0 ? 0 : 2], t: 0.7, dx: 0.12 });
    // the CV shaft from the front diff out to the hub
    add(rodG(0.03, 0x2a2a2a), V(fa, y(0.6), s * 0.24), { corner: corners[s < 0 ? 0 : 1].corner, dy: 0, dz: -s * 0.16 });
  }
  // rear: the axle on four links, two shocks a side
  const axle = new THREE.Group();
  axle.position.set(ra, yHub, 0);
  axle.add(mesh(merge([cyl(0.065, 0.065, C.track - 0.2, 0, 0, 0, 0x1b1b1b, 10, Math.PI / 2), tint(new THREE.SphereGeometry(0.19, 14, 10).scale(1, 0.95, 1.05), 0x2a2c2f), cyl(0.11, 0.07, 0.2, 0.18, 0, 0, 0x2a2c2f, 10, 0, Math.PI / 2)]), CAR_MAT.metal));
  g.add(axle);
  const axleAt = (z, dy) => ({ axle: true, z, dy });
  for (const s of [-1, 1]) {
    add(rodG(0.032, tubeC), V(ra + 1.25, y(0.62), s * 0.5), Object.assign(axleAt(s * 0.56, -0.13), { dx: 0.02 }));
    add(rodG(0.028, tubeC), V(ra + 0.9, y(0.98), s * 0.26), Object.assign(axleAt(s * 0.22, 0.17), { dx: 0.02 }));
    add(coilG, V(-1.08, y(1.76), s * 0.67), Object.assign(axleAt(s * 0.7, 0.06), { dx: 0.1 }));
    add(bypassG, V(-1.27, y(1.716), s * 0.685), Object.assign(axleAt(s * 0.64, 0.05), { dx: -0.07 }));
  }
  add(rodG(0.04, 0x2a2a2a), V(0.0, y(0.72), 0), Object.assign(axleAt(0, 0), { dx: 0.26 })); // the driveshaft
  g.add(mesh(merge([box(0.3, 0.24, 0.34, fa, y(0.6), 0, 0x2a2c2f)]), CAR_MAT.trim));

  const P = new THREE.Vector3(), Q = new THREE.Vector3();
  function gear() {
    // the axle sits on its hubs: lift and twist
    const L = corners[2].corner.position, Rr = corners[3].corner.position;
    axle.position.y = (L.y + Rr.y) / 2;
    axle.rotation.x = Math.atan2(L.y - Rr.y, C.track);
    for (const a of arms) {
      const dy = a.corner.position.y + a.off - a.o.position.y;
      const dz = a.zOut - a.zIn;
      a.o.rotation.x = Math.atan2(-a.s * dy, dz);
      a.o.scale.z = Math.hypot(dy, dz);
      a.len = a.o.scale.z;
      a.dy = dy;
    }
    for (const sh of shocks) {
      const b2 = sh.bot;
      if (b2.arm) {
        const a = b2.arm;
        Q.set(fa + b2.dx, a.o.position.y + a.dy * b2.t, a.s * (a.zIn + (a.zOut - a.zIn) * b2.t));
      } else if (b2.corner) Q.set(b2.corner.position.x, b2.corner.position.y + b2.dy, b2.corner.position.z + b2.dz);
      else {
        const t = (b2.z + C.track / 2) / C.track;
        Q.set(ra + (b2.dx || 0), L.y + (Rr.y - L.y) * t + b2.dy, b2.z);
      }
      P.copy(sh.top);
      aim(sh.o, P, Q);
    }
  }
  gear();
  return { group: g, corners, axles: [axle], springs: [], steerWheel: swSpin, tail: tailMesh, yHub, yArch, gear, seat: new THREE.Vector3(-0.3, y(1.35), -0.36), cabWin };
}

// ------------------------------------------------------------------ running gear
// the moving parts every 4WD shares: four wheels on two solid axles, each
// on a coil and a shock (the coils hang from the body over the axle)
function runningGear(g, C, fa, ra, yHub, yArch, wg, opt = {}) {
  const corners = [];
  for (const w of [
    [fa, -1],
    [fa, 1],
    [ra, -1],
    [ra, 1],
  ]) {
    const corner = new THREE.Group();
    corner.position.set(w[0], yHub, (w[1] * C.track) / 2);
    const spin = new THREE.Group();
    const flip = new THREE.Group();
    if (w[1] < 0) flip.rotation.y = Math.PI;
    flip.add(mesh(wg.rubber, CAR_MAT.rubber), mesh(wg.rim, CAR_MAT.metal));
    spin.add(flip);
    corner.add(spin);
    g.add(corner);
    corners.push({ corner, spin, x: w[0], z: (w[1] * C.track) / 2 });
  }
  const axles = [];
  for (const ax of [fa, ra]) {
    const grp = new THREE.Group();
    grp.position.set(ax, yHub, 0);
    const half = C.track / 2 - 0.12;
    const parts = [cyl(0.055, 0.055, half * 2, 0, 0, 0, 0x1b1b1b, 10, Math.PI / 2), tint(new THREE.SphereGeometry(0.16, 14, 10).scale(1, 0.95, 1.1).translate(0, -0.02, ax > 0 ? 0.12 : 0), 0x1f1f1f)];
    parts.push(cyl(0.1, 0.06, 0.18, ax > 0 ? -0.15 : 0.15, 0, ax > 0 ? 0.12 : 0, 0x1f1f1f, 10, 0, Math.PI / 2));
    grp.add(mesh(merge(parts), CAR_MAT.trim));
    g.add(grp);
    axles.push(grp);
  }
  const coilG = coilGeo(0.075, 0.012, 7, opt.coilC ?? 0x8a1c1c);
  const shockG = merge([cyl(0.028, 0.028, 1, 0, -0.5, 0, opt.shockC ?? 0xc9a227, 8)]);
  const springs = [];
  const springTopY = yArch + (opt.springTop ?? 0.32);
  for (const [i, ax] of [[0, fa], [1, fa], [2, ra], [3, ra]]) {
    const s = i % 2 ? 1 : -1;
    const zc = (s * C.springTrack) / 2;
    const coil = mesh(coilG, CAR_MAT.metal);
    coil.position.set(ax + (ax > 0 ? -0.02 : 0.05), springTopY, zc);
    const shock = mesh(shockG, CAR_MAT.metal);
    shock.position.set(ax + (ax > 0 ? 0.12 : -0.14), springTopY + 0.05, zc + s * 0.04);
    g.add(coil, shock);
    springs.push({ coil, shock, zc });
  }
  return { corners, axles, springs, springTopY };
}

// (lower body outline with the arches cut out of the bottom edge, front to back)
function lowerOutline(ra, fa, yHub, R, sill, xR, xF, y) {
  const dy = sill - yHub;
  const dx = Math.sqrt(R * R - dy * dy);
  const s = Math.atan2(dy, dx);
  const archOver = (cx) => arc(cx, yHub, R, Math.PI - s, s, 16); // left end (back) up and over to the right end (front)
  return [
    [xR + 0.06, sill],
    [ra - dx, sill],
    ...archOver(ra),
    [ra + dx, sill],
    [fa - dx, sill],
    ...archOver(fa),
    [fa + dx, sill],
    [xF - 0.1, sill],
    [xF - 0.06, y(0.85)],
    [xF - 0.1, y(1.08)],
    [xF - 0.3, y(1.13)],
    [0.62, y(1.2)],
    [0.55, y(1.24)],
    [xR + 0.08, y(1.24)],
    [xR + 0.04, y(0.9)],
  ];
}

// ------------------------------------------------------------------ the station ute
// A single-cab ute with a steel tray: a square bonnet and an upright screen,
// a headboard behind the cab with the spare standing against it, low drop
// sides, tool boxes under the tray, a bull bar with two spotties. Coils up
// front, leaf springs under the tray.
export function buildRinger(spec, cw) {
  const C = spec.car;
  const g = new THREE.Group();
  const paint = col(cw.hull), trayC = col(cw.deck ?? 0x8d9296), accent = col(cw.accent), trimC = col(cw.trim || '#222222'), seatC = col(cw.seat || '#3a3530');
  const paintMat = carPaint({ roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.22 });
  const G = -C.cgH;
  const UP = 0.07; // (the body sits a two inch lift higher than the wagons')
  const y = (h) => G + h + UP;
  const fa = C.wb * (1 - C.frontShare), ra = -C.wb * C.frontShare;
  const R0 = C.R0 ?? C.R;
  const yArch = G + R0;
  const yHub = -(C.cgH + (C.lift || 0)) + C.R;
  const archR = 0.6, sill = y(0.5);
  const xF = fa + 0.84, xB = -0.8, xT = ra - 1.2; // the nose, the back of the cab, the back of the tray
  const HW = 0.88;
  const dirt = 0x8a5a3a;
  const steel = trayC.clone().multiplyScalar(0.55);

  // --- nose, bonnet and doors in one piece, the front arch cut out
  {
    const dy = sill - yArch, dx = Math.sqrt(archR * archR - dy * dy), sA = Math.atan2(dy, dx);
    const pts = [
      [xB, sill],
      [fa - dx, sill],
      ...arc(fa, yArch, archR, Math.PI - sA, sA, 14),
      [fa + dx, sill],
      [xF - 0.06, sill],
      [xF - 0.02, y(0.78)],
      [xF - 0.02, y(1.1)],
      [xF - 0.09, y(1.16)],
      [0.64, y(1.2)],
      [0.58, y(1.24)],
      [xB, y(1.24)],
    ];
    const lower = profile(pts, HW * 2 - 0.02, 0, paint, 0.045, 2);
    dust(lower, y(0.78), y(0.48), dirt, 0.45);
    g.add(mesh(lower, paintMat));
  }

  // --- the cab: an upright screen, a short flat roof, a window in the back
  const cabWin = windowCut(profile([[0.6, y(1.22)], [0.28, y(1.81)], [0.18, y(1.86)], [xB + 0.1, y(1.87)], [xB + 0.03, y(1.82)], [xB + 0.03, y(1.22)]], HW * 2 - 0.12, 0, paint, 0.04, 2), paintMat, 'ringer', [
    [y(1.3), y(1.76), -0.6, 0, 0.52, (0.24 - 0.52) / 0.46, 0.75, 9, 1],
    [y(1.29), y(1.8), 0.48 + (-0.32 / 0.59) * (1.29 - 1.55) - 0.07, -0.32 / 0.59, 9, 0, -1, HW - 0.13, 1],
    [y(1.36), y(1.74), -9, 0, xB + 0.1, 0, -1, 0.62, 1],
  ]);
  g.add(cabWin.mesh);
  {
    const glass = [];
    const wsA = Math.atan2(0.59, -0.32), wsLen = Math.hypot(0.32, 0.59);
    glass.push(new THREE.BoxGeometry(wsLen - 0.06, 0.012, HW * 2 - 0.26).rotateZ(wsA).translate(0.44 + 0.04, y(1.515) + 0.035, 0));
    for (const s of [-1, 1]) {
      const fd = new THREE.Shape([new THREE.Vector2(0.52, y(1.3)), new THREE.Vector2(0.24, y(1.76)), new THREE.Vector2(-0.6, y(1.76)), new THREE.Vector2(-0.6, y(1.3))]);
      glass.push(new THREE.ShapeGeometry(fd).translate(0, 0, s * (HW - 0.054)));
    }
    glass.push(new THREE.PlaneGeometry(1.24, 0.38).rotateY(-Math.PI / 2).translate(xB - 0.016, y(1.55), 0));
    g.add(mesh(merge(glass.map((x) => tint(x, 0xffffff))), CAR_MAT.glass, false));
    const frame = [];
    for (const s of [-1, 1]) {
      frame.push(box(1.36, 0.03, 0.02, -0.1, y(1.28), s * (HW - 0.055), trimC)); // belt line
      frame.push(box(0.12, 0.03, 0.03, -0.62, y(1.13), s * (HW + 0.01), trimC)); // handle
      for (const x of [0.55, -0.72]) frame.push(box(0.008, 0.66, 0.006, x, y(0.92), s * (HW + 0.002), 0x111111)); // shut lines
      frame.push(box(0.05, 0.03, 0.006, 0.82, y(1.0), s * (HW + 0.004), 0xd88a22)); // side repeater
      frame.push(box(0.05, 0.03, 0.14, 0.46, y(1.32), s * (HW + 0.06), 0x1c1c1c)); // mirrors
      frame.push(box(0.05, 0.22, 0.17, 0.44, y(1.42), s * (HW + 0.16), 0x1c1c1c));
      frame.push(box(1.3, 0.03, 0.03, -0.2, y(1.87), s * (HW - 0.08), trimC)); // gutters
    }
    g.add(mesh(merge(frame), CAR_MAT.trim));
  }

  // --- front flares and liners, rock sliders along the sills
  {
    const fl = [];
    for (const s of [-1, 1]) {
      const t = new THREE.TorusGeometry(archR - 0.005, 0.08, 4, 7, Math.PI * 0.94);
      t.rotateZ(Math.PI * 0.03);
      t.scale(1, 1, 0.75);
      t.translate(fa, yArch, s * HW);
      fl.push(tint(t, 0x1c1c1c));
      fl.push(tube([fa - archR - 0.02, y(0.44), s * (HW + 0.05)], [xB + 0.02, y(0.44), s * (HW + 0.05)], 0.035, 0x1c1c1c));
      fl.push(box(0.02, 0.26, 0.3, fa - archR + 0.04, y(0.36), s * (HW - 0.12), 0x161616));
    }
    g.add(mesh(merge(fl), CAR_MAT.trim));
    const liner = new THREE.CylinderGeometry(archR - 0.07, archR - 0.07, HW * 2 - 0.04, 20, 1, true, Math.PI - 1.3, 2.6);
    liner.rotateX(Math.PI / 2);
    liner.translate(fa, yArch, 0);
    g.add(mesh(tint(liner, 0x0f0f0f), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), false));
  }

  // --- the nose: a flat black grille, round headlights, a steel bull bar, two spotties
  {
    const grille = [box(0.04, 0.28, HW * 2 - 0.08, xF + 0.02, y(0.96), 0, 0x141414)];
    for (let i = 0; i < 4; i++) grille.push(box(0.02, 0.016, 0.7, xF + 0.045, y(0.87 + i * 0.055), 0, 0x55595c));
    g.add(mesh(merge(grille), CAR_MAT.metal));
    const heads = [], amb = [];
    for (const s of [-1, 1]) {
      heads.push(cyl(0.095, 0.095, 0.03, xF + 0.035, y(0.97), s * 0.62, 0xffffff, 18, 0, Math.PI / 2));
      amb.push(box(0.03, 0.06, 0.14, xF + 0.03, y(0.8), s * 0.66, 0xffffff));
    }
    g.add(mesh(merge(heads), CAR_MAT.head, false));
    g.add(mesh(merge(amb), CAR_MAT.amber, false));
    const bar = [], barC = col(cw.accent);
    bar.push(box(0.2, 0.22, HW * 2 + 0.1, xF + 0.07, y(0.62), 0, barC));
    bar.push(box(0.16, 0.14, 0.5, xF + 0.1, y(0.62), 0, 0x16171a)); // the winch, in the bar
    bar.push(box(0.03, 0.05, 0.24, xF + 0.185, y(0.62), 0, 0x9a9da0)); // fairlead
    for (const z0 of [-0.32, 0.32]) bar.push(tube([xF + 0.1, y(0.72), z0], [xF + 0.08, y(1.2), z0], 0.035, barC));
    bar.push(tube([xF + 0.08, y(1.2), -0.32], [xF + 0.08, y(1.2), 0.32], 0.035, barC));
    for (const s of [-1, 1]) {
      bar.push(tube([xF + 0.1, y(0.72), s * 0.86], [xF + 0.02, y(1.08), s * 0.86], 0.03, barC));
      bar.push(tube([xF + 0.02, y(1.08), s * 0.86], [xF + 0.08, y(1.16), s * 0.36], 0.03, barC));
      // brush bars back to the sliders
      bar.push(tube([xF + 0.02, y(1.08), s * 0.86], [0.62, y(1.2), s * (HW + 0.06)], 0.022, barC));
    }
    g.add(mesh(merge(bar), CAR_MAT.metal));
    const spots = [], spotBody = [];
    for (const s of [-1, 1]) {
      spotBody.push(cyl(0.105, 0.085, 0.12, xF + 0.08, y(1.31), s * 0.2, 0x151515, 18, 0, Math.PI / 2));
      spots.push(cyl(0.095, 0.095, 0.01, xF + 0.145, y(1.31), s * 0.2, 0xffffff, 18, 0, Math.PI / 2));
    }
    g.add(mesh(merge(spotBody), CAR_MAT.trim));
    g.add(mesh(merge(spots), CAR_MAT.spot, false));
    g.add(mesh(merge([tube([xF + 0.06, y(1.16), 0.72], [xF - 0.02, y(2.5), 0.72], 0.008, 0x111111, 5)]), CAR_MAT.trim, false)); // UHF aerial
    // the snorkel, up the left-hand pillar
    const zz = -(HW + 0.07);
    g.add(mesh(merge([tube([0.95, y(1.0), zz], [0.95, y(1.19), zz], 0.055, 0x1a1a1a), tube([0.95, y(1.19), zz], [0.6, y(1.3), zz], 0.055, 0x1a1a1a), tube([0.6, y(1.3), zz], [0.3, y(1.9), zz], 0.055, 0x1a1a1a), box(0.22, 0.13, 0.15, 0.33, y(1.98), zz, 0x1a1a1a), box(0.02, 0.09, 0.12, 0.45, y(1.98), zz, 0x2c2c2c)]), CAR_MAT.trim));
  }

  // --- the tray: a flat steel deck on cross members, low drop sides, a headboard
  const tails = [];
  for (const s of [-1, 1]) tails.push(box(0.03, 0.1, 0.3, xT - 0.005, y(0.9), s * 0.74, 0xb81a1a));
  const tailMesh = mesh(merge(tails), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0x330000 }), false);
  g.add(tailMesh);
  {
    const x0 = xB - 0.1, len = x0 - xT, xm = (x0 + xT) / 2, W = 0.98;
    const tr = [box(len, 0.05, W * 2, xm, y(1.0), 0, trayC)];
    for (let k = 0; k <= 5; k++) tr.push(box(0.07, 0.09, W * 2 - 0.1, xT + 0.12 + ((len - 0.24) * k) / 5, y(0.93), 0, steel));
    for (const s of [-1, 1]) {
      tr.push(box(len, 0.26, 0.03, xm, y(1.155), s * (W - 0.015), trayC)); // drop sides
      tr.push(box(len, 0.04, 0.05, xm, y(1.3), s * (W - 0.015), steel));
      for (let k = 0; k < 4; k++) tr.push(box(0.05, 0.26, 0.012, xT + 0.25 + ((len - 0.5) * k) / 3, y(1.155), s * (W + 0.004), steel));
      tr.push(box(len - 0.2, 0.09, 0.09, xm, y(0.86), s * 0.42, 0x161616)); // the rails it sits on
      tr.push(box(0.02, 0.4, 0.34, ra - 0.62, y(0.72), s * 0.8, 0x141414)); // mud flaps
      tr.push(box(0.62, 0.3, 0.3, x0 - 0.45, y(0.79), s * 0.8, trayC)); // tool boxes under the deck
      tr.push(box(0.03, 0.05, 0.04, x0 - 0.45, y(0.82), s * 0.955, 0x1a1a1a));
    }
    tr.push(box(0.03, 0.26, W * 2, xT + 0.015, y(1.155), 0, trayC)); // tailgate
    tr.push(box(0.04, 0.04, W * 2, xT + 0.015, y(1.3), 0, steel));
    tr.push(box(0.05, 0.12, W * 2 - 0.3, xT + 0.02, y(0.9), 0, steel)); // the bar the lights sit in
    // the headboard: a hoop with a mesh, as high as the roof
    for (const s of [-1, 1]) tr.push(tube([x0 + 0.02, y(1.0), s * (W - 0.05)], [x0 + 0.02, y(1.98), s * (W - 0.12)], 0.03, steel));
    tr.push(tube([x0 + 0.02, y(1.98), -(W - 0.12)], [x0 + 0.02, y(1.98), W - 0.12], 0.03, steel));
    tr.push(tube([x0 + 0.02, y(1.5), -(W - 0.08)], [x0 + 0.02, y(1.5), W - 0.08], 0.022, steel));
    for (let k = 1; k < 8; k++) tr.push(box(0.012, 0.47, 0.012, x0 + 0.02, y(1.74), -(W - 0.12) + ((W - 0.12) * 2 * k) / 8, steel));
    g.add(mesh(merge(tr), CAR_MAT.metal));
    // what is on it: jerry cans, a swag, a drum
    g.add(
      mesh(
        merge([
          box(0.18, 0.34, 0.34, x0 - 0.16, y(1.2), 0.62, 0x3d5a2e),
          box(0.18, 0.34, 0.34, x0 - 0.16, y(1.2), 0.25, 0xb3261e),
          cyl(0.18, 0.18, 1.15, xT + 0.45, y(1.21), 0.1, 0x2d3a4a, 14, Math.PI / 2), // a swag across the back
          cyl(0.29, 0.29, 0.86, x0 - 1.0, y(1.46), 0.52, 0x27507a, 18), // a fuel drum
          cyl(0.295, 0.295, 0.03, x0 - 1.0, y(1.6), 0.52, 0x1d3c5c, 18),
          cyl(0.295, 0.295, 0.03, x0 - 1.0, y(1.3), 0.52, 0x1d3c5c, 18),
        ]),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
      ),
    );
    // tow bar and ball
    const [hx, hy] = C.hitch || [xT - 0.06, y(0.55)];
    g.add(mesh(merge([box(0.5, 0.07, 0.07, hx + 0.22, hy - 0.06, 0, 0x1e1e1e), cyl(0.028, 0.028, 0.05, hx, hy - 0.01, 0, 0x8a8a8a, 10), tint(new THREE.SphereGeometry(0.03, 10, 8).translate(hx, hy + 0.03, 0), 0x8a8a8a)]), CAR_MAT.metal));
  }

  // --- under it: chassis rails, the sump and boxes, a long-range tank, the exhaust
  {
    const u = [];
    for (const s of [-1, 1]) u.push(box(xF - xT - 0.5, 0.14, 0.08, (xF + xT) / 2, y(0.5), s * 0.42, 0x161616));
    u.push(box(0.9, 0.24, 0.72, ra + 0.75, y(0.52), 0, 0x1a1a1a));
    u.push(box(0.5, 0.2, 0.4, 0.1, y(0.44), -0.05, 0x202020));
    u.push(tube([0.6, y(0.42), -0.35], [ra + 0.4, y(0.5), -0.6], 0.035, 0x3a3a3a));
    u.push(tube([ra + 0.4, y(0.5), -0.6], [ra + 0.3, y(0.5), -0.98], 0.035, 0x3a3a3a)); // (it dumps ahead of the back wheel)
    g.add(mesh(merge(u), CAR_MAT.trim));
  }

  // --- inside: a bench of two seats, the dash, the wheel on the right
  {
    const ins = [box(0.4, 0.25, HW * 2 - 0.25, 0.44, y(1.16), 0, 0x1c1c1c)];
    for (const s of [-1, 1]) {
      ins.push(box(0.5, 0.12, 0.5, -0.25, y(0.86), s * 0.42, seatC));
      ins.push(box(0.12, 0.65, 0.5, -0.5, y(1.16), s * 0.42, seatC));
      ins.push(box(0.1, 0.12, 0.24, -0.51, y(1.54), s * 0.42, seatC));
    }
    ins.push(box(0.6 - (xB + 0.06), 0.02, HW * 2 - 0.16, (0.6 + xB + 0.06) / 2, y(1.289), 0, 0x121212)); // the dark of the cab under the window line
    g.add(mesh(merge(ins), CAR_MAT.inside, false));
  }
  const steerWheel = new THREE.Group();
  steerWheel.position.set(0.2, y(1.32), 0.42);
  steerWheel.rotation.z = -1.15;
  const swSpin = new THREE.Group();
  swSpin.add(mesh(merge([tint(new THREE.TorusGeometry(0.2, 0.018, 6, 24).rotateY(Math.PI / 2), 0x1a1a1a), box(0.02, 0.3, 0.03, 0, 0, 0, 0x222222)]), CAR_MAT.trim, false));
  steerWheel.add(swSpin);
  g.add(steerWheel);

  // --- wheels: black steelies; the spare stands against the headboard
  const wg = wheelGeo(C.R, 0.205, C.tyreW || 0.31, col(cw.rim ?? 0x2b2c2e), 'steel');
  {
    const sp = new THREE.Group();
    sp.position.set(xB - 0.3, y(1.03) + C.R, -0.42);
    const f = new THREE.Group();
    f.rotation.y = -Math.PI / 2;
    f.add(mesh(wg.rubber, CAR_MAT.rubber), mesh(wg.rim, CAR_MAT.metal));
    sp.add(f);
    g.add(sp);
  }
  const { corners, axles, springs, springTopY } = runningGear(g, C, fa, ra, yHub, yArch, wg, { coilC: 0xc9a227, shockC: 0xb3261e, springTop: 0.34 });
  // (leaves at the back: a pack along each rail, riding on the axle)
  for (const k of [2, 3]) springs[k].coil.visible = false;
  {
    const leaf = [];
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) leaf.push(box(1.3 - k * 0.24, 0.016, 0.07, 0, 0.085 - k * 0.018, s * 0.5, 0x202123));
      leaf.push(box(0.1, 0.12, 0.1, 0, 0.05, s * 0.5, 0x2c2d2f)); // U-bolt plate
    }
    axles[1].add(mesh(merge(leaf), CAR_MAT.trim));
  }
  return { group: g, corners, axles, springs, steerWheel: swSpin, tail: tailMesh, yHub, yArch, springTopY, cabWin };
}

// ------------------------------------------------------------------ the rock buggy
// A tube-frame rock buggy: no body to speak of, just a cage round two seats
// with a V8 ahead of them, a skid plate under it and a few panels. Solid axles
// front and back on long links and coilovers, 42 inch tyres on beadlocks, a
// winch and a stinger on the nose, the radiator and the fuel cell in the tail.
// The links and driveshafts follow the axles every frame (gear()).
export function buildGoanna(spec, cw) {
  const C = spec.car;
  const g = new THREE.Group();
  const paint = col(cw.hull), roofC = col(cw.deck ?? cw.hull), frameC = col(cw.accent), seatC = col(cw.seat || '#242424');
  const paintMat = carPaint({ roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.14 });
  const G = -C.cgH;
  const y = (h) => G + h;
  const fa = C.wb * (1 - C.frontShare), ra = -C.wb * C.frontShare;
  const R0 = C.R0 ?? C.R;
  const yArch = y(R0);
  const yHub = -(C.cgH + (C.lift || 0)) + C.R;
  const xN = fa + 0.4, xE = ra - 0.48; // the nose and the tail of the frame
  const dirt = 0x9a7350;
  const dark = 0x1b1c1e;

  // --- the frame
  {
    const fr = [];
    const run = (pts, r) => {
      for (let i = 0; i < pts.length - 1; i++) fr.push(tube(pts[i], pts[i + 1], r, frameC));
    };
    for (const s of [-1, 1]) {
      // the lower rail: nose, down under the floor, up to the tail
      run([[xN, y(0.78), s * 0.36], [0.95, y(0.6), s * 0.56], [-0.95, y(0.6), s * 0.6], [xE, y(0.86), s * 0.42]], 0.034);
      // rock slider, on three stubs
      run([[0.92, y(0.63), s * 0.76], [-0.95, y(0.63), s * 0.76]], 0.036);
      for (const x of [0.86, 0, -0.9]) run([[x, y(0.61), s * 0.57], [x, y(0.63), s * 0.76]], 0.026);
      // the cage: up the dash hoop, the A pillar, along the roof, down the B hoop
      run([[0.95, y(0.6), s * 0.56], [0.75, y(1.16), s * 0.64], [0.22, y(1.84), s * 0.57], [-0.9, y(1.86), s * 0.57], [-0.95, y(0.6), s * 0.6]], 0.032);
      // door bars
      run([[0.75, y(1.16), s * 0.64], [-0.93, y(0.98), s * 0.6]], 0.024);
      run([[0.9, y(0.74), s * 0.58], [-0.92, y(1.3), s * 0.59]], 0.024);
      // the nose: from the dash hoop forward and down
      run([[0.75, y(1.16), s * 0.5], [xN, y(1.0), s * 0.36], [xN, y(0.78), s * 0.36]], 0.03);
      // the tail: stays from the top of the B hoop and from half way up it
      run([[-0.9, y(1.86), s * 0.57], [xE, y(1.12), s * 0.42], [xE, y(0.86), s * 0.42]], 0.03);
      run([[-0.94, y(1.22), s * 0.6], [xE, y(1.12), s * 0.42]], 0.026);
      // shock hoops over each axle
      run([[fa - 0.3, y(0.66), s * 0.5], [fa - 0.04, y(1.2), s * 0.62], [fa + 0.26, y(1.02), s * 0.4]], 0.028);
      run([[ra + 0.3, y(0.66), s * 0.57], [ra + 0.04, y(1.2), s * 0.62], [ra - 0.26, y(1.08), s * 0.45]], 0.028);
    }
    for (const [x, h, z, r] of [
      [xN, 0.78, 0.36, 0.034], [xN, 1.0, 0.36, 0.03], [0.75, 1.16, 0.64, 0.03], [0.22, 1.84, 0.57, 0.03], [-0.9, 1.86, 0.57, 0.03], [-0.93, 1.22, 0.6, 0.026],
      [xE, 1.12, 0.42, 0.03], [xE, 0.86, 0.42, 0.034], [0.95, 0.6, 0.56, 0.03], [-0.95, 0.6, 0.6, 0.03], [fa - 0.04, 1.2, 0.62, 0.026], [ra + 0.04, 1.2, 0.62, 0.026],
    ]) fr.push(tube([x, y(h), -z], [x, y(h), z], r, frameC));
    // a cross in the roof, and the stinger: a hoop out past the nose so it
    // cannot go over forwards on to its face
    fr.push(tube([0.22, y(1.84), -0.57], [-0.9, y(1.86), 0.57], 0.022, frameC), tube([0.22, y(1.84), 0.57], [-0.9, y(1.86), -0.57], 0.022, frameC));
    for (const s of [-1, 1]) fr.push(tube([xN, y(0.78), s * 0.3], [xN + 0.34, y(1.0), s * 0.12], 0.03, frameC), tube([xN + 0.34, y(1.0), s * 0.12], [xN, y(1.0), s * 0.3], 0.026, frameC));
    fr.push(tube([xN + 0.34, y(1.0), -0.12], [xN + 0.34, y(1.0), 0.12], 0.03, frameC));
    g.add(mesh(merge(fr), paintMat));
  }

  // --- panels: bonnet, doors, roof
  {
    const pn = [];
    const hx0 = 0.77, hx1 = xN - 0.02, hy0 = y(1.185), hy1 = y(1.025);
    pn.push(tint(new THREE.BoxGeometry(Math.hypot(hx1 - hx0, hy1 - hy0), 0.018, 0.86).rotateZ(Math.atan2(hy1 - hy0, hx1 - hx0)).translate((hx0 + hx1) / 2, (hy0 + hy1) / 2, 0), paint));
    for (const s of [-1, 1]) {
      const d = box(1.66, 0.4, 0.016, -0.08, y(0.86), s * 0.655, paint);
      dust(d, y(0.84), y(0.64), dirt, 0.4);
      pn.push(d);
      // the side of the nose, a wedge under the bonnet
      const sh = new THREE.Shape([new THREE.Vector2(0.78, y(0.66)), new THREE.Vector2(xN - 0.03, y(0.82)), new THREE.Vector2(xN - 0.03, y(1.0)), new THREE.Vector2(0.78, y(1.15))]);
      pn.push(tint(new THREE.ShapeGeometry(sh).translate(0, 0, s * 0.44), paint));
    }
    pn.push(box(1.16, 0.016, 1.16, -0.34, y(1.885), 0, roofC));
    g.add(mesh(merge(pn), new THREE.MeshPhysicalMaterial({ vertexColors: true, color: 0xd9d9d9, metalness: 0.05, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.14, side: THREE.DoubleSide })));
    // the skid plate and the floor, a firewall behind the seats
    g.add(mesh(merge([box(1.94, 0.02, 1.16, 0, y(0.572), 0, 0x8d9296), box(0.6, 0.02, 0.7, xN - 0.25, y(0.7), 0, 0x8d9296)]), CAR_MAT.metal));
    g.add(mesh(merge([box(1.84, 0.02, 1.14, -0.02, y(0.615), 0, dark), box(0.02, 0.86, 1.14, -0.94, y(1.06), 0, dark)]), CAR_MAT.trim));
  }

  // --- the V8 under the bonnet, headers down each side, the boxes behind it
  {
    const e = [box(0.66, 0.3, 0.5, 1.2, y(0.8), 0, 0x2a2c2f)];
    for (const s of [-1, 1]) {
      e.push(tint(new THREE.BoxGeometry(0.6, 0.07, 0.16).rotateX(s * 0.5).translate(1.2, y(0.95), s * 0.2), 0xb5482a)); // valve covers
      for (let k = 0; k < 4; k++) e.push(tube([1.0 + k * 0.14, y(0.86), s * 0.27], [0.92 + k * 0.1, y(0.72), s * 0.4], 0.02, 0x7a7d80)); // headers
      e.push(tube([1.1, y(0.72), s * 0.4], [0.3, y(0.66), s * 0.52], 0.04, 0x8a8d90));
      e.push(cyl(0.045, 0.045, 0.14, 0.24, y(0.66), s * 0.52, 0x55585b, 10, 0, Math.PI / 2));
    }
    e.push(cyl(0.11, 0.11, 0.07, 1.2, y(0.99), 0, 0x1b1c1e, 16)); // throttle body
    e.push(box(0.5, 0.26, 0.34, 0.6, y(0.78), 0, 0x232527)); // gearbox
    e.push(box(0.4, 0.24, 0.3, 0.12, y(0.76), 0.1, 0x2a2c2f)); // crawl box and transfer case
    g.add(mesh(merge(e), CAR_MAT.metal));
  }

  // --- the tail: fuel cell, radiator and fan, the air filter up under the roof
  const tailMesh = mesh(merge([box(0.03, 0.05, 0.7, xE - 0.03, y(1.16), 0, 0xd01818)]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0x330000 }), false);
  g.add(tailMesh);
  {
    const t = [box(0.5, 0.3, 0.72, -1.36, y(0.86), 0, 0x1b1b1b)];
    t.push(tint(new THREE.BoxGeometry(0.07, 0.56, 0.72).rotateZ(0.5).translate(-1.3, y(1.4), 0), 0x3a3d40));
    t.push(tint(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 20).rotateZ(Math.PI / 2 + 0.5).translate(-1.36, y(1.43), 0), 0x141414));
    // (the air filter up under the roof on the passenger's side, its pipe
    // along the roof rail and down the screen pillar to the engine)
    t.push(cyl(0.1, 0.1, 0.3, -0.7, y(1.72), -0.4, 0xb5482a, 14, 0, Math.PI / 2));
    t.push(tube([-0.55, y(1.72), -0.4], [0.16, y(1.77), -0.5], 0.035, 0x151515));
    t.push(tube([0.16, y(1.77), -0.5], [0.7, y(1.12), -0.57], 0.035, 0x151515));
    t.push(tube([0.7, y(1.12), -0.57], [1.0, y(0.98), -0.3], 0.035, 0x151515));
    t.push(box(0.28, 0.16, 0.5, xN - 0.14, y(0.9), 0, 0x16171a)); // the winch
    t.push(cyl(0.06, 0.06, 0.3, xN - 0.14, y(0.92), 0, 0x8a6a3a, 12, Math.PI / 2));
    t.push(box(0.03, 0.06, 0.26, xN + 0.02, y(0.86), 0, 0x9a9da0));
    t.push(box(0.05, 0.05, 0.03, xN + 0.06, y(0.86), 0, 0xc8352a)); // hook
    g.add(mesh(merge(t), CAR_MAT.trim));
    // a whip with a flag, so the car behind sees you over a crest
    g.add(mesh(merge([tube([-0.92, y(1.86), -0.55], [-1.02, y(3.25), -0.55], 0.008, 0x111111, 5), box(0.26, 0.17, 0.006, -1.14, y(3.14), -0.55, 0xe07b24)]), CAR_MAT.trim, false));
  }

  // --- lights: pods on the roof bar and in the nose
  {
    const pod = [], lens = [];
    for (const z of [-0.4, -0.14, 0.14, 0.4]) {
      pod.push(box(0.08, 0.1, 0.18, 0.26, y(1.94), z, 0x151515));
      lens.push(box(0.012, 0.075, 0.15, 0.306, y(1.94), z, 0xffffff));
    }
    g.add(mesh(merge(pod), CAR_MAT.trim));
    g.add(mesh(merge(lens), CAR_MAT.spot, false));
    const heads = [];
    for (const s of [-1, 1]) heads.push(box(0.02, 0.07, 0.12, xN + 0.02, y(0.93), s * 0.3, 0xffffff));
    g.add(mesh(merge(heads), CAR_MAT.head, false));
  }

  // --- two suspension seats, a bar of a dash, the wheel on the right
  {
    const ins = [box(0.1, 0.18, 1.2, 0.66, y(1.1), 0, 0x161616)];
    for (const s of [-1, 1]) {
      ins.push(box(0.46, 0.1, 0.42, -0.34, y(0.82), s * 0.31, seatC));
      ins.push(box(0.12, 0.76, 0.44, -0.6, y(1.2), s * 0.31, seatC));
      for (const k of [-1, 1]) {
        ins.push(box(0.16, 0.34, 0.07, -0.52, y(1.08), s * 0.31 + k * 0.2, seatC));
        ins.push(box(0.14, 0.2, 0.07, -0.56, y(1.52), s * 0.31 + k * 0.17, seatC));
      }
    }
    g.add(mesh(merge(ins), CAR_MAT.inside, false));
  }
  const steerWheel = new THREE.Group();
  steerWheel.position.set(0.3, y(1.22), 0.31);
  steerWheel.rotation.z = -1.1;
  const swSpin = new THREE.Group();
  swSpin.add(mesh(merge([tint(new THREE.TorusGeometry(0.17, 0.018, 6, 24).rotateY(Math.PI / 2), 0x1a1a1a), box(0.02, 0.26, 0.03, 0, 0, 0, 0x222222), box(0.02, 0.03, 0.26, 0, 0.02, 0, 0x222222)]), CAR_MAT.trim, false));
  steerWheel.add(swSpin);
  g.add(steerWheel);

  // --- running gear: two solid axles under coilovers, 42s on beadlocks
  const wg = wheelGeo(C.R, 0.225, C.tyreW || 0.37, col(cw.rim ?? 0x2a2c2f), 'beadlock');
  const { corners, axles, springs, springTopY } = runningGear(g, C, fa, ra, yHub, yArch, wg, { coilC: 0xd9682a, shockC: 0xb8bcc0, springTop: 0.66 });
  for (const ax of axles) {
    // a truss along the top of the housing and a skid under the diff
    const z0 = ax.position.x > 0 ? 0.12 : 0;
    ax.add(mesh(merge([box(0.05, 0.08, C.track - 0.7, 0, 0.1, 0, 0x2a2c2f), tint(new THREE.SphereGeometry(0.2, 14, 10).scale(1, 0.95, 1.05).translate(0, -0.01, z0), 0x232527), box(0.3, 0.02, 0.34, 0, -0.2, z0, 0x8d9296)]), CAR_MAT.metal));
  }
  // the steering ram along the front axle
  axles[0].add(mesh(merge([cyl(0.035, 0.035, 0.7, -0.16, 0.03, 0, 0xb8bcc0, 10, Math.PI / 2), cyl(0.014, 0.014, C.track - 0.5, -0.16, 0.03, 0, 0xd8dbde, 8, Math.PI / 2)]), CAR_MAT.metal));
  // links and shafts: unit rods aimed from the frame to the axle each frame
  const rod = (r, c) => merge([cyl(r, r, 1, 0, -0.5, 0, c, 8)]);
  const links = [];
  const link = (geo, top, a, z, dy, dx = 0) => {
    const o = mesh(geo, CAR_MAT.metal);
    g.add(o);
    links.push({ o, top: new THREE.Vector3(...top), a, x: (a ? ra : fa) + dx, z, dy });
  };
  const lowG = rod(0.034, 0x2a2c2f), upG = rod(0.028, 0x2a2c2f), shaftG = rod(0.038, 0x55585b);
  for (const s of [-1, 1]) {
    link(lowG, [fa - 1.0, y(0.64), s * 0.5], 0, s * 0.66, -0.08);
    link(lowG, [ra + 1.0, y(0.64), s * 0.54], 1, s * 0.66, -0.08);
    link(upG, [fa - 0.8, y(0.96), s * 0.42], 0, s * 0.14, 0.17);
    link(upG, [ra + 0.8, y(0.96), s * 0.46], 1, s * 0.14, 0.17);
  }
  link(shaftG, [0.3, y(0.74), 0.12], 0, 0.12, 0, -0.2);
  link(shaftG, [-0.08, y(0.74), 0.1], 1, 0, 0, 0.2);
  const Q = new THREE.Vector3();
  function gear() {
    for (let a = 0; a < 2; a++) {
      const L = corners[a * 2].corner.position, Rr = corners[a * 2 + 1].corner.position;
      axles[a].position.y = (L.y + Rr.y) / 2;
      axles[a].rotation.x = Math.atan2(L.y - Rr.y, C.track);
    }
    for (const l of links) {
      const L = corners[l.a * 2].corner.position, Rr = corners[l.a * 2 + 1].corner.position;
      Q.set(l.x, L.y + ((Rr.y - L.y) * (l.z + C.track / 2)) / C.track + l.dy, l.z);
      aim(l.o, l.top, Q);
    }
  }
  gear();
  return { group: g, corners, axles, springs, steerWheel: swSpin, tail: tailMesh, yHub, yArch, springTopY, gear, seat: new THREE.Vector3(-0.34, y(1.3), 0.31) };
}

export class CarModel {
  constructor(spec, cw) {
    this.spec = spec;
    const build = { gq: buildGQ, trophy: buildTrophy, ringer: buildRinger, goanna: buildGoanna }[spec.car.model] || buildLC80;
    const b = build(spec, cw);
    this.b = b;
    this.group = b.group;
    this.group.traverse((o) => {
      if (o.isMesh && o.castShadow !== false) o.receiveShadow = true;
    });
    // where a driver would sit (right-hand drive), for the camera and others
    this.anchors = { car: true, seat: b.seat || new THREE.Vector3(-0.2, b.yArch + 0.9, 0.42) };
    // the driver you see through the glass (rider.js): hips on the seat
    // behind the wheel, feet at the pedals, hands on the rim. The hands turn
    // with the wheel a little way and then let it run through them.
    {
      const col = b.steerWheel.parent, sw = col.position, A = this.anchors;
      A.hip = new THREE.Vector3(sw.x - 0.5, sw.y - 0.27, sw.z);
      A.footL = new THREE.Vector3(sw.x + 0.14, A.hip.y - 0.37, sw.z - 0.11);
      A.footR = new THREE.Vector3(sw.x + 0.14, A.hip.y - 0.37, sw.z + 0.11);
      A.footBackL = A.footL;
      A.footBackR = A.footR;
      this.hands = new THREE.Group();
      this.gripL = new THREE.Object3D();
      this.gripR = new THREE.Object3D();
      this.gripL.position.set(0, 0.05, -0.175);
      this.gripR.position.set(0, 0.05, 0.175);
      this.hands.add(this.gripL, this.gripR);
      col.add(this.hands);
    }
    this.brake = 0;
    this.viewOpen();
    // first person: the glass, the rough inside and the outside wheel make
    // way for a proper cockpit (built the first time you look from inside)
    this.cw = cw;
    this.fpOn = false;
    this.cockpit = null;
    this.fpHide = [b.steerWheel.parent];
    this.group.traverse((o) => {
      if (o.isMesh && (o.material === CAR_MAT.glass || o.material === CAR_MAT.inside)) this.fpHide.push(o);
    });
  }

  setFirstPerson(on, rider) {
    if (on === this.fpOn) return;
    this.fpOn = on;
    if (on && !this.cockpit) {
      this.cockpit = new CarCockpit(this.spec, this.cw, rider);
      this.group.add(this.cockpit.group);
    }
    if (this.cockpit) this.cockpit.group.visible = on;
    for (const o of this.fpHide) o.visible = !on;
    // the body is solid up to the windows: cut a box out of its paint inside
    // the cabin (only while you're in there; shadows still see it whole)
    if (!this.clip) {
      const mats = new Set();
      this.group.traverse((o) => {
        if (o.isMesh && o.material.isMeshPhysicalMaterial && o.material !== CAR_MAT.glass) mats.add(o.material);
      });
      const k = this.cockpit.cut;
      const local = [
        new THREE.Plane(new THREE.Vector3(1, 0, 0), -k.x1),
        new THREE.Plane(new THREE.Vector3(-1, 0, 0), k.x0),
        new THREE.Plane(new THREE.Vector3(0, -1, 0), k.y0),
        new THREE.Plane(new THREE.Vector3(0, 1, 0), -k.y1),
        new THREE.Plane(new THREE.Vector3(0, 0, 1), -k.hz),
        new THREE.Plane(new THREE.Vector3(0, 0, -1), -k.hz),
      ];
      this.clip = { mats: [...mats], local, planes: local.map((p) => p.clone()) };
    }
    for (const m of this.clip.mats) {
      m.clippingPlanes = on ? this.clip.planes : null;
      m.clipIntersection = true;
      m.needsUpdate = true;
    }
    this.viewOpen();
  }

  // the windows are open to look in through, unless you are sitting inside
  // (the cockpit is its own cabin) or the game is on light graphics
  viewOpen() {
    const w = this.b.cabWin, lite = CAR_VIEW.lite;
    this.lite = lite;
    CAR_MAT.glass.opacity = lite ? 0.72 : 0.42;
    if (!w) return;
    w.on.value = this.fpOn || lite ? 0 : 1;
    const side = this.fpOn || lite ? THREE.FrontSide : THREE.DoubleSide;
    if (w.mesh.material.side !== side) {
      w.mesh.material.side = side;
      w.mesh.material.needsUpdate = true;
    }
  }

  // T: the physics telemetry (or a remote player's stand-in, see setWheels)
  update(T, dt) {
    const C = this.spec.car;
    const ws = T.wheels;
    const b = this.b;
    if (CAR_VIEW.lite !== this.lite) this.viewOpen();
    for (let i = 0; i < 4; i++) {
      const c = b.corners[i];
      const w = ws && ws[i];
      const bump = (i < 2 ? C.bumpF : C.bumpR) ?? C.bump;
      const d = w ? w.d : bump;
      c.corner.position.y = b.yHub + (bump - d);
      c.corner.rotation.y = w ? w.steer : 0;
      c.spin.rotation.z = w ? -w.ang : 0;
    }
    // on a solid axle the wheels lean with it as it twists (the axle housing
    // runs straight through both hubs): flexed out, one tyre tucks up into
    // the guard and the other hangs out underneath, both square to the axle
    for (let a = 0; a < 2; a++) {
      const L = b.corners[a * 2], R = b.corners[a * 2 + 1];
      const tilt = (a === 0 ? C.indepF : C.indepR) ? 0 : Math.atan2(L.corner.position.y - R.corner.position.y, C.track);
      L.corner.rotation.x = R.corner.rotation.x = tilt;
    }
    // (a race truck aims its own arms, links and shocks)
    if (b.gear) b.gear();
    // the axles sit on their hubs: lift and twist
    else for (let a = 0; a < 2; a++) {
      const L = b.corners[a * 2].corner.position, R = b.corners[a * 2 + 1].corner.position;
      const ax = b.axles[a];
      ax.position.y = (L.y + R.y) / 2;
      ax.rotation.x = Math.atan2(L.y - R.y, C.track);
    }
    for (let i = 0; i < b.springs.length; i++) {
      const s = b.springs[i];
      const a = i < 2 ? 0 : 1;
      const L = b.corners[a * 2].corner.position, R = b.corners[a * 2 + 1].corner.position;
      // the axle's height under this coil
      const t = (s.zc + C.track / 2) / C.track;
      const yA = L.y + (R.y - L.y) * t + 0.06;
      const len = Math.max(0.12, b.springTopY - yA);
      s.coil.scale.y = len;
      s.shock.scale.y = len + 0.05;
    }
    b.steerWheel.rotation.x = -(T.steerAngle || 0) * 14;
    this.hands.rotation.x = clamp(b.steerWheel.rotation.x, -0.95, 0.95);
    // brake lights
    const br = T.brakeLight || 0;
    this.brake += (br - this.brake) * Math.min(1, dt * 20);
    b.tail.material.emissive.setRGB(0.2 + 1.6 * this.brake, 0.0, 0.0);
    if (this.fpOn) {
      this.cockpit.update(T, dt);
      // (the cut box rides with the car: world space, this frame)
      this.group.updateWorldMatrix(true, false);
      const c = this.clip;
      for (let i = 0; i < c.local.length; i++) c.planes[i].copy(c.local[i]).applyMatrix4(this.group.matrixWorld);
    }
  }

  dispose() {
    if (this.cockpit) {
      this.cockpit.dispose();
      this.cockpit.group.removeFromParent();
    }
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}
