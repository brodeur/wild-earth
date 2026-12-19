// Evaluated in client/webgpu_fn_test.html: how each renderer's mip generation filters an sRGB texture. A 64x64 sRGB
// checker of 0 and 255 (texels alternating); level 1 and beyond average them: in linear light that is 0.5 (the right
// answer), in the encoded values it is 128/255, which decodes to 0.216. Read back at levels 0..3 into a float target.
(async () => {
  const THREE = await import('three'), WG = await import('three/webgpu'), TSL = await import('three/tsl');
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = (x + y) % 2 ? 255 : 0, i = (y * N + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  const mk = () => { const t = new THREE.DataTexture(d.slice(), N, N); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const out = {};
  { // WebGL
    const r = new THREE.WebGLRenderer(); const rt = new THREE.WebGLRenderTarget(4, 1, { type: THREE.FloatType });
    const m = new THREE.ShaderMaterial({ uniforms: { t: { value: mk() } }, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D t; void main(){ float l = floor(gl_FragCoord.x); gl_FragColor = textureLod(t, vec2(0.25, 0.25), l); }' });
    const s = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
    r.setRenderTarget(rt); r.render(s, new THREE.Camera()); const a = new Float32Array(16); r.readRenderTargetPixels(rt, 0, 0, 4, 1, a);
    out.webgl = [0, 1, 2, 3].map(i => +a[i * 4].toFixed(4)); r.dispose();
  }
  for (const gl of [false, true]) {
    const r = new WG.WebGPURenderer({ forceWebGL: gl }); await r.init();
    const rt = new WG.RenderTarget(4, 1, { type: THREE.FloatType });
    const t = mk(), m = new WG.MeshBasicNodeMaterial();
    m.vertexNode = TSL.vec4(TSL.positionGeometry.xy, 0, 1);
    m.fragmentNode = TSL.texture(t, TSL.vec2(0.25, 0.25)).level(TSL.floor(TSL.screenCoordinate.x));
    const s = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
    r.setRenderTarget(rt); r.render(s, new THREE.OrthographicCamera()); const a = await r.readRenderTargetPixelsAsync(rt, 0, 0, 4, 1);
    out[gl ? 'webgpuFallback' : 'webgpu'] = [0, 1, 2, 3].map(i => +a[i * 4].toFixed(4)); r.dispose();
  }
  return JSON.stringify(out);
})()
