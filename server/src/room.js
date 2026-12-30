// One lobby: a Durable Object that everyone in it holds a WebSocket to.
// It does what the Firebase database did: keeps each rider's latest presence,
// hands it to whoever joins, and passes every update straight on. On top of
// that it checks what only the browser used to check: how many fit in, how
// often a rider may send, how big an update is, and that nobody can write as
// somebody else.
//
// What goes over the wire (all text):
//   client: {...}        my whole presence, as JSON
//           T<ms>        what time is it there? (for the clock difference)
//           p            still here (answered with q without waking the room)
//           A{k, j, g}   who I am, when asked: my login, or the admin's signature
//                        (and the admin's own page says it once unasked)
//   server: H{id,t,peers:[[id, age in ms, presence JSON]],adm:[ids],v}   on joining
//                        (v: what this server can do, see SERVER_V)
//           U<id><server ms>|<presence JSON>                 an update
//           L<id>        a rider left
//           T<ms>|<server ms>
//           A            who are you? (only to somebody on the admin's own craft,
//                        or going by a kept name: see below)
//           D<id>        this rider is the admin: the server checked their login
//                        against the admins table (the ADMIN badge, and nothing
//                        a page says about itself, shows that)
//
// A kept name (the admin's, or one dressed up as staff: src/filter.js) goes
// out as Rider until the server knows it is the admin's account, or the
// account that already had that name before names were kept.
//
// A rider's id is a hash of a secret their page made up, so the same page has
// the same id in every room and nobody else can use it.
import { DurableObject } from 'cloudflare:workers';
import { verify } from '../../src/world.js';
import { ADMIN_CRAFT, note } from './watch.js';
import { digest, str, hadName } from './util.js';
import { reservedName } from '../../src/filter.js';
import { roomMax } from '../../src/rooms.js';

// (the rooms there are, and how many each holds: src/rooms.js, shared with the game)
export { roomMax };
// What this server can do, told to every page as it joins: 2 = each map has
// its own lobbies, there are private lobbies, and every map has leaderboards
export const SERVER_V = 2;
const MAX_S = 1200; // characters (the game stops at 1100)
const STALE_MS = 8000; // a rider who has said nothing for this long does not hold a place
const LOBBY_STALE_MS = 45000; // the room everyone is in: they check in every 15 s
const DEAD_MS = 150000; // not even a ping: the connection is gone
const ANSWER_MS = 10000; // to say who you are, before it is noted without a name
const FULL = 4001, REPLACED = 4002, BUSY = 4003;
const ASKS = 3; // times a page is asked who it is, at most
const WHO_WAIT = 1500; // the admin's list of who is on: how long it waits for pages to say who they are
const WHO_AGAIN = 60000; // ...and how soon a page that had no login is asked again
const sameName = (a, b) => typeof a === 'string' && typeof b === 'string' && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export async function peerId(secret) {
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(secret)) return null;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jetski-peer/' + secret)));
  return Array.from(h.slice(0, 12), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'q'));
    // socket -> { id, t: when they last sent, s: their presence, j: joined, g: the general room,
    //   adm: the admin (checked), okn: their account's own name,
    //   u: the account this page says it is (its login, checked), once it has been asked }
    this.who = new Map();
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a) this.who.set(ws, a);
    }
  }

  async fetch(req) {
    const url = new URL(req.url);
    // (from our own Worker only, for the admin's list: nothing outside can
    // send this, the Worker passes on nothing but a rider joining a room)
    if (url.pathname === '/who' && req.method === 'POST') return this.whoIsHere();
    const name = url.pathname.split('/').pop();
    const max = roomMax(name);
    const id = await peerId(url.searchParams.get('k'));
    if (!max || !id) return new Response('no such room', { status: 404 });
    const general = name === 'lobby';
    const stale = general ? LOBBY_STALE_MS : STALE_MS;
    const now = Date.now();
    const [client, server] = Object.values(new WebSocketPair());
    const refuse = (code, why) => {
      server.accept();
      server.close(code, why);
      return new Response(null, { status: 101, webSocket: client });
    };

    // tidy up, and see how many are really here
    let live = 0;
    for (const [ws, a] of [...this.who]) {
      if (a.id === id) {
        // the same page back again (its old connection dropped)
        this.who.delete(ws);
        try {
          ws.close(REPLACED, 'replaced');
        } catch {
          /* already gone */
        }
        continue;
      }
      const ping = this.ctx.getWebSocketAutoResponseTimestamp(ws);
      if (now - Math.max(a.t, a.j, ping ? ping.getTime() : 0) > DEAD_MS) {
        this.drop(ws);
        try {
          ws.close(1001, 'quiet');
        } catch {
          /* already gone */
        }
        continue;
      }
      if (now - Math.max(a.t, a.j) < stale) live++;
    }
    if (live >= max) return refuse(FULL, 'full');
    if (this.who.size >= max * 4) return refuse(BUSY, 'busy');

    this.ctx.acceptWebSocket(server);
    const me = { id, t: 0, s: '', j: now, g: general };
    this.who.set(server, me);
    server.serializeAttachment(me);
    const peers = [];
    const adm = [];
    for (const a of this.who.values()) {
      if (a !== me && a.s && now - a.t < stale) peers.push([a.id, now - a.t, a.s]);
      if (a !== me && a.adm) adm.push(a.id);
    }
    server.send('H' + JSON.stringify({ id, t: now, peers, adm, v: SERVER_V }));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, msg) {
    const a = this.who.get(ws);
    if (!a || typeof msg !== 'string') return;
    const now = Date.now();
    // how often: a rider sends at most 12 to 15 a second, and the general
    // room hears from each person only now and then
    const rate = a.g ? 4 : 20;
    a.b = Math.min(rate * 3, (a.b ?? rate * 3) + ((now - (a.bt || now)) / 1000) * rate);
    a.bt = now;
    if (a.b < 1) return;
    a.b--;
    if (msg[0] === 'T') {
      if (msg.length < 24) ws.send(msg + '|' + now);
      return;
    }
    if (msg[0] === 'A') {
      if (a.ask) this.ctx.waitUntil(this.answer(a, msg.slice(1)));
      // (the admin's own page, saying who it is unasked: once a connection)
      else if (!a.claimed && msg.length < 400) {
        a.claimed = true;
        a.ask = {};
        this.ctx.waitUntil(this.answer(a, msg.slice(1)));
      }
      return;
    }
    if (msg[0] !== '{' || msg.length > MAX_S) return;
    let o;
    try {
      o = JSON.parse(msg);
    } catch {
      return;
    }
    // a kept name goes out as Rider until we know it is theirs to use
    const name = str(o.n, 16);
    let out = msg;
    let held = '';
    a.raw = '';
    if (typeof o.n === 'string' && !a.adm && !sameName(o.n, a.okn) && reservedName(o.n)) {
      held = name.trim().toLowerCase();
      o.n = 'Rider';
      out = JSON.stringify(o);
      a.raw = msg;
    }
    a.s = out;
    a.t = now;
    this.keep(ws, a);
    this.tell('U' + a.id + now + '|' + out, ws);
    // (asked again only for another kept name, and only so often)
    if (held && !a.ask && (a.asks || 0) < ASKS && a.askedName !== held) {
      a.askedName = held;
      this.askWho(ws, a, null);
    }
    if (!a.g && !a.asked && ADMIN_CRAFT.has(o.k)) this.askWho(ws, a, { k: o.k, n: name });
  }

  // (what is kept with the connection while the room sleeps: never the
  // presence held back, which could be too big to keep)
  keep(ws, a) {
    ws.serializeAttachment({ id: a.id, t: a.t, s: a.s, j: a.j, g: a.g, adm: !!a.adm, okn: a.okn || '', u: a.u || '' });
  }

  // Who is this? Asked of somebody on the admin's own craft (craft: noted
  // unless it is the admin; they ride on either way, log only, see watch.js)
  // or going by a kept name. One question at a time answers both.
  askWho(ws, a, craft, list) {
    if (craft) a.asked = true;
    if (a.ask) {
      if (craft) a.ask.craft = craft;
      return;
    }
    // (asking for the admin's list does not use up a kept name's questions)
    if (!list) a.asks = (a.asks || 0) + 1;
    a.ask = { craft, end: setTimeout(() => this.answer(a, ''), ANSWER_MS) };
    try {
      ws.send('A');
    } catch {
      /* closing */
    }
  }

  async answer(a, text) {
    const q = a.ask;
    if (!q) return;
    a.ask = null;
    clearTimeout(q.end);
    try {
      let b = null;
      try {
        b = JSON.parse(text);
      } catch {
        /* no answer: an older page, or nothing to say */
      }
      let uid = '';
      if (b && typeof b.k === 'string' && b.k.length < 200) {
        const r = await this.env.DB.prepare('SELECT s.uid, a.uid IS NOT NULL AS admin, v.n FROM sessions s LEFT JOIN admins a ON a.uid = s.uid LEFT JOIN saves v ON v.uid = s.uid WHERE s.th = ?1').bind(await digest(b.k)).first();
        if (r) {
          uid = r.uid;
          a.u = r.uid;
          a.okn = r.n || '';
          // the admin: everyone here is told (the badge)
          if (r.admin && !a.adm) {
            a.adm = true;
            this.tell('D' + a.id);
          }
          // (a kept name this account went by before, on a leaderboard)
          const held = a.raw ? str(JSON.parse(a.raw).n, 16) : '';
          if (held && !a.adm && !sameName(held, a.okn) && (await hadName(this.env, uid, held))) a.okn = held;
        }
      }
      const ws = this.socketOf(a);
      if (ws) {
        // the name held back while we asked: out as it is, if it is theirs
        const o = a.raw ? JSON.parse(a.raw) : null;
        if (o && (a.adm || sameName(o.n, a.okn))) {
          a.s = a.raw;
          a.raw = '';
          this.tell('U' + a.id + a.t + '|' + a.s, ws);
        }
        this.keep(ws, a);
      }
      if (!q.craft || a.adm) return;
      // (the admin code, without the admin's account)
      if (b && typeof b.j === 'string' && b.j.length < 200) {
        const j = JSON.parse(b.j);
        if (j && j.act === 'here' && Math.abs(Date.now() - j.t) < 15 * 60000 && (await verify(b.j, b.g))) return;
      }
      await note(this.env, uid || 'guest:' + a.id, [['admin craft online', (q.craft.n || 'Rider') + ' rode ' + q.craft.k + ' in a lobby' + (uid ? '' : ' (not logged in)')]]);
    } catch (e) {
      console.error('watch lobby', e && e.message);
    } finally {
      if (q.done) q.done();
    }
  }

  // For the admin's list of who is on right now (desk.js, which has already
  // checked that it is the admin asking): everyone showing in this room, with
  // the account each page says it is. A page we do not know yet is asked
  // ("A": every page answers with its login, if it has one, and the login is
  // checked); the answer stays with the connection, so it is asked once. A
  // page with no login is a guest, and is asked again now and then in case
  // it has logged in since.
  async whoIsHere() {
    const now = Date.now();
    const waits = [];
    for (const [ws, a] of this.who) {
      if (a.u || a.ask || (a.wt && now - a.wt < WHO_AGAIN)) continue;
      a.wt = now;
      this.askWho(ws, a, null, true);
      if (a.ask) waits.push(new Promise((yes) => (a.ask.done = yes)));
    }
    if (waits.length) await Promise.race([Promise.all(waits), new Promise((yes) => setTimeout(yes, WHO_WAIT))]);
    const rows = [];
    for (const a of this.who.values()) {
      if (!a.s || now - a.t > LOBBY_STALE_MS) continue;
      rows.push({ id: a.id, u: a.u || '', s: a.s, adm: !!a.adm, wait: !a.u && !!a.ask });
    }
    return Response.json({ rows });
  }

  socketOf(a) {
    for (const [ws, x] of this.who) if (x === a) return ws;
    return null;
  }

  webSocketClose(ws) {
    this.drop(ws);
  }

  webSocketError(ws) {
    this.drop(ws);
  }

  drop(ws) {
    const a = this.who.get(ws);
    if (!a) return;
    this.who.delete(ws);
    if (a.s) this.tell('L' + a.id);
  }

  tell(text, except) {
    for (const ws of this.who.keys()) {
      if (ws === except) continue;
      try {
        ws.send(text);
      } catch {
        /* closing: its close event tidies it up */
      }
    }
  }
}
