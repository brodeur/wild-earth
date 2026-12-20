import { NodeMaterial } from 'three/webgpu';
import { Fn, vec4, varyingProperty, positionGeometry, uv, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, modelWorldMatrix,
  highpModelViewMatrix, normalize, dot, distance, float, smoothstep, texture } from 'three/tsl';
import { blank } from './shared.js';
import { live, keep, encode } from './title.js';

// mapGlobe.js's map tiles and tile outlines on the WebGPU page (docs/webgpu-port.md, "The start screen", part 2): node
// materials writing out MAP_* and LINE_*, reading each mesh's own `{ value }` uniforms. A tile's picture changes as its
// own or an ancestor's comes and goes: the texture node takes the uniform's picture as the mesh is drawn (its
// onBeforeRender), not through shared.js `st` (which would hold every tile's uniforms for the page's life).

// ---- a map tile (MAP_VERT, MAP_FRAG): its picture's part, lit softly by the title's sun, faded by mixA
export function mapTileMaterial(src) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src, 'map tile');
  m.transparent = src.transparent; m.depthWrite = src.depthWrite;
  const vUv = varyingProperty('vec2', 'vUv'), vN = varyingProperty('vec3', 'vN');
  const tex = texture(u.map.value || blank());
  m.vertexNode = Fn(() => {
    vUv.assign(uv());
    const w = modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).toVar();
    vN.assign(normalize(w.xyz));   // the earth's centre is the origin
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();
  m.fragmentNode = Fn(() => {
    const rect = live(u.rect);
    const c = tex.sample(rect.xy.add(vUv.mul(rect.zw))).rgb;
    const day = smoothstep(-0.25, 0.3, dot(normalize(vN), live(u.sunDir)));
    return encode(vec4(c.mul(float(0.3).add(day.mul(0.75))), live(u.mixA)));   // #include <colorspace_fragment>
  })();
  m.userData.gpuPicture = () => { const v = u.map.value || blank(); if (tex.value !== v) tex.value = v; };
  return m;
}

// ---- a tile's outline (LINE_VERT, LINE_FRAG): a ribbon as wide as `width` times its distance from the camera; raw colour
export function outlineMaterial(src) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src, 'map outline');
  m.transparent = src.transparent; m.depthWrite = src.depthWrite; m.depthTest = src.depthTest; m.side = src.side;
  m.vertexNode = Fn(() => {
    const d = distance(modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz, cameraPosition);
    const p = positionGeometry.mul(float(1.0).add(live(u.lift))).add(attribute('side', 'vec3').mul(live(u.width)).mul(d));
    return cameraProjectionMatrix.mul(highpModelViewMatrix).mul(vec4(p, 1.0));
  })();
  m.fragmentNode = vec4(live(u.color), live(u.opacity));
  return m;
}

// The port of TitleScreen T's map: the outlines at once; each tile's material as MapGlobe.update makes it (the instance's
// update wrapped: a tile's mesh keeps its material for its life). A tile mesh takes its picture as it is drawn.
const takePicture = function () { this.material.userData.gpuPicture?.(); };
export function portMap(T) {
  for (const p of T.places) p.outline.mesh.material = outlineMaterial(p.outline.mesh.material);
  const M = T.map, update0 = M.update;
  const swap = () => {
    for (const m of M.root.children) if (!m.material.isNodeMaterial) { const src = m.material; m.material = mapTileMaterial(src); src.dispose(); m.onBeforeRender = takePicture; }
  };
  M.update = function (...a) { const r = update0.apply(this, a); swap(); return r; };
  M.gpuSwap = swap;
  return swap;
}
