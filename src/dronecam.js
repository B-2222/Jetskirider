// The drone camera: a camera drone flying behind and above whatever you ride,
// far further out than the chase cameras go. It flies like one: it takes a
// moment to catch up when you take off, swings round behind you slowly when
// you turn, and climbs over a hill sooner than lose sight of you.
//
// How far out it flies is yours to pick (the mouse wheel, - and =, a drag up
// or down on the picture, the right stick): from just past the wide camera
// to about 110 m out from a jet ski, high enough to see the bay around you. The pick is kept between visits.
//
// main.js's updateCamera hands over to update() when the drone is the camera.
import * as THREE from 'three';
import { clamp, wrapAngle } from './util.js';
import { kv } from './storage.js';

// its place in the camera list (after the side camera)
export const DRONE_CAM = 6;

const Z_MIN = 0.6, Z_MAX = 7;
// off to one side of dead astern, so the spray you throw up is beside you in
// the picture and not between you and the camera
const SIDE = 0.5;
const R0 = 16; // metres out from a jet ski at zoom 1
const R_MAX = 340;
const KEY = 'jetski-rider-dronezoom';

export class DroneCam {
  constructor() {
    let z = 1;
    try {
      z = parseFloat(kv.getItem(KEY)) || 1;
    } catch {
      /* storage switched off */
    }
    this.zoom = clamp(z, Z_MIN, Z_MAX);
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.yaw = 0;
    this.fresh = true;
    this._des = new THREE.Vector3();
    this._la = new THREE.Vector3();
    this._saveT = 0;
  }

  // just switched to: it flies out from where the camera was
  start() {
    this.fresh = true;
  }

  // further out (k > 1) or closer in
  zoomBy(k) {
    const z = clamp(this.zoom * k, Z_MIN, Z_MAX);
    if (z === this.zoom) return;
    this.zoom = z;
    clearTimeout(this._saveT);
    this._saveT = setTimeout(() => {
      try {
        kv.setItem(KEY, this.zoom.toFixed(3));
      } catch {
        /* storage switched off */
      }
    }, 600);
  }

  // how far out it is flying now, in metres (for the hint)
  range(spec) {
    const k = this.size(spec);
    // (a ship: the furthest it goes is further too)
    return Math.min(Math.max(R_MAX, R0 * k * 2.2), R0 * k * this.zoom);
  }

  // a boat is far bigger than a ski: the drone stands off further
  size(spec) {
    return spec.boat ? 0.55 + 0.45 * Math.max(1, spec.L / 4.6) : 1;
  }

  // g: the game; target: what it films (the craft); c: the game's camera
  // state (c.yaw already follows the way the craft is going); p, spec: the
  // craft it films (a mate's boat, when you hold its wheel)
  update(g, dt, snap, look, target, p = g.phys, spec = g.spec) {
    const cam = g.camera, c = g.cam, W = g.world;
    const k = this.size(spec);
    const R = this.range(spec);
    // the higher it flies, the more it looks down
    const el = 0.46 + 0.48 * clamp(Math.log(this.zoom / Z_MIN) / Math.log(Z_MAX / Z_MIN), 0, 1);
    if (this.fresh || snap) this.yaw = c.yaw;
    // round behind you, in its own time
    else this.yaw += wrapAngle(c.yaw - this.yaw) * (1 - Math.exp(-dt * 1.15));
    const yaw = this.yaw + SIDE + c.userYaw + (look ? Math.PI : 0);
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    const des = this._des.set(target.x - fx * R * Math.cos(el), target.y + R * Math.sin(el), target.z - fz * R * Math.cos(el));
    // over whatever stands between it and you: a hill, a cliff, a dune
    let top = Math.max(W.waterHeight(des.x, des.z, p.time), W.groundAt(des.x, des.z)) + 2.5;
    for (let i = 1; i <= 6; i++) {
      const t = i / 7;
      const x = target.x + (des.x - target.x) * t, z = target.z + (des.z - target.z) * t;
      const need = target.y + (W.groundAt(x, z) + 1.2 - target.y) / t;
      if (need > top) top = need;
    }
    if (des.y < top) des.y = Math.min(top, target.y + R * 1.6);
    // what it looks at: you, and a little of what you are heading into
    const lead = clamp(0.3 * Math.sqrt(k), 0, 1.2);
    const la = this._la.set(target.x + clamp(p.vx * lead, -14, 14), target.y + 0.7 * k, target.z + clamp(p.vz * lead, -14, 14));
    if (snap) {
      this.pos.copy(des);
      this.look.copy(la);
    } else {
      if (this.fresh) {
        // (from wherever the last camera was)
        this.pos.copy(cam.position);
        this.look.copy(c.look);
      }
      // (it catches up: a touch behind when you take off, level when you cruise)
      const a = 1 - Math.exp(-dt * 3.2);
      this.pos.x += (des.x - this.pos.x) * a;
      this.pos.z += (des.z - this.pos.z) * a;
      this.pos.y += (des.y - this.pos.y) * (1 - Math.exp(-dt * 2.4));
      this.look.lerp(la, 1 - Math.exp(-dt * 7));
    }
    this.fresh = false;
    // (never under the water or in the ground)
    const floor = Math.max(W.waterHeight(this.pos.x, this.pos.z, p.time), W.groundAt(this.pos.x, this.pos.z)) + 0.6;
    if (this.pos.y < floor) this.pos.y = floor;
    cam.position.copy(this.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    // (the other cameras pick up from here when you switch back)
    c.pos.copy(this.pos);
    c.look.copy(this.look);
  }
}
