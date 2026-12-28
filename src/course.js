// The IRONBARK RANGE's track runs. Drive through a track's START arch and
// the clock runs until its FINISH: every gate has to be taken in order, and
// you have to stay on the track between them (leave it, or go round a
// gate, and you are put back at the last gate with time added). Roll it or
// bog it and R puts you back at the last gate too, so one mistake never
// ends a ten-minute run. Finishing pays the track's money, more for a
// quick time.

import { clock } from './races.js';
import { GRADES } from './rangeland.js';
import { trackMedal, trackPay, trackRepeat } from './rangetracks.js';
import { dayNow, weekOf } from './daily.js';

const RESET_PEN = 15; // seconds added for going back to the last gate
const OFF_LIMIT = 4; // seconds off the track before you are put back
const MEDAL = ['BRONZE', 'SILVER', 'GOLD'];
export const COURSE_KEY = (id) => 'trk-' + id;
const money = (n) => '$' + n.toLocaleString('en-US');
const nth = (k) => k + (k % 100 >= 11 && k % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][k % 10] || 'th');
// what a repeat of a track pays, in words (n: finishes of it this week so far)
const repeatNote = (n) => (n < 1 ? '' : nth(n + 1) + ' finish this week: ' + (trackRepeat(n) === 0.5 ? 'half pay' : trackRepeat(n) === 0.2 ? 'a fifth of the pay' : 'a tenth of the pay') + ', full pay again next week');

const CSS = `
.course-chip { position: absolute; left: 50%; top: 58px; transform: translateX(-50%); display: grid; grid-template-columns: auto auto auto; align-items: center; gap: 4px 14px; padding: 7px 14px 8px; background: rgba(5, 20, 29, 0.74); border: 1px solid rgba(255, 255, 255, 0.16); border-left: 5px solid var(--cc, #3b82d6); border-radius: 10px; color: #eef6f8; pointer-events: none; z-index: 5; white-space: nowrap; }
.course-chip[hidden] { display: none; }
.course-chip .cc-name { font-family: var(--display); font-weight: 900; font-style: italic; letter-spacing: 0.06em; font-size: 15px; }
.course-chip .cc-time { font-family: var(--display); font-weight: 900; font-size: 22px; font-variant-numeric: tabular-nums; color: #ffd84a; }
.course-chip .cc-gate { font-family: var(--display); font-weight: 800; font-size: 13px; letter-spacing: 0.06em; color: rgba(238, 246, 248, 0.8); }
.course-chip .cc-bar { grid-column: 1 / -1; height: 4px; border-radius: 2px; background: rgba(255, 255, 255, 0.14); overflow: hidden; }
.course-chip .cc-bar i { display: block; height: 100%; width: 0; background: var(--cc, #3b82d6); }
.course-chip .cc-warn { grid-column: 1 / -1; font-family: var(--display); font-weight: 900; letter-spacing: 0.08em; font-size: 13px; color: #ff7a66; text-align: center; }
.course-chip .cc-warn:empty { display: none; }
.course-chip.off { border-color: #ff5a44; animation: cc-pulse 0.7s ease-in-out infinite; }
.course-chip.under { top: auto; bottom: 74px; }
@keyframes cc-pulse { 50% { background: rgba(120, 20, 10, 0.78); } }
@media (pointer: coarse) { .course-chip { top: 46px; padding: 4px 10px 6px; gap: 2px 10px; } .course-chip .cc-time { font-size: 17px; } .course-chip .cc-name { font-size: 12px; } .course-chip.under { top: auto; bottom: 8px; } }
/* (a phone on its side: the school's card has the top left corner, so the clock goes beside it, without the track's name) */
@media (pointer: coarse) and (max-height: 520px) { .course-chip.under { top: max(6px, env(safe-area-inset-top, 0px)); bottom: auto; left: calc(18px + clamp(250px, 100vw - 346px, 380px)); transform: none; } .course-chip.under .cc-name { display: none; } }
`;

export class Courses {
  constructor(game, land, scene) {
    this.game = game;
    this.land = land;
    this.scene = scene;
    this.list = land.courses;
    this.run = null;
    this.placing = false;
    this.prev = new Map(); // (how far past each start line you were last frame)
    this.hinted = {};
    this._q = {};
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    const el = (this.el = document.createElement('div'));
    el.className = 'course-chip';
    el.hidden = true;
    el.innerHTML = '<span class="cc-name"></span><span class="cc-time">0:00.0</span><span class="cc-gate"></span><div class="cc-bar"><i></i></div><div class="cc-warn"></div>';
    (document.getElementById('hud') || document.body).appendChild(el);
    this.$ = { name: el.querySelector('.cc-name'), time: el.querySelector('.cc-time'), gate: el.querySelector('.cc-gate'), bar: el.querySelector('.cc-bar i'), warn: el.querySelector('.cc-warn') };
  }

  get on() {
    return !!this.run;
  }

  best(id) {
    return this.game.career.race(COURSE_KEY(id));
  }

  // finishes of this track so far this week (a track pays in full once a
  // week, less for each repeat), and what the next one pays without a medal
  runs(id) {
    return this.game.career.trackRuns(id, weekOf(dayNow()));
  }

  payNow(C, medal = -1, n = this.runs(C.id)) {
    const G = this.game;
    return trackPay(C, medal, n, G.starMult ? G.starMult() : 1);
  }

  // how far past a gate's line the car is (+ = through it), and how far
  // off its middle
  gateAt(g, p, o) {
    const dx = p.px - g.x, dz = p.pz - g.z;
    o.d = dx * g.dx + dz * g.dz;
    o.lat = dx * g.rx + dz * g.rz;
    return o;
  }

  update(dt) {
    const G = this.game;
    const ok = G.state === 'ride' && G.isCar && !G.isBike && !G.walker;
    if (!ok) {
      if (this.run) this.cancel('left');
      return;
    }
    const p = G.phys;
    const o = this._g || (this._g = {});
    if (!this.run) {
      // waiting: through a START arch, the right way, starts its clock
      for (const C of this.list) {
        const g = C.gates[0];
        this.gateAt(g, p, o);
        const was = this.prev.get(C.id);
        this.prev.set(C.id, o.d);
        if (Math.abs(o.lat) < g.hw + 0.5 && Math.abs(o.d) < 8) {
          if (was !== undefined && was < 0 && o.d >= 0) return this.start(C);
          if (!this.hinted[C.id] && o.d < 0) {
            this.hinted[C.id] = true;
            const b = this.best(C.id), n = this.runs(C.id);
            G.showHint(`<b>${C.name.toUpperCase()}</b> · ${GRADES[C.grade].name} · ${(C.L / 1000).toFixed(1)} km · this run pays <b>${money(this.payNow(C, -1, n))}</b>${n ? ' (' + repeatNote(n) + ')' : ', more for a medal time'}${b ? ' · your best ' + clock(b.best) : ''}. Drive through the START arch to go.`, n ? 7 : 5);
          }
        }
      }
      return;
    }
    const r = this.run, C = r.c;
    r.t += dt;
    // the next gate: through it, between its posts
    const g = C.gates[r.i];
    this.gateAt(g, p, o);
    if (r.d !== null && r.d < 0 && o.d >= 0 && Math.abs(o.lat) < g.hw + 0.5) this.pass();
    r.d = this.run ? o.d : null;
    if (!this.run) return;
    // on the track, between the last gate and the next?
    const q = this.land.nearestTrack(p.px, p.pz, 40, this._q);
    const last = C.gates[r.i - 1], next = C.gates[r.i];
    let off = '';
    if (!q || q.t !== C.track) off = 'OFF THE TRACK';
    else {
      const Z = q.t.zi[q.i] >= 0 ? this.land.zones[q.t.zi[q.i]] : null;
      const lim = ((Z && Z.p.wide) || q.t.w) + 4.5;
      if (q.d > lim) off = 'OFF THE TRACK';
      else if (q.s > next.s + 14) off = 'MISSED A GATE';
      else if (q.s < last.s - 30) off = 'WRONG WAY';
    }
    if (off) {
      r.off += dt;
      r.why = off;
      if (r.off > OFF_LIMIT) return this.back(off);
    } else r.off = Math.max(0, r.off - dt * 2);
    // on its roof or its side: say how to carry on
    const T = p.tele;
    r.flip = T.uy < 0.35 || T.drowned ? r.flip + dt : 0;
    if (r.flip > 2.2 && !r.flipHint) {
      r.flipHint = true;
      G.showHint(`<b>${T.drowned ? 'DROWNED IT' : 'ROLLED IT'}</b>: press <kbd>R</kbd> to go back to the last gate (+${RESET_PEN} s).`, 5);
    }
    this.draw();
  }

  draw() {
    const r = this.run, C = r.c, $ = this.$;
    // (Track School's card has the top of the screen: the chip sits low)
    const under = !!(this.game.school && this.game.school.on);
    if (this.el._under !== under) this.el.classList.toggle('under', (this.el._under = under));
    // (a touch screen that is not a phone on its side: right under the card,
    // wherever that ends. The crawl gauge goes under this: crawlhud.js)
    if (this.game.mobile && (this._pl = ((this._pl || 0) + 1) % 20) === 1) {
      const card = under && window.innerHeight > 520 ? document.getElementById('tut') : null;
      const s = this.el.style;
      if (card && !card.hidden) {
        const b = card.getBoundingClientRect();
        s.left = Math.round(b.left) + 'px';
        s.top = Math.round(b.bottom + 6) + 'px';
        s.bottom = 'auto';
        s.transform = 'none';
      } else s.left = s.top = s.bottom = s.transform = '';
    }
    const txt = clock(r.t + r.pen);
    if ($.time._t !== txt) $.time.textContent = $.time._t = txt;
    const gate = 'GATE ' + (r.i - 1) + ' / ' + (C.gates.length - 1);
    if ($.gate._t !== gate) $.gate.textContent = $.gate._t = gate;
    const w = Math.round(((r.i - 1) / (C.gates.length - 1)) * 100) + '%';
    if ($.bar._t !== w) $.bar.style.width = $.bar._t = w;
    const warn = r.off > 0.6 ? r.why + ' · BACK TO THE LAST GATE IN ' + Math.max(1, Math.ceil(OFF_LIMIT - r.off)) : '';
    if ($.warn._t !== warn) {
      $.warn.textContent = $.warn._t = warn;
      this.el.classList.toggle('off', !!warn);
    }
  }

  start(C) {
    const G = this.game;
    this.run = { c: C, i: 1, t: 0, pen: 0, resets: 0, off: 0, why: '', d: null, flip: 0, flipHint: false };
    this.el.hidden = false;
    this.el.style.setProperty('--cc', C.grade === 'black' ? '#8a929c' : GRADES[C.grade].col);
    this.$.name.textContent = C.name.toUpperCase();
    this.scene.gates.show(C.gates[1]);
    G.banner(C.name.toUpperCase() + ' · GO!', 1.6);
    // (a repeat of a track this week pays less: said again as the clock starts)
    const n = this.runs(C.id);
    if (n) G.toast('THIS RUN PAYS ' + money(this.payNow(C, -1, n)), repeatNote(n).replace(/^./, (c) => c.toUpperCase()) + '.', 0);
    // a track with a bog hole deeper than this 4WD can breathe in
    if (C.deep && G.spec.car && !G.spec.car.snorkel) G.toast('DEEP WATER ON THIS TRACK', 'The bog hole is over a metre deep and this 4WD has no snorkel: it will drown there.', 0);
    G.input.rumble?.(0.5, 0.8, 200);
    G.audio.tick?.();
    this.draw();
  }

  // through the next gate
  pass() {
    const r = this.run, C = r.c, G = this.game;
    r.i++;
    r.off = 0;
    r.flipHint = false;
    G.audio.tick?.();
    if (r.i >= C.gates.length) return this.finish();
    this.scene.gates.show(C.gates[r.i]);
    // the car's last good spot is this gate from now on
    const g = C.gates[r.i - 1];
    G.safe.x = g.x;
    G.safe.z = g.z;
    G.safe.yaw = g.yaw;
  }

  // R, or too long off the track: back to the last gate passed, time added
  back(why) {
    const r = this.run, G = this.game;
    if (!r) return false;
    const g = r.c.gates[r.i - 1];
    r.pen += RESET_PEN;
    r.resets++;
    r.off = 0;
    r.flip = 0;
    r.flipHint = false;
    r.d = null;
    this.placing = true;
    G.teleport({ x: g.x, z: g.z, yaw: g.yaw });
    this.placing = false;
    G.showHint(`<b>${why || 'BACK TO THE LAST GATE'}</b> · +${RESET_PEN} s`, 2.6);
    this.draw();
    return true;
  }

  // (main.js: R during a run)
  onRespawn() {
    if (!this.run || this.placing) return false;
    return this.back('');
  }

  finish() {
    const r = this.run, C = r.c, G = this.game;
    const time = Math.round((r.t + r.pen) * 10) / 10;
    const medal = trackMedal(C, time);
    // (in full for the week's first finish of this track, less for a repeat)
    const n = this.runs(C.id), pay = this.payNow(C, medal, n);
    const best = G.career.finishCourse(C.id, time, medal, weekOf(dayNow()), pay);
    G.banner((medal >= 0 ? MEDAL[medal] : 'FINISHED') + ' · ' + clock(time), 2.8);
    G.toast(C.name.toUpperCase(), (medal >= 0 ? MEDAL[medal].charAt(0) + MEDAL[medal].slice(1).toLowerCase() : 'Finished') + ' in ' + clock(time) + (r.resets ? ' · ' + r.resets + (r.resets === 1 ? ' reset' : ' resets') : ' · clean run') + (best ? ' · new best!' : ''), pay);
    G.gainXp?.(600 + Math.max(0, medal) * 250);
    G.masteryXp?.(500 + Math.max(0, medal) * 250);
    G.input.rumble?.(0.6, 0.9, 300);
    this.end();
    // what going round again pays (and the arch says so again on the way in)
    this.hinted[C.id] = false;
    G.showHint(`Another run of <b>${C.name.toUpperCase()}</b> pays <b>${money(this.payNow(C, -1, n + 1))}</b>: ${repeatNote(n + 1)}.`, 7);
  }

  cancel(why) {
    if (!this.run || this.placing) return;
    const C = this.run.c;
    this.end();
    if (why !== 'left') this.game.showHint(`<b>${C.name.toUpperCase()}</b>: run ended. Drive through the START arch to go again.`, 3);
  }

  end() {
    this.run = null;
    this.prev.clear();
    this.el.hidden = true;
    this.el.classList.remove('off');
    this.scene.gates.show(null);
  }
}
