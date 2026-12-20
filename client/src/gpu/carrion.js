import { NodeMaterial } from 'three/webgpu';
import { Fn, float, vec3, vec4, attribute, varyingProperty, positionGeometry, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, normalize, max, mix, cos, sin, dot, smoothstep, distance, select } from 'three/tsl';
import { uniforms as atmo } from '../atmosphere.js';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { keepState, poolLight } from './forage.js';

// carrion.js on the WebGPU page (docs/webgpu-port.md, "The senses' overlays"): the client's own Carrion (its records,
// stages and the halos and bones it places, unchanged) with its two ShaderMaterials written out as node materials in the
// same order with the same constants, tone mapped and encoded as the GLSL's includes do. The halo is forage.js's pool
// of light, turned to face the eye and lifted from 60 to 300 m off (the camera's right and up read from the view matrix's
// rows, as the GLSL's viewMatrix[i][0], [i][1]); the bones a box geometry turned by the record's yaw, lit as the Lambert
// ground is, faded by its alpha. The carcass itself (its stages on the dead body) is the animals' material. Nothing here
// names a place or a species.

const OUTSIDE = vec4(0.0, 0.0, 2.0, 1.0);

export function carrionHaloMaterial(src) {
  const u = src.uniforms, m = keepState(new NodeMaterial(), src); m.name = 'gpu carrion halos';
  const vQ = varyingProperty('vec2', 'vQ'), vA = varyingProperty('float', 'vA');
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), iGain = attribute('iGain', 'float');
    vA.assign(iGain); vQ.assign(positionGeometry.xy);
    const bb = smoothstep(60.0, 300.0, distance(cameraPosition, iPos.xyz));
    const V = cameraViewMatrix, right = vec3(V.element(0).x, V.element(1).x, V.element(2).x), up = vec3(V.element(0).y, V.element(1).y, V.element(2).y);
    const flat = vec3(positionGeometry.x, 0.0, positionGeometry.y), face = right.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).add(vec3(0.0, 0.35, 0.0));
    const p = iPos.xyz.add(mix(flat, face, bb).mul(iPos.w));
    return select(iGain.lessThan(0.01), OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0)));
  })();
  m.fragmentNode = poolLight(u, vQ, vA);
  return m;
}

export function bonesMaterial(src) {
  const m = keepState(new NodeMaterial(), src); m.name = 'gpu carrion bones';
  const vN = varyingProperty('vec3', 'vN'), vFade = varyingProperty('float', 'vFade');
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), iRot = attribute('iRot', 'vec2');
    const c = cos(iRot.x).toVar(), s = sin(iRot.x).toVar();
    // mat3 R = mat3(c, 0, -s, 0, 1, 0, s, 0, c) (by columns): R * v = (c v.x + s v.z, v.y, -s v.x + c v.z)
    const rot = v => vec3(c.mul(v.x).add(s.mul(v.z)), v.y, s.negate().mul(v.x).add(c.mul(v.z)));
    const p = iPos.xyz.add(rot(positionGeometry.mul(iPos.w)));
    vN.assign(rot(attribute('normal', 'vec3'))); vFade.assign(iRot.y);
    return select(iRot.y.lessThan(0.01), OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0)));
  })();
  m.fragmentNode = Fn(() => {
    const n = normalize(vN).toVar();
    const lit = max(dot(n, su(atmo.sunDir)), 0.0);
    const col = vec3(0.55, 0.52, 0.45).mul(su(atmo.sunLight).mul(lit).mul(0.6).add(su(atmo.ambientSky).mul(float(0.5).add(n.y.mul(0.3))))).mul(0.3183099);   // a bleached bone, lit as the Lambert ground is (1/pi)
    return clientOutput(vec4(col, vFade));
  })();
  return m;
}

// The page's carrion: the halos and the bones on their node materials. Returns sync (nothing to do: the client's
// instanced arrays draw as they are)
export function portCarrion(C) {
  C.halos.material = carrionHaloMaterial(C.haloMat); C.halos.userData.gpuSrcMaterial = C.haloMat;
  C.bones.material = bonesMaterial(C.bonesMat); C.bones.userData.gpuSrcMaterial = C.bonesMat;
  return () => {};
}
