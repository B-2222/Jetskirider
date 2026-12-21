// What a player takes along from the old web address to the new one, packed
// into the part of the link after the # (browsers never send that part to any
// server). moveover.js packs it, arrive.js unpacks it.

export const OLD = 'https://jetskirider.vercel.app';
export const NEW = 'https://jetski-rider.com';
export const GUEST = 'jetski-rider-career';
export const LOGIN = 'jetski-rider-login';
export const UNSENT = 'jetski-rider-unsent-';

// Not taken along: the login itself (a code good for one use goes instead),
// the admin's keys, and what belongs to one address only
const STAYS = /^jetski-(admin|rider-(login|uid|keys|career-other|arrived)$)/;
export const comes = (k) => typeof k === 'string' && k.length < 100 && k.startsWith('jetski') && !STAYS.test(k);

const bytes = async (stream) => new Uint8Array(await new Response(stream).arrayBuffer());
const through = (b, t) => bytes(new Blob([b]).stream().pipeThrough(t));
const to64 = (b) => {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const from64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function pack(o) {
  const b = new TextEncoder().encode(JSON.stringify(o));
  // (browsers from before 2023 cannot squeeze it: it goes as it is)
  if (typeof CompressionStream === 'undefined') return 'j' + to64(b);
  return 'z' + to64(await through(b, new CompressionStream('deflate')));
}

export async function unpack(s) {
  if (s.length > 2000000) throw new Error('too big');
  const b = from64(s.slice(1));
  const o = JSON.parse(new TextDecoder().decode(s[0] === 'z' ? await through(b, new DecompressionStream('deflate')) : b));
  if (!o || typeof o !== 'object' || !o.items || typeof o.items !== 'object') throw new Error('not a bag');
  return o;
}
