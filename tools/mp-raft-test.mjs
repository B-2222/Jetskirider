// Rafting up online, over the local stand-in room (?mpfake=1): Alex anchors
// a boat in the bay on the Turquoise Coast, Bo pulls up alongside on a jet
// ski and rafts up, then Alex pulls the anchor and Bo is cast off.
//   node tools/mp-raft-test.mjs <outDir> [boat] [ski]
import { serve } from './shot.mjs';
import { giveCraft } from './give.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const out = process.argv[2] || '.';
const boat = process.argv[3] || 'rib50', ski = process.argv[4] || 'gtr';
const srv = await serve();
const url = `http://localhost:${srv.address().port}/index.html?pr=0.6&bloom=0&mpfake=1&tod=1&sea=1&nopick=1&map=coast`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const open = async (name, craft) => {
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(300000);
  pg.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message));
  await pg.goto(url);
  await pg.waitForFunction('window.game && window.game.frames > 0 && window.game.mp.status === "ready"', null, { timeout: 240000 });
  await giveCraft(pg, craft);
  await pg.evaluate((n) => { const g = window.game; g.renderer.setAnimationLoop(null); g.fixedQuality = true; g.noRender = true; g.__now = performance.now();
    window.__adv = (secs) => { const k = Math.round(secs * 30); for (let i = 0; i < k; i++) { g.__now += 1000 / 30; g.frame(g.__now); } };
    window.__keys = (l) => { g.input.keys.clear(); for (const c of l) { g.input.keys.add(c); g.input.pressed.add(c); } };
    window.__st = () => { const p = g.phys, m = g.mooring; return { at: [+p.px.toFixed(1), +p.pz.toFixed(1)], yaw: +(Math.atan2(-p.fhz, p.fhx) * 57.3).toFixed(0), v: +p.tele.speed.toFixed(2), st: m.state, code: m.code(), chip: document.getElementById('moorChip').hidden ? '' : document.getElementById('moorChip').textContent, hint: document.getElementById('hint').textContent.slice(0, 80) }; };
    g.mp.setNick(n); }, name);
  return pg;
};
const A = await open('Alex', boat);
const B = await open('Bo', ski);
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
// both in the bay, Alex stopped and anchored
await A.evaluate(() => window.game.resetAt(0, 360, 0));
await B.evaluate(() => window.game.resetAt(-14, 368, 0));
await step(3, [], []);
await step(0.1, ['KeyK'], []);
await step(0.2, [], []);
console.log('A anchors', JSON.stringify(await A.evaluate(() => window.__st())));
await step(2, [], []);
// Bo idles up beside Alex and drops a line
const near = await B.evaluate(() => { const g = window.game; const r = [...g.mp.remotes.values()][0]; g.resetAt(r.pos.x - 1.5, r.pos.z + 3.6, 0); return [r.pos.x, r.pos.z, r.state.mo]; });
console.log('B sees A at', JSON.stringify(near));
await step(1.5, [], []);
await step(0.1, [], ['KeyK']);
await step(0.2, [], []);
console.log('B rafts', JSON.stringify(await B.evaluate(() => window.__st())));
for (let t = 0; t < 3; t++) {
  await step(5, [], []);
  console.log('rafted ' + (t + 1) * 5 + 's', JSON.stringify(await B.evaluate(() => { const g = window.game; const r = [...g.mp.remotes.values()][0]; const p = g.phys;
    const hx = new r.quat.constructor(); return { ...window.__st(), gap: +Math.hypot(r.pos.x - p.px, r.pos.z - p.pz).toFixed(2), them: [+r.pos.x.toFixed(1), +r.pos.z.toFixed(1)] }; })));
}
console.log('A sees B', JSON.stringify(await A.evaluate(() => { const r = [...window.game.mp.remotes.values()][0]; return { mo: r.state.mo, rp: r.state.rp }; })));
// a picture from beside the raft-up
await B.evaluate(() => { const g = window.game; const p = g.phys; const V = g._v.constructor; g.noRender = false;
  g.updateCamera = function () { const c = this.camera; c.position.set(p.px - p.fhz * 9 - p.fhx * 6, p.py + 4, p.pz + p.fhx * 9 - p.fhz * 6); c.up.set(0, 1, 0); c.lookAt(new V(p.px + p.fhz * 1.5, p.py + 0.5, p.pz - p.fhx * 1.5)); c.fov = 50; c.updateProjectionMatrix(); };
  g.__now += 33; g.frame(g.__now); g.__now += 33; g.frame(g.__now); });
await B.screenshot({ path: out + '/raft-up.png', timeout: 300000 });
await B.evaluate(() => { window.game.noRender = true; });
// Alex pulls the anchor: Bo is cast off
await step(0.1, ['KeyK'], []);
await step(2, [], []);
console.log('A up', JSON.stringify(await A.evaluate(() => window.__st())));
console.log('B after', JSON.stringify(await B.evaluate(() => window.__st())));
await browser.close();
srv.close();
