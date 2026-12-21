// Somebody arrives from the old web address with their progress in the link
// (moveover.js packed it there). Put it in this address's storage before the
// game looks. Nothing already here is lost: of two different guest saves the
// one further along is played, and the other is kept beside it.
import { ask } from './backend.js';
import { Career, START_SKI, START_CASH } from './career.js';
import { OLD, NEW, GUEST, LOGIN, comes, unpack } from './movebag.js';

const parse = (s) => {
  try {
    const o = JSON.parse(s);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  } catch {
    return null;
  }
};
const started = (d) => d.earned > 0 || d.spent > 0 || d.cash !== START_CASH || d.owned.some((id) => id !== START_SKI);
const ahead = (a, b) => (a.earned !== b.earned ? a.earned > b.earned : a.spent !== b.spent ? a.spent > b.spent : a.rt > b.rt);

let hello = null;
// what to tell them, once the game is up
export const welcome = () => hello;

export async function arrive() {
  const m = /^#from-old=([zj][A-Za-z0-9_-]+)$/.exec(location.hash);
  if (!m) return;
  // (out of the address bar and the history first)
  history.replaceState(null, '', location.pathname + location.search);
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (location.origin !== NEW && !local) return;
  // Only the old address may hand over progress or a login: a link made up by
  // somebody else does nothing
  const ref = document.referrer;
  if (!(ref.startsWith(OLD + '/') || (local && /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(ref)))) return;
  try {
    const o = await unpack(m[1]);
    const L = localStorage;
    for (const [k, v] of Object.entries(o.items)) {
      if (!comes(k) || k === GUEST || typeof v !== 'string') continue;
      try {
        // (an account's copy comes only with progress the server has not had)
        const here = L.getItem(k);
        if (here === null || (k.startsWith(GUEST + '-') && parse(v) && ahead(Career.clean(parse(v)), Career.clean(parse(here))))) L.setItem(k, v);
      } catch {
        /* full: the save below matters more */
      }
    }
    let moved = false;
    const there = parse(o.items[GUEST]);
    if (there && started(Career.clean(there))) {
      const here = parse(L.getItem(GUEST));
      const H = here && Career.clean(here);
      if (!H || !started(H) || ahead(Career.clean(there), H)) {
        if (H && started(H)) L.setItem(GUEST + '-other', L.getItem(GUEST));
        L.setItem(GUEST, o.items[GUEST]);
        moved = true;
      }
    }
    let login = false, failed = false;
    if (typeof o.code === 'string' && o.code && !parse(L.getItem(LOGIN))) {
      try {
        const r = await ask('/auth/arrive', { code: o.code });
        L.setItem(LOGIN, JSON.stringify({ k: r.k, uid: r.uid, email: r.email || '' }));
        L.setItem('jetski-rider-uid', r.uid);
        login = true;
      } catch {
        failed = true;
      }
    }
    if (failed) hello = ['WELCOME TO JETSKI-RIDER.COM', 'Log in here to carry on with your account'];
    else if (login || moved) hello = ['WELCOME TO JETSKI-RIDER.COM', 'Our new address. Your progress came with you'];
  } catch (e) {
    console.warn('jetski: could not unpack what came along', e && e.message);
  }
}
