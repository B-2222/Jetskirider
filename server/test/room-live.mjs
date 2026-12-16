// The lobby server, from the outside: node test/room-live.mjs [https://host]
import { webcrypto as c } from 'node:crypto';
const H = process.argv[2] || 'https://jetski-api.jetskirider.workers.dev';
const key = () => Buffer.from(c.getRandomValues(new Uint8Array(24))).toString('base64url');
const { WebSocket } = globalThis;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const join = (room, k = key(), origin = 'https://jetskirider.vercel.app') => new Promise((res) => {
  const ws = new WebSocket(H.replace(/^http/, 'ws') + '/room/' + room + '?k=' + k, { headers: { origin } });
  const o = { ws, k, got: [], code: 0 };
  const t = setTimeout(() => res(o), 6000);
  ws.onmessage = (e) => { o.got.push(e.data); if (e.data[0] === 'H') { o.hello = JSON.parse(e.data.slice(1)); clearTimeout(t); res(o); } };
  ws.onclose = (e) => { o.code = e.code; clearTimeout(t); res(o); };
  ws.onerror = () => {};
});
let bad = 0;
const ok = (name, v, more = '') => { console.log((v ? 'PASS ' : 'FAIL ') + name + (more ? ' · ' + more : '')); if (!v) bad++; };
const R = 'test';
const A = await join(R), B = await join(R);
ok('two riders join', A.hello && B.hello && A.hello.id !== B.hello.id);
A.ws.send(JSON.stringify({ n: 'A', p: [1, 2, 3] })); await wait(600);
const u = B.got.find((m) => m[0] === 'U' && m.slice(1, 13) === A.hello.id);
ok("B hears A's update", !!u && JSON.parse(u.slice(u.indexOf('|') + 1)).n === 'A');
ok('A does not hear itself', !A.got.some((m) => m[0] === 'U'));
const C = await join(R); ok('a newcomer is handed who is there', C.hello.peers.some((p) => p[0] === A.hello.id && JSON.parse(p[2]).p[2] === 3));
const t0 = Date.now(); A.ws.send('T' + t0); await wait(500); const tm = A.got.find((m) => m[0] === 'T'); ok('clock', !!tm && Math.abs(+tm.split('|')[1] - Date.now()) < 60000);
A.ws.send('p'); await wait(400); ok('ping is answered', A.got.includes('q'));
B.got.length = 0; A.ws.send('{not json'); A.ws.send(JSON.stringify({ x: 'y'.repeat(1300) })); await wait(500); ok('broken and oversized updates are dropped', !B.got.some((m) => m[0] === 'U'));
B.got.length = 0; for (let i = 0; i < 300; i++) A.ws.send(JSON.stringify({ i })); await wait(1500); const n = B.got.filter((m) => m[0] === 'U').length; ok('a flood is cut down', n > 10 && n < 120, n + ' of 300 got through');
B.got.length = 0; const A2 = await join(R, A.k); await wait(400); ok('the same page back again keeps its id and does not leave', A2.hello.id === A.hello.id && !B.got.some((m) => m === 'L' + A.hello.id) && A.code === 4002, 'old socket closed with ' + A.code);
A2.ws.send(JSON.stringify({ n: 'A again' })); await wait(300); B.got.length = 0; A2.ws.close(); await wait(700); ok('leaving is heard', B.got.includes('L' + A.hello.id));
const X = await join(R, key(), 'https://evil.example'); ok('another website is refused', !X.hello);
const Y = await join(R, 'short'); ok('a bad key is refused', !Y.hello);
// a small lobby: 8 in, the 9th is told it is full
const eight = await Promise.all(Array.from({ length: 8 }, () => join('lobby-5')));
ok('8 riders fit in Lobby 5', eight.every((o) => o.hello));
const ninth = await join('lobby-5'); ok('the 9th is told it is full', !ninth.hello && ninth.code === 4001, 'code ' + ninth.code);
eight[0].ws.close(); await wait(500); const again = await join('lobby-5'); ok('a place opens when one leaves', !!again.hello);
for (const o of [...eight, again, B, C]) o.ws.close();
await wait(300); console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
