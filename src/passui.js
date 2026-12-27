// The season pass in the game: the PASS tab (where you are, what earns points
// today, the tiers and what each one gives, the Pearl shop), the pass card
// beside RIDE, and the toasts when a tier is reached on the water. The rules
// are in pass.js and the save's side of it in career.js.

import { dayNow } from './daily.js';
import { itemOf, SHOP } from './cosmetics.js';
import { TIERS, TIER_AT, PASS_TOTAL, BONUS_PTS, BONUS_PEARLS, PTS, PEARLS, tierOf } from './pass.js';

const $ = (id) => document.getElementById(id);
const KIND = { wrap: 'Wrap', jet: 'Jet colour', dec: 'Decal', glow: 'Underglow', fit: 'Outfit', tag: 'Name tag' };
const css = (c) => (typeof c === 'string' ? c : '#' + (c >>> 0).toString(16).padStart(6, '0'));
const swatch = (it) => css(it.color ?? (it.cw ? it.cw.deck : 0x888888));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PEARL = '<i class="pearl" aria-hidden="true"></i>';

export class Pass {
  constructor(game) {
    this.g = game;
    this.armed = null; // the Pearl shop item waiting for a second tap
    $('passTrack').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (b) this.itemClick(b.dataset.k, false);
    });
    $('pearlShop').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (b) this.itemClick(b.dataset.k, true);
    });
    $('pinPass').addEventListener('click', () => this.open());
    // (a mouse wheel moves the tiers along)
    $('passTrack').addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.currentTarget.scrollLeft += e.deltaY;
      e.preventDefault();
    }, { passive: false });
    $('passDailies').addEventListener('click', () => this.g.showTab('progress'));
    // (the row can be filled in while the menu is still hidden: line it up when it shows)
    if (window.IntersectionObserver) {
      new IntersectionObserver((es) => {
        if (es.some((e) => e.isIntersecting)) this.centre();
      }).observe($('passTrack'));
    }
    for (const b of $('menuTabs').children) {
      b.addEventListener('click', () => {
        this.armed = null;
        if (b.dataset.tab === 'pass') {
          this.shownT = -1;
          this.refresh();
        }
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
  // a reward or a shop item was tapped: wear it if it is yours, see it on
  // your rider if not, and in the shop tap again to buy it
  itemClick(key, shop) {
    const g = this.g;
    const C = g.career;
    const [kind, id] = key.split(':');
    const it = itemOf(kind, id);
    if (!it) return;
    if (C.hasCos(kind, id)) {
      C.wear(kind, C.data.eq[kind] === id ? null : id);
      this.armed = null;
      this.stopPreview();
      g.afterStyle(kind);
      return this.refresh();
    }
    if (shop && this.armed === key) {
      this.armed = null;
      const r = C.buyCos(kind, id);
      if (r === 'poor') g.toast('NOT YET', 'You need ' + (it.pearls - C.pearls) + ' more ' + PEARLS + ' for ' + it.name + '. The pass pays them', 0);
      else if (r === 'ok') {
        g.audio.cash?.();
        g.toast('NEW STYLE', it.name + ' is yours', 0);
        this.stopPreview();
        if (g.ui) g.buildStyleShop();
        g.afterStyle(kind);
      }
      return this.refresh();
    }
    this.armed = shop ? key : null;
    this.preview(kind, id, shop);
    this.refresh();
  }

  // an outfit goes on your rider for a few seconds, a wrap is shown off on
  // your craft; the rest are a colour, which the row already shows
  preview(kind, id, shop) {
    const g = this.g;
    this.stopPreview();
    if (kind === 'fit') {
      g.previewFit = id;
      g.buildSki();
      this.previewT = setTimeout(() => this.stopPreview(), 9000);
    } else if (kind === 'wrap' && !shop) {
      if (g.spec.car) return g.toast('ON THE WATER ONLY', 'Pick a jet ski or a boat to see it', 0);
      g.showcase(id, { kicker: 'PREVIEW', sub: 'The last tier of the pass · jet skis and boats' });
    } else if (kind === 'wrap') {
      if (g.spec.car) return;
      g.previewWrap = id;
      g.buildSki();
      this.previewT = setTimeout(() => this.stopPreview(), 9000);
      this.previewW = true;
    }
  }

  stopPreview() {
    const g = this.g;
    clearTimeout(this.previewT);
    if (!g.previewFit && !this.previewW) return;
    g.previewFit = null;
    if (this.previewW && !g.showcaseOn) g.previewWrap = null;
    this.previewW = false;
    g.buildSki();
    if (this.armed) {
      this.armed = null;
      this.refresh();
    }
  }

  rewardHtml(r, done, C) {
    if (r.p) return `<span class="pt-rew">${PEARL}<b>${r.p}</b><small>${PEARLS}</small></span>`;
    if (r.c || r.e) return `<span class="pt-rew"><i class="pt-crate${r.e ? ' elite' : ''}" aria-hidden="true"></i><b>${r.e ? 'Elite crate' : 'Crate'}</b><small>${r.e ? 'Best odds' : 'Mystery'}</small></span>`;
    const [kind, id] = r.i.split(':');
    const it = itemOf(kind, id);
    if (!it) return '';
    const worn = C.data.eq[kind] === id;
    const can = kind === 'fit' || kind === 'wrap';
    const btn = done ? `<button type="button" data-k="${r.i}" class="${worn ? 'on' : ''}">${worn ? 'WEARING' : 'WEAR'}</button>` : can ? `<button type="button" data-k="${r.i}">${this.g.previewFit === id && kind === 'fit' ? 'ON YOU…' : 'PREVIEW'}</button>` : '';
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

  refreshShop(C, html) {
    let h = '';
    for (const cat of SHOP) {
      for (const it of cat.items) {
        if (!it.pearls) continue;
        const key = cat.kind + ':' + it.id;
        const has = C.hasCos(cat.kind, it.id);
        const worn = C.data.eq[cat.kind] === it.id;
        const armed = this.armed === key;
        const state = has ? (worn ? 'WEARING' : 'WEAR') : armed ? 'BUY FOR ' + it.pearls + '?' : PEARL + it.pearls;
        h += `<button type="button" data-k="${key}" class="${has ? 'own' : ''}${armed ? ' arm' : ''}${worn ? ' on' : ''}"><i class="pt-sw" style="background:${swatch(it)}"></i><b>${esc(it.name)}</b><small>${KIND[cat.kind]}</small><em>${state}</em></button>`;
      }
    }
    html('pearlShop', h);
  }
}
