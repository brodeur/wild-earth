// whole.sh TREE=<species>:<metres>: the game's body moved to stand that far from the nearest planted tree of that species
// (within 300 m of where it stands), facing it; __treePose(spec, pitch) returns the tree's height and crown radius.
window.__treePose = (spec, pitch = 0) => {
  const [sp, d] = spec.split(':'), W = window.__we, b = W.flight.pos, dist = p => Math.hypot(p.x - b.x, p.z - b.z);
  const t = W.veg.nearPlants.filter(p => p.species === sp && dist(p) < 300).sort((p, q) => dist(p) - dist(q))[0];
  if (!t) return `none of ${sp} within 300 m`;
  const a = Math.atan2(b.x - t.x, b.z - t.z);
  window.__h.eye(t.x + Math.sin(a) * +d, t.z + Math.cos(a) * +d, a); if (pitch) W.flight.pitch = pitch;
  return JSON.stringify({ height: +t.height.toFixed(1), crownR: +t.crownR.toFixed(1), metres: +d });
};
// whole.sh ANIMAL=<mesh name regex>:<metres>: the body moved to stand that far from the nearest drawn animal whose
// instanced mesh's name matches, facing it (before the prep, so every module settles about the new place)
window.__animalPose = (spec, pitch = 0) => {
  const k = spec.lastIndexOf(':'), rx = new RegExp(spec.slice(0, k)), d = +spec.slice(k + 1), W = window.__we, b = W.flight.pos;
  let best = null;
  W.animals.group.traverse(m => { if (!m.isInstancedMesh || !m.visible || !rx.test(m.name)) return; const a = m.instanceMatrix.array;
    for (let i = 0; i < m.count; i++) { const x = a[i * 16 + 12], z = a[i * 16 + 14], r = Math.hypot(x - b.x, z - b.z); if (!best || r < best.r) best = { name: m.name, x, z, r }; } });
  if (!best) return `no animal matching ${spec}`;
  const a = Math.atan2(b.x - best.x, b.z - best.z);
  window.__h.eye(best.x + Math.sin(a) * d, best.z + Math.cos(a) * d, a); if (pitch) W.flight.pitch = pitch;
  return JSON.stringify({ animal: best.name, from: +best.r.toFixed(0), metres: d });
};
