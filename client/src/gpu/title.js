import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, float, vec2, vec3, vec4, uniform, attribute, varyingProperty, positionGeometry, normalGeometry, uv, cameraPosition,
  cameraProjectionMatrix, cameraViewMatrix, modelWorldMatrix, highpModelViewMatrix, normalize, dot, max, min, abs, pow, exp, sin, clamp, mix,
  smoothstep, length, mod, select, texture, screenSize, sRGBTransferOETF,
} from 'three/tsl';
import { st } from './shared.js';
import { clientOutput } from './output.js';

// title.js's globe, stars and dots on the WebGPU page (docs/webgpu-port.md, "The start screen"): node materials that
// write out the GLSL the WebGL client compiles for them (EARTH_*, STAR_*, DOT_*), in the same order with the same
// constants, reading the client's own `{ value }` uniforms at every render call. The two point sets (gl_PointSize,
// gl_PointCoord) are drawn as instanced quads over the client's own attribute arrays, each a child of its `Points` (so
// it keeps the points' transform, visibility and order), the `Points` given a material that draws nothing.

// a uniform node over a `{ value }`, refreshed at every render call (a vector is held by reference)
export const live = o => uniform(o.value).onRenderUpdate(() => o.value);
// the client's material kept with its node material (its `uniforms` object shared, so the client's writes reach it)
export const keep = (nm, src, name) => { nm.uniforms = src.uniforms; nm.userData.gpuSrcMaterial = src; nm.name = 'gpu ' + name; return nm; };
export const additive = m => { m.transparent = true; m.depthWrite = false; m.blending = THREE.AdditiveBlending; m.forceSinglePass = true; return m; };
// GLSL's smoothstep written out, for its calls with edge0 > edge1 (WGSL leaves those undefined)
export const smoothstepF = (e0, e1, x) => { const t = clamp(x.sub(e0).div(float(e1).sub(e0)), 0.0, 1.0); return t.mul(t).mul(float(3.0).sub(t.mul(2.0))); };
// colorspace_fragment's encode (sRGBTransferOETF on the rgb, the alpha kept)
export const encode = c => vec4(sRGBTransferOETF(c.rgb), c.a);
// a GL point's gl_PointCoord on a quad corner k (-1..1): origin at the top left
const pointCoord = k => vec2(float(0.5).add(float(0.5).mul(k.x)), float(0.5).sub(float(0.5).mul(k.y)));

// ---- the earth (EARTH_VERT, EARTH_FRAG): the spirit world from space, tone mapped and encoded
export function earthMaterial(src) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src, 'title earth');
  const vN = varyingProperty('vec3', 'vN'), vUv = varyingProperty('vec2', 'vUv'), vW = varyingProperty('vec3', 'vW');
  m.vertexNode = Fn(() => {
    vUv.assign(uv()); vN.assign(normalize(modelWorldMatrix.mul(vec4(normalGeometry, 0.0)).xyz));
    const w = modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).toVar(); vW.assign(w.xyz);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();
  m.fragmentNode = Fn(() => {
    const sunDir = live(u.sunDir), exposure = live(u.exposure), fade = live(u.fade);
    const SUN_TINT = vec3(0.4, 0.66, 1.0), AMB = vec3(0.3, 0.82, 0.95);
    const n = normalize(vN).toVar(), ndl = dot(n, sunDir).toVar();
    const day = smoothstep(-0.05, 0.28, ndl).toVar();
    const c = texture(st(u.map), vUv).rgb.toVar();
    const mx = max(c.r, max(c.g, c.b)).toVar(), mn = min(c.r, min(c.g, c.b)).toVar(), ch = mx.sub(mn).toVar(), hue = float(0.0).toVar();
    If(ch.greaterThan(1e-4), () => {
      If(mx.equal(c.r), () => { hue.assign(float(60.0).mul(mod(c.g.sub(c.b).div(ch), 6.0))); })
        .ElseIf(mx.equal(c.g), () => { hue.assign(float(60.0).mul(c.b.sub(c.r).div(ch).add(2.0))); })
        .Else(() => { hue.assign(float(60.0).mul(c.r.sub(c.g).div(ch).add(4.0))); });
    });
    const off = abs(mod(hue.sub(185.0).add(180.0), 360.0).sub(180.0)).div(180.0).toVar(), sat = ch.div(max(mx, 1e-4)).toVar();
    const pull = smoothstep(0.22, 0.55, off).mul(smoothstep(0.02, 0.12, sat)).toVar();
    const l = dot(c, vec3(0.2126, 0.7152, 0.0722)).toVar();
    const albedo = mix(c, l.mul(vec3(0.86, 1.02, 1.04)), pull).toVar();
    albedo.assign(albedo.sub(0.42).mul(0.85).add(0.42));
    const col = albedo.mul(AMB.mul(0.02).add(exposure.mul(day).mul(AMB.mul(0.45).add(SUN_TINT.mul(0.55).mul(max(ndl, 0.0)))))).mul(fade);
    return clientOutput(vec4(col, 1.0));   // #include <tonemapping_fragment>, <colorspace_fragment>
  })();
  return m;
}

// ---- the stars (STAR_VERT, STAR_FRAG): each comes in at its own delay with a glint that settles
export function starMaterial(src) {
  const u = src.uniforms, m = additive(keep(new NodeMaterial(), src, 'title stars'));
  const vA = varyingProperty('float', 'vA'), vPc = varyingProperty('vec2', 'vPc');
  m.vertexNode = Fn(() => {
    const aSize = attribute('aSize', 'float'), aPhase = attribute('aPhase', 'float'), aDelay = attribute('aDelay', 'float');
    const uT = live(u.uT), uDpr = live(u.uDpr), uIn = live(u.uIn), uGlint = live(u.uGlint);
    const mv = highpModelViewMatrix.mul(vec4(attribute('iPos', 'vec3'), 1.0)).toVar();
    const clip = cameraProjectionMatrix.mul(mv).toVar();
    const s = uIn.sub(aDelay).toVar();
    const glint = select(s.greaterThan(0.0), uGlint.mul(1.6).mul(exp(s.negate().mul(3.5))), float(0.0)).toVar();
    const on = clamp(s.div(mix(0.6, 0.22, uGlint)), 0.0, 1.0);
    vA.assign(float(0.7).add(float(0.3).mul(sin(uT.mul(float(1.2).add(aPhase.mul(2.5))).add(aPhase.mul(40.0))))).mul(float(0.45).add(float(0.55).mul(min(aSize, 1.0)))).mul(on).mul(float(1.0).add(glint)));
    const size = max(1.5, aSize.mul(2.4).mul(uDpr).mul(float(1.0).add(float(0.5).mul(glint))));
    const k = positionGeometry.xy;
    clip.xy.addAssign(k.mul(size).div(screenSize).mul(clip.w));
    vPc.assign(pointCoord(k));
    return clip;
  })();
  m.fragmentNode = Fn(() => {
    const r = length(vPc.sub(0.5)).mul(2.0);
    const a = smoothstepF(1.0, 0.3, r).mul(vA).mul(live(u.uFade));
    return encode(vec4(vec3(1.0, 0.97, 0.92).mul(a), 1.0));   // #include <colorspace_fragment>
  })();
  return m;
}

// ---- the dots (DOT_VERT, DOT_FRAG): none past the horizon (the dot's own test), lifted off the ground from space
export function dotMaterial(src) {
  const u = src.uniforms, m = additive(keep(new NodeMaterial(), src, 'title dots')); m.depthTest = false;
  const vG = varyingProperty('float', 'vG'), vH = varyingProperty('float', 'vH'), vPc = varyingProperty('vec2', 'vPc');
  m.vertexNode = Fn(() => {
    const aSize = attribute('aSize', 'float'), aGlow = attribute('aGlow', 'float'), aHot = attribute('aHot', 'float');
    const uDpr = live(u.uDpr), uLift = live(u.uLift), uCenter = live(u.uCenter);
    const w = modelWorldMatrix.mul(vec4(attribute('iPos', 'vec3').mul(float(1.0).add(uLift)), 1.0)).toVar();
    vG.assign(aGlow); vH.assign(aHot);
    const mv = cameraViewMatrix.mul(w).toVar();
    const clip = cameraProjectionMatrix.mul(mv).toVar();
    const size = aSize.add(aHot.mul(5.0)).mul(uDpr).mul(min(1.6, float(3.5).div(max(0.5, mv.z.negate()))));
    const k = positionGeometry.xy;
    clip.xy.addAssign(k.mul(size).div(screenSize).mul(clip.w));
    vPc.assign(pointCoord(k));
    // past the horizon: outside the clip volume (the GLSL's gl_Position z 2, size 0)
    return select(dot(normalize(w.xyz.sub(uCenter)), cameraPosition.sub(w.xyz)).lessThan(0.0), vec4(0.0, 0.0, 2.0, 1.0), clip);
  })();
  m.fragmentNode = Fn(() => {
    const r = length(vPc.sub(0.5)).mul(2.0).toVar();
    Discard(r.greaterThan(1.0));
    const core = smoothstepF(0.55, 0.15, r), halo = pow(float(1.0).sub(r), 1.6).mul(0.5);
    const a = core.mul(1.25).add(halo).mul(live(u.uFade)).mul(float(0.8).add(float(0.6).mul(vG)).add(float(0.5).mul(vH)));
    const c = mix(vec3(1.0, 0.78, 0.5), vec3(1.0, 0.98, 0.92), vG);
    return encode(vec4(c.mul(a), 1.0));
  })();
  return m;
}

// A Points drawn as instanced quads: a child mesh over the points' own arrays (position as iPos, the rest by name; the
// same Float32Arrays, marked for upload when the client's attribute moves), the points' material swapped for one that
// draws nothing (its children still draw). Returns the sync, run before each render.
const NOTHING = (() => { const m = new NodeMaterial(); m.visible = false; m.name = 'gpu points (drawn as quads)'; return m; })();
export function pointQuads(points, mat) {
  const g = new THREE.InstancedBufferGeometry(), A = points.geometry.attributes, links = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [k, a] of Object.entries(A)) { const b = new THREE.InstancedBufferAttribute(a.array, a.itemSize); g.setAttribute(k === 'position' ? 'iPos' : k, b); links.push([a, b, a.version]); }
  g.instanceCount = A.position.count;
  const q = new THREE.Mesh(g, mat); q.frustumCulled = false; q.renderOrder = points.renderOrder; q.name = 'gpu ' + (mat.name || 'points') + ' quads';
  points.userData.gpuSrcMaterial = points.material; points.material = NOTHING; points.add(q);
  points.userData.gpuQuads = q;
  return () => { for (const L of links) if (L[0].version !== L[2]) { L[2] = L[0].version; L[1].needsUpdate = true; } };
}

// The port of TitleScreen T's own objects (made in its constructor): the globe, the stars and the dots. Returns the
// sync to run before each render.
export function portTitle(T) {
  T.globe.material = earthMaterial(T.globe.material);
  const syncs = [pointQuads(T.stars, starMaterial(T.stars.material)), pointQuads(T.dots, dotMaterial(T.dots.material))];
  return () => { for (const f of syncs) f(); };
}
