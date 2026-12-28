// The IRONBARK RANGE's trees and the park's own things: the tall forest,
// the low gums and scrub of the sand country, the few tough trees among the
// rock; the camp (shelter, boards, the three track heads); the gates along
// each track and the signs before each obstacle.

import * as THREE from 'three';
import { makeRng, makeNoise2D, smoothstep, clamp } from './util.js';
import { CAMP, GRADES, RPARK } from './rangeland.js';

const sm = smoothstep;
const TAU = Math.PI * 2;
const NZ = makeNoise2D(909);

// ------------------------------------------------------------------ trees
// merge simple coloured pieces into one geometry
function merge(parts) {
  let nv = 0, ni = 0;
  for (const p of parts) {
    nv += p.geo.getAttribute('position').count;
    ni += p.geo.index ? p.geo.index.count : p.geo.getAttribute('position').count;
  }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
  const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
  let vo = 0, io = 0;
  const v = new THREE.Vector3(), c = new THREE.Color();
  for (const p of parts) {
    const g = p.geo, P = g.getAttribute('position'), Nn = g.getAttribute('normal');
    const nm = new THREE.Matrix3().getNormalMatrix(p.m);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const yy = v.y; // (before it is placed: for the light-to-dark of a clump)
      v.applyMatrix4(p.m);
      pos.set([v.x, v.y, v.z], (vo + i) * 3);
      v.fromBufferAttribute(Nn, i).applyMatrix3(nm).normalize();
      nor.set([v.x, v.y, v.z], (vo + i) * 3);
      c.setHex(p.color);
      const k = p.grad ? 0.72 + 0.4 * clamp(yy * 0.5 + 0.5, 0, 1) : 1;
      col.set([c.r * k, c.g * k, c.b * k], (vo + i) * 3);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.array[i] + vo;
    else for (let i = 0; i < P.count; i++) idx[io++] = vo + i;
    vo += P.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// a gum: a leaning trunk, a few limbs, clumps of leaves at their ends
function gumGeo(R, o) {
  const parts = [];
  const M = () => new THREE.Matrix4();
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const limb = (ax, ay, az, bx, by, bz, r0, r1, color, seg = 5) => {
    const d = new THREE.Vector3(bx - ax, by - ay, bz - az), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
    q.setFromUnitVectors(up, d.normalize());
    parts.push({ geo: g, m: M().compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, new THREE.Vector3(1, 1, 1)), color });
  };
  const clump = (x, y, z, sx, sy, sz, color) => {
    const g = new THREE.IcosahedronGeometry(1, o.leafDetail);
    const P = g.getAttribute('position');
    // (lumpy, but every corner moves with its neighbours: no gaps between faces)
    const sd = R() * 40;
    for (let i = 0; i < P.count; i++) {
      const px = P.getX(i), py = P.getY(i), pz = P.getZ(i);
      const k = 1 + 0.2 * NZ.noise(px * 1.6 + py * 0.8 + sd, pz * 1.6 - py * 0.9) + (py < -0.3 ? -0.18 : 0);
      P.setXYZ(i, px * k, py * k, pz * k);
    }
    g.computeVertexNormals();
    q.setFromAxisAngle(up, R() * TAU);
    parts.push({ geo: g, m: M().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)), color, grad: true });
  };
  const H = o.h;
  // the trunk: two lengths, a bend between
  const bx = (R() - 0.5) * o.lean, bz = (R() - 0.5) * o.lean;
  const tx = bx * 2.2 + (R() - 0.5) * o.lean, tz = bz * 2.2 + (R() - 0.5) * o.lean;
  limb(0, -0.6, 0, bx, H * 0.45, bz, o.r, o.r * 0.72, o.bark, o.seg);
  limb(bx, H * 0.45, bz, tx, H * 0.8, tz, o.r * 0.72, o.r * 0.4, o.bark2 || o.bark, o.seg);
  const n = o.limbs;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + R() * 1.2, y0 = H * (0.42 + 0.3 * R());
    const px = bx + (tx - bx) * ((y0 / H - 0.45) / 0.35), pz = bz + (tz - bz) * ((y0 / H - 0.45) / 0.35);
    const reach = o.spread * (0.6 + 0.6 * R());
    const ex = px + Math.cos(a) * reach, ez = pz + Math.sin(a) * reach, ey = y0 + H * (0.16 + 0.2 * R());
    if (o.seg > 4) limb(px, y0, pz, ex, ey, ez, o.r * 0.34, o.r * 0.14, o.bark2 || o.bark, 4);
    const s = o.leaf * (0.75 + 0.5 * R());
    clump(ex, ey + s * 0.25, ez, s * 1.25, s * 0.62, s * 1.25, o.leafC[i % o.leafC.length]);
  }
  // the crown
  const s = o.leaf * (0.9 + 0.3 * R());
  clump(tx, H * 0.86 + s * 0.3, tz, s * 1.3, s * 0.7, s * 1.3, o.leafC[0]);
  if (o.limbs > 2) clump(tx + (R() - 0.5) * 2, H * 0.74, tz + (R() - 0.5) * 2, s, s * 0.55, s, o.leafC[1 % o.leafC.length]);
  return merge(parts);
}

function bushGeo(R, color, color2) {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.IcosahedronGeometry(1, 0);
    const s = 0.5 + R() * 0.45;
    parts.push({ geo: g, m: new THREE.Matrix4().compose(new THREE.Vector3((R() - 0.5) * 0.9, s * 0.5, (R() - 0.5) * 0.9), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * TAU), new THREE.Vector3(s, s * 0.72, s)), color: i % 2 ? color2 : color, grad: true });
  }
  return merge(parts);
}

// what grows where: [kind index, x, z, scale, yaw, tint] per 64 m block,
// worked out when the block first comes into sight
const KINDS = [
  // tall forest gums: dark furrowed ironbarks and paler, smoother ones
  { h: 19, r: 0.36, lean: 1.6, limbs: 4, spread: 3.6, leaf: 3.1, bark: 0x2b2420, bark2: 0x3a302a, leafC: [0x3f5a2c, 0x4b6a35, 0x35502a] },
  { h: 24, r: 0.42, lean: 2.2, limbs: 5, spread: 4.2, leaf: 3.4, bark: 0x8a8272, bark2: 0xa39a88, leafC: [0x4a6436, 0x58743d, 0x3d572c] },
  { h: 13, r: 0.24, lean: 1.8, limbs: 3, spread: 2.6, leaf: 2.3, bark: 0x4a3d33, leafC: [0x466233, 0x52703a] },
  // the sand country's low, twisted gums
  { h: 7.5, r: 0.2, lean: 3.4, limbs: 4, spread: 3.2, leaf: 2.3, bark: 0x857d6e, bark2: 0x6f675a, leafC: [0x5b6f45, 0x6a7d4e, 0x4d6240] },
  // a tough small tree in the rock
  { h: 5.5, r: 0.16, lean: 2.4, limbs: 3, spread: 2, leaf: 1.6, bark: 0x6b6258, leafC: [0x596a44, 0x687850] },
];

export function buildForest(land, scene, lite) {
  const R0 = makeRng(4411);
  const group = new THREE.Group();
  scene.add(group);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true });
  const BL = 64;
  const RV = lite ? 190 : 430, RN = lite ? 0 : 120;
  const types = [];
  KINDS.forEach((k) => {
    // (each kind in a near shape and a cheaper far one)
    const near = gumGeo(R0, { ...k, seg: 6, leafDetail: 1 });
    const far = gumGeo(R0, { ...k, seg: 4, leafDetail: 0, limbs: Math.max(2, k.limbs - 2) });
    types.push({ near, far, bush: false });
  });
  types.push({ near: bushGeo(R0, 0x38502a, 0x2f4424), far: null, bush: true }); // forest undergrowth
  types.push({ near: bushGeo(R0, 0x56684a, 0x66775a), far: null, bush: true }); // heath
  types.push({ near: bushGeo(R0, 0x8a8552, 0x77744a), far: null, bush: true }); // dry grass clumps in the rock
  const capN = lite ? 500 : 2600, capF = lite ? 3500 : 9000, capB = lite ? 2500 : 9000;
  for (const t of types) {
    if (t.bush) {
      t.im = new THREE.InstancedMesh(t.near, mat, capB);
      t.im.receiveShadow = true;
    } else {
      // (no shadows from them: the sun's shadow only reaches a few metres round
      // the car, and a batch this big would be drawn into it whole. The ground
      // shader paints the canopy's shade instead.)
      t.im = new THREE.InstancedMesh(t.near, mat, capN);
      t.imF = new THREE.InstancedMesh(t.far, mat, capF);
      t.imF.frustumCulled = false;
      t.imF.count = 0;
      group.add(t.imF);
    }
    t.im.frustumCulled = false;
    t.im.count = 0;
    group.add(t.im);
  }
  const blocks = new Map();
  const bo = {}, tq = {};
  const blockAt = (bi, bj) => {
    const key = bi * 4096 + bj;
    let b = blocks.get(key);
    if (b) return b;
    b = [];
    const R = makeRng(((bi * 73856093) ^ (bj * 19349663)) >>> 0 || 1);
    const x0 = bi * BL, z0 = bj * BL;
    const G = 5.5, n = Math.round(BL / G);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = x0 + (i + R()) * G, z = z0 + (j + R()) * G;
        const roll = R(), roll2 = R(), sc = 0.75 + R() * 0.55, yaw = R() * TAU, tint = 0.82 + R() * 0.36;
        if (land.padK(x, z, 6) > 0) continue;
        const q = land.nearestTrack(x, z, 9, tq);
        const off = q ? q.d - (q.w + 1.2) : 99;
        if (off < 1.6) continue;
        const h = land.heightAt(x, z);
        if (h < 1.3) continue;
        land.biome(x, z, bo);
        const forest = Math.max(0, 1 - bo.sand - bo.rock);
        // trees: thick in the forest, scattered in the sand, few in the rock
        const pTree = 0.2 * forest + 0.055 * bo.sand + 0.012 * bo.rock;
        let kind = -1;
        if (roll < pTree && off > 2.6) {
          const pick = roll2 * (forest + bo.sand + bo.rock);
          if (pick < forest) kind = roll2 * 7 % 1 < 0.45 ? 0 : roll2 * 13 % 1 < 0.5 ? 1 : 2;
          else if (pick < forest + bo.sand) kind = 3;
          else kind = 4;
        } else if (roll < pTree + 0.2 * forest + 0.3 * bo.sand + 0.1 * bo.rock) {
          const pick = roll2 * (forest + bo.sand + bo.rock);
          kind = pick < forest ? 5 : pick < forest + bo.sand ? 6 : 7;
        }
        if (kind < 0) continue;
        // (nothing grows out of a boulder or on a cliff)
        if (land.rockAt(x, z) > h) continue;
        const e = 1.5;
        const slope = Math.hypot(land.heightAt(x + e, z) - h, land.heightAt(x, z + e) - h) / e;
        if (slope > (kind > 4 ? 0.8 : 0.6)) continue;
        b.push(kind, x, h, z, sc, yaw, tint);
      }
    }
    blocks.set(key, b);
    return b;
  };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  let lastI = 1e9, lastJ = 1e9;
  const state = {
    update(cx, cz, force) {
      const bi = Math.floor(cx / BL), bj = Math.floor(cz / BL);
      if (!force && bi === lastI && bj === lastJ) return;
      lastI = bi;
      lastJ = bj;
      for (const t of types) {
        t.n = 0;
        t.nf = 0;
      }
      const nb = Math.ceil(RV / BL);
      for (let a = -nb; a <= nb; a++) {
        for (let b = -nb; b <= nb; b++) {
          const i = bi + a, j = bj + b;
          const x = (i + 0.5) * BL, z = (j + 0.5) * BL;
          if (x < RPARK.x0 - 300 || x > RPARK.x1 + 300 || z < RPARK.z0 - 300 || z > RPARK.z1 + 60) continue;
          const d = Math.hypot(x - cx, z - cz);
          if (d > RV) continue;
          const near = d < RN + BL * 0.5;
          const list = blockAt(i, j);
          for (let k = 0; k < list.length; k += 7) {
            const t = types[list[k]];
            if (t.bush && d > (lite ? 90 : 200)) continue;
            q.setFromAxisAngle(up, list[k + 5]);
            const sc = list[k + 4];
            s.set(sc, sc * (t.bush ? 1 : 0.9 + 0.2 * ((list[k + 5] * 3.7) % 1)), sc);
            v.set(list[k + 1], list[k + 2], list[k + 3]);
            m.compose(v, q, s);
            c.setScalar(list[k + 6]);
            if (t.bush || near) {
              if (t.n >= t.im.instanceMatrix.count) continue;
              t.im.setMatrixAt(t.n, m);
              t.im.setColorAt(t.n++, c);
            } else {
              if (t.nf >= t.imF.instanceMatrix.count) continue;
              t.imF.setMatrixAt(t.nf, m);
              t.imF.setColorAt(t.nf++, c);
            }
          }
        }
      }
      for (const t of types) {
        t.im.count = t.n;
        t.im.instanceMatrix.needsUpdate = true;
        if (t.im.instanceColor) t.im.instanceColor.needsUpdate = true;
        if (t.imF) {
          t.imF.count = t.nf;
          t.imF.instanceMatrix.needsUpdate = true;
          if (t.imF.instanceColor) t.imF.instanceColor.needsUpdate = true;
        }
      }
    },
  };
  return state;
}

// ------------------------------------------------------------------ signs
function board(lines, w, h, bg, fg = '#f4f2ea') {
  const c = document.createElement('canvas');
  const k = 96; // px a metre
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = fg;
  g.lineWidth = 5;
  g.strokeRect(7, 7, c.width - 14, c.height - 14);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let y = c.height * (lines.length > 1 ? 0.36 : 0.5);
  lines.forEach((ln, i) => {
    if (!ln) return;
    let px = Math.round(c.height * (i === 0 ? (lines.length > 1 ? 0.34 : 0.5) : 0.19));
    g.font = `${i === 0 ? 800 : 600} ${px}px system-ui, sans-serif`;
    while (g.measureText(ln).width > c.width - 40 && px > 10) {
      px -= 2;
      g.font = `${i === 0 ? 800 : 600} ${px}px system-ui, sans-serif`;
    }
    g.fillStyle = fg;
    g.fillText(ln, c.width / 2, y);
    y += c.height * (i === 0 ? 0.3 : 0.2);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, side: THREE.DoubleSide }));
  return m;
}

const POST = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 });
const STEEL = new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.5, metalness: 0.6 });

function post(x, y, z, h, r = 0.07, mat = POST) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 6), mat);
  m.position.set(x, y + h / 2 - 0.3, z);
  m.castShadow = true;
  return m;
}

const groundY = (land, x, z) => Math.max(land.heightAt(x, z), land.rockAt(x, z));

// a sign on two posts beside a track, facing the traffic
function trackSign(scene, land, T, s, lines, bg, w = 2.2, h = 0.9, side = 1) {
  const p = land.trackPoint(T, Math.max(2, s));
  const Z = T.zi[land.indexAt(T, s)] >= 0 ? land.zones[T.zi[land.indexAt(T, s)]] : null;
  const off = ((Z && Z.p.wide) || T.w) + 2.2;
  const x = p.x + p.rx * off * side, z = p.z + p.rz * off * side;
  const y = groundY(land, x, z);
  const g = new THREE.Group();
  const b = board(lines, w, h, bg);
  b.position.y = 1.5;
  g.add(b);
  for (const sx of [-1, 1]) {
    const pm = post(sx * (w / 2 - 0.12), 0, -0.05, 2.2);
    g.add(pm);
  }
  g.position.set(x, y, z);
  // (its face towards a car coming along the track)
  g.rotation.y = Math.atan2(-p.dx, -p.dz);
  scene.add(g);
  return g;
}

// ------------------------------------------------------------------ the camp
export function buildCamp(land, scene) {
  const y = CAMP.y;
  // the shelter: four posts and a tin roof
  const sh = new THREE.Group();
  for (const [px, pz] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) sh.add(post(px, 0, pz, 3));
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.12, 5.2), new THREE.MeshStandardMaterial({ color: 0x6f7c80, roughness: 0.5, metalness: 0.5 }));
  roof.position.y = 2.75;
  roof.rotation.z = 0.08;
  roof.castShadow = true;
  sh.add(roof);
  const table = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.9), POST);
  table.position.y = 0.75;
  sh.add(table);
  for (const dz of [-0.75, 0.75]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 0.3), POST);
    bench.position.set(0, 0.45, dz);
    sh.add(bench);
  }
  sh.position.set(CAMP.x + 30, y, CAMP.z + 12);
  scene.add(sh);
  // the park's board, facing the pad
  const g = new THREE.Group();
  const b = board(['IRONBARK RANGE', '4WD PARK · THREE TRACKS · FINISH ONE FOR A PAYOUT'], 5.2, 1.5, '#1f3a2a');
  b.position.y = 2.1;
  g.add(b, post(-2.3, 0, -0.05, 3), post(2.3, 0, -0.05, 3));
  g.position.set(CAMP.x, y, CAMP.z - CAMP.d / 2 + 1.5);
  scene.add(g);
  // a fire ring
  const stones = new THREE.Group();
  const sg = new THREE.IcosahedronGeometry(0.22, 0), smat = new THREE.MeshStandardMaterial({ color: 0x5a5650, roughness: 0.95, flatShading: true });
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Mesh(sg, smat);
    s.position.set(Math.cos((i / 9) * TAU) * 0.8, 0.1, Math.sin((i / 9) * TAU) * 0.8);
    s.rotation.set(i, i * 2, 0);
    stones.add(s);
  }
  stones.position.set(CAMP.x + 22, y, CAMP.z + 6);
  scene.add(stones);
}

// ------------------------------------------------------------------ gates
// Each course: a start arch, a pair of flagged posts at every gate, a
// finish arch; a sign before each named obstacle; and one bright marker
// that the course moves to the gate you are heading for.
export function buildGates(land, scene) {
  const out = { courses: {}, marker: null };
  // every post of every gate is one batch, and each course's flags another
  const posts = [];
  const postAt = (x, y, z, h, r, steel) => posts.push([x, y, z, h, r, steel]);
  for (const C of land.courses) {
    const G = GRADES[C.grade];
    const bg = C.grade === 'black' ? '#16181c' : G.col;
    const T = C.track;
    const flags = [];
    C.gates.forEach((gt) => {
      const arch = gt.kind !== 'gate';
      const hgt = arch ? 4.2 : 1.9;
      const ys = [];
      for (const side of [-1, 1]) {
        const x = gt.x + gt.rx * gt.hw * side, z = gt.z + gt.rz * gt.hw * side;
        const y = groundY(land, x, z);
        ys.push(y);
        postAt(x, y, z, hgt + 0.3, arch ? 0.1 : 0.06, arch);
        if (!arch) flags.push([x - gt.dx * 0.34, y + hgt - 0.3, z - gt.dz * 0.34, Math.atan2(-gt.rx, -gt.rz) + Math.PI / 2]);
      }
      if (arch) {
        const w = gt.hw * 2;
        const top = Math.max(ys[0], ys[1]) + hgt - 0.5;
        const b = board(gt.kind === 'start' ? ['START', C.name.toUpperCase()] : ['FINISH', C.name.toUpperCase()], w, 1.0, gt.kind === 'start' ? bg : '#111111');
        b.position.set(gt.x, top, gt.z);
        b.rotation.y = Math.atan2(-gt.dx, -gt.dz);
        scene.add(b);
      }
    });
    const fm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.62, 0.4), new THREE.MeshStandardMaterial({ color: G.hex, roughness: 0.8, side: THREE.DoubleSide }), flags.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    flags.forEach(([x, y, z, yaw], i) => fm.setMatrixAt(i, m.compose(v.set(x, y, z), q.setFromAxisAngle(up, yaw), one)));
    fm.computeBoundingSphere();
    scene.add(fm);
    // the track head's board, and a sign before each named obstacle
    const len = (C.L / 1000).toFixed(1) + ' km';
    trackSign(scene, land, T, 5, [C.name.toUpperCase(), G.name + ' · ' + len + ' · $' + C.pay.toLocaleString('en-US')], bg, 3.2, 1.25, -1);
    for (const mk of T.marks) if (mk.name) trackSign(scene, land, T, mk.s, [mk.name, mk.sub || ''], bg, 2.6, 0.95, 1);
    out.courses[C.id] = C;
  }
  {
    const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), posts.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color();
    posts.forEach(([x, y, z, h, r, steel], i) => {
      pm.setMatrixAt(i, m.compose(v.set(x, y + h / 2 - 0.3, z), q, s.set(r, h, r)));
      pm.setColorAt(i, c.setHex(steel ? 0x8a8d90 : 0x4a3a2a));
    });
    pm.frustumCulled = false; // (they are all over the park, and cheap)
    scene.add(pm);
  }
  // the marker: two pillars of light and a bar between them
  const mk = new THREE.Group();
  const lm = new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
  const pil = new THREE.CylinderGeometry(0.16, 0.16, 9, 8, 1, true);
  const pl = new THREE.Mesh(pil, lm), pr = new THREE.Mesh(pil, lm);
  mk.add(pl, pr);
  mk.visible = false;
  scene.add(mk);
  out.marker = mk;
  out.show = (gt) => {
    if (!gt) {
      mk.visible = false;
      return;
    }
    mk.visible = true;
    pl.position.set(gt.x - gt.rx * gt.hw, gt.y + 4.2, gt.z - gt.rz * gt.hw);
    pr.position.set(gt.x + gt.rx * gt.hw, gt.y + 4.2, gt.z + gt.rz * gt.hw);
  };
  return out;
}
