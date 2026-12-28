// What you're saving for, and every way to earn it.
//
//  - THE GOAL: your next step up (a ski or boat clearly faster than the
//    fastest you own, or the one you picked with HOW TO EARN IT in the
//    garage). A chip on the water shows how far off it is; when you can
//    afford it the chip says so and takes you to it.
//  - WAYS TO EARN: one list of everything that pays, what it pays, and a GO
//    button that puts you there. Opened from the chip, from CASH in the
//    garage, and from a craft you can't afford.
//
// It changes no prices and no payouts: it only shows the ones the game has.

// how much faster a craft has to be to count as a step up (so the first goal
// is a real upgrade on the free ski, not something 3 km/h quicker)
const STEP_UP = 1.05;

import { SKIS } from './specs.js';
import { money, RACE_PAY, HIRE } from './career.js';
import { MISSIONS, TRICK_SCHOOL, BIKE_SCHOOL } from './missions.js';
import { dayNow, progText, SWEEP_PAY, streakPay } from './daily.js';
import { DRAG_PAY } from './drag.js';
import { COP_JOBS } from './police.js';
import { CLEAR_PAY } from './salvage.js';
import { BOOK_ENTRY_PAY, BOOK_PAGE_PAY, CRATE_EVERY, masteryPay } from './progress.js';
import { levelPay } from './levels.js';

const SAVE = 'goal-id';
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const nice = (n) => n.split(' ').map((w) => (/^\d/.test(w) ? w : w[0] + w.slice(1).toLowerCase())).join(' ');

export class Earn {
  constructor(game) {
    this.g = game;
    // the chip on the water
    const chip = el('button', 'goal-chip');
    chip.id = 'goalChip';
    chip.type = 'button';
    chip.hidden = true;
    chip.innerHTML = '<small></small><b></b><span class="goal-bar"><i></i></span>';
    chip.addEventListener('pointerdown', (e) => e.stopPropagation());
    chip.addEventListener('click', () => {
      const G = this.goal();
      if (G && G.left <= 0) this.toGarage(G.spec.id);
      else this.open();
      chip.blur();
    });
    document.querySelector('#hud .hud-prog').prepend(chip);
    this.chip = { el: chip, name: chip.querySelector('small'), left: chip.querySelector('b'), bar: chip.querySelector('i') };
    // the list
    const box = el('div');
    box.id = 'earnBox';
    box.hidden = true;
    box.innerHTML = `<div class="pick-panel earn-panel" role="dialog" aria-label="Ways to earn cash">
      <div class="earn-head"><h2>WAYS TO EARN</h2><button class="earn-x" type="button" aria-label="Close">✕</button></div>
      <div class="earn-goal" id="earnGoal"></div>
      <div class="pick-list earn-list" id="earnList"></div>
      <button class="link" id="earnClose" type="button">Back</button>
    </div>`;
    $('app').appendChild(box);
    this.box = box;
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    box.addEventListener('click', (e) => {
      if (e.target === box) this.close();
    });
    box.querySelector('.earn-x').addEventListener('click', () => this.close());
    $('earnClose').addEventListener('click', () => this.close());
    // the garage: CASH opens the list
    const w = document.querySelector('#menu .wallet');
    if (w) {
      w.classList.add('wallet-btn');
      w.setAttribute('role', 'button');
      w.tabIndex = 0;
      w.title = 'Ways to earn cash';
      w.appendChild(el('span', 'wallet-earn', 'EARN'));
      w.addEventListener('click', () => this.open());
      w.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') this.open();
      });
    }
    // a craft you can't afford: how to earn it (and it becomes the goal)
    $('btnEarn').addEventListener('click', () => {
      const s = SKIS[this.g.skiIndex];
      if (s && this.canBeGoal(s)) this.setGoal(s.id);
      this.open();
    });
    this.refresh();
  }

  get isOpen() {
    return !this.box.hidden;
  }

  canBeGoal(s) {
    return s.price > 0 && !s.admin && !s.retired && !s.wip && !this.g.career.owns(s.id);
  }

  // the top speed of the fastest ski or boat you own (m/s)
  best() {
    let v = 0;
    for (const s of SKIS) if (!s.car && !s.admin && this.g.career.owns(s.id)) v = Math.max(v, s.top || 0);
    return v;
  }

  // your next step up: of the skis and boats clearly faster than yours, the
  // dearest you can pay for now, or else the cheapest. (Nothing faster left:
  // the cheapest craft of any kind you don't own.)
  stepUp() {
    const cash = this.g.career.cash;
    const need = this.best() * STEP_UP;
    let next = null, can = null, any = null;
    for (const s of SKIS) {
      if (!this.canBeGoal(s)) continue;
      if (!any || s.price < any.price) any = s;
      if (s.car || !(s.top > need)) continue;
      if (!next || s.price < next.price) next = s;
      if (s.price <= cash && (!can || s.price > can.price)) can = s;
    }
    return can || next || any;
  }

  // { spec, left, pct, picked } or null (you own the lot)
  goal() {
    const C = this.g.career;
    const id = this.g.storeGet(SAVE, '');
    let spec = id ? SKIS.find((s) => s.id === id) : null;
    const picked = !!spec && this.canBeGoal(spec);
    if (!picked) spec = this.stepUp();
    if (!spec) return null;
    const left = Math.max(0, spec.price - C.cash);
    return { spec, left, pct: Math.min(1, C.cash / spec.price), picked };
  }

  setGoal(id) {
    this.g.storeSet(SAVE, id || '');
    this.refresh();
  }

  // the chip, and the garage's EARN button on a craft you can't afford
  refresh() {
    const G = this.goal();
    const c = this.chip;
    const key = G ? G.spec.id + '|' + G.left : '';
    if (key !== this._key) {
      this._key = key;
      c.el.hidden = !G;
      if (G) {
        const can = G.left <= 0;
        c.el.classList.toggle('can', can);
        c.name.textContent = (can ? 'YOU CAN BUY THE ' : 'NEXT · ') + G.spec.name;
        c.left.textContent = can ? 'BUY IT NOW' : money(G.left) + ' TO GO';
        c.bar.style.transform = `scaleX(${G.pct.toFixed(3)})`;
        c.el.title = can ? 'You can afford the ' + G.spec.name + ': go and buy it' : 'Ways to earn cash';
        // (the first time you can afford it: say so)
        if (can && this._canId !== G.spec.id && this.g.state === 'ride' && this._seen && !(this.g.firstRide && this.g.firstRide.on)) {
          this.g.toast('YOU CAN AFFORD IT', 'The ' + G.spec.name + ' is ' + money(G.spec.price) + '. Tap the cash chip to buy it.', 0);
          this.pulse();
        }
        this._canId = can ? G.spec.id : null;
      }
      this._seen = true;
    }
    const be = $('btnEarn');
    if (be) {
      const s = SKIS[this.g.skiIndex];
      const short = s && this.canBeGoal(s) ? s.price - this.g.career.cash : 0;
      be.hidden = !(short > 0);
      if (short > 0) be.textContent = G && G.spec.id === s.id && G.picked ? 'SAVING UP FOR IT' : 'HOW TO EARN IT';
    }
    if (this.isOpen) this.renderGoal();
  }

  pulse() {
    const c = this.chip.el;
    c.classList.remove('bump');
    void c.offsetWidth;
    c.classList.add('bump');
  }

  // to the garage, on that craft
  toGarage(id) {
    const g = this.g;
    this.close();
    const i = SKIS.findIndex((s) => s.id === id);
    if (g.state === 'ride') g.openMenu();
    g.showTab?.('garage');
    if (i >= 0 && i !== g.skiIndex) g.selectSki(i);
    else g.refreshMenu();
  }

  open() {
    const g = this.g;
    if (g.school && g.school.on) return g.showHint('Finish or leave ' + g.school.cfg.nice + ' first (✕ on the card).', 2.4);
    if (g.surfSchool && g.surfSchool.on) return;
    if (g.firstRide && g.firstRide.on) return; // (Trick School: its last card opens this)
    if (g.bikeSchool && g.bikeSchool.on) return g.showHint('Finish or leave Bike School first (✕ on the card).', 2.4);
    if (g.photo && g.photo.on) return;
    g.closeChat?.();
    g.closeRaces?.();
    this.render();
    this.box.hidden = false;
    this.box.querySelector('.earn-list').scrollTop = 0;
    if (g.input.usingGamepad) g.setPadFocus(this.box.querySelector('.earn-list button:not(:disabled)') || $('earnClose'));
  }

  close() {
    if (!this.box.hidden) this.box.hidden = true;
  }

  // run it on the water: from the garage that means RIDE first (on a craft you own)
  go(fn) {
    const g = this.g;
    this.close();
    if (g.state === 'ride') return fn();
    if (!g.career.owns(g.spec.id)) {
      const last = g.storeGet('ski-id', '');
      const i = SKIS.findIndex((s) => s.id === last && g.career.owns(s.id) && !s.car);
      g.selectSki(i >= 0 ? i : SKIS.findIndex((s) => g.career.owns(s.id) && !s.car));
    }
    g.afterRide = fn;
    g.rideClick();
  }

  // a spot lined up with the nearest jump ramp, a run-up away
  rampSpot() {
    const g = this.g;
    const ramps = g.world.ramps;
    if (!ramps || !ramps.length) return null;
    const p = g.phys;
    let best = null, bd = 1e9;
    for (const r of ramps) {
      const d = Math.hypot(r.x - p.px, r.z - p.pz);
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
    return { x: best.x - best.c * 70, z: best.z + best.s * 70, yaw: best.yaw, ramp: best };
  }

  renderGoal() {
    const box = $('earnGoal');
    const G = this.goal();
    box.textContent = '';
    if (!G) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const can = G.left <= 0;
    box.classList.toggle('can', can);
    const t = el('div', 'eg-txt');
    t.append(el('small', '', can ? 'YOU CAN AFFORD' : G.picked ? 'SAVING UP FOR' : 'NEXT UP'), el('b', '', G.spec.name), el('span', '', can ? money(G.spec.price) + ' · you have ' + money(this.g.career.cash) : money(G.left) + ' to go · ' + money(this.g.career.cash) + ' of ' + money(G.spec.price)));
    const bar = el('span', 'goal-bar');
    const fill = el('i');
    fill.style.transform = `scaleX(${G.pct.toFixed(3)})`;
    bar.appendChild(fill);
    t.appendChild(bar);
    const b = el('button', can ? 'go small' : '', can ? 'BUY IT' : 'CHANGE');
    b.type = 'button';
    b.title = can ? 'To the garage, on the ' + G.spec.name : 'Pick another craft in the garage, then press HOW TO EARN IT on it';
    b.addEventListener('click', () => this.toGarage(G.spec.id));
    box.append(t, b);
  }

  render() {
    const g = this.g;
    const C = g.career;
    const MAP = g.map;
    const list = $('earnList');
    list.textContent = '';
    this.renderGoal();
    const mm = g.mapMult();
    const $$ = (n) => money(Math.round(n * mm));
    const head = (t) => list.appendChild(el('div', 'rg-head', t));
    // a way to earn: title, what it pays, what it is, and GO (or why not)
    const way = (title, pay, sub, go, off) => {
      const b = el('button', 'earn-way');
      b.type = 'button';
      const l = el('span', 'ew-txt');
      l.append(el('b', '', title), el('small', '', sub));
      const r = el('span', 'ew-pay');
      r.append(el('i', '', pay));
      if (go && !off) r.append(el('em', '', 'GO'));
      b.append(l, r);
      b.disabled = !go || !!off;
      if (go) b.addEventListener('click', () => this.go(go));
      list.appendChild(b);
      return b;
    };
    // a line that just tells you (no button)
    const line = (text, pay, cls) => {
      const d = el('div', 'earn-line' + (cls ? ' ' + cls : ''));
      d.append(el('span', '', text), el('b', '', pay));
      list.appendChild(d);
      return d;
    };
    const land = g.state === 'ride' ? g.isCar : !!g.spec.car;
    head('QUICK CASH · ' + MAP.name);
    if (land) {
      // (on a dirt bike: the jump park, where its tricks pay double)
      const bike = g.state === 'ride' ? g.isBike : !!(g.spec.car && g.spec.car.bike);
      const ji = (MAP.carSpots || []).findIndex((s) => s.name === 'Jump park');
      // Bike School, until it has paid (on a bike of your own)
      const bs = bike && ji >= 0 && !C.done(BIKE_SCHOOL.id) && (g.state === 'ride' || C.owns(g.spec.id));
      if (bs) way('BIKE SCHOOL', money(BIKE_SCHOOL.pay) + ' · paid once', 'Seven short lessons at the jump park, from the brakes to a backflip. It pays when you have passed all seven.', () => g.openBikeSchool()).classList.add('best');
      if (bike && ji >= 0) way('JUMP PARK TRICKS', '$300 to $1,500+ a jump', 'Flips, whips, Supermans and more off the four big jumps of the Dustbowl Jump Park. Air tricks on a dirt bike pay 2x on this coast, and slides and wheelies keep your combo going between jumps.', () => g.goJumpPark(ji)).classList.toggle('best', !bs);
      else if (ji >= 0) line('Dirt bike air tricks pay 2x at the Jump park: bring a bike from the garage.', '');
      way('RACES AND JOBS', 'Pays every time', 'The MX race, 4WD taxi fares and more: the full list for the coast', () => g.openRaces());
      line('Buoy races, jumps and tricks pay on the water: pick a ski or boat in the garage.', '');
    } else {
      // Trick School, while any of its lessons still pays
      const school = TRICK_SCHOOL.reduce((a, l) => a + (C.done(l.id) ? 0 : l.pay), 0);
      if (school) way('TRICK SCHOOL', money(school) + ' · paid once', 'Three short lessons on borrowed craft at Palm Bay: a 180 powerslide, a wave jump and a backflip on a stand-up.', () => g.replayFirstRide()).classList.add('best');
      const rs = this.rampSpot();
      const zone = !MAP.noZone;
      const bonus = MAP.bonus && MAP.bonus.id !== 'land' ? ' Here: ' + MAP.bonus.text.charAt(0).toLowerCase() + MAP.bonus.text.slice(1) + '.' : '';
      way(
        'JUMPS AND TRICKS',
        '$35 to $400+ a trick',
        'Every jump, slide and spin pays. String them together for a combo up to x8.' + bonus,
        rs
          ? () => {
              g.teleport({ x: rs.x, z: rs.z, yaw: rs.yaw });
              g.showHint('<b>Flat out, straight up the ramp.</b> The bigger the air, the more it pays.', 4);
            }
          : zone
            ? () => {
                if (!g.inZone) g.jumpSpot();
              }
            : null
      ).classList.toggle('best', !school);
      const r = C.race(MAP.id);
      const tall = g.raceTooTall();
      way('BUOY RACE', $$(RACE_PAY[0]) + ' to ' + $$(RACE_PAY[2]), tall ? MAP.race.name + ' goes under a low bridge: bring a ski or a low boat' : MAP.race.name + ': bronze ' + $$(RACE_PAY[0]) + ', silver ' + $$(RACE_PAY[1]) + ', gold ' + $$(RACE_PAY[2]) + '. ' + $$(750) + ' more for every rider you beat.' + (r ? '' : ' You have not raced here yet.'), () => g.goRace('circle'), tall);
      if (g.drag.on) way('DRAG STRIP', $$(DRAG_PAY.loss) + ' to ' + $$(DRAG_PAY.win + DRAG_PAY.perfect), 'A quarter mile against a rival: ' + $$(DRAG_PAY.win) + ' for a win, ' + $$(DRAG_PAY.loss) + ' for a loss, ' + $$(DRAG_PAY.perfect) + ' more for a perfect start.', () => g.goRace('drag'));
      if (g.taxi.on) {
        const tx = g.taxi;
        const waiting = tx.state === 'wait' && tx.pax;
        const riding = g.state === 'ride';
        const jobGo = (kind, ready) => () => (ready() ? g.goJob(kind) : g.openRaces());
        way('WATER TAXI', 'Fare + tip', (waiting ? tx.pax.name + ' is waiting. ' : 'Pick people up and drop them off. ') + 'Fares pay by distance, tips by how smooth the ride is.' + (riding && !waiting ? ' Nobody is waiting just now: another fare soon.' : ''), jobGo('taxi', () => g.taxi.state === 'wait' && !!g.taxi.pax), riding && !waiting);
        const S = g.salvage.spill;
        way('LOST CARGO', S ? money(Math.round(g.salvage.worth() * mm)) + ' + ' + $$(CLEAR_PAY) : $$(CLEAR_PAY) + ' for the lot', S ? S.left + ' pieces adrift. Ride over them to pick them up, with a bonus for the lot.' : 'Cargo falls off the boats now and then. Ride over the pieces to pick them up, with a bonus for the lot.' + (riding ? ' Nothing adrift just now.' : ''), jobGo('cargo', () => !!g.salvage.spill), riding && !S);
      }
      if (g.cops.on) way('POLICE MISSIONS', $$(COP_JOBS[0].pay) + ' to ' + $$(COP_JOBS[COP_JOBS.length - 1].pay), 'Six chases, from ' + nice(COP_JOBS[0].name) + ' to ' + nice(COP_JOBS[COP_JOBS.length - 1].name) + ': police skis, patrol boats, roadblocks and the helicopter. Each pays 1.5x the first time. Get busted and you pay a fine.', () => g.openRaces());
      if (!g.taxi.on) line('Taxi fares, lost cargo and police jobs are on every other map (MAP tab in the garage).', '');
    }
    // one-off missions: the next few
    const left = MISSIONS.filter((m) => !C.done(m.id));
    if (left.length) {
      head('MISSIONS · PAID ONCE EACH · ' + left.length + ' LEFT');
      for (const m of left.slice(0, 4)) line(m.text, money(m.pay));
      if (left.length > 4) line('And ' + (left.length - 4) + ' more in the PROGRESS tab.', '', 'dim');
    }
    // today's three
    const today = C.today(dayNow());
    head('TODAY · NEW EVERY DAY');
    for (const c of today) line(c.text + (c.done ? '' : ' · ' + progText(c, c.prog)), c.done ? 'Done' : money(c.pay), c.done ? 'done' : '');
    line('All three in one day', C.data.daily.sweep ? 'Done' : money(SWEEP_PAY), C.data.daily.sweep ? 'done' : '');
    const sn = C.data.streak.n || 0;
    line('Come back tomorrow: day ' + (sn + 1) + ' of your streak', money(streakPay(sn + 1)));
    // what pays while you just ride
    head('PAYS WHILE YOU RIDE');
    line('Ski mastery: each ski levels up as you ride it', money(masteryPay(1)) + ' to ' + money(masteryPay(10)));
    line('Level up: your rider level (LV ' + C.data.lv + ' now)', C.data.lv < 2 ? money(levelPay(2)) + ' next' : money(levelPay(C.data.lv + 1)) + ' next');
    line('Trick book: tick off a trick, or a whole page (BOOK tab)', money(BOOK_ENTRY_PAY) + ' · ' + money(BOOK_PAGE_PAY));
    line('Mystery crate: free every ' + Math.round(CRATE_EVERY / 60) + ' minutes of riding', 'Style or cash');
    line('Ski hire shack: takes money while you ride (costs ' + money(HIRE.cost[0]) + ', races and jobs list)', money(HIRE.rate[1]) + ' a minute');
  }
}
