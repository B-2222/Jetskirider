// THE ROOST: what a dirt bike's back tyre throws. Two things drawn together:
// clods (little lumps of dirt, real shapes that tumble, catch the sun, land,
// bounce once and lie there for a moment) and the spray between them (fine
// dirt, drawn as streaks of grit that thin out as they spread). The dust it
// raises is the 4WDs' own soft cloud (careffects.js).
//
// Nothing here asks the land for its height while the dirt is flying: each
// piece carries the slope it was thrown off and comes down on that, with one
// look at the real ground as it lands (a lip, the far side of a jump).

import * as THREE from 'three';

const G = 9.81;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _ax = new THREE.Vector3();
const _c = new THREE.Color();

// a lump of dirt: a 20-sided ball knocked out of shape
function clodGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 0);
  const p = g.getAttribute('position');
  const h = (x, y, z) => {
    const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // (the same corner moves the same way on every face that shares it)
    const k = 0.62 + 0.6 * h(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50));
    p.setXYZ(i, x * k, y * k * 0.8, z * k);
  }
  g.computeVertexNormals();
  return g;
}

class Clods {
  constructor(max) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.ax = new Float32Array(max * 3); // the axis it tumbles about
    this.d = new Float32Array(max * 8); // age, life, size, angle, spin, bounces left (below 0: lying still), plane h0, squash
    this.pl = new Float32Array(max * 4); // the ground it expects: x0, z0, slope x, slope z
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, flatShading: true });
    this.mesh = new THREE.InstancedMesh(clodGeometry(), mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, _c.setRGB(0.1, 0.07, 0.04));
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }

  // col: linear r, g, b; (h0, gx, gz): the ground under where it was thrown from
  emit(x, y, z, vx, vy, vz, size, life, col, h0, gx, gz) {
    let i = this.n;
    if (i >= this.max) i = (Math.random() * this.max) | 0;
    else this.n++;
    const p = this.p, v = this.v, d = this.d, a = this.ax, pl = this.pl;
    p[i * 3] = x;
    p[i * 3 + 1] = y;
    p[i * 3 + 2] = z;
    v[i * 3] = vx;
    v[i * 3 + 1] = vy;
    v[i * 3 + 2] = vz;
    let ax = Math.random() - 0.5, ay = Math.random() - 0.5, az = Math.random() - 0.5;
    const al = 1 / (Math.hypot(ax, ay, az) || 1);
    a[i * 3] = ax * al;
    a[i * 3 + 1] = ay * al;
    a[i * 3 + 2] = az * al;
    d[i * 8] = 0;
    d[i * 8 + 1] = life;
    d[i * 8 + 2] = size;
    d[i * 8 + 3] = Math.random() * 6.28;
    d[i * 8 + 4] = (Math.random() - 0.5) * 34;
    d[i * 8 + 5] = 1;
    d[i * 8 + 6] = h0;
    d[i * 8 + 7] = 0.7 + Math.random() * 0.6;
    pl[i * 4] = x;
    pl[i * 4 + 1] = z;
    pl[i * 4 + 2] = gx;
    pl[i * 4 + 3] = gz;
    const k = 0.8 + Math.random() * 0.4;
    this.mesh.setColorAt(i, _c.setRGB(col[0] * k, col[1] * k, col[2] * k));
    this.colDirty = true;
  }

  update(dt, groundAt) {
    const p = this.p, v = this.v, d = this.d, a = this.ax, pl = this.pl;
    let n = this.n;
    const mesh = this.mesh;
    for (let i = 0; i < n; i++) {
      d[i * 8] += dt;
      if (d[i * 8] >= d[i * 8 + 1]) {
        // (the last one takes its place)
        n--;
        if (i < n) {
          for (let k = 0; k < 3; k++) {
            p[i * 3 + k] = p[n * 3 + k];
            v[i * 3 + k] = v[n * 3 + k];
            a[i * 3 + k] = a[n * 3 + k];
          }
          for (let k = 0; k < 8; k++) d[i * 8 + k] = d[n * 8 + k];
          for (let k = 0; k < 4; k++) pl[i * 4 + k] = pl[n * 4 + k];
          mesh.getColorAt(n, _c);
          mesh.setColorAt(i, _c);
          this.colDirty = true;
        }
        i--;
        continue;
      }
      if (d[i * 8 + 5] >= 0) {
        const k = Math.exp(-0.22 * dt);
        v[i * 3] *= k;
        v[i * 3 + 2] *= k;
        v[i * 3 + 1] = v[i * 3 + 1] * k - G * dt;
        p[i * 3] += v[i * 3] * dt;
        p[i * 3 + 1] += v[i * 3 + 1] * dt;
        p[i * 3 + 2] += v[i * 3 + 2] * dt;
        d[i * 8 + 3] += d[i * 8 + 4] * dt;
        if (v[i * 3 + 1] < 0) {
          const hp = d[i * 8 + 6] + (p[i * 3] - pl[i * 4]) * pl[i * 4 + 2] + (p[i * 3 + 2] - pl[i * 4 + 1]) * pl[i * 4 + 3];
          if (p[i * 3 + 1] < hp) {
            // (where the slope it left says the ground is: now look)
            const gh = groundAt ? groundAt(p[i * 3], p[i * 3 + 2]) : hp;
            if (p[i * 3 + 1] > gh + 0.12) {
              // (it's flown past the lip: on down to the ground that's there)
              d[i * 8 + 6] = gh;
              pl[i * 4] = p[i * 3];
              pl[i * 4 + 1] = p[i * 3 + 2];
              pl[i * 4 + 2] = pl[i * 4 + 3] = 0;
            } else {
              p[i * 3 + 1] = gh;
              const sp = Math.hypot(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
              if (d[i * 8 + 5] > 0 && sp > 2.2) {
                // one skip, most of the go knocked out of it
                d[i * 8 + 5] = 0;
                v[i * 3 + 1] = -v[i * 3 + 1] * (0.16 + Math.random() * 0.16);
                v[i * 3] *= 0.45;
                v[i * 3 + 2] *= 0.45;
                d[i * 8 + 4] *= 0.5;
                d[i * 8 + 6] = gh;
                pl[i * 4] = p[i * 3];
                pl[i * 4 + 1] = p[i * 3 + 2];
              } else {
                d[i * 8 + 5] = -1;
                v[i * 3] = v[i * 3 + 1] = v[i * 3 + 2] = 0;
                // (it lies there a moment, then it's part of the track again)
                d[i * 8 + 1] = Math.min(d[i * 8 + 1], d[i * 8] + 0.5 + Math.random() * 0.9);
              }
            }
          }
        }
      }
      const left = d[i * 8 + 1] - d[i * 8];
      const s = d[i * 8 + 2] * Math.min(1, left / 0.3) * Math.min(1, 0.4 + d[i * 8] * 12);
      _ax.set(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
      _q.setFromAxisAngle(_ax, d[i * 8 + 3]);
      _p.set(p[i * 3], p[i * 3 + 1] + (d[i * 8 + 5] < 0 ? s * 0.3 : 0), p[i * 3 + 2]);
      _s.set(s, s * d[i * 8 + 7], s * (1.7 - d[i * 8 + 7]));
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    this.n = n;
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (this.colDirty && mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
      this.colDirty = false;
    }
  }

  clear() {
    this.n = 0;
    this.mesh.count = 0;
  }
}

// the fine dirt: a card of grit for every handful thrown, stretched along
// the way it's flying
class Spray {
  constructor(max) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.d = new Float32Array(max * 6); // age, life, size, seed, alpha, floor (the height it dies at)
    this.c = new Float32Array(max * 3);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const dyn = (n) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
    this.aPos = dyn(3);
    this.aVel = dyn(4);
    this.aDat = dyn(3);
    this.aCol = dyn(3);
    g.setAttribute('iPos', this.aPos);
    g.setAttribute('iVel', this.aVel);
    g.setAttribute('iDat', this.aDat);
    g.setAttribute('iCol', this.aCol);
    g.instanceCount = 0;
    this.geo = g;
    this.uniforms = { uLight: { value: 1 } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec3 iPos;
        attribute vec4 iVel; // which way it's flying, and its size
        attribute vec3 iDat; // age (0..1), seed, alpha
        attribute vec3 iCol;
        varying vec2 vQ;
        varying vec3 vDat;
        varying vec3 vCol;
        void main() {
          vec4 mv = viewMatrix * vec4(iPos, 1.0);
          vec3 vv = (viewMatrix * vec4(iVel.xyz, 0.0)).xyz;
          float sp = length(vv.xy);
          vec2 ax = sp > 0.05 ? vv.xy / sp : vec2(0.0, 1.0);
          vec2 pr = vec2(-ax.y, ax.x);
          // (thrown as a tight handful, it opens out as it flies)
          float size = iVel.w * (0.45 + 1.5 * iDat.x);
          float len = size * (1.0 + min(2.6, sp * 0.3));
          mv.xy += ax * position.y * len + pr * position.x * size;
          gl_Position = projectionMatrix * mv;
          vQ = position.xy;
          vDat = iDat;
          vCol = iCol;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLight;
        varying vec2 vQ;
        varying vec3 vDat;
        varying vec3 vCol;
        float h21(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        // a field of specks: one in each cell, some bigger, some missing
        float grit(vec2 p, float gone, out float rnd) {
          vec2 ip = floor(p), fp = fract(p) - 0.5;
          rnd = h21(ip);
          vec2 jit = (vec2(h21(ip + 3.1), h21(ip + 7.7)) - 0.5) * 0.55;
          float rad = 0.1 + 0.26 * rnd * rnd;
          // (lumps, not discs: each one squashed its own way)
          vec2 q = fp - jit;
          q.x *= 0.7 + 0.9 * h21(ip + 5.3);
          return (1.0 - smoothstep(rad * 0.5, rad, length(q))) * step(gone, h21(ip + 11.3));
        }
        void main() {
          float r = dot(vQ, vQ);
          if (r > 1.0) discard;
          float t = vDat.x;
          float r1, r2;
          vec2 p = vQ * (4.6 + 2.0 * fract(vDat.y * 7.31)) + vDat.y * 37.0;
          // (the specks drop out one by one as the handful thins)
          float a = grit(p, t * 0.8, r1);
          a = max(a, 0.9 * grit(p * 2.1 + 5.7, 0.1 + t * 0.75, r2));
          a = max(a, 0.8 * grit(p * 4.3 + 1.9, 0.3 + t * 0.7, r2));
          // and the fines between them, gone almost at once
          float haze = (1.0 - r) * (1.0 - r) * 0.2 * (1.0 - smoothstep(0.0, 0.4, t));
          float edge = 1.0 - r * r;
          a = max(a * edge, haze) * vDat.z * (1.0 - smoothstep(0.6, 1.0, t));
          if (a < 0.03) discard;
          gl_FragColor = vec4(vCol * (0.7 + 0.5 * r1) * uLight, a);
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  emit(x, y, z, vx, vy, vz, size, life, col, floor) {
    let i = this.n;
    if (i >= this.max) i = (Math.random() * this.max) | 0;
    else this.n++;
    this.p[i * 3] = x;
    this.p[i * 3 + 1] = y;
    this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx;
    this.v[i * 3 + 1] = vy;
    this.v[i * 3 + 2] = vz;
    const d = this.d;
    d[i * 6] = 0;
    d[i * 6 + 1] = life;
    d[i * 6 + 2] = size;
    d[i * 6 + 3] = Math.random();
    d[i * 6 + 4] = 0.75 + Math.random() * 0.25;
    d[i * 6 + 5] = floor;
    const k = 0.85 + Math.random() * 0.3;
    this.c[i * 3] = col[0] * k;
    this.c[i * 3 + 1] = col[1] * k;
    this.c[i * 3 + 2] = col[2] * k;
  }

  update(dt) {
    const p = this.p, v = this.v, d = this.d, c = this.c;
    let n = this.n;
    for (let i = 0; i < n; i++) {
      d[i * 6] += dt;
      if (d[i * 6] >= d[i * 6 + 1] || p[i * 3 + 1] < d[i * 6 + 5]) {
        n--;
        if (i < n) {
          for (let k = 0; k < 3; k++) {
            p[i * 3 + k] = p[n * 3 + k];
            v[i * 3 + k] = v[n * 3 + k];
            c[i * 3 + k] = c[n * 3 + k];
          }
          for (let k = 0; k < 6; k++) d[i * 6 + k] = d[n * 6 + k];
        }
        i--;
        continue;
      }
      // (fine stuff: the air slows it, and it falls a little softer than a clod)
      const k = Math.exp(-1.25 * dt);
      v[i * 3] *= k;
      v[i * 3 + 2] *= k;
      v[i * 3 + 1] = v[i * 3 + 1] * k - G * 0.85 * dt;
      p[i * 3] += v[i * 3] * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += v[i * 3 + 2] * dt;
    }
    this.n = n;
    const P = this.aPos.array, V = this.aVel.array, D = this.aDat.array, C = this.aCol.array;
    for (let i = 0; i < n; i++) {
      P[i * 3] = p[i * 3];
      P[i * 3 + 1] = p[i * 3 + 1];
      P[i * 3 + 2] = p[i * 3 + 2];
      V[i * 4] = v[i * 3];
      V[i * 4 + 1] = v[i * 3 + 1];
      V[i * 4 + 2] = v[i * 3 + 2];
      V[i * 4 + 3] = d[i * 6 + 2];
      D[i * 3] = d[i * 6] / d[i * 6 + 1];
      D[i * 3 + 1] = d[i * 6 + 3];
      D[i * 3 + 2] = d[i * 6 + 4];
      C[i * 3] = c[i * 3];
      C[i * 3 + 1] = c[i * 3 + 1];
      C[i * 3 + 2] = c[i * 3 + 2];
    }
    this.aPos.needsUpdate = this.aVel.needsUpdate = this.aDat.needsUpdate = this.aCol.needsUpdate = true;
    this.geo.instanceCount = n;
  }

  clear() {
    this.n = 0;
    this.geo.instanceCount = 0;
  }
}

// display colour (what the dust cloud is given) to the lit clods' own
const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

export class Roost {
  // light: a phone or a slow computer (fewer of everything)
  constructor(scene, light = false) {
    this.clods = new Clods(light ? 260 : 800);
    this.spray = new Spray(light ? 110 : 320);
    scene.add(this.clods.mesh, this.spray.mesh);
    this._lc = [0, 0, 0];
    this._sc = [0, 0, 0];
  }

  // the colours for this ground: tint is the dust's (display) colour; what
  // comes out from under it is darker and browner, and damp
  colours(tint) {
    const lc = this._lc, sc = this._sc;
    lc[0] = lin(tint[0]) * 0.36;
    lc[1] = lin(tint[1]) * 0.3;
    lc[2] = lin(tint[2]) * 0.25;
    // (the spray's drawn unlit: a little lighter than the clods, as dry fines are)
    sc[0] = lc[0] * 1.25;
    sc[1] = lc[1] * 1.25;
    sc[2] = lc[2] * 1.25;
  }

  clod(x, y, z, vx, vy, vz, size, life, h0, gx, gz) {
    this.clods.emit(x, y, z, vx, vy, vz, size, life, this._lc, h0, gx, gz);
  }

  handful(x, y, z, vx, vy, vz, size, life, floor) {
    this.spray.emit(x, y, z, vx, vy, vz, size, life, this._sc, floor);
  }

  get busy() {
    return this.clods.n + this.spray.n > 0;
  }

  update(dt, groundAt, light) {
    this.spray.uniforms.uLight.value = light;
    if (this.clods.n || this.clods.mesh.count) this.clods.update(dt, groundAt);
    if (this.spray.n || this.spray.geo.instanceCount) this.spray.update(dt);
  }

  clear() {
    this.clods.clear();
    this.spray.clear();
  }
}
