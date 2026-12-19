(() => { const W = __we, E = W.veg.meshes[__p.trees[0]], S = __shadows; for (const e of E) { e.near.canopy.visible = e.near.trunk.visible = false; }
  S.force = true; S.update(W.camera); S.update(W.camera); S.force = false; const r = __p.capture(); for (const e of E) { e.near.canopy.visible = e.near.trunk.visible = true; } return r; })()
