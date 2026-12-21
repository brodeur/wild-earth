import * as THREE from 'three';
import { MeshBasicNodeMaterial, NodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, float, int, uint, vec2, vec3, vec4, mat4, attribute, instancedBufferAttribute, varyingProperty, uniform,
  positionGeometry, positionLocal, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, normalize, dot, cross, max, min,
  clamp, mix, smoothstep, step, distance, length, fract, floor, pow, exp2, abs, sign, select, saturate, dFdx, fwidth,
  uvec3, ivec3, renderGroup,
} from 'three/tsl';
import { dFdy } from './flipy.js';
import { uniforms as atmo } from '../atmosphere.js';
import { LOOK, PEB_LOOK, STRIKE_DEG, NEAR_R, NEAR_W, FAR_R0, FAR_R1, CLOSE_R, CLOSE_W, BCLOSE_R, BCLOSE_W } from '../rocks.js';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { instanceColumns, treeLights, ditherN } from './vegetation.js';

// rocks.js on the WebGPU page (docs/webgpu-port.md, module 8): the client's own Rocks (its plans, placement, fills, seats,
// bands and casters' registration, unchanged) drawn by node materials. Each material is the GLSL the WebGL client compiles
// for a rock mesh, written out: three's MeshPhongMaterial (vertex colour times the instance's tint, one directional and one
// hemisphere light, Blinn-Phong) with atmosphere.patchLambert (the cloud and cascaded shadow on the sun term, the aerial
// perspective) and rockMaterial's chain (the band and its collapse, normals by the inverse transpose of the sheared instance
// matrix, the pebbles' angular / water-worn blend, the screen-space dither, the surface roughness bent into the normal by
// screen derivatives, granite's joints and sheet edges, slate's cleavage leaves, serpentinite's slickensides, lichen, the far
// albedo, mineral speckle, the pebbles' sky sheen, the shadow on the specular term too), then the client's output transform.
// The casters (rocks.js casterMaterial: the same distance limits, back faces, no colour) come through shadows.js's
// `caster` seam. The per-material uniforms of the GLSL (rockLichen, rockFlake, ...) are constants of the material there,
// never changed: here they are constants too, and the GLSL's `if (rockJoint > 0.0)` branches are taken when the material is
// made.

const RECIPROCAL_PI = 0.3183098861837907;
const OUTSIDE = vec4(2.0, 2.0, 2.0, 1.0);
const noInstancing = m => { m.setupPosition = () => positionLocal; return m; };

// ---- an instanced attribute other than the matrix (the tint): an InstancedInterleavedBuffer over the attribute's own
// array, its version passed on in sync (three's own path for a BufferAttribute wraps the array in a static buffer of its
// own that never sees needsUpdate)
const COLS = new Map();
function instAttr(attr, type) {
  let e = COLS.get(attr);
  if (!e) { const ib = new THREE.InstancedInterleavedBuffer(attr.array, attr.itemSize, 1); e = { attr, ib, node: instancedBufferAttribute(ib, type, attr.itemSize, 0) }; COLS.set(attr, e); }
  return e.node;
}
function syncCols() {
  for (const [a, e] of COLS) { if (e.ib.array !== a.array) throw new Error('gpu/rocks: an instance array was replaced'); if (e.ib.version !== a.version) e.ib.version = a.version; }
}

// ---- ROCK_GLSL: the rock hash and value noise (uint arithmetic as the GLSL's)
const rkH = q => {
  const h = q.x.mul(uint(1597334677)).bitXor(q.y.mul(uint(3812015801))).bitXor(q.z.mul(uint(2798796415))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(2246822519)));
  h.assign(h.bitXor(h.shiftRight(uint(13))));
  return h;
};
const rkHash = Fn(([p]) => float(rkH(uvec3(ivec3(floor(p)).add(int(1048576))))).mul(1.0 / 4294967296.0), { p: 'vec3', return: 'float' });
const rkNoise = Fn(([p]) => {
  const i = floor(p).toVar(), f0 = fract(p), f = f0.mul(f0).mul(vec3(3.0).sub(f0.mul(2.0))).toVar();
  return mix(mix(mix(rkHash(i), rkHash(i.add(vec3(1, 0, 0))), f.x), mix(rkHash(i.add(vec3(0, 1, 0))), rkHash(i.add(vec3(1, 1, 0))), f.x), f.y),
    mix(mix(rkHash(i.add(vec3(0, 0, 1))), rkHash(i.add(vec3(1, 0, 1))), f.x), mix(rkHash(i.add(vec3(0, 1, 1))), rkHash(i.add(vec3(1, 1, 1))), f.x), f.y), f.z);
}, { p: 'vec3', return: 'float' });

// ---- the bands (rocks.js BANDS and OWN, with the GLSL's printed constants: toFixed(1), FAR_R0 / FAR_R1 toFixed(3))
const fx = (v, n = 1) => +v.toFixed(n);
function own(role, rD, rSize) {
  const T0 = () => clamp(rD.sub(fx(CLOSE_R - CLOSE_W)).div(fx(2 * CLOSE_W)), 0.0, 1.0);
  const T1 = () => clamp(rD.sub(fx(NEAR_R - NEAR_W)).div(fx(2 * NEAR_W)), 0.0, 1.0);
  const B0 = () => clamp(rD.sub(fx(BCLOSE_R - BCLOSE_W)).div(fx(2 * BCLOSE_W)), 0.0, 1.0);
  const rOut = () => clamp(rSize.mul(160.0), 40.0, fx(NEAR_R)).toVar();
  const BF = () => { const o = rOut(); return float(1.0).sub(smoothstep(o.mul(0.85), o.mul(1.1), rD)); };
  const FF = () => { const o = clamp(rSize.mul(400.0), fx(NEAR_R + 2 * NEAR_W), fx(FAR_R1)).toVar(); return float(1.0).sub(smoothstep(o.mul(fx(FAR_R0 / FAR_R1, 3)), o, rD)); };
  const PF = () => { const o = clamp(rSize.mul(220.0), 10.0, 50.0).toVar(); return float(1.0).sub(smoothstep(o.mul(0.8), o, rD)); };
  if (role === 'close') return vec2(T0(), 1.0);
  if (role === 'near') return vec2(0.0, min(T0(), float(1.0).sub(T1())));
  if (role === 'far') return vec2(float(1.0).sub(T1().mul(FF())), 1.0);
  if (role === 'bclose') return vec2(B0(), BF());
  if (role === 'bould') return vec2(0.0, min(B0(), BF()));
  if (role === 'peb') return vec2(0.0, PF());
  throw new Error(`gpu/rocks: role ${role}`);
}

const worldNormal = N => normalize(vec4(N, 0.0).mul(cameraViewMatrix).xyz);   // transformNormalByInverseViewMatrix
const hemi = N => mix(su(atmo.ambientGround), su(atmo.ambientSky), dot(N, su(treeLights.upView)).mul(0.5).add(0.5));

// The rock material for one mesh (its role, its class's look or the pebbles'). The mesh is read when the material is built
// (its instance matrix and tint): sync() makes a new one when rocks.js ensure() replaces them.
export function rockNodeMaterial(look, role) {
  const peb = role === 'peb';
  const sa = STRIKE_DEG * Math.PI / 180, strike = [Math.fround(Math.sin(sa)), Math.fround(-Math.cos(sa))];
  const K = { lichen: look.lichen, speckle: look.speckle || 0, flake: look.flake || 0, joint: look.joint || 0, slick: look.slick || 0, far: look.far || 0.9 };
  const vNormal = varyingProperty('vec3', 'vNormal'), vView = varyingProperty('vec3', 'vViewPosition'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vColor = varyingProperty('vec3', 'vColor'), vAB = varyingProperty('vec2', 'vRockAB'), vFace = varyingProperty('float', 'vRockFace');
  const vJoint = varyingProperty('vec3', 'vRockJoint'), vS = varyingProperty('float', 'vRockS');
  const m = noInstancing(new MeshBasicNodeMaterial()); m.name = `gpu rock ${role}`;
  m.vertexNode = Fn(builder => {
    const obj = builder.object;
    if (!obj.instanceMatrix || !obj.instanceColor) throw new Error('gpu/rocks: a rock material on a mesh without instances');
    const I = instanceColumns(obj.instanceMatrix), IM = mat4(I[0], I[1], I[2], I[3]).toVar();
    const rO = I[3].xyz, rD = distance(rO, cameraPosition).toVar(), rSize = max(length(I[0].xyz), length(I[2].xyz)).toVar();
    const ab = own(role, rD, rSize).toVar();
    vAB.assign(ab); vS.assign(rSize);
    const aRound = peb ? attribute('aRound', 'float') : null;
    vFace.assign(peb ? aRound : attribute('aFace', 'float'));
    if (!peb) vJoint.assign(attribute('aJoint', 'vec3'));
    vColor.assign(attribute('color', 'vec3').mul(instAttr(obj.instanceColor, 'vec3')));
    const n0 = attribute('normal', 'vec3');
    const objectNormal = peb ? normalize(mix(n0, attribute('aSN', 'vec3'), aRound)) : n0;
    // transpose(inverse(mat3(instanceMatrix))) * n: the columns of the inverse transpose are the cofactors over det
    const a = I[0].xyz, b = I[1].xyz, c = I[2].xyz, bc = cross(b, c).toVar(), ca = cross(c, a), abx = cross(a, b), det = dot(a, bc);
    const tn = bc.mul(objectNormal.x).add(ca.mul(objectNormal.y)).add(abx.mul(objectNormal.z)).div(det);
    vNormal.assign(normalize(cameraViewMatrix.mul(vec4(tn, 0.0)).xyz));
    const transformed = peb ? mix(positionGeometry, attribute('aSph', 'vec3'), aRound) : positionGeometry;
    const wp = IM.mul(vec4(transformed, 1.0)).xyz.toVar(), mv = cameraViewMatrix.mul(vec4(wp, 1.0)).toVar();
    vAtmo.assign(wp); vView.assign(mv.xyz.negate());
    return select(ab.x.greaterThanEqual(ab.y), OUTSIDE, cameraProjectionMatrix.mul(mv));
  })();
  m.outputNode = clientOutput(Fn(() => {
    const lodN = ditherN();
    Discard(lodN.lessThan(vAB.x).or(lodN.greaterThanEqual(vAB.y)));
    const diffuse = vColor.toVar(), specS = float(1.0).toVar();
    const normal = normalize(vNormal).toVar();
    const P = vAtmo.toVar();
    const rPx = length(fwidth(P)).toVar();
    // the surface roughness: a 2-octave height field bent into the shading normal by screen derivatives
    const rB = rkNoise(P.mul(4.3).add(3.0)).mul(0.04).toVar();
    const rDp = vec2(length(dFdx(P)), length(dFdy(P))).add(1e-5);
    const rSl = vec2(dFdx(rB), dFdy(rB)).div(rDp).mul(float(1.0).sub(smoothstep(0.02, 0.08, rPx))).toVar();
    {
      const sx = normalize(dFdx(vView.negate())).toVar(), sy = normalize(dFdy(vView.negate())).toVar();
      const r1 = cross(sy, normal).toVar(), r2 = cross(normal, sx).toVar(), det = dot(sx, r1).toVar();
      normal.assign(normalize(abs(det).mul(normal).sub(sign(det).mul(r1.mul(rSl.x).add(r2.mul(rSl.y))))));
    }
    const rN = worldNormal(normal).toVar();
    const rFresh = vFace.toVar();
    if (K.joint > 0) {   // granite's joints and exfoliation sheet edges
      const fadeJ = float(1.0).sub(smoothstep(0.03, 0.09, rPx)).toVar(), crack = float(0.0).toVar(), damp = float(0.0).toVar();
      for (const q of ['x', 'y']) {
        const dW = abs(vJoint[q]).mul(vS).toVar(), fw = fwidth(dW).toVar();
        crack.assign(max(crack, float(1.0).sub(smoothstep(0.012, fw.mul(1.5).add(0.012), dW))));
        damp.assign(max(damp, float(1.0).sub(smoothstep(0.0, 0.15, dW))));
      }
      const sh = vJoint.z.toVar(), fs = fwidth(sh).toVar();
      const peeled = smoothstep(fs.negate(), fs, sh).mul(step(sh, 8.0)).toVar();
      diffuse.mulAssign(mix(1.0, 1.14, peeled));
      rFresh.assign(max(rFresh, peeled.mul(0.5)));
      crack.assign(max(crack, float(1.0).sub(smoothstep(0.0, fs.mul(1.5), abs(sh))).mul(0.35).mul(step(abs(sh), 8.0))));
      diffuse.mulAssign(float(1.0).sub(float(K.joint).mul(crack.mul(0.82).mul(fadeJ).add(damp.mul(0.2)))));
    }
    if (K.flake > 0) {   // slate's and schist's cleavage leaves; the GLSL takes them only where fadeF > 0 (a uniform-flow
      // fwidth in WGSL: computed everywhere here, and fadeF 0 multiplies by exactly 1, so the colour is the same)
      const fadeF = float(1.0).sub(smoothstep(0.012, 0.05, rPx)).toVar();
      const Q = vec3(dot(P.xz, vec2(...strike)), P.y, dot(P.xz, vec2(-strike[1], strike[0]))).toVar();
      const fl = rkNoise(Q.mul(vec3(0.9, 2.6, 9.0))).mul(0.65).add(rkNoise(Q.mul(vec3(2.4, 7.0, 23.0)).add(3.1)).mul(0.35));
      const lev = floor(fl.mul(6.0)).toVar(), edge = clamp(fwidth(lev), 0.0, 1.0);
      diffuse.mulAssign(float(1.0).add(float(K.flake).mul(fadeF).mul(rkHash(vec3(lev, 3.0, 7.0)).sub(0.5).mul(0.14).sub(edge.mul(0.25)))));
    }
    if (K.slick > 0) {   // serpentinite's slickensides
      const st = rkNoise(vec3(P.x.mul(31.0), P.y.mul(1.7), P.z.mul(31.0))).toVar(), sl = vFace.mul(K.slick).toVar();
      specS.mulAssign(float(1.0).add(sl.mul(st.mul(2.0).add(1.2))));
      diffuse.mulAssign(float(1.0).sub(sl.mul(0.12).mul(st)));
    }
    // lichen
    const cover = float(K.lichen).mul(smoothstep(-0.1, 0.7, rN.y).mul(0.75).add(0.25)).mul(float(1.0).sub(rFresh)).mul(rkNoise(P.mul(1.3).add(11.0)).mul(0.6).add(0.7)).toVar();
    const th = float(1.0).sub(cover.mul(0.5)).toVar();
    const rFar = smoothstep(0.04, 0.16, rPx).toVar();
    const mm = float(0.0).toVar(), orange = float(0.12).toVar(), crust = float(0.08).toVar();
    If(rFar.lessThan(1.0), () => {
      mm.assign(rkNoise(P.mul(7.3)).mul(0.55).add(rkNoise(P.mul(19.1).add(17.0)).mul(0.45)));
      orange.assign(smoothstep(0.62, 0.76, rkNoise(P.mul(1.7).add(5.0))));
      crust.assign(step(0.9, rkHash(floor(P.mul(14.0)))));
    });
    orange.mulAssign(smoothstep(0.3, 0.8, rN.y));
    const lich = mix(smoothstep(th, th.add(0.06).add(rPx.mul(0.6)), mm), cover.mul(0.22), rFar).toVar();
    const lc = mix(mix(vec3(0.19, 0.21, 0.15), vec3(0.36, 0.15, 0.03), orange), vec3(0.05, 0.05, 0.045), crust.mul(0.6));
    diffuse.assign(mix(diffuse, lc, lich));
    specS.mulAssign(float(1.0).sub(lich));
    diffuse.mulAssign(mix(1.0, K.far, smoothstep(0.04, 0.45, rPx)));
    if (K.speckle > 0) {   // mineral grains, and clots of them
      const g = smoothstep(0.72, 0.76, rkNoise(P.mul(60.0)));
      diffuse.mulAssign(float(1.0).sub(float(K.speckle).mul(mix(g.mul(0.55), 0.06, smoothstep(0.005, 0.02, rPx))).mul(float(1.0).sub(lich))));
      const g2 = smoothstep(0.74, 0.8, rkNoise(P.mul(19.0).add(31.0)));
      diffuse.mulAssign(float(1.0).sub(float(K.speckle).mul(mix(g2.mul(0.3), 0.025, smoothstep(0.015, 0.06, rPx))).mul(float(1.0).sub(lich))));
    }
    // three's Blinn-Phong: one directional light (the sun), the hemisphere light
    const shin = K.slick > 0 ? mix(float(look.shin), 45.0, vFace.mul(K.slick)) : float(look.shin);
    const L0 = su(treeLights.sunView), C = su(atmo.sunLight), V = normalize(vView).toVar();
    const dotNL = saturate(dot(normal, L0)), irr = C.mul(dotNL).toVar();
    const directDiffuse = irr.mul(diffuse.mul(RECIPROCAL_PI)).toVar();
    const H = normalize(L0.add(V)).toVar(), dotNH = saturate(dot(normal, H)), dotVH = saturate(dot(V, H)).toVar();
    const fres = exp2(dotVH.mul(-5.55473).sub(6.98316).mul(dotVH)).toVar();
    const F = vec3(look.spec).mul(float(1.0).sub(fres)).add(fres);
    const D = float(RECIPROCAL_PI).mul(shin.mul(0.5).add(1.0)).mul(pow(dotNH, shin));
    const directSpecular = irr.mul(F.mul(D.mul(0.25))).mul(specS).toVar();
    const indirectDiffuse = hemi(normal).mul(diffuse.mul(RECIPROCAL_PI));
    let indirectSpecular = vec3(0.0);
    if (peb) {   // a water-worn stone's polished top mirrors the sky at a grazing view
      const rC = clamp(dot(normal, V), 0.0, 1.0), rUp = worldNormal(normal).y;
      indirectSpecular = su(atmo.ambientSky).mul(vFace.mul(float(0.96).mul(pow(float(1.0).sub(rC), 5.0)).add(0.04)).mul(0.35)).mul(0.3183099).mul(max(rUp, 0.0));
    }
    // patchLambert's sun term, with the rock's: the cloud and cascaded shadow on the diffuse and the specular
    const rockSh = cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, worldNormal(normal), 1.5, 1.5, 1.0)).toVar();
    directDiffuse.mulAssign(rockSh); directSpecular.mulAssign(rockSh);
    const out = directDiffuse.add(indirectDiffuse).add(directSpecular).add(indirectSpecular);
    return vec4(atmosphereApply(out, vAtmo, cameraPosition), 1.0);
  })());
  return m;
}

// rocks.js casterMaterial: the band's distance limits about rockEye, back faces, no colour, no dither
export function rockCasterMaterial(role, eye) {
  const m = noInstancing(new NodeMaterial()); m.side = THREE.BackSide; m.colorWrite = false; m.name = `gpu rock caster ${role}`; m.userData.rockRole = role;
  m.vertexNode = Fn(builder => {
    const I = instanceColumns(builder.object.instanceMatrix), IM = mat4(I[0], I[1], I[2], I[3]);
    const rD = distance(I[3].xyz, eye).toVar(), rSize = max(length(I[0].xyz), length(I[2].xyz)).toVar();
    const out = role === 'near' ? rD.greaterThan(fx(NEAR_R + NEAR_W))
      : role === 'far' ? rD.greaterThan(clamp(rSize.mul(400.0), fx(NEAR_R + 2 * NEAR_W), fx(FAR_R1)))
        : rD.greaterThan(clamp(rSize.mul(160.0), 40.0, fx(NEAR_R)).mul(1.1));
    return select(out, OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(IM.mul(vec4(positionGeometry, 1.0))));
  })();
  m.fragmentNode = vec4(1.0);
  return m;
}

// The page's rocks: every rock mesh gets its node material (and a new one when rocks.js replaces its instance arrays), the
// tint and pebble attributes made static (r186.1 uploads a DynamicDrawUsage attribute on every render; rocks.js sets
// needsUpdate when it fills), and the shadows' rock casters through shadows.js's `caster` seam (rockShadowMaterials).
export function portRocks(rocks) {
  const mats = new WeakMap();   // mesh -> { attr, mat }
  const eye = uniform(rocks.casterMats.far.uniforms.rockEye.value).setGroup(renderGroup);   // (casterU.rockEye, the object every caster reads)
  const roleOf = new Map(Object.entries(rocks.casterMats).map(([r, mat]) => [mat, r]));
  const port = {
    rocks, roleOf, eye,
    material(mesh) {
      const [role, ...rest] = mesh.name.replace(/^rock /, '').split(' '), key = rest.join(' ');
      const look = role === 'peb' ? PEB_LOOK : LOOK[key.split('|')[0]];
      if (!look) throw new Error(`gpu/rocks: no look for ${mesh.name}`);
      return rockNodeMaterial(look, role);
    },
    sync() {
      for (const m of rocks.meshes.values()) {
        let e = mats.get(m);
        if (!e || e.attr !== m.instanceMatrix || e.col !== m.instanceColor) {
          if (e) e.mat.dispose();
          e = { attr: m.instanceMatrix, col: m.instanceColor, mat: port.material(m) }; mats.set(m, e);
        }
        if (m.material !== e.mat) m.material = e.mat;
        for (const a of [m.instanceColor, m.geometry.attributes.aRound]) if (a && a.usage !== THREE.StaticDrawUsage) a.setUsage(THREE.StaticDrawUsage);
      }
      // the casters: a proxy's material made for the instance array it then holds (its proxy follows the source's arrays
      // in Shadows.sync, so a replaced array needs a new material, built at its next render)
      const S = port.shadows;
      if (S) for (const g of [rocks.groups.far, rocks.groups.bould]) for (const p of S.casters.get(g) || []) {
        const s = p.userData.src, U = p.material.userData;
        if (U.rockRole && U.attr !== s.instanceMatrix) { const r = U.rockRole; p.material.dispose(); p.material = rockCasterMaterial(r, eye); p.material.userData.attr = s.instanceMatrix; }
      }
      syncCols();
    },
  };
  return port;
}
// shadows.js's nodeMaterials.caster(material, src): a rock caster's node material for the client's casterMaterial
export function rockShadowMaterials(port) {
  return {
    caster(material, src) {
      const role = port?.roleOf.get(material);
      if (!role) return null;
      // (attr: the instance array the proxy is made with)
      const m = rockCasterMaterial(role, port.eye); m.userData.attr = src.instanceMatrix;
      return m;
    },
  };
}
