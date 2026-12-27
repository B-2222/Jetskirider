// What a 4WD throws up: dust off sand and tracks (pale on the white sand,
// orange on the clay), clods of mud out of the bog, and water off the tyres
// and bow wave when fording. A dirt bike on the gas throws a roost of dirt
// up off its back tyre as well, and kicks clods out when it lands. Dust is its own soft particle cloud (it hangs
// and drifts); water goes into the game's spray so it lands and foams like
// everything else.

import * as THREE from 'three';
import { clamp } from './util.js';
import { HARD } from './carphysics.js';

const SMOKE = [0.84, 0.84, 0.86]; // burnt rubber

const TINT = {
  sand: [0.86, 0.82, 0.72],
  beach: [0.8, 0.76, 0.66],
  track: [0.78, 0.71, 0.6],
  heath: [0.62, 0.58, 0.46],
  clay: [0.82, 0.5, 0.3],
  mud: [0.3, 0.22, 0.15],
  bank: [0.55, 0.48, 0.36],
  dirt: [0.62, 0.54, 0.42],
  rock: [0.7, 0.66, 0.58],
};
// how readily each surface lifts
const LIFT = { sand: 1, beach: 0.45, track: 1.15, heath: 0.6, clay: 0.9, mud: 0, dirt: 0.8, rock: 0.15, bank: 0.2, seal: 0, ramp: 0, air: 0 };

class Cloud {
  constructor(max) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.c = new Float32Array(max * 3);
    this.d = new Float32Array(max * 4); // age, life, size, gravity (below 0: hot smoke, it rises)
    this.seed = new Float32Array(max); // (smoke: the shape of its billows)
    this.windX = 1.3; // a light breeze the smoke drifts off on
    this.windZ = 0.7;
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aDat = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('color', this.aCol);
    g.setAttribute('aDat', this.aDat);
    g.setDrawRange(0, 0);
    this.uniforms = { uLight: { value: 1 }, uScale: { value: 600 } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 color;
        attribute vec3 aDat; // size, alpha, seed (above 0 smoke, below 0 dust, 0 a clod)
        uniform float uScale;
        varying vec3 vCol;
        varying float vA;
        varying float vS;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aDat.x * uScale / -mv.z, 1.0, 256.0);
          // (a puff is a flat card facing you, and half of it hangs below the
          // ground: sorted as if it were a little nearer, the ground doesn't
          // slice it off in a straight line)
          vec4 nr = projectionMatrix * (mv + vec4(0.0, 0.0, min(aDat.x * 0.9, -mv.z * 0.4), 0.0));
          if (-mv.z > 0.5 && nr.w > 0.0) gl_Position.z = nr.z / nr.w * gl_Position.w;
          vCol = color;
          vA = aDat.y;
          vS = aDat.z;
          // (dust and smoke right at the lens fade, so a camera sat in the
          // cloud is in a haze, not behind a wall; clods don't)
          if (aDat.x > 0.5) vA *= smoothstep(0.8, 4.5, -mv.z);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLight;
        varying vec3 vCol;
        varying float vA;
        varying float vS;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float r = dot(q, q);
          if (r > 1.0) discard;
          float a = vA * (1.0 - r) * (1.0 - r);
          if (vS > 0.0) {
            // smoke: lumpy billows, not a smooth ball
            vec2 p = q * 2.4 + vS * 17.0;
            float l = sin(p.x) * sin(p.y * 1.3 + 1.7) + 0.6 * sin(p.x * 2.1 - p.y * 1.7 + vS * 5.0);
            a *= clamp(0.6 + 0.35 * l, 0.12, 1.0);
          } else if (vS < 0.0) {
            // dust: the same, finer and softer, each puff turned its own way
            float an = vS * 40.0, cs = cos(an), sn = sin(an);
            vec2 p = mat2(cs, sn, -sn, cs) * q * 2.9 - vS * 23.0;
            float l = sin(p.x + 0.7 * sin(p.y * 1.4)) * sin(p.y * 1.2 + 0.9) + 0.5 * sin(p.x * 2.3 + p.y * 1.9 - vS * 9.0);
            a *= clamp(0.74 + 0.5 * l, 0.1, 1.25);
          }
          gl_FragColor = vec4(vCol * uLight, a);
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  emit(x, y, z, vx, vy, vz, size, life, col, grav = 0) {
    let i = this.n;
    if (i >= this.max) i = (Math.random() * this.max) | 0;
    else this.n++;
    this.p[i * 3] = x;
    this.p[i * 3 + 1] = y;
    this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx;
    this.v[i * 3 + 1] = vy;
    this.v[i * 3 + 2] = vz;
    const s = 0.85 + Math.random() * 0.3;
    this.c[i * 3] = col[0] * s;
    this.c[i * 3 + 1] = col[1] * s;
    this.c[i * 3 + 2] = col[2] * s;
    this.d[i * 4] = 0;
    this.d[i * 4 + 1] = life;
    this.d[i * 4 + 2] = size;
    this.d[i * 4 + 3] = grav;
    this.seed[i] = grav < 0 ? 0.05 + Math.random() : grav > 0 ? 0 : -0.05 - Math.random();
  }

  update(dt, groundAt) {
    const p = this.p, v = this.v, d = this.d;
    let n = this.n;
    for (let i = 0; i < n; i++) {
      d[i * 4] += dt;
      if (d[i * 4] >= d[i * 4 + 1]) {
        // swap the last one in
        n--;
        for (let k = 0; k < 3; k++) {
          p[i * 3 + k] = p[n * 3 + k];
          v[i * 3 + k] = v[n * 3 + k];
          this.c[i * 3 + k] = this.c[n * 3 + k];
        }
        for (let k = 0; k < 4; k++) d[i * 4 + k] = d[n * 4 + k];
        this.seed[i] = this.seed[n];
        i--;
        continue;
      }
      const g = d[i * 4 + 3];
      if (g < 0) {
        // smoke: thrown off the tyre, it slows into the breeze and drifts
        // off on it, rising while it is still hot
        const k = Math.exp(-1.1 * dt), t = d[i * 4] / d[i * 4 + 1];
        v[i * 3] = this.windX + (v[i * 3] - this.windX) * k;
        v[i * 3 + 2] = this.windZ + (v[i * 3 + 2] - this.windZ) * k;
        v[i * 3 + 1] = v[i * 3 + 1] * k - g * 9.81 * (1 - t) * dt;
        p[i * 3] += v[i * 3] * dt;
        p[i * 3 + 1] += v[i * 3 + 1] * dt;
        p[i * 3 + 2] += v[i * 3 + 2] * dt;
        continue;
      }
      // dust slows fast and drifts up a touch; clods fly and fall
      const drag = g > 0 ? 0.4 : 1.8;
      const k = Math.exp(-drag * dt);
      v[i * 3] *= k;
      v[i * 3 + 2] *= k;
      v[i * 3 + 1] = v[i * 3 + 1] * k + (g > 0 ? -9.81 * g : 0.25) * dt;
      p[i * 3] += v[i * 3] * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += v[i * 3 + 2] * dt;
      if (g > 0 && groundAt) {
        const gy = groundAt(p[i * 3], p[i * 3 + 2]);
        if (p[i * 3 + 1] < gy) {
          p[i * 3 + 1] = gy;
          v[i * 3] = v[i * 3 + 1] = v[i * 3 + 2] = 0;
          d[i * 4 + 3] = 0.0001; // (rests where it lands)
        }
      }
    }
    this.n = n;
    const P = this.aPos.array, C = this.aCol.array, D = this.aDat.array;
    for (let i = 0; i < n; i++) {
      const t = d[i * 4] / d[i * 4 + 1];
      P[i * 3] = p[i * 3];
      P[i * 3 + 1] = p[i * 3 + 1];
      P[i * 3 + 2] = p[i * 3 + 2];
      C[i * 3] = this.c[i * 3];
      C[i * 3 + 1] = this.c[i * 3 + 1];
      C[i * 3 + 2] = this.c[i * 3 + 2];
      const clod = d[i * 4 + 3] > 0, smoke = d[i * 4 + 3] < 0;
      // (smoke starts as a small puff off the tread and swells as it spreads,
      // thinning as it goes)
      D[i * 3] = d[i * 4 + 2] * (clod ? 1 : smoke ? 0.35 + 2.4 * Math.sqrt(t) : 0.6 + 1.6 * Math.sqrt(t));
      D[i * 3 + 1] = clod ? 0.95 * (1 - t * t) : smoke ? 0.34 * Math.min(1, t * 10) * Math.pow(1 - t, 1.6) : 0.42 * Math.min(1, t * 8) * (1 - t);
      D[i * 3 + 2] = this.seed[i];
    }
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aDat.needsUpdate = true;
    this.points.geometry.setDrawRange(0, n);
  }

  clear() {
    this.n = 0;
    this.points.geometry.setDrawRange(0, 0);
  }
}

export class CarEffects {
  constructor(scene, spray, foam, density = 1) {
    this.cloud = new Cloud(density < 1 ? 1400 : 2600);
    scene.add(this.cloud.points);
    this.spray = spray;
    this.foam = foam;
    this.density = density;
    this.acc = [0, 0, 0, 0];
    this.roostAcc = 0;
    this.smokeAcc = [0, 0, 0, 0];
    this.sprayLevel = 0;
    this.impactFlag = 0;
    this.smallImpact = 0;
    this.rooster = 0;
    this.jetOut = 0;
    this.washAmt = 0;
    this.lastVy = 0;
  }

  // the local car, from its physics
  update(dt, car, world, light = 1) {
    const T = car.tele;
    const C = car.spec.car;
    this.cloud.uniforms.uLight.value = 0.25 + 0.75 * light;
    let wet = 0;
    // (a dirt bike has two wheels, each its own size)
    for (let i = 0; i < car.wheels.length; i++) {
      const w = car.wheels[i];
      if (!w.contact) continue;
      const vs = w.om * (w.R || C.R); // tread speed
      const v = Math.abs(T.u);
      const slip = Math.abs(vs - T.u);
      this.wheel(dt, i, w, w.cx, w.cy, w.cz, car.vx, car.vz, v, slip, vs, car.fhx, car.fhz, w.surf, w.water);
      this.smoke(dt, i, w, car, vs);
      if (C.bike && i === 1) this.roost(dt, w, car, vs);
      if (w.water > 0.05) wet = Math.max(wet, w.water);
    }
    // the bow wave and wash off the bull bar when you drive into deep water
    const sp = T.speed;
    this.sprayLevel = wet * clamp(sp / 6, 0, 1);
    if (wet > 0.3 && sp > 1.5) {
      const n = Math.round(clamp(sp * wet * 3, 0, 26) * this.density * dt * 60);
      const fx = car.fhx, fz = car.fhz;
      for (let k = 0; k < n; k++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const along = (C.bike ? C.a + 0.3 : 2.3) + Math.random() * 0.4;
        const x = car.px + fx * along - fz * side * (0.4 + Math.random() * 0.6);
        const z = car.pz + fz * along + fx * side * (0.4 + Math.random() * 0.6);
        const wl = world.carWater(x, z, car.time);
        const out = sp * (0.25 + Math.random() * 0.3);
        this.spray.emit(x, wl + 0.05, z, fx * sp * 0.7 - fz * side * out, 1.2 + sp * 0.35 * Math.random(), fz * sp * 0.7 + fx * side * out, 0.7 + Math.random() * 0.6, 0.06, 0.25, 1, 0.5, 0.85, 0.4);
      }
      if (this.foam && Math.random() < dt * 20) this.foam.stamp(car.px + fx * 2.4, car.pz + fz * 2.4, 1.4, 0.8, 0.5);
    }
    // a hard landing: the thump for the camera and the pad
    const im = Math.max(0, -this.lastVy) * (T.ground > 0.4 ? 1 : 0);
    if (im > 3 && this.wasAir) {
      this.impactFlag = im;
      this.slam(car, world, im);
    }
    this.wasAir = T.ground < 0.1;
    this.lastVy = car.vy;
    this.cloud.update(dt, (x, z) => world.carGround(x, z, this._g || (this._g = {})).h);
  }

  // one tyre: dust off dry ground, clods out of mud, water off the tread
  wheel(dt, i, w, x, y, z, vx, vz, v, slip, vs, fx, fz, surf, water) {
    const lift = (LIFT[surf] ?? 0.5) * (water > 0.05 ? 0 : 1);
    const tint = TINT[surf] || TINT.dirt;
    // dust: rolling raises some, spinning raises lots
    const rate = lift * (v * 0.9 + slip * 3.2) * this.density;
    this.acc[i] += rate * dt;
    while (this.acc[i] > 1) {
      this.acc[i] -= 1;
      const back = -Math.sign(vs || 1);
      const k = 0.25 + Math.random() * 0.5;
      this.cloud.emit(x + (Math.random() - 0.5) * 0.4, y + 0.15 + Math.random() * 0.3, z + (Math.random() - 0.5) * 0.4, vx * 0.35 + fx * back * slip * k + (Math.random() - 0.5) * 1.5, 0.4 + Math.random() * 1.2 + slip * 0.15, vz * 0.35 + fz * back * slip * k + (Math.random() - 0.5) * 1.5, 1.1 + Math.random() * 1.4 + v * 0.05, 2.2 + Math.random() * 2.5, tint);
    }
    // mud: wheelspin flings it up and back off the tread
    if (surf === 'mud' && water < 0.6) {
      const n = Math.min(6, Math.round((slip * 1.6 + v * 0.2) * dt * 30 * this.density));
      for (let k = 0; k < n; k++) {
        const back = -Math.sign(vs || 1);
        const s = Math.abs(vs) * (0.4 + Math.random() * 0.5);
        this.cloud.emit(x, y + 0.25, z, vx + fx * back * s + (Math.random() - 0.5) * 2, 1.5 + Math.random() * 3 + s * 0.3, vz + fz * back * s + (Math.random() - 0.5) * 2, 0.09 + Math.random() * 0.1, 1.2 + Math.random(), TINT.mud, 1);
      }
    }
    // water: the tread throws a fan of it, more when spinning
    if (water > 0.05 && (v > 0.8 || slip > 1)) {
      const n = Math.min(10, Math.round((v * 0.6 + slip * 1.2) * Math.min(1, water * 2) * dt * 40 * this.density));
      for (let k = 0; k < n; k++) {
        const back = -Math.sign(vs || 1);
        const s = Math.abs(vs) * (0.3 + Math.random() * 0.4);
        this.spray.emit(x, y + 0.35, z, vx * 0.6 + fx * back * s + (Math.random() - 0.5) * 1.5, 1 + Math.random() * 2.5, vz * 0.6 + fz * back * s + (Math.random() - 0.5) * 1.5, 0.6 + Math.random() * 0.5, 0.05, 0.18, 1, 0.4, 0.8, 0.3);
      }
    }
  }

  // a dirt bike's roost: the knobs of the back tyre, driving hard on loose
  // ground, dig it out and throw it up and back in a tail of clods (the
  // harder it's spinning, the more and the higher)
  roost(dt, w, car, vs) {
    const lift = (LIFT[w.surf] ?? 0.5) * (w.water > 0.05 ? 0 : 1);
    if (lift <= 0 || w.surf === 'mud') return; // (mud flies already)
    const T = car.tele;
    const spin = Math.max(0, vs - Math.max(0, T.u)); // (driving, not braking)
    // (and leant over on the gas out of a corner it sprays it off the side knobs)
    const pw = (T.power || 0) * Math.min(1, Math.abs(vs) / 8);
    const amt = clamp(spin * 0.5 + pw * (0.5 + Math.abs(T.slip || 0) * 1.5) - 0.1, 0, 2.6);
    if (amt <= 0) return;
    this.roostAcc = Math.min(12, this.roostAcc + lift * amt * 95 * this.density * dt);
    const tint = TINT[w.surf] || TINT.dirt;
    // (dug out from under the top: darker and browner than the dust it raises)
    const dark = this._dk || (this._dk = [0, 0, 0]);
    dark[0] = tint[0] * 0.5;
    dark[1] = tint[1] * 0.43;
    dark[2] = tint[2] * 0.36;
    const fx = car.fhx, fz = car.fhz;
    while (this.roostAcc > 1) {
      this.roostAcc -= 1;
      const s = Math.max(3, Math.abs(vs)) * (0.2 + Math.random() * 0.32);
      const side = (Math.random() - 0.5) * (0.7 + s * 0.1);
      this.cloud.emit(
        w.cx - fx * 0.12 + (Math.random() - 0.5) * 0.1, w.cy + 0.06, w.cz - fz * 0.12 + (Math.random() - 0.5) * 0.1,
        car.vx * 0.3 - fx * s * 0.5 - fz * side, 0.8 + s * (0.45 + Math.random() * 0.5), car.vz * 0.3 - fz * s * 0.5 + fx * side,
        0.045 + Math.random() * 0.065, 0.8 + Math.random() * 0.8, dark, 1);
    }
  }

  // tyre smoke: a tyre sliding or spinning on bitumen or rock (a burnout, a
  // powerslide, locking up) cooks the rubber; the faster it slides the more
  // it pours off, rolling up and drifting behind
  smoke(dt, i, w, car, vs) {
    const hard = (HARD[w.surf] || 0) * (w.water > 0.05 ? 0 : 1);
    const sv = w.sliding ? w.slideV || 0 : 0;
    if (!hard || sv < 1.5) {
      this.smokeAcc[i] = 0;
      return;
    }
    this.smokeAcc[i] += hard * clamp((sv - 1.5) / 5, 0, 1.6) * 45 * this.density * dt;
    while (this.smokeAcc[i] > 1) {
      this.smokeAcc[i] -= 1;
      const r = () => Math.random() - 0.5;
      // flung back off the tread (a spinning tyre throws it out behind it),
      // low along the ground, then it billows up and drifts away
      const back = -Math.sign(vs || 1) * Math.min(6, Math.abs(vs) * 0.4) * (0.6 + Math.random() * 0.6);
      this.cloud.emit(w.cx + r() * 0.4, w.cy + 0.12 + Math.random() * 0.2, w.cz + r() * 0.4,
        car.vx * 0.3 + car.fhx * back + r() * 2.2, 0.3 + Math.random() * 0.8, car.vz * 0.3 + car.fhz * back + r() * 2.2,
        1.0 + Math.random() * 0.8, 2.8 + Math.random() * 2.4, SMOKE, -0.04 - Math.random() * 0.03);
    }
  }

  // a body hitting the dirt (a rider thrown off a bike): a small puff of
  // whatever the ground is
  puff(x, y, z, kind, n, sp) {
    const tint = TINT[kind] || TINT.dirt;
    if ((LIFT[kind] ?? 0.5) <= 0) return;
    n = Math.round(n * this.density);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, s = 0.4 + Math.random() * (0.8 + sp * 0.12);
      this.cloud.emit(x + Math.cos(a) * 0.3, y + 0.15, z + Math.sin(a) * 0.3, Math.cos(a) * s, 0.3 + Math.random() * 0.8, Math.sin(a) * s, 1 + Math.random() * 1.2, 0.8 + Math.random(), tint);
    }
  }

  // landing hard on sand: a puff all round
  slam(car, world, im) {
    const g = world.carGround(car.px, car.pz, this._g || (this._g = {}));
    const tint = TINT[g.kind] || TINT.dirt;
    if ((LIFT[g.kind] ?? 0.5) <= 0) return;
    const bike = !!car.spec.car.bike;
    const n = Math.round(Math.min(60, im * 6) * this.density);
    const r = bike ? 0.7 : 1.4;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * im * 0.5;
      this.cloud.emit(car.px + Math.cos(a) * r, g.h + 0.2, car.pz + Math.sin(a) * r, Math.cos(a) * s, 0.5 + Math.random(), Math.sin(a) * s, 1.5 + Math.random() * 2, 2 + Math.random() * 2, tint);
    }
    // (a bike coming down off a jump: its tyres punch into the dirt and
    // kick clods of it out to the sides and on ahead)
    if (bike && im > 4.5 && g.kind !== 'mud') {
      const dark = [tint[0] * 0.5, tint[1] * 0.43, tint[2] * 0.36];
      const m = Math.round(Math.min(34, (im - 3) * 4) * this.density);
      for (let k = 0; k < m; k++) {
        const w = car.wheels[k & 1];
        const a = Math.random() * Math.PI * 2, s = 1.2 + Math.random() * im * 0.4;
        this.cloud.emit(w.cx, g.h + 0.08, w.cz, car.vx * 0.45 + Math.cos(a) * s, 1 + Math.random() * (1.5 + im * 0.22), car.vz * 0.45 + Math.sin(a) * s, 0.04 + Math.random() * 0.06, 0.8 + Math.random() * 0.7, dark, 1);
      }
    }
  }

  // someone else's 4WD: dust behind it from how fast it's going
  remote(dt, key, x, y, z, vx, vz, kind, budget = 1) {
    const v = Math.hypot(vx, vz);
    const lift = LIFT[kind] ?? 0.5;
    if (lift <= 0 || v < 1) return;
    const acc = (this.racc || (this.racc = new Map()));
    let a = (acc.get(key) || 0) + lift * v * 1.2 * dt * budget * this.density;
    const tint = TINT[kind] || TINT.dirt;
    while (a > 1) {
      a -= 1;
      const side = Math.random() < 0.5 ? -0.8 : 0.8;
      const hx = vx / v, hz = vz / v;
      this.cloud.emit(x - hx * 1.6 - hz * side, y - 0.6, z - hz * 1.6 + hx * side, vx * 0.3 + (Math.random() - 0.5) * 1.5, 0.4 + Math.random(), vz * 0.3 + (Math.random() - 0.5) * 1.5, 1.2 + Math.random() * 1.4 + v * 0.05, 2.2 + Math.random() * 2.5, tint);
    }
    acc.set(key, a);
  }

  // (not driving: just let the dust that's up settle)
  settle(dt, world) {
    if (this.cloud.n) this.cloud.update(dt, (x, z) => world.carGround(x, z, this._g || (this._g = {})).h);
  }

  clear() {
    this.cloud.clear();
  }
}
