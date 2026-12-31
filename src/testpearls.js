// TEST PEARLS AND TEST TIERS: two dashed buttons, so that the Pearl shop and
// the season pass can be tried without weeks of riding first:
//   - in the PEARL SHOP: +2,000 Pearls
//   - on the SEASON PASS: +10 tiers (with everything those tiers give)
//
// TEST LINKS ONLY. On the real game (jetski-rider.com, jetskirider.pages.dev,
// GitHub Pages, CrazyGames, the app) this file does nothing at all: no
// buttons, no Pearls, no tiers. It only wakes up on a branch's own test page
// (claude-<branch>.jetskirider.pages.dev) and on this computer.
//
// GUESTS ONLY, and only ever in the test wallet (testmoney.js): the save of
// its own on the device that test money uses, which is never loaded as an
// account's save and so never uploaded. Pressing a button turns the wallet
// on if it was off. Your own guest save and any account are never touched.
// (Even if such Pearls or tiers did reach the server, it only counts what the
// pass can have paid by then, and takes back the rest: save-rules.js.)
//
// The whole thing is this file and two lines in main.js. A RELEASE LEAVES IT
// OUT, with testmoney.js: delete both files and their lines in main.js.
import { GUEST_KEY } from './career.js';
import { TIERS, TIER_AT, PTS, tierOf } from './pass.js';
import { dayNow } from './daily.js';

export const TEST_PEARLS = 2000;
export const TEST_TIERS = 10;
// (the test wallet's save on this device: TEST_SLOT in testmoney.js)
const WALLET = GUEST_KEY + '-testmoney';
const isTestHost = (h) => /^claude-[a-z0-9-]+\.jetskirider\.pages\.dev$/.test(h) || h === 'localhost' || h === '127.0.0.1';

const CSS = `
.shop-test { flex: none; background: rgba(4, 18, 26, 0.7); border: 1px dashed #ffc81f; color: #ffc81f; border-radius: 9px; padding: 6px 10px 5px; font-family: var(--display); font-weight: 800; letter-spacing: 0.08em; font-size: 12px; line-height: 1.1; cursor: pointer; white-space: nowrap; }
.shop-test:hover { background: rgba(255, 200, 31, 0.16); }
.shop-test[hidden] { display: none; }
.sh-bar .shop-test { margin-left: auto; }
.ps-side .shop-test { justify-self: start; }
@media (max-width: 760px) and (min-height: 521px) { .ps-side .shop-test { grid-column: 1 / -1; justify-self: center; } }
`;

export class TestPearls {
  constructor(game) {
    this.g = game;
    this.host = typeof location !== 'undefined' && isTestHost(location.hostname);
    if (!this.host) return; // the real game: nothing here
    const bar = document.querySelector('#shopScreen .sh-bar');
    const side = document.getElementById('psSide');
    if (!bar || !side) return;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    const make = (text, go) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'shop-test';
      b.textContent = text;
      b.hidden = true;
      b.addEventListener('click', go);
      return b;
    };
    this.btns = [make('TEST · +' + TEST_PEARLS.toLocaleString('en-US') + ' PEARLS', () => this.give()), make('TEST · +' + TEST_TIERS + ' TIERS', () => this.tiers())];
    bar.append(this.btns[0]);
    side.append(this.btns[1]);
    setInterval(() => this.sync(), 500);
  }

  // (a guest: nobody logged in, no account's save loaded, nothing being sent)
  guest() {
    const g = this.g, C = g.career, A = g.accounts;
    return !(A && A.user) && !C.sink && (C.key === GUEST_KEY || C.key === WALLET);
  }

  // into the test wallet, never your own save (this turns test money on)
  wallet() {
    const g = this.g;
    if (!this.host || !this.guest()) return false;
    if (g.career.key !== WALLET && g.testMoney) g.testMoney.fill();
    if (g.career.key !== WALLET) {
      g.toast('TEST LINK', 'Turn TEST MONEY on first (under the PLAY button), then press this again', 0);
      return false;
    }
    return true;
  }

  give() {
    const g = this.g;
    if (!this.wallet()) return;
    const C = g.career, q = C.data.prl;
    q.n += TEST_PEARLS;
    q.e += TEST_PEARLS; // (so the sums hold on this device)
    C.save();
    g.toast('TEST PEARLS', TEST_PEARLS.toLocaleString('en-US') + ' to try the shop with, in the test wallet. Test links only: they are not real Pearls', 0);
    if (g.pass) g.pass.refresh();
  }

  // up the pass by ten tiers: the points are set just short, and the last few
  // come through the game's own code, so every tier pays what it really pays
  tiers() {
    const g = this.g;
    if (!this.wallet()) return;
    const C = g.career, day = dayNow();
    if (!C.season(day) || !g.pass) return;
    const p = C.data.pass;
    const to = Math.min(TIERS, tierOf(p.pts) + TEST_TIERS);
    if (tierOf(p.pts) >= TIERS) return void g.toast('TEST TIERS', 'Every tier is won already', 0);
    p.pts = Math.max(p.pts, TIER_AT[to] - PTS.daily);
    g.pass.event('daily');
  }

  sync() {
    const show = this.guest();
    for (const b of this.btns) if (b.hidden === show) b.hidden = !show;
  }
}
