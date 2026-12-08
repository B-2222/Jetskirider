// Lap timing on the MX track. Cross the start/finish line and the clock
// starts; take the four checkpoints in order and back over the line is a
// lap. Miss a checkpoint (or cut across the infield) and that lap doesn't
// count. The card on the HUD has this lap, your last and your best, and a
// split against your best at each checkpoint. Your best lap rides again
// beside you as a ghost: a see-through copy of your bike or 4WD.
//
// Bests and ghosts are kept for each bike and 4WD (a 4WD is a lot slower
// round here) in this browser's storage. The clock runs on the game's own
// time, the same steps the physics takes, so a slow frame rate doesn't
// change your times.
//
// Signed in, a lap that counts goes on the MX leaderboards (boards.js): one
// for the bikes, one for the 4WDs, this week's and all time, your best on
// each. Only a fair lap: nothing faster than the bike or 4WD can go (a
// speed or teleport cheat) and none of the admin's fun modes. The card shows
// this week's fastest lap in your class (TOP), gold when it's yours.

import * as THREE from 'three';
import { BikeModel } from './bikemodel.js';
import { CarModel } from './carmodel.js';
import { Rider } from './rider.js';
import { isBike, motoKit } from './bikes.js';
import { riderLook } from './cosmetics.js';
import { clamp } from './util.js';
import { kv } from './storage.js';

const HZ = 15; // ghost frames a second
const NEAR = 45; // further than this from the middle of the track: you've left it
const LEAVE_T = 2.5; // off the track this long and the timer packs up
const CUT_DS = 14; // the nearest bit of track jumping this far in a frame: a cut
const WIDE = 11; // a line or checkpoint only counts this close to the middle (m)
const MAX_LAP = 600;
const BACK_MAX = 300; // put back up to this far along the track (a rollover, R): the lap goes on
const KEY_BEST = 'jetski-mx-best';
const KEY_GHOST = 'jetski-mx-ghost-';
const TOP_EVERY = 60000; // look up this week's fastest lap this often (ms)

// the leaderboard a bike or 4WD laps on
export const mxBoard = (spec) => (isBike(spec) ? 'mx-bike' : 'mx-4wd');

// 1:04.213
export const lapClock = (t) => {
  // (to the thousandth first, so 9.9996 s is 0:10.000, not 0:010.000)
  const ms = Math.max(0, Math.round(t * 1000));
  const m = Math.floor(ms / 60000);
  const s = (ms - m * 60000) / 1000;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3);
};
const dClock = (d) => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2);

// a lap's frames, packed small: whole numbers (cm, thousandths), each the
// change from the frame before, in base 36
function pack(frames) {
  const out = [];
  let prev = null;
  for (const f of frames) {
    for (let c = 0; c < f.length; c++) out.push((f[c] - (prev ? prev[c] : 0)).toString(36));
    prev = f;
  }
  return out.join(',');
}
function unpack(str, nc) {
  const v = str ? str.split(',').map((x) => parseInt(x, 36)) : [];
  if (!nc || v.length % nc || v.some((x) => !Number.isFinite(x))) return null;
  const frames = [];
  let prev = new Array(nc).fill(0);
  for (let i = 0; i < v.length; i += nc) {
    const f = new Array(nc);
    for (let c = 0; c < nc; c++) f[c] = prev[c] + v[i + c];
    frames.push(f);
    prev = f;
  }
  return frames;
}

// the see-through look: one pale glassy material over every part
const ghostMat = () =>
  new THREE.MeshStandardMaterial({ color: 0xbfefff, emissive: 0x3a9cc4, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0, transparent: true, opacity: 0.34, depthWrite: false });

class Ghost {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.key = '';
    this.mat = ghostMat();
    this.q0 = new THREE.Quaternion();
    this.q1 = new THREE.Quaternion();
    this.fx = new THREE.Vector3();
    this.rx = new THREE.Vector3();
  }

  // the model for this bike or 4WD (rebuilt only when it changes)
  setSpec(spec, cw) {
    const key = spec.id + '|' + (spec.tune ? JSON.stringify(spec.tune) : '');
    if (key === this.key) return;
    this.drop();
    this.key = key;
    this.spec = spec;
    this.bike = isBike(spec);
    const C = spec.car;
    if (this.bike) {
      this.model = new BikeModel(spec, cw);
      this.wheels = [C.travelF - C.sagF, C.travelR - C.sagR].map((d) => ({ d, dv: 0, steer: 0, ang: 0, rest: d }));
      this.rider = new Rider(riderLook(cw, ''));
      this.rider.setMoto(motoKit(cw));
      this.group.add(this.model.group, this.rider.group);
    } else {
      this.model = new CarModel(spec, cw);
      this.wheels = [0, 1, 2, 3].map(() => ({ d: C.bump, steer: 0, ang: 0 }));
      this.rider = null;
      this.group.add(this.model.group);
    }
    this.group.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.material = this.mat;
        o.castShadow = false;
        o.receiveShadow = false;
        o.renderOrder = 2;
      }
    });
  }

  drop() {
    if (this.model) {
      this.model.group.removeFromParent();
      this.model.dispose();
    }
    if (this.rider) {
      this.rider.group.removeFromParent();
      this.rider.dispose();
    }
    this.model = this.rider = null;
    this.key = '';
  }

  dispose() {
    this.drop();
    this.group.removeFromParent();
    this.mat.dispose();
  }

  // where the lap had it at t seconds in: false once it's over the line
  pose(lap, t, dt, camPos) {
    const F = lap.frames;
    const x = t * HZ;
    const i = Math.floor(x);
    if (!this.model || i < 0 || i >= F.length - 1) return false;
    const k = x - i;
    const a = F[i], b = F[i + 1];
    const L = (c, s) => (a[c] + (b[c] - a[c]) * k) * s;
    const g = this.group;
    g.position.set(L(0, 0.01), L(1, 0.01), L(2, 0.01));
    this.q0.set(a[3], a[4], a[5], a[6]).normalize();
    this.q1.set(b[3], b[4], b[5], b[6]).normalize();
    g.quaternion.copy(this.q0).slerp(this.q1, k);
    const nw = lap.nw, o = 7 + nw;
    const fx = this.fx.set(1, 0, 0).applyQuaternion(g.quaternion);
    // (its speed from where it was a frame apart, for the wheels)
    const u = ((b[0] - a[0]) * fx.x + (b[2] - a[2]) * fx.z) * 0.01 * HZ;
    const sa = clamp(L(o, 0.001), -0.7, 0.7);
    const C = this.spec.car;
    for (let w = 0; w < this.wheels.length; w++) {
      const W = this.wheels[w];
      const was = W.d;
      W.d = L(7 + Math.min(w, nw - 1), 0.001);
      W.dv = dt > 0 ? (W.d - was) / dt : 0;
      W.steer = (this.bike ? w === 0 : w < 2) ? sa : 0;
      W.ang += (u / (this.bike ? (w === 0 ? C.Rf : C.Rr) : C.R)) * dt;
    }
    // (it fades out close to the camera, so it never blocks your view)
    const dist = camPos ? g.position.distanceTo(camPos) : 99;
    const fade = clamp((dist - 2) / 4, 0, 1);
    this.mat.opacity = 0.34 * fade;
    g.visible = fade > 0.02;
    if (this.bike) {
      this.rx.set(0, 0, 1).applyQuaternion(g.quaternion);
      const st = L(o + 1, 0.01), ln = L(o + 2, 0.01);
      const tele = { wheels: this.wheels, steerAngle: sa, u, speed: Math.abs(u), pitch: Math.asin(clamp(fx.y, -1, 1)), lean: Math.asin(clamp(-this.rx.y, -1, 1)), rider: clamp(ln, -1, 1), airborne: !!a[o + 3], slip: 0 };
      this.model.update(tele, dt);
      if (dist < 140) {
        g.updateMatrixWorld(true);
        this.rider.update(dt, this.model, g, { steer: st, lean: ln, tele, sea: 0.5, superman: 0 });
      }
    } else this.model.update({ wheels: this.wheels, steerAngle: sa, brakeLight: 0 }, dt);
    return true;
  }

  hide() {
    this.group.visible = false;
  }
}

export class MxLaps {
  constructor(game, mx) {
    this.game = game;
    this.mx = mx;
    this.ui = {
      root: document.getElementById('mxlap'),
      time: document.getElementById('mxTime'),
      sub: document.getElementById('mxSub'),
      last: document.getElementById('mxLast'),
      best: document.getElementById('mxBest'),
      top: document.getElementById('mxTop'),
      topW: document.getElementById('mxTopW'),
      split: document.getElementById('mxSplit'),
    };
    this.tops = {}; // board -> this week's fastest { name, v, me } (or null)
    this.topAt = {}; // board -> when it was looked up
    this.cache = {};
    this.q = {};
    this.on = false; // on the track: the card is up
    this.state = 'wait'; // 'wait' for the line, 'run' a lap
    this.offT = 0;
    this.lapN = 0;
    this.last = null; // { t, ok }
    this.splitT = 0;
    this.bests = this.loadBests();
    this.ghost = new Ghost(game.scene);
    this.ghostLap = null; // the best lap's frames, for this vehicle
    this.ghostId = '';
    this.showGhost = true;
  }

  loadBests() {
    try {
      const b = JSON.parse(kv.getItem(KEY_BEST) || '{}');
      return b && typeof b === 'object' ? b : {};
    } catch {
      return {};
    }
  }

  best(id) {
    const b = this.bests[id];
    return b && Number.isFinite(b.t) && b.t > 0 ? b : null;
  }

  // the best lap's ghost for this vehicle, off storage
  loadGhost(id) {
    if (this.ghostId === id) return this.ghostLap;
    this.ghostId = id;
    this.ghostLap = null;
    try {
      const g = JSON.parse(kv.getItem(KEY_GHOST + id) || 'null');
      if (g && g.v === 1 && g.hz === HZ && (g.nw === 2 || g.nw === 4)) {
        const frames = unpack(g.d, 11 + g.nw);
        if (frames && frames.length > 4) this.ghostLap = { t: g.t, nw: g.nw, frames };
      }
    } catch {
      this.ghostLap = null;
    }
    return this.ghostLap;
  }

  saveBest(id, t, cps, frames, nw, cw) {
    this.bests[id] = { t: Math.round(t * 1000) / 1000, cps: cps.map((c) => Math.round(c * 1000) / 1000), at: Date.now() };
    try {
      kv.setItem(KEY_BEST, JSON.stringify(this.bests));
    } catch {
      /* storage off */
    }
    const lap = { t, nw, frames };
    try {
      kv.setItem(KEY_GHOST + id, JSON.stringify({ v: 1, hz: HZ, nw, cw, t: this.bests[id].t, d: pack(frames) }));
    } catch {
      /* storage full or off: the ghost just lasts this visit */
    }
    this.ghostId = id;
    this.ghostLap = lap;
  }

  // (a teleport, a respawn back at the last good spot: that lap's off)
  jumped() {
    this.sPrev = undefined;
    if (this.state === 'run') this.cancelLap('');
  }

  cancelLap(why) {
    this.state = 'wait';
    this.frames = null;
    this.ghost.hide();
    if (why) this.game.showHint(why, 2.4);
  }

  // a distance along the track, the short way round (-L/2..L/2)
  wrap(ds) {
    const L = this.mx.L;
    if (ds > L / 2) ds -= L;
    if (ds < -L / 2) ds += L;
    return ds;
  }

  // has s gone forwards over x (between s0 and s1)? How far through, 0..1
  crossing(x, s0, s1, ds) {
    if (!(ds > 0)) return -1;
    const L = this.mx.L;
    let xx = x;
    if (xx < s0) xx += L;
    return xx > s0 && xx <= s0 + ds ? (xx - s0) / ds : -1;
  }

  // one frame of the bike or 4WD, as whole numbers
  sample(p, nw) {
    const T = p.tele;
    const r = (v, s) => Math.round((v || 0) * s);
    const f = [r(p.px, 100), r(p.py, 100), r(p.pz, 100), r(p.qx, 1e4), r(p.qy, 1e4), r(p.qz, 1e4), r(p.qw, 1e4)];
    const W = T.wheels || p.wheels || [];
    for (let i = 0; i < nw; i++) f.push(r(W[i] ? W[i].d : 0, 1000));
    f.push(r(T.steerAngle, 1000), r(p.ctrl.steer, 100), r(p.ctrl.lean, 100), T.airborne || (p.wheels && p.wheels.every((w) => !w.contact)) ? 1 : 0);
    return f;
  }

  startLap(t0, p, spec) {
    this.state = 'run';
    this.lapT = t0;
    this.lapN++;
    this.cpNext = 0;
    this.cps = [];
    this.ok = true;
    this.fair = true; // (for the leaderboards: see update)
    this.unfair = '';
    this.winT = 0; // (how far it went in the last second or so)
    this.winD = 0;
    this.nw = isBike(spec) ? 2 : 4;
    this.frames = [];
    this.recT = 0;
    this.lapId = spec.id;
    this.lapCw = this.game.cwIndex ? this.game.cwIndex[spec.id] || 0 : 0;
    this.record(p);
  }

  record(p) {
    if (!this.frames) return;
    // (on the game's clock: a frame for every 1/15 s of the lap)
    while (this.recT <= this.lapT + 1e-6) {
      this.frames.push(this.sample(p, this.nw));
      this.recT += 1 / HZ;
    }
  }

  flashSplit(text, cls) {
    this.splitT = 3;
    const el = this.ui.split;
    el.textContent = text;
    el.className = 'mx-split ' + cls;
    el.hidden = false;
  }

  finishLap(t, p, spec) {
    const id = this.lapId;
    const was = this.best(id);
    if (!this.ok) {
      this.last = { t, ok: false };
      this.game.banner('LAP DOESN’T COUNT', 1.8);
      return;
    }
    this.last = { t, ok: true };
    this.record(p);
    // (the last frame on the line itself)
    if (this.frames) this.frames.push(this.sample(p, this.nw));
    const gain = was ? t - was.t : 0;
    if (!was || t < was.t) {
      this.saveBest(id, t, this.cps, this.frames, this.nw, this.lapCw);
      this.game.banner((was ? 'NEW BEST · ' : 'LAP · ') + lapClock(t), 2.6);
      if (was) this.flashSplit(dClock(gain), 'down');
      this.game.audio.tick?.();
    } else {
      this.game.banner('LAP · ' + lapClock(t), 2.2);
      this.flashSplit(dClock(gain), 'up');
    }
    this.game.input?.rumble?.(0.3, 0.5, 160);
    if (this.fair) this.post(t, spec).catch((e) => console.warn('jetski: MX leaderboard', e));
    else if (this.unfair === 'fun' && !this.funSaid) {
      this.funSaid = true;
      this.game.showHint('The admin’s fun modes are on: laps don’t go on the leaderboard.', 3);
    }
  }

  // A lap that counted: onto the MX leaderboards (this week's and all time)
  // wherever it beats what you have there, then a word on where it put you.
  async post(t, spec) {
    const G = this.game;
    const A = G.accounts;
    if (spec.admin || !G.boards || !A) return;
    if (A.state !== 'in') {
      if (A.state === 'guest' && !this.signSaid) {
        this.signSaid = true;
        G.showHint('Sign up in the garage to put your laps on the MX leaderboard.', 3);
      }
      return;
    }
    const board = mxBoard(spec);
    const res = await G.boards.submitLap(board, t, G.mp && G.mp.nick, spec.id);
    if (!res.week && !res.all) return;
    const [wk, all] = await Promise.all([G.boards.top(board, 0), G.boards.top(board, 0, true)]);
    this.tops[board] = wk[0] || null;
    this.topAt[board] = performance.now();
    const iw = wk.findIndex((r) => r.me);
    const ia = all.findIndex((r) => r.me);
    const bits = [];
    if (iw >= 0) bits.push('#' + (iw + 1) + ' this week');
    if (ia >= 0) bits.push('#' + (ia + 1) + ' all time');
    if (!bits.length) bits.push(res.all ? 'your best ever is on the board' : 'your best this week is on the board');
    G.toast(board === 'mx-bike' ? 'MX BIKES LEADERBOARD' : 'MX 4WD LEADERBOARD', lapClock(t) + ' · ' + bits.join(' · '), 0);
  }

  // this week's fastest lap on a board, for the card
  async fetchTop(board) {
    this.topAt[board] = performance.now();
    const rows = await this.game.boards.top(board, 30000);
    this.tops[board] = rows[0] || null;
  }

  // every frame: dt is the game time the physics just took
  update(dt, p, spec, live, camPos) {
    const mx = this.mx;
    const q = live ? mx.near(p.px, p.pz, this.q) : null;
    const onTrack = !!q && q.d < NEAR;
    this.offT = onTrack ? 0 : this.offT + dt;
    // (up once you're on the track; a moment off it, wide of a corner,
    // doesn't take it down)
    if (!live || (!onTrack && (!this.on || this.offT > LEAVE_T))) {
      if (this.on) this.hideCard();
      this.sPrev = undefined;
      return;
    }
    if (!this.on) this.showCard(spec);
    if (spec.id !== this.lapId && this.state === 'run') this.cancelLap('');
    // (moved further than it could ride in a frame: a teleport or a respawn.
    // Put back a little way along the track after a rollover, or R, the lap
    // goes on: that never helps. Anywhere else, it's over.)
    let hop = this.px !== undefined ? Math.hypot(p.px - this.px, p.pz - this.pz) : 0;
    if (hop > 12) {
      const back = onTrack && this.sPrev !== undefined ? this.wrap(q.s - this.sPrev) : NaN;
      if (back <= 0 && back > -BACK_MAX) {
        this.sPrev = q.s;
        this.latPrev = q.lat;
        hop = 0;
      } else this.jumped();
    }
    this.px = p.px;
    this.pz = p.pz;
    if (this.state === 'run') {
      this.lapT += dt;
      this.record(p);
      if (this.lapT > MAX_LAP) this.cancelLap('');
      // (a lap for the leaderboards: none of the admin's fun modes, and
      // never faster than it can go, a second at a time: a speed cheat, or
      // teleports in short hops. A crash put back where it fell is a small
      // hop once, nowhere near enough.)
      this.winT += dt;
      this.winD += hop;
      const f = p.fun;
      let why = f && (f.turbo !== 1 || f.lowGrav) ? 'fun' : '';
      if (this.winT >= 1) {
        if (this.winD / this.winT > Math.max(45, (spec.top || 40) * 1.6)) why = why || 'fast';
        this.winT = this.winD = 0;
      }
      if (why && this.fair) {
        this.fair = false;
        this.unfair = why;
      }
    }
    if (q && this.sPrev !== undefined) {
      const ds = this.wrap(q.s - this.sPrev);
      const inside = Math.abs(q.lat) < WIDE && Math.abs(this.latPrev) < WIDE;
      if (Math.abs(ds) > CUT_DS) {
        // (the nearest bit of track jumped: across the infield)
        if (this.state === 'run' && this.ok) {
          this.ok = false;
          this.game.showHint('You cut the track: this lap won’t count. Cross the line to start again.', 2.6);
        }
      } else if (inside && ds > 0) {
        // the checkpoints, in order
        for (let k = 0; k < mx.cps.length; k++) {
          if (this.crossing(mx.cps[k], this.sPrev, q.s, ds) < 0 || this.state !== 'run') continue;
          if (k === this.cpNext) {
            const at = this.lapT - (1 - this.crossing(mx.cps[k], this.sPrev, q.s, ds)) * dt;
            this.cps.push(at);
            this.cpNext++;
            this.game.audio.tick?.();
            const b = this.best(this.lapId);
            if (this.ok && b && b.cps && Number.isFinite(b.cps[k])) {
              const d = at - b.cps[k];
              this.flashSplit('CP' + (k + 1) + '  ' + dClock(d), d <= 0 ? 'down' : 'up');
            } else if (this.ok) this.flashSplit('CHECKPOINT ' + (k + 1), 'plain');
          } else if (k > this.cpNext && this.ok) {
            this.ok = false;
            this.game.showHint('You missed checkpoint ' + (this.cpNext + 1) + ': this lap won’t count. Cross the line to start again.', 2.8);
          }
        }
        // the line: a lap done, and the next one under way
        const f = this.crossing(mx.lineS, this.sPrev, q.s, ds);
        if (f >= 0) {
          const over = (1 - f) * dt; // (how long ago it crossed, this frame)
          const run = this.state === 'run';
          const lapT = this.lapT - over;
          const valid = run && this.cpNext === mx.cps.length && this.ok;
          if (run) {
            if (this.cpNext === mx.cps.length) this.finishLap(lapT, p, spec);
            else if (this.cpNext > 0) {
              // (back over the line before the first checkpoint: just a new start)
              this.last = { t: lapT, ok: false };
              if (this.ok) this.game.showHint('Missed a checkpoint: that lap didn’t count.', 2.4);
              this.game.banner('LAP DOESN’T COUNT', 1.6);
            }
          }
          // (an MX race counts its laps here too: mxrace.js)
          if (this.game.mxRace) this.game.mxRace.line(valid, over, lapT);
          this.startLap(over, p, spec);
        }
      }
    }
    if (q) {
      this.sPrev = q.s;
      this.latPrev = q.lat;
    }
    // the ghost: your best lap, at this lap's time
    // (not in an MX race: the others are the ones to beat)
    const gl = this.showGhost && this.state === 'run' && !this.racing ? this.loadGhost(spec.id) : null;
    if (gl) {
      this.ghost.setSpec(spec, this.game.spec === spec ? this.ghostCw(spec) : spec.colorways[0]);
      if (!this.ghost.pose(gl, this.lapT, dt, camPos)) this.ghost.hide();
    } else this.ghost.hide();
    this.render(spec);
    if (this.splitT > 0) {
      this.splitT -= dt;
      if (this.splitT <= 0) this.ui.split.hidden = true;
    }
  }

  ghostCw(spec) {
    const i = this.game.cwIndex ? this.game.cwIndex[spec.id] || 0 : 0;
    return spec.colorways[Math.min(i, spec.colorways.length - 1)];
  }

  showCard(spec) {
    this.on = true;
    this.ui.root.hidden = false;
    this.cache = {};
    this.state = 'wait';
    this.frames = null;
    this.ui.split.hidden = true;
    this.splitT = 0;
    // (not over the MX race's own word, in its box or on its grid)
    if (!this.introSaid && !(this.game.mxRace && this.game.mxRace.hud)) {
      this.introSaid = true;
      this.game.showHint('MX track: cross the start line to start the clock. Take the four checkpoints in order for a lap to count. To race your mates, stop in the orange RACE box in the paddock.', 5);
    }
    void spec;
  }

  hideCard() {
    this.on = false;
    this.ui.root.hidden = true;
    this.state = 'wait';
    this.frames = null;
    this.ghost.hide();
    this.px = undefined;
  }

  set(k, el, v) {
    if (this.cache[k] === v) return;
    this.cache[k] = v;
    el.textContent = v;
  }

  render(spec) {
    // (the MX race card takes its place while you race, or wait to, and
    // the results after)
    const hush = !!(this.game.mxRace && this.game.mxRace.hush);
    if (this.cache.hush !== hush) {
      this.cache.hush = hush;
      this.ui.root.hidden = hush;
    }
    const n = this.mx.cps.length;
    const run = this.state === 'run';
    this.set('time', this.ui.time, run ? lapClock(this.lapT) : '0:00.000');
    const sub = !run ? 'TO THE START LINE' : !this.ok ? 'LAP ' + this.lapN + ' · DOESN’T COUNT' : 'LAP ' + this.lapN + ' · CP ' + this.cpNext + '/' + n;
    this.set('sub', this.ui.sub, sub);
    const bad = run && !this.ok;
    if (this.cache.bad !== bad) {
      this.cache.bad = bad;
      this.ui.root.classList.toggle('bad', bad);
    }
    // (a lap that didn't count: its time struck through)
    this.set('last', this.ui.last, this.last ? lapClock(this.last.t) : '—');
    const vd = !!this.last && !this.last.ok;
    if (this.cache.vd !== vd) {
      this.cache.vd = vd;
      this.ui.last.classList.toggle('void', vd);
    }
    const b = this.best(spec.id);
    this.set('best', this.ui.best, b ? lapClock(b.t) : '—');
    // this week's fastest in your class (online only; looked up now and then)
    const A = this.game.accounts;
    const online = !!this.game.boards && !!A && (A.state === 'in' || A.state === 'guest' || A.state === 'cg');
    if (this.cache.online !== online) {
      this.cache.online = online;
      if (this.ui.topW) this.ui.topW.hidden = !online;
    }
    if (!online || !this.ui.top) return;
    const board = mxBoard(spec);
    if (!(performance.now() - (this.topAt[board] ?? -1e9) < TOP_EVERY)) this.fetchTop(board).catch(() => {});
    const r = this.tops[board];
    this.set('top', this.ui.top, r ? lapClock(r.v) : '—');
    const me = !!(r && r.me);
    if (this.cache.topMe !== me) {
      this.cache.topMe = me;
      this.ui.top.classList.toggle('me', me);
    }
    const who = r ? 'Fastest this week: ' + r.name : 'Nobody on the board this week yet';
    if (this.cache.topWho !== who) {
      this.cache.topWho = who;
      this.ui.topW.title = who;
    }
  }
}
