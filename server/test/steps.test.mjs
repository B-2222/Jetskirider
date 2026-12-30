// Where new players stop (src/steps.js and server/src/steps.js).
//   node --test test/steps.test.mjs
// The first half needs nothing. The second half needs a local server:
//   npx wrangler d1 migrations apply jetski --local ; npx wrangler dev --port 8787
// (API_PORT picks another port; without a server those tests are skipped)
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// ---- the game's side, with a pretend browser
const box = new Map();
globalThis.localStorage = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
const hidden = [];
globalThis.addEventListener = (n, f) => n === 'pagehide' && hidden.push(f);
globalThis.document = { visibilityState: 'visible', addEventListener: () => {} };
const { initSteps, step, STEPS, _reset } = await import('../../src/steps.js');
const { dayNow } = await import('../../src/daily.js');
const DAY = 86400000;
const KEY = 'jetski-steps';
const start = (t = Date.UTC(2027, 0, 5, 4)) => { _reset(); mock.timers.reset(); mock.timers.enable({ apis: ['setTimeout', 'Date'], now: t }); hidden.length = 0; };
const flushAll = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
const later = async (ms) => { mock.timers.tick(ms); await flushAll(); };
const server = (fail) => { const got = []; const send = async (body, last) => { if (fail && fail()) throw new Error('down'); got.push({ ...body, s: [...body.s], last }); }; return { got, send }; };

test('a new player: the first steps go together in one small request, each counted once', async () => {
  box.clear(); start();
  const sv = server();
  initSteps({ send: sv.send, fresh: true, touch: true });
  step('press'); step('ride'); step('school'); step('ride');
  assert.equal(sv.got.length, 0, 'held for a few seconds');
  await later(6000);
  assert.deepEqual(sv.got, [{ d: dayNow(), k: 'm', s: ['load', 'press', 'ride', 'school'], last: false }]);
  step('l1'); step('l1'); step('nonsense');
  await later(6000);
  assert.deepEqual(sv.got[1].s, ['l1']);
  await later(60000);
  assert.equal(sv.got.length, 2, 'nothing more is sent');
});

test('somebody who has played before is never counted, now or later', async () => {
  box.clear(); start();
  const sv = server();
  initSteps({ send: sv.send, fresh: false, touch: false });
  step('ride'); step('buy');
  await later(60000);
  assert.equal(sv.got.length, 0);
  assert.equal(box.get(KEY), 'old');
  _reset();
  initSteps({ send: sv.send, fresh: true, touch: false }); // (even if their save looks new next time)
  step('ride');
  await later(60000);
  assert.equal(sv.got.length, 0);
});

test('what is kept in the browser: the first day and the steps, nothing about the person', async () => {
  box.clear(); start();
  initSteps({ send: server().send, fresh: true, touch: false });
  step('ride');
  assert.deepEqual(Object.keys(JSON.parse(box.get(KEY))).sort(), ['d', 'p', 's']);
});

test('no server: the steps wait, without asking again and again, and go with the next one', async () => {
  box.clear(); start();
  let down = true, tries = 0;
  const sv = server(() => (tries++, down));
  initSteps({ send: sv.send, fresh: true, touch: false });
  await later(6000);
  await later(120000);
  assert.equal(tries, 1, 'one try, not one every few seconds');
  down = false;
  step('ride');
  await later(6000);
  assert.deepEqual(sv.got.map((g) => g.s), [['load', 'ride']]);
});

test('still waiting from last time: sent on the next visit, on the day they first played', async () => {
  box.clear(); start();
  initSteps({ send: server(() => true).send, fresh: true, touch: false });
  const first = dayNow();
  await later(6000);
  start(Date.UTC(2027, 0, 5, 4) + 2 * DAY);
  const sv = server();
  initSteps({ send: sv.send, fresh: false, touch: false });
  await later(6000);
  assert.deepEqual(sv.got, [{ d: first, k: 'd', s: ['load', 'back1'], last: false }]);
});

test('coming back: the next day, a week later, and after 30 days it is over', async () => {
  box.clear(); start();
  const t0 = Date.UTC(2027, 0, 5, 4);
  let sv = server();
  initSteps({ send: sv.send, fresh: true, touch: false });
  await later(6000);
  start(t0 + 3 * 3600000); // (the same day: not "back")
  sv = server(); initSteps({ send: sv.send, fresh: false, touch: false }); await later(6000);
  assert.equal(sv.got.length, 0);
  start(t0 + DAY);
  sv = server(); initSteps({ send: sv.send, fresh: false, touch: false }); await later(6000);
  assert.deepEqual(sv.got.map((g) => g.s), [['back1']]);
  start(t0 + 8 * DAY);
  sv = server(); initSteps({ send: sv.send, fresh: false, touch: false }); await later(6000);
  assert.deepEqual(sv.got.map((g) => g.s), [['back7']]);
  start(t0 + 31 * DAY);
  sv = server(); initSteps({ send: sv.send, fresh: false, touch: false }); step('buy'); await later(6000);
  assert.equal(sv.got.length, 0);
  assert.equal(box.get(KEY), 'old');
});

test('the page closing: what is waiting goes at once, and is not sent again next time', async () => {
  box.clear(); start();
  let sv = server();
  initSteps({ send: sv.send, fresh: true, touch: true });
  step('ride');
  hidden.forEach((f) => f());
  await flushAll();
  assert.deepEqual(sv.got, [{ d: dayNow(), k: 'm', s: ['load', 'ride'], last: true }]);
  start();
  sv = server(); initSteps({ send: sv.send, fresh: false, touch: true }); await later(6000);
  assert.equal(sv.got.length, 0);
  mock.timers.reset();
});

// ---- the server's side
const H = 'http://127.0.0.1:' + (process.env.API_PORT || 8787);
const SITE = 'https://jetski-rider.com';
const up = await fetch(H + '/ping', { headers: { origin: SITE } }).then((r) => r.ok, () => false);
const post = (body, origin = SITE) => fetch(H + '/step', { method: 'POST', headers: { origin }, body: JSON.stringify(body) });
const sql = (q) => JSON.parse(execFileSync(process.execPath, [(process.env.WRANGLER || 'node_modules/wrangler/bin/wrangler.js'), 'd1', 'execute', 'jetski', '--local', '--json', '--command', q], { encoding: 'utf8', env: { ...process.env, WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false', CI: '1' } }).replace(/^[^[]*/, ''))[0].results;
const n = (day, kind, s) => (sql(`SELECT n FROM steps WHERE day = ${day} AND kind = '${kind}' AND step = '${s}'`)[0] || { n: 0 }).n;

test('the server adds one to each step, and keeps totals only', { skip: !up }, async () => {
  const d = dayNow() - 3; // (a day of its own for this test)
  const before = n(d, 'm', 'load');
  assert.deepEqual(await (await post({ d, k: 'm', s: ['load', 'ride'] })).json(), { ok: true });
  assert.deepEqual(await (await post({ d, k: 'm', s: ['load', 'load', 'l1', 'made-up', 7] })).json(), { ok: true });
  assert.equal(n(d, 'm', 'load'), before + 2, 'twice in one request counts once');
  assert.ok(n(d, 'm', 'ride') >= 1 && n(d, 'm', 'l1') >= 1);
  assert.equal(sql(`SELECT COUNT(*) AS c FROM steps WHERE step NOT IN (${STEPS.map((s) => `'${s}'`).join(',')})`)[0].c, 0, 'only steps the game knows');
  assert.deepEqual(sql('PRAGMA table_info(steps)').map((c) => c.name), ['day', 'kind', 'step', 'n'], 'no column that could say who');
  await post({ d, k: 'x', s: ['buy'] });
  assert.ok(n(d, 'd', 'buy') >= 1, 'anything but a phone is a computer');
});

test('the server turns away days that cannot be, and other websites', { skip: !up }, async () => {
  for (const bad of [{ d: dayNow() + 5, s: ['load'] }, { d: dayNow() - 40, s: ['load'] }, { d: 1.5, s: ['load'] }, { d: dayNow(), s: 'load' }, { d: dayNow(), s: Array(40).fill('load') }, { s: ['load'] }]) {
    assert.equal((await (await post(bad)).json()).e, 'what?', JSON.stringify(bad));
  }
  const total = () => sql('SELECT COALESCE(SUM(n), 0) AS t FROM steps')[0].t;
  const was = total();
  assert.equal((await post({ d: dayNow(), s: ['load'] }, 'https://evil.example')).status, 403);
  assert.equal(total(), was, 'and none of that was counted');
});
