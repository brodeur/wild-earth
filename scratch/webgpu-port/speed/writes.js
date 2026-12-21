// one held frame's queue writes on WebGPU, each with its size and the function names on its stack (speed lane)
(() => {
  const Q = GPUQueue.prototype, w0 = Q.writeBuffer, out = [];
  let cur = null;
  const ro0 = __wg.renderer._renderObjectDirect;
  __wg.renderer._renderObjectDirect = function (object, material, ...a) { cur = (material.name || material.type) + ' | ' + (object.name || object.type); return ro0.call(this, object, material, ...a); };
  Q.writeBuffer = function (buf, off, data, dOff, size) {
    const n = size ?? (data.byteLength - (dOff || 0) * (data.BYTES_PER_ELEMENT || 1));
    const st = (new Error().stack || '').split('\n').slice(2, 9).map(l => (l.trim().match(/at (\S+)/) || [])[1]).filter(Boolean).join('<');
    out.push({ n, st, obj: cur, data: data.constructor.name });
    return w0.call(this, buf, off, data, dOff, size);
  };
  try { __xp.frame(); } finally { Q.writeBuffer = w0; __wg.renderer._renderObjectDirect = ro0; }
  const by = {}; for (const e of out) { const k = e.st.split('<').slice(0, 3).join('<') + ' @ ' + e.obj; (by[k] ||= { calls: 0, bytes: 0 }).calls++; by[k].bytes += e.n; }
  return JSON.stringify({ calls: out.length, bytes: out.reduce((a, e) => a + e.n, 0), by }, null, 0);
})()
