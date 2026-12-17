// A login from the Firebase days, still in the browser (cloud-accounts.js and
// moveover.js swap it for one of ours).
import { FIREBASE_CONFIG } from './firebase-config.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Firebase kept its login in the browser's IndexedDB. If one is there, we swap
// it for one of ours, so nobody is logged out by the move.
const oldKey = 'firebase:authUser:' + (FIREBASE_CONFIG ? FIREBASE_CONFIG.apiKey : '') + ':jetski';
function oldStore(mode, fn) {
  return new Promise((yes) => {
    let q;
    try {
      q = indexedDB.open('firebaseLocalStorageDb');
    } catch {
      return yes(null);
    }
    q.onupgradeneeded = () => q.transaction.abort(); // there was none: do not make one
    q.onerror = (e) => {
      e.preventDefault();
      yes(null);
    };
    q.onblocked = () => yes(null);
    q.onsuccess = () => {
      const db = q.result;
      try {
        const r = fn(db.transaction('firebaseLocalStorage', mode).objectStore('firebaseLocalStorage'));
        r.onsuccess = () => (yes(r.result), db.close());
        r.onerror = () => (yes(null), db.close());
      } catch {
        db.close();
        yes(null);
      }
    };
  });
}
export async function oldLogin() {
  const r = await Promise.race([oldStore('readonly', (s) => s.get(oldKey)), wait(3000)]);
  const v = r && r.value;
  return v && typeof v.uid === 'string' && v.stsTokenManager ? { uid: v.uid, email: v.email || '', ...v.stsTokenManager } : null;
}
export const forgetOld = () => Promise.race([oldStore('readwrite', (s) => s.delete(oldKey)), wait(1500)]);

// proof of the old login, from Google (good for an hour). null: it is over
export async function oldProof(o) {
  if (o.accessToken && o.expirationTime > Date.now() + 120000) return o.accessToken;
  let r, j;
  try {
    r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + FIREBASE_CONFIG.apiKey, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: o.refreshToken || '' }) });
    j = await r.json();
  } catch {
    throw Object.assign(new Error('offline'), { code: 'auth/network-request-failed' });
  }
  if (r.ok && j.id_token) return j.id_token;
  if (r.status === 400) return null; // (disabled, deleted, or the password changed)
  throw Object.assign(new Error('google ' + r.status), { code: 'later' });
}
