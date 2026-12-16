// Passwords. Accounts from Firebase bring Firebase's own hash ('fb'): the first
// time somebody logs in with the right password it is hashed again our way
// ('s1': plain scrypt, N 16384, r 8, p 5), so nobody has to pick a new one.
// (Firebase can read 's1' back in, if we ever go back: auth:import
// --hash-algo=STANDARD_SCRYPT. See tools/to-firebase.mjs.)
//
// Firebase's hash needs the project's four hash settings, kept as secrets:
// FB_SIGNER_KEY, FB_SALT_SEPARATOR, FB_ROUNDS, FB_MEM_COST.
import { scrypt, createCipheriv, randomBytes, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const N = 16384, R = 8, P = 5, LEN = 64;
const kdf = (pass, salt, len, o) => new Promise((yes, no) => scrypt(pass, salt, len, { ...o, maxmem: 96 * 1024 * 1024 }, (e, k) => (e ? no(e) : yes(k))));
// (a comma, quote or space copied along with a setting does no harm)
const b64 = (s) => Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, ''), 'base64');
const same = (a, b) => a.length === b.length && timingSafeEqual(a, b);

export async function makeHash(pass) {
  const salt = randomBytes(16);
  const k = await kdf(Buffer.from(pass, 'utf8'), salt, LEN, { N, r: R, p: P });
  return { algo: 's1', hash: k.toString('base64'), salt: salt.toString('base64') };
}

export async function firebaseHash(pass, salt, env) {
  const key = b64(env.FB_SIGNER_KEY);
  const k = await kdf(Buffer.from(pass, 'utf8'), Buffer.concat([b64(salt), b64(env.FB_SALT_SEPARATOR)]), 64, { N: 2 ** Number(env.FB_MEM_COST || 14), r: Number(env.FB_ROUNDS || 8), p: 1 });
  const c = createCipheriv('aes-256-ctr', k.subarray(0, 32), Buffer.alloc(16));
  return Buffer.concat([c.update(key), c.final()]);
}

// u: { algo, hash, salt } or null. Takes as long when there is no such user.
export async function checkPass(pass, u, env) {
  if (u && u.algo === 'fb') {
    if (!env.FB_SIGNER_KEY) throw new Error('the Firebase hash settings are not in yet');
    return same(await firebaseHash(pass, u.salt, env), b64(u.hash));
  }
  const ok = u && u.algo === 's1' && u.hash && u.salt;
  const k = await kdf(Buffer.from(pass, 'utf8'), ok ? b64(u.salt) : Buffer.alloc(16, 7), LEN, { N, r: R, p: P });
  return !!ok && same(k, b64(u.hash));
}
