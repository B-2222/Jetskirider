// What you see at the MX track (mxtrack.js): marker stakes down both edges,
// old tyres half buried round the inside of the corners, the start gate and
// its concrete pad, a start/finish gantry over the chequered line, a timing
// tower, a small grandstand, checkpoint flags, arrow boards on the outside of
// the corners so you know which way it goes, and in the paddock a couple of
// team tents, the track board with its map, and a sign off the Coast Track.
// (The dirt, the lines across it and the jumps are the land: coastscene.js.)

import * as THREE from 'three';
import { MX_PADDOCK, MX_WAY } from './mxtrack.js';

const MAT = {
  steel: new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.42, metalness: 0.7 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.6, metalness: 0.4 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
  straw: new THREE.MeshStandardMaterial({ color: 0xc9a85a, roughness: 0.95 }),
  timber: new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.85 }),
  white: new THREE.MeshStandardMaterial({ color: 0xe9e7e0, roughness: 0.7 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x1b2a33, roughness: 0.15, metalness: 0.6 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x4f6a6e, roughness: 0.55, metalness: 0.4 }),
  vcol: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
};

function tex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// paint a geometry one colour (for merging into one vertex-coloured mesh)
function tint(g, hex) {
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function merge(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const a of ['position', 'normal', 'color']) {
    if (!geos.every((g) => g.getAttribute(a))) continue;
    const size = geos[0].getAttribute(a).itemSize;
    let n = 0;
    for (const g of geos) n += g.getAttribute(a).array.length;
    const arr = new Float32Array(n);
    let o = 0;
    for (const g of geos) {
      arr.set(g.getAttribute(a).array, o);
      o += g.getAttribute(a).array.length;
    }
    out.setAttribute(a, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
const shadows = (o) => {
  o.traverse((m) => {
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return o;
};

// a board with a picture on it, on one post or two, facing `yaw` (0 = +x)
function board(land, x, z, yaw, w, h, up, map, posts = 2) {
  const g = new THREE.Group();
  g.position.set(x, land.heightAt(x, z), z);
  g.rotation.y = yaw;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }));
  face.position.set(0, up + h / 2, 0);
  face.rotation.y = Math.PI / 2;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, w), MAT.timber);
  back.position.set(-0.03, up + h / 2, 0);
  g.add(face, back);
  const ps = posts === 1 ? [0] : [-1, 1];
  for (const s of ps) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.09, up + h, 0.09), MAT.timber);
    p.position.set(-0.08, (up + h) / 2, (s * w) / 2.4);
    g.add(p);
  }
  return shadows(g);
}

export function buildMx(scene, land, { sign }) {
  const M = land.mx;
  const hw = M.hw;
  const root = new THREE.Group();
  root.name = 'mx';
  const yawOf = (p) => Math.atan2(-p.dz, p.dx);
  const at = (s, lat) => {
    const p = M.pointAt(s);
    const x = p.x + p.rx * lat, z = p.z + p.rz * lat;
    return { x, z, y: land.heightAt(x, z), p };
  };
  const nearAny = (s, list, r) => list.some((c) => Math.abs(s - c) < r);

  // ---- marker stakes: white with an orange top, down both edges, out past
  // the berms and the sides of the jumps
  {
    const stake = merge([
      tint(new THREE.CylinderGeometry(0.035, 0.045, 0.8, 6).translate(0, 0.4, 0), 0xeeeeea),
      tint(new THREE.CylinderGeometry(0.036, 0.036, 0.24, 6).translate(0, 0.92, 0), 0xf26a12),
    ]);
    const list = [];
    const q = {};
    for (let s = 4; s < M.L; s += 9) {
      if (nearAny(s, [M.lineS], 9) || nearAny(s, M.cps, 3)) continue;
      for (const side of [-1, 1]) {
        const p = M.pointAt(s);
        q.s = s;
        q.lat = side * hw;
        const w = M.dirtW(q);
        const lat = side * (w + 0.5);
        list.push([p.x + p.rx * lat, p.z + p.rz * lat]);
      }
    }
    const im = new THREE.InstancedMesh(stake, MAT.vcol, list.length);
    const m = new THREE.Matrix4();
    list.forEach(([x, z], i) => {
      m.makeTranslation(x, land.heightAt(x, z) - 0.06, z);
      im.setMatrixAt(i, m);
    });
    im.castShadow = true;
    root.add(im);
  }

  // ---- tyres half buried round the inside of the corners
  {
    const geo = new THREE.TorusGeometry(0.27, 0.1, 6, 14);
    const list = [];
    for (let s = 0; s < M.L; s += 2.1) {
      const B = M.bermAt(s);
      if (Math.abs(B) < 0.9) continue;
      // (the inside: the right for a right-hander)
      const side = B > 0 ? 1 : -1;
      const a = at(s, side * (hw + 1.15));
      list.push([a.x, a.y, a.z, yawOf(a.p)]);
    }
    const im = new THREE.InstancedMesh(geo, MAT.rubber, list.length);
    const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    list.forEach(([x, y, z, yaw], i) => {
      // standing up, along the track, a third of it in the ground
      e.set(0, yaw, 0);
      qq.setFromEuler(e);
      v.set(x, y + 0.1, z);
      m.compose(v, qq, one);
      im.setMatrixAt(i, m);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    root.add(im);
  }

  // ---- the start gate: a steel beam across the track with eight gates,
  // dropped (lying flat, pointing up the straight), and the boxes at each
  // end that work them
  {
    const s = M.lineS - 1.2;
    const c = at(s, 0);
    const g = new THREE.Group();
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = yawOf(c.p);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, hw * 2 + 0.4), MAT.steel);
    beam.position.y = 0.08;
    g.add(beam);
    // (a box's top face runs its picture's height across the track: one
    // band per gate, a dark gap between them)
    const plateMap = tex(8, 512, (x, W, H) => {
      x.fillStyle = '#1a1c1e';
      x.fillRect(0, 0, W, H);
      for (let i = 0; i < 8; i++) {
        x.fillStyle = i % 2 ? '#b9bdc2' : '#dfe2e4';
        x.fillRect(0, (i * H) / 8 + 3, W, H / 8 - 6);
      }
    });
    const plates = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.025, hw * 2 - 0.1), [MAT.steel, MAT.steel, new THREE.MeshStandardMaterial({ map: plateMap, roughness: 0.5, metalness: 0.3 }), MAT.steel, MAT.steel, MAT.steel]);
    plates.position.set(0.32, 0.03, 0);
    g.add(plates);
    for (const side of [-1, 1]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, 0.45), MAT.dark);
      box.position.set(0, 0.35, side * (hw + 0.45));
      g.add(box);
    }
    // straw bales either side
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 0.5), MAT.straw);
        b.position.set(-1.6 - k * 1.2, 0.22, side * (hw + 1.2));
        g.add(b);
      }
    }
    root.add(shadows(g));
  }

  // ---- the start/finish gantry over the line
  {
    const c = at(M.lineS, 0);
    const g = new THREE.Group();
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = yawOf(c.p);
    const span = hw + 1.3, high = 5.2;
    // two square lattice towers (four legs and rungs)
    for (const side of [-1, 1]) {
      const t = new THREE.Group();
      t.position.z = side * span;
      for (const [lx, lz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, high + 0.9, 6), MAT.steel);
        leg.position.set(lx, (high + 0.9) / 2, lz);
        t.add(leg);
      }
      for (let y = 0.5; y < high + 0.9; y += 0.6) {
        for (const [w, d, ox, oz] of [[0.5, 0.03, 0, -0.25], [0.5, 0.03, 0, 0.25], [0.03, 0.5, -0.25, 0], [0.03, 0.5, 0.25, 0]]) {
          const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), MAT.steel);
          r.position.set(ox, y, oz);
          t.add(r);
        }
      }
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.9), MAT.white);
      foot.position.y = 0.1;
      t.add(foot);
      g.add(t);
    }
    // the banner: chequered ends, the words both ways
    const bmap = tex(1024, 128, (x, W, H) => {
      x.fillStyle = '#121314';
      x.fillRect(0, 0, W, H);
      const sq = H / 4;
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          x.fillStyle = (i + j) % 2 ? '#f2f2ee' : '#121314';
          x.fillRect(i * sq, j * sq, sq, sq);
          x.fillRect(W - (i + 1) * sq, j * sq, sq, sq);
        }
      }
      x.fillStyle = '#f2f2ee';
      x.font = '900 74px system-ui, sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText('START  ·  FINISH', W / 2, H / 2 + 4);
    });
    const bmat = new THREE.MeshStandardMaterial({ map: bmap, roughness: 0.6 });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, span * 2), [MAT.dark, MAT.dark, MAT.dark, MAT.dark, MAT.dark, MAT.dark]);
    banner.position.y = high;
    g.add(banner);
    for (const side of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(span * 2 - 0.6, 0.9), bmat);
      f.position.set(side * 0.065, high, 0);
      f.rotation.y = side * (Math.PI / 2);
      g.add(f);
    }
    root.add(shadows(g));
  }

  // ---- the timing tower: a cabin up on legs at the line, on the paddock side
  {
    const c = at(M.lineS + 1, -(hw + 5.5));
    const g = new THREE.Group();
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = yawOf(c.p);
    for (const [lx, lz] of [[-1.3, -1], [1.3, -1], [-1.3, 1], [1.3, 1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), MAT.timber);
      leg.position.set(lx, 1.3, lz);
      g.add(leg);
    }
    const floor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 2.6), MAT.timber);
    floor.position.y = 2.6;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(3, 2.1, 2.4), MAT.white);
    cab.position.y = 3.7;
    // windows round the track side (+z here is the track: the right of travel)
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.8, 0.04), MAT.glass);
    win.position.set(0, 3.95, 1.21);
    const win2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.8, 1.8), MAT.glass);
    win2.position.set(-1.51, 3.95, 0.1);
    const win3 = win2.clone();
    win3.position.x = 1.51;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 3.0), MAT.roof);
    roof.position.y = 4.85;
    g.add(floor, cab, win, win2, win3, roof);
    // the stairs up the back, on two stringers
    for (const sz of [-1.37, -2.13]) {
      const str = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 0.06), MAT.timber);
      str.position.set(-0.02, 1.3, sz);
      str.rotation.z = Math.atan2(2.4, 2.24);
      g.add(str);
    }
    for (let k = 0; k < 8; k++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.8), MAT.timber);
      st.position.set(-1.0 + k * 0.28, 0.3 + k * 0.3, -1.75);
      g.add(st);
    }
    // a board on the front: lap times, one day
    const tmap = tex(512, 128, (x, W, H) => {
      x.fillStyle = '#121314';
      x.fillRect(0, 0, W, H);
      x.fillStyle = '#f2c230';
      x.font = '800 54px system-ui, sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText('TIMING', W / 2, H / 2 + 3);
    });
    const tb = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), new THREE.MeshStandardMaterial({ map: tmap, roughness: 0.6 }));
    tb.position.set(0, 2.25, 1.32);
    g.add(tb);
    root.add(shadows(g));
  }

  // ---- a small grandstand facing the start straight
  {
    const c = at(M.lineS + 24, -(hw + 7.5));
    const g = new THREE.Group();
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = yawOf(c.p);
    const len = 12;
    for (let k = 0; k < 4; k++) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.5), MAT.timber);
      seat.position.set(0, 0.45 + k * 0.42, 1.2 - k * 0.75);
      const riser = new THREE.Mesh(new THREE.BoxGeometry(len, 0.42, 0.04), MAT.steel);
      riser.position.set(0, 0.22 + k * 0.42, 1.45 - k * 0.75);
      g.add(seat, riser);
    }
    for (let i = -2; i <= 2; i++) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.0, 0.08), MAT.steel);
      leg.position.set(i * (len / 4.2), 1.0, -1.1);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 3.2), MAT.steel);
      brace.position.set(i * (len / 4.2), 0.9, 0.1);
      brace.rotation.x = -0.5;
      g.add(leg, brace);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.05), MAT.steel);
    rail.position.set(0, 2.55, -1.15);
    g.add(rail);
    root.add(shadows(g));
  }

  // ---- checkpoint flags: a pole each side, a numbered board facing you as
  // you come, and a flag on top
  {
    const flagMap = tex(128, 96, (x, W, H) => {
      const sq = W / 8;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) {
        x.fillStyle = (i + j) % 2 ? '#1d4fb8' : '#f2f2ee';
        x.fillRect(i * sq, j * sq, sq, sq);
      }
    });
    const flagMat = new THREE.MeshStandardMaterial({ map: flagMap, roughness: 0.8, side: THREE.DoubleSide });
    M.cps.forEach((s, n) => {
      const nmap = tex(256, 160, (x, W, H) => {
        x.fillStyle = '#f2c230';
        x.fillRect(0, 0, W, H);
        x.strokeStyle = '#141414';
        x.lineWidth = 10;
        x.strokeRect(8, 8, W - 16, H - 16);
        x.fillStyle = '#141414';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.font = '700 30px system-ui, sans-serif';
        x.fillText('CHECKPOINT', W / 2, 42);
        x.font = '900 84px system-ui, sans-serif';
        x.fillText(String(n + 1), W / 2, 108);
      });
      const nmat = new THREE.MeshStandardMaterial({ map: nmap, roughness: 0.6 });
      const q = { s, lat: hw };
      for (const side of [-1, 1]) {
        q.lat = side * hw;
        const a = at(s, side * (M.dirtW(q) + 0.9));
        const g = new THREE.Group();
        g.position.set(a.x, a.y, a.z);
        // (the board faces the riders coming up to it)
        g.rotation.y = yawOf(a.p) + Math.PI;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 3.2, 8), MAT.white);
        pole.position.y = 1.6;
        const b = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.56), nmat);
        b.position.set(0.06, 2.0, 0);
        b.rotation.y = Math.PI / 2;
        const bb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.56, 0.9), MAT.dark);
        bb.position.set(0.03, 2.0, 0);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.5), flagMat);
        flag.position.set(0, 2.9, side * -0.4);
        g.add(pole, b, bb, flag);
        root.add(shadows(g));
      }
    });
  }

  // ---- arrow boards on the outside of each corner, facing you as you come
  {
    const maps = {};
    const arrowMap = (dir) =>
      maps[dir] ||
      (maps[dir] = tex(256, 128, (x, W, H) => {
        x.fillStyle = '#141414';
        x.fillRect(0, 0, W, H);
        x.fillStyle = '#f2c230';
        for (let k = 0; k < 3; k++) {
          const cx = 52 + k * 76;
          x.beginPath();
          if (dir > 0) {
            x.moveTo(cx - 22, 22);
            x.lineTo(cx + 22, H / 2);
            x.lineTo(cx - 22, H - 22);
            x.lineTo(cx - 4, H / 2);
          } else {
            x.moveTo(cx + 22, 22);
            x.lineTo(cx - 22, H / 2);
            x.lineTo(cx + 22, H - 22);
            x.lineTo(cx + 4, H / 2);
          }
          x.closePath();
          x.fill();
        }
      }));
    // the corners: where the line's curvature has one sign
    let k0 = -1;
    for (let i = 0; i <= M.n; i++) {
      const k = i < M.n ? M.kap[i] : 0;
      if (k !== 0 && k0 < 0) k0 = i;
      if (k === 0 && k0 >= 0) {
        const s = M.ss[k0] + (M.ss[i] - M.ss[k0]) * 0.3;
        const dir = M.kap[k0] > 0 ? 1 : -1;
        // (the outside: the left for a right-hander; past the berm's back)
        const a = at(s, -dir * (hw + 6));
        const b = board(land, a.x, a.z, yawOf(a.p) + Math.PI, 1.3, 0.65, 0.5, arrowMap(dir), 2);
        root.add(b);
        k0 = -1;
      }
    }
  }

  // ---- the paddock: two team tents, a water tank, the track board
  {
    const P = MX_PADDOCK;
    const tents = [
      [P.x - 22, P.z + 2, 0xd83a2a],
      [P.x - 14, P.z + 3, 0x2a62c8],
      [P.x + 20, P.z - 1, 0xf2c230],
    ];
    for (const [x, z, col] of tents) {
      const g = new THREE.Group();
      g.position.set(x, land.heightAt(x, z), z);
      g.rotation.y = 0.1;
      for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.1, 6), MAT.steel);
        leg.position.set(lx, 1.05, lz);
        g.add(leg);
      }
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(2.15, 0.7, 4, 1), new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 }));
      canopy.rotation.y = Math.PI / 4;
      canopy.position.y = 2.45;
      const valance = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.22, 3.05), new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 }));
      valance.position.y = 2.0;
      g.add(canopy, valance);
      root.add(shadows(g));
    }
    // a water tank on a stand (the track gets watered)
    {
      const x = P.x + 30, z = P.z + 6;
      const g = new THREE.Group();
      g.position.set(x, land.heightAt(x, z), z);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.2, 18), new THREE.MeshStandardMaterial({ color: 0x3f5a46, roughness: 0.6 }));
      tank.position.y = 1.9;
      const stand = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.8, 2.8), MAT.timber);
      stand.position.y = 0.4;
      g.add(tank, stand);
      root.add(shadows(g));
    }
    // the track board: its name, the rules and a map, at the way in
    const mapTex = tex(640, 480, (x, W, H) => {
      x.fillStyle = '#1f3a2a';
      x.fillRect(0, 0, W, H);
      x.strokeStyle = '#f4f2ea';
      x.lineWidth = 8;
      x.strokeRect(10, 10, W - 20, H - 20);
      x.fillStyle = '#f4f2ea';
      x.textAlign = 'center';
      x.font = '900 46px system-ui, sans-serif';
      x.fillText('TURQUOISE COAST MX', W / 2, 62);
      x.font = '600 22px system-ui, sans-serif';
      x.fillText(`${Math.round(M.L)} M  ·  BIKES AND 4WDS  ·  RIDE IT THE WAY THE ARROWS GO`, W / 2, 96);
      x.fillText('A LAP COUNTS ONLY THROUGH EVERY CHECKPOINT, IN ORDER', W / 2, H - 28);
      // the map: north up
      const b = M.box, pad = 40, top = 118, bot = H - 60;
      const sc = Math.min((W - pad * 2) / (b.x1 - b.x0 + 20), (bot - top) / (b.z1 - b.z0 + 20));
      const ox = W / 2 - ((b.x0 + b.x1) / 2) * sc, oz = (top + bot) / 2 - ((b.z0 + b.z1) / 2) * sc;
      const px = (wx) => ox + wx * sc, pz = (wz) => oz + wz * sc;
      x.fillStyle = 'rgba(244,242,234,0.25)';
      x.fillRect(px(MX_PADDOCK.x - MX_PADDOCK.w / 2), pz(MX_PADDOCK.z - MX_PADDOCK.d / 2), MX_PADDOCK.w * sc, MX_PADDOCK.d * sc);
      x.strokeStyle = '#8a5a32';
      x.lineWidth = Math.max(6, hw * 2 * sc);
      x.lineJoin = 'round';
      x.beginPath();
      for (let i = 0; i <= M.n; i++) {
        const j = i % M.n;
        if (i === 0) x.moveTo(px(M.xs[j]), pz(M.zs[j]));
        else x.lineTo(px(M.xs[j]), pz(M.zs[j]));
      }
      x.stroke();
      // the start line and the checkpoints
      const mark = (s, label, col) => {
        const p = M.pointAt(s);
        x.fillStyle = col;
        x.beginPath();
        x.arc(px(p.x), pz(p.z), 13, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = '#141414';
        x.font = '800 16px system-ui, sans-serif';
        x.textBaseline = 'middle';
        x.fillText(label, px(p.x), pz(p.z) + 1);
        x.textBaseline = 'alphabetic';
      };
      mark(M.lineS, 'S', '#f4f2ea');
      M.cps.forEach((s, n) => mark(s, String(n + 1), '#f2c230'));
      // which way: an arrow along the start straight
      const a = M.pointAt(M.lineS + 30), b2 = M.pointAt(M.lineS + 50);
      x.strokeStyle = '#f4f2ea';
      x.fillStyle = '#f4f2ea';
      x.lineWidth = 4;
      const ax = px(a.x), az = pz(a.z) + 22, bx = px(b2.x), bz = pz(b2.z) + 22;
      x.beginPath();
      x.moveTo(ax, az);
      x.lineTo(bx, bz);
      x.stroke();
      const ang = Math.atan2(bz - az, bx - ax);
      x.beginPath();
      x.moveTo(bx + Math.cos(ang) * 8, bz + Math.sin(ang) * 8);
      x.lineTo(bx + Math.cos(ang + 2.4) * 12, bz + Math.sin(ang + 2.4) * 12);
      x.lineTo(bx + Math.cos(ang - 2.4) * 12, bz + Math.sin(ang - 2.4) * 12);
      x.closePath();
      x.fill();
    });
    const w = MX_WAY[MX_WAY.length - 1];
    root.add(board(land, w[0] + 5, w[1] + 3, -Math.PI / 2, 2.6, 1.95, 0.9, mapTex, 2));
  }
  scene.add(root);
  // the sign off the Coast Track, at the way in
  {
    const a = MX_WAY[0], b = MX_WAY[1];
    sign(scene, land, a[0] - 7, a[1] - 7, Math.atan2(-(a[1] - b[1]), a[0] - b[0]) + 0, 'MX TRACK', 'BIKES AND 4WDS  ·  THIS WAY TO THE PADDOCK', { w: 2.8, h: 1.1, bg: '#8a4a1e' });
  }
  return root;
}
