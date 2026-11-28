// frame time with the player's cobra lowered and reared, from one fixed camera 2.5 m off: alternating rounds of K renders each (render + gl.finish)
(async () => { const H = __h, we = __we, G = we.ground, f = we.flight, o = window.__opt || {};
  const Sn = await import('/client/src/snake.js');
  f.yaw = 0.6; G.place(5436.2, -5214.2); Sn.enter(G, null); G.last.copy(f.pos); G.camSettled = false; await H.wait(3000);
  const press = () => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', key: 'q', bubbles: true }));
  const gl = we.renderer.getContext(), sn = G.sn, N = sn.nodes, L = sn.L;
  const C = H.cam; C.aspect = we.camera.aspect; C.fov = 45; C.near = 0.02; C.far = 4000; C.updateProjectionMatrix(); C.up.set(0, 1, 0);
  C.position.set(N[0] + 2.2, N[1] + 0.7, N[2] + 1.2); C.lookAt(N[0] - 0.3, N[1] + 0.35, N[2] - 0.3); C.updateMatrixWorld();
  const K = o.K || 30, rounds = o.rounds || 5, res = { lowered: [], reared: [] };
  const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  for (let r = 0; r < rounds; r++) for (const want of [false, true]) {
    if (sn.hoodOn !== want) { press(); await H.wait(want ? 1600 : 1900); }
    const ts = [];
    for (let i = 0; i < K; i++) { await H.raf(); const t0 = performance.now(); we.renderer.render(we.scene, C); gl.finish(); ts.push(performance.now() - t0); }
    res[want ? 'reared' : 'lowered'].push(+med(ts).toFixed(2));
  }
  if (sn.hoodOn) press();
  const info = we.renderer.info;
  return JSON.stringify({ medians_ms: res, lowered: med(res.lowered), reared: med(res.reared), calls: info.render.calls, tris: info.render.triangles, size: [we.renderer.domElement.width, we.renderer.domElement.height], errs: H.shaderErrors() }); })()
