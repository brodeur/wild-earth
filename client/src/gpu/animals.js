import * as THREE from 'three';
import { MeshBasicNodeMaterial, NodeMaterial } from 'three/webgpu';
import {
  Fn, If, float, int, ivec2, ivec4, vec3, vec4, mat3, mat4, bufferAttribute, instancedBufferAttribute, varyingProperty, uniformArray, texture, textureLoad,
  cameraPosition, cameraProjectionMatrix, cameraViewMatrix, positionLocal, normalize, dot, cross, abs, max, min, clamp, mix, smoothstep, step, floor, cos, sin,
  saturate, dFdx, select,
} from 'three/tsl';
import { dFdy } from './flipy.js';
import { uniforms as atmo } from '../atmosphere.js';
import { SELF_LIT } from '../animals.js';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow, csmDepth, planarClip } from './shadows.js';
import { instanceColumns, treeLights } from './vegetation.js';
import { animalKind, animalMeshes, modelOf, compiledOf, INST_ATTRS } from './animalSums.js';
import { partMaterial, partDepthMaterial, planarPartMaterial } from './animalParts.js';
import { heroMaterial, syncShells } from './animalHero.js';
import { syncSnPaths } from './animalReptiles.js';

// The animals on the WebGPU page (docs/webgpu-port.md, module 10): the client's own Animals (animals.js: its models,
// tiers, far herds, attributes and per-frame arrays, animalModels.js unchanged) drawn by node materials that write out
// the GLSL animalMaterial compiles for each mesh. Part 1: the skin path with vertex colours (SKIN_DECL and SKIN_BODY:
// four joints' matrices fetched from the bone texture at two frames of a clip, a second clip blended in, a live row, the
// antlers, the legs' stepping turn, the head's lead, the spine's bend; DECAY_BODY and DECAY_FRAG), on three's Lambert,
// flat shaded, with patchLambert's cloud and cascaded shadow on the sun term and the aerial perspective, selfLit for the
// playable species, then the client's output transform. The model's constants are read from the client's model (its
// skin table, joints, antler pivots, decay box) as animalModels.js compiles them in; no species is named.
//
// Vertex buffers: every attribute the path reads interleaved into one per-vertex buffer (position, normal, colour,
// skinIndex, skinWeight, and the antlers' aAntler, aTine) and one per-instance buffer (aAnim, aClip, aBend, aAnim2),
// beside the instance matrix's columns (gpu/vegetation.js instanceColumns): three buffers where three would bind 9-13
// (WebGPU's limit is 8). sync() copies the client's instance attributes into the interleaved one when their versions move.

export const RECIPROCAL_PI = 0.3183098861837907;
const f4 = x => +(+x || 0).toFixed(4);   // the GLSL's constants are written with toFixed(4) (animalModels.js skinDecl, antlerDecl)
export const hemi = N => mix(su(atmo.ambientGround), su(atmo.ambientSky), dot(N, su(treeLights.upView)).mul(0.5).add(0.5));
export const worldNormal = N => normalize(vec4(N, 0.0).mul(cameraViewMatrix).xyz);   // transformNormalByInverseViewMatrix
export const OUTSIDE = vec4(2.0, 2.0, 2.0, 1.0);

// RY(a) * v as GLSL's mat3(c, 0, -s, 0, 1, 0, s, 0, c) * v (skinRY): the columns summed, written out
const rotY = (a, v) => { const c = cos(a), s = sin(a); return vec3(c.mul(v.x).add(s.mul(v.z)), v.y, s.negate().mul(v.x).add(c.mul(v.z))); };
// a mat4 kept as its four vec4 columns, so blends are element by element as GLSL's matrix arithmetic
const mScale = (M, k) => M.map(c => c.mul(k));
const mAdd = (A, B) => A.map((c, i) => c.add(B[i]));
const mVar = M => M.map(c => c.toVar());
const mAssign = (A, B) => A.forEach((c, i) => c.assign(B[i]));
const mApply = (M, p) => M[0].mul(p.x).add(M[1].mul(p.y)).add(M[2].mul(p.z)).add(M[3].mul(p.w));   // M * p
const m3Apply = (M, v) => M[0].xyz.mul(v.x).add(M[1].xyz.mul(v.y)).add(M[2].xyz.mul(v.z));      // mat3(M) * v

// the per-vertex and per-instance buffers of one mesh's geometry: one per-instance buffer a geometry, and one per-vertex
// buffer for each list of names asked for (the hero tier's lit material and the planar shadow sharing its geometry read
// different lists)
const BUF = new WeakMap();
export function buffers(mesh, names) {
  const g = mesh.geometry;
  let G = BUF.get(g);
  if (!G) {
    // per instance: aAnim, aClip, aBend, aAnim2 (those the geometry has), 4 floats each
    const inst = INST_ATTRS.filter(n => g.attributes[n]?.isInstancedBufferAttribute), cap = inst.length ? g.attributes[inst[0]].count : 0;
    const iarr = new Float32Array(Math.max(1, cap) * 4 * Math.max(1, inst.length));
    const iib = new THREE.InstancedInterleavedBuffer(iarr, 4 * Math.max(1, inst.length), 1);
    G = { inst, iib, cap, ver: inst.map(() => -1), v: new Map() };
    BUF.set(g, G);
  }
  const key = names.join();
  let e = G.v.get(key);
  if (!e) {
    const A = g.attributes, cols = [], offs = {};
    let stride = 0;
    for (const n of names) { const a = A[n]; if (!a || a.isInstancedBufferAttribute) continue; offs[n] = { off: stride, size: a.itemSize }; stride += a.itemSize; cols.push([n, a]); }
    const count = A.position.count, arr = new Float32Array(count * stride);
    for (const [n, a] of cols) { const { off, size } = offs[n]; for (let i = 0; i < count; i++) for (let c = 0; c < size; c++) arr[i * stride + off + c] = a.getComponent(i, c); }
    const ib = new THREE.InterleavedBuffer(arr, stride);
    e = { ib, offs, stride, inst: G.inst, iib: G.iib, cap: G.cap, nodes: {} };
    G.v.set(key, e);
  }
  return e;
}
const vtype = n => ['', 'float', 'vec2', 'vec3', 'vec4'][n];
export const vAttr = (e, n) => e.nodes[n] ||= bufferAttribute(e.ib, vtype(e.offs[n].size), e.stride, e.offs[n].off);
export const iAttr = (e, n) => { const i = e.inst.indexOf(n); return i < 0 ? null : (e.nodes['i' + n] ||= instancedBufferAttribute(e.iib, 'vec4', 4 * e.inst.length, 4 * i)); };
export function syncBuffers(mesh) {
  const e = BUF.get(mesh.geometry); if (!e) return;
  const g = mesh.geometry, k = e.inst.length;
  let moved = false;
  e.inst.forEach((n, i) => { const a = g.attributes[n]; if (a.version !== e.ver[i]) { moved = true; e.ver[i] = a.version; } });
  if (!moved) return;
  const n = Math.min(e.cap, mesh.count), out = e.iib.array;
  e.inst.forEach((name, i) => { const src = g.attributes[name].array; for (let j = 0; j < n; j++) for (let c = 0; c < 4; c++) out[(j * k + i) * 4 + c] = src[j * 4 + c]; });
  e.iib.needsUpdate = true;
}

// ---- the skin path's body: SKIN_BODY then DECAY_BODY's displacement, for the lit material and its two twins (the depth
// caster, the planar shadow), as animBody gives all three in the GLSL. Called inside a vertex Fn; returns the posed point
// t (model space), its rotation R (animR, as columns), the instance columns I, the decay's stage and weight (dec, decW:
// vDecay and vDecayW, the weight only with lit) and the fed share (decFed), and the attribute nodes the callers read.
const BODY_ATTRS = model => ['position', 'normal', 'color', 'skinIndex', 'skinWeight', ...(model.antler ? ['aAntler', 'aTine'] : [])];
export function skinConsts(model) {
  const sk = model.skin;
  const nJ = sk.joints?.length || 0, hs = new Set(sk.head?.set || []), L = sk.legs;
  const g = model.geometry || model.tiers?.[0]; let dc = [0, 0.2, 0], dhz = 0.5, dhy = 0.2;   // decayConsts
  if (g) { if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox; if (b && isFinite(b.min.x) && isFinite(b.max.x)) { dc = [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2]; dhz = Math.max(0.02, (b.max.z - b.min.z) / 2); dhy = Math.max(0.01, (b.max.y - b.min.y) / 2); } }
  return {
    bones: texture(sk.tex).setUpdateMatrix(false), ratio: f4(sk.ratio), L,   // (texelFetch: no uv transform, gpu/shared.js st)
    clips: uniformArray(sk.table.map(c => new THREE.Vector4(+c.first.toFixed(1), +c.count.toFixed(1), c.loop ? 1 : 0, 0)), 'vec4'),
    headArr: sk.head && nJ ? uniformArray(Array.from({ length: nJ }, (_, j) => hs.has(j) ? 1 : 0), 'float') : null,
    neck: sk.head && nJ ? vec3(...sk.head.pivot.map(f4)) : null,
    roleArr: L ? uniformArray(L.roles.map(r => +r.toFixed(1)), 'float') : null,
    decayC: vec3(...dc.map(f4)), decayHz: float(f4(dhz)), decayHy: float(f4(dhy)),
  };
}
// PLAYER_HEAD (part 8: the player's body, animalMaterial's head): the look's uHeadYaw, the client's own { value } (its
// compiled uniforms), into a body's constants as K.head; nothing on a program without it (the AI's meshes, the depth twins)
export function playerHead(K, src) {
  const cp = compiledOf(src);
  if (cp && /#define PLAYER_HEAD\b/.test(cp.vs) && cp.uniforms.uHeadYaw) K.head = su(cp.uniforms.uHeadYaw);
  return K;
}
export function skinBody(e, mesh, model, K, { lit = false } = {}) {
  const live = !!model.live, antler = !!model.antler, { bones, ratio, clips, headArr, neck, L, roleArr, decayC, decayHz, decayHy } = K;
  const I = instanceColumns(mesh.instanceMatrix);
  const position = vAttr(e, 'position'), normal = vAttr(e, 'normal'), skinIndex = vAttr(e, 'skinIndex'), skinWeight = vAttr(e, 'skinWeight');
  const D4 = () => vec4(0.0, 0.0, 0.0, 1.0);   // (an instance attribute the geometry lacks: WebGL's default value for an unbound attribute)
  const aAnim = iAttr(e, 'aAnim') || D4(), aClip = iAttr(e, 'aClip') || D4(), aBend = iAttr(e, 'aBend') || D4(), aAnim2 = iAttr(e, 'aAnim2') || D4();
  const j = ivec4(skinIndex.add(0.5)).toVar();
  const bone = (frame, jj) => {
    const r0 = textureLoad(bones, ivec2(jj.mul(3), frame), int(0)).toVar(), r1 = textureLoad(bones, ivec2(jj.mul(3).add(1), frame), int(0)).toVar(), r2 = textureLoad(bones, ivec2(jj.mul(3).add(2), frame), int(0)).toVar();
    return [vec4(r0.x, r1.x, r2.x, 0.0), vec4(r0.y, r1.y, r2.y, 0.0), vec4(r0.z, r1.z, r2.z, 0.0), vec4(r0.w, r1.w, r2.w, 0.0).mul(ratio).add(vec4(0.0, 0.0, 0.0, 1.0))];
  };
  const jx = [j.x, j.y, j.z, j.w], wx = [skinWeight.x, skinWeight.y, skinWeight.z, skinWeight.w];
  // skinClip(c, phase)
  const skinClip = (c, phase) => {
    const fp = c.x.add(clamp(phase, 0.0, 0.99999).mul(c.y)).toVar();
    const f0 = int(floor(fp)).toVar(), f1 = f0.add(1).toVar(), last = int(c.x.add(c.y)).sub(1);
    If(f1.greaterThan(last), () => { f1.assign(select(c.z.greaterThan(0.5), int(c.x), last)); });
    const u = fp.sub(floor(fp)).toVar();
    const M = mVar(mScale(mAdd(mScale(bone(f0, jx[0]), u.oneMinus()), mScale(bone(f1, jx[0]), u)), wx[0]));
    for (let q = 1; q < 4; q++) If(wx[q].greaterThan(0.0), () => { mAssign(M, mAdd(M, mScale(mAdd(mScale(bone(f0, jx[q]), u.oneMinus()), mScale(bone(f1, jx[q]), u)), wx[q]))); });
    return M;
  };
  const skinFrame = frame => {
    const M = mVar(mScale(bone(frame, jx[0]), wx[0]));
    for (let q = 1; q < 4; q++) If(wx[q].greaterThan(0.0), () => { mAssign(M, mAdd(M, mScale(bone(frame, jx[q]), wx[q]))); });
    return M;
  };
  const animPos = position.toVar();
  if (antler) {   // ANIM_ANTLER
    const aAntler = vAttr(e, 'aAntler'), aTine = vAttr(e, 'aTine');
    If(aAntler.greaterThan(0.0), () => {
      const side = select(position.x.greaterThanEqual(0.0), float(1.0), float(-1.0)).toVar(), tine = int(aTine.add(0.5)).toVar();
      const burr = vec3(side.mul(f4(model.antler.burr[0])), f4(model.antler.burr[1]), f4(model.antler.burr[2])).toVar();
      animPos.addAssign(normal.mul(float(0.0045).mul(float(1.0).sub(aAntler.mul(0.55))).mul(aAnim2.y)));
      If(tine.equal(1), () => { animPos.assign(mix(animPos, vec3(side.mul(f4(model.antler.fork[0])), f4(model.antler.fork[1]), f4(model.antler.fork[2])), aAnim2.z)); });
      If(tine.notEqual(3), () => { animPos.assign(burr.add(animPos.sub(burr).mul(aAnim2.x))); });
    });
  }
  const S = [0, 1, 2, 3].map(() => vec4(0.0, 0.0, 0.0, 0.0).toVar());
  const clipM = () => skinClip(clips.element(int(aClip.x.add(0.5))), aClip.y);
  if (live) If(aClip.x.lessThan(-0.5), () => { mAssign(S, skinFrame(int(aClip.x.negate().sub(0.5)))); }).Else(() => { mAssign(S, clipM()); });
  else mAssign(S, clipM());
  If(aClip.w.greaterThan(0.001), () => {
    const clipB = floor(aClip.z).toVar();
    mAssign(S, mAdd(mScale(S, aClip.w.oneMinus()), mScale(skinClip(clips.element(int(clipB.add(0.5))), aClip.z.sub(clipB)), aClip.w)));
  });
  const R = [S[0].xyz.toVar(), S[1].xyz.toVar(), S[2].xyz.toVar()];   // animR = mat3(skinM), as columns
  const t = mApply(S, vec4(animPos, 1.0)).xyz.toVar();
  if (L) If(abs(aBend.z).add(abs(aBend.w)).greaterThan(0.002), () => {   // SKIN_LEGS: the stepping turn
    const ref = skinFrame(int(L.ref | 0)), legD = t.sub(mApply(ref, vec4(animPos, 1.0)).xyz).toVar();
    const lr = vec4(roleArr.element(j.x), roleArr.element(j.y), roleArr.element(j.z), roleArr.element(j.w)).toVar();
    const wF = dot(step(0.5, lr).mul(step(lr, vec4(1.5))), skinWeight).toVar(), wH = dot(step(1.5, lr), skinWeight).toVar();
    If(wF.greaterThan(0.0), () => { t.addAssign(wF.mul(rotY(aBend.z, legD).sub(legD))); });
    If(wH.greaterThan(0.0), () => { t.addAssign(wH.mul(rotY(aBend.w, legD).sub(legD))); });
  });
  if (headArr) {   // SKIN_HEAD (PLAYER_HEAD, the player's body: the look's uHeadYaw added, K.head; part 8)
    const headYaw = K.head ? aBend.y.add(K.head).toVar() : aBend.y;
    If(abs(headYaw).greaterThan(0.0005), () => {
      const headW = dot(vec4(headArr.element(j.x), headArr.element(j.y), headArr.element(j.z), headArr.element(j.w)), skinWeight).toVar();
      If(headW.greaterThan(0.0), () => { const hp = mApply(S, vec4(neck, 1.0)).xyz.toVar(); t.assign(mix(t, rotY(headYaw, t.sub(hp)).add(hp), headW)); });
    });
  }
  if (L) If(abs(aBend.x).greaterThan(0.0005), () => {   // SKIN_LEGS: the spine's bend
    const bendT = smoothstep(f4(L.hipZ), f4(L.neckZ), animPos.z).toVar();
    If(bendT.greaterThan(0.0), () => {
      const a = aBend.x.mul(bendT).toVar(), bc = vec3(0.0, t.y, f4(L.hipZ)).toVar();
      t.assign(rotY(a, t.sub(bc)).add(bc));
      R.forEach(c => c.assign(rotY(a, c)));   // animR = bendR * animR, column by column
    });
  });
  // DECAY_BODY (every path's body: the twins' too; only the lit material reads the weight)
  const dkV = select(aAnim.x.lessThan(-0.5), aAnim.x.negate().sub(1.0), float(0.0)).toVar(), dkK = floor(dkV.mul(0.5).add(0.0001)).toVar();
  const dec = clamp(dkV.sub(dkK.mul(2.0)), 0.0, 1.0).toVar(), decW = float(0.0).toVar();
  If(dec.greaterThan(0.0), () => {
    const dkTw = float(1.0).sub(smoothstep(0.45, 0.95, abs(position.z.sub(decayC.z)).div(decayHz))).toVar();
    const dkUp = normalize(vec3(I[0].y, I[1].y, I[2].y)).toVar();
    const dkBloat = smoothstep(0.04, 0.22, dec).mul(float(1.0).sub(smoothstep(0.3, 0.5, dec))).toVar(), dkDry = smoothstep(0.45, 0.8, dec).toVar();
    const dkRel = t.sub(decayC).toVar(), dkRadial = dkRel.sub(vec3(0.0, 0.0, dkRel.z));
    t.addAssign(dkRadial.mul(dkBloat.mul(0.22).sub(dkDry.mul(0.17))).mul(dkTw));
    const dkH = dot(t.sub(decayC), dkUp).add(decayHy).toVar();
    t.subAssign(dkUp.mul(dkH).mul(0.22).mul(dkDry).mul(dkTw));
    if (lit) {
      const dkMid = float(1.0).sub(clamp(abs(position.z.sub(decayC.z)).div(decayHz), 0.0, 1.0));
      decW.assign(dkMid.mul(smoothstep(0.15, 0.6, dot(normalize(m3Apply(R, normal)), dkUp))));
    }
  });
  return { t, R, I, dec, decW, decFed: dkK.div(15.0), aAnim, aAnim2, position, normal };
}
// the instance's world point of a posed model point (the meshes' world matrix is the identity)
export const worldOf = (I, t) => I[0].mul(t.x).add(I[1].mul(t.y)).add(I[2].mul(t.z)).add(I[3]);

// ---- the skin path (animalMaterial without a map, model.skin): SKIN_BODY + DECAY_BODY, three's Lambert vertex chain
export function skinMaterial(mesh, model, src) {
  const antler = !!model.antler;
  const e = buffers(mesh, BODY_ATTRS(model)), K = playerHead(skinConsts(model), src);
  const vColor = varyingProperty('vec3', 'vColor'), vView = varyingProperty('vec3', 'vViewPos'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vDecay = varyingProperty('float', 'vDecay'), vDecayW = varyingProperty('float', 'vDecayW'), vDecayFed = varyingProperty('float', 'vDecayFed');
  const m = new MeshBasicNodeMaterial(); m.name = `gpu animal skin ${mesh.name}`; m.side = src.side;
  m.setupPosition = () => positionLocal;   // the instancing is this material's own (the columns)
  m.vertexNode = Fn(() => {
    const { t, I, dec, decW, decFed, aAnim2 } = skinBody(e, mesh, model, K, { lit: true });
    vDecay.assign(dec); vDecayFed.assign(decFed); vDecayW.assign(decW);
    // color_vertex (vertex colours; the antlers' velvet)
    vColor.assign(vAttr(e, 'color').xyz);
    if (antler) If(vAttr(e, 'aAntler').greaterThan(0.0).and(int(vAttr(e, 'aTine').add(0.5)).notEqual(3)), () => { vColor.assign(mix(vColor, vec3(0.13, 0.095, 0.07), aAnim2.y)); });
    // project_vertex with instancing, then patchLambert's vAtmoPos (the meshes' world matrix is the identity)
    const wp = worldOf(I, t).toVar();
    const mv = cameraViewMatrix.mul(wp).toVar();
    vView.assign(mv.xyz.negate()); vAtmo.assign(wp.xyz);
    return cameraProjectionMatrix.mul(mv);
  })();
  const selfLit = /\|selflit/.test(src.customProgramCacheKey?.() || '');
  const diffuse = su({ value: src.color });   // (held by reference: three's uniform reads the Color itself)
  m.outputNode = clientOutput(Fn(() => {
    // diffuseColor and color_fragment, then DECAY_FRAG
    const dcol = diffuse.mul(vColor).toVar();
    If(vDecay.greaterThan(0.0), () => {
      const dkReach = clamp(max(vDecayFed.mul(1.6), smoothstep(0.28, 0.5, vDecay).mul(0.18)), 0.0, 1.0).toVar();
      const dkOpen = smoothstep(dkReach.oneMinus(), dkReach.oneMinus().add(0.1), vDecayW).mul(step(0.001, dkReach)).toVar();
      const dkDry = smoothstep(0.5, 0.85, vDecay).toVar(), dkLum = dot(dcol, vec3(0.2126, 0.7152, 0.0722)).toVar();
      dcol.mulAssign(float(1.0).sub(smoothstep(0.08, 0.3, vDecay).mul(0.25).mul(dkDry.oneMinus())));
      dcol.assign(mix(dcol, vec3(0.17, 0.055, 0.04), dkOpen));
      dcol.assign(mix(dcol, vec3(0.30, 0.25, 0.18).mul(dkLum.mul(0.8).add(0.6)).mul(float(1.0).sub(dkOpen.mul(0.4))), dkDry));
    });
    // normal_fragment_begin, FLAT_SHADED: the face's normal from the view position's derivatives
    const N = normalize(cross(dFdx(vView), dFdy(vView))).toVar();
    const brdf = dcol.mul(RECIPROCAL_PI).toVar();
    const direct = saturate(dot(N, su(treeLights.sunView))).mul(su(atmo.sunLight)).mul(brdf).toVar(), indirect = hemi(N).mul(brdf);
    direct.mulAssign(cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
    let out = atmosphereApply(direct.add(indirect), vAtmo, cameraPosition);
    if (selfLit) out = mix(out, dcol.mul(1.15), su(SELF_LIT));
    return vec4(out, 1.0);
  })());
  return m;
}

// ---- the skin path's depth twin (animalDepthMaterial: the same body, gl_Position = P V M I transformed, no colour,
// double sided), for the Shadows' caster proxy of a mesh (cascade 0; the proxy shares the mesh's geometry and instance
// matrix, so the buffers are the mesh's)
export function skinDepthMaterial(mesh, model) {
  const e = buffers(mesh, BODY_ATTRS(model)), K = skinConsts(model);
  const m = new NodeMaterial(); m.name = `gpu animal caster ${mesh.name}`; m.side = THREE.DoubleSide; m.colorWrite = false;
  m.setupPosition = () => positionLocal;
  m.vertexNode = Fn(() => {
    const { t, I } = skinBody(e, mesh, model, K);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(worldOf(I, t));
  })();
  m.fragmentNode = vec4(1.0);
  return m;
}
// a caster proxy of an animal mesh whose path is not ported: nothing drawn (the proxy follows the mesh's visibility, and
// the page hides such meshes; this keeps a GLSL depth material off the WebGPU renderer if one is ever shown)
export function noCasterMaterial() {
  const m = new NodeMaterial(); m.name = 'gpu animal caster (not ported)'; m.colorWrite = false;
  m.setupPosition = () => positionLocal; m.vertexNode = OUTSIDE; m.fragmentNode = vec4(1.0);
  return m;
}

// ---- the planar shadow (planarShadowMaterial) of a skinned model: the posed body squashed along the sun onto the plane
// through the feet (the instance's origin, lifted by the bedded drop and 0.08 m), translucent, faded by the cascaded
// shadows' strength and the sun's height, and (nearFade) inside cascade 0's box; drawn raw (no light, no tone map, no
// encode: the ShaderMaterial's gl_FragColor). Its constants (drop, nearFade, opacity) are read from the client's material.
export function planarMaterial(mesh, model, src) {
  const e = buffers(mesh, BODY_ATTRS(model)), K = skinConsts(model);
  const vs = src.vertexShader || '', dm = vs.match(/float ground = m\[3\]\.y \+ ([-\d.]+) \* aAnim\.z/);
  const drop = dm ? +dm[1] : 0, nearFade = /smoothstep\(0\.02, 0\.08, edge\)/.test(vs), opacity = src.uniforms.opacity;
  const vFade = varyingProperty('float', 'vFade');
  const sunDir = su(atmo.sunDir), csmStrength = su(atmo.csmStrength), csm0 = su({ value: atmo.csmMatrix.value[0] }, 'mat4');   // (the array's matrices are copied into)
  const m = new NodeMaterial(); m.name = `gpu animal planar ${mesh.name}`;
  m.transparent = true; m.depthWrite = true; m.depthFunc = THREE.LessDepth; m.side = THREE.DoubleSide;
  m.polygonOffset = true; m.polygonOffsetFactor = src.polygonOffsetFactor; m.polygonOffsetUnits = src.polygonOffsetUnits;
  m.forceSinglePass = true;   // (a ShaderMaterial's: one pass, both sides)
  m.setupPosition = () => positionLocal;
  m.vertexNode = Fn(() => {
    const { t, I, aAnim } = skinBody(e, mesh, model, K);
    const w = mat4(I[0], I[1], I[2], I[3]).mul(vec4(t, 1.0)).toVar();   // (m * vec4(transformed, 1.0), as the GLSL writes it)
    const ground = (drop > 0 ? I[3].y.add(float(drop).mul(aAnim.z).mul(I[0].xyz.length())) : I[3].y).add(0.08).toVar();
    const L = vec3(sunDir.x, max(sunDir.y, 0.12), sunDir.z).toVar();
    const q = w.xyz.sub(L.mul(max(w.y.sub(ground), 0.0).div(L.y))).toVar();   // w.xyz -= L * (max(w.y - ground, 0.0) / L.y); w.y = ground
    w.assign(vec4(q.x, ground, q.z, w.w));
    const fade = csmStrength.mul(smoothstep(0.03, 0.15, sunDir.y)).toVar();
    if (nearFade) {
      const c0h = csm0.mul(vec4(I[3].xyz, 1.0)).xyz, c0 = vec3(c0h.x, c0h.y, csmDepth(c0h.z)).toVar();   // (z: the GLSL's 0..1 on either backend)
      const edge = min(min(c0.x, c0.x.oneMinus()), min(min(c0.y, c0.y.oneMinus()), min(c0.z, c0.z.oneMinus())));
      fade.mulAssign(float(1.0).sub(smoothstep(0.02, 0.08, edge)));
    }
    vFade.assign(fade);
    return planarClip(w);   // (projectionMatrix * viewMatrix * w, rounded as the game's: gpu/shadows.js)
  })();
  m.fragmentNode = vec4(0.02, 0.025, 0.02, su(opacity).mul(vFade));
  return m;
}

// The port: a node material for every mesh of a ported path (part 1: 'skin'; part 2: 'planar', the skinned models'
// planar shadows; part 3: 'rig', 'part' and 'planarPart', gpu/animalParts.js), made once per mesh (each mesh has its own buffers); every other mesh of the group hidden by the page's
// applyState. sync() before each render. The casters (part 2) come through shadows.js's `caster` seam (animalShadowMaterials).
export function portAnimals(A, { kinds = ['skin', 'planar'] } = {}) {
  const made = new Map(), casters = new Map();   // casters: proxy source mesh -> { kind, mat } as last made
  // (part 8: the player's body, outside the animals' group: its model by mesh in models, its group in roots)
  const models = new Map(), roots = new Set(), modelFor = mesh => models.get(mesh) || modelOf(A, mesh);
  const port = {
    A, kinds, made, casters, models, roots,
    // the mesh's node material, made on first need; null for a path not ported
    material(mesh) {
      // (a mesh whose material the client replaced since, as hero.js heroPool does, is made again)
      if (made.has(mesh) && (!made.get(mesh) || mesh.material === made.get(mesh))) return made.get(mesh);
      const kind = animalKind(mesh), model = modelFor(mesh);
      let nm = null;
      const src = mesh.material.isNodeMaterial ? mesh.userData.gpuSrcMaterial : mesh.material;
      if (kinds.includes(kind) && kind === 'skin' && model?.skin) nm = skinMaterial(mesh, model, src);
      if (kinds.includes(kind) && kind === 'planar' && model?.skin) nm = planarMaterial(mesh, model, src);
      // part 3: the part rig and the procedural bodies, and a part model's planar shadow (gpu/animalParts.js)
      if (kinds.includes(kind) && (kind === 'rig' || kind === 'part' || kind === 'reptile' || kind === 'snake')) nm = partMaterial(mesh, src);   // (part 6: the reptile's and the snake's bodies, gpu/animalReptiles.js)
      if (kinds.includes(kind) && kind === 'planarPart') nm = planarPartMaterial(mesh, src);
      // part 5: the textured tiers, the hero pool's and the part rig's (gpu/animalHero.js)
      if (kinds.includes(kind) && kind === 'hero') nm = heroMaterial(mesh, model, src);
      made.set(mesh, nm); if (nm) { mesh.userData.gpuSrcMaterial = mesh.material; mesh.material = nm; }
      return nm;
    },
    // a caster proxy's material for an animal mesh: its depth twin on a ported path, else nothing drawn; null for a
    // mesh not the animals'
    caster(src, proxy = null) {
      let o = src; while (o && o !== A.group && !roots.has(o)) o = o.parent;
      if (!o) return null;
      const kind = animalKind(src), model = modelFor(src), c = casters.get(src), geo = proxy ? proxy.geometry : src.geometry;
      if (c && c.kind === kind && c.geo === src.geometry && c.pgeo === geo) return c.mat;
      let mat = null;
      if (kinds.includes('skin') && kind === 'skin' && model?.skin) mat = skinDepthMaterial(src, model);
      else if (kinds.includes(kind) && ['rig', 'part', 'reptile', 'snake'].includes(kind)) mat = partDepthMaterial(src, src.customDepthMaterial);
      // part 5: a textured tier's caster, its customDepthMaterial's body (the skin's, or the part rig's). A hero pool tier's
      // proxy keeps the geometry hero.js's swap disposed (shadows.js addCaster binds src.geometry once): the game draws that
      // geometry, without the instance attributes the swap moved off it (read as WebGL's (0, 0, 0, 1)), so the page does too
      // (docs/webgpu-port.md, "Module 10, part 4": not fixed here, the game's own question)
      else if (kinds.includes(kind) && kind === 'hero') mat = model?.skin ? skinDepthMaterial(geo === src.geometry ? src : { geometry: geo, instanceMatrix: src.instanceMatrix, name: src.name }, model)
        : partDepthMaterial(src, src.customDepthMaterial);
      mat ||= noCasterMaterial();
      casters.set(src, { kind, geo: src.geometry, pgeo: geo, mat });
      return mat;
    },
    // every mesh of the ported kinds on its node material (the client's own is kept in userData for the records)
    swap() { for (const { mesh } of Object.values(animalMeshes(A))) if (kinds.includes(animalKind(mesh))) port.material(mesh); },
    sync() {
      for (const [mesh, nm] of made) if (nm && mesh.visible) syncBuffers(mesh);
      syncShells(); syncSnPaths();   // (part 8: the player's fur shells, from the body's one instance; the player's snake's path)
      // a caster proxy whose source changed path since (hero.js swaps a tier's material and geometry) draws nothing
      const S = port.shadows;
      if (S) for (const [src, proxies] of S.casters) { if (!casters.has(src)) continue; for (const p of proxies) { const mat = port.caster(src, p); if (p.material !== mat) p.material = mat; } }
    },
  };
  return port;
}
// shadows.js's nodeMaterials.caster(material, src): an animal mesh's caster on its node material (null for any other)
export function animalShadowMaterials(port) {
  return { caster(material, src) { return material ? null : port.caster(src); } };
}
