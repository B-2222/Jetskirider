// The world everyone shares: time of day, the water, and the admin's fun
// extras. Only the admin (who knows the admin code) can change it. Their game
// signs each change with a key made from the code; everyone else's game checks
// the signature against the public key below and ignores anything unsigned or
// forged. Every rider passes the latest signed settings on in their own
// presence, so they hold for as long as anyone is online.
//
// Neither the code nor anything that would reveal it is stored here: only a
// check value for unlocking and the public half of the signing key. Both come
// from the code through 250,000 rounds of hashing (PBKDF2), so guessing codes
// against them is far too slow to work. A new code means a new key: the old
// one's signatures stop counting everywhere. (tools/admin-keys.mjs makes
// these two lines for a new code.)

const UNLOCK = 'fd178bb00a3b452643b37da1181812100d91706934e2beea686a5b676fb57c32';
const PUB = { kty: 'EC', crv: 'P-256', x: 'Yrxs9vJgqp2rkJQATp9k9eZSs7MD_XabCASgy6IsP1I', y: 'c-_N1srl2_NwDQ3d0AXqDhVJr7yY0CgNYcE7OUBfNIY' };

export const FUN = [
  { id: 'lowGrav', name: 'Moon gravity' },
  { id: 'turbo', name: 'Turbo for all' },
  { id: 'mega', name: 'Mega spray' },
  { id: 'allHuge', name: 'Every set huge' },
];

export const DEFAULT_WORLD = Object.freeze({ v: 0, sea: 1, day: null, fun: {}, huge: null, summon: 0, banner: null, mute: [], hp: [], hx: [] });

// Whatever arrives from the network: keep only what we know, in range.
export function cleanWorld(o, seaCount) {
  const w = { v: 0, sea: 1, day: null, fun: {}, huge: null, summon: 0, banner: null, mute: [], rn: [], hp: [], hx: [] };
  if (!o || typeof o !== 'object') return w;
  if (Number.isFinite(o.v)) w.v = o.v;
  if (Number.isInteger(o.sea) && o.sea >= 0 && o.sea < seaCount) w.sea = o.sea;
  const d = o.day;
  if (d && typeof d === 'object' && [d.t0, d.p0, d.speed].every(Number.isFinite)) {
    w.day = { t0: d.t0, p0: ((d.p0 % 1) + 1) % 1, speed: Math.max(0, Math.min(60, d.speed)) };
  }
  if (o.fun && typeof o.fun === 'object') for (const f of FUN) if (o.fun[f.id] === true) w.fun[f.id] = true;
  if (Number.isInteger(o.huge)) w.huge = o.huge;
  if (Number.isFinite(o.summon)) w.summon = o.summon;
  // a message across everyone's screen
  const b = o.banner;
  if (b && typeof b === 'object' && typeof b.m === 'string' && Number.isFinite(b.t) && typeof b.i === 'string') {
    w.banner = { m: b.m.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').slice(0, 140), t: b.t, i: b.i.slice(0, 12) };
  }
  // riders whose chat nobody sees for a while (by their label this visit and their name)
  if (Array.isArray(o.mute)) {
    for (const m of o.mute.slice(0, 20)) {
      if (m && typeof m.p === 'string' && typeof m.n === 'string' && Number.isFinite(m.u)) w.mute.push({ p: m.p.slice(0, 40), n: m.n.slice(0, 16), u: m.u });
    }
  }
  // names the admin changed: { f: the old name, n: the new one }
  if (Array.isArray(o.rn)) {
    const strip = (x) => x.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').trim().slice(0, 16);
    for (const r of o.rn.slice(-12)) {
      if (!r || typeof r.f !== 'string' || typeof r.n !== 'string') continue;
      const f = strip(r.f), n = strip(r.n);
      if (f && n) w.rn.push({ f, n });
    }
  }
  // helpers: [key fingerprint, banners allowed (1) or not (0)], and the ids of
  // helper actions the admin has undone
  if (Array.isArray(o.hp)) {
    for (const h of o.hp.slice(0, 6)) {
      if (Array.isArray(h) && typeof h[0] === 'string' && /^[A-Za-z0-9_-]{8,16}$/.test(h[0])) w.hp.push([h[0], h[1] === 1 ? 1 : 0]);
    }
  }
  if (Array.isArray(o.hx)) for (const x of o.hx.slice(-8)) if (typeof x === 'string' && /^[a-z0-9]{4,12}$/.test(x)) w.hx.push(x);
  return w;
}

const enc = new TextEncoder();
const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export const UNLOCK_SALT = 'jetski-admin-unlock/v2';
export const KEY_SALT = 'jetski-admin-key/v2';
const ITER = 250000;

// the code, slowly hashed (32 bytes)
export async function stretch(code, salt) {
  const base = await subtle().importKey('raw', enc.encode(String(code || '').trim()), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: ITER, hash: 'SHA-256' }, base, 256));
}

// Is this the admin code? (Resolves to a signing key if so, else null.)
export async function unlock(code) {
  if (!subtle()) return null;
  code = String(code || '').trim();
  if (!code || code.length > 64) return null;
  const h = [...(await stretch(code, UNLOCK_SALT))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (h !== UNLOCK) return null;
  const d = b64u(await stretch(code, KEY_SALT));
  return subtle().importKey('jwk', { ...PUB, d, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

export async function sign(key, json) {
  return b64u(await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(json)));
}

let pubKey = null;
const seen = new Map(); // signature -> verified?
export async function verify(json, sig) {
  if (!subtle() || typeof json !== 'string' || typeof sig !== 'string' || sig.length > 200) return false;
  const k = sig + '|' + json;
  if (seen.has(k)) return seen.get(k);
  try {
    pubKey = pubKey || (await subtle().importKey('jwk', PUB, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']));
    const ok = await subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, unb64(sig), enc.encode(json));
    if (seen.size > 64) seen.clear();
    seen.set(k, ok);
    return ok;
  } catch {
    return false;
  }
}
