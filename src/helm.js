// At the wheel of a mate's boat.
//
// Their boat is run HERE for as long as I hold its wheel, from my own hands,
// so it answers at once. (Left on their game alone, my steering had to go to
// them and the boat come back before I saw it move: a third of a second.)
// What my copy of it does goes to them with my controls (multiplayer.js, bc.s);
// their own boat follows mine (crew.js, follow), and theirs is what everybody
// else is shown. So there is one boat on every screen: mine on my screen while
// I drive, theirs on all the others, a moment behind and moved smoothly.
import * as THREE from 'three';
import { SkiPhysics } from './physics.js';
import { clamp } from './util.js';

const _q = new THREE.Quaternion(), _b = new THREE.Box3();
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
// letting go: how long what I see of the boat takes to settle from my copy
// onto theirs (s)
const EASE = 1;
// how far my copy can be from theirs and still be the same boat (m): past
// it, theirs was moved (put back on the water somewhere else), and mine goes
// to it
const FAR = 60;

export class Helm {
  constructor(game) {
    this.g = game;
    this.p = null; // their boat, run here
    this.r = null; // whose boat it is
    this.top = 1.7; // how tall it stands (the bridges)
    this.st = null; // what I see of it, shaped as they would send it
    this.at = 0; // when it last ran (ms)
    // just let go: { r, pos, quat, vel, t, dp, dq, k, fresh }: the gap from
    // my copy to theirs, closing
    this.out = null;
    this.hud = null; // my own craft's name on the HUD, kept while theirs is up
  }

  get on() {
    return !!this.p;
  }

  // their boat once it has run a frame here (its readings are real from then)
  get live() {
    return this.st ? this.p : null;
  }

  // take their boat over, from where it is drawn now
  start(r) {
    const g = this.g;
    this.p = new SkiPhysics(r.spec, g.world);
    this.r = r;
    this.out = null;
    this.st = null;
    this.seed();
    // (how tall it stands, as my own craft's is measured)
    r.group.updateMatrixWorld(true);
    _b.setFromObject(r.model.group);
    this.top = Math.max(1.7, Math.min(_b.max.y - r.group.position.y, r.model.roofTop ?? 99));
    // its engine in my ears, its gauges and its name on my screen
    this.engine();
    if (!g.isCar) g.setHudLabels(r.spec);
    const nm = document.getElementById('skiName'), br = document.querySelector('#skiChip .chip-brand');
    if (nm && br && !this.hud) {
      this.hud = [nm.textContent, br.textContent];
      nm.textContent = r.spec.name;
      br.textContent = 'BOAT';
    }
  }

  // my copy, put where theirs is drawn
  seed() {
    const p = this.p, r = this.r, sp = r.spec;
    p.time = this.g.phys.time;
    p.px = r.pos.x;
    p.py = r.pos.y;
    p.pz = r.pos.z;
    _q.copy(r.quat).normalize();
    p.qx = _q.x;
    p.qy = _q.y;
    p.qz = _q.z;
    p.qw = _q.w;
    p.vx = r.vel.x;
    p.vy = r.vel.y;
    p.vz = r.vel.z;
    p.wx = p.wy = p.wz = 0;
    // (trimmed as they left it)
    const tr = (r.state && r.state.tr) || 0;
    p.trim = sp.standup ? 0 : clamp(tr > 0 ? tr / (sp.trimUp || 1) : tr / (sp.trimDown || 1), -1, 1);
    this.at = performance.now();
  }

  // a frame of it, from my hands (ctl: input.js; null while they are off the
  // controls: a menu open), on my own game's clock and its sea
  step(steps, h, ctl) {
    const g = this.g, p = this.p, r = this.r, sp = r.spec, c = p.ctrl;
    const now = performance.now();
    // (the game stood still a while, a tab left in the background: on from
    // where their boat is now, not from where mine was left)
    if (now - this.at > 700) {
      r.sample(now / 1000);
      this.seed();
    }
    this.at = now;
    c.throttle = ctl ? clamp(ctl.throttle || 0, 0, 1) : 0;
    c.brake = ctl ? clamp(ctl.brake || 0, 0, 1) : 0;
    c.steer = ctl ? clamp(ctl.steer || 0, -1, 1) : 0;
    c.trimCmd = ctl ? clamp(Math.round(ctl.trimCmd || 0), -1, 1) : 0;
    // (a tinny: the driver's weight is what stands it on its stern)
    c.lean = ctl && sp.bash ? clamp(ctl.lean || 0, -1, 1) : 0;
    c.trick = 0;
    if (g.phys.fun) p.fun = g.phys.fun;
    p.assist = g.waveHelp(p.px, p.pz);
    const t1 = g.phys.time;
    for (let i = 0; i < steps; i++) {
      p.time = t1 - (steps - i) * h;
      p.step(h);
      if (g.harbourScene) g.wallHit(i === steps - 1, p, sp, this.top);
    }
    g.boatHit(p);
    // what everyone is sent about a boat, as mine is doing it right now
    const T = p.tele, s = Object.assign(this.st || (this.st = {}), r.state);
    s.st = c.steer;
    s.ln = c.lean;
    s.tr = T.trimAngle || 0;
    s.pw = (T.power || 0) * (T.pumpLoad || 0);
    s.a = T.airborne ? 1 : 0;
    s.f = T.reverse > 0.05 ? 1 : 0;
    s.bp = [T.power || 0, T.pumpLoad || 0, T.nozzleDepth || 0];
  }

  // (multiplayer.js, as their boat is placed on my screen) mine while I drive
  // it; just after, theirs, with what is left of the gap to mine. Gives back
  // what to draw it from (null: what they send)
  show(r, dt) {
    const p = this.p;
    if (p && r === this.r) {
      if (Math.hypot(r.pos.x - p.px, r.pos.z - p.pz) > FAR) this.seed();
      r.pos.set(p.px, p.py, p.pz);
      r.quat.set(p.qx, p.qy, p.qz, p.qw);
      r.vel.set(p.vx, p.vy, p.vz);
      r.lag = 0;
      return this.st;
    }
    const o = this.out;
    if (!o || o.r !== r) return null;
    const since = (performance.now() - o.t) / 1000;
    if (o.fresh) {
      o.fresh = false;
      // (mine has not run this frame: on to where it would have been by now)
      o.pos.addScaledVector(o.vel, Math.min(dt, 0.05));
      o.dp.copy(o.pos).sub(r.pos);
      o.dq.copy(r.quat).invert().premultiply(o.quat);
      // (not drawn for a while, or nowhere near: nothing to settle)
      if (since > 0.3 || o.dp.length() > FAR) o.t = -1e9;
    }
    // (by the clock: a boat that is not drawn for a moment has settled all
    // the same by the time it is back)
    o.k = Math.exp(-since / EASE);
    if (o.k < 0.004) {
      this.out = null;
      return null;
    }
    r.pos.addScaledVector(o.dp, o.k);
    r.quat.premultiply(_q.identity().slerp(o.dq, o.k));
    return null;
  }

  // where my copy of their boat is, for theirs to follow: the place, the
  // heading, the speed over the water and the rate of turn
  pack() {
    const p = this.p;
    return [r2(p.px), r2(p.pz), r3(p.yaw), r2(p.vx), r2(p.vz), r3(p.wy)];
  }

  // let go of it: the boat is theirs alone again. What I see of it settles
  // from where my copy had it onto theirs (a moment behind mine): no jump
  stop() {
    const p = this.p;
    if (!p) return;
    this.out = {
      r: this.r,
      pos: new THREE.Vector3(p.px, p.py, p.pz),
      quat: new THREE.Quaternion(p.qx, p.qy, p.qz, p.qw),
      vel: new THREE.Vector3(p.vx, p.vy, p.vz),
      t: performance.now(),
      dp: new THREE.Vector3(),
      dq: new THREE.Quaternion(),
      k: 1,
      fresh: true,
    };
    this.mine();
  }

  // their boat has gone: nothing to settle onto
  drop() {
    this.out = null;
    if (this.p) this.mine();
  }

  // the engine I hear: theirs while I hold their wheel, my own craft's
  // otherwise. A new engine sound takes a moment to build, so it is put
  // together between two frames, not in the middle of one (where the boat
  // on screen would hitch at the very moment of taking or leaving the wheel)
  engine() {
    setTimeout(() => {
      const g = this.g;
      g.audio.setSpec(this.r ? this.r.spec : g.ownEngine());
    }, 0);
  }

  // my own craft's engine and gauges again
  mine() {
    const g = this.g;
    this.p = null;
    this.r = null;
    this.st = null;
    this.engine();
    if (!g.isCar) g.setHudLabels(g.spec);
    const nm = document.getElementById('skiName'), br = document.querySelector('#skiChip .chip-brand');
    if (nm && br && this.hud) {
      nm.textContent = this.hud[0];
      br.textContent = this.hud[1];
    }
    this.hud = null;
  }
}
