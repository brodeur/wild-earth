;(() => { const H = window.__h, we = () => window.__we;
  // the impostors' sway priced: the main pass with it and with swayPx 0 (no lean), and with the far set alone
  H.swayCost = async (p, q, ws = 1.58, o = { k: 4, rounds: 14 }) => {
    const W = we(), r = W.renderer, g = W.gpu, wind = (await import('/client/src/wind.js')).windUniforms, far = W.far;
    g.hold = true; await H.wait(80); H.setCam(p, q); const was = wind.windStrength.value; wind.windStrength.value = ws;
    const obr = far.sectors.map(m => m.onBeforeRender), off = () => { far.uniforms.swayPx.value = 0; };
    const draw = () => W.spirit.render(r, W.scene, W.camera);
    const withOff = f => () => { far.sectors.forEach(m => { m.onBeforeRender = off; }); f(); far.sectors.forEach((m, i) => { m.onBeforeRender = obr[i]; }); };
    const farOnly = f => () => { const vis = new Map(); W.scene.children.forEach(c => { vis.set(c, c.visible); c.visible = c === far.group; }); f(); vis.forEach((v, c) => { c.visible = v; }); };
    const res = await g.bench({ on: draw, off: withOff(draw), farOn: farOnly(draw), farOff: farOnly(withOff(draw)) }, o);
    wind.windStrength.value = was; g.hold = false;
    return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, [v.ms, v.iqr, v.calls, v.tris]])); };
  return 'swayCost ok'; })()
