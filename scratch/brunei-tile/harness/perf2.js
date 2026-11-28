// GPU time of one render (EXT_disjoint_timer_query_webgl2, a fence before each query) and the page's own frame interval, cobra lowered and reared
(async () => { const H = __h, we = __we, G = we.ground, o = window.__opt || {};
  const press = () => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', key: 'q', bubbles: true }));
  const gl = we.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), sn = G.sn, N = sn.nodes;
  const C = H.cam; C.aspect = we.camera.aspect; C.fov = 45; C.near = 0.02; C.far = 4000; C.updateProjectionMatrix(); C.up.set(0, 1, 0);
  C.position.set(N[0] + 2.2, N[1] + 0.7, N[2] + 1.2); C.lookAt(N[0] - 0.3, N[1] + 0.35, N[2] - 0.3); C.updateMatrixWorld();
  const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  const fence = () => new Promise(res => { const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); const poll = () => { const r = gl.clientWaitSync(s, 0, 0); if (r === gl.TIMEOUT_EXPIRED) setTimeout(poll, 1); else { gl.deleteSync(s); res(); } }; poll(); });
  const gpu = async () => { if (!ext) return null; await fence(); const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); we.renderer.render(we.scene, C); gl.endQuery(ext.TIME_ELAPSED_EXT); gl.flush();
    for (let i = 0; i < 400; i++) { await new Promise(r => setTimeout(r, 2)); if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { const ns = gl.getQueryParameter(q, gl.QUERY_RESULT); gl.deleteQuery(q); return gl.getParameter(ext.GPU_DISJOINT_EXT) ? null : ns / 1e6; } } gl.deleteQuery(q); return null; };
  const frames = async n => { const ts = []; let t = performance.now(); for (let i = 0; i < n; i++) { await H.raf(); const u = performance.now(); ts.push(u - t); t = u; } return med(ts); };
  const rounds = o.rounds || 5, res = { gpu_lowered: [], gpu_reared: [], frame_lowered: [], frame_reared: [] };
  for (let r = 0; r < rounds; r++) for (const want of [false, true]) {
    if (sn.hoodOn !== want) { press(); await H.wait(want ? 1600 : 1900); }
    const g = []; for (let i = 0; i < 8; i++) { const v = await gpu(); if (v !== null) g.push(v); }
    res[want ? 'gpu_reared' : 'gpu_lowered'].push(g.length ? +med(g).toFixed(2) : null);
    res[want ? 'frame_reared' : 'frame_lowered'].push(+(await frames(25)).toFixed(1));
  }
  if (sn.hoodOn) press();
  return JSON.stringify({ ext: !!ext, ...res, med: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, med(v.filter(x => x !== null))])) }); })()
