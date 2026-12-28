// What you see at the jump park (jumppark.js): marker stakes down both
// edges, tall feather flags in each jump's colour at its lip and at the top
// of its landing, the jump's name on a board on the run at it, tyres round
// the inside of the berms, arrow boards on their outside, and a blow-up arch
// over the first straight with the park's name on it.
// (The dirt and the jumps themselves are the land: coastscene.js.)

import * as THREE from 'three';

const MAT = {
  vcol: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
  cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
  timber: new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.85 }),
};
// each jump's colour: its flags, its board
const COLS = [0xf2c230, 0x18b7a4, 0xf26a12, 0xe0263c];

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
    if (m.isMesh) m.castShadow = true;
  });
  return o;
};

// a feather flag: a bowed pole and a tall teardrop of cloth, `h` metres
function featherFlag(h, hex, hex2) {
  const s = new THREE.Shape();
  s.moveTo(0.03, h * 0.2);
  s.lineTo(0.03, h * 0.93);
  s.quadraticCurveTo(0.06, h * 1.0, 0.42, h * 0.985);
  s.quadraticCurveTo(0.92, h * 0.95, 0.86, h * 0.74);
  s.quadraticCurveTo(0.8, h * 0.4, 0.5, h * 0.24);
  s.lineTo(0.03, h * 0.2);
  const cloth = new THREE.ShapeGeometry(s, 8);
  // (a band of the second colour across it, two thirds of the way up)
  const p = cloth.getAttribute('position'), n = p.count;
  const c1 = new THREE.Color(hex), c2 = new THREE.Color(hex2);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const c = p.getY(i) > h * 0.56 && p.getY(i) < h * 0.72 ? c2 : c1;
    col.set([c.r, c.g, c.b], i * 3);
  }
  cloth.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pole = tint(new THREE.CylinderGeometry(0.018, 0.028, h, 5).translate(0, h / 2, 0), 0x2a2d30);
  return { cloth, pole };
}

// a board on posts, facing `yaw` (0 = +x), its bottom edge `up` off the ground
function board(land, x, z, yaw, w, h, up, map) {
  const g = new THREE.Group();
  g.position.set(x, land.heightAt(x, z), z);
  g.rotation.y = yaw;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }));
  face.position.set(0, up + h / 2, 0);
  face.rotation.y = Math.PI / 2;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, w), MAT.timber);
  back.position.set(-0.035, up + h / 2, 0);
  g.add(face, back);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, up + h, 0.12), MAT.timber);
    p.position.set(-0.1, (up + h) / 2, (s * w) / 2.4);
    g.add(p);
  }
  return shadows(g);
}

export function buildJumpPark(scene, land) {
  const M = land.mx.park;
  if (!M) return null;
  const hw = M.hw;
  const root = new THREE.Group();
  root.name = 'jumppark';
  const yawOf = (p) => Math.atan2(-p.dz, p.dx);
  const at = (s, lat) => {
    const p = M.pointAt(s);
    const x = p.x + p.rx * lat, z = p.z + p.rz * lat;
    return { x, z, y: land.heightAt(x, z), p };
  };
  const jumps = M.jumps.filter((j) => j.kind === 'jump');
  const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);

  // ---- marker stakes: white with a yellow top, down both edges, out past
  // the berms and the feet of the jumps
  {
    const stake = merge([
      tint(new THREE.CylinderGeometry(0.035, 0.045, 0.8, 6).translate(0, 0.4, 0), 0xeeeeea),
      tint(new THREE.CylinderGeometry(0.036, 0.036, 0.24, 6).translate(0, 0.92, 0), 0xf2c230),
    ]);
    const list = [];
    const q = {};
    for (let s = 5; s < M.L; s += 11) {
      for (const side of [-1, 1]) {
        const p = M.pointAt(s);
        q.s = s;
        q.lat = side * hw;
        const lat = side * (M.dirtW(q) + 0.6);
        list.push([p.x + p.rx * lat, p.z + p.rz * lat]);
      }
    }
    const im = new THREE.InstancedMesh(stake, MAT.vcol, list.length);
    list.forEach(([x, z], i) => {
      m4.makeTranslation(x, land.heightAt(x, z) - 0.06, z);
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true;
    root.add(im);
  }

  // ---- tyres half buried round the inside of the berms
  {
    const geo = new THREE.TorusGeometry(0.27, 0.1, 6, 14);
    const list = [];
    for (let s = 0; s < M.L; s += 2.2) {
      const B = M.bermAt(s);
      if (Math.abs(B) < 1.2) continue;
      // (the inside: the right for a right-hander)
      const a = at(s, (B > 0 ? 1 : -1) * (hw + 1.15));
      list.push([a.x, a.y, a.z, yawOf(a.p)]);
    }
    const im = new THREE.InstancedMesh(geo, MAT.rubber, list.length);
    list.forEach(([x, y, z, yaw], i) => {
      e.set(0, yaw, 0);
      qq.setFromEuler(e);
      v.set(x, y + 0.1, z);
      m4.compose(v, qq, one);
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    root.add(im);
  }

  // ---- feather flags: a row up each side of every take-off, tallest at
  // the lip, and a pair at the top of the landing. One mesh for the cloth,
  // one for the poles.
  {
    const cloths = [], poles = [];
    const put = (s, lat, h, hex, hex2, turn) => {
      const a = at(s, lat);
      const f = featherFlag(h, hex, hex2);
      e.set(0, yawOf(a.p) + turn, 0);
      qq.setFromEuler(e);
      v.set(a.x, a.y - 0.05, a.z);
      m4.compose(v, qq, one);
      cloths.push(f.cloth.applyMatrix4(m4));
      poles.push(f.pole.applyMatrix4(m4));
    };
    jumps.forEach((J, i) => {
      const hex = COLS[i % COLS.length];
      const q = {};
      const out = (s, side) => {
        q.s = s;
        q.lat = side * hw;
        return side * (M.dirtW(q) + 1.3);
      };
      const len = J.lip - J.s0;
      for (const side of [-1, 1]) {
        // (the cloth streams back the way you came, out from the track)
        const turn = Math.PI + side * 0.5;
        put(J.lip - 0.4, out(J.lip - 0.4, side), 4.6, hex, 0xf4f2ea, turn);
        put(J.lip - len * 0.45, out(J.lip - len * 0.45, side), 3.9, hex, 0xf4f2ea, turn);
        put(J.s0 + 1, out(J.s0 + 1, side), 3.4, hex, 0xf4f2ea, turn);
        // the landing: white with the jump's colour across it
        put(J.land0 + 1, out(J.land0 + 1, side), 4.2, 0xf4f2ea, hex, turn);
      }
    });
    const cm = new THREE.Mesh(merge(cloths), MAT.cloth);
    const pm = new THREE.Mesh(merge(poles), MAT.vcol);
    cm.castShadow = pm.castShadow = true;
    root.add(cm, pm);
  }

  // ---- each jump's name on a board on the run at it (on your right, a
  // little way before the take-off, facing you as you come)
  jumps.forEach((J, i) => {
    const hex = '#' + new THREE.Color(COLS[i % COLS.length]).getHexString();
    const map = tex(512, 192, (x, W, H) => {
      x.fillStyle = '#16181a';
      x.fillRect(0, 0, W, H);
      x.fillStyle = hex;
      x.fillRect(0, 0, 34, H);
      x.fillRect(0, H - 14, W, 14);
      x.fillStyle = '#16181a';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = '900 30px system-ui, sans-serif';
      x.fillText(String(i + 1), 17, H / 2 - 6);
      x.fillStyle = '#f4f2ea';
      x.font = 'italic 900 70px system-ui, sans-serif';
      const name = J.name || 'JUMP';
      const tw = x.measureText(name).width;
      x.save();
      x.translate(W / 2 + 17, H * 0.4);
      if (tw > W - 80) x.scale((W - 80) / tw, 1);
      x.fillText(name, 0, 0);
      x.restore();
      x.fillStyle = hex;
      x.font = '800 26px system-ui, sans-serif';
      x.fillText('HOLD THE GAS', W / 2 + 17, H * 0.74);
    });
    const s = J.s0 - Math.min(16, J.run - 2);
    const q = { s, lat: hw };
    const a = at(s, M.dirtW(q) + 2.4);
    root.add(board(land, a.x, a.z, yawOf(a.p) + Math.PI - 0.22, 3.6, 1.35, 1.1, map));
  });

  // ---- arrow boards on the outside of each berm, facing you as you come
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
    let k0 = -1;
    for (let i = 0; i <= M.n; i++) {
      const k = i < M.n ? M.kap[i] : 0;
      if (k !== 0 && k0 < 0) k0 = i;
      if (k === 0 && k0 >= 0) {
        const s = M.ss[k0] + (M.ss[i] - M.ss[k0]) * 0.3;
        const dir = M.kap[k0] > 0 ? 1 : -1;
        // (the outside: the left for a right-hander; past the berm's back)
        const a = at(s, -dir * (hw + 6.5));
        root.add(board(land, a.x, a.z, yawOf(a.p) + Math.PI, 1.6, 0.8, 0.6, arrowMap(dir)));
        k0 = -1;
      }
    }
  }

  // ---- the arch over the first straight: a fat blown-up tube, the park's
  // name hung under its top
  {
    const s = M.sOf(M.def.spawn) + 22;
    const a = at(s, 0);
    const g = new THREE.Group();
    g.position.set(a.x, a.y, a.z);
    g.rotation.y = yawOf(a.p);
    const R = hw + 2.6, r = 0.62;
    const tube = new THREE.Mesh(new THREE.TorusGeometry(R, r, 10, 28, Math.PI), new THREE.MeshStandardMaterial({ color: 0xe0263c, roughness: 0.55 }));
    // (the half ring stands across the track: its plane square to the way you go)
    tube.rotation.y = Math.PI / 2;
    tube.position.y = 0.2;
    tube.scale.set(1, 0.82, 1);
    g.add(tube);
    for (const side of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.25, r * 1.4, 0.7, 12), new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.7 }));
      foot.position.set(0, 0.3, side * R);
      g.add(foot);
    }
    const map = tex(1024, 160, (x, W, H) => {
      x.fillStyle = '#16181a';
      x.fillRect(0, 0, W, H);
      x.fillStyle = '#f2c230';
      x.fillRect(0, 0, W, 10);
      x.fillRect(0, H - 10, W, 10);
      x.fillStyle = '#f4f2ea';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = 'italic 900 92px system-ui, sans-serif';
      const name = M.def.name || 'JUMP PARK';
      const tw = x.measureText(name).width;
      x.save();
      x.translate(W / 2, H / 2 + 4);
      if (tw > W - 60) x.scale((W - 60) / tw, 1);
      x.fillText(name, 0, 0);
      x.restore();
    });
    const bw = R * 1.25, bh = (bw * 160) / 1024;
    for (const f of [-1, 1]) {
      // (one face each way, so it reads the right way round from both sides)
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map, roughness: 0.7 }));
      ban.rotation.y = f > 0 ? Math.PI / 2 : -Math.PI / 2;
      ban.position.set(f * 0.03, 0.2 + R * 0.82 - r - bh / 2 - 0.25, 0);
      g.add(ban);
    }
    root.add(shadows(g));
  }

  scene.add(root);
  return root;
}
