// bake_sum.js: the far tier's atlas bake (impostorBake.js), checksummed. On the WebGL client (__we) the client's own far
// bakeList baked again on its renderer; on the WebGPU page (__wg) the client's Impostors built on the page's tile with no
// renderer (the bake opens a WebGL context of its own). Equal sums: the page can use the client's bake as it is.
(async () => {
  const sum = a => { let s = 0; for (let i = 0; i < a.length; i++) s = (s + a[i] * (1 + (i % 97))) % 1e15; return s; };
  const pack = (b, list) => ({ list: list.map(t => `${t.id}:${t.seed}`).join(','), size: b.size, grid: b.grid,
    albedo: b.albedo.mipmaps.map(m => sum(m.data)), normal: b.normal.mipmaps.map(m => sum(m.data)),
    frames: sum(b.frames.flatMap(f => [f.W, f.H, f.y0, f.capY, f.thin])), extents: sum(b.extents.flat()) });
  const t0 = performance.now();
  if (window.__we) {
    const { bakeImpostors } = await import('/client/src/impostorBake.js');
    const list = __we.far.bakeList, b = bakeImpostors(list, __we.renderer);
    return JSON.stringify({ r: 'client', ms: Math.round(performance.now() - t0), ...pack(b, list) });
  }
  const { Impostors } = await import('/client/src/impostors.js'), { runSliced } = await import('/client/src/slice.js'), THREE = await import('three');
  const far = new Impostors(__wg.tile, new THREE.Scene()); await runSliced(far.build(null), 'far');
  window.__far = far;
  return JSON.stringify({ r: __wg.backend, ms: Math.round(performance.now() - t0), ...pack(far.bake, far.bakeList) });
})()
