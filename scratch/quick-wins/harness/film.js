;(() => { const H = window.__h, we = () => window.__we;
  // film the wind at a held pose: the wind's strength and time pinned, n frames dt s apart, sway on or off for the
  // impostors (off: swayPx 0, which fades their lean to nothing). Returns the motion between consecutive frames
  // (mean abs change per pixel, by rows of the frame in bands) and keeps a motion map (max change x gain) and the frames.
  H.film = async (p, q, { ws = 1.58, t0 = 100, dt = 0.25, n = 5, sway = true, gain = 6 } = {}) => {
    const W = we(), r = W.renderer, wind = (await import('/client/src/wind.js')).windUniforms, far = W.far;
    W.gpu.hold = true; await H.wait(80); H.setCam(p, q);
    const saved = { t: wind.time.value, ws: wind.windStrength.value }, obr = far.sectors.map(m => m.onBeforeRender);
    if (!sway) for (const m of far.sectors) m.onBeforeRender = () => { far.uniforms.swayPx.value = 0; };
    wind.windStrength.value = ws;
    const frames = [];
    for (let i = 0; i < n; i++) { wind.time.value = t0 + i * dt; W.spirit.render(r, W.scene, W.camera); frames.push(H.grab()); }
    far.sectors.forEach((m, i) => { m.onBeforeRender = obr[i]; }); wind.time.value = saved.t; wind.windStrength.value = saved.ws;
    const c = r.domElement, w = c.width, h = c.height, mx = new Float32Array(w * h), bands = 12, band = new Float64Array(bands);
    let sum = 0;
    for (let i = 1; i < n; i++) { const a = frames[i - 1], b = frames[i]; for (let k = 0, j = 0; k < a.length; k += 4, j++) { const d = (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2])) / 3; if (d > mx[j]) mx[j] = d; sum += d; band[Math.floor(Math.floor(j / w) * bands / h)] += d; } }
    const per = (n - 1) * w * h / bands;
    const d = document.createElement('canvas'); d.width = w; d.height = h; const x = d.getContext('2d'), img = x.createImageData(w, h);
    const f0 = frames[0];
    for (let j = 0; j < w * h; j++) { const m = Math.min(255, mx[j] * gain), g = (f0[j * 4] + f0[j * 4 + 1] + f0[j * 4 + 2]) / 9; img.data[j * 4] = Math.max(g, m); img.data[j * 4 + 1] = Math.max(g, m * 0.55); img.data[j * 4 + 2] = g; img.data[j * 4 + 3] = 255; }
    x.putImageData(img, 0, 0); H.motionMap = d.toDataURL('image/jpeg', 0.85);
    const fd = document.createElement('canvas'); fd.width = w; fd.height = h; const fx = fd.getContext('2d'); H.filmFrames = frames.map(fr => { const im = fx.createImageData(w, h); im.data.set(fr); for (let k = 3; k < fr.length; k += 4) im.data[k] = 255; fx.putImageData(im, 0, 0); return fd.toDataURL('image/jpeg', 0.92); });
    W.gpu.hold = false;
    return { mean: +(sum / ((n - 1) * w * h)).toFixed(3), bands: Array.from(band, v => +(v / per).toFixed(3)) };
  };
  return 'film ok'; })()
