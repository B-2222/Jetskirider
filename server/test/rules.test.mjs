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
