// The leaderboards on our own server (server/src/boards.js): the same class as
// boards.js, which explains them, without Firebase. The server picks the
// week, turns down scores the game cannot make and anything slower or lower
// than what you have, and keeps banned accounts off.

import { Boards, BOARDS, MX_BOARDS, possible, thisWeek } from './boards.js';
import { ask } from './backend.js';
import { cleanWords, renamed } from './filter.js';

const low = (board) => board.startsWith('race-') || board.startsWith('mx-');
const plain = (n) => String(n || 'Rider').replace(/[<>&"'`]/g, '').slice(0, 16);

export class CloudBoards extends Boards {
  ok() {
    return this.accounts.state === 'in';
  }

  // (kind: for a surfing score, the surfboard it was ridden on)
  async submit(board, value, name, kind) {
    if (!this.ok() || !possible(board, value)) return false;
    try {
      await ask('/score', { k: this.accounts.k, b: board, v: value, n: name || 'Rider', ...(kind ? { kind } : {}) });
      this.cache.delete(board);
      return true;
    } catch (e) {
      console.warn('jetski: leaderboard', e.code || e);
      return false;
    }
  }

  // Which boards it went on: { week, all }
  async submitLap(board, time, name, kind) {
    const out = { week: false, all: false };
    if (!this.ok() || !MX_BOARDS.includes(board) || !possible(board, time)) return out;
    // (nothing to ask when I already have better on both)
    const mk = this.accounts.user.uid + '|' + board + '|' + thisWeek();
    const had = this.mine.get(mk);
    if (had !== undefined && had <= time) return out;
    try {
      const r = await ask('/score', { k: this.accounts.k, b: board, v: time, n: name || 'Rider', kind });
      this.mine.set(mk, time);
      out.week = !!r.week;
      out.all = !!r.all;
      this.cache.delete(this.key(board, false));
      this.cache.delete(this.key(board, true));
    } catch (e) {
      console.warn('jetski: MX leaderboard', e.code || e);
    }
    return out;
  }

  async top(board, maxAge = 30000, all = false) {
    const key = this.key(board, all);
    const c = this.cache.get(key);
    if (c && Date.now() - c.at < maxAge) return c.rows;
    if (this.accounts.state === 'off') return [];
    try {
      const r = await ask('/top?b=' + board + (all ? '&all=1' : ''), undefined, { ms: 8000 });
      const me = this.accounts.user && this.accounts.user.uid;
      const rows = r.rows
        .filter((x) => possible(board, x.v) && !this.bans.set.has(x.u))
        .sort((a, b) => (low(board) ? a.v - b.v : b.v - a.v))
        .slice(0, 10)
        .map((x) => ({ uid: x.u, name: renamed(cleanWords(plain(x.n))), v: x.v, k: typeof x.k === 'string' ? x.k : '', me: x.u === me }));
      this.cache.set(key, { at: Date.now(), rows });
      return rows;
    } catch (e) {
      console.warn('jetski: leaderboard read', e.code || e);
      return c ? c.rows : [];
    }
  }

  // ------------------------------------------------- the admin's account
  async isAdmin() {
    return this.ok() && this.accounts.admin;
  }

  async act(what, o) {
    if (!this.ok()) return false;
    try {
      await ask('/admin/' + what, { k: this.accounts.k, ...o });
      return true;
    } catch (e) {
      console.warn('jetski: ' + what, e.code || e);
      return false;
    }
  }

  async remove(board, uid, all) {
    if (!BOARDS.includes(board) || (all && !MX_BOARDS.includes(board)) || !(await this.act('remove', { b: board, u: uid, all: !!all }))) return false;
    this.cache.delete(this.key(board, all));
    return true;
  }

  async ban(uid, name) {
    if (!uid || !(await this.act('ban', { u: uid, n: String(name || 'Rider').slice(0, 16) }))) return false;
    this.bans.set.add(uid);
    this.cache.clear();
    return true;
  }

  async unban(uid) {
    if (!uid || !(await this.act('unban', { u: uid }))) return false;
    this.bans.set.delete(uid);
    this.cache.clear();
    return true;
  }

  async bannedList() {
    if (!this.ok()) return [];
    try {
      const r = await ask('/admin/bans', { k: this.accounts.k });
      this.bans.set = new Set(r.rows.map((x) => x.u));
      return r.rows.map((x) => ({ uid: x.u, name: plain(x.n) }));
    } catch {
      return [];
    }
  }
}
