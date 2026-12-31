// What you see and hear of the surf beyond the height of the water: every
// breaking wave gets a mesh of its own for the stretch either side of where
// it is peeling. The sea is a height at each point and cannot overhang; this
// is the wave in cross-section, swept along the crest: the back, the crest,
// the thick lip thrown out over the tube and its underside, the hollow face
// and the trough. The sea leaves that patch out (surfCut in surf.js) and the
// mesh is shaded by the sea's own shader, so the two are one body of water.
//
// Also here: the spray off the lip, the white explosion where it lands and
// where the tube falls in, the spit out of the barrel, the foam the bore
// leaves, the roar, and what the lip does to whoever is under it.

import * as THREE from 'three';
import { SURF, SHAPE, SURF_GLSL } from './surf.js';
import { PROBE } from './probe.js';
import { WAVES_GLSL } from './waves.js';
import { WAKE_GLSL } from './wakes.js';

const STRIPS = SURF.max * 2;
const G = 9.81;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const f = (v) => {
  const s = (+v).toFixed(5);
  return s.includes('.') ? s : s + '.0';
};

// One strip: the profile (six parts) by the sections along the crest. Each
// vertex says which part of the profile it is on, how far along that part,
// and how many metres behind the peel point its section is.
function makeStrip(lite) {
  const parts = lite ? [6, 8, 3, 11, 10, 5] : [9, 13, 5, 19, 16, 8];
  const prof = [];
  parts.forEach((n, s) => {
    for (let i = 0; i < n; i++) prof.push(s, i / (n - 1));
  });
  const nu = prof.length / 2;
  const dds = [];
  const nA = lite ? 9 : 18; // ahead of the peel point: the wall standing up
  const nT = lite ? 30 : 60; // the lip, the tube and its fall
  const nB = lite ? 3 : 4; // the bore behind
  const tube = SURF.curl * SHAPE.bore1;
  for (let i = 0; i < nA; i++) dds.push(-SHAPE.ahead * Math.pow(1 - i / nA, 1.6));
  for (let i = 0; i < nT; i++) dds.push((tube * i) / nT);
  for (let i = 0; i < nB; i++) dds.push(tube + ((SHAPE.behind - tube) * i) / (nB - 1));
  const nl = dds.length;
  const aP = new Float32Array(nl * nu * 3);
  for (let j = 0; j < nl; j++) {
    for (let i = 0; i < nu; i++) {
      const v = (j * nu + i) * 3;
      aP[v] = prof[i * 2];
      aP[v + 1] = prof[i * 2 + 1];
      aP[v + 2] = dds[j];
    }
  }
  const idx = [];
  for (let j = 0; j < nl - 1; j++) {
    for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i;
      idx.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('aP', new THREE.BufferAttribute(aP, 3));
  // (three.js wants a position to count the vertices by)
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nl * nu * 3), 3));
  g.setIndex(idx);
  return g;
}

const VERT = /* glsl */ `
  ${WAVES_GLSL}
  ${SURF_GLSL}
  ${WAKE_GLSL}
  attribute vec3 aP; // part of the profile, how far along it, metres behind the peel point
  attribute vec4 iA; // this wave: crest position, height, face width, back width
  attribute vec4 iB; // ... its peak, peel distance, half length, middle
  attribute vec4 iD; // ... its peel speed, tube length, how hollow, how much lower at its shoulders
  attribute vec4 iE; // ... whether it throws a lip, its trough's depth, its sections
  attribute float iS; // which side of the peak this strip is (1 or -1)
  uniform sampler2D uHeightMap;
  uniform float uWorldSize;
  varying vec3 vWorld;
  varying vec2 vBase;
  varying float vAtt;
  #ifdef PLAIN
  varying float vWake;
  #endif
  varying vec3 vNrm;
  varying vec4 vWv;
  varying vec4 vWf;
  varying vec3 vWg;
  float pRag; // (set by profile: how near the lip's falling edge)

  const float XP = ${f(SHAPE.xP)}, XE = ${f(SHAPE.xE)}, BA = ${f(SHAPE.bA)}, PSIP = ${f(SHAPE.psiP)};
  const float VF = ${f(SHAPE.vf)}, VU = ${f(SHAPE.vu)}, LAND = ${f(SHAPE.land)}, AJ = ${f(SHAPE.aj)};

  // The lip, in wave heights (across) and crest heights (up, from the still
  // sea): its top is the path of a jet leaving the crest ...
  vec2 lipTop(float a, float yc) {
    return vec2(VF * a, yc + VU * a - 0.5 * a * a);
  }
  // ... and its underside is that less its thickness, except near the crest,
  // where it comes round from the face (y0: the height of the face there) in
  // a curve: the round back of the tube
  vec2 lipUnder(float a, float yc, float y0) {
    if (a >= AJ) {
      vec2 n = normalize(vec2(a - VU, VF));
      return lipTop(a, yc) - n * mix(0.155, 0.055, smoothstep(0.5, 1.7, a));
    }
    float t = a / AJ, u = 1.0 - t;
    vec2 p0 = vec2(XP, y0);
    vec2 p1 = vec2(${f(SHAPE.b1x)}, y0 + ${f(SHAPE.b1y)});
    vec2 p2 = vec2(${f(SHAPE.b2x)}, ${f(SHAPE.b2y - 1)} + yc);
    vec2 p3 = vec2(${f(SHAPE.jx)}, ${f(SHAPE.jy - 1)} + yc);
    return u * u * u * p0 + 3.0 * u * u * t * p1 + 3.0 * u * t * t * p2 + t * t * t * p3;
  }

  // The wave in cross-section at l metres along its crest: (metres in front
  // of the crest line, metres over the still sea).
  // info: on the lip, on its underside, how thin, metres the way the water runs
  // more: white water of its own, under the lip, how far up the wave, how far
  // back in the tube
  vec2 profile(float seg, float t, float l, out vec4 info, out vec4 more) {
    float fo;
    float env = surfEnv(iB, iD, l);
    float al = abs(l - iB.x);
    float d = iB.y - al;
    float k = (al > iB.y ? 1.0 - smoothstep(0.0, 40.0, al - iB.y) : 1.0) * smoothstep(0.0, 7.0, iB.y);
    float Aw = max(iA.y, 0.3);
    float H = iA.y * env;
    float q = max(d, 0.0) / iD.y;
    // how far the lip has got (as time since it left the crest)
    float tip = d > 0.0 ? min(d / iD.x / sqrt(Aw / ${f(G)}), LAND + 0.1) : 0.0;
    // (a soft wave throws no lip: its crest crumbles down its face)
    float lipK = k * surfLip(iE, al) * smoothstep(SURF_MINA, 2.0 * SURF_MINA, H);
    float fall = smoothstep(${f(SHAPE.fall0)}, ${f(SHAPE.fall1)}, q);
    info = vec4(0.0);
    more = vec4(0.0, 0.0, 0.0, q);
    pRag = 0.0;
    float Hs = max(H, 0.001);
    if (seg < 0.5) {
      // the back, up to the crest
      float sl = -${f(SHAPE.backK)} * iA.w * (1.0 - t) * (1.0 - t);
      info.w = sl;
      // (a line of white along a crest that is about to go over)
      more.x = 0.75 * lipK * (1.0 - fall) * smoothstep(-0.12 * Aw, 0.0, sl) * smoothstep(-9.0, -1.0, d) * (1.0 - smoothstep(0.4, 1.2, tip));
      float y = surfWave(iA, iB, iD, iE, sl, l, fo);
      more.z = y / Hs;
      return vec2(sl, y);
    }
    if (seg > 3.5) {
      // the hollow face, the trough, and out in front
      float sl;
      if (seg < 4.5) {
        float psi = mix(PSIP, 1.5708, t);
        sl = Aw * (XE - BA * cos(psi));
        info.w = -Aw * BA * (psi - PSIP);
      } else {
        sl = mix(Aw * XE, ${f(SHAPE.frontK)} * iA.y + ${f(SHAPE.front0)}, t * sqrt(t));
        info.w = -Aw * BA * (1.5708 - PSIP) - (sl - Aw * XE);
      }
      float tipX = Aw * VF * tip;
      more.y = lipK * (1.0 - fall) * smoothstep(0.25, 0.7, tip) * (1.0 - smoothstep(tipX - 0.5 * Aw, tipX + 0.05 * Aw, sl));
      float y = surfWave(iA, iB, iD, iE, sl, l, fo);
      more.z = y / Hs;
      return vec2(sl, y);
    }
    // the lip: its top, its falling edge, its underside
    float yc = surfWave(iA, iB, iD, iE, 0.0, l, fo);
    float y0 = surfWave(iA, iB, iD, iE, XP * Aw, l, fo);
    vec2 p, ref;
    float a;
    if (seg < 1.5) {
      a = tip * t;
      p = lipTop(a, yc / Hs);
      ref = vec2(0.0, yc);
    } else if (seg < 2.5) {
      a = tip;
      // (its leading edge is round: a blunt nose as it starts to throw, a
      // thin one once it is falling)
      vec2 e0 = lipTop(a, yc / Hs), e1 = lipUnder(a, yc / Hs, y0 / Hs);
      p = mix(e0, e1, t) + vec2(e0.y - e1.y, e1.x - e0.x) * 0.3 * sin(3.14159 * t);
      // (with no lip yet this is the top of the face)
      ref = vec2(t * XP * Aw, surfWave(iA, iB, iD, iE, t * XP * Aw, l, fo));
      info.y = t;
    } else {
      float u = 1.0 - t;
      a = tip * u * u;
      p = lipUnder(a, yc / Hs, y0 / Hs);
      ref = vec2(XP * Aw, y0);
      info.y = 1.0;
    }
    p = mix(ref, vec2(p.x * Aw, p.y * Hs), lipK * smoothstep(0.0, 0.5, tip));
    // the tube falling in: the lip comes down on the white water under it
    if (fall > 0.0) p.y = mix(p.y, surfWave(iA, iB, iD, iE, p.x, l, fo) + 0.06, fall);
    float on = lipK * smoothstep(0.0, 0.5, tip);
    info.x = on;
    info.y *= on;
    // (under the rest of the lip: in the tube)
    more.y = lipK * (1.0 - fall) * smoothstep(0.25, 0.7, tip) * smoothstep(0.05, 0.5, VF * tip - p.x / Aw);
    info.z = on * smoothstep(0.25, 1.1, a) * (1.0 - fall);
    info.w = Aw * 1.15 * a;
    // white: its falling edge, more of it once it has landed, and all of it
    // as the tube falls in
    float landed = smoothstep(LAND - 0.25, LAND, tip);
    float edge = smoothstep(tip - mix(0.22, 0.4, landed), tip, a) * smoothstep(0.25, 0.8, tip);
    more.x = max(max(edge, 0.42 * smoothstep(0.6, 1.4, a)), fall) * smoothstep(SURF_MINA, 2.0 * SURF_MINA, H);
    // (its falling edge is not a cut sheet: it comes apart into fingers of
    // water, longer once it has landed. water.js leaves the gaps out)
    pRag = on * smoothstep(tip - mix(0.3, 0.62, landed), tip, a) * smoothstep(0.7, 1.3, tip);
    more.z = p.y / Hs;
    return p;
  }

  void main() {
    float seg = aP.x, t = aP.y;
    // (the strip is cut for one length of tube: stretched to this wave's. And
    // the two sides of a wave meet at its peak)
    float dd = min(aP.z > 0.0 ? aP.z * iD.y / SURF_CURL : aP.z, iB.y);
    float l = iB.x + iS * (iB.y - dd);
    vec4 info, i1;
    vec4 more, m1;
    vec2 p = profile(seg, t, l, info, more);
    float rag = pRag;
    // which way it faces: from the points next to this one, along the profile
    // and along the crest
    float e = t < 0.5 ? 0.02 : -0.02;
    vec2 pu = (profile(seg, t + e, l, i1, m1) - p) * sign(e);
    vec2 pl = profile(seg, t, l + 0.5, i1, m1) - p;
    vec3 n = vec3(-0.5 * pu.y, 0.5 * pu.x, pl.x * pu.y - pl.y * pu.x);
    float nl = length(n);
    n = nl > 1e-7 ? n / nl : vec3(0.0, 1.0, 0.0);
    vec2 crest = vec2(-uSurfC.y, uSurfC.x);
    vNrm = vec3(uSurfC.x * n.x + crest.x * n.z, n.y, uSurfC.y * n.x + crest.y * n.z);
    // at the edge of the mesh, where the sea takes over
    float back = ${f(SHAPE.backK)} * iA.w, front = ${f(SHAPE.frontK)} * iA.y + ${f(SHAPE.front0)};
    float edge = max(smoothstep(${f(SHAPE.ahead - 3)}, ${f(SHAPE.ahead - 1)}, -aP.z), smoothstep(${f(SHAPE.behind - 3)}, ${f(SHAPE.behind - 1)}, aP.z));
    edge = max(edge, max(smoothstep(3.0 - back, 1.0 - back, p.x), smoothstep(front - 3.0, front - 1.0, p.x)));
    // onto the sea: the swell under it, the wakes across it, the other waves
    vec2 W = uSurfC.zw + uSurfC.xy * (iA.x + p.x) + crest * l;
    float depth = -texture2D(uHeightMap, W / uWorldSize + 0.5).r;
    float att = 0.06 + 0.94 * smoothstep(0.2, 7.0, depth);
    vec2 base = W - gerstner(W, att).xz;
    vec3 dg = gerstner(base, att);
    vec2 xz = base + dg.xz;
    float fo;
    float y = dg.y + surfField(xz, fo);
    float wk = wakeField(xz);
    y += wk;
    // (this wave's own height from its profile, not from the sea's height
    // there: the lip is not on that, and the rest must meet the lip exactly)
    vec2 r = xz - uSurfC.zw;
    y += p.y - surfWave(iA, iB, iD, iE, dot(r, uSurfC.xy) - iA.x, dot(r, crest), fo);
    vWorld = vec3(xz.x, y, xz.y);
    vBase = base;
    vAtt = att;
    #ifdef PLAIN
    vWake = wk;
    #endif
    vWv = vec4(edge, info.x, info.y, info.z);
    vWf = vec4(l, info.w, more.x, more.y);
    vWg = vec3(more.zw, rag);
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }`;

export class Breakers {
  constructor({ waves, ocean, sky, spray, foam }) {
    this.waves = waves;
    this.surf = waves.surf;
    this.ocean = ocean;
    this.spray = spray;
    this.foam = foam;
    this.iA = new Float32Array(STRIPS * 4);
    this.iB = new Float32Array(STRIPS * 4);
    this.iD = new Float32Array(STRIPS * 4);
    this.iE = new Float32Array(STRIPS * 4);
    this.iS = new Float32Array(STRIPS);
    this.aA = new THREE.InstancedBufferAttribute(this.iA, 4).setUsage(THREE.DynamicDrawUsage);
    this.aB = new THREE.InstancedBufferAttribute(this.iB, 4).setUsage(THREE.DynamicDrawUsage);
    this.aD = new THREE.InstancedBufferAttribute(this.iD, 4).setUsage(THREE.DynamicDrawUsage);
    this.aE = new THREE.InstancedBufferAttribute(this.iE, 4).setUsage(THREE.DynamicDrawUsage);
    this.aS = new THREE.InstancedBufferAttribute(this.iS, 1).setUsage(THREE.DynamicDrawUsage);
    this._lite = false;
    this.material = new THREE.ShaderMaterial({
      uniforms: ocean.uniforms,
      side: THREE.DoubleSide,
      vertexShader: VERT,
      // (a test start may draw it in one plain colour: probe.js)
      fragmentShader: PROBE.meshplain ? 'void main() { gl_FragColor = vec4(0.1, 0.45, 0.55, 1.0); }' : ocean.material.fragmentShader,
    });
    this.material.alphaToCoverage = !!PROBE.cuta2c; // (a test start: probe.js)
    this._n = this._tick = 0; // (for a test start that leaves the strips' numbers be: probe.js)
    this.mesh = new THREE.Mesh(this.strip(false), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    // (ULTRA's pictures of what is under and over the water leave it out, as
    // they do the sea)
    this.mesh.userData.noUltra = true;
    this.mesh.visible = false;
    this.roar = 0;
    this.acc = new Float32Array(8);
    this.spits = new Map(); // each breaking end's spit: when the next is due, how long this one has left
    this.spitNow = null; // ask for one now (a spitKey)
    this.onSpit = null; // (x, z, wave height): one has gone off
    // the lip meeting the rider: how hard (0..1+), which way it shoves, and
    // whether it is landing on them rather than being punched through
    this.lipHit = 0;
    this.lipLand = false;
    this.roof = Infinity; // how high the roof of the tube is over the rider
    this.lipDir = { x: 1, z: 0 };
    this._s = {};
    this._c = {};
  }

  strip(lite) {
    const g = makeStrip(lite);
    g.setAttribute('iA', this.aA);
    g.setAttribute('iB', this.aB);
    g.setAttribute('iD', this.aD);
    g.setAttribute('iE', this.aE);
    g.setAttribute('iS', this.aS);
    g.instanceCount = 0;
    return g;
  }

  // the mobile graphics: fewer points in each wave
  get lite() {
    return this._lite;
  }

  set lite(on) {
    on = !!on;
    if (on === this._lite) return;
    this._lite = on;
    const n = this.mesh.geometry.instanceCount;
    this.mesh.geometry.dispose();
    this.mesh.geometry = this.strip(on);
    this.mesh.geometry.instanceCount = n;
  }

  // not in use (a map with no sea, or the surf is too far off to see)
  hide() {
    this.mesh.visible = false;
    this.ocean.uniforms.uSurfCut.value = 0;
    this.roar = 0;
  }

  surfaceY(x, z, t) {
    return this.waves.sample(x, z, t, this._s).h;
  }

  update(dt, t, ski, density = 1) {
    const S = this.surf;
    // (the same numbers the sea has, so the patch it leaves out is ours)
    S.pack(t);
    // drawn with the sea's shader, in whichever version of it is on
    const defs = this.ocean.material.defines;
    if (defs !== this._defs) {
      this._defs = defs;
      this.material.defines = { ...defs, WAVEMESH: 1 };
      this.material.needsUpdate = true;
    }
    this.mesh.renderOrder = this.ocean.mesh.renderOrder;
    let n = 0;
    // (a test start may send the strips' numbers to the graphics only every
    // couple of seconds, and draw them where they were in between: probe.js)
    const still = PROBE.meshstill && this._n > 0 && ++this._tick % 120 !== 0;
    if (still) n = this._n;
    else {
      for (let i = 0; i < SURF.max; i++) {
        if (S.uB[i * 4 + 1] < 0 || S.uA[i * 4 + 1] < SHAPE.minA) continue;
        for (const side of [1, -1]) {
          for (let c = 0; c < 4; c++) {
            this.iA[n * 4 + c] = S.uA[i * 4 + c];
            this.iB[n * 4 + c] = S.uB[i * 4 + c];
            this.iD[n * 4 + c] = S.uD[i * 4 + c];
            this.iE[n * 4 + c] = S.uE[i * 4 + c];
          }
          this.iS[n++] = side;
        }
      }
      this._n = n;
      this.aA.needsUpdate = this.aB.needsUpdate = this.aD.needsUpdate = this.aE.needsUpdate = this.aS.needsUpdate = true;
    }
    // (or leave the mesh out, or the cut in the sea under it)
    if (PROBE.nomesh) n = 0;
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    // (noCut: a safe start leaves the sea whole. It shows through the wave's
    // mesh in places, but the cut is the one thing in the surf that has lost
    // a device its whole 3D picture: main.js sets it)
    this.ocean.uniforms.uSurfCut.value = n > 0 && !PROBE.nocut && !this.noCut ? 1 : 0;

    // (the white water a wave throws is drawn more solid on the light graphics:
    // the full ones have a glow that fills it out into a cloud, and without
    // it the same drops look thin and grey: quality.js sets sprayGain)
    this.spray.gain = this.sprayGain || 1;
    this.effects(dt, t, ski, density);
    this.spray.gain = 1;
    this.rider(t, ski);
  }

  // what the lip does to whoever is at ski: how hard it hits them, whether it
  // is landing on them, and how high the roof of the tube is over them
  rider(t, ski) {
    const S = this.surf;
    this.lipDir.x = S.dx;
    this.lipDir.z = S.dz;
    this.lipHit = 0;
    this.lipLand = false;
    this.roof = Infinity;
    const c = S.canopy(ski.px, ski.pz, t, this._c);
    if (c.roof === Infinity) return;
    // (the sea under the lip, less this wave's own water: what the lip stands on)
    const base = this.surfaceY(ski.px, ski.pz, t) - c.e.h;
    const roof = base + c.roof, top = base + c.top;
    if (roof > ski.py + 0.2) this.roof = roof;
    // in the lip itself: about a metre of falling water
    const y = ski.py + 0.45;
    if (y > roof - 0.25 && y < top + 0.35) {
      const mid = (roof + top) / 2, half = (top - roof) / 2 + 0.3;
      this.lipHit = Math.max(0, 1 - Math.abs(y - mid) / half) * Math.min(1.6, c.e.H / SURF.A0) * c.open;
      this.lipLand = c.fall > 0.55;
    }
  }

  // Spray, foam and noise. All of it only near the camera.
  effects(dt, t, ski, density) {
    const S = this.surf;
    const cam = this.camPos;
    const A = this.acc;
    const sp = this.spray;
    let roar = 0;
    const near = (x, z) => Math.hypot(x - ski.px, z - ski.pz);
    const rs = () => Math.random() * 2 - 1;
    const rnd = Math.random;
    for (let i = 0; i < S.count; i++) {
      const w = S.waves[i];
      if (w.pd < 0 || w.amp < SHAPE.minA) continue;
      const Aw = w.amp;
      const tA = Math.sqrt(Aw / G);
      const dLand = SHAPE.land * tA * w.vp; // metres behind the peel point where the lip lands
      const reach = SHAPE.vf * SHAPE.land * Aw; // ... and how far in front of the crest
      const big = Math.min(2.6, Math.sqrt(Aw / 2.4));
      const envAt = (l) => S.env(w, l);
      // (a soft wave throws no lip: nothing lands, there is no tube to boil
      // or to fall in or to spit, and it is quieter. So is the open wall
      // between a long wave's barrels: what counts is where the lip would be
      // landing now)
      const lip = S.lipAt(w, Math.max(0, w.pd - dLand)) > 0.5;
      for (const side of [1, -1]) {
        const lf = w.lp + side * w.pd;
        // a point d metres behind the peel point, sl metres in front of the crest
        const at = (d, sl) => {
          const l = lf - side * d;
          return [S.cx + S.dx * (w.sc + sl) + S.nx * l, S.cz + S.dz * (w.sc + sl) + S.nz * l, l];
        };
        // how loud: the lip landing, and the tube falling in
        for (const d of [dLand, w.curl * 1.5]) {
          if (d > w.pd) continue;
          const [x, z, l] = at(d, Aw);
          roar = Math.max(roar, (lip ? 1 : 0.45) * Math.min(1, (Aw * envAt(l)) / SURF.A0) * (1 - smooth(25, 170, near(x, z))));
        }
        if (!cam) continue;
        const [px, pz, pl] = at(Math.min(dLand, w.pd), Aw);
        if (envAt(pl) * Aw < 0.6) continue;
        const dc = Math.hypot(px - cam.x, pz - cam.z);
        if (dc > 170) continue;
        const lod = density * (1 - smooth(70, 170, dc));
        // the wave's own speed, and the way along its crest toward open water
        const cx = S.dx * SURF.c, cz = S.dz * SURF.c;
        const ox = S.nx * side, oz = S.nz * side;

        // a veil of fine spray streaming back off the crest where it is about
        // to go over, and off the top of the lip
        A[0] += 70 * big * dt * lod;
        while (A[0] >= 1) {
          A[0] -= 1;
          const d = -8 + rnd() * (8 + Math.min(w.pd, dLand * 0.8));
          const a = d > 0 && lip ? d / w.vp / tA : 0;
          const [x, z, l] = at(d, SHAPE.vf * a * Aw);
          const H = Aw * envAt(l);
          if (H < 0.6) continue;
          const y = this.surfaceY(S.cx + S.dx * w.sc + S.nx * l, S.cz + S.dz * w.sc + S.nz * l, t) + H * (SHAPE.vu * a - 0.5 * a * a);
          const v = 0.25 + rnd() * 0.35;
          sp.emit(x + rs() * 0.2, y + 0.15, z + rs() * 0.2, cx * v + rs() * 0.6, 0.8 + rnd() * 2.2 * big, cz * v + rs() * 0.6,
            0.7 + rnd() * 0.8, 0.08, (0.3 + rnd() * 0.4) * big, 0.18, 0.7, 0.17, 0.05);
        }

        // where the lip lands it explodes: gouts of white water thrown up and
        // forward, and a cloud of mist that hangs over it
        if (lip && w.pd > dLand) {
          const span = Math.min(w.pd - dLand, w.curl * SHAPE.fall0 - dLand);
          A[1] += 30 * span * big * dt * lod;
          while (A[1] >= 1) {
            A[1] -= 1;
            const d = dLand + rnd() * span;
            const [x, z, l] = at(d, reach * (0.9 + rnd() * 0.22));
            const H = Aw * envAt(l);
            if (H < 0.6) continue;
            const y = this.surfaceY(x, z, t);
            const k = Math.sqrt(H / 2.4);
            const v = 0.95 + rnd() * 0.45;
            if (rnd() < 0.3) {
              sp.emit(x, y + 0.2, z, cx * (v - 0.25) + rs(), (2 + rnd() * 3.5) * k, cz * (v - 0.25) + rs(),
                1.5 + rnd() * 1.4, 0.6 * big, (2.6 + rnd() * 2.4) * big, 0.1, 1.0, 0.36, 0.3);
            } else {
              sp.emit(x, y + 0.1, z, cx * v + rs() * 1.5, (1.5 + rnd() * 5) * k, cz * v + rs() * 1.5,
                0.6 + rnd() * 0.8, 0.08 + rnd() * 0.1, 0.4 + rnd() * 0.7, 1, 0.4, 0.85, 0.35);
            }
          }
        }

        // the foam ball: white water boiling up the back of the tube, chasing
        // whoever is in it
        const b0 = w.curl * 0.95, b1 = w.curl * SHAPE.fall0;
        if (lip && w.pd > b0) {
          A[2] += 90 * big * dt * lod;
          while (A[2] >= 1) {
            A[2] -= 1;
            const d = b0 + rnd() * Math.min(w.pd - b0, b1 - b0);
            const [x, z, l] = at(d, Aw * (0.2 + rnd() * 1.1));
            const H = Aw * envAt(l);
            if (H < 0.6) continue;
            const y = this.surfaceY(x, z, t);
            // (it keeps up with the tube, never gets ahead of it)
            const v = w.vp * (0.7 + rnd() * 0.3);
            sp.emit(x, y + 0.1 + rnd() * 0.3 * H, z, cx + ox * v + rs() * 0.6, 0.3 + rnd() * 1.2, cz + oz * v + rs() * 0.6,
              0.45 + rnd() * 0.5, 0.5 * big, (1.5 + rnd() * 1.0) * big, 0.3, 0.6, 0.5, 0.3);
          }
        }

        // where the tube falls in: the biggest burst of all, and a plume over it
        const d0 = w.curl * SHAPE.fall0, d1 = w.curl * SHAPE.bore1;
        if (w.pd > d0) {
          A[3] += (lip ? 280 : 70) * big * dt * lod;
          while (A[3] >= 1) {
            A[3] -= 1;
            const d = d0 + rnd() * Math.min(w.pd - d0, d1 - d0);
            const [x, z, l] = at(d, Aw * (0.1 + rnd() * 1.6));
            const H = Aw * envAt(l);
            if (H < 0.6) continue;
            const y = this.surfaceY(x, z, t);
            const k = Math.sqrt(H / 2.4);
            const v = 0.7 + rnd() * 0.5;
            if (rnd() < 0.35) {
              sp.emit(x, y + 0.3 + rnd() * 0.6 * H, z, cx * (v - 0.2) + rs() * 1.5, (3 + rnd() * 5) * k, cz * (v - 0.2) + rs() * 1.5,
                1.6 + rnd() * 1.6, 0.6 * big, (2.6 + rnd() * 2.2) * big, 0.12, 1.0, 0.32, 0.35);
            } else {
              sp.emit(x, y + 0.2 + rnd() * 0.5 * H, z, cx * v + rs() * 2.5, (2 + rnd() * 6) * k, cz * v + rs() * 2.5,
                0.7 + rnd() * 0.9, 0.09 + rnd() * 0.12, 0.45 + rnd() * 0.8, 1, 0.45, 0.85, 0.4);
            }
          }
        }

        // spit: the air squeezed out of a closing tube blasts a jet of mist out
        // of its mouth. Every few seconds on its own, and whenever asked for
        // (surfmode.js: a rider coming out of the barrel)
        const key = w.k * 2 + (side > 0 ? 1 : 0);
        let st = this.spits.get(key);
        if (!st) this.spits.set(key, (st = { next: t + 2.5 + rnd() * 3, on: 0 }));
        st.seen = t;
        const open = lip && w.pd > dLand + 5 && Aw * envAt(lf - side * dLand) > 1.1;
        if (open && (t > st.next || this.spitNow === key)) {
          st.on = 0.6;
          st.next = t + 3.5 + rnd() * 4;
          if (this.spitNow === key) this.spitNow = null;
          this.onSpit?.(px, pz, Aw);
        }
        if (st.on > 0) {
          st.on -= dt;
          // (a hard blast that tails off. Lots of thin mist, not a few thick
          // puffs: it has to read as one jet of spray, not as cotton wool)
          const k = Math.max(0, st.on / 0.6);
          A[4] += 1500 * big * (0.3 + 0.7 * k) * dt * lod;
          while (A[4] >= 1) {
            A[4] -= 1;
            // out of the mouth of the tube: under the lip, between the face
            // and where the lip is landing
            const d = dLand * (0.35 + 0.5 * rnd());
            const [x, z, l] = at(d, Aw * (0.35 + rnd() * 0.6));
            const H = Aw * envAt(l);
            const y = this.surfaceY(x, z, t) + H * (0.12 + rnd() * 0.45);
            const v = w.vp + (10 + rnd() * 26) * (0.45 + 0.55 * k);
            // (some of it already on its way out: a streak from the first frame)
            const lead = rnd() * 0.1 * v;
            if (rnd() < 0.62) {
              // the jet: fast fine mist
              sp.emit(x + ox * lead, y, z + oz * lead, cx * 1.05 + ox * v + rs() * 1.2, 0.1 + rnd() * 1.6, cz * 1.05 + oz * v + rs() * 1.2,
                0.5 + rnd() * 0.6, 0.15, 0.6 + rnd() * 0.9, 0.12, 1.6, 0.2, 0.06);
            } else {
              // the cloud it leaves: big and soft, slower, hanging in the air
              sp.emit(x + ox * lead, y, z + oz * lead, cx * 1.05 + ox * v * 0.7 + rs(), 0.3 + rnd() * 1.2, cz * 1.05 + oz * v * 0.7 + rs(),
                0.9 + rnd() * 0.9, 0.5 * big, (1.8 + rnd() * 1.6) * big, 0.05, 2.0, 0.1, 0.06);
            }
          }
        }
      }
      // whitewater leaves foam trails behind the bore
      const soupHalf = Math.min(w.pd, w.half + 50);
      for (let l = w.lp - soupHalf; l <= w.lp + soupHalf; l += 4) {
        const al = Math.abs(l - w.lp);
        const q = (w.pd - al) / w.curl;
        if (q < 1.5) continue;
        const env = envAt(l);
        const tl = (w.pd - al) / w.vp;
        const k = env * Math.exp(-tl / 22) * (w.amp / SURF.A0);
        if (k < 0.05) continue;
        const x = S.cx + S.dx * (w.sc + 2) + S.nx * l;
        const z = S.cz + S.dz * (w.sc + 2) + S.nz * l;
        const dist = near(x, z);
        roar = Math.max(roar, Math.min(1, k) * 0.6 * (1 - smooth(20, 140, dist)));
        if (dist < 140) this.foam.stamp(x + (Math.random() - 0.5) * 3, z + (Math.random() - 0.5) * 3, 1.5 + k, k * dt * 3.5, k * dt * 4);
      }
    }
    // (forget the waves that have gone)
    if (this.spits.size > 24) for (const [k, st] of this.spits) if (t - st.seen > 5) this.spits.delete(k);
    this.roar = roar;
  }

  // the two ends of a wave's break, as the spits are kept: which is it for
  // this wave and this side of its peak (1 or -1)
  spitKey(w, side) {
    return w.k * 2 + (side > 0 ? 1 : 0);
  }
}
