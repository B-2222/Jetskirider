// WHAT THE PEARL SHOP HAS IN TODAY. The stock (cosmetics.js, everything with a
// Pearl price) is far more than the shop shows at once: a FEATURED row of the
// rarest things that changes every few days, and a TODAY set that changes at
// midnight Perth time, the same for everyone. Nothing is random to the player:
// what is there is shown with its price and bought as it is. Everything comes
// back round: each row goes through all of its stock before anything repeats.
//
// The server works this out too (server/src/save-rules.js): a Pearl item is
// only kept if the shop had it in at the time. No three.js and no page here.
//
// To add stock: an item in PEARL_ITEMS (cosmetics.js). It joins the rotation
// by itself; deploy the server as well, or it will not know the item.

import { PEARL_KEYS, itemOf } from './cosmetics.js';
import { msToNextDay } from './daily.js';

// FEATURED: this many, for this many days
export const FEAT_N = 4;
export const FEAT_DAYS = 3;
// TODAY: how many of each kind (decals and underglow share a row)
const DAILY = [
  { kinds: ['wrap'], n: 2 },
  { kinds: ['fit'], n: 2 },
  { kinds: ['jet'], n: 1 },
  { kinds: ['glow', 'dec'], n: 2 },
  { kinds: ['tag'], n: 1 },
];

const kindOf = (key) => key.slice(0, key.indexOf(':'));
const isFeat = (key) => !!itemOf(...key.split(':')).feat;
const FEAT_POOL = PEARL_KEYS.filter(isFeat);
const DAILY_POOLS = DAILY.map((r) => PEARL_KEYS.filter((k) => !isFeat(k) && r.kinds.includes(kindOf(k))));

// a small seeded shuffle (the same on every device and on the server)
function shuffled(list, seed) {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// n of a pool for turn number `turn`: the pool is dealt out in a shuffled
// order, n a turn, and shuffled again once it has all been out
function deal(pool, n, turn, salt) {
  if (pool.length <= n) return pool.slice();
  const per = Math.ceil(pool.length / n);
  const round = Math.floor(turn / per), pos = ((turn % per) + per) % per;
  const seed = (r) => (r * 7919 + salt * 104729) | 0;
  const order = shuffled(pool, seed(round));
  // (what closed the round before does not open this one: nothing is in two
  // days running. Only the opening turns are changed, never the closing ones,
  // so the round before works out the same whoever asks.)
  const guard = per >= 6 ? 2 : per >= 3 ? 1 : 0;
  if (guard) {
    const tail = shuffled(pool, seed(round - 1)).slice((per - guard) * n);
    let j = guard * n;
    for (let i = 0; i < guard * n; i++) {
      if (!tail.includes(order[i])) continue;
      while (j < (per - guard) * n && tail.includes(order[j])) j++;
      if (j >= (per - guard) * n) break;
      [order[i], order[j]] = [order[j], order[i]];
      j++;
    }
  }
  const out = order.slice(pos * n, pos * n + n);
  // (the last turn of a round can come up short: topped up from its start)
  for (let i = 0; out.length < n; i++) if (!out.includes(order[i])) out.push(order[i]);
  return out;
}

// the shop on a day: { featured: [keys], daily: [keys] }
export function shopStock(day) {
  const featured = deal(FEAT_POOL, FEAT_N, Math.floor(day / FEAT_DAYS), 1);
  const daily = [];
  DAILY.forEach((r, i) => daily.push(...deal(DAILY_POOLS[i], r.n, day, i + 2)));
  return { featured, daily };
}

export function inStock(key, day) {
  const s = shopStock(day);
  return s.featured.includes(key) || s.daily.includes(key);
}

// was it in at any time from day a to day b? (the server's check on a buy)
export function stockedBetween(key, a, b) {
  if (b - a > 45) return PEARL_KEYS.includes(key); // (longer than a whole round: everything has been in)
  for (let d = a; d <= b; d++) if (inStock(key, d)) return true;
  return false;
}

// ms until TODAY changes, and until FEATURED does
export const msToDaily = () => msToNextDay();
export const msToFeatured = (day) => msToNextDay() + (FEAT_DAYS - 1 - (((day % FEAT_DAYS) + FEAT_DAYS) % FEAT_DAYS)) * 86400000;

// the next day a thing is in again after `day` (for "back on ..."), or -1
export function nextIn(key, day) {
  for (let d = day + 1; d <= day + 60; d++) if (inStock(key, d)) return d;
  return -1;
}
