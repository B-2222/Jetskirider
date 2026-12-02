// Wildlife. Dolphins find you when you ride fast in deep water and pace
// you, leaping alongside (stay with them for a bonus). Whales surface out
// at sea: a blow, the long back, a dive with the tail up, now and then a
// breach. Gulls wheel over the fishing boats and the shore and scatter when
// you blast past; flying fish burst out ahead at speed; turtles pop up when
// you cruise slowly. Geese cross the lake, hawks circle above the gorge.
// It all happens around you (each rider sees their own).

import * as THREE from 'three';

const rnd = Math.random;
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function colorGeo(g, c) {
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  const cc = new THREE.Color(c);
  for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function merge(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const a of ['position', 'normal', 'color']) {
    let n = 0;
    for (const g of geos) n += g.getAttribute(a).array.length;
    const arr = new Float32Array(n);
    let o = 0;
    for (const g of geos) {
      arr.set(g.getAttribute(a).array, o);
      o += g.getAttribute(a).array.length;
    }
    out.setAttribute(a, new THREE.BufferAttribute(arr, geos[0].getAttribute(a).itemSize));
  }
  return out;
}
// a smooth body: a sphere stretched along x, darker on top, pale underneath
function bodyGeo(len, w, h, top, belly, seg = 20) {
  const g = new THREE.SphereGeometry(0.5, seg, Math.round(seg * 0.6));
  const p = g.getAttribute('position');
  const c = new Float32Array(p.count * 3);
  const T = new THREE.Color(top), Bl = new THREE.Color(belly), tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // taper toward the tail (-x) and a rounder head (+x)
    const k = x < 0 ? 1 - Math.pow(-x * 2, 1.6) * 0.78 : 1 - Math.pow(x * 2, 3) * 0.25;
    p.setXYZ(i, x * len, y * h * k, z * w * k);
    tmp.copy(Bl).lerp(T, sm(-0.15, 0.2, y));
    c.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.computeVertexNormals();
  return g;
}
const finGeo = (pts, c, thick = 0.03) => {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  g.translate(0, 0, -thick / 2);
  return colorGeo(g, c);
};

const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05 });

// ------------------------------------------------------------------ dolphins
function makeDolphin() {
  const g = new THREE.Group();
  const body = merge([
    bodyGeo(2.4, 0.5, 0.52, 0x5d6b78, 0xdfe4e8),
    colorGeo(new THREE.ConeGeometry(0.09, 0.32, 8).rotateZ(-Math.PI / 2).translate(1.33, -0.04, 0), 0x6d7a86), // beak
    finGeo([[0, 0], [-0.32, 0.42], [-0.42, 0.38], [-0.38, 0]], 0x56636f).translate(0.05, 0.22, 0), // dorsal fin
    finGeo([[0, 0], [-0.3, -0.05], [-0.36, -0.12], [0, -0.06]], 0x56636f).rotateX(Math.PI / 2 - 0.4).translate(0.45, -0.12, 0.2),
    finGeo([[0, 0], [-0.3, -0.05], [-0.36, -0.12], [0, -0.06]], 0x56636f).rotateX(-Math.PI / 2 + 0.4).translate(0.45, -0.12, -0.2),
  ]);
  g.add(new THREE.Mesh(body, MAT));
  const tail = new THREE.Group();
  tail.position.set(-1.15, 0, 0);
  tail.add(new THREE.Mesh(finGeo([[0, 0], [-0.25, 0.32], [-0.36, 0.3], [-0.2, 0], [-0.36, -0.3], [-0.25, -0.32]], 0x56636f).rotateX(Math.PI / 2), MAT));
  g.add(tail);
  g.traverse((o) => o.isMesh && (o.castShadow = true));
  g.rotation.order = 'YZX';
  return { g, tail };
}

// ------------------------------------------------------------------ a humpback whale
function makeWhale() {
  const g = new THREE.Group();
  const parts = [
    bodyGeo(13, 3.2, 3.0, 0x2a3138, 0x8d969c, 26),
    finGeo([[0, 0], [-1.5, 0.12], [-4.2, -0.3], [-4.4, -0.6], [-1.2, -0.4]], 0x343c44, 0.18).rotateX(Math.PI / 2 - 0.5).translate(3.2, -0.8, 1.4),
    finGeo([[0, 0], [-1.5, 0.12], [-4.2, -0.3], [-4.4, -0.6], [-1.2, -0.4]], 0x343c44, 0.18).rotateX(-Math.PI / 2 + 0.5).translate(3.2, -0.8, -1.4),
    finGeo([[0, 0], [-0.6, 0.45], [-0.9, 0.4], [-0.8, 0]], 0x2a3138, 0.1).translate(-2.4, 1.05, 0),
  ];
  g.add(new THREE.Mesh(merge(parts), MAT));
  const tail = new THREE.Group();
  tail.position.set(-6.2, 0, 0);
  tail.add(new THREE.Mesh(finGeo([[0, 0], [-0.9, 1.9], [-1.5, 2.2], [-1.0, 0.6], [-1.3, 0], [-1.0, -0.6], [-1.5, -2.2], [-0.9, -1.9]], 0x2a3138, 0.2).rotateX(Math.PI / 2), MAT));
  g.add(tail);
  g.traverse((o) => o.isMesh && (o.castShadow = true));
  g.rotation.order = 'YZX';
  return { g, tail };
}

// ------------------------------------------------------------------ birds (instanced, flapping in the shader)
function makeFlock(n, look) {
  const body = colorGeo(new THREE.ConeGeometry(0.12, 0.7, 6).rotateZ(-Math.PI / 2), look.body);
  const wing = (s) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0.15, 0, 0, -0.15, 0, 0, -0.05, 0, s * look.span, 0.1, 0, 0, -0.05, 0, s * look.span, 0.12, 0, s * look.span * 0.8], 3));
    g.computeVertexNormals();
    return colorGeo(g, look.wing);
  };
  const geo = merge([body, wing(1), wing(-1)]);
  const phase = new Float32Array(n);
  for (let i = 0; i < n; i++) phase[i] = rnd() * 6.28;
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const uT = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = uT;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uT;\nattribute float aPhase;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float wz = abs(position.z);
        transformed.y += sin(uT * ${look.flap.toFixed(1)} + aPhase) * wz * 0.55 + wz * wz * 0.05;`);
  };
  const im = new THREE.InstancedMesh(geo, mat, n);
  im.frustumCulled = false;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return { im, uT, n };
}

// ------------------------------------------------------------------ the whole lot
export class Wildlife {
  constructor({ map, scene, world, waves, spray, foam, traffic }) {
    this.map = map;
    this.scene = scene;
    this.world = world;
    this.waves = waves;
    this.spray = spray;
    this.foam = foam;
    this.traffic = traffic;
    const id = map.id;
    this.sea = !['lake', 'gorge'].includes(id);
    this.tropical = ['bay', 'reef'].includes(id);
    this.onEscort = null;
    this._s = {};
    this.time = 0;
    // dolphins (a pod of up to five)
    this.pod = [];
    this.podT = 40 + rnd() * 40; // seconds of fast riding before the first pod
    this.podOn = false;
    if (this.sea) for (let i = 0; i < 5; i++) {
      const d = makeDolphin();
      d.g.visible = false;
      scene.add(d.g);
      this.pod.push({ ...d, off: [0, 0], phase: rnd() * 5, leap: 0, y: -2 });
    }
    // a whale out at sea
    if (this.sea) {
      this.whale = makeWhale();
      this.whale.g.visible = false;
      scene.add(this.whale.g);
      this.whaleT = 25 + rnd() * 40;
      this.whaleAct = null;
    }
    // gulls (sea), geese (lake), hawks (gorge)
    const look = id === 'lake' ? { body: 0x4a4a46, wing: 0x5a5a54, span: 0.85, flap: 7 } : id === 'gorge' ? { body: 0x5a4030, wing: 0x6a4c36, span: 1.0, flap: 3 } : { body: 0xf2f2ee, wing: 0xdfe2e2, span: 0.65, flap: 9 };
    this.birdKind = id === 'lake' ? 'geese' : id === 'gorge' ? 'hawks' : 'gulls';
    const n = this.birdKind === 'hawks' ? 2 : this.birdKind === 'geese' ? 11 : 36;
    this.flock = makeFlock(n, look);
    scene.add(this.flock.im);
    this.birds = Array.from({ length: n }, (_, i) => ({ a: rnd() * 6.28, r: 14 + rnd() * 26, h: 9 + rnd() * 16, sp: 0.25 + rnd() * 0.3, scare: 0, home: i % 3, x: 0, y: 0, z: 0 }));
    this.geeseT = 0;
    // flying fish
    this.fish = [];
    if (this.tropical) {
      const fg = merge([colorGeo(new THREE.ConeGeometry(0.05, 0.32, 6).rotateZ(-Math.PI / 2), 0x9fb6c8), finGeo([[0, 0], [-0.08, 0.22], [-0.16, 0.2], [-0.1, 0]], 0xc9dbe8, 0.005).rotateX(Math.PI / 2).translate(0.04, 0, 0.02), finGeo([[0, 0], [-0.08, 0.22], [-0.16, 0.2], [-0.1, 0]], 0xc9dbe8, 0.005).rotateX(-Math.PI / 2).translate(0.04, 0, -0.02)]);
      this.fishMesh = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.6, side: THREE.DoubleSide }), 12);
      this.fishMesh.frustumCulled = false;
      this.fishMesh.count = 0;
      scene.add(this.fishMesh);
      this.fishT = 12 + rnd() * 15;
    }
    // a sea turtle
    if (this.tropical) {
      const tg = new THREE.Group();
      const shell = new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.0, 0.45, 0.85);
      tg.add(new THREE.Mesh(merge([colorGeo(shell, 0x5a5a2a), colorGeo(new THREE.SphereGeometry(0.13, 10, 8).scale(1.3, 1, 1).translate(0.6, 0.06, 0), 0x7a8456)]), MAT));
      const flip = (s) => new THREE.Mesh(finGeo([[0, 0], [-0.1, 0.42], [-0.22, 0.4], [-0.12, 0]], 0x6e7a4c, 0.04).rotateX((s * Math.PI) / 2).translate(0.25, 0, s * 0.3), MAT);
      this.turtleFl = [flip(1), flip(-1)];
      tg.add(...this.turtleFl);
      tg.visible = false;
      scene.add(tg);
      this.turtle = tg;
      this.turtleT = 30 + rnd() * 30;
      this.turtleOn = 0;
    }
  }

  // p: the physics (px, pz, vx, vz, speed in tele); riding: the player is out riding
  update(dt, t, p, riding) {
    this.time += dt;
    const spd = p.tele.speed;
    const hx = p.fhx, hz = p.fhz;
    const deep = this.world.depthAt(p.px, p.pz);
    this.updatePod(dt, t, p, riding, spd, hx, hz, deep);
    this.updateWhale(dt, t, p);
    this.updateBirds(dt, t, p);
    this.updateFish(dt, t, p, riding, spd, hx, hz, deep);
    this.updateTurtle(dt, t, p, riding, spd, hx, hz, deep);
  }

  surf(x, z, t) {
    return this.world.river ? this.world.river.waterLevel(x, z) : this.waves.sample(x, z, t, this._s).h;
  }

  splash(x, y, z, n, up, foamR) {
    if (this.spray) for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28, s = rnd() * 2.2;
      this.spray.emit(x + Math.cos(a) * 0.4, y + 0.1, z + Math.sin(a) * 0.4, Math.cos(a) * s, up * (0.6 + rnd() * 0.7), Math.sin(a) * s, 0.7 + rnd() * 0.5, 0.25, 1.1, 1, 0.35, 0.8, 0.5);
    }
    if (this.foam) this.foam.stamp(x, z, foamR, 0.5, 0.4);
  }

  // ------------------------------------------------------------ dolphins
  updatePod(dt, t, p, riding, spd, hx, hz, deep) {
    if (!this.pod.length) return;
    if (!this.podOn) {
      // they come to a rider moving quickly through deep water
      if (riding && spd > 7 && deep > 9) this.podT -= dt;
      if (this.podT <= 0) {
        this.podOn = true;
        this.podLife = 26 + rnd() * 14;
        this.podNear = 0;
        this.podPaid = false;
        const side = rnd() < 0.5 ? -1 : 1;
        this.podSide = side;
        // they start off to one side and a bit ahead, then close in
        this.podX = p.px + hx * 40 - hz * side * 45;
        this.podZ = p.pz + hz * 40 + hx * side * 45;
        this.pod.forEach((d, i) => {
          d.off = [(rnd() - 0.5) * 9, (rnd() - 0.5) * 7 + i * 1.2];
          d.phase = rnd() * 3;
          d.g.visible = i < 3 + Math.floor(rnd() * 3);
        });
      }
      return;
    }
    this.podLife -= dt;
    // swim to a spot alongside the rider (they can only do about 11 m/s)
    const tx = p.px + hx * 6 - hz * this.podSide * 9, tz = p.pz + hz * 6 + hx * this.podSide * 9;
    const dx = tx - this.podX, dz = tz - this.podZ, dl = Math.hypot(dx, dz) || 1;
    const vmax = this.podLife > 3 && deep > 4 ? 11.5 : 4;
    const v = Math.min(vmax, dl * 1.2);
    this.podX += (dx / dl) * v * dt;
    this.podZ += (dz / dl) * v * dt;
    const close = Math.hypot(p.px - this.podX, p.pz - this.podZ) < 26;
    if (close && riding) this.podNear += dt;
    if (!this.podPaid && this.podNear > 8 && this.onEscort) {
      this.podPaid = true;
      this.onEscort();
    }
    const dirX = dl > 1 ? dx / dl : hx, dirZ = dl > 1 ? dz / dl : hz;
    const yaw = Math.atan2(-dirZ, dirX);
    let any = false;
    this.pod.forEach((d) => {
      if (!d.g.visible) return;
      any = true;
      d.phase += dt;
      // porpoising: a low leap every couple of seconds
      const cyc = 2.4;
      const ph = (d.phase % cyc) / cyc; // 0..1
      const air = ph < 0.32 ? Math.sin((ph / 0.32) * Math.PI) : 0;
      const ox = d.off[0], oz = d.off[1];
      const x = this.podX + dirX * ox - dirZ * oz, z = this.podZ + dirZ * ox + dirX * oz;
      const w = this.surf(x, z, t);
      const sink = this.podLife < 2 ? (2 - this.podLife) * 1.5 : 0;
      const y = w - 0.55 + air * 1.6 - sink;
      // splash on the way out and back in
      if (d.prevAir !== undefined && (d.prevAir === 0) !== (air === 0) && this.podLife > 1) this.splash(x, w, z, 7, 2.2, 1.6);
      d.prevAir = air;
      d.g.position.set(x, y, z);
      const pitch = ph < 0.32 ? Math.cos((ph / 0.32) * Math.PI) * 0.7 : Math.sin(d.phase * 3) * 0.06;
      d.g.rotation.set(0, yaw, pitch);
      d.tail.rotation.z = Math.sin(d.phase * 9) * 0.35;
    });
    if (this.podLife <= 0 || !any) {
      this.podOn = false;
      this.pod.forEach((d) => (d.g.visible = false));
      this.podT = 80 + rnd() * 90;
    }
  }

  // ------------------------------------------------------------ the whale
  updateWhale(dt, t, p) {
    if (!this.whale) return;
    const W = this.whale;
    if (!this.whaleAct) {
      this.whaleT -= dt;
      if (this.whaleT > 0) return;
      // somewhere 200-420 m away in deep water
      for (let k = 0; k < 10; k++) {
        const a = rnd() * 6.28, r = 200 + rnd() * 220;
        const x = p.px + Math.cos(a) * r, z = p.pz + Math.sin(a) * r;
        if (this.world.depthAt(x, z) > 18) {
          this.whaleAct = { x, z, yaw: rnd() * 6.28, t: 0, breach: rnd() < 0.35, blown: 0 };
          W.g.visible = true;
          break;
        }
      }
      this.whaleT = 5;
      return;
    }
    const A = this.whaleAct;
    A.t += dt;
    const T = A.t;
    const fx = Math.cos(A.yaw), fz = -Math.sin(A.yaw);
    A.x += fx * 2.2 * dt;
    A.z += fz * 2.2 * dt;
    const w = this.surf(A.x, A.z, t);
    let y = w - 4, pitch = 0, tail = 0;
    if (A.breach) {
      // up and out, twisting, then down with a huge splash
      if (T < 2) y = w - 6 + T * 1.5;
      else if (T < 5.2) {
        const k = (T - 2) / 3.2;
        y = w - 3 + Math.sin(k * Math.PI) * 9;
        pitch = 1.2 - k * 2.0;
        if (!A.out) {
          A.out = true;
          this.splash(A.x + fx * 5, w, A.z + fz * 5, 30, 5, 8);
        }
      } else {
        if (!A.down) {
          A.down = true;
          this.splash(A.x, w, A.z, 70, 8, 14);
        }
        y = w - 2 - (T - 5.2) * 3;
        pitch = -0.6;
      }
      W.g.rotation.x = T > 2 && T < 5.2 ? ((T - 2) / 3.2) * 1.4 : 0;
      if (T > 9) this.endWhale();
    } else {
      // two blows, the long back rolling over, then a dive with the flukes up
      if (T < 8) {
        y = w - 1.25 + Math.sin((T / 8) * Math.PI) * 0.35;
        pitch = 0.04 - (T / 8) * 0.08;
        if ((T > 0.6 && A.blown < 1) || (T > 4.2 && A.blown < 2)) {
          A.blown++;
          this.blow(A.x + fx * 4.5, w, A.z + fz * 4.5);
        }
      } else if (T < 12) {
        const k = (T - 8) / 4;
        y = w - 1.4 - k * 3;
        pitch = -0.15 - k * 0.6;
        tail = -k * 0.9;
      } else if (T < 14) {
        y = w - 5 - (T - 12) * 3;
        pitch = -0.9;
      } else this.endWhale();
    }
    W.g.position.set(A.x, y, A.z);
    W.g.rotation.y = A.yaw;
    W.g.rotation.z = pitch;
    W.tail.rotation.z = tail + Math.sin(T * 1.6) * 0.12;
  }

  blow(x, y, z) {
    if (!this.spray) return;
    for (let i = 0; i < 60; i++) {
      const a = rnd() * 6.28, s = rnd() * 0.9;
      this.spray.emit(x + Math.cos(a) * 0.3, y + 1.4, z + Math.sin(a) * 0.3, Math.cos(a) * s, 8 + rnd() * 5, Math.sin(a) * s, 1.6 + rnd() * 1.2, 0.6, 2.8, 0.25, 0.9, 0.55, 0);
    }
  }

  endWhale() {
    this.whaleAct = null;
    this.whale.g.visible = false;
    this.whaleT = 50 + rnd() * 70;
  }

  // ------------------------------------------------------------ birds
  updateBirds(dt, t, p) {
    const F = this.flock;
    F.uT.value = this.time;
    const M = this._m || (this._m = new THREE.Matrix4());
    const q = this._q || (this._q = new THREE.Quaternion());
    const e = this._e || (this._e = new THREE.Euler(0, 0, 0, 'YZX'));
    const s = this._sv || (this._sv = new THREE.Vector3(1, 1, 1));
    const v = this._v || (this._v = new THREE.Vector3());
    // where they hang around: fishing boats, otherwise a point on the shore near you
    const homes = [];
    if (this.traffic) for (const b of this.traffic.boats) if (b.spec.type === 'fishing') homes.push([b.x, b.z, 30]);
    if (this.birdKind === 'hawks') homes.length = 0;
    if (!homes.length || this.birdKind !== 'gulls') {
      const hx = this.homeX ?? p.px, hz = this.homeZ ?? p.pz;
      // drift the home spot to stay within sight of the rider
      if (Math.hypot(hx - p.px, hz - p.pz) > 300 || this.homeX === undefined) {
        this.homeX = p.px + (rnd() - 0.5) * 240;
        this.homeZ = p.pz + (rnd() - 0.5) * 240;
      }
      homes.push([this.homeX, this.homeZ, this.birdKind === 'hawks' ? 60 : 20]);
    }
    const geese = this.birdKind === 'geese';
    if (geese) {
      // a V of geese flies over every so often
      this.geeseT -= dt;
      if (this.geeseT <= 0) {
        this.geeseT = 45 + rnd() * 40;
        const a = rnd() * 6.28;
        this.vee = { x: p.px - Math.cos(a) * 500, z: p.pz - Math.sin(a) * 500, dx: Math.cos(a), dz: Math.sin(a), t: 0 };
      }
    }
    this.birds.forEach((b, i) => {
      let x, y, z, yaw, bank = 0;
      if (geese) {
        const V = this.vee;
        if (!V) {
          F.im.setMatrixAt(i, M.makeScale(0, 0, 0));
          return;
        }
        V.t += i === 0 ? dt : 0;
        const k = i === 0 ? 0 : Math.ceil(i / 2), side = i % 2 ? 1 : -1;
        x = V.x + V.dx * (V.t * 14 - k * 3.2) - V.dz * side * k * 2.6;
        z = V.z + V.dz * (V.t * 14 - k * 3.2) + V.dx * side * k * 2.6;
        y = 45 + Math.sin(i) * 0.5;
        yaw = Math.atan2(-V.dz, V.dx);
      } else {
        const h = homes[b.home % homes.length];
        // a rider flying past scares them up and away
        const d = Math.hypot(b.x - p.px, b.z - p.pz);
        if (d < 22 && p.tele.speed > 8) b.scare = Math.min(1, b.scare + dt * 3);
        else b.scare = Math.max(0, b.scare - dt * 0.25);
        b.a += dt * b.sp * (1 + b.scare * 1.5) * (this.birdKind === 'hawks' ? 0.4 : 1);
        const r = b.r * (h[2] / 25) * (1 + b.scare * 1.2);
        x = h[0] + Math.cos(b.a) * r;
        z = h[1] + Math.sin(b.a) * r;
        y = this.surf(x, z, t) + b.h * (this.birdKind === 'hawks' ? 4 : 1) + b.scare * 18 + Math.sin(this.time * 0.7 + i) * 1.5;
        yaw = Math.atan2(-Math.cos(b.a), -Math.sin(b.a));
        bank = 0.35;
      }
      b.x = x;
      b.y = y;
      b.z = z;
      e.set(bank, yaw, 0);
      q.setFromEuler(e);
      const sc = this.birdKind === 'hawks' ? 2.2 : geese ? 1.6 : 1;
      s.set(sc, sc, sc);
      M.compose(v.set(x, y, z), q, s);
      F.im.setMatrixAt(i, M);
    });
    F.im.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ flying fish
  updateFish(dt, t, p, riding, spd, hx, hz, deep) {
    if (!this.fishMesh) return;
    if (riding && spd > 9 && deep > 3) this.fishT -= dt;
    if (this.fishT <= 0 && !this.fish.length) {
      this.fishT = 18 + rnd() * 25;
      const n = 5 + Math.floor(rnd() * 6);
      for (let i = 0; i < n; i++) {
        const a = (rnd() - 0.5) * 1.2;
        const dx = hx * Math.cos(a) - hz * Math.sin(a), dz = hz * Math.cos(a) + hx * Math.sin(a);
        this.fish.push({ x: p.px + hx * (14 + rnd() * 10) + (rnd() - 0.5) * 6, z: p.pz + hz * (14 + rnd() * 10) + (rnd() - 0.5) * 6, dx, dz, v: 12 + rnd() * 6, t: -rnd() * 0.6, life: 1.6 + rnd() * 1.6, wob: rnd() * 6 });
      }
    }
    const M = this._fm || (this._fm = new THREE.Matrix4());
    const q = this._fq || (this._fq = new THREE.Quaternion());
    const e = this._fe || (this._fe = new THREE.Euler(0, 0, 0, 'YZX'));
    const v = this._fv || (this._fv = new THREE.Vector3());
    const one = this._fs || (this._fs = new THREE.Vector3(1.4, 1.4, 1.4));
    let k = 0;
    this.fish = this.fish.filter((f) => {
      f.t += dt;
      if (f.t < 0) return true;
      const w = this.surf(f.x, f.z, t);
      if (f.t > f.life) {
        this.splash(f.x, w, f.z, 3, 1.2, 0.5);
        return false;
      }
      if (f.t - dt <= 0) this.splash(f.x, w, f.z, 3, 1.4, 0.5);
      f.x += f.dx * f.v * dt;
      f.z += f.dz * f.v * dt;
      const arc = Math.sin(Math.min(1, f.t / f.life) * Math.PI);
      const y = w + 0.15 + arc * 0.9;
      e.set(Math.sin(this.time * 20 + f.wob) * 0.2, Math.atan2(-f.dz, f.dx), 0.15 * Math.cos(Math.min(1, f.t / f.life) * Math.PI));
      q.setFromEuler(e);
      if (k < 12) this.fishMesh.setMatrixAt(k++, M.compose(v.set(f.x, y, f.z), q, one));
      return true;
    });
    this.fishMesh.count = k;
    this.fishMesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ a turtle
  updateTurtle(dt, t, p, riding, spd, hx, hz, deep) {
    if (!this.turtle) return;
    if (!this.turtleOn) {
      if (riding && spd < 6 && deep > 2.5 && deep < 20) this.turtleT -= dt;
      if (this.turtleT <= 0) {
        this.turtleOn = 14 + rnd() * 8;
        const a = rnd() * 6.28;
        this.tx = p.px + hx * 18 + Math.cos(a) * 8;
        this.tz = p.pz + hz * 18 + Math.sin(a) * 8;
        this.tyaw = rnd() * 6.28;
        this.turtle.visible = true;
        this.turtleT = 70 + rnd() * 60;
      }
      return;
    }
    this.turtleOn -= dt;
    const fx = Math.cos(this.tyaw), fz = -Math.sin(this.tyaw);
    this.tx += fx * 0.8 * dt;
    this.tz += fz * 0.8 * dt;
    const w = this.surf(this.tx, this.tz, t);
    const up = sm(0, 2, 20 - this.turtleOn) * sm(0, 2.5, this.turtleOn);
    this.turtle.position.set(this.tx, w - 0.55 + up * 0.5, this.tz);
    this.turtle.rotation.set(0, this.tyaw, 0.08 * Math.sin(this.time));
    const fl = Math.sin(this.time * 2.2) * 0.5;
    this.turtleFl[0].rotation.y = fl;
    this.turtleFl[1].rotation.y = -fl;
    // a fast rider spooks it back down
    if (Math.hypot(p.px - this.tx, p.pz - this.tz) < 8 && spd > 5) this.turtleOn = Math.min(this.turtleOn, 1.5);
    if (this.turtleOn <= 0) {
      this.turtleOn = 0;
      this.turtle.visible = false;
    }
  }

  // for the mini map
  list() {
    const out = [];
    if (this.podOn) out.push({ x: this.podX, z: this.podZ, c: '#9fb3c2' });
    if (this.whaleAct) out.push({ x: this.whaleAct.x, z: this.whaleAct.z, c: '#5b6b78' });
    return out;
  }
}
