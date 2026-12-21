import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, Discard, float, vec2, vec3, vec4, attribute, varyingProperty, positionGeometry, positionLocal, cameraPosition, cameraProjectionMatrix,
  cameraViewMatrix, modelWorldMatrix, texture, normalize, dot, max, min, clamp, mix, smoothstep, distance, length, fract,
  sin, floor, abs, exp, cross, select, saturate, dFdx, fwidth, frontFacing,
} from 'three/tsl';
import { dFdy } from './flipy.js';
import { uniforms as atmo } from '../atmosphere.js';
import { windUniforms } from '../wind.js';
import { SPECIES } from '../trees.js';
import { LEAF_Q, LEAF_SIZE_M } from '../treegen.js';
import { su, st } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { leafWave, crownMicro, crownSwayW, crownFlexW, crownLocal, leafShimmer, windLeaves } from './treegen.js';
import { treeLights, ditherN } from './vegetation.js';

// The close tier's leaf level (treegen.js leafMaterial, docs/webgpu-port.md, "The leaf level") on a node material: the
// client's own Vegetation chooses the trees that draw leaves (updateLeaves), builds their geometry (leafGeometrySteps:
// one quad per leaf, the leaves as instance attributes) and gives each a Mesh from its pool with the close instance's
// matrix; only the material is replaced. What it compiles, written out: leafMaterial's chain (the atlas tile's uv, the
// leaf's own frame from lC, lA, lN, lS, its flutter about its base by leafWave and a tremble, the crown's sway and flex
// as the card it replaces, the shimmer, the per-plant tint and leaf-out rank, the face normal mixed with the leaf's own,
// the veins within 6 m, the leaf's light RE_Direct_Leaf and, for a two-sided species, the hemisphere through the back
// face), lodPatch's 'leaf' role with the fade (collapsed past leafR + band + 1 m of the close eye; the pixels kept by the
// dither, or by the plant's root hash for a shrub, at the fragment's share of the band), patchLambert (the cloud and sun
// shadows on the direct light, the aerial perspective), alpha to coverage, and the client's output transform.
// The normal as the game compiles it: the leaf geometry has no `normal` attribute, so three's WebGLPrograms sets
// FLAT_SHADED on the Lambert material (flatShading: no normal attribute and no normal map), and normal_fragment_begin takes
// the face normal from the screen derivatives of vViewPosition; lM (the crown normal leafGeometrySteps writes) and
// leafMaterial's objectNormal are then unused, and LEAF_NORMAL_K mixes the flat normal with the leaf's face, not the
// crown's. Ported as compiled (docs/webgpu-port.md, "The leaf level"; whether the game meant it is Aaron's call).
const RECIPROCAL_PI = 0.3183098861837907;
const LEAF_TILE = 128, LEAF_PAD = 4;   // treegen.js's (not exported): the atlas's tiles and their inset
const KEYS = new Set(['leafLevel', 'texScale', 'gain', 'off', 'leafOn', 'leafVar', 'leafBase', 'leafLight', 'leafTint', 'leafTrans', 'leafVein']);
const refs = new WeakMap();
const ref = (o, k) => { let m = refs.get(o); if (!m) refs.set(o, m = {}); return m[k] ||= { get value() { return o[k]; } }; };
const hemi = N => mix(su(atmo.ambientGround), su(atmo.ambientSky), dot(N, su(treeLights.upView)).mul(0.5).add(0.5));
const worldNormal = N => normalize(vec4(N, 0.0).mul(cameraViewMatrix).xyz);
const lum = c => dot(c, vec3(0.2126, 0.7152, 0.0722));
const OUTSIDE = vec4(2.0, 2.0, 2.0, 1.0);
// GLSL normalMatrix * n (the inverse transpose of the model-view's 3x3): the model matrix is the close instance's, a
// rotation times a scale per column (vegetation.js copyClose's fit), so its inverse transpose is each column over its
// squared length (gpu/vegetation.js viewNormal); then the view's rotation. I: the model matrix's four columns
const viewDir = (I, n) => cameraViewMatrix.mul(vec4(I[0].xyz.mul(n.x.div(dot(I[0].xyz, I[0].xyz))).add(I[1].xyz.mul(n.y.div(dot(I[1].xyz, I[1].xyz))))
  .add(I[2].xyz.mul(n.z.div(dot(I[2].xyz, I[2].xyz)))), 0.0)).xyz;

export function leafLevel(src, spec, L) {
  const U = src.userData;
  for (const k of Object.keys(U)) if (!KEYS.has(k)) throw new Error(`gpu/leaves: leaf uniform ${k} not ported`);
  if (!src.map || !src.alphaToCoverage || src.side !== THREE.DoubleSide) throw new Error('gpu/leaves: the leaf level is ported two-sided with a map and alpha to coverage');
  const key = src.customProgramCacheKey(), whole = !!spec.shrub, two = !!U.leafTrans, veins = !!src.defines?.LEAF_VEINS;
  if (!key.includes('|lod-leaf-fade')) throw new Error(`gpu/leaves: lodPatch's leaf role with the fade expected (${key})`);
  if (whole !== key.includes('-whole')) throw new Error(`gpu/leaves: the whole-plant hand-over (${key}) disagrees with spec.shrub`);
  if (two !== key.includes('-two')) throw new Error(`gpu/leaves: the two-sided light (${key}) disagrees with leafTrans`);
  const F = spec.foliage, cv = F.color_var || [0, 0];
  const vUv = varyingProperty('vec2', 'vMapUv'), vView = varyingProperty('vec3', 'vViewPosition'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vCol = varyingProperty('vec3', 'vLeafCol'), vNv = varyingProperty('vec3', 'vLeafNv'), vRank = varyingProperty('float', 'vLeafRank'), vShim = varyingProperty('float', 'vShim');
  const vQ = varyingProperty('vec2', 'vLeafQ'), vSdV = varyingProperty('vec3', 'vLeafSdV'), vAxV = varyingProperty('vec3', 'vLeafAxV');
  const vLodH = varyingProperty('float', 'vLodH'), vLodD = varyingProperty('float', 'vLodD');
  const m = new MeshBasicNodeMaterial(); m.side = THREE.DoubleSide; m.alphaToCoverage = true; m.name = `gpu leaf level${two ? ' two' : ''}${veins ? ' veins' : ''}${whole ? ' whole' : ''}`;
  m.forceSinglePass = true;   // (a ShaderMaterial-like one pass; the GLSL's Lambert is DoubleSide in one pass too)
  m.setupPosition = () => positionLocal;
  m.color = src.color.clone(); m.userData = U;   // the season's colour (applySeasonSteps sets the material's color) and every uniform shared
  const T = LEAF_TILE, W = 2 * T, PD = LEAF_PAD;
  m.vertexNode = Fn(() => {
    const p = positionGeometry, M = modelWorldMatrix, I = [M.element(0), M.element(1), M.element(2), M.element(3)], base = I[3].xyz;
    const lC = attribute('lC', 'vec4'), lA = attribute('lA', 'vec4'), lN = attribute('lN', 'vec4'), lS = attribute('lS', 'vec4'), lK = attribute('lK', 'vec4');
    const t = floor(lS.w.mul(3.0).add(0.5)).toVar(), tx = t.mod(2.0), ty = floor(t.mul(0.5));
    vUv.assign(vec2(tx.mul(T).add(PD).add(p.x.mul(0.5).add(0.5).mul(T - 2 * PD)).div(W), float(1.0).sub(ty.mul(T).add(PD).add(float(1.0).sub(p.y).mul(T - 2 * PD)).div(W))));
    const ax = normalize(lA.xyz).toVar(), no = normalize(lN.xyz).toVar(), sd = cross(ax, no).toVar();
    const lf = lS.x.mul(LEAF_SIZE_M), lb = lS.y.mul(LEAF_SIZE_M), hw = lS.z.mul(LEAF_SIZE_M);
    const tr = lC.xyz.mul(+(1 / LEAF_Q).toFixed(8)).add(sd.mul(p.x.mul(hw))).add(ax.mul(select(p.y.greaterThan(0.5), lf, lb.negate()))).toVar();
    if (veins) { vQ.assign(p.xy); vSdV.assign(viewDir(I, sd)); vAxV.assign(viewDir(I, ax)); }
    const pH = fract(base.xzx.mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
    const h = lC.w.div(65534.0).add(0.5).toVar(), rank = lA.w.mul(0.5).add(0.5).toVar();
    const P = M.mul(vec4(tr, 1.0)).xyz.toVar(), R = P.sub(base).toVar();
    const lw = leafWave(P, h), wv = lw.wave.toVar(), S = lw.slow.toVar(), C = crownMicro(R, rank).toVar();
    const G = lw.gate.toVar(); G.mulAssign(C.mul(0.6).add(0.7));
    const WL = windLeaves().toVar(), time = su(windUniforms.time);
    const a = G.mul(0.4).add(0.06).mul(0.8).mul(WL).mul(wv).add(float(0.03).mul(WL).mul(sin(time.mul(h.mul(4.0).add(5.0)).add(h.mul(40.0)))));
    tr.addAssign(no.mul(p.y.mul(lf.add(lb)).mul(a)));
    tr.addAssign(crownLocal(I, crownSwayW(R, C, S, rank, 1).add(crownFlexW(R, S, fract(dot(base.xz, vec2(0.1031, 0.1173)))))));
    vShim.assign(leafShimmer(wv, G, h));
    pH.addAssign(dot(pH, pH.yxz.add(33.33))); pH.assign(fract(pH.xxy.add(pH.yxx).mul(pH.zyx)));
    const pV = float(1.0).add(float(+(2 * cv[0]).toFixed(4)).mul(pH.x.sub(0.5))), pS = float(+(2 * cv[1]).toFixed(4)).mul(pH.y.sub(0.5)).toVar();
    vCol.assign(lK.rgb.mul(2.0).mul(su(U.leafBase)).mul(pV).mul(vec3(float(1.0).add(pS), 1.0, float(1.0).sub(pS))));
    vRank.assign(mix(rank, pH.z, su(U.leafVar)));
    vNv.assign(viewDir(I, no));
    const wp = M.mul(vec4(tr, 1.0)).toVar(), mv = cameraViewMatrix.mul(wp).toVar();
    vView.assign(mv.xyz.negate()); vAtmo.assign(wp.xyz);
    if (whole) { vLodH.assign(fract(sin(dot(floor(base.xz.mul(64.0)), vec2(12.9898, 78.233))).mul(43758.5453))); vLodD.assign(distance(base, su(L.closeEye))); }
    const LR = su(L.leafR);
    return select(distance(wp.xyz, su(L.closeEye)).greaterThan(LR.x.add(LR.y).add(1.0)), OUTSIDE, cameraProjectionMatrix.mul(mv));
  })();
  const diffuse = su(ref(m, 'color')), map = st(ref(src, 'map')), aT = su(ref(src, 'alphaTest'));
  const LL = su(U.leafLight), tint = su(U.leafTint), vein = su(U.leafVein);
  const veinH = q => { const qx = abs(q.x), mid = exp(qx.mul(qx).mul(-500.0)).mul(float(1.0).sub(q.y.mul(0.6)));
    const s = q.y.mul(vein.y).sub(qx.mul(vein.z).mul(vein.y).mul(0.25));
    const side = smoothstep(0.8, 1.0, float(1.0).sub(abs(fract(s).sub(0.5)).mul(2.0))).mul(smoothstep(0.03, 0.14, qx)).mul(float(1.0).sub(qx.mul(0.75)));
    return mid.add(side.mul(0.4)).negate(); };
  m.outputNode = clientOutput(Fn(() => {
    // the face's own normal from the screen derivatives (taken first, before any discard)
    const flat = normalize(cross(dFdx(vView), dFdy(vView))).toVar();
    Discard(vRank.greaterThanEqual(su(U.leafOn)));
    const LR = su(L.leafR), lodN = whole ? vLodH : ditherN();
    Discard(lodN.lessThan(float(1.0).sub(clamp(LR.x.add(LR.y).sub(whole ? vLodD : length(vView)).div(LR.y.mul(2.0)), 0.0, 1.0))));
    const tex = texture(map, vUv).toVar();
    const rgb = diffuse.mul(tex.rgb).mul(vCol).toVar();
    const a = tex.a.mul(float(1.0).sub(vShim.mul(0.5))).toVar();
    const alpha = smoothstep(aT, aT.add(fwidth(a)), a).toVar();
    Discard(alpha.equal(0.0));
    const face = select(frontFacing, float(1.0), float(-1.0)).toVar();
    const leafFace = normalize(vNv).mul(face).toVar();
    const N = normalize(mix(flat, leafFace, LL.x)).toVar();
    if (veins) {   // every derivative outside the branch (WGSL's uniform control flow); the GLSL takes it in its own
      const vk = vein.x.mul(float(1.0).sub(smoothstep(2.5, 6.0, length(vView)))).mul(float(1.0).sub(smoothstep(0.12, 0.45, fwidth(vQ.y.mul(vein.y))))).toVar();
      const e = 0.004, h0 = veinH(vQ).toVar(), hx = veinH(vQ.add(vec2(e, 0.0))), hy = veinH(vQ.add(vec2(0.0, e)));
      const g = normalize(vSdV).mul(hx.sub(h0)).add(normalize(vAxV).mul(hy.sub(h0)).mul(0.3)).div(e);
      N.assign(select(vk.greaterThan(0.0), normalize(N.add(g.mul(face.mul(0.025).mul(vk)))), N));
    }
    const L0 = su(treeLights.sunView), C = su(atmo.sunLight), brdf = rgb.mul(RECIPROCAL_PI).toVar();
    const nl = dot(N, L0).toVar(), dotNL = saturate(nl.add(LL.z).div(float(1.0).add(LL.z)));
    const back = saturate(dot(leafFace, L0).negate()), fwd = saturate(dot(normalize(vView), L0).negate()).toVar(), f2 = fwd.mul(fwd).toVar();
    const trn = LL.y.mul(mix(saturate(nl.negate()).add(back.mul(0.65).mul(f2)), fwd.mul(0.25).add(f2.mul(f2).mul(0.75)), LL.w)).mul(tint);
    const direct = C.mul(brdf).mul(dotNL.add(trn)).toVar();
    const indirect = (two ? hemi(N).add(su(U.leafTrans).mul(hemi(N.negate()))) : hemi(N)).mul(brdf).toVar();
    direct.mulAssign(cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
    const out = direct.add(indirect).toVar();
    const shL = lum(out).toVar(), shK = vShim.mul(clamp(lum(direct).div(max(shL, 1e-4)), 0.0, 1.0));
    out.assign(mix(out, vec3(1.0, 1.02, 0.94).mul(max(shL.mul(1.8), max(out.r, out.g))), shK));
    return vec4(atmosphereApply(out, vAtmo, cameraPosition), alpha);
  })());
  return m;
}

// The page's Vegetation with the leaf level on node materials (the trees' parameter ?close=1 with &leaves=1): every
// planted species' leaf material replaced before any leaf mesh is made (its pool and holders take veg.leafMat[id]), the
// client's own userData shared, so updateLeaves reads userData.off and the season (applySeasonSteps) sets the colour
// and leafOn on the node material. Returns { mats, count }.
export function portLeaves(veg, ids) {
  const mats = {};
  for (const id of [].concat(ids)) { const src = veg.leafMat[id]; if (!src) continue; if (src.isNodeMaterial) { mats[id] = src; continue; }
    const nm = leafLevel(src, SPECIES[id], veg.lodU); mats[id] = nm; veg.leafMat[id] = nm; }
  return { mats, count: Object.keys(mats).length };
}
