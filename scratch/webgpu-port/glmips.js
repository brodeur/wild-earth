// Evaluated in client/webgpu_fn_test.html: the cloud noise's mip levels 1-3 as WebGL2's glGenerateMipmap makes them
// (read back through a framebuffer), against 2x2 box filters with different roundings made from level 0 and from
// the level above; prints the share of texels each candidate gets exactly.
(async () => {
  const { Atmosphere, uniforms } = await import(new URL('src/atmosphere.js', location.href).href);
  new Atmosphere({ heights: { at: () => 0 }, size: 10000 });
  const t = uniforms.cloudNoise.value, S = t.image.width, src = t.image.data.slice();
  const gl = document.createElement('canvas').getContext('webgl2');
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const lv = [src];
  for (let l = 1; l <= 3; l++) { const w = S >> l, d = new Uint8Array(w * w * 4); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, l); gl.readPixels(0, 0, w, w, gl.RGBA, gl.UNSIGNED_BYTE, d); lv.push(d); }
  const down = (s, W, f) => { const w = W >> 1, d = new Float64Array(w * w * 4); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) { const i = ((2 * y) * W + 2 * x) * 4 + c; d[(y * w + x) * 4 + c] = f(s[i], s[i + 4], s[i + W * 4], s[i + W * 4 + 4]); } return d; };
  const avg = (a, b, c, d) => (a + b + c + d) / 4;
  const out = {};
  const eq0 = (a, g) => { let k = 0; for (let i = 0; i < g.length; i++) if (a[i] === g[i]) k++; return +(k / g.length).toFixed(4); };
  // candidates: chained rounding; float chain from level 0 (sRGB-free); float chain then round per level
  let chainR = src, flt = Float64Array.from(src);
  for (let l = 1; l <= 3; l++) {
    const W = S >> (l - 1);
    chainR = Uint8Array.from(down(chainR, W, avg), v => Math.round(v));
    flt = down(flt, W, avg);
    const fR = Uint8Array.from(flt, v => Math.round(v)), fF = Uint8Array.from(flt, v => Math.floor(v));
    const g = lv[l], n = g.length, eq = a => { let k = 0, mx = 0; for (let i = 0; i < n; i++) { if (a[i] === g[i]) k++; mx = Math.max(mx, Math.abs(a[i] - g[i])); } return [+(k / n).toFixed(4), mx]; };
    const f32 = (a, b, c, d) => { const F = Math.fround, k = F(1 / 255); const v = F(F(F(F(a * k) + F(b * k)) + F(F(c * k) + F(d * k))) * F(0.25)); return F(v * 255); };
    const half = (a, b, c, d) => { const F = Math.fround, k = F(1 / 255); const v = F(F(F(a * k) + F(b * k)) * 0.5), w = F(F(F(c * k) + F(d * k)) * 0.5); return F(F(F(v + w) * 0.5) * 255); };
    const t32 = Uint8Array.from(down(lv[l - 1], W, f32), v => Math.round(v)), th = Uint8Array.from(down(lv[l - 1], W, half), v => Math.round(v));
    const tEven = Uint8Array.from(down(lv[l - 1], W, avg), v => { const f = Math.floor(v); return v - f === 0.5 ? f + (f & 1) : Math.round(v); });
    out['L' + l + 'fromGL'] = { f32: eq0(t32, lv[l]), half: eq0(th, lv[l]), even: eq0(tEven, lv[l]) };
    out['L' + l] = { chainRound: eq(chainR), floatRound: eq(fR), floatFloor: eq(fF), sample: [g[0], g[1], g[2], g[3], flt[0].toFixed(2), flt[1].toFixed(2)] };
  }
  return JSON.stringify(out);
})()
