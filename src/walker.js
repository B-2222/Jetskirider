// On foot (beta): off the ski, out of the boat or the 4WD, and walking about.
// The same rider in the same kit, posed every frame for standing, walking,
// running, jumping, wading and swimming (two-bone IK, as on the ski). The
// pose is shared: your own walker and other people's use poseWalker().

import * as THREE from 'three';
import { Rider, DIM } from './rider.js';
import { clamp, lerp, damp, smoothstep, wrapAngle } from './util.js';

export const WALK = 1.7; // m/s
export const RUN = 5.4;
export const SWIM = 1.0;
export const SWIM_FAST = 1.6;
export const WADE = 1.3; // deeper than this, you swim
export const FLOAT = 1.25; // swimming: how far under the surface the "floor" of the pose is
const STEP = 0.55; // the highest step you can walk up
const CLIMB_OUT = 0.95; // swimming: the highest ledge you can haul yourself onto (above the water)
const G = 9.8;

const V = () => new THREE.Vector3();
const hip = V(), hipS = V(), chest = V(), up = V(), right = V(), fwd = V();
const sh = V(), hand = V(), handS = V(), el = V(), wrist = V(), dir = V(), pole = V();
const hj = V(), ank = V(), ankS = V(), kn = V(), an = V(), gx = V(), gy = V(), gz = V();
const m4 = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const ZAX = new THREE.Vector3(0, 0, 1);
const YAX = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

// st: { v: speed along the way you face (m/s), mode: 0 on the ground, 1
// swimming, 2 in the air, turn: how fast you are turning (rad/s) }
export function poseWalker(r, dt, st) {
  const w = r._wk || (r._wk = { ph: 0, run: 0, swim: 0, air: 0, spd: 0, t: 0, turn: 0, stroke: 0 });
  w.t += dt;
  const sp = Math.abs(st.v || 0);
  w.spd = damp(w.spd, sp, 0.1, dt);
  w.run = damp(w.run, smoothstep(2.4, 4.8, sp), 0.18, dt);
  w.swim = damp(w.swim, st.mode === 1 ? 1 : 0, 0.22, dt);
  w.air = damp(w.air, st.mode === 2 ? 1 : 0, 0.07, dt);
  w.turn = damp(w.turn, clamp(st.turn || 0, -4, 4), 0.15, dt);
  const run = w.run, swim = w.swim, air = w.air;
  const land = 1 - swim;
  const moving = smoothstep(0.06, 0.55, w.spd);
  // one gait cycle (a step with each foot) gets longer the faster you go
  const cyc = clamp(0.8 + 0.42 * w.spd, 1.0, 3.4);
  if (st.mode !== 2) w.ph = (w.ph + (w.spd * dt) / cyc) % 1;
  const duty = lerp(0.6, 0.33, run); // how much of the cycle each foot is down
  const A = cyc * duty * 0.5 * moving; // how far ahead and behind the feet go
  const swimMove = smoothstep(0.1, 0.6, w.spd);
  w.stroke = (w.stroke + dt * (0.55 + 0.35 * swimMove)) % 1;

  // --- on the ground: hips, lean, feet ---------------------------------------
  const bob = Math.cos(2 * TAU * (w.ph - duty / 2)) * lerp(0.018, -0.03, run) * moving;
  const sway = -Math.cos(TAU * (w.ph - duty / 2)) * 0.022 * moving * (1 - run);
  hip.set(0.03 * run * moving, lerp(0.955, 0.895, run * moving) - 0.03 * moving * (1 - run) + bob + 0.004 * Math.sin(w.t * 1.7) * (1 - moving), sway);
  // in the air: knees up, hips over the feet
  hip.y -= air * 0.06;
  let lean = 0.04 + 0.17 * run * moving + air * 0.08;
  const feet = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 2; i++) {
    const p = (w.ph + i * 0.5) % 1;
    let x, y = 0, rz = 0;
    if (p < duty) x = lerp(A, -A, p / duty);
    else {
      const s = (p - duty) / (1 - duty);
      x = lerp(-A, A, s * s * (3 - 2 * s));
      y = lerp(0.085, 0.27, run) * Math.sin(Math.PI * Math.pow(s, lerp(1, 0.6, run))) * moving;
      rz = lerp(-0.3 - 0.45 * run, 0.12, s) * moving;
    }
    if (air > 0.01) {
      x = lerp(x, i === 0 ? 0.12 : -0.16, air);
      y = lerp(y, i === 0 ? 0.22 : 0.3, air);
      rz = lerp(rz, -0.25, air);
    }
    feet[i * 3] = x;
    feet[i * 3 + 1] = y;
    feet[i * 3 + 2] = rz;
  }

  // --- swimming: treading water when still, breaststroke when going ----------
  // (the pose's floor is FLOAT under the surface)
  hipS.set(lerp(0, -0.1, swimMove), lerp(0.86, 1.0, swimMove) + 0.02 * Math.sin(w.t * 2.2), 0);
  const leanS = lerp(0.14, 1.12, swimMove);
  hip.lerp(hipS, swim);
  lean = lerp(lean, leanS, swim);

  // --- torso ------------------------------------------------------------------
  // (the shoulders turn against the hips as the arms swing)
  const tw = 0.1 * Math.cos(TAU * w.ph) * moving * land;
  up.set(Math.sin(lean), Math.cos(lean), 0);
  right.set(Math.sin(tw), 0, Math.cos(tw));
  right.addScaledVector(up, -right.dot(up)).normalize();
  fwd.crossVectors(up, right).normalize();
  chest.copy(hip).addScaledVector(up, DIM.torso);
  m4.makeBasis(fwd, up, right);
  r.torso.position.copy(hip);
  r.torso.quaternion.setFromRotationMatrix(m4);
  // head level, looking a little into the turn
  r.head.position.copy(chest).addScaledVector(up, DIM.neck + 0.03).addScaledVector(fwd, 0.015);
  r.head.quaternion.setFromRotationMatrix(m4);
  q1.setFromAxisAngle(YAX, clamp(w.turn * 0.12, -0.5, 0.5));
  r.head.quaternion.multiply(q1);
  q1.setFromAxisAngle(ZAX, lean * lerp(0.85, 0.95, swim) - 0.05);
  r.head.quaternion.multiply(q1);

  // --- arms -------------------------------------------------------------------
  for (let i = 0; i < 2; i++) {
    const sgn = i === 0 ? -1 : 1;
    const arm = r.arm[i];
    sh.copy(chest).addScaledVector(right, sgn * DIM.shoulder).addScaledVector(up, -0.045);
    // walking: hanging, swinging against the leg on this side (running:
    // elbows bent, pumping)
    const sw = A > 0.01 ? -feet[i * 3] / A : 0;
    hand.set(
      sh.x + (sw * lerp(0.17, 0.3, run) * moving + 0.03 + 0.14 * run * moving),
      sh.y - lerp(0.56, 0.33, run * moving),
      sh.z + sgn * (0.075 - 0.05 * run * moving)
    );
    if (air > 0.01) hand.add(gx.set(0.05, 0.16, sgn * 0.12).multiplyScalar(air));
    // swimming: sculling at the surface, or the breaststroke pull
    const a = w.stroke * TAU;
    const out = Math.max(0, Math.sin(a));
    handS.copy(chest)
      .addScaledVector(fwd, lerp(0.3, 0.42 + 0.2 * Math.cos(a), swimMove))
      .addScaledVector(up, lerp(-0.32, -0.1 - 0.06 * out, swimMove))
      .addScaledVector(right, sgn * lerp(0.26 + 0.12 * Math.sin(w.t * 2.8 + i * Math.PI), 0.1 + 0.24 * out, swimMove));
    hand.lerp(handS, swim);
    pole.set(lerp(-1, -0.2, swim), lerp(-0.25, -1, swim), sgn * lerp(0.45, 1, swim));
    r.ik(sh, hand, DIM.upper, DIM.fore, pole, el);
    dir.subVectors(hand, el).normalize();
    wrist.copy(el).addScaledVector(dir, DIM.fore);
    r.place(arm.upper, sh, el);
    r.place(arm.sleeve, sh, el);
    r.place(arm.fore, el, wrist);
    r.place(arm.cuff, gx.copy(wrist).addScaledVector(dir, -0.04), wrist);
    arm.shoulder.position.copy(sh);
    arm.elbow.position.copy(el);
    // a loose fist, thumb forward, the back of the hand out to the side
    gx.copy(dir);
    gz.set(sgn < 0 ? 1 : -1, 0, 0);
    gz.addScaledVector(gx, -gz.dot(gx));
    if (gz.lengthSq() < 1e-4) gz.set(0, 0, sgn);
    gz.normalize();
    gy.crossVectors(gz, gx).normalize();
    gz.crossVectors(gx, gy);
    m4.makeBasis(gx, gy, gz);
    arm.glove.quaternion.setFromRotationMatrix(m4);
    arm.glove.position.copy(wrist).addScaledVector(gx, 0.07).addScaledVector(gy, -0.035);
  }

  // --- legs -------------------------------------------------------------------
  for (let i = 0; i < 2; i++) {
    const sgn = i === 0 ? -1 : 1;
    const leg = r.leg[i];
    hj.copy(hip).addScaledVector(right, sgn * DIM.hip).addScaledVector(up, -0.02);
    ank.set(feet[i * 3] - 0.05, feet[i * 3 + 1] + 0.095, sgn * 0.1 + hip.z * 0.3);
    // swimming: frog kick behind (or legs cycling under you, treading water)
    const k = w.stroke * TAU + Math.PI;
    const draw = Math.max(0, Math.sin(k));
    ankS.set(
      lerp(0.1 * Math.sin(w.t * 3.4 + i * Math.PI), hip.x - 0.78 + 0.3 * draw, swimMove),
      lerp(0.22 + 0.09 * Math.cos(w.t * 3.4 + i * Math.PI), hip.y - 0.16 + 0.04 * draw, swimMove),
      sgn * lerp(0.2, 0.12 + 0.2 * draw, swimMove)
    );
    ank.lerp(ankS, swim);
    pole.set(lerp(1, 0.1, swim), lerp(0.1, -1, swim), sgn * lerp(0.15, 0.6, swim));
    r.ik(hj, ank, DIM.thigh, DIM.shin, pole, kn);
    dir.subVectors(ank, kn).normalize();
    an.copy(kn).addScaledVector(dir, DIM.shin);
    r.place(leg.thigh, hj, kn);
    r.place(leg.shorts, hj, kn);
    r.place(leg.shin, kn, an);
    leg.knee.position.copy(kn);
    leg.hipJ.position.copy(hj);
    leg.foot.position.set(an.x + 0.06, an.y - 0.045, an.z);
    // (swimming: toes pointed back)
    leg.foot.rotation.set(0, 0, lerp(feet[i * 3 + 2], lerp(-0.2, -1.3, swimMove), swim));
  }
}

// Your own walker: moves with the controls (relative to the camera), follows
// the ground, steps up kerbs and rocks, can't walk up walls, wades, swims and
// jumps. env: { ground(x, z, y) -> height underfoot, water(x, z) -> surface
// height, push(x, z, y, out) -> pushes (x, z) out of anything solid nearby }
export class Walker {
  constructor(scene, look) {
    this.rider = new Rider(look);
    this.group = this.rider.group;
    scene.add(this.group);
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.v = 0;
    this.vy = 0;
    this.mode = 0;
    this.turn = 0;
    this.depth = 0;
    this.grounded = true;
    this._o = { x: 0, z: 0 };
  }

  place(x, y, z, yaw) {
    this.pos.set(x, y, z);
    this.yaw = yaw;
    this.v = this.vy = 0;
    this.group.position.copy(this.pos);
    this.group.rotation.set(0, yaw, 0);
  }

  // inp: { fwd, side (-1..1), run, jump }, camYaw: which way the camera faces
  update(dt, inp, camYaw, env) {
    const P = this.pos;
    const swim = this.mode === 1;
    // where the controls point, from the camera's point of view
    const fx = Math.cos(camYaw), fz = -Math.sin(camYaw);
    const rx = Math.sin(camYaw), rz = Math.cos(camYaw);
    let dx = fx * inp.fwd + rx * inp.side;
    let dz = fz * inp.fwd + rz * inp.side;
    const mag = Math.min(1, Math.hypot(dx, dz));
    let want = 0;
    const y0 = this.yaw;
    if (mag > 0.05) {
      const goal = Math.atan2(-dz, dx);
      const diff = wrapAngle(goal - this.yaw);
      // turn to face the way you're going (a sharp turn slows you down first)
      this.yaw += diff * (1 - Math.exp(-dt * (swim ? 5 : 11)));
      const top = swim ? (inp.run ? SWIM_FAST : SWIM) : inp.run ? RUN : WALK;
      want = top * mag * clamp(1.2 - Math.abs(diff) / 1.6, 0.15, 1);
      // wading: the water holds you back
      if (!swim && this.depth > 0.25) want *= lerp(1, 0.45, clamp((this.depth - 0.25) / 1, 0, 1));
    }
    this.turn = wrapAngle(this.yaw - y0) / Math.max(dt, 1e-4);
    const acc = this.grounded || swim ? (want > this.v ? 9 : 14) : 1.5;
    this.v += clamp(want - this.v, -acc * dt, acc * dt);
    // move, unless that walks into a wall or up a cliff
    const hx = Math.cos(this.yaw), hz = -Math.sin(this.yaw);
    const step = this.v * dt;
    const footY = P.y;
    const tryMove = (nx, nz) => {
      const g = env.ground(nx, nz, footY + 1.2);
      if (swim) {
        const wl = env.water(nx, nz);
        return g <= wl + CLIMB_OUT ? g : null;
      }
      return g - footY <= STEP ? g : null;
    };
    if (Math.abs(step) > 1e-5) {
      let nx = P.x + hx * step, nz = P.z + hz * step;
      let g = tryMove(nx, nz);
      if (g === null) {
        // slide along whatever's in the way
        if ((g = tryMove(nx, P.z)) !== null) nz = P.z;
        else if ((g = tryMove(P.x, nz)) !== null) nx = P.x;
      }
      if (g === null) this.v *= 0.3;
      else {
        P.x = nx;
        P.z = nz;
      }
    }
    // out of the way of the craft (and anything else that is solid)
    const o = this._o;
    o.x = P.x;
    o.z = P.z;
    if (env.push && env.push(P.x, P.z, P.y, o)) {
      P.x = o.x;
      P.z = o.z;
    }
    P.x = clamp(P.x, -2900, 2900);
    P.z = clamp(P.z, -2900, 2900);
    // up and down: the ground, the water, a jump
    const g = env.ground(P.x, P.z, P.y + 1.2);
    const wl = env.water(P.x, P.z);
    this.depth = wl - g;
    const deep = this.depth > (swim ? WADE - 0.15 : WADE);
    if (deep) {
      // afloat: the pose's floor rides FLOAT under the surface
      const fy = wl - FLOAT;
      if (this.mode === 2 && P.y > fy + 0.2) {
        // jumped in: fall till you hit the water
        this.vy -= G * dt;
        P.y += this.vy * dt;
      } else {
        this.mode = 1;
        this.vy = 0;
        P.y = damp(P.y, Math.max(fy, g), 0.18, dt);
      }
      this.grounded = false;
    } else {
      if (inp.jump && this.grounded) {
        this.vy = 4.4;
        this.grounded = false;
      }
      // (coming out of the water: step up onto the bottom or the ledge)
      if (this.mode === 1) P.y = Math.max(P.y, g - 0.05);
      this.vy -= G * dt;
      P.y += this.vy * dt;
      if (P.y <= g) {
        P.y = g;
        this.vy = 0;
        this.grounded = true;
      } else if (this.grounded && this.vy <= 0 && P.y - g < 0.4) {
        // walking downhill: stay on the ground
        P.y = g;
        this.vy = 0;
      } else this.grounded = false;
      this.mode = this.grounded ? 0 : 2;
    }
    this.group.position.copy(P);
    this.group.rotation.set(0, this.yaw, 0);
    poseWalker(this.rider, dt, { v: this.v, mode: this.mode, turn: this.turn });
  }

  // the head, in world space (first person on foot)
  eye(out) {
    this.group.updateMatrixWorld(true);
    return out.copy(this.rider.head.position).add(new THREE.Vector3(0.1, 0.08, 0)).applyMatrix4(this.group.matrixWorld);
  }

  // what everyone else needs to draw you: where, which way, how fast, what
  // you're doing
  pack() {
    const r = (v, n = 2) => +v.toFixed(n);
    return [r(this.pos.x), r(this.pos.y), r(this.pos.z), r(this.yaw, 3), r(this.v), this.mode];
  }

  dispose() {
    this.group.removeFromParent();
    this.rider.dispose();
  }
}
