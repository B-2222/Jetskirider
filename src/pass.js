// THE SEASON PASS: free, for everyone, a new one every season. Riding, the
// daily challenges and your streak earn pass points; points climb the tiers,
// and every tier gives something: Pearls, an outfit for your rider, a crate,
// a wrap. Nothing here costs real money, and nothing is sold.
//
// PEARLS are the second currency. They buy style only (the Pearl shop in the
// PASS tab), never craft. They are kept in the save as { n: held, e: earned,
// s: spent, b: bought }. b is always 0 today: if Pearls are ever sold, the
// server adds to b when it has been paid, and nothing else has to change.
//
// The server works the same sums (server/src/save-rules.js): points no faster
// than the rules below allow, tiers from points, Pearls and pass items from
// tiers. No three.js and no page here: the save and the server use it.
//
// To add a season: a block in SEASONS, its items in cosmetics.js (PASS_ITEMS,
// with pass: the season's id), then deploy the server too.

const DAY_MS = 86400000;
const D = (y, m, d) => Date.UTC(y, m - 1, d) / DAY_MS;

export const PEARLS = 'Pearls';
export const TIERS = 50;
// the first five tiers come quickly (a new player gets one in a first ride),
// the last twenty take the longest: 4,000 points in all, a month of full days
const COST = (n) => (n <= 5 ? 40 : n <= 30 ? 80 : 90);
// TIER_AT[n]: the points that reach tier n
export const TIER_AT = [0];
for (let n = 1; n <= TIERS; n++) TIER_AT.push(TIER_AT[n - 1] + COST(n));
export const PASS_TOTAL = TIER_AT[TIERS];
// past the last tier: Pearls for every so many points more
export const BONUS_PTS = 100;
export const BONUS_PEARLS = 15;

// what earns points. Riding is time really moving (not sat in the garage or
// stopped on the water), a point a minute up to rideMax a day.
export const PTS = { ride: 1, rideMax: 30, daily: 20, sweep: 30, streak: 10 };
// the most in a day apart from riding (three dailies, all three, the streak)
export const PASS_DAY_OTHER = 3 * PTS.daily + PTS.sweep + PTS.streak;
export const PASS_DAY_MAX = PASS_DAY_OTHER + PTS.rideMax * PTS.ride;

// A tier's rewards: p Pearls, i a style item ('kind:id'), c mystery crates,
// e Elite crates (only ever earned, never sold).
const P = (p) => [{ p }];
const I = (i) => [{ i }];
export const SEASONS = [
  {
    id: 's01', n: 1, name: 'SUMMER SWELL', from: D(2026, 12, 28), to: D(2027, 2, 28),
    tiers: [
      I('fit:s1-boardwalk'), P(40), [{ c: 1 }], P(40), I('tag:s1-seafoam'),
      P(50), I('jet:s1-coral'), P(50), [{ c: 1 }], I('fit:s1-reef'),
      P(60), I('glow:s1-lagoon'), P(60), [{ c: 1 }], I('fit:s1-sunset'),
      P(70), I('dec:s1-swell'), P(70), [{ e: 1 }], I('fit:s1-night'),
      P(80), I('tag:s1-sunset'), P(80), [{ c: 1 }], I('fit:s1-patrol'),
      P(90), I('jet:s1-golden'), P(90), [{ c: 1 }], I('fit:s1-neon'),
      // from here the outfits move
      P(100), I('glow:s1-dawn'), P(100), [{ e: 1 }], I('fit:s1-circuit'),
      P(110), I('tag:s1-heat'), P(110), [{ c: 1 }], I('fit:s1-fire'),
      P(120), I('jet:s1-dusk'), P(120), [{ e: 1 }], I('wrap:s1-swell'),
      P(150), I('fit:s1-storm'), P(150), I('fit:s1-champ'), [{ i: 'wrap:galaxy' }, { i: 'fit:s1-star' }],
    ],
  },
];

export const seasonFor = (day) => SEASONS.find((s) => day >= s.from && day <= s.to) || null;
export const seasonOf = (id) => SEASONS.find((s) => s.id === id) || null;

export const tierOf = (pts) => {
  let t = 0;
  while (t < TIERS && pts >= TIER_AT[t + 1]) t++;
  return t;
};
export const bonusOf = (pts) => Math.max(0, Math.floor((pts - PASS_TOTAL) / BONUS_PTS));

// the pass as the save keeps it: id the season, pts points, t tiers handed
// out, b bonus lots handed out, day the day rd counts for, rd riding points
// today, rs riding seconds toward the next point
export const freshPass = (id = '') => ({ id, pts: 0, t: 0, b: 0, day: 0, rd: 0, rs: 0 });
export function cleanPass(p) {
  const out = freshPass();
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !/^s\d\d$/.test(p.id)) return out;
  const int = (v, hi) => (Number.isFinite(v) && v > 0 ? Math.min(hi, Math.floor(v)) : 0);
  out.id = p.id;
  out.pts = int(p.pts, 1e6);
  out.t = Math.min(int(p.t, TIERS), tierOf(out.pts));
  out.b = Math.min(int(p.b, 1e4), bonusOf(out.pts));
  out.day = int(p.day, 1e6);
  out.rd = int(p.rd, PTS.rideMax);
  out.rs = Number.isFinite(p.rs) && p.rs > 0 ? Math.min(p.rs, 600) : 0;
  return out;
}
export const freshPearls = () => ({ n: 0, e: 0, s: 0, b: 0 });
export function cleanPearls(q) {
  const out = freshPearls();
  if (!q || typeof q !== 'object') return out;
  for (const k of ['n', 'e', 's', 'b']) if (Number.isFinite(q[k]) && q[k] > 0) out[k] = Math.min(1e7, Math.floor(q[k]));
  return out;
}

// something happened (kind: ride with v seconds, daily, sweep, streak):
// moves the pass on and returns the points it added
export function passStep(p, day, kind, v) {
  if (p.day !== day) {
    p.day = day;
    p.rd = 0;
  }
  let add = 0;
  if (kind === 'ride') {
    p.rs += Math.max(0, v || 0);
    const mins = Math.floor(p.rs / 60);
    if (mins) {
      p.rs -= mins * 60;
      const can = Math.min(mins, PTS.rideMax - p.rd);
      if (can > 0) {
        p.rd += can;
        add = can * PTS.ride;
      }
    }
  } else add = PTS[kind] || 0;
  p.pts += add;
  return add;
}

// everything tiers a+1 to b of a season give: { pearls, crates, elite, items }
export function tierLoot(season, a, b) {
  const out = { pearls: 0, crates: 0, elite: 0, items: [] };
  for (let t = a + 1; t <= Math.min(b, TIERS); t++) {
    for (const r of season.tiers[t - 1] || []) {
      if (r.p) out.pearls += r.p;
      if (r.c) out.crates += r.c;
      if (r.e) out.elite += r.e;
      if (r.i) out.items.push(r.i);
    }
  }
  return out;
}

// where a pass item is won: { s: the season, t: the tier }, or null
export function passTier(key) {
  for (const s of SEASONS) {
    const t = s.tiers.findIndex((rs) => rs.some((r) => r.i === key));
    if (t >= 0) return { s, t: t + 1 };
  }
  return null;
}
