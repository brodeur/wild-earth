// shaderhash.js (evalf on the page, after __wgReady): window.__shaderHashes() hashes the WGSL (vertex and fragment) the page's
// renderer compiles for one object of every material in the scene (renderer.debug.getShaderAsync, treelife.sh's hash:
// h * 31 + char, from 7; uniform buffers' node ids replaced, they follow the load's order), grouped by the material's name: { name: [hashes, sorted] }, and a hash over all of them. Used to
// show that a change leaves the upright page's shaders as they were (docs/webgpu-port.md, "The checking mode").
window.__shaderHashes = async () => {
  const W = window.__wg, r = W.renderer, byMat = new Map();
  W.scene.traverse(o => {
    if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite) || !o.material || Array.isArray(o.material)) return;
    if (!byMat.has(o.material)) byMat.set(o.material, o);
  });
  const h = t => [...t].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7), out = {};
  // a uniform buffer's name carries a node id, which counts every node made before it (load order): not the program
  const norm = t => t.replace(/NodeBuffer_\d+/g, 'NodeBuffer_N');
  for (const [m, o] of byMat) {
    const k = m.name || m.type;
    let v;
    try { const c = await r.debug.getShaderAsync(W.scene, W.camera, o); v = h(norm(c.vertexShader + c.fragmentShader)); } catch (e) { v = 'error'; }
    (out[k] = out[k] || []).push(v);
  }
  const names = Object.keys(out).sort(), res = {};
  for (const k of names) res[k] = [...new Set(out[k])].sort();
  return JSON.stringify({ materials: byMat.size, names: names.length, all: h(JSON.stringify(res)), byName: res });
};
// window.__shaderText(name): the WGSL (vertex, then fragment) of the first object drawn with a material of that name, to diff
window.__shaderText = async name => {
  const W = window.__wg; let o = null;
  W.scene.traverse(x => { if (!o && x.material && !Array.isArray(x.material) && x.material.name === name) o = x; });
  if (!o) return 'none';
  const c = await W.renderer.debug.getShaderAsync(W.scene, W.camera, o);
  return c.vertexShader + '\n// ---- fragment\n' + c.fragmentShader;
};
