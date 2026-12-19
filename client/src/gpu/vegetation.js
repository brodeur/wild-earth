import * as THREE from 'three';
import { MeshBasicNodeMaterial, NodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, float, vec2, vec3, vec4, mat3, mat4, attribute, uniform, uv, varyingProperty, instancedBufferAttribute,
  positionGeometry, positionLocal, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, screenCoordinate, screenSize, texture,
  normalize, dot, max, min, clamp, mix, smoothstep, distance, length, fract, sin, floor, pow, select, saturate, dFdx, dFdy, fwidth, renderGroup, frontFacing,
} from 'three/tsl';
import { uniforms as atmo } from '../atmosphere.js';
import { LOD_BAND, CLOSE_BAND, handover } from '../vegetation.js';
import { barkUniforms } from '../treegen.js';
import { SPECIES } from '../trees.js';
import { su, st } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow, aoDiscMaterial } from './shadows.js';
import { shimmerSway, windTrunks, plantHash, plantPhase, trunkBend, needleNormal, barkSurface, tangentFrame, windSlow, crownLocal, crownSwayW, crownMicro, crownFlexW } from './treegen.js';

// The vegetation's near tier on the WebGPU page (docs/webgpu-port.md, module 4): the client's own Vegetation (its trees,
// placement, near set and season, vegetation.js and treegen.js unchanged) drawn by node materials that read its very
// uniform objects. Each material is the GLSL the WebGL client compiles for that species (MeshLambertMaterial with
// canopyMaterial's or trunkMaterial's chain, lodPatch and patchLambert), written out: the instance-local wind, the drape
// (SEAT_GLSL), the LOD collapse and dither, three's Lambert with one directional and one hemisphere light, the cloud
// shadow, the cascades, the aerial perspective and the client's output transform. Only what that species' shaders
// compile is written; canopyNear refuses a material with features it does not know.

// ---- the instance matrix: four vec4 columns from one InstancedInterleavedBuffer over the attribute's own array, per
// attribute (the near trunk and canopy share one; shadows.js's casters and AO discs share it too). three's own instancing
// (NodeMaterial.setupPosition) is not used: the GLSL works in the instance's local frame before the matrix, so the
// columns are needed by hand. syncInstances() passes the attribute's version on before each render (the buffer is
// static, uploaded only when vegetation.js sets needsUpdate).
const INST = new Map();
export function instanceColumns(attr) {
  let e = INST.get(attr);
  if (!e) {
    const ib = new THREE.InstancedInterleavedBuffer(attr.array, 16, 1);
    e = { attr, ib, cols: [0, 4, 8, 12].map(o => instancedBufferAttribute(ib, 'vec4', 16, o)) };
    INST.set(attr, e);
  }
  return e.cols;
}
export function syncInstances() {
  for (const e of INST.values()) {
    if (e.ib.array !== e.attr.array) throw new Error('gpu/vegetation: an instance matrix array was replaced');
    if (e.ib.version !== e.attr.version) e.ib.version = e.attr.version;
  }
}
// three's own instancing off on these materials (NodeMaterial.setupPosition would bind its copy of the matrices as four
// more vertex attributes, emitted though unused: the trunk then needs ten vertex buffers, past WebGPU's eight)
const noInstancing = m => { m.setupPosition = () => positionLocal; return m; };
const inst = builder => {
  const a = builder.object.instanceMatrix;
  if (!a) throw new Error('gpu/vegetation: a tree material on a mesh without instances');
  const I = instanceColumns(a);
  // a var at the stage's top: a plain node first used inside an If gets its temp declared and assigned there, and a
  // sibling If (the trunk's lean after its flare) then reads it unassigned (r186.1; docs/webgpu-port.md)
  return { I, IM: mat4(I[0], I[1], I[2], I[3]).toVar() };
};

// ---- the lights, as three's WebGL renderer sets them for these Lambert materials (WebGLLights.setupView): the sun's
// direction (sky.js: the light at the camera + 2000 sunDir, its target at the camera) and the hemisphere light's up
// (its position, (0, 1, 0)), each turned into view space by the camera's matrixWorldInverse, in doubles.
export const treeLights = { sunView: { value: new THREE.Vector3() }, upView: { value: new THREE.Vector3() } };
const _p = new THREE.Vector3(), _t = new THREE.Vector3();
export function updateTreeLights(camera) {
  const V = camera.matrixWorldInverse;
  _p.copy(camera.position).addScaledVector(atmo.sunDir.value, 2000); _t.copy(camera.position);
  treeLights.sunView.value.copy(_p).sub(_t).transformDirection(V);
  treeLights.upView.value.set(0, 1, 0).transformDirection(V);
}
const RECIPROCAL_PI = 0.3183098861837907;
// a `{ value }` whose value is a property of an object (a material's color, map, alphaTest), for su and st
const refs = new WeakMap();
const ref = (o, k) => { let m = refs.get(o); if (!m) refs.set(o, m = {}); return m[k] ||= { get value() { return o[k]; } }; };

// ---- the vertex stage's shared pieces
// view-space normal of an instance's normal attribute (three's defaultnormal_vertex with USE_INSTANCING, then normalMatrix;
// the meshes' world matrix is the identity, so normalMatrix is the view's rotation)
const viewNormal = (I, n) => {
  const im = mat3(I[0].xyz, I[1].xyz, I[2].xyz);
  const tn = n.div(vec3(dot(I[0].xyz, I[0].xyz), dot(I[1].xyz, I[1].xyz), dot(I[2].xyz, I[2].xyz)));
  return normalize(cameraViewMatrix.mul(vec4(im.mul(tn), 0.0)).xyz);
};
// SEAT_GLSL: the drape, lowering an instance onto the coarse mesh outside the fine square (t: the local position, a var)
function applySeat(L, I, t) {
  const P = I[3].xyz, F = su(L.seatF), B = su(L.seatB);
  const e = P.x.sub(F.x).min(F.y.sub(P.x)).min(P.z.negate().sub(F.z).min(F.w.add(P.z)));
  const s = select(B.greaterThan(0.0), smoothstep(0.0, 1.0, e.div(B)), float(0.0));
  t.assign(vec3(t.x, t.y.add(su(L.seatOn).mul(s.oneMinus()).mul(attribute('seatDc', 'float')).div(I[1].y)), t.z));
}
// lodPatch's near collapse and dither weight: { vLodT value, collapse } (band 15 for a canopy, 0 for the trunk;
// close: the inner hand-over to the close tier)
function lodNear(L, I, band, close) {
  const P = I[3].xyz, d = distance(P.xz, su(L.lodEye).xz).toVar(), R = su(L.lodR);
  const T = clamp(d.sub(R).add(band).div(float(2.0 * band).add(1e-4)), 0.0, 1.0).toVar();
  let collapse = d.greaterThan(R.add(band));
  if (close) {
    const cD = distance(P, su(L.closeEye)).toVar(), cR = su(L.closeR);
    T.assign(max(T, clamp(cR.add(CLOSE_BAND).sub(cD).div(2.0 * CLOSE_BAND), 0.0, 1.0)));
    collapse = collapse.or(cD.lessThan(cR.sub(CLOSE_BAND)));
  }
  return { T, collapse };
}
// lodPatch's mid side (role 'mid'): collapsed inside the near band's inner edge (lodR - band) and beyond the far hand-over
// (farR.x + farR.y with the fade, farR.x without); with the fade, vLodT is the share of pixels the mid tree keeps: the near
// band's outer half, then the far band's (the impostor keeps the rest, impostors.js FRAG)
function lodMid(L, I, band, fade) {
  const d = distance(I[3].xz, su(L.lodEye).xz).toVar(), R = su(L.lodR), farR = su(handover.r);
  const T = clamp(d.sub(R).add(band).div(float(2.0 * band).add(1e-4)), 0.0, 1.0).toVar();
  let collapse = d.lessThanEqual(R.sub(band));
  if (fade) { T.assign(T.min(clamp(farR.x.add(farR.y).sub(d).div(farR.y.mul(2.0)), 0.0, 1.0))); collapse = collapse.or(d.greaterThan(farR.x.add(farR.y))); }
  else collapse = collapse.or(d.greaterThan(farR.x));
  return { T, collapse };
}
// lodPatch's close side (role 'close'): collapsed beyond closeR + CLOSE_BAND of the close eye (3D, to the plant's base);
// vLodT is the share of pixels the close layer keeps (the near cards give up the rest, lodNear's close branch)
function lodClose(L, I) {
  const cD = distance(I[3].xyz, su(L.closeEye)).toVar(), cR = su(L.closeR);
  return { T: clamp(cR.add(CLOSE_BAND).sub(cD).div(2.0 * CLOSE_BAND), 0.0, 1.0), collapse: cD.greaterThan(cR.add(CLOSE_BAND)) };
}
const OUTSIDE = vec4(2.0, 2.0, 2.0, 1.0);

// ---- the fragment stage's shared pieces
const lum = c => dot(c, vec3(0.2126, 0.7152, 0.0722));
const hemi = N => mix(su(atmo.ambientGround), su(atmo.ambientSky), dot(N, su(treeLights.upView)).mul(0.5).add(0.5));
const worldNormal = N => normalize(vec4(N, 0.0).mul(cameraViewMatrix).xyz);   // transformNormalByInverseViewMatrix
// lodPatch's dither: gl_FragCoord in GL's rows from the bottom (screenCoordinate counts from the top on both backends)
export const ditherN = () => fract(float(52.9829189).mul(fract(dot(vec2(screenCoordinate.x, screenSize.y.sub(screenCoordinate.y)), vec2(0.06711056, 0.00583715)))));

// ---- the near cards of a needle species (canopyMaterial 'near' + lodPatch near/inner + patchLambert), or with close the
// close cards (canopyMaterial 'close' + lodPatch close with the leaf level's hand-over): as compiled the same program but
// for the LOD (kept inside closeR + CLOSE_BAND of the close eye, the share vLodT; the near side gives up the rest), the
// discard (pixels also given to the leaf level where the instance's leafHand flag is up, inside leafR), and alpha to
// coverage (no OPAQUE: the output alpha is three's smoothstep(alphaTest, alphaTest + fwidth(a), a), discarded at 0).
// The squirrel's cut (sqCutA.w > 0 while one climbs this tree) is not ported: 0 in every held frame
const CANOPY_KEYS = new Set(['leafOn', 'leafVar', 'texScale', 'gain', 'needleAux', 'needleLight', 'needleScatterK', 'needleTint']);
export function canopyNear(mat, spec, L, close = false) {
  const U = mat.userData;
  for (const k of Object.keys(U)) if (!CANOPY_KEYS.has(k)) throw new Error(`gpu/vegetation: canopy uniform ${k} not ported`);
  if (!U.needleAux) throw new Error('gpu/vegetation: only the needle canopy is ported');
  const cv = spec.foliage.color_var || [0, 0];   // (treegen.js canopyMaterial's `vary`)
  if (!(cv[0] || cv[1] || spec.foliage.leaf_on_var)) throw new Error('gpu/vegetation: only the varied canopy (color_var) is ported');
  const vUv = varyingProperty('vec2', 'vMapUv'), vColor = varyingProperty('vec3', 'vColor'), vNormal = varyingProperty('vec3', 'vNormal');
  const vView = varyingProperty('vec3', 'vViewPosition'), vAtmo = varyingProperty('vec3', 'vAtmoPos'), vLodT = varyingProperty('float', 'vLodT');
  const vRank = varyingProperty('float', 'vLeafRank'), vShim = varyingProperty('float', 'vShim'), vTint = varyingProperty('vec3', 'vPlantTint');
  const vLeafH = varyingProperty('float', 'vLeafH');
  if (close !== !!mat.alphaToCoverage) throw new Error('gpu/vegetation: alpha to coverage expected on the close cards only');
  const m = noInstancing(new MeshBasicNodeMaterial()); m.side = mat.side; m.name = close ? 'gpu canopy close' : 'gpu canopy near';
  m.alphaToCoverage = !!mat.alphaToCoverage;
  m.vertexNode = Fn(builder => {
    const { I, IM } = inst(builder);
    vUv.assign(uv()); vColor.assign(attribute('color', 'vec3'));
    vNormal.assign(viewNormal(I, attribute('normal', 'vec3')));
    const t = positionGeometry.toVar(), rank = attribute('leafRank', 'float');
    const pH = plantHash(I[3].xyz).toVar();
    const pV = float(1.0).add(float(+(2 * cv[0]).toFixed(4)).mul(pH.x.sub(0.5))), pS = float(+(2 * cv[1]).toFixed(4)).mul(pH.y.sub(0.5)).toVar();
    vTint.assign(pV.mul(vec3(float(1.0).add(pS), 1.0, float(1.0).sub(pS))));
    vRank.assign(mix(rank, pH.z, su(U.leafVar)));
    vShim.assign(shimmerSway(I, IM, t, rank, 1));
    applySeat(L, I, t);
    const wp = IM.mul(vec4(t, 1.0)).toVar(), mv = cameraViewMatrix.mul(wp).toVar();
    const lod = close ? lodClose(L, I) : lodNear(L, I, LOD_BAND, true);
    if (close) vLeafH.assign(attribute('leafHand', 'float'));
    vLodT.assign(lod.T); vAtmo.assign(wp.xyz); vView.assign(mv.xyz.negate());
    return select(lod.collapse, OUTSIDE, cameraProjectionMatrix.mul(mv));
  })();
  const diffuse = su(ref(mat, 'color')), map = st(ref(mat, 'map')), aux = st(U.needleAux);
  const NL = su(U.needleLight), tint = su(U.needleTint);
  m.outputNode = clientOutput(Fn(() => {
    Discard(vRank.greaterThanEqual(su(U.leafOn)));
    if (close) {
      const leafR = su(L.leafR);
      Discard(ditherN().greaterThanEqual(min(vLodT, float(1.0).sub(vLeafH.mul(clamp(leafR.x.add(leafR.y).sub(length(vView)).div(leafR.y.mul(2.0)), 0.0, 1.0))))));
    } else Discard(ditherN().lessThan(vLodT));
    const tex = texture(map, vUv).toVar();
    const rgb = diffuse.mul(tex.rgb).mul(vColor).mul(vTint).toVar(), a = tex.a.mul(float(1.0).sub(vShim.mul(0.5))).toVar();
    const aT = su(ref(mat, 'alphaTest'));
    const alpha = close ? smoothstep(aT, aT.add(fwidth(a)), a).toVar() : float(1.0);
    if (close) Discard(alpha.equal(0.0)); else Discard(a.lessThan(aT));
    const nd = needleNormal(normalize(vNormal), vView, vUv, aux, NL), N = nd.normal.toVar(), thin = nd.thin.toVar();
    const L0 = su(treeLights.sunView), C = su(atmo.sunLight), brdf = rgb.mul(RECIPROCAL_PI).toVar();
    const dotNL = saturate(dot(N, L0).add(NL.y).div(float(1.0).add(NL.y)));
    const back = saturate(dot(normalize(vView), L0).negate()).toVar(), b2 = back.mul(back).toVar();
    const tr = NL.z.mul(thin).mul(back.mul(0.25).add(float(0.75).mul(b2).mul(b2)));
    const direct = C.mul(brdf).mul(dotNL.add(tr.mul(tint))).toVar();
    const scatter = C.mul(brdf).mul(su(U.needleScatterK).mul(b2).mul(thin.mul(0.65).add(0.35))).mul(mix(vec3(1.0), tint, 0.6));
    const indirect = hemi(N).mul(brdf).toVar();
    const cl = cloudOnly(vAtmo).toVar();
    direct.mulAssign(cl.mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
    indirect.addAssign(scatter.mul(cl));
    const out = direct.add(indirect).toVar();
    const shL = lum(out).toVar(), shK = vShim.mul(clamp(lum(direct).div(max(shL, 1e-4)), 0.0, 1.0));
    out.assign(mix(out, vec3(1.0, 1.02, 0.94).mul(max(shL.mul(1.8), max(out.r, out.g))), shK));
    return vec4(atmosphereApply(out, vAtmo, cameraPosition), alpha);
  })());
  return m;
}

// ---- the close twigs (twigSway(trunkMaterial(patch)) + lodPatch close + patchLambert, as compiled): the cards' wood on the
// close canopy's instances, plain vertex colour, swaying with the crown at its twigT share (crownSwayW at rank 0.5 with no
// spray jitter, plus the whole crown's bow), dithered in as the close canopy is; three's Lambert, front faces only (no
// DOUBLE_SIDED, so the normal is not turned). The squirrel's cut is not ported (as the close cards)
export function twigsClose(mat, L) {
  const vColor = varyingProperty('vec3', 'vColor'), vNormal = varyingProperty('vec3', 'vNormal'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vLodT = varyingProperty('float', 'vLodT');
  if (mat.side !== THREE.FrontSide || mat.map) throw new Error('gpu/vegetation: the twigs are ported front-sided and without a map');
  const m = noInstancing(new MeshBasicNodeMaterial()); m.side = mat.side; m.name = 'gpu twigs close';
  m.vertexNode = Fn(builder => {
    const { I, IM } = inst(builder);
    vColor.assign(attribute('color', 'vec3'));
    vNormal.assign(viewNormal(I, attribute('normal', 'vec3')));
    const t = positionGeometry.toVar();
    const swP = IM.mul(vec4(t, 1.0)).xyz.toVar(), swR = swP.sub(I[3].xyz).toVar(), swS = windSlow(swP).toVar();
    t.addAssign(crownLocal(I, attribute('twigT', 'float').mul(crownSwayW(swR, crownMicro(swR, float(0.5)), swS, float(0.5), 0)).add(crownFlexW(swR, swS, plantPhase(I[3].xyz)))));
    applySeat(L, I, t);
    const wp = IM.mul(vec4(t, 1.0)).toVar(), lod = lodClose(L, I);
    vLodT.assign(lod.T); vAtmo.assign(wp.xyz);
    return select(lod.collapse, OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(wp));
  })();
  const diffuse = su(ref(mat, 'color'));
  m.outputNode = clientOutput(Fn(() => {
    Discard(ditherN().greaterThanEqual(vLodT));
    const N = normalize(vNormal).toVar();
    const brdf = diffuse.mul(vColor).mul(RECIPROCAL_PI).toVar();
    const direct = saturate(dot(N, su(treeLights.sunView))).mul(su(atmo.sunLight)).mul(brdf).toVar(), indirect = hemi(N).mul(brdf);
    direct.mulAssign(cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
    return vec4(atmosphereApply(direct.add(indirect), vAtmo, cameraPosition), 1.0);
  })());
  return m;
}

// ---- the near trunks with the species' bark (trunkFlex(trunkMaterial(patch, spec)) + lodPatch near + patchLambert)
export function trunkNear(mat, L) {
  const vUv = varyingProperty('vec2', 'vMapUv'), vColor = varyingProperty('vec3', 'vColor'), vNormal = varyingProperty('vec3', 'vNormal');
  const vView = varyingProperty('vec3', 'vViewPosition'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vBarkMix = varyingProperty('float', 'vBarkMix'), vBarkI = varyingProperty('vec4', 'vBarkI');
  const m = noInstancing(new MeshBasicNodeMaterial()); m.side = mat.side; m.name = 'gpu trunk near';
  m.vertexNode = Fn(builder => {
    const { I, IM } = inst(builder);
    vUv.assign(uv().mul(vec2(length(I[0].xyz), length(I[1].xyz))));
    const bo = I[3].xyz, cell = floor(bo.xz.mul(10.0)).toVar();
    vBarkI.assign(vec4(fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453)), fract(sin(dot(cell, vec2(39.3468, 11.135))).mul(24634.6345)), bo.y.add(0.3), 0.0));
    vColor.assign(attribute('color', 'vec3'));
    vNormal.assign(viewNormal(I, attribute('normal', 'vec3')));
    const t = positionGeometry.toVar();
    trunkBend(I, IM, t, attribute('rootT', 'float'), attribute('slopeN', 'vec2'), cameraPosition);
    vBarkMix.assign(attribute('barkMix', 'float'));
    applySeat(L, I, t);
    const wp = IM.mul(vec4(t, 1.0)).toVar(), mv = cameraViewMatrix.mul(wp).toVar();
    const lod = lodNear(L, I, 0, false);
    vAtmo.assign(wp.xyz); vView.assign(mv.xyz.negate());
    return select(lod.collapse, OUTSIDE, cameraProjectionMatrix.mul(mv));
  })();
  const diffuse = su(ref(mat, 'color')), map = st(ref(mat, 'map')), nrm = st(ref(mat, 'normalMap'));
  m.outputNode = clientOutput(Fn(() => {
    // every derivative and implicit-lod sample here, in uniform control flow (WGSL); the GLSL takes them in its branches
    const q0 = dFdx(vView.negate()).toVar(), q1 = dFdy(vView.negate()).toVar(), s0 = dFdx(vUv).toVar(), s1 = dFdy(vUv).toVar();
    const mapN0 = texture(nrm, vUv).xyz.toVar();
    const col = diffuse.toVar(), barkW = vBarkMix.toVar();
    const b = barkSurface(col, { vUv, vView, vNormal, vBarkI, barkW, diffuseR: diffuse.r, map, nrm, barkSp: su(mat.userData.barkSp),
      barkWx: su(barkUniforms.barkWx), sunView: su(treeLights.sunView), viewMatrix: cameraViewMatrix, camera: cameraPosition, s0, s1, q0, q1 });
    col.mulAssign(vColor);
    const N0 = normalize(vNormal).toVar(), N = N0.toVar();
    const tbn = tangentFrame(q0, q1, s0, s1, N0);
    If(barkW.greaterThan(0.0), () => {
      const mapN = mapN0.mul(2.0).sub(1.0).toVar();
      mapN.assign(vec3(mapN.xy.mul(su(ref(mat, 'normalScale'))), mapN.z));
      N.assign(normalize(mix(N0, normalize(tbn.mul(mapN)), barkW)));
    });
    const L0 = su(treeLights.sunView), C = su(atmo.sunLight), brdf = col.mul(RECIPROCAL_PI).toVar();
    const direct = saturate(dot(N, L0)).mul(C).mul(brdf).toVar(), indirect = hemi(N).mul(brdf).toVar();
    direct.mulAssign(b.shadow);
    indirect.mulAssign(mix(1.0, b.ht.mul(0.45).add(0.55), barkW));
    direct.mulAssign(cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
    return vec4(atmosphereApply(direct.add(indirect), vAtmo, cameraPosition), 1.0);
  })());
  return m;
}

// ---- the mid canopy of a species drawn as blobs (lod.mid_canopy 'blobs': Douglas-fir's): canopyMaterial 'mid' without a
// map + lodPatch mid with the fade + patchLambert, as compiled: three's plain Lambert on the blobs' vertex colour and
// crown normals (turned to the face drawn), the per-plant tint, the leaf-out discard, the shimmer at half strength (no
// alpha test, so it only brightens), no sway (only the bow in a gale), the near band's outer half and the far band.
// Cards at mid range (cardOff's thinning) are not ported: no species on the page draws them yet.
export function canopyBlobs(mat, spec, L) {
  const U = mat.userData;
  for (const k of Object.keys(U)) if (!['leafOn', 'leafVar', 'texScale', 'gain'].includes(k)) throw new Error(`gpu/vegetation: mid canopy uniform ${k} not ported`);
  if (mat.map) throw new Error('gpu/vegetation: mid cards (lod.mid_canopy "cards") are not ported');
  const cv = spec.foliage.color_var || [0, 0];
  if (!(cv[0] || cv[1] || spec.foliage.leaf_on_var)) throw new Error('gpu/vegetation: only the varied canopy (color_var) is ported');
  if (mat.userData.leafTrans) throw new Error('gpu/vegetation: two-sided mid canopies (leafTrans) are not ported');
  const vColor = varyingProperty('vec3', 'vColor'), vNormal = varyingProperty('vec3', 'vNormal'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vLodT = varyingProperty('float', 'vLodT'), vRank = varyingProperty('float', 'vLeafRank'), vShim = varyingProperty('float', 'vShim'), vTint = varyingProperty('vec3', 'vPlantTint');
  const m = noInstancing(new MeshBasicNodeMaterial()); m.side = mat.side; m.name = 'gpu canopy blobs';
  m.vertexNode = Fn(builder => {
    const { I, IM } = inst(builder);
    vColor.assign(attribute('color', 'vec3'));
    vNormal.assign(viewNormal(I, attribute('normal', 'vec3')));
    const t = positionGeometry.toVar(), rank = attribute('leafRank', 'float');
    const pH = plantHash(I[3].xyz).toVar();
    const pV = float(1.0).add(float(+(2 * cv[0]).toFixed(4)).mul(pH.x.sub(0.5))), pS = float(+(2 * cv[1]).toFixed(4)).mul(pH.y.sub(0.5)).toVar();
    vTint.assign(pV.mul(vec3(float(1.0).add(pS), 1.0, float(1.0).sub(pS))));
    vRank.assign(mix(rank, pH.z, su(U.leafVar)));
    vShim.assign(shimmerSway(I, IM, t, rank, 0.5, true));
    applySeat(L, I, t);
    const wp = IM.mul(vec4(t, 1.0)).toVar(), lod = lodMid(L, I, LOD_BAND, true);
    vLodT.assign(lod.T); vAtmo.assign(wp.xyz);
    return select(lod.collapse, OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(wp));
  })();
  const diffuse = su(ref(mat, 'color'));
  m.outputNode = clientOutput(Fn(() => {
    Discard(vRank.greaterThanEqual(su(U.leafOn)));
    Discard(ditherN().greaterThanEqual(vLodT));
    const N = normalize(vNormal).mul(select(frontFacing, float(1.0), float(-1.0))).toVar();
    const brdf = diffuse.mul(vColor).mul(vTint).mul(RECIPROCAL_PI).toVar();
    const direct = saturate(dot(N, su(treeLights.sunView))).mul(su(atmo.sunLight)).mul(brdf).toVar(), indirect = hemi(N).mul(brdf);
    direct.mulAssign(cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
    const out = direct.add(indirect).toVar();
    const shL = lum(out).toVar(), shK = vShim.mul(clamp(lum(direct).div(max(shL, 1e-4)), 0.0, 1.0));
    out.assign(mix(out, vec3(1.0, 1.02, 0.94).mul(max(shL.mul(1.8), max(out.r, out.g))), shK));
    return vec4(atmosphereApply(out, vAtmo, cameraPosition), 1.0);
  })());
  return m;
}

// ---- the mid trunks (trunkLean(trunkMaterial(patch)) + lodPatch mid without the fade + patchLambert): plain vertex
// colour (no bark), the whole tree's bow in a gale, a cut at lodR (the near trunk's) and at farR.x; three's Lambert with
// the normal turned to the face drawn (normal_fragment_begin's faceDirection, kept in this material)
export function trunkMid(mat, L) {
  const vColor = varyingProperty('vec3', 'vColor'), vNormal = varyingProperty('vec3', 'vNormal'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const m = noInstancing(new MeshBasicNodeMaterial()); m.side = mat.side; m.name = 'gpu trunk mid';
  m.vertexNode = Fn(builder => {
    const { I, IM } = inst(builder);
    vColor.assign(attribute('color', 'vec3'));
    vNormal.assign(viewNormal(I, attribute('normal', 'vec3')));
    const t = positionGeometry.toVar();
    If(windTrunks().greaterThan(0.0), () => {
      const P = IM.mul(vec4(t, 1.0)).xyz.toVar(), base = I[3].xyz;
      t.addAssign(crownLocal(I, crownFlexW(P.sub(base), windSlow(P), plantPhase(base))));
    });
    applySeat(L, I, t);
    const wp = IM.mul(vec4(t, 1.0)).toVar(), lod = lodMid(L, I, 0, false);
    vAtmo.assign(wp.xyz);
    return select(lod.collapse, OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(wp));
  })();
  const diffuse = su(ref(mat, 'color'));
  m.outputNode = clientOutput(Fn(() => {
    const N = normalize(vNormal).mul(select(frontFacing, float(1.0), float(-1.0))).toVar();
    const brdf = diffuse.mul(vColor).mul(RECIPROCAL_PI).toVar();
    const direct = saturate(dot(N, su(treeLights.sunView))).mul(su(atmo.sunLight)).mul(brdf).toVar(), indirect = hemi(N).mul(brdf);
    direct.mulAssign(cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
    return vec4(atmosphereApply(direct.add(indirect), vAtmo, cameraPosition), 1.0);
  })());
  return m;
}

// ---- the mid tier's caster (shadows.js DEPTH_VERT with LOD_MID alone, as compiled): a crown-sized octahedron and post
// (crownCaster's positions) on the mid instance matrices, dropped inside lodR (the near trees cast there; lodR is 1e9,
// NEAR_R and 0 in cascades 0, 1 and 2, read at each cascade's render) and beyond the far hand-over farR.x (the far
// impostors' ellipses cast there); no wind, no fragment work. Back faces (shadows.js gives it BackSide).
function ellipsoidDepth(side, U) {
  const lodR = uniform(0).setGroup(renderGroup).onRenderUpdate(() => U.lodR.value);
  const eye = uniform(U.lodEye.value).setGroup(renderGroup), farR = uniform(U.farR.value).setGroup(renderGroup);
  const m = noInstancing(new NodeMaterial()); m.side = side; m.colorWrite = false; m.name = 'gpu depth ellipsoid';
  m.vertexNode = Fn(builder => {
    const { I, IM } = inst(builder);
    const dm = distance(I[3].xz, eye.xz).toVar(), drop = dm.lessThan(lodR).or(dm.greaterThan(farR.x));
    return select(drop, OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(IM.mul(vec4(positionGeometry, 1.0))));
  })();
  m.fragmentNode = vec4(1.0);
  return m;
}

// ---- shadows.js's casters and contact-AO discs as node materials, handed to its Shadows (the `nodeMaterials` seam):
// depth(defines, src, side, U) for its DEPTH_VERT / DEPTH_FRAG ShaderMaterials (the near canopy and trunk, the mid
// tier's ellipsoids; null for anything else), ao() for AO_VERT / AO_FRAG. U is the Shadows' own { lodEye, lodR,
// farR }: lodR changes between the cascades of one update, so it is read at each render (onRenderUpdate), not once a
// frame as su() would.
export function shadowNodeMaterials() {
  return {
    depth(defines, src, side, U) {
      const canopy = 'CANOPY' in defines, trunk = 'TRUNK' in defines;
      if ('LOD_MID' in defines && !canopy && !trunk && !('ALPHA' in defines)) return ellipsoidDepth(side, U);
      if (!('LOD_NEAR' in defines) || !(canopy || trunk)) return null;
      const lodR = uniform(0).setGroup(renderGroup).onRenderUpdate(() => U.lodR.value), eye = uniform(U.lodEye.value).setGroup(renderGroup);
      const m = noInstancing(new NodeMaterial()); m.side = side; m.colorWrite = false; m.name = `gpu depth ${canopy ? 'canopy' : 'trunk'}`;
      m.polygonOffset = !!src.map; m.polygonOffsetFactor = 1.5; m.polygonOffsetUnits = 2;
      const vRank = varyingProperty('float', 'vRank'), vUv = varyingProperty('vec2', 'vUv');
      m.vertexNode = Fn(builder => {
        const { I, IM } = inst(builder);
        const base = I[3].xyz.toVar(), drop = distance(base.xz, eye.xz).greaterThan(lodR).toVar();
        const pos = positionGeometry.toVar();
        if (canopy) { vRank.assign(attribute('leafRank', 'float')); vUv.assign(uv()); }
        If(drop.not(), () => {   // the wind: as the lit near cards and trunks
          const wp = IM.mul(vec4(positionGeometry, 1.0)).xyz.toVar(), rel = wp.sub(base).toVar();
          const slow = windSlow(wp).toVar(), ph = plantPhase(base);
          if (canopy) { const rank = attribute('leafRank', 'float'); pos.addAssign(crownLocal(I, crownSwayW(rel, crownMicro(rel, rank), slow, rank, 1).add(crownFlexW(rel, slow, ph)))); }
          else pos.addAssign(crownLocal(I, crownFlexW(rel, slow, ph)));
        });
        return select(drop, OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(IM.mul(vec4(pos, 1.0))));
      })();
      // leafOn as an object-group uniform, not su's renderGroup one: read in this fragment stage, a renderGroup uniform
      // cost about 4 ms of wall time over the three cascade renders on WebGPU (one Douglas-fir; docs/webgpu-port.md)
      const LO = src.userData.leafOn || { value: 1 }, leafOn = uniform(LO.value).onObjectUpdate(() => LO.value);
      const map = src.map && 'ALPHA' in defines ? st(ref(src, 'map')) : null;
      m.fragmentNode = Fn(() => {
        if (canopy) { Discard(vRank.greaterThanEqual(leafOn)); if (map) Discard(texture(map, vUv).a.lessThan(0.5)); }
        return vec4(1.0);
      })();
      return m;
    },
    ao() {
      const m = noInstancing(aoDiscMaterial()); m.name = 'gpu ao disc';
      m.vertexNode = Fn(builder => {   // AO_VERT: the plane laid flat, m[3] + mat3(m) * (x, 0, -y)
        const { I } = inst(builder), q = positionGeometry;
        const p = I[3].xyz.add(mat3(I[0].xyz, I[1].xyz, I[2].xyz).mul(vec3(q.x, 0.0, q.y.negate())));
        return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0));
      })();
      return m;
    },
  };
}

// ---- the page's vegetation: the species' near trunk and canopy given the node materials (their per-instance drape and
// slope attributes made static: r186.1's WebGPU path re-uploads a DynamicDrawUsage attribute every render, and
// vegetation.js sets needsUpdate when it fills them), every other mesh of the Vegetation hidden (hide() again after a
// season change, which sets the canopies' visibility).
// One interleaved vertex buffer for a geometry's per-vertex attributes (a copy, made once; the instanced ones stay the
// geometry's own objects, which vegetation.js fills): WebGPU allows 8 vertex buffers a pipeline, and the near trunk's
// 8 attributes and the instance matrix make 9 (docs/webgpu-port.md, module 4).
export function interleaved(geo) {
  const g = new THREE.BufferGeometry(), names = Object.keys(geo.attributes), plain = names.filter(k => !geo.attributes[k].isInstancedBufferAttribute);
  if (plain.some(k => geo.attributes[k].isInterleavedBufferAttribute || geo.attributes[k].normalized || !(geo.attributes[k].array instanceof Float32Array))) throw new Error('gpu/vegetation: interleaved() takes plain float attributes');
  const stride = plain.reduce((a, k) => a + geo.attributes[k].itemSize, 0), n = geo.attributes.position.count;
  const buf = new THREE.InterleavedBuffer(new Float32Array(n * stride), stride);
  let off = 0;
  for (const k of plain) {
    const a = geo.attributes[k], s = a.itemSize;
    for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) buf.array[i * stride + off + c] = a.array[i * s + c];
    g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, s, off)); off += s;
  }
  for (const k of names) if (!plain.includes(k)) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(geo.index); for (const gr of geo.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere; g.drawRange = { ...geo.drawRange };
  return g;
}
// mid: 'draw' draws the mid tier too (canopyBlobs, trunkMid); 'casters' keeps the mid meshes visible (so shadows.js's ellipsoids for them cast) but out of the main camera's
// layer (CASTER_LAYER), for checking the casters alone; null hides them with the rest.
export const CASTER_LAYER = 31;
export function portVegetation(veg, id, { mid = null, close = false } = {}) {
  if (!veg.meshes[id]) throw new Error(`gpu/vegetation: ${id} is not planted`);
  veg.group.updateMatrixWorld(true);
  const ident = new THREE.Matrix4();
  const canopy = canopyNear(veg.canopyMat[id].near, SPECIES[id], veg.lodU), trunk = trunkNear(veg.barkMat[id].near, veg.lodU);
  const keep = new Set();
  for (const e of veg.meshes[id]) {
    for (const o of [e.near.canopy, e.near.trunk]) if (!o.matrixWorld.equals(ident)) throw new Error('gpu/vegetation: the near meshes must sit at the origin');
    for (const k of Object.keys(e.near.canopy.geometry.attributes)) if (!['position', 'normal', 'color', 'uv', 'leafRank', 'seatDc'].includes(k)) throw new Error(`gpu/vegetation: canopy attribute ${k} not ported`);
    e.near.canopy.material = canopy; e.near.trunk.material = trunk;
    e.near.canopy.geometry = interleaved(e.near.canopy.geometry); e.near.trunk.geometry = interleaved(e.near.trunk.geometry);
    keep.add(e.near.canopy); keep.add(e.near.trunk);
    for (const a of [e.near.canopy.geometry.attributes.seatDc, e.near.trunk.geometry.attributes.seatDc, e.near.trunk.geometry.attributes.slopeN]) a?.setUsage(THREE.StaticDrawUsage);
  }
  if (mid === 'draw') {
    const mc = canopyBlobs(veg.canopyMat[id].mid, SPECIES[id], veg.lodU), mt = trunkMid(veg.trunkMat.mid, veg.lodU);
    for (const e of veg.meshes[id]) {
      for (const k of Object.keys(e.mid.canopy.geometry.attributes)) if (!['position', 'normal', 'color', 'uv', 'leafRank', 'seatDc'].includes(k)) throw new Error(`gpu/vegetation: mid canopy attribute ${k} not ported`);
      e.mid.canopy.material = mc; e.mid.trunk.material = mt;
      e.mid.canopy.geometry = interleaved(e.mid.canopy.geometry); e.mid.trunk.geometry = interleaved(e.mid.trunk.geometry);
      keep.add(e.mid.canopy); keep.add(e.mid.trunk);
      e.mid.seat.setUsage(THREE.StaticDrawUsage);
    }
  }
  // the close tier (close: true): the close cards, their twigs and the surface roots on the close instances (one matrix
  // buffer for the three, the client's copyClose fills it); the roots draw with the near trunk's own material, as in the
  // client. The close set is the client's CPU code (Vegetation.updateClose / copyClose); the leaf level is not ported, so
  // no leafHand flag is ever raised on the page and the close cards keep their pixels inside leafR
  if (close) {
    const cc = canopyNear(veg.canopyMat[id].close, SPECIES[id], veg.lodU, true), tw = twigsClose(veg.twigMat, veg.lodU);
    for (const e of veg.meshes[id]) {
      const c = e.close;
      for (const k of Object.keys(c.canopy.geometry.attributes)) if (!['position', 'normal', 'color', 'uv', 'leafRank', 'seatDc', 'leafHand'].includes(k)) throw new Error(`gpu/vegetation: close canopy attribute ${k} not ported`);
      c.canopy.material = cc; c.canopy.geometry = interleaved(c.canopy.geometry); keep.add(c.canopy);
      if (c.twigs) {
        for (const k of Object.keys(c.twigs.geometry.attributes)) if (!['position', 'normal', 'color', 'twigT', 'seatDc'].includes(k)) throw new Error(`gpu/vegetation: twig attribute ${k} not ported`);
        c.twigs.material = tw; c.twigs.geometry = interleaved(c.twigs.geometry); keep.add(c.twigs);
      }
      if (c.roots) {
        if (c.roots.material !== veg.barkMat[id].near) throw new Error('gpu/vegetation: the roots are ported with the near trunk material');
        c.roots.material = trunk; c.roots.geometry = interleaved(c.roots.geometry); keep.add(c.roots);
      }
      for (const a of [c.seat, c.hand, c.lean]) a?.setUsage(THREE.StaticDrawUsage);
    }
  }
  const casterOnly = new Set();
  if (mid === 'casters') for (const e of veg.meshes[id]) for (const o of [e.mid.canopy, e.mid.trunk]) { o.layers.set(CASTER_LAYER); casterOnly.add(o); }
  const hide = () => veg.group.traverse(o => { if (o.isMesh && !keep.has(o) && !casterOnly.has(o)) o.visible = false; });
  hide();
  return { canopy, trunk, keep, hide, casterOnly };
}
