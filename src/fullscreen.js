// Full screen: a button in the garage's top bar, one with the ride's buttons
// (under ••• on a phone) and a row in Settings.
//
// Android, computers and iPads can do it. An iPhone can't make a web page
// full screen at all: there the buttons open Settings, which says how to put
// the game on the Home Screen, where it does open full screen (only where
// the game can be an app: install.js). Inside the installed app, and where a
// page isn't allowed to (some games sites), the buttons are not shown.
import { CG } from './crazy.js';

const $ = (id) => document.getElementById(id);
const root = () => document.documentElement;
const ask = () => root().requestFullscreen || root().webkitRequestFullscreen;
const leave = () => document.exitFullscreen || document.webkitExitFullscreen;
const now = () => document.fullscreenElement || document.webkitFullscreenElement || null;
const allowed = () => document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? false;
const inApp = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
const iphone = () => /iPhone|iPod/.test(navigator.userAgent);
const canApp = () => !!document.querySelector('link[rel="manifest"]');

export class FullScreen {
  constructor(game) {
    this.game = game;
    this.btns = ['btnFullTop', 'btnFullHud'].map($).filter(Boolean);
    for (const b of this.btns) b.addEventListener('click', () => (b.blur(), this.toggle()));
    const seg = $('setFull');
    if (seg)
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b && (b.dataset.v === '1') !== this.on) this.toggle();
      });
    for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => this.refresh());
    this.refresh();
  }

  // 'yes': this browser can; 'app': an iPhone, where the Home Screen app is
  // the way; 'no': nothing to offer
  get how() {
    if (CG.on || inApp()) return 'no';
    if (ask() && leave() && allowed()) return 'yes';
    return iphone() && canApp() ? 'app' : 'no';
  }

  get on() {
    return !!now();
  }

  async toggle() {
    const how = this.how;
    if (how === 'app') return this.game.openSettings && this.game.openSettings();
    if (how !== 'yes') return;
    try {
      if (this.on) await leave().call(document);
      else await ask().call(root(), { navigationUI: 'hide' });
    } catch {
      /* the browser said no: the button just does nothing */
    }
    this.refresh();
  }

  refresh() {
    const how = this.how;
    const on = this.on;
    document.body.classList.toggle('fs-on', on);
    for (const b of this.btns) {
      b.hidden = how === 'no';
      const t = on ? 'Leave full screen' : 'Full screen';
      b.title = t;
      b.setAttribute('aria-label', t);
      b.setAttribute('aria-pressed', String(on));
    }
    if ($('setFullRow')) {
      $('setFullRow').hidden = how !== 'yes';
      for (const b of $('setFull').children) b.setAttribute('aria-pressed', String((b.dataset.v === '1') === on));
      const note = $('setFullNote');
      note.hidden = how !== 'app';
      // (a page opened inside another app has no Share menu with Add to Home Screen)
      if (how === 'app')
        note.textContent = /Safari\//.test(navigator.userAgent)
          ? 'FULL SCREEN: an iPhone can’t make a web page full screen. Put Jetski Rider on your Home Screen and it opens full screen from its icon: tap the Share button, then “Add to Home Screen”.'
          : 'FULL SCREEN: an iPhone can’t make a web page full screen. Open jetski-rider.com in Safari, tap the Share button, then “Add to Home Screen”: it opens full screen from its icon.';
    }
  }
}
