// an AI king cobra's display provoked: the player's snake crawls at it from window.__opt.from m; filmed from beside the AI snake
(async () => { const H = __h, we = __we, A = we.animals, G = we.ground, f = we.flight, o = window.__opt || {}, code = 'ophiophagus_hannah';
  const Sn = await import('/client/src/snake.js');
  const at = o.at || [5436.2, -5214.2];
  let other = H.of(code).filter(a => a.id !== we.spirit.body?.id && Math.hypot(a.x - at[0], a.z - at[1]) < 40)[0];
  if (!other) { A.summon(code, 6, { x: at[0] + 3, z: at[1] + 3 }); await H.wait(2500); other = H.of(code).filter(a => a.id !== we.spirit.body?.id).sort((p, q) => Math.hypot(p.x - at[0], p.z - at[1]) - Math.hypot(q.x - at[0], q.z - at[1]))[0]; }
  if (!other) return JSON.stringify({ err: 'no second cobra' });
  // the AI snake put down at the spot, lying still; the player from `from` m away, heading at it
  other.x = other.hx = at[0]; other.z = other.hz = at[1]; other.cx = at[0] + 12; other.cz = at[1] + 9; other.state = 170; other.t = 60; other.coil = 0; other.yaw = o.aiYaw ?? 2.2; other.dispAgain = 0;
  const from = o.from || 11, ang = o.ang ?? 0.3, px = at[0] + Math.sin(ang) * from, pz = at[1] + Math.cos(ang) * from;
  f.yaw = Math.atan2(-(at[0] - px), -(at[1] - pz)); G.place(px, pz); Sn.enter(G, null); G.last.copy(f.pos); G.camSettled = false; await H.wait(2500);
  const L = A.rpLen(other) * other.size, y = A.heights.atXZ(at[0], at[1]);
  const sx = Math.cos(ang), sz = -Math.sin(ang), d = o.d || 2.6;   // the camera: beside the line between them
  const view = o.view === 'cam' ? null : H.at(at[0] + sx * d + Math.sin(ang) * 1.2, y + 0.55, at[1] + sz * d + Math.cos(ang) * 1.2, at[0] + Math.sin(ang) * 0.9, y + 0.4, at[1] + Math.cos(ang) * 0.9);
  H.fov = o.fov || 50; H.clear(); H.down('KeyW'); if (o.dash) H.down('ShiftLeft');
  const log = []; const dist = () => Math.hypot(other.x - G.sn.nodes[0], other.z - G.sn.nodes[2]);
  const lab = () => `AI state ${other.state} target ${(other.hoodT || 0).toFixed(1)} drawn ${(other.hk || 0).toFixed(2)} player ${dist().toFixed(1)} m`;
  const n = await H.montage({ every: o.every || 1.0, dur: o.dur || 24, cols: o.cols || 6, w: 400, label: lab, at: view, title: o.title || '',
    each: t => { if (o.stopAt && dist() < o.stopAt) { H.up('KeyW'); H.up('ShiftLeft'); } if (o.closeAt && t > o.closeAt && !o._close) { o._close = true; H.clear(); G.place(at[0] + Math.sin(ang) * o.closeTo, at[1] + Math.cos(ang) * o.closeTo); Sn.enter(G, null); G.last.copy(f.pos); } if (o.awayAt && t > o.awayAt && !o._gone) { o._gone = true; H.clear(); G.place(at[0] + 45, at[1] + 30); Sn.enter(G, null); G.last.copy(f.pos); }
      if (!log.length || t - log[log.length - 1][0] > 0.5) log.push([+t.toFixed(1), other.state, +(other.hoodT || 0).toFixed(1), +(other.hk || 0).toFixed(2), +dist().toFixed(1), +(other.flick || 0).toFixed(2), +(other.vis ?? 1).toFixed(1)]); } });
  H.clear(); H.fov = 40; return JSON.stringify({ n, L, log, errs: H.shaderErrors() }); })()
