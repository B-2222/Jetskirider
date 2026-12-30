// Headless racing cat:  node tools/cat-test.mjs [test,...] [every]
// plane: the hole shot and top speed; turn: full lock at speed; stand<kmh>:
// pull back at that many km/h and balance it; bash: pull, let go, pull again
// on the bounce; jump<kmh>, jumpfwd<kmh>, jumpback<kmh>: off a wave, hands
// off, weight forward, pulling back; coast, rest. SKI=tinny to put a tinny
// through the same.
import { SkiPhysics } from '../src/physics.js';
import { skiById } from '../src/specs.js';
import { Waves } from '../src/waves.js';

const waves = new Waves();
waves.setSeaState(parseFloat(process.env.WAVES || '0'), true);
// a single steep swell across the course at x = X0 (for the jumps)
let X0 = 1e9;
const HUMP = parseFloat(process.env.HUMP || '1.3'), WID = 5;
const world = {
  sample(x, z, t, o) {
    waves.sample(x, z, t, o);
    const e = HUMP * Math.exp(-(((x - X0) / WID) ** 2));
    if (e > 1e-4) {
      const slope = (-2 * (x - X0) * e) / (WID * WID);
      const nl = Math.hypot(slope, 1);
      o.h += e;
      o.nx = -slope / nl;
      o.nz = 0;
    }
    o.water = o.h; o.ground = -30; o.mu = 0.5;
    return o;
  },
  groundNormal(x, z, n) { n.x = 0; n.y = 1; n.z = 0; },
};
const deg = (r) => ((r * 180) / Math.PI).toFixed(0).padStart(4);
const spec = skiById(process.env.SKI || 'squall');
const every = parseFloat(process.argv[3] || '0.25');
const MARKS = [60, 100, 130];

function run(name, script, dur, from = 0) {
  const p = new SkiPhysics(spec, world);
  p.reset(0, 0, 0);
  console.log(`\n== ${name}`);
  let next = from;
  const max = { pitch: 0, stand: 0, y: 0, air: 0, slam: 0, chain: 0, kmh: 0, g: 0 };
  const marks = {};
  for (let t = 0; t < dur; t += 1 / 240) {
    script(p, t);
    p.step(1 / 240);
    const T = p.tele, b = p.bs;
    const th = (Math.atan2(T.fy, T.uy) * 180) / Math.PI;
    max.pitch = Math.max(max.pitch, th);
    max.stand = Math.max(max.stand, T.stand || 0);
    max.y = Math.max(max.y, p.py);
    max.air = Math.max(max.air, T.airTime);
    max.chain = Math.max(max.chain, b ? b.chain : 0);
    max.kmh = Math.max(max.kmh, T.speed * 3.6);
    max.g = Math.max(max.g, Math.abs(T.gLat));
    for (const v of MARKS) if (!marks[v] && T.speed * 3.6 >= v) marks[v] = t;
    if (T.slam) {
      max.slam = Math.max(max.slam, T.slam);
      console.log(`      SLAM ${T.slam.toFixed(2)} at ${t.toFixed(2)} s, bounce ${b.chain}`);
      T.slam = 0;
    }
    if (T.blown) {
      console.log(`      BLOWN OVER at ${t.toFixed(2)} s, ${(T.speed * 3.6).toFixed(0)} km/h`);
      T.blown = 0;
    }
    if (T.lost) {
      console.log(`      LOST at ${t.toFixed(2)} s`);
      T.lost = 0;
    }
    if (t >= next) {
      next += every;
      console.log(`${t.toFixed(2)} ${(b ? b.st : '').padEnd(4)} ${(T.speed * 3.6).toFixed(0).padStart(3)}km/h pitch${th.toFixed(0).padStart(5)} want${deg(b ? b.want : 0)} lean${deg(b ? b.lean : 0)} roll${deg(T.roll)} y ${p.py.toFixed(2)} uy ${T.uy.toFixed(2)} wet ${T.wet.toFixed(2)} load ${T.pumpLoad.toFixed(2)} pow ${T.power.toFixed(2)} air ${(T.airN / 9.81).toFixed(2)}g yr${deg(T.yawRate)} gLat ${T.gLat.toFixed(2)}${T.airborne ? ' AIR ' + T.airTime.toFixed(2) : ''}`);
    }
  }
  console.log('   most:', Object.entries(max).map(([k, v]) => k + ' ' + v.toFixed(2)).join('  '), '  0-' + MARKS.join('/') + ':', MARKS.map((v) => (marks[v] ? marks[v].toFixed(2) : '-')).join(' / '));
  return p;
}
// a rider who steers against the way it is falling
const balance = (p) => (p.ctrl.steer = p.bs && p.bs.st === 'up' ? Math.max(-1, Math.min(1, -4 * p.bs.lean)) : 0);
// full gas until it is doing `kmh`, then hold that speed
const cruise = (p, kmh) => (p.ctrl.throttle = Math.max(0, Math.min(1, 0.45 + (kmh - p.tele.speed * 3.6) * 0.25)));
const want = (process.argv[2] || 'rest,plane,turn,stand40,stand80,stand120,bash,jump100').split(',');
if (want.includes('rest')) run('rest', () => {}, 4, 0);
if (want.includes('plane')) run('full gas', (p) => { p.ctrl.throttle = 1; }, 10);
if (want.includes('turn')) run('full right at 6 s', (p, t) => { p.ctrl.throttle = 1; p.ctrl.steer = t > 6 ? 1 : 0; }, 10, 5.5);
if (want.includes('turn50')) run('full right at 50 km/h', (p, t) => { cruise(p, 50); p.ctrl.steer = t > 6 ? 1 : 0; if (t > 6) p.ctrl.throttle = 1; }, 10, 5.5);
if (want.includes('slide')) run('slide right at 6 s', (p, t) => { p.ctrl.throttle = 1; p.ctrl.steer = t > 6 ? 1 : 0; p.ctrl.lean = t > 6 ? 1 : 0; }, 9, 5.5);
if (want.includes('still')) run('pull back from a standstill', (p, t) => { p.ctrl.throttle = 1; p.ctrl.lean = -1; balance(p); }, 6);
for (const w of want) {
  const m = /^stand(\d+)$/.exec(w);
  if (!m) continue;
  const v = +m[1];
  const hold = parseFloat(process.env.HOLD || '8');
  run(`stand at ${v} km/h (6 s), balanced, let go ${hold} s later`, (p, t) => {
    if (t < 6) cruise(p, v);
    else p.ctrl.throttle = 1;
    p.ctrl.lean = t >= 6 && t < 6 + hold ? -1 : 0;
    balance(p);
  }, parseFloat(process.env.DUR || '10'), 5.75);
}
if (want.includes('tip')) run('stand at 4 s, no steering', (p, t) => { cruise(p, 45); p.ctrl.lean = t > 4 ? -1 : 0; if (t > 4) p.ctrl.throttle = 1; }, 13, 3.5);
if (want.includes('bash')) {
  // let go after a moment, pull again as soon as it slams
  let s = { on: false, t: 0 };
  const hold = parseFloat(process.env.HOLD || '0.9');
  run('bashing from 4 s', (p, t) => {
    const b = p.bs;
    if (t < 4) return cruise(p, 45);
    p.ctrl.throttle = 1;
    if (!s.on && (t < 4.02 || (b.st === 'flat' && b.since < 0.3 && b.since > 0.08))) s = { on: true, t };
    if (s.on && t - s.t > hold) s.on = false;
    p.ctrl.lean = s.on ? -1 : 0;
    balance(p);
  }, 16, 3.5);
}
// jump<kmh>, jumpfwd<kmh>, jumpback<kmh>
for (const w of want) {
  const m = /^jump(fwd|back)?(\d+)$/.exec(w);
  if (!m) continue;
  const kmh = +m[2], lean = m[1] === 'fwd' ? 1 : m[1] === 'back' ? -1 : 0;
  X0 = Math.max(150, kmh * 3);
  let off = false;
  run(`off a ${HUMP} m swell at ${kmh} km/h${lean > 0 ? ', weight forward' : lean < 0 ? ', pulling back in the air' : ''}`, (p, t) => {
    cruise(p, kmh);
    if (off) p.ctrl.throttle = 1;
    if (p.tele.airborne && p.px > X0 - 5) off = true;
    p.ctrl.lean = off && p.tele.airborne ? lean : 0;
  }, 22, 0);
  X0 = 1e9;
}
// a long run across whatever sea WAVES asks for, weaving, hands off the weight
if (want.includes('rough')) run('flat out across the sea for 60 s, weaving', (p, t) => { p.ctrl.throttle = 1; p.ctrl.steer = 0.5 * Math.sin(t * 0.6); }, 60, 0);
if (want.includes('coast')) run('gas off at 5 s', (p, t) => { p.ctrl.throttle = t < 5 ? 1 : 0; }, 13, 4.5);
