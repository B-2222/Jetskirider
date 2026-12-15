// Boat traffic: every map's boats running their loops (routes.js) on the
// shared world clock, so everyone online sees the same boats in the same
// places. They ride the swell, light up at night, churn white water and
// leave wakes you can jump (wakes.js), and you can crash into them.

import * as THREE from 'three';
import { TRAFFIC, BOAT_KIND, buildRoute, routeAt, obstaclesFor } from './routes.js';
import { makeSlot, prepareSlot, TRAIL } from './wakes.js';
import { TRAFFIC_BUILDERS, setBoatNight, MAT } from './boatmodels.js';
import { spinProps } from './boatmotors.js';

const PALETTE = [0x1f5a8a, 0x8a2f2a, 0x24436b, 0x3b5f3a, 0xd9a441, 0x1b1f24];

export class Traffic {
  constructor({ map, world, waves, scene, zone, foam, spray }) {
    this.world = world;
    this.waves = waves;
    this.foam = foam;
    this.spray = spray;
    this.boats = [];
    this.flash = 0;
    const specs = TRAFFIC[map.id] || [];
    const obs = obstaclesFor(map, zone);
    const depthAt = (x, z) => world.depthAt(x, z);
    specs.forEach((spec, i) => {
      const route = buildRoute(spec, depthAt, obs);
      const kind = BOAT_KIND[spec.type];
      const m = TRAFFIC_BUILDERS[spec.type]({ color: PALETTE[(i * 3 + 1) % PALETTE.length] });
      m.group.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = spec.type !== 'cargo';
          o.receiveShadow = true;
        }
      });
      m.group.rotation.order = 'YZX';
      scene.add(m.group);
      const boat = { spec, route, kind, model: m, phase: (i * 0.137 + 0.05) % 1, pitch: 0, roll: 0, heave: 0, x: 0, z: 0, dx: 1, dz: 0, v: route.v, emitT: 0 };
      boat.slot = Object.assign(makeSlot(), { v: route.v, L: m.L, B: m.B, A: kind.A, lam: kind.lam, tanT: kind.tanT, len: kind.len, foam: kind.foam });
      if (spec.type === 'wakeboat') boat.rider = makeWakeboarder(scene);
      this.boats.push(boat);
    });
    this.slots = this.boats.map((b) => b.slot);
    this._s = {};
  }

  // move everything to time t (the physics clock, which follows the world clock)
  update(t, dt, cam, player) {
    const W = this.waves.wakes;
    // sample the sea without the wakes so a boat does not ride its own bow wave
    const saved = W ? W.slots : null;
    if (W) W.slots = [];
    const S = this._s;
    this.flash += dt;
    for (const b of this.boats) {
      const st = routeAt(b.route, t, b.phase);
      b.x = st.x;
      b.z = st.z;
      b.dx = st.dx;
      b.dz = st.dz;
      const L = b.model.L, B = b.model.B, k = b.kind;
      const near = Math.hypot(b.x - cam.x, b.z - cam.z);
      // ride the swell: water height at bow, stern and both sides
      let pitchT = (k.trim * Math.PI) / 180, rollT = 0, heaveT = 0;
      if (near < 2500) {
        const fx = b.dx * L * 0.38, fz = b.dz * L * 0.38, sx = -b.dz * B * 0.45, sz = b.dx * B * 0.45;
        const hb = this.waves.sample(b.x + fx, b.z + fz, t, S).h;
        const hs = this.waves.sample(b.x - fx, b.z - fz, t, S).h;
        const hp = this.waves.sample(b.x - sx, b.z - sz, t, S).h;
        const hr = this.waves.sample(b.x + sx, b.z + sz, t, S).h;
        pitchT += Math.atan((hb - hs) / (L * 0.76)) * k.bob;
        rollT = Math.atan((hp - hr) / (B * 0.9)) * k.bob;
        heaveT = ((hb + hs + hp + hr) / 4) * Math.min(1, k.bob + 0.3);
      }
      const r = Math.min(1, dt * (k.bob > 0.5 ? 6 : 1.5));
      b.pitch += (pitchT - b.pitch) * r;
      b.roll += (rollT + (b.model.heel || 0) - b.roll) * r;
      b.heave += (heaveT - b.heave) * r;
      const g = b.model.group;
      g.position.set(b.x, b.heave, b.z);
      g.rotation.set(b.roll, Math.atan2(-b.dz, b.dx), b.pitch);
      g.visible = near < 6000;
      // spin the props
      spinProps(b.model.drives, 30 + b.route.v * 9, dt);
      // the patrol's light bar flashes
      if (b.model.bar) b.model.bar.material.emissive.setHex(Math.floor(this.flash * 3) % 2 ? 0x2a6cff : 0xff2a3a);
      // its wake is left on the water behind it: the trail is where its bow
      // was over the last stretch of its route (the same for everyone online)
      const s = b.slot;
      const T = Math.min(240, s.len / Math.max(1, b.route.v));
      for (let kk = 0; kk < TRAIL; kk++) {
        const age = Math.pow(kk / (TRAIL - 1), 1.25) * T;
        const past = kk ? routeAt(b.route, t - age, b.phase) : st;
        s.tr[kk * 3] = past.x + past.dx * L * 0.5;
        s.tr[kk * 3 + 1] = past.z + past.dz * L * 0.5;
        s.tr[kk * 3 + 2] = age * b.route.v;
      }
      s.hx = b.dx;
      s.hz = b.dz;
      prepareSlot(s);
      // white water and bow spray close to the player
      if (player && Math.hypot(b.x - player.x, b.z - player.z) < 260) this.churn(b, dt);
    }
    if (W) W.slots = saved;
    // (plus the wakes of boats driven by people: yours and other players')
    if (W) W.set(this.extra && this.extra.length ? this.slots.concat(this.extra) : this.slots, cam.x, cam.z);
    // the wakeboarder rides the boat's real wake
    for (const b of this.boats) if (b.rider) b.rider.update(b, t, dt, this.waves, S);
  }

  // prop wash and bow spray into the local foam map and spray system
  churn(b, dt) {
    const L = b.model.L, B = b.model.B;
    const big = L > 40;
    const sx = b.x - b.dx * L * 0.5, sz = b.z - b.dz * L * 0.5;
    if (this.foam) {
      this.foam.stamp(sx, sz, B * 0.45, Math.min(1, b.kind.foam * dt * 8), Math.min(1, dt * 6));
      // the bow wave's white shoulders
      const bx = b.x + b.dx * L * 0.4, bz = b.z + b.dz * L * 0.4;
      for (const sd of [-1, 1]) this.foam.stamp(bx - b.dz * B * 0.55 * sd, bz + b.dx * B * 0.55 * sd, B * 0.25, b.kind.foam * dt * 4, dt * 3);
    }
    if (this.spray && !big && b.v > 8) {
      b.emitT += dt * (b.v - 6) * 2.5;
      while (b.emitT > 1) {
        b.emitT -= 1;
        const sd = Math.random() < 0.5 ? -1 : 1;
        const bx = b.x + b.dx * L * 0.15, bz = b.z + b.dz * L * 0.15;
        const ox = -b.dz * sd, oz = b.dx * sd;
        this.spray.emit(bx + ox * B * 0.5, b.heave + 0.15, bz + oz * B * 0.5, b.dx * b.v * 0.4 + ox * (2 + Math.random() * 3), 1.5 + Math.random() * 2.5, b.dz * b.v * 0.4 + oz * (2 + Math.random() * 3), 0.7 + Math.random() * 0.5, 0.25, 0.9, 1, 0.4, 0.75, 0.4);
      }
    }
    // the props kick up white water behind the stern as they drive it along
    const drv = b.model.drives;
    if (this.spray && !big && b.v > 2 && drv && drv.length && drv[0].kind !== 'jet') {
      b.propT = (b.propT || 0) + dt * Math.min(40, b.v * 3) * drv.length;
      const P = this._pp || (this._pp = new THREE.Vector3());
      while (b.propT > 1) {
        b.propT -= 1;
        drv[(Math.random() * drv.length) | 0].prop.getWorldPosition(P);
        const k = 0.3 + Math.random() * 0.25; // (left behind: slower than the boat)
        this.spray.emit(P.x + (Math.random() - 0.5) * 0.4, b.heave + 0.05, P.z + (Math.random() - 0.5) * 0.4, b.dx * b.v * k + (Math.random() - 0.5) * 1.5, 1.2 + Math.random() * 2.2, b.dz * b.v * k + (Math.random() - 0.5) * 1.5, 0.6 + Math.random() * 0.5, 0.18, 0.7, 1, 0.5, 0.7, 0.35);
      }
    }
  }

  // did the ski run into a boat? { nx, nz, pen, vx, vz, boat } (push-out normal, boat velocity)
  hit(px, py, pz) {
    for (const b of this.boats) {
      const L = b.model.L, B = b.model.B;
      const rx = px - b.x, rz = pz - b.z;
      if (Math.abs(rx) > L && Math.abs(rz) > L) continue;
      const a = rx * b.dx + rz * b.dz, c = -rx * b.dz + rz * b.dx;
      const ha = L * 0.5 + 0.6, hb = B * 0.5 + 0.5;
      const e = (a / ha) ** 2 + (c / hb) ** 2;
      if (e >= 1) continue;
      if (py > b.heave + b.kind.deck + 0.6) continue; // flying over a small boat
      // outward normal of the ellipse, in the world
      let na = a / (ha * ha), nc = c / (hb * hb);
      const nl = Math.hypot(na, nc) || 1;
      na /= nl;
      nc /= nl;
      const nx = na * b.dx - nc * b.dz, nz = na * b.dz + nc * b.dx;
      const pen = (1 - Math.sqrt(e)) * Math.min(ha, hb);
      return { nx, nz, pen, vx: b.dx * b.v, vz: b.dz * b.v, boat: b };
    }
    return null;
  }

  setNight(k) {
    setBoatNight(k);
  }

  // for the mini map
  list() {
    return this.boats.map((b) => ({ x: b.x, z: b.z, dx: b.dx, dz: b.dz, L: b.model.L, B: b.model.B, type: b.spec.type }));
  }
}

// a wakeboarder towed behind the wakeboard boat, carving across the wake and
// popping off it
function makeWakeboarder(scene) {
  const g = new THREE.Group();
  const skin = 0xd8a27a;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const part = (geo, c) => {
    const n = geo.getAttribute('position').count;
    const a = new Float32Array(n * 3);
    const cc = new THREE.Color(c);
    for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return geo;
  };
  const pieces = [
    part(new THREE.BoxGeometry(1.4, 0.05, 0.42).translate(0, 0.03, 0), 0x1f1f24), // board
    part(new THREE.CylinderGeometry(0.09, 0.08, 0.8, 6).rotateZ(0.25).translate(-0.18, 0.42, 0), 0x22313d), // legs
    part(new THREE.CylinderGeometry(0.09, 0.08, 0.8, 6).rotateZ(-0.25).translate(0.18, 0.42, 0), 0x22313d),
    part(new THREE.CylinderGeometry(0.17, 0.14, 0.62, 8).rotateZ(-0.35).translate(0.05, 1.05, 0), 0xff6a13), // vest
    part(new THREE.SphereGeometry(0.13, 10, 8).translate(0.2, 1.48, 0), skin),
    part(new THREE.CylinderGeometry(0.045, 0.045, 0.6, 5).rotateZ(1.1).translate(-0.12, 1.15, 0), skin), // arms to the handle
  ];
  const m = new THREE.Mesh(mergeSimple(pieces), mat);
  m.castShadow = true;
  g.add(m);
  g.rotation.order = 'YXZ';
  scene.add(g);
  const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffd21f }));
  rope.frustumCulled = false;
  scene.add(rope);
  return {
    g,
    rope,
    update(b, t, dt, waves, S) {
      const back = 17;
      // carve back and forth across the wake
      const side = Math.sin(t * 0.55) * 6.5;
      const x = b.x - b.dx * back - b.dz * side, z = b.z - b.dz * back + b.dx * side;
      const h = waves.sample(x, z, t, S).h;
      // pop off the wake as he crosses it
      const cross = Math.abs(side) < 2.4 ? Math.cos((side / 2.4) * Math.PI * 0.5) : 0;
      const air = cross * 1.6;
      g.position.set(x, h + air, z);
      const vx = Math.cos(t * 0.55) * 6.5 * 0.55;
      g.rotation.set(-Math.sign(vx) * 0.35, Math.atan2(-b.dz, b.dx) + Math.PI / 2 - vx * 0.08, 0);
      const tow = b.model.tow;
      const p = rope.geometry.getAttribute('position');
      const c = Math.cos(Math.atan2(-b.dz, b.dx));
      const sn = Math.sin(Math.atan2(-b.dz, b.dx));
      p.setXYZ(0, b.x + tow.x * c, b.heave + tow.y, b.z - tow.x * sn);
      p.setXYZ(1, x, h + air + 1.0, z);
      p.needsUpdate = true;
    },
  };
}

function mergeSimple(list) {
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

export { MAT as BOAT_MAT };
