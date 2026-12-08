// MX races: race your mates round the MX track, a set number of laps from
// the start gate. Stop in the orange RACE box in the paddock and a ten
// second countdown starts; anyone who stops in it before it runs out races
// you (bikes and 4WDs together; alone, it's you against the clock). Then
// everyone goes onto the grid behind the gate, is held there for three,
// two, one, GO, and races three laps. A lap counts the same as any other:
// every checkpoint in order and no cutting (mxlaps.js does the timing and
// tells this file when you cross the line). Live positions on the card, a
// results board as you finish, and cash for every rider you beat.
//
// The matchmaking is the buoy races' (main.js updateRaceQueue): everyone in
// the box shares when they got there (presence `mq`), so all their games
// agree on when the wait ends, who is racing and the grid order. Until GO
// it's still shared, with when the wait ended, so a game a moment late
// still makes the same race. In the race each rider shares how far round
// they are (`mr`: the race id, laps done plus how far into this one, and the
// finish time) for the positions; a rider not heard from for 15 s is out.
// The race clock is the shared world clock, so everyone's GO is the same
// moment.

import * as THREE from 'three';
import { lapClock } from './mxlaps.js';

export const MX_LAPS = 3;
const QUEUE_S = 10; // seconds stopped in the box before the race starts
const GRID_S = 5; // on the grid this long, then GO (the last three counted)
const MAX_N = 12; // riders in one race: four rows of three
export const MX_BOX = { x: -143, z: 16, hx: 6, hz: 3.5 }; // the race box in the paddock (half sizes)
const SLOW = 4; // m/s: stopped, or near enough, in the box
const NEAR = 45; // further than this from the middle of the track: off it
const STALE = 15; // nothing from a rider this long (their game shut, or in another browser tab): they're out
const OFF_T = 20; // this long off the track and you're out
const MAX_T = 600; // ten minutes and the race is over
const RESULTS_T = 90; // the results board stays at most this long after you finish
const ORANGE = 0xff8a1f;
// cash: for finishing, for every rider you beat, and for the win (a race is
// three laps, a few minutes: about what a gold in the buoy race pays)
const FINISH_PAY = 1000;

// (still hearing from them? every presence carries the world clock it was sent at, in ms)
const fresh = (m, now) => !!m && !!m.state && Number.isFinite(m.state.t) && now * 1000 - m.state.t < STALE * 1000;
const plain = (s) => String(s || '').replace(/[<>&"'`]/g, '');
const ord = (k) => k + (['th', 'st', 'nd', 'rd'][k % 100 > 10 && k % 100 < 14 ? 0 : Math.min(k % 10, 4) % 4] || 'th');
// the race clock: 1:04.2
const raceClock = (t) => {
  const d = Math.max(0, Math.floor(t * 10));
  const m = Math.floor(d / 600);
  const s = (d - m * 600) / 10;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
};

// the sign at the back of the box
function signTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#14100c';
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#ff8a1f';
  g.lineWidth = 10;
  g.strokeRect(8, 8, 496, 240);
  // chequered corners
  for (const [x0, y0] of [[20, 20], [452, 20], [20, 196], [452, 196]]) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? '#f2f2ee' : '#14100c';
      g.fillRect(x0 + i * 10, y0 + j * 10, 10, 10);
    }
  }
  g.textAlign = 'center';
  g.fillStyle = '#ff8a1f';
  g.font = 'italic 900 92px "Saira Extra Condensed", Impact, sans-serif';
  g.fillText('MX RACE', 256, 112);
  g.fillStyle = '#f1f7f9';
  g.font = '600 34px "Saira", sans-serif';
  g.fillText('STOP IN THE BOX TO LINE UP', 256, 166);
  g.fillStyle = '#c9b8a6';
  g.font = '500 28px "Saira", sans-serif';
  g.fillText(MX_LAPS + ' LAPS · BIKES AND 4WDS', 256, 212);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class MxRace {
  constructor(game, mx) {
    this.game = game;
    this.mx = mx;
    this.state = 'idle'; // 'grid', 'run', 'done' (finished: the results are up)
    this.q = null; // { t }: waiting in the box since (world clock); shared as `mq`
    this.closed = null; // { t, s }: the wait just ended (at s), still shared a moment as `mq`
    this.queueInfo = null;
    this.run = null; // { id, p, f }: shared as `mr`
    this.field = new Map(); // peer -> { name, r } of everyone in my race
    this.placing = false; // (putting me on the grid: that teleport doesn't cancel the race)
    this.nq = {};
    this.cache = {};
    this.ui = {
      root: document.getElementById('mxrace'),
      time: document.getElementById('mxrTime'),
      sub: document.getElementById('mxrSub'),
      goal: document.getElementById('mxrGoal'),
      results: document.getElementById('mxResults'),
      list: document.getElementById('mxrList'),
    };
    this.build();
  }

  // the box: an orange outline on the paddock dirt, a see-through floor that
  // glows while you wait, and the sign
  build() {
    const B = MX_BOX;
    const G = this.game;
    const o = {};
    const y = G.world.carGround(B.x, B.z, o).h;
    const g = new THREE.Group();
    g.position.set(B.x, y, B.z);
    this.floorMat = new THREE.MeshBasicMaterial({ color: ORANGE, transparent: true, opacity: 0.16, depthWrite: false });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(B.hx * 2, B.hz * 2), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.04;
    floor.renderOrder = 2;
    g.add(floor);
    const edge = new THREE.MeshBasicMaterial({ color: ORANGE });
    for (const [w, d, x, z] of [[B.hx * 2 + 0.3, 0.3, 0, -B.hz], [B.hx * 2 + 0.3, 0.3, 0, B.hz], [0.3, B.hz * 2, -B.hx, 0], [0.3, B.hz * 2, B.hx, 0]]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), edge);
      e.position.set(x, 0.05, z);
      g.add(e);
    }
    // the sign, at the back, facing the track (north, -z)
    const sign = new THREE.Group();
    sign.position.set(0, 0, B.hz + 0.6);
    sign.rotation.y = Math.PI;
    const post = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.6, metalness: 0.5 });
    for (const sx of [-1.7, 1.7]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.6, 0.1), post);
      p.position.set(sx, 1.3, 0);
      sign.add(p);
    }
    const board = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), new THREE.MeshBasicMaterial({ map: signTexture(), toneMapped: false }));
    board.position.set(0, 1.75, 0.06);
    sign.add(board);
    const back = new THREE.Mesh(new THREE.BoxGeometry(3.7, 1.9, 0.08), post);
    back.position.set(0, 1.75, 0);
    sign.add(back);
    g.add(sign);
    G.scene.add(g);
    this.group = g;
  }

  inBox(x, z) {
    return Math.abs(x - MX_BOX.x) < MX_BOX.hx && Math.abs(z - MX_BOX.z) < MX_BOX.hz;
  }

  // where to put you in the box (the races list): somewhere in it (not on
  // top of whoever's there already), facing the track
  boxSpot() {
    // (riders bump off each other inside 2.3 m: the clearest of a few tries)
    const r = () => Math.random() * 2 - 1;
    let best = null, room = -1;
    for (let k = 0; k < 16 && room < 3; k++) {
      const x = MX_BOX.x + r() * (MX_BOX.hx - 2.5), z = MX_BOX.z + r() * (MX_BOX.hz - 2);
      let d = 99;
      for (const m of this.game.mp.remotes.values()) if (m.group && m.group.visible) d = Math.min(d, Math.hypot(m.pos.x - x, m.pos.z - z));
      if (d > room) {
        room = d;
        best = { x, z };
      }
    }
    return { x: best.x, z: best.z, yaw: Math.PI / 2 };
  }

  // on the grid behind the start gate: rows of three, 7 m apart
  gridSpot(slot) {
    const M = this.mx;
    const row = Math.floor(slot / 3), col = slot % 3;
    const P = M.pointAt(M.lineS - 4 - row * 7);
    const lat = (col - 1) * 2.6;
    return { x: P.x + P.rx * lat, z: P.z + P.rz * lat, yaw: P.yaw };
  }

  // racing, or waiting to: the card is up (the lap card steps aside)
  get hud() {
    return !!this.q || this.state === 'grid' || this.state === 'run';
  }

  busy() {
    return this.state === 'grid' || this.state === 'run';
  }

  // the race card or the results are up: the lap card and the pointers keep
  // out of their way
  get hush() {
    return this.hud || this.state === 'done';
  }

  // every frame (main.js). free: riding a bike or 4WD with nothing else on
  update(dt, p, spec, free) {
    const G = this.game;
    const now = G.mp.worldClock();
    if (this.closed && now - this.closed.s > GRID_S + 3) this.closed = null; // (GO clears it anyway)
    // (the box glows while you wait in it)
    this.glow = (this.glow || 0) + dt;
    this.floorMat.opacity = this.q ? 0.3 + 0.14 * Math.sin(this.glow * 6) : 0.16;
    if (this.busy()) this.racing(dt, p, spec, now);
    else {
      if (this.state === 'done') this.doneTick(dt);
      this.queue(p, free, now);
    }
    this.render(p, now);
  }

  // ------------------------------------------------------------- the box
  queue(p, free, now) {
    const G = this.game;
    const inside = free && G.state === 'ride' && this.inBox(p.px, p.pz) && p.tele.speed < SLOW;
    if (inside && !this.q) {
      this.q = { t: Math.round(now * 100) / 100 };
      if (!this.boxSaid) {
        this.boxSaid = true;
        G.showHint('<b>MX RACE</b>: stay in the box. Anyone who stops in it in the next ten seconds races you.', 3.5);
      }
    }
    if (!inside && this.q) this.q = null;
    if (!this.q) {
      this.queueInfo = null;
      return;
    }
    if (this.state === 'done') this.endResults();
    // the others waiting in the box with me. (A wait that has just ended is
    // still shared a few seconds, with when it ended, `s`: a game that gets
    // there a moment after the others, its clock a touch behind or their word
    // a touch late, still lines up in the same race. It only counts for
    // whoever was in the box before it ended.)
    const mates = [];
    for (const m of G.mp.remotes.values()) {
      const q = m.state && m.state.mq;
      if (!q || !Number.isFinite(q.t) || now - q.t >= 40 || (Number.isFinite(q.s) && !(this.q.t < q.s))) continue;
      if (m.group && m.group.visible && fresh(m, now) && (m.state.m || 'bay') === G.mapId) mates.push(m);
    }
    const startAt = Math.min(this.q.t + QUEUE_S, ...mates.map((m) => (Number.isFinite(m.state.mq.s) ? m.state.mq.s : m.state.mq.t + QUEUE_S)));
    this.queueInfo = { left: startAt - now, names: mates.map((m) => plain(m.name)) };
    if (now < startAt) return;
    // go: everyone in the box lines up, in the same order on every game
    const me = G.mp.myId();
    const ids = [me, ...mates.map((m) => m.peer)].sort();
    const slot = ids.indexOf(me);
    const q0 = this.q.t;
    this.q = null;
    this.queueInfo = null;
    if (slot >= MAX_N) {
      G.showHint('That race is full (' + MAX_N + ' riders). Stay in the box for the next one.', 3);
      return;
    }
    this.closed = { t: q0, s: startAt };
    this.start(Math.round(startAt * 10), slot, Math.min(ids.length, MAX_N), startAt + GRID_S);
  }

  start(id, slot, n, goAt) {
    const G = this.game;
    const spot = this.gridSpot(slot);
    this.placing = true;
    try {
      G.teleport(spot);
    } finally {
      this.placing = false;
    }
    this.state = 'grid';
    this.id = id;
    this.n = n;
    this.goAt = goAt;
    this.specId = G.spec.id;
    this.laps = 0;
    this.started = false;
    this.lastLap = 0;
    this.bestLap = 0;
    this.f = 0;
    this.offT = 0;
    this.countShown = 0;
    this.run = { id, p: 0, f: 0 };
    this.field = new Map();
    this.ui.results.hidden = true;
    this.cache = {};
    G.mxLaps.racing = true;
    G.input.rumble?.(0.3, 0.5, 120);
    G.showHint('<b>MX RACE</b> · ' + MX_LAPS + ' laps' + (n > 1 ? ' against ' + (n - 1) + (n === 2 ? ' mate' : ' mates') : ', against the clock') + '. Every checkpoint, in order, or the lap doesn’t count.', 5);
  }

  // ------------------------------------------------------------- racing
  racing(dt, p, spec, now) {
    const G = this.game;
    if (spec.id !== this.specId) return this.out('You changed ' + (spec.car ? 'vehicles' : 'craft') + ': you’re out of the race.');
    if (G.walker) return this.out('You got off: you’re out of the race.');
    if (this.state === 'grid') {
      const left = this.goAt - now;
      if (left > 0) {
        if (left <= 3 && Math.ceil(left) !== this.countShown) {
          this.countShown = Math.ceil(left);
          G.banner(String(this.countShown), 0.8);
          G.audio.tick?.();
        }
        return;
      }
      this.state = 'run';
      this.closed = null;
      G.banner('GO!', 1.1);
      G.input.rumble?.(0.5, 0.8, 200);
    }
    this.t = now - this.goAt;
    // how far round: laps done, plus how far into this one (a lap that
    // won't count, or before the line the first time, counts for nothing)
    const M = this.mx;
    const q = G.state === 'ride' ? M.near(p.px, p.pz, this.nq) : null;
    if (q && q.d < NEAR) this.offT = 0;
    else if ((this.offT += dt) > OFF_T) return this.out('You left the track: you’re out of the race.');
    if (q) {
      const ds = (((q.s - M.lineS) % M.L) + M.L) % M.L;
      const L = G.mxLaps;
      let frac = 0;
      if (!this.started) frac = ds > M.L / 2 ? (ds - M.L) / M.L : 0;
      else if (L.state === 'run' && L.ok) frac = ds / M.L;
      this.run.p = Math.round((this.laps + frac) * 1000) / 1000;
    }
    if (this.t > MAX_T) this.out('Ten minutes: that race is over.');
  }

  // mxlaps.js: I crossed the line. valid: the lap just done counted
  line(valid, over, lapT) {
    if (this.state !== 'run') return;
    const G = this.game;
    if (!this.started) {
      this.started = true;
      return;
    }
    if (!valid) return; // (mxlaps.js says so)
    this.laps++;
    this.lastLap = lapT;
    if (!this.bestLap || lapT < this.bestLap) this.bestLap = lapT;
    if (this.laps >= MX_LAPS) return this.finish(over);
    if (this.laps === MX_LAPS - 1) G.banner('FINAL LAP', 1.6);
    else G.banner('LAP ' + (this.laps + 1) + ' / ' + MX_LAPS, 1.4);
  }

  finish(over) {
    const G = this.game;
    const now = G.mp.worldClock();
    this.f = Math.round(Math.max(0.001, now - this.goAt - over) * 1000) / 1000;
    this.run.f = this.f;
    this.run.p = MX_LAPS;
    this.state = 'done';
    this.resultsT = RESULTS_T;
    G.mxLaps.racing = false;
    const rows = this.standings();
    const place = rows.findIndex((r) => r.me);
    const field = rows.filter((r) => !r.quit).length;
    const beaten = rows.slice(place + 1).filter((r) => !r.quit).length;
    const pay = Math.round((FINISH_PAY + beaten * 750 + (place === 0 && field > 1 ? 500 : 0)) * G.mapMult());
    G.career.earn(pay, 'r');
    G.gainXp?.(300 + beaten * 200);
    if (place === 0 && field > 1) G.missionEvent?.('racewin', 1);
    G.banner(field > 1 ? ord(place + 1).toUpperCase() + ' · ' + lapClock(this.f) : 'FINISHED · ' + lapClock(this.f), 2.8);
    G.toast('MX RACE', (field > 1 ? ord(place + 1) + ' of ' + field + ' · ' : '') + MX_LAPS + ' laps in ' + lapClock(this.f) + (this.bestLap ? ' · best lap ' + lapClock(this.bestLap) : ''), pay);
    G.input.rumble?.(0.4, 0.7, 220);
  }

  // out of the race (left the track, got off, teleported, changed bikes)
  out(why) {
    const G = this.game;
    this.state = 'idle';
    this.closed = null;
    this.run = null;
    this.field = new Map();
    this.ui.results.hidden = true;
    G.mxLaps.racing = false;
    if (why) G.showHint(why + ' Stop in the race box in the paddock to race again.', 3.2);
  }

  // (main.js: a teleport, or anything else that ends it)
  cancel(why) {
    if (this.busy()) this.out(why === 'teleport' ? 'You teleported: you’re out of the race.' : '');
    this.q = null;
    this.queueInfo = null;
    this.closed = null;
  }

  // finished: the results board until everyone's in (or out), at most RESULTS_T
  doneTick(dt) {
    this.resultsT -= dt;
    const rows = this.standings();
    this.renderResults(rows);
    const waiting = rows.some((r) => !r.f && !r.quit);
    if (this.resultsT <= 0 || (!waiting && this.resultsT < RESULTS_T - 10)) this.endResults();
  }

  endResults() {
    this.state = 'idle';
    this.run = null;
    this.field = new Map();
    this.ui.results.hidden = true;
    this.cache.results = '';
  }

  // everyone in my race, in order: finished first (fastest first), then
  // whoever is furthest round; anyone who quit at the bottom
  standings() {
    const G = this.game;
    const rows = [{ me: true, name: G.mp.nick || 'You', p: this.run ? this.run.p : 0, f: this.run ? this.run.f : 0, quit: false }];
    for (const m of G.mp.remotes.values()) {
      const r = m.state && m.state.mr;
      if (r && r.id === this.id) this.field.set(m.peer, { name: plain(m.name), r });
    }
    const now = G.mp.worldClock();
    for (const [peer, e] of this.field) {
      const m = G.mp.remotes.get(peer);
      const gone = !m || !m.state || !m.state.mr || m.state.mr.id !== this.id || !fresh(m, now);
      rows.push({ me: false, name: e.name, p: +e.r.p || 0, f: +e.r.f || 0, quit: gone && !e.r.f });
    }
    rows.sort((a, b) => a.quit - b.quit || (b.f > 0) - (a.f > 0) || (a.f && b.f ? a.f - b.f : 0) || b.p - a.p);
    return rows;
  }

  // ------------------------------------------------------------- the card
  set(k, el, v) {
    if (this.cache[k] === v) return;
    this.cache[k] = v;
    el.textContent = v;
  }

  render(p, now) {
    const G = this.game;
    const show = this.hud && G.state === 'ride';
    if (this.cache.show !== show) {
      this.cache.show = show;
      this.ui.root.hidden = !show;
    }
    if (!show) return;
    let big, sub, goal;
    let bad = false;
    const q = this.queueInfo;
    if (this.q && q) {
      big = String(Math.max(1, Math.ceil(q.left)));
      sub = 'MX RACE IN';
      goal = (q.names.length ? 'You + ' + q.names.join(', ') : 'Stay in the box: anyone who stops in it races you') + ' · ' + MX_LAPS + ' laps';
    } else if (this.state === 'grid') {
      const left = this.goAt - now;
      big = left > 3 ? 'READY' : String(Math.max(1, Math.ceil(left)));
      sub = 'MX RACE · ' + MX_LAPS + ' LAPS';
      goal = 'Hold on… the clock starts on GO';
    } else {
      big = raceClock(this.t || 0);
      const rows = this.standings();
      const n = rows.filter((r) => !r.quit).length;
      const pos = rows.findIndex((r) => r.me) + 1;
      sub = (this.started ? (this.laps === MX_LAPS - 1 ? 'FINAL LAP' : 'LAP ' + Math.min(MX_LAPS, this.laps + 1) + '/' + MX_LAPS) : 'TO THE LINE') + (n > 1 ? ' · ' + ord(pos) + '/' + n : '');
      const L = G.mxLaps;
      bad = this.started && !(L.state === 'run' && L.ok);
      if (bad) {
        sub = 'LAP ' + Math.min(MX_LAPS, this.laps + 1) + '/' + MX_LAPS + ' · DOESN’T COUNT';
        goal = 'Cross the line and go again: every checkpoint, in order';
      } else if (this.lastLap) goal = 'Last lap ' + lapClock(this.lastLap) + (this.bestLap < this.lastLap ? ' · best ' + lapClock(this.bestLap) : '');
      else goal = 'Every checkpoint, in order';
    }
    this.set('big', this.ui.time, big);
    this.set('sub', this.ui.sub, sub);
    this.set('goal', this.ui.goal, goal);
    const qc = !!this.q || this.state === 'grid';
    if (this.cache.qc !== qc) {
      this.cache.qc = qc;
      this.ui.root.classList.toggle('queue', qc);
    }
    if (this.cache.bad !== bad) {
      this.cache.bad = bad;
      this.ui.root.classList.toggle('bad', bad);
    }
  }

  renderResults(rows) {
    const box = this.ui.results;
    if (box.hidden) box.hidden = false;
    const html = rows
      .map((x, i) => {
        const right = x.f ? lapClock(x.f) : x.quit ? 'out' : 'lap ' + Math.min(MX_LAPS, Math.max(1, Math.floor(x.p) + 1)) + '/' + MX_LAPS;
        return `<li class="${x.me ? 'me' : ''}"><span>${x.quit ? '–' : ord(i + 1)} ${x.me ? 'You' : x.name}</span><b>${right}</b></li>`;
      })
      .join('');
    if (this.cache.results !== html) {
      this.cache.results = html;
      this.ui.list.innerHTML = html;
    }
  }
}
