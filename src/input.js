// Keyboard, gamepad and touch input folded into one control state.

import { clamp, damp } from './util.js';

// Standard gamepad mapping (Xbox layout)
export const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

export class Input {
  constructor(touchRoot) {
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered this frame
    this.state = { throttle: 0, brake: 0, steer: 0, lean: 0, trimCmd: 0, trick: 0, boost: 0, handbrake: 0 };
    this.steerSmooth = 0;
    this.touch = { active: false, steer: 0, fwd: 0, throttle: 0, brake: 0, lean: 0, trim: 0, rbrake: 0, boost: 0 };
    // on a dirt bike the keys mean something else: Space is the back
    // brake, Shift leans back and X leans forward (the game sets this)
    this.bike = false;
    this.foot = false; // on foot: the touch stick walks you any way you push it
    this.haptics = true; // (the phone's buzz, off in the settings)
    this.usingGamepad = false;
    this.enabled = true;
    this._padPrev = [];
    this.padPressed = new Set(); // gamepad buttons pressed this frame (100+ = stick flick)
    this.padLook = false; // X held: look behind
    this.camStick = { x: 0, y: 0 };
    this.padIndex = -1;
    this.padBlocked = false;
    this.onPadChange = null;
    this.away = null; // () => reading the page under the game: the keys scroll it
    this._rumbleT = 0;
    this._impactUntil = 0;
    addEventListener('gamepadconnected', (e) => {
      if (e.gamepad && e.gamepad.mapping === 'standard') this.padIndex = e.gamepad.index;
      if (this.onPadConnect) this.onPadConnect(e.gamepad);
    });

    addEventListener('keydown', (e) => {
      if (e.code === 'Tab' && this.grabTab) e.preventDefault();
      if (e.repeat) return;
      if (this.usingGamepad) {
        this.usingGamepad = false;
        if (this.onPadChange) this.onPadChange(false);
      }
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (this.away && this.away()) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    if (touchRoot) this.setupTouch(touchRoot);
  }

  // The touch controls. Your left thumb steers from wherever it lands on the
  // left of the screen: the stick comes to it. The pedals and buttons take a
  // near miss too, your thumb can roll from GAS to BRAKE without lifting, or
  // from GAS up onto SLIDE to hold both (a powerslide with one thumb), and
  // the ones that stand in for a key (LOW, HITCH, RECOVER...) go when you let
  // go, so sliding off one calls it off.
  setupTouch(root) {
    const T = this.touch;
    const app = root.parentElement;
    const zone = document.getElementById('steerZone');
    const map = document.getElementById('minimap');
    const canvas = document.getElementById('gl');
    const stick = root.querySelector('[data-stick]');
    const knob = root.querySelector('[data-knob]');
    const all = [...root.querySelectorAll('[data-btn], [data-key]')];
    const shown = () => !root.hidden && !document.getElementById('chat').classList.contains('open');

    // ---- the stick
    const TRAVEL = 56; // how far your thumb goes for full lock (px)
    const DEAD = 0.07;
    const st = { id: null, ox: 0, oy: 0, x0: 0, y0: 0, t0: 0, moved: false, lock: 0 };
    const setStick = (x, y) => {
      if (Math.hypot(x - st.x0, y - st.y0) > 8) st.moved = true;
      // (past full lock the stick comes along, so turning back is instant)
      const over = TRAVEL * 1.2;
      st.ox = clamp(st.ox, x - over, x + over);
      if (this.foot) st.oy = clamp(st.oy, y - over, y + over);
      let dx = (x - st.ox) / TRAVEL;
      let dy = this.foot ? (st.oy - y) / TRAVEL : 0;
      const m = Math.hypot(dx, dy);
      if (m > 1) {
        dx /= m;
        dy /= m;
      }
      const m1 = Math.min(1, m);
      // (small moves are gentler than big ones: easy to hold a line)
      const k = m1 < DEAD ? 0 : Math.pow((m1 - DEAD) / (1 - DEAD), 1.2) / m1;
      T.steer = clamp(dx * k, -1, 1);
      T.fwd = clamp(dy * k, -1, 1);
      const lock = Math.abs(T.steer) > 0.985 ? Math.sign(T.steer) : 0;
      if (lock !== st.lock) {
        st.lock = lock;
        if (lock && !this.foot) this.buzz(6);
      }
      stick.style.transform = `translate(${st.ox - st.rx}px, ${(this.foot ? st.oy : st.y0) - st.ry}px)`;
      knob.style.transform = `translate(${dx * 34}px, ${-dy * 34}px)`;
    };
    const stickDown = (e) => {
      if (st.id !== null) return false;
      stick.style.transform = '';
      const r = stick.getBoundingClientRect();
      if (!(r.width > 0)) return false;
      st.rx = r.left + r.width / 2;
      st.ry = r.top + r.height / 2;
      st.id = e.pointerId;
      st.ox = st.x0 = e.clientX;
      st.oy = st.y0 = e.clientY;
      st.t0 = performance.now();
      st.moved = false;
      st.lock = 0;
      T.active = true;
      stick.classList.add('on');
      setStick(e.clientX, e.clientY);
      return true;
    };
    const stickUp = () => {
      st.id = null;
      T.steer = T.fwd = 0;
      stick.classList.remove('on');
      stick.style.transform = knob.style.transform = '';
    };

    // ---- the buttons
    const holds = new Map(); // which finger is on what
    const set = (b, v) => {
      const name = b.dataset.btn;
      T.active = true;
      b.classList.toggle('on', v);
      if (!name) return;
      if (name === 'gas') T.throttle = v ? 1 : 0;
      else if (name === 'brake') T.brake = v ? 1 : 0;
      // (a 4WD's: the handbrake, the boost, and up and down a gear)
      else if (this.four && name === 'fwd') T.rbrake = v ? 1 : 0;
      else if (this.four && name === 'back') T.boost = v ? 1 : 0;
      else if (this.four && (name === 'trimUp' || name === 'trimDown')) v && this.pressed.add(name === 'trimUp' ? 'KeyE' : 'KeyQ');
      else if (name === 'back') T.lean = v ? -1 : T.lean === -1 ? 0 : T.lean;
      else if (name === 'fwd') T.lean = v ? 1 : T.lean === 1 ? 0 : T.lean;
      else if (name === 'trimUp') T.trim = v ? 1 : T.trim === 1 ? 0 : T.trim;
      else if (name === 'trimDown') T.trim = v ? -1 : T.trim === -1 ? 0 : T.trim;
      else if (name === 'trick') T.trick = v ? 1 : 0;
      else if (name === 'rbrake') T.rbrake = v ? 1 : 0;
      else if (name === 'jump' && v) this.pressed.add('Space');
    };
    const held = (b, but) => {
      for (const [id, h] of holds) if ((h.b === b || h.also === b) && id !== but) return true;
      return false;
    };
    const press = (id, b) => {
      const again = held(b, id);
      holds.set(id, { b, off: false });
      if (!again) set(b, true);
      this.buzz(b.dataset.btn === 'gas' ? 8 : 12);
    };
    const release = (id, tap) => {
      const h = holds.get(id);
      if (!h) return;
      holds.delete(id);
      if (!held(h.b)) set(h.b, false);
      if (h.also && !held(h.also)) set(h.also, false);
      if (tap && !h.off && h.b.dataset.key) {
        this.pressed.add(h.b.dataset.key);
        this.buzz(16);
      }
    };
    const gap = (b, x, y) => {
      const r = b.getBoundingClientRect();
      if (!(r.width > 0)) return 1e9;
      return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    };
    // The gas thumb rolled up onto SLIDE holds both: the gas stays on, and
    // SLIDE lets go when the thumb comes back off it. Only from the gas, and
    // only once the thumb is well inside SLIDE, so one that drifts about on
    // the gas never sets it off. (Not a 4WD's handbrake or a bike's lean,
    // which share the button.)
    const slideBtn = root.querySelector('[data-btn="fwd"]');
    const inside = (b, x, y, pad) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && x >= r.left + pad && x <= r.right - pad && y >= r.top + pad && y <= r.bottom - pad;
    };
    const roll = (id, h, x, y) => {
      if (this.four || this.bike || !slideBtn) return;
      if (!h.also) {
        if (!inside(slideBtn, x, y, 8)) return;
        h.also = slideBtn;
        if (!held(slideBtn, id)) set(slideBtn, true);
        this.buzz(12);
      } else if (gap(slideBtn, x, y) > 10) {
        h.also = null;
        if (!held(slideBtn)) set(slideBtn, false);
      }
    };
    // the button nearest a tap that landed beside them (more room round the
    // pedals than the small ones)
    const near = (x, y) => {
      let best = null, bd = 1e9;
      for (const b of all) {
        const pedal = b.dataset.btn === 'gas' || b.dataset.btn === 'brake';
        const d = gap(b, x, y);
        if (d <= (pedal ? 30 : 12) && d < bd) {
          bd = d;
          best = b;
        }
      }
      return best;
    };
    this.releaseTouch = () => {
      for (const id of [...holds.keys()]) release(id, false);
      if (st.id !== null) stickUp();
    };
    this._touchShown = shown;

    app.addEventListener('pointerdown', (e) => {
      if (!shown() || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const t = e.target;
      let b = t.closest && t.closest('[data-btn], [data-key]');
      if (!b && t === canvas) b = near(e.clientX, e.clientY);
      if (b && root.contains(b)) press(e.pointerId, b);
      // (the mini map on a phone sits where your thumb goes: a tap opens it,
      // a drag from it steers)
      else if (t === zone || (t === map && !map.classList.contains('big') && map.getBoundingClientRect().left < innerWidth * 0.45)) {
        if (!stickDown(e)) return;
      } else return;
      // (or the camera takes the drag as well)
      e.stopPropagation();
      e.preventDefault();
    }, true);
    addEventListener('pointermove', (e) => {
      if (e.pointerId === st.id) return setStick(e.clientX, e.clientY);
      const h = holds.get(e.pointerId);
      if (!h) return;
      const n = h.b.dataset.btn;
      if (n === 'gas' || n === 'brake') {
        // rolling your thumb from one pedal onto the other
        const o = root.querySelector('[data-btn="' + (n === 'gas' ? 'brake' : 'gas') + '"]');
        if (gap(o, e.clientX, e.clientY) < 1 && gap(h.b, e.clientX, e.clientY) > 1) {
          release(e.pointerId, false);
          press(e.pointerId, o);
        } else if (n === 'gas') roll(e.pointerId, h, e.clientX, e.clientY);
      } else if (h.b.dataset.key) {
        const off = gap(h.b, e.clientX, e.clientY) > 18;
        if (off !== h.off) {
          h.off = off;
          h.b.classList.toggle('on', !off);
        }
      }
    });
    const up = (e) => {
      if (e.pointerId === st.id) {
        // (steering that began on the mini map must not open it as well)
        if (st.moved || performance.now() - st.t0 > 300) this._noClick = performance.now() + 60;
        stickUp();
      }
      release(e.pointerId, e.type === 'pointerup');
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('blur', this.releaseTouch);
    document.addEventListener('visibilitychange', () => document.hidden && this.releaseTouch());
    addEventListener('click', (e) => {
      if (performance.now() < (this._noClick || 0) && e.target === map) {
        e.stopPropagation();
        e.preventDefault();
      } else if (e.isTrusted && T.active && e.target.closest && e.target.closest('button, a, [role="option"]')) this.buzz(8);
    }, true);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    if (zone) zone.addEventListener('contextmenu', (e) => e.preventDefault());
    // (iPhones zoom in on a double tap, and that is what two quick jabs at a
    // pedal look like)
    root.addEventListener('touchstart', (e) => e.cancelable && e.preventDefault(), { passive: false });
    if (zone) zone.addEventListener('touchstart', (e) => e.cancelable && e.preventDefault(), { passive: false });
  }

  // a short buzz of the phone (Android; iPhones don't let websites do it)
  buzz(ms) {
    if (this.haptics === false || this.usingGamepad || !navigator.vibrate) return;
    const now = performance.now();
    if (now < (this._buzzAt || 0)) return;
    this._buzzAt = now + ms + 30;
    try {
      navigator.vibrate(Math.round(ms));
    } catch {
      /* not allowed here */
    }
  }

  was(code) {
    return this.pressed.has(code);
  }

  // gamepad button (PAD.*) pressed this frame; D-pad also answers to stick flicks
  padWas(i) {
    return this.padPressed.has(i) || (i >= PAD.UP && i <= PAD.RIGHT && this.padPressed.has(100 + i));
  }

  readPad() {
    let pads;
    try {
      pads = navigator.getGamepads ? navigator.getGamepads() : [];
    } catch {
      // a frame that is not allowed to use gamepads
      this.padBlocked = true;
      return null;
    }
    let pad = this.padIndex >= 0 ? pads[this.padIndex] : null;
    if (!pad || !pad.connected) {
      pad = null;
      for (const p of pads) {
        if (p && p.connected && p.axes.length >= 2 && (!pad || p.mapping === 'standard')) pad = p;
      }
      if (pad) this.padIndex = pad.index;
    }
    this.pad = pad;
    return pad;
  }

  // dual-motor rumble; quietly does nothing where unsupported
  rumble(strong, weak, ms, impact = true) {
    const pad = this.pad;
    // (riding with your thumbs: the phone itself buzzes for the hits)
    if (!this.usingGamepad && impact && this.touch.active) return this.buzz(clamp(ms * (0.12 + 0.3 * strong), 12, 90));
    const act = pad && pad.vibrationActuator;
    if (!act || !this.usingGamepad) return;
    if (impact) this._impactUntil = performance.now() + ms;
    try {
      const r = act.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) });
      if (r && r.catch) r.catch(() => {});
    } catch {
      /* not supported */
    }
  }

  // a light continuous buzz that follows the engine; impacts take priority
  rumbleEngine(level, dt) {
    this._rumbleT -= dt;
    if (this._rumbleT > 0 || performance.now() < this._impactUntil) return;
    this._rumbleT = 0.1;
    if (level < 0.02) return;
    this.rumble(level * 0.1, level * 0.3, 140, false);
  }

  endFrame() {
    this.pressed.clear();
  }

  // speedN: 0..1 of top speed, used to slow the keyboard steering ramp
  update(dt, speedN = 0) {
    const k = this.keys;
    const s = this.state;
    const T = this.touch;
    // (the controls went away under your thumbs: a menu opened)
    if (T.active && this._touchShown && !this._touchShown()) this.releaseTouch();
    const down = (...c) => c.some((x) => k.has(x));

    let throttle = down('KeyW', 'ArrowUp') ? 1 : 0;
    let brake = down('KeyS', 'ArrowDown') ? 1 : 0;
    let steerT = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0);
    let lean = (down('ShiftLeft', 'ShiftRight') ? 1 : 0) - (down('Space') ? 1 : 0);
    let trim = (down('KeyE', 'PageUp') ? 1 : 0) - (down('KeyQ', 'PageDown') ? 1 : 0);
    let trick = down('KeyX') ? 1 : 0;
    // (in a 4WD: Shift is the boost, Space the handbrake)
    let boost = down('ShiftLeft', 'ShiftRight') ? 1 : 0;
    let handbrake = down('Space') ? 1 : 0;
    // (on a bike: Shift back for wheelies and big jumps' faces, X forward
    // to keep the front down; Space the back brake; no boost, no tricks)
    if (this.bike) {
      lean = (down('KeyX') ? 1 : 0) - (down('ShiftLeft', 'ShiftRight') ? 1 : 0);
      trick = boost = 0;
    }
    let analog = false;
    // on foot: which way to walk (x right, y forward), straight from the keys
    // or the left stick, and whether to run
    let walkX = steerT, walkY = throttle - brake, walkRun = boost > 0;

    // ---- Xbox / standard-mapping gamepad ---------------------------------
    // RT gas, LT brake/reverse, left stick steer (and lean), A slide,
    // B pull back, LB/RB trim, X look behind (hold), Y camera, right stick
    // looks around, View anti-lag, Menu garage, D-pad shortcuts.
    this.padPressed.clear();
    this.padLook = false;
    this.camStick.x = this.camStick.y = 0;
    const pad = this.readPad();
    if (pad) {
      const P = PAD;
      const b = (i) => (pad.buttons[i] ? pad.buttons[i].value : 0);
      const down = (i) => b(i) > 0.5;
      // radial deadzone for the sticks, small one for the triggers
      const stick = (ix, iy, dzr = 0.14) => {
        const x = pad.axes[ix] || 0;
        const y = pad.axes[iy] || 0;
        const m = Math.hypot(x, y);
        if (m < dzr) return [0, 0];
        const k = Math.min(1, (m - dzr) / (1 - dzr)) / m;
        return [x * k, y * k];
      };
      const [lx, ly] = stick(0, 1);
      const [rx, ry] = stick(2, 3, 0.18);
      const rt = Math.max(0, (b(P.RT) - 0.04) / 0.96);
      const lt = Math.max(0, (b(P.LT) - 0.04) / 0.96);
      // edges
      for (let i = 0; i < pad.buttons.length && i < 17; i++) {
        const v = down(i);
        if (v && !this._padPrev[i]) this.padPressed.add(i);
        this._padPrev[i] = v;
      }
      // left-stick flicks count as D-pad presses (menus), with repeat
      const flick = (Math.abs(lx) > 0.6 || Math.abs(ly) > 0.6) ? (Math.abs(lx) > Math.abs(ly) ? (lx > 0 ? P.RIGHT : P.LEFT) : (ly > 0 ? P.DOWN : P.UP)) : -1;
      if (flick !== this._flick) {
        this._flick = flick;
        this._flickT = 0.4;
        if (flick >= 0) this.padPressed.add(100 + flick);
      } else if (flick >= 0) {
        this._flickT -= dt;
        if (this._flickT <= 0) {
          this._flickT = 0.14;
          this.padPressed.add(100 + flick);
        }
      }
      const active = Math.abs(lx) > 0 || Math.abs(rx) > 0 || rt > 0.05 || lt > 0.05 || this.padPressed.size > 0;
      if (active && !this.usingGamepad) {
        this.usingGamepad = true;
        if (this.onPadChange) this.onPadChange(true);
      }
      if (this.usingGamepad) {
        if (Math.abs(lx) > 0) {
          steerT = Math.sign(lx) * Math.pow(Math.abs(lx), 1.4);
          analog = true;
        }
        throttle = Math.max(throttle, rt);
        brake = Math.max(brake, lt);
        // A slides, B pulls back; the stick leans too (forward only nudges,
        // so it never starts a slide by accident)
        if (this.bike) {
          // (a bike: A leans back, B is the back brake, the stick leans
          // either way, all the way)
          if (down(P.A)) lean = -1;
          else if (ly > 0.3) lean = -Math.min(1, (ly - 0.3) / 0.6);
          else if (ly < -0.3) lean = Math.min(1, (-ly - 0.3) / 0.6);
          if (down(P.B)) handbrake = 1;
        } else {
          if (down(P.A)) lean = boost = 1;
          else if (down(P.B)) lean = -1;
          if (down(P.B)) handbrake = 1;
          else if (ly > 0.3) lean = -Math.min(1, (ly - 0.3) / 0.6);
          else if (ly < -0.3) lean = Math.min(1, (-ly - 0.3) / 0.6) * 0.45;
        }
        trim += (down(P.RB) ? 1 : 0) - (down(P.LB) ? 1 : 0);
        this.padLook = down(P.X);
        if (down(P.X) && !this.bike) trick = 1;
        this.camStick.x = rx;
        this.camStick.y = ry;
        if (lx || ly) {
          walkX = lx;
          walkY = -ly;
        }
        if (rt > 0.5 || down(10)) walkRun = true;
      }
    }

    if (T.active) {
      if (T.steer !== 0) {
        steerT = T.steer;
        analog = true;
      }
      throttle = Math.max(throttle, T.throttle);
      brake = Math.max(brake, T.brake);
      if (T.lean) lean = T.lean;
      // (a tinny: one thumb can't hold the gas and stand it up as well, so
      // PULL BACK and SLIDE keep the gas on)
      if (T.lean && this.bash && !(T.brake > 0)) throttle = 1;
      if (T.trim) trim = T.trim;
      if (T.trick) trick = 1;
      if (T.rbrake) handbrake = 1;
      if (T.boost) boost = 1;
      if (T.steer || T.fwd || T.throttle || T.brake) {
        walkX = T.steer;
        walkY = T.fwd || T.throttle - T.brake;
        // (the stick pushed right over: run)
        if (Math.hypot(T.steer, T.fwd) > 0.96) walkRun = true;
      }
    }

    if (!this.enabled) {
      throttle = brake = steerT = lean = trim = boost = handbrake = 0;
      walkX = walkY = 0;
      walkRun = false;
    }

    // Keys are on/off, handlebars are not: ramp toward full lock, slower at
    // speed so a tap is a nudge and a hold is a full-lock commitment.
    if (analog) {
      this.steerSmooth = damp(this.steerSmooth, steerT, 0.05, dt);
    } else {
      const rate = steerT === 0 ? 6.5 : Math.sign(steerT) !== Math.sign(this.steerSmooth) && this.steerSmooth !== 0 ? 8 : 5.2 - 1.8 * clamp(speedN, 0, 1);
      const diff = steerT - this.steerSmooth;
      this.steerSmooth += clamp(diff, -rate * dt, rate * dt);
    }
    s.steer = clamp(this.steerSmooth, -1, 1);
    // (what is being asked for right now, not ramped: for anything that
    // does its own easing)
    s.steerRaw = clamp(steerT, -1, 1);
    s.throttle = throttle;
    s.brake = brake;
    s.lean = lean;
    s.trimCmd = clamp(trim, -1, 1);
    s.trick = this.enabled ? trick : 0;
    s.boost = boost;
    s.handbrake = handbrake;
    s.walkX = walkX;
    s.walkY = walkY;
    s.walkRun = walkRun;
    return s;
  }
}
