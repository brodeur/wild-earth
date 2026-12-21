import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import { Fn, float, vec2, vec4, uniform, attribute, varyingProperty, positionGeometry, cameraProjectionMatrix, modelViewMatrix, max, min, clamp, exp, smoothstep, length, screenSize } from 'three/tsl';
import { clipOffset } from './flipy.js';

// scent.js's smell wisps on the WebGPU page (docs/webgpu-port.md, "The senses' overlays"): the client's own Scent (its
// query, slots, fades and the motes it writes into its Points' arrays each frame, unchanged) with its Points drawn as
// instanced quads by a node material that writes out VERT and FRAG in the same order with the same constants. WebGPU draws
// a point one pixel wide, so each mote is a quad of the GLSL's gl_PointSize (clamped 3-96 px) about the point's clip
// position, gl_PointCoord (origin top left) a varying; nothing is clipped by the centre (ANGLE on Metal draws the inside
// part of a point whose centre is off the screen: "The weather"). The quads are a child of the client's Points, which keeps
// its place, render order and visibility and is given a material that draws nothing; the Points' own onBeforeRender (the
// wisps dark when no body has updated them for a second) is called from the quads' draw. pointQuads serves sight.js's
// marks too. Nothing here names a place or a species.

export const live = o => uniform(o.value).onRenderUpdate(() => o.value);
export const NOTHING = (() => { const m = new NodeMaterial(); m.visible = false; m.name = 'gpu points (drawn as quads)'; return m; })();
const STATE = ['transparent', 'depthTest', 'depthWrite', 'blending', 'blendSrc', 'blendDst', 'blendSrcAlpha', 'blendDstAlpha', 'blendEquation', 'blendEquationAlpha', 'premultipliedAlpha', 'toneMapped'];
export const copyState = (m, src) => { for (const k of STATE) m[k] = src[k]; m.forceSinglePass = true; m.uniforms = src.uniforms; m.userData.gpuSrcMaterial = src; return m; };

// The Points as instanced quads over its own arrays: inst maps each instanced attribute's name to [the Points' attribute,
// its item size]; one instance a point of the draw range. Returns sync (before each render: the counts, and the arrays
// passed on when the client's attributes move)
export function pointQuads(points, mat, inst) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = points.geometry.attributes, links = [];
  for (const [k, [name, n]] of Object.entries(inst)) { const a = A[name], b = new THREE.InstancedBufferAttribute(a.array, n); b.setUsage(a.usage); g.setAttribute(k, b); links.push([a, b, -1]); }
  g.instanceCount = 0;
  const q = new THREE.Mesh(g, mat); q.frustumCulled = false; q.name = `gpu ${points.name || 'points'} quads`;
  points.userData.gpuSrcMaterial = points.material; points.material = NOTHING; points.add(q); points.userData.gpuQuads = q;
  q.onBeforeRender = (...a) => points.onBeforeRender(...a);   // the client's hook, where its own object no longer draws
  return () => {
    for (const L of links) if (L[0].version !== L[2]) { L[2] = L[0].version; L[1].needsUpdate = true; }
    const r = points.geometry.drawRange, all = A.position.count;
    g.instanceCount = Math.max(0, Math.min(r.start + (Number.isFinite(r.count) ? r.count : all), all) - r.start);
    q.renderOrder = points.renderOrder; q.layers.mask = points.layers.mask; q.visible = g.instanceCount > 0;
  };
}
// a quad's corner (positionGeometry.xy, -1..1) moved size / 2 drawing-buffer pixels out from the clip position, and its
// gl_PointCoord
export const quadCorner = (clip, size) => { const k = positionGeometry.xy; clip.xy.addAssign(clipOffset(k).mul(size).div(screenSize).mul(clip.w)); return vec2(float(0.5).add(float(0.5).mul(k.x)), float(0.5).sub(float(0.5).mul(k.y))); };

// ---- scent.js VERT and FRAG
export function wispMaterial(src) {
  const u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = 'gpu scent wisps';
  const vCol = varyingProperty('vec3', 'vCol'), vPc = varyingProperty('vec2', 'vPc');
  m.vertexNode = Fn(() => {
    const mv = modelViewMatrix.mul(vec4(attribute('iPos', 'vec3'), 1.0)).toVar();
    const d = max(mv.z.negate(), 0.01), px = attribute('iSize', 'float').mul(live(u.uScale)).div(d).toVar();
    vCol.assign(attribute('iCol', 'vec3').mul(live(u.uOn)).mul(min(1.0, px.div(2.0))));   // a mote under 2 px dims rather than shrinks
    const clip = cameraProjectionMatrix.mul(mv).toVar();
    vPc.assign(quadCorner(clip, clamp(px, 3.0, 96.0)));
    return clip;
  })();
  m.fragmentNode = Fn(() => {
    const r = length(vPc.sub(0.5)).mul(2.0).toVar();
    const a = exp(r.mul(r).mul(-3.5)).mul(float(1.0).sub(smoothstep(0.75, 1.0, r))).toVar();
    const mm = max(vCol.r, max(vCol.g, vCol.b));
    return vec4(vCol.mul(a), a.mul(min(1.0, mm)).mul(0.65));   // light added, and the ground under it dimmed a little
  })();
  return m;
}

// The page's wisps: the Scent's Points as quads on wispMaterial. Returns sync
export function portScent(S) {
  return pointQuads(S.points, wispMaterial(S.mat), { iPos: ['position', 3], iCol: ['aCol', 3], iSize: ['aSize', 1] });
}
