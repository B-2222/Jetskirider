// ULTRA graphics: for a strong gaming PC. The player turns it on in Settings;
// nothing ever picks it for them, and a phone can't have it. On top of FULL:
//
//  - see-through water. Everything solid is drawn once more, first, into a
//    picture of its own with how far away each bit of it is. The sea's shader
//    (water.js, ULTRA) looks into that picture where the waves bend the light,
//    and tints what it finds by how much water is in front of it: so the hull,
//    the prop, a swimmer's legs and the piles of a jetty show under the
//    surface, close up and clear, fading with depth. The sea floor is found by
//    following the bent ray down the height map, so it sits where it should
//    under the waves, with the sun's ripples of light on it;
//  - a sea that mirrors what stands over it. The land, the boats, the buoys
//    and the rest are drawn upside down into a second picture, from where
//    the camera would be if the water were a mirror, and the sea's shader
//    shows that picture in its reflection, shifted about by the waves;
//  - a sharper picture, sharper shadows, finer foam and a finer sea
//    (quality.js switches those).
//
// LIGHT and FULL run none of this.

import * as THREE from 'three';

const UNDER = 3; // layer: the solid things that can be seen through the water
const MIRROR = 4; // layer: the solid things the sea can mirror
const TAG_EVERY = 12; // frames between looks for new things to put on them (a twentieth of a millisecond)
const DIP = 0.3; // the mirror picture takes in this much below the water line (m), so a hull meets its own reflection

const _up = new THREE.Vector3(0, 1, 0);

export class Ultra {
  constructor(game) {
    this.g = game;
    this.on = false;
    this.under = null; // the picture of what is under the water
    this.mirror = null; // the picture of what stands over it, upside down
    this.vcam = new THREE.PerspectiveCamera(); // where the camera would be in the mirror
    this.level = 0; // how high the mirror lies: the water beside the craft
    this.tagIn = 0;
    this._size = new THREE.Vector2();
    this._clear = new THREE.Color();
    this._pos = new THREE.Vector3();
    this._aim = new THREE.Vector3();
    this._rot = new THREE.Matrix4();
    this._plane = new THREE.Plane();
    this._cp = new THREE.Vector4();
    this._q = new THREE.Vector4();
  }

  set(on) {
    const g = this.g;
    if (on === this.on) return;
    this.on = on;
    g.ocean.setUltra(on);
    g.foam.clearIdle = on; // (effects.js: no froth over an idling prop)
    if (!on) {
      if (this.under) {
        this.under.depthTexture.dispose();
        this.under.dispose();
        this.under = null;
      }
      if (this.mirror) {
        this.mirror.dispose();
        this.mirror = null;
      }
      const u = g.ocean.uniforms;
      u.uUnderMap.value = u.uUnderDepth.value = u.uMirrorMap.value = null;
      u.uMirror.value = 0;
      return;
    }
    g.sky.mesh.userData.noUltra = true;
    this.tagIn = 0;
    this.resize();
  }

  // (the under-water picture is as big as the one on the screen; the mirror
  // picture is half that each way: the waves blur it anyway)
  resize() {
    if (!this.on) return;
    const g = this.g;
    const s = g.renderer.getDrawingBufferSize(this._size);
    const w = Math.max(2, s.x), h = Math.max(2, s.y);
    const mw = Math.max(2, w >> 1), mh = Math.max(2, h >> 1);
    const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    if (!this.under) this.under = new THREE.WebGLRenderTarget(w, h, { ...opts, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    else this.under.setSize(w, h);
    // (with smaller copies of itself, for the sea to pick a softer one from)
    if (!this.mirror) this.mirror = new THREE.WebGLRenderTarget(mw, mh, { ...opts, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
    else this.mirror.setSize(mw, mh);
    const u = g.ocean.uniforms;
    u.uUnderMap.value = this.under.texture;
    u.uUnderDepth.value = this.under.depthTexture;
    u.uMirrorMap.value = this.mirror.texture;
    u.uScreen.value.set(w, h);
  }

  // which things go in the pictures: solid ones (spray, glass and the like
  // would show as ghosts). The sea floor's own mesh is mirrored (it is the
  // islands and the hills too) but not seen through the water (the sea's
  // shader works the floor out itself, far finer)
  tag() {
    const sea = this.g.ocean.mesh;
    this.g.scene.traverse((o) => {
      let solid = true, floor = false;
      if (o.isMesh || o.isPoints || o.isLine || o.isSprite) {
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        solid = !!o.isMesh && o !== sea && !!m && !m.transparent && m.depthWrite !== false && !o.userData.noUltra;
        floor = !!o.userData.seabed;
      }
      if (solid && !floor) o.layers.enable(UNDER);
      else o.layers.disable(UNDER);
      if (solid) o.layers.enable(MIRROR);
      else o.layers.disable(MIRROR);
    });
  }

  // before the frame is drawn: the two pictures. They are lit with the
  // shadows of the frame before (nobody can tell, through moving water), so
  // the frame itself is then drawn exactly as FULL draws it
  before() {
    const g = this.g, r = g.renderer, cam = g.camera;
    if (!this.under || !g.ocean.mesh.visible) return;
    if (--this.tagIn <= 0) {
      this.tag();
      this.tagIn = TAG_EVERY;
    }
    const u = g.ocean.uniforms;
    u.uNearFar.value.set(cam.near, cam.far);
    const pe = cam.projectionMatrix.elements;
    u.uProj.value.set(pe[0], pe[5]);
    const rt0 = r.getRenderTarget();
    const mask = cam.layers.mask;
    const auto = r.shadowMap.autoUpdate, need = r.shadowMap.needsUpdate;
    r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false;
    r.getClearColor(this._clear);
    const alpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    cam.layers.set(UNDER);
    r.setRenderTarget(this.under);
    r.render(g.scene, cam);
    cam.layers.mask = mask;
    this.drawMirror();
    r.setRenderTarget(rt0);
    r.setClearColor(this._clear, alpha);
    r.shadowMap.autoUpdate = auto;
    r.shadowMap.needsUpdate = need;
  }

  // The mirror picture: the scene from where the camera would be if the water
  // were a mirror (as far under it as the camera is over it, looking up the
  // way the camera looks down), as three's own Reflector does it. That
  // camera's near edge is laid along the water (an oblique near plane), so
  // nothing from under the surface gets into the picture.
  drawMirror() {
    const g = this.g, r = g.renderer, cam = g.camera, v = this.vcam, u = g.ocean.uniforms;
    const pos = this._pos.setFromMatrixPosition(cam.matrixWorld);
    // (the mirror lies at the height of the water beside the craft, so the
    // craft meets its own reflection; eased, so a chop does not shake it)
    const p = g.phys;
    const here = g.world.waterHeight(p.px, p.pz, p.time);
    this.level = Number.isFinite(here) ? this.level + (here - this.level) * 0.25 : 0;
    const L = this.level;
    if (pos.y < L + 0.12) {
      u.uMirror.value = 0; // (the camera is in the water)
      return;
    }
    this._rot.extractRotation(cam.matrixWorld);
    v.position.set(pos.x, 2 * L - pos.y, pos.z);
    const aim = this._aim.set(0, 0, -1).applyMatrix4(this._rot).add(pos);
    aim.y = 2 * L - aim.y;
    v.up.set(0, 1, 0).applyMatrix4(this._rot);
    v.up.y = -v.up.y;
    v.lookAt(aim);
    v.updateMatrixWorld();
    v.projectionMatrix.copy(cam.projectionMatrix);
    // (its picture comes out left and right swapped: so must a lens that is
    // off centre, as the menu's is)
    v.projectionMatrix.elements[8] *= -1;
    const plane = this._plane.set(_up, DIP - L).applyMatrix4(v.matrixWorldInverse);
    const cp = this._cp.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const m = v.projectionMatrix.elements, q = this._q;
    q.x = (Math.sign(cp.x) + m[8]) / m[0];
    q.y = (Math.sign(cp.y) + m[9]) / m[5];
    q.z = -1;
    q.w = (1 + m[10]) / m[14];
    cp.multiplyScalar(2 / cp.dot(q));
    m[2] = cp.x;
    m[6] = cp.y;
    m[10] = cp.z + 1;
    m[14] = cp.w;
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    v.layers.set(MIRROR);
    r.setRenderTarget(this.mirror);
    r.render(g.scene, v);
    u.uMirrorRot.value.setFromMatrix4(v.matrixWorldInverse);
    u.uMirror.value = 1;
  }
}
