import { NodeMaterial } from 'three/webgpu';
import { Fn, Discard, float, vec3, vec4, attribute, varyingProperty, cameraProjectionMatrix, modelViewMatrix, clamp, length } from 'three/tsl';
import { live, copyState, pointQuads, quadCorner as quadCornerOf } from './scent.js';
import { columnMaterial } from './spirit.js';

// sight.js's far marks and spikes on the WebGPU page (docs/webgpu-port.md, "The senses' overlays"): the client's own
// Sight (its line-of-sight tests, holds and the marks and columns it writes each frame, unchanged). The marks are Points:
// drawn as instanced quads (gpu/scent.js pointQuads) of the GLSL's gl_PointSize (uPx * uView * aSize, unclamped) by a node
// material that writes out the marks' shader in the same order with the same constants. Its two smoothsteps run from the
// high edge to the low (smoothstep(1.0, uHaloIn, r), smoothstep(uCoreR, 0.0, r)), which GLSL computes by its formula and
// WGSL leaves undefined, so they are written out as that formula. The spikes are the spirit's soul columns (spirit.js
// soulColumnMaterial), drawn by the spirit's port (gpu/spirit.js columnMaterial). The highlighted bodies (the herd
// silhouette's opposite, an InstancedMesh a species on the animals' skinned body) are not drawn here: they wait on the
// animals' port. Nothing here names a place or a species.

// GLSL's smoothstep(e0, e1, x) by its formula, for e0 > e1 too
const hermite = (e0, e1, x) => { const t = clamp(x.sub(e0).div(e1.sub(e0)), 0.0, 1.0).toVar(); return t.mul(t).mul(float(3.0).sub(t.mul(2.0))); };

export function markMaterial(src) {
  const u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = 'gpu sight marks';
  const vCol = varyingProperty('vec4', 'vCol'), vPc = varyingProperty('vec2', 'vPc');
  m.vertexNode = Fn(() => {
    vCol.assign(attribute('iCol', 'vec4'));
    const clip = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(attribute('iPos', 'vec3'), 1.0)).toVar();
    vPc.assign(quadCornerOf(clip, live(u.uPx).mul(live(u.uView)).mul(attribute('iSize', 'float'))));
    return clip;
  })();
  m.fragmentNode = Fn(() => {
    const r = length(vPc.mul(2.0).sub(1.0)).toVar();
    const halo = hermite(float(1.0), live(u.uHaloIn), r).mul(live(u.uHaloA)), core = hermite(live(u.uCoreR), float(0.0), r).mul(live(u.uCoreA)).toVar();
    const a = halo.add(core).toVar();
    Discard(a.lessThan(0.01));
    return vec4(vCol.rgb.add(vec3(0.35).mul(core)).mul(a).mul(vCol.a), 1.0);
  })();
  return m;
}

// The page's marks and spikes. Returns sync
export function portSight(S) {
  const sync = pointQuads(S.marks.points, markMaterial(S.marks.points.material), { iPos: ['position', 3], iCol: ['aCol', 4], iSize: ['aSize', 1] });
  S.spikes.material = columnMaterial(S.spikeMat); S.spikes.userData.gpuSrcMaterial = S.spikeMat;
  return sync;
}

// ---- the highlighted bodies (docs/webgpu-port.md, "The games' overlays", part 5): sight.js mesh(k) clones the species'
// drawn tier and patches animalSilhouetteMaterial: the body as the silhouette draws it (the skin's, gpu/animals.js
// skinBody; or the part rig's, the reptile's or the snake's, gpu/animalParts.js partConsts, by the program's defines), the
// intensity taken from the instance matrix's element [0][3] (column 0, row 3) and that element zeroed for the position
// only, written uSoul * (vSpot * gain), raw; its state the client's (LessEqual depth, the polygon offset (-4, -8), added).
// highlightMaterial(mesh, model, src); portHighlights(S) wraps the client's own mesh(k), so every highlight mesh it makes
// carries one (S.animals: the page's Animals, which the page gives the Sight when the animals are drawn).
import { buffers as bodyBuffers, syncBuffers as bodySyncBuffers, worldOf as bodyWorldOf, skinConsts as bodySkinConsts, skinBody as bodySkin } from './animals.js';
import { partConsts as bodyPartConsts } from './animalParts.js';
import { positionLocal as hlPositionLocal, varyingProperty as hlVarying, cameraViewMatrix as hlView } from 'three/tsl';
import { su as hlSu } from './shared.js';
const HL_ATTRS = ['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'aAntler', 'aTine', 'aPart', 'aPivot', 'aPartW', 'aColorB', 'aBlue'];   // (gpu/animalSil.js's)
const HL_STATE = ['depthFunc', 'depthWrite', 'transparent', 'blending', 'side', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits',
  'stencilWrite', 'stencilRef', 'stencilFunc', 'stencilFail', 'stencilZFail', 'stencilZPass', 'stencilFuncMask', 'stencilWriteMask'];
export function highlightMaterial(mesh, model, src) {
  const vs = src.vertexShader || '', fs = src.fragmentShader || '', skin = /#define ANIM_SKIN\b/.test(vs);
  let K = null, PK = null;
  if (skin) { if (!model?.skin || /#define ANIM_ANTLER\b/.test(vs) && !model.antler) return null; K = bodySkinConsts(model); }
  else { PK = bodyPartConsts(vs); if (!PK.ok) return null; }
  const gm = fs.match(/vSpot \* ([\d.]+)\)/), gain = gm ? +gm[1] : 1.0;
  const e = bodyBuffers(mesh, HL_ATTRS), vSpot = hlVarying('float', 'vSpot');
  const m = new NodeMaterial(); m.name = `gpu sight highlight ${mesh.name}`;
  for (const k of HL_STATE) m[k] = src[k];
  m.forceSinglePass = true; m.toneMapped = false; m.userData.gpuSrcMaterial = src;
  m.setupPosition = () => hlPositionLocal;
  m.vertexNode = Fn(() => {
    const { t, I } = skin ? bodySkin(e, mesh, model, K) : PK.body(e, mesh, PK);
    vSpot.assign(I[0].w);
    return cameraProjectionMatrix.mul(hlView.mul(bodyWorldOf([vec4(I[0].xyz, 0.0), I[1], I[2], I[3]], t)));
  })();
  m.fragmentNode = vec4(hlSu(src.uniforms.uSoul).mul(vSpot.mul(gain)), 1.0);
  return m;
}
export function portHighlights(S) {
  const make = S.mesh.bind(S);
  S.mesh = k => {
    const had = S.meshes.has(k), m = make(k);
    if (m && !had && !m.material.isNodeMaterial) {
      const A = S.animals, st = A.drawn?.[k], model = A.meshOn(k) && st?.tiers?.[0] ? st.model : A.speciesList()[k].model;   // (mesh(k)'s own choice)
      const n = highlightMaterial(m, model, m.material);
      if (n) { m.userData.gpuSrcMaterial = m.material; m.material = n; } else m.userData.gpuUnported = true;
    }
    return m;
  };
  // each frame: the clones' instance attributes (Sight.draw's copies) into the body's interleaved buffer
  return () => { for (const m of S.meshes.values()) if (m.visible && m.material.isNodeMaterial) bodySyncBuffers(m); };
}
