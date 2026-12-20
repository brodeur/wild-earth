// Evaluated in the WebGL client after state.js (whole.sh: the whole page held in one frame, docs/webgpu-port.md, "The whole
// page in one frame"). Each module's objects in the held scene by name, so one module can be left out of the frame and put
// back: __p.whole.hide(names) leaves them out until show(names); __p.whole.without(names) captures the held frame without
// them and puts them back. A module that casts (trees, shrubs, grass, rocks, animals) has the cascades and the AO map
// rendered again after each change. The spirit's passes are left out as spirit.sh's noSpirit does (the world's pass alone).
(() => {
  const P = window.__p, we = () => window.__we;
  const reshadow = () => { const S = window.__shadows; if (!S || !P.shadows) return; S.force = true; S.update(we().camera); S.update(we().camera); S.force = false; };
  const BLADES = ['annual', 'bunch', 'tussock', 'oat', 'groundA', 'groundB', 'groundT', 'bodyA', 'bodyB'];
  // the objects each module put into the held scene (prep), and whether it casts
  const objs = {
    trees: W => { if (!P.trees) return []; const o = [W.veg.group]; if (P.far && W.far) o.push(W.far.group);
      for (const id of P.trees) for (const e of W.veg.meshes[id]) { o.push(e.near.trunk, e.near.canopy); if (P.mid === true) o.push(e.mid.trunk, e.mid.canopy);
        if (P.close) for (const m of [e.close.canopy, e.close.twigs, e.close.roots]) if (m) o.push(m); }
      for (const m of W.veg.leafPool || []) if (m.parent === P.scene) o.push(m);   // (the leaf level, leaves_gl.js)
      return o; },
    shrubs: () => P.shrubs ? [P.shrubs.mesh] : [],
    grass: W => { const G = W.grass, g = P.grass; if (!g) return []; const o = [];
      if (g.shells) o.push(G.shells.mesh); if (g.cards) o.push(G.tufts.mesh, G.clumps.mesh, G.stalks.mesh);
      if (g.blades) for (const k of BLADES) o.push(G.sets[k].mesh); if (g.sheets) o.push(G.sets.sheets.mesh); return o; },
    rocks: W => P.rocks ? [W.rocks.group] : [],
    water: W => P.water ? [W.water.group] : [],
    animals: W => P.animals ? [W.animals.group, ...(P.animals.sil ? [P.animals.sil.sil.group] : [])] : [],
    forbs: W => P.cover?.forbs ? [W.forbs.group] : [],
    emergents: W => P.cover?.emergents ? [W.emergents.group] : [],
    litter: () => P.cover?.litter && P.litterL ? [P.litterL.group] : [],
    fruit: W => P.cover?.fruit ? [W.fruit.group] : [],
    weather: W => P.weather ? [W.weather.precip.points] : [],
  };
  const CASTS = new Set(['trees', 'shrubs', 'grass', 'rocks', 'animals']);
  const saved = new Map();   // object -> its visibility before the first hide
  let spirit0 = null;
  const list = names => [].concat(names || []).flatMap(n => String(n).split(/[ ,]+/)).filter(Boolean);
  const hide = names => { const W = we(); let cast = false;
    for (const n of list(names)) {
      if (n === 'spirit') { if (P.spirit) { spirit0 = P.spirit; P.spirit = null; } continue; }
      if (!objs[n]) throw new Error(`whole: no module ${n}`);
      for (const o of objs[n](W)) { if (!saved.has(o)) saved.set(o, o.visible); o.visible = false; }
      if (CASTS.has(n)) cast = true; }
    if (cast) reshadow(); };
  const show = names => { const W = we(); let cast = false;
    for (const n of list(names)) {
      if (n === 'spirit') { if (spirit0) { P.spirit = spirit0; spirit0 = null; } continue; }
      for (const o of objs[n](W)) if (saved.has(o)) { o.visible = saved.get(o); saved.delete(o); }
      if (CASTS.has(n)) cast = true; }
    if (cast) reshadow(); };
  P.whole = { objs, hide: n => { hide(n); return 'hidden ' + list(n).join(','); }, show: n => { show(n); return 'shown ' + list(n).join(','); },
    without: n => { hide(n); try { return P.capture(); } finally { show(n); } },
    // which modules are in the held scene (prep's options): those the page is compared on
    modules: () => { const W = we(); return [...Object.keys(objs).filter(k => objs[k](W).length), ...(P.spirit || spirit0 ? ['spirit'] : [])]; },
    // the held frame's wall time: through the spirit's own render when it is on (the game's frame from the air), else the world's pass
    wall: o => P.spirit ? P.wallSpirit(o) : P.wall(o) };
  return 'whole ok';
})()
