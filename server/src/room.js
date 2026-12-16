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
//   server: H{id,t,peers:[[id, age in ms, presence JSON]]}   on joining
//           U<id><server ms>|<presence JSON>                 an update
//           L<id>        a rider left
//           T<ms>|<server ms>
//
// A rider's id is a hash of a secret their page made up, so the same page has
// the same id in every room and nobody else can use it.
import { DurableObject } from 'cloudflare:workers';

export const ROOM_MAX = { lobby: 1000, 'lobby-1': 32, 'lobby-2': 32, 'lobby-3': 8, 'lobby-4': 8, 'lobby-5': 8, test: 100 };
const MAX_S = 1200; // characters (the game stops at 1100)
const STALE_MS = 8000; // a rider who has said nothing for this long does not hold a place
const LOBBY_STALE_MS = 45000; // the room everyone is in: they check in every 15 s
const DEAD_MS = 150000; // not even a ping: the connection is gone
const FULL = 4001, REPLACED = 4002, BUSY = 4003;

export async function peerId(secret) {
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(secret)) return null;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jetski-peer/' + secret)));
  return Array.from(h.slice(0, 12), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'q'));
    // socket -> { id, t: when they last sent, s: their presence, j: joined, g: the general room }
    this.who = new Map();
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a) this.who.set(ws, a);
    }
  }

  async fetch(req) {
    const url = new URL(req.url);
    const name = url.pathname.split('/').pop();
    const max = ROOM_MAX[name];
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
    for (const a of this.who.values()) if (a !== me && a.s && now - a.t < stale) peers.push([a.id, now - a.t, a.s]);
    server.send('H' + JSON.stringify({ id, t: now, peers }));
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
    if (msg[0] !== '{' || msg.length > MAX_S) return;
    try {
      JSON.parse(msg);
    } catch {
      return;
    }
    a.s = msg;
    a.t = now;
    ws.serializeAttachment({ id: a.id, t: now, s: msg, j: a.j, g: a.g });
    this.tell('U' + a.id + now + '|' + msg, ws);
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
