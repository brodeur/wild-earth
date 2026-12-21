// The speed lane's counters (docs/webgpu-port.md, "The speed lane"): evaluated on either page (the game's WebGL client, the
// test page or the entry page on WebGPU). __cnt.once(fn) runs fn (one frame) with every GPU command counted: on WebGPU the
// render passes' draws, pipeline switches, bind-group and vertex-buffer sets, queue writes (calls and bytes) and submits;
// on WebGL draws, program switches, uniform calls, buffer uploads, VAO binds, texture binds. Nothing is kept but counts.
(() => {
  if (window.__cnt) return 'count ok (again)';
  const C = {}, on = { v: false };
  const inc = (k, n = 1) => { if (on.v) C[k] = (C[k] || 0) + n; };
  const wrap = (proto, name, key, bytes) => { if (!proto || !proto[name]) return; const f = proto[name];
    proto[name] = function (...a) { inc(key); if (bytes) inc(key + 'B', bytes(a)); return f.apply(this, a); }; };
  if (window.GPURenderPassEncoder) {
    const R = GPURenderPassEncoder.prototype;
    wrap(R, 'draw', 'draw'); wrap(R, 'drawIndexed', 'draw'); wrap(R, 'drawIndirect', 'draw'); wrap(R, 'drawIndexedIndirect', 'draw');
    wrap(R, 'setPipeline', 'pipe'); wrap(R, 'setBindGroup', 'bind'); wrap(R, 'setVertexBuffer', 'vbuf'); wrap(R, 'setIndexBuffer', 'ibuf');
    wrap(GPUCommandEncoder.prototype, 'beginRenderPass', 'pass');
    wrap(GPUQueue.prototype, 'writeBuffer', 'wbuf', a => (a[4] ?? (a[2].byteLength - (a[3] || 0) * (a[2].BYTES_PER_ELEMENT || 1))));
    wrap(GPUQueue.prototype, 'writeTexture', 'wtex', a => a[1].byteLength);
    wrap(GPUQueue.prototype, 'submit', 'submit');
    wrap(GPUDevice.prototype, 'createBindGroup', 'newBindGroup'); wrap(GPUDevice.prototype, 'createBuffer', 'newBuffer');
  }
  for (const P of [window.WebGL2RenderingContext?.prototype].filter(Boolean)) {
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) wrap(P, n, 'draw');
    wrap(P, 'useProgram', 'pipe'); wrap(P, 'bindVertexArray', 'vao'); wrap(P, 'bindTexture', 'tex');
    for (const n of Object.getOwnPropertyNames(P).filter(n => /^uniform(Matrix)?[1-4]/.test(n))) wrap(P, n, 'uniform');
    wrap(P, 'bufferSubData', 'wbuf', a => a[2]?.byteLength ?? 0); wrap(P, 'bufferData', 'wbuf', a => a[1]?.byteLength ?? 0);
    wrap(P, 'texSubImage2D', 'wtex'); wrap(P, 'texSubImage3D', 'wtex'); wrap(P, 'texImage2D', 'wtex');
  }
  window.__cnt = {
    once(fn) { for (const k in C) delete C[k]; on.v = true; const t0 = performance.now(); try { fn(); } finally { on.v = false; } return { cpuMs: +(performance.now() - t0).toFixed(3), ...C }; },
  };
  return 'count ok';
})()
