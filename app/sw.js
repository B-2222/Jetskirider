// The game's helper in the browser: it keeps the game's files on the device,
// so it opens fast after the first time, and still opens with no internet
// (single player, nothing saves online). tools/pwa.mjs fills in the version
// and the list of files; a new build has a new version, and the old files go.
//
// The page itself always comes from the internet when it can, so an update is
// there the moment it is live. The kept copy is only for no internet, or a
// connection that takes over 3 seconds. Nothing from the accounts, the lobbies
// or the ads is ever kept: only this site's own files, and the two fonts.
//
// To turn all this off again: put up a sw.js that deletes its caches and calls
// self.registration.unregister(). Just deleting the file does nothing for
// people who already have it.
const VERSION = '__VERSION__';
const CORE = __CORE__;
const SHELL = 'jetski-' + VERSION;
const FONTS = 'jetski-fonts';

self.addEventListener('install', (e) => {
  e.waitUntil(fill().then(() => self.skipWaiting()));
});

// Keep the page and its files, but only a set that belongs together. For a
// minute after an update the site can still hand out some of the old files, or
// the front page in place of one it doesn't have yet: then give up, and the
// browser tries again on the next visit.
async function fill() {
  const got = await Promise.all(CORE.map(async (u) => [u, await fetch(u, { cache: 'no-cache' })]));
  const page = await got[0][1].clone().text();
  for (const [u, r] of got) {
    const html = /html/.test(r.headers.get('content-type') || '');
    if (!r.ok || r.redirected || html !== (u === './')) throw new Error('not ready: ' + u);
    if (u.endsWith('.js') && !page.includes(u.slice(2))) throw new Error('an older page: ' + u);
  }
  const c = await caches.open(SHELL);
  await Promise.all(got.map(([u, r]) => c.put(u, r)));
}

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('jetski-') && k !== SHELL && k !== FONTS) await caches.delete(k);
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })()
  );
});

const kept = (url) => caches.match(url, { ignoreSearch: true });

async function page(e) {
  const net = (async () => (await e.preloadResponse) || fetch(e.request))();
  net.catch(() => {});
  const slow = new Promise((r) => setTimeout(r, 3000, null));
  try {
    const r = await Promise.race([net, slow]);
    if (r && r.status < 500) return r;
  } catch {
    /* no internet */
  }
  return (await kept('./')) || net;
}

// the game file: its name changes when it does, so a kept one is always right
async function asset(req) {
  const c = await caches.open(SHELL);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  // (a name that is gone can come back as the front page: not to be kept)
  if (r.ok && !/html/.test(r.headers.get('content-type') || '')) c.put(req, r.clone());
  return r;
}

async function font(req) {
  const c = await caches.open(FONTS);
  const hit = await c.match(req.url);
  const net = fetch(req.url, { mode: 'cors', credentials: 'omit' }).then((r) => {
    if (r.ok) c.put(req.url, r.clone());
    return r;
  });
  if (!hit) return net;
  net.catch(() => {});
  return hit;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') return e.respondWith(font(req));
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    if (url.pathname === '/' || url.pathname === '/index.html') e.respondWith(page(e));
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/app/')) e.respondWith(asset(req));
});
