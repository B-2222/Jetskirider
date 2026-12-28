// BIKE SCHOOL: the dirt bike tutorial. Seven short lessons at the Dustbowl
// Jump Park, each one on the right piece of dirt, on your own bike:
//
//   1. gas and brakes        on the leg home (flat, no jumps)
//   2. a wheelie             same straight
//   3. a powerslide          into the last two berms
//   4. big air               off THE LONG SHOT
//   5. a pop off the lip     same jump
//   6. a Superman            same jump
//   7. a backflip            same jump
//
// Every lesson watches what the bike is really doing, so you learn by doing
// it, and a coach line pipes up when it goes wrong. Come off, or ride on
// past, and you are put back at the start of the lesson for another go. The
// words name whatever you are holding: keys, a controller's buttons, or a
// phone's buttons (by what they say at that moment). The key guide's cap for
// the lesson pulses too (keyguide.js).
//
// It is offered the first few times you ride a bike on the coast, and it is
// in the garage (BIKE SCHOOL, with a bike picked) and in Controls. ✕ leaves
// it, SKIP THIS ONE skips a lesson, and leaving part-way keeps your place.
// It pays once (missions.js: BIKE_SCHOOL), when all seven lessons have been
// passed: a lesson skipped can be come back to, and a second time through
// pays nothing. The tricks pay what tricks always pay.
// (Trick School: firstride.js. 4WD School: tutorial.js. Surf School:
// surfschool.js.)
import { el } from './tutorial.js';
import { BIKE_SCHOOL } from './missions.js';
import { money } from './career.js';

const DONE = 'bs-done'; // finished: not offered again
const AT = 'bs-at'; // left part-way: the lesson to pick up at
const ASKED = 'bs-asked'; // how many rides it has been offered on
const PASS = 'bs-pass'; // the lessons passed so far ('1101000'), until the school has paid
const OFFERS = 3;
const KMH = 3.6;
const FAST = 45 / KMH; // lesson 1: get to this, then stop
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// each lesson: where along the park's lap it starts, where its stretch ends
// (ride on past that and you are put back), and the key guide's cap for it
const LESSONS = [
  { id: 'ride', name: 'GAS AND BRAKES', s: 1004, end: 60, cap: 'gas' },
  { id: 'wheelie', name: 'WHEELIE', s: 1004, end: 60, cap: 'back' },
  { id: 'slide', name: 'POWERSLIDE', s: 944, end: 60, cap: 'rbrake' },
  { id: 'air', name: 'BIG AIR', s: 6, end: 182, cap: 'gas' },
  { id: 'pop', name: 'POP', s: 6, end: 182, cap: 'back' },
  { id: 'sman', name: 'SUPERMAN', s: 6, end: 182, cap: 'brake' },
  { id: 'flip', name: 'BACKFLIP', s: 6, end: 182, cap: 'back' },
];
export const BIKE_LESSONS = LESSONS.length;

// the lesson to pick up at (the garage's button shows it too)
export function savedBikeLesson(g) {
  return clamp(parseInt(g.storeGet(AT, '0'), 10) || 0, 0, LESSONS.length - 1);
}
export const bikeSchoolDone = (g) => !!g.storeGet(DONE, '');
// what the school still pays this rider (it pays once)
export const bikeSchoolOwes = (g) => (g.career.done(BIKE_SCHOOL.id) ? 0 : BIKE_SCHOOL.pay);
// the lessons passed so far, and the first one still to pass (-1: none)
const passedSaved = (g) => {
  const s = g.storeGet(PASS, '');
  return LESSONS.map((_, i) => s[i] === '1');
};
export const bikeLessonLeft = (g) => (bikeSchoolOwes(g) ? passedSaved(g).indexOf(false) : -1);

export class BikeSchool {
  constructor(game) {
    this.g = game;
    this.on = false;
    this.offering = false;
    this.li = 0;
    this.phase = '';
    const hud = document.getElementById('hud');
    const c = el('section', 'fr bs');
    c.id = 'bikeSchool';
    c.hidden = true;
    c.setAttribute('aria-live', 'polite');
    c.setAttribute('aria-label', 'Bike School');
    c.innerHTML = `
      <div class="fr-head"><span class="fr-kick">BIKE SCHOOL</span><span class="fr-pips">${LESSONS.map(() => '<i></i>').join('')}</span><button class="fr-x" type="button" title="Leave Bike School" aria-label="Leave Bike School">✕</button></div>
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
    // (the screen dips to black while you are moved)
    this.fade = el('div', 'fr-fade');
    document.getElementById('app').appendChild(this.fade);
    this._q = {};
  }

  // the jump park (only the coast has one)
  get park() {
    const land = this.g.world && this.g.world.land;
    return (land && land.mx && land.mx.park) || null;
  }

  get here() {
    return !!this.park;
  }

  // ---------------------------------------------------------------- when
  // RIDE was pressed on a bike: start it (sent here by the garage or
  // Controls), or offer it (the first few rides, until it is done)
  onRide() {
    const g = this.g;
    if (this.on || !this.here || !g.isBike || (g.school && g.school.on) || g.afterRide) return false;
    if (this.force) {
      this.force = false;
      // (finished with lessons skipped, and not paid yet: back for those)
      const left = bikeLessonLeft(g);
      if (!this.again && !g.storeGet(AT, '') && bikeSchoolDone(g) && left >= 0) this.start(left, true);
      else this.start(this.again ? 0 : savedBikeLesson(g));
      this.again = false;
      return true;
    }
    if (bikeSchoolDone(g)) return false;
    const n = parseInt(g.storeGet(ASKED, '0'), 10) || 0;
    if (n >= OFFERS) return false;
    g.storeSet(ASKED, String(n + 1));
    this.offer();
    return true;
  }

  // the card asks; riding on is an answer too
  offer() {
    const g = this.g, u = this.ui;
    const at = g.storeGet(AT, '') ? savedBikeLesson(g) : 0;
    this.offering = true;
    this.ot = 0;
    this.phase = 'offer';
    // (the card has the corner the goal chips sit in)
    document.getElementById('hud').classList.add('fr-on');
    u.card.hidden = false;
    u.card.classList.remove('ok', 'paid', 'now', 'end');
    u.kick.textContent = 'BIKE SCHOOL';
    u.pips.forEach((p, k) => (p.className = k < at ? 'done' : ''));
    u.bar.hidden = true;
    this.coach('');
    this.title(at ? 'CARRY ON AT LESSON ' + (at + 1) + '?' : 'LEARN THE BIKE?');
    u.text.innerHTML = at
      ? 'Next up: <b>' + LESSONS[at].name + '</b>, at the jump park.'
      : 'Seven short lessons at the jump park: brakes, a wheelie, a slide, big air, a pop, a Superman and a backflip. About three minutes.' + (this.owes ? ' Pass all seven and it pays <b>' + money(this.owes) + '</b>, once.' : '');
    this.acts([
      [at ? 'CARRY ON' : 'START', () => this.start(at), true],
      ['NOT NOW', () => this.notNow()],
    ]);
  }

  notNow() {
    if (!this.offering) return;
    this.hide();
    this.g.showHint('Bike School is in the garage (with a bike picked) and in Controls, whenever you want it.', 5);
  }

  // ------------------------------------------------------------ the words
  // the button for it, on whatever this rider is holding. A phone's buttons
  // change their words: pop, slide, sman and flip are the same buttons as
  // back, rbrake, brake and back, by what they say when the time comes
  k(name) {
    const g = this.g;
    const pad = g.input.usingGamepad;
    const touch = g.mobile && !pad;
    const pb = (n) => `<span class="pb pb-${n}">${n}</span>`;
    if (name === 'gas') return pad ? pb('RT') : touch ? '<b>GAS</b>' : '<kbd>W</kbd>';
    if (name === 'steer') return pad ? pb('LS') : touch ? 'the <b>STEER</b> stick' : '<kbd>A</kbd> and <kbd>D</kbd>';
    if (name === 'brake') return pad ? pb('LT') : touch ? '<b>BRAKE</b>' : '<kbd>S</kbd>';
    if (name === 'rbrake') return pad ? pb('B') : touch ? '<b>REAR BRAKE</b>' : '<kbd>Space</kbd>';
    if (name === 'back') return pad ? pb('A') : touch ? '<b>LEAN BACK</b>' : '<kbd>Shift</kbd>';
    if (name === 'pop') return touch ? '<b>POP</b>' : this.k('back');
    if (name === 'slide') return touch ? '<b>SLIDE</b>' : this.k('rbrake');
    if (name === 'sman') return touch ? '<b>SUPERMAN</b>' : this.k('brake');
    if (name === 'flip') return touch ? '<b>BACKFLIP</b>' : this.k('back');
    return '';
  }

  get touch() {
    return this.g.mobile && !this.g.input.usingGamepad;
  }

  // what the school still pays this rider
  get owes() {
    return bikeSchoolOwes(this.g);
  }

  // ------------------------------------------------------- start and stop
  // (only: back for the lessons skipped, so the ones passed are not asked again)
  start(from = 0, only = false) {
    const g = this.g;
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
    this.lesson(clamp(from, 0, LESSONS.length - 1));
  }

  hide() {
    this.on = false;
    this.offering = false;
    this.phase = '';
    this.pending = null;
    this.ui.card.hidden = true;
    this.fade.classList.remove('on');
    document.getElementById('hud').classList.remove('fr-on');
    if (this.g.keyGuide) this.g.keyGuide.teach('');
  }

  // the garage, another craft, the menu: school waits (your place is kept)
  pause() {
    if (!this.on && !this.offering) return;
    const ended = this.phase === 'end';
    this.hide();
    if (ended) this.g.storeSet(DONE, '1');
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
    this.title('LEAVE BIKE SCHOOL?');
    u.text.innerHTML = (this.owes ? 'Passing all seven lessons pays <b>' + money(this.owes) + '</b>. ' : '') + 'Your place is kept. Pick it up again from the garage (<b>BIKE SCHOOL</b>, with a bike picked) or from Controls.';
    this.acts([
      ['KEEP GOING', () => this.resume(), true],
      ['LEAVE', () => this.quit()],
    ]);
  }

  resume() {
    if (this.phase !== 'ask') return;
    const b = this.back;
    if (b.phase === 'paid') return this.next();
    if (b.phase === 'end') {
      this.phase = 'end';
      this.pt = b.pt;
      return this.renderEnd();
    }
    this.begin();
  }

  quit() {
    const g = this.g;
    const riding = g.state === 'ride';
    this.hide();
    g.canvas.focus?.();
    if (riding) g.showHint(g.ctlHint(), 8);
  }

  // the end card closed: carry on riding
  close() {
    this.hide();
    this.g.storeSet(DONE, '1');
    this.g.storeSet(AT, '');
    this.g.canvas.focus?.();
    if (this.g.schoolChanged) this.g.schoolChanged();
  }

  // ------------------------------------------------------------- lessons
  // (again: the same lesson, put back at its start for another go)
  lesson(i, again) {
    const g = this.g;
    this.li = i;
    g.storeSet(AT, String(i));
    this.phase = 'move';
    this.pt = 0;
    this.fade.classList.add('on');
    this.pending = () => {
      this.place();
      this.fade.classList.remove('on');
      this.begin(again);
    };
  }

  // on the dirt at the start of this lesson, facing down it
  place() {
    const a = this.park.pointAt(LESSONS[this.li].s);
    this.g.teleport({ x: a.x, z: a.z, yaw: a.yaw });
  }

  runPending() {
    const f = this.pending;
    this.pending = null;
    if (f) f();
  }

  begin(again) {
    const u = this.ui;
    const i = this.li, L = LESSONS[i];
    this.phase = 'go';
    this.pt = 0;
    this.offT = 0;
    this.fell = false;
    this.judge = 0;
    this.airWas = false;
    this.airMax = 0;
    this.slWas = false;
    this.slT = 0;
    this.popped = 0;
    this.popsSeen = this.g.phys.tele.pops || 0;
    u.card.classList.remove('ok', 'paid', 'now', 'end');
    u.kick.textContent = 'BIKE SCHOOL · ' + (i + 1) + ' OF ' + LESSONS.length;
    u.pips.forEach((p, k) => (p.className = k < i ? 'done' : k === i ? 'on' : ''));
    u.bar.hidden = true;
    this.acts([['SKIP THIS ONE', () => this.skip()]], true);
    // (another go at the same lesson: the count of tries and the help stay)
    if (again) {
      // (gas and brakes: from the top again)
      if (L.id === 'ride' && this.step) {
        this.step = 0;
        this.lt = 0;
        if (this.g.keyGuide) this.g.keyGuide.teach('gas');
      }
      return this.words();
    }
    this.lt = 0;
    this.tries = 0;
    this.step = 0;
    this.said = '';
    this.coach('');
    this.words();
    if (this.g.keyGuide) this.g.keyGuide.teach(L.cap);
  }

  // what this lesson (and this step of it) asks for
  words() {
    const u = this.ui;
    const id = LESSONS[this.li].id;
    const t = this.touch;
    const k = (n) => this.k(n);
    if (id === 'ride') {
      if (!this.step) {
        this.title('GET TO 45 KM/H');
        u.text.innerHTML = 'Hold ' + k('gas') + ' to go and steer with ' + k('steer') + '. The gears change themselves.';
      } else {
        this.title('NOW STOP');
        u.text.innerHTML = 'Hold ' + k('brake') + ': the front brake does most of the stopping. Add ' + k('rbrake') + ', the back brake, to stop sooner.';
      }
    } else if (id === 'wheelie') {
      this.title('PULL A WHEELIE');
      u.text.innerHTML = t
        ? 'Hold ' + k('gas') + ', then press ' + k('back') + ' with your other thumb. Keep the front wheel up for one second.'
        : 'Get rolling on ' + k('gas') + ', then hold ' + k('back') + ' as well: the front wheel comes up. Keep it up for one second.';
    } else if (id === 'slide') {
      this.title('SLIDE THE CORNER');
      u.text.innerHTML = t
        ? 'Ride into the corner on ' + k('gas') + '. As you turn in, tap ' + k('rbrake') + ' (it says ' + k('slide') + ' in a turn) and go straight back to ' + k('gas') + '. Keep steering to hold the slide.'
        : 'Ride into the corner on ' + k('gas') + '. As you turn in, tap ' + k('rbrake') + ': the back steps out. Keep ' + k('gas') + ' held and the bars turned to hold the slide. Straighten up to end it.';
    } else if (id === 'air') {
      this.title('GET BIG AIR');
      u.text.innerHTML = 'Hold ' + k('gas') + ' all the way up the ramp and off the top, and keep the bike straight. One second in the air does it.';
    } else if (id === 'pop') {
      this.title('POP OFF THE LIP');
      u.text.innerHTML = t
        ? 'Same jump. As the front wheel starts up the ramp, tap ' + k('back') + ' (it says ' + k('pop') + ' on a ramp). The bike springs off the top and flies higher.'
        : 'Same jump. As the front wheel starts up the ramp, tap ' + k('back') + ': the bike springs off the top and flies higher. The key guide says POP when it is time.';
    } else if (id === 'sman') {
      this.title('SUPERMAN');
      u.text.innerHTML = t
        ? 'Once you are in the air, hold ' + k('brake') + ' (it says ' + k('sman') + ' up there). You climb back on by yourself as the ground comes up.'
        : 'Once you are in the air, hold ' + k('brake') + ': you let go with your feet and fly out behind the bike. You climb back on by yourself as the ground comes up.';
    } else {
      this.title('BACKFLIP');
      u.text.innerHTML = t
        ? 'Press ' + k('back') + ' as you go up the ramp (it says ' + k('pop') + ' there) and keep it held: in the air it says ' + k('flip') + '. Let go when you are upside down.'
        : 'Pull ' + k('back') + ' as you go up the ramp and keep it held until you are upside down, then let go. The rider brings it round to land.';
    }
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
    if (!this.on && !this.offering) return false;
    const b = this.ui.acts.querySelector('.fr-act.main') || this.ui.acts.querySelector('.fr-act');
    if (!b || this.ui.acts.hidden) return false;
    b.click();
    return true;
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
      id === 'ride'
        ? 'Go easy on the front brake when the bike is leaned over: that is how the front washes out.'
        : id === 'wheelie'
          ? 'It pays by the second, and it keeps a combo alive between jumps.'
          : id === 'slide'
            ? 'It pays by the second, and it keeps a combo alive between jumps.'
            : id === 'air'
              ? 'Air pays by the second, and bike air tricks pay double on this coast.'
              : id === 'pop'
                ? 'More height is more time for tricks, and a popped jump pays a little extra.'
                : id === 'sman'
                  ? /SEAT GRAB/.test(label)
                    ? 'That is a Superman held so long you let go for the back of the seat. It pays more.'
                    : 'Hold it for longer and it becomes a SEAT GRAB, which pays more.'
                  : 'Enough air and you can hold on for a second time round.';
    u.text.innerHTML = '<b>' + label + '.</b> ' + (soft ? soft + ' ' : '') + more;
    g.audio.chime?.('lesson');
    if (g.keyGuide) g.keyGuide.teach('');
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
    if (this.owes && this.passed.every(Boolean) && g.career.complete(BIKE_SCHOOL.id)) {
      this.won = g.career.earn(BIKE_SCHOOL.pay, 'm');
      g.storeSet(PASS, '');
      g.audio.cash?.();
      if (g.earn) {
        g.earn.refresh();
        g.earn.pulse();
      }
    }
    if (g.schoolChanged) g.schoolChanged();
    if (g.keyGuide) g.keyGuide.teach(''); // (the last lesson skipped: its key stops pulsing)
    this.phase = 'end';
    this.pt = 0;
    this.renderEnd();
    g.audio.chime?.('lesson');
  }

  renderEnd() {
    const g = this.g;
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
      u.text.innerHTML = 'Bike School pays <b>' + money(this.owes) + '</b> once every lesson is passed. Still to pass: ' + list + '.';
      return this.acts([
        [left.length > 1 ? 'DO THOSE NOW' : 'DO IT NOW', () => this.start(LESSONS.indexOf(left[0]), true), true],
        ['RIDE THE PARK', () => this.close()],
      ]);
    }
    this.title(this.won ? '+' + money(this.won) : 'YOU CAN RIDE');
    u.text.innerHTML =
      (this.won ? '<b>Bike School pays once, and you passed all seven.</b> ' : '') +
      (this.touch
        ? 'There is more to find in the air: steer for a <b>WHIP</b>, <b>NO HANDS</b> for a no-hander, and steer then <b>NAC-NAC</b>. Land two tricks in one jump and they pay more. Air tricks pay 2x on this coast.'
        : 'There is more to find in the air: steer for a <b>WHIP</b>, ' + k('rbrake') + ' for a <b>NO-HANDER</b>, and steer then ' + k('brake') + ' for a <b>NAC-NAC</b>. Two tricks in one jump pay more. Air tricks pay 2x on this coast.');
    this.acts([
      ['RIDE THE PARK', () => this.close(), true],
      ['RACES AND JOBS', () => {
        this.close();
        g.openRaces();
      }],
    ]);
  }

  // ---------------------------------------------------------- what happens
  // a trick landed (main.js: the Tricks callback)
  onTrick(label, pts, kind, info) {
    if (!this.on || this.phase !== 'go' || kind === 'note') return;
    info = info || {};
    const id = LESSONS[this.li].id;
    const k = (n) => this.k(n);
    if (id === 'wheelie') {
      if (/WHEELIE/.test(label)) this.pass(label);
      return;
    }
    if (id === 'slide') {
      if (/POWERSLIDE/.test(label)) this.pass(label);
      return;
    }
    // (the jump lessons: a jump, landed and still on the bike)
    if (id === 'ride' || !info.bike || !info.air) return;
    this.judge = 0;
    if (id === 'air') return this.pass(label);
    if (id === 'pop') {
      if (info.pop > 0 || this.popped > 0) return this.pass(info.pop > 0.8 ? 'BIG POP' : 'POP');
      if (++this.tries >= 4) return this.pass(label, 'No pop yet, but that will do. The timing comes with practice.');
      this.coach('Good jump, but no pop. Tap ' + k('back') + ' a little before the top of the ramp: ' + (this.touch ? 'when the button says <b>POP</b>.' : 'when the key guide says POP.'));
    } else if (id === 'sman') {
      if (/SUPERMAN|SEAT GRAB|NO-HANDER|LAZY BOY|NAC-NAC|ROCK SOLID/.test(label)) return this.pass(label);
      if (++this.tries >= 4) return this.pass(label, 'No Superman yet, but that will do.');
      this.coach('Good air. Press ' + k('brake') + ' only once the wheels have left the ramp, and hold it until the ground comes up.');
    } else if (id === 'flip') {
      if (/FLIP/.test(label)) return this.pass(label);
      if (++this.tries >= 5) return this.pass(label, 'No flip yet, but that will do.');
      this.coach('Good air. Have ' + k('back') + ' held as the bike leaves the top of the ramp, and keep it held until you are upside down.');
    }
  }

  // a hop too small to count as a jump (the trick book pays nothing for it)
  missed(air) {
    if (this.phase !== 'go') return;
    const id = LESSONS[this.li].id;
    if (id === 'ride' || id === 'wheelie' || id === 'slide' || air < 0.25) return;
    if (id === 'pop' && this.popped > 0) return this.pass('POP');
    if (++this.tries >= 5) return this.pass('AIR', 'That will do for now.');
    this.coach(air.toFixed(1) + ' seconds of air. Stay on ' + this.k('gas') + ' right up the ramp and off the top: rolling off drops the nose.');
  }

  // came off: why, in the words of this lesson
  fall(why) {
    const id = LESSONS[this.li].id;
    const k = (n) => this.k(n);
    let s = '';
    if (/LOOPED/.test(why)) s = id === 'wheelie' ? 'Over the back. Let go of ' + k('back') + ' as soon as the front is up too high.' : id === 'flip' ? 'Not all the way round. Hold ' + k('back') + ' from the ramp until you are upside down.' : 'The front came over the top. Ease off ' + k('back') + '.';
    else if (/BARS/.test(why)) s = id === 'ride' ? 'Too much front brake. Squeeze it with the bike upright, and use both brakes.' : 'Nose first. Stay on ' + k('gas') + ' off the top of the ramp, and keep off ' + k('brake') + ' until you are down.';
    else if (/BAILED/.test(why)) s = 'You were still off the bike when it landed. Let go of ' + k('brake') + ' a moment sooner.';
    else if (/CASED|HIT IT/.test(why) && id !== 'ride' && id !== 'wheelie' && id !== 'slide') s = 'Came up short and hit the landing. Hold ' + k('gas') + ' all the way up the ramp and off the top.';
    else if (/LOWSIDE/.test(why)) s = id === 'slide' ? 'It came right round. Straighten the bars a little as the back comes out.' : 'The bike slid out from under you. Brake before the corner, not in it.';
    else s = id === 'flip' ? 'Let go of ' + k('back') + ' once you are upside down, so the rider can spot the landing.' : 'Down. Keep the bike straight and upright when it lands.';
    this.coach(s);
  }

  update(dt) {
    const g = this.g;
    if (this.offering) {
      // (not answered: it goes away by itself)
      if (g.state !== 'ride' || !g.isBike) return this.hide();
      const away = !!g.walker || g.wipe.on;
      if (this.ui.card.hidden !== away) this.ui.card.hidden = away;
      if ((this.ot += dt) > 20) this.notNow();
      return;
    }
    if (!this.on) return;
    if (g.state !== 'ride') return;
    if (!g.isBike || !this.here) return this.pause();
    // (on foot: the card waits until you are back on the bike)
    const away = !!g.walker;
    if (this.ui.card.hidden !== away) this.ui.card.hidden = away;
    if (away) return;
    this.pt += dt;
    if (this.phase === 'move') {
      if (this.pt > 0.32 && !g.wipe.on) this.runPending();
    } else if (this.phase === 'go') this.tick(dt);
    else if (this.phase === 'paid') {
      if (this.pt > 2.6 && !g.wipe.on) this.next();
    } else if (this.phase === 'end' && this.pt > 60) this.close();
  }

  // the lesson's live help
  tick(dt) {
    const g = this.g;
    const p = g.phys, T = p.tele;
    const u = this.ui;
    const L = LESSONS[this.li], id = L.id;
    const k = (n) => this.k(n);
    this.lt += dt;
    // came off: say why, and once you are back up, back to the start
    if (g.wipe.on) {
      if (!this.fell) {
        this.fell = true;
        this.judge = 0;
        this.airWas = false;
        u.card.classList.remove('now');
        this.fall(g.wipe.why || '');
      }
      return;
    }
    if (this.fell) return this.lesson(this.li, true);
    // rode on past the end of the lesson's stretch (or right off the park)
    const q = this.park.near(p.px, p.pz, this._q);
    const a = (L.s - 22 + this.park.L) % this.park.L, b = L.end;
    const inside = !!q && q.d < 22 && (a <= b ? q.s >= a && q.s <= b : q.s >= a || q.s <= b);
    this.offT = inside || T.airborne ? 0 : this.offT + dt;
    if (this.offT > (q ? 0.5 : 2.5) && !T.airborne) return this.lesson(this.li, true);
    // a jump: how long it flew, and (a moment after it lands) what to say
    // if the trick book had nothing to say about it
    if (T.airborne) {
      this.airWas = true;
      this.airMax = Math.max(this.airMax, T.airTime || 0);
    } else if (this.airWas) {
      this.airWas = false;
      this.judge = 0.7;
      this.lastAir = this.airMax;
      this.airMax = 0;
    }
    if (this.judge > 0 && (this.judge -= dt) <= 0) this.missed(this.lastAir);
    const now = (on) => u.card.classList.contains('now') !== on && u.card.classList.toggle('now', on);
    const bar = (f) => {
      const show = f > 0;
      if (u.bar.hidden === show) u.bar.hidden = !show;
      if (show) u.fill.style.transform = `scaleX(${clamp(f, 0, 1).toFixed(3)})`;
    };
    if (id === 'ride') {
      if (!this.step) {
        bar(T.speed / FAST);
        if (T.speed >= FAST) {
          this.step = 1;
          this.lt = 0;
          this.coach('');
          this.words();
          if (g.keyGuide) g.keyGuide.teach('brake');
          g.audio.chime?.('lesson');
        } else if (this.lt > 9 && T.speed < 3) this.coach('Hold ' + k('gas') + ' down and keep it held.');
      } else {
        bar(1 - T.speed / FAST);
        if (T.speed < 0.6 && !T.airborne) return this.pass('STOPPED');
        if (this.lt > 7 && T.speed > 6) this.coach('Hold ' + k('brake') + ' until the bike has stopped. ' + k('rbrake') + ' helps.');
      }
    } else if (id === 'wheelie') {
      const w = T.wheelie || 0;
      bar(w > 0.08 ? w : 0);
      if (w >= 1 && !T.airborne) return this.pass('WHEELIE');
      this.title(w > 0.15 ? 'KEEP IT UP' : 'PULL A WHEELIE');
      if (!this.said && this.lt > 16) this.coach(this.touch ? k('gas') + ' and ' + k('back') + ' together, one thumb on each. It comes up easiest from a slow roll.' : 'Hold ' + k('gas') + ' and ' + k('back') + ' together. It comes up easiest from a slow roll.');
    } else if (id === 'slide') {
      const d = g.bikeTricks.sl;
      const sliding = d.on && d.time > 0.1;
      bar(sliding ? d.time / 0.8 : 0);
      if (sliding && d.time >= 0.8) return this.pass('POWERSLIDE');
      this.title(sliding ? (this.touch ? 'BACK ON THE GAS' : 'KEEP THE GAS ON') : 'SLIDE THE CORNER');
      if (sliding) this.slT = d.time;
      else if (this.slWas && this.slT < 0.8) {
        // (a slide that ended too soon to count)
        if (++this.tries >= 5) return this.pass('SLIDE', 'Short, but that will do. Hold it longer and it pays.');
        this.coach(this.touch ? 'That was a slide. Get back on ' + k('gas') + ' the moment you have tapped ' + k('slide') + ', and keep steering into the corner.' : 'That was a slide. Keep ' + k('gas') + ' held and the bars turned to make it last.');
      }
      this.slWas = sliding;
      if (!this.said && this.lt > 22) this.coach('Tap ' + k('rbrake') + ' only once you are turning, and going faster than 25 km/h.');
    } else {
      // the jump lessons: the card lights up when it is time to press
      const n = g.bikeNow();
      const air = !!T.airborne;
      if (id === 'air') {
        this.title(air && (T.airTime || 0) > 0.15 ? 'FLYING' : 'GET BIG AIR');
      } else if (id === 'pop') {
        // (a pop the physics counted, on this try)
        if ((T.pops || 0) !== this.popsSeen) {
          this.popsSeen = T.pops || 0;
          if ((T.pop || 0) > 0.25) this.popped = T.pop;
        }
        now(n.pp && !this.popped);
        this.title(this.popped && air ? 'POPPED!' : n.pp ? 'TAP ' + k('pop') + ' NOW' : 'POP OFF THE LIP');
      } else if (id === 'sman') {
        // (up there with room for it: the moment a phone's button says SUPERMAN)
        const up = n.up > 0;
        now(up);
        this.title(up ? 'HOLD ' + k('sman') + ' NOW' : air && (T.airTime || 0) > 0.3 ? 'HOLD ON' : 'SUPERMAN');
      } else {
        const rot = Math.abs(T.rot || 0);
        const going = air && (!!T.flip || rot > 0.6);
        now(n.pp || (air && rot < 3));
        // (a phone's button says POP on the ramp and BACKFLIP once it is up)
        this.title(going ? (rot < 3 ? 'KEEP HOLDING' : 'LET GO') : n.pp ? 'HOLD ' + k(this.touch ? 'pop' : 'back') + ' NOW' : air && (!this.touch || n.up) ? 'HOLD ' + k('flip') + ' NOW' : 'BACKFLIP');
      }
    }
  }
}
