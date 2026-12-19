(() => { const G = __wg, S = G.shadows, E = Object.values(G.veg.meshes)[0]; for (const e of E) e.mid.canopy.visible = false;
  S.force = true; S.update(G.camera); G.syncShared(); S.update(G.camera); S.force = false; const r = G.capture(); for (const e of E) e.mid.canopy.visible = true; return r; })()
