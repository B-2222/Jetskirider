// String lights: the Party Lights wrap and the monthly wraps. Little coloured
// bulbs on a cable, draped over whatever you ride (jet skis and boats alike),
// on top of its own paint.
//
// The cable is laid once for each craft: its panels are read into a height
// map from above and one from each side, and the string is run back and forth
// over those. Every craft of that kind then shares the same layout. Each set
// is two draw calls (the bulbs and the cable), yours and other riders' alike.
//
// lights: { c: [bulb colours], mode }
//   twinkle  every bulb fades up and down in its own time
//   chase    a run of light goes along the string
//   beat     the lot pulses twice, like a heart
//   wave     bands of light roll from stern to bow

import * as THREE from 'three';
import { PAINT_T } from './paint.js';

const MODES = { twinkle: 0, chase: 1, beat: 2, wave: 3 };
const layouts = new Map(); // craft id -> { bulbs: [x, y, z, ...], wire: [...] }

const VS = /* glsl */ `
attribute vec3 aCol;
attribute float aSeed, aAlong;
uniform float uTime, uH, uSize, uMode;
varying vec3 vCol;
varying float vOn;
void main() {
  vCol = aCol;
  float on;
  if (uMode < 0.5) on = 0.35 + 0.65 * smoothstep(-0.5, 0.6, sin(uTime * (1.3 + aSeed * 1.9) + aSeed * 40.0));
  else if (uMode < 1.5) on = 0.22 + 0.78 * pow(1.0 - fract(aAlong * 0.55 - uTime * 0.8), 2.5);
  else if (uMode < 2.5) {
    float b = fract(uTime * 0.85);
    on = 0.28 + 0.72 * max(exp(-pow((b - 0.12) * 14.0, 2.0)), 0.8 * exp(-pow((b - 0.36) * 11.0, 2.0)));
  } else on = 0.22 + 0.78 * pow(0.5 + 0.5 * sin(position.x * 2.6 - uTime * 3.2), 2.0);
  vOn = on;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // (a touch nearer the eye, so the panel it lies on never cuts it in half)
  mv.xyz *= 1.0 - min(0.05, 0.04 / max(0.5, -mv.z));
  gl_Position = projectionMatrix * mv;
  float px = uSize * projectionMatrix[1][1] * uH * 0.5 / max(0.2, -mv.z);
  gl_PointSize = clamp(px, 2.5, 90.0);
  // far off they would shimmer: smaller than a dot, dimmer instead
  vOn *= clamp(px / 2.5, 0.25, 1.0);
}
`;

const FS = /* glsl */ `
varying vec3 vCol;
varying float vOn;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  float bulb = smoothstep(0.36, 0.26, r);
  float hot = smoothstep(0.24, 0.0, r);
  float halo = pow(1.0 - r, 2.4);
  vec3 c = vCol * (bulb * (0.45 + 2.1 * vOn) + halo * 0.75 * vOn) + vec3(hot * 0.9 * vOn);
  // solid bulb, glow added on top
  gl_FragColor = vec4(c, bulb);
}
`;

const mats = new Map();
const v4 = new THREE.Vector4();
function bulbMat(mode, size) {
  const key = mode + '|' + size;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      uniforms: { uTime: PAINT_T, uH: { value: 720 }, uSize: { value: size }, uMode: { value: MODES[mode] || 0 } },
      vertexShader: VS,
      fragmentShader: FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      toneMapped: false,
      fog: false,
    });
    mats.set(key, m);
  }
  return m;
}
const wireMat = new THREE.LineBasicMaterial({ color: 0x0d2a16 });

// a small steady random, the same for everyone who sees this craft
function rng(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// the panels that stay put (not the bars, the pole, the props or the wheel),
// as triangles in the craft's own space
function triangles(model) {
  const root = model.group;
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  // (nor what is loose in a boat)
  const skip = new Set([model.steer, model.pole, model.wheel, ...(model.drives || []).map((d) => d.group), ...(model.loose || []).map((l) => l.obj)].filter(Boolean));
  const out = [];
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3();
  const walk = (o) => {
    if (skip.has(o) || !o.visible) return;
    if (o.isMesh && !o.userData.decal && !o.userData.noShadow && o.geometry.attributes.position && !(o.material && o.material.transparent)) {
      const P = o.geometry.attributes.position, I = o.geometry.index;
      m4.multiplyMatrices(inv, o.matrixWorld);
      const pts = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) v.fromBufferAttribute(P, i).applyMatrix4(m4).toArray(pts, i * 3);
      const n = I ? I.count : P.count;
      for (let i = 0; i + 2 < n; i += 3) for (let k = 0; k < 3; k++) {
        const j = (I ? I.getX(i + k) : i + k) * 3;
        out.push(pts[j], pts[j + 1], pts[j + 2]);
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

// the outermost value of axis w over a grid of (u, v); sign +1 keeps the
// highest, -1 the lowest
function depthMap(T, u, v, w, sign, box, step) {
  const nu = Math.max(2, Math.ceil((box.max[u] - box.min[u]) / step)), nv = Math.max(2, Math.ceil((box.max[v] - box.min[v]) / step));
  const M = new Float32Array(nu * nv).fill(NaN);
  const cu = (x) => (x - box.min[u]) / step, cv = (x) => (x - box.min[v]) / step;
  const put = (i, j, d) => {
    if (i < 0 || j < 0 || i >= nu || j >= nv) return;
    const k = j * nu + i;
    if (!(M[k] * sign >= d * sign)) M[k] = d;
  };
  for (let t = 0; t < T.length; t += 9) {
    const au = cu(T[t + u]), av = cv(T[t + v]), ad = T[t + w];
    const bu = cu(T[t + 3 + u]), bv = cv(T[t + 3 + v]), bd = T[t + 3 + w];
    const du = cu(T[t + 6 + u]), dv = cv(T[t + 6 + v]), dd = T[t + 6 + w];
    const det = (bv - dv) * (au - du) + (du - bu) * (av - dv);
    if (Math.abs(det) < 1e-9) continue;
    const i0 = Math.floor(Math.min(au, bu, du)), i1 = Math.floor(Math.max(au, bu, du));
    const j0 = Math.floor(Math.min(av, bv, dv)), j1 = Math.floor(Math.max(av, bv, dv));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const pu = i + 0.5, pv = j + 0.5;
      const a = ((bv - dv) * (pu - du) + (du - bu) * (pv - dv)) / det;
      const b = ((dv - av) * (pu - du) + (au - du) * (pv - dv)) / det;
      if (a < -0.01 || b < -0.01 || a + b > 1.01) continue;
      put(i, j, a * ad + b * bd + (1 - a - b) * dd);
    }
  }
  return {
    nu, nv, M,
    at(x, y) {
      const i = Math.floor(cu(x)), j = Math.floor(cv(y));
      return i < 0 || j < 0 || i >= nu || j >= nv ? NaN : M[j * nu + i];
    },
  };
}

function layout(model, spec) {
  const T = triangles(model);
  const box = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
  for (let i = 0; i < T.length; i++) {
    const a = i % 3;
    if (T[i] < box.min[a]) box.min[a] = T[i];
    if (T[i] > box.max[a]) box.max[a] = T[i];
  }
  const L = box.max[0] - box.min[0];
  const boat = !!spec.boat;
  const step = Math.max(0.035, L / 110);
  const top = depthMap(T, 0, 2, 1, 1, box, step);
  const side = [depthMap(T, 0, 1, 2, 1, box, step), depthMap(T, 0, 1, 2, -1, box, step)];
  // how far out the deck goes at each point along the hull
  const half = (x) => {
    let a = 0;
    for (let z = 0; z <= box.max[2]; z += step * 0.5) if (top.at(x, z) === top.at(x, z)) a = z;
    return a;
  };
  const rnd = rng(9001 + spec.id.length * 77 + spec.id.charCodeAt(0));
  const gap = boat ? 0.13 + L * 0.013 : 0.085; // between bulbs
  const lift = 0.012;
  const seat = model.anchors && model.anchors.seat;
  const bulbs = [], wire = [], along = [];
  let run = 0; // metres of string so far
  let last = null, left = 0;
  const lay = (x, y, z) => {
    if (last) {
      const d = Math.hypot(x - last[0], y - last[1], z - last[2]);
      // (a long jump is a new string, not a cable through the air)
      if (d < (boat ? Math.max(0.9, step * 4) : 0.4)) {
        wire.push(...last, x, y, z);
        for (left -= d; left <= 0; left += gap) {
          const k = Math.max(0, Math.min(1, 1 + left / Math.max(d, 1e-6)));
          bulbs.push(last[0] + (x - last[0]) * k, last[1] + (y - last[1]) * k, last[2] + (z - last[2]) * k);
          along.push(run + d * k);
        }
        run += d;
      }
    }
    last = [x, y, z];
  };
  // over the deck: two strings zigzagging nose to tail, crossing each other
  // (clear of whoever sits there)
  const passes = Math.round(boat ? 5 + L * 0.7 : 9);
  for (let s = 0; s < 2; s++) {
    last = null;
    const n = Math.ceil((L * 5) / step);
    const wob = rnd() * 6;
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const tri = 1 - 4 * Math.abs(((f * passes + s * 0.5) % 1) - 0.5);
      const x = box.max[0] - 0.06 - f * (L - 0.12) + 0.05 * Math.sin(f * 40 + wob);
      const z = tri * half(x) * 0.96;
      const y = top.at(x, z);
      if (y !== y || (seat && Math.abs(z - seat.z) < 0.3 && x > seat.x - 0.35 && x < seat.x + (boat ? 0.75 : 0.5))) {
        last = null;
        continue;
      }
      lay(x, y + lift, z);
    }
  }
  // down each side: swags hanging from the edge of the deck
  const drop = boat ? (L > 40 ? L * 0.02 : Math.min(0.42, 0.16 + L * 0.02)) : 0.17;
  const swag = boat ? 0.9 + L * 0.03 : 0.62;
  for (let s = 0; s < 2; s++) {
    last = null;
    const sg = s ? -1 : 1;
    for (let x = box.min[0] + 0.1; x < box.max[0] - 0.05; x += step * 0.8) {
      const e = half(x) - step;
      if (e < 0.05) continue;
      const rail = top.at(x, sg * e);
      if (rail !== rail) continue;
      const y = rail - Math.max(0.03, step * 0.5) - drop * Math.abs(Math.sin(((x - box.min[0]) / swag) * Math.PI));
      const z = side[s].at(x, y);
      if (z !== z) {
        last = null;
        continue;
      }
      lay(x, y, z + sg * lift);
    }
  }
  // across the stern: what you see of your own from behind
  const back = depthMap(T, 2, 1, 0, -1, box, step);
  const bx = box.min[0] + Math.max(0.25, L * 0.06);
  const bw = half(bx) * 0.94;
  for (let k = 0; k < 2; k++) {
    last = null;
    for (let z = -bw; z <= bw; z += step * 0.6) {
      let rail = -1e9;
      for (let x = box.min[0]; x <= bx; x += step) rail = Math.max(rail, top.at(x, z) || -1e9);
      const y = rail - step - k * drop * 0.9 - drop * 0.8 * Math.abs(Math.sin((z / bw) * Math.PI * (k + 1)));
      const x = back.at(z, y);
      if (x !== x || x > bx + L * 0.1) {
        last = null;
        continue;
      }
      lay(x - lift, y, z);
    }
  }
  return { bulbs: new Float32Array(bulbs), along: new Float32Array(along), wire: new Float32Array(wire) };
}

// Put a set of lights on a built craft. Goes with it when it is disposed of.
export function addLights(model, lights, spec) {
  if (!lights || spec.car) return null;
  let lay = layouts.get(spec.id);
  if (!lay) layouts.set(spec.id, (lay = layout(model, spec)));
  const n = lay.along.length;
  const col = new Float32Array(n * 3), seed = new Float32Array(n);
  const pal = lights.c.map((c) => new THREE.Color(c));
  const rnd = rng(4242);
  for (let i = 0; i < n; i++) {
    pal[i % pal.length].toArray(col, i * 3);
    seed[i] = rnd();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(lay.bulbs, 3));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aAlong', new THREE.BufferAttribute(lay.along, 1));
  const mat = bulbMat(lights.mode, spec.boat ? Math.round(13 + spec.L * 1.3) / 100 : 0.105);
  const pts = new THREE.Points(g, mat);
  pts.renderOrder = 4;
  pts.userData.decal = true;
  pts.onBeforeRender = (r) => {
    mat.uniforms.uH.value = r.getCurrentViewport(v4).w;
  };
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.BufferAttribute(lay.wire, 3));
  const cable = new THREE.LineSegments(wg, wireMat);
  cable.userData.decal = true;
  model.group.add(cable, pts);
  return pts;
}
