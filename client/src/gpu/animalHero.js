import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, float, vec3, vec4, varyingProperty, texture, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, positionLocal,
  normalize, dot, cross, max, clamp, mix, smoothstep, step, saturate, pow,
} from 'three/tsl';
import { uniforms as atmo } from '../atmosphere.js';
import { SELF_LIT } from '../animals.js';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { treeLights } from './vegetation.js';
import { RECIPROCAL_PI, hemi, worldNormal, buffers, vAttr, worldOf, skinConsts, skinBody } from './animals.js';
import { partConsts, partBody } from './animalParts.js';
import { compiledOf, glslConsts } from './animalSums.js';

// Module 10, part 5 (docs/webgpu-port.md): the textured tiers (animalKind 'hero') on the WebGPU page. Two bodies under one
// material, as animalMaterial({ map }) compiles them: the hero pool's tiers (hero.js heroPool: a skinned model's lod0 and
// lod1 swapped to the hero lod1 and lod2, SKIN_BODY with the hero's maps) and the part rig's textured tiers (the ground
// raven's and crow's lod0: ANIM_BODY with a map). Smooth shaded, as three's Lambert with a map: the posed normal
// (objectNormal: animR * normal, normalised on the skin path, mixed by aPartW on a weighted rig) and, with a normal map,
// the posed tangent (HERO_TANGENT) through the instance and view matrices as three's defaultnormal_vertex does, the
// tangent frame (vTangent, vBitangent from the tangent's w) and normal_fragment_maps; the colour map (sRGB, three's texture
// node decodes it) times the material's colour, the hero's grade (saturation, value), DECAY_FRAG; the Lambert with
// patchLambert's cloud and cascaded shadow on the sun term; the occlusion map on the sky term (aomap_fragment) and half
// the sun's, and the coat's rim light (HERO_LIGHT, from TEXCOORD_1.x); the atmosphere, selfLit, the client's output.
// What the material is (hero or not, normal and occlusion maps, the rig's defines) is read from the client's own material
// and the GLSL it compiles; no species is named. The player's body (HERO_SHELLS, PLAYER_HEAD) is not drawn here (null).
//
// Vertex buffers: one interleaved per-vertex buffer (position, normal, tangent, uv, uv1, skinIndex, skinWeight on the hero
// tiers; position, normal, colour, aPart, aPivot, aPartW, aColorB, uv on a textured rig tier) and one per instance, beside
// the instance matrix's columns. Eleven varyings at most (the normal, tangent, bitangent, uv, hair, view position, world
// position, the decay's three).

const HERO_ATTRS = ['position', 'normal', 'tangent', 'uv', 'uv1', 'skinIndex', 'skinWeight'];
const RIG_MAP_ATTRS = ['position', 'normal', 'color', 'aPart', 'aPivot', 'aPartW', 'aColorB', 'uv'];
const rot = (R, v) => R[0].mul(v.x).add(R[1].mul(v.y)).add(R[2].mul(v.z));   // mat3 (as columns) * v

export function heroMaterial(mesh, model, src) {
  const cp = compiledOf(src); if (!cp || !src.map) return null;
  const VD = glslConsts(cp.vs).defs, FD = glslConsts(cp.fs).defs;
  if (['HERO_SHELLS', 'PLAYER_HEAD', 'SN_PATH', 'RIG_REPTILE', 'RIG_SNAKE'].some(d => VD.has(d) || FD.has(d))) return null;
  const skin = VD.has('ANIM_SKIN');
  if (skin && !model?.skin) return null;
  let PK = null;
  if (!skin) { PK = partConsts(cp.vs); if (!PK.ok) return null; }
  const HERO = FD.has('HERO'), WEIGHTED = VD.has('ANIM_WEIGHTED');
  const g = mesh.geometry, NM = !!src.normalMap, TAN = NM && !!g.attributes.tangent, AO = !!src.aoMap;
  if (NM && !TAN) return null;   // (three's derivative tangent frame: no textured tier of the client's has a normal map without tangents)
  const e = buffers(mesh, skin ? HERO_ATTRS : RIG_MAP_ATTRS), K = skin ? skinConsts(model) : null;
  const vN = varyingProperty('vec3', 'vHeroNormal'), vT = TAN ? varyingProperty('vec3', 'vHeroTangent') : null, vB = TAN ? varyingProperty('vec3', 'vHeroBitangent') : null;
  const vUv = varyingProperty('vec2', 'vHeroUv'), vHair = HERO ? varyingProperty('float', 'vHair') : null;
  const vView = varyingProperty('vec3', 'vViewPos'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vDecay = varyingProperty('float', 'vDecay'), vDecayW = varyingProperty('float', 'vDecayW'), vDecayFed = varyingProperty('float', 'vDecayFed');
  const m = new MeshBasicNodeMaterial(); m.name = `gpu animal hero ${mesh.name}`; m.side = src.side;
  m.setupPosition = () => positionLocal;
  m.vertexNode = Fn(() => {
    const B = skin ? skinBody(e, mesh, model, K, { lit: true }) : partBody(e, mesh, PK, { lit: true });
    const { t, R, I, dec, decW, decFed } = B;
    vDecay.assign(dec); vDecayFed.assign(decFed); vDecayW.assign(decW);
    const normal = vAttr(e, 'normal');
    // beginnormal (the map path: the pose's rotation on the normal)
    const on = (skin ? normalize(rot(R, normal)) : WEIGHTED ? normalize(mix(normal, rot(R, normal), vAttr(e, 'aPartW'))) : rot(R, normal)).toVar();
    // defaultnormal_vertex with instancing: the normal over the instance's squared scales, then the instance's and the view's rotation
    const i0 = I[0].xyz, i1 = I[1].xyz, i2 = I[2].xyz;
    const n2 = on.div(vec3(dot(i0, i0), dot(i1, i1), dot(i2, i2))), n3 = rot([i0, i1, i2], n2);
    vN.assign(normalize(cameraViewMatrix.mul(vec4(n3, 0.0)).xyz));
    if (TAN) {
      const tg = vAttr(e, 'tangent');
      const ot = skin ? normalize(rot(R, tg.xyz)) : tg.xyz;   // HERO_TANGENT
      const tv = normalize(cameraViewMatrix.mul(vec4(rot([i0, i1, i2], ot), 0.0)).xyz).toVar();
      vT.assign(tv); vB.assign(normalize(cross(vN, tv).mul(tg.w)));
    }
    vUv.assign(vAttr(e, 'uv'));   // (the maps' transforms are the identity, channel 0)
    if (HERO) vHair.assign(vAttr(e, 'uv1').x);
    const wp = worldOf(I, t).toVar(), mv = cameraViewMatrix.mul(wp).toVar();
    vView.assign(mv.xyz.negate()); vAtmo.assign(wp.xyz);
    return cameraProjectionMatrix.mul(mv);
  })();
  const selfLit = /\|selflit/.test(src.customProgramCacheKey?.() || '');
  const diffuse = su({ value: src.color });
  const heroU = HERO ? (() => { const sh = cp.uniforms; return { rim: su(sh.uHeroRim), sat: su(sh.uHeroSat), val: su(sh.uHeroVal) }; })() : null;
  const normalScale = NM ? su({ value: src.normalScale }) : null, aoI = AO ? su({ value: src.aoMapIntensity }) : null;
  m.outputNode = clientOutput(Fn(() => {
    const dcol = diffuse.mul(texture(src.map, vUv).rgb).toVar();   // map_fragment
    if (HERO) dcol.assign(mix(vec3(dot(dcol, vec3(0.2126, 0.7152, 0.0722))), dcol, heroU.sat).mul(heroU.val));   // the hero's grade
    If(vDecay.greaterThan(0.0), () => {   // DECAY_FRAG
      const dkReach = clamp(max(vDecayFed.mul(1.6), smoothstep(0.28, 0.5, vDecay).mul(0.18)), 0.0, 1.0).toVar();
      const dkOpen = smoothstep(dkReach.oneMinus(), dkReach.oneMinus().add(0.1), vDecayW).mul(step(0.001, dkReach)).toVar();
      const dkDry = smoothstep(0.5, 0.85, vDecay).toVar(), dkLum = dot(dcol, vec3(0.2126, 0.7152, 0.0722)).toVar();
      dcol.mulAssign(float(1.0).sub(smoothstep(0.08, 0.3, vDecay).mul(0.25).mul(dkDry.oneMinus())));
      dcol.assign(mix(dcol, vec3(0.17, 0.055, 0.04), dkOpen));
      dcol.assign(mix(dcol, vec3(0.30, 0.25, 0.18).mul(dkLum.mul(0.8).add(0.6)).mul(float(1.0).sub(dkOpen.mul(0.4))), dkDry));
    });
    // normal_fragment_begin (smooth, front side) and normal_fragment_maps (tangent space)
    const N = normalize(vN).toVar();
    if (NM) {
      const mapN = texture(src.normalMap, vUv).xyz.mul(2.0).sub(1.0).toVar();
      mapN.assign(vec3(mapN.xy.mul(normalScale), mapN.z));
      N.assign(normalize(normalize(vT).mul(mapN.x).add(normalize(vB).mul(mapN.y)).add(N.mul(mapN.z))));
    }
    const brdf = dcol.mul(RECIPROCAL_PI).toVar();
    const direct = saturate(dot(N, su(treeLights.sunView))).mul(su(atmo.sunLight)).mul(brdf).toVar(), indirect = hemi(N).mul(brdf).toVar();
    const ao = AO ? texture(src.aoMap, vUv).r.sub(1.0).mul(aoI).add(1.0).toVar() : null;
    if (AO) indirect.mulAssign(ao);   // aomap_fragment
    const wn = worldNormal(N).toVar();
    direct.mulAssign(cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, wn, 1.5, 1.5, 1.0)));   // patchLambert
    if (HERO) {   // HERO_LIGHT: the coat's rim, and the occlusion on half the sun
      const sunDir = su(atmo.sunDir), hV = normalize(cameraPosition.sub(vAtmo)).toVar();
      const rim = pow(float(1.0).sub(saturate(dot(wn, hV))), 3.0), back = saturate(dot(hV.negate(), sunDir)).toVar();
      const coat = rim.mul(float(0.12).add(float(1.3).mul(back).mul(back))).mul(smoothstep(0.05, 0.3, vHair)).mul(heroU.rim);
      const lit = cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, wn, 1.5, 1.5, 1.0)).mul(smoothstep(-0.05, 0.1, sunDir.y));
      indirect.addAssign(su(atmo.sunLight).mul(brdf).mul(coat.mul(lit)));
      if (AO) direct.mulAssign(mix(1.0, ao, 0.5));
    }
    let out = atmosphereApply(direct.add(indirect), vAtmo, cameraPosition);
    if (selfLit) out = mix(out, dcol.mul(1.15), su(SELF_LIT));
    return vec4(out, 1.0);
  })());
  return m;
}
