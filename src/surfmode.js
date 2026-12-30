// Surfing: off your ski or boat (stopped, in deep water) and onto a
// surfboard. U (or the SURF button) grabs the board; U again and your craft
// comes back to you. Paddle into the waves at the break, pop up and surf
// them; every wave is judged out of ten like a surf contest, and the heat is
// your best two.
//
// The surfer's physics and the judging are in surfing.js, what you see in
// surfmodel.js; this ties them into the game: the controls, the camera, the
// HUD, splashes and sounds, and the breaking lips from the surf.

import * as THREE from 'three';
import { SurfRider, SurfJudge, BOARDS, boardById, TowBot, ROPE_LEN, wavePay } from './surfing.js';
import { boardCode } from './surfboards.js';
import { SurfModel, Rope } from './surfmodel.js';
import { Remote } from './multiplayer.js';
import { kv } from './storage.js';
import { SURF } from './surf.js';
import { skiById } from './specs.js';
import { money } from './career.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-dt / k));
// (a critically damped spring, stepped exactly: see surfing.js)
const springTo = (o, kx, kv, target, wn, dt) => {
  const e = Math.exp(-wn * dt);
  const d0 = o[kx] - target;
  const b = o[kv] + wn * d0;
  o[kx] = target + (d0 + b * dt) * e;
  o[kv] = (o[kv] - wn * b * dt) * e;
};
// (the same for a point: p eases to (tx, ty, tz), v is how fast it is moving)
const spring3 = (p, v, tx, ty, tz, wn, dt) => {
  const e = Math.exp(-wn * dt);
  let d = p.x - tx, b = v.x + wn * d;
  p.x = tx + (d + b * dt) * e;
  v.x = (v.x - wn * b * dt) * e;
  d = p.y - ty;
  b = v.y + wn * d;
  p.y = ty + (d + b * dt) * e;
  v.y = (v.y - wn * b * dt) * e;
  d = p.z - tz;
  b = v.z + wn * d;
  p.z = tz + (d + b * dt) * e;
  v.z = (v.z - wn * b * dt) * e;
};
const wrap = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const $ = (id) => document.getElementById(id);
const STEP = 1 / 120;
const MODES = ['sit', 'lie', 'paddle', 'pop', 'ride', 'air', 'duck', 'wipe', 'tow'];

export class SurfMode {
  constructor(game) {
    this.g = game;
    this.rider = null; // the SurfRider, while you're surfing
    this.model = null;
    this.judge = new SurfJudge((name, q) => this.onMove(name, q));
    this.inp = { fwd: 0, back: 0, steer: 0, act: false, actHit: false };
    this.prevAct = false;
    this.prevTrim = 0;
    this.focus = new THREE.Vector3();
    this.proxy = { px: 0, py: 0, pz: 0 };
    this.last = null; // the last wave's score
    this.t = 0;
    this.sprayAcc = 0;
    this.dripAcc = 0;
    this.under = 0;
    this._ws = {};
    this._cv = new THREE.Vector3();
    this._fv = new THREE.Vector3();
    this._hv = new THREE.Vector3();
    this._ra = new THREE.Vector3();
    this._rb = new THREE.Vector3();
    this._eu = new THREE.Euler();
    // tow-ins: the tow buddy (and its ski), whose rope you're on, the rope
    this.bot = null;
    this.botFx = null;
    this.botDown = false; // (trimmed down for you yet)
    this.towId = null;
    this.towSrc = null;
    this.grabSrc = null;
    this.rope = null;
    let cm = 0;
    try {
      cm = +kv.getItem('surf-cam2') || 0;
    } catch {
      /* storage unavailable */
    }
    this.camMode = clamp(cm | 0, 0, 2);
    this.shoreK = 0;
    let id = 'short';
    try {
      id = kv.getItem('surf-board') || 'short';
    } catch {
      /* storage unavailable */
    }
    this.boardId = boardById(id).id;
    // (had a tow-in before: the TOW-IN button doesn't ask for attention)
    this.towKnown = false;
    try {
      this.towKnown = kv.getItem('surf-tow') === '1';
    } catch {
      /* storage unavailable */
    }
    this.env = {
      sample: (x, z, t, out) => this.g.waves.sample(x, z, t, out),
      surf: game.waves.surf,
      depth: (x, z) => this.g.world.depthAt(x, z),
    };
  }

  get on() {
    return !!this.rider;
  }

  toggle() {
    if (this.rider) return this.stop(true);
    this.start();
  }

  // a tip along the bottom (not in Surf School: its card does the talking)
  tip(html, secs) {
    const s = this.g.surfSchool;
    if (!s || !s.on) this.g.showHint(html, secs);
  }

  // why you can't surf from here (or '' if you can)
  blocked() {
    const g = this.g, T = g.phys.tele;
    if (g.state !== 'ride' || g.wipe.on || g.watching || g.walker || g.carPreview) return 'later';
    if (g.isCar) return 'Surfing is off a ski or a boat: take one out on the water.';
    if (g.world.river) return 'No surf on the river.';
    if (g.race.state === 'run' || g.race.state === 'grid' || g.raceQ) return 'Not in the middle of a race.';
    if (T.speed > 2) return g.mobile ? 'Stop first, then tap SURF to grab your board.' : 'Stop first, then press <kbd>U</kbd> to grab your board.';
    return '';
  }

  // (school: Surf School's putting you in, and takes it from there)
  start(school) {
    const g = this.g, p = g.phys;
    const why = school ? '' : this.blocked();
    if (why) {
      if (why !== 'later') g.showHint(why, 2.2);
      return;
    }
    // over the side, wherever it's deep enough
    const b = g.craftBox();
    const rx = -b.fz, rz = b.fx;
    let spot = null;
    for (const [dx, dz, d] of [[rx, rz, b.hw + 1.3], [-rx, -rz, b.hw + 1.3], [-b.fx, -b.fz, b.hl + 1.5], [b.fx, b.fz, b.hl + 1.5]]) {
      const x = b.x + dx * d, z = b.z + dz * d;
      if (g.world.depthAt(x, z) > 1.0) {
        spot = { x, z };
        break;
      }
    }
    if (!spot) return g.showHint('Too shallow to surf here. Head out to the waves.', 2.2);
    const r = new SurfRider(this.myBoard(), this.env);
    r.place(spot.x, spot.z, p.yaw, p.time);
    this.rider = r;
    this.t = p.time;
    this.model = new SurfModel(g.scene, g.riderLk, r.board);
    this.model.setLight(g.sky.time.ambient * 1.05);
    this.model.update(0, r);
    this.prevAct = true; // (the key that got you here doesn't count)
    this.prevTrim = 0;
    this.under = 0;
    this.judge.ride = null;
    this.shoreK = 0;
    this._fp = false;
    // (what you've made surfing since you got on the board: the card shows it)
    this.cash0 = g.career.data.src.t || 0;
    this.barrelT = 0;
    if (g.breakers) g.breakers.onSpit = (x, z, A) => this.spat(x, z, A);
    if (g.rider) g.rider.group.visible = false;
    if (g.model && g.model.setFirstPerson) g.model.setFirstPerson(false);
    if (g.lookBack) g.toggleLookBack();
    g.cam.yaw = p.yaw;
    g.cam.userYaw = g.cam.userPitch = 0;
    this.camera(1, true, false);
    this.syncUi(true);
    g.syncFootBtn();
    if (school) return;
    // (the first time: Surf School's offer is up instead of the tip)
    if (g.surfSchool && g.surfSchool.onBoard()) return;
    this.firstTip();
  }

  firstTip() {
    const g = this.g, p = g.phys;
    const inZone = g.waves.zoneMask(p.px, p.pz) > 0.2;
    const zone = inZone ? '' : ' The waves break in the wave zone: <kbd>G</kbd> takes you straight out to the break.';
    if (g.mobile) g.showHint(`<b>SURFING:</b> GAS paddles, the long button pops up, duck dives and pumps, and going up the wave it is AIR. <b>${inZone ? '' : 'LINE-UP</b> takes you out to the waves, <b>'}TOW-IN</b> gets a ski to tow you onto a wave, <b>${this.craftWord()}</b> gets you back on.`, 8);
    else g.showHint(`<b>SURFING:</b> <kbd>W</kbd> paddle, <kbd>A</kbd><kbd>D</kbd> turn, <kbd>Space</kbd> pop up / duck dive / pump / air off the top, <kbd>S</kbd> sit up. <kbd>Q</kbd><kbd>E</kbd> change board, <kbd>G</kbd> the line-up, <kbd>T</kbd> a tow-in (a ski tows you onto a wave), <kbd>U</kbd> back on your ${this.craftWord().toLowerCase()}.${zone}`, 9);
  }

  craftWord() {
    const g = this.g;
    return g.spec.boat ? 'BOAT' : 'SKI';
  }

  // off the board: bring = your craft comes to you (else it stays put, for a
  // respawn or a teleport that's moving it anyway)
  stop(bring) {
    const g = this.g, r = this.rider;
    if (!r) return;
    if (g.surfSchool) g.surfSchool.left(bring);
    this.judge.ride = null;
    g.audio.board = null;
    if (g.breakers) g.breakers.onSpit = null;
    this.meter(null);
    this.shout('');
    if (bring) {
      // (somewhere deep enough for it, out the back if you're in the shallows)
      const S = this.env.surf;
      let x = r.x, z = r.z;
      for (let i = 0; i < 40 && g.world.depthAt(x, z) < 1.6; i++) {
        x -= S.dx * 5;
        z -= S.dz * 5;
      }
      g.resetAt(x, z, r.yaw);
    }
    this.dropBot();
    this.towId = null;
    if (this.rope) {
      this.rope.dispose();
      this.rope = null;
    }
    this._fp = false;
    this.model.dispose();
    this.model = null;
    this.rider = null;
    if (g.rider) g.rider.group.visible = g.riderShown(g.spec);
    this.syncUi(false);
    g.syncFootBtn();
    if (bring) g.snapCamera();
  }

  // G: straight out to the line-up at the break (the craft stays where it is)
  lineup() {
    const r = this.rider, S = this.env.surf;
    if (!r) return;
    if (this.g.surfSchool && this.g.surfSchool.on) return this.g.surfSchool.again();
    if (r.mode === 'wipe') return;
    const at = this.spot();
    this.putAt(at.s, at.l, Math.atan2(S.dz, -S.dx));
    this.g.showHint(this.g.mobile ? 'The line-up. A wave is on its way: turn round, paddle (GAS) as it gets to you, and POP UP once it takes you.' : 'The line-up. A wave is on its way: turn round (<kbd>A</kbd><kbd>D</kbd>), paddle (<kbd>W</kbd>) as it gets to you, and pop up (<kbd>Space</kbd>) once it takes you.', 4.5);
  }

  // Where to sit for the next wave, the way a surfer who knows the break
  // would: just outside where it's going to break, a little off its peak on
  // the side with the longer wall, with a few seconds in hand to turn round,
  // and not where the one before it is about to land on your head.
  spot() {
    const S = this.env.surf;
    S.update(this.g.phys.time);
    const big = Math.max(0, SURF.A0 / 2.4 - 1);
    const out = 10 + 6 * big, lead = SURF.c * 4.6;
    let best = null;
    for (let i = 0; i < S.count; i++) {
      const w = S.waves[i];
      if (w.pd >= 0 || w.big * SURF.A0 < 0.7) continue;
      const gap = w.sb - out - w.sc;
      if (gap < lead || gap > lead + SURF.c * SURF.gap * 1.6) continue;
      if (!best || gap < best.gap) best = { w, gap };
    }
    if (!best) return { s: SURF.sBreak - 30 - 12 * big, l: (Math.random() - 0.5) * 40 };
    const w = best.w;
    let s = w.sb - out;
    // (one that gets there first and breaks before it: sit outside that too)
    for (let i = 0; i < S.count; i++) {
      const v = S.waves[i];
      if (v === w || v.sc <= w.sc || v.sc > s + 4) continue;
      if (v.sb < s + 6) s = Math.min(s, v.sb - out - 4);
    }
    const side = w.way || Math.sign(w.lc - w.lp) || 1;
    // (far enough along that the break does not get to you before you are on
    // your feet: on some waves it runs faster. And never off the end of the crest)
    const room = w.half + side * (w.lc - w.lp) - 15;
    const l = w.lp + side * Math.min(Math.max(12, w.vp * 2.4 - 5), Math.max(4, room));
    return { s, l };
  }

  // sitting on your board at s metres along the waves' way (from the middle
  // of the wave zone), l along the crest, facing yaw
  putAt(s, l, yaw) {
    const r = this.rider, S = this.env.surf;
    if (r.mode === 'tow') r.letGo(r.wi, 'go');
    this.judge.ride = null;
    r.place(S.cx + S.dx * s + S.nx * l, S.cz + S.dz * s + S.nz * l, yaw, this.g.phys.time);
    r.caught = false;
    this.t = this.g.phys.time;
    this.g.cam.yaw = r.yaw;
    this.camera(1, true, false);
  }

  // Is this board yours? The four free ones are everyone's; the surf shop's
  // are in your save once bought (surfboards.js, career.js)
  owns(b) {
    return !!b && (!b.price || this.g.career.hasBoard(b.id));
  }

  // the boards you can ride, in the order Q and E go through them
  myBoards() {
    return BOARDS.filter((b) => this.owns(b));
  }

  // the board you picked, if it is yours (else the free shortboard: a save
  // that has not loaded yet, or a board picked on this device by someone else)
  myBoard() {
    const b = boardById(this.boardId);
    return this.owns(b) ? b : BOARDS[0];
  }

  // (sitting, paddling or lying on it: the only times you can change board)
  canSwap() {
    const r = this.rider;
    return !!r && (r.mode === 'sit' || r.mode === 'paddle' || r.mode === 'lie');
  }

  // onto this board now (only one of yours; quiet: no hint about it)
  putOn(b, quiet) {
    const r = this.rider;
    this.boardId = b.id;
    try {
      kv.setItem('surf-board', b.id);
    } catch {
      /* ignore */
    }
    if (!r || r.board === b) return;
    r.setBoard(b);
    this.model.setBoard(b);
    this.model.setLight(this.g.sky.time.ambient * 1.05);
    if (!quiet) this.g.showHint(`<b>${b.name}</b>. ${b.about}`, 3.5);
    this.syncUi(true);
  }

  // Q and E (TRIM on a phone): the next or the last of your boards
  swapBoard(d) {
    if (!this.canSwap()) return;
    const mine = this.myBoards();
    const i = Math.max(0, mine.indexOf(this.rider.board));
    this.putOn(mine[(i + d + mine.length) % mine.length]);
  }

  // Ride this one (the surf shop's USE, Surf School's longboard). Up and
  // riding, it is under you the next time you are sitting on it (update)
  useBoard(id, quiet) {
    const b = boardById(id);
    if (b.id !== id || !this.owns(b)) return false;
    if (!this.rider || this.canSwap()) this.putOn(b, quiet);
    else {
      this.boardId = b.id;
      try {
        kv.setItem('surf-board', b.id);
      } catch {
        /* ignore */
      }
    }
    return true;
  }

  // every frame (after the craft's physics): live = the controls are yours
  update(dt, ctl, live) {
    const g = this.g, r = this.rider;
    if (!r) return;
    const I = this.inp;
    const act = live && (Math.abs(ctl.lean) > 0.5 || ctl.trick > 0.5);
    I.fwd = live ? ctl.throttle : 0;
    I.back = live ? ctl.brake : 0;
    I.steer = live ? ctl.steer : 0;
    I.steerRaw = live ? ctl.steerRaw ?? ctl.steer : 0;
    I.act = act;
    let hit = act && !this.prevAct;
    this.prevAct = act;
    // (Q and E, or TRIM on a phone: another board, sitting or paddling)
    const tc = live ? Math.sign(ctl.trimCmd || 0) : 0;
    if (tc && tc !== this.prevTrim) this.swapBoard(tc);
    this.prevTrim = tc;
    // (a board picked in the surf shop while you were up and riding: under
    // you now that you are sitting again)
    if (r.board.id !== this.boardId && this.canSwap()) {
      const b = this.myBoard();
      if (b !== r.board) this.putOn(b, true);
      else this.boardId = b.id;
    }
    // the surfer's physics runs on the craft's clock (the waves do)
    const t1 = g.phys.time;
    let t0 = this.t;
    if (!(t1 > t0) || t1 - t0 > 0.25) t0 = t1 - Math.min(dt, 0.05);
    // the tow buddy drives first, on the same clock
    if (this.bot) {
      this.bot.mine = this.towId === 'bot';
      this.bot.update(t1 - t0, t1, r);
    }
    // the crafts with a rope you could grab, and the one you're on
    const srcs = this.sources();
    this.towSrc = null;
    if (r.mode === 'tow') {
      const src = srcs.find((s) => s.id === this.towId);
      if (!src) r.tow = null;
      else {
        this.towSrc = src;
        const T = r.tow;
        T.hx = src.x - src.vx * (t1 - t0);
        T.hz = src.z - src.vz * (t1 - t0);
        T.hvx = src.vx;
        T.hvz = src.vz;
      }
    }
    this.grabSrc = null;
    if (r.mode === 'sit' || r.mode === 'paddle' || r.mode === 'lie') {
      let best = 4.5;
      for (const s of srcs) {
        const d = Math.hypot(s.x - r.x, s.z - r.z);
        if (d < best && s.speed < 4.5) {
          best = d;
          this.grabSrc = s;
        }
      }
      // (the chop shoves you both about: if you could reach it half a second
      // ago, you still can)
      if (this.grabSrc) {
        this.grabId = this.grabSrc.id;
        this.grabT = 0.5;
      } else if ((this.grabT = (this.grabT || 0) - dt) > 0) {
        this.grabSrc = srcs.find((s) => s.id === this.grabId && s.speed < 6 && Math.hypot(s.x - r.x, s.z - r.z) < 7.5) || null;
      }
      // your tow buddy hands you the rope as it pulls up: nothing to press
      // (not in Surf School, where grabbing it is the lesson, and not straight
      // after you've let go of it)
      const s = this.grabSrc;
      const hand = !!s && s.id === 'bot' && this.bot.mode === 'wait' && !(this.handOff > 0) && !this.inSchool();
      this.handT = hand ? (this.handT || 0) + dt : 0;
      if (s && (hit || this.handT > 0.7)) {
        this.towId = s.id;
        r.startTow({ hx: s.x, hz: s.z, hvx: s.vx, hvz: s.vz, len: ROPE_LEN });
        hit = false;
        this.handT = 0;
      }
    }
    this.handOff = Math.max(0, (this.handOff || 0) - dt);
    // on its rope, on a wave, with its call to let go up: a moment late, and
    // it lets you off itself
    const go = r.mode === 'tow' && this.towId === 'bot' && !!this.bot && this.bot.call === 'go' && !this.inSchool();
    this.goT = go ? (this.goT || 0) + dt : 0;
    if (this.goT > 1.1 && !hit) {
      hit = true;
      this.goT = 0;
      this.letOff = true;
    }
    const n = clamp(Math.ceil((t1 - t0) / STEP - 1e-6), 1, 30);
    const h = (t1 - t0) / n;
    for (let i = 0; i < n; i++) {
      I.actHit = hit && i === 0;
      const T = r.tow;
      if (T) {
        T.hx += T.hvx * h;
        T.hz += T.hvz * h;
      }
      r.step(h, t0 + h * (i + 1), I);
    }
    this.t = t1;
    for (const e of r.events) this.event(e);
    r.events.length = 0;
    if (this.rider !== r) return;
    // (up and riding a wave that nobody is judging, such as one you got to by
    // letting go of the rope before you were on it: it counts from here)
    if (r.mode === 'ride' && !this.judge.ride && r.carry > 0.6 && r.wi.w && r.wi.amp > 0.6 && r.rideT > 0.3) this.judge.start(r, false);
    this.judge.update(dt, r);
    // (after a fall: why you fell first, then what the wave scored)
    if (this.scoreAt > 0 && (this.scoreAt -= dt) <= 0 && this.scoreText) {
      g.banner(this.scoreText, 2.4);
      this.scoreText = null;
    }
    this.model.update(dt, r);
    this.focus.set(r.x, r.y, r.z);
    this.proxy.px = r.x;
    this.proxy.py = r.y;
    this.proxy.pz = r.z;
    this.drawTow(dt, r, t1);
    this.effects(dt, r);
    this.hud(dt, r);
  }

  // Ropes you could take hold of: your mates' skis and boats here (driving,
  // not out of them or surfing themselves), and the tow buddy's. Each: its
  // tow point (x, y, z), how it's moving, and an id (a peer, or 'bot')
  sources() {
    const g = this.g, out = this._srcs || (this._srcs = []);
    out.length = 0;
    const B = this.bot;
    if (B) {
      const s = B.stern(this._bs || (this._bs = {}));
      s.id = 'bot';
      s.name = 'TOW BUDDY';
      s.speed = B.v;
      out.push(s);
    }
    const mp = g.mp;
    if (!mp || !mp.remotes) return out;
    let i = 0;
    const pool = this._pool || (this._pool = []);
    for (const R of mp.remotes.values()) {
      const st = R.state;
      if (!st || !R.model || !R.spec || R.spec.car || R.wkOn || R.sfOn || st.w || (st.m || 'bay') !== g.mapId) continue;
      const fx = this._fv.set(1, 0, 0).applyQuaternion(R.quat);
      const l = Math.hypot(fx.x, fx.z) || 1;
      const hl = (R.spec.L || 3.4) / 2 + 0.1;
      const s = pool[i] || (pool[i] = {});
      i++;
      s.id = R.peer;
      s.name = R.name;
      s.x = R.pos.x - (fx.x / l) * hl;
      s.z = R.pos.z - (fx.z / l) * hl;
      s.y = R.pos.y + 0.45;
      s.vx = R.vel.x;
      s.vz = R.vel.z;
      s.speed = Math.hypot(R.vel.x, R.vel.z);
      s.R = R;
      out.push(s);
    }
    return out;
  }

  inSchool() {
    const s = this.g.surfSchool;
    return !!(s && s.on);
  }

  // you've had a tow-in: the button needn't ask for attention any more
  towDone() {
    if (this.towKnown) return;
    this.towKnown = true;
    try {
      kv.setItem('surf-tow', '1');
    } catch {
      /* ignore */
    }
    $('btnTowIn').classList.remove('new');
  }

  // couldn't get on a wave, twice running: the way in that needs no paddling
  towTip() {
    const g = this.g;
    if (this.bot || this.inSchool() || (this.fails || 0) < 2 || (this.towTips || 0) >= 3) return false;
    this.fails = 0;
    this.towTips = (this.towTips || 0) + 1;
    const keys = !g.mobile && !g.input.usingGamepad;
    g.showHint('<b>Hard to catch?</b> ' + (keys ? 'Press <kbd>T</kbd> for a <b>tow-in</b>' : g.mobile ? 'Tap <b>TOW-IN</b>' : 'Press <b>D-pad right</b> for a <b>tow-in</b>') + ': a ski comes over, tows you out and slings you onto a wave.', 7);
    $('btnTowIn').classList.add('new');
    return true;
  }

  // T (or TOW-IN): call the tow buddy over, or send it home
  callTow() {
    const g = this.g, r = this.rider;
    if (!r) return;
    if (g.surfSchool && g.surfSchool.on && !g.surfSchool.towOk()) return g.showHint('Tow-ins are lesson 4. One thing at a time!', 2);
    if (this.bot) {
      if (r.mode === 'tow' && this.towId === 'bot') r.letGo(r.wi, 'go');
      this.dropBot();
      return this.tip('Tow buddy sent home. ' + (g.mobile ? 'TOW-IN' : g.input.usingGamepad ? 'D-pad right' : '<kbd>T</kbd>') + ' calls it back.', 2.2);
    }
    const S = this.env.surf;
    const B = new TowBot(this.env, 3.4);
    // (in from out the back, heading for you)
    let x = r.x - S.dx * 70 + S.nx * 25, z = r.z - S.dz * 70 + S.nz * 25;
    if (g.world.depthAt(x, z) < 2) {
      x = r.x + S.nx * 40;
      z = r.z + S.nz * 40;
    }
    B.place(x, z, Math.atan2(-(r.z - z), r.x - x), g.phys.time);
    this.bot = B;
    g.audio.setSpec(skiById('rxt')); // (his engine, not yours)
    if (!this.botFx && g.mp && Remote) {
      const R = new Remote(g.mp, 'tow-buddy');
      R.sample = () => true;
      R.state = { m: g.mapId, st: 0, pw: 0, tr: 0, ln: 0, li: 0, a: 0, w: 0, f: 0 };
      R.setLook('rxt', 1, { fit: '' }, null, null);
      R.tag.hidden = true;
      this.botFx = R;
    }
    const keys = !g.mobile && !g.input.usingGamepad;
    $('btnTowIn').classList.add('on');
    this.handOff = 0;
    this.tip('<b>Tow buddy</b> on the way. Sit tight: it hands you the rope, tows you out the back and runs you onto a wave. When it says <b>LET GO</b>, ' + (keys ? 'press <kbd>Space</kbd>' : g.mobile ? 'hit the LET GO button' : 'press <b>A</b>') + ' and you\'re surfing.', 7);
  }

  dropBot() {
    if (this.bot) this.g.audio.setSpec(this.g.spec);
    $('btnTowIn').classList.remove('on');
    this.bot = null;
    this.botDown = false;
    if (this.botFx) {
      this.botFx.dispose();
      this.botFx = null;
    }
    if (this.towId === 'bot') this.towId = null;
  }

  // the engine you can hear out there: the tow buddy's working, or your own
  // craft idling, and how far off it is
  engine(T, p) {
    const r = this.rider, B = this.bot;
    const E = this._eng || (this._eng = { T: {}, ctrl: { throttle: 0, brake: 0, steer: 0 }, vol: 1, on: false, rpm: 0.11 });
    E.on = !!B;
    const d = B ? Math.hypot(B.x - r.x, B.z - r.z) : Math.hypot(p.px - r.x, p.pz - r.z);
    const under = r.mode === 'wipe' && r.wipe.t < r.wipe.hold ? 0.35 : 1;
    E.vol = (under * (1 - 0.5 * r.barrel)) / (1 + Math.pow(Math.max(0, d - 4) / 14, 1.5));
    if (!B) {
      E.T = T;
      E.ctrl = p.ctrl;
      return E;
    }
    if (E.T === T) E.T = {};
    Object.assign(E.T, T);
    E.ctrl = this._engC || (this._engC = { throttle: 0, brake: 0, steer: 0 });
    E.ctrl.throttle = B.thr;
    E.rpm += (0.11 + 0.8 * Math.pow(B.thr, 0.7) - E.rpm) * 0.08;
    Object.assign(E.T, { rpmN: E.rpm, power: Math.pow(Math.max(0, (E.rpm - 0.11) / 0.89), 1.6), pumpLoad: 1, speed: B.v, wet: 0.6, exposure: 0, airborne: false, boost: 0.7 * B.thr, als: false, lcArmed: false, boosting: false, reverse: 0 });
    return E;
  }

  // the tow buddy within d metres of you
  buddyNear(r, d) {
    const B = this.bot;
    return !!B && Math.hypot(B.x - r.x, B.z - r.z) < d;
  }

  // the tow buddy's ski, and the rope you're holding
  drawTow(dt, r, t) {
    const g = this.g;
    const B = this.bot, R = this.botFx;
    if (B && R) {
      // (the ski's origin rides a little above the water)
      R.pos.set(B.x, B.y + 0.25, B.z);
      this._eu.set(B.roll, B.yaw, B.pitch, 'YZX');
      R.quat.setFromEuler(this._eu);
      R.vel.set(B.vx, 0, B.vz);
      const s = R.state;
      s.m = g.mapId;
      s.st = B.steer;
      s.pw = B.thr;
      // (he trims right down as he pulls up to you and leaves it there, so his
      // rooster tail isn't in your face on the rope)
      if (r.mode === 'tow' || Math.hypot(B.x - r.x, B.z - r.z) < 35) this.botDown = true;
      R.trimIn = clamp(R.trimIn + (this.botDown ? dt / 0.8 : 0), 0, 1);
      s.tr = -R.spec.trimDown * R.trimIn;
      R.update(dt, performance.now() / 1000, g.camera.position, 0.3);
      R.tag.hidden = true;
    }
    const src = this.towSrc;
    if (r.mode === 'tow' && src) {
      if (!this.rope) this.rope = new Rope(g.scene);
      const a = this._ra.set(src.x, src.y, src.z);
      const b = this.model.handle(this._rb);
      this.rope.set(a, b, ROPE_LEN, (x, z) => g.waves.sample(x, z, t, this._ws).h);
    } else if (this.rope) this.rope.hide();
  }

  // for everyone else's game: where you are on the board and what you're doing
  pack() {
    const r = this.rider;
    if (!r) return null;
    const m = r.mode;
    const k = m === 'pop' ? r.modeT / r.popT : m === 'tow' ? r.towUp : m === 'wipe' ? Math.min(1, r.wipe.t / Math.max(0.5, r.wipe.hold)) : m === 'duck' ? r.modeT : r.stroking;
    const f2 = (v) => Math.round(v * 100) / 100;
    const f3 = (v) => Math.round(v * 1000) / 1000;
    // (a flip goes out as part of the pitch: everyone's game turns it the short way round)
    const pitch = m === 'air' && r.air.flip ? wrap(r.pitch + r.air.flip) : r.pitch;
    return [f2(r.x), f2(r.yD), f2(r.z), f3(wrap(r.drawYaw)), f3(pitch), f3(r.roll), MODES.indexOf(m), boardCode(r.board), f2(r.leanD), f2(r.crouch), f2(k), f2(r.nose), m === 'air' ? (Math.round(r.air.grab * 100) * 10 + (r.air.gk || 0)) / 1000 : 0];
  }

  // whose rope you're on (a mate's peer id, or 'bot' for your tow buddy's), for
  // their game to draw it
  towPeer() {
    const r = this.rider;
    return r && r.mode === 'tow' && this.towId ? this.towId : null;
  }

  // and your tow buddy's ski, as it's drawn here
  packBuddy() {
    const B = this.bot, R = this.botFx;
    if (!B || !R) return null;
    const f1 = (v) => Math.round(v * 10) / 10, f2 = (v) => Math.round(v * 100) / 100;
    return [f2(B.x), f2(B.y + 0.25), f2(B.z), f2(Math.atan2(Math.sin(B.yaw), Math.cos(B.yaw))), f2(B.pitch), f2(B.roll), f1(B.vx), f1(B.vz), f1(B.steer), f1(B.thr), f1(R.trimIn)];
  }

  // the lip from the surf mesh (after the breakers have looked at you)
  lip(b) {
    const r = this.rider;
    if (!r) return;
    r.lipK = b.lipHit;
    r.lipLand = b.lipLand;
    r.headroom = Math.min(99, b.roof - r.y);
  }

  event(e) {
    const g = this.g, r = this.rider;
    const keys = !g.mobile && !g.input.usingGamepad;
    if (g.surfSchool) g.surfSchool.event(e);
    switch (e.type) {
      case 'catch':
        if (r.mode === 'paddle' || r.mode === 'lie') this.tip(keys ? 'It\'s got you: <kbd>Space</kbd> to pop up!' : 'It\'s got you: POP UP!', 1.4);
        break;
      case 'missed':
        this.fails = (this.fails || 0) + 1;
        if (!this.towTip() && r.mode === 'paddle') this.tip('Missed it. Paddle earlier, and sit a little deeper.', 2);
        break;
      case 'stand':
        this.judge.start(r, e.late);
        g.audio.slap(0.25);
        break;
      case 'duck':
        this.splash(r.x, r.y, r.z, 0.35, 18);
        g.audio.slap(0.35);
        break;
      case 'hint':
        if (e.k === 'duck') this.tip(g.mobile ? 'Paddle (GAS) to get some speed up, then duck dive.' : 'Paddle (<kbd>W</kbd>) to get some speed up, then duck dive.', 1.8);
        break;
      case 'launch':
        // (the harder the pop, the louder the board leaves the lip)
        g.audio.slap(0.15 + 0.3 * (e.pop || 0));
        if (e.lip) {
          this.splash(r.x, r.y + 0.1, r.z, 0.2 + 0.25 * (e.pop || 0), 10 + 14 * (e.pop || 0));
          g.cam.shake = Math.max(g.cam.shake || 0, 0.06 + 0.1 * (e.pop || 0));
        }
        this.airs = (this.airs || 0) + 1;
        this.landT = 0;
        break;
      case 'crash':
        this.landT = 0;
        break;
      case 'top':
        // (off the top: a hit of spray off the lip)
        g.audio.slap(0.3);
        this.splash(r.x, r.y + 0.2, r.z, 0.3, 14);
        break;
      case 'land': {
        this.judge.landed(r, e);
        // (how it was landed, said where you're looking)
        if (e.h > 0.3) {
          this.landT = 1.1;
          this.landH = e.h;
          this.landS = e.sketchy ? 'SKETCHY' : e.clean && e.h > 0.6 ? 'STOMPED' : 'LANDED';
          this.landC = e.sketchy ? 'bad' : e.clean && e.h > 0.6 ? 'hot' : '';
        }
        if (e.thump > 3) g.cam.shake = Math.max(g.cam.shake || 0, clamp(0.04 * (e.thump - 2), 0.05, 0.3) * (e.sketchy ? 1.5 : 1));
        const s = clamp(e.hit / 7, 0.2, 1);
        g.audio.slap(s);
        this.splash(r.x, r.y, r.z, 0.5 * s, 30 * s);
        g.input.rumble(0.2 + 0.4 * s, 0.4, 120);
        break;
      }
      case 'wipe': {
        // a ride ending in a fall still gets its score (shown after why you
        // fell, not under it)
        const res = e.from === 'ride' || e.from === 'air' || e.from === 'pop' ? this.finish(true) : null;
        // (never got to your feet: one more wave that got away)
        if (e.from !== 'ride' && e.from !== 'air' && e.from !== 'tow') this.fails = (this.fails || 0) + 1;
        const s = clamp(0.25 + e.amp / 3.5, 0.2, 1);
        g.audio.splash(s);
        this.splash(r.x, r.y, r.z, s, 50 * s + 10);
        g.foam.stamp(r.x, r.z, 2 + e.amp * 0.6, 0.8, 1.1);
        this.lastWhy = e.why;
        g.cam.shake = Math.max(g.cam.shake || 0, 0.25 + 0.6 * e.big);
        g.input.rumble(0.4 + 0.5 * s, 0.6, 200 + 300 * e.big);
        g.banner(e.why, res ? 1.4 : 1.8);
        if (res) {
          this.scoreText = `WAVE ${res.score.toFixed(2)} · ${res.band}`;
          this.scoreAt = 1.3;
        }
        break;
      }
      case 'twoWave':
        this.tip('Another one on the head!', 1.4);
        g.audio.splash(0.6);
        break;
      case 'surface':
        if (this.towTip()) break;
        // (shut in the barrel: how to come out of the next one, a few times)
        if (this.lastWhy === 'THE BARREL CLOSED' && (this.shutTips || 0) < 3) {
          this.shutTips = (this.shutTips || 0) + 1;
          this.tip('<b>The barrel shut on you.</b> ' + (keys ? 'Lean forward (<kbd>W</kbd>) to race out before the foam ball has you, and pump (<kbd>Space</kbd>) if it does.' : 'Hold GAS to race out before the foam ball has you, and PUMP if it does.'), 4.5);
          break;
        }
        if (this.buddyNear(r, 16)) this.tip(this.inSchool() ? (keys ? 'Up for air, and your tow buddy\'s right there: <kbd>Space</kbd> to grab the rope!' : 'Up for air, and your tow buddy\'s right there: GRAB ROPE!') : 'Up for air, and your tow buddy\'s right there with the rope. Hang on!', 2.4);
        else if (this.bot) this.tip('Up for air. Hang tight, your tow buddy\'s on the way.', 2.4);
        else this.tip(g.mobile ? 'Up for air. Paddle back out, or LINE-UP.' : 'Up for air. Paddle back out (<kbd>W</kbd>), or <kbd>G</kbd> for the line-up.', 2.4);
        break;
      case 'kick':
      case 'end':
        this.finish(false, e.why);
        break;
      case 'grab': {
        g.audio.slap(0.15);
        const who = this.towId === 'bot' ? 'the tow buddy' : this.towSrc ? this.towSrc.name : (this.sources().find((x) => x.id === this.towId) || {}).name || 'your mate';
        if (this.towId === 'bot') this.towDone();
        if (this.towId === 'bot' && !this.inSchool()) this.tip('<b>You\'ve got the rope.</b> Hang on: it pulls you up, tows you out the back and runs you onto a wave. ' + (keys ? 'Let go (<kbd>Space</kbd>) when it says <b>LET GO</b>.' : g.mobile ? 'Hit LET GO when it says <b>LET GO</b>.' : 'Press <b>A</b> when it says <b>LET GO</b>.'), 5);
        else this.tip(`Got hold of ${who}'s rope. Hang on: it'll pull you up. ` + (keys ? '<kbd>A</kbd><kbd>D</kbd> carve out wide, <kbd>Space</kbd> lets go.' : "Steer to carve out wide, LET GO when you're on a wave."), 3.5);
        break;
      }
      case 'release':
        if (e.wave) {
          this.judge.start(r, false);
          g.audio.slap(0.25);
          g.banner('TOWED IN', 1.2);
          if (this.letOff) this.tip('Your tow buddy let you off on the wave. You\'re surfing: ' + (keys ? '<kbd>A</kbd><kbd>D</kbd> to carve.' : 'steer to carve.'), 3);
        } else if (e.why === 'gone') this.tip('Lost the rope.', 1.6);
        else if (e.why === 'snap') this.tip('The rope got ripped out of your hands.', 1.8);
        else {
          // (let go out the back: it comes round for you again, in a while)
          this.handOff = 8;
          this.tip(this.bot && !this.letOff ? 'Let go of the rope. Your tow buddy comes back round for you' + (keys ? ' (<kbd>T</kbd> sends it home).' : g.mobile ? ' (TOW-IN sends it home).' : ' (D-pad right sends it home).') : 'Let go of the rope.', this.bot ? 3 : 1.2);
        }
        this.letOff = false;
        if (e.why !== 'go' || !e.wave) this.towId = null;
        break;
    }
  }

  onMove(name, q) {
    // (each move pops up and counts toward your score like a trick)
    this.g.tricks.award(name, Math.round(q * 120), 'trick', { wave: true, water: true });
  }

  finish(wiped, why) {
    const g = this.g;
    const res = this.judge.finish(this.rider, wiped);
    this.scoreAt = 0;
    this.scoreText = null;
    if (!res) {
      if (why === 'beach') g.showHint('Ran out of water.', 1.6);
      return null;
    }
    this.last = res;
    const heat = this.judge.heat();
    if (why === 'soup') this.tip('The white water caught you up. Keep ahead of it: ride along the wave, away from where it is breaking.', 3);
    // the wave pays by its score, on top of what its moves paid (not in Surf
    // School: the lessons pay when you finish them)
    const school = g.surfSchool && g.surfSchool.on;
    const cash = school ? 0 : g.career.earn(wavePay(res.score) * g.mapMult(), 't');
    res.cash = cash;
    if (cash) {
      g.gainXp(Math.round(cash / 8));
      g.audio.cash?.();
      g.refreshCareerUi();
    }
    g.banner(`WAVE ${res.score.toFixed(2)} · ${res.band}`, 2.6);
    if (cash) this.payPop('WAVE PAY +' + money(cash));
    else g.popTrick(`${res.score.toFixed(2)} ${res.band}`, 0, 'note');
    this.showScore = 4;
    // this week's leaderboards: the best wave and the longest barrel (not in
    // Surf School, where the waves are made easy)
    const wk = school || this.rider.easy ? null : g.weekSurf(res.score, res.barrel || 0, this.rider.board.id);
    if (wk && wk.barrel) g.toast('LONGEST BARREL THIS WEEK', res.barrel.toFixed(1) + ' s in the tube' + (g.boards.ok() ? ': it is on the leaderboard' : ''), 0);
    else if (wk && wk.wave && res.score >= 4) g.toast('BEST WAVE THIS WEEK', res.score.toFixed(2) + ' out of 10' + (g.boards.ok() ? ': it is on the leaderboard' : ''), 0);
    else if (res.score > 0 && heat.n > 1 && res.score >= heat.a) this.tip('Your best wave yet.', 2);
    return res;
  }

  // what the wave paid, popping up where the moves do (in the cash colour)
  payPop(text) {
    const pops = this.g.ui.pops;
    const el = document.createElement('div');
    el.className = 'pop pay';
    el.textContent = text;
    while (pops.children.length > 2) pops.firstChild.remove();
    pops.appendChild(el);
    const step = Math.max(44, el.offsetHeight + 2);
    for (const c of pops.children) if (c !== el) c.style.marginTop = parseFloat(c.style.marginTop || '0') + step + 'px';
    setTimeout(() => el.remove(), 2600);
  }

  // whitewater thrown up round a point
  splash(x, y, z, s, n) {
    const sp = this.g.spray;
    const k = Math.round(n * (this.g.surfSpray || 1));
    for (let i = 0; i < k; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.random() * 0.8;
      const v = (1 + Math.random() * 3) * s;
      sp.emit(x + Math.cos(a) * rr, y + 0.1, z + Math.sin(a) * rr, Math.cos(a) * v, 1.5 + Math.random() * 4 * s, Math.sin(a) * v,
        0.6 + Math.random() * 0.7, 0.06 + Math.random() * 0.08, 0.4 + Math.random() * 0.8 * s, 1, 0.6, 0.85, 0.3);
    }
  }

  effects(dt, r) {
    const g = this.g;
    const m = r.mode;
    const sp = r.speed;
    const fx = Math.cos(r.drawYaw), fz = -Math.sin(r.drawYaw);
    const rx = Math.sin(r.drawYaw), rz = Math.cos(r.drawYaw);
    const L = r.board.L;
    const dens = g.surfSpray || 1;
    const rnd = Math.random;
    const up = m === 'ride' || (m === 'tow' && r.towUp >= 1);
    // A carve throws a fan of water off the tail to the outside of the turn,
    // up and out, a sheet at the core and mist round it: the harder the
    // turn (and the more the tail slides), the bigger it is
    if (up && r.spray > 0.1) {
      const k = Math.min(1.5, r.spray);
      // (lots of small drops, not a few big blobs)
      this.sprayAcc += (140 * k + 800 * k * k) * dt * dens;
      if (this.sprayAcc > 90) this.sprayAcc = 90;
      const out = Math.sign(r.turnRate) || 1;
      const ox = rx * out, oz = rz * out;
      while (this.sprayAcc >= 1) {
        this.sprayAcc -= 1;
        const u = rnd();
        // (off the back half of the outside rail, most of it at the tail)
        const along = -L * (0.5 - 0.42 * u * u);
        const px = r.x + fx * along + ox * 0.2, pz = r.z + fz * along + oz * 0.2;
        const core = rnd() < 0.62;
        const thr = (2.2 + 6 * rnd()) * (0.55 + 0.45 * k);
        const lift = (1.6 + 4.6 * rnd()) * (0.5 + 0.5 * k) * (core ? 1 : 0.75);
        // (it leaves the rail with some of the board's speed, flung outward
        // and back off the tail)
        const back = 0.5 + 1.8 * rnd();
        const vx = r.vx * 0.5 + ox * thr - fx * back, vz = r.vz * 0.5 + oz * thr - fz * back;
        if (core) g.spray.emit(px, r.y + 0.05, pz, vx, lift, vz, 0.8 + rnd() * 0.7, 0.05 + rnd() * 0.05, 0.2 + rnd() * 0.3, 1, 0.3, 0.95, 0.35);
        else g.spray.emit(px, r.y + 0.08, pz, vx * 0.85, lift, vz * 0.85, 0.7 + rnd() * 0.5, 0.06 + rnd() * 0.04, 0.2 + rnd() * 0.22, 0.85, 0.5, 0.34, 0.3);
      }
    } else this.sprayAcc = 0;
    // planing fast in a straight line: a thin line of spray off the rails
    if (up && sp > 6 && r.spray <= 0.1) {
      this.lineAcc = (this.lineAcc || 0) + (sp - 6) * 7 * dt * dens;
      while (this.lineAcc >= 1) {
        this.lineAcc -= 1;
        const sd = rnd() < 0.5 ? -1 : 1;
        const along = L * (0.05 - 0.3 * rnd());
        g.spray.emit(r.x + fx * along + rx * sd * 0.25, r.y + 0.03, r.z + fz * along + rz * sd * 0.25,
          r.vx * 0.4 + rx * sd * (1 + rnd() * 1.5), 0.6 + rnd() * 1.1, r.vz * 0.4 + rz * sd * (1 + rnd() * 1.5),
          0.4 + rnd() * 0.3, 0.04 + rnd() * 0.03, 0.15 + rnd() * 0.2, 1, 0.4, 0.8, 0.25);
      }
    }
    // the spit: out of a barrel, the air and spray it squeezed out blow out
    // after you (and a little all the way through a deep one)
    const inB = r.barrel > 0.2;
    if (inB) {
      if (!(this.barrelT > 0)) g.audio.tubeIn(clamp(r.wi.amp / 6, 0.25, 1));
      this.barrelT = (this.barrelT || 0) + dt;
      this.tubeAmp = r.wi.amp;
    }
    if (!inB && r.barrel <= 0.05) {
      // made it out of a proper one: the tube spits after you (the wave's own
      // spit, breakers.js, asked for now)
      if ((this.barrelT || 0) > 1.5 && m === 'ride' && r.wi.w && g.breakers) g.breakers.spitNow = g.breakers.spitKey(r.wi.w, r.wi.side);
      this.barrelT = 0;
    }
    // what your board sounds like
    const au = this._au || (this._au = { v: 0, on: 0, carve: 0, tube: 0, h: 2, q: 0 });
    au.v = m === 'wipe' || m === 'air' ? 0 : sp;
    au.on = up || m === 'pop' ? 1 : m === 'wipe' || m === 'air' ? 0 : 0.35;
    au.carve = up ? Math.min(1.2, r.spray) : 0;
    au.tube = m === 'ride' || m === 'tow' ? clamp(r.barrel * 1.15, 0, 1) : 0;
    au.h = 0.62 * (inB ? r.wi.amp : this.tubeAmp || 2);
    au.q = clamp(r.wi.q, 0, 1.4);
    g.audio.board = au;
    // paddling: a little water off the hands
    if ((m === 'paddle' || m === 'lie') && r.stroking > 0.5) {
      this.dripAcc += 14 * dt * dens;
      while (this.dripAcc >= 1) {
        this.dripAcc -= 1;
        const sd = rnd() < 0.5 ? -1 : 1;
        g.spray.emit(r.x + fx * 0.15 + rx * sd * 0.4, r.y + 0.05, r.z + fz * 0.15 + rz * sd * 0.4,
          rx * sd * 0.6 - fx * 0.8, 0.8 + rnd() * 1.2, rz * sd * 0.6 - fz * 0.8,
          0.4 + rnd() * 0.3, 0.03 + rnd() * 0.03, 0.12 + rnd() * 0.15, 1, 0.5, 0.7, 0.2);
      }
    }
    // on the rope, lying on the board: it ploughs, throwing water off the nose
    if (m === 'tow' && r.towUp < 1 && sp > 1.5) {
      this.dripAcc += sp * 10 * dt * dens;
      while (this.dripAcc >= 1) {
        this.dripAcc -= 1;
        const sd = rnd() < 0.5 ? -1 : 1;
        g.spray.emit(r.x + fx * L * 0.35 + rx * sd * 0.3, r.y + 0.04, r.z + fz * L * 0.35 + rz * sd * 0.3,
          r.vx * 0.5 + rx * sd * 1.5, 0.8 + rnd() * 1.4, r.vz * 0.5 + rz * sd * 1.5,
          0.5 + rnd() * 0.3, 0.05, 0.25 + rnd() * 0.3, 1, 0.4, 0.8, 0.3);
      }
    }
    // a wake of foam behind the board
    if ((m === 'ride' || m === 'paddle' || m === 'pop' || m === 'tow') && sp > 1.2) {
      const k = smooth(1.2, 10, sp);
      g.foam.stamp(r.x - fx * L * 0.45, r.z - fz * L * 0.45, 0.35 + 0.05 * sp, k * dt * 5, k * dt * 4);
    }
    // held under: the bubbles where you went down
    if (m === 'wipe' && r.wipe.t < r.wipe.hold) g.foam.stamp(r.x, r.z, 1.5, dt * 2, dt * 3);
  }

  // --- the cameras ------------------------------------------------------------
  // C cycles: the follow cam (on a wave, behind you along the wave looking
  // down the line, so the face stands up beside you and in the barrel you look
  // out of it past yourself; behind you the rest of the time), the shore view
  // (on a wave, out in front of it looking back at the face, as if a mate were
  // filming from the beach, just closer), first person
  nextCam() {
    this.setCam((this.camMode + 1) % 3);
  }

  setCam(m) {
    this.camMode = m;
    try {
      kv.setItem('surf-cam2', String(m));
    } catch {
      /* ignore */
    }
    this.g.showHint(['Camera: <b>FOLLOW</b>. Behind you, looking down the line.', 'Camera: <b>SHORE VIEW</b>. Up on a wave, you\'re filmed from in front of it.', 'Camera: <b>FIRST PERSON</b>.'][m], 1.8);
  }

  camera(dt, snap, look) {
    const g = this.g, r = this.rider, c = g.cam, cam = g.camera;
    const cs = g.input.camStick;
    if (cs.x || cs.y) {
      c.userYaw -= cs.x * dt * 2.8;
      c.userPitch = clamp(c.userPitch + cs.y * dt * 1.4, -0.25, 0.7);
      c.userT = 0.9;
    }
    if (c.userT > 0 && !(g._orbiting && g._orbiting()) && !(cs.x || cs.y)) c.userT -= dt;
    if (c.userT <= 0) {
      c.userYaw *= Math.exp(-dt * 1.5);
      c.userPitch = damp(c.userPitch, 0, 0.6, dt);
    }
    const sp = r.speed;
    const m = r.mode;
    const fp = this.camMode === 2 && m !== 'wipe';
    if (this._fp !== fp) {
      this._fp = fp;
      this.model.rider.setFirstPerson(fp);
      if (!fp) this.model.fpCut(null);
      this.fpNew = true;
    }
    if (fp) return this.headCam(dt, snap, look);
    // (follow the way you're going once you're moving; the board if not)
    const hv = sp > 1.5 && m !== 'wipe' ? Math.atan2(-r.vz, r.vx) : r.yaw;
    const kk0 = m === 'wipe' ? 0.3 : m === 'air' ? 0.8 : sp > 4 ? 2.4 : 1.4;
    c.yaw = snap ? hv : c.yaw + wrap(hv - c.yaw) * (1 - Math.exp(-dt * kk0));
    const standing = r.standing;
    this.stK = snap ? (standing ? 1 : 0) : damp(this.stK || 0, standing ? 1 : 0, 0.35, dt);
    this.bK = snap ? r.barrel : damp(this.bK || 0, r.barrel, 0.3, dt);
    this.aK = snap ? r.wi.amp : damp(this.aK || 0, standing ? r.wi.amp : 0, 0.8, dt);
    const st = this.stK;
    // the chase cam: behind you, up a little on a bigger face (so the lip
    // doesn't hide you), low in the tube
    const distC = (4.3 + 1.5 * st) * (1 - 0.3 * this.bK) + c.userPitch * 2.2;
    const hC = (1.25 + 0.75 * st) * (1 - 0.35 * this.bK) + 0.45 * this.aK * (1 - this.bK) + c.userPitch * 3.2;
    let ty = m === 'wipe' ? Math.max(r.y, (r.surfY || r.y) - 0.3) : r.yD;
    ty += 0.4 + 0.6 * st;
    c.sty = snap || c.sty == null ? ty : damp(c.sty, ty, 0.08, dt);
    const S = this.env.surf;
    const fk = standing && r.wi.w ? smooth(0.5, 1.6, r.wi.amp) * (1 - this.bK) : 0;
    this.fK = snap ? fk : damp(this.fK || 0, fk, 0.6, dt);
    const azC = c.yaw + c.userYaw + (look ? Math.PI : 0) + Math.PI;
    // the shore view: up and riding a wave (or towed onto one)
    const wi = r.wi;
    const upOn = standing || m === 'pop';
    const onWave = !!wi.w && wi.amp > 0.6 && wi.sl > -3 && wi.sl < wi.w.faceW * 2.5;
    // (and lying on a wave that is picking you up: you see it come)
    const prone = m === 'lie' || m === 'paddle';
    const fwdS = Math.cos(r.yaw) * S.dx - Math.sin(r.yaw) * S.dz;
    const picked = prone && !!wi.w && wi.amp > 0.6 && (r.caught || (fwdS > 0.3 && wi.sl > -1 && wi.sl < wi.w.faceW * 1.4));
    let want = this.camMode === 1 && !look && ((upOn && onWave) || picked) ? 1 : 0;
    // (and through the start of a wipeout, or a kick-out over the top)
    if (this.camMode === 1 && !look && this.shoreK > 0.5 && ((m === 'wipe' && r.wipe.t < 1.3) || (m === 'air'))) want = 1;
    this.shoreK = snap ? want : damp(this.shoreK || 0, want, want ? 0.4 : 0.65, dt);
    const k = smooth(0, 1, this.shoreK);
    // (which way you're going along the wave; heading straight up or down
    // it, the open face's way; in a barrel, always down the line)
    const vl = r.vx * S.nx + r.vz * S.nz;
    const sd = wi.w ? wi.side : 0;
    const vlT = this.bK > 0.3 ? sd : clamp(vl / 5 + 0.45 * sd, -1, 1);
    this.vlK = snap || this.vlK == null ? vlT : damp(this.vlK, vlT, 0.9, dt);
    const amp = Math.max(this.aK, 0.8);
    // (closer than the beach: a dozen metres off a head-high wave; not
    // so far back off a giant that you're a speck on it)
    // (a little down the line, the way you're going; in a barrel, right
    // round on the shoulder looking back up the tube, under the lip)
    const bb = smooth(0.12, 0.6, this.bK);
    // (right in close for the barrel, however big it is)
    const D0 = (7 + 2.6 * Math.min(amp, 4) + 1.1 * Math.max(0, amp - 4)) * (1 - 0.15 * this.bK);
    const D = D0 + (Math.min(D0, 10 + 0.35 * amp) - D0) * bb + c.userPitch * 3;
    const lead = this.vlK * (0.35 + 2 * bb), toS = 1 - 0.85 * bb;
    const azS = Math.atan2(-(S.dz * toS + S.nz * lead), S.dx * toS + S.nx * lead) + c.userYaw;
    const az = azC + wrap(azS - azC) * k;
    const dist = distC + (D - distC) * k;
    const tx = r.x + (S.nx * this.vlK * 1.6) * k, tz = r.z + (S.nz * this.vlK * 1.6) * k;
    let dx = tx + Math.cos(az) * dist + S.dx * 2.4 * this.fK * (1 - k);
    let dz = tz - Math.sin(az) * dist + S.dz * 2.4 * this.fK * (1 - k);
    // (the shore view's height: off the water in front of the wave, about
    // level with the middle of the face; lower in a barrel)
    const wc = g.waves.sample(dx, dz, g.phys.time, this._ws).h;
    this.wcY = snap || this.wcY == null ? wc : damp(this.wcY, wc, 0.35, dt);
    // (in a barrel: up on the shoulder level with you, looking along the
    // face into the tube, so the shoulder and the lip don't hide you)
    const yS = this.wcY + (1.0 + 0.32 * amp) * (1 - 0.35 * this.bK) + (r.y + 0.85 - this.wcY - (1.0 + 0.32 * amp) * (1 - 0.35 * this.bK)) * bb + c.userPitch * 3;
    const yC = c.sty + hC;
    let dy = yC + (yS - yC) * k + Math.sin(Math.PI * k) * 1.6;
    // the follow cam: on a wave (riding it, or on your belly as it picks you
    // up), the camera rides the wave with you. It sits out in front of the
    // face, on the curl's side of you, and looks past you down the line and
    // into the wave: the face beside you, the lip over it, the section ahead.
    // It stays out there however high you climb, so going up the face and
    // flying off the top show as that. In the barrel it comes in behind you,
    // inside the tube, looking out
    let wantL = this.camMode === 0 && !look && ((upOn && onWave) || picked) ? 1 : 0;
    if (this.camMode === 0 && !look && this.lineK > 0.5 && ((m === 'wipe' && r.wipe.t < 1) || m === 'air')) wantL = 1;
    // (off the wave it goes back behind you slowly: you are still turning)
    this.lineK = snap ? wantL : damp(this.lineK || 0, wantL, wantL ? 0.45 : 1.0, dt);
    const lk = smooth(0, 1, this.lineK);
    const air = m === 'air' ? clamp(0.35 + (r.y - r.surfY) / 2.4, 0.35, 1.5) : 0;
    this.airK = snap ? air : damp(this.airK || 0, air, air ? 0.22 : 0.4, dt);
    let lookX = 0, lookZ = 0, lookY = 0;
    if (lk > 0.001) {
      const t = g.phys.time;
      const W = wi.w && m !== 'wipe' ? (this.lineW = wi.w) : this.lineW || wi.w;
      // (which way is down the line: the open face's way. Near the peak it
      // only changes once you are well onto the other side, and the camera
      // swings round in front of you)
      if (wi.w && m !== 'wipe' && (this.lineSd == null || lk < 0.05 || (wi.side !== this.lineSd && Math.abs(wi.l - wi.w.lp) > 3))) this.lineSd = wi.side || 1;
      const sdT = this.lineSd || 1;
      this.sdK = snap || this.sdK == null || lk < 0.05 ? sdT : damp(this.sdK, sdT, 0.3, dt);
      const lx = S.nx * this.sdK, lz = S.nz * this.sdK;
      const tb = this.bK, ak = this.airK;
      const mix = (a, b, u) => a + (b - a) * u;
      // (in behind you, under the lip: from when the curl is just behind you
      // and you are low enough for it to cover you, so the camera is inside
      // before the lip comes down, not under it as it lands)
      const dR = -wi.dc;
      const inT = m === 'ride' && wi.w ? Math.max(smooth(-4, 1, dR) * (1 - smooth(0.45, 0.7, wi.frac) * (1 - smooth(2, 5, dR))), tb) : m === 'air' || prone ? 0 : this.inK || 0;
      this.inK = snap || lk < 0.05 ? inT : damp(this.inK || 0, inT, 0.22, dt);
      const ik = this.inK;
      // (closer in the tube, and closer still right at the back of it, where
      // the white water is; further back for an air)
      const B = mix(5.4 - 0.5 * Math.min(ak, 1), (4.4 - 0.8 * tb) * (1 - 0.35 * smooth(0.75, 1, r.tube || 0)), ik) + c.userPitch * 2;
      // (how far in front of you: never further up the face than half way)
      const fw = W ? W.faceW : 9;
      const slR = W ? (r.x - S.cx) * S.dx + (r.z - S.cz) * S.dz - W.sc : 0;
      const offS = mix(Math.max(slR + 3.4 + 0.25 * amp, 0.5 * fw + 1) - slR, 0.9 - 0.5 * tb, ik);
      const cc = this._cc || (this._cc = {});
      let px = 0, pz = 0, py = 0;
      // (where the lip has already come down on that spot, closer to you: it
      // closes up on you, and drops back again, a little at a time)
      let fit = 1;
      for (let i = 0; i < 6; i++) {
        fit = 1 - 0.11 * i;
        const Bi = B * fit;
        px = r.x - lx * Bi + S.dx * offS;
        pz = r.z - lz * Bi + S.dz * offS;
        const cn = S.canopy(px, pz, t, cc);
        if (cn.roof === Infinity || cn.roof - cn.e.h - 0.3 >= 0.7) break;
      }
      this.fitK = snap || this.fitK == null || lk < 0.05 ? fit : damp(this.fitK, fit, fit < this.fitK ? 0.14 : 0.5, dt);
      {
        const Bi = B * this.fitK;
        px = r.x - lx * Bi + S.dx * offS;
        pz = r.z - lz * Bi + S.dz * offS;
        const wl = g.waves.sample(px, pz, t, this._ws).h;
        const cn = S.canopy(px, pz, t, cc);
        const top = cn.roof !== Infinity ? wl - cn.e.h + cn.roof - 0.3 : Infinity;
        // (out on the face: a bit over the water there, and part of the way
        // up with you. In the tube: at your shoulder)
        // (in the air it stays low and close: you against the sky, the lip under you)
        const yOpen = mix(wl + 1.15 + 0.22 * amp, r.y + 1.1, 0.42 - 0.08 * Math.min(ak, 1));
        py = mix(yOpen, c.sty + 0.35 * (1 - tb), ik) + c.userPitch * 3;
        py = Math.max(Math.min(py, top), wl + 0.45);
      }
      dx += (px - dx) * lk;
      dy += (py - dy) * lk;
      dz += (pz - dz) * lk;
      const lead = mix(2.4 - 1.4 * Math.min(ak, 1), 4.5, ik);
      lookX = S.nx * this.sdK * lead * lk;
      lookZ = S.nz * this.sdK * lead * lk;
      lookY = (0.1 - 0.2 * ik) * lk;
    }
    // The camera gets to where it should be the way a weight on a spring
    // does: it starts moving gently and stops gently, wherever that place
    // jumps to. It is never moved there in one step.
    const pv = this.camV || (this.camV = new THREE.Vector3());
    const fresh = snap || !Number.isFinite(c.pos.x + c.pos.y + c.pos.z);
    // (it goes under the lip, where there is one overhead: where the camera
    // is now, and where the lip will be over it in a third of a second, so it
    // is down there before the lip is)
    if (lk > 0.5 && !fresh) {
      const cc = this._cc || (this._cc = {});
      const w0 = g.waves.sample(c.pos.x, c.pos.z, g.phys.time, this._ws).h;
      for (let i = 0; i < 2; i++) {
        const ta = 0.35 * i, da = SURF.c * ta;
        const cn = S.canopy(c.pos.x + S.dx * da, c.pos.z + S.dz * da, g.phys.time + ta, cc);
        if (cn.roof !== Infinity) dy = Math.min(dy, Math.max(w0 + 0.35, w0 - cn.e.h + cn.roof - 0.25));
      }
    }
    if (fresh) {
      c.pos.set(dx, dy, dz);
      pv.set(0, 0, 0);
    } else {
      // (the follow cam rides the wave with you: it moves as far as you
      // moved, and only its place beside you is eased)
      let mx = r.x - this.camRX, mz = r.z - this.camRZ;
      if (!(Math.hypot(mx, mz) < 3)) mx = mz = 0;
      c.pos.x += mx * lk;
      c.pos.z += mz * lk;
      c.look.x += mx * lk;
      c.look.z += mz * lk;
      spring3(c.pos, pv, dx, dy, dz, 16 + 8 * k, dt);
    }
    this.camRX = r.x;
    this.camRZ = r.z;
    // (always above the water)
    const wy = g.waves.sample(c.pos.x, c.pos.z, g.phys.time, this._ws).h + 0.35;
    if (c.pos.y < wy) {
      c.pos.y = wy;
      if (pv.y < 0) pv.y = 0;
    }
    // (and never up through a lip that is over it now)
    if (lk > 0.5) {
      const cn = S.canopy(c.pos.x, c.pos.z, g.phys.time, this._cc || (this._cc = {}));
      if (cn.roof !== Infinity) {
        const top = Math.max(wy, wy - 0.35 - cn.e.h + cn.roof - 0.1);
        if (c.pos.y > top) {
          c.pos.y = top;
          if (pv.y > 0) pv.y = 0;
        }
      }
    }
    cam.position.copy(c.pos);
    c.shake = (c.shake || 0) * Math.exp(-dt * 4);
    if (c.shake > 0.01) {
      const s = c.shake * 0.12;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
    }
    // looking at you (in the shore view, a bit above you: the face and the lip)
    const tgt = this._cv.set(tx + lookX, c.sty + (r.y + 0.75 + 0.22 * amp * (1 - this.bK) - c.sty) * k + lookY, tz + lookZ);
    const lv = this.lookV || (this.lookV = new THREE.Vector3());
    if (snap) {
      c.look.copy(tgt);
      lv.set(0, 0, 0);
    } else spring3(c.look, lv, tgt.x, tgt.y, tgt.z, 22, dt);
    cam.up.set(0, 1, 0);
    cam.lookAt(c.look);
    if (cam.near !== 0.12) {
      cam.near = 0.12;
      cam.updateProjectionMatrix();
    }
    const fov = ((60 + 8 * smooth(5, 12, sp) * st) * (1 - k) + 56 * k) * (1 - lk) + (64 + 5 * smooth(6, 13, sp) + 9 * this.bK - 4 * Math.min(this.airK, 1)) * lk;
    c.fov = damp(c.fov || 60, fov, 0.4, dt);
    if (Math.abs(cam.fov - c.fov) > 0.02) {
      cam.fov = c.fov;
      cam.updateProjectionMatrix();
    }
  }

  // First person: your own eyes. You look where the board is pointing (a
  // little into the turn), at the water you are about to ride over: down the
  // line you see the face beside you and the lip over it, going up it the lip
  // you are about to hit, coming down the drop under you. In the air you
  // look at where you are coming down; in the tube, out of its mouth. The
  // eyes are steady over the board (they do not bob with every pump), the
  // horizon stays nearly level, and nothing of your own is in the way but
  // your legs and the board under you.
  headCam(dt, snap, look) {
    const g = this.g, r = this.rider, c = g.cam, cam = g.camera, S = this.env.surf;
    const m = r.mode;
    snap = snap || this.fpNew;
    this.fpNew = false;
    const h = this.model.head(this._hv);
    const prone = m === 'sit' || m === 'lie' || m === 'paddle' || m === 'duck' || (m === 'tow' && r.towUp < 0.6);
    const flying = m === 'air';
    // (where the eyes are over the board: the head's place, eased)
    const eo = this.fpEye || (this.fpEye = new THREE.Vector3()), ev = this.fpEyeV || (this.fpEyeV = new THREE.Vector3());
    if (snap) {
      eo.set(h.x - r.x, h.y - r.yD, h.z - r.z);
      ev.set(0, 0, 0);
    } else spring3(eo, ev, h.x - r.x, h.y - r.yD, h.z - r.z, m === 'pop' ? 9 : 13, dt);
    // which way: the board's (into the turn); in the air, the way you are
    // going over the wave; in the tube, down the line and out
    let hv = r.drawYaw;
    if (flying) {
      // (over the water under you, which is moving too: the way the board
      // comes round to, to land)
      const bw = SURF.c * r.drawIn(r.wi) * r.carry;
      const ux = r.vx - S.dx * bw, uz = r.vz - S.dz * bw;
      if (Math.hypot(ux, uz) > 1.5) hv = Math.atan2(-uz, ux);
    } else if (!prone) hv += clamp((r.turnS || 0) * 0.1, -0.3, 0.3);
    this.fpB = snap ? r.barrel : damp(this.fpB || 0, r.barrel, 0.25, dt);
    const tb = smooth(0.05, 0.4, this.fpB);
    if (tb > 0 && r.wi.w) {
      const sd = r.wi.side || 1;
      const down = Math.atan2(-(S.nz * sd + S.dz * 0.12), S.nx * sd + S.dx * 0.12);
      hv += wrap(down - hv) * tb;
    }
    if (snap || this.fpYaw == null) {
      this.fpYaw = hv;
      this.fpYawV = 0;
    } else {
      // (the head comes round after the board: a snap off the top is a quick
      // look round, not a whip)
      this._fa = wrap(this.fpYaw - hv);
      springTo(this, '_fa', 'fpYawV', 0, flying ? 6 : 9, dt);
      this.fpYaw = hv + this._fa;
    }
    const yaw = this.fpYaw + c.userYaw + (look ? Math.PI : 0);
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    c.pos.set(r.x + eo.x + fx * 0.12, r.yD + eo.y + 0.05, r.z + eo.z + fz * 0.12);
    // (in a tight tube: your eyes stay under the roof of it)
    // (never so low you're looking through your own knees: a tube that
    // small is shutting anyway; and out past your arms as you tuck)
    const over = r.barrel > 0.05 ? Math.max(0, c.pos.y - Math.max(r.y + r.headroom - 0.35, r.y + 0.8)) : 0;
    this.duckK = snap ? over : damp(this.duckK || 0, over, 0.08, dt);
    c.pos.y -= this.duckK;
    const out = 0.45 * smooth(0.02, 0.35, this.duckK) + 0.3 * smooth(0.7, 1.4, r.crouch);
    c.pos.x += fx * out;
    c.pos.z += fz * out;
    // (never below the water but in a duck dive)
    const t = g.phys.time;
    const wy = g.waves.sample(c.pos.x, c.pos.z, t, this._ws).h + (m === 'duck' ? -0.5 : 0.12);
    if (c.pos.y < wy) c.pos.y = wy;
    cam.position.copy(c.pos);
    // how far up or down you look: at the water ahead
    let pt = 0.02;
    if (flying) {
      // (where you are coming down)
      const tl = clamp(r.air.tLeft ?? 0.5, 0.3, 0.9);
      const d = Math.max(4.5, r.speed * 0.45 * tl + 3.5);
      const hy = g.waves.sample(c.pos.x + fx * d, c.pos.z + fz * d, t, this._ws).h;
      pt = clamp(Math.atan2(hy + 0.4 - c.pos.y, d), -0.8, 0.15);
    } else if (!prone) {
      // (the nearer of the two if it is higher: the lip you are going up at)
      const h1 = g.waves.sample(c.pos.x + fx * 3.5, c.pos.z + fz * 3.5, t, this._ws).h;
      const h2 = g.waves.sample(c.pos.x + fx * 8, c.pos.z + fz * 8, t, this._ws).h;
      pt = clamp(Math.max(Math.atan2(h1 + 0.5 - c.pos.y, 3.5), Math.atan2(h2 + 0.9 - c.pos.y, 8)), -0.5, 0.42);
      // (in the tube: level, out of the mouth of it)
      pt += (-0.03 + 0.05 * smooth(3, 8, r.wi.amp) - pt) * tb;
    }
    this.fpPitch = snap || this.fpPitch == null ? pt : this.fpPitch;
    if (snap) this.fpPitchV = 0;
    else springTo(this, 'fpPitch', 'fpPitchV', pt, flying ? 6 : 7, dt);
    const pitch = this.fpPitch + c.userPitch * 0.9;
    const cp = Math.cos(pitch);
    c.look.set(c.pos.x + fx * cp * 10, c.pos.y + Math.sin(pitch) * 10, c.pos.z + fz * cp * 10);
    cam.up.set(0, 1, 0);
    cam.lookAt(c.look);
    // (a little of your own lean in the horizon: not the wave's slope)
    cam.rotateZ(clamp(-r.leanD * 0.2, -0.2, 0.2));
    // (your arms are not across the view: see fpCut)
    this.model.fpCut(prone || m === 'pop' ? 1e6 : c.pos.y - 0.42);
    if (cam.near !== 0.05) {
      cam.near = 0.05;
      cam.updateProjectionMatrix();
    }
    c.fov = damp(c.fov || 76, 80 + 5 * smooth(6, 13, r.speed) + 6 * tb, 0.4, dt);
    if (Math.abs(cam.fov - c.fov) > 0.02) {
      cam.fov = c.fov;
      cam.updateProjectionMatrix();
    }
  }

  // the next wave to get to you where you sit: how many seconds off (t), and
  // whether it will be whitewater by then (soup). null: nothing on its way
  cue(r) {
    const S = this.env.surf, wi = r.wi;
    const s = wi.s, l = wi.l;
    let w = null, gap = Infinity;
    for (let i = 0; i < S.count; i++) {
      const v = S.waves[i];
      const d = s - v.sc;
      if (d < 1.5 || d > 75 || d > gap) continue;
      if (v.amp * S.env(v, l) < 0.6) continue;
      w = v;
      gap = d;
    }
    if (!w) return null;
    // (how long it will have been breaking here when it arrives)
    const pd = s > w.sb ? ((s - w.sb) / SURF.c) * w.vp : -1;
    const al = Math.abs(l - w.lp);
    const soup = pd > al + w.curl * 1.4 && w.amp * 0.48 * Math.exp(-(pd - al) / w.vp / 18) > 0.9;
    const o = this._cue || (this._cue = {});
    o.t = gap / SURF.c;
    o.soup = soup;
    o.w = w;
    // what kind of wave it is, and which way to go on it from here
    const K = w.kind;
    o.name = K.plain ? 'WAVE' : K.name + (w.way > 0 ? ' RIGHT' : w.way < 0 ? ' LEFT' : '');
    const go = w.way || (Math.abs(l - w.lp) > 6 ? Math.sign(l - w.lp) : 0);
    const way = go > 0 ? 'go RIGHT' : go < 0 ? 'go LEFT' : 'go LEFT or RIGHT';
    o.tip = K.plain ? 'get ready to paddle'
      : K.id === 'long' ? 'a very long ride: barrels, then open wall, ' + way
      : K.id === 'point' ? 'a long fast wall, ' + way
      : K.id === 'slab' ? 'a heavy barrel, ' + way
      : K.id === 'wedge' ? 'a steep peak for airs, ' + way
      : K.id === 'roller' ? 'soft and easy, no barrel'
      : 'a peak, ' + way;
    return o;
  }

  // --- the HUD --------------------------------------------------------------
  syncUi(on) {
    const g = this.g;
    const card = $('surfHud');
    if (card) card.hidden = !on;
    // (the craft's gauges and pointers are about the craft: out of the way)
    $('hud').classList.toggle('surfing', on);
    $('touch').classList.toggle('surfing', on);
    $('btnLineup').hidden = !on;
    $('btnTowIn').hidden = !on;
    $('btnTowIn').classList.toggle('new', on && !this.towKnown);
    if (!on) {
      const u = $('surfUnder');
      if (u) u.hidden = true;
      this.shout('');
    }
    // (on a phone: the TRICK button is the action, TRIM swaps boards)
    const tb = (n) => document.querySelector('#touch [data-btn="' + n + '"]');
    if (on) {
      $('tTrick').hidden = false;
      tb('fwd').hidden = tb('back').hidden = true;
      tb('trimDown').hidden = tb('trimUp').hidden = false;
      tb('trimDown').textContent = '‹ BOARD';
      tb('trimUp').textContent = 'BOARD ›';
      if (this.rider) $('surfBoard').textContent = this.rider.board.name;
    } else {
      tb('fwd').hidden = tb('back').hidden = false;
      tb('trimDown').hidden = tb('trimUp').hidden = false;
      tb('trimDown').textContent = 'TRIM −';
      tb('trimUp').textContent = 'TRIM +';
      $('tTrick').textContent = 'TRICK';
      $('tTrick').classList.remove('hot');
      g.syncSkiHud();
    }
    this.uiKey = '';
    this._swap = null;
  }

  // a big call in the middle of the screen, where you're looking (LET GO!)
  // The barrel meter: how long you have been in it, and where you are in it,
  // from the mouth (left) to the foam ball at the back (right, red)
  meter(r) {
    let el = this.tubeEl;
    if (!el) {
      if (!r) return;
      el = this.tubeEl = document.createElement('div');
      el.className = 'surf-tube';
      el.hidden = true;
      el.innerHTML = '<b>BARREL</b><span class="st-t">0.0 s</span><div class="st-bar"><i></i></div><small>MOUTH</small><small>FOAM BALL</small>';
      $('hud').appendChild(el);
      this.tubeT = el.querySelector('.st-t');
      this.tubeI = el.querySelector('i');
    }
    if (el.hidden === !!r) el.hidden = !r;
    if (!r) return;
    const s = this.judge.tubeT.toFixed(1) + ' s';
    if (this._tubeS !== s) this.tubeT.textContent = this._tubeS = s;
    // (the mouth is at a fifth of the way to shut)
    const u = clamp((r.tube - 0.2) / 0.8, 0, 1);
    this.tubeI.style.left = (100 * u).toFixed(1) + '%';
    const hot = u > 0.62;
    if (this._tubeHot !== hot) el.classList.toggle('hot', (this._tubeHot = hot));
  }

  // the wave spat (breakers.js). In its barrel at the time: it blows you
  // along, and out of it if you are near the mouth
  spat(x, z, A) {
    const g = this.g, r = this.rider;
    if (!r) return;
    const d = Math.hypot(x - r.x, z - r.z);
    if (d > 90) return;
    const k = clamp(A / 6, 0.3, 1) * (1 - smooth(25, 90, d));
    g.audio.spit(k);
    if (r.mode === 'ride' && r.barrel > 0.2 && d < 30) {
      // (a shove that comes on over a tenth of a second)
      r.kick += 2.6;
      this.judge.spat();
      if (g.wetLens && this.camMode === 2) g.wetLens.splash(0.5 * k);
      g.cam.shake = Math.max(g.cam.shake || 0, 0.15 + 0.25 * k);
      g.input.rumble(0.3 + 0.4 * k, 0.5, 220);
    }
  }

  // in the air: how high you are and how the pop went, over your head; just
  // down: how you landed it
  airCall(dt, r) {
    const g = this.g;
    const m = r.mode;
    this.landT = Math.max(0, (this.landT || 0) - dt);
    // (not on a phone held upright: no room beside the rider there, and the
    // card says the height)
    const on = window.innerWidth >= 560 && ((m === 'air' && r.air.t > 0.05 && (r.air.pop > 0 || r.air.top > 0.3)) || (m !== 'air' && m !== 'wipe' && this.landT > 0));
    let el = this.airEl;
    if (!el) {
      if (!on) return;
      el = this.airEl = document.createElement('div');
      el.className = 'surf-air';
      el.hidden = true;
      el.innerHTML = '<small></small><b></b>';
      $('hud').appendChild(el);
      this.airS = el.querySelector('small');
      this.airB = el.querySelector('b');
    }
    if (el.hidden === on) el.hidden = !on;
    if (!on) return;
    let top, big, cls;
    if (m === 'air') {
      const A = r.air;
      top = A.pop >= 1 ? 'PERFECT POP' : A.pop >= 0.7 ? 'GOOD POP' : A.pop >= 0.45 ? 'EARLY POP' : 'OFF THE TOP';
      big = Math.max(0, A.top).toFixed(1) + ' m';
      cls = A.pop >= 1 ? 'hot' : '';
    } else {
      top = this.landH.toFixed(1) + ' m';
      big = this.landS;
      cls = this.landC;
    }
    if (this._airS !== top) this.airS.textContent = this._airS = top;
    if (this._airB !== big) this.airB.textContent = this._airB = big;
    if (this._airC !== cls) el.className = 'surf-air' + ((this._airC = cls) ? ' ' + cls : '');
    // (beside the rider, on the side with more room, kept on the screen and
    // clear of the score up top; from your own eyes, off to one side)
    const W = window.innerWidth, H = window.innerHeight;
    const gap = Math.min(150, W * 0.2);
    let x = W / 2 - gap, y = H * 0.45;
    if (this.camMode !== 2) {
      const v = this._av || (this._av = new THREE.Vector3());
      v.set(r.x, r.y + 0.9, r.z).project(g.camera);
      if (v.z < 1) {
        const rx = (v.x * 0.5 + 0.5) * W;
        if (this._airSd == null || (m === 'air' && r.air.t < 0.1)) this._airSd = rx > W * 0.62 ? -1 : 1;
        x = clamp(rx + this._airSd * gap, 70, W - 70);
        y = clamp((-v.y * 0.5 + 0.5) * H, H * 0.34, H * 0.6);
        // (a phone held sideways has its buttons down the right: over there
        // it rides above them)
        if (g.mobile && W > H && x > W * 0.6) {
          const b = this._gasEl || (this._gasEl = document.querySelector('#touch [data-btn="gas"]'));
          const top = b ? b.getBoundingClientRect().top : 0;
          if (top > 80) y = Math.min(y, top - 40);
        }
      }
    }
    el.style.transform = 'translate(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px) translate(-50%, -50%)';
  }

  shout(html) {
    let el = this.callEl;
    if (!el) {
      if (!html) return;
      el = this.callEl = document.createElement('div');
      el.className = 'surf-call free';
      el.hidden = true;
      $('hud').appendChild(el);
    }
    if (html && this._call !== html) el.innerHTML = this._call = html;
    if (el.hidden === !!html) el.hidden = !html;
  }

  hud(dt, r) {
    const g = this.g;
    const m = r.mode;
    const keys = !g.mobile && !g.input.usingGamepad;
    const K = (k, t) => (keys ? `<kbd>${k}</kbd> ${t}` : t);
    let state, prompt, btn;
    const kmh = Math.round(r.speed * 3.6);
    const atLip = m === 'ride' && (r.lipNear || r.airArm > 0);
    const tubed = m === 'ride' && r.barrel > 0.3;
    switch (m) {
      case 'sit':
        state = 'SITTING';
        prompt = keys ? '<kbd>W</kbd> paddle · <kbd>A</kbd><kbd>D</kbd> turn · <kbd>T</kbd> tow-in · <kbd>Q</kbd><kbd>E</kbd> board' : g.mobile ? 'GAS to paddle · TOW-IN for a tow · BOARD to swap' : 'GAS to paddle · D-pad right for a tow-in';
        btn = 'LIE DOWN';
        break;
      case 'lie':
      case 'paddle':
        state = r.caught ? 'IT\'S GOT YOU' : 'PADDLING ' + kmh + ' km/h';
        prompt = r.caught ? K('Space', 'POP UP!') : keys ? '<kbd>W</kbd> paddle · <kbd>Space</kbd> duck dive · <kbd>S</kbd> sit up' : 'GAS paddles · DUCK under the whitewater';
        btn = r.caught || r.speed > 3.2 ? 'POP UP' : 'DUCK DIVE';
        break;
      case 'pop':
        state = 'POPPING UP';
        prompt = '';
        btn = 'POP UP';
        break;
      case 'ride':
        state = (tubed ? 'IN THE BARREL ' : r.nose > 0.7 ? 'HANGING TEN ' : 'SURFING ') + kmh + ' km/h';
        if (tubed) prompt = keys ? '<kbd>W</kbd> race out · <kbd>S</kbd> go deeper · <kbd>Space</kbd> pump' : 'GAS races out · BRAKE goes deeper · PUMP';
        else if (atLip) prompt = r.airArm > 0 ? 'LOADED: hold your line up to the lip' : keys ? 'hit <kbd>Space</kbd> right as you reach the lip: the later, the bigger the air' : 'tap AIR right as you reach the lip: the later, the bigger the air';
        // (a soft roller has no barrel to stall for)
        else if (r.wi.w && !r.wi.w.lip) prompt = keys ? '<kbd>A</kbd><kbd>D</kbd> carve · <kbd>W</kbd> speed' + (r.board.nose10 ? ' / walk the nose' : '') + ' · <kbd>Space</kbd> pump' : 'steer to carve · PUMP for speed';
        else prompt = keys ? '<kbd>A</kbd><kbd>D</kbd> carve · <kbd>S</kbd> stall for the barrel · <kbd>W</kbd> speed' + (r.board.nose10 ? ' / walk the nose' : '') + ' · <kbd>Space</kbd> pump' : 'steer to carve · BRAKE stalls for the barrel · PUMP for speed';
        btn = atLip ? 'AIR' : 'PUMP';
        break;
      case 'air':
        state = 'AIR ' + Math.max(0, r.air.top).toFixed(1) + ' m' + (window.innerWidth < 560 && r.air.pop >= 0.7 ? (r.air.pop >= 1 ? ' · PERFECT POP' : ' · GOOD POP') : '');
        prompt = keys ? '<kbd>A</kbd><kbd>D</kbd> spin · ' + (r.board.flip ? '<kbd>S</kbd> backflip · <kbd>W</kbd> front flip · ' : '') + 'hold <kbd>Space</kbd> grab' : 'steer to spin · ' + (r.board.flip ? 'BRAKE backflip · GAS front flip · ' : '') + 'hold GRAB';
        btn = 'GRAB';
        break;
      case 'duck':
        state = r.board.duck ? 'DUCK DIVE' : 'TURTLE ROLL';
        prompt = '';
        btn = 'DUCK DIVE';
        break;
      case 'tow': {
        const go = (this.bot && this.towId === 'bot' && this.bot.call === 'go') || (r.towUp >= 1 && r.wi.w && r.wi.amp > 1 && r.wi.sl > 0 && r.wi.sl < r.wi.w.faceW * 1.3 && r.slope > 0.12);
        this.towGo = go;
        // (your tow buddy: where it's taking you)
        const bm = this.towId === 'bot' && this.bot ? this.bot.mode : '';
        state = r.towUp < 1 ? 'HANG ON' : go ? 'LET GO!' : bm === 'run' ? 'HERE COMES YOUR WAVE' : bm === 'hold' ? 'WAITING FOR A WAVE' : bm === 'out' ? 'TOWING YOU OUT ' + kmh + ' km/h' : 'ON THE ROPE ' + kmh + ' km/h';
        const carve = keys ? '<kbd>A</kbd><kbd>D</kbd> carve wide · <kbd>Space</kbd> let go' : 'steer to carve wide · LET GO';
        prompt = go ? K('Space', 'LET GO!') : r.towUp < 1 ? 'it pulls you up as it gets going' : bm === 'run' ? 'hold on: let go when it says LET GO' : bm === 'hold' ? 'your tow buddy picks the wave · ' + carve : carve;
        btn = 'LET GO';
        break;
      }
      case 'wipe':
        state = 'WIPED OUT';
        prompt = r.wipe.t < r.wipe.hold ? K('Space', 'swim for the surface') + (this.bot ? ' · your tow buddy\'s coming' : '') : '';
        btn = 'SWIM UP';
        break;
    }
    // sitting or paddling with a wave on its way: when it gets here, and what
    // to do about it (turn round, paddle, or get under it)
    let cueHot = false, cueBtn = false;
    if ((m === 'sit' || m === 'lie' || m === 'paddle') && !r.caught) {
      const c = this.cue(r);
      if (c && c.t < 8) {
        const S = this.env.surf;
        const toShore = Math.cos(r.yaw) * S.dx - Math.sin(r.yaw) * S.dz;
        const secs = Math.max(1, Math.ceil(c.t));
        if (c.soup) {
          prompt = (keys ? 'WHITEWATER in ' + secs + ' s: paddle at it (<kbd>W</kbd>) and duck dive (<kbd>Space</kbd>)' : 'WHITEWATER in ' + secs + ' s: paddle at it and DUCK DIVE');
          cueHot = cueBtn = c.t < 2.5;
        } else if (toShore < 0.45) {
          prompt = c.name + ' in ' + secs + ' s: ' + (keys ? 'turn round for it (<kbd>A</kbd><kbd>D</kbd>)' : 'turn round for it');
          cueHot = c.t < 5;
        } else if (c.t > 3.2) prompt = c.name + ' in ' + secs + ' s: ' + c.tip;
        else {
          prompt = keys ? 'PADDLE! PADDLE! (hold <kbd>W</kbd>)' : 'PADDLE! PADDLE! (hold GAS)';
          cueHot = true;
          // (sitting up: the button lies you down to paddle)
          cueBtn = m === 'sit';
        }
      }
    }
    // your tow buddy on its way over: nothing to do but wait for the rope
    const floating = m === 'sit' || m === 'paddle' || m === 'lie';
    if (this.bot && floating && !r.caught && !cueHot && !this.inSchool()) {
      const bm = this.bot.mode;
      if (bm === 'come' || bm === 'rescue') prompt = 'TOW BUDDY on its way: sit tight' + (keys ? ' · <kbd>T</kbd> sends it home' : '');
      else if (bm === 'wait') prompt = 'TOW BUDDY: here comes the rope';
    }
    // next to a craft's stern: its rope (your tow buddy hands you its own)
    const grab = this.grabSrc && floating && (this.grabSrc.id !== 'bot' || this.inSchool() || this.handOff > 0);
    if (grab) {
      prompt = K('Space', 'GRAB ' + (this.grabSrc.id === 'bot' ? 'THE TOW ROPE' : String(this.grabSrc.name).toUpperCase() + "'S ROPE"));
      btn = 'GRAB ROPE';
    }
    if (m !== 'tow') this.towGo = false;
    // the two calls you can't afford to miss, big, where you're looking (Surf
    // School makes its own)
    let big = this.inSchool() ? '' : this.towGo ? '<b>LET GO!</b>' + (keys ? ' <kbd>Space</kbd>' : '') : r.caught && (m === 'lie' || m === 'paddle') ? '<b>POP UP!</b>' + (keys ? ' <kbd>Space</kbd>' : '') : '';
    // (in the air, your first few: what the keys do up there)
    if (!big && m === 'air' && (this.airs || 0) <= 6 && r.air.t > 0.08) {
      big = keys ? '<kbd>A</kbd><kbd>D</kbd> <b>SPIN</b>' + (r.board.flip ? ' <kbd>S</kbd> <b>FLIP</b>' : '') + ' <kbd>Space</kbd> <b>GRAB</b>' : '<b>STEER: SPIN</b>' + (r.board.flip ? ' · <b>BRAKE: FLIP</b>' : '') + ' · <b>GRAB</b>';
    }
    // (going up the face with the speed for an air: when to hit it)
    if (!big && !this.inSchool() && m === 'ride' && r.lipNear && r.airArm <= 0 && r.wi.frac > 0.5 && (this.airs || 0) < 14) big = keys ? '<b>POP!</b> <kbd>Space</kbd>' : g.mobile ? '<b>POP!</b> tap AIR' : '<b>POP!</b>';
    this.shout(big);
    this.airCall(dt, r);
    // in the barrel: how long, how deep, and how close the foam ball is
    this.meter(tubed || (m === 'ride' && this.judge.tubeT > 0.3) ? r : null);
    // your first few waves on your feet: how airs and barrels are done
    if (m === 'ride' && !this.inSchool() && r.rideT > 1.2 && r.rideT < 1.4 && (this.rideTips || 0) < 3 && this.rideTipAt !== this.judge.ride) {
      this.rideTipAt = this.judge.ride;
      this.rideTips = (this.rideTips || 0) + 1;
      this.tip(keys ? '<b>Airs:</b> steer up the face with speed and hit <kbd>Space</kbd> right at the lip. <b>Barrels:</b> hold <kbd>S</kbd> to stall until the lip throws over you.' : '<b>Airs:</b> steer up the face with speed and tap AIR right at the lip. <b>Barrels:</b> hold BRAKE to stall until the lip throws over you.', 5);
    }
    // the last wave, or the heat
    this.showScore = Math.max(0, (this.showScore || 0) - dt);
    const heat = this.judge.heat();
    const L = this.last;
    const sc = L ? `LAST <b>${L.score.toFixed(2)}</b> ${L.band}` : 'NO WAVES YET';
    const ht = heat.n ? `HEAT <b>${heat.total.toFixed(2)}</b> (${heat.a.toFixed(2)} + ${heat.b.toFixed(2)})` : '';
    const live = this.judge.ride ? this.judge.ride.moves.map((x) => x.name).slice(-3).join(' · ') : '';
    const made = (g.career.data.src.t || 0) - (this.cash0 || 0);
    const cs = made > 0 ? `EARNED <b>${money(made)}</b>` : '';
    const key = state + '|' + prompt + '|' + sc + '|' + ht + '|' + live + '|' + cs + '|' + (this.showScore > 0) + '|' + cueHot + cueBtn;
    if (key !== this.uiKey) {
      this.uiKey = key;
      $('surfState').textContent = state;
      $('surfPrompt').innerHTML = prompt;
      const act = (r.caught && m !== 'ride') || atLip || !!grab || !!this.towGo;
      $('surfPrompt').classList.toggle('hot', act || cueHot);
      // (the action button lights up when it's the thing to press)
      $('tTrick').classList.toggle('hot', act || cueBtn);
      $('surfScore').innerHTML = sc;
      $('surfHeat').innerHTML = ht;
      $('surfCash').innerHTML = cs;
      $('surfMoves').textContent = live;
      $('surfHud').classList.toggle('scored', this.showScore > 0);
    }
    const tt = $('tTrick');
    if (tt.textContent !== btn) tt.textContent = btn;
    // (swapping boards: only lying or sitting on one)
    const swap = m === 'sit' || m === 'lie' || m === 'paddle';
    if (this._swap !== swap) {
      this._swap = swap;
      for (const n of ['trimDown', 'trimUp']) document.querySelector('#touch [data-btn="' + n + '"]').hidden = !swap;
    }
    // held under: the screen goes green-blue and dark, a breath bar runs down
    const W = r.wipe;
    const under = m === 'wipe' && W.t < W.hold ? smooth(0, 0.3, W.t) * (1 - smooth(W.hold - 0.3, W.hold, W.t)) : m === 'duck' ? 0.45 * Math.sin(Math.PI * clamp(r.modeT / (r.board.duck ? 1.05 : 1.45), 0, 1)) : 0;
    this.under = damp(this.under, under, 0.08, dt);
    const u = $('surfUnder');
    const show = this.under > 0.02;
    if (u.hidden === show) u.hidden = !show;
    if (show) {
      u.style.opacity = this.under.toFixed(3);
      const held = m === 'wipe' && W.t < W.hold;
      const bar = $('surfBreath');
      bar.parentElement.hidden = !held;
      if (held) bar.style.width = (100 * clamp(1 - W.t / W.hold, 0, 1)).toFixed(1) + '%';
      $('surfWhy').textContent = held ? W.why : '';
      const sw = held && W.t > 0.4 ? (keys ? 'Tap <kbd>Space</kbd> to swim up' : 'Tap SWIM UP to swim up') : '';
      if (this._sw !== sw) $('surfSwim').innerHTML = this._sw = sw;
    }
  }

  dispose() {
    if (this.rider) this.stop(false);
  }
}
