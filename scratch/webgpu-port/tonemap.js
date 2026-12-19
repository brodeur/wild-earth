// Evaluated in client/webgpu_fn_test.html: the same linear colours through each renderer's ACES and sRGB encode at an
// exposure of 1.1646, onto 4x-MSAA canvases (the WebGL client's chunk shaders' tonemapping and colorspace includes;
// the port's renderOutput in the material, or with __OURS its own gpu/output.js clientOutput). 256 columns from 0 to 2 in linear light; the differences in levels.
(async (TM, CS) => {
  const THREE = await import('three'), WG = await import('three/webgpu'), TSL = await import('three/tsl'), OUT = await import(new URL('src/gpu/output.js', location.href).href);
  const W = 256, E = globalThis.__E ?? 1.1646395079758094, out = {};
  const read = cv => { const c = document.createElement('canvas'); c.width = W; c.height = 1; const x = c.getContext('2d'); x.drawImage(cv, 0, 0); return Array.from(x.getImageData(0, 0, W, 1).data).filter((_, i) => i % 4 === 1); };
  {
    const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(W, 1); r.toneMapping = TM ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; r.outputColorSpace = CS ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace; r.toneMappingExposure = E;
    const m = new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: '#define TMV ' + (TM ? 1 : 0) + '\nvoid main(){ gl_FragColor = vec4(vec3(0.2, floor(gl_FragCoord.x) / (TMV == 1 ? 128.0 : 256.0), 0.5), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
    r.render(s, new THREE.OrthographicCamera()); out.webgl = read(r.domElement); r.dispose();
  }
  {
    const r = new WG.WebGPURenderer({ antialias: true }); await r.init(); r.setSize(W, 1); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMappingExposure = E;
    const m = new WG.MeshBasicNodeMaterial(); m.vertexNode = TSL.vec4(TSL.positionGeometry.xy, 0, 1);
    m.outputNode = globalThis.__OURS ? OUT.clientOutput(TSL.vec4(0.2, TSL.floor(TSL.screenCoordinate.x).div(128), 0.5, 1)) : TSL.renderOutput(TSL.vec4(0.2, TSL.floor(TSL.screenCoordinate.x).div(TM ? 128 : 256), 0.5, 1), TM ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping, CS ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace);
    const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
    r.render(s, new THREE.OrthographicCamera()); out.webgpu = read(r.domElement); r.dispose();
  }
  const d = out.webgpu.map((v, i) => v - out.webgl[i]);
  return JSON.stringify({ plus: d.filter(v => v > 0).length, minus: d.filter(v => v < 0).length, max: Math.max(...d.map(Math.abs)), firstDiffs: d.map((v, i) => v ? [i, out.webgl[i], out.webgpu[i]] : null).filter(Boolean).slice(0, 12) });
})(globalThis.__TM ?? true, globalThis.__CS ?? true)
