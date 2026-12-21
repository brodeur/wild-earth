// The speed lane's experiments (docs/webgpu-port.md, "The speed lane"): evaluated after count.js on the game (after
// state.js, whole_gl.js and a prep) or on the test page (after applyState and whole_wg.js), or on the entry page (after
// game.sh compare's prep, apply and capture). The held frame's wall time with parts of the scene left out, by the same
// object names on every side (the client's own Vegetation, Impostors, ShrubField, Animals), and the frame's GPU commands.
//   __xp.parts(): the part names and how many objects each hides; __xp.time(names, opts) the held frame's wall time
//   (k=16 frames to the queue idle, medians of rounds; opts.k, opts.rounds) with those parts hidden; __xp.count(names) one
//   frame's commands with them hidden; __xp.suite(list) each entry timed and counted in turn, the full frame between.
(() => {
  const side = window.__wg ? 'page' : window.__weGpuState?.ports ? 'entry' : 'game';
  const W = side === 'page' ? window.__wg : window.__we, P = window.__p;
  const R = W.renderer, dev = R.backend?.device, gl = dev ? null : R.getContext();
  const scene = side === 'page' ? W.scene : P.scene, camera = W.camera;
  const veg = W.veg, far = W.far, animals = W.animals, shrubs = side === 'page' ? W.shrubs : (P.shrubs || W.grass?.shrubs);
  let kindOf = null;
  const ready = import(new URL('src/gpu/animalSums.js', location.href).href).then(m => { kindOf = m.animalKind; });
  // one held frame as each side's harness draws it (the spirit's view from the air)
  const frame = side === 'page' ? () => R.render(scene, camera)
    : side === 'entry' ? () => { window.__weGpuState.dirty = true; R.setRenderTarget(null); if (P.spirit) W.spirit.render(R, scene, camera); else R.render(scene, camera); }
    : () => { R.setRenderTarget(null); if (P.spirit) W.spirit.render(R, scene, camera); else R.render(scene, camera); };
  const idle = async () => { if (dev) return dev.queue.onSubmittedWorkDone(); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (;;) { const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break; await new Promise(q => setTimeout(q, 0)); } gl.deleteSync(f); };
  const ids = () => Object.keys(veg?.meshes || {});
  const tier = t => ids().flatMap(id => veg.meshes[id].flatMap(e => Object.values(e[t] || {}).filter(o => o?.isObject3D)));
  const animalMeshes = k => { const out = []; animals?.group.traverse(o => { if ((o.isMesh || o.isPoints) && kindOf(o) === k) out.push(o); }); return out; };
  // a part: objects to hide, or { mats } materials to set invisible (a mesh whose children must stay)
  const PARTS = {
    trees: () => [veg?.group, far?.group].filter(Boolean),
    near: () => tier('near'), mid: () => tier('mid'), close: () => tier('close'),
    nearTrunk: () => ids().flatMap(id => veg.meshes[id].map(e => e.near.trunk)), nearCanopy: () => ids().flatMap(id => veg.meshes[id].map(e => e.near.canopy)),
    midTrunk: () => ids().flatMap(id => veg.meshes[id].map(e => e.mid.trunk)), midCanopy: () => ids().flatMap(id => veg.meshes[id].map(e => e.mid.canopy)),
    far: () => [far?.group].filter(Boolean),
    shrubs: () => [shrubs?.mesh, shrubs?.twigs?.group].filter(Boolean),
    shrubFar: () => ({ mats: [shrubs?.mesh?.material].filter(Boolean) }), shrubNear: () => [shrubs?.nearMesh].filter(Boolean), twigs: () => [shrubs?.twigs?.group].filter(Boolean),
    animals: () => [animals?.group].filter(Boolean),
    skin: () => animalMeshes('skin'), planar: () => animalMeshes('planar'), rig: () => animalMeshes('rig'), part: () => animalMeshes('part'),
    planarPart: () => animalMeshes('planarPart'), hero: () => animalMeshes('hero'), reptile: () => animalMeshes('reptile'), snake: () => animalMeshes('snake'),
    animalOther: () => animalMeshes('other'),
  };
  const hide = names => {
    const back = [];
    for (const n of [].concat(names || []).flatMap(s => String(s).split(/[ ,+]+/)).filter(Boolean)) {
      if (n === 'spirit') { const S = side === 'page' ? W.spiritPort : null; if (S) { S.on = false; back.push(() => { S.on = true; }); } else if (P?.spirit) { const s = P.spirit; P.spirit = null; back.push(() => { P.spirit = s; }); } continue; }
      if (!PARTS[n]) throw new Error('xp: no part ' + n);
      const v = PARTS[n]();
      if (Array.isArray(v)) for (const o of v) { const was = o.visible; o.visible = false; back.push(() => { o.visible = was; }); }
      else for (const m of v.mats) { const was = m.visible; m.visible = false; back.push(() => { m.visible = was; }); }
    }
    return () => { for (const f of back.reverse()) f(); };
  };
  const wall = async ({ k = 16, rounds = 9 } = {}) => {
    frame(); frame(); await idle();   // (the first frame after a change dropped)
    const out = [];
    for (let r = 0; r < rounds; r++) { await idle(); const t0 = performance.now(); for (let i = 0; i < k; i++) frame(); await idle(); out.push((performance.now() - t0) / k); }
    out.sort((a, b) => a - b);
    return { ms: +out[out.length >> 1].toFixed(2), min: +out[0].toFixed(2), max: +out[out.length - 1].toFixed(2) };
  };
  // the CPU's own time of one frame's submit (K back to back, the queue idle before)
  const cpu = async ({ k = 16, rounds = 9 } = {}) => {
    frame(); await idle(); const out = [];
    for (let r = 0; r < rounds; r++) { await idle(); const t0 = performance.now(); for (let i = 0; i < k; i++) frame(); out.push((performance.now() - t0) / k); await idle(); }
    out.sort((a, b) => a - b); return +out[out.length >> 1].toFixed(3);
  };
  const info = () => { const i = R.info.render; return { calls: i.drawCalls ?? i.calls, tris: i.triangles }; };
  const count = names => { const back = hide(names); try { frame(); R.info.reset?.(); const c = window.__cnt.once(frame); return { ...c, ...info() }; } finally { back(); } };
  window.__xp = {
    side,
    async parts() { await ready; return Object.fromEntries(Object.entries(PARTS).map(([k, f]) => { const v = f(); return [k, Array.isArray(v) ? v.filter(o => o.visible).length : v.mats.length]; })); },
    async time(names, o) { await ready; const back = hide(names); try { return await wall(o); } finally { back(); } },
    async cpu(names, o) { await ready; const back = hide(names); try { return await cpu(o); } finally { back(); } },
    async count(names) { await ready; return count(names); },
    async suite(list, o = {}) { await ready; const out = {};
      for (const n of list) { const key = n || 'none'; const t = await this.time(n, o), c = o.counts === false ? null : count(n), u = o.cpu ? await this.cpu(n) : undefined;
        out[key] = { ...t, ...(u !== undefined ? { cpu: u } : {}), ...(c ? { calls: c.calls, draw: c.draw, pipe: c.pipe, bind: c.bind, vbuf: c.vbuf, wbuf: c.wbuf, wbufB: c.wbufB, uniform: c.uniform, submitCpu: c.cpuMs } : {}) }; }
      return out; },
    frame, wall, idle,
  };
  return 'xp ok (' + side + ')';
})()
