// Two players on the Turquoise Coast over the local stand-in room
// (?mpfake=1): Alex in the 4WD, Bo on a jet ski. Checks each sees the
// other, the 4WD's wheels, brake lights and tuning (a lift kit and 35s)
// come through, and takes a screenshot from Bo's side of Alex's 4WD.
//   node tools/mp-coast-test.mjs <outDir>
import { serve } from './shot.mjs';
import { giveCraft } from './give.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const out = process.argv[2] || '.';
const srv = await serve();
const url = `http://localhost:${srv.address().port}/index.html?pr=0.6&bloom=0&mpfake=1&tod=1&sea=1&nopick=1&map=coast`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
// Alex's 4WD has a 3 inch lift and 35 inch tyres
await ctx.addInitScript(() => localStorage.setItem('jetski-rider-tune:lc80', JSON.stringify({ lift: 3, tyre: 35, psi: 20, soft: 0.5 })));
const open = async (name, ski) => {
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(240000);
  pg.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message));
  pg.on('console', (m) => { if (m.type() === 'error') console.log(`[${name}]`, m.text().slice(0, 300)); });
  await pg.goto(url);
  await pg.waitForFunction('window.game && window.game.frames > 0 && window.game.mp.status === "ready"', null, { timeout: 240000 });
  await giveCraft(pg, ski);
  await pg.evaluate((n) => { const g = window.game; g.renderer.setAnimationLoop(null); g.fixedQuality = true; g.noRender = true; g.__now = performance.now();
    window.__adv = (secs) => { const k = Math.round(secs * 30); for (let i = 0; i < k; i++) { g.__now += 1000 / 30; g.frame(g.__now); } };
    window.__keys = (l) => { g.input.keys.clear(); for (const c of l) { g.input.keys.add(c); g.input.pressed.add(c); } };
    g.mp.setNick(n); }, name);
  return pg;
};
const A = await open('Alex', 'lc80');
const B = await open('Bo', 'gtr');
await new Promise((r) => setTimeout(r, 2000));
for (const pg of [A, B]) await pg.evaluate(() => window.game.mp.lobbyId || window.game.toggleLobby('lobby-1'));
for (const pg of [A, B]) await pg.evaluate(() => { document.getElementById('btnRide').click(); });
const step = async (secs, keysA, keysB) => {
  await A.evaluate((k) => window.__keys(k), keysA);
  await B.evaluate((k) => window.__keys(k), keysB);
  for (let i = 0; i < secs * 10; i++) { await A.evaluate(() => window.__adv(0.1)); await B.evaluate(() => window.__adv(0.1)); }
};
for (let i = 0; i < 40; i++) {
  await step(0.3, [], []);
  if ((await B.evaluate(() => window.game.mp.remotes.size > 0)) && (await A.evaluate(() => window.game.mp.remotes.size > 0))) break;
}
console.log('A craft', JSON.stringify(await A.evaluate(() => ({ car: window.game.isCar, spec: window.game.spec.id, map: window.game.map && window.game.map.id }))));
await step(3, ['KeyW'], ['KeyW']);
console.log('A after W', JSON.stringify(await A.evaluate(() => [window.game.phys.px | 0, window.game.phys.pz | 0])));
await step(1, ['KeyS'], ['KeyW']);
const info = async (pg) => pg.evaluate(() => { const g = window.game; const r = [...g.mp.remotes.values()][0];
  return { me: [g.phys.px | 0, g.phys.pz | 0], remotes: g.mp.remotes.size,
    remote: r ? { name: r.name, pos: [r.pos.x | 0, +r.pos.y.toFixed(2), r.pos.z | 0], ski: r.skiId, car: !!(r.spec && r.spec.car), visible: r.group.visible,
      tune: r.spec && r.spec.car ? { R: +r.spec.car.R.toFixed(3), lift: +r.spec.car.lift.toFixed(3), tn: r.state.tn } : null,
      wheels: r.carW ? r.carW.map((w) => +w.d.toFixed(3)) : null, wd: r.state.wd, sa: r.state.sa, sf: r.state.sf, brake: !!(r.state.f & 2) } : null }; });
console.log('A sees', JSON.stringify(await info(A)));
console.log('B sees', JSON.stringify(await info(B)));
// put B's camera beside A's 4WD and take a picture
await B.evaluate(() => { const g = window.game; const r = [...g.mp.remotes.values()][0]; g.noRender = false;
  const V = g._v.constructor; g.updateCamera = function () { const c = this.camera; c.position.set(r.pos.x - 7, r.pos.y + 2.6, r.pos.z + 5); c.up.set(0, 1, 0); c.lookAt(new V(r.pos.x, r.pos.y + 0.8, r.pos.z)); c.fov = 55; c.updateProjectionMatrix(); };
  g.__now += 33; g.frame(g.__now); g.__now += 33; g.frame(g.__now); });
await B.screenshot({ path: out + '/mp-coast-b-sees-car.png', timeout: 240000 });
console.log('shot saved');
await browser.close();
srv.close();
