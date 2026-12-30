// The season pass and the Pearl shop in the game. Each is a pop-out screen of
// its own, in the same style as the map screen and CUSTOMISE (locker.js):
//
//   SEASON PASS  you and your craft in the middle, the tiers along the bottom.
//                Tap a tier and its reward is on you; the card beside you says
//                what it is, how far off it is and puts it on once it is won.
//   PEARL SHOP   what is in today (a FEATURED row and a TODAY set that change
//                by the day, pearlshop.js) as picture tiles, each seen on you
//                before you buy it.
//
// Both use the menu's own try-on (game.tryOn: this screen only, never saved or
// sent) and, for what a still craft cannot show, the moving preview
// (tryon.js). Also here: the pass card beside PLAY and the toasts when a tier
// is reached on the water. The rules are in pass.js and the save's side of it
// in career.js.

import { dayNow } from './daily.js';
import { itemOf, RARITY } from './cosmetics.js';
import { shopStock, msToDaily, msToFeatured } from './pearlshop.js';
import { TIERS, TIER_AT, PASS_TOTAL, BONUS_PTS, BONUS_PEARLS, PTS, PASS_DAY_MAX, PEARLS, tierOf, passTier } from './pass.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const KIND = { wrap: 'Wrap', jet: 'Jet colour', dec: 'Decal', glow: 'Underglow', fit: 'Outfit', tag: 'Name tag' };
// what a still craft cannot show, and what the moving preview is called for it
const SEE = { wrap: 'SEE IT MOVING', jet: 'SEE IT ON THE WATER', glow: 'SEE IT MOVING', dec: 'SEE IT MOVING', tag: 'SEE IT OVER YOU' };
const animated = (kind, it) => !!(it.paint || it.lights || it.cycle || kind === 'dec' || (kind === 'tag' && it.fx) || (kind === 'glow' && it.mode !== 'steady') || (it.kit && it.kit.fx));
const num = (n) => n.toLocaleString('en-US');
// "2d 4h", "5h 12m", "9m"
const left = (ms) => {
  const m = Math.max(1, Math.ceil(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + (m % 60) + 'm' : m + 'm';
};
const PEARL = '<i class="pearl" aria-hidden="true"></i>';
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/></svg>';
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

export class Pass {
  constructor(game) {
    this.g = game;
    this.screen = null; // 'pass', 'shop', or null when neither is open
    this.sel = null; // the pass: { t: the tier, r: which of its rewards }
    this.shopSel = ''; // the shop: 'kind:id'
    this.armed = false; // (BUY has been pressed once)
    $('psBack').addEventListener('click', () => this.close());
    $('shBack').addEventListener('click', () => this.close());
    $('pinPass').addEventListener('click', () => this.open());
    $('psToShop').addEventListener('click', () => this.openShop());
    $('shToPass').addEventListener('click', () => this.open());
    for (const id of ['psToLocker', 'shToLocker']) {
      $(id).addEventListener('click', () => {
        const kind = this.selItem() ? this.selItem().kind : undefined;
        this.close();
        this.g.locker.open(kind);
      });
    }
    $('btnStylePass').addEventListener('click', () => this.open());
    $('btnStyleShop').addEventListener('click', () => this.openShop());
    $('psDailies').addEventListener('click', () => {
      this.close();
      this.g.showTab('progress');
    });
    $('psFinish').addEventListener('click', () => this.pick(TIERS, 0, true));
    $('psAct').addEventListener('click', () => this.passAct());
    $('shAct').addEventListener('click', () => this.shopAct());
    $('psMove').addEventListener('click', () => this.move());
    $('shMove').addEventListener('click', () => this.move());
    $('psTrack').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-t]');
      if (b) this.pick(+b.dataset.t, +b.dataset.r);
    });
    // (a mouse wheel moves the tiers along, and so do the arrows)
    $('psTrack').addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.currentTarget.scrollLeft += e.deltaY;
      e.preventDefault();
    }, { passive: false });
    const page = (d) => {
      const tr = $('psTrack');
      tr.scrollBy({ left: d * Math.max(200, tr.clientWidth * 0.7), behavior: 'smooth' });
    };
    $('psPrev').addEventListener('click', () => page(-1));
    $('psFwd').addEventListener('click', () => page(1));
    $('shGrid').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (b) this.pickShop(b.dataset.k);
      else if (e.target.closest('#shAll')) {
        this.close();
        this.g.locker.open();
      }
    });
    // (the countdowns, and the new stock at midnight, while the shop is open)
    setInterval(() => {
      if (this.screen === 'shop' && !document.hidden) this.drawShop();
    }, 20000);
    this.refresh();
  }

  get isOpen() {
    return !!this.screen;
  }

  // 'pass' or 'shop' (what the PASS and SHOP buttons in the strip of tabs do)
  show(which, arg) {
    return which === 'shop' ? this.openShop(arg) : this.open(arg);
  }

  // ------------------------------------------------------------ open and shut
  // tier: the one to look at (CUSTOMISE sends you to the tier a thing is on)
  open(tier) {
    const g = this.g;
    if (g.state !== 'menu') return;
    this.enter('pass');
    const S = g.career.season(dayNow());
    const p = g.career.data.pass;
    const t = S ? tierOf(p.pts) : 0;
    this.sel = { t: tier ? Math.min(TIERS, Math.max(1, tier)) : Math.min(TIERS, t + 1), r: 0 };
    this.trackKey = '';
    this.drawPass();
    this.showSel();
    this.centre();
    const b = $('psTrack').querySelector('.ps-rew.sel');
    if (b) b.focus({ preventScroll: true });
  }

  // key: 'kind:id' to look at, if the shop has it in
  openShop(key) {
    const g = this.g;
    if (g.state !== 'menu') return;
    this.enter('shop');
    if (key) this.shopSel = key;
    this.drawShop();
    this.showSel();
    const b = $('shGrid').querySelector('.lk-item.sel');
    if (b) b.focus({ preventScroll: true });
  }

  enter(which) {
    const g = this.g;
    if (g.locker && g.locker.isOpen) g.locker.close();
    if (this.screen && this.screen !== which) this.endTry();
    this.screen = which;
    this.armed = false;
    clearTimeout(this.armT);
    $('passScreen').hidden = which !== 'pass';
    $('shopScreen').hidden = which !== 'shop';
    $('menu').classList.add('in-locker');
    g.snapStage = true;
  }

  close() {
    if (!this.screen) return;
    const g = this.g;
    this.screen = null;
    this.armed = false;
    clearTimeout(this.armT);
    $('passScreen').hidden = true;
    $('shopScreen').hidden = true;
    $('menu').classList.remove('in-locker');
    this.endTry();
    g.snapStage = true;
    g.refreshMenu();
  }

  // for the menu's camera (main.js, popOut): the clear space to aim at and
  // what is being looked at
  stage() {
    if (!this.screen) return null;
    const it = this.selItem();
    return { stage: $(this.screen === 'pass' ? 'psStage' : 'shStage'), kind: it ? it.kind : '' };
  }

  // ------------------------------------------------------------------ try-on
  // the thing being looked at goes on you (unless you are wearing it already)
  tryIt(kind, id) {
    const g = this.g, C = g.career;
    const was = g.tryOn;
    const worn = !!kind && C.data.eq[kind] === id && C.hasCos(kind, id);
    g.tryOn = kind && !worn ? { kind, id } : null;
    const now = g.tryOn;
    if ((was ? was.kind + ':' + was.id : '') === (now ? now.kind + ':' + now.id : '')) return;
    // (a name tag is not on the craft: nothing to build for it)
    if ((was && was.kind !== 'tag') || (now && now.kind !== 'tag')) g.buildSki();
  }

  endTry() {
    const g = this.g;
    if (!g.tryOn) return;
    const kind = g.tryOn.kind;
    g.tryOn = null;
    if (kind !== 'tag') g.buildSki();
  }

  // the item selected on the open screen: { kind, id, it, key }, or null
  selItem() {
    let key = '';
    if (this.screen === 'shop') key = this.shopSel;
    else if (this.screen === 'pass' && this.sel) {
      const S = this.g.career.season(dayNow());
      const r = S && S.tiers[this.sel.t - 1] && S.tiers[this.sel.t - 1][this.sel.r];
      key = (r && r.i) || '';
    }
    if (!key) return null;
    const [kind, id] = key.split(':');
    const it = itemOf(kind, id);
    return it ? { kind, id, it, key } : null;
  }

  // what is selected goes on the stage: the try-on, the note over it, and the
  // plate for what a still craft cannot show (a name tag, a jet colour)
  showSel() {
    const g = this.g;
    if (!this.screen) return;
    const s = this.selItem();
    this.tryIt(s ? s.kind : '', s ? s.id : '');
    const pre = this.screen === 'pass' ? 'ps' : 'sh';
    const trying = !!s && !!g.tryOn && !g.career.hasCos(s.kind, s.id);
    $(pre + 'Try').hidden = !trying;
    $(pre + 'Try').textContent = trying ? (s.kind === 'jet' || s.kind === 'tag' ? 'PREVIEW · ' : 'TRYING ON · ') + s.it.name.toUpperCase() + ' · NOT YOURS YET' : '';
    g.locker.fillPlate($(pre + 'Plate'), s ? s.kind : '', s ? s.it : null);
    g.snapStage = true;
  }

  // the moving preview (tryon.js): the craft pulls away with the camera on it
  move() {
    const g = this.g, C = g.career;
    const s = this.selItem();
    if (!s) return;
    const has = C.hasCos(s.kind, s.id);
    let sub, act = null;
    if (this.screen === 'shop') {
      const short = s.it.pearls - C.pearls;
      sub = has ? 'Yours' : num(s.it.pearls) + ' ' + PEARLS + ' · you have ' + num(C.pearls);
      act = has
        ? { label: C.data.eq[s.kind] === s.id ? 'TAKE IT OFF' : 'WEAR IT', go: () => this.wear(s.kind, s.id) }
        : { label: short > 0 ? PEARL + num(short) + ' MORE TO GO' : 'BUY · ' + PEARL + num(s.it.pearls), off: short > 0, go: () => this.buy(s.kind, s.id) };
    } else {
      const w = passTier(s.key);
      sub = has ? 'Yours' : w ? 'Tier ' + w.t + ' of the pass · free' : 'Free on the pass';
      if (has) act = { label: C.data.eq[s.kind] === s.id ? 'TAKE IT OFF' : 'WEAR IT', go: () => this.wear(s.kind, s.id) };
    }
    g.preview.start(s.kind, s.id, { kicker: this.screen === 'shop' ? 'PEARL SHOP' : 'SEASON PASS', sub, act });
  }

  // on, or off again if it was on
  wear(kind, id) {
    const g = this.g, C = g.career;
    g.tryOn = null;
    C.wear(kind, C.data.eq[kind] === id ? null : id);
    g.afterStyle(kind);
    this.redraw();
  }

  buy(kind, id) {
    const g = this.g, C = g.career;
    const it = itemOf(kind, id);
    const r = C.buyCos(kind, id);
    if (r === 'poor') g.toast('NOT YET', 'You need ' + num(it.pearls - C.pearls) + ' more ' + PEARLS + ' for ' + it.name + '. The pass pays them', 0);
    else if (r === 'gone') g.toast('GONE FOR NOW', it.name + ' has left the shop. Everything comes back round', 0);
    else if (r === 'ok') {
      g.audio.cash?.();
      g.toast('NEW STYLE', it.name + ' is yours, and on', 0);
      g.tryOn = null;
      if (g.ui) g.buildStyleShop();
      g.afterStyle(kind);
    }
    this.redraw();
  }

  redraw() {
    if (this.screen === 'pass') this.drawPass();
    else if (this.screen === 'shop') this.drawShop();
    this.showSel();
  }

  // ------------------------------------------------------------- on the water
  // kind: ride (v seconds), daily, sweep, streak
  event(kind, v) {
    const g = this.g;
    const r = g.career.passEvent(dayNow(), kind, v);
    if (!r) return;
    for (const { t, loot } of r.tiers) {
      const bits = [];
      for (const k of loot.items) {
        const it = itemOf(...k.split(':'));
        if (it) bits.push(it.name + ' ' + KIND[k.split(':')[0]].toLowerCase());
      }
      if (loot.pearls) bits.push('+' + loot.pearls + ' ' + PEARLS);
      if (loot.crates) bits.push('a mystery crate');
      if (loot.elite) bits.push('an Elite crate');
      g.toast('PASS TIER ' + t + (t >= TIERS ? ' · SEASON DONE' : ''), bits.join(' and ') + (loot.items.length ? ' · wear it in CUSTOMISE' : ''), 0);
    }
    if (r.bonus) g.toast('PASS BONUS', '+' + r.bonus + ' ' + PEARLS + ' for riding on past tier ' + TIERS, 0);
    if (r.tiers.length || r.bonus) {
      g.audio.cash?.();
      if (r.tiers.some((x) => x.loot.crates || x.loot.elite)) g.refreshHudProg?.('crate');
      if (g.ui && r.tiers.some((x) => x.loot.items.length)) g.buildStyleShop();
    }
    if (g.state === 'menu') this.refresh();
  }

  // ----------------------------------------------------------- what a tier gives
  // one reward of a tier: { type: item | pearls | crate, name, sub, ... }
  reward(r) {
    if (!r) return null;
    if (r.p) return { type: 'pearls', n: r.p, name: num(r.p) + ' ' + PEARLS, sub: 'For the Pearl shop' };
    if (r.c || r.e) return { type: 'crate', elite: !!r.e, name: r.e ? 'Elite crate' : 'Mystery crate', sub: r.e ? 'The best odds' : 'A random style item' };
    const [kind, id] = r.i.split(':');
    const it = itemOf(kind, id);
    return it ? { type: 'item', kind, id, it, key: r.i, name: it.name, sub: KIND[kind] + (animated(kind, it) ? (kind === 'fit' ? ' · moves' : ' · animated') : '') } : null;
  }

  // its picture, as an element (big: for the card beside you)
  art(rw, big) {
    if (rw.type === 'item') {
      const sw = this.g.locker.swatch(rw.kind, rw.it);
      const s = el('span', 'lk-sw ' + sw.cls);
      s.style.background = sw.style;
      if (sw.text) {
        const t = el('i', '', sw.text);
        t.style.color = sw.color;
        if (sw.fx) t.dataset.fx = sw.fx;
        s.append(t);
      }
      return s;
    }
    const s = el('span', 'ps-icon' + (rw.type === 'crate' ? ' crate' : ' prl') + (big ? ' big' : ''));
    s.innerHTML = rw.type === 'pearls' ? PEARL + '<b>+' + num(rw.n) + '</b>' : '<i class="pt-crate' + (rw.elite ? ' elite' : '') + '" aria-hidden="true"></i>';
    return s;
  }

  // ------------------------------------------------------------------ the pin
  // (and whatever screen is open, when something about you has changed)
  refresh() {
    const g = this.g, C = g.career;
    const day = dayNow();
    const S = C.season(day);
    const set = (id, t) => {
      const e = $(id);
      if (e && e.textContent !== t) e.textContent = t;
    };
    const pearls = num(C.pearls);
    for (const id of ['pinPassPearls', 'psPearls', 'shPearls', 'lkPearls']) set(id, pearls);
    const pin = $('pinPass');
    pin.classList.toggle('off', !S);
    const p = C.data.pass;
    const t = S ? tierOf(p.pts) : 0;
    const full = t >= TIERS;
    const into = !S ? 0 : full ? (p.pts - PASS_TOTAL) % BONUS_PTS : p.pts - TIER_AT[t];
    const need = !S ? 1 : full ? BONUS_PTS : TIER_AT[t + 1] - TIER_AT[t];
    // the next thing to wear that the pass gives
    let nextItem = null, nextT = 0;
    if (S) {
      for (let n = t + 1; n <= TIERS && !nextItem; n++) {
        for (const r of S.tiers[n - 1]) {
          const rw = r.i ? this.reward(r) : null;
          if (rw && !nextItem) {
            nextItem = rw;
            nextT = n;
          }
        }
      }
    }
    if (!S) {
      set('pinPassTier', 'SEASON PASS');
      set('pinPassNote', 'The next season is on its way');
      set('stylePassNote', 'The next season is on its way');
    } else {
      set('pinPassTier', full ? S.name + ' · DONE' : 'SEASON PASS · TIER ' + t);
      set('pinPassNote', full ? 'Every tier won. Riding on pays ' + PEARLS : nextItem ? 'Next: ' + nextItem.name + ' ' + KIND[nextItem.kind].toLowerCase() + ' at tier ' + nextT : need - into + ' points to tier ' + (t + 1));
      set('stylePassNote', full ? 'Every tier won' : 'Free · tier ' + t + ' of ' + TIERS);
    }
    $('pinPassFill').style.transform = `scaleX(${(into / need).toFixed(3)})`;
    const artKey = nextItem ? nextItem.key + '|' + (g.spec ? g.spec.id : '') : '';
    const art = $('pinPassArt');
    if (art._k !== artKey) {
      art._k = artKey;
      art.textContent = '';
      art.hidden = !nextItem;
      if (nextItem && g.locker && g.spec && g.mp) art.append(this.art(nextItem));
      else if (nextItem) art._k = null; // (the game is still starting: next time)
    }
    const stock = shopStock(day);
    set('styleShopNote', stock.featured.length + stock.daily.length + ' in today · ' + pearls + ' ' + PEARLS);
    if (!this.screen) return;
    const key = [C.pearls, p.pts, p.t, C.data.cos.length, JSON.stringify(C.data.eq), C.data.crates, C.data.elite, g.spec.id, g.mp.nick, day].join('|');
    if (key === this.key) return;
    this.redraw();
  }

  // ------------------------------------------------------------ SEASON PASS
  drawPass() {
    const g = this.g, C = g.career;
    const day = dayNow();
    const S = C.season(day);
    const p = C.data.pass;
    this.key = [C.pearls, p.pts, p.t, C.data.cos.length, JSON.stringify(C.data.eq), C.data.crates, C.data.elite, g.spec.id, g.mp.nick, day].join('|');
    const set = (id, t) => {
      const e = $(id);
      if (e.textContent !== t) e.textContent = t;
    };
    set('psPearls', num(C.pearls));
    $('passScreen').classList.toggle('off', !S);
    $('psOff').hidden = !!S;
    for (const id of ['psSide', 'psCard', 'psRail']) $(id).hidden = !S;
    if (!S) {
      set('psKick', 'SEASON PASS · FREE FOR EVERYONE');
      set('psName', 'BETWEEN SEASONS');
      set('psLeft', '');
      return;
    }
    const t = tierOf(p.pts);
    const full = t >= TIERS;
    const into = full ? (p.pts - PASS_TOTAL) % BONUS_PTS : p.pts - TIER_AT[t];
    const need = full ? BONUS_PTS : TIER_AT[t + 1] - TIER_AT[t];
    const days = S.to - day;
    set('psKick', 'SEASON ' + S.n + ' · FREE FOR EVERYONE');
    set('psName', S.name);
    set('psLeft', days > 0 ? days + (days === 1 ? ' day left' : ' days left') : 'Last day');
    set('psTierN', String(t));
    set('psTierOf', 'OF ' + TIERS);
    set('psNext', full ? 'Every tier won. ' + into + ' / ' + need + ' points to the next ' + BONUS_PEARLS + ' ' + PEARLS : into + ' / ' + need + ' points to tier ' + (t + 1));
    $('psFill').style.transform = `scaleX(${(into / need).toFixed(3)})`;
    // what earns points today
    const rd = p.day === day ? p.rd : 0;
    const dl = C.today(day);
    const dn = dl.filter((c) => c.done).length;
    const st = C.streakNow(day);
    const sweep = !!C.data.daily.sweep;
    const got = rd * PTS.ride + dn * PTS.daily + (sweep ? PTS.sweep : 0) + (st.today ? PTS.streak : 0);
    set('psDay', got + ' / ' + PASS_DAY_MAX);
    const rows = [
      ['Ride', PTS.ride + ' point a minute on the move', rd + ' / ' + PTS.rideMax, rd >= PTS.rideMax],
      ['Daily challenges', '+' + PTS.daily + ' points each', dn + ' / ' + dl.length, dn >= dl.length],
      ['All 3 dailies', '+' + PTS.sweep + ' points', sweep ? 'Done' : 'To do', sweep],
      ['Ride today (streak)', '+' + PTS.streak + ' points', st.today ? 'Done' : 'To do', st.today],
    ];
    const tKey = JSON.stringify(rows);
    const ul = $('psToday');
    if (ul._k !== tKey) {
      ul._k = tKey;
      ul.textContent = '';
      for (const [name, how, state, done] of rows) {
        const li = el('li', done ? 'done' : '');
        li.append(el('span', '', name), el('small', '', how), el('b', '', state));
        ul.append(li);
      }
    }
    // the finish: what the last tier gives
    const last = S.tiers[TIERS - 1].map((r) => this.reward(r)).filter(Boolean);
    const fin = $('psFinish');
    const fKey = S.id + '|' + (p.t >= TIERS) + '|' + g.spec.id + '|' + Math.max(0, PASS_TOTAL - p.pts);
    if (fin._k !== fKey) {
      fin._k = fKey;
      fin.textContent = '';
      const arts = el('span', 'ps-fin-art');
      for (const rw of last) arts.append(this.art(rw));
      const txt = el('span', 'ps-fin-txt');
      txt.append(el('small', '', 'THE FINISH · TIER ' + TIERS), el('b', '', last.map((rw) => rw.name + (rw.type === 'item' ? ' ' + KIND[rw.kind].toLowerCase() : '')).join(' + ')), el('em', '', p.t >= TIERS ? 'Won. Wear them in CUSTOMISE' : num(PASS_TOTAL - p.pts) + ' points to go'));
      fin.append(arts, txt);
    }
    this.drawTrack(S, p, t, into / need);
    this.drawCard(S, p, t);
  }

  // the tiers along the bottom (built again only when what they show changes)
  drawTrack(S, p, t, part) {
    const g = this.g, C = g.career;
    const tr = $('psTrack');
    const key = [S.id, p.t, t, C.data.cos.length, JSON.stringify(C.data.eq), g.spec.id, g.mp.nick].join('|');
    if (this.trackKey !== key) {
      this.trackKey = key;
      const keep = tr.scrollLeft;
      tr.textContent = '';
      for (let n = 1; n <= TIERS; n++) {
        const done = n <= p.t;
        const rws = S.tiers[n - 1].map((r) => this.reward(r));
        const li = el('li', 'ps-t ' + (done ? 'done' : n === t + 1 ? 'next' : 'todo') + (rws.length > 1 ? ' two' : '') + (rws.some((rw) => rw && rw.type === 'item') ? ' item' : ''));
        li.dataset.n = n;
        const head = el('span', 'ps-t-n');
        head.append(el('b', '', String(n)));
        const mark = el('i');
        if (done) mark.innerHTML = TICK;
        else if (n === t + 1) mark.textContent = 'NEXT';
        else mark.innerHTML = LOCK;
        head.append(mark);
        li.append(head);
        const box = el('span', 'ps-t-rews');
        rws.forEach((rw, r) => {
          if (!rw) return;
          const b = el('button', 'ps-rew ' + rw.type);
          b.type = 'button';
          b.dataset.t = n;
          b.dataset.r = r;
          const a = this.art(rw);
          if (rw.type === 'item') {
            const worn = done && C.data.eq[rw.kind] === rw.id;
            if (worn) a.append(el('em', 'lk-on', 'ON'));
            else if (animated(rw.kind, rw.it)) a.append(el('em', 'lk-anim', rw.kind === 'fit' ? 'MOVES' : 'ANIMATED'));
          }
          b.append(a, el('b', '', rw.name), el('small', '', rw.sub));
          box.append(b);
        });
        li.append(box);
        tr.append(li);
      }
      tr.scrollLeft = keep;
    }
    for (const li of tr.children) {
      const n = +li.dataset.n;
      li.style.setProperty('--into', n === t + 1 ? (part * 100).toFixed(1) + '%' : n <= t ? '100%' : '0%');
      for (const b of li.querySelectorAll('.ps-rew')) {
        const on = !!this.sel && this.sel.t === n && this.sel.r === +b.dataset.r;
        b.classList.toggle('sel', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }
  }

  // the card beside you: the reward you are looking at
  drawCard(S, p, t) {
    const g = this.g, C = g.career;
    if (!this.sel || !S.tiers[this.sel.t - 1]) this.sel = { t: Math.min(TIERS, t + 1), r: 0 };
    const n = this.sel.t;
    const rw = this.reward(S.tiers[n - 1][this.sel.r]) || this.reward(S.tiers[n - 1][0]);
    if (!rw) return;
    const done = n <= p.t;
    const away = Math.max(0, TIER_AT[n] - p.pts);
    $('psCardK').textContent = 'TIER ' + n + (done ? ' · WON' : n === t + 1 ? ' · NEXT' : '') + ' · ' + rw.sub.toUpperCase();
    $('psCard').dataset.state = done ? 'done' : n === t + 1 ? 'next' : 'todo';
    const art = $('psCardArt');
    art.textContent = '';
    art.append(this.art(rw, true));
    $('psCardName').textContent = rw.name;
    const b = $('psAct');
    const mv = $('psMove');
    b.classList.remove('arm', 'buy');
    let how, label, off = false;
    const togo = away === 1 ? '1 point to go' : num(away) + ' points to go';
    this.cardGo = null;
    if (rw.type === 'item') {
      const worn = done && C.data.eq[rw.kind] === rw.id;
      const why = g.locker.cannotShow(rw.kind);
      how = done ? (worn ? 'You are wearing it. Everyone online sees it.' : 'Yours to keep. Put it on here or in CUSTOMISE.') : 'Free at tier ' + n + ': ' + togo + '. ' + (why ? '' : rw.kind === 'tag' || rw.kind === 'jet' ? 'This is how it will look.' : 'It is on you now, to see how it looks.');
      if (why) how += ' ' + why;
      label = done ? (worn ? 'TAKE IT OFF' : 'WEAR IT') : togo.toUpperCase();
      off = !done;
      if (done) this.cardGo = () => this.wear(rw.kind, rw.id);
      mv.hidden = !SEE[rw.kind] || !!why;
      mv.textContent = SEE[rw.kind] || '';
    } else if (rw.type === 'pearls') {
      how = (done ? 'In your purse. ' : 'Free at tier ' + n + ': ' + togo + '. ') + PEARLS + ' buy wraps, outfits, sprays and name tags in the Pearl shop. Style only, never craft.';
      label = 'OPEN THE PEARL SHOP';
      this.cardGo = () => this.openShop();
      mv.hidden = true;
    } else {
      const have = rw.elite ? C.data.elite : C.data.crates;
      how = (done ? 'Won. ' : 'Free at tier ' + n + ': ' + togo + '. ') + (rw.elite ? 'An Elite crate: no commons, and the only real shot at the MYTHIC wraps.' : 'A Mystery crate: a random wrap, outfit, spray, decal, glow or name tag.');
      label = done && have > 0 ? 'OPEN ONE (' + have + ')' : done ? 'OPENED' : togo.toUpperCase();
      off = !(done && have > 0);
      if (!off) {
        this.cardGo = () => {
          this.close();
          g.openCrate(rw.elite ? 'elite' : undefined);
        };
      }
      mv.hidden = true;
    }
    $('psCardHow').textContent = how;
    b.textContent = label;
    b.disabled = off;
  }

  // tap a tier's reward (finish: the big card of the last tier, which goes through its two)
  pick(n, r, finish) {
    const S = this.g.career.season(dayNow());
    if (!S || !S.tiers[n - 1]) return;
    if (finish && this.sel && this.sel.t === n) r = (this.sel.r + 1) % S.tiers[n - 1].length;
    this.sel = { t: n, r: S.tiers[n - 1][r] ? r : 0 };
    this.drawPass();
    this.showSel();
    if (finish) this.centre();
  }

  passAct() {
    if (this.cardGo) this.cardGo();
  }

  // the tier you are looking at, in view
  centre() {
    const tr = $('psTrack');
    if (!this.sel || !tr.offsetParent) return;
    const li = tr.children[this.sel.t - 1];
    if (li) tr.scrollLeft = Math.max(0, li.offsetLeft - tr.offsetLeft - (tr.clientWidth - li.offsetWidth) / 2);
  }

  // ------------------------------------------------------------- PEARL SHOP
  drawShop() {
    const g = this.g, C = g.career;
    const day = dayNow();
    const p = C.data.pass;
    this.key = [C.pearls, p.pts, p.t, C.data.cos.length, JSON.stringify(C.data.eq), C.data.crates, C.data.elite, g.spec.id, g.mp.nick, day].join('|');
    $('shPearls').textContent = num(C.pearls);
    const stock = shopStock(day);
    const keys = [...stock.featured, ...stock.daily];
    if (!keys.includes(this.shopSel)) this.shopSel = keys.find((k) => !C.hasCos(...k.split(':'))) || keys[0] || '';
    const grid = $('shGrid');
    const keep = grid.scrollTop;
    grid.textContent = '';
    const tile = (key, big) => {
      const [kind, id] = key.split(':');
      const it = itemOf(kind, id);
      if (!it) return null;
      const has = C.hasCos(kind, id), worn = has && C.data.eq[kind] === id;
      const R = RARITY[it.rar] || RARITY.common;
      const b = el('button', 'lk-item sh-item' + (big ? ' big' : '') + (key === this.shopSel ? ' sel' : ''));
      b.type = 'button';
      b.dataset.k = key;
      b.dataset.state = worn ? 'worn' : has ? 'owned' : 'buy';
      b.dataset.cur = 'pearls';
      b.style.setProperty('--rar', R.color);
      b.setAttribute('aria-pressed', worn ? 'true' : 'false');
      const a = this.art({ type: 'item', kind, it });
      a.append(el('em', 'sh-kind', KIND[kind].toUpperCase()));
      if (worn) a.append(el('em', 'lk-on', 'ON'));
      else if (animated(kind, it)) a.append(el('em', 'lk-anim', kind === 'fit' ? 'MOVES' : 'ANIMATED'));
      const lab = el('small');
      if (has) lab.textContent = worn ? 'WEARING' : 'OWNED';
      else lab.innerHTML = PEARL + ' ' + num(it.pearls) + ' <span>' + R.name + '</span>';
      b.append(a, el('b', '', it.name), lab);
      return b;
    };
    const sec = (title, note, when, list, big) => {
      const h = el('h4', 'lk-sec');
      h.append(el('b', '', title), el('small', '', note), el('i', 'sh-when', when));
      const box = el('div', big ? 'lk-tiles sh-feat' : 'lk-tiles');
      for (const k of list) {
        const b = tile(k, big);
        if (b) box.append(b);
      }
      grid.append(h, box);
    };
    sec('FEATURED', 'The rarest things, a few days at a time', 'New in ' + left(msToFeatured(day)), stock.featured, true);
    sec('TODAY', 'Changes at midnight', 'New in ' + left(msToDaily()), stock.daily, false);
    const note = el('p', 'sh-note');
    note.append('Missed one? It comes back round. No boxes and no luck: what you see is what you get. ');
    const all = el('button', 'link', 'See everything in CUSTOMISE');
    all.type = 'button';
    all.id = 'shAll';
    note.append(all);
    grid.append(note);
    grid.scrollTop = keep;
    this.shopFoot();
  }

  // the bar along the bottom: the one you are looking at, and what to do
  shopFoot() {
    const g = this.g, C = g.career;
    const s = this.selItem();
    const b = $('shAct'), mv = $('shMove');
    if (!s) {
      $('shSelName').textContent = '';
      $('shSelTag').hidden = true;
      $('shSelHow').textContent = 'Nothing in today.';
      b.hidden = mv.hidden = true;
      return;
    }
    b.hidden = false;
    const { kind, id, it } = s;
    const has = C.hasCos(kind, id), worn = has && C.data.eq[kind] === id;
    const R = RARITY[it.rar] || RARITY.common;
    $('shSelName').textContent = it.name;
    const tag = $('shSelTag');
    tag.hidden = false;
    tag.textContent = R.name;
    tag.style.color = R.color;
    const why = g.locker.cannotShow(kind);
    const short = it.pearls - C.pearls;
    $('shSelHow').textContent = KIND[kind] + (animated(kind, it) ? (kind === 'fit' ? ' that moves' : ', animated') : '') + '. ' + (has ? (worn ? 'You are wearing it.' : 'Yours. Put it on here or in CUSTOMISE.') : num(it.pearls) + ' ' + PEARLS + ': you have ' + num(C.pearls) + (short > 0 ? '. The season pass pays more.' : '.')) + (why ? ' ' + why : '');
    b.classList.toggle('arm', this.armed);
    b.classList.toggle('buy', !has);
    if (worn) b.textContent = 'TAKE IT OFF';
    else if (has) b.textContent = 'WEAR IT';
    else if (short > 0) b.innerHTML = PEARL + num(short) + ' MORE TO GO';
    else b.innerHTML = (this.armed ? 'SURE? BUY · ' : 'BUY · ') + PEARL + num(it.pearls);
    b.disabled = !has && short > 0;
    mv.hidden = !SEE[kind] || !!why;
    mv.textContent = SEE[kind] || '';
  }

  pickShop(key) {
    this.armed = false;
    clearTimeout(this.armT);
    this.shopSel = key;
    this.drawShop();
    this.showSel();
    const b = $('shGrid').querySelector('.lk-item.sel');
    if (b) b.focus({ preventScroll: true });
  }

  // the big button: wear it, take it off, or buy it (a second press, so a slip buys nothing)
  shopAct() {
    const C = this.g.career;
    const s = this.selItem();
    if (!s) return;
    if (C.hasCos(s.kind, s.id)) return this.wear(s.kind, s.id);
    if (s.it.pearls > C.pearls) return;
    if (!this.armed) {
      this.armed = true;
      this.shopFoot();
      clearTimeout(this.armT);
      this.armT = setTimeout(() => {
        this.armed = false;
        if (this.screen === 'shop') this.shopFoot();
      }, 4000);
      return;
    }
    this.armed = false;
    clearTimeout(this.armT);
    this.buy(s.kind, s.id);
  }
}
