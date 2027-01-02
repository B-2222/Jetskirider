// The cooling water. A water-cooled motor pumps the sea round its block and
// spits some of it back over the side through a little hole (the tell-tale):
// an outboard from under its cowl, a jet ski from its flank. It runs all the
// time the motor does, a lazy dribble at idle and a hard squirt on the gas,
// and it is how you know the motor is getting its water.
//
// Looks only: nothing here touches how anything rides. Every stream in the
// game, yours and everyone else's, is one instanced ribbon in one draw. The
// graphics card bends each along the arc the water flies (gravity, and the
// wind of the craft's own speed blowing it back), a smooth rope at the hole
// that breaks into beads on the way down. So it costs next to nothing and
// looks the same on every graphics setting; the splash where it lands is for
// the fuller ones.
//
// A model lists its holes in `telltales`: objects whose own +z points the way
// the water leaves (boatmotors.js, jetski.js).

import * as THREE from 'three';
import { clamp } from './util.js';

const MAX = 48; // streams at once
const SEG = 18; // pieces along each
const REACH = 75; // nobody sees one further off than this (m)
const DRAG = 0.55; // how hard the air slows the water (1/s)

const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();

// a hole at x, y, z on a model, squirting along dx, dy, dz
export function telltaleAt(x, y, z, dx, dy, dz) {
  const o = new THREE.Object3D();
  o.position.set(x, y, z);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dx, dy, dz).normalize());
  return o;
}

export class Telltales {
  // uniforms: the spray's own, so the water is lit the same
  constructor(uniforms) {
    const g = new THREE.InstancedBufferGeometry();
    const pos = [], idx = [];
    for (let i = 0; i <= SEG; i++) pos.push(-1, i / SEG, 0, 1, i / SEG, 0);
    for (let i = 0; i < SEG; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const buf = (n) => new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n).setUsage(THREE.DynamicDrawUsage);
    this.aFrom = buf(4); // the hole, and how long the water is in the air (s)
    this.aOut = buf(4); // how it leaves, over the craft (m/s), and how thick (m)
    this.aCraft = buf(4); // the craft's own way over the water (m/s), and a seed
    g.setAttribute('iFrom', this.aFrom);
    g.setAttribute('iOut', this.aOut);
    g.setAttribute('iCraft', this.aCraft);
    g.instanceCount = 0;
    this.geometry = g;
    this.uTime = { value: 0 };
    this.n = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uNoise: uniforms.uNoise, uLit: uniforms.uLit, uShade: uniforms.uShade, uWater: uniforms.uWater, uSunDir: uniforms.uSunDir, uSunColor: uniforms.uSunColor, uTime: this.uTime },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 iFrom;
        attribute vec4 iOut;
        attribute vec4 iCraft;
        uniform float uTime;
        varying vec3 vAt;  // across (-1..1), along (0..1), when it left the hole
        varying vec2 vK;   // how much of it there is, a seed
        varying vec3 vSide;
        const float K = ${DRAG.toFixed(3)};
        // where the water that left t seconds ago is now, from the hole
        vec3 flight(float t) {
          float a = (1.0 - exp(-K * t)) / K, b = t - a;
          return iOut.xyz * a - vec3(iCraft.x, 0.0, iCraft.z) * b - vec3(0.0, 9.81 / K * b, 0.0);
        }
        void main() {
          float f = position.y, t = f * iFrom.w;
          vec3 p = iFrom.xyz + flight(t);
          vec3 along = flight(t + 0.01) - flight(t);
          vec3 toCam = cameraPosition - p;
          float dist = length(toCam);
          vSide = normalize(cross(along, toCam) + vec3(1e-5, 0.0, 0.0));
          // a real one is thinner than a pencil: never drawn narrower than the
          // screen can show, but fainter for it
          float w = iOut.w * (0.8 + 0.9 * f), least = dist * 0.0013;
          float r = max(w, least);
          vK = vec2(mix(1.0, clamp(w / r, 0.0, 1.0), 0.6) * smoothstep(${REACH.toFixed(1)}, ${(REACH * 0.6).toFixed(1)}, dist), iCraft.w);
          vAt = vec3(position.x, f, uTime - t);
          // (the pump's beat and the wind shake it about as it falls: the
          // shake is in the water, so it travels down with it)
          float s0 = (uTime - t) * 31.0 + iCraft.w * 40.0;
          p += (vSide * sin(s0) + vec3(0.0, 0.7 * sin(s0 * 1.7 + 1.0), 0.0)) * 0.022 * f * f;
          gl_Position = projectionMatrix * viewMatrix * vec4(p + vSide * position.x * r, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoise;
        uniform vec3 uLit;
        uniform vec3 uShade;
        uniform vec3 uWater;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vAt;
        varying vec2 vK;
        varying vec3 vSide;
        void main() {
          // (noise that travels with the water)
          float n = texture2D(uNoise, vec2(vAt.z * 1.9 + vK.y, vK.y * 3.1)).r;
          float m = texture2D(uNoise, vec2(vAt.z * 5.3 + vK.y * 2.0, vAt.x * 0.04 + 0.4)).g;
          float brk = smoothstep(0.22, 0.8, vAt.y);
          // it necks in, then parts into beads
          float x = abs(vAt.x) * (1.0 + brk * (1.1 - 1.5 * m));
          float a = 1.0 - smoothstep(0.55, 1.0, x);
          a *= mix(1.0, smoothstep(0.4, 0.56, n * 0.5 + m * 0.5), brk * 0.92);
          // (and the last of it is gone into the splash)
          a *= vK.x * smoothstep(0.0, 0.03, vAt.y) * (1.0 - 0.75 * smoothstep(0.82, 1.0, vAt.y));
          if (a < 0.02) discard;
          float l = clamp(0.62 + 0.38 * dot(vSide * vAt.x, uSunDir) + 0.25 * (m - 0.5), 0.0, 1.0);
          vec3 col = mix(uShade, uLit, l);
          // clear at the hole, whiter as it breaks up
          col = mix(col, uWater * (0.7 + 0.5 * l), 0.22 * (1.0 - brk) * (1.0 - abs(vAt.x)));
          col += uSunColor * smoothstep(0.62, 0.8, m) * 0.35 * l;
          gl_FragColor = vec4(col, clamp(a * 0.92, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.name = 'telltales';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 19; // (under the spray)
    this.mesh.visible = false;
  }

  begin(dt) {
    this.n = 0;
    this.uTime.value = (this.uTime.value + dt) % 64;
  }

  // One craft's streams, this frame. model: whose holes; st: keeps the little
  // it has to remember (one object per craft); on: its motor is running; rpm
  // 0..1; fed: its intake is in the water; vel: the craft's way; water(x, z):
  // the height of the water; splash: { spray, foam } or null for none.
  feed(model, st, dt, on, rpm, fed, vel, cam, water, splash) {
    const holes = model && model.telltales;
    if (!holes || !holes.length || !water) return;
    // (water already round the block keeps coming a moment: hopping off a
    // chop does not cut it, lifting the motor right out does)
    const want = on ? (fed ? 1 : 0) : 0;
    st.k = (st.k ?? want) + clamp(want - (st.k ?? want), -dt / (on ? 1.6 : 0.35), dt / 0.5);
    st.rpm = (st.rpm ?? rpm) + (rpm - (st.rpm ?? rpm)) * Math.min(1, dt * 5);
    if (st.k < 0.03) return;
    const t = this.uTime.value;
    for (let i = 0; i < holes.length && this.n < MAX; i++) {
      const h = holes[i];
      h.updateWorldMatrix(true, false);
      h.getWorldPosition(_p);
      if (_p.distanceToSquared(cam) > REACH * REACH) return;
      const wy = water(_p.x, _p.z), drop = _p.y - wy;
      if (drop < 0.015) continue; // (the hole is under)
      _d.set(0, 0, 1).applyQuaternion(h.getWorldQuaternion(_q));
      // (the pump pulses: a slow lollop at idle, smooth on the gas)
      const pulse = 1 + (0.11 * (1 - st.rpm) + 0.03) * Math.sin(t * (9 + 26 * st.rpm) + i * 2.1);
      const v = (1.9 + 2.3 * Math.pow(clamp(st.rpm, 0, 1), 0.7)) * (0.35 + 0.65 * st.k) * pulse;
      const ux = _d.x * v, uy = _d.y * v, uz = _d.z * v;
      const T = Math.min((uy + Math.sqrt(uy * uy + 2 * 9.81 * drop)) / 9.81, 1.1);
      const k = this.n++, k4 = k * 4;
      this.aFrom.array.set([_p.x, _p.y, _p.z, T], k4);
      this.aOut.array.set([ux, uy, uz, 0.011 * (0.5 + 0.5 * st.k)], k4);
      this.aCraft.array.set([vel.x, 0, vel.z, (i * 0.37 + (st.seed ?? (st.seed = Math.random()))) % 1], k4);
      if (splash && st.k > 0.3) {
        // where it lands
        const a = (1 - Math.exp(-DRAG * T)) / DRAG, b = T - a;
        const x = _p.x + ux * a - vel.x * b, z = _p.z + uz * a - vel.z * b;
        st.a = (st.a || 0) + 26 * dt;
        while (st.a >= 1) {
          st.a -= 1;
          const s = Math.random() * 6.283, r = 0.25 + 0.5 * Math.random();
          splash.spray.emit(x, wy + 0.015, z, Math.cos(s) * r, 0.5 + 0.8 * Math.random(), Math.sin(s) * r, 0.16 + 0.14 * Math.random(), 0.016, 0.045, 1, 0.4, 0.75, 0);
        }
        splash.foam.stamp(x, z, 0.16, dt * 0.9, dt * 0.5);
      }
    }
  }

  end() {
    const n = this.n;
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    for (const b of [this.aFrom, this.aOut, this.aCraft]) {
      b.clearUpdateRanges();
      b.addUpdateRange(0, n * 4);
      b.needsUpdate = true;
    }
  }
}
