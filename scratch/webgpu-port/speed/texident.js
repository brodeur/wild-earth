// every texture the held scene's materials reach (the client's own materials' maps and uniforms, the node materials'
// sources): any whose uv transform is not the identity (speed lane: the port samples without it)
(() => {
  const seen = new Set(), bad = [];
  const look = t => { if (!t?.isTexture || seen.has(t)) return; seen.add(t); t.updateMatrix?.(); const e = t.matrix.elements, id = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    if (e.some((v, i) => Math.abs(v - id[i]) > 1e-9)) bad.push([t.name || t.constructor.name, Array.from(e).map(v => +v.toFixed(4))]); };
  const mat = m => { if (!m) return; for (const v of Object.values(m)) look(v); if (m.uniforms) for (const u of Object.values(m.uniforms)) { look(u?.value); if (Array.isArray(u?.value)) u.value.forEach(look); }
    if (m.userData?.gpuSrcMaterial) mat(m.userData.gpuSrcMaterial); if (m.userData?.gpuSrc?.mat) mat(m.userData.gpuSrc.mat); if (m.userData?.gpuSrc?.map) look(m.userData.gpuSrc.map); };
  const scenes = [__xp.side === 'page' ? __wg.scene : __p.scene]; if (window.__wg?.shadows) scenes.push(__wg.shadows.scene);
  for (const S of scenes) S.traverse(o => { for (const m of [o.material].flat()) mat(m); mat(o.userData?.gpuSrcMaterial); });
  const A = window.__wg ? null : null;
  return JSON.stringify({ textures: seen.size, nonIdentity: bad });
})()
