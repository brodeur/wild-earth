// gpuTimer.js's GpuTimer for the game's entry page on WebGPU (client/webgpu-game.html maps ./src/gpuTimer.js here;
// docs/webgpu-port.md, "The entry page"). The same calls main.js makes (frameStart, begin, end, frameEnd, lastFrameMs,
// hold, stats, bench, extra) over gpu/frameTimer.js's FrameTimer: the frame's GPU time by three's render-pass timestamps
// (trackTimestamp, set by the entry when ?gpu=1 or the adaptive scale asks for it), its `busy` as lastFrameMs, the number
// renderScale.js adapts on. WebGPU has no per-pass query around main.js's begin/end, so the passes carry their draw calls
// and triangles and the frame its GPU time ('frame'); bench is the wall protocol (state.js wall): K runs of a pass
// submitted back to back, the queue idle before and after, per run. Without a timestamp pool the overlay shows the
// frame interval only, as gpuTimer.js does without its extension.
import { FrameTimer } from './frameTimer.js';

const SAMPLES = 90;
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r2 = v => v == null ? null : Math.round(v * 100) / 100;
const calls = info => info.render.drawCalls ?? info.render.calls ?? 0;

export class GpuTimer {
  constructor(renderer, { overlay = true } = {}) {
    this.renderer = renderer; this.timer = FrameTimer.for(renderer);
    this.on = true; this.hold = false; this.ext = !!this.timer;
    this.passes = new Map(); this.active = null; this.lastFrameMs = null;
    this.js = []; this.dt = []; this.last = 0; this.t0 = 0; this.n = 0; this.mark = { calls: 0, tris: 0 };
    this.info = renderer.info; this.info.autoReset = false;
    this.el = null; this.shownAt = 0; this.extra = null;
    if (overlay) {
      const el = this.el = document.createElement('pre');
      el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:50;margin:0;padding:4px 6px;font:11px/1.35 ui-monospace,monospace;color:#cfe;background:rgba(0,0,0,0.55);pointer-events:none;white-space:pre';
      document.body.appendChild(el);
    }
  }
  pass(name) { let p = this.passes.get(name); if (!p) this.passes.set(name, p = { ms: [], calls: 0, tris: 0 }); return p; }
  frameStart(now) {
    if (!this.on) return;
    if (this.last) { this.dt.push(now - this.last); if (this.dt.length > SAMPLES) this.dt.shift(); }
    this.last = now; this.t0 = performance.now();
    this.info.reset();
  }
  begin(name) {
    if (!this.on) return;
    if (this.active) this.end();
    this.mark.calls = calls(this.info); this.mark.tris = this.info.render.triangles;
    this.active = { name };
  }
  end() {
    const a = this.active; if (!a) return;
    this.active = null;
    const p = this.pass(a.name); p.calls = calls(this.info) - this.mark.calls; p.tris = this.info.render.triangles - this.mark.tris;
  }
  frameEnd() {
    if (!this.on) return;
    if (this.active) this.end();
    if (!this.timer && this.renderer.backend.trackTimestamp) { this.timer = FrameTimer.for(this.renderer); this.ext = !!this.timer; }   // (three makes its timestamp pool at the first timed pass)
    if (this.timer) {
      this.timer.frameEnd(); this.lastFrameMs = this.timer.lastFrameMs;
      if (this.lastFrameMs != null) { const p = this.pass('frame'); if (p.lastN !== this.timer.frames) { p.lastN = this.timer.frames; p.ms.push(this.lastFrameMs); if (p.ms.length > SAMPLES) p.ms.shift(); } }
    }
    this.js.push(performance.now() - this.t0); if (this.js.length > SAMPLES) this.js.shift();
    this.n++;
    if (this.el && performance.now() - this.shownAt > 500) { this.shownAt = performance.now(); this.el.textContent = this.text(); }
  }
  stats() {
    const passes = {}; let c = 0, tris = 0;
    for (const [name, p] of this.passes) { passes[name] = { ms: r2(median(p.ms)), n: p.ms.length, calls: p.calls, tris: p.tris }; if (name !== 'frame') { c += p.calls; tris += p.tris; } }
    const dt = median(this.dt);
    return { ext: this.ext, webgpu: true, passes, gpuMs: passes.frame?.ms ?? null, timer: this.timer?.stats() ?? null, calls: c, tris, jsMs: r2(median(this.js)), frameMs: r2(dt), fps: dt ? Math.round(1000 / dt) : null };
  }
  text() {
    const s = this.stats(), L = [], fmt = v => v == null ? '  -  ' : v.toFixed(2).padStart(5);
    for (const [name, p] of Object.entries(s.passes)) if (name !== 'frame') L.push(`${name.padEnd(8)} ${String(p.calls).padStart(4)} calls ${(p.tris / 1e6).toFixed(2).padStart(5)} M tris`);
    L.push(s.ext ? `gpu      ${fmt(s.gpuMs)} ms (WebGPU timestamps, busy)` : 'no GPU timer here (WebGPU without timestamps): frame interval only');
    L.push(`js       ${fmt(s.jsMs)} ms   frame ${fmt(s.frameMs)} ms  ${s.fps ?? '-'} fps`);
    if (this.extra) L.push(this.extra());
    return L.join('\n');
  }
  async bench(passes, { k = 8, rounds = 15 } = {}) {
    const dev = this.renderer.backend.device; if (!dev) return { error: 'no WebGPU device' };
    const idle = () => dev.queue.onSubmittedWorkDone(), names = Object.keys(passes), out = {}, sampled = Object.fromEntries(names.map(n => [n, []]));
    const wasHold = this.hold, wasOn = this.on; this.hold = true; this.on = false;
    try {
      for (let r = 0; r < rounds; r++) for (const name of (r % 2 ? [...names].reverse() : names)) {
        const run = passes[name]; run(); await idle();
        const t0 = performance.now(); for (let i = 0; i < k; i++) run(); await idle(); sampled[name].push((performance.now() - t0) / k);
      }
    } finally { this.hold = wasHold; this.on = wasOn; this.info.reset(); }
    for (const name of names) { const s = [...sampled[name]].sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))]; out[name] = { ms: r2(median(s)), iqr: s.length ? r2(q(0.75) - q(0.25)) : null, n: s.length, wall: true }; }
    return out;
  }
}
