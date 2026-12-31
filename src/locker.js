// CUSTOMISE: the pop-out screen for everything you can wear. Wraps, jet
// colours, decals, underglow, outfits and name tags, each as a picture tile:
// what you are wearing, what you own, and everything you can still get with
// how to get it (buy it, reach a level, master a ski, win it, find it in a
// crate). Tap one you own and it is on. Tap one you don't and you see it on
// your own craft before it is yours (game.tryOn: this screen only, nobody
// online sees it and it is never saved).
//
// The menu's panels step aside while it is open, so your craft is in full
// view beside the tiles (#lkStage is the clear space the menu camera aims
// at: main.js, menuCamera).
//
// What the season pass gives and what the Pearl shop sells are here too, each
// in a section of its own: a pass item says which tier it is on and takes you
// to it, a Pearl item says whether the shop has it in today (and is bought
// right here when it has). The pass and the shop are a tap away in the bar
// under the kinds (passui.js).
import { SHOP, RARITY } from './cosmetics.js';
import { passTier, seasonFor, TIER_AT } from './pass.js';
import { shopStock, nextIn } from './pearlshop.js';
import { SKIS } from './specs.js';
import { money } from './career.js';
import { MASTERY_TIERS } from './progress.js';
import { monthFor, dayNow, STREAK_DAYS } from './daily.js';

const $ = (id) => document.getElementById(id);
const hex = (c) => (typeof c === 'string' ? c : '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6));
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const TITLES = { wrap: 'WRAPS', jet: 'JET COLOUR', dec: 'DECALS', glow: 'UNDERGLOW', fit: 'OUTFITS', tag: 'NAME TAGS' };
const ONE = { wrap: 'wrap', jet: 'jet colour', dec: 'decal', glow: 'underglow', fit: 'outfit', tag: 'name tag' };
const STOCK = { wrap: 'Stock paint', jet: 'White water', dec: 'No decal', glow: 'No underglow', fit: 'Stock kit', tag: 'White' };
// the sections of a category, in the order they are shown
const SECTIONS = [
  ['win', 'TO WIN', 'Free for turning up: a riding streak, or the month’s challenge'],
  ['pass', 'SEASON PASS', 'Free on the season pass: you win them by riding'],
  ['shop', 'SHOP', 'Buy with cash. Some are free once you reach a level'],
  ['pearl', 'PEARL SHOP', 'Bought with Pearls. A few are in the shop each day'],
  ['mast', 'MASTERY', 'Master a ski to win its animated wrap, then its GOLD, DIAMOND and LEGEND editions'],
  ['crate', 'CRATES', 'Only found in Mystery Crates and Elite crates'],
];
const RARE = ['common', 'rare', 'epic', 'legendary', 'mythic'];
const sectionOf = (it) => (it.earn ? 'win' : it.pass ? 'pass' : it.pearls ? 'pearl' : it.mastery ? 'mast' : it.crate ? 'crate' : 'shop');
const PEARL = '<i class="pearl" aria-hidden="true"></i>';
const num = (n) => n.toLocaleString('en-US');
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/></svg>';

export class Locker {
  constructor(game) {
    this.game = game;
    this.kind = 'wrap';
    this.filter = 'all';
    this.sel = {}; // kind -> the item being looked at ('' is stock)
    this.armed = false;
    $('lkBack').addEventListener('click', () => this.close());
    $('lkAct').addEventListener('click', () => this.act());
    for (const cat of SHOP) {
      const b = el('button');
      b.type = 'button';
      b.dataset.kind = cat.kind;
      b.setAttribute('role', 'tab');
      b.append(el('b', '', TITLES[cat.kind] || cat.title), el('small'));
      b.addEventListener('click', () => this.show(cat.kind));
      $('lkCats').append(b);
    }
    for (const b of $('lkFilters').querySelectorAll('button[data-f]')) {
      b.addEventListener('click', () => {
        this.filter = b.dataset.f;
        this.draw();
      });
    }
    $('lkToPass').addEventListener('click', () => this.hop('pass'));
    $('lkToShop').addEventListener('click', () => this.hop('shop'));
  }

  // over to the season pass or the Pearl shop (passui.js)
  hop(which, arg) {
    this.close();
    this.game.pass.show(which, arg);
  }

  // is the Pearl shop selling it today? (pearlshop.js; worked out once a day)
  inToday(key) {
    const day = dayNow();
    if (this.stockDay !== day) {
      const s = shopStock(day);
      this.stockDay = day;
      this.stockNow = new Set([...s.featured, ...s.daily]);
    }
    return this.stockNow.has(key);
  }

  get isOpen() {
    return !$('locker').hidden;
  }

  open(kind) {
    const g = this.game;
    if (g.state !== 'menu') return;
    if (g.pass && g.pass.isOpen) g.pass.close();
    if (kind && SHOP.some((c) => c.kind === kind)) this.kind = kind;
    $('locker').hidden = false;
    $('menu').classList.add('in-locker');
    this.armed = false;
    this.draw();
    g.snapStage = true;
    const on = $('lkGrid').querySelector('[aria-pressed="true"]') || $('lkGrid').querySelector('.lk-item');
    if (on) on.focus({ preventScroll: true });
  }

  close() {
    if (!this.isOpen) return;
    const g = this.game;
    $('locker').hidden = true;
    $('menu').classList.remove('in-locker');
    this.armed = false;
    clearTimeout(this.armT);
    if (g.tryOn) {
      const kind = g.tryOn.kind;
      g.tryOn = null;
      g.afterStyle(kind);
    }
    this.sel = {};
    g.snapStage = true;
    g.refreshMenu();
  }

  show(kind) {
    if (this.kind === kind) return;
    this.kind = kind;
    this.armed = false;
    this.endTry();
    this.draw();
    $('lkGrid').scrollTop = 0;
  }

  // (the look tried on goes back to what you really wear)
  endTry() {
    const g = this.game;
    if (!g.tryOn) return;
    const kind = g.tryOn.kind;
    g.tryOn = null;
    g.afterStyle(kind);
  }

  // ------------------------------------------------------------ what there is
  // is this one listed at all? (the admin's own: the admin only; a retired
  // craft's wrap: whoever can still earn it; a month's wrap: while the month
  // is on, and for good once won; a tier edition: the best one you have, the
  // one you wear, and the next one to earn)
  listed(kind, it) {
    const C = this.game.career;
    if (it.admin) return !!C.isAdmin;
    const has = C.hasCos(kind, it.id);
    if (it.pass && !has) {
      const S = seasonFor(dayNow());
      if (!S || S.id !== it.pass) return false;
    }
    if (it.earn && it.earn !== 'streak') {
      const now = monthFor(dayNow());
      return has || !!(now && now.id === it.earn);
    }
    if (it.mastery) {
      const sk = SKIS.find((k) => k.id === it.mastery);
      if (sk && sk.retired && !C.owns(sk.id) && !has) return false;
      if (it.tier) {
        const m = C.mastery(it.mastery);
        return C.data.eq[kind] === it.id || it.tier === m.tier || (m.max && it.tier === m.tier + 1);
      }
    }
    return true;
  }

  // (what counts toward "you own 12 of 80": everything listed but the tier editions)
  counts(kind) {
    const C = this.game.career;
    let have = 0, all = 0;
    for (const it of SHOP.find((c) => c.kind === kind).items) {
      if (it.tier || it.admin || !this.listed(kind, it)) continue;
      all++;
      if (C.hasCos(kind, it.id)) have++;
    }
    return { have, all };
  }

  // where one stands: { state: worn | owned | buy | locked, label (on the
  // tile), how (a sentence), go (what the button does when it is locked) }
  status(kind, it) {
    const g = this.game, C = g.career;
    if (!it) return C.data.eq[kind] ? { state: 'owned', label: 'YOURS', how: 'What your craft came with.' } : { state: 'worn', label: 'WEARING', how: 'What your craft came with.' };
    if (C.hasCos(kind, it.id)) {
      return C.data.eq[kind] === it.id ? { state: 'worn', label: 'WEARING', how: 'You are wearing it. Everyone online sees it.' } : { state: 'owned', label: 'OWNED', how: 'Yours. Tap it to put it on.' };
    }
    if (it.earn) {
      const streak = it.earn === 'streak';
      const n = streak ? C.streakNow(dayNow()).n : 0;
      return { state: 'locked', label: g.howEarned(it), how: streak ? 'Ride ' + STREAK_DAYS + ' days in a row to win it' + (n ? ' (you are on day ' + Math.min(n, STREAK_DAYS) + ').' : '.') + ' It goes on jet skis and boats.' : 'Finish the month’s challenge to win it.', go: 'progress', goText: streak ? 'SEE YOUR STREAK' : 'SEE THE CHALLENGE' };
    }
    if (it.crate) {
      const have = C.data.crates + C.data.elite;
      return { state: 'locked', label: RARITY[it.crate].name, rarity: it.crate, how: 'A ' + RARITY[it.crate].name.toLowerCase() + ' crate item: open Mystery Crates to find it' + (it.crate === 'mythic' || it.crate === 'legendary' ? ' (Elite crates have far better odds).' : '.'), go: 'crate', goText: have ? 'OPEN A CRATE (' + have + ')' : 'GET CRATES' };
    }
    if (it.mastery) {
      const sk = SKIS.find((k) => k.id === it.mastery);
      const m = C.mastery(it.mastery);
      const tier = it.tier ? MASTERY_TIERS[it.tier - 1].name : '';
      const name = sk ? sk.name : 'that ski';
      return { state: 'locked', label: tier || 'MASTERY', how: (tier ? 'Take the ' + name + ' to ' + tier : 'Master the ' + name) + ' to win it' + (C.owns(it.mastery) ? ' (it is at M' + Math.min(m.lv, 10) + (m.tier ? ', ' + MASTERY_TIERS[m.tier - 1].name : ' of 10') + ').' : '. You do not own it yet.'), go: sk && g.inGarage(sk) ? 'ski' : '', goText: 'SEE THE ' + name.toUpperCase(), ski: sk };
    }
    if (it.pass) {
      const w = passTier(kind + ':' + it.id);
      const S = C.season(dayNow());
      if (!w || !S || w.s.id !== S.id) return { state: 'locked', label: 'PAST SEASON', how: 'Won on a season pass that has ended.' };
      const away = TIER_AT[w.t] - C.data.pass.pts;
      return { state: 'locked', label: 'PASS · TIER ' + w.t, how: 'Free at tier ' + w.t + ' of the ' + S.name + ' season pass' + (away > 0 ? ': ' + num(away) + (away === 1 ? ' point' : ' points') + ' to go.' : '.') + ' You win it by riding.', go: 'pass', goText: 'SEE IT ON THE PASS', tier: w.t };
    }
    if (it.pearls) {
      const key = kind + ':' + it.id;
      const R = RARITY[it.rar] || RARITY.common;
      const what = R.name[0] + R.name.slice(1).toLowerCase() + ' · ';
      if (this.inToday(key)) {
        const short = it.pearls - C.pearls;
        return { state: 'buy', cur: 'pearls', rarity: it.rar, html: PEARL + ' ' + num(it.pearls) + ' · IN TODAY', price: it.pearls, short, how: what + 'in the Pearl shop today for ' + num(it.pearls) + ' Pearls. You have ' + num(C.pearls) + (short > 0 ? '. The season pass pays more.' : '.') };
      }
      const d = nextIn(key, dayNow()) - dayNow();
      return { state: 'locked', rarity: it.rar, html: PEARL + ' ' + num(it.pearls), how: what + num(it.pearls) + ' Pearls in the Pearl shop. It is not in today' + (d === 1 ? ': back tomorrow.' : d > 1 ? ': back in ' + d + ' days.' : '. Everything comes back round.'), go: 'shop', goText: 'SEE THE PEARL SHOP' };
    }
    const free = it.lv && C.data.pr === 0;
    const short = it.price - C.cash;
    return { state: 'buy', label: money(it.price), price: it.price, short, how: 'Costs ' + money(it.price) + '. You have ' + money(C.cash) + '.' + (free ? ' Free at level ' + it.lv + ' (you are level ' + C.data.lv + ').' : '') };
  }

  // the little picture of one: { style, cls, text }
  swatch(kind, it) {
    const g = this.game;
    if (kind === 'wrap') {
      if (it && it.lights && !it.cw) {
        const c = it.lights.c;
        const dots = c.map((x, i) => `radial-gradient(circle at ${10 + (i * 80) / Math.max(1, c.length - 1)}% ${46 + Math.sin(i * 1.9) * 16}%, ${hex(x)} 0 5.5%, ${hex(x)}55 6% 11%, transparent 12%)`);
        return { style: dots.join(',') + ', linear-gradient(160deg, #10202b, #060d12)', cls: 'lights' };
      }
      if (it && it.paint) {
        const p = it.paint;
        return { style: `linear-gradient(115deg, ${hex(p.a)} 0%, ${hex(p.b)} 28%, ${hex(p.c)} 50%, ${hex(p.b)} 72%, ${hex(p.a)} 100%)`, cls: 'paint' + (it.tier ? ' tier' + it.tier : '') };
      }
      const cw = it ? it.cw : g.spec.colorways[g.cwIndex[g.spec.id] || 0] || g.spec.colorways[0];
      return { style: `linear-gradient(118deg, ${hex(cw.deck)} 0 46%, ${hex(cw.accent)} 46% 55%, ${hex(cw.trim)} 55% 60%, ${hex(cw.hull)} 60% 100%)`, cls: it && it.finish ? 'fin-' + it.finish : '' };
    }
    if (kind === 'jet' && it && it.cycle) {
      return { style: `radial-gradient(120% 95% at 50% 112%, transparent 0 66%, #06202c 67%), linear-gradient(90deg, ${it.cycle.map(hex).join(', ')}), linear-gradient(#0c3346, #06202c)`, cls: 'cycle' };
    }
    if (kind === 'jet') {
      const c = it ? hex(it.color) : '#ffffff';
      return { style: `radial-gradient(120% 95% at 50% 112%, ${c} 0, ${c}99 34%, transparent 68%), linear-gradient(#0c3346, #06202c)`, cls: '' };
    }
    if (kind === 'dec') {
      if (!it) return { style: 'linear-gradient(#141a20, #0c1116)', cls: 'none' };
      const c = hex(it.color), c2 = hex(it.c2 ?? it.color);
      return { style: `linear-gradient(90deg, transparent 8%, ${c2} 50%, transparent 92%) center 54% / 100% 7% no-repeat, linear-gradient(90deg, ${c}00, ${c} 28%, ${c} 72%, ${c}00) center 54% / 100% 24% no-repeat, linear-gradient(#141a20, #0c1116)`, cls: '' };
    }
    if (kind === 'glow') {
      if (!it) return { style: 'linear-gradient(#20282f, #20282f) center 42% / 58% 22% no-repeat, linear-gradient(#0d1318, #080c10)', cls: 'none' };
      const c = hex(it.color);
      return { style: `linear-gradient(#20282f, #20282f) center 42% / 58% 22% no-repeat, radial-gradient(62% 38% at 50% 74%, ${c} 0, ${c}66 46%, transparent 76%), linear-gradient(#0d1318, #080c10)`, cls: '' };
    }
    if (kind === 'fit') {
      if (!it) return { style: 'linear-gradient(90deg, #1b3f8a 0 36%, #e9eef2 36% 44%, #1b3f8a 44% 62%, #14181d 62% 100%)', cls: '' };
      const k = it.kit || {};
      return { style: `linear-gradient(90deg, ${hex(k.vest ?? it.color)} 0 36%, ${hex(k.panel ?? it.color)} 36% 44%, ${hex(k.vest ?? it.color)} 44% 62%, ${hex(k.shorts ?? '#14181d')} 62% 88%, ${hex(k.shortsPanel ?? k.stripe ?? it.color)} 88% 100%)`, cls: '' };
    }
    // a name tag: your name, in its colour
    return { style: 'linear-gradient(#0f1a22, #0a1218)', cls: 'tagname', text: g.mp.nick || 'Rider', color: it ? hex(it.color) : '#ffffff', fx: (it && it.fx) || '' };
  }

  // can the craft you are on show this kind? (a sentence if not)
  cannotShow(kind) {
    const g = this.game, s = g.spec;
    const ski = !s.boat && !s.car;
    if (kind === 'wrap' || kind === 'dec' || kind === 'glow') return ski ? '' : (kind === 'wrap' ? 'Wraps go' : kind === 'dec' ? 'Decals go' : 'Underglow goes') + ' on jet skis and stand-ups' + (kind === 'wrap' ? ' (the strings of lights go on boats too)' : '') + '. You are on the ' + s.name + ', so pick a ski in the garage to see ' + (kind === 'glow' ? 'it' : 'them') + ' here.';
    if (kind === 'jet') return s.car ? 'Jet colours are for the water. You are on the ' + s.name + '.' : '';
    if (kind === 'fit') return s.car ? 'Outfits show on the water. You are on the ' + s.name + '.' : '';
    return '';
  }

  // ------------------------------------------------------------------ drawing
  draw() {
    const g = this.game, C = g.career;
    const kind = this.kind;
    this.key = [C.cash, C.pearls, C.data.pass.pts, dayNow(), C.data.cos.length, JSON.stringify(C.data.eq), C.data.lv, C.data.pr, C.data.crates, C.data.elite, g.spec.id, g.mp.nick].join('|');
    const cat = SHOP.find((c) => c.kind === kind);
    // the top: what you own of it all
    let have = 0, all = 0;
    for (const b of $('lkCats').children) {
      const n = this.counts(b.dataset.kind);
      have += n.have;
      all += n.all;
      b.lastChild.textContent = n.have + '/' + n.all;
      b.setAttribute('aria-selected', b.dataset.kind === kind ? 'true' : 'false');
    }
    $('lkSum').textContent = 'You own ' + have + ' of ' + all + ' · everyone online sees your style';
    $('lkCash').textContent = money(C.cash);
    $('lkPearls').textContent = num(C.pearls);
    for (const b of $('lkFilters').querySelectorAll('button[data-f]')) b.setAttribute('aria-pressed', b.dataset.f === this.filter ? 'true' : 'false');

    const worn = C.data.eq[kind] || '';
    if (this.sel[kind] === undefined) this.sel[kind] = worn;
    const sel = this.sel[kind];
    const grid = $('lkGrid');
    const keep = grid.scrollTop;
    grid.textContent = '';
    const why = this.cannotShow(kind);
    if (why) grid.append(el('p', 'lk-warn', why));
    const tile = (it) => {
      const id = it ? it.id : '';
      const st = this.status(kind, it);
      const b = el('button', 'lk-item');
      b.type = 'button';
      b.dataset.id = id;
      b.dataset.state = st.state;
      if (it && (it.crate || it.rar)) b.dataset.rarity = it.crate || it.rar;
      if (it && it.tier) b.dataset.tier = it.tier;
      if (st.cur) b.dataset.cur = st.cur;
      b.setAttribute('aria-pressed', st.state === 'worn' ? 'true' : 'false');
      if (id === sel) b.classList.add('sel');
      const sw = this.swatch(kind, it);
      const s = el('span', 'lk-sw ' + sw.cls);
      s.style.background = sw.style;
      if (sw.text) {
        const t = el('i', '', sw.text);
        t.style.color = sw.color;
        if (sw.fx) t.dataset.fx = sw.fx;
        s.append(t);
      }
      if (st.state === 'locked') s.insertAdjacentHTML('beforeend', '<em class="lk-lock">' + LOCK + '</em>');
      const moves = it && it.kit && it.kit.fx;
      if (it && (it.paint || it.lights || it.cycle || it.fx !== undefined || moves) && st.state !== 'worn') s.append(el('em', 'lk-anim', moves ? 'MOVES' : 'ANIMATED'));
      if (st.state === 'worn') s.append(el('em', 'lk-on', 'ON'));
      const lab = el('small');
      if (st.html) lab.innerHTML = st.html;
      else lab.textContent = st.label;
      b.append(s, el('b', '', it ? it.name : STOCK[kind]), lab);
      b.addEventListener('click', () => this.pick(id));
      return b;
    };
    const want = (it) => {
      if (this.filter === 'all') return true;
      const own = !it || C.hasCos(kind, it.id);
      return this.filter === 'own' ? own : !own;
    };
    const items = cat.items.filter((it) => this.listed(kind, it));
    let shown = 0;
    for (const [key, title, note] of SECTIONS) {
      let list = items.filter((it) => sectionOf(it) === key);
      if (key === 'crate') list.sort((a, b) => RARE.indexOf(a.crate) - RARE.indexOf(b.crate));
      // (the pass in the order it is won; the Pearl shop with what is in today first)
      if (key === 'pass') list.sort((a, b) => ((passTier(kind + ':' + a.id) || {}).t || 99) - ((passTier(kind + ':' + b.id) || {}).t || 99));
      if (key === 'pearl') list.sort((a, b) => (this.inToday(kind + ':' + b.id) ? 1 : 0) - (this.inToday(kind + ':' + a.id) ? 1 : 0) || RARE.indexOf(a.rar) - RARE.indexOf(b.rar));
      list = list.filter(want);
      // (what your craft came with leads the shop)
      const stock = key === 'shop' && want(null);
      if (!list.length && !stock) continue;
      const got = list.filter((it) => C.hasCos(kind, it.id)).length;
      const h = el('h4', 'lk-sec');
      h.append(el('b', '', title), el('small', '', note), el('i', '', got + '/' + list.length));
      const box = el('div', 'lk-tiles');
      if (stock) box.append(tile(null));
      for (const it of list) box.append(tile(it));
      grid.append(h, box);
      shown += list.length + (stock ? 1 : 0);
    }
    if (!shown) grid.append(el('p', 'lk-empty', this.filter === 'own' ? 'Nothing here is yours yet.' : 'You have every one of these.'));
    grid.scrollTop = keep;
    this.foot();
  }

  // the bar along the bottom: the one you are looking at, and what to do
  foot() {
    const g = this.game;
    const kind = this.kind, id = this.sel[kind] || '';
    const it = id ? SHOP.find((c) => c.kind === kind).items.find((x) => x.id === id) : null;
    const st = this.status(kind, it);
    this.selSt = st;
    $('lkSelName').textContent = it ? it.name : STOCK[kind];
    const tag = $('lkSelTag');
    const rar = it && (it.crate || it.rar);
    tag.hidden = !(it && (rar || it.tier));
    tag.textContent = rar ? RARITY[rar].name : it && it.tier ? MASTERY_TIERS[it.tier - 1].name : '';
    tag.style.color = rar ? RARITY[rar].color : it && it.tier ? MASTERY_TIERS[it.tier - 1].color : '';
    $('lkSelHow').textContent = st.how;
    const b = $('lkAct');
    b.classList.toggle('arm', this.armed);
    b.classList.toggle('buy', st.state === 'buy');
    b.classList.toggle('prl', st.cur === 'pearls');
    if (st.state === 'worn') {
      b.textContent = it ? 'TAKE IT OFF' : 'WEARING';
      b.disabled = !it;
    } else if (st.state === 'owned') {
      b.textContent = 'WEAR IT';
      b.disabled = false;
    } else if (st.state === 'buy' && st.cur === 'pearls') {
      b.innerHTML = st.short > 0 ? PEARL + num(st.short) + ' MORE TO GO' : (this.armed ? 'SURE? BUY · ' : 'BUY · ') + PEARL + num(st.price);
      b.disabled = st.short > 0;
    } else if (st.state === 'buy') {
      b.textContent = st.short > 0 ? 'NEED ' + money(st.short) + ' MORE' : this.armed ? 'SURE? BUY FOR ' + money(st.price) : 'BUY ' + money(st.price);
      b.disabled = st.short > 0;
    } else {
      b.textContent = st.go ? st.goText : 'LOCKED';
      b.disabled = !st.go;
    }
    // (on your craft right now, but not yours)
    const trying = !!g.tryOn && g.tryOn.kind === kind && g.tryOn.id === id;
    $('lkTry').hidden = !trying;
    $('lkTry').textContent = trying ? (kind === 'jet' || kind === 'tag' ? 'PREVIEW · ' : 'TRYING ON · ') + (it ? it.name.toUpperCase() : '') + ' · NOT YOURS YET' : '';
    this.fillPlate($('lkPlate'), kind, it);
  }

  // what a still craft cannot show: your name as everyone sees it over you,
  // and the water your ski throws when you ride (the pass and the shop use
  // this too, with a plate of their own)
  fillPlate(plate, kind, it) {
    const g = this.game;
    plate.hidden = kind !== 'tag' && kind !== 'jet';
    if (plate.hidden) return;
    plate.textContent = '';
    plate.dataset.kind = kind;
    if (kind === 'tag') {
      const d = g.career.data;
      const name = el('b', '', (g.mp.nick || 'Rider').toUpperCase());
      name.style.color = it ? hex(it.color) : '';
      if (it && it.fx) name.dataset.fx = it.fx;
      const row = el('span', 'lk-plate-name');
      row.append(el('i', '', (d.pr ? '★' + d.pr + ' ' : '') + 'LV ' + d.lv), name);
      plate.append(row, el('small', '', 'Your name over your craft, as everyone else sees it'));
    } else {
      const sw = this.swatch('jet', it);
      const s = el('span', 'lk-sw ' + sw.cls);
      s.style.background = sw.style;
      plate.append(s, el('small', '', it && it.cycle ? 'The water your ski throws, changing colour as you ride' : 'The water your ski throws. You see it when you ride'));
    }
  }

  // ------------------------------------------------------------------ doing
  // tap a tile: one you own goes on; one you don't is tried on your craft
  pick(id) {
    const g = this.game, C = g.career, kind = this.kind;
    this.armed = false;
    clearTimeout(this.armT);
    this.sel[kind] = id;
    if (!id || C.hasCos(kind, id)) {
      g.tryOn = null;
      C.wear(kind, id || null);
      g.afterStyle(kind);
    } else {
      g.tryOn = { kind, id };
      g.afterStyle(kind);
    }
    this.draw();
    const b = $('lkGrid').querySelector('.lk-item.sel');
    if (b) b.focus({ preventScroll: true });
  }

  // the big button
  act() {
    const g = this.game, C = g.career, kind = this.kind;
    const id = this.sel[kind] || '';
    const st = this.selSt || {};
    if (st.state === 'worn' && id) return this.pick('');
    if (st.state === 'owned') return this.pick(id);
    if (st.state === 'buy') {
      if (st.short > 0) return;
      // (a second press, so a slip buys nothing)
      if (!this.armed) {
        this.armed = true;
        this.foot();
        clearTimeout(this.armT);
        this.armT = setTimeout(() => {
          this.armed = false;
          if (this.isOpen) this.foot();
        }, 4000);
        return;
      }
      this.armed = false;
      clearTimeout(this.armT);
      const it = SHOP.find((c) => c.kind === kind).items.find((x) => x.id === id);
      const r = C.buyCos(kind, id);
      if (r === 'poor') g.toast('NOT YET', it.pearls ? 'You need ' + num(it.pearls - C.pearls) + ' more Pearls for ' + it.name + '. The season pass pays them' : 'You need ' + money(it.price - C.cash) + ' more for ' + it.name, 0);
      else if (r === 'gone') g.toast('GONE FOR NOW', it.name + ' has left the shop. Everything comes back round', 0);
      else if (r === 'ok') g.toast('NEW ' + ONE[kind].toUpperCase(), it.name + ' is yours, and it is on', 0);
      g.tryOn = null;
      g.afterStyle(kind);
      this.draw();
      return;
    }
    if (st.go === 'crate') {
      this.close();
      if (C.data.elite > 0) g.openCrate('elite');
      else if (C.data.crates > 0) g.openCrate();
      else {
        g.showTab('style');
        g.showHint('Ride for 15 minutes for a free crate, earn them from mastery, the trick book and challenges, or buy one here.', 4);
      }
    } else if (st.go === 'pass') {
      this.hop('pass', st.tier);
    } else if (st.go === 'shop') {
      this.hop('shop');
    } else if (st.go === 'progress') {
      this.close();
      g.showTab('progress');
    } else if (st.go === 'ski' && st.ski) {
      this.close();
      g.showTab('garage');
      g.selectSki(SKIS.indexOf(st.ski));
    }
  }

  // (cash or what you own changed while it was open)
  refresh() {
    if (!this.isOpen) return;
    const C = this.game.career, d = C.data;
    const key = [C.cash, C.pearls, d.pass.pts, dayNow(), d.cos.length, JSON.stringify(d.eq), d.lv, d.pr, d.crates, d.elite, this.game.spec.id, this.game.mp.nick].join('|');
    if (key === this.key) return;
    this.draw();
  }

  // for the STYLE tab: each kind, what you wear of it and how many you own
  summary() {
    const C = this.game.career;
    return SHOP.map((cat) => {
      const id = C.data.eq[cat.kind] || '';
      const it = id && C.hasCos(cat.kind, id) ? cat.items.find((x) => x.id === id) : null;
      return { kind: cat.kind, title: TITLES[cat.kind] || cat.title, it, name: it ? it.name : STOCK[cat.kind], sw: this.swatch(cat.kind, it), ...this.counts(cat.kind) };
    });
  }
}
