;(() => { const H = window.__h, we = () => window.__we;
  H.orders = async (p, q, variants, o = { k: 3, rounds: 10 }) => { const W = we(), g = W.gpu, r = W.renderer; g.hold = true; await H.wait(50); H.setCam(p, q);
    const sets = H.tierSets(), all = [...new Set(Object.values(sets).flat())], saved = new Map(all.map(m => [m, m.renderOrder]));
    const passes = {};
    for (const [name, spec] of Object.entries(variants)) passes[name] = () => { for (const [k, ro] of Object.entries(spec)) for (const m of sets[k] || []) m.renderOrder = ro; W.spirit.render(r, W.scene, W.camera); for (const [m, ro] of saved) m.renderOrder = ro; };
    const res = await g.bench(passes, o);
    return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, [v.ms, v.iqr]])); };
  return 'orders ok'; })()
