// Chamber verification harness (2026-11-27, the burrow-chamber lane; not part of the client). Load after the world is up:
// (with no window the pane draws no frames: boot from a copy of client/index.html with <base href="/client/"> and
// scratch/raf_shim.js loaded first, as /scratch/chamber.html?skip=1&net=0&tile=utm10n_680_4280&as=vole; never commit that page.
// Captures go to a small server on 127.0.0.1:8795 that writes each POSTed data URL to scratch/burrow-chamber/.)
//   const s = document.createElement('script'); s.src = '/scratch/chamber_harness.js?v=' + Date.now(); document.head.append(s);
// __cb.be(code, x, z): become that species there; __cb.hold(keys, s): hold key codes for s seconds; __cb.dig(s, yaw, aim):
// hold Q with the heading and the arrows' slope; __cb.den(dx, dz): take the den's silhouette out and aim it at the ground
// dx, dz from the body (place: click it); __cb.denPlace(); __cb.cam(p, t, fov): hold the camera (null: the game's own);
// __cb.eye(on, back, up): the camera at the animal's own eye inside the chamber (the body hidden, the dirt drawn, the
// underground view's pass off, a lamp at the eye as the walls have no light of their own down there); __cb.save(name): the canvas
// after the next draw to the capture server (127.0.0.1:8795); __cb.st(): where things stand.
window.__cb = (() => {
  const we = window.__we, D = window.__weDig, G = we.ground, wait = ms => new Promise(r => setTimeout(r, ms));
  const save = (name, q = 0.85) => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => { const u = we.renderer.domElement.toDataURL('image/jpeg', q); fetch('http://127.0.0.1:8795/' + name, { method: 'POST', body: u }).then(r => res(r.ok ? name : 'fail'), () => res('fail')); })));
  G._uc ||= G.updateCamera; D._xray ||= D.xray; D.carve._vis ||= D.carve.visPass;
  let hold0 = null, lamp = null;
  D._upd ||= D.update; D.update = function (dt) { D._upd.call(this, dt); if (lamp) { const k = Math.min(7, D.u.lightN.value); D.u.lights.value[k].set(...lamp); D.u.lightN.value = k + 1; D.u.skyK.value = 1; } };
  function cam(p, t, fov) {
    if (!p) { G.updateCamera = G._uc; return; }
    hold0 = { p, t, fov };
    G.updateCamera = function (...a) { G._uc.apply(this, a); const c = we.camera, h = typeof hold0.p === 'function' ? hold0.p() : hold0; c.position.set(...h.p); c.up.set(0, 1, 0); c.lookAt(...h.t); if (h.fov && c.fov !== h.fov) { c.fov = h.fov; c.updateProjectionMatrix(); } c.near = 0.004; c.updateProjectionMatrix(); c.updateMatrixWorld(); };
  }
  // the animal's own eye: `up` of the body's height over the floor, `back` m behind the nose, looking the way it faces (yawOff, pitch)
  function eye(on, o = {}) {
    const m = G.body?.mesh;
    if (!on) { cam(null); D.xray = D._xray; D.carve.visPass = D.carve._vis; if (m) m.visible = true; lamp = null; return; }
    const up = o.up ?? 0.05, back = o.back ?? 0, yo = o.yaw ?? 0, pitch = o.pitch ?? 0, fov = o.fov ?? 75;
    D.xray = () => {}; D.carve.visPass = function () { for (const R of this.regions.values()) if (R.mesh) { R.mesh.visible = true; R.xmesh.visible = false; } };
    if (m && !o.body) m.visible = false;
    hold0 = { p: () => { const f = we.flight, P = f.pos, y = f.yaw + yo, fx = -Math.sin(y), fz = -Math.cos(y), e = [P.x - fx * back, P.y + up, P.z - fz * back];
      lamp = [e[0] - fx * 0.02, e[1] + (o.lampUp ?? 0.01), e[2] - fz * 0.02, o.light ?? 0.12]; if (m) m.visible = !!o.body;   // a lamp at the eye: one more of the walls' own lights (lit by the normal, so the lumps read), set after dig's update
      return { p: e, t: [e[0] + fx * Math.cos(pitch), e[1] + Math.sin(pitch), e[2] + fz * Math.cos(pitch)], fov }; } };
    G.updateCamera = function (...a) { G._uc.apply(this, a); const c = we.camera, h = hold0.p(); c.position.set(...h.p); c.up.set(0, 1, 0); c.lookAt(...h.t); c.fov = h.fov; c.near = 0.004; c.updateProjectionMatrix(); c.updateMatrixWorld(); };
  }
  function go(x, z) { if (G.herd) { we.animals.pilot(G.herd.g, null); G.herd = null; } G.place(x, z); return G.code; }   // the body there (entered by ?as=)
  function be(code, x, z) { G.setOn(true, code); if (G.herd) { we.animals.pilot(G.herd.g, null); G.herd = null; } G.place(x, z); return G.code; }
  async function hold(keys, s) { const K = we.flight.keys; for (const k of keys) K.add(k); await wait(s * 1000); for (const k of keys) K.delete(k); }
  async function dig(s, yaw, aim) { const f = we.flight; if (yaw != null) f.yaw = yaw; if (aim != null) { D.keyAim = aim; D.keyOp = f.orbitPitch || 0; } await hold(['KeyQ'], s); }
  function den(dx = 0, dz = 0) {
    const P = we.flight.pos, x = P.x + dx, z = P.z + dz, v = new we.camera.position.constructor(x, D.groundY(x, z), z).project(we.camera);
    if (!D.dens.placing) D.dens.press(); D.dens.mouse.set(v.x, v.y); D.dens.aim();
    const p = D.dens.placing; return p ? { ok: p.ok, at: p.at?.id, c: [p.c.x, p.c.y, p.c.z].map(n => +n.toFixed(3)) } : null;
  }
  function denPlace() { D.dens.place(); return st(); }
  function st() {
    const C = D.carve, T = D.tun, P = we.flight.pos, w = D.world;
    return { code: G.code, mode: G.mode, hud: T ? D.hudText() : '', tun: T ? { a: T.a, b: T.b, t: +T.t.toFixed(3), free: !!T.free } : null, pos: [P.x, P.y, P.z].map(v => +v.toFixed(3)), yaw: +we.flight.yaw.toFixed(2),
      nodes: w.nodes.length, segs: w.segs.length, rooms: w.nodes.filter(n => n.room).map(n => ({ id: n.id, r: +n.r.toFixed(3), k: n.den?.k, x: +n.x.toFixed(3), y: +n.y.toFixed(3), z: +n.z.toFixed(3) })),
      chunks: C.chunks.size, busy: C.busy.size, dirty: C.dirty.size, jobs: C.stats.jobs, workerMs: +C.stats.workerMs.toFixed(1), tris: C.counts().tris, sq: D.squeeze ? [+D.squeeze.x.toFixed(2), +D.squeeze.y.toFixed(2)] : null };
  }
  // the body straight into a finished room (the walk in is checked apart), free on its floor
  async function into(id, dx = 0, dz = 0) { const n = D.node(id), S = D.shapeOf(n); go(n.x, n.z); await wait(300); G.mode = 'tunnel'; D.tun = { a: n.id, b: n.id, t: 1, prev: -1 }; we.flight.pos.set(n.x + dx, S.yF, n.z + dz); G.v = 0; await wait(900); return !!D.tun?.free; }
  // The walking's own logic at a steady 60 steps a second with no frames drawn (the pane's frame rate under load is 5 to
  // 20): `laps` round room id along its wall (the heading the wall's tangent turned `lean` into the wall: 0.15 is 8.5
  // degrees), then for each doorway: from the middle straight at it with W (how many steps until the body is on its
  // tunnel), 25 steps on, then S until it is free in the room again.
  async function check(id, { laps = 2, leans = [0, 0.15], r0 = 0.5 } = {}) {
    const n = D.node(id), S = D.shapeOf(n), f = we.flight; window.__rafPause = true; await wait(120);
    const out = { laps: [], doors: [] }, k = { ...G.input(), fwd: 1, turn: 0 }, kb = { ...k, fwd: -1 }, dt = 1 / 60;
    try {
      for (const lean of leans) {
        if (!D.tun?.free) D.goFree(n); f.pos.x = n.x + r0 * S.a2; f.pos.z = n.z; G.v = 0;
        let swept = 0, last = null, cap = null, rmin = 9, rmax = 0, ymin = 9, ymax = -9;
        for (let i = 0; i < 4000 && swept < laps * 2 * Math.PI; i++) {
          const P = f.pos, dx = P.x - n.x, dz = P.z - n.z, a = Math.atan2(dz, dx); f.yaw = Math.atan2(Math.sin(a) - lean * Math.cos(a), -Math.cos(a) - lean * Math.sin(a));
          if (last !== null) { const d = a - last; swept += Math.atan2(Math.sin(d), Math.cos(d)); } last = a;
          D.tunnelStep(dt, k, false); if (!D.tun.free) { cap = [dx, dz].map(v => +v.toFixed(3)); break; }
          const r = Math.hypot(dx, dz); if (swept > 1) { rmin = Math.min(rmin, r); rmax = Math.max(rmax, r); ymin = Math.min(ymin, P.y - S.yF); ymax = Math.max(ymax, P.y - S.yF); }
        }
        out.laps.push({ lean, swept: +swept.toFixed(2), takenByDoorAt: cap, r_cm: [+(rmin * 100).toFixed(1), +(rmax * 100).toFixed(1)], floor_mm: [+(ymin * 1000).toFixed(1), +(ymax * 1000).toFixed(1)] });
      }
      if (!D.tun?.free) D.goFree(n);
      for (const d of D.doorsOf(n, D.freeRooms(n)).slice()) {
        D.goFree(n); f.pos.x = n.x; f.pos.z = n.z; G.v = 0; f.yaw = Math.atan2(-(d.x - n.x), -(d.z - n.z));
        let i = 0; for (; i < 400 && D.tun.free; i++) D.tunnelStep(dt, k, false);
        const r = { door: [d.a.slice(-3), d.b.slice(-3)], rel: [d.x - n.x, d.y - S.yF, d.z - n.z].map(v => +v.toFixed(2)), stepsToTunnel: D.tun.free ? null : i };
        if (!D.tun.free) { for (i = 0; i < 25; i++) D.tunnelStep(dt, k, false); r.on = [D.tun.a.slice(-3), D.tun.b.slice(-3), +D.tun.t.toFixed(2)]; for (i = 0; i < 600 && D.tun && !D.tun.free; i++) D.tunnelStep(dt, kb, false); r.backInSteps = D.tun?.free ? i : null; }
        out.doors.push(r);
      }
    } finally { window.__rafPause = false; }
    return out;
  }
  return { into, check, save, cam, eye, be, go, hold, dig, den, denPlace, st, wait };
})();
