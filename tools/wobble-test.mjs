// Headless check of a speedboat's chine walk, trim and cornering:
//   node tools/wobble-test.mjs [id]      (SRC=<dir> runs another copy of src)
// Straight: full gas at each trim, the speed, the bow, how far it rocks each
// way and how often. Corners: full lock from speed, the radius and the time
// to come right round.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const src = resolve(process.env.SRC || new URL('../src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const load = (f) => import(pathToFileURL(src + '/' + f).href);
const { SkiPhysics } = await load('physics.js');
const { skiById } = await load('specs.js');
const { Waves } = await load('waves.js');
const spec = skiById(process.argv[2] || 'taipan');
const DT = 1 / 240, deg = (r) => (r * 180) / Math.PI;
function world(sea) {
  const waves = new Waves();
  waves.setSeaState(sea, true);
  return {
    sample(x, z, t, o) { waves.sample(x, z, t, o); o.water = o.h; o.ground = -30; o.mu = 0.5; return o; },
    groundNormal(x, z, n) { n.x = 0; n.y = 1; n.z = 0; },
  };
}
const seek = (p, want) => (p.ctrl.trimCmd = Math.abs(want - p.trim) < 0.01 ? 0 : Math.sign(want - p.trim));
const part = process.env.PART || ''; // (s0, s0.4, s0.8, t0, t0.4: one part, so they can run side by side)
const want = (k) => !part || part === k;
for (const sea of [0, 0.4, 0.8].filter((x) => want('s' + x))) {
  console.log(`\n${spec.name}, sea ${sea}: straight`);
  for (const gas of [0.5, 1]) for (const trim of [-1, -0.5, 0, 0.25, 0.4, 0.55, 0.7, 1]) {
    const p = new SkiPhysics(spec, world(sea));
    p.reset(0, 0, 0);
    let v = 0, pit = 0, n = 0, rmax = 0, rr = 0, cross = 0, last = 0, worst = 0, air = 0, off = 0;
    for (let t = 0; t < 45; t += DT) {
      p.ctrl.throttle = gas;
      seek(p, t < 6 ? Math.min(trim, 0) : trim);
      p.step(DT);
      const T = p.tele;
      worst = Math.max(worst, Math.abs(T.roll), T.uy < 0 ? 9 : 0);
      if (t > 20) {
        v += T.speed; pit += T.pitch; n++; rr += T.roll * T.roll; rmax = Math.max(rmax, Math.abs(T.roll)); air += T.airborne ? 1 : 0;
        if (Math.abs(T.roll) > 0.02) { const s = Math.sign(T.roll); if (last && s !== last) cross++; last = s; }
        off = Math.max(off, Math.abs(T.yawRate));
      }
    }
    console.log(`gas ${gas} trim ${trim.toFixed(2).padStart(5)}  ${((v / n) * 3.6).toFixed(0).padStart(4)} km/h  bow ${deg(pit / n).toFixed(1).padStart(5)}  rocks ${deg(Math.sqrt((rr / n) * 2)).toFixed(1).padStart(5)} (max ${deg(rmax).toFixed(1).padStart(5)}) deg, ${(cross / 2 / 25).toFixed(2)} Hz  weave ${deg(off).toFixed(0)} deg/s  air ${((100 * air) / n).toFixed(0)}%  worst ${deg(worst).toFixed(0)}`);
  }
}
for (const sea of [0, 0.4].filter((x) => want('t' + x))) {
  console.log(`\n${spec.name}, sea ${sea}: full lock`);
  for (const gas of [0.4, 0.7, 1]) for (const trim of [-1, 0, 0.5, 0.7, 1]) {
    const p = new SkiPhysics(spec, world(sea));
    p.reset(0, 0, 0);
    let turned = 0, t90 = 0, t180 = 0, rmax = 0, v0 = 0, x0 = 0, z0 = 0, far = 0, t = 0;
    for (; t < 45; t += DT) {
      p.ctrl.throttle = gas;
      seek(p, t < 6 ? Math.min(trim, 0) : trim);
      p.ctrl.steer = t > 20 ? 1 : 0;
      if (Math.abs(t - 20) < DT / 2) { v0 = p.tele.speed; x0 = p.px; z0 = p.pz; }
      p.step(DT);
      if (t > 20) {
        turned += Math.abs(p.tele.yawRate) * DT;
        rmax = Math.max(rmax, Math.abs(p.tele.roll));
        if (!t90 && turned > Math.PI / 2) t90 = t - 20;
        far = Math.max(far, Math.hypot(p.px - x0, p.pz - z0));
        if (turned > Math.PI) { t180 = t - 20; break; }
      }
    }
    console.log(`gas ${gas} trim ${trim.toFixed(2).padStart(5)}  from ${(v0 * 3.6).toFixed(0).padStart(4)} km/h: 90 in ${t90.toFixed(2)} s, 180 in ${t180.toFixed(2)} s, ${far.toFixed(0)} m across, out at ${(p.tele.speed * 3.6).toFixed(0)} km/h, roll ${deg(rmax).toFixed(0)}`);
  }
}
