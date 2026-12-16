// A full lobby: 32 pretend riders sending as often as the game does in a
// crowd. node test/load.mjs [https://host] [room] [seconds]
import { webcrypto as c } from 'node:crypto';
const H = process.argv[2] || 'https://jetski-api.jetskirider.workers.dev', room = process.argv[3] || 'test', secs = Number(process.argv[4] || 20);
const N = 32, HZ = 12 * 0.38;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lat = [];
let got = 0, sent = 0, closed = 0, on = false;
const bots = await Promise.all(Array.from({ length: N }, (_, i) => new Promise((yes, no) => {
  const ws = new WebSocket(H.replace(/^http/, 'ws') + '/room/' + room + '?k=' + Buffer.from(c.getRandomValues(new Uint8Array(24))).toString('base64url'), { headers: { origin: 'https://jetskirider.vercel.app' } });
  ws.onmessage = (e) => {
    if (e.data[0] === 'H') return yes({ ws, i });
    if (e.data[0] !== 'U' || !on) return;
    got++;
    if (got % 20 === 0) lat.push(Date.now() - JSON.parse(e.data.slice(e.data.indexOf('|') + 1)).t);
  };
  ws.onclose = (e) => { closed++; no(new Error('closed ' + e.code)); };
})));
const pad = 'x'.repeat(380);
on = true;
const timers = bots.map(({ ws, i }) => setInterval(() => { if (ws.readyState === 1) { ws.send(JSON.stringify({ n: 'Bot ' + i, t: Date.now(), pad })); sent++; } }, 1000 / HZ));
await wait(secs * 1000);
timers.forEach(clearInterval);
await wait(1500);
lat.sort((a, b) => a - b);
console.log(`${N} riders, ${secs} s: sent ${sent}, each passed to ${N - 1} others: ${got} of ${sent * (N - 1)} arrived (${((got / (sent * (N - 1))) * 100).toFixed(1)}%)`);
console.log(`there and back: middle ${lat[lat.length >> 1]} ms, slowest 1% ${lat[Math.floor(lat.length * 0.99)]} ms, connections lost ${closed}`);
bots.forEach(({ ws }) => ws.close());
process.exit(0);
