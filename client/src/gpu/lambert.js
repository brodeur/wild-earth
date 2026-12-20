import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, float, vec4, select, saturate, dot, normalize, normalView, positionWorld, cameraPosition, frontFacing, diffuseColor } from 'three/tsl';
import { uniforms as atmo } from '../atmosphere.js';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { treeLights } from './vegetation.js';
import { RECIPROCAL_PI, hemi, worldNormal } from './animals.js';

// atmosphere.js patchLambert as a node material (docs/webgpu-port.md, "Module 10, part 8"): a MeshLambertMaterial with the
// scene's sun (one directional light) and hemisphere light, the sun term under the cloud's and the cascades' shadow, the
// whole under the haze (atmosphereApply), fog off. The material's own colour, map, vertex colours, side, opacity and alpha
// hash are three's (diffuseColor, setupDiffuseColor: the hash's threshold is three's node one, not the GLSL's, so a
// dissolve's grain differs; at opacity 1 nothing is discarded on either). The position and normal are three's own
// (instancing and skinning by the node material), so one material serves the player's raven (skinned) and an instanced
// mesh (closeLife.js's).
// lambertNodeMaterial(src): the node material for a patched MeshLambertMaterial src (raven.js setFlyOpacity then sets the
// node material's opacity, as it finds it on the mesh).
export function lambertNodeMaterial(src) {
  const m = new MeshBasicNodeMaterial(); m.name = `gpu lambert ${src.name || ''}`;
  for (const k of ['side', 'map', 'vertexColors', 'alphaHash', 'opacity', 'transparent', 'flatShading', 'alphaTest']) m[k] = src[k];
  m.color.copy(src.color); m.fog = false; m.userData.lambertSrc = src;
  const two = src.side === THREE.DoubleSide;
  m.outputNode = clientOutput(Fn(() => {
    const N = (two ? normalize(normalView).mul(select(frontFacing, float(1.0), float(-1.0))) : normalize(normalView)).toVar();
    const wp = positionWorld.toVar();
    const brdf = diffuseColor.rgb.mul(RECIPROCAL_PI).toVar();
    const direct = su(atmo.sunLight).mul(saturate(dot(N, su(treeLights.sunView)))).mul(brdf).toVar();
    direct.mulAssign(cloudOnly(wp).mul(csmShadow(null, wp, worldNormal(N), 1.5, 1.5, 1.0)));
    return vec4(atmosphereApply(direct.add(hemi(N).mul(brdf)), wp, cameraPosition), diffuseColor.a);
  })());
  return m;
}
// every patched Lambert mesh under root onto its node material (the source kept as userData.gpuSrcMaterial); returns the made
export function portLambert(root) {
  const made = [];
  root.traverse(o => {
    if (!o.isMesh || o.material?.isNodeMaterial || !o.material?.isMeshLambertMaterial) return;
    o.userData.gpuSrcMaterial = o.material; o.material = lambertNodeMaterial(o.material); made.push(o.material);
  });
  return made;
}
