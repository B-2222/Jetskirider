// A crowd test: pretend players arriving the way real ones do, to see how many
// the lobbies and the server take before they struggle.
//
// NEVER aim this at the live server. It refuses jetski-api.jetskirider.workers.dev
// and jetski-rider.com. Use a copy on this computer (npx wrangler dev --port 8792)
// or a separate test deployment.
//
//   node test/crowd.mjs http://127.0.0.1:8792 --players 300 --secs 40
//
// Every pretend player does what the game does (src/cloudroom.js, src/multiplayer.js):
//   - holds a connection to the room everyone is in ("lobby") and checks in every 15 s
//   - the first 32 ride in Lobby 1, the next 32 in Lobby 2, then 8 each in Lobbies 3
//     to 5 (88 places): each sends where they are 12 times a second, less in a crowd
//     (x0.8 over 5 riders, x0.6 over 10, x0.46 over 16, x0.38 over 24)
//   - everyone after that finds every lobby full and rides alone
// --all-ride N: put N riders in the room "test" as well (it holds 100), to see one
//   lobby bigger than the game allows.
// --procs K: share the pretend players between K programs (default: one for every
//   150 players), so that the slowness measured is the server's and not theirs.
// --hz, --size: how often a rider sends and how big an update is (default as the game).
//
// WHAT THE RUNS OF 30 DECEMBER 2026 FOUND (the live record then: 24 online at once)
// Against a separate test deployment on Cloudflare, from one home PC in Perth:
//   players   riding together   updates arriving   an update's trip, middle / slowest 1%
//      88          88                100%              60 ms / 110 ms
//     300          88                100%              60 ms / 100 ms
//     600          88                100%              riding 60-100 ms / 0.4-0.6 s; the everyone-room up to 1.3 s
//     800          88            riding 100%           riding as before; the everyone-room let only 623 in
//    1000          88            riding 100%           the same: riding fine, the everyone-room past what it can do
// 1. Lobby places give out first, by design: 32 + 32 + 8 + 8 + 8 = 88. Rider 89 is
//    told every lobby is full and rides alone. Nothing breaks.
// 2. Then the room everyone is in ("lobby", for the lobby counts and chat): each
//    player checks in every 15 s and each check-in goes to everybody, so its work
//    grows with the square of the crowd. Clean at 300, slow at 600, turning people
//    away between 600 and 800. Riding in the lobbies is not touched by that.
//    One room copes with about 25,000 to 30,000 messages out a second; a full
//    32-rider lobby is 4,500. The fix when it is ever needed: check in less often
//    as the crowd grows (HEARTBEAT_MS in src/cloudroom.js), or have the server
//    send the counts instead of everyone's check-ins.
// 3. Saves (test/crowd-saves.mjs): 150 a second, every one kept, 147 ms each, no
//    slower than at 20 a second. That is the saving of over 10,000 players at once.
// 4. Money: the account is on Workers Paid, so there is no daily cut-off. Ten
//    times December's traffic is about 15 US dollars a month on top of the 5.
// On this computer (npx wrangler dev) the runs are good to about 300 players;
// at 600 the local dev server itself falls over, which says nothing about the real one.
import { webcrypto as c } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const H = args.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:8792';
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : Number(args[i + 1]); };
if (/jetski-api\.jetskirider\.workers\.dev|jetski-rider\.com/.test(H)) { console.log('That is the live game. This test is never run against it.'); process.exit(2); }
const N = opt('players', 100), SECS = opt('secs', 30), RAMP = opt('ramp', Math.min(20, Math.max(4, N / 60))), SIZE = opt('size', 420);
const TEST_RIDERS = opt('all-ride', 0), HZ = opt('hz', 12), CHECK_MS = opt('checkin', 15000);
const PROCS = opt('procs', Math.max(1, Math.ceil(N / 150))), PART = opt('part', -1); // --part: one of the K programs (started by this one)
const ORIGIN = 'http://localhost';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = () => Buffer.from(c.getRandomValues(new Uint8Array(24))).toString('base64url');
const LOBBIES = [['lobby-1', 32], ['lobby-2', 32], ['lobby-3', 8], ['lobby-4', 8], ['lobby-5', 8]];
const crowd = (n) => (n > 24 ? 0.38 : n > 16 ? 0.46 : n > 10 ? 0.6 : n > 5 ? 0.8 : 1);

// how many each room should hold, if everyone gets in
const PLAN = { lobby: N, test: Math.max(0, Math.min(TEST_RIDERS, N - 88)) };
{ let left = N; for (const [name, max] of LOBBIES) { PLAN[name] = Math.min(max, left); left -= PLAN[name]; } }

// what is counted, a room
const rooms = new Map();
const R = (name) => rooms.get(name) || rooms.set(name, { in: 0, full: 0, failed: 0, lost: 0, sent: 0, owed: 0, got: 0, lat: [] }).get(name);
let measuring = false, done = false;

function open(room, secret) {
  return new Promise((res) => {
    const st = R(room);
    let ws;
    try { ws = new WebSocket(H.replace(/^http/, 'ws') + '/room/' + room + '?k=' + secret, { headers: { origin: ORIGIN } }); } catch { st.failed++; return res(null); }
    let inside = false, seen = 0, gaveUp = false;
    const t = setTimeout(() => { if (!inside) { gaveUp = true; st.failed++; try { ws.close(); } catch { /* gone */ } res(null); } }, 15000);
    ws.onmessage = (e) => {
      const m = e.data;
      if (m[0] === 'H') { inside = true; st.in++; clearTimeout(t); return res(ws); }
      if (m[0] !== 'U' || !measuring) return;
      st.got++;
      // (one in sixteen: how long it took, from the time the sender wrote into it)
      if (++seen % 16 === 0) { const i = m.indexOf('|{"t":'); if (i > 0) st.lat.push(Date.now() - Number(m.slice(i + 6, i + 19))); }
    };
    ws.onclose = (e) => {
      clearTimeout(t);
      if (inside) { st.in--; if (!done) st.lost++; } else if (e.code === 4001) st.full++; else if (!gaveUp) st.failed++;
      res(null);
    };
    ws.onerror = () => {};
  });
}
const body = (i, extra, size) => { const o = `{"t":${Date.now()},"n":"Bot ${i}"${extra},"pad":"`; return o + 'x'.repeat(Math.max(0, size - o.length - 2)) + '"}'; };

const timers = [];
async function player(i) {
  await wait((RAMP * 1000 * i) / N);
  const secret = key();
  const general = await open('lobby', secret);
  // which lobby: the first with a place, as the game fills them
  let seat = i, mine = null, size = 0;
  for (const [name, max] of LOBBIES) { if (seat < max) { mine = name; size = Math.min(max, N - (i - seat)); break; } seat -= max; }
  if (!mine && TEST_RIDERS && seat < TEST_RIDERS) { mine = 'test'; size = Math.min(TEST_RIDERS, N - 88); }
  let ride = mine ? await open(mine, secret) : null;
  if (!ride) mine = null;
  const checkIn = () => {
    if (!general || general.readyState !== 1) return;
    general.send(body(i, `,"lobby":${mine ? '"' + mine + '"' : 'null'}`, 150));
    if (measuring) { const g = R('lobby'); g.sent++; g.owed += PLAN.lobby - 1; }
  };
  checkIn();
  await wait(Math.random() * CHECK_MS);
  checkIn();
  timers.push(setInterval(checkIn, CHECK_MS));
  if (!ride) return;
  const st = R(mine);
  timers.push(setInterval(() => {
    if (ride.readyState !== 1) return;
    ride.send(body(i, ',"k":"ski","p":[1,2,3]', SIZE));
    if (measuring) { st.sent++; st.owed += PLAN[mine] - 1; }
  }, 1000 / (HZ * crowd(size))));
}

const lag = monitorEventLoopDelay({ resolution: 20 });
// the parent: start the K programs, add up what they report
if (PROCS > 1 && PART < 0) {
  const parts = await Promise.all(Array.from({ length: PROCS }, (_, k) => new Promise((res) => {
    const p = spawn(process.execPath, [process.argv[1], ...args, '--procs', String(PROCS), '--part', String(k)], { stdio: ['ignore', 'pipe', 'inherit'] });
    let o = '';
    p.stdout.on('data', (d) => (o += d));
    p.on('close', () => { const l = o.split('\n').find((x) => x.startsWith('PART ')); res(l ? JSON.parse(l.slice(5)) : null); });
  })));
  const ok = parts.filter(Boolean);
  for (const p of ok) for (const [name, s] of Object.entries(p.rooms)) { const r = R(name); for (const k of ['in', 'full', 'failed', 'lost', 'sent', 'owed', 'got']) r[k] += s[k]; for (const v of s.lat) r.lat.push(v); }
  report(Math.max(...ok.map((p) => p.secs)), ok.reduce((a, p) => a + p.cpu, 0) / ok.length, Math.max(...ok.map((p) => p.lagP99)), Math.max(...ok.map((p) => p.lagMax)), ok.length);
  process.exit(ok.length === PROCS ? 0 : 1);
}
const all = Array.from({ length: N }, (_, i) => (PART < 0 || i % PROCS === PART ? player(i) : null));
await Promise.all(all);
await wait(3000 + (PART < 0 ? 0 : RAMP * 1000 * (1 - 1 / PROCS) * 0)); // (every program waits the same)
lag.enable();
measuring = true;
const cpu0 = process.cpuUsage(), t0 = Date.now();
await wait(SECS * 1000);
const secs = (Date.now() - t0) / 1000, cpu = process.cpuUsage(cpu0);
timers.forEach(clearInterval);
await wait(2500); // what is still on its way
measuring = false; done = true;
lag.disable();

if (PART >= 0) {
  const thin = (a) => (a.length > 8000 ? a.filter((_, i) => i % Math.ceil(a.length / 8000) === 0) : a);
  console.log('PART ' + JSON.stringify({ secs, cpu: ((cpu.user + cpu.system) / 1e6 / secs) * 100, lagP99: lag.percentile(99) / 1e6, lagMax: lag.max / 1e6, rooms: Object.fromEntries([...rooms].map(([k, v]) => [k, { ...v, lat: thin(v.lat) }])) }));
  process.exit(0);
}
report(secs, ((cpu.user + cpu.system) / 1e6 / secs) * 100, lag.percentile(99) / 1e6, lag.max / 1e6, 1);
process.exit(0);

function report(secs, botCpu, lagP99, lagMax, programs) {
const pct = (a, p) => (a.length ? a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : null);
const out = { host: H, players: N, seconds: Math.round(secs), rooms: {} };
let inLobbies = 0, turnedAway = 0;
console.log(`\n${N} players, measured for ${Math.round(secs)} s after everyone arrived (${Math.round(RAMP)} s to arrive)`);
console.log('room      in   full  failed  lost   sent/s  arrived   middle  95%    99%   slowest (ms)');
for (const [name, s] of [...rooms].sort()) {
  const r = { in: s.in, full: s.full, failed: s.failed, lost: s.lost, sentPerSec: +(s.sent / secs).toFixed(1), arrived: s.owed ? +((s.got / s.owed) * 100).toFixed(1) : null, p50: pct(s.lat, 0.5), p95: pct(s.lat, 0.95), p99: pct(s.lat, 0.99), max: s.lat.length ? s.lat[s.lat.length - 1] : null };
  out.rooms[name] = r;
  if (name !== 'lobby') { inLobbies += s.in; turnedAway += s.full; }
  console.log(`${name.padEnd(9)} ${String(r.in).padStart(4)} ${String(r.full).padStart(5)} ${String(r.failed).padStart(6)} ${String(r.lost).padStart(5)} ${String(r.sentPerSec).padStart(8)} ${String(r.arrived === null ? '-' : r.arrived + '%').padStart(8)} ${String(r.p50 ?? '-').padStart(7)} ${String(r.p95 ?? '-').padStart(6)} ${String(r.p99 ?? '-').padStart(6)} ${String(r.max ?? '-').padStart(7)}`);
}
out.riding = inLobbies; out.alone = N - inLobbies;
out.botCpu = +botCpu.toFixed(0); out.botLagP99 = +lagP99.toFixed(0); out.botLagMax = +lagMax.toFixed(0);
console.log(`riding together: ${inLobbies}, riding alone (every lobby full or none tried): ${N - inLobbies}`);
console.log(`the pretend players themselves (${programs} program${programs > 1 ? 's' : ''}): ${out.botCpu}% of one processor each, held up ${out.botLagP99} ms at worst 1%, ${out.botLagMax} ms at the very worst (over about 50 ms the slowness measured is theirs, not the server's)`);
console.log('JSON ' + JSON.stringify(out));
}
