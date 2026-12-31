// TRICK SCHOOL: the starter tutorial. A brand-new rider is lent a fast ski and
// taught the things that are fun and not obvious, one short lesson each:
//
//   1. a 180 powerslide           on a lent DUGITE 325
//   2. big air off a wave         on the same 325
//   3. a backflip                 on a lent FREESTYLE STANDUP
//
// Each lesson pays once (missions.js: TRICK_SCHOOL), and the tricks pay what
// tricks always pay, so a rider who passes all three ends up with enough for
// a first ski of their own, and the last card takes them to the garage to buy
// it. The lent craft go back; the free SHENANIGAN 90 is theirs either way.
//
// ✕ skips the whole school (straight onto the 90), SKIP THIS ONE skips a
// lesson, and Controls has "Play Trick School" for later. Leave part-way and
// the next RIDE picks it up at the same lesson.
//
// It runs at Palm Bay (flat water and a friendly wave zone), for a save that
// has never ridden. (The 4WDs have 4WD School and surfing has Surf School:
// tutorial.js, surfschool.js.)
import { el } from './tutorial.js';
import { money } from './career.js';
import { TRICK_SCHOOL } from './missions.js';
import { step } from './steps.js';
import { skiById } from './specs.js';
import { SURF } from './surf.js';

const DONE = 'fr-done'; // finished or skipped: not offered again
const AT = 'ts-at'; // left part-way: the lesson to pick up at
export const SCHOOL_MAP = 'bay';
export const LENT_SKI = 'rxp'; // DUGITE 325
export const LENT_STANDUP = 'sfree'; // FREESTYLE STANDUP
const KMH = 3.6;
const TURN = 2.62; // a slide this far round (rad) is a 180 (tricks.js: 150 degrees)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// what each lesson is ridden on, and where
const LESSONS = [
  { craft: LENT_SKI, where: 'flat', name: '180 POWERSLIDE' },
  { craft: LENT_SKI, where: 'wave', name: 'WAVE JUMP' },
  { craft: LENT_STANDUP, where: 'wave', name: 'BACKFLIP' },
];

export class FirstRide {
  constructor(game) {
    this.g = game;
    this.on = false;
    this.here = game.map.id === SCHOOL_MAP;
    this.li = 0;
    const hud = document.getElementById('hud');
    const c = el('section', 'fr');
    c.id = 'firstRide';
    c.hidden = true;
    c.setAttribute('aria-live', 'polite');
    c.setAttribute('aria-label', 'Trick School');
    c.innerHTML = `
      <div class="fr-head"><span class="fr-kick">TRICK SCHOOL</span><span class="fr-pips"><i></i><i></i><i></i></span><button class="fr-x" type="button" title="Skip Trick School" aria-label="Skip Trick School">✕</button></div>
      <div class="fr-main"><b class="fr-title"></b><span class="fr-live" hidden><span class="fr-dir" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2 L21 13 H15 V22 H9 V13 H3 Z"/></svg></span><b class="fr-dist"></b></span></div>
      <span class="fr-bar" hidden><i></i></span>
      <p class="fr-text"></p>
      <p class="fr-coach" hidden></p>
      <div class="fr-acts" hidden></div>`;
    hud.appendChild(c);
    const q = (s) => c.querySelector(s);
    this.ui = { card: c, kick: q('.fr-kick'), pips: [...c.querySelectorAll('.fr-pips i')], title: q('.fr-title'), live: q('.fr-live'), dir: q('.fr-dir'), dist: q('.fr-dist'), bar: q('.fr-bar'), fill: q('.fr-bar i'), text: q('.fr-text'), coach: q('.fr-coach'), acts: q('.fr-acts') };
    q('.fr-x').addEventListener('click', () => (this.phase === 'end' ? this.close() : this.ask()));
    c.addEventListener('pointerdown', (e) => e.stopPropagation());
    // (the screen dips to black while you are moved or handed another craft)
    this.fade = el('div', 'fr-fade');
    document.getElementById('app').appendChild(this.fade);
  }

  // ---------------------------------------------------------------- when
  // a save that has never ridden, or one that left the school part-way
  // (or ?firstride=1 / Controls, to play it again)
  wanted() {
    const g = this.g;
    if (this.force) return true;
    if (g.storeGet(DONE, '')) return false;
    const d = g.career.data;
    // (left part-way: picked up again, unless that was long ago)
    if (g.storeGet(AT, '')) {
      if (d.rt < 1800) return true;
      g.storeSet(AT, '');
      g.storeSet(DONE, '1');
      return false;
    }
    const fresh = d.rt < 90 && d.owned.length === 1 && !d.stats.races && !Object.keys(d.missions).length && d.lv === 1;
    // (anyone who has played before is never sent to school)
    if (!fresh) g.storeSet(DONE, '1');
    return fresh;
  }

  // RIDE was pressed: start it, if this is that ride
  onRide() {
    const g = this.g;
    if (this.on || !this.here || g.isCar || g.spec.car || (g.school && g.school.on) || g.surfSchool.want || g.afterRide) return false;
    if (!this.wanted()) return false;
    const again = this.force;
    this.force = false;
    this.start(again ? 0 : clamp(parseInt(g.storeGet(AT, '0'), 10) || 0, 0, LESSONS.length - 1));
    return true;
  }

  // ------------------------------------------------------------ the words
  // the button for it, on whatever this rider is holding
  k(name) {
    const g = this.g;
    const pad = g.input.usingGamepad;
    const touch = g.mobile && !pad;
    const pb = (n) => `<span class="pb pb-${n}">${n}</span>`;
    if (name === 'gas') return pad ? pb('RT') : touch ? '<b>GAS</b>' : '<kbd>W</kbd>';
    if (name === 'steer') return pad ? pb('LS') : touch ? 'the <b>STEER</b> stick' : '<kbd>A</kbd> or <kbd>D</kbd>';
    if (name === 'slide') return pad ? pb('A') : touch ? '<b>SLIDE</b>' : '<kbd>Shift</kbd>';
    if (name === 'back') return pad ? pb('B') : touch ? '<b>PULL BACK</b>' : '<kbd>Space</kbd>';
    return '';
  }

  // (thumbs on a screen: the gas thumb rolls up onto SLIDE to hold both)
  get touch() {
    return this.g.mobile && !this.g.input.usingGamepad;
  }

  // ------------------------------------------------------- start and stop
  start(from = 0) {
    const g = this.g;
    this.on = true;
    this.t = 0;
    // (what the save had made before school: nothing, for a new rider)
    this.e0 = g.career.data.rt < 90 ? 0 : g.career.data.earned;
    this.passed = LESSONS.map(() => false);
    this.lt = this.farT = 0;
    document.getElementById('hud').classList.add('fr-on');
    this.ui.card.hidden = false;
    this.ui.card.classList.remove('end');
    step('school');
    this.lesson(from, true);
  }

  // hand the lent craft back (your own ski again)
  giveBack() {
    if (this.g.lentId) this.g.unlend();
  }

  hide() {
    this.on = false;
    this.phase = '';
    this.pending = null;
    this.ui.card.hidden = true;
    this.fade.classList.remove('on');
    document.getElementById('hud').classList.remove('fr-on');
  }

  // the garage, a 4WD, a board, on foot: school waits (RIDE picks it up again)
  pause() {
    if (!this.on) return;
    const ended = this.phase === 'end';
    this.hide();
    this.giveBack();
    if (ended) this.g.storeSet(DONE, '1');
  }

  // ✕: ask first (it pays, and it only asks once)
  ask() {
    if (!this.on || this.phase === 'ask') return;
    const u = this.ui;
    this.back = { phase: this.phase, pt: this.pt };
    this.phase = 'ask';
    u.card.classList.remove('ok', 'paid', 'now');
    u.live.hidden = u.bar.hidden = u.coach.hidden = true;
    this.title("SKIP TRICK SCHOOL?");
    const left = TRICK_SCHOOL.reduce((a, l) => a + (this.g.career.done(l.id) ? 0 : l.pay), 0);
    u.text.innerHTML = (left ? 'It pays <b>' + money(left) + '</b> and takes about two minutes. ' : '') + 'You can play it later from Controls in the garage.';
    this.acts([
      ['KEEP GOING', () => this.resume(), true],
      ['SKIP IT', () => this.quit()],
    ]);
  }

  resume() {
    if (this.phase !== 'ask') return;
    const b = this.back;
    if (b.phase === 'go') return this.begin();
    if (b.phase === 'paid') return this.next();
    this.phase = b.phase;
    this.pt = b.pt;
    if (b.phase === 'end') this.renderEnd();
  }

  // skipped for good: straight onto your own ski, back at the start
  quit() {
    const g = this.g;
    const riding = g.state === 'ride';
    this.hide();
    g.storeSet(DONE, '1');
    g.storeSet(AT, '');
    const lent = !!g.lentId;
    this.giveBack();
    if (riding && lent) g.teleport('lagoon');
    this.after();
    if (riding) g.showHint(g.ctlHint(), 8);
  }

  // the end card closed: carry on riding
  close() {
    this.hide();
    this.g.storeSet(DONE, '1');
    this.after();
  }

  after() {
    const g = this.g;
    g.canvas.focus?.();
    if (g.earn) {
      g.earn.refresh();
      g.earn.pulse();
    }
  }

  // ------------------------------------------------------------- lessons
  // (quick: the first one starts where you already are, with no wait)
  // (again: the same lesson, put back in front of the next wave for another go)
  lesson(i, quick, again) {
    const g = this.g;
    const L = LESSONS[i];
    this.li = i;
    g.storeSet(AT, String(i));
    this.phase = 'move';
    this.pt = quick ? 9 : 0;
    this.fade.classList.toggle('on', !quick);
    this.pending = () => {
      if (g.spec.id !== L.craft) g.lend(L.craft);
      g.teleport(L.where === 'wave' ? this.waveSpot() : 'lagoon');
      this.fade.classList.remove('on');
      this.begin(again);
    };
    if (quick) this.runPending();
  }

  runPending() {
    const f = this.pending;
    this.pending = null;
    if (f) f();
  }

  begin(again) {
    const g = this.g;
    const u = this.ui;
    const i = this.li;
    this.phase = 'go';
    this.pt = 0;
    this.wt = 9;
    this.farT = 0;
    u.card.classList.remove('ok', 'paid', 'now', 'end');
    // (another go at the same lesson: the count of tries and the help stay)
    if (again) return;
    this.lt = 0; // (how long this lesson has been going)
    this.tries = 0;
    this.offGas = false;
    this.said = '';
    u.kick.textContent = 'TRICK SCHOOL · ' + (i + 1) + ' OF ' + LESSONS.length;
    u.pips.forEach((p, k) => (p.className = k < i ? 'done' : k === i ? 'on' : ''));
    u.live.hidden = LESSONS[i].where !== 'wave';
    u.bar.hidden = true;
    this.coach('');
    const lent = g.lentId ? skiById(g.lentId).name : '';
    if (i === 0) {
      this.title('PULL A 180');
      // (short on a touch screen: the card shares it with the stick)
      u.text.innerHTML = this.touch
        ? (lent ? 'This <b>' + lent + '</b> is on loan. ' : '') + 'Hold ' + this.k('gas') + '. At speed, steer hard over and roll your thumb from ' + this.k('gas') + ' up onto ' + this.k('slide') + '. Hold it there until you face backwards.'
        : (lent ? 'You are on a borrowed <b>' + lent + '</b>. ' : '') + 'Hold ' + this.k('gas') + ' and keep it held. Once you are flying, turn hard with ' + this.k('steer') + ' and hold ' + this.k('slide') + ' as well. Keep it all held until you face back the way you came.';
    } else if (i === 1) {
      this.title('JUMP A WAVE');
      u.text.innerHTML = 'Follow the arrow to the swell. Hit a wave straight on and flat out, before it breaks.' + (this.touch ? '' : ' In the air, ' + this.k('back') + ' lifts the nose.');
    } else {
      this.title('BACKFLIP');
      u.text.innerHTML =
        (lent ? 'Now a <b>' + lent + '</b>. ' : '') +
        (this.touch ? 'Hit a wave flat out. In the air, hold ' + this.k('back') + ' until you see the water again.' : 'Ride at a wave flat out. The moment you leave the water, hold ' + this.k('back') + ' and keep it held until you can see the water again.');
    }
    this.acts([['SKIP THIS ONE', () => this.skip()]], true);
  }

  title(html) {
    if (this._title === html) return;
    this._title = html;
    this.ui.title.innerHTML = html;
  }

  // something school is in the way of (the races list): the card says so
  note(html) {
    if (this.on && this.phase === 'go') this.coach(html);
  }

  // a line of help under the words (it changes as you try)
  coach(html) {
    const c = this.ui.coach;
    if (this.said === html && c.hidden === !html) return;
    this.said = html;
    c.hidden = !html;
    c.innerHTML = html;
  }

  // the card's buttons: [label, fn, main]. small: one quiet text button
  acts(list, small) {
    const a = this.ui.acts;
    a.textContent = '';
    a.classList.toggle('small', !!small);
    for (const [label, fn, main] of list) {
      const b = el('button', 'fr-act' + (main ? ' main' : ''), label);
      b.type = 'button';
      b.addEventListener('click', () => {
        b.blur();
        fn();
      });
      a.appendChild(b);
    }
    a.hidden = !list.length;
  }

  skip() {
    if (this.on && this.phase === 'go') this.next();
  }

  // the gamepad's ▲ presses the card's main button (or skips this lesson)
  padAct() {
    if (!this.on) return false;
    const b = this.ui.acts.querySelector('.fr-act.main') || this.ui.acts.querySelector('.fr-act');
    if (!b || this.ui.acts.hidden) return false;
    b.click();
    return true;
  }

  // the lesson's trick is landed: paid (once), then on to the next
  pass(label, soft) {
    const g = this.g;
    const u = this.ui;
    const L = TRICK_SCHOOL[this.li];
    const pay = g.career.complete(L.id) ? g.career.earn(L.pay, 'm') : 0;
    this.passed[this.li] = true;
    step('l' + (this.li + 1));
    this.phase = 'paid';
    this.pt = 0;
    u.card.classList.remove('now');
    u.card.classList.add('paid');
    u.live.hidden = u.bar.hidden = true;
    this.coach('');
    this.acts([]);
    u.pips.forEach((p, k) => (p.className = k <= this.li ? 'done' : ''));
    this.title(pay ? '+' + money(pay) : 'NAILED IT');
    u.text.innerHTML = '<b>' + label + '.</b> ' + (soft ? soft + ' ' : '') + (pay ? 'School pays once for each lesson. The trick itself pays every time you land it.' : 'You have had the school pay for this one. The trick itself pays every time.');
    g.audio.chime?.('lesson');
    if (pay) g.audio.cash?.();
    g.refreshCareerUi?.();
  }

  next() {
    if (this.li + 1 < LESSONS.length) return this.lesson(this.li + 1);
    this.finish();
  }

  // school's out: the lent craft goes back, and the money has somewhere to go
  finish() {
    const g = this.g;
    this.phase = 'move';
    this.pt = 0;
    this.fade.classList.add('on');
    g.storeSet(AT, '');
    g.storeSet(DONE, '1');
    step('grad');
    this.pending = () => {
      this.giveBack();
      g.teleport('lagoon');
      this.fade.classList.remove('on');
      this.phase = 'end';
      this.pt = 0;
      this.renderEnd();
      g.audio.chime?.('lesson');
    };
  }

  renderEnd() {
    const g = this.g;
    const u = this.ui;
    const made = Math.max(0, g.career.data.earned - this.e0);
    const G = g.earn && g.earn.goal();
    u.card.classList.remove('ok', 'now');
    u.card.classList.add('paid', 'end');
    u.kick.textContent = "SCHOOL'S OUT";
    u.pips.forEach((p, k) => (p.className = this.passed[k] ? 'done' : ''));
    u.live.hidden = u.bar.hidden = true;
    this.coach('');
    const list = [];
    if (G && G.left <= 0) {
      this.title('BUY YOUR FIRST SKI');
      u.text.innerHTML = 'You made <b>' + money(made) + '</b>: enough for the <b>' + G.spec.name + '</b>. The loan skis go back, and your SHENANIGAN 90 stays yours.';
      list.push(['TO THE GARAGE', () => {
        this.close();
        g.earn.toGarage(G.spec.id);
      }, true]);
    } else {
      // (skipped lessons still pay, whenever they are played)
      const owed = TRICK_SCHOOL.reduce((a, l) => a + (g.career.done(l.id) ? 0 : l.pay), 0);
      this.title(this.passed.some(Boolean) ? 'YOU MADE ' + money(made) : 'YOUR FIRST SKI');
      u.text.innerHTML =
        (G ? 'Your first buy, the <b>' + G.spec.name + '</b>, is <b>' + money(G.left) + '</b> away.' : 'The loan skis go back.') +
        (owed ? ' The lessons you skipped still pay <b>' + money(owed) + '</b>, in the ways to earn list.' : ' Tricks, races and missions all pay.');
      list.push(['WAYS TO EARN', () => {
        this.close();
        g.earn.open();
      }, true]);
    }
    list.push(['KEEP RIDING', () => this.close()]);
    this.acts(list);
  }

  // ---------------------------------------------------------------- waves
  // where the surf is, in its own terms: s along the way the waves travel
  // (from the middle of the zone), l along the crest
  surfAt(x, z) {
    const S = this.g.waves.surf;
    const rx = x - S.cx, rz = z - S.cz;
    return { s: rx * S.dx + rz * S.dz, l: rx * S.nx + rz * S.nz };
  }

  // the wave to go for: the nearest one coming at you that has not broken
  waveGoal() {
    const g = this.g;
    const S = g.waves.surf;
    const p = g.phys;
    S.update(p.time);
    const me = this.surfAt(p.px, p.pz);
    let best = null, bs = 1e9;
    for (let i = 0; i < S.count; i++) {
      const w = S.waves[i];
      if (w.amp < 0.8 || w.sc > w.sb + 12) continue; // (too small yet, or white water)
      const lc = clamp(me.l, w.lc - w.half * 0.6, w.lc + w.half * 0.6);
      const ahead = me.s - w.sc; // (metres it still has to come to reach you)
      const d = Math.hypot(ahead, me.l - lc);
      const score = d + (ahead < 6 ? 400 : 0); // (behind it: the next one instead)
      if (score < bs) {
        bs = score;
        best = { x: S.cx + S.dx * w.sc + S.nx * lc, z: S.cz + S.dz * w.sc + S.nz * lc, d, behind: ahead < 6 };
      }
    }
    return best && !best.behind ? best : null;
  }

  // seconds until the next wave is worth going for (a lull between sets)
  nextWaveIn() {
    const S = this.g.waves.surf;
    const t = this.g.phys.time;
    const k0 = Math.floor(t / SURF.period) * SURF.setN - SURF.setN;
    let best = Infinity;
    for (let k = k0; k <= k0 + SURF.setN * 4; k++) {
      const dt = S.spawnTime(k) + 9 - t; // (nine seconds for it to stand up)
      if (dt > 0 && dt < best) best = dt;
    }
    return Number.isFinite(best) ? best : 0;
  }

  // the wave to start in front of: the one nearest to breaking that is
  // standing up and still has room to run
  wavePick() {
    const S = this.g.waves.surf;
    let pick = null;
    for (let i = 0; i < S.count; i++) {
      const w = S.waves[i];
      if (w.amp < 0.8 || w.sc > w.sb - 60) continue;
      if (!pick || w.sc > pick.sc) pick = w;
    }
    return pick;
  }

  // where a wave lesson starts: in front of a wave that is on its way, facing it
  waveSpot() {
    const g = this.g;
    const S = g.waves.surf;
    S.update(g.mp.worldTime ? g.mp.worldTime() : g.phys.time);
    const pick = this.wavePick();
    const s = pick ? Math.min(pick.sc + 120, SURF.sBreak + 130) : SURF.sBreak + 110;
    const l = pick ? clamp(pick.lc, -60, 60) : 0;
    const x = S.cx + S.dx * s + S.nx * l, z = S.cz + S.dz * s + S.nz * l;
    // (facing into the swell)
    return { x, z, yaw: Math.atan2(S.dz, -S.dx) };
  }

  // ---------------------------------------------------------- what happens
  // a trick landed (main.js: the Tricks callback)
  onTrick(label, pts, kind, info) {
    if (!this.on || this.phase !== "go" || kind === "note") return;
    info = info || {};
    const i = this.li;
    if (i === 0) {
      if (/\b(180|360)\b/.test(label)) return this.pass(label);
      if (!info.water || !/SLIDE/.test(label)) return;
      // (a few good goes at it: that will do, and the next one will be better.
      // One fewer on a touch screen, where it is all thumbs)
      if (++this.tries >= (this.touch ? 3 : 4)) return this.pass(label, 'Close enough: hold it a little longer and it is a 180.');
      this.coach(
        this.offGas
          ? this.touch
            ? 'Roll your thumb from ' + this.k('gas') + ' onto ' + this.k('slide') + ' without lifting it: the gas has to stay on.'
            : 'Stay on ' + this.k('gas') + ' all the way round: no gas, no slide.'
          : 'Nearly. Keep the turn and ' + this.k('slide') + ' held for longer, right until the nose points back where you came from.'
      );
      this.offGas = false;
    } else if (i === 1) {
      if (!info.air) return;
      if (!info.wave) return this.coach('That was air, but not off a wave. Follow the arrow out to the swell.');
      if (info.air >= 0.9 || ++this.tries >= 3) return this.pass(label);
      this.coach('That is the idea. Now a bigger one: hit the steep part of the wave, flat out.');
    } else {
      if (/FLIP/.test(label)) return this.pass(label);
      if (!info.air) return;
      this.tries++;
      this.coach(this.tries < 2 ? 'Good air. Next time hold ' + this.k('back') + ' the moment you leave the water, and keep it held.' : 'Hold ' + this.k('back') + ' sooner and for longer: all the way round, until you can see the water.');
    }
  }

  update(dt) {
    if (!this.on) return;
    const g = this.g;
    if (g.state !== 'ride') return;
    if (g.isCar) return this.pause();
    // (on foot or on a board: the card waits until you are back on the craft)
    const away = !!g.walker || !!(g.surf && g.surf.on);
    if (this.ui.card.hidden !== away) this.ui.card.hidden = away;
    if (away) return;
    this.t += dt;
    this.pt += dt;
    if (this.phase === 'move') {
      if (this.pt > 0.32) this.runPending();
    } else if (this.phase === 'go') this.tick(dt);
    else if (this.phase === 'paid') {
      if (this.pt > 2.8) this.next();
    } else if (this.phase === 'end' && this.pt > 60) this.close();
  }

  // the lesson's live help
  tick(dt) {
    const g = this.g;
    const p = g.phys;
    const u = this.ui;
    const i = this.li;
    this.lt += dt;
    if (i === 0) {
      // how far round the slide is
      const sl = g.tricks.slide;
      const sliding = sl.on && sl.time > 0.15;
      if (u.bar.hidden === sliding) u.bar.hidden = !sliding;
      // (let off the gas part-way round: that is what ended it)
      if (sliding && Math.abs(sl.yaw) < TURN && p.ctrl.throttle < 0.3) this.offGas = true;
      if (sliding) {
        const f = Math.min(1, Math.abs(sl.yaw) / TURN);
        u.fill.style.transform = `scaleX(${f.toFixed(3)})`;
        // (the slide is scored when it ends: all the way round, then let go)
        this.title(f >= 1 ? "THAT'S A 180!" : 'KEEP HOLDING');
      } else this.title('PULL A 180');
      if (!this.tries && !this.said) {
        const kmh = Math.abs(p.tele.speed) * KMH;
        if (this.lt > 14 && kmh < 20) this.coach('Hold ' + this.k('gas') + ' down first. No gas means no steering.');
        else if (this.lt > 26) this.coach(this.touch ? 'Get some speed up, steer hard over, then slide your thumb from ' + this.k('gas') + ' up onto ' + this.k('slide') + ' without lifting it.' : 'Get some speed up, then turn hard and hold ' + this.k('slide') + ' at the same time, with ' + this.k('gas') + ' still down.');
      }
      return;
    }
    // the wave lessons: an arrow to the next wave, or how long until one comes
    if ((this.wt += dt) > 0.2) {
      this.wt = 0;
      const S = g.waves.surf;
      const me = this.surfAt(p.px, p.pz);
      const goal = this.waveGoal();
      // (wandered right off, or through the set and out the back with nothing
      // left to hit: back in front of the next wave, so another go is seconds
      // away. With no wave to be put in front of, only from well out the back.)
      const lost = Math.hypot(me.s, me.l) > 700 || (!goal && me.s < (this.wavePick() ? SURF.sBreak - 60 : SURF.spawnS + 120));
      this.farT = lost ? this.farT + 0.2 : 0;
      // (not in the middle of a jump)
      if (this.farT > 2.4 && !p.tele.airborne) return this.lesson(i, false, true);
      // (in a lull: head up into the swell, where they come from)
      const gx = goal ? goal.x : S.cx + S.dx * (SURF.sBreak - 120), gz = goal ? goal.z : S.cz + S.dz * (SURF.sBreak - 120);
      const dx = gx - p.px, dz = gz - p.pz;
      const rel = Math.atan2(dx * -p.fhz + dz * p.fhx, dx * p.fhx + dz * p.fhz);
      u.dir.style.transform = `rotate(${rel.toFixed(2)}rad)`;
      const wait = goal ? 0 : this.nextWaveIn();
      const txt = goal ? (goal.d < 12 ? 'GO!' : Math.round(goal.d / 5) * 5 + ' m') : wait > 1 ? Math.ceil(wait) + ' s' : '';
      if (this._dist !== txt) u.dist.textContent = this._dist = txt;
      const lull = !goal && wait > 3;
      if (lull && !this.said) this.coach('The next set is on its way. Wait here, then go flat out at the first wave.');
      else if (!lull && this.said.startsWith('The next set')) this.coach('');
    }
    if (i === 2) {
      // in the air: now is when to pull
      const air = p.tele.airborne && (p.tele.airTime || 0) > 0.05;
      if (u.card.classList.contains('now') !== air) u.card.classList.toggle('now', air);
      this.title(air ? 'HOLD ' + this.k('back') + ' NOW' : 'BACKFLIP');
    } else if (!this.said && this.lt > 35) this.coach('Aim straight at the wave, not along it, and stay on the gas all the way up its face.');
  }
}
