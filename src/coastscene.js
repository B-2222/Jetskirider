// What you see on the TURQUOISE COAST: the land in fine detail near you
// (chunks of ground that sharpen as you get close, so the ruts, shelves and
// twisters are really there under your tyres), limestone boulders, the low
// grey-green heath and peppermint trees, the mud bog and the creek, and the
// park itself: the car park with its toilet block and shelter, the info
// board and the deflate-your-tyres sign, track and feature signs, the
// green/blue/black climb markers and a timber lookout on the ridge.

import * as THREE from 'three';
import { makeNoise2D, makeRng, smoothstep } from './util.js';
import { PARK, CAR_PARK, FEATURES, CLIMBS, RIDGE_TOP, RIDGE_H, RAMP, TRAILER_BAYS } from './coastland.js';
import { buildMx } from './mxscene.js';
import { buildJumpPark } from './jumpscene.js';

const N = makeNoise2D(5150);
const sm = smoothstep;
const CH = 64; // chunk size (m)
const LODS = [1, 2, 4, 8]; // cell size per level of detail
const NEAR = [130, 330, 760]; // switch distances

function grainTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const img = g.createImageData(256, 256);
  const R = makeRng(77);
  for (let i = 0; i < 256 * 256; i++) {
    const v = 205 + R() * 50;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ------------------------------------------------------------------ the ground
// The land shader draws the tracks from per-vertex data (coastland.js
// trackAttr), so they stay sharp however coarse the mesh is: packed sand
// (or clay up the ridge, or worn limestone in the rock garden) with two
// darker wheel ruts and tyre tread in them, a grassy crown, loose sand
// pushed up at the edges, a scruffy edge into the heath, and the ruts and
// berms shaped in the lighting. The heath gets bare sand showing between
// the scrub close up.
const LAND_GLSL = `
float lh21(vec2 p) { p = mod(p, 289.0); p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float lvn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lh21(i), lh21(i + vec2(1.0, 0.0)), f.x), mix(lh21(i + vec2(0.0, 1.0)), lh21(i + vec2(1.0, 1.0)), f.x), f.y);
}
// the track's cross-section (metres) and its slope, by distance from the centre
float trkH(float a) { return -0.09 * exp(-pow((a - 0.8) / 0.3, 2.0)) + 0.035 * exp(-pow(a / 0.4, 2.0)) + 0.06 * exp(-pow((a - 2.05) / 0.32, 2.0)); }
`;
function landMaterial(land) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, map: grainTexture() });
  const mx = land.mx;
  const f = (v) => v.toFixed(3);
  const MX_GLSL = `\nconst float MXL = ${f(mx.L)};\nconst float MXLINE = ${f(mx.lineS)};\nconst float MXW = ${f(mx.hw)};\n`;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 trk;\nattribute vec4 tsf;\nattribute vec4 mxa;\nvarying vec4 vTrk;\nvarying vec4 vTsf;\nvarying vec4 vMx;\nvarying vec2 vWxz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrk = trk; vTsf = tsf; vMx = mxa; vWxz = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vTrk;\nvarying vec4 vTsf;\nvarying vec4 vMx;\nvarying vec2 vWxz;' + LAND_GLSL + MX_GLSL)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 wp = vWxz;
          // the heath: pale sand between the scrub
          float hk = vTrk.w;
          if (hk > 0.01) {
            float m = lvn(wp * 1.3) * 0.5 + lvn(wp * 4.1 + 7.0) * 0.5;
            float gap = smoothstep(0.6, 0.82, m);
            vec3 scrub = diffuseColor.rgb * (0.78 + 0.4 * lvn(wp * 6.5));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(scrub, vec3(0.27, 0.235, 0.16), gap * 0.75), hk);
          }
          float tw = vTrk.z;
          float a = abs(vTrk.x);
          if (tw > 0.01 && a < 3.4) {
            float s = vTrk.y;
            float en = lvn(wp * 0.8) - 0.5 + (lvn(wp * 3.1) - 0.5) * 0.4;
            float clay = clamp(vTsf.z, 0.0, 1.0), rock = clamp(vTsf.w, 0.0, 1.0);
            vec3 base = mix(vec3(0.46, 0.34, 0.17), vec3(0.4, 0.14, 0.05), clay);
            vec3 rutC = mix(vec3(0.28, 0.2, 0.1), vec3(0.27, 0.09, 0.03), clay);
            vec3 loose = mix(vec3(0.56, 0.44, 0.25), vec3(0.48, 0.19, 0.07), clay);
            base = mix(base, diffuseColor.rgb * 1.05, rock);
            rutC = mix(rutC, diffuseColor.rgb * 0.55, rock);
            loose = mix(loose, diffuseColor.rgb, rock);
            vec3 col = base * (0.92 + 0.16 * lvn(wp * 1.7));
            // the wheel ruts: packed darker, a tyre's tread pressed in
            float ra = abs(a - 0.8);
            float rut = 1.0 - smoothstep(0.12, 0.34, ra + en * 0.06);
            float tyre = 1.0 - smoothstep(0.1, 0.15, ra);
            float tf = 1.0 - smoothstep(0.04, 0.12, fwidth(s * 3.0));
            float tread = step(0.5, fract(s * 3.0 + ra * 2.6)) * tyre * tf;
            col = mix(col, rutC, rut * 0.85);
            col *= 1.0 - tread * 0.12;
            // the crown between the ruts: dry grass in tufts
            float crown = 1.0 - smoothstep(0.22, 0.42, a);
            float grass = smoothstep(0.45, 0.7, lvn(wp * 3.3) * 0.7 + lvn(wp * 9.0) * 0.3) * crown * (1.0 - clay * 0.7) * (1.0 - rock);
            col = mix(col, vec3(0.15, 0.14, 0.06), grass * 0.85);
            // loose sand thrown up at the edges
            float berm = exp(-pow((a - 1.95 + en * 0.25) / 0.28, 2.0));
            col = mix(col, loose, berm * 0.6);
            // a scruffy edge into the heath
            float edge = 1.0 - smoothstep(2.0, 2.6, a + en * 0.7);
            float verge = (1.0 - smoothstep(2.4, 3.3, a + en * 0.9)) * (1.0 - edge);
            vec3 outC = mix(diffuseColor.rgb, loose * 0.8, verge * 0.45);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(outC, col, edge), tw);
          }
        }
        // the MX track: groomed brown loam (the colour's in the vertices),
        // a darker racing line wandering across it, tyre streaks, loose
        // dirt and clods out by the edges, the start pad, a chequered
        // start/finish line and a white line across at each checkpoint
        {
          float mk = vMx.w;
          if (mk > 0.004) {
            vec2 wp = vWxz;
            float lat = vMx.x;
            // (along it: kept as an angle, so it blends across the loop's seam)
            float s = atan(vMx.z, vMx.y) * (MXL / 6.2831853);
            if (s < 0.0) s += MXL;
            float a = abs(lat);
            float en = lvn(wp * 0.6) - 0.5;
            vec3 dirt = diffuseColor.rgb;
            float rl = 1.5 * sin(s * 0.0205 + 0.7) + 0.6 * sin(s * 0.057);
            float line = exp(-pow((lat - rl) / 1.5, 2.0));
            dirt *= 1.0 - line * 0.24;
            float st = lvn(vec2(lat * 6.0 + en * 2.0, s * 0.06));
            dirt *= 1.0 - smoothstep(0.55, 0.85, st) * 0.18 * (0.5 + line);
            float edge = smoothstep(MXW - 1.4, MXW + 0.7, a + en * 1.2);
            vec3 loose = vec3(0.21, 0.145, 0.085) * (0.85 + 0.3 * lvn(wp * 3.7));
            dirt = mix(dirt, loose, edge * 0.7);
            // (clods: lumps of darker dirt kicked up, more of them out wide)
            float cl = lvn(wp * 5.3) * 0.65 + lvn(wp * 13.0 + 3.1) * 0.35;
            dirt *= 1.0 - smoothstep(0.68, 0.78, cl) * 0.3 * (0.35 + edge);
            if (a < MXW) {
              float ds = s - MXLINE;
              // the start pad behind the gate: concrete, a lane per rider
              if (ds > -9.0 && ds < -1.5) {
                float lane = 1.0 - smoothstep(0.02, 0.05, abs(fract(lat + 0.5) - 0.5));
                dirt = mix(vec3(0.2, 0.195, 0.18) * (0.88 + 0.2 * lvn(wp * 2.3)), vec3(0.62, 0.6, 0.55), lane * 0.75);
              }
              if (abs(ds) < 0.9) dirt = mix(vec3(0.025), vec3(0.7, 0.7, 0.67), mod(floor(s / 0.45) + floor((lat + 20.0) / 0.45), 2.0));
              ${mx.cps.map((c) => `if (abs(s - ${f(c)}) < 0.16) dirt = vec3(0.82, 0.81, 0.76);`).join('\n              ')}
            }
            diffuseColor.rgb = mix(diffuseColor.rgb, dirt, mk);
          }
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float a = abs(vTrk.x);
          if (vTrk.z > 0.01 && a < 3.0) {
            float e = 0.02;
            float dh = (trkH(a + e) - trkH(a - e)) / (2.0 * e) * sign(vTrk.x);
            vec3 lv = normalize((viewMatrix * vec4(vTsf.x, 0.0, vTsf.y, 0.0)).xyz);
            normal = normalize(normal - lv * dh * 1.4 * vTrk.z);
          }
        }`,
      );
  };
  return mat;
}

class Chunks {
  constructor(land, scene) {
    this.land = land;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.mat = landMaterial(land);
    this.nx = Math.ceil((PARK.x1 - PARK.x0) / CH);
    this.nz = Math.ceil((PARK.z1 - PARK.z0) / CH);
    this.chunks = [];
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const x0 = PARK.x0 + i * CH, z0 = PARK.z0 + j * CH;
        this.chunks.push({ i, j, x0, z0, cx: x0 + CH / 2, cz: z0 + CH / 2, meshes: [null, null, null, null], want: 3, shown: -1, job: null });
      }
    }
    this.queue = [];
    this.c = new THREE.Color();
    // the coarsest level everywhere straight away
    for (const ch of this.chunks) this.finish(ch, 3, this.run(this.make(ch, 3)));
    for (const ch of this.chunks) this.show(ch, 3);
  }

  run(gen) {
    let r;
    do r = gen.next();
    while (!r.done);
    return r.value;
  }

  // a chunk's geometry, built a few rows at a time
  *make(ch, lod) {
    const L = this.land;
    const cell = LODS[lod];
    const n = CH / cell + 1; // verts per side
    const m = n + 2; // with a border for the normals
    const hs = new Float32Array(m * m);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) hs[j * m + i] = L.heightAt(ch.x0 + (i - 1) * cell, ch.z0 + (j - 1) * cell);
      if (j % 6 === 5) yield;
    }
    const skirt = 4 * (n - 1);
    const count = n * n + skirt;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    // the track and heath data for the land shader (the far level paints the
    // tracks into the colours instead)
    const trk = new Float32Array(count * 4), tsf = new Float32Array(count * 4), mxa = new Float32Array(count * 4);
    const fine = lod < 3;
    const ta = this.ta || (this.ta = {});
    const ma = this.ma || (this.ma = {});
    const mxL = L.mx.L;
    const c = this.c;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = ch.x0 + i * cell, z = ch.z0 + j * cell;
        const k = (j + 1) * m + (i + 1);
        const h = hs[k];
        const dx = (hs[k + 1] - hs[k - 1]) / (2 * cell), dz = (hs[k + m] - hs[k - m]) / (2 * cell);
        const o = j * n + i;
        pos[o * 3] = x;
        pos[o * 3 + 1] = h;
        pos[o * 3 + 2] = z;
        const l = 1 / Math.hypot(dx, 1, dz);
        nor[o * 3] = -dx * l;
        nor[o * 3 + 1] = l;
        nor[o * 3 + 2] = -dz * l;
        uv[o * 2] = x / 3;
        uv[o * 2 + 1] = z / 3;
        const nn = N.fbm(x / 40, z / 40, 2) * 0.5 + 0.5;
        L.colorAt(x, z, h, Math.hypot(dx, dz), nn, c, fine);
        if (fine) {
          L.trackAttr(x, z, ta);
          trk[o * 4] = ta.lat;
          trk[o * 4 + 1] = ta.s;
          trk[o * 4 + 2] = ta.w;
          tsf[o * 4] = ta.rx;
          tsf[o * 4 + 1] = ta.rz;
          tsf[o * 4 + 2] = ta.clay;
          tsf[o * 4 + 3] = ta.rock;
          L.mxAttr(x, z, ma);
          if (ma.k > 0) {
            const th = (ma.s / mxL) * Math.PI * 2;
            mxa[o * 4] = ma.lat;
            mxa[o * 4 + 1] = Math.cos(th);
            mxa[o * 4 + 2] = Math.sin(th);
            mxa[o * 4 + 3] = ma.k;
          }
        } else trk[o * 4] = 12;
        trk[o * 4 + 3] = fine ? L.heathK : 0;
        const shade = 0.88 + 0.12 * N.noise(x / 5, z / 5);
        col[o * 3] = c.r * shade;
        col[o * 3 + 1] = c.g * shade;
        col[o * 3 + 2] = c.b * shade;
      }
      if (j % 8 === 7) yield;
    }
    // a skirt round the edge hides the cracks where two levels meet
    const edge = [];
    for (let i = 0; i < n - 1; i++) edge.push(i); // bottom row, left to right
    for (let j = 0; j < n - 1; j++) edge.push(j * n + n - 1); // right column
    for (let i = n - 1; i > 0; i--) edge.push((n - 1) * n + i); // top row
    for (let j = n - 1; j > 0; j--) edge.push(j * n); // left column
    const drop = 0.6 + cell * 0.6;
    edge.forEach((src, e) => {
      const o = n * n + e;
      pos[o * 3] = pos[src * 3];
      pos[o * 3 + 1] = pos[src * 3 + 1] - drop;
      pos[o * 3 + 2] = pos[src * 3 + 2];
      for (let a = 0; a < 3; a++) {
        nor[o * 3 + a] = nor[src * 3 + a];
        col[o * 3 + a] = col[src * 3 + a];
      }
      uv[o * 2] = uv[src * 2];
      uv[o * 2 + 1] = uv[src * 2 + 1];
      for (let a = 0; a < 4; a++) {
        trk[o * 4 + a] = trk[src * 4 + a];
        tsf[o * 4 + a] = tsf[src * 4 + a];
        mxa[o * 4 + a] = mxa[src * 4 + a];
      }
    });
    const idx = new (count > 65535 ? Uint32Array : Uint16Array)((n - 1) * (n - 1) * 6 + skirt * 6);
    let p = 0;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i, b = a + 1, cc = a + n, d = cc + 1;
        idx[p++] = a;
        idx[p++] = cc;
        idx[p++] = b;
        idx[p++] = b;
        idx[p++] = cc;
        idx[p++] = d;
      }
    }
    for (let e = 0; e < skirt; e++) {
      const a = edge[e], b = edge[(e + 1) % skirt], sa = n * n + e, sb = n * n + ((e + 1) % skirt);
      idx[p++] = a;
      idx[p++] = b;
      idx[p++] = sa;
      idx[p++] = b;
      idx[p++] = sb;
      idx[p++] = sa;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('trk', new THREE.BufferAttribute(trk, 4));
    g.setAttribute('tsf', new THREE.BufferAttribute(tsf, 4));
    g.setAttribute('mxa', new THREE.BufferAttribute(mxa, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }

  finish(ch, lod, g) {
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.receiveShadow = true;
    mesh.userData.seabed = true; // (ULTRA: the sea draws its own floor)
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    this.group.add(mesh);
    ch.meshes[lod] = mesh;
  }

  show(ch, lod) {
    if (ch.shown === lod) return;
    for (let k = 0; k < 4; k++) if (ch.meshes[k]) ch.meshes[k].visible = k === lod;
    ch.shown = lod;
  }

  // pick each chunk's level by distance; build what's missing within a time budget
  update(cx, cz, budgetMs = 3) {
    const want = [];
    for (const ch of this.chunks) {
      const d = Math.max(0, Math.hypot(ch.cx - cx, ch.cz - cz) - CH * 0.5);
      const lod = d < NEAR[0] ? 0 : d < NEAR[1] ? 1 : d < NEAR[2] ? 2 : 3;
      ch.want = lod;
      if (ch.meshes[lod]) this.show(ch, lod);
      else {
        // show the best we have that's coarser, while the fine one builds
        for (let k = lod + 1; k < 4; k++) {
          if (ch.meshes[k]) {
            this.show(ch, k);
            break;
          }
        }
        want.push([d, ch, lod]);
      }
      // free fine levels we've left well behind
      for (let k = 0; k < 2; k++) {
        if (ch.meshes[k] && k < lod - 1 && ch.shown !== k) {
          ch.meshes[k].geometry.dispose();
          this.group.remove(ch.meshes[k]);
          ch.meshes[k] = null;
        }
      }
    }
    want.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
    const t0 = performance.now();
    for (const [, ch, lod] of want) {
      if (performance.now() - t0 > budgetMs) break;
      if (!ch.job || ch.job.lod !== lod) ch.job = { lod, gen: this.make(ch, lod) };
      let r;
      do r = ch.job.gen.next();
      while (!r.done && performance.now() - t0 < budgetMs);
      if (r.done) {
        this.finish(ch, lod, r.value);
        ch.job = null;
        if (ch.want === lod) this.show(ch, lod);
      } else break;
    }
  }

  // build the ground right round a spot now (after a teleport), so you
  // don't land on the coarse level while the fine one builds
  warmNear(cx, cz, ms = 350) {
    this.update(cx, cz, ms);
  }

  // build everything near a spot now (before the first frame there)
  warm(cx, cz) {
    for (let k = 0; k < 4; k++) this.update(cx, cz, 1e9);
  }
}

// ------------------------------------------------------------------ rocks
function buildRocks(land) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.16 * N.noise(x * 2.1 + 3, z * 2.1 + y * 1.3) + 0.08 * N.noise(x * 5, y * 5);
    // flat-ish tops and pocked faces: weathered limestone
    p.setXYZ(i, x * k, y * k * (y > 0.6 ? 0.92 : 1), z * k);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
  const rocks = land.rocks;
  const im = new THREE.InstancedMesh(geo, mat, rocks.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  const c = new THREE.Color();
  rocks.forEach((r, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -r.rot);
    // the physics dome: an ellipsoid cap 1.44 r tall at its centre
    s.set(r.r * r.sx, 1.44 * r.r, r.r);
    v.set(r.x, r.top - 1.44 * r.r, r.z);
    m.compose(v, q, s);
    im.setMatrixAt(i, m);
    const t = 0.8 + 0.22 * N.noise(r.x / 30, r.z / 30) + 0.12 * N.noise(r.x * 1.7, r.z * 1.7);
    if ((i * 7919) % 5 === 0) c.setRGB(0.15 * t, 0.145 * t, 0.135 * t); // weathered grey
    else if ((i * 7919) % 7 === 1) c.setRGB(0.27 * t, 0.2 * t, 0.13 * t); // stained with the red soil
    else c.setRGB(0.27 * t, 0.245 * t, 0.195 * t);
    im.setColorAt(i, c);
  });
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

// ------------------------------------------------------------------ ledges
// The limestone ledges of the hard lines (coastland.js addLedge): a slab
// with a flat top (the plane the tyres climb) and layered faces down into
// the ground.
function buildSlabs(land) {
  const pos = [], col = [];
  const R = makeRng(515);
  const tri = (a, b, c, ca, cb, cc) => {
    pos.push(...a, ...b, ...c);
    col.push(...ca, ...cb, ...cc);
  };
  let base = [0.29, 0.265, 0.21];
  const shadeAt = (y, side) => {
    const band = 0.9 + 0.1 * Math.sin(y * 14 + R() * 0.6);
    const k = side ? 0.68 * band : 0.92 + R() * 0.12;
    return [base[0] * k, base[1] * k, base[2] * k];
  };
  for (const L of land.slabs) {
    base = L.red ? [0.25, 0.085, 0.035] : [0.29, 0.265, 0.21]; // (Red Gully is red sandstone)
    const nu = 6, nv = 4;
    const P = (u, v, y) => [L.ox + L.fx * u + L.rx * v, y, L.oz + L.fz * u + L.rz * v];
    const uAt = (i, v) => {
      const a = L.u0 + v * L.t0, b = L.u1 + v * L.t1;
      return a + ((b - a) * i) / nu;
    };
    const topAt = (i) => L.top0 + ((L.top1 - L.top0) * i) / nu;
    // the top: a grid, a touch uneven
    const top = [];
    for (let j = 0; j <= nv; j++) {
      const v = -L.hw + (2 * L.hw * j) / nv;
      const row = [];
      for (let i = 0; i <= nu; i++) {
        const inner = i > 0 && i < nu && j > 0 && j < nv;
        row.push(P(uAt(i, v), v, topAt(i) - (inner ? R() * 0.025 : 0)));
      }
      top.push(row);
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = top[j][i], b = top[j][i + 1], c = top[j + 1][i], d = top[j + 1][i + 1];
        tri(a, c, b, shadeAt(a[1]), shadeAt(c[1]), shadeAt(b[1]));
        tri(b, c, d, shadeAt(b[1]), shadeAt(c[1]), shadeAt(d[1]));
      }
    }
    // the faces, down to below the ground
    let low = 1e9;
    for (const [i, v] of [[0, -L.hw], [0, L.hw], [nu, -L.hw], [nu, L.hw], [nu / 2, 0]]) {
      const p = P(uAt(i, v), v, 0);
      low = Math.min(low, land.heightAt(p[0], p[2]));
    }
    const bot = low - 0.5;
    const edge = [];
    for (let i = 0; i <= nu; i++) edge.push(top[0][i]); // right side... (v = -hw)
    for (let j = 1; j <= nv; j++) edge.push(top[j][nu]); // back
    for (let i = nu - 1; i >= 0; i--) edge.push(top[nv][i]); // the other side
    for (let j = nv - 1; j >= 1; j--) edge.push(top[j][0]); // front
    for (let k = 0; k < edge.length; k++) {
      const a = edge[k], b = edge[(k + 1) % edge.length];
      const a2 = [a[0], bot, a[2]], b2 = [b[0], bot, b[2]];
      tri(a, b, a2, shadeAt(a[1], 1), shadeAt(b[1], 1), shadeAt(bot, 1));
      tri(b, b2, a2, shadeAt(b[1], 1), shadeAt(bot, 1), shadeAt(bot, 1));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide }));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ------------------------------------------------------------------ plants
function bushGeo() {
  const parts = [];
  const R = makeRng(31);
  for (let k = 0; k < 3; k++) {
    const g = new THREE.IcosahedronGeometry(0.55 + R() * 0.25, 0);
    g.scale(1, 0.62, 1);
    g.translate((R() - 0.5) * 0.7, 0.28 + R() * 0.15, (R() - 0.5) * 0.7);
    parts.push(g);
  }
  return mergeSimple(parts);
}
function treeGeo() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.12, 0.2, 2.4, 6);
  trunk.translate(0, 1.2, 0);
  trunk.rotateZ(0.12);
  parts.push(colorGeo(trunk, 0x3a2c22));
  const R = makeRng(8);
  for (let k = 0; k < 4; k++) {
    const g = new THREE.IcosahedronGeometry(1.1 + R() * 0.5, 1);
    g.scale(1.25, 0.7, 1.25);
    g.translate((R() - 0.5) * 1.8, 2.6 + R() * 0.9, (R() - 0.5) * 1.8);
    parts.push(colorGeo(g, 0xffffff));
  }
  return mergeSimple(parts);
}
function tuftGeo() {
  // spinifex on the dunes: a spiky clump
  const parts = [];
  for (let k = 0; k < 7; k++) {
    const g = new THREE.ConeGeometry(0.05, 0.55, 3);
    g.translate(0, 0.27, 0);
    g.rotateZ(0.5 + (k % 3) * 0.12);
    g.rotateY((k / 7) * Math.PI * 2);
    parts.push(g);
  }
  return mergeSimple(parts);
}
function colorGeo(g, hex) {
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function mergeSimple(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const a of ['position', 'normal', 'color']) {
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
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  return out;
}

class Plants {
  constructor(land, scene) {
    this.land = land;
    this.scene = scene;
    this.blocks = [];
    const B = 256;
    const R = makeRng(2024);
    const types = {
      bush: { geo: bushGeo(), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), items: new Map() },
      tree: { geo: treeGeo(), mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), items: new Map() },
      tuft: { geo: tuftGeo(), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), items: new Map() },
    };
    const q = {};
    const put = (type, x, z, s, rot, col) => {
      const key = Math.floor((x - PARK.x0) / B) * 64 + Math.floor((z - PARK.z0) / B);
      let l = types[type].items.get(key);
      if (!l) types[type].items.set(key, (l = []));
      l.push([x, land.heightAt(x, z) - 0.05, z, s, rot, col]);
    };
    const clearOf = (x, z, gap) => {
      const t = land.nearestTrack(x, z, gap + 4, q);
      if (t && t.d < t.w + gap) return false;
      if (Math.abs(x - CAR_PARK.x) < CAR_PARK.w / 2 + 6 && Math.abs(z - CAR_PARK.z) < CAR_PARK.d / 2 + 6) return false;
      if (land.pondAt(x, z) > -1e8) return false;
      if (!land.mx.clearOf(x, z, gap)) return false;
      return true;
    };
    // heath: denser in the hollows, thinning on the dunes
    for (let i = 0; i < 26000; i++) {
      const x = PARK.x0 + R() * (PARK.x1 - PARK.x0), z = PARK.z0 + R() * (PARK.z1 - PARK.z0);
      const inland = land.shoreZ(x) - z;
      if (inland < 95) continue;
      const dune = land.duneK(x, z);
      const dens = (0.35 + 0.65 * sm(-0.3, 0.4, N.fbm(x / 60, z / 60, 2))) * (1 - dune * 0.95) * (z < RIDGE_TOP + 70 && z > RIDGE_TOP - 10 ? 0.25 : 1) * (1 - 0.8 * land.mx.cleared(x, z));
      if (R() > dens) continue;
      if (!clearOf(x, z, 1.6)) continue;
      const c = new THREE.Color().setRGB(0.06 + R() * 0.04, 0.08 + R() * 0.04, 0.035 + R() * 0.02);
      if (R() < 0.12) c.setRGB(0.17, 0.16, 0.08); // dry, yellowing ones
      put('bush', x, z, 0.5 + R() * 0.9, R() * 6.28, c);
    }
    // peppermint and tuart trees in loose groves
    for (let g = 0; g < 70; g++) {
      const gx = PARK.x0 + 80 + R() * (PARK.x1 - PARK.x0 - 160), gz = PARK.z0 + 60 + R() * (PARK.z1 - PARK.z0 - 400);
      if (land.shoreZ(gx) - gz < 150 || land.duneK(gx, gz) > 0.1) continue;
      for (let k = 0; k < 2 + Math.floor(R() * 6); k++) {
        const x = gx + (R() - 0.5) * 60, z = gz + (R() - 0.5) * 60;
        if (!clearOf(x, z, 4) || land.mx.cleared(x, z) > 0.2) continue;
        const c = new THREE.Color().setRGB(0.06 + R() * 0.03, 0.1 + R() * 0.04, 0.04);
        put('tree', x, z, 0.8 + R() * 0.7, R() * 6.28, c);
      }
    }
    // spinifex on the foredune and dune edges
    for (let i = 0; i < 9000; i++) {
      const x = -900 + R() * 2200;
      const inland = 40 + R() * 90;
      const z = land.shoreZ(x) - inland;
      if (!clearOf(x, z, 1)) continue;
      put('tuft', x, z, 0.7 + R() * 0.8, R() * 6.28, new THREE.Color().setRGB(0.3, 0.3, 0.15));
    }
    const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const [name, T] of Object.entries(types)) {
      for (const [key, list] of T.items) {
        const im = new THREE.InstancedMesh(T.geo, T.mat, list.length);
        let cx = 0, cz = 0;
        list.forEach(([x, y, z, sc, rot, col], i) => {
          qq.setFromAxisAngle(up, rot);
          s.set(sc, sc * (name === 'bush' ? 0.8 + 0.4 * ((i * 37) % 10) / 10 : 1), sc);
          v.set(x, y, z);
          m.compose(v, qq, s);
          im.setMatrixAt(i, m);
          im.setColorAt(i, col);
          cx += x;
          cz += z;
        });
        im.castShadow = name === 'tree';
        im.receiveShadow = true;
        im.computeBoundingSphere();
        scene.add(im);
        this.blocks.push({ im, x: cx / list.length, z: cz / list.length, far: name === 'tree' ? 1400 : name === 'bush' ? 520 : 380 });
      }
    }
  }

  update(cx, cz) {
    for (const b of this.blocks) b.im.visible = Math.hypot(b.x - cx, b.z - cz) < b.far + 180;
    this.updateNear(cx, cz);
  }

  // close up, the heath is thick: small shrubs packed in blocks round the
  // camera, built as you come and dropped as you go (one block a frame)
  updateNear(cx, cz) {
    const NB = 96, R1 = 190, R2 = 260;
    const near = this.near || (this.near = new Map());
    if (!this.shrub) {
      const g = new THREE.IcosahedronGeometry(0.5, 0);
      g.scale(1, 0.55, 1);
      g.translate(0, 0.16, 0);
      this.shrub = { geo: g, mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }) };
    }
    if (!this.tuft) this.tuft = { geo: tuftGeo(), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }) };
    for (const [k, b] of near) {
      if (Math.hypot(b.x - cx, b.z - cz) > R2) {
        for (const im of b.ims) {
          this.scene.remove(im);
          im.dispose();
        }
        near.delete(k);
      }
    }
    const i0 = Math.floor((cx - R1) / NB), i1 = Math.floor((cx + R1) / NB);
    const j0 = Math.floor((cz - R1) / NB), j1 = Math.floor((cz + R1) / NB);
    let best = null, bd = 1e9;
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = i * 4096 + j;
        if (near.has(k)) continue;
        const d = Math.hypot((i + 0.5) * NB - cx, (j + 0.5) * NB - cz);
        if (d < R1 && d < bd) {
          bd = d;
          best = [i, j, k];
        }
      }
    }
    if (best) near.set(best[2], this.nearBlock(best[0], best[1], NB));
  }

  nearBlock(i, j, NB) {
    const land = this.land;
    const R = makeRng(((i * 73856093) ^ (j * 19349663)) >>> 0);
    const x0 = i * NB, z0 = j * NB;
    const list = [];
    const q = {};
    const tries = Math.round((NB * NB) / 9);
    for (let n = 0; n < tries; n++) {
      const x = x0 + R() * NB, z = z0 + R() * NB;
      if (x < PARK.x0 + 10 || x > PARK.x1 - 10 || z < PARK.z0 + 10 || z > PARK.z1 - 10) continue;
      const inland = land.shoreZ(x) - z;
      if (inland < 110) continue;
      const dens = (0.3 + 0.7 * sm(-0.35, 0.2, N.fbm(x / 13, z / 13, 2))) * (1 - land.duneK(x, z)) * (z < RIDGE_TOP + 70 ? 0.2 : 1) * (1 - 0.85 * land.mx.cleared(x, z));
      if (R() > dens) continue;
      const t = land.nearestTrack(x, z, 6, q);
      if (t && t.d < t.w + 0.5) continue;
      if (!this.okHere(x, z)) continue;
      list.push([x, z, 0.45 + R() * 0.8, R() * 6.28, R()]);
    }
    // the heath crowds the track: a wall of bigger shrubs along its edges,
    // and dry grass on the crown and the verges
    const tufts = [];
    for (let n = 0; n < tries * 3; n++) {
      const x = x0 + R() * NB, z = z0 + R() * NB;
      const t = land.nearestTrack(x, z, 6, q);
      if (!t || t.t.climb) continue;
      const d = t.d, ins = x > PARK.x0 + 10 && x < PARK.x1 - 10 && z > PARK.z0 + 10 && z < PARK.z1 - 10;
      if (!ins || land.shoreZ(x) - z < 105) continue;
      if (d > t.w + 0.5 && d < t.w + 2.6) {
        if (R() < 0.75 && this.okHere(x, z)) list.push([x, z, 0.7 + R() * 0.75, R() * 6.28, R()]);
      } else if ((d < 0.3 || (d > 1.9 && d < t.w + 0.4)) && R() < 0.35 && this.okHere(x, z)) {
        tufts.push([x, z, 0.35 + R() * 0.35, R() * 6.28]);
      }
    }
    const im = new THREE.InstancedMesh(this.shrub.geo, this.shrub.mat, Math.max(1, list.length));
    im.count = list.length;
    const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    list.forEach(([x, z, sc, rot, r], k) => {
      qq.setFromAxisAngle(up, rot);
      s.set(sc * (0.8 + r * 0.5), sc, sc);
      v.set(x, land.heightAt(x, z) - 0.04, z);
      m.compose(v, qq, s);
      im.setMatrixAt(k, m);
      if (r < 0.1) c.setRGB(0.18, 0.17, 0.09);
      else c.setRGB(0.05 + r * 0.05, 0.075 + r * 0.04, 0.03 + r * 0.02);
      im.setColorAt(k, c);
    });
    im.receiveShadow = true;
    im.computeBoundingSphere();
    this.scene.add(im);
    const ims = [im];
    if (tufts.length) {
      const it = new THREE.InstancedMesh(this.tuft.geo, this.tuft.mat, tufts.length);
      tufts.forEach(([x, z, sc, rot], k) => {
        qq.setFromAxisAngle(up, rot);
        s.set(sc, sc * 0.8, sc);
        v.set(x, land.heightAt(x, z) - 0.03, z);
        m.compose(v, qq, s);
        it.setMatrixAt(k, m);
        c.setRGB(0.2 + (k % 5) * 0.015, 0.19 + (k % 3) * 0.01, 0.08);
        it.setColorAt(k, c);
      });
      it.computeBoundingSphere();
      this.scene.add(it);
      ims.push(it);
    }
    return { ims, x: x0 + NB / 2, z: z0 + NB / 2 };
  }

  // room for a shrub here (not in the car park, the water or on a boulder)
  okHere(x, z) {
    const land = this.land;
    if (Math.abs(x - CAR_PARK.x) < CAR_PARK.w / 2 + 4 && Math.abs(z - CAR_PARK.z) < CAR_PARK.d / 2 + 4) return false;
    if (land.rampK(x, z, 3) > 0) return false;
    if (!land.mx.clearOf(x, z, 0.5)) return false;
    return !(land.pondAt(x, z) > -1e8 || land.rockAt(x, z) > land.heightAt(x, z) - 0.2);
  }
}

// ------------------------------------------------------------------ track posts
// timber marker posts along the tracks with a reflector band, alternating
// sides (on the climbs, banded in the climb's grade colour)
function trackPosts(land) {
  const parts = [];
  const post = colorGeo(new THREE.CylinderGeometry(0.06, 0.07, 1.1, 6).translate(0, 0.55, 0), 0x6e5232);
  const band = colorGeo(new THREE.CylinderGeometry(0.066, 0.066, 0.14, 6).translate(0, 0.92, 0), 0xffffff);
  const geo = mergeSimple([post, band]);
  const list = [];
  for (const t of land.tracks) {
    const gap = t.climb ? 18 : 42;
    const col = t.climb ? { green: 0x2f9a48, blue: 0x2f62c8, black: 0x161616, extreme: 0xb3261e }[t.climb.grade] : t.crawl ? 0xd8a020 : 0xf2f2ee;
    let side = 1;
    for (let sAt = 10; sAt < t.L - 4; sAt += gap) {
      const p = land.trackPoint(t, sAt);
      const x = p.x + p.rx * (t.w + 0.9) * side, z = p.z + p.rz * (t.w + 0.9) * side;
      side = -side;
      if (land.padK(x, z, 6) > 0 || land.rampK(x, z, 3) > 0 || land.pondAt(x, z) > -1e8 || land.creekDist(x, z) < 12 || !land.mx.clearOf(x, z, 1)) continue;
      const q = land.nearestTrack(x, z, 4);
      if (q && q.d < q.w + 0.5) continue; // (another track runs here)
      list.push([x, land.heightAt(x, z) - 0.15, z, col]);
    }
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  // the band takes the instance colour; the timber stays timber
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nif (color.g > 0.9) vColor = instanceColor; else vColor = color;\n#endif');
  };
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  list.forEach(([x, y, z, col], i) => {
    m.makeTranslation(x, y, z);
    im.setMatrixAt(i, m);
    im.setColorAt(i, c.set(col));
  });
  im.castShadow = true;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  return im;
}

// ------------------------------------------------------------------ ponds
function buildPonds(land, scene) {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0x5a4632, roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.88, clearcoat: 0.6 });
  const B = FEATURES.bog;
  const bog = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), mat);
  bog.scale.set((B.r * 0.85) / 0.7, 1, B.r * 0.85);
  bog.position.set(B.x, land.bogLevel(), B.z);
  scene.add(bog);
  // the creek: a strip that follows the channel
  const C = FEATURES.creek;
  const pts = [];
  const L = land.creekLevel();
  for (let z = C.z - 80; z <= C.z + 80; z += 2) {
    const cx = C.x + 14 * Math.sin((z - C.z) / 25);
    pts.push(cx - 6, L, z, cx + 6, L, z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const idx = [];
  for (let i = 0; i < pts.length / 6 - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  g.setIndex(idx);
  g.computeVertexNormals();
  const creek = new THREE.Mesh(g, mat.clone());
  creek.material.color.set(0x4b4a3a);
  creek.material.side = THREE.DoubleSide;
  scene.add(creek);
}

// ------------------------------------------------------------------ props
const PROP = {
  timber: new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.85 }),
  grey: new THREE.MeshStandardMaterial({ color: 0x8a8a84, roughness: 0.8 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x4f6a6e, roughness: 0.55, metalness: 0.4 }),
  white: new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.7 }),
  post: new THREE.MeshStandardMaterial({ color: 0x5c4532, roughness: 0.9 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x9a9fa3, roughness: 0.4, metalness: 0.7 }),
};

function signBoard(text, sub, w, h, bg = '#1f5a3a', fg = '#f4f2ea') {
  const tex = canvasTex(512, Math.round((512 * h) / w), (g, W, H) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = fg;
    g.lineWidth = 10;
    g.strokeRect(12, 12, W - 24, H - 24);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${Math.round(H * (sub ? 0.26 : 0.38))}px system-ui, sans-serif`;
    g.fillText(text, W / 2, sub ? H * 0.38 : H / 2);
    if (sub) {
      g.font = `600 ${Math.round(H * 0.16)}px system-ui, sans-serif`;
      g.fillText(sub, W / 2, H * 0.7);
    }
  });
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
}

// a sign on two posts, facing `yaw` (0 = +x)
function sign(scene, land, x, z, yaw, text, sub, opts = {}) {
  const w = opts.w || 2.4, h = opts.h || 1.1, up = opts.up || 1.2;
  const y = land.heightAt(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signBoard(text, sub, w, h, opts.bg, opts.fg));
  board.position.set(0, up + h / 2, 0);
  board.rotation.y = Math.PI / 2;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, w), PROP.post);
  back.position.set(-0.03, up + h / 2, 0);
  g.add(board, back);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, up + h, 0.1), PROP.post);
    p.position.set(-0.08, (up + h) / 2, (s * w) / 2.3);
    g.add(p);
  }
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  scene.add(g);
  return g;
}

// a difficulty marker: green circle, blue square, black diamond
function gradeMarker(scene, land, x, z, yaw, grade, label) {
  const y = land.heightAt(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  const tex = canvasTex(256, 320, (c, W, H) => {
    c.fillStyle = '#f2f0ea';
    c.fillRect(0, 0, W, H);
    const col = grade === 'green' ? '#1f8a3a' : grade === 'blue' ? '#1f57b8' : '#111';
    c.fillStyle = col;
    c.beginPath();
    if (grade === 'green') c.arc(W / 2, 110, 80, 0, Math.PI * 2);
    else if (grade === 'blue') c.rect(W / 2 - 75, 35, 150, 150);
    else if (grade === 'extreme') {
      // a double black diamond
      for (const cx of [W / 2 - 58, W / 2 + 58]) {
        c.moveTo(cx, 40);
        c.lineTo(cx + 56, 110);
        c.lineTo(cx, 180);
        c.lineTo(cx - 56, 110);
        c.closePath();
      }
    } else {
      c.moveTo(W / 2, 20);
      c.lineTo(W / 2 + 95, 110);
      c.lineTo(W / 2, 200);
      c.lineTo(W / 2 - 95, 110);
    }
    c.fill();
    c.fillStyle = '#111';
    c.textAlign = 'center';
    c.font = '800 34px system-ui, sans-serif';
    c.fillText(label.toUpperCase(), W / 2, 252);
    c.font = '600 26px system-ui, sans-serif';
    if (grade === 'extreme') c.fillStyle = '#b3261e';
    c.fillText(grade === 'green' ? 'EASY' : grade === 'blue' ? 'MEDIUM' : grade === 'extreme' ? 'EXTREME: LOW + LOCKED' : 'HARD: LOCKERS ON', W / 2, 292);
  });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.25), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  board.position.set(0, 2.1, 0);
  board.rotation.y = Math.PI / 2;
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.8, 0.1), PROP.post);
  post.position.set(-0.06, 1.4, 0);
  g.add(board, post);
  scene.add(g);
}

function carPark(scene, land) {
  const cp = CAR_PARK;
  const y = land.heightAt(cp.x, cp.z);
  const g = new THREE.Group();
  // bay lines and wheel stops
  const lines = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.12, 5.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xd8d6cc }), 24);
  const m = new THREE.Matrix4();
  let k = 0;
  for (const row of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      m.makeTranslation(cp.x - 30 + i * 3.2, y + 0.02, cp.z + row * 12);
      lines.setMatrixAt(k++, m);
    }
  }
  g.add(lines);
  // the trailer bays: long yellow bays, nose in to the north
  const nb = TRAILER_BAYS.length;
  const tl = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.14, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe8c43a }), nb + 2);
  k = 0;
  const b0 = TRAILER_BAYS[0];
  for (let i = 0; i <= nb; i++) {
    m.makeScale(1, 1, b0.l);
    m.setPosition(b0.x - b0.w / 2 + i * b0.w, y + 0.022, b0.z);
    tl.setMatrixAt(k++, m);
  }
  // (the line across the heads of the bays)
  m.makeRotationY(Math.PI / 2).scale(new THREE.Vector3(1, 1, nb * b0.w));
  m.setPosition(b0.x - b0.w / 2 + (nb * b0.w) / 2, y + 0.022, b0.z - b0.l / 2);
  tl.setMatrixAt(k++, m);
  g.add(tl);
  // bay numbers painted at the head of each bay
  for (const b of TRAILER_BAYS) {
    const tex = canvasTex(128, 128, (c, W, H) => {
      c.fillStyle = '#e8c43a';
      c.font = 'bold 96px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(b.n), W / 2, H / 2 + 6);
    });
    const num = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    // (reads the right way up as you drive in, nose first)
    num.position.set(b.x, y + 0.024, b.z - b.l / 2 + 1.4);
    g.add(num);
  }
  // the toilet block
  const tb = new THREE.Group();
  // (on the beach side, clear of the tracks in and out)
  const tbx = cp.x + 24, tbz = cp.z + cp.d / 2 + 8;
  tb.position.set(tbx, land.heightAt(tbx, tbz), tbz);
  const walls = new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.6, 3.2), PROP.white);
  walls.position.y = 1.3;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 4), PROP.roof);
  roof.position.y = 2.75;
  roof.rotation.z = 0.08;
  tb.add(walls, roof);
  for (const s of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2, 0.9), PROP.timber);
    door.position.set(2.27, 1, s * 0.8);
    tb.add(door);
  }
  g.add(tb);
  // a shade shelter with a picnic table
  const sh = new THREE.Group();
  const shx = cp.x - 22, shz = cp.z + cp.d / 2 + 8;
  sh.position.set(shx, land.heightAt(shx, shz), shz);
  for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.6, 0.14), PROP.timber);
    p.position.set(px, 1.3, pz);
    sh.add(p);
  }
  const sroof = new THREE.Mesh(new THREE.BoxGeometry(5, 0.1, 5), PROP.roof);
  sroof.position.y = 2.65;
  sh.add(sroof);
  const table = new THREE.Mesh(new THREE.BoxGeometry(2, 0.08, 0.8), PROP.timber);
  table.position.y = 0.75;
  sh.add(table);
  for (const s of [-1, 1]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2, 0.06, 0.3), PROP.timber);
    bench.position.set(0, 0.45, s * 0.65);
    sh.add(bench);
  }
  g.add(sh);
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  scene.add(g);
  // signs: the park board, tyres down, beach access
  sign(scene, land, cp.x - 14, cp.z - cp.d / 2 - 3, -Math.PI / 2, 'TURQUOISE COAST', '4WD AREA  ·  STAY ON TRACKS', { w: 3.2, h: 1.4, up: 1.0 });
  sign(scene, land, cp.x + 14, cp.z - cp.d / 2 - 3, -Math.PI / 2, 'TYRES DOWN', 'DEFLATE TO 18 PSI FOR SAND', { w: 2.6, h: 1.1, bg: '#c8a21e', fg: '#141414' });
  sign(scene, land, cp.x + 12, cp.z + cp.d / 2 + 4, Math.PI / 2, 'BEACH', 'ACCESS  ·  GIVE WAY TO SWIMMERS', { w: 2.2, h: 1.0, bg: '#1d4f8a' });
  sign(scene, land, RAMP.x + RAMP.hw + 3, cp.z + cp.d / 2 + 5, Math.PI / 2, 'BOAT RAMP', 'U HITCH  ·  BACK DOWN  ·  TAB LAUNCH', { w: 2.8, h: 1.1, bg: '#1d4f8a' });
  {
    const b = TRAILER_BAYS[TRAILER_BAYS.length - 1];
    sign(scene, land, b.x + b.w / 2 + 1.6, b.z - b.l / 2 + 2, Math.PI / 2, 'TRAILER PARKING', 'KEEP THE RAMP CLEAR  ·  2 MIN LIMIT', { w: 2.9, h: 1.1, bg: '#c8a21e', fg: '#141414' });
  }
}

function lookout(scene, land) {
  const x = 60, z = RIDGE_TOP - 42;
  const y = land.heightAt(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(8, 0.2, 5), PROP.timber);
  deck.position.y = 0.6;
  g.add(deck);
  for (const [px, pz] of [[-3.8, -2.3], [3.8, -2.3], [-3.8, 2.3], [3.8, 2.3]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.8, 0.16), PROP.timber);
    p.position.set(px, 0.6, pz);
    g.add(p);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(8, 0.08, 0.08), PROP.timber);
  rail.position.set(0, 1.6, 2.4);
  g.add(rail);
  scene.add(g);
  sign(scene, land, x - 7, z + 6, -Math.PI / 2, 'RIDGE LOOKOUT', 'YOU MADE IT UP', { w: 2.2, h: 1.0, bg: '#6a3a1a' });
}

// ------------------------------------------------------------------ the scene
export class CoastScene {
  constructor({ land, scene }) {
    this.land = land;
    this.chunks = new Chunks(land, scene);
    scene.add(buildRocks(land));
    if (land.slabs.length) scene.add(buildSlabs(land));
    scene.add(trackPosts(land));
    this.plants = new Plants(land, scene);
    buildPonds(land, scene);
    carPark(scene, land);
    lookout(scene, land);
    // the MX track's stakes, gate, gantry, tower, flags and paddock
    this.mxRoot = buildMx(scene, land, { sign });
    // the jump park's flags, boards and arch
    this.parkRoot = buildJumpPark(scene, land);
    if (this.parkRoot) {
      const b = land.mx.park.box;
      this.parkAt = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
    }
    {
      const b = land.mx.box;
      this.mxAt = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
    }
    // feature signs beside the loop, facing the track
    const q = {};
    for (const [key, f] of Object.entries(FEATURES)) {
      if (key === 'dunes') continue;
      const t = land.nearestTrack(f.x, f.z, 200, q);
      if (!t) continue;
      // put it 6 m off the track at the start of the feature
      const s = Math.max(0, f.s - (key === 'rock' ? 90 : key === 'twist' ? 70 : 35));
      const p = land.trackPoint(land.loop, s);
      sign(scene, land, p.x + p.rx * 6, p.z + p.rz * 6, Math.atan2(-p.dz, p.dx) + Math.PI, f.name.toUpperCase(), key === 'bog' ? 'CHECK DEPTH FIRST' : key === 'creek' ? 'WATCH YOUR AIR INTAKE' : key === 'rock' ? 'LOW RANGE  ·  PICK A LINE' : 'LOCKERS HELP', { w: 2.6, h: 1.0, bg: '#3a3a36' });
    }
    sign(scene, land, 1000, land.shoreZ(1000) - 120, Math.PI / 2, 'THE BIG DUNES', 'SOFT SAND  ·  KEEP THE REVS UP', { w: 2.6, h: 1.0, bg: '#3a3a36' });
    // the rock crawl hard line: a warning at the way in
    {
      const T = land.tracks.find((t) => t.crawl);
      const p = land.trackPoint(T, 9);
      sign(scene, land, p.x + p.rx * 3.6, p.z + p.rz * 3.6, Math.atan2(-p.dz, p.dx) + Math.PI, 'ROCK CRAWL  ·  HARD LINE', 'LOW RANGE  ·  ALL LOCKED  ·  PICK YOUR LINE', { w: 2.8, h: 1.0, bg: '#7a1d16' });
    }
    // a marker at the foot of each climb, beside the track, facing the way up
    for (const c of CLIMBS) gradeMarker(scene, land, c.x + 4.5, RIDGE_TOP - 18 + (RIDGE_H + 2) / Math.tan((c.deg * Math.PI) / 180) + 18, -Math.PI / 2, c.grade, c.name);
  }

  update(camX, camZ) {
    this.chunks.update(camX, camZ, 3);
    this.plants.update(camX, camZ);
    this.mxRoot.visible = Math.hypot(camX - this.mxAt.x, camZ - this.mxAt.z) < 900;
    if (this.parkRoot) this.parkRoot.visible = Math.hypot(camX - this.parkAt.x, camZ - this.parkAt.z) < 900;
  }

  warm(x, z) {
    this.chunks.warm(x, z);
  }

  warmNear(x, z) {
    this.chunks.warmNear(x, z);
  }
}
