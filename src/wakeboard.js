// Wakeboarding: the board, the tow rope, the rider's physics and pose, and
// the tricks. Who drives the craft that tows you is in towing.js.
//
// The numbers come from the real thing:
// - a wakeboard is about 1.4 m long and 0.43 m wide at the waist, with a
//   three-stage rocker (a flat middle, the tips kicked up about 6 cm), two
//   fins at the tips and four little moulded ones by the rails, and boots
//   (bindings) a little more than shoulder width apart in a slight duck
// - the rope is 65-85 ft (20-26 m) of low-stretch line (2-3% at full load)
//   on a 15 in handle with a V bridle, pulled at 18-24 mph (29-39 km/h)
// - a wakeboard tower puts the tow point 2-3 m over the water and pulls you
//   up in the air; a ski pylon or a jet ski's tow hook is much lower
// - you carve on an edge: the board's bottom, tipped over, pushes you
//   sideways as hard as your weight times tan(edge angle). Edging away from
//   the wake loads the rope; cutting back in progressively and standing tall
//   at the wake turns all that speed into height. Flatten off too soon and
//   the rope tension (and your pop) is gone.
// - inverts: a tantrum is a heelside backflip, a backroll goes over on its
//   side (tip over tail), a raley swings the body out flat and back
// - falls: catching an edge, landing on your heels, landing short of a
//   rotation or flat from a long way up

import * as THREE from 'three';
import { Rider, DIM } from './rider.js';
import { clamp, lerp, damp, smoothstep, wrapAngle } from './util.js';

export const ROPE_LEN = 21.3; // 70 ft
export const ROPE_MIN = 15.2; // 50 ft
export const ROPE_MAX = 25.9; // 85 ft
export const TOW_SPEED = 8.94; // 20 mph (32 km/h)
export const SPEED_MIN = 5.0;
export const SPEED_MAX = 11.2; // 25 mph

const G = 9.81;
const MASS = 80; // rider and board
const ROPE_K = 2600; // N per metre of stretch (a little stretch, like poly line)
const ROPE_C = 340; // N per m/s
const LATE = 0.22; // s after leaving the wake a late press of the load still gives some spring
const FLIP_AIR = 0.85; // s of air left that a flip or a roll needs to be thrown
const SPIN_AIR = 0.5; // and a half turn of a spin
const ARM = 1500; // above this the arms give: elbows straighten, the hips get pulled over the board
const HANDLE_MAX = 2500; // more than this in the hands for a moment and it's pulled out of them
const HIP = 0.8; // the handle's height over the board

export const MODE = { RIDE: 0, AIR: 1, FALL: 2, SWIM: 3, START: 4 };
const GRABS = ['', 'INDY', 'MUTE', 'MELON', 'STALEFISH', 'NOSE GRAB', 'TAIL GRAB'];
export const GRAB_NAMES = GRABS;

const V = () => new THREE.Vector3();
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _g = V(), _h = V();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _eu = new THREE.Euler(0, 0, 0, 'YZX');
const XAX = new THREE.Vector3(1, 0, 0), YAX = new THREE.Vector3(0, 1, 0), ZAX = new THREE.Vector3(0, 0, 1);

// ---------------------------------------------------------------- the board

// the board's outline and rocker, in metres: x along it (nose +), z across
const BL = 1.41, BW = 0.43;
function halfWidth(t) {
  // t: -1 (tail) .. 1 (nose); a slight waist, then round tips
  const a = Math.abs(t);
  const w = (BW / 2) * (1 - 0.13 * a * a);
  if (a < 0.8) return w;
  const s = (a - 0.8) / 0.2;
  return w * Math.sqrt(Math.max(0, 1 - s * s * s));
}
function rocker(x) {
  // three-stage: flat through the middle, then a straight kick to each tip
  const a = Math.abs(x);
  if (a < 0.24) return 0;
  const k = a - 0.24;
  return k * 0.09 + k * k * 0.06;
}
function thick(t, z) {
  const a = Math.abs(t);
  const c = lerp(0.028, 0.011, smoothstep(0.3, 1, a));
  const w = halfWidth(t) || 1e-3;
  return c * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - (z / w) ** 2)));
}

function boardTexture(col, acc) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 320;
  const g = c.getContext('2d');
  const W = c.width, H = c.height;
  g.fillStyle = col;
  g.fillRect(0, 0, W, H);
  // a big swoosh of the accent colour, a pinstripe and a wave mark: no brand
  g.fillStyle = acc;
  g.beginPath();
  g.moveTo(0, H * 0.72);
  g.bezierCurveTo(W * 0.3, H * 0.2, W * 0.6, H * 1.1, W, H * 0.3);
  g.lineTo(W, H * 0.55);
  g.bezierCurveTo(W * 0.62, H * 1.3, W * 0.28, H * 0.45, 0, H);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(0, H * 0.62);
  g.bezierCurveTo(W * 0.3, H * 0.1, W * 0.6, H * 1.0, W, H * 0.2);
  g.stroke();
  // grip texture under the bindings (a darker band with little diamonds)
  g.fillStyle = 'rgba(0,0,0,0.28)';
  for (const cx of [W * 0.31, W * 0.69]) {
    g.fillRect(cx - 95, 18, 190, H - 36);
    g.fillStyle = 'rgba(255,255,255,0.07)';
    for (let y = 26; y < H - 30; y += 14) for (let x = cx - 88; x < cx + 88; x += 14) g.fillRect(x + ((y / 14) % 2) * 7, y, 5, 5);
    g.fillStyle = 'rgba(0,0,0,0.28)';
  }
  // insert holes
  g.fillStyle = 'rgba(20,20,22,0.9)';
  for (const cx of [W * 0.31, W * 0.69]) for (const dx of [-60, -30, 0, 30, 60]) for (const y of [H * 0.4, H * 0.6]) {
    g.beginPath();
    g.arc(cx + dx, y, 4, 0, 6.283);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function baseTexture(col, acc) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#16181c';
  g.fillRect(0, 0, 512, 160);
  // channels near the tips, and a band of colour
  g.fillStyle = acc;
  g.fillRect(0, 62, 512, 36);
  g.fillStyle = col;
  g.fillRect(0, 70, 512, 20);
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.lineWidth = 3;
  for (const x0 of [30, 400]) for (const y of [40, 120]) {
    g.beginPath();
    g.moveTo(x0, y);
    g.lineTo(x0 + 82, y);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// One binding: a high-top boot on a base plate, laced up the front. Its
// frame: x toes, y up, z the foot's right; the ankle at (0, 0.1, 0).
function bootGeo(parts, mat, col, acc) {
  const add = (g, m) => {
    parts.push([g, m]);
    return g;
  };
  add(new THREE.BoxGeometry(0.3, 0.02, 0.125).translate(0.01, 0.01, 0), mat.plate);
  const toe = new THREE.CapsuleGeometry(0.052, 0.16, 6, 14);
  toe.rotateZ(Math.PI / 2);
  toe.scale(1, 0.8, 1.05);
  toe.translate(0.03, 0.065, 0);
  add(toe, mat.boot);
  const cuff = new THREE.CylinderGeometry(0.058, 0.068, 0.2, 16, 1, true);
  cuff.rotateZ(-0.12);
  cuff.translate(-0.045, 0.14, 0);
  add(cuff, mat.boot);
  const tongue = new THREE.BoxGeometry(0.03, 0.17, 0.07);
  tongue.rotateZ(-0.35);
  tongue.translate(0.035, 0.13, 0);
  add(tongue, mat.acc);
  for (let k = 0; k < 4; k++) {
    const lace = new THREE.BoxGeometry(0.012, 0.006, 0.08);
    lace.rotateZ(-0.35);
    lace.translate(0.05 - k * 0.012, 0.075 + k * 0.035, 0);
    add(lace, mat.lace);
  }
  const heel = new THREE.TorusGeometry(0.03, 0.007, 6, 12, Math.PI);
  heel.rotateY(Math.PI / 2);
  heel.translate(-0.1, 0.22, 0);
  add(heel, mat.acc);
  void col;
  void acc;
}

// the board with its fins and bindings: x to the nose, y up, z the toe side
export function makeBoard(look = {}) {
  const col = look.board || '#1d6fe0';
  const acc = look.boardAcc || '#ffcf1a';
  const g = new THREE.Group();
  const NX = 44, NZ = 10;
  const pos = [], uv = [], idx = [];
  // top and bottom skins, then the rail between them
  const vert = (x, y, z, u, v) => {
    pos.push(x, y, z);
    uv.push(u, v);
    return pos.length / 3 - 1;
  };
  const grid = (top) => {
    const base = pos.length / 3;
    for (let i = 0; i <= NX; i++) {
      const t = (i / NX) * 2 - 1;
      const x = (t * BL) / 2;
      const w = halfWidth(t);
      for (let j = 0; j <= NZ; j++) {
        const s = (j / NZ) * 2 - 1;
        const z = s * w;
        const y = rocker(x) + (top ? thick(t, z) : 0) - (top ? 0 : 0.003 * (1 - s * s));
        vert(x, y, z, i / NX, j / NZ);
      }
    }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const a = base + i * (NZ + 1) + j, b = a + NZ + 1;
      if (top) idx.push(a, a + 1, b, b, a + 1, b + 1);
      else idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    return base;
  };
  const topB = grid(true);
  const botB = grid(false);
  const geoTop = new THREE.BufferGeometry();
  geoTop.setAttribute('position', new THREE.Float32BufferAttribute(pos.slice(0, (botB) * 3), 3));
  geoTop.setAttribute('uv', new THREE.Float32BufferAttribute(uv.slice(0, botB * 2), 2));
  geoTop.setIndex(idx.slice(0, NX * NZ * 6));
  geoTop.computeVertexNormals();
  const geoBot = new THREE.BufferGeometry();
  geoBot.setAttribute('position', new THREE.Float32BufferAttribute(pos.slice(botB * 3), 3));
  geoBot.setAttribute('uv', new THREE.Float32BufferAttribute(uv.slice(botB * 2), 2));
  geoBot.setIndex(idx.slice(NX * NZ * 6).map((k) => k - botB));
  geoBot.computeVertexNormals();
  // the rail: round the outline, joining the two skins
  const rp = [], ri = [];
  const ring = [];
  for (let i = 0; i <= NX; i++) ring.push([i, 0]);
  for (let i = NX; i >= 0; i--) ring.push([i, NZ]);
  for (let k = 0; k < ring.length; k++) {
    const [i, j] = ring[k];
    const o = (i * (NZ + 1) + j) * 3;
    rp.push(pos[topB * 3 + o], pos[topB * 3 + o + 1], pos[topB * 3 + o + 2]);
    rp.push(pos[botB * 3 + o], pos[botB * 3 + o + 1], pos[botB * 3 + o + 2]);
  }
  for (let k = 0; k < ring.length; k++) {
    const a = k * 2, b = ((k + 1) % ring.length) * 2;
    ri.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geoRail = new THREE.BufferGeometry();
  geoRail.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  geoRail.setIndex(ri);
  geoRail.computeVertexNormals();
  const mTop = new THREE.MeshPhysicalMaterial({ map: boardTexture(col, acc), roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const mBot = new THREE.MeshPhysicalMaterial({ map: baseTexture(col, acc), roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const mRail = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5 });
  const meshes = [new THREE.Mesh(geoTop, mTop), new THREE.Mesh(geoBot, mBot), new THREE.Mesh(geoRail, mRail)];
  // fins: a removable one at each tip, four little moulded ones by the rails
  const mFin = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.6 });
  const fin = (len, ht, x, z, yaw) => {
    const s = new THREE.Shape();
    s.moveTo(-len / 2, 0);
    s.lineTo(len / 2, 0);
    s.quadraticCurveTo(len * 0.1, -ht * 0.2, -len * 0.42, -ht);
    s.lineTo(-len / 2, 0);
    const f = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false });
    f.translate(0, 0, -0.003);
    if (x < 0) f.rotateY(Math.PI);
    f.rotateY(yaw);
    f.translate(x, rocker(x) + 0.001, z);
    const m = new THREE.Mesh(f, mFin);
    meshes.push(m);
  };
  fin(0.1, 0.034, 0.6, 0, 0);
  fin(0.1, 0.034, -0.6, 0, 0);
  for (const sx of [1, -1]) for (const sz of [1, -1]) fin(0.07, 0.014, sx * 0.44, sz * 0.13, sz * sx * 0.08);
  for (const m of meshes) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  // the bindings: boots angled a little out (duck), front foot at the nose
  const mat = {
    plate: new THREE.MeshStandardMaterial({ color: 0x0f1012, roughness: 0.7 }),
    boot: new THREE.MeshPhysicalMaterial({ color: look.boot ?? 0x1b1d21, roughness: 0.55, sheen: 0.3, sheenColor: new THREE.Color(0xffffff) }),
    acc: new THREE.MeshStandardMaterial({ color: new THREE.Color(acc), roughness: 0.5 }),
    lace: new THREE.MeshStandardMaterial({ color: 0xe9eaec, roughness: 0.8 }),
  };
  const boots = [];
  for (const [x, ang] of [[0.27, 0.21], [-0.27, -0.21]]) {
    const b = new THREE.Group();
    const parts = [];
    bootGeo(parts, mat, col, acc);
    for (const [geo, m] of parts) {
      const mm = new THREE.Mesh(geo, m);
      mm.castShadow = true;
      b.add(mm);
    }
    // the boot's toes point at the toe side (+z); turned out a little
    b.rotation.y = -Math.PI / 2 + ang;
    b.position.set(x, rocker(x) + thick(x / (BL / 2), 0), 0);
    g.add(b);
    boots.push(b);
  }
  g.userData.dispose = () => {
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    for (const m of [mTop, mBot, mRail, mFin, ...Object.values(mat)]) {
      if (m.map) m.map.dispose();
      m.dispose();
    }
  };
  return g;
}

// ----------------------------------------------------------------- the rope

// The line from the tow point to the handle: a chain of points that sags
// and floats when it's slack and pulls straight under load. Drawn as a thin
// strip that always faces the camera (6 mm of rope is less than a pixel a
// few metres away). The handle: a 15 in foam bar on a V bridle.
const NR = 30;
export class TowRope {
  constructor(scene, color = 0xffd21f) {
    this.n = NR;
    this.p = new Float32Array(NR * 3);
    this.o = new Float32Array(NR * 3);
    this.len = ROPE_LEN;
    this.ready = false;
    const geo = new THREE.BufferGeometry();
    this.vp = new Float32Array(NR * 2 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.vp, 3));
    const ix = [];
    for (let i = 0; i < NR - 1; i++) {
      const a = i * 2;
      ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    geo.setIndex(ix);
    this.mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: true });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    // the handle: bar, end caps and the bridle
    const h = new THREE.Group();
    const foam = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.38, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.85 }));
    h.add(foam);
    const capM = new THREE.MeshStandardMaterial({ color: color, roughness: 0.5 });
    for (const z of [-0.2, 0.2]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.025, 12).rotateX(Math.PI / 2), capM);
      cap.position.z = z;
      h.add(cap);
    }
    const bri = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -0.2), new THREE.Vector3(0.5, 0, 0), new THREE.Vector3(0, 0, 0.2), new THREE.Vector3(0.5, 0, 0)]);
    const bl = new THREE.LineSegments(bri, new THREE.LineBasicMaterial({ color }));
    h.add(bl);
    // (a little float where the bridle meets the line)
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.12, 10).rotateZ(Math.PI / 2), capM);
    fl.position.x = 0.56;
    h.add(fl);
    for (const c of h.children) c.castShadow = true;
    this.handle = h;
    scene.add(h);
    this.held = false;
    this.slack = 1;
  }

  // start it lying straight from a to b
  lay(a, b) {
    for (let i = 0; i < NR; i++) {
      const t = i / (NR - 1);
      for (let k = 0; k < 3; k++) this.p[i * 3 + k] = this.o[i * 3 + k] = lerp(a.getComponent(k), b.getComponent(k), t);
    }
    this.ready = true;
  }

  // a: the tow point; b: where the hands are (null if no one holds it);
  // kick: a velocity to throw the free end with (the snap back when it's let go)
  update(dt, a, b, water, kick) {
    const p = this.p, o = this.o;
    if (!this.ready) this.lay(a, b || a);
    const seg = this.len / (NR - 1);
    const last = (NR - 1) * 3;
    this.held = !!b;
    if (kick) {
      // the free end leaps back towards the boat
      o[last] -= kick.x * dt;
      o[last + 1] -= kick.y * dt;
      o[last + 2] -= kick.z * dt;
    }
    const taut = b ? a.distanceTo(b) >= this.len * 0.985 : false;
    this.slack = b ? clamp(1 - a.distanceTo(b) / this.len, 0, 1) : 1;
    if (taut) {
      // under load it's a straight line (the sag of a few grams a metre
      // under hundreds of newtons is millimetres)
      for (let i = 0; i < NR; i++) {
        const t = i / (NR - 1);
        for (let k = 0; k < 3; k++) {
          const v = lerp(a.getComponent(k), b.getComponent(k), t);
          o[i * 3 + k] = p[i * 3 + k];
          p[i * 3 + k] = v;
        }
      }
    } else {
      const h2 = dt * dt;
      for (let i = 1; i < NR; i++) {
        const j = i * 3;
        const x = p[j], y = p[j + 1], z = p[j + 2];
        const w = water(x, z);
        const wet = y < w + 0.02;
        // floats (and drags) on the water; swings in the air
        const keep = wet ? 0.86 : 0.995;
        let nx = x + (x - o[j]) * keep;
        let ny = y + (y - o[j + 1]) * (wet ? 0.5 : 0.995) - G * h2 * (wet ? 0.2 : 1);
        let nz = z + (z - o[j + 2]) * keep;
        if (ny < w - 0.01) ny = w - 0.01;
        o[j] = x;
        o[j + 1] = y;
        o[j + 2] = z;
        p[j] = nx;
        p[j + 1] = ny;
        p[j + 2] = nz;
      }
      p[0] = a.x;
      p[1] = a.y;
      p[2] = a.z;
      if (b) {
        p[last] = b.x;
        p[last + 1] = b.y;
        p[last + 2] = b.z;
      }
      for (let it = 0; it < 14; it++) {
        for (let i = 0; i < NR - 1; i++) {
          const j = i * 3, k = j + 3;
          const dx = p[k] - p[j], dy = p[k + 1] - p[j + 1], dz = p[k + 2] - p[j + 2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
          if (d <= seg) continue; // (a rope only pulls)
          const f = (d - seg) / d;
          const wa = i === 0 ? 0 : 0.5;
          const wb = i + 1 === NR - 1 && b ? 0 : 0.5;
          const s = wa + wb || 1;
          p[j] += dx * f * (wa / s);
          p[j + 1] += dy * f * (wa / s);
          p[j + 2] += dz * f * (wa / s);
          p[k] -= dx * f * (wb / s);
          p[k + 1] -= dy * f * (wb / s);
          p[k + 2] -= dz * f * (wb / s);
        }
      }
    }
  }

  // the end of the line (where the bridle joins it)
  end(out) {
    const j = (NR - 1) * 3;
    return out.set(this.p[j], this.p[j + 1], this.p[j + 2]);
  }

  // how close the line comes to (x, z): for picking it up in the water
  nearest(x, z, out) {
    let best = 1e9;
    for (let i = NR - 6; i < NR; i++) {
      const j = i * 3;
      const d = Math.hypot(this.p[j] - x, this.p[j + 2] - z);
      if (d < best) {
        best = d;
        if (out) out.set(this.p[j], this.p[j + 1], this.p[j + 2]);
      }
    }
    return best;
  }

  // the strip, facing the camera; the handle on the end. grip: the bar's
  // middle and its axis when it's in someone's hands
  draw(cam, grip, gripAx) {
    const p = this.p, vp = this.vp;
    const cp = cam.position;
    for (let i = 0; i < NR; i++) {
      const j = i * 3;
      const a = Math.max(0, i - 1) * 3, b = Math.min(NR - 1, i + 1) * 3;
      _a.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
      _b.set(p[j] - cp.x, p[j + 1] - cp.y, p[j + 2] - cp.z);
      const dist = _b.length();
      _c.crossVectors(_a, _b);
      if (_c.lengthSq() < 1e-10) _c.set(0, 1, 0);
      _c.normalize().multiplyScalar(clamp(dist * 0.0016, 0.007, 0.09));
      vp[i * 6] = p[j] + _c.x;
      vp[i * 6 + 1] = p[j + 1] + _c.y;
      vp[i * 6 + 2] = p[j + 2] + _c.z;
      vp[i * 6 + 3] = p[j] - _c.x;
      vp[i * 6 + 4] = p[j + 1] - _c.y;
      vp[i * 6 + 5] = p[j + 2] - _c.z;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    // the handle: in the hands, or trailing off the end of the line
    const h = this.handle;
    const e = this.end(_d);
    const j2 = (NR - 2) * 3;
    _e.set(p[j2] - e.x, p[j2 + 1] - e.y, p[j2 + 2] - e.z).normalize(); // back up the line
    if (grip) {
      h.position.copy(grip);
      _f.copy(gripAx);
    } else {
      h.position.copy(e).addScaledVector(_e, -0.56);
      _f.crossVectors(_e, YAX);
      if (_f.lengthSq() < 1e-6) _f.set(0, 0, 1);
    }
    _f.normalize();
    // the handle's frame: x up the line to the bridle, z along the bar
    _g.copy(_e);
    _g.addScaledVector(_f, -_g.dot(_f)).normalize();
    _h.crossVectors(_g, _f);
    _m.makeBasis(_g, _h.negate(), _f);
    h.quaternion.setFromRotationMatrix(_m);
    h.visible = true;
  }

  setVisible(v) {
    this.mesh.visible = v;
    this.handle.visible = v;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.handle.removeFromParent();
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.handle.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
}

// ------------------------------------------------------- the rider's physics

// A point mass for the rider and board, on the water or in the air, pulled
// by the rope. On the water: the board follows the surface (wake and waves
// included), the edge pushes sideways, the fins stop it skidding and the
// water drags it back. In the air: gravity, the rope, and spins, flips and
// rolls you throw.
export class Boarder {
  constructor() {
    this.pos = V();
    this.vel = V();
    this.q = new THREE.Quaternion();
    this.yaw = 0; // the nose's heading: forward = (cos, 0, -sin)
    this.edge = 0; // + toe edge down
    this.pitch = 0;
    this.sw = 1; // +1 riding forward, -1 switch (tail first)
    this.mode = MODE.START;
    this.modeT = 0;
    this.hold = true;
    this.tension = 0;
    this.load = 0; // crouched, loading the line (0..1)
    this.charge = 0;
    this.rise = 0; // deep-water start: 0 sitting .. 1 up
    this.vys = 0; // how fast the surface under the board is rising
    this.aSurf = 0;
    this.eS = 0; // the water's slope across the board
    this.handle = V();
    this.ropeDir = V(1, 0, 0);
    this.air = null;
    this.events = [];
    this.fallKind = 0;
    this.fallQ0 = new THREE.Quaternion();
    this.fallAx = V(1, 0, 0);
    this.grab = 0;
    this.grabT = 0;
    this.yankT = 0;
    this.slowT = 0;
    this._s = {};
    this._s1 = {};
    this.spinW = 0;
    this.flipW = 0;
    this.rollW = 0;
  }

  // in the water, ready for a deep-water start, holding the handle
  reset(x, y, z, yaw) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.edge = 0;
    this.sw = 1;
    this.setMode(MODE.START);
    this.hold = true;
    this.rise = 0;
    this.charge = 0;
    this.keep = 0;
    this.loadT = 0;
    this.wasLoad = false;
    this.load = 0;
    this.air = null;
    this.grab = 0;
  }

  setMode(m) {
    this.mode = m;
    this.modeT = 0;
  }

  speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  // the board's axes: f along it (nose), u its top, r across (toe side)
  axes(f, u, r) {
    f.set(1, 0, 0).applyQuaternion(this.q);
    u.set(0, 1, 0).applyQuaternion(this.q);
    r.set(0, 0, 1).applyQuaternion(this.q);
  }

  // let go of the handle (or have it pulled out of your hands)
  letGo(why) {
    if (!this.hold) return;
    this.hold = false;
    this.events.push({ type: 'letgo', why, tension: this.tension });
    this.tension = 0;
    this.charge = 0;
  }

  // grab the line again (it came within reach in the water)
  takeHandle() {
    this.hold = true;
    this.rise = 0;
    if (this.mode === MODE.SWIM) this.setMode(MODE.START);
    this.events.push({ type: 'take' });
  }

  // the rope's pull on the hands (N, towards the tow point)
  rope(E) {
    _a.copy(E.tow).sub(this.handle);
    const d = _a.length() || 1e-6;
    _a.divideScalar(d);
    this.ropeDir.copy(_a);
    if (!this.hold || !E.towing) {
      this.tension = 0;
      return _b.set(0, 0, 0);
    }
    const stretch = d - E.ropeLen;
    let T = 0;
    if (stretch > 0) {
      const vrel = _c.copy(E.towV).sub(this.vel).dot(_a);
      T = Math.max(0, ROPE_K * stretch + ROPE_C * clamp(vrel, -4, 6));
    }
    // a slack line snapping tight is soaked up by the arms and legs, so past
    // ARM the pull grows much more slowly than the stretch
    this.tension = Math.min(T > ARM ? ARM + (T - ARM) * 0.35 : T, 4000);
    return _b.copy(_a).multiplyScalar(this.tension);
  }

  // E: { tow, towV, towing, ropeLen, sample(x, z, out), ground(x, z), towYaw }
  // I: { steer -1..1, load bool, flip -1..1 (+ back), roll -1..1 (+ back),
  //      grab 0..6, spin -1..1 }
  step(h, E, I) {
    this.modeT += h;
    // where the hands (the handle) are
    // (in the air the handle stays tucked in at the hip while the board goes
    // round you in a flip or a roll, so leave those out)
    _f.set(0, 1, 0).applyQuaternion(this.mode === MODE.AIR && this.air ? this.air.q0 : this.q);
    if (this.mode === MODE.START || this.mode === MODE.SWIM) this.handle.copy(this.pos).addScaledVector(this.ropeDir, 0.45).y += 0.1;
    else this.handle.copy(this.pos).addScaledVector(_f, HIP).addScaledVector(this.ropeDir, 0.3);
    const F = this.rope(E);
    // pulled out of your hands
    if (this.hold && this.tension > HANDLE_MAX * (this.grip || 1)) {
      this.yankT += h;
      if (this.yankT > 0.2) this.letGo('yanked');
    } else this.yankT = 0;
    switch (this.mode) {
      case MODE.RIDE:
        return this.stepRide(h, E, I, F);
      case MODE.AIR:
        return this.stepAir(h, E, I, F);
      case MODE.FALL:
        return this.stepFall(h, E, F);
      case MODE.SWIM:
        return this.stepSwim(h, E, F);
      case MODE.START:
        return this.stepStart(h, E, I, F);
    }
  }

  // ---- on the water ----
  stepRide(h, E, I, F) {
    const m = MASS;
    const S = E.sample(this.pos.x, this.pos.z, this._s);
    // velocity through the water (a breaking wave carries the water along)
    const ux = S.ux || 0, uz = S.uz || 0;
    const rvx = this.vel.x - ux, rvz = this.vel.z - uz;
    const sp = Math.hypot(rvx, rvz);
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    const rx = -fz, rz = fx; // (sin, cos): the toe side
    const plan = smoothstep(1.2, 4.5, sp);
    // the edge you're on: toeside is harder to hold over than heelside
    const want = clamp(this.sw * (I.steer || 0), -1, 1);
    // (crouched: holding the load, or keeping it for the wake just ahead)
    const load = I.load || this.keep > 0 ? 1 : 0;
    this.load = damp(this.load, load, 0.12, h);
    let eT = want >= 0 ? want * 0.8 : want * 1.0;
    eT *= (1 + 0.2 * this.load) * smoothstep(1.5, 5.5, sp);
    // right out wide the line pulls you sideways more than along: there is
    // no edging any further out than that (you would only stall out there)
    if (this.hold && E.towYaw !== undefined && E.ropeLen) {
      const lat = (this.pos.x - E.tow.x) * Math.sin(E.towYaw) + (this.pos.z - E.tow.z) * Math.cos(E.towYaw);
      const wide = smoothstep(0.58, 0.78, Math.abs(lat) / E.ropeLen);
      const outK = (rx * Math.sin(E.towYaw) + rz * Math.cos(E.towYaw)) * lat; // + : the toe side is the way out
      if (wide > 0 && eT * outK > 0) eT *= 1 - wide;
      // The beach or a shoal close by on the outside: you come off the edge
      // that is taking you onto it and lean back in towards the boat. (The
      // driver keeps to open water, but out wide you can find the shallows
      // it went past.)
      // (the side you are on, or are heading for)
      const nx = Math.sin(E.towYaw), nz = Math.cos(E.towYaw);
      const vl = (this.vel.x - E.towV.x) * nx + (this.vel.z - E.towV.z) * nz;
      const sg = Math.sign(lat + 0.8 * vl) || 1;
      const lx = this.pos.x + this.vel.x * 0.6, lz = this.pos.z + this.vel.z * 0.6;
      const shore = E.ground(lx + nx * sg * 3, lz + nz * sg * 3) > S.h - 0.9 ? 1 : E.ground(lx + nx * sg * 6, lz + nz * sg * 6) > S.h - 0.9 ? 0.6 : 0;
      this.shore = shore;
      if (shore > 0 && plan > 0.3) {
        const toeOut = (rx * nx + rz * nz) * sg; // + : the toe side faces the shallows
        const inE = -Math.sign(toeOut || 1) * 0.75 * shore; // the edge that takes you away from them
        if (eT * toeOut > 0 || Math.abs(eT) < Math.abs(inE)) eT = inE;
      }
    }
    this.edge += clamp(eT - this.edge, -3.0 * h, 3.0 * h);
    // more pull than you can lean against stands you up off your edge, so
    // the board slides in towards the boat instead of the line getting tighter
    const over = smoothstep(1300, 2300, this.tension);
    if (over > 0) this.edge *= 1 - Math.min(1, over * 6 * h);
    // the load in your legs: a tap is a start, full in under half a second;
    // held for seconds on end they tire, and it is worth a bit less
    if (I.load) {
      if (!this.loadT) this.charge = Math.max(this.charge, 0.3);
      this.loadT = (this.loadT || 0) + h;
      const top = 1 - 0.35 * smoothstep(1.8, 3.4, this.loadT);
      this.charge = this.charge > top ? Math.max(top, this.charge - 0.4 * h) : Math.min(top, this.charge + h / 0.45);
    } else this.loadT = 0;
    // support: what holds you up on the water (less with the rope lifting you)
    const Nv = Math.max(0, m * (G + this.aSurf) - F.y);
    const tanE = Math.tan(clamp(this.edge, -1.15, 1.15));
    const Fe = Nv * tanE * plan;
    const vs = rvx * rx + rvz * rz;
    const vf = rvx * fx + rvz * fz;
    const ks = (1.4 + 4.2 * (1 - smoothstep(0, 0.45, Math.abs(this.edge)))) * (0.3 + 0.7 * plan);
    const Fs = -m * ks * vs;
    // drag: the water, more crouched over and edged hard; a skid is slow
    const skid = smoothstep(0.35, 1.1, Math.atan2(Math.abs(vs), Math.abs(vf) + 0.1));
    let D = m * (1.0 + 0.021 * sp * sp) * (1 + 0.3 * this.load) + 0.2 * Math.abs(Fe) + m * 5 * skid;
    if (sp < 0.05) D = 0;
    const dx = sp > 0.05 ? -rvx / sp : 0, dz = sp > 0.05 ? -rvz / sp : 0;
    // the support leans with the surface: down the face of a wave or a wake
    const ax = (F.x + (Fe + Fs) * rx + D * dx + Nv * S.nx * 0.85) / m;
    const az = (F.z + (Fe + Fs) * rz + D * dz + Nv * S.nz * 0.85) / m;
    this.vel.x += ax * h;
    this.vel.z += az * h;
    this.pos.x += this.vel.x * h;
    this.pos.z += this.vel.z * h;
    // the board points where it's going (the fins see to that)
    const nsp = Math.hypot(this.vel.x - ux, this.vel.z - uz);
    if (nsp > 0.8) {
      const travel = Math.atan2(-(this.vel.z - uz), this.vel.x - ux);
      const tgt = this.sw > 0 ? travel : travel + Math.PI;
      this.yaw += wrapAngle(tgt - this.yaw) * (1 - Math.exp(-h * 11));
    }
    // follow the surface up and down, unless it drops away faster than you
    // can fall (off the top of a wake): then you fly
    const S1 = E.sample(this.pos.x, this.pos.z, this._s1);
    // (how fast the water under you is rising, going over it: no steeper a
    // ramp than about 40 degrees, even where two wakes pile up)
    const vys1 = clamp(S1.vy - S1.nx * this.vel.x - S1.nz * this.vel.z, -15, 0.85 * sp + 1);
    const gEff = G - F.y / m;
    // pop: stand tall as you let go of the charge
    // how hard: the charge you built, standing tall up the wake's face, the
    // edge you held into it and the pull on the line
    // (generous: a full load let go at the top is a second and more of air
    // behind any ski or boat, room for a flip)
    const popV = (c, lip) => {
      const edgeK = 0.6 + 0.4 * smoothstep(0.15, 0.6, Math.abs(this.edge));
      const pullK = 0.8 + 0.4 * smoothstep(150, 900, this.tension);
      return (1.1 + 1.9 * c + 1.3 * c * lip) * edgeK * pullK;
    };
    // how hard you are cutting across behind the boat (0..1)
    let cut = 0;
    if (E.towYaw !== undefined) cut = smoothstep(3.5, 8.5, Math.abs(this.across(E).vl));
    // No timing to get right: the wake is what springs you.
    // - Cut in hard at it and you fly off the top, load or no load.
    // - Hold the load (or just press it) any time in the second before the
    //   wake and you go a lot higher: your legs keep it till the top.
    // - Let the load go on flat water with no wake coming and it's a hop.
    const loaded = this.charge > 0.05 && plan > 0.5;
    // (the rise is easing off: the steepest of the face is right behind you)
    const peak = vys1 < this.vys - 1e-3;
    let hop = false;
    if (I.load) this.keep = 0;
    else if (loaded && !(this.keep > 0)) {
      if (this.wasLoad && (vys1 > 0.3 || this.wakeAhead(E, 1.7, 9) || this.faceAhead(E, S1.h))) this.keep = 2;
      else if (this.wasLoad) hop = true;
      else this.charge = 0; // (kept it, and no wake came: stand up again)
    } else if (!loaded) this.keep = 0;
    if (this.keep > 0) this.keep -= h;
    this.wasLoad = !!I.load;
    const c = loaded ? this.charge : 0;
    // (coming in at the tow craft's wake, it is the wake you spring off: not
    // a bit of chop on the way to it)
    // (nor the little crests that run inside the V, down the middle)
    let onWake = false, inV = false;
    if (E.wakeAt && E.wakeTop > 0.02) {
      const ac = this.across(E);
      const off = Math.abs(ac.lat) - ac.half;
      onWake = off > -1.3 && off < 2.6 && E.wakeAt(this.pos.x, this.pos.z) > 0.3 * E.wakeTop;
      inV = off <= -1.3;
    }
    const able = plan > 0.5 && (c > 0 || cut > 0.2) && (onWake || !(inV || this.wakeAhead(E, 1.7, 9)));
    const free = this.vel.y - gEff * h;
    const thrown = free > vys1 + 0.02 && this.vel.y > 1.1 && plan > 0.3;
    if (hop || (able && ((peak && this.vys > (c > 0 ? 0.5 : 0.8)) || thrown))) {
      const up = Math.max(vys1, this.vys, 0);
      const lip = clamp(up / 2.5, 0, 1);
      const eff = hop ? 0.75 * c : Math.min(1, 0.5 * cut + 0.75 * c);
      this.events.push({ type: 'pop', lip, charge: c, cut, held: !!I.load, hop });
      this.charge = 0;
      this.keep = 0;
      this.vel.y = Math.max(this.vel.y, up) + popV(eff, lip);
      this.takeOff(E, S1, true, c > 0.05);
      return;
    }
    if (thrown) {
      this.vel.y = free;
      this.takeOff(E, S1, false);
      return;
    }
    this.aSurf = clamp((vys1 - this.vys) / h, -G, 3 * G);
    this.vys = vys1;
    this.vel.y = vys1;
    this.pos.y = S1.h;
    // nose up a few degrees as it planes, and with the slope
    const slope = -(S1.nx * fx + S1.nz * fz);
    this.pitch = damp(this.pitch, Math.atan(slope) + 0.07 * plan + 0.25 * (1 - plan), 0.06, h);
    // the board lies on the water: tilted with the slope across it too
    this.eS = damp(this.eS, Math.atan(S1.nx * rx + S1.nz * rz), 0.05, h);
    _eu.set(this.edge + this.eS, this.yaw, this.pitch, 'YZX');
    this.q.setFromEuler(_eu);
    // ran out of water: aground
    if (E.ground(this.pos.x, this.pos.z) > S1.h - 0.12) return this.fall(3, 'AGROUND');
    // too slow to stay up: you sink (sooner with no rope to hold you up)
    if (sp < (this.hold ? 1.8 : 4)) {
      this.slowT += h;
      if (this.slowT > 0.5) this.sink();
    } else this.slowT = 0;
  }

  // a wake's face (or any rise worth springing off) within the next third
  // of a second, the way you are going?
  faceAhead(E, h0) {
    const s = this._s2 || (this._s2 = {});
    for (let k = 1; k <= 6; k++) {
      const t = 0.06 * k;
      if (E.sample(this.pos.x + this.vel.x * t, this.pos.z + this.vel.z * t, s).h - h0 > 0.1) return true;
    }
    return false;
  }

  // will you be at one of the tow craft's two wakes within secs (or are you
  // within reach metres of it), the way you are cutting across?
  wakeAhead(E, secs, reach = 0) {
    if (E.towYaw === undefined) return false;
    const { lat, vl, half } = this.across(E);
    if (!half || Math.abs(vl) < 1) return false;
    for (const c of [half, -half]) {
      const t = (c - lat) / vl;
      if (t > 0 && (t < secs || Math.abs(c - lat) < reach)) return true;
    }
    return false;
  }

  sink() {
    this.setMode(MODE.SWIM);
    this.fallQ0.copy(this.q);
    this.events.push({ type: 'sink' });
    // (you let go as you go down, or the boat drags you)
    this.letGo('sink');
  }

  takeOff(E, S1, popped, loaded) {
    this.setMode(MODE.AIR);
    this.pos.y = Math.max(this.pos.y, S1.h);
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    // which side of the wake you're on, and which edge you came off
    const side = E.towYaw !== undefined ? this.lat(E) : 0;
    this.air = {
      q0: this.q.clone(),
      yaw0: this.yaw, e: this.edge + this.eS, p: this.pitch,
      spin: 0, flip: 0, roll: 0,
      t: 0, y0: this.pos.y, maxH: 0,
      edge: this.edge, sw: this.sw,
      side, popped,
      // (loaded: you put your legs into it, not only the cut)
      loaded: !!loaded,
      grabs: new Float32Array(GRABS.length),
      flipMax: 0, rollMax: 0,
      // the turns you have thrown: where each is going (it gets there)
      spinT: 0, flipT: 0, rollT: 0, spinGo: false,
      f0: new THREE.Vector3(fx, 0, fz),
    };
    this.spinW = this.flipW = this.rollW = 0;
    this.charge = 0;
    this.keep = 0;
    this.events.push({ type: 'takeoff', popped });
  }

  // how far out to the side of the tow craft's track you are (m; + its right)
  lat(E) {
    return this.across(E).lat;
  }

  // Where you are across the tow craft's wake: lat (m out to the side of its
  // track, + its right), vl (how fast you are crossing, + to its right) and
  // half (how far out the crest of its wake is here). Along the path its
  // wake lies on (so it holds round a turn); behind a craft with no wake to
  // measure, straight back from it.
  across(E) {
    const o = this._ac || (this._ac = { lat: 0, vl: 0, half: 0, nx: 0, nz: 1, d: 0 });
    if (E.across && E.across(this.pos.x, this.pos.z, o)) o.vl = this.vel.x * o.nx + this.vel.z * o.nz;
    else {
      const hx = Math.cos(E.towYaw || 0), hz = -Math.sin(E.towYaw || 0);
      o.nx = -hz;
      o.nz = hx;
      o.lat = (this.pos.x - E.tow.x) * o.nx + (this.pos.z - E.tow.z) * o.nz;
      o.vl = (this.vel.x - E.towV.x) * o.nx + (this.vel.z - E.towV.z) * o.nz;
      o.half = E.wakeHalf || 0;
    }
    return o;
  }

  // ---- in the air ----
  stepAir(h, E, I, F) {
    const m = MASS;
    const A = this.air;
    A.t += h;
    const sp = this.vel.length();
    const drag = 0.004 * sp; // (per kg, the rider's body in the wind)
    this.vel.x += (F.x / m - drag * this.vel.x) * h;
    this.vel.y += (F.y / m - G - drag * this.vel.y) * h;
    this.vel.z += (F.z / m - drag * this.vel.z) * h;
    this.pos.addScaledVector(this.vel, h);
    A.maxH = Math.max(A.maxH, this.pos.y - A.y0);
    // the load pressed a moment late, just off the top: still some spring
    if (I.load && !A.loaded && A.t < LATE) {
      this.vel.y += 2.0 * (1 - A.t / LATE);
      A.popped = A.loaded = true;
      this.events.push({ type: 'pop', lip: 0, charge: 0.5, late: true });
    }
    // how long till you are back on the water (as things stand)
    const S = E.sample(this.pos.x, this.pos.z, this._s);
    const up = Math.max(0, this.pos.y - S.h);
    const tRem = (this.vel.y + Math.sqrt(this.vel.y * this.vel.y + 2 * G * up)) / G;
    A.tRem = tRem;
    // Spins, flips and rolls: one fresh press in the air throws one, and it
    // comes round in time for the landing (a half turn for a spin, right
    // round for a flip or a roll). It only goes with the air left to land
    // it: a press on a hop, or a change of mind on the steering as the wake
    // bumps you up, does nothing.
    const PI2 = Math.PI * 2;
    if (I.flipHit) {
      if (Math.abs(A.flipT - A.flip) < 1) {
        if (tRem >= FLIP_AIR) A.flipT += Math.sign(I.flipHit) * PI2;
        else this.events.push({ type: 'noair', what: 'flip', t: A.t });
      }
      I.flipHit = 0;
    }
    if (I.rollHit) {
      if (Math.abs(A.rollT - A.roll) < 1) {
        if (tRem >= FLIP_AIR) A.rollT += Math.sign(I.rollHit) * PI2;
        else this.events.push({ type: 'noair', what: 'roll', t: A.t });
      }
      I.rollHit = 0;
    }
    // (a spin: the press, or still holding it as the last half turn comes
    // round with the air for another)
    const sd = I.spinHit ? Math.sign(I.spinHit) : !A.spinGo && A.spinT !== 0 && Math.abs(I.spin || 0) > 0.5 && Math.sign(I.spin) === A.spinD && tRem >= SPIN_AIR + 0.08 ? A.spinD : 0;
    if (sd && !A.spinGo) {
      // (the first half turn is thrown on the way up, off the wake: a press
      // at the steering on the way down, to line up the next cut, is not one)
      // (and only on a jump you loaded your legs for: A and D are the
      // steering too)
      if (A.loaded && tRem >= SPIN_AIR && (A.spinT !== 0 || this.vel.y > -0.5)) {
        A.spinT = Math.round(A.spin / Math.PI) * Math.PI - sd * Math.PI;
        A.spinGo = true;
        A.spinD = sd;
      }
    }
    I.spinHit = 0;
    // (paced to be round a moment before you are down: no quicker than it
    // has to be, never slower than looks thrown)
    const paced = (w, ang, tgt, lo, hi) => {
      const err = tgt - ang;
      const want = Math.sign(err) * Math.min(clamp(Math.abs(err) / Math.max(0.06, tRem - 0.14), lo, hi), Math.abs(err) * 9);
      return w + clamp(want - w, -60 * h, 60 * h);
    };
    if (A.spinGo) {
      this.spinW = paced(this.spinW, A.spin, A.spinT, 4.5, 8.2);
      if (Math.abs(A.spinT - A.spin) < 0.4) A.spinGo = false;
    } else {
      // (otherwise the board keeps lined up with the way you're now going,
      // nose or tail first: the rope swings that round while you're in the air)
      const off = wrapAngle(Math.atan2(-this.vel.z, this.vel.x) - A.yaw0 - A.spin);
      const err = Math.round(off / Math.PI) * Math.PI - off;
      this.spinW += clamp(clamp(-err * 8, -7.2, 7.2) - this.spinW, -34 * h, 34 * h);
    }
    this.flipW = paced(this.flipW, A.flip, A.flipT, 5.4, 10.5);
    this.rollW = paced(this.rollW, A.roll, A.rollT, 5.4, 10.5);
    A.spin += this.spinW * h;
    A.flip += this.flipW * h;
    A.roll += this.rollW * h;
    A.flipMax = Math.max(A.flipMax, Math.abs(A.flip));
    A.rollMax = Math.max(A.rollMax, Math.abs(A.roll));
    // a grab: held as long as you hold it
    this.grab = I.grab || 0;
    if (this.grab) A.grabs[this.grab] += h;
    // the board: levelled off as you leave the water (the edge and the nose
    // come back flat), then lined up with the water coming up to meet you
    // (spotting the landing); spun about the vertical, flipped about its
    // length (backflip = the top going to the heel side), rolled tip over tail
    const yw = A.yaw0 + A.spin;
    const near = 1 - smoothstep(0.3, 1.6, this.pos.y - S.h);
    const eM = Math.atan(S.nx * Math.sin(yw) + S.nz * Math.cos(yw)) * near;
    const pM = 0.04 - Math.atan(S.nx * Math.cos(yw) - S.nz * Math.sin(yw)) * near;
    A.e += (eM - A.e) * (1 - Math.exp(-h / 0.2));
    A.p += (pM - A.p) * (1 - Math.exp(-h / 0.3));
    _eu.set(A.e, A.yaw0, A.p, 'YZX');
    A.q0.setFromEuler(_eu);
    _q.setFromAxisAngle(YAX, A.spin);
    this.q.copy(_q).multiply(A.q0);
    _q2.setFromAxisAngle(XAX, -A.flip);
    this.q.multiply(_q2);
    _q2.setFromAxisAngle(ZAX, A.roll);
    this.q.multiply(_q2);
    // back down on the water?
    const vys = S.vy - S.nx * this.vel.x - S.nz * this.vel.z;
    if (this.pos.y <= S.h && this.vel.y < vys + 0.01 && A.t > 0.08) this.land(E, S, vys);
    else if (E.ground(this.pos.x, this.pos.z) > this.pos.y - 0.05) this.fall(3, 'HIT THE BEACH');
  }

  // touchdown: ride away, or go down
  land(E, S, vys) {
    const A = this.air;
    this.grab = 0;
    // the surface's normal and the board's axes
    _a.set(S.nx, 1, S.nz).normalize();
    this.axes(_b, _c, _d); // f, u, r
    const up = _c.dot(_a);
    // the nose against the way you're going (a fakie landing is fine)
    const hv = Math.hypot(this.vel.x, this.vel.z) || 1e-6;
    const fh = Math.hypot(_b.x, _b.z) || 1e-6;
    const cosA = (this.vel.x * _b.x + this.vel.z * _b.z) / (hv * fh);
    const mis = Math.acos(Math.min(1, Math.abs(cosA)));
    // how hard you hit: straight into the water's surface
    // (against the water's own rise: going over its slope is in the normal)
    const wy = S.vy || 0;
    const imp = -(this.vel.x * _a.x + (this.vel.y - wy) * _a.y + this.vel.z * _a.z);
    // which edge is down as you come in: the board rolled against the water
    const tilt = Math.asin(clamp(_d.dot(_a), -1, 1)); // + toe edge up
    // an edge catches when the board's sliding sideways into the low one
    // (coming down along its length on an edge is just carving away)
    const vlat = this.vel.x * _d.x + (this.vel.y - wy) * _d.y + this.vel.z * _d.z; // + towards the toes
    const lead = tilt < 0 ? vlat : -vlat;
    const lim = 0.95 - 0.45 * smoothstep(0.4, 2.2, lead);
    this.pos.y = S.h;
    let fall = null;
    if (up < 0.55) {
      // short of the way round you were going, or past it
      const rot = Math.max(Math.abs(A.flip), Math.abs(A.roll));
      const past = rot - Math.max(1, Math.round(rot / (Math.PI * 2))) * Math.PI * 2;
      fall = [2, past > 0 ? 'OVER-ROTATED' : 'UNDER-ROTATED'];
    } else if (mis > 0.62) fall = [2, 'CAUGHT AN EDGE'];
    else if (tilt < -lim) fall = [1, 'CAUGHT THE TOE EDGE'];
    else if (tilt > lim) fall = [0, 'LANDED ON THE HEELS'];
    else if (imp > 10.5 - 3 * (1 - up)) fall = [4, 'LANDED FLAT'];
    if (fall) {
      this.events.push({ type: 'landed', ok: false, air: A, imp, why: fall[1] });
      this.fall(fall[0], fall[1]);
      return;
    }
    // ride away: the board straightens up along the way you're going
    this.sw = cosA >= 0 ? 1 : -1;
    const f = Math.atan2(-_b.z, _b.x);
    this.yaw = f;
    this.edge = 0;
    this.pitch = 0;
    this.vel.y = vys;
    this.vys = vys;
    // a sketchy one scrubs off speed
    const sketch = smoothstep(0.3, 0.62, mis) + smoothstep(5.5, 9.5, imp) * 0.6;
    this.vel.x *= 1 - 0.25 * sketch;
    this.vel.z *= 1 - 0.25 * sketch;
    this.setMode(MODE.RIDE);
    this.events.push({ type: 'landed', ok: true, air: A, sketch, imp, sw: this.sw, side: E.towYaw !== undefined ? this.lat(E) : 0 });
    this.air = null;
  }

  // kind: 0 heelside slam, 1 toeside faceplant, 2 tumble, 3 aground, 4 flat
  fall(kind, why) {
    this.fallKind = kind;
    this.fallQ0.copy(this.q);
    // which way the body goes over: back for a heel slam, forward for a toe
    // edge, end over end for a tumble
    this.axes(_b, _c, _d);
    if (kind === 0) this.fallAx.copy(_b).negate();
    else if (kind === 1) this.fallAx.copy(_b);
    else this.fallAx.copy(_d);
    this.setMode(MODE.FALL);
    this.events.push({ type: 'fall', kind, why, speed: this.speed() });
    this.letGo('fall');
    this.air = null;
    this.grab = 0;
    this.charge = 0;
  }

  // ---- wiped out: skipping and tumbling across the water, then floating ----
  stepFall(h, E, F) {
    const S = E.sample(this.pos.x, this.pos.z, this._s);
    const sp = this.speed();
    // the water stops you fast: a skip or two at speed
    const k = Math.exp(-h * (1.6 + 0.12 * sp));
    this.vel.x = this.vel.x * k + (F.x / MASS) * h;
    this.vel.z = this.vel.z * k + (F.z / MASS) * h;
    this.vel.y -= G * h;
    this.pos.addScaledVector(this.vel, h);
    if (this.pos.y < S.h) {
      this.pos.y = S.h;
      // skip off the surface while there's speed in it (coming down onto it)
      const skip = sp > 7 && this.modeT < 1.0 && (S.vy || 0) - this.vel.y > 1;
      this.vel.y = skip ? Math.min(3, sp * 0.22) : Math.max(0, S.vy || 0);
      if (skip) this.events.push({ type: 'skip', speed: sp });
    }
    // tumbling over and over, slowing down
    const turns = this.fallKind === 2 ? 2.2 : 1.1;
    const ang = turns * Math.PI * 2 * (1 - Math.exp(-this.modeT * 2.2));
    _q.setFromAxisAngle(this.fallAx, ang);
    this.q.copy(_q).multiply(this.fallQ0);
    if (this.modeT > 1.8 || (this.modeT > 0.7 && sp < 1.2)) {
      this.fallQ0.copy(this.q);
      this.setMode(MODE.SWIM);
    }
  }

  // ---- floating in your vest, board on your feet ----
  stepSwim(h, E, F) {
    const S = E.sample(this.pos.x, this.pos.z, this._s);
    const k = Math.exp(-h * 1.5);
    this.vel.x = this.vel.x * k + (S.ux || 0) * (1 - k) + (F.x / MASS) * h * 0.2;
    this.vel.z = this.vel.z * k + (S.uz || 0) * (1 - k) + (F.z / MASS) * h * 0.2;
    this.vel.y = 0;
    this.pos.x += this.vel.x * h;
    this.pos.z += this.vel.z * h;
    this.pos.y = S.h;
    this.floatQ(E, h, 0);
  }

  // sitting back in the water: the board on its heel edge across the line
  // (the bottom to the boat, the toe edge up), easing over from how you
  // landed; up: how far through getting up you are
  floatQ(E, h, up) {
    // which way the boat is (or was)
    _a.copy(E.tow).sub(this.pos);
    _a.y = 0;
    if (_a.lengthSq() < 1e-4 || !E.towing) _a.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _a.normalize();
    // u (the board's top) away from the boat, r (toe side) up, f across
    _c.copy(_a).negate();
    _d.set(0, 1, 0);
    _b.crossVectors(_c, _d); // f = u x r
    _m.makeBasis(_b, _c, _d);
    _q.setFromRotationMatrix(_m);
    if (up > 0) {
      // getting up: rolling flat and turning the nose to the boat
      _eu.set(0, Math.atan2(-_a.z, _a.x), 0.1, 'YZX');
      _q2.setFromEuler(_eu);
      _q.slerp(_q2, smoothstep(0.15, 0.95, up));
    }
    this.q.slerp(_q, 1 - Math.exp(-h * 3));
  }

  // ---- the deep-water start: pulled up out of the water ----
  stepStart(h, E, I, F) {
    const S = E.sample(this.pos.x, this.pos.z, this._s);
    const sp = this.speed();
    // sitting low the drag is huge; it eases as the board comes up and planes
    const D = MASS * (2.0 + 0.32 * sp * sp) * (1 - 0.75 * this.rise);
    const dx = sp > 0.05 ? -this.vel.x / sp : 0, dz = sp > 0.05 ? -this.vel.z / sp : 0;
    this.vel.x += ((F.x + D * dx) / MASS) * h;
    this.vel.z += ((F.z + D * dz) / MASS) * h;
    this.pos.x += this.vel.x * h;
    this.pos.z += this.vel.z * h;
    this.pos.y = S.h;
    this.vel.y = 0;
    const pulling = this.tension > 140 && sp > 1.6;
    this.rise = clamp(this.rise + h * (pulling ? 0.62 + 0.06 * sp : -0.5), 0, 1);
    this.floatQ(E, h * 3, this.rise);
    if (!this.hold) {
      this.setMode(MODE.SWIM);
      return;
    }
    if (this.rise >= 1 && sp > 3) {
      // up and riding
      this.yaw = Math.atan2(-this.vel.z, this.vel.x);
      this.sw = 1;
      this.edge = 0;
      this.pitch = 0.1;
      this.vys = 0;
      this.setMode(MODE.RIDE);
      this.events.push({ type: 'up' });
    }
  }

  // for the network: [mode, x, y, z (from the tow point), q, edge, load, grab,
  // hold, fall kind, rise, sw]
  pack(tow) {
    const r2 = (v) => Math.round(v * 100) / 100;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    return [this.mode, r2(this.pos.x - tow.x), r2(this.pos.y - tow.y), r2(this.pos.z - tow.z), r3(this.q.x), r3(this.q.y), r3(this.q.z), r3(this.q.w), r2(this.edge), r2(this.load), this.grab | 0, this.hold ? 1 : 0, this.fallKind | 0, r2(this.rise), this.sw];
  }
}

// ------------------------------------------------------------------ tricks

// What you threw, from what the physics measured in the air (on landing).
// Returns { label, pts } or null.
export function nameTrick(A, ev, wakeW) {
  const spins = Math.round(Math.abs(A.spin) / Math.PI);
  const flips = Math.round(Math.abs(A.flip) / (Math.PI * 2));
  const rolls = Math.round(Math.abs(A.roll) / (Math.PI * 2));
  const heel = A.edge < -0.08 * A.sw; // came off the heel edge (riding forward: edge < 0)
  const toe = A.edge > 0.08 * A.sw;
  const parts = [];
  let pts = A.t * 150 + Math.min(A.maxH, 8) * 70;
  if (flips) {
    const back = A.flip > 0;
    let n = back ? (heel || !toe ? 'TANTRUM' : 'TOESIDE BACKFLIP') : toe ? 'TOESIDE FRONT FLIP' : 'FRONT FLIP';
    if (flips > 1) n = 'DOUBLE ' + n;
    parts.push(n);
    pts += 1500 * flips;
  } else if (A.flipMax > 1.1 && A.flip > -0.6 && heel) {
    // body swung out flat behind and back again: a raley
    parts.push('RALEY');
    pts += 900;
  }
  if (rolls) {
    const back = A.roll > 0;
    let n = back ? (toe ? 'TOESIDE BACKROLL' : 'HEELSIDE BACKROLL') : toe ? 'TOESIDE FRONT ROLL' : 'FRONT ROLL';
    if (rolls > 1) n = 'DOUBLE ' + n;
    // a toeside front roll with a frontside 180 is a scarecrow
    if (!back && toe && spins === 1) {
      n = 'SCARECROW';
      pts += 400;
    }
    parts.push(n);
    pts += 1300 * rolls;
  }
  if (spins && !(parts[parts.length - 1] === 'SCARECROW')) {
    // frontside: the chest turns to the boat first
    const fs = (A.spin > 0) === (A.sw > 0);
    parts.push((fs ? 'FS ' : 'BS ') + spins * 180);
    pts += 420 * spins;
  }
  // the grab held longest
  let gi = 0;
  for (let i = 1; i < A.grabs.length; i++) if (A.grabs[i] > (gi ? A.grabs[gi] : 0.12)) gi = i;
  if (gi) {
    parts.push(GRABS[gi]);
    pts += 260 + 420 * Math.min(1.5, A.grabs[gi]);
  }
  // across both wakes
  const w2w = wakeW > 0 && Math.sign(A.side) !== Math.sign(ev.side) && Math.abs(A.side) > wakeW * 0.5 && Math.abs(ev.side) > wakeW * 0.5;
  if (!parts.length) {
    if (A.t < 0.32) return null;
    parts.push(A.popped && A.maxH < 0.45 && !w2w ? 'OLLIE' : A.t > 1.4 ? 'HUGE AIR' : 'WAKE JUMP');
  }
  if (parts.length > 1) pts *= 1.25;
  let label = parts.join(' + ');
  if (w2w) {
    // (a plain jump right across is just WAKE TO WAKE)
    label = label === 'WAKE JUMP' ? 'WAKE TO WAKE' : 'WAKE TO WAKE ' + label;
    pts *= 1.35;
  }
  if (ev.sw !== A.sw && spins % 2 === 1) pts += 80; // landed switch
  if (ev.sketch < 0.2 && parts.length && label !== 'OLLIE') pts *= 1.15;
  return { label, pts: Math.round(pts), clean: ev.sketch < 0.2 };
}

// ------------------------------------------------------------------- pose

// The rider on the board. Frames: the board's (x nose, y up, z toe side);
// the rider's own (x where the hips face = the toe side, y up, z the rider's
// right = the tail), with the soles on the bindings at y = 0.
const P = {
  hip: V(), up: V(), right: V(), fwd: V(), chest: V(), sh: V(), hand: V(), el: V(), wr: V(), dir: V(), pole: V(),
  hj: V(), ank: V(), kn: V(), an: V(), grip: V(), ax: V(), tmp: V(), gx: V(), gy: V(), gz: V(), rope: V(),
};
const GRAB_AT = [null, [1, 0.21, 0.07, 0.02], [0, 0.21, 0.07, -0.06], [0, -0.21, 0.07, -0.06], [1, -0.21, 0.07, 0.36], [0, 0.0, 0.08, -0.6], [1, 0.0, 0.08, 0.6]];

export class BoarderView {
  constructor(scene, look) {
    this.root = new THREE.Group();
    this.board = makeBoard(look.board || {});
    this.root.add(this.board);
    this.anchor = new THREE.Group();
    this.anchor.rotation.y = -Math.PI / 2;
    this.anchor.position.y = 0.045;
    this.root.add(this.anchor);
    this.rider = new Rider(look.rider);
    this.anchor.add(this.rider.group);
    // the boots on the board are the feet
    for (const l of this.rider.leg) l.foot.visible = false;
    scene.add(this.root);
    this.st = { crouch: 0, air: 0, fall: 0, sit: 1, grab: 0, grabK: 0, lean: 0, look: 0, t: 0, wave: 0 };
    this.gripW = V(); // the handle's middle (world)
    this.gripAx = V(0, 0, 1);
    this._inv = new THREE.Matrix4();
  }

  // s: { mode, edge, load, grab, hold, rise, fallKind, sw, ropeDir (world) },
  // placed at pos (board bottom, world) with q
  update(dt, pos, q, s) {
    const r = this.rider;
    const S = this.st;
    S.t += dt;
    this.root.position.copy(pos);
    this.root.quaternion.copy(q);
    this.root.updateMatrixWorld(true);
    r.setHands(false);
    const mode = s.mode;
    const sitting = mode === MODE.START || mode === MODE.SWIM;
    S.sit = damp(S.sit, sitting ? 1 - (mode === MODE.START ? smoothstep(0.1, 0.9, s.rise) : 0) : 0, 0.12, dt);
    S.air = damp(S.air, mode === MODE.AIR ? 1 : 0, 0.08, dt);
    S.fall = damp(S.fall, mode === MODE.FALL ? 1 : 0, 0.1, dt);
    S.crouch = damp(S.crouch, s.load || 0, 0.1, dt);
    S.lean = damp(S.lean, clamp(s.edge || 0, -1.2, 1.2), 0.08, dt);
    if (s.grab) S.grab = s.grab;
    S.grabK = damp(S.grabK, s.grab ? 1 : 0, 0.07, dt);
    // the rope's direction in the rider's frame
    this._inv.copy(this.anchor.matrixWorld).invert();
    const rope = P.rope.copy(s.ropeDir || XAX).transformDirection(this._inv);
    const sw = s.sw || 1;
    const sit = S.sit, air = S.air, fall = S.fall;

    // --- hips and torso -----------------------------------------------------
    const ride = 1 - sit;
    // hips back over the tail (away from the boat), knees bent, lower still
    // loading the line; leaning back against it, and a little over the heels;
    // sitting back in the water when you're down
    const away = rope.z < 0 ? 1 : -1;
    const hip = P.hip.set(
      lerp(-0.06 - 0.08 * Math.max(0, -S.lean) + 0.04 * Math.max(0, S.lean), -0.12, sit),
      lerp(0.74 - 0.16 * S.crouch - 0.16 * air - 0.24 * S.grabK, 0.42, sit),
      lerp(0.07 * away * (s.hold ? 1 : 0.3), 0, sit)
    );
    // (a grab: knees pulled right up, bent over towards the edge, the nose or
    // the tail you're reaching for)
    const gk = S.grabK * (1 - sit);
    const gx = S.grab === 3 || S.grab === 4 ? -1 : S.grab === 5 || S.grab === 6 ? 0.35 : 1;
    const gz = S.grab === 5 ? -1 : S.grab === 6 ? 1 : 0;
    let ux = lerp(-0.12 - 0.14 * Math.max(0, -S.lean) + 0.2 * Math.max(0, S.lean), 0.72, sit) + 0.55 * gk * gx;
    let uz = lerp((0.34 + 0.12 * S.crouch) * away * (1 - air * 0.7) * (s.hold ? 1 : 0.3), 0, sit) + 0.6 * gk * gz;
    if (fall > 0.01) {
      // thrown about: back for a heel slam, forward onto the face for a toe edge
      const k = s.fallKind === 1 ? 1 : s.fallKind === 0 ? -1 : 0;
      ux = lerp(ux, 0.9 * k + 0.4 * Math.sin(S.t * 7), fall);
      uz = lerp(uz, 0.5 * Math.sin(S.t * 5.3), fall);
    }
    const up = P.up.set(ux, 1, uz).normalize();
    // shoulders open towards the boat (the way you're going)
    const tw = lerp(0.45 * sw * (s.hold ? 1 : 0.5), 0, sit) * (1 - air * 0.4);
    const right = P.right.set(Math.sin(tw), 0, Math.cos(tw));
    right.addScaledVector(up, -right.dot(up)).normalize();
    const fwd = P.fwd.crossVectors(up, right).normalize();
    const chest = P.chest.copy(hip).addScaledVector(up, DIM.torso);
    _m.makeBasis(fwd, up, right);
    r.torso.position.copy(hip);
    r.torso.quaternion.setFromRotationMatrix(_m);
    // the head: up, looking where you're going (at the boat)
    r.head.position.copy(chest).addScaledVector(up, DIM.neck + 0.03);
    r.head.quaternion.setFromRotationMatrix(_m);
    _q.setFromAxisAngle(YAX, lerp(clamp(0.75 * sw, -0.9, 0.9) - tw, 0.1, sit));
    r.head.quaternion.multiply(_q);
    _q.setFromAxisAngle(ZAX, -ux * 0.6 + 0.08);
    r.head.quaternion.multiply(_q);

    // --- the handle -----------------------------------------------------------
    // held low by the lead hip, both hands, the bar across the line
    const grip = P.grip;
    const rh = P.tmp.set(rope.x, 0, rope.z);
    if (rh.lengthSq() < 1e-4) rh.set(0, 0, -sw);
    rh.normalize();
    grip.copy(hip).addScaledVector(rh, 0.36).add(P.ax.set(0.06, -0.06 - 0.05 * S.crouch, 0));
    if (sit > 0.01) grip.lerp(P.ax.set(0.32, 0.22, 0), sit);
    const gax = P.ax.crossVectors(rh, YAX).normalize();
    if (sit > 0.5) gax.set(0, 0, 1);
    // which end each hand takes: the left hand on the rider's left
    const lsgn = gax.dot(right) < 0 ? 1 : -1;

    // --- arms -------------------------------------------------------------------
    const grabArm = s.grab ? GRAB_AT[s.grab][0] : -1;
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const arm = r.arm[i];
      const sh = P.sh.copy(chest).addScaledVector(right, sgn * DIM.shoulder).addScaledVector(up, -0.045);
      const hand = P.hand;
      let onBar = s.hold && !(grabArm === i && S.grabK > 0.3) && fall < 0.5;
      // one hand on the bar when the other's grabbing; both when holding
      if (onBar) hand.copy(grip).addScaledVector(gax, (i === 0 ? lsgn : -lsgn) * 0.085);
      else if (grabArm === i && s.grab) {
        const g = GRAB_AT[s.grab];
        hand.set(g[1], g[2] + 0.03, g[3]);
      } else if (sit > 0.5) {
        // sculling, waiting for the line
        hand.copy(sh).addScaledVector(right, sgn * 0.34).addScaledVector(fwd, 0.12 + 0.1 * Math.sin(S.t * 2.6 + i)).addScaledVector(up, -0.32);
      } else {
        // out to the side for balance (or flailing as you go down)
        hand.copy(sh).addScaledVector(right, sgn * 0.42).addScaledVector(up, -0.15 + 0.25 * fall * Math.sin(S.t * 8 + i * 2)).addScaledVector(fwd, 0.15);
      }
      P.pole.set(0, 0, 0).addScaledVector(up, -0.8).addScaledVector(right, sgn * 0.6).addScaledVector(fwd, -0.2);
      r.ik(sh, hand, DIM.upper, DIM.fore, P.pole, P.el);
      P.dir.subVectors(hand, P.el).normalize();
      P.wr.copy(P.el).addScaledVector(P.dir, DIM.fore);
      r.setArm(i, sh, P.el, P.wr);
      // the glove: wrapped round the bar (its axis along the bar), or open
      if (onBar) {
        arm.glove.visible = true;
        arm.hand.visible = false;
        arm.glove.position.copy(P.wr).addScaledVector(P.dir, 0.06);
        P.gz.copy(gax);
        P.gx.copy(P.dir).addScaledVector(P.gz, -P.dir.dot(P.gz)).normalize();
        P.gy.crossVectors(P.gz, P.gx);
        _m.makeBasis(P.gx, P.gy, P.gz);
        arm.glove.quaternion.setFromRotationMatrix(_m);
      } else {
        arm.glove.visible = false;
        arm.hand.visible = true;
        arm.hand.position.copy(P.wr);
        P.gx.copy(P.dir);
        P.gz.set(sgn < 0 ? 1 : -1, 0, 0).addScaledVector(P.gx, -P.gx.x * (sgn < 0 ? 1 : -1));
        if (P.gz.lengthSq() < 1e-4) P.gz.set(0, 0, sgn);
        P.gz.normalize();
        P.gy.crossVectors(P.gz, P.gx).normalize();
        P.gz.crossVectors(P.gx, P.gy);
        _m.makeBasis(P.gx, P.gy, P.gz);
        arm.hand.quaternion.setFromRotationMatrix(_m);
      }
    }
    // the bar in the world, for the rope
    if (s.hold) {
      this.gripW.copy(grip);
      this.anchor.localToWorld(this.gripW);
      this.gripAx.copy(gax).transformDirection(this.anchor.matrixWorld);
    }

    // --- legs: feet in the boots ------------------------------------------------
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const leg = r.leg[i];
      const hj = P.hj.copy(hip).addScaledVector(right, sgn * DIM.hip).addScaledVector(up, -0.02);
      const ank = P.ank.set(-0.02, 0.1, sgn * 0.27);
      // knees out over the toes, a little duck
      P.pole.set(1, lerp(0.05, 0.6, sit), sgn * 0.35);
      r.ik(hj, ank, DIM.thigh, DIM.shin, P.pole, P.kn);
      P.dir.subVectors(ank, P.kn).normalize();
      P.an.copy(P.kn).addScaledVector(P.dir, DIM.shin);
      r.setLeg(i, hj, P.kn, P.an);
    }
    void ride;
  }

  setVisible(v) {
    this.root.visible = v;
  }

  dispose() {
    this.root.removeFromParent();
    this.rider.dispose();
    if (this.board.userData.dispose) this.board.userData.dispose();
  }
}
