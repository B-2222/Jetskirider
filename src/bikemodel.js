// The dirt bikes, built in code: an aluminium twin-spar frame, upside-down
// forks with gold sliders behind wrap-round guards, a long flat seat, moulded
// plastics (an arched front fender with its duck-bill tip, a kicked-up rear
// one, radiator shrouds that sweep out round the radiators, hand guards),
// side number plates, a skid plate, a single-cylinder engine (a
// two-stroke's fat expansion chamber, or a four-stroke's header and
// silencer), spoked wheels on knobby tyres, a chain to the back wheel and a
// rear shock on a swingarm.
//
// Same frame as the physics (src/bikephysics.js): +X forward, +Y up, +Z
// right, the origin at the centre of mass, the ground spec.car.cgH below it
// at rest. update() reads the forks' and the swingarm's travel, the bars'
// turn and the wheels' spin from the physics (or from what another player
// sends). The rider sits on it: anchors gives the seat, the pegs and where a
// foot goes down; gripL and gripR are on the bars.

import * as THREE from 'three';
import { CAR_MAT } from './carmodel.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const col = (c) => (c instanceof THREE.Color ? c : new THREE.Color(c));
const css = (c) => '#' + col(c).getHexString();
const lum = (c) => {
  const k = col(c);
  return 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b;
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
  for (const g of geos) g.dispose();
  return out;
}
const box = (w, h, d, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
// a straight rod between two points (r at a, r2 at b)
function rod(a, b, r, c, seg = 8, r2 = r) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r2, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return tint(g, c);
}
// a disc on the Z axis (a wheel's hub, a cover on the engine's side)
const disc = (r, t, x, y, z, c, seg = 20) => tint(new THREE.CylinderGeometry(r, r, t, seg).rotateX(Math.PI / 2).translate(x, y, z), c);
// a bent tube through points; rad: a radius, or a function of t (0..1)
function pipe(pts, rad, c, radial = 10, n = 40) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const fr = curve.computeFrenetFrames(n, false);
  const rf = typeof rad === 'function' ? rad : () => rad;
  const pos = new Float32Array((n + 1) * (radial + 1) * 3);
  const idx = [];
  let o = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPointAt(t);
    const r = rf(t);
    const N = fr.normals[i], B = fr.binormals[i];
    for (let k = 0; k <= radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const cs = Math.cos(a) * r, sn = Math.sin(a) * r;
      pos[o++] = p.x + cs * N.x + sn * B.x;
      pos[o++] = p.y + cs * N.y + sn * B.y;
      pos[o++] = p.z + cs * N.z + sn * B.z;
      if (i < n && k < radial) {
        const q = i * (radial + 1) + k, q2 = q + radial + 1;
        idx.push(q, q2, q + 1, q + 1, q2, q2 + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return tint(g, c);
}
// a side profile (x, y), so thick across, centred on z, its edges rounded
function slab(pts, depth, z, c, bevel = 0.008) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.002, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, z - Math.max(0.002, depth - 2 * bevel) / 2);
  g.computeVertexNormals();
  return c == null ? g : tint(g, c);
}
// a moulded skin through rows of points (every row the same length), so
// thick, its edges closed. out: roughly which way its outside faces (the
// winding is worked out from it). uvf(p) gives a point's place on a texture
// (left out: along and across).
function loft(rows, c, thick = 0.006, out = [0, 1, 0], uvf = null) {
  const n = rows.length, m = rows[0].length;
  const P = rows.map((r) => r.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const N = P.map((r, i) =>
    r.map((p, j) => {
      const a = P[Math.min(n - 1, i + 1)][j].clone().sub(P[Math.max(0, i - 1)][j]);
      const b = P[i][Math.min(m - 1, j + 1)].clone().sub(P[i][Math.max(0, j - 1)]);
      return a.cross(b).normalize();
    })
  );
  let dot = 0;
  for (const r of N) for (const v of r) dot += v.x * out[0] + v.y * out[1] + v.z * out[2];
  const sgn = dot < 0 ? -1 : 1;
  const pos = [], uv = [], idx = [];
  const put = (p, i, j) => {
    pos.push(p.x, p.y, p.z);
    const t = uvf ? uvf(p) : [i / (n - 1), j / (m - 1)];
    uv.push(t[0], t[1]);
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) put(P[i][j], i, j);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) put(P[i][j].clone().addScaledVector(N[i][j], -sgn * thick), i, j);
  const O = (i, j) => i * m + j, I = (i, j) => n * m + i * m + j;
  const quad = (a, b, c2, d, flip) => (flip ? idx.push(a, c2, b, b, c2, d) : idx.push(a, b, c2, b, d, c2));
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      quad(O(i, j), O(i + 1, j), O(i, j + 1), O(i + 1, j + 1), sgn < 0);
      quad(I(i, j), I(i + 1, j), I(i, j + 1), I(i + 1, j + 1), sgn > 0);
    }
    // (the long edges)
    quad(O(i, 0), O(i + 1, 0), I(i, 0), I(i + 1, 0), sgn > 0);
    quad(O(i, m - 1), O(i + 1, m - 1), I(i, m - 1), I(i + 1, m - 1), sgn < 0);
  }
  for (let j = 0; j < m - 1; j++) {
    // (and the ends)
    quad(O(0, j), O(0, j + 1), I(0, j), I(0, j + 1), sgn < 0);
    quad(O(n - 1, j), O(n - 1, j + 1), I(n - 1, j), I(n - 1, j + 1), sgn > 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return c == null ? g : tint(g, c);
}
// a value read off a few (t, v) points, straight between them
function ramp(t, pts) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const k = (t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
      return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k;
    }
  }
  return pts[pts.length - 1][1];
}
const sstep = (a, b, x) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
// a fender: a skin along a spine in the bike's side view (points [x, y]), so
// wide at each point along it, arched across, a rib down the middle, its
// edges turned down (skirt: how far, along it)
function fender(spinePts, width, skirt, c, arch = 2.0, n = 26, m = 12) {
  const curve = new THREE.CatmullRomCurve3(spinePts.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPoint(t), tg = curve.getTangent(t);
    // (square to the spine, on its upper side)
    let nx = -tg.y, ny = tg.x;
    if (ny < 0) (nx = -nx), (ny = -ny);
    const w = width(t), sk = skirt(t);
    const row = [];
    for (let j = 0; j <= m; j++) {
      const s = -1 + (2 * j) / m;
      const z = (s * w) / 2;
      const drop = arch * z * z + sk * sstep(0.55, 1, Math.abs(s)) - 0.005 * Math.exp(-(z * z) / (0.02 * 0.02));
      row.push([p.x - nx * drop, p.y - ny * drop, z]);
    }
    rows.push(row);
  }
  return loft(rows, c, 0.006, [0, 1, 0]);
}

// (a slab's face picture: its shape's x, y across the texture; the left
// side's flipped so its writing reads the right way round from that side)
function fitUv(g, pts, flip) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const u = (uv.getX(i) - x0) / (x1 - x0);
    uv.setXY(i, flip ? 1 - u : u, (uv.getY(i) - y0) / (y1 - y0));
  }
  return g;
}
// a slab printed on its +z face only: the -z face (its back) gets the
// edge's plain material. (An extruded shape's caps are one group, the
// back's triangles first, then the front's: split it in two.)
function frontOnly(g) {
  const c = g.groups[0];
  const half = c.count / 2;
  g.groups.splice(0, 1, { start: c.start, count: half, materialIndex: 1 }, { start: c.start + half, count: half, materialIndex: 0 });
  return g;
}
// shift and turn a geometry (about its own z axis at (cx, cy))
function swing(g, cx, cy, rz, ry = 0) {
  g.translate(-cx, -cy, 0);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(cx, cy, 0);
  return g;
}

function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function roundRect(x, X, Y, w, h, r) {
  x.beginPath();
  x.moveTo(X + r, Y);
  x.arcTo(X + w, Y, X + w, Y + h, r);
  x.arcTo(X + w, Y + h, X, Y + h, r);
  x.arcTo(X, Y + h, X, Y, r);
  x.arcTo(X, Y, X + w, Y, r);
  x.closePath();
}
// the radiator shroud's paint: the plastic's colour, a slash of graphics
// sweeping forward and the bike's name (the left side is mirrored, as on
// a real bike's kit)
function shroudTex(name, cw) {
  return canvasTex(512, 384, (x, w, h) => {
    x.fillStyle = css(cw.hull);
    x.fillRect(0, 0, w, h);
    // (front is to the right, the top at the top)
    x.fillStyle = css(cw.accent);
    x.beginPath();
    x.moveTo(0, h * 0.78);
    x.lineTo(w, h * 0.3);
    x.lineTo(w, h * 0.5);
    x.lineTo(w * 0.35, h);
    x.lineTo(0, h);
    x.fill();
    x.fillStyle = css(cw.deck);
    x.beginPath();
    x.moveTo(0, h * 0.7);
    x.lineTo(w, h * 0.22);
    x.lineTo(w, h * 0.27);
    x.lineTo(0, h * 0.75);
    x.fill();
    // a few speed stripes up top
    x.globalAlpha = 0.55;
    for (let i = 0; i < 3; i++) {
      x.fillRect(w * (0.52 + i * 0.12), h * 0.06, w * 0.07, h * 0.035);
    }
    x.globalAlpha = 1;
    // the name, slanted, on the graphic
    x.save();
    x.translate(w * 0.65, h * 0.6);
    x.rotate(-0.43);
    x.transform(1, 0, -0.25, 1, 0, 0);
    x.font = 'italic 900 46px Arial Black, Arial, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = lum(cw.accent) > 0.45 ? '#15181b' : '#f4f6f2';
    x.fillText(name, 0, 0);
    x.restore();
  });
}
// a number plate: its background, the number in black or white
function plateTex(num, bg, edge, w = 256, h = 256) {
  return canvasTex(w, h, (x) => {
    x.fillStyle = css(edge);
    x.fillRect(0, 0, w, h);
    x.fillStyle = css(bg);
    roundRect(x, w * 0.06, h * 0.08, w * 0.88, h * 0.84, 26);
    x.fill();
    x.fillStyle = lum(bg) > 0.4 ? '#121416' : '#f6f7f5';
    x.font = `900 ${Math.round(h * 0.62)}px Arial Black, Arial, sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(num, w / 2, h * 0.53);
  });
}

// ------------------------------------------------------------------ wheel
// a knobby on a spoked rim (axle along Z). front: the brake disc on the
// left; at the back the disc is on the right and the sprocket on the left.
function bikeWheel(R, rimR, w, front, rimC, hubC) {
  const hw = w / 2;
  const rc = R - hw; // (the tread's round crown)
  // the tyre: a lathe of its section, a round crown on short sidewalls
  const sec = [[rimR + 0.002, -hw * 0.55], [rimR + 0.02, -hw * 0.86]];
  for (let i = 0; i <= 14; i++) {
    const ph = -Math.PI / 2 + (Math.PI * i) / 14;
    sec.push([rc + hw * Math.cos(ph), hw * Math.sin(ph)]);
  }
  sec.push([rimR + 0.02, hw * 0.86], [rimR + 0.002, hw * 0.55]);
  const tyre = tint(new THREE.LatheGeometry(sec.map(([r, y]) => new THREE.Vector2(r, y)), 48).rotateX(Math.PI / 2), 0x1b1b1d);
  // the knobs: a centre block and two shoulder blocks, then a staggered pair
  const knobs = [];
  const N = front ? 30 : 34;
  const kw = front ? 0.02 : 0.026;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const row = i % 2 ? [-0.56, 0.56] : [0, -1.12, 1.12];
    for (const ph of row) {
      const g = new THREE.BoxGeometry(0.026, 0.016, kw);
      g.rotateX(ph);
      g.translate(0, rc + (hw + 0.006) * Math.cos(ph), (hw + 0.006) * Math.sin(ph));
      g.rotateZ(a + (ph ? 0.03 : 0));
      knobs.push(tint(g, 0x222224));
    }
  }
  // the rim: a channel section
  const rw = front ? 0.019 : 0.026;
  const rimSec = [[rimR - 0.016, -rw], [rimR + 0.006, -rw - 0.002], [rimR + 0.008, -rw + 0.004], [rimR - 0.003, -rw + 0.008], [rimR - 0.006, 0], [rimR - 0.003, rw - 0.008], [rimR + 0.008, rw - 0.004], [rimR + 0.006, rw + 0.002], [rimR - 0.016, rw]];
  const rim = tint(new THREE.LatheGeometry(rimSec.map(([r, y]) => new THREE.Vector2(r, y)), 48).rotateX(Math.PI / 2), rimC);
  // the hub and its two flanges
  const zh = front ? 0.034 : 0.044;
  const metal = [rim];
  metal.push(disc(0.032, zh * 2 + 0.03, 0, 0, 0, hubC, 16));
  metal.push(disc(0.047, 0.007, 0, 0, -zh, hubC, 20), disc(0.047, 0.007, 0, 0, zh, hubC, 20));
  metal.push(disc(0.016, zh * 2 + 0.07, 0, 0, 0, 0x9da2a7, 10)); // (the axle)
  // 36 spokes, crossed: half from each flange
  for (let k = 0; k < 36; k++) {
    const side = k % 2 ? 1 : -1;
    const ah = (k / 36) * Math.PI * 2;
    const ar = ah + (k % 4 < 2 ? 0.52 : -0.52);
    const r0 = 0.043, r1 = rimR - 0.012;
    metal.push(rod([Math.cos(ah) * r0, Math.sin(ah) * r0, side * zh], [Math.cos(ar) * r1, Math.sin(ar) * r1, side * 0.005], 0.0022, 0xb9bdc1, 5));
  }
  // the brake disc: a wavy rotor on a carrier
  {
    const rD = front ? 0.13 : 0.11;
    const s = new THREE.Shape();
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const r = rD - 0.006 + 0.006 * Math.cos(a * 12);
      if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const hole = new THREE.Path();
    hole.absarc(0, 0, rD - 0.032, 0, Math.PI * 2, true);
    s.holes.push(hole);
    const z = (front ? -1 : 1) * (zh + 0.012);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: false, curveSegments: 4 });
    g.translate(0, 0, z - 0.002);
    metal.push(tint(g, 0xa7acb1));
    // (the carrier: arms from the hub out to the rotor)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      metal.push(rod([Math.cos(a) * 0.03, Math.sin(a) * 0.03, z], [Math.cos(a) * (rD - 0.03), Math.sin(a) * (rD - 0.03), z], 0.008, 0x55595e, 5));
    }
  }
  // the rear sprocket on the left: 50 teeth
  if (!front) {
    const s = new THREE.Shape();
    const T = 50;
    for (let i = 0; i <= T * 2; i++) {
      const a = (i / (T * 2)) * Math.PI * 2;
      const r = i % 2 ? 0.104 : 0.111;
      if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.05, 0, Math.PI * 2, true);
    s.holes.push(hole);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const h = new THREE.Path();
      h.absarc(Math.cos(a) * 0.077, Math.sin(a) * 0.077, 0.017, 0, Math.PI * 2, true);
      s.holes.push(h);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.005, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -(zh + 0.014) - 0.0025);
    metal.push(tint(g, hubC));
  }
  return { rubber: merge([tyre, ...knobs]), metal: merge(metal), zh };
}

// a coil spring of unit length down -Y (scaled to the gap)
function coilGeo(r, wire, turns, c) {
  const pts = [];
  const n = turns * 16;
  for (let i = 0; i <= n; i++) {
    const a = (i / 16) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, -i / n, Math.sin(a) * r));
  }
  return tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, wire, 5, false), c);
}

// ------------------------------------------------------------------ the bike
export class BikeModel {
  constructor(spec, cw) {
    this.spec = spec;
    this.bike = true;
    const C = spec.car;
    const two = !!C.twoStroke;
    this.mats = [];
    this.texs = [];
    const P = (o) => {
      const m = new THREE.MeshPhysicalMaterial(o);
      this.mats.push(m);
      return m;
    };
    const S = (o) => {
      const m = new THREE.MeshStandardMaterial(o);
      this.mats.push(m);
      return m;
    };
    const tex = (t) => (this.texs.push(t), t);
    const mPlastic = P({ vertexColors: true, roughness: 0.36, clearcoat: 0.6, clearcoatRoughness: 0.22 });
    const mMetal = S({ vertexColors: true, roughness: 0.3, metalness: 0.85 });
    const mDark = S({ vertexColors: true, roughness: 0.55, metalness: 0.4 });
    const mRubber = S({ vertexColors: true, roughness: 0.94 });
    const mChrome = S({ vertexColors: true, roughness: 0.12, metalness: 1 });
    const mSeat = P({ color: cw.seat, roughness: 0.82, sheen: 0.4, sheenColor: col(cw.seat).lerp(new THREE.Color(0xffffff), 0.3), sheenRoughness: 0.6 });
    const g = (this.group = new THREE.Group());
    const add = (geo, mat, parent = g, shadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    // body parts, merged by material at the end
    const L = { plastic: [], metal: [], dark: [], rubber: [], chrome: [] };

    const a = C.a, b = C.b, gy = -C.cgH, th = C.rake;
    const Y = (h) => gy + h; // (a height above the ground)
    const Rf = C.Rf, Rr = C.Rr;
    const sinT = Math.sin(th), cosT = Math.cos(th);
    const F0 = new THREE.Vector3(a, Y(Rf), 0); // the front axle at rest
    const R0 = new THREE.Vector3(-b, Y(Rr), 0); // the back axle at rest
    const Lh = 0.72; // front axle to the steering head, along the forks
    const off = 0.03; // (the forks run just ahead of the steering axis)
    const head = new THREE.Vector3(F0.x - sinT * Lh - cosT * off, F0.y + cosT * Lh - sinT * off, 0);
    this.th = th;
    this.restF = C.travelF - C.sagF; // (the physics' d at rest)
    this.restR = C.travelR - C.sagR;
    const frameC = cw.trim;
    const anod = lum(cw.trim) < 0.06 ? 0x8f949a : cw.trim; // clamps and hubs
    const silver = 0xbcc1c6;
    const dark = 0x26292d;
    const caseC = two ? 0x8b9096 : 0x34373b;
    const plasticC = cw.hull;
    const spring = lum(cw.accent) > 0.2 && lum(cw.accent) < 0.85 ? cw.accent : 0xd8262e;

    // --- frame: twin spars, a downtube splitting into the cradle, the subframe
    L.metal.push(rod([head.x + sinT * 0.085, head.y - cosT * 0.085, 0], [head.x - sinT * 0.06, head.y + cosT * 0.06, 0], 0.034, frameC, 14));
    for (const s of [-1, 1]) {
      L.metal.push(pipe([[head.x - 0.03, Y(0.95), s * 0.05], [0.27, Y(0.855), s * 0.118], [0.06, Y(0.74), s * 0.13], [-0.075, Y(0.64), s * 0.124], [-0.12, Y(0.52), s * 0.114], [-0.112, Y(0.39), s * 0.108]], 0.027, frameC, 10, 30));
      L.metal.push(pipe([[0.33, Y(0.47), s * 0.02], [0.3, Y(0.34), s * 0.055], [0.21, Y(0.255), s * 0.062], [0.0, Y(0.255), s * 0.064], [-0.1, Y(0.32), s * 0.085], [-0.112, Y(0.39), s * 0.105]], 0.016, frameC, 8, 26));
      L.metal.push(pipe([[-0.02, Y(0.71), s * 0.112], [-0.34, Y(0.83), s * 0.095], [-0.64, Y(0.865), s * 0.072]], 0.014, silver, 8, 16));
      L.metal.push(rod([-0.118, Y(0.5), s * 0.11], [-0.42, Y(0.805), s * 0.09], 0.013, silver, 8));
      // the pivot plates
      L.metal.push(box(0.085, 0.15, 0.022, -0.105, Y(0.43), s * 0.112, frameC));
    }
    L.metal.push(pipe([[head.x - 0.01, Y(0.9), 0], [0.37, Y(0.66), 0], [0.33, Y(0.47), 0]], 0.026, frameC, 10, 16));
    L.metal.push(rod([-0.64, Y(0.865), -0.072], [-0.64, Y(0.865), 0.072], 0.012, silver, 8));

    // --- engine: the cases with their bolts, a clutch cover on the right
    // and the ignition's on the left, the water pump and its hose, the
    // cylinder and head, what feeds it and what starts it
    {
      const cases = [[-0.075, Y(0.275)], [0.2, Y(0.275)], [0.265, Y(0.33)], [0.268, Y(0.44)], [0.2, Y(0.515)], [0.04, Y(0.535)], [-0.08, Y(0.48)], [-0.1, Y(0.36)]];
      L.dark.push(slab(cases, 0.19, 0, caseC, 0.02));
      const coverC = two ? 0x9aa0a6 : 0x5b5f64, boltC = 0xc6cbd0, alu = 0x8d9399;
      // a ring of hex bolt heads round a cover
      const bolts = (n, r, x, y, z, a0 = 0, rb = 0.0065) => {
        for (let k = 0; k < n; k++) {
          const an = a0 + (k / n) * Math.PI * 2;
          L.metal.push(disc(rb, 0.008, x + Math.cos(an) * r, y + Math.sin(an) * r, z, boltC, 6));
        }
      };
      // right: the clutch cover, a machined cap in its middle, the oil filler
      L.dark.push(disc(0.088, 0.03, 0.035, Y(0.4), 0.105, coverC, 24));
      L.dark.push(disc(0.06, 0.012, 0.035, Y(0.4), 0.124, 0x2a2d31, 18));
      L.metal.push(disc(0.03, 0.006, 0.035, Y(0.4), 0.132, alu, 14));
      bolts(6, 0.075, 0.035, Y(0.4), 0.122, 0.35);
      L.dark.push(disc(0.016, 0.03, -0.045, Y(0.468), 0.102, 0x111213, 10));
      L.dark.push(box(0.03, 0.007, 0.006, -0.045, Y(0.468), 0.119, 0x2a2c2f));
      if (two) {
        // (the kick starter: its boss, the lever folded up along the side)
        L.metal.push(disc(0.017, 0.03, -0.07, Y(0.44), 0.1, alu, 10));
        L.metal.push(pipe([[-0.07, Y(0.44), 0.118], [-0.082, Y(0.55), 0.128], [-0.11, Y(0.66), 0.124]], 0.0075, silver, 6, 10));
        L.dark.push(box(0.02, 0.06, 0.016, -0.114, Y(0.69), 0.124, 0x26282b));
      } else {
        // (the oil filter's cover, a line up to the head, the starter motor
        // across the back of the cylinder)
        L.metal.push(disc(0.03, 0.03, 0.185, Y(0.365), 0.1, alu, 12));
        bolts(3, 0.021, 0.185, Y(0.365), 0.117, 0.5, 0.0055);
        L.metal.push(pipe([[0.2, Y(0.5), 0.07], [0.202, Y(0.6), 0.084], [0.17, Y(0.7), 0.08]], 0.006, silver, 6, 10));
        L.dark.push(rod([-0.02, Y(0.546), -0.07], [-0.02, Y(0.546), 0.045], 0.032, 0x2b2e32, 12));
        L.metal.push(disc(0.027, 0.012, -0.02, Y(0.546), -0.076, alu, 12));
      }
      // left: the ignition cover and the lead out of it, the front
      // sprocket's guard, the water pump low at the front and its hose up
      // to the radiator
      L.dark.push(disc(0.07, 0.03, 0.11, Y(0.43), -0.1, coverC, 20));
      L.metal.push(disc(0.026, 0.006, 0.11, Y(0.43), -0.117, alu, 12));
      bolts(5, 0.058, 0.11, Y(0.43), -0.117, 0.6);
      L.rubber.push(pipe([[0.06, Y(0.475), -0.108], [0.02, Y(0.535), -0.1], [0.0, Y(0.6), -0.07]], 0.005, 0x141516, 5, 8));
      L.dark.push(disc(0.045, 0.022, -0.035, Y(0.405), -0.103, 0x2a2d31, 12));
      bolts(2, 0.033, -0.035, Y(0.405), -0.115, 0.9, 0.0055);
      L.metal.push(disc(0.033, 0.03, 0.205, Y(0.35), -0.098, alu, 12));
      bolts(3, 0.024, 0.205, Y(0.35), -0.115, 0.2, 0.0055);
      L.rubber.push(pipe([[0.222, Y(0.372), -0.11], [0.268, Y(0.44), -0.122], [0.292, Y(0.55), -0.112]], 0.0115, 0x141516, 6, 10));
      // the bolts that hold the two halves of the cases together
      for (const [x, h] of [[-0.06, 0.305], [0.06, 0.297], [0.14, 0.297], [0.235, 0.345], [0.243, 0.45], [0.18, 0.497], [0.08, 0.51]]) L.metal.push(disc(0.006, 0.016, x, Y(h), 0.092, boltC, 6));
      for (const [x, h] of [[-0.06, 0.305], [0.05, 0.297], [0.13, 0.297], [0.243, 0.45], [0.18, 0.497], [0.03, 0.512], [-0.065, 0.46]]) L.metal.push(disc(0.006, 0.016, x, Y(h), -0.092, boltC, 6));
      // (and the plates that hang the engine in the frame: off the down
      // tube at the front, off the spars at the head)
      for (const s of [-1, 1]) {
        L.metal.push(slab([[0.335, Y(0.5)], [0.335, Y(0.43)], [0.25, Y(0.405)], [0.25, Y(0.47)]], 0.006, s * 0.052, alu, 0.001));
        L.metal.push(rod([0.1, Y(0.775), s * 0.06], [0.15, Y(0.8), s * 0.12], 0.008, alu, 6));
      }
      // the cylinder, leaning forward a little
      const cy = (y0, y1, w, d, c, dx = 0, dz = 0) => {
        const gg = new THREE.BoxGeometry(w, y1 - y0, d).translate(dx, (y0 + y1) / 2, dz);
        gg.rotateZ(-0.2);
        gg.translate(0.08, 0, 0);
        return tint(gg, c);
      };
      if (two) {
        L.dark.push(cy(Y(0.5), Y(0.69), 0.13, 0.13, 0x3a3e43));
        L.dark.push(cy(Y(0.69), Y(0.745), 0.145, 0.15, 0x9aa0a6));
        for (let i = 0; i < 4; i++) L.dark.push(cy(Y(0.53 + i * 0.04), Y(0.545 + i * 0.04), 0.15, 0.152, 0x2c2f33));
        L.dark.push(cy(Y(0.745), Y(0.77), 0.03, 0.03, 0x111213)); // (the plug cap)
        // (the power valve's cover on the right of the barrel; the plug's lead)
        L.metal.push(cy(Y(0.6), Y(0.665), 0.07, 0.024, alu, -0.02, 0.076));
        L.rubber.push(pipe([[0.125, Y(0.772), 0], [0.1, Y(0.83), 0.02], [0.02, Y(0.85), 0.03]], 0.006, lum(cw.accent) > 0.2 ? cw.accent : 0xd8372c, 5, 8));
        // (the stub the pipe hangs off)
        L.metal.push(rod([0.15, Y(0.64), 0.01], [0.226, Y(0.64), 0.02], 0.027, alu, 10, 0.024));
      } else {
        L.dark.push(cy(Y(0.5), Y(0.67), 0.125, 0.12, 0x2f3236));
        L.dark.push(cy(Y(0.67), Y(0.76), 0.16, 0.15, 0x3c4045));
        L.dark.push(cy(Y(0.76), Y(0.805), 0.15, 0.13, lum(cw.accent) > 0.2 ? cw.accent : 0xff6a13)); // (the cam cover)
        // (ribs round the cylinder, the cam chain's tunnel up its left side)
        for (let i = 0; i < 3; i++) L.dark.push(cy(Y(0.535 + i * 0.042), Y(0.547 + i * 0.042), 0.136, 0.131, 0x44484d));
        L.dark.push(cy(Y(0.5), Y(0.76), 0.055, 0.022, 0x35383c, 0, -0.07));
        L.metal.push(rod([0.168, Y(0.745), 0.024], [0.216, Y(0.75), 0.03], 0.028, alu, 10, 0.024));
      }
      // the intake behind the cylinder, into the airbox: a carburettor with
      // its float bowl on a two-stroke, a throttle body on a four-stroke
      L.dark.push(rod([0.04, Y(0.66), 0], [-0.12, Y(0.72), 0], 0.03, 0x1d1f22, 10));
      L.metal.push(tint(new THREE.BoxGeometry(0.06, 0.074, 0.068).rotateZ(-0.36).translate(-0.035, Y(0.688), 0), two ? alu : 0x565a5f));
      if (two) {
        L.metal.push(tint(new THREE.CylinderGeometry(0.027, 0.024, 0.042, 10).translate(-0.045, Y(0.632), 0), 0x7b8187));
        L.dark.push(tint(new THREE.CylinderGeometry(0.019, 0.021, 0.036, 10).translate(-0.022, Y(0.742), 0), 0x202225));
      } else L.dark.push(box(0.022, 0.034, 0.022, -0.012, Y(0.738), 0.018, 0x1a1b1d));
      // radiator hoses
      for (const s of [-1, 1]) L.rubber.push(pipe([[0.16, Y(0.72), s * 0.05], [0.2, Y(0.74), s * 0.09], [0.24, Y(0.7), s * 0.115]], 0.012, 0x141516, 6, 10));
    }

    // --- radiators (behind the shrouds), the tank, the seat, the airbox
    for (const s of [-1, 1]) {
      // (a radiator each side of the frame, broad face to the wind, its
      // louvres across the front)
      const place = (gg) => gg.rotateZ(0.12).rotateY(-s * 0.1).translate(0.3, Y(0.7), s * 0.108);
      L.dark.push(tint(place(new THREE.BoxGeometry(0.045, 0.31, 0.115)), 0x202326));
      for (let i = 0; i < 9; i++) L.metal.push(tint(place(new THREE.BoxGeometry(0.014, 0.005, 0.118).rotateZ(0.5).translate(0.024, -0.13 + i * 0.0325, 0)), 0x6d7379));
      L.dark.push(tint(place(new THREE.BoxGeometry(0.05, 0.016, 0.12).translate(0, 0.162, 0)), 0x2f3338));
    }
    // (the filler cap on top of the tank)
    L.dark.push(tint(new THREE.CylinderGeometry(0.03, 0.033, 0.022, 16).translate(0.3, Y(0.973), 0), 0x1a1b1d));
    // the skid plate under the cradle
    L.metal.push(slab([[0.33, Y(0.36)], [0.245, Y(0.238)], [0.0, Y(0.236)], [-0.09, Y(0.275)], [-0.092, Y(0.262)], [-0.005, Y(0.222)], [0.252, Y(0.224)], [0.345, Y(0.355)]], 0.17, 0, silver, 0.004));
    {
      const tk = new THREE.CapsuleGeometry(0.085, 0.24, 6, 16).rotateZ(Math.PI / 2);
      tk.scale(1, 0.72, 1.12);
      tk.translate(0.22, Y(0.905), 0);
      L.plastic.push(tint(tk, plasticC));
    }
    {
      const sh = C.seatH;
      const pts = [[-0.8, Y(sh - 0.05)], [-0.81, Y(sh - 0.005)], [-0.45, Y(sh + 0.005)], [-0.05, Y(sh + 0.005)], [0.12, Y(sh + 0.025)], [0.27, Y(sh + 0.07)], [0.31, Y(sh + 0.05)], [0.2, Y(sh - 0.01)], [0.0, Y(sh - 0.065)], [-0.45, Y(sh - 0.065)]];
      const sg = slab(pts, 0.25, 0, null, 0.03);
      const pa = sg.getAttribute('position');
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i);
        const k = x > -0.12 ? 1 - 0.45 * clamp((x + 0.12) / 0.42, 0, 1) : x < -0.6 ? 1 - 0.25 * clamp((-0.6 - x) / 0.2, 0, 1) : 1;
        pa.setZ(i, pa.getZ(i) * k);
        // (crowned across the top)
        pa.setY(i, pa.getY(i) - 2.6 * (pa.getZ(i) * pa.getZ(i)));
      }
      sg.computeVertexNormals();
      add(sg, mSeat);
    }
    L.dark.push(box(0.42, 0.2, 0.19, -0.38, Y(0.8), 0, 0x1c1e21));

    // --- plastics: the shrouds and side panels (painted), the rear fender
    const name = (spec.name || '').split(' ')[0] || 'MX';
    const shroudT = tex(shroudTex(name, cw));
    // (a painted slab: its faces carry the picture, its edges are plain)
    const painted = (map, edge) => [P({ map, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.2 }), P({ color: edge, roughness: 0.4, clearcoat: 0.4 })];
    const mShroud = painted(shroudT, cw.hull);
    {
      // (moulded: from the seat's nose forward along the tank, out round
      // the radiator, down to a point; fuller in the middle than at its
      // edges. The picture goes on by its side view, as it did flat.)
      const top = new THREE.CatmullRomCurve3([[-0.12, 0.905], [0.06, 0.965], [0.22, 0.998], [0.36, 0.985], [0.435, 0.925]].map(([x, y]) => new THREE.Vector3(x, Y(y), 0)), false, 'centripetal');
      const bot = new THREE.CatmullRomCurve3([[-0.12, 0.85], [0.03, 0.8], [0.11, 0.65], [0.2, 0.515], [0.31, 0.5], [0.395, 0.6]].map(([x, y]) => new THREE.Vector3(x, Y(y), 0)), false, 'centripetal');
      const x0 = -0.12, x1 = 0.435, y0 = Y(0.5), y1 = Y(0.998);
      for (const s of [-1, 1]) {
        const rows = [];
        const n = 22, m = 10;
        for (let i = 0; i <= n; i++) {
          const u = i / n;
          const a = top.getPoint(u), b2 = bot.getPoint(u);
          const zb = ramp(u, [[0, 0.118], [0.3, 0.132], [0.62, 0.172], [0.85, 0.18], [1, 0.166]]);
          const row = [];
          for (let j = 0; j <= m; j++) {
            const v = j / m;
            // (tucked in along the top, where it meets the tank)
            const z = zb + 0.024 * Math.sin(Math.PI * v) * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, u * 1.15))) - 0.03 * (1 - sstep(0, 0.3, v)) * (1 - 0.6 * u) - 0.012 * sstep(0.75, 1, v);
            row.push([a.x + (b2.x - a.x) * v, a.y + (b2.y - a.y) * v, s * z]);
          }
          rows.push(row);
        }
        const sg = loft(rows, null, 0.007, [0, 0, s], (p) => {
          const uu = clamp((p.x - x0) / (x1 - x0), 0, 1);
          return [s < 0 ? 1 - uu : uu, clamp((p.y - y0) / (y1 - y0), 0, 1)];
        });
        add(sg, mShroud[0]);
      }
    }
    const sideT = tex(plateTex(spec.plate || '1', cw.deck, cw.deck, 352, 112));
    const sidePts = [[-0.15, Y(0.895)], [-0.64, Y(0.905)], [-0.69, Y(0.87)], [-0.63, Y(0.8)], [-0.33, Y(0.745)], [-0.15, Y(0.745)], [-0.125, Y(0.8)]];
    const mSide = painted(sideT, cw.deck);
    for (const s of [-1, 1]) {
      const sg = fitUv(slab(sidePts, 0.014, 0, null, 0.004), sidePts, s < 0);
      swing(sg, -0.4, 0, 0, -s * 0.06);
      sg.translate(0, 0, s * 0.128);
      add(sg, mSide);
    }
    {
      const sh = C.seatH;
      // (moulded: out from under the seat, kicked up to its tail, its
      // sides turned down where it meets the number plates)
      L.plastic.push(
        fender(
          [[-0.36, Y(sh - 0.058)], [-0.6, Y(sh - 0.046)], [-0.84, Y(sh - 0.008)], [-1.04, Y(sh + 0.06)], [-1.2, Y(sh + 0.125)]],
          (t) => ramp(t, [[0, 0.2], [0.3, 0.215], [0.7, 0.175], [0.92, 0.115], [1, 0.06]]),
          (t) => 0.042 * (1 - sstep(0.25, 0.8, t)) + 0.008,
          plasticC,
          1.6
        )
      );
    }

    // --- the exhaust: a two-stroke's expansion chamber, or a four-stroke's
    // header pipe, and the silencer along the right side
    const ex = C.exhaust;
    const sx0 = -0.27, sy0 = Y(two ? 0.64 : 0.68);
    if (two) {
      // (header, the fat belly, the cone back down to a thin stinger)
      const sm = (e0, e1, t) => {
        const k = clamp((t - e0) / (e1 - e0), 0, 1);
        return k * k * (3 - 2 * k);
      };
      const bulge = (t) => 0.021 + 0.039 * sm(0.06, 0.45, t) - 0.043 * sm(0.5, 0.84, t);
      L.chrome.push(pipe([[0.22, Y(0.64), 0.02], [0.31, Y(0.56), 0.045], [0.33, Y(0.41), 0.075], [0.21, Y(0.29), 0.11], [0.0, Y(0.315), 0.15], [-0.15, Y(0.48), 0.168], [sx0 + 0.01, sy0 - 0.01, ex[2] - 0.006]], bulge, 0x6f7378, 14, 60));
    } else {
      L.chrome.push(pipe([[0.21, Y(0.75), 0.03], [0.285, Y(0.67), 0.06], [0.285, Y(0.52), 0.1], [0.12, Y(0.43), 0.145], [-0.1, Y(0.55), 0.17], [sx0 + 0.01, sy0 - 0.01, ex[2] - 0.006]], 0.021, 0xc4b19a, 10, 50));
    }
    {
      const r0 = two ? 0.042 : 0.055;
      L.metal.push(rod([sx0, sy0, ex[2] - 0.004], [ex[0] + 0.02, ex[1], ex[2]], r0, two ? 0x9ea3a8 : 0xb6bbc0, 18, r0 * 0.92));
      L.dark.push(rod([ex[0] + 0.03, ex[1], ex[2]], [ex[0] - 0.005, ex[1], ex[2]], r0 * 0.9, 0x2a2c2f, 18, r0 * 0.75));
      L.dark.push(rod([ex[0] - 0.004, ex[1], ex[2]], [ex[0] - 0.02, ex[1], ex[2]], 0.014, 0x111112, 10));
      // (its strap to the subframe)
      L.metal.push(rod([-0.45, sy0 + 0.045 + 0.01, ex[2] - 0.01], [-0.43, Y(0.795), 0.095], 0.008, silver, 6));
    }

    // --- pegs, the brake pedal, the gear lever
    for (const s of [-1, 1]) {
      L.dark.push(box(0.1, 0.02, 0.075, -0.055, Y(0.365), s * 0.178, 0x3b3e42));
      for (let i = 0; i < 4; i++) L.dark.push(box(0.008, 0.012, 0.075, -0.095 + i * 0.026, Y(0.38), s * 0.178, 0x1c1d1f));
      L.metal.push(box(0.05, 0.05, 0.05, -0.07, Y(0.37), s * 0.125, silver));
    }
    L.metal.push(pipe([[-0.11, Y(0.43), 0.135], [-0.02, Y(0.36), 0.158], [0.07, Y(0.34), 0.165]], 0.008, silver, 6, 10));
    L.dark.push(box(0.04, 0.012, 0.05, 0.075, Y(0.345), 0.17, 0x2a2c2f));
    L.metal.push(pipe([[-0.04, Y(0.42), -0.125], [0.02, Y(0.42), -0.155], [0.07, Y(0.44), -0.165]], 0.007, silver, 6, 8));

    // merge the body
    add(merge(L.plastic), mPlastic);
    add(merge(L.metal), mMetal);
    add(merge(L.dark), mDark);
    add(merge(L.rubber), mRubber, g, false);
    add(merge(L.chrome), mChrome);

    // --- the front end: it turns about the steering axis, the forks slide
    // (steer frame: local Y up the steering axis, X forward square to it)
    const steerBase = new THREE.Group();
    steerBase.position.copy(head);
    steerBase.rotation.z = th;
    g.add(steerBase);
    const steer = (this.steer = new THREE.Group());
    steerBase.add(steer);
    // (geometry built in the bike's own frame, carried into the steer frame)
    const toSteer = (gg) => gg.translate(-head.x, -head.y, 0).rotateZ(-th);
    {
      const F = { metal: [], dark: [], plastic: [] };
      const fz = 0.105;
      F.metal.push(box(0.12, 0.032, 0.29, off * 0.4, 0.075, 0, anod), box(0.13, 0.042, 0.3, off * 0.4, -0.092, 0, anod));
      F.metal.push(tint(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 10).translate(0, 0.1, 0), silver));
      for (const s of [-1, 1]) {
        F.dark.push(tint(new THREE.CylinderGeometry(0.0265, 0.0265, 0.5, 16).translate(off, -0.135, s * fz), 0x2b3037));
        F.metal.push(tint(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 12).translate(off, 0.125, s * fz), silver));
        F.metal.push(tint(new THREE.CylinderGeometry(0.029, 0.029, 0.03, 16).translate(off, -0.37, s * fz), anod));
        // the bar clamps on the top clamp
        F.metal.push(box(0.04, 0.045, 0.035, 0.0, 0.11, s * 0.055, anod));
      }
      add(merge(F.metal), mMetal, steer);
      add(merge(F.dark), mDark, steer);
      // the front fender (high on the bottom clamp) and the number plate
      const lc = new THREE.Vector3(head.x + sinT * 0.092, head.y - cosT * 0.092, 0);
      const ly = lc.y + 0.03;
      // (moulded: a tail behind the forks, arched over the wheel, drooping
      // to a duck-bill tip)
      const fg = fender(
        [[lc.x - 0.23, ly - 0.1], [lc.x - 0.1, ly - 0.026], [lc.x + 0.08, ly + 0.012], [lc.x + 0.3, ly - 0.006], [lc.x + 0.51, ly - 0.066], [lc.x + 0.7, ly - 0.16]],
        (t) => ramp(t, [[0, 0.1], [0.22, 0.15], [0.55, 0.19], [0.86, 0.14], [1, 0.06]]),
        (t) => 0.02 + 0.014 * Math.sin(Math.PI * t),
        plasticC,
        2.2
      );
      F.plastic.push(toSteer(fg));
      add(merge(F.plastic), mPlastic, steer);
      // the plate: leaning back with the forks, in front of the bars
      const plT = tex(plateTex(spec.plate || '1', cw.deck, plasticC));
      const ppts = [[-0.13, -0.1], [0.13, -0.1], [0.14, 0.1], [0.08, 0.13], [-0.08, 0.13], [-0.14, 0.1]];
      // (printed on the front only: from the saddle you see its plain back)
      const pg = frontOnly(fitUv(slab(ppts, 0.008, 0, null, 0.003), ppts, false));
      pg.rotateY(Math.PI / 2);
      pg.rotateZ(th - 0.08);
      pg.translate(head.x + 0.095, head.y + 0.06, 0);
      add(toSteer(pg), painted(plT, plasticC), steer);
      // (a small LED light under the number, enduro style)
      const hl = new THREE.BoxGeometry(0.018, 0.032, 0.1);
      hl.rotateZ(th - 0.08);
      hl.translate(head.x + 0.143, head.y - 0.022, 0);
      add(toSteer(hl), CAR_MAT.head, steer, false);
    }
    // the bars (level again on top of the tilted clamps)
    {
      const bar = new THREE.Group();
      bar.position.set(0.0, 0.135, 0);
      bar.rotation.z = -th;
      steer.add(bar);
      const B = { metal: [], rubber: [], dark: [], plastic: [] };
      const bp = [[-0.075, 0.08, -0.4], [-0.055, 0.07, -0.27], [-0.008, 0.012, -0.11], [0, 0, 0], [-0.008, 0.012, 0.11], [-0.055, 0.07, 0.27], [-0.075, 0.08, 0.4]];
      B.metal.push(pipe(bp, (t) => 0.0115 + 0.003 * Math.max(0, 1 - Math.abs(t - 0.5) * 5), silver, 8, 30));
      const pad = new THREE.CapsuleGeometry(0.028, 0.13, 4, 10).rotateX(Math.PI / 2).translate(-0.004, 0.028, 0);
      B.plastic.push(tint(pad, cw.accent));
      for (const s of [-1, 1]) {
        const gg = new THREE.CylinderGeometry(0.0168, 0.0168, 0.125, 12).rotateX(Math.PI / 2).rotateY(s * 0.12).translate(-0.071, 0.077, s * 0.338);
        B.rubber.push(tint(gg, 0x18191b));
        B.rubber.push(tint(new THREE.CylinderGeometry(0.019, 0.019, 0.012, 12).rotateX(Math.PI / 2).translate(-0.076, 0.079, s * 0.402), 0x111112));
        // the perch and its lever (clutch on the left, front brake on the right)
        B.dark.push(box(0.035, 0.03, 0.035, -0.045, 0.06, s * 0.245, 0x232528));
        B.metal.push(pipe([[-0.03, 0.055, s * 0.25], [0.01, 0.045, s * 0.3], [0.0, 0.035, s * 0.395]], 0.0055, silver, 6, 10));
        // the anchor the rider's hand wraps round
        const an = new THREE.Object3D();
        an.position.set(-0.071, 0.077 + 0.012, s * 0.338);
        bar.add(an);
        if (s > 0) this.gripR = an;
        else this.gripL = an;
      }
      B.dark.push(box(0.04, 0.03, 0.04, -0.04, 0.085, 0.26, 0x1a1b1d)); // (the brake's reservoir)
      // hand guards: a shield in front of each grip, on an arm off the bar
      for (const s of [-1, 1]) {
        const rows = [];
        for (let i = 0; i <= 6; i++) {
          const v = i / 6;
          const row = [];
          for (let j = 0; j <= 8; j++) {
            const u = j / 8;
            row.push([0.01 + 0.018 * Math.sin(Math.PI * v) - 0.07 * u * u, 0.04 + 0.074 * v * (1 - 0.25 * u) - 0.006 * u, s * (0.258 + 0.16 * u)]);
          }
          rows.push(row);
        }
        B.plastic.push(loft(rows, cw.deck, 0.005, [1, 0, 0]));
        B.dark.push(rod([-0.03, 0.058, s * 0.2], [0.008, 0.07, s * 0.26], 0.007, 0x1a1b1d, 6));
      }
      add(merge(B.metal), mMetal, bar);
      add(merge(B.rubber), mRubber, bar);
      add(merge(B.dark), mDark, bar);
      add(merge(B.plastic), mPlastic, bar);
    }
    // the sliding half of the forks: the lower legs, the guards, the caliper
    // and the wheel
    const slider = (this.slider = new THREE.Group());
    steer.add(slider);
    {
      const fz = 0.105;
      const S2 = { metal: [], plastic: [], dark: [] };
      const yAx = -Lh;
      for (const s of [-1, 1]) {
        S2.metal.push(tint(new THREE.CylinderGeometry(0.0215, 0.0215, Lh - 0.2, 14).translate(off, yAx + 0.04 + (Lh - 0.2) / 2, s * fz), 0xc9a557));
        S2.dark.push(box(0.065, 0.11, 0.05, off + 0.005, yAx + 0.025, s * fz, 0x2a2d31));
        {
          // (the guard: wrapped round the front of the leg, flared at the axle)
          const rows = [];
          for (const [yy, r] of [[yAx - 0.02, 0.05], [yAx + 0.05, 0.046], [yAx + 0.12, 0.037], [yAx + 0.25, 0.034], [yAx + 0.38, 0.033]]) {
            const row = [];
            for (let j = 0; j <= 10; j++) {
              const ph = (-105 + 21 * j) * (Math.PI / 180);
              row.push([off + r * Math.cos(ph), yy, s * fz + r * Math.sin(ph)]);
            }
            rows.push(row);
          }
          S2.plastic.push(loft(rows, cw.deck, 0.005, [1, 0, 0]));
        }
      }
      S2.dark.push(box(0.07, 0.085, 0.035, off - 0.065, yAx + 0.11, -fz - 0.025, 0x2b2d31));
      add(merge(S2.metal), mChrome, slider);
      add(merge(S2.plastic), mPlastic, slider);
      add(merge(S2.dark), mDark, slider);
      const wf = bikeWheel(Rf, 0.267, 0.085, true, cw.rim, anod);
      const wg = new THREE.Group();
      wg.position.set(off, yAx, 0);
      wg.rotation.z = -th;
      slider.add(wg);
      const spin = (this.fSpin = new THREE.Group());
      wg.add(spin);
      add(wf.rubber, mRubber, spin);
      add(wf.metal, mMetal, spin);
    }

    // --- the swingarm: pivots on the frame, carries the back wheel; the
    // shock pushes on it, the chain runs along it
    const Pv = new THREE.Vector3(-0.1, Y(0.42), 0);
    const Ls = Math.hypot(R0.x - Pv.x, R0.y - Pv.y);
    const psi0 = Math.atan2(R0.y - Pv.y, R0.x - Pv.x);
    this.Pv = Pv;
    this.Ls = Ls;
    this.R0y = R0.y;
    const arm = (this.arm = new THREE.Group());
    arm.position.copy(Pv);
    arm.rotation.z = psi0;
    g.add(arm);
    const toArm = (gg) => gg.translate(-Pv.x, -Pv.y, 0).rotateZ(-psi0);
    {
      const A2 = { metal: [], dark: [] };
      for (const s of [-1, 1]) {
        A2.metal.push(pipe([[Pv.x, Pv.y, s * 0.085], [Pv.x - 0.2, Pv.y - 0.02, s * 0.098], [R0.x + 0.03, R0.y + 0.004, s * 0.104]], (t) => 0.025 - 0.008 * t, silver, 10, 16));
        A2.metal.push(box(0.07, 0.04, 0.02, R0.x + 0.01, R0.y, s * 0.104, silver));
      }
      A2.metal.push(rod([Pv.x - 0.13, Pv.y - 0.01, -0.095], [Pv.x - 0.13, Pv.y - 0.01, 0.095], 0.018, silver, 8));
      A2.metal.push(rod([Pv.x, Pv.y, -0.12], [Pv.x, Pv.y, 0.12], 0.016, 0x8a8f94, 10));
      // chain slider and guide
      A2.dark.push(box(0.2, 0.022, 0.024, Pv.x - 0.12, Pv.y + 0.01, -0.07, 0x111213));
      A2.dark.push(box(0.12, 0.05, 0.03, R0.x + 0.17, R0.y - 0.06, -0.065, 0x111213));
      // the linkage under the pivot
      A2.metal.push(box(0.12, 0.03, 0.06, Pv.x - 0.08, Pv.y - 0.06, 0, silver));
      for (const gg of A2.metal) toArm(gg);
      for (const gg of A2.dark) toArm(gg);
      add(merge(A2.metal), mMetal, arm);
      add(merge(A2.dark), mDark, arm);
      const wr = bikeWheel(Rr, 0.236, 0.115, false, cw.rim, anod);
      const wg = (this.rWheel = new THREE.Group());
      wg.position.set(Ls, 0, 0);
      arm.add(wg);
      const spin = (this.rSpin = new THREE.Group());
      wg.add(spin);
      add(wr.rubber, mRubber, spin);
      add(wr.metal, mMetal, spin);
      // the brake caliper (it rides on the arm, not the wheel)
      const cal = toArm(box(0.07, 0.06, 0.03, R0.x + 0.07, R0.y - 0.075, wr.zh + 0.03, 0x2b2d31));
      add(cal, mDark, arm);
      this.chainZ = -(wr.zh + 0.014);
    }
    // the shock: from the frame down to the linkage
    {
      this.shockTop = new THREE.Vector3(-0.15, Y(0.69), 0);
      this.shockLow = new THREE.Vector3(-0.19, Y(0.355), 0); // (at rest)
      const lowArm = this.shockLow.clone().sub(Pv);
      lowArm.applyAxisAngle(new THREE.Vector3(0, 0, 1), -psi0);
      this.shockLowArm = lowArm;
      const sk = (this.shock = new THREE.Group());
      g.add(sk);
      sk.position.copy(this.shockTop);
      add(merge([disc(0.022, 0.04, 0, 0, 0, 0x2a2d31, 12), tint(new THREE.CylinderGeometry(0.025, 0.025, 0.17, 14).translate(0, -0.085, 0), 0x2f3338), tint(new THREE.CylinderGeometry(0.021, 0.021, 0.13, 12).translate(-0.04, -0.08, 0), cw.trim), rod([0, -0.02, 0], [-0.04, -0.02, 0], 0.01, 0x2a2d31, 6)]), mDark, sk);
      const sp = (this.shockSpring = add(coilGeo(0.036, 0.0065, 8, spring), mPlastic, sk, false));
      sp.position.y = -0.035;
      const shaft = (this.shockShaft = add(tint(new THREE.CylinderGeometry(0.009, 0.009, 1, 8).translate(0, -0.5, 0), 0xd0d4d8), mChrome, sk, false));
      shaft.position.y = -0.17;
      const eye = (this.shockEye = add(merge([disc(0.02, 0.04, 0, 0, 0, 0x2a2d31, 12), tint(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 14), 0x2a2d31)]), mDark, sk, false));
      void eye;
    }
    // the chain: top and bottom runs between the sprockets
    {
      const cg = tint(new THREE.BoxGeometry(1, 0.012, 0.013), 0x2e3033);
      this.chainTop = add(cg, mDark, g, false);
      this.chainBot = add(cg.clone(), mDark, g, false);
      this.sprocket = new THREE.Vector3(-0.035, Y(0.405), 0);
    }

    // --- where the rider goes
    this.anchors = {
      bike: true,
      seat: new THREE.Vector3(-0.27, Y(C.seatH + 0.005), 0),
      footL: new THREE.Vector3(-0.05, Y(0.385), -0.19),
      footR: new THREE.Vector3(-0.05, Y(0.385), 0.19),
      footBackL: new THREE.Vector3(-0.085, Y(0.385), -0.19),
      footBackR: new THREE.Vector3(-0.085, Y(0.385), 0.19),
      // stopped: the left boot on the ground; in a turn: the inside leg out
      footDown: new THREE.Vector3(0.02, Y(0.04), -0.37),
      legOut: new THREE.Vector3(0.3, Y(0.5), 0.42),
      ground: Y(0),
    };
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this.group.traverse((o) => {
      if (o.isMesh && o.castShadow !== false) o.receiveShadow = true;
    });
    this.update({ wheels: null, steerAngle: 0 }, 0);
  }

  // (a bike has no cockpit: first person you look over its own bars)
  setFirstPerson() {}

  // T: the physics telemetry (or a remote player's stand-in)
  update(T, dt) {
    void dt;
    const ws = T.wheels;
    const wf = ws && ws[0], wr = ws && ws[1];
    const th = this.th;
    // the forks: they slide along their own axis
    const dF = wf && wf.d != null ? wf.d : this.restF;
    this.slider.position.y = clamp((this.restF - dF) / Math.cos(th), -0.16, 0.3);
    // (and the bars shaking after a landing that wasn't straight)
    this.steer.rotation.y = ((T.steerAngle || 0) + (T.wobble || 0) * 0.32) / Math.cos(th);
    this.fSpin.rotation.z = wf ? -(wf.ang || 0) : 0;
    // the swingarm swings to put the back hub where the physics has it
    const dR = wr && wr.d != null ? wr.d : this.restR;
    const Ls = this.Ls, Pv = this.Pv;
    const dy = clamp(this.R0y + (this.restR - dR) - Pv.y, -Ls * 0.9, Ls * 0.9);
    const dx = -Math.sqrt(Ls * Ls - dy * dy);
    const psi = Math.atan2(dy, dx);
    this.arm.rotation.z = psi;
    this.rWheel.rotation.z = -psi;
    this.rSpin.rotation.z = wr ? -(wr.ang || 0) : 0;
    // the shock: to the linkage (which moves it further than the arm does)
    const lo = this._v.copy(this.shockLowArm).applyAxisAngle(Z, psi).add(Pv);
    lo.sub(this.shockLow).multiplyScalar(2.2).add(this.shockLow);
    const sv = this._w.subVectors(lo, this.shockTop);
    const len = Math.max(0.2, sv.length());
    this.shock.quaternion.setFromUnitVectors(DOWN, sv.normalize());
    this.shockSpring.scale.y = Math.max(0.05, len - 0.075);
    this.shockShaft.scale.y = Math.max(0.02, len - 0.17);
    this.shockEye.position.y = -len;
    // the chain: front sprocket to the back one
    const hx = Pv.x + dx, hy = Pv.y + dy;
    const s0 = this.sprocket;
    this.run(this.chainTop, s0.x, s0.y + 0.036, hx, hy + 0.108);
    this.run(this.chainBot, s0.x, s0.y - 0.036, hx, hy - 0.108);
  }

  run(m, x0, y0, x1, y1) {
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, this.chainZ);
    m.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    m.scale.x = Math.hypot(x1 - x0, y1 - y0);
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    for (const m of this.mats) m.dispose();
    for (const t of this.texs) t.dispose();
  }
}
const Z = new THREE.Vector3(0, 0, 1);
const DOWN = new THREE.Vector3(0, -1, 0);
