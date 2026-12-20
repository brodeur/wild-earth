import { NodeMaterial } from 'three/webgpu';
import { Fn, vec4, float, uniform, varyingProperty, positionGeometry, normalGeometry, attribute, cameraProjectionMatrix, cameraViewMatrix, modelWorldMatrix,
  normalize, dot, max, min } from 'three/tsl';
import { live, keep, encode } from './title.js';
import { clientOutput } from './output.js';

// relief.js's model of the chosen place on the WebGPU page (docs/webgpu-port.md, "The start screen", part 3): the relief
// and its herd boxes (one material, VERT and FRAG written out) and the skeins (a MeshBasicMaterial in the game: its
// colour and opacity with the client's output transform, toneMapped as it is there).
// Relief.update sets the material's `transparent` as the model fades in and out: in GL that changes the blending at the
// next draw; a WebGPU pipeline holds its blending, so the port's sync marks the material for a rebuild when it changes.

// ---- the relief (VERT, FRAG): vertex colours lit by the title's sun and a fixed light from the northwest
export function reliefMaterial(src) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src, 'relief');
  m.transparent = src.transparent; m.depthWrite = src.depthWrite; m.side = src.side;
  const vC = varyingProperty('vec3', 'vC'), vN = varyingProperty('vec3', 'vN'), vL = varyingProperty('vec3', 'vL');
  m.vertexNode = Fn(() => {
    const m3 = v => modelWorldMatrix.mul(vec4(v, 0.0)).xyz;   // mat3(modelMatrix) * v
    vC.assign(attribute('color', 'vec3')); vN.assign(normalize(m3(normalGeometry))); vL.assign(normalize(m3(live(u.lightNW))));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(modelWorldMatrix).mul(vec4(positionGeometry, 1.0));
  })();
  m.fragmentNode = Fn(() => {
    const n = normalize(vN);
    const lit = float(0.22).add(float(0.45).mul(max(dot(n, normalize(live(u.sunDir))), 0.0))).add(float(0.55).mul(max(dot(n, vL), 0.0)));
    return encode(vec4(vC.mul(min(lit, 1.25)), live(u.opacity)));   // #include <colorspace_fragment>
  })();
  m.userData.gpuTransparent = m.transparent;
  return m;
}

// ---- the skeins (MeshBasicMaterial, instanced): the colour at the material's opacity, ACES and the sRGB encode
export function skeinMaterial(src) {
  const m = keep(new NodeMaterial(), src, 'relief skeins');
  m.transparent = src.transparent; m.depthWrite = src.depthWrite; m.opacity = src.opacity; m.color = src.color.clone();
  m.fragmentNode = clientOutput(vec4(uniform(m.color).onRenderUpdate(() => m.color), uniform(0).onRenderUpdate(() => m.opacity)));
  return m;
}

// The port of TitleScreen T's relief: each model's materials swapped as Relief.build makes it (the instance's build
// wrapped). Returns the sync: a material whose `transparent` Relief.update changed is rebuilt.
export function portRelief(T) {
  const R = T.relief, build0 = R.build;
  R.build = function (...a) {
    const mesh = build0.apply(this, a), src = mesh.material, nm = reliefMaterial(src);
    mesh.material = nm;
    for (const c of mesh.children) if (c.material === src) c.material = nm; else if (c.isInstancedMesh) c.material = skeinMaterial(c.material);
    src.dispose();
    return mesh;
  };
  const check = m => { const mat = m?.material; if (mat?.userData.gpuTransparent !== undefined && mat.userData.gpuTransparent !== mat.transparent) { mat.userData.gpuTransparent = mat.transparent; mat.needsUpdate = true; } };
  return () => { check(R.mesh); for (const m of R.fading) check(m); };
}
