import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, vec4, mat4, diffuseColor, cameraProjectionMatrix, highpModelViewMatrix, positionGeometry } from 'three/tsl';
import { instanceColumns } from './vegetation.js';
import { lambertNodeMaterial } from './lambert.js';
import { clientOutput } from './output.js';

// The trees' last pieces on the WebGPU page (docs/webgpu-port.md, "The trees' last pieces"): what the client's own classes
// draw, put on node materials. Nothing here names a place or a species.

// ---- the close life (closeLife.js CloseLife): each of its three instanced meshes (the granaries' holes, the acorns' butts
// in them, the galls) on atmosphere.js patchLambert as a node material (gpu/lambert.js: three's own instancing, the
// vertex and instance colours, the sun under the cloud and the cascades, the hemisphere light, the haze), with the
// polygon offset the holes and butts carry (WebGPU's depth bias: units and slope scale, as three's backend maps them)
// The clip position as the game's project_vertex makes it for an instanced mesh: projectionMatrix * (modelViewMatrix *
// (instanceMatrix * vec4(position, 1.0))), the instance's product kept whole as a vec4. three's node instancing keeps only
// its .xyz (positionLocal) and rebuilds vec4(xyz, 1.0) for the model-view product; the shader compiler then rounds the
// clip position differently from the game's in the last bits (the instances sit 4.6 km out, where a float32 step is
// 0.5 mm, and a 2 cm decal is seen from a metre), and each decal's sharp colour edges move by a fraction of a pixel: the
// ring at each rim (docs/webgpu-port.md, "Three differences on the fallback"). The view position alone was bit-identical;
// a uniform 1 for the rebuilt w did not help; only the whole vec4 did. The columns are the instance attribute's own
// (gpu/vegetation.js instanceColumns, kept current by syncInstances each frame); three's instancing still runs for the
// normal and the world position the lighting reads. The model-view the CPU's (highpModelViewMatrix), as the game's uniform.
const gameClip = () => Fn(builder => {
  const I = instanceColumns(builder.object.instanceMatrix);
  return cameraProjectionMatrix.mul(highpModelViewMatrix.mul(mat4(I[0], I[1], I[2], I[3]).mul(vec4(positionGeometry, 1.0))));
})();
function lifeMaterial(m, src) {
  const nm = lambertNodeMaterial(src);
  for (const k of ['polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits']) nm[k] = src[k];
  nm.vertexNode = gameClip(); nm.name = `gpu close life ${m.name}`;
  return nm;
}
export function portCloseLife(L) {
  const made = [];
  for (const m of [L.holes, L.butts, L.galls]) {
    const src = m.material, nm = lifeMaterial(m, src);
    m.userData.gpuSrcMaterial = src; m.material = nm; made.push(nm);
  }
  // CloseLife.ensure replaces a mesh's instance attribute when its capacity grows; the vertex node reads the attribute it
  // was built with, so the mesh then takes a material built anew (on the page's CloseLife only: the client's class is untouched)
  const ensure = L.ensure.bind(L);
  L.ensure = (mesh, n) => {
    const a = mesh.instanceMatrix; ensure(mesh, n);
    if (mesh.instanceMatrix !== a && mesh.userData.gpuSrcMaterial) { const old = mesh.material; mesh.material = lifeMaterial(mesh, mesh.userData.gpuSrcMaterial); old.dispose(); }
  };
  return made;
}

// ---- the dens (digDen.js Dens): the silhouette's fill and wire and the plans' outlines, MeshBasicMaterials the game tone
// maps and encodes in the shader (toneMapped, onto the canvas): here the material's own colour and opacity through the
// client's output transform. The wire is three's wireframe (r186.1's WebGPU backend draws it as a line list from its own
// index of each triangle's three edges, as the WebGL renderer's wireframe attribute). Transparent, depth test and write off,
// as the source; the client's code that sets colour and opacity finds them on the node material (MeshBasicNodeMaterial's)
export function denMaterial(src) {
  const m = new MeshBasicNodeMaterial(); m.name = `gpu den ${src.wireframe ? 'wire' : 'fill'}`;
  for (const k of ['transparent', 'opacity', 'depthTest', 'depthWrite', 'wireframe', 'side', 'blending']) m[k] = src[k];
  m.color.copy(src.color); m.fog = false; m.userData.gpuSrcMaterial = src;
  // the clip position as the game's MeshBasicMaterial makes it: projectionMatrix * (modelViewMatrix * position), with the
  // model-view matrix the renderer multiplies on the CPU in double precision. Node materials multiply cameraViewMatrix by
  // modelWorldMatrix in float32 on the GPU, and a den's mesh sits at its world position (2-5 km from the origin): the two
  // translations cancel there, the product loses its last bits and the one-pixel lines land a pixel aside
  // (docs/webgpu-port.md, "Three differences on the fallback")
  m.vertexNode = cameraProjectionMatrix.mul(highpModelViewMatrix.mul(vec4(positionGeometry, 1.0)));
  m.outputNode = clientOutput(vec4(diffuseColor.rgb, diffuseColor.a));
  return m;
}
export function portDens(Dn) {
  const made = [];
  for (const o of [Dn.silFill, Dn.silWire, ...Dn.outlines]) { const nm = denMaterial(o.material); o.userData.gpuSrcMaterial = o.material; o.material = nm; made.push(nm); }
  return made;
}
