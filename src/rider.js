// Procedural rider, dressed for a day on the water: backwards cap and shades,
// black and red life jacket over a tee, boardshorts, bare arms and legs,
// water shoes. Posed every frame with two-bone IK so the hands stay on the
// grips and the feet in the wells while the body shifts weight for turns,
// wheelies, flips and landings.

import * as THREE from 'three';
import { MAKER } from './brand.js';
import { clamp, lerp, damp, smoothstep } from './util.js';
import { SKINS, HAIR_COLORS, cleanChar } from './look.js';

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();

export const DIM = {
  thigh: 0.45,
  shin: 0.45,
  upper: 0.31,
  fore: 0.29,
  torso: 0.5,
  shoulder: 0.188,
  hip: 0.11,
  neck: 0.1,
};

// ellipse-section body loft along +Y, with UVs (u around from the front, v up)
function bodyLoft(sections, colorFn) {
  const seg = 28;
  const pos = [];
  const col = [];
  const uv = [];
  const idx = [];
  const c = new THREE.Color();
  for (let i = 0; i < sections.length; i++) {
    const [y, rx, rz, ox = 0] = sections[i];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      // slightly squared ellipse
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = ox + Math.sign(ca) * Math.pow(Math.abs(ca), 0.8) * rx;
      const pz = Math.sign(sa) * Math.pow(Math.abs(sa), 0.8) * rz;
      pos.push(px, y, pz);
      uv.push(k / seg, i / (sections.length - 1));
      if (colorFn) {
        colorFn(i / (sections.length - 1), a, c, y);
        col.push(c.r, c.g, c.b);
      }
    }
  }
  for (let i = 0; i < sections.length - 1; i++) {
    for (let k = 0; k < seg; k++) {
      const v0 = i * (seg + 1) + k;
      const v1 = v0 + 1;
      const v2 = v0 + seg + 1;
      const v3 = v2 + 1;
      idx.push(v0, v2, v1, v1, v2, v3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colorFn) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const hex = (c) => '#' + new THREE.Color(c).getHexString();

function makeCanvasTex(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// The kit with no outfit on: a black and red vest, a dark tee, dark shorts
// with a panel and cap in the ski's trim colour.
const RED = '#d3212b';
const STOCK = { pattern: 'plain', vest: '#15171b', panel: RED, text: '#ffffff', chest: RED, tee: 0x2b2e34, shorts: '#20242b', stripe: '#f2f2ee', accent: 0xd3212b, gloves: null, shoe: 0x1d2026 };

// a little deterministic noise for the camo
function rnd(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Life vest: u = 0 (and 1) is the front centre, v runs up the body.
// The kit picks the colours and the print (pattern).
function vestTexture(k) {
  return makeCanvasTex(512, 256, (g, w, h) => {
    const Y = (v) => h * (1 - v);
    g.fillStyle = k.vest;
    g.fillRect(0, 0, w, h);
    // the print, under the panels and straps
    g.fillStyle = k.panel;
    if (k.pattern === 'split') {
      // a big diagonal: the lower half of the front and back in the panel colour
      for (const x0 of [0, 0.5]) {
        g.beginPath();
        g.moveTo(w * (x0 - 0.02), Y(0.06));
        g.lineTo(w * (x0 + 0.52), Y(0.06));
        g.lineTo(w * (x0 + 0.52), Y(0.28));
        g.lineTo(w * (x0 - 0.02), Y(0.62));
        g.fill();
      }
    } else if (k.pattern === 'chevron') {
      // bold chevrons pointing up the front and back
      for (const cx of [0, 0.5, 1]) {
        for (const v0 of [0.18, 0.4]) {
          g.beginPath();
          g.moveTo(w * (cx - 0.2), Y(v0));
          g.lineTo(w * cx, Y(v0 + 0.16));
          g.lineTo(w * (cx + 0.2), Y(v0));
          g.lineTo(w * (cx + 0.2), Y(v0 - 0.09));
          g.lineTo(w * cx, Y(v0 + 0.07));
          g.lineTo(w * (cx - 0.2), Y(v0 - 0.09));
          g.fill();
        }
      }
    } else if (k.pattern === 'wave') {
      // rolling swell lines round the body
      g.lineWidth = h * 0.05;
      g.strokeStyle = k.panel;
      for (const v0 of [0.2, 0.36, 0.52]) {
        g.beginPath();
        for (let x = 0; x <= w; x += 4) {
          const v = v0 + 0.04 * Math.sin((x / w) * Math.PI * 8);
          if (x === 0) g.moveTo(x, Y(v));
          else g.lineTo(x, Y(v));
        }
        g.stroke();
      }
    } else if (k.pattern === 'race') {
      // twin racing stripes down the front and the back
      for (const cx of [0.04, 0.5, 0.96]) {
        g.fillRect(w * (cx - 0.075), 0, w * 0.04, h);
        g.fillRect(w * (cx + 0.035), 0, w * 0.04, h);
      }
    } else if (k.pattern === 'reflect') {
      // reflective tape: two bands round the body and down the sides
      g.fillRect(0, Y(0.3), w, h * 0.05);
      g.fillRect(0, Y(0.5), w, h * 0.05);
    } else if (k.pattern === 'camo') {
      const r = rnd(7);
      const cols = k.camo || [k.panel];
      for (let i = 0; i < 90; i++) {
        g.fillStyle = cols[i % cols.length];
        const x = r() * w, y = r() * h, rr = 10 + r() * 26;
        g.beginPath();
        for (let a = 0; a < 7; a++) {
          const t = (a / 7) * Math.PI * 2;
          const d = rr * (0.6 + r() * 0.6);
          g.lineTo(x + Math.cos(t) * d * 1.4, y + Math.sin(t) * d * 0.8);
        }
        g.fill();
      }
    }
    // subtle foam-panel shading so it is not flat
    for (const x of [0.06, 0.25, 0.5, 0.75, 0.94]) {
      const gr = g.createLinearGradient(w * (x - 0.07), 0, w * (x + 0.07), 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0.05)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(w * (x - 0.07), 0, w * 0.14, h);
    }
    // side panels and the band across the chest and back
    g.fillStyle = k.panel;
    if (k.pattern === 'plain' || k.pattern === 'race' || k.pattern === 'reflect') {
      g.fillRect(w * 0.2, Y(0.84), w * 0.1, h * 0.75);
      g.fillRect(w * 0.7, Y(0.84), w * 0.1, h * 0.75);
    }
    if (k.pattern !== 'race' && k.pattern !== 'camo') g.fillRect(0, Y(0.72), w, h * 0.06);
    // dark binding top and bottom
    g.fillStyle = '#0b0c0e';
    g.fillRect(0, 0, w, Y(0.9));
    g.fillRect(0, Y(0.06), w, h);
    // panel seams
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 3;
    for (const x of [0.12, 0.38, 0.62, 0.88]) {
      g.beginPath();
      g.moveTo(w * x, Y(0.06));
      g.lineTo(w * x, Y(0.9));
      g.stroke();
    }
    // front zip
    g.fillStyle = '#08090a';
    g.fillRect(0, 0, w * 0.012, h);
    g.fillRect(w * 0.988, 0, w * 0.012, h);
    // three straps with buckles across the front
    for (const v of [0.2, 0.4, 0.58]) {
      g.fillStyle = '#0e1013';
      g.fillRect(0, Y(v + 0.035), w * 0.17, h * 0.07);
      g.fillRect(w * 0.83, Y(v + 0.035), w * 0.17, h * 0.07);
      g.fillStyle = '#c9ced4';
      g.fillRect(w * 0.035, Y(v + 0.05), w * 0.05, h * 0.1);
      g.fillStyle = '#5c6168';
      g.fillRect(w * 0.045, Y(v + 0.025), w * 0.03, h * 0.05);
    }
    // brand on the back and a small one on the chest
    g.save();
    g.fillStyle = k.text;
    g.font = 'italic 900 33px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(MAKER, w * 0.5, Y(0.45));
    g.fillStyle = k.chest || k.text;
    g.font = 'italic 800 20px "Arial Black", Arial, sans-serif';
    g.fillText(MAKER, w * 0.9, Y(0.82));
    g.restore();
  });
}

// Boardshorts: a base colour with a bold panel and a stripe down each side.
function shortsTexture(k) {
  return makeCanvasTex(256, 128, (g, w, h) => {
    g.fillStyle = k.shorts;
    g.fillRect(0, 0, w, h);
    g.fillStyle = k.shortsPanel;
    for (const x0 of [0.25, 0.75]) {
      g.beginPath();
      g.moveTo(w * (x0 - 0.13), 0);
      g.lineTo(w * (x0 + 0.02), 0);
      g.lineTo(w * (x0 - 0.06), h);
      g.lineTo(w * (x0 - 0.2), h);
      g.fill();
    }
    g.fillStyle = k.stripe;
    for (const x0 of [0.5, 0.0, 1.0]) g.fillRect(w * x0 - 3, 0, 6, h);
    g.fillStyle = '#121418';
    g.fillRect(0, 0, w, h * 0.09);
  });
}

// several geometries (each with a matrix) as one
function mergeGeos(list) {
  let nv = 0, ni = 0;
  const parts = list.map(([g0, m]) => {
    const g = g0.index ? g0 : g0.toNonIndexed();
    const c = g.clone();
    if (m) c.applyMatrix4(m);
    nv += c.attributes.position.count;
    ni += c.index ? c.index.count : c.attributes.position.count;
    return c;
  });
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const c of parts) {
    const n = c.attributes.position.count;
    pos.set(c.attributes.position.array, ov * 3);
    nor.set(c.attributes.normal.array, ov * 3);
    if (c.attributes.uv) uv.set(c.attributes.uv.array, ov * 2);
    if (c.index) for (let i = 0; i < c.index.count; i++) idx[oi++] = c.index.array[i] + ov;
    else for (let i = 0; i < n; i++) idx[oi++] = ov + i;
    ov += n;
    c.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// A limb that bends: one smooth tube from the root through the joint to the
// end (shoulder, elbow, wrist or hip, knee, ankle), rebuilt every frame, so
// there are no ball joints at the elbows and knees. prof: [t, radius] along
// the whole limb (t 0 root .. 1 end); t0..t1: the part this tube covers (a
// sleeve, a shorts leg, a wrist band).
const _ta = new THREE.Vector3(), _tc = new THREE.Vector3(), _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3();
const _tp = new THREE.Vector3(), _tt = new THREE.Vector3(), _tn = new THREE.Vector3(), _tb = new THREE.Vector3(), _ts = new THREE.Vector3();
class Tube {
  constructor(prof, rings, radial, mat, t0 = 0, t1 = 1) {
    this.rings = rings;
    this.radial = radial;
    this.t0 = t0;
    this.t1 = t1;
    this.clip = 0; // (first person: nothing above this t)
    const rad = new Float32Array(rings + 1);
    for (let i = 0; i <= rings; i++) {
      const t = t0 + ((t1 - t0) * i) / rings;
      let j = 0;
      while (j < prof.length - 2 && t > prof[j + 1][0]) j++;
      const [ta, ra] = prof[j], [tb, rb] = prof[j + 1];
      const k = clamp((t - ta) / Math.max(tb - ta, 1e-6), 0, 1);
      rad[i] = ra + (rb - ra) * (k * k * (3 - 2 * k));
    }
    this.rad = rad;
    const n = (rings + 1) * (radial + 1);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(n * 2);
    const idx = [];
    for (let i = 0; i <= rings; i++) {
      for (let k = 0; k <= radial; k++) {
        uv[(i * (radial + 1) + k) * 2] = k / radial;
        uv[(i * (radial + 1) + k) * 2 + 1] = i / rings;
        if (i < rings && k < radial) {
          const a = i * (radial + 1) + k, b = a + radial + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.side = new THREE.Vector3(0, 0, 1);
    this.cs = new Float32Array(radial + 1);
    this.sn = new Float32Array(radial + 1);
    for (let k = 0; k <= radial; k++) {
      this.cs[k] = Math.cos((k / radial) * Math.PI * 2);
      this.sn[k] = Math.sin((k / radial) * Math.PI * 2);
    }
  }

  // a: root, b: joint, c: end
  set(a, b, c) {
    const L1 = _d1.subVectors(b, a).length();
    const L2 = _d2.subVectors(c, b).length();
    _d1.multiplyScalar(1 / Math.max(L1, 1e-5));
    _d2.multiplyScalar(1 / Math.max(L2, 1e-5));
    // a steady twist: the cross-sections line up with the plane of the bend
    _ts.crossVectors(_d1, _d2);
    if (_ts.lengthSq() > 1e-6) {
      this.side.copy(_ts.normalize());
    }
    const bl = Math.min(0.075, L1 * 0.4, L2 * 0.4);
    _ta.copy(b).addScaledVector(_d1, -bl);
    _tc.copy(b).addScaledVector(_d2, bl);
    const L = L1 + L2, P = this.pos.array, N = this.nor.array, R = this.radial;
    let o = 0;
    for (let i = 0; i <= this.rings; i++) {
      let t = this.t0 + ((this.t1 - this.t0) * i) / this.rings;
      const r = this.rad[i];
      if (t < this.clip) t = this.clip;
      const s = t * L;
      if (s <= L1 - bl) {
        _tp.copy(a).addScaledVector(_d1, s);
        _tt.copy(_d1);
      } else if (s >= L1 + bl) {
        _tp.copy(b).addScaledVector(_d2, s - L1);
        _tt.copy(_d2);
      } else {
        // round the corner at the joint (a quadratic curve)
        const u = (s - (L1 - bl)) / (2 * bl), v = 1 - u;
        _tp.copy(_ta).multiplyScalar(v * v).addScaledVector(b, 2 * u * v).addScaledVector(_tc, u * u);
        _tt.copy(_d1).multiplyScalar(v).addScaledVector(_d2, u).normalize();
      }
      _tn.copy(this.side).addScaledVector(_tt, -this.side.dot(_tt));
      if (_tn.lengthSq() < 1e-8) _tn.set(0, 1, 0);
      _tn.normalize();
      _tb.crossVectors(_tt, _tn);
      const rr = t <= this.clip && this.clip > 0 ? 0 : r;
      for (let k = 0; k <= R; k++) {
        const nx = this.cs[k] * _tn.x + this.sn[k] * _tb.x;
        const ny = this.cs[k] * _tn.y + this.sn[k] * _tb.y;
        const nz = this.cs[k] * _tn.z + this.sn[k] * _tb.z;
        P[o] = _tp.x + nx * rr;
        P[o + 1] = _tp.y + ny * rr;
        P[o + 2] = _tp.z + nz * rr;
        N[o] = nx;
        N[o + 1] = ny;
        N[o + 2] = nz;
        o += 3;
      }
    }
    this.pos.needsUpdate = true;
    this.nor.needsUpdate = true;
  }
}

// A relaxed hand (walking about): palm, four fingers loosely curled, the
// thumb. Local: +X from the wrist toward the fingertips, +Y the back of the
// hand, the thumb toward +Z (ts = 1) or -Z (ts = -1).
function relaxedHandGeo(ts) {
  const parts = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const S = (x, y, z, sx, sy, sz, rz = 0, rx = 0) => {
    const g = new THREE.SphereGeometry(1, 12, 8);
    q.setFromEuler(new THREE.Euler(rx, 0, rz));
    parts.push([g, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.clone(), new THREE.Vector3(sx, sy, sz))]);
  };
  const C = (ax, ay, az, bx, by, bz, r) => {
    const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
    const len = a.distanceTo(b);
    const g = new THREE.CapsuleGeometry(r, Math.max(len - 2 * r, 0.001), 3, 8);
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    parts.push([g, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q.clone(), new THREE.Vector3(1, 1, 1))]);
  };
  // palm and the heel of the hand
  S(0.045, 0, 0, 0.05, 0.018, 0.041);
  S(0.012, -0.004, 0.012 * ts, 0.028, 0.02, 0.03);
  // fingers: index (by the thumb) to little, two bends each
  const F = [[0.028, 0.072], [0.009, 0.08], [-0.01, 0.075], [-0.028, 0.06]];
  for (const [z0, len] of F) {
    const z = z0 * ts;
    const a = new THREE.Vector3(0.088, 0.002, z);
    const l1 = len * 0.48, l2 = len * 0.52;
    const b1 = a.clone().add(new THREE.Vector3(Math.cos(0.42) * l1, -Math.sin(0.42) * l1, 0));
    const c1 = b1.clone().add(new THREE.Vector3(Math.cos(1.05) * l2, -Math.sin(1.05) * l2, -z0 * ts * 0.12));
    C(a.x, a.y, a.z, b1.x, b1.y, b1.z, 0.0095);
    C(b1.x, b1.y, b1.z, c1.x, c1.y, c1.z, 0.0085);
  }
  // the thumb, out along the side of the index finger
  C(0.02, -0.006, 0.03 * ts, 0.055, -0.018, 0.05 * ts, 0.011);
  C(0.055, -0.018, 0.05 * ts, 0.083, -0.03, 0.05 * ts, 0.0095);
  return mergeGeos(parts);
}

export class Rider {
  constructor(colorway) {
    this.group = new THREE.Group();
    this.mats = [];
    this.texs = [];
    const M = (o) => {
      const m = new THREE.MeshPhysicalMaterial({ roughness: 0.7, ...o });
      this.mats.push(m);
      return m;
    };
    const tex = (t) => (this.texs.push(t), t);
    const trim = colorway.trim;
    // the outfit (a whole kit), or the stock one in the ski's trim colour
    const kit = { ...STOCK, shortsPanel: hex(trim), cap: trim, ...(colorway.kit || {}) };
    // your look: skin, hair, hat, shades, beard
    const ch = cleanChar(colorway.char);
    this.char = ch;
    const skinC = new THREE.Color(SKINS[ch.skin]);
    const mSkin = M({ color: skinC, roughness: 0.52, sheen: 0.35, sheenColor: skinC.clone().lerp(new THREE.Color(0xffd9c0), 0.45), sheenRoughness: 0.5 });
    const mSuit = M({ color: kit.tee, roughness: 0.85 }); // the tee under the vest
    const mShorts = M({ map: tex(shortsTexture(kit)), roughness: 0.85, side: THREE.DoubleSide });
    const vt = tex(vestTexture(kit));
    vt.repeat.x = -1; // the loft runs round the body the other way: unmirror the print
    const mVest = M({ map: vt, roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.5 });
    const mShoe = M({ color: kit.shoe, roughness: 0.75 });
    const mSole = M({ color: 0x08090a, roughness: 0.95 });
    const mRed = M({ color: kit.accent, roughness: 0.5 }); // wrist band and shoe strap
    // riding gloves, or bare hands
    const mGlove = kit.gloves != null ? M({ color: kit.gloves, roughness: 0.8, sheen: 0.4, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.7 }) : mSkin;
    // (for the first-person hands)
    this.colors = { skin: SKINS[ch.skin], tee: kit.tee, accent: kit.accent, gloves: kit.gloves ?? null };
    const mBlack = M({ color: 0x0b0c0e, roughness: 0.6 });
    const hairC = new THREE.Color(HAIR_COLORS[ch.hairC]);
    const mHair = M({ color: hairC, roughness: 0.9, sheen: 0.6, sheenColor: hairC.clone().lerp(new THREE.Color(0xffffff), 0.25), sheenRoughness: 0.45 });
    const mCap = M({ color: kit.cap, roughness: 0.75 });
    const mCapUnder = M({ color: 0x15171a, roughness: 0.8, side: THREE.DoubleSide });
    const mLens = M({ color: 0x0a0c10, metalness: 0.9, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide });
    const mEye = M({ color: 0x1a1210, roughness: 0.3 });
    // (what a motocross kit goes over: see setMoto)
    this._kitM = { suit: mSuit, vest: mVest, shorts: mShorts, M };

    const mk = (geo, mat, parent = this.group) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // --- torso (hip -> chest along +Y, front = +X) -------------------------
    this.torso = new THREE.Group();
    this.group.add(this.torso);
    const T = DIM.torso;
    mk(
      bodyLoft([
        [-0.1, 0.085, 0.13],
        [-0.03, 0.105, 0.165],
        [0.08, 0.098, 0.15],
        [0.2, 0.1, 0.15],
        [0.34, 0.115, 0.178],
        [T - 0.05, 0.112, 0.195],
        [T + 0.02, 0.088, 0.165],
        [T + 0.06, 0.05, 0.07],
      ]),
      mSuit,
      this.torso
    );
    mk(
      bodyLoft([
        [0.1, 0.118, 0.168],
        [0.15, 0.134, 0.18],
        [0.3, 0.152, 0.202],
        [T - 0.07, 0.15, 0.214],
        [T - 0.015, 0.128, 0.192],
        [T + 0.025, 0.092, 0.138],
      ]),
      mVest,
      this.torso
    );
    // vest collar
    const collar = mk(new THREE.TorusGeometry(0.075, 0.015, 8, 24), mBlack, this.torso);
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(1.15, 1.35, 0.8);
    collar.position.set(0, T + 0.035, 0);
    this._collar = collar;
    // board shorts over the hips
    mk(
      bodyLoft([
        [-0.13, 0.093, 0.145],
        [-0.05, 0.118, 0.178],
        [0.05, 0.11, 0.17],
        [0.1, 0.108, 0.166],
      ]),
      mShorts,
      this.torso
    );

    // --- head: face, hair, a hat, shades ---------------------------------------
    // (head space: +X forward, +Y up)
    this.head = new THREE.Group();
    this.group.add(this.head);
    const neck = mk(new THREE.CylinderGeometry(0.046, 0.054, 0.12, 16), mSkin, this.head);
    neck.position.y = -0.055;
    this._neck = neck;
    // skull, cheeks and jaw as one shape: an egg that narrows to the chin
    const eggify = (g, grow = 1) => {
      const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        let x = pa.getX(i) * 1.02, y = pa.getY(i) * 1.12, z = pa.getZ(i) * 0.9;
        const k = clamp(-(y + 0.005) / 0.115, 0, 1);
        z *= 1 - 0.3 * k * k;
        x *= x < 0 ? 1 - 0.42 * k : 1 - 0.07 * k;
        y -= 0.014 * k;
        if (x > 0.075) x = 0.075 + (x - 0.075) * 0.55;
        pa.setXYZ(i, x * grow, y * grow, z * grow);
      }
      g.computeVertexNormals();
      return g;
    };
    const skullG = eggify(new THREE.SphereGeometry(0.105, 48, 36));
    let mSkull = mSkin;
    if (ch.beard !== 'none') {
      // a beard grows out of the face itself: the jaw, chin and upper lip
      // shaded toward the hair colour (stubble: a shadow; full: thick and
      // raised a little), with soft edges, sideburns up to the ears and the
      // lips left clear
      const full = ch.beard === 'full';
      const pa = skullG.attributes.position;
      const col = new Float32Array(pa.count * 3);
      const sk = skinC, hc = new THREE.Color(hairC).lerp(skinC, full ? 0.12 : 0);
      const amt = full ? 1 : 0.36;
      const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
        const az = Math.abs(z);
        // the top edge: high at the ears, down across the cheeks, up over the lip
        const front = sstep(0.0, 0.07, x);
        let top = -0.008 - 0.042 * front;
        top += 0.012 * front * (1 - sstep(0.012, 0.03, az)); // moustache
        let m = sstep(top + 0.009, top - 0.007, y) * sstep(-0.02, 0.008, x);
        // the lips stay clear
        const lip = ((y + 0.062) / 0.0065) ** 2 + (z / 0.022) ** 2;
        m *= sstep(0.8, 1.3, lip);
        if (full && m > 0) {
          const g = 1 + 0.06 * m;
          pa.setXYZ(i, x * g, y * (1 + 0.035 * m), z * g);
        }
        const k = m * amt;
        col[i * 3] = sk.r + (hc.r - sk.r) * k;
        col[i * 3 + 1] = sk.g + (hc.g - sk.g) * k;
        col[i * 3 + 2] = sk.b + (hc.b - sk.b) * k;
      }
      skullG.setAttribute('color', new THREE.BufferAttribute(col, 3));
      skullG.computeVertexNormals();
      mSkull = mSkin.clone();
      mSkull.vertexColors = true;
      mSkull.color = new THREE.Color(0xffffff);
      if (full) { mSkull.sheen = 0.15; mSkull.roughness = 0.8; }
    }
    const skull = mk(skullG, mSkull, this.head);
    skull.position.set(0, 0.07, 0);
    // nose, ears, a smile
    const nose = mk(new THREE.SphereGeometry(0.0125, 14, 10), mSkin, this.head);
    nose.scale.set(1.05, 1.45, 0.82);
    nose.position.set(0.0885, 0.052, 0);
    nose.rotation.z = -0.3;
    for (const sd of [-1, 1]) {
      const ear = mk(new THREE.SphereGeometry(0.025, 12, 8), mSkin, this.head);
      ear.scale.set(0.62, 1, 0.42);
      ear.position.set(-0.004, 0.058, sd * 0.093);
    }
    const mouth = mk(new THREE.TorusGeometry(0.022, 0.004, 6, 14, Math.PI * 0.75), mEye, this.head);
    mouth.rotation.set(0, Math.PI / 2, Math.PI + Math.PI * 0.125);
    mouth.position.set(0.081, 0.008, 0);
    if (!ch.shades) {
      // eyes and brows (behind the shades they'd never be seen)
      const mWhite = M({ color: 0xf4f1ec, roughness: 0.25 });
      const mIris = M({ color: 0x2b1d14, roughness: 0.2, clearcoat: 1 });
      for (const sd of [-1, 1]) {
        const ey = mk(new THREE.SphereGeometry(0.0125, 12, 10), mWhite, this.head);
        ey.position.set(0.079, 0.079, sd * 0.032);
        const ir = mk(new THREE.SphereGeometry(0.0068, 10, 8), mIris, this.head);
        ir.position.set(0.0898, 0.079, sd * 0.032);
        const lid = mk(new THREE.SphereGeometry(0.0138, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), mSkin, this.head);
        lid.position.copy(ey.position);
        lid.rotation.z = -0.35;
        const brow = mk(new THREE.BoxGeometry(0.012, 0.0065, 0.032), mHair, this.head);
        brow.position.set(0.088, 0.099, sd * 0.033);
        brow.rotation.x = sd * 0.12;
      }
    }
    // hair (under the hat, or the whole style without one)
    const hat = ch.hat;
    const hairOn = ch.hair !== 'bald';
    if (hairOn) {
      const big = ch.hair === 'curly' ? 1.1 : ch.hair === 'buzz' ? 0.97 : 1;
      const band = new THREE.SphereGeometry(0.11 * big, 40, 18, -1.95, 3.9, hat === 'none' ? 0.0 : 0.4, 1.45);
      // tight curls: a lumpy surface
      const curl = (g) => {
        const pa = g.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
          const n = 1 + 0.06 * Math.abs(Math.sin(x * 150) * Math.sin(y * 140 + 0.4) * Math.sin(z * 145 + 1.3)) - 0.02;
          pa.setXYZ(i, x * n, y * n, z * n);
        }
        g.computeVertexNormals();
        return g;
      };
      if (ch.hair === 'curly') curl(band);
      const hair = mk(band, mHair, this.head);
      hair.scale.set(1.08, 1.12, 0.97);
      hair.position.set(-0.008, 0.074, 0);
      if (hat === 'none') {
        // the top and a hairline across the forehead
        const tg = new THREE.SphereGeometry(0.11 * big, 48, 16, 0, Math.PI * 2, 0, 0.95);
        const top = mk(ch.hair === 'curly' ? curl(tg) : tg, mHair, this.head);
        top.scale.set(1.06, 1.1, 0.96);
        top.position.set(-0.004, 0.074, 0);
      }
      if (ch.hair === 'long') {
        // down the back of the neck to the shoulders
        const back = mk(new THREE.SphereGeometry(1, 20, 14), mHair, this.head);
        back.scale.set(0.06, 0.14, 0.095);
        back.position.set(-0.07, 0.0, 0);
        back.rotation.z = -0.15;
      }
      if (ch.hair === 'bun' && hat !== 'beanie' && hat !== 'bucket') {
        const bun = mk(new THREE.SphereGeometry(0.042, 16, 12), mHair, this.head);
        bun.position.set(-0.075, hat === 'none' ? 0.19 : 0.15, 0);
      }
    }
    if (hat === 'back' || hat === 'front') {
      // a cap: crown, brim, snap strap (backwards, or the brim to the front)
      const cg = new THREE.Group();
      this.head.add(cg);
      if (hat === 'front') cg.rotation.y = Math.PI;
      const crown = mk(new THREE.SphereGeometry(0.114, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), mCap, cg);
      crown.scale.set(1.08, 0.86, 0.99);
      crown.position.set(-0.004, 0.104, 0);
      const btn = mk(new THREE.SphereGeometry(0.012, 10, 6), mCap, cg);
      btn.position.set(-0.004, 0.203, 0);
      const bg = new THREE.BoxGeometry(0.12, 0.008, 0.17, 6, 1, 8);
      const pa = bg.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const z = pa.getZ(i);
        pa.setY(i, pa.getY(i) - z * z * 1.8);
      }
      bg.computeVertexNormals();
      const brim = mk(bg, mCap, cg);
      const bt = hat === 'front' ? 0.02 : 0.12, by = hat === 'front' ? 0.112 : 0.1;
      brim.position.set(-0.165, by, 0);
      brim.rotation.z = bt;
      const under = mk(bg.clone(), mCapUnder, cg);
      under.position.set(-0.165, by - 0.006, 0);
      under.rotation.z = bt;
      const snap = mk(new THREE.CylinderGeometry(0.1165, 0.1165, 0.014, 24, 1, true, 1.15, 0.85), mBlack, cg);
      snap.scale.set(1.08, 1, 0.99);
      snap.position.set(-0.004, 0.106, 0);
    } else if (hat === 'bucket') {
      // a bucket hat: soft crown and a brim all the way round, sloping down
      const V2 = THREE.Vector2;
      const crown = mk(new THREE.LatheGeometry([new V2(0.112, 0.112), new V2(0.11, 0.15), new V2(0.104, 0.188), new V2(0.088, 0.204), new V2(0.05, 0.21), new V2(0.001, 0.211)], 32), mCap, this.head);
      crown.scale.set(1.05, 1, 0.97);
      crown.position.x = -0.004;
      const brim = mk(new THREE.LatheGeometry([new V2(0.152, 0.082), new V2(0.135, 0.097), new V2(0.112, 0.114)], 32), M({ color: kit.cap, roughness: 0.85, side: THREE.DoubleSide }), this.head);
      brim.scale.set(1.05, 1, 0.97);
      brim.position.x = -0.004;
      const band = mk(new THREE.CylinderGeometry(0.1115, 0.112, 0.014, 32, 1, true), mBlack, this.head);
      band.scale.set(1.05, 1, 0.97);
      band.position.set(-0.004, 0.121, 0);
    } else if (hat === 'beanie') {
      // a beanie: snug over the top, the cuff folded up above the brows
      const top = mk(new THREE.SphereGeometry(0.104, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), mCap, this.head);
      top.scale.set(1.06, 0.86, 0.98);
      top.position.set(-0.008, 0.124, 0);
      const fold = mk(new THREE.CylinderGeometry(0.106, 0.109, 0.036, 32, 1, true), mCap, this.head);
      fold.scale.set(1.06, 1, 0.98);
      fold.position.set(-0.008, 0.124, 0);
      // ribs on the cuff
      const ribG = new THREE.BoxGeometry(0.004, 0.034, 0.012), ribs = [];
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const m = new THREE.Matrix4().makeRotationY(-a);
        m.setPosition(-0.008 + Math.cos(a) * 0.1125 * 1.06, 0.124, Math.sin(a) * 0.1125 * 0.98);
        ribs.push([ribG, m]);
      }
      mk(mergeGeos(ribs), mCap, this.head);
    }
    if (ch.shades) {
      // wraparound shades
      const lens = mk(new THREE.CylinderGeometry(0.108, 0.104, 0.036, 28, 1, true, 0.75, 1.64), mLens, this.head);
      lens.scale.set(1.0, 1, 0.97);
      lens.position.set(0.004, 0.077, 0);
      const brow = mk(new THREE.CylinderGeometry(0.11, 0.11, 0.009, 28, 1, true, 0.75, 1.64), mBlack, this.head);
      brow.scale.set(1.0, 1, 0.97);
      brow.position.set(0.004, 0.097, 0);
      for (const sd of [-1, 1]) {
        const arm = mk(new THREE.BoxGeometry(0.1, 0.008, 0.006), mBlack, this.head);
        arm.position.set(0.035, 0.086, sd * 0.098);
      }
    }

    // --- limbs: arms and legs that bend smoothly --------------------------------
    // radius along the arm (the elbow at 0.517) and the leg (the knee at 0.5)
    const ARM = [[0, 0.052], [0.08, 0.055], [0.24, 0.053], [0.42, 0.044], [0.517, 0.04], [0.6, 0.047], [0.76, 0.04], [0.94, 0.03], [1, 0.029]];
    const SLEEVE = [[0, 0.064], [0.15, 0.064], [0.25, 0.061]];
    const CUFF = ARM.map(([t, r]) => [t, r + 0.007]);
    const LEG = [[0, 0.088], [0.12, 0.09], [0.3, 0.08], [0.44, 0.062], [0.5, 0.057], [0.58, 0.06], [0.67, 0.064], [0.83, 0.045], [0.95, 0.036], [1, 0.036]];
    const SHORTS = [[0, 0.103], [0.2, 0.104], [0.37, 0.095]];
    const joint = (r, mat, sy = 1) => {
      const m = mk(new THREE.SphereGeometry(r, 16, 12), mat);
      m.scale.y = sy;
      return m;
    };
    const tube = (prof, rings, radial, mat, t0, t1) => {
      const t = new Tube(prof, rings, radial, mat, t0, t1);
      this.group.add(t.mesh);
      return t;
    };
    this.arm = [];
    this.leg = [];
    for (let i = 0; i < 2; i++) {
      const ts = i === 0 ? 1 : -1;
      // riding: the hand wrapped round the grip (grip axis = Z), the back of
      // the hand on top, the thumb underneath
      const glove = new THREE.Group();
      this.group.add(glove);
      const fg = new THREE.CylinderGeometry(0.029, 0.029, 0.084, 18, 1, true, -1.0, 5.4);
      fg.rotateX(Math.PI / 2);
      mk(fg, mGlove, glove);
      for (const z of [-0.028, -0.009, 0.01, 0.028]) {
        const kn = mk(new THREE.TorusGeometry(0.029, 0.008, 6, 14, 3.6), mGlove, glove);
        kn.position.z = z;
        kn.rotation.z = -1.4;
      }
      const back = mk(new THREE.SphereGeometry(0.046, 14, 10), mGlove, glove);
      back.scale.set(0.95, 0.5, 0.9);
      back.position.set(-0.03, 0.028, 0);
      back.rotation.z = 0.7;
      const thumb = mk(new THREE.CapsuleGeometry(0.0105, 0.038, 4, 8), mGlove, glove);
      thumb.position.set(-0.022, -0.028, ts * 0.042);
      thumb.rotation.set(Math.PI / 2, 0, 0.9);
      // on foot: a relaxed hand
      const hand = new THREE.Group();
      this.group.add(hand);
      mk(relaxedHandGeo(ts), mGlove, hand);
      hand.visible = false;
      this.arm.push({
        tube: tube(ARM, 22, 12, mSkin),
        sleeve: tube(SLEEVE, 5, 16, mSuit, 0, 0.25),
        // a red band on one wrist, a black one on the other
        cuff: tube(CUFF, 1, 12, i === 0 || kit.gloves != null ? mRed : mBlack, 0.9, 0.95),
        shoulder: joint(0.058, mSuit, 1.08),
        glove,
        hand,
      });
      // water shoe: low and light, with a red strap
      const boot = new THREE.Group();
      this.group.add(boot);
      const sole = mk(new THREE.BoxGeometry(0.275, 0.022, 0.106), mSole, boot);
      sole.position.set(0.0, -0.036, 0);
      const upper = mk(new THREE.CapsuleGeometry(0.044, 0.165, 4, 14), mShoe, boot);
      upper.rotation.z = Math.PI / 2;
      upper.scale.set(0.7, 1, 1.05);
      upper.position.set(0.012, -0.004, 0);
      const heel = mk(new THREE.SphereGeometry(0.048, 14, 10), mShoe, boot);
      heel.scale.set(1, 0.85, 1.05);
      heel.position.set(-0.075, 0.012, 0);
      const bstrap = mk(new THREE.BoxGeometry(0.035, 0.014, 0.112), mRed, boot);
      bstrap.position.set(0.02, 0.026, 0);
      bstrap.rotation.z = -0.3;
      const ankle = mk(new THREE.CylinderGeometry(0.036, 0.04, 0.07, 14), mSkin, boot);
      ankle.position.set(-0.06, 0.06, 0);
      this.leg.push({
        tube: tube(LEG, 24, 14, mSkin),
        shorts: tube(SHORTS, 6, 20, mShorts, 0, 0.37),
        hipJ: joint(0.09, mShorts),
        foot: boot,
      });
    }

    // dynamic pose state
    this.stand = 0;
    this.leanBack = 0;
    this.leanFwd = 0;
    this.side = 0;
    this.crouch = 0;
    this.headYaw = 0;
    this.hip = new THREE.Vector3();
    this.chest = new THREE.Vector3();
    this.ragdoll = false;
    this._hl = new THREE.Vector3();
    this._hr = new THREE.Vector3();
    this._barQ = new THREE.Quaternion();
    this._skiQi = new THREE.Quaternion();
  }

  // an arm or a leg: root (shoulder, hip), joint (elbow, knee), end (wrist, ankle)
  setArm(i, sh, el, wr) {
    const a = this.arm[i];
    a.tube.set(sh, el, wr);
    a.sleeve.set(sh, el, wr);
    a.cuff.set(sh, el, wr);
    a.shoulder.position.copy(sh);
    if (this.moto && this.moto.on) this.moto.sleeve[i].set(sh, el, wr);
  }

  setLeg(i, hj, kn, an) {
    const l = this.leg[i];
    l.tube.set(hj, kn, an);
    l.shorts.set(hj, kn, an);
    l.hipJ.position.copy(hj);
    if (this.moto && this.moto.on) {
      this.moto.pants[i].set(hj, kn, an);
      this.moto.boot[i].set(hj, kn, an);
    }
  }

  // hands round the grips (riding) or relaxed (on foot)
  setHands(relaxed) {
    if (this._relaxed === relaxed) return;
    this._relaxed = relaxed;
    for (const a of this.arm) {
      a.glove.visible = !relaxed;
      a.hand.visible = relaxed;
    }
  }

  // first person: your head, body and upper arms out of the way (the
  // forearms and hands stay)
  setFirstPerson(on) {
    this.head.visible = !on;
    this.torso.visible = !on;
    for (const a of this.arm) {
      a.shoulder.visible = !on;
      a.sleeve.mesh.visible = !on;
      a.tube.clip = on ? 0.5 : 0;
    }
    if (this.moto) for (const s of this.moto.sleeve) s.clip = on ? 0.5 : 0;
  }

  // a motocross kit for the dirt bikes: a helmet and goggles, a long-sleeved
  // jersey and gloves, pants, tall boots. It goes on over the beach kit and
  // comes off again (setMoto(null)) back on the water.
  // c: { jersey, pants, accent, helmet, boots, gloves }
  setMoto(c) {
    if (c && !this.moto) this.buildMoto(c);
    const mo = this.moto;
    if (!mo) return;
    const on = !!c;
    mo.on = on;
    if (on) {
      mo.mJersey.color.set(c.jersey);
      mo.mPants.color.set(c.pants);
      mo.mBoot.color.set(c.boots);
      mo.mGlove.color.set(c.gloves);
      mo.mShell.color.set(c.helmet);
      mo.mAccent.color.set(c.accent);
    }
    const K = this._kitM;
    K.suit.color.set(on ? c.jersey : mo.suitC);
    mo.helmet.visible = on;
    this.head.children.forEach((o, i) => {
      if (o !== mo.helmet && o !== this._neck) o.visible = on ? false : mo.headVis[i];
    });
    for (const o of this.torso.children) if (o.material === K.vest || o.material === K.shorts) o.visible = !on;
    if (this._collar) this._collar.visible = !on;
    for (let i = 0; i < 2; i++) {
      const a = this.arm[i], l = this.leg[i];
      a.sleeve.mesh.visible = !on;
      a.cuff.mesh.visible = !on;
      mo.sleeve[i].mesh.visible = on;
      l.shorts.mesh.visible = !on;
      mo.pants[i].mesh.visible = on;
      mo.boot[i].mesh.visible = on;
      a.glove.traverse((o) => {
        if (o.isMesh) o.material = on ? mo.mGlove : mo.gloveM.get(o);
      });
      // (and the relaxed hand, on foot)
      a.hand.traverse((o) => {
        if (o.isMesh) o.material = on ? mo.mGlove : mo.gloveM.get(o);
      });
      for (const o of l.foot.children) o.visible = o.userData.moto ? on : !on;
    }
  }

  buildMoto(c) {
    const M = this._kitM.M;
    const mo = (this.moto = { on: false });
    mo.suitC = this._kitM.suit.color.clone();
    mo.headVis = this.head.children.map((o) => o.visible);
    mo.mJersey = M({ color: c.jersey, roughness: 0.8, sheen: 0.25, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.7 });
    mo.mPants = M({ color: c.pants, roughness: 0.75, sheen: 0.2, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.7 });
    mo.mBoot = M({ color: c.boots, roughness: 0.45, clearcoat: 0.4 });
    mo.mGlove = M({ color: c.gloves, roughness: 0.75 });
    mo.mShell = M({ color: c.helmet, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
    mo.mAccent = M({ color: c.accent, roughness: 0.35, clearcoat: 0.8 });
    const mBlack = M({ color: 0x0d0e10, roughness: 0.6 });
    const mLens = M({ color: 0xd88a2a, metalness: 0.95, roughness: 0.08, clearcoat: 1 });
    const mk = (geo, mat, parent) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    // the helmet (head space: +X forward): a shell, the chin bar out front,
    // a peak, goggles on the strap, a stripe over the top
    const h = (mo.helmet = new THREE.Group());
    this.head.add(h);
    const shell = mk(new THREE.SphereGeometry(0.142, 32, 22), mo.mShell, h);
    shell.scale.set(1.08, 1.0, 0.94);
    shell.position.set(-0.01, 0.022, 0);
    const chin = mk(new THREE.SphereGeometry(0.075, 22, 14), mo.mAccent, h);
    chin.scale.set(1.4, 0.72, 1.06);
    chin.position.set(0.105, -0.068, 0);
    const vent = mk(new THREE.BoxGeometry(0.02, 0.03, 0.06), mBlack, h);
    vent.position.set(0.205, -0.07, 0);
    const peak = mk(new THREE.BoxGeometry(0.17, 0.012, 0.2), mo.mAccent, h);
    peak.rotation.z = 0.32;
    peak.position.set(0.155, 0.118, 0);
    const stripe = mk(new THREE.TorusGeometry(0.144, 0.008, 6, 28, Math.PI), mo.mAccent, h);
    stripe.scale.set(1.08, 1.0, 4.0);
    stripe.position.set(-0.01, 0.022, 0);
    const frame = mk(new THREE.BoxGeometry(0.04, 0.064, 0.178), mBlack, h);
    frame.position.set(0.14, 0.018, 0);
    const lens = mk(new THREE.BoxGeometry(0.008, 0.05, 0.158), mLens, h);
    lens.position.set(0.161, 0.018, 0);
    const strap = mk(new THREE.TorusGeometry(0.145, 0.011, 6, 32), mo.mAccent, h);
    strap.rotation.x = Math.PI / 2;
    strap.scale.set(1.07, 0.95, 1);
    strap.position.set(-0.01, 0.018, 0);
    h.visible = false;
    // jersey sleeves, pants, boot shafts over the limbs
    const ARM = [[0, 0.064], [0.08, 0.066], [0.24, 0.064], [0.42, 0.055], [0.517, 0.052], [0.6, 0.056], [0.76, 0.05], [0.9, 0.042], [1, 0.04]];
    const LEG = [[0, 0.104], [0.12, 0.104], [0.3, 0.094], [0.44, 0.078], [0.5, 0.074], [0.58, 0.076], [0.67, 0.078], [0.83, 0.066], [0.95, 0.06], [1, 0.06]];
    const BOOT = [[0.6, 0.066], [0.68, 0.072], [0.8, 0.068], [0.92, 0.062], [1, 0.064]];
    mo.sleeve = [];
    mo.pants = [];
    mo.boot = [];
    mo.gloveM = new Map();
    for (let i = 0; i < 2; i++) {
      const add = (t) => {
        // (a Tube's triangles face inwards, which only shows when one goes
        // over another: turn these round so they hide what's under them)
        const ix = t.mesh.geometry.index.array;
        for (let k = 0; k < ix.length; k += 3) {
          const tmp = ix[k + 1];
          ix[k + 1] = ix[k + 2];
          ix[k + 2] = tmp;
        }
        t.mesh.visible = false;
        this.group.add(t.mesh);
        return t;
      };
      mo.sleeve.push(add(new Tube(ARM, 22, 14, mo.mJersey, 0, 0.92)));
      mo.pants.push(add(new Tube(LEG, 24, 16, mo.mPants, 0, 0.72)));
      mo.boot.push(add(new Tube(BOOT, 8, 16, mo.mBoot, 0.64, 1)));
      this.arm[i].glove.traverse((o) => {
        if (o.isMesh) mo.gloveM.set(o, o.material);
      });
      this.arm[i].hand.traverse((o) => {
        if (o.isMesh) mo.gloveM.set(o, o.material);
      });
      // the boot's foot: a thick sole, a squared toe, buckles up the side
      const foot = this.leg[i].foot;
      const parts = [];
      const sole = mk(new THREE.BoxGeometry(0.3, 0.03, 0.115), mBlack, foot);
      sole.position.set(0.012, -0.036, 0);
      parts.push(sole);
      const up = mk(new THREE.CapsuleGeometry(0.052, 0.17, 4, 14), mo.mBoot, foot);
      up.rotation.z = Math.PI / 2;
      up.scale.set(0.78, 1, 1.08);
      up.position.set(0.015, 0.0, 0);
      parts.push(up);
      const heel = mk(new THREE.SphereGeometry(0.058, 14, 10), mo.mBoot, foot);
      heel.scale.set(1, 0.95, 1.05);
      heel.position.set(-0.075, 0.025, 0);
      parts.push(heel);
      const toe = mk(new THREE.BoxGeometry(0.07, 0.03, 0.1), mBlack, foot);
      toe.position.set(0.13, -0.012, 0);
      parts.push(toe);
      for (let k = 0; k < 2; k++) {
        const bk = mk(new THREE.BoxGeometry(0.03, 0.012, 0.124), mBlack, foot);
        bk.position.set(-0.02 + k * 0.06, 0.035 - k * 0.012, 0);
        parts.push(bk);
      }
      for (const p of parts) {
        p.userData.moto = true;
        p.visible = false;
      }
    }
  }

  // on a dirt bike: sat down through the corners (the inside leg out when
  // it's tight and slow), up on the pegs on the straights, through the rough
  // and over the jumps, weight back for a wheelie and forward over the bars,
  // a boot down on the ground when it's stopped
  updateBike(dt, model, skiGroup, s) {
    const T = s.tele;
    const A = model.anchors;
    const u = T.u || 0;
    const air = !!T.airborne;
    const lean = T.lean || 0; // (the bike's lean, + right)
    const rIn = T.rider || 0; // (the rider's weight: + forward, - back)
    const ws = T.wheels;
    let rough = 0;
    if (ws && ws[0] && ws[1]) rough = clamp((Math.abs(ws[0].dv || 0) + Math.abs(ws[1].dv || 0)) * 0.3, 0, 1);
    this.bRough = damp(this.bRough || 0, rough, rough > (this.bRough || 0) ? 0.04 : 0.7, dt);
    const fast = smoothstep(7, 12, u);
    const corner = smoothstep(0.16, 0.38, Math.abs(lean));
    const moving = u > 1.5 || air ? 1 : 0;
    const standT = moving * clamp((air ? 1 : 0) + this.bRough * 1.3 + fast * (1 - corner) * 0.9 + (rIn > 0.2 ? 0.5 : 0) - (rIn < -0.2 ? 0.9 : 0), 0, 1);
    this.stand = damp(this.stand, standT, standT > this.stand ? 0.1 : 0.28, dt);
    this.leanBack = damp(this.leanBack, rIn < 0 ? -rIn : 0, 0.12, dt);
    this.leanFwd = damp(this.leanFwd, rIn > 0 ? rIn : 0, 0.12, dt);
    const stopT = !air && Math.abs(u) < 0.6 && T.speed < 0.8 ? 1 : 0;
    this.stopK = damp(this.stopK || 0, stopT, 0.1, dt);
    // the inside leg out: sat down, leaned over, not too fast
    if (Math.abs(lean) > 0.12) this.legSide = lean > 0 ? 1 : -1;
    const outT = air ? 0 : corner * smoothstep(1.5, 3.5, u) * (1 - smoothstep(13, 19, u)) * (1 - this.stand);
    this.legOutK = damp(this.legOutK || 0, outT, outT > (this.legOutK || 0) ? 0.12 : 0.2, dt);
    this.headYaw = damp(this.headYaw, clamp(-s.steer * 0.35 - (T.slip || 0) * 0.4, -0.8, 0.8), 0.15, dt);
    const st = this.stand, lb = this.leanBack, lf = this.leanFwd, lo = this.legOutK, sk = this.stopK;
    const side = this.legSide || 1;

    // hips: on the seat (slid up to the tank in a corner), or stood over
    // the pegs with the knees bent
    const hip = this.hip;
    const seat = A.seat, peg = A.footR;
    const sitX = seat.x + 0.03 + lf * 0.15 - lb * 0.2 + lo * 0.15;
    const sitY = seat.y + 0.09;
    const upX = peg.x - 0.03 - lb * 0.18 + lf * 0.1;
    const upY = peg.y + 0.7 - this.bRough * 0.1 - (air ? 0.05 : 0);
    hip.set(sitX + (upX - sitX) * st, sitY + (upY - sitY) * st, -sk * 0.04 + lo * side * 0.03);
    // the body: forward over the bars (more when stood up), back for a
    // wheelie, nearer upright than the bike in a corner
    let tl = 0.48 + st * 0.26 + lf * 0.32 - lb * 0.35 + clamp(T.pitch || 0, -0.4, 0.9) * 0.55;
    tl = clamp(tl, -0.1, 1.2);
    const rollIn = clamp(-lean * 0.3, -0.3, 0.3);
    const chest = this.chest;
    _c.set(Math.sin(tl), Math.cos(tl) * Math.cos(rollIn), Math.cos(tl) * Math.sin(rollIn));
    chest.copy(hip).addScaledVector(_c, DIM.torso);

    // hands on the grips (model space)
    const hl = this._hl, hr = this._hr;
    model.gripL.getWorldPosition(hl);
    model.gripR.getWorldPosition(hr);
    skiGroup.worldToLocal(hl);
    skiGroup.worldToLocal(hr);
    // (if the bars are out of reach, fold the torso forward toward them)
    const reach = DIM.upper + DIM.fore - 0.04;
    _a.addVectors(hl, hr).multiplyScalar(0.5);
    for (let it = 0; it < 3; it++) {
      const dx = _a.distanceTo(chest);
      const want = Math.sqrt(Math.max(reach * reach - DIM.shoulder * DIM.shoulder * 0.8, 0.01));
      if (dx > want) {
        _b.subVectors(_a, chest).normalize();
        chest.addScaledVector(_b, dx - want);
        _b.subVectors(chest, hip).normalize();
        chest.copy(hip).addScaledVector(_b, DIM.torso);
      }
    }
    const up = _c.subVectors(chest, hip).normalize();
    const right = new THREE.Vector3(Math.sin(-s.steer * 0.18), 0, Math.cos(s.steer * 0.18));
    right.addScaledVector(up, -right.dot(up)).normalize();
    const fwd = new THREE.Vector3().crossVectors(up, right).normalize();
    _m.makeBasis(fwd, up, right);
    this.torso.position.copy(hip);
    this.torso.quaternion.setFromRotationMatrix(_m);
    // head: up, eyes on where it's going
    this.head.position.copy(chest).addScaledVector(up, DIM.neck + 0.03).addScaledVector(fwd, 0.02);
    {
      const headPitch = clamp(tl * 0.6 - clamp(T.pitch || 0, -0.4, 1.0) * 0.5, -0.3, 0.7);
      const hq = this.head.quaternion;
      hq.setFromRotationMatrix(_m);
      _q.setFromAxisAngle(UP, this.headYaw);
      hq.multiply(_q);
      _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), headPitch);
      hq.multiply(_q);
      // (and level with the horizon, not the bike, in a corner)
      _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), clamp(-lean * 0.45, -0.4, 0.4));
      hq.multiply(_q);
    }
    // arms: elbows up and out
    model.gripR.parent.getWorldQuaternion(this._barQ);
    this._skiQi.copy(skiGroup.quaternion).invert();
    this._barQ.premultiply(this._skiQi);
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const arm = this.arm[i];
      const sh = new THREE.Vector3().copy(chest).addScaledVector(right, sgn * DIM.shoulder).addScaledVector(up, -0.045);
      const grip = i === 0 ? hl : hr;
      const hand = new THREE.Vector3(-0.07, 0.035, 0).applyQuaternion(this._barQ).add(grip);
      const pole = new THREE.Vector3(-0.2, 0.35, sgn * 0.9);
      const el = new THREE.Vector3();
      this.ik(sh, hand, DIM.upper, DIM.fore, pole, el);
      _a.subVectors(hand, el).normalize();
      const wrist = new THREE.Vector3().copy(el).addScaledVector(_a, DIM.fore);
      this.setArm(i, sh, el, wrist);
      arm.glove.position.copy(grip);
      arm.glove.quaternion.copy(this._barQ);
    }
    // legs: boots on the pegs (on the balls of the feet stood up); the
    // inside one out in a corner; stopped, the left one down
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const leg = this.leg[i];
      const hj = new THREE.Vector3().copy(hip).addScaledVector(right, sgn * DIM.hip).addScaledVector(up, -0.02);
      const f0 = i === 0 ? A.footL : A.footR;
      const f1 = i === 0 ? A.footBackL : A.footBackR;
      const foot = new THREE.Vector3().lerpVectors(f0, f1, clamp(st * 0.6 + lb, 0, 1));
      let pole = new THREE.Vector3(0.8, 0.45, sgn * 0.5);
      if (sgn === side && lo > 0.01) {
        const out = new THREE.Vector3(A.legOut.x, A.legOut.y, sgn * A.legOut.z);
        foot.lerp(out, lo);
        pole.set(0.5, 0.8, sgn * 0.9);
      }
      if (i === 0 && sk > 0.01) {
        foot.lerp(A.footDown, sk);
        pole.lerp(new THREE.Vector3(0.6, 0.3, -0.9), sk);
      }
      const ankle = new THREE.Vector3(foot.x - 0.05, foot.y + 0.07, foot.z);
      const kn = new THREE.Vector3();
      this.ik(hj, ankle, DIM.thigh, DIM.shin, pole, kn);
      _a.subVectors(ankle, kn).normalize();
      const an = new THREE.Vector3().copy(kn).addScaledVector(_a, DIM.shin);
      this.setLeg(i, hj, kn, an);
      leg.foot.position.set(an.x + 0.06, an.y - 0.045, an.z);
      leg.foot.rotation.set(0, 0, 0);
    }
  }

  // thrown off in a crash: arms and legs flung out and flailing while
  // they fly, going limp as they come to rest. t: seconds since the crash,
  // k: 1 flying, down to 0 lying still. (Hip at the origin, the body along
  // +Y, facing +X: the game tumbles and lays down the whole group.)
  sprawl(t, k) {
    const S = this._sp || (this._sp = { up: new THREE.Vector3(), right: new THREE.Vector3(), fwd: new THREE.Vector3(), sh: new THREE.Vector3(), hand: new THREE.Vector3(), el: new THREE.Vector3(), wr: new THREE.Vector3(), pole: new THREE.Vector3(), dir: new THREE.Vector3(), gz: new THREE.Vector3(), gy: new THREE.Vector3(), hj: new THREE.Vector3(), ank: new THREE.Vector3(), kn: new THREE.Vector3(), an: new THREE.Vector3(), m: new THREE.Matrix4() });
    this.setHands(false);
    const hip = this.hip.set(0, 0, 0);
    const tl = 0.2 + 0.3 * Math.sin(t * 7.3) * k;
    const up = S.up.set(Math.sin(tl), Math.cos(tl), 0.12 * Math.sin(t * 6.1 + 2.1) * k).normalize();
    const chest = this.chest.copy(hip).addScaledVector(up, DIM.torso);
    const right = S.right.set(0, 0, 1);
    right.addScaledVector(up, -right.dot(up)).normalize();
    const fwd = S.fwd.crossVectors(up, right).normalize();
    S.m.makeBasis(fwd, up, right);
    this.torso.position.copy(hip);
    this.torso.quaternion.setFromRotationMatrix(S.m);
    this.head.position.copy(chest).addScaledVector(up, DIM.neck + 0.03);
    this.head.quaternion.setFromRotationMatrix(S.m);
    _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.25 * Math.sin(t * 5.3) * k);
    this.head.quaternion.multiply(_q);
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const arm = this.arm[i];
      const sh = S.sh.copy(chest).addScaledVector(right, sgn * DIM.shoulder).addScaledVector(up, -0.045);
      // (out to the side, up by the head, waving about in the air)
      const hand = S.hand.copy(sh)
        .addScaledVector(right, sgn * (0.36 + 0.08 * Math.sin(t * 6.3 + i)))
        .addScaledVector(up, 0.16 + 0.28 * Math.sin(t * 8.7 + i * 2.4) * k)
        .addScaledVector(fwd, 0.1 + 0.22 * Math.sin(t * 7.9 + i * 1.7) * k);
      S.pole.set(0, 0, 0).addScaledVector(up, -0.5).addScaledVector(right, sgn * 0.6).addScaledVector(fwd, -0.3);
      this.ik(sh, hand, DIM.upper, DIM.fore, S.pole, S.el);
      S.dir.subVectors(hand, S.el).normalize();
      S.wr.copy(S.el).addScaledVector(S.dir, DIM.fore);
      this.setArm(i, sh, S.el, S.wr);
      // (a clenched glove on the end of it)
      S.gz.copy(fwd).multiplyScalar(-sgn);
      S.gz.addScaledVector(S.dir, -S.gz.dot(S.dir));
      if (S.gz.lengthSq() < 1e-4) S.gz.copy(right);
      S.gz.normalize();
      S.gy.crossVectors(S.gz, S.dir).normalize();
      S.gz.crossVectors(S.dir, S.gy);
      _m.makeBasis(S.dir, S.gy, S.gz);
      arm.glove.quaternion.setFromRotationMatrix(_m);
      arm.glove.position.copy(S.wr).addScaledVector(S.dir, 0.07);
    }
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const leg = this.leg[i];
      const hj = S.hj.copy(hip).addScaledVector(right, sgn * DIM.hip).addScaledVector(up, -0.02);
      // (apart, knees bent, kicking)
      const ank = S.ank.copy(hj)
        .addScaledVector(up, -0.74 + 0.1 * Math.sin(t * 8.3 + i * 3.1) * k)
        .addScaledVector(right, sgn * (0.2 + 0.1 * Math.sin(t * 6.7 + i * 2) * k))
        .addScaledVector(fwd, 0.14 + 0.3 * Math.sin(t * 7.1 + i * 3.1) * k);
      S.pole.set(0, 0, 0).addScaledVector(fwd, 1).addScaledVector(right, sgn * 0.3);
      this.ik(hj, ank, DIM.thigh, DIM.shin, S.pole, S.kn);
      S.dir.subVectors(ank, S.kn).normalize();
      S.an.copy(S.kn).addScaledVector(S.dir, DIM.shin);
      this.setLeg(i, hj, S.kn, S.an);
      leg.foot.position.copy(S.an).addScaledVector(fwd, 0.06).addScaledVector(up, -0.045);
      leg.foot.quaternion.setFromRotationMatrix(S.m);
    }
  }

  dispose() {
    this.group.traverse((o) => o.geometry && o.geometry.dispose());
    for (const m of this.mats) m.dispose();
    for (const t of this.texs) t.dispose();
  }

  place(mesh, a, b) {
    _a.subVectors(b, a);
    const len = _a.length();
    mesh.position.copy(a);
    mesh.quaternion.setFromUnitVectors(UP, _a.multiplyScalar(1 / Math.max(len, 1e-5)));
    mesh.scale.set(1, len, 1);
  }

  // two-bone IK: returns mid joint position in `out`
  ik(root, target, l1, l2, pole, out) {
    _a.subVectors(target, root);
    let d = _a.length();
    const maxD = (l1 + l2) * 0.999;
    if (d > maxD) d = maxD;
    const dir = _a.normalize();
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const along = l1 * cosA;
    const perp = l1 * Math.sqrt(1 - cosA * cosA);
    // pole perpendicular to dir
    _b.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (_b.lengthSq() < 1e-6) _b.set(0, 1, 0);
    _b.normalize();
    out.copy(root).addScaledVector(dir, along).addScaledVector(_b, perp);
    return d;
  }

  // model: JetskiModel, ski: THREE.Group of the ski, s: {steer, lean, tele}
  update(dt, model, skiGroup, s) {
    if (this.ragdoll) return;
    this.setHands(false);
    const T = s.tele;
    const A = model.anchors;
    if (A.bike) return this.updateBike(dt, model, skiGroup, s);
    const speedK = smoothstep(4, 14, Math.abs(T.u));
    // pose targets
    const rough = clamp(Math.abs(T.impact || 0) * 0.08, 0, 1);
    const standT = clamp((T.airborne ? 0.75 : 0) + rough + (s.lean < -0.2 ? 0.55 : 0) + (s.lean > 0.2 ? 0.35 : 0) + speedK * 0.12 * s.sea, 0, 1);
    this.stand = damp(this.stand, standT, standT > this.stand ? 0.12 : 0.35, dt);
    this.leanBack = damp(this.leanBack, s.lean < 0 ? -s.lean : 0, 0.16, dt);
    this.leanFwd = damp(this.leanFwd, s.lean > 0 ? s.lean : 0, 0.16, dt);
    const sideT = clamp(s.steer * (0.35 + 0.65 * speedK) + T.gLat * 0.1 + Math.sign(s.steer) * (T.leanIn || 0) * 0.9, -1.8, 1.8);
    this.side = damp(this.side, sideT, 0.14, dt);
    this.headYaw = damp(this.headYaw, clamp(-s.steer * 0.5 - T.slip * 0.5, -0.9, 0.9), 0.15, dt);
    this.crouch = damp(this.crouch, clamp((T.gLong || 0) * 0.3, -0.3, 0.5), 0.2, dt);

    const st = this.stand;
    const lb = this.leanBack;
    const lf = this.leanFwd;
    const sd = this.side;
    const su = !!A.standup;
    this.sm = damp(this.sm || 0, s.superman || 0, 0.06, dt);
    const sm = this.sm;

    // hips
    const hip = this.hip;
    hip.copy(A.seat);
    let lean;
    let rollIn;
    if (su) {
      // stand-up: standing in the tray, knees soaking up the chop, the whole
      // body thrown into the turn
      hip.y -= rough * 0.12 + Math.min(Math.abs(sd), 1.8) * 0.06 + Math.max(this.crouch, 0) * 0.1;
      hip.x += -lb * 0.22 + lf * 0.08;
      hip.z += sd * 0.16;
      lean = 0.78 + lf * 0.25 - lb * 0.3 + clamp(T.pitch, -0.3, 1.2) * 0.5 + this.crouch;
      rollIn = sd * 0.55;
      // flipping: tucked up, knees to the chest, folded over the pole
      this.tk = damp(this.tk || 0, T.tuck || 0, 0.05, dt);
      hip.y -= this.tk * 0.3;
      hip.x += this.tk * 0.06;
      lean += (1.08 - lean) * this.tk * 0.7;
      rollIn *= 1 - this.tk;
    } else {
      hip.y += 0.1 + st * 0.2 + lb * 0.1 + lf * 0.06;
      hip.x += -st * 0.04 - lb * 0.3 + lf * 0.14;
      hip.z += sd * 0.12;
      hip.y -= Math.min(Math.abs(sd), 1.8) * 0.03;
      // torso lean (from vertical, forward positive), keep the rider's body more
      // world-upright when the ski stands on its tail
      lean = 0.42 + lf * 0.35 - lb * 0.1 + st * 0.12 + clamp(T.pitch, -0.3, 1.2) * 0.62 + this.crouch;
      rollIn = sd * 0.3;
      if (sm > 0.001) {
        // Superman: up off the seat, hanging on to the bars, body stretched
        // out flat behind them
        hip.x -= sm * 0.22;
        hip.y += sm * 0.3;
        lean += (1.45 - lean) * sm;
        rollIn *= 1 - sm;
      }
    }
    if (A.boat) {
      // at a boat's helm: upright, hands on the wheel, knees soaking up the chop
      hip.copy(A.seat);
      hip.y -= rough * 0.06 + Math.max(this.crouch, 0) * (su ? 0.06 : 0);
      hip.z += sd * (su ? 0.05 : 0.02);
      lean = (su ? 0.1 : 0.16) + clamp(T.pitch, -0.3, 0.6) * 0.7 + this.crouch * 0.4;
      rollIn = sd * 0.08;
      if (A.tiller) {
        // by the motor in a tinny: leaning back on the tiller to get the bow
        // up, then folded forward over the knees to stay upright on it, weight
        // out against whichever way it is tipping
        const pit = clamp(T.pitch, -0.3, 1.35);
        const upK = smoothstep(0.35, 0.95, pit);
        this.tl = damp(this.tl || 0, T.standLean || 0, 0.12, dt);
        lean = 0.14 + pit * 0.78 - lb * 0.42 * (1 - upK) + lf * 0.35 + this.crouch * 0.4;
        hip.x -= 0.1 * lb * (1 - upK) + 0.1 * upK;
        hip.y += rough * 0.1;
        hip.z += -clamp(this.tl, -0.6, 0.6) * 0.2 * upK;
        rollIn = sd * 0.16 * (1 - upK) - clamp(this.tl, -0.6, 0.6) * 0.8 * upK;
      }
    }
    lean = clamp(lean, -0.1, su || sm > 0.001 ? 1.5 : 1.25);
    const chest = this.chest;
    _c.set(Math.sin(lean), Math.cos(lean) * Math.cos(rollIn), Math.cos(lean) * Math.sin(rollIn));
    chest.copy(hip).addScaledVector(_c, DIM.torso);

    // hands on the grips (model space)
    const hl = this._hl;
    const hr = this._hr;
    model.gripL.getWorldPosition(hl);
    model.gripR.getWorldPosition(hr);
    skiGroup.worldToLocal(hl);
    skiGroup.worldToLocal(hr);
    // if the bars are out of reach, fold the torso forward toward them
    const reach = DIM.upper + DIM.fore - 0.03;
    _a.addVectors(hl, hr).multiplyScalar(0.5);
    for (let it = 0; it < 3; it++) {
      const dx = _a.distanceTo(chest);
      const want = Math.sqrt(Math.max(reach * reach - DIM.shoulder * DIM.shoulder * 0.8, 0.01));
      if (dx > want) {
        _b.subVectors(_a, chest).normalize();
        chest.addScaledVector(_b, dx - want);
        _b.subVectors(chest, hip).normalize();
        chest.copy(hip).addScaledVector(_b, DIM.torso);
      }
    }

    // torso frame
    const up = _c.subVectors(chest, hip).normalize();
    const right = new THREE.Vector3(0, 0, 1);
    // twist the shoulders a little with the bars
    // (or, in a tinny, round toward the hand on the tiller)
    if (A.tiller) right.set(Math.sin(0.5), 0, Math.cos(0.5));
    else right.set(Math.sin(-s.steer * 0.22), 0, Math.cos(s.steer * 0.22));
    right.addScaledVector(up, -right.dot(up)).normalize();
    const fwd = new THREE.Vector3().crossVectors(up, right).normalize(); // up x right = forward (+X)
    // (Y up) x (Z right) = +X
    _m.makeBasis(fwd, up, right);
    this.torso.position.copy(hip);
    this.torso.quaternion.setFromRotationMatrix(_m);

    // head: look where we are going
    this.head.position.copy(chest).addScaledVector(up, DIM.neck + 0.03).addScaledVector(fwd, 0.015);
    {
      // (tucked in a flip, the head tips back to spot the landing)
      const headPitch = clamp(lean * 0.55 - clamp(T.pitch, -0.4, 1.0) * 0.5 - (this.tk || 0) * 0.75, -0.3 - (this.tk || 0) * 0.4, 0.6);
      const hq = this.head.quaternion;
      hq.setFromRotationMatrix(_m);
      _q.setFromAxisAngle(UP, this.headYaw);
      hq.multiply(_q);
      _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), headPitch);
      hq.multiply(_q);
    }

    // the bar's orientation in ski space, for the gloves
    model.gripR.parent.getWorldQuaternion(this._barQ);
    this._skiQi.copy(skiGroup.quaternion).invert();
    this._barQ.premultiply(this._skiQi);

    // arms
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const arm = this.arm[i];
      const sh = new THREE.Vector3().copy(chest).addScaledVector(right, sgn * DIM.shoulder).addScaledVector(up, -0.045);
      const grip = i === 0 ? hl : hr;
      // the wrist sits behind and above the bar, over the back of the hand
      const hand = new THREE.Vector3(-0.07, 0.035, 0).applyQuaternion(this._barQ).add(grip);
      const pole = new THREE.Vector3(-0.25, -0.75, sgn * 0.75);
      const el = new THREE.Vector3();
      this.ik(sh, hand, DIM.upper, DIM.fore, pole, el);
      // actual wrist position (clamped reach)
      _a.subVectors(hand, el).normalize();
      const wrist = new THREE.Vector3().copy(el).addScaledVector(_a, DIM.fore);
      this.setArm(i, sh, el, wrist);
      arm.glove.position.copy(grip);
      arm.glove.quaternion.copy(this._barQ);
    }

    // legs
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const leg = this.leg[i];
      const hj = new THREE.Vector3().copy(hip).addScaledVector(right, sgn * DIM.hip).addScaledVector(up, -0.02);
      const f0 = i === 0 ? A.footL : A.footR;
      const f1 = i === 0 ? A.footBackL : A.footBackR;
      const k = clamp(lb * 1.1 + (su ? 0 : st * 0.25), 0, 1);
      const foot = new THREE.Vector3().lerpVectors(f0, f1, k);
      foot.x -= lf * -0.06;
      if (sm > 0.01) {
        // Superman: legs straight out behind, off the back of the seat
        const out = new THREE.Vector3(hip.x - 0.92, hip.y + 0.05, hip.z + sgn * 0.12);
        foot.lerp(out, sm);
      }
      const ankle = new THREE.Vector3(foot.x - 0.05, foot.y + 0.07, foot.z);
      const pole = new THREE.Vector3(0.75, 0.75, sgn * 0.42);
      const kn = new THREE.Vector3();
      this.ik(hj, ankle, DIM.thigh, DIM.shin, pole, kn);
      _a.subVectors(ankle, kn).normalize();
      const an = new THREE.Vector3().copy(kn).addScaledVector(_a, DIM.shin);
      this.setLeg(i, hj, kn, an);
      leg.foot.position.set(an.x + 0.06 * (1 - sm), an.y - 0.045 * (1 - sm), an.z);
      leg.foot.rotation.set(0, 0, sm * 1.45);
    }
  }
}
