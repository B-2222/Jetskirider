// The police, and the things a police mission puts on the water.
//
//   CopSki   a police jet ski and its rider: quick, turns nearly as hard as
//            you, hops off the swell. Drawn the way another rider online is
//            (the same model, rider, rooster tail and white water).
//   CopBoat  the patrol boat: heavy, wide turns, and what a roadblock is
//            made of.
//   Heli     the helicopter and its searchlight.
//   Beacon   a column of light on the water (a drop, a checkpoint).
//   Camera   a speed camera on a buoy: it flashes when you set it off.
//
// None of them has real physics: each steers for a spot round the land with
// the water map the boat traffic uses, and rides the swell where it is.

import * as THREE from 'three';
import { buildPatrol } from './boatmodels.js';
import { spinProps } from './boatmotors.js';
import { Remote } from './multiplayer.js';
import { JetskiModel } from './jetski.js';
import { Rider } from './rider.js';
import { skiById } from './specs.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const UP = new THREE.Vector3(0, 1, 0);
const RED = 0xff2a3a, BLUE = 0x2a5cff;

// the police skis: white over blue with a yellow flash, and the crew's kit
const COP_SKI = 'rxt';
const COP_CW = { name: 'Police', hull: 0xf2f4f6, deck: 0x1336a8, accent: 0xffd21f, seat: 0x10141c, trim: 0xffd21f };
const COP_KIT = { pattern: 'reflect', vest: '#10204a', panel: '#ffd21f', text: '#ffffff', chest: '#ffffff', tee: 0x10204a, shorts: '#10204a', shortsPanel: '#1336a8', stripe: '#ffd21f', cap: 0xf2f4f6, accent: 0xffd21f, gloves: 0x0c0d0f, shoe: 0x0c0d0f };
const CREW = [
  { skin: 2, hair: 'short', hairC: 1, hat: 'front', shades: true, beard: 'none' },
  { skin: 4, hair: 'buzz', hairC: 0, hat: 'front', shades: true, beard: 'stubble' },
  { skin: 0, hair: 'bun', hairC: 4, hat: 'front', shades: true, beard: 'none' },
  { skin: 3, hair: 'short', hairC: 0, hat: 'front', shades: false, beard: 'full' },
];

// "POLICE" for the boats' cabins and the skis' light masts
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

let glowTex = null;
function glow() {
  if (!glowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
  }
  return glowTex;
}

// Red and blue lamps that strobe in turn, each with a glow you can see from
// right across the bay. w: how far apart the two lamps are; s: their size.
export function lightBar(w = 0.5, s = 1) {
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.16 * s, 0.09 * s, 0.2 * s);
  const lamp = (c, z) => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 4, roughness: 0.3 }));
    m.position.z = z;
    const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
    g.position.z = z;
    group.add(m, g);
    return { m, g };
  };
  const red = lamp(RED, -w / 2), blue = lamp(BLUE, w / 2);
  let t = Math.random() * 3;
  return {
    group,
    // on: flashing; dist: how far the camera is (the glow keeps its size on screen)
    flash(dt, on, dist = 30) {
      t += dt;
      const k = Math.floor(t * 11) % 8;
      const r = on && (k === 0 || k === 2), b = on && (k === 4 || k === 6);
      red.m.material.emissiveIntensity = r ? 9 : 0.25;
      blue.m.material.emissiveIntensity = b ? 9 : 0.25;
      const sz = clamp(dist * 0.035, 0.9, 9) * s;
      red.g.visible = r;
      blue.g.visible = b;
      if (r) red.g.scale.setScalar(sz);
      if (b) blue.g.scale.setScalar(sz);
    },
    dispose() {
      geo.dispose();
      for (const l of [red, blue]) {
        l.m.material.dispose();
        l.g.material.dispose();
      }
    },
  };
}

// a police ski as the game draws another rider: posed by us, not by a mate
class CopRider extends Remote {
  constructor(mp, id) {
    super(mp, id);
    this.sample = () => true;
    this.tag.hidden = true;
    this.state = { m: mp.game.mapId, st: 0, pw: 0, tr: 0, ln: 0, li: 0, a: 0, w: 0, f: 0 };
  }

  dress(char) {
    const spec = skiById(COP_SKI);
    this.skiId = spec.id;
    this.cw = 0;
    this.spec = spec;
    this.lookKey = 'police';
    this.bike = false;
    this.model = new JetskiModel(spec, COP_CW);
    this.riderLk = { ...COP_CW, trim: COP_KIT.accent, kit: COP_KIT, char };
    this.rider = new Rider(this.riderLk);
    this.group.add(this.model.group, this.rider.group);
    this.applyEnv();
  }
}

// ------------------------------------------------------------- a police ski
export class CopSki {
  constructor(game, i) {
    this.g = game;
    this.i = i;
    this.type = 'ski';
    this.L = 3.45;
    this.B = 1.26;
    this.on = false;
    this.R = null;
    this.s = {};
    this.x = this.z = this.y = 0;
    this.yaw = 0;
    this.v = 0;
    this.dx = 1;
    this.dz = 0;
  }

  // (its craft and rider: built the first time it is sent out)
  build() {
    if (this.R) return;
    const R = new CopRider(this.g.mp, 'cop-' + this.i);
    R.dress(CREW[this.i % CREW.length]);
    // a short mast behind the seat: the lamps, and POLICE on a plate under them
    const A = R.model.anchors;
    const mast = new THREE.Group();
    mast.position.set(A.seatPax.x - 0.42, A.seatPax.y - 0.12, 0);
    const dark = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.5, metalness: 0.4 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.62, 8), dark);
    pole.position.y = 0.31;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.6), dark);
    bar.position.y = 0.62;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.11), new THREE.MeshBasicMaterial({ map: decal(), toneMapped: false, side: THREE.DoubleSide }));
    plate.position.set(-0.03, 0.5, 0);
    plate.rotation.y = -Math.PI / 2; // (faces whoever is behind it, and you as it comes at you)
    this.bar = lightBar(0.36, 0.9);
    this.bar.group.position.y = 0.68;
    mast.add(pole, bar, plate, this.bar.group);
    mast.traverse((o) => {
      if (o.isMesh && o !== plate) o.castShadow = true;
    });
    R.model.group.add(mast);
    this.mastMats = [dark, plate.material];
    this.mastGeos = [pole.geometry, bar.geometry, plate.geometry];
    R.group.visible = false;
    this.R = R;
    this._eu = new THREE.Euler(0, 0, 0, 'YZX');
  }

  place(x, z, yaw, v = 0) {
    this.build();
    this.on = true;
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.v = v;
    this.dx = Math.cos(yaw);
    this.dz = -Math.sin(yaw);
    this.vx = this.dx * v;
    this.vz = this.dz * v;
    this.mode = 'chase';
    this.t = Math.random() * 3;
    this.stuck = 0;
    this.leaveT = 0;
    this.soakT = 0; // seconds left with a face full of your spray
    this.dryT = 0; // ...and until it can be soaked again
    this.stunT = 0; // seconds left knocked off line (it hit something)
    this.turn = 0;
    this.steer = 0;
    this.thr = 0;
    this.pitch = this.roll = 0;
    this.air = false;
    this.vy = 0;
    this.vsP = 0;
    this.hP = null;
    this.y = this.g.waves.sample(x, z, this.g.phys.time, this.s).h;
    this.heave = this.y;
    this.seen = false;
    this.R.jet.clear();
    this.R.wash.clear();
  }

  off() {
    if (!this.on) return;
    this.on = false;
    if (this.R) {
      this.R.group.visible = false;
      this.R.jet.clear();
      this.R.wash.clear();
      if (this.R.flair) this.R.flair.hide();
    }
  }

  // head for (tx, tz) at up to vmax, round the land and clear of the others.
  // match: your speed (close in it sits alongside instead of overshooting);
  // grip: the hardest turn it can hold, m/s² (a little less than your ski's)
  drive(dt, tx, tz, vmax, nav, mates, match, grip = 15) {
    let dx = tx - this.x, dz = tz - this.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    const look = 10 + this.v * 0.9;
    const n = nav.n;
    for (const off of [0, 0.55, -0.55]) {
      const a = this.yaw + off, r = off ? look * 0.7 : look;
      const px = this.x + Math.cos(a) * r, pz = this.z - Math.sin(a) * r;
      const c = nav.clear(px, pz);
      if (c < 16) {
        nav.grad(px, pz, n);
        const k = Math.min(1.6, (16 - c) / 8);
        dx += n.x * k * 1.9;
        dz += n.z * k * 1.9;
      }
    }
    for (const o of mates) {
      if (o === this || !o.on) continue;
      const need = o.type === 'ski' ? 9 : 20;
      const ox = this.x - o.x, oz = this.z - o.z, od = Math.hypot(ox, oz);
      if (od < need && od > 0.1) {
        dx += (ox / od) * ((need - od) / need) * 1.4;
        dz += (oz / od) * ((need - od) / need) * 1.4;
      }
    }
    const blind = this.soakT > 0;
    const e = wrap(Math.atan2(-dz, dx) - this.yaw);
    const rate = Math.min(2.4 * Math.min(1, 0.4 + this.v / 8), grip / Math.max(1, this.v));
    // (spray in the face: it wanders off line and backs right off)
    let tr = clamp(e * 3.2, -rate, rate);
    if (blind) tr = tr * 0.25 + Math.sin(this.t * 4.3 + this.i) * 0.45;
    if (this.stunT > 0) tr = this.spin || 0;
    this.yaw = wrap(this.yaw + tr * dt);
    this.turn = tr;
    this.steer += (clamp(-tr * 0.9, -1, 1) - this.steer) * Math.min(1, dt * 6);
    let vT = vmax * (1 - Math.min(0.5, Math.abs(e) * 0.4));
    if (match !== undefined && d < 40) vT = Math.min(vT, Math.max(0, match + (d - 4) * 0.8));
    if (blind) vT = Math.min(vT, vmax * 0.4);
    if (this.stunT > 0) vT = 0;
    if (this.air) vT = this.v;
    this.thr = clamp(vT > this.v - 0.4 ? 0.3 + (vT - this.v) * 0.25 + vT / 60 : 0, 0, 1);
    this.v += clamp(vT - this.v, -14 * dt, 11 * dt);
    if (this.v < 0) this.v = 0;
    this.dx = Math.cos(this.yaw);
    this.dz = -Math.sin(this.yaw);
    this.vx = this.dx * this.v;
    this.vz = this.dz * this.v;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    // never up the beach
    const c = nav.clear(this.x, this.z);
    if (c < 3) {
      nav.grad(this.x, this.z, n);
      this.x += n.x * (3 - c);
      this.z += n.z * (3 - c);
      this.v *= 0.95;
    }
    this.stuck = this.v < 3 && d > 50 ? this.stuck + dt : Math.max(0, this.stuck - dt);
    return d;
  }

  // soaked by your rooster tail: true if it took (not if it's still drying off)
  soak() {
    if (this.dryT > 0 || this.soakT > 0 || this.stunT > 0) return false;
    this.soakT = 3.2;
    this.dryT = 7.5;
    return true;
  }

  // knocked sideways (you ran into it): it spins out for a moment
  knock(side) {
    this.stunT = 2.2;
    this.spin = (side || (Math.random() < 0.5 ? 1 : -1)) * 2.6;
  }

  // ride the swell (and leave it over a crest), lean into the turn, flash
  pose(dt, time, waves, cam, budget, lit = true) {
    this.t += dt;
    if (this.soakT > 0) this.soakT -= dt;
    if (this.dryT > 0) this.dryT -= dt;
    if (this.stunT > 0) {
      this.stunT -= dt;
      this.spin *= Math.exp(-dt * 1.2);
    }
    const w = waves.sample(this.x, this.z, time, this.s);
    const h = w.h;
    if (this.hP === null) this.hP = h;
    // (how fast the water under it is coming up: over a crest at speed it
    // keeps going up as the water drops away)
    const vs = clamp((h - this.hP) / Math.max(dt, 1e-3), -12, 12);
    this.hP = h;
    if (this.air) {
      this.vy -= 9.81 * dt;
      this.y += this.vy * dt;
      if (this.y <= h) {
        this.air = false;
        this.y = h;
        this.v *= 0.94;
      }
    } else {
      if (this.v > 9 && this.vsP > 1.6 && (vs - this.vsP) / Math.max(dt, 1e-3) < -13) {
        this.air = true;
        this.vy = this.vsP;
      } else {
        this.y = h;
        this.vy = vs;
      }
    }
    this.vsP = this.air ? 0 : vs;
    this.heave = this.y;
    const fx = this.dx, fz = this.dz;
    const nf = w.nx * fx + w.nz * fz;
    const nr = w.nx * Math.sin(this.yaw) + w.nz * Math.cos(this.yaw);
    const pitch = this.air ? clamp(this.vy * 0.03, -0.3, 0.25) : Math.atan(-nf) + 0.07 * smooth(4, 12, this.v) * (1 - smooth(16, 26, this.v)) + 0.02;
    const roll = (this.air ? 0 : Math.atan(nr)) - clamp(this.turn * this.v * 0.04, -0.5, 0.5);
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * (this.air ? 3 : 7));
    this.roll += (roll - this.roll) * Math.min(1, dt * 5);
    const R = this.R;
    R.pos.set(this.x, this.y + 0.25, this.z);
    this._eu.set(this.roll, this.yaw, this.pitch, 'YZX');
    R.quat.setFromEuler(this._eu);
    R.vel.set(this.vx, this.air ? this.vy : 0, this.vz);
    const s = R.state;
    s.m = this.g.mapId;
    s.st = this.steer;
    s.pw = this.thr;
    s.a = this.air ? 1 : 0;
    s.li = clamp(-this.turn * this.v * 0.02, -0.4, 0.4);
    s.tr = 0;
    R.update(dt, performance.now() / 1000, cam, budget);
    R.tag.hidden = true;
    this.bar.flash(dt, lit, Math.hypot(cam.x - this.x, cam.z - this.z));
  }

  dispose() {
    if (!this.R) return;
    this.bar.dispose();
    for (const m of this.mastMats) m.dispose();
    for (const g of this.mastGeos) g.dispose();
    this.R.dispose();
    this.R = null;
  }
}

// ------------------------------------------------------------ a patrol boat
export class CopBoat {
  constructor(game) {
    const b = buildPatrol();
    this.g = game;
    this.type = 'boat';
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
    // the roof bar: red and blue across the boat, in place of the model's one lamp
    b.bar.visible = false;
    this.bar = lightBar(1.5, 2.6);
    this.bar.group.position.set(0.2, y0 + 2.2, 0);
    b.group.add(this.bar.group);
    this.group.visible = false;
    game.scene.add(this.group);
    this.on = false;
    this.s = {};
    this.x = this.z = 0;
    this.kind = { foam: 0.9 };
    // (for the traffic's white water: see traffic.js churn)
    this.model = { L: this.L, B: this.B, drives: this.b.drives };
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
    this.seen = false;
    this.block = null; // (in a roadblock: the spot it holds)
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
    const rate = Math.min(1.7 * Math.min(1, 0.35 + this.v / 10), 13 / Math.max(1, this.v));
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

  // hold a spot, lying across your way (a roadblock)
  hold(dt, x, z, yaw) {
    const k = Math.min(1, dt * 1.5);
    this.x += (x - this.x) * k;
    this.z += (z - this.z) * k;
    this.yaw = wrap(this.yaw + wrap(yaw - this.yaw) * k);
    this.v = 0;
    this.dx = Math.cos(this.yaw);
    this.dz = -Math.sin(this.yaw);
  }

  // (a boat does not mind your spray; a ski's rider does)
  soak() {
    return false;
  }

  knock() {}

  // ride the swell, spin the prop, flash the lamps
  pose(dt, time, waves, cam, budget, lit = true) {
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
    this.bar.flash(dt, lit, Math.hypot(cam.x - this.x, cam.z - this.z));
  }
}

// ---------------------------------------------------------- the helicopter
// It keeps you in its searchlight, and while it has you there is no hiding
// from the boats. It has to go and refuel now and then.
export class Heli {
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
    // POLICE down each side of the tail boom, and lamps under the belly
    const pm = new THREE.MeshBasicMaterial({ map: decal(), toneMapped: false });
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.44), pm);
      m.position.set(-0.2, 0.1, s * 1.16);
      if (s < 0) m.rotation.y = Math.PI;
      g.add(m);
    }
    this.bar = lightBar(1.0, 2.2);
    this.bar.group.position.set(-1.6, -1.15, 0);
    g.add(this.bar.group);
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
    this.type = 'heli';
  }

  place(x, z, yaw) {
    this.on = true;
    this.leaving = false;
    this.pos.set(x, 90, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.over = false;
    this.group.visible = this.cone.visible = this.pool.visible = true;
  }

  off() {
    this.on = false;
    this.over = false;
    this.group.visible = this.cone.visible = this.pool.visible = false;
  }

  // (you: { x, z, vx, vz }; night: 0 day to 1 night; vmax: its top speed)
  update(dt, time, you, night, vmax, waves, cam) {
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
    // (it has you when it is over you with its light on you)
    this.over = !this.leaving && Math.hypot(you.x - this.pos.x, you.z - this.pos.z) < 110;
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
    this.bar.flash(dt, true, cam ? cam.distanceTo(this.pos) : 60);
    // the light: from under the nose to the water where you are
    const lx = this.leaving ? this.pos.x : you.x, lz = this.leaving ? this.pos.z : you.z;
    const wy = waves.sample(lx, lz, time, this.s).h;
    const top = this._t || (this._t = new THREE.Vector3());
    top.set(Math.cos(this.yaw) * 1.6, -1.0, -Math.sin(this.yaw) * 1.6).add(this.pos);
    const bot = this._b || (this._b = new THREE.Vector3());
    bot.set(lx, wy, lz);
    const len = top.distanceTo(bot);
    const lit = this.over;
    this.cone.visible = this.pool.visible = lit;
    if (lit) {
      const r = 6 + len * 0.06;
      this.cone.position.copy(top);
      this.cone.scale.set(r, len, r);
      const dir = this._d || (this._d = new THREE.Vector3());
      dir.subVectors(top, bot).normalize(); // (the cone opens down its -Y)
      this.cone.quaternion.setFromUnitVectors(UP, dir);
      this.cone.material.opacity = 0.05 + 0.13 * night;
      this.pool.position.set(lx, wy + 0.08, lz);
      this.pool.scale.setScalar(r * 1.15);
      this.pool.material.opacity = 0.16 + 0.5 * night;
    }
    return hs;
  }
}

// ---------------------------------------------------------- a light column
// A drop, a checkpoint: a ring on the water and a column of light over it.
export class Beacon {
  constructor(scene, color = 0x3dff7a, r = 22) {
    this.r = r;
    const g = new THREE.Group();
    this.col = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.55, r * 0.55, 140, 24, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    );
    this.col.position.y = 70;
    g.add(this.col);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.5, 8, 48), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.4;
    g.add(this.ring);
    g.visible = false;
    this.group = g;
    this.t = 0;
    scene.add(g);
  }

  show(x, z, r = this.r) {
    this.group.visible = true;
    this.group.position.set(x, 0, z);
    this.group.scale.set(r / this.r, 1, r / this.r);
    this.x = x;
    this.z = z;
  }

  hide() {
    this.group.visible = false;
  }

  update(dt) {
    if (!this.group.visible) return;
    this.t += dt;
    this.col.material.opacity = 0.13 + 0.08 * Math.sin(this.t * 4);
  }
}

// ------------------------------------------------------------ speed camera
// A yellow buoy with a camera on a post. Go past it fast enough and it
// flashes: that's you clocked.
export class Camera {
  constructor(scene) {
    const g = new THREE.Group();
    const yel = new THREE.MeshStandardMaterial({ color: 0xffc400, roughness: 0.55 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.5, metalness: 0.3 });
    const float = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.9, 16), yel);
    float.position.y = 0.15;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.6, 8), dark);
    post.position.y = 1.9;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.5, 0.55), yel);
    box.position.y = 3.3;
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 12), dark);
    lens.rotation.z = Math.PI / 2;
    lens.position.set(0.4, 3.3, 0);
    const lens2 = lens.clone();
    lens2.position.x = -0.4;
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff8a1f, emissive: 0xff8a1f, emissiveIntensity: 2 }));
    this.lamp.position.y = 3.72;
    g.add(float, post, box, lens, lens2, this.lamp);
    g.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    // its flash, and a ring on the water so you can find it
    this.pop = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
    this.pop.position.y = 3.3;
    this.pop.visible = false;
    g.add(this.pop);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffc400, toneMapped: false, transparent: true, opacity: 0.9 }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.3;
    g.add(this.ring);
    this.col = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.2, 90, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    );
    this.col.position.y = 48;
    g.add(this.col);
    g.visible = false;
    this.group = g;
    this.on = false;
    this.s = {};
    this.t = 0;
    scene.add(g);
  }

  place(x, z, r) {
    this.on = true;
    this.done = false;
    this.x = x;
    this.z = z;
    this.r = r;
    this.flashT = 0;
    this.group.visible = true;
    this.ring.visible = this.col.visible = true;
    this.ring.scale.setScalar(r);
    this.group.rotation.y = Math.random() * 6.28;
  }

  off() {
    this.on = false;
    this.group.visible = false;
  }

  // it went off
  flash() {
    this.done = true;
    this.flashT = 0.5;
    this.ring.visible = this.col.visible = false;
  }

  update(dt, time, waves) {
    if (!this.on) return;
    this.t += dt;
    const w = waves.sample(this.x, this.z, time, this.s);
    this.group.position.set(this.x, w.h, this.z);
    this.group.rotation.x = (w.nz || 0) * 0.5;
    this.group.rotation.z = -(w.nx || 0) * 0.5;
    this.lamp.material.emissiveIntensity = this.done ? 0.2 : Math.floor(this.t * 2) % 2 ? 6 : 0.6;
    this.col.material.opacity = 0.14 + 0.08 * Math.sin(this.t * 4);
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.pop.visible = this.flashT > 0;
      this.pop.scale.setScalar(26 * Math.max(0, this.flashT / 0.5));
    }
  }
}
