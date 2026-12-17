// Drives the hard lines on the coast map with a simple bot (follows the
// line slowly in low range, feeding in throttle when it stalls) and checks
// they are hard but doable: all locked gets through, open diffs get stuck.
// Run: node tools/crawl-test.mjs [crawl|gully] [carId]
import { CoastLand } from '../src/coastland.js';
import { CarPhysics, locksOf } from '../src/carphysics.js';
import { LC80, GQ, TROPHY } from '../src/cars.js';

const DT = 1 / 240;
const land = new CoastLand();
const W = {
  groundAt: (x, z) => land.heightAt(x, z),
  carGround: (x, z, o) => land.carGround(x, z, o),
  carWater: (x, z) => land.pondAt(x, z),
};
const CARS = { lc80: LC80, gq: GQ, trophy: TROPHY };

// drive track T from s0 to s1; returns how far it got and why it stopped
function drive(spec, T, s0, s1, { lock = 'max', low = true, target = 1.1, maxT = 420, lane = () => 0, log = false } = {}) {
  const p = new CarPhysics(spec, W);
  const st = land.trackPoint(T, s0);
  p.reset(st.x, st.z, st.yaw);
  if (lock === 'max') p.awd = true; // (a part-time 4WD: into 4WD first; the open run leaves it in 2H)
  if (low && spec.car.low) p.low = true;
  p.lock = lock === 'max' ? locksOf(spec.car).length - 1 : Math.max(0, locksOf(spec.car).indexOf(lock));
  let thr = 0.2, best = s0, bestT = 0, s = s0, t = 0, why = 'time';
  const q = {};
  for (; t < maxT; t += DT) {
    const k = land.nearestTrack(p.px, p.pz, 12, q);
    if (k && k.t === T) s = k.s;
    if (s > best + 0.5) {
      best = s;
      bestT = t;
    }
    if (s >= s1) {
      why = 'done';
      break;
    }
    if (t - bestT > 40) {
      why = 'stuck';
      break;
    }
    if (p.tele.uy < 0.35 || Math.abs(p.tele.roll) > 1.2) {
      why = 'rolled';
      break;
    }
    // aim at the line a few metres ahead
    const look = s + 3.5 + Math.min(3, p.tele.speed);
    const a = land.trackPoint(T, Math.min(T.L - 0.1, look));
    const l = lane(look);
    const tx = a.x + a.rx * l - p.px, tz = a.z + a.rz * l - p.pz;
    const tl = Math.hypot(tx, tz) || 1;
    const side = (tx * -p.fhz + tz * p.fhx) / tl, ahead = (tx * p.fhx + tz * p.fhz) / tl;
    const err = Math.atan2(side, ahead);
    // creep: hold a walking pace, more throttle the longer it is held up
    const v = p.tele.u;
    thr += (target - v) * DT * (v < 0.3 ? 0.9 : v > target ? 3 : 0.5); // (and off it quickly when it lurches over)
    thr = Math.min(1, Math.max(0, thr));
    Object.assign(p.ctrl, { throttle: thr, brake: v > target + 1.2 ? 0.4 : 0, steer: Math.max(-1, Math.min(1, err * 2.2)), handbrake: 0, boost: 0 });
    p.step(DT);
    if (!Number.isFinite(p.px + p.py)) {
      why = 'blew up';
      break;
    }
    if (log && (Math.abs((t % 5) - 0) < DT || (process.env.FROM && t > +process.env.FROM && Math.abs((t % 0.5) - 0) < DT))) console.log(`  t ${t.toFixed(0)}s  s ${s.toFixed(1)}  v ${v.toFixed(2)}  thr ${thr.toFixed(2)}  roll ${((p.tele.roll * 180) / Math.PI).toFixed(0)}  pitch ${((p.tele.pitch * 180) / Math.PI).toFixed(0)}  ${p.wheels.map((w) => (w.contact ? '#' : '.')).join('')}  scrape ${(p.tele.scrape / 1000).toFixed(0)}k  y ${p.py.toFixed(2)} g ${land.carGround(p.px, p.pz, {}).h.toFixed(2)}`);
  }
  return { reached: best, why, t, p };
}

const which = process.argv[2];
const carId = process.argv[3] || 'lc80';
const spec = CARS[carId];
let bad = 0;
const check = (name, ok, msg, info = false) => {
  if (!ok && !info) bad++;
  console.log(`${info && !ok ? 'INFO' : ok ? 'PASS' : 'FAIL'}  ${name.padEnd(34)} ${msg}`);
};
// what each car has to get up: Red Gully is extreme, it wants all three
// lockers (the Brigalow has a rear one; the desert truck has no low range)
const MUST = { lc80: ['crawl', 'gully'], gq: ['crawl'], trophy: ['crawl'] };
const must = (k) => (MUST[carId] || []).includes(k);
const crawl = land.tracks.find((t) => t.crawl);
const gully = land.tracks.find((t) => t.climb && t.climb.ledges);
const veeLane = (s) => (s > 180 && s < 220 ? land.veeAt(s) : 0);
const fmt = (r) => `reached ${r.reached.toFixed(0)} m of ${'L'}  (${r.why}, ${r.t.toFixed(0)} s)`;

if (!which || which === 'crawl') {
  const L = crawl.L;
  const r = drive(spec, crawl, 2, L - 4, { lane: veeLane, log: !!process.env.LOG });
  check(`${carId} hard line, most locked`, r.why === 'done', fmt(r).replace('L', L.toFixed(0)), !must('crawl'));
  const o = drive(spec, crawl, 2, L - 4, { lock: 'OPEN', lane: veeLane });
  check(`${carId} hard line, open diffs (stuck)`, o.why !== 'done', fmt(o).replace('L', L.toFixed(0)));
}
if (!which || which === 'gully') {
  const L = gully.L;
  const r = drive(spec, gully, 4, L - 6, { log: !!process.env.LOG });
  check(`${carId} Red Gully, most locked`, r.why === 'done', fmt(r).replace('L', L.toFixed(0)), !must('gully'));
  const o = drive(spec, gully, 4, L - 6, { lock: 'OPEN' });
  check(`${carId} Red Gully, open diffs (stuck)`, o.why !== 'done', fmt(o).replace('L', L.toFixed(0)));
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
