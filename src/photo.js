// Photo mode: the world holds still and the camera is yours. Orbit and fly
// round your rider (or your craft), zoom, tilt, set the time of day, pick a
// filter and a pose, then take the shot and save it.
//
// Keys: drag or the arrow keys orbit, the wheel zooms in and out, W A S D
// move, Q and E go down and up (Shift for faster), Enter takes the photo,
// H hides the controls, R resets the view, Esc or P leaves.
// Controller: left stick moves, right stick orbits, the triggers go down and
// up, LB and RB zoom, A takes the photo, Y hides the controls, B leaves,
// D-pad left and right change the filter, up and down the pose.

import * as THREE from 'three';
import { clamp } from './util.js';
import { POSES } from './walker.js';
import { PAD } from './input.js';
import { phaseOfHour, hourOf, clockText } from './daycycle.js';

const FILTERS = [
  ['None', ''],
  ['Vivid', 'saturate(1.45) contrast(1.08)'],
  ['Warm', 'sepia(0.28) saturate(1.3) hue-rotate(-10deg) brightness(1.03)'],
  ['Cool', 'saturate(0.95) hue-rotate(10deg) contrast(1.06) brightness(1.02)'],
  ['Mono', 'grayscale(1) contrast(1.15)'],
  ['Noir', 'grayscale(1) contrast(1.55) brightness(0.88)'],
  ['Retro', 'sepia(0.5) saturate(1.25) contrast(1.08) brightness(0.98)'],
];
const POSE_IDS = [null, ...Object.keys(POSES)];
const MAX_SHOTS = 8;
const BARS = 0.12; // cinema bars: this much of the height, top and bottom

const html = `
<div class="ph-top"><b>PHOTO MODE</b><span class="ph-keys" id="phKeys"></span></div>
<div class="ph-panel" id="phPanel">
  <label class="ph-row"><span class="lbl">ZOOM</span><input type="range" id="phFov" min="12" max="100" step="1"></label>
  <label class="ph-row"><span class="lbl">TILT</span><input type="range" id="phRoll" min="-35" max="35" step="1"></label>
  <label class="ph-row"><span class="lbl">LIGHT</span><input type="range" id="phExp" min="-1.5" max="1.5" step="0.05"></label>
  <label class="ph-row"><span class="lbl">TIME</span><input type="range" id="phTime" min="0" max="23.75" step="0.25"><output id="phTimeV"></output></label>
  <label class="ph-row"><span class="lbl">VIGNETTE</span><input type="range" id="phVig" min="0" max="1" step="0.05"></label>
  <div class="lbl ph-sub">FILTER</div>
  <div class="ph-chips" id="phFilters"></div>
  <div id="phPoseBox"><div class="lbl ph-sub">POSE</div><div class="ph-chips" id="phPoses"></div></div>
  <div class="ph-chips ph-toggles">
    <button type="button" id="phBars">Cinema bars</button>
    <button type="button" id="phMe">Hide me</button>
    <button type="button" id="phTags">Name tags</button>
    <button type="button" id="phReset">Reset view</button>
  </div>
  <div class="lbl ph-sub" id="phGalT" hidden>YOUR PHOTOS</div>
  <div class="ph-gallery" id="phGallery"></div>
</div>
<div class="ph-bottom">
  <button type="button" class="ghost" id="phExit">EXIT</button>
  <button type="button" class="ph-shoot" id="phShoot" title="Take the photo (Enter)" aria-label="Take the photo"><i></i></button>
  <button type="button" class="ghost" id="phHide">HIDE</button>
</div>`;

export class PhotoMode {
  constructor(game) {
    this.g = game;
    this.on = false;
    // the claude.ai preview's file hand-over (null anywhere else)
    this.dl = null;
    if (window.claude && typeof window.claude.use === 'function') {
      window.claude.use('downloads').then((d) => (this.dl = d)).catch(() => {});
    }
    this.F = new THREE.Vector3(); // what the camera looks at
    this.S = new THREE.Vector3(); // you (or your craft)
    this.yaw = 0;
    this.pitch = 0.2;
    this.dist = 5;
    this.fov = 55;
    this.roll = 0;
    this.ev = 0;
    this.hour = 12;
    this.vig = 0;
    this.filter = 0;
    this.pose = 0;
    this.bars = false;
    this.hideMe = false;
    this.tags = false;
    this.uiOff = false;
    this.shots = [];
    this.viewing = -1;
    this.ptrs = new Map();
    this.build();
  }

  // ------------------------------------------------------------------ UI
  build() {
    const $ = (id) => document.getElementById(id);
    const ui = document.createElement('div');
    ui.id = 'photoUI';
    ui.hidden = true;
    ui.innerHTML = html;
    const app = document.getElementById('app') || document.body;
    app.appendChild(ui);
    this.ui = ui;
    // overlays (what the photo will look like) and the photo viewer
    const ov = document.createElement('div');
    ov.id = 'phOverlay';
    ov.hidden = true;
    ov.innerHTML = '<div class="ph-vig" id="phVigOv"></div><div class="ph-bar top" id="phBarT"></div><div class="ph-bar bot" id="phBarB"></div><div class="ph-flash" id="phFlash"></div>';
    app.appendChild(ov);
    this.ov = ov;
    const view = document.createElement('div');
    view.id = 'phView';
    view.hidden = true;
    view.innerHTML = '<img id="phImg" alt="Your photo"><div class="ph-view-btns"><button type="button" class="go small" id="phSave">SAVE</button><button type="button" class="ghost" id="phShare" hidden>SHARE</button><button type="button" class="ghost" id="phBack">BACK</button></div><p class="ph-note">If saving doesn\'t start, right-click or long-press the photo to save it.</p>';
    app.appendChild(view);
    this.view = view;
    // a small button to bring the controls back
    const show = document.createElement('button');
    show.type = 'button';
    show.id = 'phShow';
    show.className = 'icon-btn';
    show.textContent = 'SHOW';
    show.hidden = true;
    app.appendChild(show);
    this.showBtn = show;

    const fil = $('phFilters');
    FILTERS.forEach(([name], i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = name;
      b.addEventListener('click', () => this.setFilter(i));
      fil.appendChild(b);
    });
    const po = $('phPoses');
    POSE_IDS.forEach((id, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = id ? POSES[id].name : 'Relaxed';
      b.addEventListener('click', () => this.setPose(i));
      po.appendChild(b);
    });
    const slider = (id, fn) => {
      const el = $(id);
      el.addEventListener('input', () => fn(+el.value));
      // (let go of it, so the arrow keys fly the camera again)
      el.addEventListener('change', () => el.blur());
      return el;
    };
    this.el = {
      fov: slider('phFov', (v) => (this.fov = 112 - v)),
      roll: slider('phRoll', (v) => (this.roll = (v * Math.PI) / 180)),
      exp: slider('phExp', (v) => (this.ev = v)),
      time: slider('phTime', (v) => this.setHour(v)),
      vig: slider('phVig', (v) => {
        this.vig = v;
        this.syncOverlay();
      }),
      timeV: $('phTimeV'),
      keys: $('phKeys'),
      poseBox: $('phPoseBox'),
      gal: $('phGallery'),
      galT: $('phGalT'),
      img: $('phImg'),
      share: $('phShare'),
      vigOv: $('phVigOv'),
      barT: $('phBarT'),
      barB: $('phBarB'),
      flash: $('phFlash'),
    };
    $('phBars').addEventListener('click', () => {
      this.bars = !this.bars;
      this.syncUi();
    });
    $('phMe').addEventListener('click', () => {
      this.hideMe = !this.hideMe;
      this.applyMe();
      this.syncUi();
    });
    $('phTags').addEventListener('click', () => {
      this.tags = !this.tags;
      this.syncUi();
    });
    $('phReset').addEventListener('click', () => this.resetView());
    $('phExit').addEventListener('click', () => this.exit());
    $('phShoot').addEventListener('click', () => this.shoot());
    $('phHide').addEventListener('click', () => this.toggleUi());
    show.addEventListener('click', () => this.toggleUi());
    $('phSave').addEventListener('click', () => this.save());
    $('phShare').addEventListener('click', () => this.share());
    $('phBack').addEventListener('click', () => this.closeView());

    // drag to orbit (two fingers: pinch to zoom), the wheel zooms
    const cv = this.g.renderer.domElement;
    cv.addEventListener('pointerdown', (e) => {
      if (!this.on || this.viewing >= 0) return;
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.pinch = 0;
    });
    addEventListener('pointermove', (e) => {
      const p = this.ptrs.get(e.pointerId);
      if (!p || !this.on) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (this.ptrs.size >= 2) {
        const [a, b] = [...this.ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch) this.dist = clamp(this.dist * (this.pinch / Math.max(d, 1)), 0.6, 80);
        this.pinch = d;
        return;
      }
      this.yaw -= dx * 0.006;
      this.pitch = clamp(this.pitch + dy * 0.005, -0.45, 1.5);
    });
    const up = (e) => {
      this.ptrs.delete(e.pointerId);
      this.pinch = 0;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    cv.addEventListener(
      'wheel',
      (e) => {
        if (!this.on) return;
        e.preventDefault();
        this.dist = clamp(this.dist * Math.exp(e.deltaY * 0.0012), 0.6, 80);
      },
      { passive: false }
    );
  }

  syncUi() {
    const g = this.g;
    const e = this.el;
    e.fov.value = String(Math.round(112 - this.fov));
    e.roll.value = String(Math.round((this.roll * 180) / Math.PI));
    e.exp.value = String(this.ev);
    e.time.value = String(this.hour);
    e.timeV.textContent = clockText(phaseOfHour(this.hour));
    e.vig.value = String(this.vig);
    [...document.getElementById('phFilters').children].forEach((b, i) => b.classList.toggle('on', i === this.filter));
    [...document.getElementById('phPoses').children].forEach((b, i) => b.classList.toggle('on', i === this.pose));
    e.poseBox.hidden = !g.walker;
    document.getElementById('phBars').classList.toggle('on', this.bars);
    document.getElementById('phMe').classList.toggle('on', this.hideMe);
    document.getElementById('phTags').classList.toggle('on', this.tags);
    const pad = g.input.usingGamepad;
    e.keys.innerHTML = pad
      ? 'Left stick moves · right stick orbits · triggers down / up · LB RB zoom · A photo · Y hide · B exit'
      : g.mobile
        ? 'Drag to orbit · pinch to zoom'
        : 'Drag or arrows orbit · wheel zooms · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · <kbd>Q</kbd> <kbd>E</kbd> down / up · <kbd>Enter</kbd> photo · <kbd>H</kbd> hide · <kbd>Esc</kbd> exit';
    const tagsEl = document.getElementById('tags');
    if (tagsEl) tagsEl.style.visibility = this.tags ? '' : 'hidden';
    this.syncOverlay();
    this.renderGallery();
  }

  syncOverlay() {
    const e = this.el;
    e.vigOv.style.opacity = String(this.vig);
    e.barT.hidden = e.barB.hidden = !this.bars;
    this.g.renderer.domElement.style.filter = this.on ? FILTERS[this.filter][1] : '';
  }

  setFilter(i) {
    this.filter = ((i % FILTERS.length) + FILTERS.length) % FILTERS.length;
    this.syncUi();
  }

  setPose(i) {
    if (!this.g.walker) return;
    this.pose = ((i % POSE_IDS.length) + POSE_IDS.length) % POSE_IDS.length;
    this.g.walker.pose = POSE_IDS[this.pose];
    this.posing = true;
    this.syncUi();
  }

  setHour(h) {
    this.hour = h;
    const g = this.g;
    g.fixedPhase = phaseOfHour(h);
    this.tod = g.applyTime(true);
    this.el.timeV.textContent = clockText(g.fixedPhase);
  }

  toggleUi() {
    this.uiOff = !this.uiOff;
    this.ui.hidden = this.uiOff;
    this.showBtn.hidden = !this.uiOff;
  }

  applyMe() {
    const g = this.g;
    const vis = !this.hideMe;
    if (g.walker) g.walker.group.visible = vis;
    else {
      g.skiGroup.visible = vis;
      if (g.rider) g.rider.group.visible = vis && g.riderShown(g.spec);
    }
  }

  // you: the walker's chest, or the craft
  subject(out) {
    const g = this.g;
    if (g.walker) return out.copy(g.walker.group.position).setY(g.walker.group.position.y + 1.05);
    const p = g.phys;
    return out.set(p.px, p.py + (g.isCar ? 1.0 : 0.8), p.pz);
  }

  resetView() {
    const g = this.g;
    this.subject(this.S);
    this.F.copy(this.S);
    // start from where the game camera was
    const c = g.camera.position;
    const dx = c.x - this.F.x, dy = c.y - this.F.y, dz = c.z - this.F.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > 0.8 && d < 80 && g.camMode !== 4) {
      this.dist = d;
      this.yaw = Math.atan2(-dz, dx);
      this.pitch = clamp(Math.asin(dy / d), -0.3, 1.3);
    } else {
      // (first person: step back to a three-quarter view)
      const yaw = g.walker ? g.walker.yaw : g.phys.yaw;
      this.dist = g.walker ? 3.2 : 6;
      this.yaw = yaw + Math.PI * 0.8;
      this.pitch = 0.18;
    }
    this.roll = 0;
    this.fov = 55;
    this.syncUi();
  }

  // ------------------------------------------------------------ in / out
  enter() {
    const g = this.g;
    if (this.on || g.state !== 'ride' || g.wipe.on || g.watching || g.showcaseOn) return;
    if (g.race.state === 'grid' || g.race.state === 'run') return g.showHint('Photo mode is off during a race.', 2);
    this.on = true;
    this.saved = { phase: g.fixedPhase, fov: g.camera.fov, near: g.camera.near };
    this.hour = Math.round(hourOf(g.dayPhase()) * 4) / 4;
    this.tod = g._tod;
    this.ev = 0;
    this.vig = 0;
    this.filter = 0;
    this.bars = false;
    this.hideMe = false;
    this.tags = false;
    this.uiOff = false;
    this.posing = false;
    this.pose = 0;
    if (g.walker) g.walker.pose = null;
    this.ui.hidden = false;
    this.ov.hidden = false;
    this.showBtn.hidden = true;
    document.body.classList.add('photo');
    if (g.wetLens) g.wetLens.canvas.style.visibility = 'hidden';
    this.resetView();
    g.camera.near = 0.05;
    g.camera.updateProjectionMatrix();
  }

  exit() {
    const g = this.g;
    if (!this.on) return;
    this.closeView();
    this.on = false;
    this.hideMe = false;
    this.applyMe();
    if (g.walker) g.walker.pose = null;
    if (g.fixedPhase !== this.saved.phase) {
      g.fixedPhase = this.saved.phase;
      g.applyTime(true);
    }
    g.renderer.domElement.style.filter = '';
    this.ui.hidden = this.ov.hidden = this.showBtn.hidden = true;
    document.body.classList.remove('photo');
    const tagsEl = document.getElementById('tags');
    if (tagsEl) tagsEl.style.visibility = '';
    if (g.wetLens) g.wetLens.canvas.style.visibility = '';
    const cam = g.camera;
    cam.fov = g.cam.fov || this.saved.fov;
    cam.near = this.saved.near;
    cam.up.set(0, 1, 0);
    cam.updateProjectionMatrix();
    g.cam.userYaw = g.cam.userPitch = g.cam.userT = 0;
    this.ptrs.clear();
    if (g.snapCamera) g.snapCamera();
    g.last = performance.now();
  }

  // ------------------------------------------------------------- a frame
  frame(dt) {
    const g = this.g;
    const inp = g.input;
    const ctl = inp.update(dt, 0);
    if (this.viewing >= 0) {
      if (inp.was('Escape') || inp.padWas(PAD.B)) this.closeView();
      else if (inp.was('Enter') || inp.padWas(PAD.A)) this.save();
      inp.endFrame();
      this.render(dt);
      return;
    }
    if (inp.was('Escape') || inp.was('KeyP') || inp.padWas(PAD.B) || inp.padWas(PAD.MENU)) {
      inp.endFrame();
      return this.exit();
    }
    if (inp.was('Enter') || inp.was('NumpadEnter') || inp.padWas(PAD.A)) this.shoot();
    if (inp.was('KeyH') || inp.padWas(PAD.Y)) this.toggleUi();
    if (inp.was('KeyR')) this.resetView();
    if (inp.padWas(PAD.RIGHT)) this.setFilter(this.filter + 1);
    if (inp.padWas(PAD.LEFT)) this.setFilter(this.filter - 1);
    if (inp.padWas(PAD.UP)) this.setPose(this.pose + 1);
    if (inp.padWas(PAD.DOWN)) this.setPose(this.pose - 1);

    // fly the camera
    const k = inp.keys;
    const d = (a, b) => (k.has(a) ? 1 : 0) - (k.has(b) ? 1 : 0);
    let mx = d('KeyD', 'KeyA'), mz = d('KeyW', 'KeyS'), my = d('KeyE', 'KeyQ');
    let oy = d('ArrowLeft', 'ArrowRight'), op = d('ArrowUp', 'ArrowDown');
    let zoom = d('Minus', 'Equal') + d('NumpadSubtract', 'NumpadAdd');
    if (inp.usingGamepad) {
      if (Math.abs(ctl.walkX) > 0 || Math.abs(ctl.walkY) > 0) {
        mx = ctl.walkX;
        mz = ctl.walkY;
      }
      my += ctl.throttle - ctl.brake;
      zoom -= ctl.trimCmd;
      oy -= inp.camStick.x;
      op += inp.camStick.y;
    }
    const fast = k.has('ShiftLeft') || k.has('ShiftRight') ? 3 : 1;
    const sp = (1.2 + this.dist * 0.45) * fast;
    const vy = this.yaw + Math.PI; // the way the camera looks
    const fx = Math.cos(vy), fz = -Math.sin(vy), rx = Math.sin(vy), rz = Math.cos(vy);
    const F = this.F;
    F.x += (fx * mz + rx * mx) * sp * dt;
    F.z += (fz * mz + rz * mx) * sp * dt;
    F.y += my * sp * 0.7 * dt;
    this.yaw += oy * 1.5 * dt;
    this.pitch = clamp(this.pitch + op * 1.1 * dt, -0.45, 1.5);
    if (zoom) {
      this.fov = clamp(this.fov + zoom * 30 * dt, 12, 100);
      this.el.fov.value = String(Math.round(112 - this.fov));
    }
    // (not too far from you)
    const S = this.subject(this.S);
    const ox = F.x - S.x, oz = F.z - S.z, oh = Math.hypot(ox, oz);
    if (oh > 60) {
      F.x = S.x + (ox / oh) * 60;
      F.z = S.z + (oz / oh) * 60;
    }
    F.y = clamp(F.y, S.y - 6, S.y + 40);
    this.place();
    // your pose (the rest of the world holds still)
    if (g.walker && this.posing) g.walker.hold(dt);
    if (g.audio) g.audio.update(g.phys.tele, g.phys.ctrl, 0, true, dt);
    inp.endFrame();
    this.render(dt);
  }

  place() {
    const g = this.g;
    const cam = g.camera;
    const F = this.F;
    const cp = Math.cos(this.pitch);
    const x = F.x + this.dist * cp * Math.cos(this.yaw);
    const z = F.z - this.dist * cp * Math.sin(this.yaw);
    let y = F.y + this.dist * Math.sin(this.pitch);
    // (never under the ground or the water)
    const gh = Math.max(g.world.carWater(x, z, g.phys.time), g.walkGround(x, z, y + 2)) + 0.18;
    if (y < gh) y = gh;
    cam.position.set(x, y, z);
    cam.up.set(0, 1, 0);
    cam.lookAt(F);
    if (this.roll) cam.rotateZ(this.roll);
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }

  render(dt) {
    const g = this.g;
    const cam = g.camera;
    const S = this.S;
    g.ocean.update(g.phys.time, cam.position.x * 0.35 + S.x * 0.65, cam.position.z * 0.35 + S.z * 0.65);
    const tod = this.tod || g._tod;
    if (tod) g.renderer.toneMappingExposure = tod.exposure * Math.pow(2, this.ev);
    // (still online: keep telling everyone where you are)
    if (g.mp && g.mp.lobby) g.mp.send(dt);
    if (g.noRender) return;
    const cd = cam.getWorldDirection(this._cd || (this._cd = new THREE.Vector3()));
    for (const j of g.effects.jets || [g.effects.jet]) j.build(cam.position, cd);
    g.effects.wash.build(cam.position, cd);
    g.mp.buildJets(cam.position, cd);
    if (g.bloomOn && g.composer) g.composer.render(dt);
    else g.renderer.render(g.scene, cam);
  }

  // --------------------------------------------------------------- shoot
  shoot() {
    const g = this.g;
    if (!this.on || this.busy) return;
    this.busy = true;
    // the shot at full sharpness (even if the game is running scaled down)
    const want = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const pr0 = g.pr;
    const bump = pr0 < want - 0.01;
    if (bump) {
      g.pr = want;
      g.resize();
    }
    const nr = g.noRender;
    g.noRender = false;
    this.render(0);
    g.noRender = nr;
    const src = g.renderer.domElement;
    const W = src.width, H = src.height;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    const css = FILTERS[this.filter][1];
    if (css && 'filter' in ctx) ctx.filter = css;
    ctx.drawImage(src, 0, 0);
    ctx.filter = 'none';
    if (bump) {
      g.pr = pr0;
      g.resize();
    }
    if (this.vig > 0) {
      const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.5);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, `rgba(0,0,0,${(0.85 * this.vig).toFixed(3)})`);
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.bars) {
      ctx.fillStyle = '#000';
      const b = Math.round(H * BARS);
      ctx.fillRect(0, 0, W, b);
      ctx.fillRect(0, H - b, W, b);
    }
    // a small mark in the corner
    const fs = Math.max(12, Math.round(H * 0.03));
    ctx.font = `italic 900 ${fs}px "Saira Extra Condensed", Impact, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = fs * 0.3;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    const m = Math.round(fs * 0.8);
    ctx.fillText('JETSKI RIDER', W - m, H - m - (this.bars ? Math.round(H * BARS) : 0));
    this.flash();
    const name = 'jetski-rider-' + new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-') + '.jpg';
    const done = (blob) => {
      this.busy = false;
      if (!blob) return g.showHint('Could not take the photo.', 2);
      const shot = { blob, name, url: URL.createObjectURL(blob) };
      this.shots.unshift(shot);
      while (this.shots.length > MAX_SHOTS) URL.revokeObjectURL(this.shots.pop().url);
      this.renderGallery();
      this.openView(0);
    };
    if (cv.toBlob) cv.toBlob(done, 'image/jpeg', 0.92);
    else {
      fetch(cv.toDataURL('image/jpeg', 0.92))
        .then((r) => r.blob())
        .then(done, () => done(null));
    }
  }

  flash() {
    const f = this.el.flash;
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
    const a = this.g.audio;
    if (a && a.ctx && a.ctx.state === 'running') {
      // a soft shutter click
      try {
        const c = a.ctx;
        const n = Math.floor(c.sampleRate * 0.05);
        const buf = c.createBuffer(1, n, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3) * (i < n * 0.3 || i > n * 0.55 ? 1 : 0.2);
        const s = c.createBufferSource();
        s.buffer = buf;
        const gn = c.createGain();
        gn.gain.value = 0.25;
        s.connect(gn).connect(c.destination);
        s.start();
      } catch (e) {
        /* no click, no matter */
      }
    }
  }

  renderGallery() {
    const gal = this.el.gal;
    gal.textContent = '';
    this.el.galT.hidden = !this.shots.length;
    this.shots.forEach((s, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = 'Open this photo';
      const im = document.createElement('img');
      im.src = s.url;
      im.alt = 'Photo ' + (i + 1);
      b.appendChild(im);
      b.addEventListener('click', () => this.openView(i));
      gal.appendChild(b);
    });
  }

  openView(i) {
    const s = this.shots[i];
    if (!s) return;
    this.viewing = i;
    this.el.img.src = s.url;
    const file = typeof File !== 'undefined' ? new File([s.blob], s.name, { type: 'image/jpeg' }) : null;
    this.el.share.hidden = !(file && navigator.canShare && navigator.canShare({ files: [file] }));
    this.view.hidden = false;
  }

  closeView() {
    this.viewing = -1;
    this.view.hidden = true;
  }

  save() {
    const s = this.shots[this.viewing];
    if (!s) return;
    // (inside the claude.ai preview a plain download link does nothing: ask
    // the page to hand the file over instead)
    if (this.dl) {
      this.dl.save({ filename: s.name, data: s.blob }).catch(() => {});
      return;
    }
    const a = document.createElement('a');
    a.href = s.url;
    a.download = s.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  share() {
    const s = this.shots[this.viewing];
    if (!s || !navigator.share) return;
    const file = new File([s.blob], s.name, { type: 'image/jpeg' });
    navigator.share({ files: [file], title: 'Jetski Rider' }).catch(() => {});
  }
}
