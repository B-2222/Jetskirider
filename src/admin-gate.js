// The admin panel is not on the page and not in the page's code. It is sealed
// (src/sealed.js, AES-GCM) with a key made from the admin code, and only opened
// here, after the right code is typed. A device that has unlocked it remembers
// the admin with browser keys that cannot be read back out (not the code), so
// the browser's own dev tools show nothing useful either.
import { unlock } from './world.js';
import { SEALED } from './sealed.js';

const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;
const enc = new TextEncoder();
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// the same salt every time, so a remembered key still opens a re-sealed panel
export const SEAL_SALT = 'jetski-rider/sealed/v1';
export const SEAL_ITER = 250000;

export async function sealKey(code, usages = ['decrypt']) {
  const base = await subtle().importKey('raw', enc.encode(String(code || '').trim()), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', salt: enc.encode(SEAL_SALT), iterations: SEAL_ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, usages);
}

export async function unseal(aes, sealed = SEALED) {
  const raw = unb64(sealed);
  const out = await subtle().decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, aes, raw.slice(12));
  return new TextDecoder().decode(out);
}

// run the panel's code (a module whose default export mounts it)
async function load(src) {
  try {
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    try {
      return (await import(/* webpackIgnore: true */ url)).default;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    // pages that refuse blob: scripts: hand it over as an inline module
    return new Promise((res, rej) => {
      const k = '__p' + Math.random().toString(36).slice(2);
      const t = setTimeout(() => rej(new Error('panel did not load')), 5000);
      globalThis[k] = (m) => {
        clearTimeout(t);
        delete globalThis[k];
        res(m);
      };
      const s = document.createElement('script');
      s.type = 'module';
      s.textContent = src.replace('export default function mount', 'function mount') + '\nglobalThis[' + JSON.stringify(k) + '](mount);';
      document.head.append(s);
      s.remove();
    });
  }
}

// remembered keys (non-extractable CryptoKeys, kept in IndexedDB)
const DB = 'jetski-rider-keys';
const REMEMBER_MS = 30 * 86400000;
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

// the right code: resolves to { key (for signing world changes), mount }, else null
export async function openAdmin(code) {
  if (!subtle()) return null;
  const key = await unlock(code);
  if (!key) return null;
  const aes = await sealKey(code);
  const mount = await load(await unseal(aes));
  try {
    await tx('readwrite', (s) => s.put({ key, aes, at: Date.now() }, 'a'));
  } catch {
    /* not remembered: type it next time */
  }
  return { key, mount };
}

// a device that unlocked it before
export async function resumeAdmin() {
  // older versions kept the code itself in local storage: swap it for keys
  let old = null;
  try {
    old = localStorage.getItem('jetski-admin');
    if (old !== null) localStorage.removeItem('jetski-admin');
  } catch {
    /* ignore */
  }
  if (old) {
    const r = await openAdmin(old).catch(() => null);
    if (r) return r;
  }
  if (!subtle() || typeof indexedDB === 'undefined') return null;
  let v = null;
  try {
    v = await tx('readonly', (s) => s.get('a'));
  } catch {
    return null;
  }
  if (!v) return null;
  // remembered for 30 days, then type the code again (so a device you used
  // once does not stay admin for good); and if the code has been changed
  // since, the old keys open nothing: forget them
  if (!v.key || !v.aes || !(Date.now() - (v.at || 0) < REMEMBER_MS)) {
    await forgetAdmin();
    return null;
  }
  try {
    return { key: v.key, mount: await load(await unseal(v.aes)) };
  } catch {
    await forgetAdmin();
    return null;
  }
}

export async function forgetAdmin() {
  try {
    localStorage.removeItem('jetski-admin');
  } catch {
    /* ignore */
  }
  try {
    await tx('readwrite', (s) => s.delete('a'));
  } catch {
    /* ignore */
  }
}
