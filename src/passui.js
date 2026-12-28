// The season pass in the game: the PASS tab (where you are, what earns points
// today, the tiers and what each one gives, the Pearl shop), the pass card
// beside RIDE, and the toasts when a tier is reached on the water. The rules
// are in pass.js and the save's side of it in career.js. The Pearl shop has
// its own tab, SHOP: a FEATURED row and a TODAY set that change by the day
// (pearlshop.js), each thing shown with its price and tried on before buying.

import { dayNow } from './daily.js';
import { itemOf, RARITY } from './cosmetics.js';
import { shopStock, inStock, msToDaily, msToFeatured } from './pearlshop.js';
import { TIERS, TIER_AT, PASS_TOTAL, BONUS_PTS, BONUS_PEARLS, PTS, PEARLS, tierOf, passTier } from './pass.js';

const $ = (id) => document.getElementById(id);
const KIND = { wrap: 'Wrap', jet: 'Jet colour', dec: 'Decal', glow: 'Underglow', fit: 'Outfit', tag: 'Name tag' };
const css = (c) => (typeof c === 'string' ? c : '#' + (c >>> 0).toString(16).padStart(6, '0'));
const swatch = (it) => css(it.color ?? (it.cw ? it.cw.deck : 0x888888));
// the shop's swatch: a sweep of colours for what changes colour or is painted in more than one
const swatchBg = (it) => {
  const cs = it.cycle || (it.lights && it.lights.c) || (it.paint && [it.paint.a, it.paint.b, it.paint.c]) || (it.fx === 'rainbow' && [0xff5f5f, 0xffe95a, 0x5dff7a, 0x5fc8ff, 0xb88cff]);
  return cs ? 'linear-gradient(135deg, ' + cs.map(css).join(', ') + ')' : swatch(it);
};
const animated = (kind, it) => !!(it.paint || it.lights || it.cycle || kind === 'dec' || (kind === 'tag' && it.fx) || (kind === 'glow' && it.mode !== 'steady'));
// "2d 4h", "5h 12m", "9m"
const left = (ms) => {
  const m = Math.max(1, Math.ceil(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + (m % 60) + 'm' : m + 'm';
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PEARL = '<i class="pearl" aria-hidden="true"></i>';

export class Pass {
  constructor(game) {
    this.g = game;
    $('passTrack').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (b) this.itemClick(b.dataset.k, false);
    });
    for (const id of ['pearlShop', 'pearlFeat']) {
      $(id).addEventListener('click', (e) => {
        const b = e.target.closest('button[data-k]');
        if (b) this.itemClick(b.dataset.k, true);
      });
    }
    $('shopTest').addEventListener('click', () => {
      if (!this.g.career.testPearls(2000)) return;
      this.g.toast('TEST PEARLS', '2,000 to try the shop with. Test links only, guests only: they are not real Pearls', 0);
      this.refresh();
    });
    // (the countdowns, and the new stock at midnight, while the shop is open)
    setInterval(() => {
      if (this.g.state === 'menu' && this.g.menuTab === 'shop' && !document.hidden) this.refresh();
    }, 20000);
    $('pinPass').addEventListener('click', () => this.open());
    // (a mouse wheel moves the tiers along)
    $('passTrack').addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.currentTarget.scrollLeft += e.deltaY;
      e.preventDefault();
    }, { passive: false });
    $('passDailies').addEventListener('click', () => this.g.showTab('progress'));
    $('passToShop').addEventListener('click', () => this.g.showTab('shop'));
    $('shopToPass').addEventListener('click', () => this.open());
    // (the row can be filled in while the menu is still hidden: line it up when it shows)
    if (window.IntersectionObserver) {
      new IntersectionObserver((es) => {
        if (es.some((e) => e.isIntersecting)) this.centre();
      }).observe($('passTrack'));
    }
    for (const b of $('menuTabs').children) {
      b.addEventListener('click', () => {
        if (b.dataset.tab === 'pass') this.shownT = -1;
        if (b.dataset.tab === 'pass' || b.dataset.tab === 'shop') this.refresh();
      });
    }
    this.refresh();
  }

  open() {
    this.g.showTab('pass');
    this.shownT = -1;
    this.refresh();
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
      g.toast('PASS TIER ' + t + (t >= TIERS ? ' · SEASON DONE' : ''), bits.join(' and ') + (loot.items.length ? ' · wear it in PASS or STYLE' : ''), 0);
    }
    if (r.bonus) g.toast('PASS BONUS', '+' + r.bonus + ' ' + PEARLS + ' for riding on past tier ' + TIERS, 0);
    if (r.tiers.length || r.bonus) {
      g.audio.cash?.();
      if (r.tiers.some((x) => x.loot.crates || x.loot.elite)) g.refreshHudProg?.('crate');
      if (g.ui && r.tiers.some((x) => x.loot.items.length)) g.buildStyleShop();
    }
    if (g.state === 'menu') this.refresh();
  }

  // ------------------------------------------------------------- the tab
  // A reward or a shop item was tapped. A pass reward that is yours goes
  // straight on (or off). Anything else is seen on you first (tryon.js): a
  // name tag over your head, a jet colour with the craft on the move. The
  // shop buys from there, or wears what is already yours.
  itemClick(key, shop) {
    const g = this.g;
    const C = g.career;
    const [kind, id] = key.split(':');
    const it = itemOf(kind, id);
    if (!it) return;
    const has = C.hasCos(kind, id);
    if (has && !shop) return this.wear(kind, id);
    let act = null;
    let sub;
    if (!shop) {
      const w = passTier(key);
      sub = w ? 'Tier ' + w.t + ' of the pass · free' : 'Free on the pass';
    } else if (has) {
      const worn = C.data.eq[kind] === id;
      sub = 'Yours';
      act = { label: worn ? 'TAKE IT OFF' : 'WEAR IT', go: () => this.wear(kind, id) };
    } else {
      const short = it.pearls - C.pearls;
      sub = (it.rar ? RARITY[it.rar].name[0] + RARITY[it.rar].name.slice(1).toLowerCase() + ' · ' : '') + it.pearls + ' ' + PEARLS + ' · you have ' + C.pearls.toLocaleString('en-US');
      act = { label: short > 0 ? PEARL + short + ' MORE TO GO' : 'BUY · ' + PEARL + it.pearls, off: short > 0, go: () => this.buy(kind, id) };
    }
    g.tryOn.start(kind, id, { kicker: shop ? 'PEARL SHOP' : 'SEASON PASS', sub, act });
  }

  // on, or off again if it was on
  wear(kind, id) {
    const g = this.g;
    const C = g.career;
    C.wear(kind, C.data.eq[kind] === id ? null : id);
    g.afterStyle(kind);
    this.refresh();
  }

  buy(kind, id) {
    const g = this.g;
    const C = g.career;
    const it = itemOf(kind, id);
    const r = C.buyCos(kind, id);
    if (r === 'poor') g.toast('NOT YET', 'You need ' + (it.pearls - C.pearls) + ' more ' + PEARLS + ' for ' + it.name + '. The pass pays them', 0);
    else if (r === 'gone') g.toast('GONE FOR NOW', it.name + ' has left the shop. Everything comes back round', 0);
    else if (r === 'ok') {
      g.audio.cash?.();
      g.toast('NEW STYLE', it.name + ' is yours, and on', 0);
      if (g.ui) g.buildStyleShop();
      g.afterStyle(kind);
    }
    this.refresh();
  }

  rewardHtml(r, done, C) {
    if (r.p) return `<span class="pt-rew">${PEARL}<b>${r.p}</b><small>${PEARLS}</small></span>`;
    if (r.c || r.e) return `<span class="pt-rew"><i class="pt-crate${r.e ? ' elite' : ''}" aria-hidden="true"></i><b>${r.e ? 'Elite crate' : 'Crate'}</b><small>${r.e ? 'Best odds' : 'Mystery'}</small></span>`;
    const [kind, id] = r.i.split(':');
    const it = itemOf(kind, id);
    if (!it) return '';
    const worn = C.data.eq[kind] === id;
    const btn = done ? `<button type="button" data-k="${r.i}" class="${worn ? 'on' : ''}">${worn ? 'WEARING' : 'WEAR'}</button>` : `<button type="button" data-k="${r.i}">PREVIEW</button>`;
    return `<span class="pt-rew item"><i class="pt-sw" style="background:${swatch(it)}"></i><b>${esc(it.name)}</b><small>${KIND[kind]}</small>${btn}</span>`;
  }

  refresh() {
    const g = this.g;
    const C = g.career;
    const day = dayNow();
    const S = C.season(day);
    const set = (id, t) => {
      const e = $(id);
      if (e.textContent !== t) e.textContent = t;
    };
    const html = (id, h) => {
      const e = $(id);
      if (e._h !== h) e.innerHTML = e._h = h;
    };
    const pearls = C.pearls.toLocaleString('en-US');
    set('passPearls', pearls);
    set('shopPearls', pearls);
    set('pinPassPearls', pearls);
    $('passOn').hidden = !S;
    $('passOff').hidden = !!S;
    $('pinPass').classList.toggle('off', !S);
    this.refreshShop(C, html);
    if (!S) {
      set('passKick', 'SEASON PASS · FREE FOR EVERYONE');
      set('passName', 'BETWEEN SEASONS');
      set('pinPassTier', 'SEASON PASS');
      set('pinPassNote', 'The next season is on its way');
      $('pinPassFill').style.transform = 'scaleX(0)';
      return;
    }
    const p = C.data.pass;
    const t = tierOf(p.pts);
    const full = t >= TIERS;
    const into = full ? (p.pts - PASS_TOTAL) % BONUS_PTS : p.pts - TIER_AT[t];
    const need = full ? BONUS_PTS : TIER_AT[t + 1] - TIER_AT[t];
    const left = S.to - day;
    set('passKick', 'SEASON ' + S.n + ' · FREE FOR EVERYONE');
    set('passName', S.name);
    set('passLeft', left > 0 ? left + (left === 1 ? ' day left' : ' days left') : 'Last day');
    set('passTier', full ? 'ALL ' + TIERS + ' TIERS DONE' : 'TIER ' + t + ' OF ' + TIERS);
    set('passNext', full ? into + ' / ' + need + ' points to the next ' + BONUS_PEARLS + ' ' + PEARLS : into + ' / ' + need + ' points to tier ' + (t + 1));
    $('passFill').style.transform = `scaleX(${(into / need).toFixed(3)})`;
    set('pinPassTier', full ? 'PASS DONE' : 'PASS · TIER ' + t);
    set('pinPassNote', full ? S.name + ' · every tier won' : S.name + ' · ' + (need - into) + ' points to tier ' + (t + 1));
    $('pinPassFill').style.transform = `scaleX(${(into / need).toFixed(3)})`;
    // what earns points today
    const rd = p.day === day ? p.rd : 0;
    const dl = C.today(day);
    const dn = dl.filter((c) => c.done).length;
    const st = C.streakNow(day);
    const row = (name, how, state, done) => `<li class="${done ? 'done' : ''}"><span>${name}</span><small>${how}</small><b>${state}</b></li>`;
    html('passToday',
      row('Ride', PTS.ride + ' point a minute on the move', rd + ' / ' + PTS.rideMax, rd >= PTS.rideMax) +
      row('Daily challenges', '+' + PTS.daily + ' points each', dn + ' / ' + dl.length, dn >= dl.length) +
      row('All 3 dailies', '+' + PTS.sweep + ' points', C.data.daily.sweep ? 'Done' : 'To do', C.data.daily.sweep) +
      row('Ride today (streak)', '+' + PTS.streak + ' points', st.today ? 'Done' : 'To do', st.today));
    // the tiers
    let rows = '';
    for (let n = 1; n <= TIERS; n++) {
      const done = n <= p.t;
      const cls = done ? 'done' : n === t + 1 ? 'next' : '';
      rows += `<li class="${cls}${S.tiers[n - 1].length > 1 ? ' two' : ''}"><em>${done ? '✓ ' : ''}${n}</em><span class="pt-list">${S.tiers[n - 1].map((r) => this.rewardHtml(r, done, C)).join('')}</span></li>`;
    }
    html('passTrack', rows);
    this.tierNow = t;
    this.centre();
  }

  // The tier you are working on, in view: when the tab first shows and when
  // the tier moves on (never while you are scrolling the row yourself).
  centre() {
    const tr = $('passTrack');
    const t = this.tierNow;
    if (t == null || this.shownT === t || !tr.offsetParent) return;
    const li = tr.children[Math.min(t, TIERS - 1)];
    if (!li) return;
    this.shownT = t;
    tr.scrollLeft = Math.max(0, li.offsetLeft - tr.offsetLeft - 40);
  }

  // what is in today (pearlshop.js): the FEATURED row and the TODAY set
  refreshShop(C, html) {
    const day = dayNow();
    const stock = shopStock(day);
    const card = (key) => {
      const [kind, id] = key.split(':');
      const it = itemOf(kind, id);
      if (!it) return '';
      const has = C.hasCos(kind, id);
      const worn = C.data.eq[kind] === id;
      const state = has ? (worn ? 'WEARING' : 'YOURS') : PEARL + it.pearls;
      const R = RARITY[it.rar] || RARITY.common;
      return `<button type="button" data-k="${key}" class="${has ? 'own' : ''}${worn ? ' on' : ''}" style="--rar:${R.color}"><i class="pt-sw" style="background:${swatchBg(it)}"></i><b>${esc(it.name)}</b><small><span>${R.name}</span> ${KIND[kind]}${animated(kind, it) ? ' · animated' : ''}</small><em>${state}</em></button>`;
    };
    html('pearlFeat', stock.featured.map(card).join(''));
    html('pearlShop', stock.daily.map(card).join(''));
    const set = (id, t) => {
      const e = $(id);
      if (e.textContent !== t) e.textContent = t;
    };
    set('shopFeatLeft', 'New in ' + left(msToFeatured(day)));
    set('shopDayLeft', 'New in ' + left(msToDaily()));
    $('shopTest').hidden = !C.canTestPearls();
  }
}
