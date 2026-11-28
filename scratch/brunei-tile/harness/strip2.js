// the reared head filmed from a fixed point beside it (so the rise reads): window.__opt = { view: 'side'|'front'|'cam', dur, every, cols, keys, hold, d (distance, of the length) }
(async () => { const H = __h, we = __we, G = we.ground, f = we.flight, o = window.__opt || {};
  const press = code => { dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })), 60); };
  const keys = (o.keys || []).map(k => ({ t: k[0], code: k[1], done: false })), hold = o.hold || [];
  const sn = G.sn, L = sn.L, N = sn.nodes, d = (o.d || 0.45) * L;
  const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), rx = -fz, rz = fx;
  // the point where the body leaves the ground when reared, and the middle of the raised column over it
  const bx = N[0] - fx * 0.26 * L, bz = N[2] - fz * 0.26 * L, by = N[1], ty = by + 0.13 * L;
  const follow = o.follow ? () => [sn.nodes[0] - fx * 0.26 * L - bx, sn.nodes[2] - fz * 0.26 * L - bz] : () => [0, 0];
  const view = o.view === 'cam' ? null : c => { const [ox, oz] = follow(); const s = o.view === 'front' ? [fx, fz] : o.view === 'back' ? [-fx * 0.85 + rx * 0.5, -fz * 0.85 + rz * 0.5] : o.view === 'quarter' ? [fx * 0.7 + rx * 0.7, fz * 0.7 + rz * 0.7] : [rx, rz];
    c.position.set(bx + ox + s[0] * d + fx * 0.1 * L, by + (o.up ?? 0.12) * L, bz + oz + s[1] * d + fz * 0.1 * L); c.lookAt(bx + ox + fx * 0.1 * L, ty, bz + oz + fz * 0.1 * L); };
  H.fov = o.fov || 45; H.clear();
  const lab = () => `${document.getElementById('gcWhere')?.lastChild?.textContent || ''} d=${(G.sn?.hoodK || 0).toFixed(2)}`;
  const log = [];
  const n = await H.montage({ every: o.every || 0.4, dur: o.dur || 6, cols: o.cols || 5, w: o.w || 420, label: lab, at: view, title: o.title || '',
    each: t => { for (const k of keys) if (!k.done && t >= k.t) { k.done = true; press(k.code); }
      for (const [t0, t1, code] of hold) { if (t >= t0 && t < t1) H.down(code); else H.up(code); }
      if (!log.length || t - log[log.length - 1][0] > 0.45) log.push([+t.toFixed(1), +(G.sn?.hoodK || 0).toFixed(2), +(G.sn?.rear?.y || 0).toFixed(2), +(G.sn?.face || 0).toFixed(2), +G.v.toFixed(2)]); } });
  H.clear(); H.fov = 40; return JSON.stringify({ n, log, st: H.state(), errs: H.shaderErrors() }); })()
