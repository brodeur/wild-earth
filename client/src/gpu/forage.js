import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import { Fn, float, vec3, vec4, attribute, varyingProperty, positionGeometry, cameraProjectionMatrix, cameraViewMatrix, max, pow, clamp, exp, dot, smoothstep, length, distance, select } from 'three/tsl';
import { uniforms as atmo } from '../atmosphere.js';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { live } from './scent.js';

// forage.js's halos on the WebGPU page (docs/webgpu-port.md, "The senses' overlays"): the client's own Forage (its food
// plants, gains and the pools of light it places under each near 3D food shrub, unchanged) with its halos' ShaderMaterial
// written out as a node material in the same order with the same constants, tone mapped and encoded as the GLSL's
// includes do (gpu/output.js). The glow it writes into the herbs' and the shrub field's uniforms is drawn by their own
// ports (gpu/forbs.js, gpu/shrubfield.js). The atmosphere's two lights are the shared objects (gpu/shared.js su).
// poolLight serves carrion.js's halos, the same pool. Nothing here names a place or a species.

const OUTSIDE = vec4(0.0, 0.0, 2.0, 1.0);
const STATE = ['transparent', 'depthTest', 'depthWrite', 'blending', 'side', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits'];
export const keepState = (m, src) => { for (const k of STATE) m[k] = src[k]; m.forceSinglePass = true; m.uniforms = src.uniforms; m.userData.gpuSrcMaterial = src; return m; };

// FRAG of both (forage.js and carrion.js): the soft disc, its light kept against the hour's
export const poolLight = (u, vQ, vA) => Fn(() => {
  const r = length(vQ).toVar();
  const a = exp(r.mul(r).mul(-2.6)).mul(float(1.0).sub(smoothstep(0.75, 1.0, r))).mul(vA).toVar();
  const ref = dot(su(atmo.sunLight).mul(0.5).add(su(atmo.ambientSky).mul(1.5)), vec3(0.3333)).mul(0.3183099);
  return clientOutput(vec4(live(u.glowCol).mul(a).mul(ref).mul(0.3), a));   // #include <tonemapping_fragment>, <colorspace_fragment>
})();

export function haloMaterial(src) {
  const u = src.uniforms, m = keepState(new NodeMaterial(), src); m.name = 'gpu forage halos';
  const vQ = varyingProperty('vec2', 'vQ'), vA = varyingProperty('float', 'vA');
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), glow = live(u.glow);
    const d = distance(iPos.xz, glow.xy).toVar();
    const a = glow.w.mul(pow(clamp(float(1.0).sub(d.div(max(glow.z, 0.01))), 0.0, 1.0), 1.2)).mul(float(1.0).add(float(0.8).mul(float(1.0).sub(smoothstep(0.0, glow.z.mul(0.15), d))))).toVar();
    vA.assign(a); vQ.assign(positionGeometry.xy);
    const p = iPos.xyz.add(vec3(positionGeometry.x, 0.0, positionGeometry.y).mul(iPos.w));
    return select(a.lessThan(0.01), OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0)));
  })();
  m.fragmentNode = poolLight(u, vQ, vA);
  return m;
}

// The page's halos on haloMaterial. Returns sync (nothing to do: the client's instanced arrays draw as they are)
export function portForage(F) {
  F.halos.material = haloMaterial(F.mat); F.halos.userData.gpuSrcMaterial = F.mat;
  return () => {};
}
