// Your progress: cash, the skis and TRIM-X kits you own, missions done, best
// race times and a few lifetime stats. Without an account it is saved on
// this device; signed in (accounts.js) it lives in your account and follows
// you to any device. If the browser will not store anything it still works
// for the session.

import { SKIS, TRIMX, trimxBase } from './specs.js';
import { MAX_LEVEL, MAX_PRESTIGE, xpFor, levelPay, newTitleAt } from './levels.js';
import { dailyFor, dailyStep, SWEEP_PAY, streakPay } from './daily.js';
import { itemOf } from './cosmetics.js';
import { masteryOf, masteryPay, masteryCrate, MASTERY_XP, MASTERY_MAX, rollCrate, DUPE_PAY, CRATE_PRICE, ELITE_PRICE, ELITE_EVERY } from './progress.js';

const KEY = 'jetski-rider-career';
export const START_SKI = 'trixx';
export const GUEST_KEY = KEY;
export const START_CASH = 500;
// points from tricks turn into cash at this rate
export const CASH_PER_POINT = 0.06;
// a buoy race pays by medal (bronze, silver, gold)
export const RACE_PAY = [500, 1000, 2000];
export const SPRAY_PAY = 60;
// style items no longer sold: what they cost, paid back
const REFUNDS = { 'jet:rainbow': 40000, 'tag:rainbow': 25000 };

export class Career {
  constructor() {
    // where this device keeps it: the guest save, or the copy of the account
    // you were last signed in to (until the account itself has loaded)
    this.key = KEY;
    try {
      const uid = localStorage.getItem('jetski-rider-uid');
      if (uid && /^[A-Za-z0-9]{6,64}$/.test(uid)) this.key = KEY + '-' + uid;
    } catch {
      /* ignore */
    }
    this.data = this.load();
    this.onChange = null;
    this.sink = null; // signed in: (data) => upload to the account
  }

  load() {
    return Career.clean(this.loadKey(this.key));
  }

  loadKey(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch {
      return null;
    }
  }

  // switch to another set of progress (your account's, or back to the guest
  // save on this device)
  use(d, key = KEY) {
    this.key = key;
    this.data = Career.clean(d);
    this.save();
  }

  fresh() {
    return Career.clean(null);
  }

  // keep only what we understand, in range
  static clean(d) {
    const fresh = {
      v: 1, cash: START_CASH, earned: 0, owned: [START_SKI], trimx: {}, missions: {}, races: {}, stats: { maps: {}, sprays: 0, races: 0, golds: 0 },
      lv: 1, xp: 0, pr: 0, // level, XP into it, prestige stars
      daily: { day: 0, prog: {}, done: {}, sweep: false },
      streak: { last: 0, n: 0 },
      cos: [], // style items bought, as 'kind:id'
      eq: {}, // style items worn: { wrap, jet, dec, glow, fit, tag }
      wk: { w: 0, tricks: 0, race: {} }, // this week's bests (leaderboards)
      mast: {}, // mastery XP per ski
      book: [], // trick book entries ticked, as 'map:entry'
      chal: [], // challenges done
      crates: 0, // mystery crates waiting to be opened
      elite: 0, // Elite crates waiting to be opened
      freeN: 0, // free crates earned by riding (every ELITE_EVERY-th is Elite)
      play: 0, // seconds ridden toward the next free crate
    };
    if (!d || typeof d !== 'object') return fresh;
    // keep only what we understand
    const out = fresh;
    if (Number.isFinite(d.cash)) out.cash = Math.max(0, Math.floor(d.cash));
    if (Number.isFinite(d.earned)) out.earned = Math.max(0, Math.floor(d.earned));
    if (Array.isArray(d.owned)) out.owned = [...new Set([START_SKI, ...d.owned.filter((id) => SKIS.some((s) => s.id === id))])];
    if (d.trimx && typeof d.trimx === 'object') for (const [k, v] of Object.entries(d.trimx)) if (v === 1 || v === 2) out.trimx[k] = v;
    if (d.missions && typeof d.missions === 'object') for (const k of Object.keys(d.missions)) out.missions[k] = true;
    if (d.races && typeof d.races === 'object') {
      for (const [k, v] of Object.entries(d.races)) if (v && Number.isFinite(v.best)) out.races[k] = { best: v.best, medal: Number.isInteger(v.medal) ? v.medal : -1 };
    }
    if (d.stats && typeof d.stats === 'object') {
      const s = d.stats;
      if (s.maps && typeof s.maps === 'object') for (const k of Object.keys(s.maps)) out.stats.maps[k] = true;
      for (const k of ['sprays', 'races', 'golds']) if (Number.isFinite(s[k])) out.stats[k] = s[k];
    }
    const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
    out.lv = int(d.lv, 1, MAX_LEVEL, 1);
    out.xp = int(d.xp, 0, 1e7, 0);
    out.pr = int(d.pr, 0, MAX_PRESTIGE, 0);
    if (d.daily && typeof d.daily === 'object') {
      const y = d.daily;
      out.daily.day = int(y.day, 0, 1e6, 0);
      out.daily.sweep = y.sweep === true;
      if (y.prog && typeof y.prog === 'object') for (const [k, v] of Object.entries(y.prog)) if (Number.isFinite(v)) out.daily.prog[k.slice(0, 16)] = v;
      if (y.done && typeof y.done === 'object') for (const k of Object.keys(y.done)) out.daily.done[k.slice(0, 16)] = true;
    }
    if (d.streak && typeof d.streak === 'object') out.streak = { last: int(d.streak.last, 0, 1e6, 0), n: int(d.streak.n, 0, 1e5, 0) };
    if (Array.isArray(d.cos)) {
      // items taken out of the shop are refunded
      for (const [k, v] of Object.entries(REFUNDS)) if (d.cos.includes(k)) out.cash += v;
      out.cos = [...new Set(d.cos.filter((k) => typeof k === 'string' && itemOf(...k.split(':'))))];
    }
    if (d.eq && typeof d.eq === 'object') for (const k of ['wrap', 'jet', 'dec', 'glow', 'fit', 'tag']) if (typeof d.eq[k] === 'string' && itemOf(k, d.eq[k])) out.eq[k] = d.eq[k];
    if (d.mast && typeof d.mast === 'object') for (const [k, v] of Object.entries(d.mast)) if (SKIS.some((sk) => sk.id === k) && Number.isFinite(v)) out.mast[k] = Math.max(0, Math.min(MASTERY_XP[MASTERY_MAX] + 1e6, Math.floor(v)));
    if (Array.isArray(d.book)) out.book = [...new Set(d.book.filter((k) => typeof k === 'string' && k.length < 40))];
    if (Array.isArray(d.chal)) out.chal = [...new Set(d.chal.filter((k) => typeof k === 'string' && k.length < 24))];
    out.crates = int(d.crates, 0, 999, 0);
    out.elite = int(d.elite, 0, 999, 0);
    out.freeN = int(d.freeN, 0, 1e6, 0);
    out.play = Number.isFinite(d.play) ? Math.max(0, Math.min(1e5, d.play)) : 0;
    if (d.wk && typeof d.wk === 'object') {
      out.wk.w = int(d.wk.w, 0, 1e6, 0);
      out.wk.tricks = Number.isFinite(d.wk.tricks) ? d.wk.tricks : 0;
      if (d.wk.race && typeof d.wk.race === 'object') for (const [k, v] of Object.entries(d.wk.race)) if (Number.isFinite(v)) out.wk.race[k.slice(0, 8)] = v;
    }
    return out;
  }

  save() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.data));
    } catch {
      /* storage unavailable: progress lasts for this session */
    }
    if (this.sink) this.sink(this.data);
    if (this.onChange) this.onChange();
  }

  get cash() {
    return this.data.cash;
  }

  earn(n) {
    n = Math.max(0, Math.round(n));
    if (!n) return 0;
    this.data.cash += n;
    this.data.earned += n;
    this.save();
    return n;
  }

  spend(n) {
    if (n > this.data.cash) return false;
    this.data.cash -= n;
    this.save();
    return true;
  }

  // the admin can take cash away (never below zero); returns how much went
  take(n) {
    const t = Math.min(this.data.cash, Math.max(0, Math.round(n)));
    if (!t) return 0;
    this.data.cash -= t;
    this.save();
    return t;
  }

  owns(id) {
    // the admin's own skis come with the admin code, never from a save
    const sk = SKIS.find((s) => s.id === id);
    if (sk && sk.admin) return !!this.isAdmin;
    return this.data.owned.includes(id);
  }

  buy(spec) {
    if (spec.admin || this.owns(spec.id)) return 'owned';
    if (!this.spend(spec.price || 0)) return 'poor';
    this.data.owned.push(spec.id);
    this.save();
    return 'ok';
  }

  // TRIM-X stage fitted to this ski (the Trixx comes with stage 1)
  trimx(spec) {
    return Math.max(trimxBase(spec), this.data.trimx[spec.id] || 0);
  }

  buyTrimx(spec) {
    const cur = this.trimx(spec);
    if (cur < 0 || cur >= TRIMX.length - 1) return 'max';
    const next = TRIMX[cur + 1];
    if (!this.spend(next.price)) return 'poor';
    this.data.trimx[spec.id] = cur + 1;
    this.save();
    return 'ok';
  }

  done(id) {
    return !!this.data.missions[id];
  }

  complete(id) {
    if (this.data.missions[id]) return false;
    this.data.missions[id] = true;
    this.save();
    return true;
  }

  race(mapId) {
    return this.data.races[mapId] || null;
  }

  // a finished race: returns whether it was a new best
  finishRace(mapId, time, medal) {
    const r = this.data.races[mapId];
    const best = !r || time < r.best;
    this.data.races[mapId] = { best: best ? time : r.best, medal: Math.max(medal, r ? r.medal : -1) };
    this.data.stats.races++;
    if (medal === 2) this.data.stats.golds++;
    this.save();
    return best;
  }

  visit(mapId) {
    if (this.data.stats.maps[mapId]) return;
    this.data.stats.maps[mapId] = true;
    this.save();
  }

  spray() {
    this.data.stats.sprays++;
    this.save();
  }

  // ------------------------------------------------------------ levels
  // returns the level-ups this XP caused: [{ lv, pay, title }]
  addXp(n) {
    const d = this.data;
    const ups = [];
    d.xp += Math.max(0, Math.round(n));
    while (d.lv < MAX_LEVEL && d.xp >= xpFor(d.lv)) {
      d.xp -= xpFor(d.lv);
      d.lv++;
      const pay = levelPay(d.lv);
      d.cash += pay;
      d.earned += pay;
      ups.push({ lv: d.lv, pay, title: newTitleAt(d.lv) });
    }
    if (d.lv >= MAX_LEVEL) d.xp = Math.min(d.xp, xpFor(d.lv));
    this.save();
    return ups;
  }

  canPrestige() {
    return this.data.lv >= MAX_LEVEL && this.data.pr < MAX_PRESTIGE;
  }

  prestige() {
    if (!this.canPrestige()) return false;
    this.data.pr++;
    this.data.lv = 1;
    this.data.xp = 0;
    this.save();
    return true;
  }

  // ------------------------------------------------------------ daily
  // today's challenges with progress; starts a new day's set when it changes
  today(day) {
    const y = this.data.daily;
    if (y.day !== day) {
      this.data.daily = { day, prog: {}, done: {}, sweep: false };
      this.save();
    }
    return dailyFor(day).map((c) => ({ ...c, prog: Math.min(c.n, this.data.daily.prog[c.id] || 0), done: !!this.data.daily.done[c.id] }));
  }

  // something happened: returns { done: [challenges finished], sweep }
  dailyEvent(day, ev, v, mapId) {
    const list = this.today(day);
    const y = this.data.daily;
    const done = [];
    let moved = false;
    for (const c of list) {
      if (c.done) continue;
      const step = dailyStep(c, ev, v, mapId);
      if (!step) continue;
      y.prog[c.id] = c.max ? Math.max(y.prog[c.id] || 0, step) : (y.prog[c.id] || 0) + step;
      moved = true;
      if (y.prog[c.id] >= c.n) {
        y.done[c.id] = true;
        done.push(c);
      }
    }
    let sweep = false;
    if (done.length && !y.sweep && list.every((c) => y.done[c.id])) {
      y.sweep = true;
      sweep = true;
    }
    if (moved) this.save();
    return { done, sweep, sweepPay: SWEEP_PAY };
  }

  // the first ride of a day: the streak goes on (or starts again); returns
  // the new streak length, or 0 if today was already counted
  streakTick(day) {
    const s = this.data.streak;
    if (s.last === day) return 0;
    s.n = s.last === day - 1 ? s.n + 1 : 1;
    s.last = day;
    this.save();
    return s.n;
  }
  streakPay(n) {
    return streakPay(n);
  }

  // ------------------------------------------------------------ style
  // bought, or unlocked by level (any prestige star unlocks them all)
  hasCos(kind, id) {
    const it = itemOf(kind, id);
    if (!it) return false;
    if (it.admin) return !!this.isAdmin; // the admin's own, with the code only
    if (it.mastery) return this.mastery(it.mastery).max; // master the ski to wear it
    if (it.crate) return this.data.cos.includes(kind + ':' + id); // only from crates
    if (it.lv && (this.data.pr > 0 || this.data.lv >= it.lv)) return true;
    return this.data.cos.includes(kind + ':' + id);
  }

  buyCos(kind, id) {
    const it = itemOf(kind, id);
    if (!it || it.admin || it.mastery || it.crate || this.hasCos(kind, id)) return 'owned';
    if (!this.spend(it.price)) return 'poor';
    this.data.cos.push(kind + ':' + id);
    this.data.eq[kind] = id;
    this.save();
    return 'ok';
  }

  wear(kind, id) {
    if (id && !this.hasCos(kind, id)) return;
    if (id) this.data.eq[kind] = id;
    else delete this.data.eq[kind];
    this.save();
  }

  // ------------------------------------------------------------ mastery
  mastery(skiId) {
    return masteryOf(this.data.mast[skiId] || 0);
  }

  // XP on this ski: returns the mastery levels it reached [{ lv, pay, crate }]
  addMastery(skiId, n) {
    if (!(n > 0)) return [];
    const before = this.mastery(skiId).lv;
    this.data.mast[skiId] = (this.data.mast[skiId] || 0) + n;
    const after = this.mastery(skiId).lv;
    const ups = [];
    for (let lv = before + 1; lv <= after; lv++) {
      const pay = masteryPay(lv);
      this.data.cash += pay;
      this.data.earned += pay;
      const crate = masteryCrate(lv);
      if (crate) this.data.crates++;
      if (lv >= MASTERY_MAX) this.data.elite++; // mastering a ski also gives an Elite crate
      ups.push({ lv, pay, crate });
    }
    // (saved now and then by the game, not on every second of riding)
    if (ups.length) this.save();
    return ups;
  }

  mastered() {
    return Object.keys(this.data.mast).filter((k) => this.mastery(k).max).length;
  }

  // ------------------------------------------------------------ trick book, challenges
  bookTick(ids) {
    let n = 0;
    for (const id of ids) if (!this.data.book.includes(id)) {
      this.data.book.push(id);
      n++;
    }
    if (n) this.save();
    return n;
  }

  chalDone(id) {
    return this.data.chal.includes(id);
  }

  completeChal(id, crates = 0) {
    if (this.chalDone(id)) return false;
    this.data.chal.push(id);
    this.data.crates += crates;
    this.save();
    return true;
  }

  // ------------------------------------------------------------ crates
  addCrates(n, type = 'normal') {
    const k = type === 'elite' ? 'elite' : 'crates';
    this.data[k] = Math.min(999, this.data[k] + n);
    this.save();
  }

  buyCrate(type = 'normal') {
    if (!this.spend(type === 'elite' ? ELITE_PRICE : CRATE_PRICE)) return false;
    this.data[type === 'elite' ? 'elite' : 'crates']++;
    this.save();
    return true;
  }

  // open one: what came out ({ rarity, kind, it, dupe, cash, type })
  openCrate(rnd, type = 'normal') {
    const k = type === 'elite' ? 'elite' : 'crates';
    if (this.data[k] < 1) return null;
    this.data[k]--;
    const r = rollCrate(rnd, type);
    r.type = type;
    if (r.cash) {
      this.data.cash += r.cash;
      this.data.earned += r.cash;
    } else {
      const key = r.kind + ':' + r.it.id;
      if (this.data.cos.includes(key)) {
        r.dupe = true;
        r.cash = DUPE_PAY[r.rarity];
        this.data.cash += r.cash;
        this.data.earned += r.cash;
      } else this.data.cos.push(key);
    }
    this.save();
    return r;
  }

  // riding time toward the next free crate: returns crates earned
  ridden(dt, every) {
    this.data.play += dt;
    let n = 0;
    while (this.data.play >= every) {
      this.data.play -= every;
      this.data.freeN++;
      if (this.data.freeN % ELITE_EVERY === 0) this.data.elite++;
      else this.data.crates++;
      n++;
    }
    if (n) this.save();
    return n;
  }

  // ------------------------------------------------------------ weekly bests
  week(w) {
    if (this.data.wk.w !== w) this.data.wk = { w, tricks: 0, race: {} };
    return this.data.wk;
  }
}

export const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
