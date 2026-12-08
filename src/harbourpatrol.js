// The Harbour Patrol: a fast black RIB waiting by the marina. Go over 5 knots
// inside the yellow no-wake buoys and it comes after you, light bar flashing.
// It keeps clear of the quay walls (it knows the harbour), and it is quick,
// but not as quick as a fast ski. Get caught (stay close to it for a couple of
// seconds) and you are fined; get well clear of it and you get a bonus.
import * as THREE from 'three';
import { buildPatrol } from './boatmodels.js';
import { spinProps } from './boatmotors.js';
import { NO_WAKE } from './harbour.js';

const KNOT = 0.5144;
const HOME = { x: -455, z: -150, yaw: Math.PI / 2 }; // moored just outside the buoys

export class HarbourPatrol {
  constructor({ scene, harbour, waves }) {
    this.H = harbour;
    this.waves = waves;
    const b = buildPatrol();
    this.b = b;
    this.group = new THREE.Group();
    b.group.position.y = -0.35;
    this.group.add(b.group);
    scene.add(this.group);
    this.x = HOME.x;
    this.z = HOME.z;
    this.yaw = HOME.yaw;
    this.v = 0;
    this.state = 'moor';
    this.fast = 0; // seconds over the limit in the zone
    this.close = 0; // seconds right on your tail
    this.t = 0;
    this.cool = 0;
    this.s = {};
    this.n = { x: 0, z: 0 };
    this.onEvent = () => {};
  }

  inZone(x, z) {
    return x > NO_WAKE.x0 && x < NO_WAKE.x1 && z > NO_WAKE.z0 && z < NO_WAKE.z1;
  }

  // steer toward (tx, tz) at up to vmax, keeping off the walls
  drive(dt, tx, tz, vmax) {
    let dx = tx - this.x, dz = tz - this.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    // feel ahead for the walls and lean away from them
    const hx = Math.cos(this.yaw), hz = -Math.sin(this.yaw);
    const look = 10 + this.v * 1.2;
    const wall = this.H.dist(this.x + hx * look, this.z + hz * look);
    if (wall < 14) {
      this.H.normal(this.x + hx * look, this.z + hz * look, this.n);
      const k = Math.min(1, (14 - wall) / 10);
      dx += this.n.x * k * 2.2;
      dz += this.n.z * k * 2.2;
    }
    const want = Math.atan2(-dz, dx);
    let e = want - this.yaw;
    e = Math.atan2(Math.sin(e), Math.cos(e));
    const rate = 1.3 * Math.min(1, 0.3 + this.v / 8);
    this.yaw += Math.max(-rate * dt, Math.min(rate * dt, e * 2.5));
    const vT = Math.min(vmax, d < 30 ? Math.max(3, d * 0.6) : vmax) * (1 - Math.min(0.6, Math.abs(e) * 0.5));
    this.v += Math.max(-8 * dt, Math.min(6 * dt, vT - this.v));
    this.x += Math.cos(this.yaw) * this.v * dt;
    this.z += -Math.sin(this.yaw) * this.v * dt;
    // never inside a wall
    const w = this.H.dist(this.x, this.z);
    if (w < 3) {
      this.H.normal(this.x, this.z, this.n);
      this.x += this.n.x * (3 - w);
      this.z += this.n.z * (3 - w);
      this.v *= 0.9;
    }
    return d;
  }

  // you: { x, z, speed }, riding: is the player out on the water
  update(dt, time, you, riding) {
    this.t += dt;
    this.cool -= dt;
    if (riding && this.state === 'moor' && this.cool <= 0) {
      if (this.inZone(you.x, you.z) && you.speed > 5 * KNOT) this.fast += dt;
      else this.fast = Math.max(0, this.fast - dt * 0.5);
      if (this.fast > 1.2) {
        this.state = 'chase';
        this.chaseT = 0;
        this.close = 0;
        this.fast = 0;
        this.onEvent('start');
      }
    }
    if (this.state === 'chase') {
      this.chaseT += dt;
      // aim a little ahead of you
      const d = this.drive(dt, you.x + (you.vx || 0) * 0.8, you.z + (you.vz || 0) * 0.8, 24);
      if (!riding) this.close += dt * 2;
      else if (d < 14) this.close += dt;
      else this.close = Math.max(0, this.close - dt * 0.5);
      if (this.close > 2.2) {
        this.state = 'return';
        this.cool = 20;
        this.onEvent('caught');
      } else if (d > 380 || this.chaseT > 50) {
        this.state = 'return';
        this.cool = 30;
        this.onEvent('escaped');
      }
    } else if (this.state === 'return') {
      const d = this.drive(dt, HOME.x, HOME.z, 9);
      if (d < 6) {
        this.state = 'moor';
        this.v = 0;
      }
    } else {
      // moored: swing gently back to the berth
      this.drive(dt, HOME.x, HOME.z, 1.5);
      if (Math.hypot(HOME.x - this.x, HOME.z - this.z) < 4) {
        this.v *= Math.exp(-dt * 2);
        this.yaw += (HOME.yaw - this.yaw) * Math.min(1, dt);
      }
    }
    // ride the water
    this.waves.sample(this.x, this.z, time, this.s);
    const g = this.group;
    g.position.set(this.x, this.s.h, this.z);
    g.rotation.set(0, this.yaw, 0);
    g.rotateZ(Math.min(0.12, this.v * 0.006) - (this.s.nx || 0) * 0.3);
    g.rotateX((this.s.nz || 0) * 0.3);
    // the light bar flashes while it is after you
    const on = this.state === 'chase';
    if (this.b.bar) {
      const f = on ? (Math.sin(this.t * 18) > 0 ? 9 : 0.5) : 0.2;
      this.b.bar.material.emissiveIntensity = f;
    }
    spinProps(this.b.drives, 12 + this.v * 9, dt);
  }

  // for the mini map and the wakes
  info() {
    return { x: this.x, z: this.z, dx: Math.cos(this.yaw), dz: -Math.sin(this.yaw), v: this.v, chasing: this.state === 'chase' };
  }
}
