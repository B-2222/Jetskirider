// What you see of the surfer: the board (shaped from its outline, foil and
// rocker, with fins, a deck pad and a leash) and the rider on it, posed for
// sitting in the line-up, paddling, the pop-up, riding (a regular stance,
// left foot forward), the tube, airs and grabs, hanging ten, duck dives, and
// being tumbled about underwater.

import * as THREE from 'three';
import { Rider, DIM } from './rider.js';
import { halfWidth, boardPaint } from './surfboards.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-dt / k));
const TAU = Math.PI * 2;

// --- the board's shape (shared with the physics: deck height under a foot)
// u: 0 at the tail, 1 at the nose (its outline, halfWidth, is in surfboards.js)
function thick(b, u) {
  return b.T * (0.3 + 0.7 * Math.pow(Math.sin(Math.PI * clamp(u * 0.92 + 0.04, 0, 1)), 0.55));
}
function rocker(b, u) {
  const [rn, rt] = b.rocker;
  return u < 0.42 ? rt * Math.pow(1 - u / 0.42, 2.2) : rn * Math.pow((u - 0.42) / 0.58, 2.4);
}
export function deckY(b, x) {
  const u = clamp(x / b.L + 0.5, 0, 1);
  return rocker(b, u) + thick(b, u);
}

// A painted board (one from the surf shop: b.art) is drawn from two small
// pictures, its deck and its bottom, painted once for each board and shared
// by everyone riding one (surfboards.js boardPaint). Along the picture: tail
// to nose; up it: one rail to the other.
const PAINT = new Map();
function boardPictures(b) {
  let p = PAINT.get(b.id);
  if (p) return p;
  const W = 512, H = 128;
  const paint = boardPaint(b), c = [0, 0, 0];
  p = [true, false].map((top) => {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(W, H), d = img.data;
    for (let y = 0; y < H; y++) {
      const e = 1 - (2 * (y + 0.5)) / H;
      for (let x = 0; x < W; x++) {
        paint((x + 0.5) / W, e, top, c);
        const i = (y * W + x) * 4;
        d[i] = c[0] * 255;
        d[i + 1] = c[1] * 255;
        d[i + 2] = c[2] * 255;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
  PAINT.set(b.id, p);
  return p;
}

function boardGeometry(b) {
  const NU = 48, NV = 28;
  const pos = [], col = [], idx = [], uv = [], idxB = [];
  const art = !!b.art;
  const cDeck = new THREE.Color(b.deck), cRail = new THREE.Color(b.rails), cBot = new THREE.Color(b.deck).lerp(new THREE.Color(0xffffff), 0.25);
  const c = new THREE.Color();
  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    const x = (u - 0.5) * b.L;
    const hw = Math.max(0.004, halfWidth(b, u));
    const t = thick(b, u);
    const y0 = rocker(b, u);
    // (a swallow tail: the middle cut back)
    let xx = x;
    for (let j = 0; j < NV; j++) {
      const a = (j / NV) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      // rails: a tucked edge low down, a domed deck, a flat-ish bottom
      const z = hw * Math.sign(ca) * Math.pow(Math.abs(ca), 0.42);
      const y = y0 + t * 0.4 + (sa > 0 ? t * 0.6 * Math.pow(sa, 0.6) : -t * 0.4 * Math.pow(-sa, 1.8));
      if (b.tail === 'swallow' && u < 0.09) xx = x + (0.09 - u) * b.L * 0.9 * (1 - Math.abs(z) / Math.max(hw, 1e-3)) * 0.6;
      else xx = x;
      pos.push(xx, y, z);
      const edge = Math.abs(z) / hw;
      // (a painted board: where on its picture this is. The same spot on the
      // deck's picture and the bottom's, so the two meet at the rail)
      uv.push(u, 0.5 + (0.5 * z) / hw);
      if (art) c.setRGB(1, 1, 1);
      else if (sa > 0.1) c.copy(cDeck).lerp(cRail, smooth(0.78, 0.97, edge) * 0.85);
      else c.copy(cBot).lerp(cRail, smooth(0.8, 0.98, edge) * 0.6);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * NV + j, bq = i * NV + ((j + 1) % NV), cq = (i + 1) * NV + j, d = (i + 1) * NV + ((j + 1) % NV);
      // (a painted board: its deck first, then its bottom, each with its own
      // picture)
      (art && j >= NV / 2 ? idxB : idx).push(a, cq, bq, bq, cq, d);
    }
  }
  // close the ends
  const capT = pos.length / 3;
  pos.push(-b.L / 2 + (b.tail === 'swallow' ? 0.0 : 0), rocker(b, 0) + thick(b, 0) * 0.4, 0);
  if (art) col.push(1, 1, 1);
  else col.push(cRail.r, cRail.g, cRail.b);
  uv.push(0, 1);
  const capN = pos.length / 3;
  pos.push(b.L / 2, rocker(b, 1) + thick(b, 1) * 0.4, 0);
  if (art) col.push(1, 1, 1);
  else col.push(cDeck.r, cDeck.g, cDeck.b);
  uv.push(1, 0.5);
  for (let j = 0; j < NV; j++) {
    idx.push(capT, j, (j + 1) % NV);
    idx.push(capN, NU * NV + ((j + 1) % NV), NU * NV + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (art) {
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.addGroup(0, idx.length, 0);
    g.addGroup(idx.length, idxB.length, 1);
    g.setIndex(idx.concat(idxB));
  } else g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// a strip lying on the deck (the stringer, the deck pad)
function deckStrip(b, u0, u1, halfW, lift, n = 24) {
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const u = lerp(u0, u1, i / n);
    const x = (u - 0.5) * b.L;
    const w = typeof halfW === 'function' ? halfW(u) : halfW;
    const y = rocker(b, u) + thick(b, u) + lift;
    pos.push(x, y - 0.0, -w, x, y, w);
    if (i < n) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function finGeometry(h, base, rake) {
  const s = new THREE.Shape();
  s.moveTo(-base * 0.5, 0);
  s.quadraticCurveTo(-base * 0.2, -h * 0.55, -base * 0.5 - rake, -h);
  s.quadraticCurveTo(base * 0.05, -h * 0.7, base * 0.5, 0);
  s.lineTo(-base * 0.5, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1, curveSegments: 8 });
  g.translate(0, 0, -0.003);
  return g;
}

export function buildBoard(b) {
  const group = new THREE.Group();
  // (a painted board: its deck and its bottom, glossier the dearer it is. The
  // free ones: their two colours, as they always were)
  const rough = 0.32 - 0.2 * (b.gloss || 0);
  const skin = (map) => {
    const m = new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: 0.0 });
    // (the opal's flecks catch the light even in the shade of the barrel)
    if (b.glow) {
      m.emissive = new THREE.Color(0xffffff);
      m.emissiveMap = map;
      m.emissiveIntensity = b.glow;
    }
    return m;
  };
  const skins = b.art ? boardPictures(b).map(skin) : null;
  const mat = skins ? skins[0] : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.0 });
  const body = new THREE.Mesh(boardGeometry(b), skins || mat);
  body.castShadow = true;
  group.add(body);
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3226, roughness: 0.6 });
  // the stringer
  const str = new THREE.Mesh(deckStrip(b, 0.02, 0.985, 0.0028, 0.0012, 40), dark);
  group.add(str);
  // the deck pad (with a kick at the back), or wax on a longboard
  if (b.pad != null) {
    const padM = new THREE.MeshStandardMaterial({ color: b.pad, roughness: 0.95 });
    const pad = new THREE.Mesh(deckStrip(b, 0.025, 0.2, (u) => halfWidth(b, u) * 0.82, 0.004, 10), padM);
    group.add(pad);
    const kick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, halfWidth(b, 0.04) * 1.5, 10), padM);
    kick.rotation.x = Math.PI / 2;
    kick.position.set((0.035 - 0.5) * b.L, deckY(b, (0.035 - 0.5) * b.L) + 0.012, 0);
    group.add(kick);
  }
  // fins
  const finM = new THREE.MeshStandardMaterial({ color: b.finC ?? 0x1f2328, roughness: 0.4, transparent: true, opacity: b.finC != null ? 0.8 : 0.92 });
  const fin = (u, z, h, base, rake, toe, cant) => {
    const f = new THREE.Mesh(finGeometry(h, base, rake), finM);
    const x = (u - 0.5) * b.L;
    f.position.set(x, rocker(b, u) + 0.004, z);
    f.rotation.set(cant, toe, 0);
    group.add(f);
  };
  if (b.fins === 3) {
    fin(0.045, 0, 0.11, 0.1, 0.045, 0, 0);
    const z = halfWidth(b, 0.13) * 0.78;
    fin(0.13, z, 0.112, 0.105, 0.045, -0.05, -0.1);
    fin(0.13, -z, 0.112, 0.105, 0.045, 0.05, 0.1);
  } else if (b.fins === 2) {
    const z = halfWidth(b, 0.08) * 0.74;
    fin(0.08, z, 0.1, 0.2, 0.02, -0.03, -0.08);
    fin(0.08, -z, 0.1, 0.2, 0.02, 0.03, 0.08);
  } else fin(0.05, 0, 0.22, 0.14, 0.09, 0, 0);
  // the leash plug
  const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 8), dark);
  plug.position.set((0.03 - 0.5) * b.L, deckY(b, (0.03 - 0.5) * b.L) + 0.004, 0);
  group.add(plug);
  group.userData.mats = skins ? [...skins, dark, finM] : [mat, dark, finM];
  return group;
}

// --- posing -------------------------------------------------------------------
const V = () => new THREE.Vector3();
const hip = V(), chest = V(), up = V(), right = V(), fwd = V(), sh = V(), hand = V(), el = V(), wrist = V(), dir = V(), pole = V();
const hj = V(), ank = V(), kn = V(), an = V(), gx = V(), gy = V(), gz = V(), tmp = V(), tmp2 = V();
const m4 = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const hip0 = new THREE.Vector3();
const piv = new THREE.Vector3();
const YAX = new THREE.Vector3(0, 1, 0);

// one pose's key points, in the board's frame (x to the nose, y up, z to the
// right of the board): hips, which way the spine and the chest point, where
// each hand and foot goes and which way the elbows and knees bend
function key() {
  return { hip: V(), up: V(), face: V(), hand: [V(), V()], hpole: [V(), V()], foot: [V(), V()], kpole: [V(), V()], footYaw: [0, 0], footPitch: [0, 0] };
}
function blend(o, a, b, k) {
  o.hip.lerpVectors(a.hip, b.hip, k);
  o.up.lerpVectors(a.up, b.up, k).normalize();
  o.face.lerpVectors(a.face, b.face, k).normalize();
  for (let i = 0; i < 2; i++) {
    o.hand[i].lerpVectors(a.hand[i], b.hand[i], k);
    o.hpole[i].lerpVectors(a.hpole[i], b.hpole[i], k);
    o.foot[i].lerpVectors(a.foot[i], b.foot[i], k);
    o.kpole[i].lerpVectors(a.kpole[i], b.kpole[i], k);
    o.footYaw[i] = lerp(a.footYaw[i], b.footYaw[i], k);
    o.footPitch[i] = lerp(a.footPitch[i], b.footPitch[i], k);
  }
  return o;
}

const K = { prone: key(), push: key(), stand: key(), sit: key(), out: key(), tmp: key() };

// lying on the board, paddling (s: the stroke phase, p: how hard)
function proneKey(o, B, st) {
  const L = B.L;
  const dk = deckY(B, -0.1 * L);
  o.hip.set(-0.08 * L - 0.05, dk + 0.1, 0);
  const arch = 0.2 + 0.12 * st.paddle;
  o.up.set(Math.cos(arch), Math.sin(arch), 0);
  o.face.set(Math.sin(arch) * 0.6, -1, 0).normalize();
  for (let i = 0; i < 2; i++) {
    const sgn = i === 0 ? -1 : 1;
    // this arm's stroke: reach forward, pull down and back under the water,
    // swing forward over it
    const ph = (st.stroke + i * 0.5) % 1;
    const sx = o.hip.x + 0.52;
    let x, y, z;
    if (ph < 0.6) {
      const k = ph / 0.6;
      x = sx + lerp(0.5, -0.55, k);
      y = dk - 0.05 - 0.28 * Math.sin(Math.PI * k);
      z = sgn * (0.22 + 0.06 * Math.sin(Math.PI * k));
    } else {
      const k = (ph - 0.6) / 0.4;
      x = sx + lerp(-0.55, 0.5, k);
      y = dk + 0.06 + 0.14 * Math.sin(Math.PI * k);
      z = sgn * (0.34 - 0.1 * k);
    }
    // resting, the hands sit on the board by the shoulders
    const rest = 1 - st.paddle;
    o.hand[i].set(lerp(x, sx + 0.1, rest), lerp(y, dk + 0.02, rest), lerp(z, sgn * 0.2, rest));
    o.hpole[i].set(-0.3, 0.6, sgn * 1);
    // legs out behind, a little apart, a lazy kick
    o.foot[i].set(o.hip.x - 0.86, dk + 0.12 + 0.03 * Math.sin(st.t * 5 + i * 3), sgn * 0.09);
    o.kpole[i].set(0, -1, sgn * 0.2);
    o.footYaw[i] = 0;
    // (toes pointed back, soles up)
    o.footPitch[i] = -2.75;
  }
}

// the push-up of a pop-up: arms straight, chest high, knees coming through
function pushKey(o, B) {
  const L = B.L;
  const dk = deckY(B, 0);
  o.hip.set(-0.08 * L, dk + 0.42, 0);
  const a = 0.75;
  o.up.set(Math.cos(a), Math.sin(a), 0);
  o.face.set(Math.sin(a), -Math.cos(a), 0);
  for (let i = 0; i < 2; i++) {
    const sgn = i === 0 ? -1 : 1;
    o.hand[i].set(0.1 * L, dk + 0.01, sgn * 0.17);
    o.hpole[i].set(-1, 0, sgn * 0.6);
    o.foot[i].set(B.feet[i === 0 ? 1 : 0] * 0.6 - 0.15, dk + 0.1, sgn * 0.08);
    o.kpole[i].set(1, -0.4, sgn * 0.4);
    o.footYaw[i] = 0;
    o.footPitch[i] = -0.6;
  }
}

// standing: side on, knees bent, arms out (st: crouch, weight, lean, nose,
// grab, pump)
function standKey(o, B, st) {
  const nose = st.nose || 0;
  const [xb0, xf0] = B.feet;
  // (hanging ten: both feet walk up to the nose)
  const xf = lerp(xf0, B.L / 2 - 0.12, nose);
  const xb = lerp(xb0, B.L / 2 - 0.52, nose);
  const dkB = deckY(B, xb), dkF = deckY(B, xf);
  const cr = st.crouch;
  const w = st.weight;
  const hx = lerp(xb, xf, clamp(0.5 + 0.2 * w, 0.2, 0.8));
  const hy = (dkB + dkF) / 2 + lerp(0.84, 0.56, cr) - 0.05 * Math.abs(st.lean) + 0.02 * nose;
  // (the hips over the toes on a toe-side turn, back over the heels on a
  // heel-side one: the board's own bank does most of it)
  o.hip.set(hx, hy, 0.02 + 0.05 * Math.sin(st.lean));
  // the spine leans toward the way you face (+z), more in a crouch; the
  // shoulders open toward the nose
  const lean = lerp(0.22, 0.62, cr) - 0.15 * nose + 0.1 * st.lean;
  const open = 0.4 - 0.15 * w + 0.25 * nose;
  o.up.set(0.06 * w, Math.cos(lean), Math.sin(lean)).normalize();
  o.face.set(Math.sin(open), -0.15, Math.cos(open)).normalize();
  for (let i = 0; i < 2; i++) {
    const sgn = i === 0 ? -1 : 1;
    const front = i === 0;
    const fx = front ? xf : xb;
    o.foot[i].set(fx, (front ? dkF : dkB) + 0.095, front ? 0.03 : -0.01);
    o.kpole[i].set(front ? 0.4 : -0.2, 0, 1);
    o.footYaw[i] = front ? -Math.PI / 2 + 0.45 : -Math.PI / 2 - 0.05;
    o.footPitch[i] = 0;
  }
  // arms: the front one leading toward the nose, the back one out behind
  const sy = hy + 0.42 - 0.1 * cr;
  o.hand[0].set(hx + 0.55 - 0.15 * cr, sy - 0.1 - 0.15 * cr, 0.22 + 0.15 * cr);
  o.hand[1].set(hx - 0.5 + 0.1 * cr, sy - 0.25 - 0.1 * cr, 0.12 + 0.12 * cr);
  // a hard turn: the inside hand reaches down toward the face
  if (st.lean > 0.2) o.hand[0].lerp(tmp.set(hx + 0.3, hy - 0.35, 0.55), smooth(0.2, 0.9, st.lean));
  if (st.lean < -0.2) o.hand[1].lerp(tmp.set(hx - 0.55, hy - 0.2, -0.25), smooth(0.2, 0.9, -st.lean));
  // in the tube: the back hand trails in the face
  if (cr > 0.6 && st.barrel > 0.2) o.hand[1].lerp(tmp.set(hx - 0.3, hy - 0.45, 0.5), st.barrel);
  // in the air: the arms up and out, for balance
  if (st.air > 0) {
    o.hand[0].y += 0.24 * st.air;
    o.hand[0].z += 0.1 * st.air;
    o.hand[1].y += 0.3 * st.air;
    o.hand[1].x -= 0.08 * st.air;
  }
  // a grab. Indy: the back hand down to the toe-side rail between the feet,
  // the front arm thrown up. Slob: the front hand on the toe rail ahead of
  // the front foot, the back arm out behind. Double: a hand on each end
  if (st.grab > 0) {
    const rail = (x) => tmp.set(x, deckY(B, x) + 0.02, halfWidth(B, clamp(x / B.L + 0.5, 0, 1)) * 0.95);
    const gk = st.gk || 1;
    if (gk === 1) {
      o.hand[1].lerp(rail(lerp(xb, xf, 0.42)), st.grab);
      o.hand[0].lerp(tmp.set(hx + 0.42, hy + 0.62, 0.05), st.grab * 0.8);
    } else if (gk === 2) {
      o.hand[0].lerp(rail(xf + 0.2), st.grab);
      o.hand[1].lerp(tmp.set(hx - 0.62, hy + 0.5, -0.12), st.grab * 0.8);
    } else {
      o.hand[0].lerp(rail(xf + 0.16), st.grab);
      o.hand[1].lerp(rail(xb + 0.1), st.grab);
    }
  }
  // hanging ten: arms back, chest out
  if (nose > 0) {
    o.hand[0].lerp(tmp.set(hx - 0.15, sy - 0.35, -0.05), nose * 0.8);
    o.hand[1].lerp(tmp.set(hx - 0.3, sy - 0.35, 0.05), nose * 0.8);
  }
  o.hpole[0].set(0, -1, -0.5);
  o.hpole[1].set(0, -1, -0.8);
}

// sitting astride it, legs in the water
function sitKey(o, B, st) {
  const L = B.L;
  const x = -0.12 * L;
  const dk = deckY(B, x);
  o.hip.set(x, dk + 0.06, 0);
  o.up.set(-0.06, 1, 0).normalize();
  o.face.set(1, 0.05, 0).normalize();
  for (let i = 0; i < 2; i++) {
    const sgn = i === 0 ? -1 : 1;
    // hands on the board in front, or on the thighs
    o.hand[i].set(x + 0.32, dk + 0.04, sgn * 0.16);
    o.hpole[i].set(0, -0.3, sgn * 1);
    // legs either side, kicking round in circles to turn you
    const k = st.t * (1.2 + 2.5 * Math.abs(st.turn)) + i * Math.PI;
    const kick = 0.05 + 0.12 * Math.min(1, Math.abs(st.turn));
    o.foot[i].set(x + 0.28 + kick * Math.cos(k), dk - 0.58 + kick * 0.5 * Math.sin(k), sgn * 0.3);
    o.kpole[i].set(1, 0.3, sgn * 0.5);
    o.footYaw[i] = 0;
    o.footPitch[i] = -0.9;
  }
}

function applyKey(r, o, dt) {
  r.setHands(true);
  up.copy(o.up).normalize();
  // the chest faces o.face, square to the spine
  fwd.copy(o.face).addScaledVector(up, -o.face.dot(up));
  if (fwd.lengthSq() < 1e-5) fwd.set(1, 0, 0);
  fwd.normalize();
  right.crossVectors(fwd, up).normalize();
  hip.copy(o.hip);
  chest.copy(hip).addScaledVector(up, DIM.torso);
  m4.makeBasis(fwd, up, right);
  r.torso.position.copy(hip);
  r.torso.quaternion.setFromRotationMatrix(m4);
  r.head.position.copy(chest).addScaledVector(up, DIM.neck + 0.03).addScaledVector(fwd, 0.015);
  r.head.quaternion.setFromRotationMatrix(m4);
  // (lying down: the head lifts to look where you're going)
  const look = Math.max(0, -fwd.y) * 0.9;
  if (look > 0.01) {
    q1.setFromAxisAngle(tmp.set(0, 0, 1), look);
    r.head.quaternion.multiply(q1);
  }
  for (let i = 0; i < 2; i++) {
    const sgn = i === 0 ? -1 : 1;
    const arm = r.arm[i];
    sh.copy(chest).addScaledVector(right, sgn * DIM.shoulder).addScaledVector(up, -0.045);
    hand.copy(o.hand[i]);
    pole.copy(o.hpole[i]);
    r.ik(sh, hand, DIM.upper, DIM.fore, pole, el);
    dir.subVectors(hand, el).normalize();
    wrist.copy(el).addScaledVector(dir, DIM.fore);
    r.setArm(i, sh, el, wrist);
    gx.copy(dir);
    gz.copy(right).multiplyScalar(sgn < 0 ? 1 : -1);
    gz.addScaledVector(gx, -gz.dot(gx));
    if (gz.lengthSq() < 1e-4) gz.set(0, 0, sgn);
    gz.normalize();
    gy.crossVectors(gz, gx).normalize();
    gz.crossVectors(gx, gy);
    m4.makeBasis(gx, gy, gz);
    arm.hand.quaternion.setFromRotationMatrix(m4);
    arm.hand.position.copy(wrist);
  }
  for (let i = 0; i < 2; i++) {
    const sgn = i === 0 ? -1 : 1;
    const leg = r.leg[i];
    hj.copy(hip).addScaledVector(right, sgn * DIM.hip).addScaledVector(up, -0.02);
    ank.copy(o.foot[i]);
    pole.copy(o.kpole[i]);
    r.ik(hj, ank, DIM.thigh, DIM.shin, pole, kn);
    dir.subVectors(ank, kn).normalize();
    an.copy(kn).addScaledVector(dir, DIM.shin);
    r.setLeg(i, hj, kn, an);
    const yaw = o.footYaw[i];
    leg.foot.position.set(an.x + 0.06 * Math.cos(yaw), an.y - 0.045, an.z - 0.06 * Math.sin(yaw));
    leg.foot.rotation.set(0, yaw, o.footPitch[i], 'YXZ');
  }
}

// --- the whole surfer ------------------------------------------------------------
export class SurfModel {
  constructor(scene, look, board) {
    this.scene = scene;
    // (no life vest in the surf: a tight tee and boardshorts, and barefoot)
    this.rider = new Rider({ ...look, surf: true });
    scene.add(this.rider.group);
    this.boardGroup = new THREE.Group();
    scene.add(this.boardGroup);
    this.setBoard(board);
    // the leash, tail plug to back ankle
    const lg = new THREE.BufferGeometry();
    this.leashPts = new Float32Array(12 * 3);
    lg.setAttribute('position', new THREE.BufferAttribute(this.leashPts, 3));
    this.leash = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0x15181c }));
    this.leash.frustumCulled = false;
    scene.add(this.leash);
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler(0, 0, 0, 'YZX');
    this.st = { t: 0, stroke: 0, paddle: 0, crouch: 0, weight: 0, lean: 0, nose: 0, grab: 0, gk: 1, air: 0, barrel: 0, turn: 0 };
    this.popK = 0;
    this.sitK = 1;
    this.tumble = new THREE.Quaternion();
    this.boardTumble = new THREE.Quaternion();
    this.towK = 0;
    this.hl = new THREE.Vector3(); // between the hands (board frame): the tow handle
  }

  setBoard(b) {
    if (this.board) {
      this.boardGroup.remove(this.board);
      this.board.traverse((o) => o.geometry && o.geometry.dispose());
      for (const m of this.board.userData.mats) m.dispose();
    }
    this.spec = b;
    this.board = buildBoard(b);
    this.boardGroup.add(this.board);
  }

  // rs: the SurfRider
  update(dt, rs) {
    const st = this.st;
    const B = this.spec;
    st.t += dt;
    st.stroke = rs.stroke;
    st.paddle = damp(st.paddle, rs.stroking, 0.12, dt);
    st.crouch = rs.crouch;
    st.weight = rs.weight;
    const lean = rs.leanD ?? rs.lean;
    st.lean = clamp(lean, -1, 1);
    st.nose = damp(st.nose, rs.nose, 0.15, dt);
    st.grab = rs.mode === 'air' ? rs.air.grab : damp(st.grab, 0, 0.1, dt);
    if (rs.mode === 'air' && rs.air.gk) st.gk = rs.air.gk;
    st.air = damp(st.air, rs.mode === 'air' ? 1 : 0, 0.09, dt);
    st.barrel = rs.barrel;
    st.turn = rs.mode === 'sit' ? (rs._turnIn || 0) : 0;
    const m = rs.mode;
    // the board: heading, then pitch, then roll
    // (leaning down a steep face, the wall already has the board on its
    // rail: the lean adds less to what you see, and the board never rolls past
    // standing on its edge with you hanging under it)
    const bank = rs.roll - lean;
    let roll = rs.roll;
    if (m === 'ride') {
      const same = bank * lean > 0 ? smooth(0.45, 1.15, Math.abs(bank)) : 0;
      roll = clamp(bank + lean * (1 - 0.65 * same), -1.3, 1.3);
    }
    // (the heading it is seen at: see the rider's yawOff)
    const yaw = rs.drawYaw ?? rs.yaw;
    this.e.set(roll, yaw, rs.pitch, 'YZX');
    this.q.setFromEuler(this.e);
    const bg = this.boardGroup;
    const r = this.rider;
    if (m === 'wipe') {
      // the board's off on its own, flipping in the whitewater; you're under
      const W = rs.wipe;
      const k = W.t < W.hold ? 1 : 0;
      this.boardTumble.setFromAxisAngle(tmp.set(1, 0, 0), st.t * W.spin * 0.7 * k);
      bg.quaternion.copy(this.q).multiply(this.boardTumble);
      bg.position.set(rs.x + Math.cos(st.t * 1.3) * 1.6, rs.surfY + 0.05, rs.z + Math.sin(st.t * 1.1) * 1.6);
      r.sprawl(W.t, Math.max(0.15, 1 - W.t / Math.max(W.hold, 0.5)));
      this.tumble.setFromAxisAngle(tmp.set(Math.sin(st.t), 0.3, Math.cos(st.t)).normalize(), W.t * W.spin);
      r.group.quaternion.copy(this.q).multiply(this.tumble);
      r.group.position.set(rs.x, (rs.yD ?? rs.y) + 0.2, rs.z);
      this.leashFrom(bg, r);
      return;
    }
    bg.quaternion.copy(this.q);
    // (it floats with a little of it under water: a few cm, more sitting)
    const draft = m === 'sit' ? 0.07 : m === 'paddle' || m === 'lie' ? 0.04 : m === 'duck' ? 0 : 0.015;
    bg.position.set(rs.x, (rs.yD ?? rs.y) - draft, rs.z);
    // duck dive: nose first under, then up
    if (m === 'duck') {
      const u = clamp(rs.modeT / (B.duck ? 1.05 : 1.45), 0, 1);
      q1.setFromAxisAngle(tmp.set(0, 0, 1), B.duck ? -0.45 * Math.sin(Math.PI * u * 1.3) : 0);
      bg.quaternion.multiply(q1);
      if (!B.duck) {
        // a turtle roll: over you go, hanging on underneath
        q1.setFromAxisAngle(tmp.set(1, 0, 0), Math.PI * smooth(0, 0.35, u) * (1 - smooth(0.65, 1, u)));
        bg.quaternion.multiply(q1);
      }
    }
    // a flip in the air: end over end, about your middle (not the board's:
    // it goes round with you on it)
    if (m === 'air' && rs.air.flip) {
      const up0 = tmp2.set(0, 0.7, 0).applyQuaternion(bg.quaternion);
      q1.setFromAxisAngle(tmp.set(0, 0, 1), rs.air.flip);
      bg.quaternion.multiply(q1);
      bg.position.add(up0).sub(tmp.set(0, 0.7, 0).applyQuaternion(bg.quaternion));
    }
    r.group.position.copy(bg.position);
    r.group.quaternion.copy(bg.quaternion);
    // the pose, blended between sitting, lying, the push-up and standing
    // (on a tow rope: up as the rope pulls you up)
    const standing = m === 'ride' || m === 'air';
    const towing = m === 'tow';
    const pk = m === 'pop' ? clamp(rs.modeT / rs.popT, 0, 1) : towing ? rs.towUp : standing ? 1 : 0;
    this.popK = m === 'pop' || towing ? pk : damp(this.popK, standing ? 1 : 0, 0.08, dt);
    this.towK = damp(this.towK, towing ? 1 : 0, 0.1, dt);
    this.sitK = damp(this.sitK, m === 'sit' ? 1 : 0, 0.14, dt);
    proneKey(K.prone, B, st);
    const o = K.out;
    if (this.popK > 0.01) {
      pushKey(K.push, B);
      standKey(K.stand, B, st);
      const k = this.popK;
      if (k < 0.5) blend(o, K.prone, K.push, smooth(0, 0.5, k));
      else blend(o, K.push, K.stand, smooth(0.5, 1, k));
    } else blend(o, K.prone, K.prone, 0);
    if (this.sitK > 0.01) {
      sitKey(K.sit, B, st);
      blend(K.tmp, o, K.sit, this.sitK);
      blend(o, K.tmp, K.tmp, 0);
    }
    // duck dive: arms straight, pushing the rails down
    if (m === 'duck') {
      for (let i = 0; i < 2; i++) o.hand[i].set(0.12 * B.L, deckY(B, 0.12 * B.L) + 0.02, (i ? 1 : -1) * halfWidth(B, 0.62) * 0.9);
      o.hip.y += 0.06;
    }
    // hanging on to a tow rope: both hands on the handle, out in front
    // (lying, past the nose; standing, at the chest, arms toward the nose)
    if (this.towK > 0.01) {
      const L2 = B.L / 2;
      for (let i = 0; i < 2; i++) {
        const lieH = tmp.set(L2 + 0.12, deckY(B, L2) + 0.12, (i ? 1 : -1) * 0.07);
        const standH = tmp2.set(o.hip.x + 0.55, o.hip.y + 0.3, 0.16 + (i ? 0.07 : -0.05));
        lieH.lerp(standH, smooth(0.3, 1, this.popK));
        o.hand[i].lerp(lieH, this.towK);
      }
    }
    // riding, the body stays more upright than the board. On a steep face
    // the board lies with the water, banked over or pointing up it, and you
    // stand over it with your knees taking the difference: not straight out
    // from the wall (the lean of a turn is yours, and stays)
    let ax = 0, az = 0;
    if (m === 'ride' && this.popK > 0.6) {
      this.e.set(bank, yaw, rs.pitch, 'YZX');
      q1.setFromEuler(this.e).invert();
      const u = tmp2.set(0, 1, 0).applyQuaternion(q1);
      ax = clamp(0.6 * Math.atan2(u.z, u.y), -0.6, 0.6);
      az = clamp(-0.45 * Math.atan2(u.x, u.y), -0.3, 0.3);
    }
    this.upX = damp(this.upX || 0, ax, 0.12, dt);
    this.upZ = damp(this.upZ || 0, az, 0.12, dt);
    if (Math.abs(this.upX) + Math.abs(this.upZ) > 0.004) {
      q1.setFromAxisAngle(tmp.set(1, 0, 0), this.upX);
      q2.setFromAxisAngle(tmp.set(0, 0, 1), this.upZ);
      q1.premultiply(q2);
      // (about the deck under the hips; a little lower as it tips along the
      // board, so neither leg has to reach)
      piv.set(o.hip.x, deckY(B, o.hip.x) + 0.05, 0);
      hip0.copy(o.hip);
      o.hip.sub(piv).applyQuaternion(q1).multiplyScalar(1 - 0.3 * Math.abs(Math.sin(this.upZ))).add(piv);
      for (let i = 0; i < 2; i++) o.hand[i].sub(hip0).applyQuaternion(q1).add(o.hip);
      o.up.applyQuaternion(q1);
      o.face.applyQuaternion(q1);
    }
    this.hl.copy(o.hand[0]).add(o.hand[1]).multiplyScalar(0.5);
    applyKey(r, o, dt);
    this.leashFrom(bg, r);
  }

  // the leash: from the plug on the tail to the back ankle, sagging
  leashFrom(bg, r) {
    const B = this.spec;
    bg.updateMatrixWorld(true);
    r.group.updateMatrixWorld(true);
    const a = tmp.set((0.03 - 0.5) * B.L, deckY(B, (0.03 - 0.5) * B.L) + 0.01, 0).applyMatrix4(bg.matrixWorld);
    const leg = r.leg[1];
    const b = tmp2.copy(leg.foot.position).applyMatrix4(r.group.matrixWorld);
    const P = this.leashPts;
    const n = P.length / 3;
    const d = a.distanceTo(b);
    const sag = Math.max(0, 1.7 - d) * 0.35;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      P[i * 3] = lerp(a.x, b.x, u);
      P[i * 3 + 1] = lerp(a.y, b.y, u) - sag * 4 * u * (1 - u);
      P[i * 3 + 2] = lerp(a.z, b.z, u);
    }
    this.leash.geometry.attributes.position.needsUpdate = true;
  }

  setLight(k) {
    const set = (o) => {
      // (a painted board has two: its deck and its bottom)
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && 'envMapIntensity' in m) m.envMapIntensity = k;
    };
    this.rider.group.traverse(set);
    this.boardGroup.traverse(set);
  }

  // the tow handle (between your hands), in world space
  handle(out) {
    this.rider.group.updateMatrixWorld(true);
    return out.copy(this.hl).applyMatrix4(this.rider.group.matrixWorld);
  }

  // the head, in world space (for the camera)
  // first person: nothing of your own above this height is drawn (your arms
  // would be across the view), so what you see of yourself is your legs,
  // your feet and the board. y: the height (world); null: all of you again
  fpCut(y) {
    const r = this.rider;
    if (!this._cut) {
      this._cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
      this._cutMats = [r.skin && r.skin.material, r._mHand].filter(Boolean);
    }
    const on = y != null;
    if (on !== !!this._cutOn) {
      this._cutOn = on;
      for (const m of this._cutMats) {
        m.clippingPlanes = on ? [this._cut] : null;
        m.needsUpdate = true;
      }
    }
    if (on) this._cut.constant = y;
  }

  head(out) {
    this.rider.group.updateMatrixWorld(true);
    return out.copy(this.rider.head.position).applyMatrix4(this.rider.group.matrixWorld);
  }

  dispose() {
    this.rider.group.removeFromParent();
    this.rider.dispose();
    this.boardGroup.removeFromParent();
    this.board.traverse((o) => o.geometry && o.geometry.dispose());
    for (const m of this.board.userData.mats) m.dispose();
    this.leash.removeFromParent();
    this.leash.geometry.dispose();
    this.leash.material.dispose();
  }
}

// --- a tow rope ------------------------------------------------------------------
// A thin yellow line of rope from a craft to the surfer's hands: straight when
// it's pulling, sagging (and floating) when it's slack.
const RN = 20; // lengths
const RS = 5; // sides
export class Rope {
  constructor(scene) {
    const n = (RN + 1) * RS;
    this.pos = new Float32Array(n * 3);
    this.nrm = new Float32Array(n * 3);
    const idx = [];
    for (let j = 0; j < RN; j++) {
      for (let i = 0; i < RS; i++) {
        const a = j * RS + i, b = j * RS + ((i + 1) % RS);
        idx.push(a, b, a + RS, b, b + RS, a + RS);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xf2c12e, roughness: 0.75 }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.pts = [];
    for (let j = 0; j <= RN; j++) this.pts.push(new THREE.Vector3());
    scene.add(this.mesh);
  }

  // from a to b; len: the rope's length (it sags by what's spare);
  // floor(x, z): the water (slack rope floats on it)
  set(a, b, len, floor) {
    const d = a.distanceTo(b);
    const spare = Math.max(0, len - d);
    const sag = Math.min(2.5, spare * 0.45 + 0.02 * d);
    const P = this.pts;
    for (let j = 0; j <= RN; j++) {
      const u = j / RN;
      const p = P[j].lerpVectors(a, b, u);
      p.y -= sag * 4 * u * (1 - u);
      if (floor && spare > 0.3 && u > 0.05 && u < 0.95) p.y = Math.max(p.y, floor(p.x, p.z) + 0.02);
    }
    const R = 0.016;
    const T = tmp, side = tmp2, up2 = hand;
    for (let j = 0; j <= RN; j++) {
      T.subVectors(P[Math.min(RN, j + 1)], P[Math.max(0, j - 1)]).normalize();
      side.set(-T.z, 0, T.x);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      up2.crossVectors(side, T).normalize();
      for (let i = 0; i < RS; i++) {
        const a2 = (i / RS) * Math.PI * 2;
        const c = Math.cos(a2), sn = Math.sin(a2);
        const k = (j * RS + i) * 3;
        const nx = side.x * c + up2.x * sn, ny = side.y * c + up2.y * sn, nz = side.z * c + up2.z * sn;
        this.pos[k] = P[j].x + nx * R;
        this.pos[k + 1] = P[j].y + ny * R;
        this.pos[k + 2] = P[j].z + nz * R;
        this.nrm[k] = nx;
        this.nrm[k + 1] = ny;
        this.nrm[k + 2] = nz;
      }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    this.mesh.visible = true;
  }

  hide() {
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
