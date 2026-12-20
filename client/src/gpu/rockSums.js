// The rocks' records as the WebGPU port's harness checks them (docs/webgpu-port.md, module 8): per drawn rock mesh
// (rocks.js Rocks.meshes, role|class|variant) its instance count and checksums of its instance matrices, tints and the
// pebbles' round flags. Imported by both sides (scratch/webgpu-port/state.js in the WebGL client, gpu/main.js on the page),
// so it imports nothing.
const sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
export function rockSums(rocks) {
  const out = {};
  for (const [mk, m] of rocks.meshes) {
    if (!m.visible || !m.count) continue;
    const n = m.count, r = m.geometry.attributes.aRound;
    out[mk] = { n, m: sum(m.instanceMatrix.array, n * 16), c: sum(m.instanceColor.array, n * 3), r: r ? sum(r.array, n) : 0 };
  }
  return out;
}
// The two sides' sums compared: 'same', or the meshes that differ ([mine, theirs])
export function rockDiffer(mine, theirs) {
  const keys = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])].sort(), out = [];
  for (const k of keys) { const a = mine[k], b = theirs[k]; if (!a || !b || a.n !== b.n || a.m !== b.m || a.c !== b.c || a.r !== b.r) out.push([k, a || null, b || null]); }
  return out.length ? out : 'same';
}
