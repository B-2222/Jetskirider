// The riders: you, everyone else online, rivals and taxi fares. A real build in
// a spray jacket and an inflatable life vest, boardshorts, deck shoes, a cap
// and wraparounds (or whatever hat, hair and outfit you picked). Posed every
// frame with two-bone IK so the hands stay on the grips and the feet in the
// wells while the body shifts weight for turns, wheelies, flips and landings;
// the shapes and the bones inside them are in riderbody.js, the prints in
// riderkit.js.

import * as THREE from 'three';
import { clamp, damp, smoothstep } from './util.js';
import { SKINS, HAIR_COLORS, cleanChar } from './look.js';
import { Body, Skel, CAP_Y } from './riderbody.js';
import { take, give, hex, jacketTex, pfdTex, shortsTex, shoeTex, capTex, faceTex, eyeTex, clothBump, strands, maskKit, glowTex, lightUp, glowOn, glowOff } from './riderkit.js';

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();

export const DIM = {
  thigh: 0.45,
  shin: 0.45,
  upper: 0.31,
  fore: 0.29,
  torso: 0.5,
  shoulder: 0.188,
  hip: 0.11,
  neck: 0.1,
};

// The kit with no outfit on: a navy spray jacket with grey down the arms, a
// bright blue inflatable vest, dark shorts with a flash of the ski's colour,
// a navy cap with the ski's colour on the front.
const NAVY = '#18223a';
const STOCK = { pattern: 'plain', vest: NAVY, panel: '#a4abb1', text: '#c9ced4', chest: '#c9ced4', tee: 0x18223a, shorts: '#1d2229', stripe: '#c9ced4', accent: 0x1f5be0, pfd: 0x1c58dc, gloves: null, shoe: 0x23272d, cap: 0x141d31 };

export class Rider {
  // colorway: the ski's colours, with kit (an outfit) and char (your look).
  // surf: no vest or shoes, a tight short-sleeved top
  constructor(colorway) {
    this.group = new THREE.Group();
    this.mats = [];
    this.keys = [];
    const M = (o) => {
      const m = o.sheen !== undefined || o.clearcoat !== undefined ? new THREE.MeshPhysicalMaterial(o) : new THREE.MeshStandardMaterial(o);
      this.mats.push(m);
      return m;
    };
    // (a texture everyone in the same clothes shares)
    const tex = (key, make) => {
      this.keys.push(key);
      return take(key, make);
    };
    const trim = colorway.trim;
    const surf = (this.surf = !!colorway.surf);
    // the outfit (a whole kit), or the stock one
    const kit = { ...STOCK, shortsPanel: hex(trim), ...(colorway.kit ? { pfd: undefined, ...colorway.kit } : {}) };
    // your look: skin, hair, hat, shades, beard
    const ch = cleanChar(colorway.char);
    this.char = ch;
    const id = JSON.stringify([kit.pattern, kit.vest, kit.panel, kit.text, kit.chest, kit.tee, kit.sleeve, kit.camo]);
    const skin = SKINS[ch.skin], skinC = new THREE.Color(skin);
    const skinO = { color: skinC, vertexColors: true, roughness: 0.56, sheen: 0.3, sheenColor: skinC.clone().lerp(new THREE.Color(0xff9a78), 0.4), sheenRoughness: 0.5 };
    const mSkin = M(skinO);
    const bump = clothBump();
    const cloth = (o) => M({ vertexColors: true, roughness: 0.74, bumpMap: bump, bumpScale: 5, ...o });
    const mJacket = cloth({ map: tex('jk' + id, () => jacketTex(kit)), roughness: surf ? 0.5 : 0.62, bumpScale: surf ? 0.5 : 5 });
    const shId = [kit.shorts, kit.shortsPanel, kit.stripe, kit.whole ? id : ''];
    const mShorts = cloth({ map: tex('sh' + shId, () => shortsTex(kit)), side: THREE.DoubleSide, roughness: 0.82 });
    // an outfit that moves: light sliding over the jacket and the shorts
    if (kit.fx) {
      const fxId = JSON.stringify(kit.fx), mk = maskKit(kit);
      const glow = tex('gl' + fxId, () => glowTex(kit.fx));
      lightUp(mJacket, glow, tex('jm' + id + fxId, () => jacketTex(mk, { mask: true })));
      lightUp(mShorts, glow, tex('sm' + shId + fxId, () => shortsTex(mk, { mask: true })));
      this.lit = glowOn(kit.fx, glow, [mJacket, mShorts]);
    }
    const mPfd = cloth({ map: tex('pf' + [kit.pfd ?? kit.accent], () => pfdTex(kit)), roughness: 0.6, bumpScale: 1.6 });
    const mShoe = M({ vertexColors: true, map: tex('so' + [kit.shoe, kit.accent], () => shoeTex(kit)), roughness: 0.78 });
    // riding gloves, or bare hands
    const mHand = kit.gloves != null ? M({ color: kit.gloves, vertexColors: true, roughness: 0.82 }) : mSkin;
    // (for the first-person hands in the 4WDs and the boats)
    this.colors = { skin, tee: kit.tee, accent: kit.accent, gloves: kit.gloves ?? null, sleeve: surf ? null : kit.tee };
    this._M = M;

    const mk = (geo, mat, parent = this.group) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    // the torso and the head: where the poses put them (hats, hair and shades
    // hang off the head; the body follows both through its bones)
    this.torso = new THREE.Group();
    this.head = new THREE.Group();
    this.group.add(this.torso, this.head);
    const skel = (this.skel = new Skel(this.group));
    const ball = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1.8);
    const skinned = (this._skinned = (geo, mat) => {
      const m = new THREE.SkinnedMesh(geo, mat);
      m.bind(skel.skeleton, new THREE.Matrix4());
      m.boundingSphere = ball;
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    });
    // (the bones are worked out just before anything is drawn)
    const up = this.group.updateMatrixWorld;
    this.group.updateMatrixWorld = (force) => {
      skel.pose(this.torso, this.head);
      // (on a big boat the helm can be a long way from the craft's middle)
      ball.center.copy(this.torso.position);
      up.call(this.group, force);
    };

    // --- the body, dressed ---------------------------------------------------
    const top = surf ? Body.rash() : Body.jacket();
    this.top = skinned(top.body, mJacket);
    this.fore = surf ? null : skinned(top.fore, mJacket);
    this.pfd = surf ? null : skinned(Body.pfd(), mPfd);
    this.shorts = skinned(Body.shorts(), mShorts);
    this.skin = skinned(Body.skin(surf), mSkin);
    const mFace = M({ ...skinO, map: tex('fc' + [ch.skin, ch.hairC, ch.beard, ch.hair === 'bald'], () => faceTex(ch, skin, HAIR_COLORS[ch.hairC])), roughness: 0.5 });
    this.face = skinned(Body.head(), mFace);

    // --- on the head ---------------------------------------------------------
    // (head space: +X forward, +Y up)
    const hd = this.head;
    mk(Body.ears(), mSkin, hd);
    if (!ch.shades) {
      mk(Body.eyes(), M({ map: eyeTex(), roughness: 0.16 }), hd).castShadow = false;
      mk(Body.lids(), mFace, hd).castShadow = false;
    }
    const hat = ch.hat, line = hat === 'none' ? 0 : hat === 'bucket' ? 0.118 : hat === 'beanie' ? 0.112 : CAP_Y - 0.006;
    const hairC = new THREE.Color(HAIR_COLORS[ch.hairC]);
    const st = strands();
    const mHair = M({ color: hairC.clone().multiplyScalar(1.75), vertexColors: true, map: st, bumpMap: st, bumpScale: 2.2, roughness: 0.6, sheen: 0.35, sheenColor: hairC.clone().lerp(new THREE.Color(0xffffff), 0.2), sheenRoughness: 0.4, side: ch.hair === 'long' ? THREE.DoubleSide : THREE.FrontSide });
    if (ch.hair !== 'bald') mk(Body.hair(ch.hair, line), mHair, hd);
    if (ch.beard === 'full') mk(Body.beard(), mHair, hd);
    if (hat === 'back' || hat === 'front') {
      const cap = mk(Body.cap(), cloth({ map: tex('cp' + [kit.cap, trim], () => capTex(kit.cap, colorway.kit ? kit.text : trim)), roughness: 0.85, bumpScale: 0.3 }), hd);
      if (hat === 'back') {
        // (turned round, it sits a little higher at the front)
        cap.rotation.set(0, Math.PI, 0);
        cap.rotateZ(-0.07);
        cap.position.set(-0.016, -0.002, 0);
      }
    } else if (hat !== 'none') {
      const m = cloth({ color: kit.cap, roughness: hat === 'beanie' ? 0.95 : 0.85, bumpScale: hat === 'beanie' ? 0.8 : 0.5 });
      mk(hat === 'bucket' ? Body.bucket() : Body.beanie(), m, hd);
    }
    if (ch.shades) {
      const g = Body.shades();
      mk(g.lens, M({ color: 0x0b0d11, vertexColors: true, metalness: 0.85, roughness: 0.07, clearcoat: 1, side: THREE.DoubleSide }), hd);
      mk(g.frame, M({ color: 0x0c0d10, vertexColors: true, roughness: 0.4 }), hd);
    }

    // --- hands and feet ------------------------------------------------------
    this.arm = [];
    this.leg = [];
    for (let i = 0; i < 2; i++) {
      const ts = i === 0 ? 1 : -1;
      // riding: the hand wrapped round the grip (grip axis = Z), the back of
      // the hand on top, the thumb underneath
      const glove = new THREE.Group();
      mk(Body.hand(true, ts), mHand, glove);
      // on foot: a relaxed hand
      const hand = new THREE.Group();
      mk(Body.hand(false, ts), mHand, hand);
      hand.visible = false;
      const foot = new THREE.Group();
      const shoe = mk(surf ? Body.foot() : Body.shoe(), surf ? mSkin : mShoe, foot);
      if (i === 0) shoe.scale.z = -1; // (a left one)
      this.group.add(glove, hand, foot);
      this.arm.push({ glove, hand });
      this.leg.push({ foot, shoe });
    }
    this._mHand = mHand;

    // dynamic pose state
    this.stand = 0;
    this.leanBack = 0;
    this.leanFwd = 0;
    this.side = 0;
    this.crouch = 0;
    this.headYaw = 0;
    this.hip = new THREE.Vector3();
    this.chest = new THREE.Vector3();
    this.ragdoll = false;
    this._hl = new THREE.Vector3();
    this._hr = new THREE.Vector3();
    this._barQ = new THREE.Quaternion();
    this._skiQi = new THREE.Quaternion();
  }

  // an arm or a leg: root (shoulder, hip), joint (elbow, knee), end (wrist, ankle)
  setArm(i, sh, el, wr) {
    this.skel.set(i * 2, sh, el, wr);
  }

  setLeg(i, hj, kn, an) {
    this.skel.set(i * 2 + 1, hj, kn, an);
  }

  // hands round the grips (riding) or relaxed (on foot)
  setHands(relaxed) {
    if (this._relaxed === relaxed) return;
    this._relaxed = relaxed;
    for (const a of this.arm) {
      a.glove.visible = !relaxed;
      a.hand.visible = relaxed;
    }
  }

  // first person: your head, body and upper arms out of the way (the
  // forearms and hands stay)
  setFirstPerson(on) {
    this.fp = on;
    this.dress();
  }

  // a motocross kit for the dirt bikes: a helmet and goggles, a jersey and
  // gloves, pants, tall boots. It goes on in place of the beach kit and comes
  // off again (setMoto(null)) back on the water.
  // c: { jersey, pants, accent, helmet, boots, gloves }
  setMoto(c) {
    if (c && !this.moto) this.buildMoto(c);
    const mo = this.moto;
    if (!mo) return;
    mo.on = !!c;
    if (c) {
      mo.mPants.color.set(c.pants);
      mo.mBoot.color.set(c.boots);
      mo.mGlove.color.set(c.gloves);
      mo.mShell.color.set(c.helmet);
      mo.mAccent.color.set(c.accent);
      if (mo.key !== String([c.jersey, c.accent])) {
        if (mo.key) give('mj' + mo.key);
        mo.key = String([c.jersey, c.accent]);
        const j = hex(c.jersey), l = new THREE.Color(c.jersey).getHSL({}).l;
        mo.mJersey.map = take('mj' + mo.key, () => jacketTex({ pattern: 'chevron', vest: j, panel: hex(c.accent), text: l > 0.5 ? '#15171b' : '#f4f5f6', tee: c.jersey }, { jersey: true, plain: true }));
        mo.mJersey.needsUpdate = true;
      }
    }
    this.dress();
  }

  // what is on show: the beach kit or the bike kit, all of you or (first
  // person) just what you can see of yourself
  dress() {
    const mo = this.moto, on = !!(mo && mo.on), fp = !!this.fp;
    this.head.visible = this.torso.visible = this.face.visible = !fp;
    this.top.visible = !fp;
    if (this.pfd) this.pfd.visible = !fp && !on && !this.dry;
    if (!mo) return;
    this.top.material = on ? mo.mJersey : mo.was;
    if (this.fore) this.fore.material = this.top.material;
    this.shorts.visible = !on;
    this.skin.visible = !on;
    mo.pants.visible = mo.boots.visible = mo.helmet.visible = on;
    for (const o of this.head.children) if (o !== mo.helmet) o.visible = !on;
    for (let i = 0; i < 2; i++) {
      const a = this.arm[i], l = this.leg[i];
      a.glove.children[0].material = a.hand.children[0].material = on ? mo.mGlove : this._mHand;
      l.shoe.visible = !on;
      mo.foot[i].visible = on;
    }
  }

  buildMoto() {
    const M = this._M;
    const mo = (this.moto = { on: false, was: this.top.material });
    const bump = clothBump();
    mo.mJersey = M({ vertexColors: true, roughness: 0.8, bumpMap: bump, bumpScale: 1 });
    mo.mPants = M({ vertexColors: true, roughness: 0.72, bumpMap: bump, bumpScale: 1, side: THREE.DoubleSide });
    mo.mBoot = M({ vertexColors: true, roughness: 0.42, clearcoat: 0.4 });
    mo.mGlove = M({ vertexColors: true, roughness: 0.75 });
    mo.mShell = M({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
    mo.mAccent = M({ vertexColors: true, roughness: 0.35, clearcoat: 0.8, side: THREE.DoubleSide });
    const mBlack = M({ color: 0x0d0e10, roughness: 0.6, side: THREE.DoubleSide });
    const mLens = M({ color: 0xd88a2a, metalness: 0.95, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide });
    const mk = (geo, mat, parent) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    mo.helmet = new THREE.Group();
    this.head.add(mo.helmet);
    const h = Body.helmet();
    mk(h.shell, mo.mShell, mo.helmet);
    mk(h.trim, mo.mAccent, mo.helmet);
    mk(h.dark, mBlack, mo.helmet);
    mk(h.lens, mLens, mo.helmet);
    mo.pants = this._skinned(Body.pants(), mo.mPants);
    mo.boots = this._skinned(Body.boots(), mo.mBoot);
    mo.foot = this.leg.map((l) => mk(Body.boot(), mo.mBoot, l.foot));
  }

  // on a dirt bike: sat down through the corners (the inside leg out when
  // it's tight and slow), up on the pegs on the straights, through the rough
  // and over the jumps, weight back for a wheelie and forward over the bars,
  // a boot down on the ground when it's stopped. In the air: tucked up
  // through a flip, stretched out flat behind the bars in a Superman, sat
  // up with both arms in the air in a no-hander (both at once: a Rock
  // Solid, let go of everything), looking where they're going in a whip.
  updateBike(dt, model, skiGroup, s) {
    const T = s.tele;
    const A = model.anchors;
    const u = T.u || 0;
    const air = !!T.airborne;
    const lean = T.lean || 0; // (the bike's lean, + right)
    const rIn = T.rider || 0; // (the rider's weight: + forward, - back)
    const ws = T.wheels;
    let rough = 0;
    if (ws && ws[0] && ws[1]) rough = clamp((Math.abs(ws[0].dv || 0) + Math.abs(ws[1].dv || 0)) * 0.3, 0, 1);
    this.bRough = damp(this.bRough || 0, rough, rough > (this.bRough || 0) ? 0.04 : 0.7, dt);
    const fast = smoothstep(7, 12, u);
    const corner = smoothstep(0.16, 0.38, Math.abs(lean));
    const moving = u > 1.5 || air ? 1 : 0;
    // (a slide they asked for: sat down and forward, the inside boot out)
    const sld = air ? 0 : clamp(T.slideK || 0, 0, 1);
    const standT = moving * clamp((air ? 1 : 0) + this.bRough * 1.3 + fast * (1 - corner) * 0.9 + (rIn > 0.2 ? 0.5 : 0) - (rIn < -0.2 ? 0.9 : 0) - sld * 1.5, 0, 1);
    this.stand = damp(this.stand, standT, standT > this.stand ? 0.1 : 0.28, dt);
    this.leanBack = damp(this.leanBack, rIn < 0 ? -rIn : 0, 0.12, dt);
    this.leanFwd = damp(this.leanFwd, rIn > 0 ? rIn : 0, 0.12, dt);
    const stopT = !air && Math.abs(u) < 0.6 && T.speed < 0.8 ? 1 : 0;
    this.stopK = damp(this.stopK || 0, stopT, 0.1, dt);
    // the inside leg out: sat down, leaned over, not too fast
    if (sld > 0.3) this.legSide = (T.slideDir || 1) > 0 ? 1 : -1;
    else if (Math.abs(lean) > 0.12) this.legSide = lean > 0 ? 1 : -1;
    const outT = air ? 0 : Math.max(corner * smoothstep(1.5, 3.5, u) * (1 - smoothstep(13, 19, u)) * (1 - this.stand), sld);
    this.legOutK = damp(this.legOutK || 0, outT, outT > (this.legOutK || 0) ? 0.12 : 0.2, dt);
    // the tricks (0..1 each; a whip -1 left .. 1 right). What the bike
    // says they're doing is thrown at, not eased to: each has a little
    // spring in it, so they snap out past the full stretch and settle, and
    // gather themselves for a moment first (the wind-up).
    const tk = clamp(T.tuck || 0, 0, 1), whp = clamp(T.whip || 0, -1, 1), wb = clamp(T.whipBig || 0, 0, 1);
    const P = this._tp || (this._tp = { sm: [0, 0], nh: [0, 0], sg: [0, 0], lz: [0, 0], nc: [0, 0], was: 0 });
    const spring = (o, to, w, z) => {
      const h = Math.min(dt, 0.05);
      o[1] += (w * w * (to - o[0]) - 2 * z * w * o[1]) * h;
      o[0] += o[1] * h;
      return o[0];
    };
    const smIn = clamp(T.sman || 0, 0, 1), nhIn = clamp(T.nohand || 0, 0, 1);
    const sm = clamp(spring(P.sm, smIn, 17, 0.52), 0, 1.12), nh = clamp(spring(P.nh, nhIn, 17, 0.55), 0, 1.1);
    const sg = clamp(spring(P.sg, clamp(T.sgrab || 0, 0, 1), 15, 0.6), 0, 1.06), lz = clamp(spring(P.lz, clamp(T.lazy || 0, 0, 1), 14, 0.6), 0, 1.06);
    const ncS = spring(P.nc, clamp(T.nac || 0, -1, 1), 16, 0.55), nc = clamp(Math.abs(ncS), 0, 1.1), ncN = ncS >= 0 ? 1 : -1;
    // (the wind-up: pulled in tight for the first moment of going for one)
    const going = smIn + nhIn + Math.abs(T.nac || 0);
    const wu = clamp(((going - P.was) / Math.max(dt, 1e-3)) * 0.085, 0, 1) * clamp(1 - (sm + nh + nc) * 2.2, 0, 1);
    P.was = going;
    this.windUp = damp(this.windUp || 0, wu, wu > (this.windUp || 0) ? 0.025 : 0.07, dt);
    const wind = this.windUp;
    // (whipped sideways they look back down the way they're going; a Nac-Nac
    // looks right back over the leg that's come off)
    this.headYaw = damp(this.headYaw, clamp(-s.steer * 0.35 * (1 - Math.abs(whp)) - (T.slip || 0) * 0.4 + whp * (0.7 + 0.2 * wb) + ncN * nc * 0.75, -1.25, 1.25), 0.15, dt);
    // (the bike's pitch, for holding the body up against it: not while it's going right round)
    const bp = (T.pitch || 0) * (1 - tk);
    const over = (T.flip || 0) < 0 || (!T.flip && rIn > 0.2); // (going over forwards)
    // the load through the bike: pressed into the face of a jump or the
    // bottom of a dip, the knees and elbows give with the suspension; thrown
    // up off the lip they come up tall for a moment
    let sq = 0;
    if (ws && ws[0] && ws[1] && model.restF != null && ws[0].d != null) sq = clamp((model.restF - ws[0].d + (model.restR - ws[1].d)) / 0.26, 0, 1);
    // (pulling back as it gets to a lip: down into it, ready to spring)
    if (!air && rIn < -0.5 && u > 6 && !(T.wheelie > 0.25)) sq = Math.max(sq, 0.8);
    this.squat = damp(this.squat || 0, air ? 0 : sq, sq > (this.squat || 0) ? 0.05 : 0.14, dt);
    // (and a pop: right up off the pegs as it leaves)
    if (!this._bAir && air) this.popK = clamp((this.squat || 0) * 1.6 + 0.3 + 0.8 * (T.pop || 0), 0, 1.5);
    this.popK = damp(this.popK || 0, 0, 0.28, dt);
    // down off a jump: they soak it up, knees and elbows folding with the
    // hit and pushing back up (the harder it lands, the deeper)
    if (this._bAir && !air) {
      this.landK = Math.max(this.landK || 0, clamp(((T.landV || 0) - 2.5) / 7, 0, 1));
      // (a heavy one folds them right down over the bars, and it's a
      // moment before they're back up)
      this.hitK = Math.max(this.hitK || 0, T.landHv || 0);
    }
    this._bAir = air;
    this.landK = damp(this.landK || 0, 0, 0.2, dt);
    this.hitK = damp(this.hitK || 0, 0, 0.42, dt);
    // (the bars shaking in their hands: their whole body goes with it)
    const wob = T.wobble || 0;
    const lk = this.landK;
    const st = this.stand, lb = this.leanBack, lf = this.leanFwd, lo = this.legOutK, sk = this.stopK;
    const side = this.legSide || 1;

    // hips: on the seat (slid up to the tank in a corner), or stood over
    // the pegs with the knees bent
    const hip = this.hip;
    const seat = A.seat, peg = A.footR;
    const sitX = seat.x + lf * 0.15 - lb * 0.2 + lo * 0.15;
    const sitY = seat.y + 0.09;
    const upX = peg.x - 0.03 - lb * 0.18 + lf * 0.1;
    const upY = peg.y + 0.7 - this.bRough * 0.1 - (air ? 0.05 : 0);
    // (tucked up for a flip: down off straight legs, in tight to the bike)
    hip.set(sitX + (upX - sitX) * st, sitY + (upY - sitY) * st * (1 - 0.45 * tk) * (1 - 0.5 * lk) * (1 - 0.3 * wind) * (1 - 0.3 * this.squat) * (1 - 0.3 * this.hitK) + 0.07 * this.popK * st, -sk * 0.04 + lo * side * 0.03 - whp * 0.05 + wob * 0.07);
    // (a Nac-Nac: stood on one peg, the hips over it)
    if (nc > 0.001) hip.lerp(_b.set(upX - 0.06, upY + 0.02, ncN * 0.1), Math.min(1, nc));
    // (a Lazy Boy: sat right forward on the seat, to lie back along it)
    if (lz > 0.001) hip.lerp(_b.set(seat.x + 0.16, seat.y + 0.1, 0), Math.min(1, lz));
    // the grips (model space)
    const hl = this._hl, hr = this._hr;
    model.gripL.getWorldPosition(hl);
    model.gripR.getWorldPosition(hr);
    skiGroup.worldToLocal(hl);
    skiGroup.worldToLocal(hr);
    // (a Superman: the hips out behind the bike, level with the bars)
    if (sm > 0.001) hip.lerp(_b.set((hl.x + hr.x) / 2 - 1.0, (hl.y + hr.y) / 2 + 0.03, 0), sm);
    // (let go for the back of the seat: the whole of them out behind the bike)
    const sgH = this._sgH || (this._sgH = new THREE.Vector3());
    sgH.set(seat.x - 0.5, seat.y + 0.03, 0);
    if (sg > 0.001) hip.lerp(_b.set(sgH.x - 1.0, sgH.y + 0.16, 0), sg);
    // the body: forward over the bars (more when stood up), back for a
    // wheelie, nearer upright than the bike in a corner
    let tl = 0.48 + st * 0.26 + lf * 0.32 - lb * 0.35 + clamp(bp, -0.4, 0.9) * 0.55;
    tl = clamp(tl, -0.1, 1.2);
    // (hands off: sat right up; flat out behind the bars for a Superman;
    // tucked: pulled in against the tank, or back off the bars going over
    // backwards)
    tl += (0.04 - tl) * nh * (1 - sm);
    tl += (1.38 - tl) * sm;
    tl += tk * (1 - sm) * (over ? 0.2 : -0.1) + lk * 0.22 + wind * 0.3 + this.squat * 0.16 - this.popK * 0.13 + this.hitK * 0.3 - sld * 0.12;
    // (lying back along the seat; stood tall and turned for a Nac-Nac)
    tl += (-1.22 - tl) * Math.min(1, lz) * (1 - Math.min(1, sm));
    tl += (0.3 - tl) * Math.min(1, nc) * 0.7;
    // (whipped flat, they stay nearer upright than the bike does)
    // (and in a slide the bike's pushed down under them: they sit up on top of it)
    const rollIn = clamp(-lean * (0.3 + 0.3 * sld), -0.45, 0.45) - whp * (0.14 + 0.12 * wb) - wob * 0.12;
    const chest = this.chest;
    _c.set(Math.sin(tl), Math.cos(tl) * Math.cos(rollIn), Math.cos(tl) * Math.sin(rollIn));
    chest.copy(hip).addScaledVector(_c, DIM.torso);

    // hands on the grips
    // (the wrists sit behind and above the bar; the body leans to suit)
    model.gripR.parent.getWorldQuaternion(this._barQ);
    this._skiQi.copy(skiGroup.quaternion).invert();
    this._barQ.premultiply(this._skiQi);
    const wr = this._wr || (this._wr = [new THREE.Vector3(), new THREE.Vector3()]);
    for (let i = 0; i < 2; i++) wr[i].set(-0.07, 0.035, 0).applyQuaternion(this._barQ).add(i ? hr : hl);
    const tw = -s.steer * 0.26 * (1 - Math.min(1, nc)) - ncN * nc * 0.5;
    // (with their hands off there's nothing to reach for)
    const free = Math.min(1, Math.max(nh, sg));
    if (free > 0.001) {
      const c0 = this._c0 || (this._c0 = new THREE.Vector3());
      c0.copy(chest);
      this.reachFor(hip, chest, wr, tw, 0.36);
      chest.lerp(c0, free);
      _c.subVectors(chest, hip).normalize();
      chest.copy(hip).addScaledVector(_c, DIM.torso);
    } else this.reachFor(hip, chest, wr, tw, 0.36);
    const up = _c.subVectors(chest, hip).normalize();
    const right = new THREE.Vector3(Math.sin(tw), 0, Math.cos(tw));
    right.addScaledVector(up, -right.dot(up)).normalize();
    const fwd = new THREE.Vector3().crossVectors(up, right).normalize();
    _m.makeBasis(fwd, up, right);
    this.torso.position.copy(hip);
    this.torso.quaternion.setFromRotationMatrix(_m);
    // head: up, eyes on where it's going
    this.head.position.copy(chest).addScaledVector(up, DIM.neck + 0.03).addScaledVector(fwd, 0.02);
    {
      // (flat out in a Superman they look up, ahead; going over backwards
      // they throw their head back to spot the landing)
      const headPitch = clamp(tl * 0.6 - clamp(bp, -0.4, 1.0) * 0.5, -0.3, 0.7) * (1 - sm) + 0.85 * sm + tk * (1 - sm) * (over ? -0.2 : 0.35);
      const hq = this.head.quaternion;
      hq.setFromRotationMatrix(_m);
      _q.setFromAxisAngle(UP, this.headYaw);
      hq.multiply(_q);
      _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), headPitch);
      hq.multiply(_q);
      // (and level with the horizon, not the bike, in a corner)
      _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), clamp(-lean * 0.45, -0.4, 0.4));
      hq.multiply(_q);
    }
    // arms: elbows up and out
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const arm = this.arm[i];
      const sh = new THREE.Vector3().copy(chest).addScaledVector(right, sgn * DIM.shoulder).addScaledVector(up, -0.045);
      const grip = i === 0 ? hl : hr;
      const hand = new THREE.Vector3().copy(wr[i]);
      const pole = new THREE.Vector3(-0.35, 0.05, sgn * 0.9);
      if (nh > 0.001) {
        // hands off: both arms up and out wide (out to the sides, flat out
        // behind the bars)
        _b.copy(sh)
          .addScaledVector(right, sgn * (0.4 + 0.12 * sm))
          .addScaledVector(up, 0.38 - 0.26 * sm)
          .addScaledVector(fwd, 0.06 - 0.1 * sm);
        hand.lerp(_b, Math.min(1, nh));
        pole.lerp(_b.set(0, 0, 0).addScaledVector(up, -0.5).addScaledVector(right, sgn * 0.6).addScaledVector(fwd, -0.3), Math.min(1, nh));
      }
      if (lz > 0.001) {
        // a Lazy Boy: arms thrown straight back past the head
        _b.copy(sh).addScaledVector(up, 0.6).addScaledVector(right, sgn * 0.14).addScaledVector(fwd, 0.04);
        hand.lerp(_b, Math.min(1, lz));
        pole.lerp(_b.set(0, 0, 0).addScaledVector(fwd, 0.6).addScaledVector(right, sgn * 0.5), Math.min(1, lz));
      }
      if (sg > 0.001) {
        // a seat grab: both hands on the back of the seat
        hand.lerp(_b.set(sgH.x, sgH.y, sgn * 0.085), Math.min(1, sg));
        pole.lerp(_b.set(0.2, 0.3, sgn * 0.9), Math.min(1, sg));
      }
      const el = new THREE.Vector3();
      this.ik(sh, hand, DIM.upper, DIM.fore, pole, el);
      const dir = _a.subVectors(hand, el).normalize();
      const wrist = new THREE.Vector3().copy(el).addScaledVector(dir, DIM.fore);
      this.setArm(i, sh, el, wrist);
      arm.glove.position.copy(grip);
      arm.glove.quaternion.copy(this._barQ);
      const off = Math.min(1, Math.max(nh, sg));
      if (off > 0.001) {
        // (an open glove on the end of the arm, not round the grip)
        const gz = new THREE.Vector3().copy(fwd).multiplyScalar(-sgn);
        gz.addScaledVector(dir, -gz.dot(dir));
        if (gz.lengthSq() < 1e-4) gz.copy(right);
        gz.normalize();
        const gy = new THREE.Vector3().crossVectors(gz, dir).normalize();
        gz.crossVectors(dir, gy);
        const fm = this._fm || (this._fm = new THREE.Matrix4());
        fm.makeBasis(dir, gy, gz);
        _q.setFromRotationMatrix(fm);
        arm.glove.quaternion.slerp(_q, off);
        arm.glove.position.lerp(_b.copy(wrist).addScaledVector(dir, 0.07), off);
      }
    }
    // legs: boots on the pegs (on the balls of the feet stood up); the
    // inside one out in a corner; stopped, the left one down
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const leg = this.leg[i];
      const hj = new THREE.Vector3().copy(hip).addScaledVector(right, sgn * DIM.hip).addScaledVector(up, -0.02);
      const f0 = i === 0 ? A.footL : A.footR;
      const f1 = i === 0 ? A.footBackL : A.footBackR;
      const foot = new THREE.Vector3().lerpVectors(f0, f1, clamp(st * 0.6 + lb, 0, 1));
      let pole = new THREE.Vector3(0.8, 0.45, sgn * 0.5);
      if (sgn === side && lo > 0.01) {
        const out = new THREE.Vector3(A.legOut.x, A.legOut.y, sgn * A.legOut.z);
        foot.lerp(out, lo);
        pole.set(0.5, 0.8, sgn * 0.9);
      }
      if (i === 0 && sk > 0.01) {
        foot.lerp(A.footDown, sk);
        pole.lerp(new THREE.Vector3(0.6, 0.3, -0.9), sk);
      }
      if (sm > 0.001) {
        // (a Superman: off the pegs and straight out behind, a little apart,
        // kicked up past level as they throw it)
        foot.lerp(_b.set(hj.x - 0.84, hj.y + 0.12 + 0.03 * sgn + 0.5 * Math.max(0, sm - 1), sgn * (0.19 + 0.08 * sg)), Math.min(1, sm));
        pole.lerp(_b.set(0, -1, sgn * 0.2), Math.min(1, sm));
      }
      if (lz > 0.001) {
        // (a Lazy Boy: off the pegs, legs out straight ahead under the bars)
        foot.lerp(_b.set((hl.x + hr.x) / 2 + 0.02, (hl.y + hr.y) / 2 - 0.2, sgn * 0.3), Math.min(1, lz));
        pole.lerp(_b.set(0.2, 1, sgn * 0.3), Math.min(1, lz));
      }
      if (nc > 0.001 && sgn === -ncN) {
        // (a Nac-Nac: this leg off its peg, swung back and over the back
        // of the bike to the other side)
        foot.lerp(_b.set(seat.x - 0.66, seat.y + 0.26, ncN * 0.36), Math.min(1, nc));
        pole.lerp(_b.set(-0.35, 1, -ncN * 0.25), Math.min(1, nc));
      }
      const ankle = new THREE.Vector3(foot.x - 0.05, foot.y + 0.07, foot.z);
      const kn = new THREE.Vector3();
      this.ik(hj, ankle, DIM.thigh, DIM.shin, pole, kn);
      _a.subVectors(ankle, kn).normalize();
      const an = new THREE.Vector3().copy(kn).addScaledVector(_a, DIM.shin);
      this.setLeg(i, hj, kn, an);
      const smF = Math.min(1, sm);
      leg.foot.position.set(an.x + 0.06 - 0.09 * smF, an.y - 0.045 - 0.03 * smF, an.z);
      // (trailing out behind, the toes hang down)
      leg.foot.rotation.set(0, 0, -1.3 * smF - (sgn === -ncN ? 0.9 * Math.min(1, nc) : 0) + 0.5 * Math.min(1, lz));
    }
  }

  // thrown off in a crash: arms and legs flung out and flailing while
  // they fly, going limp as they come to rest. t: seconds since the crash,
  // k: 1 flying, down to 0 lying still. (Hip at the origin, the body along
  // +Y, facing +X: the game tumbles and lays down the whole group.)
  sprawl(t, k) {
    const S = this._sp || (this._sp = { up: new THREE.Vector3(), right: new THREE.Vector3(), fwd: new THREE.Vector3(), sh: new THREE.Vector3(), hand: new THREE.Vector3(), el: new THREE.Vector3(), wr: new THREE.Vector3(), pole: new THREE.Vector3(), dir: new THREE.Vector3(), gz: new THREE.Vector3(), gy: new THREE.Vector3(), hj: new THREE.Vector3(), ank: new THREE.Vector3(), kn: new THREE.Vector3(), an: new THREE.Vector3(), m: new THREE.Matrix4() });
    this.setHands(false);
    const hip = this.hip.set(0, 0, 0);
    const tl = 0.2 + 0.3 * Math.sin(t * 7.3) * k;
    const up = S.up.set(Math.sin(tl), Math.cos(tl), 0.12 * Math.sin(t * 6.1 + 2.1) * k).normalize();
    const chest = this.chest.copy(hip).addScaledVector(up, DIM.torso);
    const right = S.right.set(0, 0, 1);
    right.addScaledVector(up, -right.dot(up)).normalize();
    const fwd = S.fwd.crossVectors(up, right).normalize();
    S.m.makeBasis(fwd, up, right);
    this.torso.position.copy(hip);
    this.torso.quaternion.setFromRotationMatrix(S.m);
    this.head.position.copy(chest).addScaledVector(up, DIM.neck + 0.03);
    this.head.quaternion.setFromRotationMatrix(S.m);
    _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.25 * Math.sin(t * 5.3) * k);
    this.head.quaternion.multiply(_q);
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const arm = this.arm[i];
      const sh = S.sh.copy(chest).addScaledVector(right, sgn * DIM.shoulder).addScaledVector(up, -0.045);
      // (out to the side, up by the head, waving about in the air)
      const hand = S.hand.copy(sh)
        .addScaledVector(right, sgn * (0.36 + 0.08 * Math.sin(t * 6.3 + i)))
        .addScaledVector(up, 0.16 + 0.28 * Math.sin(t * 8.7 + i * 2.4) * k)
        .addScaledVector(fwd, 0.1 + 0.22 * Math.sin(t * 7.9 + i * 1.7) * k);
      S.pole.set(0, 0, 0).addScaledVector(up, -0.5).addScaledVector(right, sgn * 0.6).addScaledVector(fwd, -0.3);
      this.ik(sh, hand, DIM.upper, DIM.fore, S.pole, S.el);
      S.dir.subVectors(hand, S.el).normalize();
      S.wr.copy(S.el).addScaledVector(S.dir, DIM.fore);
      this.setArm(i, sh, S.el, S.wr);
      // (a clenched glove on the end of it)
      S.gz.copy(fwd).multiplyScalar(-sgn);
      S.gz.addScaledVector(S.dir, -S.gz.dot(S.dir));
      if (S.gz.lengthSq() < 1e-4) S.gz.copy(right);
      S.gz.normalize();
      S.gy.crossVectors(S.gz, S.dir).normalize();
      S.gz.crossVectors(S.dir, S.gy);
      _m.makeBasis(S.dir, S.gy, S.gz);
      arm.glove.quaternion.setFromRotationMatrix(_m);
      arm.glove.position.copy(S.wr).addScaledVector(S.dir, 0.07);
    }
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const leg = this.leg[i];
      const hj = S.hj.copy(hip).addScaledVector(right, sgn * DIM.hip).addScaledVector(up, -0.02);
      // (apart, knees bent, kicking)
      const ank = S.ank.copy(hj)
        .addScaledVector(up, -0.74 + 0.1 * Math.sin(t * 8.3 + i * 3.1) * k)
        .addScaledVector(right, sgn * (0.2 + 0.1 * Math.sin(t * 6.7 + i * 2) * k))
        .addScaledVector(fwd, 0.14 + 0.3 * Math.sin(t * 7.1 + i * 3.1) * k);
      S.pole.set(0, 0, 0).addScaledVector(fwd, 1).addScaledVector(right, sgn * 0.3);
      this.ik(hj, ank, DIM.thigh, DIM.shin, S.pole, S.kn);
      S.dir.subVectors(ank, S.kn).normalize();
      S.an.copy(S.kn).addScaledVector(S.dir, DIM.shin);
      this.setLeg(i, hj, S.kn, S.an);
      leg.foot.position.copy(S.an).addScaledVector(fwd, 0.06).addScaledVector(up, -0.045);
      leg.foot.quaternion.setFromRotationMatrix(S.m);
    }
  }

  // (the shapes are everyone's: only what is this rider's own goes)
  dispose() {
    if (this.lit) glowOff(this.lit);
    this.skel.dispose();
    for (const m of this.mats) m.dispose();
    for (const k of this.keys) give(k);
    if (this.moto && this.moto.key) give('mj' + this.moto.key);
    this.keys = [];
  }

  // Lean the body so both hands reach what they're holding: folded forward if
  // either is out of reach (the outer one, on full lock), sat back if the
  // chest is right on top of the bars. hands: where the two wrists go; tw: how
  // far the shoulders are turned.
  reachFor(hip, chest, hands, tw, near) {
    const max = DIM.upper + DIM.fore - 0.015;
    const up = this._ru || (this._ru = new THREE.Vector3()), rt = this._rr || (this._rr = new THREE.Vector3());
    for (let it = 0; it < 6; it++) {
      let worst = 0;
      up.subVectors(chest, hip).normalize();
      rt.set(Math.sin(tw), 0, Math.cos(tw));
      rt.addScaledVector(up, -rt.dot(up)).normalize();
      _b.set(0, 0, 0);
      for (let i = 0; i < 2; i++) {
        _a.copy(chest).addScaledVector(rt, (i ? 1 : -1) * DIM.shoulder).addScaledVector(up, -0.045);
        _a.subVectors(hands[i], _a);
        const d = _a.length();
        if (d > max) _b.addScaledVector(_a, ((d - max) * 1.15) / d);
        else if (d < near) _b.x -= (near - d) * 0.8;
        else continue;
        worst = Math.max(worst, d - max, near - d);
      }
      if (worst < 0.004) break;
      chest.add(_b);
      _b.subVectors(chest, hip).normalize();
      chest.copy(hip).addScaledVector(_b, DIM.torso);
    }
  }

  // two-bone IK: returns mid joint position in `out`
  ik(root, target, l1, l2, pole, out) {
    _a.subVectors(target, root);
    let d = _a.length();
    const maxD = (l1 + l2) * 0.999;
    if (d > maxD) d = maxD;
    const dir = _a.normalize();
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const along = l1 * cosA;
    const perp = l1 * Math.sqrt(1 - cosA * cosA);
    // pole perpendicular to dir
    _b.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (_b.lengthSq() < 1e-6) _b.set(0, 1, 0);
    _b.normalize();
    out.copy(root).addScaledVector(dir, along).addScaledVector(_b, perp);
    return d;
  }

  // model: JetskiModel, ski: THREE.Group of the ski, s: {steer, lean, tele}
  update(dt, model, skiGroup, s) {
    if (this.ragdoll) return;
    this.setHands(false);
    const T = s.tele;
    const A = model.anchors;
    if (A.bike) return this.updateBike(dt, model, skiGroup, s);
    const speedK = smoothstep(4, 14, Math.abs(T.u));
    // pose targets
    const rough = clamp(Math.abs(T.impact || 0) * 0.08, 0, 1);
    const standT = clamp((T.airborne ? 0.75 : 0) + rough + (s.lean < -0.2 ? 0.55 : 0) + (s.lean > 0.2 ? 0.35 : 0) + speedK * 0.12 * s.sea, 0, 1);
    this.stand = damp(this.stand, standT, standT > this.stand ? 0.12 : 0.35, dt);
    this.leanBack = damp(this.leanBack, s.lean < 0 ? -s.lean : 0, 0.16, dt);
    this.leanFwd = damp(this.leanFwd, s.lean > 0 ? s.lean : 0, 0.16, dt);
    const sideT = clamp(s.steer * (0.35 + 0.65 * speedK) + T.gLat * 0.1 + Math.sign(s.steer) * (T.leanIn || 0) * 0.9, -1.8, 1.8);
    this.side = damp(this.side, sideT, 0.14, dt);
    this.headYaw = damp(this.headYaw, clamp(-s.steer * 0.5 - T.slip * 0.5, -0.9, 0.9), 0.15, dt);
    this.crouch = damp(this.crouch, clamp((T.gLong || 0) * 0.3, -0.3, 0.5), 0.2, dt);

    const st = this.stand;
    const lb = this.leanBack;
    const lf = this.leanFwd;
    const sd = this.side;
    const su = !!A.standup;
    this.sm = damp(this.sm || 0, s.superman || 0, 0.06, dt);
    const sm = this.sm;

    // hips
    const hip = this.hip;
    hip.copy(A.seat);
    let lean;
    let rollIn;
    if (su) {
      // stand-up: standing in the tray, knees soaking up the chop, the whole
      // body thrown into the turn
      hip.y -= rough * 0.12 + Math.min(Math.abs(sd), 1.8) * 0.06 + Math.max(this.crouch, 0) * 0.1;
      hip.x += -lb * 0.22 + lf * 0.1;
      hip.z += sd * 0.16;
      lean = 0.56 + lf * 0.32 - lb * 0.3 + clamp(T.pitch, -0.3, 1.2) * 0.5 + this.crouch;
      rollIn = sd * 0.55;
      // flipping: tucked up, knees to the chest, folded over the pole
      this.tk = damp(this.tk || 0, T.tuck || 0, 0.05, dt);
      hip.y -= this.tk * 0.22;
      hip.x += this.tk * 0.1;
      lean += (1.08 - lean) * this.tk * 0.7;
      rollIn *= 1 - this.tk;
    } else {
      // (with someone on the back, the driver sits up close to the bars)
      if (A.seatUp) {
        this.two = damp(this.two || 0, model.pillion ? 1 : 0, 0.3, dt);
        hip.lerp(A.seatUp, this.two);
      }
      hip.y += 0.1 + st * 0.2 + lb * 0.1 + lf * 0.06;
      hip.x += -st * 0.04 - lb * 0.3 + lf * 0.14;
      hip.z += sd * 0.12;
      hip.y -= Math.min(Math.abs(sd), 1.8) * 0.03;
      // torso lean (from vertical, forward positive), keep the rider's body more
      // world-upright when the ski stands on its tail
      lean = 0.42 + lf * 0.35 - lb * 0.1 + st * 0.12 + clamp(T.pitch, -0.3, 1.2) * 0.62 + this.crouch;
      rollIn = sd * 0.3;
      if (sm > 0.001) {
        // Superman: up off the seat, hanging on to the bars, body stretched
        // out flat behind them
        hip.x -= sm * 0.22;
        hip.y += sm * 0.3;
        lean += (1.45 - lean) * sm;
        rollIn *= 1 - sm;
      }
    }
    if (A.boat) {
      // at a boat's helm: upright, hands on the wheel, knees soaking up the chop
      hip.copy(A.seat);
      hip.y -= rough * 0.06 + Math.max(this.crouch, 0) * (su ? 0.06 : 0);
      hip.z += sd * (su ? 0.05 : 0.02);
      lean = (su ? 0.1 : 0.16) + clamp(T.pitch, -0.3, 0.6) * 0.7 + this.crouch * 0.4;
      rollIn = sd * 0.08;
      if (A.tiller) {
        // by the motor in a tinny: leaning back on the tiller to get the bow
        // up, then folded forward over the knees to stay upright on it, weight
        // out against whichever way it is tipping
        const pit = clamp(T.pitch, -0.3, 1.35);
        const upK = smoothstep(0.35, 0.95, pit);
        this.tl = damp(this.tl || 0, T.standLean || 0, 0.12, dt);
        lean = 0.14 + pit * 0.78 - lb * 0.42 * (1 - upK) + lf * 0.35 + this.crouch * 0.4;
        hip.x -= 0.1 * lb * (1 - upK) + 0.1 * upK;
        hip.y += rough * 0.1;
        hip.z += -clamp(this.tl, -0.6, 0.6) * 0.2 * upK;
        rollIn = sd * 0.16 * (1 - upK) - clamp(this.tl, -0.6, 0.6) * 0.8 * upK;
      }
    }
    if (A.car) {
      // (nobody drives to the beach in a life vest)
      if (!this.dry) {
        this.dry = true;
        this.dress();
      }
      // in a 4WD's seat: held by the seat and the belt, hands on the wheel,
      // thrown about a little by the car (out of a corner, forward under brakes)
      hip.copy(A.hip);
      hip.y -= rough * 0.03;
      this.swayG = damp(this.swayG || 0, clamp(T.gLat || 0, -1, 1), 0.2, dt);
      this.nodG = damp(this.nodG || 0, clamp(-(T.gLong || 0), -0.6, 1), 0.2, dt);
      lean = -0.08 + this.nodG * 0.12;
      rollIn = -this.swayG * 0.1;
    }
    lean = clamp(lean, -0.1, su || sm > 0.001 ? 1.5 : 1.25);
    const chest = this.chest;
    _c.set(Math.sin(lean), Math.cos(lean) * Math.cos(rollIn), Math.cos(lean) * Math.sin(rollIn));
    chest.copy(hip).addScaledVector(_c, DIM.torso);

    // hands on the grips (model space)
    const hl = this._hl;
    const hr = this._hr;
    model.gripL.getWorldPosition(hl);
    model.gripR.getWorldPosition(hr);
    skiGroup.worldToLocal(hl);
    skiGroup.worldToLocal(hr);
    // the bar's orientation in ski space, for the gloves
    model.gripR.parent.getWorldQuaternion(this._barQ);
    this._skiQi.copy(skiGroup.quaternion).invert();
    this._barQ.premultiply(this._skiQi);
    // the wrists sit behind and above the bar, over the back of the hand
    const wr = this._wr || (this._wr = [new THREE.Vector3(), new THREE.Vector3()]);
    for (let i = 0; i < 2; i++) wr[i].set(-0.07, 0.035, 0).applyQuaternion(this._barQ).add(i ? hr : hl);
    // the shoulders turn with the bars (or, in a tinny, round toward the hand
    // on the tiller)
    const tw = A.tiller ? 0.5 : -s.steer * (A.car ? 0.05 : A.boat ? 0.12 : 0.34);
    if (!A.tiller) this.reachFor(hip, chest, wr, tw, sm > 0.01 || this.tk > 0.3 ? 0.2 : 0.34);

    // torso frame
    const up = _c.subVectors(chest, hip).normalize();
    const right = new THREE.Vector3(Math.sin(tw), 0, Math.cos(tw));
    right.addScaledVector(up, -right.dot(up)).normalize();
    const fwd = new THREE.Vector3().crossVectors(up, right).normalize(); // up x right = forward (+X)
    // (Y up) x (Z right) = +X
    _m.makeBasis(fwd, up, right);
    this.torso.position.copy(hip);
    this.torso.quaternion.setFromRotationMatrix(_m);

    // head: look where we are going
    this.head.position.copy(chest).addScaledVector(up, DIM.neck + 0.03).addScaledVector(fwd, 0.015);
    {
      // (tucked in a flip, the head tips back to spot the landing)
      const headPitch = clamp(lean * 0.55 - clamp(T.pitch, -0.4, 1.0) * 0.5 - (this.tk || 0) * 0.75, -0.3 - (this.tk || 0) * 0.4, 0.6);
      const hq = this.head.quaternion;
      hq.setFromRotationMatrix(_m);
      _q.setFromAxisAngle(UP, this.headYaw);
      hq.multiply(_q);
      _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), headPitch);
      hq.multiply(_q);
    }

    // arms
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const arm = this.arm[i];
      const sh = new THREE.Vector3().copy(chest).addScaledVector(right, sgn * DIM.shoulder).addScaledVector(up, -0.045);
      const grip = i === 0 ? hl : hr;
      const hand = wr[i];
      const pole = new THREE.Vector3(-0.25, -0.75, sgn * 0.75);
      const el = new THREE.Vector3();
      this.ik(sh, hand, DIM.upper, DIM.fore, pole, el);
      // actual wrist position (clamped reach)
      _a.subVectors(hand, el).normalize();
      const wrist = new THREE.Vector3().copy(el).addScaledVector(_a, DIM.fore);
      this.setArm(i, sh, el, wrist);
      arm.glove.position.copy(grip);
      arm.glove.quaternion.copy(this._barQ);
    }

    // legs
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const leg = this.leg[i];
      const hj = new THREE.Vector3().copy(hip).addScaledVector(right, sgn * DIM.hip).addScaledVector(up, -0.02);
      const f0 = i === 0 ? A.footL : A.footR;
      const f1 = i === 0 ? A.footBackL : A.footBackR;
      const k = clamp(lb * 1.1 + (su ? 0 : st * 0.25), 0, 1);
      const foot = new THREE.Vector3().lerpVectors(f0, f1, k);
      foot.x -= lf * -0.06;
      if (sm > 0.01) {
        // Superman: legs straight out behind, off the back of the seat
        const out = new THREE.Vector3(hip.x - 0.92, hip.y + 0.05, hip.z + sgn * 0.12);
        foot.lerp(out, sm);
      }
      const ankle = new THREE.Vector3(foot.x - 0.05, foot.y + 0.07, foot.z);
      const pole = new THREE.Vector3(0.75, 0.75, sgn * 0.42);
      const kn = new THREE.Vector3();
      this.ik(hj, ankle, DIM.thigh, DIM.shin, pole, kn);
      _a.subVectors(ankle, kn).normalize();
      const an = new THREE.Vector3().copy(kn).addScaledVector(_a, DIM.shin);
      this.setLeg(i, hj, kn, an);
      leg.foot.position.set(an.x + 0.06 * (1 - sm), an.y - 0.045 * (1 - sm), an.z);
      leg.foot.rotation.set(0, 0, sm * 1.45);
    }
  }
}
