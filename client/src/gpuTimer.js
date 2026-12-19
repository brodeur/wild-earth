// The GPU timer (?gpu=1): what each of the frame's passes costs on the GPU, shown in a small overlay and kept on
// window.__we.gpu for scripts (docs/decisions.md, 2026-12-18, the render quick wins).
//
// Two ways of reading it:
// - live: every frame, one EXT_disjoint_timer_query_webgl2 query around each pass (main.js marks them: shadows, main,
//   post), read back a few frames later; medians over the last SAMPLES frames, with the draw calls and triangles each
//   pass submitted (renderer.info, kept across the frame's renders while the timer is on), the frame's JS time and
//   its interval. ANGLE/Metal's elapsed time also counts work still queued from before a query begins (the
//   gpu-timer-query note), so a pass's live number can carry some of the pass before it when the GPU is the
//   bottleneck; the sum over the passes is the frame's GPU time either way.
// - bench: bench(passes) holds the frame loop, and for each pass, in alternating rounds: runs it once untimed, waits
//   on a fence until the GPU is idle, then times K runs of it inside one query; medians of the per-run times. This is
//   the clean number, the one decisions rest on. Each run ends its GPU render pass (a one-pixel draw into another
//   target): on Apple GPUs, opaque draws covered later in the same pass are never shaded (hidden-surface removal), so K
//   full-screen runs back to back read as one (EASU at 0.1 ms where it costs 0.6); a flush instead adds the idle gaps
//   between command buffers to the query.
// Where the extension is missing (Safari, Firefox), the overlay shows the frame interval only.
import * as THREE from 'three';

const SAMPLES = 90;

const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r2 = v => v == null ? null : Math.round(v * 100) / 100;

export class GpuTimer {
  constructor(renderer, { overlay = true } = {}) {
    this.renderer = renderer;
    const gl = this.gl = renderer.getContext();
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.on = true; this.hold = false;   // hold: the frame loop draws nothing while a bench runs (main.js)
    this.passes = new Map();   // name -> { ms: [], calls, tris, clean: [] }
    this.pending = [];   // { q, name, clean, frame }
    this.frames = new Map();   // frame number -> { left: queries not read yet, ms: their sum so far }
    this.lastFrameMs = null;   // the GPU time of the latest frame whose queries are all read (renderScale.js adapt)
    this.active = null; this.frameClean = false; this.fence = null;
    this.js = []; this.dt = []; this.last = 0; this.t0 = 0; this.n = 0;
    this.info = renderer.info; this.info.autoReset = false;
    this.mark = { calls: 0, tris: 0 };
    this.el = null; this.shownAt = 0;
    // a lost context given back (main.js builds the world again): its queries, fence and extension object are gone, and
    // three made a new renderer.info, so the timer starts over on the context it gets back
    this.restored = () => {
      this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
      this.pending = []; this.frames.clear(); this.active = null; this.fence = null; this.lastFrameMs = null;
      for (const p of this.passes.values()) { p.ms.length = 0; p.clean.length = 0; }
      this.info = renderer.info; this.info.autoReset = false;
    };
    renderer.domElement.addEventListener('webglcontextrestored', this.restored);
    if (overlay && typeof document !== 'undefined') {
      const el = this.el = document.createElement('pre');
      el.id = 'gpuTimer';
      Object.assign(el.style, { position: 'fixed', right: '8px', bottom: '8px', zIndex: 50, margin: 0, padding: '6px 8px', font: '11px/1.35 ui-monospace, Menlo, monospace',
        color: '#e8f0e8', background: 'rgba(0,0,0,0.55)', borderRadius: '4px', pointerEvents: 'none', whiteSpace: 'pre' });
      document.body.appendChild(el);
    }
  }
  pass(name) { let p = this.passes.get(name); if (!p) this.passes.set(name, p = { ms: [], clean: [], calls: 0, tris: 0 }); return p; }
  // main.js, at the top of a drawn frame
  frameStart(now) {
    if (!this.on) return;
    if (this.last) { this.dt.push(now - this.last); if (this.dt.length > SAMPLES) this.dt.shift(); }
    this.last = now; this.t0 = performance.now();
    this.info.reset();
    this.poll();
    // the previous frame's fence already passed: the GPU was idle as this frame began, so its first pass reads clean
    const gl = this.gl;
    this.frameClean = !this.fence || gl.getSyncParameter(this.fence, gl.SYNC_STATUS) === gl.SIGNALED;
    if (this.fence && this.frameClean) { gl.deleteSync(this.fence); this.fence = null; }
  }
  // around a pass (main.js): begin('shadows') ... end()
  begin(name) {
    if (!this.on) return;
    if (this.active) this.end();
    this.mark.calls = this.info.render.calls; this.mark.tris = this.info.render.triangles;
    const gl = this.gl, q = this.ext ? gl.createQuery() : null;
    if (q) gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = { q, name, clean: this.frameClean && !this.pending.some(p => p.frame === this.n) };
  }
  end() {
    const a = this.active; if (!a) return;
    this.active = null;
    if (a.q) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.pending.push({ ...a, frame: this.n });
      const f = this.frames.get(this.n); if (f) f.left++; else this.frames.set(this.n, { left: 1, ms: 0 });
    }
    const p = this.pass(a.name);
    p.calls = this.info.render.calls - this.mark.calls; p.tris = this.info.render.triangles - this.mark.tris;
  }
  frameEnd() {
    if (!this.on) return;
    if (this.active) this.end();
    const gl = this.gl;
    if (!this.fence && this.ext) { this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); }
    this.js.push(performance.now() - this.t0); if (this.js.length > SAMPLES) this.js.shift();
    this.n++;
    if (this.el && performance.now() - this.shownAt > 500) { this.shownAt = performance.now(); this.el.textContent = this.text(); }
  }
  poll() {
    if (!this.ext) return;
    const gl = this.gl, disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    const left = [];
    for (const e of this.pending) {
      if (!disjoint && !gl.getQueryParameter(e.q, gl.QUERY_RESULT_AVAILABLE)) { left.push(e); continue; }
      const f = this.frames.get(e.frame);
      if (!disjoint) {
        const ms = gl.getQueryParameter(e.q, gl.QUERY_RESULT) / 1e6, p = this.pass(e.name);
        p.ms.push(ms); if (p.ms.length > SAMPLES) p.ms.shift();
        if (e.clean) { p.clean.push(ms); if (p.clean.length > SAMPLES) p.clean.shift(); }
        if (f) { f.ms += ms; if (--f.left === 0) { this.lastFrameMs = f.ms; this.frames.delete(e.frame); } }
      } else if (f) this.frames.delete(e.frame);
      gl.deleteQuery(e.q);
    }
    for (const k of this.frames.keys()) if (k < this.n - 30) this.frames.delete(k);
    this.pending = left.length > 24 ? (left.slice(0, -24).forEach(e => gl.deleteQuery(e.q)), left.slice(-24)) : left;
  }
  // the numbers, for scripts (window.__we.gpu.stats()) and the overlay
  stats() {
    const passes = {}; let gpu = 0, calls = 0, tris = 0, any = false;
    for (const [name, p] of this.passes) {
      const ms = median(p.ms); passes[name] = { ms: r2(ms), clean: r2(median(p.clean)), n: p.ms.length, calls: p.calls, tris: p.tris };
      if (ms != null) { gpu += ms; any = true; } calls += p.calls; tris += p.tris;
    }
    const dt = median(this.dt);
    return { ext: !!this.ext, passes, gpuMs: any ? r2(gpu) : null, calls, tris, jsMs: r2(median(this.js)), frameMs: r2(dt), fps: dt ? Math.round(1000 / dt) : null };
  }
  text() {
    const s = this.stats(), L = [];
    const fmt = v => v == null ? '  -  ' : v.toFixed(2).padStart(5);
    if (s.ext) {
      for (const [name, p] of Object.entries(s.passes)) L.push(`${name.padEnd(8)} ${fmt(p.ms)} ms  ${String(p.calls).padStart(4)} calls ${(p.tris / 1e6).toFixed(2).padStart(5)} M tris`);
      L.push(`gpu      ${fmt(s.gpuMs)} ms`);
    } else L.push('no GPU timer here: frame interval only');
    L.push(`js       ${fmt(s.jsMs)} ms   frame ${fmt(s.frameMs)} ms  ${s.fps ?? '-'} fps`);
    if (this.extra) L.push(this.extra());
    return L.join('\n');
  }
  // The clean protocol: passes { name: () => draw }, each timed by itself, K runs a query, rounds alternating; the loop
  // held meanwhile (main.js reads hold). Resolves to { name: { ms, iqr, n } }.
  async bench(passes, { k = 8, rounds = 15, settle = true } = {}) {
    if (!this.ext) return { error: 'EXT_disjoint_timer_query_webgl2 missing' };
    const gl = this.gl, ext = this.ext, out = {}, names = Object.keys(passes), sampled = Object.fromEntries(names.map(n => [n, []]));
    const tick = () => new Promise(r => setTimeout(r, 0));
    const idle = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (let i = 0; i < 2000; i++) { await tick(); if (gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED) break; } gl.deleteSync(f); };
    const wasHold = this.hold, wasOn = this.on; this.hold = true; this.on = false;
    const counts = {};
    if (this.active) this.end();
    try {
      for (let r = 0; r < rounds; r++) {
        for (const name of (r % 2 ? [...names].reverse() : names)) {
          const run = passes[name];
          if (settle || !counts[name]) { this.info.reset(); run(); counts[name] = { calls: this.info.render.calls, tris: this.info.render.triangles }; }
          await idle();
          const q = gl.createQuery();
          gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
          for (let i = 0; i < k; i++) { run(); this.breakPass(); }
          gl.endQuery(ext.TIME_ELAPSED_EXT);
          let ok = false;
          for (let i = 0; i < 4000; i++) { await tick(); if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { ok = true; break; } }
          if (ok && !gl.getParameter(ext.GPU_DISJOINT_EXT)) sampled[name].push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 / k);
          gl.deleteQuery(q);
        }
      }
    } finally { this.hold = wasHold; this.on = wasOn; this.info.reset(); }
    for (const name of names) {
      const s = [...sampled[name]].sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
      out[name] = { ms: r2(median(s)), iqr: s.length ? r2(q(0.75) - q(0.25)) : null, n: s.length, ...counts[name] };
    }
    return out;
  }
  // end the GPU render pass the last draw was in, without a flush: a one-pixel draw into a 1x1 target
  breakPass() {
    const r = this.renderer;
    if (!this.brk) {
      this.brk = { rt: new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
        mesh: new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x000000, depthTest: false, depthWrite: false })) };
      this.brk.mesh.frustumCulled = false;
    }
    const prev = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false;
    r.setRenderTarget(this.brk.rt); r.render(this.brk.mesh, this.brk.cam); r.setRenderTarget(prev); r.autoClear = ac;
  }
  dispose() { this.on = false; this.renderer.domElement.removeEventListener('webglcontextrestored', this.restored); if (this.brk) { this.brk.rt.dispose(); this.brk.mesh.geometry.dispose(); this.brk.mesh.material.dispose(); } this.el?.remove(); for (const e of this.pending) this.gl.deleteQuery(e.q); this.pending = []; if (this.fence) this.gl.deleteSync(this.fence); this.info.autoReset = true; }
}
