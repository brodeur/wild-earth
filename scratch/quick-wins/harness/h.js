(() => {
  const H = window.__h = window.__h || {};
  const we = () => window.__we;
  H.wait = ms => new Promise(r => setTimeout(r, ms));
  H.air = (x, z, agl = 150, yaw = 0) => { const f = we().flight; f.reset(x, z, agl); f.yaw = yaw; f.pitch = 0; f.hover = true; f.speed = 0; return 'air'; };
  H.cam = () => { const c = we().camera; return { p: c.position.toArray().map(v => +v.toFixed(2)), q: c.quaternion.toArray().map(v => +v.toFixed(5)) }; };
  H.bench = async (o = {}) => { const g = we().gpu; g.hold = true; await H.wait(50); const r = await we().benchFrame(o); return r; };
  H.release = () => { we().gpu.hold = false; return 'released'; };
  // a set of benches at render scales, same frozen pose
  H.scales = async (list = [1, 0.85, 0.75, 0.67], o = {}) => { const rs = we().rscale, out = {}; const was = rs.scale; we().gpu.hold = true;
    for (const s of list) { rs.setScale(s); out[s] = await we().benchFrame(o); } rs.setScale(was); return out; };
  return 'h ok';
})()
;(() => { const H = window.__h, we = () => window.__we;
  // the ground body at (x, z) facing yaw, held there (the herd pilot let go)
  H.eye = (x, z, yaw) => { const W = we(), g = W.ground; if (g.herd) { W.animals.pilot(g.herd.g, null); g.herd = null; } g.place(x, z); W.flight.yaw = yaw; return 'eye'; };
  H.state = () => { const f = we().flight; return { pos: [f.pos.x, f.pos.y, f.pos.z].map(v => +v.toFixed(1)), yaw: +f.yaw.toFixed(3), cam: H.cam(), forbs: we().forbs.last ? [we().forbs.last.x, we().forbs.last.z].map(Math.round) : null }; };
  return 'h2 ok'; })()
;(() => { const H = window.__h, we = () => window.__we;
  H.setCam = (p, q) => { const c = we().camera; c.position.fromArray(p); c.quaternion.fromArray(q); c.updateMatrixWorld(true); return 'cam'; };
  // freeze at a camera pose and bench the frame's passes at the given scales and upscalers
  H.run = async (p, q, scales = [1, 0.85, 0.75, 0.67], o = { k: 6, rounds: 10 }) => { const W = we(), rs = W.rscale, g = W.gpu; g.hold = true; await H.wait(100); H.setCam(p, q);
    const out = {}, was = rs.scale; for (const s of scales) { rs.setScale(s); H.setCam(p, q); const r = await W.benchFrame(o); out[s] = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.ms])); out[s].calls = r.main.calls; out[s].tris = r.main.tris; }
    rs.setScale(was); return out; };
  return 'h3 ok'; })()
;(() => { const H = window.__h, we = () => window.__we;
  // frames at several scales and upscalers, interleaved in the same rounds: { name: [scale, upscale, sharpen] }
  H.ab = async (p, q, variants, o = { k: 4, rounds: 12 }) => { const W = we(), rs = W.rscale, g = W.gpu, sh = W.__shadowsOff; g.hold = true; await H.wait(100); H.setCam(p, q);
    const was = [rs.scale, rs.upscale, rs.sharpen], passes = {}; rs.pool ||= new Map();
    for (const [name, [s, u, sp]] of Object.entries(variants)) passes[name] = () => { rs.scale = rs.target = s; rs.upscale = u || 'easu'; rs.sharpen = sp === undefined ? 0.25 : sp; rs.begin(); W.spirit.render(W.renderer, W.scene, W.camera); W.dig.xray(W.renderer); rs.endScene(); rs.present(); };
    const r = await g.bench(passes, o); [rs.scale, rs.upscale, rs.sharpen] = was; rs.target = was[0];
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, [v.ms, v.iqr]])); };
  return 'h4 ok'; })()
