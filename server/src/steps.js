// Where new players stop: adds one to a total for each first step a new
// device reaches (the game's src/steps.js says which, and when). Totals only:
// nothing about who sent it is read or kept, not even their address.
import { STEPS } from '../../src/steps.js';
import { dayNow } from '../../src/daily.js';
import { Bad } from './util.js';

const DAYS = 31; // a device is new for 30 days (and a clock can be a day out)

// b: { d: the day the device first played, k: 'm' or 'd', s: [steps] }
export async function count(env, b) {
  const today = dayNow();
  if (!Number.isInteger(b.d) || b.d > today + 1 || b.d < today - DAYS || !Array.isArray(b.s) || b.s.length > STEPS.length) throw new Bad('what?');
  const kind = b.k === 'm' ? 'm' : 'd';
  const names = [...new Set(b.s)].filter((s) => STEPS.includes(s));
  if (!names.length) return { ok: true };
  await env.DB.batch(names.map((s) => env.DB.prepare('INSERT INTO steps (day, kind, step, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT (day, kind, step) DO UPDATE SET n = n + 1').bind(b.d, kind, s)));
  return { ok: true };
}
