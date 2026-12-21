import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, Discard, float, vec2, vec3, vec4, mat4, attribute, varyingProperty, positionGeometry, positionLocal, modelWorldMatrix, cameraPosition,
  cameraProjectionMatrix, cameraViewMatrix, texture, normalize, dot, cross, max, min, clamp, mix, smoothstep, distance, select, saturate,
  sin, atan, dFdx, frontFacing,
} from 'three/tsl';
import { dFdy } from './flipy.js';
import { uniforms as atmo } from '../atmosphere.js';
import { su, st } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { groundLib } from './terrain.js';
import { instanceColumns, treeLights } from './vegetation.js';

// litter.js on the WebGPU page (docs/webgpu-port.md, "The ground cover", part 3): the client's own Litter (its plans, seats,
// fills, ring and season, built by the page with ?litter=1) drawn by node materials, one per kind and mesh. Each is the
// GLSL the WebGL client compiles for a litter mesh, written out: three's MeshLambertMaterial (vertex colours, flat shading
// for grit, stone and cone, two-sided for the leaf; one directional and one hemisphere light) with atmosphere.patchLambert
// (the cloud and cascaded shadow on the sun term, after the chain's translucency; the aerial perspective) and
// litterMaterial's chain (the ring and its thinning, the kind's own transform, the colour against the ground under it, the
// wet darkening, the sky occlusion on the indirect light, the translucency, the leaf atlas, the wood's bark), then the
// client's output transform. Three things change place, not value:
// - the ring's early return is a select of the clip position (outside the clip volume, as the GLSL's);
// - the instance matrix is read as four columns of one buffer (gpu/vegetation.js instanceColumns), so a kind needs at most
//   seven vertex buffers (geometry 3 or 4, the matrix, aLitC, aLitR);
// - flat shading's normal (the derivatives' cross product) is turned to face the camera, as the GL's does on its own: the
//   derivatives' y runs the other way on WebGPU.
// The kinds' constants (GROUND_MIX, GROUND_BRIGHT, TRANS, WET_DARK, K_REACH) are the material's uniform objects, read here.

const RECIPROCAL_PI = 0.3183098861837907;
const OUTSIDE = vec4(2.0, 2.0, 2.0, 1.0);
const G_LUMA = vec3(0.299, 0.587, 0.114);
const GROUND_REF = 0.12, LEAF_CELLS = 8;   // litter.js's own (the GLSL's ${GROUND_REF.toFixed(3)}, ${(1 / LEAF_CELLS).toFixed(6)})
const LINE = new Set(['twig', 'stem', 'needle', 'wood']);
const hemi = N => mix(su(atmo.ambientGround), su(atmo.ambientSky), dot(N, su(treeLights.upView)).mul(0.5).add(0.5));
const worldNormal = N => normalize(vec4(N, 0.0).mul(cameraViewMatrix).xyz);   // transformNormalByInverseViewMatrix

// The client's material's own uniform objects (litRing, litK, litGround, litBright, litTrans, litLeaf, litWet, with
// groundUniforms and atmosphere.js's): its onBeforeCompile chain run on an empty shader, which assigns them to the
// shader's uniforms (patchLambert's and the chain's string replaces find nothing to replace)
function clientUniforms(src) {
  const sh = { uniforms: {}, vertexShader: '', fragmentShader: '', defines: {} };
  src.onBeforeCompile(sh, null);
  for (const k of ['litRing', 'litK', 'litGround', 'litBright', 'litTrans', 'litLeaf', 'litWet']) if (!sh.uniforms[k]) throw new Error(`gpu/litter: no ${k} in the client's material`);
  return sh.uniforms;
}
// The node material of one litter mesh: kind its kind, src the client's material (its uniform objects, flatShading, side)
export function litterNodeMaterial(kind, src) {
  const U = clientUniforms(src), u = k => su(U[k]), G = groundLib(U);
  const flat = src.flatShading, two = src.side === THREE.DoubleSide, line = LINE.has(kind);
  const m = new MeshBasicNodeMaterial(); m.name = `gpu litter ${kind}`; m.side = src.side;
  m.setupPosition = () => positionLocal;   // (the instance matrix read by hand)
  const vNormal = varyingProperty('vec3', 'vNormal'), vView = varyingProperty('vec3', 'vViewPosition'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vColor = varyingProperty('vec3', 'vColor'), vSky = varyingProperty('float', 'vLitSky');
  const vUv = kind === 'leaf' ? varyingProperty('vec2', 'vLitUv') : null, vWood = kind === 'wood' ? varyingProperty('vec2', 'vLitWood') : null;
  m.vertexNode = Fn(builder => {
    const obj = builder.object;
    if (!obj.instanceMatrix) throw new Error('gpu/litter: a litter material on a mesh without instances');
    const I = instanceColumns(obj.instanceMatrix), IM = mat4(I[0], I[1], I[2], I[3]).toVar();
    const aLitC = attribute('aLitC', 'vec3'), aLitR = attribute('aLitR', 'vec3'), position = positionGeometry;
    const ring = u('litRing'), wxGround = u('wxGround');
    // the ring: an instance outside it is not drawn
    const litO = modelWorldMatrix.mul(vec4(I[3].xyz, 1.0)).xyz.toVar();
    const d = distance(litO.xz, ring.xy).toVar(), reach = min(ring.z, aLitR.z.mul(u('litK'))).toVar();
    const thin = select(d.greaterThan(ring.w), ring.w.div(d).mul(ring.w.div(d)), 1.0);
    const keep = min(thin, 1.0).mul(float(1.0).sub(smoothstep(reach.mul(0.8), reach, d))).mul(float(1.0).sub(smoothstep(0.15, 0.6, wxGround.y)));
    if (vUv) vUv.assign(vec2(attribute('aLitUv', 'vec2').x.add(aLitR.y).mul(+(1 / LEAF_CELLS).toFixed(6)), attribute('aLitUv', 'vec2').y));
    // the colour: the palette at the ground's reflectance, its brightness against the ground under it, mixed toward it,
    // darker when soaked (litter.js's chain)
    const c = G.groundRefl(aLitC).toVar();
    const g = G.groundAlbedo(litO, float(1.0)).c.toVar();
    const lg = max(dot(g, G_LUMA), 1e-3).toVar();
    c.mulAssign(clamp(mix(1.0, lg.div(float(+GROUND_REF.toFixed(3)).mul(dot(u('groundGain'), G_LUMA))), u('litBright')), 0.6, 2.2));
    c.assign(mix(c, g.mul(dot(c, G_LUMA).div(lg)), u('litGround')));
    const l = dot(c, G_LUMA);
    c.assign(mix(c, max(mix(vec3(l), c, 1.25), 0.0).mul(float(1.0).sub(u('litWet'))), wxGround.x));
    vColor.assign(attribute('color', 'vec3').mul(c));
    vSky.assign(G.groundSkyOcclusion(G.groundUv(litO)).mul(G.groundContactAO(litO)));
    // the kind's own transform (begin_vertex)
    let transformed = position;
    if (line) {
      const ax = attribute('aLitAx', 'vec3');
      transformed = ax.add(position.sub(ax).mul(aLitR.y)).add(vec3(0.0, aLitR.y, 0.0));
      if (vWood) vWood.assign(vec2(position.x.mul(aLitR.z), atan(position.z.sub(ax.z), position.y.sub(ax.y))));
    } else if (kind === 'fungus') {
      const nut = attribute('aLitNut', 'float');
      transformed = select(nut.greaterThan(0.5).and(aLitR.y.greaterThan(0.5)), vec3(position.x, 0.56, position.z), position);
    } else if (kind === 'cone') transformed = position.add(attribute('aLitHook', 'vec3').mul(aLitR.y));
    else if (kind === 'acorn') {
      const nut = attribute('aLitNut', 'float');
      transformed = select(nut.greaterThan(0.5).and(aLitR.y.lessThan(0.5)), vec3(0.0, 0.1, 0.0), position);
    }
    // the normal as three's (defaultnormal_vertex with USE_INSTANCING, then the normal matrix)
    if (!flat) {
      const bm0 = I[0].xyz, bm1 = I[1].xyz, bm2 = I[2].xyz, n0 = attribute('normal', 'vec3');
      const tn = n0.div(vec3(dot(bm0, bm0), dot(bm1, bm1), dot(bm2, bm2))).toVar();
      const bn = bm0.mul(tn.x).add(bm1.mul(tn.y)).add(bm2.mul(tn.z));
      vNormal.assign(normalize(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(bn, 0.0))).xyz));
    }
    const wp = modelWorldMatrix.mul(IM.mul(vec4(transformed, 1.0))).xyz.toVar(), mv = cameraViewMatrix.mul(vec4(wp, 1.0)).toVar();
    vAtmo.assign(wp); vView.assign(mv.xyz.negate());
    return select(aLitR.x.greaterThanEqual(keep), OUTSIDE, cameraProjectionMatrix.mul(mv));
  })();
  m.outputNode = clientOutput(Fn(() => {
    const diffuse = vColor.toVar();
    if (kind === 'leaf') {
      const lt = texture(st(U.litLeaf), vUv).toVar();
      Discard(lt.a.lessThan(0.5));
      diffuse.mulAssign(lt.rgb);
    }
    if (kind === 'wood') {   // bark: furrows along it that wander, a few to the round
      const fur = sin(vWood.y.mul(7.0).add(sin(vWood.x.mul(9.0)).mul(1.6)).add(sin(vWood.x.mul(37.0).add(vWood.y.mul(3.0))).mul(0.5)));
      diffuse.mulAssign(float(0.55).add(float(0.45).mul(smoothstep(-0.3, 0.75, fur)).mul(float(0.85).add(sin(vWood.x.mul(113.0)).mul(0.15)))));
    }
    let N;
    if (flat) {   // the face's normal, toward the camera
      const n = normalize(cross(dFdx(vView), dFdy(vView))).toVar();
      N = select(dot(n, vView).lessThan(0.0), n.negate(), n).toVar();
    } else N = (two ? normalize(vNormal).mul(select(frontFacing, float(1.0), float(-1.0))) : normalize(vNormal)).toVar();
    // three's Lambert: the sun (one directional light) and the hemisphere light
    const L0 = su(treeLights.sunView), C = su(atmo.sunLight);
    const brdf = diffuse.mul(RECIPROCAL_PI).toVar();
    const directDiffuse = C.mul(saturate(dot(N, L0))).mul(brdf).toVar();
    const indirectDiffuse = hemi(N).mul(brdf).mul(vSky);   // (the chain: the sky occlusion and contact AO on the indirect light)
    if (U.litTrans.value > 0) directDiffuse.addAssign(u('litTrans').mul(max(dot(N, L0).negate(), 0.0)).mul(C).mul(brdf));   // the translucency (litTrans > 0 for the kind)
    // patchLambert: the cloud and cascaded shadow on the sun term
    directDiffuse.mulAssign(cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
    return vec4(atmosphereApply(directDiffuse.add(indirectDiffuse), vAtmo, cameraPosition), 1.0);
  })());
  return m;
}

// The page's litter: every kind's mesh on its node material, a new one when litter.js ensure() replaces the mesh's instance
// arrays; aLitC and aLitR static (fill sets needsUpdate with its range; r186.1 uploads a DynamicDrawUsage attribute on every
// render). The instance matrices go through instanceColumns (gpu/vegetation.js syncInstances passes their versions on).
export function portLitter(L) {
  const mats = new WeakMap();
  const port = {
    sync() {
      for (const [kind, m] of Object.entries(L.meshes || {})) {
        let e = mats.get(m);
        if (!e || e.attr !== m.instanceMatrix) { if (e) e.mat.dispose(); e = { attr: m.instanceMatrix, mat: litterNodeMaterial(kind, L.mats[kind]) }; mats.set(m, e); }
        if (m.material !== e.mat) m.material = e.mat;
        for (const k of ['aLitC', 'aLitR']) { const a = m.geometry.attributes[k]; if (a && a.usage !== THREE.StaticDrawUsage) a.setUsage(THREE.StaticDrawUsage); }
      }
    },
  };
  port.sync();
  return port;
}
