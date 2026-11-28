(() => {
  const we = window.__we, A = we.animals, SP = A.speciesList(), f = we.flight, G = we.ground;
  const H = window.__h = window.__h || {};
  const raf = () => new Promise(r => requestAnimationFrame(() => r()));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  H.raf = raf; H.wait = wait;
  H.K = code => SP.findIndex(s => s.code === code);
  H.of = code => A.list.filter(a => SP[a.sp].code === code);
  H.snakes = code => H.of(code).map(a => ({ id: a.id, x: +a.x.toFixed(1), z: +a.z.toFixed(1), st: a.state, vis: +(a.vis ?? 1).toFixed(2), culled: a.culled, hoodT: a.hoodT, hk: a.hk && +a.hk.toFixed(2), d: +Math.hypot(a.x - f.pos.x, a.z - f.pos.z).toFixed(1) }));
  H.enter = code => {
    const c = H.of(code).filter(a => A.playable(a) && !a.culled && (a.vis ?? 1) > 0.5).sort((p, q) => Math.hypot(p.x - f.pos.x, p.z - f.pos.z) - Math.hypot(q.x - f.pos.x, q.z - f.pos.z));
    if (!c[0]) return null;
    return we.spirit.enter(c[0].id) ? c[0].id : null;
  };
  H.down = code => f.keys.add(code); H.up = code => f.keys.delete(code); H.clear = () => f.keys.clear();
  H.tap = async (code, ms = 80) => { f.keys.add(code); await wait(ms); f.keys.delete(code); };
  H.state = () => ({ sp: we.playerSpecies, on: G.on, rig: G.S?.rig, mode: G.mode, v: +G.v.toFixed(3), pos: [f.pos.x, f.pos.y, f.pos.z].map(x => +x.toFixed(2)), yaw: +f.yaw.toFixed(2),
    L: G.sn?.L && +G.sn.L.toFixed(3), hoodOn: G.sn?.hoodOn, hoodK: G.sn?.hoodK && +G.sn.hoodK.toFixed(2), face: G.sn?.face && +G.sn.face.toFixed(2), rise: G.sn?.rear && +G.sn.rear.rise.toFixed(3),
    hud: document.getElementById('gcWhere')?.lastChild?.textContent, size: G.size, body: !!G.body, hood: G.body?.model?.rig?.piv?.hood || null });
  H.cam = we.camera.clone();
  // views of the player's snake: its head end from the side, from the front, from above; of any point
  const headOf = () => { const sn = G.sn, N = sn.nodes; return { x: N[0], y: N[1], z: N[2], yaw: f.yaw, L: sn.L }; };
  H.side = (dist = 0.9, up = 0.25, along = 0.15) => c => { const h = headOf(), rx = Math.cos(h.yaw), rz = -Math.sin(h.yaw), bx = Math.sin(h.yaw), bz = Math.cos(h.yaw), L = h.L;
    const tx = h.x + bx * along * L, tz = h.z + bz * along * L; c.position.set(tx + rx * dist * L, h.y + up * L, tz + rz * dist * L); c.lookAt(tx, h.y + 0.1 * L, tz); };
  H.front = (dist = 0.8, up = 0.2) => c => { const h = headOf(), fx = -Math.sin(h.yaw), fz = -Math.cos(h.yaw), L = h.L; c.position.set(h.x + fx * dist * L, h.y + up * L, h.z + fz * dist * L); c.lookAt(h.x - fx * 0.1 * L, h.y + 0.12 * L, h.z - fz * 0.1 * L); };
  H.quarter = (dist = 0.9, up = 0.35) => c => { const h = headOf(), a = h.yaw + 0.7, L = h.L; c.position.set(h.x - Math.sin(a) * dist * L, h.y + up * L, h.z - Math.cos(a) * dist * L); c.lookAt(h.x + Math.sin(h.yaw) * 0.15 * L, h.y + 0.1 * L, h.z + Math.cos(h.yaw) * 0.15 * L); };
  H.at = (px, py, pz, tx, ty, tz) => c => { c.position.set(px, py, pz); c.lookAt(tx, ty, tz); };
  H.fov = 40;
  const draw = at => { if (at) { const C = H.cam; C.aspect = we.camera.aspect; C.fov = H.fov; C.near = 0.02; C.far = 4000; C.updateProjectionMatrix(); C.up.set(0, 1, 0); at(C); C.updateMatrixWorld(); we.renderer.render(we.scene, C); } else we.renderer.render(we.scene, we.camera); };
  H.montage = async ({ every = 0.25, dur = 6, cols = 4, w = 400, label = () => '', at = null, each = null, title = '' } = {}) => {
    const src = we.renderer.domElement, h = Math.round(w * src.height / src.width), frames = [];
    const t0 = performance.now();
    while ((performance.now() - t0) / 1000 < dur) {
      await raf();
      const t = (performance.now() - t0) / 1000;
      if (each) each(t);
      if (!frames.length || t - frames[frames.length - 1].t >= every) {
        draw(at);
        const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(src, 0, 0, w, h);
        g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.shadowColor = '#000'; g.shadowBlur = 3; g.fillText(`${t.toFixed(2)} s ${label()}`, 6, 16); if (title) g.fillText(title, 6, h - 8); frames.push({ t, c });
      }
    }
    const rows = Math.ceil(frames.length / cols), cv = document.createElement('canvas'); cv.width = cols * w; cv.height = rows * h;
    const g = cv.getContext('2d'); frames.forEach((fr, i) => g.drawImage(fr.c, (i % cols) * w, Math.floor(i / cols) * h));
    window.__shot = cv.toDataURL('image/jpeg', 0.85); return frames.length;
  };
  H.one = (at = null) => { draw(at); window.__shot = we.renderer.domElement.toDataURL('image/jpeg', 0.88); return true; };
  H.shaderErrors = () => we.renderer.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable).map(p => ({ name: p.name, v: (p.diagnostics.vertexShader?.log || '').slice(0, 600), f: (p.diagnostics.fragmentShader?.log || '').slice(0, 300), l: (p.diagnostics.programLog || '').slice(0, 300) }));
  return 'h ok';
})()
