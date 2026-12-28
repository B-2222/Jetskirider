// KEY GUIDE: a row of key caps along the bottom of the screen on a dirt bike.
// Each cap says what that key does RIGHT NOW, the way a phone's buttons
// change their words: Shift is WHEELIE on the flat, POP going up the face of
// a jump and BACKFLIP in the air; Space is REAR BRAKE, SLIDE in a turn and NO
// HANDS in the air; and so on. A cap lights while its key is held, so you can
// see what you are pressing, and the ones that have turned into something
// special glow.
//
// Keyboards and controllers get it (a phone's own buttons carry the words).
// Settings has BIKE KEY GUIDE to turn it off. Bike School points at a cap
// with teach().
import { el } from './tutorial.js';

const SAVE = 'bike-keys'; // '0': turned off in Settings
// the caps, left to right: what they are on a keyboard and on a controller
const CAPS = [
  { id: 'gas', key: '<kbd>W</kbd>', pad: ['RT'] },
  { id: 'brake', key: '<kbd>S</kbd>', pad: ['LT'] },
  { id: 'steer', key: '<kbd>A</kbd><kbd>D</kbd>', pad: ['LS'] },
  { id: 'rbrake', key: '<kbd>Space</kbd>', pad: ['B'] },
  { id: 'back', key: '<kbd>Shift</kbd>', pad: ['A'] },
  { id: 'fwd', key: '<kbd>X</kbd>', pad: ['LS'], padNote: '↑' },
];
const pb = (n) => `<span class="pb pb-${n}">${n}</span>`;

export class KeyGuide {
  constructor(game) {
    this.g = game;
    this.off = game.storeGet(SAVE, '') === '0';
    this.box = el('div', 'kg');
    this.box.id = 'keyGuide';
    this.box.hidden = true;
    this.box.setAttribute('aria-hidden', 'true');
    this.caps = {};
    for (const c of CAPS) {
      const chip = el('span', 'kg-c');
      const k = el('span', 'kg-k');
      const b = el('b', 'kg-l');
      chip.append(k, b);
      this.box.appendChild(chip);
      this.caps[c.id] = { chip, k, b, txt: '', hot: false, down: false, teach: false };
    }
    document.getElementById('hud').appendChild(this.box);
    this.pad = null;
    this.taught = '';
  }

  // Settings: on or off (remembered)
  set(on) {
    this.off = !on;
    this.g.storeSet(SAVE, on ? '' : '0');
  }

  // Bike School: this is the cap (and the phone button) the lesson is about.
  // '' clears it
  teach(id) {
    if (this.taught === id) return;
    this.taught = id;
    for (const c of CAPS) {
      const o = this.caps[c.id];
      const t = c.id === id;
      if (o.teach !== t) o.chip.classList.toggle('teach', (o.teach = t));
    }
    const touch = document.getElementById('touch');
    if (touch) for (const b of touch.querySelectorAll('button.teach')) b.classList.remove('teach');
    const tb = id === 'rbrake' ? document.getElementById('tRbrake') : id && id !== 'steer' && touch ? touch.querySelector('[data-btn="' + id + '"]') : null;
    if (tb) tb.classList.add('teach');
  }

  update() {
    const g = this.g;
    const pad = !!g.input.usingGamepad;
    const n = g.bikeNow();
    const show = n.on && !this.off && (!g.mobile || pad) && !(g.photo && g.photo.on) && !g.watching && !g.showcaseOn;
    if (this.box.hidden === show) {
      this.box.hidden = !show;
      document.getElementById('hud').classList.toggle('kg-on', show);
    }
    if (!show) return;
    if (this.pad !== pad) {
      this.pad = pad;
      for (const c of CAPS) this.caps[c.id].k.innerHTML = pad ? c.pad.map(pb).join('') + (c.padNote || '') : c.key;
    }
    const p = g.phys, T = p.tele, c = p.ctrl;
    const up = n.up;
    const sliding = (T.slideK || 0) > 0.3;
    const still = !T.airborne && T.speed < 0.6;
    // the words
    this.say('gas', sliding ? 'HOLD THE SLIDE' : 'GAS', sliding);
    this.say('brake', up === 2 ? 'NAC-NAC' : up ? ((T.sgrab || 0) > 0.3 ? 'SEAT GRAB' : 'SUPERMAN') : still ? 'BACK UP' : 'BRAKE', !!up);
    this.say('steer', up ? 'WHIP' : 'STEER', !!up);
    this.say('rbrake', up ? ((T.lazy || 0) > 0.3 ? 'LAZY BOY' : 'NO HANDS') : n.sl ? 'SLIDE' : 'REAR BRAKE', !!up || n.sl);
    this.say('back', up ? 'BACKFLIP' : n.pp ? 'POP' : 'WHEELIE', !!up || n.pp);
    this.say('fwd', up ? 'FRONT FLIP' : 'LEAN FWD', !!up);
    // what is held
    this.hold('gas', c.throttle > 0.1);
    this.hold('brake', c.brake > 0.1);
    this.hold('steer', Math.abs(c.steer || 0) > 0.25);
    this.hold('rbrake', (c.handbrake || 0) > 0.1);
    this.hold('back', (c.lean || 0) < -0.3);
    this.hold('fwd', (c.lean || 0) > 0.3);
  }

  say(id, txt, hot) {
    const o = this.caps[id];
    if (o.txt !== txt) o.b.textContent = o.txt = txt;
    if (o.hot !== hot) o.chip.classList.toggle('hot', (o.hot = hot));
  }

  hold(id, down) {
    const o = this.caps[id];
    if (o.down !== down) o.chip.classList.toggle('down', (o.down = down));
  }
}
