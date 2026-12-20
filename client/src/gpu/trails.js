// The herds' trails on the WebGPU renderer (docs/webgpu-port.md, "The switch's plumbing, part a"). The game paints its
// trail field's changed cells into the ground data texture's R channel, level 0, by a raw WebGL draw of points
// (animals.js paintTrails: one point per FCELL m cell, only red written, the texture's other channels untouched, three's
// GL state reset after). The texture lives on the GPU alone in the game (gpuUpload.js bands it up and drops the CPU
// copy), so a writer has to draw into it on the GPU too. This one does the same draw on either backend of three's
// WebGPURenderer, into the GPU texture three made for the texture object:
// - WebGPU: a render pass of its own on a view of level 0 (three gives every uncompressed texture RENDER_ATTACHMENT
//   usage), a quad per cell (WebGPU draws a point one pixel wide), the colour target's writeMask RED, loadOp 'load',
//   submitted on the device's queue between three's own submits. Rows: the texture's data row j is the GL draw's
//   window row j from the bottom and WebGPU's from the top, so y is flipped.
// - the WebGL2 fallback: the game's own program and draw on the backend's context, then renderer.resetState() (three's
//   WebGL backend resets its state cache there, as WebGLRenderer.resetState does for the game).
// trailCells(F, tileSize, W) is paintTrails' CPU part as the game has it (the cells' centres in texels and their values);
// paintTrails(F, writer, tex, tileSize) is the whole of it with a writer in place of the GL calls.
import { FCELL } from '../herdField.js';

// animals.js paintTrails' cell list: per dirty cell its centre in texels and its value (rows south to north, as the
// texture's), the dirty set cleared
export function trailCells(F, tileSize, W) {
  const tx = tileSize / W, per = FCELL / tx, n = F.trailDirty.size, buf = new Float32Array(n * 3); let o = 0;
  for (const k of F.trailDirty) {
    const i = k % F.N, j = Math.floor(k / F.N), T = F.T(k);
    buf[o++] = (i + 0.5) * per; buf[o++] = (j + 0.5) * per; buf[o++] = T > 6 ? Math.min(125, 8 + T * 0.46) / 255 : 0;
  }
  F.trailDirty.clear();
  return { buf, n, ps: Math.max(1, Math.round(per)) };
}

const WGSL = /* wgsl */`
struct U { size: vec2f, ps: f32, pad: f32 };
@group(0) @binding(0) var<uniform> u: U;
struct O { @builtin(position) pos: vec4f, @location(0) v: f32 };
const C = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) p: vec2f, @location(1) v: f32) -> O {
  let q = p + C[vi] * (0.5 * u.ps);
  var o: O; o.pos = vec4f(q.x / u.size.x * 2.0 - 1.0, 1.0 - q.y / u.size.y * 2.0, 0.0, 1.0); o.v = v; return o;
}
@fragment fn fs(i: O) -> @location(0) vec4f { return vec4f(i.v, 0.0, 0.0, 1.0); }`;

export class TrailWriter {
  constructor(renderer) { this.renderer = renderer; this.webgpu = !!renderer.backend.isWebGPUBackend; this.paints = 0; this.cells = 0; }
  // the GPU texture three holds for t (made now if three has not uploaded it yet)
  gpuTexture(t) {
    const R = this.renderer, B = R.backend;
    let d = B.get(t);
    if (!(this.webgpu ? d.texture : d.textureGPU)) { R.initTexture(t); d = B.get(t); }
    return this.webgpu ? d.texture : d.textureGPU;
  }
  // write the cells ({ buf, n, ps } from trailCells) into t's level 0, red only; W, H its level 0 size
  paint(t, { buf, n, ps }, W, H) {
    if (!n) return;
    const g = this.gpuTexture(t); if (!g) return;
    if (this.webgpu) this.paintWebGPU(g, buf, n, ps, W, H); else this.paintGL(g, buf, n, ps, W, H);
    this.paints++; this.cells += n;
  }
  paintWebGPU(g, buf, n, ps, W, H) {
    const dev = this.renderer.backend.device;
    if (!this.P || this.P.format !== g.format) {
      const mod = dev.createShaderModule({ code: WGSL });
      const pipeline = dev.createRenderPipeline({ layout: 'auto',
        vertex: { module: mod, entryPoint: 'vs', buffers: [{ arrayStride: 12, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }, { shaderLocation: 1, offset: 8, format: 'float32' }] }] },
        fragment: { module: mod, entryPoint: 'fs', targets: [{ format: g.format, writeMask: GPUColorWrite.RED }] },
        primitive: { topology: 'triangle-list' } });
      const ub = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.P = { format: g.format, pipeline, ub, bind: dev.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ub } }] }), vb: null, cap: 0, views: new WeakMap() };
    }
    const P = this.P;
    if (P.cap < buf.byteLength) { P.vb?.destroy(); P.cap = Math.max(buf.byteLength, 4096); P.vb = dev.createBuffer({ size: P.cap, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); }
    dev.queue.writeBuffer(P.vb, 0, buf);
    dev.queue.writeBuffer(P.ub, 0, new Float32Array([W, H, ps, 0]));
    let view = P.views.get(g); if (!view) P.views.set(g, view = g.createView({ baseMipLevel: 0, mipLevelCount: 1 }));
    const enc = dev.createCommandEncoder({ label: 'trails' });
    const pass = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }] });
    pass.setPipeline(P.pipeline); pass.setBindGroup(0, P.bind); pass.setVertexBuffer(0, P.vb, 0, buf.byteLength); pass.draw(6, n); pass.end();
    dev.queue.submit([enc.finish()]);
  }
  // the game's own program and draw (animals.js paintTrails), on the fallback's context
  paintGL(glTex, buf, n, ps, W, H) {
    const R = this.renderer, gl = R.backend.gl;
    const P = this.G ||= (() => {
      const vs = `#version 300 es
        in vec2 p; in float v; uniform vec2 size; uniform float ps; out float vv;
        void main() { vv = v; gl_PointSize = ps; gl_Position = vec4(p / size * 2.0 - 1.0, 0.0, 1.0); }`;
      const fs = `#version 300 es
        precision mediump float; in float vv; out vec4 o; void main() { o = vec4(vv, 0.0, 0.0, 1.0); }`;
      const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); return x; };
      const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
      return { pr, vao: gl.createVertexArray(), buf: gl.createBuffer(), fb: gl.createFramebuffer(), size: gl.getUniformLocation(pr, 'size'), ps: gl.getUniformLocation(pr, 'ps'), lp: gl.getAttribLocation(pr, 'p'), lv: gl.getAttribLocation(pr, 'v') };
    })();
    if (!P) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, P.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glTex, 0);
    if (P.okFor !== glTex) P.okFor = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE ? glTex : null;
    if (P.okFor === glTex) {
      gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
      gl.colorMask(true, false, false, false);
      gl.useProgram(P.pr); gl.uniform2f(P.size, W, H); gl.uniform1f(P.ps, ps);
      gl.bindVertexArray(P.vao); gl.bindBuffer(gl.ARRAY_BUFFER, P.buf); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(P.lp); gl.vertexAttribPointer(P.lp, 2, gl.FLOAT, false, 12, 0);
      gl.enableVertexAttribArray(P.lv); gl.vertexAttribPointer(P.lv, 1, gl.FLOAT, false, 12, 8);
      gl.drawArrays(gl.POINTS, 0, n);
      gl.bindVertexArray(null);
    }
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.colorMask(true, true, true, true);
    R.resetState();
  }
  // level 0's red channel read back (the harness's check): a Uint8Array of W x H, rows as the texture's data
  async readRed(t, W, H) {
    const g = this.gpuTexture(t), out = new Uint8Array(W * H);
    if (this.webgpu) {
      const dev = this.renderer.backend.device, bpr = Math.ceil(W * 4 / 256) * 256;
      const b = dev.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const enc = dev.createCommandEncoder(); enc.copyTextureToBuffer({ texture: g, mipLevel: 0 }, { buffer: b, bytesPerRow: bpr }, { width: W, height: H }); dev.queue.submit([enc.finish()]);
      await b.mapAsync(GPUMapMode.READ); const a = new Uint8Array(b.getMappedRange());
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) out[j * W + i] = a[j * bpr + i * 4];
      b.unmap(); b.destroy();
    } else {
      const R = this.renderer, gl = R.backend.gl, fb = gl.createFramebuffer(), px = new Uint8Array(W * H * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g, 0);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); R.resetState();
      for (let i = 0; i < W * H; i++) out[i] = px[i * 4];
    }
    return out;
  }
}

// animals.js paintTrails with a writer: the ground data texture (groundUniforms.roads.value) and its level 0 size as the
// game reads them, every dirty cell written
export function paintTrails(F, writer, tex, tileSize) {
  if (!F || !F.trailDirty.size || !tex) return 0;
  const from = tex.userData?.banded?.from, W = from?.image?.width || tex.image?.width, H = from?.image?.height || tex.image?.height;
  if (!W || !H) { F.trailDirty.clear(); return 0; }
  const c = trailCells(F, tileSize, W); writer.paint(tex, c, W, H); return c.n;
}
// a weighted sum of a level's red bytes (the harness compares the game's and the page's whole level 0)
export const redSum = a => { let t = 0; for (let i = 0; i < a.length; i++) t += a[i] * (1 + (i % 251)); return t; };
