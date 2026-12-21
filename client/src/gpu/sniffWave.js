import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import {
  Fn, Discard, float, vec4, uniform, attribute, varyingProperty, positionGeometry, cameraPosition, cameraProjectionMatrix, cameraViewMatrix,
  normalize, max, min, mix, pow, exp, sin, smoothstep, length, distance, select, sRGBTransferOETF,
} from 'three/tsl';
import { live, copyState, NOTHING } from './scent.js';

// sniffWave.js's shockwave on the WebGPU page (docs/webgpu-port.md, "The senses' overlays"): the client's own SniffWave
// (its fire(), its pulses' arrays and its ring's positions, unchanged). The pulses are already instanced quads: their
// ShaderMaterial written out as a node material in the same order with the same constants (spirit.js's soul: the core and
// the faint bubble, pushed toward the eye, growing with the eye's distance). The ring is a LineLoop, which WebGPU does not
// draw (three r186.1 refuses it), so a child Line over the loop's points and the first again draws it, the loop keeping
// its place and visibility; its LineBasicMaterial (additive, not tone mapped, sRGB encoded as three's colorspace chunk
// does) is written out too, since three's own conversion would end in the page's linear output.

const OUTSIDE = vec4(2.0, 2.0, 2.0, 1.0);

export function pulseMaterial(src) {
  const u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = 'gpu sniff pulses';
  const vUv = varyingProperty('vec2', 'vUv'), vI = varyingProperty('float', 'vI'), vColor = varyingProperty('vec3', 'vColor');
  const uBubble = live(u.uBubble);
  m.vertexNode = Fn(() => {
    const aPos = attribute('aPos', 'vec3'), aCol = attribute('aCol', 'vec4'), aSz = attribute('aSz', 'vec2');
    const uq = live(u.uTime).sub(aSz.y).div(live(u.uFlash)).toVar();
    const I = select(uq.greaterThan(0.0).and(uq.lessThan(1.0)), aCol.a.mul(sin(uq.mul(3.14159))), float(0.0)).toVar();   // up and down once as the ring passes
    vI.assign(I); vColor.assign(aCol.rgb);
    const dc = distance(aPos, cameraPosition).toVar();
    const mv = cameraViewMatrix.mul(vec4(aPos, 1.0)).toVar();
    mv.xyz.addAssign(normalize(mv.xyz.negate()).mul(min(1.8, dc.mul(0.4))));   // toward the eye (spirit.js's soul)
    mv.xy.addAssign(positionGeometry.xy.mul(uBubble).mul(aSz.x).mul(mix(0.6, 4.0, smoothstep(6.0, 200.0, dc))));
    vUv.assign(positionGeometry.xy);
    return select(I.greaterThan(0.002), cameraProjectionMatrix.mul(mv), OUTSIDE);
  })();
  m.fragmentNode = Fn(() => {
    const r = length(vUv).toVar(), rc = r.mul(uBubble).toVar();
    const core = pow(max(0.0, float(1.0).sub(rc)), 1.8).mul(0.9).add(float(0.5).mul(exp(rc.mul(rc).mul(-22.0))));
    const bubble = live(u.uBubbleA).mul(exp(r.mul(r).mul(-3.0))).mul(float(1.0).sub(smoothstep(0.8, 1.0, r)));
    const a = core.add(bubble).mul(vI).toVar();
    Discard(a.lessThan(0.003));
    return vec4(vColor.mul(a), 1.0);
  })();
  return m;
}

// LineBasicMaterial as the WebGL client compiles it here: vec4(diffuse, opacity), no tone map, the sRGB encode
export function ringMaterial(src) {
  const m = new NodeMaterial(); m.name = 'gpu sniff ring'; m.userData.gpuSrcMaterial = src;
  for (const k of ['transparent', 'depthTest', 'depthWrite', 'blending', 'toneMapped', 'side']) m[k] = src[k];
  m.forceSinglePass = true;
  const col = uniform(src.color), op = uniform(src.opacity).onRenderUpdate(() => src.opacity);   // (the colour by reference; the opacity read at each render: update fades it)
  m.fragmentNode = vec4(sRGBTransferOETF(col), op);
  return m;
}

// The page's wave: the pulses on pulseMaterial, the ring drawn as a closed Line. Returns sync
export function portSniff(W) {
  W.mesh.material = pulseMaterial(W.mat); W.mesh.userData.gpuSrcMaterial = W.mat;
  const loop = W.ring, A = loop.geometry.attributes.position, n = A.count;
  const arr = new Float32Array((n + 1) * 3), lg = new THREE.BufferGeometry(), la = new THREE.BufferAttribute(arr, 3).setUsage(THREE.DynamicDrawUsage);
  lg.setAttribute('position', la);
  const line = new THREE.Line(lg, ringMaterial(W.ringMat)); line.frustumCulled = false; line.name = 'gpu sniff ring line';
  loop.userData.gpuSrcMaterial = W.ringMat; loop.material = NOTHING; loop.add(line); loop.userData.gpuLine = line;
  loop.layers.disableAll();   // (the loop itself is never drawn: r186.1 logs an error for each LineLoop it meets; its child line keeps its own layer)
  let ver = -1;
  return () => {
    if (A.version !== ver) { ver = A.version; arr.set(A.array.subarray(0, n * 3)); arr.set(A.array.subarray(0, 3), n * 3); la.needsUpdate = true; }
    line.renderOrder = loop.renderOrder;
  };
}
