import * as THREE from 'three';
import { MeshBasicNodeMaterial, NodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, float, vec2, vec3, vec4, mat3, mat4, attribute, uniform, uv, varyingProperty, instancedBufferAttribute,
  positionGeometry, positionLocal, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, screenCoordinate, screenSize, texture,
  normalize, dot, max, min, clamp, mix, smoothstep, distance, length, fract, sin, floor, pow, select, saturate, dFdx, fwidth, renderGroup, frontFacing,
} from 'three/tsl';
import { dFdy, glFragY } from './flipy.js';
import { uniforms as atmo } from '../atmosphere.js';
import { LOD_BAND, CLOSE_BAND, handover } from '../vegetation.js';
import { barkUniforms } from '../treegen.js';
import { SPECIES } from '../trees.js';
import { su, st, blank } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow, aoDiscMaterial } from './shadows.js';
import { cutDiscard } from './cutTerm.js';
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
// The columns by name instead (gpuInst0-3: attributes over the same buffer, set on the mesh's geometry), so the graph holds
// no one mesh's buffer and every mesh drawn with it can share one build: three keys a render object's node graph by
// the mesh's uuid when it is instanced (each of 107 chunks' trunks was built anew, some 18 ms each), and the entry
// leaves the uuid out of the key of a material marked userData.gpuNamedInst whose mesh's geometry carries its own
// columns (gpu/game.js; docs/webgpu-port.md, "The entry page: the load and the black stretch"). A geometry drawn with
// two meshes' matrices keeps the first's; the second's graph then binds its buffer and keeps the uuid in its key.
// the world's end (gpu/game.js dropRenderObjects): its matrices' entries go, the arrays and GPU buffers they held with them
// (the map is the page's and was walked by every sync after: each world's trees, rocks and casters stood in it)
export function forgetInstances() { INST.clear(); }
const NAMED = new WeakMap();
export function namedInst(object, geometry = object?.geometry) {
  const a = object?.instanceMatrix;
  if (!a || !geometry || a.itemSize !== 16) return false;
  const had = NAMED.get(geometry);
  if (had) return had === a;
  if (geometry.attributes.gpuInst0) return false;
  let e = INST.get(a);
  if (!e) { instanceColumns(a); e = INST.get(a); }
  for (let i = 0; i < 4; i++) geometry.setAttribute('gpuInst' + i, new THREE.InterleavedBufferAttribute(e.ib, 4, i * 4));
  NAMED.set(geometry, a);
  return true;
}
const NAMED_COLS = [0, 1, 2, 3].map(i => attribute('gpuInst' + i, 'vec4'));
export function syncInstances() {
  for (const e of INST.values()) {
    if (e.ib.array !== e.attr.array) throw new Error('gpu/vegetation: an instance matrix array was replaced');
    if (e.ib.version !== e.attr.version) e.ib.version = e.attr.version;
  }
}
// three's own instancing off on these materials (NodeMaterial.setupPosition would bind its copy of the matrices as four
// more vertex attributes, emitted though unused: the trunk then needs ten vertex buffers, past WebGPU's eight)
const noInstancing = m => { m.setupPosition = () => positionLocal; m.userData.gpuNamedInst = true; return m; };
const inst = builder => {
  const a = builder.object.instanceMatrix;
  if (!a) throw new Error('gpu/vegetation: a tree material on a mesh without instances');
  const I = namedInst(builder.object, builder.geometry) ? NAMED_COLS : instanceColumns(a);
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
// Values read per draw from the source material of the node material drawn (its userData.gpuSrc), so one graph serves
// every species' material of a kind: three builds a graph anew for each set of node objects (a node's cache key is its
// id), and the 55 species of a tile built 55 copies of the trunk's and the casters' (docs/webgpu-port.md, "The entry
// page: the load and the black stretch"). An object-group uniform or texture, set before each draw; get(src) gives the
// value (a texture null shows the blank)
const srcOf = f => f.material.userData.gpuSrc;
const pu = (first, get) => uniform(get(first)).onObjectUpdate(f => get(srcOf(f)));
// (left with three's uv transform: TextureNode.setup sets its update type from the matrix and flip uniforms, so a node
// without them is never updated per draw and onObjectUpdate's swap of the species' map would not run; docs/webgpu-port.md,
// "The speed lane")
const pt = (first, get) => texture(get(first) || blank()).onObjectUpdate(f => get(srcOf(f)) || blank());
const shared = new WeakMap();   // L or U: { key: built graph }
const sharedOf = (o, key, make) => { let e = shared.get(o); if (!e) shared.set(o, e = new Map()); let g = e.get(key); if (!g) e.set(key, g = make()); return g; };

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
// lodPatch's dither: gl_FragCoord in GL's rows from the bottom (gpu/flipy.js glFragY: upright and under ?flipy=1)
export const ditherN = () => fract(float(52.9829189).mul(fract(dot(vec2(screenCoordinate.x, glFragY()), vec2(0.06711056, 0.00583715)))));

// ---- the card canopies (canopyMaterial with a map: the near cards, the close cards, and a species' mid cards) as compiled
// for each tier and species, chosen from the client's own material rather than by species:
// - tier 'near': canopyMaterial 'near' + lodPatch near/inner + patchLambert (the near/mid band and the inner hand-over
//   to the close tier); 'close': canopyMaterial 'close' + lodPatch close with the leaf level's hand-over (kept inside
//   closeR + CLOSE_BAND of the close eye; pixels given to the leaf level where the instance's leafHand flag is up, inside
//   leafR) and alpha to coverage (no OPAQUE: the output alpha is three's smoothstep(alphaTest, alphaTest + fwidth(a), a),
//   discarded at 0); 'mid': canopyMaterial 'mid' with lod.mid_canopy 'cards' + lodPatch mid with the fade (the near band's
//   outer half and the far hand-over), the distance thinning by cardOff, the shimmer at full strength (the card flag) but
//   no sway (only the whole crown's bow in a gale), a plain alpha test.
// - the light, three models as treegen.js compiles them: the needle cards' (needleAux: the needle normal, wrap,
//   translucency and scatter), the two-sided broadleaf leaf's (leafTrans: RE_Direct_TwoSided's sun through the back face
//   and the hemisphere light on both faces, lightsTwoSided), or three's plain Lambert (scale foliage, wand cards). The
//   normal is not turned for the back face (the client removed faceDirection from every card material).
// - the per-plant tint and leaf rank (the `vary` block) when the species has color_var or leaf_on_var, else the card's rank.
// - whole (a shrub's materials, lodPatch's `whole`): every hand-over keeps or gives up the whole plant by a hash of its root
//   (vLodH) instead of the pixel dither, and the leaf level's share is taken at the root (vLodD).
// - the squirrel's cut (squirrelControl.js 'sq-cut', on the near and close cards): with { cut: LEAF_CUT } only (gpu/squirrelCut.js
//   builds those twins and swaps them in while LEAF_CUT.a.w > 0), so the materials made without it carry nothing of it
const CANOPY_KEYS = new Set(['leafOn', 'leafVar', 'texScale', 'gain', 'needleAux', 'needleLight', 'needleScatterK', 'needleTint', 'leafTrans']);
// lodPatch's whole-plant hash and distance to the close eye, at the instance's root (wholeV)
function wholeLod(L, I, vLodH, vLodD) {
  const o = I[3].xyz;
  vLodH.assign(fract(sin(dot(floor(o.xz.mul(64.0)), vec2(12.9898, 78.233))).mul(43758.5453)));
  vLodD.assign(distance(o, su(L.closeEye)));
}
// THIN_NEAR, THIN_MIN, THIN_GROW as the GLSL prints them (toFixed(1), (2), (2))
const THIN = [300.0, 0.25, 0.6];
export function canopyCards(mat, spec, L, tier = 'near', { cut = false } = {}) {
  const U = mat.userData, close = tier === 'close', mid = tier === 'mid';
  for (const k of Object.keys(U)) if (!CANOPY_KEYS.has(k)) throw new Error(`gpu/vegetation: canopy uniform ${k} not ported`);
  if (!mat.map) throw new Error('gpu/vegetation: canopyCards takes a card material (one with a map)');
  const light = U.needleAux ? 'needle' : U.leafTrans ? 'two' : 'plain';
  const key = mat.customProgramCacheKey(), whole = !!spec.shrub;
  if (whole !== key.includes('-whole')) throw new Error(`gpu/vegetation: the whole-plant hand-over (${key}) disagrees with spec.shrub`);
  if (key.includes('-thin') !== mid) throw new Error(`gpu/vegetation: the mid cards' thinning expected on the mid tier only (${key})`);
  const cv = spec.foliage.color_var || [0, 0], vary = !!(cv[0] || cv[1] || spec.foliage.leaf_on_var);   // (treegen.js canopyMaterial's `vary`)
  if (close !== !!mat.alphaToCoverage) throw new Error('gpu/vegetation: alpha to coverage expected on the close cards only');
  const m = noInstancing(new MeshBasicNodeMaterial()); m.side = mat.side; m.name = `gpu canopy ${tier} ${light}${whole ? ' whole' : ''}${cut ? ' cut' : ''}`;
  m.alphaToCoverage = !!mat.alphaToCoverage;
  // (the species' tint spread as the GLSL prints it, toFixed(4))
  m.userData.gpuSrc = { mat, cv2: [+(2 * cv[0]).toFixed(4), +(2 * cv[1]).toFixed(4)] };
  const g = sharedOf(L, `cards ${tier} ${light} ${whole} ${vary} ${cut ? 'cut' : ''}`, () => canopyCardsGraph(m.userData.gpuSrc, L, tier, cut, light, whole, vary));
  m.vertexNode = g.vertexNode; m.outputNode = g.outputNode;
  return m;
}
// the cards' graph, one per kind (tier, light, whole plant, varied, cut); the species' values per draw from the drawn
// material's userData.gpuSrc ({ mat: the client's material, cv2: the tint spread })
function canopyCardsGraph(first, L, tier, cut, light, whole, vary) {
  const close = tier === 'close', mid = tier === 'mid';
  const vUv = varyingProperty('vec2', 'vMapUv'), vColor = varyingProperty('vec3', 'vColor'), vNormal = varyingProperty('vec3', 'vNormal');
  const vView = varyingProperty('vec3', 'vViewPosition'), vAtmo = varyingProperty('vec3', 'vAtmoPos'), vLodT = varyingProperty('float', 'vLodT');
  const vRank = varyingProperty('float', 'vLeafRank'), vShim = varyingProperty('float', 'vShim'), vTint = varyingProperty('vec3', 'vPlantTint');
  const vLeafH = varyingProperty('float', 'vLeafH'), vLodH = varyingProperty('float', 'vLodH'), vLodD = varyingProperty('float', 'vLodD');
  const m = {};
  m.vertexNode = Fn(builder => {
    const { I, IM } = inst(builder);
    vUv.assign(uv()); vColor.assign(attribute('color', 'vec3'));
    vNormal.assign(viewNormal(I, attribute('normal', 'vec3')));
    const t = positionGeometry.toVar(), rank = attribute('leafRank', 'float');
    if (mid) {   // the mid cards' thinning (every entry's geometry carries cardOff: portVegetation adds the GLSL's default where it has none)
      const off = attribute('cardOff', 'vec4'), thinD = distance(I[3].xyz, cameraPosition);
      const thinF = clamp(pow(float(THIN[0]).div(thinD), 1.5), THIN[1], 1.0).toVar();
      const thinK = select(off.w.lessThanEqual(0.0), float(1.0), pow(thinF, -THIN[2]).mul(float(1.0).sub(smoothstep(thinF, thinF.add(0.08), off.w))));
      t.addAssign(off.xyz.mul(thinK.sub(1.0)));
    }
    if (vary) {
      const pH = plantHash(I[3].xyz).toVar();
      const pV = float(1.0).add(pu(first, s => s.cv2[0]).mul(pH.x.sub(0.5))), pS = pu(first, s => s.cv2[1]).mul(pH.y.sub(0.5)).toVar();
      vTint.assign(pV.mul(vec3(float(1.0).add(pS), 1.0, float(1.0).sub(pS))));
      vRank.assign(mix(rank, pH.z, pu(first, s => s.mat.userData.leafVar.value)));
    } else vRank.assign(rank);
    vShim.assign(shimmerSway(I, IM, t, rank, 1, mid));
    applySeat(L, I, t);
    const wp = IM.mul(vec4(t, 1.0)).toVar(), mv = cameraViewMatrix.mul(wp).toVar();
    if (whole) wholeLod(L, I, vLodH, vLodD);
    const lod = close ? lodClose(L, I) : mid ? lodMid(L, I, LOD_BAND, true) : lodNear(L, I, LOD_BAND, true);
    if (close) vLeafH.assign(attribute('leafHand', 'float'));
    vLodT.assign(lod.T); vAtmo.assign(wp.xyz); vView.assign(mv.xyz.negate());
    return select(lod.collapse, OUTSIDE, cameraProjectionMatrix.mul(mv));
  })();
  const diffuse = pu(first, s => s.mat.color), map = pt(first, s => s.mat.map);
  m.outputNode = clientOutput(Fn(() => {
    if (cut) cutDiscard(vView, cut);   // (the GLSL's at clipping_planes_fragment, before the rest)
    Discard(vRank.greaterThanEqual(pu(first, s => s.mat.userData.leafOn.value)));
    const lodN = whole ? vLodH : ditherN();
    if (close) {
      const leafR = su(L.leafR);
      Discard(lodN.greaterThanEqual(min(vLodT, float(1.0).sub(vLeafH.mul(clamp(leafR.x.add(leafR.y).sub(whole ? vLodD : length(vView)).div(leafR.y.mul(2.0)), 0.0, 1.0))))));
    } else if (mid) Discard(lodN.greaterThanEqual(vLodT));
    else Discard(lodN.lessThan(vLodT));
    const tex = texture(map, vUv).toVar();
    const rgb = diffuse.mul(tex.rgb).mul(vColor).toVar(); if (vary) rgb.mulAssign(vTint);
    const a = tex.a.mul(float(1.0).sub(vShim.mul(0.5))).toVar();
    const aT = pu(first, s => s.mat.alphaTest);
    const alpha = close ? smoothstep(aT, aT.add(fwidth(a)), a).toVar() : float(1.0);
    if (close) Discard(alpha.equal(0.0)); else Discard(a.lessThan(aT));
    const L0 = su(treeLights.sunView), C = su(atmo.sunLight), brdf = rgb.mul(RECIPROCAL_PI).toVar();
    const cl = cloudOnly(vAtmo).toVar();
    let N, direct, indirect;
    if (light === 'needle') {
      const NL = pu(first, s => s.mat.userData.needleLight.value), tint = pu(first, s => s.mat.userData.needleTint.value);
      const nd = needleNormal(normalize(vNormal), vView, vUv, pt(first, s => s.mat.userData.needleAux.value), NL), thin = nd.thin.toVar(); N = nd.normal.toVar();
      const dotNL = saturate(dot(N, L0).add(NL.y).div(float(1.0).add(NL.y)));
      const back = saturate(dot(normalize(vView), L0).negate()).toVar(), b2 = back.mul(back).toVar();
      const tr = NL.z.mul(thin).mul(back.mul(0.25).add(float(0.75).mul(b2).mul(b2)));
      direct = C.mul(brdf).mul(dotNL.add(tr.mul(tint))).toVar();
      const scatter = C.mul(brdf).mul(pu(first, s => s.mat.userData.needleScatterK.value).mul(b2).mul(thin.mul(0.65).add(0.35))).mul(mix(vec3(1.0), tint, 0.6));
      indirect = hemi(N).mul(brdf).toVar();
      direct.mulAssign(cl.mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
      indirect.addAssign(scatter.mul(cl));
    } else {
      N = normalize(vNormal).toVar();
      const dotNL = dot(N, L0).toVar();
      if (light === 'two') {   // RE_Direct_TwoSided; the hemisphere at N and, through the leaf, at -N
        const LT = pu(first, s => s.mat.userData.leafTrans.value);
        direct = C.mul(brdf).mul(saturate(dotNL).add(LT.mul(saturate(dotNL.negate())))).toVar();
        indirect = hemi(N).add(LT.mul(hemi(N.negate()))).mul(brdf).toVar();
      } else {   // RE_Direct_Lambert
        direct = saturate(dotNL).mul(C).mul(brdf).toVar();
        indirect = hemi(N).mul(brdf).toVar();
      }
      direct.mulAssign(cl.mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
    }
    const out = direct.add(indirect).toVar();
    const shL = lum(out).toVar(), shK = vShim.mul(clamp(lum(direct).div(max(shL, 1e-4)), 0.0, 1.0));
    out.assign(mix(out, vec3(1.0, 1.02, 0.94).mul(max(shL.mul(1.8), max(out.r, out.g))), shK));
    return vec4(atmosphereApply(out, vAtmo, cameraPosition), alpha);
  })());
  return m;
}
// the near and close cards (step 1 and 6's name)
export const canopyNear = (mat, spec, L, close = false) => canopyCards(mat, spec, L, close ? 'close' : 'near');

// ---- the close twigs (twigSway(trunkMaterial(patch)) + lodPatch close + patchLambert, as compiled): the cards' wood on the
// close canopy's instances, plain vertex colour, swaying with the crown at its twigT share (crownSwayW at rank 0.5 with no
// spray jitter, plus the whole crown's bow), dithered in as the close canopy is; three's Lambert, front faces only (no
// DOUBLE_SIDED, so the normal is not turned). The squirrel's cut with { cut: LEAF_CUT } only (as the cards; its vViewPosition then
// a varying of its own)
export function twigsClose(mat, L, { cut = false } = {}) {
  const vColor = varyingProperty('vec3', 'vColor'), vNormal = varyingProperty('vec3', 'vNormal'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vLodT = varyingProperty('float', 'vLodT');
  if (mat.side !== THREE.FrontSide || mat.map) throw new Error('gpu/vegetation: the twigs are ported front-sided and without a map');
  const vView = cut ? varyingProperty('vec3', 'vViewPosition') : null;
  const m = noInstancing(new MeshBasicNodeMaterial()); m.side = mat.side; m.name = `gpu twigs close${cut ? ' cut' : ''}`;
  m.vertexNode = Fn(builder => {
    const { I, IM } = inst(builder);
    vColor.assign(attribute('color', 'vec3'));
    vNormal.assign(viewNormal(I, attribute('normal', 'vec3')));
    const t = positionGeometry.toVar();
    const swP = IM.mul(vec4(t, 1.0)).xyz.toVar(), swR = swP.sub(I[3].xyz).toVar(), swS = windSlow(swP).toVar();
    t.addAssign(crownLocal(I, attribute('twigT', 'float').mul(crownSwayW(swR, crownMicro(swR, float(0.5)), swS, float(0.5), 0)).add(crownFlexW(swR, swS, plantPhase(I[3].xyz)))));
    applySeat(L, I, t);
    const wp = IM.mul(vec4(t, 1.0)).toVar(), lod = lodClose(L, I);
    vLodT.assign(lod.T); vAtmo.assign(wp.xyz); if (cut) vView.assign(cameraViewMatrix.mul(wp).xyz.negate());
    return select(lod.collapse, OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(wp));
  })();
  const diffuse = su(ref(mat, 'color'));
  m.outputNode = clientOutput(Fn(() => {
    if (cut) cutDiscard(vView, cut);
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
  const m = noInstancing(new MeshBasicNodeMaterial()); m.side = mat.side; m.name = 'gpu trunk near'; m.userData.gpuSrc = mat;
  const g = sharedOf(L, 'trunkNear', () => trunkNearGraph(mat, L));
  m.vertexNode = g.vertexNode; m.outputNode = g.outputNode;
  return m;
}
function trunkNearGraph(mat, L) {
  const vUv = varyingProperty('vec2', 'vMapUv'), vColor = varyingProperty('vec3', 'vColor'), vNormal = varyingProperty('vec3', 'vNormal');
  const vView = varyingProperty('vec3', 'vViewPosition'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vBarkMix = varyingProperty('float', 'vBarkMix'), vBarkI = varyingProperty('vec4', 'vBarkI');
  const m = {};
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
  const diffuse = pu(mat, s => s.color), map = pt(mat, s => s.map), nrm = pt(mat, s => s.normalMap);
  m.outputNode = clientOutput(Fn(() => {
    // every derivative and implicit-lod sample here, in uniform control flow (WGSL); the GLSL takes them in its branches
    const q0 = dFdx(vView.negate()).toVar(), q1 = dFdy(vView.negate()).toVar(), s0 = dFdx(vUv).toVar(), s1 = dFdy(vUv).toVar();
    const mapN0 = texture(nrm, vUv).xyz.toVar();
    const col = diffuse.toVar(), barkW = vBarkMix.toVar();
    const b = barkSurface(col, { vUv, vView, vNormal, vBarkI, barkW, diffuseR: diffuse.r, map, nrm, barkSp: pu(mat, s => s.userData.barkSp.value),
      barkWx: su(barkUniforms.barkWx), sunView: su(treeLights.sunView), viewMatrix: cameraViewMatrix, camera: cameraPosition, s0, s1, q0, q1 });
    col.mulAssign(vColor);
    const N0 = normalize(vNormal).toVar(), N = N0.toVar();
    const tbn = tangentFrame(q0, q1, s0, s1, N0);
    If(barkW.greaterThan(0.0), () => {
      const mapN = mapN0.mul(2.0).sub(1.0).toVar();
      mapN.assign(vec3(mapN.xy.mul(pu(mat, s => s.normalScale)), mapN.z));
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

// the near casters' graph (one per kind: canopy or trunk, with the map's alpha test or without), its per-species values
// from the drawn material's userData.gpuSrc ({ leafOn, map })
function depthGraph(canopy, hasMap, first, U) {
  const lodR = uniform(0).setGroup(renderGroup).onRenderUpdate(() => U.lodR.value), eye = uniform(U.lodEye.value).setGroup(renderGroup);
  const m = {};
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
  const leafOn = pu(first, s => s.leafOn.value);
  // the map as the game's caster holds it: { value: src.map } taken when Shadows is built, before the season's
  // swap (a deciduous crown's winter twigs or season texture are not its caster's; docs/webgpu-port.md step 7)
  const map = hasMap ? pt(first, s => s.map) : null;
  m.fragmentNode = Fn(() => {
    if (canopy) { Discard(vRank.greaterThanEqual(leafOn)); if (map) Discard(texture(map, vUv).a.lessThan(0.5)); }
    return vec4(1.0);
  })();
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
      const m = noInstancing(new NodeMaterial()); m.side = side; m.colorWrite = false; m.name = `gpu depth ${canopy ? 'canopy' : 'trunk'}`;
      m.polygonOffset = !!src.map; m.polygonOffsetFactor = 1.5; m.polygonOffsetUnits = 2;
      // leafOn and the map read per draw from m.userData.gpuSrc (one graph for every species' caster of a kind)
      const hasMap = !!src.map && 'ALPHA' in defines;
      m.userData.gpuSrc = { leafOn: src.userData.leafOn || { value: 1 }, map: hasMap ? src.map : null };
      const g = sharedOf(U, `depth ${canopy} ${hasMap}`, () => depthGraph(canopy, hasMap, m.userData.gpuSrc, U));
      m.vertexNode = g.vertexNode; m.fragmentNode = g.fragmentNode;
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
// ids: one species id or a list of them (each must be planted). The mid trunk and the close twigs are one material each
// for every species (the client's trunkMat.mid and twigMat); everything else is per species.
// cardOff for a mid card geometry the client built without it: the GLSL reads the attribute's default, (0, 0, 0, 1),
// for which the thinning moves nothing; an explicit attribute of that value gives the node material the same
function withCardOff(geo) {
  if (geo.attributes.cardOff) return geo;
  const n = geo.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a[i * 4 + 3] = 1;
  geo.setAttribute('cardOff', new THREE.BufferAttribute(a, 4)); return geo;
}
const midCanopy = (mat, spec, L) => mat.map ? canopyCards(mat, spec, L, 'mid') : canopyBlobs(mat, spec, L);
export function portVegetation(veg, ids, { mid = null, close = false } = {}) {
  ids = [].concat(ids);
  for (const id of ids) if (!veg.meshes[id]) throw new Error(`gpu/vegetation: ${id} is not planted`);
  veg.group.updateMatrixWorld(true);
  const ident = new THREE.Matrix4();
  const keep = new Set(), mats = {};
  const mt = mid === 'draw' ? trunkMid(veg.trunkMat.mid, veg.lodU) : null, tw = close ? twigsClose(veg.twigMat, veg.lodU) : null;
  for (const id of ids) {
  const canopy = canopyNear(veg.canopyMat[id].near, SPECIES[id], veg.lodU), trunk = trunkNear(veg.barkMat[id].near, veg.lodU);
  mats[id] = { canopy, trunk };
  for (const e of veg.meshes[id]) {
    for (const o of [e.near.canopy, e.near.trunk]) if (!o.matrixWorld.equals(ident)) throw new Error('gpu/vegetation: the near meshes must sit at the origin');
    for (const k of Object.keys(e.near.canopy.geometry.attributes)) if (!['position', 'normal', 'color', 'uv', 'leafRank', 'seatDc'].includes(k)) throw new Error(`gpu/vegetation: canopy attribute ${k} not ported`);
    e.near.canopy.material = canopy; e.near.trunk.material = trunk;
    e.near.canopy.geometry = interleaved(e.near.canopy.geometry); e.near.trunk.geometry = interleaved(e.near.trunk.geometry);
    keep.add(e.near.canopy); keep.add(e.near.trunk);
    for (const a of [e.near.canopy.geometry.attributes.seatDc, e.near.trunk.geometry.attributes.seatDc, e.near.trunk.geometry.attributes.slopeN]) a?.setUsage(THREE.StaticDrawUsage);
  }
  if (mid === 'draw') {
    const cm = veg.canopyMat[id].mid, mc = midCanopy(cm, SPECIES[id], veg.lodU); mats[id].mid = mc;
    const allowed = cm.map ? ['position', 'normal', 'color', 'uv', 'leafRank', 'cardOff', 'seatDc'] : ['position', 'normal', 'color', 'uv', 'leafRank', 'seatDc'];
    for (const e of veg.meshes[id]) {
      for (const k of Object.keys(e.mid.canopy.geometry.attributes)) if (!allowed.includes(k)) throw new Error(`gpu/vegetation: mid canopy attribute ${k} not ported`);
      e.mid.canopy.material = mc; e.mid.trunk.material = mt;
      e.mid.canopy.geometry = interleaved(cm.map ? withCardOff(e.mid.canopy.geometry) : e.mid.canopy.geometry); e.mid.trunk.geometry = interleaved(e.mid.trunk.geometry);
      keep.add(e.mid.canopy); keep.add(e.mid.trunk);
      e.mid.seat.setUsage(THREE.StaticDrawUsage);
    }
  }
  // the close tier (close: true): the close cards, their twigs and the surface roots on the close instances (one matrix
  // buffer for the three, the client's copyClose fills it); the roots draw with the near trunk's own material, as in the
  // client. The close set is the client's CPU code (Vegetation.updateClose / copyClose); the leaf level is not ported, so
  // no leafHand flag is ever raised on the page and the close cards keep their pixels inside leafR
  if (close) {
    const cc = canopyNear(veg.canopyMat[id].close, SPECIES[id], veg.lodU, true); mats[id].close = cc;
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
  }
  const casterOnly = new Set();
  if (mid === 'casters') for (const id of ids) for (const e of veg.meshes[id]) for (const o of [e.mid.canopy, e.mid.trunk]) { o.layers.set(CASTER_LAYER); casterOnly.add(o); }
  // hidden: what the page does not draw; a mesh it draws keeps the visibility the client gives it (a bare crown's canopy
  // stays hidden, as setLookSteps leaves it)
  const hide = () => veg.group.traverse(o => { if (o.isMesh && !keep.has(o) && !casterOnly.has(o)) o.visible = false; });
  hide();
  const first = mats[ids[0]];
  return { canopy: first.canopy, trunk: first.trunk, mats, keep, hide, casterOnly };
}
