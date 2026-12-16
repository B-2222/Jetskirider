// Which server looks after online play, accounts, saves and leaderboards:
//   'cloudflare'  our own (server/ in this repo, on Cloudflare)
//   'firebase'    the old one (fbapp.js, fireroom.js, accounts.js, boards.js)
// To go back to Firebase: change this one word and publish the game again
// (see MIGRATION.md for moving the newest saves back first).
const BACKEND = 'cloudflare';

const API = 'https://jetski-api.jetskirider.workers.dev';

const q = new URLSearchParams(location.search);
// (?fbemu: the Firebase emulators, for testing that side)
export const CLOUD = BACKEND === 'cloudflare' && !q.get('fbemu');

// testing on this computer: ?api=local uses the server started with
// `npx wrangler dev`. Only from a page on this computer.
const here = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
export const api = here && q.get('api') === 'local' ? 'http://127.0.0.1:8787' : here && q.get('api') === 'down' ? 'http://127.0.0.1:9' : API;

const fail = (code) => Object.assign(new Error(code), { code });

// Ask the server for something. body: posted as JSON (as plain text, so the
// browser does not have to ask permission with a request of its own first).
// Throws an error with a code: 'auth/network-request-failed' when the server
// cannot be reached, or what it answered.
export async function ask(path, body, { ms = 12000, keepalive = false } = {}) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  let r;
  try {
    r = await fetch(api + path, body === undefined ? { signal: stop.signal } : { method: 'POST', body: JSON.stringify(body), signal: stop.signal, keepalive });
    r = await r.json();
  } catch {
    throw fail('auth/network-request-failed');
  } finally {
    clearTimeout(timer);
  }
  if (!r || typeof r !== 'object') throw fail('server');
  if (r.e) throw fail(r.e);
  return r;
}
