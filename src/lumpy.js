// The Lumpy 19: a low-profile jet boat from the seventies. A flat 19 ft hull
// in candy paint with long scallop panels and pinstripes, two tuck-and-roll
// bucket seats, and behind them, out in the open, a big block V8: polished
// valve covers, a tall manifold with a round red air cleaner on top, blue
// plug leads, and four chrome pipes a side swept up and back into a megaphone
// over each quarter. A jet unit under the transom.
//
// The motor is its own group: at idle its huge cam rocks it on its mounts
// (and the whole boat with it), and each bark puffs out of the pipes: `idle`
// below, driven by src/lope.js.
//
// (its own file: boatmodels.js only lists it. Everything is called from the
// builder, so the two files can import from each other.)

import * as THREE from 'three';
import { col, merge, box, cyl, tube, soft, profile, canvasTex } from './boatgeo.js';
import { hullGeo, deckGeo, cockpitGeo, jetUnit, MAT } from './boatmodels.js';

const hex = (c) => '#' + col(c).getHexString();
const CHROME = 0xdfe3e6, ALLOY = 0xb9bec4, DARK = 0x121315;

function mesh(geo, mat, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// a bent pipe through these points
function pipe(pts, r, c, seg = 10, n = 0) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
  const g = new THREE.TubeGeometry(curve, n || Math.max(8, pts.length * 6), r, seg, false);
  const cc = col(c), k = g.getAttribute('position').count, a = new Float32Array(k * 3);
  for (let i = 0; i < k; i++) a.set([cc.r, cc.g, cc.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
// a part turned about the crank: the two banks of a V lean 45 degrees out
function bank(g, side) {
  return g.rotateX(side * Math.PI / 4);
}

// A band painted along both topsides from u0 to u1, between the heights
// lo(u) and hi(u), lying `out` proud of the hull. uvs: along the band from
// the stern to the bow on both sides, and across it.
function sideBand(h, u0, u1, lo, hi, out, c, n = 40, rows = 3) {
  const pos = [], uv = [], cs = [], idx = [];
  const C = col(c);
  for (const s of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const f = i / n, u = u0 + (u1 - u0) * f;
      for (let r = 0; r <= rows; r++) {
        const v = r / rows, y = lo(u) + (hi(u) - lo(u)) * v;
        pos.push(h.x(u), y, s * (h.at(u, y) + out));
        uv.push(f, v);
        cs.push(C.r, C.g, C.b);
      }
    }
    for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) {
      const a = base + i * (rows + 1) + r, b = a + rows + 1;
      if (s > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
      else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// a panel with a pinstripe round it, a finger's width off: the path is drawn
// by `shape`; the stripe is the accent colour, the panel the candy
function panel(g, shape, fill, line, wide) {
  g.save();
  g.lineJoin = 'round';
  shape();
  g.strokeStyle = line;
  g.lineWidth = wide * 2.6;
  g.stroke();
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = wide * 1.5;
  g.stroke();
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = fill;
  g.fill();
  g.restore();
}

// the long spear down each side: full depth at the stern, drawn out to a
// point three quarters of the way to the bow (clear everywhere else)
const SPEARS = new Map();
function spearTex(cw) {
  const key = [cw.deck, cw.accent].join('|');
  if (SPEARS.has(key)) return SPEARS.get(key);
  const t = canvasTex(1024, 128, (g, w, hh) => {
    g.clearRect(0, 0, w, hh);
    panel(g, () => {
      g.beginPath();
      g.moveTo(w * 0.05, hh * 0.2);
      g.lineTo(w * 0.5, hh * 0.2);
      g.quadraticCurveTo(w * 0.8, hh * 0.22, w * 0.97, hh * 0.56);
      g.quadraticCurveTo(w * 0.78, hh * 0.84, w * 0.46, hh * 0.84);
      g.lineTo(w * 0.012, hh * 0.84);
      g.closePath();
    }, hex(cw.deck), hex(cw.accent), 5);
    // a lighter flash through the middle of it
    const gr = g.createLinearGradient(0, hh * 0.2, 0, hh * 0.84);
    gr.addColorStop(0, 'rgba(255,255,255,0.16)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0)');
    gr.addColorStop(1, 'rgba(0,0,0,0.14)');
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = gr;
    g.fillRect(0, 0, w, hh);
  });
  SPEARS.set(key, t);
  return t;
}

// the foredeck from above: two long scallops either side of the middle,
// pinstriped, the boat's name in script on each. u runs from the dash to the
// bow, v across the beam (starboard at the bottom, so it reads from above).
const DECKS = new Map();
function deckTex(cw, h, uF) {
  const key = [cw.hull, cw.deck, cw.accent].join('|');
  if (DECKS.has(key)) return DECKS.get(key);
  const t = canvasTex(1024, 512, (g, w, hh) => {
    g.fillStyle = hex(cw.hull);
    g.fillRect(0, 0, w, hh);
    const edge = (f) => Math.max(0, h.halfW(uF + (1 - uF) * f) - 0.11) / h.B; // (in v, from the middle)
    for (const s of [1, -1]) {
      const y = (v) => hh * (0.5 + s * v);
      panel(g, () => {
        g.beginPath();
        g.moveTo(-30, y(0.03));
        g.lineTo(w * 0.62, y(0.03));
        g.quadraticCurveTo(w * 0.8, y(0.035), w * 0.9, y(0.012));
        for (let i = 30; i >= 0; i--) {
          const f = (i / 30) * 0.9;
          g.lineTo(w * f, y(Math.max(0.012 + 0.02 * (1 - f / 0.9), edge(f) * (1 - 0.35 * Math.pow(f / 0.9, 3)))));
        }
        g.lineTo(-30, y(edge(0)));
        g.closePath();
      }, hex(cw.deck), hex(cw.accent), 4.5);
      // the name, in the hull's colour, reading from that side of the boat
      g.save();
      g.translate(w * 0.3, y(0.172));
      if (s < 0) g.rotate(Math.PI);
      g.rotate(-0.06);
      g.fillStyle = hex(cw.hull);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'italic 700 60px "Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive';
      g.fillText('Lumpy', 0, 0);
      g.font = 'italic 700 20px Georgia, serif';
      g.fillStyle = hex(cw.accent);
      g.fillText('NINETEEN', 66, 37);
      g.restore();
    }
  });
  DECKS.set(key, t);
  return t;
}

// across the transom: a candy panel in a pinstripe with the name on it
const STERNS = new Map();
function sternTex(cw) {
  const key = [cw.hull, cw.deck, cw.accent].join('|');
  if (STERNS.has(key)) return STERNS.get(key);
  const t = canvasTex(1024, 256, (g, w, hh) => {
    g.clearRect(0, 0, w, hh);
    panel(g, () => {
      g.beginPath();
      g.moveTo(w * 0.06, hh * 0.14);
      g.lineTo(w * 0.94, hh * 0.14);
      g.quadraticCurveTo(w * 0.985, hh * 0.5, w * 0.94, hh * 0.86);
      g.lineTo(w * 0.06, hh * 0.86);
      g.quadraticCurveTo(w * 0.015, hh * 0.5, w * 0.06, hh * 0.14);
      g.closePath();
    }, hex(cw.deck), hex(cw.accent), 6);
    g.fillStyle = hex(cw.hull);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'italic 700 150px "Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive';
    g.fillText('Lumpy', w * 0.5, hh * 0.5);
  });
  STERNS.set(key, t);
  return t;
}

// the air cleaner's pleated paper, in red
let PLEATS = null;
function pleatTex() {
  if (PLEATS) return PLEATS;
  PLEATS = canvasTex(256, 32, (g, w, hh) => {
    for (let i = 0; i < w; i++) {
      const k = 0.5 + 0.5 * Math.sin((i / w) * Math.PI * 2 * 44);
      g.fillStyle = `rgb(${Math.round(110 + 110 * k)},${Math.round(12 + 18 * k)},${Math.round(16 + 16 * k)})`;
      g.fillRect(i, 0, 1, hh);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 0, w, 2);
    g.fillRect(0, hh - 2, w, 2);
  });
  PLEATS.wrapS = THREE.RepeatWrapping;
  return PLEATS;
}

// a soft round puff of exhaust
let PUFF = null;
function puffTex() {
  if (PUFF) return PUFF;
  PUFF = canvasTex(64, 64, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.62)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
  });
  return PUFF;
}

// materials of its own (made the first time one is built)
let M = null;
function mats() {
  if (M) return M;
  M = {
    // the deck's gelcoat: deep and glossy, but not such a mirror that the sky
    // washes the candy out of a wide flat deck
    deck: (tex) => new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, roughness: 0.34, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.16, envMapIntensity: 0.55, side: THREE.DoubleSide }),
    alloy: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.9 }),
    lead: new THREE.MeshStandardMaterial({ color: 0x1b53d8, roughness: 0.45, metalness: 0.05 }),
    rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }),
    pleat: new THREE.MeshStandardMaterial({ map: pleatTex(), roughness: 0.8, metalness: 0 }),
  };
  M.pleat.map.repeat.set(1, 1);
  return M;
}

// ------------------------------------------------------------------ the motor
// Built round the crank: x along it (the front of the engine, with its
// pulleys, toward the bow), the crank's own height at y = 0. Returns the
// group and where the two megaphones end (for the puffs).
function buildMotor(cw) {
  const mm = mats();
  const g = new THREE.Group();
  const blockC = cw.engine ?? 0x1767c9;
  const paint = [], chrome = [], alloy = [], black = [], bright = [];

  // ---- the block: the crankcase, the sump under it, two banks at 45 degrees
  paint.push(soft(0.66, 0.3, 0.46, 0, 0.02, 0, blockC, 0.04));
  paint.push(soft(0.56, 0.2, 0.3, -0.02, -0.2, 0, blockC, 0.05));
  paint.push(soft(0.1, 0.34, 0.5, 0.36, 0.06, 0, blockC, 0.03)); // the timing cover
  paint.push(cyl(0.2, 0.22, 0.12, -0.39, 0.0, 0, blockC, 16, 0, Math.PI / 2)); // the bellhousing
  for (const s of [1, -1]) {
    paint.push(bank(box(0.64, 0.3, 0.22, 0, 0.27, 0, blockC), s));
    // the head, and the row of plugs along its outer face
    alloy.push(bank(box(0.64, 0.11, 0.25, 0, 0.47, 0, ALLOY), s));
    // the valve cover: polished, finned along its top
    chrome.push(bank(soft(0.6, 0.1, 0.22, 0, 0.575, 0, CHROME, 0.035), s));
    for (let k = -4; k <= 4; k++) chrome.push(bank(box(0.012, 0.016, 0.16, k * 0.062, 0.632, 0, 0xf2f4f6), s));
    // a breather on a stalk at the front of each cover
    chrome.push(bank(cyl(0.014, 0.014, 0.07, 0.2, 0.66, 0, CHROME, 8), s), bank(cyl(0.036, 0.036, 0.05, 0.2, 0.71, 0, 0xf2f4f6, 14), s));
  }

  // ---- the manifold: a plate over the valley, tall runners up to the carb
  alloy.push(soft(0.56, 0.07, 0.3, 0, 0.36, 0, ALLOY, 0.02));
  alloy.push(profile([[-0.2, 0.38], [0.2, 0.38], [0.14, 0.6], [-0.14, 0.6]], 0.24, 0, ALLOY, 0.03));
  for (const s of [1, -1]) for (let k = 0; k < 4; k++) alloy.push(tube([-0.21 + k * 0.14, 0.4, s * 0.16], [-0.09 + k * 0.06, 0.58, s * 0.07], 0.04, 0xc4c9ce, 8));
  // the carb: a gold-zinc body with a float bowl at each end
  bright.push(soft(0.2, 0.11, 0.2, 0, 0.67, 0, 0xb99a4e, 0.02));
  bright.push(soft(0.07, 0.08, 0.16, 0.13, 0.655, 0, 0xc9ae62, 0.02), soft(0.07, 0.08, 0.16, -0.13, 0.655, 0, 0xc9ae62, 0.02));
  // (fuel line: red and blue fittings into the front bowl)
  bright.push(cyl(0.016, 0.016, 0.05, 0.18, 0.655, 0.05, 0xd0241c, 8, 0, Math.PI / 2), cyl(0.016, 0.016, 0.04, 0.215, 0.655, 0.05, 0x1b53d8, 8, 0, Math.PI / 2));
  // the air cleaner: a chrome pan and lid with the red paper between them
  chrome.push(cyl(0.2, 0.2, 0.014, 0, 0.74, 0, CHROME, 36), cyl(0.2, 0.185, 0.02, 0, 0.845, 0, CHROME, 36), cyl(0.1, 0.2, 0.012, 0, 0.861, 0, 0xf2f4f6, 36));
  chrome.push(cyl(0.012, 0.012, 0.04, 0, 0.885, 0, CHROME, 8), box(0.07, 0.012, 0.016, 0, 0.9, 0, CHROME));
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.188, 0.188, 0.09, 40, 1, true).translate(0, 0.79, 0), mm.pleat);
  paper.castShadow = true;

  // ---- the front of the engine: crank, water pump and alternator pulleys
  // and the belt round them
  const px = 0.435;
  const pul = [[0, 0, 0.1], [0.24, 0, 0.075], [0.29, 0.26, 0.045]]; // y, z, radius
  for (const [y, z, r] of pul) {
    chrome.push(cyl(r, r, 0.045, px, y, z, 0xf2f4f6, 24, 0, Math.PI / 2), cyl(r * 0.45, r * 0.45, 0.06, px, y, z, CHROME, 14, 0, Math.PI / 2));
  }
  alloy.push(soft(0.12, 0.14, 0.16, 0.39, 0.17, 0, ALLOY, 0.04)); // the water pump
  alloy.push(cyl(0.062, 0.062, 0.13, 0.36, 0.29, 0.26, 0xcfd3d7, 16, 0, Math.PI / 2)); // the alternator
  {
    // the belt: round the outside of the three pulleys
    const ring = [];
    const cy = (pul[0][0] + pul[1][0] + pul[2][0]) / 3, cz = (pul[0][1] + pul[1][1] + pul[2][1]) / 3;
    for (const [y, z, r] of pul) {
      const a0 = Math.atan2(y - cy, z - cz);
      for (let k = -2; k <= 2; k++) ring.push([px, y + Math.sin(a0 + k * 0.6) * (r + 0.006), z + Math.cos(a0 + k * 0.6) * (r + 0.006)]);
    }
    // (in order round the middle)
    ring.sort((a, b) => Math.atan2(a[1] - cy, a[2] - cz) - Math.atan2(b[1] - cy, b[2] - cz));
    for (let i = 0; i < ring.length; i++) black.push(tube(ring[i], ring[(i + 1) % ring.length], 0.011, 0x0b0b0c, 5));
  }
  // an oil filter low on the port side, braided hoses from the pump to the manifold
  chrome.push(cyl(0.045, 0.045, 0.13, 0.2, -0.12, -0.27, 0xe8e9ea, 14, Math.PI / 2));
  for (const s of [1, -1]) {
    alloy.push(pipe([[0.4, 0.2, s * 0.07], [0.42, 0.34, s * 0.12], [0.3, 0.43, s * 0.14], [0.22, 0.41, s * 0.1]], 0.017, 0xd3d7da, 7));
    bright.push(cyl(0.021, 0.021, 0.035, 0.4, 0.21, s * 0.07, s > 0 ? 0xd0241c : 0x1b53d8, 8));
  }

  // ---- the distributor at the back, and eight leads over the covers to
  // the plugs on the outside of each head
  const dx = -0.27, dy = 0.5;
  alloy.push(cyl(0.03, 0.036, 0.12, dx, dy - 0.04, 0, ALLOY, 12));
  bright.push(cyl(0.056, 0.05, 0.07, dx, dy + 0.05, 0, 0xc21d1d, 16));
  const leads = [];
  for (const s of [1, -1]) for (let k = 0; k < 4; k++) {
    const xk = -0.21 + k * 0.14, a = (k / 3 - 0.5) * 1.1 + (s > 0 ? 0 : Math.PI);
    const top = [dx + Math.sin(a) * 0.036 * (s > 0 ? 1 : -1), dy + 0.09, s * (0.012 + Math.abs(Math.cos(a)) * 0.03)];
    leads.push(pipe([top, [dx + 0.02 + (xk - dx) * 0.25, dy + 0.12 + 0.012 * k, s * 0.14], [xk - 0.02, 0.555 + 0.012 * k, s * 0.41], [xk, 0.45, s * 0.575], [xk, 0.34, s * 0.5]], 0.0085, 0x1b53d8, 5, 22));
    // (the plug boot)
    black.push(tube([xk, 0.36, s * 0.51], [xk, 0.3, s * 0.455], 0.014, 0x0b0b0c, 6));
  }

  // ---- the headers: four pipes a side out of the heads, down and round and
  // up into a megaphone that points up and back over the quarter
  const ends = [];
  for (const s of [1, -1]) {
    const cx = -0.5, cy = 0.55, cz = s * 0.67; // where the four meet
    for (let k = 0; k < 4; k++) {
      const xk = 0.21 - k * 0.14;
      const q = k - 1.5;
      const end = [cx + 0.05 * q, cy + 0.02 * (k % 2 ? 1 : -1) - 0.01 * q, cz + s * 0.028 * (k < 2 ? 1 : -1)];
      chrome.push(pipe([[xk, 0.3, s * 0.44], [xk - 0.01, 0.2, s * 0.56], [xk - 0.06, 0.22, s * 0.68], [xk - 0.16 - 0.02 * k, 0.37, s * 0.73], [(xk + end[0]) / 2 - 0.12, 0.5, s * 0.71], end], 0.031, CHROME, 10, 30));
      // (the flange it bolts to the head with)
      alloy.push(bank(box(0.07, 0.014, 0.07, xk, 0.5, -s * 0.105, 0x9aa1a8), s));
    }
    // the megaphone
    const dir = new THREE.Vector3(-0.9, 0.4, s * 0.1).normalize();
    const a = new THREE.Vector3(cx + 0.03, cy, cz), b = a.clone().addScaledVector(dir, 0.42);
    const cone = new THREE.CylinderGeometry(0.078, 0.06, 0.42, 20, 1, true);
    cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    cone.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    const cc = col(CHROME), n = cone.getAttribute('position').count, cs = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) cs.set([cc.r, cc.g, cc.b], i * 3);
    cone.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    chrome.push(cone);
    // (dark inside)
    const inner = new THREE.CylinderGeometry(0.073, 0.056, 0.4, 16, 1, true);
    inner.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    inner.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    const k0 = inner.getAttribute('position').count, ks = new Float32Array(k0 * 3).fill(0.02);
    inner.setAttribute('color', new THREE.BufferAttribute(ks, 3));
    black.push(inner);
    const tip = new THREE.Object3D();
    tip.position.copy(b);
    tip.userData.dir = dir.clone();
    g.add(tip);
    ends.push(tip);
  }

  g.add(mesh(merge(paint), MAT.engine), mesh(merge(chrome), MAT.metal), mesh(merge(alloy), mm.alloy), mesh(merge(bright), MAT.engine));
  const blk = mesh(merge(black), mm.rubber);
  blk.material.side = THREE.DoubleSide;
  g.add(blk, mesh(merge(leads), mm.lead, false), paper);
  return { group: g, ends };
}

// ------------------------------------------------------------------ the boat
export function buildLumpy(o = {}) {
  const cw = o.cw || { hull: 0xf5c211, deck: 0xa3121d, accent: 0xff8a1e, seat: 0x7b4a2d, trim: 0xf5c211, engine: 0x1767c9 };
  const mm = mats();
  const L = 5.8, B = 2.1, F = 0.6, D = 0.3;
  const group = new THREE.Group();
  const h = hullGeo({ L, B, F, rise: -0.07, D, dead: 12, bs: 0.3, nose: 2.0, keelUp: 0.36, flare: 0.04, top: cw.hull, bottom: 0xf1f1ee, rail: false });
  group.add(mesh(h.geo, MAT.hull));
  const sy = h.sheerY;

  // ---- paint on the topsides: the spear, and a bright rub rail round the sheer
  group.add(mesh(
    sideBand(h, 0.03, 0.84, (u) => sy(u) - 0.33, (u) => sy(u) - 0.05, 0.005, 0xffffff),
    new THREE.MeshPhysicalMaterial({ map: spearTex(cw), vertexColors: true, alphaTest: 0.5, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    false
  ));
  group.add(mesh(sideBand(h, 0.0, 0.996, (u) => sy(u) - 0.045, (u) => sy(u) - 0.004, 0.016, CHROME, 48, 1), MAT.metal, false));
  {
    // the name across the transom (the plane faces aft, starboard to its right)
    const plate = new THREE.PlaneGeometry(1.36, 0.34).rotateY(-Math.PI / 2).translate(-L / 2 - 0.006, F - 0.23, 0);
    const n = plate.getAttribute('position').count;
    plate.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    group.add(mesh(plate, new THREE.MeshPhysicalMaterial({ map: sternTex(cw), vertexColors: true, alphaTest: 0.5, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), false));
  }

  // ---- the decks: the long foredeck with its scallops, a short one aft
  const uA = 0.065, uF = 0.56; // the open part of the boat, from the transom deck to the dash
  const depth = 0.43, gw = 0.13; // (the sole stays clear of the water as the boat hops)
  const y0 = sy(0.3) - depth; // the sole
  const bow = deckGeo(h, uF, 1.0, 0.09, 0xffffff);
  {
    const p = bow.getAttribute('position');
    const uv = new Float32Array(p.count * 2);
    for (let k = 0; k < p.count; k++) {
      uv[k * 2] = (p.getX(k) - h.x(uF)) / (h.x(1) - h.x(uF));
      uv[k * 2 + 1] = 0.5 - p.getZ(k) / B;
    }
    bow.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  group.add(mesh(bow, mm.deck(deckTex(cw, h, uF))));
  const side = col(cw.seat).multiplyScalar(0.72);
  const parts = [];
  parts.push(deckGeo(h, 0.0, uA, 0.02, cw.hull));
  parts.push(cockpitGeo(h, uA, uF, depth, gw, side, cw.hull, 0x26221f));
  // (the ends of the well: under the aft deck and under the dash)
  for (const u of [uA, uF]) parts.push(box(0.02, depth, (h.halfW(u) - gw) * 2, h.x(u), sy(u) - depth / 2, 0, side));
  group.add(mesh(merge(parts), MAT.hull));

  // ---- the cockpit
  const trim = [], metal = [], dark = [];
  const xd = h.x(uF), yd = sy(uF);
  // the dash: a cowl in the hull's colour, raked forward into the deck
  const dash = profile([[xd - 0.04, yd - 0.3], [xd + 0.04, yd - 0.3], [xd + 0.36, yd + 0.04], [xd + 0.08, yd + 0.13], [xd - 0.04, yd + 0.12]], (h.halfW(uF) - gw) * 2 - 0.02, 0, cw.hull, 0.03);
  group.add(mesh(dash, MAT.hull));
  // two bucket seats in tuck and roll: a dark shell, pleats down the back and
  // along the cushion, a fat roll round the top
  const zs = 0.44, sx = h.x(0.435);
  const roll = col(cw.seat).multiplyScalar(0.8);
  for (const zz of [-zs, zs]) {
    dark.push(soft(0.56, 0.14, 0.56, sx, y0 + 0.07, zz, DARK, 0.04));
    dark.push(profile([[sx - 0.36, y0 + 0.12], [sx - 0.2, y0 + 0.12], [sx - 0.3, y0 + 0.8], [sx - 0.42, y0 + 0.8]], 0.58, zz, DARK, 0.04));
    for (let k = -2; k <= 2; k++) {
      trim.push(soft(0.46, 0.11, 0.094, sx + 0.02, y0 + 0.19, zz + k * 0.098, cw.seat, 0.04));
      const pl = soft(0.1, 0.52, 0.094, 0, 0.26, k * 0.098, cw.seat, 0.04);
      pl.rotateZ(0.16);
      pl.translate(sx - 0.2, y0 + 0.24, zz);
      trim.push(pl);
    }
    // the roll over the top and down each side of the back
    const top = soft(0.13, 0.11, 0.6, 0, 0, 0, roll, 0.05);
    top.rotateZ(0.16);
    top.translate(sx - 0.3, y0 + 0.82, zz);
    trim.push(top);
    for (const s of [1, -1]) {
      const b = soft(0.12, 0.6, 0.07, 0, 0.3, 0, roll, 0.03);
      b.rotateZ(0.16);
      b.translate(sx - 0.2, y0 + 0.22, zz + s * 0.27);
      trim.push(b, soft(0.44, 0.15, 0.07, sx + 0.02, y0 + 0.2, zz + s * 0.27, roll, 0.03));
    }
  }
  // padded rolls along the inside of each gunwale
  for (const s of [1, -1]) trim.push(soft(1.5, 0.1, 0.07, h.x(0.43), sy(0.43) - 0.06, s * (h.halfW(0.43) - gw - 0.03), roll, 0.03));
  // gauges: a row across the dash in front of the driver, and a big tacho in
  // a chrome cup on top of it
  dark.push(box(0.012, 0.17, 0.66, xd - 0.046, yd - 0.04, zs, 0x17181a));
  for (const [dz, r] of [[-0.24, 0.036], [-0.12, 0.036], [0, 0.05], [0.12, 0.036], [0.24, 0.036]]) {
    metal.push(cyl(r, r, 0.016, xd - 0.056, yd - 0.04, zs + dz, CHROME, 18, 0, Math.PI / 2));
    dark.push(cyl(r * 0.84, r * 0.84, 0.018, xd - 0.059, yd - 0.04, zs + dz, 0xf4f1e6, 18, 0, Math.PI / 2));
  }
  metal.push(cyl(0.062, 0.05, 0.1, xd + 0.05, yd + 0.2, zs, CHROME, 20, 0, Math.PI / 2), cyl(0.012, 0.012, 0.09, xd + 0.06, yd + 0.14, zs, CHROME, 8));
  dark.push(cyl(0.054, 0.054, 0.012, xd - 0.002, yd + 0.2, zs, 0xf4f1e6, 20, 0, Math.PI / 2));
  // the stick for the reverse bucket, by the driver's hand: chrome, a white ball
  const xl = sx + 0.3, zl = h.halfW(0.47) - gw - 0.1;
  metal.push(tube([xl, y0 + 0.02, zl], [xl + 0.1, y0 + 0.52, zl], 0.013, CHROME, 8), box(0.1, 0.03, 0.06, xl, y0 + 0.02, zl, 0x8f959b));
  dark.push(new THREE.SphereGeometry(0.036, 14, 10).translate(xl + 0.105, y0 + 0.55, zl));
  {
    const ball = dark[dark.length - 1], n = ball.getAttribute('position').count;
    ball.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.92), 3));
  }
  // a foot throttle under the dash
  metal.push(box(0.03, 0.16, 0.08, sx + 0.66, y0 + 0.1, zs + 0.1, 0x8f959b));

  // ---- behind the seats: the motor on two rails, the shaft cover back to
  // the pump, a polished tank in each quarter and the battery
  const ex = h.x(0.255), ey = y0 + 0.32;
  for (const s of [1, -1]) {
    dark.push(box(1.5, 0.1, 0.07, ex - 0.2, y0 + 0.05, s * 0.3, 0x1b1c1e));
    metal.push(box(0.1, 0.2, 0.05, ex + 0.24, y0 + 0.16, s * 0.3, 0x8f959b), box(0.1, 0.2, 0.05, ex - 0.26, y0 + 0.16, s * 0.3, 0x8f959b));
    metal.push(soft(0.56, 0.26, 0.3, h.x(0.11), y0 + 0.14, s * 0.62, 0xc9ccd0, 0.05), cyl(0.03, 0.03, 0.03, h.x(0.11), y0 + 0.285, s * 0.62, CHROME, 12));
  }
  metal.push(cyl(0.11, 0.13, h.x(0.255) - 0.4 - h.x(uA), (h.x(0.255) - 0.4 + h.x(uA)) / 2, ey - 0.06, 0, 0x9aa1a8, 16, 0, Math.PI / 2));
  dark.push(soft(0.3, 0.2, 0.18, h.x(0.36), y0 + 0.1, -0.7, 0x17181a, 0.02));
  // on the aft deck: a fuel filler each side, cleats, a ski eye on the transom
  for (const s of [1, -1]) {
    metal.push(cyl(0.04, 0.04, 0.012, h.x(0.035), F + 0.03, s * 0.5, CHROME, 16));
    metal.push(tube([h.x(0.03) - 0.07, F + 0.05, s * 0.86], [h.x(0.03) + 0.07, F + 0.05, s * 0.86], 0.011, CHROME, 6), box(0.03, 0.04, 0.03, h.x(0.03), F + 0.03, s * 0.86, CHROME));
    const zc = s * (h.halfW(0.8) - 0.055); // (on the deck's plain edge, outside the scallop)
    metal.push(tube([h.x(0.8) - 0.06, sy(0.8) + 0.05, zc + s * 0.03], [h.x(0.8) + 0.06, sy(0.8) + 0.05, zc - s * 0.03], 0.01, CHROME, 6), box(0.026, 0.04, 0.026, h.x(0.8), sy(0.8) + 0.03, zc, CHROME));
  }
  for (const [x, y, r] of [[h.x(0.992), sy(0.992) - 0.14, 0.035], [-L / 2 - 0.012, F - 0.45, 0.04]]) {
    const eye = new THREE.TorusGeometry(r, 0.011, 6, 14).translate(x, y, 0), n = eye.getAttribute('position').count, c = col(CHROME);
    const cs = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) cs.set([c.r, c.g, c.b], i * 3);
    eye.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    metal.push(eye);
  }
  group.add(mesh(merge(trim), MAT.soft), mesh(merge(metal), MAT.metal), mesh(merge(dark), MAT.soft));

  // ---- the motor
  const motor = buildMotor(cw);
  motor.group.position.set(ex, ey, 0);
  group.add(motor.group);

  // ---- the jet unit under the transom
  const jet = jetUnit(0xc9ccd0);
  jet.group.position.set(-L / 2 - 0.12, -0.1, 0);
  group.add(jet.group);

  // lights: red and green on the bow, a white one on a short pole aft
  {
    const g = new THREE.SphereGeometry(0.035, 8, 6);
    const r = new THREE.Mesh(g, MAT.lightR), gr = new THREE.Mesh(g, MAT.lightG), w = new THREE.Mesh(g, MAT.lightW);
    r.position.set(h.x(0.93), sy(0.93) + 0.045, -0.05);
    gr.position.set(h.x(0.93), sy(0.93) + 0.045, 0.05);
    w.position.set(h.x(0.03), F + 0.46, -0.72);
    group.add(r, gr, w, mesh(tube([h.x(0.03), F, -0.72], [h.x(0.03), F + 0.43, -0.72], 0.008, CHROME, 6), MAT.metal));
  }

  // ---- the idle: the motor over on its mounts with each bark, and a puff
  // of exhaust out of each megaphone (left in the air where it came out)
  const puffs = [];
  let root = null, sky = null;
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion();
  const idle = (lp, dt, T) => {
    motor.group.rotation.x = lp.rock;
    const moving = Math.abs((T && (T.u ?? T.speed)) || 0);
    if (lp.beat && moving < 14) {
      if (!root) {
        root = group;
        while (root.parent) root = root.parent;
        sky = root.children.find((o) => o.isHemisphereLight) || null; // (the daylight: a puff is as bright as the day is)
      }
      for (const tip of motor.ends) {
        for (let k = 0; k < 3; k++) {
          let s = puffs.find((p) => p.userData.t >= p.userData.life);
          if (!s) {
            if (puffs.length >= 18) break;
            s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex(), color: 0xe4e6e8, transparent: true, opacity: 0, depthWrite: false }));
            s.userData.t = s.userData.life = 1;
            s.renderOrder = 3;
            puffs.push(s);
          }
          if (s.parent !== root) root.add(s);
          tip.getWorldPosition(_p);
          tip.getWorldQuaternion(_q);
          const d = s.userData.v || (s.userData.v = new THREE.Vector3());
          d.copy(tip.userData.dir).applyQuaternion(_q).multiplyScalar(1.2 + k * 1.1 + Math.random() * 0.7);
          d.x += (Math.random() - 0.5) * 0.4;
          d.z += (Math.random() - 0.5) * 0.4;
          s.position.copy(_p);
          s.userData.t = 0;
          s.userData.life = 0.75 + Math.random() * 0.35;
          s.userData.k = (0.7 + 0.3 * Math.random()) * lp.amp;
          s.visible = true;
        }
      }
    }
    const lit = sky ? Math.min(1, sky.intensity / 0.9) * 0.9 : 0.9;
    for (const s of puffs) {
      const u = s.userData;
      if (u.t >= u.life) continue;
      if (sky) s.material.color.copy(sky.color).multiplyScalar(lit);
      u.t += dt;
      if (u.t >= u.life) {
        s.visible = false;
        continue;
      }
      const f = u.t / u.life;
      u.v.multiplyScalar(Math.exp(-dt * 3.2));
      u.v.y += dt * 0.5;
      s.position.addScaledVector(u.v, dt);
      const sc = 0.2 + 0.85 * Math.pow(f, 0.6);
      s.scale.set(sc, sc, 1);
      s.material.opacity = u.k * Math.min(1, f * 14) * Math.pow(1 - f, 1.6);
    }
  };
  // (when the boat is taken away, so are its puffs)
  const drop = () => {
    for (const s of puffs) {
      s.removeFromParent();
      s.material.dispose();
    }
    puffs.length = 0;
  };

  return {
    group, drives: [jet], L, B, hull: h, idle, drop,
    helm: { x: sx + 0.05, y: y0, z: zs },
    sit: { seat: 0.24, floor: 0, foot: 0.6, x: -0.02 },
    stand: false, seated: true, deckY: y0,
  };
}
