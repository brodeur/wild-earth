// The weather's rain and snow held from one state (docs/webgpu-port.md, "The weather"): imported by the game page
// (scratch/webgpu-port/state.js, prep({ weather })) and by client/webgpu.html (?weather=1, gpu/main.js), so both read,
// write and check a weather.js Precip the same way. No three import: the game page loads it as it is.
// forcePrecip(weather, kind, rate): rain or snow forced through the client's own control, Precip.update, with the day's
//   wind and light (the weather's fx with its rain or snow replaced; dt 0, so its clock stays where it was).
// precipState(precip): every uniform's value, the draw range's count, visibility, the seeds (Math.random's, per load).
// applyPrecip(precip, D), precipSums(precip), precipCheck(precip, D, pre).

const ser = v => v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? +v : v.toArray ? v.toArray() : undefined;
const set = (o, v) => { const c = o.value; if (c == null || typeof c === 'number' || typeof c === 'boolean') o.value = v; else if (c.isColor) c.setRGB(v[0], v[1], v[2]); else if (c.fromArray) c.fromArray(v); };
export const sum = (a, n = a.length) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
const srcMat = p => p.points.userData?.gpuSrcMaterial || p.points.material;

export function forcePrecip(weather, kind, rate = null) {
  const fx = { ...weather.fx };
  if (kind === 'snow') { fx.snow = rate ?? 1.0; fx.rain = 0; fx.drizzle = 0; }
  else if (kind === 'rain') { fx.rain = rate ?? 3.0; fx.snow = 0; fx.drizzle = 0; }
  else if (kind === 'none') { fx.rain = 0; fx.snow = 0; }
  weather.precip.update(0, fx);
  return { kind, rate: kind === 'snow' ? fx.snow : fx.rain, n: weather.precip.count };
}
export function precipState(p) {
  const u = {};
  for (const [k, o] of Object.entries(p.u)) { const v = ser(o.value); if (v !== undefined) u[k] = v; }
  const A = p.points.geometry.attributes.aSeed;
  return { u, n: p.points.geometry.drawRange.count, visible: p.points.visible, seed: Array.from(A.array), sums: precipSums(p) };
}
export function applyPrecip(p, D) {
  for (const [k, v] of Object.entries(D.u)) if (p.u[k]) set(p.u[k], v);
  const A = p.points.geometry.attributes.aSeed; A.array.set(D.seed); A.needsUpdate = true;
  p.points.geometry.setDrawRange(0, D.n); p.points.visible = D.visible; p.count = D.n;
}
export function precipSums(p) {
  const A = p.points.geometry.attributes.aSeed;
  return { count: A.count, n: p.points.geometry.drawRange.count, visible: p.points.visible, seed: sum(A.array), type: srcMat(p).type,
    transparent: srcMat(p).transparent, depthWrite: srcMat(p).depthWrite, renderOrder: p.points.renderOrder };
}
const differ = (a, b) => { const j = JSON.stringify, d = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => j(a?.[k]) !== j(b?.[k])); return d.length ? d.map(k => [k, a?.[k], b?.[k]]) : 'same'; };
// the uniforms that differ from the dump's (before the apply: which the page's own Precip made otherwise)
export function precipUniformDiff(p, D) { const now = precipState(p).u, d = Object.keys(D.u).filter(k => JSON.stringify(now[k]) !== JSON.stringify(D.u[k])); return d.length ? d : 'same'; }
export function precipCheck(p, D, pre = null) {
  return { before: pre, uniforms: precipUniformDiff(p, D), records: differ(precipSums(p), D.sums), drawn: `${D.visible ? D.n : 0} drops, ${D.u.uSnow ? 'snow' : 'rain'}` };
}
