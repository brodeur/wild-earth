// Evaluated in the WebGL client (client/?gpu=1, the quick-wins harness's load.sh): the terrain-and-sky-only frame the
// WebGPU page is compared against, and the state it needs to draw the same frame.
// __p.prep(o): the frame loop held, the terrain and the sky dome moved into a scene of their own, the micro patch off, the
//   contact AO out of the ground, the sun shadows out or (prep({ shadows: true })) cast by the terrain alone, the clouds' drift and the wind frozen.
// __p.dump(): { camera, uniforms (every terrain.uniforms value but the textures), sky (the dome's own), exposure, date }
// __p.capture(): one frame by renderer.render onto the canvas, read back as a PNG data URL in the same task.
// __p.bench(opts): the GPU timer's clean protocol (gpuTimer.js bench) on that frame alone.
(() => {
  const P = window.__p = {};
  const we = () => window.__we;
  const ser = v => v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? +v : v.isTexture ? undefined
    : Array.isArray(v) ? v.map(ser) : v.isMatrix4 || v.isMatrix3 ? [...v.elements] : v.toArray ? v.toArray() : undefined;
  P.clearTrails = () => {
    const A = we().animals, F = A?.fields; if (!F) return 0;
    let n = 0; for (let k = 0; k < F.T0.length; k++) if (F.T0[k] > 0) { F.T0[k] = 0; F.trailDirty.add(k); n++; }
    A._ptT = 0; A.paintTrails(0.016); return n;
  };
  P.prep = async (o = {}) => {
    P.THREE ||= await import('https://unpkg.com/three@0.186.1/build/three.module.js');   // the client's own three (its import map's URL)
    const W = we();
    W.gpu.hold = true;
    // the micro patch off (the default), or on (o.micro: the WebGPU page's port, gpu/micro.js), as the page will be
    P.micro = !!o.micro; W.terrain.setMicro(P.micro);
    // the fine mesh rebuilt now, at once: built while the micro patch was on, its heights carry the patch's relief
    const F = W.terrain.fine; P.noFine = !!o.noFine; if (F && o.noFine) W.terrain.setFine(false); else if (F) { if (F.cur) F.hole(F.cur, { x0: 0, x1: 0, n0: 0, n1: 0 }); F.cur = null; F.job = null; W.terrain.update(W.camera.position.x, W.camera.position.z); }
    // the herds' trails painted out (o.trails keeps them): animals.js paintTrails writes them into the ground data's R
    // channel, level 0, on the GPU alone, so no state carries them; near a herd (P.closeTo) they were the fallback's 0.5
    // levels on the near ground (2026-12-20)
    P.trails = !!o.trails; if (!P.trails) P.clearTrails();
    W.shadows = W.shadows || null;
    // a scene of the two alone (the client's scene keeps re-showing its own children)
    P.scene = new W.scene.constructor(); P.scene.add(W.terrain.group); P.scene.add(W.sky.sky);
    W.terrain.uniforms.contactAO.value = null;
    // the sun's shadows: out (the default), or on with the terrain as the only caster (o.shadows: the WebGPU page has
    // nothing else), every cascade rendered twice at the held state (cascade 0 is double buffered)
    // the trees (o.trees: a species id, or 'all'): that species' near tier (its trunks and cards) into the scene with the
    // sky's two lights (the Lambert materials' own), the close tier's hand-over moved out of reach (closeEye far off: the
    // near cards draw at every distance, as on the WebGPU page, which has no close tier), and below, their casters and
    // contact-AO discs kept
    P.trees = null; const near = new Set();
    // o.radius: the vegetation's detail radius (the client's detail setting: 900, 1500, 2400 m), set and the sets rebuilt
    // about the eye first; at 900 the far ring compiles its NEEDLE variant (impostors.js update)
    if (o.radius) { const V = W.veg, e = V.lodU.lodEye.value; V.radius = o.radius; V.update(e.x, e.z, true); }
    if (o.trees) {
      // o.trees: a species id, a list of ids (an array or a comma-separated string), or 'all' (every species planted)
      const V = W.veg, ids = o.trees === 'all' ? Object.keys(V.meshes) : [].concat(o.trees).flatMap(t => String(t).split(',')).filter(Boolean);
      if (!ids.every(id => V.meshes[id])) throw new Error(`prep trees: ${o.trees} not planted here`);
      for (const id of ids) for (const e of V.meshes[id]) for (const m of [e.near.trunk, e.near.canopy]) { near.add(m); P.scene.add(m); }
      P.scene.add(W.sky.sun); P.scene.add(W.sky.sun.target); P.scene.add(W.sky.hemi);
      // the close tier (o.close): kept where the client has it, the close set rebuilt exactly about the close eye (copyClose),
      // its cards, twigs and roots into the scene, and the leaf level's hand-over off (every leafHand flag 0: the leaf
      // level is not in the held scene, and the page has none), so the close cards keep their pixels inside leafR
      P.close = !!o.close;
      if (P.close) {
        V.copyClose(V.lodU.closeEye.value.clone());
        for (const id of ids) for (const e of V.meshes[id]) { const c = e.close; c.hand.array.fill(0); c.hand.clearUpdateRanges(); c.hand.needsUpdate = true;
          for (const m of [c.canopy, c.twigs, c.roots]) if (m) P.scene.add(m); }
      } else V.lodU.closeEye.value.set(0, 1e9, 0);
      P.trees = ids;
      // the mid tier (o.mid): 'casters' keeps its shadow casters (the crown ellipsoids, below) and nothing of it on screen;
      // true also draws its trunks and canopies (into the scene with the near tier)
      P.mid = o.mid || null; P.midMeshes = new Set();
      for (const id of ids) for (const e of V.meshes[id]) for (const m of [e.mid.trunk, e.mid.canopy]) { P.midMeshes.add(m); if (P.mid === true) P.scene.add(m); }
    }
    // the far tier (o.far: true for the species' far impostors, kept to that species by the page's own gpu/farOnly.js;
    // 'all' every species'): the client's Impostors rebuilt about the camera and its sectors into the held scene; its
    // shadow casters (the crown ellipses, shadows.js far proxies) kept with o.farCasters
    P.far = null;
    if (o.far) {
      const F = W.far; if (!P.trees) throw new Error('prep far: needs trees');
      if (o.far !== 'all') (await import(new URL('src/gpu/farOnly.js', location.href).href)).farOnly(F, P.trees);
      F.center = null; F.update(W.camera, W.veg.radius); P.scene.add(F.group); P.far = o.far;
    }
    // the shrub field (o.shrubs: grass.shrubs, shrubfield.js; module 6): its far and near meshes into the held scene, with
    // its twig shrubs (module 6 step 2: their close meshes, children of the far mesh, and their pictures), or with them set
    // aside (o.twigs === false: their close meshes hidden and twBase -1, so the far program draws their domes, step 1's
    // frame); its casters and AO proxy kept with o.shrubCasters (step 3), else out with every other non-terrain caster
    P.shrubs = null; P.twigs = null; P.shrubCasters = !!(o.shrubs && o.shrubCasters);
    // The field's own update (ClumpField's, not ShrubField's wrapper, which would bake the twig pictures again) run once
    // first: the fine square was rebuilt about the held camera above, and the game's next frame re-seats the plants on it
    // (ClumpField.update: the fine square moved). Without it the held frame drew plants seated on the old square
    if (o.shrubs) { const F = W.grass.shrubs; P.scene.add(F.mesh); P.shrubs = F;
      if (o.twigs === false) { if (F.twigs) F.twigs.group.visible = false; F.uniforms.twBase.value.fill(-1); }
      const s0 = F.sig; P.shrubFine = F.fine === W.tile.heights.fine; Object.getPrototypeOf(F).update.call(F, W.camera, true, null); P.shrubReseat = F.sig !== s0;
      // the twig shrubs: their close sets rebuilt about the held camera (TwigShrubs.update, from the field's cells), and their
      // pictures baked again by the client's own bake from the same samples (the same atlases: its inputs are unchanged), so
      // their bytes can be summed before the next frame uploads them and drops them (the page bakes and sums its own)
      if (F.twigs && o.twigs !== false) {
        const T = F.twigs, S = await import(new URL('src/gpu/shrubSums.js', location.href).href);
        T.last = null; T.update(W.camera); T.bake(W.renderer);
        P.twigs = { atlas: S.atlasSum(F.uniforms), sets: S.twigSums(T), count: T.count,
          kinds: [...T.kinds.entries()].map(([fk, K]) => [fk, K.variants.map(v => [v.name, v.mesh ? v.scRef : null])]),
          samples: [...T.samples.entries()].map(([fk, Q]) => [fk, Q.H, Q.R]) };
      } }
    // grass (o.grass, module 7: { shells: true } and later parts): its uniforms and body scale dumped (the page runs grass's
    // own update once at the held camera and checks every uniform); with shells its shell grid into the held scene (the
    // client's loop keeps it updated about the held camera) and its centre and attributes' sums dumped; with cards (part 4)
    // the three card fields into the held scene, each with every cell in range generated now (their own update, its band
    // as grass's last frame set it: the game's next frames, and the page, then submit the same records), the tussocks'
    // casters kept with the shrub field's
    P.grass = null;
    // with blades (part 5) the blade sets (seven pools' and the body tier's two) into the held scene, their pools and the
    // body ring completed about their centres now (every queued cell generated, the seats done: the page does the same) and
    // culled at the held camera (the client's loop does not run grass's update while the scene is held)
    if (o.grass) { const G = W.grass, g = o.grass === true ? {} : o.grass; P.grass = { shells: !!g.shells, cards: !!g.cards, blades: !!g.blades, sheets: !!g.sheets };
      // (the body ring's cells made again first: the game made them while its micro patch was on, and their heights keep it)
      if (P.grass.blades) { for (const k of BLADE_SETS) P.scene.add(G.sets[k].mesh); if (G.body) { G.body.cache.clear(); G.body.queue.clear(); } bladeFill(G); G.cull(W.camera); } if (P.grass.shells) P.scene.add(G.shells.mesh);
      // (the sheets, part 6: staged about their centre with every block made, culled at the held camera)
      if (P.grass.sheets) { const S = G.sets.sheets; P.scene.add(S.mesh); if (G.sheetLast) G.sheetFill(G.sheetLast[0], G.sheetLast[1], 1e9); S.sig = NaN; G.cull(W.camera); }
      if (P.grass.cards) for (const f of [G.tufts, G.clumps, G.stalks]) { P.scene.add(f.mesh); if (!f.mesh.visible) continue;
        const H = f.tile.habitat.img.width, todo = () => f.cells.some(([, i, j]) => !f.cache.has(j * H + i));
        for (let n = 0; n < 4000; n++) { f.update(W.camera, true, null); if (!todo()) break; } } }
    // the rocks (o.rocks, module 8): their group into the held scene with the sky's two lights (the Phong materials' own), their
    // own update once at the held camera (re-seated on the fine square rebuilt above, the casters' eye at the camera, any new
    // mesh's casters registered); their casters (the far masses' and far boulders' proxies) kept with o.rockCasters
    P.rocks = null;
    if (o.rocks) { const R = W.rocks; if (!R?.enabled) throw new Error('prep rocks: the tile has no rocks');
      P.scene.add(R.group); if (W.sky.sun.parent !== P.scene) { P.scene.add(W.sky.sun); P.scene.add(W.sky.sun.target); P.scene.add(W.sky.hemi); }
      W.camera.updateMatrixWorld(true); R.update(W.camera); P.rocks = { casters: !!o.rockCasters }; }
    // the water (o.water, module 9: true, or { ponds, streams, falls } with a part false to leave it out): its group into the
    // held scene, the parts left out hidden (their season's visibility recorded first); the loop does not run its update
    // while held, so its time (uTime) holds; it casts nothing
    P.water = null;
    if (o.water) { const Wt = W.water, S = await import(new URL('src/gpu/waterSums.js', location.href).href), g = o.water === true ? {} : o.water;
      P.water = { parts: { ponds: g.ponds !== false, streams: g.streams !== false, falls: g.falls !== false }, visible: {}, S };
      for (const [k, m] of Object.entries(S.waterMeshes(Wt))) if (m) { P.water.visible[k] = m.visible; if (!P.water.parts[S.WATER_PARTS[k]]) m.visible = false; }
      P.scene.add(Wt.group); }
    // the animals (o.animals, module 10: true for the ported paths, or { kinds: [...], casters }): their group into the held scene with
    // the sky's two lights, every mesh of a path not ported hidden (its visibility recorded first) and the name tags out;
    // the loop does not run Animals.update while held, so every count, instance array and live row holds. Leave the
    // animals channel first (__we.anet.leave(): a stale connection can make this page a mirror with no animals) and let
    // the AI run before prep. Their casters (part 2: the skin path's proxies in cascade 0) are kept unless casters is false
    P.animals = null;
    if (o.animals) { const A = W.animals, S = await import(new URL('src/gpu/animalSums.js', location.href).href), g = o.animals === true ? {} : o.animals, kinds = g.kinds || ['skin', 'planar'];
      P.animals = { kinds, casters: g.casters !== false, S, visible: {}, M: await import(new URL('src/animals.js', location.href).href) };
      for (const [k, { mesh }] of Object.entries(S.animalMeshes(A))) { P.animals.visible[k] = mesh.visible; if (!kinds.includes(S.animalKind(mesh))) mesh.visible = false; }
      A.tagGroup.visible = false; P.scene.add(A.group);
      if (W.sky.sun.parent !== P.scene) { P.scene.add(W.sky.sun); P.scene.add(W.sky.sun.target); P.scene.add(W.sky.hemi); } }
    P.shadows = !!o.shadows;
    if (P.shadows) {
      const S = window.__shadows, keep = p => p.userData.src?.parent === W.terrain.group || near.has(p.userData.src) || (!!P.mid && P.midMeshes?.has(p.userData.src)) || (!!o.farCasters && p.userData.src === W.far?.casterMesh)
        || (P.shrubCasters && p.userData.src === P.shrubs.mesh) || (P.shrubCasters && !!P.grass?.cards && p.userData.src === W.grass.clumps.mesh)
        || (!!P.rocks?.casters && [W.rocks.groups.far, W.rocks.groups.bould].includes(p.userData.src?.parent))
        || (!!P.animals?.casters && p.userData.src?.parent === W.animals.group && P.animals.kinds.includes('skin') && P.animals.S.animalKind(p.userData.src) === 'skin');
      for (const p of [...S.scene.children]) if (!keep(p)) S.scene.remove(p);
      // part 3: the part rig's and the procedural bodies' caster proxies too, when their kinds are held (kinds 'rig', 'part')
      if (P.animals?.casters) for (const [src, ps] of S.casters) { const kd = src.parent === W.animals.group ? P.animals.S.animalKind(src) : null; if ((kd === 'rig' || kd === 'part') && P.animals.kinds.includes(kd)) for (const p of ps) if (p.parent !== S.scene) S.scene.add(p); }
      // part 5: the textured tiers' caster proxies too, when kind 'hero' is held (the hero pool's keep the geometry its swap disposed)
      if (P.animals?.casters && P.animals.kinds.includes('hero')) for (const [src, ps] of S.casters) if (src.parent === W.animals.group && P.animals.S.animalKind(src) === 'hero') for (const p of ps) if (p.parent !== S.scene) S.scene.add(p);
      // part 6: the reptiles' and the snakes' caster proxies, when their kinds are held
      if (P.animals?.casters) for (const [src, ps] of S.casters) { const kd = src.parent === W.animals.group ? P.animals.S.animalKind(src) : null; if ((kd === 'reptile' || kd === 'snake') && P.animals.kinds.includes(kd)) for (const p of ps) if (p.parent !== S.scene) S.scene.add(p); }
      P.casters = S.scene.children.length;
      // test casters (o.towers): five boxes ahead of the camera, 30 m to 1.2 km out, tall enough to throw a shadow onto
      // the ground in every cascade; drawn into the shadow maps only. Their list goes into the state, so the WebGPU
      // page adds the same (__wg.applyState)
      P.towers = null;
      if (o.towers) {
        const c = W.camera, f = c.getWorldDirection(new W.camera.position.constructor()); f.y = 0; f.normalize();
        P.towers = [30, 80, 200, 500, 1200].map((d, i) => { const x = c.position.x + f.x * d + f.z * (i % 2 ? 12 : -12), z = c.position.z + f.z * d - f.x * (i % 2 ? 12 : -12); return [x, W.tile.heights.atXZ(x, z), z, 0.15 * d + 8, 0.04 * d + 2]; });
        towers(S, P.towers);
      }
    } else W.terrain.uniforms.csmStrength.value = 0;
    // the cloud shadow map baked whole at the held state (two maps: the swap lands), as the WebGPU page does; the
    // running bake is a quarter a frame with the clouds drifting between strips
    for (let i = 0; i < 8; i++) W.atmosphere.bakeClouds(W.renderer, W.camera);
    // contact AO (o.ao): the plants' discs out of the client's AO map and twelve test discs in, 6-60 m ahead of the
    // camera, 2-9 m across, the map re-rendered about the camera; the list and the map's centre go into the state, so
    // the WebGPU page draws the same discs about the same centre (__wg.applyState)
    P.ao = null; P.aoCentre = null;
    if (P.trees || P.shrubCasters) {   // the trees' own discs (shadows.js AO proxies of the kept near trunks), the shrub field's crowns with o.shrubCasters, and nothing else, about the camera
      const S = window.__shadows, A = S.ao;
      for (const p of [...A.scene.children]) if (!near.has(p.userData.src) && !(P.shrubCasters && p === A.shrubs)) A.scene.remove(p);
      W.terrain.uniforms.contactAO.value = A.rt.texture;
      A.centre = null; A.version = 'prep'; S.updateAO(W.camera); P.aoCentre = A.centre.toArray();
    }
    if (o.ao) {
      const S = window.__shadows, A = S.ao, THREE = P.THREE, mat = A.proxies[0]?.material;
      if (!mat) throw new Error('prep ao: the client has no AO proxies to borrow the disc material from');
      for (const p of [...A.scene.children]) A.scene.remove(p);
      const c = W.camera, f = c.getWorldDirection(new THREE.Vector3()); f.y = 0; f.normalize();
      const discs = [];
      for (let i = 0; i < 12; i++) { const d = 6 + i * 4.9, sx = (i % 3 - 1) * (3 + d * 0.25), x = c.position.x + f.x * d + f.z * sx, z = c.position.z + f.z * d - f.x * sx; discs.push([x, W.tile.heights.atXZ(x, z), z, 2 + (i * 7 % 8)]); }
      for (const [x, y, z, r] of discs) { const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2 * r, 2 * r), mat, 1); m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, y, z)); m.frustumCulled = false; m.matrixAutoUpdate = false; A.scene.add(m); }
      W.terrain.uniforms.contactAO.value = A.rt.texture;
      A.centre = null; A.version = 'prep'; S.updateAO(c);
      P.ao = { discs, centre: A.centre.toArray() };
    }
    if (P.shadows) { const S = window.__shadows; S.force = true; S.update(W.camera); S.update(W.camera); S.force = false; }
    return 'prepped' + (P.shrubs ? ` with the shrub field (${P.shrubs.n}; ${P.shrubFine ? 'its fine square current' : 're-seated on the new fine square'})` : '') + (P.trees ? ` with ${P.trees.join(', ')} near (${[...near].filter(m => m.count > 0).length / 2} sets)` : '') + (P.shadows ? ` with shadows, ${P.casters} casters` : '') + (P.ao ? `, ${P.ao.discs.length} AO discs` : '');
  };
  // boxes [x, ground y, z, height, width] into a Shadows' caster scene, every cascade (the page's main.js does the same)
  const towers = (S, list) => {
    const THREE = P.THREE, mat = new THREE.MeshBasicMaterial({ colorWrite: false });
    for (const [x, y, z, h, w] of list) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat); m.position.set(x, y + h / 2 - 1, z); m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.layers.mask = 2 | 4 | 8; m.frustumCulled = false; S.scene.add(m); }
  };
  P.dump = async () => {
    const T = await import(new URL('src/terrain.js', location.href).href);
    if (P.trees) P.treeMats = { windUniforms: (await import(new URL('src/wind.js', location.href).href)).windUniforms, barkUniforms: (await import(new URL('src/treegen.js', location.href).href)).barkUniforms };
    const W = we(), c = W.camera, u = {};
    for (const [k, o] of Object.entries(W.terrain.uniforms)) { const v = ser(o.value); if (v !== undefined) u[k] = v; }
    { const U = W.terrain.uniforms; P.windT = [U.time.value, U.windDir.value.clone(), U.windStrength.value]; }
    const sky = {};
    for (const [k, o] of Object.entries(W.sky.sky.material.uniforms)) { const v = ser(o.value); if (v !== undefined) sky[k] = v; }
    return { camera: { p: c.position.toArray(), q: c.quaternion.toArray(), fov: c.fov, near: c.near, far: c.far, aspect: c.aspect },
      uniforms: u, sky, exposure: W.renderer.toneMappingExposure, size: [W.renderer.domElement.width, W.renderer.domElement.height],
      trees: P.trees ? treeState(W) : null, water: P.water ? await waterState(W) : null, animals: P.animals ? animalState(W) : null, far: P.far ? await farState(W) : null, rocks: P.rocks ? await rockState(W) : null, shrubs: P.shrubs ? shrubState(W) : null, grass: P.grass ? grassState(W) : null,
      lights: P.trees || P.rocks || P.animals ? { sun: [W.sky.sun.color.toArray(), W.sky.sun.intensity, W.sky.sun.position.toArray(), W.sky.sun.target.position.toArray()], hemi: [W.sky.hemi.color.toArray(), W.sky.hemi.groundColor.toArray(), W.sky.hemi.intensity] } : null,
      pr: W.renderer.getPixelRatio(), date: T.seasonState.date ? T.seasonState.date.toISOString() : null, noFine: !!P.noFine, shadows: !!P.shadows, towers: P.towers || null, ao: P.ao || null, micro: P.micro ? (W.terrain.micro?.cur ? { cx: W.terrain.micro.cur.cx, cn: W.terrain.micro.cur.cn, L: W.terrain.micro.L } : true) : false };
  };
  // the micro patch's material nodes as the game holds them (MicroPatch.run copies a node from the patch before when it
  // covered the same world node, so a node keeps the inputs of the patch that first made it: the duff under the near
  // crowns as litter.js had them then), and sums of the surface beneath and its normals; the page checks its own against
  // them and draws the game's nodes (gpu/main.js applyState; docs/webgpu-port.md, "Three differences on the fallback")
  P.microNodes = () => { const J = we().terrain.micro?.cur; if (!J) return null;
    return { mat: Array.from(J.mat), base: sum(J.base, J.base.length), nrm: sum(J.nrm, J.nrm.length), Ox: J.Ox, On: J.On, nNodes: J.nNodes }; };
  { const dump0 = P.dump; P.dump = async () => { const s = await dump0(); if (s.micro && typeof s.micro === 'object') s.micro.nodes = P.microNodes(); return s; }; }
  // the trees' state: the vegetation's LOD and drape uniforms, the wind, the bark's weather, each species' material
  // values (canopy and trunk near) and near sets (matrices, drape and slope per instance, so the page can check its own
  // against them and draw the same), and the contact-AO map's centre
  // a checksum of a float32 array's first n values (the mid sets: too many matrices to carry; the page sums its own)
  const sum = (a, n) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * (1 + (i % 97)); return s; };
  const treeState = W => {
    const V = W.veg, L = V.lodU, out = { ids: P.trees, lod: {}, aoCentre: P.aoCentre, species: {} };
    for (const k of ['lodEye', 'lodR', 'closeEye', 'closeR', 'seatF', 'seatB', 'seatOn']) out.lod[k] = ser(L[k].value);
    out.radius = V.radius; out.handR = V.handR; out.midCentre = V.lastCenter; out.nearCentre = V.lastNear;   // (the sets' centres: they lag the eye by up to MID_MOVE, NEAR_MOVE)
    out.mid = P.mid; out.close = P.close;
    const mats = P.treeMats;
    out.wind = { time: mats.windUniforms.time.value, windDir: ser(mats.windUniforms.windDir.value), windStrength: mats.windUniforms.windStrength.value };
    out.barkWx = ser(mats.barkUniforms.barkWx.value);
    for (const id of P.trees) {
      const cm = V.canopyMat[id].near, bm = V.barkMat[id].near, u = {};
      for (const [k, o] of Object.entries(cm.userData)) if (o && typeof o === 'object' && 'value' in o) { const v = ser(o.value); if (v !== undefined) u[k] = v; }
      out.species[id] = { canopy: { color: cm.color.toArray(), alphaTest: cm.alphaTest, u }, trunk: { color: bm.color.toArray(), normalScale: bm.normalScale.toArray(), barkSp: ser(bm.userData.barkSp.value) },
        mid: V.meshes[id].map(e => ({ seed: e.seed, n: e.mid.n, sum: sum(e.mid.trunk.instanceMatrix.array, e.mid.n * 16), seat: sum(e.mid.seat.array, e.mid.n),
          pos: e.mid.n <= 256 ? Array.from({ length: e.mid.n }, (_, i) => [12, 13, 14].map(k => e.mid.trunk.instanceMatrix.array[i * 16 + k])).flat() : null })),
        close: P.close ? V.meshes[id].map(e => { const c = e.close; return { n: c.n, m: sum(c.canopy.instanceMatrix.array, c.n * 16), seat: sum(c.seat.array, c.n), lean: c.lean ? sum(c.lean.array, c.n * 2) : 0 }; }) : null,
        near: V.meshes[id].map(e => { const n = e.near.n; return { seed: e.seed, n, m: [...e.near.trunk.instanceMatrix.array.slice(0, n * 16)], seat: [...e.near.seat.array.slice(0, n)], lean: [...e.near.lean.array.slice(0, n * 2)] }; }) };
    }
    return out;
  };
  // the shrub field's state: its own uniforms (those not in terrain.uniforms: the field's and grass's three), the centre it
  // gathered its cells about, and its submitted records' count and checksum (the page builds and sums its own)
  const shrubState = W => {
    const F = P.shrubs, u = {}, sv = v => ArrayBuffer.isView(v) ? Array.from(v) : ser(v);
    for (const [k, o] of Object.entries(F.uniforms)) { if (k in W.terrain.uniforms) continue; const v = sv(o.value); if (v !== undefined) u[k] = v; }
    const a = F.buf.array, n = F.n * 8; let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97));
    return { u, last: F.last, n: F.n, sum: t, cells: F.cells.length, twigs: P.twigs, aoCentre: P.shrubCasters ? P.aoCentre : null };
  };
  // grass's blade sets as the page checks them (gpu/main.js bladeFill: the same steps)
  const BLADE_SETS = ['annual', 'bunch', 'tussock', 'oat', 'groundA', 'groundB', 'groundT', 'bodyA', 'bodyB'];
  function bladeFill(G) {
    for (let n = 0; n < 200; n++) { for (const pool of ['near', 'ground']) if (G.last[pool]) G.fill(G.last[pool][0], G.last[pool][1], pool); if (!G.queue.size) break; G.drain(1e9); }
    const B = G.body; if (B?.active && B.last) { for (let n = 0; n < 200; n++) { for (const [k, [i, j]] of B.queue) { B.queue.delete(k); if (!B.cache.has(k)) G.bodyCellData(i, j); } G.bodyFill(B.last[0], B.last[1]); if (!B.queue.size) break; }
      for (let n = 0; n < 2000 && (B.reseat || B.work || (G.tile.heights.micro?.version ?? 0) !== B.microV); n++) G.bodySeat(1e9); }
    for (const s of Object.values(G.sets)) s.sig = NaN;
  }
  const bladeState = G => ({ last: { near: G.last.near, ground: G.last.ground }, body: G.body?.active ? G.body.last : null,
    sets: Object.fromEntries(BLADE_SETS.map(k => { const S = G.sets[k]; return [k, { n: S.n, sum: sum(S.buf.array, S.n * 8), visible: S.mesh.visible }]; })) });
  // grass's state: its own uniforms (those not in terrain.uniforms), the body scale, and the shells' grid; with cards each
  // card field's own uniforms (those not grass's), the centre it gathered its cells about, its records' count and checksum
  const cardState = (W, f) => {
    const u = {};
    for (const [k, o] of Object.entries(f.uniforms)) { if (k in W.terrain.uniforms || W.grass.uniforms[k] === o || o.value?.isTexture) continue; const v = ser(o.value); if (v !== undefined) u[k] = v; }
    return { u, last: f.last, n: f.n, sum: sum(f.buf.array, f.n * 8), cells: f.cells.length, visible: f.mesh.visible };
  };
  const grassState = W => {
    const G = W.grass, u = {}, sv = v => ArrayBuffer.isView(v) ? Array.from(v) : ser(v);
    for (const [k, o] of Object.entries(G.uniforms)) { if (k in W.terrain.uniforms) continue; const v = sv(o.value); if (v !== undefined) u[k] = v; }
    const S = G.shells, A = S.mesh.geometry.attributes;
    return { u, body: { scale: G.body.scale, R: G.body.R, active: G.body.active },
      blades: P.grass.blades ? bladeState(G) : null,
      sheets: P.grass.sheets ? { last: G.sheetLast, set: { n: G.sets.sheets.n, sum: sum(G.sets.sheets.buf.array, G.sets.sheets.n * 8), visible: G.sets.sheets.mesh.visible } } : null,
      cards: P.grass.cards ? { tufts: cardState(W, G.tufts), clumps: cardState(W, G.clumps), stalks: cardState(W, G.stalks) } : null,
      shells: { on: P.grass.shells, centre: S.centre, u: { aglFade: S.uniforms.aglFade.value, shellH: S.uniforms.shellH.value },
        sums: { centre: S.centre, pos: sum(A.position.array, A.position.array.length), nrm: sum(A.normal.array, A.normal.array.length), dens: sum(A.aDens.array, A.aDens.array.length), visible: S.mesh.visible } } };
  };
  // the rocks' state: the centres of their near and far fills (they lag the camera by up to NEAR_MOVE, FAR_MOVE), the casters'
  // eye, and each drawn mesh's records (gpu/rockSums.js: the page fills about the same centres and sums its own)
  const rockState = async W => {
    const R = W.rocks, { rockSums } = await import(new URL('src/gpu/rockSums.js', location.href).href), c = o => o && [o.x, o.y, o.z];
    return { near: c(R.nearCentre), far: c(R.farCentre), eye: R.casterMats.far.uniforms.rockEye.value.toArray(), meshes: rockSums(R), drawn: R.drawn(W.camera), casters: P.rocks.casters };
  };
  // the animals' state: per drawn mesh of the ported paths (gpu/animalSums.js animalDrawn: shown, its material visible, a
  // count) its kind, program key (the model's compiled-in constants), geometry's sums, its far-herds species slot, count and
  // instance arrays (the matrix, aAnim, aAnim2, aClip, aBend over the count); each skinned model's live pose rows by bone
  // texture; SELF_LIT; and the records' and live rows' sums, which the page checks after setting its own (animalCheck)
  const animalState = W => {
    const A = W.animals, S = P.animals.S, keys = S.animalDrawn(A, P.animals.kinds), M = S.animalMeshes(A), meshes = {}, live = {};
    for (const k of keys) {
      const m = M[k].mesh, n = m.count, d = { kind: S.animalKind(m), n, far: M[k].far, key: m.material.customProgramCacheKey?.() || '', g: S.geoSum(m.geometry), m: Array.from(m.instanceMatrix.array.subarray(0, n * 16)) };
      for (const a of S.INST_ATTRS) { const at = m.geometry.attributes[a]; if (at?.isInstancedBufferAttribute) d[a] = Array.from(at.array.subarray(0, n * at.itemSize)); }
      meshes[k] = d;
      const md = S.modelOf(A, m), r = S.liveRows(md); if (r) live[md.live.tex.name] = Array.from(r);
    }
    // the drawn meshes whose casters are in the held caster scene
    const Sh = window.__shadows, casters = P.animals.casters && Sh ? keys.filter(k => (Sh.casters.get(M[k].mesh) || []).some(p => p.parent === Sh.scene)) : [];
    // part 5: the held casters whose proxy keeps another geometry than its mesh's (the hero pool's swap), with that geometry's sums
    const staleCasters = {}; for (const k of casters) { const p = Sh.casters.get(M[k].mesh)[0]; if (p.geometry !== M[k].mesh.geometry) staleCasters[k] = S.geoSum(p.geometry); }
    // part 7: the silhouettes' state (P.silhouettes): the marked species, each silhouette mesh's count and instance arrays
    const SL = P.animals.sil, sil = SL ? { marked: [...SL.sil.marked], meshes: [...SL.sil.meshes].map(([k, m]) => { const d = { k: +k, n: m.count, visible: m.visible, m: Array.from(m.instanceMatrix.array.subarray(0, m.count * 16)) };
      for (const a of S.INST_ATTRS) { const at = m.geometry.attributes[a]; if (at) d[a] = Array.from(at.array.subarray(0, m.count * 4)); } return d; }) } : null;
    return { sil, kinds: P.animals.kinds, meshes, live, casters, staleCasters, sums: S.animalSums(A, keys), liveSums: S.liveSums(A, keys), selfLit: P.animals.M.SELF_LIT.value, hidden: P.animals.visible };
  };
  // the water's state: its uniforms (the base, every material's own, the falls'), season and meshes' visibility (the season's,
  // before prep hid any part), and its records: the game's water releases most arrays after their upload, so a second
  // Water is built from the tile here and summed before anything draws it (the same code on the same tile), and the live
  // water's kept arrays (the streams') checked against it (live: 'same' or the differences)
  const waterState = async W => {
    const Wt = W.water, S = P.water.S, u = {}, put = (pre, o) => { for (const [k, x] of Object.entries(o)) { const v = ser(x.value); if (typeof v === 'number' || Array.isArray(v)) u[pre + k] = v; } };
    put('', Wt.uniforms);
    for (const [n, m] of [['water.', Wt.waterMaterial], ['pond.', Wt.pondMaterial], ['bed.', Wt.bedMaterial], ['pondBed.', Wt.pondBedMaterial]])
      for (const k of ['rippleAmp', 'opacity', 'pond', 'classWet', 'hasWater', 'waterPx', 'hasProfile']) if (m.uniforms[k]) put(n, { [k]: m.uniforms[k] });
    if (Wt.waterfalls?.material) for (const k of ['classWet', 'flow', 'pull0', 'pullK']) put('falls.', { [k]: Wt.waterfalls.material.uniforms[k] });
    if (!P.waterSums) { const { Water } = await import(new URL('src/water.js', location.href).href), { drain } = await import(new URL('src/slice.js', location.href).href);
      const fresh = new Water(W.tile, new W.scene.constructor()); drain(fresh.build()); P.waterSums = S.waterSums(fresh); }
    return { u, season: Wt.season, visible: P.water.visible, parts: P.water.parts, sums: P.waterSums, live: S.waterDiffer(S.waterSums(Wt), P.waterSums) };
  };
  // the far tier's state: its rebuild's centre, radius and eye, the season's colours, the uniforms the page builds itself
  // (checked there), and what the rebuild put in each mesh (gpu/farOnly.js farSums, the page sums its own)
  const farState = async W => {
    const F = W.far, u = F.uniforms, { farSums } = await import(new URL('src/gpu/farOnly.js', location.href).href);
    return { center: F.center, R: F.R, eye: ser(u.eye.value), tint: ser(u.tint.value), leafT: ser(u.leafT.value), records: F.nRecords, count: F.count, castCount: F.castCount,
      sums: farSums(F), u: Object.fromEntries(['thin', 'nearRadius', 'crownKeep', 'grid', 'frame', 'vext', 'hrange', 'needle'].map(k => [k, ser(u[k].value)])) };
  };
  // the same held frame without the trees: their near meshes, casters and AO discs off (the shadows and the AO map
  // re-rendered), captured in the same evaluation (treedelta: what the trees change, against the page's change)
  P.noTrees = () => { const W = we(), S = window.__shadows; W.veg.group.visible = false; if (W.far) W.far.group.visible = false; for (const m of P.scene.children) if (m.isInstancedMesh) m.visible = false;
    if (S) { S.force = true; S.update(W.camera); S.update(W.camera); S.force = false; } return P.capture(); };
  // the same held frame without the shrub field (it casts nothing in the held scene: no re-render), shown again after
  // (with o.shrubCasters its casters and AO proxy go with it: the shadows and the AO map re-rendered without, then with it)
  const reshadow = () => { const S = window.__shadows; if (!S || !P.shadows) return; S.force = true; S.update(we().camera); S.update(we().camera); S.force = false; };
  // the same held frame without the rocks (their casters with them: re-rendered without, then with), and without their casters alone
  P.noRocks = () => { const G = we().rocks?.group; if (!P.rocks) return P.capture(); G.visible = false; reshadow(); const r = P.capture(); G.visible = true; reshadow(); return r; };
  P.noRockCasters = () => { const S = window.__shadows, W = we(); if (!S || !P.rocks) return P.capture(); const C = [W.rocks.groups.far, W.rocks.groups.bould].flatMap(g => S.casters.get(g) || []).filter(p => p.parent === S.scene);
    for (const p of C) S.scene.remove(p); reshadow(); const r = P.capture(); for (const p of C) S.scene.add(p); reshadow(); return r; };
  P.noShrubs = () => { const F = P.shrubs; if (!F) return P.capture(); F.mesh.visible = false; reshadow(); const r = P.capture(); F.mesh.visible = true; reshadow(); return r; };
  // the same held frame without grass's cards (the tussocks' casters with them: the shadows re-rendered without, then with)
  P.noCards = () => { const G = we().grass; if (!P.grass?.cards) return P.capture(); const F = [G.tufts, G.clumps, G.stalks], v = F.map(f => f.mesh.visible);
    F.forEach(f => { f.mesh.visible = false; }); reshadow(); const r = P.capture(); F.forEach((f, i) => { f.mesh.visible = v[i]; }); reshadow(); return r; };
  // the same held frame without grass's blades
  P.noBlades = () => { const G = we().grass; if (!P.grass?.blades) return P.capture(); const S = BLADE_SETS.map(k => G.sets[k]), v = S.map(s => s.mesh.visible);
    S.forEach(s => { s.mesh.visible = false; }); const r = P.capture(); S.forEach((s, i) => { s.mesh.visible = v[i]; }); return r; };
  // the same held frame without grass's sward sheets
  // the held camera moved close to one animal (after prep({ animals }), before the dump): the nearest instance of a drawn mesh
  // of the ported paths whose name matches re (a RegExp source; default any) standing on the ground, the camera d m from it on the side it came
  // from, h m above its ground, looking at its middle; the fine mesh, the cascades and the cloud map made again about it
  P.closeTo = (re = '', d = 6, h = 1.2) => {
    const W = we(), A = W.animals, S = P.animals.S, M = S.animalMeshes(A), c = W.camera, rx = new RegExp(re);
    let best = null;
    for (const k of S.animalDrawn(A, P.animals.kinds)) { if (!rx.test(k)) continue; const m = M[k].mesh, a = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) { const x = a[i * 16 + 12], y = a[i * 16 + 13], z = a[i * 16 + 14], r = Math.hypot(x - c.position.x, z - c.position.z);
        if (y < W.tile.heights.atXZ(x, z) - 0.05) continue;   // (one under the ground: a rabbit in its burrow)
        if (!best || r < best.r) best = { k, i, x, y, z, r, s: Math.hypot(a[i * 16], a[i * 16 + 1], a[i * 16 + 2]) }; } }
    if (!best) return 'no animal';
    const dx = c.position.x - best.x, dz = c.position.z - best.z, l = Math.hypot(dx, dz) || 1, ex = best.x + dx / l * d, ez = best.z + dz / l * d;
    c.position.set(ex, W.tile.heights.atXZ(ex, ez) + h, ez); c.lookAt(best.x, best.y + 0.5 * best.s, best.z); c.updateMatrixWorld(true);
    const F = W.terrain.fine; if (F && !P.noFine) { if (F.cur) F.hole(F.cur, { x0: 0, x1: 0, n0: 0, n1: 0 }); F.cur = null; F.job = null; W.terrain.update(c.position.x, c.position.z); }
    for (let i = 0; i < 8; i++) W.atmosphere.bakeClouds(W.renderer, c);
    if (P.shadows) { const Sh = window.__shadows; Sh.force = true; Sh.update(c); Sh.update(c); Sh.force = false; }
    return `close to ${best.k} #${best.i} at ${best.r.toFixed(1)} m`;
  };
  // the same held frame without the animals (their casters with them: re-rendered without, then with), and without their
  // casters alone, and without the planar shadows alone
  P.noAnimals = () => { if (!P.animals) return P.capture(); const G = we().animals.group, v = G.visible; G.visible = false; reshadow(); const r = P.capture(); G.visible = v; reshadow(); return r; };
  P.noAnimalCasters = () => { const S = window.__shadows, W = we(); if (!S || !P.animals) return P.capture(); const C = S.scene.children.filter(p => p.userData.src?.parent === W.animals.group);
    for (const p of C) S.scene.remove(p); reshadow(); const r = P.capture(); for (const p of C) S.scene.add(p); reshadow(); return r; };
  P.noPlanar = () => { if (!P.animals) return P.capture(); const S = P.animals.S, M = Object.values(S.animalMeshes(we().animals)).map(e => e.mesh).filter(m => S.animalKind(m) === 'planar' && m.visible);
    M.forEach(m => { m.visible = false; }); const r = P.capture(); M.forEach(m => { m.visible = true; }); return r; };
  // part 3: without every planar shadow (the skin models' and the part models', kinds 'planar' and 'planarPart'), as the page's noPlanar
  P.noPlanars = () => { if (!P.animals) return P.capture(); const S = P.animals.S, M = Object.values(S.animalMeshes(we().animals)).map(e => e.mesh).filter(m => ['planar', 'planarPart'].includes(S.animalKind(m)) && m.visible);
    M.forEach(m => { m.visible = false; }); const r = P.capture(); M.forEach(m => { m.visible = true; }); return r; };
  // part 3: the held camera moved close to the nearest drawn animal in the air (more than `above` m over its ground: a bird
  // in flight) whose mesh name matches re, d m from it on the side it came from, h m above it, looking at it; the fine mesh,
  // the cascades and the cloud map made again about it (as closeTo)
  P.closeToAir = (re = '', d = 8, h = 0, above = 3) => {
    const W = we(), A = W.animals, S = P.animals.S, M = S.animalMeshes(A), c = W.camera, rx = new RegExp(re), H = W.tile.heights;
    let best = null;
    for (const k of S.animalDrawn(A, P.animals.kinds)) { if (!rx.test(k)) continue; const m = M[k].mesh, a = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) { const x = a[i * 16 + 12], y = a[i * 16 + 13], z = a[i * 16 + 14]; if (y < H.atXZ(x, z) + above) continue;
        const r = Math.hypot(x - c.position.x, y - c.position.y, z - c.position.z); if (!best || r < best.r) best = { k, i, x, y, z, r }; } }
    if (!best) return 'no animal in the air';
    const dx = c.position.x - best.x, dz = c.position.z - best.z, l = Math.hypot(dx, dz) || 1, ex = best.x + dx / l * d, ez = best.z + dz / l * d;
    c.position.set(ex, Math.max(best.y + h, H.atXZ(ex, ez) + 1.5), ez); c.lookAt(best.x, best.y, best.z); c.updateMatrixWorld(true);
    const F = W.terrain.fine; if (F && !P.noFine) { if (F.cur) F.hole(F.cur, { x0: 0, x1: 0, n0: 0, n1: 0 }); F.cur = null; F.job = null; W.terrain.update(c.position.x, c.position.z); }
    for (let i = 0; i < 8; i++) W.atmosphere.bakeClouds(W.renderer, c);
    if (P.shadows) { const Sh = window.__shadows; Sh.force = true; Sh.update(c); Sh.update(c); Sh.force = false; }
    return `close to ${best.k} #${best.i} at ${best.r.toFixed(1)} m, ${(best.y - H.atXZ(best.x, best.z)).toFixed(1)} m up`;
  };
  // part 7: the herd silhouettes (herdSilhouette.js) of the group of the nearest animal whose mesh name matches re (after
  // prep({ animals }), before the dump): the client's own HerdSilhouette (the ground control's) updated as if that animal were
  // the player (sil.update(group, me): the group's species mark the stencil, the other members drawn as silhouettes), its group
  // into the held scene; the dump carries the marked species and each silhouette mesh's count and arrays (P.animals.sil)
  P.silhouettes = (re = '') => {
    const W = we(), A = W.animals, sil = W.ground?.sil, rx = new RegExp(re), c = W.camera.position, L = A.speciesList();
    if (!sil) return 'no silhouettes (no ground control)';
    let best = null; for (const a of A.list) { if (!a.group || a.culled || a.slot < 0 || !rx.test(L[a.sp]?.code || '') && !rx.test(A.meshes[a.sp]?.name || '')) continue; const d = Math.hypot(a.x - c.x, a.z - c.z); if (!best || d < best[0]) best = [d, a]; }
    if (!best) return 'no animal in a group';
    const me = best[1]; sil.update(me.group, me, null); P.scene.add(sil.group); P.animals.sil = { sil, me };
    return `silhouettes of ${L[me.sp].code}'s group (${A.list.filter(a => a.group === me.group).length}), marked ${[...sil.marked].join(',')}, drawn ${[...sil.meshes.values()].map(m => m.count).join(',')}`;
  };
  P.noSil = () => { const g = P.animals?.sil?.sil.group; if (!g) return P.capture(); g.visible = false; const r = P.capture(); g.visible = true; return r; };
  // the same held frame without the water, and without one part of it ('ponds', 'streams', 'falls'); it casts nothing
  P.noWater = () => { const G = we().water.group; if (!P.water) return P.capture(); G.visible = false; const r = P.capture(); G.visible = true; return r; };
  P.noWaterPart = part => { if (!P.water) return P.capture(); const S = P.water.S, M = Object.entries(S.waterMeshes(we().water)).filter(([k, m]) => m && S.WATER_PARTS[k] === part).map(([, m]) => m), v = M.map(m => m.visible);
    M.forEach(m => { m.visible = false; }); const r = P.capture(); M.forEach((m, i) => { m.visible = v[i]; }); return r; };
  P.noSheets = () => { const m = we().grass.sets.sheets.mesh; if (!P.grass?.sheets) return P.capture(); const v = m.visible; m.visible = false; const r = P.capture(); m.visible = v; return r; };
  // the same held frame without grass's shells
  P.noShells = () => { const m = we().grass.shells.mesh; if (!P.grass?.shells) return P.capture(); const v = m.visible; m.visible = false; const r = P.capture(); m.visible = v; return r; };
  // the same held frame with the twig shrubs as domes (their close meshes hidden, twBase -1: module 6 step 1's frame)
  P.noTwigs = () => { const F = P.shrubs, T = F?.twigs; if (!T) return P.capture(); const b = Float32Array.from(F.uniforms.twBase.value), v = T.group.visible;
    T.group.visible = false; F.uniforms.twBase.value.fill(-1); const r = P.capture(); T.group.visible = v; F.uniforms.twBase.value.set(b); return r; };
  // the same held frame without the shrub field's casters and contact AO (the field drawn)
  P.noShrubCasters = () => { const S = window.__shadows; if (!S) return P.capture(); const C = S.clumpProxies.filter(p => p.parent === S.scene), A = S.ao, Q = A.shrubs?.parent === A.scene ? A.shrubs : null;
    for (const p of C) S.scene.remove(p); if (Q) A.scene.remove(Q); A.version = 'off'; reshadow();
    const r = P.capture(); for (const p of C) S.scene.add(p); if (Q) A.scene.add(Q); A.version = 'on'; reshadow(); return r; };
  // the canvas's alpha set to 1 after the render (the far impostors' alpha to coverage leaves it below 1 on partly covered
  // pixels, and toDataURL would un-premultiply those into a pale salt): the capture is the drawing buffer's RGB as stored,
  // what the screen shows over the page's black. The WebGPU page's canvas is opaque for the same reason.
  // the wind held at the dumped values (the client's loop and weather move time, windDir and windStrength between calls; the twigs' flutter shows it)
  P.capture = () => { const W = we(), gl = W.renderer.getContext(); if (P.windT) { const U = W.terrain.uniforms; U.time.value = P.windT[0]; U.windDir.value.copy(P.windT[1]); U.windStrength.value = P.windT[2]; } W.renderer.setRenderTarget(null); W.renderer.render(P.scene, W.camera); W.renderer.state.buffers.color.setMask(true);
    const cc = gl.getParameter(gl.COLOR_CLEAR_VALUE); gl.colorMask(false, false, false, true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.colorMask(true, true, true, true); gl.clearColor(cc[0], cc[1], cc[2], cc[3]); return W.renderer.domElement.toDataURL('image/png'); };
  P.bench = (o = { k: 8, rounds: 15 }) => we().gpu.bench({ frame: () => { const W = we(); W.renderer.setRenderTarget(null); W.renderer.render(P.scene, W.camera); } }, o);
  P.info = () => { const W = we(), i = W.renderer.info; i.reset(); W.renderer.render(P.scene, W.camera); return { calls: i.render.calls, tris: i.render.triangles }; };
  // another WebGL client (unchanged.sh: the client before and after a shared-module change) set to a dumped state
  P.apply = s => {
    const W = we(), c = W.camera;
    const set = (o, v) => { const cur = o.value; if (cur == null || typeof cur === 'number' || typeof cur === 'boolean') o.value = v; else if (Array.isArray(cur)) cur.forEach((e, i) => { if (e?.fromArray) e.fromArray(v[i]); else cur[i] = v[i]; }); else if (cur.isColor) cur.setRGB(v[0], v[1], v[2]); else if (cur.fromArray) cur.fromArray(v); };
    c.position.fromArray(s.camera.p); c.quaternion.fromArray(s.camera.q); c.fov = s.camera.fov; c.near = s.camera.near; c.far = s.camera.far; c.aspect = s.camera.aspect; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    if (s.date) W.terrain.setDate(new Date(s.date));
    const F = W.terrain.fine; if (F) { if (F.cur) F.hole(F.cur, { x0: 0, x1: 0, n0: 0, n1: 0 }); F.cur = null; F.job = null; W.terrain.update(c.position.x, c.position.z); }
    for (const [k, v] of Object.entries(s.uniforms)) { const o = W.terrain.uniforms[k]; if (o && !o.value?.isTexture) set(o, v); }
    for (const [k, v] of Object.entries(s.sky)) { const o = W.sky.sky.material.uniforms[k]; if (o) set(o, v); }
    W.renderer.toneMappingExposure = s.exposure;
    for (let i = 0; i < 8; i++) W.atmosphere.bakeClouds(W.renderer, c);
    if (s.lights && (P.trees || P.rocks || P.animals)) {   // the sky's two lights (the trees' Lambert reads them; the dump's uniforms do not carry them)
      const { sun, hemi } = W.sky, L = s.lights; sun.color.fromArray(L.sun[0]); sun.intensity = L.sun[1]; sun.position.fromArray(L.sun[2]); sun.target.position.fromArray(L.sun[3]);
      sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); hemi.color.fromArray(L.hemi[0]); hemi.groundColor.fromArray(L.hemi[1]); hemi.intensity = L.hemi[2];
    }
    if (s.trees && P.trees) applyTrees(W, s.trees, set);
    if (s.rocks && P.rocks) applyRocks(W, s.rocks);
    if (s.animals && P.animals) applyAnimals(W, s.animals);
    if (s.water && P.water) { const U = W.water.uniforms; set(U.uTime, s.water.u.uTime); set(U.fineRect, s.water.u.fineRect); set(U.fineBand, s.water.u.fineBand); }
    if (s.shadows && P.shadows) { const S = window.__shadows; S.force = true; S.update(c); S.update(c); S.force = false; }
    return 'applied';
  };
  // the animals' dumped state into this client (unchanged.sh with PREP animals; the page's applyState does the same): the
  // far-herds meshes made, every mesh hidden, then each dumped mesh's count and instance arrays set and shown, the live rows
  const applyAnimals = (W, D) => {
    const A = W.animals, S = P.animals.S;
    A.farT ||= { meshes: new Map(), acc: 0, used: new Set() };
    for (const d of Object.values(D.meshes)) if (d.far != null) A.farMesh(d.far, d.n);
    const M = S.animalMeshes(A);
    for (const { mesh } of Object.values(M)) mesh.visible = false;
    for (const [k, d] of Object.entries(D.meshes)) { const m = M[k]?.mesh; if (!m) continue;
      m.count = d.n; m.instanceMatrix.array.set(d.m); m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.needsUpdate = true;
      for (const a of S.INST_ATTRS) if (d[a]) { const at = m.geometry.attributes[a]; at.array.set(d[a]); at.clearUpdateRanges(); at.needsUpdate = true; }
      m.visible = true;
      const md = S.modelOf(A, m), r = S.liveRows(md); if (r && D.live[md.live.tex.name]) { r.set(D.live[md.live.tex.name]); md.live.tex.needsUpdate = true; } }
    P.animals.M.SELF_LIT.value = D.selfLit;
  };
  // the trees' dumped state into this client (unchanged.sh with PREP trees): wind, bark weather, LOD uniforms (the near
  // sets re-chosen about the dumped eye), the materials' values, and the AO map about the camera. P.treeMats must be
  // loaded (P.loadTreeMats) first; call capture in the same evaluation, as the client's loop moves the wind between calls
  const applyTrees = (W, t, set) => {
    const V = W.veg, L = V.lodU, m = P.treeMats;
    set(m.windUniforms.time, t.wind.time); set(m.windUniforms.windDir, t.wind.windDir); set(m.windUniforms.windStrength, t.wind.windStrength); set(m.barkUniforms.barkWx, t.barkWx);
    for (const k of ['lodEye', 'lodR', 'closeEye', 'closeR']) set(L[k], t.lod[k]);
    V.update(L.lodEye.value.x, L.lodEye.value.z, true);
    for (const k of ['seatF', 'seatB', 'seatOn']) set(L[k], t.lod[k]);
    for (const [id, sp] of Object.entries(t.species)) {
      const cm = V.canopyMat[id].near, bm = V.barkMat[id].near;
      cm.color.fromArray(sp.canopy.color); cm.alphaTest = sp.canopy.alphaTest; for (const [k, v] of Object.entries(sp.canopy.u)) if (cm.userData[k]) set(cm.userData[k], v);
      bm.color.fromArray(sp.trunk.color); bm.normalScale.fromArray(sp.trunk.normalScale); set(bm.userData.barkSp, sp.trunk.barkSp);
    }
    const S = window.__shadows, A = S.ao; A.centre = null; A.version = 'apply'; S.updateAO(W.camera);
  };
  // the rocks' dumped state into this client (unchanged.sh with PREP rocks): filled about the dumped centres, re-seated, the
  // casters' eye at the camera (P.rockConsts must be loaded: P.loadTreeMats does it)
  const applyRocks = (W, r) => {
    const R = W.rocks, K = { ...P.rockConsts, NEAR_SET: P.rockConsts.NEAR_SET ?? 310, FAR_SET: P.rockConsts.FAR_SET ?? 1700 }, v3 = a => ({ x: a[0], y: a[1], z: a[2] });   // (the two sets' radii were exported with module 8: a client before it has them unexported)
    if (r.near) { R.fill(['close', 'near', 'bclose', 'bould', 'peb'], r.near[0], r.near[1], r.near[2], K.NEAR_SET, K.NEAR_SET - K.NEAR_R - K.NEAR_W); R.nearCentre = v3(r.near); }
    if (r.far) { R.fill(['far'], r.far[0], r.far[1], r.far[2], K.FAR_SET, K.FAR_SET - K.FAR_R1); R.farCentre = v3(r.far); }
    R.fine = null; R.update(W.camera);
  };
  P.loadTreeMats = async () => { P.treeMats = { windUniforms: (await import(new URL('src/wind.js', location.href).href)).windUniforms, barkUniforms: (await import(new URL('src/treegen.js', location.href).href)).barkUniforms };
    P.rockConsts = await import(new URL('src/rocks.js', location.href).href); return 'ok'; };
  // the same wall-time cross-check as the WebGPU page's __wg.wall
  // sh: 'c0' the shadows' own update each frame first (cascade 0 re-rendered), 'all' every cascade (as __wg.wall)
  P.wall = async ({ k = 16, rounds = 9, sh = null } = {}) => {
    const W = we(), gl = W.renderer.getContext(), main = () => { W.renderer.setRenderTarget(null); W.renderer.render(P.scene, W.camera); };
    const draw = sh ? () => { const S = window.__shadows; S.force = sh === 'all'; S.update(W.camera); S.force = false; main(); } : main;
    const idle = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (;;) { const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break; await new Promise(q => setTimeout(q, 0)); } gl.deleteSync(f); };
    draw(); await idle(); const out = [];
    for (let r = 0; r < rounds; r++) { await idle(); const t0 = performance.now(); for (let i = 0; i < k; i++) draw(); await idle(); out.push((performance.now() - t0) / k); }
    out.sort((a, b) => a - b); return { ms: +out[out.length >> 1].toFixed(2), min: +out[0].toFixed(2), max: +out[out.length - 1].toFixed(2) };
  };
  // the CPU side of the frame: K frames submitted back to back, the queue idle before (the WebGPU page's __wg.cpu)
  P.cpu = async ({ k = 16, rounds = 9 } = {}) => {
    const W = we(), gl = W.renderer.getContext(), draw = () => { W.renderer.setRenderTarget(null); W.renderer.render(P.scene, W.camera); };
    const idle = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (;;) { const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break; await new Promise(q => setTimeout(q, 0)); } gl.deleteSync(f); };
    draw(); await idle(); const out = [], slope = [];
    for (let r = 0; r < rounds; r++) { await idle(); let t0 = performance.now(); for (let i = 0; i < k; i++) draw(); const tk = performance.now() - t0; out.push(tk / k);
      await idle(); t0 = performance.now(); for (let i = 0; i < 2 * k; i++) draw(); slope.push((performance.now() - t0 - tk) / k); }
    const med = a => +[...a].sort((x, y) => x - y)[a.length >> 1].toFixed(3);
    return { ms: med(out), min: +Math.min(...out).toFixed(3), slope: med(slope) };
  };
  // ---- the ground cover (docs/webgpu-port.md, "The ground cover"), wrapping prep, dump and apply. prep({ forbs: true }): the
  // client's Forbs into the held scene, staged again about the held camera by its own update (with the fine square and the
  // micro patch as prep left them); dump's cover.forbs: its own uniforms (not the terrain's), season and month, its records'
  // count and checksum; apply stages it the same way; noForbs the same held frame without it
  { const prep0 = P.prep, dump0 = P.dump, apply0 = P.apply;
    // (from an empty cell cache: the game's cached cells can be older than its inputs now, 4613 forbs cached against 4610 made
    // again at home's meadow; the page makes every cell at the held state)
    const stage = M => { we().camera.updateMatrixWorld(true); M.cache.clear(); M.mixCache.clear(); M.last = null; M.update(we().camera, null); };
    const own = (W, U) => { const u = {}; for (const [k, o] of Object.entries(U)) { if (k in W.terrain.uniforms || o.value?.isTexture) continue; const v = ArrayBuffer.isView(o.value) ? Array.from(o.value) : ser(o.value); if (v !== undefined) u[k] = v; } return u; };
    // a picture atlas's canvas summed (its bytes as drawn: the canvas 2D raster can differ between page loads)
    const atlasSum = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let t = 0; for (let i = 0; i < d.length; i++) t += d[i] * (1 + (i % 251)); return t; };
    P.prep = async (o = {}) => { const r = await prep0(o), W = we(); P.cover = {};
      if (o.forbs) { P.scene.add(W.forbs.group); stage(W.forbs); P.cover.forbs = true; }
      return r + (o.forbs ? ` with the forbs (${W.forbs.n})` : ''); };
    P.dump = async () => { const s = await dump0(), W = we(), F = W.forbs;
      s.cover = { forbs: P.cover?.forbs ? { u: own(W, F.uniforms), season: F.season, month: F.month, atlas: atlasSum(F.canvas), n: F.n, sum: sum(F.buf.array, F.n * 10), last: F.last, visible: F.mesh.visible } : null };
      return s; };
    P.apply = s => { const r = apply0(s); if (s.cover?.forbs && P.cover?.forbs) stage(we().forbs); return r; };
    P.noForbs = () => { const G = we().forbs.group; if (!P.cover?.forbs) return P.capture(); G.visible = false; const r = P.capture(); G.visible = true; return r; };
  }
  // the ground cover, part 2: prep({ emergents: true }) the client's Emergents the same way (staged again about the held
  // camera from an empty cell cache); dump's cover.emergents; noEmergents
  { const prep0 = P.prep, dump0 = P.dump, apply0 = P.apply;
    const stage = M => { we().camera.updateMatrixWorld(true); M.cache.clear(); M.mixCache.clear(); M.last = null; M.update(we().camera, null); };
    const atlasSum = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let t = 0; for (let i = 0; i < d.length; i++) t += d[i] * (1 + (i % 251)); return t; };
    P.prep = async (o = {}) => { const r = await prep0(o), W = we(); if (o.emergents) { P.scene.add(W.emergents.group); stage(W.emergents); P.cover.emergents = true; }
      return r + (o.emergents ? ` with the emergents (${W.emergents.n})` : ''); };
    P.dump = async () => { const s = await dump0(), W = we(), E = W.emergents, u = {};
      if (P.cover?.emergents) for (const [k, o] of Object.entries(E.uniforms)) { if (k in W.terrain.uniforms || o.value?.isTexture) continue; const v = ser(o.value); if (v !== undefined) u[k] = v; }
      s.cover.emergents = P.cover?.emergents ? { u, season: E.season, month: E.month, atlas: atlasSum(E.canvas), n: E.n, sum: sum(E.buf.array, E.n * 8), last: E.last, visible: E.mesh.visible, enabled: E.enabled } : null;
      return s; };
    P.apply = s => { const r = apply0(s); if (s.cover?.emergents && P.cover?.emergents) stage(we().emergents); return r; };
    P.noEmergents = () => { const G = we().emergents.group; if (!P.cover?.emergents) return P.capture(); G.visible = false; const r = P.capture(); G.visible = true; return r; };
  }
  // the ground cover, part 3: prep({ litter: true }) the client's Litter (litter.js: the ring round a small body; set the body
  // scale under 0.6 first) into the held scene with the sky's two lights (its Lambert materials' own), its cells made again
  // from none about the body by its own update (the fine square and micro patch as prep left them); dump's cover.litter:
  // the scale, ring and body position, the near plants its crowns are built from (vegetation.js nearPlants: the fields
  // buildCrowns reads), and per kind the count and checksums of its instance arrays; noLitter
  { const prep0 = P.prep, dump0 = P.dump, apply0 = P.apply;
    const lit = W => P.litterL || (P.litterL = W.scene.getObjectByName('litter')?.userData.litter);   // (held: prep moves its group into the held scene)
    const stage = (W, L) => { L.cells.clear(); L.fillAt = null; L.dirty = true;
      for (let n = 0; n < 3000 && L.maskGen; n++) L.update(0, W.camera, W.flight.pos);
      let k = -1; for (let n = 0; n < 3000; n++) { L.update(0, W.camera, W.flight.pos); const c = L.stats.planned + L.stats.reseats; if (c === k && !L.dirty) break; k = c; } };
    P.prep = async (o = {}) => { const r = await prep0(o), W = we(), L = lit(W);
      if (o.litter) { if (!L?.enabled) throw new Error('prep litter: no litter'); P.scene.add(L.group); if (W.sky.sun.parent !== P.scene) { P.scene.add(W.sky.sun); P.scene.add(W.sky.sun.target); P.scene.add(W.sky.hemi); } stage(W, L); P.cover.litter = true; }
      return r + (o.litter ? ` with the litter (${L.meshes ? Object.values(L.meshes).reduce((a, m) => a + m.count, 0) : 0}, scale ${L.scale})` : ''); };
    P.litterSums = L => Object.fromEntries(Object.entries(L.meshes).map(([k, m]) => [k, { n: m.count, m: sum(m.instanceMatrix.array, m.count * 16), c: sum(m.geometry.attributes.aLitC.array, m.count * 3), r: sum(m.geometry.attributes.aLitR.array, m.count * 3), visible: m.visible }]));
    P.dump = async () => { const s = await dump0(), W = we(), L = lit(W);
      s.cover.litter = P.cover?.litter ? { scale: L.scale, R: L.R, ring: L.ring.value.toArray(), pos: [W.flight.pos.x, W.flight.pos.y, W.flight.pos.z], visible: L.group.visible,
        plants: (W.veg?.nearPlants || []).map(p => ({ id: p.id, species: p.species, x: p.x, z: p.z, crownR: p.crownR, trunkR: p.trunkR, old: p.old, snag: p.snag })),
        kinds: P.litterSums(L), cells: L.cells.size, sv: L._sv ? L._sv.toArray() : null } : null;   // sv: the acorns' one size (litter.js seat: the first acorn's, kept)
      return s; };
    P.apply = s => { const r = apply0(s), W = we(); if (s.cover?.litter && P.cover?.litter) stage(W, lit(W)); return r; };
    P.noLitter = () => { const G = lit(we())?.group; if (!P.cover?.litter) return P.capture(); G.visible = false; const r = P.capture(); G.visible = true; return r; };
  }
  // the ground cover, part 4: prep({ fruit: true }) the client's Fruit (fruit.js, for the body the game is in) into the held
  // scene with the sky's two lights, its arrays rebuilt by its own rebuild about the body; dump's cover.fruit: the body,
  // season, key and uniforms, the plants its gather() finds there, and per mesh the count, checksums and whether its model
  // is drawn; noFruit
  { const prep0 = P.prep, dump0 = P.dump, apply0 = P.apply;
    const fr = W => P.fruitF || (P.fruitF = W.fruit);
    const sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
    const stage = (W, F) => { const p = W.flight.pos; F.update(0); F.U.body.value.set(p.x, p.z, F.U.body.value.z, F.U.body.value.w); F.rebuild(p.x, p.z); F.last = [p.x, p.z]; };
    P.prep = async (o = {}) => { const r = await prep0(o), W = we(), F = fr(W);
      if (o.fruit) { if (!F) throw new Error('prep fruit: no fruit'); P.scene.add(F.group); if (W.sky.sun.parent !== P.scene) { P.scene.add(W.sky.sun); P.scene.add(W.sky.sun.target); P.scene.add(W.sky.hemi); } stage(W, F); P.cover.fruit = true; }
      return r + (o.fruit ? ` with the fruit (${JSON.stringify(F.counts())})` : ''); };
    P.dump = async () => { const s = await dump0(), W = we(), F = fr(W);
      if (P.cover?.fruit) { const p = W.flight.pos, o = {};
        for (const [id, m] of F.meshes) if (m.count) o[id] = { n: m.count, m: sum(m.instanceMatrix.array, m.count * 16), c: sum(m.instanceColor.array, m.count * 3), p: sum(m.geometry.attributes.aPlant.array, m.count * 4), model: F.models.has(id) };
        const G = F.glow, n = G.count; o.glow = { n, m: sum(G.instanceMatrix.array, n * 16), c: sum(G.instanceColor.array, n * 3), s: sum(F.aSize.array, n), p: sum(F.gPlant.array, n * 4) };
        s.cover.fruit = { code: F.code, season: F.season(), key: F.key, all: F.all, k: F.k, active: F.active.size, pos: [p.x, p.z], plants: F.gather(p.x, p.z), u: { body: F.U.body.value.toArray(), self: F.U.self.value, gain: F.U.gain.value }, meshes: o, visible: F.group.visible }; }
      return s; };
    P.apply = s => { const r = apply0(s), W = we(); if (s.cover?.fruit && P.cover?.fruit) stage(W, fr(W)); return r; };
    P.noFruit = () => { const F = fr(we()); if (!P.cover?.fruit) return P.capture(); const v = F.group.visible; F.group.visible = false; const r = P.capture(); F.group.visible = v; return r; };
  }
  // the spirit's view (o.spirit: true, or { post: false } with the post quad hidden; docs/webgpu-port.md, "The spirit's
  // view"): the veil, the glows, the columns and every wisp (the player's and the six souls') into the held scene, and the
  // held frame drawn through the client's own SpiritLook.render (the world's pass, the post pass, the layer-1 redraw, the
  // souls' layer 2); the dump carries gpu/spiritState.js spiritState, which P.apply sets (unchanged.sh). P.noSpirit() the
  // same held frame with the world's pass alone; P.wallSpirit(o) P.wall over the spirit's frame
  { const prep0 = P.prep, dump0 = P.dump, cap0 = P.capture, apply0 = P.apply;
    P.prep = async (o = {}) => { P.spirit = null; const r = await prep0(o); if (!o.spirit) return r;
      const W = we(), S = W.spirit, V = S.view; P.spiritS = await import(new URL('src/gpu/spiritState.js', location.href).href);
      for (const x of [V.shell, V.glow, V.beam, ...P.spiritS.spiritWisps(S).map(w => w.group)]) P.scene.add(x);
      P.spirit = o.spirit === true ? {} : o.spirit; V.post.scene.children[0].visible = P.spirit.post !== false;
      return r + ' with the spirit\'s view' + (P.spirit.post === false ? ' (no post pass)' : ''); };
    P.dump = async () => { const s = await dump0(); if (P.spirit) s.spirit = P.spiritS.spiritState(we().spirit); return s; };
    const spiritFrame = () => { const W = we(); W.renderer.setRenderTarget(null); W.spirit.render(W.renderer, P.scene, W.camera); };
    P.capture = () => { if (!P.spirit) return cap0(); const W = we(), gl = W.renderer.getContext();
      if (P.windT) { const U = W.terrain.uniforms; U.time.value = P.windT[0]; U.windDir.value.copy(P.windT[1]); U.windStrength.value = P.windT[2]; }
      spiritFrame(); W.renderer.state.buffers.color.setMask(true);
      const cc = gl.getParameter(gl.COLOR_CLEAR_VALUE); gl.colorMask(false, false, false, true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.colorMask(true, true, true, true); gl.clearColor(cc[0], cc[1], cc[2], cc[3]); return W.renderer.domElement.toDataURL('image/png'); };
    P.noSpirit = () => cap0();
    P.apply = s => { const r = apply0(s); if (s.spirit && P.spirit) P.spiritS.applySpirit(we().spirit, s.spirit); return r; };
    P.wallSpirit = async ({ k = 16, rounds = 9 } = {}) => {
      const gl = we().renderer.getContext();
      const idle = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (;;) { const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break; await new Promise(q => setTimeout(q, 0)); } gl.deleteSync(f); };
      spiritFrame(); await idle(); const out = [];
      for (let r = 0; r < rounds; r++) { await idle(); const t0 = performance.now(); for (let i = 0; i < k; i++) spiritFrame(); await idle(); out.push((performance.now() - t0) / k); }
      out.sort((a, b) => a - b); return { ms: +out[out.length >> 1].toFixed(2), min: +out[0].toFixed(2), max: +out[out.length - 1].toFixed(2) }; };
  }
  // the weather's rain or snow (o.weather: true for the day's as it is, or { force: 'rain' | 'snow', rate }: forced through
  // the client's own Precip.update with the day's wind and light; docs/webgpu-port.md, "The weather"): the Precip's points
  // into the held scene; the dump carries gpu/weatherState.js precipState (uniforms, draw range, seeds), which P.apply sets
  // (unchanged.sh). P.noWeather() the same held frame without them
  { const prep0 = P.prep, dump0 = P.dump, apply0 = P.apply;
    P.prep = async (o = {}) => { P.weather = null; const r = await prep0(o); if (!o.weather) return r;
      const W = we(), g = o.weather === true ? {} : o.weather; P.wxS = await import(new URL('src/gpu/weatherState.js', location.href).href);
      const f = g.force ? P.wxS.forcePrecip(W.weather, g.force, g.rate ?? null) : null;
      P.scene.add(W.weather.precip.points); P.weather = { ...g, forced: f };
      return r + ' with the weather' + (f ? ` (${f.kind} ${f.rate}, ${f.n} drops)` : ` (${W.weather.precip.count || 0} drops)`); };
    P.dump = async () => { const s = await dump0(); if (P.weather) { s.weather = P.wxS.precipState(we().weather.precip); s.weather.forced = P.weather.forced; } return s; };
    P.apply = s => { const r = apply0(s); if (s.weather && P.weather) P.wxS.applyPrecip(we().weather.precip, s.weather); return r; };
    P.noWeather = () => { const pt = we().weather.precip.points, v = pt.visible; pt.visible = false; try { return P.capture(); } finally { pt.visible = v; } };
  }
  // the switch's plumbing, part a (docs/webgpu-port.md, "The switch's plumbing"): with prep({ trails: true }) the dump's
  // trails: every cell with trail repainted now by the game's own paintTrails (so the ground data holds each one's value
  // at this field clock), then the field's cells (index, T0, tT), its clock and size, and the ground data's level 0 red
  // read back (its weighted sum, and the byte at each cell's centre texel), for the page's writer (?trails=1) to paint and check
  { const dump0 = P.dump;
    const readRed = W => { const R = W.renderer, gl = R.getContext(), tex = W.terrain.uniforms.roads.value, from = tex.userData?.banded?.from;
      const w = from?.image?.width || tex.image?.width, h = from?.image?.height || tex.image?.height, g = tex.isExternalTexture ? tex.sourceTexture : R.properties.get(tex)?.__webglTexture;
      const fb = gl.createFramebuffer(), px = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g, 0);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); R.resetState();
      const red = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) red[i] = px[i * 4]; return { red, w, h }; };
    P.dump = async () => { const s = await dump0(); if (!P.trails) return s; const W = we(), A = W.animals, F = A?.fields; if (!F) { s.trails = null; return s; }
      for (let k = 0; k < F.T0.length; k++) if (F.T0[k] > 0) F.trailDirty.add(k);
      A._ptT = 0; A.paintTrails(0.016);
      const { red, w, h } = readRed(W), per = 10 / (W.tile.size / w), ks = [];
      for (let k = 0; k < F.T0.length; k++) if (F.T0[k] > 0) ks.push(k);
      let rsum = 0; for (let i = 0; i < red.length; i++) rsum += red[i] * (1 + (i % 251));
      s.trails = { N: F.N, h: F.h, k: ks, T0: ks.map(k => F.T0[k]), tT: ks.map(k => F.tT[k]), size: [w, h], rsum,
        red: ks.map(k => red[Math.floor((Math.floor(k / F.N) + 0.5) * per) * w + Math.floor((k % F.N + 0.5) * per)]) };
      return s; };
  }
  // module 10, part 8 (docs/webgpu-port.md, "the player's body"): prep({ animals, player: true }) puts the ground control's body
  // (groundControl.js meshFor's mesh, with the hero's shells under it) into the held scene and keeps its caster (cascade 0);
  // the dump's animals.player is gpu/playerState.js playerState (the model's name, the instance arrays, the look's yaw, the
  // snake's path, the live row, the shells), which the page builds and checks (__wg.animalCheck.player). P.noPlayer() the same
  // held frame without the body (its caster with it). Put the game in a body first (?as=, or playable.js playAs) and let it run.
  { const prep0 = P.prep, dump0 = P.dump;
    P.prep = async (o = {}) => { P.player = null; const r = await prep0(o); if (!o.player) return r;
      const W = we(); P.plS = await import(new URL('src/gpu/playerState.js', location.href).href);
      const b = P.plS.playerBody(W);
      if (!b) {   // the raven (gpu/ravenState.js): its flight body (the flying model) and the ground raven into the held scene
        P.rvS = await import(new URL('src/gpu/ravenState.js', location.href).href);
        const R = P.rvS.ravenBody(W); if (!R) throw new Error('prep player: the game is in no ground body and not the raven');
        const parts = [R.parent, R.ground].filter(Boolean); for (const o of parts) P.scene.add(o);
        P.player = { raven: R, parts };
        const S = window.__shadows; if (P.shadows && S) { for (const o of [R.group, R.ground]) for (const p of S.casters.get(o) || []) if (p.parent !== S.scene) S.scene.add(p); reshadow(); }
        return r + ` with the player's raven (${R.kind}${R.ground?.visible ? ', on the ground' : ''})`;
      }
      P.scene.add(b.mesh); P.player = b;
      const S = window.__shadows; if (P.shadows && S) { for (const p of S.casters.get(b.mesh) || []) if (p.parent !== S.scene) S.scene.add(p); reshadow(); }
      return r + ` with the player's body (${b.mesh.name}${b.hero ? ', the hero tier' : ''})`; };
    P.dump = async () => { const s = await dump0(); if (P.player && s.animals) s.animals.player = P.player.raven ? P.rvS.ravenState(P.player.raven, we().flight.headYaw) : P.plS.playerState(P.player, we().flight.headYaw); return s; };
    P.noPlayer = () => { const ms = P.player?.parts || (P.player?.mesh ? [P.player.mesh] : []); if (!ms.length) return P.capture(); const v = ms.map(m => m.visible); for (const m of ms) m.visible = false; reshadow(); const r = P.capture(); ms.forEach((m, i) => { m.visible = v[i]; }); reshadow(); return r; };
  }
  // the senses' overlays (docs/webgpu-port.md, "The senses' overlays"): prep({ senses: { scent, sniff, forage, quarry, sight,
  // carrion } }), each true or its options, with the player in a body (load.sh: the coyote): each module's own update run
  // at the held pose to the state asked for (below), its drawn objects moved into the held scene, the hooks that would
  // change a held frame set aside (gpu/sensesState.js holdSense); the dump carries each one's draw state (senseState),
  // which P.apply sets (unchanged.sh). P.noSense(name) the same held frame without it. In the order given:
  // scent: the sniff held (every source in reach shown) and its update run for `s` s (default 2: new strands faded in);
  // sniff: the sniff started and the wave run for `phase` s (default 1.2); forage: its update run and its halos placed;
  // quarry: the most central lit prey (else the nearest animal on the screen) selected, its ring placed at pulse phase `t`;
  // sight: its update run, every prey in view held lit and its marks run in (`s` s, default 1); carrion: two carcasses of
  // the nearest animal's species made ahead of the eye by the client's own make (a fresh one `d` m out, default 7, its
  // halo; one emptied to bones `d2` m out, default 10), its update and halos run. Nothing of it is logged
  { const prep0 = P.prep, dump0 = P.dump, apply0 = P.apply, F = 1 / 30;
    const of = (W, k) => ({ scent: W.scent, sniff: W.sniffWave, forage: W.forage, quarry: W.quarry, sight: W.sight, carrion: W.carrion })[k];
    const steps = (s, f) => { for (let i = 0, n = Math.round(s / F); i < n; i++) f(F); };
    const drive = {
      scent: (W, S, g) => { S.sniff(true); steps(g.s ?? 2, dt => S.update(dt)); return `${S.slots.filter(q => q.a && q.alpha > 0).length} strands`; },
      sniff: (W, S, g) => { S.clear(); W.scent.sniff(true); steps(g.phase ?? 1.2, dt => S.update(dt, true)); return S.last ? `${S.last.n} pulses, reach ${S.last.reach}` : 'no wave'; },
      forage: (W, S) => { steps(0.5, dt => S.update(dt)); S.placeHalos(W.flight.pos); return `${S.nHalo} halos, on ${S.on}`; },
      quarry: (W, Q, g) => { const lit = W.sight.litPrey(), E = W.camera.position, c = e => e.sx * e.sx + e.sy * e.sy;
        let a = lit.sort((p, q) => c(p) - c(q))[0]?.a; if (!a) { Q.mode = 'hunt'; a = Q.onScreen(-1, false).sort((p, q) => p.d - q.d)[0]?.a; }
        if (!a) return 'no target'; Q.select(a); Q.mode = 'hunt'; if (g.t !== undefined) Q.t = g.t; Q.place(); return `a target ${Math.hypot(a.x - E.x, a.z - E.z).toFixed(0)} m off`; },
      sight: (W, S, g) => { steps(0.5, dt => S.update(dt)); const P0 = W.flight.pos;
        const lit = () => { for (const e of S.track.values()) if (S.prey.has(e.a.sp) && e.inView && !e.a.dead && Math.hypot(e.a.x - P0.x, e.a.z - P0.z) < S.range[e.a.sp]) e.spotUntil = S.t + 5; };
        steps(g.s ?? 1, dt => { lit(); S.update(dt); }); S.marks.points.onBeforeRender(); return `${S.marks.geo.drawRange.count} marks, ${S.spikeGeo.instanceCount} spikes`; },
      carrion: (W, C, g) => { const A = W.animals, c = W.camera, f = c.getWorldDirection(new P.THREE.Vector3()); f.y = 0; f.normalize();
        const near = A.list.filter(a => !a.dead && !a.gone && a.sp !== undefined).sort((p, q) => Math.hypot(p.x - c.position.x, p.z - c.position.z) - Math.hypot(q.x - c.position.x, q.z - c.position.z))[0];
        if (!near) return 'no species'; const sp = A.speciesList()[near.sp], H = W.tile.heights, at = d => { const x = c.position.x + f.x * d, z = c.position.z + f.z * d; return { x, y: H.atXZ(x, z), z }; };
        const p1 = at(g.d ?? 7), p2 = at(g.d2 ?? 10), now = C.now();
        C.make({ id: 'harness carcass', one: sp.one, code: sp.code, ...p1, yaw: 0.6, size: 1, born: now - 1800 });
        C.make({ id: 'harness bones', one: sp.one, code: sp.code, ...p2, yaw: 2.1, size: 1, born: now - 3600, meat: 0 });
        C.stageT = 0; steps(0.2, dt => C.update(dt)); C.placeHalos(W.flight.pos); C.placeBones(); return `${C.nHalo} halos, ${C.nBones} bones`; },
    };
    P.prep = async (o = {}) => { P.senses = null; const r = await prep0(o); if (!o.senses) return r;
      const W = we(); P.senseS = await import(new URL('src/gpu/sensesState.js', location.href).href); P.senses = {}; P.senseNotes = {}; const out = [];
      for (const [k, g] of Object.entries(o.senses)) { if (!g) continue; const m = of(W, k); out.push(`${k}: ${drive[k](W, m, g === true ? {} : g)}`);
        for (const p of Object.values(P.senseS.senseParts(k, m))) P.scene.add(p.obj); P.senseS.holdSense(k, m); P.senses[k] = m; P.senseNotes[k] = out[out.length - 1]; }
      return r + ` with the senses (${out.join('; ')})`; };
    P.dump = async () => { const s = await dump0(); if (P.senses) { s.senses = {}; for (const [k, m] of Object.entries(P.senses)) s.senses[k] = { ...P.senseS.senseState(k, m), note: P.senseNotes[k] }; } return s; };
    P.apply = s => { const r = apply0(s); if (s.senses && P.senses) for (const [k, D] of Object.entries(s.senses)) if (P.senses[k]) P.senseS.applySense(k, P.senses[k], D); return r; };
    P.noSense = k => { const Q = Object.values(P.senseS.senseParts(k, P.senses[k])), v = Q.map(p => p.obj.visible); Q.forEach(p => { p.obj.visible = false; });
      try { return P.capture(); } finally { Q.forEach((p, i) => { p.obj.visible = v[i]; }); } };
  }
  // the games' overlays (docs/webgpu-port.md, "The games' overlays"): prep({ games: { dig, acorns, roads, first } }), each
  // true or its options, with the player in a body (load.sh: the coyote), each module driven by its own code to a state at
  // the held pose, its drawn objects moved into the held scene, the hooks that would change a held frame set aside
  // the carcass's body (P.closeToDead(d, h)): closeTo, from the dead body games.sh's carcass PRE made (the nearest dead one)
  P.closeToDead = (d = 5, h = 1.0) => { const W = we(), A = W.animals, c = W.camera;
    const a = A.list.filter(a => a.dead && !a.gone).sort((p, q) => Math.hypot(p.x - c.position.x, p.z - c.position.z) - Math.hypot(q.x - c.position.x, q.z - c.position.z))[0]; if (!a) return 'none dead';
    c.position.set(a.x + 0.05, c.position.y, a.z + 0.05); return P.closeTo(A.speciesList()[a.sp].one, d, h) + ` (decay ${(a.decay || 0).toFixed(2)}, fed ${(a.fed || 0).toFixed(2)})`; };
  P.closeToLit = (re = '', d = 8, h = 1.2) => { const W = we(), S = W.sight, A = W.animals, rx = new RegExp(re), c = W.camera;
    const hit = [...S.meshes].find(([k, m]) => m.visible && m.count && rx.test(A.speciesList()[k].one)); if (!hit) return 'none lit';
    const [k, m] = hit, a = m.instanceMatrix.array, i = m.count - 1;   /* a highlight instance as Sight.draw left it */
    c.position.set(a[i * 16 + 12] + 0.05, c.position.y, a[i * 16 + 14] + 0.05); return P.closeTo(re, d, h); };
  // (gpu/gamesState.js holdGame); the dump carries each one's draw state (gameState), which P.apply sets. P.noGame(name)
  // the same held frame without it. Nothing of it is logged or sent:
  // dig: a small system written into this page's world by the client's own applyEvent and drawEvent (as dispatch does,
  // nothing sent: the shared world is untouched): a hole `d` m ahead (default 5) and `s` m to the right (1.6), a tunnel of `n` `step` m
  // steps (12 of 0.3) across the view (12) going down to `depth` (0.25), a branch from its middle toward the eye, and a coyote's pit
  // over its far end opening it; meshed by the client's own Carve (its workers) until nothing is pending, then held: which
  // regions are drawn (visPass), the scent glow along the opened system and the trail over it (glowPass, with the player's
  // vole put in the tunnel's middle: tun), the roots about the tunnel (Roots.build), a few specks thrown from the pit; with
  // `xray` the underground view as a body in the tunnel has it (xk 1, the body's point at the tunnel's middle, the channel
  // and the fade on, two other animals underground as glows); with `look` the eye moved to that many metres from the pit,
  // looking down into it (for the near ground's stones, grain and roof roots, within 1.5 m of the eye; best without the
  // sun's shadows, which prep rendered about the first eye). The x-ray pass is the client's own xray on the held scene.
  { const prep0 = P.prep, dump0 = P.dump, apply0 = P.apply, cap0 = P.capture, F = 1 / 30;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const of = (W, k) => ({ dig: W.dig, acorns: W.acorns, roads: W.roads, first: P.firstHeld, highlights: W.sight })[k];
    const ahead = W => { const c = W.camera, f = c.getWorldDirection(c.position.clone()); f.y = 0; f.normalize(); return { c: c.position, f, r: { x: -f.z, z: f.x } }; };
    // the world made before the hold (the game's loop then runs the dig's own update: the ground's cut discs, the lights)
    const digBuild = async (W, g) => {
      const D = W.dig, M = await import(new URL('src/dig.js', location.href).href), A = ahead(W);
      const r = Object.values(M.DIGGERS).find(q => q.kind === 'tunnel').r, gy = (x, z) => D.groundY(x, z);
      const at = (d, s) => ({ x: A.c.x + A.f.x * d + A.r.x * s, z: A.c.z + A.f.z * d + A.r.z * s });
      // each event into this page's world alone (the client's own applyEvent and drawEvent, as dispatch does, nothing sent)
      const ev = e => { if (!M.applyEvent(D.world, e)) throw new Error(`prep games dig: the ${e.type} event was refused`); D.drawEvent(e); return e; };
      const d0 = g.d ?? 5, s0 = g.s ?? 1.6, n = g.n ?? 12, depth = g.depth ?? 0.25, step = g.step ?? 0.3;
      const h = at(d0, s0), hid = D.newId(); ev({ type: 'hole', id: hid, x: h.x, y: gy(h.x, h.z) - r, z: h.z, r });
      const dig = (from, p, down) => { const id = D.newId(), seg = D.newId(); ev({ type: 'dig', from, id, seg, x: p.x, y: gy(p.x, p.z) - r - down, z: p.z, r }); return { id, seg }; };
      const main = [{ id: hid }]; let prev = hid;
      for (let i = 1; i <= n; i++) { const p = at(d0 + 0.15 * Math.sin(i * 0.7), s0 - i * step), q = dig(prev, p, Math.min(i * 0.09, depth)); main.push(q); prev = q.id; }
      const mid = D.node(main[n >> 1].id); let bp = mid.id;
      for (let i = 1; i <= 4; i++) bp = dig(bp, { x: mid.x - A.f.x * i * step, z: mid.z - A.f.z * i * step }, depth).id;
      const end = D.node(main[n].id), y0 = gy(end.x, end.z), pd = y0 - end.y + r * 0.5, pid = D.newId();
      ev({ type: 'pit', id: pid, x: end.x, z: end.z, y0, r: 0.1 + 0.45 * pd, depth: pd, hx: end.x - A.f.x * 0.6, hz: end.z - A.f.z * 0.6 });
      ev({ type: 'open', pit: pid, segs: [main[n].seg] }); D.carve.touchPit(pid);
      const C = D.carve, t0 = performance.now();
      for (;;) { C.update(); const busy = C.dirty.size || C.busy.size || C.stale.size || C.seeds.size || [...C.regions.values()].some(R => R.dirty); if (!busy) break;
        if (performance.now() - t0 > 60000) throw new Error('prep games dig: the carve still meshing after 60 s'); await wait(30); }
      await wait(600);   // the dig's own update (four times a second: the openings' cut discs and lights) at least twice
      return { mid, other: [D.node(main[2].id), D.node(bp)], pit: pid, nodes: D.world.nodes.length };
    };
    const sunIn = W => { if (W.sky.sun.parent !== P.scene) { P.scene.add(W.sky.sun); P.scene.add(W.sky.sun.target); P.scene.add(W.sky.hemi); } };   // (the Lambert materials' lights)
    const drive = {
      // acorns: the game's own live set and marks about the held eye (refresh, layMarks; the carried acorns as the AI left
      // them), seen as a body that eats acorns sees them; two stash holes ahead within `r` m (80) given a count by a
      // stand-in world (one part full, one full: their labels and the full one's marker) and the granary tags the game
      // shows, all made by the client's own label, marker and granaryLabel from inputs the dump carries
      acorns: (W, A, g) => {
        A.camera = W.camera; A.food.visible = true; A.revealed = true; A.applyReveal(); A.refresh(); A.layMarks();
        const c = W.camera.position, f = ahead(W).f, R = g.r ?? 80, ins = [];
        const live = A.liveStashes.map(s => { const dx = s.x - c.x, dz = s.z - c.z, d = Math.hypot(dx, dz); return { s, d, k: (dx * f.x + dz * f.z) / d }; })
          .filter(q => q.d < R && q.k > 0.5).sort((a, b) => a.d - b.d);
        const pick = s => ({ id: s.id, info: { capacity: s.info.capacity }, x: s.x, y: s.y, z: s.z, nx: s.nx, nz: s.nz, tx: s.tx, top: s.top, tz: s.tz });
        if (live[0]) ins.push({ kind: 'label', id: live[0].s.id, count: Math.max(1, Math.floor(live[0].s.info.capacity / 3)), s: pick(live[0].s) });
        if (live[1]) { const s = live[1].s, cap = s.info.capacity; ins.push({ kind: 'label', id: s.id, count: cap, s: pick(s) }, { kind: 'marker', id: s.id, count: cap, s: pick(s) }); }
        for (const [id, sp] of A.granaryLabels) if (sp.visible) { const o = A.oakById(id); if (o) ins.push({ kind: 'granary', id, count: A.world.granaries[id] || 0, oak: { x: o.x, y: o.y, z: o.z, height: o.height, scale: o.scale }, at: A.granaryAt.get(id) || null, mine: id === A.family }); }
        P.gameS.applySprites(A, ins, { camera: W.camera }); P.gameInputs.acorns = { sprites: ins };
        P.scene.add(A.group); sunIn(W);
        return `${A.nuts.count} acorns, ${A.holes.count} stash holes (revealed), ${A.carriedNuts.count} carried, ${A.marks.count} marks, ${ins.map(q => q.kind).join(' ') || 'no sprites'}`;
      },
      // roads: the ghost roads shown (G), as the client built them from the tile at load (never drawn before: their arrays
      // still held, so the check sums them on both sides), uTime the clock's value now or `t`
      roads: (W, R, g) => {
        if (!R.mesh) return 'no roads on this tile';
        R.group.visible = true; R.mesh.material.uniforms.uTime.value = g.t ?? (performance.now() / 1000) % 10000;
        P.scene.add(R.group);
        return `${R.vertices} vertices, ${R.group.children.filter(o => o.isSprite).length} names, uTime ${R.mesh.material.uniforms.uTime.value.toFixed(2)}`;
      },
      // first: the first session's three kinds of column, made by the client's own Beam (FirstSession.prototype.markTree on
      // a stand-in) ahead of the eye: the player's oak's (26 m, gold) 25 m ahead, a body's (60 m, amber) 50 m ahead, a
      // known place's (700 m, pale blue) 600 m ahead, each run by its own update to its want (300 steps of 1/30 s)
      first: (W, H, g) => {
        const X = Object.create(Object.getPrototypeOf(W.first)); Object.assign(X, { scene: P.scene, tile: W.tile, tree: { x: 0, z: 0 }, treeBeam: null });
        X.markTree(); const Beam = X.treeBeam.constructor; X.treeBeam.dispose(P.scene);
        const A = ahead(W), at = (d, s) => [A.c.x + A.f.x * d + A.r.x * s, A.c.z + A.f.z * d + A.r.z * s];
        for (const [col, h, r, want, d, s] of [[0xffd27a, 26, 0.35, 0.9, 25, -6], [0xffc46a, 60, 0.7, 1.5, 50, 10], [0xdff3ff, 700, 2, 1, 600, -80]]) {
          const b = new Beam(P.scene, col, h, r), [x, z] = at(d, s); b.set(x, W.tile.heights.atXZ(x, z), z); b.want = want; H.beams.push(b);
        }
        for (let i = 0; i < 300; i++) for (const b of H.beams) b.update(F, W.camera);
        return `${H.beams.length} beams (${H.beams.map(b => b.mat.uniforms.uAmt.value.toFixed(3)).join(', ')})`;
      },
      // (P.closeToLit(re, d, h): closeTo, from a highlighted instance of that species as Sight.draw left it)
      // highlights: sight's highlighted bodies as the senses' sight prep left them (prep({ animals, senses: { sight },
      // games: { highlights } }): Sight.draw's meshes, one a species, the intensity in each matrix's [0][3])
      highlights: (W, S) => { P.scene.add(S.group); S.update = () => {};   /* held: the game's loop would re-test and clear them */ const on = [...S.meshes].filter(([, o]) => o.visible && o.count);
        return on.length ? on.map(([k, o]) => `${o.count} ${W.animals.speciesList()[k].one}`).join(', ') : 'none lit'; },
      dig: (W, D, g, B) => {
        const Q = Object.create(D); Q.tun = { a: B.mid.id, b: B.mid.id, t: 1, prev: -1 }; Q.glowPass();   // the scent glow from the player's vole in the tunnel (glowPass's own search), and the trail a canid's nose sees
        D.roots.build({ x: B.mid.x, y: B.mid.y, z: B.mid.z }); D.roots.at = { x: B.mid.x, z: B.mid.z };
        const p = D.world.byId.get(B.pit); D.sp.fill(0); for (let i = 0; i < 12; i++) { D.specksFrom(p.x, p.y0 - p.depth * 0.5, p.z, -1, 0, 0.012, F, 40, 0.9); D.specksStep(F); }
        if (g.xray) {   // the underground view as update() eases it in for a body in the tunnel
          D.xk = 1; D.xu.xrK.value = 1; D.xu.xrAt.value.set(B.mid.x, B.mid.y, B.mid.z); D.carve.setXray(true); D.fade.visible = true;
          const X = Object.create(D); X.animals = { codeOf: () => null }; X.xrList = B.other.map(o => ({ x: o.x, y: o.y, z: o.z })); X.xrBlobs();   // (two glows where animals underground would be: the client's own sizes for one of unknown kind)
        }
        if (g.look) {   // the eye moved to `look` m from the pit, looking down into it (the fine mesh rebuilt about it, as prep does)
          const c = W.camera, T = c.position.clone().set(p.x, p.y0 - p.depth * 0.6, p.z), h = T.clone().sub(c.position); h.y = 0; h.normalize();
          c.position.copy(T).addScaledVector(h, -g.look * 0.75); c.position.y += g.look * 0.66; c.lookAt(T); c.updateMatrixWorld(true);
          const Fm = W.terrain.fine; if (Fm) { if (Fm.cur) Fm.hole(Fm.cur, { x0: 0, x1: 0, n0: 0, n1: 0 }); Fm.cur = null; Fm.job = null; W.terrain.update(c.position.x, c.position.z); }
        }
        D.visPass();
        const R = P.gameS.drawnRegions(D);
        for (const q of R) { P.scene.add(q.mesh); P.scene.add(q.xmesh); }
        for (const o of [D.trail, D.specks, D.fade, D.blobs, D.roots.strands, D.roots.bulbs]) P.scene.add(o);
        sunIn(W);   // (the specks' Lambert)
        return `${R.length} regions drawn (${R.filter(q => q.mesh.visible).length} drawn, ${R.filter(q => q.xmesh.visible).length} in the x-ray), ${D.trail.geometry.instanceCount} trail spots, ${D.roots.strands.geometry.instanceCount} strands, ${D.roots.bulbs.geometry.instanceCount} bulbs, ${D.specks.count} specks, x-ray ${D.xk}`;
      },
    };
    P.prep = async (o = {}) => { P.games = null; const W = we(), G = o.games || {};
      const built = G.dig ? await digBuild(W, G.dig === true ? {} : G.dig) : null;
      const r = await prep0(o); if (!o.games) return r;
      P.gameS = await import(new URL('src/gpu/gamesState.js', location.href).href); P.games = {}; P.gameNotes = {}; P.gameInputs = {}; P.firstHeld = { beams: [] }; const out = [];
      for (const [k, g] of Object.entries(G)) { if (!g) continue; const m = of(W, k); out.push(`${k}: ${drive[k](W, m, g === true ? {} : g, built)}`);
        P.gameS.holdGame(k, m); P.games[k] = m; P.gameNotes[k] = out[out.length - 1]; }
      return r + ` with the games (${out.join('; ')})`; };
    // the held frame and, while the dig's x-ray is on, the client's own xray pass after it (main.js drawWorld), on the held scene
    P.capture = () => { const W = we(), D = P.games?.dig, R = W.renderer; if (!D || !(D.xk > 0.002)) return cap0();
      const r0 = R.render; R.render = function (s, c) { const out = r0.call(this, s, c); if (s === P.scene) { R.render = r0; const X = Object.create(D); X.scene = P.scene; X.xray(R); } return out; };
      try { return cap0(); } finally { R.render = r0; } };
    P.dump = async () => { const s = await dump0(); if (P.games) { s.games = {}; for (const [k, m] of Object.entries(P.games)) s.games[k] = { ...P.gameS.gameState(k, m, P.gameInputs[k]), note: P.gameNotes[k] }; } return s; };
    P.apply = s => { const r = apply0(s); if (s.games && P.games) for (const [k, D] of Object.entries(s.games)) if (P.games[k] && k !== 'dig') P.gameS.applyGame(k, P.games[k], D); return r; };
    P.noGame = k => P.gameS.withoutGame(k, P.games[k], () => P.capture());
  }
  return 'state ok';
})()
;(() => {
  // the trees' last pieces (docs/webgpu-port.md, "The trees' last pieces"; client/src/gpu/treeLifeState.js, imported by
  // both sides): prep({ closeLife, sqCut, dens }), each true or its options, after the module's own prep.
  // closeLife (with trees): the client's own CloseLife.update run at the held eye (its tests reset), its group into the held
  //   scene; the dump carries the eye, the month, the acorn world's granary counts and its sums. P.noLife().
  // sqCut (the game in the squirrel, up a tree: treelife.sh puts it there by the client's own attachWood): the cut's four
  //   values as the squirrel's own cutLeaves left them (LEAF_CUT); P.noCut() the same held frame with a.w 0.
  // dens (with games: { dig: { xray: true } }): a den planned off the tunnel's middle by the client's own applyEvent and
  //   drawEvent ('den', then 'denk' to `k`, default 0.35: nothing sent), the carve meshed again, the drawn regions into the
  //   held scene; the plans' outlines by the client's own Dens.update and the silhouette by its own aim, on a stand-in whose
  //   ground control is a tunneller with a den (found in DIGGERS by kind) in the tunnel, the mouse on the ground `sd` m
  //   (default 1.2) along the tunnel from the den. P.noDens(). Nothing of it is logged or sent.
  const P = window.__p, we = () => window.__we, prep0 = P.prep, dump0 = P.dump, wait = ms => new Promise(r => setTimeout(r, ms));
  const densBuild = async (W, g) => {
    const D = W.dig, M = await import(new URL('src/dig.js', location.href).href), T = P.THREE, B = D.xu.xrAt.value;
    const ev = e => { if (!M.applyEvent(D.world, e)) throw new Error(`prep dens: the ${e.type} event was refused`); D.drawEvent(e); return e; };
    const [code, spec] = Object.entries(M.DIGGERS).find(([, q]) => q.kind === 'tunnel' && q.den);
    const nodes = D.world.nodes.filter(n => n.segs && !n.room && !n.den), at = nodes.sort((a, b) => Math.hypot(a.x - B.x, a.z - B.z) - Math.hypot(b.x - B.x, b.z - B.z))[0];
    if (!at) throw new Error('prep dens: no tunnel node');
    const c = W.camera.position, f = c.clone().sub(new T.Vector3(at.x, c.y, at.z)).normalize(), r = spec.den.r, off = g.off ?? 0.12;
    const x = +(at.x + f.x * off).toFixed(4), z = +(at.z + f.z * off).toFixed(4), y = +(D.groundY(x, z) - spec.den.depth).toFixed(4), id = D.newId();
    ev({ type: 'den', id, seg: D.newId(), at: at.id, x, y, z, r, ax: at.x, ay: at.y, az: at.z, ar: Math.min(at.r, 0.12) });
    ev({ type: 'denk', id, k: g.k ?? 0.35 });
    const C = D.carve, t0 = performance.now();
    for (;;) { C.update(); const busy = C.dirty.size || C.busy.size || C.stale.size || C.seeds.size || [...C.regions.values()].some(R => R.dirty); if (!busy) break;
      if (performance.now() - t0 > 60000) throw new Error('prep dens: the carve still meshing after 60 s'); await wait(30); }
    D.visPass(); for (const q of P.gameS.drawnRegions(D)) { P.scene.add(q.mesh); P.scene.add(q.xmesh); }
    // the stand-in: the player a tunneller in the tunnel at its node `at`, underground (the outlines show within 15 m of it)
    const X = Object.create(D); X.gc = { on: true, mode: 'tunnel', code, flight: { pos: new T.Vector3(at.x, at.y, at.z), keys: new Set() }, say() {} }; X.tun = { a: at.id, b: at.id, t: 1, prev: -1 };
    const Dn = Object.create(D.dens); Dn.dig = X; Dn.job = null; Dn.update();
    // the silhouette: taken out (as press does, its id made now) and aimed at the ground `sd` m on from the den along the tunnel
    const s2 = nodes.filter(n => n !== at).sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z)), sd = g.sd ?? 1.2;
    const q = s2.find(n => Math.hypot(n.x - at.x, n.z - at.z) >= sd) || s2[s2.length - 1], gp = new T.Vector3(q.x, D.groundY(q.x, q.z), q.z).project(W.camera);
    Dn.placing = { ok: false, at: null, c: new T.Vector3(), r: spec.den.r, id: D.newId(), key: '' }; Dn.mouse = new T.Vector2(gp.x, gp.y); Dn.aim();
    for (const m of [D.dens.sil, ...D.dens.outlines]) P.scene.add(m);
    return `den ${id} off node ${at.id} (k ${g.k ?? 0.35}), ${D.dens.outlines.filter(m => m.visible).length} outlines, silhouette ${D.dens.sil.visible ? (Dn.placing.ok ? 'joining' : 'not joining') : 'not shown'}`;
  };
  P.prep = async (o = {}) => { P.life = P.cut = P.dens = null; const r = await prep0(o); const W = we(), out = [];
    if (o.closeLife || o.sqCut || o.dens) P.tlS = await import(new URL('src/gpu/treeLifeState.js', location.href).href);
    if (o.closeLife) { if (!P.trees) throw new Error('prep closeLife: needs trees'); const L = W.life, T = await import(new URL('src/terrain.js', location.href).href);
      P.life = { L, eye: W.camera.position.clone(), month: (T.seasonState.date || new Date()).getMonth() }; const st = P.tlS.lifeHold(L, P.life.eye); P.scene.add(L.group);
      out.push(`the close life (${st.granaries} granaries, ${st.holes} holes, ${st.acorns} acorns, ${st.galls} galls)`); }
    if (o.sqCut) { P.cut = (await import(new URL('src/squirrelControl.js', location.href).href)).LEAF_CUT; out.push(`the cut (${JSON.stringify(P.tlS.cutState(P.cut).a.map(v => +v.toFixed(3)))})`); }
    if (o.dens) { if (!P.games?.dig) throw new Error('prep dens: needs games: { dig }'); P.dens = W.dig.dens; out.push(await densBuild(W, o.dens === true ? {} : o.dens)); }
    return r + (out.length ? ` with ${out.join('; ')}` : ''); };
  P.dump = async () => { const s = await dump0(); if (P.life) s.closeLife = P.tlS.lifeState(P.life.L, P.life.eye, P.life.month); if (P.cut) s.sqCut = P.tlS.cutState(P.cut); if (P.dens) s.dens = P.tlS.densState(P.dens); return s; };
  P.noLife = () => P.tlS.withoutLife(P.life.L, () => P.capture());
  P.noCut = () => P.tlS.withoutCut(P.cut, () => P.capture());
  P.noDens = () => P.tlS.withoutDens(P.dens, () => P.capture());
  return 'tree life ok';
})()
