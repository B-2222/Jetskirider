// Boat trailers. A galvanised trailer on the tow ball with a jet ski or a
// small boat on it. It follows the hitch on its drawbar and one axle (or
// two close together), so backing it up is as twitchy as the real thing,
// it sits on the ground under its own wheels, and down the boat ramp the
// boat floats off once the bunks are deep enough under the water.
//
// Frame: the trailer's own +X points at the tow ball, +Y up, +Z right,
// origin at the ball. The boat sits bow forward against the winch post.

import * as THREE from 'three';
import { JetskiModel } from './jetski.js';
import { BoatModel } from './boatmodels.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// what fits on a trailer: skis and boats up to about 13.5 m (the big
// ones on three axles)
export const canTrailer = (spec) => !!spec && !spec.car && spec.L <= 13.5 && spec.B <= 3.6;

// the trailer's sizes for this boat
export function trailerDims(spec) {
  const boat = !!(spec && spec.boat);
  const L = spec ? spec.L : 3.3;
  const R = boat ? 0.34 : 0.28;
  return {
    boat,
    L,
    Lt: 0.9 + L * 0.58, // the ball to the axle (the middle of a tandem)
    boatX: -0.95 - L / 2, // where the boat's middle sits
    tandem: boat,
    axles: !boat ? 1 : L > 9.5 ? 3 : 2,
    R,
    track: boat ? 1.95 : 1.55,
    spring: 0.13, // the frame above the axle
    frameEnd: -(0.95 + L * 0.96),
    bunkY: boat ? 0.26 : 0.2, // bunk tops above the frame
    bunkZ: boat ? 0.52 : 0.3,
    mass: boat ? 500 + L * 45 : 230, // the trailer itself
    floatAt: boat ? 0.3 + L * 0.02 : 0.28, // bunks this far under the water and it floats off
  };
}

const MAT = {
  galv: new THREE.MeshStandardMaterial({ color: 0xb4b9bd, roughness: 0.45, metalness: 0.7 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.85 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x1a1a1b, roughness: 0.92 }),
  carpet: new THREE.MeshStandardMaterial({ color: 0x2f3a33, roughness: 1 }),
  red: new THREE.MeshStandardMaterial({ color: 0xc81a1a, roughness: 0.3, emissive: 0x3a0000 }),
  amber: new THREE.MeshStandardMaterial({ color: 0xe08a22, roughness: 0.3, emissive: 0x2a1500 }),
};

function mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const boxG = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
function bar(a, b, r) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}
function mergeG(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const a of ['position', 'normal']) {
    let n = 0;
    for (const g of geos) n += g.getAttribute(a).array.length;
    const arr = new Float32Array(n);
    let o = 0;
    for (const g of geos) {
      arr.set(g.getAttribute(a).array, o);
      o += g.getAttribute(a).array.length;
    }
    out.setAttribute(a, new THREE.BufferAttribute(arr, 3));
  }
  return out;
}

// the trailer's own model (no boat): frame, drawbar, axle(s), wheels,
// guards, bunks, winch post, lights
export function trailerModel(D) {
  const g = new THREE.Group();
  const zr = D.track / 2 - 0.27; // the side rails
  const x0 = -1.15, x1 = D.frameEnd;
  const galv = [];
  // drawbar: an A-frame from the coupler to the frame
  galv.push(bar([-0.15, 0, 0], [x0, 0, -zr], 0.04), bar([-0.15, 0, 0], [x0, 0, zr], 0.04));
  galv.push(boxG(0.3, 0.09, 0.12, -0.08, 0.0, 0)); // the coupler
  galv.push(boxG(0.18, 0.09, 0.09, -0.2, -0.02, 0));
  // the frame: two rails and cross members
  for (const s of [-1, 1]) galv.push(boxG(x0 - x1, 0.1, 0.07, (x0 + x1) / 2, 0, s * zr));
  const nX = Math.max(3, Math.round((x0 - x1) / 1.1));
  for (let k = 0; k <= nX; k++) galv.push(boxG(0.06, 0.07, zr * 2, x0 + ((x1 - x0) * k) / nX, 0, 0));
  // the winch post and bow stop
  const post = -0.95;
  const top = D.bunkY + (D.boat ? 0.55 : 0.32);
  galv.push(boxG(0.08, top + 0.05, 0.08, post, top / 2, 0));
  galv.push(bar([post, 0, 0], [post - 0.6, 0, 0], 0.03));
  galv.push(bar([post - 0.6, 0, 0], [post, top * 0.8, 0], 0.025));
  // the bunk brackets
  for (const bx of [x0 - 0.3, (x0 + x1) / 2, x1 + 0.3]) for (const s of [-1, 1]) galv.push(boxG(0.05, D.bunkY, 0.05, bx, D.bunkY / 2, s * D.bunkZ));
  // the axle(s) and leaf springs
  const nA = D.axles || (D.tandem ? 2 : 1);
  const axles = [];
  for (let k = 0; k < nA; k++) axles.push(-D.Lt + (k - (nA - 1) / 2) * -0.9);
  for (const ax of axles) {
    galv.push(bar([ax, -D.spring, -D.track / 2], [ax, -D.spring, D.track / 2], 0.035));
    for (const s of [-1, 1]) galv.push(boxG(0.8, 0.05, 0.06, ax, -D.spring / 2, s * zr));
  }
  // guards over the wheels
  for (const s of [-1, 1]) {
    const xa = axles[0], xb = axles[axles.length - 1];
    const len = xa - xb + D.R * 2.4;
    galv.push(boxG(len, 0.02, 0.3, (xa + xb) / 2, D.R - D.spring + 0.1, s * (D.track / 2)));
    galv.push(boxG(0.02, 0.2, 0.3, (xa + xb) / 2 + len / 2, D.R - D.spring, s * (D.track / 2)));
    galv.push(boxG(0.02, 0.2, 0.3, (xa + xb) / 2 - len / 2, D.R - D.spring, s * (D.track / 2)));
  }
  // the rear light bar
  galv.push(boxG(0.05, 0.05, zr * 2 + 0.3, x1 - 0.05, 0.02, 0));
  g.add(mesh(mergeG(galv), MAT.galv));
  // the winch drum and strap
  g.add(mesh(mergeG([new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10).rotateX(Math.PI / 2).translate(post + 0.05, top - 0.08, 0), boxG(0.06, 0.12, 0.12, post - 0.04, top + 0.02, 0)]), MAT.dark));
  // the bunks (carpeted boards)
  const bunks = [];
  for (const s of [-1, 1]) bunks.push(boxG(x0 - x1 + 0.2, 0.06, 0.12, (x0 + x1) / 2 - 0.1, D.bunkY, s * D.bunkZ));
  g.add(mesh(mergeG(bunks), MAT.carpet));
  // lights
  const red = [], amb = [];
  for (const s of [-1, 1]) {
    red.push(boxG(0.03, 0.08, 0.14, x1 - 0.08, 0.05, s * (zr + 0.12)));
    amb.push(boxG(0.03, 0.05, 0.05, x1 - 0.08, 0.05, s * (zr + 0.22)));
  }
  g.add(mesh(mergeG(red), MAT.red), mesh(mergeG(amb), MAT.amber));
  // the jockey wheel by the coupler (wound up)
  g.add(mesh(mergeG([new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8).translate(-0.6, 0.05, 0.16), new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10).rotateX(Math.PI / 2).translate(-0.6, -0.2, 0.16)]), MAT.dark));
  // wheels
  const wheels = [];
  const tyreG = new THREE.CylinderGeometry(D.R, D.R, 0.19, 18).rotateX(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(D.R * 0.62, D.R * 0.62, 0.2, 14).rotateX(Math.PI / 2);
  for (const ax of axles) {
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(ax, -D.spring, s * (D.track / 2));
      w.add(mesh(tyreG, MAT.tyre), mesh(rimG, MAT.galv));
      g.add(w);
      wheels.push(w);
    }
  }
  return { group: g, wheels };
}

// the boat for the trailer (plain colours, no rider), and how far its
// bottom sits below its own origin
export function boatOnTrailer(spec, cw) {
  const m = spec.boat ? new BoatModel(spec, cw) : new JetskiModel(spec, cw || spec.colorways[0]);
  m.group.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(m.group);
  return { model: m, bottom: bb.min.y };
}

export class Trailer {
  // spec: the boat on it (or null for an empty one); cw: its colourway
  constructor(spec, cw) {
    this.D = trailerDims(spec);
    this.group = new THREE.Group();
    const t = trailerModel(this.D);
    this.group.add(t.group);
    this.wheels = t.wheels;
    this.spec = null;
    this.cw = cw;
    this.boat = null;
    this.setBoat(spec, cw);
    this.hitched = true;
    this.ax = 0;
    this.az = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.H = new THREE.Vector3();
    this.spin = 0;
    this.q = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, 'YZX');
  }

  // put a boat on (or take it off: null)
  setBoat(spec, cw) {
    if (this.boat) {
      this.group.remove(this.boat.model.group);
      this.boat.model.dispose && this.boat.model.dispose();
      this.boat = null;
    }
    this.spec = spec || null;
    this.cw = cw;
    if (!spec) return;
    this.boat = boatOnTrailer(spec, cw);
    const D = this.D;
    this.boat.model.group.position.set(D.boatX, D.bunkY + 0.03 - this.boat.bottom, 0);
    this.group.add(this.boat.model.group);
  }

  get mass() {
    return this.D.mass + (this.spec ? this.spec.mass : 0);
  }

  // drop it straight behind a hitch at (x, z) facing yaw
  place(H, yaw, ground) {
    this.yaw = yaw;
    this.ax = H.x - Math.cos(yaw) * this.D.Lt;
    this.az = H.z + Math.sin(yaw) * this.D.Lt;
    this.H.copy(H);
    this.update(0, this.hitched ? H : null, yaw, ground);
  }

  // H: the tow ball (world) when hitched, else null; carYaw: the car's
  // heading (for the jackknife stop); ground(x, z): the ground's height
  update(dt, H, carYaw, ground) {
    const D = this.D;
    const ax0 = this.ax, az0 = this.az;
    if (H) {
      // the axle trails the ball at the drawbar's length
      const dx = H.x - this.ax, dz = H.z - this.az;
      const l = Math.hypot(dx, dz) || 1e-6;
      this.ax = H.x - (dx / l) * D.Lt;
      this.az = H.z - (dz / l) * D.Lt;
      let yaw = Math.atan2(-(H.z - this.az), H.x - this.ax);
      // the drawbar hits the car before it can fold right round
      const rel = wrap(yaw - carYaw);
      const lim = 1.3;
      if (Math.abs(rel) > lim) {
        yaw = carYaw + Math.sign(rel) * lim;
        this.ax = H.x - Math.cos(yaw) * D.Lt;
        this.az = H.z + Math.sin(yaw) * D.Lt;
      }
      this.yaw = yaw;
      this.H.copy(H);
    }
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    const rx = -fz, rz = fx;
    const ht = D.track / 2;
    const yl = ground(this.ax - rx * ht, this.az - rz * ht), yr = ground(this.ax + rx * ht, this.az + rz * ht);
    const axY = (yl + yr) / 2 + D.R + D.spring;
    if (!H) {
      // unhitched: the front rests on the jockey wheel
      this.H.x = this.ax + fx * D.Lt;
      this.H.z = this.az + fz * D.Lt;
      this.H.y = ground(this.H.x, this.H.z) + 0.42;
    }
    this.pitch = Math.atan2(this.H.y - axY, D.Lt);
    this.roll = Math.atan2(yl - yr, D.track);
    // the wheels roll with the axle
    const moved = (this.ax - ax0) * fx + (this.az - az0) * fz;
    this.spin -= moved / D.R;
    for (const w of this.wheels) w.rotation.z = this.spin;
    this.group.position.copy(this.H);
    this._e.set(this.roll, this.yaw, this.pitch, 'YZX');
    this.group.quaternion.setFromEuler(this._e);
    void dt;
  }

  // set straight from what another player sent
  pose(x, y, z, yaw, pitch, roll) {
    this.H.set(x, y, z);
    this.yaw = yaw;
    this.pitch = pitch;
    this.roll = roll;
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    const ax = x - fx * this.D.Lt, az = z - fz * this.D.Lt;
    const moved = (ax - this.ax) * fx + (az - this.az) * fz;
    if (Math.abs(moved) < 5) this.spin -= moved / this.D.R;
    this.ax = ax;
    this.az = az;
    for (const w of this.wheels) w.rotation.z = this.spin;
    this.group.position.copy(this.H);
    this._e.set(roll, yaw, pitch, 'YZX');
    this.group.quaternion.setFromEuler(this._e);
  }

  // a point on the trailer (its own frame) in the world
  toWorld(x, y, z, out) {
    out.set(x, y, z).applyQuaternion(this.group.quaternion).add(this.group.position);
    return out;
  }

  // the boat's middle on the bunks, in the world
  boatSpot(out) {
    const D = this.D;
    return this.toWorld(D.boatX, D.bunkY + 0.03 - (this.boat ? this.boat.bottom : 0), 0, out);
  }

  // how deep the bunks under the boat's middle are in the water (sea level 0)
  bunkDepth(level = 0) {
    const p = this.toWorld(this.D.boatX, this.D.bunkY, 0, this._p || (this._p = new THREE.Vector3()));
    return level - p.y;
  }

  floats(level = 0) {
    return !!this.spec && this.bunkDepth(level) > this.D.floatAt;
  }

  // ready to take this boat: empty, the bunks wet, and the boat lined up
  // over them, slow, bow to the winch
  canLoad(spec, px, pz, yaw, speed, level = 0) {
    if (this.spec || !canTrailer(spec)) return false;
    if (trailerDims(spec).boat !== this.D.boat) return false;
    if (this.bunkDepth(level) < 0.1) return false;
    const p = this.toWorld(this.D.boatX, 0, 0, this._q || (this._q = new THREE.Vector3()));
    return Math.hypot(px - p.x, pz - p.z) < Math.max(2.5, spec.L * 0.4) && speed < 3 && Math.abs(wrap(yaw - this.yaw)) < 0.7;
  }

  // what others online need to draw it
  // (forSpec: the boat this trailer was made for, on it or not; cwI: the
  // colourway of the ski on it)
  look(forSpec, cwI = 0) {
    return [+this.H.x.toFixed(2), +this.H.y.toFixed(2), +this.H.z.toFixed(2), +this.yaw.toFixed(3), +this.pitch.toFixed(3), +this.roll.toFixed(3), this.spec ? this.spec.id : '', forSpec ? forSpec.id : '', cwI | 0];
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}

void clamp;
