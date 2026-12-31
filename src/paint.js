// Animated paint: the mastery wraps and the rarest crate wraps. A layer of
// shader work on the ski's painted panels, worked out in the ski's own space
// so the pattern sits on the hull and moves with it:
//
//   0 shift    colour-shift pearl: the colour changes with the angle you see it at
//   1 flow     liquid marble that slowly flows down the hull, with glowing seams
//   2 scan     carbon weave with a bright line sweeping nose to tail
//   3 ember    dark paint cracked with glowing seams that breathe
//   4 circuit  fine traces with pulses of light running along them
//   5 frost    ice crystals that glint as the light moves
//   6 storm    dark cloud drifting over the panels, lit by lightning
//   7 caustic  light dancing over deep water, like the bottom of a pool
//   8 nebula   deep space: drifting gas, stars, a shooting star now and then
//   9 plasma   bands of plasma that flow and surge
//  10 phantom  near-black; a wave of light leaves a glowing hex pattern behind
//  11 galaxy   a spiral galaxy inside the hull: its bright core on the bow,
//              arms sweeping back down the sides, coloured gas and three
//              depths of stars that slide over one another as you look
//              round it (the Galaxy wrap)
//
// A mastery wrap's tier editions (cosmetics.js TIER_WRAPS) lay the tier's
// finish over any of these: gold leaf, cut diamond, or every colour at once.
//
// Every animated ski (yours and other riders') shares one clock.

export const PAINT_T = { value: 0 };

const GLSL = /* glsl */ `
uniform float uPaintT;
uniform float uPaintFx;
uniform float uPaintTier;
uniform vec3 uPaintA, uPaintB, uPaintC;
varying vec3 vPaintPos;
varying vec3 vPaintEye;

float ph(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(ph(i), ph(i + vec2(1.0, 0.0)), u.x), mix(ph(i + vec2(0.0, 1.0)), ph(i + vec2(1.0, 1.0)), u.x), u.y);
}
float pfbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * pn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s;
}
// distance to the nearest cell edge (for cracks), and the cell's id
vec2 pcell(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 9.0, d2 = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(ph(i + g), ph(i + g + 17.3));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; id = ph(i + g + 3.1); } else if (d < d2) d2 = d;
  }
  return vec2(d2 - d1, id);
}
// the hull laid out flat: the deck as seen from above, the sides folded down
vec2 guv(vec3 p) { return vec2(p.x, p.z + clamp(p.z * 5.0, -1.0, 1.0) * max(0.0, 0.5 - p.y) * 0.9); }
// round stars, one to a cell at most, each twinkling in its own time
// (keep: how many cells stay empty; hue: a steady random for its colour)
float gstar(vec2 uv, float keep, float t, out float hue) {
  vec2 i = floor(uv), f = fract(uv);
  float h = ph(i);
  hue = ph(i + 5.3);
  vec2 o = 0.25 + 0.5 * vec2(ph(i + 3.7), ph(i + 9.1));
  float size = 0.07 + 0.13 * ph(i + 1.9);
  float tw = 0.55 + 0.45 * sin(t * (1.2 + h * 3.5) + h * 61.0);
  return step(keep, h) * smoothstep(size, 0.0, length(f - o)) * tw;
}
`;

// the colour and glow of the paint at this point
const APPLY = /* glsl */ `
{
  vec3 P = vPaintPos;
  float t = uPaintT;
  vec3 V = normalize(vViewPosition);
  vec3 col = diffuseColor.rgb;
  vec3 glow = vec3(0.0);
  float cover = 0.82;
  if (uPaintFx < 0.5) {
    // colour shift: face-on one colour, grazing the other, with a slow sheen
    float f = 1.0 - abs(dot(normal, V));
    float k = smoothstep(-0.05, 0.7, f + 0.28 * sin(P.x * 2.2 + t * 0.5) + 0.18 * sin(P.y * 6.0 - t * 0.7));
    col = mix(uPaintA, uPaintB, k);
    // an iridescent edge where the panel turns away from you
    col = mix(col, uPaintC, smoothstep(0.7, 1.0, f) * 0.55);
    float band = exp(-pow((P.x - (fract(t * 0.12) * 6.0 - 3.0)) * 1.4, 2.0));
    glow = uPaintC * band * 0.35 + uPaintB * k * 0.06;
    metalnessFactor = max(metalnessFactor, 0.75);
    roughnessFactor = min(roughnessFactor, 0.22);
  } else if (uPaintFx < 1.5) {
    // liquid flow
    vec2 q = vec2(P.x * 1.4 - t * 0.12, P.z * 1.8 + P.y * 1.2);
    float w = pfbm(q + vec2(pfbm(q + t * 0.05), pfbm(q * 1.3 - t * 0.04)) * 1.6);
    col = mix(uPaintA, uPaintB, smoothstep(0.38, 0.62, w));
    float seam = 1.0 - smoothstep(0.0, 0.025, abs(w - 0.5));
    glow = uPaintC * seam * (0.9 + 0.4 * sin(t * 1.3 + P.x));
    metalnessFactor = max(metalnessFactor, 0.6);
    roughnessFactor = min(roughnessFactor, 0.28);
  } else if (uPaintFx < 2.5) {
    // carbon weave and a sweeping light
    vec2 g = vec2(P.x * 18.0, (P.z + P.y) * 18.0);
    float weave = mod(floor(g.x) + floor(g.y), 2.0);
    float ridge = 1.0 - abs(fract(weave > 0.5 ? g.x : g.y) - 0.5) * 2.0;
    col = vec3(0.025, 0.027, 0.03) + vec3(0.09, 0.095, 0.1) * (0.4 + 0.6 * weave) * ridge;
    col = mix(col, uPaintA, 0.35);
    // a bright band sweeping nose to tail, leaving a fading trail
    float sx = 2.2 - fract(t * 0.3) * 5.2;
    float d = P.x - sx;
    float line = exp(-pow(d * 5.0, 2.0)) + (d > 0.0 ? exp(-d * 2.2) * 0.35 : 0.0);
    // and a thin accent line along the hull that the band lights up
    float pin = 1.0 - smoothstep(0.006, 0.014, abs(P.y - 0.02 - 0.05 * sin(P.x * 0.8)));
    glow = uPaintC * (line * 1.8 + pin * (0.35 + 1.5 * line));
    col = mix(col, uPaintB, line * 0.5);
    roughnessFactor = min(roughnessFactor, 0.3);
  } else if (uPaintFx < 3.5) {
    // embers in the cracks
    vec2 c = pcell(vec2(P.x * 3.2, (P.z + P.y * 0.8) * 3.2));
    float crack = 1.0 - smoothstep(0.0, 0.08, c.x);
    float beat = 0.55 + 0.45 * sin(t * 1.8 + c.y * 6.2832);
    col = mix(uPaintA, uPaintB, crack * 0.8);
    glow = uPaintC * crack * beat * 1.6 + uPaintC * (1.0 - smoothstep(0.0, 0.25, c.x)) * beat * 0.12;
    roughnessFactor = max(roughnessFactor, 0.45);
  } else if (uPaintFx < 4.5) {
    // circuit traces with light running along them
    vec2 g = vec2(P.x, P.z + P.y) * 9.0;
    vec2 cid = floor(g);
    vec2 f = fract(g);
    float h = ph(cid);
    float along = h > 0.5 ? f.x : f.y;
    float across = h > 0.5 ? f.y : f.x;
    float trace = (1.0 - smoothstep(0.03, 0.07, abs(across - 0.5))) * step(0.3, ph(cid + 7.0));
    float node = 1.0 - smoothstep(0.08, 0.13, length(f - 0.5));
    float pulse = pow(fract(along - t * (0.6 + h) + h * 9.0), 10.0);
    col = mix(uPaintA, uPaintB, (trace + node) * 0.5);
    glow = uPaintC * (trace * (0.15 + 2.4 * pulse) + node * 0.4);
    metalnessFactor = max(metalnessFactor, 0.5);
  } else if (uPaintFx < 5.5) {
    // frost
    vec2 q = vec2(P.x, P.z + P.y) * 5.0;
    float n = pfbm(q);
    float ridge = 1.0 - abs(pfbm(q * 1.9 + 4.0) * 2.0 - 1.0);
    col = mix(uPaintA, uPaintB, smoothstep(0.55, 0.95, ridge) * 0.8 + n * 0.2);
    vec2 sp = floor(vec2(P.x, P.z + P.y) * 40.0);
    float glint = step(0.985, ph(sp)) * pow(0.5 + 0.5 * sin(t * 3.0 + ph(sp + 3.0) * 40.0), 8.0);
    glow = uPaintC * (glint * 2.5 + smoothstep(0.75, 1.0, ridge) * 0.12);
    roughnessFactor = min(roughnessFactor, 0.2);
  } else if (uPaintFx < 6.5) {
    // storm cell
    vec2 q = vec2(P.x * 2.2 - t * 0.3, (P.z + P.y) * 2.6);
    float cl = pfbm(q * 1.4 + pfbm(q * 0.6 + t * 0.05) * 1.4);
    col = mix(uPaintA, uPaintB * 1.4, smoothstep(0.38, 0.66, cl));
    float tick = floor(t * 2.2);
    float strike = step(0.55, ph(vec2(tick, 3.0))) * exp(-fract(t * 2.2) * 7.0);
    float flick = 0.6 + 0.4 * step(0.5, ph(vec2(floor(t * 18.0), 1.0)));
    float where = smoothstep(0.5, 0.78, cl) * (0.4 + 0.6 * sin(P.x * 3.0 + ph(vec2(tick, 5.0)) * 12.0));
    // forked bolts along the cloud edges, and a glow inside the clouds
    float bolt = (1.0 - smoothstep(0.0, 0.018, abs(cl - 0.56))) * strike * flick * 4.0;
    glow = uPaintC * (strike * flick * where * 1.6 + bolt + smoothstep(0.55, 0.8, cl) * (0.14 + 0.06 * sin(t * 0.9 + P.x)));
  } else if (uPaintFx > 7.5 && uPaintFx < 8.5) {
    // MYTHIC nebula: deep space on the hull, glowing gas drifting, stars
    // twinkling, and now and then a shooting star
    vec2 q = vec2(P.x * 1.3 - t * 0.04, (P.z + P.y) * 1.5);
    float neb = pfbm(q * 1.2 + pfbm(q * 0.8 + t * 0.03) * 1.8);
    float neb2 = pfbm(q * 2.3 - t * 0.05 + 4.0);
    col = mix(uPaintA, uPaintB, smoothstep(0.35, 0.8, neb));
    vec2 sp = floor(vec2(P.x, P.z + P.y) * 55.0);
    float star = step(0.975, ph(sp)) * (0.4 + 0.6 * pow(0.5 + 0.5 * sin(t * 2.5 + ph(sp + 2.0) * 50.0), 6.0));
    float tk = floor(t * 0.5);
    float sx = fract(t * 0.5) * 9.0 - 4.5;
    float shoot = step(0.5, ph(vec2(tk, 9.0))) * exp(-pow((P.x - sx) * 3.0, 2.0)) * (1.0 - smoothstep(0.0, 0.03, abs(P.y - 0.05 - ph(vec2(tk, 4.0)) * 0.25 + (P.x - sx) * 0.08)));
    glow = uPaintC * (star * 2.4 + smoothstep(0.55, 0.85, neb) * neb2 * 0.8 + shoot * 4.0) + uPaintB * smoothstep(0.5, 0.9, neb) * 0.6;
    metalnessFactor = max(metalnessFactor, 0.4);
    roughnessFactor = min(roughnessFactor, 0.25);
  } else if (uPaintFx > 8.5 && uPaintFx < 9.5) {
    // MYTHIC plasma reactor: bands of plasma that flow and surge, the whole
    // hull breathing with energy
    vec2 q = vec2(P.x * 1.8, (P.z + P.y) * 2.2);
    float w1 = sin(q.x * 3.0 + sin(q.y * 2.0 + t * 1.3) * 1.6 - t * 1.8);
    float w2 = sin(q.y * 4.0 + sin(q.x * 1.6 - t) * 2.0 + t * 1.1);
    float pl = 0.5 + 0.25 * w1 + 0.25 * w2;
    float surge = 0.75 + 0.25 * sin(t * 3.1) + 0.15 * sin(t * 7.3);
    col = mix(uPaintA, uPaintB, smoothstep(0.2, 0.8, pl));
    float hot = smoothstep(0.78, 0.98, pl);
    glow = uPaintC * (hot * 2.6 * surge + smoothstep(0.55, 0.8, pl) * 0.35 * surge) + uPaintB * 0.08 * surge;
    roughnessFactor = min(roughnessFactor, 0.3);
  } else if (uPaintFx > 9.5 && uPaintFx < 10.5) {
    // MYTHIC phantom: near-black paint; a wave of light sweeps the hull and
    // a glowing hex pattern appears behind it, then fades away again
    vec2 g = vec2(P.x, P.z + P.y) * 7.0;
    vec2 h = vec2(g.x + g.y * 0.57735, g.y * 1.1547);
    vec2 hi = floor(h), hf = fract(h);
    float hexEdge = min(min(hf.x, hf.y), min(1.0 - hf.x, 1.0 - hf.y));
    float lines = 1.0 - smoothstep(0.02, 0.06, hexEdge);
    float sx = fract(t * 0.34) * 7.0 - 3.5;
    float behind = P.x - sx;
    float front = exp(-pow(behind * 6.0, 2.0));
    float trail = behind > 0.0 ? exp(-behind * 0.9) : 0.0;
    float cellPulse = 0.6 + 0.4 * sin(t * 4.0 + ph(hi) * 6.2832);
    col = mix(uPaintA, uPaintB, trail * 0.5 + front);
    glow = uPaintC * (front * 2.4 + lines * trail * cellPulse * 1.8 + lines * 0.14 * cellPulse);
    metalnessFactor = max(metalnessFactor, 0.7);
    roughnessFactor = min(roughnessFactor, 0.2);
  } else if (uPaintFx > 10.5 && uPaintFx < 11.5) {
    // GALAXY: space inside the hull. Each layer sits a little deeper under
    // the clear coat, so they slide over one another as you look round it
    vec3 E = normalize(vPaintEye);
    vec2 u0 = guv(P - E * 0.04); // gas, just under the surface
    vec2 u1 = guv(P - E * 0.14); // the galaxy's disc
    vec2 u2 = guv(P - E * 0.3); // the far stars
    vec3 pink = vec3(1.0, 0.22, 0.62), teal = vec3(0.08, 0.75, 0.95), gold = vec3(1.0, 0.84, 0.6);
    // the disc, seen tilted: its core up on the bow, two arms winding back
    // down the hull, turning slowly
    vec2 g = (u1 - vec2(1.12, 0.0)) * vec2(1.05, 1.35);
    float r = length(g);
    float warp = pfbm(u1 * 2.6 + 3.0);
    float sw = atan(g.y, g.x) * 2.0 - log(r + 0.03) * 3.4 + t * 0.12 + (warp - 0.5) * 1.8;
    float arm = pow(0.5 + 0.5 * cos(sw), 2.6) * exp(-r * 1.5) * smoothstep(0.02, 0.14, r);
    float core = exp(-r * r * 130.0);
    float lanes = 1.0 - 0.65 * smoothstep(0.45, 0.7, pfbm(u1 * 6.0 + 11.0));
    // clouds of gas over the rest of it, drifting
    vec2 q = u0 * 1.5 + vec2(t * 0.02, 0.0);
    float cl = pfbm(q + pfbm(q * 0.7 - t * 0.015) * 1.7);
    float cl2 = pfbm(q * 2.1 + 7.0);
    vec3 gas = mix(uPaintB, pink, smoothstep(0.35, 0.7, cl2));
    gas = mix(gas, teal, smoothstep(0.5, 0.8, pfbm(q * 0.9 + 21.0)));
    float gasK = smoothstep(0.5, 0.85, cl);
    vec3 armC = mix(mix(gold, uPaintC, smoothstep(0.03, 0.22, r)), mix(uPaintB, pink, 0.45), smoothstep(0.25, 1.0, r));
    col = uPaintA + gas * gasK * 0.3 + armC * arm * lanes * 0.3;
    // stars at three depths: a far dusting, coloured ones among the arms,
    // and a few big bright ones with a flare
    float hu;
    float s1 = gstar(u2 * 46.0, 0.7, t, hu);
    vec3 sc = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.88, 0.7), hu) * s1 * (1.0 + 2.0 * arm);
    float s2 = gstar(u1 * 23.0 + 13.0, 0.8, t, hu);
    sc += mix(teal + 0.45, pink + 0.4, hu) * s2 * 1.5;
    vec2 bu = u0 * 5.0 + 5.0;
    vec2 bi = floor(bu), bf = fract(bu) - (0.3 + 0.4 * vec2(ph(bi + 3.7), ph(bi + 9.1)));
    float big = step(0.8, ph(bi)) * (0.7 + 0.3 * sin(t * 1.7 + ph(bi + 2.0) * 40.0));
    sc += uPaintC * big * (exp(-dot(bf, bf) * 900.0) * 3.0 + exp(-abs(bf.x) * 90.0 - abs(bf.y) * 9.0) + exp(-abs(bf.y) * 90.0 - abs(bf.x) * 9.0));
    // a shooting star now and then
    float tk = floor(t * 0.4);
    float sx = 2.2 - fract(t * 0.4) * 7.0;
    float sy = (ph(vec2(tk, 4.0)) - 0.5) * 1.4 + (u0.x - sx) * 0.12;
    float trail = u0.x - sx;
    float shoot = step(0.45, ph(vec2(tk, 9.0))) * (trail > 0.0 ? exp(-trail * 3.5) : exp(trail * 60.0)) * (1.0 - smoothstep(0.0, 0.012, abs(u0.y - sy)));
    // (in the paint as well as in the glow, so they show in full sun)
    col += sc * 0.7;
    float rim = pow(1.0 - abs(dot(normal, V)), 3.0);
    glow = gas * gasK * (0.1 + 0.16 * cl2) + armC * arm * lanes * 0.85 + gold * (core * 2.0 + exp(-r * 9.0) * 0.35) + sc * 1.7 + uPaintC * shoot * 4.0 + uPaintB * rim * 0.2;
    cover = 0.97;
    roughnessFactor = min(roughnessFactor, 0.2);
  } else {
    // caustics: light through moving water
    vec2 q = vec2(P.x, P.z + P.y) * 3.4;
    float c = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 o = vec2(sin(t * 0.4 + fi * 2.1), cos(t * 0.33 + fi * 1.3)) * 1.7;
      c += abs(sin(q.x * (1.0 + fi * 0.37) + o.x + sin(q.y * 1.3 + t * 0.5 + fi)) + sin(q.y * (1.1 + fi * 0.29) + o.y));
    }
    float lines = pow(max(0.0, 1.0 - c / 3.0), 4.0);
    col = mix(uPaintA, uPaintB, 0.35 + 0.3 * sin(q.x * 0.3 + t * 0.2));
    col += uPaintB * lines * 0.8;
    glow = uPaintC * lines * 3.2;
  }
  if (uPaintTier > 0.5) {
    // The tier editions of a mastery wrap (GOLD, DIAMOND, LEGEND): the tier's
    // finish worked into whatever paint is under it.
    vec2 S = vec2(P.x, P.z + P.y);
    float fres = 1.0 - abs(dot(normal, V));
    if (uPaintTier < 1.5) {
      // GOLD: the paint goes to gold (its pattern still there, in gold),
      // with flecks of gold leaf that catch the light in turn and a slow
      // bar of gold light down the hull
      vec2 fl = floor(S * 60.0);
      float fleck = step(0.86, ph(fl)) * pow(0.5 + 0.5 * sin(t * 1.6 + ph(fl + 5.0) * 40.0), 5.0);
      float band = exp(-pow((P.x - (3.4 - fract(t * 0.14) * 6.8)) * 1.5, 2.0));
      vec3 gold = vec3(1.0, 0.74, 0.2);
      float lum = dot(col, vec3(0.3, 0.55, 0.15));
      col = mix(col, gold * (0.3 + 0.8 * lum), 0.62 + 0.3 * smoothstep(0.5, 1.0, fres));
      glow = glow * 0.8 + gold * (fleck * 1.9 + band * 0.6 + smoothstep(0.75, 1.0, fres) * 0.22 + 0.035);
      cover = 0.92;
      metalnessFactor = max(metalnessFactor, 0.85);
      roughnessFactor = min(roughnessFactor, 0.2);
    } else if (uPaintTier < 2.5) {
      // DIAMOND: the hull cut into facets. Each flashes white as the light
      // crosses it and throws a little colour, with fine sparkle all over
      vec2 c = pcell(S * 7.0);
      float edge = 1.0 - smoothstep(0.0, 0.05, c.x);
      float flash = pow(0.5 + 0.5 * sin(t * 1.3 + c.y * 31.0 + P.x * 1.5), 14.0);
      vec3 fire = 0.55 + 0.45 * cos(6.2832 * (c.y * 3.0 + t * 0.05 + vec3(0.0, 0.33, 0.67)));
      vec2 sp = floor(S * 85.0);
      float spark = step(0.965, ph(sp)) * pow(0.5 + 0.5 * sin(t * 4.0 + ph(sp + 3.0) * 50.0), 10.0);
      vec3 ice = vec3(0.82, 0.96, 1.0);
      col = mix(col, ice * (0.3 + 0.45 * c.y), 0.3 + 0.25 * flash);
      glow = glow * 0.8 + ice * (edge * 0.3 + flash * 1.1 + spark * 3.0) + fire * (flash * 1.1 + edge * 0.2);
      cover = 0.9;
      metalnessFactor = max(metalnessFactor, 0.7);
      roughnessFactor = min(roughnessFactor, 0.12);
    } else {
      // LEGEND: ribbons of every colour run through the paint and never stop
      // moving, the edges burn with them, and stars come and go
      float w = pfbm(S * 1.6 + vec2(t * 0.1, -t * 0.07) + pfbm(S * 0.9 - t * 0.05) * 1.5);
      vec3 rb = 0.5 + 0.5 * cos(6.2832 * (w * 1.6 + P.x * 0.12 + t * 0.07 + vec3(0.0, 0.33, 0.67)));
      float rib = 1.0 - smoothstep(0.0, 0.035, abs(fract(w * 4.0) - 0.5));
      vec2 sp = floor(S * 60.0);
      float star = step(0.975, ph(sp)) * pow(0.5 + 0.5 * sin(t * 3.0 + ph(sp + 2.0) * 50.0), 8.0);
      float beat = 0.8 + 0.2 * sin(t * 2.2);
      col = mix(col, rb * 0.35, 0.3);
      glow = glow * 0.75 + rb * (rib * 1.5 * beat + smoothstep(0.55, 1.0, fres) * 0.9 + 0.06) + vec3(1.0) * star * 2.6;
      metalnessFactor = max(metalnessFactor, 0.6);
      roughnessFactor = min(roughnessFactor, 0.2);
    }
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, col, cover);
  totalEmissiveRadiance += glow;
}
`;

// Put an animated paint on a built ski (its painted body panels).
// paint: { fx, a, b, c } (colours as numbers), and tier (1 GOLD, 2 DIAMOND,
// 3 LEGEND) for a tier edition of a mastery wrap
export function applyPaint(group, paint, THREE) {
  if (!paint) return;
  const uA = new THREE.Color(paint.a), uB = new THREE.Color(paint.b), uC = new THREE.Color(paint.c);
  const done = new Set();
  group.traverse((o) => {
    const m = o.material;
    if (!m || !m.isMeshPhysicalMaterial || done.has(m)) return;
    if (!(m.clearcoat > 0.4)) return; // only the painted panels
    done.add(m);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uPaintT = PAINT_T;
      sh.uniforms.uPaintFx = { value: paint.fx };
      sh.uniforms.uPaintTier = { value: paint.tier || 0 };
      sh.uniforms.uPaintA = { value: uA };
      sh.uniforms.uPaintB = { value: uB };
      sh.uniforms.uPaintC = { value: uC };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPaintPos;\nvarying vec3 vPaintEye;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaintPos = position;')
        // (which way the eye is from here, in the craft's own space)
        .replace('#include <project_vertex>', '#include <project_vertex>\nvPaintEye = -mvPosition.xyz * mat3(modelViewMatrix);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + APPLY);
    };
    m.customProgramCacheKey = () => 'paint' + paint.fx;
    m.needsUpdate = true;
  });
}
