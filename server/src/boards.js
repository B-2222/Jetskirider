// The weekly leaderboards (and the all-time MX ones). The server picks the
// week, takes only scores the game can really make, only ever a better one,
// and nothing from a banned account. Everyone can look; posting needs an
// account.
import { BOARDS, MX_BOARDS, SURF_BOARDS, MAP_TRICKS, possible, thisWeek } from '../../src/boards.js';
import { scoreBoard } from '../../src/surfboards.js';
import { cleanWords, reservedName } from '../../src/filter.js';
import { who } from './saves.js';
import { over, str, hadName, Bad } from './util.js';
import { lookScore, note, BIG_TRICK } from './watch.js';
import { act } from './desk.js';

const low = (b) => b.startsWith('race-') || b.startsWith('mx-');
const kind = (k) => (typeof k === 'string' && /^[a-z0-9]{1,12}$/.test(k) ? k : '');
// (the surfboard a surfing score was ridden on: surfboards.js scoreBoard)
const surfKind = (k, c) => {
  let d = null;
  try {
    d = JSON.parse(c || 'null');
  } catch {
    /* no save yet */
  }
  return scoreBoard(k, d && d.cos);
};
const UID = /^[A-Za-z0-9]{6,64}$/;
const KEEP = 8000; // ms a board is remembered for
const seen = new Map();

// the top of a board: [{ u, n, v, k }] (a few spare, the game shows ten)
export async function top(env, url) {
  const b = url.searchParams.get('b');
  const all = url.searchParams.get('all') === '1';
  if (!BOARDS.includes(b) || (all && !MX_BOARDS.includes(b))) throw new Bad('no such board', 404);
  const span = all ? 0 : thisWeek();
  const key = span + '|' + b;
  let c = seen.get(key);
  if (!c || Date.now() - c.at > KEEP) {
    const r = await env.DB.prepare(`SELECT s.uid AS u, s.n, s.v, s.k FROM scores s LEFT JOIN bans x ON x.uid = s.uid WHERE s.span = ?1 AND s.board = ?2 AND x.uid IS NULL ORDER BY s.v ${low(b) ? 'ASC' : 'DESC'}, s.t LIMIT 20`).bind(span, b).all();
    c = { at: Date.now(), rows: r.results.filter((x) => possible(b, x.v)) };
    if (seen.size > 100) seen.clear();
    seen.set(key, c);
  }
  return { ok: true, week: thisWeek(), rows: c.rows };
}

// (for the notes only: their best so far this week, before a big one goes on)
const before = async (env, board, v, uid) => {
  if (board !== 'tricks' || v <= BIG_TRICK) return null;
  return env.DB.prepare('SELECT v FROM scores WHERE span = ?1 AND board = ?2 AND uid = ?3').bind(thisWeek(), board, uid).first('v').catch(() => null);
};
const ridden = (c) => {
  try {
    return JSON.parse(c).rt || 0;
  } catch {
    return undefined;
  }
};
// a score the game cannot make: turned away, and noted if we know who it is
async function refused(env, b) {
  const r = await who(env, b.k).catch(() => null);
  if (r && !r.admin) await note(env, r.uid, [['score refused', str(b.b, 12) + ': ' + Math.round(b.v).toLocaleString('en-US')]]);
}

export async function post(env, b, ctx) {
  const board = b.b, v0 = b.v;
  if (!BOARDS.includes(board) || typeof v0 !== 'number' || !possible(board, v0)) {
    if (BOARDS.includes(board) && typeof v0 === 'number') ctx.waitUntil(refused(env, b));
    throw new Bad('not possible');
  }
  const r = await who(env, b.k);
  if (r.banned) throw new Bad('banned');
  if (await over(env, 'score:' + r.uid, 60, 600)) throw new Bad('auth/too-many-requests');
  const mx = MX_BOARDS.includes(board);
  const p = mx ? 1000 : 100;
  const v = Math.round(v0 * p) / p;
  const n0 = cleanWords(str(b.n, 16).replace(/[<>&"'`]/g, '').trim()) || 'Rider';
  // (a kept name: the admin's own account, or a name this account already went by)
  const n = r.admin || n0 === (r.n || '') || !reservedName(n0) || (await hadName(env, r.uid, n0)) ? n0 : 'Rider';
  const now = Date.now();
  const kd = mx ? kind(b.kind) : SURF_BOARDS.includes(board) ? surfKind(b.kind, r.c) : '';
  // (a trick on a map's own board goes on the all-maps board too, if it beats what is there)
  const mt = MAP_TRICKS.includes(board);
  const st = (span, board = b.b) =>
    env.DB.prepare(`INSERT INTO scores (span, board, uid, n, v, k, t) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT (span, board, uid) DO UPDATE SET n = excluded.n, v = excluded.v, k = excluded.k, t = excluded.t WHERE excluded.v ${low(board) ? '<' : '>'} scores.v`).bind(span, board, r.uid, n, v, kd, now);
  const week = thisWeek();
  const best = r.admin ? null : await before(env, mt ? 'tricks' : board, v, r.uid);
  const res = await env.DB.batch(mx ? [st(week), st(0)] : mt ? [st(week), st(week, 'tricks')] : [st(week)]);
  seen.delete(week + '|' + board);
  seen.delete('0|' + board);
  if (mt) seen.delete(week + '|tricks');
  // (what is worth a note is the all-maps best: a map's board alone never is)
  if (!r.admin && (mt ? res[1].meta.changes > 0 : res[0].meta.changes > 0 || (mx && res[1].meta.changes > 0))) ctx.waitUntil(note(env, r.uid, lookScore(mt ? 'tricks' : board, v, best, ridden(r.c), kd)));
  return { ok: true, week: res[0].meta.changes > 0, all: mx && res[1].meta.changes > 0 };
}

// ------------------------------------------------------------ the admin's
export async function admin(env, b) {
  const r = await who(env, b.k);
  if (!r.admin) throw new Bad('not the admin');
  return r;
}

export async function bans(env, b) {
  await admin(env, b);
  const r = await env.DB.prepare('SELECT uid, n FROM bans ORDER BY t DESC LIMIT 500').all();
  return { ok: true, rows: r.results.map((x) => ({ u: x.uid, n: x.n })) };
}

export async function remove(env, b) {
  await admin(env, b);
  if (!BOARDS.includes(b.b) || (b.all && !MX_BOARDS.includes(b.b)) || !UID.test(b.u)) throw new Bad('what?');
  const span = b.all ? 0 : thisWeek();
  await env.DB.prepare('DELETE FROM scores WHERE span = ?1 AND board = ?2 AND uid = ?3').bind(span, b.b, b.u).run();
  seen.delete(span + '|' + b.b);
  return { ok: true };
}

export async function ban(env, b) {
  const r = await admin(env, b);
  if (!UID.test(b.u) || b.u === r.uid) throw new Bad('what?');
  await env.DB.batch([
    env.DB.prepare('INSERT INTO bans (uid, n, t) VALUES (?1, ?2, ?3) ON CONFLICT (uid) DO UPDATE SET n = excluded.n').bind(b.u, str(b.n, 16) || 'Rider', Date.now()),
    env.DB.prepare('DELETE FROM scores WHERE uid = ?1 AND span IN (0, ?2)').bind(b.u, thisWeek()),
    act(env, r.uid, b.u, 'ban'),
  ]);
  seen.clear();
  return { ok: true };
}

export async function unban(env, b) {
  const r = await admin(env, b);
  const done = await env.DB.prepare('DELETE FROM bans WHERE uid = ?1').bind(String(b.u)).run();
  if (done.meta.changes) await act(env, r.uid, String(b.u), 'unban').run();
  seen.clear();
  return { ok: true };
}
