// Where new players stop: reads the totals the game sends (src/steps.js) and
// prints them as a ladder. Totals only: there is nothing else in the table.
//   node tools/steps.mjs              the last 14 days, from the live database (read only)
//   node tools/steps.mjs --days 30
//   node tools/steps.mjs --local      from the test database on this computer
import { query } from './d1.mjs';
import { STEPS } from '../../src/steps.js';
import { dayNow } from '../../src/daily.js';

const args = process.argv.slice(2);
const local = args.includes('--local');
const days = Number(args[args.indexOf('--days') + 1]) || 14;
const from = dayNow() - days + 1;
const rows = query(`SELECT day, kind, step, n FROM steps WHERE day >= ${from} ORDER BY day`, local);
const NAMES = {
  load: 'The game loaded', press: 'Pressed PLAY', ride: 'On the water', school: 'Trick School started', l1: 'Lesson 1 passed', l2: 'Lesson 2 passed', l3: 'Lesson 3 passed',
  grad: 'Trick School finished', buy: 'Bought a first craft', lobby: 'Rode in a lobby', acct: 'Made an account', back1: 'Came back on a later day', back7: 'Came back a week or more later',
};
const sum = (pick) => { const t = {}; for (const r of rows) if (pick(r)) t[r.step] = (t[r.step] || 0) + r.n; return t; };
const ladder = (title, t) => {
  const top = t.load || 0;
  console.log(`\n${title}: ${top} new player${top === 1 ? '' : 's'}`);
  if (!top) return;
  let before = top;
  for (const s of STEPS) {
    const n = t[s] || 0;
    // (the lessons and the school follow one another; the rest are compared with everyone who loaded)
    const inRow = ['press', 'ride', 'school', 'l1', 'l2', 'l3', 'grad'].includes(s);
    const lost = inRow && before ? `  (${Math.round((1 - n / before) * 100)}% lost since the step above)` : '';
    console.log(`  ${NAMES[s].padEnd(30)} ${String(n).padStart(6)}  ${String(Math.round((n / top) * 100)).padStart(3)}% of new players${s === 'load' ? '' : lost}`);
    if (inRow) before = n;
  }
};
console.log(`New players' first steps, ${days} days to today (Perth days), ${local ? 'test database on this computer' : 'live game'}`);
ladder('Everyone', sum(() => true));
ladder('Phones and tablets', sum((r) => r.kind === 'm'));
ladder('Computers', sum((r) => r.kind === 'd'));
// (somebody who started in the last day or week has not had the chance to come back yet)
const old1 = sum((r) => r.day < dayNow()), old7 = sum((r) => r.day <= dayNow() - 7);
if (old1.load) console.log(`\nCame back on a later day: ${old1.back1 || 0} of the ${old1.load} who started before today (${Math.round(((old1.back1 || 0) / old1.load) * 100)}%)`);
if (old7.load) console.log(`Came back a week or more later: ${old7.back7 || 0} of the ${old7.load} who started a week or more ago (${Math.round(((old7.back7 || 0) / old7.load) * 100)}%)`);
