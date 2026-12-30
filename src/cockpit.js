// First-person interiors. The inside of each 4WD (a dash with gauges that
// work, a proper wheel with your hands on it, pillars, headliner, mirror,
// visors, door cards, seats and the levers), and a helm for the drivable
// boats (a dash with gauges and a throttle). Only built when you switch to
// the first-person camera, and only for your own craft.
//
// Same frames as the models: a 4WD's +X forward, +Y up, +Z right, origin at
// the centre of mass (src/carmodel.js); a boat's from src/boatmodels.js.

import * as THREE from 'three';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const col = (c) => (c instanceof THREE.Color ? c : new THREE.Color(c));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const Y = new THREE.Vector3(0, 1, 0);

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
function tube(a, b, r, c, seg = 8, r1 = r) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r1, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return tint(g, c);
}
// a rounded block, every edge bevelled
function soft(w, h, d, x, y, z, c, r = 0.02) {
  const rr = Math.max(0.002, Math.min(r, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002));
  const s = new THREE.Shape();
  const hw = w / 2 - rr, hh = h / 2 - rr;
  s.moveTo(-hw, -hh);
  s.lineTo(hw, -hh);
  s.lineTo(hw, hh);
  s.lineTo(-hw, hh);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.002, d - 2 * rr), bevelEnabled: true, bevelThickness: rr, bevelSize: rr, bevelSegments: 2, curveSegments: 3 });
  g.translate(0, 0, -(d - 2 * rr) / 2);
  g.computeVertexNormals();
  g.translate(x, y, z);
  return tint(g, c);
}
// a side profile (x, y points) pushed across the car (z), edges rounded
function prof(pts, width, z, c, r = 0.012) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.004, width - 2 * r), bevelEnabled: r > 0, bevelThickness: r, bevelSize: r, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, z - (width - 2 * r) / 2);
  g.computeVertexNormals();
  return tint(g, c);
}
// a flat panel through four corners (in order round the edge)
function quad(p, c) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]], 3));
  g.computeVertexNormals();
  return tint(g, c);
}
// geometry moved into a frame (a Matrix4)
const xf = (g, m) => g.applyMatrix4(m);
// a frame at `pos` whose +z looks at `target` (y kept as near up as it can be)
function aimAt(pos, target, up = Y) {
  const m = new THREE.Matrix4().lookAt(target, pos, up);
  m.setPosition(pos);
  return m;
}
function mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

// ------------------------------------------------------------------ materials
const MAT = {
  trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
  cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, side: THREE.DoubleSide }),
  shiny: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.8 }),
  satin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.55 }),
  skin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
  needle: new THREE.MeshBasicMaterial({ color: 0xff5a1e }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0xcad8e0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide }),
  mirror: new THREE.MeshStandardMaterial({ color: 0x8c9aa4, roughness: 0.05, metalness: 1.0 }),
};

// things that glow at night (the gauges and screens)
const LIT = new Set();
let NIGHT = 0;
export function setCockpitNight(k) {
  NIGHT = k;
  for (const m of LIT) m.emissiveIntensity = m.userData.day + (m.userData.night - m.userData.day) * k;
}
function litMat(tex, day = 0.32, night = 1.15) {
  const m = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, roughness: 0.35, metalness: 0 });
  m.userData.day = day;
  m.userData.night = night;
  m.emissiveIntensity = day + (night - day) * NIGHT;
  LIT.add(m);
  return m;
}

const hasDOM = typeof document !== 'undefined';
function canvasTex(w, h, draw) {
  if (!hasDOM) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  if (!x) return null;
  draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData.ctx = x;
  return t;
}

// ------------------------------------------------------------------ gauges
// o: { max, major, minor, red, label, scale, a0, sw (degrees), ends }
function drawDial(x, S, o) {
  const c = S / 2;
  const a0 = ((o.a0 ?? 135) * Math.PI) / 180, sw = ((o.sw ?? 270) * Math.PI) / 180;
  x.clearRect(0, 0, S, S);
  const gr = x.createRadialGradient(c, c * 0.8, c * 0.1, c, c, c);
  gr.addColorStop(0, o.face2 || '#1b1d22');
  gr.addColorStop(1, o.face || '#07080a');
  x.fillStyle = gr;
  x.beginPath();
  x.arc(c, c, c, 0, Math.PI * 2);
  x.fill();
  const ink = o.ink || '#f3f1e8';
  if (o.red != null) {
    x.strokeStyle = '#e0281c';
    x.lineWidth = S * 0.06;
    x.beginPath();
    x.arc(c, c, c * 0.83, a0 + (sw * o.red) / o.max, a0 + sw);
    x.stroke();
  }
  const n = Math.round(o.max / o.minor);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  for (let i = 0; i <= n; i++) {
    const v = i * o.minor;
    const a = a0 + (sw * v) / o.max;
    const major = Math.abs(v / o.major - Math.round(v / o.major)) < 1e-6;
    const r0 = c * (major ? 0.7 : 0.79), r1 = c * 0.9;
    x.strokeStyle = o.red != null && v > o.red + 1e-6 ? '#ff6a5a' : ink;
    x.lineWidth = major ? S * 0.022 : S * 0.01;
    x.beginPath();
    x.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    x.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    x.stroke();
    if (major && !o.ends) {
      x.fillStyle = ink;
      x.font = `700 ${Math.round(S * (o.numSize || 0.12))}px Arial, sans-serif`;
      const rn = c * 0.52;
      x.fillText(String(Math.round(v * (o.scale || 1))), c + Math.cos(a) * rn, c + Math.sin(a) * rn);
    }
  }
  if (o.ends) {
    x.fillStyle = ink;
    x.font = `700 ${Math.round(S * 0.16)}px Arial, sans-serif`;
    for (const [k, t] of [[0, o.ends[0]], [1, o.ends[1]]]) {
      const a = a0 + sw * k;
      x.fillText(t, c + Math.cos(a) * c * 0.5, c + Math.sin(a) * c * 0.5);
    }
  }
  if (o.label) {
    x.fillStyle = '#b9b8b0';
    x.font = `600 ${Math.round(S * (o.labelSize || 0.07))}px Arial, sans-serif`;
    x.fillText(o.label, c, c + c * (o.labelY ?? 0.4));
  }
}
function makeDial(o, r) {
  const g = new THREE.Group();
  const tex = canvasTex(256, 256, (x, w) => drawDial(x, w, o));
  const face = new THREE.Mesh(new THREE.CircleGeometry(r, 40), tex ? litMat(tex) : MAT.trim);
  g.add(face);
  g.add(new THREE.Mesh(tint(new THREE.TorusGeometry(r + 0.002, Math.max(0.0025, r * 0.07), 6, 40).translate(0, 0, 0.002), o.bezel ?? 0x8a8e94), MAT.shiny));
  const nd = new THREE.Group();
  nd.position.z = 0.004;
  const L = r * 0.86;
  nd.add(new THREE.Mesh(new THREE.BoxGeometry(L, Math.max(0.0022, r * 0.055), 0.002).translate(L / 2 - r * 0.14, 0, 0), MAT.needle));
  nd.add(new THREE.Mesh(tint(new THREE.CylinderGeometry(r * 0.13, r * 0.13, 0.006, 12).rotateX(Math.PI / 2).translate(0, 0, 0.002), 0x101010), MAT.satin));
  g.add(nd);
  const d = { group: g, needle: nd, o, v: 0, tex };
  d.set = (v) => {
    const a0 = ((o.a0 ?? 135) * Math.PI) / 180, sw = ((o.sw ?? 270) * Math.PI) / 180;
    nd.rotation.z = -(a0 + sw * clamp(v / o.max, -0.01, 1.03));
  };
  d.set(0);
  return d;
}

// a small screen you can redraw (gear, drive, a race dash, a plotter)
function makeScreen(w, h, pw, ph, draw, day = 0.5, night = 1.2) {
  const tex = canvasTex(pw, ph, (x) => draw(x, pw, ph, null));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), tex ? litMat(tex, day, night) : MAT.trim);
  return {
    mesh: m,
    tex,
    key: null,
    redraw(state, key) {
      if (!tex || key === this.key) return;
      this.key = key;
      draw(tex.userData.ctx, pw, ph, state);
      tex.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ steering wheels
// Built flat in a frame: x to the right, y up the face, z toward the driver.
function wheelGeo(style, r) {
  const parts = [];
  const shiny = [];
  if (style === 'race') {
    // a dished three spoke, suede rim, a red mark at the top
    parts.push(tint(new THREE.TorusGeometry(r, 0.018, 10, 44), 0x1a1a1b));
    parts.push(tint(new THREE.TorusGeometry(r, 0.0186, 10, 4, 0.12).rotateZ(Math.PI / 2 - 0.06), 0xd42a1e));
    for (const a of [0, Math.PI, -Math.PI / 2]) {
      const c = Math.cos(a), s = Math.sin(a);
      parts.push(tube([c * 0.035, s * 0.035, -0.045], [c * (r - 0.012), s * (r - 0.012), -0.004], 0.012, 0x2a2b2e, 6));
      parts.push(box(r * 0.6, 0.03, 0.01, 0, 0, 0, 0x2a2b2e).rotateZ(a).translate(c * r * 0.5, s * r * 0.5, -0.026));
    }
    // buttons on the spokes
    for (const [bx, c] of [[-0.075, 0xd42a1e], [0.075, 0x2c8be0], [-0.1, 0xf2c230], [0.1, 0x3fbf5a]]) parts.push(cyl(0.008, 0.008, 0.008, bx, 0.012, -0.012, c, 10, Math.PI / 2));
    shiny.push(cyl(0.045, 0.04, 0.05, 0, 0, -0.06, 0x9aa0a6, 16, Math.PI / 2)); // quick release
    shiny.push(cyl(0.032, 0.032, 0.012, 0, 0, -0.03, 0x1e1f21, 16, Math.PI / 2));
  } else if (style === 'boat') {
    // a stainless sport wheel: five spokes and a hub cap
    parts.push(tint(new THREE.TorusGeometry(r, 0.02, 10, 44), 0x1b1c1e));
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 5 + Math.PI / 5;
      const c = Math.cos(a), s = Math.sin(a);
      shiny.push(tube([c * 0.04, s * 0.04, -0.05], [c * (r - 0.012), s * (r - 0.012), -0.006], 0.0075, 0xc9ccd0, 6));
    }
    shiny.push(cyl(0.05, 0.045, 0.05, 0, 0, -0.05, 0xc9ccd0, 18, Math.PI / 2));
    parts.push(cyl(0.032, 0.032, 0.01, 0, 0, -0.022, 0x15171a, 16, Math.PI / 2));
  } else {
    // a road wheel: four spokes into a padded boss
    parts.push(tint(new THREE.TorusGeometry(r, 0.0175, 10, 44), 0x1d1d1e));
    for (const a of [-0.18, Math.PI + 0.18, -1.15, Math.PI + 1.15]) {
      const c = Math.cos(a), s = Math.sin(a);
      parts.push(tube([c * 0.055, s * 0.05, -0.04], [c * (r - 0.012), s * (r - 0.012), -0.004], 0.013, 0x2a2a2b, 6));
    }
    parts.push(soft(0.13, 0.1, 0.05, 0, -0.008, -0.035, 0x262627, 0.02));
    parts.push(soft(0.04, 0.016, 0.006, 0, 0.0, -0.008, 0x7c7f84, 0.003)); // the badge
  }
  return { geo: merge(parts), shiny: shiny.length ? merge(shiny) : null };
}

// a hand gripping the rim. Frame: x along the rim (clockwise), y out from
// the middle of the wheel, z toward the driver; the rim's tube at the origin.
// The fingers wrap over the outside, round the front and in; you see the
// back of the hand and the knuckles, the thumb lies along the rim.
function handGeo(skin, glove, cuff) {
  const c = glove ?? skin;
  const parts = [];
  const ell = (sx, sy, sz, rx, x, y, z) => tint(new THREE.SphereGeometry(1, 14, 10).scale(sx, sy, sz).rotateX(rx).translate(x, y, z), c);
  // four fingers: bands round the rim, a hair apart
  for (let i = 0; i < 4; i++) {
    const r = 0.0285 - Math.abs(i - 1.5) * 0.0012;
    const f = new THREE.CylinderGeometry(r, r, 0.0195, 14, 1, false, (70 * Math.PI) / 180, (215 * Math.PI) / 180);
    f.rotateZ(-Math.PI / 2).translate(-0.0315 + i * 0.021, 0, 0);
    parts.push(tint(f, c));
    // a knuckle on top of each
    parts.push(ell(0.0105, 0.009, 0.01, 0, -0.0315 + i * 0.021, 0.027, 0.012));
  }
  // the back of the hand, running from the knuckles up to the wrist
  parts.push(ell(0.047, 0.02, 0.058, -0.25, 0, 0.034, 0.058));
  // the palm against the rim (mostly hidden)
  parts.push(ell(0.043, 0.02, 0.032, 0.4, 0, 0.004, 0.03));
  // the thumb along the rim on the inside
  parts.push(tint(new THREE.CapsuleGeometry(0.0115, 0.036, 4, 10).rotateZ(Math.PI / 2 + 0.15).translate(-0.04, -0.021, 0.022), c));
  parts.push(ell(0.018, 0.016, 0.02, 0, -0.012, -0.012, 0.045));
  // the wrist (a cuff on a glove, or the jacket's own cuff over a bare hand)
  parts.push(tint(new THREE.CylinderGeometry(0.027, 0.025, 0.06, 12).rotateX(Math.PI / 2 - 0.25).translate(0, 0.052, 0.1), (glove != null && cuff) || skin));
  if (glove == null && cuff != null) for (const [r0, r1, z, l] of [[0.0365, 0.037, 0.108, 0.03], [0.037, 0.034, 0.128, 0.012]]) parts.push(tint(new THREE.CylinderGeometry(r1, r0, l, 14).rotateX(Math.PI / 2 - 0.25).translate(0, 0.052 + (z - 0.1) * 0.25, z), cuff));
  return merge(parts);
}

// ------------------------------------------------------------------ the driver
// The wheel on its column, and your hands and arms on it. w: { x, y, z (the
// wheel's centre), a (the column's angle down from level), r, style }; eye:
// where your eyes are; look: { skin, glove, cuff, sleeve, shirt, watch }.
class Driver {
  constructor(parent, w, eye, look) {
    this.w = w;
    // the wheel's frame: z back up the column toward you, y up its face, x right
    const zA = new THREE.Vector3(-Math.cos(w.a), Math.sin(w.a), 0);
    const yA = new THREE.Vector3(Math.sin(w.a), Math.cos(w.a), 0);
    const xA = new THREE.Vector3().crossVectors(yA, zA);
    const frame = new THREE.Group();
    frame.matrix.makeBasis(xA, yA, zA).setPosition(w.x, w.y, w.z);
    frame.matrix.decompose(frame.position, frame.quaternion, frame.scale);
    const spin = new THREE.Group();
    const { geo, shiny } = wheelGeo(w.style, w.r);
    spin.add(mesh(geo, MAT.trim));
    if (shiny) spin.add(mesh(shiny, MAT.shiny));
    frame.add(spin);
    parent.add(frame);
    this.frame = frame;
    this.spin = spin;
    // hands at a quarter to three; they turn with the wheel until they'd cross
    const hands = new THREE.Group();
    frame.add(hands);
    this.handsRot = hands;
    const hg = handGeo(look.skin, look.glove, look.cuff);
    const armGeo = tint(new THREE.CylinderGeometry(0.042, 0.03, 1, 10, 1, true).translate(0, 0.5, 0), look.sleeve ?? look.skin);
    const upGeo = tint(new THREE.CylinderGeometry(0.052, 0.045, 1, 10, 1, true).translate(0, 0.5, 0), look.sleeve ?? look.shirt ?? 0x3d5a78);
    this.geos = [hg, armGeo, upGeo];
    this.hands = [];
    for (const s of [-1, 1]) {
      const phi = s * 1.25;
      const hand = new THREE.Group();
      hand.position.set(Math.sin(phi) * w.r, Math.cos(phi) * w.r, 0);
      hand.rotation.z = -phi;
      const m = mesh(hg, MAT.skin);
      if (s < 0) m.scale.x = -1;
      hand.add(m);
      hands.add(hand);
      const arm = mesh(armGeo, look.sleeve != null ? MAT.cloth : MAT.skin);
      const up = mesh(upGeo, MAT.cloth);
      parent.add(arm, up);
      let watch = null;
      if (s < 0 && look.watch) {
        watch = new THREE.Group();
        watch.add(mesh(merge([tint(new THREE.CylinderGeometry(0.0335, 0.0335, 0.015, 14, 1, true), 0x1d1d1d), tint(new THREE.TorusGeometry(0.0335, 0.0022, 4, 18).rotateX(Math.PI / 2).translate(0, 0.0075, 0), 0xb9bcc0), tint(new THREE.TorusGeometry(0.0335, 0.0022, 4, 18).rotateX(Math.PI / 2).translate(0, -0.0075, 0), 0xb9bcc0)]), MAT.satin));
        parent.add(watch);
      }
      // the shoulder: down and to the side of your eyes
      const shoulder = new THREE.Vector3(eye.x - 0.06, eye.y - 0.24, eye.z + s * 0.19);
      this.hands.push({ s, hand, arm, up, shoulder, watch, wrist: new THREE.Vector3(0, 0.058, 0.115), elbow: new THREE.Vector3() });
    }
    this.hand = 0;
    this._v = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this._u = new THREE.Vector3();
    this._p = new THREE.Vector3();
  }

  // wa: how far the wheel is turned (radians, + anticlockwise as you see it)
  update(wa, dt) {
    this.spin.rotation.z = wa;
    this.hand = damp(this.hand, clamp(wa, -1.35, 1.35), 14, dt);
    this.handsRot.rotation.z = this.hand;
    this.frame.updateMatrix();
    this.handsRot.updateMatrix();
    const v = this._v, d = this._d, u = this._u, pole = this._p;
    const A = 0.29, B = 0.27; // upper arm, forearm
    for (const h of this.hands) {
      h.hand.updateMatrix();
      v.copy(h.wrist).applyMatrix4(h.hand.matrix).applyMatrix4(this.handsRot.matrix).applyMatrix4(this.frame.matrix);
      // the elbow: where the two bones meet, bent down and out
      u.copy(v).sub(h.shoulder);
      const dist = Math.min(u.length(), (A + B) * 0.995);
      u.normalize();
      const x = (A * A - B * B + dist * dist) / (2 * dist);
      const hh = Math.sqrt(Math.max(0, A * A - x * x));
      pole.set(0.15, -1, h.s * 0.85);
      pole.addScaledVector(u, -pole.dot(u)).normalize();
      h.elbow.copy(h.shoulder).addScaledVector(u, x).addScaledVector(pole, hh);
      bone(h.arm, v, h.elbow);
      bone(h.up, h.elbow, h.shoulder);
      if (h.watch) {
        d.copy(h.elbow).sub(v).normalize();
        h.watch.position.copy(v).addScaledVector(d, 0.035);
        h.watch.quaternion.copy(h.arm.quaternion);
      }
    }
  }
}

// a limb from a to b (its mesh runs up +y, one metre long)
const _bd = new THREE.Vector3();
function bone(m, a, b) {
  _bd.copy(b).sub(a);
  const len = _bd.length() || 1e-4;
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(Y, _bd.multiplyScalar(1 / len));
  m.scale.set(1, len, 1);
}

// what you're wearing, from the rider (a race suit and gloves in the desert truck)
function driverLook(P, rider) {
  const r = rider || {};
  const skin = r.skin ?? 0xc78f6a;
  if (P && P.kind === 'race' && !P.bare) return { skin, glove: 0x18191b, cuff: P.cuff, sleeve: P.sleeve };
  return { skin, glove: r.gloves ?? null, cuff: r.gloves != null ? r.accent : r.sleeve != null ? new THREE.Color(r.sleeve).multiplyScalar(0.45) : null, sleeve: r.sleeve ?? null, shirt: r.tee ?? 0x3d5a78, watch: r.gloves == null };
}

// ------------------------------------------------------------------ the 4WDs
function carParams(spec, cw) {
  const C = spec.car;
  const y = (h) => -C.cgH + h;
  const seat = col(cw.seat ?? 0x3a3530);
  if (C.model === 'trophy') {
    return {
      kind: 'race', y,
      side: -1, dz: -0.36,
      sill: y(1.24), roofIn: y(1.84),
      hwIn: 0.7, hwTop: 0.68,
      scrB: [0.55, y(1.27)], scrT: [0.1, y(1.8)],
      bX: -0.62, rearX: -0.7,
      eye: [-0.36, y(1.69)],
      wheel: { x: 0.14, y: y(1.385), a: 0.32, r: 0.17, style: 'race' },
      dashX: 0.3,
      seatX: -0.3, cushY: y(0.97), seat,
      dash: 0x2b2d30, dashTop: 0x161718, door: 0x8f959b, head: 0x1d1e20, pillar: 0x2a2c2f,
      cut: { x0: -0.72, x1: 0.5, y0: y(0.9), y1: y(1.38), hz: 0.83 },
      speedMax: 200, rpmMax: 8, red: 7,
      cuff: col(cw.accent ?? 0xd42a1e), sleeve: col(cw.accent ?? 0xd42a1e),
    };
  }
  if (C.model === 'goanna') {
    // a rock buggy: you sit in the open frame (the model's own tubes are the
    // cage), behind a bar of a dash with a display and a row of switches
    return {
      kind: 'race', bare: true, y,
      side: 1, dz: 0.31,
      sill: y(1.16), roofIn: y(1.84),
      hwIn: 0.56, hwTop: 0.54,
      scrB: [0.68, y(1.15)], scrT: [0.24, y(1.82)],
      bX: -0.9, rearX: -0.92,
      eye: [-0.3, y(1.6)],
      wheel: { x: 0.16, y: y(1.29), a: 0.32, r: 0.17, style: 'race' },
      dashX: 0.42,
      seatX: -0.3, cushY: y(0.87), seat,
      dash: 0x2b2d30, dashTop: 0x161718, door: 0x8f959b, head: 0x1d1e20, pillar: 0x2a2c2f,
      cut: { x0: 0, x1: 0, y0: y(0.625), y1: y(0.63), hz: 0 }, // (nothing to cut away: there is no body)
      speedMax: 140, rpmMax: 6, red: 5.6,
    };
  }
  if (C.model === 'ringer') {
    // the station ute: the old wagons' kind of cab, with no back seat
    const yu = (h) => y(h + 0.07);
    return {
      kind: 'road', y: yu, noBack: true,
      side: 1, dz: 0.42,
      sill: yu(1.24), roofIn: yu(1.82),
      hwIn: 0.8, hwTop: 0.76,
      scrB: [0.58, yu(1.235)], scrT: [0.28, yu(1.79)],
      bX: -0.64, rearX: -0.75,
      eye: [-0.28, yu(1.64)],
      wheel: { x: 0.17, y: yu(1.32), a: 0.5, r: 0.2, style: 'road' },
      dashX: 0.3,
      seatX: -0.25, cushY: yu(0.92), seat,
      dash: 0x4d4a45, dashTop: 0x262422, door: 0x5d5952, head: 0xb3ad9f, pillar: 0x7a7468,
      cut: { x0: -0.76, x1: 0.53, y0: yu(0.82), y1: yu(1.42), hz: 0.86 },
      speedMax: 160, rpmMax: 5, red: 4,
    };
  }
  if (C.model === 'gq') {
    return {
      kind: 'road', y,
      side: 1, dz: 0.42,
      sill: y(1.22), roofIn: y(1.81),
      hwIn: 0.8, hwTop: 0.78,
      scrB: [0.6, y(1.22)], scrT: [0.3, y(1.785)],
      bX: -0.62, rearX: -2.3,
      eye: [-0.3, y(1.635)],
      wheel: { x: 0.17, y: y(1.31), a: 0.5, r: 0.19, style: 'road' },
      dashX: 0.3,
      seatX: -0.25, cushY: y(0.92), seat,
      dash: 0x55514b, dashTop: 0x2c2a27, door: 0x6a655d, head: 0xaba596, pillar: 0x777164,
      cut: { x0: -3.2, x1: 0.55, y0: y(0.82), y1: y(1.42), hz: 0.86 },
      speedMax: 180, rpmMax: 5, red: 4.3,
    };
  }
  return {
    kind: 'road', y,
    side: 1, dz: 0.42,
    sill: y(1.21), roofIn: y(1.81),
    hwIn: 0.8, hwTop: 0.74,
    scrB: [0.68, y(1.21)], scrT: [0.36, y(1.775)],
    bX: -0.55, rearX: -2.2,
    eye: [-0.22, y(1.625)],
    wheel: { x: 0.24, y: y(1.3), a: 0.46, r: 0.19, style: 'road' },
    dashX: 0.36,
    seatX: -0.2, cushY: y(0.91), seat,
    dash: 0x5a5b5c, dashTop: 0x2a2b2c, door: 0x6c6c69, head: 0xa7a296, pillar: 0x75726a,
    cut: { x0: -3.2, x1: 0.63, y0: y(0.8), y1: y(1.34), hz: 0.855 },
    speedMax: 180, rpmMax: 5, red: 4,
  };
}

export class CarCockpit {
  constructor(spec, cw, rider) {
    const P = carParams(spec, cw);
    this.P = P;
    this.spec = spec;
    const g = (this.group = new THREE.Group());
    g.name = 'cockpit';
    const dz = P.dz;
    this.eye = new THREE.Vector3(P.eye[0], P.eye[1], dz);
    // looking back: head turned, eyes toward the middle of the car
    this.eyeBack = new THREE.Vector3(P.eye[0] + 0.1, P.eye[1] + 0.03, dz * 0.2);
    this.dials = [];
    this.screens = [];
    this.textures = [];
    const trim = [], cloth = [], shiny = [], satin = [];
    if (P.kind === 'race') this.buildRace(P, trim, cloth, shiny, satin);
    else this.buildRoad(P, trim, cloth, shiny, satin);
    this.buildSeats(P, trim, cloth);
    if (trim.length) g.add(mesh(merge(trim), MAT.trim));
    if (cloth.length) g.add(mesh(merge(cloth), MAT.cloth));
    if (shiny.length) g.add(mesh(merge(shiny), MAT.shiny));
    if (satin.length) g.add(mesh(merge(satin), MAT.satin));
    const w = P.wheel;
    this.driver = new Driver(g, { x: w.x, y: w.y, z: dz, a: w.a, r: w.r, style: w.style }, this.eye, driverLook(P, rider));
    // a whisper of glass so the screen still reads as glass
    const [sx, sy] = P.scrB, [tx, ty] = P.scrT;
    g.add(mesh(quad([[sx + 0.01, sy + 0.01, -P.hwIn - 0.04], [sx + 0.01, sy + 0.01, P.hwIn + 0.04], [tx + 0.01, ty + 0.01, P.hwTop + 0.04], [tx + 0.01, ty + 0.01, -P.hwTop - 0.04]], 0xffffff), MAT.glass));
    this.speed = 0;
    this.rpm = 0;
    // the box inside the cabin where the body's solid top is cut away
    this.cut = P.cut;
  }

  // ---- a road 4WD: moulded dash, a hooded binnacle, door cards, headliner
  buildRoad(P, trim, cloth, shiny, satin) {
    const { y, dz, hwIn, hwTop } = P;
    const [sx, sy] = P.scrB, [tx, ty] = P.scrT;
    const dx = P.dashX;
    const W = hwIn * 2;
    // the dash: a soft top running down into the screen, a face, a lower
    trim.push(prof([[sx + 0.08, sy - 0.06], [sx + 0.02, sy + 0.005], [dx + 0.08, sy + 0.035], [dx + 0.015, sy + 0.03], [dx - 0.005, sy - 0.01], [dx - 0.005, sy - 0.07], [dx + 0.06, sy - 0.07]], W, 0, P.dashTop, 0.01));
    trim.push(prof([[dx + 0.06, sy - 0.065], [dx - 0.002, sy - 0.065], [dx + 0.01, sy - 0.29], [dx + 0.09, sy - 0.38], [dx + 0.2, sy - 0.4], [dx + 0.2, sy - 0.065]], W, 0, P.dash, 0.008));
    // a chrome-look strip along the face, and the glovebox
    satin.push(box(0.006, 0.006, W - 0.1, dx - 0.009, sy - 0.068, 0, 0x8d9094));
    const gbz = -P.side * 0.42;
    trim.push(box(0.008, 0.14, 0.36, dx + 0.004, sy - 0.17, gbz, P.dash), box(0.006, 0.01, 0.06, dx - 0.002, sy - 0.11, gbz, 0x2c2c2c));
    // vents: one at each end, two in the middle
    const vent = (z, w) => {
      trim.push(box(0.012, 0.06, w, dx - 0.003, sy - 0.035, z, 0x151515));
      for (let i = 0; i < 4; i++) trim.push(box(0.016, 0.004, w - 0.01, dx - 0.006, sy - 0.057 + i * 0.015, z, 0x3a3a3a));
    };
    vent(hwIn - 0.12, 0.13);
    vent(-hwIn + 0.12, 0.13);
    vent(0.06, 0.1);
    vent(-0.06, 0.1);
    // the centre stack: radio, heater, then down into the console
    trim.push(box(0.05, 0.28, 0.3, dx - 0.005, sy - 0.21, 0, P.dashTop));
    trim.push(box(0.012, 0.055, 0.19, dx - 0.032, sy - 0.135, 0, 0x121212)); // the radio
    for (const z of [-0.075, 0.075]) shiny.push(cyl(0.011, 0.011, 0.014, dx - 0.04, sy - 0.135, z, 0x9a9da2, 10, 0, Math.PI / 2));
    const radio = makeScreen(0.08, 0.022, 128, 36, (x, w, h) => {
      x.fillStyle = '#1a0d02';
      x.fillRect(0, 0, w, h);
      x.fillStyle = '#ff9c2a';
      x.font = '700 24px monospace';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText('FM 96.1', w / 2, h / 2 + 1);
    });
    this.addScreen(radio, [dx - 0.039, sy - 0.132, 0], [dx - 1, sy - 0.132, 0]);
    for (let i = 0; i < 3; i++) shiny.push(cyl(0.014, 0.014, 0.016, dx - 0.04, sy - 0.215, -0.08 + i * 0.08, 0x2a2a2a, 12, 0, Math.PI / 2));
    // the binnacle: a hood over the gauges in front of the driver
    const bx = dx + 0.115;
    trim.push(prof([[bx + 0.05, sy + 0.02], [bx + 0.05, sy + 0.165], [bx + 0.02, sy + 0.19], [bx - 0.06, sy + 0.192], [bx - 0.078, sy + 0.175], [bx - 0.064, sy + 0.166], [bx + 0.002, sy + 0.16], [bx + 0.002, sy + 0.02]], 0.46, dz, P.dashTop, 0.012));
    trim.push(box(0.01, 0.15, 0.44, bx, sy + 0.09, dz, 0x0e0e0f));
    // the gauges, aimed at your eyes
    const eye = this.eye;
    const cy = sy + 0.09;
    const tach = makeDial({ max: P.rpmMax, major: 1, minor: 0.5, red: P.red, label: 'x1000 r/min' }, 0.052);
    const spd = makeDial({ max: P.speedMax, major: 20, minor: 10, label: 'km/h', numSize: 0.1 }, 0.052);
    const fuel = makeDial({ max: 1, major: 0.5, minor: 0.25, a0: 200, sw: 140, ends: ['E', 'F'], label: 'FUEL', labelY: 0.35, labelSize: 0.13 }, 0.027);
    const temp = makeDial({ max: 1, major: 0.5, minor: 0.25, a0: 200, sw: 140, ends: ['C', 'H'], label: 'TEMP', labelY: 0.35, labelSize: 0.13 }, 0.027);
    this.addDial(tach, [bx - 0.03, cy, dz - 0.088], eye, 'rpm');
    this.addDial(spd, [bx - 0.03, cy, dz + 0.088], eye, 'speed');
    this.addDial(fuel, [bx - 0.024, cy - 0.012, dz - 0.178], eye, 'fuel');
    this.addDial(temp, [bx - 0.024, cy - 0.012, dz + 0.178], eye, 'temp');
    // the drive display between them: 4H/4L, the gear, lockers
    const lcd = makeScreen(0.05, 0.03, 128, 76, (x, w, h, s) => {
      x.fillStyle = '#04140c';
      x.fillRect(0, 0, w, h);
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillStyle = '#7dffb0';
      x.font = '700 34px monospace';
      x.fillText(s ? s.a : '4H', w / 2, h * 0.32);
      x.font = '700 24px monospace';
      x.fillStyle = s && s.lk ? '#ffb347' : '#7dffb0';
      x.fillText(s ? s.b : 'D', w / 2, h * 0.75);
    }, 0.45, 1.1);
    this.lcd = lcd;
    this.addScreen(lcd, [bx - 0.026, cy - 0.022, dz], eye);
    // warning lights along the bottom of the cluster
    for (let i = 0; i < 6; i++) trim.push(box(0.004, 0.008, 0.014, bx - 0.009, sy + 0.028, dz - 0.07 + i * 0.028, [0x3a1010, 0x103a14, 0x3a2a08, 0x10203a, 0x3a1010, 0x2a2a2a][i]));

    // the A pillars, the header, the headliner and its edges
    for (const s of [-1, 1]) {
      trim.push(tube([sx - 0.005, sy + 0.01, s * (hwIn - 0.015)], [tx + 0.005, ty - 0.01, s * (hwTop - 0.01)], 0.042, P.pillar, 10));
      // the cant rail: headliner down to the top of the door glass
      trim.push(quad([[tx - 0.02, ty - 0.01, s * hwTop], [P.rearX, ty - 0.005, s * hwTop], [P.rearX, ty - 0.11, s * (hwTop + 0.03)], [tx - 0.04, ty - 0.1, s * (hwTop + 0.03)]], P.pillar));
      // B pillar trim
      trim.push(box(0.12, ty - P.sill, 0.03, P.bX, (ty + P.sill) / 2, s * (hwTop + 0.02), P.pillar));
      // a grab handle over each door
      trim.push(tube([-0.05, ty - 0.1, s * (hwTop - 0.005)], [-0.32, ty - 0.1, s * (hwTop - 0.005)], 0.011, 0x3a3a3a, 6));
    }
    trim.push(soft(0.07, 0.05, hwTop * 2, tx - 0.025, ty - 0.012, 0, P.head, 0.02));
    trim.push(quad([[tx - 0.05, ty + 0.005, -hwTop], [tx - 0.05, ty + 0.005, hwTop], [P.rearX, ty + 0.02, hwTop], [P.rearX, ty + 0.02, -hwTop]], P.head));
    // the sun visors, folded up, and the mirror
    for (const s of [-1, 1]) trim.push(soft(0.17, 0.016, 0.36, tx - 0.13, ty - 0.012, s * 0.4, P.head, 0.008).rotateZ(0));
    trim.push(soft(0.12, 0.03, 0.2, tx - 0.11, ty - 0.008, 0, 0x5a5650, 0.012)); // the roof console
    shiny.push(cyl(0.008, 0.008, 0.05, tx - 0.04, ty - 0.045, 0, 0x2a2a2a, 8));
    {
      const mz = 0, mx = tx - 0.045, my = ty - 0.085;
      const m = aimAt(new THREE.Vector3(mx, my, mz), new THREE.Vector3(this.eye.x, this.eye.y, (this.eye.z + mz) / 2));
      trim.push(xf(soft(0.2, 0.064, 0.03, 0, 0, -0.012, 0x1e1e1e, 0.012), m));
      this.group.add(mesh(xf(new THREE.PlaneGeometry(0.186, 0.052).translate(0, 0, 0.0045), m), MAT.mirror));
    }

    // door cards with a sill cap, an armrest and a handle
    const [fx0] = P.scrB;
    for (const s of [-1, 1]) {
      const z = s * (hwIn + 0.005);
      trim.push(quad([[fx0 - 0.04, P.sill - 0.44, z], [fx0 - 0.04, P.sill, z], [P.rearX + 0.1, P.sill, z], [P.rearX + 0.1, P.sill - 0.44, z]], P.door));
      trim.push(soft(fx0 - P.rearX - 0.16, 0.03, 0.075, (fx0 + P.rearX) / 2 + 0.02, P.sill + 0.002, s * (hwIn - 0.025), P.dashTop, 0.012));
      trim.push(soft(0.42, 0.045, 0.08, P.eye[0] + 0.12, P.sill - 0.19, s * (hwIn - 0.04), P.dashTop, 0.018));
      shiny.push(box(0.07, 0.016, 0.012, P.eye[0] + 0.42, P.sill - 0.1, s * (hwIn - 0.006), 0xa7aaae));
      trim.push(soft(0.07, 0.22, 0.03, fx0 - 0.07, P.sill - 0.12, s * (hwIn - 0.012), P.dashTop, 0.01)); // the mirror trim in the corner
    }
    // the column, its shroud and the stalks
    const w = P.wheel;
    const cd = new THREE.Vector3(Math.cos(w.a), -Math.sin(w.a), 0);
    const c0 = new THREE.Vector3(w.x, w.y, dz).addScaledVector(cd, 0.06), c1 = new THREE.Vector3(w.x, w.y, dz).addScaledVector(cd, 0.32);
    trim.push(tube(c0.toArray(), c1.toArray(), 0.05, 0x1c1c1d, 10, 0.055));
    for (const s of [-1, 1]) trim.push(tube(c0.clone().addScaledVector(cd, 0.04).toArray(), c0.clone().addScaledVector(cd, 0.04).add(new THREE.Vector3(-0.02, 0.01, s * 0.13)).toArray(), 0.006, 0x2a2a2a, 6));
    // the console: the gear lever, the transfer lever and the handbrake
    trim.push(box(0.5, 0.2, 0.26, -0.02, P.cushY + 0.02, 0, P.dashTop));
    trim.push(box(0.22, 0.05, 0.28, dx - 0.12, sy - 0.33, 0, P.dashTop));
    shiny.push(cyl(0.008, 0.008, 0.2, dx - 0.18, sy - 0.27, 0.02 * P.side, 0x2a2a2a, 8, 0, 0.2));
    shiny.push(tint(new THREE.SphereGeometry(0.025, 12, 10).translate(dx - 0.2, sy - 0.17, 0.02 * P.side), 0x1a1a1a));
    shiny.push(cyl(0.007, 0.007, 0.17, dx - 0.26, sy - 0.29, -0.06 * P.side, 0x2a2a2a, 8, 0, 0.3));
    shiny.push(tint(new THREE.SphereGeometry(0.02, 12, 10).translate(dx - 0.29, sy - 0.21, -0.06 * P.side), 0x1a1a1a));
    trim.push(box(0.24, 0.03, 0.035, -0.1, P.cushY + 0.14, -0.08 * P.side, 0x262626));
  }

  // ---- a race truck: a cage, an aluminium dash, a race display, switches
  buildRace(P, trim, cloth, shiny, satin) {
    const { y, dz, hwIn, hwTop } = P;
    const [sx, sy] = P.scrB, [tx, ty] = P.scrT;
    const dx = P.dashX;
    const W = hwIn * 2;
    const tubeC = 0x2a2c2f;
    // a flat dash panel, leaning back, with a carbon top
    trim.push(prof([[sx + 0.05, sy - 0.04], [sx, sy + 0.012], [dx + 0.06, sy + 0.035], [dx + 0.01, sy + 0.03], [dx + 0.01, sy - 0.02], [dx + 0.08, sy - 0.02]], W, 0, P.dashTop, 0.008));
    satin.push(prof([[dx + 0.012, sy + 0.01], [dx - 0.012, sy + 0.01], [dx + 0.03, sy - 0.24], [dx + 0.055, sy - 0.24]], W - 0.02, 0, P.door, 0.004));
    // rivets along the panel's top edge
    for (let i = 0; i < 16; i++) shiny.push(cyl(0.004, 0.004, 0.004, dx - 0.012, sy + 0.0, -hwIn + 0.06 + (i * (W - 0.12)) / 15, 0x6a6e73, 6, 0, Math.PI / 2));
    // the cage: header bar, dash bar, door bars, the roof
    // (a bare frame is its own cage: nothing more to draw)
    for (const s of P.bare ? [] : [-1, 1]) {
      trim.push(tube([0.42, sy - 0.32, s * (hwIn - 0.02)], [-0.55, sy + 0.08, s * (hwIn - 0.02)], 0.024, tubeC));
      trim.push(tube([0.42, sy + 0.02, s * (hwIn - 0.02)], [-0.55, sy - 0.3, s * (hwIn - 0.02)], 0.024, tubeC));
      trim.push(tube([-0.6, sy - 0.35, s * (hwIn - 0.04)], [-0.6, ty + 0.01, s * (hwTop - 0.03)], 0.028, tubeC)); // B hoop
      trim.push(tube([tx - 0.02, ty + 0.0, s * (hwTop - 0.03)], [-0.6, ty + 0.01, s * (hwTop - 0.03)], 0.026, tubeC));
      // inner door skins (aluminium)
      satin.push(quad([[0.5, sy - 0.36, s * hwIn], [0.5, sy + 0.005, s * hwIn], [-0.62, sy + 0.005, s * hwIn], [-0.62, sy - 0.36, s * hwIn]], 0x9ba1a7));
    }
    trim.push(tube([dx + 0.1, sy - 0.12, -hwIn + 0.02], [dx + 0.1, sy - 0.12, hwIn - 0.02], 0.026, tubeC));
    if (!P.bare) {
      trim.push(tube([tx - 0.02, ty, -hwTop + 0.03], [tx - 0.02, ty, hwTop - 0.03], 0.026, tubeC));
      trim.push(tube([-0.6, ty + 0.01, -hwTop + 0.03], [-0.6, ty + 0.01, hwTop - 0.03], 0.028, tubeC));
      trim.push(tube([tx - 0.02, ty, 0], [-0.6, ty + 0.01, 0], 0.022, tubeC)); // a roof bar down the middle
      // the roof skin and the header strip
      trim.push(quad([[tx - 0.01, ty + 0.02, -hwTop], [tx - 0.01, ty + 0.02, hwTop], [P.rearX, ty + 0.035, hwTop], [P.rearX, ty + 0.035, -hwTop]], P.head));
      trim.push(box(0.04, 0.05, hwTop * 2, tx + 0.005, ty - 0.005, 0, P.head));
      // the screen pillars (fibreglass, over the cage's own A pillars)
      for (const s of [-1, 1]) trim.push(tube([sx - 0.01, sy + 0.01, s * (hwIn - 0.01)], [tx + 0.01, ty - 0.01, s * (hwTop - 0.005)], 0.03, P.dashTop, 8));
    }

    // the race display in front of the driver: shift lights, gear, speed
    const eye = this.eye;
    const disp = makeScreen(0.19, 0.095, 256, 128, (x, w, h, s) => {
      x.fillStyle = '#050607';
      x.fillRect(0, 0, w, h);
      const rpmK = s ? s.rpm : 0;
      // shift lights
      for (let i = 0; i < 10; i++) {
        const on = rpmK > 0.55 + i * 0.045;
        const c = i < 4 ? '#36e06a' : i < 7 ? '#ffcc33' : '#ff3b30';
        x.fillStyle = on ? c : '#1a1c1f';
        x.beginPath();
        x.arc(20 + i * 24, 14, 8, 0, Math.PI * 2);
        x.fill();
      }
      // a bar for the revs
      x.fillStyle = '#1c2026';
      x.fillRect(12, 30, w - 24, 12);
      x.fillStyle = rpmK > 0.9 ? '#ff3b30' : '#35b7ff';
      x.fillRect(12, 30, (w - 24) * clamp(rpmK, 0, 1), 12);
      x.textBaseline = 'middle';
      x.textAlign = 'center';
      x.fillStyle = '#ffffff';
      x.font = '700 64px Arial, sans-serif';
      x.fillText(s ? s.gear : 'N', w / 2, 88);
      x.font = '700 30px Arial, sans-serif';
      x.textAlign = 'left';
      x.fillText(s ? String(s.kmh) : '0', 12, 88);
      x.font = '600 14px Arial, sans-serif';
      x.fillStyle = '#9aa3ad';
      x.fillText('KM/H', 14, 114);
      x.textAlign = 'right';
      x.font = '700 22px Arial, sans-serif';
      x.fillStyle = '#ffffff';
      x.fillText(s ? s.rpmTxt : '0', w - 12, 84);
      x.font = '600 14px Arial, sans-serif';
      x.fillStyle = '#9aa3ad';
      x.fillText('RPM', w - 14, 110);
    }, 0.55, 1.15);
    this.race = disp;
    // (up on a pod over the column, so it shows through the top of the wheel)
    const dX = dx + 0.03, dY = eye.y - Math.tan(0.37) * (dX - eye.x);
    trim.push(soft(0.21, 0.115, 0.03, 0, 0, -0.018, 0x0c0c0d, 0.008).applyMatrix4(aimAt(new THREE.Vector3(dX, dY, dz), eye)));
    trim.push(box(0.05, dY - sy - 0.02, 0.06, dX + 0.02, (dY + sy) / 2, dz, 0x1a1b1d));
    this.addScreen(disp, [dX, dY, dz], eye);
    // the GPS plotter in the middle, with the track drawn on it
    const gps = makeScreen(0.2, 0.13, 256, 168, (x, w, h) => {
      const gr = x.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, '#b9a27a');
      gr.addColorStop(1, '#8d7a58');
      x.fillStyle = gr;
      x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(70,52,30,0.35)';
      x.lineWidth = 1;
      for (let i = 0; i < 9; i++) {
        x.beginPath();
        x.moveTo(0, i * 21);
        x.bezierCurveTo(w * 0.3, i * 21 + 18, w * 0.6, i * 21 - 14, w, i * 21 + 6);
        x.stroke();
      }
      x.strokeStyle = '#d9341f';
      x.lineWidth = 5;
      x.beginPath();
      x.moveTo(20, h - 20);
      x.bezierCurveTo(70, 40, 140, 150, 236, 26);
      x.stroke();
      x.fillStyle = '#1b62d8';
      x.beginPath();
      x.moveTo(128, 82);
      x.lineTo(118, 104);
      x.lineTo(128, 98);
      x.lineTo(138, 104);
      x.closePath();
      x.fill();
      x.fillStyle = 'rgba(0,0,0,0.65)';
      x.fillRect(0, 0, w, 22);
      x.fillStyle = '#ffffff';
      x.font = '700 14px Arial, sans-serif';
      x.fillText('TRK  RM 47   ALT 12m', 8, 16);
    }, 0.5, 1.05);
    const gz = dz - P.side * 0.4;
    const gY = sy + 0.11;
    trim.push(soft(0.22, 0.15, 0.03, 0, 0, -0.018, 0x111112, 0.008).applyMatrix4(aimAt(new THREE.Vector3(dx + 0.05, gY, gz), eye)));
    trim.push(box(0.04, 0.1, 0.04, dx + 0.07, sy + 0.03, gz, 0x1a1b1d));
    this.addScreen(gps, [dx + 0.05, gY, gz], eye);
    // a switch panel under it: two rows of toggles with guards
    {
      const m = aimAt(new THREE.Vector3(dx + 0.02, sy - 0.12, gz), eye);
      trim.push(xf(box(0.26, 0.11, 0.01, 0, 0, -0.006, 0x1a1b1d), m));
      for (let r = 0; r < 2; r++)
        for (let i = 0; i < 6; i++) {
          const px = -0.1 + i * 0.04, py = 0.025 - r * 0.05;
          shiny.push(xf(cyl(0.004, 0.003, 0.022, px, py + 0.006, 0.01, 0xd0d3d6, 6, 0.9), m));
          trim.push(xf(box(0.018, 0.006, 0.004, px, py - 0.018, 0.002, [0xd42a1e, 0x2c8be0, 0xf2c230, 0xffffff][(i + r) % 4]), m));
        }
    }
    // the column (straight into the dash) and the shifter
    const w = P.wheel;
    const cd = new THREE.Vector3(Math.cos(w.a), -Math.sin(w.a), 0);
    const c0 = new THREE.Vector3(w.x, w.y, dz).addScaledVector(cd, 0.08), c1 = new THREE.Vector3(w.x, w.y, dz).addScaledVector(cd, 0.3);
    shiny.push(tube(c0.toArray(), c1.toArray(), 0.022, 0x7d8288, 10));
    trim.push(box(0.36, 0.2, 0.2, -0.05, P.cushY + 0.02, 0, 0x1d1e20)); // the tunnel
    shiny.push(cyl(0.01, 0.01, 0.3, 0.02, P.cushY + 0.22, -P.side * 0.02 + dz * 0.0, 0x9aa0a6, 8, 0, 0.25));
    shiny.push(tint(new THREE.SphereGeometry(0.028, 12, 10).translate(-0.016, P.cushY + 0.36, 0), 0x111111));
  }

  // ---- seats (both kinds), the back seat and the floor
  buildSeats(P, trim, cloth) {
    const { y } = P;
    const race = P.kind === 'race';
    const fy = P.cut.y0 + 0.01;
    cloth.push(quad([[P.scrB[0] + 0.05, fy, -P.hwIn], [P.scrB[0] + 0.05, fy, P.hwIn], [P.rearX, fy, P.hwIn], [P.rearX, fy, -P.hwIn]], race ? 0x55595e : 0x262626));
    for (const s of [-1, 1]) {
      const z = s * Math.abs(P.dz);
      const x = P.seatX, cy = P.cushY;
      cloth.push(soft(0.5, 0.11, 0.5, x, cy - 0.05, z, P.seat, 0.04));
      const back = soft(0.12, race ? 0.78 : 0.62, race ? 0.52 : 0.5, 0, 0, 0, P.seat, 0.04).rotateZ(0.2).translate(x - 0.26, cy + (race ? 0.36 : 0.3), z);
      cloth.push(back);
      if (race) {
        // bolsters on a race bucket
        for (const t of [-1, 1]) cloth.push(soft(0.32, 0.5, 0.07, x - 0.12, cy + 0.2, z + t * 0.25, P.seat, 0.03).rotateZ(0));
        trim.push(box(0.04, 0.6, 0.05, x - 0.18, cy + 0.38, z - 0.1, 0x2b2d30), box(0.04, 0.6, 0.05, x - 0.18, cy + 0.38, z + 0.1, 0x2b2d30)); // harness
      } else {
        cloth.push(soft(0.1, 0.16, 0.26, x - 0.35, cy + 0.68, z, P.seat, 0.04).rotateZ(0.12)); // head rest
        trim.push(cyl(0.006, 0.006, 0.1, x - 0.34, cy + 0.58, z - 0.07, 0x9a9a9a, 6), cyl(0.006, 0.006, 0.1, x - 0.34, cy + 0.58, z + 0.07, 0x9a9a9a, 6));
      }
    }
    if (!race && !P.noBack) {
      // the back seat
      cloth.push(soft(0.5, 0.12, 1.5, -1.2, y(0.86), 0, P.seat, 0.05));
      cloth.push(soft(0.12, 0.6, 1.5, -1.47, y(1.18), 0, P.seat, 0.05).rotateZ(0));
      for (const z of [-0.5, 0, 0.5]) cloth.push(soft(0.1, 0.13, 0.24, -1.5, y(1.56), z, P.seat, 0.04));
    }
  }

  addDial(d, pos, eye, kind) {
    d.group.applyMatrix4(aimAt(new THREE.Vector3(...pos), eye));
    d.kind = kind;
    this.group.add(d.group);
    this.dials.push(d);
    if (d.tex) this.textures.push(d.tex);
  }

  addScreen(sc, pos, target) {
    const t = Array.isArray(target) ? new THREE.Vector3(...target) : target;
    sc.mesh.applyMatrix4(aimAt(new THREE.Vector3(...pos), t));
    this.group.add(sc.mesh);
    this.screens.push(sc);
    if (sc.tex) this.textures.push(sc.tex);
  }

  // T: the car's physics telemetry
  update(T, dt) {
    const P = this.P;
    // the wheel turns about 14 times the road wheels
    this.driver.update((T.steerAngle || 0) * 14, dt);
    // gauges
    const kmh = (T.speed || 0) * 3.6;
    this.speed = damp(this.speed, kmh, 8, dt);
    const rpm = T.rpm || 0;
    this.rpm = damp(this.rpm, rpm / 1000, 10, dt);
    for (const g of this.dials) {
      if (g.kind === 'speed') g.set(this.speed);
      else if (g.kind === 'rpm') g.set(this.rpm);
      else if (g.kind === 'fuel') g.set(0.72);
      else if (g.kind === 'temp') g.set(0.48 + 0.04 * clamp(this.rpm / P.rpmMax, 0, 1));
    }
    if (this.lcd) {
      const a = (T.awd ? (T.low ? '4L' : '4H') : '2H');
      const gear = T.reverse ? 'R' : T.manual ? String(T.gear || 1) : 'D' + (T.gear || 1);
      const lk = T.lockName && T.lockName !== 'OPEN';
      const b = lk ? T.lockName.replace('REAR', 'R').replace('BOTH', 'F+R').slice(0, 5) : gear;
      this.lcd.redraw({ a, b, lk }, a + b);
    }
    if (this.race) {
      this._rt = (this._rt || 0) + dt;
      if (this._rt > 1 / 20) {
        this._rt = 0;
        const rk = rpm / (this.spec.car.redline || 7000);
        const gear = T.reverse ? 'R' : String(T.gear || 1);
        const s = { rpm: rk, gear, kmh: Math.round(kmh), rpmTxt: String(Math.round(rpm / 50) * 50) };
        this.race.redraw(s, s.gear + s.kmh + s.rpmTxt);
      }
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && LIT.has(o.material)) {
        LIT.delete(o.material);
        o.material.dispose();
      }
    });
    for (const t of this.textures) t.dispose();
  }
}

// ------------------------------------------------------------------ the boats
// Where you sit or stand at each boat's helm and what's in front of you, as
// changes from the defaults (metres, in the boat's own frame): eye [x, y, z]
// moves your eyes; wheel [ahead, down, column angle] places the wheel from
// your eyes; dash [ahead, up] places the gauges from the wheel, or dashAt
// [x, y] from the helm (on top of a console); pitch is how far you look down.
const BOAT_FP = {
  // standing at a centre console: gauges on its top, the wheel on its back
  cat37: { eye: [0.12, 0.08, 0], wheel: [0.32, -0.52, 0.8], dashAt: [0.68, 1.56], stand: 0.12, plotZ: 0.4, pitch: -0.3 },
  rib50: {},
  cigarette: {},
  racer: {},
  jetboat: {},
  lumpy: {},
  // leaning on the bolster: up over the tall black console
  mx37: { eye: [0.08, 0.5, 0], wheel: [0.55, -0.68, 0.62], dashAt: [0.9, 1.45], stand: 0.1, plotZ: -0.4, pitch: -0.24 },
  jethydro: {},
  turbinecat: {},
  hydro: {},
  cruise: { bridge: true, wheel: [0.5, -0.66, 0.95], r: 0.15, style: 'race', dash: [0.3, 0.1], plotter: false, pitch: -0.26 },
};

function plotterDraw(x, w, h) {
  x.fillStyle = '#1d5c8f';
  x.fillRect(0, 0, w, h);
  // depth bands and the land
  x.fillStyle = '#2a73ad';
  x.beginPath();
  x.ellipse(w * 0.62, h * 0.48, w * 0.44, h * 0.34, 0.3, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#e8d49a';
  x.beginPath();
  x.moveTo(w, 0);
  x.lineTo(w * 0.72, 0);
  x.bezierCurveTo(w * 0.8, h * 0.25, w * 0.68, h * 0.4, w * 0.86, h * 0.62);
  x.bezierCurveTo(w * 0.94, h * 0.75, w * 0.9, h, w, h);
  x.closePath();
  x.fill();
  x.strokeStyle = 'rgba(255,255,255,0.35)';
  x.setLineDash([6, 6]);
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(w * 0.1, h * 0.9);
  x.lineTo(w * 0.45, h * 0.5);
  x.lineTo(w * 0.62, h * 0.18);
  x.stroke();
  x.setLineDash([]);
  x.fillStyle = '#ff7b1c';
  x.beginPath();
  x.moveTo(w * 0.45, h * 0.44);
  x.lineTo(w * 0.42, h * 0.56);
  x.lineTo(w * 0.45, h * 0.53);
  x.lineTo(w * 0.48, h * 0.56);
  x.closePath();
  x.fill();
  x.fillStyle = 'rgba(0,0,0,0.6)';
  x.fillRect(0, h - 26, w, 26);
  x.fillStyle = '#ffffff';
  x.font = '700 16px Arial, sans-serif';
  x.fillText('SOG 0.0   DEPTH 8.4m   HDG 042', 8, h - 8);
}

export class BoatHelm {
  constructor(model, spec, rider) {
    const b = model.b, H = b.helm;
    const cfg = BOAT_FP[spec.boat] || {};
    const stand = !!b.stand;
    const g = (this.group = new THREE.Group());
    g.name = 'helm';
    this.spec = spec;
    const eye = (this.eye = new THREE.Vector3(H.x - 0.12, H.y + (stand ? 1.66 : 1.2), H.z));
    if (cfg.eye) eye.add(new THREE.Vector3(...cfg.eye));
    this.eyeBack = eye.clone();
    this.pitch = cfg.pitch ?? -0.105;
    const wo = cfg.wheel || (stand ? [0.45, -0.6, 0.85] : [0.5, -0.4, 0.55]);
    const w = { x: eye.x + wo[0], y: eye.y + wo[1], z: eye.z, a: wo[2], r: cfg.r ?? 0.19, style: cfg.style || 'boat' };
    this.driver = new Driver(g, w, eye, driverLook(null, rider));
    this.dials = [];
    this.screens = [];
    this.textures = [];
    const trim = [], shiny = [];
    // the column, into a pod on the console
    const cd = new THREE.Vector3(Math.cos(w.a), -Math.sin(w.a), 0);
    const c0 = new THREE.Vector3(w.x, w.y, w.z).addScaledVector(cd, 0.05), c1 = c0.clone().addScaledVector(cd, 0.24);
    shiny.push(tube(c0.toArray(), c1.toArray(), 0.026, 0xb9bdc2, 10));
    trim.push(xf(soft(0.12, 0.12, 0.12, 0, 0, 0, 0x16191c, 0.03), new THREE.Matrix4().makeRotationZ(-w.a).setPosition(c1.x, c1.y, c1.z)));
    // the gauges in a panel over the wheel: revs, speed, trim
    const [ddx, ddy] = cfg.dashAt ? [H.x + cfg.dashAt[0] - w.x, H.y + cfg.dashAt[1] - w.y] : cfg.dash || [0.32, 0.14];
    const pm = aimAt(new THREE.Vector3(w.x + ddx, w.y + ddy, w.z), eye);
    trim.push(xf(soft(0.46, 0.15, 0.05, 0, 0, -0.03, cfg.dashC ?? 0x15181b, 0.02), pm));
    // (on a console top it stands on a block)
    if (cfg.stand) trim.push(box(0.12, cfg.stand, 0.36, w.x + ddx + 0.04, w.y + ddy - 0.06 - cfg.stand / 2, w.z, 0x15181b));
    const kmh = Math.ceil(((spec.top || 20) * 3.6 * 1.12) / 20) * 20;
    const rpmMax = Math.ceil((spec.maxRpm || 6000) / 1000);
    const tach = makeDial({ max: rpmMax, major: 1, minor: 0.5, red: ((spec.maxRpm || 6000) / 1000) * 0.97, label: 'x1000 RPM', bezel: 0xc9ccd0 }, 0.055);
    const spd = makeDial({ max: kmh, major: kmh > 160 ? 40 : 20, minor: kmh > 160 ? 20 : 10, label: 'km/h', numSize: 0.1, bezel: 0xc9ccd0 }, 0.055);
    const trimD = makeDial({ max: 1, major: 0.5, minor: 0.25, a0: 200, sw: 140, ends: ['DN', 'UP'], label: 'TRIM', labelY: 0.35, labelSize: 0.13, bezel: 0xc9ccd0 }, 0.03);
    this.addDial(tach, pm, -0.1, 0.0, 'rpm');
    this.addDial(spd, pm, 0.1, 0.0, 'speed');
    this.addDial(trimD, pm, 0.0, -0.028, 'trim');
    // a chartplotter beside the gauges
    if (cfg.plotter !== false) {
      const pz = w.z + (cfg.plotZ ?? 0.38);
      const sm = aimAt(new THREE.Vector3(w.x + ddx + 0.02, w.y + ddy - 0.01, pz), eye);
      trim.push(xf(soft(0.25, 0.17, 0.04, 0, 0, -0.024, 0x111214, 0.012), sm));
      const sc = makeScreen(0.22, 0.14, 256, 164, plotterDraw, 0.5, 1.05);
      sc.mesh.applyMatrix4(sm);
      g.add(sc.mesh);
      this.screens.push(sc);
      if (sc.tex) this.textures.push(sc.tex);
    }
    // the throttle: one lever per engine (two at most), on your right
    {
      const n = Math.min(2, spec.drives || 1);
      const bx = w.x + 0.04, by = w.y - 0.06, bz = w.z + 0.34;
      trim.push(soft(0.16, 0.07, 0.11, bx, by, bz, 0x1a1d20, 0.02));
      this.levers = [];
      for (let i = 0; i < n; i++) {
        const lv = new THREE.Group();
        lv.position.set(bx, by + 0.035, bz + (n > 1 ? (i - 0.5) * 0.045 : 0));
        lv.add(mesh(merge([tint(new THREE.CylinderGeometry(0.008, 0.009, 0.15, 8).translate(0, 0.075, 0), 0xc9ccd0)]), MAT.shiny));
        lv.add(mesh(merge([tint(new THREE.SphereGeometry(0.022, 12, 10).scale(1, 0.85, n > 1 ? 1 : 1.6).translate(0, 0.155, 0), 0x111111)]), MAT.satin));
        g.add(lv);
        this.levers.push(lv);
      }
    }
    if (cfg.bridge) this.buildBridge(H, eye, trim, shiny);
    if (trim.length) g.add(mesh(merge(trim), MAT.trim));
    if (shiny.length) g.add(mesh(merge(shiny), MAT.shiny));
    this.speed = 0;
    this.rpm = 0;
    this.trim = 0;
  }

  addDial(d, frame, x, y, kind) {
    d.group.applyMatrix4(new THREE.Matrix4().multiplyMatrices(frame, new THREE.Matrix4().makeTranslation(x, y, 0.003)));
    d.kind = kind;
    this.group.add(d.group);
    this.dials.push(d);
    if (d.tex) this.textures.push(d.tex);
  }

  // ---- the cruise ship's bridge: a room across the top deck, windows all
  // round, a long console under the front windows with the screens on it
  buildBridge(H, eye, trim, shiny) {
    const y0 = H.y, y1 = H.y + 2.8; // floor and ceiling
    const wb = H.y + 1.04, wt = H.y + 2.44; // the window band
    const x0 = 39.6, x1 = 48.42, hz = 12.9;
    const wall = 0xe9ebee, floor = 0x2c3540, ceil = 0xf4f5f6;
    trim.push(quad([[x0, y0 + 0.01, -hz], [x1, y0 + 0.01, -hz], [x1, y0 + 0.01, hz], [x0, y0 + 0.01, hz]], floor));
    trim.push(quad([[x0, y1, -hz], [x1, y1, -hz], [x1, y1, hz], [x0, y1, hz]], ceil));
    // front: under and over the windows, with mullions between the panes
    trim.push(quad([[x1, y0, -hz], [x1, wb, -hz], [x1, wb, hz], [x1, y0, hz]], wall));
    trim.push(quad([[x1, wt, -hz], [x1, y1, -hz], [x1, y1, hz], [x1, wt, hz]], wall));
    for (let z = -hz; z <= hz + 0.01; z += 1.6) trim.push(box(0.1, wt - wb, 0.09, x1 - 0.02, (wb + wt) / 2, z, 0x2a2f35));
    trim.push(box(0.12, 0.06, hz * 2, x1 - 0.03, wb, 0, 0x2a2f35), box(0.12, 0.06, hz * 2, x1 - 0.03, wt, 0, 0x2a2f35));
    // the sides (the wings run out past the windows) and the back
    for (const s of [-1, 1]) {
      const z = s * hz;
      trim.push(quad([[x0, y0, z], [x0, wb, z], [x1, wb, z], [x1, y0, z]], wall));
      trim.push(quad([[x0, wt, z], [x0, y1, z], [x1, y1, z], [x1, wt, z]], wall));
      trim.push(quad([[x0, wb, z], [x0, wt, z], [39.7, wt, z], [39.7, wb, z]], wall));
      for (let x = 40; x <= 48.3; x += 1.7) trim.push(box(0.09, wt - wb, 0.1, x, (wb + wt) / 2, z - s * 0.02, 0x2a2f35));
    }
    trim.push(quad([[x0, y0, -hz], [x0, y1, -hz], [x0, y1, hz], [x0, y0, hz]], wall));
    // glass, just enough to see
    this.group.add(mesh(quad([[x1 - 0.01, wb, -hz], [x1 - 0.01, wt, -hz], [x1 - 0.01, wt, hz], [x1 - 0.01, wb, hz]], 0xffffff), MAT.glass));
    // the console: a long desk under the windows, its top leaning toward you
    const cx = eye.x + 0.62;
    trim.push(prof([[cx - 0.05, y0], [cx - 0.05, y0 + 0.82], [cx + 0.35, y0 + 0.98], [x1 - 0.05, y0 + 1.0], [x1 - 0.05, y0]], 7.5, H.z, 0x30373f, 0.02));
    // screens along it: radar, the chart, the engines
    const scr = [
      [-0.95, (x, w, h) => {
        x.fillStyle = '#061a0e';
        x.fillRect(0, 0, w, h);
        x.strokeStyle = '#2dd36f';
        x.lineWidth = 2;
        for (let r = 30; r < 130; r += 30) {
          x.beginPath();
          x.arc(w / 2, h / 2, r, 0, Math.PI * 2);
          x.stroke();
        }
        x.fillStyle = 'rgba(80,255,140,0.35)';
        x.beginPath();
        x.moveTo(w / 2, h / 2);
        x.arc(w / 2, h / 2, 120, -1.2, -0.6);
        x.closePath();
        x.fill();
        x.fillStyle = '#b8ffd0';
        for (const [a, r] of [[0.4, 60], [2.2, 95], [4.1, 40], [5.3, 110]]) x.fillRect(w / 2 + Math.cos(a) * r - 3, h / 2 + Math.sin(a) * r - 3, 6, 6);
      }],
      [0.95, plotterDraw],
    ];
    for (const [z, draw] of scr) {
      const m = aimAt(new THREE.Vector3(cx + 0.16, y0 + 0.97, H.z + z * 0.62), eye);
      trim.push(xf(soft(0.52, 0.35, 0.04, 0, 0, -0.024, 0x111214, 0.015), m));
      const sc = makeScreen(0.48, 0.31, 256, 168, draw, 0.55, 1.1);
      sc.mesh.applyMatrix4(m);
      this.group.add(sc.mesh);
      this.screens.push(sc);
      if (sc.tex) this.textures.push(sc.tex);
    }
  }

  update(T, dt) {
    this.driver.update(-(T.steerAngle || 0) * 5, dt);
    const sp = this.spec;
    this.speed = damp(this.speed, (T.speed || 0) * 3.6, 8, dt);
    const rpm = (sp.idleRpm || 700) + ((sp.maxRpm || 6000) - (sp.idleRpm || 700)) * clamp(((T.rpmN || 0) - 0.11) / 0.89, 0, 1.03) + (sp.lopeRpm || 0) * (T.lope || 0) * (T.lopeQ || 0); // (a cammed motor's revs jump with each bark)
    this.rpm = damp(this.rpm, rpm / 1000, sp.lopeRpm ? 22 : 10, dt);
    const tu = sp.trimUp || 0.3, td = sp.trimDown || 0.1;
    this.trim = damp(this.trim, clamp(((T.trimAngle || 0) + td) / (tu + td), 0, 1), 6, dt);
    for (const g of this.dials) g.set(g.kind === 'speed' ? this.speed : g.kind === 'rpm' ? this.rpm : this.trim);
    const pw = clamp(T.power ?? T.thrustN ?? 0, -0.5, 1);
    for (const lv of this.levers) lv.rotation.z = damp(lv.rotation.z, 0.42 - pw * 0.95, 10, dt);
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && LIT.has(o.material)) {
        LIT.delete(o.material);
        o.material.dispose();
      }
    });
    for (const t of this.textures) t.dispose();
    for (const gg of this.driver.geos) gg.dispose();
  }
}
