// Firebase -> D1. Takes a backup folder (database.json and users.json) and
// puts it all into the database: accounts with their old password hashes,
// saves, leaderboards, bans, reports, ideas and the rider count.
//
//   node tools/import.mjs <backup folder> [--local] [--admin <email>] [--check] [--fresh]
//
// Safe to run again, with a newer backup or the same one: a save only goes in
// if it is newer than the one there and the player has not saved here yet (an
// old tab left open must not undo what they did since), a score only if it is
// better, and a password only while the account has not been used here yet.
// --check: change nothing, only compare the counts and contents.
// --fresh: empty the database first. For the switch itself, so that nothing from
// testing is left in it. It refuses once real players are using it.
// It prints totals only, never anybody's details.
import fs from 'node:fs';
import path from 'node:path';
import { lit, query, runAll } from './d1.mjs';

const args = process.argv.slice(2);
const dir = path.resolve(args[0] || '.');
const local = args.includes('--local');
const adminMail = args.includes('--admin') ? String(args[args.indexOf('--admin') + 1]).toLowerCase() : '';
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const db = read('database.json');
const { users } = read('users.json');
const E = (o) => Object.entries(o || {});

const st = [];
const add = (table, cols, vals, more) => st.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${vals.map(lit).join(', ')}) ${more};`);
for (const u of users) {
  if (!u.email || u.disabled) continue;
  add('users', ['uid', 'email', 'algo', 'hash', 'salt', 'made', 'seen'], [u.localId, u.email.toLowerCase(), u.passwordHash ? 'fb' : null, u.passwordHash, u.salt, Number(u.createdAt) || 0, Number(u.lastSignedInAt) || null], "ON CONFLICT (uid) DO UPDATE SET hash = excluded.hash, salt = excluded.salt, email = excluded.email WHERE users.algo IS NULL OR users.algo = 'fb' ON CONFLICT (email) DO NOTHING");
}
for (const [uid, v] of E(db.accounts)) add('saves', ['uid', 'c', 'n', 't'], [uid, v.c, String(v.n || '').slice(0, 16), Number(v.t) || 0], "ON CONFLICT (uid) DO UPDATE SET c = excluded.c, n = excluded.n, t = excluded.t, rev = saves.rev + 1, w = 'import', m = '{}' WHERE excluded.t > saves.t AND saves.w IN ('', 'import', 'moved')");
const scores = [];
for (const [w, boards] of E(db.boards)) for (const [b, rows] of E(boards)) for (const [uid, v] of E(rows)) scores.push([Number(w.slice(1)), b, uid, v]);
for (const [b, rows] of E(db.boardsAll)) for (const [uid, v] of E(rows)) scores.push([0, b, uid, v]);
for (const [span, b, uid, v] of scores) add('scores', ['span', 'board', 'uid', 'n', 'v', 'k', 't'], [span, b, uid, String(v.n || 'Rider').slice(0, 16), Number(v.v), v.k || '', Number(v.t) || 0], `ON CONFLICT (span, board, uid) DO UPDATE SET n = excluded.n, v = excluded.v, k = excluded.k, t = excluded.t WHERE excluded.v ${b === 'tricks' ? '>' : '<'} scores.v`);
for (const [uid, v] of E(db.bans)) add('bans', ['uid', 'n', 't'], [uid, String(v.n || 'Rider'), Number(v.t) || 0], 'ON CONFLICT (uid) DO NOTHING');
for (const [uid, v] of E(db.admins)) if (v === true) add('admins', ['uid'], [uid], 'ON CONFLICT (uid) DO NOTHING');
const notes = (o) => E(o).flatMap(([day, rows]) => E(rows).map(([id, v]) => [day + '-' + id, v]));
for (const [id, v] of notes(db.reports)) add('reports', ['id', 'who', 'why', 'by_name', 't'], [id, v.who, v.why, v.by, v.t], 'ON CONFLICT (id) DO NOTHING');
for (const [id, v] of notes(db.ideas)) add('ideas', ['id', 'idea', 'by_name', 't'], [id, v.m, v.by, v.t], 'ON CONFLICT (id) DO NOTHING');
const players = Number(db.stats && db.stats.players) || 0;
st.push(`INSERT INTO stats (k, v) VALUES ('players', ${players}) ON CONFLICT (k) DO UPDATE SET v = MAX(v, excluded.v);`);
if (adminMail) {
  if (!users.some((u) => (u.email || '').toLowerCase() === adminMail)) throw new Error('no account with the admin email');
  st.push(`INSERT INTO admins (uid) SELECT uid FROM users WHERE email = ${lit(adminMail)} ON CONFLICT (uid) DO NOTHING;`);
}

if (args.includes('--fresh') && !args.includes('--check')) {
  if (!adminMail) throw new Error('--fresh empties the admin list too: say --admin <email>');
  const busy = query("SELECT COUNT(DISTINCT uid) AS n FROM sessions", local)[0].n;
  if (busy > 5) throw new Error(busy + ' players are logged in here: this is the live database now, so it stays as it is (leave out --fresh)');
  const tables = ['sessions', 'resets', 'backups', 'helped', 'saves', 'scores', 'bans', 'admins', 'reports', 'ideas', 'stats', 'gifts', 'flags', 'throttle', 'wiped', 'users'];
  st.unshift(...tables.map((t) => 'DELETE FROM ' + t + ';'));
  console.log('starting clean');
}
if (!args.includes('--check')) {
  console.log('putting', st.length, 'rows into the', local ? 'local' : 'live', 'D1 database…');
  runAll(st, dir, local);
}

// ------------------------------------------------------------------ check
const q = (s) => query(s, local);
let bad = 0;
const line = (what, want, have) => {
  const ok = have >= want;
  if (!ok) bad++;
  console.log((ok ? (have === want ? 'SAME ' : 'OK   ') : 'SHORT') + ' ' + what.padEnd(26) + ' Firebase ' + String(want).padStart(6) + '   D1 ' + String(have).padStart(6));
};
const n = q("SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM saves) AS saves, (SELECT COUNT(*) FROM scores WHERE span > 0) AS weekly, (SELECT COUNT(*) FROM scores WHERE span = 0) AS alltime, (SELECT COUNT(*) FROM reports) AS reports, (SELECT COUNT(*) FROM ideas) AS ideas, (SELECT COUNT(*) FROM bans) AS bans, (SELECT COUNT(*) FROM admins) AS admins, (SELECT v FROM stats WHERE k = 'players') AS players")[0];
line('accounts', users.filter((u) => u.email && !u.disabled).length, n.users);
line('saves', E(db.accounts).length, n.saves);
line('weekly leaderboard entries', scores.filter((s) => s[0]).length, n.weekly);
line('all-time entries', scores.filter((s) => !s[0]).length, n.alltime);
line('reports', notes(db.reports).length, n.reports);
line('ideas', notes(db.ideas).length, n.ideas);
line('bans', E(db.bans).length, n.bans);
line('riders counted', players, n.players);
console.log('     admins in D1: ' + n.admins);

// every row, not just how many
const have = new Map(q('SELECT uid, email, algo, hash, salt FROM users').map((u) => [u.uid, u]));
let users1 = 0, moved = 0;
for (const u of users) {
  const d = have.get(u.localId);
  if (d && d.email === u.email.toLowerCase() && (d.algo !== 'fb' || (d.hash === u.passwordHash && d.salt === u.salt))) users1++;
  if (d && d.algo === 's1') moved++;
}
const kept = new Map();
for (let off = 0, page; (page = q(`SELECT uid, c, n, t, w FROM saves ORDER BY uid LIMIT 200 OFFSET ${off}`)).length; off += 200) for (const r of page) kept.set(r.uid, r);
let saves1 = 0, newer = 0;
for (const [uid, v] of E(db.accounts)) {
  const d = kept.get(uid);
  if (d && (d.t > v.t || !['', 'import', 'moved'].includes(d.w))) newer++;
  else if (d && d.c === v.c && d.n === String(v.n || '').slice(0, 16)) saves1++;
}
const got = new Map(q('SELECT span, board, uid, v FROM scores').map((r) => [r.span + '|' + r.board + '|' + r.uid, r.v]));
const scores1 = scores.filter(([s, b, u, v]) => got.has(s + '|' + b + '|' + u) && (b === 'tricks' ? got.get(s + '|' + b + '|' + u) >= v.v : got.get(s + '|' + b + '|' + u) <= v.v)).length;
const row = (what, good, of, more = '') => {
  if (good !== of) bad++;
  console.log((good === of ? 'MATCH ' : 'DIFFER') + ' ' + what + ': ' + good + ' of ' + of + more);
};
row('emails and password hashes', users1, users.length, moved ? ' (' + moved + ' already re-hashed here)' : '');
row('saves, word for word', saves1 + newer, E(db.accounts).length, newer ? ' (' + newer + ' saved here since)' : '');
row('scores', scores1, scores.length);
console.log(bad ? bad + ' PROBLEMS' : 'all good');
process.exit(bad ? 1 : 0);
