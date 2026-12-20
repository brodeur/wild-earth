import { NodeMaterial } from 'three/webgpu';
import { Fn, Discard, float, vec3, vec4, attribute, varyingProperty, cameraProjectionMatrix, modelViewMatrix, clamp, length } from 'three/tsl';
import { live, copyState, pointQuads, quadCorner as quadCornerOf } from './scent.js';
import { columnMaterial } from './spirit.js';

// sight.js's far marks and spikes on the WebGPU page (docs/webgpu-port.md, "The senses' overlays"): the client's own
// Sight (its line-of-sight tests, holds and the marks and columns it writes each frame, unchanged). The marks are Points:
// drawn as instanced quads (gpu/scent.js pointQuads) of the GLSL's gl_PointSize (uPx * uView * aSize, unclamped) by a node
// material that writes out the marks' shader in the same order with the same constants. Its two smoothsteps run from the
// high edge to the low (smoothstep(1.0, uHaloIn, r), smoothstep(uCoreR, 0.0, r)), which GLSL computes by its formula and
// WGSL leaves undefined, so they are written out as that formula. The spikes are the spirit's soul columns (spirit.js
// soulColumnMaterial), drawn by the spirit's port (gpu/spirit.js columnMaterial). The highlighted bodies (the herd
// silhouette's opposite, an InstancedMesh a species on the animals' skinned body) are not drawn here: they wait on the
// animals' port. Nothing here names a place or a species.

// GLSL's smoothstep(e0, e1, x) by its formula, for e0 > e1 too
const hermite = (e0, e1, x) => { const t = clamp(x.sub(e0).div(e1.sub(e0)), 0.0, 1.0).toVar(); return t.mul(t).mul(float(3.0).sub(t.mul(2.0))); };

export function markMaterial(src) {
  const u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = 'gpu sight marks';
  const vCol = varyingProperty('vec4', 'vCol'), vPc = varyingProperty('vec2', 'vPc');
  m.vertexNode = Fn(() => {
    vCol.assign(attribute('iCol', 'vec4'));
    const clip = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(attribute('iPos', 'vec3'), 1.0)).toVar();
    vPc.assign(quadCornerOf(clip, live(u.uPx).mul(live(u.uView)).mul(attribute('iSize', 'float'))));
    return clip;
  })();
  m.fragmentNode = Fn(() => {
    const r = length(vPc.mul(2.0).sub(1.0)).toVar();
    const halo = hermite(float(1.0), live(u.uHaloIn), r).mul(live(u.uHaloA)), core = hermite(live(u.uCoreR), float(0.0), r).mul(live(u.uCoreA)).toVar();
    const a = halo.add(core).toVar();
    Discard(a.lessThan(0.01));
    return vec4(vCol.rgb.add(vec3(0.35).mul(core)).mul(a).mul(vCol.a), 1.0);
  })();
  return m;
}

// The page's marks and spikes. Returns sync
export function portSight(S) {
  const sync = pointQuads(S.marks.points, markMaterial(S.marks.points.material), { iPos: ['position', 3], iCol: ['aCol', 4], iSize: ['aSize', 1] });
  S.spikes.material = columnMaterial(S.spikeMat); S.spikes.userData.gpuSrcMaterial = S.spikeMat;
  return sync;
}
