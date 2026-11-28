// Browser harness for the Lamar Valley models lane (2026-11-27; not part of the client). Load after the world is ready:
//   const s = document.createElement('script'); s.src = '/scratch/lamar-models/harness.js?v=' + Date.now(); document.head.append(s);
// Summons a species near the spirit, parks an own camera beside the nearest one and posts the canvas to
// scratch/lamar-models/receiver.py (POST http://127.0.0.1:8813/?name=...).
window.__lm = (() => {
  const wait = ms => window.__frames ? window.__frames(ms / 1000) : new Promise(r => setTimeout(r, ms));
  const we = window.__we, A = we.animals, SP = A.speciesList(), H = we.tile.heights;
  const cam = we.camera.clone();
  const codeOf = a => SP[a.sp]?.code;
  const near = code => { let b = null, bd = Infinity; const P = we.camera.position; for (const a of A.list) { if (codeOf(a) !== code) continue; const d = (a.x - P.x) ** 2 + (a.z - P.z) ** 2; if (d < bd) { bd = d; b = a; } } return b; };
  // the spirit low over (x, z): the animals' tiers and culls follow the game's camera
  function at(x, z, h = 2.5) { if (we.spirit.body) we.spirit.leave(); we.flight.reset(x, z, h); we.flight.hover = true; we.flight.speed = 0; return we.flight.pos.toArray().map(v => +v.toFixed(1)); }
  function summon(code, d = 6) { A.clearSummoned(); const f = A.summon(code, d) || []; return f.map(a => ({ x: +a.x.toFixed(1), y: +a.y.toFixed(1), z: +a.z.toFixed(1), g: +(H.atXZ(a.x, a.z)).toFixed(1), state: a.state, size: a.size })); }
  // a still of the nearest animal of the species: the camera `dist` m off its side (ang: radians round it), h m over its feet
  function shot(code, dist = 2, h = 0.4, ang = 1.2, q = 0.85) {
    const a = near(code); if (!a) return null;
    const yaw = (a.yaw || 0) + ang, x = a.x + Math.sin(yaw) * dist, z = a.z + Math.cos(yaw) * dist;
    cam.aspect = we.camera.aspect; cam.fov = 30; cam.near = 0.05; cam.far = we.camera.far; cam.updateProjectionMatrix();
    cam.position.set(x, Math.max(a.y + h, H.atXZ(x, z) + 0.08), z); cam.lookAt(a.x, a.y + h * 0.5, a.z); cam.updateMatrixWorld();
    we.renderer.render(we.scene, cam);
    return { data: we.renderer.domElement.toDataURL('image/jpeg', q), a: { x: +a.x.toFixed(1), y: +a.y.toFixed(2), z: +a.z.toFixed(1), state: a.state, pose: a.pose } };
  }
  async function save(name, code, dist, h, ang) {
    const s = shot(code, dist, h, ang); if (!s) return 'none';
    const r = await fetch(`http://127.0.0.1:8813/?name=${encodeURIComponent(name)}`, { method: 'POST', body: s.data });
    return (await r.text()) + ' ' + JSON.stringify(s.a);
  }
  // the species' drawn model's radius (its nearest tier's bounding sphere), for the camera's distance
  function radius(code) {
    const k = SP.findIndex(sp => sp.code === code), st = A.drawn?.[k], g = st?.tiers?.[0]?.geometry || st?.tiers?.[0];
    if (!g) return null; if (!g.boundingSphere) g.computeBoundingSphere(); return g.boundingSphere.radius;
  }
  // summon the species at (x, z) with the spirit `back` m short of it, wait, and save a still of the one nearest the spot:
  // the camera 5 radii off its side, a little above its middle
  async function cap(name, code, x, z, { back = 8, wait: waitMs = 2500, ang = 1.25, k = 5, up = 0.35, pick = null } = {}) {
    at(x - back * 0.7, z + back * 0.7, 2.2);
    await wait(500);
    A.clearSummoned(); const fresh = A.summon(code, back, { x, z }) || [];
    await wait(waitMs);
    let list = A.list.filter(a => codeOf(a) === code); if (!list.length) return `${code}: none summoned`;
    if (pick) list = list.filter(pick).length ? list.filter(pick) : list;
    const a = list.sort((p, q) => ((p.x - x) ** 2 + (p.z - z) ** 2) - ((q.x - x) ** 2 + (q.z - z) ** 2))[0];
    const R = radius(code) || 0.3, dist = Math.max(0.5, k * R), yaw = (a.yaw || 0) + ang;
    const cx = a.x + Math.sin(yaw) * dist, cz = a.z + Math.cos(yaw) * dist;
    cam.aspect = we.camera.aspect; cam.fov = 30; cam.near = 0.03; cam.far = we.camera.far; cam.updateProjectionMatrix();
    cam.position.set(cx, Math.max(a.y + R * (0.5 + up), H.atXZ(cx, cz) + 0.05), cz); cam.lookAt(a.x, a.y + R * 0.5, a.z); cam.updateMatrixWorld();
    we.renderer.render(we.scene, cam);
    const r = await fetch(`http://127.0.0.1:8813/?name=${encodeURIComponent(name)}`, { method: 'POST', body: we.renderer.domElement.toDataURL('image/jpeg', 0.86) });
    return `${await r.text()} n=${list.length} fresh=${fresh.length} R=${R.toFixed(2)} state=${a.state} y-ground=${(a.y - H.atXZ(a.x, a.z)).toFixed(1)}`;
  }
  return { at, summon, shot, save, near, cam, codeOf, radius, cap, wait };
})();
