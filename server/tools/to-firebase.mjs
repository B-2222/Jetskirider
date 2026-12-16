// D1 -> Firebase: for going back, if something breaks after the switch. It
// only reads the database here, and writes files for the Firebase CLI:
//
//   node tools/to-firebase.mjs <backup folder> <out folder> [--only <account id>]
//
// <backup folder> is the last Firebase backup (database.json): only what is
// newer or better than that goes back. Out come:
//   update.json      saves, scores, bans, reports, ideas, the rider count
//   new-users.json   accounts made here, and passwords reset here
// and the two commands that put them in. --only: just that account and its
// save (for a rehearsal). The out folder holds players'
// details: keep it outside the repo. It prints totals only.
import fs from 'node:fs';
import path from 'node:path';
import { query } from './d1.mjs';

const args = process.argv.slice(2);
const local = args.includes('--local');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : '';
if (args.includes('--only') && !/^[A-Za-z0-9]{6,64}$/.test(only)) throw new Error('--only needs an account id');
const [from, to] = args.filter((a) => !a.startsWith('--') && a !== only);
if (!from || !to) throw new Error('usage: node tools/to-firebase.mjs <backup folder> <out folder>');
const old = JSON.parse(fs.readFileSync(path.join(from, 'database.json'), 'utf8'));
fs.mkdirSync(to, { recursive: true });
const q = (s) => query(s, local);
const all = (cols, table, by) => {
  const out = [];
  for (let off = 0, page; (page = q(`SELECT ${cols} FROM ${table} ORDER BY ${by} LIMIT 200 OFFSET ${off}`)).length; off += 200) out.push(...page);
  return out;
};

const up = {}; // path -> value, all in one update
const n = { saves: 0, scores: 0, bans: 0, notes: 0 };
for (const r of all('uid, c, n, t', 'saves', 'uid')) {
  const was = old.accounts && old.accounts[r.uid];
  if (was && was.t >= r.t) continue;
  up['accounts/' + r.uid] = { c: r.c, t: r.t, ...(r.n ? { n: r.n } : {}) };
  n.saves++;
}
for (const r of all('span, board, uid, n, v, k, t', 'scores', 'span, board, uid')) {
  const root = r.span ? 'boards/w' + r.span : 'boardsAll';
  const was = ((((r.span ? (old.boards || {})['w' + r.span] : old.boardsAll) || {})[r.board]) || {})[r.uid];
  if (was && (r.board === 'tricks' ? was.v >= r.v : was.v <= r.v)) continue;
  up[root + '/' + r.board + '/' + r.uid] = { n: r.n, v: r.v, t: r.t, ...(r.k ? { k: r.k } : {}) };
  n.scores++;
}
for (const r of q('SELECT uid, n, t FROM bans')) if (!(old.bans && old.bans[r.uid])) (up['bans/' + r.uid] = { n: r.n, t: r.t }), n.bans++;
const day = (t) => 'd' + new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
for (const r of q("SELECT id, who, why, by_name, t FROM reports WHERE id NOT LIKE 'd________-%'")) (up['reports/' + day(r.t) + '/' + r.id] = { by: r.by_name, who: r.who, why: r.why, t: r.t }), n.notes++;
for (const r of q("SELECT id, idea, by_name, t FROM ideas WHERE id NOT LIKE 'd________-%'")) (up['ideas/' + day(r.t) + '/' + r.id] = { by: r.by_name, m: r.idea, t: r.t }), n.notes++;
up['stats/players'] = Math.max(Number(old.stats && old.stats.players) || 0, (q("SELECT v FROM stats WHERE k = 'players'")[0] || { v: 0 }).v);
if (only) for (const k of Object.keys(up)) if (k !== 'accounts/' + only) delete up[k];
fs.writeFileSync(path.join(to, 'update.json'), JSON.stringify(up));

// fb_off: accounts Firebase does not know, or whose password was reset here.
// (Everybody else still has their password there.)
const users = all('uid, email, hash, salt, made', "users WHERE fb_off = 1 AND algo = 's1'", 'uid').filter((u) => !only || u.uid === only).map((u) => ({ localId: u.uid, email: u.email, passwordHash: u.hash, salt: u.salt, createdAt: String(u.made) }));
fs.writeFileSync(path.join(to, 'new-users.json'), JSON.stringify({ users }));

if (only) console.log('only one account: ' + Object.keys(up).length + ' save');
else console.log(`saves ${n.saves} · scores ${n.scores} · bans ${n.bans} · reports and ideas ${n.notes} · accounts ${users.length}`);
console.log('Put them in with:');
if (users.length) console.log(`  firebase auth:import "${path.join(to, 'new-users.json')}" --project jetskirider-8883e --hash-algo=STANDARD_SCRYPT --mem-cost=16384 --block-size=8 --parallelization=5 --dk-len=64`);
console.log(`  firebase database:update / "${path.join(to, 'update.json')}" --project jetskirider-8883e`);
