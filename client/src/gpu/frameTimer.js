// A frame's GPU time on WebGPURenderer, with gpuTimer.js's meaning (docs/webgpu-port.md, "The switch's plumbing, part c").
// gpuTimer.js times each pass with EXT_disjoint_timer_query_webgl2 and takes their sum as the frame's GPU time
// (lastFrameMs, the adaptive render scale's input: renderScale.js adapt). On WebGPU three writes a begin and an end
// timestamp per render pass (trackTimestamp: true) into its pool's query set; three's own reader
// (resolveTimestampsAsync) sums each pass's (end - begin), and on this tiler a pass's begin is written when the pass is
// taken up, while the passes queued ahead of it still run, so the sum counts the queue (scratch/webgpu-port/README.md).
// This reads the same queries raw, once a frame: frameEnd() resolves the frame's queries into one of a few readback
// buffers (none free: the frame's numbers are dropped) and starts the pool again; when the map lands, per frame:
//   sum   the passes' own durations summed (three's number)
//   span  the first begin to the last end
//   busy  the union of the passes' intervals, each clipped to start no earlier than the previous frame's last end: the
//         time the GPU spent on this frame's passes alone (overlap with the frame before and idle gaps both out)
// lastFrameMs is busy, the number renderScale.js's adapt takes. A frame's numbers land two or three frames later, as
// gpuTimer.js's do. WebGPU with trackTimestamp only (null on the fallback, whose timer queries read 3-5x the wall here).
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r2 = v => v == null ? null : Math.round(v * 100) / 100;

export class FrameTimer {
  static for(renderer, opts) { const B = renderer.backend; return B.isWebGPUBackend && B.timestampQueryPool?.render ? new FrameTimer(renderer, opts) : null; }
  constructor(renderer, { samples = 90, ring = 4 } = {}) {
    const B = renderer.backend, dev = this.dev = B.device; this.pool = B.timestampQueryPool.render;
    const size = this.pool.maxQueries * 8;
    this.resolve = dev.createBuffer({ size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    this.ring = Array.from({ length: ring }, () => ({ buf: dev.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: false }));
    this.samples = samples; this.sum = []; this.span = []; this.busy = []; this.dropped = 0; this.frames = 0;
    this.lastFrameMs = null; this.lastEnd = 0n; this.on = true;
  }
  // after the frame's last render (its passes submitted)
  frameEnd() {
    const P = this.pool, n = P.currentQueryIndex;
    if (!this.on || !n) return;
    const slot = this.ring.find(s => !s.busy);
    if (slot) {
      const enc = this.dev.createCommandEncoder({ label: 'frameTimer' });
      enc.resolveQuerySet(P.querySet, 0, n, this.resolve, 0); enc.copyBufferToBuffer(this.resolve, 0, slot.buf, 0, n * 8);
      this.dev.queue.submit([enc.finish()]);
      slot.busy = true;
      slot.buf.mapAsync(GPUMapMode.READ, 0, n * 8).then(() => { const t = new BigUint64Array(slot.buf.getMappedRange(0, n * 8)).slice(); slot.buf.unmap(); slot.busy = false; this.read(t); },
        () => { slot.busy = false; });
    } else this.dropped++;
    P.currentQueryIndex = 0; P.queryOffsets.clear();
  }
  read(t) {
    const iv = [];
    for (let i = 0; i + 1 < t.length; i += 2) { const a = t[i], b = t[i + 1]; if (a && b && b >= a) iv.push([a, b]); }
    if (!iv.length) return;
    iv.sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0));
    let sum = 0, busy = 0n, lo = iv[0][0], hi = 0n, cur = null;
    for (const [a, b] of iv) {
      sum += Number(b - a); if (b > hi) hi = b;
      const s = a > this.lastEnd ? a : this.lastEnd; if (b <= s) continue;
      if (!cur || s > cur[1]) { if (cur) busy += cur[1] - cur[0]; cur = [s, b]; } else if (b > cur[1]) cur[1] = b;
    }
    if (cur) busy += cur[1] - cur[0];
    if (hi > this.lastEnd) this.lastEnd = hi;
    const push = (A, v) => { A.push(v); if (A.length > this.samples) A.shift(); };
    push(this.sum, sum / 1e6); push(this.span, Number(hi - lo) / 1e6); push(this.busy, Number(busy) / 1e6);
    this.lastFrameMs = Number(busy) / 1e6; this.frames++;
  }
  stats() { return { frames: this.frames, dropped: this.dropped, busy: r2(median(this.busy)), span: r2(median(this.span)), sum: r2(median(this.sum)), last: r2(this.lastFrameMs) }; }
  reset() { this.sum.length = 0; this.span.length = 0; this.busy.length = 0; this.frames = 0; this.dropped = 0; }
  dispose() { this.on = false; this.resolve.destroy(); for (const s of this.ring) if (!s.busy) s.buf.destroy(); }
}
