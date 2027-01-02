// The Squall Cat 420: a 4.2 m inflatable racing catamaran. Two fat tubes that
// sweep up into pointed cones at the bow and run on past the transom into
// cones at the stern, a sponson under each one, and a floor slung between
// them high enough off the water that the air goes through underneath. A
// fabric canopy over the bow, a rope along each tube to hang on to, foot
// straps on the floor, a red tank strapped down amidships and a 90 hp
// two-stroke on a tiller. Colours: the tubes, their lettering, the floor and
// canopy, the motor's cowl.
//
// (its own file: boatmodels.js only lists it. Everything is called from the
// builder, so the two files can import from each other.)

import * as THREE from 'three';
import { col, sm, tint, merge, box, cyl, tube, soft, canvasTex } from './boatgeo.js';
import { outboard } from './boatmotors.js';
import { MAT } from './boatmodels.js';

const hex = (c) => '#' + col(c).getHexString();
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function mesh(geo, mat, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// ---- the shape of a tube (starboard; port is its mirror) -------------------
const L = 4.2, B = 2.0, R = 0.25;
const X0 = -L / 2, X1 = L / 2;
const TRANSOM = -1.68; // the tubes run on 0.42 m past it
const DECK = 0.28; // the top of the floor (the sponsons' bottoms are at 0)
// where its middle runs: level, then one long bend up and in, tighter all the
// way to the point, so that the two bows curl towards each other
const tubeY = (x) => 0.4 + 0.56 * clamp01((x - 0.35) / 1.75) ** 2.35;
const tubeZ = (x) => 0.75 - 0.35 * clamp01((x - 0.5) / 1.6) ** 2.3;
// (how steeply it climbs there)
const climb = (x) => (tubeY(x + 0.01) - tubeY(x - 0.01)) / 0.02;
// how fat it is: a blunt cone at the stern, and at the bow one that holds its
// fatness and then rounds in to the point (blown up, not a straight cone)
function tubeR(x) {
  if (x < X0 + 0.03) return 0.105 * Math.sqrt(Math.max(0, 1 - ((X0 + 0.03 - x) / 0.03) ** 2));
  if (x < -1.66) return 0.105 + (R - 0.105) * sm(X0 + 0.03, -1.66, x);
  if (x < 0.95) return R;
  if (x < X1 - 0.04) return R - 0.19 * ((x - 0.95) / 1.11) ** 1.9;
  return 0.06 * Math.sqrt(Math.max(0, 1 - ((x - (X1 - 0.04)) / 0.04) ** 2));
}
// the sponson under it: what the boat actually runs on
const sponR = (x) => 0.14 * sm(-1.97, -1.72, x) * (1 - 0.8 * sm(0.75, 1.5, x));
const sponY = (x) => tubeY(x) - 0.26 + 0.1 * sm(0.75, 1.5, x);
const sponZ = (x) => tubeZ(x) - 0.03;

// A skin swept along a run of stations [x, y, z, r] on side s (1 starboard,
// -1 port): a ring square to the run at each one. uv: along it (so that
// writing reads the right way round from outside on both sides) and round it
// (0.5 straight outboard, 0.75 on top, 0.25 underneath).
function sweep(st, s, M = 24, c = 0xffffff) {
  const n = st.length;
  const pos = [], nor = [], uv = [], cs = [], idx = [];
  const C = col(c);
  const P = st.map((q) => new THREE.Vector3(q[0], q[1], s * q[2]));
  const up = new THREE.Vector3(0, 1, 0);
  const t = new THREE.Vector3(), e1 = new THREE.Vector3(), ob = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
    t.subVectors(b, a);
    const len = t.length();
    t.divideScalar(len);
    e1.copy(up).addScaledVector(t, -up.dot(t)).normalize();
    ob.crossVectors(t, e1).multiplyScalar(s); // straight outboard
    const r = st[i][3], slope = (st[Math.min(n - 1, i + 1)][3] - st[Math.max(0, i - 1)][3]) / len;
    const u = (st[i][0] - X0) / L;
    for (let j = 0; j <= M; j++) {
      const ph = -Math.PI + (j / M) * Math.PI * 2;
      d.copy(ob).multiplyScalar(Math.cos(ph)).addScaledVector(e1, Math.sin(ph));
      pos.push(P[i].x + d.x * r, P[i].y + d.y * r, P[i].z + d.z * r);
      d.addScaledVector(t, -slope).normalize();
      nor.push(d.x, d.y, d.z);
      uv.push(s > 0 ? u : 1 - u, j / M);
      cs.push(C.r, C.g, C.b);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + M + 1;
    if (s > 0) idx.push(a, b, b + 1, a, b + 1, a + 1);
    else idx.push(a, b + 1, b, a, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
  g.setIndex(idx);
  return g;
}
// stations from x0 to x1, closer together where the ends round off
function stations(x0, x1, f, step = 0.05) {
  const out = [];
  for (let x = x0; ; ) {
    out.push(f(x));
    if (x >= x1) break;
    const near = Math.min(x - x0, x1 - x);
    x = Math.min(x1, x + (near < 0.06 ? 0.008 : near < 0.3 ? 0.025 : step));
  }
  return out;
}
// a point on a tube's skin: `ph` round from straight outboard (up +), `out` proud of it
function onTube(x, ph, s, out = 0) {
  // (the rings lean back where the tube sweeps up)
  const r = tubeR(x) + out, k = climb(x), c = 1 / Math.hypot(1, k);
  return [x - r * Math.sin(ph) * k * c, tubeY(x) + r * Math.sin(ph) * c, s * (tubeZ(x) + r * Math.cos(ph))];
}

// ---- its skin: welded fabric, the name down each side -------------------------
const SKINS = new Map();
function tubeTex(cw) {
  const key = cw.hull + '|' + cw.accent + '|' + cw.trim;
  if (SKINS.has(key)) return SKINS.get(key);
  const W = 2048, H = 768;
  const base = col(cw.hull), dark = base.getHSL({}).l < 0.3;
  const X = (x) => ((x - X0) / L) * W; // metres along the boat
  const Y = (v) => (1 - v) * H; // round the tube (0.5 outboard, 0.75 on top)
  const t = canvasTex(W, H, (g) => {
    g.fillStyle = hex(base);
    g.fillRect(0, 0, W, H);
    // the cloth is never one flat shade: lighter where the sun has had it (on
    // top), a salt bloom low down where the spray dries
    let gr = g.createLinearGradient(0, Y(1), 0, Y(0));
    const hi = dark ? '255,255,255' : '255,255,255', lo = '0,0,0';
    gr.addColorStop(0, `rgba(${lo},0.16)`);
    gr.addColorStop(0.2, `rgba(${hi},${dark ? 0.05 : 0.08})`);
    gr.addColorStop(0.3, `rgba(${hi},${dark ? 0.035 : 0.06})`);
    gr.addColorStop(0.55, `rgba(${lo},0.0)`);
    gr.addColorStop(0.72, `rgba(${hi},${dark ? 0.07 : 0.1})`);
    gr.addColorStop(0.9, `rgba(${lo},0.12)`);
    gr.addColorStop(1, `rgba(${lo},0.16)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      const x = ((i * 0.6180339) % 1) * W, v = 0.2 + ((i * 0.7548776) % 1) * 0.24, w = 30 + ((i * 0.569) % 1) * 150;
      g.fillStyle = `rgba(255,255,255,${dark ? 0.018 : 0.03})`;
      g.fillRect(x, Y(v), w, 3 + (i % 4) * 3);
    }
    // the wear strip it sits on the beach and rubs along jetties with
    g.fillStyle = dark ? '#33373c' : 'rgba(20,22,24,0.82)';
    g.fillRect(X(-1.7), Y(0.455), X(1.55) - X(-1.7), H * 0.035);
    g.fillStyle = 'rgba(255,255,255,0.1)';
    g.fillRect(X(-1.7), Y(0.455), X(1.55) - X(-1.7), 3);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(X(-1.7), Y(0.42) - 3, X(1.55) - X(-1.7), 3);
    // the welds: where the panels and the cones are joined, a lapped strip
    const weld = (x, w = 26) => {
      g.fillStyle = dark ? 'rgba(255,255,255,0.075)' : 'rgba(0,0,0,0.1)';
      g.fillRect(X(x) - w / 2, 0, w, H);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(X(x) - w / 2 - 2, 0, 2, H);
      g.fillStyle = dark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.22)';
      g.fillRect(X(x) + w / 2, 0, 2, H);
    };
    for (const x of [-1.66, -0.83, 0.02, 1.1, 1.62]) weld(x);
    weld(-1.9, 16);
    // the long seam, out of sight on the inboard side
    g.fillStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
    g.fillRect(0, Y(0.965), W, 22);
    // a band of the other colour round each bow cone
    g.fillStyle = hex(cw.accent);
    g.fillRect(X(1.2), 0, X(1.255) - X(1.2), H);
    g.fillRect(X(1.3), 0, X(1.325) - X(1.3), H);
    // the name, as big as the tube lets it be, leaning into the wind
    g.save();
    g.translate(X(-0.02), Y(0.6));
    g.transform(1, 0, -0.2, 1, 0, 0);
    g.font = '900 262px "Arial Black", "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = hex(cw.accent);
    g.fillText('SQUALL', 0, 0, X(0.96) - X(-0.86));
    g.restore();
    // what it is, small, back by the stern
    g.save();
    g.translate(X(-1.27), Y(0.6));
    g.transform(1, 0, -0.2, 1, 0, 0);
    g.strokeStyle = hex(cw.accent);
    g.lineWidth = 7;
    g.strokeRect(-150, -62, 300, 124);
    g.font = '900 74px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = hex(cw.accent);
    g.fillText('CAT 420', 0, 4, 268);
    g.restore();
    // the pressure it wants, stencilled by each valve (inboard)
    g.font = '700 24px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillStyle = dark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.55)';
    // (turned over: this side of the tube is read from inside the boat)
    for (const x of [-1.2, 0.55]) {
      g.save();
      g.translate(X(x), Y(0.9));
      g.rotate(Math.PI);
      g.fillText('MAX 0.25 BAR', 0, 0);
      g.restore();
    }
  });
  SKINS.set(key, t);
  return t;
}
// (the welds stand proud, and the cloth has a weave to it)
let BUMP = null;
function tubeBump() {
  if (BUMP) return BUMP;
  const W = 1024, H = 384;
  const X = (x) => ((x - X0) / L) * W, Y = (v) => (1 - v) * H;
  BUMP = canvasTex(W, H, (g) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, W, H);
    const im = g.getImageData(0, 0, W, H), d = im.data;
    let seed = 7;
    for (let i = 0; i < d.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const k = 128 + ((seed % 1000) / 1000 - 0.5) * 14 + (((i / 4) % W) % 2 ? 3 : -3);
      d[i] = d[i + 1] = d[i + 2] = k;
    }
    g.putImageData(im, 0, 0);
    g.fillStyle = '#b4b4b4';
    for (const x of [-1.66, -0.83, 0.02, 1.1, 1.62]) g.fillRect(X(x) - 7, 0, 14, H);
    g.fillRect(X(-1.9) - 4, 0, 8, H);
    g.fillRect(0, Y(0.965), W, 11);
    g.fillStyle = '#c8c8c8';
    g.fillRect(X(-1.7), Y(0.455), X(1.55) - X(-1.7), H * 0.035);
  });
  BUMP.colorSpace = THREE.NoColorSpace;
  return BUMP;
}
// the canopy over the bow: the boat's number on a plate, the name under it
function canopyTex(cw) {
  const key = 'top|' + cw.deck + '|' + cw.accent + '|' + cw.hull;
  if (SKINS.has(key)) return SKINS.get(key);
  const t = canvasTex(512, 512, (g) => {
    g.fillStyle = hex(cw.deck);
    g.fillRect(0, 0, 512, 512);
    // (stitched round the edge)
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.setLineDash([9, 7]);
    g.lineWidth = 3;
    g.strokeRect(14, 14, 484, 484);
    g.setLineDash([]);
    const light = col(cw.accent).getHSL({}).l > 0.5;
    g.fillStyle = hex(cw.accent);
    g.beginPath();
    g.roundRect(156, 196, 200, 150, 22);
    g.fill();
    g.font = '900 128px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = light ? '#111315' : '#f2f4f5';
    g.fillText('42', 256, 278, 170);
    g.font = 'italic 900 46px "Arial Black", Arial, sans-serif';
    g.fillStyle = hex(cw.accent);
    g.fillText('SQUALL', 256, 396, 230);
  });
  SKINS.set(key, t);
  return t;
}

export function buildSquall(o = {}) {
  const cw = o.cw || { hull: 0x111315, deck: 0x2a2d31, accent: 0xf2f4f5, seat: 0x17191c, trim: 0xf2f4f5, cowl: 0x1d3f8f };
  const group = new THREE.Group();
  const dark = 0x15171a, alloy = 0xb9bec4, rope = 0xe6dcb4;
  const deckC = col(cw.deck), under = deckC.clone().multiplyScalar(0.7);

  // -- the two tubes
  const skin = new THREE.MeshPhysicalMaterial({ map: tubeTex(cw), bumpMap: tubeBump(), bumpScale: 1.6, vertexColors: true, roughness: 0.52, metalness: 0, clearcoat: 0.32, clearcoatRoughness: 0.42, envMapIntensity: 0.7 });
  const tubes = [];
  const run = stations(X0, X1, (x) => [x, tubeY(x), tubeZ(x), tubeR(x)]);
  for (const s of [1, -1]) tubes.push(sweep(run, s, 28));
  group.add(mesh(merge(tubes), skin));

  // -- everything of the floor's colour: the sponsons, the floor and the way
  // it lifts to the bow, the transom's frame
  const parts = [];
  const spon = stations(-1.97, 1.5, (x) => [x, sponY(x), sponZ(x), Math.max(sponR(x), 0.004)]);
  for (const s of [1, -1]) parts.push(sweep(spon, s, 16, under));
  // the floor: boards under a skin, from the transom to where the bow lifts
  const fl = 1.02 - TRANSOM;
  parts.push(box(fl, 0.045, 1.16, TRANSOM + fl / 2, DECK - 0.0225, 0, deckC));
  // (and its lift: the mouth of the tunnel, and the floor of the bow locker)
  {
    const floorY = (x) => DECK - 0.02 + 0.55 * clamp01((x - 1.0) / 0.97) ** 1.7;
    const halfW = (x) => tubeZ(x) - 0.55 * tubeR(x);
    const pos = [], idx = [], N = 14, Mz = 6;
    for (let i = 0; i <= N; i++) {
      const x = 1.0 + (0.97 * i) / N;
      for (let j = 0; j <= Mz; j++) pos.push(x, floorY(x) - 0.012 * (1 - (2 * j / Mz - 1) ** 2), (2 * j / Mz - 1) * halfW(x));
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < Mz; j++) {
      const a = i * (Mz + 1) + j, b = a + Mz + 1;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(tint(g, deckC));
  }
  // grip strips across the floor, an alloy stringer down each side of it and
  // the joints between its three boards
  for (let x = TRANSOM + 0.2; x < 0.95; x += 0.115) parts.push(box(0.05, 0.006, 0.86, x, DECK + 0.003, 0, deckC.clone().multiplyScalar(1.45)));
  for (const s of [1, -1]) parts.push(box(fl - 0.1, 0.03, 0.05, TRANSOM + fl / 2, DECK + 0.012, s * 0.49, alloy));
  for (const x of [-0.78, 0.12]) parts.push(box(0.035, 0.012, 0.94, x, DECK + 0.006, 0, alloy));
  // the transom: a board between the tubes, capped, with the plate the motor
  // clamps on and a knee each side down to the floor
  parts.push(box(0.05, 0.47, 1.08, TRANSOM, 0.435, 0, dark), box(0.07, 0.03, 1.02, TRANSOM, 0.682, 0, alloy));
  parts.push(box(0.012, 0.3, 0.36, TRANSOM + 0.031, 0.52, 0, alloy), box(0.012, 0.3, 0.36, TRANSOM - 0.031, 0.52, 0, alloy));
  for (const s of [1, -1]) {
    const g = new THREE.BufferGeometry();
    const z = s * 0.3, w = 0.014, p = [[TRANSOM + 0.025, DECK], [TRANSOM + 0.025, 0.62], [TRANSOM + 0.4, DECK]];
    const v = [];
    for (const k of [w, -w]) v.push(...p.flatMap(([a, b]) => [a, b, z + k]));
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setIndex([0, 1, 2, 3, 5, 4, 1, 4, 5, 1, 5, 2, 0, 3, 4, 0, 4, 1, 0, 2, 5, 0, 5, 3]);
    g.computeVertexNormals();
    parts.push(tint(g.toNonIndexed(), alloy));
    // a towing eye through it, either side of the motor
    parts.push(tint(new THREE.TorusGeometry(0.035, 0.009, 6, 14).rotateY(Math.PI / 2).translate(TRANSOM - 0.05, 0.5, s * 0.42), alloy));
  }
  group.add(mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12, side: THREE.DoubleSide })));

  // -- the canopy over the bow, laced to the top of each tube
  {
    const x0 = 0.92, x1 = 1.97, N = 18, Mz = 10;
    const halfW = (x) => tubeZ(x) - 0.3 * tubeR(x);
    const edgeY = (x) => tubeY(x) + 0.954 * tubeR(x) * Math.hypot(1, climb(x)) + 0.004;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const x = x0 + ((x1 - x0) * i) / N;
      for (let j = 0; j <= Mz; j++) {
        const q = (2 * j) / Mz - 1;
        // (pulled tight: a low crown, and a little sag at its open after edge)
        pos.push(x, edgeY(x) + (0.07 * sm(x0 - 0.1, x0 + 0.35, x) - 0.03 * (1 - sm(x0, x0 + 0.2, x))) * (1 - q * q), q * halfW(x));
        uv.push(0.5 + (q * halfW(x)) / 1.36, (x - x0) / (x1 - x0));
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < Mz; j++) {
      const a = i * (Mz + 1) + j, b = a + Mz + 1;
      idx.push(a, b + 1, b, a, a + 1, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    group.add(mesh(g, new THREE.MeshStandardMaterial({ map: canopyTex(cw), roughness: 0.78, metalness: 0, side: THREE.DoubleSide })));
  }

  // -- ropes, handles, straps, valves, the tank: what the crew hang on to and
  // what it carries
  const gear = [];
  const strapC = col(cw.accent).getHSL({}).l < 0.3 ? 0xd8dbde : cw.accent;
  for (const s of [1, -1]) {
    // the grab line: through a patch every half metre, a little slack between
    const ph = 1.95; // (round from outboard: on top, towards the inside)
    const xs = [-1.5, -1.0, -0.5, 0.0, 0.5, 0.95];
    for (let k = 0; k < xs.length; k++) {
      const a = onTube(xs[k], ph, s, 0.012);
      gear.push(soft(0.13, 0.016, 0.1, a[0], a[1] - 0.004, a[2], dark, 0.006));
      gear.push(tint(new THREE.TorusGeometry(0.02, 0.006, 5, 10).rotateY(Math.PI / 2).translate(a[0], a[1] + 0.014, a[2]), alloy));
      if (k === xs.length - 1) break;
      const b = onTube(xs[k + 1], ph, s, 0.012);
      let p = [a[0], a[1] + 0.016, a[2]];
      for (let i = 1; i <= 5; i++) {
        const f = i / 5, sag = 0.045 * Math.sin(Math.PI * f);
        const q = [a[0] + (b[0] - a[0]) * f, a[1] + 0.016 + (b[1] - a[1]) * f - sag * 0.4, a[2] + (b[2] - a[2]) * f - s * sag];
        gear.push(tube(p, q, 0.009, rope, 6));
        p = q;
      }
    }
    // rubber carrying handles, outboard at the bow and the stern
    for (const x of [-1.84, 1.48]) {
      const a = onTube(x - 0.1, 0.62, s, 0.006), b = onTube(x + 0.1, 0.62, s, 0.006), m = onTube(x, 0.62, s, 0.05);
      gear.push(tube(a, [m[0] - 0.05, m[1], m[2]], 0.014, dark, 6), tube([m[0] - 0.05, m[1], m[2]], [m[0] + 0.05, m[1], m[2]], 0.017, dark, 8), tube([m[0] + 0.05, m[1], m[2]], b, 0.014, dark, 6));
      for (const e of [a, b]) gear.push(soft(0.07, 0.07, 0.02, e[0], e[1], e[2] - s * 0.004, dark, 0.008));
    }
    // a valve, inboard, in each chamber
    for (const x of [-1.2, 0.55]) {
      const a = onTube(x, 2.75, s, 0.004);
      gear.push(cyl(0.034, 0.034, 0.016, a[0], a[1], a[2], 0x8b9196, 14, Math.PI / 2), cyl(0.02, 0.02, 0.022, a[0], a[1], a[2] - s * 0.004, dark, 10, Math.PI / 2));
    }
    // foot straps: the driver's aft, the co-pilot's forward
    for (const x of [-0.42, 0.52]) {
      const z = s * 0.3, arc = new THREE.TorusGeometry(0.085, 0.011, 5, 12, Math.PI).scale(1, 0.62, 2.6).rotateY(Math.PI / 2).translate(x, DECK + 0.004, z);
      gear.push(tint(arc, strapC));
      for (const k of [1, -1]) gear.push(box(0.07, 0.008, 0.06, x, DECK + 0.005, z + k * 0.085, alloy));
    }
  }
  // the tank, strapped down in the middle of the floor, and its line aft to the motor
  const tx = -0.15;
  gear.push(soft(0.5, 0.24, 0.32, tx, DECK + 0.125, -0.14, 0xc42a1c, 0.05), cyl(0.04, 0.04, 0.04, tx + 0.13, DECK + 0.26, -0.14, dark, 12), cyl(0.014, 0.014, 0.05, tx - 0.14, DECK + 0.265, -0.14, alloy, 8));
  for (const k of [-0.13, 0.13]) gear.push(box(0.045, 0.012, 0.36, tx + k, DECK + 0.25, -0.14, dark), box(0.045, 0.25, 0.012, tx + k, DECK + 0.125, -0.305, dark), box(0.045, 0.25, 0.012, tx + k, DECK + 0.125, 0.025, dark));
  gear.push(tube([tx - 0.14, DECK + 0.28, -0.14], [tx - 0.3, DECK + 0.03, -0.2], 0.011, dark, 6), tube([tx - 0.3, DECK + 0.03, -0.2], [TRANSOM + 0.25, DECK + 0.03, -0.16], 0.011, dark, 6), tube([TRANSOM + 0.25, DECK + 0.03, -0.16], [TRANSOM - 0.06, 0.7, -0.08], 0.011, dark, 6));
  // a pad for the driver on the tube they sit on, a paddle clipped inside the other
  {
    const a = onTube(-0.95, 2.1, 1, 0.006);
    gear.push(soft(0.46, 0.03, 0.26, a[0], a[1] - 0.012, a[2] + 0.03, cw.seat, 0.012));
    const p0 = onTube(-1.1, 2.9, -1, 0.03), p1 = onTube(0.25, 2.9, -1, 0.03);
    gear.push(tube(p0, p1, 0.016, 0xd9dde0, 8), soft(0.42, 0.012, 0.17, p1[0] + 0.2, p1[1], p1[2], 0xe9b44c, 0.005), cyl(0.024, 0.024, 0.09, p0[0], p0[1], p0[2], dark, 8, 0, Math.PI / 2));
  }
  // the painter, coiled under the canopy's edge
  for (let k = 0; k < 3; k++) gear.push(tint(new THREE.TorusGeometry(0.1 - k * 0.008, 0.012, 6, 18).rotateX(Math.PI / 2).translate(0.82, DECK + 0.016 + k * 0.02, 0.18), rope));
  group.add(mesh(merge(gear), MAT.solid));

  // -- the motor: a race-tuned 90 on a tiller, with the stop cord the driver wears
  const d = outboard({ size: 0.6, shaft: 0.92, cowl: cw.cowl ?? 0x1d3f8f, lower: 0x24282c, hp: '90', type: '2-STROKE', accent: hex(cw.accent), ink: '#f2f4f5' });
  d.group.position.set(TRANSOM - 0.04, 0.665, 0);
  group.add(d.group);
  const arm = [tube([0.0, 0.3, 0], [0.34, 0.33, 0], 0.05, 0x24282c, 10), tube([0.3, 0.326, 0], [0.74, 0.39, 0], 0.034, 0x24282c, 10), tube([0.72, 0.387, 0], [1.02, 0.43, 0], 0.044, 0x0c0d0e, 12), box(0.02, 0.05, 0.05, 0.73, 0.39, 0, 0xc42a1c)];
  // (the cord: a red coil hanging off the stop switch)
  for (let i = 0; i < 9; i++) {
    const f = i / 9, f2 = (i + 1) / 9;
    arm.push(tube([0.7 + 0.03 * Math.sin(f * 16), 0.36 - 0.16 * f, 0.03 * Math.cos(f * 16) + 0.1 * f], [0.7 + 0.03 * Math.sin(f2 * 16), 0.36 - 0.16 * f2, 0.03 * Math.cos(f2 * 16) + 0.1 * f2], 0.006, 0xd8281c, 5));
  }
  d.steer.add(mesh(merge(arm), MAT.dark || MAT.soft));
  const tiller = new THREE.Object3D();
  tiller.position.set(0.9, 0.41, 0);
  d.steer.add(tiller);
  // the driver sits on the inside of the starboard tube, aft, their other hand on its grab line
  const sx = -0.95;
  const hold = onTube(sx + 0.42, 1.95, 1, 0.03);
  const rail = new THREE.Object3D();
  rail.position.set(hold[0], hold[1], hold[2]);
  group.add(rail);
  const anchors = {
    seat: [sx, 0.69, 0.57],
    footL: [sx + 0.56, DECK + 0.03, 0.2], footR: [sx + 0.6, DECK + 0.03, 0.4],
  };
  return { group, drives: [d], L, B, hull: { keelY: () => 0 }, helm: { x: sx, y: DECK, z: 0.5 }, stand: false, seated: true, deckY: DECK, tiller, rail, anchors, sink: 0.03 };
}
