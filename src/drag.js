// Drag racing on the water: a quarter mile (402 m) of two buoyed lanes, with
// a light tree at the start and a chequered gantry at the finish. Ride slowly
// into one of the glowing lane boxes and you are staged on the line, with a
// rival on the same craft in the other lane. Get off the throttle and watch
// the tree: three ambers half a second apart, then green. Go before the green
// and it's a red light; leave your lane and it's a lane foul. First across
// the finish wins. RT is how fast you went on the green, ET your time from
// leaving the line to the finish, and the speed is at the finish line.
//
// The game (main.js) puts you on the line, holds you there, pays out and
// shows the banners; this file is the strip, the tree, the rival and the
// clocks. The rival is the same physics as yours, on your craft as you have
// it tuned, so it is down to your reactions, your launch and your line.

import * as THREE from 'three';
import { SkiPhysics } from './physics.js';
import { JetskiModel } from './jetski.js';
import { BoatModel } from './boatmodels.js';
import { Rider } from './rider.js';
import { SkiEffects } from './effects.js';
import { skiLook, applyFinish, riderLook } from './cosmetics.js';
import { SKINS, HAIR_COLORS, HAIRS, HATS, BEARDS } from './look.js';
import { clamp, wrapAngle } from './util.js';

export const DRAG_LEN = 402.3; // a quarter mile, m
export const DRAG_MAX_L = 40; // longer than this (the cruise ship) doesn't fit a lane
export const DRAG_PAY = { win: 600, loss: 150, perfect: 250 }; // (a perfect light: RT under 0.05 s)
const LANE = 4; // lane centres either side of the middle line, m (close enough to see each other)
const EDGE = 8.5; // the outer lane lines
const BOX_A0 = -36, BOX_A1 = -6, BOX_W = 3; // the staging boxes: from, to (along the strip) and half their width
const GAP = 0.5; // staged: the bow this far behind the start line
const TREE_A = 9; // the light tree stands this far past the line, between the lanes
const AMBER = 0.5; // seconds between the ambers, and from the last one to green
const FIXED = 1 / 240;
const ORANGE = '#ff8a1f';
const NAMES = ['KAI', 'MIA', 'JETT', 'RORY', 'TAMA', 'NINA', 'COOPER', 'LANI', 'REMY', 'SKYE', 'BODHI', 'MARLEY'];
// the tree, top to bottom: pre-stage, stage, three ambers, green, red
const LAMP_ON = [0xfff1b8, 0xfff1b8, 0xffa01a, 0xffa01a, 0xffa01a, 0x2bff5c, 0xff2a22];

const rnd = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rnd(a.length)];

function panel(g, lines) {
  g.clearRect(0, 0, 512, 192);
  g.fillStyle = 'rgba(5, 20, 29, 0.82)';
  g.beginPath();
  g.roundRect(6, 6, 500, 180, 22);
  g.fill();
  g.strokeStyle = ORANGE;
  g.lineWidth = 5;
  g.stroke();
  g.textAlign = 'center';
  g.fillStyle = ORANGE;
  g.font = 'italic 900 66px "Saira Extra Condensed", Impact, sans-serif';
  g.fillText(lines[0], 256, 79);
  g.fillStyle = '#f1f7f9';
  g.font = '600 34px "Saira", sans-serif';
  g.fillText(lines[1], 256, 126);
  g.fillStyle = '#9fb6c2';
  g.font = '500 28px "Saira", sans-serif';
  g.fillText(lines[2], 256, 166);
}

// a sign over the water (a sprite), which can be written on again
function sign(lines, w, h) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  s.scale.set(w, h, 1);
  s.write = (l) => {
    panel(c.getContext('2d'), l);
    tex.needsUpdate = true;
  };
  s.write(lines);
  return s;
}

function checkerTexture(rx, ry) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4';
    g.fillRect(x * 8, y * 8, 8, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}

// a glowing patch on the water: the lane boxes (with chevrons pointing up
// the strip) and the start line
function patchMaterial(u, len, wid, chevrons) {
  return new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uProg, uTime, uLit;
      varying vec2 vUv;
      void main() {
        float bx = min(vUv.x, 1.0 - vUv.x) * ${len.toFixed(2)};
        float by = min(vUv.y, 1.0 - vUv.y) * ${wid.toFixed(2)};
        float edge = 1.0 - smoothstep(0.22, 0.5, min(bx, by));
        float ch = fract(vUv.x * ${(len / 6).toFixed(2)} - abs(vUv.y - 0.5) * ${(wid / 6).toFixed(2)} - uTime * 0.9);
        float chev = ${chevrons ? '1.0' : '0.0'} * smoothstep(0.0, 0.06, ch) * (1.0 - smoothstep(0.2, 0.28, ch)) * step(0.6, by);
        float filled = step(vUv.x, uProg);
        vec3 col = mix(vec3(1.0, 0.55, 0.12), vec3(1.0, 0.93, 0.35), filled);
        float a = edge * (0.7 + 0.3 * uLit) + chev * 0.32 + 0.06 + filled * 0.2;
        gl_FragColor = vec4(col * (1.15 + 0.6 * uLit), a * (0.8 + 0.2 * sin(uTime * 3.0)));
      }`,
  });
}

export class DragRace {
  // strip: [x, z, yaw] of the start line (the lanes run along yaw), or none
  // on this map; fx: { spray, foam } for the rival's spray
  constructor(world, strip, fx) {
    this.world = world;
    this.fxSys = fx || null;
    this.group = new THREE.Group();
    this.on = !!strip;
    // idle, stage (on the line), tree (the lights are coming), run, done
    this.state = 'idle';
    this.onEvent = null; // (kind, data)
    this.t = 0;
    this.treeAt = this.greenAt = Infinity;
    this.me = this.rv = null; // the two lanes: you and the rival
    this.rival = null; // its physics, model and rider
    this.armed = true; // (ride out of the boxes before staging again)
    this.dwell = 0;
    this.thr = 0;
    this.lc = false;
    this._s = {};
    this._m = new THREE.Matrix4();
    if (!this.on) return;
    const [x, z, yaw] = strip;
    this.ox = x;
    this.oz = z;
    this.yaw = yaw;
    this.hx = Math.cos(yaw);
    this.hz = -Math.sin(yaw);
    this.lx = -Math.sin(yaw);
    this.lz = -Math.cos(yaw);
    this.level = world.levelAt ? world.levelAt(x, z) : 0;
    this.mark = this.at((BOX_A0 + BOX_A1) / 2, 0); // (the mini map's dot)
    this.mid = this.at(DRAG_LEN / 2, 0);
    // the strip in its own frame: x up the strip, -z across it (to the left)
    const S = new THREE.Group();
    S.position.set(x, this.level, z);
    S.rotation.y = yaw;
    this.strip = S;
    this.group.add(S);
    this.build(S);
  }

  // a spot on the strip: a metres along it, c across it (left +)
  at(a, c) {
    return { x: this.ox + this.hx * a + this.lx * c, z: this.oz + this.hz * a + this.lz * c };
  }
  along(x, z) {
    return (x - this.ox) * this.hx + (z - this.oz) * this.hz;
  }
  across(x, z) {
    return (x - this.ox) * this.lx + (z - this.oz) * this.lz;
  }

  build(S) {
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9ced3, roughness: 0.35, metalness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.55, metalness: 0.3 });
    // lane lines: floating balls, red and white down the middle, yellow outside
    const balls = [];
    for (const c of [EDGE, 0, -EDGE]) {
      for (let a = -40, i = 0; a <= DRAG_LEN + 48; a += 16, i++) balls.push({ a, c, col: c === 0 ? (i % 2 ? 0xf4f4f4 : 0xe5322d) : 0xffc21a });
    }
    const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 14, 10), new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.6 }), balls.length);
    const col = new THREE.Color();
    balls.forEach((b, i) => {
      inst.setColorAt(i, col.setHex(b.col));
      const w = this.at(b.a, b.c);
      b.x = w.x;
      b.z = w.z;
      this._m.makeTranslation(w.x, this.level, w.z);
      inst.setMatrixAt(i, this._m);
    });
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false;
    this.balls = balls;
    this.ballMesh = inst;
    this.group.add(inst);

    // the lane boxes, and the start line across both lanes
    this.boxU = [0, 1].map(() => ({ uProg: { value: 0 }, uTime: { value: 0 }, uLit: { value: 0 } }));
    const bl = BOX_A1 - BOX_A0, bw = BOX_W * 2;
    this.boxes = [0, 1].map((k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(bl, bw), patchMaterial(this.boxU[k], bl, bw, true));
      m.rotation.x = -Math.PI / 2;
      m.position.set((BOX_A0 + BOX_A1) / 2, 0.1, k === 0 ? -LANE : LANE);
      m.renderOrder = 4;
      S.add(m);
      return m;
    });
    this.lineU = { uProg: { value: 0 }, uTime: { value: 0 }, uLit: { value: 1 } };
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.7, EDGE * 2), patchMaterial(this.lineU, 0.7, EDGE * 2, false));
    line.rotation.x = -Math.PI / 2;
    line.renderOrder = 4;
    this.startLine = line;
    S.add(line);
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(2.4, EDGE * 2), new THREE.MeshBasicMaterial({ map: checkerTexture(1, (EDGE * 2) / 2.4), transparent: true, opacity: 0.85, depthWrite: false }));
    fin.rotation.x = -Math.PI / 2;
    fin.position.x = DRAG_LEN;
    fin.renderOrder = 4;
    this.finishLine = fin;
    S.add(fin);

    // the tree: on a pile between the lanes, its lights facing the line
    const tree = new THREE.Group();
    tree.position.set(TREE_A, 0, 0);
    const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 10, 12), steel);
    pile.position.y = 0.6;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.2, 1.35), dark);
    head.position.y = 7.4;
    head.castShadow = true;
    tree.add(pile, head);
    const lampG = new THREE.CircleGeometry(0.19, 20);
    lampG.rotateY(-Math.PI / 2); // facing back down the strip, at the riders
    this.lamps = [[], []];
    for (let k = 0; k < 2; k++) {
      for (let r = 0; r < 7; r++) {
        const on = new THREE.Color(LAMP_ON[r]);
        const off = on.clone().multiplyScalar(0.1);
        const mat = new THREE.MeshBasicMaterial({ color: off.clone(), fog: false });
        const m = new THREE.Mesh(lampG, mat);
        m.position.set(-0.26, 9.1 - r * 0.55, k === 0 ? -0.34 : 0.34);
        if (r < 2) m.scale.setScalar(0.7);
        tree.add(m);
        this.lamps[k].push({ mat, on, off, lit: false });
      }
    }
    S.add(tree);
    this.tree = tree;
    // its sign, and a beam of light over the boxes to find it from afar
    const sg = sign(['DRAG STRIP', 'Quarter mile · 402 m', 'Ride slowly into a lane box'], 13, 4.9);
    sg.position.set(TREE_A, 13.5, 0);
    S.add(sg);
    this.beamU = { uTime: { value: 0 } };
    const beamG = new THREE.CylinderGeometry(2.2, 2.2, 36, 32, 1, true);
    beamG.translate(0, 18, 0);
    const beam = new THREE.Mesh(
      beamG,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: this.beamU,
        vertexShader: /* glsl */ `
          varying float vY;
          void main() { vY = position.y / 36.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying float vY;
          void main() {
            float a = (1.0 - vY) * (1.0 - vY) * 0.3 * (0.85 + 0.15 * sin(uTime * 2.0 - vY * 9.0));
            gl_FragColor = vec4(vec3(1.0, 0.55, 0.15) * a, 1.0);
          }`,
      })
    );
    beam.position.set((BOX_A0 + BOX_A1) / 2, 0, 0);
    beam.renderOrder = 3;
    S.add(beam);
    // the start pylons, either side of the line
    const pyG = new THREE.CylinderGeometry(0.55, 0.85, 3.2, 18);
    pyG.translate(0, 1.4, 0);
    const pyM = new THREE.MeshPhysicalMaterial({ color: 0xff6a13, roughness: 0.42, clearcoat: 0.45 });
    this.pylons = [EDGE + 1, -EDGE - 1].map((c) => {
      const m = new THREE.Mesh(pyG, pyM);
      m.castShadow = true;
      const w = this.at(0, c);
      m.position.set(w.x, this.level, w.z);
      this.group.add(m);
      return { m, x: w.x, z: w.z };
    });

    // the finish gantry: two piles, a chequered banner and the timing board
    for (const c of [EDGE + 2, -EDGE - 2]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 15, 12), steel);
      p.position.set(DRAG_LEN, 3.5, -c);
      S.add(p);
    }
    const ban = new THREE.Mesh(new THREE.PlaneGeometry((EDGE + 2) * 2, 1.6), new THREE.MeshStandardMaterial({ map: checkerTexture(((EDGE + 2) * 2) / 1.6, 1), side: THREE.DoubleSide, roughness: 0.7 }));
    ban.rotation.y = Math.PI / 2;
    ban.position.set(DRAG_LEN, 9.6, 0);
    S.add(ban);
    this.board = sign(['FINISH', 'Quarter mile', 'First across wins'], 12, 4.5);
    this.board.position.set(DRAG_LEN, 13.4, 0);
    S.add(this.board);
  }

  // on the line or racing (not just looking at the results)
  get busy() {
    return this.state === 'stage' || this.state === 'tree' || this.state === 'run';
  }
  // which way the other lane is (+1 left, -1 right), for the camera
  get camSide() {
    return this.busy && this.rv ? Math.sign(this.rv.c) : 0;
  }
  // staged and not gone yet: the game holds the throttle
  get holding() {
    return this.busy && !!this.me && !this.me.go;
  }

  // where a craft of length L sits, staged in lane k (0 left, 1 right)
  spot(k, L) {
    const w = this.at(-GAP - L * 0.5, k === 0 ? LANE : -LANE);
    return { x: w.x, z: w.z, yaw: this.yaw };
  }

  // where the race teleporter puts you: sitting still in the left lane box,
  // pointing up the strip (so you are staged a moment later)
  entry(L) {
    this.armed = true;
    this.dwell = 0;
    // (a craft that fits is staged in a moment: no need to tell it the way in)
    this.nearShown = L <= DRAG_MAX_L;
    const w = this.at(-14, LANE);
    return { x: w.x, z: w.z, yaw: this.yaw };
  }

  // which lane box (0 or 1) this point is in, or -1
  boxAt(x, z) {
    const a = this.along(x, z), c = this.across(x, z);
    if (a < BOX_A0 - 2 || a > BOX_A1 + 6) return -1;
    if (Math.abs(c - LANE) < BOX_W) return 0;
    if (Math.abs(c + LANE) < BOX_W) return 1;
    return -1;
  }

  emit(kind, d) {
    if (this.onEvent) this.onEvent(kind, d || {});
  }

  // Called with your controls before they go to the physics. Says what the
  // game lets through: 'free', 'hold' (no throttle, no brake) or 'lc' (launch
  // control armed: hold both, the revs stay up and the craft stays put).
  control(ctl, spec) {
    if (!this.holding) return 'free';
    const lc = !!spec.launchControl && ctl.brake > 0.5 && ctl.throttle > 0.5;
    const thr = lc ? 0 : ctl.throttle;
    this.thr = thr;
    this.lc = lc;
    if (thr > 0.25) {
      if (this.state === 'tree' && this.t < this.treeAt) {
        // before the first amber: no foul, the tree just starts again
        this.state = 'stage';
        this.calm = 0;
        this.treeAt = this.greenAt = Infinity;
        this.emit('early');
      } else if (this.state === 'tree' || this.state === 'run') {
        this.launch(this.me);
        if (this.me.red) this.emit('red');
        return 'free';
      }
    }
    return lc ? 'lc' : 'hold';
  }

  launch(run) {
    run.go = true;
    run.goT = this.t;
    run.rt = this.t - this.greenAt;
    run.red = run.rt < 0;
  }

  newRun(k, L) {
    return { lane: k, c: k === 0 ? LANE : -LANE, half: L * 0.5, go: false, goT: 0, rt: 0, red: false, foul: false, fin: false, finT: 0, et: 0, kmh: 0, a: -GAP, pa: -GAP, spd: 0 };
  }

  // p: your physics (already stepped this frame); riding: on the water and
  // not wiped out; ok: free to race here (not in a 4WD, not in the buoy
  // race...); cwI: your colourway (the rival takes another)
  update(dt, p, spec, riding, ok, cwI) {
    if (!this.on) return;
    const time = p.time;
    this.anim(dt, p, time);
    if (this.state === 'idle') return this.idle(dt, p, spec, riding && ok, cwI);
    if (this.state === 'done') {
      this.t += dt;
      this.doneT += dt;
      this.stepRival(dt, time);
      if (!this.rv.fin) {
        this.track(this.rv, this.rival.phys, dt);
        if (this.rv.fin) this.emit('rival', this.result());
      }
      const near = Math.hypot(p.px - this.mid.x, p.pz - this.mid.z) < 700;
      if (this.doneT > (this.rv.fin ? 10 : 18) || !near) this.clear();
      return;
    }
    // staged or racing
    if (!riding || spec.id !== this.specId) return this.cancel(riding ? 'swap' : 'quiet');
    this.t += dt;
    const me = this.me, t = this.t;
    if (this.state === 'stage') {
      // hands off the throttle a moment, then the tree comes on
      this.calm = this.thr > 0.15 ? 0 : this.calm + dt;
      if (t > 1.2 && this.calm > 0.6) {
        this.state = 'tree';
        this.treeAt = t + 0.7 + Math.random() * 1.3;
        this.greenAt = this.treeAt + AMBER * 3;
        this.emit('tree');
      }
    }
    if (this.state === 'tree' && t >= this.greenAt) {
      this.state = 'run';
      this.emit('go');
    }
    if (!me.go) this.pin(p, this.spot(me.lane, this.L), dt);
    this.stepRival(dt, time);
    this.track(me, p, dt);
    this.track(this.rv, this.rival.phys, dt);
    const c = this.across(p.px, p.pz);
    if (me.go && !me.fin) {
      // out of your lane: over the middle line or past the outside one
      if (!me.foul && (c * me.c < 0 || Math.abs(c) > EDGE + 1)) {
        me.foul = true;
        this.emit('foul');
      }
      if (me.a < -60 || Math.abs(c) > 90) return this.cancel('off');
    }
    if (this.state === 'run' && !me.go && t > this.greenAt + 8) return this.cancel('asleep');
    if (this.state === 'run' && !me.fin && t > this.greenAt + 50) return this.cancel('time');
    if (me.fin) {
      this.state = 'done';
      this.doneT = 0;
      const r = this.result();
      this.board.write([r.why === 'win' ? 'WIN' : r.why === 'loss' ? 'LOSS' : r.why === 'red' ? 'RED LIGHT' : 'LANE FOUL', me.et.toFixed(2) + ' s · ' + Math.round(me.kmh) + ' km/h', 'RT ' + me.rt.toFixed(3)]);
      this.emit('finish', r);
    }
  }

  // free riding: waiting for someone to roll slowly into a lane box
  idle(dt, p, spec, ok, cwI) {
    const box = this.boxAt(p.px, p.pz);
    if (box < 0) {
      this.armed = true;
      this.slowShown = false;
    }
    const spd = Math.hypot(p.vx, p.vz);
    const head = Math.abs(wrapAngle(p.yaw - this.yaw));
    const fits = spec.L <= DRAG_MAX_L;
    const can = ok && fits && this.armed && box >= 0 && spd < 8 && head < 1.0;
    this.dwell = can ? this.dwell + dt : 0;
    for (let k = 0; k < 2; k++) {
      this.boxU[k].uProg.value = can && box === k ? Math.min(1, this.dwell / 0.6) : 0;
      this.boxU[k].uLit.value = ok && box === k ? 1 : 0;
    }
    const dm = Math.hypot(p.px - this.mark.x, p.pz - this.mark.z);
    if (ok && dm < 80 && !this.nearShown) {
      this.nearShown = true;
      this.emit('near', { fits });
    }
    if (dm > 260) this.nearShown = false;
    if (ok && box >= 0 && this.armed && !can && !this.slowShown) {
      this.slowShown = true;
      this.emit('slow', { fits, fast: spd >= 8, wrongWay: head >= 1.0 });
    }
    if (this.dwell >= 0.6) this.stage(box, p, spec, cwI);
  }

  stage(k, p, spec, cwI) {
    this.lane = k;
    this.specId = spec.id;
    this.L = spec.L;
    this.armed = false;
    this.dwell = 0;
    this.me = this.newRun(k, spec.L);
    this.rv = this.newRun(1 - k, spec.L);
    this.rv.plan = 0.16 + Math.random() * 0.26; // the rival's reaction to the green
    this.rivalName = pick(NAMES);
    // the game puts you on the line first (its own clock moves on)
    this.emit('stage', { spot: this.spot(k, spec.L), lane: k });
    this.state = 'stage';
    this.t = 0;
    this.calm = 0;
    this.thr = 0;
    this.lc = false;
    this.treeAt = this.greenAt = Infinity;
    this.spawnRival(spec, 1 - k, p.time, cwI);
    for (const b of this.boxU) b.uProg.value = b.uLit.value = 0;
    this.board.write(['FINISH', 'You vs ' + this.rivalName, 'First across wins']);
  }

  spawnRival(spec, k, time, cwI) {
    this.dropRival();
    const n = spec.colorways.length;
    const ci = n > 1 ? ((cwI | 0) + 1 + rnd(n - 1)) % n : 0;
    const look = skiLook(spec, ci, null);
    const model = spec.boat ? new BoatModel(spec, look.cw) : new JetskiModel(spec, look.cw);
    if (!spec.boat) applyFinish(model.group, look.finish, look.cw);
    const char = { skin: rnd(SKINS.length), hair: pick(HAIRS), hairC: rnd(HAIR_COLORS.length), hat: pick(HATS), shades: Math.random() < 0.6, beard: pick(BEARDS) };
    const rider = new Rider({ ...riderLook(look.cw, null), char });
    const g = new THREE.Group();
    g.add(model.group, rider.group);
    this.group.add(g);
    const phys = new SkiPhysics(spec, this.world);
    phys.time = time;
    const sp = this.spot(k, spec.L);
    phys.reset(sp.x, sp.z, sp.yaw);
    for (let i = 0; i < 120; i++) phys.step(FIXED);
    let fx = null;
    if (this.fxSys) {
      // its spray (the jet itself is only drawn as particles: no stream)
      fx = new SkiEffects(this.fxSys.spray, this.fxSys.foam, this.world);
      const stub = { tint: null, last: null, feed() {}, clear() {} };
      fx.jet = stub;
      fx.jets = (model.offsets || [0]).map(() => stub);
      fx.jetOffsets = model.offsets || [0];
      fx.props = model.props || null;
    }
    // a touch of trim once it's up and going (where the fastest is varies)
    this.rival = { phys, model, rider, g, fx, lc: !!spec.launchControl, trim: spec.boat || spec.standup ? 0 : 0.15 + Math.random() * 0.2 };
    this.drawRival(0, time);
  }

  dropRival() {
    const R = this.rival;
    if (!R) return;
    R.g.removeFromParent();
    R.model.dispose();
    R.rider.dispose();
    this.rival = null;
  }

  // the rival: on the line until its reaction time after green, then flat
  // out down the middle of its lane; easy on it past the finish
  stepRival(dt, time) {
    const R = this.rival;
    if (!R) return;
    const P = R.phys, c = P.ctrl, rv = this.rv;
    if (!rv.go && this.state === 'run' && this.t >= this.greenAt + rv.plan) this.launch(rv);
    c.lean = 0;
    c.trick = 0;
    const spd = Math.hypot(P.vx, P.vz);
    if (!rv.go) {
      // (launch control armed while the ambers come down)
      c.throttle = c.brake = R.lc && this.state !== 'stage' && this.t > this.treeAt ? 1 : 0;
      c.steer = 0;
      c.trimCmd = 0;
    } else {
      c.throttle = rv.fin ? 0 : 1;
      c.brake = rv.fin && spd > 6 ? 0.35 : 0;
      // aim back at the middle of the lane a little way up the strip
      const off = this.across(P.px, P.pz) - rv.c;
      const head = wrapAngle(P.yaw - this.yaw);
      const want = Math.atan2(-off, 18 + spd * 0.8);
      c.steer = clamp((head - want) * 3, -1, 1);
      c.trimCmd = this.t - rv.goT < 1.3 ? -1 : clamp((R.trim - P.trim) * 4, -1, 1);
    }
    const steps = clamp(Math.round(dt / FIXED), 1, 12);
    const h = dt / steps;
    P.time = time - dt; // (in step with your clock, so the same waves)
    for (let i = 0; i < steps; i++) P.step(h);
    if (!rv.go) this.pin(P, this.spot(rv.lane, this.L), dt);
    this.drawRival(dt, time);
  }

  drawRival(dt, time) {
    const R = this.rival, P = R.phys;
    R.g.position.set(P.px, P.py, P.pz);
    R.g.quaternion.set(P.qx, P.qy, P.qz, P.qw);
    R.g.updateMatrixWorld(true);
    R.model.update(P.tele, dt);
    R.rider.update(dt, R.model, R.g, { steer: P.ctrl.steer, lean: 0, tele: P.tele, sea: 0.5, superman: 0 });
    if (R.fx && dt > 0) R.fx.update(dt, P, time);
  }

  // keep a craft on its spot on the line (the swell and the idle would
  // creep it off): pulled back to the spot and turned square to the strip
  pin(P, sp, dt) {
    const k = 1 - Math.exp(-dt * 5);
    P.px += (sp.x - P.px) * k;
    P.pz += (sp.z - P.pz) * k;
    P.vx *= 1 - k;
    P.vz *= 1 - k;
    const dy = wrapAngle(this.yaw - P.yaw) * k;
    const s = Math.sin(dy / 2), co = Math.cos(dy / 2);
    const { qx, qy, qz, qw } = P;
    P.qx = co * qx + s * qz;
    P.qy = co * qy + s * qw;
    P.qz = co * qz - s * qx;
    P.qw = co * qw - s * qy;
    P.wy *= 1 - k;
  }

  // how far up the strip a craft's bow is, and when it crossed the finish
  track(run, P, dt) {
    run.pa = run.a;
    run.a = this.along(P.px, P.pz) + run.half;
    run.spd = Math.hypot(P.vx, P.vz);
    if (run.go && !run.fin && run.pa < DRAG_LEN && run.a >= DRAG_LEN) {
      const f = (DRAG_LEN - run.pa) / Math.max(1e-6, run.a - run.pa);
      run.fin = true;
      run.finT = this.t - dt * (1 - f);
      run.et = run.finT - run.goT;
      run.kmh = run.spd * 3.6;
    }
  }

  result() {
    const me = this.me, rv = this.rv;
    const win = !me.red && !me.foul && (!rv.fin || me.finT < rv.finT);
    const row = (r) => ({ rt: r.rt, et: r.et, kmh: r.kmh, fin: r.fin, red: r.red, foul: r.foul });
    return { win, why: me.red ? 'red' : me.foul ? 'foul' : win ? 'win' : 'loss', perfect: !me.red && !me.foul && me.rt < 0.05, me: row(me), rv: row(rv), name: this.rivalName, lane: this.lane };
  }

  // off the line or off the strip: back to free riding
  cancel(reason = 'quiet') {
    if (!this.busy) return;
    this.state = 'idle';
    this.me = this.rv = null;
    this.treeAt = this.greenAt = Infinity;
    this.dropRival();
    this.board.write(['FINISH', 'Quarter mile', 'First across wins']);
    this.emit('cancel', { reason });
  }

  // the results are down: the rival goes home
  clear() {
    this.state = 'idle';
    this.me = this.rv = null;
    this.treeAt = this.greenAt = Infinity;
    this.dropRival();
    this.emit('clear');
  }

  // the water things bob, the boxes glow, the tree shows the lights
  anim(dt, p, time) {
    const s = this._s;
    for (const u of this.boxU) u.uTime.value += dt;
    this.lineU.uTime.value += dt;
    this.beamU.uTime.value += dt;
    if (Math.hypot(p.px - this.mid.x, p.pz - this.mid.z) > 900) return;
    for (let k = 0; k < 2; k++) {
      const b = this.boxes[k];
      const w = this.at(b.position.x, k === 0 ? LANE : -LANE);
      this.world.sample(w.x, w.z, time, s);
      b.position.y = s.h - this.level + 0.1;
    }
    this.world.sample(this.ox, this.oz, time, s);
    this.startLine.position.y = s.h - this.level + 0.12;
    const fw = this.at(DRAG_LEN, 0);
    this.world.sample(fw.x, fw.z, time, s);
    this.finishLine.position.y = s.h - this.level + 0.12;
    for (const py of this.pylons) {
      this.world.sample(py.x, py.z, time, s);
      py.m.position.y = s.h - 0.25;
    }
    // (the balls near you ride the swell; the far ones are too small to see)
    const B = this.balls, M = this._m;
    let moved = false;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      if (Math.abs(b.x - p.px) > 420 || Math.abs(b.z - p.pz) > 420) continue;
      this.world.sample(b.x, b.z, time, s);
      M.makeTranslation(b.x, s.h - 0.12, b.z);
      this.ballMesh.setMatrixAt(i, M);
      moved = true;
    }
    if (moved) this.ballMesh.instanceMatrix.needsUpdate = true;
    // the tree
    const busy = this.busy || this.state === 'done';
    const t = this.t;
    for (let k = 0; k < 2; k++) {
      const run = !busy ? null : k === this.lane ? this.me : this.rv;
      const L = this.lamps[k];
      const lit = [busy, busy, busy && t >= this.treeAt, busy && t >= this.treeAt + AMBER, busy && t >= this.treeAt + AMBER * 2, busy && t >= this.greenAt && !!run && !run.red, busy && !!run && run.red];
      for (let r = 0; r < 7; r++) {
        if (L[r].lit === lit[r]) continue;
        L[r].lit = lit[r];
        L[r].mat.color.copy(lit[r] ? L[r].on : L[r].off);
      }
    }
  }

  // the panel at the top of the screen: the tree, then the clock, then the
  // results
  hud(root) {
    const show = this.on && (this.busy || this.state === 'done');
    if (root.hidden === show) root.hidden = !show;
    if (!show) return;
    if (!this.ui) {
      root.innerHTML = '<div class="dg-tree">' + '<i></i>'.repeat(6) + '</div><div class="dg-main"><b></b><span></span></div><div class="dg-res" hidden></div>';
      this.ui = { lamps: [...root.querySelectorAll('.dg-tree i')], big: root.querySelector('.dg-main b'), sub: root.querySelector('.dg-main span'), res: root.querySelector('.dg-res'), cache: {} };
      const cls = ['dg-st', 'dg-am', 'dg-am', 'dg-am', 'dg-go', 'dg-rd'];
      this.ui.lamps.forEach((l, i) => (l.className = cls[i]));
    }
    const U = this.ui, me = this.me, t = this.t;
    const lit = [true, t >= this.treeAt, t >= this.treeAt + AMBER, t >= this.treeAt + AMBER * 2, t >= this.greenAt && !me.red, me.red];
    lit.forEach((on, i) => U.lamps[i].classList.toggle('on', on));
    let big, sub;
    if (this.state === 'stage') {
      big = 'STAGED';
      sub = this.thr > 0.15 ? 'OFF THE THROTTLE' : 'WATCH THE TREE';
    } else if (this.state === 'tree') {
      big = t < this.treeAt ? 'READY' : 'SET';
      sub = this.lc ? 'LAUNCH CONTROL · GO ON GREEN' : 'GO ON GREEN';
    } else if (!me.go) {
      big = 'GO!';
      sub = 'GREEN';
    } else if (!me.fin) {
      big = (t - me.goT).toFixed(2);
      const gap = me.a - this.rv.a;
      sub = Math.max(0, Math.round(DRAG_LEN - me.a)) + ' m · ' + Math.round(me.spd * 3.6) + ' km/h · ' + (Math.abs(gap) < 0.5 ? 'LEVEL' : (gap > 0 ? '▲ ' : '▼ ') + Math.abs(gap).toFixed(1) + ' m');
    } else {
      const r = this.result();
      big = r.why === 'win' ? 'WIN' : r.why === 'loss' ? 'LOSS' : r.why === 'red' ? 'RED LIGHT' : 'LANE FOUL';
      sub = 'vs ' + this.rivalName;
    }
    if (U.cache.big !== big) U.big.textContent = U.cache.big = big;
    if (U.cache.sub !== sub) U.sub.textContent = U.cache.sub = sub;
    const done = this.state === 'done';
    root.classList.toggle('win', done && big === 'WIN');
    root.classList.toggle('bad', done && big !== 'WIN');
    if (U.res.hidden === done) U.res.hidden = !done;
    if (done) {
      const cell = (r) => (r.go || r.fin ? (r.red ? '<em>RED</em>' : r.rt.toFixed(3)) : '…');
      const row = (who, r, cls) => `<tr class="${cls}"><td>${who}</td><td>${cell(r)}</td><td>${r.fin ? r.et.toFixed(2) : '…'}</td><td>${r.fin ? Math.round(r.kmh) : '…'}</td></tr>`;
      const html = '<table><tr><th></th><th>RT</th><th>ET</th><th>KM/H</th></tr>' + row('You', me, 'me') + row(this.rivalName, this.rv, '') + '</table>';
      if (U.cache.res !== html) U.res.innerHTML = U.cache.res = html;
    }
  }
}
