// Evaluated in the WebGL client (client/?gpu=1, the quick-wins harness's load.sh): the terrain-and-sky-only frame the
// WebGPU page is compared against, and the state it needs to draw the same frame.
// __p.prep(o): the frame loop held, the terrain and the sky dome moved into a scene of their own, the micro patch off, the
//   contact AO out of the ground, the sun shadows out or (prep({ shadows: true })) cast by the terrain alone, the clouds' drift and the wind frozen.
// __p.dump(): { camera, uniforms (every terrain.uniforms value but the textures), sky (the dome's own), exposure, date }
// __p.capture(): one frame by renderer.render onto the canvas, read back as a PNG data URL in the same task.
// __p.bench(opts): the GPU timer's clean protocol (gpuTimer.js bench) on that frame alone.
(() => {
  const P = window.__p = {};
  const we = () => window.__we;
  const ser = v => v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? +v : v.isTexture ? undefined
    : Array.isArray(v) ? v.map(ser) : v.isMatrix4 || v.isMatrix3 ? [...v.elements] : v.toArray ? v.toArray() : undefined;
  P.prep = async (o = {}) => {
    P.THREE ||= await import('https://unpkg.com/three@0.186.1/build/three.module.js');   // the client's own three (its import map's URL)
    const W = we();
    W.gpu.hold = true;
    // the micro patch off (the default), or on (o.micro: the WebGPU page's port, gpu/micro.js), as the page will be
    P.micro = !!o.micro; W.terrain.setMicro(P.micro);
    // the fine mesh rebuilt now, at once: built while the micro patch was on, its heights carry the patch's relief
    const F = W.terrain.fine; P.noFine = !!o.noFine; if (F && o.noFine) W.terrain.setFine(false); else if (F) { F.cur = null; F.job = null; W.terrain.update(W.camera.position.x, W.camera.position.z); }
    W.shadows = W.shadows || null;
    // a scene of the two alone (the client's scene keeps re-showing its own children)
    P.scene = new W.scene.constructor(); P.scene.add(W.terrain.group); P.scene.add(W.sky.sky);
    W.terrain.uniforms.contactAO.value = null;
    // the sun's shadows: out (the default), or on with the terrain as the only caster (o.shadows: the WebGPU page has
    // nothing else), every cascade rendered twice at the held state (cascade 0 is double buffered)
    P.shadows = !!o.shadows;
    if (P.shadows) {
      const S = window.__shadows, keep = p => p.userData.src?.parent === W.terrain.group;
      for (const p of [...S.scene.children]) if (!keep(p)) S.scene.remove(p);
      P.casters = S.scene.children.length;
      // test casters (o.towers): five boxes ahead of the camera, 30 m to 1.2 km out, tall enough to throw a shadow onto
      // the ground in every cascade; drawn into the shadow maps only. Their list goes into the state, so the WebGPU
      // page adds the same (__wg.applyState)
      P.towers = null;
      if (o.towers) {
        const c = W.camera, f = c.getWorldDirection(new W.camera.position.constructor()); f.y = 0; f.normalize();
        P.towers = [30, 80, 200, 500, 1200].map((d, i) => { const x = c.position.x + f.x * d + f.z * (i % 2 ? 12 : -12), z = c.position.z + f.z * d - f.x * (i % 2 ? 12 : -12); return [x, W.tile.heights.atXZ(x, z), z, 0.15 * d + 8, 0.04 * d + 2]; });
        towers(S, P.towers);
      }
    } else W.terrain.uniforms.csmStrength.value = 0;
    // the cloud shadow map baked whole at the held state (two maps: the swap lands), as the WebGPU page does; the
    // running bake is a quarter a frame with the clouds drifting between strips
    for (let i = 0; i < 8; i++) W.atmosphere.bakeClouds(W.renderer, W.camera);
    // contact AO (o.ao): the plants' discs out of the client's AO map and twelve test discs in, 6-60 m ahead of the
    // camera, 2-9 m across, the map re-rendered about the camera; the list and the map's centre go into the state, so
    // the WebGPU page draws the same discs about the same centre (__wg.applyState)
    P.ao = null;
    if (o.ao) {
      const S = window.__shadows, A = S.ao, THREE = P.THREE, mat = A.proxies[0]?.material;
      if (!mat) throw new Error('prep ao: the client has no AO proxies to borrow the disc material from');
      for (const p of [...A.scene.children]) A.scene.remove(p);
      const c = W.camera, f = c.getWorldDirection(new THREE.Vector3()); f.y = 0; f.normalize();
      const discs = [];
      for (let i = 0; i < 12; i++) { const d = 6 + i * 4.9, sx = (i % 3 - 1) * (3 + d * 0.25), x = c.position.x + f.x * d + f.z * sx, z = c.position.z + f.z * d - f.x * sx; discs.push([x, W.tile.heights.atXZ(x, z), z, 2 + (i * 7 % 8)]); }
      for (const [x, y, z, r] of discs) { const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2 * r, 2 * r), mat, 1); m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, y, z)); m.frustumCulled = false; m.matrixAutoUpdate = false; A.scene.add(m); }
      W.terrain.uniforms.contactAO.value = A.rt.texture;
      A.centre = null; A.version = 'prep'; S.updateAO(c);
      P.ao = { discs, centre: A.centre.toArray() };
    }
    if (P.shadows) { const S = window.__shadows; S.force = true; S.update(W.camera); S.update(W.camera); S.force = false; }
    return 'prepped' + (P.shadows ? ` with shadows, ${P.casters} terrain casters` : '') + (P.ao ? `, ${P.ao.discs.length} AO discs` : '');
  };
  // boxes [x, ground y, z, height, width] into a Shadows' caster scene, every cascade (the page's main.js does the same)
  const towers = (S, list) => {
    const THREE = P.THREE, mat = new THREE.MeshBasicMaterial({ colorWrite: false });
    for (const [x, y, z, h, w] of list) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat); m.position.set(x, y + h / 2 - 1, z); m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.layers.mask = 2 | 4 | 8; m.frustumCulled = false; S.scene.add(m); }
  };
  P.dump = async () => {
    const T = await import(new URL('src/terrain.js', location.href).href);
    const W = we(), c = W.camera, u = {};
    for (const [k, o] of Object.entries(W.terrain.uniforms)) { const v = ser(o.value); if (v !== undefined) u[k] = v; }
    const sky = {};
    for (const [k, o] of Object.entries(W.sky.sky.material.uniforms)) { const v = ser(o.value); if (v !== undefined) sky[k] = v; }
    return { camera: { p: c.position.toArray(), q: c.quaternion.toArray(), fov: c.fov, near: c.near, far: c.far, aspect: c.aspect },
      uniforms: u, sky, exposure: W.renderer.toneMappingExposure, size: [W.renderer.domElement.width, W.renderer.domElement.height],
      pr: W.renderer.getPixelRatio(), date: T.seasonState.date ? T.seasonState.date.toISOString() : null, noFine: !!P.noFine, shadows: !!P.shadows, towers: P.towers || null, ao: P.ao || null, micro: P.micro ? (W.terrain.micro?.cur ? { cx: W.terrain.micro.cur.cx, cn: W.terrain.micro.cur.cn, L: W.terrain.micro.L } : true) : false };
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
  // sh: 'c0' the shadows' own update each frame first (cascade 0 re-rendered), 'all' every cascade (as __wg.wall)
  P.wall = async ({ k = 16, rounds = 9, sh = null } = {}) => {
    const W = we(), gl = W.renderer.getContext(), main = () => { W.renderer.setRenderTarget(null); W.renderer.render(P.scene, W.camera); };
    const draw = sh ? () => { const S = window.__shadows; S.force = sh === 'all'; S.update(W.camera); S.force = false; main(); } : main;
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
