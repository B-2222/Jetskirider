// Towing a wakeboarder: who drives, the rope between them, the camera, the
// scores and the panel. The board, the rope and the rider's physics are in
// wakeboard.js.
//
// Three ways to do it:
// - 'ai': you ride and an AI driver drives your own boat or ski (it holds the
//   speed you set, keeps to open water, and comes round to pick you up when
//   you fall, sweeping the rope past you the way a real driver does)
// - 'friend': you ride behind someone else's boat or ski online (your own
//   craft waits where you left it)
// - 'driver': you drive, a friend rides behind you; cruise control holds the
//   speed for them

import * as THREE from 'three';
import { Boarder, BoarderView, TowRope, MODE, nameTrick, ROPE_LEN, ROPE_MIN, ROPE_MAX, TOW_SPEED, SPEED_MIN, SPEED_MAX, GRAB_NAMES } from './wakeboard.js';
import { Rider } from './rider.js';
import { clamp, damp, wrapAngle } from './util.js';
import { PAD } from './input.js';

export const MPH = 0.44704;
const FT = 0.3048;
const BRIDLE = 0.56;
// the AI driver: a deckhand in a blue vest
export const DRIVER_LOOK = { trim: 0x2a6fdb, char: { skin: 4, hair: 'short', hairC: 0, hat: 'front', shades: true, beard: 'stubble' } };

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

// where the rope ties on, in the craft's own frame (the group the physics
// moves): the model's tow point, through any offset the model has in it
export function towLocal(model, out) {
  model.group.updateMatrix();
  if (model.towPt) return out.copy(model.towPt).applyMatrix4(model.group.matrix);
  return out.set(-1.5, 0.3, 0);
}

// a board in the rider's colours (base colour from the kit, a bright accent)
export function boardLook(lk) {
  const c = new THREE.Color(lk && lk.trim !== undefined ? lk.trim : 0x1d6fe0);
  const hsl = c.getHSL({});
  const acc = new THREE.Color().setHSL((hsl.h + 0.5) % 1, 0.9, 0.55);
  return { board: '#' + c.getHexString(), boardAcc: '#' + acc.getHexString() };
}

// how the tow is set up (kept between sessions)
export function towPrefs(store) {
  const sp = clamp(Number(store.get('tow-speed', 20)) || 20, 12, 25);
  const rp = clamp(Number(store.get('tow-rope', 70)) || 70, 50, 85);
  return { mph: sp, ft: rp };
}

export class TowSession {
  constructor(g, mode, opt = {}) {
    this.g = g;
    this.mode = mode;
    this.peer = opt.peer || null;
    this.prefs = g.towPrefs;
    this.cruiseOn = mode !== 'driver';
    this.t = 0;
    this.towW = new THREE.Vector3();
    this.towV = new THREE.Vector3();
    this.towYaw = 0;
    this.local = new THREE.Vector3();
    this.lastTow = null;
    if (mode === 'driver') {
      this.cruiseOn = false;
      this.cruiseV = 0;
      return;
    }
    this.b = new Boarder();
    this.view = new BoarderView(g.scene, { rider: g.riderLk, board: boardLook(g.riderLk) });
    this.rope = new TowRope(g.scene);
    this.E = {
      tow: this.towW,
      towV: this.towV,
      towing: true,
      ropeLen: this.ropeLen(),
      towYaw: 0,
      sample: (x, z, o) => {
        const R = g.world.river;
        if (R) return R.water(x, z, o);
        return g.waves.sample(x, z, g.phys.time, o, true);
      },
      ground: (x, z) => {
        const HB = g.harbourGround;
        const gr = g.world.groundAt(x, z);
        return HB ? Math.max(gr, HB(x, z)) : gr;
      },
    };
    this.I = { steer: 0, load: false, flip: 0, roll: 0, grab: 0, spin: 0 };
    this.camMode = 0;
    this.cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), dir: new THREE.Vector3(1, 0, 0), snap: true };
    this.ai = { state: 'slack', vT: 0, thrI: 0.2, steerI: 0, planT: 0, wish: 0, turn: 0, turned: 0, backT: 0, home: new THREE.Vector3(), lastYaw: null, wAct: 0 };
    this.armW = false;
    this.kick = null;
    this.landT = 0;
    this.fallsInRow = 0;
    this.upOnce = false;
    if (mode === 'ai') {
      this.drv = new Rider(DRIVER_LOOK);
      g.skiGroup.add(this.drv.group);
      this.ai.home.set(g.phys.px, 0, g.phys.pz);
    }
    this.findTow(0);
    this.restart(true);
  }

  get riding() {
    return this.mode !== 'driver';
  }

  get driving() {
    return this.mode === 'driver';
  }

  speedSet() {
    return this.prefs.mph * MPH;
  }

  ropeLen() {
    return this.prefs.ft * FT;
  }

  // the craft that pulls: yours (the AI drives it) or a friend's
  towCraft() {
    const g = this.g;
    if (this.mode === 'ai') return { model: g.model, pos: _v.set(g.phys.px, g.phys.py, g.phys.pz), quat: _q.set(g.phys.qx, g.phys.qy, g.phys.qz, g.phys.qw), vel: _w.set(g.phys.vx, g.phys.vy, g.phys.vz) };
    const r = g.mp.remotes.get(this.peer);
    if (!r || !r.model || !r.state || r.state.wt !== g.mp.myId()) return null;
    return { model: r.model, pos: _v.copy(r.pos), quat: _q.copy(r.quat), vel: _w.copy(r.vel) };
  }

  // the tow point in the world this instant (h: how far into the frame)
  findTow(ahead) {
    const c = this.towCraft();
    const E = this.E;
    if (!c) {
      if (E) E.towing = false;
      return false;
    }
    towLocal(c.model, this.local);
    this.towW.copy(this.local).applyQuaternion(c.quat).add(c.pos).addScaledVector(c.vel, ahead);
    this.towV.copy(c.vel);
    const f = _m.makeRotationFromQuaternion(c.quat).elements;
    this.towYaw = Math.atan2(-f[2], f[0]);
    if (E) {
      E.towing = true;
      E.towYaw = this.towYaw;
      E.ropeLen = this.ropeLen();
    }
    return true;
  }

  // in the water behind the boat, holding the handle, ready to be pulled up
  restart(first) {
    const g = this.g;
    if (!this.findTow(0)) return;
    const hx = Math.cos(this.towYaw), hz = -Math.sin(this.towYaw);
    const L = this.ropeLen() * 0.97;
    const x = this.towW.x - hx * L, z = this.towW.z - hz * L;
    const S = this.E.sample(x, z, {});
    this.b.reset(x, S.h, z, this.towYaw);
    this.b.ropeDir.set(hx, 0, hz);
    this.rope.ready = false;
    this.cam.snap = true;
    this.ai.state = 'slack';
    this.ai.vT = 0;
    this.ai.thrI = 0.15;
    this.view.st.sit = 1;
    if (!first) g.showHint('Back in the water, holding the handle. Hang on as it pulls you up.', 2.5);
  }

  // ----------------------------------------------------------------- input
  // (from the same controls you drive with: keys, a controller or the touch
  // buttons)
  readInput(ctl) {
    const g = this.g, inp = g.input, b = this.b, I = this.I;
    if (!ctl) {
      // (paused, chatting, the help open: hands still on the handle)
      I.steer = I.spin = I.flip = I.roll = I.grab = 0;
      I.load = false;
      return;
    }
    const k = inp.keys;
    const air = b.mode === MODE.AIR;
    const touchOnly = inp.touch.active && !inp.usingGamepad && !k.size;
    const loadKey = ctl.throttle > 0.3;
    I.steer = ctl.steer;
    // (a spin starts from a fresh press in the air: the carve you held into
    // the wake doesn't throw one by itself)
    // (the raw key or stick, not the smoothed steering: a quick re-press
    // counts, and a spin answers straight away)
    const raw = ctl.walkX || 0;
    if (!air) this.armS = Math.abs(raw) < 0.3;
    else if (Math.abs(raw) < 0.3) this.armS = true;
    I.spin = air && this.armS ? raw : 0;
    // (still held just after leaving the wake it can give a late pop)
    I.load = loadKey && b.hold;
    // (W loads the line on the water and flips in the air: hold it through
    // the pop and it only counts once you've let it go and pressed again)
    if (!air) this.armW = false;
    else if (!loadKey) this.armW = true;
    const wy = touchOnly ? 0 : this.armW ? ctl.walkY : Math.min(0, ctl.walkY);
    const grabbing = ctl.trick > 0;
    if (grabbing && air) {
      const shift = k.has('ShiftLeft') || k.has('ShiftRight');
      // (on the touch screen GRAB with FRONT FLIP takes the nose, with
      // BACKFLIP the tail)
      const nose = wy > 0.5 || (touchOnly && ctl.lean > 0.5);
      const tail = wy < -0.5 || (touchOnly && ctl.lean < -0.5);
      I.grab = nose ? 5 : tail ? 6 : ctl.trimCmd < -0.5 ? 3 : ctl.trimCmd > 0.5 ? 2 : shift || ctl.lean > 0.5 ? 4 : 1;
      I.flip = I.roll = 0;
    } else {
      I.grab = 0;
      I.flip = air ? clamp(-wy - ctl.lean, -1, 1) : 0;
      I.roll = air ? clamp(ctl.trimCmd, -1, 1) : 0;
    }
    // let go: G, B on a controller, LET GO on the touch screen
    const can = b.mode === MODE.RIDE || b.mode === MODE.START;
    const tb = inp.touch.brake > 0.5;
    if (can && b.hold && this.landT <= 0 && (inp.was('KeyG') || inp.padWas(PAD.B) || (tb && !this._tb))) b.letGo('you');
    this._tb = tb;
  }

  // keys while riding (main.js hands them over)
  keys(inp) {
    const g = this.g;
    if (inp.was('KeyC')) this.nextCam();
    if (inp.was('KeyR')) this.restart(false);
    if (inp.was('KeyU')) g.endTow('you');
    if (inp.was('BracketRight') || inp.was('Equal')) this.bump(1, 0);
    if (inp.was('BracketLeft') || inp.was('Minus')) this.bump(-1, 0);
    if (inp.was('Period')) this.bump(0, 5);
    if (inp.was('Comma')) this.bump(0, -5);
  }

  nextCam() {
    this.camMode = (this.camMode + 1) % 3;
    this.cam.snap = true;
    this.g.showHint(['Camera: behind you', 'Camera: from the boat', 'Camera: from the side'][this.camMode], 1.2);
  }

  // speed and rope length (mph, ft)
  bump(dv, dl) {
    const g = this.g;
    const P = this.prefs;
    if (dv) P.mph = clamp(P.mph + dv, 12, 25);
    if (dl) P.ft = clamp(P.ft + dl, 50, 85);
    g.saveTowPrefs();
    if (this.mode === 'driver') {
      this.cruiseV = P.mph * MPH;
      if (dv) this.cruiseOn = true;
    }
    if (this.rope) this.rope.len = this.ropeLen() - BRIDLE;
    g.showHint(this.mode === 'friend' && dv ? 'Your friend sets the speed.' : 'Tow speed ' + P.mph + ' mph (' + Math.round(P.mph * 1.609) + ' km/h) · rope ' + P.ft + ' ft (' + (P.ft * FT).toFixed(1) + ' m)', 1.6);
    this.hudKey = '';
  }

  // ---------------------------------------------------------- the AI driver
  // How far the open water goes from (x, z) heading a (deep enough, no
  // land, no ramps, not out past where we started)
  freeRun(x, z, a, max) {
    const g = this.g;
    const dx = Math.cos(a), dz = -Math.sin(a);
    const ramps = g.world.ramps || [];
    for (let d = 12; d <= max; d += 12) {
      const qx = x + dx * d, qz = z + dz * d;
      if (g.world.depthAt(qx, qz) < 3.2) return d - 12;
      for (const r of ramps) if (Math.abs(r.x - qx) < 30 && Math.abs(r.z - qz) < 30) return d - 12;
      if (g.harbourGround && g.harbourGround(qx, qz) > -0.5) return d - 12;
    }
    return max;
  }

  // throttle to hold speed vT (a PI loop on the speed through the water)
  holdSpeed(dt, v, vT) {
    const A = this.ai;
    const e = vT - v;
    A.thrI = clamp(A.thrI + e * 0.05 * dt * 10, 0, 0.9);
    const thr = clamp(A.thrI + e * 0.22, 0, 1);
    const p = this.g.phys;
    p.ctrl.throttle = vT < 0.3 ? 0 : thr;
    p.ctrl.brake = e < -2.5 ? clamp((-e - 2.5) * 0.2, 0, 0.6) : 0;
  }

  // steer to turn at yaw rate wDes (rad/s, + to the left)
  holdTurn(dt, wDes) {
    const A = this.ai;
    const e = wDes - A.wAct;
    A.steerI = clamp(A.steerI - e * 1.6 * dt, -0.7, 0.7);
    this.g.phys.ctrl.steer = clamp(A.steerI - e * 0.9, -0.8, 0.8);
  }

  drive(dt) {
    const g = this.g, p = g.phys, A = this.ai, b = this.b;
    const c = p.ctrl;
    c.lean = c.trick = c.trimCmd = 0;
    if (g.isCar) return;
    const v = Math.hypot(p.vx, p.vz);
    const yaw = p.yaw;
    A.wAct = A.lastYaw === null ? 0 : wrapAngle(yaw - A.lastYaw) / Math.max(dt, 1e-3);
    A.lastYaw = yaw;
    // trim: a touch bow-down pulling the rider up, neutral cruising
    c.trimCmd = 0;
    const vSet = this.speedSet();
    const down = b.mode === MODE.SWIM || b.mode === MODE.FALL || (!b.hold && b.mode !== MODE.AIR);
    if (down && A.state !== 'back') {
      A.state = 'back';
      A.backT = 0;
      A.circleDir = 0;
    }
    if (A.state === 'slack') {
      // idle ahead till the line comes tight
      A.vT = 1.8;
      if (b.tension > 120 || b.mode === MODE.RIDE) A.state = 'pull';
      this.holdSpeed(dt, v, A.vT);
      this.holdTurn(dt, 0);
      return;
    }
    if (A.state === 'pull' || A.state === 'cruise') {
      // hit it: up to speed in a few seconds (gentler for the first metres)
      const ramp = A.state === 'pull' ? (b.mode === MODE.START ? 1.6 : 2.6) : 1.2;
      A.vT = Math.min(vSet, A.vT + ramp * dt);
      if (A.vT > vSet) A.vT = Math.max(vSet, A.vT - 1.5 * dt);
      if (b.mode === MODE.RIDE && A.vT >= vSet - 0.2) A.state = 'cruise';
      this.holdSpeed(dt, v, A.vT);
      this.steerOpen(dt, v);
      return;
    }
    if (A.state === 'back') {
      // come round and sweep the rope past the rider: slow right down, then
      // circle them so the line trails in over them
      A.backT += dt;
      const dx = b.pos.x - p.px, dz = b.pos.z - p.pz;
      const d = Math.hypot(dx, dz);
      const R = g.spec.boat ? Math.min(16, 8 + g.spec.L * 0.5) : 9;
      if (!A.circleDir) A.circleDir = wrapAngle(Math.atan2(-dz, dx) - yaw) > 0 ? 1 : -1;
      // round the rider: the tangent, pulled in or out to the circle
      const rx = dx / (d || 1), rz = dz / (d || 1);
      const tx = rz * A.circleDir, tz = -rx * A.circleDir;
      const pull = clamp((d - R) / 10, -1, 1);
      const hx = tx + rx * pull * 1.3, hz = tz + rz * pull * 1.3;
      const want = Math.atan2(-hz, hx);
      const far = d > R * 3;
      this.holdSpeed(dt, v, far ? 6 : 3.0);
      this.holdTurn(dt, clamp(wrapAngle(want - yaw) * 0.9, -0.9, 0.9));
      // (the rider's hands are on it)
      if (b.hold) {
        A.state = 'slack';
        A.vT = 0;
      } else if (A.backT > 28 && b.mode === MODE.SWIM) {
        // (or the driver throws it to them)
        this.rope.ready = false;
        b.takeHandle();
      }
    }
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
    const R = g.spec.boat ? 46 : 32;
    if (A.turn) {
      const w = (Math.max(v, 3) / R) * A.turn;
      A.turned += Math.abs(A.wAct) * dt;
      this.holdTurn(dt, w);
    } else this.holdTurn(dt, clamp(A.wish * 0.35, -0.12, 0.12));
  }

  // cruise control for a driver towing a friend: holds the set speed;
  // braking switches it off, the throttle on top of it still works
  cruise(dt, ctl) {
    if (!this.cruiseOn) return;
    const p = this.g.phys;
    if (ctl.brake > 0.3) {
      this.cruiseOn = false;
      this.g.showHint('Cruise off.', 1);
      return;
    }
    const v = Math.hypot(p.vx, p.vz);
    const A = this.ai || (this.ai = { thrI: 0.3 });
    // (it comes up to the set speed smoothly, gentler still with your rider
    // in the water: floor it and the handle's pulled out of their hands)
    const r = this.g.mp.remotes.get(this.peer);
    const up = r && r.wb && (r.wb.mode === MODE.RIDE || r.wb.mode === MODE.AIR);
    if (A.tv === undefined || A.tv > this.cruiseV) A.tv = Math.min(this.cruiseV, v);
    A.tv = Math.min(this.cruiseV, Math.max(A.tv, v - 1) + (up ? 2 : 1.3) * dt);
    // (aground, or up against something: it gives up rather than drive on)
    A.stuck = v < 0.8 && A.tv > 3 ? (A.stuck || 0) + dt : 0;
    if (A.stuck > 1.5) {
      this.cruiseOn = false;
      A.stuck = 0;
      this.g.showHint('Cruise off: you\'re stuck.', 1.8);
      this.hudKey = '';
      return;
    }
    const e = A.tv - v;
    A.thrI = clamp(A.thrI + e * 0.5 * dt, 0, 0.9);
    p.ctrl.throttle = Math.max(ctl.throttle, clamp(A.thrI + e * 0.22, 0, 1));
  }

  // ---------------------------------------------------------- simulation
  // one physics step (h): the rider, and the rope's pull back on the boat
  step(h, sub) {
    if (!this.riding) return this.pullBack(h);
    this.findTow(sub);
    const b = this.b;
    b.step(h, this.E, this.I);
    // the rope pulls the boat back as hard as it pulls the rider on
    if (this.mode === 'ai' && b.tension > 0) {
      const p = this.g.phys;
      const m = p.m || this.g.spec.mass;
      const k = (b.tension / m) * h;
      p.vx -= b.ropeDir.x * k;
      p.vz -= b.ropeDir.z * k;
    }
  }

  // (towing a friend: their rope tension pulls your craft back)
  pullBack(h) {
    const g = this.g;
    const r = g.mp.remotes.get(this.peer);
    const wb = r && r.wb;
    if (!wb || !wb.T) return;
    const p = g.phys;
    _v.set(r.wbPos.x - p.px, 0, r.wbPos.z - p.pz);
    const d = _v.length();
    if (d < 1) return;
    const k = (wb.T / (p.m || g.spec.mass)) * h;
    p.vx += (_v.x / d) * k;
    p.vz += (_v.z / d) * k;
  }

  // after the physics: the rider's pose, the rope, sounds, spray, tricks
  update(dt, ctl) {
    const g = this.g;
    this.t += dt;
    if (!this.riding) return this.driverUpdate(dt);
    const b = this.b;
    if (this.landT > 0) this.landT -= dt;
    // the combo still runs out while you ride (tricks.update isn't running)
    const tk = g.tricks;
    if (tk.comboTimer > 0) {
      tk.comboTimer -= dt;
      if (tk.comboTimer <= 0) tk.combo = 1;
    }
    tk.live = '';
    tk.livePts = 0;
    // the tow point jumped (the boat was reset): start again behind it
    if (this.lastTow && this.lastTow.distanceTo(this.towW) > 40) this.restart(false);
    (this.lastTow || (this.lastTow = new THREE.Vector3())).copy(this.towW);
    // a friend stopped towing you: the rope's gone slack in your hands
    if (this.mode === 'friend' && !this.E.towing) {
      this.lostT = (this.lostT || 0) + dt;
      if (this.lostT > 0.4 && b.hold) b.letGo('dropped');
      if (this.lostT > 4) return g.endTow('dropped');
    } else this.lostT = 0;
    // in the water too long after a fall on dry land: back behind the boat
    if (b.mode === MODE.SWIM && this.E.ground(b.pos.x, b.pos.z) > b.pos.y - 0.3) {
      this.landedT = (this.landedT || 0) + dt;
      if (this.landedT > 2) {
        this.landedT = 0;
        this.restart(false);
      }
    }
    this.events(dt);
    // the rider and the board
    this.view.update(dt, b.pos, b.q, { mode: b.mode, edge: b.edge * b.sw, load: b.load, grab: b.grab, hold: b.hold, rise: b.rise, fallKind: b.fallKind, sw: b.sw, ropeDir: b.ropeDir });
    // the line: from the tow point to the bridle on the handle (or loose)
    this.rope.len = this.ropeLen() - BRIDLE;
    const hold = b.hold && this.E.towing;
    const apex = hold ? _v.copy(this.view.gripW).addScaledVector(b.ropeDir, BRIDLE) : null;
    if (this.E.towing) this.rope.update(dt, this.towW, apex, (x, z) => this.E.sample(x, z, this._rs || (this._rs = {})).h, this.kick);
    else this.rope.update(dt, _w.set(this.rope.p[0], this.rope.p[1], this.rope.p[2]), apex, (x, z) => this.E.sample(x, z, this._rs || (this._rs = {})).h, this.kick);
    this.kick = null;
    // the rider picks the line up as it comes past
    this.takeCool = Math.max(0, (this.takeCool || 0) - dt);
    if (!b.hold && b.mode === MODE.SWIM && this.E.towing && !this.takeCool && this.rope.nearest(b.pos.x, b.pos.z) < 2.3) b.takeHandle();
    // spray off the rail when you carve, a splash when you land
    this.spray(dt);
    // the AI driver, sitting or standing at the helm
    if (this.drv) {
      g.rider.group.visible = false;
      const T = g.phys.tele;
      this.drv.update(dt, g.model, g.skiGroup, { steer: g.phys.ctrl.steer, lean: 0, tele: T, sea: 0.4, superman: 0 });
    } else g.rider.group.visible = false;
    // the trick you're throwing, as you throw it
    if (b.mode === MODE.AIR && b.air) {
      const A = b.air;
      const parts = [];
      const fl = Math.abs(A.flip) / (Math.PI * 2), rl = Math.abs(A.roll) / (Math.PI * 2), sp = Math.abs(A.spin) / Math.PI;
      if (fl > 0.25) parts.push(A.flip > 0 ? 'BACKFLIP' : 'FRONT FLIP');
      if (rl > 0.25) parts.push(A.roll > 0 ? 'BACKROLL' : 'FRONT ROLL');
      if (sp > 0.5) parts.push(Math.round(sp) * 180 || 180);
      if (b.grab) parts.push(GRAB_NAMES[b.grab]);
      tk.live = parts.length ? parts.join(' + ') : 'AIR';
      tk.livePts = Math.round(A.t * 150 + A.maxH * 70);
    }
    this.hud(dt);
  }

  // what happened this frame (from the physics)
  events(dt) {
    const g = this.g, b = this.b;
    for (const ev of b.events) {
      if (ev.type === 'landed' && ev.ok) {
        this.landT = 0.35;
        const A = ev.air;
        const wakeW = this.wakeHalf();
        const t = nameTrick(A, ev, wakeW);
        const s = clamp(ev.imp / 8, 0.15, 1);
        g.audio.slap(0.35 + 0.5 * s);
        this.splash(1 + 1.4 * s, false);
        g.input.rumble(0.2 + 0.5 * s, 0.4 * s, 90 + 120 * s);
        if (t) {
          this.fallsInRow = 0;
          g.tricks.award(t.label, Math.round(t.pts * 0.7), 'trick', { air: A.t, wake: true, board: true });
          if (!t.clean && ev.sketch > 0.45) g.popTrick('SKETCHY', 0, 'note');
        }
      } else if (ev.type === 'fall') {
        this.fallsInRow++;
        g.tricks.fail();
        g.popTrick(ev.why, 0, 'note');
        g.audio.splash(clamp(ev.speed / 10, 0.3, 1));
        this.splash(2.5 + ev.speed * 0.25, true);
        g.cam.shake = Math.max(g.cam.shake || 0, 0.5);
        g.input.rumble(0.6, 0.7, 260);
        if (this.fallsInRow === 3) g.showHint('Tip: edge away from the wake to load the line, then cut back in and let go of ' + (g.mobile ? 'LOAD / POP' : g.input.usingGamepad ? 'RT' : '<kbd>W</kbd>') + ' right at the top to pop. Land with the board flat and pointing along the way you are going.', 6);
      } else if (ev.type === 'letgo') {
        // the line snaps back toward the boat as hard as it was pulling
        const sp = clamp(ev.tension / 55, 0, 28);
        this.kick = new THREE.Vector3().copy(b.ropeDir).multiplyScalar(sp);
        // (and it's away: no grabbing it straight back as it goes)
        this.takeCool = 1.5;
        if (ev.why === 'yanked') g.popTrick('PULLED OUT OF YOUR HANDS', 0, 'note');
        else if (ev.why === 'you') g.showHint(this.mode === 'ai' ? 'Let go. The driver will come round for you.' : 'Let go.', 2);
      } else if (ev.type === 'up' && !this.upOnce) {
        this.upOnce = true;
        g.showHint(this.ctlHint(), 7);
      } else if (ev.type === 'sink') g.popTrick('SANK', 0, 'note');
      else if (ev.type === 'take') {
        g.audio.chime && g.audio.chime('step');
        if (this.mode === 'ai') this.ai.state = 'slack';
      } else if (ev.type === 'skip') g.audio.slap(0.4);
    }
    b.events.length = 0;
  }

  ctlHint() {
    const g = this.g;
    if (g.mobile) return 'Up! Steer to carve, hold LOAD / POP and let go of it at the top of the wake to pop. In the air: steer spins, FRONT FLIP / BACKFLIP flip, ROLL rolls, GRAB grabs (with a ROLL or FLIP button for other grabs). LET GO drops the handle.';
    if (g.input.usingGamepad) return 'Up! Left stick carves, hold RT to load the line and let go at the top of the wake to pop. In the air: stick spins and flips, LB/RB roll, X grabs. B lets go.';
    return 'Up! <kbd>A</kbd> <kbd>D</kbd> carve, hold <kbd>W</kbd> to load the line and let go at the top of the wake to pop. In the air: <kbd>A</kbd> <kbd>D</kbd> spin, <kbd>W</kbd> <kbd>S</kbd> flip, <kbd>Q</kbd> <kbd>E</kbd> roll, <kbd>X</kbd> grab (+ <kbd>W</kbd> <kbd>S</kbd> <kbd>Q</kbd> <kbd>E</kbd> for others). <kbd>G</kbd> lets go, <kbd>C</kbd> camera, <kbd>[</kbd> <kbd>]</kbd> speed.';
  }

  // half the width of the wake behind the tow craft at the rider (for wake
  // to wake): out to where the crest is
  wakeHalf() {
    const g = this.g;
    const spec = this.mode === 'ai' ? g.spec : (g.mp.remotes.get(this.peer) || {}).spec;
    if (!spec) return 0;
    const d = this.ropeLen() + spec.L * 0.5;
    const v = Math.max(1, this.towV.length());
    const Fr = v / Math.sqrt(9.81 * spec.L);
    const tanT = Math.min(0.354, Math.max(0.09, 0.354 * Math.min(1, Math.pow(0.5 / Math.max(Fr, 0.01), 1.5))));
    return 0.5 * spec.B + d * tanT;
  }

  // the board's spray: a fan off the rail on a hard edge, a burst on a landing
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
    while (this.sprayAcc >= 1) {
      this.sprayAcc -= 1;
      const k = Math.random();
      const x = b.pos.x - fx * b.sw * (0.1 + 0.5 * k), z = b.pos.z - fz * b.sw * (0.1 + 0.5 * k);
      const out = 1.5 + Math.random() * 3 * e;
      g.spray.emit(x + rx * 0.25, b.pos.y + 0.05, z + rz * 0.25, b.vel.x * 0.55 + rx * out, 0.8 + Math.random() * 2.2 * e, b.vel.z * 0.55 + rz * out, 0.5 + Math.random() * 0.5, 0.05 + Math.random() * 0.05, 0.25 + Math.random() * 0.3, 1, 0.4, 0.85, 0.15);
    }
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
    const pos = _w;
    const look = _v;
    const by = b.pos.y;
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
      const far = (b.mode === MODE.AIR ? 6.4 : 5.4) * (1 + 0.45 * tall);
      pos.copy(b.pos).addScaledVector(d, -far).setY(by + 2.0 + 0.9 * tall + (b.mode === MODE.AIR ? 0.6 : 0));
      look.copy(b.pos).addScaledVector(d, 7).setY(by + 0.7);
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
    const fov = 60 + 12 * tall;
    if (cam.near !== 0.1) {
      cam.near = 0.1;
      cam.updateProjectionMatrix();
    }
    g.cam.fov = damp(g.cam.fov, fov, 0.4, dt);
    if (Math.abs(cam.fov - g.cam.fov) > 0.02) {
      cam.fov = g.cam.fov;
      cam.updateProjectionMatrix();
    }
    this.rope.draw(cam, this.b.hold && this.E.towing ? this.view.gripW : null, this.view.gripAx);
  }

  // ------------------------------------------------------------------ HUD
  hud(dt) {
    const g = this.g;
    const el = g.ui.towHud;
    if (!el) return;
    this.hudT = (this.hudT || 0) - dt;
    if (this.hudT > 0) return;
    this.hudT = 0.2;
    const P = this.prefs;
    const v = this.towV.length();
    let key;
    if (this.riding) {
      const b = this.b;
      key = [this.mode, P.mph, P.ft, Math.round(v / MPH), b.mode, b.hold ? 1 : 0, Math.round(b.tension / 50)].join('|');
    } else key = ['d', P.mph, this.cruiseOn ? 1 : 0, Math.round(v / MPH)].join('|');
    if (key === this.hudKey) return;
    this.hudKey = key;
    const kbd = !g.mobile && !g.input.usingGamepad;
    const speedBtns = this.mode === 'friend' ? '' : `<button data-tw="slow" aria-label="Slower">−</button><b>${P.mph} mph</b><button data-tw="fast" aria-label="Faster">+</button>`;
    if (this.riding) {
      const b = this.b;
      const st = b.mode === MODE.START ? (this.E.towing ? 'GETTING UP' : 'WAITING') : b.mode === MODE.SWIM || b.mode === MODE.FALL ? (b.hold ? 'HOLDING ON' : this.mode === 'ai' ? 'DRIVER COMING ROUND' : 'IN THE WATER') : b.mode === MODE.AIR ? 'AIR' : 'RIDING';
      const load = clamp(b.tension / 1400, 0, 1);
      el.innerHTML = `<span class="tw-lbl">WAKEBOARD</span><span class="tw-st">${st}</span><span class="tw-row">${this.mode === 'friend' ? '<b>' + Math.round(v / MPH) + ' mph</b>' : speedBtns}<span class="tw-sep">·</span><button data-tw="short" aria-label="Shorter rope">−</button><b>${P.ft} ft</b><button data-tw="long" aria-label="Longer rope">+</button></span><span class="tw-load"><i style="width:${Math.round(load * 100)}%"></i></span><button class="tw-stop" data-tw="stop">${kbd ? 'STOP (U)' : 'STOP'}</button>`;
    } else {
      const nm = (g.mp.remotes.get(this.peer) || {}).name || 'Your friend';
      el.innerHTML = `<span class="tw-lbl">TOWING ${escapeHtml(nm).toUpperCase()}</span><span class="tw-row"><button data-tw="cruise" class="${this.cruiseOn ? 'on' : ''}">CRUISE ${this.cruiseOn ? 'ON' : 'OFF'}${kbd ? ' (U)' : ''}</button>${speedBtns}</span><span class="tw-st">${Math.round(v / MPH)} mph now</span><button class="tw-stop" data-tw="drop">${kbd ? 'DROP ROPE (G)' : 'DROP ROPE'}</button>`;
    }
    el.hidden = false;
  }

  // a button on the tow panel
  click(what) {
    const g = this.g;
    if (what === 'slow') this.bump(-1, 0);
    else if (what === 'fast') this.bump(1, 0);
    else if (what === 'short') this.bump(0, -5);
    else if (what === 'long') this.bump(0, 5);
    else if (what === 'stop') g.endTow('you');
    else if (what === 'cruise') this.toggleCruise();
    else if (what === 'drop') g.endTow('drop');
  }

  toggleCruise() {
    const g = this.g;
    this.cruiseOn = !this.cruiseOn;
    if (this.cruiseOn) {
      // (set to the speed you're doing, if you're going)
      const v = Math.hypot(g.phys.vx, g.phys.vz);
      if (v > SPEED_MIN) this.prefs.mph = clamp(Math.round(v / MPH), 12, 25);
      this.cruiseV = this.prefs.mph * MPH;
      if (this.ai) this.ai.tv = undefined;
    }
    g.showHint(this.cruiseOn ? 'Cruise on: ' + this.prefs.mph + ' mph. Brake to switch it off.' : 'Cruise off.', 1.6);
    this.hudKey = '';
  }

  driverUpdate(dt) {
    const g = this.g;
    const r = g.mp.remotes.get(this.peer);
    // they've let go of your rope for good, or gone
    if (!r || !r.wb || r.wb.by !== g.mp.myId()) {
      this.goneT = (this.goneT || 0) + dt;
      if (this.goneT > 3) return g.endTow('gone');
    } else this.goneT = 0;
    if (this.cruiseOn && !this.cruiseV) this.cruiseV = this.prefs.mph * MPH;
    this.towV.set(g.phys.vx, 0, g.phys.vz);
    this.hud(dt);
  }

  // for the network: [the board ..., who's towing, tension]
  pack() {
    if (!this.riding) return null;
    const a = this.b.pack(this.towW);
    a.push(Math.round(this.b.tension), Math.round(this.ropeLen() * 10) / 10, this.mode === 'ai' ? 'self' : this.peer);
    return a;
  }

  dispose() {
    const g = this.g;
    if (this.view) this.view.dispose();
    if (this.rope) this.rope.dispose();
    if (this.drv) {
      this.drv.group.removeFromParent();
      this.drv.dispose();
    }
    if (g.ui.towHud) g.ui.towHud.hidden = true;
    g.tricks.live = '';
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Another player on a wakeboard: their board, rider and rope, placed behind
// whoever is towing them (from what they send)
export class RemoteBoarder {
  constructor(scene, riderLk) {
    this.view = new BoarderView(scene, { rider: riderLk, board: boardLook(riderLk) });
    this.rope = new TowRope(scene);
    this.pos = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.dir = new THREE.Vector3(1, 0, 0);
    this.water = null;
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
    this.rope.len = Math.max(5, d > 30 ? d : ROPE_LEN) - BRIDLE;
    if (wb.len) this.rope.len = wb.len - BRIDLE;
    const apex = wb.hold ? _v.copy(v.gripW).addScaledVector(this.dir, BRIDLE) : null;
    this.rope.update(dt, tow, apex, water, null);
    this.rope.draw(cam, wb.hold ? v.gripW : null, v.gripAx);
  }

  dispose() {
    this.view.dispose();
    this.rope.dispose();
  }
}

export { ROPE_LEN, ROPE_MIN, ROPE_MAX, TOW_SPEED, SPEED_MIN, SPEED_MAX, MODE };
