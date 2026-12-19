// Evaluated in client/webgpu_fn_test.html: how each renderer turns a shader's float into the canvas's 8 bits. Columns
// of 100.0 + k/8 (k = 0..7) levels, drawn with 4x MSAA as the client draws, read back from the canvas.
(async () => {
  const THREE = await import('three'), WG = await import('three/webgpu'), TSL = await import('three/tsl');
  const out = {}, W = 8;
  const read = async (cv) => { const c = document.createElement('canvas'); c.width = W; c.height = 1; const x = c.getContext('2d'); x.drawImage(cv, 0, 0); return Array.from(x.getImageData(0, 0, W, 1).data).filter((_, i) => i % 4 === 0); };
  {
    const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(W, 1); r.outputColorSpace = THREE.LinearSRGBColorSpace;
    const m = new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(vec3((100.0 + floor(gl_FragCoord.x) / 8.0) / 255.0), 1.0); }' });
    const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
    r.render(s, new THREE.OrthographicCamera()); out.webgl = await read(r.domElement); r.dispose();
  }
  for (const gl of [false, true]) {
    const r = new WG.WebGPURenderer({ antialias: true, forceWebGL: gl }); await r.init(); r.setSize(W, 1); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
    const m = new WG.MeshBasicNodeMaterial(); m.vertexNode = TSL.vec4(TSL.positionGeometry.xy, 0, 1);
    m.outputNode = TSL.vec4(TSL.vec3(TSL.floor(TSL.screenCoordinate.x).div(8).add(100).div(255)), 1);
    const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
    r.render(s, new THREE.OrthographicCamera()); out[gl ? 'fallback' : 'webgpu'] = await read(r.domElement); r.dispose();
  }
  return JSON.stringify(out);
})()
