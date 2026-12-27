// Headless tinny bashing:  node tools/tinny-test.mjs [test,...] [every]
// hold: stand it up and keep it there; tip: hold it without steering; bash:
// pull, let go, pull again on the bounce; slide, plane, rest: the rest of it.
// SKI=larrikin or SKI=kingbasher for the other two.
import { SkiPhysics } from '../src/physics.js';
import { skiById } from '../src/specs.js';
import { Waves } from '../src/waves.js';

const waves = new Waves();
waves.setSeaState(parseFloat(process.env.WAVES || '0'), true);
const world = {
  sample(x, z, t, o) { waves.sample(x, z, t, o); o.water = o.h; o.ground = -30; o.mu = 0.5; return o; },
  groundNormal(x, z, n) { n.x = 0; n.y = 1; n.z = 0; },
};
const deg = (r) => ((r * 180) / Math.PI).toFixed(0).padStart(4);
const spec = skiById(process.env.SKI || 'tinny');
const every = parseFloat(process.argv[3] || '0.25');

function run(name, script, dur) {
  const p = new SkiPhysics(spec, world);
  p.reset(0, 0, 0);
  console.log(`\n== ${name}`);
  let next = 0;
  const max = { pitch: 0, stand: 0, y: 0, air: 0, slam: 0, chain: 0 };
  for (let t = 0; t < dur; t += 1 / 240) {
    script(p, t);
    p.step(1 / 240);
    const T = p.tele, b = p.bs;
    const th = (Math.atan2(T.fy, T.uy) * 180) / Math.PI;
    max.pitch = Math.max(max.pitch, th);
    max.stand = Math.max(max.stand, T.stand || 0);
    max.y = Math.max(max.y, p.py);
    max.air = Math.max(max.air, T.airTime);
    max.chain = Math.max(max.chain, b.chain);
    if (T.slam) {
      max.slam = Math.max(max.slam, T.slam);
      console.log(`      SLAM ${T.slam.toFixed(2)} at ${t.toFixed(2)} s, bounce ${b.chain}`);
      T.slam = 0;
    }
    if (T.lost) {
      console.log(`      LOST at ${t.toFixed(2)} s`);
      T.lost = 0;
    }
    if (t >= next) {
      next += every;
      console.log(`${t.toFixed(2)} ${b.st.padEnd(4)} ${(T.speed * 3.6).toFixed(0).padStart(3)}km/h pitch${th.toFixed(0).padStart(4)} want${deg(b.want)} lean${deg(b.lean)} roll${deg(T.roll)} y ${p.py.toFixed(2)} hdg${deg(p.yaw)} wet ${T.wet.toFixed(2)} load ${T.pumpLoad.toFixed(2)} pow ${T.power.toFixed(2)} slip${deg(T.slip)} yr${deg(T.yawRate)}`);
    }
  }
  console.log('   most:', Object.entries(max).map(([k, v]) => k + ' ' + v.toFixed(2)).join('  '));
  return p;
}
// a rider who steers against the way it is falling
const balance = (p) => (p.ctrl.steer = p.bs && p.bs.st === 'up' ? Math.max(-1, Math.min(1, -4 * p.bs.lean)) : 0);
const want = (process.argv[2] || 'rest,plane,hold,tip,bash').split(',');
if (want.includes('rest')) run('rest', () => {}, 4);
if (want.includes('plane')) run('full gas', (p) => { p.ctrl.throttle = 1; }, 10);
if (want.includes('turn')) run('full right at 5 s', (p, t) => { p.ctrl.throttle = 1; p.ctrl.steer = t > 5 ? 1 : 0; }, 9);
if (want.includes('slide')) run('slide right at 5 s', (p, t) => { p.ctrl.throttle = 1; p.ctrl.steer = t > 5 ? 1 : 0; p.ctrl.lean = t > 5 ? 1 : 0; }, 8);
if (want.includes('still')) run('pull back from a standstill', (p, t) => { p.ctrl.throttle = 1; p.ctrl.lean = -1; balance(p); }, 6);
if (want.includes('hold')) run('stand at 5 s, balanced, let go at 13 s', (p, t) => { p.ctrl.throttle = 1; p.ctrl.lean = t > 5 && t < 13 ? -1 : 0; balance(p); }, 15);
if (want.includes('tip')) run('stand at 5 s, no steering', (p, t) => { p.ctrl.throttle = 1; p.ctrl.lean = t > 5 ? -1 : 0; }, 13);
if (want.includes('gas')) run('stand at 5 s, gas off at 7 s', (p, t) => { p.ctrl.throttle = t < 7 ? 1 : 0; p.ctrl.lean = t > 5 ? -1 : 0; balance(p); }, 10);
if (want.includes('bash')) {
  // let go after a second, pull again as soon as it slams
  let s = { on: false, t: 0 };
  run('bashing from 5 s', (p, t) => {
    p.ctrl.throttle = 1;
    const b = p.bs;
    if (t < 5) return;
    if (!s.on && (t < 5.02 || (b.st === 'flat' && b.since < 0.3 && b.since > 0.08))) s = { on: true, t };
    if (s.on && t - s.t > 1.15) s.on = false;
    p.ctrl.lean = s.on ? -1 : 0;
    balance(p);
  }, 18);
}
if (want.includes('coast')) run('gas off at 5 s', (p, t) => { p.ctrl.throttle = t < 5 ? 1 : 0; }, 13);
