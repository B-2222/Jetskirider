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
  assert.equal(TIER_AT.length, 31);
  assert.equal(PASS_TOTAL, 2400);
  assert.equal(PASS_DAY_MAX, 130);
  assert.equal(tierOf(39), 0);
  assert.equal(tierOf(40), 1);
  assert.equal(tierOf(PASS_TOTAL + 5000), 30);
  for (const s of SEASONS) {
    assert.equal(s.tiers.length, 30);
    for (const rs of s.tiers) {
      assert.ok(rs.length >= 1);
      for (const r of rs) assert.ok(r.p > 0 || r.c > 0 || r.e > 0 || (r.i && itemOfTest(r.i)), JSON.stringify(r));
    }
    // (every pass item in the shop is on a tier of its season, and the other way round)
    const all = tierLoot(s, 0, 30);
    assert.equal(new Set(all.items).size, all.items.length);
    assert.equal(all.pearls, 800);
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
    for (let day = TODAY; day <= Math.min(S1.to, TODAY + 40); day++) {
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
  assert.equal(c.data.pass.t, 30);
  assert.ok(c.data.cos.includes('wrap:s1-swell'));
  assert.ok(c.data.prl.e >= 800);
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
