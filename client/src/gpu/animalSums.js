// The animals' records for the WebGPU port's held-frame checks (docs/webgpu-port.md, module 10): imported by the game page
// (scratch/webgpu-port/state.js) and by client/webgpu.html (gpu/main.js), so both sides list and sum the same way.
// - animalKind(mesh): which body path a drawn mesh's material compiles, read from the client's own material (its program
//   cache key, animalModels.js programKey): 'skin' (vertex coloured), 'hero' (a textured tier), 'rig' (the part rig with a
//   template: birds, the small mammals' modelled tiers), 'part' (the procedural part bodies), 'planar' (a skinned model's
//   planar shadow), 'planarPart' (a part body's planar shadow), 'other' (the burrows); no species is named.
// - animalMeshes(animals): every mesh of the client's Animals group, keyed by name (a repeated name gets #i), with the
//   species slot of a far-herds mesh.
// - animalDrawn(animals, kinds): the keys of the meshes drawn now (visible all the way up, material visible, count > 0).
// - animalSums(animals, keys): per mesh its kind, count and checksums of its instance arrays (the matrix, aAnim, aAnim2,
//   aClip, aBend) over the drawn instances; liveSums(animals, keys): per bone texture (by name) the checksum of its live
//   pose rows (legs.js writes them for the near instances); geoSum(geometry): its vertex count and position and colour
//   checksums; animalDiffer(a, b): the keys that differ, or 'same'.
export function animalKind(m) {
  const mt = m.material?.isNodeMaterial && m.userData?.gpuSrcMaterial || m.material;   // (the client's own, where the page swapped a node material in)
  if (mt?.type === 'ShaderMaterial') return /#define ANIM_SKIN/.test(mt.vertexShader || '') ? 'planar' : 'planarPart';
  const key = mt?.customProgramCacheKey?.() || '';
  if (!/\|animal\|/.test(key)) return 'other';
  if (mt.map) return 'hero';
  if (/\|s\d+\.\d{4}:/.test(key)) return 'skin';
  return m.geometry?.attributes.aPartW || m.geometry?.attributes.aAnim2 ? 'rig' : 'part';
}
export function animalMeshes(A) {
  const out = {}, seen = {}, far = new Map();
  for (const [k, M] of A.farT?.meshes || []) far.set(M.mesh, k);
  A.group.traverse(m => {
    if (!m.isMesh || m === A.group) return;
    const n = m.name || m.type, i = seen[n] = (seen[n] ?? -1) + 1;
    out[i ? `${n}#${i}` : n] = { mesh: m, far: far.has(m) ? far.get(m) : null };
  });
  return out;
}
const shown = (m, root) => { for (let p = m; p && p !== root.parent; p = p.parent) if (!p.visible) return false; return true; };
export function animalDrawn(A, kinds = null) {
  return Object.entries(animalMeshes(A)).filter(([, { mesh: m }]) => shown(m, A.group) && (m.material?.isNodeMaterial && m.userData?.gpuSrcMaterial || m.material)?.visible !== false
    && (!m.isInstancedMesh || m.count > 0) && (!kinds || kinds.includes(animalKind(m)))).map(([k]) => k);
}
const sum = (a, n) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * (1 + (i % 97)); return s; };
export const INST_ATTRS = ['aAnim', 'aAnim2', 'aClip', 'aBend'];
export function animalSums(A, keys) {
  const M = animalMeshes(A), out = {};
  for (const k of keys) {
    const m = M[k]?.mesh; if (!m) { out[k] = null; continue; }
    const n = m.isInstancedMesh ? m.count : 1, r = { kind: animalKind(m), n, m: m.isInstancedMesh ? sum(m.instanceMatrix.array, n * 16) : 0 };
    for (const a of INST_ATTRS) { const at = m.geometry.attributes[a]; if (at?.isInstancedBufferAttribute) r[a] = sum(at.array, n * at.itemSize); }
    out[k] = r;
  }
  return out;
}
// the model a mesh draws (its tier's, or its far-herds mesh's): for its live rows
export function modelOf(A, m) {
  for (const st of Object.values(A.drawn || {})) if (st?.tiers?.includes(m) || st?.planar?.includes(m)) return st.model;   // (a planar shadow shares its tier's model)
  for (const M of A.farT?.meshes?.values() || []) if (M.mesh === m) return M.model;
  return null;
}
export function liveRows(model) {
  const L = model?.live; if (!L) return null;
  return L.data.subarray(L.base * L.width * 4, (L.base + L.rows) * L.width * 4);
}
export function liveSums(A, keys) {
  const M = animalMeshes(A), out = {};
  for (const k of keys) { const md = modelOf(A, M[k]?.mesh), r = liveRows(md); if (r) out[md.live.tex.name] = sum(r, r.length); }
  return out;
}
// a geometry's vertex count and the checksum of its positions and colours (or uvs): the model the mesh draws
export function geoSum(g) {
  const p = g.attributes.position, c = g.attributes.color || g.attributes.uv;
  return [p.count, +sum(p.array, p.array.length).toPrecision(12), c ? +sum(c.array, c.array.length).toPrecision(12) : 0];
}
export function animalDiffer(a, b) {
  const d = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k]));
  return d.length ? d.map(k => [k, a?.[k], b?.[k]]) : 'same';
}
