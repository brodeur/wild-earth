import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, float, vec2, vec3, vec4, varyingProperty, texture, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, positionLocal,
  normalize, dot, cross, max, clamp, mix, smoothstep, step, saturate, pow, sin, fract, floor, length, fwidth, instanceIndex,
} from 'three/tsl';
import { SHELLS_MAX } from '../hero.js';
import { uniforms as atmo } from '../atmosphere.js';
import { SELF_LIT } from '../animals.js';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { treeLights } from './vegetation.js';
import { RECIPROCAL_PI, hemi, worldNormal, buffers, vAttr, worldOf, skinConsts, skinBody, playerHead, syncBuffers } from './animals.js';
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
// and the GLSL it compiles; no species is named. Part 8: the player's body, its head (PLAYER_HEAD) and the fur's shells
// (HERO_SHELLS: hero.js heroPlayer's shell mesh, a child of the body sharing its vertex buffers, its instance attributes views
// of the body's one instance read by every shell). WebGPU has no instance divisor, so a shell mesh draws from a stand-in
// (shellProxy): the same vertex attributes, and SHELLS_MAX copies of the body's instance matrix and instance attributes,
// copied before each render (syncShells); the shell's index is instanceIndex (the GLSL's gl_InstanceID).
//
// Vertex buffers: one interleaved per-vertex buffer (position, normal, tangent, uv, uv1, skinIndex, skinWeight on the hero
// tiers; position, normal, colour, aPart, aPivot, aPartW, aColorB, uv on a textured rig tier) and one per instance, beside
// the instance matrix's columns. Eleven varyings at most (the normal, tangent, bitangent, uv, hair, view position, world
// position, the decay's three).

const HERO_ATTRS = ['position', 'normal', 'tangent', 'uv', 'uv1', 'skinIndex', 'skinWeight'];
const RIG_MAP_ATTRS = ['position', 'normal', 'color', 'aPart', 'aPivot', 'aPartW', 'aColorB', 'uv'];
const rot = (R, v) => R[0].mul(v.x).add(R[1].mul(v.y)).add(R[2].mul(v.z));   // mat3 (as columns) * v

// a shell mesh's stand-in: { geometry (the shell's vertex attributes, SHELLS_MAX instances of aAnim, aAnim2, aClip, aBend),
// instanceMatrix (SHELLS_MAX matrices), count, name }; syncShells copies the body's one instance into every slot
const SHELLS = new Map();   // shell mesh -> stand-in
function shellProxy(shell) {
  let p = SHELLS.get(shell); if (p) return p;
  const g = new THREE.BufferGeometry(), sg = shell.geometry;
  for (const [n, a] of Object.entries(sg.attributes)) g.setAttribute(n, a.isInstancedBufferAttribute ? new THREE.InstancedBufferAttribute(new Float32Array(SHELLS_MAX * a.itemSize), a.itemSize) : a);
  p = { geometry: g, instanceMatrix: new THREE.InstancedBufferAttribute(new Float32Array(SHELLS_MAX * 16), 16), count: SHELLS_MAX, name: shell.name, src: shell, visible: true };
  SHELLS.set(shell, p); syncShell(p);
  return p;
}
function syncShell(p) {
  const s = p.src, sg = s.geometry, put = (dst, src, k) => { for (let i = 0; i < SHELLS_MAX; i++) dst.array.set(src.array.subarray(0, k), i * k); dst.needsUpdate = true; };
  put(p.instanceMatrix, s.instanceMatrix, 16);
  for (const [n, a] of Object.entries(sg.attributes)) if (a.isInstancedBufferAttribute) put(p.geometry.attributes[n], a, a.itemSize);
  syncBuffers(p);
}
export function syncShells() { for (const p of SHELLS.values()) if (p.src.visible && p.src.parent?.visible) syncShell(p); }

export function heroMaterial(mesh, model, src) {
  const cp = compiledOf(src); if (!cp || !src.map) return null;
  const VD = glslConsts(cp.vs).defs, FD = glslConsts(cp.fs).defs;
  if (['SN_PATH', 'RIG_REPTILE', 'RIG_SNAKE'].some(d => VD.has(d) || FD.has(d))) return null;   // (part 8: PLAYER_HEAD and HERO_SHELLS drawn)
  const SHELL = VD.has('HERO_SHELLS');
  if (SHELL) { if (!VD.has('ANIM_SKIN')) return null; mesh = shellProxy(mesh); }
  const skin = VD.has('ANIM_SKIN');
  if (skin && !model?.skin) return null;
  let PK = null;
  if (!skin) { PK = partConsts(cp.vs); if (!PK.ok) return null; playerHead(PK, src); }
  const HERO = FD.has('HERO'), WEIGHTED = VD.has('ANIM_WEIGHTED');
  const g = mesh.geometry, NM = !!src.normalMap, TAN = NM && !!g.attributes.tangent, AO = !!src.aoMap;
  if (NM && !TAN) return null;   // (three's derivative tangent frame: no textured tier of the client's has a normal map without tangents)
  const e = buffers(mesh, skin ? HERO_ATTRS : RIG_MAP_ATTRS), K = skin ? playerHead(skinConsts(model), src) : null;
  const vN = varyingProperty('vec3', 'vHeroNormal'), vT = TAN ? varyingProperty('vec3', 'vHeroTangent') : null, vB = TAN ? varyingProperty('vec3', 'vHeroBitangent') : null;
  const vUv = varyingProperty('vec2', 'vHeroUv'), vHair = HERO ? varyingProperty('float', 'vHair') : null;
  const vView = varyingProperty('vec3', 'vViewPos'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vDecay = varyingProperty('float', 'vDecay'), vDecayW = varyingProperty('float', 'vDecayW'), vDecayFed = varyingProperty('float', 'vDecayFed');
  const m = new MeshBasicNodeMaterial(); m.name = `gpu animal hero ${mesh.name}`; m.side = src.side;
  m.setupPosition = () => positionLocal;
  // the shells (HERO_SHELLS): transparent, no depth write, normal blending, one pass (as the client's material); their uniforms the client's
  const vLayer = SHELL ? varyingProperty('float', 'vLayer') : null;
  const fur = SHELL ? { shells: su(cp.uniforms.uShells), len: su(cp.uniforms.uFurLen), density: su(cp.uniforms.uFurDensity) } : null;
  if (SHELL) { m.transparent = true; m.depthWrite = false; m.forceSinglePass = true; }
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
    if (SHELL) {   // HERO_VERT: the shell's layer, pushed out along the posed normal by its share of the hair, sagging
      vLayer.assign(float(instanceIndex).add(1.0).div(fur.shells));
      t.addAssign(on.sub(vec3(0.0, vLayer.mul(0.3), 0.0)).mul(vLayer.mul(fur.len).mul(vAttr(e, 'uv1').x)));
    }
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
    const alpha = float(1.0).toVar();
    if (SHELL) {   // HERO_FUR_FRAG: the strands from a hash of the UV, faded to their mean coverage under a pixel
      Discard(vHair.lessThan(0.06));
      const fp = vUv.mul(fur.density).toVar(), cell = floor(fp).toVar(), f = fract(fp).toVar();
      const h = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))).mul(43758.5453)).toVar();
      const len = mix(0.45, 1.0, h.z).toVar();
      const r = float(0.5).mul(max(0.0, float(1.0).sub(vLayer.div(len)))).toVar();
      const d = length(f.sub(h.xy.sub(0.5).mul(0.4).add(0.5))).toVar();
      const px = max(length(fwidth(fp)), 1e-4).toVar();
      const a = step(vLayer, len).mul(float(1.0).sub(smoothstep(r.mul(0.35), r.add(px.mul(0.5)), d))).toVar();
      const covMean = float(0.55).mul(vLayer.oneMinus()).mul(vLayer.oneMinus()).mul(clamp(vLayer.oneMinus().div(0.55), 0.0, 1.0));
      a.assign(mix(a, covMean, smoothstep(0.35, 1.2, px)));
      a.mulAssign(smoothstep(0.06, 0.25, vHair));
      dcol.mulAssign(mix(0.78, 1.12, vLayer));
      alpha.assign(a);
      Discard(a.lessThan(0.03));
    }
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
      const lit = (SHELL ? cloudOnly(vAtmo) : cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, wn, 1.5, 1.5, 1.0))).mul(smoothstep(-0.05, 0.1, sunDir.y));   // (the shells: no cascaded shadow on the rim)
      indirect.addAssign(su(atmo.sunLight).mul(brdf).mul(coat.mul(lit)));
      if (AO) direct.mulAssign(mix(1.0, ao, 0.5));
    }
    let out = atmosphereApply(direct.add(indirect), vAtmo, cameraPosition);
    if (selfLit) out = mix(out, dcol.mul(1.15), su(SELF_LIT));
    return vec4(out, alpha);
  })());
  return m;
}
