import * as THREE from 'three';
import { Sky } from './preethamSky.js';   // three r170's dome (see the file's header)
import { uniforms as atmo } from './atmosphere.js';

export const SKY_ORDER = 10;   // above any opaque mesh's renderOrder (the ground's is terrain.js GROUND_ORDER)

// Sky dome, sun and sky light. Every colour and the exposure come from the Atmosphere, so the
// dome, the lambert trees and the custom shaders agree. There is no scene fog: aerial
// perspective is applied per material by atmosphereApply.
export class SkyDome {
  constructor(scene, renderer, atmosphere) {
    this.sky = new Sky(); this.sky.scale.setScalar(450000); scene.add(this.sky);
    // the dome draws after every opaque thing (docs/decisions.md, 2026-12-18): it sits on the far plane and writes no
    // depth, so drawn last it shades only the pixels nothing else covers; drawn first it shaded the whole screen
    this.sky.renderOrder = SKY_ORDER;
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5); scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0x8fb4d8, 0x5a4a30, 1); scene.add(this.hemi);
    this.renderer = renderer; this.scene = scene; this.atmosphere = atmosphere;
    scene.fog = null;
    atmosphere.attachSky(this.sky);
  }
  update(camera) {
    const a = this.atmosphere;
    this.sun.position.copy(camera.position).addScaledVector(atmo.sunDir.value, 2000); this.sun.target.position.copy(camera.position);
    this.sun.color.copy(atmo.sunColor.value); this.sun.intensity = a.sunIntensity;
    this.hemi.color.copy(atmo.ambientSky.value); this.hemi.groundColor.copy(atmo.ambientGround.value); this.hemi.intensity = 1;
    this.renderer.toneMappingExposure = a.exposure;
    a.bakeClouds(this.renderer, camera);   // cloud shadows around the camera (a quarter of the map a frame)
  }
}
