// The mini map: a round, heading-up map in the corner. The land and water
// come from the real terrain (shaded so islands and hills read), and on top:
// you, the other riders, the boats, wildlife, ramps, the wave zone and the
// race (the next gate glows). J or a tap cycles small / big / off (just small
// / big on a touch screen: with it off there'd be nothing to tap).

const MODES = [
  { size: 156, range: 420 },
  { size: 300, range: 1300 },
  null,
];

export class MiniMap {
  constructor({ world, terrain, canvas, store }) {
    this.world = world;
    this.terrain = terrain;
    this.canvas = canvas;
    this.store = store;
    this.mode = Math.min(2, parseInt(store ? store.get('minimap', '0') : '0', 10) || 0);
    this.t = 0;
    this.touch = matchMedia('(pointer: coarse)').matches;
    if (this.touch && this.mode > 1) this.mode = 0;
    this.base = this.paintBase();
    this.apply();
  }

  // the land and sea, painted once per map
  paintBase() {
    const N = 512;
    const size = this.terrain.size;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d');
    const img = g.createImageData(N, N);
    const d = img.data;
    const cell = size / N;
    for (let j = 0; j < N; j++) {
      const z = (j / N - 0.5) * size;
      for (let i = 0; i < N; i++) {
        const x = (i / N - 0.5) * size;
        const depth = this.world.depthAt(x, z);
        const h = this.terrain.land && this.terrain.land.mapHeight ? this.terrain.land.mapHeight(x, z) : this.terrain.heightAt(x, z);
        let r, gg, b;
        if (depth > 0) {
          // water: pale over the shallows, deep blue offshore
          const k = Math.min(1, depth / 14);
          r = 64 - 40 * k;
          gg = 170 - 90 * k;
          b = 196 - 50 * k;
          if (depth < 1.2) {
            r += 40;
            gg += 30;
            b += 10;
          }
        } else {
          // land: sand at the edge, green inland, rock up high; shaded from the north-west
          const hx = this.terrain.heightAt(x + cell, z) - this.terrain.heightAt(x - cell, z);
          const hz = this.terrain.heightAt(x, z + cell) - this.terrain.heightAt(x, z - cell);
          const shade = Math.max(0.55, Math.min(1.35, 1 - (hx + hz) / (cell * 2.2)));
          if (h < 1.8) [r, gg, b] = [214, 196, 150];
          else if (h < 40) [r, gg, b] = [86 + h * 0.6, 132 - h * 0.4, 70];
          else [r, gg, b] = [128, 122, 112];
          r *= shade;
          gg *= shade;
          b *= shade;
        }
        const o = (j * N + i) * 4;
        d[o] = r;
        d[o + 1] = gg;
        d[o + 2] = b;
        d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    // (a land can draw its own tracks on top)
    if (this.terrain.land && this.terrain.land.paintMap) this.terrain.land.paintMap(g, N, size);
    return c;
  }

  cycle() {
    this.mode = (this.mode + 1) % (this.touch ? 2 : MODES.length);
    if (this.store) this.store.set('minimap', this.mode);
    this.apply();
  }

  apply() {
    const m = MODES[this.mode];
    const cv = this.canvas;
    cv.hidden = !m;
    if (!m) return;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    const small = matchMedia('(max-width: 720px)').matches;
    const low = matchMedia('(max-height: 520px)').matches; // (a phone on its side)
    const sz = Math.round(m.size * (low && this.touch ? 0.64 : small ? 0.72 : 1));
    cv.style.width = cv.style.height = sz + 'px';
    cv.width = cv.height = Math.round(sz * pr);
    this.scale = pr;
    cv.classList.toggle('big', this.mode === 1);
  }

  // s: { x, z, hx, hz, riders: [{x, z}], boats: [...], gates, next, circle, ramps, zone, animals: [{x, z}] }
  draw(dt, s) {
    const m = MODES[this.mode];
    if (!m) return;
    this.t += dt;
    if (this.t < (this.touch ? 0.1 : 0.05)) return; // 20 times a second is plenty (10 on a phone)
    this.t = 0;
    const cv = this.canvas;
    const g = cv.getContext('2d');
    const W = cv.width, R = W / 2;
    const px = (R - 3 * this.scale) / m.range; // pixels per metre
    const rot = -Math.PI / 2 - Math.atan2(s.hz, s.hx);
    g.save();
    g.clearRect(0, 0, W, W);
    g.beginPath();
    g.arc(R, R, R - 2 * this.scale, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#14537c';
    g.fillRect(0, 0, W, W);
    g.translate(R, R);
    g.rotate(rot);
    g.scale(px, px);
    g.translate(-s.x, -s.z);
    const size = this.terrain.size;
    g.imageSmoothingEnabled = true;
    g.drawImage(this.base, -size / 2, -size / 2, size, size);
    const u = 1 / px; // one screen pixel, in metres
    const dot = (x, z, r, fill, stroke) => {
      g.beginPath();
      g.arc(x, z, r * u, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
      if (stroke) {
        g.lineWidth = 1.5 * u * this.scale;
        g.strokeStyle = stroke;
        g.stroke();
      }
    };
    // the wave zone
    if (s.zone) {
      g.setLineDash([6 * u * this.scale, 5 * u * this.scale]);
      g.lineWidth = 2 * u * this.scale;
      g.strokeStyle = 'rgba(255,255,255,.75)';
      g.beginPath();
      g.arc(s.zone.x, s.zone.z, s.zone.r, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
    }
    // ramps
    for (const r of s.ramps || []) dot(r.x, r.z, 3.2 * this.scale, '#ff7a1a', '#fff');
    // the race: the course while racing, the circle otherwise
    if (s.gates && s.racing) {
      g.lineWidth = 2.5 * u * this.scale;
      g.strokeStyle = 'rgba(255,210,31,.8)';
      g.beginPath();
      s.gates.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
      if (!s.open) g.closePath();
      g.stroke();
      s.gates.forEach((p, i) => dot(p.x, p.z, (i === s.next ? 5.5 : 2.6) * this.scale, i === s.next ? '#ffd21f' : 'rgba(255,255,255,.85)', i === s.next ? '#10223a' : null));
    } else if (s.circle) {
      g.lineWidth = 2.5 * u * this.scale;
      g.strokeStyle = '#ffd21f';
      g.beginPath();
      g.arc(s.circle[0], s.circle[1], Math.max(14, 5 * u * this.scale), 0, Math.PI * 2);
      g.stroke();
    }
    // boats: shaped like what they are
    for (const b of s.boats || []) {
      g.save();
      g.translate(b.x, b.z);
      g.rotate(Math.atan2(b.dz, b.dx));
      const L = Math.max(b.L, 7 * u * this.scale), B = Math.max(b.B, 3.2 * u * this.scale);
      g.fillStyle = b.type === 'cargo' ? '#c46a3c' : b.type === 'ferry' ? '#ffffff' : b.type === 'patrol' ? '#2a5cff' : b.type === 'sail' ? '#fff6c8' : '#e9eef2';
      g.beginPath();
      g.moveTo(L / 2, 0);
      g.lineTo(L * 0.15, -B / 2);
      g.lineTo(-L / 2, -B / 2);
      g.lineTo(-L / 2, B / 2);
      g.lineTo(L * 0.15, B / 2);
      g.closePath();
      g.fill();
      g.lineWidth = 1 * u * this.scale;
      g.strokeStyle = '#10223a';
      g.stroke();
      g.restore();
      // (the police after you: a red and blue light you cannot miss)
      if (b.cop) dot(b.x, b.z, 3.6 * this.scale, ((performance.now() / 220) | 0) % 2 ? '#ff2a3a' : '#3b6dff', '#ffffff');
    }
    // wildlife
    for (const a of s.animals || []) dot(a.x, a.z, 2.2 * this.scale, a.c || '#9fb3c2');
    // other riders
    for (const r of s.riders || []) dot(r.x, r.z, 4 * this.scale, '#ffd21f', '#10223a');
    // yours: the parked 4WD, the boat you left, the trailer bays
    for (const m of s.mine || []) {
      if (m.bay) dot(m.x, m.z, 2.4 * this.scale, m.c);
      else dot(m.x, m.z, 5 * this.scale, m.c, '#ffffff');
    }
    g.restore();
    // you, in the middle, always pointing up
    g.save();
    g.translate(R, R);
    const a = 7 * this.scale;
    g.beginPath();
    g.moveTo(0, -a * 1.3);
    g.lineTo(a * 0.85, a);
    g.lineTo(0, a * 0.45);
    g.lineTo(-a * 0.85, a);
    g.closePath();
    g.fillStyle = '#ff7a1a';
    g.fill();
    g.lineWidth = 1.6 * this.scale;
    g.strokeStyle = '#fff';
    g.stroke();
    g.restore();
    // north on the rim
    const na = rot - Math.PI / 2;
    const nr = R - 11 * this.scale;
    g.font = `700 ${11 * this.scale}px Outfit, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#10223a';
    g.beginPath();
    g.arc(R + Math.cos(na) * nr, R + Math.sin(na) * nr, 8 * this.scale, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.fillText('N', R + Math.cos(na) * nr, R + Math.sin(na) * nr + 0.5 * this.scale);
  }
}
