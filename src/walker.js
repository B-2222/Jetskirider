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
const poleP = V(), handP = V();

// photo poses: for each arm (left, right) where the hand goes from the
// shoulder [forward, up, out to the side] and which way the elbow points
// [forward, up, out] (null: the arm hangs as usual)
export const POSES = {
  wave: { name: 'Wave', arms: [null, { h: [0.1, 0.36, 0.2], p: [-0.2, -1, 1], wave: 1 }] },
  cheer: { name: 'Cheer', arms: [{ h: [0.08, 0.56, 0.16], p: [0.3, 0, 1] }, { h: [0.08, 0.56, 0.16], p: [0.3, 0, 1] }] },
  flex: { name: 'Flex', arms: [{ h: [0.02, 0.22, 0.26], p: [0, -0.4, 1] }, { h: [0.02, 0.22, 0.26], p: [0, -0.4, 1] }] },
  hips: { name: 'Hands on hips', arms: [{ h: [-0.01, -0.42, 0.13], p: [-0.5, 0, 1] }, { h: [-0.01, -0.42, 0.13], p: [-0.5, 0, 1] }] },
  point: { name: 'Point', arms: [null, { h: [0.55, 0.08, 0.02], p: [0, -1, 0.4] }] },
  crossed: { name: 'Arms crossed', arms: [{ h: [0.22, -0.24, -0.19], p: [0, -1, 0.9] }, { h: [0.24, -0.21, -0.19], p: [0, -1, 0.9] }] },
};
const q1 = new THREE.Quaternion();
const ZAX = new THREE.Vector3(0, 0, 1);
const YAX = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

// st: { v: speed along the way you face (m/s), mode: 0 on the ground, 1
// swimming, 2 in the air, turn: how fast you are turning (rad/s), pose: a
// POSES key for photos }
export function poseWalker(r, dt, st) {
  r.setHands(true);
  const w = r._wk || (r._wk = { ph: 0, run: 0, swim: 0, air: 0, spd: 0, t: 0, turn: 0, stroke: 0, dir: 1, pk: 0, hp: [V(), V()], pp: [V(), V()] });
  const pose = st.pose && POSES[st.pose] && st.mode === 0 ? POSES[st.pose] : null;
  w.pk = damp(w.pk, pose ? 1 : 0, 0.12, dt);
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
  // walking backwards: the same steps the other way
  w.dir = damp(w.dir, (st.v || 0) < -0.05 ? -1 : 1, 0.08, dt);
  // turning on the spot: little steps round
  const shuf = smoothstep(0.5, 1.8, Math.abs(w.turn)) * (1 - moving) * (1 - w.swim) * (1 - w.air);
  // one gait cycle (a step with each foot) gets longer the faster you go
  const cyc = clamp(0.8 + 0.42 * w.spd, 1.0, 3.4);
  if (st.mode !== 2) w.ph = (w.ph + ((w.spd + shuf * 0.85) * dt) / cyc) % 1;
  const duty = lerp(0.6, 0.33, run); // how much of the cycle each foot is down
  const A = cyc * duty * 0.5 * moving * w.dir; // how far ahead and behind the feet go
  const liftK = Math.max(moving, shuf * 0.45);
  const swimMove = smoothstep(0.1, 0.6, w.spd);
  w.stroke = (w.stroke + dt * (0.55 + 0.35 * swimMove)) % 1;

  // --- on the ground: hips, lean, feet ---------------------------------------
  const bob = Math.cos(2 * TAU * (w.ph - duty / 2)) * lerp(0.018, -0.03, run) * moving;
  const sway = -Math.cos(TAU * (w.ph - duty / 2)) * 0.022 * moving * (1 - run);
  hip.set(0.03 * run * moving, lerp(0.992 - 0.02 * moving, 0.9, run * moving) - 0.03 * moving * (1 - run) + bob + 0.004 * Math.sin(w.t * 1.7) * (1 - moving), sway);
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
      y = lerp(0.085, 0.27, run) * Math.sin(Math.PI * Math.pow(s, lerp(1, 0.6, run))) * liftK;
      rz = lerp(-0.3 - 0.45 * run, 0.12, s) * moving * Math.max(0, w.dir);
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
    // a photo pose: the hands ease over to where the pose puts them
    if (w.pk > 0.002) {
      const pa = pose && pose.arms[i];
      if (pa) {
        const h = pa.h;
        const wv = pa.wave ? 0.07 * Math.sin(w.t * 8) : 0;
        handP.copy(sh).addScaledVector(fwd, h[0]).addScaledVector(up, h[1]).addScaledVector(right, sgn * (h[2] + wv));
        poleP.set(0, 0, 0).addScaledVector(fwd, pa.p[0]).addScaledVector(up, pa.p[1]).addScaledVector(right, sgn * pa.p[2]);
      } else {
        handP.copy(hand);
        poleP.copy(pole);
      }
      const k = 1 - Math.exp(-dt / 0.1);
      if (w.pk < 0.05 && !pose) {
        w.hp[i].copy(hand);
        w.pp[i].copy(pole);
      } else {
        w.hp[i].lerp(handP, k);
        w.pp[i].lerp(poleP, k);
      }
      hand.copy(w.hp[i]);
      pole.copy(w.pp[i]);
    } else {
      w.hp[i].copy(hand);
      w.pp[i].copy(pole);
    }
    r.ik(sh, hand, DIM.upper, DIM.fore, pole, el);
    dir.subVectors(hand, el).normalize();
    wrist.copy(el).addScaledVector(dir, DIM.fore);
    r.setArm(i, sh, el, wrist);
    // a relaxed hand, thumb forward, the back of the hand out to the side
    gx.copy(dir);
    gz.set(sgn < 0 ? 1 : -1, 0, 0);
    gz.addScaledVector(gx, -gz.dot(gx));
    if (gz.lengthSq() < 1e-4) gz.set(0, 0, sgn);
    gz.normalize();
    gy.crossVectors(gz, gx).normalize();
    gz.crossVectors(gx, gy);
    m4.makeBasis(gx, gy, gz);
    arm.hand.quaternion.setFromRotationMatrix(m4);
    arm.hand.position.copy(wrist);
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
    r.setLeg(i, hj, kn, an);
    leg.foot.position.set(an.x + 0.06, an.y - 0.045, an.z);
    // (swimming: toes pointed back)
    leg.foot.rotation.set(0, 0, lerp(feet[i * 3 + 2], lerp(-0.2, -1.3, swimMove), swim));
  }
}

// Your own walker: moves with the controls (relative to the camera), follows
// the ground, steps up kerbs and rocks, can't walk up walls, wades, swims and
// jumps. env: { ground(x, z, y) -> height underfoot, water(x, z) -> surface
// height, push(x, z, y, out) -> pushes (x, z) out of anything solid nearby,
// blocked(x, z, y, dx, dz) -> true where a step of (dx, dz) to (x, z) with
// your feet at y would walk into something (only aboard a boat: aboard.js) }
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
    this.lift = 0; // (a step up, eased out so the body doesn't jump)
    this.turnV = 0;
    this.pose = null; // (a photo pose)
    this._o = { x: 0, z: 0 };
  }

  place(x, y, z, yaw) {
    this.pos.set(x, y, z);
    this.yaw = yaw;
    this.v = this.vy = this.lift = this.turnV = 0;
    this.group.position.copy(this.pos);
    this.group.rotation.set(0, yaw, 0);
  }

  // inp: { fwd, side (-1..1), run, jump, tank }, camYaw: which way the camera
  // faces. Normally you walk the way you push, seen from the camera (hold D:
  // turn and walk to the right). tank (first person): W and S walk forward
  // and back, A and D turn.
  update(dt, inp, camYaw, env) {
    const P = this.pos;
    const swim = this.mode === 1;
    // where the controls point, from the camera's point of view
    const fx = Math.cos(camYaw), fz = -Math.sin(camYaw);
    const rx = Math.sin(camYaw), rz = Math.cos(camYaw);
    let want = 0;
    const y0 = this.yaw;
    const top = swim ? (inp.run ? SWIM_FAST : SWIM) : inp.run ? RUN : WALK;
    if (inp.tank) {
      // A and D turn (eased in and out), W forward, S back (a walk at most)
      const tw = -clamp(inp.side, -1, 1) * (swim ? 1.6 : 2.6);
      this.turnV += clamp(tw - this.turnV, -14 * dt, 14 * dt);
      this.yaw += this.turnV * dt;
      const f = clamp(inp.fwd, -1, 1);
      want = f >= 0 ? top * f : Math.max(f * (swim ? SWIM : WALK) * 0.7, -1.3);
    } else {
      this.turnV = 0;
      const dx = fx * inp.fwd + rx * inp.side;
      const dz = fz * inp.fwd + rz * inp.side;
      const mag = Math.min(1, Math.hypot(dx, dz));
      if (mag > 0.05) {
        const goal = Math.atan2(-dz, dx);
        const diff = wrapAngle(goal - this.yaw);
        // turn to face the way you're going: quick, but a body can only
        // swing round so fast (slower when running or swimming), and a
        // sharp turn slows you down first
        const maxT = swim ? 3 : lerp(9, 6.5, clamp((Math.abs(this.v) - WALK) / (RUN - WALK), 0, 1));
        this.yaw += clamp(diff * 9, -maxT, maxT) * dt;
        want = top * mag * clamp(1.25 - Math.abs(diff) / 1.5, 0.12, 1);
      }
    }
    // wading: the water holds you back
    if (!swim && this.depth > 0.25) want *= lerp(1, 0.45, clamp((this.depth - 0.25) / 1, 0, 1));
    this.yaw = wrapAngle(this.yaw);
    this.turn = wrapAngle(this.yaw - y0) / Math.max(dt, 1e-4);
    const acc = this.grounded || swim ? (Math.abs(want) > Math.abs(this.v) && want * this.v >= 0 ? 9 : 14) : 1.5;
    this.v += clamp(want - this.v, -acc * dt, acc * dt);
    // move, unless that walks into a wall or up a cliff
    const hx = Math.cos(this.yaw), hz = -Math.sin(this.yaw);
    const step = this.v * dt;
    const footY = P.y;
    const tryMove = (nx, nz) => {
      // (something solid at body height: a console, a windscreen, a cabin wall)
      if (env.blocked && env.blocked(nx, nz, footY, nx - P.x, nz - P.z)) return null;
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
        else if (env.blocked) {
          // (aboard a boat, where nothing runs square: round it to whichever
          // side is open, a little or a lot)
          for (const a of [0.7, -0.7, 1.35, -1.35]) {
            const k = step * Math.cos(a);
            const tx = P.x + Math.cos(this.yaw + a) * k, tz = P.z - Math.sin(this.yaw + a) * k;
            if ((g = tryMove(tx, tz)) !== null) {
              nx = tx;
              nz = tz;
              break;
            }
          }
        }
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
        // (a kerb or a rock stepped up onto: the body eases up)
        if (this.grounded && g - P.y > 0.06) this.lift -= g - P.y;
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
    this.lift = this.mode === 0 ? damp(this.lift, 0, 0.07, dt) : 0;
    this.group.position.set(P.x, P.y + this.lift, P.z);
    this.group.rotation.set(0, this.yaw, 0);
    poseWalker(this.rider, dt, { v: this.v, mode: this.mode, turn: this.turn });
  }

  // standing for a photo (the world holds still): settle into the pose
  hold(dt) {
    poseWalker(this.rider, dt, { v: 0, mode: this.mode, turn: 0, pose: this.pose });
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
