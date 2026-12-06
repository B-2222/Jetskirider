// The RIDER tab: your character's look (skin, hair and its colour, a hat,
// shades, a beard). Free, saved with your progress, seen by everyone online.
import { SKINS, HAIR_COLORS, HAIRS, HATS, BEARDS, DEFAULT_CHAR } from './look.js';

const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const SKIN_NAMES = ['Fair', 'Light', 'Tan', 'Olive', 'Brown', 'Deep'];
const HAIR_C_NAMES = ['Black', 'Dark brown', 'Brown', 'Light brown', 'Blonde', 'Grey', 'Red', 'Blue'];
const HAIR_NAMES = { short: 'Short', buzz: 'Buzz cut', long: 'Long', curly: 'Curly', bun: 'Bun', bald: 'Bald' };
const HAT_NAMES = { back: 'Cap, backwards', front: 'Cap', bucket: 'Bucket hat', beanie: 'Beanie', none: 'No hat' };
const BEARD_NAMES = { none: 'Clean shaven', stubble: 'Stubble', full: 'Full beard' };

export class RiderUI {
  // game.setChar(patch) changes the look; game.career.data.char is the look now
  constructor(game) {
    this.g = game;
    const $ = (id) => document.getElementById(id);
    this.groups = [
      this.swatches($('chSkin'), 'skin', SKINS.map((c, i) => [i, hex(c), SKIN_NAMES[i] || 'Skin ' + (i + 1)])),
      this.chips($('chHair'), 'hair', HAIRS.map((h) => [h, HAIR_NAMES[h] || h])),
      this.swatches($('chHairC'), 'hairC', HAIR_COLORS.map((c, i) => [i, hex(c), HAIR_C_NAMES[i] || 'Colour ' + (i + 1)])),
      this.chips($('chHat'), 'hat', HATS.map((h) => [h, HAT_NAMES[h] || h])),
      this.chips($('chBeard'), 'beard', BEARDS.map((b) => [b, BEARD_NAMES[b] || b])),
      this.chips($('chShades'), 'shades', [[true, 'Shades on'], [false, 'Shades off']]),
    ];
    $('chRandom').addEventListener('click', () => {
      const pick = (a) => a[Math.floor(Math.random() * a.length)];
      game.setChar({
        skin: Math.floor(Math.random() * SKINS.length),
        hair: pick(HAIRS),
        hairC: Math.floor(Math.random() * HAIR_COLORS.length),
        hat: pick(HATS),
        shades: Math.random() < 0.6,
        beard: pick(BEARDS),
      });
    });
    $('chReset').addEventListener('click', () => game.setChar({ ...DEFAULT_CHAR }));
    $('chToStyle').addEventListener('click', () => game.showTab('style'));
    this.refresh();
  }

  // one button per choice, as a radio group (arrow keys move along it)
  group(root, key, items, make) {
    const btns = items.map(([v, ...rest]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b._v = v;
      make(b, ...rest);
      b.addEventListener('click', () => this.g.setChar({ [key]: v }));
      b.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        e.stopPropagation();
        const n = btns[(btns.indexOf(b) + d + btns.length) % btns.length];
        n.focus();
        n.click();
      });
      root.appendChild(b);
      return b;
    });
    return { key, btns };
  }

  swatches(root, key, items) {
    return this.group(root, key, items, (b, color, name) => {
      b.style.setProperty('--c', color);
      b.title = name;
      b.setAttribute('aria-label', name);
    });
  }

  chips(root, key, items) {
    return this.group(root, key, items, (b, name) => (b.textContent = name));
  }

  refresh() {
    const c = this.g.career.data.char;
    for (const { key, btns } of this.groups) {
      for (const b of btns) {
        const on = b._v === c[key];
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      }
    }
  }
}
