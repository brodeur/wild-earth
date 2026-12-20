// The trees' last pieces held from one state (docs/webgpu-port.md, "The trees' last pieces"): imported by the game page
// (scratch/webgpu-port/state.js, prep({ closeLife, sqCut, dens })) and by client/webgpu.html (?closelife=1, ?sqcut=1,
// ?dens=1; gpu/main.js), so both read, write and check the client's own CloseLife, the squirrel's LEAF_CUT and the dig's
// Dens the same way. No three import: the game page loads it as it is. Nothing here names a place or a species, and
// nothing is recorded: the state goes from the game page to the page, no further.
// - the close life (closeLife.js): lifeHold runs the client's own update at the held eye; lifeState the eye, the month,
//   the acorn world's granary counts it read and the sums; lifeApply the page's own update from those; lifeCheck.
// - the squirrel's cut (squirrelControl.js LEAF_CUT): cutState its four values; cutApply; cutOn (the switch's test).
// - the dens (digDen.js): densParts, densState (each piece's visibility, transform, colour, opacity, grid), densApply,
//   densCheck.

export const sum = (a, n = a.length) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
const differ = (a, b) => { const j = JSON.stringify, d = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => j(a?.[k]) !== j(b?.[k])); return d.length ? d.map(k => [k, a?.[k], b?.[k]]) : 'same'; };
const src = o => o.userData?.gpuSrcMaterial || o.material;
const shown = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
const MAT = ['transparent', 'depthTest', 'depthWrite', 'side', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'vertexColors', 'wireframe', 'opacity'];
const matOf = o => { const s = src(o); return Object.fromEntries(MAT.map(k => [k, s[k] ?? null])); };

// ---- the close life
export const lifeMeshes = L => ({ holes: L.holes, acorns: L.butts, galls: L.galls });
// the client's own update at the held eye, now (its 4 m, near-set, month and granary tests reset)
export function lifeHold(L, eye) { L.at = null; L.nearV = -1; L.month = -1; L.gameN = null; L.update(eye); return L.stats; }
export function lifeSums(L) {
  const out = { on: L.on, group: L.group.visible };
  for (const [k, m] of Object.entries(lifeMeshes(L))) {
    const n = m.count, g = m.geometry.attributes;
    out[k] = { n, shown: shown(m), m: sum(m.instanceMatrix.array, n * 16), c: m.instanceColor ? sum(m.instanceColor.array, n * 3) : null,
      geo: { v: g.position.count, pos: sum(g.position.array), col: sum(g.color.array), nrm: sum(g.normal.array) }, mat: matOf(m) };
  }
  return out;
}
// the dump: the eye the update ran at, the month it read, the acorn world's granary counts (those the stash oaks in reach
// read: all of them, the object is small), and the sums
export function lifeState(L, eye, month) {
  const G = L.acorns?.world?.granaries || {};
  return { eye: [eye.x, eye.y, eye.z], month, granaries: { ...G }, stats: { ...L.stats, ms: 0 }, sums: lifeSums(L) };
}
// the page: its own CloseLife (on the page's Vegetation, whose near set the trees' apply made the game's), its stand-in
// acorn game given the dumped counts, the client's own update at the dumped eye
export function lifeApply(L, D) {
  if (L.acorns) L.acorns.world = { granaries: { ...D.granaries } };
  L.set(true); lifeHold(L, { x: D.eye[0], y: D.eye[1], z: D.eye[2] });
}
export function lifeCheck(L, D, month) {
  const mine = lifeSums(L), parts = {};
  for (const k of Object.keys({ ...mine, ...D.sums })) parts[k] = typeof mine[k] === 'object' ? differ(mine[k], D.sums[k]) : mine[k] === D.sums[k] ? 'same' : [mine[k], D.sums[k]];
  const st = { ...L.stats, ms: 0 };
  return { month: month === D.month ? 'same' : [month, D.month], stats: JSON.stringify(st) === JSON.stringify(D.stats) ? 'same' : [st, D.stats], parts,
    drawn: Object.fromEntries(Object.keys(lifeMeshes(L)).map(k => [k, D.sums[k].shown ? D.sums[k].n : 0])) };
}
export function withoutLife(L, f) { const v = L.group.visible; L.group.visible = false; try { return f(); } finally { L.group.visible = v; } }

// ---- the squirrel's cut (LEAF_CUT: a, b, r as vec4, lens as vec2)
export const cutOn = U => U.a.value.w > 0;
export const cutState = U => ({ a: U.a.value.toArray(), b: U.b.value.toArray(), r: U.r.value.toArray(), lens: U.lens.value.toArray() });
export function cutApply(U, D) { for (const k of ['a', 'b', 'r', 'lens']) U[k].value.fromArray(D[k]); }
export function cutCheck(U, D) { const m = cutState(U); return JSON.stringify(m) === JSON.stringify(D) ? 'same' : { page: m, game: D }; }
// the same held frame with the cut off (a.w 0), then put back
export function withoutCut(U, f) { const w = U.a.value.w; U.a.value.w = 0; try { return f(); } finally { U.a.value.w = w; } }

// ---- the dens' silhouette and plan outlines
export function densParts(Dn) {
  const out = { silFill: Dn.silFill, silWire: Dn.silWire };
  Dn.outlines.forEach((m, i) => { out[`plan${i}`] = m; });
  return out;
}
const holderOf = (Dn, k, m) => k.startsWith('sil') ? Dn.sil : m;   // what carries the transform: the silhouette's group, an outline itself
export function densState(Dn) {
  const parts = {};
  for (const [k, m] of Object.entries(densParts(Dn))) {
    const h = holderOf(Dn, k, m), s = src(m);
    parts[k] = { visible: m.visible, holder: h.visible, shown: shown(m), layers: [m.layers.mask, h.layers.mask], order: m.renderOrder, t: [h.position.toArray(), h.quaternion.toArray(), h.scale.toArray()],
      color: s.color.toArray(), opacity: s.opacity, pos: Array.from(m.geometry.attributes.position.array) };
  }
  return { parts, sums: densSums(Dn) };
}
export function densApply(Dn, D) {
  for (const [k, m] of Object.entries(densParts(Dn))) {
    const d = D.parts[k], h = holderOf(Dn, k, m);
    if (!d) { m.visible = false; continue; }
    m.visible = d.visible; h.visible = d.holder; m.layers.mask = d.layers[0]; h.layers.mask = d.layers[1]; m.renderOrder = d.order;
    h.position.fromArray(d.t[0]); h.quaternion.fromArray(d.t[1]); h.scale.fromArray(d.t[2]); h.updateMatrix(); h.updateMatrixWorld(true);
    for (const mm of [src(m), m.material]) { mm.color.fromArray(d.color); mm.opacity = d.opacity; }
    const A = m.geometry.attributes.position; A.array.set(d.pos); A.needsUpdate = true;
    m.geometry.computeBoundingSphere();
  }
}
export function densSums(Dn) {
  const out = {};
  for (const [k, m] of Object.entries(densParts(Dn))) {
    const h = holderOf(Dn, k, m), g = m.geometry, s = src(m);
    out[k] = { visible: m.visible, shown: shown(m), layers: [m.layers.mask, h.layers.mask], order: m.renderOrder, t: [h.position.toArray(), h.quaternion.toArray(), h.scale.toArray()].flat().map(v => +v.toPrecision(7)),
      color: s.color.toArray().map(v => +v.toPrecision(7)), pos: sum(g.attributes.position.array), idx: g.index ? sum(g.index.array) : null, n: g.index ? g.index.count : g.attributes.position.count, mat: matOf(m) };
  }
  return out;
}
export function densCheck(Dn, D) {
  const mine = densSums(Dn), parts = {};
  for (const k of Object.keys({ ...mine, ...D.sums })) parts[k] = differ(mine[k], D.sums[k]);
  return { parts, drawn: Object.fromEntries(Object.entries(D.sums).filter(([, d]) => d.shown).map(([k, d]) => [k, d.n])) };
}
export function withoutDens(Dn, f) {
  const P = Object.values(densParts(Dn)), v = P.map(m => m.visible); P.forEach(m => { m.visible = false; });
  try { return f(); } finally { P.forEach((m, i) => { m.visible = v[i]; }); }
}
