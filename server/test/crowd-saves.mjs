// The other half of a crowd: accounts saving their progress, as fast as a big
// crowd would. NEVER aimed at the live server (it refuses to).
//   node test/crowd-saves.mjs https://<test copy> --accounts 40 --rate 40 --secs 20
// Makes up to 50 accounts (the server lets one address make 60 an hour), then
// sends --rate saves a second in all, each a small honest step on from the last.
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { Career } = await import('../../src/career.js');
const args = process.argv.slice(2);
const H = args.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:8792';
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : Number(args[i + 1]); };
if (/jetski-api\.jetskirider\.workers\.dev|jetski-rider\.com/.test(H)) { console.log('That is the live game. This test is never run against it.'); process.exit(2); }
const M = Math.min(50, opt('accounts', 40)), RATE = opt('rate', 40), SECS = opt('secs', 20);
const post = async (path, body) => { const t = Date.now(); const r = await fetch(H + path, { method: 'POST', headers: { origin: 'http://localhost' }, body: JSON.stringify(body) }); return { status: r.status, ms: Date.now() - t, o: await r.json().catch(() => ({})) }; };
const run = Date.now().toString(36);
const accts = [];
for (let i = 0; i < M; i++) {
  const r = await post('/auth/signup', { email: `crowd${run}${i}@example.com`, pass: 'only-a-test-' + i });
  if (r.o.k) accts.push({ k: r.o.k, c: new Career(), busy: false });
}
console.log(`${accts.length} of ${M} test accounts made`);
const lat = [], bad = {};
let sent = 0, okN = 0, skipped = 0, turn = 0;
const one = async (a) => {
  a.busy = true;
  a.c.earn(50, 't'); // (a little riding money: well inside the rules)
  const r = await post('/save', { k: a.k, c: Career.pack(a.c.data), n: 'Crowd', w: 'crowd' });
  sent++;
  if (r.o.ok) { okN++; lat.push(r.ms); } else { const why = r.status + ' ' + (r.o.e || (r.o.stale ? 'stale' : '?')); bad[why] = (bad[why] || 0) + 1; }
  a.busy = false;
};
const t0 = Date.now();
const tick = setInterval(() => {
  const due = Math.floor(((Date.now() - t0) / 1000) * RATE) - (sent + skipped + inFlight());
  for (let i = 0; i < due; i++) { const a = accts[turn++ % accts.length]; if (a.busy) { skipped++; continue; } one(a); }
}, 20);
const inFlight = () => accts.filter((a) => a.busy).length;
await new Promise((r) => setTimeout(r, SECS * 1000));
clearInterval(tick);
while (inFlight()) await new Promise((r) => setTimeout(r, 100));
lat.sort((a, b) => a - b);
const p = (q) => lat[Math.min(lat.length - 1, Math.floor(lat.length * q))];
console.log(`asked for ${RATE} saves a second for ${SECS} s: ${sent} sent (${(sent / SECS).toFixed(1)} a second), ${okN} kept, ${skipped} not sent because that account's last save was still on its way`);
console.log(`a save took: middle ${p(0.5)} ms, 95% under ${p(0.95)} ms, 99% under ${p(0.99)} ms, slowest ${lat[lat.length - 1]} ms; refused: ${JSON.stringify(bad)}`);
process.exit(0);
