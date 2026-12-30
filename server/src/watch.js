// Anti-cheat, log only. This file never changes a save, a score or a lobby and
// never turns anybody away: it only writes notes for the admin to look through
// (the CHEAT WATCH list, src/admin-watch.js). What is really enforced is in
// save-rules.js and boards.js, and works the same with this switched off.
//
// The off switch: the button in that list, or
//   npx wrangler d1 execute jetski --remote --command "INSERT OR REPLACE INTO settings VALUES ('watch','off')"
// It takes up to 20 seconds everywhere.
//
// Nothing in here may ever break a save: every way in catches its own errors.
import { SKIS } from '../../src/specs.js';
import { itemOf } from '../../src/cosmetics.js';
import { shopBoard } from '../../src/surfboards.js';
import { PRESTIGE_BONUS } from '../../src/levels.js';
import { dayNow } from '../../src/daily.js';
import { RATE, FIRST_MAX, XP_RATE, XP_BURST, MAST_RATE, MAST_BURST, climb } from './save-rules.js';

export const ADMIN_CRAFT = new Set(SKIS.filter((s) => s.admin).map((s) => s.id));
const nameOf = (id) => (SKIS.find((s) => s.id === id) || { name: id }).name;
const adminItem = (k) => typeof k === 'string' && (itemOf(...k.split(':')) || {}).admin === true;
const big = (n) => Math.round(n).toLocaleString('en-US');
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);

let sw = { at: 0, on: true };
export async function watching(env, fresh) {
  if (fresh || Date.now() - sw.at > 20000) sw = { at: Date.now(), on: (await env.DB.prepare("SELECT v FROM settings WHERE k = 'watch'").first('v')) !== 'off' };
  return sw.on;
}

// list: [[why, note]]. One line for each player, day and reason, with a count
export async function note(env, uid, list) {
  try {
    if (!list.length || !(await watching(env))) return;
    const now = Date.now();
    await env.DB.batch(list.map(([why, text]) => env.DB.prepare('INSERT INTO flags (uid, day, why, note, t) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (uid, day, why) DO UPDATE SET times = times + 1, note = excluded.note, t = excluded.t').bind(uid, dayNow(), why, String(text).slice(0, 200), now)));
  } catch (e) {
    console.error('watch', e && e.message);
  }
}

// A save that just went through. P: the one before (read()), null for the
// first. raw: what was sent. N: what was kept. was, m: the old notes and the
// new ones (the day's totals go in m.w). Returns [[why, note]]
export function lookSave({ P, raw, N, was, m, now, giftXp = 0, had = [] }) {
  try {
    const out = [];
    // the admin's own craft and styles. (Already taken back out of a save)
    const ids = new Set((Array.isArray(raw.owned) ? raw.owned : []).filter((id) => ADMIN_CRAFT.has(id)));
    for (const id of ADMIN_CRAFT) if ((N.mast[id] || 0) > ((P && P.mast[id]) || 0)) ids.add(id);
    const left = (there) => (there ? ' is in their save' : ' was in their save (taken out)');
    if (ids.size) out.push(['admin craft', [...ids].map(nameOf).join(', ') + left([...ids].some((id) => N.owned.includes(id) || !raw.owned.includes(id)))]);
    const cos = (Array.isArray(raw.cos) ? raw.cos : []).filter(adminItem);
    if (cos.length) out.push(['admin style', cos.slice(0, 4).join(', ') + left(cos.some((k) => N.cos.includes(k)))]);

    // changed outside the game (the save's own seal)
    if (N.tamp > (P ? P.tamp : 0)) out.push(['edited save', 'changed outside the game, ' + N.tamp + (N.tamp === 1 ? ' time' : ' times')]);

    // a whole day's XP: the save rules look at one save at a time, so many
    // smaller jumps would get past them
    const day = dayNow();
    const w = was && was.w && was.w.day === day ? { ...was.w } : { day, at: (was && was.at) || now, xp: 0, mx: 0 };
    if (P) {
      const mins = Math.max(0, now - w.at) / 60000;
      w.xp += Math.max(0, climb(P, N).xp - giftXp);
      w.mx += Math.max(0, sum(N.mast) - sum(P.mast));
      if (w.xp > XP_BURST + mins * XP_RATE * 1.5 && !had.includes('xp')) out.push(['xp today', big(w.xp) + ' XP in ' + big(mins) + ' min, level ' + N.lv]);
      if (w.mx > MAST_BURST + mins * MAST_RATE && !had.includes('mastery')) out.push(['mastery today', big(w.mx) + ' mastery XP in ' + big(mins) + ' min']);
    }
    m.w = w;

    // money from before the server kept it honest: more than riding could have
    // made in the time, not counting your gifts. Noted once, and not judged
    if (was && was.om) m.om = 1;
    else {
      const src = N.src || {}, gifts = (src.g || 0) + (src.a || 0);
      const most = FIRST_MAX + (N.rt / 60) * RATE * (1 + N.pr * PRESTIGE_BONUS);
      if (N.earned - gifts > most) out.push(['old money', '$' + big(N.cash) + ' held, $' + big(N.earned - gifts) + ' earned in ' + (N.rt / 3600).toFixed(1) + ' hours ridden']);
      m.om = 1;
    }
    return out;
  } catch (e) {
    console.error('watch save', e && e.message);
    return [];
  }
}

// The best anybody has really done (17 December 2026). A race 15% quicker, or
// more points than this, is worth a look
const FASTEST = { 'race-bay': 44.3, 'race-reef': 55.4, 'race-lake': 55, 'race-storm': 75.4, 'race-gorge': 47.3, 'race-beach': 56.1, 'race-harbour': 54.5, 'mx-bike': 51.9, 'mx-4wd': 67.8 };
const TRICKS = 300000;
export const BIG_TRICK = 100000;

// How long a barrel is worth a look. A surf shop board made for the barrel
// stays in one longer, so it gets more room, by how well it holds one (its
// tube number, surfboards.js). Measured 2026-12-31 with a test rider that
// never leaves the barrel: 19.2 s at most on the free shortboard, 20.3 s on
// the Keyhole and 21.0 s on the Black Opal. kind: the board the score names,
// which is a shop board only when the save owns it (boards.js)
export const longBarrel = (kind) => 21 + 3 * ((shopBoard(kind) || {}).tube || 0);

// a score that went on. before: their best this week until now (null: none, or
// not looked up), rt: seconds ridden, kind: the board or craft it names
export function lookScore(board, v, before, rt, kind = '') {
  const out = [];
  if (FASTEST[board] && v < FASTEST[board] * 0.85) out.push(['fast time', board + ' in ' + v + ' s (the best so far is about ' + FASTEST[board] + ' s)']);
  if (board === 'tricks' && v > TRICKS) out.push(['high score', big(v) + ' trick points (the best so far is about ' + big(285000) + ')']);
  // surfing: a barrel as long as a wave can make one, or a near-perfect wave
  // from somebody who has hardly ridden
  if (board === 'surf-barrel' && v > longBarrel(kind)) out.push(['long barrel', v + ' s in one barrel (a wave breaks for about 22 s)']);
  if (board === 'surf-wave' && v >= 9 && Number.isFinite(rt) && rt < 600) out.push(['score jump', 'a ' + v + ' wave with ' + Math.round(rt / 60) + ' min ridden']);
  if (board === 'tricks' && v > BIG_TRICK) {
    if (before && v > before * 10) out.push(['score jump', big(v) + ' trick points, from ' + big(before)]);
    else if (Number.isFinite(rt) && rt < 120) out.push(['score jump', big(v) + ' trick points with ' + Math.round(rt) + ' s ridden']);
  }
  return out;
}
