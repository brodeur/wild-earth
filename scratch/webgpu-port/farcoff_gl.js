(() => { const W = __we, S = __shadows, g = W.far.casterMesh.geometry, n = g.instanceCount; g.instanceCount = 0;
  S.force = true; S.update(W.camera); S.update(W.camera); S.force = false; const r = __p.capture(); g.instanceCount = n; return r; })()
