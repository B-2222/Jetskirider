// Headless 4WD checks on made-up ground: settle, drive, climb, steps,
// articulation, diff locks, braking, water. Prints a line per test and a
// PASS/FAIL. Run: node tools/car-test.mjs [test]
import { CarPhysics } from '../src/carphysics.js';
import { LC80 } from '../src/cars.js';

const DT = 1 / 240;
const DEG = Math.PI / 180;

function world(h, mu = () => 0.85, water = () => -1e9, rr = 0.02) {
  return {
    groundAt: (x, z) => h(x, z),
    carGround(x, z, o) {
      o.h = h(x, z);
      o.mu = mu(x, z);
      o.rr = rr;
      o.kind = 'dirt';
      return o;
    },
    carWater: (x, z) => water(x, z),
  };
}

function sim(W, { x = 0, z = 0, yaw = 0, t = 10, ctrl = () => ({}), low = false, lock = 0, every = 0, log = null, spec = LC80 } = {}) {
  const p = new CarPhysics(spec, W);
  p.reset(x, z, yaw);
  p.low = low;
  p.lock = lock;
  const n = Math.round(t / DT);
  let maxRoll = 0, maxPitch = 0, minUy = 1;
  for (let i = 0; i < n; i++) {
    const time = i * DT;
    Object.assign(p.ctrl, { throttle: 0, brake: 0, steer: 0, handbrake: 0 }, ctrl(time, p));
    p.step(DT);
    const T = p.tele;
    maxRoll = Math.max(maxRoll, Math.abs(T.roll));
    maxPitch = Math.max(maxPitch, Math.abs(T.pitch));
    minUy = Math.min(minUy, T.uy);
    if (log && every && i % Math.round(every / DT) === 0) log(time, p);
    if (!Number.isFinite(p.px + p.py + p.pz + p.vx)) throw new Error('blew up at ' + time.toFixed(2));
  }
  return { p, maxRoll, maxPitch, minUy };
}

const flat = world(() => 0);
const road = world(() => 0, () => 0.9, () => -1e9, 0.013);
const out = [];
const check = (name, ok, msg) => {
  out.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(26)} ${msg}`);
};
const only = process.argv[2];
const want = (n) => !only || only === n;
const fmt = (v, d = 2) => v.toFixed(d);
const wheelsLine = (p) => p.wheels.map((w) => `${w.contact ? '#' : '.'}${fmt(w.d, 2)}/${fmt(w.fz / 1000, 1)}k`).join(' ');

// 1. it settles at its ride height, level, on four wheels
if (want('settle')) {
  const { p } = sim(flat, { t: 4 });
  const h = p.py;
  const okH = Math.abs(h - LC80.car.cgH) < 0.03;
  const okW = p.wheels.every((w) => w.contact && Math.abs(w.fz - w.W) / w.W < 0.05);
  check('settle', okH && okW && p.tele.speed < 0.05, `cg ${fmt(h, 3)} m  ${wheelsLine(p)}  v ${fmt(p.tele.speed, 3)}`);
}

// 2. flat out on a flat road: pace and top speed
if (want('drive')) {
  const marks = {};
  const { p } = sim(road, {
    t: 60,
    ctrl: () => ({ throttle: 1 }),
    every: 0.5,
    log: (t, p) => {
      const kmh = p.tele.speed * 3.6;
      for (const m of [60, 100, 130]) if (!marks[m] && kmh >= m) marks[m] = t;
    },
  });
  const top = p.tele.speed * 3.6;
  check('drive', top > 125 && top < 160 && marks[100] > 14 && marks[100] < 26, `0-60 ${fmt(marks[60] || 0, 1)} s  0-100 ${fmt(marks[100] || 0, 1)} s  top ${fmt(top, 0)} km/h  gear ${p.gear}  rpm ${fmt(p.rpm, 0)}`);
}

// 3. braking from 80 km/h
if (want('brake')) {
  let start = null, stop = null;
  sim(flat, {
    t: 40,
    ctrl: (t, p) => {
      if (start === null && p.tele.speed * 3.6 >= 80) start = { x: p.px, t };
      if (start && !stop && p.tele.speed < 0.3) stop = { x: p.px, t };
      return stop ? {} : start ? { brake: 1 } : { throttle: 1 };
    },
  });
  const dist = stop ? stop.x - start.x : 999;
  check('brake', dist > 22 && dist < 50, `80-0 in ${fmt(dist, 1)} m, ${stop ? fmt(stop.t - start.t, 1) : '?'} s`);
}

// 4. turning circle and a hard corner at speed (no rollover on flat dirt)
if (want('turn')) {
  const { p, maxRoll } = sim(flat, { t: 12, ctrl: (t) => ({ throttle: 0.25, steer: 1 }) });
  const r = Math.abs(p.tele.speed / (p.tele.yawRate || 1e-6));
  const { maxRoll: roll2, minUy } = sim(flat, { t: 16, ctrl: (t, p) => (t < 8 ? { throttle: 1 } : { throttle: 0.6, steer: 1 }) });
  check('turn', r > 5 && r < 9 && minUy > 0.5, `circle radius ${fmt(r, 1)} m  slow roll ${fmt(maxRoll / DEG, 1)} deg  fast corner roll ${fmt(roll2 / DEG, 1)} deg`);
}

// 5. a steep climb from a standstill, low range
const ramp = (deg, foot = 8) => {
  const k = Math.tan(deg * DEG);
  return world((x) => {
    if (x < 6) return 0;
    const s = x - 6;
    const h = s < foot ? (k * s * s) / (2 * foot) : (k * foot) / 2 + k * (s - foot);
    return Math.min(40, h);
  });
};
if (want('climb')) {
  // (an open centre diff gives the back the same torque as the light front:
  // steep climbs need the centre locked, like the real thing)
  for (const [deg, low, lock, ok] of [[20, false, 0, true], [32, true, 0, false], [32, true, 1, true], [36, true, 3, true], [45, true, 3, false]]) {
    const { p } = sim(ramp(deg), { t: 30, low, lock, ctrl: () => ({ throttle: 1 }) });
    const climbed = p.py - LC80.car.cgH;
    const okv = (climbed > 8) === ok;
    check(`climb ${deg} ${low ? 'LOW' : 'HIGH'} ${['open', 'C', 'C+R', 'all'][lock]}${ok ? '' : ' (fails)'}`, okv, `rose ${fmt(climbed, 1)} m  speed ${fmt(p.tele.speed * 3.6, 1)} km/h  rpm ${fmt(p.rpm, 0)}`);
  }
}

// 6. stopped on a steep hill, brakes off the gas: stays put
if (want('hold')) {
  const W = world((x) => x * Math.tan(25 * DEG));
  const { p } = sim(W, { x: 12, t: 10, low: true, ctrl: () => ({}) });
  const moved = Math.abs(p.px - 12);
  check('hold on a hill', moved < 0.6, `moved ${fmt(moved, 2)} m`);
  // and crawling down in low range holds a slow pace off the gas
  const down = world((x) => Math.max(0, (60 - x) * Math.tan(28 * DEG)));
  const { p: q } = sim(down, { x: 10, t: 12, low: true, ctrl: (t) => (t < 1 ? { throttle: 0.5 } : {}) });
  check('low range descent', q.tele.speed < 3.5, `28 deg down hill off the gas: ${fmt(q.tele.speed * 3.6, 1)} km/h`);
}

// 7. a step up: crawls it in low range
if (want('step')) {
  for (const hgt of [0.25, 0.4]) {
    const W = world((x) => (x > 5 ? hgt : 0));
    const { p } = sim(W, { t: 15, low: true, lock: 3, ctrl: () => ({ throttle: 0.7 }) });
    check(`step ${hgt} m`, p.px > 10, `x ${fmt(p.px, 1)}  y ${fmt(p.py, 2)}`);
  }
}

// 8. articulation: one wheel up on a block; all four stay down
if (want('flex')) {
  const W = world((x, z) => (x > 0.8 && x < 2.2 && z < 0 ? 0.32 : 0));
  const { p } = sim(W, { t: 5 });
  const T = p.tele;
  check('flex', p.wheels.every((w) => w.contact), `${wheelsLine(p)}  roll ${fmt(T.roll / DEG, 1)}  pitch ${fmt(T.pitch / DEG, 1)}`);
}

// 9. diff locks: the whole left side on ice (mud, wet clay) on a 6 deg climb
if (want('locks')) {
  const tan = Math.tan(6 * DEG);
  const W = world(
    (x) => Math.max(0, x * tan),
    (x, z) => (z < 0 ? 0.05 : 0.85)
  );
  const res = [];
  for (const lock of [0, 1, 2, 3]) {
    const { p } = sim(W, { t: 8, low: true, lock, ctrl: () => ({ throttle: 0.8 }) });
    res.push(p.px);
  }
  check('diff locks', res[0] < 1 && res[1] < 1 && res[2] > 6 && res[3] > 6, `x after 8 s: open ${fmt(res[0])}  centre ${fmt(res[1])}  +rear ${fmt(res[2])}  all ${fmt(res[3])}`);
}

// 10. cross axle: diagonal holes, open diffs spin, lockers walk out
if (want('crossaxle')) {
  const W = world((x, z) => {
    if (z < -0.3 && x > 0.4 && x < 2.4) return -0.6 + Math.max(0, (x - 1.6) * 0.75);
    if (z > 0.3 && x > -2.6 && x < -0.6) return -0.6 + Math.max(0, (x + 1.4) * 0.75);
    return 0;
  });
  const r = [];
  for (const lock of [0, 3]) {
    const { p } = sim(W, { t: 12, low: true, lock, ctrl: () => ({ throttle: 0.8 }) });
    r.push(p);
  }
  check('cross axle', r[1].px > r[0].px + 1, `open x ${fmt(r[0].px)}  locked x ${fmt(r[1].px)}  locked wheels ${wheelsLine(r[1])}`);
}

// 11. a creek: slows, keeps going; deep water drowns the engine
if (want('water')) {
  const bed = world((x) => -0.6 * Math.max(0, Math.min(1, (x - 10) / 1.5, (30 - x) / 1.5)), () => 0.8, () => -0.05);
  const { p } = sim(bed, { t: 20, ctrl: () => ({ throttle: 0.5 }) });
  const deep = world((x) => (x > 10 ? -Math.min(2.5, (x - 10) * 0.2) : 0), () => 0.8, () => -0.05);
  const { p: q } = sim(deep, { t: 25, ctrl: () => ({ throttle: 0.4 }) });
  check('water', p.px > 32 && !p.drowned && q.drowned, `creek: x ${fmt(p.px, 1)} drowned ${p.drowned}  deep: drowned ${q.drowned} at x ${fmt(q.px, 1)}`);
}

// 12. a jump and landing
if (want('jump')) {
  const W = world((x) => (x > 20 && x < 26 ? (x - 20) * 0.25 : x >= 26 && x < 27 ? 1.5 - (x - 26) * 1.5 : 0));
  let air = 0;
  const { p, minUy } = sim(W, {
    t: 14,
    ctrl: (t, p) => {
      if (p.tele.airborne) air = Math.max(air, p.tele.airTime);
      return { throttle: p.px < 15 ? 1 : 0.3 };
    },
  });
  check('jump', minUy > 0.6 && p.wheels.every((w) => w.contact), `air ${fmt(air, 2)} s  landed upright ${fmt(minUy, 2)}  ${wheelsLine(p)}`);
}

// 13. performance: steps per millisecond
if (want('perf')) {
  const W = world((x, z) => Math.sin(x * 0.3) * 0.4 + Math.sin(z * 0.23) * 0.3);
  const t0 = performance.now();
  sim(W, { t: 30, ctrl: () => ({ throttle: 0.6, steer: 0.3 }) });
  const ms = performance.now() - t0;
  const per = ms / (30 / DT);
  check('perf', per < 0.03, `${fmt(per * 1000, 1)} us per step (${fmt(per * 240, 2)} ms per second of driving)`);
}

const bad = out.filter((o) => !o).length;
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
