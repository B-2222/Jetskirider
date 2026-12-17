// Accounts: sign up, log in, log out, password reset, and swapping a login
// from the Firebase days for one of ours. Error codes are Firebase's, so the
// game shows the same messages it always has.
import { makeHash, checkPass } from './passwords.js';
import { token, digest, over, forget, mask, str, Bad } from './util.js';
import { sendReset, sendBackup } from './mail.js';
import { who, save } from './saves.js';
import { admin } from './boards.js';
import { isSchool } from '../../src/school.js';
import { verify } from '../../src/world.js';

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
async function resetToken(env, uid, adm = 0) {
  const t = token();
  await env.DB.prepare('INSERT INTO resets (th, uid, exp, adm) VALUES (?1, ?2, ?3, ?4)').bind(await digest(t), uid, Date.now() + HOUR * 1000, adm).run();
  return t;
}

// Always the same answer, whether or not there is such an account.
export async function forgot(env, b, ip, ctx, origin) {
  const email = cleanEmail(b.email);
  if ((await over(env, 'resetip:' + ip, 30, HOUR)) || (await over(env, 'reset:' + email, 3, HOUR))) throw new Bad('auth/too-many-requests');
  ctx.waitUntil(
    (async () => {
      const u = await env.DB.prepare('SELECT uid, backup FROM users WHERE email = ?1').bind(email).first();
      if (!u) return;
      const link = origin + '/reset#' + (await resetToken(env, u.uid));
      // (the same link to both: whichever is used first uses it up)
      for (const to of u.backup ? [u.backup, email] : [email]) {
        // (Resend's free plan sends 100 a day)
        if (await over(env, 'mails:all', 95, DAY)) return console.error('reset emails: the day is full');
        await sendReset(env, to, link, to === email ? '' : mask(email)).catch((e) => console.error('reset email', e && e.message));
      }
    })().catch((e) => console.error('reset email', e && e.message))
  );
  return { ok: true };
}

export async function reset(env, b, ip) {
  const pass = cleanPass(b.pass);
  if (pass.length < 6) throw new Bad('auth/weak-password');
  if (await over(env, 'resetuse:' + ip, 60, HOUR)) throw new Bad('auth/too-many-requests');
  const now = Date.now();
  const r = await env.DB.prepare('UPDATE resets SET used = 1 WHERE th = ?1 AND used = 0 AND exp > ?2 RETURNING uid, adm').bind(await digest(String(b.token || '')), now).first();
  if (!r) throw new Bad('used');
  const h = await makeHash(pass);
  // the new password, every other link dead, and every device logged out
  // (and logins from the Firebase days can no longer be swapped). Through the
  // admin: the backup email did not help them, so it goes too, and the game
  // asks for a new one
  const [u] = await env.DB.batch([
    env.DB.prepare('UPDATE users SET algo = ?2, hash = ?3, salt = ?4, fb_off = 1 WHERE uid = ?1 RETURNING email').bind(r.uid, h.algo, h.hash, h.salt),
    env.DB.prepare('UPDATE resets SET used = 1 WHERE uid = ?1').bind(r.uid),
    env.DB.prepare('DELETE FROM sessions WHERE uid = ?1').bind(r.uid),
    env.DB.prepare('DELETE FROM moves WHERE uid = ?1').bind(r.uid),
    env.DB.prepare('DELETE FROM backups WHERE uid = ?1').bind(r.uid),
    ...(r.adm ? [env.DB.prepare('UPDATE users SET backup = NULL WHERE uid = ?1').bind(r.uid)] : []),
  ]);
  if (u.results[0]) await forget(env, 'login:' + u.results[0].email);
  return { ok: true };
}

// ------------------------------------------------------------ backup email
// A personal address that reset links go to as well. It takes the password
// (so a friend on a shared computer cannot add theirs), and counts only once
// the link sent to it has been opened (so a typo hands nobody the account).
// email '': take it off.
export async function backup(env, b, ip, origin) {
  const r = await who(env, b.k);
  const pass = cleanPass(b.pass);
  const ke = 'login:' + r.email;
  if (await over(env, ke, 10, 10 * MIN, false)) throw new Bad('auth/too-many-requests');
  if (!(await checkPass(pass, await env.DB.prepare('SELECT algo, hash, salt FROM users WHERE uid = ?1').bind(r.uid).first(), env))) {
    await over(env, ke, 10, 10 * MIN);
    throw new Bad('auth/invalid-credential');
  }
  const drop = env.DB.prepare('DELETE FROM backups WHERE uid = ?1').bind(r.uid);
  if (b.email === '') {
    await env.DB.batch([drop, env.DB.prepare('UPDATE users SET backup = NULL WHERE uid = ?1').bind(r.uid)]);
    return { ok: true, backup: '', wait: '' };
  }
  const email = cleanEmail(b.email);
  if (email === r.email) throw new Bad('backup/same');
  if (isSchool(email)) throw new Bad('backup/school');
  if ((await over(env, 'backup:' + r.uid, 4, HOUR)) || (await over(env, 'backupto:' + email, 3, DAY)) || (await over(env, 'backupip:' + ip, 60, HOUR))) throw new Bad('auth/too-many-requests');
  // (always leave some of the day's emails for password resets)
  if ((await over(env, 'mails:backup', 50, DAY)) || (await over(env, 'mails:all', 95, DAY))) throw new Bad('backup/full');
  const t = token();
  await env.DB.batch([drop, env.DB.prepare('INSERT INTO backups (th, uid, email, exp) VALUES (?1, ?2, ?3, ?4)').bind(await digest(t), r.uid, email, Date.now() + 3 * DAY * 1000)]);
  try {
    await sendBackup(env, email, origin + '/backup#' + t, mask(r.email));
  } catch (e) {
    console.error('backup email', e && e.message);
    await drop.run();
    throw new Bad('backup/send');
  }
  return { ok: true, backup: mask(r.backup), wait: mask(email) };
}

export async function backupOk(env, b, ip) {
  if (await over(env, 'resetuse:' + ip, 60, HOUR)) throw new Bad('auth/too-many-requests');
  const r = await env.DB.prepare('DELETE FROM backups WHERE th = ?1 AND exp > ?2 RETURNING uid, email').bind(await digest(String(b.token || '')), Date.now()).first();
  if (!r) throw new Bad('used');
  await env.DB.prepare('UPDATE users SET backup = ?2 WHERE uid = ?1').bind(r.uid, r.email).run();
  return { ok: true };
}

// -------------------------------------------------- the admin helps by hand
// Being logged in as the admin is not enough here: each request is also signed
// with the key the admin code unlocks, so a computer left logged in cannot be
// used to get into other people's accounts.
export async function signed(env, b, act) {
  const r = await admin(env, b);
  let o = null;
  try {
    o = JSON.parse(b.j);
  } catch {
    /* not signed */
  }
  if (!o || o.act !== act || !(Math.abs(Date.now() - o.t) < 15 * MIN * 1000) || !(await verify(b.j, b.g))) throw new Bad('code');
  return { r, o };
}

// accounts whose email or online name has this in it
export async function find(env, b) {
  const { o } = await signed(env, b, 'find');
  const q = str(o.q, 100).trim().toLowerCase();
  if (q.length < 3) throw new Bad('short');
  const x = await env.DB.prepare(
    `SELECT u.uid AS u, u.email, u.backup IS NOT NULL AS backup, a.uid IS NOT NULL AS admin, v.n, v.t
     FROM users u LEFT JOIN saves v ON v.uid = u.uid LEFT JOIN admins a ON a.uid = u.uid
     WHERE instr(u.email, ?1) > 0 OR instr(lower(v.n), ?1) > 0 ORDER BY u.email = ?1 DESC, v.t DESC LIMIT 8`
  ).bind(q).all();
  return { ok: true, rows: x.results };
}

// a reset link to hand to the player: the same kind as in the emails, so
// nobody but them ever knows the new password
export async function resetFor(env, b, origin) {
  const { r, o } = await signed(env, b, 'reset');
  const u = await env.DB.prepare('SELECT u.uid, a.uid AS admin FROM users u LEFT JOIN admins a ON a.uid = u.uid WHERE u.uid = ?1').bind(String(o.u)).first();
  if (!u || u.admin) throw new Bad('what?');
  if (await over(env, 'helped:' + r.uid, 60, DAY)) throw new Bad('auth/too-many-requests');
  await env.DB.prepare('INSERT INTO helped (t, by_uid, uid) VALUES (?1, ?2, ?3)').bind(Date.now(), r.uid, u.uid).run();
  return { ok: true, link: origin + '/reset#' + (await resetToken(env, u.uid, 1)) };
}

// ------------------------------------------------- moving to a new address
// The browser keeps a login for one web address only. The old address asks for
// a code, good once and for 5 minutes, and the new one swaps it for a login of
// its own (src/moveover.js, src/arrive.js). So the login itself is never in a
// link.
export async function moveCode(env, b) {
  const r = await who(env, b.k);
  if (await over(env, 'move:' + r.uid, 60, HOUR)) throw new Bad('auth/too-many-requests');
  const t = token();
  await env.DB.prepare('INSERT INTO moves (th, uid, exp) VALUES (?1, ?2, ?3)').bind(await digest('move/' + t), r.uid, Date.now() + 5 * MIN * 1000).run();
  return { ok: true, code: t };
}

export async function arrive(env, b, ip) {
  if (await over(env, 'arrive:' + ip, 300, HOUR)) throw new Bad('auth/too-many-requests');
  const r = await env.DB.prepare('DELETE FROM moves WHERE th = ?1 AND exp > ?2 RETURNING uid').bind(await digest('move/' + String(b.code || '')), Date.now()).first();
  const u = r && (await env.DB.prepare('SELECT uid, email FROM users WHERE uid = ?1').bind(r.uid).first());
  if (!u) throw new Bad('used');
  return login(env, u.uid, u.email);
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

// What they did on the old page after everybody was copied across: their own
// save is fetched from Firebase (with their own login) as they move, and goes
// through the same checks as any save. Only while nothing has been saved here
// by the new page, which is then the one that counts.
async function carry(env, uid, id, k, ctx) {
  const r = await env.DB.prepare('SELECT t, w FROM saves WHERE uid = ?1').bind(uid).first();
  if (r && !['', 'import', 'moved'].includes(r.w)) return;
  const f = await fetch(env.FB_DB + '/accounts/' + uid + '.json?auth=' + id, { signal: AbortSignal.timeout(5000) });
  if (!f.ok) throw new Error('Firebase said ' + f.status);
  const v = await f.json();
  if (!v || typeof v.c !== 'string' || !(v.t > (r ? r.t : 0))) return;
  await save(env, { k, c: v.c, n: v.n, w: 'moved' }, ctx);
}

export async function swap(env, b, ip, ctx) {
  if (typeof b.id !== 'string' || b.id.length > 4000 || b.id.split('.').length !== 3) throw new Bad('login');
  if (await over(env, 'swap:' + ip, 300, HOUR)) throw new Bad('auth/too-many-requests');
  if (Date.now() - certs.at > HOUR * 1000) {
    const r = await fetch(env.FB_CERTS || CERTS);
    if (!r.ok) throw new Bad('later', 503);
    certs = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const uid = await readIdToken(b.id, env.FB_PROJECT, certs.keys).catch(() => null);
  if (!uid) throw new Bad('login');
  const find = () => env.DB.prepare('SELECT uid, email, fb_off FROM users WHERE uid = ?1').bind(uid).first();
  let u = await find();
  if (!u) {
    // they signed up on the old page since the last copy. (Their password
    // comes with the next one; until then "Forgot password?" works)
    const email = cleanEmail(part(b.id.split('.')[1]).email);
    await env.DB.prepare('INSERT INTO users (uid, email, made) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING').bind(uid, email, Date.now()).run();
    u = await find();
  }
  if (!u || u.fb_off) throw new Bad('login');
  const l = await login(env, u.uid, u.email);
  // (Firebase not answering must not keep anybody out)
  await carry(env, u.uid, b.id, l.k, ctx).catch((e) => console.error('old save', String((e && e.code) || (e && e.message) || e).slice(0, 80)));
  return l;
}
