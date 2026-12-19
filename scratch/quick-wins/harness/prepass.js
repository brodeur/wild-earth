;(async () => { const THREE = await import('three'); const H = window.__h, we = () => window.__we;
  H.THREE = THREE;
  // depth-only twins for the meshes of the named tier sets; returns { on(), off() }
  H.makePrepass = (names, order = -20) => { const W = we(), sets = H.tierSets(), twins = [], mats1 = new Map(), origState = new Map();
    const twinMat = src => { if (mats1.has(src)) return mats1.get(src); const m = src.clone();
      if (src.isShaderMaterial) m.uniforms = src.uniforms; m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey;
      m.colorWrite = false; m.depthWrite = true; m.depthFunc = src.depthFunc; mats1.set(src, m); return m; };
    for (const k of names) for (const m of sets[k] || []) { const mats = [m.material].flat(); if (mats.length !== 1) continue; const src = mats[0];
      if (src.transparent || src.depthWrite === false) continue;
      const t = m.isInstancedMesh ? new THREE.InstancedMesh(m.geometry, twinMat(src), m.instanceMatrix.count) : new THREE.Mesh(m.geometry, twinMat(src));
      if (m.isInstancedMesh) { t.instanceMatrix = m.instanceMatrix; t.instanceColor = m.instanceColor; t.count = m.count; t.onBeforeRender = () => { t.count = m.count; }; }
      t.frustumCulled = m.frustumCulled; t.renderOrder = order; t.layers.mask = m.layers.mask; t.name = 'prepass twin'; t.visible = false;
      m.add(t); twins.push(t); if (!origState.has(src)) origState.set(src, [src.depthFunc, src.depthWrite]); }
    const P = { twins, mats: [...origState.keys()],
      on: () => { for (const t of twins) { t.visible = true; t.count = t.parent.count; } for (const s of P.mats) { s.depthFunc = THREE.EqualDepth; s.depthWrite = false; } },
      off: () => { for (const t of twins) t.visible = false; for (const [s, [f, w]] of origState) { s.depthFunc = f; s.depthWrite = w; } },
      dispose: () => { P.off(); for (const t of twins) t.removeFromParent(); for (const m of mats1.values()) m.dispose(); } };
    return P; };
  H.ppTest = async (p, q, variants, o = { k: 3, rounds: 12 }) => { const W = we(), g = W.gpu, r = W.renderer; g.hold = true; await H.wait(50); H.setCam(p, q);
    const sets = H.tierSets(), all = [...new Set(Object.values(sets).flat())], saved = new Map(all.map(m => [m, m.renderOrder])), passes = {}, made = [];
    for (const [name, v] of Object.entries(variants)) { const pp = v.pre ? H.makePrepass(v.pre) : null; if (pp) made.push(pp);
      passes[name] = () => { for (const [k, ro] of Object.entries(v.order || {})) for (const m of sets[k] || []) m.renderOrder = ro; pp?.on(); W.spirit.render(r, W.scene, W.camera); pp?.off(); for (const [m, ro] of saved) m.renderOrder = ro; }; }
    // compile the twins first (their programs are the sources' own, so this should be instant)
    for (const pp of made) { pp.on(); await r.compileAsync(W.scene, W.camera); pp.off(); }
    const res = await g.bench(passes, o); for (const pp of made) pp.dispose();
    return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, [v.ms, v.iqr, v.calls]])); };
  return 'prepass ok'; })()
