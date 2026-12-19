(() => { const G = __wg, S = G.shadows, g = G.far.casterMesh.geometry, n = g.instanceCount; g.instanceCount = 0;
  S.force = true; S.update(G.camera); G.syncShared(); S.update(G.camera); S.force = false; const r = G.capture(); g.instanceCount = n; return r; })()
