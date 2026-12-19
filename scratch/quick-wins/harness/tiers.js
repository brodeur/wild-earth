;(() => { const H = window.__h, we = () => window.__we;
  H.tierSets = () => { const W = we(), V = W.veg, sets = {};
    const mats = (pick) => { const s = new Set(); for (const id in V.canopyMat) { const m = pick(id); if (m) s.add(m); } return s; };
    const byMat = ms => { const out = []; V.group.traverse(o => { if (o.isMesh && ms.has(o.material)) out.push(o); }); return out; };
    sets.canopyNear = byMat(mats(id => V.canopyMat[id].near)); sets.canopyMid = byMat(mats(id => V.canopyMat[id].mid)); sets.canopyClose = byMat(mats(id => V.canopyMat[id].close));
    sets.trunkNear = byMat(mats(id => V.barkMat[id].near)); sets.trunkMid = byMat(new Set([V.trunkMat.mid])); sets.twigs = byMat(new Set([V.twigMat]));
    const vegAll = []; V.group.traverse(o => { if (o.isMesh) vegAll.push(o); });
    const known = new Set(Object.values(sets).flat()); sets.vegOther = vegAll.filter(o => !known.has(o));
    const grp = g => { const o = []; g?.traverse(x => { if (x.isMesh || x.isPoints) o.push(x); }); return o; };
    const shrubs = W.grass.shrubs?.mesh ? grp(W.grass.shrubs.mesh) : [];
    sets.shrubfield = shrubs; const sh = new Set(shrubs);
    sets.grass = grp(W.grass.group).filter(o => !sh.has(o)); const mic = W.terrain.micro?.mesh; sets.terrain = grp(W.terrain.group).filter(o => o !== mic); sets.micro = mic ? [mic] : []; sets.far = grp(W.far.group); sets.forbs = grp(W.forbs.group);
    sets.emergents = grp(W.emergents.group); sets.rocks = grp(W.rocks.group); sets.water = grp(W.water.group); sets.animals = grp(W.animals.group); sets.life = grp(W.life.group);
    for (const k in sets) sets[k] = sets[k].filter(o => o.visible);
    return sets; };
  H.tiers = async (p, q, o = { k: 3, rounds: 8 }, only = null) => { const W = we(), g = W.gpu, r = W.renderer; g.hold = true; await H.wait(50); H.setCam(p, q); W.rscale.scale = W.rscale.target = 1;
    const sets = H.tierSets(), passes = { full: () => { W.spirit.render(r, W.scene, W.camera); } };
    for (const [k, ms] of Object.entries(sets)) { if (!ms.length || (only && !only.includes(k))) continue; passes['no_' + k] = () => { for (const m of ms) m.visible = false; W.spirit.render(r, W.scene, W.camera); for (const m of ms) m.visible = true; }; }
    const res = await g.bench(passes, o); const full = res.full.ms;
    return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, k === 'full' ? [v.ms, v.calls, Math.round(v.tris / 1e3)] : [+(full - v.ms).toFixed(2), res.full.calls - v.calls, Math.round((res.full.tris - v.tris) / 1e3)]])); };
  return 'tiers ok'; })()
;(() => { const H = window.__h; if (!H._ts0) { H._ts0 = H.tierSets; H.tierSets = () => ({ ...H._ts0(), sky: [window.__we.sky.sky] }); } return 'sky set'; })()
