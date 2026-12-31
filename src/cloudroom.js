// Online riding through our own server (server/src/room.js): the same room
// interface as fireroom.js and the claude.ai `room` capability (presence,
// peers, onPeers, join, leave). Each room is one WebSocket to the one place
// that looks after that lobby. Every update carries the server's time, so a
// rider who went quiet is dropped here after the same few seconds as before.

import { api } from './backend.js';
import { roomMax } from './rooms.js';

const MAX_S = 1100; // presence JSON, characters
const STALE_MS = 8000; // a joined rider who has said nothing for this long is gone
const LOBBY_STALE_MS = 45000; // the general lobby: riders check in every 15 s
const HEARTBEAT_MS = 15000;
const PING_MS = 20000; // a small "still here", answered without waking the room
const DEAD_MS = 50000; // nothing back, not even that: connect again
const GAP_MS = 260; // the general lobby: at most about 4 updates a second

// This page's label. The server only lets the page that knows the secret
// write under it; everyone else just sees the label.
const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[b & 63]).join('');
export const roomSecret = () => secret;
// What to answer when the lobby asks who this is (it only asks somebody riding
// the admin's own craft): set in main.js
let whoAmI = null;
export const setWhoAmI = (fn) => (whoAmI = fn);
// The admin's own page says who it is without being asked (its login, which
// the server checks against its admins table), so everyone sees the ADMIN
// badge on it: set in main.js, null for everyone else
let staffKey = null;
export const setStaffKey = (fn) => (staffKey = fn);
const random12 = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
async function label() {
  if (!crypto.subtle) return random12(); // (the server says which one it is)
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jetski-peer/' + secret)));
  return Array.from(h.slice(0, 12), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
}

export async function makeCloudRoom() {
  let me = await label();
  // the server's clock less mine, from the quickest answer so far
  let skew = 0, best = Infinity;
  // what the server said it can do when the general room let us in (1: the
  // numbered lobbies only; 2: a lobby for each map, and private lobbies)
  let serverV = 0;
  const serverNow = () => Date.now() + skew;
  let skewKnown = false; // the server has told us its time at least once
  let asks = 0; // extra times we have asked, to find a quicker answer

  function room(name, stale) {
    const general = name === 'lobby';
    const peers = new Map();
    // riders the server says are the admin (D, and H's adm): only it can say so
    const staff = new Set();
    const listeners = new Set();
    const errFns = new Set();
    const connFns = new Set();
    let mine = {};
    let wrote = false; // I have something to show here
    let dirty = false; // ...that the server has not been given yet
    let waiting = []; // presence() calls to answer once it has
    let lastSent = 0, sendTimer = 0;
    let closed = false;
    let ws = null, up = false, heard = 0, tries = 0, again = 0, claimed = false;
    let first; // join(): answered once we are in, or told it is full

    const self = () =>
      Object.freeze({ peer: me, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: Object.freeze({ ...mine }), updatedAt: Date.now() });
    peers.set(me, self());
    let snapshot = Object.freeze([...peers.values()]);
    const emit = (joined, left, updated) => {
      snapshot = Object.freeze([...peers.values()]);
      for (const fn of listeners) {
        try {
          fn({ peers: snapshot, joined, left, updated });
        } catch (e) {
          console.error(e);
        }
      }
    };
    const drop = (id) => {
      const p = peers.get(id);
      if (!p || id === me) return;
      peers.delete(id);
      emit([], [p], []);
    };
    const upsert = (id, age, s) => {
      if (id === me) return;
      let pr;
      try {
        pr = JSON.parse(s);
      } catch {
        return;
      }
      if (!pr || typeof pr !== 'object' || Array.isArray(pr)) return;
      age = Math.max(0, age);
      if (age > stale) return drop(id);
      const existed = peers.has(id);
      const p = Object.freeze({ peer: id, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false, staff: staff.has(id), presence: Object.freeze(pr), updatedAt: Date.now() - age });
      peers.set(id, p);
      emit(existed ? [] : [p], [], existed ? [p] : []);
    };

    const setUp = (on) => {
      if (up === on) return;
      up = on;
      for (const fn of connFns) fn(on);
    };
    const failed = (why) => {
      console.warn('jetski online:', why);
      for (const fn of [...errFns]) fn(new Error(why));
    };

    const connect = () => {
      clearTimeout(again);
      if (closed || ws) return;
      let s;
      try {
        s = new WebSocket(api.replace(/^http/, 'ws') + '/room/' + name + '?k=' + secret);
      } catch {
        return retry();
      }
      ws = s;
      claimed = false;
      heard = Date.now();
      s.onmessage = (e) => {
        if (s !== ws || typeof e.data !== 'string') return;
        heard = Date.now();
        hear(e.data);
      };
      s.onclose = (e) => {
        if (s !== ws) return;
        ws = null;
        setUp(false);
        if (closed) return;
        if (e.code === 4001) {
          // full: somebody else has the place
          if (first) first.no(new Error('full'));
          first = null;
          if (!general) return failed('full');
        }
        retry();
      };
      s.onerror = () => {}; // (onclose follows)
    };
    const retry = () => {
      clearTimeout(again);
      if (closed) return;
      const wait = Math.min(15000, 500 * 2 ** tries++) * (0.7 + Math.random() * 0.6);
      again = setTimeout(connect, wait);
    };
    const hear = (m) => {
      const c = m[0];
      if (c === 'U') {
        const bar = m.indexOf('|');
        return upsert(m.slice(1, 13), serverNow() - Number(m.slice(13, bar)), m.slice(bar + 1));
      }
      if (c === 'L') {
        staff.delete(m.slice(1));
        return drop(m.slice(1));
      }
      // (the badge shows from their next update)
      if (c === 'D') return void staff.add(m.slice(1, 13));
      if (c === 'T') {
        const bar = m.indexOf('|');
        const trip = Date.now() - Number(m.slice(1, bar));
        if (trip >= 0 && trip < best) {
          best = trip;
          skew = Number(m.slice(bar + 1)) + trip / 2 - Date.now();
        }
        return;
      }
      if (c === 'A') {
        const to = ws;
        return void (async () => to.send('A' + JSON.stringify((whoAmI && (await whoAmI())) || {})))().catch(() => {});
      }
      if (c !== 'H') return;
      // we are in: who is here
      let h;
      try {
        h = JSON.parse(m.slice(1));
      } catch {
        return;
      }
      tries = 0;
      if (general) serverV = Number(h.v) || 1;
      if (best === Infinity) skew = h.t - Date.now();
      staff.clear();
      skewKnown = true;
      for (const id of Array.isArray(h.adm) ? h.adm : []) staff.add(String(id));
      if (h.id !== me) {
        peers.delete(me);
        me = h.id;
        peers.set(me, self());
        emit([], [], []);
      }
      const here = new Set(h.peers.map((p) => p[0]));
      for (const id of [...peers.keys()]) if (!here.has(id)) drop(id);
      for (const [id, age, s] of h.peers) upsert(id, age, s);
      ws.send('T' + Date.now());
      claim();
      setUp(true);
      if (wrote) dirty = true;
      put();
      if (first) first.yes();
      first = null;
    };

    // the admin's page: say who this is, once a connection (and again if the
    // login only turned up after joining)
    const claim = () => {
      if (claimed || !ws || ws.readyState !== 1) return;
      const k = staffKey && staffKey();
      if (typeof k !== 'string' || !k) return;
      claimed = true;
      ws.send('A' + JSON.stringify({ k }));
    };

    // hand the server my latest, now or in a moment
    const put = () => {
      clearTimeout(sendTimer);
      if (closed || !dirty || !up || !ws || ws.readyState !== 1) return;
      claim();
      const wait = general ? lastSent + GAP_MS - Date.now() : 0;
      if (wait > 0) {
        sendTimer = setTimeout(put, wait);
        return;
      }
      // (a slow connection: leave out updates that would only queue up)
      if (general || ws.bufferedAmount < 8000) ws.send(JSON.stringify(mine));
      lastSent = Date.now();
      dirty = false;
      const w = waiting;
      waiting = [];
      for (const f of w) f();
    };

    const tick = setInterval(() => {
      const now = Date.now();
      for (const [id, p] of peers) if (id !== me && now - p.updatedAt > stale) drop(id);
      if (ws && ws.readyState === 1 && now - (ws._ping || 0) > PING_MS) {
        ws._ping = now;
        ws.send('p');
        // a few more goes at the server's time: one slow answer when the page
        // opened should not leave this rider's waves a moment out for good
        if (general && asks < 4) {
          asks++;
          ws.send('T' + now);
        }
      }
      if (ws && now - heard > DEAD_MS) {
        const s = ws;
        ws = null;
        setUp(false);
        try {
          s.close();
        } catch {
          /* already gone */
        }
        retry();
      }
    }, 1000);
    // the general lobby has nothing streaming through it: check in now and then
    const beat = general ? setInterval(() => {
      if (!wrote || document.visibilityState === 'hidden') return;
      dirty = true;
      put();
    }, HEARTBEAT_MS) : 0;
    // back from sleep, or back online: do not wait for the next try
    const wake = () => {
      if (closed || document.visibilityState === 'hidden') return;
      if (ws && Date.now() - heard > PING_MS * 1.5 && ws.readyState === 1) {
        // it may have died while we were away: ask, and give it 4 seconds
        ws._ping = Date.now();
        ws.send('p');
        heard = Math.min(heard, Date.now() - DEAD_MS + 4000);
      }
      if (!ws) {
        tries = 0;
        connect();
      }
      if (general && wrote) {
        dirty = true;
        put();
      }
    };
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);

    connect();
    const r = {
      name,
      entered: () => new Promise((yes, no) => (up ? yes() : (first = { yes, no }))),
      presence(patch) {
        for (const [k, v] of Object.entries(patch || {})) {
          if (v === null || v === undefined) delete mine[k];
          else mine[k] = v;
        }
        if (closed) return Promise.resolve();
        peers.set(me, self());
        emit([], [], [peers.get(me)]);
        if (JSON.stringify(mine).length > MAX_S) return Promise.reject(new Error('presence too large'));
        wrote = dirty = true;
        return new Promise((yes) => {
          waiting.push(yes);
          put();
        });
      },
      peers: () => snapshot,
      onPeers(fn, onError) {
        listeners.add(fn);
        if (onError) errFns.add(onError);
        queueMicrotask(() => {
          if (listeners.has(fn)) fn({ peers: snapshot, joined: snapshot, left: [], updated: [] });
        });
        return () => {
          listeners.delete(fn);
          if (onError) errFns.delete(onError);
        };
      },
      connected: () => up,
      onConnection(fn) {
        connFns.add(fn);
        queueMicrotask(() => fn(up));
        return () => connFns.delete(fn);
      },
      leave() {
        if (closed) return Promise.resolve();
        closed = true;
        clearInterval(tick);
        clearInterval(beat);
        clearTimeout(again);
        clearTimeout(sendTimer);
        removeEventListener('online', wake);
        document.removeEventListener('visibilitychange', wake);
        listeners.clear();
        errFns.clear();
        for (const f of waiting) f();
        if (first) first.no(new Error('left'));
        if (ws) ws.close(1000);
        ws = null;
        return Promise.resolve();
      },
    };
    return r;
  }

  const lobby = room('lobby', LOBBY_STALE_MS);
  const joined = new Map();
  return {
    ...lobby,
    // the server's clock less this device's, or null until the server has
    // said: the one clock every rider's waves, sky and weather run on. It
    // does not depend on who is in a lobby, so nobody joining or leaving can
    // move it.
    clockSkew: () => (skewKnown ? skew : null),
    transport: 'cloudflare',
    sendHz: 12,
    serverV: () => serverV,
    async join(name) {
      if (!roomMax(name) || name === 'lobby') throw new Error('unknown room');
      let r = joined.get(name);
      if (r) return r;
      r = room(name, STALE_MS);
      const leave = r.leave;
      r.leave = () => {
        joined.delete(name);
        return leave();
      };
      joined.set(name, r);
      // the server says whether there is room (it counts; we only guess)
      let timer;
      try {
        await Promise.race([r.entered(), new Promise((_, no) => (timer = setTimeout(() => no(new Error('timeout')), 10000)))]);
      } catch (e) {
        r.leave();
        throw e;
      } finally {
        clearTimeout(timer);
      }
      return r;
    },
  };
}
