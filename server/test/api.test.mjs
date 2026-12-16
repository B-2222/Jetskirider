// Accounts, saves and leaderboards, against a local server:
//   npx wrangler dev --port 8787     (in one window, with .dev.vars)
//   node --test test/api.test.mjs    (in another)
// It only runs against this computer: it makes up accounts and scores.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, webcrypto } from 'node:crypto';
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { Career } = await import('../../src/career.js');
const { SKIS } = await import('../../src/specs.js');
const { thisWeek } = await import('../../src/boards.js');

const H = 'http://127.0.0.1:8787';
const SITE = 'https://jetskirider.vercel.app';
const raw = (path, body, origin = SITE) => fetch(H + path, { method: 'POST', headers: { origin }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const post = async (path, body) => (await raw(path, body)).json();
const get = async (path) => (await fetch(H + path, { headers: { origin: SITE } })).json();
const sql = (q) => JSON.parse(execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'jetski', '--local', '--json', '--command', q], { encoding: 'utf8', env: { ...process.env, WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false' } }))[0].results;
const run = Date.now().toString(36);
let nth = 0;
const mail = () => 'test' + run + ++nth + '@example.com';
const account = async (email = mail(), pass = 'secret12') => ({ ...(await post('/auth/signup', { email, pass })), email, pass });
const pack = (c) => Career.pack(c.data);

test('sign up, log in, log out', async () => {
  const a = await account();
  assert.ok(a.ok && a.k && /^[A-Za-z0-9]{28}$/.test(a.uid));
  assert.equal((await post('/auth/signup', { email: a.email.toUpperCase(), pass: 'secret12' })).e, 'auth/email-already-in-use');
  assert.equal((await post('/auth/signup', { email: mail(), pass: '123' })).e, 'auth/weak-password');
  assert.equal((await post('/auth/signup', { email: 'nonsense', pass: 'secret12' })).e, 'auth/invalid-email');
  assert.equal((await post('/auth/login', { email: a.email, pass: 'wrong123' })).e, 'auth/invalid-credential');
  assert.equal((await post('/auth/login', { email: mail(), pass: 'wrong123' })).e, 'auth/invalid-credential');
  const b = await post('/auth/login', { email: ' ' + a.email.toUpperCase(), pass: 'secret12' });
  assert.equal(b.uid, a.uid);
  const m = await post('/me', { k: b.k });
  assert.deepEqual([m.email, m.c, m.admin], [a.email, null, false]);
  await post('/auth/logout', { k: b.k });
  assert.equal((await post('/me', { k: b.k })).e, 'login');
  assert.ok((await post('/me', { k: a.k })).ok, 'the other device stays logged in');
});

test("an old account: Firebase's hash is checked, then replaced", async () => {
  // (the example in Firebase's own scrypt repository)
  const email = mail();
  const uid = 'OldFirebaseUser' + run;
  sql(`INSERT INTO users (uid, email, algo, hash, salt, made) VALUES ('${uid}', '${email}', 'fb', 'lSrfV15cpx95/sZS2W9c9Kp6i/LVgQNDNC/qzrCnh1SAyZvqmZqAjTdn3aoItz+VHjoZilo78198JAdRuid5lQ==', '42xEC+ixf3L2lw==', 1)`);
  assert.equal((await post('/auth/login', { email, pass: 'user1passwore' })).e, 'auth/invalid-credential');
  assert.equal((await post('/auth/login', { email, pass: 'user1password' })).uid, uid);
  assert.equal(sql(`SELECT algo FROM users WHERE uid = '${uid}'`)[0].algo, 's1');
  assert.equal((await post('/auth/login', { email, pass: 'user1password' })).uid, uid);
  assert.equal((await post('/auth/login', { email, pass: 'user1passwore' })).e, 'auth/invalid-credential');
});

test('too many wrong passwords: that email waits, others do not', async () => {
  const a = await account(), b = await account();
  for (let i = 0; i < 10; i++) assert.equal((await post('/auth/login', { email: a.email, pass: 'nope' + i + 'xx' })).e, 'auth/invalid-credential');
  assert.equal((await post('/auth/login', { email: a.email, pass: a.pass })).e, 'auth/too-many-requests');
  assert.ok((await post('/auth/login', { email: b.email, pass: b.pass })).ok);
});

test('a reset link works once, logs every device out, and runs out after an hour', async () => {
  const a = await account();
  assert.deepEqual(await post('/auth/forgot', { email: a.email }), { ok: true });
  assert.deepEqual(await post('/auth/forgot', { email: mail() }), { ok: true }, 'no hint about who has an account');
  await new Promise((r) => setTimeout(r, 500));
  const [row] = sql(`SELECT exp, used FROM resets WHERE uid = '${a.uid}'`);
  assert.ok(Math.abs(row.exp - Date.now() - 3600000) < 60000 && !row.used);
  // (the link itself is only in the email: put one here we know)
  const th = (t) => createHash('sha256').update('jetski/' + t).digest('hex');
  const t = 'T' + run + 'x'.repeat(30), old = 'U' + run + 'x'.repeat(30);
  sql(`INSERT INTO resets (th, uid, exp) VALUES ('${th(t)}', '${a.uid}', ${Date.now() + 3600000}), ('${th(old)}', '${a.uid}', ${Date.now() - 1000})`);
  assert.equal((await post('/auth/reset', { token: old, pass: 'brandnew1' })).e, 'used');
  assert.equal((await post('/auth/reset', { token: t, pass: '123' })).e, 'auth/weak-password');
  assert.ok((await post('/auth/reset', { token: t, pass: 'brandnew1' })).ok);
  assert.equal((await post('/auth/reset', { token: t, pass: 'brandnew2' })).e, 'used');
  assert.equal((await post('/me', { k: a.k })).e, 'login');
  assert.equal((await post('/auth/login', { email: a.email, pass: a.pass })).e, 'auth/invalid-credential');
  assert.ok((await post('/auth/login', { email: a.email, pass: 'brandnew1' })).ok);
});

test('a made-up Firebase login is not swapped', async () => {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const fake = enc({ alg: 'RS256', kid: 'nope' }) + '.' + enc({ sub: 'someone', aud: 'jetskirider-8883e' }) + '.' + enc('sig');
  assert.equal((await post('/auth/swap', { id: fake })).e, 'login');
  assert.equal((await post('/auth/swap', { id: 'x' })).e, 'login');
  // the checks themselves, with a key of our own
  const { readIdToken } = await import('../src/auth.js').catch(() => ({}));
  if (!readIdToken) return;
  const kp = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await webcrypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
  const now = Math.floor(Date.now() / 1000);
  const make = async (o) => {
    const s = enc({ alg: 'RS256', kid: 'k1' }) + '.' + enc({ sub: 'u1', aud: 'proj', iss: 'https://securetoken.google.com/proj', iat: now, exp: now + 3600, ...o });
    return s + '.' + Buffer.from(await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, Buffer.from(s))).toString('base64url');
  };
  assert.equal(await readIdToken(await make({}), 'proj', [jwk]), 'u1');
  assert.equal(await readIdToken(await make({ exp: now - 10 }), 'proj', [jwk]), null);
  assert.equal(await readIdToken(await make({ aud: 'other' }), 'proj', [jwk]), null);
  const t = await make({});
  assert.equal(await readIdToken(t.slice(0, -8) + 'AAAAAAAA', 'proj', [jwk]), null);
});

test('a save comes back as it was', async () => {
  const a = await account();
  const c = new Career();
  c.earn(40000, 't');
  c.buy(SKIS.find((s) => s.id === 'gti'));
  const r = await post('/save', { k: a.k, c: pack(c), n: 'Wave Rider', w: 'page1' });
  assert.deepEqual([r.ok, r.rev, r.c], [true, 1, undefined]);
  const m = await post('/me', { k: a.k });
  assert.equal(m.c, pack(c));
  assert.equal(m.n, 'Wave Rider');
  assert.equal(Career.sealed(JSON.parse(m.c)), 'ok');
});

test('made-up cash is taken back off, and noted', async () => {
  const a = await account();
  const c = new Career();
  c.earn(9000, 't');
  await post('/save', { k: a.k, c: pack(c) });
  c.data.cash = 1e12;
  const r = await post('/save', { k: a.k, c: pack(c) });
  assert.equal(JSON.parse(r.c).cash, 9500);
  assert.equal(Career.sealed(JSON.parse(r.c)), 'ok', 'sealed, so the game does not call it tampered');
  assert.equal(JSON.parse((await post('/me', { k: a.k })).c).cash, 9500);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(sql(`SELECT why FROM flags WHERE uid = '${a.uid}'`)[0].why, 'cash');
});

test("an older device does not undo a newer one's save", async () => {
  const a = await account();
  const c = new Career();
  c.earn(5000, 't');
  const first = pack(c);
  c.earn(5000, 't');
  await post('/save', { k: a.k, c: pack(c) });
  const r = await post('/save', { k: a.k, c: first });
  assert.ok(r.stale);
  assert.equal(JSON.parse(r.c).earned, 10000);
});

test('two saves at the same moment both land safely', async () => {
  const a = await account();
  const c = new Career();
  await post('/save', { k: a.k, c: pack(c) });
  const all = [];
  for (let i = 0; i < 6; i++) {
    c.earn(100, 't');
    all.push(post('/save', { k: a.k, c: pack(c) }));
  }
  const r = await Promise.all(all);
  assert.ok(r.every((x) => x.ok || x.stale || x.e === 'busy'));
  await post('/save', { k: a.k, c: pack(c) });
  assert.equal(JSON.parse((await post('/me', { k: a.k })).c).earned, 600);
});

test("the admin's account is not held to the rules", async () => {
  const a = await account();
  sql(`INSERT INTO admins (uid) VALUES ('${a.uid}')`);
  const c = new Career();
  c.earn(1000, 't');
  await post('/save', { k: a.k, c: pack(c) });
  c.data.cash = 364000000;
  assert.equal((await post('/save', { k: a.k, c: pack(c) })).c, undefined);
  const m = await post('/me', { k: a.k });
  assert.equal(m.admin, true);
  assert.equal(JSON.parse(m.c).cash, 364000000);
});

test('leaderboards: only possible scores, only better ones, one each', async () => {
  const a = await account(), b = await account();
  assert.equal((await post('/score', { k: a.k, b: 'tricks', v: 9e9, n: 'A' })).e, 'not possible');
  assert.equal((await post('/score', { k: a.k, b: 'race-bay', v: 3, n: 'A' })).e, 'not possible');
  assert.equal((await post('/score', { k: a.k, b: 'nope', v: 30, n: 'A' })).e, 'not possible');
  assert.equal((await post('/score', { k: 'x'.repeat(43), b: 'tricks', v: 30, n: 'A' })).e, 'login');
  const s = 400000 + (Date.now() % 90000);
  assert.equal((await post('/score', { k: a.k, b: 'tricks', v: s, n: 'A<b>' })).week, true);
  assert.equal((await post('/score', { k: a.k, b: 'tricks', v: s - 5, n: 'A' })).week, false);
  assert.equal((await post('/score', { k: b.k, b: 'tricks', v: s + 5, n: 'B' })).week, true);
  const t = await get('/top?b=tricks');
  const i = t.rows.findIndex((r) => r.u === a.uid), j = t.rows.findIndex((r) => r.u === b.uid);
  assert.ok(j >= 0 && j < i && t.rows[i].v === s && t.rows[i].n === 'Ab');
  assert.equal(t.week, thisWeek());
  const lap = 60 + Math.random();
  assert.deepEqual(await post('/score', { k: a.k, b: 'mx-bike', v: lap, n: 'A', kind: 'db450' }), { ok: true, week: true, all: true });
  assert.deepEqual(await post('/score', { k: a.k, b: 'mx-bike', v: lap + 1, n: 'A', kind: 'db450' }), { ok: true, week: false, all: false });
  const mx = await get('/top?b=mx-bike&all=1');
  assert.deepEqual(mx.rows.filter((r) => r.u === a.uid).map((r) => [r.v, r.k]), [[Math.round(lap * 1000) / 1000, 'db450']]);
});

test('the week turns over on Monday: last week is not on the board', async () => {
  const a = await account();
  sql(`INSERT INTO scores (span, board, uid, n, v, t) VALUES (${thisWeek() - 1}, 'race-reef', '${a.uid}', 'Last week', 15, 1)`);
  assert.ok(!(await get('/top?b=race-reef')).rows.some((r) => r.u === a.uid));
});

test('only the admin can remove and ban; a banned rider cannot post', async () => {
  const boss = await account(), a = await account();
  sql(`INSERT INTO admins (uid) VALUES ('${boss.uid}')`);
  await post('/score', { k: a.k, b: 'race-gorge', v: 100 + Math.random(), n: 'A' });
  for (const p of ['bans', 'remove', 'ban', 'unban']) assert.equal((await post('/admin/' + p, { k: a.k, b: 'race-gorge', u: boss.uid })).e, 'not the admin');
  assert.ok((await post('/admin/ban', { k: boss.k, u: a.uid, n: 'A' })).ok);
  assert.ok(!(await get('/top?b=race-gorge')).rows.some((r) => r.u === a.uid));
  assert.equal((await post('/score', { k: a.k, b: 'race-gorge', v: 90, n: 'A' })).e, 'banned');
  assert.ok((await post('/admin/bans', { k: boss.k })).rows.some((r) => r.u === a.uid));
  assert.ok((await post('/admin/unban', { k: boss.k, u: a.uid })).ok);
  assert.equal((await post('/score', { k: a.k, b: 'race-gorge', v: 90, n: 'A' })).week, true);
  assert.ok((await post('/admin/remove', { k: boss.k, b: 'race-gorge', u: a.uid })).ok);
  assert.ok(!(await get('/top?b=race-gorge')).rows.some((r) => r.u === a.uid));
});

test('reports, ideas and the rider count, without an account', async () => {
  const i = 'a' + run.slice(-8);
  assert.ok((await post('/report', { i, who: 'Somebody', why: 'chat', by: 'Me' })).ok);
  assert.ok((await post('/idea', { i, m: 'More whales', by: 'Me' })).ok);
  assert.deepEqual(sql(`SELECT who, why, by_name FROM reports WHERE id = '${i}'`), [{ who: 'Somebody', why: 'chat', by_name: 'Me' }]);
  assert.deepEqual(sql(`SELECT idea, by_name FROM ideas WHERE id = '${i}'`), [{ idea: 'More whales', by_name: 'Me' }]);
  const n = (await get('/riders')).n;
  await post('/rider', {});
  assert.equal((await get('/riders')).n, n + 1);
});

test('other websites, broken and huge requests are turned away', async () => {
  const r = await raw('/auth/login', { email: 'a@b.co', pass: 'x' }, 'https://evil.example');
  assert.equal(r.status, 403);
  assert.equal(r.headers.get('access-control-allow-origin'), null);
  assert.equal((await raw('/me', 'not json')).status, 400);
  assert.equal((await raw('/save', { c: 'x'.repeat(70000) })).status, 413);
  for (const o of ['https://jetskirider.vercel.app', 'https://jetskirider-git-claude-preview-major-update-barsa4.vercel.app', 'https://b-2222.github.io', 'https://jetski-rider.game-files.crazygames.com', 'http://localhost:8765']) {
    const ok = await fetch(H + '/ping', { headers: { origin: o } });
    assert.equal(ok.headers.get('access-control-allow-origin'), o);
  }
  for (const o of ['https://jetskirider.vercel.app.evil.com', 'https://evil-barsa4.vercel.app', 'https://crazygames.com.evil.org', 'null']) {
    assert.equal((await fetch(H + '/ping', { headers: { origin: o } })).headers.get('access-control-allow-origin'), null, o);
  }
});
