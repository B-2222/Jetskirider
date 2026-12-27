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
//  - a sharper picture, sharper shadows, finer foam and a finer sea
//    (quality.js switches those).
//
// LIGHT and FULL run none of this.

import * as THREE from 'three';

const UNDER = 3; // layer: the solid things that can be seen through the water
const TAG_EVERY = 40; // frames between looks for new things to put on it

export class Ultra {
  constructor(game) {
    this.g = game;
    this.on = false;
    this.under = null; // the picture of what is under the water
    this.tagIn = 0;
    this._size = new THREE.Vector2();
    this._clear = new THREE.Color();
  }

  set(on) {
    const g = this.g;
    if (on === this.on) return;
    this.on = on;
    g.ocean.setUltra(on);
    if (!on) {
      if (this.under) {
        this.under.depthTexture.dispose();
        this.under.dispose();
        this.under = null;
      }
      const u = g.ocean.uniforms;
      u.uUnderMap.value = u.uUnderDepth.value = null;
      return;
    }
    g.sky.mesh.userData.noUltra = true;
    this.tagIn = 0;
    this.resize();
  }

  // (the picture is as big as the one on the screen)
  resize() {
    if (!this.on) return;
    const g = this.g;
    const s = g.renderer.getDrawingBufferSize(this._size);
    const w = Math.max(2, s.x), h = Math.max(2, s.y);
    if (!this.under) {
      this.under = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType),
      });
    } else this.under.setSize(w, h);
    const u = g.ocean.uniforms;
    u.uUnderMap.value = this.under.texture;
    u.uUnderDepth.value = this.under.depthTexture;
    u.uScreen.value.set(w, h);
  }

  // which things go in the picture: solid ones (spray, glass and the like
  // would show as ghosts under the water), and not the sea floor's own mesh
  // (the sea's shader works the floor out itself, far finer)
  tag() {
    const sea = this.g.ocean.mesh;
    this.g.scene.traverse((o) => {
      let solid = true;
      if (o.isMesh || o.isPoints || o.isLine || o.isSprite) {
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        solid = !!o.isMesh && o !== sea && !!m && !m.transparent && m.depthWrite !== false && !o.userData.noUltra && !o.userData.seabed;
      }
      if (solid) o.layers.enable(UNDER);
      else o.layers.disable(UNDER);
    });
  }

  // before the frame is drawn. True: call after() once it has been
  before() {
    const g = this.g, r = g.renderer, cam = g.camera;
    if (!this.under) return false;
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
    r.getClearColor(this._clear);
    const alpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    cam.layers.set(UNDER);
    r.setRenderTarget(this.under);
    r.render(g.scene, cam);
    cam.layers.mask = mask;
    r.setRenderTarget(rt0);
    r.setClearColor(this._clear, alpha);
    // (the shadows drawn just now do for the rest of the frame)
    this.auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    return true;
  }

  after() {
    this.g.renderer.shadowMap.autoUpdate = this.auto;
  }
}
