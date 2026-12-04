// Weekly leaderboards (Firebase): the biggest single trick of the week and
// the fastest lap of each map's buoy race. They run Monday to Sunday, Perth
// time. You need an account to be on them (the rules only let you write your
// own entry); everyone can read them. The top three wear a crown online.
//
// Data: boards/w<week>/<board>/<uid> = { n: name, v: score or time, t }
// boards: 'tricks' (higher is better), 'race-<map>' (lower is better)
//
// Cheats: the database rules only take scores the game can really make (a
// trick up to 500,000, a lap of 14 s to 6 min), and nothing from a banned
// account (bans/<uid>). The game hides anything outside that too, so old
// entries from before the rules vanish at once. The admin, signed in to an
// account listed under admins/<uid> in the database (set by hand in the
// Firebase console), can remove entries and ban accounts.

import { firebase } from './fbapp.js';
import { dayNow, weekOf } from './daily.js';
import { cleanWords, renamed } from './filter.js';

export const thisWeek = () => weekOf(dayNow());
const low = (board) => board.startsWith('race-');
export const TRICK_MAX = 500000;
export const RACE_MIN = 14;
export const RACE_MAX = 360;
const possible = (board, v) => (low(board) ? v >= RACE_MIN && v <= RACE_MAX : v > 0 && v <= TRICK_MAX);
export const BOARDS = ['tricks', 'race-bay', 'race-reef', 'race-lake', 'race-storm', 'race-gorge', 'race-beach', 'race-harbour'];

export class Boards {
  constructor(accounts) {
    this.accounts = accounts;
    this.cache = new Map(); // board -> { at, rows }
    this.bans = { at: 0, set: new Set(), names: new Map() };
  }

  ok() {
    return this.accounts.state === 'in' && this.accounts.F;
  }

  ref(F, board, uid) {
    return F.fb.ref(F.db, 'boards/w' + thisWeek() + '/' + board + (uid ? '/' + uid : ''));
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

  // the top ten: [{ uid, name, v, me }]
  async top(board, maxAge = 30000) {
    const c = this.cache.get(board);
    if (c && Date.now() - c.at < maxAge) return c.rows;
    const F = this.accounts.F || (this.accounts.state === 'off' ? null : await firebase());
    if (!F) return [];
    const { fb } = F;
    try {
      // (a few more than ten, in case some are cheats to leave out)
      const q = fb.query(this.ref(F, board), fb.orderByChild('v'), low(board) ? fb.limitToFirst(30) : fb.limitToLast(30));
      const [snap, bans] = await Promise.race([Promise.all([fb.get(q), this.banned(F)]), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 8000))]);
      let rows = [];
      snap.forEach((ch) => {
        const v = ch.val();
        if (!v || !Number.isFinite(v.v) || typeof v.n !== 'string' || !possible(board, v.v) || bans.has(ch.key)) return;
        rows.push({ uid: ch.key, name: renamed(cleanWords(v.n.replace(/[<>&"'`]/g, '').slice(0, 16))), v: v.v });
      });
      rows.sort((a, b) => (low(board) ? a.v - b.v : b.v - a.v));
      rows = rows.slice(0, 10);
      const me = this.accounts.user && this.accounts.user.uid;
      for (const r of rows) r.me = r.uid === me;
      this.cache.set(board, { at: Date.now(), rows });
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

  // take one entry off a board this week
  async remove(board, uid) {
    if (!this.ok() || !BOARDS.includes(board)) return false;
    const F = this.accounts.F;
    try {
      await F.fb.remove(this.ref(F, board, uid));
      this.cache.delete(board);
      return true;
    } catch (e) {
      console.warn('jetski: leaderboard remove', e);
      return false;
    }
  }

  // ban an account from the boards, and take its entries off this week's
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
    await Promise.all(BOARDS.map((b) => this.remove(b, uid)));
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
