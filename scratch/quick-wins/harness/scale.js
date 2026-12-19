(() => { const H = window.__h, we = () => window.__we;
  H.scales = async (p, q, scales = [1, 0.85, 0.75, 0.67], o = { k: 4, rounds: 12 }) => { const W = we(), rs = W.rscale, g = W.gpu; g.hold = true; await H.wait(100);
    const out = {}, was = rs.scale; for (const s of scales) { rs.setScale(s); rs.apply(true); H.setCam(p, q); const r = await W.benchFrame(o); out[s] = { main: +r.main.ms.toFixed(2), shadows: +r.shadows.ms.toFixed(2), calls: r.main.calls, tris: r.main.tris, buf: W.renderer.domElement.width + 'x' + W.renderer.domElement.height }; }
    rs.setScale(was); rs.apply(true); g.hold = false; return out; };
  return 'scale.js';
})()
;(() => { const H = window.__h, we = () => window.__we;
  // one frozen frame at a scale: the loop held (wind, time and the camera stand still), the shadows and the world drawn once
  H.frozen = async (p, q, s) => { const W = we(), rs = W.rscale, g = W.gpu; g.hold = true; await H.wait(100); rs.setScale(s); rs.apply(true); H.setCam(p, q); W.weather.update(0, W.weather.hour ?? 10); await W.benchFrame({ k: 1, rounds: 2, settle: true }); await H.wait(300); return W.renderer.domElement.width; };
  return 'frozen';
})()
