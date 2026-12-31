// Your progress: cash, the skis and TRIM-X kits you own, missions done, best
// race times and a few lifetime stats. Without an account it is saved on
// this device; signed in (accounts.js) it lives in your account and follows
// you to any device. If the browser will not store anything it still works
// for the session.

import { SKIS, TRIMX, trimxBase } from './specs.js';
import { MAX_LEVEL, MAX_PRESTIGE, xpFor, levelPay, newTitleAt } from './levels.js';
import { dailyFor, dailyStep, monthFor, SWEEP_PAY, streakPay, STREAK_DAYS, STREAK_WRAP } from './daily.js';
import { itemOf } from './cosmetics.js';
import { inStock } from './pearlshop.js';
import { dayNow } from './daily.js';
import { masteryOf, masteryPay, masteryCrate, masteryElite, tierOf, tierKey, tiersClaimed, MASTERY_XP_CAP, rollCrate, DUPE_PAY, CRATE_PRICE, ELITE_PRICE, ELITE_EVERY, CRATE_EVERY } from './progress.js';
import { kv } from './storage.js';
import { cleanChar } from './look.js';
import { seasonFor, cleanPass, cleanPearls, freshPass, freshPearls, passStep, tierOf as passTierOf, bonusOf, tierLoot, TIERS, BONUS_PEARLS } from './pass.js';

const KEY = 'jetski-rider-career';
export const START_SKI = 'trixx';
export const GUEST_KEY = KEY;
export const START_CASH = 500;
// points from tricks turn into cash at this rate
// (0.06 until the starter update: tricks pay a third more now. The server's
// ceiling on riding money goes up with it: server/src/save-rules.js)
export const CASH_PER_POINT = 0.08;
// money from items taken out of the shop and paid back (not in 'earned')
export const REFUND_MAX = 65000;
// a buoy race pays by medal (bronze, silver, gold)
export const RACE_PAY = [500, 1000, 2000];
export const SPRAY_PAY = 60;
// style items no longer sold: what they cost, paid back
const REFUNDS = { 'jet:rainbow': 40000, 'tag:rainbow': 25000 };

// Where money came from (data.src): t tricks, r races, s soaks, m missions,
// b trick book, c challenges, d daily and streaks, l level-ups, x mastery,
// k crates, g gifts from the admin, a the admin's own cash, v watching ads
// (CrazyGames rewarded ads), j jobs (taxi fares, police jobs, lost cargo),
// h ski hire (the shacks' takings), w 4WD tracks run to the finish, o
// anything else, old = earned before this was kept.
export const SOURCES = ['t', 'r', 's', 'm', 'b', 'c', 'd', 'l', 'x', 'k', 'g', 'a', 'v', 'j', 'h', 'w', 'o', 'old'];

// Ski hire: buy a hire shack on a map and it takes money while you ride
// (on any map). rate: $ a minute at each level; cost: to open it (level 1)
// and each upgrade after; the till holds CAP minutes of takings, then it's
// full until you collect.
export const HIRE = {
  rate: [0, 120, 260, 480, 800, 1250],
  cost: [12000, 30000, 70000, 150000, 320000],
  cap: 45,
};

// The seal: every save the game writes carries a short check (z) worked out
// from everything in it. Change the save by hand (browser storage, the
// account record) and the check no longer fits, so the game notes it in the
// save itself (tamp, tampAt) for the admin's Check rider to see.
const PEPPER = 'jr/seal/7f3a9c1e';
function sealOf(str) {
  let h1 = 0x9e3779b1 ^ str.length, h2 = 0x41c6ce57;
  const t = PEPPER + str + PEPPER;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + '.' + (h1 >>> 0).toString(36);
}

export class Career {
  constructor() {
    // where this device keeps it: the guest save, or the copy of the account
    // you were last signed in to (until the account itself has loaded)
    this.key = KEY;
    try {
      const uid = kv.getItem('jetski-rider-uid');
      if (uid && /^[A-Za-z0-9]{6,64}$/.test(uid)) this.key = KEY + '-' + uid;
    } catch {
      /* ignore */
    }
    this.onChange = null;
    this.sink = null; // signed in: (data) => upload to the account
    this.data = this.load();
    this.save(); // sealed (and any note about a changed save kept)
  }

  load() {
    const raw = this.loadKey(this.key);
    return this.vet(raw, Career.clean(raw));
  }

  // the save as the game writes it: the data plus its seal
  static pack(data) {
    const j = JSON.stringify(data);
    return j.slice(0, -1) + ',"z":"' + sealOf(j) + '"}';
  }

  // 'ok' (sealed by the game), 'bad' (changed since) or 'none' (no seal)
  static sealed(raw) {
    if (!raw || typeof raw !== 'object') return 'none';
    if (typeof raw.z !== 'string') return 'none';
    const rest = { ...raw };
    delete rest.z;
    return sealOf(JSON.stringify(rest)) === raw.z ? 'ok' : 'bad';
  }

  // check a save read from storage or the account, note it if it was
  // changed by hand, and start the seal on saves from before it existed
  vet(raw, data) {
    let st = Career.sealed(raw);
    // a save that was sealed before, with the seal taken off
    if (st === 'none' && raw && raw.zs) st = 'bad';
    if (st === 'bad') {
      data.tamp++;
      if (!data.tampAt) data.tampAt = Date.now();
      this.flagged = true;
    }
    if (!data.zs) {
      data.zs = { t: Date.now(), e: data.earned, r: data.freeN * CRATE_EVERY + data.play };
      const known = Object.entries(data.src).reduce((a, [k, v]) => a + (k === 'old' ? 0 : v), 0);
      data.src.old = Math.max(0, data.earned - known);
    }
    return data;
  }

  loadKey(key) {
    try {
      return JSON.parse(kv.getItem(key) || 'null');
    } catch {
      return null;
    }
  }

  // switch to another set of progress (your account's, or back to the guest
  // save on this device)
  use(d, key = KEY) {
    this.key = key;
    if (d !== this.data) this.data = this.vet(d, Career.clean(d));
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
      jobs: { fares: 0, stars5: 0, cargo: 0 }, // taxi fares, five-star fares, cargo picked up
      daily: { day: 0, prog: {}, done: {}, sweep: false },
      streak: { last: 0, n: 0, p: 0 }, // last day ridden, days in a row, the day the one pause was used
      month: { id: '', prog: {} }, // the monthly challenge
      pass: freshPass(), // the season pass (pass.js)
      prl: freshPearls(), // Pearls: { n held, e earned, s spent, b bought }
      cos: [], // style items bought, as 'kind:id'
      eq: {}, // style items worn: { wrap, jet, dec, glow, fit, tag }
      char: cleanChar(null), // your character: skin, hair, hat, shades, beard
      wk: { w: 0, tricks: 0, race: {} }, // this week's bests (leaderboards)
      trk: { w: 0, n: {} }, // 4WD tracks: finishes of each this week (w), which set what the next one pays
      drag: {}, // drag strip, per craft: [best ET (s), km/h on that run, wins]
      cops: {}, // the first police missions (before their remake), per map: [best getaway (s), best delivery (s), MOST WANTED survived]
      pol: {}, // police missions (police.js COP_JOBS), by id: [times pulled off, best time (s)]
      hire: {}, // ski hire shacks, per map: level (1-5)
      till: 0, // what the shacks have taken since you last collected
      mast: {}, // mastery XP per ski
      book: [], // trick book entries ticked, as 'map:entry'
      chal: [], // challenges done
      crates: 0, // mystery crates waiting to be opened
      elite: 0, // Elite crates waiting to be opened
      freeN: 0, // free crates earned by riding (every ELITE_EVERY-th is Elite)
      play: 0, // seconds ridden toward the next free crate
      src: {}, // money earned by source (SOURCES)
      rt: 0, // seconds ridden since this was kept
      spent: 0, // money spent since this was kept
      took: 0, // money the admin took away since this was kept
      zs: null, // when the seal started: { t, e: earned then, r: seconds ridden then }
      tamp: 0, // times the save was found changed outside the game
      tampAt: 0, // the first time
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
    if (d.drag && typeof d.drag === 'object') {
      for (const [k, v] of Object.entries(d.drag)) {
        if (!SKIS.some((s) => s.id === k) || !Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) continue;
        if (v[0] < 1 || v[0] > 120) continue;
        out.drag[k] = [Math.round(v[0] * 1000) / 1000, Math.round(Math.min(Math.max(v[1], 0), 999)), int(v[2], 0, 1e6, 0)];
      }
    }
    if (d.cops && typeof d.cops === 'object') {
      for (const [k, v] of Object.entries(d.cops)) {
        if (!/^[a-z]{2,12}$/.test(k) || !Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) continue;
        const t = (x) => (x >= 1 && x <= 600 ? Math.round(x * 10) / 10 : 0);
        out.cops[k] = [t(v[0]), t(v[1]), int(v[2], 0, 1e6, 0)];
      }
    }
    if (d.pol && typeof d.pol === 'object') {
      for (const [k, v] of Object.entries(d.pol)) {
        if (!/^[a-z]{2,12}$/.test(k) || !Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite)) continue;
        const n = int(v[0], 0, 1e6, 0);
        if (n) out.pol[k] = [n, v[1] >= 1 && v[1] <= 3600 ? Math.round(v[1] * 10) / 10 : 0];
      }
    }
    // (a level that isn't a whole number is dropped, not turned into a free shack)
    if (d.hire && typeof d.hire === 'object') for (const [k, v] of Object.entries(d.hire)) if (/^[a-z]{2,12}$/.test(k) && Number.isInteger(v) && v >= 1) out.hire[k] = Math.min(v, HIRE.rate.length - 1);
    out.till = Number.isFinite(d.till) ? Math.max(0, Math.min(1e7, Math.floor(d.till))) : 0;
    if (d.jobs && typeof d.jobs === 'object') for (const k of ['fares', 'stars5', 'cargo']) out.jobs[k] = int(d.jobs[k], 0, 1e7, 0);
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
    if (d.streak && typeof d.streak === 'object') out.streak = { last: int(d.streak.last, 0, 1e6, 0), n: int(d.streak.n, 0, 1e5, 0), p: int(d.streak.p, 0, 1e6, 0) };
    if (d.month && typeof d.month === 'object' && typeof d.month.id === 'string' && /^\d{4}-\d\d$/.test(d.month.id)) {
      out.month.id = d.month.id;
      if (d.month.prog && typeof d.month.prog === 'object') for (const [k, v] of Object.entries(d.month.prog)) if (Number.isFinite(v) && v > 0) out.month.prog[k.slice(0, 16)] = v;
    }
    out.pass = cleanPass(d.pass);
    out.prl = cleanPearls(d.prl);
    if (Array.isArray(d.cos)) {
      // items taken out of the shop are refunded
      for (const [k, v] of Object.entries(REFUNDS)) if (d.cos.includes(k)) out.cash += v;
      out.cos = [...new Set(d.cos.filter((k) => typeof k === 'string' && itemOf(...k.split(':'))))];
    }
    if (d.eq && typeof d.eq === 'object') for (const k of ['wrap', 'jet', 'dec', 'glow', 'fit', 'tag']) if (typeof d.eq[k] === 'string' && itemOf(k, d.eq[k])) out.eq[k] = d.eq[k];
    out.char = cleanChar(d.char);
    if (d.mast && typeof d.mast === 'object') for (const [k, v] of Object.entries(d.mast)) if (SKIS.some((sk) => sk.id === k) && Number.isFinite(v)) out.mast[k] = Math.max(0, Math.min(MASTERY_XP_CAP, Math.floor(v)));
    if (Array.isArray(d.book)) out.book = [...new Set(d.book.filter((k) => typeof k === 'string' && k.length < 40))];
    if (Array.isArray(d.chal)) out.chal = [...new Set(d.chal.filter((k) => typeof k === 'string' && k.length < 24))];
    out.crates = int(d.crates, 0, 999, 0);
    out.elite = int(d.elite, 0, 999, 0);
    out.freeN = int(d.freeN, 0, 1e6, 0);
    out.play = Number.isFinite(d.play) ? Math.max(0, Math.min(1e5, d.play)) : 0;
    const num = (v) => (Number.isFinite(v) && v > 0 ? Math.min(v, 1e13) : 0);
    if (d.src && typeof d.src === 'object') for (const k of SOURCES) if (num(d.src[k])) out.src[k] = Math.floor(num(d.src[k]));
    out.rt = num(d.rt);
    out.spent = Math.floor(num(d.spent));
    out.took = Math.floor(num(d.took));
    if (d.zs && typeof d.zs === 'object' && Number.isFinite(d.zs.t)) out.zs = { t: d.zs.t, e: Math.floor(num(d.zs.e)), r: num(d.zs.r) };
    out.tamp = int(d.tamp, 0, 1e6, 0);
    out.tampAt = Number.isFinite(d.tampAt) ? d.tampAt : 0;
    if (d.wk && typeof d.wk === 'object') {
      out.wk.w = int(d.wk.w, 0, 1e6, 0);
      out.wk.tricks = Number.isFinite(d.wk.tricks) ? d.wk.tricks : 0;
      if (d.wk.race && typeof d.wk.race === 'object') for (const [k, v] of Object.entries(d.wk.race)) if (Number.isFinite(v)) out.wk.race[k.slice(0, 8)] = v;
    }
    if (d.trk && typeof d.trk === 'object') {
      out.trk.w = int(d.trk.w, 0, 1e6, 0);
      if (d.trk.n && typeof d.trk.n === 'object') for (const [k, v] of Object.entries(d.trk.n)) if (/^[a-z]{2,16}$/.test(k) && Number.isInteger(v) && v > 0) out.trk.n[k] = Math.min(v, 1e5);
    }
    return out;
  }

  save() {
    try {
      kv.setItem(this.key, Career.pack(this.data));
    } catch {
      /* storage unavailable: progress lasts for this session */
    }
    if (this.sink) this.sink(this.data);
    if (this.onChange) this.onChange();
  }

  get cash() {
    return this.data.cash;
  }

  // src: where it came from (SOURCES)
  earn(n, src = 'o') {
    n = Math.max(0, Math.round(n));
    if (!n) return 0;
    this.data.cash += n;
    this.data.earned += n;
    this.note(src, n);
    this.save();
    return n;
  }

  note(src, n) {
    const k = SOURCES.includes(src) ? src : 'o';
    this.data.src[k] = (this.data.src[k] || 0) + n;
  }

  spend(n) {
    if (n > this.data.cash) return false;
    this.data.cash -= n;
    this.data.spent += Math.max(0, n);
    this.save();
    return true;
  }

  // the admin can take cash away (never below zero); returns how much went
  take(n) {
    const t = Math.min(this.data.cash, Math.max(0, Math.round(n)));
    if (!t) return 0;
    this.data.cash -= t;
    this.data.took += t;
    this.save();
    return t;
  }

  // the admin reset this save (a cheat): start again from nothing
  wipe() {
    this.data = this.fresh();
    this.save();
  }

  owns(id) {
    // the admin's own skis come with the admin code, never from a save
    const sk = SKIS.find((s) => s.id === id);
    if (sk && sk.admin) return !!this.isAdmin;
    // (the old wagon is free: everyone has one)
    if (sk && sk.car && !sk.price) return true;
    return this.data.owned.includes(id);
  }

  buy(spec) {
    if (spec.admin || this.owns(spec.id)) return 'owned';
    if (spec.retired) return 'gone'; // (no longer sold)
    if (!this.spend(spec.price || 0)) return 'poor';
    this.data.owned.push(spec.id);
    this.save();
    return 'ok';
  }

  // TRIM-X stage fitted to this ski (the Shenanigan comes with stage 1)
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

  // how many times this 4WD track has been run to its finish this week: a
  // repeat pays less (rangetracks.js trackRepeat). week: boards.js thisWeek()
  // (a clock that has gone back a week does not start the count again)
  trackRuns(id, week) {
    const t = this.data.trk;
    return t.w >= week ? t.n[id] || 0 : 0;
  }

  // a 4WD track run to its finish (course.js): counted for the week, its
  // best time and medal kept beside the buoy races' under the track's own
  // key, and paid, all in the one save (the server checks the money against
  // the count). Returns whether it was a new best
  finishCourse(id, time, medal, week, pay) {
    const key = 'trk-' + id, r = this.data.races[key];
    const best = !r || time < r.best;
    this.data.races[key] = { best: best ? time : r.best, medal: Math.max(medal, r ? r.medal : -1) };
    if (this.data.trk.w < week) this.data.trk = { w: week, n: {} };
    this.data.trk.n[id] = (this.data.trk.n[id] || 0) + 1;
    if (!this.earn(pay, 'w')) this.save();
    return best;
  }

  // a drag run to the finish: returns whether it was this craft's best ET
  finishDrag(id, et, kmh, win) {
    const r = this.data.drag[id];
    const best = !r || et < r[0];
    this.data.drag[id] = [best ? Math.round(et * 1000) / 1000 : r[0], best ? Math.round(kmh) : r[1], (r ? r[2] : 0) + (win ? 1 : 0)];
    this.save();
    return best;
  }

  // a police mission pulled off: counted, and its best time kept. Returns
  // whether that was a new best (not the first time)
  finishCop(id, t) {
    const r = this.data.pol[id] || (this.data.pol[id] = [0, 0]);
    const best = r[0] > 0 && (!r[1] || t < r[1]);
    if (!r[1] || t < r[1]) r[1] = Math.round(Math.max(1, t) * 10) / 10;
    r[0]++;
    this.save();
    return best;
  }

  // has this police mission been pulled off? ([times, best time (s)], or null)
  copDone(id) {
    const r = this.data.pol[id];
    return r && r[0] > 0 ? r : null;
  }

  // how many different police missions have been pulled off
  copCount() {
    return Object.values(this.data.pol).filter((r) => r[0] > 0).length;
  }

  // a fine (the police): never below zero; returns how much went
  fine(n) {
    const t = Math.min(this.data.cash, Math.max(0, Math.round(n)));
    if (!t) return 0;
    this.data.cash -= t;
    this.data.spent += t;
    this.save();
    return t;
  }

  // ------------------------------------------------------------ ski hire
  // $ a minute from every shack you own
  hireRate() {
    let r = 0;
    for (const lv of Object.values(this.data.hire)) r += HIRE.rate[lv] || 0;
    return r;
  }

  tillCap() {
    return Math.round(this.hireRate() * HIRE.cap);
  }

  // the shacks take money while you ride (saved now and then)
  hireTick(dt) {
    const r = this.hireRate();
    if (!r) return;
    const cap = this.tillCap();
    if (this.data.till >= cap) return;
    this.tillF = (this.tillF || 0) + (r / 60) * dt;
    const n = Math.floor(this.tillF);
    if (n > 0) {
      this.tillF -= n;
      this.data.till = Math.min(cap, this.data.till + n);
    }
    this.tillSave = (this.tillSave || 0) + dt;
    if (this.tillSave > 20) {
      this.tillSave = 0;
      this.save();
    }
  }

  // open (or upgrade) the shack on this map: returns the new level, or 0
  buyHire(mapId) {
    const lv = this.data.hire[mapId] || 0;
    const cost = HIRE.cost[lv];
    if (cost === undefined || !this.spend(cost)) return 0;
    this.data.hire[mapId] = lv + 1;
    this.save();
    return lv + 1;
  }

  // empty the till into your cash: returns how much
  collect() {
    const n = this.data.till;
    if (!n) return 0;
    this.data.till = 0;
    return this.earn(n, 'h');
  }

  // a job done: 'fares', 'stars5' or 'cargo'; returns the new count
  job(k, n = 1) {
    this.data.jobs[k] = (this.data.jobs[k] || 0) + n;
    this.save();
    return this.data.jobs[k];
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
      this.note('l', pay);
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

  // the monthly challenge: { m, tasks (with prog and done), have } or null
  // when no month is running
  month(day) {
    const m = monthFor(day);
    if (!m) return null;
    if (this.data.month.id !== m.id) {
      this.data.month = { id: m.id, prog: {} };
      this.save();
    }
    const P = this.data.month.prog;
    return { m, have: this.hasCos('wrap', m.wrap), tasks: m.tasks.map((t) => ({ ...t, prog: Math.min(t.n, P[t.id] || 0), done: (P[t.id] || 0) >= t.n })) };
  }

  // something happened: returns { done: [tasks finished], wrap: its id when
  // that was the last of them }
  monthEvent(day, ev, v, mapId) {
    const out = { done: [], wrap: null };
    const M = this.month(day);
    if (!M || M.have) return out;
    const P = this.data.month.prog;
    let moved = false;
    for (const t of M.tasks) {
      if (t.done) continue;
      const step = dailyStep(t, ev, v, mapId);
      if (!step) continue;
      moved = true;
      P[t.id] = Math.min(t.n, (P[t.id] || 0) + step);
      if (P[t.id] >= t.n) out.done.push(t);
    }
    if (!moved) return out;
    if (M.m.tasks.every((t) => (P[t.id] || 0) >= t.n)) {
      this.data.cos.push('wrap:' + M.m.wrap);
      out.wrap = M.m.wrap;
    }
    this.save();
    return out;
  }

  // ------------------------------------------------------------ season pass
  // the season that is on (starting its pass when it is a new one), or null
  season(day) {
    const s = seasonFor(day);
    if (s && this.data.pass.id !== s.id) {
      this.data.pass = freshPass(s.id);
      this.save();
    }
    return s;
  }

  get pearls() {
    return this.data.prl.n;
  }

  // something that earns pass points happened (pass.js, passStep). Returns
  // null when it added nothing, or { add: points, tiers: [{ t, loot }] for
  // each tier reached, bonus: Pearls from past the last tier }
  passEvent(day, kind, v) {
    const s = this.season(day);
    if (!s) return null;
    const p = this.data.pass;
    const add = passStep(p, day, kind, v);
    if (!add) return null;
    const out = { add, tiers: [], bonus: 0 };
    const q = this.data.prl;
    const top = passTierOf(p.pts);
    while (p.t < top) {
      p.t++;
      const loot = tierLoot(s, p.t - 1, p.t);
      q.n += loot.pearls;
      q.e += loot.pearls;
      this.data.crates = Math.min(999, this.data.crates + loot.crates);
      this.data.elite = Math.min(999, this.data.elite + loot.elite);
      for (const k of loot.items) if (!this.data.cos.includes(k)) this.data.cos.push(k);
      out.tiers.push({ t: p.t, loot });
    }
    const lots = p.t >= TIERS ? bonusOf(p.pts) : 0;
    if (lots > p.b) {
      out.bonus = (lots - p.b) * BONUS_PEARLS;
      q.n += out.bonus;
      q.e += out.bonus;
      p.b = lots;
    }
    this.save();
    return out;
  }

  // the first ride of a day: the streak goes on, or starts again if a day was
  // missed. The first time that would happen to a player the one pause they
  // have covers it (a single missed day, and not a one-day streak: there is
  // nothing to save). Returns null if today was already counted, or
  // { n: days in a row, paused, lost: the streak that ended, wrap: just won }
  streakTick(day) {
    const s = this.data.streak;
    if (s.last === day) return null;
    const was = s.n;
    const paused = s.last === day - 2 && !s.p && was >= 2;
    const on = s.last === day - 1 || paused;
    if (paused) s.p = day;
    s.n = on ? was + 1 : 1;
    s.last = day;
    const wrap = s.n >= STREAK_DAYS && !this.hasCos('wrap', STREAK_WRAP);
    if (wrap) this.data.cos.push('wrap:' + STREAK_WRAP);
    this.save();
    return { n: s.n, paused, lost: on ? 0 : was, wrap: wrap ? STREAK_WRAP : null };
  }

  // the streak as it stands today: { n, today: ridden today, atRisk: a day was
  // missed and the pause will cover it, left: pauses left }
  streakNow(day) {
    const s = this.data.streak;
    const gap = day - s.last;
    const atRisk = gap === 2 && !s.p && s.n >= 2;
    return { n: gap <= 1 || atRisk ? s.n : 0, today: gap === 0, atRisk, left: s.p ? 0 : 1 };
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
    // master the ski to wear it (and take it to a tier for that tier's edition)
    if (it.mastery) return it.tier ? this.mastery(it.mastery).tier >= it.tier : this.mastery(it.mastery).max;
    if (it.crate || it.earn || it.pass || it.pearls) return this.data.cos.includes(kind + ':' + id); // only from crates, won, or bought with Pearls
    if (it.lv && (this.data.pr > 0 || this.data.lv >= it.lv)) return true;
    return this.data.cos.includes(kind + ':' + id);
  }

  buyCos(kind, id) {
    const it = itemOf(kind, id);
    if (!it || it.admin || it.mastery || it.crate || it.earn || it.pass || this.hasCos(kind, id)) return 'owned';
    if (it.pearls) {
      // (the Pearl shop: Pearls only, never cash, and only what it has in today)
      if (!inStock(kind + ':' + id, dayNow())) return 'gone';
      const q = this.data.prl;
      if (q.n < it.pearls) return 'poor';
      q.n -= it.pearls;
      q.s += it.pearls;
    } else if (!this.spend(it.price)) return 'poor';
    this.data.cos.push(kind + ':' + id);
    this.data.eq[kind] = id;
    this.save();
    return 'ok';
  }

  // ------------------------------------------------------------ surfboards
  // The surf shop's boards (surfboards.js): bought once, kept with the style
  // items as 'board:<id>'. The four free boards are everyone's.
  hasBoard(id) {
    return this.data.cos.includes('board:' + id);
  }

  buyBoard(id) {
    const it = itemOf('board', id);
    if (!it || this.hasBoard(id)) return 'owned';
    if (!this.spend(it.price)) return 'poor';
    this.data.cos.push('board:' + id);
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
  // (a tier past MASTERED counts once it has been claimed and paid: progress.js)
  mastery(skiId) {
    return masteryOf(this.data.mast[skiId] || 0, tiersClaimed(this.data.chal, skiId));
  }

  // XP on this ski: returns the mastery levels and tiers it reached
  // [{ skiId, lv, tier, pay, crate, elite }]
  addMastery(skiId, n) {
    if (!(n > 0)) return [];
    const before = this.mastery(skiId).lv;
    this.data.mast[skiId] = (this.data.mast[skiId] || 0) + n;
    // (saved now and then by the game, not on every second of riding)
    return this.payMastery(skiId, before);
  }

  // pay every level and tier past `before` that this ski's XP has reached
  payMastery(skiId, before) {
    const after = masteryOf(this.data.mast[skiId] || 0).lv;
    const ups = [];
    for (let lv = before + 1; lv <= after; lv++) {
      const pay = masteryPay(lv);
      this.data.cash += pay;
      this.data.earned += pay;
      this.note('x', pay);
      const crate = masteryCrate(lv);
      if (crate) this.data.crates = Math.min(999, this.data.crates + 1);
      // mastering a ski also gives an Elite crate, and each tier gives more
      const elite = masteryElite(lv);
      this.data.elite = Math.min(999, this.data.elite + elite);
      if (tierOf(lv)) this.data.chal.push(tierKey(lv, skiId));
      ups.push({ skiId, lv, tier: tierOf(lv), pay, crate, elite });
    }
    if (ups.length) this.save();
    return ups;
  }

  // Tiers ridden for but never claimed: the XP was there before the tiers
  // were (riding past MASTERED was always counted), or came from a game page
  // older than them. Claimed and paid now, each one once.
  claimTiers() {
    const ups = [];
    for (const k of Object.keys(this.data.mast)) {
      const m = this.mastery(k);
      if (m.max && !m.top) ups.push(...this.payMastery(k, m.lv));
    }
    return ups;
  }

  mastered() {
    return Object.keys(this.data.mast).filter((k) => this.mastery(k).max).length;
  }

  // how many craft are at this tier or better (1 GOLD, 2 DIAMOND, 3 LEGEND)
  tierCount(n) {
    return Object.keys(this.data.mast).filter((k) => this.mastery(k).tier >= n).length;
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
      this.note('k', r.cash);
    } else {
      const key = r.kind + ':' + r.it.id;
      if (this.data.cos.includes(key)) {
        r.dupe = true;
        r.cash = DUPE_PAY[r.rarity];
        this.data.cash += r.cash;
        this.data.earned += r.cash;
        this.note('k', r.cash);
      } else this.data.cos.push(key);
    }
    this.save();
    return r;
  }

  // riding time toward the next free crate: returns crates earned
  ridden(dt, every) {
    this.data.play += dt;
    this.data.rt += dt;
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

// What the admin's Check rider gets back: the money story in a few numbers.
// b is what the skis, boats and kits they own cost (all bought with cash).
export function checkReport(C, signedIn) {
  const d = C.data;
  let b = 0;
  const own = [];
  for (const id of d.owned) {
    const sk = SKIS.find((s) => s.id === id);
    if (!sk || sk.admin) continue;
    // (a price that went up counts at the lowest it ever sold for, so an early
    // buyer is not charged the new price)
    const pr = Math.min(sk.price || 0, sk.was ?? Infinity);
    b += pr;
    if (pr > 0) own.push([pr, id]);
  }
  for (const [id, st] of Object.entries(d.trimx)) {
    const sk = SKIS.find((s) => s.id === id);
    for (let i = (sk ? trimxBase(sk) : 0) + 1; i <= st; i++) if (TRIMX[i]) b += TRIMX[i].price || 0;
  }
  own.sort((x, y) => y[0] - x[0]);
  const zs = d.zs || { t: 0, e: 0, r: 0 };
  return {
    v: 1,
    e: d.earned, c: d.cash, b, sp: d.spent, tk: d.took,
    rs: Math.round(Math.max(zs.r + d.rt, d.freeN * CRATE_EVERY + d.play)),
    lv: d.lv, pr: d.pr, rc: d.stats.races, gd: d.stats.golds, sy: d.stats.sprays,
    src: d.src, zt: zs.t, ze: zs.e, tp: d.tamp, ta: d.tampAt,
    ac: signedIn ? 1 : 0, top: own.slice(0, 3).map((o) => o[1]),
  };
}

export const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
