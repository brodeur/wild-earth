// Evaluated in client/webgpu.html after __wg.applyState (whole.sh: the whole page held in one frame). The same modules by
// name as whole_gl.js on the game's side: __wg.whole.hide(names) / show(names) / without(names), the cascades and the AO map
// rendered again after a caster's change (the page's own reshadow: every cascade twice, cascade 0 double buffered), the
// spirit's passes left out by spiritPort.on (spirit.sh's noSpirit). __wg.whole.records(): every module's check record
// reduced to 'same' or the fields that differ.
(() => {
  const G = window.__wg;
  const reshadow = () => { const S = G.shadows; if (!S) return; S.force = true; S.update(G.camera); G.syncShared(); S.update(G.camera); S.force = false; G.syncShared(); };
  const objs = {
    trees: () => [G.veg?.group, G.far?.group].filter(Boolean),
    shrubs: () => G.shrubs ? [G.shrubs.mesh] : [],
    grass: () => G.grass ? [G.grass.shells.mesh, ...(G.cardPort?.fields || []).map(f => f.mesh), ...(G.bladePort?.sets || []).map(s => s.mesh), ...(G.sheetPort ? [G.sheetPort.set.mesh] : [])] : [],
    rocks: () => G.rocks ? [G.rocks.group] : [],
    water: () => G.water && G.waterPort ? [G.water.group] : [],
    animals: () => G.animals ? [G.animals.group, ...(G.sil ? [G.sil.group] : [])] : [],
    forbs: () => G.forbs ? [G.forbs.group] : [],
    emergents: () => G.emergents ? [G.emergents.group] : [],
    litter: () => G.litter ? [G.litter.group] : [],
    fruit: () => G.fruit ? [G.fruit.group] : [],
    weather: () => G.precip ? [G.precip.points] : [],
  };
  const CASTS = new Set(['trees', 'shrubs', 'grass', 'rocks', 'animals']);
  const saved = new Map();
  const list = names => [].concat(names || []).flatMap(n => String(n).split(/[ ,]+/)).filter(Boolean);
  const hide = names => { let cast = false;
    for (const n of list(names)) {
      if (n === 'spirit') { if (G.spiritPort) G.spiritPort.on = false; continue; }
      if (!objs[n]) throw new Error(`whole: no module ${n}`);
      for (const o of objs[n]()) { if (!saved.has(o)) saved.set(o, o.visible); o.visible = false; }
      if (CASTS.has(n)) cast = true; }
    if (cast) reshadow(); };
  const show = names => { let cast = false;
    for (const n of list(names)) {
      if (n === 'spirit') { if (G.spiritPort) G.spiritPort.on = true; continue; }
      for (const o of objs[n]()) if (saved.has(o)) { o.visible = saved.get(o); saved.delete(o); }
      if (CASTS.has(n)) cast = true; }
    if (cast) reshadow(); };
  // a check record reduced: 'same', or the paths that differ (a pair [page, game] that is not equal, a list of differences,
  // a string that is not 'same'/'none', same: false, { page, game } or { mine, theirs } with no same)
  const PAIRS = new Set(['n', 'records', 'count', 'castCount', 'cells', 'scale', 'instances', 'size', 'body', 'key', 'active', 'enabled', 'visible', 'meshes', 'last', 'season', 'handR', 'aglFade', 'shellH', 'ring', 'atlas', 'core', 'drawn']);
  const LISTS = new Set(['differ', 'kinds', 'geometry', 'u', 'uniforms', 'missing', 'records', 'live', 'meshes', 'visible', 'sets', 'staleCasters']);
  const SKIP = new Set(['before', 'paintMs', 'plants', 'crowns', 'ported', 'models', 'k', 'variants', 'keys', 'entries', 'client', 'mine', 'theirs', 'stencil', 'stats']);
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const verdict = (name, rec) => {
    if (rec == null) return null;
    const out = [], notes = [];
    const walk = (v, path, key, inSpecies) => {
      if (SKIP.has(key)) return;
      if (v == null || typeof v === 'boolean') return;
      if (typeof v === 'number') { if ((key === 'cellsDiffer' || key === 'worst') && v) out.push(`${path}=${v}`); return; }
      if (typeof v === 'string') { if (/^(same|none)/.test(v)) return; if (key === 'skipped') { notes.push(v); return; } if ((key === 'season' && name === 'fruit') || key === 'drawn') return; out.push(`${path}: ${v.slice(0, 120)}`); return; }
      if (Array.isArray(v)) {
        if (inSpecies && ['n', 'mid', 'close'].includes(key)) { v.forEach((x, i) => { if (typeof x === 'string') out.push(`${path}[${i}]: ${x.slice(0, 120)}`); }); return; }
        if (name === 'trees' && key === 'meshes') { v.forEach((x, i) => { if (typeof x === 'string') out.push(`${path}[${i}]: ${x}`); }); return; }
        if (name === 'rocks' && key === 'casters') return;
        if (name === 'water' && key === 'drawn') return;
        if (key === 'uniforms' && name === 'trees') { if (v.length) out.push(`${path}: ${JSON.stringify(v).slice(0, 160)}`); return; }
        if (v.length === 2 && PAIRS.has(key) && !Array.isArray(v[0]?.[0])) { if (!eq(v[0], v[1])) out.push(`${path}: ${JSON.stringify(v).slice(0, 160)}`); return; }
        if (LISTS.has(key)) { if (v.length) out.push(`${path}: ${JSON.stringify(v).slice(0, 200)}`); return; }
        if (v.length === 2 && !eq(v[0], v[1])) out.push(`${path}: ${JSON.stringify(v).slice(0, 160)}`);
        return;
      }
      if (typeof v === 'object') {
        if ('same' in v && v.same === false) out.push(`${path}: not same`);
        if (('page' in v && 'game' in v) || ('mine' in v && 'theirs' in v && !('same' in v))) { out.push(`${path}: ${JSON.stringify(v).slice(0, 200)}`); return; }
        for (const [k, x] of Object.entries(v)) { if (k === 'same') continue; if (k === 'n' && x && typeof x === 'object' && !Array.isArray(x)) continue;
          walk(x, path ? `${path}.${k}` : k, k, inSpecies || (name === 'trees' && !path && k !== 'far')); }
      }
    };
    walk(rec, '', '', false);
    return out.length ? out : notes.length ? `same (${notes.join('; ')})` : 'same';
  };
  const CHECKS = { trees: 'treeCheck', shrubs: 'shrubCheck', twigs: 'twigCheck', grass: 'grassCheck', rocks: 'rockCheck', water: 'waterCheck', animals: 'animalCheck',
    forbs: 'forbCheck', emergents: 'emergentCheck', litter: 'litterCheck', fruit: 'fruitCheck', spirit: 'spiritCheck', weather: 'weatherCheck', trails: 'trailCheck', leaves: 'leafCheck' };
  G.whole = { objs, hide: n => { hide(n); return 'hidden ' + list(n).join(','); }, show: n => { show(n); return 'shown ' + list(n).join(','); },
    without: n => { hide(n); try { return G.capture(); } finally { show(n); } },
    modules: () => [...Object.keys(objs).filter(k => objs[k]().length), ...(G.spiritPort ? ['spirit'] : [])],
    records: () => Object.fromEntries(Object.entries(CHECKS).filter(([k, c]) => k !== 'leaves' || G[c] !== undefined).map(([k, c]) => [k, G[c] === undefined ? 'not on the page' : G[c] === null ? 'no state (the game held none)' : verdict(k, G[c])])),
    raw: () => Object.fromEntries(Object.entries(CHECKS).map(([k, c]) => [k, G[c] ?? null])) };
  return 'whole ok';
})()
