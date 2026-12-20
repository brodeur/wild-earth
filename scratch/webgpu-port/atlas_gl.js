// Evaluated in the WebGL client after state.js's prep (grass.sh PART=atlas): every mip level of grass's card atlas read back
// (a framebuffer per level) and stashed in the Cache API ('wg-atlas', same origin as the WebGPU page, which compares its own
// against it: atlas_wg.js); returns the levels' sizes and byte sums
(async () => {
  const W = __we, G = W.grass, tex = G.atlas.texture, r = W.renderer, gl = r.getContext(), t = r.properties.get(tex).__webglTexture;
  const Wd = tex.image.width, H = tex.image.height, levels = Math.floor(Math.log2(Math.max(Wd, H))) + 1, parts = [], sums = [];
  const fb = gl.createFramebuffer(), prev = gl.getParameter(gl.FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  for (let L = 0; L < levels; L++) { const w = Math.max(1, Wd >> L), h = Math.max(1, H >> L), a = new Uint8Array(w * h * 4);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, L); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); parts.push(a);
    let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; sums.push(s); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, prev); gl.deleteFramebuffer(fb);
  const c = await caches.open('wg-atlas'); await c.put('/atlas', new Response(new Blob(parts)));
  return JSON.stringify({ size: [Wd, H], levels, sums, key: G.bakeKey });
})()
