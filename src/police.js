// Police missions: six jobs on every open-water map (not the Gorge), with the
// marine police after you. Start one from the races and jobs list and it
// starts where you are.
//
//   GETAWAY         lose the police and stay hidden
//   HOT DELIVERY    three crates to three drops, one after another
//   SPEED TRAPS     set off five speed cameras flat out, then lose the police
//   SOAK THE SQUAD  hose six police skis with your rooster tail
//   ROADBLOCK RUN   checkpoints across the map, through the gaps in roadblocks
//   MOST WANTED     everything they have, for three minutes
//
// THE HEAT (one to five stars) is what they send:
//   ★          a police jet ski
//   ★★         two skis
//   ★★★        two skis and a patrol boat, and roadblocks across your way
//   ★★★★       three skis, a boat and the helicopter
//   ★★★★★      three skis, two boats, the helicopter, roadblocks all the time
// The skis get quicker with every star: at one star they cannot keep up with
// you flat out, at five they are faster than you are.
//
// BUSTED: a police ski right beside you (or a boat) fills the red bar, slowly
// while you are flat out and fast when you have slowed down, and faster still
// if you have fallen off. Get clear of them and it drains.
//
// LOSING THEM: when none of them can see you (land in the way, or a long way
// off) they go to where they last saw you and search. Stay out of sight until
// the green bar fills and they give up. The helicopter sees over the islands:
// while it has its light on you there is no hiding, but it has to refuel.
//
// SOAKING THEM: put a police ski in your rooster tail and its rider cannot see
// a thing for a few seconds: it drops right back.
//
// A ROADBLOCK is three patrol boats in a line across your way. Go round it,
// or thread one of the two gaps (marked green) for a bonus and to hold up
// the skis behind you.
//
// Only you see the police: it's your job, not the lobby's.

import { waterField } from './routes.js';
import { CopSki, CopBoat, Heli, Beacon, Camera } from './copunits.js';
import { money } from './career.js';
import { CG } from './crazy.js';

export const COP_JOBS = [
  { id: 'getaway', name: 'GETAWAY', stars: 1, pay: 2000, fine: 300, xp: 200, text: 'Lose the police and stay hidden.', radio: 'Dispatch: a NAME just went flat out past the swimmers. All units.', won: 'LOST THEM' },
  { id: 'delivery', name: 'HOT DELIVERY', stars: 2, pay: 4500, fine: 500, xp: 300, text: 'Three drops with the police on your tail.', radio: 'Dispatch: a NAME is running crates of fireworks. Stop it.', won: 'DELIVERED' },
  { id: 'cameras', name: 'SPEED TRAPS', stars: 2, pay: 6000, fine: 600, xp: 350, text: 'Set off five speed cameras, then lose the police.', radio: 'Dispatch: the speed cameras are switched on. Nobody gets past them.', won: 'GOT AWAY WITH IT' },
  { id: 'soak', name: 'SOAK THE SQUAD', stars: 3, pay: 8000, fine: 800, xp: 450, text: 'Hose six police skis with your rooster tail.', radio: 'Dispatch: a NAME is out to soak the squad. Box it in.', won: 'SQUAD SOAKED' },
  { id: 'blockade', name: 'ROADBLOCK RUN', stars: 4, pay: 12000, fine: 1000, xp: 600, text: 'Six checkpoints. Thread the gaps in the roadblocks.', radio: 'Dispatch: roadblocks are going in ahead of that NAME.', won: 'THROUGH THE LOT' },
  { id: 'wanted', name: 'MOST WANTED', stars: 5, pay: 20000, fine: 1500, xp: 900, text: 'Skis, boats, roadblocks, the helicopter. Stay free for 3 minutes.', radio: 'Dispatch: every unit on the water, we want that NAME.', won: 'STAYED FREE' },
];
export const FIRST_BONUS = 1.5; // a mission's first time pays this much more

export const WANTED_S = 180; // MOST WANTED: stay free this long
const SOAKS = 6; // SOAK THE SQUAD: this many
const CAMS = 5; // SPEED TRAPS: this many cameras
const DROPS = 3; // HOT DELIVERY: this many drops
const GATES = 6; // ROADBLOCK RUN: this many checkpoints
const DROP_R = 22;
const GAP_R = 6.2; // half the width of a roadblock's gap that counts
const BLOCK_STEP = 24; // metres between the boats of a roadblock
const SEE = [0, 150, 180, 215, 250, 280]; // how far a police ski can see you, by the heat (a boat: 30 m more)
const BUST_SKI = 7.5, BUST_BOAT = 12.5; // this close: the red bar fills
const MAX_L = 40; // longer than this (the cruise ship) can't run from anyone
const EDGE = 1700;
// what each star sends (index: the heat)
const CREW = [
  { skis: 0, boats: 0 },
  { skis: 1, boats: 0 },
  { skis: 2, boats: 0 },
  { skis: 2, boats: 1, blocks: 34 },
  { skis: 3, boats: 1, blocks: 30, heli: true },
  { skis: 3, boats: 2, blocks: 22, heli: true },
];
const SKI_K = [0, 0.84, 0.9, 0.98, 1.03, 1.07]; // their top speed, as a share of yours
const BOAT_K = [0, 0.7, 0.74, 0.8, 0.86, 0.9];
const EVADE_S = [0, 7, 8, 10, 12, 14]; // out of sight this long: they give up
const BUST_K = [0, 0.8, 0.85, 0.95, 1.05, 1.15];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const far = (d) => (d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m');
const pick = (a) => a[(Math.random() * a.length) | 0];
const COMPASS = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];

export class Police {
  // game; harbour: Harbour City's walls (else null); on: does this map have
  // police jobs
  constructor({ game, harbour, on }) {
    this.g = game;
    this.world = game.world;
    this.waves = game.waves;
    this.scene = game.scene;
    this.H = harbour || null;
    this.traffic = game.traffic;
    this.on = !!on;
    this.state = 'idle';
    this.skis = [];
    this.chasers = []; // the patrol boats that chase
    this.blockers = []; // ...and the three that make a roadblock
    this.boats = []; // (all of them: for the wakes and the mini map)
    this.heli = null;
    this.nav = { n: { x: 0, z: 0 }, clear: (x, z) => this.clear(x, z), grad: (x, z, o) => this.grad(x, z, o) };
    this.drop = null;
    this.near = 1e9;
    this.lkp = { x: 0, z: 0, hx: 1, hz: 0 };
    this.heat = 0;
    this.all = [];
  }

  get busy() {
    return this.state === 'run';
  }

  // something to show (running, or the police heading off afterwards)
  get active() {
    return this.state !== 'idle';
  }

  fits(spec) {
    return (spec.L || 3) <= MAX_L;
  }

  // metres of open water around (x, z): negative on land
  clear(x, z) {
    if (Math.abs(x) > EDGE || Math.abs(z) > EDGE) return -50;
    if (!this.field) this.field = waterField((x, z) => this.world.depthAt(x, z), 1.8);
    let c = this.field(x, z);
    if (this.H) c = Math.min(c, this.H.dist(x, z));
    return c;
  }

  grad(x, z, o) {
    const e = 6;
    const gx = this.clear(x + e, z) - this.clear(x - e, z);
    const gz = this.clear(x, z + e) - this.clear(x, z - e);
    const l = Math.hypot(gx, gz) || 1;
    o.x = gx / l;
    o.z = gz / l;
    return o;
  }

  // the first job builds the police and the map of the water
  ready() {
    if (this.heli) return;
    if (!this.field) this.field = waterField((x, z) => this.world.depthAt(x, z), 1.8);
    for (let i = 0; i < 3; i++) this.skis.push(new CopSki(this.g, i));
    for (let i = 0; i < 2; i++) this.chasers.push(new CopBoat(this.g));
    this.boats = [...this.chasers];
    this.heli = new Heli(this.scene);
    this.beacon = new Beacon(this.scene, 0x3dff7a, DROP_R);
    this.gapMarks = [new Beacon(this.scene, 0x3dff7a, 5), new Beacon(this.scene, 0x3dff7a, 5)];
    this.cams = [];
  }

  // open water about R metres from (x, z), around the direction a (radians,
  // our yaw: (cos a, -sin a)), as near that direction as there is
  spot(x, z, a, R, need = 30) {
    for (let k = 0; k < 40; k++) {
      const da = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.22;
      const rr = R * (1 + ((k % 5) - 2) * 0.08);
      const sx = x + Math.cos(a + da) * rr, sz = z - Math.sin(a + da) * rr;
      if (this.clear(sx, sz) > need) return { x: sx, z: sz, yaw: Math.atan2(-(z - sz), x - sx) };
    }
    return null;
  }

  // is there land (or a quay) between the two? (islands hide you)
  blocked(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.max(4, Math.ceil(d / 12));
    for (let i = 1; i < n; i++) {
      const f = i / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f;
      if (this.world.groundAt(x, z) > 1.2 || (this.H && this.H.dist(x, z) < -1)) return true;
    }
    return false;
  }

  // can this one see you at (x, z)?
  sees(u, x, z) {
    const d = Math.hypot(u.x - x, u.z - z);
    // (once they have lost you they have to get closer to pick you up again)
    if (d > (SEE[this.heat || 1] + (u.type === 'ski' ? 0 : 30)) * (this.mode === 'search' ? 0.7 : 1)) return false;
    if (u.soakT > 0) return d < 30;
    return d < 40 || !this.blocked(u.x, u.z, x, z);
  }

  // every police craft out after you (not the ones holding a roadblock)
  units() {
    const a = this.all;
    a.length = 0;
    for (const s of this.skis) if (s.on) a.push(s);
    for (const b of this.chasers) if (b.on) a.push(b);
    return a;
  }

  // is there open water near (x, z) for a police craft to come in on? (as
  // send() looks for it, all round you)
  room(x, z) {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      if (this.spot(x, z, a, 150) || this.spot(x, z, a, 90, 15)) return true;
    }
    return false;
  }

  noRoom() {
    this.g.showHint('<b>No room for a chase in here.</b> Head out to open water and start the police mission there.', 3.5);
    return false;
  }

  // start a job where you are (p: your physics)
  start(id, p, spec) {
    const job = COP_JOBS.find((j) => j.id === id);
    if (!job || !this.on) return false;
    this.ready();
    // (a canal too narrow to bring a police craft in: no chase to be had there)
    if (!this.room(p.px, p.pz)) return this.noRoom();
    this.clearAll();
    this.job = job;
    this.state = 'run';
    this.t = 0;
    this.heat = 0;
    this.bust = 0;
    this.lost = 0;
    this.seenT = 0;
    this.mode = 'clear'; // 'clear' (nobody after you yet), 'chase', 'search'
    this.result = null;
    this.drop = null;
    this.bonus = 0;
    this.soaked = 0;
    this.threads = 0;
    this.spawnT = 0;
    this.cool = 0;
    this.blockT = 14;
    this.block = null;
    this.heliT = 0;
    this.fuel = 0;
    this.radio = '';
    this.radioT = 0;
    this.chatT = 6;
    this.near = 1e9;
    this.step = 0; // how far through the job (drops made, cameras set off...)
    this.limit = 180;
    this.legT = 0;
    this.top = spec.top || 20;
    this.name = spec.name || 'ski';
    // (a big boat: they sit that much further out from it, and reach that much further)
    this.wide = Math.max(0, (spec.B || 1.2) / 2 - 0.6);
    this.long = Math.max(0, (spec.L || 3) / 2 - 1.7);
    const sp = Math.hypot(p.vx, p.vz);
    this.hx = sp > 2 ? p.vx / sp : Math.cos(p.yaw);
    this.hz = sp > 2 ? p.vz / sp : -Math.sin(p.yaw);
    const g = this.g;
    let how = '';
    if (id === 'getaway') {
      this.setHeat(1, true);
      this.spawnT = 0;
      how = 'Get out of their sight (behind an island, or a long way off) and stay hidden until the <b>green bar</b> fills.';
    } else if (id === 'delivery') {
      this.nextDrop(p, spec);
      this.spawnT = 6;
      this.setHeat(1, true);
      how = 'Three drops, one after another: follow the arrow to each <b>green light</b>.';
    } else if (id === 'cameras') {
      this.need = Math.max(9, this.top * 0.6);
      this.placeCams(p);
      this.limit = 300;
      how = 'Go past each <b>yellow camera</b> at over <b>' + Math.round(this.need * 3.6) + ' km/h</b> to set it off (they are on the mini map). Every flash brings more police. Then lose them.';
    } else if (id === 'soak') {
      this.setHeat(3, true);
      this.limit = 240;
      how = 'Get a police ski right behind you and hose it with your <b>rooster tail</b>. Six soakings wins it.';
    } else if (id === 'blockade') {
      this.route(p, spec);
      // (hemmed in: not one checkpoint could be laid from here)
      if (!this.gates.length) {
        this.state = 'idle';
        this.clearAll();
        return this.noRoom();
      }
      this.setHeat(3, true);
      this.spawnT = 4;
      how = 'Follow the arrow through every checkpoint. At a <b>roadblock</b>, ride through a <b>green gap</b>: going round does not count.';
    } else {
      this.setHeat(3, true);
      this.limit = WANTED_S + 1;
      how = 'Stay free for 3 minutes. The heat climbs: more skis, patrol boats, roadblocks and the helicopter.';
    }
    g.banner(job.name, 1.8);
    g.showHint('<b>POLICE!</b> ' + how + ' Let one sit beside you (worse if you slow down) and you are <b>BUSTED</b>.', 7.5);
    g.input.rumble(0.4, 0.6, 200);
    this.say(job.radio.replace('NAME', this.name), 6);
    return true;
  }

  heading() {
    return COMPASS[Math.round((Math.atan2(-this.hz, this.hx) / (Math.PI * 2)) * 8 + 8) % 8];
  }

  // a line on the police radio (shown under the job)
  say(text, secs = 4.5) {
    this.radio = text;
    this.radioT = secs;
  }

  setHeat(n, quiet) {
    n = clamp(n, 0, 5);
    if (n === this.heat) return;
    const up = n > this.heat;
    this.heat = n;
    if (quiet || !up) return;
    const g = this.g;
    g.banner('★'.repeat(n), 1.4);
    const C = CREW[n];
    g.showHint('<b>' + '★'.repeat(n) + ' HEAT</b>: ' + (n === 2 ? 'another police ski is coming.' : n === 3 ? 'a patrol boat is coming, and they will block your way.' : n === 4 ? 'the helicopter is up, and the skis are as quick as you are.' : n === 5 ? 'everything they have. The skis are quicker than you now.' : 'the police are after you.'), 3);
    if (C.heli && !this.heli.on) this.heliT = Math.min(this.heliT, 2);
    g.input.rumble(0.3, 0.5, 160);
  }

  // what the heat sends (a job can have its own ideas)
  crew() {
    const C = CREW[this.heat];
    if (this.job.id === 'soak') return (this._soakC = this._soakC || { skis: 3, boats: 0 });
    if (this.job.id === 'delivery' && this.step >= 2) return (this._lastC = this._lastC || { skis: 2, boats: 1 });
    if (this.job.id === 'blockade') return (this._blockC = this._blockC || {}), Object.assign(this._blockC, C, { blocks: 0 });
    return C;
  }

  // a police craft (if there's a free one) about R metres away from you
  send(list, p, a, R, spec, v) {
    const u = list.find((q) => !q.on);
    if (!u) return null;
    const s = this.spot(p.px, p.pz, a, R) || this.spot(p.px, p.pz, a + Math.PI, R) || this.spot(p.px, p.pz, a, R * 0.6, 15);
    if (!s) return null;
    u.place(s.x, s.z, s.yaw, v ?? this.vmax(u, spec, R) * 0.8);
    u.lookT = 0;
    u.soakN = 0;
    u.sx = undefined; // (nowhere to search yet)
    return u;
  }

  // their top speed: a share of yours that goes up with the heat. A long way
  // back they find a little more, so a chase stays a chase.
  vmax(u, spec, d0) {
    const ski = u.type === 'ski';
    const k = (ski ? SKI_K : BOAT_K)[this.heat] || (ski ? 0.86 : 0.7);
    // (SOAK THE SQUAD: they have to come to you, so they are a touch quicker than you)
    if (ski && this.job && this.job.id === 'soak') return clamp((spec.top || 20) * 1.05, 11, 78);
    // (three stars and up: a long way back they find a little more, so a chase
    // stays a chase. Under that, flat out in a straight line does get you away
    // in the end: some maps have no islands to hide behind.)
    const catchUp = this.mode !== 'chase' || this.heat < 3 ? 1 : d0 > 130 ? 1.1 : d0 > 45 ? 1.07 : 1;
    return clamp((spec.top || 20) * k * catchUp, ski ? 11 : 10, ski ? 78 : 66);
  }

  clearAll() {
    for (const s of this.skis) s.off();
    for (const b of this.boats) b.off();
    if (this.heli) this.heli.off();
    if (this.beacon) this.beacon.hide();
    if (this.gapMarks) for (const m of this.gapMarks) m.hide();
    if (this.cams) for (const c of this.cams) c.off();
    this.block = null;
    this.drop = null;
  }

  // called off (a teleport, the garage, a new craft): everything goes now
  cancel(reason = 'quiet') {
    if (this.state === 'idle') return;
    const was = this.state === 'run';
    this.state = 'idle';
    this.clearAll();
    if (was) {
      const why = { teleport: 'Police mission off: you teleported away.', swap: 'Police mission off: you changed craft.', menu: 'Police mission off.' }[reason];
      if (why) this.g.showHint(why, 2.6);
    }
  }

  finish(why) {
    const g = this.g, job = this.job;
    this.state = 'end';
    this.endT = 0;
    this.result = { why, job, t: this.t };
    for (const u of this.units()) u.mode = why === 'busted' ? 'hold' : 'leave';
    if (this.heli.on) this.heli.leaving = true;
    this.beacon.hide();
    for (const m of this.gapMarks) m.hide();
    for (const c of this.cams) c.off();
    this.drop = null;
    if (why === 'won') {
      const m = g.mapMult();
      const first = !g.career.copDone(job.id);
      const extra = Math.round(this.bonus * m);
      const pay = Math.round(job.pay * (first ? FIRST_BONUS : 1) * m) + extra;
      g.career.earn(pay, 'j');
      const best = g.career.finishCop(job.id, this.t);
      g.banner(job.won, 2.4);
      const head = job.won.charAt(0) + job.won.slice(1).toLowerCase();
      g.toast(job.name, head + ' in ' + clock(this.t) + (first ? ' · first time: pays ' + FIRST_BONUS + '×' : best ? ' · new best!' : '') + (extra ? ' · bonuses ' + money(extra) : ''), pay);
      g.gainXp(job.xp);
      g.masteryXp(Math.round(job.xp / 2));
      g.audio.chime('lesson');
      g.missionEvent('cops', g.career.copCount());
      if (job.id === 'wanted') g.missionEvent('wanted', 1);
      CG.happy();
    } else if (why === 'busted') {
      const fine = g.career.fine(Math.round(job.fine * g.mapMult()));
      g.banner('BUSTED', 2.4);
      g.toast('BUSTED', job.name + (fine ? ': fined ' + money(fine) : ': let off with a warning this time'), 0);
      g.audio.chime('fail');
      g.input.rumble(0.6, 0.6, 300);
      this.say('Unit ' + (1 + ((Math.random() * 3) | 0)) + ': suspect in custody.', 6);
    } else {
      g.banner('TIME UP', 2);
      g.showHint({ delivery: 'Too slow: the party started without the fireworks.', cameras: 'Too slow: the cameras have been switched off.', soak: 'Out of time: the squad stayed dry.', blockade: 'Too slow: they have closed the last gap.' }[job.id] || 'They kept you in sight too long. Try it again (' + g.jobsKey() + ').', 3.2);
      g.audio.chime('fail');
    }
  }

  // ------------------------------------------------------------ the jobs
  // HOT DELIVERY: the next drop, open water 500 to 800 m on
  nextDrop(p, spec) {
    let best = null;
    const from = this.drop || { x: p.px, z: p.pz };
    for (let k = 0; k < 60; k++) {
      const a = Math.random() * Math.PI * 2, R = 520 + Math.random() * 300;
      const x = from.x + Math.cos(a) * R, z = from.z - Math.sin(a) * R;
      const c = this.clear(x, z);
      if (c > 40 && (!best || c > best.c)) best = { x, z, c };
      if (best && best.c > 90) break;
    }
    if (!best) best = this.spot(p.px, p.pz, Math.random() * 6.28, 500, 25) || { x: p.px + 400, z: p.pz };
    this.drop = { x: best.x, z: best.z };
    this.dropD = Math.hypot(best.x - p.px, best.z - p.pz);
    this.legT = this.dropD / Math.max(8, spec.top * 0.5) + 40;
    this.beacon.show(best.x, best.z, DROP_R);
  }

  // SPEED TRAPS: five cameras in a loose ring around where you start
  placeCams(p) {
    while (this.cams.length < CAMS) this.cams.push(new Camera(this.scene));
    const a0 = Math.random() * Math.PI * 2;
    for (let i = 0; i < CAMS; i++) {
      const a = a0 + (i / CAMS) * Math.PI * 2;
      const s = this.spot(p.px, p.pz, a, 300 + Math.random() * 160, 35) || this.spot(p.px, p.pz, a, 200, 18) || { x: p.px + Math.cos(a) * 150, z: p.pz - Math.sin(a) * 150 };
      this.cams[i].place(s.x, s.z, 16);
    }
  }

  // ROADBLOCK RUN: six checkpoints off across the map, each 420 to 560 m on
  // from the last, keeping to open water. Every other one is a roadblock.
  route(p, spec) {
    const R = [];
    let x = p.px, z = p.pz, h = Math.atan2(-this.hz, this.hx);
    let total = 0;
    for (let i = 0; i < GATES; i++) {
      let best = null;
      for (let k = 0; k < 28; k++) {
        // (carry on roughly the way you are going, up to 45 degrees off it, so
        // the arrow never swings round behind you at a checkpoint; up to 90
        // only where there is no open water ahead)
        if (k === 14 && best) break;
        const a = h + (Math.random() - 0.5) * (k < 14 ? 1.5 : 3.1), d = 420 + Math.random() * 140;
        const cx = x + Math.cos(a) * d, cz = z - Math.sin(a) * d;
        const c = this.clear(cx, cz);
        if (c < 45 || this.blocked(x, z, cx, cz)) continue;
        // (not back the way it came, and not on top of an earlier one)
        if (R.some((q) => Math.hypot(q.x - cx, q.z - cz) < 300)) continue;
        if (!best || c > best.c) best = { x: cx, z: cz, c, a };
        if (best.c > 100) break;
      }
      if (!best) {
        const s = this.spot(x, z, h + 1.2, 430, 30) || this.spot(x, z, h - 1.2, 430, 20);
        if (!s) break;
        best = { x: s.x, z: s.z, a: Math.atan2(-(s.z - z), s.x - x) };
      }
      total += Math.hypot(best.x - x, best.z - z);
      R.push({ x: best.x, z: best.z, fx: Math.cos(best.a), fz: -Math.sin(best.a), block: i % 2 === 1 });
      x = best.x;
      z = best.z;
      h = best.a;
    }
    this.gates = R;
    this.limit = Math.round(total / Math.max(8, spec.top * 0.5) + 60);
    this.gate(0);
  }

  // show checkpoint i (and its roadblock, if it has one)
  gate(i) {
    const G = this.gates[i];
    if (!G) return;
    if (G.block) {
      const side = Math.random() < 0.5 ? 1 : -1;
      // (the line is set so that one of its gaps is the checkpoint)
      const lx = -G.fz, lz = G.fx;
      const ok = this.setBlock(G.x - lx * side * (BLOCK_STEP / 2), G.z - lz * side * (BLOCK_STEP / 2), G.fx, G.fz, true);
      G.block = ok;
      // (its other gap counts too: how far along the line that one is)
      G.other = -side * BLOCK_STEP;
      if (ok) this.gapMarks[0].show(G.x + lx * G.other, G.z + lz * G.other, 5);
      if (ok) this.say('Roadblock set ' + far(Math.hypot(G.x - this.g.phys.px, G.z - this.g.phys.pz)) + ' ahead of the suspect.');
    }
    this.drop = { x: G.x, z: G.z };
    // (how far it is, from the first frame: the card must not show the last one's 0 m)
    this.dropD = Math.hypot(G.x - this.g.phys.px, G.z - this.g.phys.pz);
    this.dropR = G.block ? GAP_R : DROP_R;
    this.beacon.show(G.x, G.z, G.block ? GAP_R : DROP_R);
  }

  // the job's own rules, every frame: true when it has just ended
  script(dt, p, spec, riding, sp) {
    const id = this.job.id, g = this.g;
    if (id === 'getaway') {
      if (this.t > 30) this.setHeat(2);
    } else if (id === 'delivery') {
      this.legT -= dt;
      const dd = Math.hypot(this.drop.x - p.px, this.drop.z - p.pz);
      this.dropD = dd;
      if (dd < DROP_R && riding) {
        this.step++;
        g.audio.chime('step');
        if (this.step >= DROPS) return this.finish('won'), true;
        this.nextDrop(p, spec);
        this.setHeat(2);
        g.banner('DROP ' + this.step + ' OF ' + DROPS, 1.4);
        this.say('Dispatch: the suspect has made a drop. Heading ' + this.heading() + '.');
      }
      if (this.legT <= 0) return this.finish('timeup'), true;
    } else if (id === 'cameras') {
      if (this.step < CAMS) {
        for (const c of this.cams) {
          if (!c.on || c.done) continue;
          const d = Math.hypot(c.x - p.px, c.z - p.pz);
          if (d > c.r || !riding) {
            c.slowT = 0;
            continue;
          }
          if (sp >= this.need) {
            c.flash();
            this.step++;
            this.bonus += 100;
            g.audio.chime('step');
            g.cam.shake = Math.max(g.cam.shake, 0.35);
            g.banner('FLASH! ' + this.step + ' OF ' + CAMS, 1.3);
            this.say('Camera ' + this.step + ': ' + Math.round(sp * 3.6) + ' km/h. All units, that\'s our ' + this.name + '.');
            this.setHeat(this.step >= 3 ? 2 : 1);
            if (this.step >= CAMS) {
              this.lost = 0;
              g.showHint('<b>All five!</b> Now lose the police: out of their sight until the green bar fills.', 4);
            }
          } else if (!c.slowT) {
            c.slowT = 1;
            g.showHint('Too slow for the camera: it wants over <b>' + Math.round(this.need * 3.6) + ' km/h</b>. Go round and hit it flat out.', 2.6);
          }
        }
      }
    } else if (id === 'soak') {
      if (this.soaked >= SOAKS) return this.finish('won'), true;
    } else if (id === 'blockade') {
      const G = this.gates[this.step];
      const dx = p.px - G.x, dz = p.pz - G.z;
      this.dropD = Math.hypot(dx, dz);
      // through it: inside its ring. A roadblock: over its line, either way,
      // in either of its two gaps
      const s = dx * G.fx + dz * G.fz;
      let hit = false;
      if (!G.block) hit = this.dropD < DROP_R;
      else if (G.s !== undefined && (G.s < 0) !== (s < 0)) {
        const l = -dx * G.fz + dz * G.fx;
        hit = Math.abs(l) < GAP_R + 0.6 || Math.abs(l - G.other) < GAP_R + 0.6;
        // (round the end of it: the arrow now points back, so say why)
        if (!hit && riding && Math.abs(l - G.other / 2) < 170) {
          g.banner('MISSED THE GAP', 1.6);
          g.showHint('<b>Round the roadblock does not count.</b> Turn back and ride through a <b>green gap</b>, from either side.', 4);
          g.audio.chime('fail');
        }
      }
      G.s = s;
      if (hit && riding) {
        const B = G.block && this.block;
        this.step++;
        g.audio.chime('step');
        if (B && !B.passed) {
          // (the roadblock is done with: it goes in a moment, and that was a gap threaded)
          B.passed = true;
          B.passT = B.t;
          this.threaded(p);
        }
        if (this.step >= this.gates.length) return this.finish('won'), true;
        if (!B) g.banner('CHECKPOINT ' + this.step + ' OF ' + this.gates.length, 1.2);
        if (this.step === 4) this.setHeat(4);
        this.gate(this.step);
      }
    } else if (id === 'wanted') {
      if (this.t > 45) this.setHeat(4);
      if (this.t > 110) this.setHeat(5);
      if (this.t >= WANTED_S) return this.finish('won'), true;
    }
    if (this.t >= this.limit) return this.finish('timeup'), true;
    return false;
  }

  // ---------------------------------------------------------- the police
  // send out what the heat calls for, one at a time
  staff(dt, p, spec) {
    const C = this.crew();
    if (this.cool > 0) {
      this.cool -= dt;
      return;
    }
    this.spawnT -= dt;
    const fwd = Math.atan2(-this.hz, this.hx);
    if (this.spawnT <= 0) {
      let nS = 0, nB = 0;
      for (const s of this.skis) if (s.on) nS++;
      for (const b of this.chasers) if (b.on) nB++;
      if (nS < (C.skis || 0)) {
        // a ski: from behind you, a little to one side
        const u = this.send(this.skis, p, fwd + Math.PI + (nS % 2 ? 1 : -1) * (0.35 + Math.random() * 0.5), Math.min(170 + Math.random() * 50, SEE[this.heat || 1] - 25), spec);
        this.spawnT = u ? 2.5 : 1;
        if (u && this.t > 4) this.say(pick(['Unit ' + (u.i + 1) + ' joining the pursuit.', 'Unit ' + (u.i + 1) + ': I have eyes on the ' + this.name + '.', 'Dispatch: unit ' + (u.i + 1) + ' is on the way.']));
      } else if (nB < (C.boats || 0)) {
        // a boat: from out ahead of you, to cut you off
        const u = this.send(this.chasers, p, fwd + (Math.random() < 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.4), 300 + Math.random() * 60, spec);
        this.spawnT = u ? 3 : 1;
        if (u) this.say(pick(['Patrol boat moving to cut the suspect off.', 'Patrol boat: we will head it off.']));
      } else this.spawnT = 0.5;
    }
    // the helicopter: on station until its fuel runs low, then away and back
    const H = this.heli;
    if (C.heli) {
      if (!H.on) {
        this.heliT -= dt;
        if (this.heliT <= 0) {
          const h = this.spot(p.px, p.pz, fwd + Math.PI, 260, -999) || { x: p.px - 200, z: p.pz };
          H.place(h.x, h.z, Math.atan2(-(p.pz - h.z), p.px - h.x));
          this.fuel = 42;
          this.g.banner('HELICOPTER', 1.6);
          this.g.showHint('<b>POLICE HELICOPTER</b>: while its light is on you, you cannot hide. It has to go and refuel now and then.', 3.6);
          this.say('Air one on station. We have the ' + this.name + ' in the light.');
        }
      } else if (!H.leaving) {
        this.fuel -= dt;
        if (this.fuel <= 0) {
          H.leaving = true;
          this.heliT = 26;
          this.heliGone = 0;
          this.g.showHint('<b>The helicopter is off to refuel.</b> Now is the time to get out of sight.', 3.2);
          this.say('Air one: low on fuel, breaking off. Back in half a minute.');
        }
      } else {
        this.heliGone += dt;
        this.heliT -= dt;
        if (this.heliGone > 14) H.off();
      }
    }
  }

  // who can see you? (each looks five times a second)
  look(dt, p) {
    let any = false, n = 0;
    for (const u of this.units()) {
      n++;
      u.lookT -= dt;
      if (u.lookT <= 0) {
        u.lookT = 0.2;
        u.seen = this.sees(u, p.px, p.pz);
      }
      any = any || u.seen;
    }
    if (this.heli.on && this.heli.over) any = true;
    // (out past the edge of the map nobody can follow, so nobody loses you there)
    if (n && (Math.abs(p.px) > EDGE + 60 || Math.abs(p.pz) > EDGE + 60)) {
      any = true;
      if (!this.toldEdge) {
        this.toldEdge = true;
        this.g.showHint('<b>Too far out to sea.</b> The coastguard radar has you out here: you can only lose the police inside the map.', 4);
        this.say('Coastguard radar has the suspect out to sea. Hold at the edge.');
      }
    }
    const was = this.mode;
    if (!n && !any) {
      this.mode = 'clear';
      this.seenT = 0;
      return;
    }
    if (any) {
      this.seenT = 0;
      this.lkp.x = p.px;
      this.lkp.z = p.pz;
      this.lkp.hx = this.hx;
      this.lkp.hz = this.hz;
    } else this.seenT += dt;
    this.mode = this.seenT < 1 ? 'chase' : 'search';
    if (this.mode === 'search' && was !== 'search') {
      let first = true;
      for (const u of this.units()) {
        this.searchSpot(u, first);
        first = false;
      }
      this.say(pick(['Lost visual on the suspect. Search the area.', 'Where did it go? All units, spread out.', 'No visual. Last seen heading ' + this.heading() + '.']));
    } else if (this.mode === 'chase' && was === 'search') {
      this.say(pick(['Got it! Suspect in sight, heading ' + this.heading() + '.', 'There! All units on me.', 'Visual on the ' + this.name + '.']));
      if (this.lost > 2) this.g.showHint('<b>They have seen you!</b>', 1.6);
    }
  }

  // somewhere to look: the first goes where you were heading when they lost
  // you, the rest search round about
  searchSpot(u, first) {
    const L = this.lkp;
    u.sx = L.x;
    u.sz = L.z;
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * 6.283, r = first ? 20 + Math.random() * 50 : 50 + Math.random() * 170;
      const x = L.x + (first ? L.hx * 90 : 0) + Math.cos(a) * r, z = L.z + (first ? L.hz * 90 : 0) + Math.sin(a) * r;
      if (this.clear(x, z) > 12) {
        u.sx = x;
        u.sz = z;
        break;
      }
    }
    u.huntT = 5 + Math.random() * 3;
  }

  // drive them: after you, or searching where they lost you
  chase(dt, p, spec, sp) {
    const hx = this.hx, hz = this.hz;
    const grip = 11 + this.heat;
    let near = 1e9, nearU = null, k = 0;
    const list = this.units();
    for (const u of list) {
      const d0 = Math.hypot(u.x - p.px, u.z - p.pz);
      if (d0 < near) {
        near = d0;
        nearU = u;
      }
      const ski = u.type === 'ski';
      const vm = this.vmax(u, spec, d0);
      if (this.mode === 'search') {
        // (one that turned up after they lost you: it joins the search)
        if (u.sx === undefined) this.searchSpot(u, false);
        u.huntT -= dt;
        const d = u.drive(dt, u.sx, u.sz, vm * 0.75, this.nav, list, undefined, grip);
        if (d < 25 || u.huntT <= 0) this.searchSpot(u, false);
      } else {
        const lead = clamp(d0 / Math.max(10, u.v + 4), 0, 2.2);
        let tx = p.px + p.vx * lead, tz = p.pz + p.vz * lead;
        if (ski) {
          // (which side of you it is on, and how far behind your stern)
          const own = (u.x - p.px) * -hz + (u.z - p.pz) * hx > 0 ? 1 : -1;
          const astern = -((u.x - p.px) * hx + (u.z - p.pz) * hz);
          if (d0 > 34) {
            // the first comes up one side of your wake (never straight up
            // your rooster tail), the others wider out to each side (and one
            // ahead), so turning away from one runs you into another
            const side = k === 1 ? 16 : k === 2 ? -16 : d0 < 110 ? own * 9 : 0;
            const ahead = k === 2 ? 30 : 0;
            tx += -hz * side + hx * ahead;
            tz += hx * side + hz * ahead;
          } else {
            // close in: up alongside you, on whichever side it's on (wide of
            // your spray until it is level with you)
            const off = (astern > 5 + this.long ? 8.5 : 4.6) + this.wide;
            tx = p.px + -hz * own * off + hx * 3;
            tz = p.pz + hx * own * off + hz * 3;
          }
          u.drive(dt, tx, tz, vm, this.nav, list, sp, grip);
        } else {
          // a patrol boat: for a spot ahead of you, then across your bow
          if (d0 > 55) {
            tx += hx * 55;
            tz += hz * 55;
          } else {
            const s = (u.x - p.px) * -hz + (u.z - p.pz) * hx > 0 ? 1 : -1;
            tx += -hz * s * (7 + this.wide) + hx * (4 + this.long);
            tz += hx * s * (7 + this.wide) + hz * (4 + this.long);
          }
          u.drive(dt, tx, tz, vm, this.nav, list, sp);
        }
        // stuck, or hopelessly far behind: brought back in somewhere else
        if ((u.stuck > 5 && d0 > 120) || d0 > 700) {
          const s = this.spot(p.px, p.pz, Math.atan2(-hz, hx) + (k % 2 ? 1.2 : -1.2) + (ski ? Math.PI : 0), ski ? 220 : 320);
          if (s) {
            u.place(s.x, s.z, s.yaw, vm * 0.8);
            u.lookT = 0;
          }
        }
      }
      k++;
    }
    this.near = near;
    this.nearU = nearU;
  }

  // a roadblock across (fx, fz) at (x, z): three boats in a line, two gaps.
  // keep: it stays until you are through it (a checkpoint)
  setBlock(x, z, fx, fz, keep) {
    const lx = -fz, lz = fx;
    if (this.clear(x, z) < 22 || this.clear(x + lx * 30, z + lz * 30) < 6 || this.clear(x - lx * 30, z - lz * 30) < 6) return false;
    while (this.blockers.length < 3) {
      const b = new CopBoat(this.g);
      this.blockers.push(b);
      this.boats.push(b);
    }
    const yaw = Math.atan2(-lz, lx);
    this.blockers.forEach((b, i) => {
      const o = (i - 1) * BLOCK_STEP;
      b.place(x + lx * o + fx * 45, z + lz * o + fz * 45, yaw, 0);
      b.block = { x: x + lx * o, z: z + lz * o, yaw: i === 1 ? yaw + Math.PI : yaw };
    });
    this.block = { x, z, fx, fz, lx, lz, t: 0, s: undefined, keep: !!keep, passed: false, gaps: [-BLOCK_STEP / 2, BLOCK_STEP / 2] };
    if (!keep) this.gapMarks.forEach((m, i) => m.show(x + lx * this.block.gaps[i], z + lz * this.block.gaps[i], 5));
    return true;
  }

  dropBlock() {
    for (const b of this.blockers) b.off();
    for (const m of this.gapMarks) m.hide();
    this.block = null;
  }

  // the roadblocks: set ahead of you now and then, and what going through
  // one is worth
  blocks(dt, p, spec, sp) {
    const B = this.block;
    const C = this.crew();
    if (!B) {
      if (!C.blocks || this.cool > 0 || this.mode !== 'chase') return;
      this.blockT -= dt;
      if (this.blockT > 0 || sp < 9) return;
      const D = clamp(sp * 9, 230, 420);
      if (this.setBlock(p.px + this.hx * D, p.pz + this.hz * D, this.hx, this.hz, false)) {
        this.blockT = C.blocks * (0.8 + Math.random() * 0.4);
        this.g.banner('ROADBLOCK AHEAD', 1.5);
        if (!this.toldBlock) {
          this.toldBlock = true;
          this.g.showHint('<b>ROADBLOCK</b>: go round it, or thread a <b>green gap</b> between the boats for a bonus.', 3.4);
        }
        this.say('Roadblock set, ' + far(D) + ' ahead of the suspect.');
      } else this.blockT = 3;
      return;
    }
    B.t += dt;
    for (const b of this.blockers) if (b.on && b.block) b.hold(dt, b.block.x, b.block.z, b.block.yaw);
    const dx = p.px - B.x, dz = p.pz - B.z;
    const s = dx * B.fx + dz * B.fz, l = dx * B.lx + dz * B.lz;
    // (a checkpoint's roadblock stays until you are through the checkpoint:
    // the job's own rules see to that)
    if (!B.keep && !B.passed && B.s !== undefined && B.s < 0 && s >= 0) {
      B.passed = true;
      B.passT = B.t;
      if (Math.abs(l) < BLOCK_STEP * 1.5 + 6 && B.gaps.some((o) => Math.abs(l - o) < GAP_R + 0.6)) this.threaded(p);
    }
    B.s = s;
    const gone = Math.hypot(dx, dz) > 750;
    if (B.keep ? (B.passed && B.t - B.passT > 4) || this.job.id !== 'blockade' : gone || B.t > 45 || (B.passed && B.t - B.passT > 4)) this.dropBlock();
  }

  // through the gap: a bonus, and the skis behind you have to back off
  threaded(p) {
    const g = this.g;
    this.threads++;
    this.bonus += 500;
    this.bust = Math.max(0, this.bust - 0.5);
    for (const u of this.units()) if (u.type === 'ski' && Math.hypot(u.x - p.px, u.z - p.pz) < 90) u.v *= 0.4;
    g.banner('THREADED IT!', 1.4);
    g.tricks.award('THREADED THE ROADBLOCK', 1200, 'trick', {});
    g.audio.chime('step');
    g.input.rumble(0.4, 0.4, 140);
    this.say(pick(['It went straight through the gap!', 'Roadblock: it threaded us. Unbelievable.']));
  }

  // your rooster tail: a police ski right behind your stern gets a face full
  soaks(dt, p, spec, riding, sp) {
    if (!riding || sp < 7 || p.ctrl.throttle < 0.5 || p.tele.airborne) return;
    const fx = p.fhx, fz = p.fhz;
    const sx = p.px - fx * (spec.L || 3) * 0.5, sz = p.pz - fz * (spec.L || 3) * 0.5;
    const reach = 13 + Math.min(8, sp * 0.2);
    for (const u of this.skis) {
      if (!u.on) continue;
      const rx = u.x - sx, rz = u.z - sz;
      const along = -(rx * fx + rz * fz), lat = Math.abs(-rx * fz + rz * fx);
      if (along > 1 && along < reach && lat < 1.4 + along * 0.22) {
        u.soakN = (u.soakN || 0) + dt;
        if (u.soakN > 0.22 && u.soak()) this.soakedOne(u, p);
      } else u.soakN = 0;
    }
  }

  soakedOne(u, p) {
    const g = this.g;
    this.soaked++;
    this.bonus += 150;
    this.bust = Math.max(0, this.bust - 0.3);
    g.splashAt(u.x, u.y + 0.9, u.z, 1, { x: p.vx, z: p.vz });
    g.tricks.award('SOAKED THE POLICE', 500, 'trick', {});
    g.audio.chime('step');
    const soakJob = this.job.id === 'soak';
    g.banner(soakJob ? 'SOAKED! ' + Math.min(this.soaked, SOAKS) + ' OF ' + SOAKS : 'SOAKED!', 1.2);
    this.say(pick(['Unit ' + (u.i + 1) + ': I can\'t see a thing!', 'Unit ' + (u.i + 1) + ': it hosed me! Backing off.', 'Unit ' + (u.i + 1) + ': spray in my eyes. Dropping back.']));
    if (!this.toldSoak && !soakJob) {
      this.toldSoak = true;
      g.showHint('<b>SOAKED!</b> A police ski caught in your rooster tail drops right back. Each one is a bonus.', 3);
    }
  }

  // the red bar: one of them right beside you
  busting(dt, p, spec, riding, sp) {
    // (cornered: sitting still where they can see you but cannot get
    // alongside, in among the moored boats say. That is no hiding place.)
    let n = 0, cornered = false;
    for (const u of this.units()) {
      if (u.soakT > 0 || u.stunT > 0) continue;
      const d = Math.hypot(u.x - p.px, u.z - p.pz);
      if (riding ? d < (u.type === 'ski' ? BUST_SKI : BUST_BOAT) + this.wide + this.long * 0.6 : d < 45) n++;
      else if (d < 42 && u.seen && sp < 4.5) cornered = true;
    }
    if (n) {
      const sf = clamp(sp / Math.max(8, spec.top * 0.6), 0, 1);
      this.bust += (riding ? 0.85 - 0.72 * sf : 0.9) * (1 + 0.3 * (n - 1)) * BUST_K[this.heat || 1] * dt;
      this.rumT = (this.rumT || 0) - dt;
      if (this.rumT <= 0) {
        this.rumT = 0.45;
        this.g.input.rumble(0.25, 0.25, 90);
      }
      if (!this.toldBust && this.bust > 0.25) {
        this.toldBust = true;
        this.g.showHint('<b>They are right on you!</b> Turn hard, keep your speed up, or soak them with your spray.', 2.8);
      }
    } else if (cornered) {
      this.bust += 0.24 * BUST_K[this.heat || 1] * dt;
      if (!this.toldCorner && this.bust > 0.2) {
        this.toldCorner = true;
        this.g.showHint('<b>They have you cornered!</b> Sitting still is no hiding place: get moving.', 2.8);
      }
    } else this.bust = Math.max(0, this.bust - dt * 0.3);
    this.beside = n;
    if (this.bust >= 1) {
      this.bust = 1;
      this.finish('busted');
    }
  }

  // the green bar: out of their sight for long enough and they give up
  evading(dt) {
    const need = EVADE_S[this.heat || 1];
    if (this.mode === 'search') this.lost += dt;
    else this.lost = Math.max(0, this.lost - dt * 2.5);
    if (this.lost < need) return;
    const id = this.job.id;
    if (id === 'getaway' || (id === 'cameras' && this.step >= CAMS)) return this.finish('won');
    // (any other job: they are shaken off, and more come looking)
    for (const u of this.units()) u.off();
    if (this.heli.on && !this.heli.leaving) {
      this.heli.leaving = true;
      this.heliGone = 0;
      this.heliT = 20;
    }
    this.lost = 0;
    this.mode = 'clear';
    this.cool = 8;
    this.spawnT = 0;
    this.bust = 0;
    this.bonus += 300;
    this.g.banner('SHOOK THEM OFF', 1.6);
    this.g.showHint('<b>You lost them</b>, for now. More police are on the way.', 2.8);
    this.say('All units: we have lost the suspect. Dispatch, send more.');
  }

  // dt, time; p: your physics; spec: your craft; riding: on it and free to
  // go (not wiped out, not on foot); night: 0 to 1
  update(dt, time, p, spec, riding, night) {
    if (this.state === 'idle') return;
    const g = this.g;
    const cam = g.camera.position;
    const you = this._you || (this._you = {});
    you.x = p.px;
    you.z = p.pz;
    you.vx = p.vx;
    you.vz = p.vz;
    const sp = Math.hypot(p.vx, p.vz);
    if (sp > 2) {
      this.hx = p.vx / sp;
      this.hz = p.vz / sp;
    } else {
      this.hx = Math.cos(p.yaw);
      this.hz = -Math.sin(p.yaw);
    }
    if (this.radioT > 0) this.radioT -= dt;
    // (belt and braces: a police craft that has lost its place is taken off the
    // water, so that running into it can never put you nowhere)
    for (const s of this.skis) if (s.on && !(Number.isFinite(s.x) && Number.isFinite(s.z) && Number.isFinite(s.v))) s.off();
    for (const b of this.boats) if (b.on && !(Number.isFinite(b.x) && Number.isFinite(b.z) && Number.isFinite(b.v))) b.off();
    if (this.state === 'run') {
      this.t += dt;
      if (!this.script(dt, p, spec, riding, sp)) {
        this.staff(dt, p, spec);
        this.look(dt, p);
        this.chase(dt, p, spec, sp);
        this.blocks(dt, p, spec, sp);
        this.soaks(dt, p, spec, riding, sp);
        this.evading(dt);
        if (this.state === 'run') this.busting(dt, p, spec, riding, sp);
        // (the radio, when nothing else is being said)
        this.chatT -= dt;
        if (this.chatT <= 0 && this.radioT <= 0 && this.state === 'run') {
          this.chatT = 9 + Math.random() * 6;
          if (this.mode === 'chase') this.say(pick([sp < 3 ? 'The suspect has stopped. Move in.' : 'Suspect heading ' + this.heading() + ' at ' + Math.round(sp * 3.6) + ' km/h.', 'Stay on it. Do not lose that ' + this.name + '.', 'Dispatch: ' + '★'.repeat(this.heat) + ' pursuit, heading ' + this.heading() + '.', 'Get alongside and box it in.']));
        }
      }
    } else {
      // afterwards: they head off (or sit by you if they caught you), then go
      this.endT += dt;
      let near = 1e9;
      const list = this.units();
      for (const u of list) {
        const d0 = Math.hypot(u.x - p.px, u.z - p.pz);
        if (d0 < near) near = d0;
        if (u.mode === 'hold' && this.endT > 4) u.mode = 'leave';
        if (u.mode === 'hold') {
          const s = (u.x - p.px) * Math.sin(p.yaw) + (u.z - p.pz) * Math.cos(p.yaw) > 0 ? 1 : -1;
          const off = u.type === 'ski' ? 4.5 : 7;
          u.drive(dt, p.px + Math.sin(p.yaw) * s * off, p.pz + Math.cos(p.yaw) * s * off, 6, this.nav, list, 0);
        } else {
          u.leaveT += dt;
          const a = Math.atan2(-(u.z - p.pz), u.x - p.px);
          u.drive(dt, u.x + Math.cos(a) * 200, u.z - Math.sin(a) * 200, 16, this.nav, list);
          if (d0 > 450 || u.leaveT > 25) u.off();
        }
      }
      if (this.block) {
        for (const b of this.blockers) if (b.on && b.block) b.hold(dt, b.block.x, b.block.z, b.block.yaw);
        if (this.endT > 6) this.dropBlock();
      }
      if (this.heli.on && this.endT > 15) this.heli.off();
      this.near = near;
      if (this.endT > 6 && !list.length && !this.block && !this.heli.on) this.state = 'idle';
    }
    // everything rides the water, flashes and throws its white water
    const lite = !!(g.quality && g.quality.lite);
    const budget = lite ? 0.18 : 0.3;
    for (const s of this.skis) if (s.on) s.pose(dt, time, this.waves, cam, budget, true);
    for (const b of this.boats) {
      if (!b.on) continue;
      b.pose(dt, time, this.waves, cam, budget, true);
      if (this.traffic && b.v > 1 && Math.hypot(b.x - p.px, b.z - p.pz) < 260) this.traffic.churn(b, dt);
    }
    if (this.heli.on) this.heli.update(dt, time, you, night, Math.max(34, this.top * 1.1), this.waves, cam);
    this.beacon.update(dt);
    for (const m of this.gapMarks) m.update(dt);
    for (const c of this.cams) c.update(dt, time, this.waves);
  }

  // the siren's loudness: 0 to 1 (by the nearest of them)
  siren() {
    if (this.state !== 'run') return 0;
    return clamp(1 - (this.near - 20) / 380, 0, 1);
  }

  // did you run into one? (like the traffic's)
  hit(px, py, pz) {
    if (this.state === 'idle') return null;
    for (const b of this.skis) {
      if (!b.on) continue;
      const h = this.hitOne(b, px, py, pz, 0.45, 0.55, 1.5);
      if (h) return h;
    }
    for (const b of this.boats) {
      if (!b.on) continue;
      const h = this.hitOne(b, px, py, pz, 0.6, 0.5, 1.8);
      if (h) return h;
    }
    return null;
  }

  hitOne(b, px, py, pz, ea, eb, top) {
    const rx = px - b.x, rz = pz - b.z;
    if (Math.abs(rx) > b.L && Math.abs(rz) > b.L) return null;
    const a = rx * b.dx + rz * b.dz, c = -rx * b.dz + rz * b.dx;
    const ha = b.L * 0.5 + ea, hb = b.B * 0.5 + eb;
    const e = (a / ha) ** 2 + (c / hb) ** 2;
    if (e >= 1 || py > b.heave + top) return null;
    let na = a / (ha * ha), nc = c / (hb * hb);
    const nl = Math.hypot(na, nc) || 1;
    na /= nl;
    nc /= nl;
    const H = this._hit || (this._hit = {});
    H.nx = na * b.dx - nc * b.dz;
    H.nz = na * b.dz + nc * b.dx;
    H.pen = (1 - Math.sqrt(e)) * Math.min(ha, hb);
    H.vx = b.dx * b.v;
    H.vz = b.dz * b.v;
    H.boat = b;
    H.cop = true;
    H.ski = b.type === 'ski';
    H.side = c > 0 ? 1 : -1;
    return H;
  }

  // a bump from (or into) one of them counts towards being busted; hit a
  // ski hard enough and it spins out (vn: how hard, m/s)
  bumped(hit, vn = 0) {
    if (this.state !== 'run') return;
    const u = hit && hit.boat;
    if (u && u.type === 'ski') {
      if (vn > 4 && !(u.stunT > 0)) {
        u.knock(-hit.side);
        this.say('Unit ' + (u.i + 1) + ': it rammed me!');
      }
      this.bust = Math.min(0.97, this.bust + 0.06);
    } else this.bust = Math.min(0.97, this.bust + 0.18);
  }

  // for the mini map: the police, and where the job wants you
  list() {
    const out = this._list || (this._list = []);
    out.length = 0;
    for (const b of this.skis) if (b.on) out.push({ x: b.x, z: b.z, dx: b.dx, dz: b.dz, L: 7, B: 3, type: 'patrol', cop: true });
    for (const b of this.boats) if (b.on) out.push({ x: b.x, z: b.z, dx: b.dx, dz: b.dz, L: b.L, B: b.B, type: 'patrol', cop: true });
    return out;
  }

  marks(m) {
    if (this.state !== 'run') return;
    if (this.drop) m.push({ x: this.drop.x, z: this.drop.z, c: '#3dff7a', label: 'DROP' });
    if (this.job.id === 'cameras') for (const c of this.cams) if (c.on && !c.done) m.push({ x: c.x, z: c.z, c: '#ffc400', label: 'CAM' });
    if (this.block) for (const o of this.block.gaps) {
      const x = this.block.x + this.block.lx * o, z = this.block.z + this.block.lz * o;
      // (a checkpoint's own gap is on the map already, as the checkpoint)
      if (!this.drop || Math.hypot(x - this.drop.x, z - this.drop.z) > 2) m.push({ x, z, c: '#3dff7a', bay: true });
    }
  }

  // the HUD: the job, the stars, what to do and how it's going, the red and
  // green bars and the police radio (cam: the camera's look direction, for
  // the arrow to the drop)
  hud(el, p, cam) {
    const show = this.state !== 'idle';
    if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    if (!this.dom) {
      el.innerHTML = '<div class="cp-top"><b class="cp-name"></b><span class="cp-stars"></span></div>' +
        '<div class="cp-main"><span class="hud-arrow cp-arrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5 L22 12.5 H15.5 V22.5 H8.5 V12.5 H2 Z"/></svg></span><span class="cp-what"></span><b class="cp-num"></b></div>' +
        '<div class="cp-meter cp-bustm"><span>BUSTED</span><div class="cp-bar cp-bust"><i></i></div></div>' +
        '<div class="cp-meter cp-losem"><span>HIDDEN</span><div class="cp-bar cp-lose"><i></i></div></div>' +
        '<div class="cp-radio"></div>';
      const q = (s) => el.querySelector(s);
      this.dom = { name: q('.cp-name'), stars: q('.cp-stars'), what: q('.cp-what'), num: q('.cp-num'), arrow: q('.cp-arrow'), lose: q('.cp-losem'), loseI: q('.cp-lose i'), bust: q('.cp-bustm'), bustI: q('.cp-bust i'), radio: q('.cp-radio') };
      this.cache = {};
    }
    const D = this.dom, C = this.cache;
    const set = (k, node, v) => {
      if (C[k] !== v) {
        C[k] = v;
        node.textContent = v;
      }
    };
    const style = (k, node, prop, v) => {
      if (C[k] !== v) {
        C[k] = v;
        node.style[prop] = v;
      }
    };
    const id = this.job.id, run = this.state === 'run';
    set('name', D.name, this.job.name);
    set('stars', D.stars, '★'.repeat(this.heat) + '☆'.repeat(5 - this.heat));
    let what = '', num = '';
    const left = clock(Math.max(0, this.limit - this.t));
    const hiding = this.mode === 'search';
    if (!run) {
      const r = this.result.why;
      what = r === 'won' ? this.job.won : r === 'busted' ? 'BUSTED' : 'TIME UP';
      num = r === 'won' ? clock(this.result.t) : '';
    } else if (id === 'getaway') {
      what = hiding ? 'STAY HIDDEN' : 'LOSE THE POLICE';
      num = hiding ? Math.max(0, EVADE_S[this.heat] - this.lost).toFixed(1) + ' s' : left;
    } else if (id === 'delivery') {
      what = 'DROP ' + (this.step + 1) + '/' + DROPS;
      num = far(this.dropD || 0) + ' · ' + clock(Math.max(0, this.legT));
    } else if (id === 'cameras') {
      if (this.step < CAMS) {
        what = 'CAMERAS ' + this.step + '/' + CAMS;
        num = left;
      } else {
        what = hiding ? 'STAY HIDDEN' : 'LOSE THE POLICE';
        num = hiding ? Math.max(0, EVADE_S[this.heat] - this.lost).toFixed(1) + ' s' : left;
      }
    } else if (id === 'soak') {
      what = 'SOAKED ' + Math.min(this.soaked, SOAKS) + '/' + SOAKS;
      num = left;
    } else if (id === 'blockade') {
      const G = this.gates[this.step];
      what = (G && G.block ? 'THE GAP ' : 'CHECKPOINT ') + (this.step + 1) + '/' + this.gates.length;
      num = far(this.dropD || 0) + ' · ' + left;
    } else {
      what = hiding ? 'OUT OF SIGHT' : 'STAY FREE';
      num = clock(Math.max(0, WANTED_S - this.t));
    }
    set('what', D.what, what);
    set('num', D.num, num);
    const arrow = run && !!this.drop;
    style('arrowD', D.arrow, 'display', arrow ? '' : 'none');
    if (arrow) {
      let tx = this.drop.x, tz = this.drop.z;
      // (a roadblock's gap, close in: the arrow points through the gap and out
      // the other side, not at the middle of it, so it holds steady as you go
      // through instead of swinging round)
      const G = id === 'blockade' ? this.gates[this.step] : null;
      if (G && G.block) {
        const s = (p.px - G.x) * G.fx + (p.pz - G.z) * G.fz;
        const on = clamp(30 - Math.abs(s), 0, 30) * (s < 0 ? 1 : -1);
        tx += G.fx * on;
        tz += G.fz * on;
      }
      const dx = tx - p.px, dz = tz - p.pz;
      let deg = (Math.atan2(dx * cam.z - dz * cam.x, dx * cam.x + dz * cam.z) * 180) / Math.PI;
      // (always the short way round from where it was pointing: it eases to its
      // new angle, and must not spin right round when the target passes behind you)
      if (this.arrowDeg !== undefined) deg = this.arrowDeg + ((((deg - this.arrowDeg) % 360) + 540) % 360) - 180;
      this.arrowDeg = deg;
      D.arrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    } else this.arrowDeg = undefined;
    const lose = run && this.lost > 0.05 && this.mode !== 'clear';
    style('loseD', D.lose, 'display', lose ? '' : 'none');
    if (lose) style('loseW', D.loseI, 'width', Math.round(clamp(this.lost / EVADE_S[this.heat || 1], 0, 1) * 100) + '%');
    const bust = run && this.bust > 0.02;
    style('bustD', D.bust, 'display', bust ? '' : 'none');
    if (bust) style('bustW', D.bustI, 'width', Math.round(this.bust * 100) + '%');
    const radio = this.radioT > 0 ? this.radio : '';
    set('radio', D.radio, radio);
    style('radioD', D.radio, 'display', radio ? '' : 'none');
    const win = !run && this.result.why === 'won', bad = !run && !win;
    if (C.win !== win) el.classList.toggle('win', (C.win = win));
    if (C.bad !== bad) el.classList.toggle('bad', (C.bad = bad));
    const hot = run && this.bust > 0.5;
    if (C.hot !== hot) el.classList.toggle('hot', (C.hot = hot));
  }
}
