import * as THREE from 'three';
import { NodeMaterial, MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, If, Discard, float, int, uint, vec2, vec3, vec4, ivec2, ivec3, uvec3, attribute, varying, positionGeometry, normalGeometry,
  cameraPosition, cameraViewMatrix, cameraProjectionMatrix, textureLoad, select, floor, fract, abs, max, min, clamp, mix, exp, sin, step, dot,
  cross, normalize, length, distance, smoothstep, saturate, normalView, diffuseColor } from 'three/tsl';
import { su, sa } from './shared.js';
import { clipDirect } from './flipy.js';
import { clientOutput } from './output.js';
import { copyState, live } from './scent.js';
import { treeLights, updateTreeLights } from './vegetation.js';
import { RECIPROCAL_PI, hemi, OUTSIDE } from './animals.js';
import { uniforms as atmo } from '../atmosphere.js';

// The dig on the WebGPU page (docs/webgpu-port.md, "The games' overlays"): the client's own Dig (dig.js: its world, events,
// passes and uniforms), Carve (digCarve.js: the carved surface's regions, meshed by its own workers and its own rebuild)
// and Roots (digRoots.js), with node materials that write out the GLSL in the same order with the same constants:
// - the carved surface's two looks (digCarve.js DIRT_VERT/DIRT_FRAG in the world, XRAY_VERT/XRAY_FRAG in the underground
//   view) set as Carve's dirtMat and xrayMat, so every region Carve.rebuild makes is drawn by them; the glow per node slot
//   read from the client's own float texture by textureLoad (texelFetch);
// - the scent trail and the underground view's glows (instanced quads in view space), its fade (a full-screen quad);
// - the specks (an unpatched MeshLambertMaterial, lit by the scene's sun and hemisphere: on the page by the atmosphere's
//   uniforms, which those lights carry);
// - the roots' strands and bulbs (STRAND_VERT, BULB_VERT, ROOT_FRAG).
// The underground view's pass is the client's own Dig.xray (autoClear off, clearDepth, layer XR, render), run after the
// page's frame (portDig's draw hook): r186.1 clears the canvas's depth alone in a pass of its own (WebGPUBackend.clear
// with no colour attachment), and keeps the colour on the next render with autoClear off.
// Nothing here names a place or a species.

const XR_R = 10, GLOW_W = 256;   // digCarve.js XR_R, GLOW_W
// GLSL's smoothstep(e0, e1, x) as its formula (WGSL leaves e0 > e1 undefined)
const hermite = (e0, e1, x) => { const t = clamp(x.sub(e0).div(float(e1).sub(e0)), 0.0, 1.0); return t.mul(t).mul(float(3.0).sub(t.mul(2.0))); };
// DIRT_FRAG hash3 and vnoise3
const hash3 = Fn(([p]) => {
  const q = uvec3(ivec3(floor(p)).add(65536)).toVar();
  const h = q.x.mul(uint(1597334677)).bitXor(q.y.mul(uint(3812015801))).bitXor(q.z.mul(uint(2798796415))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(2246822519))); h.assign(h.bitXor(h.shiftRight(uint(13))));
  return float(h).mul(1.0 / 4294967296.0);
}, { p: 'vec3', return: 'float' });
const vnoise3 = Fn(([p]) => {
  const i = floor(p).toVar(), f0 = fract(p), f = f0.mul(f0).mul(float(3.0).sub(f0.mul(2.0))).toVar();
  const H = (x, y, z) => hash3(i.add(vec3(x, y, z)));
  return mix(mix(mix(H(0, 0, 0), H(1, 0, 0), f.x), mix(H(0, 1, 0), H(1, 1, 0), f.x), f.y),
    mix(mix(H(0, 0, 1), H(1, 0, 1), f.x), mix(H(0, 1, 1), H(1, 1, 1), f.x), f.y), f.z);
}, { p: 'vec3', return: 'float' });
// GLOW_GLSL glowAt: the glow of a node slot (none for a negative one), from the float texture by texel
const glowAt = (tex, s) => {
  const i = int(s.add(0.5));
  return select(s.lessThan(-0.5), float(0.0), textureLoad(tex, ivec2(i.mod(GLOW_W), i.div(GLOW_W)), int(0)).r);
};
// the vertex stage's shared varyings of DIRT_VERT and XRAY_VERT
const surfaceVaryings = tex => {
  const g = attribute('aGRef', 'vec3');
  return { vPos: varying(positionGeometry, 'vPos'), vN: varying(normalGeometry, 'vN'), vMix: varying(attribute('aMix', 'vec4'), 'vMix'),
    vGlow: varying(mix(glowAt(tex, g.x), glowAt(tex, g.y), g.z), 'vGlow') };
};
const keep = (m, src) => { copyState(m, src); for (const k of ['side', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'forceSinglePass']) m[k] = src[k]; m.name = `gpu ${src.name || 'dig'}`; return m; };

// ---- digCarve.js DIRT_VERT / DIRT_FRAG
export function dirtMaterial(src, glowTex) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src);
  const V = surfaceVaryings(glowTex);
  const lights = sa(u.lights, 'vec4'), lightN = su(u.lightN, 'int'), nose = su(u.nose), soil = su(u.soil, 'color'), stones = su(u.stones), glowCol = su(u.glowCol, 'color');
  const time = su(u.time), skyK = su(u.skyK), sunDir = su(u.sunDir), sunLight = su(u.sunLight), ambientSky = su(u.ambientSky), ambientGround = su(u.ambientGround);
  m.fragmentNode = Fn(() => {
    const p = V.vPos.toVar(), M = V.vMix;
    const pitK = M.x, outK = M.y, spoilK = M.z, under = max(M.w, 0.0), inK = float(1.0).sub(outK).mul(float(1.0).sub(pitK)).toVar();
    const n0 = normalize(V.vN), n = select(dot(n0, cameraPosition.sub(p)).lessThan(0.0), n0.negate(), n0).toVar();
    const eye = distance(p, cameraPosition), near = float(1.0).sub(smoothstep(1.0, 1.5, eye)).toVar();
    const g1 = vnoise3(p.mul(50.0)).toVar(), g2 = float(0.5).toVar();
    If(near.greaterThan(0.0), () => { g2.assign(vnoise3(p.mul(160.0).add(7.0))); });
    const col = soil.mul(float(0.75).add(g1.mul(0.35)).add(float(0.26).mul(g2.sub(0.5)).mul(near))).toVar();
    If(near.greaterThan(0.0), () => {
      const c = floor(p.mul(33.0)).toVar(), f = fract(p.mul(33.0)).sub(0.5).toVar(), h = hash3(c.add(11.0));
      If(h.lessThan(stones.mul(0.55)), () => {
        const s = float(0.18).add(hash3(c.add(23.0)).mul(0.22)).toVar();
        const o = vec3(hash3(c.add(31.0)), hash3(c.add(37.0)), hash3(c.add(41.0))).sub(0.5).mul(0.5).toVar();
        const d = length(f.sub(o)).div(s).toVar();
        If(d.lessThan(1.0), () => {
          const t = hash3(c.add(47.0));
          col.assign(mix(col, mix(vec3(0.3, 0.29, 0.27), vec3(0.42, 0.36, 0.3), t).mul(float(0.8).add(g2.mul(0.4))), hermite(1.0, 0.7, d)));
        });
      });
    });
    If(inK.greaterThan(0.01).and(near.greaterThan(0.0)).and(n.y.negate().greaterThan(-0.3)), () => {   // fine roots on the roof
      const rt = abs(vnoise3(vec3(p.x.mul(90.0), p.y.mul(25.0), p.z.mul(90.0)).add(5.0)).sub(0.5)).mul(2.0);
      const root = smoothstep(0.965, 1.0, float(1.0).sub(rt)).mul(clamp(n.y.negate().add(0.3), 0.0, 1.0)).mul(step(0.55, g1)).mul(near).mul(inK);
      col.assign(mix(col, vec3(0.5, 0.4, 0.27).mul(float(0.8).add(g2.mul(0.4))), root.mul(0.7)));
    });
    col.mulAssign(mix(float(1.0), float(0.62).mul(float(0.8).add(vnoise3(p.mul(320.0).add(9.0)).mul(0.4))), max(spoilK, outK.mul(0.7))));   // fresh earth round a mouth
    const Lin = vec3(0.03, 0.032, 0.036).toVar(), sky = ambientSky.mul(0.8).add(sunLight.mul(0.12).mul(max(sunDir.y, 0.0))).mul(skyK).toVar();
    for (let i = 0; i < 8; i++) {   // the GLSL's loop to lightN, written out
      If(lightN.greaterThan(i), () => {
        const L = lights.element(i), to = L.xyz.sub(p).toVar(), w = L.w, d = max(0.0, length(to).sub(w));
        Lin.addAssign(sky.mul(0.6).mul(w.mul(w).div(w.mul(w).add(d.mul(d).mul(2.5)))).mul(float(0.45).add(clamp(dot(n, normalize(to)), 0.0, 1.0).mul(0.55))));
      });
    }
    Lin.addAssign(vec3(1.0, 0.82, 0.55).mul(2.4).mul(exp(length(nose.xyz.sub(p)).negate().div(nose.w))));
    const deep = clamp(under.div(0.45), 0.0, 1.0);
    const Lpit = ambientSky.mul(float(0.35).add(max(n.y, 0.0).mul(0.65))).mul(float(1.0).sub(deep.mul(0.75)))
      .add(sunLight.mul(max(dot(n, sunDir), 0.0)).mul(float(1.0).sub(deep.mul(0.85)))).mul(0.3183);
    const Lout = sunLight.mul(max(dot(n, sunDir), 0.0)).add(mix(ambientGround, ambientSky, float(0.5).add(n.y.mul(0.5)))).mul(0.3183);
    const outc = col.mul(mix(mix(Lin, Lpit, pitK), Lout, outK)).toVar();
    outc.addAssign(glowCol.mul(V.vGlow).mul(float(0.75).add(sin(time.mul(3.0).add(p.x.mul(20.0))).mul(0.25))).mul(1.6).mul(float(1.0).sub(outK)));   // the scent of the voles
    return clientOutput(vec4(outc, 1.0));
  })();
  return m;
}
// ---- digCarve.js XRAY_VERT / XRAY_FRAG
export function xrayMaterial(src, glowTex) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src);
  const V = surfaceVaryings(glowTex), xrK = su(u.xrK), xrAt = su(u.xrAt), glowCol = su(u.glowCol, 'color'), time = su(u.time);
  m.vertexNode = Fn(() => {
    const d = positionGeometry.xz.sub(xrAt.xz);
    return select(dot(d, d).greaterThan(XR_R * XR_R), OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(positionGeometry, 1.0)));
  })();
  m.fragmentNode = Fn(() => {
    const p = V.vPos.toVar(), M = V.vMix;
    const ndv = abs(dot(normalize(V.vN), normalize(cameraPosition.sub(p)))), rim = float(1.0).sub(ndv).mul(float(1.0).sub(ndv)).toVar();
    const fall = float(1.0).sub(smoothstep(XR_R * 0.6, XR_R, distance(p.xz, xrAt.xz)));
    const bare = M.y.mul(float(1.0).sub(M.z)).toVar();   // the ground round a mouth with no spoil on it
    const base = mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.28, 0.16), M.x);
    const across = mix(mix(float(0.07), float(0.16), M.z), float(0.025), bare);
    const col = base.mul(across.add(rim.mul(0.6).mul(float(1.0).sub(bare.mul(0.75)))))
      .add(glowCol.mul(V.vGlow).mul(float(0.75).add(sin(time.mul(3.0).add(p.x.mul(20.0))).mul(0.25))).mul(float(0.35).add(rim.mul(0.9))).mul(float(1.0).sub(M.y)));
    return vec4(col.mul(xrK).mul(fall), 1.0);
  })();
  return m;
}
// ---- dig.js: the trail and the underground view's glows (a quad about each spot, in view space), its fade
const spotQuad = (size, vQ) => Fn(() => {
  const s = attribute('aSpot', 'vec4'), c = cameraViewMatrix.mul(vec4(s.xyz, 1.0)).toVar();
  c.xy.addAssign(positionGeometry.xy.mul(size(s)));
  return cameraProjectionMatrix.mul(c);
})();
export function trailMaterial(src) {
  const u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = 'gpu dig scent trail';
  const time = su(u.time), glowCol = su(u.glowCol, 'color'), s = attribute('aSpot', 'vec4');
  const vQ = varying(positionGeometry.xy, 'vQ'), vG = varying(s.w.mul(float(0.8).add(sin(time.mul(3.0).add(s.x.mul(7.0))).mul(0.2))), 'vG');
  m.vertexNode = spotQuad(a => float(0.1).add(a.w.mul(0.12)), vQ);
  m.fragmentNode = Fn(() => {
    const r = dot(vQ, vQ).toVar(); If(r.greaterThan(1.0), () => { Discard(); });
    const k = float(1.0).sub(r);
    return vec4(glowCol.mul(vG).mul(k).mul(k).mul(1.3), 1.0);
  })();
  return m;
}
export function glowsMaterial(src) {
  const u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = 'gpu dig xray glows';
  const time = su(u.time), xrK = su(u.xrK), s = attribute('aSpot', 'vec4');
  const vQ = varying(positionGeometry.xy, 'vQ'), vP = varying(float(0.85).add(sin(time.mul(4.0).add(s.x.mul(13.0))).mul(0.15)), 'vP');
  m.vertexNode = spotQuad(a => a.w.mul(1.6), vQ);
  m.fragmentNode = Fn(() => {
    const r = dot(vQ, vQ).toVar(); If(r.greaterThan(1.0), () => { Discard(); });
    const c = float(1.0).sub(r).mul(float(1.0).sub(r)).toVar();
    return vec4(vec3(1.0, 0.85, 0.6).mul(c.mul(0.25).add(c.mul(c).mul(0.9))).mul(vP).mul(xrK), 1.0);
  })();
  return m;
}
// (aspect is a number the client's xray sets in its own pass, after the page's sync: read at the draw)
export function fadeMaterial(src) {
  const u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = 'gpu dig xray fade';
  const xrK = su(u.xrK), scr = su(u.scr), aspect = live(u.aspect), soil = su(u.soil, 'color'), vQ = varying(positionGeometry.xy, 'vQ');
  m.vertexNode = clipDirect(vec4(positionGeometry.xy, 0.0, 1.0));   // (mirrored under ?flipy=1, gpu/flipy.js)
  m.fragmentNode = Fn(() => {
    const d = vQ.sub(scr).mul(vec2(aspect, 1.0)).toVar(), f = exp(dot(d, d).mul(-1.5));
    return vec4(soil.mul(0.2), xrK.mul(float(0.5).add(f.mul(0.3))));
  })();
  return m;
}
// ---- the specks: three's MeshLambertMaterial with the scene's sun and hemisphere lights (no fog, no haze: unpatched)
export function plainLambert(src) {
  const m = new MeshBasicNodeMaterial(); m.name = `gpu lambert ${src.name || ''}`;
  for (const k of ['side', 'vertexColors', 'opacity', 'transparent']) m[k] = src[k];
  m.color.copy(src.color); m.fog = false; m.userData.gpuSrcMaterial = src;
  m.outputNode = clientOutput(Fn(() => {
    const N = normalize(normalView).toVar(), brdf = diffuseColor.rgb.mul(RECIPROCAL_PI).toVar();
    const direct = su(atmo.sunLight).mul(saturate(dot(N, su(treeLights.sunView)))).mul(brdf);
    return vec4(direct.add(hemi(N).mul(brdf)), diffuseColor.a);
  })());
  return m;
}
// ---- digRoots.js STRAND_VERT, BULB_VERT, ROOT_FRAG
const rootFrag = (lit, vN, vC, vU) => Fn(() => {
  const d = max(dot(normalize(vN), normalize(vec3(0.3, 0.8, 0.45))), 0.0);
  return clientOutput(vec4(vC.mul(float(0.35).add(d.mul(0.65))).mul(float(1.0).add(vU.mul(0.25))).mul(lit), 1.0));
})();
export function strandMaterial(src) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src), cols = sa(u.cols, 'vec3'), lit = su(u.lit);
  const A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4');
  // (plain node expressions, used by the position and by the varyings: each evaluated in the vertex stage)
  const uu = positionGeometry.y, L = A.w, arc = step(0.25, fract(B.w));
  const n = normalize(B.xy.add(1e-6));
  const cH = vec3(B.x.mul(uu).mul(uu), uu.negate(), B.y.mul(uu).mul(uu)), tH = vec3(B.x.mul(2.0).mul(uu), -1.0, B.y.mul(2.0).mul(uu));
  const cA = vec3(n.x.mul(uu), uu.mul(-0.7).mul(float(1.0).sub(uu)), n.y.mul(uu)), tA = vec3(n.x, float(-0.7).mul(float(1.0).sub(uu.mul(2.0))), n.y);
  const c = A.xyz.add(mix(cH, cA, arc).mul(L)), t = normalize(mix(tH, tA, arc).add(1e-5));
  const th = B.z.mul(mix(float(1.0).sub(uu.mul(0.82)), float(1.0).sub(uu.mul(0.3)), arc));
  const a = normalize(cross(t, select(abs(t.z).greaterThan(0.9), vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0)))), b = cross(t, a);
  const off = a.mul(positionGeometry.x).add(b.mul(positionGeometry.z));
  const vN = varying(off, 'vN'), vC = varying(cols.element(int(floor(B.w).add(0.5))), 'vC'), vU = varying(uu.mul(float(1.0).sub(arc)), 'vU');
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(c.add(off.mul(th)), 1.0));
  m.fragmentNode = rootFrag(lit, vN, vC, vU);
  return m;
}
export function bulbMaterial(src) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src), lit = su(u.lit);
  const A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4');
  const vN = varying(normalGeometry.mul(vec3(1.0, float(1.0).div(B.w), 1.0)), 'vN'), vC = varying(B.rgb, 'vC'), vU = varying(float(0.0), 'vU');
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(A.xyz.add(positionGeometry.mul(A.w).mul(vec3(1.0, B.w, 1.0))), 1.0));
  m.fragmentNode = rootFrag(lit, vN, vC, vU);
  return m;
}

// The page's dig: node materials onto the client's Dig D (before any region is made, so Carve.rebuild gives every region
// them). Returns { sync (before each render), draw (after the page's frame: the client's own underground pass) }
export function portDig(D, renderer, camera) {
  const C = D.carve, swap = (o, m) => { o.userData.gpuSrcMaterial = o.material; o.material = m; };
  const dirt = dirtMaterial(C.dirtMat, C.glowTex), xr = xrayMaterial(C.xrayMat, C.glowTex);
  dirt.userData.gpuSrcMaterial = C.dirtMat; xr.userData.gpuSrcMaterial = C.xrayMat; C.dirtMat = dirt; C.xrayMat = xr;
  for (const R of C.regions.values()) if (R.mesh) { R.mesh.material = dirt; R.xmesh.material = xr; }
  swap(D.trail, trailMaterial(D.trail.material)); swap(D.blobs, glowsMaterial(D.blobs.material)); swap(D.fade, fadeMaterial(D.fade.material));
  swap(D.specks, plainLambert(D.specks.material));
  swap(D.roots.strands, strandMaterial(D.roots.strands.material)); swap(D.roots.bulbs, bulbMaterial(D.roots.bulbs.material));
  let inXray = false;
  return {
    sync: () => { camera.updateMatrixWorld(); updateTreeLights(camera); },
    // main.js drawWorld: dig.xray(renderer) after the world's draw (it draws only while the underground view is in: xk)
    draw: () => { if (inXray || renderer.getRenderTarget() !== null) return; inXray = true; try { D.xray(renderer); } finally { inXray = false; } },
  };
}
