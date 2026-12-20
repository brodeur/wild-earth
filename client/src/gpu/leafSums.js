// The leaf level's choice made complete and summed (docs/webgpu-port.md, "The leaf level"), with no three import: imported by
// the WebGPU page (gpu/main.js) and by the game's harness page (scratch/webgpu-port/leaves_gl.js), each on its own Vegetation.
// The leaf level made complete at the close eye now (the held state): updateLeaves run until no geometry is being built
// and its choice is stable, the geometry steps taken without the frame budget. Returns veg.leafStats and the choice.
export function settleLeaves(veg, eye) {
  for (let n = 0; n < 20000; n++) {
    veg.leafDirty = true; veg.lastLeaf = null;
    if (veg.leafJob) { const J = veg.leafJob; let r; do r = J.gen.next(); while (!r.done); veg.leafJob = { ...J, gen: (function* () { return r.value; })() }; }
    veg.updateLeaves(eye);
    if (!veg.leafJob) { veg.leafDirty = true; veg.lastLeaf = null; veg.updateLeaves(eye); if (!veg.leafJob) break; }
  }
  return leafChoice(veg);
}
// what the leaf level draws: each visible pool mesh's species and seed, its matrix's checksum, the quads, and the close
// sets' hand flags (count and checksum), comparable between the game and the page
export function leafChoice(veg) {
  const byMat = new Map(Object.entries(veg.leafMat).map(([id, m]) => [m, id])), sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
  const keyOf = new Map([...veg.leafCache].filter(([, L]) => L.geometry).map(([k, L]) => [L.geometry, k]));
  const drawn = veg.leafPool.filter(m => m.visible).map(m => [keyOf.get(m.geometry) || `${byMat.get(m.material)}:?`, sum(m.matrix.elements, 16), m.geometry.instanceCount]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]);
  let hands = 0, hsum = 0;
  for (const arr of Object.values(veg.meshes)) for (const e of arr) { const c = e.close; for (let i = 0; i < c.n; i++) if (c.hand.array[i]) { hands++; hsum += (i + 1) * (1 + (e.seed % 97)); } }
  // each drawn geometry's instance arrays summed (the leaves' records: their frame, size, colour and normal)
  const geo = {};
  for (const m of veg.leafPool) { if (!m.visible) continue; const k = keyOf.get(m.geometry) || '?', g = m.geometry, n = g.instanceCount * 4;
    if (!geo[k]) geo[k] = ['lC', 'lA', 'lN', 'lS', 'lK', 'lM'].map(a => sum(g.attributes[a].array, n)); }
  return { trees: drawn.length, quads: drawn.reduce((s, d) => s + d[2], 0), drawn, geo, hands, hsum, leafR: veg.lodU.leafR.value.toArray() };
}
