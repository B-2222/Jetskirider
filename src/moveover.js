// The old address, jetskirider.vercel.app, sends players on to
// jetski-rider.com. This runs there before the game loads (only the build for
// Vercel has it, see tools/build-web.mjs).
//
// A browser keeps saves and logins for one address only, so they are brought
// along in the link (movebag.js). And if jetski-rider.com cannot be reached,
// such as on a school network that blocks it, nothing happens: the game plays
// here as it always did.
//
// ?stay in the address: do not move.
import { ask } from './backend.js';
import { oldLogin, oldProof } from './oldlogin.js';
import { OLD, NEW, GUEST, LOGIN, UNSENT, comes, pack } from './movebag.js';

const TRIED = 'jetski-move-tried';
const MAX = 120000; // characters of link: every browser takes more than this
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// for testing on this computer: the other address (arrive.js takes the same)
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const to = local ? new URLSearchParams(location.search).get('moveto') : location.origin === OLD ? NEW : null;

// Does the new address really answer here? A blocked page can look like an
// answer, so check that it is ours.
async function open() {
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(), 4000);
  try {
    const r = await fetch(to + '/robots.txt', { cache: 'no-store', credentials: 'omit', signal: stop.signal });
    return r.ok && (await r.text()).includes('https://jetski-rider.com/sitemap.xml');
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

// everything to take along. Throws if it cannot all come right now
async function bag() {
  const items = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (comes(k)) items[k] = localStorage.getItem(k);
  }
  let l = null;
  try {
    l = JSON.parse(localStorage.getItem(LOGIN));
  } catch {
    /* not logged in */
  }
  if (!l || !l.k || !l.uid) l = null;
  // still the login from before our own server: swap it first, as the game does
  const old = await oldLogin();
  if (old && (!l || l.uid !== old.uid)) {
    const id = await oldProof(old);
    l = null;
    if (id) {
      l = await ask('/auth/swap', { id }).catch((e) => {
        if (e.code === 'login') return null; // it is over
        throw e;
      });
    }
    if (l) localStorage.setItem(LOGIN, JSON.stringify({ k: l.k, uid: l.uid, email: l.email || '' }));
  }
  let code = '';
  if (l) {
    code = await ask('/auth/move', { k: l.k }).then((r) => r.code, (e) => {
      if (e.code === 'login') return ''; // logged out elsewhere
      throw e;
    });
  }
  // the copy of an account's save: only with progress the server has not had
  for (const k of Object.keys(items)) if (k.startsWith(GUEST + '-') && !items[UNSENT + k.slice(GUEST.length + 1)]) delete items[k];
  const full = { v: 1, code, items };
  let s = await pack(full);
  if (s.length > MAX) {
    // the ghosts of your best laps are the big ones, and the least missed
    for (const k of Object.keys(items)) if (k.startsWith('jetski-mx-ghost-')) delete items[k];
    s = await pack(full);
  }
  if (s.length > MAX) throw new Error('too big');
  return s;
}

// true: on the way to the new address
export async function moveOver(page) {
  if (!to || new URLSearchParams(location.search).has('stay')) return false;
  try {
    // (they pressed Back, or it did not open after all)
    if (Date.now() - Number(sessionStorage.getItem(TRIED)) < 60000) return false;
    // the pages next to the game bring nothing. Somebody with progress here
    // reads them here, so that their next ride starts with the move
    if (page !== 'game' && localStorage.getItem(GUEST)) return false;
    const [yes, b] = await Promise.all([open(), page === 'game' ? bag() : '']);
    if (!yes) return false;
    sessionStorage.setItem(TRIED, String(Date.now()));
    location.replace(to + location.pathname + location.search + (b ? '#from-old=' + b : location.hash));
    await wait(10000);
  } catch (e) {
    console.warn('jetski: staying at the old address', e && (e.code || e.message));
  }
  return false;
}
