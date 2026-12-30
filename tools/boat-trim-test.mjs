// Headless boat trim sweep:  node tools/boat-trim-test.mjs [id,...]
// For each boat: full gas, hold a trim setting until it settles, and print
// the speed, the hull's pitch, how deep the prop runs, how well it bites and
// how big a rooster tail that makes.
import { SkiPhysics } from '../src/physics.js';
import { skiById, SKIS } from '../src/specs.js';
import { Waves } from '../src/waves.js';
import { clamp, smoothstep } from '../src/util.js';

const waves = new Waves();
waves.setSeaState(parseFloat(process.env.WAVES || '0'), true);
const world = {
  sample(x, z, t, o) { waves.sample(x, z, t, o); o.water = o.h; o.ground = -30; o.mu = 0.5; return o; },
  groundNormal(x, z, n) { n.x = 0; n.y = 1; n.z = 0; },
};
const ids = (process.argv[2] || SKIS.filter((s) => s.boat && s.id !== 'cruise').map((s) => s.id).join(',')).split(',');
const trims = (process.env.TRIMS || '-1,-0.5,0,0.25,0.5,0.7,0.8,0.9,1').split(',').map(Number);

// the tail's size the way src/effects.js works it out (kept in step by hand)
export function tailR(sp, T) {
  const sub = clamp(0.5 + T.nozzleDepth / 0.44, 0, 1);
  const trimN = clamp(T.trimAngle / (sp.trimUp || 1), 0, 1);
  const spdK = smoothstep(4, 18, T.speed);
  const runSub = sub <= 0 ? 0 : sub < 0.5 ? sub * 2 : 1 - (sub - 0.5) * 1.1;
  if (sp.drive === 'jet') return T.power * smoothstep(5, 20, T.speed) * Math.pow(0.12 + 0.88 * trimN, 1.3) * Math.max(T.pumpLoad, 0.3);
  const low = sp.surface ? 0.3 : 0.07;
  const throwK = sub < 0.5 ? runSub : low + (1 - low) * Math.pow(clamp((runSub - 0.45) / 0.55, 0, 1), 1.5);
  const aim = clamp(T.jetDir.y, 0, 0.9);
  const reach = Math.max(T.nozzleDepth, 0) / Math.max(aim / Math.sqrt(1 - aim * aim), 0.03);
  const washK = Math.exp(-reach / (3 + 0.3 * sp.L)) * smoothstep(0, 0.16, aim) * Math.min(1, sub * 2.5);
  return Math.pow(T.power, 0.8) * spdK * clamp(0.6 * washK + throwK, 0, 1) * (sp.tailTrim ? smoothstep(0, sp.tailTrim, trimN) : 1);
}

for (const id of ids) {
  const spec = skiById(id);
  console.log(`\n== ${spec.name} (${spec.drive}, top ${(spec.top * 3.6).toFixed(0)} km/h)`);
  for (const trim of trims) {
    const p = new SkiPhysics(spec, world);
    p.reset(0, 0, 0);
    let sum = { v: 0, pitch: 0, nd: 0, load: 0, R: 0, wet: 0, n: 0, pmin: 9, pmax: -9, rpm: 0 };
    for (let t = 0; t < 40; t += 1 / 240) {
      p.ctrl.throttle = 1;
      // get on the plane trimmed in, then go to the setting (as a driver does)
      const want = t < 8 ? Math.min(trim, -0.3) : trim;
      p.ctrl.trimCmd = Math.abs(want - p.trim) < 0.01 ? 0 : Math.sign(want - p.trim);
      p.step(1 / 240);
      if (t > 30) {
        const T = p.tele;
        sum.v += T.speed; sum.pitch += T.pitch; sum.nd += T.nozzleDepth; sum.load += T.pumpLoad; sum.R += tailR(spec, T); sum.wet += T.wet; sum.rpm += T.rpmN; sum.n++;
        sum.pmin = Math.min(sum.pmin, T.pitch); sum.pmax = Math.max(sum.pmax, T.pitch);
      }
    }
    const n = sum.n, d = (r) => ((r * 180) / Math.PI).toFixed(1).padStart(5);
    console.log(`trim ${trim.toFixed(2).padStart(5)}  ${(sum.v / n * 3.6).toFixed(0).padStart(4)} km/h  pitch${d(sum.pitch / n)} (${d(sum.pmin)}..${d(sum.pmax)})  prop depth ${(sum.nd / n).toFixed(2).padStart(5)}  bite ${(sum.load / n).toFixed(2)}  rpm ${(sum.rpm / n).toFixed(2)}  wet ${(sum.wet / n).toFixed(2)}  tail ${(sum.R / n).toFixed(2)}`);
  }
}
