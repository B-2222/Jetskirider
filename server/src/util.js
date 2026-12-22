// Small shared pieces: hashes, tokens, answers, and counting tries.
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export const token = (n = 43) => {
  let s = '';
  while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(64))) if (b < 248 && s.length < n) s += ABC[b % 62];
  return s;
};

// what is stored in place of a token, an address or an email
export async function digest(s) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jetski/' + s)));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}

// enough of an email to know it by: b•••@gmail.com
export const mask = (e) => (e ? String(e).replace(/^(.)[^@]*/, '$1•••') : '');

export class Bad extends Error {
  constructor(code, status = 200) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const str = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').slice(0, max);

// how many times k has happened in this window. add: count one more now.
// true: over the limit
export async function over(env, k, limit, secs, add = true) {
  const now = Date.now();
  const key = k.split(':')[0] + ':' + (await digest(k)).slice(0, 32);
  const row = add
    ? await env.DB.prepare('INSERT INTO throttle (k, n, until) VALUES (?1, 1, ?2) ON CONFLICT (k) DO UPDATE SET n = CASE WHEN until < ?3 THEN 1 ELSE n + 1 END, until = CASE WHEN until < ?3 THEN ?2 ELSE until END RETURNING n').bind(key, now + secs * 1000, now).first()
    : await env.DB.prepare('SELECT n FROM throttle WHERE k = ?1 AND until >= ?2').bind(key, now).first();
  return !!row && (add ? row.n > limit : row.n >= limit);
}
// Has this account gone by this name before: as its saved name, or on a
// leaderboard? (Accounts that had a kept name before names were kept, the
// admin's or one dressed up as staff, keep using it: src/filter.js)
export async function hadName(env, uid, n) {
  const k = String(n || '').trim().toLowerCase();
  if (!uid || !k) return false;
  return !!(await env.DB.prepare('SELECT 1 AS y FROM saves WHERE uid = ?1 AND lower(trim(n)) = ?2 UNION ALL SELECT 1 FROM scores WHERE uid = ?1 AND lower(trim(n)) = ?2 LIMIT 1').bind(uid, k).first());
}
export const forget = async (env, k) => env.DB.prepare('DELETE FROM throttle WHERE k = ?1').bind(k.split(':')[0] + ':' + (await digest(k)).slice(0, 32)).run();
