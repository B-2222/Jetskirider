// Moving from the old web address to the new one (src/moveover.js packs,
// src/arrive.js unpacks), with pretend browsers.  node tools/move-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const OLD = 'https://jetskirider.vercel.app', NEW = 'https://jetski-rider.com';
const ROBOTS = 'User-agent: *\nAllow: /\n\nSitemap: https://jetski-rider.com/sitemap.xml\n';
class Store {
  constructor(o = {}) { this.m = new Map(Object.entries(o)); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
let went, asked, n = 0;
// a browser at this address, and what the network answers
async function at(url, saves, { referrer = '', net = {} } = {}) {
  const u = new URL(url);
  went = null;
  asked = [];
  set('location', { href: url, origin: u.origin, hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash, replace: (x) => (went = x) });
  set('document', { referrer });
  set('history', { replaceState: (a, b, c) => ((globalThis.location.hash = ''), (globalThis.location.cleaned = c)) });
  set('localStorage', saves);
  set('sessionStorage', new Store());
  set('indexedDB', { open: () => { throw new Error('none'); } });
  set('fetch', async (x, o = {}) => {
    const p = new URL(x);
    asked.push(p.pathname);
    const a = net[p.pathname] ?? (p.pathname === '/robots.txt' ? ROBOTS : undefined);
    if (a === undefined || a === 'down') throw new TypeError('network');
    const body = typeof a === 'function' ? a(o.body && JSON.parse(o.body)) : a;
    return { ok: true, status: 200, text: async () => body, json: async () => body };
  });
  return u;
}
const go = async (page = 'game') => {
  const { moveOver } = await import('../src/moveover.js?' + ++n);
  // (moveOver waits for the browser to leave: here it never does)
  return Promise.race([moveOver(page), new Promise((r) => setTimeout(() => r('leaving'), 1500))]);
};
const land = async () => {
  const m = await import('../src/arrive.js?' + ++n);
  await m.arrive();
  return m.welcome();
};
const save = (earned, more = {}) => JSON.stringify({ v: 1, cash: 500 + earned, earned, owned: ['trixx'], src: { t: earned }, rt: earned, ...more });
const cash = (s, k = 'jetski-rider-career') => JSON.parse(s.getItem(k)).cash;
const trip = async (old, here = new Store(), o = {}) => {
  await at(OLD + '/?map=coast', old, o);
  assert.equal(await go(), 'leaving');
  await at(went, here, { referrer: OLD + '/', ...o });
  const hello = await land();
  assert.equal(location.hash, '');
  assert.equal(location.cleaned, '/?map=coast');
  return { here, hello };
};

test("a guest's progress, name and settings come along", async () => {
  const old = new Store({ 'jetski-rider-career': save(60000), 'jetski-rider-nick': 'Olly', 'jetski-rider-fps': '1', 'jetski-admin': 'secret', other: 'x' });
  const { here, hello } = await trip(old);
  assert.equal(cash(here), 60500);
  assert.equal(here.getItem('jetski-rider-nick'), 'Olly');
  assert.equal(here.getItem('jetski-admin'), null);
  assert.equal(here.getItem('other'), null);
  assert.match(hello[1], /came with you/);
  assert.equal(cash(old), 60500, 'and it is still at the old address too');
});

test('a brand-new player just goes', async () => {
  const { here, hello } = await trip(new Store());
  assert.equal(here.getItem('jetski-rider-career'), null);
  assert.equal(hello, null);
});

test('two different guest saves: the one further along is played, the other is kept', async () => {
  const a = await trip(new Store({ 'jetski-rider-career': save(60000) }), new Store({ 'jetski-rider-career': save(900), 'jetski-rider-nick': 'Here' }));
  assert.equal(cash(a.here), 60500);
  assert.equal(cash(a.here, 'jetski-rider-career-other'), 1400);
  assert.equal(a.here.getItem('jetski-rider-nick'), 'Here');
  const b = await trip(new Store({ 'jetski-rider-career': save(900) }), new Store({ 'jetski-rider-career': save(60000) }));
  assert.equal(cash(b.here), 60500);
  assert.equal(b.hello, null);
  // coming again with nothing new changes nothing
  const c = await trip(new Store({ 'jetski-rider-career': save(60000) }), a.here);
  assert.equal(cash(c.here, 'jetski-rider-career-other'), 1400);
});

const LOGIN = JSON.stringify({ k: 'k'.repeat(43), uid: 'Player1234', email: 'p@example.com' });
const net = { '/auth/move': () => ({ ok: true, code: 'C'.repeat(43) }), '/auth/arrive': (b) => (b.code === 'C'.repeat(43) ? { ok: true, k: 'n'.repeat(43), uid: 'Player1234', email: 'p@example.com' } : { e: 'used' }) };
test('a login comes along as a code, never as itself', async () => {
  const old = new Store({ 'jetski-rider-login': LOGIN, 'jetski-rider-career-Player1234': save(5000) });
  await at(OLD + '/', old, { net });
  await go();
  const { unpack } = await import('../src/movebag.js');
  const bag = await unpack(new URL(went).hash.slice('#from-old='.length));
  assert.ok(!JSON.stringify(bag).includes('k'.repeat(43)));
  assert.deepEqual(Object.keys(bag.items), [], 'the server has that save: nothing to carry');
  const { here } = await trip(old, new Store(), { net });
  assert.equal(JSON.parse(here.getItem('jetski-rider-login')).k, 'n'.repeat(43));
  assert.equal(here.getItem('jetski-rider-uid'), 'Player1234');
});

test('logged in here already: that login stays', async () => {
  const mine = JSON.stringify({ k: 'm'.repeat(43), uid: 'Someone', email: 's@example.com' });
  const { here } = await trip(new Store({ 'jetski-rider-login': LOGIN }), new Store({ 'jetski-rider-login': mine }), { net });
  assert.equal(here.getItem('jetski-rider-login'), mine);
  assert.ok(!asked.includes('/auth/arrive'));
});

test('progress the server has not had yet comes along', async () => {
  const old = new Store({ 'jetski-rider-login': LOGIN, 'jetski-rider-career-Player1234': save(7000), 'jetski-rider-unsent-Player1234': '1' });
  const { here } = await trip(old, new Store({ 'jetski-rider-career-Player1234': save(5000) }), { net });
  assert.equal(cash(here, 'jetski-rider-career-Player1234'), 7500);
  assert.equal(here.getItem('jetski-rider-unsent-Player1234'), '1');
});

test('the code did not work: they are told to log in', async () => {
  const { here, hello } = await trip(new Store({ 'jetski-rider-login': LOGIN }), new Store(), { net: { ...net, '/auth/arrive': 'down' } });
  assert.equal(here.getItem('jetski-rider-login'), null);
  assert.match(hello[1], /Log in/);
});

test('nobody is sent anywhere if the new address is blocked, or their login cannot come', async () => {
  const guest = () => new Store({ 'jetski-rider-career': save(60000) });
  await at(OLD + '/', guest(), { net: { '/robots.txt': 'down' } });
  assert.equal(await go(), false);
  await at(OLD + '/', guest(), { net: { '/robots.txt': '<html>This site is blocked by your school</html>' } });
  assert.equal(await go(), false);
  await at(OLD + '/', new Store({ 'jetski-rider-login': LOGIN }), { net: { '/auth/move': 'down' } });
  assert.equal(await go(), false);
  assert.equal(went, null);
});

test('they stay after pressing Back, with ?stay, and at every other address', async () => {
  const guest = new Store({ 'jetski-rider-career': save(60000) });
  await at(OLD + '/', guest);
  sessionStorage.setItem('jetski-move-tried', String(Date.now() - 5000));
  assert.equal(await go(), false);
  for (const u of [OLD + '/?stay', NEW + '/', 'https://b-2222.github.io/Jetskirider/', 'https://jetskirider-git-claude-x-barsa4.vercel.app/', NEW + '/?moveto=https://evil.example']) {
    await at(u, guest);
    assert.equal(await go(), false, u);
    assert.deepEqual(asked, [], u);
  }
});

test('the pages next to the game go too, unless there is progress to bring', async () => {
  await at(OLD + '/about.html#saves', new Store());
  assert.equal(await go('page'), 'leaving');
  assert.equal(went, NEW + '/about.html#saves');
  await at(OLD + '/about.html', new Store({ 'jetski-rider-career': save(100) }));
  assert.equal(await go('page'), false);
});

test('a link somebody made up does nothing', async () => {
  await at(OLD + '/', new Store({ 'jetski-rider-career': save(999999999), 'jetski-rider-login': LOGIN }), { net });
  await go();
  const link = went;
  for (const referrer of ['', 'https://evil.example/', 'https://jetskirider.vercel.app.evil.example/', 'http://localhost:8000/']) {
    const here = new Store({ 'jetski-rider-career': save(900) });
    await at(link, here, { referrer, net });
    assert.equal(await land(), null);
    assert.equal(cash(here), 1400);
    assert.equal(here.getItem('jetski-rider-login'), null);
    assert.equal(location.hash, '', 'and it is gone from the address bar');
  }
  // and only the new address listens
  const here = new Store();
  await at(link.replace(NEW, 'https://b-2222.github.io'), here, { referrer: OLD + '/', net });
  await land();
  assert.equal(here.length, 0);
});

test('too much to carry: the ghosts stay behind, the progress does not', async () => {
  const rnd = Array.from({ length: 200000 }, () => Math.random().toString(36)[3] || 'a').join('');
  const { here } = await trip(new Store({ 'jetski-rider-career': save(60000), 'jetski-mx-ghost-db250': rnd }));
  assert.equal(cash(here), 60500);
  assert.equal(here.getItem('jetski-mx-ghost-db250'), null);
});
