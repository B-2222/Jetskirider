// The log-only notes and the admin's desk: node --test test/watch.test.mjs
// (The database is SQLite in memory, made from the real migrations.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { Career } = await import('../../src/career.js');
const { judge, read, notesFor, BURST } = await import('../src/save-rules.js');
const { lookSave, lookScore, note, watching } = await import('../src/watch.js');
const desk = await import('../src/desk.js');
const { SKIS } = await import('../../src/specs.js');

function base() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync('migrations').sort()) db.exec(fs.readFileSync('migrations/' + f, 'utf8'));
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    first: async (col) => { const r = db.prepare(sql).get(...args); return r === undefined ? null : col ? r[col] : { ...r }; },
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  const DB = { prepare, batch: async (l) => { const out = []; for (const s of l) out.push(/^\s*select/i.test(s.sql || '') ? await s.all() : await s.all()); return out; } };
  return { env: { DB }, db };
}
const raw = (c) => JSON.parse(Career.pack(c.data));
const put = (db, uid, c, n) => {
  db.prepare('INSERT INTO users (uid, email, made) VALUES (?, ?, 1)').run(uid, uid + '@example.com');
  db.prepare('INSERT INTO saves (uid, c, n, t, m) VALUES (?, ?, ?, 1, ?)').run(uid, Career.pack(c.data), n, JSON.stringify({ off: 0, bank: BURST, at: Date.now(), day: 1, dd: 0, td: 0 }));
};
// one save after another through the rules and the notes, as saves.js does it
const player = (c, t0) => {
  let P = read(raw(c)), M = notesFor(P, t0), all = [];
  return { notes: all, save(now) {
    const r = raw(c), v = judge(P, M, r, now);
    assert.ok(!v.stale);
    all.push(...v.flags.map((f) => f[0]), ...lookSave({ P, raw: r, N: v.d, was: M, m: v.notes, now, had: v.flags.map((f) => f[0]) }).map((f) => f[0]));
    (P = v.d), (M = JSON.parse(JSON.stringify(v.notes)));
    return v;
  } };
};

test('a normal player, three hours of the best riding anybody has done: no notes at all', () => {
  const c = new Career(), p = player(c, Date.now());
  let now = Date.now();
  for (let i = 0; i < 180; i++) {
    now += 60000;
    c.ridden(60, 900);
    c.earn(30000, 't');
    c.addXp(7800);
    for (const s of SKIS) if (!s.admin && s.price && !c.data.owned.includes(s.id) && s.price < c.data.cash / 2) { c.spend(s.price); c.data.owned.push(s.id); break; }
    assert.equal(p.save(now).changed, false);
  }
  assert.deepEqual(p.notes, []);
  assert.ok(c.data.owned.length > 5);
});

test('a cheater: admin craft, levels in small steps, and an edited save are all noted', () => {
  const c = new Career(), p = player(c, Date.now());
  let now = Date.now();
  c.data.owned.push('hyper2000');
  const v = p.save((now += 1000));
  assert.ok(!v.d.owned.includes('hyper2000'), 'still taken out, as before');
  c.data.owned = c.data.owned.filter((x) => x !== 'hyper2000');
  // under the limit for one save each time, but ten of them in ten seconds
  for (let i = 0; i < 10; i++) c.addXp(60000), p.save((now += 1000));
  c.data.tamp = 1;
  p.save((now += 1000));
  for (const w of ['admin craft', 'xp today', 'edited save']) assert.ok(p.notes.includes(w), w + ' in ' + p.notes);
});

test('old money is noted once, and gifts from the admin do not count', () => {
  const rich = new Career();
  rich.data.cash = 1e17; rich.data.earned = 1e17; rich.data.rt = 8000;
  const p = player(rich, Date.now());
  p.save(Date.now() + 1000); p.save(Date.now() + 2000); p.save(Date.now() + 3000);
  assert.equal(p.notes.filter((x) => x === 'old money').length, 1);
  const lucky = new Career();
  lucky.earn(61e6, 'g'); lucky.earn(500000, 't'); lucky.data.rt = 7200;
  const q = player(lucky, Date.now());
  q.save(Date.now() + 1000);
  assert.deepEqual(q.notes, []);
});

test('scores: the best real ones are fine, the odd ones are noted', () => {
  for (const [b, v] of [['tricks', 285016], ['race-bay', 44.38], ['race-gorge', 47.32], ['mx-bike', 51.905], ['mx-4wd', 67.887]]) assert.deepEqual(lookScore(b, v, 150000, 9000), [], b);
  assert.equal(lookScore('tricks', 450000, 400000, 9000)[0][0], 'high score');
  assert.equal(lookScore('tricks', 200000, 1500, 9000)[0][0], 'score jump');
  assert.equal(lookScore('tricks', 200000, null, 20)[0][0], 'score jump');
  assert.equal(lookScore('race-bay', 20, null, 9000)[0][0], 'fast time');
  // (surfing: a barrel board from the surf shop has more room before a look)
  assert.equal(lookScore('surf-barrel', 21.5, null, 9000)[0][0], 'long barrel');
  assert.equal(lookScore('surf-barrel', 21.5, null, 9000, 'short')[0][0], 'long barrel');
  assert.equal(lookScore('surf-barrel', 21.5, null, 9000, 'galah')[0][0], 'long barrel', 'not a barrel board');
  assert.deepEqual(lookScore('surf-barrel', 21, null, 9000, 'short'), []);
  assert.deepEqual(lookScore('surf-barrel', 21.5, null, 9000, 'opal'), []);
  assert.deepEqual(lookScore('surf-barrel', 23, null, 9000, 'keyhole'), []);
  assert.equal(lookScore('surf-barrel', 24, null, 9000, 'opal')[0][0], 'long barrel');
  assert.equal(lookScore('surf-barrel', 23.5, null, 9000, 'keyhole')[0][0], 'long barrel');
});

test('broken saves never throw', () => {
  for (const r of [{}, { owned: 5, cos: 'x', mast: 3 }, { owned: [null, {}], cos: [1, null, 'a'] }]) assert.ok(Array.isArray(lookSave({ P: null, raw: r, N: read(r), was: null, m: {}, now: Date.now() })));
  assert.ok(Array.isArray(lookSave({ P: null, raw: null, N: null, was: null, m: null, now: 0 })));
});

test('the list, "it is fine", and the off switch', async () => {
  const { env, db } = base();
  put(db, 'player1', new Career(), 'One');
  put(db, 'boss1', new Career(), 'Boss');
  db.exec("INSERT INTO admins VALUES ('boss1')");
  await note(env, 'player1', [['admin craft', 'a'], ['xp today', 'b']]);
  await note(env, 'player1', [['admin craft', 'c']]);
  await note(env, 'boss1', [['admin craft', 'never listed']]);
  let l = await desk.list(env);
  assert.deepEqual(l.rows.map((r) => [r.n, r.why, r.times]).sort(), [['One', 'admin craft', 2], ['One', 'xp today', 1]]);
  assert.ok(!JSON.stringify(l).includes('@'), 'no emails');
  const row = l.rows.find((r) => r.why === 'xp today');
  await desk.fine(env, { uid: 'boss1' }, { u: 'player1', day: row.day, why: row.why });
  assert.equal((await desk.list(env)).rows.length, 1);
  assert.equal((await desk.power(env, {}, { on: false })).on, false);
  await note(env, 'player1', [['edited save', 'x']]);
  l = await desk.list(env);
  assert.deepEqual([l.on, l.rows.length], [false, 1]);
  await desk.power(env, {}, { on: true });
  await note(env, 'player1', [['edited save', 'x']]);
  assert.equal((await desk.list(env)).rows.length, 2);
});

test('no database, or an old one: notes fail quietly', async () => {
  await watching({ DB: { prepare: () => ({ first: async () => 'on' }) } }, true);
  await note({ DB: { prepare: () => { throw new Error('gone'); } } }, 'x', [['a', 'b']]);
});

test('taking an item off, their next save, and putting it back', async () => {
  const { env, db } = base(), by = { uid: 'boss1' };
  const c = new Career();
  c.earn(900000, 't'); c.spend(500000); c.data.owned.push('rxp1500'); c.data.trimx.rxp1500 = 2; c.data.cos.push('wrap:barsa'); c.data.eq.wrap = 'barsa';
  const id = c.data.owned.find((x) => x !== 'trixx');
  put(db, 'p', c, 'P'); put(db, 'boss1', new Career(), 'Boss'); db.exec("INSERT INTO admins VALUES ('boss1')");
  const theirs = raw(c), now = () => read(JSON.parse(db.prepare("SELECT c FROM saves WHERE uid = 'p'").get().c)), m = () => JSON.parse(db.prepare("SELECT m FROM saves WHERE uid = 'p'").get().m);
  const seen = await desk.look(env, by, { u: 'p' });
  assert.ok(seen.craft.some((x) => x.id === id) && !JSON.stringify(seen).includes('@'));
  await desk.take(env, by, { u: 'p', kind: 'craft', id });
  await desk.take(env, by, { u: 'p', kind: 'style', id: 'wrap:barsa' });
  assert.ok(!now().owned.includes(id) && !now().cos.includes('wrap:barsa') && !now().eq.wrap);
  assert.equal(now().cash, read(theirs).cash, 'cash is left alone');
  assert.equal(Career.sealed(JSON.parse(db.prepare("SELECT c FROM saves WHERE uid = 'p'").get().c)), 'ok', 'sealed, so it does not look edited');
  await assert.rejects(desk.take(env, by, { u: 'p', kind: 'craft', id }), /not theirs/);
  await assert.rejects(desk.take(env, by, { u: 'p', kind: 'craft', id: 'trixx' }), /what/);
  await assert.rejects(desk.take(env, by, { u: 'boss1', kind: 'craft', id }), /what/, "never an admin's");
  // their game, still open, sends the old save: the items stay gone
  const r = structuredClone(theirs);
  assert.equal(desk.dropTaken(r, m().tk), true);
  const v = judge(now(), m(), r, Date.now());
  assert.ok(!v.stale && !v.d.owned.includes(id) && !v.d.cos.includes('wrap:barsa') && !v.flags.length);
  const a = (await desk.list(env)).acts.find((x) => x.act === 'take' && x.undo && x.what === SKIS.find((s) => s.id === id).name);
  await desk.back(env, by, { id: a.id });
  assert.ok(now().owned.includes(id));
  assert.ok(!(m().tk || []).some((x) => x.endsWith('|' + id)));
  await assert.rejects(desk.back(env, by, { id: a.id }), /what/, 'once');
});
