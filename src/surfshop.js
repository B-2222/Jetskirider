// The surf shop: every surfboard there is, what each one is good at, and the
// ones you can buy. A pop-out screen in the look of CUSTOMISE and the Pearl
// shop (the lk- styles in style.css; its own are one block at the end): the
// boards as tiles on the left, and in the clear space the board you are
// looking at, over its six bars.
//
// In the garage it is one of the menu's pop-out screens (main.js popOut): the
// board is a model, turning where the craft usually sits. On the water (the
// board's name in the surfing panel) the same screen lies over the game, with
// a picture of the board in place of the model.
//
// It makes its own page elements. Its ways in from the garage are in
// index.html: SURF SHOP in the bar at the top and in the STYLE tab, and the
// buttons that hop here from CUSTOMISE and the Pearl shop. It changes nothing
// about how a board rides: it shows the numbers surfboards.js has, and buys
// and picks boards through career.js and surfmode.js.

import * as THREE from 'three';
import { BOARDS, TIERS, RATED, rate, halfWidth, boardPaint } from './surfboards.js';
import { buildBoard } from './surfmodel.js';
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
// (what each shelf of the shop is, under its heading)
const SHELF = ['Everyone has these four', 'A first step up: each a little better at one thing', 'Made for one job, and clearly better at it', 'The best there are: hours and hours of waves each'];
const FOV = 34; // the camera's, when it looks at a board (main.js menuCamera)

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

// (the little pictures on the buttons that hop between the pop-out screens)
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const SHIRT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 3.5 12 5.2l3.5-1.7 5 3.8-2.8 3.2-1.9-1.3V21H8.2V9.2l-1.9 1.3-2.8-3.2z"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.6l-5.2 2.8 1-5.9L3.5 9.4l5.9-.8z"/></svg>';
const BAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8.5h14l-1.1 11.5H6.1z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/></svg>';

export class SurfShop {
  constructor(game) {
    this.g = game;
    this.where = ''; // 'menu': a pop-out screen of the garage; 'ride': over the game; '': shut
    this.sel = null; // the board being looked at
    this.armed = false; // BUY pressed once: press again to pay
    this.model = null; // (in the garage) the board on show
    this.spin = 0;
    const box = el('div');
    box.id = 'surfShop';
    box.hidden = true;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-labelledby', 'ssTitle');
    box.innerHTML = `<div class="lk-panel ss-panel">
      <header class="lk-top">
        <button class="ms-back" id="ssBack" type="button" aria-label="Back">${BACK}<span>BACK</span></button>
        <div class="lk-head"><h2 id="ssTitle">SURF SHOP</h2><p id="ssSum"></p></div>
        <b class="lk-cash" id="ssCash" title="Your cash">$0</b>
      </header>
      <div class="lk-filters ss-bar">
        <span class="hops"><button type="button" class="hop" id="ssToLocker">${SHIRT}<span>CUSTOMISE</span></button><button type="button" class="hop" id="ssToPass">${STAR}<span><i>SEASON </i>PASS</span></button><button type="button" class="hop" id="ssToShop">${BAG}<span><i>PEARL </i>SHOP</span></button></span>
        <small class="ss-tip">Sitting or paddling, <kbd>Q</kbd> and <kbd>E</kbd> (BOARD on a phone) swap between your boards</small>
      </div>
      <div class="lk-grid" id="ssGrid"></div>
      <footer class="lk-foot">
        <div class="lk-sel"><span><b id="ssSelName"></b><i id="ssSelTag"></i></span><small id="ssSelHow"></small></div>
        <button class="lk-act" id="ssAct" type="button">BUY</button>
      </footer>
    </div>
    <div class="lk-stage ss-stage" id="ssStage">
      <div class="ss-clear" id="ssClear"><div class="ss-pic" id="ssPic"></div></div>
      <div class="ss-card" id="ssCard">
        <div class="ss-name"><b id="ssName"></b><span class="ss-tier" id="ssTier"></span></div>
        <div class="ss-facts" id="ssFacts"></div>
        <p class="ss-about" id="ssAbout"></p>
        <div class="ss-bars" id="ssBars"></div>
      </div>
    </div>`;
    $('app').appendChild(box);
    this.box = box;
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    // (over the game: a tap beside the panel shuts it)
    $('ssStage').addEventListener('click', () => this.close());
    $('ssBack').addEventListener('click', () => this.close());
    $('ssAct').addEventListener('click', () => this.act());
    $('ssGrid').addEventListener('click', (e) => {
      const b = e.target.closest('.lk-item');
      if (b) this.pick(b.dataset.id);
    });
    // across to the other pop-out screens, and from them to here
    const hop = (id, go) => {
      const b = $(id);
      if (b) b.addEventListener('click', go);
    };
    hop('ssToLocker', () => (this.close(), this.g.locker.open()));
    hop('ssToPass', () => (this.close(), this.g.pass.show('pass')));
    hop('ssToShop', () => (this.close(), this.g.pass.show('shop')));
    for (const id of ['lkToSurf', 'shToSurf', 'btnStyleSurf']) hop(id, () => this.open());
    // the six bars: made once, filled in by pick()
    this.bars = RATED.map(([k, label]) => {
      const row = el('div', 'ss-bar-row');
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
    // (the STYLE tab's way in wears a board. A copy: the tile's own picture of
    // it is one canvas, and a canvas can only be in one place)
    const pic = $('styleSurfPic');
    if (pic) {
      const from = boardPicture(BOARDS.find((b) => b.id === 'willy') || BOARDS[0], 264, 68);
      const cv = document.createElement('canvas');
      cv.width = from.width;
      cv.height = from.height;
      cv.getContext('2d').drawImage(from, 0, 0);
      pic.appendChild(cv);
    }
    // and from the water: the board's name in the surfing panel
    const name = $('surfBoard');
    if (name) {
      name.classList.add('ss-link');
      name.title = 'Your boards and the surf shop';
      name.addEventListener('pointerdown', (e) => e.stopPropagation());
      name.addEventListener('click', () => this.open());
    }
    this.note();
  }

  get isOpen() {
    return !!this.where;
  }

  // open as one of the garage's pop-out screens (main.js popOpen)
  get inMenu() {
    return this.where === 'menu';
  }

  owns(b) {
    return this.g.surf.owns(b);
  }

  // the board you are on (or will be, next time you grab one)
  riding() {
    return this.g.surf.myBoard();
  }

  // how many of the shop's boards are yours, in a line (the STYLE tab's way in)
  note() {
    const shop = BOARDS.filter((b) => b.price > 0);
    const have = shop.filter((b) => this.owns(b)).length;
    const n = $('styleSurfNote');
    if (n) n.textContent = have ? `You have ${have} of ${shop.length} shop boards · riding the ${this.riding().short}` : `${shop.length} surfboards that really ride better`;
    return have;
  }

  // id: the board to show first (else the one you ride)
  open(id) {
    const g = this.g;
    if (g.surfSchool && g.surfSchool.on) return g.showHint('Finish or leave Surf School first (✕ on the card).', 2.4);
    if (g.photo && g.photo.on) return;
    const menu = g.state === 'menu';
    if (this.where && this.where !== (menu ? 'menu' : 'ride')) this.close();
    if (menu) {
      if (g.locker && g.locker.isOpen) g.locker.close();
      if (g.pass && g.pass.isOpen) g.pass.close();
      $('menu').classList.add('in-locker');
      g.snapStage = true;
    } else {
      g.closeChat?.();
      g.closeRaces?.();
    }
    this.where = menu ? 'menu' : 'ride';
    this.box.dataset.where = this.where;
    this.box.hidden = false;
    this.armed = false;
    clearTimeout(this.armT);
    this.sel = (id && BOARDS.find((b) => b.id === id)) || this.sel || this.riding();
    this.draw();
    const on = $('ssGrid').querySelector('.lk-item.sel');
    if (on) {
      on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      on.focus({ preventScroll: true });
      if (g.input.usingGamepad) g.setPadFocus(on);
    }
  }

  close() {
    if (!this.where) return;
    const g = this.g, menu = this.where === 'menu';
    this.where = '';
    this.box.hidden = true;
    this.armed = false;
    clearTimeout(this.armT);
    this.drop();
    this.note();
    if (menu) {
      $('menu').classList.remove('in-locker');
      g.snapStage = true;
      if (g.state === 'menu') g.refreshMenu();
    }
  }

  // (cash or what you own changed while it is open)
  refresh() {
    if (this.where) this.draw();
  }

  // ------------------------------------------------------------------ the tiles
  draw() {
    const g = this.g, C = g.career;
    const grid = $('ssGrid'), mine = this.riding();
    const keep = grid.scrollTop;
    grid.textContent = '';
    for (let t = 0; t < TIERS.length; t++) {
      const list = BOARDS.filter((b) => (b.tier || 0) === t);
      if (!list.length) continue;
      const h = el('h4', 'lk-sec t' + t);
      h.append(el('b', '', t ? TIERS[t] + ' BOARDS' : 'FREE BOARDS'), el('small', '', SHELF[t] || ''), el('i', '', t ? list.filter((b) => this.owns(b)).length + '/' + list.length : ''));
      const tiles = el('div', 'lk-tiles');
      for (const b of list) {
        const own = this.owns(b);
        const it = el('button', 'lk-item ss-item t' + t);
        it.type = 'button';
        it.dataset.id = b.id;
        it.dataset.state = b === mine ? 'worn' : own ? 'owned' : C.cash >= b.price ? 'buy' : 'poor';
        const sw = el('span', 'lk-sw ss-sw');
        sw.appendChild(boardPicture(b, 264, 68));
        if (b === mine) sw.appendChild(el('i', 'lk-on', 'ON'));
        it.append(sw, el('b', '', b.short), el('small', '', b === mine ? 'RIDING' : own ? (b.price ? 'YOURS' : 'FREE') : money(b.price)));
        it.classList.toggle('sel', b === this.sel);
        tiles.appendChild(it);
      }
      grid.append(h, tiles);
    }
    grid.scrollTop = keep;
    $('ssCash').textContent = money(C.cash);
    const shop = BOARDS.filter((b) => b.price > 0);
    const have = shop.filter((b) => this.owns(b)).length;
    $('ssSum').textContent = (have ? `You own ${have} of ${shop.length} shop boards` : `${shop.length} boards that really ride better`) + ' · riding the ' + mine.short;
    this.show();
  }

  pick(id) {
    const b = BOARDS.find((x) => x.id === id) || BOARDS[0];
    if (this.sel !== b) {
      this.armed = false;
      clearTimeout(this.armT);
    }
    this.sel = b;
    for (const r of $('ssGrid').querySelectorAll('.lk-item')) r.classList.toggle('sel', r.dataset.id === b.id);
    this.show();
  }

  // the board being looked at: its card, its bars, the footer, and the model
  show() {
    const b = this.sel || this.riding();
    const t = b.tier || 0;
    $('ssName').textContent = b.name;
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
    // (in the garage the board itself is there, turning: over the game, its picture)
    const pic = $('ssPic');
    pic.textContent = '';
    if (this.where === 'ride') pic.appendChild(boardPicture(b, 720, 150));
    else if (this.where === 'menu') this.stand(b);
    this.foot();
  }

  // the footer: the board's name, a line about it, and the big button
  foot() {
    const b = this.sel, C = this.g.career;
    if (!b) return;
    const t = b.tier || 0;
    $('ssSelName').textContent = b.name;
    const tag = $('ssSelTag');
    tag.textContent = t ? TIERS[t] : 'FREE';
    tag.className = 't' + t;
    const act = $('ssAct'), how = $('ssSelHow');
    const mine = this.riding();
    const short = b.price - C.cash;
    act.disabled = false;
    act.classList.toggle('buy', !this.owns(b));
    act.classList.toggle('arm', this.armed && !this.owns(b));
    if (b === mine) {
      act.textContent = 'RIDING';
      act.disabled = true;
      how.textContent = b.price ? 'Yours, and the one you paddle out on.' : 'Free, and the one you paddle out on.';
    } else if (this.owns(b)) {
      act.textContent = 'RIDE THIS BOARD';
      how.textContent = (b.price ? 'Yours to keep. ' : 'Free: everyone has this one. ') + edgeLine(b, mine);
    } else if (short > 0) {
      act.textContent = 'NEED ' + money(short) + ' MORE';
      act.disabled = true;
      how.textContent = 'Every wave you ride pays: the better the score, the more. ' + edgeLine(b, mine);
    } else if (this.armed) {
      act.textContent = 'SURE? BUY FOR ' + money(b.price);
      how.textContent = 'Press again to buy it. It is yours to keep, on every map.';
    } else {
      act.textContent = 'BUY ' + money(b.price);
      how.textContent = edgeLine(b, mine);
    }
  }

  act() {
    const g = this.g, b = this.sel, C = g.career;
    if (!b) return;
    if (this.owns(b)) {
      if (g.surf.useBoard(b.id, true)) {
        const up = g.surf.rider && !g.surf.canSwap();
        if (this.where === 'ride') g.showHint(`<b>${b.name}</b>. ${up ? 'It is under you the next time you sit on your board.' : b.about}`, 3.5);
      }
      this.draw();
      return;
    }
    if (C.cash < b.price) return;
    // (a second press, so a slip buys nothing)
    if (!this.armed) {
      this.armed = true;
      this.foot();
      clearTimeout(this.armT);
      this.armT = setTimeout(() => {
        this.armed = false;
        if (this.where) this.foot();
      }, 4000);
      return;
    }
    this.armed = false;
    clearTimeout(this.armT);
    const r = C.buyBoard(b.id);
    if (r === 'ok') {
      g.surf.useBoard(b.id, true);
      g.toast('NEW BOARD', 'The ' + b.short + ' is yours', 0);
      g.audio?.chime?.('lesson');
    } else if (r === 'poor') g.toast('NOT YET', 'You need ' + money(b.price - C.cash) + ' more for the ' + b.short, 0);
    this.draw();
    this.note();
  }

  // ------------------------------------------- the board on show, in the garage
  // A model of the board you are looking at, held up over your craft where
  // the menu's camera can see nothing else, turning about its own length.
  stand(b) {
    const g = this.g;
    if (this.model && this.model.userData.id === b.id) return;
    this.drop(true);
    if (!this.pivot) {
      this.pivot = new THREE.Group();
      // (its length is the model's x: tipped up or laid flat first, then turned to face you)
      this.pivot.rotation.order = 'YZX';
    }
    const m = buildBoard(b);
    m.userData.id = b.id;
    this.model = m;
    this.lit = -1;
    this.pivot.add(m);
    if (!this.pivot.parent) {
      // (over the craft, high enough that the camera sees only sea and sky behind it)
      const p = g.phys;
      this.pivot.position.set(p.px, p.py + 5.4, p.pz);
      this.bear = g.cam.orbit || 0;
      this.spin = Math.PI / 2;
      g.scene.add(this.pivot);
      // (the race circle's floating sign and its green light would stand beside
      // the board: a new rider's craft is parked right at the circle)
      const cg = g.race && g.race.circleGroup;
      if (cg) {
        this.sign = cg.visible;
        cg.visible = false;
      }
    }
  }

  // (swap: another board is about to stand there, so the place is kept)
  drop(swap) {
    if (this.model) {
      const mats = new Set();
      this.model.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) mats.add(m);
      });
      // (their pictures are kept: surfmodel.js paints each board's once)
      for (const m of mats) m.dispose();
      this.pivot.remove(this.model);
      this.model = null;
    }
    if (!swap && this.pivot && this.pivot.parent) {
      this.pivot.parent.remove(this.pivot);
      const cg = this.g.race && this.g.race.circleGroup;
      if (cg && this.sign !== undefined) cg.visible = this.sign;
      this.sign = undefined;
    }
  }

  // For the menu's camera (main.js popOut and menuCamera): the clear space to
  // aim at, and this screen, which says where to stand.
  stage() {
    return { stage: $('ssClear'), kind: 'board', board: this };
  }

  // Where the menu's camera stands (des) and looks (lookAt) to fill the clear
  // space sr (a DOMRect, or null) with the board. Called every frame while
  // the shop is open in the garage: it also turns the board. False: no board.
  camera(des, lookAt, sr, dt) {
    const m = this.model, b = this.sel;
    if (!m || !b || !this.pivot.parent) return false;
    const g = this.g;
    const H = innerHeight;
    const w = sr ? sr.width : innerWidth * 0.5, h = sr ? sr.height : H * 0.6;
    // how far back, to fit its length one way and its width the other
    const k = 2 * Math.tan((FOV * Math.PI) / 360);
    const fit = (long, wide, room) => Math.max((b.L * room * H) / (long * k), (0.95 * H) / (wide * k));
    // (standing on its tail; lying across where the space is short and wide, as on a phone)
    const flat = h < 320 && w > h;
    const d = clamp(flat ? fit(w, h, 1.12) : fit(h, w, 1.24), 2.6, 40);
    const at = this.pivot.position, a = this.bear;
    des.set(at.x + Math.cos(a) * d, at.y + d * 0.03, at.z + Math.sin(a) * d);
    lookAt.copy(at);
    // its nose up (leaning a little) or to your right, and its deck to you first
    this.pivot.rotation.set(0, Math.PI / 2 - a, flat ? 0.05 : Math.PI / 2 - 0.1);
    // (turning about its own length: slowly past its deck and its bottom, quickly past its rails)
    this.spin += dt * 0.6;
    m.rotation.x = this.spin + 0.36 * Math.sin(2 * this.spin);
    // (lit by the sky like everything else, but never left in the dark)
    const lit = Math.max(0.55, g.sky.time.ambient * 1.05);
    if (lit !== this.lit) {
      this.lit = lit;
      m.traverse((o) => {
        for (const mt of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) if ('envMapIntensity' in mt) mt.envMapIntensity = lit;
      });
    }
    return true;
  }
}

// what a board has over the one you ride, in a line (under its name)
function edgeLine(b, mine) {
  if (b === mine) return '';
  const R = rate(b), M = rate(mine);
  const up = RATED.filter(([k]) => R[k] > M[k] + 0.4).sort((x, y) => R[y[0]] - M[y[0]] - (R[x[0]] - M[x[0]])).map(([, label]) => label.toLowerCase());
  if (!up.length) return 'Rides differently from your ' + mine.short + ': compare the bars.';
  return 'Better than your ' + mine.short + ' at ' + (up.length > 2 ? up.slice(0, -1).join(', ') + ' and ' + up[up.length - 1] : up.join(' and ')) + '.';
}
