import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import { Fn, vec3, vec4, float, uniform, varyingProperty, positionGeometry, uv, cameraProjectionMatrix, highpModelViewMatrix, normalize, cross,
  dFdx, dFdy, dot, saturate, mix, pow, sin, smoothstep, length, sRGBTransferOETF } from 'three/tsl';
import { portAnimals } from './animals.js';
import { animalKind, compiledOf } from './animalSums.js';
import { partConsts } from './animalParts.js';
import { underwingLight } from '../animalModels.js';
import { portWisp } from './spirit.js';
import { live, keep, encode, smoothstepF } from './title.js';

// bodyRing.js's rings on the WebGPU page (docs/webgpu-port.md, "The start screen", part 4): the tracks, the halo, each
// body's beam and contact shadow (BEAM_*, HALO_FRAG, SHADOW_FRAG and the tracks' MeshBasicMaterial written out), the wisp
// (gpu/spirit.js portWisp, the spirit view's own port), and the bodies on the skin path: gpu/animals.js's skinMaterial
// (used read-only through portAnimals: its body, its varyings and its per-instance buffers) with the rings' own fragment
// in place of the world's; the part rig and the procedural part bodies the same way through gpu/animalParts.js's
// partMaterial (ANIM_BODY with the wing rig, the colour variant and the underwing's vertex term), the rings' fragment
// with the underwing light where the program has it; the reptiles and snakes too (gpu/animalReptiles.js's bodies on
// partMaterial). Whatever has no node material yet (a body on a path the animals' port does not draw: the hooded
// display, antlers or a player's head on the part path) is hidden on the page (and
// on the game's side of a comparison: titleState.js hide 'unported', the same rule).
//
// The rings' fragment is what the GL program does with animalMaterial under bodyRing's PLAIN patch and ringPatch: three's
// Lambert (vertex colours, flat shaded from the view position's derivatives, BRDF diffuse / PI) under the ring scene's
// HemisphereLight and DirectionalLight, no atmosphere and no fog, toneMapped false (the sRGB encode alone), then the
// flash mixed in over the encoded colour and the alpha times uAlpha (ringPatch's lines after dithering_fragment). The
// skin material's body ignores the mesh's world matrix (the world's meshes have the identity; the ring's are placed by
// their groups and scaled), so the page writes each body's world matrix into its one instance before each render.

const RECIPROCAL_PI = 0.3183098861837907;
const additive = (m, single = true) => { m.transparent = true; m.depthWrite = false; m.blending = THREE.AdditiveBlending; m.forceSinglePass = single; return m; };
const BEAM_VERT = m => Fn(() => { varyingProperty('vec2', 'vUv').assign(uv()); return cameraProjectionMatrix.mul(highpModelViewMatrix).mul(vec4(positionGeometry, 1.0)); })();
const vUvOf = () => varyingProperty('vec2', 'vUv');

// ---- a ring's track (MeshBasicMaterial: the colour at the material's opacity, encoded, additive)
export function trackMaterial(src) {
  const m = additive(keep(new NodeMaterial(), src, 'ring track')); m.color = src.color.clone(); m.opacity = src.opacity;
  m.fragmentNode = encode(vec4(uniform(m.color).onRenderUpdate(() => m.color), uniform(0).onRenderUpdate(() => m.opacity)));
  return m;
}
// ---- the halo (BEAM_VERT, HALO_FRAG): raw, additive
export function haloMaterial(src) {
  const u = src.uniforms, m = additive(keep(new NodeMaterial(), src, 'ring halo'));
  m.vertexNode = BEAM_VERT();
  m.fragmentNode = Fn(() => {
    const r = length(vUvOf().sub(0.5)).mul(2.0).toVar();
    const a = smoothstepF(1.0, 0.55, r).mul(0.55).add(smoothstepF(0.08, 0.0, r.sub(0.82).abs()).mul(0.9)).mul(live(u.uA));
    return vec4(live(u.uCol).mul(a), 1.0);
  })();
  return m;
}
// ---- a body's beam (BEAM_VERT, BEAM_FRAG): raw, additive, double sided (two passes, as the WebGL renderer draws it)
export function beamMaterial(src) {
  const u = src.uniforms, m = additive(keep(new NodeMaterial(), src, 'ring beam'), false); m.side = src.side;
  m.vertexNode = BEAM_VERT();
  m.fragmentNode = Fn(() => {
    const v = vUvOf();
    const up = pow(float(1.0).sub(v.y), 1.6).mul(smoothstep(0.0, 0.08, v.y));
    const rim = float(0.55).add(float(0.45).mul(sin(v.x.mul(6.2832 * 3.0).add(v.y.mul(9.0)))));
    return vec4(mix(live(u.uCol), vec3(1.0), 0.35).mul(up).mul(rim).mul(live(u.uA)), 1.0);
  })();
  return m;
}
// ---- a body's contact shadow (BEAM_VERT, SHADOW_FRAG): black at its alpha, normal blending
export function shadowMaterial(src) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src, 'ring shadow'); m.transparent = src.transparent; m.depthWrite = src.depthWrite;
  m.vertexNode = BEAM_VERT();
  m.fragmentNode = Fn(() => {
    const r = length(vUvOf().sub(0.5).mul(2.0)), a = float(1.0).sub(smoothstep(0.0, 1.0, r));
    return vec4(0.0, 0.0, 0.0, a.mul(a).mul(live(u.uA)));
  })();
  return m;
}

// ---- a skin body's fragment in the rings (see the header): the ring scene's two lights, in view space at each render
function ringLights(R) {
  const hemi = R.scene.children.find(o => o.isHemisphereLight), sun = R.scene.children.find(o => o.isDirectionalLight);
  // (each uniform its own value object: a node holds the object its update returns)
  const v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3(), cs = new THREE.Color(), ck = new THREE.Color(), cg = new THREE.Color();
  const sunDir = uniform(new THREE.Vector3()).onRenderUpdate(({ camera }) => {
    v.setFromMatrixPosition(sun.matrixWorld); w.setFromMatrixPosition(sun.target.matrixWorld);
    return v.sub(w).transformDirection(camera.matrixWorldInverse);
  });
  const hemiUp = uniform(new THREE.Vector3()).onRenderUpdate(({ camera }) => up.setFromMatrixPosition(hemi.matrixWorld).transformDirection(camera.matrixWorldInverse));
  const sunCol = uniform(new THREE.Color()).onRenderUpdate(() => cs.copy(sun.color).multiplyScalar(sun.intensity));
  const sky = uniform(new THREE.Color()).onRenderUpdate(() => ck.copy(hemi.color).multiplyScalar(hemi.intensity));
  const ground = uniform(new THREE.Color()).onRenderUpdate(() => cg.copy(hemi.groundColor).multiplyScalar(hemi.intensity));
  return { sunDir, hemiUp, sunCol, sky, ground };
}
function ringBodyOutput(L, it, src, { underwing = false } = {}) {
  const vColor = varyingProperty('vec3', 'vColor'), vView = varyingProperty('vec3', 'vViewPos');
  const diffuse = uniform(src.color).onRenderUpdate(() => src.color);
  return Fn(() => {
    const dcol = diffuse.mul(vColor).toVar();
    const N = normalize(cross(dFdx(vView), dFdy(vView))).toVar();   // normal_fragment_begin, FLAT_SHADED
    const brdf = dcol.mul(RECIPROCAL_PI).toVar();
    const direct = saturate(dot(N, L.sunDir)).mul(L.sunCol).mul(brdf);
    const indirect = mix(L.ground, L.sky, dot(N, L.hemiUp).mul(0.5).add(0.5)).mul(brdf).toVar();
    if (underwing) {   // RE_Direct_Underwing (the one directional light) onto the indirect term; PLAIN's cloudOnly is 1
      const vUw = varyingProperty('float', 'vUnderwing');
      const through = saturate(dot(N, L.sunDir).negate()), fwd = saturate(dot(normalize(vView), L.sunDir).negate()).toVar();
      indirect.addAssign(L.sunCol.mul(brdf).mul(vUw.mul(through).mul(float(0.8).add(float(1.2).mul(fwd).mul(fwd)))).mul(live(underwingLight)));
    }
    const enc = sRGBTransferOETF(direct.add(indirect)).toVar();   // toneMapped false: colorspace_fragment alone
    const flash = live(it.u.uFlash);
    return vec4(mix(enc, live(it.u.uFlashCol), flash), float(1.0).mul(live(it.u.uAlpha)));   // ringPatch, after dithering_fragment
  })();
}

// The port of a BodyRing R (made by the page's TitleScreen on its first choice): the tracks and the halo at once, the
// wisp through portWisp, and each body as it loads (BodyRing.load's compileAsync, wrapped on the page's renderer, swaps
// first). Returns { sync (before each render), port (animals.js's, for the records), swapItems }.
export function portRing(R) {
  for (const r of R.rings) r.track.material = trackMaterial(r.track.material);
  R.halo.mesh.material = haloMaterial(R.halo.mesh.material);
  const wispSync = portWisp(R.wisp);
  const fakeA = { drawn: {} }, port = portAnimals(fakeA, { kinds: ['skin', 'rig', 'part', 'reptile', 'snake'] }), L = ringLights(R);
  const done = new WeakSet();
  const swapItems = () => {
    for (const it of R.items.values()) {
      if (!it.mesh || done.has(it)) continue;
      done.add(it);
      it.beam.material = beamMaterial(it.beam.material);
      it.shadow.material = shadowMaterial(it.shadow.material);
      it.gpuKind = animalKind(it.mesh);
      let nm = null;
      if (it.gpuKind === 'skin' && it.model?.skin) {
        // the attributes the skin path's body reads that the rings' geometry has not got: GL's value for a missing
        // attribute, (0, 0, 0, 1)
        for (const n of ['aClip', 'aBend']) if (!it.geo.attributes[n]) it.geo.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0, 1]), 4));
        fakeA.drawn[it.code] = { tiers: [it.mesh], model: it.model };
        nm = port.material(it.mesh);
        if (nm) nm.outputNode = ringBodyOutput(L, it, it.mat);
      } else if (['rig', 'part', 'reptile', 'snake'].includes(it.gpuKind)) {
        // the part rig and the procedural part bodies: partMaterial's vertex stage (null for a program it does not draw),
        // the rings' fragment with the underwing light where the program defines it. (A missing aAnim2 is the port's
        // (0, 0, 0, 1), GL's value for a missing attribute.) The reptiles and snakes the same way (gpu/animalReptiles.js's bodies
        // on partMaterial: REPTILE_COLOR in the vertex stage, the same flat Lambert after it).
        fakeA.drawn[it.code] = { tiers: [it.mesh], model: it.model };
        nm = port.material(it.mesh);
        if (nm) nm.outputNode = ringBodyOutput(L, it, it.mat, { underwing: partConsts(compiledOf(it.mat)?.vs || '').defs.has('ANIM_UNDERWING') });
      }
      if (nm) { nm.transparent = it.mat.transparent; nm.depthWrite = it.mat.depthWrite; }
      else { it.mesh.visible = false; it.mesh.userData.gpuWaiting = true; }   // no node material for its path yet
    }
  };
  const sync = () => {
    swapItems();
    R.scene.updateMatrixWorld();
    for (const it of R.items.values()) {
      const m = it.mesh; if (!m || !m.material.isNodeMaterial || !m.visible) continue;
      m.instanceMatrix.array.set(m.matrixWorld.elements); m.instanceMatrix.needsUpdate = true;
      const nm = m.material, src = it.mat;
      if (nm.transparent !== src.transparent || nm.depthWrite !== src.depthWrite) { nm.transparent = src.transparent; nm.depthWrite = src.depthWrite; nm.needsUpdate = true; }
    }
    port.sync(); wispSync();
  };
  return { sync, port, swapItems };
}
