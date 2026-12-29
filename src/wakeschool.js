// WAKE SCHOOL: the wakeboarding tutorial. Five short lessons behind your
// own ski or boat, wherever you are:
//
//   1. get up            hang on while the boat pulls you out of the water
//   2. carve             out past the wake on one side, then the other
//   3. jump the wake     cut in hard, with the load held
//   4. a grab            hold the board in the air
//   5. a 180             spin it round and land riding switch
//
// Every lesson watches what the board is really doing, so you learn by doing
// it, and a coach line pipes up when it goes wrong. Fall and you are put back
// on the rope for another go. The words name whatever you are holding: keys,
// a controller's buttons, or a phone's buttons (by what they say while you
// are on the board). The key guide's cap for the lesson pulses too.
//
// It is offered the first couple of times you get on a wakeboard, and it is
// on the wakeboard card (WAKE SCHOOL) whenever you want it. ✕ leaves it,
// SKIP THIS ONE skips a lesson, and leaving part-way keeps your place. It
// pays once (missions.js: WAKE_SCHOOL), when all five lessons have been
// passed. The tricks pay what tricks always pay.
import { el } from './tutorial.js';
import { WAKE_SCHOOL } from './missions.js';
import { money } from './career.js';
import { MODE } from './wakeboard.js';

const DONE = 'ws-done'; // finished: not offered again
const AT = 'ws-at'; // left part-way: the lesson to pick up at
const ASKED = 'ws-asked'; // how many times it has been offered
const PASS = 'ws-pass'; // the lessons passed so far ('11010'), until the school has paid
const OFFERS = 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const LESSONS = [
  { id: 'up', name: 'GET UP', cap: '' },
  { id: 'carve', name: 'CARVE', cap: 'steer' },
  { id: 'jump', name: 'JUMP THE WAKE', cap: 'pop' },
  { id: 'grab', name: 'GRAB', cap: 'grab' },
  { id: 'spin', name: 'SPIN 180', cap: 'steer' },
];
export const WAKE_LESSONS = LESSONS.length;

export const wakeSchoolDone = (g) => !!g.storeGet(DONE, '');
// what the school still pays this rider (it pays once)
export const wakeSchoolOwes = (g) => (g.career.done(WAKE_SCHOOL.id) ? 0 : WAKE_SCHOOL.pay);
const savedLesson = (g) => clamp(parseInt(g.storeGet(AT, '0'), 10) || 0, 0, LESSONS.length - 1);
const passedSaved = (g) => {
  const s = g.storeGet(PASS, '');
  return LESSONS.map((_, i) => s[i] === '1');
};

export class WakeSchool {
  constructor(game) {
    this.g = game;
    this.on = false;
    this.offering = false;
    this.li = 0;
    this.phase = '';
    this.passed = LESSONS.map(() => false);
    const hud = document.getElementById('hud');
    const c = el('section', 'fr ws');
    c.id = 'wakeSchool';
    c.hidden = true;
    c.setAttribute('aria-live', 'polite');
    c.setAttribute('aria-label', 'Wake School');
    c.innerHTML = `
      <div class="fr-head"><span class="fr-kick">WAKE SCHOOL</span><span class="fr-pips">${LESSONS.map(() => '<i></i>').join('')}</span><button class="fr-x" type="button" title="Leave Wake School" aria-label="Leave Wake School">✕</button></div>
      <div class="fr-main"><b class="fr-title"></b></div>
      <span class="fr-bar" hidden><i></i></span>
      <p class="fr-text"></p>
      <p class="fr-coach" hidden></p>
      <div class="fr-acts" hidden></div>`;
    hud.appendChild(c);
    const q = (s) => c.querySelector(s);
    this.ui = { card: c, kick: q('.fr-kick'), pips: [...c.querySelectorAll('.fr-pips i')], title: q('.fr-title'), bar: q('.fr-bar'), fill: q('.fr-bar i'), text: q('.fr-text'), coach: q('.fr-coach'), acts: q('.fr-acts') };
    q('.fr-x').addEventListener('click', () => (this.offering ? this.notNow() : this.phase === 'end' ? this.close() : this.ask()));
    c.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get wake() {
    return this.g.wake;
  }

  // ---------------------------------------------------------------- when
  // you have just got on a wakeboard: offer it (the first couple of times,
  // until it is done). true: the card is up
  onBoard() {
    const g = this.g;
    if (this.on || wakeSchoolDone(g)) return false;
    const n = parseInt(g.storeGet(ASKED, '0'), 10) || 0;
    if (n >= OFFERS) return false;
    g.storeSet(ASKED, String(n + 1));
    this.offer();
    return true;
  }

  // the wakeboard card's WAKE SCHOOL button
  open() {
    const g = this.g;
    if (this.on || !this.wake.on) return;
    this.start(g.storeGet(AT, '') ? savedLesson(g) : 0);
  }

  // the card asks; riding on is an answer too
  offer() {
    const g = this.g, u = this.ui;
    const at = g.storeGet(AT, '') ? savedLesson(g) : 0;
    this.offering = true;
    this.ot = 0;
    this.phase = 'offer';
    document.getElementById('hud').classList.add('fr-on');
    u.card.hidden = false;
    u.card.classList.remove('ok', 'paid', 'now', 'end');
    u.kick.textContent = 'WAKE SCHOOL';
    u.pips.forEach((p, k) => (p.className = k < at ? 'done' : ''));
    u.bar.hidden = true;
    this.coach('');
    this.title(at ? 'CARRY ON AT LESSON ' + (at + 1) + '?' : 'LEARN TO WAKEBOARD?');
    u.text.innerHTML = at
      ? 'Next up: <b>' + LESSONS[at].name + '</b>.'
      : 'Five short lessons right here: getting up, carving, jumping the wake, a grab and a spin. About two minutes.' + (this.owes ? ' Pass all five and it pays <b>' + money(this.owes) + '</b>, once.' : '');
    this.acts([
      [at ? 'CARRY ON' : 'START', () => this.start(at), true],
      ['NOT NOW', () => this.notNow()],
    ]);
  }

  notNow() {
    if (!this.offering) return;
    this.hide();
    if (this.wake.on) this.wake.firstTip();
  }

  // ------------------------------------------------------------ the words
  k(name) {
    return this.wake.k(name);
  }

  get touch() {
    return this.g.mobile && !this.g.input.usingGamepad;
  }

  get owes() {
    return wakeSchoolOwes(this.g);
  }

  // ------------------------------------------------------- start and stop
  // (only: back for the lessons skipped, so the ones passed are not asked again)
  start(from = 0, only = false) {
    const g = this.g;
    if (!this.wake.on) return;
    this.offering = false;
    this.on = true;
    // (until it has paid, a lesson passed on an earlier go still counts)
    this.passed = this.owes ? passedSaved(g) : LESSONS.map(() => false);
    this.only = !!only;
    this.won = 0;
    document.getElementById('hud').classList.add('fr-on');
    this.ui.card.hidden = false;
    this.ui.card.classList.remove('end');
    g.storeSet(ASKED, String(OFFERS)); // (started once: it never needs offering again)
    g.canvas.focus?.();
    this.lesson(clamp(from, 0, LESSONS.length - 1));
  }

  hide() {
    this.on = false;
    this.offering = false;
    this.phase = '';
    this.ui.card.hidden = true;
    document.getElementById('hud').classList.remove('fr-on');
    this.wake.teach('');
  }

  // back aboard, the garage, another craft: school waits (your place is kept)
  left() {
    if (!this.on && !this.offering) return;
    const ended = this.phase === 'end';
    this.hide();
    if (ended) {
      this.g.storeSet(DONE, '1');
      this.g.storeSet(AT, '');
    }
  }

  // ✕: ask first
  ask() {
    if (!this.on || this.phase === 'ask') return;
    const u = this.ui;
    this.back = { phase: this.phase, pt: this.pt };
    this.phase = 'ask';
    u.card.classList.remove('ok', 'paid', 'now');
    u.bar.hidden = true;
    this.coach('');
    this.title('LEAVE WAKE SCHOOL?');
    u.text.innerHTML = (this.owes ? 'Passing all five lessons pays <b>' + money(this.owes) + '</b>. ' : '') + 'Your place is kept. Pick it up again with <b>WAKE SCHOOL</b> on the wakeboard card.';
    this.acts([
      ['KEEP GOING', () => this.resume(), true],
      ['LEAVE', () => this.quit()],
    ]);
  }

  resume() {
    if (this.phase !== 'ask') return;
    const b = this.back;
    this.g.canvas.focus?.();
    if (b.phase === 'paid') return this.next();
    if (b.phase === 'end') {
      this.phase = 'end';
      this.pt = b.pt;
      return this.renderEnd();
    }
    this.begin(true);
  }

  quit() {
    const g = this.g;
    this.hide();
    g.canvas.focus?.();
    if (this.wake.on) g.showHint(this.wake.ctlHint(), 8);
  }

  // the end card closed: carry on riding
  close() {
    this.hide();
    this.g.storeSet(DONE, '1');
    this.g.storeSet(AT, '');
    this.g.canvas.focus?.();
  }

  // ------------------------------------------------------------- lessons
  lesson(i) {
    const g = this.g;
    this.li = i;
    g.storeSet(AT, String(i));
    // (getting up starts in the water, behind the boat)
    const b = this.wake.b;
    if (LESSONS[i].id === 'up' && b && b.mode !== MODE.START) this.wake.restart(false);
    if (!this.wake.on) return;
    this.begin();
  }

  // R (or the card): back on the rope for another go
  again() {
    if (!this.on || !this.wake.on) return;
    this.wake.restart(false);
  }

  begin(again) {
    const u = this.ui;
    const i = this.li, L = LESSONS[i];
    this.phase = 'go';
    this.pt = 0;
    this.upT = 0;
    this.popped = false;
    u.card.classList.remove('ok', 'paid', 'now', 'end');
    u.kick.textContent = 'WAKE SCHOOL · ' + (i + 1) + ' OF ' + LESSONS.length;
    u.pips.forEach((p, k) => (p.className = k < i ? 'done' : k === i ? 'on' : ''));
    u.bar.hidden = true;
    this.acts([['SKIP THIS ONE', () => this.skip()]], true);
    this.wake.teach(L.cap);
    if (again) return this.words();
    this.lt = 0;
    this.tries = 0;
    this.sideL = this.sideR = 0;
    this.said = '';
    this.coach('');
    this.words();
  }

  // what this lesson asks for
  words() {
    const u = this.ui;
    const id = LESSONS[this.li].id;
    const t = this.touch;
    const k = (n) => this.k(n);
    if (id === 'up') {
      this.title('HANG ON');
      u.text.innerHTML = 'You start in the water, holding the handle. Do nothing: the boat takes up the rope and pulls you up onto the board. Ride for a moment once you are up.';
    } else if (id === 'carve') {
      this.title('CARVE OUT WIDE');
      u.text.innerHTML = (t ? 'Push ' + k('steer') + ' left or right' : 'Hold ' + k('steer').replace(' and ', ' or ')) + ' to lean on an edge and cut across behind the boat. Go out past the wake on one side, then cut back through it and out past the other.';
    } else if (id === 'jump') {
      this.title('JUMP THE WAKE');
      u.text.innerHTML = 'Go out wide, then cut back in hard at the wake' + (t ? '' : ' (keep the steering key held)') + ': a hard cut jumps it by itself. Hold ' + k('pop') + ' as you come in to crouch and spring off it much higher. There is no timing to get right.';
    } else if (id === 'grab') {
      this.title('GRAB THE BOARD');
      u.text.innerHTML = 'Jump the wake again. Once you are in the air, hold ' + k('grab') + ' and keep it held until just before you land.';
    } else {
      this.title('SPIN A 180');
      u.text.innerHTML = 'Jump the wake with ' + k('pop') + ' held for a big one. Right as you leave the wake, ' + (t ? 'push ' + k('steer') + ' to one side' : 'press ' + k('steer').replace(' and ', ' or ')) + ' once: the board turns half way round by itself. You land riding backwards: that is riding switch.';
    }
  }

  title(html) {
    if (this._title === html) return;
    this._title = html;
    this.ui.title.innerHTML = html;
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
    if (!this.on && !this.offering) return false;
    const b = this.ui.acts.querySelector('.fr-act.main') || this.ui.acts.querySelector('.fr-act');
    if (!b || this.ui.acts.hidden) return false;
    b.click();
    return true;
  }

  // (wake mode asks: hold off putting a fallen rider back on the rope?)
  holds() {
    return false;
  }

  // HOLD SPACE! in the middle of the screen: for the lessons that jump
  wantsCall() {
    return this.on && this.phase === 'go' && this.li >= 2;
  }

  // the lesson is done: a moment to enjoy it, then on to the next
  pass(label, soft) {
    const g = this.g;
    const u = this.ui;
    const id = LESSONS[this.li].id;
    this.passed[this.li] = true;
    if (this.owes) g.storeSet(PASS, this.passed.map((x) => (x ? '1' : '0')).join(''));
    this.phase = 'paid';
    this.pt = 0;
    u.card.classList.remove('now');
    u.card.classList.add('paid');
    u.bar.hidden = true;
    this.coach('');
    this.acts([]);
    u.pips.forEach((p, k) => (p.className = k <= this.li ? 'done' : ''));
    this.title('NAILED IT');
    const more =
      id === 'up'
        ? 'If you fall, you are put back on the rope. ' + this.k('again') + ' does it any time.'
        : id === 'carve'
          ? 'The harder you cut in, the more the rope loads up, and the bigger the jump.'
          : id === 'jump'
            ? 'Air pays by its height and its time. Clear both sides of the wake for a WAKE TO WAKE, which pays more.'
            : id === 'grab'
              ? 'Hold another key with it for a different grab. The longer you hold it, the more it pays.'
              : 'Keep it held for a 360. Two tricks in one jump pay more.';
    u.text.innerHTML = '<b>' + label + '.</b> ' + (soft ? soft + ' ' : '') + more;
    g.audio.chime?.('lesson');
    this.wake.teach('');
  }

  next() {
    let i = this.li + 1;
    if (this.only) while (i < LESSONS.length && this.passed[i]) i++;
    if (i < LESSONS.length) return this.lesson(i);
    this.finish();
  }

  finish() {
    const g = this.g;
    g.storeSet(AT, '');
    g.storeSet(DONE, '1');
    // the school pays: once, and only with every lesson passed (the career
    // keeps that it has, as it does a mission, so there is no second time)
    this.won = 0;
    if (this.owes && this.passed.every(Boolean) && g.career.complete(WAKE_SCHOOL.id)) {
      this.won = g.career.earn(WAKE_SCHOOL.pay, 'm');
      g.storeSet(PASS, '');
      g.audio.cash?.();
      if (g.earn) {
        g.earn.refresh();
        g.earn.pulse();
      }
    }
    this.wake.teach('');
    this.phase = 'end';
    this.pt = 0;
    this.renderEnd();
    g.audio.chime?.('lesson');
  }

  renderEnd() {
    const u = this.ui;
    const k = (n) => this.k(n);
    u.card.classList.remove('ok', 'now');
    u.card.classList.add('paid', 'end');
    u.kick.textContent = "SCHOOL'S OUT";
    u.pips.forEach((p, i) => (p.className = this.passed[i] ? 'done' : ''));
    u.bar.hidden = true;
    this.coach('');
    // lessons skipped, and the school has not paid yet: it says which, and offers them
    const left = this.owes ? LESSONS.filter((_, i) => !this.passed[i]) : [];
    if (left.length) {
      this.title(left.length <= 2 ? 'NEARLY THERE' : left.length + ' LESSONS TO GO');
      const names = left.map((l) => '<b>' + l.name + '</b>');
      const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
      u.text.innerHTML = 'Wake School pays <b>' + money(this.owes) + '</b> once every lesson is passed. Still to pass: ' + list + '.';
      return this.acts([
        [left.length > 1 ? 'DO THOSE NOW' : 'DO IT NOW', () => this.start(LESSONS.indexOf(left[0]), true), true],
        ['KEEP RIDING', () => this.close()],
      ]);
    }
    this.title(this.won ? '+' + money(this.won) : 'YOU CAN RIDE');
    u.text.innerHTML =
      (this.won ? '<b>Wake School pays once, and you passed all five.</b> ' : '') +
      'There is more in the air: ' + k('flip') + ' for flips and ' + k('roll') + ' for rolls. ' +
      (this.touch ? 'The card sets the tow speed and the rope.' : '<kbd>[</kbd> and <kbd>]</kbd> set the tow speed, <kbd>,</kbd> and <kbd>.</kbd> the rope.') +
      ' A slower boat leaves a bigger wake.';
    this.acts([['KEEP RIDING', () => this.close(), true]]);
  }

  // ---------------------------------------------------------- what happens
  // up on the board (wake mode tells us)
  onUp() {
    if (!this.on || this.phase !== 'go') return;
    if (LESSONS[this.li].id === 'up') {
      this.title('RIDE IT OUT');
      this.coach('');
    }
  }

  // the line was loaded and let go
  onPop() {
    if (this.on && this.phase === 'go') this.popped = true;
  }

  onTakeoff() {}

  // landed (t: the trick it was, or null for a hop too small to name)
  onLand(A, ev, t) {
    if (!this.on || this.phase !== 'go' || !ev.ok) return;
    const id = LESSONS[this.li].id;
    const k = (n) => this.k(n);
    const label = t ? t.label : 'HOP';
    this.ui.card.classList.remove('now');
    if (id === 'jump') {
      if (t && A.t >= 0.4 && A.popped) return this.pass(label);
      // (a bump the wake only carried you over is not a try)
      if (!A.popped) {
        if (A.t > 0.3) this.coach('The wake carried you over, but you did not spring off it. Go out wider and cut back in harder, with ' + k('pop') + ' held as you come in.');
        this.popped = false;
        return;
      }
      if (++this.tries >= 6) return this.pass(label, 'Small, but that will do. A harder cut makes it bigger.');
      this.coach(A.t.toFixed(1) + ' seconds of air. Come in faster from further out, and hold ' + k('pop') + ' all the way in to the wake.');
    } else if (id === 'grab') {
      let held = 0;
      for (let i = 1; i < A.grabs.length; i++) held = Math.max(held, A.grabs[i]);
      if (t && held > 0.12) return this.pass(label);
      // (a bump you only rode over is not a try at it)
      if (!t || A.t < 0.5) return this.coach('That hop was too small to grab. Cut in harder and hold ' + k('pop') + ' into the wake for more air.');
      if (++this.tries >= 5) return this.pass(label, 'No grab yet, but that will do.');
      this.coach('Good jump, but no grab. Press ' + k('grab') + ' as soon as you leave the water and keep it held.');
    } else if (id === 'spin') {
      const half = Math.round(Math.abs(A.spin) / Math.PI);
      if (t && half >= 1) return this.pass(label);
      // (a spin wants a jump loaded with the jump key, and the air to come
      // round in: anything less is not a try at it)
      if (t && !A.loaded && A.t >= 0.6) return this.coach('Good air, but a spin wants ' + k('pop') + ' held as you come in to the wake. Then press ' + k('steer').replace(' and ', ' or ') + ' once right as you leave it.');
      if (!t || A.t < 0.6) return this.coach('That hop was too small to spin. Cut in harder and hold ' + k('pop') + ' into the wake for more air.');
      if (++this.tries >= 5) return this.pass(label, 'No spin yet, but that will do.');
      this.coach('Good jump, but no spin. Hold ' + k('pop') + ' into the wake, then press ' + k('steer').replace(' and ', ' or ') + ' once right as you leave it, while you are still going up. The key you held to cut in does not count.');
    }
    this.popped = false;
  }

  // fell: why, in the words of this lesson
  onFall(why) {
    if (!this.on || this.phase !== 'go') return;
    const id = LESSONS[this.li].id;
    const k = (n) => this.k(n);
    this.ui.card.classList.remove('now');
    this.popped = false;
    let s = '';
    if (/ROTATED/.test(why)) s = 'The board was still turning when it landed. Flips and rolls need a big jump: leave ' + k('flip') + ' alone for this one.';
    else if (/EDGE/.test(why)) s = 'Caught an edge. Land with the board flat and pointing the way you are going: ease off ' + k('steer') + ' before you touch down.';
    else if (/HEELS|FLAT/.test(why)) s = 'Landed too hard. Let go of ' + k('grab') + ' and get the board under you before you come down.';
    else s = id === 'up' ? 'Down. Keep still while the boat pulls: no steering until you are standing.' : id === 'carve' ? 'Down. Ease into the turn: a hard edge at speed will throw you.' : 'Down. You are put back on the rope: go again.';
    this.coach(s);
  }

  // let go of the handle
  onLetGo(why) {
    if (!this.on || this.phase !== 'go') return;
    if (why === 'yanked') this.coach('The rope pulled out of your hands. Cut out more gently, and do not carve hard while the boat is still getting up to speed.');
    else if (why === 'you') this.coach('You let go of the rope. ' + this.k('letgo') + ' is for when you want to stop. You are put back on it in a moment.');
  }

  update(dt) {
    const g = this.g;
    if (this.offering) {
      // (not answered: it goes away by itself)
      if (g.state !== 'ride' || !this.wake.on) return this.hide();
      if ((this.ot += dt) > 25) this.notNow();
      return;
    }
    if (!this.on) return;
    if (g.state !== 'ride' || !this.wake.on) return this.left();
    this.pt += dt;
    if (this.phase === 'go') this.tick(dt);
    else if (this.phase === 'paid') {
      if (this.pt > 2.8) this.next();
    } else if (this.phase === 'end' && this.pt > 60) this.close();
  }

  // the lesson's live help
  tick(dt) {
    const u = this.ui;
    const w = this.wake, b = w.b;
    if (!b) return;
    const id = LESSONS[this.li].id;
    const k = (n) => this.k(n);
    this.lt += dt;
    const now = (on) => u.card.classList.contains('now') !== on && u.card.classList.toggle('now', on);
    const bar = (f) => {
      const show = f > 0;
      if (u.bar.hidden === show) u.bar.hidden = !show;
      if (show) u.fill.style.transform = `scaleX(${clamp(f, 0, 1).toFixed(3)})`;
    };
    const riding = b.mode === MODE.RIDE;
    const air = b.mode === MODE.AIR;
    const down = b.mode === MODE.SWIM || b.mode === MODE.FALL;
    if (id === 'up') {
      this.upT = riding ? this.upT + dt : 0;
      bar(riding ? this.upT / 2 : b.mode === MODE.START ? b.rise * 0.4 : 0);
      this.title(riding ? 'RIDE IT OUT' : b.mode === MODE.START && b.rise > 0.05 ? 'UP YOU COME' : down ? 'BACK ON THE ROPE' : 'HANG ON');
      if (this.upT >= 2) return this.pass('UP AND RIDING');
      return;
    }
    if (id === 'carve') {
      // out past the wake's crest on each side (the boat's right is +)
      const half = w.wakeHalf() + 1.2;
      const lat = w.lat;
      if (riding) {
        if (lat > half) this.sideR = 1;
        if (lat < -half) this.sideL = 1;
      }
      const towards = this.sideR && this.sideL ? 1 : this.sideR ? clamp(-lat / half, 0, 1) : this.sideL ? clamp(lat / half, 0, 1) : clamp(Math.abs(lat) / half, 0, 1);
      bar((this.sideR + this.sideL) * 0.5 + (this.sideR && this.sideL ? 0 : towards * 0.5));
      this.title(this.sideR !== this.sideL ? 'NOW THE OTHER SIDE' : down ? 'BACK ON THE ROPE' : 'CARVE OUT WIDE');
      if (this.sideR && this.sideL) return this.pass('BOTH SIDES');
      if (!this.said && this.lt > 14 && riding) this.coach('Hold ' + k('steer').replace(' and ', ' or ') + ' down: the board keeps cutting across for as long as you lean on the edge.');
      return;
    }
    // the jump lessons: the card lights up as you cut in (hold the load now)
    // and in the air (grab or spin now)
    const loaded = riding && b.charge > 0.05;
    now((!!w.cutIn && !loaded) || (air && id !== 'jump'));
    if (down) this.title('BACK ON THE ROPE');
    else if (b.mode === MODE.START) this.title('HANG ON');
    else if (air) this.title(id === 'grab' ? 'HOLD ' + k('grab') + ' NOW' : id === 'spin' ? 'PRESS ' + k('steer').replace(' and ', ' OR ') + ' ONCE' : this.popped ? 'POPPED!' : 'FLYING');
    else if (loaded) this.title('LOADED: KEEP CUTTING IN');
    else if (w.cutIn) this.title('HOLD ' + k('pop') + ' NOW');
    else this.title(id === 'jump' ? 'JUMP THE WAKE' : id === 'grab' ? 'GRAB THE BOARD' : 'SPIN A 180');
    if (!this.said && this.lt > 25 && riding) this.coach('Steer out wide first, then turn back in and keep the edge held all the way to the wake, with ' + k('pop') + ' held as you come in.');
  }
}
