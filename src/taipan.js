// The Taipan 185: an 18 ft 6 pad-bottom speedboat, the kind built low and
// pointed for one job, going fast on flat water. Hardly any freeboard, a long
// closed foredeck that runs to a needle of a bow, a small cockpit sunk into
// the deck with two bucket seats, and a 2.5 litre race outboard hung well aft
// on a jack plate, so high that at speed only the bottom half of its prop is
// in the water. Colours: the deck, the topsides, a pinstripe under a bright
// rub rail and a slash of graphics down each side.
//
// (its own file: boatmodels.js only lists it. Everything is called from the
// builder, so the two files can import from each other.)

import * as THREE from 'three';
import { col, merge, box, cyl, tube, soft, profile, canvasTex } from './boatgeo.js';
import { outboard } from './boatmotors.js';
import { hullGeo, deckGeo, cockpitGeo, MAT } from './boatmodels.js';

const hex = (c) => '#' + col(c).getHexString();

// the deck's gelcoat: glossy, but not such a mirror that the sky washes the
// colour out of a wide flat deck (made the first time a Taipan is built)
let DECK = null;
const deckMat = () => DECK || (DECK = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.3, envMapIntensity: 0.4, side: THREE.DoubleSide }));

function mesh(geo, mat, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// A band painted along both topsides from u0 to u1, between the heights
// lo(u) and hi(u), lying `out` proud of the hull. uvs: along the band (read
// from outside the boat on both sides, so writing is the right way round)
// and across it. c: a vertex colour (white under a texture).
function sideBand(h, u0, u1, lo, hi, out, c, n = 28, rows = 3) {
  const pos = [], uv = [], cs = [], idx = [];
  const C = col(c);
  for (const s of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const f = i / n, u = u0 + (u1 - u0) * f;
      for (let r = 0; r <= rows; r++) {
        const v = r / rows, y = lo(u) + (hi(u) - lo(u)) * v;
        pos.push(h.x(u), y, s * (h.at(u, y) + out));
        uv.push(s > 0 ? f : 1 - f, v);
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

// the graphics down each side: three slashes leaning forward and the boat's
// name after them (clear everywhere else)
const GRAPHICS = new Map();
function graphicsTex(cw) {
  const key = [cw.deck, cw.accent, cw.trim].join('|');
  if (GRAPHICS.has(key)) return GRAPHICS.get(key);
  const t = canvasTex(1024, 128, (g, w, hh) => {
    g.clearRect(0, 0, w, hh);
    const slash = (x, wid, c) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(x, hh * 0.94);
      g.lineTo(x + wid, hh * 0.94);
      g.lineTo(x + wid + hh * 0.62, hh * 0.06);
      g.lineTo(x + hh * 0.62, hh * 0.06);
      g.closePath();
      g.fill();
    };
    slash(w * 0.02, w * 0.075, hex(cw.accent));
    slash(w * 0.115, w * 0.04, hex(cw.trim));
    slash(w * 0.175, w * 0.022, hex(cw.deck));
    g.fillStyle = hex(cw.trim);
    g.textBaseline = 'middle';
    g.font = `italic 900 ${Math.round(hh * 0.78)}px Arial Black, Arial, sans-serif`;
    g.fillText('TAIPAN', w * 0.3, hh * 0.53, w * 0.5);
    g.fillStyle = hex(cw.accent);
    g.font = `italic 900 ${Math.round(hh * 0.42)}px Arial Black, Arial, sans-serif`;
    g.fillText('185', w * 0.83, hh * 0.62, w * 0.15);
  });
  GRAPHICS.set(key, t);
  return t;
}

export function buildTaipan(o = {}) {
  const cw = o.cw || { hull: 0x0b0d10, deck: 0x0b5ccc, accent: 0xe0261c, seat: 0x15171a, trim: 0xe9edf0 };
  const L = 5.64, B = 2.06, F = 0.4, D = 0.27;
  const group = new THREE.Group();
  const dark = 0x0d0e10;
  const h = hullGeo({ L, B, F, rise: 0.1, D, dead: 19, bs: 0.3, nose: 1.55, keelUp: 0.46, flare: 0.03, top: cw.hull, bottom: 0xf1f1ee, rail: false });
  group.add(mesh(h.geo, MAT.hull));

  // paint on the topsides: the pinstripe, and the slashes and name aft of the middle
  const sy = h.sheerY;
  group.add(mesh(sideBand(h, 0.012, 0.975, (u) => sy(u) - 0.085, (u) => sy(u) - 0.06, 0.004, cw.trim, 48, 1), MAT.hull, false));
  const art = mesh(
    sideBand(h, 0.13, 0.6, (u) => sy(u) - 0.245, (u) => sy(u) - 0.105, 0.005, 0xffffff),
    new THREE.MeshPhysicalMaterial({ map: graphicsTex(cw), vertexColors: true, alphaTest: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    false
  );
  group.add(art);
  // the rub rail: a slim bright strip right round the sheer
  group.add(mesh(sideBand(h, 0.0, 0.995, (u) => sy(u) - 0.04, (u) => sy(u) - 0.004, 0.016, 0xd9dde1, 48, 1), MAT.metal, false));

  // ---- the deck: a long crowned foredeck, the cockpit, a flat aft deck
  const uA = 0.19, uF = 0.43; // the cockpit, from its aft end to the dash
  const depth = 0.36, gw = 0.2;
  const parts = [];
  parts.push(deckGeo(h, uF, 1.0, 0.1, cw.deck));
  parts.push(deckGeo(h, 0.0, uA, 0.025, cw.deck));
  parts.push(cockpitGeo(h, uA, uF, depth, gw, dark, cw.deck, 0x23262a));
  // (the ends of the cockpit: under the aft deck and under the dash)
  const y0 = sy(0.3) - depth; // the sole
  for (const u of [uA, uF]) parts.push(box(0.02, depth, (h.halfW(u) - gw) * 2, h.x(u), sy(u) - depth / 2, 0, dark));
  group.add(mesh(merge(parts), deckMat()));

  // ---- in the cockpit
  const trimP = [];
  const xd = h.x(uF), yd = sy(uF);
  // the dash: a black cowl across the front, raked forward into the deck
  trimP.push(profile([[xd - 0.05, yd - 0.24], [xd + 0.05, yd - 0.24], [xd + 0.4, yd + 0.07], [xd + 0.1, yd + 0.155], [xd - 0.05, yd + 0.145]], 1.46, 0, dark, 0.03));
  // two bucket seats: a base, a cushion, a wrapped back and side bolsters
  const sx = h.x(0.29), zs = 0.42;
  for (const zz of [-zs, zs]) {
    trimP.push(soft(0.5, 0.14, 0.5, sx, y0 + 0.07, zz, dark, 0.04));
    trimP.push(soft(0.48, 0.1, 0.44, sx + 0.01, y0 + 0.18, zz, cw.seat, 0.045));
    trimP.push(soft(0.13, 0.52, 0.46, sx - 0.25, y0 + 0.42, zz, cw.seat, 0.05));
    for (const s of [1, -1]) trimP.push(soft(0.4, 0.2, 0.07, sx - 0.04, y0 + 0.25, zz + s * 0.24, cw.seat, 0.03), soft(0.1, 0.4, 0.07, sx - 0.2, y0 + 0.44, zz + s * 0.24, cw.seat, 0.03));
    // (piping in the boat's colour down the middle of the back)
    trimP.push(soft(0.02, 0.4, 0.09, sx - 0.18, y0 + 0.44, zz, cw.deck, 0.008));
  }
  // a padded roll across the back of the cockpit
  trimP.push(soft(0.26, 0.24, (h.halfW(uA) - gw) * 2 - 0.06, h.x(uA) + 0.15, y0 + 0.2, 0, cw.seat, 0.09));
  // the throttle box on the gunwale by the driver's right hand
  const xt = sx + 0.36, zt = h.halfW(0.33) - gw - 0.04;
  trimP.push(soft(0.2, 0.13, 0.07, xt, y0 + 0.42, zt, dark, 0.02));
  group.add(mesh(merge(trimP), MAT.soft));

  const metal = [];
  metal.push(tube([xt, y0 + 0.46, zt - 0.04], [xt + 0.07, y0 + 0.68, zt - 0.04], 0.012, 0xc9ccd0, 8), cyl(0.024, 0.024, 0.07, xt + 0.07, y0 + 0.7, zt - 0.04, 0x15171a, 10, Math.PI / 2));
  // gauges across the dash in front of the driver: a big tacho and four small ones
  for (const [dz, r] of [[0, 0.062], [-0.15, 0.036], [0.15, 0.036], [-0.26, 0.036], [0.26, 0.036]]) {
    metal.push(cyl(r, r, 0.016, xd - 0.058, yd + 0.06, zs + dz, 0xd9dde1, 18, 0, Math.PI / 2), cyl(r * 0.84, r * 0.84, 0.018, xd - 0.06, yd + 0.06, zs + dz, 0x08090a, 18, 0, Math.PI / 2));
  }
  // fuel fillers and cleats on the aft deck, cleats and an eye at the bow
  for (const s of [1, -1]) {
    metal.push(cyl(0.04, 0.04, 0.012, h.x(0.12), sy(0.12) + 0.03, s * 0.62, 0xd9dde1, 16));
    metal.push(tube([h.x(0.035) - 0.07, F + 0.045, s * 0.78], [h.x(0.035) + 0.07, F + 0.045, s * 0.78], 0.011, 0xd9dde1, 6), box(0.03, 0.04, 0.03, h.x(0.035), F + 0.025, s * 0.78, 0xd9dde1));
    metal.push(tube([h.x(0.8) - 0.06, sy(0.8) + 0.05, s * 0.3], [h.x(0.8) + 0.06, sy(0.8) + 0.05, s * 0.3], 0.01, 0xd9dde1, 6), box(0.026, 0.04, 0.026, h.x(0.8), sy(0.8) + 0.03, s * 0.3, 0xd9dde1));
  }
  metal.push(new THREE.TorusGeometry(0.035, 0.011, 6, 14).translate(h.x(0.99), sy(0.99) - 0.14, 0));
  {
    const eye = metal[metal.length - 1], n = eye.getAttribute('position').count, c = col(0xd9dde1);
    const cs = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) cs.set([c.r, c.g, c.b], i * 3);
    eye.setAttribute('color', new THREE.BufferAttribute(cs, 3));
  }
  // the splash well: a dark tray let into the aft deck ahead of the motor
  const well = soft(0.62, 0.02, 0.86, h.x(0.062), F + 0.018, 0, 0x0a0b0c, 0.008);

  // ---- the jack plate: two side plates off the transom and the plate the
  // motor bolts to, a quarter of a metre aft
  const sz = 0.74, shaft = 0.78, set = 0.26;
  const ty = F + 0.05; // the motor's tilt tube
  const jx = -L / 2;
  for (const s of [1, -1]) metal.push(box(set, 0.3, 0.02, jx - set / 2, ty - 0.2, s * 0.2, 0x1b1e22));
  metal.push(box(0.03, 0.4, 0.44, jx - set - 0.015, ty - 0.19, 0, 0x1b1e22), box(0.03, 0.36, 0.44, jx - 0.015, ty - 0.2, 0, 0x1b1e22));
  metal.push(tube([jx - 0.03, ty - 0.2, 0], [jx - set, ty - 0.08, 0], 0.03, 0x2b2f33, 10)); // its ram
  group.add(mesh(merge(metal), MAT.metal));
  group.add(mesh(well, MAT.soft));

  // ---- the motor: a black 2.5 litre race outboard, the plate over its prop
  // a hand above the bottom of the boat
  const ob = outboard({ size: sz, shaft, cowl: 0x0c0d0f, lower: 0x0c0d0f, hp: '2.5', type: 'EFI', accent: hex(cw.accent), ink: '#e9edf0', pin: '#e9edf0', blades: 3 });
  ob.group.position.set(jx - set - 0.03 - 0.09 * sz, ty, 0);
  group.add(ob.group);

  // lights: red and green on the bow, a white one on a short pole aft
  {
    const g = new THREE.SphereGeometry(0.035, 8, 6);
    const r = new THREE.Mesh(g, MAT.lightR), gr = new THREE.Mesh(g, MAT.lightG), w = new THREE.Mesh(g, MAT.lightW);
    r.position.set(h.x(0.93), sy(0.93) + 0.06, -0.05);
    gr.position.set(h.x(0.93), sy(0.93) + 0.06, 0.05);
    w.position.set(h.x(0.05), F + 0.5, -0.8);
    group.add(r, gr, w, mesh(tube([h.x(0.05), F, -0.8], [h.x(0.05), F + 0.47, -0.8], 0.008, 0xd9dde1, 6), MAT.metal));
  }

  return {
    group, drives: [ob], L, B, hull: h,
    helm: { x: sx + 0.05, y: y0, z: zs },
    sit: { seat: 0.14, floor: 0, foot: 0.62, x: -0.04 },
    stand: false, seated: true, deckY: y0,
  };
}
