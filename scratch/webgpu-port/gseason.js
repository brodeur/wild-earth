(() => {
  const W = window.__we || window.__wg, G = W.grass, T = W.terrain.uniforms, out = {};
  const ser = v => v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? v : ArrayBuffer.isView(v) ? Array.from(v) : Array.isArray(v) ? v.map(ser) : v.isTexture ? undefined : v.toArray ? v.toArray() : undefined;
  for (const [k, o] of Object.entries(G.uniforms)) { if (k in T) continue; const v = ser(o.value); if (v !== undefined) out[k] = v; }
  out._season = G.season; out._fh = W.grass.shrubs.uniforms.fhCol ? ser(W.grass.shrubs.uniforms.fhCol.value) : null;
  return JSON.stringify(out);
})()
