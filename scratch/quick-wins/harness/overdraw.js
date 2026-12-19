;(() => { const H = window.__h, we = () => window.__we;
  // the overdraw view: every material counts its fragments that pass the depth test into the stencil, then a colour
  // per count is laid over the frame (1 blue ... 8+ white). spec: renderOrders by tier set (tiers.js), as orders() takes.
  H.overdraw = async (p, q, spec = {}, max = 8) => { const W = we(), r = W.renderer, g = W.gpu, THREE = W.THREE || window.__THREE;
    g.hold = true; H.T = H.T || await import('three'); await H.wait(80); H.setCam(p, q);   // three first: an await between the render and the readback lets the canvas be presented and cleared
    const sets = H.tierSets(), all = [...new Set(Object.values(sets).flat())], savedRO = new Map(all.map(m => [m, m.renderOrder]));
    for (const [k, ro] of Object.entries(spec)) for (const m of sets[k] || []) m.renderOrder = ro;
    const mats = new Map(); W.scene.traverse(o => { if (!o.material) return; for (const m of [].concat(o.material)) if (!mats.has(m)) mats.set(m, [m.stencilWrite, m.stencilFunc, m.stencilZPass, m.stencilRef, m.stencilFuncMask, m.stencilWriteMask]); });
    for (const m of mats.keys()) { m.stencilWrite = true; m.stencilFunc = 519; m.stencilZPass = 7682; m.stencilRef = 0; m.stencilFuncMask = 0xff; m.stencilWriteMask = 0xff; }
    r.render(W.scene, W.camera);
    for (const [m, s] of mats) [m.stencilWrite, m.stencilFunc, m.stencilZPass, m.stencilRef, m.stencilFuncMask, m.stencilWriteMask] = s;
    for (const [m, ro] of savedRO) m.renderOrder = ro;
    const T = H.T; const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new T.Scene(), geo = new T.PlaneGeometry(2, 2);
    const ramp = ['#08306b', '#2171b5', '#41b6c4', '#a1dab4', '#ffffb2', '#fecc5c', '#fd8d3c', '#f03b20', '#ffffff'];
    for (let n = 0; n <= max; n++) { const mat = new T.MeshBasicMaterial({ color: n ? ramp[n - 1] : '#000000', toneMapped: false, depthTest: false, depthWrite: false,
        stencilWrite: true, stencilRef: n, stencilFunc: n === max ? 515 : 514, stencilZPass: 7680, stencilFail: 7680, stencilZFail: 7680 });
      sc.add(new T.Mesh(geo, mat)); }
    const ac = r.autoClear; r.autoClear = false; r.render(sc, cam); r.autoClear = ac;
    // the share of pixels at each count, from a readback of the colours
    const gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const cols = ['#000000', ...ramp.slice(0, max)].map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
    const hist = new Array(max + 1).fill(0); for (let i = 0; i < px.length; i += 16) { let b = 0, bd = 1e9; for (let k = 0; k <= max; k++) { const c = cols[k], d = (px[i] - c[0]) ** 2 + (px[i + 1] - c[1]) ** 2 + (px[i + 2] - c[2]) ** 2; if (d < bd) { bd = d; b = k; } } hist[b]++; }
    const tot = hist.reduce((a, b) => a + b, 0), mean = hist.reduce((a, c, k) => a + c * k, 0) / tot;
    geo.dispose(); sc.children.forEach(m => m.material.dispose());
    return { mean: +mean.toFixed(2), share: hist.map(c => +(c / tot).toFixed(3)) }; };
  return 'overdraw ok'; })()
