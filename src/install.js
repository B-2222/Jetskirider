// Jetski Rider as an app on the home screen: the offer in the garage, the
// button in Settings, and starting the helper that keeps the game's files on
// the device (app/sw.js). All of it is only for jetski-rider.com: its build
// puts the manifest's tag in the page (tools/pwa.mjs), and without that tag
// nothing here does anything.
import { kv } from './storage.js';

const KEY = 'jetski-rider-app-note';
const AGAIN = 14 * 864e5; // (said "not now": ask again in two weeks, 3 times at most)
const $ = (id) => document.getElementById(id);
const here = () => !!document.querySelector('link[rel="manifest"]');
const inApp = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
// (an iPad says it is a Mac. A page opened inside another app, say from a chat,
// has no Share menu with Add to Home Screen, and doesn't call itself Safari)
const ios = () => (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) && /Safari\//.test(navigator.userAgent);

// the browser's own "you can install this" can come before the game is ready
let ask = null;
let onAsk = null;
if (here()) {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    ask = e;
    if (onAsk) onAsk();
  });
}

export class Install {
  constructor(game) {
    this.game = game;
    this.on = here() && !!$('appNote');
    if (!this.on) return;
    this.done = inApp();
    onAsk = () => this.refresh();
    addEventListener('appinstalled', () => {
      ask = null;
      this.done = true;
      $('appNote').hidden = true;
      this.refresh();
    });
    $('btnApp').addEventListener('click', () => this.add());
    $('appAdd').addEventListener('click', () => this.add());
    $('appNo').addEventListener('click', () => this.later());
    $('appNote').addEventListener('keydown', (e) => e.stopPropagation());
    // (a few seconds in, so it never slows the game's own loading)
    setTimeout(() => this.keepFiles(), 4000);
    if (ios() && !this.done) setTimeout(() => this.splash(), 6000);
    this.refresh();
    // someone who has ridden here before is offered it straight away
    if (this.saved().rode) this.offer();
  }

  keepFiles() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (this.done && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  saved() {
    try {
      return JSON.parse(kv.getItem(KEY)) || {};
    } catch {
      return {};
    }
  }
  save(o) {
    try {
      kv.setItem(KEY, JSON.stringify({ ...this.saved(), ...o }));
    } catch {
      /* private mode */
    }
  }

  get can() {
    return this.on && !this.done && (!!ask || ios());
  }

  // the words for an iPhone or iPad, where only the player can do it. An app
  // there has a save of its own, apart from Safari's
  steps() {
    const A = this.game.accounts;
    const inn = A && A.state === 'in';
    return (
      'Tap the Share button in your browser, then “Add to Home Screen”. ' +
      (inn ? 'Log in again in the app: it keeps its own save.' : 'Make a free account first and log in there: the app keeps its own save.')
    );
  }

  refresh() {
    if (!this.on) return;
    $('setAppRow').hidden = !this.can;
    $('setAppNote').hidden = !this.can;
    $('btnApp').hidden = !ask;
    $('setAppNote').textContent = ask ? 'Opens full screen from its own icon, and loads faster.' : this.steps();
    if (!this.can) $('appNote').hidden = true;
  }

  // in the garage on a phone, after a ride: once, and not over the other note
  offer(rode) {
    if (!this.on) return;
    if (rode) this.save({ rode: 1 });
    if (!this.can || !this.game.mobile || !$('keepNote').hidden) return;
    const s = this.saved();
    if ((s.n || 0) >= 3 || Date.now() - (s.at || 0) < AGAIN) return;
    $('appText').textContent = ask ? 'Put Jetski Rider on your home screen: it opens full screen and loads faster.' : 'Put Jetski Rider on your home screen. ' + this.steps();
    $('appAdd').hidden = !ask;
    $('appNo').textContent = ask ? 'Not now' : 'OK';
    $('appNo').className = ask ? 'no' : '';
    $('appNote').hidden = false;
  }

  later() {
    $('appNote').hidden = true;
    this.save({ n: (this.saved().n || 0) + 1, at: Date.now() });
  }

  async add() {
    if (!ask) return;
    const e = ask;
    ask = null; // (a browser only lets each one be used once)
    try {
      await e.prompt();
      const r = await e.userChoice;
      if (r && r.outcome === 'accepted') this.done = true;
    } catch {
      /* the browser said no */
    }
    this.later();
    this.refresh();
  }

  // iPhones don't make a splash screen from the manifest like Android does:
  // they want a picture of exactly the screen's size, so draw one here
  async splash() {
    try {
      const icon = new Image();
      icon.src = '/app/icon-192.png';
      await icon.decode();
      const d = devicePixelRatio || 2;
      const a = Math.min(screen.width, screen.height) * d;
      const b = Math.max(screen.width, screen.height) * d;
      for (const [w, h, o] of [[a, b, 'portrait'], [b, a, 'landscape']]) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const g = c.getContext('2d');
        g.fillStyle = '#04121a';
        g.fillRect(0, 0, w, h);
        const s = a * 0.3;
        g.drawImage(icon, (w - s) / 2, h / 2 - s * 0.95, s, s);
        g.fillStyle = '#f1f7f9';
        g.textAlign = 'center';
        g.font = `italic 900 ${Math.round(a * 0.13)}px "Saira Extra Condensed", sans-serif`;
        g.fillText('JETSKI RIDER', w / 2, h / 2 + s * 0.55);
        const l = document.createElement('link');
        l.rel = 'apple-touch-startup-image';
        l.media = `(orientation: ${o})`;
        l.href = c.toDataURL('image/png');
        document.head.appendChild(l);
      }
    } catch {
      /* no splash picture, then: it opens on the dark background */
    }
  }
}
