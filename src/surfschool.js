// Surf School: six short lessons at Breaker Beach, from paddling out to
// getting barrelled and getting air.
//
// It watches what the surfer's really doing (surfing.js), so you learn by
// doing it, and it knows every wave that's coming (surf.js), so each try puts
// you in the right spot for the next good one and calls it: paddle, pop up,
// turn. Wipe out and you're straight back out for another go. The big sets
// hold off while it's on (surf.calm).
import * as THREE from 'three';
import { arrowGeometry } from './races.js';
import { Beacon, el } from './tutorial.js';
import { SurfRider, BOARDS } from './surfing.js';
import { SURF } from './surf.js';

export const SURF_SCHOOL_ID = 'tut-surf'; // the career's record that it's done (it pays once)
export const SURF_SCHOOL_MAP = 'beach';
const AIR_V = 7; // m/s: fast enough to go up the face for an air (the airs lesson)
const PAY = 1500;
const XP = 300;
const SAVE = 'sfs-lesson'; // the lesson to pick up at next time
const OFFERED = 'sfs-offered';
const AQUA = 0x3fd2ff;
const PADDLE_AT = 36; // start paddling with the wave this far behind you (m)
const QUIET = 165; // this far outside the break, the waves just roll by under you (m)

export const savedSurfLesson = (g) => +g.storeGet(SAVE, '0') || 0;

// key glyphs: keyboard, gamepad, touch
const PB_LABEL = { RT: 'RT', LT: 'LT', LS: 'LS', X: 'X', LEFT: '◀', RIGHT: '▶', UP: '▲' };
const KEYS = {
  paddle: ['W', 'RT', 'GAS'],
  steer: ['A</kbd> <kbd>D', 'LS', 'the stick'],
  sit: ['S', 'LT', 'BRAKE'],
  pop: ['Space', 'X', 'POP UP'],
  duck: ['Space', 'X', 'DUCK DIVE'],
  pump: ['Space', 'X', 'PUMP'],
  grab: ['Space', 'X', 'GRAB ROPE'],
  go: ['Space', 'X', 'LET GO'],
  air: ['Space', 'X', 'AIR'],
  hold: ['Space', 'X', 'GRAB'],
  look: ['B', 'LEFT', 'REAR'],
  tow: ['T', 'RIGHT', 'TOW'],
};

// what went wrong, and what to do about it
const WHY = {
  'OVER THE FALLS': "The lip threw you over. Pop up sooner, before it breaks.",
  'CLOSED OUT ON': 'That one broke all at once. Happens to everyone. Go again.',
  'THE LIP LANDED ON YOU': 'The lip came down on your head. Keep moving along the wave.',
  'THE BARREL CLOSED': 'So close! It shut on you. Let go of the brake once the lip is over you. Go again.',
  'CAUGHT INSIDE': 'The white water got you. Stay put until you see PADDLE.',
  PEARLED: 'The nose of your board dug in. Pop up sooner, before it gets steep.',
  'TOO EARLY': "Too early. Wait until the wave's carrying you, then pop up.",
  'CAUGHT A RAIL': 'You leaned too hard. Short taps turn you plenty.',
};

const STILL = { fwd: 0, back: 0, steer: 0, act: false, actHit: false };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class SurfSchool {
  constructor(game) {
    this.g = game;
    this.on = false;
    this.phase = null;
    this.want = false; // start as soon as you're on the water
    this.here = game.mapId === SURF_SCHOOL_MAP;
    this.offerT = 0;
    this.buildUi();
  }

  get surf() {
    return this.g.waves.surf;
  }

  get r() {
    return this.g.surf.rider;
  }

  // the marker and the arrow, the first time they're needed
  build3d() {
    if (this.beacon) return;
    this.beacon = new Beacon(this.g.scene, AQUA, 0x0a6f96);
    const geo = arrowGeometry(1.15, 0.16);
    const guide = new THREE.Group();
    const edge = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x04121a, side: THREE.BackSide }));
    edge.scale.setScalar(1.14);
    this.guideMat = new THREE.MeshStandardMaterial({ color: AQUA, emissive: 0x0a6f96, emissiveIntensity: 0.8, roughness: 0.35 });
    guide.add(edge, new THREE.Mesh(geo, this.guideMat));
    guide.visible = false;
    this.g.scene.add(guide);
    this.guide = guide;
  }

  // ---------------------------------------------------------------- UI
  buildUi() {
    const hud = document.getElementById('hud');
    const c = el('section', 'tut surf');
    c.id = 'surfTut';
    c.hidden = true;
    c.setAttribute('aria-live', 'polite');
    c.setAttribute('aria-label', 'Surf School');
    c.innerHTML = `
      <div class="tut-head"><span class="tut-kick">SURF SCHOOL</span><span class="tut-lesson"></span><button class="tut-x" type="button" title="Leave Surf School (you can pick it up again later)" aria-label="Leave Surf School">✕</button></div>
      <div class="tut-pips"></div>
      <div class="tut-step"><span class="tut-num"></span><b class="tut-title"></b><button class="tut-more" type="button" aria-label="Show the instructions again">?</button><span class="tut-tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6.5"/></svg></span></div>
      <p class="tut-text"></p>
      <div class="tut-live"><span class="tut-dir" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2 L21 13 H15 V22 H9 V13 H3 Z"/></svg></span><b class="tut-dist"></b><span class="tut-status"></span></div>
      <div class="tut-bar"><i></i></div>
      <p class="tut-coach" hidden></p>
      <div class="tut-acts"></div>
      <div class="tut-foot"><button class="tut-skip" type="button">Skip this step</button><button class="tut-reset" type="button" title="Back to the start of this step, for the next wave">Start again</button></div>`;
    hud.appendChild(c);
    const q = (s) => c.querySelector(s);
    this.ui = {
      card: c, lesson: q('.tut-lesson'), pips: q('.tut-pips'), num: q('.tut-num'), title: q('.tut-title'), text: q('.tut-text'),
      live: q('.tut-live'), dir: q('.tut-dir'), dist: q('.tut-dist'), status: q('.tut-status'), bar: q('.tut-bar i'), barWrap: q('.tut-bar'),
      coach: q('.tut-coach'), acts: q('.tut-acts'), skip: q('.tut-skip'), reset: q('.tut-reset'),
    };
    q('.tut-x').addEventListener('click', () => (this.phase === 'end' ? this.closeEnd() : this.quit(true)));
    // (a phone: the card shrinks once you've had time to read it; a tap or
    // ? opens it again)
    c.addEventListener('click', (e) => {
      if (!this.g.mobile || this.phase !== 'step') return;
      if (e.target.closest('button') && !e.target.closest('.tut-more')) return;
      this.readT = c.classList.contains('brief') ? 0 : 99;
      c.classList.toggle('brief', this.readT > 0);
    });
    const back = () => this.g.canvas.focus && this.g.canvas.focus();
    this.ui.skip.addEventListener('click', () => (this.skip(), back()));
    this.ui.reset.addEventListener('click', () => (this.again(), back()));
    c.addEventListener('pointerdown', (e) => e.stopPropagation());
    // "PADDLE!", "NOW!": big, by the surfer, where you're looking
    this.shout = el('div', 'surf-call');
    this.shout.hidden = true;
    this.shout.setAttribute('aria-live', 'assertive');
    hud.appendChild(this.shout);
    this.fade = el('div', 'tut-fade');
    document.body.appendChild(this.fade);
    // the offer, the first time you grab a board
    const o = el('section', 'tut-offer surf');
    o.hidden = true;
    o.innerHTML = `<b>NEW TO SURFING?</b><p>Surf School gets you from paddling out to riding a barrel and flying off the top in 6 short lessons${this.here ? '' : ', over at Breaker Beach'}. It pays <b>$${PAY.toLocaleString()}</b> the first time.</p><div><button class="tut-go" type="button">START SURF SCHOOL</button><button class="tut-later" type="button">Not now</button></div>`;
    hud.appendChild(o);
    o.querySelector('.tut-go').addEventListener('click', () => this.accept());
    o.querySelector('.tut-later').addEventListener('click', () => this.decline());
    o.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.offer = o;
    this.hlEls = [];
  }

  setHl(sel) {
    for (const e of this.hlEls) e.classList.remove('tut-hl');
    this.hlEls = sel ? [...document.querySelectorAll(sel)] : [];
    for (const e of this.hlEls) e.classList.add('tut-hl');
  }

  K(name) {
    const k = KEYS[name], g = this.g;
    if (g.input && g.input.usingGamepad) return `<span class="pb pb-${k[1]}">${PB_LABEL[k[1]]}</span>`;
    return g.mobile ? `<b>${k[2]}</b>` : `<kbd>${k[0]}</kbd>`;
  }

  // ------------------------------------------------------- the offer
  // you've just grabbed a board. True: the offer's up (no other tip needed)
  onBoard() {
    const g = this.g;
    if (this.on || g.career.done(SURF_SCHOOL_ID) || g.storeGet(OFFERED, '')) return false;
    g.storeSet(OFFERED, '1');
    this.offerT = 30;
    this.offer.hidden = false;
    return true;
  }

  accept() {
    this.offer.hidden = true;
    if (this.here) return this.start();
    this.g.openSurfSchool();
  }

  decline() {
    this.offer.hidden = true;
    if (this.g.surf.on) this.g.surf.firstTip();
    if (this.g.canvas.focus) this.g.canvas.focus();
  }

  // the gamepad's ▲: takes the offer, or the card's main button, or another go
  padUp() {
    if (!this.offer.hidden) return this.accept(), true;
    if (this.phase === 'end') return this.closeEnd(), true;
    if (!this.on) return false;
    const a = this.phase === 'step' && this.acts().find((x) => x.main);
    if (a) a.fn();
    else this.again();
    return true;
  }

  // ------------------------------------------------------- the lessons
  build() {
    const K = (n) => this.K(n);
    const mob = this.g.mobile && !this.g.input.usingGamepad;
    const tap = mob ? 'tap' : 'press';
    const Tap = mob ? 'Tap' : 'Press';
    const aside = (w) => (this.side > 0 ? 'RIGHT' : 'LEFT') + (w || '');
    // along the wave, a (radians) down the face from dead along it
    const along = (a) => (t) => (t.r.standing ? t.lineYaw(a) : t.aimShore());
    // along the wave holding a height on its face (h: 0 the bottom, 1 the top):
    // the line that holds it (a little toward the beach: the wave is coming
    // up under you), more down it when you are above that, less when below
    const trim = (h) => (t) => (t.r.standing ? t.lineYaw(Math.max(-0.4, Math.min(1.2, t.r.lineFor(h) + (t.r.wi.frac - h) * 1.8))) : t.aimShore());
    const up = (t) => t.r.mode === 'ride' || t.r.mode === 'air';
    // up and down the face: the way to go right now (up: how steeply back up
    // it. Just along it is enough: the wave's coming up under you)
    const updown = (upA) => (t) => {
      if (!t.r.standing) return t.aimShore();
      const f = t.r.wi.frac, v = t.rise();
      // (called early: turning takes a moment)
      if (t.d.ph !== 'up' && f + v * 0.5 < 0.25) t.d.ph = 'up';
      else if (t.d.ph === 'up' && v > 0.2 && f + v * 0.5 > 0.55) t.d.ph = 'down';
      return t.lineYaw(t.d.ph === 'up' ? upA : 1.2);
    };
    const easy = { ds: -16, dl: 12 }; // (just outside the peak, off on the open side)
    // along the wave, low on its face, until you have the speed, then up the
    // face and off the top (and round again if it didn't come off)
    const upOver = (t) => {
      const r = t.r;
      if (!r.standing) return t.aimShore();
      if (r.mode === 'air') return null;
      if (t.d.ph === 'up') {
        if (r.U < 4.6 || (r.wi.frac > 0.8 && !r.lipNear && !(r.airArm > 0) && r.vy < 0.3)) t.d.ph = '';
      } else if (r.U > AIR_V && r.wi.frac < 0.5 && r.rideT > 0.8) t.d.ph = 'up';
      return t.d.ph === 'up' ? t.lineYaw(-0.6) : trim(0.3)(t);
    };
    // (what the coach says on the way to an air; said: what to say in the air)
    const airCoach = (said) => (t) => {
      if (!up(t)) return null;
      const r = t.r;
      if (r.mode === 'air') return said(t, r);
      if (r.airArm > 0) return 'Loaded! Hold your line to the top…';
      if (r.lipNear && r.wi.frac > 0.5) return t.call(`<b>POP!</b> ${Tap} ${K('air')}`);
      return t.d.ph === 'up' ? 'Now up the wave…' : 'Along the wave for speed…';
    };
    return [
      {
        name: 'Paddle out',
        intro: 'We start out the back, past where the waves break. First, getting round on your board.',
        steps: [
          {
            title: 'Paddle',
            text: () => `Hold ${K('paddle')} to lie down and paddle. Get to the marker.`,
            goal: (t) => t.ahead(12, 0),
            check: (t) => t.dist < t.goal.r,
          },
          {
            title: 'Turn',
            text: () => `${K('steer')} ${mob ? 'turns' : 'turn'} you. Keep paddling, over to the next marker.`,
            goal: (t) => t.ahead(4, 11),
            check: (t) => t.dist < t.goal.r,
          },
          {
            title: 'Sit up',
            text: () => `Stop paddling, then press ${K('sit')} to sit up. That's how you wait for waves, and you spin round faster.`,
            check: (t) => t.r.mode === 'sit' && t.r.modeT > 0.7,
            coach: (t) => (t.r.mode !== 'sit' && t.ctl.fwd > 0.3 ? `Let go of ${K('paddle')} first, so you slow down.` : null),
          },
          {
            title: 'Duck dive',
            text: () => `White water's coming. Paddle straight at it with ${K('paddle')}, then ${tap} ${K('duck')} when you see <b>NOW</b>, and you go under it.`,
            wave: { ds: 34, dl: 3, sea: true },
            arrow: (t) => t.seaYaw,
            check: (t) => t.d.ducked && t.gap < -5 && t.r.mode !== 'wipe',
            coach: (t) => {
              const g = t.gap;
              if (t.r.mode === 'duck') return 'Under you go…';
              if (g < 14 && g > 1 && !t.d.ducked) return t.call(`<b>NOW!</b> ${Tap} ${K('duck')}`);
              if (g >= 14 && g < 60 && t.ctl.fwd < 0.3) return `Hold ${K('paddle')}: you need some speed to get under.`;
              return g < 40 && !t.d.ducked ? 'Get ready…' : null;
            },
            passed: () => (this.d.ducked ? null : `It went over you before you ducked. ${Tap} ${K('duck')} as it gets to you.`),
            why: { 'OVER THE FALLS': 'You went out too far, right under the lip. Go again.', 'CAUGHT INSIDE': `It got you. ${Tap} ${K('duck')} just before it reaches you.` },
          },
        ],
      },
      {
        name: 'Catch a wave',
        intro: 'The big moment: catching a wave and getting to your feet.',
        steps: [
          {
            title: 'Face the beach',
            text: () => `Waves carry you to the beach, so point that way. Turn with ${K('steer')} until you line up with the arrow. ${K('look')} looks behind you.`,
            arrow: (t) => t.shoreYaw,
            start: (t) => (t.d.ok = 0),
            check: (t, dt) => {
              t.d.ok = Math.abs(wrap(t.shoreYaw - t.r.yaw)) < 0.35 ? t.d.ok + dt : 0;
              return t.d.ok > 0.5;
            },
          },
          {
            title: 'Pop up',
            text: () => `Wait for your wave. When you see <b>PADDLE</b>, hold ${K('paddle')}. When the wave's got you, ${tap} ${K('pop')} to stand up.`,
            wave: easy,
            arrow: along(0.95),
            check: (t) => t.d.up > 1.2,
          },
          {
            title: 'Stay on it',
            text: () => `Same again. Once you're up, steer <b>${aside()}</b> and follow the arrow along the wave. Short taps, not long ones. Stay up for 5 seconds.`,
            wave: easy,
            arrow: trim(0.4),
            check: (t) => {
              if (up(t)) t.status(`${Math.min(5, t.d.up).toFixed(1)} / 5 s`, t.d.up / 5);
              return t.d.up >= 5;
            },
          },
        ],
      },
      {
        name: 'Turn and pump',
        intro: "You can ride. Now let's go faster and throw some turns.",
        steps: [
          {
            title: 'Pump for speed',
            text: () => `Catch one and follow the arrow. While you ride, ${tap} ${K('pump')} to push off the wave and speed up. Do it 3 times.`,
            wave: easy,
            arrow: trim(0.4),
            start: (t) => (t.n.pump = 0),
            check: (t) => {
              if (up(t)) t.status(`${Math.min(3, t.n.pump)} / 3 PUMPS`, t.n.pump / 3);
              return t.n.pump >= 3;
            },
            coach: (t) => (up(t) && t.d.up > 0.8 ? `${Tap} ${K('pump')}` : null),
          },
          {
            title: 'Bottom turn',
            text: () => `Ride down to the bottom of the wave, then turn hard back up it. The arrow swings up when it's time.`,
            wave: easy,
            arrow: updown(-0.35),
            check: (t) => up(t) && t.d.low && t.downness() < 0.1,
            coach: (t) => {
              if (!up(t)) return null;
              if (t.d.ph === 'up') t.d.low = true;
              return t.d.ph === 'up' ? t.call('<b>NOW!</b> Turn up the wave') : 'Down to the bottom first…';
            },
          },
          {
            title: 'Top turn',
            text: () => `From the bottom, follow the arrow back up the wave. Near the top, turn back down before you go over the back. Down, up, down: that's surfing.`,
            wave: easy,
            arrow: updown(-0.6),
            check: (t) => up(t) && t.d.high && t.rise() < -0.25,
            coach: (t) => {
              if (!up(t)) return null;
              if (t.d.ph === 'up' && t.rise() > 0.3) t.d.climb = true;
              if (t.d.climb && t.r.wi.frac > 0.5) t.d.high = true;
              if (t.d.ph === 'up') return t.d.climb ? 'Up you go…' : 'Steer up the wave';
              return t.d.climb ? t.call('<b>NOW!</b> Turn back down') : 'Down to the bottom first…';
            },
          },
        ],
      },
      {
        name: 'Get towed in',
        intro: "Some waves are too big and fast to paddle into. So you get towed in behind a ski.",
        steps: [
          {
            title: 'Call for a tow',
            text: () => `${Tap} ${K('tow')} and a tow buddy brings a ski over.`,
            hl: '#btnTowIn',
            check: (t) => !!t.g.surf.bot || t.r.mode === 'tow',
          },
          {
            title: 'Grab the rope',
            text: () => `Let the ski pull up, get behind it and ${tap} ${K('grab')}.`,
            arrow: (t) => (t.r.mode === 'tow' ? null : t.toBot()),
            check: (t) => t.r.mode === 'tow',
            coach: (t) => {
              const M = t.g.surf;
              if (!M.bot) return `Nobody's coming. ${Tap} ${K('tow')} to call the ski over.`;
              if (M.grabSrc) return t.call(`<b>NOW!</b> ${Tap} ${K('grab')}`);
              return M.bot.mode === 'wait' ? `Paddle up behind the ski with ${K('paddle')}` : "It's on the way. Sit tight…";
            },
          },
          {
            title: 'Let go on a wave',
            text: () => `The ski takes you out, waits for a wave and runs you onto it. When you see <b>LET GO</b>, ${tap} ${K('go')}, and you're surfing.`,
            arrow: (t) => (t.r.standing && t.r.mode !== 'tow' ? t.lineYaw(0.85) : t.r.mode === 'tow' ? null : t.toBot()),
            check: (t) => t.d.towed && t.d.up > 1.5,
            coach: (t) => {
              const M = t.g.surf, B = M.bot, r = t.r;
              if (r.mode === 'tow') {
                if (M.towGo && B && B.mode === 'run') return t.call(`<b>LET GO!</b> ${Tap} ${K('go')}`);
                if (r.towUp < 1) return 'Hang on. It pulls you up onto your feet.';
                if (B && B.mode === 'run') return 'Here comes your wave. Hold on…';
                return B && B.mode === 'hold' ? 'Going round, waiting for a wave…' : 'Heading out the back…';
              }
              if (up(t) || r.mode === 'wipe') return null;
              if (!B) return `${Tap} ${K('tow')} to call the ski back.`;
              if (M.grabSrc) return t.call(`Grab the rope again: ${tap} ${K('grab')}`);
              return "Off the rope. The ski's coming back for you.";
            },
          },
        ],
      },
      {
        name: 'Get barrelled',
        intro: 'The best spot in surfing: right inside the wave, with the lip throwing over your head.',
        steps: [
          {
            title: 'Ride the barrel',
            text: () => `You start right where the wave breaks first. Catch it, pop up, and steer <b>${aside()}</b> along the arrow. Then hold ${K('sit')} to slow down: the breaking part catches you up and throws over your head. Let go once you're in.`,
            wave: { ds: -10, dl: 5 },
            arrow: trim(0.3),
            check: (t) => {
              const b = t.r.mode === 'ride' ? t.r.barrelT || 0 : 0;
              if (b > 0.05) t.status(`IN THE BARREL ${b.toFixed(1)} s`, b / 0.8);
              return b >= 0.8;
            },
            coach: (t) => {
              if (t.r.mode !== 'ride') return null;
              if (t.r.barrel > 0.2) return "You're in it! Let go and hold your line!";
              // (slow down until the lip is nearly on you, then let it come)
              return t.r.rideT > 0.8 && t.r.wi.dc > 1 ? t.call(`Hold ${K('sit')} to slow down`) : 'Here it comes…';
            },
          },
        ],
      },
      {
        name: 'Get air',
        intro: 'Last one, and the most fun: flying off the top of the wave and landing it.',
        air: true,
        steps: [
          {
            title: 'Pop off the top',
            text: () => `Catch one and follow the arrow along the wave to get some speed. When the arrow swings <b>up the wave</b>, turn up it and ${tap} ${K('air')} on the way up. You fly off the top. Let the board come down by itself.`,
            wave: easy,
            arrow: upOver,
            check: (t) => !!t.d.landed && t.d.landed.pop > 0 && t.d.landed.h >= 0.4,
            coach: airCoach(() => 'Flying! Hands off, and it lands by itself.'),
          },
          {
            title: 'Time the pop',
            text: () => `The pop is all timing. ${Tap} ${K('air')} <b>late</b>, just as you reach the top, and you go much higher. Too early and it's a small one. Get a <b>GOOD POP</b> or better.`,
            wave: easy,
            arrow: upOver,
            check: (t) => !!t.d.landed && t.d.landed.pop >= 0.7 && t.d.landed.h >= 0.6,
            coach: airCoach((t, r) => (r.air.pop >= 1 ? 'Perfect pop!' : r.air.pop >= 0.7 ? 'Good pop! Land it.' : `Too early. Wait for <b>POP!</b>, then ${tap} ${K('air')}.`)),
          },
          {
            title: 'Grab it',
            text: () => `Pop off the top again. In the air, <b>hold</b> ${K('hold')} to grab your board, and let go before you land. ${mob ? 'Steering' : K('steer')} in the air spins you, and on a short board ${K('sit')} flips you: those score big.`,
            wave: easy,
            arrow: upOver,
            check: (t) => !!t.d.landed && t.d.landed.grab >= 0.25,
            coach: airCoach((t, r) => (r.air.grab > 0.5 ? 'Got it! Let go before you land.' : t.call(`<b>GRAB!</b> Hold ${K('hold')}`))),
          },
        ],
      },
    ];
  }

  // ------------------------------------------------------- where you are
  sOf(p) {
    const S = this.surf;
    return (p.x - S.cx) * S.dx + (p.z - S.cz) * S.dz;
  }

  lOf(p) {
    const S = this.surf;
    return (p.x - S.cx) * S.nx + (p.z - S.cz) * S.nz;
  }

  get shoreYaw() {
    return Math.atan2(-this.surf.dz, this.surf.dx);
  }

  get seaYaw() {
    return Math.atan2(this.surf.dz, -this.surf.dx);
  }

  // a marker f metres in front of you and rt to your right. It floats: the
  // waves carry it along the same as you
  ahead(f, rt) {
    const r = this.r, fx = Math.cos(r.yaw), fz = -Math.sin(r.yaw);
    const b = new SurfRider(BOARDS[0], r.env);
    b.place(r.x + fx * f - fz * rt, r.z + fz * f + fx * rt, r.yaw, this.g.phys.time);
    b.setMode('paddle');
    return { x: b.x, z: b.z, r: 2.6, b, t: this.g.phys.time };
  }

  float(G) {
    const t = this.g.phys.time, n = Math.min(12, Math.ceil((t - G.t) * 60));
    for (let i = 1; i <= n; i++) G.b.step((t - G.t) / n, G.t + ((t - G.t) * i) / n, STILL);
    G.b.events.length = 0;
    G.t = t;
    G.x = G.b.x;
    G.z = G.b.z;
  }

  // along the wave you're on (its open side), a down the face
  lineYaw(a) {
    const S = this.surf, wi = this.r.wi;
    if (wi.w) this.side = wi.side;
    const c = Math.cos(a) * this.side, s = Math.sin(a);
    return Math.atan2(-(S.nz * c + S.dz * s), S.nx * c + S.dx * s);
  }

  // (waiting or paddling: only worth an arrow if you're pointing the wrong way)
  aimShore() {
    return Math.abs(wrap(this.shoreYaw - this.r.yaw)) > 0.45 && !this.r.caught ? this.shoreYaw : null;
  }

  toBot() {
    const B = this.g.surf.bot, r = this.r;
    if (!B) return null;
    const p = B.stern(this._p || (this._p = {}));
    return Math.hypot(p.x - r.x, p.z - r.z) > 3 ? Math.atan2(-(p.z - r.z), p.x - r.x) : null;
  }

  // the way you're pointing: 1 straight down the wave, -1 straight up it
  downness() {
    const S = this.surf, r = this.r;
    return Math.cos(r.yaw) * S.dx - Math.sin(r.yaw) * S.dz;
  }

  // how fast you're climbing the wave (its whole height a second = 1)
  rise() {
    return this.r.vy / Math.max(1, this.r.wi.amp);
  }

  // the wave this try is for
  wave() {
    const S = this.surf;
    if (this.waveK == null) return null;
    for (let i = 0; i < S.count; i++) if (S.waves[i].k === this.waveK) return S.waves[i];
    return null;
  }

  // the next good wave to put you in front of, at least lead seconds off,
  // with nothing breaking on you before it gets there
  pick(W, lead) {
    const S = this.surf, c = SURF.c;
    S.update(this.g.phys.time);
    let best = null;
    for (let i = 0; i < S.count; i++) {
      const w = S.waves[i];
      const s = w.sb + W.ds, eta = (s - w.sc) / c;
      if (eta < lead || (best && eta > best.eta)) continue;
      // (off the side with the longer wall if it can be, else the other)
      const sd = Math.sign(w.lc - w.lp) || 1;
      for (const side of [sd, -sd]) {
        const l = w.lp + side * W.dl;
        let clear = true;
        for (let j = 0; j < S.count && clear; j++) {
          const o = S.waves[j];
          if (o.k === w.k || o.sc < w.sc || o.sc > s + 4) continue;
          const pd = ((s - o.sb) / c) * o.vp;
          if (pd >= -2 && Math.abs(l - o.lp) < pd + 12) clear = false;
        }
        if (clear) {
          best = { k: w.k, s, l, side, eta };
          break;
        }
      }
    }
    return best;
  }

  // ------------------------------------------------------- running
  // from the garage, the help page or a tap on the offer: you're on the water
  // at the beach, on your craft or already on a board
  start(from) {
    const g = this.g, M = g.surf;
    if (this.on || !this.here || g.state !== 'ride') return false;
    this.want = false;
    this.offer.hidden = true;
    if (!M.on) {
      // (the craft waits out the back for you)
      g.teleport('zone');
      M.start(true);
      if (!M.on) return false;
    }
    this.closeEnd();
    this.build3d();
    this.on = true;
    if (g.hintTimer > 0) g.hintTimer = 0.01;
    this.L = this.build();
    this.pad = !!g.input.usingGamepad;
    const li = from === undefined ? Math.max(0, Math.min(this.L.length - 1, savedSurfLesson(g))) : from;
    this.resumed = li > 0;
    this.side = 1;
    this.skips = 0;
    this.faults = this.L.map(() => 0);
    this.skipped = this.L.map(() => 0);
    this.t0 = performance.now();
    this.r.easy = true;
    this.surf.calm = 1;
    // (and every wave is the one plain kind the lessons are written on)
    this.surf.plainUntil = Infinity;
    // (from behind: left is left and right is right)
    this.cam0 = M.camMode;
    M.camMode = 0;
    g.ui.hint.classList.remove('show');
    this.ui.card.classList.remove('end');
    g.schoolChanged();
    this.lesson(li);
    return true;
  }

  // out of the lessons; you stay on your board
  off() {
    const M = this.g.surf;
    this.on = false;
    this.pending = null;
    this.fade.classList.remove('on');
    this.beacon.set(null);
    this.guide.visible = false;
    this.setHl(null);
    this.setCoach(null);
    if (M.rider) M.rider.easy = M.rider.airOk = false;
    if (M.camMode === 0) M.camMode = this.cam0;
    this.g.schoolChanged();
  }

  // (the lesson you were on is kept for next time)
  quit(byUser) {
    if (!this.on) return;
    this.off();
    this.phase = null;
    this.ui.card.hidden = true;
    if (byUser) this.g.showHint('Surf School paused. Carry on any time: <b>SURF SCHOOL</b> in the garage.', 4);
  }

  // off the board (back on the ski, into the garage, a teleport)
  left() {
    this.offer.hidden = true;
    this.closeEnd();
    this.quit(true);
  }

  // black out, do something, and come back
  cut(fn) {
    this.phase = 'move';
    this.phaseT = 0;
    this.pending = fn;
    this.fade.classList.add('on');
    this.guide.visible = false;
    this.beacon.set(null);
    this.setCoach(null);
  }

  lesson(i) {
    this.li = i;
    this.si = 0;
    this.g.storeSet(SAVE, String(i));
    this.setHl(null);
    this.cut(() => {
      const M = this.g.surf;
      M.dropBot();
      M.putAt(SURF.sBreak - QUIET, 0, this.seaYaw);
      this.phase = 'intro';
      this.phaseT = 0;
      this.renderIntro();
    });
  }

  step(i) {
    this.si = i;
    this.cur = this.L[this.li].steps[i];
    this.n = {}; // (kept from try to try)
    this.tries = 0;
    this.setHl(this.cur.hl || null);
    // (the white water comes one after another: read it first, out the back)
    if (this.cur.wave && this.cur.wave.sea) {
      this.waveK = null;
      this.pickT = 5;
      this.begin();
    } else if (this.cur.wave) this.setUp(8);
    else this.begin();
  }

  // a try at the step
  begin() {
    this.phase = 'step';
    this.phaseT = 0;
    this.stepT = 0;
    if (!this.tries) this.readT = 0;
    this.d = { up: 0 };
    // (airs are off in the lessons, so nobody flies off the top by mistake:
    // all but the lesson that teaches them)
    this.r.airOk = !!this.L[this.li].air;
    this.over = null;
    this.gap = 999;
    this.prog = null;
    this._status = '';
    this.goal = this.cur.goal ? this.cur.goal(this) : null;
    if (this.cur.start) this.cur.start(this);
    this.renderStep();
  }

  // out to the right spot for the next good wave
  setUp(lead) {
    const W = this.cur.wave;
    this.waveK = null;
    this.cut(() => {
      const w = this.pick(W, lead);
      const M = this.g.surf;
      if (w) {
        this.waveK = w.k;
        this.side = w.side;
        M.putAt(w.s, w.l, W.sea ? this.seaYaw : this.shoreYaw);
        this.spot = { x: M.rider.x, z: M.rider.z };
      } else M.putAt(SURF.sBreak - QUIET, 0, this.shoreYaw);
      this.pickT = 1;
      this.begin();
    });
  }

  // another go, straight away (R, G, "Start again")
  again() {
    if (!this.on || this.phase !== 'step') return;
    this.tries++;
    if (this.cur.wave) this.setUp(5);
    else if (this.cur.goal)
      this.cut(() => {
        this.g.surf.putAt(SURF.sBreak - QUIET, 0, this.seaYaw);
        this.begin();
      });
  }

  next() {
    const Ls = this.L[this.li];
    if (this.si + 1 < Ls.steps.length) return this.step(this.si + 1);
    this.chime('lesson');
    this.g.banner(this.faults[this.li] || this.skipped[this.li] ? 'LESSON DONE' : 'CLEAN!', 1.4);
    this.setHl(null);
    if (this.li + 1 < this.L.length) {
      this.phase = 'between';
      this.phaseT = 0;
      this.renderBetween();
    } else this.finish();
  }

  skip() {
    if (!this.on || this.phase !== 'step') return;
    this.skips++;
    this.skipped[this.li]++;
    this.next();
  }

  fail(why) {
    this.faults[this.li]++;
    this.tries++;
    this.phase = 'fail';
    this.phaseT = 0;
    this.guide.visible = false;
    this.chime('fail');
    this.ui.card.classList.add('bad');
    this.setCoach(why, true);
  }

  finish() {
    const g = this.g;
    this.off();
    this.phase = 'end';
    this.endT = 0;
    g.storeSet(SAVE, '0');
    const first = g.career.complete(SURF_SCHOOL_ID);
    let pay = 0;
    if (first) {
      pay = this.skips <= 1 ? PAY : Math.round(PAY * 0.4);
      g.career.earn(pay, 'm');
      g.gainXp(XP);
      if (g.refreshCareerUi) g.refreshCareerUi();
    }
    this.chime('lesson');
    g.toast('SURF SCHOOL', first ? 'Passed! You can surf.' : 'Passed again. Nice surfing.', pay);
    this.renderEnd(pay, first);
    g.schoolChanged();
  }

  closeEnd() {
    if (this.phase !== 'end') return;
    this.phase = null;
    this.ui.card.hidden = true;
    this.ui.card.classList.remove('end');
  }

  // the tow buddy's only for the tow lesson
  towOk() {
    return this.li === 3;
  }

  chime(k) {
    if (this.g.audio.chime) this.g.audio.chime(k);
  }

  // ------------------------------------------------------- what happens
  // (from surfmode.js: everything the surfer does)
  event(e) {
    if (!this.on || this.phase !== 'step') return;
    const d = this.d;
    if (e.type === 'duck') d.ducked = true;
    else if (e.type === 'pump') this.n.pump = (this.n.pump || 0) + 1;
    else if (e.type === 'release' && e.wave) {
      d.towed = true;
      d.up = 0;
    } else if (e.type === 'grab') d.towed = false;
    else if (e.type === 'land') {
      d.landed = e;
      d.ph = 'down';
    } else if (e.type === 'wipe' || e.type === 'kick' || e.type === 'end') this.over = { type: e.type, why: e.why };
  }

  status(s, v) {
    this._status = s;
    if (v !== undefined) this.prog = Math.max(0, Math.min(1, v));
  }

  // (something to do this instant: in red)
  call(html) {
    this._hard = true;
    return html;
  }

  // the calls every wave needs: wait, paddle, pop up
  waveCoach() {
    const r = this.r, K = (n) => this.K(n);
    const tap = this.g.mobile && !this.g.input.usingGamepad ? 'Tap' : 'Press';
    if (r.standing) return null;
    if (r.caught) return this.call(`<b>NOW!</b> ${tap} ${K('pop')}`);
    const gap = this.gap;
    if (gap > 900 || r.mode === 'wipe') return null;
    if (gap > PADDLE_AT) {
      if (Math.abs(wrap(this.shoreYaw - r.yaw)) > 0.5) return `Turn to face the beach: ${K('steer')}`;
      return this.ctl.fwd > 0.3 ? 'Not yet! Save your arms and wait.' : 'Wait for it…';
    }
    if (gap > -3) return this.call(`<b>PADDLE!</b> Hold ${K('paddle')}`);
    return null;
  }

  slowPop() {
    const tap = this.g.mobile && !this.g.input.usingGamepad ? 'Tap' : 'Press';
    return `You had it! ${tap} ${this.K('pop')} as soon as you see NOW.`;
  }

  reason(o) {
    const own = this.cur.why || {};
    if (this.d.had && !this.d.up && (o.type !== 'wipe' || o.why === 'CAUGHT INSIDE' || o.why === 'PEARLED')) return this.slowPop();
    if (o.type === 'wipe') return own[o.why] || WHY[o.why] || 'Wiped out. Go again.';
    if (o.type === 'kick') return 'You went over the back of the wave. Turn down it a bit sooner.';
    if (o.why === 'soup') return 'The white water caught you up. Follow the arrow along the wave, away from where it breaks.';
    return 'You ran out of speed. Point down the wave to get going.';
  }

  // ------------------------------------------------------- per frame
  update(dt) {
    const g = this.g;
    // (the big sets come back once the lessons are over)
    const S = this.surf;
    if (!this.on && S.calm > 0) S.calm = Math.max(0, S.calm - dt / 6);
    // (the waves already on their way stay as they are; the map's own kinds
    // come back with the next ones)
    if (!this.on && S.plainUntil === Infinity) S.plainUntil = g.phys.time;
    if (!this.offer.hidden) {
      this.offerT -= dt;
      if (this.offerT <= 0 || g.state !== 'ride') this.offer.hidden = true;
    }
    if (this.want && g.state === 'ride' && !g.wipe.on) {
      this.want = false;
      this.start();
    }
    if (!this.on) {
      if (this.phase === 'end') {
        this.endT += dt;
        if (this.endT > 40 || g.state !== 'ride') this.closeEnd();
      }
      return;
    }
    const r = this.r;
    if (g.state !== 'ride' || !r) return;
    this.ctl = g.surf.inp;
    this.phaseT += dt;
    this.beacon.update(dt);
    // (a gamepad picked up or put down: the keys in the text change)
    if (this.pad !== !!g.input.usingGamepad) {
      this.pad = !!g.input.usingGamepad;
      this.L = this.build();
      if (this.cur) this.cur = this.L[this.li].steps[this.si];
      if (this.phase === 'step') this.renderStep();
    }
    if (this.phase === 'move') {
      if (this.phaseT >= 0.35 && this.pending) {
        const f = this.pending;
        this.pending = null;
        this.fade.classList.remove('on');
        this.ui.card.classList.remove('bad', 'ok');
        f();
      }
      return;
    }
    if (this.phase === 'intro') {
      const go = this.phaseT > 5 || (this.phaseT > 1.2 && this.ctl.fwd > 0.3);
      this.ui.bar.style.width = Math.min(100, (this.phaseT / 5) * 100) + '%';
      if (go) this.step(0);
      return;
    }
    if (this.phase === 'between') {
      if (this.phaseT > 2.2) this.lesson(this.li + 1);
      return;
    }
    if (this.phase === 'fail') {
      if (this.phaseT > 3.2) {
        this.ui.card.classList.remove('bad');
        this.setUp(5);
      }
      return;
    }
    if (this.phase === 'done') {
      // (still on the wave: ride it out for a bit)
      this.point(dt, r.standing && this.cur.arrow ? this.cur.arrow(this) : null);
      if (this.phaseT > (r.standing ? 4.5 : 1.3)) {
        this.ui.card.classList.remove('ok');
        this.next();
      }
      return;
    }
    // --- a step
    const cur = this.cur;
    this.stepT += dt;
    this.readT += dt;
    if (g.mobile) this.ui.card.classList.toggle('brief', this.readT > Math.min(12, 4 + this.ui.text.textContent.length / 22));
    this._status = '';
    this._hard = false;
    this.prog = null;
    if (r.mode === 'ride' || r.mode === 'air') this.d.up += dt;
    if (this.goal) {
      this.float(this.goal);
      this.dist = Math.hypot(this.goal.x - r.x, this.goal.z - r.z);
      this.beacon.set(this.goal, g.waves.sample(this.goal.x, this.goal.z, g.phys.time, this._w || (this._w = {})).h - 0.2);
    }
    // where your wave is
    if (cur.wave) {
      const w = this.wave();
      if (w) {
        this.gap = this.sOf(r) - w.sc;
        // (waiting, you hold your spot: the waves before it would wash you in.
        // Paddling out at the white water: not so far you're under the lip)
        if (this.gap > 12 && (r.mode === 'sit' || (cur.wave.sea && r.mode === 'paddle'))) {
          const k = 1 - Math.exp(-dt * (r.mode === 'sit' ? 1.5 : 0.25));
          r.x += (this.spot.x - r.x) * k;
          r.z += (this.spot.z - r.z) * k;
        }
        if (!r.standing && !r.caught && this.gap > 1) this.status(`WAVE ${Math.round(this.gap)} m ${cur.wave.sea ? 'AWAY' : 'BEHIND YOU'}`, 1 - this.gap / 110);
      } else if (this.waveK == null) {
        // (none coming just yet: the next one that does)
        this.status('WAITING FOR A WAVE');
        this.pickT -= dt;
        if (this.pickT <= 0) {
          this.pickT = 0.5;
          if (this.pick(cur.wave, 5)) return this.setUp(4.6);
        }
      } else this.gap = -99;
    }
    const say = (cur.coach && cur.coach(this, dt)) || (cur.wave && !cur.wave.sea ? this.waveCoach() : null);
    if (cur.check(this, dt) === true && (this.stepT > 0.8 || cur.wave)) {
      this.phase = 'done';
      this.phaseT = 0;
      this.chime('step');
      this.ui.card.classList.add('ok');
      this.setCoach(null);
      this.beacon.set(null);
      this.setHl(null);
      this.renderTick();
      return;
    }
    if (cur.wave) {
      // how it went wrong
      const o = this.over;
      if (o) return this.fail(this.reason(o));
      if (this.gap < -9 && !r.caught && !r.standing && r.mode !== 'wipe' && r.mode !== 'duck') {
        const why = cur.passed ? cur.passed() : this.d.had ? this.slowPop() : this.d.pad ? 'It rolled under you. Start paddling as soon as you see PADDLE.' : `You let it go by. Hold ${this.K('paddle')} when you see PADDLE.`;
        if (why) return this.fail(why);
      }
      if (this.ctl.fwd > 0.3) this.d.pad = true;
      if (r.caught) this.d.had = true;
    } else if (this.over) this.over = null;
    this.setCall(this._hard ? say : null);
    // (a phone has room for what to do or how it's going, not both: first
    // things first, until the card shrinks)
    const reading = g.mobile && !this.ui.card.classList.contains('brief');
    this.setCoach(this._hard || reading ? null : say, false, true);
    this.point(dt, cur.arrow ? cur.arrow(this) : null);
    this.renderLive();
  }

  // the arrow in front of you: the way to go (it goes green when you're on it)
  point(dt, yaw) {
    const gd = this.guide, r = this.r;
    this.aim = yaw;
    gd.visible = yaw != null;
    if (yaw == null) {
      this.gy = null;
      return;
    }
    this.gy = this.gy == null ? yaw : this.gy + wrap(yaw - this.gy) * Math.min(1, dt * 9);
    const st = r.standing ? 1 : 0;
    this.gh = this.gh == null ? st : this.gh + (st - this.gh) * Math.min(1, dt * 4);
    const d = 2.1 + 0.7 * this.gh;
    const x = r.x + Math.cos(this.gy) * d, z = r.z - Math.sin(this.gy) * d;
    const w = this.g.waves.sample(x, z, this.g.phys.time, this._w || (this._w = {}));
    gd.position.set(x, Math.max(w.h + 0.55, r.y + 0.5 + 0.55 * this.gh), z);
    gd.rotation.set(0, Math.PI / 2 + this.gy, 0);
    const on = Math.abs(wrap(yaw - r.yaw)) < 0.3;
    if (this.gOn !== on) {
      this.gOn = on;
      this.guideMat.color.setHex(on ? 0x39d36a : AQUA);
      this.guideMat.emissive.setHex(on ? 0x14803a : 0x0a6f96);
    }
  }

  // ------------------------------------------------------- render
  setCall(html) {
    if (this._call === (html || null)) return;
    this._call = html || null;
    this.shout.hidden = !html;
    if (!html) return;
    this.shout.innerHTML = html;
    // (a phone: eyes on the wave, so the card gets out of the way)
    if (this.g.mobile) {
      this.readT = 99;
      this.ui.card.classList.add('brief');
    }
  }

  setCoach(html, hard, keepCall) {
    if ((!html || hard) && !keepCall) this.setCall(null);
    const c = this.ui.coach;
    if (this._coach === (html || null)) return;
    this._coach = html || null;
    c.hidden = !html;
    if (!html) return;
    c.innerHTML = html;
    c.classList.toggle('hard', !!hard);
  }

  renderHead() {
    const u = this.ui;
    u.lesson.textContent = `LESSON ${this.li + 1}/${this.L.length} · ${this.L[this.li].name}`;
    u.pips.textContent = '';
    this.L.forEach((_, i) => u.pips.appendChild(el('i', i < this.li ? 'done' : i === this.li ? 'on' : '')));
    u.card.classList.remove('intro', 'ok', 'bad', 'between', 'brief');
  }

  renderIntro() {
    const u = this.ui, Ls = this.L[this.li];
    this.renderHead();
    u.card.hidden = false;
    u.card.classList.add('intro');
    u.num.textContent = this.li + 1;
    u.title.textContent = Ls.name;
    u.text.innerHTML = Ls.intro;
    u.live.hidden = u.skip.hidden = u.reset.hidden = true;
    u.barWrap.hidden = false;
    u.bar.style.width = '0%';
    this.setCoach(null);
    this.renderActs(this.li > 0 && this.resumed ? [{ label: 'START FROM LESSON 1', fn: () => this.lesson(0) }] : []);
    this.resumed = false;
  }

  renderStep() {
    const u = this.ui;
    this.renderHead();
    if (this.g.mobile && this.tries) u.card.classList.toggle('brief', this.readT > 12);
    u.num.textContent = this.si + 1 + '/' + this.L[this.li].steps.length;
    u.title.textContent = this.cur.title;
    u.text.innerHTML = this.cur.text();
    u.live.hidden = u.skip.hidden = false;
    u.reset.hidden = !this.cur.wave && !this.cur.goal;
    u.barWrap.hidden = true;
    u.bar.style.width = '0%';
    this._live = {};
    this.setCoach(null);
    this.renderActs(this.acts());
  }

  // (a couple of goes and no luck: the longboard catches anything)
  acts() {
    const r = this.r;
    if (!this.cur || !this.cur.wave || this.cur.wave.sea || this.tries < 2 || !r || r.board.id === 'long') return [];
    return [{
      label: 'TRY THE LONGBOARD: IT\'S EASIER',
      main: true,
      fn: () => {
        const at = (id) => BOARDS.findIndex((b) => b.id === id);
        this.g.surf.swapBoard(at('long') - at(this.r.board.id));
        this.renderActs(this.acts());
      },
    }];
  }

  renderActs(list) {
    const u = this.ui;
    u.acts.textContent = '';
    for (const a of list) {
      const b = el('button', a.main ? 'tut-act main' : 'tut-act');
      b.type = 'button';
      b.textContent = a.label;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        a.fn();
        if (this.g.canvas.focus) this.g.canvas.focus();
      });
      u.acts.appendChild(b);
    }
    u.acts.hidden = !list.length;
  }

  renderLive() {
    const u = this.ui, c = this._live, r = this.r;
    const way = this.goal ? Math.atan2(-(this.goal.z - r.z), this.goal.x - r.x) : this.aim;
    const dir = way != null;
    if (c.dir !== dir) u.dir.hidden = !(c.dir = dir);
    if (dir) u.dir.style.transform = `rotate(${wrap(r.yaw - way).toFixed(2)}rad)`;
    const txt = this.goal ? Math.max(0, Math.round(this.dist - this.goal.r)) + ' m' : '';
    if (c.dist !== txt) {
      u.dist.textContent = c.dist = txt;
      u.dist.hidden = !txt;
    }
    if (c.st !== this._status) u.status.textContent = c.st = this._status;
    const bar = this.prog !== null;
    if (c.bar !== bar) u.barWrap.hidden = !(c.bar = bar);
    if (bar) u.bar.style.width = (this.prog * 100).toFixed(1) + '%';
  }

  renderTick() {
    const u = this.ui;
    u.status.textContent = 'DONE';
    if (!u.barWrap.hidden) u.bar.style.width = '100%';
  }

  renderBetween() {
    const u = this.ui, bad = this.faults[this.li] || this.skipped[this.li];
    u.card.classList.add('between');
    u.card.classList.remove('ok', 'brief');
    u.title.textContent = bad ? 'Lesson done' : 'Clean lesson!';
    u.text.innerHTML = `Next up: <b>${this.L[this.li + 1].name.toLowerCase()}</b>.`;
    u.live.hidden = u.barWrap.hidden = u.skip.hidden = u.reset.hidden = true;
    this.renderActs([]);
    this.setCoach(null);
  }

  renderEnd(pay, first) {
    const u = this.ui, g = this.g;
    u.card.hidden = false;
    u.card.classList.remove('intro', 'ok', 'bad', 'between', 'brief');
    u.card.classList.add('end');
    u.lesson.textContent = `ALL ${this.L.length} LESSONS DONE`;
    u.pips.textContent = '';
    this.L.forEach(() => u.pips.appendChild(el('i', 'done')));
    u.num.textContent = '✓';
    u.title.textContent = 'You can surf';
    const rows = this.L.map((Ls, i) => {
      const clean = !this.faults[i] && !this.skipped[i];
      return `<li class="${clean ? 'clean' : ''}"><span>${Ls.name}</span><b>${clean ? 'CLEAN' : this.skipped[i] ? 'SKIPPED' : 'DONE'}</b></li>`;
    }).join('');
    const K = g.mobile ? { g: '<b>LINE-UP</b>', b: '<b>BOARD</b>', c: '<b>CAM</b>' } : { g: '<kbd>G</kbd>', b: '<kbd>Q</kbd> <kbd>E</kbd>', c: '<kbd>C</kbd>' };
    u.text.innerHTML = `<ol class="tut-score">${rows}</ol>${first ? `<span class="tut-sum"><b>+$${pay.toLocaleString()}</b> and ${XP} XP${this.skips > 1 ? ' (skipping more than one step pays less)' : ''}</span>` : ''}<span class="tut-sum">${K.g} takes you out to the waves. ${K.b} swaps boards and ${K.c} changes the camera.</span><span class="tut-sum">Out there the waves are not all like these. Each one is named as it comes: an <b>A-frame</b> goes left or right, a <b>point break</b> is a long wall one way, a <b>slab</b> a heavy barrel, a <b>wedge</b> a ramp for airs, a <b>roller</b> soft and easy. The Bombie has the giants.</span>`;
    u.live.hidden = u.barWrap.hidden = u.skip.hidden = u.reset.hidden = true;
    this.setCoach(null);
    this.renderActs([{ label: 'KEEP SURFING', main: true, fn: () => (this.closeEnd(), g.surf.lineup()) }]);
  }
}
