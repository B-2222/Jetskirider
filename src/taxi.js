// Taxi fares: someone waving you down from a TAXI stop wants a lift to
// another one. On the water the stops are little pontoons along the shores
// and quays (every map but the Gorge); in a 4WD on the Turquoise Coast
// they're signs beside the tracks. Stop beside one and they hop on (on a sit-
// down ski you can see them on the back), then get them to the stop they
// want. The fare goes by distance; the tip by how the ride went, and each
// passenger wants something different:
//   Tourist        nice and easy: every big jump costs a star
//   Thrill seeker  big air and speed: every big jump earns a bonus
//   In a hurry     the clock: late costs twice as much
// Wipe out (or roll the 4WD) and they've had enough: no fare.

import * as THREE from 'three';
import { Rider } from './rider.js';
import { poseWalker } from './walker.js';
import { skiLook, riderLook } from './cosmetics.js';
import { SKIS } from './specs.js';
import { SKINS, HAIR_COLORS, HAIRS, HATS, BEARDS } from './look.js';

export const KINDS = {
  calm: { name: 'Tourist', want: 'Nice and easy, please. No big jumps!' },
  thrill: { name: 'Thrill seeker', want: 'Make it fun: big air means a big tip!' },
  hurry: { name: 'In a hurry', want: "I'm late! Step on it!" },
};
const NAMES = ['Mia', 'Leo', 'Ava', 'Kai', 'Zoe', 'Jack', 'Isla', 'Noah', 'Ruby', 'Max', 'Ella', 'Finn', 'Chloe', 'Ollie', 'Sienna', 'Liam', 'Grace', 'Archie', 'Matilda', 'Hamish'];
const BIG_AIR = 0.9; // seconds in the air that count as a big jump
const PICK_R = 10;
const DROP_R = 11;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// how close counts as "beside the stop": a long boat's middle is a way off
const reach = (spec) => (spec.B || 1) * 0.5 + (spec.boat ? (spec.L || 0) * 0.3 : 0);
const rnd = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rnd(a.length)];

// the same stops every visit: a little random from the map's name
function seeded(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let signTex = null;
function sign() {
  if (!signTex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#ffc531';
    g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#14181c';
    g.fillRect(4, 4, 120, 6);
    g.fillRect(4, 54, 120, 6);
    g.font = '900 34px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('TAXI', 64, 33);
    signTex = new THREE.CanvasTexture(c);
    signTex.colorSpace = THREE.SRGBColorSpace;
  }
  return signTex;
}

// a passenger: a random person in a life vest
function person() {
  const s = pick(SKIS.filter((q) => !q.boat && !q.car));
  const look = skiLook(s, rnd(s.colorways.length), null);
  const char = { skin: rnd(SKINS.length), hair: pick(HAIRS), hairC: rnd(HAIR_COLORS.length), hat: pick(HATS), shades: Math.random() < 0.5, beard: Math.random() < 0.7 ? 'none' : pick(BEARDS) };
  return new Rider({ ...riderLook(look.cw, null), char });
}

export class Taxi {
  // map; world, waves, scene; clear(x, z): metres of open water (the police's
  // field); on: does this map have fares
  constructor({ map, world, waves, scene, clear, on }) {
    this.map = map;
    this.world = world;
    this.waves = waves;
    this.scene = scene;
    this.clearAt = clear;
    this.on = !!on;
    this.state = 'off'; // off (not set up yet), wait, carry, done
    this.stops = { water: null, land: null };
    this.onEvent = () => {};
    this.s = {};
    this.t = 0;
    this.nextAt = 0;
    this.pax = null; // { name, kind, rider, stop, dest, ... }
  }

  get carrying() {
    return this.state === 'carry';
  }

  // the stops for this kind of craft ('water' or 'land'), built the first time
  stopsFor(kind) {
    if (this.stops[kind]) return this.stops[kind];
    const out = [];
    const r = seeded(this.map.id + ':' + kind);
    if (kind === 'water') {
      // near a shore or quay, but in open water a boat can get to
      for (let k = 0; k < 4000 && out.length < 9; k++) {
        const x = (r() * 2 - 1) * 1550, z = (r() * 2 - 1) * 1550;
        const c = this.clearAt(x, z);
        if (c < 13 || c > 38) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 320)) continue;
        out.push({ x, z, water: true });
      }
    } else if (this.map.coast) {
      // beside the 4WD tracks (and the car park): always somewhere you can drive
      const L = this.map.coast;
      // (go: where the teleport puts you, a little way back down the track)
      const add = (x, z, go) => {
        if (this.world.depthAt(x, z) > -0.3) return;
        if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 260)) return;
        out.push({ x, z, water: false, go });
      };
      for (const s of (this.map.carSpots || []).slice(0, 3)) {
        const rx = Math.sin(s.yaw), rz = Math.cos(s.yaw);
        add(s.x + rx * 7 + Math.cos(s.yaw) * 30, s.z + rz * 7 - Math.sin(s.yaw) * 30, { x: s.x, z: s.z, yaw: s.yaw });
      }
      const t = L.loop;
      if (t) {
        const len = t.ss[t.n - 1];
        for (let s = 90; s < len - 60 && out.length < 9; s += 330) {
          const q = L.trackPoint(t, s), b = L.trackPoint(t, s - 40);
          add(q.x + q.rx * 6, q.z + q.rz * 6, { x: b.x, z: b.z, yaw: b.yaw });
        }
      }
    }
    for (const o of out) o.group = this.buildStop(o);
    this.stops[kind] = out;
    return out;
  }

  buildStop(o) {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.85 });
    const post = new THREE.MeshStandardMaterial({ color: 0x3a4148, roughness: 0.6, metalness: 0.4 });
    if (o.water) {
      // a little floating pontoon with a float drum under each corner
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 2.4), wood);
      deck.position.y = 0.32;
      g.add(deck);
      const drum = new THREE.MeshStandardMaterial({ color: 0x1d6fc4, roughness: 0.5 });
      for (const [a, b] of [[1.3, 0.9], [-1.3, 0.9], [1.3, -0.9], [-1.3, -0.9]]) {
        const d = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.5, 12), drum);
        d.position.set(a, 0.06, b);
        g.add(d);
      }
    } else {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.45), wood);
      bench.position.set(0, 0.48, 1.0);
      g.add(bench);
      for (const a of [-0.65, 0.65]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.4), post);
        leg.position.set(a, 0.23, 1.0);
        g.add(leg);
      }
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 8), post);
    pole.position.set(o.water ? -1.4 : -1.1, (o.water ? 0.43 : 0) + 1.4, o.water ? -1.0 : 0.6);
    g.add(pole);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshBasicMaterial({ map: sign(), side: THREE.DoubleSide, toneMapped: false }));
    board.position.set(pole.position.x, pole.position.y + 1.25, pole.position.z);
    g.add(board);
    o.board = board;
    // a tall yellow light, so you can find the stop from a distance
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 60, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffc531, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    );
    beam.position.y = 30;
    beam.visible = false;
    g.add(beam);
    o.beam = beam;
    g.traverse((m) => {
      if (m.isMesh && m !== beam && m !== board) m.castShadow = m.receiveShadow = true;
    });
    g.position.set(o.x, o.water ? 0 : this.world.groundAt(o.x, o.z), o.z);
    this.scene.add(g);
    return g;
  }

  // (only this kind's stops are shown)
  show(kind) {
    for (const k of ['water', 'land']) {
      const list = this.stops[k];
      if (list) for (const o of list) o.group.visible = k === kind;
    }
  }

  // somebody waiting at a stop (not the nearest one to you, not too far)
  newFare(kind, p) {
    const list = this.stopsFor(kind);
    if (list.length < 2) {
      this.state = 'none';
      return;
    }
    const by = list.map((o) => ({ o, d: Math.hypot(o.x - p.px, o.z - p.pz) })).sort((a, b) => a.d - b.d);
    const choice = by.filter((q) => q.d > 150 && q.d < 1300);
    const st = (choice.length ? pick(choice) : by[Math.min(1, by.length - 1)]).o;
    this.dropPax();
    this.show(kind);
    const kindP = pick(['calm', 'calm', 'thrill', 'hurry']);
    const rider = person();
    rider.group.scale.setScalar(1);
    this.scene.add(rider.group);
    this.pax = { name: pick(NAMES), kind: kindP, rider, stop: st, dest: null, stars: 5, fun: 0, airs: 0, t: 0 };
    this.mode = kind;
    this.state = 'wait';
    this.waitT = 0;
    this.pickT = 0;
    this.hinted = false;
    this.onEvent('waiting', { pax: this.pax });
  }

  dropPax() {
    const P = this.pax;
    if (!P) return;
    if (P.rider) {
      if (P.rider.group.parent) P.rider.group.parent.remove(P.rider.group);
      P.rider.dispose();
    }
    if (P.stop) P.stop.beam.visible = false;
    if (P.dest) P.dest.beam.visible = false;
    this.pillionOff();
    this.pax = null;
  }

  // on the back of a sit-down ski: a second rider, hands on your waist
  pillionOn(model, skiGroup) {
    this.pillionOff();
    const A = model.anchors;
    if (!A || A.standup || A.boat || !model.gripL) return;
    const P = this.pax;
    const r = person();
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const gl = new THREE.Object3D(), gr = new THREE.Object3D();
    // (the driver shuffles up to make room: rider.js)
    const seat = A.seatUp || A.seat;
    model.pillion = true;
    gl.position.copy(seat).add(V(0.02, 0.32, -0.2));
    gr.position.copy(seat).add(V(0.02, 0.32, 0.2));
    skiGroup.add(gl, gr, r.group);
    const back = (f) => f.clone().add(V(-0.22, 0, 0));
    this.pil = {
      rider: r,
      sg: skiGroup,
      model,
      fake: { anchors: { seat: A.seatPax ? A.seatPax.clone() : seat.clone().add(V(-0.45, 0.04, 0)), footL: back(A.footBackL), footR: back(A.footBackR), footBackL: back(A.footBackL), footBackR: back(A.footBackR) }, gripL: gl, gripR: gr },
      grips: [gl, gr],
    };
    if (P) P.pillion = true;
  }

  pillionOff() {
    const q = this.pil;
    if (!q) return;
    q.model.pillion = false;
    q.sg.remove(q.rider.group, ...q.grips);
    q.rider.dispose();
    this.pil = null;
  }

  // a fare's over without being paid (a teleport, a new craft, a police job)
  cancel(reason) {
    if (this.state === 'carry') {
      this.onEvent('lost', { reason, pax: this.pax });
      this.dropPax();
      this.state = 'done';
      this.nextAt = this.t + 8;
    }
  }

  // dt, time; p: your physics; spec; riding; isCar; pose: what your rider
  // gets ({ steer, lean, tele, sea }); model, skiGroup: your craft; busy:
  // a race or a police job on (no fares then)
  update(dt, time, p, spec, riding, isCar, pose, model, skiGroup, busy) {
    if (!this.on) return;
    this.t += dt;
    const kind = isCar ? 'land' : 'water';
    if (kind === 'land' && !this.map.coast) {
      if (this.state === 'wait') this.state = 'done';
      this.show(null);
      return;
    }
    if (this.state === 'off' || this.state === 'none') {
      if (this.state === 'off' && this.t > 3) this.newFare(kind, p);
      if (this.state !== 'off') this.show(kind);
      return;
    }
    // (a different kind of craft: the fare goes, and the next one is for it)
    if (this.mode !== kind) {
      if (this.state === 'carry') this.cancel('swap');
      this.show(kind);
      this.newFare(kind, p);
      return;
    }
    const P = this.pax;
    const T = p.tele;
    const sp = Math.hypot(p.vx, p.vz);
    if (this.state === 'done') {
      if (this.t > this.nextAt && !busy) this.newFare(kind, p);
      this.posePax(dt, time, p);
      return;
    }
    if (this.state === 'wait') {
      const st = P.stop;
      st.beam.visible = true;
      st.beam.material.opacity = 0.12 + 0.06 * Math.sin(this.t * 3);
      const d = Math.hypot(st.x - p.px, st.z - p.pz);
      this.waitT += dt;
      if (riding && !busy && d < 140 && !this.hinted) {
        this.hinted = true;
        this.onEvent('near', { pax: P });
      }
      if (riding && !busy && d < PICK_R + reach(spec) && sp < 2.6) this.pickT += dt;
      else this.pickT = 0;
      if (this.pickT > 0.6) this.pickUp(p, spec, model, skiGroup);
      // ignored for ages, far away: somebody else, somewhere else
      else if (this.waitT > 240 && d > 900) this.newFare(kind, p);
      this.posePax(dt, time, p);
      return;
    }
    // carrying
    P.t += dt;
    const dest = P.dest;
    dest.beam.visible = true;
    dest.beam.material.opacity = 0.12 + 0.06 * Math.sin(this.t * 3);
    const d = Math.hypot(dest.x - p.px, dest.z - p.pz);
    P.left = d;
    if (busy) return this.cancel('busy');
    // a big jump: the tourist hates it, the thrill seeker loves it
    if (T.airborne) P.air = (P.air || 0) + dt;
    else {
      if ((P.air || 0) > BIG_AIR) {
        P.airs++;
        if (P.kind === 'calm') {
          P.stars = Math.max(1, P.stars - 1);
          this.onEvent('say', { pax: P, line: pick(['Whoa! Not so high!', 'My lunch! Please, no jumps!', "I said nice and easy!"]), bad: true });
        } else if (P.kind === 'thrill') {
          P.fun = Math.min(5, P.fun + 1);
          this.onEvent('say', { pax: P, line: pick(['WOOO! Again!', 'Yes! Higher!', "That's what I'm talking about!"]) });
        }
      }
      P.air = 0;
    }
    // ...and the thrill seeker hates dawdling
    if (P.kind === 'thrill' && sp < (spec.top || 20) * 0.35 && d > 60) {
      P.slow = (P.slow || 0) + dt;
      if (P.slow > 8) {
        P.slow = 0;
        P.stars = Math.max(1, P.stars - 1);
        this.onEvent('say', { pax: P, line: pick(['Boring! Open it up!', 'Is this thing even on?']), bad: true });
      }
    }
    if (P.kind === 'hurry' && P.t > P.par && !P.lateSaid) {
      P.lateSaid = true;
      this.onEvent('say', { pax: P, line: "We're late! Faster!", bad: true });
    }
    // off they go: wiped out, or the 4WD on its roof
    if (!riding && !isCar) return this.fail('wipe');
    if (isCar && T.uy < 0.25) {
      P.roll = (P.roll || 0) + dt;
      if (P.roll > 1) return this.fail('roll');
    } else P.roll = 0;
    if (d < DROP_R + reach(spec) && sp < 3.2 && riding) this.dropOff();
    else if (this.pil && pose) this.pil.rider.update(dt, this.pil.fake, this.pil.sg, pose);
  }

  pickUp(p, spec, model, skiGroup) {
    const P = this.pax;
    const list = this.stopsFor(this.mode);
    // where to: another stop, a good way off
    const by = list.filter((o) => o !== P.stop).map((o) => ({ o, d: Math.hypot(o.x - P.stop.x, o.z - P.stop.z) }));
    const good = by.filter((q) => q.d > 420 && q.d < 1500);
    const dest = (good.length ? pick(good) : by.sort((a, b) => b.d - a.d)[0]).o;
    P.dest = dest;
    P.dist = Math.hypot(dest.x - P.stop.x, dest.z - P.stop.z);
    // (the time to beat: the tracks wind about more than the water does)
    P.par = this.mode === 'land' ? (P.dist * 1.4) / Math.max(7, (spec.top || 20) * 0.4) + 20 : (P.dist * 1.15) / Math.max(7, (spec.top || 20) * 0.6) + 12;
    P.t = 0;
    P.stop.beam.visible = false;
    // (off the stop, onto your craft)
    if (P.rider.group.parent) P.rider.group.parent.remove(P.rider.group);
    if (!spec.boat && !spec.car && !spec.standup) this.pillionOn(model, skiGroup);
    this.state = 'carry';
    this.onEvent('aboard', { pax: P });
  }

  fail(why) {
    const P = this.pax;
    this.onEvent('fail', { why, pax: P });
    this.pillionOff();
    // (they swim or walk off from where they are: no need to show that)
    this.dropPax();
    this.state = 'done';
    this.nextAt = this.t + 8;
  }

  dropOff() {
    const P = this.pax;
    // late (0 on time, 1 twice as long as it should take): the one in a
    // hurry minds a lot, everyone minds a crawl
    const late = Math.max(0, P.t - P.par) / P.par;
    const off = P.kind === 'hurry' ? (late > 1 ? 3 : late > 0.4 ? 2 : late > 0.05 ? 1 : 0) : late > 1 ? 1 : 0;
    const stars = clamp(P.stars - off, 1, 5);
    const r = { pax: P, dist: P.dist, t: P.t, stars, late, fun: P.fun };
    this.pillionOff();
    // (they step off onto the stop and wave you goodbye)
    P.stop = P.dest;
    P.dest.beam.visible = false;
    P.dest = null;
    this.scene.add(P.rider.group);
    this.state = 'done';
    this.byeT = 0;
    this.nextAt = this.t + 6;
    this.onEvent('paid', r);
  }

  // the person at the stop: standing on it, waving at you
  posePax(dt, time, p) {
    const P = this.pax;
    if (!P || !P.rider.group.parent || P.rider.group.parent !== this.scene) return;
    const st = P.stop;
    let y = 0;
    if (st.water) {
      y = this.waves.sample(st.x, st.z, time, this.s).h;
      st.group.position.y = y;
      y += 0.43;
    } else y = this.world.groundAt(st.x, st.z);
    const g = P.rider.group;
    g.position.set(st.x + 0.4, y, st.z + 0.2);
    g.rotation.set(0, Math.atan2(-(p.pz - st.z), p.px - st.x), 0);
    poseWalker(P.rider, dt, { v: 0, mode: 0, pose: this.state === 'wait' || this.state === 'done' ? 'wave' : null });
    // gone home a few seconds after the drop
    if (this.state === 'done') {
      this.byeT = (this.byeT || 0) + dt;
      if (this.byeT > 4) this.dropPax();
    }
  }

  // keep the stops' pontoons bobbing and their signs facing you
  tick(time, cam) {
    const list = this.mode && this.stops[this.mode];
    if (!list) return;
    for (const o of list) {
      if (!o.group.visible) continue;
      if (o.water && !(this.pax && this.pax.stop === o)) o.group.position.y = this.waves.sample(o.x, o.z, time, this.s).h;
      o.board.rotation.y = Math.atan2(cam.x - o.x, cam.z - o.z);
    }
  }

  // where a teleport to the waiting passenger puts you: just off their stop,
  // facing it (null if nobody's waiting)
  goSpot() {
    const P = this.pax;
    if (this.state !== 'wait' || !P) return null;
    const st = P.stop;
    if (st.go) return st.go;
    let best = null;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      for (const R of [32, 45, 60]) {
        const x = st.x + Math.cos(a) * R, z = st.z + Math.sin(a) * R;
        const c = this.clearAt(x, z);
        if (c > 14 && (!best || c > best.c)) best = { x, z, c };
      }
    }
    if (!best) return null;
    return { x: best.x, z: best.z, yaw: Math.atan2(-(st.z - best.z), st.x - best.x) };
  }

  // for the mini map: where to go
  mark() {
    const P = this.pax;
    if (!P) return null;
    if (this.state === 'wait') return { x: P.stop.x, z: P.stop.z, c: '#ffc531', label: 'TAXI' };
    if (this.state === 'carry') return { x: P.dest.x, z: P.dest.z, c: '#ffc531', label: 'DROP' };
    return null;
  }

  // the fare's HUD (cam: the camera's look direction, for the arrow)
  hud(el, p, cam) {
    const show = this.state === 'carry';
    if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    if (!this.dom) {
      el.innerHTML = '<div class="cp-top"><b class="cp-name"></b><span class="cp-stars"></span></div>' +
        '<div class="cp-main"><span class="hud-arrow cp-arrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5 L22 12.5 H15.5 V22.5 H8.5 V12.5 H2 Z"/></svg></span><span class="cp-what">DROP</span><b class="cp-num"></b></div>';
      this.dom = { name: el.querySelector('.cp-name'), stars: el.querySelector('.cp-stars'), num: el.querySelector('.cp-num'), arrow: el.querySelector('.cp-arrow') };
      this.cache = {};
    }
    const P = this.pax, D = this.dom, C = this.cache;
    const set = (k, node, v) => {
      if (C[k] !== v) {
        C[k] = v;
        node.textContent = v;
      }
    };
    set('name', D.name, 'TAXI · ' + P.name.toUpperCase() + ' · ' + KINDS[P.kind].name.toUpperCase());
    const st = Math.round(P.stars);
    set('stars', D.stars, '★'.repeat(st) + '☆'.repeat(5 - st) + (P.fun ? ' +' + P.fun : ''));
    const d = P.left || 0;
    const left = Math.max(0, P.par - P.t);
    set('num', D.num, (d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m') + ' · ' + Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0'));
    const dx = P.dest.x - p.px, dz = P.dest.z - p.pz;
    const ang = Math.atan2(dx * cam.z - dz * cam.x, dx * cam.x + dz * cam.z);
    D.arrow.style.transform = `rotate(${(ang * 180) / Math.PI}deg)`;
    el.classList.toggle('late', P.t > P.par);
  }
}
