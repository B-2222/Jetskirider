// Jetski Rider's online backend. See ../../MIGRATION.md and ../README.md.
//
// The game posts JSON as plain text, with the login token inside it: that way
// the browser never has to ask permission first (a "preflight"), which would
// double the number of requests.
import { Room, roomMax } from './room.js';
import { testPage, resetPage, backupPage } from './pages.js';
import { signUp, logIn, logOut, forgot, reset, swap, moveCode, arrive, backup, backupOk, find, resetFor, signed } from './auth.js';
import { me, save } from './saves.js';
import * as boards from './boards.js';
import * as desk from './desk.js';
import { count as countSteps } from './steps.js';
import { Bad, str, over } from './util.js';
export { Room };

// the sites that may use it: the game on Cloudflare Pages and on Vercel (live
// and previews), GitHub Pages, CrazyGames, this computer (testing) and the backend's own pages
const SITES = [
  /^https:\/\/(www\.)?jetski-rider\.com$/,
  /^https:\/\/([a-z0-9-]+\.)?jetskirider\.pages\.dev$/,
  /^https:\/\/jetskirider\.vercel\.app$/,
  /^https:\/\/jetskirider-[a-z0-9-]+-barsa4\.vercel\.app$/,
  /^https:\/\/b-2222\.github\.io$/,
  /^https:\/\/([a-z0-9-]+\.)*crazygames\.(com|[a-z]{2,3}|com?\.[a-z]{2})$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];
const allowed = (origin, url) => !!origin && (origin === url.origin || SITES.some((s) => s.test(origin)));

const SAFE = { 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' };
const html = (body) => new Response(body, { headers: { ...SAFE, 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY' } });

// a report or an idea from a player (no account needed)
const note = (table, a, b) => async (env, o, ip) => {
  if (!/^[a-z0-9]{6,12}$/.test(o.i)) throw new Bad('what?');
  if (await over(env, 'note:' + ip, 60, 3600)) throw new Bad('auth/too-many-requests');
  const vals = [o.i, str(o[a[1]], a[2]), ...(b ? [str(o[b[1]], b[2])] : []), str(o.by, 16) || 'Rider', Date.now()];
  if (!vals[1]) throw new Bad('what?');
  await env.DB.prepare(`INSERT OR IGNORE INTO ${table} (id, ${a[0]}${b ? ', ' + b[0] : ''}, by_name, t) VALUES (${vals.map(() => '?').join(', ')})`).bind(...vals).run();
  return { ok: true };
};

// the admin's anti-cheat desk (desk.js): each request signed with the admin key
const atDesk = (act, fn) => async (env, b) => {
  const { r, o } = await signed(env, b, act);
  return fn(env, r, o);
};

const POST = {
  '/auth/signup': (env, b, ip) => signUp(env, b, ip),
  '/auth/login': (env, b, ip) => logIn(env, b, ip),
  '/auth/logout': (env, b) => logOut(env, b),
  '/auth/forgot': (env, b, ip, ctx, url) => forgot(env, b, ip, ctx, url.origin),
  '/auth/reset': (env, b, ip) => reset(env, b, ip),
  '/auth/swap': (env, b, ip, ctx) => swap(env, b, ip, ctx),
  '/auth/move': (env, b) => moveCode(env, b),
  '/auth/arrive': (env, b, ip) => arrive(env, b, ip),
  '/auth/backup': (env, b, ip, ctx, url) => backup(env, b, ip, url.origin),
  '/auth/backup-ok': (env, b, ip) => backupOk(env, b, ip),
  '/me': (env, b) => me(env, b),
  '/save': (env, b, ip, ctx) => save(env, b, ctx),
  '/score': (env, b, ip, ctx) => boards.post(env, b, ctx),
  '/admin/bans': (env, b) => boards.bans(env, b),
  '/admin/remove': (env, b) => boards.remove(env, b),
  '/admin/ban': (env, b) => boards.ban(env, b),
  '/admin/unban': (env, b) => boards.unban(env, b),
  '/admin/find': (env, b) => find(env, b),
  '/admin/reset': (env, b, ip, ctx, url) => resetFor(env, b, url.origin),
  '/admin/watch': atDesk('watch', desk.list),
  '/admin/online': atDesk('online', desk.online),
  '/admin/fine': atDesk('fine', desk.fine),
  '/admin/power': atDesk('power', desk.power),
  '/admin/look': atDesk('look', desk.look),
  '/admin/take': atDesk('take', desk.take),
  '/admin/back': atDesk('back', desk.back),
  '/report': note('reports', ['who', 'who', 16], ['why', 'why', 12]),
  '/idea': note('ideas', ['idea', 'm', 200]),
  '/step': (env, b) => countSteps(env, b),
  '/rider': async (env, b, ip) => {
    if (await over(env, 'rider:' + ip, 200, 86400)) return { ok: false };
    await env.DB.prepare("INSERT INTO stats (k, v) VALUES ('players', 1) ON CONFLICT (k) DO UPDATE SET v = v + 1").run();
    return { ok: true };
  },
};
const GET = {
  '/ping': async () => ({ ok: true, t: Date.now() }),
  '/top': (env, url) => boards.top(env, url),
  '/riders': async (env) => ({ ok: true, n: (await env.DB.prepare("SELECT v FROM stats WHERE k = 'players'").first('v')) || 0 }),
};

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const path = url.pathname;
    const origin = req.headers.get('origin');
    const from = allowed(origin, url);
    const cors = from ? { 'access-control-allow-origin': origin, vary: 'Origin' } : { vary: 'Origin' };
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...SAFE, ...cors, 'content-type': 'application/json' } });
    const ip = req.headers.get('cf-connecting-ip') || 'local';
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: from ? 204 : 403, headers: from ? { ...cors, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } : {} });
      if (req.method === 'GET') {
        if (path === '/' || path === '/test') return html(testPage());
        if (path === '/reset') return html(resetPage());
        if (path === '/backup') return html(backupPage());
        if (path.startsWith('/room/')) {
          const name = path.slice(6);
          if (req.headers.get('upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
          if (!from) return new Response('not from here', { status: 403 });
          if (!roomMax(name)) return new Response('no such room', { status: 404 });
          return env.ROOM.get(env.ROOM.idFromName(name), { locationHint: 'oc' }).fetch(req);
        }
        if (Object.hasOwn(GET, path)) {
          if (origin && !from) return json({ e: 'not from here' }, 403);
          return json(await GET[path](env, url));
        }
      }
      if (req.method === 'POST' && Object.hasOwn(POST, path)) {
        if (!from) return json({ e: 'not from here' }, 403);
        // (a script hammering away from one address; a whole school fits in this)
        if (env.BRAKE && !(await env.BRAKE.limit({ key: ip })).success) return json({ e: 'auth/too-many-requests' }, 429);
        const text = await req.text();
        if (text.length > 60000) return json({ e: 'too big' }, 413);
        let b;
        try {
          b = JSON.parse(text);
        } catch {
          b = null;
        }
        if (!b || typeof b !== 'object' || Array.isArray(b)) return json({ e: 'what?' }, 400);
        return json(await POST[path](env, b, ip, ctx, url));
      }
      return new Response('Not found', { status: 404, headers: cors });
    } catch (e) {
      if (e instanceof Bad) return json({ e: e.code }, e.status);
      console.error(path, e && e.stack);
      return json({ e: 'server' }, 500);
    }
  },

  // once a day: throw out what has run its course
  async scheduled(ev, env) {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM throttle WHERE until < ?1').bind(now),
      env.DB.prepare('DELETE FROM resets WHERE exp < ?1').bind(now - 86400000),
      env.DB.prepare('DELETE FROM backups WHERE exp < ?1').bind(now),
      env.DB.prepare('DELETE FROM moves WHERE exp < ?1').bind(now),
      env.DB.prepare('DELETE FROM sessions WHERE seen < ?1').bind(now - 365 * 86400000),
      env.DB.prepare('DELETE FROM flags WHERE t < ?1').bind(now - 120 * 86400000),
      env.DB.prepare('DELETE FROM acts WHERE t < ?1').bind(now - 365 * 86400000),
    ]);
  },
};
