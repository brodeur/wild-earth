import { NodeMaterial } from 'three/webgpu';
import { Fn, float, vec4, varyingProperty, cameraProjectionMatrix, cameraViewMatrix, positionLocal, smoothstep, length } from 'three/tsl';
import { su } from './shared.js';
import { buffers, worldOf, skinConsts, skinBody } from './animals.js';
import { partConsts } from './animalParts.js';

// Module 10, part 7 (docs/webgpu-port.md): the herd silhouettes (herdSilhouette.js: a hidden herd member's body drawn again
// where it lies behind what is already drawn, a flat glow in its soul colour) on the WebGPU page. One node material per
// silhouette mesh, for animalSilhouetteMaterial: the same body as the mesh's lit material (the skin's, gpu/animals.js
// skinBody; or the part rig's, the reptile's or the snake's, by the program's defines, gpu/animalParts.js partConsts), the
// eye distance to the fragment, uSoul times (1 - smoothstep(fade.x, fade.y, d)) times the gain (read from the client's
// fragment shader), written raw (the ShaderMaterial's gl_FragColor: no tone map, no encode). Its state is the client's
// material's: GreaterDepth, no depth write, additive, front faces, the polygon offset (-6, -16), and the stencil test that
// keeps it off the herd's own bodies (NotEqual 1, keep), which the herd's bodies write (herdSilhouette.js setStencil: on the
// page's node materials, since mark() sets the mesh's material). Three r186.1's WebGPU backend builds a pipeline's stencil
// state only when stencilWrite is true (the GL backend enables the test on the same flag) and the renderer needs
// `stencil: true` (the page's &asil=1).

export const SIL_ATTRS = ['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'aAntler', 'aTine', 'aPart', 'aPivot', 'aPartW', 'aColorB', 'aBlue'];
export const STATE = ['depthFunc', 'depthWrite', 'transparent', 'blending', 'side', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits',
  'stencilWrite', 'stencilRef', 'stencilFunc', 'stencilFail', 'stencilZFail', 'stencilZPass', 'stencilFuncMask', 'stencilWriteMask'];

export function silhouetteMaterial(mesh, model, src) {
  const vs = src.vertexShader || '', fs = src.fragmentShader || '';
  const skin = /#define ANIM_SKIN\b/.test(vs);
  let K = null, PK = null;
  if (skin) { if (!model?.skin || /#define ANIM_ANTLER\b/.test(vs) && !model.antler) return null; K = skinConsts(model); }
  else { PK = partConsts(vs); if (!PK.ok) return null; }
  const gm = fs.match(/\* ([\d.]+)\), 1\.0\)/), gain = gm ? +gm[1] : 0.85;
  const e = buffers(mesh, SIL_ATTRS);
  const vD = varyingProperty('float', 'vSilD');
  const m = new NodeMaterial(); m.name = `gpu animal silhouette ${mesh.name}`;
  for (const k of STATE) m[k] = src[k];
  m.forceSinglePass = true; m.toneMapped = false;
  m.setupPosition = () => positionLocal;
  m.vertexNode = Fn(() => {
    const { t, I } = skin ? skinBody(e, mesh, model, K) : PK.body(e, mesh, PK);
    const mv = cameraViewMatrix.mul(worldOf(I, t)).toVar();
    vD.assign(length(mv.xyz));
    return cameraProjectionMatrix.mul(mv);
  })();
  const soul = su(src.uniforms.uSoul), fade = su(src.uniforms.uSilFade);
  m.fragmentNode = vec4(soul.mul(float(1.0).sub(smoothstep(fade.x, fade.y, vD)).mul(gain)), 1.0);
  return m;
}
// the client's material state the page mirrors each frame (a herd's stencil mark is set on whichever material is the mesh's)
export const syncSilState = (m, src) => { for (const k of STATE) if (m[k] !== src[k]) { m[k] = src[k]; m.needsUpdate = true; } };
