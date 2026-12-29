// The idle of a big cam.
//
// A race camshaft holds the valves open so long that at idle the engine can
// hardly breathe: it stumbles along on a few lazy, uneven fires, catches,
// barks up a few hundred revs, falls back and does it again, a beat or two
// a second. Every time it catches, the motor twists on its mounts and takes the
// boat with it: the hull rolls away from the crank, the stern squats, the bow
// lifts, and the whole thing hops on the water and rocks back.
//
// This keeps the time of that. `e` is the bark (0..1): the engine sound takes
// its revs and loudness from it (audio.js), and the hull, the motor and the
// air cleaner move with it (boatmodels.js), so what you hear is what you see.
// It fades out as the revs come up off idle: on the gas a cam runs clean.
// Nothing here touches the physics: it is how the boat is drawn, the same on
// your own boat and on everybody else's.

import { clamp, smoothstep } from './util.js';

const STEP = 1 / 120;

export class Lope {
  // k: how big a cam; seed: so two boats side by side do not rock in step;
  // every: seconds from one bark to the next
  constructor(k = 1, seed = Math.random() * 1000, every = 0.86) {
    this.k = k;
    this.every = every;
    this.w = Math.max(0.5, every / 0.86); // (a quicker beat is a shorter bark)
    this.s = (seed * 9301 + 49297) % 233280;
    this.t = (0.35 + this.rnd() * 0.6) * every; // time into this beat
    this.len = every; // how long this beat lasts
    this.amp = 1; // how hard this one barks
    this.q = 1; // how much of it there is (1 at idle, 0 on the gas)
    this.e = 0; // the bark
    this.eS = 0; // (the bark, lagging: the difference is the kick)
    this.beat = 0; // 1 on the frame a bark starts
    this.roll = this.rollV = 0;
    this.pitch = this.pitchV = 0;
    this.heave = this.heaveV = 0;
    this.rock = 0; // the motor on its mounts, rad about the crank
    this.buzz = 0; // (and its shiver between barks)
    this.ph = this.rnd() * 6.28;
  }

  rnd() {
    this.s = (this.s * 9301 + 49297) % 233280;
    return this.s / 233280;
  }

  // rn: revs above idle (0..1); on: the engine is running; still: 1 sitting
  // still, down to 0 under way (the motor still lopes, the hull stops hopping)
  update(dt, rn = 0, on = true, still = 1) {
    this.beat = 0;
    const want = on ? 1 - smoothstep(0.035, 0.2, rn) : 0;
    this.q += (want - this.q) * Math.min(1, dt * (want > this.q ? 2.2 : 9));
    let left = Math.min(dt, 0.1);
    while (left > 1e-5) {
      const h = Math.min(STEP, left);
      left -= h;
      this.t += h;
      if (this.t >= this.len) {
        // the next one: never quite on the beat, never quite as hard
        this.t -= this.len;
        this.len = this.every * (0.9 + 0.2 * this.rnd());
        this.amp = 0.78 + 0.22 * this.rnd();
        this.beat = this.q > 0.2 ? 1 : 0;
      }
      // it catches fast, holds for a moment and dies away slower
      const t = this.t / this.w;
      const e = smoothstep(0, 0.085, t) * (1 - smoothstep(0.15, 0.4, t)) * this.amp * this.q;
      this.e = e;
      this.eS += (e - this.eS) * Math.min(1, h / (0.1 * this.w));
      const kick = (e - this.eS) * this.k * still; // + as it catches, - as it falls away
      // the hull on the water: three soft springs it kicks
      this.rollV += (-170 * this.roll - 5.6 * this.rollV + 15 * kick) * h;
      this.roll += this.rollV * h;
      this.pitchV += (-120 * this.pitch - 6.5 * this.pitchV + 6.4 * kick) * h;
      this.pitch += this.pitchV * h;
      this.heaveV += (-210 * this.heave - 8 * this.heaveV + 19 * Math.max(kick, -0.3 * this.k)) * h;
      this.heave += this.heaveV * h;
    }
    // the motor on its mounts: over with each bark, and a shiver all the time
    this.ph += dt * (44 + 30 * this.e);
    this.buzz = (Math.sin(this.ph) * 0.6 + Math.sin(this.ph * 0.37 + 1.3) * 0.4) * this.q;
    this.rock = this.k * (0.05 * (this.e - 0.35 * this.eS) + 0.006 * this.buzz);
    return this;
  }

  // put the rock on a group that has just been placed where the physics has it
  // (its x points at the bow, y up, z to starboard)
  pose(g) {
    if (this.q < 0.004 && Math.abs(this.roll) < 1e-4 && Math.abs(this.heave) < 1e-4) return;
    g.rotateX(clamp(this.roll, -0.12, 0.12));
    g.rotateZ(clamp(this.pitch, -0.08, 0.08));
    g.position.y += clamp(this.heave, -0.08, 0.1);
    g.updateMatrixWorld(true);
  }
}
