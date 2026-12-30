// TEST MONEY: a code that fills a test wallet with $100,000,000, so that
// everything in the garage can be bought and tried without earning the cash
// first.
//
// TEST LINKS ONLY. On the real game (jetski-rider.com, jetskirider.pages.dev,
// GitHub Pages, CrazyGames, the app) this file does nothing at all: no
// button, no code, no change to how the save works. It only wakes up on a
// branch's own test page (claude-<branch>.jetskirider.pages.dev) and on this
// computer. So it is safe for it to reach the live branch in a merge.
//
// GUESTS ONLY, and the money can never reach an account. The test links talk
// to the live server, so the wallet is kept right away from everything that
// goes there: it is a save of its own on this device (TEST_SLOT), next to
// the guest save, which is never changed. Log in and the account's own save
// loads; make a new account and it is the real guest save that moves into
// it. Only an account's save is ever uploaded, and guard() below keeps the
// wallet from ever being loaded as one.
//
// The whole thing is this file and two lines in main.js.
import { Career, GUEST_KEY, money } from './career.js';
import { kv } from './storage.js';

export const TEST_CASH = 100000000;
// the wallet's own save on this device
export const TEST_SLOT = GUEST_KEY + '-testmoney';
// '1': this device was left on the wallet (so a reload, or another map, stays on it)
const FLAG = 'jetski-rider-testmoney';
const CODE = '100MIL';

export const isTestHost = (h) => /^claude-[a-z0-9-]+\.jetskirider\.pages\.dev$/.test(h) || h === 'localhost' || h === '127.0.0.1';

const tidy = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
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
    /* storage unavailable: it lasts for this visit */
  }
};

const CSS = `
.tm-pill { flex: none; margin-left: auto; border: 1px dashed #ffc81f; border-radius: 9px; padding: 6px 10px 5px; background: rgba(4, 18, 26, 0.7); color: #ffc81f; font-family: var(--display); font-weight: 800; font-style: italic; letter-spacing: 0.08em; font-size: 14px; line-height: 1.1; white-space: nowrap; cursor: pointer; }
.tm-pill:hover { background: rgba(255, 200, 31, 0.16); }
.tm-pill.on { border-style: solid; background: #ffc81f; color: #1a1400; }
.rc-foot:has(.tm-pill) { flex-wrap: wrap; }
/* ($100,000,000 is a long number for the top bar: no label beside it, and smaller) */
body.tm-on .mbar .wallet .lbl { display: none; }
body.tm-on .mbar .wallet b { font-size: 17px; }
/* (a phone: the short name, so it fits beside the school button) */
.tm-pill .tm-s, .tm-pill:not(.on) .tm-o { display: none; }
@media (pointer: coarse), (max-width: 760px) { .tm-pill .tm-w { display: none; } .tm-pill .tm-s { display: inline; } body.tm-on .mbar .wallet b { font-size: 14px; } }
.tm-box { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 90; box-sizing: border-box; width: min(420px, calc(100vw - 24px)); max-height: calc(100vh - 16px); max-height: calc(100dvh - 16px); overflow: auto; padding: 16px 18px 14px; border: 1px solid #ffc81f; border-radius: 12px; background: rgba(6, 18, 26, 0.97); color: var(--foam); box-shadow: 0 18px 60px rgba(0, 0, 0, 0.6); font-size: 14px; line-height: 1.4; }
.tm-box[hidden] { display: none; }
.tm-title { display: block; font-family: var(--display); font-weight: 900; font-style: italic; font-size: 28px; line-height: 1; letter-spacing: 0.03em; color: #ffc81f; }
.tm-x { position: absolute; right: 8px; top: 8px; width: 34px; height: 34px; border: 1px solid var(--line); border-radius: 17px; background: transparent; color: var(--foam); font-size: 20px; line-height: 1; cursor: pointer; }
.tm-box p { margin: 8px 0 0; }
.tm-box p b { color: #ffc81f; }
.tm-form { display: flex; gap: 8px; margin-top: 12px; }
.tm-form[hidden], .tm-acts[hidden], .tm-err[hidden] { display: none; }
.tm-in { flex: 1; min-width: 0; box-sizing: border-box; height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: 8px; background: rgba(0, 0, 0, 0.35); color: var(--foam); font-family: var(--display); font-weight: 800; font-size: 22px; letter-spacing: 0.1em; text-transform: uppercase; }
.tm-in:focus { outline: none; border-color: #ffc81f; }
.tm-go, .tm-acts button { min-height: 44px; padding: 8px 14px 6px; border: 0; border-radius: 8px; background: #ffc81f; color: #1a1400; font-family: var(--display); font-weight: 900; font-style: italic; font-size: 18px; letter-spacing: 0.04em; white-space: nowrap; cursor: pointer; }
.tm-acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.tm-acts .tm-off { background: transparent; border: 1px solid var(--line); color: var(--foam); }
.tm-box .tm-err { color: #ff8a70; font-weight: 600; }
.tm-box .tm-note { color: var(--mist); font-size: 12.5px; }
`;

export class TestMoney {
  constructor(game) {
    this.g = game;
    this.C = game.career;
    this.host = typeof location !== 'undefined' && isTestHost(location.hostname);
    if (!this.host) return; // the real game: nothing here
    this.guard();
    // back on a test link where the wallet was left on. (An account's save
    // on this device is not the guest's: it stays)
    if (get(FLAG) === '1' && this.C.key === GUEST_KEY) {
      const d = this.C.loadKey(TEST_SLOT);
      if (d) this.use(d, TEST_SLOT);
      else put(FLAG, null);
    }
    // ?code=100MIL in the address is the same as typing it
    const q = new URLSearchParams(location.search).get('code');
    if (q && tidy(q) === CODE) this.hello = this.fill();
    this.build();
    setInterval(() => this.sync(), 400);
  }

  // The wallet never leaves its own slot. Only the account code swaps saves
  // (career.use), and here is what it gets while the wallet is on
  guard() {
    const C = this.C;
    this.use = C.use.bind(C);
    C.use = (d, key = GUEST_KEY) => {
      if (C.key === TEST_SLOT && key !== TEST_SLOT) {
        // "nobody is logged in: the guest save", on every start: the wallet
        // is this device's guest save for now, and stays
        if (key === GUEST_KEY) return;
        // an account's save asked to start from what is loaded now: from the
        // real guest save then, never from the wallet
        if (d === C.data) d = C.loadKey(GUEST_KEY) || C.fresh();
      }
      return this.use(d, key);
    };
  }

  get on() {
    return this.C.key === TEST_SLOT;
  }

  // (a guest: nobody logged in, no account's save loaded, nothing being sent)
  guest() {
    const A = this.g.accounts;
    return !(A && A.user) && !this.C.sink && (this.C.key === GUEST_KEY || this.on);
  }

  // The wallet on, and filled back up to $100,000,000. The first time it
  // starts as a copy of the guest save on this device, so what you own and
  // your level come with you
  fill() {
    if (!this.host || !this.guest()) return false;
    const C = this.C;
    if (!this.on) {
      this.use(C.loadKey(TEST_SLOT) || JSON.parse(Career.pack(C.data)), TEST_SLOT);
      put(FLAG, '1');
    }
    if (C.cash < TEST_CASH) C.earn(TEST_CASH - C.cash, 'o');
    this.refresh();
    return true;
  }

  // back to your own save. The wallet is kept for next time
  off() {
    if (!this.on) return;
    put(FLAG, null);
    this.use(this.C.loadKey(GUEST_KEY) || this.C.fresh(), GUEST_KEY);
    this.refresh();
  }

  // (a different save is loaded: the garage looks at it again. The craft you
  // were looking at in the garage stays on screen, owned or not)
  refresh() {
    const g = this.g;
    if (!g.accounts || !g.onAccount) return;
    const id = g.state === 'menu' && g.spec ? g.spec.id : null;
    g.onAccount();
    if (id && g.spec.id !== id && g.skiIndexOf) g.selectSki(g.skiIndexOf(id));
  }

  build() {
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    // in the menu, on the card with RIDE on it, after Controls and Settings
    const pill = (this.pill = el('button', 'tm-pill'));
    pill.append(el('span', 'tm-w', 'TEST MONEY'), el('span', 'tm-s', 'TEST $'), el('span', 'tm-o', ' ON'));
    pill.type = 'button';
    pill.setAttribute('aria-label', 'Test money');
    pill.title = 'Test links only: a code for $100,000,000 of test money, to try everything in the garage';
    pill.addEventListener('click', () => this.open());
    (document.querySelector('#menu .rc-foot') || document.getElementById('menu') || document.body).appendChild(pill);

    const box = (this.box = el('div', 'tm-box'));
    box.hidden = true;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Test money');
    const x = el('button', 'tm-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => this.close());
    this.text = el('p', 'tm-text');
    const form = (this.form = el('form', 'tm-form'));
    const input = (this.input = el('input', 'tm-in'));
    input.type = 'text';
    input.maxLength = 24;
    input.placeholder = 'CODE';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'characters');
    input.setAttribute('aria-label', 'Test money code');
    const go = el('button', 'tm-go', 'GET ' + money(TEST_CASH));
    go.type = 'submit';
    form.append(input, go);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.enter(input.value);
    });
    this.err = el('p', 'tm-err');
    const acts = (this.acts = el('div', 'tm-acts'));
    const top = el('button', 'tm-top', 'TOP UP TO ' + money(TEST_CASH));
    top.type = 'button';
    top.addEventListener('click', () => {
      this.fill();
      this.render();
    });
    const off = el('button', 'tm-off', 'TURN IT OFF');
    off.type = 'button';
    off.addEventListener('click', () => {
      this.off();
      this.render();
    });
    acts.append(top, off);
    const note = el('p', 'tm-note', 'Test links only. It is not real money: it never reaches an account, the leaderboards or the real game.');
    box.append(x, el('b', 'tm-title', 'TEST MONEY'), this.text, form, this.err, acts, note);
    // (typing in here is not driving, and Enter is not RIDE)
    for (const ev of ['keydown', 'keyup', 'keypress']) {
      box.addEventListener(ev, (e) => {
        e.stopPropagation();
        if (ev === 'keydown' && e.key === 'Escape') this.close();
      });
    }
    document.body.appendChild(box);
    this.sync();
  }

  open() {
    this.err.hidden = true;
    this.input.value = '';
    this.box.hidden = false;
    this.render();
    if (!this.form.hidden) this.input.focus();
  }

  close() {
    this.box.hidden = true;
  }

  enter(code) {
    if (tidy(code) !== CODE) {
      this.err.textContent = 'That is not the code.';
      this.err.hidden = false;
      return;
    }
    this.err.hidden = true;
    this.fill();
    this.render();
  }

  state() {
    return !this.guest() ? 'account' : this.on ? 'on' : 'off';
  }

  render() {
    const s = this.state(), cash = this.C.cash;
    this.shown = s + cash;
    this.form.hidden = s !== 'off';
    this.acts.hidden = s !== 'on';
    if (s !== 'off') this.err.hidden = true;
    this.text.innerHTML =
      s === 'account'
        ? 'Test money is for guests only, so that it can never reach an account. <b>Log out</b> on this test link, then open this again.'
        : s === 'on'
          ? `The test wallet is <b>on</b>, with <b>${money(cash)}</b> in it. Buy anything in the garage. It is kept on this device, apart from your own save, which is as you left it.`
          : `Type the code and this test link fills a test wallet with <b>${money(TEST_CASH)}</b>, so you can buy and try everything in the garage.`;
  }

  // the button says when the wallet is on
  sync() {
    if (this.was !== this.on) {
      this.was = this.on;
      this.pill.classList.toggle('on', this.on);
      document.body.classList.toggle('tm-on', this.on);
    }
    if (!this.box.hidden && this.shown !== this.state() + this.C.cash) this.render();
    if (this.hello && this.g.toast && this.g.accounts) {
      this.hello = false;
      this.g.toast('TEST MONEY', money(TEST_CASH) + ' to try everything with. Test links only: it is not real money', 0);
    }
  }
}
