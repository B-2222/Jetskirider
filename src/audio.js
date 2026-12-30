// Synthesised engine sound for every craft. No audio files.
//
// Engine: like a sample-based racing game. Whenever you change craft we
// synthesise short, seamlessly looping recordings of its engine at several
// rpm points, on throttle and off throttle. Each loop is a train of firing
// pulses (with the uneven, lumpy cylinder-to-cylinder spacing of a real
// engine: a triple's lope, a cross-plane V8's burble, a V12's evenness) run
// through fixed exhaust resonances, with a diesel's clatter on top. Live, the
// two loops nearest the current rpm are crossfaded and nudged in pitch, so
// the resonances stay put while the firing note sweeps, which is what makes
// it sound like an engine rather than a tape speeding up. Boats with two or
// more engines play the loops more than once, each a touch off the others,
// so they drift in and out of step like real ones.
//
// On top, depending on the craft (src/enginesounds.js says which): the wet
// exhaust gurgle, jet pump whine and water roar, outboard and gearbox whine,
// Roots and screw blower whine, turbo whistle, compressor flutter and
// blow-off, overrun crackle, anti-lag bangs, gas turbine whine and roar, a
// rev limiter, and hull slaps, splashes, spray, tyres and wind.

import { clamp, smoothstep, makeRng } from './util.js';
import { engineVoice } from './enginesounds.js';

// how the jet skis' turbos have always sounded (their boost comes from the
// physics; other turbos work theirs out here)
const SKI_TURBO = { gain: 0.026, f0: 650, f1: 4150, whoosh: 0.08, lift: 0.35, curve: 1.5, flutter: true };

// a cross-plane V8 fires left-right-right-left-right-left-left-right: the
// bank on the far side of the boat
const FAR_BANK = [0, 1, 1, 0, 1, 0, 0, 1];

// One seamless loop of engine sound at roughly `rpm`.
function synthLoop(sr, rpm, ch, onLoad) {
  const tc = 120 / rpm; // one full four-stroke cycle (two revolutions)
  const cycles = Math.max(3, Math.round(0.55 / tc));
  const len = Math.round(cycles * tc * sr);
  const realRpm = (cycles * 120 * sr) / len;
  const spc = len / cycles;
  const rng = makeRng(ch.seed * 7919 + Math.round(rpm) * 3 + (onLoad ? 1 : 0));
  const ex = new Float32Array(len);
  // a diesel's clatter: a sharp click at every firing that rings the block
  const kx = ch.knock ? new Float32Array(len) : null;
  // a triple four-stroke fires 3 times per two revolutions, a twin
  // two-stroke 4, a V8 8. Real engines are never perfectly even.
  const fires = ch.fires || 3;
  const cylOff = ch.cylOff || [0, 0.02, -0.014];
  const cylAmp = ch.cylAmp || [1, 0.84, 0.93];
  const pw = Math.max(2, Math.round(sr * 0.00045));
  const nd = sr * (onLoad ? 0.0032 : 0.0014);
  const nlen = Math.round(nd * 5);
  const camK = ch.cam ? ch.cam * clamp((ch.camRpm[1] - rpm) / (ch.camRpm[1] - ch.camRpm[0]), 0, 1) : 0;
  // a voice that stays deep on the gas (`deep`): how far in it is at these revs
  const dp = ch.deep ? smoothstep(ch.deep.rpm[0], ch.deep.rpm[1], rpm) : 0;
  for (let c = 0; c < cycles; c++) {
    for (let k = 0; k < fires; k++) {
      // no two combustion events are the same: vary strength and timing
      let a = cylAmp[k] * (1 + (rng() - 0.5) * ch.lump * 2) * (0.8 + rng() * 0.4);
      if (!onLoad) {
        a *= 0.32 + rng() * 0.22;
        if (rng() < 0.07) a *= 0.15; // the odd weak, lazy fire on overrun
      }
      if (ch.miss && rng() < ch.miss) a *= 0.06; // a cylinder that didn't light (nitro)
      // a big cam low down: the same few cylinders hardly light at all, so the
      // idle comes in lumps (and now and then one of the good ones skips too)
      if (camK) a *= (1 - camK * ch.camFire[k % ch.camFire.length]) * (rng() < 0.12 * camK ? 0.25 : 1);
      // each bank down its own pipe: the far one drops behind the near one, and
      // the beat between them is the low burble under the roar
      if (dp) a *= 1 - dp * ch.deep.bank * FAR_BANK[k % 8];
      const pos = Math.floor((c + (k + cylOff[k] + (rng() - 0.5) * 0.025) / fires) * spc);
      for (let i = 0; i < pw; i++) ex[(pos + i) % len] += a * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / pw));
      const na = a * ch.noise * (onLoad ? 1 : 0.45) * (dp ? 1 + dp * (ch.deep.noise - 1) : 1);
      for (let i = 0; i < nlen; i++) ex[(pos + i) % len] += na * (rng() * 2 - 1) * Math.exp(-i / nd) * 0.6;
      if (kx) {
        const ka = a * (0.6 + rng() * 0.8);
        kx[(pos + 2) % len] += ka;
        kx[(pos + 3) % len] -= ka * 0.6;
      }
    }
  }
  const out = new Float32Array(len);
  // a two-pole resonator, run twice round the loop so the join is seamless
  const ring = (src, f, bw, gain) => {
    const w = (2 * Math.PI * f) / sr;
    const r = Math.exp((-Math.PI * bw) / sr);
    const a1 = 2 * r * Math.cos(w);
    const a2 = -r * r;
    const g = gain * (1 - r) * 2 * Math.sin(w) * 6;
    let y1 = 0;
    let y2 = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < len; i++) {
        const y = src[i] + a1 * y1 + a2 * y2;
        y2 = y1;
        y1 = y;
        if (pass) out[i] += y * g;
      }
    }
  };
  const loadG = onLoad ? [1, 1, 1, 1] : [1, 0.75, 0.42, 0.22];
  // a two-stroke on the pipe: the chamber's resonances sharpen, rise and
  // ring out (on load most of all)
  const pk = ch.pipe ? clamp((rpm - ch.pipe[0]) / (ch.pipe[1] - ch.pipe[0]), 0, 1) * (onLoad ? 1 : 0.5) : 0;
  for (let j = 0; j < 4; j++) ring(ex, ch.f[j] * (1 + (j ? 0.12 : 0.04) * pk), ch.bw[j] * (1 - 0.3 * pk), ch.g[j] * loadG[j] * (j >= 1 ? 1 + pk * (ch.pipeG || 1) * (j === 1 ? 0.5 : 1) : 1) * (dp ? 1 + dp * (ch.deep.g[j] - 1) : 1));
  // the pressure pulse itself: a soft low thump on every firing. It gives
  // idle its putt-putt but would drone at high rpm, so it fades as revs rise.
  const thumpG = ch.thump * (onLoad ? 1 : 0.7) * Math.max(clamp(1.45 - rpm / 6500, 0.3, 1), dp ? dp * ch.deep.thump : 0);
  {
    const al = 1 - Math.exp((-2 * Math.PI * 150) / sr);
    let s1 = 0;
    let s2 = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < len; i++) {
        s1 += (ex[i] * 14 - s1) * al;
        s2 += (s1 - s2) * al;
        if (pass) out[i] += s2 * thumpG;
      }
    }
  }
  if (kx) {
    // diesel knock: the sudden pressure rise rings the block and head, most
    // at idle and light load, a gravelly rattle under it all higher up
    const kg = 9 * ch.knock * (onLoad ? 1 : 0.75) * clamp(1.4 - rpm / 2600, 0.25, 1.2);
    ring(kx, ch.knockF[0], 420, kg);
    ring(kx, ch.knockF[1], 650, kg * 0.7);
  }
  let mean = 0;
  for (let i = 0; i < len; i++) mean += out[i];
  mean /= len;
  let rms = 0;
  for (let i = 0; i < len; i++) {
    out[i] -= mean;
    rms += out[i] * out[i];
  }
  rms = Math.sqrt(rms / len) || 1;
  const k = (onLoad ? 0.26 : 0.17) / rms;
  for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * k * 1.1) / 1.1;
  return { data: out, rpm: realRpm };
}

// A blow-off valve dumping boost when you lift: "pssshh". A sharp hiss with
// a little whistle as the valve slams open, then dying away.
function synthBov(sr, seed) {
  const rng = makeRng(seed);
  const len = Math.round(sr * 0.7);
  const d = new Float32Array(len);
  const f0 = 1700 + rng() * 500;
  const hold = 0.05 + rng() * 0.03;
  const ah = Math.exp((-2 * Math.PI * 1300) / sr);
  const al = 1 - Math.exp((-2 * Math.PI * 7000) / sr);
  let hp = 0;
  let prev = 0;
  let lp = 0;
  let pk = 0;
  for (let i = 0; i < len; i++) {
    const tt = i / sr;
    const env = Math.min(1, tt / 0.004) * (tt < hold ? 1 : Math.exp(-(tt - hold) / 0.15));
    const n = rng() * 2 - 1;
    hp = ah * (hp + n - prev);
    prev = n;
    lp += (hp - lp) * al;
    const whistle = Math.sin(2 * Math.PI * f0 * tt * (1 - 0.35 * tt)) * Math.exp(-tt / 0.06) * 0.3;
    d[i] = (lp + whistle) * env;
    pk = Math.max(pk, Math.abs(d[i]));
  }
  for (let i = 0; i < len; i++) d[i] = (d[i] / (pk || 1)) * 0.85;
  return d;
}

// Compressor surge after a hard lift: "chu-tu-tu-tu-tu". Each pulse is air
// slamming back through the compressor wheel: a sharp resonant chuff with a
// tiny whistle on top. They start fast and slow down as the surge winds out.
function synthFlutter(sr, seed) {
  const rng = makeRng(seed);
  const len = Math.round(sr * 1.25);
  const d = new Float32Array(len);
  let t = 0.006;
  let rate = 22 + rng() * 6;
  const pulses = 9 + Math.floor(rng() * 5);
  const res = (f, bw) => {
    const w = (2 * Math.PI * f) / sr;
    const r = Math.exp((-Math.PI * bw) / sr);
    return { a1: 2 * r * Math.cos(w), a2: -r * r, g: (1 - r) * 2 * Math.sin(w) * 4 };
  };
  for (let k = 0; k < pulses && t < 1.12; k++) {
    const amp = Math.pow(0.84, k) * (0.8 + rng() * 0.4) * (k === 0 ? 1.25 : 1);
    const f0 = 820 + rng() * 280 - k * 26;
    const R1 = res(f0, 170);
    const R2 = res(f0 * 2.15, 420);
    const p0 = Math.floor(t * sr);
    const win = Math.floor(sr * 0.075);
    let y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    const exLen = sr * (0.0035 + rng() * 0.0015);
    for (let i = 0; i < win && p0 + i < len; i++) {
      const tt = i / sr;
      const ex = i < exLen * 3 ? (rng() * 2 - 1) * Math.exp(-i / exLen) : 0;
      const y = ex + R1.a1 * y1 + R1.a2 * y2;
      y2 = y1;
      y1 = y;
      const z = ex + R2.a1 * z1 + R2.a2 * z2;
      z2 = z1;
      z1 = z;
      // the little whistle: a fast downward chirp
      const chirp = Math.sin(2 * Math.PI * (2600 * tt - 9000 * tt * tt)) * Math.exp(-tt / 0.012) * 0.12;
      const thump = Math.sin(2 * Math.PI * 120 * tt) * Math.exp(-tt / 0.02) * 0.35;
      d[p0 + i] += amp * (y * R1.g + z * R2.g * 0.45 + ex * 0.22 + chirp + thump);
    }
    t += (1 / rate) * (0.9 + rng() * 0.2);
    rate *= 0.92;
  }
  // band-limit and normalise
  let hp = 0, prev = 0, lp = 0, pk = 0;
  const ah = Math.exp((-2 * Math.PI * 180) / sr);
  const al = 1 - Math.exp((-2 * Math.PI * 4200) / sr);
  for (let i = 0; i < len; i++) {
    hp = ah * (hp + d[i] - prev);
    prev = d[i];
    lp += (hp - lp) * al;
    d[i] = lp;
    pk = Math.max(pk, Math.abs(lp));
  }
  for (let i = 0; i < len; i++) d[i] = (d[i] / (pk || 1)) * 0.92;
  return d;
}

// Anti-lag bang: fuel lighting off in the exhaust. A crack, a low boom and a
// crackling tail. Small ones are the pops in between.
function synthBang(sr, seed, big) {
  const rng = makeRng(seed);
  const len = Math.round(sr * 0.4);
  const d = new Float32Array(len);
  const crackT = sr * (big ? 0.016 : 0.008);
  const bodyT = sr * (big ? 0.05 : 0.025);
  const boomT = sr * (big ? 0.11 : 0.05);
  const f0 = big ? 88 + rng() * 20 : 120 + rng() * 40;
  let lpC = 0, lpB = 0;
  const aC = 1 - Math.exp((-2 * Math.PI * 4800) / sr);
  const aB = 1 - Math.exp((-2 * Math.PI * 900) / sr);
  for (let i = 0; i < len; i++) {
    const n = rng() * 2 - 1;
    lpC += (n - lpC) * aC;
    lpB += (n - lpB) * aB;
    const tt = i / sr;
    const att = Math.min(1, i / (sr * 0.0004));
    const crack = lpC * Math.exp(-i / crackT) * 1.3;
    const body = lpB * Math.exp(-i / bodyT) * 2.2;
    const boom = Math.sin(2 * Math.PI * f0 * tt * (1 - tt * 1.5)) * Math.exp(-i / boomT) * (big ? 0.9 : 0.4);
    d[i] = att * (crack + body + boom);
  }
  // crackle: sparse clicks dying away
  const clicks = big ? 14 : 5;
  for (let k = 0; k < clicks; k++) {
    const p0 = Math.floor(sr * (0.02 + Math.pow(rng(), 1.6) * (big ? 0.3 : 0.15)));
    const a = (0.25 + rng() * 0.4) * (1 - p0 / len);
    for (let i = 0; i < sr * 0.0025 && p0 + i < len; i++) d[p0 + i] += a * (rng() * 2 - 1) * Math.exp(-i / (sr * 0.0006));
  }
  let pk = 0;
  for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(d[i]));
  for (let i = 0; i < len; i++) d[i] = Math.tanh((d[i] / (pk || 1)) * 1.4) * 0.9;
  return d;
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    // silenced from outside (an ad playing, or CrazyGames' sound-off
    // setting): the in-game sound button cannot turn this back on
    this.forced = false;
    this.ready = false;
    this.voice = null;
    this.limiter = 0;
    this.boost = 0;
    this.shaft = 0;
    this.prevThr = 0;
    this.flutterCool = 0;
    this.slapCool = 0;
    this.crackleT = 0;
    this.nextPop = 0;
    this.prevGear = 1;
    this.cutT = 0;
    this.turb = null;
    this.voiceDet = [0];
    this.voiceGain = [1];
    this.voiceRates = [1];
  }

  // looping white noise through a filter, into a gain (not yet connected)
  mkNoise(type, freq, q) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g);
    src.start(0, Math.random() * 2.5);
    return { f, g };
  }

  start(spec) {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.setSpec(spec);
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let ctx;
    try {
      ctx = new AC();
    } catch {
      return;
    }
    this.ctx = ctx;
    const sr = ctx.sampleRate;

    // --- master: tame the top end, glue it together ------------------------
    const master = ctx.createGain();
    master.gain.value = 0;
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 4200;
    shelf.gain.value = -6;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.006;
    comp.release.value = 0.2;
    master.connect(shelf).connect(comp).connect(ctx.destination);
    this.master = master;
    this.out = comp;

    // --- shared noise ------------------------------------------------------
    const nb = ctx.createBuffer(1, sr * 3, sr);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    // slow random wobble for the wet exhaust gurgle
    const gb = ctx.createBuffer(1, sr * 4, sr);
    const gd = gb.getChannelData(0);
    {
      let a = 0;
      let b = 0;
      const k = 1 - Math.exp((-2 * Math.PI * 16) / sr);
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < gd.length; i++) {
          a += (Math.random() * 2 - 1 - a) * k;
          b += (a - b) * k;
          if (pass) gd[i] = b;
        }
      }
      let pk = 0;
      for (let i = 0; i < gd.length; i++) pk = Math.max(pk, Math.abs(gd[i]));
      for (let i = 0; i < gd.length; i++) gd[i] /= pk || 1;
    }
    const noise = (type, freq, q) => this.mkNoise(type, freq, q);

    // --- engine bus ----------------------------------------------------------
    this.engMix = ctx.createGain();
    const drive = ctx.createGain();
    drive.gain.value = 1;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 1.6) / Math.tanh(1.6);
    }
    shaper.curve = curve;
    shaper.oversample = '2x';
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 900;
    tone.Q.value = 0.6;
    const chest = ctx.createBiquadFilter();
    chest.type = 'peaking';
    chest.frequency.value = 170;
    chest.Q.value = 0.8;
    chest.gain.value = 3;
    const engGain = ctx.createGain();
    engGain.gain.value = 0;
    this.engMix.connect(drive).connect(shaper).connect(tone).connect(chest).connect(engGain).connect(master);
    this.drive = drive;
    this.tone = tone;
    this.engGain = engGain;

    // wet exhaust: the water in the muffler makes the note wobble and burble
    const gur = ctx.createBufferSource();
    gur.buffer = gb;
    gur.loop = true;
    const gurAmp = ctx.createGain();
    gurAmp.gain.value = 0;
    gur.connect(gurAmp).connect(engGain.gain);
    gur.start();
    this.gurAmp = gurAmp;

    // rev limiter: an ignition cut that bounces ~11 times a second
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 11;
    const limAmp = ctx.createGain();
    limAmp.gain.value = 0;
    lfo.connect(limAmp).connect(engGain.gain);
    const limSmooth = ctx.createBiquadFilter();
    limSmooth.type = 'lowpass';
    limSmooth.frequency.value = 30;
    const limPitch = ctx.createGain();
    limPitch.gain.value = 0;
    lfo.connect(limSmooth).connect(limPitch);
    lfo.start();
    this.lfo = lfo;
    this.limAmp = limAmp;
    this.limPitch = limPitch;

    // intake roar: broadband air noise pulsing with every firing (and a
    // 4WD's snorkel, right by your ear)
    this.intake = noise('bandpass', 700, 0.7);
    const inGain = ctx.createGain();
    inGain.gain.value = 0;
    this.intake.g.gain.value = 1;
    this.intake.g.connect(inGain).connect(master);
    const inLfo = ctx.createOscillator();
    inLfo.type = 'sine';
    const inDepth = ctx.createGain();
    inDepth.gain.value = 0;
    inLfo.connect(inDepth).connect(inGain.gain);
    inLfo.start();
    this.inGain = inGain;
    this.inLfo = inLfo;
    this.inDepth = inDepth;
    // tiny, constant rpm wander so the note never sits dead still
    const wob = ctx.createGain();
    wob.gain.value = 0.006;
    gur.connect(wob);
    this.wobble = wob;

    // --- jet pump --------------------------------------------------------------
    this.pumpRoar = noise('bandpass', 400, 0.9);
    this.pumpRoar.g.connect(master);
    const imp = ctx.createOscillator();
    imp.type = 'triangle';
    const impF = ctx.createBiquadFilter();
    impF.type = 'bandpass';
    impF.Q.value = 6;
    const impG = ctx.createGain();
    impG.gain.value = 0;
    imp.connect(impF).connect(impG).connect(master);
    imp.start();
    this.imp = imp;
    this.impF = impF;
    this.impG = impG;
    this.vent = noise('highpass', 1700, 0.5); // pump (or prop) sucking air
    this.vent.g.connect(master);

    // --- gear whine: an outboard's gearcase, a race gearbox, a 4WD's diff
    // and transfer case, a ship's pod motors --------------------------------------
    const gwO = ctx.createOscillator();
    gwO.type = 'sawtooth';
    const gwF = ctx.createBiquadFilter();
    gwF.type = 'bandpass';
    gwF.Q.value = 6;
    const gwG = ctx.createGain();
    gwG.gain.value = 0;
    gwO.connect(gwF).connect(gwG).connect(master);
    gwO.start();
    this.gw = { o: gwO, f: gwF, g: gwG };

    // --- forced induction --------------------------------------------------------
    // the jet skis' supercharger: a clean, high whine
    const sc1 = ctx.createOscillator();
    const sc2 = ctx.createOscillator();
    sc1.type = sc2.type = 'sine';
    const scG = ctx.createGain();
    scG.gain.value = 0;
    const sc2G = ctx.createGain();
    sc2G.gain.value = 0.3;
    sc1.connect(scG);
    sc2.connect(sc2G).connect(scG);
    scG.connect(master);
    sc1.start();
    sc2.start();
    this.sc1 = sc1;
    this.sc2 = sc2;
    this.scG = scG;
    // a big blower: Roots (buzzy) or screw (purer, higher), with the rush of
    // air through it
    const blO = ctx.createOscillator();
    blO.type = 'sawtooth';
    const blF = ctx.createBiquadFilter();
    blF.type = 'bandpass';
    blF.Q.value = 2.5;
    const blG = ctx.createGain();
    blG.gain.value = 0;
    blO.connect(blF).connect(blG).connect(master);
    const blO2 = ctx.createOscillator();
    blO2.type = 'sine';
    const bl2G = ctx.createGain();
    bl2G.gain.value = 0.5;
    blO2.connect(bl2G).connect(blG);
    blO.start();
    blO2.start();
    const blAir = noise('bandpass', 800, 10);
    blAir.g.connect(master);
    this.blower = { o: blO, o2: blO2, f: blF, g: blG, air: blAir };
    // turbo: compressor whine (three partials with a slow wobble) and the
    // intake whoosh, both following the turbo shaft speed
    const twG = ctx.createGain();
    twG.gain.value = 0;
    twG.connect(master);
    const twWob = ctx.createOscillator();
    twWob.frequency.value = 5.3;
    const wobG = ctx.createGain();
    wobG.gain.value = 9; // cents
    twWob.connect(wobG);
    twWob.start();
    this.tw = [];
    for (const [mult, g] of [[1, 1], [2, 0.32], [0.5, 0.22]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og).connect(twG);
      wobG.connect(o.detune);
      o.start();
      this.tw.push({ o, mult });
    }
    this.twG = twG;
    this.whoosh = noise('bandpass', 1500, 2.2);
    this.whoosh.g.connect(master);
    const mkBuf = (data) => {
      const b = ctx.createBuffer(1, data.length, sr);
      b.getChannelData(0).set(data);
      return b;
    };
    this.flutterBufs = [11, 23, 37, 51].map((seed) => mkBuf(synthFlutter(sr, seed)));
    this.bovBufs = [3, 8, 19].map((seed) => mkBuf(synthBov(sr, seed)));
    this.bangBufs = [1, 2, 3].map((seed) => mkBuf(synthBang(sr, seed, true)));
    this.popBufs = [4, 5, 6, 7].map((seed) => mkBuf(synthBang(sr, seed, false)));
    this.nextBang = 0;
    // a nitrous shot (the desert truck's boost button)
    this.nos = noise('highpass', 3200, 0.7);
    this.nos.g.connect(master);

    // --- water + air -------------------------------------------------------------
    this.rush = noise('lowpass', 420, 0.4);
    this.hiss = noise('bandpass', 3000, 0.5);
    this.wind = noise('bandpass', 800, 0.35);
    this.lap = noise('lowpass', 240, 0.4);
    this.surfRoar = noise('lowpass', 500, 0.5); // breaking waves
    // a tyre squealing on bitumen: narrow bands of noise, a little apart, so
    // it rings and wavers like rubber does
    this.squeal = noise('bandpass', 1150, 14);
    this.squeal2 = noise('bandpass', 1720, 16);
    // metal and plastic dragging on the ground: a dirt bike's footpeg
    // touching down in a corner, or the whole bike sliding after a crash
    this.scrape = noise('bandpass', 2600, 2.5);
    for (const n of [this.rush, this.hiss, this.wind, this.lap, this.surfRoar, this.squeal, this.squeal2, this.scrape]) n.g.connect(master);

    this.ready = true;
    this.setSpec(spec);
    master.gain.linearRampToValueAtTime(this.silent ? 0 : 0.85, ctx.currentTime + 0.8);
  }

  // A gas turbine (made the first time a turbine boat is picked): the
  // compressor's whine (a blade-passing tone with a lower shaft howl and an
  // upper partial), a second set a hair off it for the other engine of a
  // twin, a breathy howl and the low roar of the exhaust.
  buildTurbine() {
    if (this.turb) return;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.master);
    const whine = [];
    for (let s = 0; s < 2; s++) {
      const set = [];
      for (const [mult, g] of [[1, 1], [0.47, 0.6], [1.93, 0.25]]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        const og = ctx.createGain();
        og.gain.value = g;
        o.connect(og).connect(out);
        o.start();
        set.push({ o, og, mult, g });
      }
      whine.push(set);
    }
    const howl = this.mkNoise('bandpass', 900, 3);
    howl.g.connect(this.master);
    const roar = this.mkNoise('lowpass', 300, 0.6);
    roar.g.connect(this.master);
    this.turb = { out, whine, howl, roar, N: 0.55 };
  }

  // (Re)build the engine loops for this craft.
  setSpec(spec) {
    this.spec = spec;
    if (!this.ready) return;
    const ctx = this.ctx;
    const v = engineVoice(spec);
    const key = v.name + '|' + spec.idleRpm + '-' + spec.maxRpm;
    if (key === this.loopKey) return;
    this.loopKey = key;
    this.voice = v;
    const t = ctx.currentTime;
    if (this.loops) {
      for (const l of this.loops) {
        l.g.gain.setTargetAtTime(0, t, 0.05);
        l.src.stop(t + 0.4);
      }
    }
    this.points = [];
    this.loops = [];
    this.boost = this.shaft = 0;
    this.crackleT = 0;
    // more than one engine: each a little off the others' pitch, and
    // together about as loud as one
    const nv = clamp(v.voices || 1, 1, 3);
    const sp = v.spread || 0;
    this.voiceDet = [0, sp, -sp * 0.8].slice(0, nv);
    const gv = [1, 0.85, 0.75].slice(0, nv);
    const norm = 1 / Math.sqrt(gv.reduce((a, b) => a + b * b, 0));
    this.voiceGain = gv.map((g) => g * norm);
    this.voiceRates = this.voiceDet.map(() => 1);
    this.blower.o.type = v.blower && v.blower.type === 'screw' ? 'triangle' : 'sawtooth';
    if (v.turbine) {
      this.buildTurbine();
      this.turb.N = v.turbine.idle;
      for (const w of this.turb.whine[1]) w.og.gain.value = v.turbine.twin ? w.g : 0;
      return; // no pistons, no loops
    }
    if (this.turb) {
      this.turb.out.gain.setTargetAtTime(0, t, 0.05);
      this.turb.howl.g.gain.setTargetAtTime(0, t, 0.05);
      this.turb.roar.g.gain.setTargetAtTime(0, t, 0.05);
    }
    const lo = v.loopRpm ? v.loopRpm[0] : spec.idleRpm * 0.9;
    const hi = v.loopRpm ? v.loopRpm[1] : spec.maxRpm * 1.06;
    const n = Math.max(v.loopRpm ? 3 : 5, Math.ceil(Math.log(hi / lo) / Math.log(1.33)) + 1);
    for (let i = 0; i < n; i++) {
      const rpm = lo * Math.pow(hi / lo, i / (n - 1));
      const pt = { rpm: 0, loops: [] };
      for (const onLoad of [true, false]) {
        const L = synthLoop(ctx.sampleRate, rpm, v, onLoad);
        const b = ctx.createBuffer(1, L.data.length, ctx.sampleRate);
        b.getChannelData(0).set(L.data);
        for (let vi = 0; vi < nv; vi++) {
          const src = ctx.createBufferSource();
          src.buffer = b;
          src.loop = true;
          const g = ctx.createGain();
          g.gain.value = 0;
          src.connect(g).connect(this.engMix);
          this.limPitch.connect(src.playbackRate);
          this.wobble.connect(src.playbackRate);
          src.start(0, Math.random() * b.duration);
          const loop = { src, g, rpm: L.rpm, on: onLoad, vi, w: 0 };
          this.loops.push(loop);
          pt.loops.push(loop);
        }
        pt.rpm = L.rpm;
      }
      this.points.push(pt);
    }
  }


  get silent() {
    return this.muted || this.forced;
  }

  setMuted(m) {
    this.muted = m;
    this.applyGain();
  }

  setForced(f) {
    this.forced = !!f;
    this.applyGain();
  }

  applyGain() {
    if (this.master) this.master.gain.setTargetAtTime(this.silent ? 0 : 0.85, this.ctx.currentTime, 0.05);
  }

  oneShotNoise(t, cutoff, peak, decay, offset = Math.random() * 2) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.7 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, offset);
    src.stop(t + decay + 0.05);
  }

  thump(t, f0, f1, peak, decay) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + decay * 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + decay + 0.05);
  }

  // big landing
  splash(strength) {
    if (!this.ready || this.silent) return;
    const t = this.ctx.currentTime;
    const s = clamp(strength, 0, 1);
    this.oneShotNoise(t, 500 + s * 2000, 0.25 + s * 0.75, 0.5 + s * 0.8);
    this.oneShotNoise(t + 0.06, 2500, 0.08 + s * 0.2, 0.9 + s * 0.6);
    this.thump(t, 105, 36, 0.4 + s * 0.6, 0.32);
  }

  // Inside a barrel: the roar of the lip coming down, hollow and booming the
  // way a big pipe is, deeper in a bigger tube, with the curtain of water
  // hissing past on one side. k: how far in (0..1), h: how high the tube is
  // (m), q: how close it is to shutting (its note climbs as it shrinks).
  tubeSound(k, h, q, t) {
    if (!this.tube) {
      if (k <= 0.01) return;
      const n = (type, f, w) => {
        const o = this.mkNoise(type, f, w);
        o.g.connect(this.master);
        return o;
      };
      this.tube = { low: n('lowpass', 150, 0.7), a: n('bandpass', 120, 3.2), b: n('bandpass', 250, 5), c: n('bandpass', 430, 6), fall: n('bandpass', 2300, 0.7) };
    }
    const T = this.tube;
    // (the note of an open pipe that wide, kept to what speakers can play)
    const f = clamp(205 / Math.max(h, 0.8), 62, 175) * (1 + 0.22 * clamp(q, 0, 1.4));
    // (never steady: the water lands in lumps)
    const w1 = 0.78 + 0.22 * Math.sin(t * 6.3) * Math.sin(t * 2.7 + 1), w2 = 0.75 + 0.25 * Math.sin(t * 9.7 + 2) * Math.sin(t * 4.1);
    const big = clamp(h / 4, 0.35, 1);
    const set = (o, g, fr, tc = 0.07) => {
      o.g.gain.setTargetAtTime(g, t, tc);
      if (fr) o.f.frequency.setTargetAtTime(fr, t, 0.09);
    };
    set(T.low, k * (1.0 + 1.3 * big) * w1, 90 + f * 0.6);
    set(T.a, k * 3.6 * w1, f);
    set(T.b, k * 2.7 * w2, f * 2.04);
    set(T.c, k * 1.5 * w1, f * 3.1);
    set(T.fall, k * 0.085 * w2, 1900 + 900 * w2);
  }

  // dropping into the tube: it goes dark and close all at once
  tubeIn(strength) {
    if (!this.ready || this.silent) return;
    const t = this.ctx.currentTime;
    const s = clamp(strength, 0, 1);
    this.thump(t, 78, 38, 0.25 + s * 0.35, 0.45);
    this.oneShotNoise(t, 420, 0.1 + s * 0.2, 0.5);
  }

  // the spit: the air squeezed up in the tube blows out the end with a
  // cloud of spray. A breath in, then a long hollow blast.
  spit(strength) {
    if (!this.ready || this.silent) return;
    const ctx = this.ctx, t = ctx.currentTime, s = clamp(strength, 0, 1);
    const blow = (type, q, f0, f1, f2, peak, up, down) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.Q.value = q;
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(f1, t + up);
      f.frequency.exponentialRampToValueAtTime(f2, t + up + down);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0008, t);
      g.gain.exponentialRampToValueAtTime(peak, t + up);
      g.gain.exponentialRampToValueAtTime(0.0008, t + up + down);
      src.connect(f).connect(g).connect(this.master);
      src.start(t, Math.random() * 1.2);
      src.stop(t + up + down + 0.05);
    };
    blow('bandpass', 1.1, 260, 1500, 420, 1.1 + 1.1 * s, 0.09, 0.75 + 0.5 * s);
    blow('lowpass', 0.6, 160, 520, 120, 0.8 + 0.9 * s, 0.06, 0.6 + 0.4 * s);
    blow('highpass', 0.5, 2600, 3600, 2400, 0.07 + 0.08 * s, 0.12, 0.9 + 0.5 * s);
    this.thump(t, 92, 34, 0.3 + 0.4 * s, 0.4);
  }

  // a body (and a bike) hitting the dirt
  crunch(strength) {
    if (!this.ready || this.silent) return;
    const t = this.ctx.currentTime;
    const s = clamp(strength, 0, 1);
    this.oneShotNoise(t, 260 + s * 500, 0.3 + s * 0.5, 0.22 + s * 0.25);
    this.oneShotNoise(t + 0.03, 3200, 0.05 + s * 0.12, 0.3);
    this.thump(t, 80, 32, 0.45 + s * 0.5, 0.28);
  }

  // hull slapping over chop
  // a tinny's belly coming down flat: a hollow boom off the thin tin, the
  // smack of the water and a short rattle of everything loose in it
  tinSlam(strength) {
    if (!this.ready || this.silent) return;
    const t = this.ctx.currentTime;
    const s = clamp(strength, 0, 1);
    this.thump(t, 168, 74, 0.45 + s * 0.55, 0.2);
    this.thump(t + 0.012, 92, 44, 0.35 + s * 0.5, 0.28);
    this.oneShotNoise(t, 900 + s * 1500, 0.22 + s * 0.6, 0.35 + s * 0.45);
    this.oneShotNoise(t + 0.05, 3200, 0.06 + s * 0.12, 0.09);
    this.oneShotNoise(t + 0.11, 2800, 0.04 + s * 0.08, 0.07);
    this.oneShotNoise(t + 0.08, 2400, 0.08 + s * 0.18, 0.9 + s * 0.5);
  }
  // an inflatable's tubes coming down flat: a deep rubbery whump, no ring to it
  tubeSlam(strength) {
    if (!this.ready || this.silent) return;
    const t = this.ctx.currentTime;
    const s = clamp(strength, 0, 1);
    this.thump(t, 112, 46, 0.4 + s * 0.5, 0.26);
    this.thump(t + 0.02, 64, 36, 0.3 + s * 0.45, 0.34);
    this.oneShotNoise(t, 600 + s * 700, 0.2 + s * 0.5, 0.4 + s * 0.4);
    this.oneShotNoise(t + 0.06, 1500, 0.06 + s * 0.14, 0.7 + s * 0.4);
  }
  slap(strength) {
    if (!this.ready || this.silent || this.slapCool > 0) return;
    this.slapCool = 0.09;
    const t = this.ctx.currentTime;
    const s = clamp(strength, 0, 1);
    this.oneShotNoise(t, 700 + s * 900, 0.08 + s * 0.22, 0.16 + s * 0.12);
    this.thump(t, 90, 48, 0.12 + s * 0.3, 0.14);
  }

  // a short bright chime (4WD School): 'step' two notes, 'lesson' three
  // rising, 'fail' two falling
  chime(kind = 'step') {
    if (!this.ready || this.silent) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const notes = kind === 'lesson' ? [784, 988, 1319] : kind === 'fail' ? [392, 262] : [880, 1319];
    notes.forEach((f, i) => {
      const t = t0 + i * (kind === 'fail' ? 0.14 : 0.085);
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(kind === 'fail' ? 0.12 : 0.15, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.55);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.6);
    });
  }

  // a police siren: level 0 (off) to 1 (right on you); fast: the yelp, close up
  siren(level, fast) {
    if (!this.ready) return;
    const ctx = this.ctx;
    if (!this.sir) {
      if (level <= 0) return;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 920;
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.3;
      const depth = ctx.createGain();
      depth.gain.value = 320;
      lfo.connect(depth).connect(o.frequency);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 2400;
      const g = ctx.createGain();
      g.gain.value = 0;
      o.connect(f).connect(g).connect(this.master);
      o.start();
      lfo.start();
      this.sir = { g, lfo };
    }
    const t = ctx.currentTime;
    this.sir.g.gain.setTargetAtTime(Math.max(0, level) * 0.045, t, 0.2);
    this.sir.lfo.frequency.setTargetAtTime(fast ? 2.8 : 0.3, t, 0.4);
  }

  flutter(amount) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.flutterBufs[(Math.random() * this.flutterBufs.length) | 0];
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const g = ctx.createGain();
    g.gain.value = 0.3 + amount * 0.5;
    src.connect(g).connect(this.master);
    src.start();
  }

  bang(at, big, amount) {
    const ctx = this.ctx;
    const bufs = big ? this.bangBufs : this.popBufs;
    const src = ctx.createBufferSource();
    src.buffer = bufs[(Math.random() * bufs.length) | 0];
    src.playbackRate.value = 0.85 + Math.random() * 0.3;
    const g = ctx.createGain();
    g.gain.value = (big ? 0.55 : 0.32) * amount * (0.7 + Math.random() * 0.4);
    src.connect(g).connect(this.master);
    src.start(at);
  }

  // a turbo's blow-off valve venting as you lift
  bov(amount) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.bovBufs[(Math.random() * this.bovBufs.length) | 0];
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const g = ctx.createGain();
    g.gain.value = 0.12 + amount * 0.22;
    src.connect(g).connect(this.master);
    src.start();
  }

  // tele: physics telemetry, ctrl: rider controls, idle: menu (quieter)
  update(tele, ctrl, sprayLevel, idle, dt = 1 / 60) {
    if (!this.ready || !this.voice) return;
    const sp = this.spec;
    const v = this.voice;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const thr = clamp(ctrl ? ctrl.throttle : 0, 0, 1);
    const car = !!sp.car;
    this.slapCool -= dt;

    // --- rpm, load + limiter ------------------------------------------------------
    const frac = (tele.rpmN - 0.11) / 0.89;
    const rn = clamp(frac, 0, 1);
    const lim = v.turbine || v.genRpm ? 0 : tele.lcArmed ? 1 : smoothstep(1.005, 1.035, tele.rpmN) * smoothstep(0.4, 0.7, thr);
    this.limiter = lim;
    // how hard the engine is working (a car's wheels load it unless they
    // are off the ground)
    const pl = car ? (tele.ground > 0 ? 1 : 0.25) : tele.pumpLoad;
    const load = clamp(Math.max(thr * (0.35 + 0.65 * pl) + tele.power * 0.25, v.lope ? 0.8 * (tele.lope || 0) : 0), 0, 1);
    this.loadS = this.loadS === undefined ? load : this.loadS + (load - this.loadS) * Math.min(1, dt * 10);
    const L = this.loadS;
    let rpm = sp.idleRpm + (sp.maxRpm - sp.idleRpm) * rn;
    // a ship's generators hold their speed and just work harder
    if (v.genRpm) rpm = v.genRpm[0] + (v.genRpm[1] - v.genRpm[0]) * clamp(0.6 * L + 0.4 * rn, 0, 1);
    // a big cam's idle (src/lope.js keeps the time; the boat rocks to the same
    // beat): with each bark the revs jump and it gets loud and hard, between
    // them it drops back to a few lazy thuds
    const lope = v.lope ? clamp(tele.lope || 0, 0, 1) : 0;
    const lopeQ = v.lope ? clamp(tele.lopeQ || 0, 0, 1) : 0;
    if (v.lope) rpm += v.lope.rpm * lope;
    this.rpm = rpm;

    // a gear change with your foot in it: the power cuts for a moment (and
    // a race motor pops)
    const gear = tele.gear || 0;
    if (car && gear > this.prevGear && this.prevGear > 0 && thr > 0.5 && !idle) {
      this.cutT = 0.09;
      if (v.crackle) this.bang(t + 0.02, false, 0.5 * v.crackle);
    }
    this.prevGear = gear;
    this.cutT = Math.max(0, this.cutT - dt);
    const cut = this.cutT > 0 ? v.shiftCut || 0 : 0;

    // turbo boost: the skis' comes from the physics; the rest build it from
    // load and revs, with lag, and a 4WD's boost button winds it right up
    const tb = sp.turbo ? SKI_TURBO : v.turbo || null;
    if (sp.turbo) this.boost = tele.boost || 0;
    else if (tb) {
      const want = clamp(L * smoothstep(tb.from, tb.from + 0.4, rn) * 0.85 + (tele.boosting ? 0.5 : 0), 0, 1);
      this.boost += (want - this.boost) * Math.min(1, dt / (want > this.boost ? tb.up : tb.down));
    }

    // pick the two loops either side of the current rpm and crossfade them;
    // each engine of a twin or triple wanders round its own pitch
    const P = this.points;
    if (P.length) {
      let i = 0;
      while (i < P.length - 2 && rpm > P[i + 1].rpm) i++;
      const x = clamp(Math.log(rpm / P[i].rpm) / Math.log(P[i + 1].rpm / P[i].rpm), 0, 1);
      const wOn = Math.sqrt(L);
      const wOff = Math.sqrt(1 - L);
      for (let vi = 0; vi < this.voiceRates.length; vi++) {
        const d = this.voiceDet[vi];
        this.voiceRates[vi] = 1 + d * (0.55 + 0.45 * Math.sin(t * (0.21 + vi * 0.17) + vi * 2.1)) * (1 - 0.55 * rn);
      }
      for (let k = 0; k < P.length; k++) {
        const w = k === i ? Math.cos((x * Math.PI) / 2) : k === i + 1 ? Math.sin((x * Math.PI) / 2) : 0;
        for (const loop of P[k].loops) {
          const target = w * (loop.on ? wOn : wOff) * this.voiceGain[loop.vi];
          if (target === 0 && loop.w === 0) continue;
          const rate = clamp((rpm * this.voiceRates[loop.vi]) / loop.rpm, 0.5, 2);
          if (loop.w === 0) loop.src.playbackRate.setValueAtTime(rate, t);
          else loop.src.playbackRate.setTargetAtTime(rate, t, 0.025);
          loop.g.gain.setTargetAtTime(target, t, 0.03);
          loop.w = target;
        }
      }
    }

    // --- engine tone and level ---------------------------------------------------
    // a jet ski's exhaust is muffled by water; out of the water it opens
    // right up. An outboard's goes out through the prop, under water, once
    // it is moving (at rest it burbles out of the idle relief). Straight
    // pipes are always open, a road car's silencer always half shut.
    const air = clamp(Math.max(tele.exposure || 0, tele.airborne ? 1 : 0), 0, 1);
    let open;
    let sub = 0;
    if (v.exhaust === 'wet') open = air;
    else if (v.exhaust === 'under') {
      open = Math.max(air * 0.85, (1 - smoothstep(2, 7, tele.speed)) * 0.4);
      sub = (1 - open) * smoothstep(3, 10, tele.speed);
    } else open = v.open ?? 1;
    // (a voice that stays deep on the gas: the top comes off as the revs rise)
    const deep = v.deep ? smoothstep(v.deep.rpm[0], v.deep.rpm[1], rpm) : 0;
    this.tone.frequency.setTargetAtTime((520 + 1500 * L * (0.5 + 0.5 * rn) + 600 * rn + 1700 * open + (v.bright || 0)) * (1 - 0.4 * sub) * (deep ? 1 - deep * v.deep.tone : 1), t, 0.06);
    this.drive.gain.setTargetAtTime((0.75 + 1.1 * L + (sp.turbo ? this.boost * 0.6 : tb ? this.boost * 0.3 : 0)) * (v.drive || 1), t, 0.05);
    let base = (0.2 + 0.24 * L + 0.1 * rn) * (1 + 0.3 * open) * (idle ? 0.45 : 1) * (v.level || 1) * (1 - 0.3 * sub);
    if (sp.turbo) base *= 1 + this.boost * 0.25;
    else if (tb) base *= 1 + this.boost * 0.1;
    if (v.nos && tele.boosting) base *= 1.15;
    if (v.lope) base *= 1 + lopeQ * (v.lope.lo + (v.lope.hi - v.lope.lo) * lope - 1);
    base *= this.far ?? 1; // (surfing: the engine you hear is off over there)
    // limiter: the ignition cut takes most of the sound away for a moment
    const cutDepth = lim * 0.42;
    this.engGain.gain.setTargetAtTime(base * (1 - cutDepth) * (1 - cut), t, cut ? 0.01 : 0.03);
    this.limAmp.gain.setTargetAtTime(base * cutDepth, t, 0.03);
    this.limPitch.gain.setTargetAtTime(lim * 0.035, t, 0.03);
    // the launch two-step stutters faster than the top-end limiter
    this.lfo.frequency.setTargetAtTime(tele.lcArmed ? 15 + Math.random() * 2 : 10.5 + Math.random() * 1.5, t, 0.08);
    // more gurgle at idle and when sitting deep, almost none flat out
    this.gurAmp.gain.setTargetAtTime(base * (0.32 * (1 - rn) + 0.06) * (1 - open * 0.8) * (v.gurgle ?? 1), t, 0.1);

    // intake roar, strongest on load at high rpm
    const fire = (rpm / 60) * ((v.fires || 3) / 2);
    const ig = base * (0.05 + 0.5 * L * rn * rn) * (1 - lim * 0.5) * (v.intake ?? 1) * (deep ? 1 + deep * (v.deep.intake - 1) : 1);
    this.intake.f.frequency.setTargetAtTime(520 + 900 * rn, t, 0.06);
    this.inLfo.frequency.setTargetAtTime(fire, t, 0.03);
    this.inGain.gain.setTargetAtTime(ig, t, 0.04);
    this.inDepth.gain.setTargetAtTime(ig * 0.7, t, 0.04);

    // --- jet pump ------------------------------------------------------------------
    const flow = v.pump ? tele.power * tele.pumpLoad : 0;
    this.pumpRoar.f.frequency.setTargetAtTime(220 + 1000 * rn, t, 0.08);
    this.pumpRoar.g.gain.setTargetAtTime(flow * 0.11 * (idle ? 0.4 : 1), t, 0.08);
    const bpf = (rpm / 60) * 3; // impeller blade passing
    this.imp.frequency.setTargetAtTime(bpf, t, 0.03);
    this.impF.frequency.setTargetAtTime(bpf, t, 0.03);
    this.impG.gain.setTargetAtTime(flow * 0.012, t, 0.08);
    const pLoad = tele.pumpLoad;
    this.vent.g.gain.setTargetAtTime(car ? 0 : tele.power * 4 * pLoad * (1 - pLoad) * 0.07, t, 0.05);

    // --- gear whine ------------------------------------------------------------------
    const gr = v.gear;
    if (gr) {
      let f;
      let gg;
      if (gr.by === 'speed') {
        // a 4WD's diff and transfer case: pitch from the road speed, and a
        // lot more of it in low range
        const s = Math.abs(tele.u ?? tele.speed);
        f = Math.max(30, s * gr.k * (tele.low ? gr.low || 1 : 1));
        gg = gr.gain * Math.min(1, s / 4) * (0.5 + 0.5 * Math.min(1, s / 25)) * (tele.low ? 2.2 : 1) * (0.6 + 0.4 * L) * (tele.ground > 0 ? 1 : 0.4);
      } else {
        f = (rpm / 60) * gr.k;
        gg = gr.gain * (0.3 + 0.7 * rn) * (0.4 + 0.6 * L);
      }
      this.gw.o.frequency.setTargetAtTime(f, t, 0.03);
      this.gw.f.frequency.setTargetAtTime(f, t, 0.03);
      this.gw.g.gain.setTargetAtTime(gg * (idle ? 0.3 : 1), t, 0.05);
    } else this.gw.g.gain.setTargetAtTime(0, t, 0.05);

    // --- superchargers -----------------------------------------------------------------
    const scF = rpm * 0.31;
    this.sc1.frequency.setTargetAtTime(scF, t, 0.04);
    this.sc2.frequency.setTargetAtTime(scF * 2.01, t, 0.04);
    this.scG.gain.setTargetAtTime(sp.supercharged && v.kind === 'ski' ? 0.014 * Math.pow(rn, 2.2) * (0.35 + 0.65 * L) * (idle ? 0.3 : 1) : 0, t, 0.06);
    const bl = v.blower;
    const B = this.blower;
    if (bl) {
      // a Roots blower pushes six pockets of air per turn and spins faster
      // than the crank: a whine that climbs with the revs
      const f = (rpm / 60) * bl.k;
      B.o.frequency.setTargetAtTime(f, t, 0.03);
      B.o2.frequency.setTargetAtTime(f * 2, t, 0.03);
      B.f.frequency.setTargetAtTime(f * 1.5, t, 0.03);
      B.air.f.frequency.setTargetAtTime(f, t, 0.03);
      const bg = bl.gain * (0.25 + 0.75 * Math.pow(rn, 1.5)) * (0.4 + 0.6 * L) * (idle ? 0.35 : 1);
      B.g.gain.setTargetAtTime(bg, t, 0.05);
      B.air.g.gain.setTargetAtTime(bg * 8, t, 0.05);
    } else {
      B.g.gain.setTargetAtTime(0, t, 0.05);
      B.air.g.gain.setTargetAtTime(0, t, 0.05);
    }

    // --- turbo ---------------------------------------------------------------------------
    if (tb) {
      const boost = this.boost;
      // shaft speed follows boost up and coasts down slowly
      const prevShaft = this.shaft;
      this.shaft += (boost - this.shaft) * Math.min(1, dt / (boost > this.shaft ? 0.22 : 1.6));
      const rising = Math.max(0, (this.shaft - prevShaft) / Math.max(dt, 1e-3));
      this.flutterCool -= dt;
      if (this.prevThr > 0.55 && thr < 0.3 && boost > 0.3 && this.flutterCool <= 0) {
        // a jet ski's compressor surges ("chu-tu-tu"); a race boat's blow-off
        // valve dumps it ("pssh"); a diesel just whistles down
        if (tb.flutter) {
          this.flutter(tele.als ? boost * 0.45 : boost);
          this.flutterCool = 0.6;
        } else if (tb.bov && !idle) {
          this.bov(boost);
          this.flutterCool = 0.6;
        }
      }
      const sh = this.shaft;
      const f1 = tb.f0 + (tb.f1 - tb.f0) * Math.pow(sh, 1.3);
      for (const { o, mult } of this.tw) o.frequency.setTargetAtTime(f1 * mult, t, 0.04);
      const spool = clamp(rising * 0.8, 0, 1);
      const lift = tb.lift ?? 0.35;
      this.twG.gain.setTargetAtTime((tb.gain * Math.pow(sh, tb.curve ?? 1.5) * (lift + (1 - lift) * L) + tb.gain * 0.46 * spool) * (idle ? 0.3 : 1), t, 0.04);
      this.whoosh.f.frequency.setTargetAtTime(700 + 2400 * sh, t, 0.05);
      this.whoosh.g.gain.setTargetAtTime((tb.whoosh * boost * (0.3 + 0.7 * L) + tb.whoosh * 0.875 * spool) * (idle ? 0.3 : 1), t, 0.05);
      // anti-lag (two-step on the line, rolling ALS off throttle): bangs and pops
      if (tele.als && !idle) {
        const amt = 0.5 + 0.5 * boost;
        if (this.nextBang < t) this.nextBang = t + 0.01;
        while (this.nextBang < t + 0.12) {
          const big = Math.random() < (tele.lcArmed ? 0.4 : 0.3);
          this.bang(this.nextBang, big, amt);
          this.nextBang += tele.lcArmed ? 0.055 + Math.random() * 0.07 : 0.07 + Math.random() * 0.15;
        }
      }
    } else {
      this.shaft = this.boost = 0;
      this.twG.gain.setTargetAtTime(0, t, 0.05);
      this.whoosh.g.gain.setTargetAtTime(0, t, 0.05);
    }
    this.nos.g.gain.setTargetAtTime(v.nos && tele.boosting && !idle ? v.nos : 0, t, 0.05);

    // --- overrun crackle: unburnt fuel lighting off in hot pipes when you
    // lift at high revs (and a nitro motor pops even at idle) ---------------------------
    if (v.crackle && !idle) {
      if (this.prevThr > 0.5 && thr < 0.2 && rn > 0.4) this.crackleT = 0.5 + 0.7 * rn;
      if (thr > 0.4) this.crackleT = 0;
      if (v.idlePops && thr < 0.15 && rn < 0.2 && Math.random() < v.idlePops * dt) this.bang(t + 0.01, Math.random() < 0.25, 0.4);
      if (this.crackleT > 0) {
        this.crackleT -= dt;
        const k = clamp(this.crackleT, 0.15, 1);
        if (this.nextPop < t) this.nextPop = t + 0.01;
        while (this.nextPop < t + 0.1) {
          this.bang(this.nextPop, Math.random() < 0.1 * v.crackle, 0.4 * Math.min(1, v.crackle) * k);
          this.nextPop += (0.035 + Math.random() * 0.15) / Math.min(1.5, 0.5 + v.crackle * 0.5);
        }
      }
    } else this.crackleT = 0;
    this.prevThr = thr;

    if (v.turbine) this.updateTurbine(v.turbine, tele, thr, rn, L, idle, dt, t);

    // --- water + air ---------------------------------------------------------------------
    const spd = clamp(tele.speed / 30, 0, 1.3);
    if (car) {
      // tyres on sand and gravel (a low rumble), and the wash when fording
      const roll = tele.ground * (0.02 + spd * 0.22) * (tele.surface === 'seal' ? 0.45 : 1) + tele.wet * (0.04 + spd * 0.4);
      this.rush.g.gain.setTargetAtTime(roll, t, 0.08);
      this.rush.f.frequency.setTargetAtTime(160 + spd * 520, t, 0.1);
      this.hiss.g.gain.setTargetAtTime(clamp((tele.wheelSlip || 0) * 0.5, 0, 0.6) * 0.18 + clamp(sprayLevel, 0, 1) * 0.15, t, 0.06);
      const sq = clamp(tele.squeal || 0, 0, 1);
      const wob = Math.sin(t * 23) * 40 + Math.sin(t * 9.3) * 60;
      this.squeal.g.gain.setTargetAtTime(sq * 0.9, t, 0.05);
      this.squeal.f.frequency.setTargetAtTime(980 + 260 * sq + wob, t, 0.03);
      this.squeal2.g.gain.setTargetAtTime(sq * 0.45, t, 0.05);
      this.squeal2.f.frequency.setTargetAtTime(1500 + 300 * sq - wob, t, 0.03);
      // (scrape: newtons of the bike's pegs, bars and plastics on the ground)
      const sc = clamp((tele.scrape || 0) / 2500, 0, 1) * clamp(spd * 4, 0, 1);
      this.scrape.g.gain.setTargetAtTime(sc * 0.35, t, 0.04);
      this.scrape.f.frequency.setTargetAtTime(1800 + 1600 * spd + Math.sin(t * 31) * 300, t, 0.03);
    } else {
      if (this.squeal) {
        this.squeal.g.gain.setTargetAtTime(0, t, 0.05);
        this.squeal2.g.gain.setTargetAtTime(0, t, 0.05);
        this.scrape.g.gain.setTargetAtTime(0, t, 0.05);
      }
      this.rush.g.gain.setTargetAtTime(tele.wet * (0.03 + spd * 0.3), t, 0.08);
      this.rush.f.frequency.setTargetAtTime(260 + spd * 900, t, 0.1);
      this.hiss.g.gain.setTargetAtTime(clamp(sprayLevel, 0, 1) * 0.22, t, 0.06);
    }
    this.wind.g.gain.setTargetAtTime(spd * spd * 0.14 + (tele.airborne ? 0.05 : 0), t, 0.1);
    this.wind.f.frequency.setTargetAtTime(450 + spd * 1100, t, 0.1);
    // on a surfboard: the water running under it, the rail in a turn, the air
    // going by, and the tube. (set by the surfing: what your board's doing)
    const bd = this.board;
    if (bd) {
      const v = clamp(bd.v / 16, 0, 1.3), on = bd.on, out = 1 - 0.45 * bd.tube;
      this.rush.g.gain.setTargetAtTime(on * (0.015 + 0.2 * v * v) * out, t, 0.08);
      this.rush.f.frequency.setTargetAtTime(420 + v * 1150 + 500 * bd.carve, t, 0.08);
      this.hiss.g.gain.setTargetAtTime(clamp(on * 0.2 * clamp(bd.carve, 0, 1.2) + 0.05 * v * on, 0, 0.3), t, 0.05);
      this.wind.g.gain.setTargetAtTime((on > 0 ? 0.14 : 0.03) * v * v * (1 - 0.7 * bd.tube), t, 0.1);
      this.wind.f.frequency.setTargetAtTime(450 + v * 900, t, 0.1);
      this.tubeSound(bd.tube, bd.h, bd.q, t);
    } else if (this.tube) this.tubeSound(0, 2, 0, t);
    // (in the tube the rest of the sea is the other side of a wall of water)
    const roar = clamp(this.surfLevel || 0, 0, 1) * (bd ? 1 - 0.4 * bd.tube : 1);
    this.surfRoar.g.gain.setTargetAtTime(roar * 0.34, t, 0.2);
    this.surfRoar.f.frequency.setTargetAtTime(330 + 600 * roar, t, 0.2);
    const lapping = car ? 0 : (1 - smoothstep(1, 6, bd ? bd.v : tele.speed)) * (bd ? 1 : tele.wet);
    this.lap.g.gain.setTargetAtTime(lapping * (0.05 + 0.04 * Math.sin(t * 1.7) * Math.sin(t * 0.63)), t, 0.2);
  }

  // A gas turbine: the gas generator idles at about 55% and takes a couple
  // of seconds to wind up and longer to wind down; the whine climbs with it
  // and the exhaust roar grows with power. A twin's second engine runs a
  // hair off the first, so the whine beats slowly.
  updateTurbine(tv, tele, thr, rn, L, idle, dt, t) {
    const T = this.turb;
    const want = tv.idle + (1 - tv.idle) * clamp(Math.max(thr * 0.9, rn), 0, 1);
    T.N += (want - T.N) * Math.min(1, dt / (want > T.N ? tv.up : tv.down));
    const n = clamp((T.N - tv.idle) / (1 - tv.idle), 0, 1);
    const f = tv.whine[0] + (tv.whine[1] - tv.whine[0]) * n;
    const off = 1.0005 + 0.0004 * Math.sin(t * 0.31);
    for (let s = 0; s < T.whine.length; s++) {
      for (const w of T.whine[s]) w.o.frequency.setTargetAtTime(f * w.mult * (s ? off : 1), t, 0.05);
    }
    const ik = idle ? 0.4 : 1;
    T.out.gain.setTargetAtTime(tv.gain * (0.45 + 0.55 * n) * ik, t, 0.08);
    T.howl.f.frequency.setTargetAtTime(600 + 1400 * n, t, 0.1);
    T.howl.g.gain.setTargetAtTime(tv.howl * (0.3 + 0.7 * n) * ik, t, 0.1);
    T.roar.f.frequency.setTargetAtTime(200 + 600 * n * (0.5 + 0.5 * L), t, 0.1);
    T.roar.g.gain.setTargetAtTime(tv.roar * (0.15 + 0.85 * n * n) * (0.5 + 0.5 * L) * ik, t, 0.1);
  }
}
