// What you see and hear of the surf beyond the heightfield: the throwing lip
// and barrel of every breaking section, the spray where the lip lands, and
// the foam the whitewater leaves behind.

import * as THREE from 'three';
import { SKY_GLSL, Sky } from './sky.js';
import { SURF } from './surf.js';

const NS = 24; // sections along the curl
const NP = 16; // points across the lip profile
const STRIPS = SURF.max * 2;
const VPS = (NS + 1) * (NP + 1);

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Breakers {
  constructor({ waves, ocean, sky, spray, foam }) {
    this.waves = waves;
    this.surf = waves.surf;
    this.spray = spray;
    this.foam = foam;
    this.pos = new Float32Array(STRIPS * VPS * 3);
    this.aux = new Float32Array(STRIPS * VPS * 4); // foam, alpha, metres over the throw, metres along the crest
    const idx = [];
    for (let s = 0; s < STRIPS; s++) {
      const b = s * VPS;
      for (let j = 0; j < NS; j++) {
        for (let i = 0; i < NP; i++) {
          const a = b + j * (NP + 1) + i;
          idx.push(a, a + 1, a + NP + 1, a + 1, a + NP + 2, a + NP + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aAux = new THREE.BufferAttribute(this.aux, 4).setUsage(THREE.DynamicDrawUsage);
    // (the normals are worked out here only for the strips in use: see normals())
    this.nrm = new Float32Array(STRIPS * VPS * 3);
    this.aNrm = new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('aAux', this.aAux);
    g.setAttribute('normal', this.aNrm);
    g.setIndex(idx);
    this.idx = g.index.array;
    g.setDrawRange(0, 0);
    this.geo = g;

    const u = { uTime: { value: 0 }, uCrest: { value: new THREE.Vector3(1, 0, 0) } };
    Sky.link(u, sky.uniforms);
    u.uShallow = ocean.uniforms.uShallow;
    u.uDeep = ocean.uniforms.uDeep;
    u.uAmbient = ocean.uniforms.uAmbient;
    this.material = new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aAux;
        varying vec3 vWorld;
        varying vec3 vNormal;
        varying vec4 vAux;
        void main() {
          vWorld = position;
          vNormal = normal;
          vAux = aAux;
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        uniform vec3 uShallow, uDeep, uCrest;
        uniform float uAmbient, uTime;
        varying vec3 vWorld;
        varying vec3 vNormal;
        varying vec4 vAux;
        // the water running up and over the throw: long streaks, fine ribs
        float ribs(float l, float a) {
          return texture2D(uNoise, vec2(l * 0.11, a * 0.012 - uTime * 0.05)).a * 0.6
            + texture2D(uNoise, vec2(l * 0.37, a * 0.03 - uTime * 0.11)).a * 0.4;
        }
        void main() {
          vec3 V = normalize(cameraPosition - vWorld);
          vec3 N = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          float rib = ribs(vAux.w, vAux.z);
          float dRib = ribs(vAux.w + 0.12, vAux.z) - ribs(vAux.w - 0.12, vAux.z);
          N = normalize(N - uCrest * dRib * 1.5);
          float F = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 R = reflect(-V, N);
          R.y = abs(R.y) + 0.02;
          vec3 refl = skyGradient(normalize(R));
          vec4 cl = skyClouds(normalize(R));
          refl = mix(refl, cl.rgb, cl.a * 0.8);
          float spec = pow(max(dot(N, normalize(V + uSunDir)), 0.0), 220.0);
          // a thin sheet of water: light comes straight through it, glowing
          // turquoise, brightest when you look toward the sun
          float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
          vec3 body = (uShallow * 1.55 + vec3(0.04, 0.1, 0.09)) * uAmbient * (0.75 + 0.6 * back);
          body *= 0.8 + 0.4 * rib;
          vec3 col = mix(body, refl, F * 0.75) + uSunColor * spec * 1.2;
          // lace of foam on the lip, filling in as it collapses
          // (two sizes of it, drawn out the way the water's going, so a giant's
          // doesn't look like a small one blown up)
          float lace = texture2D(uNoise, vec2(vAux.w * 0.3, vAux.z * 0.14 - uTime * 0.1)).b * 0.55
            + texture2D(uNoise, vec2(vAux.w * 0.83 + 0.3, vAux.z * 0.37 - uTime * 0.19)).b * 0.45;
          float fine = texture2D(uNoise, vWorld.xz * 0.9 - vWorld.y * 0.4).a;
          float foam = clamp((vAux.x * 1.5 - lace * 0.7) * 2.2, 0.0, 1.0) * (0.8 + 0.2 * fine);
          vec3 foamCol = (vec3(0.85, 0.9, 0.93) * (uHorizon * 0.5 + uZenith * 0.4 + 0.3) + uSunColor * 0.12) * uAmbient;
          col = mix(col, foamCol, foam);
          // (the thrown sheet is thin: you can just see through it into the tube)
          float a = vAux.y * mix(0.62, 1.0, foam);
          // its falling edge is torn into fingers, not cut straight
          float tear = texture2D(uNoise, vec2(vAux.w * 0.21, vAux.z * 0.05 - uTime * 0.12)).a * 0.6 + fine * 0.4;
          a *= smoothstep(tear * 0.9, tear * 0.9 + 0.12, vAux.y + 0.02);
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.roar = 0;
    this.sprayAcc = 0;
    this.featherAcc = 0;
    this.landAcc = 0;
    // the lip meeting the rider: how hard (0..1+), which way it shoves, and
    // whether it is landing on them rather than being punched through
    this.lipHit = 0;
    this.lipLand = false;
    this.roof = Infinity; // how high the roof of the tube is over the rider
    this.lipDir = { x: 1, z: 0 };
    this._s = {};
  }

  surfaceY(x, z, t) {
    return this.waves.sample(x, z, t, this._s).h;
  }

  update(dt, t, ski, density = 1) {
    const S = this.surf;
    S.update(t);
    this.material.uniforms.uTime.value = t;
    this.material.uniforms.uCrest.value.set(S.nx, 0, S.nz);
    // (the mobile graphics: from a long way off the lips are redrawn a few
    // times a second, not every frame)
    if (this.lite) {
      const off = Math.hypot(ski.px - S.cx, ski.pz - S.cz);
      this.owed = Math.min(0.2, (this.owed || 0) + dt);
      this.wait = (this.wait || 0) - 1;
      if (off > 380 && this.wait > 0) return;
      this.wait = off > 900 ? 6 : 3;
      dt = this.owed;
      this.owed = 0;
    }
    const P = this.pos;
    const X = this.aux;
    let strip = 0;
    let roar = 0;
    let hit = 0;
    let land = false;
    let roof = Infinity;
    const cam = this.camPos;
    const near = (x, z) => Math.hypot(x - ski.px, z - ski.pz);
    const waves = [];
    for (let i = 0; i < S.count; i++) waves.push({ ...S.waves[i] });
    for (const w of waves) {
      if (w.pd < 0 || w.amp < 0.4) continue;
      for (const side of [1, -1]) {
        if (strip >= STRIPS) break;
        const lf = w.lp + side * w.pd;
        const ddMax = Math.min(SURF.curl * 2.1, w.pd);
        if (ddMax < 0.5) continue;
        // is any of this curl still on the crest?
        const envAt = (l) => 1 - smooth(w.half, w.half + 50, Math.abs(l - w.lc));
        if (envAt(lf) < 0.02 && envAt(lf - side * ddMax) < 0.02) continue;
        const base = strip * VPS;
        // where the rider is relative to this curl (along the travel axis and
        // along the crest), to test them against the lip below
        const rs = (ski.px - S.cx) * S.dx + (ski.pz - S.cz) * S.dz - w.sc;
        const rl = (ski.px - S.cx) * S.nx + (ski.pz - S.cz) * S.nz;
        // (and one that isn't close by is worked out at every other section,
        // the ones between being halfway)
        const thin = this.lite && Math.abs(rs) + Math.max(0, Math.abs(rl - lf) - ddMax) > 90;
        const jSki = Math.abs(rs) < 14 ? Math.round(((side * (lf - rl)) / ddMax) * NS) : -1;
        for (let j = 0; j <= NS; j += thin ? 2 : 1) {
          const dd = (j / NS) * ddMax;
          const l = lf - side * dd;
          const q = dd / SURF.curl;
          const env = envAt(l);
          const H = w.amp * env;
          // the lip throws out fast at the peel point, holds an open tube,
          // then the tube collapses into whitewater
          const r = smooth(0, 0.45, q);
          const collapse = smooth(1.45, 2.05, q);
          const Hs = H * (1 - 0.55 * collapse);
          const cx = S.cx + S.dx * w.sc + S.nx * l;
          const cz = S.cz + S.dz * w.sc + S.nz * l;
          const y0 = this.surfaceY(cx, cz, t);
          const reach = Hs * (0.2 + SURF.throw * r);
          const yEnd = this.surfaceY(cx + S.dx * reach, cz + S.dz * reach, t) - 0.12 * H;
          // lip profile: buried behind the crest, up over it, out and down
          // (a hollow section throws it high and far: a round tube, with room
          // to stand up in under it)
          const p0s = -0.18 * Hs;
          const p0y = y0 - 0.14 * Hs;
          // (a bit more headroom in a head-high one)
          const dome = 0.45 * r * smooth(0.9, 1.5, Hs) * (1 - smooth(2.4, 4.5, Hs));
          const p1s = 0.08 * Hs + 0.85 * Hs * r;
          const p1y = y0 + 0.62 * Hs * r + 0.03 + dome;
          const p2s = reach + 0.28 * Hs * r;
          const p2y = y0 + 0.22 * Hs * r + dome;
          const p3s = reach;
          // (thrown: it goes out first and falls after, so the mouth of the
          // tube stays open and you can see in and out of it; a giant's is so
          // wide you can anyway, and the curtain closes round you sooner)
          const p3y = y0 - 0.05 * Hs + dome * (1 - r) + (yEnd - (y0 - 0.05 * Hs)) * Math.pow(r, 2 - 0.9 * smooth(3, 7, Hs));
          // (nothing where it's only just starting to pitch: that's still the
          // crest, and a sheet laid over it shows as a pale blade)
          // (nor where the wave's run right down to nothing, for this map)
          const alpha = smooth(0.12 * SURF.A0, 0.35 * SURF.A0, H) * smooth(0, 0.22, r) * (1 - smooth(1.85, 2.1, q));
          let arc = 0, ps = p0s, py = p0y;
          for (let i = 0; i <= NP; i++) {
            const u = i / NP;
            const a = (1 - u) * (1 - u) * (1 - u);
            const b = 3 * u * (1 - u) * (1 - u);
            const c = 3 * u * u * (1 - u);
            const d = u * u * u;
            const s = a * p0s + b * p1s + c * p2s + d * p3s;
            const y = a * p0y + b * p1y + c * p2y + d * p3y;
            const v = base + j * (NP + 1) + i;
            P[v * 3] = cx + S.dx * s;
            P[v * 3 + 1] = y;
            P[v * 3 + 2] = cz + S.dz * s;
            arc += Math.hypot(s - ps, y - py);
            // the roof of the tube straight over the rider
            if (i && u < 0.85 && alpha > 0.3 && Math.abs(j - jSki) <= 1 && (ps - rs) * (s - rs) <= 0) {
              const ry = py + (y - py) * (Math.abs(s - ps) > 1e-4 ? (rs - ps) / (s - ps) : 0);
              if (ry > ski.py + 0.2) roof = Math.min(roof, ry);
            }
            ps = s;
            py = y;
            X[v * 4 + 2] = arc;
            X[v * 4 + 3] = l;
            X[v * 4] = Math.max(collapse, smooth(0.6, 1, u) * (0.3 + 0.4 * r));
            // the root of the sheet, behind the crest, belongs inside the back
            // of the wave: fade it so it never shows as a fin on the back slope
            // (and nothing at its very tip: the shader tears it ragged there)
            X[v * 4 + 1] = i === NP ? 0 : alpha * smooth(0.04, 0.3, u);
            // the rider touching the thrown part of the lip (not the open tube
            // inside it): the sheet is about a metre thick where it hits
            if (j === jSki && u > 0.3 && alpha > 0.3 && H > 0.7) {
              const d = Math.hypot(s - rs, y - (ski.py + 0.45));
              if (d < 1.1) {
                const k = (1 - d / 1.1) * Math.min(1.6, H / SURF.A0) * alpha;
                if (k > hit) {
                  hit = k;
                  land = u > 0.7 && q > 0.6; // the falling end of the lip, coming down on them
                }
              }
            }
          }
          // spray feathering off the lip as it throws (near the camera only)
          if (cam && q < 1.35 && r > 0.25 && H > 0.9 && (j & 1) === 0) {
            const tx = cx + S.dx * p2s;
            const tz = cz + S.dz * p2s;
            const dc = Math.hypot(tx - cam.x, tz - cam.z);
            if (dc < 70) {
              this.featherAcc += 3.2 * H * dt * density * (1 - dc / 70);
              while (this.featherAcc >= 1) {
                this.featherAcc -= 1;
                const rs2 = () => Math.random() * 2 - 1;
                const fw = SURF.c * (0.5 + Math.random() * 0.4);
                this.spray.emit(tx + rs2() * 0.6 * S.nx, p2y + 0.1, tz + rs2() * 0.6 * S.nz,
                  S.dx * fw + rs2() * 0.8, 0.8 + Math.random() * 1.8, S.dz * fw + rs2() * 0.8,
                  0.7 + Math.random() * 0.7, 0.06 + Math.random() * 0.05, 0.35 + Math.random() * 0.45,
                  0.9, 0.6, 0.55, 0.25);
              }
            }
          }
          // where the open lip's edge is coming down: a ragged line of splash
          // and mist (near the camera only), not a straight cut in the water
          // (and drops off it on the way down)
          if (cam && q > 0.06 && q <= 1.4 && H > 0.9) {
            const ex = cx + S.dx * reach;
            const ez = cz + S.dz * reach;
            const dc = Math.hypot(ex - cam.x, ez - cam.z);
            if (dc < 60) {
              const big = Math.min(2.4, 0.35 + 0.16 * H);
              this.landAcc += (16 + 7 * H) * dt * density * (1 - dc / 60) * (0.35 + 0.65 * r);
              while (this.landAcc >= 1) {
                this.landAcc -= 1;
                const rl2 = (Math.random() - 0.5) * (ddMax / NS) * 1.2;
                const rs3 = (Math.random() - 0.5) * 0.12 * Hs;
                const mist = Math.random() < 0.45;
                const fw = SURF.c * (0.85 + Math.random() * 0.35);
                this.spray.emit(ex + S.nx * rl2 + S.dx * rs3, p3y + 0.12 * H * r + 0.05, ez + S.nz * rl2 + S.dz * rs3,
                  S.dx * fw + (Math.random() - 0.5) * 2, (0.6 + Math.random() * 2.4) * (0.7 + 0.5 * big) * r * r, S.dz * fw + (Math.random() - 0.5) * 2,
                  0.35 + Math.random() * 0.5, mist ? 0.3 * big : 0.06 + Math.random() * 0.07, mist ? (0.8 + Math.random() * 0.6) * big : 0.3 + Math.random() * 0.4,
                  1, 0.4, mist ? 0.4 : 0.85, 0.2);
              }
            }
          }
          // the lip lands: explode into spray (only near the rider)
          if (q > 1.35 && q < 1.9 && H > 0.6) {
            const ex = cx + S.dx * reach;
            const ez = cz + S.dz * reach;
            const dist = near(ex, ez);
            roar = Math.max(roar, Math.min(1, H / SURF.A0) * (1 - smooth(25, 170, dist)));
            if (dist < 170) {
              this.sprayAcc += 26 * H * dt * density * (1 - smooth(60, 170, dist));
              while (this.sprayAcc >= 1) {
                this.sprayAcc -= 1;
                const rs = () => Math.random() * 2 - 1;
                const up = 2.5 + Math.random() * 5.5 * (H / SURF.A0);
                const fw = SURF.c * (0.6 + Math.random() * 0.6);
                const big = Math.random() < 0.18;
                this.spray.emit(ex + rs() * 0.8 * S.nx, yEnd + 0.2, ez + rs() * 0.8 * S.nz,
                  S.dx * fw + rs() * 2, up, S.dz * fw + rs() * 2,
                  0.9 + Math.random() * 1.2, big ? 0.22 : 0.08 + Math.random() * 0.07, big ? 1.4 + Math.random() : 0.4 + Math.random() * 0.6,
                  1, big ? 1.1 : 0.45, big ? 0.35 : 0.85, 0.35);
              }
            }
          }
        }
        if (thin) {
          const R = NP + 1;
          for (let j = 1; j < NS; j += 2) {
            for (let v = base + j * R, e = v + R; v < e; v++) {
              for (let c = 0; c < 3; c++) P[v * 3 + c] = (P[(v - R) * 3 + c] + P[(v + R) * 3 + c]) / 2;
              for (let c = 0; c < 4; c++) X[v * 4 + c] = (X[(v - R) * 4 + c] + X[(v + R) * 4 + c]) / 2;
            }
          }
        }
        strip++;
      }
      // whitewater leaves foam trails behind the bore
      const soupHalf = Math.min(w.pd, w.half + 50);
      for (let l = w.lp - soupHalf; l <= w.lp + soupHalf; l += 4) {
        const al = Math.abs(l - w.lp);
        const q = (w.pd - al) / SURF.curl;
        if (q < 1.5) continue;
        const env = 1 - smooth(w.half, w.half + 50, Math.abs(l - w.lc));
        const tl = (w.pd - al) / SURF.vPeel;
        const k = env * Math.exp(-tl / 22) * (w.amp / SURF.A0);
        if (k < 0.05) continue;
        const x = S.cx + S.dx * (w.sc + 2) + S.nx * l;
        const z = S.cz + S.dz * (w.sc + 2) + S.nz * l;
        const dist = near(x, z);
        roar = Math.max(roar, Math.min(1, k) * 0.6 * (1 - smooth(20, 140, dist)));
        if (dist < 140) this.foam.stamp(x + (Math.random() - 0.5) * 3, z + (Math.random() - 0.5) * 3, 1.5 + k, k * dt * 3.5, k * dt * 4);
      }
    }
    this.roar = roar;
    this.lipHit = hit;
    this.roof = roof;
    this.lipLand = land;
    this.lipDir.x = S.dx;
    this.lipDir.z = S.dz;
    // tidy up the strips we did not use this frame
    const used = strip * NS * NP * 6;
    this.geo.setDrawRange(0, used);
    if (strip > 0) {
      this.aPos.clearUpdateRanges();
      this.aAux.clearUpdateRanges();
      this.aPos.addUpdateRange(0, strip * VPS * 3);
      this.aAux.addUpdateRange(0, strip * VPS * 4);
      this.aPos.needsUpdate = true;
      this.aAux.needsUpdate = true;
      this.normals(strip);
    }
    this.mesh.visible = strip > 0;
  }

  // Smooth normals for the first n strips, the same sums three.js's
  // computeVertexNormals does, but not for the strips nobody can see (it went
  // through all 16 every frame, the biggest part of this whole update).
  normals(n) {
    const P = this.pos, N = this.nrm, I = this.idx;
    const nv = n * VPS * 3;
    N.fill(0, 0, nv);
    for (let k = 0, e = n * NS * NP * 6; k < e; k += 3) {
      const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
      const cbx = P[c] - P[b], cby = P[c + 1] - P[b + 1], cbz = P[c + 2] - P[b + 2];
      const abx = P[a] - P[b], aby = P[a + 1] - P[b + 1], abz = P[a + 2] - P[b + 2];
      const x = cby * abz - cbz * aby, y = cbz * abx - cbx * abz, z = cbx * aby - cby * abx;
      N[a] += x; N[a + 1] += y; N[a + 2] += z;
      N[b] += x; N[b + 1] += y; N[b + 2] += z;
      N[c] += x; N[c + 1] += y; N[c + 2] += z;
    }
    for (let v = 0; v < nv; v += 3) {
      const x = N[v], y = N[v + 1], z = N[v + 2];
      const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      N[v] = x * s; N[v + 1] = y * s; N[v + 2] = z * s;
    }
    this.aNrm.clearUpdateRanges();
    this.aNrm.addUpdateRange(0, nv);
    this.aNrm.needsUpdate = true;
  }
}
