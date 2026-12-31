// Accounts, saves and leaderboards, against a local server:
//   npx wrangler dev --port 8787     (in one window, with .dev.vars)
//   node --test test/api.test.mjs    (in another)
// It only runs against this computer: it makes up accounts and scores.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, webcrypto } from 'node:crypto';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { Career } = await import('../../src/career.js');
const { SKIS } = await import('../../src/specs.js');
const { thisWeek } = await import('../../src/boards.js');

const H = 'http://127.0.0.1:' + (process.env.API_PORT || 8787);
const SITE = process.env.SITE || 'https://jetski-rider.com'; // (as if from this page)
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

test('a backup email: needs the password, and counts once confirmed', async () => {
  const th = (t) => createHash('sha256').update('jetski/' + t).digest('hex');
  const a = await account('kid' + run + '@student.school.wa.edu.au');
  assert.deepEqual([(await post('/me', { k: a.k })).backup, (await post('/me', { k: a.k })).wait], ['', '']);
  const mine = mail();
  assert.equal((await post('/auth/backup', { k: a.k, email: mine, pass: 'wrong123' })).e, 'auth/invalid-credential');
  assert.equal((await post('/auth/backup', { k: 'x'.repeat(43), email: mine, pass: a.pass })).e, 'login');
  assert.equal((await post('/auth/backup', { k: a.k, email: a.email, pass: a.pass })).e, 'backup/same');
  assert.equal((await post('/auth/backup', { k: a.k, email: 'kid@other.school.nz', pass: a.pass })).e, 'backup/school');
  assert.equal((await post('/auth/backup', { k: a.k, email: 'nonsense', pass: a.pass })).e, 'auth/invalid-email');
  const r = await post('/auth/backup', { k: a.k, email: mine.toUpperCase(), pass: a.pass });
  assert.deepEqual(r, { ok: true, backup: '', wait: 't•••@example.com' });
  assert.equal((await post('/me', { k: a.k })).wait, 't•••@example.com');
  assert.equal(sql(`SELECT backup FROM users WHERE uid = '${a.uid}'`)[0].backup, null, 'not yet');
  // (the link is only in the email: put ones here we know)
  const t = 'B' + run + 'x'.repeat(30), old = 'C' + run + 'x'.repeat(30);
  sql(`INSERT INTO backups (th, uid, email, exp) VALUES ('${th(t)}', '${a.uid}', '${mine}', ${Date.now() + 1e6}), ('${th(old)}', '${a.uid}', 'old@example.com', ${Date.now() - 1000})`);
  assert.equal((await post('/auth/backup-ok', { token: old })).e, 'used');
  assert.ok((await post('/auth/backup-ok', { token: t })).ok);
  assert.equal((await post('/auth/backup-ok', { token: t })).e, 'used');
  assert.equal((await post('/me', { k: a.k })).backup, 't•••@example.com');
  assert.ok((await post('/auth/forgot', { email: a.email })).ok);
  // a link the admin made takes the old backup off; an emailed one does not
  const link = async (adm) => {
    const x = 'D' + adm + run + 'x'.repeat(30);
    sql(`INSERT INTO resets (th, uid, exp, adm) VALUES ('${th(x)}', '${a.uid}', ${Date.now() + 1e6}, ${adm})`);
    assert.ok((await post('/auth/reset', { token: x, pass: 'another1' })).ok);
    return sql(`SELECT backup FROM users WHERE uid = '${a.uid}'`)[0].backup;
  };
  assert.equal(await link(0), mine);
  const b = await post('/auth/login', { email: a.email, pass: 'another1' });
  assert.equal((await post('/auth/backup', { k: b.k, email: '', pass: 'another1' })).backup, '');
  assert.equal((await post('/me', { k: b.k })).backup, '', 'taken off');
  sql(`UPDATE users SET backup = '${mine}' WHERE uid = '${a.uid}'`);
  assert.equal(await link(1), null);
});

test('only the admin, with the admin code, can look people up or make a link', async () => {
  const a = await account(), boss = await account();
  const j = (act, o) => JSON.stringify({ act, t: Date.now(), ...o });
  for (const [act, o] of [['find', { q: a.email }], ['reset', { u: a.uid }]]) {
    assert.equal((await post('/admin/' + act, { k: a.k, j: j(act, o), g: 'x' })).e, 'not the admin');
    assert.equal((await post('/admin/' + act, { k: 'x'.repeat(43), j: j(act, o), g: 'x' })).e, 'login');
  }
  sql(`INSERT INTO admins (uid) VALUES ('${boss.uid}')`);
  for (const [act, o] of [['find', { q: a.email }], ['reset', { u: a.uid }]]) {
    assert.equal((await post('/admin/' + act, { k: boss.k })).e, 'code', 'logged in, but no signature');
    assert.equal((await post('/admin/' + act, { k: boss.k, j: j(act, o), g: 'AAAA' })).e, 'code');
  }
  assert.equal(sql(`SELECT COUNT(*) AS n FROM resets WHERE uid = '${a.uid}'`)[0].n, 0);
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

// a stand-in for Firebase (FB_CERTS and FB_DB in .dev.vars point here): its
// public keys, and each player's own save for whoever brings a login. (The
// key is kept between runs: the server remembers it for an hour)
const RSA = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const keyFile = path.join(os.tmpdir(), 'jetski-test-key.json');
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, JSON.stringify(await webcrypto.subtle.exportKey('jwk', (await webcrypto.subtle.generateKey(RSA, true, ['sign', 'verify'])).privateKey)));
const jwk = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
const signer = await webcrypto.subtle.importKey('jwk', jwk, RSA, false, ['sign']);
const old = new Map(); // uid -> save, or a number: fail with that status
const firebase = createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/certs') return res.end(JSON.stringify({ keys: [{ kid: 'test', kty: 'RSA', n: jwk.n, e: jwk.e }] }));
  const v = old.get(u.pathname.split('/')[2].replace('.json', ''));
  if (typeof v === 'number' || (u.searchParams.get('auth') || '').split('.').length !== 3) res.statusCode = v || 401;
  res.end(JSON.stringify(typeof v === 'number' ? { error: 'no' } : v || null));
}).listen(9199, '127.0.0.1');
test.after(() => firebase.close());
const oldLogin = async (uid, email) => {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const t = enc({ alg: 'RS256', kid: 'test' }) + '.' + enc({ sub: uid, email, aud: 'jetskirider-8883e', iss: 'https://securetoken.google.com/jetskirider-8883e', iat: now, exp: now + 3600 });
  return t + '.' + Buffer.from(await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, Buffer.from(t))).toString('base64url');
};
// somebody copied across an hour ago, who then rode on on the old page
const copied = (nthOne, { w = '', off = 0 } = {}) => {
  const uid = ('Old' + run + nthOne + 'x'.repeat(28)).slice(0, 28), email = 'old' + run + nthOne + '@example.com', t = Date.now() - 3600000;
  const c = new Career();
  c.earn(20000, 't');
  sql(`INSERT INTO users (uid, email, algo, hash, salt, made, fb_off) VALUES ('${uid}', '${email}', 'fb', 'aGk=', 'aGk=', 1, ${off}); INSERT INTO saves (uid, c, n, t, w) VALUES ('${uid}', '${pack(c).replace(/'/g, "''")}', 'Olly', ${t}, '${w}')`);
  return { uid, email, c, t };
};

test('moving over from the old page brings what was done there since the copy', async () => {
  const a = copied(1);
  a.c.earn(9000, 't');
  a.c.buy(SKIS.find((s) => s.id === 'gti'));
  old.set(a.uid, { c: pack(a.c), n: 'Olly', t: Date.now() - 5000 });
  const r = await post('/auth/swap', { id: await oldLogin(a.uid, a.email) });
  assert.ok(r.ok && r.k);
  const m = await post('/me', { k: r.k });
  assert.equal(m.c, pack(a.c));
  // more on the old page, then a second device: still the old page's that counts
  a.c.earn(3000, 't');
  old.set(a.uid, { c: pack(a.c), n: 'Olly', t: Date.now() + 1 });
  const r2 = await post('/auth/swap', { id: await oldLogin(a.uid, a.email) });
  assert.equal((await post('/me', { k: r2.k })).c, pack(a.c));
});

test('moving over never undoes anything saved on the new page', async () => {
  const a = copied(2, { w: 'page1234' });
  const here = pack(a.c);
  a.c.earn(9000, 't');
  old.set(a.uid, { c: pack(a.c), n: 'Olly', t: Date.now() });
  const r = await post('/auth/swap', { id: await oldLogin(a.uid, a.email) });
  assert.equal((await post('/me', { k: r.k })).c, here);
  // nor does an older save from over there
  const b = copied(3);
  old.set(b.uid, { c: pack(new Career()), n: 'Olly', t: b.t - 1000 });
  const s = await post('/auth/swap', { id: await oldLogin(b.uid, b.email) });
  assert.equal((await post('/me', { k: s.k })).c, pack(b.c));
});

test('made-up cash does not come along from the old page', async () => {
  const a = copied(4);
  a.c.earn(900000000, 't');
  old.set(a.uid, { c: pack(a.c), n: 'Olly', t: Date.now() });
  const r = await post('/auth/swap', { id: await oldLogin(a.uid, a.email) });
  const cash = JSON.parse((await post('/me', { k: r.k })).c).cash;
  assert.ok(cash >= 20000 && cash < 5000000, String(cash));
});

test('somebody who signed up on the old page since the copy can still move over', async () => {
  const uid = ('New' + run + 'y'.repeat(28)).slice(0, 28), email = mail(), c = new Career();
  c.earn(4000, 't');
  old.set(uid, { c: pack(c), n: 'Nia', t: Date.now() });
  const r = await post('/auth/swap', { id: await oldLogin(uid, email) });
  assert.ok(r.ok && r.k);
  assert.equal(JSON.parse((await post('/me', { k: r.k })).c).earned, c.data.earned);
  // but not if that email has an account here already
  const b = await account();
  assert.equal((await post('/auth/swap', { id: await oldLogin(('Two' + run + 'z'.repeat(28)).slice(0, 28), b.email) })).e, 'login');
});

test('Firebase not answering keeps nobody out, and a reset password does', async () => {
  const a = copied(5);
  old.set(a.uid, 503);
  const r = await post('/auth/swap', { id: await oldLogin(a.uid, a.email) });
  assert.equal((await post('/me', { k: r.k })).c, pack(a.c));
  const b = copied(6, { off: 1 });
  assert.equal((await post('/auth/swap', { id: await oldLogin(b.uid, b.email) })).e, 'login');
});

test('a login moves to the new address with a code that is good once', async () => {
  const a = await account();
  const { code } = await post('/auth/move', { k: a.k });
  assert.ok(code.length > 30 && code !== a.k);
  const b = await post('/auth/arrive', { code });
  assert.deepEqual([b.uid, b.email], [a.uid, a.email]);
  assert.notEqual(b.k, a.k);
  assert.ok((await post('/me', { k: b.k })).ok);
  assert.ok((await post('/me', { k: a.k })).ok, 'the old address stays logged in');
  assert.equal((await post('/auth/arrive', { code })).e, 'used');
  assert.equal((await post('/auth/arrive', { code: 'x'.repeat(43) })).e, 'used');
  assert.equal((await post('/auth/arrive', {})).e, 'used');
  assert.equal((await post('/auth/move', { k: 'x'.repeat(43) })).e, 'login');
  // too late, and after a new password
  const late = (await post('/auth/move', { k: a.k })).code;
  sql(`UPDATE moves SET exp = 1 WHERE uid = '${a.uid}'`);
  assert.equal((await post('/auth/arrive', { code: late })).e, 'used');
  // the code is no login, and a login is no code
  const c2 = (await post('/auth/move', { k: a.k })).code;
  assert.equal((await post('/me', { k: c2 })).e, 'login');
  assert.equal((await post('/auth/arrive', { code: a.k })).e, 'used');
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
  for (const o of ['https://jetski-rider.com', 'https://jetskirider.pages.dev', 'https://claude-cloudflare-pages.jetskirider.pages.dev', 'https://www.jetski-rider.com', 'https://jetskirider.vercel.app', 'https://jetskirider-git-claude-preview-major-update-barsa4.vercel.app', 'https://b-2222.github.io', 'https://jetski-rider.game-files.crazygames.com', 'http://localhost:8765']) {
    const ok = await fetch(H + '/ping', { headers: { origin: o } });
    assert.equal(ok.headers.get('access-control-allow-origin'), o);
  }
  for (const o of ['http://jetski-rider.com', 'https://jetskirider.pages.dev.evil.com', 'https://evil-jetskirider.pages.dev', 'https://evil.pages.dev', 'https://jetski-rider.com.evil.com', 'https://evil-jetski-rider.com', 'https://jetskiXrider.com', 'https://jetskirider.vercel.app.evil.com', 'https://evil-barsa4.vercel.app', 'https://crazygames.com.evil.org', 'null']) {
    assert.equal((await fetch(H + '/ping', { headers: { origin: o } })).headers.get('access-control-allow-origin'), null, o);
  }
});

// ------------------------------------------------------- anti-cheat, log only
const notes = async (uid) => {
  await new Promise((r) => setTimeout(r, 500));
  return sql(`SELECT why FROM flags WHERE uid = '${uid}'`).map((r) => r.why).sort();
};

test('a normal player: saves, buys, scores, and nothing is noted', async () => {
  const a = await account(), c = new Career();
  for (let i = 0; i < 4; i++) {
    c.ridden(60, 900);
    c.earn(9000, 't');
    c.addXp(1500);
    if (i === 2) c.spend(6000), c.data.owned.push('explorer');
    assert.deepEqual(Object.keys(await post('/save', { k: a.k, c: pack(c), n: 'Normal' })).sort(), ['ok', 'rev']);
  }
  assert.equal((await post('/score', { k: a.k, b: 'tricks', v: 42000, n: 'Normal' })).week, true);
  assert.equal((await post('/score', { k: a.k, b: 'race-lake', v: 71.5, n: 'Normal' })).week, true);
  assert.deepEqual(await notes(a.uid), []);
});

test('a cheater is answered exactly as before, and noted', async () => {
  const a = await account(), c = new Career();
  c.earn(9000, 't');
  await post('/save', { k: a.k, c: pack(c), n: 'Cheat' });
  c.data.owned.push('hyper2000');
  for (let i = 0; i < 9; i++) c.addXp(20000);
  const r = await post('/save', { k: a.k, c: pack(c), n: 'Cheat' });
  assert.ok(r.ok && !JSON.parse(r.c).owned.includes('hyper2000'));
  assert.ok(JSON.parse(r.c).lv > 20, 'levels are only noted, not taken back');
  assert.equal((await post('/score', { k: a.k, b: 'tricks', v: 9e9, n: 'Cheat' })).e, 'not possible');
  assert.equal((await post('/score', { k: a.k, b: 'race-lake', v: 20, n: 'Cheat' })).week, true, 'still goes on the board');
  assert.deepEqual(await notes(a.uid), ['admin craft', 'fast time', 'score refused', 'xp']);
});

test('the anti-cheat desk is for the signed-in admin with the admin code only', async () => {
  const a = await account(), boss = await account();
  sql(`INSERT INTO admins (uid) VALUES ('${boss.uid}')`);
  for (const act of ['watch', 'fine', 'power', 'look', 'take', 'back', 'online']) {
    const j = JSON.stringify({ act, t: Date.now(), u: a.uid });
    assert.equal((await post('/admin/' + act, { k: a.k, j, g: 'x' })).e, 'not the admin', act);
    assert.equal((await post('/admin/' + act, { k: boss.k })).e, 'code', act);
    assert.equal((await post('/admin/' + act, { k: boss.k, j, g: 'AAAA' })).e, 'code', act);
  }
});

test("a lobby asks who is on the admin's craft, lets them ride, and notes everybody but the admin", async () => {
  const a = await account(), boss = await account();
  sql(`INSERT INTO admins (uid) VALUES ('${boss.uid}')`);
  const join = (k) => new Promise((yes, no) => {
    const ws = new WebSocket(H.replace('http', 'ws') + '/room/lobby-4?k=' + k.padEnd(32, 'x'), { headers: { origin: SITE } });
    ws.got = [];
    ws.onmessage = (e) => (ws.got.push(e.data), e.data[0] === 'H' && yes(ws), e.data === 'A' && ws.say !== undefined && ws.send('A' + JSON.stringify(ws.say)));
    ws.onerror = no;
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const [w, x, y] = [await join('w' + run), await join('x' + run), await join('y' + run)];
  Object.assign(x, { say: { k: a.k } }), Object.assign(y, { say: { k: boss.k } });
  w.send(JSON.stringify({ k: 'trixx', n: 'Plain' }));
  x.send(JSON.stringify({ k: 'hyper2000', n: 'Sneak' }));
  y.send(JSON.stringify({ k: 'hyper1000', n: 'Boss' }));
  await wait(800);
  assert.ok(!w.got.includes('A'), 'an ordinary craft is never asked about');
  assert.ok(x.got.includes('A') && y.got.includes('A'));
  assert.equal(w.got.filter((m) => m[0] === 'U').length, 2, 'everybody still sees them ride');
  assert.deepEqual(await notes(a.uid), ['admin craft online']);
  assert.deepEqual(await notes(boss.uid), []);
  for (const s of [w, x, y]) s.close();
});

test('the surf shop: a board is paid for and kept, and a score names it only when it is yours', async () => {
  const a = await account(), c = new Career();
  await post('/save', { k: a.k, c: pack(c), n: 'Surfer' });
  c.ridden(240, 900);
  c.earn(250000, 't');
  assert.deepEqual(Object.keys(await post('/save', { k: a.k, c: pack(c), n: 'Surfer' })).sort(), ['ok', 'rev']);
  const cash = c.cash;
  assert.equal(c.buyBoard('galah'), 'ok');
  assert.equal(c.buyBoard('opal'), 'poor');
  assert.deepEqual(Object.keys(await post('/save', { k: a.k, c: pack(c), n: 'Surfer' })).sort(), ['ok', 'rev']);
  const me = JSON.parse((await post('/me', { k: a.k })).c);
  assert.ok(me.cos.includes('board:galah'));
  assert.equal(me.cash, cash - 200000);
  // the leaderboard says which board: theirs, a free one, or nothing
  const v = 7 + Math.random();
  const row = async (acc) => (await get('/top?b=surf-wave')).rows.find((r) => r.u === acc.uid);
  assert.equal((await post('/score', { k: a.k, b: 'surf-wave', v, n: 'Surfer', kind: 'galah' })).week, true);
  assert.equal((await row(a)).k, 'galah');
  assert.equal((await post('/score', { k: a.k, b: 'surf-wave', v: v + 0.2, n: 'Surfer', kind: 'opal' })).week, true);
  assert.equal((await row(a)).k, '');
  assert.equal((await post('/score', { k: a.k, b: 'surf-wave', v: v + 0.4, n: 'Surfer', kind: 'fish' })).week, true);
  assert.equal((await row(a)).k, 'fish');
  assert.equal((await post('/score', { k: a.k, b: 'surf-barrel', v: 6.5, n: 'Surfer', kind: 'galah' })).week, true);
  assert.deepEqual(await notes(a.uid), []);
  // (a long honest barrel is not worth a look, whatever board it names; one
  // longer than any wave can hold is)
  assert.equal((await post('/score', { k: a.k, b: 'surf-barrel', v: 22, n: 'Surfer', kind: 'opal' })).week, true);
  assert.deepEqual(await notes(a.uid), []);
  assert.equal((await post('/score', { k: a.k, b: 'surf-barrel', v: 25.5, n: 'Surfer', kind: 'opal' })).week, true);
  assert.deepEqual(await notes(a.uid), ['long barrel']);
  // a board nobody paid for goes back, and the save says so
  const b = await account(), d = new Career();
  await post('/save', { k: b.k, c: pack(d) });
  d.data.cos.push('board:opal');
  const fixed = await post('/save', { k: b.k, c: pack(d) });
  assert.ok(fixed.c && !JSON.parse(fixed.c).cos.includes('board:opal'));
});

test('every map has its own lobbies, a private lobby has a code, and the server says what it can do', async () => {
  const join = (name) => new Promise((yes) => {
    const ws = new WebSocket(H.replace('http', 'ws') + '/room/' + name + '?k=' + ('m' + run).padEnd(32, 'x'), { headers: { origin: SITE } });
    ws.onmessage = (e) => e.data[0] === 'H' && yes({ ws, h: JSON.parse(e.data.slice(1)) });
    ws.onerror = () => yes(null);
  });
  for (const name of ['lobby', 'm-bay', 'm-range-3', 'm-coast-2', 'p-abc123', 'lobby-1', 'lobby-5']) {
    const r = await join(name);
    assert.ok(r, name);
    assert.equal(r.h.v, 2, name);
    r.ws.close();
  }
  for (const name of ['m-nope', 'm-bay-4', 'm-bay-1', 'm-bay-0', 'p-ABC123', 'p-abc', 'p-abc1234', 'who', 'lobby-6']) assert.equal(await join(name), null, name);
});

test("a map's trick board: the trick goes on the all-maps board too, if it is better", async () => {
  const a = await account();
  const s = 300000 + (Date.now() % 90000);
  const mine = async (b) => ((await get('/top?b=' + b)).rows.find((r) => r.u === a.uid) || {}).v;
  assert.equal((await post('/score', { k: a.k, b: 'tricks-nope', v: s, n: 'A' })).e, 'not possible');
  assert.equal((await post('/score', { k: a.k, b: 'tricks-bay', v: 9e9, n: 'A' })).e, 'not possible');
  assert.equal((await post('/score', { k: a.k, b: 'tricks-bay', v: s, n: 'A' })).week, true);
  assert.deepEqual([await mine('tricks-bay'), await mine('tricks')], [s, s]);
  // a smaller one on another map: on that map's board, and the all-maps best stays
  assert.equal((await post('/score', { k: a.k, b: 'tricks-lake', v: s - 1000, n: 'A' })).week, true);
  assert.deepEqual([await mine('tricks-lake'), await mine('tricks-bay'), await mine('tricks')], [s - 1000, s, s]);
  // a bigger one there: both move
  assert.equal((await post('/score', { k: a.k, b: 'tricks-lake', v: s + 1000, n: 'A' })).week, true);
  assert.deepEqual([await mine('tricks-lake'), await mine('tricks-bay'), await mine('tricks')], [s + 1000, s, s + 1000]);
  // (and every map has a lap board)
  for (const m of ['bombie', 'coast', 'range']) assert.equal((await post('/score', { k: a.k, b: 'race-' + m, v: 90 + Math.random(), n: 'A' })).week, true, m);
});

test('switched off: the game answers the same, and nothing new is noted', async () => {
  sql("INSERT OR REPLACE INTO settings (k, v) VALUES ('watch', 'off')");
  await new Promise((r) => setTimeout(r, 21000));
  const a = await account(), c = new Career();
  c.data.owned.push('hyper2000');
  assert.ok(!JSON.parse((await post('/save', { k: a.k, c: pack(c) })).c).owned.includes('hyper2000'), 'the old rule still holds');
  c.data.owned.pop(), (c.data.cash = 1e12);
  assert.equal(JSON.parse((await post('/save', { k: a.k, c: pack(c) })).c).cash, 500);
  assert.deepEqual(await notes(a.uid), ['cash'], 'only what was noted before');
  sql("DELETE FROM settings WHERE k = 'watch'");
});
