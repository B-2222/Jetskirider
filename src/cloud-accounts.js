// Accounts on our own server (server/): the same as accounts.js, which this
// builds on, without Firebase. Your save is kept on this device as you play
// and uploaded a moment later; if the server cannot be reached you play on
// the copy here, and it goes up when the server is back.
//
// The server checks every save (server/src/save-rules.js). When it changes
// something, or another device is further ahead, it sends back the save to
// carry on from.

import { Accounts } from './accounts.js';
import { ask } from './backend.js';
import { FIREBASE_CONFIG } from './firebase-config.js';
import { roomSecret } from './cloudroom.js';
import { GUEST_KEY, Career } from './career.js';
import { kv } from './storage.js';
import { CG } from './crazy.js';

const LOGIN = 'jetski-rider-login'; // { k: the token, uid, email }
const UNSENT = 'jetski-rider-unsent-'; // + uid: this device has progress the server has not
const GIFTS = 'jetski-rider-gifts'; // the admin's signed gifts not uploaded yet
const SAVE_DELAY = 2500; // ms after the last change before uploading
const SAVE_GAP = 8000; // and at most this often
const RETRY = 20000;
const page = Math.random().toString(36).slice(2, 10);

const get = (k) => {
  try {
    return kv.getItem(k);
  } catch {
    return null;
  }
};
const put = (k, v) => {
  try {
    if (v === null) kv.removeItem(k);
    else kv.setItem(k, v);
  } catch {
    /* no storage: logged in for this visit */
  }
};
const parse = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const offline = (e) => !e || e.code === 'auth/network-request-failed' || e.code === 'server' || e.code === 'later' || e.code === 'busy';

// is a the same play-through as b, at least as far along?
function follows(a, b) {
  const A = Career.clean(a), B = Career.clean(b);
  if (A.earned < B.earned || A.spent < B.spent || A.took < B.took) return false;
  return Object.keys(B.src).every((k) => k === 'old' || (A.src[k] || 0) >= B.src[k]);
}

// ---------------------------------------------- a login from the old server
// Firebase kept its login in the browser's IndexedDB. If one is there, we swap
// it for one of ours, so nobody is logged out by the move.
const oldKey = 'firebase:authUser:' + (FIREBASE_CONFIG ? FIREBASE_CONFIG.apiKey : '') + ':jetski';
function oldStore(mode, fn) {
  return new Promise((yes) => {
    let q;
    try {
      q = indexedDB.open('firebaseLocalStorageDb');
    } catch {
      return yes(null);
    }
    q.onupgradeneeded = () => q.transaction.abort(); // there was none: do not make one
    q.onerror = (e) => {
      e.preventDefault();
      yes(null);
    };
    q.onblocked = () => yes(null);
    q.onsuccess = () => {
      const db = q.result;
      try {
        const r = fn(db.transaction('firebaseLocalStorage', mode).objectStore('firebaseLocalStorage'));
        r.onsuccess = () => (yes(r.result), db.close());
        r.onerror = () => (yes(null), db.close());
      } catch {
        db.close();
        yes(null);
      }
    };
  });
}
async function oldLogin() {
  const r = await Promise.race([oldStore('readonly', (s) => s.get(oldKey)), wait(3000)]);
  const v = r && r.value;
  return v && typeof v.uid === 'string' && v.stsTokenManager ? { uid: v.uid, email: v.email || '', ...v.stsTokenManager } : null;
}
const forgetOld = () => Promise.race([oldStore('readwrite', (s) => s.delete(oldKey)), wait(1500)]);

// proof of the old login, from Google (good for an hour). null: it is over
async function oldProof(o) {
  if (o.accessToken && o.expirationTime > Date.now() + 120000) return o.accessToken;
  let r, j;
  try {
    r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + FIREBASE_CONFIG.apiKey, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: o.refreshToken || '' }) });
    j = await r.json();
  } catch {
    throw Object.assign(new Error('offline'), { code: 'auth/network-request-failed' });
  }
  if (r.ok && j.id_token) return j.id_token;
  if (r.status === 400) return null; // (disabled, deleted, or the password changed)
  throw Object.assign(new Error('google ' + r.status), { code: 'later' });
}

export class CloudAccounts extends Accounts {
  constructor(career) {
    super(career);
    this.k = null;
    this.admin = false;
    this.backup = ''; // the second email reset links go to, and one not confirmed yet
    this.wait = ''; // (both as b•••@gmail.com)
    this.sent = ''; // the save as the server last had it
    this.sentAt = 0;
    this.busy = null;
    this.again = false;
    this.gifts = parse(get(GIFTS)) || [];
    this.swapped = false; // the save was replaced: the game looks at its craft again
  }

  async init() {
    if (window.claude) {
      this.state = 'off';
      return this.changed();
    }
    // CrazyGames: no logins of our own (their rules); saves go to their Data
    // module (crazy.js). Online play and the leaderboards (to look at) work.
    if (CG.on) {
      this.state = 'cg';
      return this.changed();
    }
    addEventListener('pagehide', () => this.flush(true));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.flush(true);
    });
    addEventListener('online', () => this.retry());
    // (an old login for somebody else is the newer one: they logged in while
    // the game was back on Firebase)
    const l = parse(get(LOGIN));
    const old = await oldLogin();
    if (l && l.k && l.uid && (!old || old.uid === l.uid)) return this.enter(l);
    if (old) return this.swap(old);
    return this.onUser(null);
  }

  async swap(old) {
    this.user = { uid: old.uid };
    this.email = old.email;
    if (this.state !== 'offline') {
      this.state = 'loading';
      this.changed();
    }
    try {
      const id = await oldProof(old);
      if (id) return this.enter(await ask('/auth/swap', { id }));
    } catch (e) {
      if (offline(e) || e.code === 'auth/too-many-requests') {
        this.playOffline();
        this.later(() => this.swap(old));
        return;
      }
    }
    // the old login is over: log in again
    await forgetOld();
    return this.onUser(null);
  }

  // logged in: keep the login on this device, and fetch the save
  async enter(l) {
    this.k = l.k;
    put(LOGIN, JSON.stringify({ k: l.k, uid: l.uid, email: l.email || '' }));
    put('jetski-rider-uid', l.uid);
    return this.onUser({ uid: l.uid, email: l.email || '' });
  }

  // u: { uid, email }, or null: nobody is logged in here
  async onUser(u) {
    clearTimeout(this.timer);
    clearTimeout(this.retryT);
    if (!u) {
      this.k = null;
      this.admin = false;
      this.backup = this.wait = '';
      this.sent = '';
      put(LOGIN, null);
      return super.onUser(null);
    }
    this.user = u;
    this.email = u.email || '';
    if (this.state !== 'offline') {
      this.state = 'loading';
      this.changed();
    }
    const C = this.career;
    const key = GUEST_KEY + '-' + u.uid;
    let r = null;
    for (let i = 0; i < 3 && !r; i++) {
      try {
        r = await ask('/me', { k: this.k }, { ms: 8000 });
      } catch (e) {
        if (this.user !== u) return;
        if (e.code === 'login') return this.onUser(null); // logged out elsewhere, or a new password
        if (i < 2 && this.state !== 'offline') await wait(1500);
        else break;
      }
    }
    if (this.user !== u) return; // logged out meanwhile
    if (!r) {
      console.warn('jetski account: could not load');
      this.playOffline();
      this.later(() => this.onUser(u));
      return;
    }
    this.admin = !!r.admin;
    this.backup = r.backup || '';
    this.wait = r.wait || '';
    this.email = u.email = r.email || this.email;
    if (r.n) this.nick = r.n;
    const saved = parse(r.c);
    const here = C.loadKey(key);
    const unsent = get(UNSENT + u.uid);
    let up = true;
    if (saved && unsent && here && follows(here, saved)) {
      // progress made here that never got there
      C.use(here, key);
    } else if (saved) {
      C.use(saved, key);
      this.sent = this.text();
      put(UNSENT + u.uid, null);
      up = C.flagged || typeof saved.z !== 'string';
    } else {
      // a brand-new account: what you have done so far moves into it, and
      // the guest save on this device starts again
      const mine = unsent && here ? here : C.key === GUEST_KEY ? C.data : C.loadKey(GUEST_KEY);
      try {
        kv.setItem(GUEST_KEY, Career.pack(C.fresh()));
      } catch {
        /* ignore */
      }
      C.use(mine, key);
    }
    C.sink = () => this.queue();
    this.state = 'in';
    this.swapped = true;
    this.changed();
    if (up) {
      this.sent = '';
      this.flush();
    }
  }

  // the server cannot be reached: ride on the copy kept on this device. What
  // you earn goes up when it is back, if it follows on from what is there
  playOffline() {
    const C = this.career;
    if (this.state === 'offline') return;
    const uid = this.user.uid;
    const key = GUEST_KEY + '-' + uid;
    const here = C.loadKey(key);
    C.use(here || C.data, key);
    C.sink = here ? () => put(UNSENT + uid, '1') : null;
    this.state = 'offline';
    this.changed();
  }

  later(fn) {
    clearTimeout(this.retryT);
    this.retryFn = fn;
    this.retryT = setTimeout(() => this.retry(), RETRY * (0.8 + Math.random() * 0.4));
  }

  retry() {
    const fn = this.retryFn;
    this.retryFn = null;
    clearTimeout(this.retryT);
    if (fn) fn();
  }

  text() {
    return Career.pack(this.career.data) + '|' + this.nick;
  }

  // upload a moment after the last change (lots of tricks = one upload)
  queue() {
    if (this.user) put(UNSENT + this.user.uid, '1');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), Math.max(SAVE_DELAY, this.sentAt + SAVE_GAP - Date.now()));
  }

  // going: the page is closing or hidden, so do not wait for anything
  async flush(going) {
    clearTimeout(this.timer);
    if (this.state !== 'in' || !this.user) return;
    if (this.busy && !going) {
      this.again = true;
      return this.busy;
    }
    const text = this.text();
    if (text === this.sent) return;
    const p = this.upload(text, going);
    this.busy = p;
    await p;
    if (this.busy === p) this.busy = null;
    if (this.again) {
      this.again = false;
      this.queue();
    }
  }

  async upload(text, going) {
    const u = this.user, C = this.career;
    const gifts = this.gifts.slice(0, 10);
    this.sentAt = Date.now();
    this.saving = true;
    this.changed();
    try {
      const r = await ask('/save', { k: this.k, c: Career.pack(C.data), n: this.nick.slice(0, 16), w: page, ...(gifts.length ? { gifts } : {}) }, { keepalive: !!going });
      if (this.user !== u) return;
      this.sent = text;
      this.savedAt = Date.now();
      this.saveError = false;
      if (gifts.length) {
        this.gifts = this.gifts.filter((g) => !gifts.includes(g));
        put(GIFTS, this.gifts.length ? JSON.stringify(this.gifts) : null);
      }
      const fixed = r.c ? parse(r.c) : null;
      if (fixed) {
        // the server kept something else (its checks, or another device is
        // further along): carry on from that
        const sink = C.sink;
        C.sink = null;
        C.use(fixed, C.key);
        C.sink = sink;
        if (r.n) this.nick = r.n;
        this.sent = this.text();
        this.swapped = true;
      }
      if (this.text() === this.sent) put(UNSENT + u.uid, null);
    } catch (e) {
      if (this.user !== u) return;
      if (e.code === 'login') {
        // logged out elsewhere (a new password): the progress stays on this
        // device, and goes up when they log in again
        this.saving = false;
        this.onUser(null);
        return;
      }
      console.warn('jetski account: could not save', e.code || e);
      this.saveError = true;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.flush(), RETRY);
    }
    this.saving = false;
    this.changed();
  }

  // a signed gift from the admin: the server wants to see the signature too
  noteGift(g) {
    if (!g || this.state === 'guest' || this.state === 'cg' || this.state === 'off') return;
    this.gifts.push({ j: g.j, g: g.g, p: roomSecret() });
    put(GIFTS, JSON.stringify(this.gifts.slice(-20)));
  }

  async signUp(email, pass) {
    await this.enter(await ask('/auth/signup', { email: String(email).trim(), pass }, { ms: 20000 }));
  }

  async logIn(email, pass) {
    await this.enter(await ask('/auth/login', { email: String(email).trim(), pass }, { ms: 20000 }));
  }

  async logOut() {
    const k = this.k;
    await this.flush();
    this.user = null;
    await Promise.all([k ? ask('/auth/logout', { k }, { ms: 4000 }).catch(() => {}) : null, forgetOld()]);
    return this.onUser(null);
  }

  // always "check your email", whether or not there is such an account
  async resetPassword(email) {
    await ask('/auth/forgot', { email: String(email).trim() });
  }

  // a second email for reset links ('': none). It counts once they open the
  // link we send there
  async setBackup(email, pass) {
    const u = this.user;
    const r = await ask('/auth/backup', { k: this.k, email, pass }, { ms: 20000 });
    if (this.user !== u) return;
    this.backup = r.backup || '';
    this.wait = r.wait || '';
    this.changed();
  }

  // The all-time rider count: each device adds itself once, the first time
  // it rides. Shown only in the admin panel.
  async countRider() {
    if (this.counted || this.state === 'off') return;
    this.counted = true;
    try {
      if (kv.getItem('jetski-rider-counted')) return;
      await ask('/rider', {});
      kv.setItem('jetski-rider-counted', '1');
    } catch {
      /* no storage (we could not avoid counting them again), or no server */
    }
  }

  async watchRiders(fn) {
    if (window.claude) return fn(-1);
    if (this.watching) return;
    this.watching = true;
    const look = () => (document.visibilityState === 'hidden' ? null : ask('/riders').then((r) => fn(r.n), () => fn(-1)));
    look();
    setInterval(look, 60000);
  }
}
