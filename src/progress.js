// The long game, after you own the ski you wanted:
//
//  - SKI MASTERY: every ski levels up (M1 to M10) the more you ride it: time
//    on the water, trick points, races. Each level pays; M10 unlocks that
//    ski's own animated wrap.
//  - THE TRICK BOOK: a page of tricks for every map. Tick them all off for
//    the page reward.
//  - CHALLENGES: hard one-offs that pay big.
//  - MYSTERY CRATES: earned by riding a lot (and from the above), or bought
//    with cash. Crate-only style items in four rarities.
//
// Pure data and rules (no three.js).

import { SHOP, MASTERY_WRAPS } from './cosmetics.js';

// ------------------------------------------------------------------ mastery
// total mastery XP to reach each level (index = level)
export const MASTERY_XP = [0, 1000, 2500, 4500, 7000, 10000, 13500, 17500, 22000, 27000, 33000];
export const MASTERY_MAX = 10;
export const masteryPay = (lv) => 1000 * lv;
// the levels that also give a crate
export const masteryCrate = (lv) => lv % 2 === 0;

export function masteryOf(xp = 0) {
  let lv = 0;
  while (lv < MASTERY_MAX && xp >= MASTERY_XP[lv + 1]) lv++;
  const lo = MASTERY_XP[lv], hi = MASTERY_XP[Math.min(MASTERY_MAX, lv + 1)];
  return { lv, xp, into: xp - lo, need: hi - lo, max: lv >= MASTERY_MAX };
}

export const masteryWrapOf = (skiId) => MASTERY_WRAPS.find((w) => w.mastery === skiId) || null;

// ------------------------------------------------------------------ trick book
// ctx: { standup, drop (just came off a drop on the Gorge), map }
const has = (l, ...w) => w.some((x) => l.includes(x));
const spin = (l) => /\b(180|360|540|720|900)\b/.test(l);
export const BOOK = [
  {
    map: 'bay', title: 'Palm Bay', entries: [
      { id: 'ramp-big', text: 'Big air off a ramp', test: (l, i) => i.ramp && has(l, 'BIG AIR', 'HUGE AIR') },
      { id: 'ramp-super', text: 'Superman off a ramp', test: (l, i) => i.ramp && has(l, 'SUPERMAN') },
      { id: 'ramp-flip', text: 'Backflip off a ramp (stand-up)', test: (l, i) => i.ramp && has(l, 'BACKFLIP') },
      { id: 'spin', text: 'Spin off a ramp', test: (l, i) => i.ramp && spin(l) },
      { id: 'slide180', text: '180 powerslide', test: (l) => has(l, '180 POWERSLIDE') },
      { id: 'tail', text: 'Tail stand', test: (l) => has(l, 'TAIL STAND') },
    ],
  },
  {
    map: 'reef', title: 'Thunder Reef', entries: [
      { id: 'barrel', text: 'Get barrelled', test: (l) => has(l, 'BARREL') },
      { id: 'deep', text: 'Deep barrel', test: (l) => has(l, 'DEEP BARREL') },
      { id: 'huge', text: 'Huge wave air', test: (l) => has(l, 'WAVE HUGE AIR') },
      { id: 'wave-spin', text: 'Spin off a wave', test: (l, i) => i.wave && spin(l) },
      { id: 'wave-super', text: 'Superman off a wave', test: (l, i) => i.wave && has(l, 'SUPERMAN') },
      { id: 'wave-flip', text: 'Flip off a wave (stand-up)', test: (l, i) => i.wave && has(l, 'FLIP') },
    ],
  },
  {
    map: 'lake', title: 'Glass Lake', entries: [
      { id: 'flat-flip', text: 'Flatwater flip (stand-up)', test: (l) => has(l, 'FLATWATER') },
      { id: 'big-slide', text: 'Big slide', test: (l) => has(l, 'BIG SLIDE') },
      { id: '360', text: '360 powerslide spin', test: (l, i) => i.water && has(l, '360 SPIN') },
      { id: 'wheelie', text: 'Wheelie', test: (l) => has(l, 'WHEELIE') },
      { id: 'tail', text: 'Tail stand', test: (l) => has(l, 'TAIL STAND') },
      { id: 'ramp-big', text: 'Big air off a ramp', test: (l, i) => i.ramp && has(l, 'BIG AIR', 'HUGE AIR') },
    ],
  },
  {
    map: 'storm', title: 'Storm Coast', entries: [
      { id: 'big', text: 'Big wave air', test: (l) => has(l, 'WAVE BIG AIR', 'WAVE HUGE AIR') },
      { id: 'huge', text: 'Huge wave air', test: (l) => has(l, 'WAVE HUGE AIR') },
      { id: 'barrel', text: 'Get barrelled', test: (l) => has(l, 'BARREL') },
      { id: 'super', text: 'Superman', test: (l) => has(l, 'SUPERMAN') },
      { id: 'double', text: 'Double flip (stand-up)', test: (l) => has(l, 'DOUBLE ') },
      { id: 'slide', text: 'Powerslide in the slop', test: (l) => has(l, 'POWERSLIDE', 'BIG SLIDE') },
    ],
  },
  {
    map: 'gorge', title: 'The Gorge', entries: [
      { id: 'drop-air', text: 'Air off a drop', test: (l, i, c) => c.drop && has(l, 'AIR') },
      { id: 'drop-big', text: 'Big air off a drop', test: (l, i, c) => c.drop && has(l, 'BIG AIR', 'HUGE AIR') },
      { id: 'drop-super', text: 'Superman off a drop', test: (l, i, c) => c.drop && has(l, 'SUPERMAN') },
      { id: 'drop-spin', text: 'Spin off a drop', test: (l, i, c) => c.drop && spin(l) },
      { id: 'drop-flip', text: 'Flip off a drop (stand-up)', test: (l, i, c) => c.drop && has(l, 'FLIP') },
      { id: 'slide', text: 'Powerslide on the river', test: (l) => has(l, 'POWERSLIDE', 'BIG SLIDE') },
    ],
  },
  {
    map: 'beach', title: 'Breaker Beach', entries: [
      { id: 'air', text: 'Wave air', test: (l) => has(l, 'WAVE AIR', 'WAVE BIG AIR', 'WAVE HUGE AIR') },
      { id: 'big', text: 'Big wave air', test: (l) => has(l, 'WAVE BIG AIR', 'WAVE HUGE AIR') },
      { id: 'huge', text: 'Huge wave air', test: (l) => has(l, 'WAVE HUGE AIR') },
      { id: 'barrel', text: 'Get barrelled', test: (l) => has(l, 'BARREL') },
      { id: 'wave-spin', text: 'Spin off a wave', test: (l, i) => i.wave && spin(l) },
      { id: 'wave-flip', text: 'Flip or Superman off a wave', test: (l, i) => i.wave && has(l, 'FLIP', 'SUPERMAN') },
    ],
  },
  {
    map: 'harbour', title: 'Harbour City', entries: [
      { id: 'wake-air', text: 'Air off a boat wake', test: (l, i) => i.wake && has(l, 'AIR') },
      { id: 'limbo', text: 'Under the Limbo at 80 km/h', test: (l) => has(l, 'LIMBO 80') },
      { id: 'kicker-super', text: 'Superman off a kicker', test: (l, i) => i.ramp && has(l, 'SUPERMAN') },
      { id: 'canal-slide', text: 'Powerslide in a canal', test: (l, i, c) => c.canal && has(l, 'POWERSLIDE', 'BIG SLIDE') },
      { id: 'patrol', text: 'Outrun the Harbour Patrol', test: (l) => has(l, 'OUTRUN THE PATROL') },
      { id: 'soak', text: 'Soak 5 people at once', test: (l) => has(l, 'SOAKED x') },
    ],
  },
];
export const BOOK_ENTRY_PAY = 400;
export const BOOK_PAGE_PAY = 6000;

// the entries this trick ticks off (ids 'map:entry' not done yet)
export function bookHits(mapId, label, info, ctx, done) {
  const page = BOOK.find((p) => p.map === mapId);
  if (!page) return [];
  return page.entries.filter((e) => !done.includes(mapId + ':' + e.id) && e.test(label, info || {}, ctx || {})).map((e) => ({ id: mapId + ':' + e.id, text: e.text, page }));
}

export const pageDone = (page, done) => page.entries.every((e) => done.includes(page.map + ':' + e.id));

// ------------------------------------------------------------------ challenges
// The game checks these itself (main.js: challengeEvent); n is the target.
export const CHALLENGES = [
  { id: 'rockfree', text: 'Finish the Gorge Run without touching a rock', pay: 15000, crates: 1 },
  { id: 'cleangold', text: 'Win gold in a race without a single wipeout', pay: 12000, crates: 1 },
  { id: 'tube5', text: 'Stay in one barrel for 5 seconds', pay: 15000, crates: 1, n: 5 },
  { id: 'air5', text: 'Get 5 seconds of air in one jump', pay: 12000, crates: 1, n: 5 },
  { id: 'untouchable', text: 'Ride for 10 minutes without a wipeout', pay: 10000, crates: 1, n: 600 },
  { id: 'beachcombo', text: 'Max the combo (x8) at Breaker Beach', pay: 12000, crates: 1 },
  { id: 'slot100', text: 'Fly through the bridge slot at 100 km/h', pay: 10000, crates: 1 },
  { id: 'dropdouble', text: 'Land a double flip off a Gorge drop (stand-up)', pay: 20000, crates: 2 },
  { id: 'allgold', text: 'Win gold on every race', pay: 30000, crates: 2, n: 7 },
  { id: 'canalclean', text: 'Finish the Canal Sprint without touching a wall', pay: 15000, crates: 1 },
  { id: 'sevenbridges', text: 'Go under all seven Harbour City bridges in one run', pay: 12000, crates: 1 },
  { id: 'wakeflip', text: 'Backflip off a boat wake (stand-up)', pay: 20000, crates: 2 },
  { id: 'master3', text: 'Master three skis (M10)', pay: 25000, crates: 2, n: 3 },
];

// ------------------------------------------------------------------ crates
export const CRATE_PRICE = 12000;
export const ELITE_PRICE = 60000;
export const CRATE_EVERY = 15 * 60; // seconds of riding per free crate
export const ELITE_EVERY = 8; // every 8th free crate is an Elite one (2 hours of riding)
export const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary', 'mythic'];
// the Mystery crate, and the Elite crate (no commons, far rarer things)
export const CRATE_ODDS = {
  normal: { common: 0.58, rare: 0.28, epic: 0.11, legendary: 0.028, mythic: 0.002 },
  elite: { common: 0, rare: 0.4, epic: 0.35, legendary: 0.2, mythic: 0.05 },
};
// a duplicate turns into cash
export const DUPE_PAY = { common: 1500, rare: 4000, epic: 10000, legendary: 30000, mythic: 120000 };

export const crateItems = () => {
  const out = [];
  for (const cat of SHOP) for (const it of cat.items) if (it.crate) out.push({ kind: cat.kind, it });
  return out;
};

// open one: { rarity, kind, it } or { rarity: 'common', cash }
export function rollCrate(rnd = Math.random, type = 'normal') {
  const odds = CRATE_ODDS[type] || CRATE_ODDS.normal;
  let r = rnd();
  let rarity = type === 'elite' ? 'rare' : 'common';
  for (const k of RARITY_ORDER) {
    if (r < odds[k]) {
      rarity = k;
      break;
    }
    r -= odds[k];
  }
  if (rarity === 'common' && rnd() < 0.35) return { rarity, cash: 2500 + Math.round(rnd() * 15) * 100 };
  const pool = crateItems().filter((x) => x.it.crate === rarity);
  const pick = pool[Math.floor(rnd() * pool.length)];
  return { rarity, kind: pick.kind, it: pick.it };
}
