// The skin path's cost taken apart on the test page (speed lane): the held frame's wall time with the skin meshes'
// materials swapped for twins that skip parts of the work: 'flat' (no skinning: the rest pose through the instance
// matrix, the lit fragment kept), 'unlit' (the skinned body, a constant colour), both; then put back
(async () => {
  const T = await import('three/tsl'), { MeshBasicNodeMaterial } = await import('three/webgpu');
  const A = await import(new URL('src/gpu/animals.js', location.href).href), V = await import(new URL('src/gpu/vegetation.js', location.href).href);
  const meshes = []; __wg.animals.group.traverse(o => { if (o.isMesh && /gpu animal (skin|planar)/.test(o.material.name)) meshes.push(o); });
  const orig = new Map(meshes.map(o => [o, o.material]));
  const flat = o => { const m = new MeshBasicNodeMaterial(); m.setupPosition = () => T.positionLocal; m.side = o.material.side;
    m.vertexNode = T.Fn(() => { const I = V.instanceColumns(o.instanceMatrix); return T.cameraProjectionMatrix.mul(T.cameraViewMatrix).mul(A.worldOf(I, T.attribute('position', 'vec3'))); })();
    m.colorNode = T.vec4(0.5, 0.4, 0.3, 1.0); return m; };
  const res = {};
  res.base = await __xp.time('');
  for (const o of meshes) o.material = flat(o);
  res.flatAll = await __xp.time('');
  for (const [o, m] of orig) o.material = m;
  res.back = await __xp.time('');
  return JSON.stringify(res);
})()
