// Drive the 80 series round the Turquoise Coast with a simple autopilot
// (follows the track a few metres ahead) and report where it struggles.
//   node tools/coast-drive.mjs [loop|climb-green|climb-blue|climb-black] [lock] [low] [startS]
// (CAR=gq to drive another 4WD; a part-time one goes into 4WD for the climbs)
import { CoastLand, FEATURES, CLIMBS, RIDGE_TOP, RIDGE_H } from '../src/coastland.js';
import { CarPhysics } from '../src/carphysics.js';
import { CARS } from '../src/cars.js';

const which = process.argv[2] || 'loop';
const lock = +(process.argv[3] || 0);
const low = process.argv[4] === 'low';
const land = new CoastLand();
const world = {
  carGround: (x, z, o) => land.carGround(x, z, o),
  carWater: (x, z) => Math.max(0, land.pondAt(x, z)),
  groundAt: (x, z) => land.heightAt(x, z),
};
const SPEC = CARS.find((c) => c.id === (process.env.CAR || 'lc80')) || CARS[0];
const car = new CarPhysics(SPEC, world);
const t = which === 'loop' ? land.loop : land.tracks.find((k) => k.id === which);
const s0 = +(process.argv[5] || 2);
const start = land.trackPoint(t, s0);
car.reset(start.x, start.z, start.yaw);
car.awd = true; // (4WD engaged, for a part-time one)
car.lock = Math.min(lock, (SPEC.car.locks || [0, 0, 0, 0]).length - 1);
if (low) car.low = true;
const dt = 1 / 240;
let s = s0, time = 0, stuck = 0, worst = { roll: 0, at: '' }, log = [];
const fname = (x, z) => {
  for (const [k, f] of Object.entries(FEATURES)) if (Math.hypot(x - f.x, z - f.z) < (f.r || 40) + 10) return k;
  return '';
};
const q = {};
const maxT = which === 'loop' ? 900 : 120;
let lastLog = 0, prog = 0;
while (time < maxT) {
  // where we are along the track, and a point ahead to aim at
  const n = land.nearestTrack(car.px, car.pz, 30, q);
  if (n && n.t === t) s = n.s;
  const look = Math.max(7, car.tele.speed * 1.1);
  const a = land.trackPoint(t, which === 'loop' ? (s + look) % t.L : Math.min(s + look, t.L - 1));
  const want = Math.atan2(-(a.z - car.pz), a.x - car.px);
  let err = want - car.yaw;
  while (err > Math.PI) err -= 2 * Math.PI;
  while (err < -Math.PI) err += 2 * Math.PI;
  const f = fname(car.px, car.pz);
  // slow for the hard bits, like a driver would
  const vmax = f === 'rock' || f === 'twist' ? 3.5 : f === 'bog' || f === 'creek' ? 4 : t.climb ? 5 : 13;
  const v = car.tele.speed;
  car.ctrl.steer = Math.max(-1, Math.min(1, -err * 2.2));
  car.ctrl.throttle = v < vmax ? Math.min(1, 0.4 + (vmax - v) * 0.3) : 0;
  car.ctrl.brake = v > vmax + 2 ? 0.4 : 0;
  for (let k = 0; k < 4; k++) car.step(dt);
  time += dt * 4;
  const T = car.tele;
  if (Math.abs(T.roll) > Math.abs(worst.roll)) worst = { roll: T.roll, at: f + ' s=' + s.toFixed(0) };
  if (v < 0.3) stuck += dt * 4;
  else stuck = 0;
  if (time - lastLog > (which === 'loop' ? 20 : 5)) {
    lastLog = time;
    log.push(`t=${time.toFixed(0)} s=${s.toFixed(0)} ${(v * 3.6).toFixed(0)}km/h g${T.gear}${T.low ? 'L' : ''} ${f} wet=${T.wet.toFixed(2)} uy=${T.uy.toFixed(2)} y=${car.py.toFixed(1)}`);
  }
  if (T.uy < 0.3) { log.push(`ROLLED at s=${s.toFixed(0)} ${f}`); break; }
  if (T.drowned) { log.push(`DROWNED at s=${s.toFixed(0)} ${f}`); break; }
  if (stuck > 8) { log.push(`STUCK at s=${s.toFixed(0)} ${f} (${car.px.toFixed(0)},${car.pz.toFixed(0)}) surf=${T.surface}`); break; }
  if (which === 'loop' && time > 30 && s > t.L - 15) { log.push(`LAP DONE in ${time.toFixed(0)} s`); break; }
  if (which !== 'loop' && s > t.L - 12) { log.push(`TOP in ${time.toFixed(0)} s`); break; }
}
console.log(which, 'lock', lock, low ? 'LOW' : 'HIGH', '| worst roll', (worst.roll * 57.3).toFixed(0) + '°', worst.at);
for (const l of log) console.log('  ' + l);
