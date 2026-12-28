// What you see in the IRONBARK RANGE: the ground in fine detail near you
// (chunks that sharpen as you get close, so the washouts, ruts and shelves
// are really there under the tyres), granite boulders and ledges, the bog
// holes, the forest, and the park itself: the camp, the track signs and the
// gates. The land's maths is rangeland.js; this only draws it.

import * as THREE from 'three';
import { makeNoise2D, makeRng, smoothstep } from './util.js';
import { RPARK, CAMP, GRADES } from './rangeland.js';
import { buildForest, buildCamp, buildGates } from './rangeprops.js';

const N = makeNoise2D(5150);
const sm = smoothstep;
const CH = 64; // chunk size (m)
const SUP = 4; // chunks along each side of a far tile
const LODS = [0.5, 1, 2, 4]; // a chunk's cell size at each level of detail
const NL = LODS.length;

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

// ------------------------------------------------------------------ the ground
// The land shader draws each track from per-vertex data (rangeland.js
// trackAttr), so it stays sharp however coarse the mesh is: white sand,
// orange clay (dark and shiny where it is wet) or worn granite, with the
// wheel ruts, the loose edges and the tyre marks. Off the track it is leaf
// litter in the forest, rippled sand, or speckled granite split by cracks.
const LAND_GLSL = `
float lh21(vec2 p) { p = mod(p, 289.0); p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float lvn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lh21(i), lh21(i + vec2(1.0, 0.0)), f.x), mix(lh21(i + vec2(0.0, 1.0)), lh21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float lfbm(vec2 p) { return lvn(p) * 0.55 + lvn(p * 2.13 + 7.1) * 0.3 + lvn(p * 4.7 + 3.3) * 0.15; }
// Sandstone: laid down in beds about half a metre thick that dip and roll a
// little across the country. Each bed has a tone of its own (cream, tan, a few
// rusty red ones), a dark seam where two meet and fine layers inside. Far
// away, where a bed is thinner than a pixel, it settles to the average.
vec3 strata(vec3 p, float k) {
  float h = p.y * 2.1 + (lvn(p.xz * 0.045) - 0.5) * 5.0 + (lvn(p.xz * 0.4) - 0.5) * 0.7;
  float w = fwidth(h);
  float id = floor(h), f = h - id;
  float tone = lh21(vec2(id * 1.37, 7.0));
  vec3 c = mix(vec3(0.8, 0.75, 0.7), vec3(1.2, 0.96, 0.75), tone);
  c = mix(c, vec3(1.34, 0.78, 0.52), step(0.66, tone) * 0.9);
  c = mix(c, vec3(1.26, 1.13, 0.96), step(tone, 0.14));
  float near = 1.0 - smoothstep(0.12, 0.5, w);
  float seam = (1.0 - smoothstep(0.0, 0.05, min(f, 1.0 - f))) * near;
  float lam = (0.5 + 0.5 * sin(h * 37.7)) * (1.0 - smoothstep(0.03, 0.12, w));
  c *= (0.96 + 0.07 * lam) * (1.0 - 0.3 * seam);
  c = mix(vec3(1.02, 0.9, 0.76), c, 1.0 - smoothstep(0.45, 1.4, w));
  return mix(vec3(1.0), c, k);
}
`;
function landMaterial(lite) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, map: grainTexture() });
  mat.defines = lite ? {} : { RANGE_HI: 1 };
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 trk;\nattribute vec4 tsf;\nattribute vec4 aux;\nvarying vec4 vTrk;\nvarying vec4 vTsf;\nvarying vec4 vAux;\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrk = trk; vTsf = tsf; vAux = aux; vWp = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vTrk;\nvarying vec4 vTsf;\nvarying vec4 vAux;\nvarying vec3 vWp;\nfloat gWet;\nfloat gBump;' + LAND_GLSL)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        gWet = 0.0;
        gBump = 0.0;
        {
          vec2 wp = vWp.xz;
          float sandK = clamp(vAux.y, 0.0, 1.0), rockK = clamp(vAux.z, 0.0, 1.0), steep = clamp(vAux.w, 0.0, 1.0);
          float n1 = lvn(wp * 0.7), n2 = lvn(wp * 3.1 + 11.0), n3 = lvn(wp * 12.0 + 5.0);
          vec3 base = diffuseColor.rgb;
          // the forest floor: leaf litter, bark and twigs, a few dry leaves
          vec3 litter = base * (0.66 + 0.6 * n2) * (0.85 + 0.3 * n3);
          litter = mix(litter, base * vec3(1.9, 1.5, 0.95), smoothstep(0.66, 0.8, n3) * 0.5);
          litter = mix(litter, base * vec3(0.55, 0.62, 0.5), smoothstep(0.55, 0.75, n1) * 0.5);
          // sand: bright, wind ripples close up
          float rip = sin((wp.x * 0.83 + wp.y * 0.56) * 9.0 + n1 * 9.0);
          vec3 snd = base * (0.93 + 0.08 * n2 + 0.035 * rip);
          // granite: speckled, split by cracks, darker in the streaks
          float cr = abs(lfbm(wp * 0.42 + 3.0) - 0.5);
          float crack = 1.0 - smoothstep(0.0, 0.022, cr);
          vec3 rck = base * (0.8 + 0.3 * n3) * (0.9 + 0.2 * n1) * (1.0 - 0.5 * crack * (1.0 - 0.6 * rockK));
          if (rockK > 0.01) {
            // the rock country is sandstone: its beds show as bands round every
            // hill and stripes down every face, with dark water stains on the
            // steep parts, straight joints across the flat ones and pale sand
            // blown into the hollows
            vec3 wn = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
            float face = 1.0 - smoothstep(0.62, 0.93, wn.y);
            vec3 sst = rck * strata(vWp, mix(0.72, 1.0, face));
            #ifdef RANGE_HI
            float nearK = 1.0 - smoothstep(45.0, 120.0, length(vViewPosition));
            vec2 dn2 = normalize(wn.xz + vec2(1e-4, 0.0));
            float stain = lvn(vec2(dot(wp, vec2(-dn2.y, dn2.x)) * 2.4, vWp.y * 0.22));
            sst *= 1.0 - 0.36 * face * smoothstep(0.42, 0.72, stain);
            float j1 = abs(fract((wp.x * 0.94 + wp.y * 0.34) / 5.5 + (n1 - 0.5) * 0.22) - 0.5);
            float j2 = abs(fract((wp.y * 0.91 - wp.x * 0.42) / 8.0 + (lvn(wp * 0.21) - 0.5) * 0.3) - 0.5);
            float joint = max(1.0 - smoothstep(0.0, 0.011, j1), 1.0 - smoothstep(0.0, 0.008, j2));
            sst *= 1.0 - 0.5 * joint * nearK * (1.0 - face * 0.5);
            #endif
            float drift = smoothstep(0.52, 0.7, lvn(wp * 0.09 + 1.7) * 0.7 + n1 * 0.3) * (1.0 - smoothstep(0.0, 0.5, face));
            sst = mix(sst, vec3(0.5, 0.4, 0.27) * (0.94 + 0.1 * n2), drift * 0.5);
            rck = mix(rck, sst, rockK);
          }
          vec3 g = mix(mix(litter, snd, sandK), rck, max(rockK, steep * (1.0 - sandK)));
          gBump = mix(mix(0.9, 0.35, sandK), 0.6, rockK);
          float tw = vTrk.z;
          float a = abs(vTrk.x);
          float hw = vAux.x;
          if (tw > 0.01 && a < hw + 3.2) {
            float s = vTrk.y;
            float surf = vTsf.z, wet = clamp(vTsf.w, 0.0, 1.0);
            float isClay = 1.0 - smoothstep(0.0, 1.0, abs(surf - 1.0)), isRock = smoothstep(1.0, 2.0, surf);
            float en = lvn(wp * 0.8) - 0.5 + (lvn(wp * 3.1) - 0.5) * 0.4;
            vec3 tb = mix(vec3(0.68, 0.58, 0.41), vec3(0.42, 0.17, 0.06), isClay);
            vec3 rutC = mix(vec3(0.48, 0.39, 0.26), vec3(0.24, 0.09, 0.035), isClay);
            vec3 loose = mix(vec3(0.78, 0.68, 0.5), vec3(0.5, 0.22, 0.08), isClay);
            // (worn rock: paler than the rock round it, black where tyres have scrubbed)
            vec3 worn = rck * 1.22;
            tb = mix(tb, worn, isRock);
            rutC = mix(rutC, worn * 0.42, isRock);
            loose = mix(loose, worn, isRock);
            vec3 col = tb * (0.9 + 0.2 * lvn(wp * 1.7)) * (0.94 + 0.12 * n3);
            // wet clay: darker, pooled in the low spots
            float pool = smoothstep(0.45, 0.7, n1 * 0.6 + n2 * 0.4);
            col = mix(col, col * vec3(0.55, 0.5, 0.48), wet * (0.55 + 0.45 * pool));
            float ra = abs(a - 0.8);
            float rut = 1.0 - smoothstep(0.12, 0.36, ra + en * 0.08);
            float tyre = 1.0 - smoothstep(0.1, 0.16, ra);
            float tf = 1.0 - smoothstep(0.04, 0.12, fwidth(s * 3.0));
            float tread = step(0.5, fract(s * 3.0 + ra * 2.6)) * tyre * tf;
            col = mix(col, rutC, rut * mix(0.8, 0.55, isRock));
            col *= 1.0 - tread * 0.14 * (1.0 - isRock);
            // a crown of grass and leaves between the ruts (not on rock or wet clay)
            float crown = 1.0 - smoothstep(0.2, 0.42, a);
            float grass = smoothstep(0.5, 0.72, lvn(wp * 3.3) * 0.7 + lvn(wp * 9.0) * 0.3) * crown * (1.0 - isRock) * (1.0 - wet);
            col = mix(col, mix(vec3(0.13, 0.12, 0.05), vec3(0.3, 0.27, 0.17), sandK), grass * 0.8);
            // loose stuff thrown up at the edges
            // down in a washout: the sides scoured pale, the bed dark, damp and
            // strewn with stones
            float cut = clamp(vTsf.x, 0.0, 1.0);
            if (cut > 0.02) {
              float stones = smoothstep(0.6, 0.78, lvn(wp * 5.5 + 3.0));
              vec3 scour = tb * 1.22 * (0.9 + 0.2 * lvn(vec2(vTrk.x * 6.0, s * 0.7)));
              col = mix(col, scour, smoothstep(0.04, 0.3, cut) * 0.7 * (1.0 - isRock));
              vec3 bed = mix(tb * vec3(0.4, 0.37, 0.36), vec3(0.3, 0.28, 0.26), stones * 0.85);
              float bedK = smoothstep(0.45, 0.85, cut);
              col = mix(col, bed, bedK * (1.0 - 0.6 * isRock));
              wet = max(wet, bedK * 0.75);
            }
            float berm = exp(-pow((a - hw + 0.35 + en * 0.25) / 0.3, 2.0));
            col = mix(col, loose, berm * 0.55);
            float edge = 1.0 - smoothstep(hw - 0.3, hw + 0.4, a + en * 0.8);
            float verge = (1.0 - smoothstep(hw + 0.2, hw + 1.6, a + en * 1.1)) * (1.0 - edge);
            vec3 outC = mix(g, loose * 0.75, verge * 0.5);
            g = mix(g, mix(outC, col, edge), tw);
            gWet = wet * edge * tw * (0.5 + 0.5 * pool);
            gBump = mix(gBump, mix(0.5, 0.25, isRock), edge * tw);
          }
          // under the trees: the canopy's broken shade on everything
          float canopy = clamp(1.0 - sandK - rockK, 0.0, 1.0) * 0.9 + sandK * 0.25;
          if (canopy > 0.01) {
            vec2 sp = wp * 0.13 + vec2(3.7, 1.1);
            float d = lvn(sp) * 0.62 + lvn(sp * 2.9 + 5.0) * 0.38;
            g *= mix(1.0, mix(0.5, 1.1, smoothstep(0.36, 0.6, d)), canopy);
          }
          diffuseColor.rgb = g;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.28, gWet);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        #ifdef RANGE_HI
        {
          // the fine lie of the ground: grit, litter and ripples catch the light
          vec2 wp = vWp.xz;
          float e = 0.06;
          float fade = 1.0 - smoothstep(30.0, 90.0, length(vViewPosition));
          if (fade > 0.01) {
            float h0 = lfbm(wp * 2.6), hx = lfbm((wp + vec2(e, 0.0)) * 2.6), hz = lfbm((wp + vec2(0.0, e)) * 2.6);
            vec3 dn = vec3(h0 - hx, 0.0, h0 - hz) / e * 0.11 * gBump * fade;
            normal = normalize(normal + (viewMatrix * vec4(dn, 0.0)).xyz);
          }
        }
        #endif`,
      );
  };
  return mat;
}

// The ground is drawn in two layers. Far tiles (256 m, coarse) cover the
// whole park and cost one draw each. A tile near the camera hands over to
// its sixteen 64 m chunks, each at the level of detail its distance wants
// (0.5 m cells under the tyres, so a washout's gutter is really there).
class Chunks {
  constructor(land, scene, lite) {
    this.land = land;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.mat = landMaterial(lite);
    // where a chunk steps down a level (light graphics: 1 m cells are the finest)
    this.near = lite ? [0, 40, 120] : [56, 150, 320];
    this.act = lite ? 150 : 240; // a far tile hands over to its chunks inside this
    this.farCell = lite ? 16 : 8;
    this.c = new THREE.Color();
    const TS = CH * SUP;
    const tx = Math.ceil((RPARK.x1 - RPARK.x0) / TS), tz = Math.ceil((RPARK.z1 - RPARK.z0) / TS);
    this.tiles = [];
    for (let j = 0; j < tz; j++) {
      for (let i = 0; i < tx; i++) {
        const x0 = RPARK.x0 + i * TS, z0 = RPARK.z0 + j * TS;
        const t = { x0, z0, cx: x0 + TS / 2, cz: z0 + TS / 2, half: TS / 2, kids: [], on: false, mesh: null };
        for (let b = 0; b < SUP; b++) {
          for (let a = 0; a < SUP; a++) {
            const kx = x0 + a * CH, kz = z0 + b * CH;
            if (kx >= RPARK.x1 || kz >= RPARK.z1) continue;
            t.kids.push({ x0: kx, z0: kz, cx: kx + CH / 2, cz: kz + CH / 2, meshes: new Array(NL).fill(null), want: NL - 1, shown: -1, job: null });
          }
        }
        // (the far tile only covers its own chunks: the park's edge is not a
        // whole number of tiles)
        const w = Math.min(TS, RPARK.x1 - x0), d = Math.min(TS, RPARK.z1 - z0);
        t.mesh = this.finish(this.run(this.make(x0, z0, w, d, this.farCell, false)));
        t.mesh.visible = true;
        this.tiles.push(t);
      }
    }
    this._want = [];
  }

  run(gen) {
    let r;
    do r = gen.next();
    while (!r.done);
    return r.value;
  }

  // a patch of ground w by d metres from (x0, z0) in cells of this size,
  // built a few rows at a time (fine: with what the shader needs to draw
  // the tracks; without, they are painted into the colours)
  *make(x0, z0, w, d, cell, fine) {
    const L = this.land;
    const nx = Math.round(w / cell) + 1, nz = Math.round(d / cell) + 1; // verts per side
    const mx = nx + 2; // with a border for the normals
    const hs = new Float32Array(mx * (nz + 2));
    for (let j = 0; j < nz + 2; j++) {
      for (let i = 0; i < mx; i++) hs[j * mx + i] = L.heightAt(x0 + (i - 1) * cell, z0 + (j - 1) * cell);
      if (j % 6 === 5) yield;
    }
    const skirt = 2 * (nx - 1) + 2 * (nz - 1);
    const count = nx * nz + skirt;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    const trk = new Float32Array(count * 4), tsf = new Float32Array(count * 4), aux = new Float32Array(count * 4);
    const ta = this.ta || (this.ta = {});
    const bo = this.bo || (this.bo = {});
    const c = this.c;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * cell, z = z0 + j * cell;
        const k = (j + 1) * mx + (i + 1);
        const h = hs[k];
        const dx = (hs[k + 1] - hs[k - 1]) / (2 * cell), dz = (hs[k + mx] - hs[k - mx]) / (2 * cell);
        const o = j * nx + i;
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
        // (the slope over a few metres: a rut's wall is not a hillside)
        const slope = Math.hypot(dx, dz);
        L.colorCell = cell; // (how coarse this mesh is: see the heath clumps)
        L.colorAt(x, z, h, cell < 2 ? Math.min(slope, 0.62) : slope, nn, c, fine);
        L.colorCell = undefined;
        if (fine) {
          L.trackAttr(x, z, ta, h);
          trk[o * 4] = ta.lat;
          trk[o * 4 + 1] = ta.s;
          trk[o * 4 + 2] = ta.w;
          tsf[o * 4] = ta.cut;
          tsf[o * 4 + 2] = ta.surf;
          tsf[o * 4 + 3] = ta.wet;
          aux[o * 4] = ta.hw;
        } else {
          trk[o * 4] = 14;
          aux[o * 4] = 2.4;
        }
        trk[o * 4 + 3] = L.coverK;
        L.biome(x, z, bo);
        aux[o * 4 + 1] = bo.sand;
        aux[o * 4 + 2] = bo.rock;
        aux[o * 4 + 3] = sm(0.75, 1.3, slope);
        const shade = 0.9 + 0.1 * N.noise(x / 5, z / 5);
        col[o * 3] = c.r * shade;
        col[o * 3 + 1] = c.g * shade;
        col[o * 3 + 2] = c.b * shade;
      }
      if (j % 8 === 7) yield;
    }
    // a skirt round the edge hides the cracks where two levels meet
    const edge = [];
    for (let i = 0; i < nx - 1; i++) edge.push(i);
    for (let j = 0; j < nz - 1; j++) edge.push(j * nx + nx - 1);
    for (let i = nx - 1; i > 0; i--) edge.push((nz - 1) * nx + i);
    for (let j = nz - 1; j > 0; j--) edge.push(j * nx);
    const drop = 0.6 + cell * 0.6;
    edge.forEach((src, e) => {
      const o = nx * nz + e;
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
        aux[o * 4 + a] = aux[src * 4 + a];
      }
    });
    const idx = new (count > 65535 ? Uint32Array : Uint16Array)((nx - 1) * (nz - 1) * 6 + skirt * 6);
    let p = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, cc = a + nx, dd = cc + 1;
        idx[p++] = a;
        idx[p++] = cc;
        idx[p++] = b;
        idx[p++] = b;
        idx[p++] = cc;
        idx[p++] = dd;
      }
    }
    for (let e = 0; e < skirt; e++) {
      const a = edge[e], b = edge[(e + 1) % skirt], sa = nx * nz + e, sb = nx * nz + ((e + 1) % skirt);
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
    g.setAttribute('aux', new THREE.BufferAttribute(aux, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }

  finish(g) {
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    this.group.add(mesh);
    return mesh;
  }

  // show one of a chunk's levels (-1: none)
  show(ch, lod) {
    if (ch.shown === lod) return;
    for (let k = 0; k < NL; k++) if (ch.meshes[k]) ch.meshes[k].visible = k === lod;
    ch.shown = lod;
  }

  drop(ch, k) {
    if (!ch.meshes[k]) return;
    ch.meshes[k].geometry.dispose();
    this.group.remove(ch.meshes[k]);
    ch.meshes[k] = null;
  }

  // pick what to show by distance; build what's missing within a time budget
  update(cx, cz, budgetMs = 3) {
    const want = this._want;
    want.length = 0;
    const near = this.near;
    for (const t of this.tiles) {
      const d = Math.hypot(Math.max(0, Math.abs(cx - t.cx) - t.half), Math.max(0, Math.abs(cz - t.cz) - t.half));
      if (d > this.act + (t.on ? 40 : 0)) {
        // far: the tile itself (its chunks keep only their coarsest level)
        if (t.on) {
          t.on = false;
          for (const ch of t.kids) {
            this.show(ch, -1);
            for (let k = 0; k < NL - 1; k++) this.drop(ch, k);
            ch.job = null;
          }
        }
        t.mesh.visible = true;
        continue;
      }
      let ready = true;
      for (const ch of t.kids) {
        const dd = Math.max(0, Math.hypot(ch.cx - cx, ch.cz - cz) - CH * 0.5);
        const lod = dd < near[0] ? 0 : dd < near[1] ? 1 : dd < near[2] ? 2 : 3;
        ch.want = lod;
        // the best it has: what it wants, else the nearest coarser, else any
        let best = -1;
        for (let k = lod; k < NL && best < 0; k++) if (ch.meshes[k]) best = k;
        for (let k = lod - 1; k >= 0 && best < 0; k--) if (ch.meshes[k]) best = k;
        ch.best = best;
        if (best < 0) {
          ready = false;
          want.push([-1e6 + dd, ch, NL - 1]); // (anything at all, first)
        } else if (best !== lod) want.push([dd + lod * 30, ch, lod]);
        // free fine levels left well behind
        for (let k = 0; k < NL - 1; k++) if (ch.meshes[k] && k < lod - 1 && best !== k) this.drop(ch, k);
      }
      if (ready) {
        t.on = true;
        t.mesh.visible = false;
        for (const ch of t.kids) this.show(ch, ch.best);
      } else {
        t.mesh.visible = true;
        for (const ch of t.kids) this.show(ch, -1);
      }
    }
    if (!want.length) return;
    want.sort((a, b) => a[0] - b[0]);
    const t0 = performance.now();
    for (const [, ch, lod] of want) {
      if (performance.now() - t0 > budgetMs) break;
      if (!ch.job || ch.job.lod !== lod) ch.job = { lod, gen: this.make(ch.x0, ch.z0, CH, CH, LODS[lod], true) };
      let r;
      do r = ch.job.gen.next();
      while (!r.done && performance.now() - t0 < budgetMs);
      if (r.done) {
        ch.meshes[lod] = this.finish(r.value);
        ch.job = null;
      } else break;
    }
  }

  warmNear(cx, cz, ms = 350) {
    this.update(cx, cz, ms);
    this.update(cx, cz, 0);
  }

  warm(cx, cz) {
    for (let k = 0; k < 3; k++) this.update(cx, cz, 1e9);
  }
}

// ------------------------------------------------------------------ rock
// One look for every boulder and ledge: granite, speckled and banded, split
// by cracks, worked out from where each bit of it is in the world.
function rockMaterial(opts = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, vertexColors: !!opts.vertexColors, flatShading: !!opts.flat, side: opts.side || THREE.FrontSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRwp;').replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec4 rw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        rw = instanceMatrix * rw;
        #endif
        vRwp = (modelMatrix * rw).xyz;
      }`,
    );
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRwp;' + LAND_GLSL).replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        vec3 p = vRwp;
        float sp = lvn(p.xz * 9.0 + p.y * 6.3);
        float big = lvn(p.xz * 0.8 + p.y * 0.9 + 4.0);
        float band = 0.5 + 0.5 * sin(p.y * 7.0 + big * 5.0);
        float cr = abs(lfbm(p.xz * 0.9 + p.y * 1.3) - 0.5);
        float crack = 1.0 - smoothstep(0.0, 0.03, cr);
        // (a warm tint is sandstone: bedded like the ground it stands on,
        // stained dark down its faces, dusty and pale on top. Grey is granite.)
        float warm = smoothstep(0.3, 0.45, (diffuseColor.r - diffuseColor.b) / max(diffuseColor.r, 1e-3));
        vec3 fn = normalize(cross(dFdx(p), dFdy(p)));
        float face = 1.0 - smoothstep(0.5, 0.9, abs(fn.y));
        diffuseColor.rgb *= (0.8 + 0.3 * sp) * (0.86 + 0.2 * big) * (0.93 + 0.1 * band * (1.0 - warm)) * (1.0 - 0.45 * crack * (1.0 - 0.6 * warm));
        if (warm > 0.01) {
          diffuseColor.rgb *= strata(p, warm * mix(0.55, 1.0, face));
          float stain = lvn(vec2(p.x * 2.3 + p.z * 1.7, p.y * 0.3));
          diffuseColor.rgb *= 1.0 - 0.34 * warm * face * smoothstep(0.42, 0.72, stain);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.16 + vec3(0.02, 0.016, 0.01), warm * (1.0 - face) * 0.6);
        }
      }`,
    );
  };
  return mat;
}

const ROCK_TINT = {
  granite: [0.215, 0.205, 0.19], // the forest's grey boulders
  grey: [0.19, 0.19, 0.185],
  stained: [0.27, 0.17, 0.09], // rusted with the clay round it
  dark: [0.13, 0.125, 0.115],
  sandstone: [0.33, 0.25, 0.165], // the rock country: warm, weathered
  sandDark: [0.22, 0.155, 0.1],
};

function buildRocks(land, lite) {
  // (two shapes: a rounded boulder, and a blocky one with flat faces)
  const mk = (detail, lumpy, flat) => {
    const geo = new THREE.IcosahedronGeometry(1, detail);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + lumpy * N.noise(x * 1.9 + 3, z * 1.9 + y * 1.3) + 0.5 * lumpy * N.noise(x * 4.6, y * 4.6 + z);
      p.setXYZ(i, x * k, y * k * (y > 0.55 ? 0.94 : 1), z * k);
    }
    geo.computeVertexNormals();
    return { geo, mat: rockMaterial({ flat }) };
  };
  const shapes = [mk(lite ? 1 : 2, 0.1, false), mk(1, 0.16, true)];
  const group = new THREE.Group();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  // in batches by where they are (256 m squares), so what is behind you or
  // far away is not drawn
  const TS = CH * SUP;
  const cells = new Map();
  for (const r of land.rocks) {
    const key = Math.floor(r.x / TS) * 4096 + Math.floor(r.z / TS) + (r.seed < 0.42 ? 0.5 : 0);
    let l = cells.get(key);
    if (!l) cells.set(key, (l = []));
    l.push(r);
  }
  const far = lite ? 420 : 900;
  const batches = [];
  for (const [key, list] of cells) {
    const sh = shapes[key % 1 ? 1 : 0];
    const im = new THREE.InstancedMesh(sh.geo, sh.mat, list.length);
    let sx = 0, sz = 0;
    list.forEach((r, i) => {
      q.setFromAxisAngle(up, -r.rot);
      // the physics dome: an ellipsoid cap 1.44 r tall at its centre
      s.set(r.r * r.sx, 1.44 * r.r, r.r);
      v.set(r.x, r.top - 1.44 * r.r, r.z);
      m.compose(v, q, s);
      im.setMatrixAt(i, m);
      const t = 0.82 + 0.2 * N.noise(r.x / 30, r.z / 30) + 0.14 * (r.seed * 2 - 1);
      const k = r.kind === 'sandstone' ? (r.seed > 0.8 ? 'sandDark' : 'sandstone') : r.kind && r.kind !== 'granite' && ROCK_TINT[r.kind] ? r.kind : r.seed > 0.86 ? 'dark' : r.seed > 0.7 ? 'grey' : r.seed < 0.12 ? 'stained' : 'granite';
      const tint = ROCK_TINT[k];
      c.setRGB(tint[0] * t, tint[1] * t, tint[2] * t);
      im.setColorAt(i, c);
      sx += r.x;
      sz += r.z;
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
    batches.push({ im, x: sx / list.length, z: sz / list.length });
  }
  group.userData.update = (cx, cz) => {
    for (const b of batches) b.im.visible = Math.hypot(b.x - cx, b.z - cz) < far;
  };
  return group;
}

// The ledges (rangeland.js addLedge): a slab with a flat top (the plane the
// tyres climb), a broken front face, and sides down into the ground.
function buildSlabs(land) {
  const pos = [], col = [];
  const R = makeRng(515);
  const tri = (a, b, c, ca, cb, cc) => {
    pos.push(...a, ...b, ...c);
    col.push(...ca, ...cb, ...cc);
  };
  for (const L of land.slabs) {
    const tint = ROCK_TINT[L.kind] || ROCK_TINT.granite;
    const tk = 0.9 + R() * 0.25;
    const base = [tint[0] * tk, tint[1] * tk, tint[2] * tk];
    const shade = (k) => [base[0] * k, base[1] * k, base[2] * k];
    const nv = Math.max(4, Math.round((2 * L.hw) / 0.9));
    // stations along the slab (0 to 1): the foot of a sloped face and its
    // top, then even steps
    const fr = L.fr || 0;
    let st = fr ? [0, fr] : [0];
    const nu0 = Math.max(2, Math.round(((L.u1 - L.u0) * (1 - fr)) / 0.9));
    for (let i = 1; i <= nu0; i++) st.push(fr + ((1 - fr) * i) / nu0);
    if (fr && L.faceEnd) st = st.map((x) => 1 - x).reverse();
    const nu = st.length - 1;
    const P = (u, v, y) => [L.ox + L.fx * u + L.rx * v, y, L.oz + L.fz * u + L.rz * v];
    const uAt = (i, v) => {
      const a = L.u0 + v * L.t0, b = L.u1 + v * L.t1;
      return a + (b - a) * st[i];
    };
    const topAt = (i) => {
      const f = st[i];
      let y = L.top0 + (L.top1 - L.top0) * f;
      if (fr) {
        const d = L.faceEnd ? 1 - f : f;
        if (d < fr) y -= L.faceH * (1 - d / fr);
      }
      return y;
    };
    const top = [];
    for (let j = 0; j <= nv; j++) {
      const v = -L.hw + (2 * L.hw * j) / nv;
      const row = [];
      for (let i = 0; i <= nu; i++) {
        const inner = i > (fr && !L.faceEnd ? 1 : 0) && i < nu - (fr && L.faceEnd ? 1 : 0) && j > 0 && j < nv;
        row.push(P(uAt(i, v), v, topAt(i) - (inner ? R() * 0.03 : 0)));
      }
      top.push(row);
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = top[j][i], b = top[j][i + 1], c = top[j + 1][i], d = top[j + 1][i + 1];
        const k = 0.95 + R() * 0.12;
        tri(a, c, b, shade(k), shade(k), shade(k));
        tri(b, c, d, shade(k), shade(k), shade(k));
      }
    }
    // the faces, down to below the ground, each a little out of line with
    // the next (a broken edge, not a sawn one)
    let low = 1e9;
    for (const [i, v] of [[0, -L.hw], [0, L.hw], [nu, -L.hw], [nu, L.hw], [nu >> 1, 0]]) {
      const p = P(uAt(i, v), v, 0);
      low = Math.min(low, land.heightAt(p[0], p[2]));
    }
    const bot = low - 0.6;
    const edge = [];
    for (let i = 0; i <= nu; i++) edge.push(top[0][i]);
    for (let j = 1; j <= nv; j++) edge.push(top[j][nu]);
    for (let i = nu - 1; i >= 0; i--) edge.push(top[nv][i]);
    for (let j = nv - 1; j >= 1; j--) edge.push(top[j][0]);
    const cx = L.ox, cz = L.oz;
    for (let k = 0; k < edge.length; k++) {
      const a = edge[k], b = edge[(k + 1) % edge.length];
      // (the foot of the face stands out a touch: it is undercut nowhere)
      const out = (p) => {
        const dx = p[0] - cx, dz = p[2] - cz, l = Math.hypot(dx, dz) || 1;
        const o = 0.03 + R() * 0.05;
        return [p[0] + (dx / l) * o, bot, p[2] + (dz / l) * o];
      };
      const a2 = out(a), b2 = out(b);
      const kk = 0.62 + R() * 0.2;
      tri(a, b, a2, shade(kk * 1.1), shade(kk * 1.1), shade(kk * 0.8));
      tri(b, b2, a2, shade(kk * 1.1), shade(kk * 0.8), shade(kk * 0.8));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, rockMaterial({ vertexColors: true, flat: true, side: THREE.DoubleSide }));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ------------------------------------------------------------------ water
// The bog holes: brown water lying between the chute's walls.
function buildPonds(land, scene) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a3018, roughness: 0.16, metalness: 0, transparent: true, opacity: 0.93 });
  for (const P of land.ponds) {
    const Z = P.zone, T = P.t;
    const pos = [], idx = [];
    const hw = (Z.p.slot || T.w) + 1.4;
    let n = 0;
    for (let s = Z.s0; s <= Z.s1 + 0.01; s += 1.5, n++) {
      const p = land.trackPoint(T, Math.min(s, Z.s1));
      pos.push(p.x - p.rx * hw, P.level, p.z - p.rz * hw, p.x + p.rx * hw, P.level, p.z + p.rz * hw);
    }
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.renderOrder = 1;
    scene.add(m);
  }
}

export class RangeScene {
  constructor({ land, scene, lite = false }) {
    this.land = land;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.chunks = new Chunks(land, this.group, lite);
    this.rocks = buildRocks(land, lite);
    this.group.add(this.rocks);
    if (land.slabs.length) this.group.add(buildSlabs(land));
    buildPonds(land, this.group);
    this.forest = buildForest(land, this.group, lite);
    buildCamp(land, this.group);
    this.gates = buildGates(land, this.group);
  }

  update(camX, camZ) {
    this.chunks.update(camX, camZ);
    this.forest.update(camX, camZ);
    this.rocks.userData.update(camX, camZ);
  }

  warm(x, z) {
    this.chunks.warm(x, z);
  }

  warmNear(x, z) {
    this.chunks.warmNear(x, z);
    this.forest.update(x, z, true);
  }
}

export { CAMP, GRADES };
