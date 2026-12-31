// The save checks: node --test test/rules.test.mjs
// (set JETSKI_BACKUP to a backup folder to also run them over the real saves;
// it only ever prints totals)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { Career } = await import('../../src/career.js');
const { judge, read, notesFor, BURST, RATE } = await import('../src/save-rules.js');
const { SKIS } = await import('../../src/specs.js');
const { BOOK, CHALLENGES } = await import('../../src/progress.js');
const { MISSIONS, TRICK_SCHOOL } = await import('../../src/missions.js');
const { shopStock, stockedBetween } = await import('../../src/pearlshop.js');
const { PEARL_KEYS } = await import('../../src/cosmetics.js');

const raw = (c) => JSON.parse(Career.pack(c.data));
const T0 = Date.now();
const start = (d) => {
  const P = read(d);
  return { P, M: notesFor(P, T0) };
};
const rich = () => {
  const c = new Career();
  c.earn(60000, 't');
  c.ridden(1200, 900);
  return c;
};
const ski = (id) => SKIS.find((s) => s.id === id);

test('a long honest session is never touched', () => {
  for (let seed = 1; seed <= 12; seed++) {
    let s = seed * 7919;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const c = new Career();
    let { P, M } = start(raw(c));
    let now = T0;
    for (let i = 0; i < 900; i++) {
      const dt = 4 + rnd() * 20;
      now += dt * 1000;
      c.ridden(dt, 900);
      c.hireTick(dt);
      c.earn(rnd() * 5000, 't');
      // (every fifth level gives a crate, as main.js does)
      for (const u of c.addXp(rnd() * 900)) if (u.lv % 5 === 0) c.addCrates(1);
      c.addMastery(SKIS[Math.floor(rnd() * 8)].id, rnd() * 900);
      if (rnd() < 0.05) c.earn(2000, 'r');
      if (rnd() < 0.05) {
        const m = pick(MISSIONS);
        if (c.complete(m.id)) c.earn(m.pay, 'm');
      }
      if (rnd() < 0.02) {
        const x = pick(CHALLENGES);
        if (c.completeChal(x.id, x.crates)) c.earn(x.pay, 'c');
      }
      if (rnd() < 0.05) {
        const p = pick(BOOK), e = pick(p.entries);
        if (c.bookTick([p.map + ':' + e.id])) {
          c.earn(400, 'b');
          if (p.entries.every((x) => c.data.book.includes(p.map + ':' + x.id))) {
            c.earn(6000, 'b');
            c.addCrates(1);
          }
        }
      }
      if (rnd() < 0.1) c.buy(pick(SKIS));
      if (rnd() < 0.05) c.buyTrimx(SKIS[Math.floor(rnd() * 10)]);
      if (rnd() < 0.05) {
        c.buyCos('wrap', 'pink');
        c.buyCos('jet', 'lime');
        c.buyCos('fit', 'camo');
      }
      if (rnd() < 0.05) c.buyCrate(rnd() < 0.2 ? 'elite' : 'normal');
      if (rnd() < 0.3) c.openCrate(rnd, c.data.elite ? 'elite' : 'normal');
      if (rnd() < 0.05) c.buyHire(pick(['bay', 'reef', 'coast']));
      if (rnd() < 0.05) c.collect();
      if (rnd() < 0.03) c.fine(500);
      if (i === 5) c.earn(2500, 'd');
      const r = judge(P, M, raw(c), now);
      assert.deepEqual([r.stale, r.changed, r.flags], [undefined, false, []], 'seed ' + seed + ' step ' + i);
      P = read(JSON.parse(Career.pack(r.d)));
      M = r.notes;
    }
  }
});

test('cash typed in by hand comes back off', () => {
  const c = rich(), { P, M } = start(raw(c));
  c.data.cash = 999999999;
  const r = judge(P, M, raw(c), T0 + 5000);
  assert.equal(r.d.cash, P.cash);
  assert.ok(r.changed);
  assert.equal(r.flags[0][0], 'cash');
});

test('cash and earnings made up together are held to what the time allows', () => {
  const c = rich(), { P, M } = start(raw(c));
  c.earn(5e7, 't');
  const r = judge(P, M, raw(c), T0 + 60000);
  assert.ok(r.d.earned - P.earned <= BURST + RATE + 1);
  assert.ok(r.d.cash <= P.cash + BURST + RATE + 1);
});

test('made-up money called "old" is held to the same limit', () => {
  const c = rich(), { P, M } = start(raw(c));
  assert.equal(P.src.old, undefined);
  c.earn(5e7, 'old');
  const r = judge(P, M, raw(c), T0 + 60000);
  assert.ok(r.d.cash <= P.cash + BURST + RATE + 1, String(r.d.cash));
  assert.equal(r.flags[0][0], 'earned');
});

test('a gift counts only with the admin signature', () => {
  const c = rich(), { P, M } = start(raw(c));
  c.earn(1e6, 'g');
  assert.ok(judge(P, M, raw(c), T0 + 5000).changed);
  assert.equal(judge(P, M, raw(c), T0 + 5000, { cash: 1e6 }).changed, false);
});

test('craft that was not paid for goes back', () => {
  const c = rich(), { P, M } = start(raw(c));
  c.data.owned.push('cruise', 'hyper2000');
  const r = judge(P, M, raw(c), T0 + 5000);
  assert.ok(!r.d.owned.includes('cruise') && !r.d.owned.includes('hyper2000'));
});

test('made-up money spent on craft: the craft goes back', () => {
  const c = rich(), { P, M } = start(raw(c));
  c.earn(3e7, 't');
  c.buy(ski('cruise'));
  const r = judge(P, M, raw(c), T0 + 5000);
  assert.ok(!r.d.owned.includes('cruise'));
  assert.ok(r.d.cash <= P.cash + BURST + RATE / 10, String(r.d.cash));
});

test('one-offs pay once, and cannot be taken off to pay again', () => {
  const c = rich();
  c.complete('hire5');
  c.earn(25000, 'm');
  const { P, M } = start(raw(c));
  c.data.missions = {};
  assert.ok(judge(P, M, raw(c), T0 + 5000).d.missions.hire5);
});

test('Trick School pays each lesson once, and none of it is riding money', () => {
  const c = new Career(), { P, M } = start(raw(c));
  for (const l of TRICK_SCHOOL) {
    assert.ok(c.complete(l.id));
    c.earn(l.pay, 'm');
  }
  const r = judge(P, M, raw(c), T0 + 60000);
  assert.equal(r.flags.length, 0);
  assert.equal(r.d.cash, c.data.cash);
  assert.equal(r.notes.bank, BURST); // (exact money: the riding bank is as full as it was)
  // a second go at a lesson is not a new one-off...
  assert.equal(c.complete(TRICK_SCHOOL[0].id), false);
  // ...and the same money again without one comes out of the riding bank
  const again = start(raw(c));
  const all = TRICK_SCHOOL.reduce((a, l) => a + l.pay, 0);
  c.earn(all, 'm');
  assert.equal(judge(again.P, again.M, raw(c), T0 + 65000).notes.bank, BURST - all);
});

test('Bike School pays once, and none of it is riding money', async () => {
  const { BIKE_SCHOOL } = await import('../../src/missions.js');
  const c = new Career(), { P, M } = start(raw(c));
  assert.ok(c.complete(BIKE_SCHOOL.id));
  c.earn(BIKE_SCHOOL.pay, 'm');
  const r = judge(P, M, raw(c), T0 + 60000);
  assert.equal(r.flags.length, 0);
  assert.equal(r.d.cash, c.data.cash);
  assert.equal(r.notes.bank, BURST); // (exact money: the riding bank is as full as it was)
  // a second time through is not a new one-off...
  assert.equal(c.complete(BIKE_SCHOOL.id), false);
  // ...the record of it cannot be taken back off a save to earn it again...
  const again = start(raw(c));
  const wiped = raw(c);
  delete wiped.missions[BIKE_SCHOOL.id];
  assert.ok(judge(again.P, again.M, wiped, T0 + 62000).d.missions[BIKE_SCHOOL.id]);
  // ...and the same money again without one comes out of the riding bank
  c.earn(BIKE_SCHOOL.pay, 'm');
  assert.equal(judge(again.P, again.M, raw(c), T0 + 65000).notes.bank, BURST - BIKE_SCHOOL.pay);
});

test('999 crates out of nowhere are cut', () => {
  const c = rich(), { P, M } = start(raw(c));
  c.data.elite = 999;
  const r = judge(P, M, raw(c), T0 + 5000);
  assert.ok(r.d.elite <= 3 && r.d.crates + r.d.elite <= P.crates + 6, r.d.crates + ' ' + r.d.elite);
});

test('level 50 with ten stars in a minute does not pay', () => {
  const c = rich(), { P, M } = start(raw(c));
  for (let i = 0; i < 400; i++) {
    c.addXp(1e5);
    c.prestige();
  }
  const r = judge(P, M, raw(c), T0 + 60000);
  assert.ok(r.d.cash - P.cash < BURST * 2 + 90000, String(r.d.cash - P.cash));
  assert.ok(r.flags.some((f) => f[0] === 'xp'));
});

test('an older save does not undo a newer one', () => {
  const c = rich(), old = raw(c);
  c.earn(1000, 't');
  const { P, M } = start(raw(c));
  assert.ok(judge(P, M, old, T0 + 5000).stale);
});

test("the admin's reset goes through", () => {
  const c = rich(), { P, M } = start(raw(c));
  c.wipe();
  const r = judge(P, M, raw(c), T0 + 5000);
  assert.equal(r.d.cash, 500);
  assert.equal(r.changed, false);
});

test('an hour ridden while the server was away comes in whole', () => {
  const c = rich(), { P, M } = start(raw(c));
  for (let i = 0; i < 60; i++) {
    c.ridden(60, 900);
    c.earn(22000, 't');
  }
  const r = judge(P, M, raw(c), T0 + 3600000);
  assert.deepEqual([r.changed, r.flags], [false, []]);
});

test('craft the server does not know yet is kept and noted', () => {
  const c = rich(), { P, M } = start(raw(c));
  const d = raw(c);
  d.owned.push('newski9');
  const r = judge(P, M, d, T0 + 5000);
  assert.equal(r.changed, false);
  assert.equal(r.flags[0][0], 'unknown items');
});

const B = process.env.JETSKI_BACKUP;
test('the real saves', { skip: !B }, () => {
  const acc = JSON.parse(fs.readFileSync(B + '/database.json', 'utf8')).accounts;
  let cut = 0, again = 0, n = 0;
  const why = {}, lost = [], trips = {};
  for (const v of Object.values(acc)) {
    n++;
    const d = JSON.parse(v.c);
    const r = judge(null, null, d, T0);
    if (r.changed) {
      cut++;
      lost.push(read(d).earned - r.d.earned);
      for (const f of r.flags) why[f[0]] = (why[f[0]] || 0) + 1;
    }
    // loaded and saved again after one trick: must go straight through
    const { P, M } = start(d);
    const c = new Career();
    c.data = c.vet(d, Career.clean(d));
    c.earn(500, 't');
    const q = judge(P, M, raw(c), T0 + 10000);
    if (q.stale || q.changed || q.flags.length) {
      again++;
      const k = q.stale ? 'stale' : q.flags.map((f) => f[0]).join('+') || 'changed';
      trips[k] = (trips[k] || 0) + 1;
    }
  }
  lost.sort((a, b) => a - b);
  console.log(`  ${n} saves: ${again} trip the checks on an ordinary next save ${JSON.stringify(trips)}; as a brand-new account ${cut} would be cut ${JSON.stringify(why)}, median $${lost[lost.length >> 1]}`);
  assert.equal(again, 0);
});

// ---------------------------------------------------------------- the streak and the wraps you win
const { dayNow, MONTHS } = await import('../../src/daily.js');
const TODAY = dayNow();
const streaky = (n, last, p = 0) => {
  const c = rich();
  c.data.streak = { last, n, p };
  return c;
};

test('five days in a row win the lights, and the server lets them through', () => {
  const c = streaky(4, TODAY - 1);
  const { P, M } = start(raw(c));
  const r0 = c.streakTick(TODAY);
  assert.equal(r0.wrap, 'e-party');
  const r = judge(P, M, raw(c), T0 + 60000);
  assert.deepEqual([r.changed, r.flags], [false, []]);
  assert.ok(r.d.cos.includes('wrap:e-party'));
});

test('one missed day: the pause covers it once, and never again', () => {
  const c = streaky(3, 100);
  assert.deepEqual(c.streakTick(102), { n: 4, paused: true, lost: 0, wrap: null });
  assert.equal(c.streakTick(102), null);
  assert.equal(c.streakTick(103).n, 5);
  assert.deepEqual(c.streakTick(105), { n: 1, paused: false, lost: 5, wrap: null });
  c.streakTick(106);
  assert.equal(c.streakTick(108).n, 1);
  // two days missed is more than a pause covers, and does not use it up
  const e = streaky(3, 100);
  assert.equal(e.streakTick(103).n, 1);
  assert.equal(e.data.streak.p, 0);
});

test('a streak typed in by hand is cut, and the lights go back', () => {
  const c = streaky(1, TODAY - 1);
  const { P, M } = start(raw(c));
  c.data.streak = { last: TODAY, n: 9, p: 0 };
  c.data.cos.push('wrap:e-party');
  const r = judge(P, M, raw(c), T0 + 60000);
  assert.ok(r.changed && r.d.streak.n <= 2 && !r.d.cos.includes('wrap:e-party'));
});

test('a used pause stays used, and an older page does not lose the lights', () => {
  const c = streaky(6, TODAY, TODAY - 3);
  c.data.cos.push('wrap:e-party');
  const { P, M } = start(raw(c));
  c.data.streak.p = 0;
  c.data.cos = [];
  const r = judge(P, M, raw(c), T0 + 60000);
  assert.equal(r.changed, false);
  assert.equal(r.d.streak.p, TODAY - 3);
  assert.ok(r.d.cos.includes('wrap:e-party'));
});

test('the monthly wrap needs the riding, not just the word for it', () => {
  const m = MONTHS.find((x) => TODAY >= x.from && TODAY <= x.to);
  if (!m) return;
  const all = Object.fromEntries(m.tasks.map((t) => [t.id, t.n]));
  // honest: nearly there, then the last few minutes ridden
  const c = rich();
  c.data.month = { id: m.id, prog: { ...all, ride: 7000 } };
  const { P, M } = start(raw(c));
  c.ridden(240, 900);
  assert.equal(c.monthEvent(TODAY, 'ride', 240, 'bay').wrap, m.wrap);
  const r = judge(P, M, raw(c), T0 + 260000);
  assert.deepEqual([r.changed, r.flags], [false, []]);
  // typed in
  const e = rich();
  const s = start(raw(e));
  e.data.month = { id: m.id, prog: all };
  e.data.cos.push('wrap:' + m.wrap);
  const q = judge(s.P, s.M, raw(e), T0 + 60000);
  assert.ok(q.changed && !q.d.cos.includes('wrap:' + m.wrap));
});

// ------------------------------------------------------------ season pass, Pearls
const { itemOf } = await import('../../src/cosmetics.js');
const itemOfTest = (k) => !!itemOf(...k.split(':'));
const { SEASONS, TIER_AT, PASS_TOTAL, PASS_DAY_MAX, PTS, tierOf, tierLoot } = await import('../../src/pass.js');
const S1 = SEASONS[0];
const inSeason = TODAY >= S1.from && TODAY <= S1.to;
// a day as the game plays it: the streak, some riding, the dailies
const passDay = (c, day, mins, dailies) => {
  c.ridden(mins * 60, 900);
  c.passEvent(day, 'streak');
  for (let i = 0; i < mins; i++) c.passEvent(day, 'ride', 60);
  for (let i = 0; i < dailies; i++) c.passEvent(day, 'daily');
  if (dailies === 3) c.passEvent(day, 'sweep');
};

test('pass: the tiers add up, and every tier gives something', () => {
  assert.equal(TIER_AT.length, 51);
  assert.equal(PASS_TOTAL, 4000);
  assert.equal(PASS_DAY_MAX, 130);
  assert.equal(tierOf(39), 0);
  assert.equal(tierOf(40), 1);
  assert.equal(tierOf(PASS_TOTAL + 5000), 50);
  for (const s of SEASONS) {
    assert.equal(s.tiers.length, 50);
    for (const rs of s.tiers) {
      assert.ok(rs.length >= 1);
      for (const r of rs) assert.ok(r.p > 0 || r.c > 0 || r.e > 0 || (r.i && itemOfTest(r.i)), JSON.stringify(r));
    }
    // (every pass item in the shop is on a tier of its season, and the other way round)
    const all = tierLoot(s, 0, 50);
    assert.equal(new Set(all.items).size, all.items.length);
    assert.equal(all.pearls, 1740);
    // (the Galaxy wrap is the last thing on the pass)
    assert.ok(s.tiers[49].some((r) => r.i === 'wrap:galaxy'));
  }
});

test('pass: an honest day of riding and dailies goes through untouched', { skip: !inSeason }, () => {
  const c = rich();
  let { P, M } = start(raw(c));
  passDay(c, TODAY, 25, 3);
  assert.equal(c.data.pass.pts, 10 + 25 + 60 + 30);
  assert.equal(c.data.pass.t, tierOf(125));
  const r = judge(P, M, raw(c), T0 + 25 * 60000);
  assert.deepEqual([r.changed, r.flags], [false, []]);
  assert.equal(r.d.pass.pts, 125);
  assert.equal(r.d.prl.n, 40);
  assert.ok(r.d.cos.includes('fit:s1-boardwalk'));
  assert.equal(r.d.crates, c.data.crates);
});

test('pass: riding points stop at the day\'s limit, and need the riding', { skip: !inSeason }, () => {
  const c = rich();
  passDay(c, TODAY, 90, 0);
  assert.equal(c.data.pass.rd, PTS.rideMax);
  assert.equal(c.data.pass.pts, PTS.streak + PTS.rideMax);
  // the same points claimed with no time ridden: only the part that needs no riding
  const e = rich();
  const { P, M } = start(raw(e));
  e.data.pass = { id: S1.id, pts: 125, t: 3, b: 0, day: TODAY, rd: 25, rs: 0 };
  const r = judge(P, M, raw(e), T0 + 30000);
  assert.ok(r.changed && r.flags.some((f) => f[0] === 'pass'));
  assert.ok(r.d.pass.pts <= 103);
});

test('pass: points typed in by hand are cut to a day\'s worth, and the rewards go back', { skip: !inSeason }, () => {
  const c = rich();
  const { P, M } = start(raw(c));
  c.ridden(3600, 900);
  c.data.pass = { id: S1.id, pts: PASS_TOTAL, t: 30, b: 0, day: TODAY, rd: 30, rs: 0 };
  const loot = tierLoot(S1, 0, 30);
  c.data.prl = { n: loot.pearls, e: loot.pearls, s: 0, b: 0 };
  c.data.cos.push(...loot.items);
  c.data.crates += loot.crates;
  c.data.elite += loot.elite;
  const r = judge(P, M, raw(c), T0 + 3600000);
  assert.ok(r.changed);
  assert.ok(r.d.pass.pts <= PASS_DAY_MAX + 20);
  assert.equal(r.d.pass.t, tierOf(r.d.pass.pts));
  assert.equal(r.d.prl.e, tierLoot(S1, 0, r.d.pass.t).pearls);
  assert.ok(r.d.prl.n <= r.d.prl.e);
  assert.ok(!r.d.cos.includes('wrap:s1-swell') && !r.d.cos.includes('fit:s1-champ'));
  assert.ok(r.d.elite <= 1);
  // and saving again and again the same day gets no further
  let s = { P: read(JSON.parse(Career.pack(r.d))), M: r.notes };
  for (let i = 0; i < 5; i++) {
    const d = new Career();
    d.data = JSON.parse(JSON.stringify(s.P));
    d.data.pass.pts += 100;
    const q = judge(s.P, s.M, raw(d), T0 + 3600000 + (i + 1) * 60000);
    s = { P: read(JSON.parse(Career.pack(q.d))), M: q.notes };
  }
  assert.ok(s.P.pass.pts <= PASS_DAY_MAX + 20, s.P.pass.pts + ' points');
});

test('pass: a whole honest season is never touched, and finishes the pass', { skip: !inSeason }, () => {
  const c = rich();
  let { P, M } = start(raw(c));
  let now = T0;
  const realNow = Date.now;
  try {
    for (let day = TODAY; day <= Math.min(S1.to, TODAY + 55); day++) {
      // (the server's clock moves on with the days)
      now = T0 + (day - TODAY) * 86400000 + 30 * 60000;
      Date.now = () => now;
      passDay(c, day, 25, day % 3 === 0 ? 3 : 2);
      const r = judge(P, M, raw(c), now);
      assert.deepEqual([r.changed, r.flags, day], [false, [], day]);
      P = read(JSON.parse(Career.pack(r.d)));
      M = r.notes;
    }
  } finally {
    Date.now = realNow;
  }
  // (the pass takes about six weeks of days like these: not once the season is nearly over)
  if (S1.to - TODAY < 45) return;
  assert.equal(c.data.pass.t, 50);
  assert.ok(c.data.cos.includes('wrap:s1-swell'));
  assert.ok(c.data.cos.includes('wrap:galaxy'));
  assert.ok(c.data.prl.e >= 1740);
});

test('Pearls: the shop takes Pearls, never cash, and the server checks the sums', { skip: !inSeason }, () => {
  const c = rich();
  let { P, M } = start(raw(c));
  // (three good days: tiers 1 to 6, 130 Pearls)
  const realNow = Date.now;
  let now = T0;
  try {
    for (let d = 0; d < 3; d++) {
      now = T0 + d * 86400000 + 30 * 60000;
      Date.now = () => now;
      passDay(c, TODAY + d, 30, 3);
      const r = judge(P, M, raw(c), now);
      assert.deepEqual([r.changed, r.flags], [false, []]);
      P = read(JSON.parse(Career.pack(r.d)));
      M = r.notes;
    }
    assert.equal(c.pearls, 130);
    const cash = c.cash;
    // (what the shop has in on that day: something dear, something cheap,
    // and something it does not have)
    const day = dayNow();
    const stock = shopStock(day);
    const byCost = [...stock.featured, ...stock.daily].map((k) => ({ k, it: itemOf(...k.split(':')) })).sort((a, b) => a.it.pearls - b.it.pearls);
    const cheap = byCost[0], dear = byCost[byCost.length - 1];
    const out = PEARL_KEYS.find((k) => !stockedBetween(k, day - 2, day + 2));
    assert.ok(cheap.it.pearls <= 130 && dear.it.pearls > 130 && out);
    assert.equal(c.buyCos(...dear.k.split(':')), 'poor');
    assert.equal(c.buyCos('fit', 's1-champ'), 'owned'); // (a pass item is never for sale)
    assert.equal(c.buyCos(...out.split(':')), 'gone'); // (not in today)
    assert.equal(c.buyCos(...cheap.k.split(':')), 'ok');
    assert.equal(c.pearls, 130 - cheap.it.pearls);
    assert.equal(c.cash, cash);
    const r = judge(P, M, raw(c), now + 60000);
    assert.deepEqual([r.changed, r.flags], [false, []]);
    assert.ok(r.d.cos.includes(cheap.k));
    const keep = () => read(JSON.parse(Career.pack(r.d)));
    const cheat = (f) => {
      const e = new Career();
      e.data = JSON.parse(JSON.stringify(r.d));
      f(e.data);
      return judge(keep(), r.notes, raw(e), now + 120000);
    };
    // a shop item with nothing paid, and Pearls out of thin air
    let q = cheat((d) => {
      d.cos.push(dear.k);
      d.prl.n = 99999;
      d.prl.b = 99999;
    });
    assert.ok(q.changed && !q.d.cos.includes(dear.k));
    assert.equal(q.d.prl.n, 130 - cheap.it.pearls);
    assert.equal(q.d.prl.b, 0);
    // "spent" Pearls that were never paid out do not buy anything
    q = cheat((d) => {
      d.cos.push(dear.k);
      d.prl.s += dear.it.pearls;
    });
    assert.ok(q.changed && !q.d.cos.includes(dear.k));
    assert.ok(q.flags.some((f) => f[0] === 'pearls spent'));
    assert.equal(q.d.prl.s, 130);
    // something the shop has not had in, even with the Pearls for it
    const left = 130 - cheap.it.pearls;
    const oi = itemOf(...out.split(':'));
    const small = PEARL_KEYS.map((k) => ({ k, it: itemOf(...k.split(':')) })).find((x) => x.it.pearls <= left && !stockedBetween(x.k, day - 2, day + 2));
    if (small) {
      q = cheat((d) => {
        d.cos.push(small.k);
        d.prl.n -= small.it.pearls;
        d.prl.s += small.it.pearls;
      });
      assert.ok(q.changed && !q.d.cos.includes(small.k));
      assert.ok(q.flags.some((f) => f[0] === 'not in shop'));
    } else assert.ok(oi);
  } finally {
    Date.now = realNow;
  }
});

test('pass: a game page from before the pass does not lose it', { skip: !inSeason }, () => {
  const c = rich();
  passDay(c, TODAY, 30, 3);
  const { P, M } = start(raw(c));
  // (the old page: the same save without the pass, Pearls or their items)
  const old = raw(c);
  delete old.pass;
  delete old.prl;
  old.cos = old.cos.filter((k) => !/:(s1|q)-/.test(k));
  const r = judge(P, M, old, T0 + 60000);
  assert.equal(r.changed, false);
  assert.equal(r.quiet, true);
  assert.equal(r.d.pass.pts, c.data.pass.pts);
  assert.deepEqual(r.d.prl, c.data.prl);
  assert.ok(r.d.cos.includes('fit:s1-boardwalk'));
});

test('pass: saves from before the pass load as they were', () => {
  const c = rich();
  const old = raw(c);
  delete old.pass;
  delete old.prl;
  const d = read(old);
  assert.deepEqual(d.pass, { id: '', pts: 0, t: 0, b: 0, day: 0, rd: 0, rs: 0 });
  assert.deepEqual(d.prl, { n: 0, e: 0, s: 0, b: 0 });
  assert.equal(d.cash, c.cash);
  const { P, M } = start(old);
  const r = judge(P, M, raw(c), T0 + 60000);
  assert.deepEqual([r.changed, r.flags], [false, []]);
});

// ------------------------------------------------------------ 4WD tracks
const { TRAILS, trackMedal, trackPay } = await import('../../src/rangetracks.js');
const { weekOf } = await import('../../src/daily.js');
const { TRACK_CLOCK } = await import('../src/save-rules.js');
const WEEK = weekOf(TODAY);
const trail = (id) => TRAILS.find((t) => t.id === id);
// a track run to its finish, as the game does it (src/course.js)
const finish = (c, id, time, week = WEEK) => {
  const T = trail(id), medal = trackMedal(T, time);
  const pay = trackPay(T, medal, c.trackRuns(id, week), 1 + c.data.pr * 0.1);
  c.finishCourse(id, time, medal, week, pay);
  return pay;
};
// (the save after a step, checked, and taken as the next one's start)
const step = (s, c, now) => {
  const r = judge(s.P, s.M, raw(c), now);
  s.P = read(JSON.parse(Career.pack(r.d)));
  s.M = r.notes;
  return r;
};

test('a week on the 4WD tracks is never touched, and a repeat pays less', () => {
  const c = rich(), s = start(raw(c));
  let now = T0;
  const paid = [];
  for (let i = 0; i < 12; i++) {
    // ten minutes a run, saved every minute on the way round
    for (let k = 0; k < 10; k++) {
      now += 60000;
      c.ridden(60, 900);
      const r = step(s, c, now);
      assert.deepEqual([r.changed, r.flags], [false, []]);
    }
    paid.push(finish(c, 'staircase', i ? 600 : 500));
    if (i % 3 === 0) finish(c, 'banksia', 440);
    const r = step(s, c, now + 1000);
    assert.deepEqual([r.stale, r.changed, r.flags], [undefined, false, []], 'run ' + i);
  }
  // gold and in full, then half (silver from here on), a fifth to the ninth, a tenth after
  assert.deepEqual(paid, [105000, 43750, 17500, 17500, 17500, 17500, 17500, 17500, 17500, 8750, 8750, 8750]);
  assert.equal(s.P.trk.n.staircase, 12);
  assert.equal(s.P.src.w, paid.reduce((a, b) => a + b, 0) + 18000 + 9000 + 3600 + 3600);
});

test('4WD track money with no finish behind it goes back', () => {
  const c = rich(), s = start(raw(c));
  c.earn(70000, 'w');
  const r = judge(s.P, s.M, raw(c), T0 + 600000);
  assert.equal(r.d.cash, s.P.cash);
  assert.equal(r.d.earned, s.P.earned);
  assert.ok(r.changed);
  assert.equal(r.flags[0][0], 'track');
  // a finish counted, and paid as if it were the week's first three times over
  const e = rich(), q = start(raw(e));
  e.ridden(600, 900);
  finish(e, 'staircase', 500);
  e.earn(210000, 'w');
  const v = judge(q.P, q.M, raw(e), T0 + 600000);
  assert.equal(v.d.cash, q.P.cash + 105000);
  assert.equal(v.d.src.w, 105000);
  assert.equal(v.flags[0][0], 'track');
});

test('finishes typed in by hand: no faster than a track can be driven', () => {
  const c = rich(), s = start(raw(c));
  c.data.races['trk-staircase'] = { best: 500, medal: 2 };
  c.data.trk = { w: WEEK, n: { staircase: 40 } };
  let pay = 0;
  for (let i = 0; i < 40; i++) pay += trackPay(trail('staircase'), 2, i);
  c.earn(pay, 'w');
  const r = judge(s.P, s.M, raw(c), T0 + 10000);
  const could = Math.floor((TRACK_CLOCK + 10) / trail('staircase').min);
  assert.equal(r.d.trk.n.staircase, could);
  let most = 0;
  for (let i = 0; i < could; i++) most += trackPay(trail('staircase'), 2, i);
  assert.equal(r.d.cash, s.P.cash + most);
  assert.equal(r.flags[0][0], 'track');
  // and a count with no time on the board is not a finish
  const e = rich(), q = start(raw(e));
  e.data.trk = { w: WEEK, n: { washaway: 1 } };
  e.earn(30000, 'w');
  const v = judge(q.P, q.M, raw(e), T0 + 900000);
  assert.equal(v.d.cash, q.P.cash);
  assert.equal(v.d.trk.n.washaway, undefined);
});

test('the week cannot be wound on, or the count wound back, for full pay again', () => {
  const c = rich(), s = start(raw(c));
  c.ridden(1200, 900);
  finish(c, 'washaway', 460);
  finish(c, 'washaway', 460);
  assert.deepEqual(step(s, c, T0 + 1200000).flags, []);
  // next month's week, and the first finish of it
  c.ridden(600, 900);
  assert.equal(finish(c, 'washaway', 460, WEEK + 4), 45000);
  const r = judge(s.P, s.M, raw(c), T0 + 1800000);
  assert.deepEqual([r.d.trk.w, r.d.trk.n.washaway], [WEEK, 3]);
  assert.equal(r.d.cash, s.P.cash + trackPay(trail('washaway'), 2, 2));
  assert.equal(r.flags[0][0], 'track');
  // the count taken off again: the save says one finish, as it did before,
  // so there is no new one to pay for
  const e = rich(), q = start(raw(e));
  e.ridden(1200, 900);
  finish(e, 'washaway', 460);
  step(q, e, T0 + 1200000);
  e.data.trk.n = {};
  e.ridden(600, 900);
  assert.equal(finish(e, 'washaway', 460), 45000);
  const v = judge(q.P, q.M, raw(e), T0 + 1800000);
  assert.equal(v.d.trk.n.washaway, 1);
  assert.equal(v.d.cash, q.P.cash);
  assert.equal(v.flags[0][0], 'track');
});

test('a new week pays in full again', () => {
  const c = rich(), s = start(raw(c));
  c.ridden(3000, 900);
  for (let i = 0; i < 5; i++) finish(c, 'banksia', 440, WEEK - 1);
  // (the clock holds twenty minutes of finishes, and more for time ridden)
  assert.deepEqual(step(s, c, T0 + 3000000).flags, []);
  assert.equal(s.P.trk.n.banksia, 5);
  c.ridden(600, 900);
  assert.equal(finish(c, 'banksia', 440), 18000);
  const r = judge(s.P, s.M, raw(c), T0 + 3600000);
  assert.deepEqual([r.changed, r.flags], [false, []]);
  assert.deepEqual(r.d.trk, { w: WEEK, n: { banksia: 1 } });
});

test('a time no car can drive is not kept', () => {
  const c = rich(), s = start(raw(c));
  c.ridden(600, 900);
  finish(c, 'staircase', 700);
  step(s, c, T0 + 600000);
  c.data.races['trk-staircase'] = { best: 31.5, medal: 2 };
  const r = judge(s.P, s.M, raw(c), T0 + 700000);
  assert.deepEqual(r.d.races['trk-staircase'], { best: 700, medal: 0 });
  assert.equal(r.flags[0][0], 'track');
});

test('a game page from before the tracks neither goes stale nor loses them', () => {
  const c = rich(), s = start(raw(c));
  c.ridden(600, 900);
  finish(c, 'staircase', 500);
  step(s, c, T0 + 600000);
  // (it knows nothing of the finish counts or of track money as a source)
  c.earn(3000, 't');
  const old = raw(c);
  delete old.trk;
  delete old.src.w;
  const r = judge(s.P, s.M, old, T0 + 660000);
  assert.deepEqual([r.stale, r.changed, r.flags], [undefined, false, []]);
  assert.equal(r.d.trk.n.staircase, 1);
});

test('Track School pays once, and none of it is riding money', () => {
  const c = new Career(), { P, M } = start(raw(c));
  assert.ok(c.complete('tut-trk'));
  c.earn(2500, 'm');
  const r = judge(P, M, raw(c), T0 + 60000);
  assert.deepEqual([r.changed, r.flags], [false, []]);
  assert.equal(r.notes.bank, BURST); // (exact money: the riding bank is as full as it was)
  // the same money again, for a school that was already done, comes out of the riding bank
  assert.equal(c.complete('tut-trk'), false);
  const s = start(raw(c));
  c.earn(2500, 'm');
  assert.equal(judge(s.P, s.M, raw(c), T0 + 65000).notes.bank, BURST - 2500);
});

test('the new 4WDs cost what the garage says', () => {
  const c = rich(), s = start(raw(c));
  c.earn(200000, 't');
  assert.ok(c.buy(ski('goanna')));
  const r = judge(s.P, s.M, raw(c), T0 + 600000);
  assert.deepEqual([r.changed, r.flags], [false, []]);
  assert.ok(r.d.owned.includes('goanna'));
  const e = rich(), q = start(raw(e));
  e.data.owned.push('ringer', 'goanna');
  const v = judge(q.P, q.M, raw(e), T0 + 5000);
  assert.ok(!v.d.owned.includes('ringer') && !v.d.owned.includes('goanna'));
});

// ------------------------------------------------------------ the tiers past MASTERED
// (GOLD, DIAMOND, LEGEND: src/progress.js)
const TIERS = await import('../../src/progress.js');
const [GOLD, DIAMOND, LEGEND] = TIERS.MASTERY_TIERS;

test('XP ridden before there were tiers is claimed once, paid in full, and none of it is riding money', () => {
  // a save from before the tiers: far past MASTERED on two skis, nothing claimed
  const c = rich();
  c.data.mast = { rxp: LEGEND.xp + 120000, gti: GOLD.xp + 40000, trixx: 34000 };
  const { P, M } = start(raw(c));
  assert.equal(c.mastery('rxp').lv, 10); // (MASTERED, and no more, until it is claimed)
  const cash = c.data.cash, elite = c.data.elite;
  const ups = c.claimTiers();
  assert.deepEqual(ups.map((u) => u.skiId + u.lv), ['rxp11', 'rxp12', 'rxp13', 'gti11']);
  assert.equal(c.data.cash - cash, 25000 + 50000 + 100000 + 25000);
  assert.equal(c.data.elite - elite, 1 + 2 + 3 + 1);
  assert.equal(c.mastery('rxp').tier, 3);
  assert.equal(c.mastery('gti').tier, 1);
  assert.equal(c.mastery('trixx').tier, 0);
  assert.ok(c.hasCos('wrap', 'm-rxp-l') && c.hasCos('wrap', 'm-gti-g') && !c.hasCos('wrap', 'm-gti-d'));
  const r = judge(P, M, raw(c), T0 + 5000);
  assert.deepEqual([r.changed, r.flags], [false, []]);
  assert.equal(r.notes.bank, BURST); // (exact money: the riding bank is as full as it was)
  // a second claim finds nothing
  assert.deepEqual(c.claimTiers(), []);
  // the claim cannot be taken back off a save to be paid again...
  const again = start(raw(c));
  const wiped = raw(c);
  wiped.chal = [];
  const back = judge(again.P, again.M, wiped, T0 + 8000);
  assert.ok(back.d.chal.includes('legend:rxp') && back.d.chal.includes('gold:gti'));
  // ...and the same money again with no new tier behind it comes out of the riding bank
  c.earn(175000, 'x');
  assert.equal(judge(again.P, again.M, raw(c), T0 + 9000).notes.bank, BURST - 175000);
});

test('a tier claimed by hand, with no XP behind it, is nothing', () => {
  const c = rich(), { P, M } = start(raw(c));
  c.data.chal.push('gold:rxp', 'diamond:rxp', 'legend:rxp');
  c.data.elite += 6;
  assert.equal(c.mastery('rxp').lv, 0);
  assert.ok(!c.hasCos('wrap', 'm-rxp-g'));
  const r = judge(P, M, raw(c), T0 + 5000);
  assert.ok(r.d.elite <= P.elite + 1, String(r.d.elite));
});

test('riding a ski from MASTERED to LEGEND is never touched', () => {
  const c = rich();
  c.addMastery('gtr', 33000);
  let { P, M } = start(raw(c));
  let now = T0, tiers = 0;
  // (four minutes at a time, as fast as the best riders level a ski: 8,000
  // XP a minute, which is LEGEND in a little over five hours)
  for (let i = 0; i < 80; i++) {
    now += 240000;
    c.ridden(240, 900);
    for (const u of c.addMastery('gtr', 32000)) if (u.tier) tiers++;
    const r = judge(P, M, raw(c), now);
    assert.deepEqual([r.stale, r.changed, r.flags], [undefined, false, []], 'step ' + i);
    P = read(JSON.parse(Career.pack(r.d)));
    M = r.notes;
  }
  assert.equal(tiers, 3);
  assert.ok(c.mastery('gtr').top);
  assert.equal(c.tierCount(3), 1);
});

test('a save keeps its claimed tiers through a game page from before them', () => {
  const c = rich();
  c.data.mast = { rxp: GOLD.xp + 20000 };
  c.claimTiers();
  const s = start(raw(c));
  // (the old page cleans the save with its own rules: the claim is a string
  // in the list of challenges done, which it keeps)
  const old = Career.clean(JSON.parse(JSON.stringify(raw(c))));
  assert.ok(old.chal.includes('gold:rxp'));
  const r = judge(s.P, s.M, JSON.parse(Career.pack(old)), T0 + 5000);
  assert.deepEqual([r.stale, r.changed, r.flags], [undefined, false, []]);
});

test('the top tiers are the long grind, and a save keeps the XP for them', () => {
  // (DIAMOND and LEGEND are far above the XP a save used to keep: 1,033,000)
  assert.ok(DIAMOND.xp >= 5 * GOLD.xp && LEGEND.xp >= 3 * DIAMOND.xp);
  assert.deepEqual([GOLD.pay, DIAMOND.pay, LEGEND.pay], [25000, 50000, 100000]);
  const c = rich();
  c.data.mast = { rxp: LEGEND.xp + 5, gti: 9e12 };
  const kept = Career.clean(JSON.parse(JSON.stringify(raw(c)))).mast;
  assert.equal(kept.rxp, LEGEND.xp + 5);
  assert.equal(kept.gti, TIERS.MASTERY_XP_CAP);
  assert.ok(TIERS.MASTERY_XP_CAP > LEGEND.xp);
  // a save from before the change, at the most it could hold, is DIAMOND and not LEGEND
  const o = rich();
  o.data.mast = { rxp: 1033000 };
  assert.deepEqual(o.claimTiers().map((u) => u.lv), [11, 12]);
});

test('XP ridden toward LEGEND is not cut back by a game page from before the tiers', () => {
  const c = rich();
  c.data.mast = { rxp: 0, gti: 5000 };
  const s = start(raw(c));
  // (ridden up over a good while, so that the XP itself is believable)
  c.data.mast.rxp = LEGEND.xp - 40000;
  c.claimTiers();
  const P = read(raw(c));
  const M = notesFor(P, T0);
  // an old page keeps at most 1,033,000 for a craft, and rides a little more
  const old = JSON.parse(JSON.stringify(raw(c)));
  delete old.z;
  old.mast.rxp = 1033000;
  old.mast.gti = 5600;
  const r = judge(P, M, JSON.parse(Career.pack(old)), T0 + 60000);
  assert.deepEqual([r.stale, r.flags], [undefined, []]);
  // (put back, and sent back to that page so that the save kept is the whole one)
  assert.equal(r.changed, true);
  assert.equal(r.d.mast.rxp, LEGEND.xp - 40000);
  assert.equal(r.d.mast.gti, 5600);
  assert.equal(r.d.cash, P.cash);
  // and a save that follows on in the ordinary way is not touched
  c.data.mast.rxp += 900;
  const r2 = judge(P, M, raw(c), T0 + 60000);
  assert.deepEqual([r2.stale, r2.changed, r2.flags], [undefined, false, []]);
});

test('every tier claim fits where it is kept', () => {
  for (const s of SKIS) for (let lv = 11; lv <= TIERS.MASTERY_TOP; lv++) assert.ok(TIERS.tierKey(lv, s.id).length < 24, s.id);
  // (and no challenge is named like one)
  for (const ch of CHALLENGES) assert.ok(!ch.id.includes(':'));
});

// ------------------------------------------------------------ the surf shop
// (surfboards bought once and kept with the style items: src/surfboards.js)
const { SHOP_BOARDS, BOARDS: SURF_DECKS, shopBoard, scoreBoard, payLift } = await import('../../src/surfboards.js');

test('a surfboard costs what the surf shop says', () => {
  const c = rich(), s = start(raw(c));
  c.earn(400000, 't');
  assert.equal(c.buyBoard('skipjack'), 'ok');
  assert.equal(c.buyBoard('skipjack'), 'owned');
  assert.equal(c.buyBoard('opal'), 'poor');
  const r = judge(s.P, s.M, raw(c), T0 + 600000);
  assert.deepEqual([r.changed, r.flags], [false, []]);
  assert.ok(r.d.cos.includes('board:skipjack'));
  assert.equal(r.d.spent - s.P.spent, shopBoard('skipjack').price);
});

test('a surfboard that was not paid for goes back', () => {
  const c = rich(), { P, M } = start(raw(c));
  c.data.cos.push('board:opal', 'board:southerly');
  const r = judge(P, M, raw(c), T0 + 5000);
  assert.ok(!r.d.cos.includes('board:opal') && !r.d.cos.includes('board:southerly'));
  assert.ok(r.flags.some((f) => f[0] === 'unpaid'));
  // (nor with made-up money)
  const e = rich(), q = start(raw(e));
  e.earn(3e7, 't');
  assert.equal(e.buyBoard('opal'), 'ok');
  const v = judge(q.P, q.M, raw(e), T0 + 5000);
  assert.ok(!v.d.cos.includes('board:opal'));
});

test('a game page from before the surf shop does not lose a board', () => {
  const c = rich();
  c.earn(400000, 't');
  let s = start(raw(c));
  assert.equal(c.buyBoard('galah'), 'ok');
  const r = judge(s.P, s.M, raw(c), T0 + 600000);
  assert.ok(r.d.cos.includes('board:galah'));
  // (an old page knows no boards: what it sends has none)
  const old = raw(c);
  old.cos = old.cos.filter((k) => !k.startsWith('board:'));
  old.cash += 500;
  old.earned += 500;
  old.src.t += 500;
  const v = judge(read(raw(c)), r.notes, old, T0 + 660000);
  assert.ok(v.d.cos.includes('board:galah'));
  assert.equal(v.stale, undefined);
  // (kept quietly: sent back, the old page would only drop it again, and
  // build its craft anew at every save)
  assert.equal(v.changed, false);
  assert.equal(v.quiet, true);
});

test('the surfboards: free ones for everyone, the rest priced, and every id fits a score', () => {
  assert.deepEqual(SURF_DECKS.slice(0, 4).map((b) => [b.id, b.price]), [['short', undefined], ['fish', undefined], ['step', undefined], ['long', undefined]]);
  assert.equal(SHOP_BOARDS.length, SURF_DECKS.length - 4);
  for (const b of SHOP_BOARDS) {
    assert.ok(b.price >= 100000 && /^[a-z0-9]{1,12}$/.test(b.id), b.id);
    assert.ok(b.name === b.name.toUpperCase() && b.about.length > 20, b.id);
  }
  // (dearer is never worse at the thing a board is for)
  const prices = SHOP_BOARDS.map((b) => b.price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
});

// The best a perfect rider made in the tests (a machine that never misses,
// on Storm Coast, where waves pay half as much again): the server has to let
// that through for the board's owner, and still hold everyone else to RATE.
const BEST = { free: 55300, club: 69100, pro: 72100, opal: 82600 };
const surfFor = (c, perMin, mins, P, M, t0) => {
  let now = t0, bad = 0;
  for (let i = 0; i < mins * 2; i++) {
    now += 30000;
    c.ridden(30, 900);
    c.earn(perMin / 2, 't');
    const r = judge(P, M, raw(c), now);
    if (r.changed || r.flags.length) bad++;
    P = read(JSON.parse(Career.pack(r.d)));
    M = r.notes;
    if (r.changed) c.use(JSON.parse(Career.pack(r.d)), c.key);
  }
  return { bad, P, M, now };
};

test('an hour of perfect surfing on the Black Opal is never touched', () => {
  assert.equal(payLift(['board:opal']), 1.7);
  assert.equal(payLift(['board:southerly', 'board:galah']), 1.7);
  assert.equal(payLift(['board:galah', 'board:willy']), 1.5);
  assert.equal(payLift(['board:skipjack']), 1.4);
  assert.equal(payLift(['board:nope']), 1);
  assert.equal(payLift(['wrap:pink']), 1);
  assert.equal(payLift(undefined), 1);
  assert.ok(RATE * payLift(['board:opal']) > BEST.opal * 1.05, 'room over the best measured');
  assert.ok(RATE * payLift(['board:galah']) > BEST.club * 1.03 && RATE * payLift(['board:willy']) > BEST.pro * 1.05);
  for (const [id, per] of [['petrel', BEST.club], ['willy', BEST.pro]]) {
    const e = rich();
    e.data.cos.push('board:' + id);
    const q = start(raw(e));
    assert.equal(surfFor(e, per, 60, q.P, q.M, T0).bad, 0, id);
  }
  const c = rich();
  c.data.cos.push('board:opal');
  const s = start(raw(c));
  const r = surfFor(c, BEST.opal, 60, s.P, s.M, T0);
  assert.equal(r.bad, 0);
});

test('the same money without the board is still held to the old limit', () => {
  const c = rich(), s = start(raw(c));
  const r = surfFor(c, BEST.opal, 60, s.P, s.M, T0);
  assert.ok(r.bad > 0);
  assert.ok(r.P.earned < 60000 + BURST + 61 * RATE, String(r.P.earned));
  // (and what a perfect rider makes on a free board is not far over it: the
  // bank's burst covers a very good half hour)
  const e = rich(), q = start(raw(e));
  assert.equal(surfFor(e, RATE * 0.98, 60, q.P, q.M, T0).bad, 0);
});

test('a surfing score says which board only when it could have been that one', () => {
  const has = ['wrap:pink', 'board:opal'];
  assert.equal(scoreBoard('short', null), 'short');
  assert.equal(scoreBoard('long', []), 'long');
  assert.equal(scoreBoard('opal', has), 'opal');
  assert.equal(scoreBoard('opal', []), '');
  assert.equal(scoreBoard('opal', 'board:opal'), '');
  assert.equal(scoreBoard('southerly', has), '');
  assert.equal(scoreBoard('nope', has), '');
  assert.equal(scoreBoard(undefined, has), '');
});
