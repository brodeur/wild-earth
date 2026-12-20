import { NodeMaterial } from 'three/webgpu';
import { Fn, float, vec4, varying, uv, normalGeometry, positionView, modelNormalMatrix, cameraViewMatrix, abs, dot, normalize, pow, smoothstep } from 'three/tsl';
import { su } from './shared.js';
import { copyState } from './scent.js';
import { FirstSession } from '../firstSession.js';

// The first session's columns of light on the WebGPU page (docs/webgpu-port.md, "The games' overlays"): the client's own
// Beam (firstSession.js, not exported: reached through FirstSession.prototype.markTree on a stand-in, which makes the
// player's oak's beam; its constructor is the class) with a node material that writes out its shader (the rim by the view
// normal, the fade up the column, additive, double-sided in two passes as three draws a transparent double-sided
// ShaderMaterial). Nothing here names a place or a species.

// the client's Beam class (a stand-in's markTree makes one, taken out of the scene again)
export function beamClass(scene, tile) {
  const X = Object.create(FirstSession.prototype); Object.assign(X, { scene, tile, tree: { x: 0, z: 0 }, treeBeam: null });
  X.markTree(); const B = X.treeBeam.constructor; X.treeBeam.dispose(scene); return B;
}
export function beamMaterial(src) {
  const u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = 'gpu first-session beam';
  m.side = src.side; m.forceSinglePass = src.forceSinglePass;
  const uColor = su(u.uColor, 'color'), uAmt = su(u.uAmt);
  // (the GLSL's normalMatrix is the model-view one: TSL's modelNormalMatrix is the world one, turned here by the view)
  const vUv = varying(uv(), 'vUv'), vN = varying(normalize(cameraViewMatrix.mul(vec4(modelNormalMatrix.mul(normalGeometry), 0.0)).xyz), 'vN'), vV = varying(normalize(positionView.negate()), 'vV');
  m.fragmentNode = Fn(() => {
    const rim = abs(dot(normalize(vN), normalize(vV))).toVar();
    const a = smoothstep(0.0, 0.06, vUv.y).mul(pow(float(1.0).sub(vUv.y), 1.6)).mul(float(0.25).add(rim.mul(rim).mul(0.75)));
    return vec4(uColor.mul(a).mul(uAmt), 1.0);
  })();
  return m;
}
// a Beam on the page with its node material (its colour set by the state)
export function makeBeam(Beam, scene, height, radius) {
  const b = new Beam(scene, 0xffffff, height, radius);
  b.mesh.userData.gpuSrcMaterial = b.mat; b.mesh.material = beamMaterial(b.mat); return b;
}
