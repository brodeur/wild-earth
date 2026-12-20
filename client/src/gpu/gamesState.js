// The games' overlays held from one state (docs/webgpu-port.md, "The games' overlays"): imported by the game page
// (scratch/webgpu-port/state.js, prep({ games })) and by client/webgpu.html (?dig=1, ?acorns=1, ?roads=1, ?first=1;
// gpu/main.js), so both read, write and check the client's own Dig (with its Carve and Roots), AcornGame, RoadsOverlay and
// FirstSession's beams the same way. No three import: the game page loads it as it is.
// What is held is each module's draw state, as for the senses (gpu/sensesState.js): the page has no player body, no dig
// channel, no acorn world and no AI, so the CPU that turns them into arrays runs in the game alone and the page puts its
// results into its own instance of the class.
// gameParts(name, m): the module's drawn objects, { part: { obj, mat (the client's own material), attrs, inst } }.
// gameState(name, m): per part its visibility, layers, render order, transform, count, every attribute array (an
//   InstancedMesh's matrices too), every uniform, the material's props; and the module's own extra (the dig's carved
//   regions, glow slots and uniforms; the beams' sizes).
// applyGame(name, m, D, ctx), holdGame(name, m), hideGame(name, m), gameSums(name, m), gameCheck(name, m, D, pre).
// Nothing here names a place or a species; nothing is recorded: the state goes from the game page to the page, no further.

export const GAMES = ['dig', 'acorns', 'roads', 'first', 'highlights'];
const ser = v => v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? +v : Array.isArray(v) ? v.map(ser) : v.isColor ? [v.r, v.g, v.b] : v.isTexture ? undefined : v.toArray ? v.toArray() : undefined;
const set = (o, v) => {
  const c = o.value;
  if (c == null || typeof c === 'number' || typeof c === 'boolean') o.value = v;
  else if (Array.isArray(c)) c.forEach((e, i) => { if (e?.isColor) e.setRGB(v[i][0], v[i][1], v[i][2]); else if (e?.fromArray) e.fromArray(v[i]); else c[i] = v[i]; });
  else if (c.isColor) c.setRGB(v[0], v[1], v[2]); else if (c.fromArray) c.fromArray(v);
};
export const sum = (a, n = a.length) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
const src = p => p.obj.userData?.gpuSrcMaterial || p.mat || p.obj.material;
const MAT = ['type', 'transparent', 'depthTest', 'depthWrite', 'depthFunc', 'blending', 'blendSrc', 'blendDst', 'blendSrcAlpha', 'blendDstAlpha', 'side', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'toneMapped', 'vertexColors', 'forceSinglePass'];

export function gameParts(name, m) {
  switch (name) {
    case 'dig': return {
      trail: { obj: m.trail, attrs: ['aSpot'] }, glows: { obj: m.blobs, attrs: ['aSpot'] }, fade: { obj: m.fade, attrs: [] },
      specks: { obj: m.specks, attrs: [], inst: true, props: ['color'] },
      strands: { obj: m.roots.strands, attrs: ['iA', 'iB'] }, bulbs: { obj: m.roots.bulbs, attrs: ['iA', 'iB'] } };
    case 'acorns': return {
      nuts: { obj: m.nuts, attrs: ['aGround'], inst: true }, acornGlow: { obj: m.acornGlow, attrs: ['aFull'], inst: true },
      holes: { obj: m.holes, attrs: [], inst: true, props: ['color'] }, ringGlow: { obj: m.ringGlow, attrs: ['aFull'], inst: true },
      carriedNuts: { obj: m.carriedNuts, attrs: [], inst: true }, carriedGlow: { obj: m.carriedGlow, attrs: ['aFull'], inst: true },
      marks: { obj: m.marks, attrs: ['aFade'], inst: true } };
    case 'roads': return m.mesh ? { ribbon: { obj: m.mesh, attrs: [] } } : {};
    case 'first': return Object.fromEntries(m.beams.map((b, i) => [`beam${i}`, { obj: b.mesh, attrs: [] }]));
    case 'highlights': return Object.fromEntries([...m.meshes].filter(([, o]) => o.visible && o.count > 0).map(([k, o]) => [`sp${k}`, { obj: o, attrs: ['aAnim', 'aAnim2', 'aClip', 'aBend'].filter(a => o.geometry.attributes[a]), inst: true, props: ['depthFunc'] }]));
    default: throw new Error(`games: no module ${name}`);
  }
}
// the count a part draws: an InstancedMesh's count, an instanced geometry's instances, else its draw range (null: all)
const countOf = o => o.isInstancedMesh ? o.count : o.geometry.isInstancedBufferGeometry ? o.geometry.instanceCount : Number.isFinite(o.geometry.drawRange.count) ? o.geometry.drawRange.count : null;
const sizeOf = (o, a) => { const at = o.geometry.attributes[a]; return at.isInstancedBufferAttribute ? (countOf(o) ?? 0) * at.itemSize : at.array?.length ?? 0; };
const uniformsOf = p => { const u = {}; for (const [k, o] of Object.entries(src(p).uniforms || {})) { const v = ser(o.value); if (v !== undefined) u[k] = v; } return u; };
const propsOf = p => Object.fromEntries((p.props || []).map(k => [k, ser(src(p)[k])]));
const shown = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
// the dig's regions drawn in the world or in the underground view (the others, far off, draw nothing and are not carried)
export const drawnRegions = m => [...m.carve.regions.values()].filter(R => R.mesh && (R.mesh.visible || R.xmesh.visible));
// the dig's state beyond its parts: its carved regions (each one geometry, as Carve.rebuild made it), the glow slots,
// its own two uniform sets and the x-ray's ease
const U_SKIP = new Set(['sunDir', 'sunLight', 'ambientSky', 'ambientGround']);   // (the atmosphere's: the base state carries them)
function digExtra(m) {
  const C = m.carve, regions = [];
  for (const R of drawnRegions(m)) {
    const A = R.mesh.geometry.attributes;
    regions.push({ key: R.key, i: R.i, j: R.j, k: R.k, visible: R.mesh.visible, xvisible: R.xmesh.visible,
      res: { pos: Array.from(A.position.array), nrm: Array.from(A.normal.array), mix: Array.from(A.aMix.array), gref: Array.from(A.aGRef.array), idx: Array.from(R.mesh.geometry.index.array) } });
  }
  const glow = []; C.glowData.forEach((g, s) => { if (g) glow.push([s, g]); });
  const u = {}, xu = {}; for (const [k, o] of Object.entries(m.u)) if (!U_SKIP.has(k)) u[k] = ser(o.value); for (const [k, o] of Object.entries(m.xu)) xu[k] = ser(o.value);
  return { regions, glow, u, xu, xk: m.xk, xrayOn: C.xrayOn };
}
const regionSums = m => { const out = {}; for (const R of drawnRegions(m)) { const g = R.mesh.geometry, A = g.attributes;
  out[R.key] = { v: A.position.count, pos: sum(A.position.array), nrm: sum(A.normal.array), mix: sum(A.aMix.array), gref: sum(A.aGRef.array), idx: sum(g.index.array), visible: R.mesh.visible, xvisible: R.xmesh.visible, order: [R.mesh.renderOrder, R.xmesh.renderOrder], layers: [R.mesh.layers.mask, R.xmesh.layers.mask] }; } return out; };
export function gameState(name, m, inputs = null) {
  const out = {};
  for (const [k, p] of Object.entries(gameParts(name, m))) {
    const o = p.obj, attrs = {};
    for (const a of p.attrs) attrs[a] = Array.from(o.geometry.attributes[a].array.subarray(0, sizeOf(o, a)));
    if (p.inst) attrs.instanceMatrix = Array.from(o.instanceMatrix.array.subarray(0, o.count * 16));
    out[k] = { visible: o.visible, shown: shown(o), layers: o.layers.mask, renderOrder: o.renderOrder, t: [o.position.toArray(), o.quaternion.toArray(), o.scale.toArray()], n: countOf(o), u: uniformsOf(p), props: propsOf(p), attrs };
  }
  const extra = name === 'dig' ? digExtra(m) : name === 'first' ? { beams: m.beams.map(b => ({ height: b.height, radius: b.radius })) }
    : name === 'roads' ? { group: m.group.visible }
    : name === 'highlights' ? { species: Object.fromEntries([...m.meshes.keys()].map(k => [`sp${k}`, { k, code: m.animals.speciesList()[k].code }])) }
    : name === 'acorns' ? { group: m.group.visible, food: m.food.visible, revealed: m.revealed, sprites: inputs?.sprites || [] } : {};
  return { parts: out, extra, sums: gameSums(name, m) };
}
// The dumped state into the page's instance. ctx: what the page's side needs (the dig's region maker; the beams' constructor)
export function applyGame(name, m, D, ctx = {}) {
  if (name === 'first') { while (m.beams.length < D.extra.beams.length) { const b = D.extra.beams[m.beams.length]; m.beams.push(ctx.beam(b.height, b.radius)); } }
  if (name === 'dig') applyDig(m, D.extra, ctx);
  if (name === 'roads') m.group.visible = D.extra.group;
  if (name === 'highlights') {   // the page's Sight makes each species' mesh by its own mesh(k) (from the page's drawn tier); the rest hidden
    for (const o of m.meshes.values()) { o.visible = false; o.count = 0; }
    for (const key of Object.keys(D.parts)) { const q = D.extra.species[key]; if (m.animals.speciesList()[q.k]?.code !== q.code) throw new Error(`highlights: species ${q.k} is not ${q.code} here`);
      const o = m.mesh(q.k); if (o) { o.visible = true; o.count = D.parts[key].n; } }
  }
  if (name === 'acorns') { m.group.visible = D.extra.group; m.food.visible = D.extra.food; m.revealed = D.extra.revealed; applySprites(m, D.extra.sprites, ctx); }
  for (const [k, p] of Object.entries(gameParts(name, m))) {
    const d = D.parts[k]; if (!d) { p.obj.visible = false; continue; }
    const o = p.obj, g = o.geometry, s = src(p);
    o.visible = d.visible; o.renderOrder = d.renderOrder; o.layers.mask = d.layers;
    o.position.fromArray(d.t[0]); o.quaternion.fromArray(d.t[1]); o.scale.fromArray(d.t[2]); o.updateMatrix(); o.updateMatrixWorld(true);
    for (const [kk, v] of Object.entries(d.u)) if (s.uniforms?.[kk]) set(s.uniforms[kk], v);
    for (const [kk, v] of Object.entries(d.props || {})) { const c = s[kk]; if (c?.isColor) c.setRGB(v[0], v[1], v[2]); else s[kk] = v; }
    for (const [a, v] of Object.entries(d.attrs)) { const at = a === 'instanceMatrix' ? o.instanceMatrix : g.attributes[a]; at.array.set(v); at.clearUpdateRanges?.(); at.needsUpdate = true; }
    if (o.isInstancedMesh) o.count = d.n; else if (g.isInstancedBufferGeometry) g.instanceCount = d.n; else g.setDrawRange(0, d.n ?? Infinity);
  }
  holdGame(name, m);
}
function applyDig(m, X, ctx) {
  const C = m.carve;
  for (const R of C.regions.values()) if (R.mesh) { R.mesh.removeFromParent(); R.xmesh.removeFromParent(); R.mesh.geometry.dispose(); }
  C.regions.clear();
  for (const d of X.regions) {   // each region one chunk's result, so the client's own rebuild makes its geometry and meshes
    const F = Float32Array, res = { pos: new F(d.res.pos), nrm: new F(d.res.nrm), mix: new F(d.res.mix), gref: new F(d.res.gref), idx: new Uint32Array(d.res.idx) };
    const R = { key: d.key, i: d.i, j: d.j, k: d.k, chunks: new Set([{ res }]), dirty: true, mesh: null, xmesh: null, verts: 0, tris: 0 };
    C.regions.set(d.key, R); C.rebuild(R); R.mesh.visible = d.visible; R.xmesh.visible = d.xvisible;
    if (ctx.region) ctx.region(R);
  }
  C.glowData.fill(0); for (const [s, g] of X.glow) C.glowData[s] = g; C.glowTex.needsUpdate = true;
  for (const [k, v] of Object.entries(X.u)) if (m.u[k] && v != null) set(m.u[k], v);
  for (const [k, v] of Object.entries(X.xu)) if (m.xu[k] && v != null) set(m.xu[k], v);
  m.xk = X.xk; C.xrayOn = X.xrayOn;
}
// The acorn game's sprites made by the client's own label, marker and granaryLabel from the dumped inputs (a stash's live
// entry and count, a granary's oak, count and last deposit), on a stand-in whose world holds just those counts
export function applySprites(A, list, ctx = {}) {
  for (const M of [A.labels, A.markers, A.granaryLabels]) for (const sp of M.values()) sp.visible = false;
  for (const q of list) {
    const X = Object.create(A); X.world = { stashes: { [q.id]: q.count }, granaries: { [q.id]: q.count } }; X.camera = ctx.camera || null;
    if (q.kind === 'label') X.label(q.s); else if (q.kind === 'marker') X.marker(q.s);
    else { X.oakById = () => q.oak; X.granaryAt = new Map(q.at ? [[q.id, q.at]] : []); X.family = q.mine ? q.id : null; X.granaryLabel(q.id, true); }
  }
}
// what each drawn sprite shows: its text, place, size, order, material and its canvas's pixels
const canvasSum = c => { if (!c?.getContext) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return sum(d); };
export function spriteSums(A) {
  const out = [];
  for (const [kind, M] of [['label', A.labels], ['marker', A.markers], ['granary', A.granaryLabels]]) for (const [id, sp] of M) {
    if (!sp.visible) continue; const s = sp.userData?.gpuSrcMaterial || sp.material;
    out.push({ kind, id, p: sp.position.toArray().map(v => +v.toPrecision(7)), s: sp.scale.toArray(), order: sp.renderOrder, text: sp.userData?.text ?? null,
      canvas: canvasSum(sp.userData?.canvas || s.map?.image), mat: [s.depthTest, s.depthWrite, s.sizeAttenuation, s.toneMapped, s.transparent] });
  }
  return out.sort((a, b) => (a.kind + a.id < b.kind + b.id ? -1 : 1));
}
// The hooks that would change a held frame, set aside (both sides do it): the ghost roads take uTime from the clock at
// each draw (roadsOverlay.js onBeforeRender); the value they leave is the dump's
export function holdGame(name, m) {
  const noop = () => {};
  if (name === 'roads' && m.mesh) m.mesh.onBeforeRender = noop;
}
export function hideGame(name, m) {
  for (const p of Object.values(gameParts(name, m))) p.obj.visible = false;
  if (name === 'acorns') m.food.visible = false;
  if (name === 'dig') { for (const R of m.carve.regions.values()) if (R.mesh) { R.mesh.visible = false; R.xmesh.visible = false; } m.xk = 0; }
}
// what a held frame without the module draws: everything of it hidden (and the dig's x-ray pass off), then put back
export function withoutGame(name, m, f) {
  if (name === 'acorns') { const g = m.group.visible; m.group.visible = false; try { return f(); } finally { m.group.visible = g; } }
  const P = Object.values(gameParts(name, m)), v = P.map(p => p.obj.visible), R = name === 'dig' ? [...m.carve.regions.values()].filter(r => r.mesh) : [], rv = R.map(r => [r.mesh.visible, r.xmesh.visible]), xk = m.xk;
  P.forEach(p => { p.obj.visible = false; }); R.forEach(r => { r.mesh.visible = false; r.xmesh.visible = false; }); if (name === 'dig') m.xk = 0;
  try { return f(); } finally { P.forEach((p, i) => { p.obj.visible = v[i]; }); R.forEach((r, i) => { r.mesh.visible = rv[i][0]; r.xmesh.visible = rv[i][1]; }); if (name === 'dig') m.xk = xk; }
}
export function gameSums(name, m) {
  const out = {};
  for (const [k, p] of Object.entries(gameParts(name, m))) {
    const o = p.obj, g = o.geometry, s = src(p), mat = Object.fromEntries(MAT.map(q => [q, s[q] ?? null]));
    out[k] = { visible: o.visible, shown: shown(o), layers: o.layers.mask, renderOrder: o.renderOrder, n: countOf(o), t: [o.position.toArray(), o.quaternion.toArray(), o.scale.toArray()].flat().map(v => +v.toPrecision(7)),
      attrs: Object.fromEntries(p.attrs.map(a => [a, sum(g.attributes[a].array, sizeOf(o, a))])), m: p.inst ? sum(o.instanceMatrix.array, o.count * 16) : null,
      geo: { v: g.attributes.position?.count ?? 0, pos: g.attributes.position?.array?.length ? sum(g.attributes.position.array) : 'released' }, u: uniformsOf(p), props: propsOf(p), mat };
  }
  if (name === 'acorns') out.sprites = spriteSums(m);
  if (name === 'roads') { out.group = m.group.visible; out.index = m.mesh?.geometry.index?.array ? sum(m.mesh.geometry.index.array) : null; out.rib = m.mesh?.geometry.attributes.aRib.array ? sum(m.mesh.geometry.attributes.aRib.array) : 'released';
    out.labels = m.group.children.filter(o => o.isSprite).map(o => { const s = o.userData.gpuSrcMaterial || o.material; return { p: o.position.toArray().map(v => +v.toPrecision(7)), s: o.scale.toArray(), canvas: canvasSum(s.map?.image), mat: [s.depthTest, s.depthWrite, s.toneMapped, s.transparent] }; }); }
  if (name === 'dig') { out.regions = regionSums(m); out.xk = m.xk; let gl = 0; m.carve.glowData.forEach((g, s) => { gl += g * (1 + (s % 97)); }); out.glow = gl;
    out.u = Object.fromEntries(Object.entries(m.u).filter(([k]) => !U_SKIP.has(k)).map(([k, o]) => [k, ser(o.value)])); out.xu = Object.fromEntries(Object.entries(m.xu).map(([k, o]) => [k, ser(o.value)])); }
  return out;
}
const differ = (a, b) => { const j = JSON.stringify, d = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => j(a?.[k]) !== j(b?.[k])); return d.length ? d.map(k => [k, a?.[k], b?.[k]]) : 'same'; };
// the uniforms that differ from the dump's before the apply (which the page's own instance made otherwise)
export function gameUniformDiff(name, m, D) {
  const out = [];
  for (const [k, p] of Object.entries(gameParts(name, m))) { const now = uniformsOf(p), d = D.parts[k]?.u || {}; for (const q of Object.keys(d)) if (JSON.stringify(now[q]) !== JSON.stringify(d[q])) out.push(`${k}.${q}`); }
  return out.length ? out : 'same';
}
// what the page drew against the game: per part every sum, and the drawn count
export function gameCheck(name, m, D, pre = null) {
  const mine = gameSums(name, m), parts = {};
  for (const k of Object.keys({ ...mine, ...D.sums })) parts[k] = k === 'regions' ? differ(mine[k], D.sums[k]) : differ(mine[k], D.sums[k]);
  const drawn = Object.fromEntries(Object.entries(D.parts).map(([k, d]) => [k, d.shown ? d.n ?? 'all' : 0]));
  if (name === 'acorns') drawn.sprites = D.sums.sprites.map(q => q.kind).join(' ') || 0;
  if (name === 'dig') drawn.regions = `${D.extra.regions.filter(r => r.visible).length} of ${D.extra.regions.length} in the world, ${D.extra.regions.filter(r => r.xvisible).length} in the x-ray`;
  return { before: pre, parts, drawn };
}
