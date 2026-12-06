// Suspension and tyre tuning for the 4WDs: ride height, how soft the
// springs are, tyre size, tyre pressure and the gearbox. Saved per car
// and turned into a tuned copy of the car's spec (the physics and the
// model both read from that). Others online see your lift and tyres.

const IN = 0.0254;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// the stock tyre (diameter, inches) and how far each setting goes
export function tuneRange(spec) {
  const C = spec.car;
  const R0 = C.R0 ?? C.R;
  const stock = Math.round((R0 * 2) / IN);
  return {
    lift: [C.liftMin ?? -2, C.liftMax ?? 6], // inches up or down from stock
    tyre: [C.tyreMin ?? stock - 2, C.tyreMax ?? stock + 6], // tyre diameter, inches
    psi: [10, 45],
    stockTyre: stock,
    stockPsi: C.psi || 32,
  };
}

export function stockTune(spec) {
  const r = tuneRange(spec);
  return { lift: 0, soft: 0.5, tyre: r.stockTyre, psi: r.stockPsi, manual: false };
}

// a saved tune, cleaned up (and filled in where anything is missing)
export function cleanTune(spec, t) {
  const s = stockTune(spec);
  if (!t || typeof t !== 'object') return s;
  const r = tuneRange(spec);
  const num = (v, d) => (Number.isFinite(+v) ? +v : d);
  return {
    lift: clamp(Math.round(num(t.lift, 0) * 2) / 2, r.lift[0], r.lift[1]),
    soft: clamp(num(t.soft, 0.5), 0, 1),
    tyre: clamp(Math.round(num(t.tyre, s.tyre)), r.tyre[0], r.tyre[1]),
    psi: clamp(Math.round(num(t.psi, s.psi)), r.psi[0], r.psi[1]),
    manual: !!t.manual,
  };
}

export function isStock(spec, t) {
  const s = stockTune(spec);
  return t.lift === s.lift && Math.abs(t.soft - s.soft) < 0.01 && t.tyre === s.tyre && t.psi === s.psi;
}

// the car's spec with this tune in it
export function applyTune(spec, t) {
  if (!spec.car || !t) return spec;
  const C = spec.car;
  const R0 = C.R0 ?? C.R;
  const t2 = cleanTune(spec, t);
  // (the stock size is the real stock tyre, not its rounded inches)
  const R = t2.tyre === tuneRange(spec).stockTyre ? R0 : (t2.tyre * IN) / 2;
  const liftM = t2.lift * IN;
  // softness 0..1 (0.5 stock): the spring rate goes from 1.6x stiffer to
  // 1.6x softer; stiffer springs get a bit more damping to match. Softer
  // springs keep most of the shocks' grip (fitting soft coils doesn't make
  // the shocks weaker), so a soft rig soaks bumps up instead of pogoing
  const hzK = Math.pow(1.6, (0.5 - t2.soft) * 2);
  const zK = t2.soft > 0.5 ? Math.pow(hzK, -0.8) : 1 + (0.5 - t2.soft) * 0.5;
  const car = {
    ...C,
    R,
    R0,
    cgH0: C.cgH0 ?? C.cgH,
    // the body goes up with the lift kit and with taller tyres
    lift: (C.lift || 0) + liftM + (R - R0),
    liftKit: liftM,
    hz: C.hz * hzK,
    hzF: C.hzF ? C.hzF * hzK : C.hzF,
    hzR: C.hzR ? C.hzR * hzK : C.hzR,
    zeta: C.zeta * zK,
    psi: t2.psi,
    // a bigger wheel and tyre is heavier to spin up
    Iw: (C.Iw || 3.2) * Math.pow(R / R0, 2.5),
    tyreW: (C.tyreW || 0.285) * Math.pow(R / R0, 0.8),
  };
  return { ...spec, car, tune: t2 };
}

// what others need to draw your car: lift and tyre size (in a presence field)
export function tuneLook(t) {
  return t ? [t.lift, t.tyre] : null;
}

export function lookTune(spec, a) {
  if (!spec.car || !Array.isArray(a)) return null;
  return cleanTune(spec, { lift: a[0], tyre: a[1] });
}
