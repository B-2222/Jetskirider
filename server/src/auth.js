// Accounts: sign up, log in, log out, password reset, and swapping a login
// from the Firebase days for one of ours. Error codes are Firebase's, so the
// game shows the same messages it always has.
import { makeHash, checkPass } from './passwords.js';
import { token, digest, over, forget, Bad } from './util.js';
import { sendReset } from './mail.js';

const MIN = 60, HOUR = 3600, DAY = 86400;
const EMAIL = /^[^\s@<>"',;:()[\]\\]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
const cleanEmail = (e) => {
  const s = typeof e === 'string' ? e.trim().toLowerCase() : '';
  if (s.length > 200 || !EMAIL.test(s)) throw new Bad('auth/invalid-email');
  return s;
};
const cleanPass = (p, max = 1000) => {
  if (typeof p !== 'string' || !p) throw new Bad('auth/missing-password');
  if (p.length > max) throw new Bad('auth/invalid-credential');
  return p;
};

async function login(env, uid, email) {
  const k = token();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (th, uid, made, seen) VALUES (?1, ?2, ?3, ?3)').bind(await digest(k), uid, now),
    // (an account keeps its 20 latest devices)
    env.DB.prepare('DELETE FROM sessions WHERE uid = ?1 AND th NOT IN (SELECT th FROM sessions WHERE uid = ?1 ORDER BY seen DESC LIMIT 20)').bind(uid),
    env.DB.prepare('UPDATE users SET seen = ?2 WHERE uid = ?1').bind(uid, now),
  ]);
  return { ok: true, k, uid, email };
}

export async function signUp(env, b, ip) {
  const email = cleanEmail(b.email);
  const pass = cleanPass(b.pass);
  if (pass.length < 6) throw new Bad('auth/weak-password');
  // (a whole school can be behind one address)
  if (await over(env, 'signup:' + ip, 60, HOUR)) throw new Bad('auth/too-many-requests');
  if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?1').bind(email).first()) throw new Bad('auth/email-already-in-use');
  const h = await makeHash(pass);
  const uid = token(28);
  const r = await env.DB.prepare('INSERT INTO users (uid, email, algo, hash, salt, made, fb_off) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1) ON CONFLICT (email) DO NOTHING').bind(uid, email, h.algo, h.hash, h.salt, Date.now()).run();
  if (!r.meta.changes) throw new Bad('auth/email-already-in-use');
  return login(env, uid, email);
}

export async function logIn(env, b, ip) {
  const email = cleanEmail(b.email);
  const pass = cleanPass(b.pass);
  const ke = 'login:' + email, ki = 'loginip:' + ip;
  if ((await over(env, ke, 10, 10 * MIN, false)) || (await over(env, ki, 150, 10 * MIN, false))) throw new Bad('auth/too-many-requests');
  const u = await env.DB.prepare('SELECT uid, email, algo, hash, salt FROM users WHERE email = ?1').bind(email).first();
  if (!(await checkPass(pass, u, env))) {
    await over(env, ke, 10, 10 * MIN);
    await over(env, ki, 150, 10 * MIN);
    throw new Bad('auth/invalid-credential');
  }
  if (u.algo !== 's1') {
    const h = await makeHash(pass);
    await env.DB.prepare('UPDATE users SET algo = ?2, hash = ?3, salt = ?4 WHERE uid = ?1 AND hash = ?5').bind(u.uid, h.algo, h.hash, h.salt, u.hash).run();
  }
  await forget(env, ke);
  return login(env, u.uid, u.email);
}

export async function logOut(env, b) {
  if (typeof b.k === 'string') await env.DB.prepare('DELETE FROM sessions WHERE th = ?1').bind(await digest(b.k)).run();
  return { ok: true };
}

// ------------------------------------------------------------ password reset
// Always the same answer, whether or not there is such an account.
export async function forgot(env, b, ip, ctx, origin) {
  const email = cleanEmail(b.email);
  if ((await over(env, 'resetip:' + ip, 30, HOUR)) || (await over(env, 'reset:' + email, 3, HOUR))) throw new Bad('auth/too-many-requests');
  ctx.waitUntil(
    (async () => {
      const u = await env.DB.prepare('SELECT uid FROM users WHERE email = ?1').bind(email).first();
      if (!u) return;
      // (Resend's free plan sends 100 a day)
      if (await over(env, 'mails:all', 95, DAY)) return console.error('reset emails: the day is full');
      const t = token();
      await env.DB.prepare('INSERT INTO resets (th, uid, exp) VALUES (?1, ?2, ?3)').bind(await digest(t), u.uid, Date.now() + HOUR * 1000).run();
      await sendReset(env, email, origin + '/reset#' + t);
    })().catch((e) => console.error('reset email', e && e.message))
  );
  return { ok: true };
}

export async function reset(env, b, ip) {
  const pass = cleanPass(b.pass);
  if (pass.length < 6) throw new Bad('auth/weak-password');
  if (await over(env, 'resetuse:' + ip, 60, HOUR)) throw new Bad('auth/too-many-requests');
  const now = Date.now();
  const r = await env.DB.prepare('UPDATE resets SET used = 1 WHERE th = ?1 AND used = 0 AND exp > ?2 RETURNING uid').bind(await digest(String(b.token || '')), now).first();
  if (!r) throw new Bad('used');
  const h = await makeHash(pass);
  // the new password, every other link dead, and every device logged out
  // (and logins from the Firebase days can no longer be swapped)
  const [u] = await env.DB.batch([
    env.DB.prepare('UPDATE users SET algo = ?2, hash = ?3, salt = ?4, fb_off = 1 WHERE uid = ?1 RETURNING email').bind(r.uid, h.algo, h.hash, h.salt),
    env.DB.prepare('UPDATE resets SET used = 1 WHERE uid = ?1').bind(r.uid),
    env.DB.prepare('DELETE FROM sessions WHERE uid = ?1').bind(r.uid),
  ]);
  if (u.results[0]) await forget(env, 'login:' + u.results[0].email);
  return { ok: true };
}

// ------------------------------------------------- a login from Firebase
// The game finds an old Firebase login in the browser, gets a fresh proof of
// it from Google (an ID token: signed, good for an hour) and swaps it here, so
// players stay logged in through the move.
const CERTS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let certs = { at: 0, keys: [] };
const part = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function readIdToken(t, project, keys) {
  const [h, p, s] = t.split('.');
  const head = part(h), body = part(p);
  const jwk = keys.find((k) => k.kid === head.kid);
  if (head.alg !== 'RS256' || !jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(s), new TextEncoder().encode(h + '.' + p)))) return null;
  const now = Date.now() / 1000;
  if (body.aud !== project || body.iss !== 'https://securetoken.google.com/' + project || !(body.exp > now) || !(body.iat < now + 300) || typeof body.sub !== 'string') return null;
  return body.sub;
}

export async function swap(env, b, ip) {
  if (typeof b.id !== 'string' || b.id.length > 4000 || b.id.split('.').length !== 3) throw new Bad('login');
  if (await over(env, 'swap:' + ip, 300, HOUR)) throw new Bad('auth/too-many-requests');
  if (Date.now() - certs.at > HOUR * 1000) {
    const r = await fetch(CERTS);
    if (!r.ok) throw new Bad('later', 503);
    certs = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const uid = await readIdToken(b.id, env.FB_PROJECT, certs.keys).catch(() => null);
  const u = uid && (await env.DB.prepare('SELECT uid, email FROM users WHERE uid = ?1 AND fb_off = 0').bind(uid).first());
  if (!u) throw new Bad('login');
  return login(env, u.uid, u.email);
}
