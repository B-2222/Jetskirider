// Dirt bike tricks: what the rider did in the air (and on one wheel), scored
// through the skis' own trick book, so the cash, the combo, the pop-ups, the
// missions and the dailies all work the same.
//
// A jump is counted up as it flies and paid once it's landed and stayed up:
//   air time and height, as for a ski
//   BACKFLIP / FRONT FLIP (each time round), DOUBLE ...
//   SUPERMAN (the front brake in the air), NO-HANDER (the back brake),
//   ROCK SOLID (both at once): more the longer they're held
//   SEAT GRAB (a Superman held on: they let go for the back of the seat),
//   LAZY BOY (a no-hander held on: lying back along it),
//   NAC-NAC (the front brake with the bike whipped: a leg swung off)
//   WHIP (steer in the air): more the flatter and the longer
// Two or more in one jump pay a quarter more each, and stomping the landing
// a fifth more on top. Come off and the jump is worth nothing (and the
// combo's gone, as for any crash).
//
// On the ground a WHEELIE, a STOPPIE or a POWERSLIDE (the back hung out on
// the gas) pays by the second. They hold a combo up between jumps (its clock
// starts again) but don't build it: only what you do in the air does that.
// A jump popped off the lip is worth a little more for it.

const TAU = Math.PI * 2;

export class BikeTricks {
  constructor(tricks) {
    this.t = tricks; // the Tricks the skis score through
    this.reset();
  }

  reset() {
    this.air = { on: false, time: 0, maxH: 0, y0: 0, sm: 0, nh: 0, rs: 0, wh: 0, whPeak: 0, rot: 0, sg: 0, lz: 0, nc: 0, pop: 0 };
    this.sl = { on: false, time: 0, pts: 0, grace: 0 };
    this.popQ = 0; // a pop off a lip just now, and how good (for the jump it starts)
    this.popT = 0;
    this.pend = null; // a jump that's landed, waiting to see it stays up
    this.wh = { on: false, time: 0, grace: 0 };
    this.st = { on: false, time: 0, grace: 0 };
  }

  // what a jump's worth so far (landed: a flip counts from four fifths round,
  // as the rider finishes it on the way down; still flying, only once it is)
  tally(a, landed) {
    const parts = [];
    let pts = a.time * 180 + Math.min(Math.max(a.maxH, 0), 10) * 40 + 150 * (a.pop || 0);
    const flips = Math.floor(Math.abs(a.rot) / TAU + (landed ? 0.2 : 0.03));
    if (a.rs > 0.25) {
      parts.push('ROCK SOLID');
      pts += 1300 + a.rs * 800;
    }
    // (the step on from each takes its place, and pays for the lot)
    if (a.sg > 0.2) {
      parts.push('SEAT GRAB');
      pts += 1250 + (a.sm + a.sg) * 650;
    } else if (a.sm > 0.25) {
      parts.push('SUPERMAN');
      pts += 700 + a.sm * 600;
    }
    if (a.lz > 0.2) {
      parts.push('LAZY BOY');
      pts += 1050 + (a.nh + a.lz) * 550;
    } else if (a.nh > 0.25) {
      parts.push('NO-HANDER');
      pts += 500 + a.nh * 500;
    }
    if (a.nc > 0.25) {
      parts.push('NAC-NAC');
      pts += 800 + a.nc * 600;
    }
    if (a.wh > 0.2) {
      parts.push(a.whPeak > 0.9 && a.wh > 0.45 ? 'BIG WHIP' : 'WHIP');
      pts += 350 + a.wh * 700 * a.whPeak;
    }
    if (flips > 0) {
      const back = a.rot > 0;
      parts.push((flips > 2 ? 'TRIPLE ' : flips > 1 ? 'DOUBLE ' : '') + (back ? 'BACKFLIP' : 'FRONT FLIP'));
      pts += (back ? 1500 : 1700) * flips * (flips > 1 ? 1.25 : 1);
    }
    if (parts.length > 1) pts *= 1 + 0.25 * (parts.length - 1);
    return { parts, pts, flips };
  }

  // came off: whatever was in the air (or just landed) is worth nothing.
  // Returns the points that were lost, combo and all.
  fail() {
    const a = this.pend || (this.air.on ? this.air : null);
    let lost = 0;
    if (a) {
      const s = this.tally(a, true);
      let pts = s.pts, n = s.parts.length;
      // (a flip that never got all the way round was still on the cards)
      if (!s.flips && Math.abs(a.rot) > 2) {
        pts += 1500;
        n++;
      }
      if (n) lost = Math.round(pts * this.t.combo);
    }
    this.reset();
    return lost;
  }

  // an award that holds the combo up without building it
  hold(label, pts, info) {
    const c = this.t.combo;
    this.t.award(label, pts, 'trick', info);
    this.t.combo = c;
  }

  update(dt, phys) {
    const T = phys.tele, tr = this.t;
    if (tr.comboTimer > 0) {
      tr.comboTimer -= dt;
      if (tr.comboTimer <= 0) tr.combo = 1;
    }
    tr.live = '';
    tr.livePts = 0;
    if (T.down > 0) return; // (the game calls fail() as the rider comes off)

    // --- a wheelie, a stoppie ------------------------------------------------
    const w = this.wh;
    if (!T.airborne && T.wheelie > 0 && T.speed > 3) {
      w.on = true;
      w.time = T.wheelie;
      w.grace = 0.3;
    } else if (w.on && (!T.airborne || T.airTime > 0.45) && (w.grace -= dt) <= 0) {
      w.on = false;
      if (w.time >= 1) this.hold(w.time >= 8 ? 'MONSTER WHEELIE' : w.time >= 4 ? 'LONG WHEELIE' : 'WHEELIE', w.time * 100 + (w.time >= 8 ? 800 : w.time >= 4 ? 300 : 0), { land: true });
    }
    if (w.on && w.time > 0.6) {
      tr.live = w.time >= 8 ? 'MONSTER WHEELIE' : w.time >= 4 ? 'LONG WHEELIE' : 'WHEELIE';
      tr.livePts = w.time * 100;
    }
    const s = this.st;
    if (T.stoppie > 0) {
      s.on = true;
      s.time = T.stoppie;
      s.grace = 0.25;
    } else if (s.on && (s.grace -= dt) <= 0) {
      s.on = false;
      if (s.time >= 0.5) this.hold(s.time >= 1.5 ? 'LONG STOPPIE' : 'STOPPIE', 200 + s.time * 300, { land: true });
    }
    if (s.on && s.time > 0.3) {
      tr.live = 'STOPPIE';
      tr.livePts = 200 + s.time * 300;
    }

    // --- a slide held on the gas ---------------------------------------------
    const d = this.sl;
    const slipDeg = Math.abs(T.slip || 0) * 57.3;
    if (!T.airborne && (T.slideK || 0) > 0.5 && slipDeg > 12 && T.speed > 5) {
      if (!d.on) {
        d.on = true;
        d.time = 0;
        d.pts = 0;
      }
      d.grace = 0.3;
      // (five seconds of it is as much as one slide pays for)
      if (d.time < 5) d.pts += dt * (20 + T.speed * 3) * (0.5 + Math.min(slipDeg, 60) / 60);
      d.time += dt;
      // (and while it lasts, a combo doesn't run out under it)
      if (tr.combo > 1) tr.comboTimer = Math.max(tr.comboTimer, 0.6);
    } else if (d.on && (d.grace -= dt) <= 0) {
      d.on = false;
      if (d.time >= 0.8) this.hold(d.time >= 3 ? 'LONG POWERSLIDE' : 'POWERSLIDE', d.pts + (d.time >= 3 ? 150 : 0), { land: true, slide: true });
    }
    if (d.on && d.time > 0.5) {
      tr.live = d.time >= 3 ? 'LONG POWERSLIDE' : 'POWERSLIDE';
      tr.livePts = d.pts;
    }

    // --- a pop off a lip: counted into the jump it starts --------------------
    if ((T.pops || 0) !== this.popsSeen) {
      if (this.popsSeen !== undefined) {
        this.popQ = (T.pop || 0) > 0.25 ? T.pop : 0;
        this.popT = 0.6;
      }
      this.popsSeen = T.pops || 0;
    } else if (this.popT > 0) this.popT -= dt;

    // --- the air ---------------------------------------------------------------
    const a = this.air;
    if (T.airborne) {
      if (!a.on) {
        // (straight off again after a landing that held: that jump's paid)
        if (this.pend) this.pay();
        a.on = true;
        a.time = 0;
        a.maxH = 0;
        a.y0 = phys.py;
        a.sm = a.nh = a.rs = a.wh = a.whPeak = a.rot = a.sg = a.lz = a.nc = 0;
        a.pop = this.popT > 0 ? this.popQ : 0;
        this.popT = 0;
      }
      a.time += dt;
      a.maxH = Math.max(a.maxH, phys.py - a.y0);
      a.rot = T.rot || 0;
      const sm = (T.sman || 0) > 0.6, nh = (T.nohand || 0) > 0.6;
      const sg = (T.sgrab || 0) > 0.6, lz = (T.lazy || 0) > 0.6, nc = Math.abs(T.nac || 0) > 0.6;
      if (sm && nh) a.rs += dt;
      else if (sg) a.sg += dt;
      else if (lz) a.lz += dt;
      else if (sm) a.sm += dt;
      else if (nh) a.nh += dt;
      if (nc) a.nc += dt;
      // (a whip: as far over as it's really got, not just asked for)
      const wa = Math.min(Math.abs(T.whip || 0), Math.abs(T.roll) / 0.9);
      if (wa > 0.55) {
        a.wh += dt;
        a.whPeak = Math.max(a.whPeak, Math.min(1, wa));
      }
      if (a.time > 0.45) {
        const sc = this.tally(a, false);
        const now = sm && nh ? 'ROCK SOLID' : sg ? 'SEAT GRAB' : lz ? 'LAZY BOY' : nc ? 'NAC-NAC' : sm ? 'SUPERMAN' : nh ? 'NO-HANDER' : T.flip ? (T.flip > 0 ? 'BACKFLIP' : 'FRONT FLIP') : wa > 0.55 ? 'WHIP' : '';
        tr.live = now || (sc.parts.length ? sc.parts[sc.parts.length - 1] : 'AIR');
        tr.livePts = sc.pts;
      }
    } else if (a.on) {
      a.on = false;
      a.rot = T.rot || 0;
      // down: a moment to see that it stays up before it's paid
      if (a.time > 0.55) {
        this.pend = { ...a, t: 0.3, landV: T.landV || 0, roll: Math.abs(T.roll), slip: Math.abs(T.slip) };
      }
    }
    if (this.pend && !T.airborne && (this.pend.t -= dt) <= 0) this.pay();
  }

  pay() {
    const p = this.pend, tr = this.t;
    this.pend = null;
    if (!p) return;
    const sc = this.tally(p, true);
    // (a hop is not a trick: plain air has to be a real jump to count)
    if (!sc.parts.length && p.time < 1) return;
    let pts = sc.pts;
    const label = sc.parts.length ? sc.parts.join(' + ') : p.time > 1.6 ? 'HUGE AIR' : 'BIG AIR';
    // stomped it: square, straight and not flat out of the sky
    const clean = p.roll < 0.22 && p.slip < 0.3 && p.landV < 10.5;
    if (clean && sc.parts.length) {
      pts *= 1.2;
      tr.onEvent('CLEAN LANDING', 0, 'note', tr.combo, {});
    }
    tr.award(label, pts, 'trick', { air: p.time, land: true, bike: true, parts: sc.parts.length, pop: p.pop || 0 });
  }
}
