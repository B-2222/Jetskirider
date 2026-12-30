// The surf shop: every surfboard there is, what each one is good at, and the
// ones you can buy. One screen of its own (it makes its own page elements,
// and its styles are one block at the end of style.css), opened from the
// SURF SHOP panel in the garage's STYLE tab and from the board's name on the
// water. It changes nothing about how a board rides: it shows the numbers
// surfboards.js has, and buys and picks boards through career.js and
// surfmode.js.

import { BOARDS, TIERS, RATED, rate, halfWidth, boardPaint } from './surfboards.js';
import { money } from './career.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const FINS = { 1: 'single fin', 2: 'twin fin', 3: 'thruster' };
const TAILS = { squash: 'squash tail', swallow: 'swallow tail', pin: 'pin tail', square: 'square tail' };

// --- a board's picture: seen from above, tail to the left ---------------------
// Painted from the same paint the 3D board wears (surfboards.js boardPaint),
// once for each board and size, and kept.
const PICS = new Map();
export function boardPicture(b, W, H) {
  const key = b.id + '|' + W + '|' + H;
  let cv = PICS.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(W, H), d = img.data;
  const paint = boardPaint(b), c = [0, 0, 0];
  // (the longest board fills the picture's width: the rest are to scale)
  const LMAX = 2.95;
  const sc = (W - 8) / LMAX; // px a metre
  const x0 = (W - b.L * sc) / 2, cy = H / 2;
  const swallow = b.tail === 'swallow';
  const pad = b.pad != null ? [((b.pad >> 16) & 255) / 255, ((b.pad >> 8) & 255) / 255, (b.pad & 255) / 255] : null;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let u = (x + 0.5 - x0) / (b.L * sc);
      if (u < 0 || u > 1) continue;
      const hw0 = Math.max(0.004, halfWidth(b, u)) * sc;
      const e = (y + 0.5 - cy) / hw0;
      const ae = Math.abs(e);
      if (ae > 1) continue;
      let a = clamp((1 - ae) * hw0, 0, 1);
      // (a swallow tail: the middle of it cut back, as on the 3D board)
      if (swallow && u < 0.09) {
        const k = 0.54 * (1 - ae);
        const cut = 0.09 * k;
        if (u < cut) continue;
        a *= clamp((u - cut) * b.L * sc, 0, 1);
        u = (u - cut) / (1 - k);
      }
      // (the ends of the board: soft, not stepped)
      a *= clamp(Math.min(u, 1 - u) * b.L * sc + 0.5, 0, 1);
      paint(u, e, true, c);
      // the deck pad at the tail, the stringer, and the leash plug
      if (pad && u > 0.025 && u < 0.2 && ae < 0.82) {
        const g = 0.9 + 0.1 * (Math.floor(u * b.L * 60) % 2);
        c[0] = pad[0] * g;
        c[1] = pad[1] * g;
        c[2] = pad[2] * g;
      } else if (ae * hw0 < 0.7 && u > 0.02 && u < 0.985) {
        c[0] = c[0] * 0.45 + 0.1;
        c[1] = c[1] * 0.45 + 0.08;
        c[2] = c[2] * 0.45 + 0.06;
      }
      // (round, not flat: darker toward the rails, a soft light along one side)
      const sh = 1 - 0.22 * ae * ae * ae * ae + 0.1 * Math.exp(-((e + 0.45) * (e + 0.45)) / 0.03);
      const i = (y * W + x) * 4;
      d[i] = clamp(c[0] * sh, 0, 1) * 255;
      d[i + 1] = clamp(c[1] * sh, 0, 1) * 255;
      d[i + 2] = clamp(c[2] * sh, 0, 1) * 255;
      d[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  PICS.set(key, cv);
  return cv;
}

export class SurfShop {
  constructor(game) {
    this.g = game;
    this.sel = null; // the board being looked at
    this.armed = null; // BUY pressed once: press again to pay
    const box = el('div');
    box.id = 'surfShop';
    box.hidden = true;
    box.innerHTML = `<div class="pick-panel ss-panel" role="dialog" aria-label="Surf shop">
      <div class="ss-head"><h2>SURF SHOP</h2><span class="ss-cash"><span class="lbl">CASH</span><b id="ssCash">$0</b></span><button class="earn-x" id="ssX" type="button" aria-label="Close">✕</button></div>
      <div class="ss-body">
        <div class="ss-list" id="ssList" role="listbox" aria-label="Surfboards"></div>
        <div class="ss-card" id="ssCard">
          <div class="ss-pic" id="ssPic"></div>
          <div class="ss-name"><b id="ssName"></b><span class="ss-tier" id="ssTier"></span></div>
          <div class="ss-facts" id="ssFacts"></div>
          <p class="ss-about" id="ssAbout"></p>
          <div class="ss-bars" id="ssBars"></div>
          <div class="ss-buy"><button class="go small" id="ssAct" type="button"></button><small id="ssNote"></small></div>
        </div>
      </div>
    </div>`;
    $('app').appendChild(box);
    this.box = box;
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    box.addEventListener('click', (e) => {
      if (e.target === box) this.close();
    });
    $('ssX').addEventListener('click', () => this.close());
    $('ssAct').addEventListener('click', () => this.act());
    $('ssList').addEventListener('click', (e) => {
      const b = e.target.closest('.ss-row');
      if (b) this.pick(b.dataset.id);
    });
    // the six bars: made once, filled in by pick()
    this.bars = RATED.map(([k, label]) => {
      const row = el('div', 'ss-bar');
      row.appendChild(el('span', '', label));
      const track = el('div', 'ss-track');
      const fill = el('i'), mark = el('u');
      track.append(fill, mark);
      row.appendChild(track);
      const num = el('b');
      row.appendChild(num);
      $('ssBars').appendChild(row);
      return { k, fill, mark, num, row };
    });

    // the way in from the garage: a panel at the top of the STYLE tab
    const crate = $('cratePanel');
    if (crate) {
      const p = el('div', 'crate-panel ss-door');
      p.innerHTML = '<div class="ss-door-pic" aria-hidden="true"></div><div class="crate-info"><b>SURF SHOP</b><small id="ssDoorNote"></small></div><div class="crate-actions"><button class="go small" id="btnSurfShop" type="button">OPEN</button></div>';
      crate.parentNode.insertBefore(p, crate);
      // (a copy: the list's own picture of this board is one canvas, and a
      // canvas can only be in one place)
      const pic = boardPicture(BOARDS.find((b) => b.id === 'willy') || BOARDS[0], 264, 68);
      const cv = document.createElement('canvas');
      cv.width = pic.width;
      cv.height = pic.height;
      cv.getContext('2d').drawImage(pic, 0, 0);
      p.querySelector('.ss-door-pic').appendChild(cv);
      $('btnSurfShop').addEventListener('click', () => this.open());
    }
    // and from the water: the board's name in the surfing panel
    const name = $('surfBoard');
    if (name) {
      name.classList.add('ss-link');
      name.title = 'Your boards and the surf shop';
      name.addEventListener('pointerdown', (e) => e.stopPropagation());
      name.addEventListener('click', () => this.open());
    }
    this.doorNote();
  }

  get isOpen() {
    return !this.box.hidden;
  }

  owns(b) {
    return this.g.surf.owns(b);
  }

  // the board you are on (or will be, next time you grab one)
  riding() {
    return this.g.surf.myBoard();
  }

  doorNote() {
    const n = $('ssDoorNote');
    if (!n) return;
    const shop = BOARDS.filter((b) => b.price > 0);
    const have = shop.filter((b) => this.owns(b)).length;
    n.textContent = have ? `You have ${have} of ${shop.length} shop boards. Faster, looser, higher, deeper: each one rides its own way` : `${shop.length} surfboards that really ride better: faster, tighter turns, higher airs, deeper barrels, bigger waves`;
  }

  // id: the board to show first (else the one you ride)
  open(id) {
    const g = this.g;
    if (g.surfSchool && g.surfSchool.on) return g.showHint('Finish or leave Surf School first (✕ on the card).', 2.4);
    if (g.photo && g.photo.on) return;
    g.closeChat?.();
    g.closeRaces?.();
    this.armed = null;
    this.box.hidden = false;
    this.renderList();
    this.pick((id && BOARDS.find((b) => b.id === id) ? id : null) || (this.sel && this.sel.id) || this.riding().id);
    const row = this.box.querySelector('.ss-row.sel');
    if (row) row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (g.input.usingGamepad) g.setPadFocus($('ssAct'));
  }

  close() {
    if (this.box.hidden) return;
    this.box.hidden = true;
    this.armed = null;
    this.doorNote();
  }

  renderList() {
    const list = $('ssList');
    const C = this.g.career, mine = this.riding();
    list.textContent = '';
    let tier = -1;
    for (const b of BOARDS) {
      const t = b.tier || 0;
      if (t !== tier) {
        tier = t;
        list.appendChild(el('div', 'ss-sep t' + t, t ? TIERS[t] + ' BOARDS' : 'FREE BOARDS'));
      }
      const row = el('button', 'ss-row t' + t);
      row.type = 'button';
      row.dataset.id = b.id;
      row.setAttribute('role', 'option');
      const pic = el('span', 'ss-thumb');
      pic.appendChild(boardPicture(b, 168, 44));
      const own = this.owns(b);
      row.append(pic, el('span', 'ss-rn', b.short), el('span', 'ss-rp', b === mine ? 'RIDING' : own ? (b.price ? 'YOURS' : 'FREE') : money(b.price)));
      row.classList.toggle('own', own);
      row.classList.toggle('riding', b === mine);
      row.classList.toggle('poor', !own && C.cash < b.price);
      list.appendChild(row);
    }
    $('ssCash').textContent = money(C.cash);
  }

  pick(id) {
    const b = BOARDS.find((x) => x.id === id) || BOARDS[0];
    if (this.sel !== b) this.armed = null;
    this.sel = b;
    for (const r of $('ssList').children) {
      const on = r.dataset && r.dataset.id === b.id;
      if (r.classList.contains('ss-row')) {
        r.classList.toggle('sel', on);
        r.setAttribute('aria-selected', on ? 'true' : 'false');
      }
    }
    const pic = $('ssPic');
    pic.textContent = '';
    pic.appendChild(boardPicture(b, 720, 150));
    $('ssName').textContent = b.name;
    const t = b.tier || 0;
    const tier = $('ssTier');
    tier.textContent = t ? TIERS[t] : 'FREE';
    tier.className = 'ss-tier t' + t;
    $('ssFacts').textContent = [b.vol + ' litres', FINS[b.fins] || '', TAILS[b.tail] || ''].filter(Boolean).join(' · ');
    $('ssAbout').textContent = b.about;
    // the bars, with a mark where the board you ride is (to compare)
    const mine = this.riding();
    const R = rate(b), M = mine !== b ? rate(mine) : null;
    for (const B of this.bars) {
      const v = R[B.k];
      B.fill.style.width = v * 10 + '%';
      B.num.textContent = v.toFixed(1);
      B.mark.hidden = !M;
      if (M) B.mark.style.left = M[B.k] * 10 + '%';
      B.row.classList.toggle('up', !!M && v > M[B.k] + 0.05);
      B.row.classList.toggle('down', !!M && v < M[B.k] - 0.05);
    }
    this.button();
  }

  // the big button, and the line under it
  button() {
    const b = this.sel, C = this.g.career;
    const act = $('ssAct'), note = $('ssNote');
    const mine = this.riding();
    act.className = 'go small';
    act.disabled = false;
    if (b === mine) {
      act.textContent = 'RIDING THIS';
      act.disabled = true;
      note.textContent = 'In the water, Q and E (the BOARD buttons on a phone) swap between your boards while you sit or paddle.';
    } else if (this.owns(b)) {
      act.textContent = 'RIDE THIS BOARD';
      note.textContent = b.price ? 'Yours to keep.' : 'Free: everyone has this one.';
    } else if (C.cash < b.price) {
      act.textContent = 'BUY ' + money(b.price);
      act.classList.add('poor');
      note.textContent = 'You need ' + money(b.price - C.cash) + ' more. Every wave you ride pays: the better the score, the more.';
    } else if (this.armed === b.id) {
      act.textContent = 'SURE? ' + money(b.price);
      act.classList.add('armed');
      note.textContent = 'Press again to buy it. It is yours to keep, on every map.';
    } else {
      act.textContent = 'BUY ' + money(b.price);
      note.textContent = edgeLine(b, mine);
    }
  }

  act() {
    const g = this.g, b = this.sel, C = g.career;
    if (!b) return;
    if (this.owns(b)) {
      if (g.surf.useBoard(b.id, true)) {
        const up = g.surf.rider && !g.surf.canSwap();
        g.showHint(`<b>${b.name}</b>. ${up ? 'It is under you the next time you sit on your board.' : b.about}`, 3.5);
      }
      this.renderList();
      this.pick(b.id);
      return;
    }
    if (C.cash < b.price) {
      g.toast('NOT YET', 'You need ' + money(b.price - C.cash) + ' more for the ' + b.short, 0);
      return;
    }
    if (this.armed !== b.id) {
      this.armed = b.id;
      this.button();
      return;
    }
    this.armed = null;
    const r = C.buyBoard(b.id);
    if (r === 'ok') {
      g.surf.useBoard(b.id, true);
      g.toast('NEW BOARD', 'The ' + b.short + ' is yours', 0);
      g.audio?.chime?.('lesson');
      if (g.state !== 'ride') g.refreshMenu?.();
    } else if (r === 'poor') g.toast('NOT YET', 'You need ' + money(b.price - C.cash) + ' more for the ' + b.short, 0);
    this.renderList();
    this.pick(b.id);
    this.doorNote();
  }
}

// what a board has over the one you ride, in a line (under the BUY button)
function edgeLine(b, mine) {
  const R = rate(b), M = rate(mine);
  const up = RATED.filter(([k]) => R[k] > M[k] + 0.4).sort((x, y) => R[y[0]] - M[y[0]] - (R[x[0]] - M[x[0]])).map(([, label]) => label.toLowerCase());
  if (!up.length) return 'Rides differently from your ' + mine.short + ': compare the bars.';
  return 'Better than your ' + mine.short + ' at ' + (up.length > 2 ? up.slice(0, -1).join(', ') + ' and ' + up[up.length - 1] : up.join(' and ')) + '.';
}
