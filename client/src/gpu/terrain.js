import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Loop, Break, Continue, Discard, select, vec2, vec3, vec4, float, int, uint, ivec2, uvec4,
  abs, max, min, clamp, mix, smoothstep, step, floor, fract, sqrt, pow, exp, sin, cos, dot, cross, length, normalize, distance,
  degrees, acos, dFdx, fwidth, texture, textureLoad, textureSize, varying, attribute, uv, modelWorldMatrix,
  cameraPosition, cameraProjectionMatrix, cameraViewMatrix, positionGeometry, mod, vertexIndex, floatBitsToUint,
} from 'three/tsl';
import { dFdy } from './flipy.js';
import { clientOutput } from './output.js';
import { su, st, Table } from './shared.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { gust, wNoise } from './wind.js';
import { STRATA_N, GROUND_DEPTH } from '../terrain.js';
import { DETAIL_SLOTS, CELL_LAYER, CELL_N, DETAIL_PX } from '../groundDetail.js';

// terrain.js's GLSL in TSL: NOISE_GLSL, GROUND_GLSL (the ground's colour, shared with the grass and shrub materials),
// groundDetail.js's DETAIL_GLSL, CLIFF_GLSL and the chunks' VERT and FRAG. Every function takes or closes over a
// uniforms dict `U` of the same `{ value }` objects the GLSL's ShaderMaterial was given (terrain.uniforms), so one
// update reaches both renderers' materials. The order and the constants are the GLSL's; where GLSL had `out`
// parameters the TSL returns an object.

const G_LUMA = vec3(0.299, 0.587, 0.114);
const INV32 = 1.0 / 4294967296.0;
const K = { a: 1597334677, b: 3812015801, c: 2246822519, m: 747796405, i: 2891336453 };
// a GLSL mat2 as its two columns; M * v
const m2 = (M, v) => M[0].mul(v.x).add(M[1].mul(v.y));
const rot2 = (c, s, p) => vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)));   // mat2(c, s, -s, c) * p

// ---- NOISE_GLSL (pure functions: emitted once each as shader functions)
const hashU = p => {
  const q = ivec2(p).add(65536).toVar();
  const h = uint(q.x).mul(uint(K.a)).bitXor(uint(q.y).mul(uint(K.b))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(K.c)));
  h.assign(h.bitXor(h.shiftRight(uint(13))));
  return h;
};
export const hash = Fn(([p]) => float(hashU(p)).mul(INV32), { p: 'vec2', return: 'float' });
export const hash4 = Fn(([p]) => {
  const h = hashU(p);
  const b = h.mul(uint(K.m)).add(uint(K.i)).toVar(), c = b.mul(uint(K.m)).add(uint(K.i)).toVar(), d = c.mul(uint(K.m)).add(uint(K.i)).toVar();
  return vec4(uvec4(h, b.bitXor(b.shiftRight(uint(16))), c.bitXor(c.shiftRight(uint(16))), d.bitXor(d.shiftRight(uint(16))))).mul(INV32);
}, { p: 'vec2', return: 'vec4' });
const fade3 = f => f.mul(f).mul(f.mul(-2.0).add(3.0));
export const vnoise2 = Fn(([p]) => {
  const i = floor(p).toVar(), f = fade3(fract(p)).toVar();
  return mix(mix(hash4(i).xy, hash4(i.add(vec2(1, 0))).xy, f.x), mix(hash4(i.add(vec2(0, 1))).xy, hash4(i.add(vec2(1, 1))).xy, f.x), f.y);
}, { p: 'vec2', return: 'vec2' });
export const vnoise = Fn(([p]) => {
  const i = floor(p).toVar(), f = fade3(fract(p)).toVar();
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), f.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), f.x), f.y);
}, { p: 'vec2', return: 'float' });
export const rnoise = Fn(([p, a, scale]) => {
  const c = cos(a).toVar(), s = sin(a).toVar();
  return vnoise(rot2(c, s, p).div(scale));
}, { p: 'vec2', a: 'float', scale: 'float', return: 'float' });

// ---- GROUND_GLSL
export function groundLib(U) {
  const u = k => su(U[k]);
  const T = { map: st(U.map), masks: st(U.masks), roads: st(U.roads), canopyMap: st(U.canopyMap), contactAO: st(U.contactAO),
    seasonMap: st(U.seasonMap), waterMap: st(U.waterMap) };
  const groundRefl = c => { const g = u('groundGain').mul(c).toVar(); return max(mix(vec3(dot(g, G_LUMA)), g, u('groundSat')), vec3(0.0)); };
  const waterTintOf = (zone, c) => {
    const l = dot(c, G_LUMA).toVar();
    const keep = zone.lessThan(0.5).or(zone.greaterThan(6.5)).or(zone.equal(3.0)).or(zone.equal(4.0));
    return select(keep, c, select(zone.equal(1.0), c.mul(0.9), select(zone.equal(2.0), mix(c, vec3(l).mul(vec3(0.78, 0.86, 0.66)), 0.55).mul(0.82),
      select(zone.equal(5.0), mix(c, vec3(0.30, 0.28, 0.24).mul(l.mul(0.8).add(0.6)), 0.75), mix(c, vec3(0.42, 0.37, 0.30).mul(l.mul(1.0).add(0.5)), 0.7)))));
  };
  const groundWater = (c0, uv0) => {
    const r = c0.toVar();
    If(u('waterOn').greaterThanEqual(0.5), () => {
      const wpx = u('waterPx');
      const p = uv0.mul(wpx).sub(0.5).toVar(), f = fract(p).toVar(), b = floor(p).add(0.5).div(wpx).toVar(), e = vec2(float(1.0).div(wpx), 0.0).toVar();
      const z = o => mod(floor(texture(T.waterMap, o).r.mul(255.0).add(0.5)), 16.0);
      const c = c0.toVar();
      const z00 = z(b), z10 = z(b.add(e.xy)), z01 = z(b.add(e.yx)), z11 = z(b.add(e.xx));
      r.assign(mix(mix(waterTintOf(z00, c), waterTintOf(z10, c), f.x), mix(waterTintOf(z01, c), waterTintOf(z11, c), f.x), f.y));
    });
    return r;
  };
  const groundWeather = (c0, ny, north, tree) => {
    const wx = u('wxGround'), r = c0.toVar();
    If(wx.x.add(wx.y).greaterThan(0.0), () => {
      const l = dot(r, G_LUMA);
      const c = mix(r, max(mix(vec3(l), r, 1.2), 0.0).mul(0.6), wx.x).toVar();
      const s = wx.y.mul(smoothstep(0.7, 0.96, ny).mul(0.5).add(0.5)).mul(north.mul(0.4).add(1.0)).mul(tree.mul(0.45).oneMinus());
      r.assign(mix(c, vec3(0.72, 0.75, 0.8), clamp(s, 0.0, 1.0)));
    });
    return r;
  };
  const groundUv = posW => vec2(posW.x, posW.z.negate()).div(u('tileSize'));
  const groundPave = (uv0, lod) => smoothstep(0.55, 0.75, texture(T.roads, uv0).level(lod).r);
  const groundRecolour = (c0, w, uv0, pave) => {
    const c = c0.toVar();
    If(u('seasonOn').greaterThan(0.5), () => {
      c.assign(c.mul(mix(texture(T.seasonMap, uv0).level(0.0).rgb.mul(2.0), vec3(1.0), pave)));
    }).ElseIf(u('imagery').greaterThan(0.5), () => {
      const rg = u('grassTint').div(max(u('grassRef'), vec3(0.02))).toVar(); rg.assign(rg.div(max(dot(rg, G_LUMA), 0.05)));
      const ro = u('oakTint').div(max(u('oakRef'), vec3(0.02))).toVar(); ro.assign(ro.div(max(dot(ro, G_LUMA), 0.05)));
      c.assign(mix(c, c.mul(rg), w.r.mul(0.8)));
      c.assign(mix(c, c.mul(ro), w.g.mul(u('oakMix')).mul(0.7)));
    }).Else(() => {
      c.assign(mix(c, c.mul(u('grassTint')).div(vec3(0.84, 0.77, 0.47)), w.r));
      c.assign(mix(c, c.mul(u('oakTint')).div(vec3(0.67, 0.59, 0.28)), w.g.mul(u('oakMix'))));
    });
    return c;
  };
  const groundWeights = (uv0, lod) => texture(T.masks, uv0).level(lod).rgb.mul(smoothstep(0.55, 0.75, texture(T.roads, uv0).level(lod).r).oneMinus());
  const groundSkyOcclusion = uv0 => {
    const cov = texture(T.canopyMap, uv0).rg.mul(2.55).toVar();
    return float(1.0).sub(clamp(cov.r, 0.0, 1.0).mul(0.35)).sub(clamp(cov.g, 0.0, 1.0).mul(0.1));
  };
  // (the map is shadows.js's render target when the page has its Shadows: read at (x, 1 - y) on both backends, as the
  // cascades are, gpu/shadows.js; the function check's plain texture is read as the GLSL reads it)
  const aoFlip = !!U.contactAO.value?.isRenderTargetTexture;
  const groundContactAO = posW => {
    const uv0 = u('contactAOMatrix').mul(vec4(posW, 1.0)).xy.toVar();
    const e = abs(uv0.sub(0.5)).mul(2.0).toVar(), m = max(e.x, e.y).toVar();
    const at = aoFlip ? vec2(uv0.x, uv0.y.oneMinus()) : uv0;
    return select(m.greaterThanEqual(1.0), float(1.0), float(1.0).sub(texture(T.contactAO, at).r.mul(smoothstep(0.8, 1.0, m).oneMinus())));
  };
  // { c: the albedo, w: the habitat weights } (GLSL: groundAlbedo with its `out vec3 w`)
  const groundAlbedo = (posW, lod) => {
    const uv0 = groundUv(posW).toVar();
    const w = groundWeights(uv0, lod).toVar();
    return { c: groundWeather(groundRefl(groundRecolour(texture(T.map, uv0).level(lod).rgb, w, uv0, groundPave(uv0, lod))), float(1.0), float(0.0), float(0.0)), w };
  };
  return { T, u, groundRefl, waterTintOf, groundWater, groundWeather, groundUv, groundPave, groundRecolour, groundWeights, groundSkyOcclusion, groundContactAO, groundAlbedo };
}

// ---- the sward and the gap ground (FRAG)
export const gapQ = p0 => { const p = clamp(p0, 0.001, 0.999).toVar(); return float(0.5).add(float(0.158 * 4.91).mul(pow(p, 0.14).sub(pow(p.oneMinus(), 0.14)))); };
export const gHash2 = Fn(([ij, s]) => {
  const h = uint(int(ij.x)).mul(uint(374761393)).add(uint(int(ij.y)).mul(uint(668265263))).add(s.mul(uint(982451653))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(13))).mul(uint(1274126177)));
  return float(h.bitXor(h.shiftRight(uint(16)))).mul(INV32);
}, { ij: 'vec2', s: 'uint', return: 'float' });
export const gVnoise = Fn(([p, s]) => {
  const i = floor(p).toVar(), f = fade3(fract(p)).toVar();
  const a = gHash2(i, s).toVar(), b = gHash2(i.add(vec2(1.0, 0.0)), s).toVar(), c = gHash2(i.add(vec2(0.0, 1.0)), s).toVar(), d = gHash2(i.add(vec2(1.0, 1.0)), s);
  return a.add(b.sub(a).mul(f.x)).add(c.sub(a).mul(f.y)).add(a.sub(b).sub(c).add(d).mul(f.x).mul(f.y));
}, { p: 'vec2', s: 'uint', return: 'float' });
export const gBare = xn => gVnoise(xn.div(11.0), uint(3)).mul(0.6).add(gVnoise(xn.div(4.0), uint(4)).mul(0.4));
export const gStrokes = Fn(([p, dir, L, W, aa]) => {
  const q = vec2(dot(p, dir), dot(p, vec2(dir.y.negate(), dir.x))).div(vec2(L, W)).toVar();
  q.x.addAssign(gHash2(vec2(floor(q.y), 7.0), uint(11)).mul(4.0));
  const i = floor(q).toVar(), f = fract(q).toVar();
  const h = vec3(gHash2(i, uint(21)), gHash2(i, uint(22)), gHash2(i, uint(23))).toVar();
  const t = f.x.div(h.x.mul(0.5).add(0.5)).toVar();
  const hw = float(0.45).mul(t.mul(t).mul(0.8).oneMinus()).mul(h.y.mul(0.35).add(0.65));
  return select(t.greaterThan(1.0), vec3(0.0), vec3(clamp(hw.sub(abs(f.y.sub(0.5))).div(max(aa, 1e-3)).add(0.5), 0.0, 1.0), t, h.z));
}, { p: 'vec2', dir: 'vec2', L: 'float', W: 'float', aa: 'float', return: 'vec3' });
function swardDir(pxz, windDir) {
  return normalize(windDir.add(vec2(wNoise(pxz.mul(0.09)), wNoise(pxz.mul(0.09).add(9.0))).sub(0.5).mul(1.2)));
}
// { col, cov } (GLSL swardPaint with its `out float cov`)
function swardPaint(U, c0, pxz, foot, keep) {
  const u = k => su(U[k]);
  const c = c0.toVar();
  const dir = swardDir(pxz, u('windDir')).toVar();
  const p = pxz.sub(dir.mul(gust(pxz).sub(0.7)).mul(u('windStrength')).mul(0.05)).toVar();
  const mean = mix(u('swardRoot'), u('swardTip'), 0.6).toVar();
  const rr = u('swardRoot').div(max(mean, vec3(1e-3))).toVar(), rt = u('swardTip').div(max(mean, vec3(1e-3))).toVar();
  const col = c.mul(0.52).toVar(), cov = float(0.0).toVar();
  const OCT = [[0.12, 0.75], [0.06, 0.45], [0.03, 0.25]];
  OCT.forEach(([W, L], k) => {
    const f = smoothstep(0.3 * W, 0.9 * W, foot).oneMinus().toVar();
    If(f.greaterThan(0.0), () => {
      const dk = k === 0 ? dir : k === 1 ? vec2(dir.x.mul(0.94).sub(dir.y.mul(0.34)), dir.x.mul(0.34).add(dir.y.mul(0.94)))
        : vec2(dir.x.mul(0.94).add(dir.y.mul(0.34)), dir.x.mul(-0.34).add(dir.y.mul(0.94)));
      const s = gStrokes(p.add(float(k).mul(3.7)), dk, float(L), float(W), foot.div(W)).toVar();
      const cv = s.x.mul(f).mul(step(fract(s.z.mul(7.3)), keep)).toVar();
      const blade = c.mul(mix(rr, rt, pow(s.y, 0.75))).mul(fract(s.z.mul(13.7)).mul(0.36).add(0.82)).mul(1.06);
      col.assign(mix(col, blade, cv)); cov.assign(max(cov, cv));
    });
  });
  return { col, cov };
}
function gapBlades(U, pxz, foot) {
  const r = float(1.0).toVar();
  const W = 0.035, L = 0.22;
  const f0 = smoothstep(0.3 * W, 0.9 * W, foot).oneMinus().toVar();
  If(f0.greaterThan(0.0), () => {
    const dir = swardDir(pxz, su(U.windDir));
    const st0 = gStrokes(pxz, dir, float(L), float(W), foot.div(W)).toVar();
    const v = mix(float(0.6), mix(0.7, 1.5, st0.y).mul(fract(st0.z.mul(13.7)).mul(0.3).add(0.85)), st0.x.mul(f0));
    r.assign(mix(1.0, v.div(0.85), f0));
  });
  return r;
}
// one octave of the bed's stones (GLSL bedOctave): { best: vec4, sa: vec2 }
function bedOctave(p, sc, fill, rmin, rspan, shOff, vk) {
  const Aa = 0.6;
  const q = p.div(sc).toVar(), i = floor(q.sub(vk.mul(float(rmin).add(float(rspan).mul(0.5)).mul(0.5 * Aa)))).toVar(), f = q.sub(i).toVar();
  const best = vec4(0.0).toVar(), bs = float(-1.0).toVar(), nUp = float(1.0).toVar(), sh = vec2(0.0).toVar();
  Loop({ start: -1, end: 1, condition: '<=', name: 'by' }, ({ by }) => {
    Loop({ start: -1, end: 1, condition: '<=', name: 'bx' }, ({ bx }) => {
      const o = vec2(float(bx), float(by)).toVar(), h = hash4(i.add(o).add(4096.0)).toVar();
      If(h.w.greaterThan(fill), () => { Continue(); });
      const r = float(rmin).add(float(rspan).mul(h.z).mul(h.z)).toVar(), an = fract(h.x.mul(7.31).add(h.y.mul(3.17))).mul(6.2832).toVar(), el = fract(h.z.mul(11.3)).mul(0.25).add(0.75);
      const ca = cos(an).toVar(), sn = sin(an).toVar();
      const R = v => rot2(ca, sn, v);   // mat2(cos, sin, -sin, cos) * v
      const sq = vec2(1.0, float(1.0).div(el)).div(r).toVar();
      const v = f.sub(o.add(0.15).add(h.xy.mul(0.7))).toVar(), uu = R(v).mul(sq).toVar(), m = R(vk).mul(sq).mul(r).mul(Aa).toVar();
      const qa = dot(m, m).add(1.0).toVar(), qb = dot(uu, m).mul(-2.0).toVar(), qc = dot(uu, uu).sub(1.0), disc = qb.mul(qb).sub(qa.mul(qc).mul(4.0)).toVar();
      If(disc.greaterThan(0.0), () => {
        const s = qb.negate().add(sqrt(disc)).div(qa.mul(2.0)).toVar();
        If(s.greaterThan(0.0).and(s.greaterThan(bs)), () => {
          bs.assign(s); const X = uu.sub(m.mul(s));
          const nl = normalize(vec3(X.mul(sq.mul(r).mul(Aa)), s)).toVar();
          // nl.xy * R: a row vector times the mat2, = transpose(R) * nl.xy
          const nxy = vec2(nl.x.mul(ca).add(nl.y.mul(sn)), nl.x.mul(sn.negate()).add(nl.y.mul(ca)));
          best.assign(vec4(sqrt(disc).div(sqrt(qa).mul(2.0)), fract(h.z.mul(13.1).add(h.x.mul(7.7))), nxy)); nUp.assign(nl.z);
        });
      });
      const us = R(v.add(shOff.mul(r))).mul(sq);
      sh.x.assign(max(sh.x, smoothstep(0.85, 1.0, length(us)).oneMinus()));
      sh.y.assign(max(sh.y, smoothstep(1.0, 1.3, length(uu)).oneMinus()));
    });
  });
  return { best, sa: select(best.x.greaterThan(0.0), vec2(nUp, 0.0), sh) };
}

// ---- DETAIL_GLSL (groundDetail.js)
const dProj = (ax, p) => select(ax.equal(0), p.zy, select(ax.equal(1), p.xz, p.xy));
const dToWorld = (ax, t, N) => select(ax.equal(0), vec3(t.xy.add(N.zy), abs(t.z).mul(N.x)).zyx,
  select(ax.equal(1), vec3(t.xy.add(N.xz), abs(t.z).mul(N.y)).xzy, vec3(t.xy.add(N.xy), abs(t.z).mul(N.z))));
// ?diag=nosample,nowarp,noextra: parts of the near-detail layer knocked out, for timing it part by part against the
// WebGL client's (scratch/webgpu-port/ko.sh); a diagnostic, never set by the page itself
const DIAG = new Set((new URLSearchParams(location.search).get('diag') || '').split(','));
function detailLib(U, tab) {
  const sa = (obj, type) => tab.add(obj, type);
  const alb = st(U.detailAlbedo, 'array'), nrm = st(U.detailNormal, 'array');
  const params = sa(U.detailParams, 'vec4');
  const dSample = (m, ax, p, warp, dpx, dpy) => {
    const P = params.element(m).toVar();
    const Rm = [vec2(P.y, P.z).mul(P.x), vec2(P.z.negate(), P.y).mul(P.x)];   // mat2(P.y, P.z, -P.z, P.y) * P.x
    const co = m2(Rm, dProj(ax, p).add(warp)).toVar(), gx = m2(Rm, dProj(ax, dpx)).toVar(), gy = m2(Rm, dProj(ax, dpy)).toVar();
    const a = DIAG.has('nosample') ? vec3(1.0, 1.0, 2.0).add(co.x.mul(0.0)) : texture(alb, co).depth(m).grad(gx, gy).rgb.mul(2.0);
    const t = (DIAG.has('nosample') ? vec3(0.0, 0.0, 1.0).add(gx.x.mul(0.0)) : texture(nrm, co).depth(m).grad(gx, gy).rgb.mul(2.0).sub(1.0)).toVar(); t.xy.mulAssign(P.w);
    return { alb: a, tn: t };
  };
  const M3 = sa(U.detailM3, 'vec4'), OFF3 = sa(U.detailOff3, 'vec2');
  const dSample3 = (m, ax, q, warp, dpx, dpy) => {
    const M = M3.element(m).toVar();
    const pq = dProj(ax, q).add(warp).toVar(), ex = dProj(ax, dpx).toVar(), ey = dProj(ax, dpy).toVar();
    const co = vec2(dot(M.xy, pq), dot(M.zw, pq)).add(OFF3.element(m.mul(3).add(ax))).toVar();
    const gx = vec2(dot(M.xy, ex), dot(M.zw, ex)), gy = vec2(dot(M.xy, ey), dot(M.zw, ey));
    const a = texture(alb, co).depth(m).grad(gx, gy).rgb.mul(2.0);
    const t = texture(nrm, co).depth(m).grad(gx, gy).rgb.mul(2.0).sub(1.0).toVar();
    t.xy.assign(vec2(M.x.mul(t.x).add(M.z.mul(t.y)), M.y.mul(t.x).add(M.w.mul(t.y))).div(length(M.xy)).mul(params.element(m).w));
    return { alb: a, tn: t };
  };
  return { alb, nrm, dSample, dSample3, contrast: sa(U.detailContrast, 'float') };
}

// ---- CLIFF_GLSL
function cliffLib(U, G, D, tab) {
  const sa = (obj, type) => tab.add(obj, type);
  const u = k => su(U[k]);
  const stratN = su(U.stratN, 'int'), stratBand = sa(U.stratBand, 'vec4'), stratCol = sa(U.stratCol, 'vec4'), stratAlt = sa(U.stratAlt, 'vec4');
  const cliffCol = sa(U.cliffCol, 'vec4'), cliffBreak = sa(U.cliffBreak, 'vec4'), cliffFabric = sa(U.cliffFabric, 'vec4'), cliffJoint = sa(U.cliffJoint, 'vec4'), cliffOct = sa(U.cliffOct, 'vec4');
  const strataBand = p => {
    const res = int(-1).toVar();
    If(u('stratOn').greaterThanEqual(0.5), () => {
      const y = p.y.add(rnoise(p.xz, float(0.61), float(40.0)).sub(0.5).mul(3.0)).toVar();
      const xn = vec2(p.x, p.z.negate()).toVar();
      Loop(STRATA_N, ({ i }) => {
        If(i.greaterThanEqual(stratN), () => { Break(); });
        const B = stratBand.element(i);
        If(y.greaterThanEqual(B.x.add(dot(B.yz, xn))), () => { res.assign(i); Break(); });
      });
    });
    return res;
  };
  const strataColour = (b, p, foot) => {
    const C = stratCol.element(b).toVar(), Aw = stratAlt.element(b).toVar();
    const y = p.y.add(rnoise(p.xz.add(13.0), float(1.07), float(60.0)).sub(0.5).mul(2.0)).toVar();
    const bed = vnoise(vec2(y.div(3.1), float(b).mul(7.3).add(0.5))).toVar();
    const altK = select(Aw.w.greaterThan(0.0), smoothstep(float(1.0).sub(Aw.w).sub(0.06), float(1.0).sub(Aw.w).add(0.06), bed), float(0.0));
    const c = mix(mix(C.rgb, Aw.rgb, Aw.w), mix(C.rgb, Aw.rgb, altK), smoothstep(0.8, 3.0, foot).oneMinus()).toVar();
    const fine = vnoise(vec2(y.div(0.85), float(b).mul(3.1).add(11.0))).sub(0.5);
    return c.mul(float(1.0).add(C.w.mul(2.0).mul(fine).mul(smoothstep(0.25, 0.9, foot).oneMinus())));
  };
  const CLIFF_ROT = [vec2(0.93233, 0.36162), vec2(0.07074, 0.99749), vec2(-0.87330, 0.48717)];
  const cliffLith = p => {
    const pr = vec2(p.x.add(p.y.mul(0.6)), p.z.sub(p.y.mul(0.6))).div(17.0);
    const jn = vnoise2(vec2(pr.x.mul(0.8).sub(pr.y.mul(0.6)), pr.x.mul(0.6).add(pr.y.mul(0.8)))).sub(0.5);   // mat2(0.8, 0.6, -0.6, 0.8) * pr
    const uv0 = vec2(p.x, p.z.negate()).add(jn.mul(14.0)).div(u('tileSize')).toVar();
    const sz = ivec2(textureSize(G.T.roads, int(0))).toVar();
    const t = clamp(ivec2(uv0.mul(vec2(sz))), ivec2(0), sz.sub(1));
    return int(textureLoad(G.T.roads, t, int(0)).b.mul(255.0).add(0.5)).bitAnd(int(15));
  };
  // { ids, edge, en } (GLSL cliffCells' out parameters)
  const cliffCells = (q, gx, gy, ax, w, el, cs, off) => {
    const F = [vec2(ax.y, ax.x), vec2(ax.x.negate(), ax.y)];
    const S = [vec2(float(1.0).div(w), 0.0), vec2(0.0, float(1.0).div(w.mul(el)))];
    const Cm = [vec2(cs.x, cs.y), vec2(cs.y.negate(), cs.x)];
    const CS = [m2(Cm, S[0]), m2(Cm, S[1])];
    const J = [m2(CS, F[0]).toVar(), m2(CS, F[1]).toVar()];
    const CN = CELL_N;
    const uv0 = m2(J, q).div(CN).add(off).toVar();
    const cell = textureLoad(D.alb, ivec2(fract(uv0).mul(DETAIL_PX)), int(0)).depth(int(CELL_LAYER)).toVar();
    const es = texture(D.alb, uv0).depth(int(CELL_LAYER)).grad(m2(J, gx).div(CN), m2(J, gy).div(CN)).b.mul(255.0).sub(128.0).div(254.0).toVar();
    const an = cell.a.mul(6.2831853).sub(3.14159265).toVar();
    const v = vec2(cos(an), sin(an));
    const g = vec2(dot(J[0], v), dot(J[1], v)).mul(select(cell.b.mul(255.0).lessThan(128.0), float(-1.0), float(1.0))).mul(select(es.lessThan(0.0), float(-1.0), float(1.0))).toVar();   // transpose(J) * v
    return { edge: abs(es).div(max(length(g), 1e-6)), en: normalize(g), ids: cell.rg };
  };
  const cliffSheets = (h, y, foot, form) => {
    const edge = float(0.0).toVar(), below = float(0.0).toVar(), lip = float(0.0).toVar();
    If(form.equal(1.0).or(form.equal(8.0)), () => {
      const big = 1.0, f0 = 1.0 + 3.5 * big;
      const yy = y.add(rnoise(vec2(h.div(f0), 3.0 * big), float(0.43), float(70.0)).sub(0.5).mul(14.0)
        .add(rnoise(vec2(h, y).div(f0).add(5.0), float(1.17), float(11.0)).sub(0.5).mul(3.0)).mul(f0)).toVar();
      const sp = 22.0 * f0, idx = floor(yy.div(sp)).toVar(), ph = float(sp).sub(yy.sub(idx.mul(sp))).toVar();
      const keep = smoothstep(0.62, 0.68, rnoise(vec2(h.div(f0), idx.mul(13.0).add(7.0 * big)), float(0.83), float(20.0 * (1.0 + 1.2 * big))));
      const k = keep.mul(0.55).toVar(), wid = 1.0 + 2.3 * big;
      edge.assign(max(edge, smoothstep(float(0.0), max(float(0.6 * wid), foot.mul(1.5)), ph).oneMinus().mul(k)));
      below.assign(max(below, smoothstep(0.0, 2.0 * wid, ph).oneMinus().mul(k)));
      lip.assign(max(lip, smoothstep(0.0, 0.5 * wid, float(sp).sub(ph)).oneMinus().mul(k)));
    });
    const zone = smoothstep(0.55, 0.75, rnoise(vec2(h.mul(0.25), y.mul(0.04)).add(31.0), float(0.71), float(10.0))).mul(select(form.equal(1.0), float(1.0), float(0.5))).toVar();
    const ribbon = float(0.0).toVar();
    If(foot.lessThan(0.6), () => {
      const st0 = rnoise(vec2(h, y.mul(0.03)), float(0.29), float(2.2)), stMask = rnoise(vec2(h.mul(0.5), y).add(7.0), float(1.91), float(40.0));
      ribbon.assign(smoothstep(0.58, 0.76, st0).mul(max(zone, smoothstep(0.5, 0.75, stMask).mul(0.4))).mul(smoothstep(0.3, 0.6, foot).oneMinus()));
    });
    return vec4(edge, below, lip, max(zone.mul(0.8), ribbon.mul(0.6)));
  };
  // { c, n } (GLSL cliffShade: the colour, and the lighting normal in nOut)
  const cliffShade = (p, nG, dpx, dpy, L, SB, lum, foot) => {
    const col = cliffCol.element(L).toVar(), fab = cliffFabric.element(L).toVar(), br = cliffBreak.element(L).toVar();
    If(SB.greaterThanEqual(0), () => { col.rgb.assign(strataColour(SB, p, foot)); });   // eslint: col.rgb as an lvalue
    const form = col.w.toVar();
    const longJ = form.equal(1.0).or(form.equal(8.0)).or(form.equal(6.0)).toVar();
    const fw0 = pow(abs(nG).add(1e-3), vec3(4.0)).toVar(); const fw = fw0.div(fw0.x.add(fw0.y).add(fw0.z)).toVar();
    const pn = vec2(p.x.sub(p.y.mul(0.6)), p.z.add(p.y.mul(0.6))).toVar();
    const a1 = pn.div(17.0), a2 = pn.div(5.3);
    const jn = vnoise2(vec2(a1.x.mul(0.6).sub(a1.y.mul(0.8)), a1.x.mul(0.8).add(a1.y.mul(0.6)))).sub(0.5)
      .add(vnoise2(vec2(a2.x.mul(-0.28).sub(a2.y.mul(0.96)), a2.x.mul(0.96).add(a2.y.mul(-0.28)))).sub(0.5).mul(0.5)).toVar();
    const sc = fw.add(vec3(jn.x, jn.x.add(jn.y).mul(0.7), jn.y).mul(0.4)).toVar();
    const A = select(sc.x.greaterThanEqual(sc.y).and(sc.x.greaterThanEqual(sc.z)), int(0), select(sc.y.greaterThanEqual(sc.z), int(1), int(2))).toVar();
    const r3 = vec3(select(A.equal(0), float(-1.0), sc.x), select(A.equal(1), float(-1.0), sc.y), select(A.equal(2), float(-1.0), sc.z));
    const scA = select(A.equal(0), sc.x, select(A.equal(1), sc.y, sc.z));
    const seam = scA.sub(max(r3.x, max(r3.y, r3.z))).div(0.12).toVar();
    const upW = normalize(vec3(0.0, 1.0, 0.0).sub(nG.mul(nG.y)).add(1e-5)).toVar();
    const q = select(A.equal(0), p.zy, select(A.equal(1), p.xz, p.xy)).toVar();
    const ax = select(A.equal(1), cliffJoint.element(L).xy, vec2(0.0, 1.0)).toVar();
    If(br.w.greaterThan(0.5).and(fab.w.greaterThan(0.5)), () => {
      const f = fab.xyz;
      const tr = select(A.equal(0), vec2(f.y, f.z.negate()), select(A.equal(1), vec2(f.z, f.x.negate()), vec2(f.y.negate(), f.x))).toVar();
      const s = length(tr).toVar(); tr.divAssign(max(s, 1e-4));
      If(A.notEqual(1).and(tr.y.lessThan(0.0)), () => { tr.assign(tr.negate()); });
      ax.assign(normalize(mix(ax, tr, smoothstep(0.15, 0.4, s)).add(1e-5)));
    });
    const gx = select(A.equal(0), dpx.zy, select(A.equal(1), dpx.xz, dpx.xy)).toVar(), gy = select(A.equal(0), dpy.zy, select(A.equal(1), dpy.xz, dpy.xy)).toVar();
    const b = L.mul(6).toVar();
    const no = select(su(U.detailReady).greaterThan(0.5),
      int(foot.lessThan(cliffOct.element(b).x.div(15.0))).add(int(foot.lessThan(cliffOct.element(b.add(2)).x.div(15.0)))).add(int(foot.lessThan(cliffOct.element(b.add(4)).x.div(15.0)))), int(0)).toVar();
    const pt = vec2(0.0).toVar(), pw = vec2(0.0).toVar(), dark = float(0.0).toVar(), tone = float(1.0).toVar(), wallK = float(0.0).toVar(), h1A = float(0.0).toVar();
    const ROT = [CLIFF_ROT[0], CLIFF_ROT[1], CLIFF_ROT[2]];
    Loop({ start: 0, end: no, type: 'int', condition: '<', name: 'o' }, ({ o }) => {
      const oa = cliffOct.element(b.add(o.mul(2))).toVar(), ob = cliffOct.element(b.add(o.mul(2)).add(1)).toVar();
      const w = oa.x, k = smoothstep(w.div(30.0), w.div(15.0), foot).oneMinus().toVar();
      const cs = select(o.equal(0), ROT[0], select(o.equal(1), ROT[1], ROT[2]));
      const C = cliffCells(q, gx, gy, ax, w, oa.y, cs, vec2(0.37, 0.71).mul(float(o).add(float(A).mul(3.0))));
      const ids = C.ids.toVar(), edge = C.edge.toVar(), en = C.en.toVar();
      const h1 = ids.x, h2 = fract(ids.x.mul(13.71).add(0.37)), h3 = fract(ids.x.mul(31.17).add(0.71));
      const n1 = ids.y, n2 = fract(ids.y.mul(13.71).add(0.37)), hn = fract(ids.y.mul(31.17).add(0.71));
      const he = fract(ids.x.add(ids.y).mul(57.31).add(0.13)), hs = fract(ids.x.add(ids.y).mul(91.73).add(0.59)).toVar();
      const ad = abs(edge).toVar(), open = smoothstep(oa.w.sub(0.08), oa.w.add(0.08), he).oneMinus().toVar();
      If(longJ, () => { open.mulAssign(mix(0.15, 1.0, smoothstep(0.6, 0.9, abs(dot(en, vec2(ax.y, ax.x.negate())))))); });
      const bend = max(open.oneMinus().mul(smoothstep(float(0.0), w.mul(0.35), ad).oneMinus()), smoothstep(float(0.0), w.mul(1.5).div(DETAIL_PX / CELL_N).add(foot), ad).oneMinus()).mul(0.5).toVar();
      const t1 = vec2(h1.mul(2.0).sub(1.0), h2.mul(1.6).sub(0.95)), t2 = vec2(n1.mul(2.0).sub(1.0), n2.mul(1.6).sub(0.95));
      pt.addAssign(oa.z.mul(k).mul(mix(t1, t2, bend)).mul(vec2(1.0, 0.8)));
      tone.mulAssign(float(1.0).add(k.mul(ob.w).mul(mix(h3, hn, bend).mul(2.0).sub(1.0))));
      const cw = ob.y;
      const line = smoothstep(cw.mul(0.5), cw.mul(0.5).add(foot), ad).oneMinus().mul(min(cw.div(max(foot, 1e-3)), 1.0));
      dark.assign(max(dark, line.mul(k).mul(open).mul(select(o.equal(0), float(0.8), float(0.6)))));
      const st0 = ob.z.mul(hs.mul(0.6).add(0.4)).mul(smoothstep(ob.x.sub(0.05), ob.x.add(0.05), hs).oneMinus()).toVar();
      const ws = st0.mul(0.3).toVar(), wall = smoothstep(ws, ws.add(foot), ad).oneMinus().mul(k).mul(min(ws.div(max(foot, 1e-3)), 1.0)).toVar();
      If(wall.greaterThan(wallK), () => { wallK.assign(wall); pw.assign(en.negate()); });
      If(o.equal(0), () => { h1A.assign(h1); });
    });
    const sw = br.y.add(0.05).toVar();
    dark.assign(max(dark, smoothstep(sw.mul(0.5), sw.mul(0.5).add(foot), seam).oneMinus().mul(0.7).mul(min(sw.div(max(foot, 1e-3)), 1.0))));
    const tiltW = select(A.equal(0), vec3(0.0, pt.y, pt.x), select(A.equal(1), vec3(pt.x, 0.0, pt.y), vec3(pt.x, pt.y, 0.0))).toVar();
    const wallW = select(A.equal(0), vec3(0.0, pw.y, pw.x), select(A.equal(1), vec3(pw.x, 0.0, pw.y), vec3(pw.x, pw.y, 0.0))).mul(wallK).toVar();
    const E = vec4(0.0).toVar();
    const steepK = smoothstep(0.82, 0.95, length(nG.xz)).toVar();
    If(A.notEqual(1).and(steepK.greaterThan(0.0)), () => { E.assign(cliffSheets(q.x, p.y, foot, form).mul(steepK)); });
    const gq = q;
    const lich = smoothstep(0.55, 0.8, rnoise(gq.add(19.0), float(2.37), float(14.0)));
    const nd = nG.toVar(), grain = vec3(1.0).toVar();
    const microK = smoothstep(0.015, 0.05, foot).oneMinus().toVar();
    If(microK.greaterThan(0.0), () => {
      const spk = select(form.equal(1.0).or(form.equal(8.0)), float(0.07), float(0.04));
      const g1 = rnoise(gq, float(0.73), float(0.012)), g2 = rnoise(gq.add(3.0), float(1.91), float(0.06)).toVar();
      grain.assign(vec3(float(1.0).add(microK.mul(spk.mul(g1.sub(0.5)).add(g2.sub(0.5).mul(0.03))))));
      const gxn = rnoise(gq.add(vec2(0.02, 0.0)), float(1.91), float(0.06)).sub(g2), gyn = rnoise(gq.add(vec2(0.0, 0.02)), float(1.91), float(0.06)).sub(g2);
      nd.assign(normalize(nG.add(microK.mul(0.12).mul(upW.mul(gyn).add(normalize(cross(upW, nG)).mul(gxn))))));
    });
    const c = col.rgb.mul(tone).mul(dark.mul(0.55).oneMinus()).mul(float(1.0).sub(E.x.mul(0.5)).add(E.z.mul(0.08))).mul(E.w.mul(0.55).oneMinus()).mul(grain).toVar();
    const lk = select(form.equal(1.0).or(form.equal(4.0)).or(form.equal(8.0)), float(0.7), float(0.35));
    c.assign(mix(c, c.mul(vec3(1.18, 1.0, 0.62)), lich.mul(0.5).mul(lk)));
    If(form.equal(2.0).or(form.equal(3.0)).or(form.equal(7.0)), () => {
      c.assign(mix(c, c.mul(vec3(1.35, 0.95, 0.7)), smoothstep(0.72, 0.9, h1A).mul(0.5).mul(smoothstep(2.0, 6.0, foot).oneMinus())));
    });
    c.mulAssign(mix(float(1.0), clamp(lum.div(max(dot(col.rgb, G_LUMA), 0.02)), 0.5, 1.5), 0.33));
    tiltW.subAssign(nG.mul(dot(tiltW, nG))); wallW.subAssign(nG.mul(dot(wallW, nG)));
    const n = normalize(nd.add(tiltW).sub(upW.mul(E.y.mul(0.9)))).toVar();
    const wl = length(wallW).toVar();
    If(wl.greaterThan(1e-4), () => { n.assign(normalize(mix(n, normalize(nG.mul(0.35).add(wallW.div(wl))), clamp(wallK, 0.0, 1.0).mul(0.85)))); });
    return { c: c.mul(mix(1.0, 0.8, clamp(wallK, 0.0, 1.0))), n };
  };
  return { stratN, stratBand, strataBand, strataColour, cliffLith, cliffCells, cliffSheets, cliffShade };
}

// the micro patch's vertex (column, row) from its index, and its position raised by the baked relief there
const MCDIAG = new URLSearchParams(location.search).get('mcdiag');   // a diagnostic (docs/webgpu-port.md, "The micro patch")
const MCDBG = { pos: v => fract(v.vPosW.mul(2.0)), ngeo: v => v.nGeo.mul(0.5).add(0.5), nmac: v => v.nMac.mul(0.5).add(0.5),
  uv: v => vec3(fract(v.vUv.mul(500.0)), 0.0), rel: v => fract(v.vRel.mul(2.0)), dpx: v => v.dpx.mul(50.0).add(0.5) };
// ?gdiag=pos|dpx|dir|pp|q0: a ground intermediate as the colour, each float's low 8 bits (the world position, its screen
// derivative and footprint, the sward's stroke direction, its leaned point, its first octave's lattice coordinate), and
// ?gvert=flip (the ground alone rasterised upside down: read the capture flipped) or pv (the clip position by P x V first):
// diagnostics (docs/webgpu-port.md, "The eye-level ground on WebGPU, traced"), never set by the page itself
const GDIAG = new URLSearchParams(location.search).get('gdiag'), GVERT = new URLSearchParams(location.search).get('gvert');
const lowBits = v => vec3(floatBitsToUint(v).bitAnd(uint(255))).div(255.0);
const microCell = M => { const n = M.cells + 1, vi = int(vertexIndex); return ivec2(vi.mod(n), vi.div(n)); };
const microPosition = M => {
  const m = textureLoad(texture(M.disp), microCell(M), int(0)).r;
  return vec3(positionGeometry.x, positionGeometry.y.add(m), positionGeometry.z);
};

// ---- the chunks' material (VERT and FRAG). opts.noCliff: the NO_CLIFF program. opts.output: 'material' tone maps and
// encodes in the material (as the GLSL does, onto the canvas), 'pass' leaves it to the renderer's output pass.
export function groundFragment(U, { noCliff = false, micro = null } = {}) {
  const G = groundLib(U), u = G.u, T = G.T;
  const tab = new Table();
  const D = detailLib(U, tab), C = noCliff ? null : cliffLib(U, G, D, tab);
  const vUv = varying(uv());
  // the micro patch (opts.micro, gpu/micro.js): each vertex raised by the relief baked at its (column, row) of mcDisp
  // (the grid row by row, south to north: MICRO_VERT's gl_VertexID), and where it is on the patch, for the gradient
  const pos = micro ? microPosition(micro) : positionGeometry;
  const vPosW = varying(modelWorldMatrix.mul(vec4(pos, 1.0)).xyz);
  const vNormalW = varying(normalize(modelWorldMatrix.mul(vec4(attribute('normal', 'vec3'), 0.0)).xyz));
  const vRel = varying(modelWorldMatrix.mul(vec4(pos, 1.0)).xyz.sub(su(U.detailOrigin)));
  const vMicroUv = micro ? varying(vec2(microCell(micro)).div(micro.cells)) : null;
  return Fn(() => {
    const digCuts = tab.add(U.digCuts, 'vec4'), digCutN = su(U.digCutN, 'int');
    Loop(8, ({ i }) => {
      If(i.greaterThanEqual(digCutN), () => { Break(); });
      const dc = vPosW.xz.sub(digCuts.element(i).xy).toVar();
      If(dot(dc, dc).lessThan(digCuts.element(i).z.mul(digCuts.element(i).z)), () => { Discard(); });
    });
    const w = texture(T.masks, vUv).rgb.toVar();
    const road = texture(T.roads, vUv).r.toVar();
    w.mulAssign(smoothstep(0.55, 0.75, road).oneMinus());
    const trail = smoothstep(0.03, 0.4, road).mul(step(0.54, road).oneMinus()).toVar();
    const photo = texture(T.map, vUv).rgb.toVar();
    const c = G.groundRecolour(photo, w, vUv, smoothstep(0.55, 0.75, road)).toVar();
    const coverTex = texture(T.canopyMap, vUv).toVar();
    const wRip = coverTex.a.mul(smoothstep(0.55, 0.75, road).oneMinus()).toVar();
    If(wRip.mul(u('ripOn')).mul(u('ripMix')).greaterThan(0.0), () => {
      const rr = u('ripTint').div(max(u('ripRef'), vec3(0.01))).toVar(); rr.divAssign(max(dot(rr, G_LUMA), 0.05));
      c.assign(mix(c, c.mul(rr).mul(u('ripDark')), wRip.mul(u('ripMix'))));
    });
    c.assign(mix(c, c.mul(vec3(0.74, 0.68, 0.6)).add(vec3(0.04, 0.032, 0.022)), trail.mul(0.8)));
    c.assign(G.groundWater(c, vUv));
    const cPre = c.toVar();
    const cov3 = coverTex.rgb.mul(2.55).toVar();
    const cov = cov3.rg;
    const dist = distance(vPosW, cameraPosition).toVar();
    const dpx = dFdx(vPosW).toVar(), dpy = dFdy(vPosW).toVar();
    // on the micro patch the material rules read the surface's normal beneath the relief (nMac) and the lighting the
    // surface's slope plus the relief's gradient (mcNrm), as the GLSL's MICRO_PATCH branch
    const nMac = normalize(vNormalW).toVar();
    const nGeo = (micro ? normalize(nMac.div(max(nMac.y, 0.05)).add(Fn(() => { const mg = texture(micro.nrm, MCDIAG === 'flip' ? vec2(vMicroUv.x, vMicroUv.y.oneMinus()) : vMicroUv).rg; return vec3(mg.x.negate(), 0.0, mg.y); })())) : nMac).toVar();
    const nL = nGeo.toVar();
    // ?mcdiag=pos|ngeo|nmac|uv|rel|dpx on the micro patch: that intermediate as the colour (a diagnostic, docs/webgpu-port.md)
    if (micro && MCDBG[MCDIAG]) return vec4(MCDBG[MCDIAG]({ vPosW, nGeo, nMac, vUv, vRel, dpx }), 1.0);
    const foot = sqrt(length(dpx).mul(length(dpy))).toVar();
    if (GDIAG) {
      const P0 = vPosW.xz, dir0 = swardDir(P0, su(U.windDir)), pp = P0.sub(dir0.mul(gust(P0).sub(0.7)).mul(su(U.windStrength)).mul(0.05));
      const q0 = vec2(dot(pp, dir0), dot(pp, vec2(dir0.y.negate(), dir0.x))).div(vec2(0.75, 0.12));
      const G = { pos: () => lowBits(vPosW), dpx: () => lowBits(vec3(dpx.x, dpx.z, foot)), dir: () => lowBits(vec3(dir0, 0.0)),
        pp: () => lowBits(vec3(pp, 0.0)), q0: () => lowBits(vec3(q0, 0.0)) };
      if (G[GDIAG]) return vec4(G[GDIAG](), 1.0);
    }
    const fade = su(U.detailReady).mul(su(U.detailOn)).mul(smoothstep(40.0, 250.0, dist).oneMinus()).mul(smoothstep(2.5 / 40.0, 2.5 / 12.0, foot).oneMinus()).toVar();
    const mk = texture(st(U.detailMask), vUv).level(0.0).toVar();
    const slopeDeg = max(mk.r.mul(90.0), u('geoSlope').mul(degrees(acos(clamp(nMac.y, 0.0, 1.0))))).toVar();
    const curv = mk.g.mul(2.0).sub(1.0).toVar(), bare = mk.b.toVar(), tree = clamp(cov.r, 0.0, 1.0).toVar();
    const P = vPosW.xz;
    const bn = rnoise(P.add(11.0), float(0.8), float(3.1)).sub(0.5).toVar();
    const rock = max(smoothstep(24.0, 32.0, slopeDeg), max(smoothstep(0.35, 0.7, curv.negate()), smoothstep(0.7, 0.9, bare))).toVar();
    const pave = smoothstep(0.42, 0.68, road.add(bn.mul(0.22)).add(rnoise(P.add(3.3), float(2.4), float(0.9)).sub(0.5).mul(0.18))).toVar();
    const cliff = float(0.0).toVar(), lith = int(0).toVar(), sband = int(-1).toVar();
    if (!noCliff) {
      If(u('cliffSub').greaterThan(0.5), () => {
        const expo = texture(T.roads, vUv).level(0.0).g, slopeM = degrees(acos(clamp(nMac.y, 0.0, 1.0)));
        cliff.assign(smoothstep(0.15, 0.45, expo).mul(smoothstep(34.0, 48.0, slopeM)).mul(u('cliffOn')));
        If(cliff.greaterThan(0.0), () => { lith.assign(C.cliffLith(vPosW)); });
      }).Else(() => {
        const veg = max(max(tree, clamp(cov.g, 0.0, 1.0)), w.g.add(w.b));
        cliff.assign(smoothstep(42.0, 55.0, slopeDeg).mul(max(smoothstep(0.25, 0.6, veg).oneMinus(), smoothstep(58.0, 68.0, slopeDeg))).mul(u('cliffOn')));
        const pat = int(floor(mk.a.mul(3.0).add(0.5)));
        lith.assign(select(pat.equal(1), int(1), select(pat.equal(2), int(2), select(pat.equal(3), int(4), int(0)))));
      });
      If(lith.equal(10), () => { cliff.mulAssign(0.5); })
        .ElseIf(cliff.greaterThan(0.0).and(C.stratN.greaterThan(0)), () => {
          sband.assign(C.strataBand(vPosW));
          If(sband.greaterThanEqual(0), () => { lith.assign(int(C.stratBand.element(sband).w.add(0.5))); });
        });
    }
    const allRock = cliff.greaterThan(0.99).toVar();
    const swCov = float(0.0).toVar();
    const d = float(0.86).add(rnoise(P, float(0.35), float(2.0)).mul(0.14)).add(rnoise(P.add(6.3), float(1.45), float(9.1)).sub(0.5).mul(0.10)).toVar();
    If(dist.lessThan(420.0).and(u('groundFx').greaterThan(0.5)).and(allRock.not()), () => {
      const px = length(fwidth(P)).toVar();
      If(w.r.greaterThan(0.02), () => {
        const f1 = smoothstep(0.06, 0.16, px).oneMinus(), f2 = smoothstep(0.25, 0.6, px).oneMinus(), f3 = smoothstep(0.6, 1.4, px).oneMinus();
        const g1 = rnoise(P, float(0.6), float(0.22)), g2 = rnoise(P.add(3.7), float(1.9), float(0.8)), g3 = rnoise(P.add(9.1), float(1.1), float(2.6));
        d.mulAssign(float(1.0).add(w.r.mul(f1.mul(0.22).mul(g1.sub(0.5)).add(f2.mul(0.2).mul(g2.sub(0.5))).add(f3.mul(0.16).mul(g3.sub(0.5))))));
        const gs = clamp(gust(P).sub(0.7).div(0.55), -1.0, 1.0);
        d.mulAssign(float(1.0).add(gs.mul(0.06).mul(w.r).mul(smoothstep(320.0, 420.0, dist).oneMinus())));
      });
      If(u('swardOn').greaterThan(0.5).and(dist.lessThan(160.0)), () => {
        const herb = select(u('tuftGround').greaterThan(0.5), float(0.6), clamp(max(cov3.b, 0.3), 0.0, 1.0)).toVar(), thr = herb.oneMinus().mul(0.14).add(0.28).toVar();
        const open = smoothstep(thr.sub(0.06), thr.add(0.06), gBare(vec2(vPosW.x, vPosW.z.negate()))).toVar();
        const swW = smoothstep(0.05, 0.4, w.r.add(w.g.mul(0.5))).mul(tree.mul(0.6).oneMinus()).mul(rock.oneMinus()).mul(smoothstep(0.25, 0.6, bare).oneMinus()).mul(smoothstep(110.0, 160.0, dist).oneMinus()).toVar();
        If(u('tuftGround').greaterThan(0.5), () => { swW.mulAssign(smoothstep(0.02, 0.15, cov3.b).oneMinus()); });
        If(swW.greaterThan(0.01), () => {
          const s = swardPaint(U, c, P, foot, open.mul(0.6).add(0.4));
          c.assign(mix(c, s.col, swW)); swCov.assign(swW.mul(s.cov));
        });
      });
      If(w.b.greaterThan(0.02), () => {
        const f3 = smoothstep(0.35, 1.0, px).oneMinus();
        const m = rnoise(P, float(0.4), float(1.7)).mul(0.45).add(rnoise(P.add(5.1), float(2.3), float(0.75)).mul(0.35)).add(rnoise(P.add(2.3), float(1.3), float(3.9)).mul(0.2));
        d.mulAssign(float(1.0).add(w.b.mul(f3).mul(0.5).mul(m.sub(0.5))));
      });
    });
    c.mulAssign(mix(d, float(1.0).add(d.sub(1.0).mul(0.35)), fade));
    If(fade.greaterThan(0.0).and(allRock.not()), () => {
      const wt = [
        w.r.mul(tree.mul(0.8).oneMinus()),
        clamp(max(tree.mul(1.5), w.g.mul(0.5)), 0.0, 1.0),
        clamp(float(0.06).add(w.b.mul(0.7)).add(smoothstep(0.25, 0.6, bare)).add(smoothstep(0.15, 0.5, curv).mul(0.8)), 0.0, 1.0),
        rock,
      ].map(x => x.toVar());
      for (let i = 0; i < 3; i++) wt[i].mulAssign(rock.mul(0.8).oneMinus().mul(max(float(1.0).add((i < 2 ? bn.negate() : bn).mul(0.8)), 0.0)));
      wt[3].mulAssign(max(float(1.0).add(bn.mul(0.6)), 0.0));
      for (let i = 0; i < 4; i++) wt[i].mulAssign(pave.oneMinus());
      wt.push(pave.toVar());
      const wAt = k => select(k.equal(0), wt[0], select(k.equal(1), wt[1], select(k.equal(2), wt[2], select(k.equal(3), wt[3], wt[4]))));
      const i1 = int(0).toVar(); for (let i = 1; i < 5; i++) If(wt[i].greaterThan(wAt(i1)), () => { i1.assign(i); });
      const i2 = select(i1.equal(0), int(1), int(0)).toVar(); for (let i = 0; i < 5; i++) If(i1.notEqual(i).and(wt[i].greaterThan(wAt(i2))), () => { i2.assign(i); });
      const w3 = float(0.0).toVar(); for (let i = 0; i < 5; i++) If(i1.notEqual(i).and(i2.notEqual(i)), () => { w3.assign(max(w3, wt[i])); });
      const a1 = max(wAt(i1).sub(w3), 0.0).toVar(), a2 = max(wAt(i2).sub(w3), 0.0).toVar(), bb = a2.div(max(a1.add(a2), 1e-4)).toVar();
      const axA = int(1).toVar(), axB = int(1).toVar(), mSec = i2.toVar(), mB = bb.mul(smoothstep(0.819, 0.87, nMac.y)).toVar();
      If(nMac.y.lessThan(0.819), () => {
        const aw = max(abs(nMac).sub(0.5773), 0.0).toVar();
        axA.assign(select(aw.x.greaterThanEqual(aw.y).and(aw.x.greaterThanEqual(aw.z)), int(0), select(aw.y.greaterThanEqual(aw.z), int(1), int(2))));
        const r = vec3(select(axA.equal(0), float(-1.0), aw.x), select(axA.equal(1), float(-1.0), aw.y), select(axA.equal(2), float(-1.0), aw.z)).toVar();
        axB.assign(select(r.x.greaterThanEqual(r.y).and(r.x.greaterThanEqual(r.z)), int(0), select(r.y.greaterThanEqual(r.z), int(1), int(2))));
        const awAt = k => select(k.equal(0), aw.x, select(k.equal(1), aw.y, aw.z));
        mB.assign(awAt(axB).div(max(awAt(axA).add(awAt(axB)), 1e-4))); mSec.assign(i1);
      });
      const warp = DIAG.has('nowarp') ? vec2(0.0).toVar() : vec2(rnoise(P, float(0.7), float(19.0)), rnoise(P.add(17.3), float(2.1), float(23.0))).sub(0.5).mul(2.4)
        .add(vec2(rnoise(P.add(7.1), float(1.6), float(6.5)), rnoise(P.add(29.7), float(0.3), float(7.3))).sub(0.5).mul(1.0)).toVar();
      const s1 = D.dSample(i1, axA, vPosW, warp, dpx, dpy), s2 = D.dSample(mSec, axB, vPosW, warp, dpx, dpy);
      const a1c = s1.alb.toVar(), t1 = s1.tn.toVar(), a2c = s2.alb.toVar(), t2 = s2.tn.toVar();
      If(axA.equal(DIAG.has('noextra') ? 99 : 1), () => {
        const Qc = [vec2(0.454, 0.891), vec2(-0.891, 0.454)];   // mat2(0.454, 0.891, -0.891, 0.454)
        const q = m2(Qc, vPosW.xz).add(vec2(4.37, 2.91)).toVar();
        const qx = m2(Qc, dpx.xz), qy = m2(Qc, dpy.xz);
        const s1d = D.dSample(i1, int(1), vec3(q.x, vPosW.y, q.y), warp.yx, vec3(qx.x, dpx.y, qx.y), vec3(qy.x, dpy.y, qy.y));
        const t1d = s1d.tn.toVar();
        t1d.xy.assign(vec2(dot(t1d.xy, Qc[0]), dot(t1d.xy, Qc[1])));   // row vector times Q
        const sw = smoothstep(0.42, 0.58, rnoise(P.add(13.7), float(0.9), float(5.3))).toVar();
        a1c.assign(mix(a1c, s1d.alb, sw)); t1.assign(mix(t1, t1d, sw));
      });
      const O3 = su(U.detailOct3);
      const f3 = O3.z.mul(smoothstep(O3.x, O3.y, dist).oneMinus()).mul(smoothstep(0.2 / 40.0, 0.2 / 12.0, foot).oneMinus()).toVar();
      If(f3.greaterThan(0.0), () => {
        const s3 = D.dSample3(i1, axA, vRel, warp, dpx, dpy);
        const b3 = mix(vec3(1.0), s3.alb, f3).toVar(); a1c.mulAssign(b3); a2c.mulAssign(b3);
        const u3 = s3.tn.toVar();
        t1.xy.addAssign(u3.xy.mul(f3)); t2.xy.addAssign(u3.xy.mul(f3));
      });
      const con = mix(D.contrast.element(i1), D.contrast.element(mSec), mB);
      const m1 = rnoise(P.add(5.0), float(0.2), float(29.0)), m2n = rnoise(P.add(41.0), float(1.3), float(47.0));
      c.mulAssign(mix(vec3(1.0), mix(a1c, a2c, mB), fade.mul(con).mul(m1.mul(0.6).add(0.7)).mul(swCov.mul(0.6).oneMinus())).mul(mix(float(1.0), m2n.mul(0.2).add(0.9), fade)));
      const nd = normalize(mix(dToWorld(axA, t1, nGeo), dToWorld(axB, t2, nGeo), mB));
      nL.assign(normalize(mix(nGeo, nd, fade)));
    });
    c.assign(G.groundRefl(c));
    If(u('tuftGround').greaterThan(0.5).and(dist.lessThan(45.0)), () => {
      const near = smoothstep(12.0, 45.0, dist).oneMinus().toVar();
      const gapSoil = u('gapSoil'), gapLitter = u('gapLitter'), gapCrust = u('gapCrust'), gapTuft = u('gapTuft');
      If(gapSoil.a.greaterThanEqual(0.0), () => {
        const Tc = clamp(cov3.b, 0.0, 0.85).toVar(), Ac = Tc.oneMinus().toVar(), S = clamp(cov3.g, 0.0, 1.0).toVar(), A2 = max(Ac.sub(S), Ac.mul(0.15)).toVar();
        const R = min(max(gapSoil.a.sub(Tc).sub(S), 0.0), A2).toVar();
        const g3 = max(gapLitter.a.add(gapCrust.a).add(max(float(1.0).sub(gapSoil.a).sub(gapLitter.a).sub(gapCrust.a), 0.0)), 1e-3).toVar();
        const h = R.div(A2).toVar(), rest = h.oneMinus().toVar(), l = rest.mul(gapLitter.a).div(g3).toVar(), cr = rest.mul(gapCrust.a).div(g3).toVar(), bb = max(float(1.0).sub(h).sub(l).sub(cr), 0.0).toVar();
        const xn = vec2(vPosW.x, vPosW.z.negate()).toVar();
        const n = rnoise(xn, float(0.9), float(0.09)).mul(0.65).add(rnoise(xn.add(3.1), float(2.2), float(0.035)).mul(0.35)).toVar();
        const s1 = smoothstep(-0.03, 0.03, n.sub(gapQ(h))).toVar(), s2 = smoothstep(-0.03, 0.03, n.sub(gapQ(h.add(l)))).toVar(), s3 = smoothstep(-0.06, 0.06, n.sub(gapQ(h.add(l).add(cr)))).toVar();
        const Tt = Tc.mul(gapTuft.w).toVar(), Gt = select(dot(gapTuft.rgb, vec3(1.0)).greaterThan(0.0), gapTuft.rgb, mix(u('swardRoot'), u('swardTip'), 0.6)).toVar();
        const cP = G.groundRefl(cPre).toVar(), Uu = max(cP.sub(Gt.mul(Tt)).div(Tt.oneMinus()), cP.mul(0.3)).toVar(), herb = Uu.mul(n.mul(0.4).add(0.8)).toVar();
        const soilB = mix(gapSoil.rgb, gapLitter.rgb, 0.5).toVar();
        const bare3 = gapLitter.rgb.mul(s1.sub(s2)).add(gapCrust.rgb.mul(s2.sub(s3))).add(soilB.mul(s3)).toVar();
        const M = gapLitter.rgb.mul(l).add(gapCrust.rgb.mul(cr)).add(soilB.mul(bb)).div(max(h.oneMinus(), 1e-3)).toVar();
        const dR = clamp(dot(c, G_LUMA).div(max(dot(cP, G_LUMA), 1e-4)), 0.7, 1.35).toVar();
        const bl = float(1.0).toVar();
        If(s1.oneMinus().greaterThan(0.01), () => { bl.assign(gapBlades(U, P, foot)); });
        const lM = max(dot(M, G_LUMA), 1e-4).toVar(), l3 = dot(bare3, G_LUMA).toVar();
        const hue3 = mix(vec3(1.0), bare3.div(max(l3, 1e-4)).div(M.div(lM)), s1.mul(0.3)).toVar();
        const tf = smoothstep(0.004, 0.014, foot).oneMinus().toVar(), tex = float(1.0).toVar();
        If(tf.greaterThan(0.0).and(s1.greaterThan(0.01)), () => {
          const q = xn.div(0.015).toVar(), cq = floor(q).toVar(), fq = fract(q).sub(0.5).toVar(), hq = hash4(cq).toVar();
          const stone = step(hq.x, u('gapFrag')).mul(smoothstep(0.28, 0.4, length(fq.add(hq.yz.sub(0.5).mul(0.2)))).oneMinus()).toVar();
          const crumb = float(0.82).add(hq.w.mul(0.36)).sub(smoothstep(0.3, 0.5, max(abs(fq.x), abs(fq.y))).mul(0.12));
          const soilT = mix(crumb, hq.y.mul(0.5).add(0.75).mul(float(1.12).sub(clamp(fq.y.add(0.5), 0.0, 1.0).mul(0.5))), stone).div(0.98).toVar();
          const rim = float(1.0).sub(float(0.18 * 4.0).mul(s3).mul(s3.oneMinus()));
          const fd = normalize(u('windDir').add(vec2(0.3, -0.2))).toVar();
          const fib = vnoise(vec2(dot(xn, fd).mul(8.0), dot(xn, vec2(fd.y.negate(), fd.x)).mul(90.0))).mul(0.4).add(0.8);
          tex.assign(mix(float(1.0), mix(fib, soilT.mul(rim), s3.div(max(s1, 1e-3))), tf.mul(s1)));
        });
        const gap = herb.mul(s1.oneMinus()).mul(bl).add(Uu.mul(l3.div(lM)).mul(hue3).mul(tex));
        c.assign(mix(c, gap.mul(mix(float(1.0).add(dR.sub(1.0).mul(0.25)), float(1.0).add(dR.sub(1.0).mul(0.5)), s3)), near));
        nL.assign(normalize(mix(nL, nGeo, near.mul(0.6))));
      }).Else(() => {
        const k = clamp(cov3.b, 0.0, 0.85).toVar();
        const Gm = mix(u('swardRoot'), u('swardTip'), 0.6), soil = max(c.sub(Gm.mul(k)).div(k.oneMinus()), c.mul(0.3));
        c.assign(mix(c, soil, near));
      });
    });
    const bedSh = float(0.0).toVar(), bedSky = float(1.0).toVar();
    If(u('waterOn').greaterThan(0.5).and(dist.lessThan(90.0)), () => {
      const wpx = u('waterPx');
      const wp = vUv.mul(wpx).sub(0.5).toVar(), wf = fract(wp).toVar(), w0 = floor(wp).add(0.5).div(wpx).toVar(), we = vec2(float(1.0).div(wpx), 0.0).toVar();
      const v00 = texture(T.waterMap, w0).toVar(), v10 = texture(T.waterMap, w0.add(we.xy)).toVar(), v01 = texture(T.waterMap, w0.add(we.yx)).toVar(), v11 = texture(T.waterMap, w0.add(we.xx)).toVar();
      const WZ = v => mod(floor(v.r.mul(255.0).add(0.5)), 16.0);
      const WM = v => mod(floor(v.g.mul(255.0).add(0.5)), 8.0);
      const BIG = v => mod(floor(v.r.mul(255.0 / 16.0).add(0.01)), 8.0).greaterThanEqual(4.0);
      const HOV = v => float(128.0).sub(v.b.mul(255.0)).mul(0.02);
      const BEDF = v => select(WZ(v).equal(1.0).or(WZ(v).equal(2.0)).and(WM(v).greaterThanEqual(1.0).or(BIG(v))), float(1.0),
        select(BIG(v).and(WZ(v).equal(3.0).or(WZ(v).equal(4.0))).and(v.b.greaterThan(0.002)), smoothstep(0.4, 0.8, HOV(v)).oneMinus(), float(0.0)));
      const BANKF = v => select(WZ(v).equal(3.0).and(BIG(v)), float(1.0), float(0.0));
      const xn = vec2(vPosW.x, vPosW.z.negate()).toVar();
      const rag = rnoise(P, float(1.1), float(1.3)).sub(0.5).mul(0.4).add(vnoise(xn.mul(2.7)).sub(0.5).mul(0.2)).toVar();
      const bedW = smoothstep(0.35, 0.65, mix(mix(BEDF(v00), BEDF(v10), wf.x), mix(BEDF(v01), BEDF(v11), wf.x), wf.y).add(rag)).toVar();
      const bankW = smoothstep(0.35, 0.65, mix(mix(BANKF(v00), BANKF(v10), wf.x), mix(BANKF(v01), BANKF(v11), wf.x), wf.y).add(rag)).mul(bedW.oneMinus()).toVar();
      const wr = wf.add(rag.mul(1.5)).toVar();
      const wv = select(wr.x.lessThan(0.5), select(wr.y.lessThan(0.5), v00, v01), select(wr.y.lessThan(0.5), v10, v11)).toVar();
      const wm = WM(wv).toVar();
      If(wm.lessThan(1.0), () => { wm.assign(max(max(WM(v00), WM(v10)), max(WM(v01), WM(v11)))); });
      If(wm.lessThan(1.0), () => { wm.assign(3.0); });
      const WET = v => select(v.b.greaterThan(0.002).and(WZ(v).lessThanEqual(4.0)), mix(0.68, 0.9, smoothstep(-0.05, 0.4, HOV(v))), float(0.9));
      const wetB = WET(wv).toVar();
      const fadeB = smoothstep(60.0, 90.0, dist).oneMinus().toVar();
      If(bedW.add(bankW).mul(fadeB).greaterThan(0.0), () => {
        const bnB = fadeB.mul(bedW.add(bankW)).toVar(), wet = mix(wetB, 0.9, bankW.div(max(bedW.add(bankW), 1e-3))).toVar();
        const rockC = vec3(0.218, 0.199, 0.164), sand = vec3(0.20, 0.175, 0.14), silt = vec3(0.16, 0.145, 0.12);
        const bed = select(wm.lessThan(1.5), silt, sand.mul(vnoise(xn.mul(7.0)).mul(0.2).add(0.9)).mul(vnoise(xn.mul(41.0)).mul(0.16).add(0.92)));
        const gapSoil = u('gapSoil'), gapLitter = u('gapLitter');
        const bSoil = select(gapSoil.a.greaterThanEqual(0.0), gapSoil.rgb, c), bLit = select(gapSoil.a.greaterThanEqual(0.0), gapLitter.rgb, c.mul(0.9));
        const bank = mix(bSoil, bLit, vnoise(xn.mul(3.3)).mul(0.4).add(0.4)).mul(vnoise(xn.mul(17.0)).mul(0.2).add(0.9));
        const bc = mix(bank, bed, bedW.div(max(bedW.add(bankW), 1e-3))).toVar();
        const isBank = bankW.greaterThan(bedW).toVar();
        const scA = select(wm.lessThan(4.5), float(0.16), float(0.33)).toVar(), fA = select(isBank.or(wm.lessThan(3.5)), float(0.0), float(0.7)).toVar();
        const rB = select(wm.greaterThan(2.5).and(wm.lessThan(3.5)).and(isBank.not()), float(0.15), float(0.18)).toVar();
        const scB = select(wm.lessThan(2.5), float(0.02), float(0.05)).toVar(), fB = select(isBank, float(0.05), select(wm.lessThan(2.5), float(0.3), float(0.6))).toVar();
        const sunDir = su(U.sunDir);
        const sunH = normalize(vec2(sunDir.x, sunDir.z.negate()).add(vec2(1e-4, 0.0)));
        const shOff = sunH.mul(0.6).mul(length(sunDir.xz)).div(max(sunDir.y, 0.2)).toVar();
        const tA = smoothstep(scA.mul(0.08), scA.mul(0.25), foot).oneMinus().toVar(), tB = smoothstep(scB.mul(0.08), scB.mul(0.25), foot).oneMinus().toVar();
        If(max(max(HOV(v00), HOV(v10)), max(HOV(v01), HOV(v11))).lessThan(-0.5), () => { tA.assign(0.0); tB.assign(0.0); });
        If(wm.greaterThanEqual(2.0).or(isBank), () => {
          bc.assign(mix(bc, rockC.mul(0.85), fA.mul(tA.oneMinus()).add(fB.mul(tB.oneMinus()).mul(fA.mul(0.45).oneMinus())).mul(0.45)));
        });
        const stv = vec4(0.0).toVar(), sav = vec2(0.0).toVar(), tf = float(0.0).toVar();
        const V = normalize(vPosW.sub(cameraPosition)).toVar(); const vk = vec2(V.x, V.z.negate()).div(max(V.y.negate(), 1e-3)).toVar(); vk.mulAssign(min(1.0, float(2.5).div(max(length(vk), 1e-3))));
        If(fA.greaterThan(0.0).and(tA.greaterThan(0.0)), () => {
          const o = bedOctave(xn.add(3.7), scA, fA, 0.25, 0.37, shOff, vk);
          stv.assign(o.best); sav.assign(o.sa); tf.assign(tA);
        });
        If(stv.x.lessThanEqual(0.0).and(wm.greaterThanEqual(2.0).or(isBank)).and(tB.greaterThan(0.0)), () => {
          const o = bedOctave(xn, scB, fB, rB, float(0.6).sub(rB), shOff, vk);
          stv.assign(o.best); const sb = o.sa.toVar();
          sav.assign(select(stv.x.greaterThan(0.0), sb, max(sav, sb.mul(tB)))); tf.assign(tB);
        });
        If(stv.x.greaterThan(0.0), () => {
          const stone = smoothstep(0.0, 0.25, stv.x).mul(tf).toVar();
          const sc3 = rockC.mul(stv.y.mul(0.6).add(0.55)).mul(mix(vec3(1.0), vec3(1.06, 1.0, 0.92), fract(stv.y.mul(7.0))));
          bc.assign(mix(bc, sc3, stone));
          const nS = normalize(nGeo.mul(sav.x).add(vec3(stv.z, 0.0, stv.w.negate()))).toVar();
          nL.assign(normalize(mix(nL, nS, stone.mul(bnB))));
          bedSky.assign(mix(float(1.0), dot(nS, nGeo).mul(0.5).add(0.5), stone.mul(bnB)));
        }).Else(() => {
          nL.assign(normalize(mix(nL, nGeo, fadeB.mul(0.6).mul(bedW))));
          bedSh.assign(sav.x.mul(0.85).mul(bnB)); bedSky.assign(float(1.0).sub(sav.y.mul(0.35).mul(bnB)));
        });
        c.assign(mix(c, bc.mul(wet), bnB));
      });
    });
    const cliffW = float(0.0).toVar();
    if (!noCliff) {
      If(cliff.greaterThan(0.0), () => {
        const s = C.cliffShade(vPosW, nMac, dpx, dpy, lith, sband, dot(photo.mul(u('groundGain')), G_LUMA), foot);
        const cC = s.c.toVar(), nC = s.n.toVar();
        c.assign(mix(c, cC, cliff)); nL.assign(normalize(mix(nL, nC, cliff))); cliffW.assign(cliff);
      });
    }
    const cliffOld = smoothstep(33.0, 45.0, slopeDeg).mul(fade.mul(0.7).oneMinus()).mul(u('cliffOn').oneMinus()).toVar();
    If(cliffOld.greaterThan(0.0), () => {
      const along = normalize(vec2(nMac.z, nMac.x.negate()).add(vec2(1e-4, 0.0))).toVar();
      const fx = dot(P, along).toVar();
      const y0 = vPosW.y.add(rnoise(vec2(fx, vPosW.y), float(0.3), float(38.0)).sub(0.5).mul(9.0)).toVar();
      const l1 = rnoise(vec2(y0, 0.0), float(0.0), float(7.0)), l2 = rnoise(vec2(y0.add(3.1), 0.0), float(0.0), float(2.6));
      const l1u = rnoise(vec2(y0.add(0.5), 0.0), float(0.0), float(7.0)), l2u = rnoise(vec2(y0.add(3.6), 0.0), float(0.0), float(2.6));
      const ledge = l1.mul(0.65).add(l2.mul(0.35)).toVar(), dLedge = l1u.mul(0.65).add(l2u.mul(0.35)).sub(ledge);
      const streak = rnoise(vec2(fx, vPosW.y.mul(0.08)), float(0.0), float(1.4));
      c.mulAssign(float(1.0).add(cliffOld.mul(ledge.sub(0.5).mul(0.28).sub(streak.sub(0.5).mul(0.18)))));
      nL.assign(normalize(nL.sub(vec3(0.0, cliffOld.mul(4.0).mul(dLedge), 0.0))));
    });
    c.assign(G.groundWeather(c, nGeo.y, clamp(nGeo.z.negate().mul(3.0), 0.0, 1.0), clamp(cov.r, 0.0, 1.0)));
    const sunDir = su(U.sunDir);
    const geo = max(dot(nGeo, sunDir), 0.0).toVar();
    const bump = max(dot(nL, sunDir), 0.0).div(max(dot(nL, nGeo), 0.6));
    const diff = select(geo.greaterThan(0.0), mix(geo, bump, smoothstep(0.0, 0.12, geo)), float(0.0)).toVar();
    const sunVis = float(1.0).toVar();
    If(geo.greaterThan(0.0), () => { sunVis.assign(csmShadow(U, vPosW, nGeo, 1.0, 1.0, 1.0)); });
    const skyOcc = mix(float(1.0).sub(clamp(cov.r, 0.0, 1.0).mul(0.35)), float(1.0), cliffW);
    const light = su(U.sunLight).mul(diff).mul(cloudOnly(vPosW)).mul(sunVis).mul(bedSh.oneMinus())
      .add(mix(su(U.ambientGround), su(U.ambientSky), nGeo.y.mul(0.5).add(0.5)).mul(skyOcc).mul(G.groundContactAO(vPosW)).mul(bedSky));
    return vec4(atmosphereApply(c.mul(light).mul(0.3183099), vPosW, cameraPosition), 1.0);
  })();
}

// The chunks' node material. output 'material' (default): tone mapped and sRGB-encoded here, as the GLSL's
// tonemapping_fragment and colorspace_fragment do, for a renderer drawing straight onto its multisampled canvas
// (toneMapping NoToneMapping, outputColorSpace linear); 'pass': linear, for three's own output pass.
export function groundMaterial(U, { noCliff = false, output = 'material', micro = null } = {}) {
  const m = new MeshBasicNodeMaterial();
  m.name = micro ? 'groundMicro' : noCliff ? 'groundNoCliff' : 'ground';
  const col = groundFragment(U, { noCliff, micro });
  // the chunks' VERT: projectionMatrix * (viewMatrix * wp); the patch's MICRO_VERT: projectionMatrix * viewMatrix * wp, the
  // two matrices multiplied first. Each order kept: the clip position's last bits move the interpolated world position by
  // a float32 step, which the near ground's footprint terms magnify (docs/webgpu-port.md, "The eye-level ground on WebGPU,
  // traced")
  const wp = modelWorldMatrix.mul(vec4(micro ? microPosition(micro) : positionGeometry, 1.0));
  m.vertexNode = micro ? cameraProjectionMatrix.mul(cameraViewMatrix).mul(wp) : cameraProjectionMatrix.mul(cameraViewMatrix.mul(wp));
  if (GVERT === 'flip') { m.vertexNode = m.vertexNode.mul(vec4(1.0, -1.0, 1.0, 1.0)); m.side = THREE.BackSide; }
  if (GVERT === 'pv') m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(wp);
  // the patch's constant pull towards the camera (MicroPatch's material: polygonOffset 0, -2)
  if (micro) { m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = -2; }
  m.outputNode = output === 'material' && !(micro && MCDBG[MCDIAG]) && !GDIAG ? clientOutput(col) : col;
  m.depthFunc = GROUND_DEPTH;
  return m;
}
