// every distinct material drawn in the held frame: how many texture fetches in its WGSL go through a uv matrix uniform
// (three's TextureNode with updateMatrix: a mat3 uniform times vec3(uv, 1) per fetch) (speed lane)
(async () => {
  const R = __wg.renderer, seen = new Map();
  __wg.scene.traverse(o => { if ((o.isMesh || o.isPoints) && o.material?.isNodeMaterial && !seen.has(o.material)) { let v = true; for (let p = o; p; p = p.parent) if (!p.visible) v = false; if (v) seen.set(o.material, o); } });
  const out = [];
  for (const [m, o] of seen) {
    try { const s = await R.debug.getShaderAsync(__wg.scene, __wg.camera, o);
      const re = /(object|render)\.nodeUniform\d+ \* vec3<f32>\(/g, vs = (s.vertexShader.match(re) || []).length, fs = (s.fragmentShader.match(re) || []).length;
      if (vs || fs) out.push([m.name, vs, fs]);
    } catch (e) { out.push([m.name, 'err ' + String(e).slice(0, 80)]); }
  }
  return JSON.stringify({ materials: seen.size, withUvMatrix: out });
})()
