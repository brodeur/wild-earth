// The water's records as the WebGPU port's harness checks them (docs/webgpu-port.md, module 9): per mesh of a Water
// (water.js; its falls, waterfall.js) its triangles, vertices and checksums of every attribute and of its index. Taken
// before the meshes are first drawn: water.js and waterfall.js release most arrays after their upload (gpuRelease.js),
// so a released array sums to null. Imported by both sides (scratch/webgpu-port/state.js in the WebGL client, gpu/main.js
// on the page), so it imports nothing.
const sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };

// every mesh of a Water by a stable key, and the part it belongs to (the page's switches)
export const WATER_PARTS = { ponds: 'ponds', pondsSeasonal: 'ponds', pondBeds: 'ponds', 'streams.ephemeral': 'streams', 'streams.intermittent': 'streams',
  'streams.perennial': 'streams', beds: 'streams', waterfalls: 'falls' };
export function waterMeshes(water) {
  return { ponds: water.ponds, pondsSeasonal: water.pondsSeasonal, pondBeds: water.pondBeds,
    'streams.ephemeral': water.streams.ephemeral, 'streams.intermittent': water.streams.intermittent, 'streams.perennial': water.streams.perennial,
    beds: water.beds, waterfalls: water.waterfalls?.mesh || null };
}
export function waterSums(water) {
  const out = {};
  for (const [k, m] of Object.entries(waterMeshes(water))) {
    if (!m) { out[k] = null; continue; }
    const g = m.geometry, a = {};
    for (const [name, attr] of Object.entries(g.attributes)) a[name] = attr.array ? sum(attr.array, attr.array.length) : null;
    out[k] = { tris: g.index ? g.index.count / 3 : 0, verts: g.attributes.position?.count ?? 0, index: g.index?.array ? sum(g.index.array, g.index.array.length) : null, a };
  }
  return out;
}
// The two sides' sums compared: 'same', or [key, what differs, mine, theirs] (a null on either side, a released array, is
// left out of the comparison)
export function waterDiffer(mine, theirs) {
  const out = [];
  for (const k of [...new Set([...Object.keys(mine), ...Object.keys(theirs)])].sort()) {
    const a = mine[k], b = theirs[k];
    if (!a || !b) { if (a !== b) out.push([k, 'missing', !!a, !!b]); continue; }
    if (a.tris !== b.tris || a.verts !== b.verts) { out.push([k, 'size', [a.tris, a.verts], [b.tris, b.verts]]); continue; }
    if (a.index !== null && b.index !== null && a.index !== b.index) out.push([k, 'index', a.index, b.index]);
    for (const n of new Set([...Object.keys(a.a), ...Object.keys(b.a)])) {
      const x = a.a[n], y = b.a[n];
      if (x === undefined || y === undefined) out.push([k, n, x, y]);
      else if (x !== null && y !== null && x !== y) out.push([k, n, x, y]);
    }
  }
  return out.length ? out : 'same';
}
