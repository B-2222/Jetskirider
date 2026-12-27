// Your save: loading it and keeping it, through the checks in save-rules.js.
import { Career } from '../../src/career.js';
import { verify } from '../../src/world.js';
import { dayNow } from '../../src/daily.js';
import { judge, read, notesFor } from './save-rules.js';
import { peerId } from './room.js';
import { digest, mask, str, hadName, Bad } from './util.js';
import { isSchool } from '../../src/school.js';
import { reservedName } from '../../src/filter.js';
import { lookSave, note } from './watch.js';
import { dropTaken } from './desk.js';

const MAX_C = 20000;
const json = (s) => {
  try {
    const o = JSON.parse(s);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  } catch {
    return null;
  }
};

// who is asking, with their save beside it
export async function who(env, k) {
  if (typeof k !== 'string' || k.length < 20 || k.length > 100) throw new Bad('login');
  const th = await digest(k);
  const r = await env.DB.prepare(
    `SELECT s.uid, s.seen, u.email, u.backup, v.c, v.n, v.t, v.rev, v.w, v.m, a.uid IS NOT NULL AS admin, b.uid IS NOT NULL AS banned
     FROM sessions s JOIN users u ON u.uid = s.uid LEFT JOIN saves v ON v.uid = s.uid LEFT JOIN admins a ON a.uid = s.uid LEFT JOIN bans b ON b.uid = s.uid
     WHERE s.th = ?1`
  ).bind(th).first();
  if (!r) throw new Bad('login');
  r.th = th;
  return r;
}

export async function me(env, b) {
  const r = await who(env, b.k);
  if (Date.now() - r.seen > 86400000) await env.DB.prepare('UPDATE sessions SET seen = ?2 WHERE th = ?1').bind(r.th, Date.now()).run();
  // (a backup email still to be confirmed: only schools' players are asked for one)
  const w = isSchool(r.email) ? await env.DB.prepare('SELECT email FROM backups WHERE uid = ?1 AND exp > ?2').bind(r.uid, Date.now()).first('email') : '';
  return { ok: true, uid: r.uid, email: r.email, backup: mask(r.backup), wait: mask(w), admin: !!r.admin, c: r.c || null, n: r.n || '', rev: r.rev || 0 };
}

// the admin's signed gifts that came with a save: worth their money once, and
// only to the rider they were made out to
async function readGifts(env, uid, list) {
  const out = { cash: 0, xp: 0, use: [] };
  if (!Array.isArray(list)) return out;
  for (const g of list.slice(0, 10)) {
    if (!g || typeof g.j !== 'string' || typeof g.g !== 'string' || g.j.length > 300) continue;
    const o = json(g.j);
    if (!o || !Number.isFinite(o.a) || o.a <= 0 || o.a > 1e6 || (o.k && o.k !== 'xp')) continue;
    if (o.to !== (await peerId(g.p)) || !(await verify(g.j, g.g))) continue;
    const id = await digest('gift/' + g.j);
    if (out.use.some((u) => u.id === id) || (await env.DB.prepare('SELECT 1 FROM gifts WHERE i = ?1').bind(id).first())) continue;
    out.use.push({ id, a: Math.round(o.a) });
    out[o.k === 'xp' ? 'xp' : 'cash'] += Math.round(o.a);
  }
  return out;
}

export async function save(env, b, ctx) {
  if (typeof b.c !== 'string' || b.c.length > MAX_C) throw new Bad('too big');
  const raw = json(b.c);
  if (!raw) throw new Bad('not a save');
  const page = str(b.w, 16);
  let took = false;
  for (let tries = 0; tries < 3; tries++) {
    const r = await who(env, b.k);
    const now = Date.now();
    let n = str(b.n, 16) || r.n || '';
    // a kept name (the admin's, or one dressed up as staff) is only taken on
    // by the admin's account; an account that already went by it keeps it
    if (!r.admin && n !== (r.n || '') && reservedName(n) && !(await hadName(env, r.uid, n))) n = r.n || '';
    const old = r.c ? json(r.c) : null;
    const st = [];
    let c, m, fix = false, flags = [], seen = [];
    if (r.admin) {
      // (the admin's account is not held to the rules)
      c = b.c;
      m = r.m || '{}';
    } else {
      const P = old && read(old);
      const M0 = json(r.m || '');
      const M = P && (M0 && Number.isFinite(M0.bank) ? M0 : notesFor(P, r.t || now));
      const gifts = await readGifts(env, r.uid, b.gifts);
      // (an item the admin took off, that their game still had)
      if (M0 && M0.tk && dropTaken(raw, M0.tk)) took = true;
      const v = judge(P, M, raw, now, gifts);
      // it does not follow on from what is here (another device is ahead):
      // the game carries on from this one instead
      if (v.stale) return { ok: false, stale: true, c: r.c, n: r.n, rev: r.rev };
      fix = v.changed || took;
      delete v.notes.tk;
      // (quiet: kept as the server has it, without sending it back)
      c = fix || v.quiet ? Career.pack(v.d) : b.c;
      flags = v.flags;
      // (notes only: nothing below depends on it)
      seen = lookSave({ P, raw, N: v.d, was: M0, m: v.notes, now, giftXp: gifts.xp, had: flags.map((f) => f[0]) });
      m = JSON.stringify(v.notes);
      for (const g of gifts.use) st.push(env.DB.prepare('INSERT OR IGNORE INTO gifts (i, uid, a, t) VALUES (?1, ?2, ?3, ?4)').bind(g.id, r.uid, g.a, now));
      // started again (the admin's reset): keep what was there, just in case
      if (P && P.earned > 0 && v.d.earned === 0) st.push(env.DB.prepare('INSERT INTO wiped (uid, t, c) VALUES (?1, ?2, ?3)').bind(r.uid, now, r.c));
    }
    const w = r.rev
      ? env.DB.prepare('UPDATE saves SET c = ?2, n = ?3, t = ?4, rev = rev + 1, w = ?5, m = ?6 WHERE uid = ?1 AND rev = ?7').bind(r.uid, c, n, now, page, m, r.rev)
      : env.DB.prepare('INSERT INTO saves (uid, c, n, t, rev, w, m) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6) ON CONFLICT (uid) DO NOTHING').bind(r.uid, c, n, now, page, m);
    const done = await w.run();
    if (!done.meta.changes) continue; // saved from two places at once: look again
    for (const [why, note] of flags) st.push(env.DB.prepare('INSERT INTO flags (uid, day, why, note, t) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (uid, day, why) DO UPDATE SET times = times + 1, note = excluded.note, t = excluded.t').bind(r.uid, dayNow(), why, note.slice(0, 200), now));
    if (st.length) ctx.waitUntil(env.DB.batch(st).catch((e) => console.error('save extras', e && e.message)));
    if (seen.length) ctx.waitUntil(note(env, r.uid, seen));
    return { ok: true, rev: r.rev ? r.rev + 1 : 1, ...(fix ? { c } : {}) };
  }
  throw new Bad('busy', 503);
}
