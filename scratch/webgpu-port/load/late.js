// late.js (evaluated on the entry page, after ready): how late a deferred draw appears. Wraps the renderer's
// _renderObjectDirect outside the entry's own wrap (gpu/game.js): a call that the entry passed over (its G.deferred or
// G.pipes.skipped moved during the call) opens a record for that render object (object, material, scene, camera, pass);
// its first call that draws closes it with the frames (our own rAF count) and ms from the first skip, the frames it was
// asked for and passed over, and the frames since its last skip (more than 2: it left the view and came back, so the span
// is not lateness seen; `contiguous` holds the rest), and by the minute (from this script's start) of its first skip. __late.sum():
// closed count, frames and ms worst and median, by material name, and the records still open (skipped, never drawn yet:
// those still asked for in the last 5 frames, and those that left the view before they drew). Nothing on the game (no
// deferral there).
(() => {
  const G = window.__weGpuState, r = G?.renderer;
  if (!r) return 'no entry';
  if (window.__late) return 'already';
  const L = window.__late = { frame: 0, done: [], open: new Map(), t0: performance.now() };
  const tick = () => { L.frame++; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const recs = new WeakMap();
  const inner = r._renderObjectDirect;
  r._renderObjectDirect = function (object, material, scene, camera, lightsNode, group, clippingContext, passId) {
    const d0 = G.deferred, s0 = G.pipes.skipped;
    const out = inner.call(this, object, material, scene, camera, lightsNode, group, clippingContext, passId);
    const skipped = G.deferred !== d0 || G.pipes.skipped !== s0;
    let m = recs.get(object);
    const k = material.id + '|' + scene.id + '|' + camera.id + '|' + (passId ?? '');
    if (skipped) {
      if (!m) recs.set(object, m = new Map());
      let rec = m.get(k);
      if (!rec) {
        rec = { f0: L.frame, t0: performance.now(), last: L.frame, lastT: performance.now(), n: 0, name: (material.name || material.type) + (scene === G.world?.scene ? '' : ' (shadow)'), why: G.deferred !== d0 ? 'graph' : 'pipeline' };
        m.set(k, rec); L.open.set(rec, true);
      }
      rec.n++; rec.last = L.frame; rec.lastT = performance.now();
    } else if (m) {
      const rec = m.get(k);
      if (rec) { const now = performance.now(); L.done.push([L.frame - rec.f0, Math.round(now - rec.t0), rec.name, rec.why, rec.n, Math.round(now - rec.lastT), L.frame - rec.last, Math.round(rec.t0 - L.t0)]); m.delete(k); L.open.delete(rec); }
    }
    return out;
  };
  const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  L.sum = () => {
    const by = {};
    for (const [f, ms, n, why, k] of L.done) { const b = by[n] ||= { n: 0, fMax: 0, msMax: 0, skipMax: 0, why }; b.n++; b.fMax = Math.max(b.fMax, f); b.msMax = Math.max(b.msMax, ms); b.skipMax = Math.max(b.skipMax, k); }
    const open = [...L.open.keys()], still = open.filter(o => L.frame - o.last <= 5), left = open.filter(o => L.frame - o.last > 5);
    const tops = Object.entries(by).sort((a, b) => b[1].msMax - a[1].msMax).slice(0, 12);
    return {
      frames: L.frame, closed: L.done.length,
      framesWorst: Math.max(0, ...L.done.map(d => d[0])), framesMedian: med(L.done.map(d => d[0])),
      msWorst: Math.max(0, ...L.done.map(d => d[1])), msMedian: med(L.done.map(d => d[1])),
      skippedFramesWorst: Math.max(0, ...L.done.map(d => d[4])), skippedFramesMedian: med(L.done.map(d => d[4])),
      askedAgainWorstFrames: Math.max(0, ...L.done.map(d => d[6])),
      contiguous: (() => { const c = L.done.filter(d => d[6] <= 2); return { n: c.length, framesWorst: Math.max(0, ...c.map(d => d[0])), framesMedian: med(c.map(d => d[0])), msWorst: Math.max(0, ...c.map(d => d[1])), msMedian: med(c.map(d => d[1])) }; })(),
      byMinute: (() => { const m = {}; for (const d of L.done) { const k = 'min' + Math.floor(d[7] / 60000); const b = m[k] ||= { n: 0, skips: [], msMax: 0 }; b.n++; b.skips.push(d[4]); b.msMax = Math.max(b.msMax, d[1]); } for (const b of Object.values(m)) { b.skipMedian = med(b.skips); b.skipMax = Math.max(...b.skips); delete b.skips; } return m; })(),
      over30frames: L.done.filter(d => d[0] > 30).length, over1s: L.done.filter(d => d[1] > 1000).length,
      byName: Object.fromEntries(tops),
      stillSkipped: still.length, stillSkippedOldest: still.length ? Math.max(...still.map(o => L.frame - o.f0)) : 0,
      stillNames: [...new Set(still.map(o => o.name + ' ' + o.why))].slice(0, 10),
      leftBeforeDrawn: left.length, leftNames: [...new Set(left.map(o => o.name))].slice(0, 10),
    };
  };
  return 'late on';
})()
