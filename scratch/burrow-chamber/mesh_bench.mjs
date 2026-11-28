// The mesher on a den, timed and checked for holes (node; no browser). Usage:
//   node mesh_bench.mjs <path to digMesh.js> old|new [vole|rabbit|pair]
// (before: the mesher as it was, `git show 2848f75:client/src/digMesh.js > /tmp/digMesh_before.mjs`, with `old`)
// old: a room is [T_ROOM, 0, x, y, z, r] (the ellipsoid r, 0.8 r, r); new: [T_ROOM, seed, x, y, z, r, bore, rN]
// (digRoom.js). The scene: a den at the species' depth with a tunnel through its `at` node into its middle and a
// second tunnel in at the far wall; `pair`: two vole dens that overlap. Every chunk the den's box reaches (digCarve.js
// set: CH 0.16, margin 5.5 cells) is meshed deep (no ground), ten times; the median of the totals is printed with the
// chunks, triangles, and the edges of the welded mesh that do not have exactly two triangles (zero-area ones aside).
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const [, , modPath, mode = 'new', scene = 'vole'] = process.argv;
const M = await import(pathToFileURL(path.resolve(modPath)).href);
const here = path.dirname(new URL(import.meta.url).pathname);
const R = await import(pathToFileURL(path.resolve(here, '../../client/src/digRoom.js')).href);
const { meshChunk, PSTRIDE, T_CAP, T_ROOM } = M, CH = 0.16, MK = 5.5;
const X = 6960.37, Y = 412.6, Z = -7032.21;
const spec = scene === 'rabbit' ? { r: 0.3, bore: 0.065, h: 0.02 } : { r: 0.16, bore: 0.03, h: 0.01 };
const prims = [];   // { d, box, hp }
const boxOf = (ax, ay, az, bx, by, bz, r) => [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r, Math.max(az, bz) + r];
function cap(a, b, ra, rb, ja = 0, jb = 0) { const d = new Float32Array(PSTRIDE); d.set([T_CAP, 0, ...a, ra, ...b, rb, 0, 1, ja, jb]); prims.push({ d, box: boxOf(...a, ...b, Math.max(ra, rb)), hp: R.hFor(Math.min(ra, rb)) }); }
function room(id, x, y, z, r, bore) {
  const d = new Float32Array(PSTRIDE);
  if (mode === 'old') { d.set([T_ROOM, 0, x, y, z, r]); prims.push({ d, box: [x - r, y - r, z - r, x + r, y + r, z + r], hp: R.hFor(0.8 * r) }); return; }
  const seed = R.idSeed(id); d.set([T_ROOM, seed, x, y, z, r, bore, r]);
  const S = R.roomShape(seed, d[2], d[3], d[4], d[5], d[6], d[7]); prims.push({ d, box: R.roomBox(S), hp: S.hp });
}
const { r, bore, h } = spec;
room('bench.1', X, Y, Z, r, bore);
cap([X - r - 0.3, Y + 0.02, Z + 0.05], [X - r * 0.7, Y, Z], bore, bore, 0, 1); cap([X - r * 0.7, Y, Z], [X, Y, Z], bore, bore, 1, 0);   // in through `at`
cap([X + 0.1, Y, Z - r - 0.35], [X, Y, Z], bore, bore);   // a second tunnel
if (scene === 'pair') { room('bench.2', X + 0.2, Y - 0.01, Z + 0.12, r, bore); cap([X, Y, Z], [X + 0.2, Y - 0.01, Z + 0.12], mode === 'old' ? r * 0.5 : bore, mode === 'old' ? r * 0.5 : bore); }
const fd = (a, b) => Math.floor(a / b), chunks = new Map();
for (const P of prims) {
  const m = MK * P.hp, b = P.box;
  for (let i = fd(b[0] - m, CH); i <= fd(b[3] + m, CH); i++) for (let j = fd(b[1] - m, CH); j <= fd(b[4] + m, CH); j++) for (let k = fd(b[2] - m, CH); k <= fd(b[5] + m, CH); k++) {
    const key = `${i},${j},${k}`; let c = chunks.get(key); if (!c) chunks.set(key, c = { i, j, k, prims: [] }); c.prims.push(P);
  }
}
const jobOf = c => { const n = Math.round(CH / h), ox = Math.round(c.i * CH / h) * h, oy = Math.round(c.j * CH / h) * h, oz = Math.round(c.k * CH / h) * h; const A = new Float32Array(c.prims.length * PSTRIDE); c.prims.forEach((P, q) => A.set(P.d, q * PSTRIDE)); return { ox, oy, oz, h, n, kL: 1.2 * h, kJ: 1.5 * h, patchD: 0.06, prims: A, G: null, M: null }; };
const times = []; let out = null;
for (let rep = 0; rep < 10; rep++) { const t0 = performance.now(); const res = []; for (const c of chunks.values()) res.push(meshChunk(jobOf(c))); times.push(performance.now() - t0); out = res; }
times.sort((a, b) => a - b);
// weld and count
const vid = new Map(), edges = new Map(); let tris = 0, flat = 0, used = 0;
const V = (p, o) => { const k = `${Math.round(p[o] * 1e6)},${Math.round(p[o + 1] * 1e6)},${Math.round(p[o + 2] * 1e6)}`; let v = vid.get(k); if (v === undefined) vid.set(k, v = vid.size); return v; };
let ymin = Infinity, ymax = -Infinity;
for (const res of out) {
  if (!res.idx.length) continue; used++;
  for (let q = 0; q < res.pos.length; q += 3) { ymin = Math.min(ymin, res.pos[q + 1]); ymax = Math.max(ymax, res.pos[q + 1]); }
  for (let t = 0; t < res.idx.length; t += 3) {
    const a = V(res.pos, res.idx[t] * 3), b = V(res.pos, res.idx[t + 1] * 3), c = V(res.pos, res.idx[t + 2] * 3); tris++;
    if (a === b || b === c || a === c) { flat++; continue; }
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = p < q ? p + ':' + q : q + ':' + p; edges.set(k, (edges.get(k) || 0) + 1); }
  }
}
let open = 0, multi = 0; for (const n of edges.values()) { if (n === 1) open++; else if (n > 2) multi++; }
console.log(JSON.stringify({ mode, scene, chunks: chunks.size, meshed: used, tris, verts: vid.size, flat, openEdges: open, multiEdges: multi, ySpan: +(ymax - ymin).toFixed(3),
  msMedian: +times[5].toFixed(1), msMin: +times[0].toFixed(1), perChunk: +(times[5] / chunks.size).toFixed(2) }));
