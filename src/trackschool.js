// Track School: the 4WD School of the IRONBARK RANGE. It is the same school
// as the coast's (tutorial.js: the card, the marker, the coach, pick it up
// where you left off), with the range's own four short lessons: low range,
// lockers and the crawl gauge at the camp; how a track run works (the START
// arch, gates in order, back to the last gate, what it pays); a rock ledge
// at walking pace; and a soft sand hill that wants momentum.
import { CarSchool } from './tutorial.js';
import { locksOf } from './carphysics.js';
import { trackPay } from './rangetracks.js';

export const TRACK_SCHOOL_ID = 'tut-trk'; // the career's record that it's done (it pays once)
export const TRACK_SCHOOL_PAY = 2500;
const SAVE = 'tut-trk-lesson'; // the lesson to pick up at next time
const DEG = 180 / Math.PI;
const KMH = 3.6;

export const savedTrackLesson = (g) => +g.storeGet(SAVE, '0') || 0;

export class TrackSchool extends CarSchool {
  config() {
    return {
      id: TRACK_SCHOOL_ID,
      pay: TRACK_SCHOOL_PAY,
      xp: 400,
      save: SAVE,
      offered: 'tut-trk-offered',
      name: 'TRACK SCHOOL',
      nice: 'Track School',
      offer: `<b>NEW TO THE RANGE?</b><p>Track School shows you low range, lockers and the crawl gauge, how a track run works and what it pays, a rock ledge and a soft sand hill, in 4 short lessons. It pays <b>$${TRACK_SCHOOL_PAY.toLocaleString()}</b> the first time.</p>`,
      passed: 'Passed! The tracks are all yours.',
      cert: 'Track ready',
    };
  }

  saved() {
    return savedTrackLesson(this.g);
  }

  endExtras() {
    const g = this.g;
    const i = g.spotNames().indexOf('Banksia Run');
    return {
      more: 'Start with <b>Banksia Run</b> (green). <b>Washaway</b> (blue) has a bog hole that needs a snorkel. <b>Devil\'s Staircase</b> (black) wants every diff locked.',
      acts: i >= 0 ? [{ label: 'GO TO BANKSIA RUN', always: true, fn: () => (this.closeEnd(), g.teleport(i)) }] : [],
    };
  }

  build() {
    const g = this.g;
    const land = g.coastScene.land;
    const C = g.spec.car;
    const K = (n) => this.K(n);
    const rng = g.psiRange();
    const stock = rng ? rng.stockPsi : 32;
    const part = C.drive === 'part' || C.drive === 'rwd';
    const locks = locksOf(C);
    const lockName = (p) => locks[p.lock] || 'OPEN';
    const allLocked = (p) => p.lock >= locks.length - 1;
    const money = (n) => '$' + n.toLocaleString('en-US');
    const star = g.starMult ? g.starMult() : 1;
    const track = (id) => land.tracks.find((t) => t.id === id);
    const zone = (T, name) => T.zones.find((z) => z.p.name === name);
    const at = (T, s) => {
      const q = land.trackPoint(T, s);
      return { x: q.x, z: q.z, yaw: q.yaw };
    };
    const ring = (T, s, r = 6) => {
      const q = land.trackPoint(T, s);
      return { x: q.x, z: q.z, r };
    };
    // how far along this track the 4WD is (null: not on it)
    const sOn = (t, T) => {
      const q = land.nearestTrack(t.p.px, t.p.pz, 30, this._q2 || (this._q2 = {}));
      return q && q.t === T ? q.s : null;
    };
    const run = () => (g.courses && g.courses.run) || null;
    // touch buttons for the 4WD controls, and the air hose
    const btn = {
      drive: { label: '4WD', fn: () => g.carDrive(), touch: true },
      low: { label: 'LOW RANGE', fn: () => g.carLow(), touch: true },
      lock: { label: 'LOCK', fn: () => g.carLock(), touch: true },
    };
    const air = (to, step) => ({
      label: step < 0 ? 'LET AIR OUT' : 'PUMP UP',
      main: true,
      fn: () => {
        const now = Math.round(g.phys.psi);
        const next = step < 0 ? Math.max(to, now + step) : Math.min(to, now + step);
        if (next === now) return;
        g.airTo(next);
        this.hiss(step < 0);
      },
    });
    const stuckCoach = (t, dt, msg) => {
      const p = t.p;
      if (p.ctrl.throttle + p.ctrl.brake > 0.5 && t.T.speed < 0.8) t.data.stuck = (t.data.stuck || 0) + dt;
      else t.data.stuck = Math.max(0, (t.data.stuck || 0) - dt * 2);
      if (t.data.stuck > 2.5) {
        if (!t.data.stuckOnce) t.fault('Got stuck');
        t.data.stuckOnce = true;
        return msg;
      }
      return null;
    };
    // on its side or its roof for a couple of seconds: the lesson again
    const rolled = (t, dt, why) => {
      t.data.over = t.T.uy < 0.35 ? (t.data.over || 0) + dt : 0;
      if (t.data.over > 2) t.fail(why);
    };
    // the set-up a crawl wants, as the card's buttons and its status line
    const crawlActs = () => [...(part && !g.phys.awd ? [btn.drive] : []), ...(C.low && !g.phys.low ? [btn.low] : []), ...(!allLocked(g.phys) ? [btn.lock] : [])];
    const crawlSet = (p) => p.awd && (p.low || !C.low) && allLocked(p);
    // "4WD (C), low range (Z) and every diff locked (X)", for this 4WD
    const setText = () => {
      const l = [...(part ? [`4WD (${K('drive')})`] : []), ...(C.low ? [`low range (${K('low')})`] : []), `every diff locked (${K('lock')})`];
      const s = l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0];
      return s.charAt(0).toUpperCase() + s.slice(1);
    };
    const setWord = (p) => (part ? (p.awd ? '4WD' : '2WD') + ' · ' : '') + (C.low ? (p.low ? 'LOW' : 'HIGH') + ' · ' : '') + lockName(p);
    const L = [];
    const camp = g.carSpot0();
    const B = track('banksia'), S = track('staircase');
    const gauge = g.mobile ? 'at the top of the screen' : 'at the bottom left';

    // 1. the camp: 4WD, low range, lockers, and the gauge that shows them
    L.push({
      id: 'camp',
      name: 'LOW RANGE AND LOCKERS',
      place: camp,
      intro: 'The Ironbark Range is slow, rough country: clay ruts, rock ledges, bog holes and soft sand. Before any track, set the 4WD up to crawl.',
      steps: [
        ...(part
          ? [
              {
                title: 'Into 4WD',
                text: () => `Your ${g.spec.name} drives its back wheels until you ask for more. Press ${K('drive')} for <b>4WD</b> (under 30 km/h).`,
                acts: () => [btn.drive],
                check: (t) => {
                  t.status(t.p.awd ? '4WD' : '2WD');
                  return t.p.awd;
                },
              },
            ]
          : []),
        ...(C.low
          ? [
              {
                title: 'Low range',
                text: () => `Stop, then press ${K('low')} for <b>low range</b>. Everything is geared right down: slow, strong and easy to place on a ledge.`,
                acts: () => (part && !g.phys.awd ? [btn.drive, btn.low] : [btn.low]),
                check: (t) => {
                  t.status(t.p.low ? 'LOW RANGE' : 'HIGH RANGE');
                  return t.p.low;
                },
                coach: (t) => (t.T.speed > 3 ? 'Stop first: low range only goes in when you are nearly stopped.' : null),
              },
            ]
          : []),
        {
          title: 'Lock the diffs',
          text: () => `Press ${K('lock')} until LOCKS says <b>${locks[locks.length - 1]}</b>. An open diff sends the drive to whichever wheel is easiest to turn, so one wheel in the air stops you. Locked, they all turn together.`,
          acts: () => [btn.lock],
          check: (t) => {
            t.status(lockName(t.p));
            return allLocked(t.p);
          },
        },
        {
          title: 'The crawl gauge',
          text: () =>
            `The <b>crawl gauge</b> ${gauge} comes up in low range and on a track. <b>PITCH</b> and <b>ROLL</b> are how far the 4WD is tipped: it goes amber, then red, before it goes over. The four blocks are your wheels: <b>green</b> grips, <b>amber</b> spins, a <b>dashed outline</b> is in the air. Yellow diamonds are locked diffs. Drive to the ring and watch it.`,
          goal: { x: camp.x - 32, z: camp.z - 6, r: 5 },
          check: (t) => {
            t.status('PITCH ' + Math.round(t.T.pitch * DEG) + '° · ROLL ' + Math.round(Math.abs(t.T.roll) * DEG) + '°');
            return t.dist < t.goal.r;
          },
        },
      ],
    });

    // 2. a track run, on the first two gates of the green track
    const C0 = land.courses.find((c) => c.id === 'banksia');
    const pays = land.courses.map((c) => `${c.name} <b>${money(trackPay(c, -1, 0, star))}</b>`).join(', ');
    L.push({
      id: 'run',
      name: 'A TRACK RUN',
      place: at(B, 2),
      setup: () => g.courses && g.courses.cancel('left'),
      intro: 'Three tracks leave the camp and come back to it: green, blue and black. Each is a run against the clock, and it pays when you reach its finish.',
      steps: [
        {
          title: 'Through the START arch',
          text: () => `Drive through the <b>START</b> arch of ${C0.name}. As you roll up, the line at the bottom says how long the track is and <b>what this run pays</b>. The clock starts as you go under.`,
          goal: { x: C0.gates[0].x, z: C0.gates[0].z, r: 3 },
          check: (t) => {
            const r = run();
            t.status(r ? 'CLOCK RUNNING' : '');
            return !!r && r.c === C0;
          },
        },
        {
          title: 'Every gate, in order',
          text: () =>
            `The chip with the clock shows your time and the gates. Take <b>every gate in order</b>, between its posts, and stay on the track. Leave it or go round a gate, and you are put back at the last gate with 15 seconds added. You cannot cut the course. Pass the next two gates.`,
          check: (t) => {
            const r = run();
            if (!r || r.c !== C0) {
              t.status('NO RUN');
              return false;
            }
            t.progress((r.i - 1) / 2);
            t.status('GATE ' + (r.i - 1) + ' OF 2');
            return r.i >= 3;
          },
          coach: () => (run() ? null : 'The run ended. Go back and drive through the START arch again.'),
        },
        {
          title: 'Back to the last gate',
          text: () => `Rolled it, drowned it or bogged to the axles? ${g.mobile ? 'The button below' : K('reset')} puts you back at the last gate with 15 seconds added, and the run carries on. One mistake never ends a run. Try it now.`,
          acts: () => [{ label: 'BACK TO THE LAST GATE', main: true, always: true, fn: () => g.respawn(true) }],
          start: (t) => (t.data.n0 = run() ? run().resets : -1),
          check: (t) => {
            const r = run();
            if (!r) return false;
            if (t.data.n0 < 0) t.data.n0 = r.resets;
            return r.resets > t.data.n0;
          },
          coach: () => (run() ? null : 'The run ended. Go back and drive through the START arch again.'),
        },
        {
          title: 'What a track pays',
          text: () =>
            `Reach the <b>FINISH</b> and the track pays: ${pays}, and up to half as much again for a medal time. A track pays <b>in full once a week</b>. Finish the same one again that week and it pays half, then a fifth, so drive them all. The arch always says what this run pays.`,
          acts: () => [{ label: 'GOT IT', main: true, always: true, fn: () => (this.data.ok = true) }],
          check: (t) => !!t.data.ok || t.stepT > 30,
        },
      ],
    });

    // 3. rock: the ledges of the black track, at walking pace
    const ZS = zone(S, 'THE STAIRCASE');
    const rockPsi = Math.min(stock, 18);
    L.push({
      id: 'rock',
      name: 'ROCK LEDGES',
      place: at(S, ZS.s0 - 18),
      setup: () => g.courses && g.courses.cancel('left'),
      intro: 'Rock is all grip and no forgiveness. Soft tyres, low range, every diff locked, and walking pace: let each tyre climb its own step.',
      steps: [
        ...(stock > 20
          ? [
              {
                title: 'Air down',
                text: () => `Let your tyres down to about <b>${rockPsi} psi</b> (road pressure is ${stock}). A soft tyre wraps round a rock edge and grips it. Press the button below${g.input.usingGamepad ? ' or ' + K('act') : ''}.`,
                acts: () => [air(rockPsi, -4)],
                check: (t) => {
                  const psi = Math.round(t.p.psi);
                  t.status('TYRES ' + psi + ' psi');
                  t.progress((stock - psi) / Math.max(1, stock - rockPsi));
                  return psi <= rockPsi + 2;
                },
              },
            ]
          : []),
        {
          title: 'Set up to crawl',
          text: () => `${setText()}, as you did at the camp.`,
          acts: crawlActs,
          check: (t) => {
            t.status(setWord(t.p));
            return crawlSet(t.p);
          },
          coach: (t) => (C.low && !t.p.low && t.T.speed > 3 ? 'Stop first: low range only goes in when you are nearly stopped.' : null),
        },
        {
          title: 'Climb the ledges',
          text: () => `Crawl up the steps to the ring, <b>under 10 km/h</b>. Square up to each ledge, ease the front tyres onto it and keep a steady foot. Watch the gauge: a wheel in the air is fine with the diffs locked.`,
          goal: ring(S, ZS.s1 + 10),
          check: (t, dt) => {
            const s = sOn(t, S);
            if (s !== null) t.progress((s - (ZS.s0 - 18)) / (ZS.s1 + 10 - (ZS.s0 - 18)));
            const w = t.T.wheels;
            if (w && w.filter((x) => !x.contact).length === 1 && s !== null && s > ZS.s0 - 2 && s < ZS.s1 + 2 && !t.data.flex) {
              t.data.flex = true;
              t.pop('WHEEL UP! The locked diffs keep you climbing.');
            }
            t.status('PITCH ' + Math.round(t.T.pitch * DEG) + '° · ' + Math.round(t.kmh) + ' km/h');
            rolled(t, dt, 'Rolled it. Square up to each ledge, and go slower.');
            return t.dist < t.goal.r;
          },
          coach: (t, dt) => {
            const s = sOn(t, S);
            const inZone = s !== null && s > ZS.s0 - 6 && s < ZS.s1 + 4;
            if (!crawlSet(t.p)) return 'Not set up: ' + setWord(t.p) + '. You want 4WD, low range and every diff locked.';
            if (inZone && t.kmh > 20 && !t.data.fast) {
              t.data.fast = true;
              t.fault('Too fast on the ledges');
            }
            if (inZone && t.kmh > 14) return 'Slow down! Hit a ledge fast and it throws the 4WD. Walking pace.';
            if (Math.abs(t.T.roll) > 0.45) return 'Tipping! Ease off and steer down the slope.';
            return stuckCoach(t, dt, `Hung up? Back off a metre and take the step again with a little more go, or put a tyre on the step instead of straddling it. ${K('reset')} if you are really stuck.`);
          },
        },
      ],
    });

    // 4. sand: the long soft hill of the green track, which wants a run-up
    const ZB = zone(B, 'THE BIG SOFTY');
    const sandPsi = Math.min(stock, 16);
    const foot = ZB.s0 - 62, topS = ZB.s1 + 8;
    L.push({
      id: 'sand',
      name: 'THE SAND HILL',
      place: at(B, foot),
      setup: () => g.courses && g.courses.cancel('left'),
      intro: 'Soft sand uphill is the opposite of rock: it wants momentum. Soft tyres, high range, a run-up on the flat, and your foot in all the way to the top.',
      steps: [
        {
          title: 'Set up for sand',
          text: () => `${stock > sandPsi + 2 ? `Tyres down to about <b>${sandPsi} psi</b> so they float on top. ` : ''}${C.low ? `Back to <b>high range</b> (${K('low')}): low range is too slow to carry speed. ` : ''}4WD stays on.`,
          acts: () => [...(Math.round(g.phys.psi) > sandPsi + 2 ? [air(sandPsi, -4)] : []), ...(g.phys.low ? [btn.low] : []), ...(part && !g.phys.awd ? [btn.drive] : [])],
          check: (t) => {
            const psi = Math.round(t.p.psi);
            t.status('TYRES ' + psi + ' psi' + (C.low ? (t.p.low ? ' · LOW' : ' · HIGH') : '') + (part ? (t.p.awd ? ' · 4WD' : ' · 2WD') : ''));
            return psi <= sandPsi + 2 && !t.p.low && t.p.awd;
          },
          coach: (t) => (t.p.low && t.T.speed > 3 ? 'Stop first: the range lever only moves when you are nearly stopped.' : null),
        },
        {
          title: 'Up the Big Softy',
          text: () => `Build speed on the flat, then <b>keep your foot in</b> all the way up to the ring. Steer smoothly and never lift: stop on the slope and the sand has you.`,
          goal: ring(B, topS, 7),
          check: (t, dt) => {
            const s = sOn(t, B);
            if (s !== null) t.progress((s - foot) / (topS - foot));
            t.status(Math.round(t.kmh) + ' km/h');
            rolled(t, dt, 'Rolled it. Keep it pointing straight up the hill.');
            // stopped on the slope with the gas on: it is not going to make it from there
            const on = s !== null && s > ZB.s0 + 6 && s < ZB.s1;
            t.data.bog = on && t.T.speed < 1.2 && t.p.ctrl.throttle > 0.4 ? (t.data.bog || 0) + dt : Math.max(0, (t.data.bog || 0) - dt);
            if (t.data.bog > 4) t.fail('Bogged on the slope. Back to the bottom: build speed on the flat first, then hold it.');
            return t.dist < t.goal.r;
          },
          coach: (t) => {
            const s = sOn(t, B);
            const on = s !== null && s > ZB.s0 && s < ZB.s1;
            if (t.p.psi > sandPsi + 6) return 'Hard tyres dig in! Let some air out first.';
            if (t.p.low) return `Low range is too slow here: back to high (${K('low')}).`;
            if (on && t.kmh < 9 && t.T.speed > 1.2) return 'Nearly stopped! Keep your foot down and hold a straight line.';
            return null;
          },
        },
      ],
    });
    return L;
  }
}
