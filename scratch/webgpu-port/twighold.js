// game.sh compare (entry side, after state.js prep): the twig shrubs held at the game's dump. Each twig variant's
// skeleton is built for the first plant the page draws with it (shrubfield.js: scRef from that plant's scale), so it
// depends on where the camera was while the page loaded, and two loads of the same page draw different crowns at one
// pose (Lamar's eye view: 0.75 mad between loads of the same code, docs/webgpu-port.md "The exited world: what kept
// it"). As gpu/main.js does for module 6: the page's TwigShrubs emptied, each variant the game built built again at the
// game's scRef, the game's samples of the field, the pictures baked, the close sets about the held camera, and the sets
// checked against the dump's. __p.holdTwigs(state) -> a JSON line.
__p.holdTwigs = async st => {
  const D = st?.shrubs?.twigs, W = __we, F = W.grass?.shrubs, T = F?.twigs;
  if (!D || !T) return JSON.stringify({ held: false, why: !D ? 'no twigs in the dump' : 'no twig shrubs here' });
  const S = await import(new URL('src/gpu/shrubSums.js', location.href).href);
  // the field's cells as the dump's (its last gather), every one generated: the close sets are taken from the cells the
  // page has made, which depend on the way it came (a second world's arrival made a few more than a direct load)
  const L = st.shrubs.last, H = F.tile.habitat.img.width, CF = Object.getPrototypeOf(F), todo = () => F.cells.some(([, i, j]) => !F.cache.has(j * H + i));
  if (L) { F.last = L.slice(); F.gather(L[0], L[1]); F.sig = NaN; }
  // at the dump's camera (the page's own drifts between the pose and here: the coyote settles, the loop runs)
  const c = W.camera, sc = st.camera; if (sc) { c.position.fromArray(sc.p); c.quaternion.fromArray(sc.q); c.fov = sc.fov; c.near = sc.near; c.far = sc.far; c.aspect = sc.aspect; c.updateProjectionMatrix(); }
  c.updateMatrixWorld(true);
  let k = 0; for (; k < 2000; k++) { CF.update.call(F, W.camera, true, null); if (!todo()) break; }
  CF.update.call(F, W.camera, true, null);
  S.resetTwigs(T);
  T.samples = new Map(D.samples.map(([fk, H, R]) => { const h = []; H.forEach((a, i) => { if (a) h[i] = a; }); return [fk, { H: h, R, baked: false }]; }));
  for (const [fk, names] of D.kinds) { const K = T.kind(fk); for (const [name, sc] of names) { const v = K.variants.find(x => x.name === name); if (v && sc != null) S.buildAt(T, v, sc); } }
  for (const c of F.cache.values()) T.scanned.add(c);
  T.bake(W.renderer);   // (game.sh points the twigs' bake at their own GL renderer on the entry page)
  T.last = null; T.update(W.camera);
  const mine = S.twigSums(T), bad = Object.keys({ ...mine, ...D.sets }).filter(k => JSON.stringify(mine[k]) !== JSON.stringify(D.sets[k]));
  return JSON.stringify({ held: true, fills: k, cells: [F.cells.length, st.shrubs.cells], count: [T.count, D.count], sets: bad.length ? bad : 'same' });
};
'holdTwigs';
