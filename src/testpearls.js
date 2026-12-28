// TEST PEARLS: a button at the bottom of the SHOP tab that gives 2,000 Pearls,
// so that the Pearl shop can be tried without playing the pass first.
//
// TEST LINKS ONLY. On the real game (jetski-rider.com, jetskirider.pages.dev,
// GitHub Pages, CrazyGames, the app) this file does nothing at all: no
// button, no Pearls. It only wakes up on a branch's own test page
// (claude-<branch>.jetskirider.pages.dev) and on this computer.
//
// GUESTS ONLY, and only ever in the test wallet (testmoney.js): the save of
// its own on the device that test money uses, which is never loaded as an
// account's save and so never uploaded. Pressing the button turns the wallet
// on if it was off. Your own guest save and any account are never touched.
// (Even if such Pearls did reach the server, it only counts Pearls the pass
// has paid, and takes back anything bought with others: save-rules.js.)
//
// The whole thing is this file and two lines in main.js. A RELEASE LEAVES IT
// OUT, with testmoney.js: delete both files and their lines in main.js.
import { GUEST_KEY } from './career.js';

export const TEST_PEARLS = 2000;
// (the test wallet's save on this device: TEST_SLOT in testmoney.js)
const WALLET = GUEST_KEY + '-testmoney';
const isTestHost = (h) => /^claude-[a-z0-9-]+\.jetskirider\.pages\.dev$/.test(h) || h === 'localhost' || h === '127.0.0.1';

const CSS = `
.shop-test { justify-self: start; background: transparent; border: 1px dashed var(--mist); color: var(--mist); border-radius: 6px; padding: 7px 10px 5px; font-family: var(--display); font-weight: 800; letter-spacing: 0.08em; font-size: 12.5px; cursor: pointer; }
.shop-test:hover { border-color: var(--pearl-hi); color: var(--pearl-hi); }
.shop-test[hidden] { display: none; }
`;

export class TestPearls {
  constructor(game) {
    this.g = game;
    this.host = typeof location !== 'undefined' && isTestHost(location.hostname);
    if (!this.host) return; // the real game: nothing here
    const shop = document.querySelector('.tab[data-tab="shop"] .shop');
    if (!shop) return;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    const b = (this.btn = document.createElement('button'));
    b.type = 'button';
    b.className = 'shop-test';
    b.textContent = 'TEST LINK ONLY · GET ' + TEST_PEARLS.toLocaleString('en-US') + ' TEST PEARLS';
    b.hidden = true;
    b.addEventListener('click', () => this.give());
    // (above the "more Pearls" line at the foot of the shop)
    shop.insertBefore(b, shop.querySelector('.row'));
    setInterval(() => this.sync(), 500);
  }

  // (a guest: nobody logged in, no account's save loaded, nothing being sent)
  guest() {
    const g = this.g, C = g.career, A = g.accounts;
    return !(A && A.user) && !C.sink && (C.key === GUEST_KEY || C.key === WALLET);
  }

  give() {
    const g = this.g, C = g.career;
    if (!this.host || !this.guest()) return;
    // into the test wallet, never your own save (this turns test money on)
    if (C.key !== WALLET && g.testMoney) g.testMoney.fill();
    if (C.key !== WALLET) {
      g.toast('TEST PEARLS', 'Turn TEST MONEY on first (under the RIDE button), then press this again', 0);
      return;
    }
    const q = C.data.prl;
    q.n += TEST_PEARLS;
    q.e += TEST_PEARLS; // (so the sums hold on this device)
    C.save();
    g.toast('TEST PEARLS', TEST_PEARLS.toLocaleString('en-US') + ' to try the shop with, in the test wallet. Test links only: they are not real Pearls', 0);
    if (g.pass) g.pass.refresh();
  }

  sync() {
    const show = this.guest();
    if (this.btn.hidden === show) this.btn.hidden = !show;
  }
}
