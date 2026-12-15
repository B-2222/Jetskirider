// Police missions: three jobs on every open-water map (not the Gorge), with
// the marine police after you. Start one from the RACES panel (Z) and it
// starts where you are.
//
//   GETAWAY       1 police boat (a second joins later): lose them. Get well
//                 clear, or out of sight behind an island, and stay there.
//   HOT DELIVERY  2 police boats: get a crate of party fireworks to the drop
//                 across the map.
//   MOST WANTED   the police and their helicopter: stay free for 2 minutes
//                 while the heat climbs.
//
// Busted: a police boat stays right on you (or you stop, or wipe out, with
// one close) for a couple of seconds. That's a fine, and the job's over.
// The police steer round the islands with the same distance field the boat
// traffic uses, and are a bit slower than your craft flat out (they cut the
// corners instead). Only you see them: it's your job, not the lobby's.

import * as THREE from 'three';
import { buildPatrol } from './boatmodels.js';
import { spinProps } from './boatmotors.js';
import { waterField } from './routes.js';

export const COP_JOBS = [
  { id: 'getaway', name: 'GETAWAY', pay: 1500, fine: 300, xp: 200, text: 'Clocked flat out past the swimmers. Lose the police.' },
  { id: 'delivery', name: 'HOT DELIVERY', pay: 3000, fine: 600, xp: 350, text: 'Rush a crate of party fireworks to the drop. The police want a word on the way.' },
  { id: 'wanted', name: 'MOST WANTED', pay: 6000, fine: 1000, xp: 600, text: 'Every cop on the water is after you. Stay free for 2 minutes.' },
];

export const WANTED_S = 120; // MOST WANTED: stay free this long
const LOSE_S = 5; // GETAWAY: out of their reach this long to lose them
const CLEAR_D = 280; // ...out of their reach: this far from every boat
const HIDE_D = 130; // ...or this far, with an island in the way
const BUST_R = 11; // this close, for long enough: busted
const BUST_S = 2;
const DROP_R = 22;
const MAX_L = 40; // longer than this (the cruise ship) can't run from anyone
const EDGE = 1700;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// "POLICE" down each side of the cabin
let decalTex = null;
function decal() {
  if (!decalTex) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 48;
    const g = c.getContext('2d');
    g.fillStyle = '#1336a8';
    g.fillRect(0, 0, 256, 48);
    g.fillStyle = '#ffd21f';
    g.fillRect(0, 40, 256, 8);
    g.fillStyle = '#ffffff';
    g.font = 'italic 900 34px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('POLICE', 128, 21);
    decalTex = new THREE.CanvasTexture(c);
    decalTex.colorSpace = THREE.SRGBColorSpace;
    decalTex.anisotropy = 4;
  }
  return decalTex;
}

class CopBoat {
  constructor(scene) {
    const b = buildPatrol();
    this.b = b;
    this.L = b.L;
    this.B = b.B;
    this.group = new THREE.Group();
    this.group.rotation.order = 'YZX';
    b.group.position.y = -0.35;
    b.group.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    this.group.add(b.group);
    // the cabin's sides (the cabin is 2.4 m wide, sitting on the deck)
    const y0 = b.hull.sheerY(0.5);
    const mat = new THREE.MeshBasicMaterial({ map: decal(), toneMapped: false });
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.55), mat);
      m.position.set(0, y0 + 0.45, s * 1.215);
      if (s < 0) m.rotation.y = Math.PI;
      b.group.add(m);
    }
    // a second lamp on the bar: red and blue, wig-wag
    b.bar.scale.x = 0.5;
    b.bar.position.z = 0;
    b.bar.position.x = 0.2;
    b.bar.material.color.setHex(0x2a5cff);
    this.red = new THREE.Mesh(b.bar.geometry, new THREE.MeshStandardMaterial({ color: 0xff2a3a, emissive: 0xff2a3a, emissiveIntensity: 4 }));
    this.red.scale.x = 0.5;
    this.red.position.copy(b.bar.position);
    this.blue = b.bar;
    // (side by side across the boat)
    this.blue.rotation.y = this.red.rotation.y = Math.PI / 2;
    this.blue.position.z = 0.55;
    this.red.position.z = -0.55;
    b.group.add(this.red);
    this.group.visible = false;
    scene.add(this.group);
    this.on = false;
    this.s = {};
    this.kind = { foam: 0.9 }; // (for the traffic's white water)
    this.model = { L: this.L, B: this.B, drives: this.b.drives }; // (its props kick up white water: see traffic.js churn)
  }

  place(x, z, yaw, v = 0) {
    this.on = true;
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.v = v;
    this.dx = Math.cos(yaw);
    this.dz = -Math.sin(yaw);
    this.mode = 'chase';
    this.t = Math.random() * 3;
    this.stuck = 0;
    this.leaveT = 0;
    this.pitch = this.roll = this.heave = 0;
    this.emitT = 0;
    this.group.visible = true;
  }

  off() {
    this.on = false;
    this.group.visible = false;
  }

  // head for (tx, tz) at up to vmax, round the land and clear of the others
  drive(dt, tx, tz, vmax, nav, mates, match) {
    let dx = tx - this.x, dz = tz - this.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    // feel ahead (three whiskers) for land and lean away from it
    const look = 14 + this.v * 1.1;
    const n = nav.n;
    for (const off of [0, 0.5, -0.5]) {
      const a = this.yaw + off, r = off ? look * 0.7 : look;
      const px = this.x + Math.cos(a) * r, pz = this.z - Math.sin(a) * r;
      const c = nav.clear(px, pz);
      if (c < 24) {
        nav.grad(px, pz, n);
        const k = Math.min(1.6, (24 - c) / 12);
        dx += n.x * k * 1.9;
        dz += n.z * k * 1.9;
      }
    }
    for (const o of mates) {
      if (o === this || !o.on) continue;
      const ox = this.x - o.x, oz = this.z - o.z, od = Math.hypot(ox, oz);
      if (od < 26 && od > 0.1) {
        dx += (ox / od) * ((26 - od) / 26) * 1.3;
        dz += (oz / od) * ((26 - od) / 26) * 1.3;
      }
    }
    const e = wrap(Math.atan2(-dz, dx) - this.yaw);
    // (a heavy boat: it turns tight slowly, wide flat out, so a sharp turn
    // can shake it)
    const rate = Math.min(1.7 * Math.min(1, 0.35 + this.v / 10), 16 / Math.max(1, this.v));
    this.yaw = wrap(this.yaw + clamp(e * 3, -rate, rate) * dt);
    let vT = vmax * (1 - Math.min(0.55, Math.abs(e) * 0.45));
    // (close in: match your speed and sit alongside, don't overshoot)
    if (match !== undefined && d < 45) vT = Math.min(vT, Math.max(0, match + (d - 6) * 0.7));
    this.v += clamp(vT - this.v, -11 * dt, 7.5 * dt);
    if (this.v < 0) this.v = 0;
    this.dx = Math.cos(this.yaw);
    this.dz = -Math.sin(this.yaw);
    this.x += this.dx * this.v * dt;
    this.z += this.dz * this.v * dt;
    // never up the beach
    const c = nav.clear(this.x, this.z);
    if (c < 5) {
      nav.grad(this.x, this.z, n);
      this.x += n.x * (5 - c);
      this.z += n.z * (5 - c);
      this.v *= 0.96;
    }
    // stuck on something: noticed, so the boat can be moved somewhere useful
    this.stuck = this.v < 3 && d > 60 ? this.stuck + dt : Math.max(0, this.stuck - dt);
    return d;
  }

  // ride the swell, spin the prop, flash the lamps
  pose(dt, time, waves) {
    this.t += dt;
    const S = this.s, L = this.L, B = this.B;
    const fx = this.dx * L * 0.38, fz = this.dz * L * 0.38, sx = -this.dz * B * 0.45, sz = this.dx * B * 0.45;
    const hb = waves.sample(this.x + fx, this.z + fz, time, S).h;
    const hs = waves.sample(this.x - fx, this.z - fz, time, S).h;
    const hp = waves.sample(this.x - sx, this.z - sz, time, S).h;
    const hr = waves.sample(this.x + sx, this.z + sz, time, S).h;
    const r = Math.min(1, dt * 6);
    // (bow up with the speed, and a lean into the turn)
    this.pitch += (Math.atan((hb - hs) / (L * 0.76)) + Math.min(0.09, this.v * 0.004) - this.pitch) * r;
    this.roll += (Math.atan((hp - hr) / (B * 0.9)) - this.roll) * r;
    this.heave += ((hb + hs + hp + hr) / 4 - this.heave) * r;
    const g = this.group;
    g.position.set(this.x, this.heave, this.z);
    g.rotation.set(this.roll, this.yaw, this.pitch);
    spinProps(this.b.drives, 12 + this.v * 9, dt);
    const ph = Math.floor(this.t * 7) % 2;
    this.red.material.emissiveIntensity = ph ? 7 : 0.3;
    this.blue.material.emissiveIntensity = ph ? 0.3 : 7;
  }
}

// the police helicopter (MOST WANTED): keeps you in its searchlight
class Heli {
  constructor(scene) {
    const g = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x14244f, roughness: 0.45, metalness: 0.2 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.5 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0b1620, roughness: 0.1, metalness: 0.6 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x30353b, roughness: 0.5, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), dark);
    body.scale.set(2.6, 1.25, 1.15);
    g.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), white);
    belly.scale.set(2.62, 1.27, 1.17);
    g.add(belly);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12, -Math.PI / 2, Math.PI, 0, Math.PI * 0.62), glass);
    nose.scale.set(1.5, 1.1, 1.05);
    nose.position.set(1.15, 0.12, 0);
    g.add(nose);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 5.2, 10), dark);
    boom.rotation.z = Math.PI / 2;
    boom.position.set(-4.2, 0.35, 0);
    g.add(boom);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.5, 0.12), dark);
    fin.position.set(-6.6, 0.95, 0);
    fin.rotation.z = -0.3;
    g.add(fin);
    const tailplane = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 1.9), dark);
    tailplane.position.set(-5.9, 0.45, 0);
    g.add(tailplane);
    for (const s of [1, -1]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.2, 8), metal);
      skid.rotation.z = Math.PI / 2;
      skid.position.set(0.1, -1.55, s * 1.05);
      g.add(skid);
      for (const xx of [-0.9, 1.0]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.75, 6), metal);
        strut.position.set(xx, -1.2, s * 0.95);
        strut.rotation.x = s * 0.25;
        g.add(strut);
      }
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.45, 8), metal);
    mast.position.set(0, 1.4, 0);
    g.add(mast);
    // the rotors: blades, plus a faint disc when they're a blur
    this.rotor = new THREE.Group();
    this.rotor.position.set(0, 1.65, 0);
    const blade = new THREE.BoxGeometry(10.5, 0.05, 0.32);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(blade, metal);
      m.rotation.y = (i * Math.PI) / 2;
      this.rotor.add(m);
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(5.3, 32), new THREE.MeshBasicMaterial({ color: 0x9aa4ad, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
    disc.rotation.x = -Math.PI / 2;
    this.rotor.add(disc);
    g.add(this.rotor);
    this.tail = new THREE.Group();
    this.tail.position.set(-6.7, 1.0, 0.16);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.04), metal);
      m.rotation.z = (i * Math.PI) / 2;
      this.tail.add(m);
    }
    g.add(this.tail);
    // lamps under the tail and the belly
    this.red = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff2a3a, emissive: 0xff2a3a, emissiveIntensity: 6 }));
    this.red.position.set(-1.6, -1.1, 0.5);
    this.blue = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshStandardMaterial({ color: 0x2a5cff, emissive: 0x2a5cff, emissiveIntensity: 6 }));
    this.blue.position.set(-1.6, -1.1, -0.5);
    g.add(this.red, this.blue);
    g.traverse((o) => {
      if (o.isMesh && o !== disc) o.castShadow = true;
    });
    this.body = g;
    this.group = new THREE.Group();
    this.group.rotation.order = 'YZX';
    this.group.add(g);
    // the searchlight: a cone down to you, and a pool of light on the water
    this.cone = new THREE.Mesh(
      new THREE.ConeGeometry(1, 1, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    );
    this.cone.geometry.translate(0, -0.5, 0); // (tip at the origin, opening down -Y)
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const cg = c.getContext('2d');
    const gr = cg.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,248,220,1)');
    gr.addColorStop(0.55, 'rgba(255,240,200,0.55)');
    gr.addColorStop(1, 'rgba(255,240,200,0)');
    cg.fillStyle = gr;
    cg.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    this.pool = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.pool.rotation.x = -Math.PI / 2;
    this.group.visible = this.cone.visible = this.pool.visible = false;
    scene.add(this.group, this.cone, this.pool);
    this.on = false;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.t = 0;
    this.s = {};
  }

  place(x, z, yaw) {
    this.on = true;
    this.leaving = false;
    this.pos.set(x, 90, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.group.visible = this.cone.visible = this.pool.visible = true;
  }

  off() {
    this.on = false;
    this.group.visible = this.cone.visible = this.pool.visible = false;
  }

  // (you: { x, z, vx, vz }; night: 0 day to 1 night; vmax: its top speed)
  update(dt, time, you, night, vmax, waves) {
    this.t += dt;
    const sp = Math.hypot(you.vx, you.vz);
    const hx = sp > 2 ? you.vx / sp : Math.cos(this.yaw), hz = sp > 2 ? you.vz / sp : -Math.sin(this.yaw);
    // hang back and off to one side of you, up high (climb away when it leaves)
    const tx = this.leaving ? this.pos.x + Math.cos(this.yaw) * 200 : you.x - hx * 26 - hz * 14;
    const tz = this.leaving ? this.pos.z - Math.sin(this.yaw) * 200 : you.z - hz * 26 + hx * 14;
    const ty = this.leaving ? 160 : 36;
    const want = this._w || (this._w = new THREE.Vector3());
    want.set(tx - this.pos.x, ty - this.pos.y, tz - this.pos.z);
    // (steer its velocity towards the spot, no faster than vmax)
    const dist = want.length();
    want.multiplyScalar(Math.min(vmax, dist * 0.8) / (dist || 1));
    this.vel.lerp(want, Math.min(1, dt * 1.6));
    this.pos.addScaledVector(this.vel, dt);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    // nose towards you (or the way it's going, flat out)
    const face = this.leaving ? Math.atan2(-this.vel.z, this.vel.x) : Math.atan2(-(you.z - this.pos.z), you.x - this.pos.x);
    this.yaw = wrap(this.yaw + clamp(wrap(face - this.yaw), -1.4 * dt, 1.4 * dt));
    const g = this.group;
    g.position.copy(this.pos);
    // nose down with speed, bank into the turns
    const fwd = (this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw)) / Math.max(1, vmax);
    const side = (this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw)) / Math.max(1, vmax);
    g.rotation.set(clamp(side * 0.35, -0.35, 0.35), this.yaw, -clamp(fwd * 0.3, -0.3, 0.3) + Math.sin(this.t * 1.3) * 0.02);
    this.rotor.rotation.y += dt * 38;
    this.tail.rotation.z += dt * 60;
    const ph = Math.floor(this.t * 3) % 2;
    this.red.material.emissiveIntensity = ph ? 8 : 0.3;
    this.blue.material.emissiveIntensity = ph ? 0.3 : 8;
    // the light: from under the nose to the water where you are
    const lx = this.leaving ? this.pos.x : you.x, lz = this.leaving ? this.pos.z : you.z;
    const wy = waves.sample(lx, lz, time, this.s).h;
    const top = this._t || (this._t = new THREE.Vector3());
    top.set(Math.cos(this.yaw) * 1.6, -1.0, -Math.sin(this.yaw) * 1.6).add(this.pos);
    const bot = this._b || (this._b = new THREE.Vector3());
    bot.set(lx, wy, lz);
    const len = top.distanceTo(bot);
    const lit = !this.leaving;
    this.cone.visible = this.pool.visible = lit;
    if (lit) {
      const r = 6 + len * 0.06;
      this.cone.position.copy(top);
      this.cone.scale.set(r, len, r);
      const dir = this._d || (this._d = new THREE.Vector3());
      dir.subVectors(top, bot).normalize(); // (the cone opens down its -Y)
      this.cone.quaternion.setFromUnitVectors(UP, dir);
      this.cone.material.opacity = 0.03 + 0.14 * night;
      this.pool.position.set(lx, wy + 0.08, lz);
      this.pool.scale.setScalar(r * 1.15);
      this.pool.material.opacity = 0.12 + 0.55 * night;
    }
    return hs;
  }
}
const UP = new THREE.Vector3(0, 1, 0);

export class Police {
  // world, waves, scene; harbour: Harbour City's walls (else null);
  // traffic: for the white water; on: does this map have police jobs
  constructor({ world, waves, scene, harbour, traffic, on }) {
    this.world = world;
    this.waves = waves;
    this.scene = scene;
    this.H = harbour || null;
    this.traffic = traffic;
    this.on = !!on;
    this.state = 'idle';
    this.boats = [];
    this.heli = null;
    this.onEvent = () => {};
    this.nav = { n: { x: 0, z: 0 }, clear: (x, z) => this.clear(x, z), grad: (x, z, o) => this.grad(x, z, o) };
    this.drop = null;
  }

  get busy() {
    return this.state === 'run';
  }

  // something to show (running, or the police heading off afterwards)
  get active() {
    return this.state !== 'idle';
  }

  fits(spec) {
    return (spec.L || 3) <= MAX_L;
  }

  // metres of open water around (x, z): negative on land
  clear(x, z) {
    if (Math.abs(x) > EDGE || Math.abs(z) > EDGE) return -50;
    if (!this.field) this.field = waterField((x, z) => this.world.depthAt(x, z), 1.8);
    let c = this.field(x, z);
    if (this.H) c = Math.min(c, this.H.dist(x, z));
    return c;
  }

  grad(x, z, o) {
    const e = 6;
    const gx = this.clear(x + e, z) - this.clear(x - e, z);
    const gz = this.clear(x, z + e) - this.clear(x, z - e);
    const l = Math.hypot(gx, gz) || 1;
    o.x = gx / l;
    o.z = gz / l;
    return o;
  }

  // the first job builds the boats and the map of the water
  ready() {
    if (this.heli) return;
    if (!this.field) this.field = waterField((x, z) => this.world.depthAt(x, z), 1.8);
    for (let i = 0; i < 4; i++) this.boats.push(new CopBoat(this.scene));
    this.heli = new Heli(this.scene);
  }

  // open water about R metres from (x, z), around the direction a (radians,
  // our yaw: (cos a, -sin a)), as near that direction as there is
  spot(x, z, a, R, need = 30) {
    for (let k = 0; k < 40; k++) {
      const da = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.22;
      const rr = R * (1 + ((k % 5) - 2) * 0.08);
      const sx = x + Math.cos(a + da) * rr, sz = z - Math.sin(a + da) * rr;
      if (this.clear(sx, sz) > need) return { x: sx, z: sz, yaw: Math.atan2(-(z - sz), x - sx) };
    }
    return null;
  }

  // is there land between the boat and you? (islands hide you)
  hidden(b, x, z) {
    for (let i = 1; i < 12; i++) {
      const f = i / 12;
      if (this.world.groundAt(b.x + (x - b.x) * f, b.z + (z - b.z) * f) > 1.2) return true;
    }
    return false;
  }

  // start a job where you are (p: your physics)
  start(id, p, spec) {
    const job = COP_JOBS.find((j) => j.id === id);
    if (!job || !this.on) return false;
    this.ready();
    this.clearAll();
    this.job = job;
    this.state = 'run';
    this.t = 0;
    this.heat = id === 'getaway' ? 1 : 2;
    this.lost = 0;
    this.bust = 0;
    this.result = null;
    this.drop = null;
    this.waves2 = 0; // reinforcements sent
    const back = Math.atan2(-p.vz, p.vx);
    const sp = Math.hypot(p.vx, p.vz);
    const behind = (sp > 3 ? back : p.yaw) + Math.PI;
    if (id === 'delivery') {
      // the drop: open water 0.9 to 1.4 km away (the clearest of a few tries)
      let best = null;
      for (let k = 0; k < 60; k++) {
        const a = Math.random() * Math.PI * 2, R = 900 + Math.random() * 500;
        const x = p.px + Math.cos(a) * R, z = p.pz - Math.sin(a) * R;
        const c = this.clear(x, z);
        if (c > 40 && (!best || c > best.c)) best = { x, z, c };
        if (best && best.c > 90) break;
      }
      if (!best) best = this.spot(p.px, p.pz, behind + Math.PI, 700, 30) || { x: p.px + 600, z: p.pz };
      this.drop = { x: best.x, z: best.z };
      this.dropD0 = Math.hypot(best.x - p.px, best.z - p.pz);
      this.limit = Math.round(this.dropD0 / Math.max(8, spec.top * 0.55) + 45);
      this.beacon(true);
    } else this.limit = id === 'getaway' ? 180 : WANTED_S;
    // the first police: behind you, coming (on a delivery: one behind you on
    // the way to the drop, one out to the side of it to cut you off)
    if (id === 'delivery') {
      const to = Math.atan2(-(this.drop.z - p.pz), this.drop.x - p.px);
      this.send(p, to + Math.PI, 190, spec);
      this.send(p, to + (Math.random() < 0.5 ? 0.85 : -0.85), 320, spec);
    } else {
      this.send(p, behind, id === 'getaway' ? 190 : 210, spec);
      if (id !== 'getaway') this.send(p, behind + 0.7, 260, spec);
    }
    this.onEvent('start', { job });
    return true;
  }

  // a police boat (if there's a free one) about R metres away from you
  send(p, a, R, spec) {
    const b = this.boats.find((q) => !q.on);
    if (!b) return null;
    const s = this.spot(p.px, p.pz, a, R) || this.spot(p.px, p.pz, a + Math.PI, R) || this.spot(p.px, p.pz, a, R * 0.6, 15);
    if (!s) return null;
    b.place(s.x, s.z, s.yaw, this.vmax(spec) * 0.7);
    return b;
  }

  // the police's top speed: a little under yours, more as the heat goes up
  vmax(spec) {
    const k = [0, 0.72, 0.82, 0.9][this.heat] || 0.9;
    return clamp((spec.top || 20) * k, 10, 62);
  }

  // (the drop's light column)
  beacon(on) {
    if (on && !this.col) {
      const g = new THREE.Group();
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(DROP_R * 0.55, DROP_R * 0.55, 140, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x3dff7a, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
      );
      col.position.y = 70;
      g.add(col);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(DROP_R, 0.5, 8, 48), new THREE.MeshBasicMaterial({ color: 0x3dff7a, toneMapped: false }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.4;
      g.add(ring);
      this.col = g;
      this.scene.add(g);
    }
    if (this.col) {
      this.col.visible = !!on && !!this.drop;
      if (this.drop) this.col.position.set(this.drop.x, 0, this.drop.z);
    }
  }

  clearAll() {
    for (const b of this.boats) b.off();
    if (this.heli) this.heli.off();
    this.beacon(false);
  }

  // called off (a teleport, the garage, a new craft): everything goes now
  cancel(reason = 'quiet') {
    if (this.state === 'idle') return;
    const was = this.state === 'run';
    this.state = 'idle';
    this.drop = null;
    this.clearAll();
    if (was) this.onEvent('cancel', { reason, job: this.job });
  }

  finish(why) {
    this.state = 'end';
    this.endT = 0;
    this.result = { why, job: this.job, t: this.t };
    for (const b of this.boats) if (b.on) b.mode = why === 'busted' ? 'hold' : 'leave';
    if (this.heli && this.heli.on) this.heli.leaving = true;
    this.beacon(false);
    this.onEvent(why, this.result);
  }

  // dt, time; p: your physics; spec: your craft; riding: on it and free to
  // go (not wiped out, not on foot); night: 0 to 1
  update(dt, time, p, spec, riding, night) {
    if (this.state === 'idle') return;
    const you = { x: p.px, z: p.pz, vx: p.vx, vz: p.vz };
    const sp = Math.hypot(p.vx, p.vz);
    const vmax = this.vmax(spec);
    let near = 1e9, nearB = null;
    if (this.state === 'run') {
      this.t += dt;
      const id = this.job.id;
      // the heat: more police as the job goes on
      if (id === 'getaway' && this.t > 45 && this.waves2 < 1) {
        this.waves2 = 1;
        this.heat = 2;
        if (this.send(p, Math.atan2(-p.vz, p.vx) + (Math.random() < 0.5 ? 0.9 : -0.9), 300, spec)) this.onEvent('backup', { heat: 2 });
      }
      if (id === 'delivery' && this.t > 25 && this.waves2 < 1) {
        this.waves2 = 1;
        // (one coming the other way, from the drop's side)
        const to = Math.atan2(-(this.drop.z - p.pz), this.drop.x - p.px);
        if (this.send(p, to + (Math.random() < 0.5 ? 0.4 : -0.4), Math.min(340, Math.max(160, (this.dropD || 340) * 0.7)), spec)) this.onEvent('backup', { heat: 2 });
      }
      if (id === 'wanted') {
        if (this.t > 35 && this.waves2 < 1) {
          this.waves2 = 1;
          this.heat = 3;
          this.send(p, Math.atan2(-p.vz, p.vx) + 0.8, 320, spec);
          const h = this.spot(p.px, p.pz, Math.atan2(-p.vz, p.vx) + Math.PI, 260, -999) || { x: p.px - 200, z: p.pz };
          this.heli.place(h.x, h.z, Math.atan2(-(p.pz - h.z), p.px - h.x));
          this.onEvent('heli', { heat: 3 });
        }
        if (this.t > 75 && this.waves2 < 2) {
          this.waves2 = 2;
          if (this.send(p, Math.atan2(-p.vz, p.vx) - 0.8, 320, spec)) this.onEvent('backup', { heat: 3 });
        }
      }
      // the police: one goes for where you'll be, the others for your sides
      // and ahead of you to box you in; close in, they all come for you
      const hx = sp > 2 ? p.vx / sp : Math.cos(p.yaw), hz = sp > 2 ? p.vz / sp : -Math.sin(p.yaw);
      let k = 0;
      for (const b of this.boats) {
        if (!b.on) continue;
        const d0 = Math.hypot(b.x - p.px, b.z - p.pz);
        const lead = clamp(d0 / Math.max(10, b.v + 4), 0, 2.2);
        let tx = p.px + p.vx * lead, tz = p.pz + p.vz * lead;
        if (d0 > 45) {
          const side = k === 1 ? 20 : k === 2 ? -20 : 0;
          const ahead = k === 3 ? 70 : 0;
          tx += -hz * side + hx * ahead;
          tz += hx * side + hz * ahead;
        } else {
          // close in: pull up alongside you, on whichever side it's on
          const s = (b.x - p.px) * -hz + (b.z - p.pz) * hx > 0 ? 1 : -1;
          tx += -hz * s * 6.5 + hx * 2;
          tz += hx * s * 6.5 + hz * 2;
        }
        // (a long way back: a little faster to catch up, but you can still get
        // away; not on a Getaway, where getting away is the job)
        const vm = d0 > 220 && id !== 'getaway' ? vmax * 1.05 : vmax;
        const d = b.drive(dt, tx, tz, vm, this.nav, this.boats, sp);
        if (d0 < near) {
          near = d0;
          nearB = b;
        }
        // stuck, or hopelessly far behind on a job you can't just lose them
        // on: brought back in somewhere out of sight
        if ((b.stuck > 5 && d0 > 140) || (id !== 'getaway' && d0 > 700)) {
          const s = this.spot(p.px, p.pz, Math.atan2(-p.vz, p.vx) + (k % 2 ? 1.1 : -1.1), 330);
          if (s) b.place(s.x, s.z, s.yaw, vmax * 0.8);
        }
        k++;
        void d;
      }
      // busted: one of them right on you, more so if you've stopped (or
      // fallen off, or got off)
      if (!riding && near < 60) this.bust += dt * 1.3;
      else if (near < BUST_R) this.bust += dt * (sp < 8 ? 1.4 : 0.7);
      else this.bust = Math.max(0, this.bust - dt * 0.8);
      if (this.bust >= BUST_S) return this.finish('busted');
      if (id === 'getaway') {
        // lost them: far from all of them, or hidden behind land from all
        let free = true;
        for (const b of this.boats) {
          if (!b.on) continue;
          const d0 = Math.hypot(b.x - p.px, b.z - p.pz);
          if (d0 < CLEAR_D && !(d0 > HIDE_D && this.hidden(b, p.px, p.pz))) {
            free = false;
            break;
          }
        }
        this.lost = free ? this.lost + dt : Math.max(0, this.lost - dt * 2);
        if (this.lost >= LOSE_S) return this.finish('escaped');
      } else if (id === 'delivery') {
        const dd = Math.hypot(this.drop.x - p.px, this.drop.z - p.pz);
        this.dropD = dd;
        if (dd < DROP_R && riding) return this.finish('delivered');
        this.col.children[0].material.opacity = 0.12 + 0.08 * Math.sin(this.t * 4);
      } else if (id === 'wanted' && this.t >= WANTED_S) return this.finish('survived');
      if (this.t >= this.limit) return this.finish('timeup');
    } else {
      // afterwards: they head off (or sit by you if they caught you), then go
      this.endT += dt;
      for (const b of this.boats) {
        if (!b.on) continue;
        const d0 = Math.hypot(b.x - p.px, b.z - p.pz);
        if (d0 < near) near = d0;
        if (b.mode === 'hold' && this.endT > 3.5) b.mode = 'leave';
        if (b.mode === 'hold') {
          const s = (b.x - p.px) * Math.sin(p.yaw) + (b.z - p.pz) * Math.cos(p.yaw) > 0 ? 1 : -1;
          b.drive(dt, p.px + Math.sin(p.yaw) * s * 7, p.pz + Math.cos(p.yaw) * s * 7, 6, this.nav, this.boats, 0);
        }
        else {
          b.leaveT += dt;
          const a = Math.atan2(-(b.z - p.pz), b.x - p.px);
          b.drive(dt, b.x + Math.cos(a) * 200, b.z - Math.sin(a) * 200, 16, this.nav, this.boats);
          if (d0 > 450 || b.leaveT > 25) b.off();
        }
      }
      if (this.heli && this.heli.on && this.endT > 15) this.heli.off();
      if (this.endT > 6 && !this.boats.some((b) => b.on) && !(this.heli && this.heli.on)) this.state = 'idle';
    }
    for (const b of this.boats) {
      if (!b.on) continue;
      b.pose(dt, time, this.waves);
      if (this.traffic && Math.hypot(b.x - p.px, b.z - p.pz) < 260) {
        b.heave = b.heave || 0;
        this.traffic.churn(b, dt);
      }
    }
    if (this.heli && this.heli.on) this.heli.update(dt, time, you, night, Math.max(30, vmax * 1.05), this.waves);
    this.near = near;
    this.nearB = nearB;
  }

  // the siren's loudness: 0 to 1 (by the nearest boat)
  siren() {
    if (this.state !== 'run') return 0;
    return clamp(1 - (this.near - 20) / 380, 0, 1);
  }

  // did you run into one? (like the traffic's)
  hit(px, py, pz) {
    if (this.state === 'idle') return null;
    for (const b of this.boats) {
      if (!b.on) continue;
      const rx = px - b.x, rz = pz - b.z;
      if (Math.abs(rx) > b.L && Math.abs(rz) > b.L) continue;
      const a = rx * b.dx + rz * b.dz, c = -rx * b.dz + rz * b.dx;
      const ha = b.L * 0.5 + 0.6, hb = b.B * 0.5 + 0.5;
      const e = (a / ha) ** 2 + (c / hb) ** 2;
      if (e >= 1 || py > b.heave + 1.8) continue;
      let na = a / (ha * ha), nc = c / (hb * hb);
      const nl = Math.hypot(na, nc) || 1;
      na /= nl;
      nc /= nl;
      return { nx: na * b.dx - nc * b.dz, nz: na * b.dz + nc * b.dx, pen: (1 - Math.sqrt(e)) * Math.min(ha, hb), vx: b.dx * b.v, vz: b.dz * b.v, boat: b };
    }
    return null;
  }

  // a bump from (or into) a police boat counts towards being busted
  bumped() {
    if (this.state === 'run') this.bust = Math.min(BUST_S - 0.05, this.bust + 0.5);
  }

  // for the mini map
  list() {
    const out = [];
    for (const b of this.boats) if (b.on) out.push({ x: b.x, z: b.z, dx: b.dx, dz: b.dz, L: b.L, B: b.B, type: 'patrol' });
    return out;
  }

  // the HUD: the job, the stars, what to do and how it's going (cam: the
  // camera's look direction, for the arrow to the drop)
  hud(el, p, cam) {
    const show = this.state !== 'idle';
    if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    if (!this.dom) {
      el.innerHTML = '<div class="cp-top"><b class="cp-name"></b><span class="cp-stars"></span></div>' +
        '<div class="cp-main"><span class="hud-arrow cp-arrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5 L22 12.5 H15.5 V22.5 H8.5 V12.5 H2 Z"/></svg></span><span class="cp-what"></span><b class="cp-num"></b></div>' +
        '<div class="cp-bar cp-lose"><i></i></div><div class="cp-bar cp-bust"><i></i></div>';
      this.dom = {
        name: el.querySelector('.cp-name'), stars: el.querySelector('.cp-stars'), what: el.querySelector('.cp-what'), num: el.querySelector('.cp-num'),
        arrow: el.querySelector('.cp-arrow'), lose: el.querySelector('.cp-lose'), loseI: el.querySelector('.cp-lose i'), bust: el.querySelector('.cp-bust'), bustI: el.querySelector('.cp-bust i'),
      };
      this.cache = {};
    }
    const D = this.dom, C = this.cache;
    const set = (k, node, v) => {
      if (C[k] !== v) {
        C[k] = v;
        node.textContent = v;
      }
    };
    const id = this.job.id;
    set('name', D.name, this.job.name);
    set('stars', D.stars, '★'.repeat(this.heat) + '☆'.repeat(3 - this.heat));
    let what = '', num = '';
    const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
    if (this.state === 'end') {
      const r = this.result.why;
      what = { escaped: 'LOST THEM', delivered: 'DELIVERED', survived: 'STAYED FREE', busted: 'BUSTED', timeup: 'TIME UP' }[r] || '';
      num = r === 'busted' || r === 'timeup' ? '' : clock(this.result.t);
    } else if (id === 'getaway') {
      what = this.lost > 0.05 ? 'LOSING THEM' : 'LOSE THE POLICE';
      num = this.lost > 0.05 ? (LOSE_S - this.lost).toFixed(1) + ' s' : clock(Math.max(0, this.limit - this.t));
    } else if (id === 'delivery') {
      const d = this.dropD || 0;
      what = 'DROP';
      num = (d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m') + ' · ' + clock(Math.max(0, this.limit - this.t));
    } else {
      what = 'STAY FREE';
      num = clock(Math.max(0, WANTED_S - this.t));
    }
    set('what', D.what, what);
    set('num', D.num, num);
    const arrow = this.state === 'run' && id === 'delivery' && this.drop;
    D.arrow.style.display = arrow ? '' : 'none';
    if (arrow) {
      const dx = this.drop.x - p.px, dz = this.drop.z - p.pz;
      const ang = Math.atan2(dx * cam.z - dz * cam.x, dx * cam.x + dz * cam.z);
      D.arrow.style.transform = `rotate(${(ang * 180) / Math.PI}deg)`;
    }
    const lose = this.state === 'run' && id === 'getaway';
    D.lose.style.display = lose ? '' : 'none';
    if (lose) D.loseI.style.width = Math.round((this.lost / LOSE_S) * 100) + '%';
    const bust = this.state === 'run' && this.bust > 0.02;
    D.bust.style.display = bust ? '' : 'none';
    if (bust) D.bustI.style.width = Math.round((this.bust / BUST_S) * 100) + '%';
    el.classList.toggle('win', this.state === 'end' && this.result.why !== 'busted' && this.result.why !== 'timeup');
    el.classList.toggle('bad', this.state === 'end' && (this.result.why === 'busted' || this.result.why === 'timeup'));
  }
}
