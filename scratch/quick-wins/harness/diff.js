;(() => { const H = window.__h, we = () => window.__we;
  // render the frozen pose once per variant (orders), grab the canvas, compare to the first
  H.grab = () => { const c = we().renderer.domElement, d = document.createElement('canvas'); d.width = c.width; d.height = c.height; const x = d.getContext('2d'); x.drawImage(c, 0, 0); return x.getImageData(0, 0, d.width, d.height).data; };
  H.diffOrders = async (p, q, variants) => { const W = we(), r = W.renderer; W.gpu.hold = true; await H.wait(50); H.setCam(p, q);
    const sets = H.tierSets(), all = [...new Set(Object.values(sets).flat())], saved = new Map(all.map(m => [m, m.renderOrder])), imgs = {};
    for (const [name, spec] of Object.entries(variants)) { for (const [k, ro] of Object.entries(spec)) for (const m of sets[k] || []) m.renderOrder = ro; W.rscale.begin(); W.spirit.render(r, W.scene, W.camera); W.rscale.endScene(); W.rscale.present(); imgs[name] = H.grab(); for (const [m, ro] of saved) m.renderOrder = ro; }
    const names = Object.keys(imgs), a = imgs[names[0]], out = {};
    for (const n of names.slice(1)) { const b = imgs[n]; let sum = 0, big = 0, mx = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); sum += d; if (d > 24) big++; if (d > mx) mx = d; } out[n] = { mean: +(sum / (a.length / 4)).toFixed(3), over24: big, max: mx }; }
    return out; };
  return 'diff ok'; })()
