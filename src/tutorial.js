// 4WD School: an interactive tutorial for the 4WDs on the coast map.
//
// Nine short lessons, each one in the right place on the map: a look round
// the garage (picking your craft), the basics in the car park, hitching,
// towing and backing a boat trailer (into a bay and down the ramp), tyre pressure and soft sand on the way to the beach, low
// range and lockers on the axle twisters, the mud bog, the creek, a hill
// climb and the way back down, then home to pump the tyres up and park.
// Every step watches what the 4WD is really doing (its telemetry), so you
// learn by doing it, and a coach line pipes up when it goes wrong.
import * as THREE from 'three';
import { arrowGeometry } from './races.js';
import { FEATURES, CLIMBS, CAR_PARK, RIDGE_TOP, RIDGE_H, TRAILER_BAYS, RAMP } from './coastland.js';
import { locksOf } from './carphysics.js';

export const SCHOOL_ID = 'tut-4wd'; // the career's record that it's done (it pays once)
export const SCHOOL_PAY = 2500;
export const SCHOOL_XP = 400;
const KMH = 3.6;
const AMBER = 0xffb21f;
const SAVE = 'tut5-lesson'; // the lesson to pick up at next time
const OLD_SAVE = 'tut4-lesson'; // (from before the garage and trailer lessons went in: 2 lessons on)

// the lesson to pick up at (the garage's button shows it too)
export function savedLesson(g) {
  const v = g.storeGet(SAVE, '');
  if (v !== '') return +v || 0;
  const o = +g.storeGet(OLD_SAVE, '0') || 0;
  return o > 0 ? o + 2 : 0;
}

// key glyphs: keyboard, gamepad, touch
const PB_LABEL = { RT: 'RT', LT: 'LT', LS: 'LS', X: 'X', VIEW: 'VIEW', MENU: 'MENU', DOWN: '▼', UP: '▲', LEFT: '◀', RIGHT: '▶', LB: 'LB', B: 'B' };
const KEYS = {
  gas: ['W', 'RT', 'GAS'],
  brake: ['S', 'LT', 'BRAKE'],
  steer: ['A</kbd> <kbd>D', 'LS', 'the stick'],
  drive: ['C', 'LS', '4WD'],
  low: ['Z', 'VIEW', 'LOW'],
  lock: ['X', 'X', 'LOCK'],
  reset: ['R', 'DOWN', 'Reset (below)'],
  down: ['Q', 'LB', ''],
  look: ['B', 'LEFT', 'REAR'],
  act: ['', 'UP', ''],
  menu: ['Esc', 'MENU', 'MENU'],
  hitch: ['U', 'RIGHT', 'HITCH'],
};

const wrapPi = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

// ------------------------------------------------------------ the marker
// A glowing wall of light on the ground where you're headed, a beam you
// can see from far off, and an arrow bobbing over it. A ring you have to
// stop in gets a filled floor too.
export class Beacon {
  constructor(scene, color = AMBER, glow = 0xc77800) {
    this.u = { uTime: { value: 0 }, uCol: { value: new THREE.Color(color) } };
    const wallMat = new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vU;
        void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uCol;
        varying vec2 vU;
        void main() {
          // clamp first: pow() of a hair below zero is NaN on some GPUs (Apple), and
          // bloom smears one NaN pixel into a big black box
          float fade = pow(clamp(1.0 - vU.y, 0.0, 1.0), 1.6);
          float band = 0.5 + 0.5 * sin(vU.y * 18.0 - uTime * 5.0);
          float a = clamp(fade * (0.55 + 0.35 * band), 0.0, 1.0);
          gl_FragColor = vec4(uCol * (1.0 + 0.4 * band), a);
        }`,
    });
    this.group = new THREE.Group();
    this.group.visible = false;
    // (a unit cylinder, scaled to the ring's radius)
    const wg = new THREE.CylinderGeometry(1, 1, 2.4, 56, 1, true);
    wg.translate(0, 0.6, 0);
    this.wall = new THREE.Mesh(wg, wallMat);
    this.wall.renderOrder = 4;
    const floorMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    const fg = new THREE.CircleGeometry(1, 48);
    fg.rotateX(-Math.PI / 2);
    this.floor = new THREE.Mesh(fg, floorMat);
    this.floor.position.y = 0.12;
    this.floor.renderOrder = 3;
    const beamMat = new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      vertexShader: /* glsl */ `
        varying float vY;
        void main() { vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uCol;
        varying float vY;
        void main() { gl_FragColor = vec4(uCol, 0.55 * pow(clamp(1.0 - vY, 0.0, 1.0), 1.3)); }`,
    });
    const bg = new THREE.CylinderGeometry(0.32, 0.32, 70, 12, 1, true);
    bg.translate(0, 35, 0);
    this.beam = new THREE.Mesh(bg, beamMat);
    const am = new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: 0.8, roughness: 0.4 });
    const ag = arrowGeometry(2.6, 0.45);
    ag.rotateX(Math.PI / 2); // tip down
    this.arrow = new THREE.Mesh(ag, am);
    this.group.add(this.wall, this.floor, this.beam, this.arrow);
    scene.add(this.group);
    this.t = 0;
  }

  set(goal, y) {
    if (!goal) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.set(goal.x, y, goal.z);
    this.wall.scale.set(goal.r, 1, goal.r);
    this.floor.scale.set(goal.r, 1, goal.r);
    this.floor.visible = !!goal.stop;
  }

  update(dt) {
    this.t += dt;
    this.u.uTime.value = this.t;
    this.arrow.position.y = 6.2 + Math.sin(this.t * 2.4) * 0.6;
    this.arrow.rotation.y = this.t * 1.4;
  }
}

// ------------------------------------------------------------ the school
export class CarSchool {
  constructor(game) {
    this.g = game;
    this.on = false;
    this.beacon = new Beacon(game.scene);
    // the guide arrow over the 4WD, pointing at the marker
    const am = new THREE.MeshStandardMaterial({ color: AMBER, emissive: 0xc77800, emissiveIntensity: 0.7, roughness: 0.35 });
    const aG = arrowGeometry(1.6, 0.26);
    const guide = new THREE.Group();
    const outline = new THREE.Mesh(aG, new THREE.MeshBasicMaterial({ color: 0x1a0f00, side: THREE.BackSide }));
    outline.scale.setScalar(1.12);
    guide.add(outline, new THREE.Mesh(aG, am));
    guide.children.forEach((c) => (c.rotation.x = -0.2));
    guide.visible = false;
    guide.renderOrder = 6;
    game.scene.add(guide);
    this.guide = guide;
    this.guideYaw = null;
    this.mark = null; // for the minimap
    this.cfg = this.config();
    this.buildUi();
  }

  // what this school is called, pays and keeps. (Track School on the range is
  // this school with its own lessons: trackschool.js)
  config() {
    return {
      id: SCHOOL_ID,
      pay: SCHOOL_PAY,
      xp: SCHOOL_XP,
      save: SAVE,
      offered: 'tut4-offered',
      name: '4WD SCHOOL',
      nice: '4WD School',
      offer: `<b>NEW TO 4WDs?</b><p>4WD School teaches you the garage, trailers, tyres, low range, lockers, mud, water and hills in 9 short lessons. It pays <b>$${SCHOOL_PAY.toLocaleString()}</b> the first time.</p>`,
      passed: 'Passed! You know your way around a 4WD now.',
      cert: '4WD certified',
    };
  }

  // the lesson to pick up at
  saved() {
    return savedLesson(this.g);
  }

  // the end card's last line, and what its buttons offer next
  endExtras() {
    const g = this.g;
    const spots = g.spotNames();
    const ci = spots.indexOf('Rock crawl'), gi = spots.indexOf('Red Gully');
    const acts = [];
    if (ci >= 0) acts.push({ label: 'TRY THE ROCK CRAWL', always: true, fn: () => (this.closeEnd(), g.teleport(ci)) });
    if (gi >= 0) acts.push({ label: 'RED GULLY', always: true, fn: () => (this.closeEnd(), g.teleport(gi)) });
    return { more: 'Ready for more? The rock crawl and Red Gully want everything you just learned. The <b>Ironbark Range</b> has three long tracks that pay at the finish, and a Track School of its own.', acts };
  }

  // ---------------------------------------------------------------- UI
  buildUi() {
    const hud = document.getElementById('hud');
    const cfg = this.cfg;
    const c = el('section', 'tut');
    c.id = 'tut';
    c.hidden = true;
    c.setAttribute('aria-live', 'polite');
    c.setAttribute('aria-label', cfg.nice);
    c.innerHTML = `
      <div class="tut-head"><span class="tut-kick">${cfg.name}</span><span class="tut-lesson"></span><button class="tut-x" type="button" title="Leave ${cfg.nice} (you can pick it up again later)" aria-label="Leave ${cfg.nice}">✕</button></div>
      <div class="tut-pips"></div>
      <div class="tut-step"><span class="tut-num"></span><b class="tut-title"></b><button class="tut-more" type="button" aria-label="Show the instructions again">?</button><span class="tut-tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6.5"/></svg></span></div>
      <p class="tut-text"></p>
      <div class="tut-live"><span class="tut-dir" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2 L21 13 H15 V22 H9 V13 H3 Z"/></svg></span><b class="tut-dist"></b><span class="tut-status"></span></div>
      <div class="tut-bar"><i></i></div>
      <p class="tut-coach" hidden></p>
      <div class="tut-acts"></div>
      <div class="tut-foot"><button class="tut-skip" type="button">Skip this step</button><button class="tut-reset" type="button" title="Put the 4WD back on its wheels, where it last was safe">Stuck? Reset</button><small class="tut-keys"></small></div>`;
    hud.appendChild(c);
    const q = (s) => c.querySelector(s);
    this.ui = {
      card: c,
      lesson: q('.tut-lesson'),
      pips: q('.tut-pips'),
      num: q('.tut-num'),
      title: q('.tut-title'),
      text: q('.tut-text'),
      live: q('.tut-live'),
      dir: q('.tut-dir'),
      dist: q('.tut-dist'),
      status: q('.tut-status'),
      bar: q('.tut-bar i'),
      barWrap: q('.tut-bar'),
      coach: q('.tut-coach'),
      acts: q('.tut-acts'),
      skip: q('.tut-skip'),
      reset: q('.tut-reset'),
      keys: q('.tut-keys'),
    };
    q('.tut-x').addEventListener('click', () => this.stop(true));
    // (a phone: once you've had time to read a step the card shrinks to its
    // title and arrow, out of the way of the driving; ? or a tap opens it)
    c.addEventListener('click', (e) => {
      if (!this.g.mobile || this.phase !== 'step') return;
      if (e.target.closest('button') && !e.target.closest('.tut-more')) return;
      this.readT = c.classList.contains('brief') ? 0 : 99;
      c.classList.toggle('brief', this.readT > 0);
    });
    this.ui.skip.addEventListener('click', () => this.skip());
    this.ui.reset.addEventListener('click', () => {
      if (this.on && this.phase === 'step') this.g.respawn(true);
      this.g.canvas.focus?.();
    });
    // (buttons on the card must not steer the 4WD or drop focus)
    c.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.fade = el('div', 'tut-fade');
    document.body.appendChild(this.fade);
    // the offer, the first time you drive a 4WD on the coast
    const o = el('section', 'tut-offer');
    o.hidden = true;
    o.innerHTML = `${cfg.offer}<div><button class="tut-go" type="button">START ${cfg.name}</button><button class="tut-later" type="button">Not now</button></div>`;
    hud.appendChild(o);
    o.querySelector('.tut-go').addEventListener('click', () => {
      this.hideOffer();
      this.start();
    });
    o.querySelector('.tut-later').addEventListener('click', () => this.hideOffer());
    o.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.offer = o;
    // the garage lesson: a bubble beside what to tap (the card is hidden in the garage)
    const gb = el('section', 'tut-gb');
    gb.hidden = true;
    gb.setAttribute('aria-live', 'polite');
    gb.innerHTML = `<div class="tut-gb-head"><span class="tut-kick">${cfg.name}</span><span class="tut-gb-n"></span></div><b class="tut-gb-title"></b><p class="tut-gb-text"></p><p class="tut-gb-st" hidden></p><div class="tut-gb-foot"><button class="tut-skip" type="button">Skip this step</button><button class="tut-skip tut-gb-x" type="button">Leave ${cfg.nice}</button></div><i class="tut-gb-arrow" aria-hidden="true"></i>`;
    document.body.appendChild(gb);
    gb.querySelector('.tut-skip').addEventListener('click', () => this.skip(true));
    gb.querySelector('.tut-gb-x').addEventListener('click', () => this.stop(true));
    this.gb = { el: gb, n: gb.querySelector('.tut-gb-n'), title: gb.querySelector('.tut-gb-title'), text: gb.querySelector('.tut-gb-text'), st: gb.querySelector('.tut-gb-st'), arrow: gb.querySelector('.tut-gb-arrow') };
    // taps in the garage that the garage lesson watches for
    this.clicks = { list: 0, cat: 0, tow: 0 };
    document.addEventListener(
      'click',
      (e) => {
        const t = e.target && e.target.closest ? e.target : null;
        if (!t) return;
        if (t.closest('#skiList .ski-opt')) this.clicks.list++;
        if (t.closest('#skiCats button')) this.clicks.cat++;
        if (t.closest('#btnTow')) this.clicks.tow++;
      },
      true
    );
    this.hlEls = [];
  }

  // light up what the step is about (a CSS selector, or none)
  setHl(sel) {
    for (const e of this.hlEls) e.classList.remove('tut-hl');
    this.hlEls = sel ? [...document.querySelectorAll(sel)] : [];
    for (const e of this.hlEls) e.classList.add('tut-hl');
  }

  // the garage bubble: shown in the garage during the garage lesson
  showGb(on) {
    const b = this.gb;
    if (!on) {
      if (!b.el.hidden) b.el.hidden = true;
      return;
    }
    const Ls = this.L[this.li];
    const key = this.li + ':' + this.si;
    if (b.key !== key) {
      b.key = key;
      b.n.textContent = `LESSON ${this.li + 1} · STEP ${this.si + 1}/${Ls.steps.length}`;
      b.title.textContent = this.cur.title;
      b.text.innerHTML = this.cur.text();
    }
    const st = this._status || '';
    if (b._st !== st) {
      b._st = st;
      b.st.textContent = st;
      b.st.hidden = !st;
    }
    if (b.el.hidden) b.el.hidden = false;
    // beside the first lit-up thing that's on screen
    const tgt = this.hlEls.find((e) => e.offsetParent !== null && e.getBoundingClientRect().width > 0);
    const W = innerWidth, H = innerHeight;
    const w = b.el.offsetWidth, h = b.el.offsetHeight;
    let x, y, side = 'down', ax = w / 2, ay = 24;
    if (tgt) {
      let r = tgt.getBoundingClientRect();
      // (a small screen: bring the thing it's about into view, once a step, so
      // you can still scroll about yourself; clear of the bar along the bottom)
      if (b.seen !== key) {
        b.seen = key;
        if (r.top < 8 || r.bottom > H - 110) {
          tgt.scrollIntoView({ block: 'center' });
          r = tgt.getBoundingClientRect();
        }
      }
      const cx = r.left + r.width / 2;
      // beside it (the middle of the garage is free), else under, over, or to the left
      if (r.right + 16 + w < W - 8) {
        side = 'right';
        x = r.right + 16;
        y = Math.max(8, Math.min(H - h - 8, r.top + Math.min(r.height / 2, 40) - 24));
        ay = Math.max(14, Math.min(h - 14, r.top + Math.min(r.height / 2, 40) - y));
      } else if (r.bottom + 14 + h < H) {
        y = r.bottom + 14;
      } else if (r.top - 14 - h > 0) {
        side = 'up';
        y = Math.min(r.top - 14, H - 8) - h;
      } else if (r.left - 16 - w > 8) {
        side = 'left';
        x = r.left - 16 - w;
        y = Math.max(8, Math.min(H - h - 8, r.top + 16 - 24));
        ay = Math.max(14, Math.min(h - 14, r.top + 16 - y));
      } else {
        side = 'none';
        y = H - h - 8;
      }
      if (x === undefined) x = Math.max(8, Math.min(W - w - 8, cx - w / 2));
      ax = Math.max(16, Math.min(w - 16, cx - x));
    } else {
      side = 'none';
      x = (W - w) / 2;
      y = H - h - 24;
    }
    b.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    if (b.side !== side) {
      b.el.classList.remove('up', 'right', 'left', 'noarrow');
      b.el.classList.add(side === 'down' ? 'down' : side === 'none' ? 'noarrow' : side);
      b.side = side;
    }
    if (side === 'right' || side === 'left') {
      b.arrow.style.left = '';
      b.arrow.style.top = Math.round(ay) + 'px';
    } else {
      b.arrow.style.top = '';
      b.arrow.style.left = Math.round(ax) + 'px';
    }
  }

  // a key, button or pad glyph for the control `name`
  K(name) {
    const k = KEYS[name];
    const g = this.g;
    if (g.input && g.input.usingGamepad) return `<span class="pb pb-${k[1]}">${PB_LABEL[k[1]]}</span>`;
    if (g.mobile) return k[2] ? `<b>${k[2]}</b>` : '';
    return `<kbd>${k[0]}</kbd>`;
  }

  // ---------------------------------------------------------- lessons
  build() {
    const g = this.g;
    const land = g.coastScene.land;
    const loop = land.loop;
    const C = g.spec.car;
    const name = g.spec.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
    const K = (n) => this.K(n);
    const rng = g.psiRange();
    const stock = rng ? rng.stockPsi : 32;
    const part = C.drive === 'part' || C.drive === 'rwd';
    const locks = locksOf(C);
    const lockName = (p) => locks[p.lock] || 'OPEN';
    const rearLocked = (p) => /REAR|ALL/.test(lockName(p));
    const along = (s) => land.trackPoint(loop, s);
    const spot = (s) => {
      const q = along(s);
      return { x: q.x, z: q.z, yaw: q.yaw };
    };
    const ringAt = (s, r = 6) => {
      const q = along(s);
      return { x: q.x, z: q.z, r };
    };
    const F = FEATURES;
    const green = CLIMBS[0];
    const park = g.carSpot0();
    const mob = g.mobile;
    // touch buttons for the 4WD controls (the touch layout has none)
    const btn = {
      drive: { label: '4WD', fn: () => g.carDrive(), touch: true },
      low: { label: 'LOW RANGE', fn: () => g.carLow(), touch: true },
      lock: { label: 'LOCK', fn: () => g.carLock(), touch: true },
    };
    const air = (to, step) => ({
      label: step < 0 ? 'LET AIR OUT' : 'PUMP UP',
      main: true,
      fn: () => {
        const p = g.phys;
        const now = Math.round(p.psi);
        const next = step < 0 ? Math.max(to, now + step) : Math.min(to, now + step);
        if (next === now) return;
        g.airTo(next);
        this.hiss(step < 0);
      },
    });
    const stopIn = (t, goal, dt) => {
      if (t.dist < goal.r && t.T.speed < 0.5) t.data.held = (t.data.held || 0) + dt;
      else t.data.held = 0;
      t.status(t.dist < goal.r ? (t.T.speed < 0.5 ? 'STOPPED' : 'STOP!') : '');
      return t.data.held > 0.6;
    };
    const stuckCoach = (t, dt, msg) => {
      const p = t.p;
      if (p.ctrl.throttle + p.ctrl.brake > 0.5 && t.T.speed < 0.8) t.data.stuck = (t.data.stuck || 0) + dt;
      else t.data.stuck = Math.max(0, (t.data.stuck || 0) - dt * 2);
      if (t.data.stuck > 2.5) {
        if (!t.data.stuckOnce) t.fault('Got stuck');
        t.data.stuckOnce = true;
        return msg;
      }
      return null;
    };
    const progAlong = (t, s0, s1) => {
      if (t.s === null) return null;
      return Math.max(0, Math.min(1, (t.s - s0) / (s1 - s0)));
    };
    const surfWord = { sand: 'SOFT SAND', beach: 'FIRM SAND', track: 'TRACK', heath: 'SCRUB', mud: 'MUD', bank: 'CREEK BANK', rock: 'ROCK', clay: 'CLAY', seal: 'BITUMEN' };
    const L = [];

    // 1. the garage: where you pick your craft (and the boat you tow)
    const owned4wd = () => !!g.spec.car && !g.spec.car.bike && g.career.owns(g.spec.id);
    const inMenu = () => g.state === 'menu';
    const needMenu = () => (inMenu() ? null : `Open the garage (${K('menu')}) to carry on.`);
    const towable = g.towChoices().length > 0;
    L.push({
      id: 'garage',
      name: 'THE GARAGE',
      garage: true,
      place: park,
      intro: 'Everything starts in the garage: it is where you pick what you ride, from jet skis to boats to 4WDs. A quick look round, then out on the dirt.',
      steps: [
        {
          title: 'Open the garage',
          text: () => `Press ${K('menu')} to open the garage. You can open it any time you're riding.`,
          hl: '#btnPause',
          check: (t) => {
            if (!inMenu()) return false;
            t.carCat = g.skiCat;
            return true;
          },
        },
        {
          title: 'Kinds of craft',
          text: () => 'Along the top of the list are the kinds of craft: <b>jet skis, stand-ups, boats and 4WDs</b>. Tap another kind to look through it.',
          hl: '#skiCats',
          coach: needMenu,
          check: (t) => inMenu() && !!g.skiCat && g.skiCat !== (t.carCat || 'car'),
        },
        {
          title: 'Look at one',
          text: () => 'Tap any craft in the list. Its speed, handling, price and colours show next to it. You can only ride the ones you own: the others have a <b>BUY</b> button and a price.',
          hl: '#skiList',
          coach: needMenu,
          start: (t) => (t.data.n0 = t.clicks.list),
          check: (t) => inMenu() && t.clicks.list > t.data.n0,
        },
        {
          title: 'Pick your 4WD',
          text: () => 'Now tap <b>4WDS</b> and pick a 4WD you own. Whatever is picked when you press RIDE is what you ride.',
          hl: '#skiCats, #skiList',
          coach: needMenu,
          check: (t) => {
            t.status(owned4wd() ? g.spec.name : g.spec.car && !g.spec.car.bike ? 'NOT YOURS YET' : 'NOT A 4WD');
            return inMenu() && owned4wd();
          },
        },
        ...(towable
          ? [
              {
                title: 'Pick a boat to tow',
                text: () => `With a 4WD picked there's a <b>TOW</b> row: the boat or ski that goes on your trailer. Tap <b>CHANGE</b> until you see one you like. You'll tow it in the next lessons.`,
                hl: '#towRow',
                coach: needMenu,
                start: (t) => (t.data.n0 = t.clicks.tow),
                check: (t) => {
                  const s = g.towSpec();
                  t.status(s ? 'ON THE TRAILER: ' + s.name : t.clicks.tow > t.data.n0 ? 'NOTHING: TAP CHANGE AGAIN' : '');
                  return inMenu() && t.clicks.tow > t.data.n0 && !!s;
                },
              },
            ]
          : []),
        {
          title: 'Back on the road',
          text: () => 'Press <b>RIDE</b> to get back in your 4WD.',
          hl: '#btnRide',
          check: () => g.state === 'ride' && owned4wd(),
        },
      ],
    });

    // 2. the basics, in the car park
    L.push({
      id: 'basics',
      name: 'THE BASICS',
      place: park,
      intro: 'Every trip starts in the car park. Get a feel for the gas, the brakes and reverse before the dirt.',
      steps: [
        {
          title: 'Drive to the marker',
          text: () => `Hold ${K('gas')} for gas and steer with ${K('steer')}. Follow the amber arrow into the glowing ring.`,
          goal: { x: park.x - 18, z: park.z + 7, r: 4.5 },
          check: (t) => t.dist < t.goal.r,
        },
        {
          title: 'Stop in the ring',
          text: () => `Now drive to the next ring and <b>stop inside it</b>. ${K('brake')} is the brake. A 2.5 tonne 4WD takes a while to pull up, so brake early.`,
          goal: { x: park.x - 32, z: park.z + 4, r: 3.4, stop: true },
          check: (t, dt) => stopIn(t, t.goal, dt),
          coach: (t) => (t.dist < 9 && t.T.speed > 6 ? 'Brake now! Too fast to stop in the ring.' : null),
        },
        {
          title: 'Back it up',
          text: () => `Keep holding ${K('brake')}: once you've stopped it goes into reverse. Back up 8 metres.${mob ? '' : ` ${K('look')} looks behind you.`}`,
          check: (t, dt) => {
            if (t.T.u < -0.2) t.data.back = (t.data.back || 0) + -t.T.u * dt;
            const b = t.data.back || 0;
            t.progress(b / 8);
            t.status(b > 0.1 ? b.toFixed(1) + ' / 8 m' : '');
            return b >= 8;
          },
        },
      ],
    });

    // 3. trailers: hitch up, tow, back it straight, into a bay, down the ramp
    const TR_AT = { x: CAR_PARK.x - 14, z: CAR_PARK.z + 8, yaw: 0 }; // facing east, along the bottom of the car park
    const bay = TRAILER_BAYS[2];
    const rg = land.rampGeom();
    const trl = () => g.trailer;
    const ball = (t) => g.hitchPoint(t._ball || (t._ball = new THREE.Vector3()));
    const hitchAng = () => {
      const tr = trl();
      return tr && tr.hitched ? wrapPi(tr.yaw - g.phys.yaw) : 0;
    };
    const deg = (a) => Math.round(Math.abs(a) * 57.3) + '°';
    const hitchBtn = (label) => ({ label, main: true, fn: () => g.carHitch() });
    // (every step after the first is done with the trailer on)
    const hitched = () => !!trl() && trl().hitched;
    const hitchCoach = () => (hitched() ? null : `Hitch back on: back the tow ball up to the drawbar and press ${K('hitch')}.`);
    // skipping a step puts the trailer back on the ball, so the next one can go on
    const rehitch = () => g.schoolHitch();
    // which way the trailer has swung, from the driver's seat: its tail goes
    // right when it turns left of the car (a > 0), and the fix is to steer that way
    const side = (a) => (a > 0 ? 'right' : 'left');
    const jackCoach = (t) => {
      const a = Math.abs(hitchAng());
      if (a > 0.9 && t.T.u < -0.2 && !t.data.jack) {
        t.data.jack = true;
        t.fault('Jackknifed');
      }
      if (a > 0.75) return `Jackknifing! Stop, drive forward a little to straighten the trailer, then back up again with smaller steering.`;
      return null;
    };
    const axleDist = (t, goal) => {
      const tr = trl();
      return tr ? Math.hypot(goal.x - tr.ax, goal.z - tr.az) : 99;
    };
    const inBay = (tr) =>
      TRAILER_BAYS.some((b) => Math.abs(tr.ax - b.x) < b.w / 2 - 0.25 && tr.az > b.z - b.l / 2 + 0.8 && tr.az < b.z + b.l / 2 - 3.2);
    L.push({
      id: 'trailer',
      name: 'TRAILERS',
      place: TR_AT,
      setup: () => g.schoolTrailer(TR_AT.x - 8.6, TR_AT.z, TR_AT.yaw),
      intro: 'To get a boat to the water you tow it on a trailer. Backing a trailer is the hardest thing in 4WDing: it turns the <b>opposite way</b> to the steering wheel.',
      steps: [
        {
          title: 'Back up to the trailer',
          back: true,
          text: () => `A boat on its trailer is parked behind you. Reverse slowly with ${K('brake')} until the tow ball is under the glowing ring on the drawbar, then press ${K('hitch')}.${mob ? '' : ` ${K('look')} looks behind you.`}`,
          goal: { x: TR_AT.x - 8.6, z: TR_AT.z, r: 1.4 },
          dist: (t) => {
            const tr = trl(), b = ball(t);
            return tr ? Math.hypot(tr.H.x - b.x, tr.H.z - b.z) : 99;
          },
          acts: () => [hitchBtn('HITCH UP')],
          onSkip: rehitch,
          check: (t) => {
            const tr = trl();
            if (!tr) return false;
            t.status(tr.hitched ? 'HITCHED' : t.dist < 1.6 ? 'CLOSE ENOUGH' : '');
            return tr.hitched;
          },
          coach: (t) => {
            if (t.dist < 1.6 && !trl()?.hitched) return t.T.speed > 1.2 ? 'Stop! You\'re right there.' : `Close enough: press ${K('hitch')} to hitch on.`;
            if (t.dist < 5 && t.T.speed > 2.5) return 'Slow down: creep the last few metres.';
            return null;
          },
        },
        {
          title: 'Tow it',
          text: () => 'Drive forward to the ring. The trailer follows inside your line on corners, so <b>swing wide</b> and take it gently: the boat is heavy.',
          goal: { x: CAR_PARK.x + 12, z: CAR_PARK.z + 9, r: 4.5 },
          onSkip: rehitch,
          check: (t) => t.dist < t.goal.r && hitched(),
          coach: (t) => hitchCoach() || (t.kmh > 30 ? 'Easy! Not so fast with a boat behind you.' : null),
        },
        {
          title: 'Back it straight',
          text: () => `Stop, then reverse <b>10 metres in a straight line</b>. The trick: steer the <b>opposite way</b> to where you want the trailer to go, and make small corrections early. Hands at the bottom of the wheel helps: move them the way you want the trailer to go.`,
          onSkip: rehitch,
          check: (t, dt) => {
            if (!hitched()) {
              t.status('NOT HITCHED');
              return false;
            }
            const a = hitchAng();
            // (the metres only count while it's straight, and a jackknife starts them again)
            if (t.T.u < -0.2 && Math.abs(a) < 0.35) t.data.back = (t.data.back || 0) + -t.T.u * dt;
            if (Math.abs(a) > 0.75 && t.data.back) {
              t.data.back = 0;
              t.data.lost = true;
            }
            const b = t.data.back || 0;
            t.progress(b / 10);
            t.status((b > 0.1 ? b.toFixed(1) + ' / 10 m · ' : '') + 'ANGLE ' + deg(a));
            return b >= 10;
          },
          coach: (t) => {
            const h = hitchCoach();
            if (h) return h;
            const j = jackCoach(t);
            if (j) return t.data.lost ? j + ' The 10 metres start again.' : j;
            const a = hitchAng();
            if (t.T.u < -0.2 && Math.abs(a) > 0.3) return `The trailer is swinging ${side(a)}: steer ${side(a)} a little to bring the car round behind it.${Math.abs(a) >= 0.35 ? ' The metres only count while it is straight.' : ''}`;
            return null;
          },
        },
        {
          title: 'Into a parking bay',
          back: true,
          text: () => `Now back the trailer <b>into a parking bay</b>, trailer first. Pull forward past the bays, swing the car out, then reverse in, steering the opposite way. Stop with the trailer inside the lines.`,
          goal: { x: bay.x, z: bay.z - 2.2, r: 2.2, stop: true },
          dist: (t) => axleDist(t, t.goal),
          onSkip: rehitch,
          check: (t, dt) => {
            const tr = trl();
            if (!tr) return false;
            const ok = tr.hitched && inBay(tr) && -Math.sin(tr.yaw) > 0.93;
            if (ok && t.T.speed < 0.5) t.data.held = (t.data.held || 0) + dt;
            else t.data.held = 0;
            t.status(ok ? (t.T.speed < 0.5 ? 'IN THE BAY' : 'STOP!') : 'ANGLE ' + deg(hitchAng()));
            return t.data.held > 0.6;
          },
          coach: (t) => {
            const h = hitchCoach();
            if (h) return h;
            const j = jackCoach(t);
            if (j) return j;
            const tr = trl();
            if (tr && inBay(tr) && -Math.sin(tr.yaw) <= 0.93) return 'In the bay but crooked: pull forward a little and straighten up.';
            return null;
          },
        },
        {
          title: 'Down the ramp',
          back: true,
          text: () => `The boat ramp runs down to the water from the car park. Line up with the trailer pointing down the ramp, then <b>back down slowly</b> until the boat floats off the bunks.`,
          goal: { x: RAMP.x, z: rg.shore + 2, r: 3 },
          dist: (t) => axleDist(t, t.goal),
          onSkip: rehitch,
          check: (t) => {
            const tr = trl();
            if (!tr) return false;
            const fl = tr.hitched && tr.floats(g.trailerWater());
            t.status(fl ? 'FLOATING' : land.onRamp(tr.ax, tr.az) ? 'ON THE RAMP' : '');
            return fl && t.T.speed < 1.5;
          },
          coach: (t) => {
            const h = hitchCoach();
            if (h) return h;
            const j = jackCoach(t);
            if (j) return j;
            if (t.T.depth > 0.75) return 'Too deep! Drive forward: the 4WD is going in too.';
            const tr = trl();
            if (tr && tr.floats(g.trailerWater()) && t.T.speed >= 1.5) return 'It floats! Stop there.';
            return null;
          },
        },
        {
          title: 'Pull it out',
          text: () => `Floating! When you go boating for real, ${mob ? 'the <b>LAUNCH</b> button' : '<kbd>Tab</kbd>'} slides the boat off here. For now, drive back up the ramp to the ring: a wet trailer is heavy, so give it a bit of gas.`,
          goal: { x: RAMP.x, z: rg.zA - 8, r: 4.5 },
          onSkip: rehitch,
          check: (t) => t.dist < t.goal.r && hitched(),
          coach: () => hitchCoach(),
        },
        {
          title: 'Unhitch',
          text: () => `Stop and press ${K('hitch')} to unhitch the trailer. Any time you're in a 4WD on the coast, ${K('hitch')} brings out your own trailer, with the boat you picked under <b>TOW</b> in the garage.`,
          acts: () => [hitchBtn('UNHITCH')],
          check: (t) => {
            const tr = trl();
            return !!tr && !tr.hitched;
          },
          coach: (t) => (t.T.speed > 1 ? 'Stop first.' : null),
        },
      ],
    });

    // 4. tyres and soft sand, on the way to the beach
    const beachA = { x: -36, z: land.shoreZ(-36) - 9, r: 6 };
    const beachB = { x: 70, z: land.shoreZ(70) - 4, r: 6 };
    L.push({
      id: 'sand',
      name: 'TYRES AND SAND',
      place: { x: park.x + 2, z: park.z + 16, yaw: -Math.PI / 2 },
      intro: 'Soft sand swallows hard tyres. Before the beach, real 4WDers let air out: a soft tyre spreads out flat and floats on top.',
      steps: [
        {
          title: 'Air down',
          text: () => `Let your tyres down to about <b>16 psi</b> (road pressure is ${stock}). Press the button below${g.input.usingGamepad ? ' or ' + K('act') : ''} to let air out.`,
          acts: () => [air(16, -4)],
          check: (t) => {
            const psi = Math.round(t.p.psi);
            t.status('TYRES ' + psi + ' psi');
            t.progress((stock - psi) / Math.max(1, stock - 16));
            return psi <= 18;
          },
        },
        part
          ? {
              title: 'Into 4WD',
              text: () => `On sand you want all four wheels pulling. Press ${K('drive')} for 4WD (under 30 km/h).`,
              acts: () => [btn.drive],
              check: (t) => {
                t.status(t.p.awd ? '4WD' : '2WD');
                return t.p.awd;
              },
            }
          : {
              title: 'Lock the centre diff',
              text: () => `Your ${name} drives all four wheels all the time. On sand you lock the <b>centre diff</b>, so the front or the back can't spin away on its own. Press ${K('lock')}.`,
              acts: () => [btn.lock],
              check: (t) => {
                t.status(lockName(t.p));
                return /CENTRE|ALL/.test(lockName(t.p));
              },
            },
        {
          title: 'Over the soft sand',
          text: () => `Leave the track and drive over the soft sand to the ring on the beach. Keep moving and steer smoothly: <b>stopping in soft sand is how you get bogged.</b>`,
          goal: beachA,
          check: (t) => {
            t.status(surfWord[t.T.surface] || '');
            return t.dist < t.goal.r;
          },
          coach: (t, dt) => {
            if (t.p.psi > 24) return 'Hard tyres dig in! Air down first.';
            return stuckCoach(t, dt, `Bogged! Don't floor it, that digs a hole. Back off, reverse out on your own tracks, then go again. ${K('reset')} if you're really stuck.`);
          },
        },
        {
          title: 'Run the firm sand',
          text: () => `The wet sand down by the water is packed hard: the easiest driving on the beach. Run along it to the next ring, and keep out of the sea.`,
          goal: beachB,
          check: (t) => {
            t.status(surfWord[t.T.surface] || '');
            return t.dist < t.goal.r;
          },
          coach: (t) => (t.T.depth > 0.25 || t.T.wet > 0.3 ? "Too far in! Salt water and a 4WD don't mix. Back up the beach." : null),
        },
      ],
    });

    // 5. low range and lockers, on the axle twisters
    const T0 = F.twist.s - 58, T1 = F.twist.s + 52;
    L.push({
      id: 'twist',
      name: 'AXLE TWISTERS',
      place: spot(T0),
      intro: 'Axle twisters are humps that swap sides. They lift one wheel at a time into the air, the open diff spins it, and you stop. Low range and a locker fix that.',
      steps: [
        ...(C.low
          ? [
              {
                title: 'Low range',
                text: () => `Stop, then press ${K('low')} for <b>low range</b>. Everything is geared right down: slow, strong and easy to control.${part ? ` (It needs 4WD on first: ${K('drive')}.)` : ''}`,
                acts: () => (part && !g.phys.awd ? [btn.drive, btn.low] : [btn.low]),
                check: (t) => {
                  t.status(t.p.low ? 'LOW RANGE' : 'HIGH RANGE');
                  return t.p.low;
                },
                coach: (t) => (t.T.speed > 3 ? 'Stop first: low range only goes in when you are nearly stopped.' : null),
              },
            ]
          : []),
        {
          title: 'Lock the rear diff',
          text: () => `Press ${K('lock')} until the rear is locked (watch LOCKS on the dash: it needs <b>REAR</b> in it). A locked diff makes both back wheels turn together, even with one in the air.`,
          acts: () => [btn.lock],
          check: (t) => {
            t.status(lockName(t.p));
            return rearLocked(t.p);
          },
        },
        {
          title: 'Crawl the twisters',
          text: () => `Crawl over the humps, <b>under 12 km/h</b>. Watch for a wheel lifting right off the ground: the locked axle keeps pushing anyway. The <b>crawl gauge</b> shows it: a wheel in the air is a dashed outline.`,
          goal: ringAt(T1),
          check: (t) => {
            const pr = progAlong(t, T0, T1);
            if (pr !== null) t.progress(pr);
            const w = t.T.wheels;
            const up = w ? w.filter((x) => !x.contact).length : 0;
            if (up === 1 && t.T.ground >= 0.5 && t.s !== null && Math.abs(t.s - F.twist.s) < 60 && !t.data.flex) {
              t.data.flex = true;
              t.pop('WHEEL UP! The locker keeps you moving.');
            }
            t.status(t.data.flex ? 'FLEX ✓' : Math.round(t.kmh) + ' km/h');
            return t.dist < t.goal.r;
          },
          coach: (t) => {
            const inZone = t.s !== null && Math.abs(t.s - F.twist.s) < 55;
            if (inZone && t.kmh > 22 && !t.data.fast) {
              t.data.fast = true;
              t.fault('Too fast on the twisters');
            }
            return inZone && t.kmh > 15 ? 'Slow down! Bouncing over them unloads the tyres. Crawl it.' : null;
          },
        },
      ],
    });

    // 6. the mud bog
    const B0 = F.bog.s - 58, B1 = F.bog.s + 50;
    L.push({
      id: 'mud',
      name: 'THE MUD BOG',
      place: spot(B0),
      intro: 'Mud has almost no grip. The trick is steady momentum: pick your speed before you get there and keep the wheels turning all the way through.',
      steps: [
        {
          title: 'Get set for mud',
          text: () => `Lockers stay in for mud. Check you're in 4WD with the rear locked${C.low ? ', and come out of low range (' + K('low') + ') so you can carry some speed' : ''}.`,
          acts: () => [...(part && !g.phys.awd ? [btn.drive] : []), ...(!rearLocked(g.phys) ? [btn.lock] : []), ...(C.low && g.phys.low ? [btn.low] : [])],
          check: (t) => {
            const ok = t.p.awd && rearLocked(t.p) && !t.p.low;
            t.status((t.p.awd ? '4WD' : '2WD') + ' · ' + lockName(t.p) + (t.p.low ? ' · LOW' : ''));
            return ok;
          },
        },
        {
          title: 'Through the bog',
          text: () => `Hit the bog at a steady <b>15 to 25 km/h</b> and keep going to the far side. If you stop, rock it: a little reverse, then forward again.`,
          goal: ringAt(B1),
          check: (t) => {
            const pr = progAlong(t, B0, B1);
            if (pr !== null) t.progress(pr);
            t.status(Math.round(t.kmh) + ' km/h' + (t.T.surface === 'mud' ? ' · MUD' : ''));
            return t.dist < t.goal.r;
          },
          coach: (t, dt) => stuckCoach(t, dt, `Stuck! Rock it: ${K('brake')} to back up a metre, then gas again. Spinning flat out only digs deeper. ${K('reset')} if it won't go.`),
        },
      ],
    });

    // 7. the creek
    const W0 = F.creek.s - 50, W1 = F.creek.s + 42;
    L.push({
      id: 'creek',
      name: 'THE CREEK',
      place: spot(W0),
      intro: 'Water is the most dangerous thing you will drive through. If it gets into the air intake, the engine drowns. Go in slow and steady.',
      steps: [
        {
          title: 'Cross slowly',
          text: () => `Drive in at walking pace, <b>under 10 km/h</b>, so you push a small bow wave, and keep it steady all the way across. ${C.snorkel ? 'Your snorkel lifts the air intake up to the roof, but slow is still the rule.' : 'Your air intake is in the guard, only about 1 m up: no splashing.'}`,
          goal: ringAt(W1),
          check: (t, dt) => {
            const pr = progAlong(t, W0, W1);
            if (pr !== null) t.progress(pr);
            const wet = t.T.depth > 0.25;
            t.status(wet ? 'WATER ' + t.T.depth.toFixed(1) + ' m · ' + Math.round(t.kmh) + ' km/h' : Math.round(t.kmh) + ' km/h');
            if (wet && t.kmh > 13) t.data.over = (t.data.over || 0) + dt;
            else t.data.over = 0;
            if (t.data.over > 0.35) t.fail('TOO FAST! The bow wave went over the bonnet and into the air intake. In real life that drowns the engine. Try again, slower.');
            else if (t.T.drowned) t.fail('DROWNED! Water got into the engine. Try again: slow and steady.');
            return t.dist < t.goal.r;
          },
          coach: (t) => (t.T.depth > 0.15 && t.kmh > 9 ? 'Easy! Slow down in the water.' : null),
        },
      ],
    });

    // 8. a hill climb and the way back down
    const len = (RIDGE_H + 2) / Math.tan((green.deg * Math.PI) / 180);
    const zTop = RIDGE_TOP - 18;
    const zFoot = zTop + len + 26;
    const top = { x: green.x, z: zTop - 10, r: 7 };
    const foot = { x: green.x, z: zFoot + 6, r: 7 };
    L.push({
      id: 'hill',
      name: 'HILL CLIMB',
      place: { x: green.x, z: zFoot + 16, yaw: Math.PI / 2 },
      intro: 'Going up: low range, 4WD, straight up and steady. Coming down: let the engine hold you back, and never cross the slope side on.',
      steps: [
        {
          title: 'Set up for the climb',
          text: () => `${C.low ? `Low range (${K('low')}) and ` : ''}4WD on${part ? ` (${K('drive')})` : ''}, then point straight up the hill.`,
          acts: () => [...(!g.phys.awd ? [btn.drive] : []), ...(C.low && !g.phys.low ? [btn.low] : [])],
          check: (t) => {
            t.status((t.p.awd ? '4WD' : '2WD') + (C.low ? (t.p.low ? ' · LOW' : ' · HIGH') : ''));
            return t.p.awd && (t.p.low || !C.low);
          },
        },
        {
          title: 'Climb the Green line',
          text: () => `Drive straight up to the ring on top. <b>Steady throttle</b>: too slow and it stalls on the slope, too fast and it bounces off the bumps.`,
          goal: top,
          check: (t) => {
            t.progress((foot.z - t.p.pz) / (foot.z - top.z));
            t.status('Slope ' + Math.round((t.T.pitch * 180) / Math.PI) + '°');
            return t.dist < t.goal.r;
          },
          coach: (t) => {
            if (Math.abs(t.T.roll) > 0.32) return 'Straighten up! Side on to a slope is how 4WDs roll over.';
            if (t.T.u < -0.6 && t.T.pitch > 0.12) {
              if (!t.data.slid) t.fault('Rolled back on the climb');
              t.data.slid = true;
              return 'Lost it? Brake, let it roll back down straight, then try again with a little more speed.';
            }
            return null;
          },
        },
        {
          title: 'Turn round on top',
          text: () => 'Made it! Turn round on the flat top and come back to the ring at the head of the track, so you start down it <b>pointing straight down</b> the hill.',
          goal: { x: green.x, z: zTop + 4, r: 5 },
          check: (t) => t.dist < t.goal.r,
          coach: (t) => (Math.abs(t.T.roll) > 0.32 ? 'Careful: turn round on the flat, not on the slope.' : null),
        },
        {
          title: 'Back down slowly',
          text: () => `Come down the track, nose straight down. ${C.low ? 'Stay in low range so the engine holds you back. ' : ''}Brake gently and keep it <b>under 20 km/h</b>.`,
          goal: foot,
          check: (t) => {
            t.progress((t.p.pz - top.z) / (foot.z - top.z));
            t.status(Math.round(t.kmh) + ' km/h');
            return t.dist < t.goal.r;
          },
          coach: (t, dt) => {
            const down = t.T.pitch < -0.1;
            t.data.over = down && t.kmh > 28 ? (t.data.over || 0) + dt : 0;
            if (t.data.over > 0.8 && !t.data.fast) {
              t.data.fast = true;
              t.fault('Too fast coming down');
            }
            if (down && t.kmh > 22) return `Too fast! Brake gently${mob ? '' : `, or drop a gear (${K('down')})`}. Locked wheels slide.`;
            if (Math.abs(t.T.roll) > 0.32) return 'Straighten up: point it straight down the hill.';
            return null;
          },
        },
      ],
    });

    // 9. home: back to road mode and park
    L.push({
      id: 'home',
      name: 'HOME AGAIN',
      place: park,
      intro: 'Back on the bitumen. Undo everything you did for the dirt, or your 4WD will drive badly on the road.',
      steps: [
        {
          title: 'Pump the tyres up',
          text: () => `Soft tyres on the road get hot and make the steering lazy. Pump them back up to <b>${stock} psi</b>${g.input.usingGamepad ? ' (' + K('act') + ')' : ''}.`,
          acts: () => [air(stock, 4)],
          check: (t) => {
            const psi = Math.round(t.p.psi);
            t.status('TYRES ' + psi + ' psi');
            t.progress((psi - 16) / Math.max(1, stock - 16));
            return psi >= stock - 1;
          },
        },
        {
          title: 'Road mode',
          text: () => `Unlock the diffs (${K('lock')} until it says OPEN)${C.low ? ` and come out of low range (${K('low')})` : ''}${part ? `, and back to 2WD (${K('drive')})` : ''}. Locked diffs scrub the tyres and fight the steering on hard ground.`,
          acts: () => [...(g.phys.lock ? [btn.lock] : []), ...(g.phys.low ? [btn.low] : []), ...(part && g.phys.awd ? [btn.drive] : [])],
          check: (t) => {
            t.status(lockName(t.p) + (t.p.low ? ' · LOW' : '') + (part ? (t.p.awd ? ' · 4WD' : ' · 2WD') : ''));
            return t.p.lock === 0 && !t.p.low && (!part || !t.p.awd);
          },
        },
        {
          title: 'Park it',
          text: () => 'Last one: park in the ring and stop.',
          goal: { x: CAR_PARK.x - 14, z: CAR_PARK.z + 9, r: 3.4, stop: true },
          check: (t, dt) => stopIn(t, t.goal, dt),
        },
      ],
    });
    return L;
  }

  // ---------------------------------------------------------- running
  canRun() {
    const g = this.g;
    return !!(g.coastScene && g.isCar && g.spec.car && !g.isBike);
  }

  start(from) {
    const g = this.g;
    if (!this.canRun()) return false;
    this.hideOffer();
    if (g.walker) g.endWalk();
    this.L = this.build();
    this.carId = g.spec.id;
    let li = from;
    if (li === undefined) li = Math.max(0, Math.min(this.L.length - 1, this.saved()));
    this.resumed = li > 0;
    this.on = true;
    this.skips = 0;
    this.faults = this.L.map(() => []);
    this.skipped = this.L.map(() => 0);
    this.t0 = performance.now();
    this.ui.card.hidden = false;
    this.ui.card.classList.remove('end');
    this.lesson(li, true);
    return true;
  }

  // (quit: the lesson you were on is kept for next time)
  stop(byUser) {
    if (!this.on) return;
    this.on = false;
    this.ui.card.hidden = true;
    this.fade.classList.remove('on');
    this.beacon.set(null);
    this.guide.visible = false;
    this.mark = null;
    this.setHl(null);
    this.showGb(false);
    this.dropTrailer();
    this.g.schoolChanged();
    if (byUser) this.g.showHint(`${this.cfg.nice} paused. Pick it up again from the garage: <b>${this.cfg.name}</b>.`, 3.5);
  }

  // (quick: no fade to wait for, the screen's already covered or it's the start)
  lesson(i, quick) {
    this.li = i;
    this.si = 0;
    this.g.storeSet(this.cfg.save, String(i));
    const Ls = this.L[i];
    this.phase = 'move';
    this.phaseT = quick ? 0.35 : 0;
    this.fade.classList.add('on');
    this.setHl(null);
    this.pending = () => {
      this.dropTrailer();
      this.g.teleport({ x: Ls.place.x, z: Ls.place.z, yaw: Ls.place.yaw });
      if (Ls.setup) {
        Ls.setup();
        this.ownTrailer = !!this.g.trailer;
      }
      this.phase = 'intro';
      this.phaseT = 0;
      this.fade.classList.remove('on');
      this.renderIntro();
    };
  }

  step(i) {
    this.si = i;
    this.phase = 'step';
    this.phaseT = 0;
    this.stepT = 0;
    this.readT = 0;
    this.data = {};
    this.coachT = 0;
    // (a skipped step's coach line doesn't carry over)
    this.setCoach(null);
    this.popT = 0;
    this.prog = null;
    this._status = '';
    this.cur = this.L[this.li].steps[i];
    this.goal = this.cur.goal || null;
    if (this.goal) this.beacon.set(this.goal, this.groundY(this.goal.x, this.goal.z));
    else this.beacon.set(null);
    this.mark = this.goal ? { x: this.goal.x, z: this.goal.z, c: '#ffb21f', label: 'GO' } : null;
    this.guideYaw = null;
    if (this.cur.start) this.cur.start(this);
    this.setHl(this.cur.hl || null);
    this.renderStep();
  }

  // the trailer lesson's trailer goes when the lesson's over
  dropTrailer() {
    if (!this.ownTrailer) return;
    this.ownTrailer = false;
    if (this.g.trailer) this.g.dropTrailer();
  }

  groundY(x, z) {
    return this.g.coastScene.land.heightAt(x, z);
  }

  next() {
    const Ls = this.L[this.li];
    if (this.si + 1 < Ls.steps.length) return this.step(this.si + 1);
    // the lesson's done
    this.g.audio.chime && this.g.audio.chime('lesson');
    this.g.banner(this.faults[this.li].length || this.skipped[this.li] ? 'LESSON DONE' : 'CLEAN!', 1.4);
    if (this.li + 1 < this.L.length) {
      this.phase = 'between';
      this.phaseT = 0;
      this.beacon.set(null);
      this.mark = null;
      this.renderBetween();
    } else this.finish();
  }

  skip() {
    if (!this.on || this.phase !== 'step') return;
    this.setHl(null);
    this.skips++;
    this.skipped[this.li]++;
    if (this.cur.onSkip) this.cur.onSkip(this);
    this.next();
  }

  // the trailer lesson's trailer is out (Tab doesn't launch the boat off it)
  get trailerOut() {
    return this.on && this.ownTrailer && !!this.g.trailer;
  }

  // the step's main button (the gamepad's ▲ presses it)
  padAct() {
    if (!this.on || this.phase !== 'step' || !this.cur.acts) return;
    const a = this.cur.acts().find((x) => x.main);
    if (a) a.fn();
  }

  // ---- what a step can call
  status(s) {
    this._status = s;
  }
  progress(v) {
    this.prog = Math.max(0, Math.min(1, v));
  }
  fault(why) {
    const f = this.faults[this.li];
    if (!f.includes(why)) f.push(why);
  }
  // (a big moment: shown on the card for a few seconds)
  pop(text) {
    this.popText = text;
    this.popT = 3;
    this.g.audio.chime && this.g.audio.chime('step');
  }
  // the step went wrong: say why, and back to the start of the lesson
  fail(why) {
    if (this.phase !== 'step') return;
    this.fault('Had to retry');
    this.phase = 'fail';
    this.phaseT = 0;
    this.failText = why;
    this.g.audio.chime && this.g.audio.chime('fail');
    this.ui.card.classList.remove('ok');
    this.ui.card.classList.add('bad');
    this.setCoach(why, true);
  }

  finish() {
    const g = this.g;
    this.phase = 'end';
    this.on = false;
    this.beacon.set(null);
    this.guide.visible = false;
    this.mark = null;
    g.storeSet(this.cfg.save, '0');
    this.setHl(null);
    this.showGb(false);
    const first = g.career.complete(this.cfg.id);
    let pay = 0;
    if (first) {
      pay = this.skips <= 2 ? this.cfg.pay : Math.round(this.cfg.pay * 0.4);
      g.career.earn(pay, 'm');
      g.gainXp(this.cfg.xp);
      g.refreshCareerUi && g.refreshCareerUi();
    }
    g.audio.chime && g.audio.chime('lesson');
    g.toast(this.cfg.name, first ? this.cfg.passed : 'Passed again. Nice driving.', pay);
    this.renderEnd(pay, first);
    g.schoolChanged();
  }

  // the first time you drive a 4WD on the coast: offer the school
  onRide() {
    const g = this.g;
    if (g.schoolPending) {
      g.schoolPending = false;
      if (this.canRun()) return setTimeout(() => this.start(), 400);
    }
    if (this.on || !this.canRun() || g.career.done(this.cfg.id) || g.storeGet(this.cfg.offered, '')) return;
    g.storeSet(this.cfg.offered, '1');
    this.offerT = 22;
    setTimeout(() => {
      if (g.state === 'ride' && g.isCar && !g.isBike && !this.on) this.offer.hidden = false;
    }, 2500);
  }

  hideOffer() {
    this.offer.hidden = true;
  }

  // ---------------------------------------------------------- per frame
  update(dt) {
    const g = this.g;
    if (!this.offer.hidden) {
      this.offerT -= dt;
      if (this.offerT <= 0 || g.state !== 'ride' || !g.isCar || g.isBike) this.hideOffer();
    }
    if (!this.on) {
      if (this.phase === 'end' && g.state === 'ride') {
        this.endT = (this.endT || 0) + dt;
        if (this.endT > 30) this.closeEnd();
      }
      return;
    }
    const riding = g.state === 'ride';
    const Lg = this.L[this.li];
    if (!riding) {
      this.beacon.group.visible = false;
      this.guide.visible = false;
      // (the garage lesson carries on in the garage)
      if (Lg.garage && this.phase === 'step' && g.state === 'menu') this.garageTick(dt);
      else this.showGb(false);
      return;
    }
    this.showGb(false);
    // left the 4WD (a ski, a boat, another map): school's out
    if (!g.isCar || g.isBike || !g.coastScene) return this.stop(false);
    // (another 4WD picked in the garage: the lessons fit the new one)
    if (g.spec.id !== this.carId) {
      this.carId = g.spec.id;
      this.L = this.build();
      if (!this.L[this.li].garage) return this.lesson(this.li);
      // (in the garage lesson that's the point: carry on where you were)
      this.si = Math.min(this.si, this.L[this.li].steps.length - 1);
      this.cur = this.L[this.li].steps[this.si];
    }
    if (this.goal && this.phase === 'step') this.beacon.group.visible = true;
    this.beacon.update(dt);
    this.phaseT += dt;
    const p = g.phys;
    const T = p.tele;
    if (this.phase === 'move') {
      if (this.phaseT >= 0.35 && this.pending) {
        const f = this.pending;
        this.pending = null;
        f();
      }
      return;
    }
    if (this.phase === 'intro') {
      // (a moment to read it; the gas starts you off early)
      const go = this.phaseT > 4.5 || (this.phaseT > 1.2 && p.ctrl.throttle > 0.3);
      this.ui.bar.style.width = Math.min(100, (this.phaseT / 4.5) * 100) + '%';
      if (go) this.step(0);
      return;
    }
    if (this.phase === 'done') {
      if (this.phaseT > 1.0) {
        this.ui.card.classList.remove('ok');
        this.next();
      }
      return;
    }
    if (this.phase === 'between') {
      if (this.phaseT > 1.8) this.lesson(this.li + 1);
      return;
    }
    if (this.phase === 'fail') {
      if (this.phaseT > 3) {
        this.ui.card.classList.remove('bad');
        const Ls = this.L[this.li];
        g.teleport({ x: Ls.place.x, z: Ls.place.z, yaw: Ls.place.yaw });
        this.step(this.si);
      }
      return;
    }
    // --- a step
    this.stepT += dt;
    this.readT += dt;
    if (g.mobile) this.ui.card.classList.toggle('brief', this.readT > Math.min(14, 4 + this.ui.text.textContent.length / 20));
    const walking = !!g.walker;
    const px = walking ? g.walker.pos.x : p.px, pz = walking ? g.walker.pos.z : p.pz;
    this.p = p;
    this.T = T;
    this.kmh = T.speed * KMH;
    const goal = this.goal;
    this.dist = goal ? (this.cur.dist ? this.cur.dist(this) : Math.hypot(goal.x - px, goal.z - pz)) : 0;
    const q = g.coastScene.land.nearestTrack(px, pz, 30, this._q || (this._q = {}));
    this.s = q && q.t === g.coastScene.land.loop ? q.s : null;
    let done = false;
    if (!walking) {
      done = this.cur.check(this, dt) === true;
      if (this.phase !== 'step') return; // (it failed)
      // the coach: the step's own advice first, then the arrow's
      let say = this.cur.coach ? this.cur.coach(this, dt) : null;
      // (stopped with the gas on for a while: how to get going again)
      if (goal) {
        const p0 = this.p;
        if (p0.ctrl.throttle + p0.ctrl.brake > 0.5 && T.speed < 0.8) this.data.gstuck = (this.data.gstuck || 0) + dt;
        else this.data.gstuck = Math.max(0, (this.data.gstuck || 0) - dt * 2);
        if (!say && this.data.gstuck > 3) say = `Stuck? Back up a little and try another line, rock it back and forth, or ${this.K('reset')}.`;
      }
      if (!say && goal && this.dist > 16 && !this.cur.back) {
        const rel = this.relAngle(px, pz, goal);
        if (Math.abs(rel) > 2.0 && T.speed < 8) say = 'The marker is behind you: turn around and follow the arrow.';
      }
      if (say) this.setCoach(say);
      else if (this.coachT > 0) {
        this.coachT -= dt;
        if (this.coachT <= 0) this.setCoach(null);
      }
    } else this.setCoach(`You're on foot: get back in (${g.mobile ? 'the <b>IN</b> button' : '<kbd>O</kbd>'}) to carry on.`);
    if (this.popT > 0) {
      this.popT -= dt;
      if (this.popT <= 0) this.popText = null;
    }
    this.renderLive(px, pz);
    this.steerGuide(dt, !walking && goal && this.dist > 12);
    // (a moment to read each step before it can tick)
    if (done && this.stepT > 0.8) {
      this.phase = 'done';
      this.phaseT = 0;
      this.g.audio.chime && this.g.audio.chime('step');
      this.ui.card.classList.add('ok');
      this.setCoach(null);
      this.beacon.set(null);
      this.guide.visible = false;
      this.renderTick();
    }
  }

  // a garage lesson step, while the garage is open
  garageTick(dt) {
    this.stepT += dt;
    this._status = '';
    const done = this.cur.check(this, dt) === true;
    this.showGb(true);
    if (done && this.stepT > 0.4) {
      this.g.audio.chime && this.g.audio.chime('step');
      this.gb.el.classList.remove('ok');
      void this.gb.el.offsetWidth;
      this.gb.el.classList.add('ok');
      this.setHl(null);
      this.next();
    }
  }

  // the marker's direction from the 4WD's nose (+ = to the right)
  relAngle(px, pz, goal) {
    const p = this.g.phys;
    const dx = goal.x - px, dz = goal.z - pz;
    const fwd = dx * p.fhx + dz * p.fhz;
    const right = dx * -p.fhz + dz * p.fhx;
    return Math.atan2(right, fwd);
  }

  steerGuide(dt, show) {
    const g = this.g;
    const gd = this.guide;
    gd.visible = !!show;
    if (!show) {
      this.guideYaw = null;
      return;
    }
    const p = g.phys;
    const at = this._at || (this._at = new THREE.Vector3());
    if (g.camMode === 4) {
      const c = g.camera.position;
      at.set(c.x + p.fhx * 7, c.y - 0.45, c.z + p.fhz * 7);
    } else at.set(p.px + p.fhx * 3.4, p.py + 2.6, p.pz + p.fhz * 3.4);
    const want = Math.atan2(this.goal.x - at.x, this.goal.z - at.z);
    if (this.guideYaw === null) this.guideYaw = want;
    this.guideYaw += wrapPi(want - this.guideYaw) * Math.min(1, dt * 8);
    gd.position.copy(at);
    gd.rotation.set(0, this.guideYaw, 0);
  }

  // ---------------------------------------------------------- render
  setCoach(html, hard) {
    const c = this.ui.coach;
    if (!html) {
      if (!c.hidden) c.hidden = true;
      this._coach = null;
      return;
    }
    this.coachT = hard ? 3 : 2;
    if (this._coach === html) return;
    this._coach = html;
    c.innerHTML = html;
    c.hidden = false;
    c.classList.toggle('hard', !!hard);
  }

  renderHead() {
    const u = this.ui;
    const Ls = this.L[this.li];
    u.lesson.textContent = `LESSON ${this.li + 1}/${this.L.length} · ${Ls.name}`;
    u.pips.textContent = '';
    for (let i = 0; i < this.L.length; i++) {
      const d = el('i');
      if (i < this.li) d.className = 'done';
      else if (i === this.li) d.className = 'on';
      u.pips.appendChild(d);
    }
  }

  renderIntro() {
    const u = this.ui;
    const Ls = this.L[this.li];
    this.renderHead();
    u.card.classList.add('intro');
    u.card.classList.remove('ok', 'bad', 'between', 'brief');
    u.num.textContent = this.li + 1;
    u.title.textContent = Ls.name;
    u.text.innerHTML = Ls.intro;
    u.live.hidden = true;
    u.barWrap.hidden = false;
    u.bar.style.width = '0%';
    this.setCoach(null);
    this.renderActs([]);
    if (this.li > 0 && this.resumed) {
      this.resumed = false;
      this.renderActs([{ label: 'START FROM LESSON 1', fn: () => this.lesson(0), always: true }]);
    }
    u.skip.hidden = true;
    u.reset.hidden = true;
    u.keys.innerHTML = this.g.mobile ? '' : `Press ${this.K('gas')} when you're ready`;
  }

  renderStep() {
    const u = this.ui;
    const Ls = this.L[this.li];
    this.renderHead();
    u.card.classList.remove('intro', 'ok', 'bad', 'between', 'brief');
    u.num.textContent = this.si + 1 + '/' + Ls.steps.length;
    u.title.textContent = this.cur.title;
    u.text.innerHTML = this.cur.text();
    u.live.hidden = false;
    u.barWrap.hidden = true;
    u.bar.style.width = '0%';
    u.skip.hidden = false;
    u.reset.hidden = !this.cur.goal;
    u.keys.innerHTML = '';
    this._live = {};
    this.renderActs(this.cur.acts ? this.cur.acts() : []);
  }

  renderActs(list) {
    const u = this.ui;
    const show = list.filter((a) => a.main || a.always || !a.touch || this.g.mobile);
    const key = show.map((a) => a.label).join('|');
    if (key === this._acts) return;
    this._acts = key;
    u.acts.textContent = '';
    for (const a of show) {
      const b = el('button', a.main ? 'tut-act main' : 'tut-act');
      b.type = 'button';
      b.textContent = a.label;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        a.fn();
        this.g.canvas.focus?.();
      });
      u.acts.appendChild(b);
    }
    u.acts.hidden = !show.length;
  }

  renderLive(px, pz) {
    const u = this.ui;
    const c = this._live || (this._live = {});
    const goal = this.goal;
    const showDir = !!goal;
    if (c.dir !== showDir) {
      c.dir = showDir;
      u.dir.hidden = !showDir;
      u.dist.hidden = !showDir;
    }
    if (goal) {
      const rel = this.relAngle(px, pz, goal);
      u.dir.style.transform = `rotate(${rel.toFixed(2)}rad)`;
      const d = Math.max(0, Math.round(this.dist - goal.r));
      const txt = d < 1 ? 'HERE' : d + ' m';
      if (c.dist !== txt) u.dist.textContent = c.dist = txt;
    }
    const st = this.popText || this._status || '';
    if (c.st !== st) {
      u.status.textContent = c.st = st;
      u.status.classList.toggle('pop', !!this.popText);
    }
    const hasBar = this.prog !== null;
    if (c.bar !== hasBar) u.barWrap.hidden = !(c.bar = hasBar);
    if (hasBar) u.bar.style.width = (this.prog * 100).toFixed(1) + '%';
    // the buttons can change with the 4WD's state (lock, low, 4WD)
    if (this.cur.acts && (this._actsT = (this._actsT || 0) + 1) % 10 === 0) this.renderActs(this.cur.acts());
  }

  renderTick() {
    const u = this.ui;
    u.status.textContent = this._live.st = 'DONE';
    u.status.classList.remove('pop');
    if (this.prog !== null) u.bar.style.width = '100%';
  }

  renderBetween() {
    const u = this.ui;
    const nxt = this.L[this.li + 1];
    u.card.classList.add('between');
    u.card.classList.remove('ok', 'brief');
    const f = this.faults[this.li];
    u.title.textContent = f.length || this.skipped[this.li] ? 'Lesson done' : 'Clean lesson!';
    u.text.innerHTML = (f.length ? 'Work on: ' + f.join(', ').toLowerCase() + '. ' : '') + `Next up: <b>${nxt.name.toLowerCase()}</b>.`;
    u.live.hidden = true;
    u.barWrap.hidden = true;
    u.skip.hidden = true;
    u.reset.hidden = true;
    this.renderActs([]);
    this.setCoach(null);
  }

  renderEnd(pay, first) {
    const u = this.ui;
    const g = this.g;
    u.card.hidden = false;
    u.card.classList.remove('intro', 'ok', 'bad', 'between', 'brief');
    u.card.classList.add('end');
    u.lesson.textContent = `ALL ${this.L.length} LESSONS DONE`;
    u.pips.textContent = '';
    for (let i = 0; i < this.L.length; i++) u.pips.appendChild(el('i', 'done'));
    u.num.textContent = '✓';
    u.title.textContent = this.cfg.cert;
    const extra = this.endExtras();
    const mins = Math.max(1, Math.round((performance.now() - this.t0) / 60000));
    const rows = this.L.map((Ls, i) => {
      const clean = !this.faults[i].length && !this.skipped[i];
      return `<li class="${clean ? 'clean' : ''}"><span>${Ls.name}</span><b>${clean ? 'CLEAN' : this.skipped[i] ? 'SKIPPED' : 'DONE'}</b></li>`;
    }).join('');
    const nClean = this.L.filter((_, i) => !this.faults[i].length && !this.skipped[i]).length;
    u.text.innerHTML = `<ol class="tut-score">${rows}</ol><span class="tut-sum">${nClean} of ${this.L.length} clean · about ${mins} min${first ? ` · <b>+$${pay.toLocaleString()}</b> and ${this.cfg.xp} XP` : ''}</span>${first && this.skips > 2 ? '<span class="tut-sum">(Skipping more than 2 steps pays less.)</span>' : ''}<span class="tut-sum">${extra.more}</span>`;
    u.live.hidden = true;
    u.barWrap.hidden = true;
    u.skip.hidden = true;
    u.reset.hidden = true;
    this.setCoach(null);
    this.endT = 0;
    const acts = [...extra.acts, { label: 'DONE', always: true, main: true, fn: () => this.closeEnd() }];
    this._acts = null;
    this.renderActs(acts);
  }

  closeEnd() {
    if (this.phase !== 'end') return;
    this.phase = null;
    this.ui.card.hidden = true;
    this.ui.card.classList.remove('end');
  }

  // air in or out: a hiss
  hiss(out) {
    const a = this.g.audio;
    if (a && a.ready && !a.silent && a.oneShotNoise) a.oneShotNoise(a.ctx.currentTime, out ? 5200 : 3600, 0.12, 0.45);
  }
}
