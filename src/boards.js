// Weekly leaderboards (Firebase): the biggest single trick of the week, the
// fastest lap of each map's buoy race, and the fastest lap of the MX track
// (one board for the bikes, one for the 4WDs). They run Monday to Sunday,
// Perth time. The MX boards have an all-time board too, which never resets.
// You need an account to be on them (the rules only let you write your own
// entry); everyone can read them. The top three this week wear a crown online.
//
// Data: boards/w<week>/<board>/<uid> = { n: name, v: score or time, t }
//       boardsAll/<board>/<uid> = { n, v, k, t } (the MX boards only)
// boards: 'tricks' and each map's 'tricks-<map>' (higher is better),
// 'race-<map>', 'mx-bike' and 'mx-4wd' (lower is better), and surfing's two: 'surf-wave' (the best single wave,
// its score out of 10) and 'surf-barrel' (the longest barrel you came out of,
// in seconds). An MX entry also says what it was ridden on (k: the bike's or
// 4WD's id). One entry each: your best.
//
// Cheats: the database rules only take scores the game can really make (a
// trick up to 500,000, a race lap of 14 s to 6 min, an MX lap of at least
// 40 s on a bike or 45 s in a 4WD and at most 10 min), and nothing from a
// banned account (bans/<uid>). An MX entry can only ever get faster. The
// game hides anything outside that too, so old entries from before the
// rules vanish at once. The game only posts an MX lap that really counted:
// every checkpoint in order, no cutting, no teleports, nothing faster than
// the bike can go, and none of the admin's fun modes (turbo, moon gravity).
// The admin, signed in to an account listed under admins/<uid> in the
// database (set by hand in the Firebase console), can remove entries and
// ban accounts.

import { firebase } from './fbapp.js';
import { dayNow, weekOf } from './daily.js';
import { cleanWords, renamed } from './filter.js';
import { MAP_IDS } from './rooms.js';

export const thisWeek = () => weekOf(dayNow());
const low = (board) => board.startsWith('race-') || board.startsWith('mx-');
export const TRICK_MAX = 500000;
export const RACE_MIN = 14;
export const RACE_MAX = 360;
// The MX track is 918 m round. The quickest scripted laps are about a minute
// on the 450 and 72 s in the desert truck flat out over the jumps; these
// leave room to ride better than the script, but nothing like twice as fast.
export const MX_BOARDS = ['mx-bike', 'mx-4wd'];
export const MX_MIN = { 'mx-bike': 40, 'mx-4wd': 45 };
export const MX_MAX = 600;
// Surfing: a wave is scored out of 10 (src/surfing.js: never more than 9.99).
// The longest one barrel can be is just under 25 s: a tall point break ridden
// from the first second it breaks to the very end of its crest (src/surf.js,
// TUBE_MAX). A long wall's barrels are a section each, under 16 s. So nobody
// can be in one barrel for longer than 26 s; half a second is no barrel.
export const SURF_BOARDS = ['surf-wave', 'surf-barrel'];
export const WAVE_MAX = 10;
export const BARREL_MIN = 0.6, BARREL_MAX = 26;
export const possible = (board, v) => {
  if (!Number.isFinite(v)) return false;
  if (board === 'surf-wave') return v > 0 && v <= WAVE_MAX;
  if (board === 'surf-barrel') return v >= BARREL_MIN && v <= BARREL_MAX;
  if (board.startsWith('mx-')) return v >= (MX_MIN[board] || Infinity) && v <= MX_MAX;
  return low(board) ? v >= RACE_MIN && v <= RACE_MAX : v > 0 && v <= TRICK_MAX;
};
// Every map has two boards of its own: the fastest lap of its buoy race
// ('race-<map>') and the biggest single trick landed there ('tricks-<map>').
// A trick sent for a map's board goes on the all-maps board ('tricks') too,
// if it beats what is there (the server does that: see server/src/boards.js).
export const MAP_TRICKS = MAP_IDS.map((m) => 'tricks-' + m);
export const BOARDS = ['tricks', ...MAP_IDS.map((m) => 'race-' + m), ...MAP_TRICKS, ...MX_BOARDS, ...SURF_BOARDS];
// (what an MX lap was ridden on: a bike's or 4WD's id)
const cleanKind = (k) => (typeof k === 'string' && /^[a-z0-9]{1,12}$/.test(k) ? k : '');

export class Boards {
  constructor(accounts) {
    this.accounts = accounts;
    this.cache = new Map(); // board (+ '|all') -> { at, rows }
    this.mine = new Map(); // my own MX entries (uid|board|week or all) -> v, or null for none
    this.bans = { at: 0, set: new Set(), names: new Map() };
  }

  ok() {
    return this.accounts.state === 'in' && this.accounts.F;
  }

  // this week's board, or (all) the all-time one
  ref(F, board, uid, all) {
    const root = all ? 'boardsAll/' : 'boards/w' + thisWeek() + '/';
    return F.fb.ref(F.db, root + board + (uid ? '/' + uid : ''));
  }

  key(board, all) {
    return all ? board + '|all' : board;
  }

  // post my best if it beats what I have this week
  async submit(board, value, name) {
    if (!this.ok() || !possible(board, value)) return false;
    const F = this.accounts.F;
    try {
      await F.fb.set(this.ref(F, board, this.accounts.user.uid), { n: String(name || 'Rider').slice(0, 16), v: Math.round(value * 100) / 100, t: F.fb.serverTimestamp() });
      this.cache.delete(board);
      return true;
    } catch (e) {
      console.warn('jetski: leaderboard', e);
      return false;
    }
  }

  // An MX lap: onto this week's board and the all-time one, wherever it
  // beats what I have there (the rules turn down anything slower). Which
  // went on: { week, all }
  async submitLap(board, time, name, kind) {
    const out = { week: false, all: false };
    if (!this.ok() || !MX_BOARDS.includes(board) || !possible(board, time)) return out;
    const F = this.accounts.F;
    const { fb } = F;
    const uid = this.accounts.user.uid;
    const v = Math.round(time * 1000) / 1000;
    const entry = { n: String(name || 'Rider').slice(0, 16), v, t: fb.serverTimestamp() };
    const k = cleanKind(kind);
    if (k) entry.k = k;
    for (const all of [false, true]) {
      const ref = this.ref(F, board, uid, all);
      const mk = uid + '|' + board + '|' + (all ? 'all' : thisWeek());
      try {
        // (what I have there: looked up once, then remembered)
        let had = this.mine.get(mk);
        if (had === undefined) {
          const s = (await fb.get(ref)).val();
          had = s && Number.isFinite(s.v) ? s.v : null;
          this.mine.set(mk, had);
        }
        if (had !== null && had <= v) continue;
        await fb.set(ref, entry);
        this.mine.set(mk, v);
        out[all ? 'all' : 'week'] = true;
        this.cache.delete(this.key(board, all));
      } catch (e) {
        this.mine.delete(mk); // (look again next time)
        console.warn('jetski: MX leaderboard', e);
      }
    }
    return out;
  }

  // the top ten: [{ uid, name, v, k, me }] (all: the all-time board)
  async top(board, maxAge = 30000, all = false) {
    const key = this.key(board, all);
    const c = this.cache.get(key);
    if (c && Date.now() - c.at < maxAge) return c.rows;
    const F = this.accounts.F || (this.accounts.state === 'off' ? null : await firebase());
    if (!F) return [];
    const { fb } = F;
    try {
      // (a few more than ten, in case some are cheats to leave out)
      const q = fb.query(this.ref(F, board, null, all), fb.orderByChild('v'), low(board) ? fb.limitToFirst(30) : fb.limitToLast(30));
      const [snap, bans] = await Promise.race([Promise.all([fb.get(q), this.banned(F)]), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 8000))]);
      let rows = [];
      snap.forEach((ch) => {
        const v = ch.val();
        if (!v || !Number.isFinite(v.v) || typeof v.n !== 'string' || !possible(board, v.v) || bans.has(ch.key)) return;
        rows.push({ uid: ch.key, name: renamed(cleanWords(v.n.replace(/[<>&"'`]/g, '').slice(0, 16))), v: v.v, k: cleanKind(v.k) });
      });
      rows.sort((a, b) => (low(board) ? a.v - b.v : b.v - a.v));
      rows = rows.slice(0, 10);
      const me = this.accounts.user && this.accounts.user.uid;
      for (const r of rows) r.me = r.uid === me;
      this.cache.set(key, { at: Date.now(), rows });
      return rows;
    } catch (e) {
      console.warn('jetski: leaderboard read', e);
      return c ? c.rows : [];
    }
  }

  // banned accounts (a Set of uids), read now and then
  async banned(F) {
    const B = this.bans;
    if (Date.now() - B.at < 60000) return B.set;
    try {
      const snap = await F.fb.get(F.fb.ref(F.db, 'bans'));
      const set = new Set();
      const names = new Map();
      snap.forEach((ch) => {
        set.add(ch.key);
        const v = ch.val();
        names.set(ch.key, v && typeof v.n === 'string' ? v.n.replace(/[<>&"'`]/g, '').slice(0, 16) : 'Rider');
      });
      this.bans = { at: Date.now(), set, names };
    } catch {
      B.at = Date.now() - 45000; // try again in a bit
    }
    return this.bans.set;
  }

  // ------------------------------------------------- the admin's account
  // Am I the admin's account? (admins/<my uid> is true in the database)
  async isAdmin() {
    if (!this.ok()) return false;
    const F = this.accounts.F;
    try {
      const snap = await F.fb.get(F.fb.ref(F.db, 'admins/' + this.accounts.user.uid));
      return snap.val() === true;
    } catch {
      return false;
    }
  }

  // take one entry off a board this week (all: off an all-time board)
  async remove(board, uid, all) {
    if (!this.ok() || !BOARDS.includes(board) || (all && !MX_BOARDS.includes(board))) return false;
    const F = this.accounts.F;
    try {
      await F.fb.remove(this.ref(F, board, uid, all));
      this.cache.delete(this.key(board, all));
      return true;
    } catch (e) {
      console.warn('jetski: leaderboard remove', e);
      return false;
    }
  }

  // ban an account from the boards, and take its entries off this week's
  // (and the all-time MX boards)
  async ban(uid, name) {
    if (!this.ok() || !uid || uid === this.accounts.user.uid) return false;
    const F = this.accounts.F;
    try {
      await F.fb.set(F.fb.ref(F.db, 'bans/' + uid), { n: String(name || 'Rider').slice(0, 16), t: F.fb.serverTimestamp() });
    } catch (e) {
      console.warn('jetski: ban', e);
      return false;
    }
    this.bans.set.add(uid);
    await Promise.all([...BOARDS.map((b) => this.remove(b, uid)), ...MX_BOARDS.map((b) => this.remove(b, uid, true))]);
    return true;
  }

  async unban(uid) {
    if (!this.ok() || !uid) return false;
    const F = this.accounts.F;
    try {
      await F.fb.remove(F.fb.ref(F.db, 'bans/' + uid));
      this.bans.set.delete(uid);
      this.bans.at = 0;
      this.cache.clear();
      return true;
    } catch (e) {
      console.warn('jetski: unban', e);
      return false;
    }
  }

  // banned accounts, for the admin's list: [{ uid, name }]
  async bannedList() {
    const F = this.accounts.F || (await firebase());
    if (!F) return [];
    this.bans.at = 0;
    const set = await this.banned(F);
    return [...set].map((uid) => ({ uid, name: (this.bans.names && this.bans.names.get(uid)) || 'Rider' }));
  }

  // everyone on this week's boards (for the admin's list): [{ uid, name, board, v }]
  // (the all-time MX boards stay off it: the panel removes by board and
  // week. A ban clears them too; one entry alone, in the Firebase console.)
  async everyone() {
    const out = [];
    for (const b of BOARDS) for (const r of await this.top(b, 0)) out.push({ ...r, board: b });
    return out;
  }

  // my best rank (1..3) on these boards, for a crown; 0 if none
  async crown(boards) {
    if (!this.ok()) return 0;
    let best = 0;
    for (const b of boards) {
      const rows = await this.top(b, 60000);
      const i = rows.findIndex((r) => r.me);
      if (i >= 0 && i < 3 && (!best || i + 1 < best)) best = i + 1;
    }
    return best;
  }
}
