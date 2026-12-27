// The first ride: one minute that shows a brand-new player what the game is.
// Straight onto the water: hold the gas, follow the arrow to a ramp, land
// the jump, get paid, and see what the cash is for. Three steps, hardly any
// reading, and ✕ skips it. It pays nothing of its own: the money on the card
// is what the jump itself earned.
//
// It runs once, for a save that has never ridden, on a ski or a boat. (The
// 4WDs have 4WD School and surfing has Surf School: tutorial.js, surfschool.js.)
import { Beacon, el } from './tutorial.js';
import { money } from './career.js';

const DONE = 'fr-done';
const KMH = 3.6;
const CYAN = 0x35e0ff;

export class FirstRide {
  constructor(game) {
    this.g = game;
    this.on = false;
    this.beacon = null; // (built when it first runs: most players never need it)
    const hud = document.getElementById('hud');
    const c = el('section', 'fr');
    c.id = 'firstRide';
    c.hidden = true;
    c.setAttribute('aria-live', 'polite');
    c.setAttribute('aria-label', 'Your first ride');
    c.innerHTML = `
      <div class="fr-head"><span class="fr-kick">FIRST RIDE</span><span class="fr-pips"><i></i><i></i><i></i></span><button class="fr-x" type="button" title="Skip the first ride" aria-label="Skip the first ride">✕</button></div>
      <div class="fr-main"><b class="fr-title"></b><span class="fr-live"><span class="fr-dir" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2 L21 13 H15 V22 H9 V13 H3 Z"/></svg></span><b class="fr-dist"></b></span></div>
      <p class="fr-text"></p>
      <div class="fr-acts" hidden></div>`;
    hud.appendChild(c);
    const q = (s) => c.querySelector(s);
    this.ui = { card: c, pips: [...c.querySelectorAll('.fr-pips i')], title: q('.fr-title'), live: q('.fr-live'), dir: q('.fr-dir'), dist: q('.fr-dist'), text: q('.fr-text'), acts: q('.fr-acts') };
    q('.fr-x').addEventListener('click', () => this.stop(true));
    c.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  // a save that has never ridden (or ?firstride=1, to see it again)
  wanted() {
    const g = this.g;
    if (this.force) return true;
    if (g.storeGet(DONE, '')) return false;
    const d = g.career.data;
    const fresh = d.rt < 90 && d.owned.length === 1 && !d.stats.races && !Object.keys(d.missions).length && d.lv === 1;
    // (anyone who has played before never sees it)
    if (!fresh) g.storeSet(DONE, '1');
    return fresh;
  }

  // RIDE was pressed: start it, if this is that first ride
  onRide() {
    const g = this.g;
    if (this.on || g.isCar || g.spec.car || (g.school && g.school.on) || g.surfSchool.want || g.afterRide) return false;
    if (!this.wanted()) return false;
    this.force = false;
    this.start();
    return true;
  }

  key(name) {
    const g = this.g;
    const pad = g.input.usingGamepad;
    if (name === 'gas') return pad ? '<span class="pb pb-RT">RT</span>' : g.mobile ? '<b>GAS</b>' : '<kbd>W</kbd>';
    if (name === 'steer') return pad ? '<span class="pb pb-LS">LS</span>' : g.mobile ? 'your <b>left thumb</b>' : '<kbd>A</kbd> <kbd>D</kbd>';
    return '';
  }

  start() {
    const g = this.g;
    this.on = true;
    this.t = 0;
    this.earned = 0;
    // (what the save had made before this ride: nothing, for a new player)
    this.e0 = g.career.data.rt < 90 ? 0 : g.career.data.earned;
    this.missed = false;
    this.ramp = null;
    if (!this.beacon) this.beacon = new Beacon(g.scene, CYAN, 0x0a8fb0);
    document.getElementById('hud').classList.add('fr-on');
    this.ui.card.hidden = false;
    this.step(0);
  }

  stop(byUser) {
    if (!this.on) return;
    const g = this.g;
    this.on = false;
    this.ui.card.hidden = true;
    document.getElementById('hud').classList.remove('fr-on');
    if (this.beacon) this.beacon.set(null);
    g.storeSet(DONE, '1');
    g.canvas.focus?.();
    if (g.earn) {
      g.earn.refresh();
      g.earn.pulse();
    }
    if (byUser && g.state === 'ride') g.showHint(g.ctlHint(), 7);
  }

  step(i) {
    const g = this.g;
    const u = this.ui;
    this.si = i;
    this.st = 0;
    this.coached = false;
    u.card.classList.remove('ok', 'paid');
    u.pips.forEach((p, k) => (p.className = k < Math.min(i, 3) ? 'done' : k === i ? 'on' : ''));
    u.acts.hidden = true;
    u.acts.textContent = '';
    u.live.hidden = true;
    if (i === 0) {
      u.title.innerHTML = 'HOLD ' + this.key('gas') + ' TO GO';
      u.text.innerHTML = g.mobile && !g.input.usingGamepad ? 'Keep your right thumb on it. No gas means no steering.' : 'Keep it held down. No gas means no steering.';
    } else if (i === 1) {
      this.ramp = this.pickRamp();
      if (this.ramp) {
        u.title.textContent = 'HIT THE RAMP';
        u.text.innerHTML = 'Follow the arrow. Steer with ' + this.key('steer') + ' and stay on the gas all the way up.';
        u.live.hidden = false;
      } else {
        u.title.textContent = 'PULL A TRICK';
        u.text.innerHTML = g.mobile && !g.input.usingGamepad ? 'Hold <b>SLIDE</b> and turn hard to throw the back out.' : g.input.usingGamepad ? 'Hold <span class="pb pb-A">A</span> and turn hard to throw the back out.' : 'Hold <kbd>Shift</kbd> and turn hard to throw the back out.';
      }
    } else if (i === 2) {
      u.card.classList.add('paid');
      const made = Math.max(this.earned, g.career.data.earned - this.e0);
      u.title.textContent = '+' + money(made) + ' ALREADY';
      u.text.innerHTML = 'Jumps, tricks, missions and races all pay. Cash buys faster skis and boats.';
      if (this.beacon) this.beacon.set(null);
    } else {
      const G = g.earn && g.earn.goal();
      u.card.classList.add('paid');
      u.pips.forEach((p) => (p.className = 'done'));
      if (G && G.left > 0) {
        u.title.textContent = 'NEXT: ' + G.spec.name;
        u.text.innerHTML = '<b>' + money(G.left) + ' to go.</b> Races, tricks and missions all pay.';
      } else if (G) {
        u.title.textContent = 'YOU CAN BUY A ' + G.spec.name;
        u.text.innerHTML = 'Your first new ride, already. Buy it in the garage, or keep earning for a faster one.';
      } else {
        u.title.textContent = 'THAT IS THE GAME';
        u.text.innerHTML = 'Races, tricks and missions all pay.';
      }
      const add = (label, fn, main) => {
        const b = el('button', 'fr-act' + (main ? ' main' : ''), label);
        b.type = 'button';
        b.addEventListener('click', fn);
        u.acts.appendChild(b);
      };
      if (G && G.left <= 0) {
        add('TO THE GARAGE', () => {
          this.stop();
          g.earn.toGarage(G.spec.id);
        }, true);
      } else {
        add('WAYS TO EARN', () => {
          this.stop();
          g.earn.open();
        }, true);
      }
      add('KEEP RIDING', () => this.stop());
      u.acts.hidden = false;
    }
  }

  // the ramp ahead that is easiest to line up for (the nearest run-up)
  pickRamp() {
    const g = this.g;
    const ramps = g.world.ramps;
    if (!ramps || !ramps.length) return null;
    const p = g.phys;
    let best = null, bs = 1e9;
    for (const r of ramps) {
      // (the foot of the ramp, and how far off its run-up line you are)
      const dx = r.x - p.px, dz = r.z - p.pz;
      const d = Math.hypot(dx, dz);
      const along = dx * r.c - dz * r.s; // metres of run-up left (negative: you're past it)
      const across = Math.abs(dx * r.s + dz * r.c);
      // (the one you're lined up with and about to hit stays; any other needs a run-up)
      const onIt = r === this.ramp && along > -2 && across < 6;
      const score = d + (onIt ? -200 : along < 30 ? 400 : 0);
      if (score < bs) {
        bs = score;
        best = r;
      }
    }
    return best;
  }

  // a trick landed (main.js: the Tricks callback). earned: { cash } or null
  onTrick(label, pts, kind, info, earned) {
    if (!this.on || kind === 'note' || !earned || !(earned.cash > 0)) return;
    if (this.si > 1) return;
    this.earned += earned.cash;
    // (any trick that pays will do: the ramp is just the easiest one to find)
    this.ui.card.classList.add('ok');
    this.g.audio.chime?.('lesson');
    this.step(2);
  }

  update(dt) {
    if (!this.on) return;
    const g = this.g;
    if (g.state !== 'ride') return;
    // (a 4WD, a board or on foot: this was for the ski)
    if (g.isCar || g.walker || (g.surf && g.surf.on)) return this.stop();
    const p = g.phys;
    const u = this.ui;
    this.t += dt;
    this.st += dt;
    if (this.beacon) this.beacon.update(dt);
    if (this.si === 0) {
      const kmh = Math.abs(p.tele.speed) * KMH;
      if (kmh > 30) {
        g.audio.chime?.('step');
        return this.step(1);
      }
      if (this.st > 12 && !this.coached) {
        this.coached = true;
        u.text.innerHTML = g.mobile && !g.input.usingGamepad ? 'Press and hold the big round <b>GAS</b> button, bottom right.' : g.input.usingGamepad ? 'Squeeze the right trigger and keep it squeezed.' : 'Press the <kbd>W</kbd> key (or the up arrow) and keep it held down.';
      }
    } else if (this.si === 1) {
      if (this.ramp) {
        // (missed it, or facing the wrong way for a while: the best ramp from here)
        if ((this.rt = (this.rt || 0) + dt) > 1.5) {
          this.rt = 0;
          const r = this.pickRamp();
          if (r && r !== this.ramp) {
            this.ramp = r;
            this.missed = true;
          }
        }
        const r = this.ramp;
        // aim at the foot of the ramp from the run-up side
        const gx = r.x - r.c * 6, gz = r.z + r.s * 6;
        this.beacon.set({ x: gx, z: gz, r: 5 }, 0.2);
        const dx = gx - p.px, dz = gz - p.pz;
        const d = Math.hypot(dx, dz);
        const rel = Math.atan2(dx * -p.fhz + dz * p.fhx, dx * p.fhx + dz * p.fhz);
        u.dir.style.transform = `rotate(${rel.toFixed(2)}rad)`;
        const txt = d < 8 ? 'GO!' : Math.round(d / 5) * 5 + ' m';
        if (this._dist !== txt) u.dist.textContent = this._dist = txt;
      }
      // (gone past it, or a while without a jump: any trick pays, so say so)
      if (!this.coached && (this.st > 45 || this.missed)) {
        this.coached = true;
        const slide = g.mobile && !g.input.usingGamepad ? 'hold <b>SLIDE</b>' : g.input.usingGamepad ? 'hold <span class="pb pb-A">A</span>' : 'hold <kbd>Shift</kbd>';
        u.text.innerHTML = this.ramp ? 'Missed it? Swing round and line up from further back. Or ' + slide + ' and turn hard: a slide pays too.' : 'Any trick will do: a jump off a wave counts too.';
      }
    } else if (this.si === 2) {
      if (this.st > 3.6) this.step(3);
    } else if (this.st > 14) this.stop();
  }
}
