import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, float, vec2, vec3, vec4, uniform, attribute, varyingProperty, positionGeometry, cameraProjectionMatrix, cameraViewMatrix,
  abs, max, clamp, mix, smoothstep, step, sin, cos, mod, length, dot,
} from 'three/tsl';
import { Precip } from '../weather.js';
import { clientOutput } from './output.js';

// weather.js's rain and snow on the WebGPU page (docs/webgpu-port.md, "The weather"): the client's own Precip (its seeds,
// its CPU update and its `{ value }` uniforms, unchanged) with its Points drawn as instanced quads by a node material that
// writes out PRECIP_VERT and PRECIP_FRAG in the same order with the same constants. WebGPU draws a point one pixel wide,
// so each drop is a quad of the GLSL's gl_PointSize about the point's centre (mid), and gl_PointCoord's q (the pixel's
// offset from the centre, y up) is a varying: the corner times the half size. A point whose centre is off the screen:
// the GL ES rule would drop it whole, but the game's renderer (ANGLE on Metal) draws its inside part, as a quad does
// (measured: with such drops put outside the clip volume the fallback missed 2 % of the rain's pixels along the frame's
// edges, signed -0.3 levels over the touched pixels; drawn, it matches to 3 levels at most). So nothing is clipped
// by the centre; the near and far planes clip the quad as they clip the point (every corner has the centre's z and w).
// Precip's constructor reads gl.ALIASED_POINT_SIZE_RANGE from renderer.getContext() (the module's one raw GL call); on
// WebGPU the page gives it a stand-in with ANGLE/Metal's range on this machine, (1, 511), so uMaxPt is the game's 256
// (and the held frame carries the game's value anyway). Nothing here names a place or a species.

const live = o => uniform(o.value).onRenderUpdate(() => o.value);
export const GL_POINT_RANGE = [1, 511];   // ALIASED_POINT_SIZE_RANGE of ANGLE on Metal here (the game's renderer)
const NOTHING = (() => { const m = new NodeMaterial(); m.visible = false; m.name = 'gpu precip points (drawn as quads)'; return m; })();
const OUTSIDE = vec4(2.0, 2.0, 2.0, 1.0);

// ---- PRECIP_VERT and PRECIP_FRAG
export function precipMaterial(src) {
  const u = src.uniforms, m = new NodeMaterial();
  m.name = 'gpu precip'; m.uniforms = src.uniforms; m.userData.gpuSrcMaterial = src;
  m.transparent = true; m.depthWrite = false; m.blending = THREE.NormalBlending; m.side = THREE.DoubleSide; m.forceSinglePass = true;
  const vSeg = varyingProperty('vec4', 'vSeg'), vW = varyingProperty('float', 'vW'), vA = varyingProperty('float', 'vA'), vQ = varyingProperty('vec2', 'vQ');
  const uSnow = live(u.uSnow);
  m.vertexNode = Fn(() => {
    const aSeed = attribute('iSeed', 'vec4');
    const uCam = live(u.uCam), uBox = live(u.uBox), uTime = live(u.uTime), uVel = live(u.uVel), uStreak = live(u.uStreak), uCloudY = live(u.uCloudY);
    const uRes = live(u.uRes), uPx = live(u.uPx), uSize = live(u.uSize), uMaxPt = live(u.uMaxPt);
    const sp = float(0.8).add(float(0.4).mul(aSeed.w)).toVar(), ph = aSeed.w.mul(6.2832).toVar();
    const rel = mod(aSeed.xyz.mul(2.0).sub(1.0).mul(uBox).add(uVel.mul(sp).mul(uTime)).sub(uCam).add(uBox), uBox.mul(2.0)).sub(uBox).toVar();
    const w = uCam.add(rel).add(uSnow.mul(vec3(sin(uTime.mul(float(0.6).add(aSeed.w)).add(ph)), 0.0, cos(uTime.mul(float(0.45).add(aSeed.x)).add(ph.mul(1.3))))).mul(0.35)).toVar();
    const tl = w.sub(uVel.mul(sp).mul(uStreak)).toVar();
    const e = abs(rel).div(uBox).toVar();
    const a = float(1.0).sub(smoothstep(0.7, 1.0, max(e.x, e.z))).mul(float(1.0).sub(smoothstep(0.8, 1.0, e.y))).mul(step(w.y, uCloudY)).mul(smoothstep(0.4, 1.2, length(rel))).toVar();
    const PV = cameraProjectionMatrix.mul(cameraViewMatrix);
    const ca = PV.mul(vec4(w, 1.0)).toVar(), cb = PV.mul(vec4(tl, 1.0)).toVar();
    const out = OUTSIDE.toVar();
    If(a.greaterThan(0.0).and(ca.w.greaterThanEqual(0.3)).and(cb.w.greaterThanEqual(0.3)), () => {
      const sa = ca.xy.div(ca.w).mul(uRes).mul(0.5).toVar(), sb = cb.xy.div(cb.w).mul(uRes).mul(0.5).toVar();
      const raw = uSize.mul(uPx).div(ca.w).toVar(), wd = clamp(raw, 0.8, 7.0).toVar();
      const d = sb.sub(sa).toVar(), L = length(d).toVar(), maxL = uMaxPt.sub(wd.mul(2.0)).sub(4.0).toVar();
      If(L.greaterThan(maxL), () => { sb.assign(sa.add(d.mul(maxL.div(L)))); });
      const mid = sa.add(sb).mul(0.5).toVar();
      const size = length(sb.sub(sa)).add(wd.mul(2.0)).add(3.0).toVar();
      vSeg.assign(vec4(sa.sub(mid), sb.sub(mid))); vW.assign(wd.mul(0.5));
      vA.assign(a.mul(clamp(raw.div(0.8), 0.25, 1.0)));
      const k = positionGeometry.xy;
      vQ.assign(k.mul(size.mul(0.5)));   // (gl_PointCoord - 0.5) * vec2(1, -1) * (2 * vHalf) at this corner
      // gl_Position = vec4(mid / (uRes * 0.5) * ca.w, ca.z, ca.w), the corner size / 2 px out
      out.assign(vec4(mid.div(uRes.mul(0.5)).add(k.mul(size).div(uRes)).mul(ca.w), ca.z, ca.w));
    });
    return out;
  })();
  m.fragmentNode = Fn(() => {
    const q = vQ, a = vSeg.xy, ab = vSeg.zw.sub(vSeg.xy).toVar();
    const t = clamp(dot(q.sub(a), ab).div(max(dot(ab, ab), 1e-4)), 0.0, 1.0).toVar(), dd = length(q.sub(a).sub(ab.mul(t)));
    const cov = float(1.0).sub(smoothstep(vW.mul(0.4), vW.add(0.8), dd));
    const alpha = cov.mul(vA).mul(live(u.uOpacity)).mul(mix(float(1.0).sub(t.mul(0.5)), 1.0, uSnow)).toVar();
    Discard(alpha.lessThan(0.004));
    return clientOutput(vec4(live(u.uColor), alpha));   // #include <tonemapping_fragment>, <colorspace_fragment>
  })();
  return m;
}

// The Points as instanced quads: a child mesh over the points' own seed array (as iSeed), one instance a drawn drop (the
// draw range's count, which Precip.update sets from the rate), the points' material swapped for one that draws nothing
export function precipQuads(points) {
  const src = points.material, mat = precipMaterial(src), A = points.geometry.attributes.aSeed;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new THREE.InstancedBufferAttribute(A.array, 4); g.setAttribute('iSeed', seed);
  g.instanceCount = 0;
  const q = new THREE.Mesh(g, mat); q.frustumCulled = false; q.renderOrder = points.renderOrder; q.name = 'gpu precip quads';
  points.userData.gpuSrcMaterial = src; points.material = NOTHING; points.add(q); points.userData.gpuQuads = q;
  let ver = A.version;
  return () => {
    if (A.version !== ver) { ver = A.version; seed.needsUpdate = true; }
    const n = points.geometry.drawRange.count; g.instanceCount = Number.isFinite(n) ? Math.min(n, A.count) : A.count; q.visible = g.instanceCount > 0;
  };
}

// The page's Precip: the client's own class on the page's scene and camera, its constructor's renderer a stand-in for
// the two things it reads (the GL point-size range and the drawing buffer's size). Returns { precip, sync }.
export function portWeather({ renderer, scene, camera }) {
  const gl = renderer.backend.gl;
  const ctx = gl || { ALIASED_POINT_SIZE_RANGE: 0x846D, getParameter: () => new Float32Array(GL_POINT_RANGE) };
  const stand = { getContext: () => ctx, getDrawingBufferSize: v => renderer.getDrawingBufferSize(v) };
  const precip = new Precip(scene, stand, camera);
  return { precip, sync: precipQuads(precip.points) };
}
