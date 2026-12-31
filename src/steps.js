// Where new players stop: a count of the first steps, so we can see which
// one loses the most people and fix that.
//
// What is sent is a step's name ("load", "ride", "l1"...), the day this device
// first played, and whether it is a phone or a computer. The server adds one
// to a total for that day and step and keeps nothing else: no name, email,
// account, IP address or anything about the device. Each step is counted once
// a device, and a device that played before this went in is never counted.
// After 30 days a device is done and sends nothing more.
//
// Light on the server: steps are held for a few seconds and sent together,
// about six small requests in a new player's whole first month.
// (server/src/steps.js adds them up; server/README.md says how to read them)
import { kv } from './storage.js';
import { dayNow } from './daily.js';

// in the order a new player meets them
export const STEPS = [
  'load', // the game finished loading
  'press', // pressed PLAY for the first time (the map screen comes up)
  'ride', // on the water for the first time
  'school', // Trick School started
  'l1', // its lessons, each one passed
  'l2',
  'l3',
  'grad', // Trick School finished
  'buy', // bought a first craft
  'lobby', // rode in a lobby with others
  'acct', // made an account
  'back1', // came back on a later day
  'back7', // came back a week or more later
];
const KEY = 'jetski-steps';
const DAYS = 30; // how long a device counts as new
const HOLD_MS = 6000;

let st = null; // { d: first day, s: [steps counted], p: [counted here, not yet sent] }
let send = null, kind = 'd', timer = 0, busy = false;

const keep = () => {
  try {
    kv.setItem(KEY, st ? JSON.stringify(st) : 'old');
  } catch {
    /* no storage: nothing is counted */
  }
};

// o.send(body, last): posts to the server (last: the page is closing)
// o.fresh: this save has never been played
// o.touch: a phone or tablet
export function initSteps(o) {
  if (st || !o || !o.send) return;
  let raw = null;
  try {
    raw = kv.getItem(KEY);
  } catch {
    return;
  }
  if (raw === 'old') return;
  const today = dayNow();
  let was = null;
  try {
    was = raw ? JSON.parse(raw) : null;
  } catch {
    /* unreadable: treated as somebody who has played before */
  }
  if (!was || !Number.isInteger(was.d) || !Array.isArray(was.s)) {
    // the first time here: only somebody who has never played is followed
    if (raw || !o.fresh) {
      try {
        kv.setItem(KEY, 'old');
      } catch {
        /* no storage */
      }
      return;
    }
    was = { d: today, s: [], p: [] };
  }
  if (today - was.d > DAYS || today < was.d) {
    st = null;
    keep();
    return;
  }
  st = { d: was.d, s: was.s.filter((x) => STEPS.includes(x)), p: (Array.isArray(was.p) ? was.p : []).filter((x) => STEPS.includes(x)) };
  send = o.send;
  kind = o.touch ? 'm' : 'd';
  keep();
  // (the page closing, or the phone put away: send what is waiting)
  addEventListener('pagehide', () => flush(true));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush(true));
  step('load');
  if (today > st.d) step('back1');
  if (today >= st.d + 7) step('back7');
  if (st.p.length) soon();
}

// this step happened (counted the first time only)
export function step(name) {
  if (!st || !STEPS.includes(name) || st.s.includes(name)) return;
  st.s.push(name);
  st.p.push(name);
  keep();
  soon();
}

const soon = () => {
  clearTimeout(timer);
  timer = setTimeout(flush, HOLD_MS);
};

async function flush(last) {
  clearTimeout(timer);
  if (!st || !st.p.length || busy || !send) return;
  const going = st.p.slice();
  const done = () => {
    st.p = st.p.filter((x) => !going.includes(x));
    keep();
  };
  // (the page is closing and the answer will never be read: better to miss a
  // step now and then than to count it again on the next visit)
  if (last === true) {
    done();
    send({ d: st.d, k: kind, s: going }, true).catch(() => {});
    return;
  }
  busy = true;
  let sent = false;
  try {
    await send({ d: st.d, k: kind, s: going }, false);
    sent = true;
    done();
  } catch {
    /* no server just now: they wait, and go with the next step or the next visit */
  }
  busy = false;
  if (sent && st && st.p.length) soon();
}

// (for the tests)
export const _reset = () => {
  st = null;
  send = null;
  busy = false;
  clearTimeout(timer);
};
