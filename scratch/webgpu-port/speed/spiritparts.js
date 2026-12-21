// The spirit's frame taken apart (speed lane), on the game or the test page after xp.js: SpiritLook.render's steps
// (spirit.js) done by hand: the world, the post pass (the copy and the quad), the layer-1 redraw; each combination's
// wall time (k=16 to the queue idle, medians of 9 rounds)
(() => {
  const side = __xp.side, W = side === 'page' ? __wg : __we, R = W.renderer, S = W.spirit, V = S.view;
  const scene = side === 'page' ? __wg.scene : __p.scene, camera = W.camera, sp = side === 'page' ? __wg.spiritPort : null;
  const dev = R.backend?.device, gl = dev ? null : R.getContext();
  const idle = __xp.idle;
  const step = (post, l1, world = true) => () => {
    if (sp) sp.on = false;
    R.setRenderTarget(null);
    if (world) R.render(scene, camera);
    const ac = R.autoClear; R.autoClear = false;
    if (post) { const P = V.post; if (!sp) R.copyFramebufferToTexture(P.tex); R.render(P.scene, P.cam); }
    if (l1) { const mask = camera.layers.mask; camera.layers.set(1); R.render(scene, camera); camera.layers.mask = mask; }
    R.autoClear = ac;
    if (sp) sp.on = true;
  };
  const wall = async f => { f(); f(); await idle(); const out = [];
    for (let r = 0; r < 9; r++) { await idle(); const t0 = performance.now(); for (let i = 0; i < 16; i++) f(); await idle(); out.push((performance.now() - t0) / 16); }
    out.sort((a, b) => a - b); return out[4].toFixed(2) + ' (' + out[0].toFixed(2) + '-' + out[8].toFixed(2) + ')'; };
  const layer1 = () => { const n = {}; scene.traverse(o => { if ((o.isMesh || o.isPoints) && o.visible && o.layers.test({ mask: 2 })) { const k = o.name.replace(/ lod\d.*| mesh.*/, ''); n[k] = (n[k] || 0) + 1; } }); return n; };
  return (async () => {
    const r = { k: S.view.k };
    if (sp) { sp.sync(); }
    r.full = await wall(side === 'page' ? () => R.render(scene, camera) : () => { R.setRenderTarget(null); S.render(R, scene, camera); });
    r.world = await wall(step(false, false));
    r.worldPost = await wall(step(true, false));
    r.worldL1 = await wall(step(false, true));
    r.all = await wall(step(true, true));
    r.l1alone = await wall(step(false, true, false));
    r.postAlone = await wall(step(true, false, false));
    r.layer1 = layer1();
    return JSON.stringify(r);
  })();
})()
