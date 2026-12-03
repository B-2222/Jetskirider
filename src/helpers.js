// Helpers: players the admin trusts with a couple of powers (a banner, if the
// admin switches banners on for them, and calling a huge set), each at most
// once every 10 minutes.
//
// There is no code to type and nothing to leak. A signed-in player's device
// makes its own key pair: the private half is a browser key that cannot be
// read back out (kept in IndexedDB), the public half is shown to others. The
// admin makes someone a helper by putting a short fingerprint of their public
// key in the admin-signed world settings. A helper's action is signed with
// their private key, and every game checks the signature against a key whose
// fingerprint is on the admin's list. Copy their files, or log in somewhere
// else, and it does not work. Take them off the list and it stops at once.

const enc = new TextEncoder();
const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export const HELPER_MAX = 6; // helpers at once
export const HELPER_COOLDOWN = 10 * 60 * 1000; // each power: once every 10 minutes
export const HELPER_BANNER_MAX = 80; // characters
export const ACT_KEEP = 60 * 1000; // how long an action rides in presence

const DB = 'jetski-rider-keys';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const db = await idb();
  try {
    return await new Promise((res, rej) => {
      const t = db.transaction('k', mode);
      const req = fn(t.objectStore('k'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  } finally {
    db.close();
  }
}

// a short, fixed fingerprint of a public key (what goes on the admin's list)
export async function fingerprint(x, y) {
  const h = await subtle().digest('SHA-256', enc.encode(x + '.' + y));
  return b64u(h).slice(0, 11);
}

// this account's key on this device: { priv, x, y, f } (made the first time)
export async function helperKey(uid) {
  if (!subtle() || typeof indexedDB === 'undefined' || !uid) return null;
  const id = 'hk:' + uid;
  let v = null;
  try {
    v = await tx('readonly', (s) => s.get(id));
  } catch {
    v = null;
  }
  if (!v || !v.priv || !v.pub) {
    const kp = await subtle().generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    v = { priv: kp.privateKey, pub: kp.publicKey };
    try {
      await tx('readwrite', (s) => s.put(v, id));
    } catch {
      /* not kept: a new key next visit */
    }
  }
  const jwk = await subtle().exportKey('jwk', v.pub);
  return { priv: v.priv, x: jwk.x, y: jwk.y, f: await fingerprint(jwk.x, jwk.y) };
}

export async function signAct(priv, j) {
  return b64u(await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, enc.encode(j)));
}

const keys = new Map();
export async function verifyAct(x, y, j, g) {
  if (!subtle() || typeof x !== 'string' || typeof y !== 'string' || x.length > 60 || y.length > 60 || typeof g !== 'string' || g.length > 200) return false;
  try {
    let k = keys.get(x + y);
    if (!k) {
      k = await subtle().importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      if (keys.size > 32) keys.clear();
      keys.set(x + y, k);
    }
    return await subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unb64(g), enc.encode(j));
  } catch {
    return false;
  }
}
