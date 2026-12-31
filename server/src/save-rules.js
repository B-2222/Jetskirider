// Is this save possible? The server runs the game's own rules (prices, pay,
// levels, crates: straight from ../../src) over the last save it has and the
// new one, and only lets through what could have happened in between.
//
// Money comes in two kinds:
//  - exact: one-offs (missions, challenges, the trick book), level-ups,
//    mastery, dailies, the hire till and the admin's signed gifts. The server
//    works out what each should have paid.
//  - by riding: tricks, races, soaks, jobs, crates, and anything the exact
//    part cannot explain. This comes out of a "bank" that fills with real time,
//    at well over what the best riders have ever made.
//  - the 4WD tracks: riding money as well, and on top of that never more
//    than the finishes counted in the save pay (see the tracks' part of judge).
// Anything past that is taken back off, and noted for the admin (flags).
//
// The season pass and Pearls (src/pass.js) are worked out here, not taken on
// trust: pass points come in no faster than a day's riding, dailies and streak
// can give; tiers follow from points; Pearls, crates and pass items follow
// from tiers; Pearl shop items have to be paid for in Pearls; and "bought"
// Pearls (none are sold today) are only ever added by the server itself.
//
// When craft, prices or pay change in the game, deploy the server as well
// (server/README.md): a craft it has never heard of is kept, and noted.
import { Career, HIRE, START_CASH, START_SKI, REFUND_MAX, CASH_PER_POINT } from '../../src/career.js';
import { SKIS, TRIMX, trimxBase } from '../../src/specs.js';
import { itemOf } from '../../src/cosmetics.js';
import { payLift } from '../../src/surfboards.js';
import { MISSIONS, TRICK_SCHOOL, BIKE_SCHOOL } from '../../src/missions.js';
import { BOOK, BOOK_ENTRY_PAY, BOOK_PAGE_PAY, CHALLENGES, CRATE_EVERY, CRATE_PRICE, ELITE_PRICE, DUPE_PAY, masteryOf, masteryPay, masteryCrate, masteryElite, tiersClaimed, pageDone } from '../../src/progress.js';
import { MAX_LEVEL, PRESTIGE_BONUS, levelPay, xpFor } from '../../src/levels.js';
import { dayNow, weekOf, streakPay, MONTHS, STREAK_DAYS, SWEEP_PAY } from '../../src/daily.js';
import { TRAILS, trackMedal, trackPay } from '../../src/rangetracks.js';
import { stockedBetween } from '../../src/pearlshop.js';
import { seasonOf, tierOf, bonusOf, tierLoot, passTier, freshPass, TIERS, PTS, PASS_DAY_MAX, PASS_DAY_OTHER, BONUS_PEARLS } from '../../src/pass.js';

// riding money: the best players averaged up to $34,000 a minute when a trick
// point paid $0.06. Nearly all of that is trick cash, so these ceilings go up
// and down with what a point pays (LIFT: 1 at $0.06), and stay the same
// distance above the best real riders.
const LIFT = Math.max(1, CASH_PER_POINT / 0.06);
export const RATE = Math.round(40000 * LIFT); // $ a minute of real time (more with prestige stars)
export const BURST = Math.round(400000 * LIFT); // how full the bank gets
export const DAY_MAX = Math.round(8e6 * LIFT); // and at most this in a day
export const FIRST_MAX = Math.round(3e6 * LIFT); // a guest's progress moving into a new account
export const XP_RATE = 9000, XP_BURST = 150000; // XP a minute
export const MAST_RATE = 15000, MAST_BURST = 60000; // mastery XP a minute
const DAILY_MAX = 3 * 4000 + SWEEP_PAY + streakPay(10);
// (src/tutorial.js, src/trackschool.js, src/surfschool.js, and Trick School's three lessons: src/firstride.js)
const SCHOOLS = { 'tut-4wd': 2500, 'tut-trk': 2500, 'tut-surf': 1500, ...Object.fromEntries(TRICK_SCHOOL.map((l) => [l.id, l.pay])) };
const DAY_MS = 86400000;
// 4WD tracks: seconds of driving kept in hand for finishes (a finish takes at
// least its track's floor time out of it: rangetracks.js min)
export const TRACK_CLOCK = 1200;
const TRACKS = [...TRAILS].sort((a, b) => b.pay - a.pay);

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const added = (from, to) => { const s = new Set(from); return to.filter((x) => !s.has(x)); };
const union = (a, b) => [...new Set([...a, ...b])];
// (Bike School, src/bikeschool.js: paid once, when all seven lessons are passed)
SCHOOLS[BIKE_SCHOOL.id] = BIKE_SCHOOL.pay;

// a save as the server reads it: the game's own clean-up, and for saves from
// before money was tracked by source, the rest counted as 'old' (as the game does)
export function read(raw) {
  const d = Career.clean(raw);
  if (!d.zs) d.src.old = Math.max(0, d.earned - (sum(d.src) - (d.src.old || 0)));
  return d;
}

// the notes kept with a save: off (what its cash is out by against earned,
// spent and taken: 0 for nearly everyone), the bank, and today's totals
export function notesFor(d, now) {
  return { off: d.cash - (START_CASH + d.earned - d.spent - d.took), bank: BURST, at: now, day: dayNow(), dd: 0, td: 0 };
}

// levels gone up between two saves (prestige starts again at 1), and the XP it took
export function climb(P, N) {
  const lvs = [];
  let pr = P.pr, lv = P.lv, xp = -P.xp;
  while ((pr < N.pr || (pr === N.pr && lv < N.lv)) && lvs.length < 700) {
    if (lv >= MAX_LEVEL) {
      pr++;
      lv = 1;
      xp = Math.max(0, xp);
      continue;
    }
    xp += xpFor(lv);
    lvs.push(++lv);
  }
  return { lvs, xp: Math.max(0, xp + N.xp) };
}

const isFresh = (N) => N.earned === 0 && N.spent === 0 && N.cash <= START_CASH && N.owned.length <= 1 && N.lv === 1 && N.pr === 0 && !N.cos.length && !N.crates && !N.elite;

// P: the last save (read()), or null for a new account. M: its notes. raw: the
// new save as sent. gifts: { cash, xp } the admin's signed gifts in it.
// Returns { stale: true } if it does not follow on from the last one, or
// { d, changed, notes, flags }: d is the save to keep.
export function judge(P, M, raw, now, gifts = {}) {
  const N = read(raw);
  const flags = [];
  const flag = (why, note) => flags.push([why, String(note)]);
  const first = !P;
  if (first) {
    P = read(null);
    P.src = {};
    M = { off: 0, bank: Math.min(FIRST_MAX, BURST + (N.rt / 60) * RATE), at: now, day: dayNow(), dd: 0, td: 0 };
    // (saves from before spending was tracked have less cash than it adds up to)
    M.off = Math.min(REFUND_MAX, N.cash - (START_CASH + N.earned - N.spent - N.took));
  } else {
    M = { ...M };
    // the admin reset it, or they started again
    if (isFresh(N) && P.earned > 0) return { d: N, changed: false, notes: { ...M, off: 0 }, flags: [] };
    // (a game page from before the 4WD tracks sends neither their finishes
    // nor their money's source: carried over, and not called a change, or it
    // would be sent round and round)
    if (!raw || raw.trk === undefined) {
      N.trk = { w: P.trk.w, n: { ...P.trk.n } };
      if (P.src.w) N.src.w = Math.max(N.src.w || 0, P.src.w);
    }
    if (N.earned < P.earned || N.spent < P.spent || N.took < P.took) return { stale: true };
    for (const k in P.src) if ((N.src[k] || 0) < P.src[k]) return { stale: true };
  }
  const star = 1 + N.pr * PRESTIGE_BONUS;
  // real time since the last save (a guest's: the time they say they have ridden)
  const secs = first ? Math.min(N.rt, 40 * 3600) + 600 : Math.max(0, Math.min(30 * DAY_MS, now - M.at)) / 1000;
  const mins = secs / 60;
  const today = dayNow();
  const days = Math.max(0, today - M.day);
  let changed = false;

  // nothing you have is ever lost by a save
  const keep = (k, v) => {
    if (v.length !== N[k].length) {
      N[k] = v;
      changed = true;
    }
  };
  // (a game page from before the streak wraps, the pass or the surf shop's
  // boards drops them from what it sends: put back without calling it a change, or it would be sent round and round)
  // (quiet: what is kept is not what was sent, but the game is not told to
  // take it back, as an old page would only drop it again)
  let quiet = false;
  const won = (k) => {
    const it = itemOf(...k.split(':')) || {};
    return !!(it.earn || it.pass || it.pearls) || k.startsWith('board:');
  };
  const had = N.cos.length;
  N.cos = union(N.cos, P.cos.filter(won));
  if (N.cos.length !== had) quiet = true;
  for (const k of ['owned', 'cos', 'book', 'chal']) keep(k, union(P[k], N[k]));
  // (nor is mastery XP: a game page from before the tiers keeps at most
  // 1,033,000 for a craft and would cut back what was ridden past that,
  // toward LEGEND. A save that follows on never has less.)
  for (const k in P.mast) {
    if ((N.mast[k] || 0) < P.mast[k]) {
      N.mast[k] = P.mast[k];
      changed = true;
    }
  }

  // ------------------------------------------------------------ streak and month
  // days that can have been ridden since the last save (a day over, for a
  // clock that is a little out)
  const since = first ? Infinity : Math.max(0, Math.min(N.streak.last - P.streak.last, days + 2));
  const sameMonth = !first && P.month.id === N.month.id;
  if (!first) {
    if (P.streak.p) N.streak.p = P.streak.p; // the one pause stays used
    if (P.month.id > N.month.id) N.month = { id: P.month.id, prog: { ...P.month.prog } };
    else if (sameMonth) for (const k in P.month.prog) N.month.prog[k] = Math.max(N.month.prog[k] || 0, P.month.prog[k]);
    if (N.streak.n > Math.max(P.streak.n + since, 1)) {
      flag('streak', N.streak.n + ' days, ' + (P.streak.n + since) + ' possible');
      N.streak.n = Math.max(P.streak.n + since, 1);
      changed = true;
    }
  }
  {
    // riding time in the month: no more than was ridden
    const had = (sameMonth && P.month.prog.ride) || 0;
    const could = had + (first ? N.rt : Math.max(0, Math.min(N.rt - P.rt, secs))) + 120;
    if ((N.month.prog.ride || 0) > could) {
      flag('month', Math.round(N.month.prog.ride) + ' s ridden, ' + Math.round(could) + ' possible');
      N.month.prog.ride = could;
      changed = true;
    }
  }
  const wonOk = (it) => {
    if (it.earn === 'streak') return first ? N.rt >= 60 : P.streak.n + since >= STREAK_DAYS;
    const m = MONTHS.find((x) => x.id === it.earn);
    // (a week over, for somebody who finished it with no connection)
    return !!m && N.month.id === m.id && today >= m.from - 1 && today <= m.to + 7 && m.tasks.every((t) => (N.month.prog[t.id] || 0) >= t.n);
  };
  // ------------------------------------------------------------ season pass
  let passLoot = { pearls: 0, crates: 0, elite: 0, items: [] };
  {
    // a game page from before the pass, or a device that is behind: what is
    // here stays (pass and Pearls only ever go up)
    if (!first && P.pass.id && (N.pass.id < P.pass.id || (N.pass.id === P.pass.id && N.pass.pts < P.pass.pts))) {
      N.pass = { ...P.pass };
      quiet = true;
    }
    if (!first && (N.prl.e < P.prl.e || N.prl.s < P.prl.s)) {
      N.prl = { ...P.prl };
      quiet = true;
    }
    const S = seasonOf(N.pass.id);
    if (!S) {
      if (N.pass.id) (N.pass = freshPass()), (changed = true);
    } else {
      const same = !first && P.pass.id === N.pass.id;
      const base = same ? P.pass.pts : 0;
      // points: a day gives PASS_DAY_MAX at most, and the riding part of it
      // takes that many minutes really ridden (pp: points taken today)
      const open = today >= S.from - 1 && today <= S.to + 1;
      const dayN = first ? Math.max(1, Math.min(today - S.from + 1, 400)) : days + 1;
      const pp = same ? M.pp || 0 : 0;
      const rodeMin = (first ? N.rt : Math.max(0, Math.min(N.rt - P.rt, secs))) / 60;
      const room = !open ? 0 : Math.max(0, Math.floor(Math.min(dayN * PASS_DAY_MAX + 20 - pp, dayN * PASS_DAY_OTHER + Math.min(rodeMin + 2, dayN * PTS.rideMax) * PTS.ride)));
      if (N.pass.pts - base > room) {
        flag('pass', N.pass.pts - base + ' points, ' + room + ' possible');
        N.pass.pts = base + room;
        changed = true;
      }
      M.pp = Math.max(0, pp - days * PASS_DAY_MAX) + (N.pass.pts - base);
      // tiers follow from points, never ahead of them and never back
      const t0 = same ? P.pass.t : 0, b0 = same ? P.pass.b : 0;
      const tMax = tierOf(N.pass.pts), bMax = tMax >= TIERS ? bonusOf(N.pass.pts) : 0;
      const t = Math.max(t0, Math.min(N.pass.t, tMax)), b = Math.max(b0, Math.min(N.pass.b, bMax));
      if (t !== N.pass.t || b !== N.pass.b) (N.pass.t = t), (N.pass.b = b), (changed = true);
      passLoot = tierLoot(S, t0, t);
      passLoot.pearls += (b - b0) * BONUS_PEARLS;
    }
    // Pearls: earned only on the pass, and none are sold (b is the server's)
    const peMax = (first ? 0 : P.prl.e) + passLoot.pearls;
    if (N.prl.e > peMax) {
      flag('pearls', N.prl.e + ' earned, ' + peMax + ' possible');
      N.prl.e = peMax;
      changed = true;
    }
    const bought = first ? 0 : P.prl.b;
    if (N.prl.b !== bought) (N.prl.b = bought), (changed = true);
  }
  for (const k in P.missions) if (!N.missions[k]) (N.missions[k] = true), (changed = true);
  for (const k in P.trimx) if ((N.trimx[k] || 0) < P.trimx[k]) (N.trimx[k] = P.trimx[k]), (changed = true);
  for (const k in P.hire) if ((N.hire[k] || 0) < P.hire[k]) (N.hire[k] = P.hire[k]), (changed = true);
  for (const k in P.mast) if ((N.mast[k] || 0) < P.mast[k]) (N.mast[k] = P.mast[k]), (changed = true);
  if (N.pr < P.pr || (N.pr === P.pr && N.lv < P.lv)) {
    N.pr = P.pr;
    N.lv = P.lv;
    N.xp = P.xp;
    changed = true;
  }

  // ------------------------------------------------------------ what it earned
  const got = (k) => Math.max(0, (N.src[k] || 0) - (P.src[k] || 0));
  let riding = 0;
  const exact = (k, most) => {
    const over = got(k) - most;
    if (over > 0) riding += over;
  };
  const up = climb(P, N);
  const xpOk = up.xp <= XP_BURST + mins * XP_RATE * 1.5 + (gifts.xp || 0);
  if (!xpOk) flag('xp', up.xp + ' XP in ' + mins.toFixed(1) + ' min');
  // (the tiers past MASTERED, levels 11 to 13, count from when the save
  // claims them, and only if the XP is there: src/progress.js. So XP ridden
  // before there were tiers is paid for when the new game claims it, once.)
  const mast = []; // [levels and tiers reached]
  let mastXp = 0;
  const mastLv = (D, k) => masteryOf(D.mast[k] || 0, tiersClaimed(D.chal, k)).lv;
  for (const k in N.mast) {
    mastXp += N.mast[k] - (P.mast[k] || 0);
    for (let lv = mastLv(P, k) + 1; lv <= mastLv(N, k); lv++) mast.push(lv);
  }
  const mastOk = mastXp <= MAST_BURST + mins * MAST_RATE;
  if (!mastOk) flag('mastery', Math.round(mastXp) + ' mastery XP in ' + mins.toFixed(1) + ' min');
  const newM = Object.keys(N.missions).filter((k) => !P.missions[k]);
  const newC = CHALLENGES.filter((c) => N.chal.includes(c.id) && !P.chal.includes(c.id));
  const newB = added(P.book, N.book).filter((id) => BOOK.some((p) => p.entries.some((e) => p.map + ':' + e.id === id)));
  const pages = BOOK.filter((p) => pageDone(p, N.book) && !pageDone(p, P.book)).length;
  let rate = 0;
  for (const lv of Object.values(N.hire)) rate += HIRE.rate[lv] || 0;
  M.dd = Math.max(0, M.dd - days * DAILY_MAX);
  const daily = Math.min(got('d'), (first ? Math.max(1, N.streak.n) : 2) * DAILY_MAX - M.dd);

  exact('m', newM.reduce((a, id) => a + (SCHOOLS[id] || (MISSIONS.find((m) => m.id === id) || { pay: 0 }).pay), 0));
  exact('c', newC.reduce((a, c) => a + c.pay, 0));
  exact('b', newB.length * BOOK_ENTRY_PAY + pages * BOOK_PAGE_PAY);
  exact('l', xpOk ? up.lvs.reduce((a, lv) => a + levelPay(lv), 0) : 0);
  exact('x', mastOk ? mast.reduce((a, lv) => a + masteryPay(lv), 0) : 0);
  exact('d', Math.max(0, daily));
  exact('h', P.till + rate * (mins + 1) + (first ? rate * HIRE.cap : 0) - N.till);
  exact('g', first ? 1e6 : gifts.cash || 0);
  // (from before sources were kept: set once, by read(), and never more after that)
  exact('old', 0);
  for (const k of ['t', 'r', 's', 'j', 'k', 'v', 'a', 'o']) riding += got(k);

  // ------------------------------------------------------------ 4WD tracks
  // (src/rangetracks.js, src/course.js) A track pays at its finish: in full
  // for the week's first finish of it, less for each repeat, more for a medal
  // time. The save counts the week's finishes of each track. Here they are
  // held to the week it really is, and to the time a finish takes: a clock
  // that fills with real time, as the bank does. The money is held to what
  // the finishes that are left pay.
  let trackOver = 0;
  {
    const rodeS = first ? 0 : Math.max(0, Math.min(N.rt - P.rt, secs));
    M.ws = first ? secs : Math.min(TRACK_CLOCK + rodeS, (Number.isFinite(M.ws) ? M.ws : TRACK_CLOCK) + secs);
    // the week the new finishes count in (w0), how many it had already, and
    // how many more the save says. A new week starts when the save says so,
    // if it can be that week yet (a day early, for a clock that is out: it is
    // the same week when Monday comes, so nothing is won by it).
    const same = N.trk.w === P.trk.w, fresh = N.trk.w > P.trk.w && N.trk.w <= weekOf(today + 1);
    const w0 = same || fresh ? N.trk.w : Math.max(P.trk.w, weekOf(today));
    const had = w0 === P.trk.w ? P.trk.n : {};
    const said = N.trk.w < P.trk.w ? {} : N.trk.n;
    const more = (id) => Math.max(0, (said[id] || 0) - (same ? had[id] || 0 : 0));
    const n = {};
    for (const id of union(Object.keys(had), Object.keys(said))) n[id] = (had[id] || 0) + more(id); // (a track this server has not heard of: kept as sent)
    let most = 0, done = 0, late = 0;
    for (const T of TRACKS) {
      const key = 'trk-' + T.id;
      // a best time that no car can drive is not kept
      if (N.races[key] && N.races[key].best < T.min) {
        flag('track', T.id + ' in ' + N.races[key].best + ' s');
        if (P.races[key]) N.races[key] = { ...P.races[key] };
        else delete N.races[key];
        changed = true;
      }
      // (a finish leaves a time behind it; and none of them paid for a better
      // medal than the best time ever got)
      const r = N.races[key];
      const medal = r ? Math.min(r.medal, trackMedal(T, r.best)) : -1;
      let runs = r ? more(T.id) : 0, at = had[T.id] || 0;
      late += more(T.id) - runs;
      for (; runs > 0 && M.ws >= T.min; runs--, done++) {
        M.ws -= T.min;
        most += trackPay(T, medal, at++, star);
      }
      late += runs;
      n[T.id] = at;
      if (!at) delete n[T.id];
    }
    trackOver = Math.max(0, got('w') - most);
    if (trackOver > 0 || late > 0) flag('track', '$' + got('w') + ' from the 4WD tracks, $' + most + ' for ' + done + ' finishes' + (late ? ', ' + late + ' more not counted' : ''));
    if (N.trk.w !== w0 || Object.keys(n).length !== Object.keys(N.trk.n).length || Object.keys(n).some((id) => n[id] !== N.trk.n[id])) {
      N.trk = { w: w0, n };
      changed = true;
    }
    riding += got('w') - trackOver;
  }
  riding += Math.max(0, N.earned - P.earned - Object.keys(N.src).reduce((a, k) => a + got(k), 0));
  M.dd += Math.max(0, Math.min(got('d'), daily));

  // ...against what the time allows
  // (fuller than a burst only for time really ridden since: somebody who lost
  // the server for an hour and kept riding has an hour's money to bring in)
  const rode = Math.max(0, Math.min(N.rt - P.rt, secs)) / 60;
  // (a board from the surf shop scores higher on every wave, so its owner
  // makes more a minute than anyone on a free board can: the ceilings go up
  // by what a perfect rider gains on the best board the last save had,
  // surfboards.js payLift. A board bought since counts from the next save.)
  const lift = star * payLift(P.cos);
  M.bank = first ? M.bank : Math.min((BURST + rode * RATE) * lift, M.bank + mins * RATE * lift);
  M.td = Math.max(0, M.td - days * DAY_MAX);
  const room = Math.max(0, Math.min(M.bank, first ? Infinity : DAY_MAX * lift - M.td));
  let over = Math.max(0, Math.ceil(riding - room));
  if (over > 0) flag('earned', '$' + Math.round(riding) + ' by riding in ' + mins.toFixed(1) + ' min, $' + over + ' over');
  M.bank = Math.max(0, M.bank - riding + over);
  M.td += riding - over;
  // (and 4WD track money with no finish behind it goes back whole)
  over += trackOver;

  // ------------------------------------------------------------ what it bought
  const buys = [];
  const price = (s) => Math.min(s.price || 0, s.was ?? Infinity);
  for (const id of added(P.owned, N.owned)) {
    const s = SKIS.find((x) => x.id === id);
    if (s && s.admin) (N.owned = N.owned.filter((x) => x !== id)), (changed = true);
    else if (s && price(s) > 0) buys.push({ cost: price(s), undo: () => (N.owned = N.owned.filter((x) => x !== id)) });
  }
  for (const [id, st] of Object.entries(N.trimx)) {
    const s = SKIS.find((x) => x.id === id);
    const from = Math.max(s ? trimxBase(s) : 0, P.trimx[id] || 0);
    for (let i = from + 1; i <= st; i++) if (TRIMX[i]) buys.push({ cost: TRIMX[i].price || 0, undo: () => (N.trimx[id] = Math.min(N.trimx[id], i - 1)) });
  }
  const crateItems = [];
  const pearlBuys = [];
  for (const key of added(P.cos, N.cos)) {
    const it = itemOf(...key.split(':'));
    if (!it) continue;
    const drop = () => (N.cos = N.cos.filter((x) => x !== key));
    if (it.admin || it.mastery) drop(), (changed = true);
    else if (it.pass) {
      // a pass item: the tier it sits on has been reached, in its season
      // (a guest's save moving in may bring one from a season that is over)
      const w = passTier(key);
      const ok = !!w && N.pass.id === w.s.id && N.pass.t >= w.t;
      if (!ok && !(first && w && today > w.s.to && N.rt >= 7200)) flag('not won', key), drop(), (changed = true);
    } else if (it.pearls) {
      // the Pearl shop: only what it had in since the last save (a day either
      // side, for a clock that is out; a guest's save moving in may bring
      // things from any day)
      if (!first && !stockedBetween(key, M.day - 1, today + 1)) flag('not in shop', key), drop(), (changed = true);
      else pearlBuys.push({ cost: it.pearls, undo: drop });
    }
    else if (it.earn) {
      // (a guest's save moving in may bring one won in an earlier month)
      if (!wonOk(it) && !(first && N.rt >= 7200)) flag('not won', key), drop(), (changed = true);
    } else if (it.crate) crateItems.push(drop);
    else if (it.price > 0) buys.push({ cost: it.price, undo: drop });
  }
  for (const [map, lv] of Object.entries(N.hire)) for (let i = (P.hire[map] || 0) + 1; i <= lv; i++) buys.push({ cost: HIRE.cost[i - 1] || 0, undo: () => (N.hire[map] = Math.min(N.hire[map], i - 1)) });
  buys.sort((a, b) => a.cost - b.cost);
  let need = buys.reduce((a, b) => a + b.cost, 0);
  const takeBack = (b) => {
    b.undo();
    need -= b.cost;
    changed = true;
  };
  // (an account's spending starts with the guest save's; old ones did not keep it)
  const untracked = first ? Math.max(0, -M.off) : 0;
  let spent = N.spent - P.spent + untracked;
  if (need > spent) {
    flag('unpaid', '$' + need + ' of new things, $' + spent + ' spent');
    while (buys.length && need > spent) takeBack(buys.pop());
  }

  // the Pearl shop: paid for in Pearls, and no more Pearls held than add up
  {
    pearlBuys.sort((a, b) => a.cost - b.cost);
    let pNeed = pearlBuys.reduce((a, b) => a + b.cost, 0);
    // (and nobody spends Pearls they were never paid)
    const s0 = first ? 0 : P.prl.s;
    const canSpend = Math.max(0, N.prl.e + N.prl.b - s0);
    if (N.prl.s - s0 > canSpend) {
      flag('pearls spent', N.prl.s - s0 + ' spent, ' + canSpend + ' held');
      N.prl.s = s0 + canSpend;
      changed = true;
    }
    const pSpent = N.prl.s - s0;
    if (pNeed > pSpent) {
      flag('unpaid pearls', pNeed + ' Pearls of new things, ' + pSpent + ' spent');
      while (pearlBuys.length && pNeed > pSpent) {
        const b = pearlBuys.pop();
        b.undo();
        pNeed -= b.cost;
      }
      changed = true;
    }
    const held = Math.max(0, N.prl.e + N.prl.b - N.prl.s);
    if (N.prl.n > held) {
      flag('pearls held', N.prl.n + ' held, ' + held + ' adds up');
      N.prl.n = held;
      changed = true;
    }
  }

  // the money over the top goes: out of cash, or by handing back what it bought
  if (over > 0) {
    changed = true;
    const down = over;
    while (N.cash < over && buys.length) {
      const b = buys.pop();
      takeBack(b);
      N.cash += b.cost;
      N.spent = Math.max(P.spent, N.spent - b.cost);
    }
    N.cash = Math.max(0, N.cash - over);
    N.earned -= down;
    let left = down - trackOver;
    if (trackOver > 0) N.src.w -= trackOver;
    for (const k of ['t', 'k', 'o', 'j', 'w', 'r', 's', 'v', 'a', 'g', 'x', 'l', 'h', 'm', 'c', 'b', 'd', 'old']) {
      const c = Math.min(left, got(k));
      if (!c) continue;
      N.src[k] -= c;
      left -= c;
    }
    spent = N.spent - P.spent + untracked;
  }

  // cash has to add up: what you started with, plus earned, less spent and taken
  const most = START_CASH + N.earned - N.spent - N.took + M.off;
  if (N.cash > most) {
    flag('cash', '$' + N.cash + ' held, $' + Math.max(0, most) + ' adds up');
    N.cash = Math.max(0, most);
    changed = true;
  }

  // ------------------------------------------------------------ crates
  const freeMax = Math.floor((P.play + Math.min(N.rt - P.rt, secs + 300) + 60) / CRATE_EVERY) + 1;
  const free = first ? Math.floor(N.rt / CRATE_EVERY) + 60 : Math.max(0, Math.min(N.freeN - P.freeN, freeMax));
  const spare = Math.max(0, spent - need);
  const elites = free + mast.reduce((a, lv) => a + masteryElite(lv), 0) + passLoot.elite;
  const gain = passLoot.crates + free + up.lvs.filter((lv) => lv % 5 === 0).length + newC.reduce((a, c) => a + c.crates, 0) + pages + mast.filter((lv) => masteryCrate(lv)).length + elites - free + days + 1;
  const may = P.crates + P.elite + gain + Math.floor(spare / CRATE_PRICE) + 2;
  if (crateItems.length + N.crates + N.elite > may) {
    flag('crates', crateItems.length + ' items, ' + (N.crates + N.elite) + ' waiting, ' + may + ' possible');
    let cut = crateItems.length + N.crates + N.elite - may;
    for (const k of ['elite', 'crates']) {
      const c = Math.min(cut, N[k]);
      N[k] -= c;
      cut -= c;
    }
    while (cut-- > 0 && crateItems.length) crateItems.pop()();
    changed = true;
  }
  const eliteMay = P.elite + elites + Math.floor(spare / ELITE_PRICE) + 1;
  if (N.elite > eliteMay) {
    flag('elite', N.elite + ' waiting, ' + eliteMay + ' possible');
    N.crates = Math.min(999, N.crates + N.elite - eliteMay);
    N.elite = eliteMay;
    changed = true;
  }
  const opened = Math.max(0, may - crateItems.length - N.crates - N.elite);
  if (got('k') > opened * DUPE_PAY.mythic) flag('crate cash', '$' + got('k') + ' from at most ' + opened + ' crates');

  // craft or style items this server does not know yet: kept, and noted
  const strange = [
    ...(Array.isArray(raw.owned) ? raw.owned : []).filter((id) => typeof id === 'string' && !SKIS.some((s) => s.id === id)),
    ...(Array.isArray(raw.cos) ? raw.cos : []).filter((k) => typeof k === 'string' && !itemOf(...k.split(':')) && k !== 'jet:rainbow' && k !== 'tag:rainbow'),
  ];
  if (strange.length) flag('unknown items', strange.slice(0, 5).join(', ').slice(0, 80));

  if (!N.owned.includes(START_SKI)) N.owned.unshift(START_SKI);
  M.at = now;
  M.day = today;
  return { d: N, changed, quiet: quiet && !changed, notes: M, flags };
}
