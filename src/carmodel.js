// The 4WDs, built in code. The first is a Land Cruiser 80 series style
// wagon: boxy body with soft edges, flared arches, a steel bull bar with
// spotties and a UHF aerial, white steel rims on muddies, right-hand drive.
//
// Same frame as the physics (src/carphysics.js): +X forward, +Y up, +Z
// right, origin at the centre of mass, the ground 0.95 m below at rest. The
// wheels, axles, coils and shocks move with the suspension: update() reads
// each wheel's travel, steer and spin from the physics (or from the numbers
// another player sends).

import * as THREE from 'three';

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
  glass: new THREE.MeshPhysicalMaterial({ color: 0x1a252c, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.72, side: THREE.DoubleSide }),
  inside: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
  head: new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.1, metalness: 0.3, emissive: 0x000000 }),
  spot: new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.1, metalness: 0.3, emissive: 0x000000 }),
  amber: new THREE.MeshStandardMaterial({ color: 0xd88a22, roughness: 0.25, emissive: 0x2a1500 }),
};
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
export function buildLC80(spec, cw) {
  const C = spec.car;
  const g = new THREE.Group();
  const paint = col(cw.hull), accent = col(cw.accent), trimC = col(cw.trim || '#222222'), seatC = col(cw.seat || '#3a3530');
  const rusty = cw.name === 'Rust Bucket';
  const paintMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: rusty ? 0.7 : 0.4, metalness: 0.05, clearcoat: rusty ? 0 : 0.35, clearcoatRoughness: 0.35 });
  const G = -C.cgH; // the ground, at rest
  const y = (h) => G + h; // height above the ground -> body frame
  const fa = C.wb * (1 - C.frontShare), ra = -C.wb * C.frontShare; // axle x
  // the body is built round the stock wheels (yArch); a lift kit or taller
  // tyres put the wheels further down from it (yHub)
  const R0 = C.R0 ?? C.R;
  const yArch = y(R0);
  const yHub = -(C.cgH + (C.lift || 0)) + C.R;
  const archR = 0.57, sill = y(0.47);
  const xF = fa + 0.84, xR = ra - 1.1; // bumper faces
  const HW = 0.9; // half width of the body (the flares stick out past it)
  const dirt = 0x8a5a3a;

  // --- lower body: bonnet, guards, doors, quarters, with the arches cut out
  const lower = profile(lowerOutline(ra, fa, yArch, archR, sill, xR, xF, y), HW * 2 - 0.02, 0, paint, 0.07, 3);
  dust(lower, y(0.75), y(0.45), dirt, 0.45);
  g.add(mesh(lower, paintMat));

  // --- the cabin: raked windscreen, flat roof, upright tail
  const cabPts = [
    [0.6, y(1.2)],
    [0.08, y(1.8)],
    [-0.05, y(1.84)],
    [xR + 0.18, y(1.86)],
    [xR + 0.1, y(1.8)],
    [xR + 0.1, y(1.2)],
  ];
  g.add(mesh(profile(cabPts, HW * 2 - 0.16, 0, paint, 0.06, 3), paintMat));
  // roof gutters
  for (const s of [-1, 1]) g.add(mesh(box(2.55, 0.03, 0.03, -1.2, y(1.86), s * (HW - 0.1), trimC), CAR_MAT.trim));

  // --- glass: windscreen, three windows a side, the barn door glass
  const glass = [];
  const wsA = Math.atan2(0.6, -0.52), wsLen = Math.hypot(0.52, 0.6);
  glass.push(new THREE.BoxGeometry(wsLen - 0.06, 0.012, HW * 2 - 0.3).rotateZ(wsA).translate(0.34 + 0.05, y(1.5) + 0.044, 0));
  for (const s of [-1, 1]) {
    const zz = s * (HW - 0.08 + 0.006);
    // front door (the front edge follows the windscreen pillar)
    const fd = new THREE.Shape([new THREE.Vector2(0.5, y(1.28)), new THREE.Vector2(0.12, y(1.73)), new THREE.Vector2(-0.51, y(1.73)), new THREE.Vector2(-0.51, y(1.28))]);
    glass.push(new THREE.ShapeGeometry(fd).translate(0, 0, zz));
    glass.push(new THREE.PlaneGeometry(0.88, 0.45).translate(-1.04, y(1.505), zz)); // rear door
    glass.push(new THREE.PlaneGeometry(0.86, 0.45).translate(-2.06, y(1.505), zz)); // quarter
  }
  // barn doors (60/40 split)
  glass.push(new THREE.PlaneGeometry(0.56, 0.44).rotateY(-Math.PI / 2).translate(xR + 0.035, y(1.52), -0.36));
  glass.push(new THREE.PlaneGeometry(0.74, 0.44).rotateY(-Math.PI / 2).translate(xR + 0.035, y(1.52), 0.4));
  const gl = merge(glass.map((x) => tint(x, 0xffffff)));
  g.add(mesh(gl, CAR_MAT.glass, false));

  // pillars and window frames (black)
  const frame = [];
  for (const s of [-1, 1]) {
    const zz = s * (HW - 0.075);
    frame.push(box(0.07, 0.5, 0.02, -0.55, y(1.5), zz, trimC)); // B pillar
    frame.push(box(0.09, 0.5, 0.02, -1.53, y(1.5), zz, trimC)); // C pillar
    frame.push(box(3.0, 0.035, 0.02, -1.05, y(1.27), zz, trimC)); // belt moulding
    frame.push(box(0.03, 0.03, 0.02, 0.0, y(1.0), s * (HW + 0.012), trimC)); // door handles
    frame.push(box(0.12, 0.03, 0.03, -0.62, y(1.12), s * (HW + 0.01), trimC));
    frame.push(box(0.12, 0.03, 0.03, -1.45, y(1.12), s * (HW + 0.01), trimC));
    // door shut lines
    for (const x of [0.52, -0.56, -1.56]) frame.push(box(0.008, 0.62, 0.006, x, y(0.92), s * (HW + 0.002), 0x111111));
  }
  frame.push(box(0.006, 0.95, 0.008, xR - 0.035, y(1.0), -0.04, 0x111111)); // barn door split
  g.add(mesh(merge(frame), CAR_MAT.trim));

  // --- flares, side steps, mud flaps (trim colour; the accent is the stripe)
  const flares = [];
  for (const ax of [ra, fa]) {
    for (const s of [-1, 1]) {
      // wide, flat flares (an ellipse section swept round the arch)
      const t = new THREE.TorusGeometry(archR - 0.02, 0.07, 6, 18, Math.PI * 0.9);
      t.rotateZ(Math.PI * 0.05);
      t.scale(1, 1, 0.75);
      t.translate(ax, yArch, s * (HW + 0.0));
      flares.push(tint(t, trimC));
    }
    // the wheel well: dark liner so the arch doesn't show body colour inside
    // (a cylinder about y turned to lie along z: theta = pi ends up on top)
    const liner = new THREE.CylinderGeometry(archR - 0.075, archR - 0.075, HW * 2 - 0.04, 20, 1, true, Math.PI - 1.3, 2.6);
    liner.rotateX(Math.PI / 2);
    liner.translate(ax, yArch, 0);
    g.add(mesh(tint(liner, 0x0f0f0f), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), false));
  }
  for (const s of [-1, 1]) {
    flares.push(box(fa - ra - 2 * archR - 0.12, 0.05, 0.22, (fa + ra) / 2, y(0.42), s * (HW - 0.02), 0x1c1c1c)); // side steps
    flares.push(box(0.02, 0.26, 0.3, ra - archR - 0.04, y(0.33), s * (HW - 0.12), 0x161616)); // mud flaps
    flares.push(box(0.02, 0.22, 0.3, fa - archR + 0.04, y(0.36), s * (HW - 0.12), 0x161616));
    // the lower-door stripe
    flares.push(box(fa - ra - 2 * archR - 0.05, 0.05, 0.004, (fa + ra) / 2, y(0.72), s * (HW + 0.004), accent));
    flares.push(box(xF - fa - archR - 0.15, 0.05, 0.004, (xF - 0.1 + fa + archR) / 2, y(0.72), s * (HW + 0.004), accent));
    flares.push(box(-(xR - ra + archR) - 0.12, 0.05, 0.004, (xR + 0.06 + ra - archR) / 2, y(0.72), s * (HW + 0.004), accent));
  }
  g.add(mesh(merge(flares), CAR_MAT.trim));

  // mirrors
  const mir = [];
  for (const s of [-1, 1]) {
    mir.push(box(0.05, 0.03, 0.12, 0.4, y(1.32), s * (HW + 0.05), trimC));
    mir.push(box(0.06, 0.16, 0.2, 0.38, y(1.4), s * (HW + 0.15), trimC));
  }
  g.add(mesh(merge(mir), CAR_MAT.trim));

  // --- the front: grille, headlights, indicators
  const grille = [box(0.04, 0.2, 0.8, xF - 0.005, y(0.95), 0, 0x141414)];
  for (let i = 0; i < 4; i++) grille.push(box(0.02, 0.016, 0.78, xF + 0.018, y(0.88 + i * 0.045), 0, 0x6b6e70));
  g.add(mesh(merge(grille), CAR_MAT.metal));
  const heads = [];
  for (const s of [-1, 1]) {
    heads.push(box(0.03, 0.17, 0.3, xF + 0.0, y(0.95), s * 0.6, 0xffffff));
  }
  g.add(mesh(merge(heads), CAR_MAT.head, false));
  const amb = [];
  for (const s of [-1, 1]) amb.push(box(0.1, 0.08, 0.05, xF - 0.06, y(0.95), s * (HW - 0.02), 0xffffff));
  g.add(mesh(merge(amb), CAR_MAT.amber, false));

  // --- bull bar: a heavy steel bar with a centre hoop and wings, two spotties
  const bar = [];
  const barC = 0x26282a;
  bar.push(box(0.18, 0.26, HW * 2 + 0.04, xF + 0.05, y(0.62), 0, barC)); // the pan
  bar.push(box(0.14, 0.06, HW * 2 + 0.02, xF + 0.07, y(0.47), 0, 0x1a1a1a));
  for (const s of [-1, 1]) {
    bar.push(tube([xF + 0.06, y(0.75), s * 0.42], [xF + 0.02, y(1.12), s * 0.42], 0.035, barC));
    bar.push(tube([xF + 0.06, y(0.75), s * 0.8], [xF - 0.02, y(1.0), s * 0.86], 0.03, barC));
    bar.push(tube([xF - 0.02, y(1.0), s * 0.86], [xF + 0.02, y(1.12), s * 0.42], 0.03, barC));
  }
  bar.push(tube([xF + 0.02, y(1.12), -0.42], [xF + 0.02, y(1.12), 0.42], 0.035, barC));
  bar.push(box(0.06, 0.2, 0.05, xF + 0.03, y(0.86), 0, barC)); // the centre upright
  // winch
  bar.push(box(0.16, 0.12, 0.5, xF + 0.02, y(0.62), 0, 0x111111));
  g.add(mesh(merge(bar), CAR_MAT.metal));
  const spots = [];
  const spotBody = [];
  for (const s of [-1, 1]) {
    spotBody.push(cyl(0.1, 0.085, 0.12, xF + 0.06, y(1.2), s * 0.28, 0x151515, 18, 0, Math.PI / 2));
    spots.push(cyl(0.09, 0.09, 0.01, xF + 0.125, y(1.2), s * 0.28, 0xffffff, 18, 0, Math.PI / 2));
  }
  g.add(mesh(merge(spotBody), CAR_MAT.trim));
  g.add(mesh(merge(spots), CAR_MAT.spot, false));
  // UHF aerial on the bar
  g.add(mesh(merge([tube([xF + 0.02, y(1.12), 0.62], [xF - 0.05, y(2.25), 0.62], 0.008, 0x111111, 5), cyl(0.02, 0.02, 0.06, xF + 0.02, y(1.15), 0.62, 0x222222, 8)]), CAR_MAT.trim, false));

  // --- the back: tail lights, rear bar, tow hitch, the spare under the floor
  const tails = [];
  for (const s of [-1, 1]) tails.push(box(0.03, 0.34, 0.14, xR - 0.035, y(1.0), s * (HW - 0.09), 0xb81a1a));
  const tailMesh = mesh(merge(tails), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0x330000 }), false);
  g.add(tailMesh);
  const rear = [box(0.16, 0.18, HW * 2, xR - 0.02, y(0.58), 0, 0x1e1e1e), box(0.26, 0.06, 0.08, xR - 0.14, y(0.5), 0, 0x2a2a2a), cyl(0.03, 0.03, 0.05, xR - 0.24, y(0.56), 0, 0x8a8a8a, 10)];
  // the barn doors: the split, the hinges, a crease, the handle and the plate
  rear.push(box(0.012, 1.0, 0.012, xR + 0.035, y(1.05), 0.04, 0x1a1a1a));
  rear.push(box(0.01, 0.02, HW * 2 - 0.2, xR + 0.042, y(1.25), 0, 0x8c8c8c));
  rear.push(box(0.02, 0.03, 0.12, xR + 0.03, y(1.12), 0.14, 0x9a9a9a));
  rear.push(box(0.012, 0.15, 0.52, xR + 0.03, y(0.82), 0.4, 0xf2f2ee));
  rear.push(box(0.014, 0.04, 0.52, xR + 0.028, y(0.88), 0.4, 0x1f3a7a));
  for (const yy of [0.95, 1.55]) for (const zz of [-0.84, 0.84]) rear.push(box(0.04, 0.08, 0.05, xR + 0.03, y(yy), zz, 0x1a1a1a));
  // a ladder up the right-hand door to the rack
  for (const zz of [0.62, 0.86]) rear.push(box(0.03, 1.15, 0.03, xR - 0.03, y(1.38), zz, 0x1c1c1c));
  for (let k = 0; k < 5; k++) rear.push(box(0.03, 0.025, 0.24, xR - 0.03, y(0.92 + k * 0.23), 0.74, 0x1c1c1c));
  g.add(mesh(merge(rear), CAR_MAT.metal));

  // --- a steel roof rack: the frame, its rails and cross bars, on gutter feet,
  // with a bit of gear strapped down
  const rack = [];
  const rC = 0x1c1d1e, rY = y(2.0), rx0 = 0.02, rx1 = xR + 0.22, rz = HW - 0.06;
  for (const s2 of [-1, 1]) {
    rack.push(box(rx0 - rx1, 0.04, 0.04, (rx0 + rx1) / 2, rY, s2 * rz, rC));
    rack.push(box(rx0 - rx1, 0.03, 0.03, (rx0 + rx1) / 2, rY + 0.1, s2 * rz, rC));
    for (let k = 0; k <= 5; k++) {
      const xx = rx1 + ((rx0 - rx1) * k) / 5;
      rack.push(box(0.03, 0.12, 0.03, xx, rY + 0.05, s2 * rz, rC));
    }
    for (const xx of [rx0 - 0.15, (rx0 + rx1) / 2, rx1 + 0.15]) rack.push(box(0.06, 0.16, 0.05, xx, y(1.92), s2 * (HW - 0.1), rC));
  }
  for (const xx of [rx0, rx1]) rack.push(box(0.04, 0.04, rz * 2, xx, rY + 0.05, 0, rC));
  for (let k = 1; k < 9; k++) rack.push(box(0.025, 0.025, rz * 2, rx1 + ((rx0 - rx1) * k) / 9, rY, 0, rC));
  g.add(mesh(merge(rack), CAR_MAT.trim));
  const gear = [
    box(0.62, 0.36, 0.42, -0.6, rY + 0.2, -0.28, 0x4a5236), // a canvas bag
    box(0.42, 0.32, 0.36, -1.2, rY + 0.18, 0.32, 0x2d4a6b), // a camp box
    cyl(0.12, 0.12, 0.7, -1.9, rY + 0.13, -0.3, 0x2a2a2a, 12, Math.PI / 2), // a jerry can's worth of hose
    box(0.36, 0.3, 0.2, -1.9, rY + 0.17, 0.25, 0xb3261e), // a jerry can
    box(0.9, 0.04, 0.32, -0.4, rY + 0.03, 0.4, 0x7a6a3a), // MAXTRAX-style recovery boards
  ];
  g.add(mesh(merge(gear), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));

  // --- under it: chassis rails, fuel tank, exhaust
  const under = [];
  for (const s of [-1, 1]) under.push(box(xF - xR - 0.4, 0.14, 0.08, (xF + xR) / 2, y(0.5), s * 0.45, 0x161616));
  under.push(box(0.9, 0.22, 0.75, ra + 0.62, y(0.5), 0, 0x1a1a1a)); // tank
  under.push(box(0.5, 0.2, 0.4, 0.1, y(0.42), -0.05, 0x202020)); // transfer case
  under.push(tube([0.6, y(0.4), -0.35], [xR + 0.1, y(0.4), -0.55], 0.03, 0x3a3a3a));
  g.add(mesh(merge(under), CAR_MAT.trim));

  // --- inside (seen through the glass): dash, seats, the wheel on the right
  const inside = [box(0.4, 0.25, HW * 2 - 0.3, 0.42, y(1.15), 0, 0x1c1c1c)];
  for (const s of [-1, 1]) {
    inside.push(box(0.5, 0.12, 0.5, -0.25, y(0.85), s * 0.42, seatC));
    inside.push(box(0.12, 0.65, 0.5, -0.5, y(1.15), s * 0.42, seatC));
  }
  inside.push(box(0.55, 0.12, 1.5, -1.25, y(0.85), 0, seatC));
  inside.push(box(0.12, 0.6, 1.5, -1.5, y(1.12), 0, seatC));
  g.add(mesh(merge(inside), CAR_MAT.inside, false));
  const steerWheel = new THREE.Group();
  steerWheel.position.set(0.18, y(1.3), 0.42);
  steerWheel.rotation.z = -1.05;
  const swSpin = new THREE.Group();
  swSpin.add(mesh(merge([tint(new THREE.TorusGeometry(0.19, 0.018, 6, 24).rotateY(Math.PI / 2), 0x1a1a1a), box(0.02, 0.3, 0.03, 0, 0, 0, 0x222222)]), CAR_MAT.trim, false));
  steerWheel.add(swSpin);
  g.add(steerWheel);

  // --- wheels, axles, coils, shocks (moving parts)
  const wg = wheelGeo(C.R, 0.205, C.tyreW || 0.285, rusty ? 0xb7b1a6 : 0xe9e9e6);
  // the spare on a swing-away carrier off the rear bar (left-hand side)
  {
    const sp = new THREE.Group();
    sp.position.set(xR - 0.24, y(1.02), -0.42);
    const f = new THREE.Group();
    f.rotation.y = -Math.PI / 2; // rim facing back
    f.add(mesh(wg.rubber, CAR_MAT.rubber), mesh(wg.rim, CAR_MAT.metal));
    sp.add(f);
    g.add(sp);
    g.add(mesh(merge([box(0.05, 0.62, 0.05, xR - 0.14, y(0.85), -0.42, 0x1c1c1c), box(0.12, 0.05, 0.05, xR - 0.12, y(1.15), -0.42, 0x1c1c1c), box(0.06, 0.05, 0.9, xR - 0.12, y(0.62), -0.2, 0x1c1c1c)]), CAR_MAT.metal));
  }
  const { corners, axles, springs, springTopY } = runningGear(g, C, fa, ra, yHub, yArch, wg);
  return { group: g, corners, axles, springs, steerWheel: swSpin, tail: tailMesh, yHub, yArch, springTopY };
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
  const paintMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05, clearcoat: 0.25, clearcoatRoughness: 0.4 });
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
  g.add(mesh(profile(cab, HW * 2 - 0.12, 0, paint, 0.04, 2), paintMat));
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
  glass.push(new THREE.PlaneGeometry(0.62, 0.46).rotateY(-Math.PI / 2).translate(xR + 0.03, y(1.54), -0.38));
  glass.push(new THREE.PlaneGeometry(0.76, 0.46).rotateY(-Math.PI / 2).translate(xR + 0.03, y(1.54), 0.38));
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
  return { group: g, corners, axles, springs, steerWheel: swSpin, tail: tailMesh, yHub, yArch, springTopY };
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

export class CarModel {
  constructor(spec, cw) {
    this.spec = spec;
    const build = { gq: buildGQ }[spec.car.model] || buildLC80;
    const b = build(spec, cw);
    this.b = b;
    this.group = b.group;
    this.group.traverse((o) => {
      if (o.isMesh && o.castShadow !== false) o.receiveShadow = true;
    });
    // where a driver would sit (right-hand drive), for the camera and others
    this.anchors = { car: true, seat: new THREE.Vector3(-0.2, b.yArch + 0.9, 0.42) };
    this.brake = 0;
  }

  // T: the physics telemetry (or a remote player's stand-in, see setWheels)
  update(T, dt) {
    const C = this.spec.car;
    const ws = T.wheels;
    const b = this.b;
    for (let i = 0; i < 4; i++) {
      const c = b.corners[i];
      const w = ws && ws[i];
      const bump = (i < 2 ? C.bumpF : C.bumpR) ?? C.bump;
      const d = w ? w.d : bump;
      c.corner.position.y = b.yHub + (bump - d);
      c.corner.rotation.y = w ? w.steer : 0;
      c.spin.rotation.z = w ? -w.ang : 0;
    }
    // the axles sit on their hubs: lift and twist
    for (let a = 0; a < 2; a++) {
      const L = b.corners[a * 2].corner.position, R = b.corners[a * 2 + 1].corner.position;
      const ax = b.axles[a];
      ax.position.y = (L.y + R.y) / 2;
      ax.rotation.x = Math.atan2(L.y - R.y, C.track);
    }
    for (let i = 0; i < 4; i++) {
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
    // brake lights
    const br = T.brakeLight || 0;
    this.brake += (br - this.brake) * Math.min(1, dt * 20);
    b.tail.material.emissive.setRGB(0.2 + 1.6 * this.brake, 0.0, 0.0);
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}
