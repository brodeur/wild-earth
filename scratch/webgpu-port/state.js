// Evaluated in the WebGL client (client/?gpu=1, the quick-wins harness's load.sh): the terrain-and-sky-only frame the
// WebGPU page is compared against, and the state it needs to draw the same frame.
// __p.prep(): the frame loop held, the terrain and the sky dome moved into a scene of their own, the micro patch off, the sun
//   shadows and the contact AO out of the ground (both not ported yet), the clouds' drift and the wind frozen.
// __p.dump(): { camera, uniforms (every terrain.uniforms value but the textures), sky (the dome's own), exposure, date }
// __p.capture(): one frame by renderer.render onto the canvas, read back as a PNG data URL in the same task.
// __p.bench(opts): the GPU timer's clean protocol (gpuTimer.js bench) on that frame alone.
(() => {
  const P = window.__p = {};
  const we = () => window.__we;
  const ser = v => v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? +v : v.isTexture ? undefined
    : Array.isArray(v) ? v.map(ser) : v.isMatrix4 || v.isMatrix3 ? [...v.elements] : v.toArray ? v.toArray() : undefined;
  P.prep = (o = {}) => {
    const W = we();
    W.gpu.hold = true;
    W.terrain.setMicro(false);
    // the fine mesh rebuilt now, at once: built while the micro patch was on, its heights carry the patch's relief
    const F = W.terrain.fine; P.noFine = !!o.noFine; if (F && o.noFine) W.terrain.setFine(false); else if (F) { F.cur = null; F.job = null; W.terrain.update(W.camera.position.x, W.camera.position.z); }
    W.shadows = W.shadows || null;
    // a scene of the two alone (the client's scene keeps re-showing its own children)
    P.scene = new W.scene.constructor(); P.scene.add(W.terrain.group); P.scene.add(W.sky.sky);
    W.terrain.uniforms.csmStrength.value = 0;
    W.terrain.uniforms.contactAO.value = null;
    // the cloud shadow map baked whole at the held state (two maps: the swap lands), as the WebGPU page does; the
    // running bake is a quarter a frame with the clouds drifting between strips
    for (let i = 0; i < 8; i++) W.atmosphere.bakeClouds(W.renderer, W.camera);
    return 'prepped';
  };
  P.dump = async () => {
    const T = await import(new URL('src/terrain.js', location.href).href);
    const W = we(), c = W.camera, u = {};
    for (const [k, o] of Object.entries(W.terrain.uniforms)) { const v = ser(o.value); if (v !== undefined) u[k] = v; }
    const sky = {};
    for (const [k, o] of Object.entries(W.sky.sky.material.uniforms)) { const v = ser(o.value); if (v !== undefined) sky[k] = v; }
    return { camera: { p: c.position.toArray(), q: c.quaternion.toArray(), fov: c.fov, near: c.near, far: c.far, aspect: c.aspect },
      uniforms: u, sky, exposure: W.renderer.toneMappingExposure, size: [W.renderer.domElement.width, W.renderer.domElement.height],
      pr: W.renderer.getPixelRatio(), date: T.seasonState.date ? T.seasonState.date.toISOString() : null, noFine: !!P.noFine };
  };
  P.capture = () => { const W = we(); W.renderer.setRenderTarget(null); W.renderer.render(P.scene, W.camera); return W.renderer.domElement.toDataURL('image/png'); };
  P.bench = (o = { k: 8, rounds: 15 }) => we().gpu.bench({ frame: () => { const W = we(); W.renderer.setRenderTarget(null); W.renderer.render(P.scene, W.camera); } }, o);
  P.info = () => { const W = we(), i = W.renderer.info; i.reset(); W.renderer.render(P.scene, W.camera); return { calls: i.render.calls, tris: i.render.triangles }; };
  // another WebGL client (unchanged.sh: the client before and after a shared-module change) set to a dumped state
  P.apply = s => {
    const W = we(), c = W.camera;
    const set = (o, v) => { const cur = o.value; if (cur == null || typeof cur === 'number' || typeof cur === 'boolean') o.value = v; else if (Array.isArray(cur)) cur.forEach((e, i) => { if (e?.fromArray) e.fromArray(v[i]); else cur[i] = v[i]; }); else if (cur.isColor) cur.setRGB(v[0], v[1], v[2]); else if (cur.fromArray) cur.fromArray(v); };
    c.position.fromArray(s.camera.p); c.quaternion.fromArray(s.camera.q); c.fov = s.camera.fov; c.near = s.camera.near; c.far = s.camera.far; c.aspect = s.camera.aspect; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    if (s.date) W.terrain.setDate(new Date(s.date));
    const F = W.terrain.fine; if (F) { F.cur = null; F.job = null; W.terrain.update(c.position.x, c.position.z); }
    for (const [k, v] of Object.entries(s.uniforms)) { const o = W.terrain.uniforms[k]; if (o && !o.value?.isTexture) set(o, v); }
    for (const [k, v] of Object.entries(s.sky)) { const o = W.sky.sky.material.uniforms[k]; if (o) set(o, v); }
    W.renderer.toneMappingExposure = s.exposure;
    for (let i = 0; i < 8; i++) W.atmosphere.bakeClouds(W.renderer, c);
    return 'applied';
  };
  // the same wall-time cross-check as the WebGPU page's __wg.wall
  P.wall = async ({ k = 16, rounds = 9 } = {}) => {
    const W = we(), gl = W.renderer.getContext(), draw = () => { W.renderer.setRenderTarget(null); W.renderer.render(P.scene, W.camera); };
    const idle = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (;;) { const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break; await new Promise(q => setTimeout(q, 0)); } gl.deleteSync(f); };
    draw(); await idle(); const out = [];
    for (let r = 0; r < rounds; r++) { await idle(); const t0 = performance.now(); for (let i = 0; i < k; i++) draw(); await idle(); out.push((performance.now() - t0) / k); }
    out.sort((a, b) => a - b); return { ms: +out[out.length >> 1].toFixed(2), min: +out[0].toFixed(2), max: +out[out.length - 1].toFixed(2) };
  };
  // the CPU side of the frame: K frames submitted back to back, the queue idle before (the WebGPU page's __wg.cpu)
  P.cpu = async ({ k = 16, rounds = 9 } = {}) => {
    const W = we(), gl = W.renderer.getContext(), draw = () => { W.renderer.setRenderTarget(null); W.renderer.render(P.scene, W.camera); };
    const idle = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (;;) { const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break; await new Promise(q => setTimeout(q, 0)); } gl.deleteSync(f); };
    draw(); await idle(); const out = [];
    for (let r = 0; r < rounds; r++) { await idle(); const t0 = performance.now(); for (let i = 0; i < k; i++) draw(); out.push((performance.now() - t0) / k); }
    out.sort((a, b) => a - b); return { ms: +out[out.length >> 1].toFixed(3), min: +out[0].toFixed(3) };
  };
  return 'state ok';
})()
