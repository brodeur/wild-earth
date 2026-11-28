// the player's snake laid out straight at window.__opt.at [x, z] heading yaw
(async () => { const H = __h, we = __we, G = we.ground, f = we.flight, o = window.__opt || {};
  const Sn = await import('/client/src/snake.js');
  f.yaw = o.yaw ?? 0.6; G.place(o.at[0], o.at[1]); Sn.enter(G, null); G.last.copy(f.pos); G.camSettled = false; await H.wait(o.settle || 3500);
  let n = 0; const t0 = performance.now(); while (performance.now() - t0 < 2000) { await H.raf(); n++; }
  return JSON.stringify({ pos: H.state().pos, fps: n / 2, foot: G.sq.footing(f.pos.x, f.pos.z, f.pos.y + 2) }); })()
