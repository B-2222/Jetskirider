// Headless 4WD checks on made-up ground: settle, drive, climb, steps,
// articulation, diff locks, braking, water. Prints a line per test and a
// PASS/FAIL. Run: node tools/car-test.mjs [test]
import { CarPhysics } from '../src/carphysics.js';
import { LC80, GQ, TROPHY } from '../src/cars.js';
import { applyTune } from '../src/tune.js';

const DT = 1 / 240;
const DEG = Math.PI / 180;

function world(h, mu = () => 0.85, water = () => -1e9, rr = 0.02, kind = 'dirt') {
  return {
    groundAt: (x, z) => h(x, z),
    carGround(x, z, o) {
      o.h = h(x, z);
      o.mu = mu(x, z);
      o.rr = rr;
      o.kind = kind;
      return o;
    },
    carWater: (x, z) => water(x, z),
  };
}

function sim(W, { x = 0, z = 0, yaw = 0, t = 10, ctrl = () => ({}), low = false, lock = null, every = 0, log = null, spec = LC80, setup = null } = {}) {
  const p = new CarPhysics(spec, W);
  p.reset(x, z, yaw);
  p.low = low;
  if (lock !== null) p.lock = lock;
  if (setup) setup(p);
  const n = Math.round(t / DT);
  let maxRoll = 0, maxPitch = 0, minUy = 1;
  for (let i = 0; i < n; i++) {
    const time = i * DT;
    Object.assign(p.ctrl, { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0 }, ctrl(time, p));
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

// 14. 2WD: only the back wheels drive (the fronts just roll), and it's slower off the line in the dirt
if (want('2wd')) {
  const dirt = world(() => 0, () => 0.55);
  const run = (awd) => {
    let t60 = 0;
    const { p } = sim(dirt, { t: 14, setup: (p) => (p.awd = awd), ctrl: (t, p) => {
      if (!t60 && p.tele.speed * 3.6 >= 50) t60 = t;
      return { throttle: 1 };
    } });
    return { p, t60 };
  };
  const a = run(true), b = run(false);
  // the front wheels in 2WD carry no drive: their slip is ~0
  let maxFrontSlip = 0;
  sim(dirt, { t: 3, setup: (p) => (p.awd = false), ctrl: () => ({ throttle: 1 }), every: 0.05, log: (t, p) => {
    if (t > 0.3) for (const i of [0, 1]) maxFrontSlip = Math.max(maxFrontSlip, Math.abs(p.wheels[i].om * p.R - p.tele.u));
  } });
  const ok = b.t60 > a.t60 && maxFrontSlip < 0.25 && b.p.tele.awd === false;
  check('2wd', ok, `0-50 on loose dirt: 4WD ${fmt(a.t60, 1)} s  2WD ${fmt(b.t60, 1)} s  front slip in 2WD ${fmt(maxFrontSlip, 2)} m/s`);
}

// 15. handbrake: from 45 km/h in 2WD, steer and pull it: the back wheels
// lock, the tail slides out and it turns much further than steering alone
if (want('handbrake')) {
  const dirt = world(() => 0, () => 0.6);
  const run = (hb) => {
    let t0 = null, last = 0, turned = 0, maxBeta = 0, locked = false;
    const { p } = sim(dirt, { t: 12, setup: (p) => (p.awd = false), ctrl: (t, p) => {
      const yaw = Math.atan2(p.fhz, p.fhx);
      if (t0 === null && p.tele.u > 12.5) {
        t0 = t;
        last = yaw;
      }
      if (t0 === null) return { throttle: 1 };
      const tt = t - t0;
      if (tt > 2) return {};
      let d = yaw - last;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      turned += d;
      last = yaw;
      let beta = yaw - Math.atan2(p.vz, p.vx);
      beta = Math.atan2(Math.sin(beta), Math.cos(beta));
      if (Math.hypot(p.vx, p.vz) > 2) maxBeta = Math.max(maxBeta, Math.abs(beta));
      if (hb && tt > 0.3 && tt < 0.7) locked = locked || (Math.abs(p.wheels[2].om) < 0.05 && Math.abs(p.wheels[3].om) < 0.05);
      return { throttle: 0.3, steer: 1, handbrake: hb && tt < 0.8 ? 1 : 0 };
    } });
    return { p, turned: Math.abs(turned), maxBeta, locked };
  };
  const a = run(false), b = run(true);
  const ok = b.locked && b.maxBeta > 20 * DEG && b.turned > a.turned * 1.4 && b.p.tele.uy > 0.6;
  check('handbrake', ok, `from 45 km/h in 2 s: turned ${fmt(a.turned / DEG, 0)}° steering, ${fmt(b.turned / DEG, 0)}° with handbrake  slide ${fmt(a.maxBeta / DEG, 0)}° / ${fmt(b.maxBeta / DEG, 0)}°  rears locked ${b.locked}`);
}

// 16. cyclone skid: 2WD, rear locker in, full lock and gas: it spins round
// on the spot (with the rear open it just peels the inside wheel)
if (want('donut')) {
  const dirt = world(() => 0, () => 0.55);
  const run = (lock) => {
    let turns = 0, last = null, maxR = 0;
    const { p } = sim(dirt, { t: 12, lock, setup: (p) => (p.awd = false), ctrl: (t, p) => {
      const yaw = Math.atan2(p.fhz, p.fhx);
      if (t > 3 && last !== null) {
        let d = yaw - last;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        turns += d / (2 * Math.PI);
        maxR = Math.max(maxR, Math.hypot(p.px, p.pz));
      }
      last = yaw;
      return { throttle: t < 1.5 ? 0.7 : 1, steer: t < 1.5 ? 0 : 1, handbrake: t > 1.5 && t < 2 ? 1 : 0 };
    } });
    return { p, turns: Math.abs(turns), maxR, spin: Math.abs(p.wheels[2].om - p.wheels[3].om) * p.R };
  };
  const o = run(0), l = run(2);
  const ok = l.turns > 1.1 && l.p.tele.uy > 0.6 && o.spin > 5;
  check('donut', ok, `rear locked: ${fmt(l.turns, 1)} turns in 9 s  furthest ${fmt(l.maxR, 1)} m  (open rear: inside wheel peels ${fmt(o.spin, 1)} m/s faster)`);
}

// 17. manual: E holds a gear (no auto upshift), Q changes down unless it would over-rev
if (want('manual')) {
  let gearAt8 = 0, refused = null;
  const { p } = sim(road, { t: 14, ctrl: (t, p) => {
    if (Math.abs(t - 0.5) < DT / 2) p.shiftUp(); // into 2nd and manual
    if (Math.abs(t - 8) < DT / 2) gearAt8 = p.gear;
    if (Math.abs(t - 8.5) < DT / 2) {
      p.shiftUp(); p.shiftUp(); p.shiftUp(); // 5th
    }
    if (Math.abs(t - 12) < DT / 2) refused = !p.shiftDown() || !p.shiftDown() || !p.shiftDown() || !p.shiftDown(); // to 1st at speed: refuses on the way
    return { throttle: 1 };
  } });
  const ok = gearAt8 === 2 && p.manual && refused && p.gear >= 2 && p.rpm <= LC80.car.redline * 1.06;
  check('manual', ok, `held gear ${gearAt8} at 8 s (auto would be higher)  downshift refused ${refused}  now gear ${p.gear}  rpm ${fmt(p.rpm, 0)}`);
}

// 18. boost: a quicker 0-80 while the bottle lasts, then it fills back up
if (want('boost')) {
  const run = (b) => {
    let t80 = 0;
    const { p } = sim(road, { t: 30, ctrl: (t, p) => {
      if (!t80 && p.tele.speed * 3.6 >= 80) t80 = t;
      return { throttle: t80 ? 0 : 1, boost: b && !t80 ? 1 : 0 };
    } });
    return { p, t80 };
  };
  const a = run(false), b = run(true);
  const ok = b.t80 < a.t80 * 0.9 && b.p.boostLeft > 0.95;
  check('boost', ok, `0-80: ${fmt(a.t80, 1)} s  boosted ${fmt(b.t80, 1)} s  bottle after ${fmt(b.p.boostLeft, 2)}`);
}

// 19. tyre pressure: aired down, it gets through soft sand that bogs it at road pressure
if (want('psi')) {
  const sand = world(() => 0, () => 0.5, () => -1e9, 0.16, 'sand');
  const run = (psi) => sim(sand, { t: 15, lock: 1, setup: (p) => (p.psi = psi), ctrl: () => ({ throttle: 1 }) }).p;
  const a = run(36), b = run(16);
  const ok = b.px > a.px * 1.15;
  check('psi', ok, `soft sand in 15 s: 36 psi ${fmt(a.px, 0)} m  16 psi ${fmt(b.px, 0)} m`);
}

// 20. tuning: a lift kit and 37s sit higher, lowered on 29s sits lower,
// both settle on four wheels; lifted still climbs; bigger tyres gear it taller
if (want('tune')) {
  const big = applyTune(LC80, { lift: 4, tyre: 37, psi: 20, soft: 0.7 });
  const low = applyTune(LC80, { lift: -2, tyre: 29, psi: 40, soft: 0.2 });
  const h = (spec) => sim(flat, { t: 4, spec }).p;
  const pb = h(big), pl = h(low);
  const want1 = LC80.car.cgH + big.car.lift, want2 = LC80.car.cgH + low.car.lift;
  const okH = Math.abs(pb.py - want1) < 0.04 && Math.abs(pl.py - want2) < 0.04 && pb.wheels.every((w) => w.contact) && pl.wheels.every((w) => w.contact);
  const xb = sim(world((x) => (x > 5 ? 0.42 : 0)), { t: 15, low: true, lock: 3, spec: big, ctrl: () => ({ throttle: 0.7 }) }).p.px;
  // engine speed in 3rd at 50 km/h (held there, manual)
  const rpmAt = (spec) => {
    let r = 0;
    sim(road, { t: 30, spec, setup: (p) => (p.manual = true), ctrl: (t, p) => {
      if (p.gear < 3 && p.tele.u > 4) p.shiftUp();
      if (!r && p.tele.u > 13.9) r = p.rpm;
      return { throttle: 0.6 };
    } });
    return r;
  };
  const r0 = rpmAt(LC80), r37 = rpmAt(applyTune(LC80, { tyre: 37 }));
  check('tune', okH && xb > 10 && r37 < r0 * 0.92, `cg: 4in + 37s ${fmt(pb.py, 2)} (want ${fmt(want1, 2)})  -2in + 29s ${fmt(pl.py, 2)} (want ${fmt(want2, 2)})  lifted over 0.42 m: x ${fmt(xb, 0)}  rpm at 50 in 3rd: stock ${fmt(r0, 0)}  37s ${fmt(r37, 0)}`);
}

// 21. the GQ: settles, starts in 2H, cruises, and in 4L (axles locked
// together, part-time) climbs what it can't in 2H; its locks are OPEN/REAR
if (want('gq')) {
  const st = sim(flat, { t: 4, spec: GQ }).p;
  const okS = Math.abs(st.py - GQ.car.cgH) < 0.03 && st.wheels.every((w) => w.contact) && st.awd === false;
  const top = sim(road, { t: 60, spec: GQ, ctrl: () => ({ throttle: 1 }) }).p.tele.speed * 3.6;
  const hill = ramp(30);
  const up2 = sim(hill, { t: 20, spec: GQ, low: false, ctrl: () => ({ throttle: 1 }) }).p;
  const up4 = sim(hill, { t: 20, spec: GQ, low: true, setup: (p) => (p.awd = true), ctrl: () => ({ throttle: 1 }) }).p;
  const lk = new CarPhysics(GQ, flat);
  const names = [];
  for (let i = 0; i < 3; i++) {
    names.push(lk.tele.lockName || 'OPEN');
    lk.cycleLock();
    lk.step(DT);
  }
  const ok = okS && top > 110 && top < 150 && up4.py > up2.py + 10 && names.join(',') === 'OPEN,REAR,OPEN';
  check('gq', ok, `cg ${fmt(st.py, 3)} starts ${st.awd ? '4WD' : '2H'}  top ${fmt(top, 0)} km/h  30 deg: 2H rose ${fmt(up2.py - GQ.car.cgH, 1)} m, 4L rose ${fmt(up4.py - GQ.car.cgH, 1)} m  locks ${names.join(',')}`);
}

// 22. the trophy truck: rides high, goes fast, and lands a big jump that
// bottoms out the 80 (long travel, bypass shocks), and spins donuts
if (want('trophy')) {
  const C = TROPHY.car;
  const st = sim(flat, { t: 4, spec: TROPHY }).p;
  const okS = Math.abs(st.py - C.cgH) < 0.03 && st.wheels.every((w) => w.contact) && st.awd === false && st.tele.lockName === 'REAR';
  let t100 = 0;
  const top = sim(road, { t: 60, spec: TROPHY, ctrl: (t, p) => {
    if (!t100 && p.tele.speed * 3.6 >= 100) t100 = t;
    return { throttle: 1 };
  } }).p.tele.speed * 3.6;
  // an 11 degree kicker 2.4 m high, hit at 90 km/h
  const W = world((x) => (x > 60 && x < 72 ? (x - 60) * 0.2 : x >= 72 && x < 73 ? 2.4 * (73 - x) : 0));
  const jump = (spec) => {
    let air = 0, scrape = 0, pen = 0, dMin = 9, landed = false;
    const r = sim(W, { t: 12, spec, ctrl: (t, p) => {
      const T = p.tele;
      if (T.airborne) air = Math.max(air, T.airTime);
      if (p.px > 74) {
        scrape = Math.max(scrape, T.scrape || 0);
        for (const w of p.wheels) {
          pen = Math.max(pen, w.pen || 0);
          if (w.contact) dMin = Math.min(dMin, w.d / w.bump);
        }
      }
      if (p.px > 74 && !T.airborne) landed = true;
      return { throttle: p.px < 72 ? (T.speed < 25 ? 1 : 0.25) : 0 };
    } });
    return { air, scrape, pen, dMin, minUy: r.minUy, end: r.p, landed };
  };
  const jt = jump(TROPHY), jl = jump(LC80);
  const okJ = jt.minUy > 0.7 && jt.end.wheels.every((w) => w.contact) && jt.air > 0.8 && jt.scrape <= jl.scrape && jt.pen < jl.pen && jt.dMin < 0.5;
  // donuts: 2WD, rear locked, full lock on dirt
  let yaw = 0, last = null;
  sim(world(() => 0, () => 0.6), { t: 8, spec: TROPHY, ctrl: (t, p) => {
    const h = Math.atan2(p.tele.fx ? 0 : 0, 1);
    const fwd = 2 * (p.qx * p.qz - p.qy * p.qw), fx = 1 - 2 * (p.qy * p.qy + p.qz * p.qz);
    const a = Math.atan2(fwd, fx);
    if (last !== null) {
      let d = a - last;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      yaw += d;
    }
    last = a + h * 0;
    return { throttle: 1, steer: 1 };
  } });
  const turns = Math.abs(yaw) / (2 * Math.PI);
  const ok = okS && top > 150 && t100 < 9 && okJ && turns > 1.2;
  check('trophy', ok, `cg ${fmt(st.py, 3)} ${st.awd ? '4WD' : '2WD'} ${st.tele.lockName}  0-100 ${fmt(t100, 1)} s  top ${fmt(top, 0)} km/h  jump: air ${fmt(jt.air, 2)} s  travel used ${fmt((1 - jt.dMin) * 100, 0)}%  bump stop ${fmt(jt.pen * 100, 1)} cm (80: ${fmt(jl.pen * 100, 1)} cm)  scrape ${fmt(jt.scrape / 1000, 1)}k (80: ${fmt(jl.scrape / 1000, 1)}k)  upright ${fmt(jt.minUy, 2)}  donuts ${fmt(turns, 1)} turns in 8 s`);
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
