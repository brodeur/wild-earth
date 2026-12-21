// arrive.js: the black at each arrival, measured in the page (play.mjs injects it before the page's own scripts on both
// the game and the entry page; docs/webgpu-port.md, "The arrival after an Exit"). For each stretch of html.arriving
// (main.js enterWorld's black, lifted by stepEntry): when it was set and removed, the animation frames in between and
// how many of them drew the world to the screen (a render of __we.scene into the canvas), the first drawn frame's time,
// and every renderer.compileAsync asked for in it (main.js's compileNew: its object's name and size, the synchronous ms of
// the call, when its promise settled, and on the entry whether it went to the background list, G.later). Also the long
// tasks (over 50 ms) inside the stretch. Nothing about the player's position is kept. window.__arr.sum() gives a summary
// per arrival; __arr.list the records.
(() => {
  if (window.__arr) return;
  const A = window.__arr = { list: [], cur: null, raf: 0, long: [], all: [] };
  const now = () => performance.now();
  const open = () => {
    const ready = performance.getEntriesByName('we:ready').map(m => m.startTime);
    const t = now(), before = A.all.filter(x => x.t < t && (x.done === null || x.done > t));
    A.cur = { pendingAtOn: before.length, pendingAtOnEmpty: before.filter(x => x.empty).length, pendingAtOnQueued: before.filter(x => x.later === false).length, pendingAtOnSettleMs: before.length ? Math.round(Math.max(...before.map(x => (x.done ?? Infinity) - t))) : null, pendingOldestAskMs: before.length ? Math.round(t - Math.min(...before.map(x => x.t))) : null, askedSinceReady: A.all.filter(x => x.world === ready.length).length, on: t, off: null, readyAgo: ready.length ? now() - ready[ready.length - 1] : null, world: ready.length, raf: 0, drawn: 0, firstDraw: null, lastUndrawn: null, compiles: [], laterPushed: 0, deferred0: window.__weGpuState?.deferred ?? null, deferred1: null, frames: [] };
    A.list.push(A.cur);
  };
  const close = () => { if (!A.cur) return; A.cur.off = now(); A.cur.deferred1 = window.__weGpuState?.deferred ?? null; A.cur = null; };
  // (injected before the document has its root element: the observer set once it has one)
  const watch = () => {
    if (!document.documentElement) return false;
    const html = document.documentElement;
    new MutationObserver(() => { const on = html.classList.contains('arriving'); if (on && !A.cur) open(); else if (!on && A.cur) close(); }).observe(html, { attributes: true, attributeFilter: ['class'] });
    return true;
  };
  if (!watch()) { const iw = setInterval(() => { if (watch()) clearInterval(iw); }, 5); }
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) A.long.push([e.startTime, e.duration]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}
  // a frame: drew the world or not (the count of world renders since the last tick)
  let drewSince = 0;
  const tick = () => {
    A.raf++;
    const c = A.cur;
    if (c) {
      c.raf++;
      const pend = c.compiles.filter(x => x.done === null).length;
      if (drewSince) { c.drawn++; if (c.firstDraw === null) c.firstDraw = now() - c.on; } else c.lastUndrawn = now() - c.on;
      if (c.frames.length < 400) c.frames.push([Math.round(now() - c.on), drewSince ? 1 : 0, pend]);
    }
    drewSince = 0;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const hook = () => {
    const r = window.__weRenderer;
    if (!r) return false;
    if (r.__arrHooked) return true;
    r.__arrHooked = true;
    const r0 = r.render;
    r.render = function (scene, camera) {
      if (scene && scene === window.__we?.scene && r.getRenderTarget() === null) drewSince++;
      return r0.call(this, scene, camera);
    };
    const c0 = r.compileAsync;
    r.compileAsync = function (o, camera, scene) {
      const c = A.cur, G = window.__weGpuState, l0 = G?.later?.length ?? null;
      const t = now(), p = c0.call(this, o, camera, scene), ms = now() - t;
      if (c) {
        let n = 0; o?.traverse?.(() => n++);
        const rec = { at: t - c.on, ms, n, name: String(o?.isScene ? 'scene' : (o?.material?.name || o?.name || o?.type || '?')), done: null, later: G && l0 !== null ? (G.later.length > l0) : null, empty: emptyOf(o) };
        if (rec.later) c.laterPushed++;
        c.compiles.push(rec);
        Promise.resolve(p).then(() => { rec.done = now() - c.on; }, () => { rec.done = now() - c.on; rec.err = true; });
      } else if (performance.getEntriesByName('we:ready').length && A.all.length < 20000) {
        // asked outside an arrival after a world was ready (behind the title, or in play): kept, to find at an arrival's
        // start what was still compiling then
        const rec = { t, done: null, empty: emptyOf(o), later: G && l0 !== null ? (G.later.length > l0) : null, world: performance.getEntriesByName('we:ready').length };
        A.all.push(rec);
        Promise.resolve(p).then(() => { rec.done = now(); }, () => { rec.done = now(); });
      }
      return p;
    };
    return true;
  };
  // whether the object draws nothing now: an instanced mesh with no instances, or a geometry with no instances or no
  // vertices drawn (so a compile asked for it is not for anything on the screen yet)
  const emptyOf = o => {
    if (!o?.geometry) return null;
    if (o.isInstancedMesh && o.count === 0) return true;
    const g = o.geometry;
    return (g.isInstancedBufferGeometry && g.instanceCount === 0) || g.drawRange?.count === 0;
  };
  const iv = setInterval(() => { if (hook()) clearInterval(iv); }, 50);
  const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  A.sum = () => A.list.map(c => { try { return sum1(c); } catch (e) { return { error: String(e?.stack || e).slice(0, 400) }; } });
  const sum1 = c => {
    const end = c.off ?? now();
    const dur = end - c.on;
    const done = c.compiles.filter(x => x.done !== null).map(x => x.done - x.at);
    const long = A.long.filter(([s, d]) => s + d > c.on && s < end).map(([s, d]) => Math.round(d));
    const byName = {};
    for (const x of c.compiles) { const k = x.name.replace(/[0-9]+/g, '#'); const b = byName[k] ||= [0, 0]; b[0]++; b[1] += x.ms; }
    return {
      pendingAtOn: c.pendingAtOn, pendingAtOnEmpty: c.pendingAtOnEmpty, pendingAtOnQueued: c.pendingAtOnQueued, pendingAtOnSettleMs: c.pendingAtOnSettleMs === null || isFinite(c.pendingAtOnSettleMs) ? c.pendingAtOnSettleMs : 'never', pendingOldestAskMs: c.pendingOldestAskMs, askedSinceReady: c.askedSinceReady,
      world: c.world, readyAgo: c.readyAgo === null ? null : Math.round(c.readyAgo), blackMs: Math.round(dur), open: c.off === null,
      raf: c.raf, drawn: c.drawn, firstDrawMs: c.firstDraw === null ? null : Math.round(c.firstDraw), lastUndrawnMs: c.lastUndrawn === null ? null : Math.round(c.lastUndrawn),
      compiles: c.compiles.length, toLater: c.laterPushed, emptyAsked: c.compiles.filter(x => x.empty).length, emptyQueued: c.compiles.filter(x => x.empty && x.later === false).length,
      settleNonEmptyMaxMs: (d => d.length ? Math.round(Math.max(...d)) : null)(c.compiles.filter(x => !x.empty && x.done !== null).map(x => x.done - x.at)), syncMs: Math.round(c.compiles.reduce((s, x) => s + x.ms, 0)),
      unsettled: c.compiles.filter(x => x.done === null).length, settleMedMs: med(done) === null ? null : Math.round(med(done)), settleMaxMs: done.length ? Math.round(Math.max(...done)) : null,
      lastSettleMs: c.compiles.length ? Math.round(Math.max(...c.compiles.map(x => x.done ?? Infinity))) : null,
      longTasks: long, longest: long.length ? Math.max(...long) : 0,
      deferred: c.deferred1 !== null && c.deferred0 !== null ? c.deferred1 - c.deferred0 : null,
      top: Object.entries(byName).sort((a, b) => b[1][0] - a[1][0]).slice(0, 10).map(([k, v]) => `${k} x${v[0]} ${Math.round(v[1])}ms`),
      frames: c.frames.slice(0, 80),
    };
  };
})();
