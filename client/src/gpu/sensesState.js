// The senses' overlays held from one state (docs/webgpu-port.md, "The senses' overlays"): imported by the game page
// (scratch/webgpu-port/state.js, prep({ senses })) and by client/webgpu.html (?scent=1, ?sniff=1, ?forage=1, ?quarry=1,
// ?sight=1, ?carrion=1; gpu/main.js), so both read, write and check the client's own Scent, SniffWave, Forage, Quarry,
// Sight and Carrion the same way. No three import: the game page loads it as it is.
// What is held is each module's draw state, not its inputs: the page has no player body, no AI and no near plants, so
// the CPU that turns a body's smell, sight, hunger and kills into arrays runs in the game alone, and the page puts its
// results into its own instance of the class.
// senseParts(name, m): the module's drawn objects, { part: { obj, mat (the client's own material), attrs, props } }.
// senseState(name, m): per part its visibility, render order, transform, count, every attribute array, every uniform, the
//   material's props and the client material's state (type, blending, depth, side, offset).
// applySense(name, m, D), holdSense(name, m), hideSense(name, m), senseSums(name, m), senseCheck(name, m, D, pre).
// Nothing here names a place or a species; nothing is recorded: the state goes from the game page to the page, no further.

export const SENSES = ['scent', 'sniff', 'forage', 'quarry', 'sight', 'carrion'];
const ser = v => v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? +v : v.isColor ? [v.r, v.g, v.b] : v.toArray ? v.toArray() : undefined;
const set = (o, v) => { const c = o.value; if (c == null || typeof c === 'number' || typeof c === 'boolean') o.value = v; else if (c.isColor) c.setRGB(v[0], v[1], v[2]); else if (c.fromArray) c.fromArray(v); };
export const sum = (a, n = a.length) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
const src = p => p.obj.userData?.gpuSrcMaterial || p.mat;
const MAT = ['type', 'transparent', 'depthTest', 'depthWrite', 'blending', 'blendSrc', 'blendDst', 'blendSrcAlpha', 'blendDstAlpha', 'side', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'toneMapped'];

export function senseParts(name, m) {
  switch (name) {
    case 'scent': return { wisps: { obj: m.points, mat: m.mat, attrs: ['position', 'aCol', 'aSize'] } };
    case 'sniff': return { pulses: { obj: m.mesh, mat: m.mat, attrs: ['aPos', 'aCol', 'aSz'] }, ring: { obj: m.ring, mat: m.ringMat, attrs: ['position'], props: ['opacity', 'color'] } };
    case 'forage': return { halos: { obj: m.halos, mat: m.mat, attrs: ['iPos'] } };
    case 'quarry': return { ring: { obj: m.ring, mat: m.ring.userData?.gpuSrcMaterial || m.ring.material, attrs: [] } };
    case 'sight': return { marks: { obj: m.marks.points, mat: m.marks.points.userData?.gpuSrcMaterial || m.marks.points.material, attrs: ['position', 'aCol', 'aSize'] }, spikes: { obj: m.spikes, mat: m.spikeMat, attrs: ['aPos', 'aColor', 'aH'] } };
    case 'carrion': return { halos: { obj: m.halos, mat: m.haloMat, attrs: ['iPos', 'iGain'] }, bones: { obj: m.bones, mat: m.bonesMat, attrs: ['iPos', 'iRot'] } };
    default: throw new Error(`senses: no module ${name}`);
  }
}
// the count a part draws: an instanced geometry's instances, else its draw range (null: all of it)
const countOf = g => g.isInstancedBufferGeometry ? g.instanceCount : Number.isFinite(g.drawRange.count) ? g.drawRange.count : null;
const uniformsOf = p => { const u = {}; for (const [k, o] of Object.entries(src(p).uniforms || {})) { const v = ser(o.value); if (v !== undefined) u[k] = v; } return u; };
const propsOf = p => Object.fromEntries((p.props || []).map(k => [k, ser(src(p)[k])]));
export function senseState(name, m) {
  const out = {};
  for (const [k, p] of Object.entries(senseParts(name, m))) {
    const o = p.obj, g = o.geometry, attrs = {};
    for (const a of p.attrs) attrs[a] = Array.from(g.attributes[a].array);
    out[k] = { visible: o.visible, renderOrder: o.renderOrder, t: [o.position.toArray(), o.quaternion.toArray(), o.scale.toArray()], n: countOf(g), u: uniformsOf(p), props: propsOf(p), attrs };
  }
  return { parts: out, sums: senseSums(name, m) };
}
export function applySense(name, m, D) {
  for (const [k, p] of Object.entries(senseParts(name, m))) {
    const d = D.parts[k]; if (!d) continue;
    const o = p.obj, g = o.geometry, s = src(p);
    o.visible = d.visible; o.renderOrder = d.renderOrder;
    o.position.fromArray(d.t[0]); o.quaternion.fromArray(d.t[1]); o.scale.fromArray(d.t[2]); o.updateMatrix(); o.updateMatrixWorld(true);
    for (const [kk, v] of Object.entries(d.u)) if (s.uniforms?.[kk]) set(s.uniforms[kk], v);
    for (const [kk, v] of Object.entries(d.props || {})) { const c = s[kk]; if (c?.isColor) c.setRGB(v[0], v[1], v[2]); else s[kk] = v; }
    for (const [a, v] of Object.entries(d.attrs)) { const at = g.attributes[a]; at.array.set(v); at.clearUpdateRanges?.(); at.needsUpdate = true; }
    if (g.isInstancedBufferGeometry) g.instanceCount = d.n; else g.setDrawRange(0, d.n ?? Infinity);
  }
  holdSense(name, m);
}
// The hooks that would change a held frame, set aside (both sides do it): the wisps go dark at a draw more than a second
// after the last update (scent.js stale), and the marks take the render scale (sight.js); the value they leave is the dump's
export function holdSense(name, m) {
  const noop = () => {};
  if (name === 'scent') m.points.onBeforeRender = noop;
  if (name === 'sight') m.marks.points.onBeforeRender = noop;
}
export function hideSense(name, m) { for (const p of Object.values(senseParts(name, m))) p.obj.visible = false; }
export function senseSums(name, m) {
  const out = {};
  for (const [k, p] of Object.entries(senseParts(name, m))) {
    const o = p.obj, g = o.geometry, s = src(p), mat = Object.fromEntries(MAT.map(q => [q, s[q] ?? null]));
    out[k] = { visible: o.visible, renderOrder: o.renderOrder, n: countOf(g), t: [o.position.toArray(), o.quaternion.toArray(), o.scale.toArray()].flat().map(v => +v.toPrecision(7)),
      attrs: Object.fromEntries(p.attrs.map(a => [a, sum(g.attributes[a].array)])), u: uniformsOf(p), props: propsOf(p), mat };
  }
  return out;
}
const differ = (a, b) => { const j = JSON.stringify, d = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => j(a?.[k]) !== j(b?.[k])); return d.length ? d.map(k => [k, a?.[k], b?.[k]]) : 'same'; };
// the uniforms that differ from the dump's before the apply (which the page's own instance made otherwise)
export function senseUniformDiff(name, m, D) {
  const out = [];
  for (const [k, p] of Object.entries(senseParts(name, m))) { const now = uniformsOf(p), d = D.parts[k]?.u || {}; for (const q of Object.keys(d)) if (JSON.stringify(now[q]) !== JSON.stringify(d[q])) out.push(`${k}.${q}`); }
  return out.length ? out : 'same';
}
// what the page drew against the game: per part every sum, and the drawn count
export function senseCheck(name, m, D, pre = null) {
  const mine = senseSums(name, m), parts = {};
  for (const k of Object.keys({ ...mine, ...D.sums })) parts[k] = differ(mine[k], D.sums[k]);
  const drawn = Object.fromEntries(Object.entries(D.parts).map(([k, d]) => [k, d.visible ? d.n ?? 'all' : 0]));
  return { before: pre, parts, drawn };
}
