(() => { const W = __we, S = __shadows, E = W.veg.meshes[__p.trees[0]]; for (const e of E) e.mid.canopy.visible = false;
  S.force = true; S.update(W.camera); S.update(W.camera); S.force = false; const r = __p.capture(); for (const e of E) e.mid.canopy.visible = true; return r; })()
