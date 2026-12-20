import { NodeMaterial } from 'three/webgpu';
import { Fn, Discard, float, vec4, uv, varyingProperty, positionGeometry, cameraProjectionMatrix, modelViewMatrix, exp, pow, sin, smoothstep, length } from 'three/tsl';
import { live, copyState } from './scent.js';

// quarry.js's ring on the WebGPU page (docs/webgpu-port.md, "The senses' overlays"): the client's own Quarry (its
// selection, the ring's place on the ground's slope, size, colour and pulse, unchanged) with the ring's ShaderMaterial
// written out as a node material in the same order with the same constants: additive, no depth test, written raw (no
// tone map, no encode), as the GLSL's gl_FragColor. Nothing here names a place or a species.

export function ringMaterial(src) {
  const u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = 'gpu quarry ring';
  const vUv = varyingProperty('vec2', 'vUv');
  m.vertexNode = Fn(() => { vUv.assign(uv().mul(2.0).sub(1.0)); return cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionGeometry, 1.0)); })();
  m.fragmentNode = Fn(() => {
    const r = length(vUv).toVar(), band = smoothstep(0.62, 0.78, r).mul(float(1.0).sub(smoothstep(0.86, 1.0, r)));
    const glow = exp(pow(r.sub(0.8).mul(7.0), 2.0).negate()).mul(0.6).add(float(1.0).sub(smoothstep(0.0, 0.8, r)).mul(0.08));
    const pulse = float(0.75).add(float(0.25).mul(sin(live(u.uT).mul(6.2832))));
    const a = band.add(glow).mul(live(u.uK)).mul(pulse).toVar();
    Discard(a.lessThan(0.004));
    return vec4(live(u.uCol).mul(a), 1.0);
  })();
  return m;
}

// The page's ring on ringMaterial. Returns sync (nothing to do: the client places the mesh)
export function portQuarry(Q) {
  const src = Q.ring.material; Q.ring.material = ringMaterial(src); Q.ring.userData.gpuSrcMaterial = src;
  return () => {};
}
