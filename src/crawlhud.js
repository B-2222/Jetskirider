// The crawl gauge. Crawling is slow, so what tells you how it is going is not
// the speedo: it is how far the car is tipped, which wheels have grip, which
// are spinning or hanging in the air, and which diffs are locked. This draws
// that (pitch, roll, a top view of the four wheels and the three diffs)
// whenever a 4WD is in low range, on a track run, or tipped well over. On
// the range it also coaches: bogged with the diffs open, it says so.

import { clamp } from './util.js';

const DEG = 180 / Math.PI;
// what each lock setting locks: centre, rear, front (carphysics.js LOCK_PARTS)
const PARTS = { OPEN: [0, 0, 0], CENTRE: [1, 0, 0], 'CENTRE + REAR': [1, 1, 0], 'ALL LOCKED': [1, 1, 1], REAR: [0, 1, 0], 'REAR + FRONT': [0, 1, 1] };

const CSS = `
.crawl-hud { position: absolute; left: 172px; bottom: 14px; display: flex; gap: 10px; align-items: flex-end; padding: 7px 10px 6px; background: rgba(5, 20, 29, 0.62); border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 10px; color: #eef6f8; pointer-events: none; z-index: 4; opacity: 0; transition: opacity 0.25s; }
.crawl-hud.on { opacity: 1; }
.crawl-hud[hidden] { display: none; }
.crawl-hud .ch-cell { display: grid; justify-items: center; gap: 1px; }
.crawl-hud svg { width: 52px; height: 52px; display: block; }
.crawl-hud .ch-val { font-family: var(--display); font-weight: 900; font-size: 14px; font-variant-numeric: tabular-nums; line-height: 1; }
.crawl-hud .ch-lbl { font-family: var(--display); font-weight: 800; font-size: 9px; letter-spacing: 0.12em; color: rgba(238, 246, 248, 0.62); line-height: 1.2; }
.crawl-hud .warm { color: #ffb13b; }
.crawl-hud .hot { color: #ff5a44; }
.crawl-hud .ring { fill: rgba(255, 255, 255, 0.05); stroke: rgba(255, 255, 255, 0.28); stroke-width: 1.2; }
.crawl-hud .tick { stroke: rgba(255, 255, 255, 0.3); stroke-width: 1; }
.crawl-hud .body { fill: #eef6f8; }
.crawl-hud .tyre { fill: #10181c; stroke: #eef6f8; stroke-width: 1.2; }
.crawl-hud .wh { stroke-width: 1.4; }
.crawl-hud .wh.grip { fill: #7fd67a; stroke: #7fd67a; }
.crawl-hud .wh.spin { fill: #ffb13b; stroke: #ffb13b; }
.crawl-hud .wh.air { fill: none; stroke: rgba(238, 246, 248, 0.55); stroke-dasharray: 2.5 2; }
.crawl-hud .shaft { stroke: rgba(238, 246, 248, 0.5); stroke-width: 1.6; fill: none; }
.crawl-hud .diff { fill: #2a3a42; stroke: rgba(238, 246, 248, 0.5); stroke-width: 1; }
.crawl-hud .diff.lk { fill: #ffd23a; stroke: #ffd23a; }
@media (pointer: coarse) { .crawl-hud { left: 50%; bottom: auto; top: 96px; transform: translateX(-50%) scale(0.82); transform-origin: top center; padding: 5px 8px 4px; } }
/* (a phone on its side with a school's card up, top left: the gauge goes beside the card) */
@media (pointer: coarse) and (max-height: 520px) { #hud:has(.tut:not([hidden]):not(.end)) .crawl-hud { left: calc(18px + clamp(250px, 100vw - 346px, 380px)); top: 56px; transform: scale(0.82); transform-origin: top left; } }
`;

const SVG = (inner) => `<svg viewBox="0 0 52 52" aria-hidden="true">${inner}</svg>`;
const DIAL = '<circle class="ring" cx="26" cy="26" r="24"/><line class="tick" x1="2" y1="26" x2="8" y2="26"/><line class="tick" x1="44" y1="26" x2="50" y2="26"/>';
// side on (nose to the right) and from behind
const SIDE = '<g class="rot"><path class="body" d="M9 28 L9 21 L15 20 L18 14 L31 14 L35 20 L43 21.5 L43 28 Z"/><circle class="tyre" cx="16" cy="29" r="4.6"/><circle class="tyre" cx="36" cy="29" r="4.6"/></g>';
const BACK = '<g class="rot"><path class="body" d="M14 28 L14 19 L17 12 L35 12 L38 19 L38 28 Z"/><rect class="tyre" x="11" y="24" width="6" height="10" rx="2"/><rect class="tyre" x="35" y="24" width="6" height="10" rx="2"/></g>';
const TOP =
  '<path class="shaft" d="M13 12 H39 M13 40 H39 M26 12 V40"/>' +
  '<rect class="wh" data-w="0" x="6" y="5" width="8" height="14" rx="2.5"/><rect class="wh" data-w="1" x="38" y="5" width="8" height="14" rx="2.5"/>' +
  '<rect class="wh" data-w="2" x="6" y="33" width="8" height="14" rx="2.5"/><rect class="wh" data-w="3" x="38" y="33" width="8" height="14" rx="2.5"/>' +
  '<rect class="diff" data-d="2" x="22.5" y="8.5" width="7" height="7" rx="1.5" transform="rotate(45 26 12)"/>' +
  '<rect class="diff" data-d="0" x="22.5" y="22.5" width="7" height="7" rx="1.5" transform="rotate(45 26 26)"/>' +
  '<rect class="diff" data-d="1" x="22.5" y="36.5" width="7" height="7" rx="1.5" transform="rotate(45 26 40)"/>';

export class CrawlHud {
  constructor(game, coach = false) {
    this.game = game;
    this.coach = coach;
    this.hold = 0;
    this.stuck = 0;
    this.quiet = 0;
    this.shown = false;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    const el = (this.el = document.createElement('div'));
    el.className = 'crawl-hud';
    el.hidden = true;
    el.innerHTML =
      `<div class="ch-cell">${SVG(DIAL + SIDE)}<span class="ch-val" data-v="p">0°</span><span class="ch-lbl">PITCH</span></div>` +
      `<div class="ch-cell">${SVG(DIAL + BACK)}<span class="ch-val" data-v="r">0°</span><span class="ch-lbl">ROLL</span></div>` +
      `<div class="ch-cell">${SVG(TOP)}<span class="ch-val" data-v="l">OPEN</span><span class="ch-lbl">DIFFS</span></div>`;
    (document.getElementById('hud') || document.body).appendChild(el);
    const rot = el.querySelectorAll('.rot');
    this.$ = {
      pr: rot[0], rr: rot[1],
      p: el.querySelector('[data-v="p"]'), r: el.querySelector('[data-v="r"]'), l: el.querySelector('[data-v="l"]'),
      wh: [0, 1, 2, 3].map((i) => el.querySelector(`[data-w="${i}"]`)),
      df: [0, 1, 2].map((i) => el.querySelector(`[data-d="${i}"]`)),
    };
    this.was = { p: null, r: null, l: null, wh: [], df: [] };
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    if (on) this.el.hidden = false;
    // (after the next layout, so the fade runs)
    requestAnimationFrame(() => this.el.classList.toggle('on', this.shown));
    if (!on) setTimeout(() => !this.shown && (this.el.hidden = true), 300);
  }

  // A touch screen with a school's card up: the card has the gauge's place.
  // (A phone on its side: the CSS puts the gauge beside the card.) Anywhere
  // else it goes under the card, wherever that ends, and under the track
  // run's clock if that is there too (course.js puts it under the card)
  place(dt) {
    if (!this.game.mobile) return;
    this.placeT = (this.placeT || 0) - dt;
    if (this.placeT > 0) return;
    this.placeT = 0.3;
    const card = window.innerHeight > 520 ? document.getElementById('tut') : null;
    const s = this.el.style;
    if (!card || card.hidden || card.classList.contains('end')) {
      if (this.placed) s.left = s.top = s.transform = s.transformOrigin = '';
      this.placed = false;
      return;
    }
    const r = card.getBoundingClientRect();
    const chip = document.querySelector('.course-chip.under:not([hidden])');
    s.left = Math.round(r.left) + 'px';
    s.top = Math.round(r.bottom + 6 + (chip ? chip.offsetHeight + 6 : 0)) + 'px';
    s.transform = 'scale(0.82)';
    s.transformOrigin = 'top left';
    this.placed = true;
  }

  update(dt) {
    const G = this.game;
    const ok = G.state === 'ride' && G.isCar && !G.isBike && !G.walker && !(G.photo && G.photo.on);
    if (!ok) {
      this.stuck = 0;
      return this.show(false);
    }
    const T = G.phys.tele, C = G.spec.car;
    const tip = Math.max(Math.abs(T.pitch), Math.abs(T.roll));
    if (tip > 0.24 && T.speed < 14) this.hold = 5;
    else this.hold = Math.max(0, this.hold - dt);
    const want = T.low || (G.courses && G.courses.on) || this.hold > 0;
    this.show(!!want);
    if (this.coach) this.advise(dt, T, C);
    if (!want) return;
    this.place(dt);
    const $ = this.$, was = this.was;
    const level = (deg) => (deg >= 33 ? 'ch-val hot' : deg >= 22 ? 'ch-val warm' : 'ch-val');
    const p = Math.round(T.pitch * DEG), r = Math.round(T.roll * DEG);
    if (p !== was.p) {
      was.p = p;
      $.pr.setAttribute('transform', `rotate(${-clamp(p, -60, 60)} 26 26)`);
      $.p.textContent = Math.abs(p) + '°';
      $.p.className = level(Math.abs(p));
    }
    if (r !== was.r) {
      was.r = r;
      $.rr.setAttribute('transform', `rotate(${clamp(r, -60, 60)} 26 26)`);
      $.r.textContent = Math.abs(r) + '°';
      $.r.className = level(Math.abs(r) * 1.25); // (it goes over sideways sooner than end over end)
    }
    const ws = T.wheels;
    for (let i = 0; i < 4; i++) {
      const w = ws && ws[i];
      const s = !w || !w.contact || w.fz < 250 ? 'air' : w.slip > 1.1 ? 'spin' : 'grip';
      if (s !== was.wh[i]) {
        was.wh[i] = s;
        $.wh[i].setAttribute('class', 'wh ' + s);
      }
    }
    const lp = PARTS[T.lockName] || PARTS.OPEN;
    // (a part-time 4WD has no centre diff: in 4WD its axles are locked together)
    const lk = [lp[0] || (C.drive === 'part' && T.awd) ? 1 : 0, lp[1], lp[2]];
    for (let i = 0; i < 3; i++) {
      if (lk[i] !== was.df[i]) {
        was.df[i] = lk[i];
        $.df[i].setAttribute('class', lk[i] ? 'diff lk' : 'diff');
      }
    }
    const name = !T.awd ? '2WD' : T.lockName === 'ALL LOCKED' ? 'ALL' : T.lockName === 'CENTRE + REAR' ? 'C + R' : T.lockName === 'REAR + FRONT' ? 'R + F' : T.lockName;
    if (name !== was.l) {
      was.l = name;
      $.l.textContent = name;
      $.l.style.fontSize = name.length > 5 ? '11px' : '';
    }
  }

  // bogged, foot down, going nowhere: say what would help (one thing at a time)
  advise(dt, T, C) {
    const G = this.game;
    this.quiet = Math.max(0, this.quiet - dt);
    const gas = G.phys.ctrl.throttle > 0.5 && !T.reverse;
    let spin = 0;
    if (T.wheels) for (const w of T.wheels) if (w.contact && w.slip > 1.1) spin++;
    this.stuck = gas && T.speed < 0.7 && !T.drowned && T.uy > 0.5 ? this.stuck + dt : 0;
    if (this.stuck < 2.2 || this.quiet > 0) return;
    const p = G.phys;
    const locks = C.locks || [0, 1, 2, 3];
    let tip = '';
    if (!T.awd) tip = 'Going nowhere in 2WD: put it in <b>4WD</b> (<kbd>C</kbd>).';
    else if (C.low > 0 && !T.low) tip = 'Going nowhere in high range: stop and take <b>LOW</b> range (<kbd>Z</kbd>).';
    else if (spin && p.lock < locks.length - 1) tip = 'A wheel is spinning and the others have stopped: <b>lock the diffs</b> (<kbd>X</kbd>).';
    else if (G.courses && G.courses.on) tip = 'Stuck. Back off and take another line, or <kbd>R</kbd> puts you back at the last gate.';
    if (!tip) return;
    G.showHint(tip, 4.5);
    this.quiet = 25;
    this.stuck = 0;
  }
}
