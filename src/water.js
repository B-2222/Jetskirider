// The ocean: Gerstner-displaced radial mesh, physically motivated shading and
// a persistent foam simulation. Anything that disturbs the surface (hull,
// jet wash, spray droplets landing) stamps white water into a scrolling
// render target which then ages, spreads and dissolves into lace.

import * as THREE from 'three';
import { WAVES_GLSL } from './waves.js';
import { SURF_GLSL } from './surf.js';
import { PROBE } from './probe.js';
import { Wakes, WAKE_GLSL } from './wakes.js';
import { SKY_GLSL, Sky } from './sky.js';
import { TERRAIN } from './terrain.js';

const FOAM_SIZE = 300; // metres covered by the foam map
const FOAM_RES = 1024;
const MAX_STAMPS = 6000;

export class FoamField {
  constructor(renderer) {
    this.renderer = renderer;
    this.size = FOAM_SIZE;
    this.res = FOAM_RES;
    const opts = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.rtA = new THREE.WebGLRenderTarget(this.res, this.res, opts);
    this.rtB = new THREE.WebGLRenderTarget(this.res, this.res, opts);
    this.center = new THREE.Vector2(0, 0);
    this.prevCenter = new THREE.Vector2(0, 0);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.decayMat = new THREE.ShaderMaterial({
      uniforms: {
        uPrev: { value: null },
        uShift: { value: new THREE.Vector2() },
        uTexel: { value: 1 / this.res },
        uDecayR: { value: 1 },
        uDecayG: { value: 1 },
        uSub: { value: 0 },
        uBlur: { value: 0.01 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPrev;
        uniform vec2 uShift;
        uniform float uTexel, uDecayR, uDecayG, uSub, uBlur;
        varying vec2 vUv;
        void main() {
          vec2 uv = vUv + uShift;
          vec2 e = vec2(uTexel * 0.85, 0.0);
          vec4 c = texture2D(uPrev, uv) * (1.0 - 4.0 * uBlur)
                 + (texture2D(uPrev, uv + e.xy) + texture2D(uPrev, uv - e.xy)
                 +  texture2D(uPrev, uv + e.yx) + texture2D(uPrev, uv - e.yx)) * uBlur;
          vec2 inb = step(vec2(0.002), uv) * step(uv, vec2(0.998));
          c *= inb.x * inb.y;
          c.r = max(min(c.r, 2.2) * uDecayR - uSub, 0.0);
          c.g = max(min(c.g, 1.6) * uDecayG - uSub * 0.3, 0.0);
          gl_FragColor = c;
        }`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.decayMat);
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);

    // stamps
    this.stampPos = new Float32Array(MAX_STAMPS * 3); // x, z, radius
    this.stampDat = new Float32Array(MAX_STAMPS * 2); // foam, aeration
    this.stampCount = 0;
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.stampPos, 3);
    this.aDat = new THREE.BufferAttribute(this.stampDat, 2);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aDat.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('aDat', this.aDat);
    this.stampGeo = g;
    this.stampMat = new THREE.ShaderMaterial({
      uniforms: {
        uCenter: { value: this.center },
        uSize: { value: this.size },
        uRes: { value: this.res },
      },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `
        attribute vec2 aDat;
        uniform vec2 uCenter;
        uniform float uSize, uRes;
        varying vec2 vDat;
        varying float vRad;
        void main() {
          vDat = aDat;
          vRad = position.z;
          vec2 ndc = (position.xy - uCenter) / uSize * 2.0;
          gl_Position = vec4(ndc, 0.0, 1.0);
          gl_PointSize = max(position.z / uSize * uRes * 2.0, 1.5);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec2 uCenter;
        uniform float uSize, uRes;
        varying vec2 vDat;
        varying float vRad;
        float h21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vn(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          // foam is lace, not a disc: break every stamp up with noise fixed to
          // the water, so splashes leave ragged, holey patches
          vec2 wp = uCenter + (gl_FragCoord.xy / uRes - 0.5) * uSize;
          float n = vn(wp * 1.4) * 0.6 + vn(wp * 4.1 + 17.0) * 0.4;
          // (big splashes: the outline wanders too, or it's a perfect circle)
          d += (vn(wp * 0.9 + 5.0) * 0.6 + n * 0.4 - 0.36) * 0.75 * smoothstep(0.5, 1.6, vRad) * d;
          float a = smoothstep(1.0, 0.15, d) * smoothstep(0.22, 0.62, n + (1.0 - d) * 0.42) * 1.3;
          gl_FragColor = vec4(vDat.x * a, vDat.y * a, 0.0, 0.0);
        }`,
    });
    this.points = new THREE.Points(g, this.stampMat);
    this.points.frustumCulled = false;
    this.stampScene = new THREE.Scene();
    this.stampScene.add(this.points);
    this.clear();
  }

  get texture() {
    return this.rtA.texture;
  }

  // (the mobile graphics use a smaller map)
  setRes(n) {
    if (n === this.res) return;
    this.res = n;
    this.rtA.setSize(n, n);
    this.rtB.setSize(n, n);
    this.decayMat.uniforms.uTexel.value = 1 / n;
    this.stampMat.uniforms.uRes.value = n;
    this.clear();
  }

  clear() {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    const cc = new THREE.Color();
    r.getClearColor(cc);
    const ca = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.rtA);
    r.clear();
    r.setRenderTarget(this.rtB);
    r.clear();
    r.setRenderTarget(prev);
    r.setClearColor(cc, ca);
    this.stampCount = 0;
  }

  // radius in metres; foam = white-water amount, aer = aerated turquoise amount
  stamp(x, z, radius, foam, aer = foam * 0.5) {
    if (this.stampCount >= MAX_STAMPS) return;
    const i = this.stampCount++;
    this.stampPos[i * 3] = x;
    this.stampPos[i * 3 + 1] = z;
    this.stampPos[i * 3 + 2] = radius;
    this.stampDat[i * 2] = foam;
    this.stampDat[i * 2 + 1] = aer;
  }

  update(focusX, focusZ, dt) {
    const r = this.renderer;
    const texel = this.size / this.res;
    this.prevCenter.copy(this.center);
    const nx = Math.round(focusX / texel) * texel;
    const nz = Math.round(focusZ / texel) * texel;
    // decay + scroll: A -> B
    const u = this.decayMat.uniforms;
    u.uPrev.value = this.rtA.texture;
    u.uShift.value.set((nx - this.prevCenter.x) / this.size, (nz - this.prevCenter.y) / this.size);
    u.uDecayR.value = Math.exp(-dt / 4.2);
    u.uDecayG.value = Math.exp(-dt / 11);
    u.uSub.value = dt * 0.02;
    u.uBlur.value = Math.min(0.08, dt * 0.9);
    this.center.set(nx, nz);
    const prev = r.getRenderTarget();
    const prevAuto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.rtB);
    r.render(this.quadScene, this.cam);
    if (this.stampCount > 0) {
      this.stampGeo.setDrawRange(0, this.stampCount);
      this.aPos.clearUpdateRanges();
      this.aDat.clearUpdateRanges();
      this.aPos.addUpdateRange(0, this.stampCount * 3);
      this.aDat.addUpdateRange(0, this.stampCount * 2);
      this.aPos.needsUpdate = true;
      this.aDat.needsUpdate = true;
      r.render(this.stampScene, this.cam);
    }
    this.stampCount = 0;
    r.setRenderTarget(prev);
    r.autoClear = prevAuto;
    const t = this.rtA;
    this.rtA = this.rtB;
    this.rtB = t;
  }
}

// (a test start may cut the sea away under a breaking wave another way:
// probe.js. None of these is on in the game itself)
const CUT_DEFS = { ...(PROBE.cutvary ? { CUTVARY: 1 } : {}), ...(PROBE.cuta2c ? { CUTA2C: 1 } : {}), ...(PROBE.cuttop ? { CUTTOP: 1 } : {}), ...(PROBE.cutoldfn ? { CUTOLDFN: 1 } : {}) };

function makeOceanGeometry(SEG = 192, grow = 1.042) {
  // Radial grid: dense under the ski, stretching out to the horizon.
  const radii = [0];
  let r = 0;
  let step = 0.3;
  while (r < 9500) {
    r += step;
    radii.push(r);
    step *= grow;
  }
  const rings = radii.length;
  const pos = new Float32Array(((rings - 1) * SEG + 1) * 3);
  let p = 3; // first vertex is the centre
  for (let i = 1; i < rings; i++) {
    const off = (i % 2) * 0.5;
    for (let s = 0; s < SEG; s++) {
      const a = ((s + off) / SEG) * Math.PI * 2;
      pos[p++] = Math.cos(a) * radii[i];
      pos[p++] = 0;
      pos[p++] = Math.sin(a) * radii[i];
    }
  }
  const idx = [];
  for (let s = 0; s < SEG; s++) idx.push(0, 1 + ((s + 1) % SEG), 1 + s);
  for (let i = 1; i < rings - 1; i++) {
    const a0 = 1 + (i - 1) * SEG;
    const b0 = 1 + i * SEG;
    const odd = i % 2 === 1; // inner ring i is offset by half a step when odd
    for (let s = 0; s < SEG; s++) {
      const s1 = (s + 1) % SEG;
      if (odd) {
        idx.push(a0 + s, b0 + s1, b0 + s);
        idx.push(a0 + s, a0 + s1, b0 + s1);
      } else {
        idx.push(a0 + s, a0 + s1, b0 + s);
        idx.push(a0 + s1, b0 + s1, b0 + s);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export class Ocean {
  constructor({ waves, sky, noiseTex, normalTex, heightTex, foam }) {
    this.waves = waves;
    this.foam = foam;
    const u = {
      uWaveA: { value: waves.uA },
      uWaveB: { value: waves.uB },
      uZoneA: { value: waves.uZA },
      uZoneB: { value: waves.uZB },
      uZone: { value: waves.uZone },
      uSurfA: { value: waves.surf.uA },
      uSurfB: { value: waves.surf.uB },
      uSurfD: { value: waves.surf.uD },
      uSurfE: { value: waves.surf.uE },
      uSurfC: { value: waves.surf.uC },
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector2() },
      uHeightMap: { value: heightTex },
      uWorldSize: { value: TERRAIN.size },
      uNormalMap: { value: normalTex },
      uFoamMap: { value: null },
      uFoamCenter: { value: foam.center },
      uFoamSize: { value: foam.size },
      uDeep: { value: new THREE.Color() },
      uShallow: { value: new THREE.Color() },
      uSand: { value: new THREE.Color(0.8, 0.72, 0.54) },
      uAmbient: { value: 1 },
      uRipple: { value: 0.3 },
      uCaps: { value: 0 },
      uSkiPos: { value: new THREE.Vector3() },
      uSkiFwd: { value: new THREE.Vector2(1, 0) },
      uSkiDim: { value: new THREE.Vector2(1.7, 0.75) },
      uFogDist: { value: 6500 },
      uShoreW: { value: 1.4 }, // how far out the shore wash reaches (in depth)
      // ULTRA (ultra.js): the picture of what is under the water and how far off
      // each bit of it is, that picture's size, the camera's near and far, its
      // lens, and how clear the water is (1: as FULL draws it)
      uUnderMap: { value: null },
      uUnderDepth: { value: null },
      uScreen: { value: new THREE.Vector2(1, 1) },
      uNearFar: { value: new THREE.Vector2(0.15, 20000) },
      uProj: { value: new THREE.Vector2(1, 1) },
      uClear: { value: 0.75 },
      // ... and the picture of what stands over the water, upside down, for the
      // sea to mirror: whether there is one this frame, and which way its
      // camera faced
      uMirrorMap: { value: null },
      uMirror: { value: 0 },
      uMirrorRot: { value: new THREE.Matrix3() },
      // 1 while the breaking waves have their own meshes on (breakers.js)
      uSurfCut: { value: 0 },
    };
    Object.assign(u, (waves.wakes || (waves.wakes = new Wakes())).uniforms(THREE));
    Sky.link(u, sky.uniforms);
    this.uniforms = u;
    this.material = new THREE.ShaderMaterial({
      uniforms: u,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        ${WAVES_GLSL}
        ${SURF_GLSL}
        ${WAKE_GLSL}
        uniform vec2 uCenter;
        uniform sampler2D uHeightMap;
        uniform float uWorldSize;
        varying vec3 vWorld;
        varying vec2 vBase;
        varying float vAtt;
        #ifdef PLAIN
        varying float vWake;
        #endif
        #ifdef CUTVARY
        varying float vCut;
        #endif
        void main() {
          vec2 base = position.xz + uCenter;
          float depth = -texture2D(uHeightMap, base / uWorldSize + 0.5).r;
          float att = 0.06 + 0.94 * smoothstep(0.2, 7.0, depth);
          vec3 d = gerstner(base, att);
          vec3 wp = vec3(base.x, 0.0, base.y) + d;
          float sfoam;
          wp.y += surfField(wp.xz, sfoam);
          float wk = wakeField(wp.xz);
          wp.y += wk;
          #ifdef PLAIN
          vWake = wk;
          #endif
          vWorld = wp;
          vBase = base;
          vAtt = att;
          #ifdef CUTVARY
          vCut = surfCut(wp.xz);
          #endif
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${WAVES_GLSL}
        ${SKY_GLSL}
        ${SURF_GLSL}
        ${WAKE_GLSL}
        uniform sampler2D uHeightMap;
        uniform sampler2D uNormalMap;
        uniform sampler2D uFoamMap;
        uniform float uWorldSize;
        uniform vec2 uFoamCenter;
        uniform float uFoamSize;
        uniform vec3 uDeep, uShallow, uSand;
        uniform float uAmbient, uRipple, uCaps, uFogDist, uShoreW;
        uniform vec3 uSkiPos;
        uniform vec2 uSkiFwd, uSkiDim;
        varying vec3 vWorld;
        varying vec2 vBase;
        varying float vAtt;
        #ifdef PLAIN
        varying float vWake;
        #endif
        // a breaking wave has a mesh of its own (breakers.js), drawn with this
        // same shader (WAVEMESH); the sea leaves that patch out
        uniform float uSurfCut;
        #if defined(CUTVARY) && !defined(WAVEMESH)
        varying float vCut;
        #endif
        #ifdef WAVEMESH
        varying vec3 vNrm;
        varying vec4 vWv; // at the mesh's edge, on the lip, on its underside, how thin
        varying vec4 vWf; // metres along the crest, metres the way the water runs, white water, under the lip
        varying vec3 vWg; // how far up the wave, how far back in the tube, how near the lip's falling edge
        #endif
        #ifdef ULTRA
        uniform sampler2D uUnderMap, uUnderDepth;
        uniform vec2 uScreen, uNearFar, uProj;
        uniform float uClear;
        uniform sampler2D uMirrorMap;
        uniform float uMirror;
        uniform mat3 uMirrorRot;
        // how far in front of the camera a depth from the picture is (m)
        float viewZ(float d) { return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)); }
        #endif

        void main() {
          // What is not drawn (the sea where a breaking wave has its own mesh,
          // the gaps in that mesh's falling lip) is only decided here. It is
          // thrown away as the very last thing in main, after everything else
          // has run. Thrown away up here, with all the loops below still to
          // run for it, the newest Apple graphics (an M5 MacBook, Chrome and
          // Safari alike) lost the whole 3D picture a few seconds in, every
          // time; the sea had never thrown a pixel away before. (CUT...: other
          // ways of doing it, for a test start: probe.js)
          bool gone = false;
          #ifndef WAVEMESH
          #if defined(CUTVARY)
          gone = uSurfCut > 0.5 && vCut > 0.5;
          #elif defined(CUTOLDFN)
          gone = uSurfCut > 0.5 && surfCutOld(vWorld.xz);
          #else
          gone = uSurfCut > 0.5 && surfCut(vWorld.xz) > 0.5;
          #endif
          #else
          // the lip's falling edge: fingers of water with gaps between them
          if (vWg.z > 0.02) {
            float rg = texture2D(uNoise, vec2(vWf.x * 0.15, 0.31)).b * 0.5 + texture2D(uNoise, vec2(vWf.x * 0.53, 0.77)).a * 0.5;
            gone = vWg.z > 0.2 + 0.8 * rg;
          }
          #endif
          #ifdef CUTTOP
          if (gone) discard;
          #endif
          vec3 toCam = cameraPosition - vWorld;
          float dist = length(toCam);
          vec3 V = toCam / dist;

          // --- normal: analytic swell + scrolling ripple detail ---------------
          vec4 gn = gerstnerNormal(vBase, vAtt);
          #ifdef WAVEMESH
          vec2 gs = gn.xz;
          #endif
          // breaking surf: slope by finite differences, plus its whitewater
          float sFoam = 0.0, sTmp;
          float sH = surfField(vWorld.xz, sFoam);
          // slope only where a wave actually is (the field's far tails are ~0;
          // not where the face crosses zero into its trough, or that shows as
          // a thin line along the wave)
          if (abs(sH) > 0.0001 || sFoam > 0.01) {
            float se = 0.25;
            float sx = surfField(vWorld.xz + vec2(se, 0.0), sTmp);
            float sz = surfField(vWorld.xz + vec2(0.0, se), sTmp);
            gn.xz -= vec2(sx - sH, sz - sH) / se;
          }
          // boat wakes: their slope, and the white water they churn up
          // (the slope only up close: far off it is too small to see)
          #ifdef PLAIN
          const float wakeNear = 90.0, wakeWhite = 450.0;
          // (the height comes down from the corners of each triangle, and
          // the slope is how it changes across the screen: nothing worked
          // out again at each pixel)
          if (uWakeN > 0 && abs(vWake) > 0.003 && dist < wakeNear) {
            vec2 px = dFdx(vWorld.xz), py = dFdy(vWorld.xz);
            float det = px.x * py.y - px.y * py.x;
            float hx = dFdx(vWake), hy = dFdy(vWake);
            if (abs(det) > 1e-9) gn.xz -= clamp(vec2(hx * py.y - hy * px.y, hy * px.x - hx * py.x) / det, -1.2, 1.2);
          }
          #else
          #ifdef LITE
          const float wakeNear = 90.0, wakeWhite = 700.0;
          #else
          const float wakeNear = 350.0, wakeWhite = 1200.0;
          #endif
          float wH = uWakeN > 0 && dist < wakeNear ? wakeField(vWorld.xz) : 0.0;
          if (abs(wH) > 0.003 && dist < wakeNear) {
            float we = 0.3;
            gn.xz -= vec2(wakeField(vWorld.xz + vec2(we, 0.0)) - wH, wakeField(vWorld.xz + vec2(0.0, we)) - wH) / we;
          }
          #endif
          #ifdef LITE
          // (fading out toward where it stops, so it never ends in a hard line)
          if (uWakeN > 0 && dist < wakeWhite) sFoam = max(sFoam, wakeFoam(vWorld.xz) * smoothstep(wakeWhite, wakeWhite * 0.7, dist));
          #else
          if (uWakeN > 0 && dist < wakeWhite) sFoam = max(sFoam, wakeFoam(vWorld.xz));
          #endif
          float sSteep = clamp(length(gn.xz) * 1.4, 0.0, 1.0);
          vec3 N = normalize(gn.xyz);
          #ifdef WAVEMESH
          // the wave's own shape (it overhangs: no height at each point can say
          // it), tilted by the swell it stands on. At the edge of its mesh it is
          // the sea's own again, so the two join without a line
          vec3 nm = normalize(vNrm);
          N = normalize(mix(normalize(nm + vec3(gs.x, 0.0, gs.y) * max(nm.y, 0.0)), N, vWv.x));
          sSteep = mix(clamp((1.0 - nm.y) * 1.6, 0.0, 1.0), sSteep, vWv.x);
          float wLip = vWv.y * (1.0 - vWv.x);
          float wTube = vWf.w * (1.0 - vWv.x);
          // (how near to standing on end the water is here)
          float wWall = smoothstep(0.06, 0.6, 1.0 - N.y) * (1.0 - vWv.x);
          #endif
          // (a slope that faces away from you but still shows, at the sharp
          // back edge of a wake: no mirror there, or it's a shard of sky)
          float away = (1.0 - smoothstep(-0.16, 0.0, dot(N, V))) * (1.0 - smoothstep(60.0, 200.0, dist));
          vec2 xz = vWorld.xz;
          float t = uTime;
          // (where the ripples and the lace of the foam are looked up: on a
          // thrown lip they run with the water, along it and over)
          #ifdef WAVEMESH
          vec2 rxz = mix(xz, vec2(vWf.x * 5.0, vWf.y * 0.45 - t * 1.2), wLip);
          #else
          #define rxz xz
          #endif
          vec2 d1 = texture2D(uNormalMap, rxz * 0.021 + t * vec2(0.006, 0.009)).xy * 2.0 - 1.0;
          #ifdef LITE
          vec2 d2 = vec2(0.0);
          #else
          vec2 d2 = texture2D(uNormalMap, rxz * 0.083 + t * vec2(-0.021, 0.014)).xy * 2.0 - 1.0;
          #endif
          vec2 d3 = texture2D(uNormalMap, rxz * 0.31 + t * vec2(0.035, -0.05)).xy * 2.0 - 1.0;
          #ifdef PLAIN
          vec2 d4 = vec2(0.0);
          #else
          vec2 d4 = texture2D(uNormalMap, rxz * 1.13 + t * vec2(-0.08, -0.06)).xy * 2.0 - 1.0;
          #endif
          float nearK = 1.0 / (1.0 + dist * 0.02);
          vec2 dn = d1 * 0.5 + d2 * 0.55 + d3 * 0.42 + d4 * 0.3 * nearK;
          float rip = uRipple * (0.35 + 0.65 * vAtt);

          // --- foam / wake field ----------------------------------------------
          vec2 fuv = (xz - uFoamCenter) / uFoamSize + 0.5;
          vec2 fin = step(vec2(0.0), fuv) * step(fuv, vec2(1.0));
          vec4 wake = texture2D(uFoamMap, fuv) * fin.x * fin.y;
          #ifdef WAVEMESH
          // (the foam map is of the sea under the lip, not of the lip, nor of
          // the wall of the tube: it is a picture from above, and up a wall it
          // would be one smear that stops in a line where the lip begins. And
          // on the lip the ripples are ribs, running the way the water is thrown)
          wake *= (1.0 - wLip) * (1.0 - wTube * smoothstep(0.1, 0.4, vWg.x));
          N = normalize(N + mix(vec3(dn.x, 0.0, dn.y), vec3(-uSurfC.y, 0.0, uSurfC.x) * dn.x * 1.7, wLip) * (rip + min(wake.g, 1.0) * 0.35));
          #else
          // churned water is rougher
          N = normalize(N + vec3(dn.x, 0.0, dn.y) * (rip + min(wake.g, 1.0) * 0.35));
          #endif

          // --- sea floor & depth ----------------------------------------------
          float floorH = texture2D(uHeightMap, xz / uWorldSize + 0.5).r;
          float depth = max(vWorld.y - floorH, 0.0);

          // --- shadow of the ski on the water ---------------------------------
          vec2 sc = uSkiPos.xz - uSunDir.xz / max(uSunDir.y, 0.12) * max(uSkiPos.y + 0.25 - vWorld.y, 0.0);
          vec2 q = xz - sc;
          vec2 ql = vec2(dot(q, uSkiFwd), dot(q, vec2(-uSkiFwd.y, uSkiFwd.x)));
          // stretch the blob along the sun direction for low sun
          float sh = 1.0 - smoothstep(0.55, 1.15, length(ql / uSkiDim));
          sh *= 0.62 * (1.0 - smoothstep(0.5, 6.0, uSkiPos.y - vWorld.y));
          #ifdef WAVEMESH
          sh *= 1.0 - wLip;
          #endif

          // --- reflection -------------------------------------------------------
          float NdV = max(dot(N, V), 0.0);
          float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
          F *= mix(1.0, 0.62, smoothstep(60.0, 1800.0, dist)) * (1.0 - 0.8 * away);
          vec3 R = reflect(-V, N);
          R.y = abs(R.y) + 0.015;
          R = normalize(R);
          vec3 refl = skyGradient(R);
          #ifndef LITE
          vec4 cl = skyClouds(R);
          refl = mix(refl, cl.rgb, cl.a * 0.9);
          #endif
          #ifdef ULTRA
          // the land, the boats and whatever else stands over the water, mirrored
          // in it (ultra.js draws them upside down first). A flat sea would show
          // that picture as it is; the slope of the waves shifts each bit of it
          // by as much as the slope turns the mirrored ray, and a steep face
          // shows only sky
          if (uMirror > 0.5) {
            // How much water one pixel takes in along the line of sight (m).
            // Ripples bigger than that shift the picture, each where it is; the
            // ones too small to tell apart (the finest would pepper it) smear
            // it up and down the screen instead, as they do on a real sea.
            float foot = dist / max(V.y, 0.02) * 2.0 / (uProj.y * uScreen.y);
            float w1 = 1.0 - smoothstep(4.0, 14.0, foot);
            float w2 = 1.0 - smoothstep(1.0, 3.5, foot);
            float w3 = 1.0 - smoothstep(0.25, 0.9, foot);
            vec2 dm = d1 * (0.5 * w1) + d2 * (0.55 * w2) + d3 * (0.2 * w3);
            float lost = 1.0 - (0.5 * w1 + 0.55 * w2 + 0.2 * w3) / 1.25;
            vec3 Nm = normalize(normalize(gn.xyz) + vec3(dm.x, 0.0, dm.y) * rip);
            vec3 Rm = reflect(-V, Nm);
            Rm.y = abs(Rm.y) + 0.015;
            vec3 rv = uMirrorRot * normalize(Rm);
            vec3 r0 = uMirrorRot * reflect(-V, vec3(0.0, 1.0, 0.0));
            if (rv.z < -0.03 && r0.z < -0.03) {
              vec2 bend = (rv.xy / -rv.z - r0.xy / -r0.z) * uProj * 0.5;
              float turn = length(bend);
              bend *= min(1.0, 0.09 / max(turn, 0.0001));
              // (that picture is the screen's, left and right swapped)
              vec2 muv = vec2(1.0, 0.0) + vec2(-1.0, 1.0) * (gl_FragCoord.xy / uScreen) + bend;
              // (and a softer copy of the picture, the further off the water is)
              float lod = 0.4 + 0.8 * smoothstep(8.0, 160.0, dist) + 0.8 * lost;
              vec2 smear = vec2(0.0, 0.05 * lost * clamp(rip * 3.0, 0.2, 1.0));
              vec4 mir = 0.25 * (textureLod(uMirrorMap, muv + smear * 0.75, lod) + textureLod(uMirrorMap, muv + smear * 0.25, lod)
                + textureLod(uMirrorMap, muv - smear * 0.25, lod) + textureLod(uMirrorMap, muv - smear * 0.75, lod));
              vec2 edge = smoothstep(vec2(0.0), vec2(0.03), muv) * smoothstep(vec2(0.0), vec2(0.03), 1.0 - muv);
              float mk = mir.a * edge.x * edge.y * (1.0 - smoothstep(0.10, 0.30, turn));
              refl = mix(refl, mir.rgb / max(mir.a, 0.001), mk);
            }
          }
          #endif
          vec3 H = normalize(V + uSunDir);
          float NdH = max(dot(N, H), 0.0);
          float spec = pow(NdH, 900.0) * 34.0 + pow(NdH, 120.0) * 1.1 + pow(NdH, 18.0) * 0.05;
          #ifdef WAVEMESH
          // in the tube and under the lip there is no sky to mirror: only the
          // water all round, green with the daylight that comes through the lip
          vec3 tubeCol = (uShallow * 1.2 + vec3(0.02, 0.08, 0.06)) * uAmbient * (0.5 + 0.5 * clamp(uSunDir.y * 2.2, 0.0, 1.0));
          // (darker the further back in the tube)
          tubeCol *= mix(1.0, 0.42, smoothstep(0.25, 1.2, vWg.y));
          refl = mix(refl, tubeCol, wTube * 0.94);
          spec *= 1.0 - wTube;
          #endif
          refl += uSunColor * spec * (1.0 - sh);

          // --- water body -------------------------------------------------------
          vec2 cuv = xz * 0.11;
          #ifdef PLAIN
          float caust = 0.25;
          #elif defined(LITE)
          float caust = 0.25;
          if (depth < 6.0) caust = textureLod(uNormalMap, cuv + t * 0.02, 0.0).b * 0.55;
          #else
          float caust = texture2D(uNormalMap, cuv + t * 0.02).b * texture2D(uNormalMap, cuv * 1.7 - t * 0.027).b;
          #endif
          vec3 sand = uSand * (0.62 + caust * 1.5 * smoothstep(8.0, 0.5, depth));
          vec3 trans = exp(-depth * vec3(0.55, 0.14, 0.1));
          vec3 scat = mix(uShallow, uDeep, 1.0 - exp(-depth * 0.16));
          float sunK = 0.35 + 0.65 * clamp(uSunDir.y * 2.2, 0.0, 1.0);
          vec3 body = sand * trans * (0.5 + 0.5 * sunK) * uAmbient + scat * (1.0 - exp(-depth * 0.5)) * uAmbient;
          #ifdef ULTRA
          {
          // see-through water. The light bends going in: follow it down to the
          // sea floor (a few steps along the height map), so the floor sits
          // where it should under the waves
          vec3 Rf = refract(-V, N, 0.75);
          Rf.y = min(Rf.y, -0.5);
          Rf = normalize(Rf);
          float slant = 1.0 / -Rf.y;
          float fd = depth;
          vec2 fxz = xz;
          // (each step only part of the way: it settles on a steep floor too)
          for (int i = 0; i < 4; i++) {
            fxz = xz + Rf.xz * slant * min(fd, 30.0);
            fd = mix(fd, max(vWorld.y - texture2D(uHeightMap, fxz / uWorldSize + 0.5).r, 0.0), 0.6);
          }
          // (how much water the light crossed: down to it, and back up the
          // slanted way to your eye)
          float od = fd * (0.5 + 0.5 * slant) * uClear;
          // the sun's ripples of light on the floor: bright thin lines
          // (a web: where two drifting ripple fields are level with each other)
          float cA = texture2D(uNormalMap, fxz * 0.14 + t * vec2(0.021, 0.013)).b;
          float cB = texture2D(uNormalMap, mat2(0.8, 0.6, -0.6, 0.8) * fxz * 0.19 - t * vec2(0.017, 0.024)).b;
          float cweb = pow(clamp(1.0 - abs(cA - cB) * 3.4, 0.0, 1.0), 5.0);
          float caustU = 0.07 + cweb * (0.55 + 0.7 * cA);
          vec3 extU = vec3(0.55, 0.14, 0.1);
          // (sharp in the shallows, gone by eight metres down, and too fine to
          // make out far off)
          caustU = mix(0.22, caustU, smoothstep(8.0, 0.3, fd) * (1.0 - smoothstep(30.0, 110.0, dist)));
          vec3 sandU = uSand * (0.62 + caustU * 1.5);
          vec3 seen = sandU * exp(-od * extU) * (0.5 + 0.5 * sunK) * uAmbient;
          float cover = 1.0 - exp(-od * 0.5);
          vec3 scatU = mix(uShallow, uDeep, 1.0 - exp(-od * 0.16));
          // what is in the water (ultra.js draws it first): looked up where the
          // waves bend the light, and tinted by the water in front of it
          vec2 suv = gl_FragCoord.xy / uScreen;
          float zs = viewZ(gl_FragCoord.z);
          float z0 = viewZ(texture2D(uUnderDepth, suv).r);
          // (bent by the swell and the broad ripples only: the fine ones tear the
          // edges of what is under into shreds)
          vec3 Nr = normalize(normalize(gn.xyz) + vec3(d1.x * 0.5 + d2.x * 0.55 + d3.x * 0.14, 0.0, d1.y * 0.5 + d2.y * 0.55 + d3.y * 0.14) * rip);
          vec3 dN = mat3(viewMatrix) * (Nr - vec3(0.0, 1.0, 0.0));
          // (bent more the deeper the thing is, so it joins up with itself at
          // the waterline; a little where nothing is straight behind)
          float t0 = z0 - zs;
          vec2 ruv = suv - dN.xy * uProj * (0.16 * (t0 < 60.0 ? clamp(t0, 0.0, 1.6) : 0.25) / zs);
          float z1 = viewZ(texture2D(uUnderDepth, ruv).r);
          // (bent onto something that is in front of the water: straight through)
          if (z1 < zs) { ruv = suv; z1 = z0; }
          float thru = max(z1 - zs, 0.0) * dist / zs;
          // (it is there, and this side of the sea floor)
          float isObj = step(z1, uNearFar.y * 0.4) * step(thru, fd * slant * 1.15 + 0.35);
          if (isObj > 0.5) {
            float odo = thru * (0.5 + 0.5 * max(V.y, 0.08)) * uClear;
            vec3 oc = texture2D(uUnderMap, ruv).rgb;
            // (the web of light only on what is properly under: not on the wet
            // floor of an open boat)
            seen = oc * exp(-odo * extU) * (0.84 + caustU * 0.9 * smoothstep(0.08, 0.6, thru) * smoothstep(6.0, 0.6, thru));
            cover = 1.0 - exp(-odo * 0.5);
            scatU = mix(uShallow, uDeep, 1.0 - exp(-odo * 0.16));
          }
          body = seen + scatU * cover * uAmbient;
          }
          #endif
          // light scattering through wave crests when looking toward the sun
          float crest = clamp(gn.w * 2.2 + 0.25, 0.0, 1.0);
          float toSun = pow(max(dot(normalize(V.xz + 1e-4), -normalize(uSunDir.xz + 1e-4)), 0.0), 2.0);
          body += uShallow * uSunColor * 0.085 * crest * (0.35 + toSun) * smoothstep(1.5, 8.0, depth);
          // light glowing through the thin top of a standing wave face
          float glow = clamp(sH / 2.4, 0.0, 1.0) * sSteep;
          body += (uShallow * 1.2 + vec3(0.05, 0.12, 0.1)) * glow * (0.35 + 0.65 * toSun) * uAmbient;
          #ifdef WAVEMESH
          // a standing wall of water: you look a long way into it, so it is as
          // dark as deep water, with the daylight coming through near the top
          // where it thins
          vec3 wallCol = (uDeep * 1.5 + uShallow * 0.17) * uAmbient * sunK;
          // (streaks drawn up the face, leaning the way the wave peels)
          float strk = texture2D(uNoise, vec2(vWf.x * 0.4 + vWg.x * 1.6, vWg.x * 0.3 - t * 0.05)).b;
          wallCol *= 0.8 + 0.45 * strk;
          float topK = smoothstep(0.6, 1.0, vWg.x);
          wallCol += (uShallow * 1.1 + vec3(0.03, 0.1, 0.08)) * uAmbient * sunK * (0.2 + 0.6 * toSun) * topK * topK;
          body = mix(body, wallCol, wWall * 0.92);
          // the thrown lip is a sheet of water with the daylight coming through
          // it: turquoise, brightest where it is thinnest and toward the sun
          float wThin = vWv.w * (1.0 - vWv.x);
          body = mix(body, (uShallow * 1.75 + vec3(0.05, 0.17, 0.14)) * uAmbient * sunK * (0.75 + 0.55 * toSun), wThin * 0.88);
          // (its white water is its own, not the sea's under it)
          sFoam = max(sFoam * (1.0 - wLip), vWf.z * (1.0 - vWv.x));
          #endif
          // aerated water left behind by the jet wash: milky turquoise
          float aer = clamp(wake.g + sFoam * 0.8, 0.0, 1.0);
          body = mix(body, (uShallow * 1.5 + vec3(0.2, 0.3, 0.3)) * uAmbient * sunK, aer * 0.55);
          body *= 1.0 - sh * 0.55;

          vec3 col = mix(body, refl, F * (1.0 - aer * 0.35));

          // --- foam -------------------------------------------------------------
          #ifdef PLAIN
          // (one look at the noise for the lace and the bubbles, not three)
          vec4 ln = texture2D(uNoise, rxz * 0.11 + t * vec2(0.004, -0.003));
          float lace = ln.b;
          #else
          float lace = texture2D(uNoise, rxz * 0.11 + t * vec2(0.004, -0.003)).b * 0.65
                     + texture2D(uNoise, rxz * 0.37 - t * vec2(0.006, 0.002)).b * 0.35;
          #endif
          float fine = texture2D(uNoise, rxz * 1.9).a;
          // the white water a craft leaves: thick and churned where it's fresh,
          // then it opens up into a web of foam with the sea showing through
          // the holes, thinning to strands and gone. How much of the surface is
          // white levels off as it piles up, so it never sets into a solid sheet
          // with a cut-out edge.
          float f = wake.r;
          float cov = 1.0 - exp(-f * 0.55);
          // (the bubbles: turned and at their own scale, so no pattern repeats)
          vec2 xr = mat2(0.8, 0.6, -0.6, 0.8) * rxz;
          #ifdef PLAIN
          float bub = ln.a;
          #else
          float bub = texture2D(uNoise, xr * 0.53).a;
          #endif
          float web = lace * 0.66 + (1.0 - bub) * 0.3 + (1.0 - fine) * 0.12;
          float foam = smoothstep(web - 0.1, web + 0.2, cov * 1.2 + 0.05) * smoothstep(0.04, 0.3, f);
          // (thin foam is see-through)
          foam *= 0.6 + 0.4 * smoothstep(0.12, 0.6, cov);
          // (lumps and hollows in it, lit from the sun's side)
          #ifdef LITE
          float lump = 0.0;
          #else
          float lump = bub - texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * (xz + normalize(uSunDir.xz + 1e-4) * 0.16) * 0.53).a;
          #endif
          float relief = clamp(lump * 1.5, -0.3, 0.16) * smoothstep(0.15, 0.8, f);
          // whitewater rolling behind the break
          foam = max(foam, clamp((sFoam * 1.6 - lace * 0.85) * 2.4, 0.0, 1.0));
          // shoreline wash
          float shore = 1.0 - smoothstep(0.0, uShoreW, depth);
          float lap = 0.5 + 0.5 * sin(depth * 5.0 - t * 1.3 + lace * 5.0);
          foam = max(foam, clamp((shore * (1.1 + lap * 0.7) - lace * 0.95) * 2.4, 0.0, 1.0) * step(0.001, depth));
          // whitecaps on steep crests
          float zc = zoneMask(vBase);
          float cap = smoothstep(0.2 - zc * 0.04, 0.42 - zc * 0.08, gn.w + (lace - 0.5) * 0.14) * max(uCaps, zc * 0.85);
          foam = max(foam, clamp((cap * 1.6 - lace) * 2.0, 0.0, 1.0));
          foam *= 0.74 + 0.26 * fine;
          float foamTex = 0.8 + 0.2 * lace + 0.12 * (fine - 0.5) + relief;
          vec3 foamCol = (vec3(0.82, 0.88, 0.92) * (uHorizon * 0.55 + uZenith * 0.45 + 0.25)
                       + uSunColor * 0.2 * max(dot(N, uSunDir), 0.0) + uSunColor * 0.06) * (1.0 - sh * 0.5) * foamTex;
          col = mix(col, foamCol, foam);

          // --- aerial perspective -----------------------------------------------
          float fog = 1.0 - exp(-pow(dist / uFogDist, 1.6));
          vec3 fogCol = skyGradient(normalize(vec3(-V.x, 0.035, -V.z)));
          col = mix(col, fogCol, fog);

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // (see the top of main)
          #if defined(CUTA2C)
          if (gone) gl_FragColor.a = 0.0;
          #elif !defined(CUTTOP)
          if (gone) discard;
          #endif
        }`,
    });
    // (a test start may cut the sea away another way: probe.js)
    this.material.defines = { ...CUT_DEFS };
    this.material.alphaToCoverage = !!PROBE.cuta2c;
    this.mesh = new THREE.Mesh(makeOceanGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  // the mobile graphics: a coarser mesh, and the finer touches left out of
  // the shader (LITE). 2 is plainer again (PLAIN), for a device that is
  // struggling: fewer layers of ripple and foam, and one boat wake less far.
  setLite(on) {
    const lv = +on || 0;
    if ((this.lite || 0) === lv) return;
    const mesh = !this.lite !== !lv;
    this.lite = lv;
    this.waves.wakes.lite = lv > 0;
    this.material.defines = { ...(lv > 1 ? { LITE: 1, PLAIN: 1 } : lv ? { LITE: 1 } : {}), ...CUT_DEFS };
    this.material.needsUpdate = true;
    if (!mesh) return;
    this.mesh.geometry.dispose();
    this.mesh.geometry = lv ? makeOceanGeometry(128, 1.056) : makeOceanGeometry();
  }

  // ULTRA (ultra.js): a finer mesh, and the see-through water in the shader
  setUltra(on) {
    if (!!this.ultra === on) return;
    this.ultra = on;
    this.material.defines = { ...(on ? { ULTRA: 1 } : {}), ...CUT_DEFS };
    this.material.needsUpdate = true;
    this.mesh.geometry.dispose();
    this.mesh.geometry = on ? makeOceanGeometry(288, 1.03) : makeOceanGeometry();
  }

  setTime(tod) {
    const u = this.uniforms;
    u.uDeep.value.setRGB(...tod.deep);
    u.uShallow.value.setRGB(...tod.shallow);
    u.uAmbient.value = tod.ambient;
  }

  setSea(state) {
    this.uniforms.uRipple.value = 0.1 + 0.34 * state.wind;
    this.uniforms.uCaps.value = state.scale > 1.2 ? 1 : state.scale > 0.8 ? 0.45 : 0;
  }

  update(time, cx, cz) {
    const u = this.uniforms;
    u.uTime.value = time;
    u.uCenter.value.set(cx, cz);
    u.uFoamMap.value = this.foam.texture;
    this.waves.surf.pack(time);
  }
}
