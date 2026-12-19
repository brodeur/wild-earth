import * as THREE from 'three';

// ?glmips=1, a diagnostic: the cloud noise with the mip levels WebGL2's glGenerateMipmap makes for it (read back from a
// WebGL2 context), in place of three's WebGPU mipmap pass; the clouds' and their shadows' remaining difference from the
// WebGL client is the two mip chains (docs/webgpu-port.md)
export function glMipped(t) {
  const S = t.image.width, src = t.image.data, gl = document.createElement('canvas').getContext('webgl2');
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const mips = [{ data: src, width: S, height: S }];
  for (let l = 1, w = S >> 1; w >= 1; l++, w >>= 1) { const d = new Uint8Array(w * w * 4); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, l); gl.readPixels(0, 0, w, w, gl.RGBA, gl.UNSIGNED_BYTE, d); mips.push({ data: d, width: w, height: w }); }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const m = new THREE.DataTexture(src, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  m.mipmaps = mips; m.generateMipmaps = false; m.wrapS = t.wrapS; m.wrapT = t.wrapT; m.magFilter = t.magFilter; m.minFilter = t.minFilter; m.anisotropy = t.anisotropy; m.needsUpdate = true;
  return m;
}

