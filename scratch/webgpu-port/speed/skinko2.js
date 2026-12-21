// the skin path: its vertex stage with a constant fragment ('vertOnly') against the whole (speed lane)
(async () => {
  const T = await import('three/tsl'), { MeshBasicNodeMaterial } = await import('three/webgpu');
  const meshes = []; __wg.animals.group.traverse(o => { if (o.isMesh && /gpu animal (skin|planar)/.test(o.material.name)) meshes.push(o); });
  const orig = new Map(meshes.map(o => [o, o.material]));
  const vo = o => { const s = orig.get(o), m = new MeshBasicNodeMaterial(); m.setupPosition = s.setupPosition; m.side = s.side; m.vertexNode = s.vertexNode; m.outputNode = T.vec4(0.5, 0.4, 0.3, 1.0); return m; };
  const res = { n: meshes.length };
  res.base = await __xp.time('');
  for (const o of meshes) o.material = vo(o);
  res.vertOnly = await __xp.time('');
  for (const [o, m] of orig) o.material = m;
  res.back = await __xp.time('');
  return JSON.stringify(res);
})()
