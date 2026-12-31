// The admin's anti-cheat desk: the list of notes, a look at one player, and
// taking an item off (or putting it back). Every request is signed with the
// key the admin code unlocks (signed() in auth.js). Nothing here happens by
// itself, and no admin's account can be touched.
import { Career, START_SKI } from '../../src/career.js';
import { SKIS, trimxBase } from '../../src/specs.js';
import { itemOf } from '../../src/cosmetics.js';
import { read } from './save-rules.js';
import { watching } from './watch.js';
import { Bad, str, token } from './util.js';

const json = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};
// what the server has already stopped or put right by itself (save-rules.js, boards.js)
const FIXED = new Set(['earned', 'unpaid', 'cash', 'crates', 'elite', 'track', 'score refused']);
export const act = (env, by, uid, what, name = '', undo = null) =>
  env.DB.prepare('INSERT INTO acts (id, t, by_uid, uid, act, what, undo) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(token(12), Date.now(), by, uid, what, name, undo);

const player = async (env, uid) => {
  const u = await env.DB.prepare(
    `SELECT v.uid, v.c, v.n, v.t, v.rev, v.m, a.uid IS NOT NULL AS admin, b.uid IS NOT NULL AS banned
     FROM saves v LEFT JOIN admins a ON a.uid = v.uid LEFT JOIN bans b ON b.uid = v.uid WHERE v.uid = ?1`
  ).bind(String(uid)).first();
  if (!u) throw new Bad('what?');
  return u;
};

export async function list(env) {
  const [notes, acts] = await env.DB.batch([
    env.DB.prepare(
      `SELECT f.uid AS u, f.day, f.why, f.note, f.times, f.t, v.n, v.uid IS NOT NULL AS acct, b.uid IS NOT NULL AS banned
       FROM flags f LEFT JOIN saves v ON v.uid = f.uid LEFT JOIN bans b ON b.uid = f.uid LEFT JOIN admins a ON a.uid = f.uid
       WHERE f.ok = 0 AND a.uid IS NULL ORDER BY f.t DESC LIMIT 200`
    ),
    env.DB.prepare('SELECT x.id, x.t, x.uid AS u, x.act, x.what, x.undo IS NOT NULL AS undo, v.n FROM acts x LEFT JOIN saves v ON v.uid = x.uid ORDER BY x.t DESC LIMIT 20'),
  ]);
  return { ok: true, on: await watching(env, true), rows: notes.results.map((r) => ({ ...r, fixed: FIXED.has(r.why) || r.note.endsWith('(taken out)') })), acts: acts.results };
}

// "that one is fine" (or, with back, not after all)
export async function fine(env, by, o) {
  await env.DB.prepare('UPDATE flags SET ok = ?4 WHERE uid = ?1 AND day = ?2 AND why = ?3').bind(String(o.u), o.day | 0, String(o.why), o.back ? 0 : 1).run();
  return { ok: true };
}

export async function power(env, by, o) {
  await env.DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('watch', ?1)").bind(o.on ? 'on' : 'off').run();
  return { ok: true, on: await watching(env, true) };
}

export async function look(env, by, o) {
  const u = await player(env, o.u);
  const raw = json(u.c) || {}, d = read(raw);
  const craft = (Array.isArray(raw.owned) ? raw.owned : []).map((id) => {
    const s = SKIS.find((x) => x.id === id);
    return { id, name: s ? s.name : String(id).slice(0, 24), price: (s && s.price) || 0, admin: !!(s && s.admin), keep: id === START_SKI };
  });
  const style = (Array.isArray(raw.cos) ? raw.cos : []).filter((k) => typeof k === 'string').map((k) => {
    const it = itemOf(...k.split(':'));
    return { id: k, name: it ? it.name : k.slice(0, 24), price: (it && it.price) || 0, admin: !!(it && it.admin) };
  });
  const notes = await env.DB.prepare('SELECT day, why, note, times, t, ok FROM flags WHERE uid = ?1 ORDER BY t DESC LIMIT 30').bind(u.uid).all();
  return {
    ok: true, u: u.uid, n: u.n, t: u.t, admin: !!u.admin, banned: !!u.banned,
    lv: d.lv, pr: d.pr, cash: d.cash, earned: d.earned, spent: d.spent, gifts: (d.src.g || 0) + (d.src.a || 0), rt: d.rt, tamp: d.tamp, crates: d.crates + d.elite,
    craft, style, notes: notes.results,
  };
}

// Who is on right now: everyone with the game open, by the name they ride
// under, with where they are and, for a logged-in player, their numbers from
// their save (level, cash, what they have earned and spent, hours ridden,
// craft and style items owned). Game names and game numbers only: no emails
// and nothing else from the account. A page that is not logged in is a
// guest: it is in the list, marked, with no numbers (a guest's save lives in
// their own browser, the server never sees it).
export async function online(env) {
  const r = await env.ROOM.get(env.ROOM.idFromName('lobby'), { locationHint: 'oc' }).fetch('https://room/who', { method: 'POST' });
  const here = ((await r.json()).rows || []).slice(0, 1200);
  const uids = [...new Set(here.map((x) => x.u).filter(Boolean))];
  const saves = new Map();
  for (let i = 0; i < uids.length; i += 50) {
    const part = uids.slice(i, i + 50);
    const got = await env.DB.prepare(
      `SELECT v.uid, v.n, v.c, a.uid IS NOT NULL AS admin, b.uid IS NOT NULL AS banned
       FROM saves v LEFT JOIN admins a ON a.uid = v.uid LEFT JOIN bans b ON b.uid = v.uid WHERE v.uid IN (${part.map(() => '?').join(', ')})`
    ).bind(...part).all();
    for (const x of got.results) saves.set(x.uid, x);
  }
  const rows = here.map((x) => {
    const p = json(x.s) || {};
    const row = { id: x.id, n: str(p.n, 16) || 'Rider', lobby: str(p.lobby, 16), map: str(p.mp, 10), guest: !x.u, wait: !!x.wait, admin: !!x.adm };
    const v = x.u && saves.get(x.u);
    if (!v) return row;
    const raw = json(v.c) || {}, d = read(raw);
    return {
      ...row, u: v.uid, acct: v.n || '', admin: !!v.admin || row.admin, banned: !!v.banned,
      lv: d.lv, pr: d.pr, cash: d.cash, earned: d.earned, spent: d.spent, rt: d.rt, crates: d.crates + d.elite,
      craft: Array.isArray(raw.owned) ? raw.owned.length : 0, style: Array.isArray(raw.cos) ? raw.cos.length : 0,
    };
  });
  return { ok: true, t: Date.now(), rows };
}

// change one save, however many times it is saved while we do
async function change(env, uid, fn) {
  for (let i = 0; i < 4; i++) {
    const u = await player(env, uid);
    if (u.admin) throw new Bad('what?');
    const d = read(json(u.c)), m = json(u.m) || {};
    const extra = fn(d, m);
    const done = await env.DB.prepare('UPDATE saves SET c = ?2, m = ?3, rev = rev + 1 WHERE uid = ?1 AND rev = ?4').bind(u.uid, Career.pack(d), JSON.stringify(m), u.rev).run();
    if (done.meta.changes) return extra;
  }
  throw new Bad('busy', 503);
}

// o: { u, kind: 'craft' | 'style', id }. No refund: their cash stays as it is.
// Their game may still have the item, so it is also left out of the next save
// it sends (m.tk, see dropTaken), which hands the game the right one back.
export async function take(env, by, o) {
  const craft = o.kind === 'craft', id = str(o.id, 60), key = craft ? 'owned' : 'cos';
  if (craft && id === START_SKI) throw new Bad('what?');
  const undo = await change(env, o.u, (d, m) => {
    if (!d[key].includes(id)) throw new Bad('not theirs');
    const back = { key, id };
    d[key] = d[key].filter((x) => x !== id);
    if (craft && d.trimx[id]) {
      back.trimx = d.trimx[id];
      delete d.trimx[id];
    }
    if (!craft) {
      const [kind, it] = id.split(':');
      if (d.eq[kind] === it) delete d.eq[kind];
    }
    m.tk = [...new Set([...(Array.isArray(m.tk) ? m.tk : []), key + '|' + id])].slice(-40);
    return back;
  });
  const s = craft ? SKIS.find((x) => x.id === id) : itemOf(...id.split(':'));
  await act(env, by.uid, String(o.u), 'take', s ? s.name : id, JSON.stringify(undo)).run();
  return { ok: true };
}

export async function back(env, by, o) {
  const a = await env.DB.prepare("SELECT uid, what, undo FROM acts WHERE id = ?1 AND act = 'take'").bind(String(o.id)).first();
  const was = a && json(a.undo);
  if (!was) throw new Bad('what?');
  await change(env, a.uid, (d, m) => {
    if (!d[was.key].includes(was.id)) d[was.key].push(was.id);
    const s = SKIS.find((x) => x.id === was.id);
    if (was.trimx && was.trimx > (s ? trimxBase(s) : 0)) d.trimx[was.id] = Math.max(was.trimx, d.trimx[was.id] || 0);
    if (Array.isArray(m.tk)) m.tk = m.tk.filter((x) => x !== was.key + '|' + was.id);
  });
  await env.DB.batch([env.DB.prepare('UPDATE acts SET undo = NULL WHERE id = ?1').bind(String(o.id)), act(env, by.uid, a.uid, 'back', a.what)]);
  return { ok: true };
}

// the items an admin took off, still in the save a player's game just sent:
// out they come, once. True if there were any
export function dropTaken(raw, tk) {
  if (!Array.isArray(tk)) return false;
  let any = false;
  for (const x of tk) {
    const i = String(x).indexOf('|'), key = x.slice(0, i), id = x.slice(i + 1);
    if ((key !== 'owned' && key !== 'cos') || !Array.isArray(raw[key]) || !raw[key].includes(id)) continue;
    raw[key] = raw[key].filter((y) => y !== id);
    if (key === 'owned' && raw.trimx && typeof raw.trimx === 'object') delete raw.trimx[id];
    if (key === 'cos' && raw.eq && typeof raw.eq === 'object') {
      const [kind, it] = id.split(':');
      if (raw.eq[kind] === it) delete raw.eq[kind];
    }
    any = true;
  }
  return any;
}
