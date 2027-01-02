// Boat motors, built in code, with the parts you would see on the real
// thing: outboards (a sculpted cowl with its decal, the leg, the cavitation
// plate, the gearcase and the prop), surface drives for the race boats,
// stern legs, a cruise ship's pods and an inboard's shaft and rudder, plus
// the engine hatches and exhaust outlets that go with an inboard. No real
// makers' names anywhere: the decals only say what the motor is.
//
// Every drive is { group, pivot, steer, prop, kind, ... }:
//   group  where it hangs on the boat (fixed to the hull)
//   pivot  trim and tilt (about z)
//   steer  steering (about y)
//   prop   the propeller (spins about x), with a blur disc for when it is
//          turning too fast to see the blades
// An outboard tilts about its tilt tube and steers inside that (group >
// pivot > steer); a stern or surface drive steers on its gimbal and trims
// inside that (group > steer > pivot). A drive's size is its group's scale.

import * as THREE from 'three';
import { DEG, tint, merge, box, cyl, tube, soft, profile, canvasTex } from './boatgeo.js';
import { telltaleAt } from './telltale.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------ materials
const MAT = {
  paint: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.07 }),
  dark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.95 }),
  // (props: both faces, as the blades are thin shells)
  prop: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 1, side: THREE.DoubleSide }),
  ramBody: new THREE.MeshStandardMaterial({ color: 0x24282c, roughness: 0.4, metalness: 0.5 }),
  ramRod: new THREE.MeshStandardMaterial({ color: 0xd8dbdf, roughness: 0.12, metalness: 1 }),
};

function mesh(geo, mat, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// ------------------------------------------------------------------ shapes
// a superellipse point for angle t (p = 2 a circle, bigger = squarer)
const se = (t, p) => {
  const c = Math.cos(t), s = Math.sin(t);
  return [Math.sign(c) * Math.pow(Math.abs(c), 2 / p), Math.sign(s) * Math.pow(Math.abs(s), 2 / p)];
};
// NACA four-digit thickness (half thickness per unit thickness, 0..0.5)
const naca = (x) => 5 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x);

// A closed skin through rings of points ([x, y, z], the same count each),
// capped at both ends and wound to face out. Smooth normals.
function loft(rings, c) {
  const n = rings[0].length;
  const pos = [];
  for (const r of rings) for (const p of r) pos.push(p[0], p[1], p[2]);
  const idx = [];
  const R = rings.length;
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < n; j++) {
    const a = i * n + j, b = i * n + ((j + 1) % n), c2 = a + n, d = b + n;
    idx.push(a, c2, b, b, c2, d);
  }
  for (const [ri, flip] of [[0, false], [R - 1, true]]) {
    const ctr = [0, 0, 0];
    for (const p of rings[ri]) for (let k = 0; k < 3; k++) ctr[k] += p[k] / n;
    const ci = pos.length / 3;
    pos.push(...ctr);
    for (let j = 0; j < n; j++) {
      const a = ri * n + j, b = ri * n + ((j + 1) % n);
      if (flip) idx.push(ci, b, a);
      else idx.push(ci, a, b);
    }
  }
  // face out: the enclosed volume comes out positive
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
    vol += pos[a] * (pos[b + 1] * pos[d + 2] - pos[b + 2] * pos[d + 1]) - pos[a + 1] * (pos[b] * pos[d + 2] - pos[b + 2] * pos[d]) + pos[a + 2] * (pos[b] * pos[d + 1] - pos[b + 1] * pos[d]);
  }
  if (vol < 0) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return c === undefined ? g : tint(g, c);
}

// A horizontal section (in x and z, at height y) between a rounded box (w =
// 0) and a streamlined foil (w = 1), its nose forward (+x):
//   box: { xc, a (half length), b (half width), p }
//   foil: { le (nose x), ch (chord), th (thickness) }
function section(n, y, bx, fo, w) {
  const out = [];
  for (let j = 0; j < n; j++) {
    const t = (j / n) * TAU;
    let x = 0, z = 0;
    if (w < 1) {
      const [c, s] = se(t, bx.p ?? 4);
      x += (bx.xc + bx.a * c) * (1 - w);
      z += bx.b * s * (1 - w);
    }
    if (w > 0) {
      const xn = (1 - Math.cos(t)) / 2;
      x += (fo.le - xn * fo.ch) * w;
      z += Math.sign(Math.sin(t)) * fo.th * naca(xn) * w;
    }
    out.push([x, y, z]);
  }
  return out;
}
// a streamlined strut or leg from y0 down to y1 (foils at each end)
function foilLeg(y0, f0, y1, f1, c, n = 24) {
  return loft([section(n, y0, null, f0, 1), section(n, y1, null, f1, 1)], c);
}
// a body of revolution along x: pts [[x, r], ...]
function lathe(pts, c, seg = 18) {
  const g = new THREE.LatheGeometry(pts.map(([x, r]) => new THREE.Vector2(Math.max(r, 1e-4), x)), seg);
  g.rotateZ(-Math.PI / 2);
  return tint(g, c);
}
// a flat plate (outline [[x, z], ...] for one side, mirrored), dz thick, at height y
function plate(half, y, th, c) {
  const pts = [...half, ...half.slice().reverse().map(([x, z]) => [x, -z])];
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelThickness: th * 0.3, bevelSize: th * 0.3, bevelSegments: 1, curveSegments: 4 });
  g.rotateX(Math.PI / 2);
  g.translate(0, y + th / 2, 0);
  g.computeVertexNormals();
  return tint(g, c);
}

// ------------------------------------------------------------------ propellers
// A propeller: nb blades round a hub, its axis along x. The hub runs from x =
// +hl/2 (where it meets the gearcase) to -hl/2, where the exhaust leaves
// through it (nose: a pod's pulling prop, a cone out front instead). A right
// hand prop (hand 1) turns the way the game spins props (rotation.x going up),
// which is clockwise seen from astern.
//   o: { nb, R, hub, hl, pitch (pitch over diameter), skew, cleaver, color, hand, nose }
const PROP_CACHE = new Map();
function propParts(o) {
  const key = JSON.stringify(o);
  if (PROP_CACHE.has(key)) return PROP_CACHE.get(key);
  const nb = o.nb ?? 3, R = o.R, r0 = o.hub, hl = o.hl ?? r0 * 2.6;
  const hand = o.hand ?? 1;
  const P = (o.pitch ?? 1.1) * 2 * R;
  const skew = o.skew ?? 0.38, rake = o.rake ?? 0.12;
  const C = o.color ?? 0xcfd3d7;
  const NR = 10, NC = 8;
  const blade = [];
  {
    // the blade's middle surface, then a skin either side of it
    const mid = [];
    for (let i = 0; i <= NR; i++) {
      const rn = i / NR;
      const r = r0 * 0.9 + (R - r0 * 0.9) * rn;
      const tip = o.cleaver ? (rn > 0.9 ? Math.sqrt(Math.max(0, 1 - ((rn - 0.9) / 0.1) ** 2)) * 0.55 + 0.45 : 1) : Math.sqrt(Math.max(0, 1 - Math.max(0, (rn - 0.72) / 0.28) ** 2));
      const ch = o.cleaver ? R * (o.chord ?? 0.42) * (0.65 + 0.45 * rn) * tip : R * (o.chord ?? 0.62) * (0.55 + 0.45 * Math.sin(Math.PI * rn * 0.8)) * tip;
      const phi = Math.atan2(P, TAU * r);
      const sk = -hand * skew * rn * rn;
      const row = [];
      for (let j = 0; j <= NC; j++) {
        const c = j / NC - 0.5; // -0.5 trailing edge .. +0.5 leading edge
        const s = c * ch;
        const psi = sk + (hand * s * Math.cos(phi)) / r;
        const x = s * Math.sin(phi) - rake * (r - r0);
        row.push([x, r * Math.cos(psi), r * Math.sin(psi), ch, rn, c]);
      }
      mid.push(row);
    }
    const tmax = R * 0.05;
    const nrm = (i, j) => {
      const a = mid[Math.min(i + 1, NR)][j], b = mid[Math.max(i - 1, 0)][j];
      const c = mid[i][Math.min(j + 1, NC)], d = mid[i][Math.max(j - 1, 0)];
      const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) || 1;
      return n.map((k) => k / l);
    };
    const pos = [];
    const faces = [];
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= NR; i++) for (let j = 0; j <= NC; j++) {
        const p = mid[i][j];
        const rn = p[4], c = p[5];
        // thickest at the root and the middle of the chord; a cleaver stays
        // thick at its trailing edge
        const cw = o.cleaver ? Math.sqrt(Math.max(0, 1 - Math.max(0, 2 * c) ** 2)) * (c < 0 ? 0.5 + 0.5 * (1 + 2 * c) : 1) : Math.sqrt(Math.max(0, 1 - (2 * c) ** 2));
        const t = (tmax * (1 - 0.75 * rn) * cw) / 2;
        const n = nrm(i, j);
        pos.push(p[0] + n[0] * t * side, p[1] + n[1] * t * side, p[2] + n[2] * t * side);
      }
      for (let i = 0; i < NR; i++) for (let j = 0; j < NC; j++) {
        const a = base + i * (NC + 1) + j, b = a + NC + 1;
        if (side > 0) faces.push(a, b, a + 1, a + 1, b, b + 1);
        else faces.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    const one = tint(g.toNonIndexed(), C);
    for (let b = 0; b < nb; b++) blade.push(one.clone().rotateX((b / nb) * TAU));
  }
  // the hub: a barrel with the exhaust bore out the back and the nut inside
  const hub = [];
  const hc = o.hubColor ?? C;
  if (o.nose) {
    hub.push(lathe([[-hl / 2, r0 * 0.95], [-hl * 0.2, r0], [hl * 0.25, r0 * 0.92], [hl * 0.55, r0 * 0.6], [hl * 0.72, r0 * 0.05]], hc, 20));
  } else {
    hub.push(lathe([[hl / 2 + 0.002, r0 * 0.86], [hl / 2, r0 * 0.94], [hl * 0.2, r0], [-hl * 0.3, r0 * 1.02], [-hl / 2, r0 * 1.08], [-hl / 2 - 0.004, r0 * 0.98], [-hl / 2 + 0.01, r0 * 0.78]], hc, 20));
    // inside the bore, dark, and the prop nut on the shaft
    hub.push(lathe([[-hl / 2 + 0.01, r0 * 0.79], [hl * 0.15, r0 * 0.76], [hl * 0.16, 0.0005]], 0x0a0b0c, 16));
    hub.push(cyl(r0 * 0.36, r0 * 0.36, hl * 0.25, -hl * 0.1, 0, 0, 0x6f757b, 6, 0, Math.PI / 2));
    // (and the thrust washer it pushes on)
    hub.push(cyl(r0 * 0.9, r0 * 0.9, 0.012, hl / 2 + 0.008, 0, 0, 0x2a2d31, 18, 0, Math.PI / 2));
  }
  const out = { blades: merge(blade), hub: merge(hub), R, nb };
  PROP_CACHE.set(key, out);
  return out;
}

// the blur of a spinning prop: a smear of its metal round the disc
const BLUR_TEX = new Map();
function blurTex(hub) {
  const k = Math.round(hub * 100);
  if (BLUR_TEX.has(k)) return BLUR_TEX.get(k);
  const t = canvasTex(256, 256, (g, w) => {
    const c = w / 2;
    const gr = g.createRadialGradient(c, c, c * hub, c, c, c);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.08, 'rgba(255,255,255,0.75)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.6)');
    gr.addColorStop(0.86, 'rgba(255,255,255,0.4)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
    // faint streaks round the disc, as the blades catch the light
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(0,0,0,${0.12 + 0.18 * Math.random()})`;
      g.lineWidth = 2 + Math.random() * 5;
      g.beginPath();
      const r = c * (hub + (1 - hub) * Math.random());
      const a = Math.random() * TAU;
      g.arc(c, c, r, a, a + 0.6 + Math.random() * 1.5);
      g.stroke();
    }
  });
  BLUR_TEX.set(k, t);
  return t;
}

// a prop group: the hub (always seen), the blades and the blur disc
function makeProp(o) {
  const pp = propParts(o);
  const prop = new THREE.Group();
  const hub = mesh(pp.hub, MAT.prop);
  const blades = mesh(pp.blades, MAT.prop);
  const bm = new THREE.MeshStandardMaterial({ map: blurTex(o.hub / o.R), color: o.color ?? 0xcfd3d7, transparent: true, opacity: 0, depthWrite: false, roughness: 0.3, metalness: 0.75, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(o.R * 1.02, 36).rotateY(Math.PI / 2), bm);
  disc.castShadow = false;
  disc.userData.noShadow = true;
  disc.visible = false;
  disc.renderOrder = 2;
  prop.add(hub, blades, disc);
  return { prop, blades, blur: disc, nb: pp.nb, dir: o.hand ?? 1 };
}

// Spin a drive's prop at `rate` (radians a second, the real shaft speed;
// negative astern). Past what the eye can follow, the blades give way to
// the blur disc (and never step round faster than they can be seen to).
export function spinProp(d, rate, dt) {
  const p = d.prop;
  if (!p || !d.blades) {
    if (p) p.rotation.x += rate * dt;
    return;
  }
  const a = Math.abs(rate);
  const cap = ((TAU / (d.nb || 3)) * 0.4) / Math.max(dt, 1 / 240);
  p.rotation.x += Math.sign(rate) * Math.min(a, cap) * dt * (d.dir || 1);
  if (p.rotation.x > 1000) p.rotation.x -= TAU * 100;
  if (p.rotation.x < -1000) p.rotation.x += TAU * 100;
  const b = smooth(20, 60, a);
  d.blur.visible = b > 0.01;
  d.blur.material.opacity = 0.82 * b;
  d.blades.visible = b < 0.75;
}
// spin every prop on a boat (traffic and the police: rate in rad/s)
export function spinProps(drives, rate, dt) {
  for (const d of drives) if (d.kind !== 'jet') spinProp(d, rate, dt);
}

// ------------------------------------------------------------------ hydraulic rams
// A ram between a point fixed in `base` and a point that moves with a drive
// (end: an object inside the drive). Its cylinder and rod are re-aimed every
// frame, so trimming or steering the drive pulls the rod in and out.
const UNIT = new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
function addRam(d, base, a, endParent, end, rb, rr, bl) {
  const body = mesh(UNIT, MAT.ramBody);
  const rod = mesh(UNIT, MAT.ramRod);
  base.add(body, rod);
  const anchor = new THREE.Object3D();
  anchor.position.copy(end);
  endParent.add(anchor);
  (d.rams || (d.rams = [])).push({ base, a: a.clone(), end: anchor, body, rod, rb, rr, bl });
}
export function updateRams(d) {
  if (!d.rams) return;
  for (const r of d.rams) {
    _v.copy(r.end.position);
    for (let o = r.end.parent; o && o !== r.base; o = o.parent) {
      o.updateMatrix();
      _v.applyMatrix4(o.matrix);
    }
    _d.subVectors(_v, r.a);
    const L = _d.length() || 1e-3;
    _d.divideScalar(L);
    r.body.position.copy(r.a);
    r.body.quaternion.setFromUnitVectors(_Y, _d);
    r.body.scale.set(r.rb, Math.min(r.bl, L), r.rb);
    r.rod.position.copy(_v);
    r.rod.quaternion.setFromUnitVectors(_Y, _d.negate());
    r.rod.scale.set(r.rr, Math.max(0.02, L - r.bl + 0.05), r.rr);
  }
}

// ------------------------------------------------------------------ the decal
// The top cowl's paint and decal, one texture: the starboard side in the top
// half and the port side in the bottom half (each drawn the way you see it,
// so the writing reads and the stripes sweep aft on both). The cowl is
// len x ht metres; u runs along it, v from the seal (0) to the top (1).
const COWL_TEX = new Map();
function cowlTexture(base, d, len, ht) {
  const key = base + '|' + JSON.stringify(d);
  if (COWL_TEX.has(key)) return COWL_TEX.get(key);
  const hex = '#' + new THREE.Color(base).getHexString();
  const t = canvasTex(1024, 1024, (g, W) => {
    const H = W / 2;
    // pixels per metre along and up the cowl, so the writing is not stretched
    const sy = H / ht / (W / len);
    for (const half of [0, 1]) {
      const aft = half === 0 ? -1 : 1; // which way is aft in this half (starboard: left)
      g.save();
      g.translate(0, half * H);
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      // the paint: a touch lighter toward the top, where it catches the sky
      g.fillStyle = hex;
      g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fillRect(0, 0, W, H * 0.3);
      g.fillStyle = 'rgba(0,0,0,0.08)';
      g.fillRect(0, H * 0.8, W, H * 0.2);
      // (x: 0 aft .. 1 forward, y: 0 bottom .. 1 top, in the safe middle)
      const X = (x) => (aft < 0 ? x : 1 - x) * W;
      const Y = (y) => (1 - y) * H;
      // a crease along the side, under the shoulder
      g.strokeStyle = 'rgba(0,0,0,0.22)';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(X(0.06), Y(0.7));
      g.bezierCurveTo(X(0.35), Y(0.73), X(0.65), Y(0.75), X(0.94), Y(0.66));
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.1)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(X(0.06), Y(0.715));
      g.bezierCurveTo(X(0.35), Y(0.745), X(0.65), Y(0.765), X(0.94), Y(0.675));
      g.stroke();
      if (d.style === 'panel') {
        // a coloured panel down the side with a black slash through it
        g.fillStyle = d.accent;
        g.beginPath();
        g.moveTo(X(0.12), Y(0.12));
        g.lineTo(X(0.9), Y(0.12));
        g.lineTo(X(0.86), Y(0.58));
        g.quadraticCurveTo(X(0.5), Y(0.66), X(0.16), Y(0.6));
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(0,0,0,0.9)';
        g.beginPath();
        g.moveTo(X(0.66), Y(0.12));
        g.lineTo(X(0.74), Y(0.12));
        g.lineTo(X(0.6), Y(0.62));
        g.lineTo(X(0.52), Y(0.63));
        g.closePath();
        g.fill();
      } else if (d.style === 'four') {
        // a plain silver four-stroke: a dark panel round the bottom, a fine
        // line over it, the air intake's black slot high at the back
        g.fillStyle = d.accent;
        g.beginPath();
        g.moveTo(X(0), Y(0.1));
        g.bezierCurveTo(X(0.3), Y(0.02), X(0.7), Y(0.03), X(1), Y(0.12));
        g.lineTo(X(1), Y(0));
        g.lineTo(X(0), Y(0));
        g.fill();
        g.strokeStyle = d.accent;
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(X(0.02), Y(0.17));
        g.bezierCurveTo(X(0.3), Y(0.09), X(0.7), Y(0.1), X(0.98), Y(0.2));
        g.stroke();
        g.fillRect(Math.min(X(0.04), X(0.3)), Y(0.88), W * 0.26, H * 0.05);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = d.ink;
        for (const [txt, x, y, px, f, it] of [[d.hp, 0.2, 0.6, 0.27, '900', 1], [d.type, 0.68, 0.68, 0.135, '900', 0]]) {
          g.save();
          g.translate(X(x), Y(y));
          g.scale(1, sy);
          if (it) g.transform(1, 0, -0.18, 1, 0, 0);
          g.font = `${f} ${Math.round(H * px)}px Arial Black, Arial, sans-serif`;
          g.fillText(txt, 0, 0, W * 0.44);
          g.restore();
        }
        g.restore();
        continue;
      } else {
        // a swept stripe from low aft up toward the front, and a pinstripe
        g.fillStyle = d.accent;
        g.beginPath();
        g.moveTo(X(0.04), Y(0.16));
        g.bezierCurveTo(X(0.3), Y(0.18), X(0.62), Y(0.3), X(0.95), Y(0.52));
        g.lineTo(X(0.95), Y(0.44));
        g.bezierCurveTo(X(0.66), Y(0.24), X(0.34), Y(0.1), X(0.04), Y(0.08));
        g.closePath();
        g.fill();
        g.strokeStyle = d.pin || d.accent;
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(X(0.04), Y(0.22));
        g.bezierCurveTo(X(0.32), Y(0.24), X(0.62), Y(0.36), X(0.95), Y(0.58));
        g.stroke();
      }
      // the horsepower, big and italic, and what the motor is beside it
      g.save();
      g.translate(X(0.5), Y(0.36));
      g.scale(1, sy);
      g.transform(1, 0, -0.22, 1, 0, 0);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = d.ink;
      g.font = `900 ${Math.round(H * 0.3)}px Arial Black, Arial, sans-serif`;
      g.fillText(d.hp, 0, 0);
      const w2 = g.measureText(d.hp).width;
      g.font = `700 ${Math.round(H * 0.1)}px Arial, sans-serif`;
      g.textAlign = 'left';
      g.fillText(d.type, w2 / 2 + W * 0.015, -H * 0.075);
      g.restore();
      // a small wave mark up front
      g.save();
      g.translate(X(0.8), Y(0.62));
      g.scale(1, sy);
      g.strokeStyle = d.ink;
      g.lineWidth = 6;
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        g.moveTo(-40, k * 16 - 12);
        g.bezierCurveTo(-18, k * 16 - 30, 8, k * 16 + 6, 34, k * 16 - 16);
        g.stroke();
      }
      g.restore();
      g.restore();
    }
  });
  t.anisotropy = 8;
  const mat = new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.22, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  COWL_TEX.set(key, mat);
  return mat;
}

// ------------------------------------------------------------------ outboards
// A modern big outboard. Its origin is the tilt tube at the top of the clamp
// bracket; +x points at the boat. In motor units (1 = a big V8, about 2.4 m
// from the top of the cowl to the bottom of the skeg; the group's scale
// sizes it):
//   the cowl from y 0.40 to 1.02, the lower cowl below it, the leg down to
//   the cavitation plate at y = -shaft, the gearcase and prop under that.
//   o: { cowl, lower, size, shaft, hp, type, accent, ink, pin, style, hand, blades }
export function outboard(o = {}) {
  const s = o.size ?? 1;
  const shaft = o.shaft ?? 0.78;
  const cowlC = o.cowl ?? 0x9aa1a7, lowerC = o.lower ?? 0x2b2f33, darkC = 0x101113;
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  const steer = new THREE.Group();
  group.add(pivot);
  steer.position.set(-0.12, 0, 0); // the steering axis, through the swivel bracket
  pivot.add(steer);
  group.scale.setScalar(s);

  // -- the clamp bracket on the transom (fixed), the tilt tube and the trim unit
  const fixed = [];
  const plateP = [[0.09, 0.07], [0.09, -0.53], [0.0, -0.53], [-0.05, -0.38], [-0.06, -0.05], [-0.02, 0.07]];
  for (const sd of [1, -1]) {
    fixed.push(profile(plateP, 0.035, sd * 0.16, lowerC, 0.008));
    for (const y of [-0.12, -0.4]) fixed.push(cyl(0.022, 0.022, 0.012, 0.045, y, sd * 0.182, 0xb9bec4, 8, Math.PI / 2));
  }
  fixed.push(cyl(0.032, 0.032, 0.44, 0, 0, 0, 0xc9ccd0, 12, Math.PI / 2));
  fixed.push(soft(0.13, 0.15, 0.26, -0.01, -0.45, 0, lowerC, 0.03));
  for (const sd of [1, -1]) fixed.push(tube([-0.02, -0.4, sd * 0.085], [-0.085, -0.19, sd * 0.085], 0.028, 0x24282c, 10));
  group.add(mesh(merge(fixed), MAT.dark));

  // -- the swivel bracket (tilts with the motor, does not steer), the trim
  // rams' rods and the steering cylinder across the front
  const swv = [];
  swv.push(cyl(0.055, 0.055, 0.5, -0.12, -0.2, 0, lowerC, 14));
  swv.push(soft(0.16, 0.08, 0.22, -0.065, 0, 0, lowerC, 0.03), soft(0.12, 0.07, 0.16, -0.11, -0.44, 0, lowerC, 0.02));
  for (const sd of [1, -1]) swv.push(tube([-0.085, -0.19, sd * 0.085], [-0.115, -0.1, sd * 0.085], 0.014, 0xd8dbdf, 8));
  swv.push(cyl(0.028, 0.028, 0.38, 0.03, 0.08, 0, 0x3a3f45, 12, Math.PI / 2));
  swv.push(soft(0.12, 0.04, 0.05, -0.04, 0.08, 0, 0x3a3f45, 0.015));
  pivot.add(mesh(merge(swv), MAT.dark));

  // -- the top cowl: lofted rounded sections, wider at the shoulder than the
  // seal line, the front sloping down toward the boat
  const xf = 0.06, xb = -0.88, yb = 0.405, yTop = 1.02;
  const len = xf - xb, ht = yTop - yb;
  const topAt = (u) => {
    // u: 0 front .. 1 back (a smooth curve through these heights)
    const k = [[0, 0.86], [0.18, 0.95], [0.42, 1.005], [0.68, 1.02], [0.88, 0.995], [1, 0.94]];
    let i = 0;
    while (i < k.length - 2 && u > k[i + 1][0]) i++;
    const [u0, y0] = k[i], [u1, y1] = k[i + 1];
    const t = (u - u0) / (u1 - u0);
    return y0 + (y1 - y0) * t * t * (3 - 2 * t);
  };
  const rings = [];
  const NS = 30, NP = 40;
  for (let i = 0; i < NS; i++) {
    const u = (1 - Math.cos((Math.PI * i) / (NS - 1))) / 2;
    const x = xf - u * len;
    const e = Math.abs(2 * u - 1);
    const W = 0.285 * (0.95 + 0.05 * u) * Math.pow(Math.max(0, 1 - Math.pow(e, 3.4)), 1 / 3.4);
    const Hh = (topAt(u) - yb) * Math.pow(Math.max(0, 1 - Math.pow(e, 7)), 1 / 7);
    const ring = [];
    for (let j = 0; j < NP; j++) {
      const t = (j / NP) * TAU;
      const [c, sn] = se(t, 3.1);
      // (a flat underside: the lower half sits on the seal)
      ring.push([x, yb + Hh * Math.max(0, sn), W * c * (sn < 0 ? 1 : 1 + 0.06 * sn * (1 - sn))]);
    }
    rings.push(ring);
  }
  {
    const g = loft(rings).toNonIndexed();
    // uvs per triangle (each triangle takes one side's mapping, so nothing
    // smears across the top or the ends: those stay plain paint)
    const p = g.getAttribute('position');
    const uv = new Float32Array(p.count * 2);
    for (let t = 0; t < p.count; t += 3) {
      const zc = p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2);
      for (let k = t; k < t + 3; k++) {
        const along = (p.getX(k) - xb) / len;
        const v = clamp((p.getY(k) - yb) / ht, 0, 1);
        uv[k * 2] = zc >= 0 ? along : 1 - along;
        uv[k * 2 + 1] = zc >= 0 ? 0.5 + 0.5 * v : 0.5 * v;
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const cm = mesh(g, cowlTexture(cowlC, { hp: o.hp ?? '450', type: o.type ?? 'V8', accent: o.accent ?? '#1b1f24', ink: o.ink ?? '#14171a', pin: o.pin, style: o.style }, len, ht));
    steer.add(cm);
  }

  // -- everything else that steers: the seal, the lower cowl, the air intake,
  // the leg, the plates, the gearcase
  const body = [];
  body.push(soft(0.92, 0.03, 0.57, -0.41, 0.405, 0, darkC, 0.012)); // the seal between top and bottom cowl
  body.push(soft(0.88, 0.3, 0.55, -0.41, 0.25, 0, lowerC, 0.07)); // the lower cowl
  body.push(soft(0.06, 0.035, 0.18, -0.85, 0.3, 0, darkC, 0.012)); // its latch handle at the back
  // the air intake high on the back of the cowl: a dark grille with slats
  body.push(soft(0.05, 0.17, 0.3, xb + 0.018, 0.86, 0, 0x0a0b0c, 0.02));
  for (let k = 0; k < 4; k++) body.push(soft(0.02, 0.012, 0.28, xb + 0.0, 0.795 + k * 0.042, 0, 0x34383d, 0.004));
  // the midsection and leg: from the lower cowl's footprint down into a
  // streamlined foil to the cavitation plate
  const N = 28;
  const legRings = [
    section(N, 0.13, { xc: -0.41, a: 0.4, b: 0.25, p: 4 }, null, 0),
    section(N, 0.03, { xc: -0.36, a: 0.3, b: 0.165, p: 3.4 }, { le: -0.08, ch: 0.52, th: 0.2 }, 0.5),
    section(N, -0.12, null, { le: -0.1, ch: 0.47, th: 0.165 }, 1),
    section(N, -shaft + 0.01, null, { le: -0.08, ch: 0.45, th: 0.15 }, 1),
  ];
  body.push(tint(loft(legRings), cowlC));
  // the idle exhaust relief, aft on the midsection, and the tell-tale: the
  // hole low on the cowl's side that its cooling water squirts out of (on the
  // outboard side of a pair, so neither hoses the other: telltale.js)
  body.push(cyl(0.034, 0.034, 0.03, -0.655, 0.02, 0, 0x060607, 14, 0, Math.PI / 2));
  const ts = o.hand === -1 ? -1 : 1;
  body.push(cyl(0.016, 0.019, 0.03, -0.62, 0.17, ts * 0.285, 0x16181a, 10, Math.PI / 2), cyl(0.009, 0.009, 0.034, -0.62, 0.17, ts * 0.286, 0x030303, 8, Math.PI / 2));
  const telltale = telltaleAt(-0.62, 0.17, ts * 0.3, -0.55, 0.1, ts);
  steer.add(telltale);
  // the anti-splash plate and the cavitation (anti-ventilation) plate over the prop
  body.push(plate([[-0.06, 0], [-0.12, 0.13], [-0.46, 0.165], [-0.54, 0.12], [-0.56, 0]], -shaft + 0.14, 0.018, cowlC));
  body.push(plate([[-0.0, 0], [-0.1, 0.19], [-0.6, 0.245], [-0.76, 0.21], [-0.8, 0.12], [-0.81, 0]], -shaft - 0.012, 0.022, cowlC));
  // the gearcase: a strut, the torpedo with its nose cone, the water intakes and the skeg
  const ty = -shaft - 0.2;
  body.push(foilLeg(-shaft, { le: -0.06, ch: 0.5, th: 0.13 }, ty, { le: -0.03, ch: 0.53, th: 0.11 }, cowlC));
  body.push(lathe([[0.03, 0.001], [0.02, 0.04], [-0.02, 0.07], [-0.1, 0.09], [-0.25, 0.097], [-0.45, 0.09], [-0.6, 0.082], [-0.62, 0.078]], cowlC, 20).translate(0, ty, 0));
  for (const sd of [1, -1]) for (let k = 0; k < 3; k++) body.push(box(0.022, 0.055, 0.01, -0.16 - k * 0.04, -shaft - 0.08, sd * 0.06, 0x08090a));
  body.push(profile([[-0.22, ty - 0.06], [-0.5, ty - 0.06], [-0.57, ty - 0.29], [-0.45, ty - 0.3]], 0.034, 0, cowlC, 0.01));
  // the trim tab (a zinc anode) under the plate, behind the leg
  body.push(soft(0.13, 0.035, 0.05, -0.62, -shaft - 0.04, 0, 0x8b9096, 0.012));
  const bm = mesh(merge(body), MAT.paint);
  steer.add(bm);

  // -- the prop on the gearcase
  const pr = makeProp({ nb: o.blades ?? 3, R: 0.25, hub: 0.075, hl: 0.2, pitch: 1.15, hand: o.hand ?? 1 });
  pr.prop.position.set(-0.71, ty, 0);
  steer.add(pr.prop);

  return {
    group, pivot, steer, prop: pr.prop, blades: pr.blades, blur: pr.blur, nb: pr.nb, dir: pr.dir, kind: 'outboard', cowl: steer, telltale,
    // where the prop sits from the tilt tube (motor units), for the tilt range
    arm: { x: -0.12 - 0.71, y: ty }, size: s, shaft,
  };
}

// ------------------------------------------------------------------ surface drives
// A surface-piercing drive (the race boats): a ball socket through the
// transom, the drive tube running aft with the skeg under it and the big
// cleaver prop on the end, half out of the water at speed, a trim ram on
// top and a steering ram at the side. Origin: the middle of the ball, at the
// transom face (x = 0); the prop sits `drop` below the ball.
//   o: { color, size, drop, blades, propColor, hand }
export function surfaceDrive(o = {}) {
  const s = o.size ?? 1;
  const c = o.color ?? 0x2b2f33;
  const len = 1.0, drop = (o.drop ?? 0) / s;
  const ang = Math.atan2(drop, len);
  const group = new THREE.Group();
  const steer = new THREE.Group();
  const pivot = new THREE.Group();
  group.add(steer);
  steer.position.set(-0.1, 0, 0);
  steer.add(pivot);
  group.scale.setScalar(s);
  // fixed: the transom plate and the ball housing
  group.add(mesh(merge([soft(0.05, 0.56, 0.42, -0.025, 0.1, 0, c, 0.03), tint(new THREE.SphereGeometry(0.125, 18, 12).translate(-0.1, 0, 0), c)]), MAT.dark));
  // the drive (tilted down so the prop sits where it should)
  const tilt = new THREE.Group();
  tilt.rotation.z = ang;
  pivot.add(tilt);
  const dp = [];
  dp.push(lathe([[0.02, 0.095], [-0.12, 0.105], [-0.5, 0.092], [-0.84, 0.078], [-0.9, 0.082], [-0.93, 0.07]], c, 18));
  dp.push(profile([[-0.4, 0.06], [-0.72, 0.06], [-0.68, 0.17], [-0.5, 0.17]], 0.05, 0, c, 0.012)); // the lug the trim ram pushes on
  for (const sd of [1, -1]) dp.push(soft(0.12, 0.06, 0.05, -0.55, 0.0, sd * 0.09, c, 0.015)); // the steering ram's lugs
  dp.push(profile([[-0.36, -0.05], [-0.86, -0.05], [-0.95, -0.38], [-0.72, -0.37]], 0.04, 0, c, 0.012)); // the skeg
  tilt.add(mesh(merge(dp), MAT.paint));
  const nb = o.blades ?? 5;
  const pr = makeProp({ nb, R: 0.27, hub: 0.078, hl: 0.2, pitch: 1.35, cleaver: true, chord: nb > 5 ? 0.34 : 0.4, skew: 0.3, color: o.propColor ?? 0xd9a441, hand: o.hand ?? 1 });
  pr.prop.position.set(-1.02, 0, 0);
  tilt.add(pr.prop);
  const d = { group, pivot, steer, prop: pr.prop, blades: pr.blades, blur: pr.blur, nb: pr.nb, dir: pr.dir, kind: 'surface', size: s };
  // the prop from the trim pivot (drive units), for the tilt range
  d.arm = { x: -0.1 - 1.02 * Math.cos(ang), y: -1.02 * Math.sin(ang) };
  // the rams: trim from the top of the transom plate to the lug, steering
  // from the side of the plate to the drive
  addRam(d, group, new THREE.Vector3(-0.06, 0.32, 0), tilt, new THREE.Vector3(-0.58, 0.15, 0), 0.04, 0.022, 0.32);
  addRam(d, group, new THREE.Vector3(-0.05, 0.02, 0.2), tilt, new THREE.Vector3(-0.55, 0.0, 0.1), 0.032, 0.017, 0.26);
  updateRams(d);
  return d;
}

// ------------------------------------------------------------------ stern legs
// A sterndrive: the engine inside the boat, the leg outside on the transom.
// The gimbal ring steers, the drive trims on it: the upper gear housing with
// the trim rams at its sides, the leg, the cavitation plate, the gearcase
// and a four-blade prop under the transom. Origin: the gimbal, on the
// transom face.
//   o: { color, size, hand }
export function sternLeg(o = {}) {
  const s = o.size ?? 1;
  const c = o.color ?? 0x2b2f33;
  const group = new THREE.Group();
  const steer = new THREE.Group();
  const pivot = new THREE.Group();
  group.add(steer);
  steer.position.set(-0.08, 0, 0);
  steer.add(pivot);
  group.scale.setScalar(s);
  group.add(mesh(soft(0.06, 0.5, 0.46, -0.03, -0.03, 0, c, 0.03), MAT.paint)); // the transom assembly
  const ring = [soft(0.08, 0.44, 0.42, 0.0, 0, 0, c, 0.05)];
  // the trim rams, from the gimbal ring to the sides of the drive
  for (const sd of [1, -1]) ring.push(tube([0.0, -0.16, sd * 0.2], [-0.24, -0.06, sd * 0.19], 0.03, 0x24282c, 10), tube([-0.24, -0.06, sd * 0.19], [-0.36, -0.01, sd * 0.175], 0.016, 0xd8dbdf, 8));
  steer.add(mesh(merge(ring), MAT.paint));
  const dp = [];
  // the bell housing and the upper gear housing over it, with its cap
  const N = 26;
  dp.push(loft([
    section(N, 0.2, { xc: -0.26, a: 0.24, b: 0.13, p: 3 }, null, 0),
    section(N, 0.12, { xc: -0.28, a: 0.29, b: 0.16, p: 3.4 }, null, 0),
    section(N, -0.06, { xc: -0.3, a: 0.3, b: 0.155, p: 3.4 }, { le: -0.02, ch: 0.58, th: 0.24 }, 0.4),
    section(N, -0.16, null, { le: -0.08, ch: 0.5, th: 0.17 }, 1),
    section(N, -0.62, null, { le: -0.1, ch: 0.44, th: 0.15 }, 1),
  ], c));
  dp.push(soft(0.06, 0.03, 0.3, -0.2, 0.21, 0, 0x16181b, 0.01));
  dp.push(plate([[-0.06, 0], [-0.12, 0.17], [-0.58, 0.21], [-0.72, 0.17], [-0.74, 0]], -0.63, 0.02, c));
  const ty = -0.81;
  dp.push(foilLeg(-0.62, { le: -0.08, ch: 0.46, th: 0.12 }, ty, { le: -0.05, ch: 0.5, th: 0.1 }, c));
  dp.push(lathe([[0.0, 0.001], [-0.01, 0.04], [-0.05, 0.068], [-0.15, 0.085], [-0.4, 0.08], [-0.56, 0.072]], c, 18).translate(0, ty, 0));
  dp.push(profile([[-0.22, ty - 0.05], [-0.48, ty - 0.05], [-0.54, ty - 0.24], [-0.42, ty - 0.25]], 0.03, 0, c, 0.008));
  for (const sd of [1, -1]) for (let k = 0; k < 3; k++) dp.push(box(0.02, 0.05, 0.01, -0.14 - k * 0.036, -0.7, sd * 0.055, 0x08090a));
  pivot.add(mesh(merge(dp), MAT.paint));
  const pr = makeProp({ nb: 4, R: 0.22, hub: 0.068, hl: 0.18, pitch: 1.05, chord: 0.5, hand: o.hand ?? 1 });
  pr.prop.position.set(-0.64, ty, 0);
  pivot.add(pr.prop);
  return { group, pivot, steer, prop: pr.prop, blades: pr.blades, blur: pr.blur, nb: pr.nb, dir: pr.dir, kind: 'drive', size: s, arm: { x: -0.08 - 0.64, y: ty } };
}

// ------------------------------------------------------------------ pods
// A cruise ship's azimuth pod: a strut down from the hull to a pod with the
// motor inside it and a pulling prop on its front; the whole pod turns to
// steer. Origin: where the strut meets the hull.
//   o: { color, size, propColor, hand }
export function pod(o = {}) {
  const s = o.size ?? 1;
  const c = o.color ?? 0x2b2f33;
  const group = new THREE.Group();
  const steer = new THREE.Group();
  const pivot = new THREE.Group();
  group.add(steer);
  steer.add(pivot);
  group.scale.setScalar(s);
  group.add(mesh(cyl(0.4, 0.4, 0.06, 0, 0.02, 0, c, 24), MAT.paint)); // the slewing ring in the hull
  const py = -0.72;
  const p = [];
  p.push(foilLeg(0.05, { le: 0.32, ch: 0.72, th: 0.17 }, py + 0.1, { le: 0.28, ch: 0.66, th: 0.15 }, c));
  p.push(lathe([[0.42, 0.13], [0.3, 0.18], [0.0, 0.205], [-0.35, 0.19], [-0.55, 0.12], [-0.68, 0.03], [-0.7, 0.001]], c, 22).translate(0, py, 0));
  p.push(profile([[-0.12, py - 0.15], [-0.5, py - 0.12], [-0.6, py - 0.42], [-0.34, py - 0.42]], 0.05, 0, c, 0.015));
  pivot.add(mesh(merge(p), MAT.paint));
  const pr = makeProp({ nb: 5, R: 0.5, hub: 0.13, hl: 0.24, pitch: 1.0, chord: 0.5, color: o.propColor ?? 0xc8a25a, hand: o.hand ?? 1, nose: true });
  pr.prop.position.set(0.55, py, 0);
  pivot.add(pr.prop);
  return { group, pivot, steer, prop: pr.prop, blades: pr.blades, blur: pr.blur, nb: pr.nb, dir: pr.dir, kind: 'pod', size: s };
}

// ------------------------------------------------------------------ inboard shafts
// An inboard's running gear under the hull: the shaft coming out of the
// bottom, the strut that holds it, the prop and the rudder behind it.
// Origin: the middle of the prop; the shaft runs forward and up into the
// hull (len along, rise up), the rudder hangs from `hullY` above the prop.
//   o: { len, rise, R, hullY, color, size, hand }
export function shaftDrive(o = {}) {
  const s = o.size ?? 1;
  const group = new THREE.Group();
  const steer = new THREE.Group();
  const pivot = new THREE.Group();
  group.add(pivot);
  group.scale.setScalar(s);
  const len = o.len ?? 1.0, rise = o.rise ?? 0.18, R = o.R ?? 0.2, hy = o.hullY ?? 0.32;
  const bronze = o.color ?? 0xb8935a;
  const f = [];
  f.push(tube([0.1, 0, 0], [len, rise, 0], 0.028, 0xc9ccd0, 10));
  // a V strut just ahead of the prop
  for (const sd of [1, -1]) f.push(tube([0.2, 0.01, 0], [0.24, hy - 0.02 + rise * 0.2, sd * 0.12], 0.02, bronze, 8));
  f.push(cyl(0.045, 0.045, 0.12, 0.2, 0.01, 0, bronze, 12, 0, Math.PI / 2));
  group.add(mesh(merge(f), MAT.metal));
  steer.position.set(-R - 0.12, hy, 0);
  group.add(steer);
  steer.add(mesh(merge([cyl(0.022, 0.022, 0.14, 0, 0.0, 0, bronze, 8), profile([[0.06, -0.04], [-0.22, -0.04], [-0.24, -hy - R * 0.9], [0.04, -hy - R * 0.75]], 0.035, 0, bronze, 0.01)]), MAT.metal));
  const pr = makeProp({ nb: 4, R, hub: R * 0.26, hl: R * 0.7, pitch: 1.0, chord: 0.55, color: bronze, hand: o.hand ?? 1 });
  group.add(pr.prop);
  return { group, pivot, steer, prop: pr.prop, blades: pr.blades, blur: pr.blur, nb: pr.nb, dir: pr.dir, kind: 'shaft', size: s };
}

// ------------------------------------------------------------------ fittings
// An outboard bracket built into the hull: a box off the transom (x0) that
// the motors hang on, its bottom following the hull's (bottom(z): the height
// of its underside across the beam), in the hull colour with the bottom
// colour underneath, and a non-skid platform on top. Returns geometry parts.
export function motorBracket(x0, depth, yTop, halfW, bottom, c, below, pad) {
  const pts = [[-halfW, yTop]];
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const z = -halfW + (2 * halfW * i) / N;
    pts.push([z, Math.min(bottom(z), yTop - 0.2)]);
  }
  pts.push([halfW, yTop]);
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const r = 0.03;
  const g = new THREE.ExtrudeGeometry(s, { depth: depth + 0.1 - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 2, curveSegments: 4 });
  g.rotateY(Math.PI / 2);
  g.translate(x0 - depth + r, 0, 0);
  g.computeVertexNormals();
  // (the underside in the bottom colour, everything else in the hull's)
  const n = g.getAttribute('normal');
  const cs = new Float32Array(n.count * 3);
  const A = new THREE.Color(c), Bc = new THREE.Color(below);
  for (let i = 0; i < n.count; i++) {
    const k = n.getY(i) < -0.35 ? Bc : A;
    cs.set([k.r, k.g, k.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(cs, 3));
  return [g, soft(depth - 0.1, 0.02, halfW * 2 - 0.16, x0 - depth / 2 + 0.02, yTop + 0.005, 0, pad, 0.01)];
}

// Through-transom exhausts: a flange on the transom (x0), a tip sticking out
// aft and the dark bore. pts: [[y, z], ...]. Returns geometry parts (metal).
export function exhaustTips(x0, pts, r, c = 0xd5d8dc) {
  const parts = [];
  for (const [y, z] of pts) {
    parts.push(cyl(r * 1.3, r * 1.3, 0.025, x0 - 0.012, y, z, 0x2a2d31, 18, 0, Math.PI / 2));
    parts.push(cyl(r, r * 1.04, 0.13, x0 - 0.075, y, z, c, 18, 0, Math.PI / 2));
    parts.push(cyl(r * 0.84, r * 0.84, 0.006, x0 - 0.142, y, z, 0x050505, 16, 0, Math.PI / 2));
  }
  return parts;
}

// An engine hatch: a raised lid with a dark seam round it, slatted vents and
// two flush pulls, its top `h` above the deck at y. Returns geometry parts.
export function engineHatch(x, y, z, len, wid, c, o = {}) {
  const h = o.h ?? 0.08;
  const parts = [soft(len + 0.05, 0.04, wid + 0.05, x, y + 0.02, z, 0x0d0e10, 0.02), soft(len, h, wid, x, y + h / 2 + 0.02, z, c, Math.min(0.04, h * 0.45))];
  const top = y + h + 0.02;
  if (o.vents !== false) {
    for (const sd of [-1, 1]) {
      parts.push(soft(len * 0.4, 0.008, wid * 0.24, x - len * 0.12, top, z + sd * wid * 0.27, 0x0d0e10, 0.004));
      for (let k = 0; k < 6; k++) parts.push(soft(0.025, 0.014, wid * 0.22, x - len * 0.3 + k * len * 0.072, top + 0.004, z + sd * wid * 0.27, o.slat ?? 0x2a2d31, 0.005));
    }
  }
  for (const sd of [-1, 1]) parts.push(soft(0.14, 0.01, 0.045, x + len * 0.36, top + 0.002, z + sd * wid * 0.32, 0xc9ccd0, 0.005));
  return parts;
}

// ------------------------------------------------------------------ trim and tilt
// How far a drive tilts at the top of the boat's trim range. Over its first
// 70% the drive trims through the boat's own trim angles; the last 30% is
// the tilt zone, where the physics lifts the prop right up toward the
// surface (spec.propRise + spec.tiltRise): the drive swings up until the
// prop you see has risen that far too.
export function tiltRange(d, spec) {
  const tU = spec.trimUp || 0;
  if (!d.arm || tU <= 0) return 0;
  const k = d.size || 1;
  const a = -d.arm.x * k, dn = -d.arm.y * k;
  const want = (spec.propRise ?? 0.2) + (spec.tiltRise ?? 0.42);
  const rise = (t) => a * Math.sin(t) + dn * (1 - Math.cos(t));
  let lo = tU * 0.7, hi = (d.kind === 'outboard' ? 58 : 30) * DEG;
  if (rise(hi) <= want) return hi;
  if (rise(lo) >= want) return Math.max(tU, lo);
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (rise(m) < want) lo = m;
    else hi = m;
  }
  return Math.max(tU, (lo + hi) / 2);
}
// the angle a drive shows for the boat's trim angle
export function driveAngle(d, trim, tU) {
  if (trim <= 0 || !d.tiltMax || tU <= 0) return trim;
  const n = trim / tU;
  return n <= 0.7 ? trim : tU * 0.7 + ((Math.min(n, 1) - 0.7) / 0.3) * (d.tiltMax - tU * 0.7);
}
