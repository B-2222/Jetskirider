// HARBOUR CITY, drawn: the stone quays, the old town and its canals, seven
// stone bridges, the marina, the container terminal, the breakwaters with the
// lighthouse, lamps that light up at night, and the people out walking on the
// quays and bridges (spray them and they react). The land itself (what is
// solid, how deep, the bridge arches) is in harbour.js.
import * as THREE from 'three';
import * as L from './harbour.js';

const col = (c) => new THREE.Color(c);
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function merge(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const a of ['position', 'normal', 'uv', 'color']) {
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
function tint(g, c) {
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  const cc = col(c);
  for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const box = (w, h, d, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const shapeOf = (poly) => new THREE.Shape(poly.map((p) => new THREE.Vector2(p[0], -p[1])));
// uvs in metres: tops by x/z, walls by distance along + height
const WorldUV = {
  generateTopUV(geo, v, a, b, c) {
    return [new THREE.Vector2(v[a * 3], v[a * 3 + 1]), new THREE.Vector2(v[b * 3], v[b * 3 + 1]), new THREE.Vector2(v[c * 3], v[c * 3 + 1])];
  },
  generateSideWallUV(geo, v, a, b, c) {
    const ax = v[a * 3], ay = v[a * 3 + 1], az = v[a * 3 + 2];
    const bx = v[b * 3], by = v[b * 3 + 1];
    const cz = v[c * 3 + 2];
    const s0 = Math.abs(ax) + Math.abs(ay) * 0.7;
    const s1 = s0 + Math.hypot(bx - ax, by - ay);
    return [new THREE.Vector2(s0, az), new THREE.Vector2(s1, az), new THREE.Vector2(s1, cz), new THREE.Vector2(s0, cz)];
  },
};
// a top-down polygon, solid from y0 up to y1
function slab(poly, y0, y1) {
  const g = new THREE.ExtrudeGeometry(shapeOf(poly), { depth: y1 - y0, bevelEnabled: false, UVGenerator: WorldUV, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

// a lofted hull: len along x (bow at +x), beam, freeboard above the water, draft below
function hull(len, beam, free, draft, c0, c1, opts = {}) {
  const N = 20;
  const sec = (u) => {
    const bow = opts.bluff ? 0.86 : 0.62;
    let w = beam / 2;
    if (u > bow) w *= Math.pow(Math.cos(((u - bow) / (1 - bow)) * Math.PI * 0.5), opts.bluff ? 0.5 : 0.75);
    if (u < 0.08) w *= 0.94;
    const sheer = free + (u > 0.6 ? (u - 0.6) * free * 0.6 : 0);
    const keel = -draft * (u > 0.85 ? 1 - ((u - 0.85) / 0.15) * 0.8 : 1);
    return [[-w, sheer], [-w * 0.92, -draft * 0.25], [0, keel], [w * 0.92, -draft * 0.25], [w, sheer]];
  };
  const pos = [], colr = [];
  const C0 = col(c0), C1 = col(c1), CB = col(opts.bottom ?? 0x7a2a22), DC = col(opts.deck ?? 0xd8cdb8);
  const pc = (y) => (y < 0.05 ? CB : y < 0.6 ? C1 : C0);
  for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N;
    const A = sec(u0), B = sec(u1);
    const x0 = (u0 - 0.5) * len, x1 = (u1 - 0.5) * len;
    for (let k = 0; k < 4; k++) {
      const a0 = [x0, A[k][1], A[k][0]], a1 = [x0, A[k + 1][1], A[k + 1][0]], b0 = [x1, B[k][1], B[k][0]], b1 = [x1, B[k + 1][1], B[k + 1][0]];
      for (const p of [a0, b0, a1, a1, b0, b1]) {
        pos.push(...p);
        const c = pc(p[1]);
        colr.push(c.r, c.g, c.b);
      }
    }
    const d0 = [x0, A[0][1], A[0][0]], d1 = [x0, A[4][1], A[4][0]], e0 = [x1, B[0][1], B[0][0]], e1 = [x1, B[4][1], B[4][0]];
    for (const p of [d0, d1, e0, e0, d1, e1]) {
      pos.push(...p);
      colr.push(DC.r, DC.g, DC.b);
    }
  }
  const T = sec(0), x0 = -len / 2;
  for (const [a, b, c] of [[0, 1, 4], [1, 3, 4], [1, 2, 3]]) for (const k of [a, b, c]) {
    pos.push(x0, T[k][1], T[k][0]);
    const cc = pc(T[k][1]);
    colr.push(cc.r, cc.g, cc.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.computeVertexNormals();
  return g;
}

export class HarbourScene {
  constructor({ harbour, scene }) {
    this.H = harbour;
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.lampSpots = [];
    const R = L.rng(4411);
    this.textures(R);
    this.buildQuays();
    this.buildTown();
    this.buildBreakwaters();
    this.buildBridges();
    this.buildPromenade();
    this.buildMarina();
    this.buildTerminal();
    this.buildTrees();
    this.buildGlobes();
    this.wet = new WetMarks(this.group);
    this.people = new People(this.group, harbour);
    this.night = 0;
  }

  add(mesh, shadows = true) {
    if (shadows) mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  textures(R) {
    this.paving = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#9d9585';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) {
        const v = 168 + Math.floor(R() * 36);
        g.fillStyle = `rgb(${v + 12},${v + 6},${v - 8})`;
        g.fillRect(x * 64 + (y % 2) * 32 + 1, y * 32 + 1, 62, 30);
      }
    });
    this.paving.repeat.set(1 / 6, 1 / 6);
    this.stone = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#5c5246';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 10; x++) {
        const v = 112 + Math.floor(R() * 34);
        g.fillStyle = `rgb(${v + 18},${v + 8},${v - 12})`;
        g.fillRect(x * 52 + (y % 2) * 26 + 1, y * 16 + 1, 50, 14);
      }
      // the green-black tide line low on the wall
      const gr = g.createLinearGradient(0, h * 0.62, 0, h * 0.86);
      gr.addColorStop(0, 'rgba(30,45,25,0)');
      gr.addColorStop(0.5, 'rgba(30,45,25,.75)');
      gr.addColorStop(1, 'rgba(18,24,16,.95)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    // (walls run from -8 to the quay top: one texture height over 10.2 m)
    this.stone.repeat.set(1 / 8, 1 / 10.2);
    this.stone.offset.set(0, 8 / 10.2);
    this.stone.wrapT = THREE.ClampToEdgeWrapping;
    this.facade = canvasTex(512, 512, (g) => {
      g.fillStyle = '#f2efe8';
      g.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const X = x * 64, Y = y * 64;
        g.fillStyle = 'rgba(0,0,0,.05)';
        g.fillRect(X, Y + 60, 64, 4);
        const shut = R() < 0.4;
        g.fillStyle = '#e9e4da';
        g.fillRect(X + 17, Y + 14, 30, 40);
        const gr = g.createLinearGradient(0, Y + 16, 0, Y + 52);
        gr.addColorStop(0, '#5f7d92');
        gr.addColorStop(1, '#1d2a33');
        g.fillStyle = gr;
        g.fillRect(X + 20, Y + 17, 24, 34);
        g.fillStyle = 'rgba(255,255,255,.5)';
        g.fillRect(X + 31, Y + 17, 2, 34);
        if (shut) {
          g.fillStyle = ['#4f6b56', '#5a6f80', '#7a5a3a'][Math.floor(R() * 3)];
          g.fillRect(X + 9, Y + 15, 10, 38);
          g.fillRect(X + 45, Y + 15, 10, 38);
        }
        g.fillStyle = '#cfc8ba';
        g.fillRect(X + 16, Y + 51, 32, 4);
      }
    });
    this.facadeLit = canvasTex(512, 512, (g) => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, 512, 512);
      const RL = L.rng(77);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        if (RL() > 0.42) continue;
        g.fillStyle = RL() < 0.8 ? '#ffc777' : '#bfe0ff';
        g.fillRect(x * 64 + 20, y * 64 + 17, 24, 34);
      }
    });
    this.rockTex = canvasTex(256, 256, (g) => {
      g.fillStyle = '#7f7a72';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 400; i++) {
        const v = 90 + Math.floor(R() * 80);
        g.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
        g.beginPath();
        g.arc(R() * 256, R() * 256, 3 + R() * 9, 0, 7);
        g.fill();
      }
    });
    this.rockTex.repeat.set(1 / 8, 1 / 8);
  }

  // the quays: solid stone slabs with paved tops (tinted by a ground plan:
  // town paving, the promenade, terminal tarmac, grass, roads)
  buildQuays() {
    const GS = 3200;
    const plan = canvasTex(2048, 2048, (g, w) => {
      const k = w / GS;
      const X = (x) => (x + GS / 2) * k, Z = (z) => (z + GS / 2) * k;
      g.fillStyle = '#7d8f5c';
      g.fillRect(0, 0, w, w);
      const RG = L.rng(321);
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = `rgba(${50 + RG() * 60},${80 + RG() * 50},${30 + RG() * 30},.25)`;
        g.beginPath();
        g.arc(RG() * w, RG() * w, 2 + RG() * 10, 0, 7);
        g.fill();
      }
      const rect = (x0, z0, x1, z1, c) => {
        g.fillStyle = c;
        g.fillRect(X(x0), Z(z0), X(x1) - X(x0), Z(z1) - Z(z0));
      };
      rect(-540, -870, 420, -180, '#d8cfbd'); // the town
      rect(-760, -200, -690, 340, '#d8cfbd'); // marina shore
      rect(420, -240, 1600, 262, '#a5a29b'); // terminal tarmac
      rect(-140, -750, 140, -180, '#ddd2bc');
      rect(-700, -196, 420, -180, '#e6dcc6'); // the promenade
      g.strokeStyle = '#7d7a73';
      g.lineWidth = 9 * k;
      g.beginPath();
      g.moveTo(X(-540), Z(-205));
      g.bezierCurveTo(X(-760), Z(-205), X(-900), Z(-100), X(-1600), Z(-60));
      g.moveTo(X(420), Z(-250));
      g.bezierCurveTo(X(800), Z(-260), X(1000), Z(-420), X(1600), Z(-520));
      g.moveTo(X(-700), Z(320));
      g.lineTo(X(-1600), Z(330));
      g.stroke();
    }, false);
    plan.flipY = false; // (canvas rows run north to south, the same way as z)
    const top = new THREE.MeshStandardMaterial({ map: this.paving, roughness: 0.92 });
    top.onBeforeCompile = (sh) => {
      sh.uniforms.tPlan = { value: plan };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPlanXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlanXZ = (modelMatrix * vec4(position, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tPlan;\nvarying vec2 vPlanXZ;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= texture2D(tPlan, vPlanXZ / ' + GS.toFixed(1) + ' + 0.5).rgb * 1.25;');
    };
    const side = new THREE.MeshStandardMaterial({ map: this.stone, roughness: 0.95 });
    for (const poly of [L.clipNorth(L.WEST, L.TOWN_N), L.clipNorth(L.MID, L.TOWN_N), L.ISLAND]) this.add(new THREE.Mesh(slab(poly, -8, L.QUAY), [top, side]));
    // a pale capstone along every quay edge
    const caps = [];
    const capLine = (poly) => {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        if (a[1] < L.TOWN_N + 1 && b[1] < L.TOWN_N + 1) continue;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.5 || len > 900) continue;
        const g = new THREE.BoxGeometry(len + 0.3, 0.22, 0.7);
        g.rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0]));
        g.translate((a[0] + b[0]) / 2, L.QUAY + 0.08, (a[1] + b[1]) / 2);
        caps.push(tint(g, 0xc9c0ae));
      }
    };
    for (const poly of [L.clipNorth(L.WEST, L.TOWN_N), L.clipNorth(L.MID, L.TOWN_N), L.ISLAND]) capLine(poly);
    this.add(new THREE.Mesh(merge(caps), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));
  }

  buildTown() {
    const buildingMat = new THREE.MeshStandardMaterial({ map: this.facade, vertexColors: true, roughness: 0.85, emissiveMap: this.facadeLit, emissive: 0x000000 });
    this.buildingMat = buildingMat;
    const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true });
    const walls = [], roofs = [];
    const RB = L.rng(31);
    for (const b of L.buildings()) {
      const w = b.ax === 'x' ? b.w : b.d, d = b.ax === 'x' ? b.d : b.w;
      const base = L.buildingBase(b);
      const g = new THREE.BoxGeometry(w, b.h, d);
      // facade uvs in window cells (3.4 m wide, 3.3 m tall), 8 cells to the texture
      const uv = g.getAttribute('uv'), p = g.getAttribute('position'), nrm = g.getAttribute('normal');
      const ox = RB() * 8, oy = Math.floor(RB() * 8);
      for (let i = 0; i < uv.count; i++) {
        const nx = nrm.getX(i), ny = nrm.getY(i);
        const along = Math.abs(nx) > 0.5 ? p.getZ(i) : p.getX(i);
        if (Math.abs(ny) > 0.5) uv.setXY(i, 0.01, 0.01);
        else uv.setXY(i, (along / 3.4 + ox) / 8, ((p.getY(i) + b.h / 2) / 3.3 + oy) / 8);
      }
      g.translate(b.x, base + b.h / 2, b.z);
      walls.push(tint(g, b.color));
      if (b.roof === 'pitch') {
        const ridge = Math.min(w, d) * 0.32;
        const rg = new THREE.CylinderGeometry(0.01, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4);
        rg.scale(w * 1.06, ridge, d * 1.06);
        rg.translate(b.x, base + b.h + ridge / 2, b.z);
        roofs.push(tint(rg, [0xb5593a, 0xa04a30, 0x8f5b45, 0x6b6f75][Math.floor(RB() * 4)]));
      } else roofs.push(box(w + 0.4, 0.8, d + 0.4, b.x, base + b.h + 0.4, b.z, 0x9a958c));
    }
    this.add(new THREE.Mesh(merge(walls), buildingMat));
    this.add(new THREE.Mesh(merge(roofs), roofMat));
    // the bell tower on the island and the clock tower at the ferry terminal
    const parts = [];
    const { x, z } = L.CHURCH;
    const Q = L.QUAY;
    parts.push(box(9, 38, 9, x, Q + 19, z, 0xc9a06a), box(10, 1.2, 10, x, Q + 30, z, 0xe8dcc0), box(7, 7, 7, x, Q + 41.5, z, 0xd9b27a));
    parts.push(tint(new THREE.ConeGeometry(5.2, 10, 4).rotateY(Math.PI / 4).translate(x, Q + 50, z), 0x7a4a30));
    parts.push(box(22, 16, 34, x + 18, Q + 8, z, 0xe3c48d), tint(new THREE.CylinderGeometry(0.01, 18, 8, 4).rotateY(Math.PI / 4).scale(1.15, 1, 1.6).translate(x + 18, Q + 20, z), 0xa04a30));
    const c = L.CLOCK;
    parts.push(box(7, 26, 7, c.x, Q + 13, c.z, 0xe8dcc0), tint(new THREE.ConeGeometry(4.6, 6, 4).rotateY(Math.PI / 4).translate(c.x, Q + 29, c.z), 0x4f6b56));
    parts.push(box(60, 10, 26, c.x - 22, Q + 5, c.z + 12, 0xeef0ec));
    // clock faces
    for (const [dx, dz, ry] of [[0, 3.55, 0], [0, -3.55, Math.PI], [3.55, 0, Math.PI / 2], [-3.55, 0, -Math.PI / 2]]) {
      parts.push(tint(new THREE.CylinderGeometry(1.8, 1.8, 0.12, 20).rotateX(Math.PI / 2).rotateY(ry).translate(c.x + dx, Q + 21, c.z + dz), 0xf6f2e6));
    }
    this.add(new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })));
  }

  buildBreakwaters() {
    const mat = new THREE.MeshStandardMaterial({ map: this.rockTex, roughness: 1 });
    for (const bw of [L.BW_EAST, L.BW_WEST]) this.add(new THREE.Mesh(slab(L.ribbon(bw, L.BW_W - 6), -8, 3.6), mat));
    // armour stone along both sides
    const rg = tint(new THREE.DodecahedronGeometry(1, 0), 0x8a857c);
    const im = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }), 2600);
    const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3();
    const RR = L.rng(808);
    let n = 0;
    for (const bw of [L.BW_EAST, L.BW_WEST]) {
      for (const side of L.sides(bw, L.BW_W)) {
        for (let i = 0; i < side.length - 1; i++) {
          const a = side[i], b = side[i + 1];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          for (let k = 0; k < len; k += 2.2) {
            const t = k / len;
            const cx = a[0] + (b[0] - a[0]) * t + (RR() - 0.5) * 3, cz = a[1] + (b[1] - a[1]) * t + (RR() - 0.5) * 3;
            q.setFromEuler(e.set(RR() * 6, RR() * 6, RR() * 6));
            const sz = 1.3 + RR() * 1.4;
            M4.compose(v.set(cx, -0.6 + RR() * 3.2, cz), q, s.set(sz, sz * 0.8, sz * 1.1));
            if (n < 2600) im.setMatrixAt(n++, M4);
          }
        }
      }
    }
    im.count = n;
    this.add(im);
    // the lighthouse: red and white bands, a gallery and a lantern
    const [lx, lz] = L.LIGHTHOUSE;
    const bands = canvasTex(64, 256, (g) => {
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? '#c9262c' : '#f4f2ec';
        g.fillRect(0, (i * 256) / 6, 64, 256 / 6 + 1);
      }
    }, false);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.4, 24, 24), new THREE.MeshStandardMaterial({ map: bands, roughness: 0.6 }));
    tower.position.set(lx, 3.6 + 12, lz);
    this.add(tower);
    const top = merge([tint(new THREE.CylinderGeometry(3.6, 3.6, 0.5, 24), 0x2b2f33), tint(new THREE.CylinderGeometry(2.1, 2.1, 0.6, 16).translate(0, 3.6, 0), 0x2b2f33), tint(new THREE.ConeGeometry(2.4, 2.2, 16).translate(0, 4.9, 0), 0xc9262c)]);
    const tm = new THREE.Mesh(top, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 }));
    tm.position.set(lx, 3.6 + 24, lz);
    this.add(tm);
    this.lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 3, 16), new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffe3a0, emissiveIntensity: 0.3, roughness: 0.1 }));
    this.lamp.position.set(lx, 3.6 + 25.8, lz);
    this.group.add(this.lamp);
    // its beam, sweeping round at night
    const bg = new THREE.ConeGeometry(9, 260, 24, 1, true).translate(0, -130, 0).rotateZ(Math.PI / 2);
    this.beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    this.beam.position.copy(this.lamp.position);
    this.group.add(this.beam);
    // the green beacon on the west arm
    const bc = merge([tint(new THREE.CylinderGeometry(1.2, 1.6, 9, 12).translate(0, 4.5, 0), 0x1f9d55), tint(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 12).translate(0, 9.7, 0), 0xf4f2ec)]);
    const bm = new THREE.Mesh(bc, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    bm.position.set(L.BEACON[0], 3.6, L.BEACON[1]);
    this.add(bm);
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), new THREE.MeshStandardMaterial({ color: 0x2bff7a, emissive: 0x2bff7a, emissiveIntensity: 0 }));
    this.beacon.position.set(L.BEACON[0], 3.6 + 10.9, L.BEACON[1]);
    this.group.add(this.beacon);
  }

  // seven stone bridges: arched, with parapets and lamps; the low one has hazard stripes
  buildBridges() {
    const parts = [];
    const half = L.BRIDGE_HALF, wid = L.BRIDGE_W;
    for (const b of L.BRIDGES) {
      const span = L.CANAL_W, top = b.clear + 1.5;
      const s = new THREE.Shape();
      s.moveTo(-half, -1);
      s.lineTo(-span / 2, -1);
      const N = 20;
      for (let i = 0; i <= N; i++) {
        const u = -span / 2 + (span * i) / N;
        s.lineTo(u, this.H.archUnder(b, u));
      }
      s.lineTo(half, -1);
      s.lineTo(half, top - 0.2);
      s.lineTo(0, top + 0.6);
      s.lineTo(-half, top - 0.2);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: wid, bevelEnabled: false, curveSegments: 1 });
      g.translate(0, 0, -wid / 2);
      // parapets that follow the deck, and a keystone
      const pars = [];
      for (let k = -half; k < half; k += 2) {
        const y0 = this.H.deckTop(b, k + 1);
        for (const sz of [-wid / 2 + 0.3, wid / 2 - 0.3]) pars.push(box(2.02, 1.1, 0.6, k + 1, y0 + 0.55, sz, 0xbfa77f));
      }
      for (const sz of [-wid / 2 - 0.02, wid / 2 + 0.02]) pars.push(box(1.4, 1.2, 0.2, 0, b.clear + 0.1, sz, 0xd9c49a));
      let gg = merge([tint(g, b.low ? 0xa99378 : 0xc2aa82), ...pars]);
      if (b.along === 'z') gg.rotateY(Math.PI / 2);
      gg.translate(b.x, 0, b.z);
      parts.push(gg);
      for (const sx of [-half + 2, half - 2]) for (const sz of [-wid / 2 + 0.3, wid / 2 - 0.3]) {
        const y = this.H.deckTop(b, sx) + 1.1;
        const p = b.along === 'x' ? [b.x + sx, y + 3.4, b.z + sz] : [b.x + sz, y + 3.4, b.z + sx];
        parts.push(box(0.25, 3.4, 0.25, p[0], y + 1.7, p[2], 0x23272b));
        this.lampSpots.push(p);
      }
      if (b.low) {
        // LOW BRIDGE: hazard stripes over the arch, both faces
        const stripes = [];
        for (let k = 0; k < 7; k++) stripes.push(box(1.4, 0.55, 0.12, -6 + k * 2, b.clear + 0.45, 0, k % 2 ? 0x15161a : 0xffd21f));
        for (const sz of [-wid / 2 - 0.08, wid / 2 + 0.08]) {
          const st = merge(stripes.map((x) => x.clone().translate(0, 0, sz)));
          if (b.along === 'z') st.rotateY(Math.PI / 2);
          parts.push(st.translate(b.x, 0, b.z));
        }
      }
    }
    this.add(new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })));
    // the low bridge's warning board, seen from both ends of the canal
    const board = canvasTex(512, 160, (g) => {
      g.fillStyle = '#ffd21f';
      g.fillRect(0, 0, 512, 160);
      g.fillStyle = '#111';
      g.font = '900 64px Arial Black, sans-serif';
      g.textAlign = 'center';
      g.fillText('LOW BRIDGE', 256, 78);
      g.font = '700 44px Arial, sans-serif';
      g.fillText('2.3 m', 256, 134);
    }, false);
    const lb = L.BRIDGES.find((b) => b.low);
    for (const sz of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.3), new THREE.MeshStandardMaterial({ map: board, roughness: 0.6 }));
      m.position.set(lb.x, lb.clear + 1.55, lb.z + sz * (L.BRIDGE_W / 2 + 0.15));
      m.rotation.y = sz > 0 ? 0 : Math.PI;
      this.group.add(m);
    }
  }

  buildPromenade() {
    const parts = [];
    const Q = L.QUAY;
    const lamp = (x, z) => {
      parts.push(box(0.22, 5.2, 0.22, x, Q + 2.6, z, 0x23272b), box(1.1, 0.18, 0.18, x, Q + 5.2, z, 0x23272b));
      this.lampSpots.push([x, Q + 5.0, z]);
    };
    for (let x = -530; x < 415; x += 24) if (Math.abs(Math.abs(x) - 150) > 16) lamp(x, -183.5);
    for (const cx of [-150, 150]) for (let z = -205; z > -745; z -= 26) {
      if (L.BRIDGES.some((b) => Math.abs(b.z - z) < 10)) continue;
      lamp(cx - 13.8, z);
      lamp(cx + 13.8, z);
    }
    for (let x = -690; x < -450; x += 30) lamp(x, -183.5);
    // bollards along the promenade edge
    for (let x = -690; x < 415; x += 9) if (Math.abs(Math.abs(x) - 150) > 14) parts.push(tint(new THREE.CylinderGeometry(0.22, 0.28, 0.6, 8).translate(x, Q + 0.3, -181.2), 0x2b2f33));
    this.add(new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 })));
    // plane trees on the promenade
    const tg = merge([tint(new THREE.CylinderGeometry(0.22, 0.3, 4, 6).translate(0, 2, 0), 0x6b5b45), tint(new THREE.IcosahedronGeometry(3, 1).scale(1, 0.85, 1).translate(0, 5.4, 0), 0x4f7a3a)]);
    const tm = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 80);
    const M4 = new THREE.Matrix4();
    let n = 0;
    for (let x = -520; x < 410 && n < 80; x += 18) {
      if (Math.abs(Math.abs(x) - 150) < 20) continue;
      M4.makeTranslation(x + 9, Q, -191);
      tm.setMatrixAt(n++, M4);
    }
    tm.count = n;
    this.add(tm);
  }

  buildMarina() {
    const boatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide });
    const parts = [];
    const M = L.MARINA;
    for (const pz of M.piers) {
      parts.push(box(M.pierX1 - M.pierX0, 0.5, 3.2, (M.pierX0 + M.pierX1) / 2, 0.65, pz, 0xb9b2a4));
      for (let x = M.pierX0 + 10; x < M.pierX1; x += 10.5) parts.push(box(0.35, 2.6, 0.35, x, 0.4, pz + 1.7, 0x6a5a48), box(0.35, 2.6, 0.35, x, 0.4, pz - 1.7, 0x6a5a48));
    }
    parts.push(box(8, 0.5, 470, M.pierX0 + 4, 0.65, 65, 0xb9b2a4));
    // the ferry pier
    const F = L.FERRY_PIER;
    parts.push(box(8, 0.6, F.len, F.x, 0.9, F.z + F.len / 2, 0x9e968a));
    for (let z = F.z + 4; z < F.z + F.len; z += 8) for (const sx of [-3.6, 3.6]) parts.push(box(0.5, 4, 0.5, F.x + sx, -1, z, 0x5a4a3a));
    for (const b of L.berths()) {
      const g = hull(b.len, b.beam, 1.1, 0.7, 0xf6f6f4, b.sail ? 0x1f3f63 : 0xf6f6f4, { bottom: 0x1f3f63, deck: 0xc9b48f });
      const extra = [g];
      if (b.sail) extra.push(box(b.len * 0.35, 0.8, b.len * 0.2, -b.len * 0.05, 1.5, 0, 0xf1f1ee), tint(new THREE.CylinderGeometry(0.1, 0.14, b.len * 1.25, 6).translate(b.len * 0.05, 1.1 + b.len * 0.62, 0), 0xd9dde0), box(b.len * 0.45, 0.35, 0.35, -b.len * 0.15, 2.6, 0, 0x1f3f63));
      else extra.push(box(b.len * 0.45, 1.5, b.len * 0.24, -b.len * 0.05, 1.8, 0, 0xf7f7f5), box(b.len * 0.3, 0.9, b.len * 0.22, -b.len * 0.08, 3, 0, 0xeeeeec), box(b.len * 0.2, 0.7, b.len * 0.2, -b.len * 0.05, 2.0, 0, 0x14222c));
      parts.push(merge(extra).rotateY(b.yaw).translate(b.x, 0.15, b.z));
    }
    this.add(new THREE.Mesh(merge(parts), boatMat));
    // the no-wake buoys and the sign
    const bym = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const by = merge([tint(new THREE.CylinderGeometry(0.6, 0.8, 1.6, 12).translate(0, 0.6, 0), 0xffd21f), tint(new THREE.ConeGeometry(0.6, 0.8, 12).translate(0, 1.8, 0), 0xffd21f)]);
    const bi = new THREE.InstancedMesh(by, bym, 20);
    let n = 0;
    for (let z = -170; z <= 320; z += 35) bi.setMatrixAt(n++, new THREE.Matrix4().makeTranslation(L.NO_WAKE.x1, 0, z));
    bi.count = n;
    this.add(bi);
    this.buoyMesh = bi;
    const sign = canvasTex(512, 256, (g) => {
      g.fillStyle = '#ffd21f';
      g.fillRect(0, 0, 512, 256);
      g.fillStyle = '#111';
      g.fillRect(10, 10, 492, 236);
      g.fillStyle = '#ffd21f';
      g.fillRect(22, 22, 468, 212);
      g.fillStyle = '#111';
      g.font = '900 92px Arial Black, sans-serif';
      g.textAlign = 'center';
      g.fillText('NO WAKE', 256, 120);
      g.font = '700 46px Arial, sans-serif';
      g.fillText('5 KNOTS · PATROLLED', 256, 190);
    }, false);
    for (const z of [40, -150, 280]) {
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.6, side: THREE.DoubleSide }));
      sm.position.set(L.NO_WAKE.x1 + 4, 6.5, z);
      sm.rotation.y = Math.PI / 2;
      this.group.add(sm);
      this.add(new THREE.Mesh(box(0.4, 7, 0.4, L.NO_WAKE.x1 + 4, 1.5, z, 0x333333), boatMat));
    }
    // the barge in the basin (the kicker sits beside it)
    const B = L.BARGE;
    const bg = merge([box(B.len, 3, B.beam, 0, 0.6, 0, 0x5b4a3a), box(B.len - 4, 0.4, B.beam - 3, 0, 2.2, 0, 0x6f604e), box(8, 4, 6, -B.len / 2 + 6, 4, 0, 0xd9d4c8)]);
    const bm = new THREE.Mesh(bg, boatMat);
    bm.position.set(B.x, 0, B.z);
    bm.rotation.y = -B.yaw;
    this.add(bm);
  }

  buildTerminal() {
    const cg = new THREE.BoxGeometry(12.2, 2.6, 2.45);
    const cols = [0xc46a3c, 0x2f7fa8, 0x6f9e9a, 0xd9a441, 0x8a2f2a, 0x3b5f3a, 0xe3e3e0, 0x24436b];
    const im = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.2 }), 6000);
    const RC = L.rng(4040);
    const M4 = new THREE.Matrix4();
    let n = 0;
    const [x0, z0, x1, z1] = L.TERMINAL.yard;
    for (let x = x0; x < x1 - 12; x += 15) for (let z = z0; z < z1; z += 2.7) {
      if ((z - z0) % 40 > 33) continue;
      const hgt = 1 + Math.floor(RC() * 4);
      for (let k = 0; k < hgt; k++) {
        M4.makeTranslation(x + 6, L.QUAY + 1.3 + k * 2.6, z);
        im.setMatrixAt(n, M4);
        im.setColorAt(n++, col(cols[Math.floor(RC() * cols.length)]));
      }
    }
    const S = L.CARGO_SHIP;
    for (let zz = S.z - S.len / 2 + 22; zz < S.z + S.len / 2 - 30; zz += 13) for (let xx = -10; xx <= 10; xx += 2.5) {
      const hgt = 2 + Math.floor(RC() * 4);
      for (let k = 0; k < hgt; k++) {
        M4.makeRotationY(Math.PI / 2).setPosition(S.x + xx, 8.4 + k * 2.6, zz);
        im.setMatrixAt(n, M4);
        im.setColorAt(n++, col(cols[Math.floor(RC() * cols.length)]));
      }
    }
    im.count = n;
    this.add(im);
    const boatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide });
    const ship = hull(S.len, S.beam, 7, 9, 0x1f2c38, 0x1f2c38, { bluff: true, bottom: 0x8a2a22, deck: 0x5a5f63 });
    const sup = merge([box(14, 18, 24, -S.len / 2 + 14, 16, 0, 0xf1f1ee), box(16, 2, 30, -S.len / 2 + 14, 25.5, 0, 0xf1f1ee), box(5, 10, 5, -S.len / 2 + 6, 24, 0, 0xc9262c)]);
    const sm = new THREE.Mesh(merge([ship, sup]), boatMat);
    sm.position.set(S.x, 0, S.z);
    sm.rotation.y = -Math.PI / 2;
    this.add(sm);
    // gantry cranes
    const parts = [];
    const X = L.TERMINAL.quayX, Q = L.QUAY;
    for (const cz of L.TERMINAL.cranes) {
      for (const dz of [-9, 9]) for (const dx of [6, 34]) parts.push(box(1.4, 42, 1.4, X + dx, Q + 21, cz + dz, 0xe07b26));
      parts.push(box(32, 2.2, 1.6, X + 20, Q + 42, cz - 9, 0xe07b26), box(32, 2.2, 1.6, X + 20, Q + 42, cz + 9, 0xe07b26), box(2, 2.2, 19, X + 6, Q + 42, cz, 0xe07b26), box(2, 2.2, 19, X + 34, Q + 42, cz, 0xe07b26));
      parts.push(box(110, 3, 3.5, X - 12, Q + 46, cz, 0xe07b26), box(9, 6, 8, X + 26, Q + 50, cz, 0xeeeeee), box(5, 3, 4, X - 6, Q + 43, cz, 0x2b2f33));
    }
    this.add(new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 })), true);
  }

  // trees on the hills, along the river and on the open land by the sea
  buildTrees() {
    const tg = merge([tint(new THREE.CylinderGeometry(0.25, 0.35, 3, 5).translate(0, 1.5, 0), 0x4a3a2a), tint(new THREE.IcosahedronGeometry(3.2, 0).scale(1, 1.25, 1).translate(0, 5.5, 0), 0x3d5a2c)]);
    const tm = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 2600);
    const RT = L.rng(99);
    const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < 8000 && n < 2000; i++) {
      const x = -1500 + RT() * 3000, z = -880 - RT() * 650;
      if (Math.abs(x - L.riverX(z)) < 32 || this.H.kindAt(x, z) !== 1) continue;
      q.setFromAxisAngle(v.set(0, 1, 0), RT() * 6);
      const k = 0.8 + RT() * 0.9;
      M4.compose(v.set(x, L.QUAY + L.hillAt(x, z) - 0.3, z), q, s.set(k, k * (0.9 + RT() * 0.4), k));
      tm.setMatrixAt(n++, M4);
    }
    for (let i = 0; i < 30000 && n < 2600; i++) {
      const x = -1500 + RT() * 3000, z = -860 + RT() * 1300;
      const west = x < -780 && z < 400 && z > -840;
      const east = x > 800 && z < 240 && z > -840;
      const mid = x > 430 && z < -260 && z > -840;
      if (!(west || east || mid) || RT() < 0.55 || this.H.kindAt(x, z) !== 1 || this.H.dist(x, z) > -6) continue;
      q.setFromAxisAngle(v.set(0, 1, 0), RT() * 6);
      const k = 0.7 + RT() * 0.8;
      M4.compose(v.set(x, L.QUAY - 0.2, z), q, s.set(k, k, k));
      tm.setMatrixAt(n++, M4);
    }
    tm.count = n;
    this.add(tm);
  }

  buildGlobes() {
    this.globeMat = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffd08a, emissiveIntensity: 0, roughness: 0.3 });
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 10, 8), this.globeMat, this.lampSpots.length);
    this.lampSpots.forEach((p, i) => im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p[0], p[1], p[2])));
    this.group.add(im);
  }

  // k: 0 day .. 1 night
  setNight(k) {
    this.night = k;
    this.buildingMat.emissive.setRGB(k, k * 0.9, k * 0.75);
    this.globeMat.emissiveIntensity = k * 3.2;
    this.lamp.material.emissiveIntensity = 0.3 + k * 6;
    this.beacon.material.emissiveIntensity = k * 4;
    this.beam.material.opacity = k * 0.16;
  }

  update(dt, time, cam) {
    this.beam.rotation.y = time * 0.9;
    // the green beacon flashes every 3 s
    this.beacon.material.emissiveIntensity = this.night * (((time % 3) < 0.5) ? 6 : 0.4);
    this.wet.update(dt);
    this.people.update(dt, time, cam);
  }

  // a spray drop came down on something solid at (x, y, z), size s
  hit(x, y, z, s, top) {
    if (y > top - 0.9) this.wet.add(x, top + 0.03, z, 0.6 + s * 1.6);
    return this.people.splash(x, top, z);
  }
}

// dark wet patches where the spray lands, drying out over half a minute
class WetMarks {
  constructor(group) {
    this.n = 360;
    const g = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
    this.age = new Float32Array(this.n).fill(1);
    this.aAge = new THREE.InstancedBufferAttribute(new Float32Array(this.n).fill(1), 1);
    g.setAttribute('aAge', this.aAge);
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      vertexShader: `attribute float aAge; varying float vA; varying vec2 vP;
        void main() { vA = aAge; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vA; varying vec2 vP;
        void main() { float r = length(vP); float a = (1.0 - vA) * 0.42 * smoothstep(1.0, 0.45, r); if (a < 0.01) discard; gl_FragColor = vec4(0.02, 0.03, 0.04, a); }`,
    });
    this.mesh = new THREE.InstancedMesh(g, m, this.n);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    const M4 = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.n; i++) this.mesh.setMatrixAt(i, M4);
    group.add(this.mesh);
    this.next = 0;
    this.M4 = new THREE.Matrix4();
    this.cool = 0;
  }

  add(x, y, z, r) {
    if (this.cool > 0) return;
    this.cool = 0.012;
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.age[i] = 0;
    this.M4.makeScale(r, 1, r).setPosition(x, y, z);
    this.mesh.setMatrixAt(i, this.M4);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    this.cool -= dt;
    const a = this.aAge.array;
    for (let i = 0; i < this.n; i++) {
      if (this.age[i] >= 1) continue;
      this.age[i] = Math.min(1, this.age[i] + dt / 30);
      a[i] = this.age[i];
    }
    this.aAge.needsUpdate = true;
  }
}

// people out walking: across the bridges, along the promenade and the canal
// quays, on the marina pontoons, fishing off the breakwater. Spray them and
// they throw their arms up and run.
class People {
  constructor(group, H) {
    this.H = H;
    const R = L.rng(2024);
    const list = [];
    const bridgeY = (b) => (u) => H.deckTop(b, u);
    for (const b of L.BRIDGES) {
      for (let k = 0; k < 3; k++) {
        const v = (R() - 0.5) * (L.BRIDGE_W - 2.4);
        const a = b.along === 'x' ? [b.x - 20, b.z + v] : [b.x + v, b.z - 20];
        const c = b.along === 'x' ? [b.x + 20, b.z + v] : [b.x + v, b.z + 20];
        list.push({ a, c, yAt: (t) => bridgeY(b)(-20 + 40 * t) + 0.02, bridge: b });
      }
    }
    const flat = (a, c, y = L.QUAY, n = 1) => {
      for (let k = 0; k < n; k++) list.push({ a, c, yAt: () => y });
    };
    // the promenade (in pieces, round the canal mouths)
    for (const [x0, x1] of [[-690, -170], [-130, 130], [170, 410]]) flat([x0, -186 - R() * 6], [x1, -186 - R() * 6], L.QUAY, Math.round((x1 - x0) / 45));
    // along the canals
    for (const x of [-164.5, -136, 136, 164.5]) flat([x, -200], [x, -740], L.QUAY, 5);
    flat([-160, -776], [160, -776], L.QUAY, 3);
    // the marina walkway and pontoons
    flat([-696, -160], [-696, 290], 0.92, 4);
    for (const pz of L.MARINA.piers) flat([-690, pz], [-545, pz], 0.92, 1);
    // the ferry pier
    flat([L.FERRY_PIER.x, -176], [L.FERRY_PIER.x, -176 + L.FERRY_PIER.len - 4], 1.22, 3);
    this.p = [];
    const clothes = [0xc9262c, 0x2f6fbd, 0xe8dcc0, 0x2b2f33, 0xf2c14e, 0x3b7a57, 0xe07b26, 0x7a4a9a, 0xf4f2ec, 0x5a6f80];
    for (const path of list) {
      this.p.push({ ...path, t: R(), dir: R() < 0.5 ? 1 : -1, speed: (1.1 + R() * 0.5) / Math.hypot(path.c[0] - path.a[0], path.c[1] - path.a[1]), color: clothes[Math.floor(R() * clothes.length)], phase: R() * 6, soak: 0, cool: 0, x: 0, y: 0, z: 0, yaw: 0, fish: false });
    }
    // fishermen on the east breakwater, by the lighthouse
    for (let k = 0; k < 4; k++) {
      const i = BW_FISH_I[k];
      const pt = L.BW_EAST[i];
      this.p.push({ a: pt, c: pt, yAt: () => 3.62, t: 0, dir: 0, speed: 0, color: clothes[k + 3], phase: k, soak: 0, cool: 0, x: 0, y: 0, z: 0, yaw: 0, fish: true });
    }
    // two poses: walking, and arms up (soaked)
    const skin = 0xe0b48c;
    const body = (up) => {
      const parts = [box(0.17, 0.82, 0.2, 0, 0.41, -0.11, 0x2b2f33), box(0.17, 0.82, 0.2, 0, 0.41, 0.11, 0x2b2f33), box(0.26, 0.62, 0.46, 0, 1.13, 0, 0xffffff)];
      if (up) parts.push(box(0.12, 0.62, 0.12, 0, 1.75, -0.3, 0xffffff), box(0.12, 0.62, 0.12, 0, 1.75, 0.3, 0xffffff));
      else parts.push(box(0.12, 0.6, 0.12, 0, 1.1, -0.29, 0xffffff), box(0.12, 0.6, 0.12, 0, 1.1, 0.29, 0xffffff));
      return merge(parts);
    };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    const n = this.p.length;
    this.walk = new THREE.InstancedMesh(body(false), mat, n);
    this.up = new THREE.InstancedMesh(body(true), mat, n);
    const hg = merge([tint(new THREE.SphereGeometry(0.15, 10, 8).translate(0, 1.62, 0), skin), tint(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, 1.3).translate(0, 1.66, 0), 0x3b2a1a)]);
    this.heads = new THREE.InstancedMesh(hg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), n);
    for (const m of [this.walk, this.up, this.heads]) {
      m.castShadow = true;
      m.frustumCulled = false;
      group.add(m);
    }
    this.p.forEach((q, i) => {
      this.walk.setColorAt(i, col(q.color));
      this.up.setColorAt(i, col(q.color));
    });
    this.M4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3(1, 1, 1);
    this.v = new THREE.Vector3();
    this.soaked = [];
  }

  update(dt, time, cam) {
    let nw = 0, nu = 0, nh = 0;
    const cx = cam ? cam.x : 0, cz = cam ? cam.z : 0;
    for (const q of this.p) {
      q.cool -= dt;
      if (q.soak > 0) q.soak -= dt;
      const run = q.soak > 0 ? 3.2 : 1;
      if (q.speed) {
        q.t += q.dir * q.speed * run * dt;
        if (q.t > 1) {
          q.t = 1;
          q.dir = -1;
        } else if (q.t < 0) {
          q.t = 0;
          q.dir = 1;
        }
      }
      q.x = q.a[0] + (q.c[0] - q.a[0]) * q.t;
      q.z = q.a[1] + (q.c[1] - q.a[1]) * q.t;
      q.y = q.yAt(q.t);
      if (Math.abs(q.x - cx) > 420 || Math.abs(q.z - cz) > 420) continue;
      q.yaw = q.fish ? 2.4 : Math.atan2(-(q.c[1] - q.a[1]) * q.dir, (q.c[0] - q.a[0]) * q.dir);
      const bob = q.speed ? Math.abs(Math.sin(time * 6 * run + q.phase)) * 0.05 * run : 0;
      const jump = q.soak > 2.2 ? Math.sin((3 - q.soak) * Math.PI / 0.8) * 0.35 : 0;
      this.q.setFromEuler(this.e.set(0, q.yaw, q.soak > 0 ? 0 : Math.sin(time * 6 + q.phase) * 0.04 * (q.speed ? 1 : 0)));
      this.M4.compose(this.v.set(q.x, q.y + bob + Math.max(0, jump), q.z), this.q, this.s);
      if (q.soak > 0) this.up.setMatrixAt(nu++, this.M4), this.up.setColorAt(nu - 1, col(q.color));
      else this.walk.setMatrixAt(nw++, this.M4), this.walk.setColorAt(nw - 1, col(q.color));
      this.heads.setMatrixAt(nh++, this.M4);
    }
    this.walk.count = nw;
    this.up.count = nu;
    this.heads.count = nh;
    for (const m of [this.walk, this.up, this.heads]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  // spray came down at (x, top, z): anyone right there gets soaked. Returns
  // how many people got soaked for the first time in a while.
  splash(x, top, z) {
    let fresh = 0;
    for (const q of this.p) {
      if (Math.abs(q.x - x) > 2.4 || Math.abs(q.z - z) > 2.4 || Math.abs(q.y - top) > 2.6) continue;
      if (q.soak <= 0 && q.dir !== 0) q.dir = Math.random() < 0.5 ? 1 : -1;
      q.soak = 3;
      if (q.cool <= 0) {
        q.cool = 25;
        fresh++;
      }
    }
    return fresh;
  }
}
const BW_FISH_I = [L.BW_EAST.length - 4, L.BW_EAST.length - 7, L.BW_EAST.length - 10, L.BW_EAST.length - 14];
