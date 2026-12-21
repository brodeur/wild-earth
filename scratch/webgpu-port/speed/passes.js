// one held frame's render passes on WebGPU (speed lane): each pass's attachments (size, samples, format, load and store ops),
// its draw count, and the copies between passes
(() => {
  const E = GPUCommandEncoder.prototype, b0 = E.beginRenderPass, c0 = E.copyTextureToTexture, d0 = GPURenderPassEncoder.prototype.drawIndexed, d1 = GPURenderPassEncoder.prototype.draw;
  const out = []; let cur = null;
  const att = a => a && { size: a.view?.texture ? undefined : undefined, ...(a.loadOp ? { load: a.loadOp } : {}), ...(a.storeOp ? { store: a.storeOp } : {}), resolve: !!a.resolveTarget, ...(a.depthLoadOp ? { dLoad: a.depthLoadOp, dStore: a.depthStoreOp } : {}) };
  E.beginRenderPass = function (d) { cur = { label: d.label || '', color: (d.colorAttachments || []).map(att), depth: att(d.depthStencilAttachment), draws: 0 }; out.push(cur); return b0.call(this, d); };
  E.copyTextureToTexture = function (s, t, size) { out.push({ copy: [size.width ?? size[0], size.height ?? size[1]] }); return c0.apply(this, arguments); };
  GPURenderPassEncoder.prototype.drawIndexed = function () { if (cur) cur.draws++; return d0.apply(this, arguments); };
  GPURenderPassEncoder.prototype.draw = function () { if (cur) cur.draws++; return d1.apply(this, arguments); };
  try { __xp.frame(); } finally { E.beginRenderPass = b0; E.copyTextureToTexture = c0; GPURenderPassEncoder.prototype.drawIndexed = d0; GPURenderPassEncoder.prototype.draw = d1; }
  return JSON.stringify(out);
})()
