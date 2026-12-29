// WAKEBOARDING: off your ski or boat (slow, in open water) and onto a
// wakeboard on a rope behind it. Y (or the WAKE button) starts it: a driver
// takes the helm, pulls you up out of the water and holds a steady speed in
// open water, and you ride the wake your own craft leaves. Y again and you
// are back at the helm.
//
// The board, the rope, the rider's physics, the tricks' names and the pose
// are in wakeboard.js. This ties them into the game: who drives, the
// controls, the camera, the card and the key guide, spray and sounds, and
// what other players are sent. Wake School (wakeschool.js) teaches it.

import * as THREE from 'three';
import { Boarder, BoarderView, TowRope, MODE, nameTrick, GRAB_NAMES, ROPE_LEN } from './wakeboard.js';
import { Rider } from './rider.js';
import { clamp, damp, wrapAngle, smoothstep } from './util.js';
import { PAD } from './input.js';
import { wakeOne, wakeAcross } from './wakes.js';
import { money } from './career.js';

const KMH = 1 / 3.6;
const BRIDLE = 0.56;
// what you can set on the card: the tow speed (km/h) and the rope (m)
export const SPEED = { min: 24, max: 40, step: 2, def: 32 };
export const ROPE = { min: 15, max: 25, step: 2, def: 21 };
// the driver: a deckhand in a blue vest
export const DRIVER_LOOK = { trim: 0x2a6fdb, char: { skin: 4, hair: 'short', hairC: 0, hat: 'front', shades: true, beard: 'stubble' } };

const $ = (id) => document.getElementById(id);
const pb = (n) => `<span class="pb pb-${n}">${n}</span>`;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

// where the rope ties on, in the craft's own frame (the group the physics
// moves): the model's tow point, or the back of the hull if it has none
export function towLocal(model, spec, out) {
  if (model && model.towPt) {
    model.group.updateMatrix();
    return out.copy(model.towPt).applyMatrix4(model.group.matrix);
  }
  const L = (spec && spec.L) || 3.3;
  return out.set(-L * 0.44, spec && spec.boat ? 0.7 : 0.42, 0);
}

// a board in the rider's colours (the kit's colour, and a bright accent)
export function boardLook(lk) {
  const c = new THREE.Color(lk && lk.trim !== undefined ? lk.trim : 0x1d6fe0);
  const hsl = c.getHSL({});
  const acc = new THREE.Color().setHSL((hsl.h + 0.5) % 1, 0.9, 0.55);
  return { board: '#' + c.getHexString(), boardAcc: '#' + acc.getHexString() };
}

// the key guide's caps, left to right: keyboard, controller
const CAPS = [
  { id: 'steer', key: '<kbd>A</kbd><kbd>D</kbd>', pad: ['LS'] },
  { id: 'pop', key: '<kbd>Space</kbd>', pad: ['RT'] },
  { id: 'flip', key: '<kbd>W</kbd><kbd>S</kbd>', pad: ['LS'], padNote: '↕' },
  { id: 'roll', key: '<kbd>Q</kbd><kbd>E</kbd>', pad: ['LB', 'RB'] },
  { id: 'grab', key: '<kbd>X</kbd>', pad: ['X'] },
  { id: 'letgo', key: '<kbd>G</kbd>', pad: ['B'] },
];

export class WakeMode {
  // ground: the harbour's quays and decks (or null), over the sea floor
  constructor(game, ground) {
    this.g = game;
    this.hardGround = ground || null;
    this.b = null; // the Boarder, while you are on the board
    this.view = null;
    this.rope = null;
    this.drv = null;
    this.focus = new THREE.Vector3();
    this.towW = new THREE.Vector3();
    this.towV = new THREE.Vector3();
    this.local = new THREE.Vector3();
    this.towYaw = 0;
    this.t = 0;
    this.prefs = {
      kmh: clamp(Math.round((parseInt(game.storeGet('wake-kmh', ''), 10) || SPEED.def) / SPEED.step) * SPEED.step, SPEED.min, SPEED.max),
      m: clamp(parseInt(game.storeGet('wake-rope', ''), 10) || ROPE.def, ROPE.min, ROPE.max),
    };
    this.camMode = clamp(parseInt(game.storeGet('wake-cam', '0'), 10) || 0, 0, 2);
    this.cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), dir: new THREE.Vector3(1, 0, 0), snap: true };
    this.I = { steer: 0, load: false, flip: 0, roll: 0, grab: 0, spin: 0 };
    this.E = {
      tow: this.towW,
      towV: this.towV,
      towing: true,
      ropeLen: this.prefs.m,
      towYaw: 0,
      sample: (x, z, o) => game.waves.sample(x, z, game.phys.time, o, true),
      // (the tow craft's own wake alone)
      wakeAt: (x, z) => (this.slot && this.slot.A > 0.01 ? wakeOne(this.slot, x, z) : 0),
      // (and where a point is across it, along the path it lies on)
      across: (x, z, o) => !!this.slot && this.slot.A > 0.01 && wakeAcross(this.slot, x, z, o),
      ground: (x, z) => {
        const gr = game.world.groundAt(x, z);
        return this.hardGround ? Math.max(gr, this.hardGround(x, z)) : gr;
      },
    };
    this.ai = { state: 'slack', vT: 0, thrI: 0.2, steerI: 0, planT: 0, wish: 0, turn: 0, turned: 0, home: new THREE.Vector3(), lastYaw: null, wAct: 0, stuck: 0 };
    this.stats = { best: 0, landed: 0, loaded: 0, falls: 0 };
    this.buildUi();
  }

  get on() {
    return !!this.b;
  }

  // ------------------------------------------------------------------ the UI
  buildUi() {
    const hud = $('hud');
    const card = document.createElement('div');
    card.className = 'wake-hud';
    card.id = 'wakeHud';
    card.hidden = true;
    card.innerHTML = `
      <div class="wk-top"><span class="wk-lbl">WAKEBOARD</span><b class="wk-st" id="wkState">GETTING UP</b></div>
      <div class="wk-row"><span>SPEED</span><button data-wk="slow" aria-label="Slower">−</button><b id="wkSpeed"></b><button data-wk="fast" aria-label="Faster">+</button></div>
      <div class="wk-row"><span>ROPE</span><button data-wk="short" aria-label="Shorter rope">−</button><b id="wkRope"></b><button data-wk="long" aria-label="Longer rope">+</button></div>
      <div class="wk-pull" title="How hard the rope is pulling"><i id="wkPull"></i></div>
      <div class="wk-cash"><span>EARNED</span><b id="wkCash">$0</b></div>
      <div class="wk-acts"><button data-wk="stop" id="wkStop">BACK ABOARD</button><button data-wk="again" id="wkAgain">RESTART</button><button data-wk="school" id="wkSchool">WAKE SCHOOL</button></div>`;
    hud.appendChild(card);
    card.addEventListener('pointerdown', (e) => e.stopPropagation());
    card.addEventListener('click', (e) => {
      const b = e.target.closest('[data-wk]');
      if (!b) return;
      b.blur();
      this.click(b.dataset.wk);
    });
    // the key guide: what each key does right now (keyboards and controllers;
    // a phone's own buttons carry the words)
    const box = document.createElement('div');
    box.className = 'kg wkg';
    box.id = 'wakeKeys';
    box.hidden = true;
    box.setAttribute('aria-hidden', 'true');
    this.caps = {};
    for (const c of CAPS) {
      const chip = document.createElement('span');
      chip.className = 'kg-c';
      const k = document.createElement('span');
      k.className = 'kg-k';
      const l = document.createElement('b');
      l.className = 'kg-l';
      chip.append(k, l);
      box.appendChild(chip);
      this.caps[c.id] = { chip, k, b: l, txt: '', hot: false, down: false, teach: false };
    }
    hud.appendChild(box);
    // the big call in the middle of the screen (HOLD SPACE!)
    const call = document.createElement('div');
    call.className = 'wk-call';
    call.id = 'wakeCall';
    call.hidden = true;
    hud.appendChild(call);
    this.ui = { card, keys: box, call, state: card.querySelector('#wkState'), speed: card.querySelector('#wkSpeed'), ropeV: card.querySelector('#wkRope'), pull: card.querySelector('#wkPull'), cash: card.querySelector('#wkCash'), stop: card.querySelector('#wkStop'), again: card.querySelector('#wkAgain'), school: card.querySelector('#wkSchool') };
    this.padKeys = null;
    this.taught = '';
  }

  // the card's buttons
  click(what) {
    if (!this.on) return;
    if (what === 'slow') this.bump(-SPEED.step, 0);
    else if (what === 'fast') this.bump(SPEED.step, 0);
    else if (what === 'short') this.bump(0, -ROPE.step);
    else if (what === 'long') this.bump(0, ROPE.step);
    else if (what === 'stop') this.stop('you');
    else if (what === 'again') this.restart(false);
    else if (what === 'school' && this.g.wakeSchool) this.g.wakeSchool.open();
  }

  // Wake School: this is the cap (and the phone button) the lesson is about
  teach(id) {
    if (this.taught === id) return;
    this.taught = id;
    for (const c of CAPS) {
      const o = this.caps[c.id];
      const t = c.id === id;
      if (o.teach !== t) o.chip.classList.toggle('teach', (o.teach = t));
    }
    const touch = $('touch');
    if (!touch) return;
    for (const b of touch.querySelectorAll('button.teach')) b.classList.remove('teach');
    const name = { pop: 'gas', grab: 'trick', letgo: 'brake', flip: 'back', roll: 'trimUp' }[id];
    const tb = name ? touch.querySelector('[data-btn="' + name + '"]') : null;
    if (tb) tb.classList.add('teach');
  }

  // a tip along the bottom (not in Wake School: its card does the talking)
  tip(html, secs) {
    const s = this.g.wakeSchool;
    if (!s || !s.on) this.g.showHint(html, secs);
  }

  // the button for it, on whatever this rider is holding
  k(name) {
    const g = this.g;
    const pad = g.input.usingGamepad;
    const touch = g.mobile && !pad;
    if (name === 'steer') return pad ? pb('LS') : touch ? 'the <b>STEER</b> stick' : '<kbd>A</kbd> and <kbd>D</kbd>';
    if (name === 'pop') return pad ? pb('RT') : touch ? '<b>LOAD / POP</b>' : '<kbd>Space</kbd>';
    if (name === 'flip') return pad ? pb('LS') + ' up or down' : touch ? '<b>FRONT FLIP</b> or <b>BACKFLIP</b>' : '<kbd>W</kbd> or <kbd>S</kbd>';
    if (name === 'back') return pad ? pb('LS') + ' down' : touch ? '<b>BACKFLIP</b>' : '<kbd>S</kbd>';
    if (name === 'roll') return pad ? pb('LB') + ' or ' + pb('RB') : touch ? '<b>ROLL</b>' : '<kbd>Q</kbd> or <kbd>E</kbd>';
    if (name === 'grab') return pad ? pb('X') : touch ? '<b>GRAB</b>' : '<kbd>X</kbd>';
    if (name === 'letgo') return pad ? pb('B') : touch ? '<b>LET GO</b>' : '<kbd>G</kbd>';
    if (name === 'wake') return pad ? 'hold ' + pb('LS') : touch ? '<b>WAKE</b>' : '<kbd>Y</kbd>';
    if (name === 'again') return pad ? pb('DOWN') : touch ? '<b>RESTART</b> on the card' : '<kbd>R</kbd>';
    return '';
  }

  // ------------------------------------------------------- start and stop
  toggle() {
    if (this.on) return this.stop('you');
    this.start();
  }

  // why you can't wakeboard from here (or '' if you can)
  blocked() {
    const g = this.g, p = g.phys, T = p.tele;
    if (g.state !== 'ride' || g.wipe.on || g.watching || g.walker || g.carPreview || g.showcaseOn) return 'later';
    if (g.surf && g.surf.on) return 'Get back on your ' + g.craftWord() + ' first.';
    if (g.isCar) return 'Wakeboarding is on the water: take a ski or a boat out.';
    if (g.world.river) return 'No wakeboarding on the river. Try a lake or the sea.';
    if (g.spec.L > 40) return 'A ship is too big to tow you. Take a ski or a smaller boat.';
    if (g.race.state === 'run' || g.race.state === 'grid' || g.raceQ) return 'Not in the middle of a race.';
    if (g.cops.active || g.taxi.carrying || g.drag.state !== 'idle' || g.schooling || (g.surfSchool && g.surfSchool.on)) return 'Finish what you are doing first.';
    if (T.speed > 6) return 'Slow down first, then ' + (g.mobile && !g.input.usingGamepad ? 'tap <b>WAKE</b>.' : 'press ' + this.k('wake') + '.');
    if (g.world.depthAt(p.px, p.pz) < 2.5) return 'Too shallow here. Head out to deeper water first.';
    if (g.patrol && g.patrol.state === 'chase') return 'Not with the Harbour Patrol after you.';
    if (g.patrol && g.patrol.inZone(p.px, p.pz)) return 'Not in the marina: it is a no-wake zone. Head out to open water first.';
    return '';
  }

  // in the surf (the driver keeps out of the breaking waves)
  inSurf(x, z) {
    const w = this.g.waves;
    return !!w.zoneMask && w.zoneMask(x, z) > 0.2;
  }

  // how far the open water goes from (x, z) heading a: deep enough, no land,
  // no ramps, no breaking waves
  freeRun(x, z, a, max) {
    const g = this.g, W = g.world;
    const dx = Math.cos(a), dz = -Math.sin(a);
    const ramps = W.ramps || [];
    for (let d = 12; d <= max; d += 12) {
      const qx = x + dx * d, qz = z + dz * d;
      if (W.depthAt(qx, qz) < 3.2) return d - 12;
      if (this.inSurf(qx, qz)) return d - 12;
      // (the marina's no-wake zone: the driver keeps out of it)
      if (g.patrol && g.patrol.inZone(qx, qz)) return d - 12;
      for (const r of ramps) if (Math.abs(r.x - qx) < 30 && Math.abs(r.z - qz) < 30) return d - 12;
      if (this.hardGround && this.hardGround(qx, qz) > -0.5) return d - 12;
      // (and room out to both sides for the rider to cut out wide)
      for (const s of [-16, 16]) {
        const sx = qx - dz * s, sz = qz + dx * s;
        if (W.depthAt(sx, sz) < 1.6 || (this.hardGround && this.hardGround(sx, sz) > -0.5)) return d - 12;
      }
    }
    return max;
  }

  // the heading with the longest clear run from here (near yaw0 if it can
  // be), with water behind for the rider to start in. null: nowhere to go
  bestHeading(x, z, yaw0) {
    const g = this.g;
    const L = this.prefs.m + 4;
    let best = null, bs = -1e9;
    for (let k = 0; k < 16; k++) {
      // (nearest the way it is pointing first)
      const off = ((k + 1) >> 1) * (k % 2 ? 1 : -1) * ((Math.PI * 2) / 16);
      const a = yaw0 + off;
      const run = this.freeRun(x, z, a, 320);
      if (run < 130) continue;
      const bx = x - Math.cos(a) * L, bz = z + Math.sin(a) * L;
      if (g.world.depthAt(bx, bz) < 1.6 || g.world.depthAt((x + bx) / 2, (z + bz) / 2) < 1.6) continue;
      if (this.hardGround && (this.hardGround(bx, bz) > -0.5 || this.hardGround((x + bx) / 2, (z + bz) / 2) > -0.5)) continue;
      const s = run - Math.abs(off) * 45;
      if (s > bs) {
        bs = s;
        best = a;
      }
    }
    return best;
  }

  // (school: Wake School is putting you in, and takes it from there)
  start(school) {
    const g = this.g, p = g.phys;
    if (this.on) return true;
    const why = this.blocked();
    if (why) {
      if (why !== 'later') g.showHint(why, 2.6);
      return false;
    }
    const yaw = this.bestHeading(p.px, p.pz, p.yaw);
    if (yaw === null) {
      g.showHint('Not enough open water here. Head out where the boat has a long clear run, then try again.', 3.2);
      return false;
    }
    // (up anchor, pointing down the run, stopped)
    g.resetAt(p.px, p.pz, yaw);
    g.syncSki();
    this.b = new Boarder();
    this.view = new BoarderView(g.scene, { rider: g.riderLk, board: boardLook(g.riderLk) });
    this.rope = new TowRope(g.scene);
    this.drv = new Rider(DRIVER_LOOK);
    g.skiGroup.add(this.drv.group);
    this.setLight(g.sky.time.ambient * 1.05);
    if (g.rider) g.rider.group.visible = false;
    if (g.model && g.model.setFirstPerson) g.model.setFirstPerson(false);
    if (g.lookBack) g.toggleLookBack();
    this.ai.home.set(p.px, 0, p.pz);
    this.ai.lastYaw = null;
    this.ai.turn = 0;
    this.t = 0;
    this.upOnce = false;
    this.fallsInRow = 0;
    this.landT = 0;
    this.swimT = 0;
    this.kick = null;
    this.lastTow = null;
    this.armS = this.armF = false;
    this.cash0 = g.career.data.src.t || 0;
    this.stats = { best: 0, landed: 0, loaded: 0, falls: 0 };
    this.findTow();
    this.restart(true);
    this.syncUi(true);
    g.syncFootBtn();
    this.camera(1 / 60);
    if (school) return true;
    // (the first time: Wake School's offer is up instead of the tip)
    if (g.wakeSchool && g.wakeSchool.onBoard()) return true;
    this.firstTip();
    return true;
  }

  firstTip() {
    const g = this.g;
    if (g.mobile && !g.input.usingGamepad) g.showHint('<b>WAKEBOARD:</b> hang on, the boat pulls you up. Steer out wide, then cut back in hard at the wake to jump it. Hold <b>LOAD / POP</b> as you cut in to go higher. <b>' + this.craftWord() + '</b> gets you back aboard.', 9);
    else g.showHint('<b>WAKEBOARD:</b> hang on, the boat pulls you up. ' + this.k('steer') + ' carve: go out wide, then cut back in hard at the wake to jump it. Hold ' + this.k('pop') + ' as you cut in to go higher. ' + this.k('wake') + ' gets you back aboard.', 9);
  }

  craftWord() {
    return this.g.spec.boat ? 'BOAT' : 'SKI';
  }

  setLight(k) {
    const set = (o) => {
      if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = k;
    };
    if (this.view) this.view.root.traverse(set);
    if (this.drv) this.drv.group.traverse(set);
  }

  // back at the helm (why: 'you', 'menu', 'swap', 'stuck', 'reset')
  stop(why) {
    const g = this.g;
    if (!this.on) return;
    if (g.wakeSchool) g.wakeSchool.left(why);
    this.view.dispose();
    this.rope.dispose();
    this.drv.group.removeFromParent();
    this.drv.dispose();
    this.b = this.view = this.rope = this.drv = null;
    const c = g.phys.ctrl;
    c.throttle = c.brake = c.steer = c.trimCmd = 0;
    if (g.rider) g.rider.group.visible = g.riderShown(g.spec);
    g.tricks.live = '';
    // (the craft's own tricks start afresh: the driver's turns are not yours)
    g.tricks.slide.on = g.tricks.wheelie.on = g.tricks.air.on = false;
    g.tricks.lastYaw = null;
    this.shout('');
    this.syncUi(false);
    g.syncFootBtn();
    if (why !== 'swap' && why !== 'reset') {
      g.cam.userYaw = g.cam.userPitch = 0;
      if (g.state === 'ride') g.snapCamera();
    }
    if (why === 'you') g.showHint('Back at the helm.', 1.6);
    else if (why === 'stuck') g.showHint('The driver ran out of water. Back at the helm: head for open water and try again.', 3.5);
  }

  // the tow point in the world right now, and how it is moving
  findTow() {
    const g = this.g, p = g.phys;
    towLocal(g.model, g.spec, this.local);
    _q.set(p.qx, p.qy, p.qz, p.qw);
    this.towW.copy(this.local).applyQuaternion(_q);
    this.towW.x += p.px;
    this.towW.y += p.py;
    this.towW.z += p.pz;
    this.towV.set(p.vx, p.vy, p.vz);
    this.towYaw = p.yaw;
    this.E.towYaw = this.towYaw;
    this.E.ropeLen = this.prefs.m;
    this.E.wakeHalf = this.wakeHalf0();
    // (about how high its wake stands where you ride)
    const s = this.slot;
    this.E.wakeTop = s && s.A > 0.01 ? s.A / Math.sqrt(1 + (this.prefs.m + s.L * 0.5) / (1.5 * s.L)) : 0;
    this.E.towing = true;
  }

  // in the water behind the boat, holding the handle, ready to be pulled up
  // (first: just started; else the boat is stopped and pointed down a clear
  // run first, wherever it had got to)
  restart(first) {
    const g = this.g, p = g.phys, b = this.b;
    if (!b) return;
    if (!first) {
      const yaw = this.bestHeading(p.px, p.pz, p.yaw);
      if (yaw === null) return this.stop('stuck');
      g.resetAt(p.px, p.pz, yaw);
      g.syncSki();
    }
    this.findTow();
    g.clearMyWake();
    const hx = Math.cos(this.towYaw), hz = -Math.sin(this.towYaw);
    const L = this.prefs.m * 0.97;
    const x = this.towW.x - hx * L, z = this.towW.z - hz * L;
    const S = this.E.sample(x, z, {});
    b.reset(x, S.h, z, this.towYaw);
    b.ropeDir.set(hx, 0, hz);
    b.events.length = 0;
    this.rope.ready = false;
    this.cam.snap = true;
    const A = this.ai;
    A.state = 'slack';
    A.vT = 0;
    A.thrI = 0.15;
    A.steerI = 0;
    A.stuck = 0;
    A.turn = 0;
    A.lastYaw = null;
    this.view.st.sit = 1;
    this.swimT = 0;
    this.lastTow = null;
    this.hudKey = '';
    if (!first) this.tip('Back on the rope. Hang on as it pulls you up.', 2.2);
  }

  // speed (km/h) and rope (m)
  bump(dv, dl) {
    const g = this.g, P = this.prefs;
    if (dv) P.kmh = clamp(P.kmh + dv, SPEED.min, SPEED.max);
    if (dl) P.m = clamp(P.m + dl, ROPE.min, ROPE.max);
    g.storeSet('wake-kmh', String(P.kmh));
    g.storeSet('wake-rope', String(P.m));
    if (this.rope) this.rope.len = P.m - BRIDLE;
    this.tip('Tow speed <b>' + P.kmh + ' km/h</b> · rope <b>' + P.m + ' m</b>.' + (dv ? ' A slower boat leaves a bigger wake. A faster one gives you more speed across it.' : dl ? ' A longer rope puts you where the wake is wider.' : ''), 2.2);
    this.hudKey = '';
  }

  // ------------------------------------------------------------- controls
  // before the physics: your controls ride the board (ctl null: a menu or
  // the help is up, hands still on the handle), and the driver drives
  drive(dt, ctl) {
    if (!this.on) return;
    this.readInput(ctl);
    this.driver(dt);
    // (while the boat is still getting up to speed the handle stays in your
    // hands through a jerk that would pull it out at full speed)
    // (and in the air, where the line snapping tight as you fly out wide is
    // no fault of yours)
    // (or just after you land, as it comes tight again)
    // (and riding, a hard cut from right out wide is not one either: only a
    // real snatch takes it)
    if (this.b) this.b.grip = this.ai.state !== 'cruise' ? 1.7 : this.b.mode === MODE.AIR || this.snapT > 0 ? 1.5 : 1.3;
  }

  readInput(ctl) {
    const g = this.g, inp = g.input, b = this.b, I = this.I;
    if (!ctl) {
      I.steer = I.spin = I.flip = I.roll = I.grab = 0;
      I.flipHit = I.rollHit = I.spinHit = 0;
      I.load = false;
      return;
    }
    const air = b.mode === MODE.AIR;
    const pad = !!inp.usingGamepad;
    const touchOnly = inp.touch.active && !pad && !inp.keys.size;
    const kb = !pad && !touchOnly;
    // Space (RT on a controller, the LOAD / POP button on a phone): crouch
    // and load the line. (Not W: that is the gas on a ski, and a thumb held
    // on it out of habit must not do anything on the board)
    const loadKey = kb ? ctl.lean < -0.5 : ctl.throttle > 0.3;
    // (easy on the edges until the boat is up to speed: a hard cut while it
    // is still pulling you up only rips the handle out of your hands)
    this.ease = damp(this.ease === undefined ? 0.35 : this.ease, this.ai.state === 'cruise' ? 1 : 0.35, 0.5, 1 / 60);
    I.steer = ctl.steer * this.ease;
    // A spin, a flip or a roll is thrown by a fresh press in the air: a key
    // or the stick held into the wake (the carve, or W out of habit) throws
    // nothing till it has been let go and pressed again. (The raw key or
    // stick, so a quick press counts)
    const raw = ctl.steerRaw || 0;
    const sDir = Math.abs(raw) > 0.5 ? Math.sign(raw) : 0;
    if (!air) this.armS = Math.abs(raw) < 0.3;
    else if (Math.abs(raw) < 0.3) this.armS = true;
    I.spin = air && this.armS ? raw : 0;
    // (pressed just after leaving the wake it still gives a late pop)
    I.load = loadKey && b.hold;
    // which way a flip is asked for (+ front): the FRONT FLIP and BACKFLIP
    // buttons on a phone, the stick up or down on a controller, W and S
    const sy = ctl.walkY || 0;
    const want = touchOnly ? (ctl.lean > 0.5 ? 1 : ctl.lean < -0.5 ? -1 : 0) : pad ? (Math.abs(sy) > 0.5 ? Math.sign(sy) : 0) : (ctl.throttle > 0.3 ? 1 : 0) - (ctl.brake > 0.3 ? 1 : 0);
    const rDir = Math.abs(ctl.trimCmd) > 0.5 ? Math.sign(ctl.trimCmd) : 0;
    const grabbing = ctl.trick > 0 && air;
    // (on the keys it is the key going down that counts: with A still held
    // from the cut, a press of D spins that way)
    const hit = (a, b) => (inp.was(a) || inp.was(b) ? 1 : 0);
    const sH = kb ? hit('KeyD', 'ArrowRight') - hit('KeyA', 'ArrowLeft') : sDir && sDir !== this.pS ? sDir : 0;
    const fH = kb ? hit('KeyW', 'ArrowUp') - hit('KeyS', 'ArrowDown') : want && want !== this.pF ? want : 0;
    const rH = kb ? hit('KeyE', 'PageUp') - hit('KeyQ', 'PageDown') : rDir && rDir !== this.pR ? rDir : 0;
    if (!air) {
      // (a flip or a roll pressed in the last moment before the wake is
      // thrown as you leave it)
      if (fH) {
        this.bufF = -fH;
        this.bufFT = this.t;
      }
      if (rH) {
        this.bufR = rH;
        this.bufRT = this.t;
      }
      I.flipHit = I.rollHit = I.spinHit = this.sPend = 0;
    } else if (!this.wasAir) {
      const ld = !!(b.air && b.air.loaded);
      I.flipHit = ld && this.bufF && this.t - this.bufFT < 0.3 ? this.bufF : 0;
      I.rollHit = ld && this.bufR && this.t - this.bufRT < 0.3 ? this.bufR : 0;
      I.spinHit = this.sPend = 0;
      this.bufF = this.bufR = 0;
    } else {
      // (a spin wants the press held a moment: a dab at the steering to
      // straighten up in the air is not one)
      if (sH) {
        this.sPend = sH;
        this.sPendT = 0;
      }
      if (this.sPend) {
        const k = inp.keys;
        const still = kb ? (this.sPend > 0 ? k.has('KeyD') || k.has('ArrowRight') : k.has('KeyA') || k.has('ArrowLeft')) : sDir === this.sPend;
        if (!still) this.sPend = 0;
        else if ((this.sPendT += 1 / 60) >= 0.1) {
          I.spinHit = this.sPend;
          this.sPend = 0;
        }
      }
      // (with X held the same keys pick the grab instead)
      if (!grabbing) {
        // (+ flip is a backflip)
        if (fH) I.flipHit = -fH;
        if (rH) I.rollHit = rH;
      }
    }
    this.wasAir = air;
    this.pS = sDir;
    this.pF = want;
    this.pR = rDir;
    if (grabbing) {
      // X grabs; with another key held it is a different grab
      const k = inp.keys;
      const shift = k.has('ShiftLeft') || k.has('ShiftRight');
      I.grab = want > 0 ? 5 : want < 0 ? 6 : rDir < 0 ? 3 : rDir > 0 ? 2 : shift ? 4 : 1;
    } else I.grab = 0;
    // (what is turning now, for the key guide)
    const A = b.air;
    I.flip = air && A && Math.abs(A.flipT - A.flip) > 0.3 ? 1 : 0;
    I.roll = air && A && Math.abs(A.rollT - A.roll) > 0.3 ? 1 : 0;
    // let go: G, B on a controller, LET GO on the touch screen
    const can = b.mode === MODE.RIDE || b.mode === MODE.START;
    const tb = inp.touch.brake > 0.5;
    if (can && b.hold && this.landT <= 0 && (inp.was('KeyG') || inp.padWas(PAD.B) || (tb && !this._tb))) b.letGo('you');
    this._tb = tb;
  }

  // the keys that are not riding (main.js hands them over)
  keys(inp) {
    // (not the same press of Y that put you on the board)
    if ((inp.was('KeyY') || inp.was('KeyU')) && this.t > 0) return this.stop('you');
    if (inp.was('KeyC')) this.nextCam();
    if (inp.was('KeyR')) this.g.wakeSchool && this.g.wakeSchool.on ? this.g.wakeSchool.again() : this.restart(false);
    if (!this.on) return;
    if (inp.was('BracketRight') || inp.was('Equal')) this.bump(SPEED.step, 0);
    if (inp.was('BracketLeft') || inp.was('Minus')) this.bump(-SPEED.step, 0);
    if (inp.was('Period')) this.bump(0, ROPE.step);
    if (inp.was('Comma')) this.bump(0, -ROPE.step);
  }

  // a controller: D-pad down starts again, the right stick the camera, the
  // left stick (click) climbs back aboard
  pad(inp) {
    if (inp.padPressed.has(PAD.DOWN)) this.g.wakeSchool && this.g.wakeSchool.on ? this.g.wakeSchool.again() : this.restart(false);
    if (inp.padWas(PAD.RS)) this.nextCam();
    if (inp.padWas(PAD.LS)) this.stop('you');
    if (inp.padPressed.has(PAD.UP) && this.g.wakeSchool) this.g.wakeSchool.padAct();
    // (the D-pad left and right: the tow speed)
    if (this.on && inp.padPressed.has(PAD.LEFT)) this.bump(-SPEED.step, 0);
    if (this.on && inp.padPressed.has(PAD.RIGHT)) this.bump(SPEED.step, 0);
  }

  nextCam() {
    this.camMode = (this.camMode + 1) % 3;
    this.cam.snap = true;
    this.g.storeSet('wake-cam', String(this.camMode));
    this.g.showHint(['Camera: <b>BEHIND YOU</b>, looking up the rope.', 'Camera: <b>FROM THE BOAT</b>, looking back at you.', 'Camera: <b>FROM THE SIDE</b>, the whole jump.'][this.camMode], 1.6);
  }

  // ---------------------------------------------------------- the driver
  // throttle to hold speed vT (a PI loop on the speed over the water)
  holdSpeed(dt, v, vT) {
    const A = this.ai, c = this.g.phys.ctrl;
    const e = vT - v;
    A.thrI = clamp(A.thrI + e * 0.5 * dt, 0, 0.9);
    c.throttle = vT < 0.3 ? 0 : clamp(A.thrI + e * 0.22, 0, 1);
    c.brake = e < -2.5 ? clamp((-e - 2.5) * 0.2, 0, 0.6) : 0;
  }

  // steer to turn at yaw rate wDes (rad/s, + to the left)
  holdTurn(dt, wDes) {
    const A = this.ai;
    const e = wDes - A.wAct;
    A.steerI = clamp(A.steerI - e * 1.6 * dt, -0.7, 0.7);
    this.g.phys.ctrl.steer = clamp(A.steerI - e * 0.9, -0.8, 0.8);
  }

  driver(dt) {
    const g = this.g, p = g.phys, A = this.ai, b = this.b;
    const c = p.ctrl;
    c.lean = c.trick = 0;
    // (trim level: no rooster tail over the rider)
    c.trimCmd = clamp(-(p.trim || 0) * 3, -1, 1);
    const v = Math.hypot(p.vx, p.vz);
    const yaw = p.yaw;
    A.wAct = A.lastYaw === null ? 0 : wrapAngle(yaw - A.lastYaw) / Math.max(dt, 1e-3);
    A.lastYaw = yaw;
    const vSet = this.prefs.kmh * KMH;
    const down = b.mode === MODE.SWIM || b.mode === MODE.FALL || !b.hold;
    if (down) {
      // rider in the water: ease off and wait (you are put back on the rope)
      A.state = 'wait';
      A.vT = 0;
      this.holdSpeed(dt, v, 0);
      c.brake = v > 1.5 ? 0.4 : 0;
      this.holdTurn(dt, 0);
      return;
    }
    if (A.state === 'wait') A.state = 'slack';
    if (A.state === 'slack') {
      // idle ahead till the line comes tight
      A.vT = 1.8;
      if (b.tension > 120 || b.mode === MODE.RIDE) A.state = 'pull';
      this.holdSpeed(dt, v, A.vT);
      this.holdTurn(dt, 0);
      return;
    }
    // hit it: up to speed in a few seconds (gentler while you are getting up)
    const ramp = A.state === 'pull' ? (b.mode === MODE.START ? 1.7 : 2.6) : 1.2;
    A.vT = Math.min(vSet, A.vT + ramp * dt);
    if (A.vT > vSet) A.vT = Math.max(vSet, A.vT - 1.5 * dt);
    if (b.mode === MODE.RIDE && A.vT >= vSet - 0.2) A.state = 'cruise';
    this.holdSpeed(dt, v, A.vT);
    this.steerOpen(dt, v);
    // aground, or up against something: back at the helm rather than drive on
    A.stuck = v < 0.9 && A.vT > 3 ? A.stuck + dt : 0;
    if (A.stuck > 2.5) this.stop('stuck');
  }

  // keep to open water: look ahead for the longest clear run near the way
  // you're going; at the end of it, a wide turn back the other way
  steerOpen(dt, v) {
    const g = this.g, p = g.phys, A = this.ai;
    const yaw = p.yaw;
    A.planT -= dt;
    if (A.planT <= 0) {
      A.planT = 0.3;
      const ahead = this.freeRun(p.px, p.pz, yaw, 260);
      const homeD = Math.hypot(p.px - A.home.x, p.pz - A.home.z);
      if (A.turn) {
        // in a turn: hold it till we're well round and the way is clear
        if (A.turned > 2.4 && ahead > 150) A.turn = 0;
      } else if (ahead < 110 || (homeD > 520 && Math.cos(Math.atan2(-(A.home.z - p.pz), A.home.x - p.px) - yaw) < 0.2)) {
        // the end of the run: turn the way there's more water
        const l = this.freeRun(p.px, p.pz, yaw + 1.2, 200), r = this.freeRun(p.px, p.pz, yaw - 1.2, 200);
        A.turn = l >= r ? 1 : -1;
        A.turned = 0;
      }
      if (!A.turn) {
        // otherwise lean a little to where the water's longest
        let best = 0, bs = -1e9;
        for (let k = -3; k <= 3; k++) {
          const a = yaw + k * 0.2;
          const s = this.freeRun(p.px, p.pz, a, 260) - Math.abs(k) * 22;
          if (s > bs) {
            bs = s;
            best = k * 0.2;
          }
        }
        A.wish = best;
      }
    }
    const R = g.spec.boat ? Math.max(46, g.spec.L * 4) : 34;
    if (A.turn) {
      const w = (Math.max(v, 3) / R) * A.turn;
      A.turned += Math.abs(A.wAct) * dt;
      this.holdTurn(dt, w);
    } else this.holdTurn(dt, clamp(A.wish * 0.35, -0.12, 0.12));
  }

  // is the driver in a turn? (Wake School waits for the straight)
  get turning() {
    return !!this.ai.turn;
  }

  // ---------------------------------------------------------- simulation
  // one physics step (h): the rider, and the rope's pull back on the craft
  step(h) {
    const b = this.b;
    if (!b) return;
    this.findTow();
    b.step(h, this.E, this.I);
    if (b.tension > 0) {
      const p = this.g.phys;
      // (the driver leans on the throttle as you cut: a light ski is not
      // hauled back as if nobody were driving it)
      const k = (b.tension / Math.max((p.m || this.g.spec.mass || 400) + 150, 800)) * h;
      p.vx -= b.ropeDir.x * k;
      p.vz -= b.ropeDir.z * k;
    }
  }

  // half the width of the wake at the rider (out to where the crest is)
  wakeHalf() {
    if (this.b && this.slot && this.slot.A > 0.01) return this.b.across(this.E).half;
    return this.wakeHalf0();
  }

  // (the same, worked out straight back from the craft)
  wakeHalf0() {
    const spec = this.g.spec;
    const d = this.prefs.m + spec.L * 0.5;
    const s = this.slot;
    const tanT = s ? s.tanT : 0.1;
    return 0.5 * spec.B + d * tanT;
  }

  // how far out to the side of the boat's track you are (m; + its right)
  get lat() {
    return this.b ? this.b.lat(this.E) : 0;
  }

  // after the physics: the rider's pose, the rope, sounds, spray, tricks
  update(dt) {
    const g = this.g, b = this.b;
    if (!b) return;
    this.t += dt;
    if (this.landT > 0) this.landT -= dt;
    if (this.snapT > 0) this.snapT -= dt;
    if (this.noAirT > 0) this.noAirT -= dt;
    g.tricks.live = '';
    g.tricks.livePts = 0;
    // the tow point jumped (the craft was reset): start again behind it
    if (this.lastTow && this.lastTow.distanceTo(this.towW) > 40) this.restart(true);
    (this.lastTow || (this.lastTow = new THREE.Vector3())).copy(this.towW);
    this.events();
    if (!this.b) return; // (an event stopped it)
    // in the water without the rope: a moment to float, then back on it
    if (b.mode === MODE.SWIM && !b.hold) {
      this.swimT += dt;
      const s = g.wakeSchool;
      if (this.swimT > 2.0 && !(s && s.holds())) {
        this.restart(false);
        if (!this.b) return;
      }
    } else this.swimT = 0;
    // the rider and the board
    this.view.update(dt, b.pos, b.q, { mode: b.mode, edge: b.edge * b.sw, load: b.load, grab: b.grab, hold: b.hold, rise: b.rise, fallKind: b.fallKind, sw: b.sw, ropeDir: b.ropeDir });
    // the line: from the tow point to the bridle on the handle (or loose)
    this.rope.len = this.prefs.m - BRIDLE;
    const apex = b.hold ? _v.copy(this.view.gripW).addScaledVector(b.ropeDir, BRIDLE) : null;
    this.rope.update(dt, this.towW, apex, (x, z) => this.E.sample(x, z, this._rs || (this._rs = {})).h, this.kick);
    this.kick = null;
    this.spray(dt);
    // the driver, sitting or standing at the helm
    if (g.rider) g.rider.group.visible = false;
    const shown = g.riderShown(g.spec);
    this.drv.group.visible = shown;
    if (shown) this.drv.update(dt, g.model, g.skiGroup, { steer: g.phys.ctrl.steer, lean: 0, tele: g.phys.tele, sea: 0.4, superman: 0 });
    // the trick you're throwing, as you throw it
    if (b.mode === MODE.AIR && b.air) {
      const A = b.air;
      const parts = [];
      const fl = Math.abs(A.flip) / (Math.PI * 2), rl = Math.abs(A.roll) / (Math.PI * 2), sp = Math.abs(A.spin) / Math.PI;
      if (fl > 0.25) parts.push(A.flip > 0 ? 'BACKFLIP' : 'FRONT FLIP');
      if (rl > 0.25) parts.push(A.roll > 0 ? 'BACKROLL' : 'FRONT ROLL');
      if (sp > 0.5) parts.push(Math.round(sp) * 180 || 180);
      if (b.grab) parts.push(GRAB_NAMES[b.grab]);
      if (A.t > 0.25 || parts.length) {
        g.tricks.live = parts.length ? parts.join(' + ') : 'AIR';
        g.tricks.livePts = Math.round(A.t * 150 + A.maxH * 70);
      }
    }
    this.focus.copy(b.pos);
    this.calls(dt);
    this.hud(dt);
    this.keyGuide();
  }

  // what happened this frame (from the physics)
  events() {
    const g = this.g, b = this.b;
    const evs = b.events.splice(0);
    const S = g.wakeSchool;
    for (const ev of evs) {
      if (!this.b) return;
      if (ev.type === 'landed' && ev.ok) {
        this.landT = 0.35;
        this.snapT = 0.9;
        const A = ev.air;
        const t = nameTrick(A, ev, this.wakeHalf());
        const s = clamp(ev.imp / 8, 0.15, 1);
        g.audio.slap?.(0.35 + 0.5 * s);
        this.splash(1 + 1.4 * s, false);
        g.input.rumble?.(0.2 + 0.5 * s, 0.4 * s, 90 + 120 * s);
        // (a bump you were only carried over is no trick: it is the jumps
        // you sprang for, and what you do in the air, that pay)
        const idle = t && !A.popped && /^(WAKE JUMP|WAKE TO WAKE|HUGE AIR)$/.test(t.label);
        if (idle) {
          if (!this.idleTip && A.t > 0.4) {
            this.idleTip = true;
            this.tip('That one just carried you over. Go out wide and cut back in hard at the wake, with ' + this.k('pop') + ' held as you come in: a jump you spring for pays.', 6);
          }
        } else if (t) {
          this.fallsInRow = 0;
          this.stats.landed++;
          this.stats.best = Math.max(this.stats.best, t.pts);
          g.tricks.award(t.label, t.pts, 'trick', { air: A.t, wake: true, flat: true, board: true });
          if (!t.clean && ev.sketch > 0.45) g.popTrick('SKETCHY', 0, 'note');
        }
        if (S) S.onLand(A, ev, t);
      } else if (ev.type === 'landed') {
        if (S) S.onLand(ev.air, ev, null);
      } else if (ev.type === 'fall') {
        this.fallsInRow++;
        this.stats.falls++;
        g.tricks.fail();
        g.popTrick(ev.why, 0, 'note');
        g.audio.splash?.(clamp(ev.speed / 10, 0.3, 1));
        this.splash(2.5 + ev.speed * 0.25, true);
        g.cam.shake = Math.max(g.cam.shake || 0, 0.5);
        g.input.rumble?.(0.6, 0.7, 260);
        if (S) S.onFall(ev.why);
        if (this.fallsInRow === 3) this.tip('Tip: one press in the air throws a spin, a flip or a roll, and it comes round by itself. Press once, early in a big jump, then leave the keys alone until you land.', 7);
      } else if (ev.type === 'letgo') {
        // the line snaps back toward the boat as hard as it was pulling
        const sp = clamp(ev.tension / 55, 0, 28);
        this.kick = new THREE.Vector3().copy(b.ropeDir).multiplyScalar(sp);
        if (ev.why === 'yanked') g.popTrick('PULLED OUT OF YOUR HANDS', 0, 'note');
        else if (ev.why === 'you') this.tip('Let go. You are put back on the rope in a moment.', 2);
        if (S) S.onLetGo(ev.why);
      } else if (ev.type === 'up') {
        if (S) S.onUp();
        if (!this.upOnce) {
          this.upOnce = true;
          this.tip(this.ctlHint(), 8);
        }
      } else if (ev.type === 'sink') g.popTrick('SANK', 0, 'note');
      else if (ev.type === 'skip') g.audio.slap?.(0.4);
      else if (ev.type === 'noair') {
        // (a flip asked for on a hop: nothing thrown, and a word why)
        if (!(this.noAirT > 0) && ev.t > 0.06) {
          this.noAirT = 2.5;
          g.popTrick('NOT ENOUGH AIR', 0, 'note');
          if (!this.noAirTip) {
            this.noAirTip = true;
            this.tip('Not enough air for a ' + ev.what + '. It takes a big jump: go out wide, cut back in hard at the wake and hold ' + this.k('pop') + ' as you come in. Then press it once, early in the jump.', 8);
          }
        }
        if (S) S.onNoAir?.(ev.what);
      } else if (ev.type === 'pop' && S) S.onPop(ev);
      else if (ev.type === 'takeoff' && S) S.onTakeoff(ev);
    }
  }

  ctlHint() {
    const g = this.g, k = (n) => this.k(n);
    if (g.mobile && !g.input.usingGamepad) return 'Up! Steer out wide, then cut back in hard at the wake to jump it. Hold <b>LOAD / POP</b> as you cut in to go higher. In a big jump, one press: steer spins, <b>BACKFLIP</b> and <b>FRONT FLIP</b> flip, <b>ROLL</b> rolls. <b>GRAB</b> grabs.';
    return 'Up! ' + k('steer') + ' carve: go out wide, then cut back in hard at the wake to jump it. Hold ' + k('pop') + ' as you cut in to go higher. In a big jump, one press: ' + k('steer') + ' spin, ' + k('flip') + ' flip, ' + k('roll') + ' roll. ' + k('grab') + ' grabs. ' + k('letgo') + ' lets go of the rope.';
  }

  // the board's spray: a fan off the rail on a hard edge
  spray(dt) {
    const g = this.g, b = this.b;
    if (b.mode !== MODE.RIDE) return;
    const sp = b.speed();
    const e = Math.abs(b.edge);
    const n0 = (sp - 3.5) * (0.12 + e) * 7 * (g.effects.density || 1) * dt * 60;
    this.sprayAcc = (this.sprayAcc || 0) + Math.max(0, n0) * 0.35;
    const fx = Math.cos(b.yaw), fz = -Math.sin(b.yaw);
    // (the spray leaves the rail that's out of the water: the opposite side
    // to the edge you're on, thrown out and back)
    const side = b.edge * b.sw > 0 ? -1 : 1;
    const rx = -fz * b.sw * side, rz = fx * b.sw * side;
    let n = 0;
    while (this.sprayAcc >= 1 && n++ < 40) {
      this.sprayAcc -= 1;
      const k = Math.random();
      const x = b.pos.x - fx * b.sw * (0.1 + 0.5 * k), z = b.pos.z - fz * b.sw * (0.1 + 0.5 * k);
      const out = 1.5 + Math.random() * 3 * e;
      g.spray.emit(x + rx * 0.25, b.pos.y + 0.05, z + rz * 0.25, b.vel.x * 0.55 + rx * out, 0.8 + Math.random() * 2.2 * e, b.vel.z * 0.55 + rz * out, 0.5 + Math.random() * 0.5, 0.05 + Math.random() * 0.05, 0.25 + Math.random() * 0.3, 1, 0.4, 0.85, 0.15);
    }
    if (this.sprayAcc > 40) this.sprayAcc = 0;
  }

  splash(s, big) {
    const g = this.g, b = this.b;
    const n = Math.round(Math.min(160, s * (big ? 40 : 22)) * (g.effects.density || 1));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283;
      const sp = 0.8 + s * (0.3 + Math.random() * 0.5);
      g.spray.emit(b.pos.x + Math.cos(a) * 0.4, b.pos.y, b.pos.z + Math.sin(a) * 0.4, Math.cos(a) * sp + b.vel.x * 0.4, 1 + s * (0.3 + Math.random() * 0.6), Math.sin(a) * sp + b.vel.z * 0.4, 0.6 + Math.random() * 0.8, 0.06 + Math.random() * 0.06, 0.3 + Math.random() * 0.4, 1, 0.4, 0.85, 0.15);
    }
  }

  // ------------------------------------------------------------- camera
  camera(dt) {
    const g = this.g, b = this.b, C = this.cam, cam = g.camera;
    const snap = C.snap;
    C.snap = false;
    // the way to the boat (steady: it doesn't swing with your spins)
    _v.copy(this.towW).sub(b.pos).setY(0);
    if (_v.lengthSq() > 1) C.dir.lerp(_v.normalize(), snap ? 1 : 1 - Math.exp(-dt * 3));
    C.dir.setY(0).normalize();
    const d = C.dir;
    const rx = -d.z, rz = d.x;
    const pos = _w, look = _v;
    const by = b.pos.y;
    const air = b.mode === MODE.AIR;
    // (a phone held upright sees a narrow slice: further back, higher, wider)
    const tall = clamp((1 - (cam.aspect || 1)) / 0.55, 0, 1);
    if (this.camMode === 1) {
      // from the boat, looking back down the rope at you
      pos.copy(this.towW).addScaledVector(d, 1.2).setY(this.towW.y + 1.1);
      look.copy(b.pos).setY(by + 0.9);
    } else if (this.camMode === 2) {
      // off to the side, the whole jump in the picture
      pos.copy(b.pos).addScaledVector(d, 2).setY(by + 2.2);
      pos.x += rx * (11 + 6 * tall);
      pos.z += rz * (11 + 6 * tall);
      look.copy(b.pos).addScaledVector(d, 3).setY(by + 1.1);
    } else {
      // behind you, looking up the line at the boat
      const far = (air ? 6.6 : 5.6) * (1 + 0.45 * tall);
      pos.copy(b.pos).addScaledVector(d, -far).setY(by + 2.1 + 0.9 * tall + (air ? 0.5 : 0));
      look.copy(b.pos).addScaledVector(d, 7).setY(by + 0.8);
    }
    const k = snap ? 1 : 1 - Math.exp(-dt * (this.camMode === 1 ? 12 : 6));
    C.pos.lerp(pos, k);
    C.look.lerp(look, snap ? 1 : 1 - Math.exp(-dt * 10));
    // (above the water and the ground)
    const S = this.E.sample(C.pos.x, C.pos.z, this._cs || (this._cs = {}));
    const floor = Math.max(S.h, this.E.ground(C.pos.x, C.pos.z)) + 0.45;
    if (C.pos.y < floor) C.pos.y = floor;
    cam.position.copy(C.pos);
    const sh = g.cam.shake || 0;
    if (sh > 0.01) {
      cam.position.x += (Math.random() - 0.5) * sh * 0.25;
      cam.position.y += (Math.random() - 0.5) * sh * 0.25;
      g.cam.shake = sh * Math.exp(-dt * 6);
    }
    cam.up.set(0, 1, 0);
    cam.lookAt(C.look);
    g.cam.pos.copy(C.pos);
    g.cam.look.copy(C.look);
    g.cam.yaw = Math.atan2(-d.z, d.x);
    const fov = 60 + 12 * tall;
    if (cam.near !== 0.1) {
      cam.near = 0.1;
      cam.updateProjectionMatrix();
    }
    g.cam.fov = damp(g.cam.fov || 60, fov, 0.4, dt);
    if (Math.abs(cam.fov - g.cam.fov) > 0.02) {
      cam.fov = g.cam.fov;
      cam.updateProjectionMatrix();
    }
    this.rope.draw(cam, b.hold ? this.view.gripW : null, this.view.gripAx);
  }

  // ------------------------------------------------------------------ HUD
  // the top bar's WAKE button, the card, the key guide, the phone's buttons
  syncUi(on) {
    const g = this.g;
    this.ui.card.hidden = !on;
    $('hud').classList.toggle('waking', on);
    $('touch').classList.toggle('waking', on);
    document.body.classList.toggle('wakeboarding', on);
    if (!on) {
      this.ui.keys.hidden = true;
      $('hud').classList.remove('wkg-on');
    }
    // a phone's buttons say what they do on the board
    const lbl = { gas: 'LOAD / POP', brake: 'LET GO', fwd: 'FRONT FLIP', back: 'BACKFLIP', trimDown: 'ROLL ↺', trimUp: 'ROLL ↻', trick: 'GRAB' };
    for (const [k, v] of Object.entries(lbl)) {
      const b = document.querySelector('#touch [data-btn="' + k + '"]');
      if (!b) continue;
      if (on) {
        if (b.dataset.wkl === undefined) {
          b.dataset.wkl = b.textContent;
          b.dataset.wkh = b.hidden ? '1' : '';
        }
        b.textContent = v;
        b.hidden = false;
      } else if (b.dataset.wkl !== undefined) {
        b.textContent = b.dataset.wkl;
        b.hidden = b.dataset.wkh === '1';
        delete b.dataset.wkl;
        delete b.dataset.wkh;
      }
    }
    if (!on) g.syncSkiHud();
    this.hudKey = '';
  }

  // a big call in the middle of the screen
  shout(html) {
    const c = this.ui.call;
    if (this._call === html) return;
    this._call = html;
    c.hidden = !html;
    c.innerHTML = html;
  }

  // HOLD SPACE! as you cut in at the wake with nothing loaded (the first few
  // jumps, and always in Wake School's jump lessons)
  calls(dt) {
    const g = this.g, b = this.b;
    const S = g.wakeSchool;
    const teach = (S && S.on && S.wantsCall()) || (this.stats.loaded < 3 && !(S && S.on));
    // cutting in from outside the wake, a second or so off it
    const lat = this.lat, half = this.wakeHalf();
    const vl = lat - (this.lat0 === undefined ? lat : this.lat0);
    this.lat0 = lat;
    const vIn = -Math.sign(lat) * vl / Math.max(dt, 1e-3);
    const now = b.mode === MODE.RIDE && b.hold && Math.abs(lat) > half && Math.abs(lat) < half + 11 && vIn > 4;
    this.cutIn = now;
    if (!teach) return this.shout('');
    if (now && b.charge < 0.05) {
      this.callT = 0.25;
      const pad = g.input.usingGamepad;
      this.shout('<b>HOLD ' + (pad ? 'RT' : g.mobile ? 'LOAD' : 'SPACE') + '!</b>');
    } else if ((this.callT = (this.callT || 0) - dt) <= 0) this.shout('');
  }

  hud(dt) {
    const g = this.g, b = this.b, u = this.ui, P = this.prefs;
    this.hudT = (this.hudT || 0) - dt;
    // (the pull on the line: every frame, it moves fast)
    const load = clamp(b.tension / 1400, 0, 1);
    u.pull.style.transform = 'scaleX(' + load.toFixed(2) + ')';
    if (this.hudT > 0) return;
    this.hudT = 0.2;
    const earned = Math.max(0, (g.career.data.src.t || 0) - this.cash0);
    const kbd = !g.mobile && !g.input.usingGamepad;
    const st = b.mode === MODE.START ? (b.rise > 0.05 ? 'GETTING UP' : 'HANG ON') : b.mode === MODE.SWIM || b.mode === MODE.FALL ? 'IN THE WATER' : b.mode === MODE.AIR ? 'AIR' : !b.hold ? 'LET GO' : b.sw < 0 ? 'RIDING SWITCH' : 'RIDING';
    const key = [st, P.kmh, P.m, earned, kbd, g.spec.boat ? 1 : 0, g.wakeSchool && g.wakeSchool.on ? 1 : 0].join('|');
    if (key === this.hudKey) return;
    this.hudKey = key;
    u.state.textContent = st;
    u.speed.textContent = P.kmh + ' km/h';
    u.ropeV.textContent = P.m + ' m';
    u.cash.textContent = money(earned);
    u.stop.textContent = 'BACK ON ' + this.craftWord() + (kbd ? ' (Y)' : '');
    u.again.textContent = 'RESTART' + (kbd ? ' (R)' : '');
    u.school.hidden = !g.wakeSchool || g.wakeSchool.on;
  }

  // the key guide: what each key does right now
  keyGuide() {
    const g = this.g, b = this.b;
    const pad = !!g.input.usingGamepad;
    const show = (!g.mobile || pad) && !(g.photo && g.photo.on) && !g.watching;
    if (this.ui.keys.hidden === show) {
      this.ui.keys.hidden = !show;
      $('hud').classList.toggle('wkg-on', show);
    }
    if (!show) return;
    if (this.padKeys !== pad) {
      this.padKeys = pad;
      for (const c of CAPS) this.caps[c.id].k.innerHTML = pad ? c.pad.map(pb).join('') + (c.padNote || '') : c.key;
    }
    const I = this.I;
    const air = b.mode === MODE.AIR;
    const riding = b.mode === MODE.RIDE;
    this.say('steer', air ? 'SPIN' : 'CARVE', air);
    this.say('pop', air ? 'POP' : b.charge > 0.05 ? 'LOADED' : this.cutIn ? 'HOLD NOW!' : 'HOLD: JUMP HIGHER', riding && (b.charge > 0.05 || this.cutIn));
    this.say('flip', 'FLIP', air);
    this.say('roll', 'ROLL', air);
    this.say('grab', 'GRAB', air);
    this.say('letgo', 'DROP ROPE', false);
    this.hold('steer', Math.abs(I.steer) > 0.25);
    this.hold('pop', !!I.load);
    this.hold('flip', Math.abs(I.flip) > 0.3);
    this.hold('roll', Math.abs(I.roll) > 0.3);
    this.hold('grab', !!I.grab);
    this.hold('letgo', !b.hold && b.mode !== MODE.START);
    for (const id of ['flip', 'roll', 'grab']) {
      const o = this.caps[id];
      const dim = !air;
      if (o.dim !== dim) o.chip.classList.toggle('dim', (o.dim = dim));
    }
  }

  say(id, txt, hot) {
    const o = this.caps[id];
    if (o.txt !== txt) o.b.textContent = o.txt = txt;
    if (o.hot !== hot) o.chip.classList.toggle('hot', (o.hot = hot));
  }

  hold(id, down) {
    const o = this.caps[id];
    if (o.down !== down) o.chip.classList.toggle('down', (o.down = down));
  }

  // --------------------------------------------------------------- online
  // what other players are sent: [the board ..., rope tension, rope length]
  pack() {
    if (!this.b) return null;
    const a = this.b.pack(this.towW);
    a.push(Math.round(this.b.tension), this.prefs.m);
    return a;
  }

  dispose() {
    if (this.on) this.stop('reset');
  }
}

// Another player on a wakeboard: their board, rider and rope, placed behind
// their own craft (from what they send)
export class RemoteBoarder {
  constructor(scene, riderLk) {
    this.view = new BoarderView(scene, { rider: riderLk, board: boardLook(riderLk) });
    this.rope = new TowRope(scene);
    this.pos = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.dir = new THREE.Vector3(1, 0, 0);
  }

  // wb: { rel, q, mode, edge, load, grab, hold, kind, rise, sw, len }, tow: world tow point
  update(dt, wb, tow, cam, water, visible) {
    const v = this.view;
    v.setVisible(visible);
    this.rope.setVisible(visible);
    if (!visible) return;
    this.pos.copy(tow).add(wb.rel);
    this.q.copy(wb.q);
    this.dir.copy(tow).sub(this.pos);
    const d = this.dir.length();
    if (d > 0.01) this.dir.divideScalar(d);
    v.update(dt, this.pos, this.q, { mode: wb.mode, edge: wb.edge * wb.sw, load: wb.load, grab: wb.grab, hold: wb.hold, rise: wb.rise, fallKind: wb.kind, sw: wb.sw, ropeDir: this.dir });
    this.rope.len = (wb.len || ROPE_LEN) - BRIDLE;
    const apex = wb.hold ? _v.copy(v.gripW).addScaledVector(this.dir, BRIDLE) : null;
    this.rope.update(dt, tow, apex, water, null);
    this.rope.draw(cam, wb.hold ? v.gripW : null, v.gripAx);
  }

  setLight(k) {
    this.view.root.traverse((o) => {
      if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = k;
    });
  }

  dispose() {
    this.view.dispose();
    this.rope.dispose();
  }
}

void _m;
