// One species' far impostors only (docs/webgpu-port.md, module 4, the far tier): the WebGPU port draws one species'
// trees, so the comparison keeps that species' far records in both the WebGL client's Impostors (scratch/webgpu-port/
// state.js prep({ far: true })) and the page's (gpu/main.js ?far=1), by this same code on the client's own records.
// Every chunk is seated first (Impostors.seat: the 10 m mesh's heights, which a rebuild would give the kept prefix
// anyway), then each chunk keeps its records of that species in their rank order, so a rebuild's thinning keeps the same
// trees it would have kept of that species. Plain JS (no three): the WebGL client imports it as well.
const STRIDE = 8;   // impostors.js's record: x y z rot | scale tree rank width
// species: one id or a list of them (the page's ?trees= list)
export function farOnly(far, species) {
  const ids = new Set([].concat(species)), frames = far.bake.frames, keep = frames.map(f => ids.has(f.species));
  if (!keep.some(Boolean)) throw new Error(`farOnly: ${species} is not in the far atlas`);
  const rec = far.records, out = new Float32Array(far.nRecords * STRIDE), chunks = [];
  let n = 0;
  for (const c of far.chunks) {
    if (c.seated < c.n) far.seat(c, c.n);
    const start = n; let y0 = Infinity, y1 = -Infinity;
    for (let q = c.start; q < c.start + c.n; q++) {
      const o = q * STRIDE;
      if (!keep[rec[o + 5]]) continue;
      out.set(rec.subarray(o, o + STRIDE), n * STRIDE); y0 = Math.min(y0, rec[o + 1]); y1 = Math.max(y1, rec[o + 1]); n++;
    }
    if (n > start) chunks.push({ start, n: n - start, x: c.x, z: c.z, y0, y1, seated: n - start });
  }
  far.records = out.slice(0, n * STRIDE); far.nRecords = n; far.chunks = chunks; far.center = null;
  return n;
}
// A checksum of what a rebuild put in each mesh (the ring, the six sectors, the casters): [instances, weighted sum]
export function farSums(far) {
  const sum = (a, n) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * (1 + (i % 97)); return s; };
  return [...far.sectors, far.casterMesh].map(m => { const g = m.geometry, n = g.instanceCount; return [n, sum(g.attributes.iPos.data.array, n * STRIDE)]; });
}
