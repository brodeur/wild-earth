import * as THREE from 'three';
import { NodeMaterial, MeshBasicNodeMaterial, SpriteNodeMaterial } from 'three/webgpu';
import { Fn, If, Discard, float, vec3, vec4, mat4, attribute, varying, positionGeometry, cameraPosition, cameraViewMatrix, cameraProjectionMatrix,
  modelWorldMatrix, positionLocal, texture, uv, select, max, min, mix, exp, pow, length, distance, normalize, smoothstep, diffuseColor, sRGBTransferOETF } from 'three/tsl';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { copyState } from './scent.js';
import { instanceColumns, syncInstances, updateTreeLights } from './vegetation.js';
import { OUTSIDE } from './animals.js';
import { plainLambert } from './dig.js';

// The acorn game on the WebGPU page (docs/webgpu-port.md, "The games' overlays"): the client's own AcornGame (acorns.js: its
// world, live set, instances, labels and marks) with node materials that write out its GLSL:
// - the acorns, the stash rings and the carried acorns' glows (glowMaterial: camera-facing quads sized and dimmed by the
//   distance, read from the instance matrix's columns: gpu/vegetation.js instanceColumns), RING or not;
// - the acorns and the carried acorns (MeshLambertMaterial with vertex colours, lit by the scene's sun and sky: on the page
//   by the atmosphere's uniforms). The acorns' onBeforeCompile patch (a nut shrunk near the eye: nutK) is the identity at
//   every value the client sets (NUT_NEAR.k is 1 for every body since 2026-10-27, so transformed *= 1 and the settle is
//   0), so they draw on the same plain Lambert;
// - the stash holes (a MeshBasicMaterial, tone mapped and encoded: clientOutput), the dug marks (markMaterial);
// - the labels, the full stashes' markers and the granaries' tags (Sprites on sRGB canvases, toneMapped false: on the page
//   a SpriteNodeMaterial over the same texture, its colour encoded as the WebGL client's output is). They are made by the
//   client's own label, marker and granaryLabel when the game needs them, so each is given its node material at the first
//   render after (sync).
// Nothing here names a place or a species.

// GLSL's smoothstep(e0, e1, x) as its formula (WGSL leaves e0 > e1 undefined)
const hermite = (e0, e1, x) => { const t = x.sub(e0).div(float(e1).sub(e0)).clamp(0.0, 1.0); return t.mul(t).mul(float(3.0).sub(t.mul(2.0))); };

// ---- acorns.js glowMaterial, on one InstancedMesh (its matrices read as columns; three's own instancing off)
export function glowNodeMaterial(mesh, ring) {
  const src = mesh.material, u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = `gpu acorn glow${ring ? ' ring' : ''}`;
  m.setupPosition = () => positionLocal;
  const I = instanceColumns(mesh.instanceMatrix), full = attribute('aFull', 'float');
  const uNear = su(u.uNear), uFar = su(u.uFar), uSizeNear = su(u.uSizeNear), uSizeFar = su(u.uSizeFar), uVisible = su(u.uVisible), uColor = su(u.uColor, 'color');
  const c = modelWorldMatrix.mul(mat4(I[0], I[1], I[2], I[3])).mul(vec4(0.0, 0.0, 0.0, 1.0));
  const d = distance(c.xyz, cameraPosition), t = smoothstep(uNear, uFar, d);
  const vI = varying(float(1.0).sub(t).mul(uVisible).mul(float(1.0).sub(full)), 'vI'), vUv = varying(positionGeometry.xy, 'vUv');
  m.vertexNode = Fn(() => {
    const mv = cameraViewMatrix.mul(c).toVar();
    mv.xyz.addAssign(normalize(mv.xyz.negate()).mul(min(0.6, d.mul(0.3))));   // nudge toward the eye so ground and bark do not clip it
    mv.xy.addAssign(positionGeometry.xy.mul(mix(uSizeNear, uSizeFar, t)));
    return select(vI.greaterThan(0.001), cameraProjectionMatrix.mul(mv), OUTSIDE);
  })();
  m.fragmentNode = Fn(() => {
    const r = length(vUv).toVar();
    const a = (ring
      ? (() => { const q = r.sub(0.55).div(0.16); return exp(q.mul(q).negate()).add(float(0.2).mul(float(1.0).sub(smoothstep(0.0, 1.0, r)))); })()   // (pow(q, 2.0) as q * q: a negative q)
      : pow(max(0.0, float(1.0).sub(r)), 1.6).mul(0.95).add(exp(r.mul(r).mul(-30.0)).mul(0.35))).toVar();
    a.mulAssign(vI.mul(hermite(1.0, 0.85, r)));
    If(a.lessThan(0.003), () => { Discard(); });
    return vec4(uColor, a);
  })();
  return m;
}
// ---- acorns.js markMaterial (three's instancing: the default position)
export function markNodeMaterial(src) {
  const m = copyState(new NodeMaterial(), src); m.name = 'gpu acorn marks';
  for (const k of ['polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits']) m[k] = src[k];
  const vP = varying(positionGeometry.xz, 'vP'), vF = varying(attribute('aFade', 'float'), 'vF');
  m.fragmentNode = Fn(() => {
    const r = length(vP).toVar(), a = float(1.0).sub(smoothstep(0.55, 1.0, r)).mul(vF).mul(0.85).toVar();
    If(a.lessThan(0.01), () => { Discard(); });
    return vec4(mix(vec3(0.075, 0.05, 0.03), vec3(0.2, 0.15, 0.1), smoothstep(0.2, 0.8, r)), a);   // dark fresh soil, paler at the rim
  })();
  return m;
}
// ---- a MeshBasicMaterial (the stash holes): its colour, tone mapped and encoded as the WebGL client's output
export function basicNodeMaterial(src) {
  const m = new MeshBasicNodeMaterial(); m.name = `gpu basic ${src.name || ''}`;
  for (const k of ['side', 'transparent', 'opacity', 'depthTest', 'depthWrite', 'vertexColors']) m[k] = src[k];
  m.color.copy(src.color); m.fog = false; m.userData.gpuSrcMaterial = src;
  m.outputNode = src.toneMapped === false ? vec4(sRGBTransferOETF(diffuseColor.rgb), diffuseColor.a) : clientOutput(diffuseColor);
  return m;
}
// ---- a SpriteMaterial on a canvas: three's sprite (its own position node), the map's colour encoded
export function spriteNodeMaterial(src) {
  const m = new SpriteNodeMaterial(); m.name = 'gpu sprite';
  for (const k of ['transparent', 'depthTest', 'depthWrite', 'sizeAttenuation', 'opacity', 'blending', 'premultipliedAlpha', 'alphaTest']) m[k] = src[k];
  m.color.copy(src.color); m.map = src.map; m.fog = false; m.userData.gpuSrcMaterial = src;
  const c = texture(src.map, uv()).mul(vec4(su({ value: src.color }, 'color'), src.opacity));
  m.outputNode = src.toneMapped === false ? vec4(sRGBTransferOETF(c.rgb), c.a) : clientOutput(c);
  return m;
}

// The page's acorn game: node materials onto the client's AcornGame A. Returns { sync (before each render) }
export function portAcorns(A, camera) {
  const swap = (o, m) => { o.userData.gpuSrcMaterial = o.material; o.material = m; };
  swap(A.nuts, plainLambert(A.nuts.material)); swap(A.carriedNuts, plainLambert(A.carriedNuts.material));
  swap(A.acornGlow, glowNodeMaterial(A.acornGlow, false)); swap(A.ringGlow, glowNodeMaterial(A.ringGlow, true)); swap(A.carriedGlow, glowNodeMaterial(A.carriedGlow, false));
  swap(A.holes, basicNodeMaterial(A.holes.material)); swap(A.marks, markNodeMaterial(A.marks.material));
  return {
    sync: () => {
      for (const o of A.food.children) if (o.isSprite && !o.material.isNodeMaterial) swap(o, spriteNodeMaterial(o.material));
      syncInstances(); camera.updateMatrixWorld(); updateTreeLights(camera);
    },
  };
}
