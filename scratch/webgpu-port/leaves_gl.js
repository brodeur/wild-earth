// Evaluated in the WebGL client after state.js (leaves.sh, docs/webgpu-port.md, "The leaf level"). prep({ close: true })
// takes the leaf level out of the held scene (every leafHand flag 0); P.leaves() puts it back: the client's own
// updateLeaves run to completion at the close eye (client/src/gpu/leafSums.js settleLeaves: every geometry it wants built,
// its choice stable), its drawn pool meshes into the held scene, the hand flags as it set them. The dump then carries the
// choice (leafChoice: the trees, their geometry's and matrix's sums, the hand flags, leafR), which the page's ?leaves=1
// settles and checks (__wg.leafCheck). P.noLeaves(): the same held frame with the leaf level off (the pool hidden, every
// hand flag 0: the close cards keep their pixels), as prep left it.
(() => {
  const P = window.__p, W = window.__we, V = W.veg;
  P.leaves = async (radius = null) => {
    const S = await import(new URL('src/gpu/leafSums.js', location.href).href);
    if (radius) V.lodU.leafR.value.set(radius, Math.max(1.5, 0.2 * radius));
    const c = S.settleLeaves(V, V.lodU.closeEye.value.clone());
    for (const m of V.leafPool) if (m.visible) P.scene.add(m);
    P.leafState = c; return JSON.stringify({ trees: c.trees, quads: c.quads, hands: c.hands, leafR: c.leafR, stats: V.leafStats });
  };
  const dump0 = P.dump;
  P.dump = async () => { const s = await dump0(); s.leaves = P.leafState || null; return s; };
  const kept = new Map(), hands = on => { for (const arr of Object.values(V.meshes)) for (const e of arr) { const h = e.close.hand; if (!on) { kept.set(h, Float32Array.from(h.array)); h.array.fill(0); } else if (kept.has(h)) h.array.set(kept.get(h)); h.clearUpdateRanges(); h.needsUpdate = true; } };
  P.noLeaves = () => { const M = V.leafPool.filter(m => m.visible); M.forEach(m => { m.visible = false; }); hands(false);
    try { return P.capture(); } finally { M.forEach(m => { m.visible = true; }); hands(true); } };
  return 'leaves ok';
})()
