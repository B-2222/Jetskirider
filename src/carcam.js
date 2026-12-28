// The chase camera's extra moves for a 4WD. A camera bolted rigidly behind a
// car makes it look like it is standing still while the world slides past:
// here the car pulls away a little when it accelerates and comes back at you
// when it brakes, the view opens into a corner, and rough ground and speed
// shake it a touch. Pure numbers (main.js's updateCamera uses them), so the
// other craft's cameras are untouched.
import { clamp, damp, smoothstep } from './util.js';

const NONE = { pull: 0, side: 0, rough: 0, lift: 0 };

// c: the game's camera state (this.cam); T: the 4WD's telemetry
export function carChase(c, T, dt, snap) {
  const s = c.car || (c.car = { v: T.u, acc: 0, pull: 0, side: 0, rough: 0, crawl: 0, out: { pull: 0, side: 0, rough: 0, lift: 0 } });
  if (snap || !(dt > 0)) {
    s.v = T.u;
    s.acc = s.pull = s.side = s.rough = 0;
    s.crawl = T.low && T.speed < 4 ? 1 : 0;
  } else {
    // crawling (low range, walking pace): the camera comes down and in close,
    // so you see the wheels climb and the axles twist
    s.crawl = damp(s.crawl, T.low ? 1 - smoothstep(4, 9, T.speed) : 0, 0.9, dt);
    // how hard it is accelerating or braking (smoothed: bumps jolt the speed)
    const a = clamp((T.u - s.v) / dt, -14, 14);
    s.v = T.u;
    s.acc = damp(s.acc, a, 0.22, dt);
    s.pull = damp(s.pull, clamp(s.acc * 0.17, -1.0, 1.1), 0.4, dt);
    // into the corner: the way it is turning (left is positive)
    s.side = damp(s.side, clamp(-T.yawRate * 2.1, -1.35, 1.35) * smoothstep(3, 9, T.speed), 0.32, dt);
    // rough ground: how fast the suspension is working
    let r = 0;
    const ws = T.wheels;
    if (ws) for (const w of ws) if (w.contact) r += Math.min(3, Math.abs(w.dv || 0));
    s.rough = damp(s.rough, r / 4, 0.12, dt);
  }
  const o = s.out;
  o.pull = s.pull - 1.1 * s.crawl;
  o.lift = -0.6 * s.crawl;
  o.side = s.side;
  o.rough = clamp(s.rough * 0.035, 0, 0.03) * smoothstep(2, 10, T.speed);
  return o;
}

export const NO_CAR_CAM = NONE;
