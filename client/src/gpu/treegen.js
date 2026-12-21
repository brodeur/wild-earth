import {
  Fn, If, Loop, Break, float, vec2, vec3, vec4, mat3, abs, min, max, pow, clamp, step, mix, smoothstep, sin, fract, floor, dot,
  cross, length, normalize, sqrt, acos, select, dFdx, texture, cameraPosition,
} from 'three/tsl';
import { dFdy } from './flipy.js';
import { windUniforms } from '../wind.js';
import { CROWN_SWAY, CROWN_FLEX, WIND_TIERS, SLOPE_BEND_M, ROOT_LOD, BARK_HEX, BARK_POM } from '../treegen.js';
import { su } from './shared.js';
import { wNoise } from './wind.js';

// treegen.js's GLSL for the trees in TSL, over the same uniform objects (windUniforms, CROWN_SWAY, CROWN_FLEX): the
// wind (LEAF_WAVE_GLSL), the near cards' shimmer and sway (shimmerVertex), the trunk's slope bend, flare, roots and flex
// (trunkFlex), and the needle and bark lighting of the fragment. Each function builds the expression its GLSL namesake
// does, in the same order of operations; gpu/fnTest.js checks the wind's against the GLSL on a grid.
const time = () => su(windUniforms.time), wd = () => su(windUniforms.windDir), ws = () => su(windUniforms.windStrength);
const CS = () => su(CROWN_SWAY), CF = () => su(CROWN_FLEX);
const f1 = v => float(+v.toFixed(1));   // the GLSL prints WIND_TIERS and the like with toFixed(1)

// ---- LEAF_WAVE_GLSL
export const windMs = () => float(2.778).mul(pow(max(ws().sub(0.12), 0.0).div(0.3), 1.25));
export const windLeaves = () => smoothstep(f1(WIND_TIERS.leaves[0]), f1(WIND_TIERS.leaves[1]), windMs());
export const windRamp = (a, b, k) => pow(clamp(windMs().sub(a).div(float(b).sub(a)), 0.0, 1.0), k);
export const windLimbs = () => windRamp(f1(WIND_TIERS.limbs[0]), f1(WIND_TIERS.limbs[1]), 0.65);
export const windTrunks = () => windRamp(f1(WIND_TIERS.trunks[0]), f1(WIND_TIERS.trunks[1]), 0.75);
// the gust's slow wave at a world point (leafWave's `slow`, and the casters' and trunk flex's)
export const windSlow = wp => smoothstep(0.15, 0.75, wNoise(wp.xz.sub(wd().mul(time()).mul(4.0)).mul(0.045)));
// { wave, gate, slow }: GLSL leafWave's return value and its two out parameters
export function leafWave(wp, h) {
  const slow = windSlow(wp).toVar();
  const gate = windLeaves().mul(slow.add(slow.oneMinus().mul(0.5).mul(windLimbs())));
  const wave = sin(dot(wp.xz, wd()).sub(float(2.0).add(min(ws(), 0.6).mul(9.0)).mul(time())).mul(0.7).add(h.mul(1.6)));
  return { wave, gate, slow };
}
export function crownMicro(rel, rank) {
  const lam = CS().y.mul(float(1.0).add(min(ws(), 1.0).mul(1.5)));
  return float(0.5).add(sin(dot(rel.xz, wd()).sub(CS().z.mul(time())).mul(float(6.2831853).div(lam)).add(rank.sub(0.5).mul(CS().w))).mul(0.5));
}
// jit: a JS number (1 for a card or a leaf, 0 for a twig), as every GLSL caller passes a literal
export function crownSwayW(rel, micro, slow, rank, jit) {
  const t = time(), d = wd(), reach = min(1.0, length(rel).mul(0.125)).toVar();
  const a0 = CS().x.mul(windLimbs().add(windTrunks().mul(0.5))).mul(slow.mul(0.7).add(0.3)).mul(reach).toVar();
  const a = a0.mul(micro).toVar();
  const h = fract(rank.mul(37.7).add(0.13)).toVar();
  const J = jit === 1 ? CF().w : float(jit).mul(CF().w), F = jit === 1 ? CS().x : float(jit).mul(CS().x);
  const j = J.mul(a0).mul(sin(t.mul(h.mul(5.0).add(5.0)).add(h.mul(50.0)))).toVar();
  const f = F.mul(0.06).mul(windLeaves()).mul(slow.mul(0.5).add(0.5)).mul(reach).mul(sin(t.mul(h.mul(8.0).add(14.0)).add(h.mul(50.0)))).toVar();
  return vec3(d.x.mul(a.add(j)).sub(d.y.mul(j.mul(0.5).add(f))), a.mul(-0.25).add(f.mul(0.6)), d.y.mul(a.add(j)).add(d.x.mul(j.mul(0.5).add(f))));
}
export function crownFlexW(rel, slow, plantH) {
  const t = time(), d = wd();
  const rock = sin(t.mul(6.2831853).mul(CF().y).add(plantH.mul(6.2831853)));
  const tk = windTrunks().toVar();
  const lean = CF().x.mul(windLimbs().mul(0.25).add(tk.mul(3.0))).mul(slow.mul(0.6).add(0.4)).mul(float(1.0).add(CF().z.add(tk.mul(0.4)).mul(rock))).toVar();
  const y = max(rel.y, 0.0).toVar();
  const dd = lean.mul(y).mul(min(y, 6.0)).div(6.0).mul(min(1.0, length(rel.xz).mul(0.25)).mul(0.3).add(0.7)).toVar();
  return vec3(d.x.mul(dd), lean.mul(-0.5).mul(dd), d.y.mul(dd));
}
// transpose(mat3(M)) * d / (the squared lengths of M's columns): a world offset into the instance's own frame
// (I: the instance matrix's four columns, vec4)
export const crownLocal = (I, d) => vec3(dot(I[0].xyz, d), dot(I[1].xyz, d), dot(I[2].xyz, d))
  .div(vec3(dot(I[0].xyz, I[0].xyz), dot(I[1].xyz, I[1].xyz), dot(I[2].xyz, I[2].xyz)));
export function leafShimmer(wave, gate, h) {
  const s = max(wave, 0.0);
  return step(0.5, fract(h.mul(7.13))).mul(gate).mul(gate.mul(0.17).add(0.08)).mul(s.mul(s));
}
// the plant's hash (Hoskins hash33 of its position: vary's plantH)
export function plantHash(p) {
  const h = fract(p.xzx.mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
  h.addAssign(dot(h, h.yxz.add(33.33)));
  return fract(h.xxy.add(h.yxx).mul(h.zyx));
}
export const plantPhase = p => fract(dot(p.xz, vec2(0.1031, 0.1173)));

// ---- the near cards' vertex (canopyMaterial's vary block and shimmerVertex(k, sway = true)): the instance-local
// position moved by the crown's sway and flex, and the shimmer. Called inside a Fn. I: the instance columns; IM their
// mat4; t: the instance-local position (a var, moved in place); rank: leafRank. Returns vShim's value.
// mid: the mid cards (shimmerVertex's mid branch): no sway or jitter, only the whole crown's bow with its trunk in a gale
// (crownFlexW, when windTrunks() > 0)
export function shimmerSway(I, IM, t, rank, k, mid = false) {
  const base = I[3].xyz;
  const P = IM.mul(vec4(t, 1.0)).xyz.toVar(), R = P.sub(base).toVar();
  const h = fract(rank.mul(173.37).add(dot(base.xz, vec2(0.1031, 0.1173)))).toVar();
  const lw = leafWave(P, h), W = lw.wave.toVar(), S = lw.slow, C = crownMicro(R, rank).toVar();
  const G = lw.gate.toVar(); G.mulAssign(C.mul(0.6).add(0.7));
  if (mid) If(windTrunks().greaterThan(0.0), () => { t.addAssign(crownLocal(I, crownFlexW(R, S, plantPhase(base)))); });
  else t.addAssign(crownLocal(I, crownSwayW(R, C, S, rank, 1).add(crownFlexW(R, S, plantPhase(base)))));
  return float(+k.toFixed(2)).mul(smoothstep(900.0, 1300.0, P.distance(cameraPosition)).oneMinus()).mul(leafShimmer(W, G, h));
}

// ---- trunkFlex: the slope bend at the foot, the flare, the surface roots, then the wind's flex. Called inside a Fn.
// I, IM as above; t: the instance-local position (a var); rootT, slopeN: the attributes; camera: cameraPosition.
export function trunkBend(I, IM, t, rootT, slopeN, camera) {
  const rtS = rootT.sub(2.0).toVar(), rtF = select(rootT.lessThan(1.5), rootT, float(0.0)).toVar();
  const base = I[3].xyz;
  const ln = vec3(slopeN.x, sqrt(max(0.0, float(1.0).sub(dot(slopeN, slopeN)))), slopeN.y).toVar();
  const lnA = acos(clamp(ln.y, -1.0, 1.0)).toVar(), lnHB = f1(SLOPE_BEND_M), lnY = t.y.mul(length(I[1].xyz)).toVar();
  const lnTan = float(0.0).toVar(), lnDh = vec3(0.0).toVar();
  If(lnA.greaterThan(0.01).and(rtS.greaterThanEqual(0.0).or(rtF.greaterThan(0.0))), () => {
    lnTan.assign(length(ln.xz).div(max(ln.y, 0.35))); lnDh.assign(normalize(vec3(ln.x, 0.0, ln.z)));
  });
  If(rtS.greaterThanEqual(0.0), () => {   // a root: drawn on flat ground, fitted to the slope here
    const rtR = IM.mul(vec4(t, 1.0)).xyz.sub(base).toVar();
    const rtK = rtS.oneMinus().mul(rtS.oneMinus()).toVar(), rtD = float(0.5).mul(lnHB).mul(sin(lnA)).toVar();
    const rtP = rtR.xz.sub(lnDh.xz.mul(rtD).mul(rtK)).toVar();
    const rtU = dot(rtP, lnDh.xz).toVar();
    rtP.subAssign(lnDh.xz.mul(max(rtU, 0.0)).mul(float(1.0).sub(float(1.0).div(lnTan.mul(0.4).add(1.0)))));
    const rtG = dot(rtP, lnDh.xz).negate().mul(lnTan).sub(rtS.mul(rtS).mul(0.08).mul(lnTan).mul(length(rtR.xz))).toVar();
    const rtFar = smoothstep(f1(ROOT_LOD[0]), f1(ROOT_LOD[1]), camera.distance(base)).toVar();
    t.addAssign(crownLocal(I, vec3(rtP.x, rtR.y.add(0.3).add(rtG.mul(rtK.oneMinus())).sub(rtFar.mul(length(I[0].xyz))), rtP.y).sub(rtR)));
    If(rtFar.greaterThanEqual(1.0), () => { t.assign(vec3(0.0)); });
  }).Else(() => {
    If(lnA.greaterThan(0.01).and(rtF.greaterThan(0.0)), () => {   // the flare
      const fxR = IM.mul(vec4(t, 1.0)).xyz.sub(base).toVar();
      const fxU = dot(fxR.xz.sub(I[1].xz.mul(t.y)), lnDh.xz).toVar(), fxK = rtF.mul(rtF).toVar();
      t.addAssign(crownLocal(I, vec3(0.0, float(0.7).mul(min(fxU, 0.0)).mul(lnTan).mul(fxK), 0.0)
        .add(vec3(lnDh.x, lnTan.negate(), lnDh.z).mul(float(0.2).mul(max(fxU, 0.0)).mul(fxK).mul(lnTan)))));
    });
    If(lnA.greaterThan(0.01).and(lnY.lessThan(lnHB)), () => {   // the bend
      const lnUp = vec3(0.0, 1.0, 0.0), lnH = normalize(vec3(ln.x, 0.0, ln.z)).toVar();
      const lnD = float(0.5).mul(lnHB).mul(sin(lnA)).toVar(), lnT = clamp(lnY.div(lnHB), 0.0, 1.0).toVar();
      const lnP0 = lnD.negate().mul(lnH).add(lnUp.mul(lnD.mul(length(ln.xz)).div(max(ln.y, 0.05)))).toVar(), lnP1 = lnUp.mul(lnHB);
      const lnL = length(lnP1.sub(lnP0)).toVar(), lnT2 = lnT.mul(lnT).toVar(), lnT3 = lnT2.mul(lnT).toVar();
      const lnC = lnT3.mul(2.0).sub(lnT2.mul(3.0)).add(1.0).mul(lnP0)
        .add(lnT3.sub(lnT2.mul(2.0)).add(lnT).mul(lnL).mul(ln))
        .add(lnT2.mul(3.0).sub(lnT3.mul(2.0)).mul(lnP1))
        .add(lnT3.sub(lnT2).mul(lnL).mul(lnUp)).toVar();
      const lnW = lnA.mul(float(1.0).sub(lnT2.mul(3.0).sub(lnT3.mul(2.0)))).toVar();
      const lnAx = normalize(cross(lnUp, ln)).toVar();
      const lnR = IM.mul(vec4(t, 1.0)).xyz.sub(base).toVar(), lnOff = lnR.sub(I[1].xyz.mul(t.y)).toVar();
      const lnCo = lnW.cos().toVar(), lnSi = lnW.sin().toVar();
      const lnO2 = lnOff.mul(lnCo).add(cross(lnAx, lnOff).mul(lnSi)).add(lnAx.mul(dot(lnAx, lnOff)).mul(lnCo.oneMinus()));
      t.addAssign(crownLocal(I, lnC.add(lnO2).sub(lnR)));
    });
  });
  // the wind's flex: the roots hold, the flare from held at its foot to the trunk's at its top
  const flP = IM.mul(vec4(t, 1.0)).xyz.toVar(), flR = flP.sub(base).toVar();
  const flS = windSlow(flP).toVar();
  t.addAssign(select(rtS.greaterThanEqual(0.0), float(0.0), rtF.oneMinus()).mul(crownLocal(I, crownFlexW(flR, flS, plantPhase(base)))));
}

// ---- the needle cards' normal and thin-ness (canopyMaterial's needle block; needleFade is 1: the fragment shader is
// compiled without USE_INSTANCING, so its distance fade never applies, as in the WebGL client). Inside a Fn.
// Returns { normal, thin }.
export function needleNormal(n0, vView, vUv, aux, light) {
  const nAux = texture(aux, vUv).toVar();
  const q0 = dFdx(vView.negate()).toVar(), q1 = dFdy(vView.negate()).toVar();
  const s0 = dFdx(vUv).toVar(), s1 = dFdy(vUv).toVar();
  const det = s0.x.mul(s1.y).sub(s1.x.mul(s0.y)), sg = select(det.lessThan(0.0), float(-1.0), float(1.0)).toVar();
  const cT = q0.mul(s1.y).sub(q1.mul(s0.y)).mul(sg).toVar(), cB = q1.mul(s0.x).sub(q0.mul(s1.x)).mul(sg).toVar();
  const cN = cross(cT, cB);
  const nN = nAux.xyz.mul(2.0).sub(1.0).toVar();
  const nW = nN.x.mul(normalize(cT.add(1e-9))).add(nN.y.mul(normalize(cB.add(1e-9)))).add(nN.z.mul(normalize(cN.add(1e-9))));
  return { normal: normalize(mix(n0, nW, light.x)), thin: smoothstep(0.1, float(0.1).add(light.w), nAux.a) };
}

// ---- the bark (BARK_FRAG_COMMON, BARK_FRAG_MAP; barkNear is 1: compiled without USE_INSTANCING, as the needle fade)
export function barkHash2(p) {
  const q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(q).mul(43758.5453));
}
export function barkH3(p0) {
  const p = fract(p0.mul(0.3183099).add(0.1)).mul(17.0).toVar();
  return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
}
export function barkVN(x) {
  const i = floor(x).toVar(), f0 = fract(x), f = f0.mul(f0).mul(float(3.0).sub(f0.mul(2.0))).toVar();
  const h = (a, b, c) => barkH3(i.add(vec3(a, b, c)));
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y),
    mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
}
// The bark's colour, its shadowing and its height, for barkW > 0 (a var `col` is multiplied in place, as diffuseColor.rgb).
// Inside a Fn. o: { vUv, vView, vNormal, vBarkI, barkW, diffuseR, map, nrm, barkSp, barkWx, sunView, viewMatrix, camera,
// s0, s1, q0, q1 } (the derivatives taken by the caller in uniform control flow, as WGSL requires).
// Returns { shadow, ht } (vars).
export function barkSurface(col, o) {
  const shadow = float(1.0).toVar(), ht = float(0.75).toVar(), moss = float(0.0).toVar();
  const { s0, s1 } = o;
  If(o.barkW.greaterThan(0.0), () => {
    const bDist = length(o.vView).toVar(), bUv = o.vUv.add(o.vBarkI.xy.mul(13.0)).toVar();
    const hs = bUv.mul(+BARK_HEX.toFixed(2)), sk = vec2(hs.x.sub(hs.y.mul(0.57735027)), hs.y.mul(1.15470054)).toVar(), bid = floor(sk).toVar();
    const tq = vec3(fract(sk), 0.0).toVar(); tq.z.assign(float(1.0).sub(tq.x).sub(tq.y));
    const hw = vec3().toVar(), v1 = vec2().toVar(), v2 = vec2().toVar(), v3 = vec2().toVar();
    If(tq.z.greaterThan(0.0), () => { hw.assign(vec3(tq.z, tq.y, tq.x)); v1.assign(bid); v2.assign(bid.add(vec2(0.0, 1.0))); v3.assign(bid.add(vec2(1.0, 0.0))); })
      .Else(() => { hw.assign(vec3(tq.z.negate(), tq.y.oneMinus(), tq.x.oneMinus())); v1.assign(bid.add(vec2(1.0))); v2.assign(bid.add(vec2(1.0, 0.0))); v3.assign(bid.add(vec2(0.0, 1.0))); });
    const o1 = barkHash2(v1).toVar(), o2 = barkHash2(v2).toVar(), o3 = barkHash2(v3).toVar();
    const oD = select(hw.x.greaterThanEqual(hw.y).and(hw.x.greaterThanEqual(hw.z)), o1, select(hw.y.greaterThanEqual(hw.z), o2, o3)).toVar();
    const pOff = vec2(0.0).toVar();
    const pomK = smoothstep(+BARK_POM[0].toFixed(1), +BARK_POM[1].toFixed(1), bDist).oneMinus().mul(step(0.0005, o.barkSp.z)).toVar();
    const tg = uv => texture(o.nrm, uv).grad(s0, s1);
    If(pomK.greaterThan(0.0), () => {
      const bN = normalize(o.vNormal).toVar(), bV = normalize(o.vView).toVar();
      const q0 = o.q0, q1 = o.q1, q1p = cross(q1, bN).toVar(), q0p = cross(bN, q0).toVar();
      const det = dot(q0, q1p).toVar();
      If(abs(det).greaterThan(1e-14), () => {
        const gU = q1p.mul(s0.x).add(q0p.mul(s1.x)).div(det).toVar(), gV = q1p.mul(s0.y).add(q0p.mul(s1.y)).div(det).toVar();
        const vn = max(dot(bV, bN), 0.15).toVar();
        const dT = bV.sub(dot(bV, bN).mul(bN)).negate().div(vn).toVar();
        const dUv = vec2(dot(gU, dT), dot(gV, dT)).mul(o.barkSp.z).mul(pomK).toVar(), uD = bUv.add(oD).toVar(), uc = uD.toVar(), uPrev = uD.toVar();
        const cur = float(1.0).toVar(), cPrev = float(1.0).toVar(), hPrev = float(1.0).toVar(), hc = tg(uc).a.toVar();
        const nL = floor(mix(12.0, 6.0, vn)).toVar(), dL = float(1.0).div(nL).toVar();
        Loop({ start: 0, end: 12, type: 'int', condition: '<' }, ({ i }) => {
          If(hc.greaterThanEqual(cur).or(float(i).greaterThanEqual(nL)), () => { Break(); });
          uPrev.assign(uc); hPrev.assign(hc); cPrev.assign(cur); cur.subAssign(dL); uc.assign(uD.add(dUv.mul(cur.oneMinus()))); hc.assign(tg(uc).a);
        });
        const da = hc.sub(cur).toVar(), db = hPrev.sub(cPrev).toVar(), tt = clamp(da.div(da.sub(db).add(1e-5)), 0.0, 1.0).toVar();
        uc.assign(mix(uc, uPrev, tt)); pOff.assign(uc.sub(uD));
        const hHit = mix(hc, hPrev, tt).toVar();
        const bL = o.sunView, lnd = dot(bL, bN).toVar();
        If(lnd.greaterThan(0.02), () => {
          const lT = bL.sub(lnd.mul(bN)).div(max(lnd, 0.15)).toVar();
          const lUv = vec2(dot(gU, lT), dot(gV, lT)).mul(o.barkSp.z).mul(pomK).toVar();
          const occ = float(0.0).toVar();
          If(hHit.lessThan(0.92), () => {
            for (let k = 1; k <= 4; k++) {
              const dh = hHit.oneMinus().mul(k).div(4.0);
              occ.assign(max(occ, tg(uc.add(lUv.mul(dh))).a.sub(hHit).sub(dh).mul(8.0)));
            }
          });
          shadow.assign(float(1.0).sub(clamp(occ, 0.0, 1.0).mul(0.8).mul(pomK)));
        });
      });
    });
    // a tap whose hex weight is negligible is not fetched
    const hw4 = hw.mul(hw).mul(hw).mul(hw).toVar(); hw4.divAssign(max(max(hw4.x, hw4.y), max(hw4.z, 1e-6)));
    const c1 = vec4(0.0).toVar(), c2 = vec4(0.0).toVar(), c3 = vec4(0.0).toVar(), n1 = vec4(0.0).toVar(), n2 = vec4(0.0).toVar(), n3 = vec4(0.0).toVar();
    const tap = (w, c, n, off) => If(w.greaterThan(0.02), () => { c.assign(texture(o.map, bUv.add(off).add(pOff)).grad(s0, s1)); n.assign(tg(bUv.add(off).add(pOff))); }).Else(() => { w.assign(0.0); });
    tap(hw4.x, c1, n1, o1); tap(hw4.y, c2, n2, o2); tap(hw4.z, c3, n3, o3);
    const wt = hw4.mul(vec3(n1.a, n2.a, n3.a).add(0.1)).toVar(); wt.divAssign(max(max(wt.x, wt.y), max(wt.z, 1e-6)));
    wt.assign(wt.mul(wt).mul(wt).mul(wt)); wt.divAssign(max(dot(wt, vec3(1.0)), 1e-5));
    const sampled = c1.rgb.mul(wt.x).add(c2.rgb.mul(wt.y)).add(c3.rgb.mul(wt.z)).toVar();
    const nrmS = n1.mul(wt.x).add(n2.mul(wt.y)).add(n3.mul(wt.z)).toVar(); ht.assign(nrmS.a);
    col.mulAssign(mix(vec3(float(1.0).div(max(0.05, o.diffuseR))), sampled, o.barkW));
    // moss on the north side and the foot, in the fissures first; lichen rosettes on the plates
    const nv = normalize(o.vNormal);
    const bPw = o.camera.add(vec4(o.vView.negate(), 0.0).mul(o.viewMatrix).xyz).toVar(), bNw = normalize(vec4(nv, 0.0).mul(o.viewMatrix).xyz).toVar();
    const bAbove = bPw.y.sub(o.vBarkI.z).toVar(), clim = o.barkWx.z;
    const any = o.barkSp.x.add(o.barkSp.y).greaterThan(0.0);
    const bn1 = select(any, barkVN(bPw.mul(4.0)), float(0.0)).toVar(), bn2 = select(any, barkVN(bPw.mul(13.0).add(3.7)), float(0.0)).toVar();
    const grain = dot(sampled, vec3(0.33)).toVar();
    If(o.barkSp.x.greaterThan(0.0), () => {
      const mossA = o.barkSp.x.mul(clim.mul(0.6).add(0.4)).mul(smoothstep(-0.5, 0.75, bNw.z.negate()).mul(0.8).add(0.2)).mul(float(1.0).sub(smoothstep(0.3, 3.0, bAbove).mul(0.55)))
        .mul(smoothstep(-0.6, 0.2, bNw.y).mul(0.4).add(0.6)).mul(float(1.0).add(smoothstep(0.35, 0.85, bNw.y).mul(0.4).mul(smoothstep(0.2, 1.5, bAbove).oneMinus())));
      moss.assign(smoothstep(0.3, 0.5, mossA.mul(bn1.mul(0.6).add(bn2.mul(0.4)).mul(1.1).add(0.5)).add(ht.oneMinus().mul(0.25))).mul(o.barkW));
      const mossC = mix(vec3(0.2, 0.17, 0.08), vec3(0.11, 0.26, 0.035), o.barkWx.y).mul(fract(grain.mul(7.0).add(bn2.mul(3.0))).mul(0.45).add(0.7));
      col.assign(mix(col, mossC, moss));
    });
    If(o.barkSp.y.greaterThan(0.0), () => {
      const lich = clim.mul(0.5).add(0.5).mul(smoothstep(0.62, 0.68, bn2.mul(bn1.mul(0.5).add(0.75)).add(o.barkSp.y.mul(0.18)))).mul(smoothstep(0.3, 0.5, ht)).mul(o.barkW).mul(moss.oneMinus());
      col.assign(mix(col, vec3(0.36, 0.4, 0.33).mul(grain.mul(0.3).add(0.85)), lich.mul(0.85)));
    });
    const bw = o.barkWx.x.mul(o.barkW).toVar();
    If(bw.greaterThan(0.0), () => {
      const l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col.assign(mix(col, max(mix(vec3(l), col, 1.25), 0.0).mul(ht.mul(0.15).add(0.45)), bw));
    });
  }).Else(() => { col.mulAssign(float(1.0).div(max(0.05, o.diffuseR))); });
  return { shadow, ht };
}
// three's getTangentFrame (normal_fragment_begin, USE_NORMALMAP_TANGENTSPACE without tangents): [T, B, N]
export function tangentFrame(q0, q1, st0, st1, N) {
  const q1perp = cross(q1, N).toVar(), q0perp = cross(N, q0).toVar();
  const T = q1perp.mul(st0.x).add(q0perp.mul(st1.x)).toVar(), B = q1perp.mul(st0.y).add(q0perp.mul(st1.y)).toVar();
  const det = max(dot(T, T), dot(B, B)).toVar();
  const scale = select(det.equal(0.0), float(0.0), det.inverseSqrt());
  return mat3(T.mul(scale), B.mul(scale), N);
}
