# The WebGPU port

The plan is `docs/webgpu-evaluation.md` §4; the reasons for its order are in `docs/decisions.md` (2026-12-18 and
2026-12-19). This file is the port's working record: where each module stands, the convention every module follows, what
was learned about three r186.1's TSL and WebGPURenderer (from its source), the numbers against the ship gate, and the
next module's plan. Update it with every commit of the port.

## Status

| # | Module | State |
|---|---|---|
| 1 | TSL function library: `atmosphere.js` (aerial perspective, sun and sky light, the cloud field and its shadows), `wind.js` (the gust field), `terrain.js` `NOISE_GLSL` and `GROUND_GLSL`, and the sward's hash, noise and strokes | Done: `client/src/gpu/atmosphere.js`, `wind.js`, `terrain.js`; checked function by function (below) |
| 2 | Terrain (chunks and the 2 m fine mesh) and the sky dome on an entry page | Done: `client/webgpu.html`, `client/src/gpu/main.js`, `terrain.js` (the chunks' material), `sky.js` (the dome and the cloud shadow bake), `output.js`; the page's own stale fine-mesh holes and cloud-bake origin fixed (2026-12-19, "The terrain's two patches at Lamar"); the cloud shadow map's v mirror fixed (2026-12-19, "The cloud shadow at Lamar in July"); the micro patch and its bakes in `gpu/micro.js` (2026-12-19, "The micro patch" under Checks: bakes exact, the frame with it on not yet matched) |
| 3 | Shadows (`shadows.js`: cascades, depth proxies, contact AO) | Sun shadows and contact AO done: `gpu/shadows.js` (`csmShadow`, the AO disc material), the client's own `Shadows` (`client/src/shadows.js`, unchanged) driving the page's renderer; checked by function and by held frames ("Shadows (step 3)" and "Contact AO" under Checks). Casters: the terrain only (101 chunk proxies); AO discs: none until the trees and shrubs come (module 4). `r186`'s `CSMShadowNode` not compared |
| 4 | treegen/vegetation | Step 1 done: the near tier (trunk and canopy) of one species, Douglas-fir, with its wind, drape, shadows (cast and received) and contact-AO discs: `gpu/treegen.js`, `gpu/vegetation.js`, the client's own `Vegetation` placing it; a `nodeMaterials` seam in `client/src/shadows.js`. Fallback matched; WebGPU matched but for alpha-test and silhouette edges ("Module 4, step 1"). Steps 2 and 3 done: the mid tier's crown-ellipsoid casters and Douglas-fir's mid tier (blob canopy, plain trunk, the near/mid and mid/far hand-overs), same result ("Module 4, step 2", "step 3"), no change to the client's modules. The far tier's bake runs on the page as the client's own code in a WebGL context of its own (equal to the bit, "Module 4, the far tier: where it stands"); step 4, Douglas-fir's far draw (impostors, the hand-over with the mid tier at `farR`): records equal to the bit, the new maths equal on the function grid, the fallback matched at the client's date and 0.3-1.0 levels off under a high July sun (open), WebGPU the edge class ("Module 4, step 4"). Step 5, its casters (crown ellipses in cascade 2) through the `far` Shadows takes: matched on the fallback at the client's date, the same open patch under a July sun ("Module 4, step 5"). Step 6, Douglas-fir's close tier (close cards with alpha to coverage, twigs, roots) on the client's own close sets: the fallback matched, WebGPU the edge class and an alpha-to-coverage pattern on the close foliage; the leaf level not ported ("Module 4, step 6"). Step 7, every species planted at Lamar (15) and home (55), shrubs included, at all four tiers with their casters (`?trees=all` or a list): three canopy light models, the shrubs' whole-plant hand-over and the mid cards ported once each, chosen from the material; sets and far records equal at five poses; the fallback matched on both dates but Lamar in July, where the sky's cloud shadow differs below the tree code; WebGPU the two recorded classes ("Module 4, step 7"). The leaf level still not ported; the close tier's leaf level on node materials (`gpu/leaves.js`, `?close=1&leaves=1`, 2026-12-20, "The leaf level": records equal, the game's flat normal ported) |
| 6 | shrubfield | Done: the far and near programs, the twig shrubs (close meshes on `twigMaterial`, their pictures baked by the client's own `TwigShrubs.bake` in a WebGL context of the page's own, `twigPicture` in the far program), and the field's casters and contact AO through `Shadows`' `nodeMaterials` seam (`gpu/shrubfield.js`, `?shrubs=1`). Records, twig sets and the pictures' atlas equal to the bit at seven poses on both dates; the fallback matched at every pose on both dates since the cast shadow went per vertex, as the GLSL's ("Task 1": `lamar_eye` in July 0.006-0.026 before, 0.000 after); WebGPU level with or ahead of the game at the sagebrush pose, `lamar_eye` and `home_eye` on a quiet GPU; WebGPU the edge and alpha-to-coverage class, densest on the twigs ("Module 6, step 1", "steps 2 and 3") |
| 7 | grass | Stock taken ("Module 7, grass: the stock, taken first"). Part 1 done: the client's own `Grass` built on the page (`?grass=1`), its season by its own `applyLook` and its frame by its own `update` (every one of its 41 uniforms equal to the game's at held poses, the per-frame fades included), and the shrub field grass's own ("Module 7, part 1", "parts 1 and 2"). Part 2 done: the sward shells on a node material (`gpu/grass.js`, `&shells=0`): grids equal, the fallback matched (under shrub shadows at home too since the cast shadow went per vertex, "Task 1": 0.09-1.0 levels over the shells' pixels before, 0.000 after), WebGPU the alpha-to-coverage grain | Part 3 done: the card atlas baked on the page by the client's own `Grass.bake` with its four programs in TSL (`gpu/grassBake.js`): the fallback's atlas equal to the game's to the bit at every level (two texels of 4.2 M by 1 at Lamar), WebGPU's level 0 off on 1.7-2.3 % of texels at blades' edges ("Module 7, part 3"). Part 4 done: the cards and the tussocks' casters (`gpu/grassCards.js`, `&cards=0`): records equal at four poses on both dates, the fallback matched, WebGPU the alpha-to-coverage class; the atlas's own differences a sixth of WebGPU's over the cards ("Module 7, part 4"). Part 6 done: the sward sheets (`gpu/grassSheets.js`, `&sheets=0`): records equal at both home eye-level poses on both dates, the fallback the game's (exact where no body blade stands in front), WebGPU the alpha-to-coverage class, the sheets free on both renderers ("Module 7, part 6"). Module 7 is in whole. Part 5 done: the near blades and the body tier (`gpu/grassBlades.js`, `&blades=0`): records equal at four poses on both dates; the fallback's near tiers matched, its body ring off by a pixel on a share of blades, traced to grass's `sin` hash rounding apart under the two compilers (a smooth stand-in in both matches the silhouettes); WebGPU the edge class, ahead of the game with the blades at both eye-level grassland poses ("Module 7, part 5") |
| 8 | rocks | Done: the client's own `Rocks` on the page (`?rocks=1`, `&rkc=0` without their casters), every rock mesh on a node material (`gpu/rocks.js`), its casters through a `caster` seam in `Shadows.addCaster`; records equal to the bit at six poses on both dates; the fallback the game's but for a pixel's shift at the patterns' hard edges at close range (32-bit world positions rounded apart by the two compilers), WebGPU that and the edge class; WebGPU ahead of the game with the rocks ("Module 8, rocks: the stock, taken first", "Module 8: the rocks on the page") |
| 9 | water | Done: the client's own `Water` on the page (`?water=1`; `&ponds=0`, `&streams=0`, `&falls=0`), the ponds and their dry pans, the streams with their white water and the dry beds, and the falls on node materials (`gpu/water.js`), records summed before upload (`gpu/waterSums.js`); records equal to the bit at seven poses on both dates; the fallback exact from the air and within 0.005 levels over the frame at eye level (the ripple normal's last bit through the glint), WebGPU 0.02-0.30 levels over the water; WebGPU ahead of the game with the water; two of the port's own bugs found by the checks (TSL's `mat2` order, the drape flag) ("Module 9", parts 1-3, "Module 9: time") |
| 10 | animals | Stock taken ("Module 10, animals: the stock, taken first"). Part 1 done: the client's own `Animals` on the page (`?animals=1`), the skinned herds with vertex colours (every lod and the far herds) on node materials (`gpu/animals.js`), checked by `gpu/animalSums.js`; kinds, program keys, geometry, records and live rows equal at eight poses on both tiles and dates; the fallback within 0.007 levels over the frame (face-seam pixels), WebGPU the outline and seam grain with no shift, 0.3-0.4 ms ahead of the game with them ("Module 10, part 1"). Part 2 done: their casters through the caster seam (cascade 0, `&acast=0`) and the skin models' planar shadows (`&aplanar=0`); casters equal at seven poses, the fallback within 0.15 levels over their shadows, WebGPU within 0.9; the fallback's eye-level 0.5 levels traced to the herds' trails, which the game paints on the GPU alone (the harness paints them out; the page cannot paint them yet); time not measured (load 11). Part 3 done: the part rig, the wings and the procedural bodies with their casters and planar shadows (`&arig=0`); records equal at seven poses (a hawk in flight, from below, a rodent close), the fallback within 0.7 levels over the animals, WebGPU the outline grain; the planar shadows' WebGPU tone traced to the depth test against the ground ("Module 10, part 3"). Part 4: the hero pool's caster proxies found keeping the disposed pre-hero geometry (a game bug, recorded, not fixed); the hero tier not ported ("Module 10, part 4"). Part 5 done: the textured tiers (the hero pool's and the ground raven's, `gpu/animalHero.js`, `&ahero=0`) with their casters, the hero pool's stale proxies copied as the game draws them; records and stale casters equal at two poses, the fallback within 0.03 levels over the animals, WebGPU the outline grain; what the stale proxy does to the game's frame captured (a running herd casts a standing pose) ("Module 10, part 5"). Part 6 done: the reptiles and the snakes (`gpu/animalReptiles.js`, `&areptile=0`) on part 3's materials, the hooded display and the player's path not ported; records equal at a lizard and a garter snake in July, the fallback the seam class, WebGPU the outline grain ("Module 10, part 6"). Part 7 done: the herd silhouettes (`gpu/animalSil.js`, `&asil=1`, the page's stencil buffer) with the stencil marks, the fallback within noise, WebGPU the same shape ("Module 10, part 7"). Part 8 done: the player's body from a held state (`gpu/playerState.js`, `gpu/player.js`), its head (`PLAYER_HEAD`), the hero's fur shells, the snake's path (`SN_PATH`) and the raven (`gpu/ravenState.js`, patched Lambert as a node material `gpu/lambert.js`); records the same at seven poses (puma, ground squirrel, coyote, garter snake, raven perched and flying), the fallback 0 to 1.05 levels over the body, WebGPU the outline grain; the close layer not done ("Module 10, part 8: the player's body, the held state"); follow-up: the hooded display in (the player's king cobra, the fallback exact), the player's lizard's fallback residue traced to the game's own float32 noise 5.7 km out (0.58 levels near the origin), not fixable on the page ("Module 10, part 8, follow-up"). Part 9: the planar shadows' depth bias swept, the mean shift removable (-16, -1) but the fringe not, so left at the game's (-2, -2) ("Module 10, part 9"). The WebGPU-only residues traced: the planar shadows' tone to their clip position's depth arithmetic (on WebGPU the GL projection and ANGLE's conversion, `gpu/shadows.js` `planarClip`, home -4 to -0.6), the far herds' pixels to the raster's direction (not the animals'), successive captures to a first frame after the state that differs (the harness now draws and drops it) ("The animals' WebGPU-only residues, traced"). Next: the player's body with the switch, the close layer on the page, the rings' hooded bodies, the depth format |
| spirit | the spirit's view (`spirit.js`) | Stock taken ("The spirit's view: the stock, taken first"). Part 1 done: the client's own `SpiritControl` on the page (`?spirit=1`), the veil, glows, columns, ribbons, mist (points as quads) and core on node materials (`gpu/spirit.js`), its frame through its own `render`; records equal at three air poses on both dates, the fallback the game's, WebGPU the veil's edge on the ridge ("The spirit's view, part 1"). Part 2 done: the post pass (`postMaterial`: the copy by `viewportTexture` inside the post render, `&post=0`): the fallback the game's to two levels, WebGPU adding nothing of its own; its copy about 0.5 ms on WebGPU (indicative, other lanes running) ("The spirit's view, part 2"). Waits on the animals lane: the playable species' layer-1 redraw beyond the skin path |
| 5, 11 | impostors (done with module 4's far tier) | |
| title | the start screen (`title.js`, `mapGlobe.js`, `relief.js`, `bodyRing.js`) | Stock taken ("The start screen: the stock, taken first"). Parts 1-4 done on a page of its own (`client/webgpu-title.html`, the client's `TitleScreen` with the stub hub): the globe, stars and dots (points as quads), the map and outlines, the relief, the rings (tracks, halo, beams, shadows, the wisp, the skin path's bodies through `gpu/animals.js`) on node materials; records, state and map pictures `same` on both backends at rest, hovered and chosen; the fallback the game's to 0.000-0.001 levels on average over the frame, WebGPU the edge and facet class; no WebGL-client line changed. Part 5 done: the rings' part-rig and procedural bodies through `gpu/animalParts.js` with the rings' fragment and the underwing light; home 76 of 83 bodies drawn, Lamar 70 of 74; the fallback the game's to 0.001 with the reptiles hidden, WebGPU the edge and facet class. Part 6 done: the reptiles and snakes on the rings through `gpu/animalReptiles.js`'s bodies; 83 of 83 drawn at home, 74 of 74 at Lamar, the fallback the game's to 0.001 over the frame with nothing hidden, WebGPU the edge and facet class ("The start screen, part 6"). No hero model draws on the rings ("The start screen, parts 1-6") |
| cover | ground cover: forbs, emergents, litter, fruit | Stock taken ("The ground cover: the stock, taken first"). Part 1 done: the client's own `Forbs` on the page (`?forbs=1`) on a node material (`gpu/forbs.js`); records, atlas and season equal at eight poses on both tiles and dates; the fallback within 0.004 levels of the forbs' change, WebGPU unbiased grain over their pixels (signed within 0.15 but dark edges on Lamar's snow, -0.3) ("The ground cover, part 1"). Part 2 done: `Emergents` (`?emergents=1`, `gpu/emergents.js`); records equal at six poses (Lamar has none), the fallback exact, WebGPU's difference the stems' edges, all of it alpha to coverage ("The ground cover, part 2"). Part 3 done: `Litter` (`?litter=1`, `gpu/litter.js`, eleven kinds on node materials); records equal at eight poses, the fallback within 0.1 levels of its change, WebGPU unbiased; a client bug in the acorns' size recorded, not fixed ("The ground cover, part 3"). Part 4 done: `Fruit` (`?fruit=1`, `&body=`, `gpu/fruit.js`: the fruit's Phong and seat, the additive glow); records equal at home on both dates (Lamar and the spirit draw none), both backends within a level ("The ground cover, part 4"). The ground cover is ported |
| weather | rain and snow (`weather.js` `Precip`) | Done: the client's own `Precip` on the world page (`?weather=1`, `&wx=rain|snow` running free), its points as instanced quads on a node material (`gpu/weather.js`), held from one dump (`gpu/weatherState.js`, rain and snow forced through the client's own `Precip.update`); uniforms and records `same` at four poses (home and Lamar, eye level and from the air) in rain and snow; the fallback the game's to a few levels on single pixels, WebGPU the streaks' edge grain; the game unchanged at 0 levels. ANGLE on Metal draws a point whose centre is off the screen, so the quads clip nothing by the centre ("The weather: rain and snow on the page") |
| plumbing | the switch's plumbing (`main.js`'s renderer, loss, warm-up, `gpuTimer`, `gpuUpload`, `gpuRelease`, the trails) | Stock taken ("The switch's plumbing: the stock, taken first"). On the page, each behind a parameter: the trail writer (`gpu/trails.js`, `?trails=1`, level 0 the game's to the byte), the release sweep (`gpu/release.js`, `?release=1`, 27.7 MB at Lamar all freed, an empty array in place of gpuRelease's null), the frame timer (`gpu/frameTimer.js`, `?ftimer=1`, its `busy` within 10% of the wall, feeds `RenderScale`) and device loss (`?devloss=1`, the reload rebuild), the load's uploads measured (`?upload=1`: the two images need banding). The seam in `main.js` proposed, not built ("part 3"): Aaron's call |
| senses | the senses' overlays (`scent.js`, `sniffWave.js`, `forage.js`, `quarry.js`, `sight.js`, `carrion.js`) | Stock taken ("The senses' overlays: the stock, taken first"). Part 1 done: the smell wisps (`gpu/scent.js`, `?scent=1`, points as quads) and the sniff's wave (`gpu/sniffWave.js`, `?sniff=1`, the ring's `LineLoop` as a closed `Line`), the client's own classes held from the game's draw state (`gpu/sensesState.js`); `senseCheck` `same` at two poses each, the fallback the game's to a level, WebGPU the game's but for the ground's grain under the wisps ("part 1"). Part 2 done: forage's halos, the quarry ring, sight's marks and spikes, carrion's halos and bones (`gpu/forage.js`, `quarry.js`, `sight.js`, `carrion.js`), `same` at every pose ("part 2"); sight's highlighted bodies wait on the animals' port |
| whole | the whole page held in one frame against the game (`scratch/webgpu-port/whole.sh`) | Done ("The whole page in one frame", 2026-12-20): every module held at once from one dump, at the two start views (20 Dec and July) and an eye-level pose on each tile; every record `same` but two informational ones; the fallback within 0.002 of the game from the air, the rest at eye level the leaf level's and grass's; two litter-check faults fixed in `gpu/main.js`; no frame time (the GPU was shared) |
| flipy | the checking mode (`?flipy=1`: the canvas pass rasterised upside down as ANGLE does; `gpu/flipy.js`) | Done for every module, the animals included since the merge ("The checking mode: the page drawn upside down", 2026-12-20): the flip's sign from `gpu/flipy.js` alone through four helpers, the upright WGSL unchanged (646 materials' hash equal to main's); the start views 0.010-0.013 from the game on WebGPU, home's eye 0.48 (the fallback 0.31); the animals' two files by `scratch/webgpu-port/flipy-animals.patch`, after their lane merges; grass, forbs, water and the herds left as findings |
| games | the games' overlays (`dig.js`, `digCarve.js`, `digRoots.js`, `acorns.js`, `roadsOverlay.js`, `firstSession.js`) | Stock taken ("The games' overlays: the stock, taken first"); the dig and its underground view on the page (`?dig=1`, part 1); the acorns and stashes (`?acorns=1`, part 2); the ghost roads (`?roads=1`, part 3); the first session's beams (`?first=1`, part 4); sight's highlighted bodies (`?highlights=1`, part 5); the carcass's body checked (`games.sh carcass`, part 6) |
| treelife | the trees' last pieces: the close life (`closeLife.js`), the squirrel's cut (`squirrelControl.js` 'sq-cut'), the dens' wireframes (`digDen.js`) | Stock taken ("The trees' last pieces: the stock, taken first"). Part 1 done: the close life (`?closelife=1`, `gpu/treeLife.js` on `lambertNodeMaterial`), record `same`, both backends the game's but a pixel's rim on each 2 cm decal; part 2: the squirrel's cut (`?sqcut=1`, `gpu/cutTerm.js`, `gpu/squirrelCut.js` material swap: no trace in the WGSL when off), fallback 0.000 over 39.5 % of the frame, one WebGL-client line (`export` on `LEAF_CUT`); part 3: the dens' wireframes (`?dens=1` with `?dig=1`, node basic materials, three's line list), records `same`, one-pixel wire placement the difference |

**Deferred from step 2, the micro patch** (`terrain.js` `MicroPatch`, the relief under the body): its mesh is drawn with
`MICRO_GLSL` and its relief is baked on the GPU into `WebGLRenderTarget`s with the renderer captured in the terrain
material's `onBeforeRender`. To port it: the bake as a node material drawn into a `RenderTarget` (float), read by the
patch's vertex node with `textureLoad`; the patch's fragment is the chunks' material with the relief's normal; the
renderer and camera handed to it by the page instead of `onBeforeRender` (node materials have no such hook that the
patch can rely on). The page turns it off (`terrain.setMicro(false)`), as the comparison frames from the WebGL client do.

## The two-renderer convention

Every module keeps its CPU side and its `{ value }` uniform objects where they are (`atmosphere.js` `uniforms`,
`wind.js` `windUniforms`, `terrain.js` `groundUniforms`, ...), shared by both renderers, and its GLSL stays beside them
until the cutover. Its WebGPU form is a file of the same name under `client/src/gpu/`, whose node materials read those
very objects through `gpu/shared.js`:

- `su(obj, type)`: one uniform node per shared object (every material that binds `atmo.sunDir` binds one uniform).
- `st(obj, kind)`: one texture node per shared texture object; it starts on a filterable stand-in when the object holds
  a Nearest one (see the sampler rule below).
- `new Table()` / `table.add(obj, type)`: many small uniform arrays packed into one `uniformArray` of vec4, with
  `element(i)` as the GLSL's `obj[i]` (a shader stage may bind 12 uniform buffers and each `uniformArray` is one).
- `syncShared()`, called before each render, copies the objects' numbers, arrays and textures into the nodes.
- A vector or matrix in a shared object is held by reference: mutate it in place (`.copy`, `.set`), never put a new
  object in `value` where a render can come before the next `syncShared()` (a bake, a cascade, several renders in one
  call). The node keeps reading the old object until the sync; the cloud bake's origin did ("The terrain's two patches
  at Lamar").

So CPU code that sets `uniforms.x.value` needs no change and knows nothing of nodes, and the page's CPU work is the
WebGL client's own code (`loadTile`, `Atmosphere`, `Terrain.build`, `setDateSteps`, `FineTerrain`). A shared module
changes only to export what the port reads (this step: `CLOUD_SLICES`, `CLOUD_BAKE_RES`, `CLOUD_BAKE_STRIPS`,
`CLOUD_LAYERS` in `atmosphere.js`, `ripUniforms` in `terrain.js`), and each such change is proved by a held-frame
comparison of the WebGL client before and after (`scratch/webgpu-port/unchanged.sh`).

Each TSL function builds the same expression as its GLSL namesake, in the same order, with the same constants. GLSL
`out` parameters and globals become returned objects (`cloudShapeAt` returns `{ x, d }`, `swardPaint` `{ col, cov }`,
`cliffShade` `{ c, n }`). Pure functions with no uniform or texture are `Fn` with a layout (emitted once as a shader
function); the rest are JS helpers that inline.

**Output.** The WebGL client tone maps (ACES) and encodes sRGB in each material, straight onto its 4x multisampled
canvas. The port does the same: the renderer is set to `NoToneMapping` and a linear output colour space, and each
material ends in `clientOutput` (`gpu/output.js`). With ACES set on the renderer, three r186.1 draws into a half-float
target and tone maps in an output pass (`?out=pass` on the page shows that mode).

## What r186.1 does (read in `build/three.webgpu.js` and `build/three.tsl.js`, three@0.186.1 from unpkg)

- `three.webgpu.js` and `three.module.js` both import `three.core.js`: loading both shares one core, so the shared
  modules' `import * as THREE from 'three'` makes classes the WebGPU renderer accepts. The pages' import map maps
  `three`, `three/webgpu`, `three/tsl` and `three/addons/` to r186.1.
- **TSL's `acesFilmicToneMapping` is not the GLSL's.** Its `RRTAndODTFit` computes
  `b = v * ((v + 0.4329510) * 0.983729) + 0.238081` where the GLSL has `v * (0.983729 * v + 0.4329510) + 0.238081`, so
  it comes out brighter: one 8-bit level on a quarter to a half of the values (`scratch/webgpu-port/tonemap.js`).
  `gpu/output.js` has the GLSL's version. The sRGB encodes agree to the bit.
- **Samplers are decided at compile time.** `WGSLNodeBuilder.isUnfilterable` (Nearest min and mag, an integer format,
  multisampled) leaves a texture without a sampler, and a texture swapped in later does not change it: a
  `textureSampleGrad` on a node that compiled with a 1x1 Nearest stand-in fails to build. Hence `st`'s filterable
  stand-ins, and the page waits for the ground detail's arrays before it makes the materials.
- **12 uniform buffers a stage**: each `uniformArray` is its own buffer; the ground's 13 arrays failed the bind group
  layout until packed (`Table`).
- A `Fn` with a layout is cached per backend and node (`buildFunctionNode`): keep uniforms and textures out of them.
- Timestamps: `new WebGPURenderer({ trackTimestamp: true })` (needs the adapter's `timestamp-query`, which this M1 Pro
  has); each render pass carries begin and end writes (`initTimestampQuery`), and
  `renderer.resolveTimestampsAsync('render')` resolves the pool and returns the summed milliseconds
  (`WebGPUTimestampQueryPool.resolveQueriesAsync`). On the WebGL2 backend the same call reads
  `EXT_disjoint_timer_query_webgl2` and its numbers here are 3-5x the wall time: not used. The returned number is the
  *sum* of the passes' own durations: when frames overlap on the GPU it counts the overlap more than once (3-4x the
  wall time here once nothing serialised the frames). `__wg.span` reads the same queries raw (first begin to last end).
- **`DynamicDrawUsage` attributes are uploaded on every render** (`Attributes.update`), not on a version change as in
  WebGL. Set an attribute static where the WebGPU path draws it unless it really changes every frame.
- **Uniforms default to `objectGroup`, which is "always updated"**: a `uniform()` or `uniformArray()` node shared by
  many draws is compared, and an array rewritten whole, once per draw. `.setGroup(renderGroup)` makes it once per render
  (`gpu/shared.js` does it for every shared uniform).
- Anisotropic filtering costs more on the WebGPU backend than on ANGLE here (about twice, on the ground detail's
  arrays at 8x): see "The CPU side" under Checks.
- `textureLoad`, `.depth(layer)`, `.grad(dx, dy)`, `.level(l)`, `textureSize`, `Loop({ start, end, condition, type })`,
  `Break`, `Continue`, `Discard`, `If/ElseIf/Else`, `select`, `uint` bit operations (`bitXor`, `shiftRight`) all
  generate what their GLSL counterparts do (the numeric checks below are exact).
- A texture's `onUpdate` runs on the WebGPU backend too, so `gpuRelease.js` drops a texture's bytes after its first
  upload there as well.
- **8 vertex buffers a pipeline** (`maxVertexBuffers` here; 16 attributes). Every non-interleaved attribute is a buffer
  of its own, so a mesh with 8 attributes and an instance matrix fails pipeline creation ("Vertex buffer count (9)
  exceeds the maximum"). Interleave (`gpu/vegetation.js` `interleaved()`).
- **`NodeMaterial.setupPosition` applies three's instancing to an `InstancedMesh` even when `vertexNode` is set**: the
  matrix is bound as four more attributes (`instancedMesh(object)`), emitted though the vertex node never reads them.
  Override `setupPosition` (return `positionLocal`) on a material that does its own instancing.
- **A node first used inside an `If` gets its temporary declared and assigned in that branch.** A sibling `If` that uses
  the same node reads the (zero) variable unassigned. Make shared nodes `.toVar()` before the branches.
- **A `renderGroup` uniform read in the fragment stage of a material drawn in several `render` calls a frame costs GPU
  time each render** (about 1.3 ms a cascade for the tree casters here; an object-group uniform costs nothing): keep
  shared `su` uniforms out of shadow-pass materials. Cause not found ("Module 4, step 1", Time).
- A `uniform` with `.onRenderUpdate(fn)` is refreshed at every `renderer.render` call. `gpu/shared.js` `su` copies a
  number once a frame (`syncShared`), so a value `Shadows` changes between its cascade renders (`U.lodR`) is read
  through `onRenderUpdate` instead.
- `screenCoordinate` is top-down on both backends (the fallback flips `gl_FragCoord`); the GLSL's `gl_FragCoord.y` is
  `screenSize.y - screenCoordinate.y` (the trees' dither).
- `readRenderTargetPixelsAsync` of an RG half-float target returns an empty array on the WebGL2 backend.
- Mipmaps: three's WebGPU mipmap pass and ANGLE/Metal's `glGenerateMipmap` differ by one level on some texels of the
  cloud noise (no simple CPU box filter reproduces the GL's: `scratch/webgpu-port/glmips.js`).
- **A texture node made without a uv applies the texture's uv matrix to every fetch, and so does every clone of it**
  (`TextureNode.clone` passes a null uv to the constructor, which sets `updateMatrix` from it): a mat3 uniform product per
  fetch in the WGSL and a node update per draw. `gpu/shared.js` makes its nodes without it and keeps that in their clones
  ("The speed lane"). A node whose value is swapped per draw by `onObjectUpdate` must keep the matrix (or another
  uniform): `TextureNode.setup` sets its update type from those uniforms alone.
- **A depth compare is fragment-only in three's builders, not in the languages.** `texture(depthTexture).compare(ref)`
  errors outside the fragment stage on both backends ("THREE.DepthTexture.compareFunction() does not support vertex
  shader"), but WGSL's `textureSampleCompareLevel` and GLSL ES 3's `texture(sampler2DShadow, vec3)` are both legal in a
  vertex stage, with the hardware's 2x2 filter. `gpu/shadows.js` `anyStage` wraps the tap's `generateSnippet` to write
  one of those two outside the fragment stage (2026-12-19, "Task 1" below), so a per-vertex shadow tap is the GLSL's own.
- **Three's WebGPU renderer sorts opaque draws by depth alone** (`painterSortStable`: group order, `renderOrder`, z, id),
  where its WebGL renderer sorts by program (material id) before depth. Two meshes the game draws in program order can
  come out interleaved on the page; a `renderOrder` between their neighbours' restores the game's order.
- **A `ShaderMaterial` is `forceSinglePass`; a `NodeMaterial` is not.** Both renderers draw a transparent `DoubleSide`
  material in two passes (back, then front) unless `forceSinglePass` is set, and three sets it on every `ShaderMaterial`.
  A node material standing in for one must set it too, or it doubles the draws (the water did: module 9, closed).
- **The fallback's canvas is always `alpha: true`** (three's WebGL backend says so "for performance reasons"); WebGPU
  honours `alpha`. Alpha to coverage leaves partial alpha in the canvas, which `toDataURL` un-premultiplies: captures
  of either page need an opaque canvas or an alpha clear first.
- **WebGPU on Metal dropped an assignment** that three's WGSL makes correctly (above, `vF`); the function grid is what
  caught it. A held frame would have shown it only as a little more edge-class difference.

## Checks

### Functions (step 1)

`client/webgpu_fn_test.html` (`fnTest.js`, `groundTest.js`; `scratch/webgpu-port/fntest.sh`) draws each function over a
64x64 grid of inputs into float targets: the GLSL original on a `WebGLRenderer`, the TSL on `WebGPURenderer` and on its
WebGL2 fallback, with the same uniform objects and the same textures (random bytes for the ground's). Largest absolute
difference per function, over all four channels:

| Function | WebGPU | WebGL2 fallback |
|---|---|---|
| wind: `gust`, `wNoise`, `wHash` (also at world coordinates) | 0 | 0 |
| `atmoSky`, `atmoLobe` / `atmoMieLobe` | 0 | 0 |
| `atmoT`, `atmosphereApply`, `atmoSplit` (transmittance and inscatter) | 2.4e-7 | 2.4e-7 |
| `cloudOnly`, `atmoCloudDensity` | 6e-8 | 0 |
| `cloudLarge`, `cloudBodyAt` | 0.04 | 0 |
| `cloudShapeAt`, `cloudCover0` | 0.05 in the shape, 0.35-0.49 in the cover | 0 |
| cloud noise sampled at level 0 | 0 | 0 |
| cloud noise at level 2 / auto level | 1/255 | 0 |
| `hash`, `hash4`, `vnoise`, `vnoise2`, `rnoise` | 0 (rnoise at 0.012 m: 1.5e-5) | 0 |
| `groundRefl`, `waterTintOf`, `groundWater`, `groundWeather` | 0 | 0 |
| `groundRecolour` (season, imagery, habitat paths) | 0 | 0 |
| `groundWeights`, `groundPave` at level 0 | 0 | 6e-8 |
| the same at level 1.5 | 0.015 | 6e-8 |
| `groundSkyOcclusion`, `groundContactAO`, `groundUv` | 0 | 0 |
| `groundAlbedo` | 0 | 6e-8 |
| `gHash2`, `gVnoise`, `gBare`, `gStrokes`, `gapQ`, the gap ground's cells | 0 | 0 |
| `dFdx`, `dFdy`, `fwidth` | 0 | 0 |

The WebGPU differences are all mip levels: three's WebGPU mipmap pass rounds some texels one level away from the GL's.
The cloud field magnifies it where it sits at its threshold, and the remainder in `cloudBodyAt`/`cloudShapeAt` stays
even with the GL's own mip levels uploaded (`?glmips=1`), in the warped (texture-dependent) lookups only; left open.

### Pictures (step 2)

The same held frame (terrain and sky only; sun shadows and contact AO out of the ground, the micro patch off, the cloud
shadows baked whole at the held state) from the WebGL client and the WebGPU page, 1920x1200 at pixel ratio 1.5 with 4x
MSAA, M1 Pro, Chrome 159 headless on the GPU (`scratch/webgpu-port/compare.sh`, `state.js`, `compare.py`; captures in
`scratch/webgpu-port/captures/`: WebGL | WebGPU | difference x8). Mean absolute difference in 8-bit levels, the share
of pixels more than 2 and more than 8 levels apart, the largest:

| Pose | WebGPU | WebGL2 fallback |
|---|---|---|
| Lamar (`utm12n_557_4964`) from the air, 150 m | 0.004; 0.03 %, 0 %; 14 | 0.000; 0 %, 0 %; 12 |
| Lamar at a coyote's eye | 0.51; 6.6 %, 1.8 %; 29 | 0.002; 0.02 %, 0 %; 24 |
| home (`utm10n_680_4280`) from the air | 0.008; 0.05 %, 0.01 %; 13 | 0.003; 0.02 %, 0 %; 13 |
| home at a coyote's eye | 0.63; 8.7 %, 1.6 %; 47 | 0.002; 0.01 %, 0 %; 31 |

Every difference explained:

- **Eye level, the near ground**: speckle in sub-pixel detail (the gap ground's 1.5 cm soil cells and 3.5 cm blades,
  the sward), equal on average (the mean signed difference by band of rows is under 0.03 levels). A pixel samples
  that detail at one point, so the slightest change of where it samples changes it: moving the WebGPU page's camera
  1 mm changes the frame more (0.0 -> mean 2.2, largest 62) than the renderer swap does. The fallback, which runs the
  same TSL, matches the WebGL client there (mean 0.002), so this comes from the WebGPU backend's rasterisation or
  interpolation in the last bits (inferred, not isolated), not from the shaders.
- **The cloud field, with clouds about**: the mip rounding above moves cloud edges and the holes of an overcast sky
  slightly, in the dome and in the baked shadow map; from the air on an overcast morning the ground under the moved
  shadow edges differed by up to 8 levels (a run before the final ones; the final runs had little cloud).
- **A few hundred pixels** (0.03 % or less) at silhouettes and the horizon, up to 10-30 levels: the multisample
  coverage of edges, on both backends.
- Fixed on the way: TSL's ACES (above; it made the whole WebGPU frame a level brighter on a third of its pixels); the
  cloud bake on the page drew before the held state reached its nodes.

### The WebGL client unchanged

`scratch/webgpu-port/unchanged.sh`: the WebGL client with the two shared modules as at the branch's base (5524e85) and
as on the branch, the same held terrain-and-sky frame from each (Lamar, from the air and at eye level), every pixel
compared. Before against after: 20 and 60 pixels of 2.3 million differ, by one level. The control, the same code loaded
twice (`BASE=HEAD`): 59 pixels (up to 4 levels) and 23 (one level). So the change is inside what two loads of the same
client differ by; the frames are not bit-identical from load to load (the cloud bake and the season colour are redone
on each load), so a bit-exact before/after was not available. The change itself is five `export`s.

**After module 4's `Shadows` seam** (2026-12-19; `BASE=f0855b5`, the three changed modules `shadows.js`,
`treegen.js`, `vegetation.js` swapped back for the "before" load). Two sets at the four standard poses (x 5000, z
-5000, yaw 0): the terrain and sky alone, and every species' near tier with the sun shadows and the AO discs
(`PREP='{shadows:true,trees:"all"}'`, which exercises `Shadows`' caster and AO materials, the code the seam touches).
For the tree set `unchanged.sh` now applies the dumped state and captures in one evaluation, and the dump carries the
sky's two lights (the first eye runs differed by up to 14 levels on average because the eye loads set the lights from
their own live state; with the lights held, see below). Largest pixel difference, mean 0.000 everywhere:

| Pose | Terrain and sky | With every species' near trees, shadows, AO | Control: the same code twice (`BASE=HEAD`), trees |
|---|---|---|---|
| Lamar air | 1 | 2 | |
| Lamar eye | 1 | 0 | 1 |
| home air | 12 (none over 2) | 11 (the same spot, none over 2) | |
| home eye | 0 | 0 | 8 |

The edit changes nothing in the WebGL client's frames: the eye frames with trees are bit-identical before and after,
inside the control's own noise.

### Time

Same frames, same buffer size. Two measures each: the GPU's own (the WebGL client's `GpuTimer.bench`, K=8 renders a
query with a pass break between, medians of 15 rounds; the WebGPU page's `__wg.bench`, timestamp queries summed over
K=8 frames, medians of 15 rounds) and, the same on all three, the wall time of 16 frames from submission to the queue
idle again (`__p.wall`, `__wg.wall`; medians of 9). The machine's load average was 7-13 throughout (other work on it):
the WebGL timer's spread was 3-5 ms, the wall times' under 1 ms. 42 draw calls and 0.83 M triangles from the air, 39
and 0.77 M at eye level, the same in all three.

| Pose | WebGL GPU timer | WebGL wall | WebGPU timestamps | WebGPU wall | Fallback wall |
|---|---|---|---|---|---|
| Lamar air | 9.5 (iqr 5.0) | 5.39 | 5.78 (0.6) | 6.09 | 6.61 |
| Lamar eye | 16.7 (4.7) | 7.54 | 9.12 (1.0) | 9.19 | 11.04 |
| home air | 8.5 (4.5) | 5.74 | 5.16 (0.6) | 5.50 | 6.37 |
| home eye | 12.3 (2.9) | 6.89 | 6.83 (0.7) | 7.04 | 8.17 |

The two WebGL measures disagree by a factor of up to 2.2 under this load (the timer's query also counts work queued
before it on ANGLE/Metal: the gpu-timer-query note); the wall time is the only measure common to all three and the
one these conclusions rest on. Draw calls equal; triangles equal.

**Against the ship gate** (terrain and sky only, held frames, one loaded machine):

- Clause 1, WebGPU at least as fast as WebGL: by the wall time WebGPU is 4 % faster from the air at home, level at
  home eye (+2 %), and slower on Lamar: +13 % from the air, +22 % at eye level. Not met on Lamar yet. Untested causes
  to look at next: the ground's 39-42 draws each binding its own object uniform buffer and bind group, the ground
  shader's size as WGSL (Tint's output against ANGLE's), and the sky dome's cost alone.
- Clause 2, the WebGL2 fallback within about 15 % of today's WebGLRenderer: +23 % and +46 % on Lamar, +11 % and +19 %
  at home. Outside 15 % at three poses of four, and the gap grows with the ground's share of the frame. If that holds
  as more modules land, it points to keeping the old WebGL client for browsers without WebGPU rather than serving them
  the fallback.
- Not measured: a quiet machine; any GPU but this one; the frame in motion; the low pass (the evaluation's other
  ship-gate view); `?out=pass`'s cost.

### A second measure, in another browser (the orchestrator's check, 2026-12-19)

The same three renderers at one more pose (Lamar, a coyote's eye near 4706, -5199; terrain and sky only, 1920x1200, 36
draws, 0.71 M triangles), in the desktop app's own Chromium rather than headless Chrome, the state carried from the
WebGL client to the page through localStorage and the WebGL frame through the Cache API. Medians of four wall runs
(16 frames to the queue idle) and each renderer's own GPU clock (K=8, 9 rounds):

| Renderer | Wall ms | Own GPU clock ms | Picture against the WebGL client |
|---|---|---|---|
| WebGL client | 7.4 (7.0-7.6) | 7.9 (timer queries) | (two renders of its own differ in about 100 pixels, 3 levels at most) |
| WebGPU | 8.5 (8.3-8.6) | 7.7 (timestamps, iqr 0.5) | mean 0.18 levels; 1.3 % of pixels over 2, 0.02 % over 8; largest 19 |
| WebGL2 fallback | 9.4 (9.3-9.5) | not used | mean 0.004; 0.01 % over 2; largest 13 |

- **The picture and the fallback's time agree with the lane's**: the fallback is 27 % behind here (the lane: 46 % at its
  Lamar eye pose), outside the gate.
- **Clause 1 is nearer than the wall times say.** By wall time WebGPU is 15 % behind at this pose; by each renderer's
  own GPU clock the two are level (7.7 against 7.9). The millisecond between WebGPU's timestamps and its wall time is
  spent outside its render passes: on the CPU side of three's WebGPU path, or between passes. That is where to look
  first, before the shader.
- **The WebGL timer is not wrong by 2x; it inflates under CPU load.** With the unit tests running beside it the timer
  read 13.6 ms for this frame and the wall 7.2; with them finished, 7.9 and 7.4. On the full frame from the air (183
  draws, 4.75 M triangles) the timer read 9.9 ms and the wall 12.4, of which 2.4 ms is the CPU submitting the frame.
  So the timer needs a quiet CPU, and the lane's 1.5-2.2x was its load (two other processes at a full core each
  throughout, not ours to stop).
- The sky dome is about 0.5 ms of the WebGPU frame here (8.5 with it, 8.0 without).
- One wall frame at a time (K=1) reads 11.7 ms on the WebGL client against 7.4 at K=16: the fence is polled from a
  timer, so short runs carry the poll's wait. Compare like with like.

### The CPU side, and where the rest of the gap is (2026-12-19, after the merge)

The orchestrator's second measure put WebGPU level with WebGL on each renderer's own GPU clock and behind by wall time,
so the first look was at the CPU. What was found, in the order found (Lamar eye pose unless named; tools in
`scratch/webgpu-port/`: `__wg.cpu` / `__p.cpu` for the CPU submit, `profile.mjs` for V8's profile of it, the
`writeBuffer` and `updateBinding` counts in the record below):

- **The CPU submit of one frame** (K=16 frames back to back, the queue idle before, no wait between): WebGL 0.09-0.12 ms,
  WebGPU 0.51-0.71 ms. `syncShared()` is 0.006-0.02 ms of it. The profile's largest single item was `writeBuffer`.
- **Two uploads every frame that WebGL does not do**, both found by counting `GPUQueue.writeBuffer` in one held frame
  (41 calls, 487 KB, every byte the same as the frame before):
  - r186.1's WebGPU path re-uploads every `DynamicDrawUsage` attribute on every render (`Attributes.update`: `usage ===
    DynamicDrawUsage` forces it), where WebGL uploads on a version change only. The fine mesh's three attributes are
    dynamic: 414 KB a frame. The page now sets them static (`gpu/main.js`); the fine mesh sets `needsUpdate` when it
    rebuilds, which is what static updates on.
  - every uniform made by `uniform()` or `uniformArray()` belongs to three's `objectGroup` unless told otherwise, and an
    object group is "always updated": the two uniform arrays the ground reads (the packed `Table`, 3040 bytes, and one
    more, 704) were rewritten once per draw, 19 times each a frame. `gpu/shared.js` now puts every shared uniform in
    three's `renderGroup` (compared, and written if changed, once per render). `?ugroup=object&dyn=1` restores both of
    three's defaults, for the measure.
  - after both: 2 writes of 3.7 KB a frame (the two arrays, rewritten once a render by the render group), and the CPU
    submit 0.26-0.29 ms (0.47 from the air at Lamar, where one round of nine was slow). A dirty check on those two
    arrays was not added: it would save 3.7 KB and a few microseconds.
- **Tried and not kept**: a `BundleGroup` (render bundle) over the terrain's chunks cut the CPU submit from 0.26 to
  0.20 ms but drew every chunk (a bundle is not culled per object) and the wall time rose from 8.8 to 10.1 ms;
  discarding the multisampled colour and depth after the resolve (store op `discard`, patched in for the test) made no
  difference beyond noise.
- **A measuring trap this uncovered**: with the uploads gone, consecutive frames overlap on the GPU (a tiler runs the
  next frame's vertices under this one's fragments), so three's timestamp sum (`__wg.bench`, each pass's own begin to
  end, summed) overstated the frame 3-4x (27 ms for an 8.7 ms frame). The uploads had been serialising the frames,
  which is why the sum and the wall time agreed before. `__wg.span` reads the same timestamps raw and takes the span
  from the first pass's begin to the last pass's end over K frames: it agrees with the wall time (8.74 against 8.64).
  The span, not the sum, is the GPU number from here on.

Before and after at the four poses (held frames, terrain and sky; `run4.sh`; load average 6-10 throughout from other
work; one run each):

| Pose | WebGL wall | WebGPU wall before / after | WebGPU GPU span before / after | CPU submit WebGL / WebGPU before / after | Fallback wall (after) |
|---|---|---|---|---|---|
| Lamar air | 5.63 | 5.82 / 5.32 | 5.69 / 5.33 | 0.11 / 0.53 / 0.48 (min 0.26) | 6.51 |
| Lamar eye | 7.66 | 9.00 / 8.64 | 8.68 / 8.74 | 0.09 / 0.71 / 0.28 | 10.96 |
| home air | 5.98 | 5.38 / 5.14 | 5.29 / 4.92 | 0.12 / 0.54 / 0.29 | 6.11 |
| home eye | 6.86 | 7.05 / 6.76 | 6.80 / 6.83 | 0.12 / 0.61 / 0.26 | 8.53 |

The picture is unchanged by both: the WebGPU frame before against after differs by a mean of 0.000 levels (largest
1-6, a few pixels, as two loads of the page do). Against the WebGL client the numbers are those of the step 2 table
(Lamar eye 0.51, home eye 0.63, from the air under 0.01).

**What the rest of the gap at Lamar's eye level is**: the GPU, in the near-detail layer's texture fetches, not the CPU.

- With the CPU submit at 0.28 ms against a GPU span of 8.7 ms, the frame is GPU-bound; the span did not move.
- By pixel count (pixel ratio 0.375 to 1.5, the same held frame): WebGPU 1.98, 3.65, 5.13, 6.80, 8.89 ms; WebGL 2.28,
  3.49, 4.89, 6.09, 7.89. WebGPU is faster at a quarter of the pixels and slower at full size: its cost per pixel is
  about 23 % higher, its fixed cost lower.
- By part (`ab.sh`: both renderers in two tabs, wall times taken in turn, so the load is the same for both): with the
  near-detail layer off (`detailOn` 0) the two are level (6.0 against 6.1 ms); the sward, the cliffs and the strata
  off change nothing between them. Inside the detail layer (`ko.sh`: the same parts knocked out of both shaders, the
  WebGL client's by a runtime edit of its GLSL, the page's by `?diag=`): with its eight `textureGrad` fetches from the
  two 1024x1024x6 arrays replaced by constants the two are level again (6.9 against 7.0 ms); without the uv warp's
  noise or the second copy of the top material, the gap stays.
- The fetches' anisotropic filtering (both renderers set 8x on those arrays; `?daniso=` on the page): from 8x to 1x
  saves WebGL about 0.5 ms and WebGPU about 1.0 ms (7.4 against 7.8 ms at 1x). So most of the remaining millisecond is
  Dawn's anisotropic sampling of these arrays on Metal costing about twice ANGLE's. Same format (rgba8unorm), the same
  11 mips, the same sampler settings on both; not something the port's code does.
- Not adopted: 4x anisotropy on the page measures 0.4-0.5 ms faster (8.1-8.3 against 8.6-8.7), but the picture moves
  away from the WebGL client's (mean 0.51 -> 0.54 levels) and the gate's picture rule is "unchanged". It is the first
  lever if the port needs one; it is a look change, Aaron's call.
- Not tried: Chrome's `disable_robustness` Dawn toggle made at most 0.2 ms of difference (one run; whether the toggle
  took was not verified), and is not available to users anyway.

**What it scales with as modules land**: the CPU side now scales with draws at about 6-7 microseconds a draw on WebGPU
(0.26 ms for 39) against about 2.5 on WebGL; at the full frame's 183 draws that is about 1.2 ms against 0.5, still
below the GPU time of any frame measured, but it will matter for the frame in motion and on slower CPUs (not measured).
The GPU side scales with how many anisotropic fetches each pixel makes: the trees, shrubs and grass will add theirs.

### Shadows (step 3, 2026-12-19)

**What was done.** `gpu/shadows.js` `csmShadow` is the GLSL's function in TSL: the same cascade choice, the same
four soft taps (offsets (-0.6,-1.4), (1.4,-0.6), (0.6,1.4), (-1.4,0.6) texels), the same 0.12 blend band at a cascade's
edge, the same `mix(1, s, csmStrength)`. Each tap is `texture(depthMap, uv).compare(ref)`: the maps are `DepthTexture`s
with `compareFunction` set, so the builder makes a comparison sampler (WGSL `textureSampleCompare`, GLSL
`sampler2DShadow`). Two coordinate points, both read in r186.1's build and both checked: three flips v when it samples
a render target's texture on *both* backends (the GLSL one through its flip uniform), so the map's uv is (x, 1-y) on
both; and the depth reference is `2z-1` only on WebGPU's 0..1 clip depth (`shadowCoordinates(renderer)` sets which).

The page does not have its own shadow scheduler. It constructs the WebGL client's `Shadows` class
(`client/src/shadows.js`, not edited) with the page's renderer, scene, tile and terrain and empty stand-ins for the
vegetation and the raven. `Shadows` only calls `renderer.setRenderTarget`, `clear` and `render`, which WebGPURenderer
has, so cascade 0 every frame and 1 and 2 on change work as in the client. One thing the page sets up front: the cascade
cameras' `coordinateSystem` (three sets it on a camera at its first render, and `Shadows` builds the cascade matrix
before that). Turned off with `?shadows=0`.

**What is cast**: the terrain's 101 chunk proxies (back faces, as in the client) and nothing else, because the
trees, shrubs, rocks and raven are not on the page yet. For the held-frame check both renderers also get the same five
test towers (boxes 12-188 m tall, 30 m to 1.2 km ahead of the camera, one in each cascade's reach) drawn into the shadow
maps only (`state.js` `prep({ shadows: true, towers: true })`). The WebGL client gets them through its `__shadows`
handle and the page through the state file.

**Function check** (`fn.html`, case `csm.shadow`: 900 boxes cast into three cascades of 40/120/400 m, maps of
256/256/128, compared at 128 x 128 points in four ways: terrain offsets with soft taps, one tap, normal offset only,
lifted 0.3 m; about 10 % of points shadowed): WebGPU differs by at most 0.0047, the WebGL2 fallback by at most 2e-7. The
WebGPU differences sit only on shadow edges: Metal's comparison sampler weights its 2 x 2 footprint a little
differently from ANGLE's.

**Held frames**: four poses, 15 July at 17:00 (the sun at about 25 degrees in the west, so the ground has shadows), the
haze thinned to 0.0001 so the ground is visible from the air (`shadows.sh`; compare.sh's `GLQ`, `HOUR`, `OVR`). The
first number is the frame against the WebGL client's, as in the step 2 table (mean levels; share over 2, share over 8;
largest). The second is "the shadows' change": each renderer's frame with shadows minus its frame without, and those
two changes compared (`shdelta.py`).

| Pose | Shadowed pixels | WebGPU frame (with shadows / without) | Fallback frame | Shadows' change, WebGPU against WebGL | Fallback |
|---|---|---|---|---|---|
| Lamar air | 0.9 % | 0.047 / 0.047; 0.7 %, 0.03 %; 32 | 0.033; 0.7 %, 0 %; 9 | 0.004 mean; 0.002 % over 2; 27 at most | 0.003; 0 %; 2 |
| Lamar eye | 1.3 % | 1.755 / 1.756; 11 %, 6 %; 78 | 0.02; 0.4 %, 0.09 %; 15 | 0.005; 0.01 %; 27 | 0.003; 0.004 %; 4 |
| home air | 0.3 % | 0.015; 0.1 %, 0.01 %; 18 | 0.000; 0 %; 1 | 0.0001; 0.001 %; 5 | 0; 0 %; 0 |
| home eye | (see below) | 1.45 / 1.456; 16 %, 6 %; 125 | 0.000; 0 %; 1 | (see below) | 0; 0 %; 1 |

So the shadows add nothing to the WebGPU frame's distance from the WebGL client's: with and without, the numbers are
the same to the third place. The frames' own distance at eye level here (1.76, 1.45) is larger than step 2's (0.51,
0.63) because the light is low and the near ground's detail, which is where the two renderers' anisotropic sampling
differs (above), is lit across. The changes agree to a few hundredths of a level; the largest single-pixel
differences (27) are on shadow edges, as in the function check. At home eye the "with" and "without" frames came from
two loads of the page whose eye heights settled slightly differently, so the whole near ground moved and the change
cannot be separated; there the frame numbers carry the check (and the fallback, loaded the same way, matched exactly).
Seen side by side: the same shadows on the same slopes.

**Time** (wall ms, K=8 renders, medians; load 6-11 on 8 cores; `sh`: `c0` = the shadows' update before each frame as
in play, cascade 0 redrawn, `all` = all three redrawn every frame):

| Pose | WebGL: none / c0 / all | WebGPU: none / c0 / all (GPU span with all) | Fallback: none / c0 / all |
|---|---|---|---|
| Lamar air | 5.75 / 6.15 / 7.18 | 6.15 / 6.15 / 6.91 (7.29) | 7.58 / 7.44 / 7.96 |
| Lamar eye | 7.59 / 9.78 / 9.35 | 8.03 / 8.27 / 9.35 (9.36) | 10.25 / 10.16 / 11.01 |
| home air | 6.32 / 6.26 / 7.07 | 5.56 / 5.74 / 6.15 (6.32) | 6.98 / 7.21 / 7.54 |
| home eye | 6.51 / 8.22 / 8.91 | 6.71 / 6.86 / 7.75 (7.58) | 8.71 / 8.72 / 9.20 |

The shadow passes cost WebGPU 0.0-0.25 ms for cascade 0 and 0.6-1.3 ms for all three; the WebGL client 0-2.2 ms and
0.8-2.4. WebGPU is level with or ahead of the WebGL client with shadows on at all four poses (c0, as in play: -0 %,
-15 %, -8 %, -17 %). The WebGL client's c0 numbers at eye level are higher than its "all" (9.78 against 9.35): its frame
is the noisier, and the spread between runs at this load is about 0.5 ms, so read the c0 column as "between 0 and 2 ms".
The fallback's shadow passes cost about what WebGPU's do; its frame stays 25-35 % behind at eye level, as before.

**Fallback CPU, found on the way**: the WebGL2 fallback spends 2.5-3.6 ms of CPU a frame with or without shadows
(2.48 with `?shadows=0`, 2.51 with). A profile puts most of it in `TextureNode.update`: on the GLSL backend every
sampled render-target texture carries a v-flip uniform, which makes the node an every-object update. Not addressed
here (the fallback is outside the gate already); it is the first thing to look at if the fallback's frame matters.

**Not done**: contact AO (its own small depth pass under the camera; `groundContactAO` already samples a blank map,
and on WebGPU its uv will need the same v flip as the cascades); r186's `CSMShadowNode` not compared; the casters the
plan lists (trees, shrubs, rocks, the raven, with the vertex wind) wait for their modules; a quiet machine.

### Contact AO (2026-12-19)

**What was done.** `Shadows` already renders its contact-AO map on the page (an RG half-float target, 512 x 512 over
256 m about the camera, re-rendered when the camera moves 48 m or the near plants change); with no plants on the page
it was empty. Two pieces make it usable:

- `groundContactAO` (gpu/terrain.js) reads the map at (x, 1 - y), as the cascades are read: three marks a render
  target's texture `isRenderTargetTexture` and flips v for it on the GLSL backend, and the WebGPU backend stores it top
  down, so the flip is right on both (checked by the held frames below, where the discs land on the same ground; the
  unflipped case was not run). The
  flip is chosen when the material is built, from the texture in `contactAO`; the function check's plain texture is
  read unflipped, as before (`ground.occlusion` still 0 against the GLSL).
- `aoDiscMaterial()` / `aoDiscGeometry(r)` (gpu/shadows.js): the GLSL's AO_VERT / AO_FRAG as a node material, written
  through `fragmentNode` (no lighting, tone mapping or colour space, as the GLSL's raw `gl_FragColor`), max-blended.
  The plane is turned flat once in its geometry, so the instance matrix alone places it (the GLSL's
  `m[3] + mat3(m) * (x, 0, -y)` is the same sum). `Shadows` builds its tree proxies with its own GLSL material, so when
  the trees land the page will have to give `Shadows` this material for them (one small seam to add then).

**Check** (`compare.sh` with `PREP='{ao:true}'`: `state.js` takes the client's plant discs out of its AO map and puts
twelve test discs in, 6-60 m ahead of the camera, 2-9 m in radius; the page draws the same discs about the same
centre). Lamar at a coyote's eye, 10:00, today's date, load 5.5-6.8:

| | WebGL client | WebGPU |
|---|---|---|
| Pixels the AO darkens | 13.5 % | 13.4 % |
| Mean change it makes (levels) | 1.064 | 1.063 |
| The two changes compared | | mean 0.11; 0.06 % of pixels over 2, 0.002 % over 8; 29 at most (disc edges) |
| Frame against the WebGL client's, with AO / without | | 1.48 / 1.50 |
| One AO pass (40 forced re-renders, medians) | 0.055 ms (its 11 tree proxies and the shrub field) | 0.15 ms (12 discs; 0.09-0.28) |

The AO pass runs only when the camera has moved 48 m, so it is not in a held frame's time; with the camera still,
the frame times are those of the shadow table above.

One thing found on the way and not explained: at this pose, hour and today's date the WebGPU frame's distance from the
WebGL client's is 1.50 levels without AO, where step 2's table (same pose and hour, an earlier date) has 0.51. The
difference is the same blotched pattern in the near ground as before, larger; nothing the AO touches (with and without
AO the number is the same). Likely the light on the near detail on today's ground; not chased.

### The micro patch (2026-12-19)

**What was done** (`client/src/gpu/micro.js`, the micro form of `groundMaterial` in `gpu/terrain.js`): `MICRO_GLSL` in
TSL (`microLib`: the hash, the 13 lattice frames' value noise, the material nodes' bilinear read, the stretch by the
fall line, the four materials and the edge ease); the two bakes as quads into the patch's own targets (the relief at
each vertex, 97 x 97 float; its gradient, 384 x 384 half float); the patch's mesh drawn with the chunks' material
raised by the baked relief at its vertex (`vertexIndex` -> (column, row), `textureLoad`) and lit with the surface's
slope plus the gradient, as the GLSL's `MICRO_PATCH` branch; its constant polygon offset. The client's `MicroPatch`
(build, uniforms, scheduling) is unchanged: `portMicro` swaps its bake scenes and material and hands it the renderer
and camera. The page draws it unless `?micro=0`; `state.js prep({ micro: true })` keeps it on in the WebGL client and
the page follows the state's flag. One client edit: `export` added to three constant declarations in
`client/src/terrain.js` (`MICRO_CELLS`..., `MICRO_STRETCH, MICRO_FRAMES`, `MICRO_M, MICRO_SALT`), nothing else.

Three things r186.1 needed, found on the way:
- The disp bake is a quad over the target, not one point per vertex (points are one pixel on WebGPU anyway): texel
  (i, j) takes its vertex's position from the span, `x0 + side * i / 96`, the CPU's `lx[i]` to float32 rounding.
- `MicroPatch.commit` writes the lattice offsets and bakes in the same call, before the frame's `syncShared`, so the
  bake read the previous patch's offsets (the relief came out wrong everywhere); the offsets' table is synced inside
  the bake now.
- A uniform array read only inside a `Fn` with a parameter layout, or first made inside a shader build, was left
  undeclared in r186.1's WGSL (`unresolved value NodeBuffer_...`): the noise is inline and the table's node made at
  module load. And WebGPURenderer needs a camera with a projection for a bake (`THREE.Camera` throws).

**Checks.**
- The bakes against the CPU's own relief (`MicroPatch.local`, double precision), read back: the relief at all
  9409 vertices within 2.7e-8 m on WebGPU (the WebGL client's own bake: 2.9e-8); the gradient at 1849 texels within
  1.2e-5 (half float; the client's 1.5e-5). Rows the right way round (flipped, the error would be 0.008 m and 0.03).
- Held frames at a coyote's eye, the patch on in both (`micro.sh`; 10:00, today's date). Mean levels against the WebGL
  client's frame, with the patch / without:

| Pose | WebGPU | WebGL2 fallback |
|---|---|---|
| Lamar | 2.06 / 1.50 | 2.04 / 0.001 |
| home | 0.91 / 0.63 | 0.64 / (0.002 in step 2) |

  **The frame with the patch does not match yet, and the cause is not found.** The fallback, exact without the
  patch, is 2.04 levels from the WebGL client with it, so the difference is in the port, not in the two backends. Seen
  side by side the ground is the same: the same relief, the same light and shade on it, nothing out of place; the
  difference image is a blotched field of single-pixel speckle over the whole near ground, the size of the ground
  detail's grain. Ruled out: the bakes (above); the polygon offset (-2 to -400 units changes nothing); the gradient's
  orientation (reading it flipped moves the number by 0.004: at 1-2 cm of relief on these tiles it barely lights).
  The likely place is what the patch switches on beside itself: the ground detail's third octave (`detailOct3.z`,
  `dSample3`, the top material at a tenth of its repeat near the patch), which no comparison so far has run with on.
  The test that would say (the third octave off in both frames of one held state) was spoiled by a reload of the
  WebGL client not reproducing its own frame; it is the first thing to do next.
- Time (wall ms; load 4.5-12):

| Pose | WebGL without / with | WebGPU without / with (span with) | Fallback without / with |
|---|---|---|---|
| Lamar eye | 7.91 / 13.95 | 8.24 / 11.49 (11.52) | 10.9 / 20.75 |
| home eye | 6.50 / 10.71 | 6.41 / 9.33 (8.75) | 8.42 / 15.39 |

  With the patch on WebGPU is 13-18 % faster than the WebGL client (one draw more, the patch costs WebGL 4-6 ms and
  WebGPU 3 ms here, most of it plausibly the third octave's extra fetches; not split). The home row's load rose to 12
  during the "with" runs.

### The micro patch's difference, hunted (2026-12-19, the last round)

Every test below is on the WebGL2 fallback (exact against the WebGL client without the patch), from ONE load of the
WebGL client per test (`hunt.sh`: the client captured and its state dumped per variant, each state applied to the
fallback page; `mcdbg.sh`: an intermediate written as the colour in both renderers).

**What the patch switches on beside itself** (`MicroPatch.commit` / `park`): its mesh; `detailOct3.z` (the ground
detail's third octave); `detailOrigin`; `Heightfield.micro` (the CPU's footing). Knock-outs at Lamar's eye:
the third octave off 2.03 levels (no change: not it); the patch's mesh hidden 0.001 (it holds the fault); the fine
mesh hidden changes no pixel under the patch in either renderer (no fine mesh shows through, no depth-offset issue).

**Found and fixed**: the page built its own patch at the default body scale (24 m on 0.25 m cells) about the held
camera, where the WebGL client's was a coyote's (18.75 m on 0.195 m cells) built where the camera was when it last
recentred. The state now carries the patch's side and centre (`state.js`), and `applyState` builds the same patch
(`gpu/main.js`). The bake now reads each vertex's own float32 coordinates (a 97 x 1 float texture filled from the
position attribute) instead of recomputing them from the span: the baked relief's coordinates are now bit-identical to
the WebGL client's (9409 of 9409), the relief within 3.2e-8 m (38 % of texels bit-equal: the TSL's operation order).
Patch side, centre, base heights, normals, material nodes: all checked equal between the two pages.

**What remains, and what it is**: with all that equal the fallback is still 1.88 levels from the WebGL client at
Lamar (2.04 before) and 0.51 at home (0.64 before). Copying the WebGL client's own baked relief into the page's target
changes the page's frame by at most 3 levels in a pixel: the relief's last bits are not it. The intermediates written
as colour: the world position, the surface normal, the relief normal, the uv and the detail coordinates match
(differences only along the patch's outline); the screen derivative of the world position (`dFdx(vPosW)`) does not:
38 % of pixels differ, and its x component moves in steps of 4.7e-4 m, which is one float32 step at x = 5000. The
world position the fragment shader receives differs by one float32 step between the two programs in many 2 x 2
quads, and the ground detail chooses its mip and its fades from those derivatives, so the near ground's grain
speckles. Both programs compute the same expression (`modelMatrix * vec4(position.x, position.y + m, position.z, 1)`);
the shader compiler's contraction of it (fused multiply-adds) evidently differs between the two programs' texts, and
the chunks' and the fine mesh's do not. Not fixed: matching the WebGL client's float rounding in a different program
is not a reliable target. The robust fix is to take the patch's derivatives from a position near the origin (the
detail's own `vRel`, or the position less the patch origin), in both clients; that changes the WebGL client's
picture (slightly, for the better: less grain noise at 2000 m), so it is Aaron's call. Seen side by side at 1:1 the
two frames are the same ground, the same relief and grain; the difference is single-pixel speckle confined to the
fine-grained material.

Held frames after the fix (load 7-14): Lamar eye, the patch on: WebGPU 1.89, fallback 1.88 (off: WebGPU 1.50);
home eye: WebGPU 0.78, fallback 0.51 (off: 0.63). Time with the patch on: Lamar WebGL 14.34, WebGPU 11.94 (span 11.94),
fallback 21.02 ms; home 11.29 / 9.30 (8.75) / 15.34.

### The 1.50 at Lamar's eye explained (2026-12-19)

Not a commit of the port: the step 2 page code (`074f70f`, served beside the current page and given the same client
state) gives 1.50 too. The WebGL client's state is what moved: the live weather. The state of the 0.51 run had
`wxGround.y` 0.26 (the ground damp: its detail's contrast lower) and a thinner haze; today's has dry ground. With
`wxGround.y` set back to 0.26 on the client (`OVRJS`, compare.sh) the plain WebGPU frame is 0.57 levels from the
WebGL client's. So the 1.50 is step 1's known difference (the near-detail arrays' anisotropic sampling, WebGPU only;
the fallback stays at 0.001) at full contrast on dry ground. Every number in these tables depends on the weather of
the client load; `GLQ`, `HOUR` and `OVRJS` hold it where it matters.

### The terrain's two patches at Lamar (2026-12-19)

The two terrain differences the tree lanes left open (the dark patch of valley floor from 150 m, the orchestrator's
check under step 5; the sun-lit patch at `lamar_far` under a July sun, steps 4 and 5) were neither the terrain's shader
nor its shadows. Both were state the page carried from before `applyState` into the held frame, and both are fixed in
the port (`gpu/main.js`, `gpu/sky.js`). Found with two tabs in one headless Chrome, the WebGL client and the page held
at the same dumped state, one term changed at a time in both and the patch's region measured (a toggle script in the
lane's scratchpad, not kept).

**1. The dark patch: holes left in the coarse chunks.** The game's held scene is the terrain group and the dome alone
(100 chunks, the fine mesh, the micro patch): no water mesh, so the "bare water bed" guess was wrong, and the water
term changes nothing there (`waterOn` 0 in both: the region's numbers the same to the third place). Knocking out the
cliffs, strata, detail, sward, season, riparian and imagery terms changed nothing either. The patch lies 1.5-2 km off
and its outline is straight: geometry. Chunk by
chunk, the page drew three chunks (44, 45, 55) with 726 fewer indices than the game: each missing an 11 x 11-quad square
at x 4890-5110, north 4890-5110, the 2 m fine mesh's square about the page's start camera (5000, -5000). `FineTerrain`
cuts its square out of the chunks under it (`hole(old, J)`, which re-indexes a chunk the new square leaves only when
given the old square), and `applyState` forced the rebuild about the held camera with `F.cur = null`, so the old square
was lost and its hole stayed, and what lies behind showed through it (by its colour the dome's hazy plain below the
horizon; not checked further). The client's own play never sets `cur` to null; the
harness's `state.js` did the same in `prep` and `apply` (harmless there so far, as the game's square was already about
the held camera). Fix: close the old square's hole before dropping it (`F.hole(F.cur, empty)`), in `applyState` and
in both places in `state.js`. With the stale holes closed by hand on the page the patch vanished at once (the region
0.70 -> 0.007 levels) before the fix was written.

**2. The sun-lit patch: the cloud shadow baked at the wrong origin.** Reproduced at `lamar_far` (6000, -3000, 150 m up,
yaw pi/2, 15 July 17:00, haze 0.00001, the terrain casting): the far-left upper slope 0.69, 0.47, 0.25 levels darker on
the page (signed, R G B), on both backends. Not reproduced in a second tab whose page had never run its frame loop, and
gone on the page after a second `applyState`: the page's loop leaves something behind that one apply does not undo.
Redoing the shadows' cascades on a stale apply changed nothing; redoing the cloud-shadow bake alone closed it. The cause
is in `CloudBake.bake` (`gpu/sky.js`): at each map's first strip it put a fresh clone of the origin in `originU.value`,
and `su` holds a vector by reference, taking a new object only at `syncShared()`. So every strip baked before the next
sync drew at the previous origin, while `cloudOffset` placed the finished map at the new one. In play that is a map's
first strip (a quarter of the map, one origin step behind, while the camera moves); in `applyState`, which syncs and
then bakes eight strips in a row, the whole map was baked about the page's start camera and laid at the held camera's
origin: the cloud shadows shifted, which scales the direct sun only (so exact with the sun down). The client's bake
copies the origin into its uniform in place (`bakeOrigin.value.copy`); the port now does the same into one vector its
node holds for good. This also fixes the strip-0 lag in play.

**Numbers** (the same WebGL client frame for "before" and "after": `HEAD`'s two files swapped in for "before"; the
page loaded fresh, its loop running before the apply, as `compare.sh` does; tree-less, the terrain casting
(`PREP='{shadows:true}'`); whole frame, mean; share over 2, over 8; largest. The region is the patch's window):

| Pose | WebGPU before | WebGPU after | Fallback before | Fallback after |
|---|---|---|---|---|
| Lamar from 150 m (4050, -3950), the client's date, 10:00: frame | 0.032; 0.34 %, 0.20 %; 20 | 0.008; 0.06 %, 0.01 %; 19 | 0.025; 0.29 %, 0.19 %; 20 | 0.001; 0.01 %, 0 %; 13 |
| the same, the patch (1560-1920, 720-880) | 0.70; 7.3 %, 5.9 %; 20 | 0.007; 0 %, 0 %; 3 | 0.70; 7.3 %, 5.9 %; 20 | 0.000; 0 %, 0 %; 0 |
| `lamar_far`, 15 July 17:00: frame | 0.029; 0.32 %, 0.03 %; 51 | 0.016; 0.08 %, 0.03 %; 51 | 0.014; 0.24 %, 0 %; 5 | 0.000; 0 %, 0 %; 1 |
| the same, the patch (0-330, 470-610) | 0.54; 11 %, 0.12 %; 45 (signed 0.69, 0.47, 0.25) | 0.087; 0.6 %, 0.12 %; 45 (0.01, 0.01, 0) | 0.47; 10 %, 0 %; 5 (0.69, 0.47, 0.25) | 0.002; 0 %, 0 %; 1 |
| home from the air (5060, -5010, 30 m up) | 0.028; 0.22 %, 0.02 %; 27 | the same | 0.001; 0.01 %, 0 %; 14 | the same |

The fallback is now exact at both Lamar poses (a level at most). WebGPU's remainder is the step-2 edge class: the
`lamar_far` patch's largest differences (45, 51) are single pixels on the ridge's skyline, there before and after. At
home nothing moved (the page's start square and the held one are in the same chunks, and the bake's origin is the same
texel). The live weather of this load had dry ground; the orchestrator's frame had snow, which made the same holes read
49 levels at most instead of 20. Side by side (client | page before | after | the two differences x 8):
`captures/terrain_stale_hole_lamar_150m.jpg`, `captures/terrain_cloud_bake_lamar_far_july.jpg`.

**The client unchanged**: no WebGL-client module was edited (the two files are the port's; `state.js` is the harness),
so `unchanged.sh` was not needed. The game's frames in the runs above were bit-identical across its own re-applies.

**What it means for the tree records.** Every page frame taken through `applyState` before this fix carried both
faults wherever they were in view: the far lane's July difference on the fallback (steps 4 and 5) sat on the second
patch, and the mid and far lanes' "strip of valley floor" at Lamar from the air and from high was the first. Re-run
after the fix, `farc.sh lamar_far` (15 July 17:00, the three tiers and every caster; changes over the pixels they touch,
mean; over 2, over 8):

| | Fallback before (steps 4, 5) | Fallback now | WebGPU before | WebGPU now |
|---|---|---|---|---|
| Frame | 0.013; 0.16 %, 0.01 %; 64 | 0.003; 0.04 %, 0.01 %; 64 | 0.177; 2.8 %, 0.52 %; 94 | 0.169; 2.8 %, 0.51 %; 94 |
| Far tier's change (before: step 4's run, without the far casters) | 0.305; 5.4 %, 0.28 % | 0.026; 0.33 %, 0.01 % | 1.62; 32 %, 2.7 % | 1.36; 27 %, 2.1 % |
| Far casters' change | 0.94; 21 %, 1.0 % | 0.028; 0.37 %, 0 % | 1.29; 27 %, 1.4 % | 0.68; 13 %, 0.06 % |
| Pixels the far casters shade, client / page | 0.64 % / 0.52 % | 0.64 % / 0.64 % | | |

So the fallback now matches the far tier and its casters under a high sun too, and step 4's open item is closed; WebGPU
keeps only the edge class. The records, counts and checksums were equal as before (91 118 records, 47 997 drawn, 19 696
casters). Not re-run: Lamar air and high with the mid tier, the home poses with trees.

### The cloud shadow at Lamar in July (2026-12-19)

Step 7 left the page's frame without trees at Lamar on `&date=07-15` up to 19 levels off the game's over a sharp-edged
region of the far valley, exact with `cloudStrength` 0 on both. The cause: **the page baked its cloud shadow map mirrored
in v.** three r186.1 samples a render-target texture with its v = 0 at the image's top on both backends (the GLSL
backend flips v for any `isRenderTargetTexture`, `TextureNode.setupUV` with `isFlipY()` true; WebGPU's rows are
top-down and it does not flip). The client's bake (and the page's copy of it) gives each fragment the cloud field at
`bakeOrigin + vUv * CLOUD_PERIOD` with the plane's own uv, whose v = 0 is clip y = -1, the image's bottom: the GL
convention. So on the page the ground read each texel's shadow reflected across the map's middle row (in world z, about
the sun ray's crossing near the camera). Fix (`gpu/sky.js` `CloudBake`): the bake's v is `1 - uv.y`. The client is
untouched.

How it was found: `compare.sh` at `lamar_eye` on 15 July (no trees, the terrain casting, 10:00) with the two maps read
back after the capture (`GLX`/`WGX`, `cloudmap.sh`'s reader). Every input was equal (the fallback's map to the bit, the
origin, `cloudOffset`, `sunDir`, `cloudHeight`, the page's `cloudMap.value` the finished target), and the ground's TSL
is the GLSL line for line. The ground under the camera sat on a cloud shadow's edge in the game's map, and fully inside
the shadow in the same map read upside down: the page's frame. In this load the drift put the edge under the near
ground, so the whole foreground differed, not the far valley step 7 saw (the clouds are live per load).

Why December matched: its maps are overcast at these poses (at `lamar_air`, 98.5 % of texels cloudy, mean 250 of
255), so the mirror changes little (10.6 mean over the whole map, and next to nothing where the near ground reads). Any
earlier record on a clear-ish sky with clouds about was carrying it; the July Lamar rows of step 7 were.

Numbers (whole frame, levels of 255: mean; share over 2, over 8; largest):

| Pose (no trees, terrain casting) | Fallback before | Fallback after | WebGPU before | WebGPU after |
|---|---|---|---|---|
| `lamar_eye`, 15 July 10:00 | 5.87; 49.9 %, 42.1 %; 33 | 0.000; 0 %, 0 %; 1 | 6.23; 49.4 %, 39.9 %; 79 | 1.58; 9.0 %, 6.1 %; 65 |
| the same, `cloudStrength` 0 on both | 0.000; max 1 | | | 1.74; 10.0 %, 6.9 %; 71 |
| `lamar_air` (40 m), 15 July | | 0.000; 0 %, 0 %; 2 | | |
| `lamar_air` (40 m), the client's date (19 Dec) | | 0.001; 0.01 %, 0 %; 11 | | |

WebGPU's remainder at the eye is the step-2 eye-level class (sub-pixel ground detail, the bottom rows): it is the same
with the clouds off. `cloudmap.sh` now reads the WebGPU map unflipped against the game's and the fallback's flipped
(`flipY_mad`): both stored images are the game's under three's convention. Step 7's July rows at Lamar are superseded;
the trees were not re-run here.

## Next

The micro patch's derivatives (Aaron's call above). Douglas-fir's near, mid and far tree tiers are drawn ("Module 4", steps
1-5 below); the far tier's casters are in (step 5). The two terrain patches at Lamar are closed ("The terrain's two
patches at Lamar" above: stale fine-mesh holes and the cloud bake's origin, both in the page's own code). The far tier and its
casters now match on the fallback under a July sun as well. Douglas-fir's close tier is in (step 6, without its leaf
level). Every planted species is in (step 7: Lamar's 15 and home's 55 at all four tiers, the far `NEEDLE` variant
checked at a 900 m detail radius). The cloud shadow at Lamar in July is closed (the page's bake was mirrored in v, "The cloud shadow at Lamar in
July"). The shrub field is in whole (module 6, steps 1-3: far and near programs, twig shrubs, casters and contact AO). The twig meshes' and the shells' cast shadow is per vertex, as the GLSL's, and the shrub field's speed is level with the game's on a quiet GPU ("Task 1"). Grass (module 7) is in whole, parts 1-6. The rocks (module 8) are in, every role and class with their casters. The water (module 9) is in whole: the ponds and pans, the streams and dry beds with their white water, and the falls (`?water=1`). The animals (module 10) are begun: the stock is taken, part 1 (the skinned herds with vertex colours, `?animals=1`) and part 2 (their casters and planar shadows) are in. The herds' trails need a WebGPU writer before the switch (part 2). Next: the part rig and wings (the birds and small mammals), the procedural bodies, the hero tier, the reptiles and snakes, the silhouettes; the census's order after that. The close tier's leaf level (`leafMaterial`) stays open. For the game, not the port: a deciduous crown's shadow caster keeps the texture it
had when `Shadows` was built (summer leaves), so a bare oak in December shadows the ground as if in leaf; the page copies
this, and whether the game should is Aaron's call. The mid and far tiers' numbers at Lamar from the air and from high
taken before the terrain fix are superseded by step 7's.

## The speed lane: Lamar's start view (2026-12-21)

The ship gate's frame (the start view: the tile's centre, 150 m up, north, pitch -0.08, every module on, the spirit's
view) held and timed by `scratch/webgpu-port/whole.sh` (`NOTIME= NOMODS=`), my own server (8795) and headless Chrome
(CDP 9388), no other lane drawing; two other processes on the machine held a CPU core each throughout (not ours), load
average noted with each figure. Wall ms of the held frame (16 frames to the queue idle, median of 9 rounds). Tools in
`scratch/webgpu-port/speed/`: `exp.sh` (the start view held on the game and the test page, then a suite of parts left
out, each timed and its commands counted), `xp.js` (the parts by the client's own objects: trees by tier, the far tier,
the shrub field's far and near programs and twigs, the animals by path, the spirit), `count.js` (draws, pipeline and
bind-group sets, vertex buffers, queue writes and bytes on WebGPU; draws, programs and uniform calls on WebGL),
`writes.js` (one frame's queue writes by the draw that made them), `passes.js` (one frame's render passes and their load
and store ops), `spiritparts.js` (SpiritLook.render's steps by hand), `skinko.js`, `skinko2.js` (the skin path's vertex
and fragment knocked out), `uvmat.js` (every drawn material's texture fetches through a uv matrix, read from its WGSL),
`texident.js` (every texture the held scene reaches whose uv matrix is not the identity). `heldprof.mjs`: a CDP CPU profile of N
held frames. `game.sh compare` takes `TIME='<suite>'` to time the held frame on the game and the entry page after the capture.

### 1. The gap reproduced (before any change)

| Run (load) | Lamar game | Lamar test page | Home game | Home test page |
|---|---|---|---|---|
| 1 (7.7-8.2) | 10.07 (9.82-10.43) | 11.61 (11.56-13.17) | 14.86 (14.67-15.35) | 14.14 (14.04-14.32) |
| 2 (6.5-8.2) | 10.14 (9.80-10.64) | 11.53 (11.51-13.77) | 14.90 (14.81-14.96) | 16.07 (13.14-16.14) |
| 3 (5.9-11.5) | 10.02 (9.69-10.66) | 11.55 (11.51-12.16) | 16.83 (14.99-17.23) | 13.79 (13.09-14.29) |

The Lamar gap was 1.5 ms, not 2.5 (the game itself is 2 ms faster than on 2026-12-20, 10.1 against 11.9-12.3: the
machine, not the code, as far as I can tell; the page's span, 11.26 ms, is its wall time: GPU-bound). Home's page is
ahead or level.

### 2. Split (Lamar, one held state, both sides; module cost = the frame less the frame without it)

| Left out | Game | Page | Cost game / page |
|---|---|---|---|
| nothing | 10.02 | 11.53 | |
| mid tier (trunks and blobs or cards) | 8.43 | 9.91 | 1.59 / 1.62 |
| mid canopies | 8.75 | 10.13 | 1.27 / 1.40 |
| mid trunks | 10.02 | 11.34 | 0.00 / 0.19 |
| near tier | 9.76 | 11.27 | 0.26 / 0.26 |
| close tier | 10.03 | 11.52 | none drawn from 150 m |
| far tier (impostors) | 9.34 | 10.49 | 0.68 / 1.04 |
| shrub field with twigs | 8.92 | 10.18 | 1.10 / 1.35 |
| twig shrubs | 9.08 | 10.40 | 0.94 / 1.13 |
| shrub far, near programs | 10.08, 10.11 | 11.40, 11.52 | ~0 / 0.13, 0 |
| animals | 9.92 | 9.97 | 0.10 / 1.56 |
| skin path | 9.59 | 10.33 | 0.43 / 1.20 |
| part rig (birds) | 10.01 | 11.24 | 0.01 / 0.29 |
| procedural parts, planar shadows, hero | ~0 | ~0 | |
| the spirit's passes | 10.62 | 10.66 | -0.60 / 0.87 |
| trees, shrubs and animals | 7.09 (the game's trees only partly hidden by this suite) | 6.52 | |

Held, the frame renders no shadow cascade (cascade 0 is off above 110 m, the rest re-render on travel), so casters are
not in it; the tree and animal casters were not split. CPU: the page's submit 3.24 ms a frame against the game's 1.76,
but the frame is GPU-bound on both. Counts per frame, page: 224 draws, 176 pipeline sets, 412 bind groups, 814 vertex
buffers, 55 queue writes of 136 KB (uniform buffers of the draws whose object uniforms change, and 75 KB of the spirit's
dynamic attributes; the game uploads none in a held frame); game: 224 draws, 127 programs, 252 uniform calls.

So the gap was in the animals (1.46 ms dearer, the skin path 0.77 of it), the far tier (0.36), the shrub field (0.25)
and the mid tier (0.03 to 0.19). Without the animals, or without the spirit's passes, the two were level (9.97 against
9.92; 10.66 against 10.62): the spirit's layer-1 redraw draws every playable animal a second time.

### 3. What closed it

**Three's uv matrix on every texture fetch (kept).** A TSL texture node made without a uv (`texture(tex)`, which is
what `gpu/shared.js` `st` and the bone textures were) applies the texture's uv matrix to every fetch made from it, and
r186.1's `TextureNode.clone` (which `texture(node, uv)`, `.sample`, `.grad`, `.level`, `.compare` and `textureLoad(node,
...)` all call) builds the clone with a null uv, so the clone applies it too, whatever the node was set to. In the WGSL
each fetch is `object.nodeUniformN * vec3(uv, 1)` (an integer texel coordinate is turned to float and back for it), with
a mat3 uniform per fetch in the object's uniform buffer and a node update per draw on the CPU. `uvmat.js` counted them
in the held frame: 18 a pixel in the ground, 3-5 in every tree material (the shadow taps), 60 a vertex in every skinned
animal and its planar shadow (four joints, three texels, two frames), 20 in the sky, 7-10 in the water. The GLSL samples
its uniforms' textures at the uv given. Fixed in `gpu/shared.js`: `st` nodes are made with `setUpdateMatrix(false)`, the
bone textures too (`gpu/animals.js`), and `TextureNode.prototype.clone` is wrapped so that a clone of a node set so
keeps it (a node three makes with the matrix is unchanged). Every texture the held scene reaches has the identity
matrix (`texident.js`: 95 textures, none other), so nothing in the picture can move by it.
- The trees' per-draw maps (`gpu/vegetation.js` `pt`) are left with the matrix: three's `TextureNode.setup` sets the
  node's update type from its matrix and flip uniforms, so a node without either is never updated per draw and its
  `onObjectUpdate` (the species' map swapped in for each draw) did not run: every species drew the first's map (the
  first try did this: Lamar's start view 0.30 levels from the game against 0.10, home 0.78; caught by `whole.sh`).
- Lamar's start view, test page: 11.53 -> 10.34 ms (same state, load 4.7-5.7) and 10.27 / 10.47 in `whole.sh` (load
  6.1, 11.0); home 13.79-16.07 -> 12.49 / 12.61. The CPU submit 2.9 -> 2.3 ms.
- Pictures (`whole.sh lamar_start home_start`, WebGPU and `gl=1`, the game's dump reused for the second): WebGPU 0.102
  and 0.100 (before: 0.102 at Lamar), the fallback 0.001 and 0.003, every record `same` but the two informational ones.

**Tried, no gain, not kept: the spirit's post quad merged into the layer-1 redraw's pass.** `passes.js` showed the
look's frame as four render passes over the 4x multisampled canvas, each loading and storing colour and depth: the world,
an empty pass (the post render's, ended at once by its `viewportTexture` copy), the post quad, the layer-1 redraw.
`mergePost` (the canvas copied by a copy of our own between the renders, the quad drawn first in the redraw's pass, as
a plain texture) made it two passes and changed nothing: 11.52 against 11.53 ms. The passes' loads and stores are not
where the time goes on this GPU. Not kept (the change was as described here: about 60 lines in `gpu/spirit.js`).

**Tried, slower, not kept: the far trees' cast shadow per vertex.** The far tier takes its single cascade tap per
fragment at the tree's point (the GLSL takes it per vertex); `gpu/shadows.js` anyStage now allows it in the vertex
stage, so it was moved there (V.sun times the tap, the fragment's product dropped). Two A/B rounds on one held state:
10.36 / 10.38 ms before, 10.53 / 10.54 after (the far tier's cost 1.09 -> 1.25). The quads' four vertices each take
the tap where most far trees cover a handful of pixels, so the vertex tap costs more than it saves. Reverted.

### 4. After: the split again (Lamar, one held state, load 6.0-7.7)

| Left out | Game | Page | Cost game / page |
|---|---|---|---|
| nothing | 10.13 | 10.40 | |
| far tier | 9.39 | 9.30 | 0.74 / 1.10 |
| mid tier | 8.77 | 8.50 | 1.36 / 1.90 |
| mid canopies | 8.94 | 8.77 | 1.19 / 1.63 |
| near tier | 9.94 | 10.34 | 0.19 / 0.06 |
| shrub field with twigs | 9.14 | 8.88 | 0.99 / 1.52 |
| twig shrubs | 9.15 | 9.09 | 0.98 / 1.31 |
| animals | 9.39 | 9.18 | 0.74 / 1.22 |
| skin path | 9.70 | 9.51 | 0.43 / 0.89 |
| part rig | 9.89 | 10.10 | 0.24 / 0.30 |
| the spirit's passes | 10.64 | 9.81 | -0.51 / 0.59 |

The game's figures spread 0.3-0.6 ms (min to max) where the page's spread 0.1, so a module's cost on the game is good to
about 0.3 ms. Each of the far tier, the mid canopies, the shrub field and the animals costs the page 0.4-0.5 ms more than
the game, and the whole frame only 0.27 more: the rest of the page's frame (the ground, the sky, the water, the spirit's
passes) is cheaper than the game's by about as much. The costs do not add (the GPU overlaps them), so this is no ledger.

CPU, a CDP profile of 300 held frames on each side (`speed/heldprof.mjs`, count.js's hooks in both): the frame's call
2.56 ms on the game (three.module.js 1.47, three.core.js 0.67, the GL calls 0.38) and 3.23 on the page
(three.webgpu.js 2.17, three.core.js 0.49, the WebGPU calls 0.53; `_renderObjectDirect` 0.33, `updateGroup` 0.22,
`updateNumber` 0.17, `getAttributes` 0.14). The frame is GPU-bound on both (10 ms of GPU to 3 of CPU), so the CPU's
0.7 ms more on WebGPU is not in the gate.

### 5. The gate after (three runs, the start view, wall ms median (min-max), load average in brackets)

| | Lamar | Home |
|---|---|---|
| game, whole.sh | 10.06 (9.88-10.56) [5.9]; 10.32 (9.84-10.64) [6.1]; 10.14 (9.87-10.56) [6.2] | 15.00 (14.80-16.46) [5.5]; 14.88 (14.68-16.36) [10.2]; 14.82 (14.70-16.52) [7.0] |
| test page | 10.27 (10.22-11.85) [6.1]; 10.32 (10.26-11.97) [6.1]; 10.39 (10.25-12.31) [7.3] | 12.49 (12.48-12.54) [6.7]; 15.26 (12.56-16.14) [10.0]; 15.73 (12.56-18.53) [8.6] |
| game, game.sh | 10.06 (9.75-10.54) [5.5]; 10.03 (9.78-10.33) [8.7]; 9.98 (9.82-10.38) [7.9] | 14.78 (14.64-14.92) [5.9]; 14.81 (14.69-15.06) [7.6]; 14.90 (14.76-15.07) [6.9] |
| entry page | 10.41 (10.38-10.51) [6.2]; 10.37 (10.36-10.45) [8.5]; 10.40 (10.38-10.45) [6.4] | 12.60 (12.58-12.68) [6.1]; 12.66 (12.59-12.69) [7.2]; 12.62 (12.57-12.72) [7.5] |

Lamar: the test page 0.0-0.25 ms behind the game of its own run, the entry page 0.34-0.42 behind (from 1.5 behind on
the test page). Home: both ahead by 2.2 ms; the test page's second and third runs went bimodal (min 12.56, the median
over 15: the load was 8.6-10 then, and the page's span stayed 12.0), the entry page did not.
Eye level, timed by the same compare: home_eye 22.76 / 22.82 on the entry against the game's 28.54 / 29.24, lamar_eye
16.53 against 21.04.

### 6. The picture

`whole.sh lamar_start home_start` (WebGPU, then `gl=1`): 0.102 and 0.100; the fallback 0.001 and 0.003; every record
`same` but the two informational ones (the forbs' glowCol, the fruit's key). `game.sh compare` (the entry against the
game): lamar_start 0.102, 0.105, 0.105; home_start 0.101, 0.100, 0.100; home_eye 2.08, 2.16; lamar_eye 1.92; 0 device
errors at each. These are above the brief's 0.085 (lamar_start), 2.0 (home_eye) and 1.9 (lamar_eye), but not by this
change: the entry page drawn from the same game dump with the code before it (main dd211aa's `shared.js` and
`animals.js`) reads the same, lamar_start 0.105 and 0.105, home_eye 2.075 and 2.075, lamar_eye 1.932 and 1.907 (the
last varies run to run on either code). The figures moved between 2026-12-20 and today on both codes; the game's dump
is of today's date and sun, which I take to be the reason but did not test.

### 7. What remains

At Lamar's start view the WebGPU frame is 0.0-0.4 ms behind the WebGL game's (10.3-10.4 against 10.0-10.3): the far
tier, the mid canopies, the shrub field and the skinned animals each cost the GPU 0.4-0.5 ms more on WebGPU, most of it
won back elsewhere. Not traced further: what in those four programs is dearer in the WGSL (three's node output against
the GLSL: the varyings packed into vec4s, the bounds checks WGSL adds to array indexing, the uniform reads from buffers
rather than registers are the candidates, none measured). The skin path was 0.7 ms vertex and 0.35 fragment before the
fix; the uv matrices were most of the vertex share.

### The orchestrator's check of the speed lane (2026-12-21, at the merge)

The merge staged on main, served by the viewer (8781), my own headless Chrome (CDP 9390), no lane drawing; the
machine's load average 4.8-6.5 throughout (other processes, not ours).

- The three changed modules and `speed/heldprof.mjs` pass the ES-module syntax check; `game.sh` and `speed/exp.sh` pass
  `bash -n`; 506 unit tests OK.
- The change read: `gpu/shared.js` wraps `TextureNode.prototype.clone` (one more of three's own members to read again
  at a three upgrade, with `gpu/game.js`'s). `?flipy=1` does not go through the texture matrix (`gpu/flipy.js` mirrors
  the pass and the derivatives), so the checking mode is untouched. The WebGL client's GLSL never applied a texture's
  matrix to these fetches, so a texture with an offset or repeat now reads on WebGPU as it does in the game.
- The test page (`NOMODS= ./whole.sh lamar_start home_start`): Lamar 0.097 WebGPU / 0.001 fallback, home 0.100 / 0.002;
  every record `same` but the two informational ones, on both backends.
- The entry page against the game, one dumped state each, timed after the capture
  (`VIEWER_OK=1 TIME="['']" ./game.sh compare lamar_start home_start lamar_eye home_eye`; wall ms, median of 9 rounds of
  16 frames, min-max):

| pose | game | entry page | picture (levels) | device errors |
|---|---|---|---|---|
| lamar_start | 10.09 (9.81-10.12) | 10.41 (10.39-10.53) | 0.099 | 0 |
| home_start | 14.86 (14.64-15.02) | 12.72 (12.67-12.85) | 0.100 | 0 |
| lamar_eye | 21.16 (20.88-21.77) | 16.61 (16.52-16.67) | 1.63 | 0 |
| home_eye | 35.46 (34.28-36.34) | 23.11 (23.00-23.16) | 1.79 | 0 |

  One run each. Lamar's start view is 0.32 ms behind the game (the lane's 0.0-0.4); the other three are ahead. The same
  draws on both sides (225, 429, 176/177, 536); nothing left on a GLSL material. Every side-by-side looked at: the same
  picture, the differences thin edges (`captures/speed_lamar_start_orchestrator.jpg`). The CPU's share of a frame's
  submit is higher on the entry page (4.5 ms against 1.9 at Lamar, 7.9 against 3.7 at home, by `count.js`), as the
  lane's profile says; the frame is GPU-bound on both, so the wall time does not show it here. On a slower CPU it could.
- Played at home (`VIEWER_OK=1 ./game.sh play`): 13 steps drawn (`captures/speed_play_home_orchestrator.jpg`), 0 device
  errors and no note at every step, a body picked on the ring and put back, the coyote by `?as=`, the sniff's wave 218 plants, the
  dig played (49 pits), Exit and the title again.
- Not checked by me: the lane's per-module split and its two rejected experiments; a displayed window; Lamar played;
  timing on any other machine or GPU. The play's items the lane did not run (a start as a body picked on the ring, three minutes across a chunk
  boundary, a season change, a second place after Exit) are still not run.

## The arrival after an Exit (2026-12-21)

The lane: on the entry page an arrival at a second or third place (Exit, a place chosen, Start) stayed black about 3-4 s
where the game's is a fraction of a second. Fixed wholly in `client/src/gpu/game.js` (option (a): no line of `main.js`,
the game's own code path untouched). Headless Chrome on CDP 9387, the lane's server on 8798, `&net=0` on every play;
the load average on the machine 6-25 through the runs (other lanes running; each figure below with its run's).

**The measure.** `play.mjs` samples a frame every 0.6-0.8 s, too coarse for this, so a new tool,
`scratch/webgpu-port/load/arrive.js`, runs in the page from before its own scripts (play.mjs injects it on both pages;
`res.arr` in result.json, a line `arr` on the console): for each stretch of `html.arriving` (main.js enterWorld's black,
lifted by stepEntry), its milliseconds, the animation frames in it and how many drew the world to the canvas, the first
drawn frame, every `renderer.compileAsync` asked for in it (its object, whether that object draws anything now, whether
the entry sent it to the background list, when its promise settled), the compiles asked for since ready that were still
unsettled when the black began, and the long tasks inside it. `CLOG=1` on play.mjs (the play lane's) gives the
compiles per world before and after ready.

**Before (HEAD b70ab32), `play.mjs exit`: home, Exit, Lamar, Exit, home, 40 s a place.** Black ms (frames drawn of
animation frames, first drawn frame):

| run (load) | first place, home | second, Lamar | third, home |
|---|---|---|---|
| entry, run 1 (11.6-16) | 542 (3 of 4, 209 ms) | 3,275 (2 of 122, 3,003 ms) | 4,068 (0 of 177: lifted by ENTER_MAX_MS) |
| entry, run 2, traced (8-11) | 405 (2 of 5, 249) | 3,272 (2 of 125, 3,008) | 4,058 (0 of 176) |
| game (10-12) | 406 (2 of 10, 253) | 477 (2 of 11, 251) | 314 (2 of 9, 199) |

Dark frames (mean under 8/255) on the exit run's samples at the arrival: the entry 5 at Lamar and 5 at the second home
in both runs (an earlier run before arrive.js: 4 and 2); the game 2 at Lamar (the fade's first frames, means 4.1 and
7.0) and 0 at the second home. The title after each Exit: 6 on both pages alike (the earth's fade-in), unchanged.

**What the gate waited on (the traced run).** main.js draws a gated frame (under an entry's black, behind the start
screen) only when its `compileNew()` has nothing pending: it waits on the promise of every compile it asked for, raced
against 3,000 ms, and asks again for whatever is new when that settles. When the black began at Lamar, 256 compiles
asked for since ready were still unsettled, every one in the entry's in-view queue (`queued`, one started a task), and
**235 of the 256 were of objects that draw nothing**: an instanced mesh with `count` 0, the animals' tiers, planar
shadows and caster proxies as `Animals.buildTiers` makes them (the frames fill their instances later; a tier is
`frustumCulled = false`, so the entry's frustum test counts it in view wherever it is). The race ran out at 3,000 ms
and the first frame drew at 3,008. At the second home, 159 unsettled at the start (158 drawing nothing) and 202 more
asked for inside the black (39 drawing nothing): a second batch, and the black stood until ENTER_MAX_MS (4,058 ms)
with no frame drawn. On WebGL each of those compiles settles in a millisecond or two (the program is in three's cache
from the first place: the game's arrivals ask for 1-9 compiles, settled within 6 ms); on WebGPU each is a node build of its
own (17-240 ms of JS before its first await; a node's cache key is its id, and every world makes new materials).

**Why the first place differs.** Compiles per world, CLOG=1, traced run: the first home 642 animal objects compiled
at the load (before ready) and 18 after; Lamar 339 at the load and 629 after, the last 3.4 s after ready; the second
home 322 and 397, the last 3.7 s after. In the first place the animals were in the scene by the compile step, so they
were compiled with the load; in later places most of them arrive after ready, behind the start screen, and the
arrival meets their compiles. Why they come later is not proven: each world loads its animal models afresh
(`Animals.setMesh` calls the model's `load()`, not kept between worlds: fetch, parse and the client's `eatReach`), and
in the first world the port waits on the micro patch's new pipelines while they land (the Lamar account in "The entry
page: the load and the black stretch"); in a later world those pipelines are already made and the compile step comes
first. Not changed: the order is main.js's and the models' work the client's.

**The fix** (`gpu/game.js`, the `compileAsync` wrap): after ready, an object that draws nothing now (`drawsNothing`: no
children, and an instanced mesh with `count` 0, an instanced geometry with `instanceCount` 0 or a `drawRange.count` of
0) is still compiled one a task as before, but on a second line behind the compiles of what draws (`queued` now keeps
two lines, `qFront` and `qBack`, one start a task between them), and main.js is handed a settled promise for it. So the
gate waits only on what the first frames draw. If such an object gets instances before its build ends, its draw is
passed over and built in the background as any draw new to the world is (`_renderObjectDirect`, unchanged). Nothing
else moves: before ready (the load) the in-view rule is the same, and what is out of view still joins the background
compile. A first try sent the objects that draw nothing to that background list instead (`G.compileLater`, one at a
time awaiting each build): the arrival was as short, but a draw that came before its build was late up to 106 frames
(6.7 s, a caster in shadow) where HEAD's worst was 16, so it was rejected for the two lines, which keep HEAD's build
order and pace.

**After, the same runs.** Black ms (frames drawn of animation frames, first drawn frame):

| run (load) | first place, home | second, Lamar | third, home |
|---|---|---|---|
| entry, run 1 (8-11) | 428 (2 of 4, 246) | 373 (2 of 3, 226) | 412 (2 of 3, 217) |
| entry, run 2 (6-15) | 484 (2 of 3, 251) | 393 (2 of 3, 227) | 422 (2 of 4, 291) |
| game, unchanged code (12-25) | 277 (2 of 6, 113) | 606 (2 of 17, 352) | 262 (3 of 8, 101) |

No compile was pending when any black began; the longest task inside a black 138 ms. Dark frames at the arrivals: the
entry 1 at Lamar (the fade's first frame, mean 3.8 and 3.8 in the two runs) and 0 at the second home, the game 2 and 0;
the title's 6 after each Exit on both. The longest task through the later places (title, Lamar, title, home): before
766 and 633 ms, after 581 and 554, the game 539 and 534 (the first place's load, before the first sample, holds tasks of
623-862 ms on every run, before and after, and 457-719 on the game). Device errors 0 and no note in both after runs.
How late a deferred draw appears (`late.js`, over the whole run, the stretches seen without a break): HEAD's worst 16
frames (946 ms) and 7 (993 ms), the median 1 frame; after, 7 (638 ms) and 10 (684 ms), the median 1. The sheets show
Lamar and the second home drawn whole (ground, water, trees, the spirit's lights) from the frame after the fade's first.

**Also checked.** A start in a body picked on the ring (`PICK=1 QS='&net=0' ./game.sh play`): home a gray squirrel,
Lamar a turkey; every step drawn, 0 device errors and no note at each of the 13 steps, Exit and the title again. The
four poses held from one dumped state (`game.sh compare`, the game dumped once; the entry on HEAD's `game.js`, then on
the new with `SKIPGAME=1`; load 8-27): the entry old against new, home_start 0.000 (max 1), lamar_start 0.000 (max 1),
home_eye 0.007, lamar_eye 1.869. Lamar's eye pose is not steady on HEAD itself: a second capture on HEAD's `game.js`
read 1.813 from its first and 1.718 from the new one, while two captures on the new code read 0.001 from each other,
so the 1.87 is the pose's own spread, not the change. The entry against the game on that dump: 0.100, 0.085, 1.184,
6.43 on HEAD and 0.100, 0.085, 1.183, 6.34 on the new code (Lamar's eye reads 1.73 in the play lane's check: this
dump's frame differs in the shrubs' and grasses' sway, on both codes alike); 0 device errors and nothing left on a
GLSL material at every pose on both. The unit
tests: 505 of 506 pass; the one error, `test_model_acceptance.Library.test_the_pronghorn_passes_...` (a `KeyError`
on the provenance stage's `use`), is the same with or without this change (no Python or library file changed; it
errors alone too, in this worktree's cloned library).

**Not run, not changed.** The first session's hold (`first.holdBlack`, `?first=1`) and a group's join (`ent.lead`)
were not played: neither is touched (main.js unchanged; they hold the black in stepEntry, which the change does not
reach). The black at a first place was not the lane's (405-542 ms before, 428-484 after). One device error was seen on
an earlier HEAD run (`unresolved value 'nodeUniform18_sampler'` in a `textureSampleCompare`, on the title just after
the first Exit, about 100 ms after the click): not seen on the four runs after, nor on the traced HEAD run; not traced
(a depth texture's sampler in a material built as the world was torn down, by the look of it: the teardown lane's
side). A displayed window was not used.

### The orchestrator's check of the arrival lane (2026-12-21, at the merge)

The merge staged on main, served by the viewer (8781), my own headless Chrome (CDP 9390), `&net=0` on the plays, load
average 8-22 (the leak lane's Chrome on the machine too).

- `gpu/game.js`, `load/play.mjs` and `load/arrive.js` pass the ES-module syntax check. The unit tests: 506 of 506 on
  main (the pronghorn test that errored in the lane's worktree passes here: it reads main's ignored job files).
- The change read: `gpu/game.js` alone; no file of the WebGL client, `main.js` included, differs from b70ab32. Aaron's
  yes to a main.js edit ("Yes, edit main.js", 2026-12-21) was not used.
- Exit and two more places, `play.mjs exit`, 40 s a place, the black measured by `arrive.js` (ms of `html.arriving`,
  frames drawn of animation frames): the entry 542 (3 of 4), 506 (2 of 7), 370 (2 of 3) at home, Lamar and home again;
  the game on the same run 374 (2 of 9), 496 (2 of 13), 259 (3 of 7). Dark sampled frames at the arrivals: the entry 1
  at Lamar and 0 at the second home (5 and 4 at the play lane's merge), the game 1 and 0. 0 device errors, no note
  left, no lost device; the longest task 552 ms on the entry, 873 ms on the game. The deferral on the entry: worst
  stretch 6 frames (486 ms), median 1, none left skipped. The arrivals' sheets looked at (frames 48-143): Lamar and the
  second home draw whole from the first frame after the black (`captures/arrival_exit_orchestrator.jpg`). The heap is as before the leak lane's work (1183, 2529,
  3413 MB): that lane is not merged yet.
- A start in a body picked on the ring, Lamar (`PICK=1 QS='&net=0' ./game.sh play utm12n_557_4964`): arrives as the
  turkey, the 13 steps draw, 0 device errors. One note at the Start step ("animal path without a node form here", a
  mesh waiting for its form), gone at the next step: the report is now taken about 3 s sooner after Start than it was.
- The picture, the entry on b70ab32's `game.js` against the merged one, one game dump, each code twice
  (`SKIPGAME=1 ./game.sh compare`, entry frame against entry frame): home_start 0.000, lamar_start 0.000, home_eye
  0.003-0.010 (the same code twice: 0.006-0.018). lamar_eye: the first capture after the dump stands 2.88 off the
  other three, which agree to 0.000-0.058 across the two codes; so the pose can land in two states on one dump, as the
  lane found on b70ab32 alone, and the code is not what moves it. One old-code capture of lamar_start failed in the
  harness (its prep ran before the world was there); the other agrees with the new code to 0.000.
- Against the game on that dump: 0.099, 0.085, 2.02-2.03, and 7.4-7.5 at lamar_eye on both codes (snow lying at Lamar
  today; 1.7 at the play lane's merge, 4.4 an hour earlier today).
- Not checked by me: the first session's hold and a group's join (the lane did not play them either; their code is
  untouched), the game's sheets on this run (its code did not change), a displayed window, a second player.
- Open: one device error the lane saw once on b70ab32 (an unresolved `nodeUniform18_sampler` in a
  `textureSampleCompare`, on the title just after an Exit), not seen in my runs, not traced; why the animals arrive
  after ready in later worlds.

## The entry page: the play not yet run (2026-12-21)

The lane: the entry page played in the ways nobody had (a start as a body picked on the ring, many animals on screen, a
walk across chunk boundaries, a season change, Exit and a second place in the same page), each with the same steps on
the WebGL game, a canvas frame every 0.5-0.8 s looked at, device errors, notes, long tasks over 250 ms and frames darker
than 8/255. Headless Chrome on CDP 9387, the lane's server on 8796, `&net=0` on both sides (each page its own animal
host: without it the game page mirrored a stale host with 1-2 animals). Load average 5-9 through the runs (other lanes
on the machine). Tools: `scratch/webgpu-port/load/play.mjs` (scenarios `ring`, `herd`, `walk`, `exit`, `drop`),
`load/late.js` (how late a deferred draw appears, per render object), `load/dark.py` (dark frames, contact sheets),
`load/rows.py`; `game.sh` gained `PICK=1` (keep the ring's body), `QS=` on play and `CQ=` on both sides of compare.

**What was found and fixed (three faults, all in `client/src/gpu/`):**

1. *The herd silhouettes stayed GLSL.* A turkey picked on the ring at Lamar joins a flock; the flock's luminous
   silhouettes (GroundControl's HerdSilhouette, a ShaderMaterial) stood all run as the note "compiled while still GLSL"
   and were not drawn. Cause: `lateSilhouettes` looked for them in the world's modules (`w.m`), and GroundControl lives
   in `w.handle`. Fixed: the late ports (players, silhouettes, beacons, wisps) run as one `lateNew`, from each frame's
   sync and from a compile asked for after the world is ready, over `w.m` and `w.handle`; a note is dropped once its
   object is on a node material. After: no note, 0 device errors, the silhouettes drawn as on the game
   (`captures/play_silhouettes_entry.jpg`, `play_silhouettes_game.jpg`).
2. *The ground invalid in every world after the first.* Home, Exit, Lamar: "unresolved value 'nodeUniform49_sampler'"
   in `fragment_ground`'s `textureSampleGrad`, the ground and groundNoCliff pipelines never ready (the late report's
   oldest skip 3155 frames), again on the third world. Cause: `st()` keeps one texture node per shared `{ value }`
   object for the page's life; a node made on a Nearest object starts on a filterable blank (so three binds a sampler),
   but by the next world sync has put groundDetail.js's Nearest 1x1 stand-in in it (`resetDetailUniforms` at the
   teardown), and three's `WGSLNodeBuilder.isUnfilterable` then left the sampler out while the node's `.grad()` named
   it. Fixed in `shared.js`: a Nearest 8-bit texture that sync puts in an `st` node is marked, and the builder counts a
   marked texture as filterable (a sampler bound, sampling by the texture's own Nearest filters). A first try (the node
   put back on the blank when met again) did not reach it: the material is built after the frame's sync. After: 0
   device errors through home, Lamar and home again.
3. *A frame of 7-11 s at the start of every place after an Exit.* The second world's frame 1 came 11.0 s after frame
   0 (the third's 7.3 s; the first world's 0.9 s); the game's 0.5 s. Profiled: main.js's `compileNew` meets 509-674
   new objects in that frame (the animals' tiers and casters, which in the first world were in the scene by the
   compile step: 642 animal objects compiled at the first world's load, 322 at the third's, 397 more after it was ready,
   up to 3.6 s after), and three's `compileAsync` builds the start of each new graph before its first await (17-240
   ms), through `compileWhole` with every hidden tier forced shown. Fixed in `game.js`: after the world is ready a
   compile asked for goes as at the load: shown and in the frustum, started one a task (its own promise returned);
   the rest joins the background compile (`compileLater`, now one run that takes in what is pushed while it runs,
   skipping objects taken out of the world; `forget()` empties it). After: the longest task through three places 747 ms
   (was 11,715 and 7,366), frame 1 of the third world 0.56 s after frame 0.

Picture A/B on one dump (`SKIPGAME=1`): the new `game.js` and `shared.js` against HEAD's, home_start and lamar_start,
the entry's frames identical (mad 0.000, max 1); the entry against the game 0.100 and 0.093 on that dump.

**The figures, by item** (entry / game):

- *1. Start as a body picked on the ring.* Home, a wren: 1-2 dark frames at Start on both (the arrival fade), 0
  device errors, no notes; the entry's late draws a median 1 frame late, worst 5 (185 ms). Lamar, a turkey joining a
  flock: 2 dark frames on both (the fade), the silhouettes' note (fault 1, fixed). The pictures the same (dusk, snow).
- *2. Many models at Lamar, 180 s each, a frame every 0.5 s.* The spirit orbiting the densest group with a herd alarmed
  at each re-aim: 0 dark frames on both, up to 229 animals in view (game 225), 0 device errors, long tasks 625 (the
  first frame), 346, 492; the game's longest 407. Deferred draws: a median 17 frames late, worst 36 (about 2 s), all in
  the first minute (some 100 new graphs built one at a time: each species' tiers have graphs of their own). The hawk
  flown at the group: 0 dark, up to 192 in view (game 128), worst 27 frames late in the first minute, at most 6 after.
  `?nodefer=1`: nothing late, but tasks of 1236 and 1204 ms (spirit) and 1385, 896, 1715 ms (hawk) after ready.
  Skipped and never drawn: none, apart from rock casters in a shadow cascade, which wait for that cascade's next
  render (up to 6-10 s; minor).
- *3. The coyote 3 minutes east and back, home.* Placed 60 m west of a terrain chunk's edge: chunk 4,5 to 5,5 at 61 m
  walked (36 s), 5,5 to 6,5 at 1065 m (171 s), back into 5,5 at 1582 m (255 s); the game the same crossings (61, 1061,
  1597 m); 2263 m, 10 rebuilds of the mid set on each. 0 dark frames, 0 device errors, no notes; one task of 422 ms at
  262 s (no build then; untraced). Geometries 1193 to 1743 on the entry (the background compile registers hidden
  objects), 1001 to 1200 on the game, flat on the way back.
- *4. Seasons.* `game.sh compare` with the date on both sides: 2026-07-15 home 0.063, Lamar 0.009; 2026-02-15 home
  0.181, Lamar 0.042 (the same picture side by side; February's home is thin bare twigs everywhere, the differences
  scattered). The play in July on both (`game.sh play`, `PICK=1`): 13 steps, 0 device errors and no note at any step
  on the entry, no dark frame on either (the darkest step a mean of 22.7/255 inside a shrub; the two plays' poses differ).
- *5. Exit and a second place.* Home 30-60 s, Exit, Lamar, Exit, home. Before the fixes: 2 device errors (fault 2),
  tasks of 11.7 and 7.4 s (fault 3). After: 0 device errors, no notes, longest task 747 ms. Dark frames: 6 on the title
  after each Exit, on both pages alike (the earth's fade-in); at the arrival in the second and third places the entry
  holds 4-5 frames (3-4 s) black where the game holds 0-1: main.js's arrival gate (no draw while `compileNew` has
  compiles pending, up to 3 s a batch) waits on the in-view animals that came after ready, each a real build on WebGPU
  (fault 3's residue; main.js's own rule, not changed). The first world is not freed: after an Exit and a minute on
  the title with a forced GC, the FinalizationRegistry on scene, terrain, veg, animals and the port's world reports
  none of them (the port's `ports` object is freed) and 2585 of the first world's GPU buffers (about 255 MB) stay
  reachable on the entry; **the WebGL game keeps its world the same way** (nothing finalized, 868 MB heap after a
  minute idle), so the retainer is on the shared side, not the port's. `window.__weAn` (animalNet.js) still holds the
  old world's AnimalNet, and with it the animals; deleting it did not free the world, so there is another. Heap after
  each place: entry 1189, 2455, 3304 MB; game 1051, 2158, 2907. The second place's start view against a fresh load:
  not compared by figure (the poses differ in play); looked at, the same.

**The black frame Aaron reported** ("embodying a bird", "too many models"): not reproduced as he described it. Tried:
a wren and a turkey picked on the ring at home and Lamar, the hawk flown at Lamar's densest group for 3 minutes with up
to 192 animals in view, the spirit among 229, both with and without deferral, the herd alarmed. The only dark frames in
those were the arrival's fade, as on the game. What was found that would read as black or frozen: the ground invalid
and an 11 s frozen first frame in any place after an Exit (faults 2 and 3, fixed), and the 3-4 s black arrival after an
Exit (open, above).

### The orchestrator's check of the play lane (2026-12-21, at the merge)

The merge staged on main, served by the viewer (8781), my own headless Chrome (CDP 9390), `&net=0` on the plays, load
average about 6.

- `gpu/game.js`, `gpu/shared.js` and `load/play.mjs` pass the ES-module syntax check, `game.sh` passes `bash -n`. The
  unit tests: 505 of 506, the one failure `test_hub.HubTest.test_travel_together`, the known timing flake, which passes
  run alone (the lane changed no server file).
- The change read: one more of three's own members wrapped (`WGSLNodeBuilder.prototype.isUnfilterable`, with
  `TextureNode.prototype.clone` and `gpu/game.js`'s, to read again at a three upgrade).
- Exit and a second place (`QS='&net=0' node load/play.mjs exit client/webgpu-game.html <out> 40`: home, Exit, Lamar,
  Exit, home; 204 frames, every one looked at on `dark.py`'s sheets): 0 device errors, no note left, no lost device,
  the longest task 529 ms. Lamar and the second home draw whole after the Exit, ground included
  (`captures/play_exit_lamar_orchestrator.jpg`). Dark frames: the title after each Exit (6 frames, as the lane found on
  both pages) and **the black arrival, 5 frames at Lamar (about 3.3 s) and 4 at the second home (about 2.6 s)**, the
  open item the lane reports; I did not run the game's side of it. The deferral: 1052 draws passed over and drawn
  later, median 1 frame, worst 42 frames (1.4 s, one animal mesh); none left skipped at the end. The heap 1188, 2471,
  3315 MB at the three places: the exited world is kept, as the lane says. Four `InvalidStateError: AudioContext is
  closed` exceptions were logged over the run; not traced, and not looked for on the game.
- A start in a body picked on the ring, Lamar (`VIEWER_OK=1 PICK=1 QS='&net=0' ./game.sh play utm12n_557_4964`): Start
  arrives as the picked turkey, the 13 steps draw, 0 device errors and no note at every step.
- The entry page against the game, four poses (`game.sh compare`): home_start 0.099, lamar_start 0.092, home_eye 2.20,
  lamar_eye 1.73; 0 device errors, nothing left on a GLSL material, every side-by-side the same picture. (The eye poses
  read 1.79 and 1.63 at the speed lane's merge four hours earlier: the held state, as the lane's A/B on one dump shows
  the code did not move them.)
- Not checked by me: the herd and hawk runs at Lamar, the walk across the chunk boundaries, the two seasons, the
  silhouettes' fix on a page (I read the lane's pair of captures only), a displayed window, a second player.

## The exited world: what kept it (2026-12-21)

The fault: a world left by Exit was never freed, on the WebGL game as well as the entry page (the play lane's item 5:
nothing finalized after an Exit, a minute idle and a forced GC; the heap 1.0, 2.1, 2.9 GB on the game and 1.2, 2.5,
3.3 GB on the entry over home, Lamar, home). Found by evidence: heap snapshots over CDP after the Exit and five GCs,
and the retaining path from the root to an object tagged before the Exit (`__leakTag_<what>_<rand>` on the world's
scene, terrain, veg, animals and the port's world). Tools in `scratch/webgpu-port/load/`: `leak.mjs` (home, Exit, a
FinalizationRegistry polled for a minute, the GPU buffers and textures made before the Exit counted, `SNAP=1` a
snapshot, `PRE=`/`POST=` a file evaluated before or after the Exit, `TAGBUF=n` tags a sample of the live buffers),
`heappath.mjs` (reads a V8 snapshot without parsing it whole, marks what is reachable as V8 does: weak edges never, an
ephemeron's value only when its key and its table both are, and prints the path the marking took; `--cut`,
`--cutnode` to see the next retainer behind one, `--id`, `--hist`), `snap.mjs`, `cdpeval.mjs` (`--src` reads a script
the page has parsed, three's own included, from the debugger). `play.mjs exit` now watches every world (labels
suffixed 0, 1, 2), ends with a third Exit and a 20 s idle (`title3`), and takes `POST=`. Headless Chrome on CDP 9386,
the lane's server on 8797, `&net=0`; load average 6-8 (another lane's Chrome on the machine).

**The retainers, in the order the snapshots gave them:**

| # | Where | What held what (the path, shortened) | Page | Fix |
|---|-------|---------------------------------------|------|-----|
| 1 | `main.js` 974, 1041 | `window.__weTakeBody` / `__weJoinAs`, closures in the world's build scope (`context.scene`) | both | proposed below (main.js not edited) |
| 2 | `animalNet.js` 83 | `window.__weAn` > AnimalNet > `animals` > Animals > `group.parent` > Scene | both | `leave()` deletes it when it is this net's, `join()` sets it again |
| 3 | `title.js` 647 | `__weMp` > Hub > `handlers` Map > the closed screen's 'counts' handler > `this` TitleScreen > `onPoint` (main.js 568's arrival plan) > the build scope | both | the handler let go at close (`hub.on`'s own unsubscribe), `onPoint` cleared |
| 4 | three r186.1 `RenderObjects._renderObjects`, `Geometries._geometryDisposeListeners` | `__weRenderer` > `_objects` > Set > RenderObject > `scene`, or a geometry's dispose closure > `renderObject`: 412 render objects of what the world had taken out of its scenes and not disposed (rock and animal casters put away, body parts, the wisp, the old title's stars on node forms) | entry | `gpu/game.js` `dropRenderObjects()` from `forget()`: every render object disposed whose scene is not live (an open title's earth or ring, the scenes of the world main.js holds now or the one ported: its scene, shadow, AO, grass bake, spirit and cloud bake scenes) and whose object stands in no live scene (an object drawn by itself has three's one placeholder scene); each geometry no kept render object draws let go of in three's geometries (its dispose listener and record removed, not disposed: see "The picture after an Exit" below) |
| 5 | three `MaterialNode.getCache`'s module Map | a `MaterialReferenceNode`'s `reference` > the last animal part material it was read for > its `setupPosition` closure > the mesh > Scene | entry | the cached nodes recorded (a wrap of `getCache`) and their `reference` cleared at the world's end (it is read again before any use) |
| 6 | three `NodeBuilder._getBindGroup`'s module WeakMap by render context, or by the renderer | the renderer > Map > shared BindGroup > NodeUniformsGroup > a light's UniformNode > `object3d` HemisphereLight > Scene | entry | each context's shared groups kept under a stand-in key renewed at the world's end (`bgKeys`; shared within a world as before) |
| 7 | `title.js` 332 | the page's `#opening` > its keydown/keyup listener `e => e.stopPropagation()` (sharing the constructor's context) > `this`, every closed screen; on the entry its `gpuPort.ring` port's materials > the bodies' InterleavedBuffers > GPU buffers (145 MB a world) | both (GPU on entry) | the stopper kept on the screen and removed at close; `gpu/game.js` drops a closed screen's `gpuPort` |
| 8 | `gpu/vegetation.js` 33 `INST` | a module Map from each instance-matrix attribute to its InstancedInterleavedBuffer (trees, rock and shadow casters), walked by every sync: every world's for the page's life | entry | `forgetInstances()` at the world's end |

Commits: the client modules apart (#2, #3 in one, #7 in another), the port and tools in their own. In `gpu/game.js`
the changes are the module-level wraps above `renderer()` (`matRefs`, `bgKeys`), `titleSyncs` (the closed screen's
port), `forget()` with the new `dropRenderObjects()`, and `port()`'s `forget(w)`; nothing in the compile path
(`compileAsync`, `queued`, `G.later`). After the merge of the arrival lane (main 30f9a5e) its compile queue (`qFront`,
`qBack`, entries holding a world until drained) does not show in the check: every world is finalized as before, so
`forget()` leaves it alone. One change in `gpu/shared.js` (below).

**Before and after, `play.mjs exit` (`&net=0`, 40 s a place; heap after five GCs; finalized of scene, terrain, veg,
animals, and on the entry the port's world and ports):**

| | home | Lamar | home again | title (third Exit) |
|---|---|---|---|---|
| game, before | 995 MB | 2144, none finalized | 2839, none | 2759, none |
| game, after | 990 | 1467, world 0 all 4 | 1059, worlds 0-1 | 980, worlds 0-1 (world 2 by main.js's globals) |
| game, after + main.js proposal at run time | 987 | 1468, world 0 | 1060, worlds 0-1 | **293, worlds 0-2: all 12** |
| entry, before | 1183 | 2468, only `gpu ports0` | 3317 | 3242; GPU buffers live from the exited worlds 253 + 169 + 252 MB |
| entry, after | 1193 | 1650, world 0 all 6 | 1286, worlds 0-1 | 1128, worlds 0-1; world 2 held by main.js's globals (232 MB of its buffers) |
| entry, after + main.js proposal | 1194 | 1759, world 0 | 1280, worlds 0-1 | **392, worlds 0-2: all 18**; buffers from the exited worlds 1.0, 1.7, 9.6 MB |

`leak.mjs` (one Exit, a minute) agrees: the game 239-241 MB and all four finalized with the proposal, the entry
295 MB and all five. The proof is the finalized list after the idle; the heap supports it. Device errors 0 and no
note on every entry run; longest task 706-748 ms after against 528 before (the third Exit's title with the drop of the
world's render objects; not traced further).

After the picture fix (below), on main 30f9a5e merged in, the same runs (load average 14-22: another lane's Chrome):
the entry 1175 / 1715 / 1285 / 1129 MB, worlds 0-1 finalized; with the proposal 1175 / 1707 / 1260 / **373**, all 18;
device errors 0 and no note, longest task 585-750 ms. The game with the proposal 992 / 1574 / 1050 / **294**, all 12;
without it the run's heap read 3067 MB already at home, before any Exit (the same 8 finalized as before; the heap figure
of that one run not trusted).

**The picture after an Exit (2026-12-21, after the orchestrator held the merge):** the orchestrator measured the
entry's frame at `lamar_eye` 0.762 mean off b70ab32's on one dump and bisected to the bind-group key. Repeated (three
runs a code), the 0.762 was the harness: the twig shrubs' skeleton (`scRef`) is set by the first plant a load draws, so
b70ab32's own code gave either frame from load to load (1 of 4 runs the "new" one). `game.sh compare` now holds the
twigs at the dump's state before capturing (`twighold.js`, `HOLDTWIGS=1` the default: the field's cache filled at the
dump's camera, the variants built at the dump's skeletons, the pictures baked). With the twigs held, a place entered
after an Exit (`FIRST=utm10n_680_4280 ./game.sh compare lamar_eye`: home through the start screen, Exit, then Lamar,
the dump's pose; the same state held by the same dump and twig hold) showed a real change: 0.922 mean, largest 136, 3
of 3 runs, the far sage band brownish. Probing a bad frame: disposing the shrub field's render objects and drawing
again gave the right frame; the field's object bind group bound `F.twA` for both twig pictures (`twA`, `twB`) where a
good frame bound each. three binds a texture node by its texture's uuid (`TextureNode.getUniformHash`), and `st()`
gave every node whose object held nothing the one blank: built before the first bake (the pictures null), the far
program got one binding for the two. Disposing the last world's render objects made the next place build that program
afresh before its bake, where it had reused the first world's. Fix: each `st()` node gets a blank of its own. Also,
geometries are let go of rather than disposed (dispose destroyed buffers a kept geometry, its CPU arrays dropped after
upload by `release.js`, cannot upload again).

Old (main's four changed client files and shared.js) against new, three runs a code, the twigs held, one dump (entry
frame against entry frame, mean of 0-255 channels; within = the largest between a code's own runs):

| pose | within new | within old | new against old (largest) |
|---|---|---|---|
| home_start | 0.000 | 0.000 | 0.000 (1) |
| lamar_start | 0.000 | 0.000 | 0.000 (1) |
| home_eye | 0.007 | 0.000 | 0.000-0.007 (67) |
| lamar_eye | 0.028 | 0.000 | 0.000-0.028 (167) |
| lamar_eye, after home and an Exit | 0.000 | 0.000 | 0.000 (59); before the fix 0.922 (136) |

Against the game the entry stays where it was (lamar_eye 3.519). 30 runs, device errors 0. Play after the fix: both pages 13 steps, every frame looked at (the Exit step's frame black on both, as before), the entry 0 device errors and no note; unit tests 506, OK. The small spread at the eye
poses is one speck of the far field, seen on the new code's runs only once in three.

**main.js, proposed (made on 2026-12-24 on Aaron's yes, see "The last exited world" below):** the two debugging handles set in `buildSteps` keep the last exited world until the
next is built (bounded to one world; on the entry with it its GPU buffers, 232 MB at the third Exit's title):

- line 974 `  window.__weTakeBody = takeBody;   // debugging` becomes
  `  window.__weTakeBody = w.takeBody = takeBody;   // debugging (let go at the teardown, disposeWorld)`
- line 1041 `  window.__weJoinAs = joinAs;   // debugging` becomes `  window.__weJoinAs = w.joinAs = joinAs;   // debugging`
- after line 242 (`  if (window.__we && window.__we === w.handle) delete window.__we;`) add
  `  for (const [k, f] of [['__weTakeBody', w.takeBody], ['__weJoinAs', w.joinAs]]) if (f && window[k] === f) delete window[k];`
- line 247 ends `... w.handle = null; w.enter = null;` and gains ` w.takeBody = w.joinAs = null;`

Proved at run time: `POST=` a file deleting both handles after each Exit (the guard holds in every Exit path, since a
world's teardown runs before the next is built), the rows "+ main.js proposal" above.

**Play after the fixes:** `./game.sh play` and `GP=client/ ./game.sh play` (`&net=0`), 13 steps each, every frame
looked at on a contact sheet; the entry 0 device errors and no note at any step. Picture A/B on one dump
(`SKIPGAME=1 ./game.sh compare home_start lamar_start`, the port's files at HEAD against b70ab32's): the same frame
at both poses (mean 0.0, largest channel difference 1 of 255), and against the game as before (home 0.10 mean, Lamar
0.04), 0 device errors. Load average 7 to 18 during the runs (another lane's Chrome on the machine). Unit tests 506,
OK.

**Not done, or still held:**
- treegen.js's module caches (`textures`, `barkCache`: bark and leaf textures by species, about 330 textures) stay on
  the GPU on the entry after an Exit; on WebGL main.js's teardown disposes them through the materials (re-uploaded if
  used again), on the entry the node materials hold them in nodes, so the teardown never meets them. A page cache,
  bounded by the species seen, reused by the next world; not changed. three's per-texture `bindGroups` Set on such a
  texture keeps the dead worlds' bind groups (small; not changed).
- animals.js's static cast (`SPECIES` models) keeps its ported buffers (about 10 MB): the page's own.
- Not looked for: other module-level maps of the port that the snapshots did not show holding a world (rocks.js and
  fruit.js `COLS`, animalHero.js `SHELLS`, animalReptiles.js `PATHS`, shared.js `U`/`A`/`T`/`TABLES`); the
  Brunei and other tiles; the network on for the full `exit` run (one Exit with the network on: all five finalized on
  the entry, all four on the game); a displayed window; the `InvalidStateError: AudioContext is closed` exceptions (6
  a run, before and after, both pages).

### The orchestrator's check of the leak lane (2026-12-21, at the merge)

The merge staged on main (the lane's branch at 3ec8031, main 30f9a5e merged in), served by the viewer (8781), my own
headless Chrome (CDP 9390), `&net=0` on every run, load average 7-16.

- The five client modules, the five load tools and `twighold.js` pass the ES-module syntax check, `game.sh` passes
  `bash -n`. The unit tests: 506 of 506 on main.
- The change read: `main.js` and `index.html` are 30f9a5e's. Two files of the shared client change (`title.js`: the
  key stopper on `#opening`, the hub's `counts` handler and `onPoint` let go at close; `animalNet.js`: the window
  handle set at `join()` and deleted at `leave()`), neither in what is drawn. The rest is `gpu/game.js`,
  `gpu/shared.js` and `gpu/vegetation.js`.
- Exit and two more places (`play.mjs exit`, 40 s a place; home, Lamar, home again, then the title after a third Exit):

  | run | heap, MB | finalized | black at each arrival, ms | longest task, ms |
  |---|---|---|---|---|
  | entry | 1167 / 1698 / 1264 / 1108 | worlds 0 and 1 whole; of world 2 the port's `ports` alone | 499 / 459 / 387 | 757 |
  | entry, the main.js proposal applied at run time | 1173 / 1682 / 1261 / 372 | all 18 | 416 / 456 / 506 | 625 |
  | game | 994 / 1580 / 1045 / 964 | worlds 0 and 1 whole; world 2 held | 413 / 281 / 264 | 545 |
  | entry on 30f9a5e's client files, the same hour | (not comparable, below) | each world's `ports` alone | 406 / 524 / 764 | 1538 |

  The proposal was applied by a file of my own given as `POST=` (the two handles deleted from `window` after each
  Exit), not by an edit. The first world's GPU buffers on the entry: 376 MB live at home, 1 MB (98 buffers) after its
  Exit. Every run: 0 device errors, no note left, 19 dark sampled frames, all on the title's steps but one at the
  change into Lamar (on the game's run too). The entry's sheets looked at (frames 48-191): Lamar and the second home
  drawn from the first sampled frame. The old code's run read 3229 MB at home before any Exit, as the lane's one game
  run did (3067): a heap figure of a run that follows other pages in one browser is not to be set beside another's;
  what the old code holds is the arrival check's 1183 / 2529 / 3413 above and the finalized column here. Six
  `AudioContext is closed` exceptions a run on both pages, as before.
- A play at home (`game.sh play`): 13 steps, 0 device errors, no note at any step, the frames looked at on a sheet
  (the Exit step's frame black, as before).
- The picture, old code (30f9a5e's five client files) against new, entry frame against entry frame on one dump, the
  twigs held, each code twice and the dump's own run beside them: `home_start` 0.000 (largest channel 1),
  `lamar_start` 0.000 (1), `home_eye` 0.000-0.007 (64; the old code's own two runs 0.007 apart), `lamar_eye`
  0.000-0.023 (190; the old code's own two runs 0.023 apart, the new code's 0.000). Against the game on both codes:
  0.099, 0.079, 2.11-2.12, 4.82-4.83. 0 device errors on every run.
- `lamar_eye` with the twigs not held (`HOLDTWIGS=0`), three loads a code: three frames between the six loads, two
  of them met on both codes (two new loads and one old the same to 0.000; one new and one old the same to 0.000,
  1.08 from the first), the third on one old load (0.33 and 1.40 from the others). So the load-to-load spread is the
  twigs' on either code, as the lane found, and my bisect at the held merge was wrong: it read that spread, on two
  runs, as the bind-group key's doing. The key's wrap stays as the lane wrote it.
- `lamar_eye` as the page's second world (`FIRST=utm10n_680_4280`: home through the start screen, Exit, Lamar): five
  runs on the new code and two on the old, all the same frame (0.000-0.001, largest 75 against the direct load's).
  The lane's code before its fix (519b533's `game.js` and `shared.js`), two runs: one 1.057 off (largest 143, 5.6%
  of pixels over 8), one equal. The check sees the fault; here the fault showed in one run of two (the lane: 3 of 3).
- Found, not traced: after an Exit a few things draw later than on the old code. The longest unbroken wait of a
  deferred draw is 12 and 13 frames (1.13 and 1.24 s: the spirit and its core, three animals' planar shadows, the
  vulture's two tiers, the acorns of the close life) on the new code's two runs, 6 frames (0.75 s) on the old code's
  run the same hour and 6 (0.49 s) at the arrival check. None left skipped at the end. My reading, not checked: the
  first world's programs go with its render objects, and the next place builds them again.
- An incident in the lane, not in the code merged: its first second-world mode typed Lamar's coordinates in the
  Location box; the lane's own server (its worktree, port 8797) mapped them to an unbuilt tile (`utm12n_550_4970`)
  and began a build, which asked Planetary Computer and then USGS for imagery (a tile's bounds, nothing of a player).
  The lane stopped it, deleted the tile folder in its worktree and restored its `tiles/index.json`. Main's `tiles/`
  never had it. `FIRST=` goes through the start screen instead.
- Not checked: the first-session hold, a group join, the network on, a displayed window, a second player, other
  tiles.

### The last exited world: main.js's two handles let go (2026-12-24)

Aaron's yes ("Yes, release them", to "May main.js let go of its two debugging handles at teardown so the last exited
world is freed?"). The four lines of the proposal above, made as written, by the orchestrator: `buildSteps` keeps
`takeBody` and `joinAs` on the world as well as on `window`, and `disposeWorld` deletes the two from `window` when they
are still this world's and clears them from the world. Nothing else in the tree reads `__weTakeBody` or
`__weJoinAs`; with no world they are now absent rather than a stale world's.

Checked on main's working tree (viewer 8781, headless Chrome on CDP 9390, `&net=0`, load average 11-12): `main.js`
passes the ES-module syntax check; 506 tests; `play.mjs exit` (home, Exit, Lamar, Exit, home, Exit, 40 s a place):

| page | heap, MB (home / Lamar / home again / title) | finalized | black at each arrival, ms |
|---|---|---|---|
| game | 1002 / 1625 / 1046 / 294 | all 12 (964 MB and worlds 0-1 before) | 259 / 386 / 262 |
| entry | 1172 / 1688 / 1260 / 372 | all 18 (1108 MB and world 2's `ports` alone before) | 479 / 458 / 465 |

0 device errors and no note on the entry, longest task 874 ms (536 on the game); one dark sampled frame at the change
into Lamar on each page, as before; the game's sheet of the third place looked at. The entry's figures equal the run
with the change applied at run time (372 MB, all 18). Not run: a play of the 13 steps, the picture compare (the change
is in the teardown alone).

## The entry page: the stock, taken first (2026-12-20)

The piece: `client/webgpu-game.html`, the game itself on the ported renderer, through the two-line seam in `main.js`
(`window.__weGpu.renderer()` at the renderer's construction, `window.__weGpu.port(w, renderer)` before the compile
step). Before any code, everything `main.js` does with the renderer from its construction to the first frame and in
the loop, and what the modules it builds do with it, each marked: **as is** (works on `WebGPURenderer` unchanged),
**shim** (the entry fills in what `WebGLRenderer` has and `WebGPURenderer` lacks), **map** (the entry's import map swaps
the module for a WebGPU form), **port** (a port exists in `client/src/gpu/`, named) or **none** (no port exists).

**Construction and the page (main.js 371-430)**

| What | Where | Mark |
|---|---|---|
| `new WebGLRenderer({ antialias, powerPreference, stencil: true })` | 373 | the seam: `WebGPURenderer({ antialias, stencil: true, alpha: false })`, `await init()` (`gpu/game.js renderer()`) |
| `setPixelRatio`, `setSize`, `domElement`, `getSize`, `getPixelRatio`, `getDrawingBufferSize` | 374, 426, title, weather, spirit, renderScale | as is |
| `toneMapping = ACESFilmicToneMapping`, `outputColorSpace = SRGBColorSpace` | 375 | shim: pinned to `NoToneMapping` / `LinearSRGBColorSpace` (the node materials end in `gpu/output.js clientOutput`); a getter/setter pair on the instance, so `main.js`'s assignment falls on it |
| `toneMappingExposure` (SkyDome.update each frame) | sky.js 27 | as is (`clientOutput` reads three's `toneMappingExposure` node) |
| `webglcontextlost` / `webglcontextrestored` listeners | 386-395 | shim: three does not report a destroyed device; the entry listens to `device.lost`, dispatches `webglcontextlost` (main.js holds the frames and says so), then reloads on the same tile and query (part c's rebuild; the place within the tile and the day beyond `?date=` are not carried) |
| `renderer.domElement.focus`, `.after(fade)`, `addEventListener` | 412-414, 774 | as is |
| peek cross-fade: `drawImage(renderer.domElement)` in the render's task | 805-807 | as is in principle (a WebGPU canvas is readable in the task that drew it); not checked |
| `setClearColor`, `clear` (switchWorld, exit) | 309, 330 | as is |
| `RenderScale(renderer)`: `getPixelRatio`, `setPixelRatio` | 342, renderScale.js | as is |
| `GpuTimer(renderer)`: `getContext()`, `EXT_disjoint_timer_query_webgl2`, fences, `renderer.info` | 344, gpuTimer.js | map: `gpu/gameTimer.js` (the same calls over `gpu/frameTimer.js`'s timestamps; `passes` carry draw calls, the frame its GPU time) |
| `window.__weRenderer` | 378 | as is |

**Opening screen (title.js, mapGlobe.js, relief, bodyRing.js; arrival.js's card screen with `?cards=1`)**

| What | Where | Mark |
|---|---|---|
| `TitleScreen`'s globe, atmosphere, stars, map, relief: GLSL ShaderMaterials | title.js, mapGlobe.js | port: `gpu/title.js portTitle`, `gpu/mapGlobe.js portMap`, `gpu/relief.js portRelief`, applied before the screen's first frame (the entry wraps `TitleScreen.prototype.frame`) |
| `renderer.capabilities.getMaxAnisotropy()` | title.js 649, mapGlobe.js 80 | shim: `capabilities = { getMaxAnisotropy: () => renderer.getMaxAnisotropy() }` (as `gpu/titleMain.js`) |
| the body rings (`BodyRing`): skinned and part bodies on patched materials, its own `compileAsync` | bodyRing.js 197, 377 | port: `gpu/bodyRing.js portRing` when a place is chosen (the entry wraps `choose`), `swapItems()` before each `compileAsync` |
| the ring's Wisp | bodyRing.js 260 | port: inside `portRing` |
| `OpeningScreen` (`?cards=1`) | arrival.js | none (not the default screen; not looked at) |

**Building a world (buildSteps, main.js 505-1056)**

| What | Where | Mark |
|---|---|---|
| `Weather` → `Precip`: `renderer.getContext().getParameter(ALIASED_POINT_SIZE_RANGE)` in its constructor, before the seam | weather.js 375 | shim: the canvas context answers the one query with `[1, 511]` (the GLSL's own clamp; `gpu/weather.js GL_POINT_RANGE`) |
| Precip's `Points` (`gl_PointSize`) | weather.js | port: `gpu/weather.js precipQuads` (through `gpu/portWorld.js portPrecip`) |
| `Terrain`: chunk ShaderMaterials, fine mesh, micro patch (its material's `onBeforeRender` hands it the renderer) | terrain.js | port: `gpu/terrain.js groundMaterial` (through `gpu/portWorld.js portTerrain`, also the test page's now), `gpu/micro.js portMicro` |
| `terrain.uploadSteps(renderer)`: banded uploads | 593, gpuUpload.js | as is: `canBand` reads `getContext().texStorage2D`, absent on a GPUCanvasContext, so nothing is banded (part d: the two large images upload whole) |
| `SkyDome`: the Preetham dome's ShaderMaterial; `Atmosphere.bakeClouds` renders a GLSL bake | sky.js, atmosphere.js 415 | port: `gpu/sky.js skyMaterial` and `CloudBake` (through `portSkyDome`: `atmosphere.bakeClouds` and `atmosphere.cloudBake` on the instance become the node bake's) |
| `Vegetation`: every tier's materials | vegetation.js, treegen.js | port: `gpu/vegetation.js portVegetation` (all planted species, `mid: 'draw'`, `close: true`), `gpu/leaves.js portLeaves` |
| `Impostors.build(renderer)`: the far atlas baked with the page's renderer (GLSL programs, `readRenderTargetPixels`) | 530, impostorBake.js | map: `gpu/gameImpostors.js` bakes in a WebGL context of its own (`build(null)`, as the test page) and answers `casterMaterial` with `gpu/impostors.js farCasterMaterial`; port: `gpu/impostors.js portFar` |
| `far.uploadSteps(renderer)` | 1080 | as is (nothing banded) |
| `Grass`: shells, cards, blades, sheets; its bake (`grass.bake(renderer)`, GLSL) and `precompileBake` | grass.js | port: `gpu/grass.js portGrass` (its bake: `gpu/grassBake.js`), `portCards`, `portBlades`, `portSheets` |
| the shrub field (twig bake `readRenderTargetPixels` on its renderer) | shrubfield.js 1720 | port: `gpu/shrubfield.js portShrubs` with a WebGL context of the entry's own for the twig bake |
| `Forbs`, `Emergents`, `Litter`, `Fruit` | | port: `portForbs`, `portEmergents`, `portLitter`, `portFruit` |
| `Water` | water.js | port: `gpu/water.js portWater` |
| `Rocks` (MeshPhong, patched) and their casters | rocks.js | port: `gpu/rocks.js portRocks`, `rockShadowMaterials` (the casters' seam) |
| `RavenFlight(renderer.domElement)` | 542 | as is |
| the player's `Raven` (patched Lambert) | raven.js | port: `gpu/lambert.js portLambert` |
| `Shadows({ renderer, ... })`: cascade targets cleared with the renderer, GLSL depth, clump and AO materials, cascade cameras | 546, shadows.js | map: `gpu/gameShadows.js` passes `nodeMaterials` (`shadowNodeMaterials`, `shrubShadowMaterials`, and a casters' seam that answers once the rocks' and animals' ports exist), puts the cascade cameras in the renderer's coordinates; the casters added before the port are added again through the seam |
| `Animals` (every path), `animals.renderer`, `paintTrails` (a raw GL program into the ground data texture) | 680, animals.js 3718 | port: `gpu/animals.js portAnimals` (all eight kinds); `gpu/trails.js TrailWriter` + `paintTrails` in place of the instance's `paintTrails` (the game's 2 s timer kept) |
| `herdSilhouette.js` (stencil) | groundControl.js 308 | port: `gpu/animalSil.js silhouetteMaterial` per species mesh as it is made; `stencil: true` on the renderer |
| the player's body (GroundControl/FlierControl `meshFor`, the woodpecker's and squirrel's own) | | port: through the animals' port (model registered, mesh a root of the caster seam), as `gpu/player.js` does on the test page |
| `AcornGame`, `CloseLife`, `Dig` (+ dens, roots), `RoadsOverlay` | | port: `portAcorns`, `portCloseLife`, `portDig`, `portDens`, `portRoads` |
| `Identify` and the animals' name tags (SpriteMaterials handed out by `tagMaterial`) | identify.js, animals.js | port: `gpu/acorns.js spriteNodeMaterial`, via the entry's wrap of `tagMaterial` |
| `Scent`, `SniffWave`, `Forage`, `Quarry`, `Sight` (+ highlights), `Carrion` | | port: `portScent`, `portSniff`, `portForage`, `portQuarry`, `portSight`, `portHighlights`, `portCarrion` |
| the squirrel's cut (`chainShader` on the near and close canopies) | squirrelControl.js 1324 | port: `gpu/squirrelCut.js portCut` |
| `SpiritControl({ renderer })`: SpiritLook (veil, post pass with `copyFramebufferToTexture`, glow, columns), Wisp, SoulPool | 758, spirit.js | port: `gpu/spirit.js`'s materials and `portWisp` (through `gpu/portWorld.js portSpiritControl`); shim: `copyFramebufferToTexture` passes over `spirit.view.post.tex` (the post quad reads the frame by `viewportTexture`; r186.1's copy fails outside a render) |
| `RemotePlayers({ renderer })`: one Wisp per slot | 763, players.js | port: `portWisp` per slot (`gpu/portWorld.js portSpiritWisp`) |
| `FirstSession`'s beacons (Beam: a ShaderMaterial) | firstSession.js 96 | port: `gpu/first.js beamMaterial`, as each is made |
| `SpeedBlur`, `Combat`, `Pilot`, `NearBar`, `Needs`, `Hunt`, `SoundCues`, `Abilities`, `MiniMap`, `Arrival` | | as is (DOM or no draw of their own) |
| `rocks.warm`, the warm-up block (`terrain.update`, `veg.update`, `far.update`, `grass.update`, `rocks.update`) | 1044-1055 | as is (CPU) |

**The compile step and the first frame (main.js 1063-1127)**

| What | Where | Mark |
|---|---|---|
| `renderer.compileAsync(o, camera, scene)` per drawable | 1072 | as is (WebGPU builds the pipelines; a frustum-culled object is skipped by three, so its pipeline is built on its first draw instead) |
| `shadows.precompile`, `grass.precompileBake(renderer)`, the spirit's post scene, the cloud bake scene (`setRenderTarget` + `compileAsync`) | 1073-1078 | as is (on the ported materials) |
| `renderer.initTexture(t)` per texture | 1084 | as is |
| `renderer.info.programs` (first use of each program) | 1089, 1160 | shim: an empty list (WebGPU has no programs to first-use) |
| `renderer.properties.get(x).currentProgram` (the upload units) | 1102 | shim: `properties.get` returns `{}` (no program: the units' wait loop has nothing to wait on) |
| the upload units: `getViewport`, `getScissor`, `getScissorTest`, `setViewport/Scissor` 1x1, `render` | 1098-1124 | as is |
| `disposeGpu`: `getContext()`, `gl.deleteTexture` for banded textures, `renderer.renderLists.dispose()` | 250-273 | shim: `renderLists.dispose` a no-op (three's WebGPU lists are per scene and go with it); `deleteTexture` is not reached (nothing banded) |

**The frame (main.js 1157-1270)**

| What | Where | Mark |
|---|---|---|
| `firstUse()` over `renderer.info.programs` | 1160 | shim (empty) |
| `compileNew()`: `compileAsync` on new drawables, `shadows.compileNew` | 1167-1173 | as is; the entry ports what is new as it is handed to `compileAsync` |
| `gpu?.frameStart/begin/end/frameEnd`, `rscale.apply/adapt(now, gpu.lastFrameMs)` | 1180-1252 | map (`gpu/gameTimer.js`); with `?gpu=1` the renderer tracks timestamps, so the adaptive scale gets the frame's GPU time; without it `lastFrameMs` stays null |
| `shadows.update(camera)`: renders into the cascade targets and the AO target | | as is (on the node materials) |
| `drawWorld`: `spirit.render` (three renders, `autoClear`, `copyFramebufferToTexture`), `dig.xray` (`clearDepth`, a layer render) | 1179 | as is, with the copy shim; before the frame's renders every port's sync (the entry's render wrapper) and `syncShared` before each render |
| object and material `onBeforeRender` hooks reached at run time (grass's renderer hook, terrain's micro hook, hero fur shells, roads, scent, sight, impostors, shrubfield) | | as is where they only set state (WebGPURenderer calls `onBeforeRender`); the terrain's and hero's are replaced by their ports' own |
| the scene's `onBeforeCompile`-patched built-in materials not named above | | the entry's sweep: a patched Lambert by `gpu/lambert.js lambertNodeMaterial`, a plain Lambert by `gpu/dig.js plainLambert`, a plain MeshBasic by `gpu/acorns.js basicNodeMaterial`, a mapped Sprite by `spriteNodeMaterial`; anything else listed by `__weGpuState.report()` |

**What no line of the stock needs**: no line in `main.js` or any WebGL-client file beyond the seam. Every gap above is
filled from the entry side (the renderer's own instance, the import map, a prototype or instance wrap).

## The entry page: the game itself on WebGPU (2026-12-20)

`client/webgpu-game.html` is `index.html`'s markup and styles with an import map that adds `three/webgpu` and
`three/tsl` and swaps three modules (`./src/shadows.js` to `gpu/gameShadows.js`, `./src/impostors.js` to
`gpu/gameImpostors.js`, `./src/gpuTimer.js` to `gpu/gameTimer.js`; each a subclass or stand-in importing the original
by `?orig`, every other export the original's). Its one script, `gpu/gameEntry.js`, asks for a WebGPU adapter; without
one it goes to `index.html` with the same query. With one it sets `window.__weGpu` (`gpu/game.js`'s `renderer`, `port`
and the seams the swapped modules call) and imports the game's own `main.js`. It is `noindex` and linked from nowhere.

What `gpu/game.js` does (nothing in `main.js` or any WebGL-client file changed beyond the seam already there):

- `renderer()`: a `WebGPURenderer` (antialias, stencil, timestamps with `?gpu=1`), with what `main.js` and the title
  read of a `WebGLRenderer` filled in (the stock's shims), a render wrapper (the shared uniforms before every render;
  once a frame, and before each draw of the world to the screen, every port's sync), the spirit's framebuffer copy
  passed over, `compileAsync` porting what is new before compiling it, and the device's loss (three never reports it)
  turned into `main.js`'s own context-loss path and a reload on the same tile.
- `port(w, renderer)`: the test page's own port functions on the game's instances, module by module (terrain, micro
  patch, sky and cloud bake, trees at every tier with the leaf level and the squirrel's cut, far impostors, shrub field
  and twigs, grass, rocks, water, animals of every kind with their casters, forbs, emergents, litter, fruit, the
  spirit's view and wisps, precipitation, the senses' overlays, the dig, acorns, roads, close life, dens, name tags,
  the raven, the trails' paint). The test page's terrain block moved into `gpu/portWorld.js portTerrain`, which both
  pages call (`whole.sh home_start lamar_start` with `NOMODS=` after the move: home 0.051 WebGPU / 0.001 fallback,
  Lamar 0.037 / 0.000, as before).
- What the game makes later is ported as it appears: the player's body (and its hero shell, the raven's ground body)
  through the animals' port, the herd silhouettes, the first session's beacons, the other players' wisps, close-life
  meshes whose instance arrays were replaced (a new material: WebGPU binds the array a material was built with), the
  rocks' caster proxies after a grown set (`shadowSynced`, after `Shadows.sync`), the twig meshes of a newly seen
  species (before `compileAsync`), and a sweep each second for any leftover built-in material (`G.report()` lists what
  is drawn on a material WebGPU cannot draw as the game does; empty at every step of the play below).
- A never-drawn stand-in node material (the points drawn as quads) keeps the GLSL material's `uniforms` object, cloned
  per object first: `sight.js` writes `marks.points.material.uniforms` every frame, and without them the frame threw and
  the player's body never moved.

### Played (scratch/webgpu-port/game.sh play)

`PORT=8795 CDP_PORT=9388 ./game.sh play` on home (`utm10n_680_4280`), a frame per step from the game's own
`drawWorld` (`__weGpu.capture`). The page builds a place's world only for a signed-in player (`title.js build`: a
visitor's choice builds nothing), so the harness signs up a throwaway test account on the dev server's own hub at
127.0.0.1 (random name and password, never printed). Every step drew, with no exception and nothing reported:

| Step | What drew |
|---|---|
| start screen | the globe, places, stars |
| a place chosen | the globe flown to it, the relief tile, the bodies' rings (83 bodies) |
| a body picked on the ring, then the spirit again | the picked body's ring swung to the front |
| Start, the flight in | the world under the spirit's veil, the wisp |
| the spirit's view | the haze of the spirit's look, as the game's (the comparison below) |
| a body by `?as=coyote` | the coyote on its node material, trees, shrubs, forbs, rocks, ground |
| walking (W) | the body moved and the frame with it |
| the sniff (L) | the sniff's marks |
| the day's weather (rain forced into the weather's effects) | rain streaks |
| the dig (Q held) | the coyote's pit |
| Exit to main screen | the black of the hand-over, then the start screen again |

Keepers: `scratch/webgpu-port/captures/entry_play_home.jpg` (the steps in order) and `entry_vs_game_<pose>.jpg` (game,
entry, difference x8).

### Compared with the game (scratch/webgpu-port/game.sh compare)

The same held frame from the game (`client/?skip=1&tile=T&gpu=1`, WebGL) and from the entry page, from one state the
game dumps (`state.js` prep with every module, `dump`, then `apply` and capture on each side; on the entry the
capture draws the held scene through its own renderer, the spirit's passes included from the air):

`PORT=8795 CDP_PORT=9388 ./game.sh compare home_start lamar_start home_eye lamar_eye`

| pose | entry page against the game | the test page against the game (`NOMODS= ./whole.sh`, same day) | where the rest is |
|---|---|---|---|
| home_start | 0.049 (gt8 0.04 %) | 0.051 | the trees' few edge pixels, as the test page |
| lamar_start | 0.085 (gt8 0.31 %) | 0.037 (0.085 in the orchestrator's December row) | the trees, the shrubs' and rocks' edges |
| home_eye | 1.27 (gt8 6.0 %) | 1.62 | edges everywhere (grass, forbs, the emergents' stalks): the eye-level class |
| lamar_eye | 6.03 (gt8 22.8 %) | 4.04 | the near shrubs: some lit bright in the game and darker on the entry, the grass's edges |

The air frames and home at eye level sit at the test page's own figures. Lamar at eye level is 2 levels worse than the
test page's: the near shrubs differ whole (bright in the game, darker here), which points at the twig shrubs' pictures
or their close meshes as the entry bakes them (the twigs' own WebGL renderer, the atlases' bytes kept by the harness);
not traced.

Two things on the entry page the harness works round, both in its own state, not the play: `state.js` prep bakes the
twig shrubs' pictures with the page's renderer (the entry hands that bake the twigs' own WebGL bake renderer, as the
game's bakes there use), and the entry's first draw of the held scene can fail once with a `writeTexture` of a
texture whose bytes `releaseTexture` dropped after its first upload and which is bound anew (the twig atlases); the
harness draws again. Not traced further.

### Not done, not checked

- Lamar at eye level, the near shrubs (above).
- Once while a world builds, five validation errors of a rock set's caster bound to a smaller instance array than its
  count (one frame's submit dropped); none in steady play (60 s walking). The rocks' caster remake after
  `Shadows.sync` closed the steady case; the build-time one is left.
- The title's ring body started as the body (the play picks one on the ring and starts as the spirit; `?as=` gives
  the body); other tiles than home played; Lamar played; frame times (none taken); a real window (the play is
  headless); multiplayer with a second player.

### The orchestrator's check of the games' overlays (2026-12-20, at the merge)

Three overlaps at the merge (the Status table, this document's sections, the decisions' tail) and one in `gpu/main.js`
(the leaf level's block and this lane's before one closing brace), both sides kept. No file under `client/` outside
`client/src/gpu/` in the diff; the five new modules, `gpu/sight.js`, the merged `gpu/main.js`, `state.js` and
`games.sh` pass the syntax check; the 506 unit tests pass on the staged merge. `games.sh` on my own Chrome at poses the
lane did not use, two lanes running (no times). `gameCheck` (the carcass: `animalCheck`) `same` on both backends at each:

| Module, pose | Drawn | Share of the frame | Fallback (`gl=1`): over its pixels | WebGPU |
|---|---|---|---|---|
| dig, Lamar, eye level at (2420, -7790), yaw 0.5 (micro patch on) | 21 regions, 33 trail spots, 62 strands, 16 specks | 2.4 % | 1.28, 7.3 % over 8 (see below) | 1.32, 7.3 % |
| dig, the same, the x-ray on | 19 regions in the x-ray, 2 glows | whole frame | 1.14 change; the frame 0.65 from the game's (1.79 without the x-ray) | 1.18; the frame 0.69 |
| acorns, home, at (5125, -5040), yaw 0.7, 15 October | 2,595 acorns, 5 holes, 23 carried, 27 marks, the granary's sprite | 4.5 % | 0.007, max 36 | 0.10 |
| roads, home, from 150 m over (4200, -5800), yaw 0.6 | 71,718 vertices, 10 names | 2.1 % | 0.000, max 1 | 1.6, 13 % over 8 (the far ribbons, a pixel wide) |
| first, Lamar, at (2420, -7790) | 3 beams | 2.2 % | 0.002 | 0.04 |
| highlights, home, 7 m from a lit deer by (5736, -6156) | 23 bodies of 5 species | 1.3 % | 0.20, 2.5 % over 8, max 27 | 0.47, 6 % over 8 |
| carcass, home, the nearest deer killed and aged 10 h | 58 meshes, 639 instances, 52 casters | 1.0 % | 0.05, max 21 | 1.9 (the ground behind it) |

By eye each is the game's: the dig's mounds, glow and trail, the x-ray's tunnel and chamber
(`captures/games_lamar_dig_xray_orchestrator.jpg`), the lit deer, the fallen deer. Two things to carry:

- **The dig cannot be read by its number.** It is held with the micro patch on, and the frame under it is 1.76 levels
  from the game's on the fallback with or without the dig (the micro patch's known, uncaused difference: 2.04 at Lamar
  in its own section). Over the dig's pixels the frame is nearer the game's with the dig drawn (4.5) than without (5.0).
  The lane gave the dig no fallback figures; these are the first.
- **The micro patch's difference on the fallback has the same shape as the WebGPU eye-level ground's.** My dig frame on
  the fallback (`captures/games_lamar_dig_fallback_micro_orchestrator.jpg`) differs in patches shaped like Lamar's cover
  mosaic, some matching to nothing and others not: the pattern of the WebGPU bare ground at Lamar with the patch off.
  Two unexplained ground differences with one shape may have one cause; passed to the lane tracing the ground.

Not checked by me: the acorns' ring and full marker, the roads at eye level, the highlights on other kinds of body,
the carcass's later stages, root bulbs, the dens' wireframes (not ported).

### The orchestrator's check of the trees' last pieces (2026-12-20, at the merge)

Two overlaps at the merge (this document's sections, the decisions' tail), both sides kept. One line of the WebGL
client changed: `export` before `const LEAF_CUT` in `client/src/squirrelControl.js` (a bare export, the convention's
allowance; the lane's `unchanged.sh` run is its proof, not repeated by me). Every changed module, `state.js` and
`treelife.sh` pass the syntax check; the 506 unit tests pass on the staged merge. `treelife.sh` on my own Chrome at
poses the lane did not use, one lane running. Records `same` on both backends at each:

| Module, pose | Drawn | Share of the frame | Fallback (`gl=1`): over its pixels | WebGPU |
|---|---|---|---|---|
| close life, home, the stash tree nearest (4650, -5250), 15 October, `LOOK=0.9` | 3,493 holes, 2,443 acorns, 95 galls | 0.72 % | **4.7, 18 % over 8, max 179** | 5.3, 21 % |
| the cut, home, a valley oak by (4650, -5250), 11 m up, 15 July (`SP='quercus_(douglasii|lobata|kelloggii)'`) | cutS 1, the camera 1.03 m from the squirrel | 22.7 % | 0.002, max 21 | 0.71, 3 % over 8 (the ground seen through the opening) |
| dens, Lamar, at (2420, -7790), yaw 0.5, a den planned at k 0.35 | the silhouette's fill and wire, one outline | 0.25 % | 3.0, 15 % over 8, max 65 | 8.0 |

- **The cut is the game's**, opening for opening (`captures/treelife_cut_valley_oak_jul_orchestrator.jpg`). With the
  cut off the three shaders' hashes on my run are the lane's (near 2784414601, close 961362829, twigs 3177527574) with
  and without `?sqcut=1`.
- **The close life and the dens are in place and not exact on the fallback**, where every other module is. The holes sit
  where the game's do; the difference is a ring at each decal's rim (`captures/treelife_closelife_fallback_orchestrator.jpg`),
  4.7 levels over the module's pixels. The dens' difference is scattered pixels of the wire. Neither is explained: the
  lane called both one-pixel edges, and an edge that differs between two WebGL2 draws of the same geometry has a cause
  (the polygon offset's units for the decals, the wire's edge list or order for the dens, are the first to try). Small,
  invisible in play, left open and listed.
- **Three poses of mine did not count:** the cut in a Douglas-fir at Lamar and a gray pine at home in December (no
  leaf between the lens and the squirrel: 2 to 4 pixels changed), and an aspen at Lamar (no tree with limbs within
  200 m of the pose).

Not checked by me: the cut on the near tier alone, on twigs, at Lamar; the galls in view; the den at other stages.

### The orchestrator's check of the entry page (2026-12-20, at the merge)

Staged on main after the three fallback differences (fa96927): `gpu/main.js` merged without overlap (the terrain swap
moved to `gpu/portWorld.js` beside three other lanes' edits), one block in `docs/decisions.md`, both sides kept. The
only file under `client/` outside `client/src/gpu/` is the new `client/webgpu-game.html`: `index.html` with a
`noindex` tag, another title, three's WebGPU build and three module swaps in the import map, and `gpu/gameEntry.js`
for `main.js` as its script (a `diff` of the two pages shows nothing else). The new modules write nothing to the
console, fetch nothing and store nothing. Every new or changed module passes the syntax check; the 506 unit tests pass.

**Played, on the viewer with my own Chrome** (`VIEWER_OK=1 PORT=8781 ./game.sh play`, then the same with
`utm12n_557_4964`; `game.sh` refuses the viewer's port unless asked, an override I added at the merge: the throwaway
account goes in the main checkout's local hub at 127.0.0.1). Thirteen frames a tile
(`captures/entry_play_home_orchestrator.jpg`, `captures/entry_play_lamar_orchestrator.jpg`), each looked at:

| Step | Home | Lamar (the lane did not play it) |
|---|---|---|
| start screen, a place chosen, a body on the ring | drawn; 83 bodies on the ring | drawn; 74 |
| Start, the flight in, the spirit's view | drawn | drawn (snow, the river) |
| the coyote, walking | drawn, the body ported | drawn, the body ported |
| the sniff | drawn (the wisps) | **did not start** (`sniff: false`) |
| rain forced | drawn | drawn |
| the dig | drawn (a pit; 40 pits planned) | **did not play** (`plays: false`, no pit) |
| Exit, the start screen again | drawn | drawn |

At every step the page's report shows nothing on a material WebGPU cannot draw, no lost device and no exception; one
note stands from Start to Exit on both tiles (`MeshLambertMaterial: animal path without a node form here`: a material
the sweep met and left, nothing shown on it). The two steps that did not happen at Lamar are the game's own answer at
that spot (snow on the ground) as far as the record says; I did not run the WebGL game there to confirm it refuses the
same way. The page also builds its world on WebGPU in the desktop app's browser pane (an adapter found, the world
handed over); the pane was hidden, so no frame from it.

**Compared** (`PORT=8781 ./game.sh compare home_start lamar_start home_eye lamar_eye`, the evening of 20 December):

| Pose | Entry page against the game | The lane's figure |
|---|---|---|
| home_start | 0.051 | 0.049 |
| lamar_start | 0.085 | 0.085 |
| home_eye | 1.91 | 1.27 |
| lamar_eye | **not measured: the held frame came out black** | 6.03 |

At every pose the harness's first draw of the held frame failed (`writeTexture ... Overload resolution failed`) and it
drew again, as the lane said; at `lamar_eye` the second draw was black. The page itself is not black there: loaded as
the coyote at Lamar with no harness state it draws at the live hour (dusk, snow) and at 10. So the black frame is in
the harness's hold, and behind it stands the fault the lane did not trace: a texture whose bytes were dropped after
its first upload is asked for again. That is the release sweep's ground (the `null` array question waiting for Aaron),
and it is the first thing to trace on the entry page. Lamar at eye level therefore has no figure of mine, and the
lane's darker near shrubs there are not looked at.

**The test page after the refactor:** `NOMODS= ./whole.sh home_start lamar_start` 0.051 / 0.001 and 0.086 / 0.001, as
before it.

**Not checked by me:** a body picked on the ring and started as that body, a second player, the five validation
errors the lane saw while a world builds (I did not read the device's error scope), frame times (the speed lane's
work), a displayed window.

## The entry page: the texture asked for after its bytes were dropped (2026-12-20)

**The texture.** A watch on `WebGPUTextureUtils.updateTexture` for a texture whose image bytes are `null` caught one at
every pose: a 2048 x 896 `DataTexture`, the twig shrubs' picture atlas (`TwigShrubs.bake`'s `twA`/`twB`), asked for by
`Bindings._createBindings` for the shrub field's far mesh (`gpu shrubfield`) in the harness's held scene. Not the
current atlas: the one the page baked first, which `state.js` prep's bake had replaced and disposed.

**Who dropped its bytes, who asked again.** The page's first bake made atlas A; the first WebGPU draw uploaded it and
`releaseTexture`'s `onUpdate` dropped its bytes (as it should). The harness's bake made B, set `twA.value = B`, and
disposed A, which deletes three's record of it. The node materials read B from the next `syncShared` on. But three r186.1
makes a render object's bind groups by cloning its node state's, and a cloned texture binding carries the texture the
node held **when the state was built**; `_createBindings` uploads that texture first and only then lets the binding's
`update()` move to the node's current one. The held scene is a new `Scene` (a new lights node, so new render objects on
the cached state), and the state of the shrub field's material had been built while A was current: so A, disposed and
without bytes, was made again and `writeTexture` was handed `null` (`Overload resolution failed`); the frame threw, and
A's new GPU texture stayed empty. Not a `needsUpdate` (a setter watch saw none), not a new version (A was at 1).

**Play reaches the broken state.** Without the harness, as the coyote at home, one re-bake of the twigs (what
`bakeNew` does when a twig species is first seen while walking) leaves the shrub field's cached state holding the
disposed atlas with no bytes (`nodeBuilderCache`: `tmpl 49460072 data:null`, the node on the new one). Any render object
made later on that state throws its frame. In the steps I played (walking, the sniff, the dig, two hours, rain) none was
made for the shrub field, so I saw no failed frame in play; the harness's held scene is one such maker, and stale
templates are common on the page (29 counted in that short play, all the cascades' double-buffered targets, harmless
because those keep their storage). So the fault is the page's, fixed in the entry: `gpu/game.js` `renderer()` wraps
`renderer._bindings._createBindings` to point each texture binding at its node's current texture before the groups are
made. The harness's two work-rounds are gone: the retry of a failed draw (a throw is now reported as a failure) and the
atlases' `onUpdate = null` (no atlas is uploaded twice now).

**Lamar's black frame, a second fault.** With the texture fixed, `lamar_eye` still came out wholly black, with no
exception. The device's own errors (now counted by the page: `__weGpuState.gpuErrors`, `uncapturederror`) showed
978 `[Buffer] used in submit while destroyed` over the hold, every submit of the main pass refused. A hook on
`GPUBuffer.destroy` installed before the page loads (CDP `Page.addScriptToEvaluateOnNewDocument`) found the buffer
(39,680 bytes: a 620-instance `instanceMatrix`) destroyed at load by `hero.js swap` disposing a herd's pre-hero
geometry. Three's geometry disposal on WebGPU destroys every attribute the geometry holds **and every attribute its
render objects were drawn with that it no longer holds** (`Geometries` `onDispose`, its "node attributes" loop): the
InstancedMesh's own `instanceMatrix` (and `instanceColor`), and the instance attributes `swap` moved onto the hero
geometry. The mesh lives on with the hero geometry and draws them; WebGL would upload them again, WebGPU refuses the
submit. The fix, in the entry: `gpu/game.js` marks the geometry being disposed (a wrap of
`BufferGeometry.prototype.dispose`, the entry page only) and its renderer's attribute disposal destroys only what that
geometry still holds itself; the rest stays with its mesh (as on WebGL, where a geometry's dispose leaves them; freed
with their objects). 60 attributes kept at Lamar's load (`keptAttrs`). After it: 0 device errors over the whole hold at
all four poses, twice.

Whether play hits the black frame I could not show: the four hero species' pools are swapped at Lamar's load in play
too (`heroSettings.log`: bison, grizzly, puma, wolf), so the buffers are destroyed in play, but my server's page
mirrored another host's animals (one animal, the player) and no herd came near, and one bison forced onto hero tier 0
drew without an error with the fix turned off. The harness's state draws the game's own bison herd on those tiers.
Treat it as reachable when a hero species' herd comes into range; unproven.

**The figures** (`CDP_PORT=9388 PORT=8795 OUT=<scratch> ./game.sh compare home_start lamar_start home_eye lamar_eye`,
twice, the evening of 20 December; the first draw succeeded at every pose, no retry; 0 device errors on the entry):

| Pose | Before (the orchestrator's) | Run A | Run B |
|---|---|---|---|
| home_start | 0.051 | 0.051 | 0.051 |
| lamar_start | 0.085 | 0.037 | 0.037 |
| home_eye | 1.91 | 1.67 | 1.96 |
| lamar_eye | black | **1.92** | **1.90** |

Lamar from the air falls from 0.085 to the test page's 0.037: the harness's retry drew with the disposed atlas made
again empty, so the twig shrubs' pictures were blank in the old figure (the lane's 0.085 too).

**For Aaron, the `null` question.** Nothing here needed `gpuRelease.js` changed. The atlas's bytes were `null`
because three asked for a disposed texture, not because the drop is wrong; with the binding fixed nothing is uploaded
twice. An empty array in place of `null` would not have helped this one: the disposed atlas would have been made again
empty all the same (not tried). It still matters for geometry (part b: three's WebGPU path reads `attribute.array`
when it builds a pipeline); the entry's sweep already leaves empty arrays for what it drops itself.

## The entry page: Lamar at eye level, measured (2026-12-20)

With the two faults above fixed, `lamar_eye` reads 1.92 and 1.90 on two runs (from 6.03 and black). The near shrubs no
longer differ whole: the difference left is edges, grass blades and twigs, spread over the field (the eye-level class).
**Cause of the lane's darker shrubs**, inferred (not reproduced with the fix taken out): the same fault as the failed
first draw. The harness drew a second time after the
throw, and by then three had made the disposed twig atlas again as an empty GPU texture, bound to the shrub field's
state: the twig shrubs' far pictures sampled nothing, so the plants past the twigs' hand-over drew dark. The lane's
suspicion (the twigs baking with their own WebGL renderer) is not it: the bake is the game's own code on a WebGL
context, its atlas the one the test page draws too.

**The checking mode on the entry page.** It did not take `?flipy=1` (`gpu/flipy.js flipMainPass` was called only by
the test page's `gpu/main.js`); it does now: `gpu/game.js renderer()` calls it after `init()` when the query has
`flipy=1`, before any material is built. `game.sh compare` takes `EQ='&flipy=1'` for the entry's query. Not checked
under the flip: the start screen and the rings (the test page's start screen never took it either), the input (the
canvas is mirrored by CSS; it is a held-frame mode only).

`OUT=<scratch>/cmpF SKIPGAME=1 EQ='&flipy=1' ./game.sh compare home_eye lamar_eye` (run B's dumps of the game, the
entry loaded under the flip):

| Pose | Upright, run A / run B | Flipped |
|---|---|---|
| home_eye | 1.67 / 1.96 | **0.17** |
| lamar_eye | 1.92 / 1.90 | **0.72** |

The test page at the orchestrator's merge of the checking mode read 0.33 (home, another eye pose) and 0.59 (Lamar, by
the bison) flipped; 0.17 and 0.72 sit in that class (the grass, the forbs and the herd's outline, the checking mode's
listed WebGPU-only differences).

The test page at the same hour (`NOMODS= QS='- flipy=1' ./whole.sh` at the four poses) was started and stopped for the
orchestrator's timing; not rerun yet. Its eye poses are not `game.sh`'s (it stands the body 14-16 m from the nearest
herd animal), so its rows read beside these, not against them.

## The entry page: the load and the black stretch (2026-12-20)

The orchestrator measured the entry ready at 63-90 s against the game's 21.7 s (home, `?skip=1&as=hawk`), then a black
frame and one task of 19-20 s, and found the cost in three's JS node builder, the same graphs built three times. All
of it is fixed inside `client/src/gpu` (no line of `main.js`). The tools are in `scratch/webgpu-port/load/`
(`loadtime.mjs`, `prof.mjs` + `profread.py`, `sheet.py`, `jay.mjs` from the orchestrator; `first.mjs` and `cast.mjs`
new; `before/` the orchestrator's two `result.json`; its 19 MB CPU profile is not kept).

**Why three built each graph again.** A watch on `Nodes.getForRender` logging each cache miss with its key's parts (a
scratch script, not kept) gave 2,472 builds to ready + 30 s at home, and five causes:

1. **The upload step.** main.js renders each part of the scene once into a 1 x 1 scissor with every other part
   hidden, the sun and sky lights among them, so WebGL uploads buffers a task at a time. On WebGPU it uploads nothing
   ahead, and the hidden lights change every render object's key (the lights node is in it): every material was built
   again without lights (the upload's 11 s), and a third time with them in the first frame (the 15.7 s task). The
   entry passes that render over (`r.render`: the world's scene, the screen, a scissor of 1 x 1).
2. **Instanced meshes keyed by uuid.** `RenderObject.getMaterialCacheKey` adds the mesh's uuid for an InstancedMesh,
   since three's instancing binds the mesh's own buffer in the graph. The ported trees bind theirs by hand
   (`instanceColumns`), so each of 107 chunks' trunks, crowns and casters had its own build. Now the columns come by
   name (`gpuInst0-3`, attributes set on the geometry over the same buffer: `gpu/vegetation.js namedInst`), and on a
   material marked `userData.gpuNamedInst` whose mesh's geometry carries its own, the entry leaves the uuid out
   (`gpu/game.js`, a wrap of the render object's prototype). A geometry drawn with two meshes' matrices keeps the
   first's, and the second keeps its uuid.
3. **Async builds not shared while in flight.** `compileAsync` caches a node state only when its build ends, so every
   render object with the same key met meanwhile built it again (the 107 casters with one key: 107 builds). The entry
   makes a render object whose key is being built wait for that build (`ND.getForRender`).
4. **One graph per species.** A node's cache key is its id, so materials share a build only when they share node
   objects: the 55 species at home built 55 trunks, 55 casters and some 150 card crowns. The near trunk, the near
   casters and the cards (near, mid, close, every light and the squirrel's cut) are now built once per kind
   (`sharedOf`), their species' values read per draw from the drawn material's `userData.gpuSrc` (object-group
   uniforms and textures set by `onObjectUpdate`: `pu`, `pt`). The rest (rocks, sprites, animals) are not shared yet.
5. **What three does not compile.** compileAsync builds only what is shown and in the camera's frustum; the rest
   (hidden tiers, the close crowns) built synchronously in its first frame. Compiling it with the load made the load
   16 s longer, so the entry compiles during the load only what is shown and in view (as main.js asks), queues the
   rest and compiles it whole after ready, an object at a time; and a draw after ready whose graph is not built (or
   whose pipeline is new) is passed over in that frame and built in the background, one build at a time, the pipeline
   made by `createRenderPipelineAsync` (as three's `getForRenderDeferred` does). Never the ground, the sky or the water,
   and only in the world's scene and its shadow passes. `?nodefer=1` restores three's way for the measure.

Also: `animalKind` keeps its answer per material (its RegExp tests on the compiled text were 1.1 s of a load).

**Figures** (`CDP_PORT=9388`, my server on 8795, `cd scratch/webgpu-port/load; node loadtime.mjs
"http://127.0.0.1:8795/<page>?skip=1&tile=<tile>&as=hawk" <out> 30`; ready = the `we:ready` mark, ms):

| | Game (WebGL) | Entry before | Entry after |
|---|---|---|---|
| home ready | 15,889 (the orchestrator's: 21,656) | 54,729 (orchestrator: 63-90 s) | **23,234** (1.46x) |
| home, longest task after ready | 409 | 19-20 s | **739** (the first frame) |
| home, compile step (`compile` to `textures`) | 261 | 20.6 s | 6.3 s |
| Lamar ready | 10,971 | not measured before | **20,059** (1.83x) |
| Lamar, longest task after ready | 413 | | 589 |

Steps on the way, home: the upload's render passed over 54.7 s to 37.9 s; out-of-view compiles after ready 37.7 s (but a
2.3 s task after it); uuid out of the key 33.7 s; builds shared in flight 28.1 s (a 1 s frame left); deferred draws and
async pipelines 28.1 s with no task over 636 ms; the shared trunk and casters 25.7 s; the shared cards 23.2 s. Node
states built to ready + 30 s: 2,472 misses before, 863 builds after.

**Lamar's 1.83x.** The CPU profile (`node prof.mjs ... profL.json 5; python3 profread.py profL.json gpu.port:compile`)
puts 3.5 s of the 5.1 s between the port and the compile step in `animalModels.js eatReach` (its `solve` and `turn`),
the client's own work on each animal model as it loads. The game runs the same work after its ready (a CPU profile of
the game at Lamar: 2.9 s of `eatReach` between 11.7 s and 16 s, after ready at 11.7 s); the entry's port waits for
two pipelines (the micro patch's bakes) while the models arrive, so it pays it before. Without it Lamar would be near
16.5 s (1.5x). Not changed: the work is the client's, and its order is main.js's.

**The black stretch (item B).** The black after ready is the game's own: `html.arriving` and `#enterFade` hold black
over an entry until "a few frames have been drawn with nothing left compiling" (main.js `stepEntry`). A screencast of
every presented frame (`node cast.mjs <url> <out> 5`) at home: the game black from ready to +2.10 s, the picture at
+2.35 s; the entry black to +1.84 s, the picture at +2.35 s. Before the fix the first frame was the 15.7 s build task,
so the black stood through it. The first frame itself is still a 600-740 ms task on the entry (the post pass and the
rest of the screen's first draw; the game's is 210-310 ms).

**Checked against the game** after all of it (`OUT=<scratch>/cmpC ./game.sh compare home_start lamar_start home_eye
lamar_eye`, 0 device errors at every pose): 0.049, 0.037, 1.631, 1.898 (runs A and B before: 0.051/0.051,
0.037/0.037, 1.669/1.957, 1.923/1.898).

**Not done.** The rocks, the sprites (44 builds), the animals' casters and 28 `MeshPhongMaterial`s (what those are not
looked at) still build per material. The deferral makes a newly shown thing appear a few frames late; how late, in
play, is not measured. The jay and hawk flights (item D) follow.

## The entry page: the spirit's view, the flights and the note in play (2026-12-20)

**The black species picture (item C) is the asset.** The near bar's pictures are `<img>` elements (nearBar.js,
stills.js), the same file and the same CSS on both pages; nothing of the renderer is in them. The black bird beside the
count in the orchestrator's capture is `client/assets/opening/corvus_corax.webp` itself: a raven still whose wings are
drawn as two dark slabs (and the darkest of the 132 stills, mean brightness 22 under its alpha; the crow's is 13). The
game shows the same picture wherever a raven is near. Moved near the page's animals on the entry, the bar showed the
vole's still, brown, with its count. **For Aaron:** the raven's still looks broken (pipeline/stills.py's output).

**The spirit's view at a held state.** `home_start` (the spirit's view from 150 m) reads 0.049 against the game, its
row means 0.00-0.07: at one state the frame is neither darker nor greener at the horizon; the orchestrator's pair was
two live frames (other hours or weather). Near an animal (`ALT=15 PITCH=-0.25 ./game.sh compare home_souls`, the
spirit 50 m from the first listed animal) the pages read 1.23 (edges of branches; the camera stood inside a crown, the
animal behind it, so the souls and glows were not in the frame: not compared yet).

**The flights (item D)** (`node load/fly.mjs <url> <out> 180 [bird]`: W held, steered every 4 s toward the nearest
listed animal, a screenshot and the build counters every 0.5 s; home):

| | Hawk (`?as=hawk`) | Jay (playAs 5 s after ready) |
|---|---|---|
| ready | 23.2 s | 23.7 s |
| tasks over 500 ms after ready | the first frame, 601 ms | the first frame, 606 ms |
| dark frames (mean under 30) | 1, at ready +0.8 s (the entry's fade) | 1, at ready +0.8 s |
| in a body | never: spirit all 3 minutes | at ready +12.8 s |
| draws deferred / pipelines made async | 383 / 233 | 612 / 383 |
| device errors | 0 | 0 |

Built in play, by material: the rocks' casters and pictures (78 + 40 + 18 + 14 builds as the jay flew), 45 sprites, 28
`MeshPhongMaterial`, the grass bakes; none of it in a frame (all deferred). **`?as=hawk` staying the spirit:** the
page was a mirror of the hub's animals (`__we.animals.mirror` true, 0-6 animals listed, as in every run on my server
today) and no hawk was listed; the game's own log in the orchestrator's run says the same (`playAs: no hawk found`). It
is the animals the page has, not the renderer: in a run where the page held the animals (the first-frames run above)
`?as=hawk` was the hawk by ready +0.65 s (the first sample). Why one tab on my server is a mirror is not traced (memory: another tab on the
tile may be the host).

**The note that stood through play (item 5).** `MeshLambertMaterial: animal path without a node form here` was made 1.2 s
after ready for a mesh with no parent: not in any scene, never drawn (a model's mesh met by the sweep before it was
placed). A note now holds a WeakRef to its object and is dropped once the object is in no scene (`pruneNotes`, every
120 frames; what it dropped in `__weGpuState.prunedNotes`), and a loose animal ported later drops its note by the key it
was made under (the old key was rebuilt from the material, by then the node form's, and never matched).

(The note can still show in the step it was made in, as in `game.sh play`'s `04_start`; it is gone by the next.)

**The device's errors in play (item 4).** None at home, on any compare pose, any load timing or either flight. At Lamar
`game.sh play utm12n_557_4964` counted them after Start: 0 to the ring, then 2-8 at Start, 26-152 in the flight in and
86-454 in the spirit's view, all `[Buffer (unlabeled)] used in submit while destroyed`, and none once in a body. A watch
on `GPUBuffer.destroy` and the passes' `setVertexBuffer` (scratch, not kept) found one buffer: 80 bytes, vertex slot 0,
drawn with the transparents, destroyed by a `BufferGeometry.dispose` through three's attribute disposal: the interleaved
quad three's `Sprite` shares among every sprite. One sprite's geometry disposed destroys it under all the others. On
WebGL the next draw makes the buffer again; three's WebGPU path makes an interleaved attribute's buffer once only
(`Geometries.updateAttribute` keeps it in `attributeCall` for good) and looks at a render object's geometry only on a
full refresh, so the destroyed buffer stays bound to every sprite after (on WebGPU the sprites so drawn are dropped
from the frame by the device: play could hit it wherever main.js disposes a sprite while others draw). Destroying it
later, after the task, with its entry cleared, was tried and was not enough (the other sprites' render objects never
looked again). The entry now keeps an interleaved attribute's buffer when a geometry is disposed, as it keeps the node
attributes (`disposing`): Lamar's play reads 0 at every step. The cost is a few bytes a geometry disposed, kept on the
GPU until the page closes (the trees' instance columns by name are interleaved views too, and are now also kept when
a geometry is disposed; what that holds across a world switch is not measured). The five errors seen while a world builds in the earlier
session are taken to be this and the two draw faults; not proven one by one.

**The sniff and the dig at Lamar (item 3)**, on the entry and on the game (`GP=client/`), the same steps
(`game.sh play utm12n_557_4964`): the same report on both, the sniff's ring drawn and its wave empty (`n 0, prey 0,
reach 160`), the dig not playing (`plays false, pits 0, regions 6, mode ground`: the coyote on the harness's spot has no
dig there, on both). The pictures are not a pair: a live play, with the hour, the weather and the coyote's spot its own
on each (the entry in a grey haze, the game under broken cloud), so they say only that each page drew its frame. A
held compare of the sniff (state.js does not hold the sense's wave) is not done.

**The compare after these** (`./game.sh compare home_start lamar_start home_eye lamar_eye`, twice; 0 device errors),
with the test page (`NOMODS= QS='- flipy=1' ./whole.sh <pose>`, upright, then flipped) beside them:

| Pose | entry, run D | entry, run E | test page | test page flipped |
|---|---|---|---|---|
| home_start | 0.052 | 0.052 | 0.051 | 0.013 |
| lamar_start | 0.086 | 0.086 | 0.040 | 0.007 |
| home_eye | 1.377 | 2.188 | 1.627 | 0.095 |
| lamar_eye | 1.821 | 1.851 | 4.724 | 1.384 |

`lamar_start` read 0.037 on the entry at the load-time commit; the same commit's `game.js` put back reads 0.086 now
(and f4f8053's 0.084), so the rise is in the held state of this run (tree crowns' edges from above), not in the entry's
code since. `home_eye` moves by 0.8 between two runs of the same code (the live herd near the camera).

### The orchestrator's check of the entry page's faults and load (2026-12-21, at the merge)

What started it: Aaron played the entry page in his own Chrome on 2026-12-20 and reported that loading and compiling
took about five times the game's, that the screen stayed black after Start and went black again on embodying a bird
and "when there are too many models on the screen" (each time it recovered), and that in spirit mode he could not see
the spirit animals. Measured before the fix on main c027942 (home, `?skip=1&as=hawk`, my headless Chrome, the
`we:<phase>` marks): the game ready at 21.7 s, the entry page at 63-90 s over three runs, then one black frame held
through a single main-thread task of 19-20 s. A CPU profile put it in three's node builder (JavaScript, not the GPU's
compile), the same graphs built in the compile step (14 s), again in the upload step (11 s) and a third time inside
the first frame (16 s). Those numbers and the profile went to the lane (`scratch/webgpu-port/load/before/`).

After the merge, mine (506 tests pass; the four changed modules and the load tools syntax-checked):

- **Load, home, `?skip=1&as=scrubjay`, twice each, alternating:** the game ready at 16.9 and 15.5 s, the entry page
  at 23.1 and 23.4 s (1.4-1.5x). Longest task after ready on the entry page 0.59 and 0.62 s (the game's 0.41). The
  first screenshot, 1.2 s after ready, is the drawn world (mean 162 of 255; it was 1.8 and stayed so for 20 s). The
  jay embodied about 7 s after ready. No device error, no note left standing.
- **Lamar played** (`VIEWER_OK=1 ./game.sh play utm12n_557_4964`): all 13 steps drew, 0 device errors at every step
  (the lane counted up to 454 a step before its sprite-quad fix), no note. The sniff's wave empty and the dig not
  played, as the lane found the game does there too; I did not run the game's side.
- **Compared with the game, one held state each** (`./game.sh compare`): home_start 0.100, lamar_start 0.083,
  home_eye 1.95, lamar_eye 1.84, every first draw a real frame, 0 device errors, nothing left on a GLSL material.
  Lamar at eye level therefore has a figure (it was a black frame). home_start read 0.052 for the lane and 0.051 for
  me a day earlier; this run's held frame has a dozen souls and their pictures low in the view (the page held the
  herd this time), and the difference image shows only thin edges, no missing object.
- **The spirit animals.** The black shapes in my first capture are the raven's own still
  (`client/assets/opening/corvus_corax.webp`: dark, its wings two slabs), the same file on both pages, as the lane
  found: not a renderer fault. What Aaron most likely saw is mine: the app's browser pane still had the entry page
  open on home from my check the evening before (`__we.animals.mirror` false, 543 animals), hidden, so it drew no
  frames, and it was the host of that tile's shared animals. Every other page on the tile, his included, mirrored a
  host that was not running. I moved that tab off the game. With it gone, the spirit's view from 14 m by an animal
  shows the same picture and count on both pages, and the held home_start frame shows the souls and their pictures on
  both. I could not check his own tab. The lane's `?as=hawk` staying a spirit has the same cause.
- **The test page after the shared `vegetation.js` change** (`NOMODS= ./whole.sh home_start lamar_start`): home 0.100
  on WebGPU and 0.003 on the fallback, Lamar 0.040 and 0.001. Home's 0.100 is the entry page's own figure in the same
  hour, so it is this run's held state and not the change.
- **Not reproduced, not checked:** a black frame in play after the start (110 s as a perched jay before the fix: none;
  the lane's two 3-minute flights after it: one dark frame each, the entry fade). A draw whose graph is new is now
  passed over for the frames its build takes, so a body or a level of detail can appear a few frames late: not
  measured how late. A displayed
  window, a second player, a ring-picked body started as that body, a season change, Exit to a second place.

The fix reaches into three's private members (`_objects`, `_bindings`, `_attributes`, `_nodes`, `_pipelines`,
`_renderObjectDirect`) from `gpu/game.js` alone: it holds for r186.1 and must be read again at any three upgrade.

## The checking mode: the page drawn upside down (2026-12-20)

`?flipy=1` is now the page's checking mode (the decision of 2026-12-20: the upright page stays the default). Under it
the WebGPU backend rasterises the canvas pass upside down as ANGLE does, and every module draws what it draws upright,
seen flipped, so that WebGPU's frame reads against the game's to hundredths and real differences stop hiding under the
ground's float32 noise. The WebGL2 fallback never takes the flip.

**One sign, from one place.** `gpu/flipy.js` exports `FLIPY` (1 upright, -1 flipped), set once by `flipMainPass` on the
WebGPU backend, after `renderer.init()` and before any material is built. Modules do not multiply by it (a multiply
by a uniform or a constant 1 would put a term into the upright WGSL); each term that reads the screen's y goes through a
helper that builds the module's very node when `FLIPY` is 1 and its mirror when it is -1:

| Helper | Upright (unchanged) | Flipped | Used by |
|---|---|---|---|
| `dFdy(x)` | TSL's `dFdy(x)` | its negation | every `dFdy` of `vegetation.js`, `treegen.js`, `leaves.js`, `impostors.js`, `grassCards.js`, `grassSheets.js`, `shrubfield.js`, `rocks.js`, `litter.js`, `terrain.js` (and, by the patch below, `animals.js`, `animalParts.js`) |
| `glFragY()` | `screenSize.y - screenCoordinate.y` | `screenCoordinate.y` | the trees' dither (`ditherN`: the trees, the leaf level, the impostors, grass's cards and sheets, the shrub field, rocks, forbs, emergents), the squirrel's cut (`cutTerm.js`) |
| `clipOffset(k)` | `k` | `(k.x, -k.y)` | a point's quad offset in clip space: the spirit's mist, the smell wisps and sight's marks (`scent.js` `quadCorner`) |
| `clipDirect(p)` | `p` | `p * (1, -1, 1, 1)` | a clip position written without the camera's projection: the spirit's post quad, the x-ray's fade (`dig.js`) |

Every `dFdy` is wrapped, also where the sign cancels (the rocks' bump, the needles' cotangent frame: there the
negation changes no bit) or does not matter (the lengths and gradients of the grass and shrub lookups), so the rule
is one rule. Not changed, because the flip leaves them right: `frontFacing` and `side` (`flipMainPass` reverses the
canvas pipelines' front face, so both mean what they mean upright), the spirit's `viewportTexture(screenUV)` (the copy
and its lookup are both in the framebuffer's rows), the weather's streaks (their segment and quad are built in one clip
frame), the sky and the veil, and every render target (cascades, bakes, `micro.js`'s relief: drawn upright, read by
texel). The fault the first figures showed was mostly culling: a quad offset or a full-screen quad written outside the
projection kept its winding while the front face was reversed, so the spirit's post pass, the x-ray's fade and the
point quads were culled under the flip; the trees' dither and the flat normals (leaf level, litter, the animals'
FLAT_SHADED) took the other sign.

**The table.** WebGPU against the game, the module's change over its pixels (`whole.py`'s `change.mad`, the whole frame
for the frame rows); "before" is main at d16b65a under `?flipy=1`, "after" this change, from one held dump per pose
(`REUSE=1`: the game held once, the page loaded under each query); "fallback" is `gl=1` before and `flipy=1&gl=1` after,
equal in every row.

| Module | Pose | Upright | Flipped before | Flipped after | Fallback |
|---|---|---|---|---|---|
| whole frame | home_start, 20 Dec | 0.052 | 5.15 | **0.013** | 0.002 |
| spirit (post pass, veil, glows) | home_start | 0.01 | 5.14 | **0.002** | 0.000 |
| trees (dither) | home_start | 0.28 | 0.87 | **0.06** | 0.01 |
| shrubs | home_start | 0.48 | 0.99 | **0.11** | 0.01 |
| whole frame | lamar_start, 20 Dec | 0.085 | 7.23 | **0.010** | 0.001 |
| spirit | lamar_start | 0.01 | 7.06 | **0.002** | 0.000 |
| trees | lamar_start | 1.53 | 3.42 | **0.15** | 0.00 |
| shrubs | lamar_start | 4.90 | 40.5 | **0.08** | 0.00 |
| rocks | lamar_start | 3.06 | 7.19 | **0.59** | 0.43 |
| water | lamar_start | 0.16 | 5.58 | **0.07** | 0.00 |
| whole frame | home_eye, July, leaf level on | 3.03 | 6.27 | **0.48** | 0.31 |
| trees (near, mid, close cards) | home_eye | 3.25 (74 %) | 8.19 | **0.57** | 0.39 |
| leaf level | home_eye | 4.83 (25 %) | 18.7 | **1.11** | 1.06 |
| shrubs | home_eye | 4.42 (3.4 %) | 9.93 | **0.48** | 0.44 |
| grass | home_eye | 10.5 (7 %) | 9.05 | 2.18 | 0.69 |
| forbs | home_eye | 4.98 (20 %) | 3.99 | **0.52** | 0.18 |
| animals (patch applied) | home_eye | 11.6 (few px) | 8.43 | **0.38** | 0.03 |
| whole frame | lamar_eye, July, leaf level on | 3.98 | 1.26 | **0.90** | 0.37 |
| shrubs | lamar_eye | 6.74 (41 %) | 2.49 | **1.65** | 1.89 |
| grass | lamar_eye | 9.54 (37 %) | 3.16 | 2.26 | 1.07 |
| forbs | lamar_eye | 8.27 (5.7 %) | 2.25 | 1.93 | 0.92 |
| trees | lamar_eye | 1.29 | 0.38 | **0.23** | 0.02 |
| rocks | lamar_eye | 1.93 | 0.59 | **0.41** | 0.22 |
| water | lamar_eye | 3.68 (0.1 %) | 1.67 | 1.24 | 0.04 |
| animals (patch applied) | lamar_eye | 5.96 (0.1 %) | 8.69 | 1.14 | 0.04 |
| weather | lamar_eye | 1.69 | 0.78 | 0.71 | 0.20 |
| smell wisps (`senses.sh scent`) | home, eye at (4704, -5192) | 3.49 (frame 3.13) | 116.7 (not drawn) | **0.17** (frame 0.027) | 0.17 (frame 0.022) |
| sight's marks and spikes | the same | 0.19 | 20.8 (half drawn) | **0.07** | 0.07 |
| the dig with the x-ray (`games.sh dig`, `OPT='{xray:true}'`) | Lamar, eye at (5221, -4839) | 0.60 (whole frame) | 41.5 (the fade culled) | **0.017** | 0.003 |
| the squirrel's cut (`treelife.sh cut`, a black oak, July) | home | 0.63 (frame 0.35) | not run | **0.025** (frame 0.074) | 0.000 |
| the player's body, coyote (`player.sh home_coyote`, patch applied) | home | 1.00 | not run | **0.34** | 0.20 |
| the player's body, ground squirrel (`player.sh home_rodent`) | home | 2.42 | 37.5 without the patch | **0.95** with it | 0.85 |

The emergents, litter, fruit and the leaf level draw nothing at lamar_eye (their rows there are the moving pixel
below), the rocks, water, litter, fruit, emergents and weather nothing at home_eye; grass nothing from the air.

Command lines (`CDP_PORT=9392 PORT=8798`, `OUT` the lane's scratch folder; "before" with `git checkout d16b65a --
client/src/gpu`, "after" on this branch with the animals' patch applied):

    QS='- gl=1 flipy=1' PTAG=_pre ./whole.sh home_start lamar_start
    GLQ='&date=2026-07-15' LEAVES=1 QS='- gl=1 flipy=1' PTAG=_pre ./whole.sh home_eye lamar_eye
    REUSE=1 QS='flipy=1 - flipy=1&gl=1' PTAG=_post ./whole.sh home_start lamar_start
    GLQ='&date=2026-07-15' LEAVES=1 REUSE=1 QS='flipy=1 - flipy=1&gl=1' PTAG=_post ./whole.sh home_eye lamar_eye
    XQ='flipy=1' ./senses.sh scent home_eye; XQ='flipy=1' ./senses.sh sight home_eye; OPT='{xray:true}' XQ='flipy=1' ./games.sh dig lamar_eye
    (before: REUSE=1 XQ='flipy=1&pre=1' with the same three)
    SP='quercus_(douglasii|lobata|kelloggii)' GLQ='&date=2026-07-15' XQ='flipy=1' ./treelife.sh cut home
    XQ='flipy=1' ./player.sh home_coyote home_rodent
    (the animals without the patch: GLQ='&date=2026-07-15' LEAVES=1 REUSE=1 QS='flipy=1' PTAG=_nopatch MODS=animals ./whole.sh lamar_eye home_eye)

**The upright page is unchanged.** (1) Frames: from one dump, the upright page before and after is the same frame to
the bit at home_eye and lamar_start; at home_start 21 pixels (max 3) and lamar_eye 6 pixels (max 2) differ, the one
moving thing that differs between any two WebGPU captures of a held frame ("The whole page in one frame"); the
fallback before and after (`gl=1` against `flipy=1&gl=1`) the same to the bit at three poses, 59 pixels at lamar_eye
(the same moving thing). (2) Shaders: `shaderhash.sh` hashes the WGSL of one object of every material on the whole page
(646 materials under 390 names at home_start, with the spirit, a dump applied so the lazily built ones exist; a uniform
buffer's name carries a node id that counts the nodes made before it, so `NodeBuffer_<id>` is normalised). Main's page
and this branch's upright page give the same hash over all 646, 2463156450, on one load each: the ground, every
canopy, the grass blades, every animal material among them. Eight materials (grass's body, near, cards and sheets, the
shrub field's two programs, the twig shrubs) hash differently from one load to the next of the same code even
normalised, so a second upright load of this branch differed from main in those eight and in nothing else; their WGSL
text, diffed between main's load and this branch's, differs only in the buffer ids. With `?flipy=1` 318 of the 390
names change, as they should. `treelife.sh cut` prints the canopy hashes of the orchestrator's check unchanged (near
2784414601, close 961362829, twigs 3177527574).

### Findings: what the flip uncovered

With the ground's noise gone, what is left on WebGPU at eye level is its own. None was hunted beyond its figure
(game, WebGPU flipped, their difference: `captures/flipy_home_eye_jul.jpg`, `captures/flipy_lamar_eye_jul.jpg`):

- **Grass: 2.2 levels over its pixels where the fallback has 0.7 (home) and 1.1 (Lamar).** The difference is on the far
  tussocks' cards and on the thin near blades' edges. Candidates: the card atlas, baked on WebGPU into a render target
  (upright: its level 0 differs from the game's on 1.7-2.3 % of texels, "Module 7, part 3"), and alpha to coverage on
  the blades. The fallback's own 0.7-1.1 is the body ring's `sin` hash ("Module 7, part 5").
- **Forbs: 1.9 against 0.9 at Lamar, 0.5 against 0.2 at home.** Alpha-to-coverage edges by the picture.
- **The animals: 1.1 against 0.04 at Lamar** (0.1 % of the frame: the herd's outline and its planar shadows' tone,
  part 3's depth-test reading). 0.4 at home.
- **Water at Lamar: 1.2 against 0.04** over 0.04 % of the frame: module 9's recorded WebGPU ripple class.
- **The trees at home: 0.57 against 0.39, the leaf level 1.11 against 1.06, shrubs level with the fallback**: the
  alpha-to-coverage class that every card module recorded is mostly gone; what is left is near the fallback's own.
- **The start views: 0.010-0.013 against 0.001-0.002.** WebGPU's frame from the air is now within hundredths.

**Not done.** The rest of the senses (`sniff`, `forage`, `quarry`, `carrion`) and the games' overlays (`acorns`,
`roads`, `first`, `highlights`, `carcass`) were not run under the flip: their quads are `scent.js`'s `quadCorner`, the
dig's `spotQuad` (view space, right as it is) and view-space billboards, which need nothing. `closelife` and `dens`
(`treeLife.js` on `lambert.js`, a wire list) were not run; neither reads the screen's y. The micro patch was off
throughout (`micro.js` and `treeLife.js` belong to another lane; `micro.js`'s bakes are render targets read by texel,
so they need nothing under the flip, and the patch's fragment is `terrain.js`'s, already done). The start page
(`webgpu-title.html`: `bodyRing.js`'s flat normal) does not take `?flipy`. A material drawn both to the canvas and to
a render target would take the flipped sign in both; none is on the page. No frame times.

**The animals' files** (another lane's) take the same edit as a patch, `scratch/webgpu-port/flipy-animals.patch`
(`animals.js` and `animalParts.js` import `dFdy` from `gpu/flipy.js`), to apply after that lane merges; its figures
are in its header and the table above. Without it under the flip the flat-shaded bodies are lit from behind (the
ground squirrel's body 37.5 levels off).

### The orchestrator's check of the checking mode (2026-12-20, at the merge)

Staged on main after the animals' residues (6104f04): one block in `docs/decisions.md`, both sides kept; no file under
`client/` outside `client/src/gpu/`. `scratch/webgpu-port/flipy-animals.patch` applied at the merge as the lane left it
(`git apply`, clean on the merged `animals.js` and `animalParts.js`): the animals' flat-shaded normal now takes `dFdy`
from `gpu/flipy.js`, so the checking mode covers every module. Every changed module passes the syntax check; the 506
unit tests pass. My own Chrome, two lanes running.

**The upright page is unchanged, shown my own way:** `shaderhash.sh` on the staged merge with the patch, then with the
17 changed `gpu/` files swapped for the previous commit's (put back after): 646 materials, 390 names, the same hash
(2996343399), no name differing. A first load of the staged code gave another hash in eight grass and shrub field
programs and nothing else: the load-to-load buffer ids the lane described.

**Frames** (`QS='- flipy=1 gl=1' NOMODS= ./whole.sh`; the whole frame against the game):

| Pose | WebGPU upright | WebGPU `flipy=1` | Fallback |
|---|---|---|---|
| home_start, December | 0.051 | **0.013** | 0.002 |
| lamar_start, December | 0.085 | **0.010** | 0.001 |
| home, eye level at (4650, -5250), yaw 1.0, July (mine) | 8.17, 32 % over 8 | **0.33**, 1.2 % over 8 | 0.18 |
| Lamar, eye level by the bison at (2420, -7790), July (mine) | 2.47 | **0.59** | 0.15 |

The home pose is the one that read 8.2 at the whole page's merge; what is left under the flip there is grass blades and
a few twigs (`captures/flipy_home_eye_mine_orchestrator.jpg`), the lane's first finding, seen at a pose it did not run.

**The animals' patch** (`MODS=animals` at my Lamar pose, the herd 12 m off, the animals' change over its own pixels):
7.9 upright, **1.02** under the flip, 0.05 on the fallback. The player's ground squirrel (`XQ='flipy=1' ./player.sh
home_rodent`, over the body): 2.43 upright, **1.16** under the flip, 1.05 on the fallback. A first try with `REUSE=1`
captured nothing for the module and did not count.

**Three overlays the lane had not run under the flip** (`XQ='flipy=1'`; record `same` on all three loads; the module's
change over its pixels, upright / flipped / fallback): the sniff wave at `home_eye` 0.033 / **0.003** / 0.000; carrion
at `home_eye` 1.8 / **0.19** / 0.66; the highlights by the deer at (5736, -6156) 0.78 / **0.42** / 0.33. Not run by
either of us under the flip: `forage`, `quarry`, `acorns`, `roads`, `first`, `carcass`, `closelife`, `dens`, the micro
patch, the start page.

**What the mode is for now.** The eye-level figures on WebGPU are read under `?flipy=1` from here on; the upright page
is what ships. The lane's findings stand as the list of real WebGPU-only differences that the ground's noise hid: the
grass (2.2 against the fallback's 0.7 to 1.1), the forbs at Lamar, the animals' outline (1.0 against 0.05 at my pose),
the water at Lamar. None hunted.


## Three differences on the fallback, traced (2026-12-20)

The three modules the orchestrator found inexact on the WebGL2 fallback (`?gl=1`), where every other module matches the
game. Each had a cause in the port or the harness; none in the WebGL client, whose files are untouched. Own lane: server
8797, Chrome 9391, two other lanes drawing; no frame times.

### 1. The micro patch at home: two causes, the patch's material nodes and the relief bake's rounding

**The causes.** (a) The patch's material nodes (`MicroPatch.node`: the four amplitudes and the fall line on a 1 m
lattice) take the duff under the near crowns as litter (`tile.closeDuff`), and `tile.closeDuff` exists only once
`Litter.update` has run `buildCrowns`, which it does only while the litter shows (a body under scale 0.6). The game at a
coyote's or raven's eye has never shown its litter, so its patch has no duff; the page's own `Litter` (`?litter=1`,
drawn at scale 0.39 from the first frame) built crowns, so the page's rebuild of the patch in `applyState` put duff into
the nodes under the oaks: 484 of the nodes at the orchestrator's home pose, up to 4.2 cm of amplitude. Whether the page's
crowns existed when `applyState` built the patch depended on how many frames it had run: the two runs' 3.76 and 5.3.
And `MicroPatch.run` copies a node from the patch before wherever it covers the same world node, so a game's nodes in
general carry the inputs of whichever patch first made them: no fresh build can be relied on to reproduce them. (b) Once
the nodes matched, a second, smaller difference showed at a pose of mine: the page's relief bake (`gpu/micro.js`) differed
from the game's in the last bits of 5,897 of 9,409 texels (max 4.3e-7 m), enough to flip a vertex's raised height by one
float32 step (3e-5 m at 470 m) in a few triangles, which the ground's footprint terms turn into speckle over just those
triangles (a sharp-edged parallelogram near the bottom of the frame). The TSL wrote two products in another order than
`MICRO_GLSL`: `M.x * pl.x + M.y * pl.y` for `dot(M.xy, pl)`, and `r0 * r0 * 0.52` for `0.52 * r0 * r0` (and `r1`'s).

**Evidence.** The patch's nodes read back from the game and compared with the page's own build of the same patch
(`__wg.microCheck`): at (5125, -5040) 484 nodes differ, max 0.0418; base heights, normals, origin and node count the
same. On the game, a fresh `run` of its patch with and without `tile.closeDuff` both equal its nodes, and
`tile.closeDuff` is undefined after `prep` (its litter never updated). Lamar's pose has no oaks within reach: nodes
`same`, 0.000 before and after. The bakes read back from both renderers (the page's rows bottom-up, as three stores a
render target on GL): relief texels differing 5,897 -> 1,554 after the reorder, max 4.3e-7 -> 1.5e-8 m.

**The change.** `state.js` dumps the patch's nodes (`microNodes`: the node array and sums of the base heights and
normals); `gpu/main.js` `applyState` builds the patch as before, records its own nodes against the game's
(`__wg.microCheck`, printed by `whole.sh` with `MICRO=1`) and draws the game's. `gpu/micro.js` writes the two products
in the GLSL's order (`dot`; `0.52 * r0 * r0`). Three more reorders tried (the smoothsteps' `3 - 2f`) changed no bit and
were left out. The remaining 1,554 last-bit texels (1.5e-8 m) move nothing at the poses below.

| Pose (July, every module hidden, the patch on) | Fallback before | Fallback after | WebGPU after (for the record) |
|---|---|---|---|
| home (5125, -5040), yaw 0.7 (the orchestrator's) | 5.30, 24 % over 8, max 134 (nodes the page's own) | **0.000**, max 1 | 0.683 |
| home (4650, -5250), yaw 1.0 (mine; nodes `same` there) | 0.153, 0.37 % over 8, max 93 | **0.061** (the pose without the patch: 0.051) | 7.79 |
| home (4704, -5192), yaw 0 (mine) | | 0.029, max 76 | 7.08 |
| Lamar (5221, -4839), yaw 1.2 | 0.000 | **0.000**, max 2 | 1.06 |
| `home_start`, every module, December | 0.001 | **0.001** | 0.051 |

The "before" at home is the same game frame with the page given the state without the nodes (a fresh page); at (4650,
-5250) it is the run before the bake's reorder. The 0.051-0.061 left at (4650, -5250) is that pose's own difference with
the patch off as well (single pixels, not the patch). WebGPU's figures carry the eye-level ground's raster difference
(traced below). Command lines (from `scratch/webgpu-port`, `PORT=8797 CDP_PORT=9391`, the lane's `OUT`):

    MICRO=1 GLQ='&date=2026-07-15' TAG=mic NOMODS= HIDE='trees,shrubs,grass,rocks,water,animals,forbs,emergents,litter,fruit,weather' P_h1="utm10n_680_4280 eye 5125 -5040 0.7 w_o_h1" ./whole.sh h1
    (the same with P_h2="utm10n_680_4280 eye 4650 -5250 1.0 w_o_h2", P_h3="utm10n_680_4280 eye 4704 -5192 0 w_o_h3", P_l1="utm12n_557_4964 eye 5221 -4839 1.2 w_o_l1")
    NOMODS= ./whole.sh home_start

**For the game, not the port (Aaron's call):** the micro relief's duff depends on whether the litter has shown since the
near set last changed. A small body (under 0.6) gets duff hummocks under the oaks; a larger body that never played small
does not, and one that played small keeps the crowns of when it last did (litter's `update` returns before
`buildCrowns` while hidden), until the patch's nodes are made again elsewhere.

### 2. The close life's rims: the instance's product cut to xyz before the model-view

**The cause.** The game's `project_vertex` for an instanced mesh multiplies `instanceMatrix * vec4(transformed, 1.0)` and
hands that whole vec4 on to `modelViewMatrix *` and `projectionMatrix *`; three's node instancing (r186.1 `instance()`)
keeps only its `.xyz` as `positionLocal` and the model-view product rebuilds `vec4(xyz, 1.0)`, so the shader compiler
folds the clip position in another order. The holes sit 4.6 km out (a float32 step of 0.5 mm) and their 2 cm decals are
seen from a metre, so a last-bit change in the clip position moves each decal's sharp edges by a fraction of a pixel:
the ring at each rim.

**Evidence.** The GL state at the draw is the same in both renderers (polygon offset -1 / -4, `LEQUAL`, depth write on,
blend and alpha-to-coverage off, back faces culled, 4 samples, 24-bit depth), and r186.1's `setPolygonOffset` calls
`gl.polygonOffset` as `WebGLRenderer` does. Not depth ties: units of -400 on both sides moved nothing. Not the draw order
(the page drew butts, galls, holes; the game, by material id, holes, butts, galls): giving the page the game's order moved
nothing. With everything else hidden and the holes alone over black, the frames still differed (0.069 over the frame,
max 181), all at the decals' edges. Written into the colour as the low bits of a float, the view position
(`modelViewMatrix * instanceMatrix * p`) was bit-identical in the two renderers and `gl_Position` was not (1.4 % of the
frame). A uniform 1 in place of the rebuilt w, and the CPU's model-view, each gave a frame bit-identical to before; the
instance's product kept whole as a vec4 took the holes alone to 0.000 (max 1). Built with the camera's view matrix in
float32 instead of the CPU's model-view, it was 0.085 again: both halves are needed.

**The change.** `gpu/treeLife.js` `portCloseLife`: each of the three materials' `vertexNode` is `cameraProjectionMatrix *
(highpModelViewMatrix * (instanceMatrix * vec4(positionGeometry, 1.0)))`, the instance's columns read from the mesh's own
attribute (`gpu/vegetation.js` `instanceColumns`, kept current each frame by `syncInstances`); three's instancing still
runs for the normal and the world position the lighting reads. `CloseLife.ensure` replaces a mesh's instance attribute
when its capacity grows, so the page's CloseLife has `ensure` wrapped to give that mesh a material built anew (the client's
class is untouched).

| Pose (`treelife.sh closelife`, `LOOK=0.9`, records `same`) | Fallback before: over the game's changed pixels | after | WebGPU before / after (for the record) |
|---|---|---|---|
| home (4650, -5250), yaw 0 (the orchestrator's) | 4.98, 18 % over 8, max 182 | **0.006**, 0.01 % over 8 | 5.56 / 2.35 |
| home (`treelife.sh closelife home`, mine) | 2.91, 18 % over 8 | **0.000**, 0 % | 3.23 / 1.01 |

The "before" at the orchestrator's pose is with differences 1 and 3 already fixed (it was 4.7 in the orchestrator's run).
WebGPU's figures carry the eye-level ground's raster difference behind the decals. Command lines
(`PORT=8797 CDP_PORT=9391`, the lane's `OUT`; "before" with `HEAD`'s `treeLife.js` swapped in):

    LOOK=0.9 SUF=_look P_a="utm10n_680_4280 4650 -5250 0 o_tl_a" ./treelife.sh closelife a
    LOOK=0.9 SUF=_look ./treelife.sh closelife home

### 3. The dens' wire: the model-view matrix multiplied on the GPU

**The cause.** A node material's clip position is `cameraProjectionMatrix * (modelViewMatrix * position)` with
r186.1's default `modelViewMatrix` = `cameraViewMatrix * modelWorldMatrix` multiplied in the shader in float32
(`mediumpModelViewMatrix`), where `WebGLRenderer` uploads `object.modelViewMatrix` multiplied on the CPU in double. A
den's meshes sit at their world position (`Dens.grid`: `mesh.position.set(S.x, S.yC, S.z)`, 2-5 km from the origin),
so the view's and the model's translations cancel in the product and its last bits go, and the one-pixel lines land a
pixel aside here and there.

**Evidence.** The edge list is not it: r186.1's `getWireframeIndex` (WebGPU backend) and `WebGLRenderer`'s wireframe
attribute both push `a, b, b, c, c, a` per triangle, Uint16 under 65,535 vertices; blending, depth test and write are
copied (both off), and the fill and wire are drawn in the same order (render order 8, the transparent queue). The fix
alone takes the difference to nothing (below).

**The change.** `gpu/treeLife.js` `denMaterial`: `vertexNode = cameraProjectionMatrix * (highpModelViewMatrix *
position)`, the CPU's model-view as the game's (three's `highpModelViewMatrix`, as `bodyRing.js`, `mapGlobe.js` and
`title.js` already use). The game's `MeshBasicMaterial` has no morph or skin here, so `positionGeometry` is its
`transformed`.

| Pose (`treelife.sh dens`, the underground view, records `same`) | Fallback before: over its pixels (own.py) | after | WebGPU before / after |
|---|---|---|---|
| Lamar (2420, -7790), yaw 0.5 (the orchestrator's) | 3.87, 18 % over 8 | **0.000**, 0 % (max 1 over the change) | 7.97 / 7.31 |
| home dig pose (4704, -5192), yaw 0 (`treelife.sh dens home`) | 2.64, 8.7 % over 8 | **0.007**, 0 % (max 4) | 8.90 / 9.39 |

WebGPU's figures carry the dig's own glow residue and the eye-level ground's raster difference under the wire. Command
lines (`PORT=8797 CDP_PORT=9391`, the lane's `OUT`; "before" with `HEAD`'s `treeLife.js` swapped in):

    P_c="utm12n_557_4964 2420 -7790 0.5 o_tl_c" ./treelife.sh dens c
    ./treelife.sh dens home

### The orchestrator's check of the three fallback differences (2026-12-20, at the merge)

Staged on main after the checking mode (b70450d): `gpu/main.js` and `whole.sh` merged without overlap, the two
documents one block each, both sides kept. No file under `client/` outside `client/src/gpu/`; the changed modules and
`state.js` pass the syntax check; the 506 unit tests pass. My own Chrome, no lane drawing. Every figure with the
checking mode beside it, which the lane did not have.

**1. The micro patch** (bare ground, patch on, July; `MICRO=1 ... QS='- flipy=1 gl=1' ./whole.sh`; the whole frame):

| Pose | Node record | WebGPU upright | WebGPU `flipy=1` | Fallback |
|---|---|---|---|---|
| home (5125, -5040), yaw 0.7: 3.76 and 5.3 on the fallback at the ground's merge | 484 differ, max 0.042 | 0.68 | 0.043 | **0.000**, and 0.000 on a second run |
| home (4690, -5200), yaw 2.6 (new) | same | 4.2 | 0.125 | 0.027 |
| home (5736, -6156), yaw 0.8 (new) | same | 0.45 | 0.095 | 0.000 |
| Lamar (5221, -4839), yaw 1.2 | same | 1.32 | 0.013 | 0.000 |

The two runs that disagreed now agree at zero. **What the fix is, said plainly:** the held frame takes the game's
patch nodes from the dump, and the record (`484 differ`) is the page's own build against them; the page's build is not
wrong, the game's nodes carry its own history (duff under the crowns only if the litter has shown since the near set
changed: the lane's note for Aaron). The patch on WebGPU under the flip is 0.01 to 0.13, the first reading of the
patch on WebGPU that is not the ground's noise.

**2. The close life** (October, `LOOK=0.9`, `XQ='flipy=1' ./treelife.sh closelife`; over the game's own changed pixels;
record `same` on the three loads):

| Pose | Drawn | WebGPU upright | WebGPU `flipy=1` | Fallback |
|---|---|---|---|---|
| the stash tree by (4650, -5250): 4.7 on the fallback at the trees' merge | 3,493 holes, 2,443 acorns, 95 galls | 2.3 | 0.53 | **0.005** |
| by (5736, -6156) (new) | 1,000 holes, 695 acorns | 1.4 | 0.25 | 0.000 |
| by (5125, -5040) (new) | 249 holes, 177 acorns, 68 galls | 1.0 | 0.075 | 0.000 |

(`captures/treelife_closelife_fallback_fixed_orchestrator.jpg`.)

**3. The dens' wire** (`XQ='flipy=1' ./treelife.sh dens`; over the module's pixels; record `same`):

| Pose | WebGPU upright | WebGPU `flipy=1` | Fallback |
|---|---|---|---|
| Lamar (2420, -7790), yaw 0.5: 3.0 on the fallback at the trees' merge | 8.0 | 0.18 | **0.000** |
| Lamar (5221, -4839), yaw 1.2 (new) | 7.9 | 0.28 | 0.000 |

(`captures/treelife_dens_fallback_fixed_orchestrator.jpg`.) A home pose of mine did not count: the game's own prep
gave up on the dig there (`the carve still meshing after 60 s`), nothing was captured.

**Nothing that matched has moved:** `home_start` 0.051 / 0.001, `lamar_start` 0.086 / 0.001.

**Not checked by me:** the close life's `ensure` when its capacity grows in play (the lane's wrap; the entry page is
where it will run), frame times. With this merge no difference of the port on the fallback is left unexplained at the
poses run; what is left is on WebGPU only and read under `?flipy=1`.


## The eye-level ground on WebGPU, traced (2026-12-20)

**The cause.** ANGLE on Metal rasterises every WebGL draw upside down (GL's bottom-up rows in Metal's top-down
framebuffer; its vertex stage ends `gl_Position.y *= flipXY.w`), and Dawn draws upright. The hardware's interpolation of a
varying at a given pixel then rounds differently in the last bit, so the world position the ground's fragment shader
receives (`vPosW`, about 4650 m at home: one float32 step is 0.5 mm) differs by one or two steps in some component on
about three quarters of the ground's pixels, per triangle (the "blocks a few pixels high and tens wide" are the fine mesh's 2 m triangles seen edge on). At
eye level a pixel spans a few millimetres, so `dFdx(vPosW)` and the footprint `foot` it gives move by 10 to 20 %, and the
sward's strokes (`swardPaint`, their fade and antialiasing width are `foot / W`) and at Lamar the gap ground (`gapBlades`,
the 1.5 cm clods' cells and their fade) magnify that to 8 levels. Where neither is painted the frame matches: the
cover-mosaic patches at Lamar are the gap ground's and the sward's extent. Not the detail arrays, not anisotropy, not a
texture, sampler, mip chain or colour space, and not a fault in the port's shader code.

**The same mechanism made the micro patch's difference on the fallback, and that one was the port's fault (fixed).** The
game's `MICRO_VERT` ends `gl_Position = projectionMatrix * viewMatrix * wp` (the two matrices multiplied first); the
chunks' `VERT`, and the port's material for both, `projectionMatrix * (viewMatrix * wp)`. The clip position's last bits
move the interpolated `vPosW` exactly as the flip does. `gpu/terrain.js` `groundMaterial` now builds the patch's clip
position in the game's order (`cameraProjectionMatrix.mul(cameraViewMatrix).mul(wp)`), the chunks' as before.

### What was tried, in order (home, eye level at (4650, -5250), yaw 1.0, July, every module hidden)

The reference frame: `GLQ='&date=2026-07-15' TAG=bare NOMODS= HIDE='trees,shrubs,grass,rocks,water,animals,forbs,emergents,litter,fruit,weather' P_oe1="utm10n_680_4280 eye 4650 -5250 1.0 w_o_home_eye" ./whole.sh oe1`:
WebGPU 8.0 levels from the game's frame, 29 % of pixels over 8; the fallback 0.06. Then the page alone, one dumped state,
WebGPU against its own fallback with the same knock-out on both (a script in the lane's scratchpad: load, apply, set
the uniform, capture; the fallback stayed 0.12 to 0.15 from the game throughout):

| Knock-out (both backends) | WebGPU against the fallback |
|---|---|
| none | 7.99, 29 % over 8 |
| the near-detail arrays off (`detailOn` 0) | 7.87 |
| `?daniso=1` / `?daniso=16` | 7.92 / 7.99 |
| the cascades' strength 0 (`csmStrength`) | 7.99 |
| the sward off (`swardOn` 0) | **0.59** |
| `groundFx` 0 (the sward and the grain) | 0.59 |

The sward carries it. Its intermediates written as colour (`?gdiag=pos|dpx|dir|pp|q0`, each float's low 8 bits, the
output transform skipped; new in `gpu/terrain.js`, a diagnostic): the world position differs on 57 % of the frame
(78 % of the ground's pixels), by 1 step on 28 % of the frame, 2 on 4 %; its screen derivative and everything after it
differ wherever it does. The chunks' and the fine mesh's model matrix is the identity, so the vertex's world position is
exact on both: the difference is made between the vertex and the fragment.

- Arithmetic is not it: `P * (V * wp)` over 4096 points at the eye's camera, in a WGSL compute shader and a GLSL
  fragment shader, is bit-identical (and so is the strokes' lattice coordinate, `dot(p, dir) / W`: both contract it to a
  fused multiply-add and divide by a reciprocal).
- The clip position's last bits are: building it as `(P * V) * wp` on WebGPU (`?gvert=pv`) changes `vPosW`'s bits on
  70 % of the frame.
- The orientation is it: the ground alone drawn upside down on WebGPU (`?gvert=flip`: clip y negated, the capture read
  flipped) gives the fallback's `vPosW` bit for bit except along triangle edges (the multisample resolve) and the
  colour 0.015 levels from the fallback over the ground drawn in both (max 4), against 10.9 upright.
- The smallest case, standalone (one 100 m quad at (4600-4700, -5300..-5150), 400 m up, an eye 1.5 m over it, the
  fragment writing the interpolated position's low bits; no multisampling): WebGPU upright differs from WebGL2 on 98.8 %
  of 160 494 pixels, WebGPU with clip y negated on **0**. WebGL2 into a framebuffer object gives the same bits as into
  the canvas: ANGLE draws every target this way.

### The remedy, and the options

Nothing in the port's code differs, and the page can match only by rasterising as ANGLE does. A prototype is on the
page: `?flipy=1` (`gpu/flipy.js`; one line in `gpu/main.js`): for each render to the canvas the camera's projection has
its y row negated and the canvas pipelines' front face reversed; the canvas is shown with CSS `scaleY(-1)` (the
compositor's own transform: no pass is added) and `toDataURL` returns the picture the right way up. Render targets are
drawn as before. No frame time was taken (two other lanes drew throughout); it adds no draw or pass.

| Frame (July unless stated) | WebGPU upright | WebGPU `flipy=1` | Fallback |
|---|---|---|---|
| home eye (4650, -5250), bare ground | 8.06 | **0.13** | 0.12 |
| Lamar (4054, -4028), bare ground | 1.89 | **0.044** | 0.001 |
| Lamar (2420, -7790), bare, micro patch on, before the order fix | 2.89 | - | 2.86 |
| the same, after the order fix | 2.34 | **0.027** | **0.000** |
| home eye, every module | 7.92 | 2.53 (0.22 without grass; the fallback 0.06) | 0.18 |
| Lamar (4054, -4028), every module | 3.38 | 1.82 | 0.016 |
| home_start, December, every module | 0.051 | **5.12** | 0.001 |
| lamar_start, December, every module | 0.086 | **3.58** | 0.001 |

`flipy` as it stands breaks what reads the screen's y: the start views lose the spirit's veil and glows (5.1 and 3.6),
and at eye level grass's change differs as much as before (11.8 on its pixels, the fallback's 0.9). Those modules were
written for the upright convention: `vegetation.js` `ditherN` (`screenSize.y - screenCoordinate.y` as GL's
`gl_FragCoord.y`; flipped, `screenCoordinate.y` already is), the post pass and glows in `spirit.js`
(`viewportTexture(screenUV)`), the derivative-sign uses (`dFdy` in `leaves.js`, `rocks.js`, `vegetation.js`,
`animalParts.js`, `grassCards.js`, `grassSheets.js`, `shrubfield.js`, `litter.js`, `impostors.js`, `treegen.js`:
flipped, WGSL's `dpdy` points as GL's), `micro.js`'s bakes (render targets: unaffected) and every `frontFacing`. So the
options, none adopted (a convention of the whole page, across the other lanes' files):

1. **Leave the page upright.** The eye-level ground stays about 8 levels from the game's at home and 2-3 at Lamar on
   WebGPU, where the game's own picture is the noisier one (its footprint at eye level is float32 noise of a 4-5 km
   coordinate). Costs nothing.
2. **Flip the main pass on WebGPU** (`flipy` made the default), with every screen-y and derivative-sign convention
   above audited and inverted under it. The bare ground then matches to 0.01-0.13 at both poses and the micro patch to
   0.03; no added pass. A change touching every lane's module; each module's own check to be re-run.
3. **Take the ground's derivatives from a position near the origin, in the game too** (`vPosW - cameraPosition` or
   less the tile's or detail origin, as the micro patch's hunt already proposed): the footprint then no longer carries
   float32 noise on either renderer and the two backends agree whatever the raster order. Changes the game's picture
   (less grain shimmer at eye level): Aaron's call.

The micro patch's fix (order) is adopted: it is the port's own mismatch, it brings the fallback with the patch from
2.86 to 0.000 at Lamar, and costs nothing. The earlier records that put the WebGPU-only eye-level residue down to "the
near-detail arrays' anisotropic sampling" (step 2's 0.51-0.63, "The 1.50 at Lamar's eye explained") are this
mechanism: `?daniso=` from 1 to 16 does not move it, and the flip removes it. The micro patch's "derivatives" question
for Aaron ("The micro patch's difference, hunted") is answered for the port: the cause was the clip position's order.

Command lines (`PORT=8798 CDP_PORT=9392`, the lane's own `OUT`):

    GLQ='&date=2026-07-15' TAG=bare NOMODS= HIDE='trees,shrubs,grass,rocks,water,animals,forbs,emergents,litter,fruit,weather' P_oe1="utm10n_680_4280 eye 4650 -5250 1.0 w_o_home_eye" ./whole.sh oe1
    (the same with P_le1="utm12n_557_4964 eye 4054 -4028 0 w_lamar_eye_bare" ./whole.sh le1)
    MICRO=1 GLQ='&date=2026-07-15' NOMODS= HIDE=<the eleven> P_m="utm12n_557_4964 eye 2420 -7790 0.5 w_lamar_micro" ./whole.sh m   (and WQ=flipy=1)
    WQ=flipy=1 GLQ='&date=2026-07-15' NOMODS= P_oe1=... P_le1="utm12n_557_4964 eye 4054 -4028 0 w_lamar_eye" ./whole.sh oe1 le1
    WQ=flipy=1 NOMODS= ./whole.sh home_start lamar_start

No file of the WebGL client changed. Not checked: the flip with the other modules' conventions reconciled (not this
lane's files); frame time of `flipy` (no draw is added; not measured with lanes drawing); the micro patch's order fix at
home (Lamar only); a deployed browser other than this headless Chrome 159 on Apple silicon (Dawn and ANGLE on another
GPU or OS may rasterise alike or not).

### The orchestrator's check of the ground's trace (2026-12-20, at the merge)

Two overlaps at the merge (this document's sections, the decisions' tail), both sides kept. No file under `client/`
outside `client/src/gpu/` in the diff; `gpu/terrain.js`, `gpu/flipy.js` and `gpu/main.js` pass the syntax check; the 506
unit tests pass on the staged merge. `whole.sh` with every module hidden, July, at two poses the lane did not use: home
at (5125, -5040), yaw 0.7; Lamar at (5221, -4839), yaw 1.2. Whole frame against the game's, WebGPU / fallback:

| Bare ground | home | Lamar |
|---|---|---|
| micro patch off, upright (the page as it is) | 0.58 / 0.000 | 1.15 / 0.000 |
| micro patch off, `?flipy=1` | **0.024** (max 4) / 0.000 | **0.006** (max 3) / 0.000 |
| micro patch on, upright | 4.1 / **3.76** | 1.32 / **0.000** |
| micro patch on, `?flipy=1` | 5.3 / 5.3 | not run |

- **The cause stands.** Drawn upside down the WebGPU ground is the game's to a few hundredths at both of my poses, where
  upright it is 0.6 and 1.1 (these poses are less lit than the 8-level one). I take the lane's reading: one float32 step
  in the interpolated position between a renderer that rasterises upside down and one that does not, magnified by the
  ground's derivative terms.
- **The micro patch's fix holds at Lamar and the patch is still not matched at home.** Lamar's fallback with the patch
  on is 0.000 at my pose (the lane's: 2.86 before, 0.000 after). At home's the fallback is 3.76 on one run and 5.3 on
  the next (16 to 24 % of pixels over 8, max 147), over the patch's whole area and nowhere else
  (`captures/ground_home_micro_fallback_orchestrator.jpg`). Two runs that disagree on a held frame mean something of
  the patch is not held at home, or not the same on two loads; the lane did not run home, and the older figure there
  (0.64, another pose) is no guide. The micro patch stays open, at home.
- **The page as it is has not moved:** `home_start` 0.051 / 0.001, `lamar_start` 0.037 / 0.000, every module on.

Not re-run by me: the knock-outs, the standalone quad, `?gdiag=`, `?gvert=`, the whole frame under `?flipy=1` (the lane's
own figures say the other modules' conventions are not reconciled under it: 5.1 and 3.6 at the start views).

## The trees' last pieces: the stock, taken first (2026-12-20)

Read from `client/src/closeLife.js`, `squirrelControl.js` (`leafCut`, `cutLeaves`, `attachWood`, `enterAt`), `digDen.js`,
`dig.js` (`xray`, the `den` and `denk` events), `vegetation.js`, `treegen.js` (`chainShader`), `atmosphere.js`
(`patchLambert`) and their callers in `client/src/main.js` (`new CloseLife` and `life.update(camera.position)` in the frame
loop; `new SquirrelControl` per world, whose constructor chains the cut onto the world's vegetation; `dig.update`, which
runs `dens.update`; `dig.xray(renderer)` after the world's draw).

| Module | What it draws | When a player sees it | Objects, materials | Uniforms | Attributes | WebGL-only |
|---|---|---|---|---|---|---|
| `closeLife.js` `CloseLife` | the acorn woodpeckers' granary holes on the boles of the acorn game's stash trees (`animals.js` `isStashTree`: one oak in eight, not a sapling) within 25 m of the eye, an acorn's butt in a share of them by the month (and at least the acorn world's count for that oak); oak galls under the thinnest wood of the species `GALL_SP` lists, within 40 m | every body, always (nothing calls `set(false)`; `update` runs each frame from the camera, rebuilt every 4 m or when the near set, the month or the acorn world's granary counts change); only on tiles whose near set has the acorn game's oaks (`veg.oaks`: home's oak woodland; Lamar has none) | three `InstancedMesh`es (`holes`, `acorns`, `galls`), each on its own `MeshLambertMaterial({ vertexColors: true })` through `atmosphere.patchLambert` (the sun under the cloud and cascades, the hemisphere light, the haze); the holes and butts with polygon offset (-1, -4), front faces, opaque | none of its own: `patchLambert`'s (the atmosphere's, the cascades'), the scene's sun and hemisphere light | `position`, `normal`, `color` (per vertex); `instanceMatrix`, `instanceColor` (per hole, butt, gall) | only `patchLambert`'s `onBeforeCompile` (already ported once as `gpu/lambert.js` `lambertNodeMaterial`, for the raven); WebGPU's node material multiplies `instanceColor` into the diffuse colour as three's GLSL does (`setupDiffuseColor`, read in r186.1) |
| `squirrelControl.js` `leafCut` ('sq-cut') | nothing of its own: a dissolve of the leaf and twig cards nearer the lens than the squirrel, within 0.85 of its distance round the lens and in a screen-space capsule from the squirrel to 1.4 m ahead along the way it faces | the player as the gray squirrel, in a tree: on the wood (perch.js), on the old trunk climb, out on a limb, at work from the trunk, in a leap and in a drop from the wood; eased in and out at 4/s (`cutLeaves`). Off for every other body (`LEAF_CUT.a.w = 0`) | a `chainShader` link on `veg.twigMat` (the close twigs, one material for every species) and on every species' `canopyMat[id].near` and `.close` (the near and close cards); chained once per world from the squirrel's constructor, so the game's tree programs carry it always, behind `if (sqCutA.w > 0.0)`. Not on the mid cards and blobs, the far impostors, the trunks and roots, the shrub field, grass, the shadow casters (depth materials: a cut leaf still shades) nor the leaf level (`veg.leafMat`, not in `leafCut`'s list: below) | `LEAF_CUT` (module-local in `squirrelControl.js`): `a` (vec4: the squirrel's middle in view space, w the strength), `b` (vec4: the point ahead, view space), `r` (vec4: 0.2, 0.11, 0.08 the capsule's two radii and edge, in tan units), `lens` (vec2: 0.85 x the squirrel's distance, half that) | none: `vViewPosition` and `gl_FragCoord` | `onBeforeCompile` (the chain); `gl_FragCoord` from the bottom (the port's `ditherN` already flips `screenCoordinate`); the port's canopy and twig node materials have no hook for it yet (their comments: "the squirrel's cut is not ported") |
| `digDen.js` `Dens` (the dens' wireframes) | a den being placed: the chamber's own shape (`digRoom.js` `roomShape`, the `roomGrid` of 24 x 13 points) filled (`silFill`, opacity 0.22) and as a wire (`silWire`, 0.55), green where it would join a tunnel and red where it would not; the plans not yet dug out within 15 m of the body as wire outlines (up to 8, 0.18, the one being dug 0.38) | in play, not debugging: a tunneller with a den (`DIGGERS` kind `tunnel` with `den`: the vole and the brush rabbit) underground in a tunnel presses 1 (or the slot): the silhouette follows the mouse until a click places it (`aim`, each frame); the outlines while the underground view is in (`dig.xk > 0`) and a planned den is near (`update`). Both only in the x-ray pass (layer XR, `Dig.xray`) | per piece a `Mesh` on a `MeshBasicMaterial` (transparent, `depthTest` and `depthWrite` off, tone mapped by the canvas: ACES and the sRGB encode in the shader), `wireframe` on `silWire` and the outlines; layer XR only; renderOrder 8 (the silhouette) and 7 (the outlines) | the materials' `color` and `opacity` | `position` (dynamic: the grid written by `grid` when the shape's key changes), the index (`roomGridIndex`) | `wireframe`: three r186.1's WebGPU backend draws it as a line list from its own index (`getWireframeIndex`: each triangle's three edges, as WebGL's `updateWireframeAttribute`), so no `LineLoop` is involved; the output: a `MeshBasicMaterial` converted by three ends in the page's linear output, not the game's encode |

**The leaf level and the cut.** `leafCut` collects `veg.twigMat` and each species' `canopyMat[id].near` and `.close`; the
leaf level's material (`veg.leafMat[id]`, made by `treegen.js` `leafMaterial` beside them in `Vegetation.build`) is not
among them and is not derived from them. The leaf level (2026-10-28) came three days after the cut (2026-10-25), and the
squirrel's leaf radius is 36 m (`leafRadius` at its body scale, 0.1), so in play, in an evergreen crown or a deciduous one in
leaf, the leaves round the squirrel are the leaf level's, which the cut does not dissolve; the close cards it does cut
have given those pixels to the leaves (`leafHand`). It still cuts a bare deciduous crown (its leaf level is off:
`leafMaterial` `userData.off`, the close twigs and bare cards carry the crown), the close cards past the leaf radius, and
a crown whose leaves are not built yet or over the frame's budget. So the cut does not reach the leaf level in the game,
and the port gives the leaf level none (whether the game should is Aaron's call: below, in the questions).

**The near tier and the cut.** The near cards hand over to the close tier inside `CLOSE_R` (90 m) less its band (70 m) of
the close eye and are collapsed there (`lodPatch`'s inner hand-over), and the cut acts only on fragments nearer the lens
than the squirrel (a few metres), so in play the near tier's cut covers no pixel. It is ported all the same (the game
compiles it) and held in the harness's near-only frame (the close tier out of both: `closeEye` far off, the near cards at
every distance, as trees.sh holds them).

**What a held frame needs, and how the harness gets it.**
- The close life: the trees' held state as now (`prep({ trees, close })`: the near sets dumped, the close set rebuilt
  about the close eye), then the client's own `CloseLife.update` at the held eye (its 4 m test reset), its group in the
  held scene. The dump carries the eye, the month, the acorn world's granary counts and the three meshes' counts and
  sums (matrices, colours). The page builds the client's own `CloseLife` on its own `Vegetation` (whose near set the
  trees' apply sets to the game's) with a stand-in acorn game holding the dumped counts, runs its `update` at the dumped
  eye and checks the sums. The pose: a granary tree found by the client's own data (`veg.oaks` and `isStashTree`, the
  nearest to the start, no species in code), the body put a few metres from its bole facing it, in October (the acorns'
  share is 0.7: most holes full).
- The squirrel's cut: the game in the squirrel (`?as=squirrel`, `playable.js` `playAs` again with a longer timeout if it
  gives up), put on a limb of the nearest climbable tree by the client's own code: the AI squirrels' limb list
  (`animals.sqWood`: the limbs off the bole or main stem a squirrel goes out on) and the player's own
  `squirrel.attachWood` (what the climb, a junction and the spirit's `enterAt` call), facing the trunk; its own update
  then runs the camera (the tree camera, `crownClear`, `sightRound`) and `cutLeaves` eases the cut in. Held: the trees in
  the held scene (the squirrel's own body is not: the page has none, and the cut is measured as the frame with it less
  the frame without it on each side), `LEAF_CUT`'s four values dumped; the page sets them and its cut materials are put
  on (below); "without" is the same frame with `a.w = 0` on both. A player reaches the state by walking at a trunk
  (`trunkAhead`, mode `trunk`), climbing with W and taking the wood at the fork, or by the spirit entering an AI squirrel
  in a tree (`enterAt`, `where: 'tree'`).
- The dens: the dig's held state (`prep({ games: { dig: { xray: true } } })`, the games' lane's), then a den planned off
  the tunnel's middle by the client's own `applyEvent` and `drawEvent` (`den` and a `denk` part-way: nothing sent), the
  carve meshed again, the outlines by the client's own `Dens.update` and the silhouette by its own `aim` on a stand-in
  whose ground control is a tunneller with a den in the tunnel (its code found in `DIGGERS` by kind, not by name), the
  mouse on a point of ground over the tunnel. The dump carries each piece's visibility, transform, colour, opacity and
  grid; the page puts them into its own `Dig`'s `Dens` (built by the games' block) and the client's own `xray` draws them.

**Plan.** `client/src/gpu/treeLifeState.js` (both sides, no three import: the close life's, the cut's and the dens'
state, apply and sums); `client/src/gpu/treeLife.js` (the page: the close life on `lambertNodeMaterial`, the dens on node
materials ending in `clientOutput`, the cut's switch); the cut's term in `gpu/squirrelCut.js` and an option on
`gpu/vegetation.js` `canopyCards` and `twigsClose`. The page's `?closelife=1`, `?sqcut=1`, `?dens=1` (with `?dig=1`) in one
block of `gpu/main.js`; `state.js` `prep({ closeLife, sqCut, dens })` appended as one block; the harness
`scratch/webgpu-port/treelife.sh <module> [pose]`. One WebGL-client line: `LEAF_CUT` exported from `squirrelControl.js`
(a bare `export`), so the port reads the very `{ value }` objects the chain sets.

## The trees' last pieces, part 1: the close life (2026-12-20)

`?closelife=1` (with the trees, `?trees=...`) builds the client's own `CloseLife` on the page's `Vegetation`, with a
stand-in acorn game holding the dumped granary counts, and `gpu/treeLife.js` `portCloseLife` puts its three instanced
meshes on `gpu/lambert.js` `lambertNodeMaterial` (patched Lambert as a node material: three's instancing, the vertex and
instance colours, the sun under the cloud and cascades, the hemisphere light, the haze) with the holes' and butts'
polygon offset copied (WebGPU's depth bias). No new shader code: the raven's material served an instanced mesh unchanged.

**The held state** (`gpu/treeLifeState.js`, both sides; `state.js` `prep({ trees: 'all', close: true, closeLife: true })`):
the client's own `CloseLife.update` run at the held eye with its tests reset, its group in the held scene; the dump carries
the eye, the month, the acorn world's granary counts and the sums of the three meshes (count, matrices, instance colours,
geometry, material state). The page runs the same `update` at the dumped eye on its own near set (the trees' apply makes it
the game's, the trees' record says so) and checks (`__wg.lifeCheck`: month, stats, every mesh `same`). The pose: the stash
tree nearest the leaf level's home pose, found by the client's own `veg.oaks` and `isStashTree` (a blue oak there; no
species in code), the body 2.5 m from its bole, 15 October (the month's share 0.7: most holes hold an acorn).

| Pose (`treelife.sh closelife home`, 15 October) | Record (both) | Drawn | Share of the frame | Fallback: over its pixels (own.py), signed | WebGPU |
|---|---|---|---|---|---|
| the coyote's chase camera, the body 2.5 m from the bole | lifeCheck and trees `same` | 1 granary: 249 holes, 177 acorns, 68 galls | 0.025 % | 3.06, 15 % over 8, +0.14 +0.09 +0.06 | 6.5, 35 % over 8 |
| the camera 0.9 m from the bole, 1.5 m up (`LOOK=0.9`) | same | the same | 0.29 % | 2.99, 18 % over 8, -0.28 +0.05 +0.25 | 3.30, 19 % over 8 |

Every side-by-side looked at (`captures/treelife_closelife_home.jpg`: game, WebGPU, fallback, the two differences x4): the
holes, their pale rims and the acorns in them are the game's on both backends; the difference is a ring at each decal's
rim, the same on both backends (a pixel's edge on a 2 cm decal lying flush on a bark facet, where the polygon offset wins
the tie), with no colour shift. Galls drawn but none in these views (they hang in the crown). Command lines:

    ./treelife.sh closelife home
    LOOK=0.9 SUF=_look ./treelife.sh closelife home

No WebGL-client line changed for this part.

## The trees' last pieces, part 2: the squirrel's cut (2026-12-20)

`?sqcut=1` (with the trees) puts the client's `sq-cut` chain on the page: `gpu/cutTerm.js` `cutDiscard(vView, U)` is the
GLSL term written out (the screen-space capsule from the lens to the squirrel and the lens sphere, both only nearer than the
squirrel, the dithered discard on gl_FragCoord's rows from the bottom), reading the client's very `LEAF_CUT` objects
(`su`); `gpu/vegetation.js` `canopyCards(..., { cut })` puts it first in the near and close cards' fragment and
`twigsClose(..., { cut })` in the close twigs' (with a `vViewPosition` varying of its own, only then). The leaf level gets
nothing: the game does not cut it (see the stock).

**Costing nothing when off: a material swap, not a branch.** The materials `portVegetation` makes are left exactly as they
were; `gpu/squirrelCut.js` `portCut` builds twins with the term (once, the first time the cut comes on) and, before each
render of the page's scene, swaps them onto the near cards, the close cards and the close twigs while `LEAF_CUT.a.w > 0`
and back when it falls to 0 (the squirrel's own `cutLeaves` eases it). Shown by the shaders the WebGPU backend compiles
(`renderer.debug.getShaderAsync`, printed by `treelife.sh cut`): with the cut off, the near card's, the close card's and the
twigs' WGSL hash the same as on the page without `?sqcut=1` (2784414601, 961362829, 3177527574; one dither each); with it on
each gains the term (a second dither, about 2 KB).

**The held state**: the game in the squirrel on a limb of a tree, by its own `attachWood` on the AI squirrels' limb list
(`animals.sqWood`), its own update running the camera and the cut (cutS 1 after the settle); `state.js`
`prep({ sqCut: true })` dumps `LEAF_CUT` (a, b, r, lens); the page puts them into its own objects and checks
(`__wg.cutCheck`).

| Pose (`treelife.sh cut home`, 20 December) | Record (both) | Share of the frame | Fallback: over its pixels (own.py) | WebGPU |
|---|---|---|---|---|
| `SP='quercus_(wislizeni\|chrysolepis\|agrifolia)' S=0.6 LIMB=2`: a canyon live oak, 14 m up, the camera 1.04 m behind; near and close tiers | cutCheck and trees `same` | 39.5 % | 0.000, 0 % over 8 | 0.100, 0.3 % over 8 |
| the same with `NEAR=1` (the near tier alone, cards at every distance): an interior live oak's limb 4.8 m up | same | 0.11 % | 0.001, 0 % over 8 | 0.112, 0.4 % over 8 |

Looked at (`captures/treelife_cut_home.jpg`: game, game without the cut, WebGPU, fallback; `captures/treelife_cut_near.jpg`:
the near-only crop, game, WebGPU, fallback and the differences x4): the leaves in the lens are gone round the squirrel on
both backends, dither for dither; the near-only pose's dithered near card is the game's. The WebGPU difference is the
trees' own (branches), not the cut's. A bare deciduous crown (December, close twigs only, leaf level off) was tried twice
(`SP='quercus_(douglasii|lobata)'`, two limbs): no twig lay between the lens and the squirrel, so the twigs' term is held
only where it sits in the live oak's frame, not alone.

**The trees after the term** (`PORT=8797 CDP_PORT=9391`): the leaf level at the blue oak, `GLQ='&date=2026-07-15' LEAVES=1
ONLY=trees MODS=leaves TREE=quercus_douglasii:9 TAG=oak ./whole.sh home_leaf`: fallback 0.455, WebGPU 2.451 (were 0.45 and
2.44); `./whole.sh home_start`: the frame fallback 0.001, WebGPU 0.051 (as they were), records `same` but the forbs' glow
colour (not this lane's).

**One WebGL-client line**: `client/src/squirrelControl.js` `export const LEAF_CUT = ...` (was `const`). The game unchanged:
`unchanged.sh` (a copy pointed at port 8797) with that file swapped back, the home air view with terrain and sky, 0 levels;
at the coyote's eye with the trees, 14 pixels differ by 1 level (13 by 1 with terrain and sky alone; nothing swapped, 1 by 1:
the eye's noise floor).

Command lines:

    SP='quercus_(wislizeni|chrysolepis|agrifolia)' S=0.6 LIMB=2 ./treelife.sh cut home
    SP='quercus_(wislizeni|chrysolepis|agrifolia)' S=0.6 LIMB=2 NEAR=1 ./treelife.sh cut home

## The trees' last pieces, part 3: the dens' wireframes (2026-12-20)

`?dens=1` (with `?dig=1`) takes the games' block's own `Dig`'s `Dens` (`digDen.js`, built by the client's class with the
page's dig) and `gpu/treeLife.js` `portDens` puts its silhouette's fill and wire and its eight plan outlines on
`MeshBasicNodeMaterial`s with the client's colour, opacity, blending, depth test and write, side and `wireframe` copied,
and `clientOutput` after (the x-ray layer, its render order and the client's own `Dig.xray` pass draw them as the game
does). WebGPU's wireframe is three's line list built from the triangles' edges (the client's index), so no line loop is
involved; lines stay one pixel wide on both.

**The held state**: `state.js` `prep({ games: { dig: { xray: true } }, dens: true })` holds the dig as `games.sh dig`
does, then plans a den by the client's own events off the tunnel node nearest the x-ray's point (the first tunneller with a
den in `DIGGERS`, found by its kind: `den` then `denk` to k 0.35; the tunnel re-meshed until idle), and runs the client's
`Dens.update` and `aim` for a stand-in player in the tunnel (the mouse on a node 1.2 m along: the silhouette joining). The
dump carries each part's geometry, colour, opacity, visibility and transform; the page writes them into its own
(`__wg.densCheck`), and the dig's own record (`__wg.gameCheck`) is printed with it.

| Pose (`treelife.sh dens home`, games.sh's `home_eye`, the underground view) | Records (both) | Drawn | Share of the frame | Fallback: over its pixels (own.py) | WebGPU |
|---|---|---|---|---|---|
| a den planned off node cu1pih.e at k 0.35; one plan outline; the silhouette joining | densCheck and the dig's `same` | silhouette fill and wire, one outline (1584 indices each) | 0.38 % | 3.38, 9 % over 8 (the frame without them 1.46 there) | 8.98, 36 % over 8 |

Looked at (`captures/treelife_dens_home.jpg`: game, WebGPU, fallback, the differences x4): the den's wire dome below and the
plan's ring at the tunnel are the game's on both backends; the difference is single wire pixels (a one-pixel line rasterised
a pixel aside), more of them on WebGPU, where the dig's own glow under them carries the dig's known residue. Command line:

    ./treelife.sh dens home

No WebGL-client line changed for this part.

## The animals' WebGPU-only residues, traced (2026-12-20)

Three differences of module 10 that the page's WebGL2 fallback did not show: the planar shadows' tone, the far herds'
few pixels at the start views, and successive WebGPU captures of one held frame. Each traced on held states of my own
(lane ports 8796 and 9389), the game, the page on WebGPU and the page on the fallback open in three tabs holding the
same dump, so a change could be tried on the page and measured against the same game frame.

### 1. The planar shadows' tone: the depth arithmetic of their clip position (fixed in the mean; the fringe left)

**Cause.** The planar shadow's clip position is `projectionMatrix * viewMatrix * w` with `w` in world coordinates
kilometres from the origin; GLSL evaluates `(P * V) * w`, so clip z is kilometres cancelled down to the eye distance in
float32, and each vertex's depth carries several depth steps of rounding. Which fringe fragments pass the ground's depth
(the plane is 8 cm over the feet and the ground crosses it) is decided by that rounding and by the polygon offset's
slope term, which over the squashed body's sliver triangles multiplies it. The game's rounding is that of three's WebGL
projection matrix followed by ANGLE's `(z + w) / 2` into Metal's 0..1 depth; on WebGPU three's camera holds a 0..1
projection whose z row rounds otherwise, so more of the shadow passed and the shadows came out darker.

**Evidence** (home, `home_pair`'s pose: 130 m up, 60 m from the deer; one held state in three tabs). The tools are
the page's and the game's own materials changed live in the tab (nothing committed for them):
- *Fragments, not tone.* With the shadow's colour replaced by an additive 16 levels per fragment, the shadows draw 316.5
  fragment-pixels in the game, 311.0 on the fallback and **344.8 on WebGPU** (+9 %). With the depth test off the raster
  is the same within 1 % (801.4, 801.5, 808.3); with the depth write off as well, the same 801. So WebGPU let more of
  each shadow through the depth test; the blend was not it.
- *The blend.* The fragment is the raw `vec4(0.02, 0.025, 0.02, a)`, normal blending, not premultiplied, into the 8-bit
  canvas holding the materials' own encoded colour on both backends (the page renders with `NoToneMapping` and a linear
  output, so three draws straight to the canvas with no target and no output pass on either backend).
- *No double draw.* The game's overlap trick is the depth write (`LessDepth` on the flat plane), not a stencil: with the
  depth write off the fragments rise from 316.5 to 439.4 in the game and from 344.8 to 476.5 on WebGPU, the same share
  (0.72) on both, so overlapping parts draw once on both. The planar material has no stencil state on either renderer.
- *The depth format is not it.* With `&asil=1` (three asks for `depth24plus-stencil8` instead of `depth24plus`) every
  WebGPU figure below is the same to the last digit. Apple GPUs have no 24-bit depth, so both are likely 32-bit float
  on Metal, as the game's default framebuffer under ANGLE; I did not read Dawn's or ANGLE's mapping.
- *The depths themselves*, read back as `gl_FragCoord.z` into a float target (400 x 400 px about the shadows), in steps
  of float32 at the shadows' depth (one step is 2.3 mm at 139 m): the bare terrain on WebGPU is one step deeper than the
  game's (mean +0.94; 65 % one step deeper, 5 % shallower), the fallback exact on 89 %. The planar shadows with their
  polygon offset zeroed: WebGPU median -3 steps, mean -4.1, mean |d| 6.1, max 24; the fallback -1, -1.4, 2.2, max 8.
  The polygon offset's own push: the game median -52 steps (10th percentile -80), the fallback -50 (-74), WebGPU -59
  (-133). The plane fitted to each shadow's depth leaves 6.6 steps rms in the game itself (a flat plane in exact
  arithmetic): the noise is the game's own, and WebGPU's is another draw of it.
- *A test with no animal in it.* Two big planes 57 m under the camera, one flat and one tilted by 0.03 and 0.02 rad, drawn with
  `MeshBasicMaterial` in each: their crossing line sits 0.35 px off the game's on WebGPU, 0.09 px on the fallback; a flat
  plane at the deer's foot height against the ground shows 700 to 800 more pixels on WebGPU than in the game at every
  height tried (-4 to +10 cm), 100 to 300 on the fallback. The depth arithmetic, not the planar shadow's code.

**The change** (`gpu/shadows.js` `planarClip`, used by `gpu/animals.js` `planarMaterial` and `gpu/animalParts.js`
`planarPartMaterial`, so the skin models', part models', reptiles' and snakes' planar shadows): on the WebGPU backend
the clip position is `(P_gl * V) * w` with `P_gl` three's own `makePerspective` z row for `WebGLCoordinateSystem`
(`-(f + n) / (f - n)`, `-2 f n / (f - n)`; every other element the camera's), then `z = (z + w) * 0.5`, as the game's
program runs on ANGLE. A `renderGroup` uniform set per render. The fallback's expression is unchanged (the helper
returns it when three's coordinate system is GL's). `?aplz=0` keeps three's own matrix, for comparison. No frame time
taken; the cost is one mat4 uniform and an add.

| Pose (one held state each) | | Planar shadows' change against the game's: touched, signed | Fragments (game 316.5 / 20 736) |
|---|---|---|---|
| home, `home_pair` (0.01 % of the frame) | fallback | 1.05, -0.08 / -0.02 / -0.01 (unchanged) | 311.0 |
| | WebGPU before (`&aplz=0`) | 12.4, **-3.9 / -4.3 / -4.0** | 344.8 |
| | WebGPU after | 10.5, **-0.61 / -0.68 / -0.60** | 315.8 |
| Lamar, 130 m over a marmot 45 m off (0.7 % of the frame) | fallback | 8.5, -0.01 (unchanged) | 20 619 |
| | WebGPU before | 17.2, -0.91 / -0.83 / -0.73 | 20 952 |
| | WebGPU after | 16.4, +0.03 / +0.03 / +0.05 | 20 618 |

The `home_pair` rows are `animals.sh home_pair` (deterministic across loads: the same deer, the same figures on two
loads before and after); the planar depth after the change: median -2 steps, mean -1.3, mean |d| 3.0 against the game
(the fallback's -1, -1.4, 2.2). **What is left** is the fringe: which pixels at the plane's crossing with the ground
pass, at twice the fallback's figure, with no mean shift. It is the remaining difference in the depth arithmetic
(Tint's MSL against ANGLE's from the same expression, both compiled with fast math: an add of 8700 and 0.0123 then a
subtract of 8700 returns 0.0123 exactly on both backends, and `p * p + q` comes out fused), and the terrain's one step
(the ground is `terrain.js`, the eye-level ground lane's file: on WebGPU its `P * (V * x)` with the 0..1 matrix sits one
step deeper; the same GL matrix and conversion there would likely take the rest of the shadows' mean, not tried by
me). Not adopted: a larger polygon offset or a depth bias in the shader (part 9 showed a bias moves the mean, not the
fringe, and the game's own offset is the target).

Part of the fringe is the raster's direction (residue 2 below, the ground lane's finding): at `home_pair` with the
WebGPU frame drawn upside down and flipped back (so it rasterises as ANGLE does), the shadows' change against the game
goes from 10.5 to **6.4** over the touched pixels (signed -0.3 / -0.0 / +0.1); the fallback drawn the same way goes from
1.05 to 9.0. Like for like, 6.4 against the fallback's 1.05 is what the depth arithmetic still leaves. These figures,
and the table's, are on later frames, not the first after the state (residue 3): at `home_pair` the two are the same.

Command lines (lane ports): `CDP_PORT=9389 PORT=8796 OUT=<scratch>/cmp ./animals.sh lamar_pair home_pair`; the
three-tab held state and the live material swaps were scratch scripts (not kept): the counts by an additive
`vec4(16/255)` fragment, the depths by a `fragCoord.z` output into a `FloatType` target read back.

### 2. The far herds' few pixels at the start views: the raster's orientation (not a fault of the port; left)

**Cause.** ANGLE draws the game's frame upside down into Metal and flips it at the end; Dawn draws WebGPU's upright.
The multisample positions and the raster's tie-breaking are therefore mirrored between the two, and a far body only
2 to 50 pixels big, made of sliver triangles, covers other samples: its pixels are lighter or darker and its edge
moves by 0.1 to 0.8 px. It is the same finding as the eye-level ground lane's ("The eye-level ground on WebGPU,
traced" on main); the far herds are where the animals show it.

**Evidence** (`home_start`'s view held in three tabs: the start pose, all eight kinds, `trees=0&animals=1`; 35
clusters of animal pixels that differ, each 2 to 53 px):
- On WebGPU the clusters differ from the game by 17 to 43 levels over their own pixels; on the fallback by exactly 0.
- *Not the ground.* With the animals' depth function set to always, no ground can hide any of a body: the same
  clusters, the same figures.
- *Not shading.* Every animal material replaced by an opaque white output (the game's program and the page's
  materials alike): the clusters still differ on WebGPU (7 to 32 levels, a pixel more or less, the centroid moved 0.1
  to 0.5 px) and the fallback still matches exactly. Coverage, not colour.
- *Not the animals' code.* A fan of 70 slanted triangles 2 to 30 mm wide, 10 m before the camera, `MeshBasicMaterial`
  white on black, drawn alone on each backend of the page: WebGPU and the fallback differ on 12 356 of its 78 648
  pixels (mean 10.2 levels, the 64-level steps of 4x multisampling). WebGPU's frame drawn upside down (the fan's y
  negated) and flipped back against the fallback: 4 607 (mean 3.8). The fallback drawn upside down against itself:
  13 213. The sample pattern mirrors with the raster's direction.
- *The frame drawn upside down.* The whole start view on WebGPU with clip y negated (the projection's y row negated,
  every one-sided material's side swapped so the faces stay, the capture flipped back): the animals' change against the
  game goes from 22.5 levels over the touched pixels (85 % over 2) to **0.66** (6 % over 2), the frame's largest
  difference from 86 to 21. The fallback drawn the same way goes the other way, from 0 to 22.5.

**Left.** Nothing in the animals' files makes it: the bodies, their skinning, their shading and their fading are the
game's to the pixel once the raster runs the same way. The remedy is frame-wide (the ground lane's `?flipy=1`
prototype on main draws the WebGPU frame upside down), not the animals'. The far herds' share is about 0.01 % of the
start view.

### 3. Successive captures of one held frame: the first WebGPU frame after the state (harness fixed; its cause not found)

**What it is.** Not a moving thing: after `applyState` the *first* WebGPU frame differs from every later one, and
the later ones agree with each other. The harness's frame "with" a module is always that first frame and every frame
"without" one (`noAnimals`, `noPlanar`, the whole page's knock-outs) a later one, so on WebGPU each module's change
carried it; that is the 0.06 % the trees' leaf level found at `lamar_eye` with modules that drew nothing there.

**Evidence** (`lamar_eye`'s pose held, the bison 142 m off and the pronghorn among them; `trees=0&animals=1`):
- Three captures in a row: on WebGPU the first against the second differs on 4 545 pixels (0.20 %, up to 107
  levels), the second against the third on 0 to 10; on the fallback 60 to 116 between any two (its own small noise,
  far bodies at rows 2 to 280). The game's two captures differ on 5.
- *Where.* Speckle over the skinned bodies (the pronghorn's flanks, the bison's legs), lighter and darker.
- *Which term.* With the cascades' strength set to 0 the first and later frames agree (11 px); with the skinned bodies
  hidden 1 293 remain; with the planar shadow meshes hidden, 17. With the planar meshes on a plain node material that
  draws nothing (no colour, no depth, none of the animals' nodes) the difference stays (4 562): the planar meshes'
  presence matters, not what they draw; they share their body's geometry. Their own pixels (drawn opaque red, depth
  test off) are the same in both frames (2 356 each); the differing pixels are on the bodies.
- *Not these.* Between the first and second frame nothing changes on the CPU (every shared uniform, the skinned meshes'
  instance matrices and instance attributes, their bone and live textures, every mesh's attribute versions) nor on the
  GPU where it can be read back (the instance buffers equal their arrays; the bone textures' contents; the cascades'
  depth maps sampled into a float target, the same; no texture reallocated; the uniform buffers' copies the same; the
  same pipelines, no rebuild); no shadow map is drawn between them, the page's loop draws nothing while held, and both
  cascade 0's buffers give the second frame. Rebuilding the bodies' materials gives the second frame, not the first;
  forcing three's full refresh on every draw changes nothing; 15 s of waiting does not end it; any render, even of an
  empty scene, does. It is also not every load (two of about twenty loads started on the second frame).
- *Which is right.* The planar shadows' change against the game's (with them, without them): the first frame 7.2
  levels over the touched pixels and 3.7 times the game's pixels; every later frame 0.74 and the game's pixels; the
  fallback 0.4. The later frames are the right ones, and they are what play shows (every frame of play follows another).
- At `home_pair` the first and later frames are the same, and part 1's table above stands as read on later frames
  (`&aplz=0` 12.4 and -3.9; with the change 10.5 and -0.6).

**The change** (the page's harness, `gpu/main.js` `applyState`, the one block of this lane there): on WebGPU, one
frame is drawn at the held state and thrown away after the shadows' last update. After it, three loads with three
captures each: WebGPU first against second 3, 17, 19 pixels, second against third 10, 0, 3; the fallback is not drawn
by it (its frames as before: 73 to 110 pixels from the earlier load, its own noise).

**Left.** The cause inside three or Dawn is not found: something set by `applyState` and spent by the next render,
seen only through the skinned bodies' cascade shadows and only with the planar meshes that share their geometry.
`whole.sh lamar_eye` was not re-run after the change.

### The orchestrator's check of the animals' residues (2026-12-20, at the merge)

Staged on main after the seam (295c7e8): `gpu/main.js` merged without overlap, the two documents one block each, both
sides kept. No file under `client/` outside `client/src/gpu/`. At the merge I added `export` to `SIL_ATTRS` and `STATE`
in `gpu/animalSil.js` and made `gpu/sight.js` import them in place of its two copies (the games' lane had left that
owed); every changed module passes the syntax check and the 506 unit tests pass. My own Chrome, three lanes running.

**The planar shadows' fix, at a pose of mine** (Lamar, the herd by (2420, -7790), from 130 m, December; the planar
shadows' change over its own pixels, 1.2 % of the frame; `C_x="'lod',60,130" ./animals.sh x`, then with
`WQ='trees=0&animals=1&aplz=0'`):

| | WebGPU: mean, signed | Fallback: mean, signed |
|---|---|---|
| the fix on (as merged) | 17.5, **-0.08** | 8.8, -0.09 |
| three's own matrix (`&aplz=0`) | 18.4, **-0.85** | 9.0, +0.03 |

The tone is the fallback's with the fix (the lane's finding, confirmed); the fringe is what the lane said is left, and
the fallback's own 8.8 here is the game's rounding of that depth test from one load to the next
(`captures/animals_lamar_planar_fix_webgpu_orchestrator.jpg`). **Poses of mine that did not count:** two from 60 m
(Lamar and home) where the record shows the planar shadows changing 0 pixels, and a home pose from 130 m with under
0.001 % of the frame in shadow (signed -2.4 with the fix, -5.3 without: the same direction, too few pixels to stand on).

**The highlights after the import change:** home, the deer by (5736, -6156): record `same` on both backends, 25 bodies
drawn, the module's change 0.21 on the fallback and 0.51 on WebGPU (0.20 and 0.47 at the games' merge, another pose).

**The start views, and a figure that was mine to explain.** `NOMODS= ./whole.sh home_start lamar_start`: home 0.051 /
0.001 as before; Lamar **0.084 to 0.085** / 0.001, where my three readings of the afternoon (13:46 to 16:02) were
0.037. Not this merge: the same 0.085 with `WQ=aplz=0`, and with the dropped frame kept (a temporary edit of
`applyState`, put back); the checking mode's lane reads 0.085 upright on a branch without this merge, and the whole
page's lane recorded 0.085 with the trees and 0.037 without them. So the trees' share of that frame comes and goes with
the held state and it is not the code: the hour is set (10) and the tile the same, which leaves the day's weather the
page loads (cloud cover 1.1 in this evening's state; I did not keep the afternoon's). Not hunted. The difference is
grain on the edges of trees, rocks and shrubs (0.31 % of the frame over 8), the raster's direction as everywhere at the
start views (0.010 under `?flipy=1`, the checking mode's figure).

**The dropped first frame** is accepted as the lane wrote it: the page's captures are now later frames, which is what
play shows; the cause inside three or Dawn is not found, and every WebGPU figure "with a module" taken before today may
carry it where planar shadows are in the frame. Not re-measured by me: the lane's Lamar marmot rows, `whole.sh
lamar_eye`.


## Module 10, part 8, follow-up: the player's lizard on the fallback, and the hooded display (2026-12-20)

**The lizard: traced, not fixed.** The orchestrator's pose (`P_z1="utm10n_680_4280 lizard 5716 -6200 0 p_o_lizard 1.6
&date=2026-07-15"`) reproduces: record `same`, the fallback 5.0-6.1 levels over the body's pixels (22-27 % over 8; two
game runs), WebGPU 7.7-8.6. The silhouettes agree to 38 pixels in 3,900, and no shift of the page's frame by up to 3
pixels brings it closer. The game's
brighter and darker pixels are even (10 % each), at ratios of 0.7 to 1.6: the light differs facet by facet. Ruled out: the
camera (the game's and the page's view matrices are the same to the bit in float32), the player's own caster (the
animals' casters off change nothing on the body), `PLAYER_HEAD` (the GLSL's `REPTILE_BODY` reads no `uHeadYaw`, and
neither does the port), and the held state (instance, `aAnim` and `aAnim2`, geometry: all the same).
The cause is float32 rounding at world scale. The lizard is 18 cm long, its facets a few millimetres, 5.7 km from the
tile's origin, where a float's step is 0.5 mm. Its normal is the screen derivative of the view position (`FLAT_SHADED`),
and that position is rounded at world scale before the view matrix takes the camera off. So the game's own picture of a
small flat-shaded body far out carries a per-facet noise. Two compiled programs (the client's GLSL and the node
material's) round it differently.
- The same lizard 300 m from the origin (`P_z2="utm10n_680_4280 lizard 300 -300 0 p_o_lizard0 1.6 &date=2026-07-15"`)
  matches: the fallback 0.58 levels, 1.6 % over 8. WebGPU 3.9 there, the outline grain.
- At 5.7 km, a camera-relative form on the page (the instance's origin less the camera, then the view's rotation: no
  world-scale rounding) moves the page's body by 7.6 levels and leaves it 7.3 from the game. So the noise is the game's
  own as much as the page's.
- Written as the game writes it (`instanceMatrix * vec4(transformed, 1.0)`, then `modelViewMatrix` or
  `highpModelViewMatrix` or `cameraViewMatrix`), the page draws the same pixels to the bit as the column sum it had. The
  driver evidently compiles the two programs' arithmetic differently, and nothing written in TSL reached the game's
  rounding.
No change is committed for it: it cannot be fixed on the page or in the held state. The AI fence lizards at home in July
show the same class (`animals.sh home_rep` with the full `KINDS`, unchanged: the fallback 1.28 over the animals'
pixels, 5.3 % over 8, the lizard 1.2 m off). The coyote's and the squirrel's fallback residue at home is likely the same
class (bigger facets, less of it). Whether the WebGPU client should draw animals camera-relative (no noise, but not the
game's picture) is Aaron's call.

**The hooded display (`SN_HOOD`) is in.** `gpu/animalReptiles.js` `snakeBody`, read from the program's `hd_*` constants:
`snRearK`, `snHoodK`, `snPitch` and `snFace`. The raised steps are pitched in `snCurve`, which carries the ground they
give up (`Pc`) and the rise (`Yv`, `Yn`). The neck's section is widened and flattened, thinning to its edges, then pitched
with the raised body. Reared, the flick turns the raised part. With `SN_PATH`, the raised part stands on the ground
where the body leaves it. `SN_HOOD` is no longer refused (`animalParts.js` `NOT_PORTED`).

Checked as the player's king cobra at Ulu Temburong (`utm50n_293_497`: its tiles and model are in the clone), the
display raised by `hood.js` `toggle`. `aAnim2.w` is 1, the body reared and the hood spread (`SN_HOOD` with `SN_PATH`):

| pose | record (both) | share of frame | fallback | WebGPU |
|---|---|---|---|---|
| cobra displaying, from behind (`brunei_cobra`) | same | 2.0 % | 0.000, 0, 0 | 1.50, 3.4 %, -0.03 |
| cobra displaying, from the front, hood spread (`brunei_cobrafront`) | same | 2.2 % | 0.000, 0, 0 | 0.95, 1.8 %, -0.03 |

Both side-by-sides were looked at (`scratch/webgpu-port/captures/player_brunei_cobra*_followup.jpg`; game, WebGPU,
fallback, |game - fallback| x4). The AI king cobras now draw too: `animals.sh` at (5000, -5000) on that tile, records
the same and 359 meshes ported with none missing. But the nearest cobra was a few pixels off, and the AI's display was
not seen. The start screen's rings still leave a hooded body out (`titleState.js` `PART_LEFT`); unchecked, left as it was.

```
export CDP_PORT=9389 PORT=8796 OUT=<scratch>/cmp
ACT="import(new URL('src/hood.js', location.href).href).then(H => String(H.toggle(__we.ground, true)))" SETTLE=6 scratch/webgpu-port/player.sh brunei_cobra brunei_cobrafront
GLQ='&date=2026-07-15' KINDS="['skin','planar','rig','part','planarPart','hero','reptile','snake']" scratch/webgpu-port/animals.sh home_rep
```

### The orchestrator's check of the follow-up (2026-12-20, at the merge)

No overlap at the merge; nothing under `client/` outside `client/src/gpu/`; the two changed modules pass the ES-module
syntax check; the 506 unit tests pass on the staged merge. `player.sh` on my own Chrome, two lanes running:

| The player as | Record | Share of the frame | Fallback (`gl=1`): over the body's pixels | WebGPU |
|---|---|---|---|---|
| a king cobra at Ulu Temburong (`utm50n_293_497`), (4400, -5600), the display raised, the camera turned 2.2 | `same` (snake) | 4.5 % | 0.000, none over 8 | 1.5, 2.5 % over 8 |
| a fence lizard at home, July, 0.3 km from the tile's origin, (300, -300) | `same` | 0.17 % | 0.52, 1.5 % over 8 | 3.9 |
| the same at 5.7 km, (5716, -6200) (my check above) | `same` | 0.17 % | 5.0, 22 % over 8 | 7.7 |
| the same at the far corner, 9.5 km on each axis, (9500, -9500) | `same` | 0.14 % | 8.7, 36 % over 8 | 11.5 |

The lane's explanation predicts a difference that grows with the distance from the origin, and it does: 0.5, 5.0 and
8.7 levels at 0.3, 5.7 and 9.5 km. I take the cause as shown: float32 positions at world scale under a facet normal
taken from screen-space derivatives, on a body whose facets are millimetres wide. It is the game's own picture that is
noisy there; the port cannot match noise. By eye the reared cobra is the game's
(`scratch/webgpu-port/captures/player_brunei_cobra_orchestrator.jpg`).

Not re-run by me: the cobra from the front, the AI's reptiles, the garter snake's regression.

## The games' overlays: the stock, taken first (2026-12-20)

Read from `client/src/dig.js`, `digCarve.js`, `digRoots.js`, `digDen.js`, `acorns.js`, `roadsOverlay.js`,
`firstSession.js` and their callers in `client/src/main.js` (`dig.update` and `acorns.update` in the frame loop,
`drawWorld`: `spirit.render(renderer, scene, camera); dig.xray(renderer)` after the world's draw; `first.update`; the
ghost roads toggled by G, the menu and the present-day peek). Each is a CPU module that writes instance arrays, a few
geometries and `{ value }` uniforms, and draws them with objects of its own; what it draws depends on the player's body,
the tile's shared worlds (the dig channel's tunnels, the acorn world) and the time.

| Module | What it draws | When a player sees it | Objects, materials | Uniforms | Attributes | WebGL-only |
|---|---|---|---|---|---|---|
| `digCarve.js` `Carve` | the soil's carved surface: every tunnel, chamber, hole, pit and form as one watertight surface meshed in 16 cm chunks (a Web Worker, `digMesh.js`), drawn a region of 4^3 chunks a draw | the dig game (`dig.js`): a vole (Q, or E with nothing to eat) or a brush rabbit digging tunnels, the coyote's pit (Q / E over ground), the jackrabbit's form; seen down an opening within 3 m (`visPass`) and from inside a tunnel | per region two `Mesh`es over one `BufferGeometry`: `dirtMat` (`ShaderMaterial`, `DIRT_VERT`/`DIRT_FRAG`, 62 GLSL lines with the x-ray's: front faces, polygon offset (1, 4), opaque, renderOrder 1, tone mapped and encoded) and, on layer `XR` (5) only, `xrayMat` (`XRAY_*`: double-sided, transparent, no depth write, custom additive blend keeping the canvas's alpha, renderOrder 5, raw) | `lights[8]` (vec4: the eight nearest openings' light), `lightN`, `nose`, `soil`, `stones`, `glowCol`, `time`, `skyK`, the atmosphere's `sunDir`, `sunLight`, `ambientSky`, `ambientGround`; `glowTex` (the scent glow per node slot, a 256 x 32 R float `DataTexture`, Nearest, read by `texelFetch`); the x-ray's `xrK`, `xrAt` | `position`, `normal`, `aMix` (pit, outside, spoil, depth under), `aGRef` (two glow slots and the mix) | `texelFetch` of a float texture (WGSL `textureLoad`: no sampler); `uint` hash arithmetic; the `XR` layer |
| `dig.js` `Dig` | the scent trail on the ground over an opened system (soft spots), the dirt thrown back (specks), and the underground view (the x-ray): the outside dimmed toward the soil, then on layer `XR` the carved surface as a glowing channel (`xrayMat`), the other animals underground as warm glows, the roots, the den plans and the player's own body | the trail while the player is a coyote or a gray fox and a system is open; the specks while anything digs near; the x-ray while the player's body is in a tunnel (mode `tunnel`), eased in (`xk`) | trail: instanced quads (up to 160), `ShaderMaterial` (additive, no depth write, renderOrder 2, raw); specks: an `InstancedMesh` (48 icosahedra) on an unpatched `MeshLambertMaterial` (the scene's sun and hemisphere lights); the x-ray's fade: a full-screen quad (`ShaderMaterial`, no depth test, renderOrder -100, alpha blended keeping the canvas's alpha, raw) and its glows (instanced quads, up to 24, additive, raw), both on layer `XR` only | trail: `glowCol`, `time`; fade: `xrK`, `scr` (the body's point on the screen), `aspect`, `soil`; glows: `xrK`, `time` | trail and glows: `aSpot` (x y z, glow or radius) | **`xray(renderer)`**: after the world's draw `renderer.autoClear = false; renderer.clearDepth(); camera.layers.set(XR); renderer.render(scene, camera)` (the lights put on `XR` once, so the body is lit as in the first draw) |
| `digRoots.js` `Roots` | the roots hanging from tunnels' and rooms' ceilings under the plants (grass fibres, forbs' taproots, soap plant's bulb, blue dicks' corm, oaks' and shrubs' woody roots) and a pulled plant's heap | in a tunnel, and in the x-ray (on the world's layer and `XR`) | strands: instanced tapered tubes (up to 8,000, 20 vertices), `ShaderMaterial` `STRAND_VERT`/`ROOT_FRAG` (double-sided); bulbs: instanced icospheres (up to 600) on `BULB_VERT`/`ROOT_FRAG`; both opaque, renderOrder 1, tone mapped and encoded (23 lines) | `cols[5]` (vec3), `lit` | `iA`, `iB` (vec4 each, per instance) | none beyond the `ShaderMaterial`s |
| `digDen.js` `Dens` | a den being placed (its silhouette filled and as a wire) and the plans not yet dug (wire outlines) | key 1 underground (the vole, the brush rabbit), on `XR` | `MeshBasicMaterial`s (transparent, no depth test, `wireframe` on two) | colour, opacity | `position` (dynamic) | `wireframe` (WebGPU draws a wireframe by its own line index; not checked) and the output: a converted `MeshBasicMaterial` ends in the page's linear output, not the encode the game gives it |
| `acorns.js` `AcornGame` | the acorns on the ground and in the oaks with a warm glow each (and their Meshy model when it has loaded), the stash holes in the trunks and their blue rings (once revealed), the acorns AI collectors carry with a small glow, the dug marks of caches fading, and sprites: a stash's count, a full stash's icon, a granary's count | the acorn game, from the start of a world in the fall (oaks within `LIVE_R`), for a body that eats acorns (`food.visible`: the raven, the woodpecker, the squirrels, the jay); the carried acorns for everyone | `InstancedMesh`es: `nuts` (`MeshLambertMaterial`, vertex colours, an `onBeforeCompile` that shrinks a near nut: at today's constants, `NUT_NEAR.k = 1`, it changes nothing), `acornGlow`, `ringGlow` (`RING`), `carriedGlow` (one `glowMaterial`: additive billboards, no depth write, renderOrder 10, raw), `holes` (`MeshBasicMaterial`), `carriedNuts` (plain `MeshLambertMaterial`, vertex colours), `marks` (`markMaterial`: alpha blended, polygon offset (-4, -4), renderOrder 2, raw); `Sprite`s on `SpriteMaterial` (sRGB canvases, `toneMapped: false`) (41 lines) | glow: `uColor`, `uNear`, `uFar`, `uSizeNear`, `uSizeFar`, `uVisible`; nut: `uNutK`, `uNutR` | `instanceMatrix`; `aFull` (a full stash), `aGround` (a nut on the ground), `aFade` (a mark) | none beyond the materials; the sprites and the basic holes end linear on the page unless given the encode |
| `roadsOverlay.js` `RoadsOverlay` | the ghost roads: today's road network as a translucent ribbon with edge hairlines and a pulse, the major roads' names as sprites | G toggles it, the menu shows it, and the present-day peek; hidden by default | one `Mesh` (`ShaderMaterial` `VERT`/`FRAG`, 25 lines: normal blending, double-sided `forceSinglePass`, no depth write, raw), its arrays released after upload (`releaseGeometry`); label `Sprite`s | `uTime` | `position`, `aRib` (across, along, major) | **`onBeforeRender`** sets `uTime` from `performance.now()` at each draw; `fwidth` |
| `firstSession.js` `FirstSession` (`Beam`) | columns of light: over the three bodies offered (amber, 60 m), over known places (pale blue, 700 m), and over the player's own oak (gold, 26 m) | `?first=1` / `?first=centre` (the first twenty minutes); the player's oak's light for anyone who has hidden acorns in one (kept in the browser) | per beam a `Mesh` (an open cylinder) on a `ShaderMaterial` (inline, 2 lines: additive, double-sided, no depth write, renderOrder 20, raw), on layers 0 and 1 (the spirit's redraw) | `uColor`, `uAmt` | `position`, `normal`, `uv` | none beyond the material; `Beam` is not exported (the page reaches it through `FirstSession.prototype.markTree` on a stand-in) |

**What r186.1 offers for the x-ray** (read in `build/three.webgpu.js`, three@0.186.1): `Renderer.clearDepth()` is
`clear(false, true, false)`; with no render target (and no output pass: the page's `NoToneMapping` and linear output)
`WebGPUBackend.clear` begins a render pass on the canvas's default descriptor with no colour attachment and the depth
attachment's `depthLoadOp: 'clear'`, so the colour drawn so far stays and the depth is 1 again. `autoClear = false`
makes the next `render` load the colour (the spirit's layer-1 redraw on the page already relies on it), and the camera's
layers filter what `render` draws as in WebGL. So the x-ray has a direct form on `WebGPURenderer`: the client's own
`xray(renderer)` can run as it is. What differs: the page's scene has no lights (its node materials read the
atmosphere's uniforms), so the lights' layer does nothing there.

**What a held frame needs.** All of it is the modules' draw state, as for the senses: the page has no player body, no
dig channel, no acorn world and no AI.
- The dig: the tunnels are made in the game by the client's own `applyEvent` and `drawEvent` from events the harness
  writes ahead of the eye (a hole, a tunnel of a few segments, a pit opening it; nothing sent: the events go to the
  world directly, not through `dispatch`, so the dig channel and the local server's world are untouched), and meshed by
  the client's own `Carve` (its workers, `update` driven until no chunk is dirty or busy). Then the state at the pose is
  driven by the client's own code where it can be: `visPass` (which regions are drawn), `glowPass` on a stand-in whose
  ground control is a coyote with the player's vole in the tunnel (`tun`), so the trail and the glow come from the
  client's search; the roots by `Roots.build` about the tunnel; the x-ray by setting `xk` (the ease) and `xrAt` (the
  body's point) as `update` does for a body underground, `setXray(true)` and the fade shown. The dump carries per region
  its geometry (the four attributes and the index) and visibility, the glow texture's slots, every uniform of `u` and
  `xu`, the trail's, glows', specks' and roots' counts, arrays and visibility, and `xk`; the page builds the client's own
  `Dig` (with stand-ins), gives `Carve.rebuild` each region as one chunk's result (so the region meshes are made by the
  client's own code on the swapped materials) and puts the rest into the client's arrays and uniforms. The x-ray pass
  runs on both sides by the client's own `xray`, after the held scene's draw (the game side on a stand-in whose `scene`
  is the held scene).
- The acorns: the client's own `refresh` about the held eye (the oaks are the game's near set) and `layMarks`, the
  carried acorns by `carryAt` at points ahead of the eye; the dump carries each instanced mesh's count, instance matrix,
  instanced attributes, visibility and the glows' uniforms, and the sprites' positions, scales and text-free state
  (the labels' canvases are drawn by the client's own `label` on the page from the dumped stash counts).
- The roads: the client's own `RoadsOverlay` built on both sides from the tile (the same geometry by construction; its
  arrays summed before the upload releases them); the dump carries `uTime` (the hook set aside while held, as the
  wisps' was) and the visibility.
- The beams: the client's own `Beam` (reached through `markTree` on a stand-in) at three places ahead of the eye with the
  three kinds' colour, height and radius, run by its own `update` to their `uAmt` and scale; the dump carries each beam's
  transform, uniforms and visibility.

**Plan.** `client/src/gpu/gamesState.js` (both sides) in the pattern of `gpu/sensesState.js`; one file per module under
`client/src/gpu/` (`dig.js` with the carve's two materials, the trail, the glows, the fade, the specks and the roots;
`acorns.js`; `roads.js`; `first.js`); the page's `?dig=1`, `?acorns=1`, `?roads=1`, `?first=1` in one block of
`gpu/main.js`; `state.js` `prep({ games: { dig, acorns, roads, first } })` appended as one block; the harness
`scratch/webgpu-port/games.sh <module> [pose...]`. Then sight's highlighted bodies (on the animals' silhouette body,
`gpu/animalSil.js`'s and `gpu/animals.js`'s exports read-only) and the carcass's own body (the dead animal's instance in
its species' mesh, already drawn by `gpu/animals.js`'s `DECAY_*`: what is left is a held pose with the carcass in the
animals' dump). No line of the WebGL client is planned to change.

## The games' overlays, part 1: the dig and its underground view (2026-12-20)

`?dig=1` builds the client's own `Dig` (with its `Carve`, `Roots` and `Dens`) on the page's scene and camera, with stand-ins
for the ground control, the animals (the tile's heights) and the season, and `gpu/dig.js portDig` swaps node materials onto
what it draws: `Carve.dirtMat` and `Carve.xrayMat` (set before any region is made, so every region `Carve.rebuild` makes
carries them), the trail, the underground view's glows and fade, the specks (an unpatched Lambert lit from the
atmosphere's sun and sky, which the game's two lights carry) and the roots' strands and bulbs. Each writes out its GLSL in
the same order with the same constants: the dirt's uint hash and value noise as `Fn`s, its loop over the lights to
`lightN` written out eight times under `If`, the reversed `smoothstep(1.0, 0.7, d)` of the stones as its formula, the
glow per node slot by `textureLoad` from the client's own float texture (no sampler: it is Nearest). The underground
view's pass is the client's own `Dig.xray` called after the page's frame (`portDig`'s `draw`, guarded against its own
render): r186.1's `clearDepth()` on the canvas runs a pass with no colour attachment and the depth cleared, and
`autoClear = false` keeps the colour, so it is the game's pass as it is. One fix found by the check: `xray` sets the fade's
`aspect` (a number) inside its pass, after the page's uniform sync, so that uniform is read at the draw (`live`).

**The held state** (`gpu/gamesState.js`, `state.js prep({ games: { dig } })`): a small system written into the game's world
by the client's own `applyEvent` and `drawEvent` (nothing sent; the dig channel and the server's world untouched): a hole,
a tunnel across the view, a branch toward the eye, a coyote's pit over its far end opening it; meshed by the client's
own `Carve` and workers until nothing is pending; then `visPass`, `glowPass` (on a stand-in with the player's vole in the
tunnel), `Roots.build`, a few specks thrown from the pit, and with `xray` the underground view eased in as for a body in
the tunnel. The dump carries every drawn region's geometry, the glow slots, the dig's two uniform sets and each part's
draw state; the page gives each region to `Carve.rebuild` as one chunk's result. `gameCheck`: every part's counts, arrays,
transforms, uniforms and material state, every region's arrays, visibility, order and layers, the glow slots, `u`, `xu`
and `xk`: **same** on both backends at every pose. The dig is held with the micro patch on (the game's own ground: a
mouth's patch is meshed against the drawn ground, and with the patch turned off after, the terrain under the far lip
moves by millimetres and wins it in ragged patches on the game and not on the page; with it on, the three frames agree
at the lip). So these frames carry the micro patch's own difference ("an unmatched micro patch", module 2).

| Pose (`scratch/webgpu-port/games.sh dig home_eye`, home 4704 -5192) | Module covers | Frame, WebGPU / fallback (without it) | Its change, game / page (mean) | Over its pixels, with / without |
|---|---|---|---|---|
| the world, 5 m off (default) | 2.6% | 3.922 / 3.795 (3.940 / 3.814) | 1.793 / 1.783 | 6.04 / 6.75 |
| the underground view (`OPT='{xray:true}' SUF=_xr`) | the whole frame | 1.840 / 1.714 (4.672 / 4.464) | 36.739 / 36.734 | 1.84 / 4.67 |
| looking into the pit from 1.3 m (`PREP='{micro:true,games:{dig:{d:2,s:0.45,n:5,look:1.3}}}' SUF=_look`: the near ground's grain, stones and roof roots) | 26% | 8.123 / 8.136 (9.161 / 9.165) | 18.706 / 18.705 | 4.07 / 8.00 |

Each module raises nothing over the ground's own difference: over the pixels it touches the frames differ less with it
than without (it covers part of the micro patch), its signed difference is under 0.03 levels, and the side-by-sides agree
by eye (the carved surface, the channel, the roots on it, the pit's red bowl and the trail). Not checked on pixels: the
bulbs (none near home's start), the dens' outlines (`digDen.js`: `MeshBasicMaterial` wireframes on layer XR, converted by
three and so ending linear; key 1 underground; not ported), the player's own body in the underground view (it joins layer
XR in play; the page has no body).

## The games' overlays, part 2: the acorns and stashes (2026-12-20)

`?acorns=1` builds the client's own `AcornGame` (a stand-in vegetation with no oaks, no HUD box; nothing joined) and
`gpu/acorns.js portAcorns` swaps node materials onto its instanced meshes: the three glows (`glowMaterial`, RING or not,
the instance matrix read as columns, `smoothstep(1.0, 0.85, r)` as its formula, the RING's `pow(q, 2.0)` of a negative
`q` written `q * q`), the acorns and the carried acorns (the plain Lambert of `gpu/dig.js`: the acorns' `onBeforeCompile`
patch shrinks a nut near the eye by `NUT_NEAR.k`, which the client sets to 1 for every body, so it is the identity and
needs no export), the stash holes (a `MeshBasicMaterial`, tone mapped and encoded) and the dug marks. The labels, the full
stashes' markers and the granaries' tags are made by the client's own `label`, `marker` and `granaryLabel` when needed and
each is given a `SpriteNodeMaterial` over the same canvas at the next render, its colour encoded (they are `toneMapped:
false`).

**The held state** (`state.js prep({ games: { acorns } })`): the game's own live set and marks about the held eye
(`refresh`, `layMarks`; the AI's carried acorns as it left them), drawn as for a body that eats acorns, the stash holes
revealed; two stash holes ahead given a count by a stand-in world (one a third full, one full) and the granary tags the
game shows, all made on both sides by the client's own functions from the inputs the dump carries (`applySprites`). The
check compares every part and every sprite's text, place, size, order, material and its canvas's pixels.

| Pose (`GLQ='&date=2026-10-15' scratch/webgpu-port/games.sh acorns home_eye`) | Drawn | Covers | Its change, game / WebGPU / fallback (mean) | Change differs, WebGPU / fallback |
|---|---|---|---|---|
| home's start in October | 3,413 acorns and glows, 8 holes and rings, 20 carried, 129 marks; two granary tags and a label | 9.6% | 3.776 / 3.773 / 3.775 | 0.018 / 0.0016 |

`gameCheck` same on both backends; on the fallback the frame with the acorns differs from the game's by 0.039 (without
them 0.038), on WebGPU by the ground's own 5.37 (5.38 without). Not checked on pixels: a stash's ring and the full
marker (out of this view; drawn by the same material and sprite paths as the checked glows and tags).

## The games' overlays, part 3: the ghost roads (2026-12-20)

`?roads=1` builds the client's own `RoadsOverlay` from the tile (the same ribbons and names as the game builds at load)
and `gpu/roads.js portRoads` swaps a node material onto the ribbon (VERT's pull toward the eye, FRAG's `fwidth` hairline,
pulse and colours, normal blending, double-sided in one pass) and a `SpriteNodeMaterial` onto each name (encoded, as
`toneMapped: false`). The mesh's `onBeforeRender` (uTime from the clock) is the client's and runs on the page; held, both
sides set it aside and draw the dumped `uTime`. `releaseGeometry` drops the arrays once drawn; the group starts hidden, so
both sides still hold them when the state is taken and the check sums the positions, `aRib` and the index.

| Pose (`OPT='{t:4321.5}' scratch/webgpu-port/games.sh roads home_air`: home from 150 m, north) | Covers | Its change, game / page (mean) | Change differs, WebGPU / fallback | Over its pixels, WebGPU gt8 |
|---|---|---|---|---|
| the network to the north and its names | 2.7% | 0.200 / 0.200 | 0.026 / 0.000 | 6.2% |

`gameCheck` same on both backends; the fallback's frame is the game's to the level. On WebGPU what differs is the far
ribbons' edges, a pixel or less wide (the hairline's `fwidth` and the coverage of a sub-pixel strip), not the fill. From
home's start at eye level no road is in view (`home_eye`: nothing drawn).

## The games' overlays, part 4: the first session's columns of light (2026-12-20)

`?first=1` (the page's parameter: the game's own `?first=1` is its guide) takes the client's `Beam` class through
`FirstSession.prototype.markTree` on a stand-in (the class is not exported; no line of the client changes), and
`gpu/first.js` gives each beam the page makes a node material that writes out its shader. One fix found by the check: the
GLSL's `normalMatrix` is the model-view one, TSL's `modelNormalMatrix` the world one, so the view normal is the latter
turned by the view (the rim was a level off across each column before).

**The held state** (`state.js prep({ games: { first } })`): the three kinds of column made by the client's own `Beam` ahead
of the eye (the player's oak's, 26 m, gold, 25 m off; a body's, 60 m, amber, 50 m off; a known place's, 700 m, pale blue,
600 m off), each run by its own `update` to its want (300 steps); the dump carries each one's transform, colour, amount,
height and radius, and the page makes its own from them.

| Pose (`scratch/webgpu-port/games.sh first home_eye`) | Covers | Its change, game / WebGPU / fallback (mean) | Change differs, WebGPU / fallback |
|---|---|---|---|
| home's start, the three columns | 1.1% | 0.556 / 0.556 / 0.556 | 0.0012 / 0.0006 |

`gameCheck` same on both backends. Not checked: the beams' redraw over the spirit's view (layer 1: `spirit.js` draws it
again; the page's spirit port draws layer 1, but no pose here has both).

## The games' overlays, part 5: sight's highlighted bodies (2026-12-20)

`?highlights=1` (with `?sight=1&animals=1`) gives the senses' `Sight` the page's `Animals`. `gpu/sight.js` (additions
only) wraps its `mesh(k)`, so the clone the client makes of a species' drawn tier carries a node material,
`highlightMaterial`. That material writes out the patched silhouette shader:
- the body as the silhouette draws it (the skin's `skinBody` from `gpu/animals.js`, or the part rig's `partConsts` from
  `gpu/animalParts.js`, chosen by the program's defines);
- the intensity read from the instance matrix's element [0][3], and that element zeroed for the position;
- the output `uSoul * (vSpot * gain)`, raw;
- the client's material state (LessEqual depth, the polygon offset (-4, -8), additive).

Each frame `syncBuffers` from `gpu/animals.js` copies the clone's instance attributes (Sight.draw's copies) into the
body's interleaved buffer. Everything comes from the animals' exports, read only. The silhouette's attribute and state
lists are not exported from `gpu/animalSil.js`, so they are repeated here (two lines). One export there would remove the
repeat: `export const SIL_ATTRS = [...]` and `export const STATE = [...]` (the `const`s gain `export`). No line of the
WebGL client changes.

**The held state** (`state.js prep({ animals, senses: { sight }, games: { highlights } })`, `games.sh highlights`):
- The animals are held as `animals.sh` holds them (the skinned and rigged kinds). The senses' sight driver runs and
  holds every prey in view lit.
- The game's own `Sight.update` is then held (its loop would re-test from the moved camera and clear them).
- The dump carries each lit species' mesh: its instances, their animation attributes and the material.
- On the page, the Sight's own `mesh(k)` makes the mesh from the page's drawn tier, and the dump fills it.
- The camera goes 8 m (3 m for the quail) off a highlighted instance (`P.closeToLit`).

| Pose (`OVRJS="__p.closeToLit('<species>',d,h)" SUF=_<s> ./games.sh highlights home_south`) | Covers | Its change, game / WebGPU / fallback (mean) | Change differs, WebGPU / fallback |
|---|---|---|---|
| deer (skin), `'deer',8,1.2` | 3.1% | 0.544 / 0.543 / 0.543 | 0.011 / 0.007 |
| quail (part rig), `'quail',3,0.6` | 0.5% | 0.264 / 0.264 / 0.264 | 0.008 / 0.003 (the edges of the legs) |

`gameCheck` same on both backends (five species, 52 instances: the quail, deer, buck, brush rabbit and vole). Not
checked: a reptile's or a snake's highlight (no pose here lights one), the hero tier's highlight (`mesh(k)` clones
tier 0).

## The games' overlays, part 6: the carcass's body (2026-12-20)

The carcass is the dead animal's own instance in its species' mesh. Its phase channel carries the decay and the share
eaten as `-(1 + decay + 2 * round(fed * 15))`, and `gpu/animals.js` already reads that channel through `skinBody`
(`DECAY_BODY`: the sag, the bloat and the colour). So nothing was ported; what was missing was a held pose with a
carcass in the animals' dump. `games.sh carcass` is that pose:
- Before the settle, the nearest deer is killed by the client's own `Animals.kill`, with a stand-in killer
  `{ code: 'harness' }` (it reads `by.code`).
- 5 s later the client's own debugging hook `Carrion.age(h)` moves the page's carrion clock 10 h on. The record is the
  shared world's, so its own `born` and `eaten` were overwritten when set directly.
- The settle runs the fall, and the client's Carrion sets the body's decay from the record.
- The animals are then held as `animals.sh` holds them, and the camera goes 5 m off the body (`P.closeToDead`).

The figures are the animals' change (`noAnimals`), which at this pose is mostly the two bodies on the ground (the one
killed and a second dead deer already there).

| Pose (`./games.sh carcass home_south`) | Covers | Its change, game / WebGPU / fallback (mean) | Change differs, WebGPU / fallback |
|---|---|---|---|
| two deer carcasses, decay 0.28 (phase -1.276, -1.279) | 1.1% | 0.563 / 0.563 / 0.563 | 0.047 / 0.0009 |

`animalCheck` same on both backends (52 meshes, 549 instances, kinds, geometry, records and live rows). On WebGPU the
change's difference is the ground behind the bodies (the reading rule in "decisions": the picture decides). The frame's
1.4 is the ground's micro grain, the same without the animals. Not checked:
- the share eaten (the world's record resets `eaten`; the client has no local hook for it);
- a late stage (aged 30 h the body dried, 0.84; aged 72 h it went to bones and the body was ended: the bones are the
  senses' carrion, checked there);
- a carcass of a part-rig body.

## Module 10, part 8: the player's body, the held state (2026-12-20)

**The state.** `client/src/gpu/playerState.js` (imported by both sides): `playerBody(W)` (the ground control's body when
it is on), `playerState(body, head)` (the model's name, the instance matrix, `aAnim`, `aAnim2`, `aClip`, `aBend`, the
look's `uHeadYaw`, a snake's 82-float path, the leg engine's live row, the hero's shells, and their sums),
`buildPlayer` (the page's body made by the client's own `GroundControl.prototype.meshFor`, called on a stand-in holding
the fields it reads: the animals, the atmosphere, the look's `{ value }`, the scene; for a hero species it waits for
`heroPlayer`'s swap), `applyPlayer`, `playerSums`, `playerCheck`. `state.js` `prep({ animals, player: true })`
(additive) moves the body into the held scene and keeps its caster (cascade 0); the dump's `animals.player`;
`P.noPlayer()`. On the page (`gpu/player.js` `holdPlayer`, called from the animals' block of `applyState`), the body sits
in a group of its own; `portAnimals` gained `models` (the body's model by mesh: the body is no tier) and `roots` (its
group, for the caster seam). `__wg.animalCheck.player` is `{ kind, ported, shells, records }`; `__wg.noPlayer()`.

**The harness.** `scratch/webgpu-port/player.sh <pose...>`: the game in a body by `?as=<short>` (if that gives up,
`playable.js` `playAs` again with a 5 minute timeout), placed by `__h.eye`, left to run with its own chase camera, the
camera then turned round the body (`flight.orbitYaw`, a pose behind and beside it), held and dumped; the page by
`compare.sh` with `SKIPGL=1` on both backends; the body's change by `treedelta.py` and by `own.py` (the two changes over
the pixels the game's own change touches: the body's pixels). `HEAD=` sets the look's yaw as the game is held, `ACT=` runs
an expression before the settle (keys held for a crawl), and the raven's two poses put it perched (`flight.settleOn`) or
flying from 30 m (`flight.reset`).

**What draws now.** Every piece is behind `?animals=1` and the page's player block (drawn only when a dump carries
`animals.player`); no new parameter.
- `PLAYER_HEAD` (the look's head turn): `gpu/animals.js` `playerHead(K, src)` reads the compiled program's `uHeadYaw`
  `{ value }`; the skin body adds it to the head's yaw (`SKIN_HEAD`), the part rig turns the head by it before the rig's
  bob (`gpu/animalParts.js`), and the hero tier takes both (`gpu/animalHero.js`).
- `HERO_SHELLS` (the hero's fur): WebGPU has no instance divisor, so the shell mesh draws from a stand-in
  (`gpu/animalHero.js` `shellProxy`) holding the shell's vertex attributes and 32 copies of the body's one instance
  (matrix, `aAnim`, `aAnim2`, `aClip`, `aBend`), copied before each render (`syncShells`, from the port's `sync`); the
  layer is `instanceIndex`, the count the client's `shell.count`. Transparent, no depth write, one pass; the strands
  as `HERO_FUR_FRAG`; the shells' sun has the cloud and no cascaded shadow, as the GLSL's.
- `SN_PATH` (the player's snake lies along the path its head crawled): the 41 headings and heights as a uniform array
  (`gpu/animalReptiles.js` `snPathNode`, copied from the client's `{ value }` before each render by `syncSnPaths`), in
  `snTheta`, the curve not re-centred, and the heights added in place of the ground's sag; the depth twin the same.
- The raven (`gpu/ravenState.js`, `gpu/lambert.js`): raven.js's own `Raven` built on the page on a stand-in flight body;
  the dump carries the flight body's world matrix, the model group's tilt, every bone's local transform (the mixer is not
  run on the page), the opacities and the ground raven's instance. The flying model's meshes go on `lambertNodeMaterial`
  (atmosphere.js `patchLambert` as a node material: three's own skinning, instancing, colour, map, vertex colours and
  alpha hash; the sun and hemisphere light, the cloud and cascades on the sun, the haze); their caster stays the game's
  simple depth. The ground raven goes through the animals' port (a textured part rig with the head).
- Not done: `SN_HOOD` (the hooded display: still refused, the body hidden and reported) and `closeLife.js` on the page
  (`lambertNodeMaterial` takes an instanced mesh, but the page has no close layer to put it on: it follows the near trees,
  which are the whole-page lane's). The alpha hash's grain during a swap is three's node hash, not the GLSL's.

**The checks.** One dumped state each; "fallback" and "WebGPU" are the page's body change against the game's, over the
pixels the game's own change touches (`own.py`: mean absolute difference in 8-bit levels, the share over 8, the signed
mean per channel). Records are `playerCheck`/`ravenCheck` (every sum the same).

| pose | record (both) | share of frame | fallback | WebGPU |
|---|---|---|---|---|
| puma at Lamar, lying, behind-beside (hero, shells on) | same | 2.3 % | 0.000, 0, 0 | 2.01, 6.5 %, +0.07 |
| puma, look turned 0.7 rad (`HEAD=0.7`) | same | 2.3 % | 0.000, 0, 0 | 2.15, 7.1 %, +0.06 |
| ground squirrel at home (part rig, `HEAD=0.5`) | same | 1.5 % | 1.05, 2.0 %, -0.11 | 2.42, 7.2 %, -0.08 |
| coyote at home (skin, `HEAD=0.5`) | same | 2.2 % | 0.19, 0.3 %, +0.01 | 1.06, 3.1 %, +0.01 |
| garter snake at Lamar in July, after a crawl and a turn (`SN_PATH`) | same | 3.8 % | 0.000, 0, 0 | 4.40, 14 %, -0.03 |
| raven at home, perched (ground raven, `HEAD=0.5`) | same | 0.8 % | 0.000, 0, 0 | 0.68, 2.0 %, +0.02 |
| raven at home, flying (skinned, Lambert) | same | 0.3 % | 0.42, 1.4 %, 0.00 | 1.44, 5.7 %, +0.08 |

Each side-by-side looked at (game, WebGPU, fallback, the game against WebGPU x4: `scratch/webgpu-port/captures/player_*.jpg`):
the same body, pose, head and fur on all three; WebGPU's difference is the outline and facet-edge grain the other ported
animals show, the snake's also the ground's grain under it. The rodent's and the coyote's fallback residue sits on facet
edges (the class the herds' fallback shows); the flying raven's on its wing tips. Before the shells were ported the puma's
fallback was 0.24 levels over the body, +0.2 signed: the missing fur.

```
export CDP_PORT=9389 PORT=8796 OUT=<scratch>/cmp
KINDS="['skin','planar','rig','part','planarPart','hero','reptile','snake']"   # player.sh's default
scratch/webgpu-port/player.sh lamar_lion
HEAD=0.7 scratch/webgpu-port/player.sh lamar_lion
HEAD=0.5 scratch/webgpu-port/player.sh home_rodent home_coyote
ACT="const k = __we.flight.keys; k.add('KeyW'); setTimeout(() => k.add('KeyA'), 2500); setTimeout(() => k.delete('KeyA'), 4500); setTimeout(() => k.clear(), 7000); 'go'" SETTLE=10 scratch/webgpu-port/player.sh lamar_snake
HEAD=0.5 scratch/webgpu-port/player.sh home_raven
SETTLE=4 scratch/webgpu-port/player.sh home_ravenfly
```
No WebGL-client line changed (everything under `client/src/gpu/` and `scratch/`). Frame times not taken.

### The orchestrator's check of the player's body and the rings' reptiles (2026-12-20, at the merge)

The merge took no overlap by hand. No file under `client/` outside `client/src/gpu/` in the diff; the eleven changed or
new modules and `state.js` pass the ES-module syntax check; the 506 unit tests pass on the staged merge (full log
read). `player.sh` headless on my own Chrome, two lanes running (no times taken), with bodies the lane did not run and
places of my own; the page's record `same` on both backends at each:

| The player as | Kind, share of the frame | Fallback (`gl=1`): over the body's own pixels | WebGPU: over the body's own pixels |
|---|---|---|---|
| a wolf at Lamar, December, (6700, -4700), `HEAD=0.4`, the camera turned 2.2 | hero, shells on, 2.6 % | 0.002, none over 8 | 2.2, 7 % over 8, mean +0.03 to +0.10 |
| a deer at home, December, (2500, -6700), turned -0.8 | skin, 1.3 % | 0.043, 0.07 % over 8 | 0.99, 3.5 % over 8, no shift |
| a raven on the ground at home, December, (4650, -5250), `HEAD=0.5`, turned 1.6 | raven, 0.7 % | 0.064, 0.02 % over 8 | 7.8, 44 % over 8, no shift |
| a fence lizard at home, July, (5716, -6200), turned 1.6 | reptile, 0.17 % | **5.0, 22 % over 8, max 87** | 7.7, 32 % over 8 |

By eye the wolf with its fur, the deer and the raven are the game's (capture
`scratch/webgpu-port/captures/player_lamar_wolf_orchestrator.jpg`). How to read the WebGPU column: the body's change is
the frame with the body less the frame without it, so where the frames with the body agree and the ground behind it
does not (the eye-level ground's speckle with the micro patch: 4.4 levels over the whole frame at the raven's height,
the largest yet), the figure carries the ground's difference, not the body's. In the raven's difference picture the
body is black and the ground is not.

**One real difference, not the lane's to have known: the player's lizard on the fallback.** The lane's poses list a
lizard but its table has none. At mine the fallback, exact for every other body, differs by 5 levels over the
lizard's pixels, along the whole body, legs and tail (`player_home_lizard_fallback_orchestrator.png`: game | fallback |
difference, enlarged). The shape and pose look the same, so it reads as an offset of about a pixel or a term of the
pose that the held state does not carry. Not traced; sent back to the lane.

**The rings.** `title.sh chosen` at home with nothing hidden: 83 of 83 drawn, the waiting list empty, `titleCheck`
`same`; the fallback 0.001 over the frame (max 41), WebGPU 0.20 (edges and facet seams).

Not re-run by me: the lane's own poses, the snake's path, the raven flying, Lamar's rings.

## The start screen, part 6: the rings' reptiles and snakes (2026-12-20)

**The port.** `gpu/bodyRing.js` now hands the rings' bodies of kinds `reptile` and `snake` to `portAnimals` as it does
`rig` and `part` (`kinds: ['skin', 'rig', 'part', 'reptile', 'snake']`): `partMaterial`'s vertex stage with module 10
part 6's bodies (`gpu/animalReptiles.js` `reptileBody` with `reptileColor` in the vertex stage, `snakeBody`), the rings'
own fragment after it, unchanged (the reptile's colour is a vertex term, so the rings' flat Lambert reads it through
`vColor` as the GL program does). `titleState.js` `portedOnRings` follows `partConsts`: the reptile and snake kinds
count, the snake's body (`RIG_SNAKE`) is a body, and what stays left out is `ANIM_SKIN`, `ANIM_ANTLER`,
`PLAYER_HEAD`, `SN_PATH`, `SN_HOOD` and `HERO` on the part path (none on the rings at home or Lamar). New `PARTS=`:
`reptilebodies`, `snakebodies`.

**The check** (`TILE=<tile> PARTS="reptilebodies snakebodies" ./title.sh chosen`, nothing hidden; `titleCheck`
uniforms, records, state `same` and pictures `same (118)` on both backends at both tiles; frame `compare.py` mad (max);
each kind's change compared over the pixels the game's own change touches, mad, share over 8, signed):

| Tile | Drawn | Fallback: frame | WebGPU: frame | The reptiles (share of the frame): fallback; WebGPU | The snake: fallback; WebGPU |
|---|---|---|---|---|---|
| home `utm10n_680_4280` | 83 of 83 (60 rig, 10 skin, 7 reptile, 6 part) | 0.001 (max 29) | 0.203 (max 113) | 0.20 %: 0.008, 0.0004, ~0; 3.8, 21 %, -0.03 | none on the rings |
| Lamar `utm12n_557_4964` | 74 of 74 (52 rig, 15 skin, 3 reptile, 1 snake, 3 part) | 0.001 (max 54) | 0.197 (max 144) | 0.06 %: 0.004, 0, ~0; 5.6, 27 %, +0.05 | 0.03 %: 0.002, 0, ~0; 8.9, 30 %, +0.06 |

Before, nothing hidden, the fallback read 0.069 (home) and 0.034 (Lamar) over the frame: those were the missing
reptiles. Now it is the game's to single pixels and WebGPU shows the other bodies' edge and facet class, with no
shift. (Over the pixels either renderer's change touches, `treedelta.py` reads WebGPU's touched share larger than the
game's at Lamar, 0.17 % against 0.06 %: those extra pixels are on other animals' edges, which on WebGPU differ between
two captures of the same held state. They are not the reptiles.) By eye the salamander, frog, toad and garter snake are the
game's: `scratch/webgpu-port/captures/title_lamar_chosen_reptiles.jpg` (game | WebGPU | difference, cropped).

**The game unchanged**: no WebGL-client line changed (`client/src/gpu/bodyRing.js` and `titleState.js` only).

## The senses' overlays: the stock, taken first (2026-12-20)

Read from `client/src/scent.js`, `sniffWave.js`, `forage.js`, `quarry.js`, `sight.js`, `carrion.js` and their callers in
`client/src/main.js` (built after the hunt, updated in the frame loop while the player is in a body). Each is a CPU
module that writes a few small arrays and `{ value }` uniforms every frame and draws them with one to three objects of
its own; what it draws depends on the player's body, what that body smells, sees, hunts or eats, and the time.

| Module | What it draws | When a player sees it | Objects, materials | Uniforms | Attributes (per point or instance) | WebGL-only |
|---|---|---|---|---|---|---|
| `scent.js` `Scent` | the smell wisps: up to 24 strands of 20 soft motes on a ring round the head, toward each smelled source, in its rarity colour (a plant's in the forage glow's) | every body that smells (`update` from the walkers', fliers' and the squirrel's loops): a new scent fades in for 4 s; the sniff (L, its slot, the canids' and lion's E) shows every one | one `Points` (480), `ShaderMaterial` (17 GLSL lines), no depth test or write, custom blend (One, OneMinusSrcAlpha; alpha Zero, One), renderOrder 30, raw output (no tone map, no encode) | `uScale` (the drawing buffer's height over the view's at 1 m), `uOn` | `position`, `aCol` (rgb), `aSize` (m) | `gl_PointSize` (clamped 3-96 px) and `gl_PointCoord`; `onBeforeRender` turns `uOn` off when no body has updated it for 1 s (stale) |
| `sniffWave.js` `SniffWave` | the sniff's shockwave: every edible thing in reach pulses once (a soul's core and bubble) as a ring runs out over 2.2 s; the ring itself a faint line on the ground | the moment a sniff starts, in any body that smells | instanced quads (`PlaneGeometry` 2x2, up to 384), `ShaderMaterial` (22 lines), additive, no depth test, renderOrder 10; the ring a `LineLoop` of 96 points with `LineBasicMaterial` (additive, opacity fading out, not tone mapped, sRGB encoded) | `uTime`, `uFlash`, `uBubble`, `uBubbleA`; the ring's colour and opacity | `aPos`, `aCol` (rgb, brightness), `aSz` (size, the pulse's start); the ring's `position` | WebGPU refuses `LineLoop` (three r186.1: "Objects of type THREE.LineLoop are not supported"); `LineBasicMaterial` would convert by itself but end in the page's linear output, not the encode the game gives it |
| `forage.js` `Forage` | the forager's food: pools of warm light on the ground under each near 3D food shrub within the body's sight (R 1.5-22 m), pulsing, dimmer when fed; also the glow it writes into the forbs' and the shrub field's uniforms (`glow`, `glowSp`, `glowFh`, `glowKind`, `glowCol`) | a body whose species eats plants this season (the coyote's berries in winter, the deer's browse), above ground | instanced quads (up to 48), `ShaderMaterial` (21 lines), additive, double-sided, polygon offset (-2, -4), depth tested, renderOrder 3, tone mapped and encoded | `glow` (body x, z, radius, gain), `glowCol`, the atmosphere's `sunLight`, `ambientSky` | `iPos` (x y z, radius) | the `ShaderMaterial` only. The glow on the herbs and shrubs is already on the page: `gpu/forbs.js` and `gpu/shrubfield.js` read those uniforms, and the forbs' dump carries them |
| `quarry.js` `Quarry` | the selected target's ring: on the ground's slope under it (level under a flier), in its species' colour (a plant's warm), bright and pulsing while the line of sight is open, dim when not | Tab or a click on a lit prey animal (a hunting body), any animal (the spirit), a food plant (a plant eater) | one `Mesh` (a 2x2 plane laid flat), `ShaderMaterial` (9 lines), additive, no depth test, renderOrder 12, raw output | `uCol`, `uK` (bright or dim), `uT` (the pulse's phase) | none (the mesh's position, slope quaternion and scale) | the `ShaderMaterial` only |
| `sight.js` `Sight` | the predator's lit prey and the animals that see the player: each body drawn again lit in its rarity colour (the visible surface only, additive); a lit prey's far mark, a dot with a bright heart, and over it the spirit's soul column as a spike (one per group) | a body that hunts or is hunted, prey in the camera's view with the line of sight open; the marks from 18 m out | per species an `InstancedMesh` (up to 32) on the animals' silhouette twin patched by string (`animalSilhouetteMaterial`, its depth test turned to LessEqual, polygon offset (-4, -8), the intensity read from the instance matrix's element [3] and zeroed); the marks one `Points` (up to 96, 9 lines), additive, no depth test, renderOrder 12; the spikes the soul columns (`spirit.js soulColumnMaterial`, up to 96), renderOrder 11 | marks: `uPx` (16 CSS px times the pixel ratio, at most 2), `uView` (the render scale), `uHaloA`, `uHaloIn`, `uCoreR`, `uCoreA`; spikes: `uAmt`, `uSize`, `uLum`; highlights: `uSoul`, `uSilFade` and the skin uniforms | marks: `position`, `aCol` (rgba), `aSize`; spikes: `aPos`, `aColor`, `aH`; highlights: the species' mesh attributes and its `aAnim`, `aAnim2`, `aClip`, `aBend` copied per lit body | `gl_PointSize`/`gl_PointCoord` (the marks); `onBeforeRender` on the marks (the render scale); the highlight's shader made by string replacement of the animals' GLSL, which has no WebGPU form outside the animals' own node materials |
| `carrion.js` `Carrion` | Scavenge: a pool of warm light under each carcass for a carrion eater (flat near, a beacon facing the eye from 60-300 m on), and the pale bones a carcass leaves at the end | a scavenger's body (the coyote, the bear, the raven, the vulture; the lion at its own kill) within its sight of a carcass; the bones for everyone | halos: instanced quads (up to 32), `ShaderMaterial`, additive, double-sided, polygon offset (-2, -4), renderOrder 3, tone mapped and encoded; bones: one instanced box geometry (up to 48), `ShaderMaterial`, normal blending (transparent), depth written, tone mapped and encoded (41 lines together) | halos: `glowCol`, `sunLight`, `ambientSky`; bones: `sunDir`, `sunLight`, `ambientSky` | halos: `iPos` (x y z, radius), `iGain`; bones: `iPos` (x y z, scale), `iRot` (yaw, fade) | the `ShaderMaterial`s only. The carcass itself (its stages on the dead body) is the animals' material (`DECAY_*`, already in `gpu/animals.js` skinBody): not this lane's |

**What a held frame needs.** Every one of them draws from its own arrays and uniforms, which its CPU writes from the
player's body (scent, sniff, forage, sight, quarry, carrion all need the player in a body: the game's `?as=coyote`, which
smells, hunts, forages in winter and scavenges), from what it smells or sees (the animals' list, the wind, the near
plants, the canopy), from the sniff's start and the wave's phase, and from time (the motes' sway, the pulses, the rings'
throb, a carcass's stage from the clock). The WebGPU page has no player body and no AI that would produce any of that,
and the other lane's player-body work is not on the page. So the held state is the modules' draw state, as the weather
lane held `Precip`: in the game (`state.js`, `prep({ senses: { scent: true, ... } })`) the module's own update is run
with the player as the coyote at the pose (the sniff started, the wave run to its phase, a target selected, the sight's
holds kept on its lit prey, a carcass and a heap of bones made ahead of the eye by the client's own `make` and drawn by
its own `update` and `placeHalos`), its objects moved into the held scene, and its draw state dumped: per drawn object
its visibility, render order, transform, count (instances or draw range), every attribute array and every uniform, and
the client material's own state (its type, blending, depth flags, side). The page builds the client's own class (each
constructor with stand-ins for the body, the animals and the needs, none of which it reads at construction), swaps node
materials on (the points and the line loop drawn by children of their own, the client's objects keeping their place,
order and visibility), puts the dumped state into the class's own arrays and uniforms, and checks it (`senseCheck`).
The `onBeforeRender` hooks that would turn the held wisps dark (no update for a second) or reset the marks' scale are
set aside on both sides while held, and the value they would leave is carried in the dump.

**Plan.** One file per module under `client/src/gpu/` (`scent.js`, `sniffWave.js`, `forage.js`, `quarry.js`, `sight.js`,
`carrion.js`) with the materials in TSL and a `portX(instance)` that swaps them on; `gpu/sensesState.js` (imported by both
sides) for the dump, apply and check. The page: `?scent=1`, `?sniff=1`, `?forage=1`, `?quarry=1`, `?sight=1`,
`?carrion=1`, one block in `gpu/main.js`. Harness: `scratch/webgpu-port/senses.sh <module> [pose...]`, the pattern of
`cover.sh`. Order: scent and the sniff's wave first, then forage, quarry, sight (its marks and spikes; the highlight on
the animals' twin only with `?animals=1`, the animals' own body paths), carrion. No line of the WebGL client is planned to
change.

## The senses' overlays, part 1: the smell wisps and the sniff's wave (2026-12-20)

**What is drawn.** `client/webgpu.html?scent=1` builds the client's own `Scent` and `?sniff=1` its own `SniffWave` on the
page's scene and camera (the block before 'ready' in `gpu/main.js`, one for all six modules; the constructors get
stand-ins for the body, the animals and the needs). `gpu/scent.js` `wispMaterial` is `VERT` and `FRAG` in TSL;
`pointQuads` draws the `Points` as one instanced quad a point over the client's own `position`, `aCol` and `aSize`
arrays (as the weather's drops and the spirit's mist), the corner moved half the GLSL's `gl_PointSize` (clamped 3-96 px)
in drawing-buffer pixels about the clip position, `gl_PointCoord` a varying, nothing clipped by the centre; the quads are
a child of the `Points`, which keeps its order and visibility on a material that draws nothing, and the quads' draw
calls the `Points`' own `onBeforeRender`. The blend is the client's (One, OneMinusSrcAlpha; alpha Zero, One), copied
from its material. `gpu/sniffWave.js` `pulseMaterial` is the pulses' `ShaderMaterial` on the client's own instanced
quads; the ring is drawn by a child `Line` over the loop's 96 points and the first again (WebGPU will not draw a
`LineLoop`), on `ringMaterial`: `vec4(diffuse, opacity)` with the sRGB encode, as three's `LineBasicMaterial` compiles
in the game (its own conversion would end in the page's linear output).

**The state.** `gpu/sensesState.js` (both sides): `senseParts` lists each module's drawn objects with the client's own
material and the attributes it writes; `senseState` dumps per part the visibility, render order, transform, count,
every attribute array, every uniform and the material's props; `applySense` puts them into the page's instance;
`senseCheck` compares per part every sum (counts, attribute checksums, uniforms, props, and the client material's type,
blending, depth flags, side and offset) with the game's; `holdSense` sets aside the wisps' staleness hook (no update for
a second turns `uOn` off) on both sides while held. `state.js` `prep({ senses: { scent: true } })` holds the sniff on
and runs `Scent.update` for 2 s at the pose (every source in reach, new strands faded in); `{ sniff: { phase } }`
starts the sniff and runs `SniffWave.update` for `phase` s (default 1.2: the ring partway out, the near pulses lit).
`senses.sh <module> [pose...]` (`OPT=` the module's options). The player is the coyote (`load.sh`), settled 25 s at the
pose so its nose has its sources.

**The check** (`senseCheck` `same` for every part on both backends at every pose below; the uniforms the page's own
instance held before the apply differed in the per-frame ones only: `uScale`, `uOn`, `uTime`. The module's change by
`treedelta.py`: its pixels, then touched_mad, touched over 8, touched_signed; the frame by `compare.py` mad):

| Pose (the coyote's chase camera) | Drawn | Its pixels | Fallback (`&gl=1`): frame; its change | WebGPU: frame; its change |
|---|---|---|---|---|
| home start (4704, -5192), facing north, December: the wisps | 22 strands lit (all 24 slots drawn, 480 motes) | 0.71 % | 0.023; 0.18, 0.01 %, -0.01 | 3.12 (the ground's eye-level grain); 3.06, 16 %, -0.12 |
| Lamar start (5221, -4839), facing north, December: the wisps | 22 strands lit | 0.53 % | 0.0009 over the frame; 0.16, 0, -0.01 | 1.00, 3.4 %, -0.01 |
| home start, the wave at 1.2 s | 216 pulses (plants and prey), the ring | 38.7 % | 0.026; 0.000 (max 1) | 3.97; 0.03, 0.17 %, ~0 |
| Lamar start, the wave at 0.5 s | no pulses (nothing the coyote eats in reach there), the ring | 0.14 % | 0.000 (max 3) | 0.51, 3.5 %, ~0 |

The fallback draws the game's wisps, pulses and ring to a level or two on single pixels. On WebGPU the wisps' shape and
colour are the game's (by eye, `scent_crop`: the same strands, the difference panel darker under them than around);
their touched figure at home is the ground's own eye-level WebGPU grain (the "Next" item, 3.1 levels over this frame)
showing through, since a mote dims the ground under it by its alpha: the change is `a * ground` there, and the signed
mean stays within 0.12. The pulses are the game's to the last level (additive, no ground in them); the ring's few
pixels differ on the line's edge (a one-pixel line under MSAA). The game unchanged: no WebGL-client line changed.

## The senses' overlays, part 2: forage, quarry, sight and carrion (2026-12-20)

**What is drawn.** The same block builds the client's own `Forage` (`?forage=1`), `Quarry` (`?quarry=1`), `Sight`
(`?sight=1`) and `Carrion` (`?carrion=1`). `gpu/forage.js` writes out the halos' shader (the pool of light under each
near 3D food shrub; its `poolLight` fragment is the carrion halo's too), tone mapped and encoded as the GLSL's includes
do, the atmosphere's lights read through `gpu/shared.js`; the glow forage writes into the herbs' and the shrub field's
uniforms is drawn by their own ports. `gpu/quarry.js` writes out the ring (additive, no depth test, raw). `gpu/sight.js`
draws the far marks as quads (`pointQuads`, the GLSL's `gl_PointSize` unclamped), their two reversed smoothsteps written
as GLSL's formula (WGSL leaves `smoothstep` with the edges reversed undefined), and the spikes on the spirit's column
material (`gpu/spirit.js columnMaterial`). `gpu/carrion.js` writes out the halo (the pool turned to face the eye from 60
to 300 m, right and up from the view matrix's rows) and the bones (the box geometry turned by the yaw, lit as the
Lambert ground, faded by alpha). Not drawn here: sight's highlighted bodies (an `InstancedMesh` a species on the
animals' silhouette material, string-patched; they wait on the animals' port) and the carcass's body itself (the
animals' material, the animals' lane).

**The state.** `state.js` drives each module's own update at the pose (`OPT=` its options): forage its update and
`placeHalos`; quarry `select` on the most central lit prey, else the nearest animal on the screen, then `place`
(`{t}` the pulse); sight its update with every prey in view and in range held spotted (`{s}` s, default 1); carrion
`make` two records of the nearest animal's species ahead of the eye (a fresh one `d` m out, default 7; one with no
meat left, bones, `d2` m out, default 10), its update and `placeHalos`. The dump carries a note of what was driven
(counts and a distance, nothing else), which `senses.sh` prints. `senses.sh` now leaves the animals channel before the
settle by default (`PRE=`, as `animals.sh`), so the game hosts its animals (a mirror has none); part 1's figures were
taken before that default and had no need of it. `sensedelta.py` (new): over the pixels an overlay touches, the frame
difference with it and without it, since an overlay that covers the ground (the wisps' dimming, the bones) carries the
ground's own WebGPU grain into `treedelta.py`'s figures.

**The check** (`senseCheck` `same` for every part on both backends at every pose; the module's change by
`treedelta.py`: touched_mad, touched over 8, max):

| Pose (the coyote) | Drawn | Its pixels | Fallback | WebGPU |
|---|---|---|---|---|
| forage, home, three metres south of a toyon (4520, -5279), facing it | 1 halo | 3.9 % | 0.067, 0.35 %, 46 | the same figures |
| quarry, home start facing south (`home_south`), pulse 0 | the ring, 39 m off | 564 px | ~0, max 1 | 0.46, 1.6 % (9 px), 46 |
| quarry, Lamar start | the ring, 228 m off | 87 px | 0.15, 0, 4 | 0.07, 0, 1 (too small to count) |
| sight, `home_south` | 53 marks, 22 spikes | 0.68 % | 0.07, 0, 7 | 0.12, 0.31 %, 38 |
| sight, Lamar start | 9 marks, 2 spikes | 0.11 % | 0, 0, 2 | 0.03, 0, 5 |
| carrion, `home_south`, `OPT='{d:50,d2:8}'` | 1 halo (46 m), 1 set of bones (5 m) | 693 px | 0.017, 0.15 %, 12 | 8.3 by treedelta; by sensedelta 6.2 with, 3.9 without |

By eye (each side by side looked at): the forage pool is the game's, the difference on both backends a thin line where
the flat disc meets the rising ground (307 px: the depth test against the slope with the material's polygon offset,
which both of the page's backends apply otherwise than WebGL; the pool's light itself matches). The quarry ring, the
marks and the spikes are the game's but for single pixels on their edges. The bones are the game's on their solid
pixels; their touched figure is the ground's grain showing in the gaps between the ribs and on their edges. The game
unchanged: no WebGL-client line changed.

### The orchestrator's check of the senses' overlays (2026-12-20, at the merge)

Three overlaps at the merge (this document's sections, the decisions' tail, and `state.js`, where two lanes had
appended before one closing brace), both sides kept. No file under `client/` outside `client/src/gpu/` in the diff; the
seven new modules, the merged `gpu/main.js` and `state.js` pass the ES-module syntax check; the 506 unit tests pass on
the staged merge (full log read). `senses.sh` headless on my own Chrome, two lanes running (no times taken); `senseCheck`
parts `same` on both backends at each:

| Module, pose (the player a coyote) | Drawn | Its share of the frame | Fallback (`gl=1`): over its pixels | WebGPU: over its pixels |
|---|---|---|---|---|
| scent, home, eye level at (2500, -6700), yaw 1.0 | 22 strands | 0.83 % | 0.14, none over 8, max 4 | 0.27 |
| scent, Lamar, at (2420, -7790) | 22 strands | 0.54 % | 0.14, max 4 | 1.9 (the ground under the wisps differs by 3.0 without them) |
| sniff, home, at (2500, -6700), `{phase:0.3}` | 358 pulses, the ring | 99.8 % | 0.000, max 1 | 0.009 |
| quarry, Lamar, at (2420, -7790), `{t:0}`, the target 39 m off | the ring | 150 px | 1.3, 1.3 % over 8 (max 51) | 1.4 |
| sight, home, at (4690, -5200), yaw 2.6 | 32 marks, 15 spikes | 0.76 % | 0.022, max 5 | 0.07 |
| carrion, home, at (2500, -6700), `{d:30,d2:8}` | 1 halo, 1 set of bones | 689 px | 0.59, 2.5 % over 8 (max 55) | 4.7, 22 % over 8 (the ground in the rib gaps, as the lane wrote) |
| forage, the lane's own `home_shrub` | 1 halo | 5.7 % | 0.09, 0.4 % over 8 (max 78: the line where the pool meets the slope) | 0.012 |

By eye the wisps and the wave are the game's (captures `scratch/webgpu-port/captures/senses_home_scent_orchestrator.jpg`,
`senses_home_sniff_orchestrator.jpg`). Forage is the one module not checked at a pose of my own: two poses of mine
(home (4650, -5250) and (4530, -5270)) drew no halo, so I reproduced the lane's pose on main. A first sight pose at
Lamar's herd drew no mark (the harness leaves the animals' channel) and is not counted.

Not re-run by me: the lane's other poses, `sensedelta.py`'s split for the bones, anything at Lamar but scent and quarry.

## The whole page in one frame (2026-12-20)

Every ported module had been checked alone, each against a game frame holding that module and the terrain. This lane
holds them all at once: one game state with every module's prep option on, dumped once, and the page with every
parameter on applying that one dump, on WebGPU and on its WebGL2 fallback.

**The harness.** `scratch/webgpu-port/whole.sh [pose ...]` (README). The game side (`whole_gl.js`, after `state.js`)
preps `{ shadows, trees: 'all', mid, far: 'all', farCasters, close, shrubs, shrubCasters, grass: { shells, cards,
blades, sheets }, rocks, rockCasters, water, animals: { kinds: all eight }, forbs, emergents, litter, fruit, weather,
trails, spirit }` (the spirit only from the air), dumps, captures, then captures the frame without each module in turn
(its objects hidden in the held scene, the cascades redrawn after a caster, `P.spirit` cleared for the spirit's view).
The page (`client/webgpu.html?trees=all&mid=draw&far=all&close=1&shrubs=1&grass=1&rocks=1&water=1&animals=1&forbs=1&emergents=1&litter=1&fruit=1&weather=1&trails=1&asil=1`,
`&spirit=1` from the air, the dump's date) applies the one dump, and `whole_wg.js` reduces every module's check record
to `same` or the entries that differ, then captures the same frames without each module. `whole.py` prints, per backend,
the whole frame against the game's (mean absolute difference, share of pixels over 8, max) and per module the frame
without it and the module's own change (the pixels it covers and how its change differs between the two sides,
`treedelta.py`'s numbers). A difference that goes when one module is left out of both sides is that module's.
Options: `GLQ='&date=2026-07-15'`, `HIDE=`, `MODS=`, `NOMODS=`, `KINDS`, `MICRO=1`, `BODY=`, `TAG=`, `NOTIME=` (empty:
the game's and the page's wall time and the page's span, indicative only), and for the leaf level `LEAVES=1`,
`ONLY=trees`, `TREE=<species>:<metres>` (below). The eye poses move the body before the prep (`treepose.js`
`__animalPose`: d m from the nearest herd animal, facing it) so every module settles about the same place.

Command lines (PORT, CDP_PORT and OUT default to this lane's 8798, 9392 and its scratch folder):

    ./whole.sh home_start lamar_start
    GLQ='&date=2026-07-15' ./whole.sh home_start lamar_start
    GLQ='&date=2026-07-15' LEAVES=1 ./whole.sh home_eye lamar_eye

**Records.** At all six poses every record is `same` (trees with every species' near, mid and close sets and the far
tier, shrubs, twigs, grass, rocks, water, animals, emergents, litter, spirit, weather, trails, and at eye level fruit and
the leaf level) except two that are not differences in the frame:
- forbs `u`: `glowCol` (the page's default `[1, 0.76, 0.34]`, the game's `[1, 0.66, 0.24]`) and at eye level `glow`.
  The game's `forage.js` (the senses lane, not on the page) writes the forbs' glow colour and the forager's glow ring;
  the page records its uniforms before it sets the dumped values, so the frame draws the game's. Informational.
- fruit `key` from the air: the page's `applyFruit` sets the key (`spirit:winter:false`), the game had never drawn fruit
  there (`null`); no fruit is drawn from the air on either side.

**Interplay faults found and fixed (`gpu/main.js`, the litter block's `applyLitter`).** (1) The litter's own check was
skipped whenever the page planted trees (it compared the page's tree list only when the page had none); it now records
whether the page's near plants equal the dump's (`pagePlants`) and checks the litter against the dumped plants in every
case. (2) From the air the body's scale is the spirit's, past the litter's 0.6, so the game draws none while the page's
litter meshes keep what its free frames filled before the dump: `ring` and `instances` were reported as differing
though both draw nothing. With the litter hidden on both sides the record now says so (`drawn: 'none (hidden on
both)'`) instead of comparing stale meshes. No fault was found in another lane's file.

**The frames** (mean absolute difference over the frame, 0-255; WebGPU / the fallback):

| pose | frame | where the rest is |
|---|---|---|
| home_start, 20 Dec | 0.051 / 0.001 | WebGPU: the trees (without them 0.015), the animals' few pixels (below); the fallback is exact but for 0.001 |
| home_start, July | 0.062 / 0.002 | WebGPU: the trees (0.020 without); fallback 0.000 without the trees |
| lamar_start, 20 Dec | 0.085 / 0.001 | WebGPU: the trees (0.037 without), the shrubs and rocks' edges |
| lamar_start, July | 0.009 / 0.000 | WebGPU: the animals' few pixels |
| home_eye, July (leaf level on) | 3.02 / 0.32 | fallback: the leaf level (0.054 without it, 0.055 without the trees); WebGPU: grass (change 10.4 on 6 % of the frame, the fallback's 0.72), the leaf level (4.9), the trees' cards (3.3), the forbs (5.0) |
| lamar_eye, July (leaf level on) | 4.00 / 0.40 | fallback: grass (0.001 without it: the thin blades' edges); WebGPU: grass (9.3 on 35 %), shrubs (6.8 on 37 %), forbs (8.2) |

Every side-by-side was looked at: the frames read the same; the differences are edge grain on cards, blades and
needles (WebGPU's alpha to coverage and multisampling against ANGLE's, as each module's own check found), and the
leaf level's speckle on fine needles (below). At the start views the animals' change differs on WebGPU only (0.01 %
of the frame, a few far herds, mean 17-23 against 0.04 on the fallback): the far herds' few pixels, the module 10
lane's; not hunted here. At home_eye the deer had walked out of view by the prep (animals' change 0 pixels), so the
animals count only at lamar_eye (0.04 % of the frame, 0.07 on the fallback). Moving the held camera to them after the
prep (`OVRJS="__p.closeTo('deer|buck',14,1.6)"`, 92 m) does not work for the whole page: the page builds the shrub
field's and grass's sets about the camera, the game held them about the body, and both records then differ (a harness
limit, not a page fault; the eye poses move the body before the prep instead). At lamar_eye on WebGPU, leaving out the
emergents, litter, fruit or leaf level changed the same 0.06 % of pixels though none drew there: one moving thing
differs between successive WebGPU captures of the held frame (not on the fallback); not found.

No frame time is reported: the other two lanes were drawing throughout (load averages 13 to 31).

## The leaf level (2026-12-20)

The close tier's last piece: within `leafR` of the eye (29.2 m at the coyote's scale, `leafRadius`) the nearest crowns'
close cards give their pixels to single leaves (treegen.js `leafMaterial`, `leafGeometrySteps`; vegetation.js
`updateLeaves`). On the page it is `?close=1&leaves=1` (with the trees' `trees=...`): `gpu/leaves.js` replaces every
species' leaf material (`veg.leafMat[id]`) by a node material before any leaf mesh is made, and the client's own
`updateLeaves` chooses the trees, builds their geometry and places the pooled meshes each frame (`gpu/main.js`, the
trees' block). Nothing else changes: the geometry (one quad, the leaves as six instance attributes, five of them read: six vertex buffers),
the choice, the LRU and the hand-over flags (`leafHand`) on the close cards are the client's.

The node material is the GLSL the game compiles, written out: the atlas tile's uv; the leaf's frame from `lC`, `lA`,
`lN`, `lS`; its flutter about its base (`leafWave`, a tremble of its own) and the crown's sway and flex as the card it
replaces (`crownSwayW`, `crownFlexW`, `crownLocal` on the mesh's own matrix); the shimmer; the plant's tint and leaf-out
rank; the veins within 6 m (every derivative taken outside the branch); `RE_Direct_Leaf` (wrap, translucency through the
face and the forward lobe, the needle variant); the two-sided hemisphere for a two-sided species; `lodPatch`'s leaf role
(collapsed past leafR + band + 1 m of the close eye, the band's dither, or the root hash for a shrub); the cloud and sun
shadows on the direct light, the aerial perspective, alpha to coverage and the client's output transform.

**The normal is the face's own, as the game compiles it.** The first check (an oak in July) left 6.7 on the leaves'
pixels on the fallback; per-channel debug outputs on both sides (the tint, the leaf face, the atlas: equal) found the
normal: the leaf geometry has no `normal` attribute, and three's `WebGLPrograms` then sets `FLAT_SHADED` on a Lambert
material (`flatShading: material.flatShading || (no normal attribute && no normal map)`), so `normal_fragment_begin`
takes `normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)))` and never reads `vNormal`. `lM`, the crown normal
`leafGeometrySteps` writes, and leafMaterial's `objectNormal` are unused in the game, and `LEAF_NORMAL_K` (0.45) mixes the
flat face normal with the leaf's own face, not the crown's. The port takes the flat normal (WebGPU's `dpdy` gives the
same sign here: the final normal matched on both backends). Whether the game meant the crown normal is Aaron's call: the
fix in the game would be a `normal` attribute (or `flatShading = false` with the varying declared), and it would change
the game's picture.

**The check.** `whole.sh` with `LEAVES=1`: `leaves_gl.js` puts the game's leaf level back into the held scene (prep's
`close` turns it off), settles it at the close eye (`gpu/leafSums.js` `settleLeaves`: every geometry it wants built,
its choice stable) and dumps the choice (`leafChoice`: each drawn tree's geometry key, matrix sum and quads, every
geometry's instance arrays summed, the hand flags' count and sum, leafR); the page settles its own at the dumped close
eye and leafR and checks (`__wg.leafCheck`, record `leaves`); module `leaves` is left out in turn (the pool hidden and
every hand flag 0 on both sides, so the close cards take the pixels back). `ONLY=trees` holds the trees alone,
`TREE=<species>:<metres>` stands the body that far from the nearest tree of that species, facing it. July, the leaf
level's own frame (the frame with it against the frame without it on each side):

| pose | game's leaf level | record | leaves' change: fallback / WebGPU | leaf pixels (IoU of the two sides' leaf masks) |
|---|---|---|---|---|
| home, blue oak at 9 m | 39-41 trees, 2.15 M quads | same | 0.45 / 2.44 (6.68 before the flat normal) | 30 % (0.994) |
| home, ponderosa pine at 7 m | 40 trees, 2.15 M quads | same | 1.96 / 7.25 | 16 % (0.981) |
| Lamar, Douglas-fir at 7 m | 46 trees, 1.67 M quads | same | 0.95 / 7.23 | 20 % (0.992) |
| Lamar, aspen at 7 m | 35 trees, 1.21 M quads | same | 0.13 / 1.34 | 31 % (0.996) |
| home_eye, every module | 31 trees, 2.20 M quads | same | 1.08 / 4.86 | 25 % |

Command lines:

    GLQ='&date=2026-07-15' LEAVES=1 ONLY=trees MODS=leaves TREE=quercus_douglasii:9 TAG=oak ./whole.sh home_leaf
    GLQ='&date=2026-07-15' LEAVES=1 ONLY=trees MODS=leaves TREE=pinus_ponderosa:7 TAG=pine ./whole.sh home_leaf
    GLQ='&date=2026-07-15' LEAVES=1 ONLY=trees MODS=leaves TREE=pseudotsuga_menziesii:7 TAG=fir ./whole.sh lamar_leaf
    GLQ='&date=2026-07-15' LEAVES=1 ONLY=trees MODS=leaves TREE=populus_tremuloides:7 TAG=aspen ./whole.sh lamar_leaf

On the fallback what is left is the needles' speckle: a pine's or fir's needle quads are a pixel or less across, and
the flat normal from screen derivatives over a 2x2 quad of such triangles differs by a pixel here and there (spread
evenly, no bias: 5th to 95th percentile of the ratio 0.95 to 1.05 at the pine). On WebGPU the leaves' change also
carries the edge difference that alpha to coverage leaves on every card (the close cards alone, without the leaves,
are 0.6 to 3.0 at these poses on WebGPU, 0.002 to 0.014 on the fallback). Not checked: a deciduous tree out of leaf
(`userData.off`: the cards keep the crown, the leaf level draws none: nothing to compare), a shrub's whole-plant
hand-over (`-whole`: no pose here was chosen for one), and the leaf level running free (its per-frame
choice and builds are the client's code, unchanged).

### The orchestrator's check of the whole page and the leaf level (2026-12-20, at the merge)

Three overlaps at the merge (the Status table, this document's sections, the decisions' tail) and one in `gpu/main.js`
(two lanes' blocks before one closing brace), both sides kept. No file under `client/` outside `client/src/gpu/` in the
diff; every changed module and the four harness scripts pass the syntax check; the 506 unit tests pass on the staged
merge. `whole.sh` on my own Chrome, one lane running. Records: every module `same` on both backends at each pose but
the two the lane named (the forbs' `glow`/`glowCol`, the fruit's key from the air), neither in the frame.

| Pose | WebGPU: whole frame | Fallback (`gl=1`): whole frame |
|---|---|---|
| home_start, December | 0.051, 0.05 % over 8 | 0.001 |
| lamar_start, December | 0.037, 0.11 % over 8 | 0.000 |
| home, eye level at (4650, -5250), yaw 1.0, July (mine) | **8.2, 32 % over 8** | 0.18 (0.06 without grass, 0.32 without shrubs) |
| Lamar, eye level by the bison at (2420, -7790), July (mine) | 2.4, 12 % over 8 | 0.15 (0.001 without grass) |

**The eye-level difference on WebGPU is the ground itself, not the modules' edges.** At my home pose leaving out any
one module leaves the frame at 7.8 to 8.6, and with every module hidden on both sides (`HIDE=` all eleven, `NOMODS=`)
the bare terrain is 8.0 levels from the game's, 29 % of pixels over 8, the fallback 0.06. The micro patch is off in
both. The difference picture is not grain on edges: at home it is blocks a few pixels high and tens wide over the
sunlit ground (`captures/whole_home_eye_bare_ground_webgpu_orchestrator.jpg`), at Lamar's leaf pose (frame 4.0 without
the leaves, 18 % over 8) it comes in patches shaped like the ground's cover mosaic, some matching to nothing and some
not (`captures/whole_lamar_leaf_ground_webgpu_orchestrator.jpg`). At the home leaf pose in shade it is small (0.85).
The earlier record of this class ("the near-detail arrays' anisotropic sampling", 1.5 levels at home's eye) is five
times smaller than what these poses show, so I do not take the cause as known. It reads the same by eye at a glance;
it is still the largest difference left between the two renderers and gets a lane of its own.

The leaf level, at two trees the lane did not use (`LEAVES=1 ONLY=trees MODS=leaves`, July), record `same` on both:

| Tree | Leaves' share of the frame | Fallback: over the leaves' pixels | WebGPU |
|---|---|---|---|
| interior live oak, home, 8 m (`TREE=quercus_wislizeni:8`) | 17.6 % | 0.39, 1.3 % over 8 | 3.3 |
| lodgepole pine, Lamar, 7 m (`TREE=pinus_contorta:7`) | 5.0 % | 0.28, 1.6 % over 8 | 4.1 |

**The ship gate's frame, timed with a lane drawing (not a result).** `NOTIME= NOMODS= ./whole.sh home_start lamar_start`
twice, load 13 to 79: home_start game 21.4 and 17.4 ms, WebGPU 16.3 and 24.9, fallback 45.5 and 46.9; lamar_start game
12.3 and 15.7, WebGPU 14.8 and 14.7, fallback 23.2 and 22.5. The two runs disagree by half on the same frame, so these
say only that the two renderers are of one order and the fallback about twice; the gate needs a run with nothing else
drawing.

**The ship gate's frame, timed with the running lane holding its drawing (14:20 to 14:34, load 8 to 18).** The same
command three times; the lane's Chrome at 1 to 3 % CPU throughout. Wall time of the whole frame in ms, every module on,
the spirit's view from 150 m:

| Start view, December | Game (WebGL client) | Page on WebGPU | Page on the fallback |
|---|---|---|---|
| home_start | 17.2, 23.4, 17.4 | 16.0, 16.2, 16.3 | 43.6, 47.4, 46.0 |
| lamar_start | 12.3, 12.3, 12.2 | 14.5, 15.6, 22.2 | 29.0, 23.6, 20.8 |

At home WebGPU is ahead by about 7 % (16.2 against 17.4, medians) and steadier. At Lamar it is behind: 14.5 at its best
against a game that held 12.2 to 12.3 three times, 18 % slower, 27 % by the medians. So the gate as written (WebGPU at
least as fast as the game on the start view) passes at home and does not pass at Lamar. The machine was quieter, not
idle, and an earlier Lamar gap (the sagebrush) turned out to be contention, so the Lamar figure wants one more run with
nothing else alive before work is spent on it; the game's own steadiness there argues it is real. The fallback is two
to two and a half times the game's time; it left the gate on 2026-12-19.

**Lamar's start view, module by module (16:22 to 16:46, the running lane holding, load 9 to 24).** `HIDE=<module> NOTIME=
NOMODS= ./whole.sh lamar_start`, each module left out of both sides in turn; wall ms, the median with the minimum where
the two part (the last four rows ran as two new lanes set themselves up):

| Left out | Game | WebGPU | The module's cost: game / WebGPU |
|---|---|---|---|
| nothing | 11.9 | 14.5 | |
| trees | 9.8 | 10.8 | 2.2 / 3.7 |
| shrubs | 11.2 | 13.2 | 0.8 / 1.3 |
| animals | 11.0 | 12.8 | 0.9 / 1.7 |
| grass | 12.7 (11.9) | 17.8 (14.5) | none to see |
| rocks | 12.2 | 17.8 (15.4) | none to see |
| water | 11.7 | 17.0 (14.1) | none to see |
| trees, shrubs, grass and rocks together | 7.5 (6.7) | 7.7 (7.4) | |

The gap is real (11.9 against 14.5: the third reading of the same 2.5 ms) and it is not the ground or the spirit's
view, which are level with everything planted hidden. It is the trees first (1.5 ms dearer on WebGPU from 150 m: the
mid and far tiers of Lamar's conifers), then the animals (0.8) and the shrub field (0.5). Home's start view has the
same modules and is ahead, so what differs is how much of each Lamar puts in view. That is where a speed lane goes
next, alone on the GPU.

Not re-run by me: the lane's own six poses in July, the frames without each module from the air, the lane's four trees.

## The weather: rain and snow on the page (2026-12-20)

**What is drawn.** `client/webgpu.html?weather=1` builds the client's own `Precip` (weather.js unchanged: its seeds,
its `update`, its uniforms) on the page's scene and camera through `gpu/weather.js` `portWeather`, whose renderer
stand-in answers the constructor's two reads: on WebGPU the point range ANGLE on Metal gives here, (1, 511), so `uMaxPt`
is the game's 256; on the fallback the real GL context. `precipMaterial` is `PRECIP_VERT` and `PRECIP_FRAG` in TSL;
`precipQuads` draws the `Points` as one instanced quad a drop (`iSeed` over the client's own `aSeed` array, instance
count the draw range's), the `Points` keeping a material that draws nothing so the quads keep its order and visibility.
Each quad is the GLSL's `gl_PointSize` square about the point's centre; `gl_PointCoord`'s pixel offset is a varying
(the corner times the half size). The page runs no `Weather` and fetches nothing; running free, `&wx=rain` or `&wx=snow`
feeds `Precip.update` a fixed rain (3 mm/h) or snow (1 cm/h). The `gpu/main.js` block (one, before 'ready') wraps the
page's `renderer.render` for the quads' sync and `applyState` for the dumped Precip, and adds `noWeather()`.

**A point whose centre leaves the screen.** The first version put such a drop outside the clip volume, as GL ES's rule
drops a point. The fallback then missed 2 % of the rain's pixels, all along the frame's edges (the weather's change
-0.3 levels signed over its touched pixels, on both backends alike). Drawn as a plain quad, the fallback matched to 3
levels: the game's renderer (ANGLE on Metal) draws the inside part of a point whose centre is off the screen. So the
quads clip nothing by the centre. The open point noted for the stars, dots and mist sprites (a quad drawing what GL
would drop) probably does not hold on this machine either; not re-checked there.

**The state.** `gpu/weatherState.js` (imported by both sides): `precipState` (every uniform, the draw range, visibility,
the 28,000 seeds), `applyPrecip`, `precipSums` (seed count and checksum, draw range, the client's material's type,
blending flags, render order), `precipCheck`; `forcePrecip(weather, 'rain' | 'snow', rate)` runs the client's own
`Precip.update` with the day's `fx` but its rain or snow replaced (dt 0), the harness's way to hold rain or snow on any
day. `state.js` `prep({ weather: true | { force, rate } })` (additive) puts the Precip's points in the held scene,
`dump` carries `weather`, `P.apply` sets it, `P.noWeather()`. `weather.sh [pose...]` (`WX=rain|snow|day`, `RATE=`).
The air's own haze, wind and ground stay the day's (the dump's uniforms): only the drops are forced.

**The check** (`weatherCheck` at every pose and backend: uniforms `same`, records `same`; 5,180 drops of rain, 5,600 of
snow; before the apply the page's own Precip differed in the per-frame uniforms only. Frame `compare.py` mad (max); the
weather's change `treedelta.py`: its pixels, diff_mad, touched_gt8, touched_signed):

| Pose | | Its pixels, mean change | Fallback: frame; change | WebGPU: frame; change |
|---|---|---|---|---|
| home, eye (5800, -6090) | rain | 0.28 %, 0.068 | 0.009 (max 23); 0.0010, 0, ~0 (max 3) | 0.692 (the ground's eye-level speckle, 0.688 without); 0.0047, 0.048, -0.03 |
| | snow | 0.44 %, 0.204 | 0.010 (max 94: one pixel); 0.0019, 0.0003, +0.02 | 0.692; 0.0049, 0.021, +0.02 |
| home, air 40 m | rain | 1.04 %, 0.107 | 0.002 (max 5); 0.0022, 0, ~0 | 0.010 (max 17); 0.0051, 0, ~0 |
| | snow | 0.56 %, 0.169 | 0.002 (max 7); 0.0018, 0, ~0 | 0.009 (max 17); 0.0037, 0.0017, ~0 |
| Lamar, eye (2468, -7822) | rain | 0.29 %, 0.016 | 0.000 (max 1); 0.0002, 0, ~0 | 0.038 (max 15); 0.0003, 0, ~0 |
| | snow | 0.48 %, 0.062 | 0.001 (max 2); 0.0005, 0, ~0 | 0.039 (max 18); 0.0006, 0.0005, +0.01 |
| Lamar, air 40 m | rain | 1.16 %, 0.155 | 0.002 (max 2); 0.0020, 0, ~0 | 0.017 (max 43, the ridge's edge); 0.0020, 0, ~0 |
| | snow | 0.82 %, 0.387 | 0.002 (max 5); 0.0024, 0, ~0 | 0.018 (max 43); 0.0025, 0.0001, ~0 |

The fallback draws the game's rain and snow to a few levels on single pixels; WebGPU does the same, with a few percent
of the drops' touched pixels at home's eye level over 8 levels (the streaks' sub-pixel edges under MSAA; signed about
0). Capture: `scratch/webgpu-port/captures/weather_lamar_air_snow.jpg` (game | WebGPU | difference).

**The game unchanged.** No line of the WebGL client changed (`git diff main` lists only `client/src/gpu/`, `docs/` and
`scratch/`). `unchanged.sh` with `PREP="{shadows:true,weather:{force:'rain'}}"` at home from the air (the load-to-load
control, the rain carried by the dump): 0 levels, max 0. (It was run from a copy pointed at this lane's port.)

**Not done, not checked.** Drizzle (its own fall, streak and opacity: only the branch's constants differ) and the
day's own precipitation unforced (`WX=day`) were not held; nor lightning (`fx.flash` is the atmosphere's, a uniform the
page already carries); nor the box's wrap in motion; no frame times. The page shows the weather's drops only: the
weather's CPU (the forecast, the day, `fx`) runs in the game alone, and the switch will need `Weather` itself built on
the WebGPU renderer, where its constructor's `getContext().getParameter` must get the stand-in (or the one GL read
moved behind a seam): that is the one WebGL-client change this module will need at the switch.

## The weather: the stock, taken first (2026-12-20)

Read from `client/src/weather.js` (410 lines: `Weather`, `Precip`, the words) and its callers in `client/src/main.js`.
What it draws is one object; the rest of it is CPU work on shared `{ value }` uniforms that the page already carries.

- **`Weather`** (CPU only): loads the tile's `client/weather.json` and asks the dev server for today
  (`/api/weather/<tile id>`, only the tile id sent), picks the day, and each frame (`update(dt, hour)`, called by the
  game's loop before `atmosphere.update`) interpolates the hours into `fx` and writes the wind (`windUniforms`), the
  ground's wetness and snow (`groundUniforms.wxGround`) and the bark's (`barkUniforms.barkWx`); the atmosphere takes `fx`
  for its slab, haze and lightning. None of it is a shader: every held frame so far has carried its results in the
  dump (the terrain's, wind's and atmosphere's uniforms), which is why the live weather moved the numbers between loads.
- **`Precip`** (the one drawn thing): a `THREE.Points` of up to 7,000 drops (`aSeed`, 4 floats from `Math.random` at
  construction: each load's differ; `position` unused), draw range from the rate, renderOrder 5, not frustum culled, in
  the game's scene; one `ShaderMaterial` (`PRECIP_VERT`, `PRECIP_FRAG`: 37 GLSL lines), transparent, no depth write,
  normal blending, tone mapped and encoded (`tonemapping_fragment`, `colorspace_fragment`). Uniforms: `uCam`, `uBox`,
  `uTime`, `uVel`, `uStreak`, `uSnow`, `uCloudY` (the atmosphere's cloud height), `uRes` (the drawing buffer),
  `uPx`, `uSize`, `uMaxPt`, `uColor` (from the atmosphere's sky light and sun), `uOpacity`. Each drop wraps in a box
  round the camera, and its vertex shader projects its head and tail and makes one point sprite covering the streak
  (`gl_PointSize` up to `uMaxPt`, 256 here); the fragment shader draws the segment by its distance in `gl_PointCoord`
  pixels. Culled drops are `gl_Position` outside with size 0.
- **Raw GL**: `Precip`'s constructor reads `renderer.getContext().getParameter(ALIASED_POINT_SIZE_RANGE)` for
  `uMaxPt`; on WebGPU `getContext()` is a `GPUCanvasContext` with no `getParameter`, so the class cannot be built on
  the page's renderer as it is.
- **What WebGPU cannot run as is**: the `ShaderMaterial` and the point size (WebGPU draws a point one pixel wide). A GL
  point whose centre leaves the screen is, by GL ES's rule, dropped; a quad would draw its inside part. (Measured below:
  the game's ANGLE on Metal does not drop it.)

**Plan.** `client/src/gpu/weather.js`: `precipMaterial` writes out both shaders in TSL in the same order with the same
constants, reading the client's `{ value }` uniforms at each render; the `Points` drawn as instanced quads over the
client's own seed array (one instance a drawn drop, the draw range's count), `gl_PointCoord`'s pixel offset a varying;
`portWeather` builds the client's own `Precip` (not `Weather`: the page must not fetch the forecast) with a renderer
stand-in for its two reads (the point range, the drawing buffer's size). No line of the WebGL client changes.
`client/src/gpu/weatherState.js` (both sides): the Precip's uniforms, draw range, visibility and seeds dumped, applied
and checked (`weatherCheck`); rain and snow forced on the game's side through the client's own `Precip.update` with the
day's wind and light, since the day's live weather may have neither. The page: `client/webgpu.html?weather=1`
(`&wx=rain|snow` running free). Harness `scratch/webgpu-port/weather.sh`: held frames game | WebGPU | fallback, with and
without the weather, at eye level and from the air, at home and Lamar, rain and snow; then `unchanged.sh`.

## The start screen, part 5: the rings' part-rig and procedural bodies (2026-12-20)

**The port** (`client/src/gpu/bodyRing.js`): the rings' bodies on the part rig (`rig`) and the procedural part bodies
(`part`) now go through the same `portAnimals` stand-in as the skin path, with `kinds: ['skin', 'rig', 'part']`, so
each gets `gpu/animalParts.js`'s `partMaterial` (read-only): ANIM_BODY with the wing rig, the colour variant and the
underwing's vertex term, its constants read from what the ring's own material compiles (`compiledOf` runs its chain:
`ringPatch`, `animalMaterial`, `PLAIN`). The page then replaces the material's `outputNode` with the rings' fragment,
as for the skin path, and adds the underwing light where the program defines `ANIM_UNDERWING`: `RE_Direct_Underwing`
for the ring scene's one directional light, onto the indirect term, times `underwingLight` (PLAIN's `cloudOnly` is 1).
The skin path's three gaps, on the part path: (1) a missing `aAnim2` (a model without it) is the port's `(0, 0, 0, 1)`,
GL's value for a missing attribute, and the part body reads no `aClip` or `aBend`; (2) the world matrix into the one
instance and (3) the fade's `transparent` and `depthWrite` mirrored are the same `sync`, now for every ported body.

**What still cannot be drawn on the rings**: the bodies whose path the animals' port has not reached, the reptiles and
snakes (`RIG_REPTILE`, `RIG_SNAKE`; the amphibians stand in on the reptile rig). Home: 7 of 83 (western fence lizard,
ensatina, western toad, Pacific chorus frog, southern alligator lizard, bullfrog, foothill yellow-legged frog); Lamar:
4 of 74 (western toad, Columbia spotted frog, barred tiger salamander, the garter snake). No hero model is on the rings:
`BodyRing.load` makes `animalMaterial(PLAIN, model)` without a map, so the hero tier never draws there. No antlered or
player-head program came up. The page hides what it has no node material for and reports it (`check.ringPort`);
`titleState.js` `hide('unported')` now hides by the same rule (`portedOnRings`: the skin path, or the part path's body
without a define `animalParts.js` leaves out), and `kindOf` is `animalSums.js`'s `animalKind`, so the records tell
`reptile` and `snake` from `rig`. `ringPort.rule` is `same` on both tiles and backends: the page's waiting list is the
rule's. New parts for `PARTS=`: `skinbodies`, `rigbodies`, `partbodies` (one kind of the rings' bodies).

**The check** (`title.sh chosen`, the bodies all in; `titleCheck` uniforms, records, state `same` and pictures `same
(118)` on both backends, both tiles; frame figures `compare.py` mad (max), each kind's change `treedelta.py` diff_mad,
touched_gt8, touched_signed):

| Tile | Drawn on the page | Fallback, as the page is (nothing hidden) | Fallback, the reptiles hidden on both sides | WebGPU, the reptiles hidden |
|---|---|---|---|---|
| home `utm10n_680_4280` | 76 of 83 (60 rig, 10 skin, 6 part) | 0.069 (max 187: the 7 reptiles, nothing else) | 0.001 (max 14) | 0.197 (max 122; edges and facet seams) |
| Lamar `utm12n_557_4964` | 70 of 74 (52 rig, 15 skin, 3 part) | 0.034 (max 186: the 4) | 0.001 (max 32) | 0.197 (max 152) |

| Each kind's change | home fallback | home WebGPU | Lamar fallback | Lamar WebGPU |
|---|---|---|---|---|
| the skin bodies (1.6 %, 2.1 % of the frame) | 0.0001, 0, ~0 | 0.033, 0.10, +0.03 | 0.0001, 0, ~0 | 0.055, 0.13, +0.07 / +0.01 |
| the rig bodies (2.7 %, 2.5 %) | 0.0002, 0, ~0 | 0.079, 0.15, +0.03 | 0.0002, 0.0001, ~0 | 0.083, 0.16, -0.03 |
| the part bodies (0.5 %, 0.4 %) | 0.0000, 0, ~0 | 0.0055, 0.06, +0.05 | 0.0000, 0.0001, ~0 | 0.0052, 0.06, +0.02 |

On the fallback the rig and part bodies are the game's (diff 0.0002 or less, single pixels); on WebGPU they show the
skin bodies' facet-seam and edge class (part 4) with no shift. Run without `HIDE=unported`, a kind's change picks up the
reptiles it uncovers in the game (Lamar's skin bodies read +0.58 signed on the fallback that way), so the kinds are
isolated with the reptiles hidden. Capture: `scratch/webgpu-port/captures/title_home_chosen_rig.jpg` (game | WebGPU |
difference, nothing hidden: the reptiles are the bright marks).

**The game unchanged**: no WebGL-client line changed (`git diff` touches only `client/src/gpu/`).

**Not done or not checked**: the reptiles and snakes (with the animals lane); the underwing light was not isolated
(the rings' sun is above and the camera above, so it hardly lights a face; the fallback's match covers the term as drawn);
`rest`, `hover` and `flight` not re-run (no body draws in the first two); no frame times.

### The orchestrator's check of the rings' bodies and the weather (2026-12-20, at the merge)

Two overlaps at the merge (the Status table, the decisions' tail), both sides kept; `gpu/main.js` and `state.js` merged
by themselves. No file under `client/` outside `client/src/gpu/` in the diff; the six changed or new modules and
`state.js` pass the ES-module syntax check; the 506 unit tests pass on the staged merge (full log read). On my own
Chrome, the plumbing lane running (no times taken):

**The rings**, `title.sh chosen`, home tile: `titleCheck` `same` on both backends (uniforms, records, state, 118 of 118
map pictures), 83 bodies on the rings (60 rig, 10 skin, 7 reptile, 6 part), 76 drawn, the page's waiting list the 7 on
the reptile rigs. Nothing hidden: the fallback 0.069 (max 179), WebGPU 0.265. The unported hidden on both sides: the
fallback 0.001 (max 30), WebGPU 0.195 (edges and facet seams). Capture
`scratch/webgpu-port/captures/title_home_chosen_76_orchestrator.jpg` (nothing hidden).

**The weather**, `weather.sh` at poses of my own:

| Pose | `weatherCheck` | Fallback (`gl=1`): the weather's change | WebGPU: the weather's change |
|---|---|---|---|
| rain, Lamar, July, eye level at (4910, -2177) | uniforms, records `same`; 5,180 drops, both backends | 0.0008 over the frame (max 21), 0.22 over its pixels (0.33 % of the frame) | 0.0033, 0.95 over its pixels, 2.3 % of them over 8, mean -0.05 |
| snow, home, December, 30 m over (2500, -6700) | the same; 5,600 flakes | 0.002 (max 6), 0.31 (0.62 %) | 0.0043, 0.65, 0.2 % over 8 |

Every ported module together again, now with the weather, at Lamar (`trees=all`, shrubs, grass, rocks, water, animals,
forbs, emergents, litter, fruit, the spirit's view, `weather=1&wx=snow`): the page reaches `ready` on WebGPU with no
error. No frame of it compared or timed.

Not re-run by me: the rings at Lamar, each kind isolated, the weather's other six poses, `unchanged.sh`.

## The switch's plumbing: the stock, taken first (2026-12-20)

Every place the game's own code (not the port page, not the review and test pages, not the GLSL the census counts)
assumes three's `WebGLRenderer` or a GL context, read at `64a7772`; beside each, what three r186.1's `WebGPURenderer`
offers (read in `build/three.webgpu.js` from unpkg three@0.186.1; line numbers are that file's) and what is missing.
"Fallback" is `WebGPURenderer`'s own WebGL2 backend (`forceWebGL`), the port's comparison instrument.

**Construction and its options** (`client/src/main.js` 371-374).

| Game | r186.1 WebGPU | Missing |
|---|---|---|
| `new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: true })` (371; stencil for `herdSilhouette.js`) | `new WebGPURenderer({ antialias, powerPreference, stencil, trackTimestamp })` takes all three (`Renderer` 61757: `stencil` defaults to false, `antialias` gives 4 samples); `await renderer.init()` before any `initTexture`, `resetState` or `compileAsync` (64744 and 63967 throw before it). The backend asks the adapter for `featureLevel: 'compatibility'` (87172) and drops MSAA (`_samples = 0`) on a device without `core-features-and-limits` | nothing in the options. The `await init()` has to come before `setupRenderScale` (375), which reads the pixel ratio only, and before any world is built |
| WebGPU's own fallback: `WebGPURenderer` without `forceWebGL` builds a WebGL2 backend by itself when `navigator.gpu` has no adapter (`getFallback`, 90405) | | the decision of 2026-12-19 (`docs/decisions.md`) sends such a browser to today's WebGL client instead, so the entry must test `navigator.gpu.requestAdapter()` itself before it loads the WebGPU module graph, and never reach three's fallback |
| `setPixelRatio(min(devicePixelRatio, 1.5))`, `setSize` (372, 424) | the same (`_canvasTarget`) | none |
| `toneMapping = ACESFilmicToneMapping`, `outputColorSpace = SRGBColorSpace` (373): the GLSL materials tone map and encode in their own fragment | on WebGPU these settings draw into a half-float target and tone map in an output pass; the port's node materials end in `clientOutput` instead (`gpu/output.js`), so the WebGPU entry sets `NoToneMapping` and `LinearSRGBColorSpace` (the page's 121-125); `toneMappingExposure` is read by the nodes as it is | the setting differs per entry; nothing to build |
| `window.__weRenderer` (376, debugging: `renderer.info`) | `info.memory` (32373: attributes, textures, programs as counts and sizes) | different field names: `info.memory.programs` is a count, there is no `info.programs` list |

**Context loss and restore** (`main.js` 377-393; `gpuTimer.js` 41-48).

| Game | r186.1 WebGPU | Missing |
|---|---|---|
| `webglcontextlost` on the canvas: `world.lost`, frames held, a status line; `webglcontextrestored`: the world built again where the player was (`switchWorld(..., { quiet: true })`), or the chosen card's behind the screen | the device's `lost` promise (87222) calls `renderer.onDeviceLost(info)`, whose default logs and sets `_isDeviceLost`, after which `render` and `compileAsync` return at once (62559, 63317); a loss with reason `'destroyed'` (an explicit `device.destroy()`) is not reported at all (87224). There is no restore: the renderer never asks for another device | a rebuild path: on `device.lost`, a new `WebGPURenderer` (a new device, its canvas configured again), then the world built again as on a restored context. Three's resources cannot follow, but the world already cannot be drawn again after `gpuRelease.js` (the same reason the restore rebuilds today). Part c below builds and checks the detection and a renderer rebuild on the page |
| `GpuTimer` listens for `webglcontextrestored` (47) | | goes with the timer (below) |

**The warm-up** (`main.js` 1055-1127, 1146-1170).

| Game | r186.1 WebGPU | Missing |
|---|---|---|
| `renderer.compileAsync(o, camera, scene)` per drawable, a slice at a time (1068, 1096, 1166; `shadows.precompile` 404-436, `grass.precompileBake` 1248-1258, the post and cloud-bake scenes 1072-1074 with `setRenderTarget` around the latter) | `compileAsync(scene, camera, targetScene)` exists (62557) with the same arguments; it builds pipelines with `createRenderPipelineAsync` and resolves when they are made. It walks the object through `_projectObject` (62603), which skips an object outside the camera's frustum, where `WebGLRenderer.compile` traverses every visible object whatever the frustum | the frustum: an object off screen at the warm-up compiles on its first draw instead (a stall the game avoids today). Either compile with a camera whose frustum holds everything or set `frustumCulled = false` around the call. The page (`gpu/micro.js`, `gpu/bodyRing.js`) already uses `compileAsync` |
| `renderer.info.programs`, `p.isReady()`, `p.getUniforms()`, `p.getAttributes()` (1085, 1156-1162: three's `onFirstUse` done ahead, in slices) | no program objects and no first-use step: a pipeline is ready when its promise resolves; `info.programs` is undefined, so `for (const p of renderer.info.programs)` throws | the `firstUse` gate (1154-1162) and its call (1085) have no meaning on WebGPU: a WebGPU entry skips them (the frame gate keeps only `compileNew`) |
| `renderer.properties.get(x).currentProgram` (1098) | no `properties` (undefined: throws) | the same: skip on WebGPU |
| `renderer.initTexture(t)` one per task (1080; `hero.js` 150, `title.js` 649) | `initTexture` (64744) uploads at once (`_textures.updateTexture`) | none (synchronous, as WebGL's) |
| the upload units: each part of the scene rendered once into a 1x1 viewport and scissor with every instance and draw count 0 (1094-1123), so the first frame uploads nothing | `setViewport`, `setScissor`, `setScissorTest` exist; `_renderObjectDirect` (65514) updates the geometry's buffers (`_geometries.updateForRender`) before `backend.draw`, which then draws nothing; a pipeline still compiling is skipped, not waited for | none seen; not checked on a world |
| `renderer.renderLists.dispose()` in `disposeGpu` (272) | `_renderLists` is private; `renderer.renderLists` is undefined: throws | a WebGPU branch (three's own `dispose` of the lists is internal) |

**Raw GL calls and readbacks outside the shaders.**

| Game | r186.1 WebGPU | Missing |
|---|---|---|
| `disposeGpu`: `gl.deleteTexture(t.sourceTexture)` for the banded textures (263-268) | `getContext()` (63796) is the `GPUCanvasContext`, not a GL context; no banded texture exists on WebGPU (below), so the branch never runs | none while banding is GL-only |
| `animals.js` `paintTrails` (3718-3761): its own GL program drawing points into the ground data texture, `R.properties.get(tex).__webglTexture`, `R.resetState()` | `resetState` exists (the WebGL2 backend resets its cache; WebGPU's does nothing); the GPU texture three made is `renderer.backend.get(t).texture` (WebGPU, created with `RENDER_ATTACHMENT`, 79671) or `.textureGPU` (fallback) | a writer: built in part a below |
| `gpuUpload.js` (all of it: `texStorage2D`, `texSubImage2D` bands, `texParameteri`, `EXT_texture_filter_anisotropic`, `renderer.state`, `capabilities.getMaxAnisotropy`), called by `terrain.js` `uploadSteps` (1246-1262, from `main.js` 591) and `impostors.js` `uploadSteps` (448-458, `main.js` 1076) | `canBand(renderer)` (17) is false on WebGPU (`getContext().texStorage2D` is undefined), so both `uploadSteps` return at once and the textures upload whole on first use. WebGPU's backend accepts a `THREE.ExternalTexture` over a `GPUTexture` (79611), so a banded path through `device.queue.writeTexture` into a texture of one's own is possible | measured in part d below |
| `gpuTimer.js` (all of it): `EXT_disjoint_timer_query_webgl2` queries, fences (`fenceSync`, `getSyncParameter`), `renderer.info.render.calls`/`triangles` with `autoReset = false`, a `WebGLRenderTarget` to break the pass | timestamps: `trackTimestamp: true` writes a begin and an end per render pass into a pool (`WebGPUTimestampQueryPool`, 86491; 2048 queries), `resolveTimestampsAsync('render')` sums the latest frame's passes (the sum overstates on this tiler: README). `info.render.drawCalls` is WebGL's `info.render.calls` (WebGPU's `calls` counts `render()` calls). `device.queue.onSubmittedWorkDone()` stands for the fence. `new GpuTimer(renderer)` on WebGPU throws at `gl.getExtension` (29) | a frame time with `GpuTimer`'s meaning: part c below |
| `weather.js` 375: `getContext().getParameter(gl.ALIASED_POINT_SIZE_RANGE)` | throws on WebGPU (not a GL context) | goes with the weather's points as quads (the weather lane) |
| `shrubfield.js` 1720: `renderer.readRenderTargetPixels` (synchronous) after the twig pictures' bake | only `readRenderTargetPixelsAsync` (64886) | the page bakes the twigs in a WebGL context of its own (module 6), which can stay |
| `spirit.js` 459: `copyFramebufferToTexture` outside a render | fails outside a render in r186.1 (the page copies by `viewportTexture` inside the post render: "The spirit's view, part 2") | ported on the page |
| `impostorBake.js`, `wispLoop.js`, `lineup*.js`: their own `WebGLRenderer`s and readbacks | | none: they keep their contexts |

**Render targets** (`atmosphere.js` 354, `shadows.js` 282 and 360, `grass.js` 1215-1217, `shrubfield.js` 1678,
`terrain.js` 1830-1838). All are `WebGLRenderTarget`s, which `WebGPURenderer` takes as `RenderTarget`s: the page already
renders the client's own `Shadows` cascades and AO map, the cloud bake (`gpu/sky.js`), grass's atlas and the micro
patch's bakes into them. Nothing missing.

**Hooks.** `onBeforeCompile` is never called by `WebGPURenderer` (the census's patched materials all need node
materials). `Object3D.onBeforeRender` is called (65382), so `grass.js` 1161, `shrubfield.js` 1185, `impostors.js` 427,
`hero.js` 211, `scent.js` 154, `sight.js` 126 and `roadsOverlay.js` 159 run as they are (all are on meshes or points).
`Material.onBeforeRender` is not called: `terrain.js` 1240-1241 (the micro patch's camera and renderer) hands nothing to
the patch on WebGPU; the page hands them in (`gpu/micro.js`). `impostors.js` 427 reads `r.getRenderTarget()` and
`r.getDrawingBufferSize()`, both on `WebGPURenderer`.

**The render scale and the timer's inputs.** `renderScale.js` uses `getPixelRatio`/`setPixelRatio` only: it works on
WebGPU as it is (the census said so). Its adaptive mode needs `gpu.lastFrameMs` (`main.js` 1248), which today comes
from `GpuTimer`; with no timer it holds at its setting (`adapt` returns on a null). The `?gpu=1` overlay and
`benchFrame` (1177-1181) need the same timer.

**Releasing arrays after upload** (`gpuRelease.js`, used by `terrain.js`, `vegetation.js`, `water.js`,
`waterfall.js`, `groundDetail.js`, `shrubfield.js`, `litter.js`, `impostors.js`, `atmosphere.js`, `roadsOverlay.js`).
`releaseGeometry` relies on `BufferAttribute.onUploadCallback`, which r186.1's backends never call (the WebGL2
backend's call is commented out, 69741; the WebGPU backend's `createAttribute`, 84175, has none). `releaseTexture`
relies on `Texture.onUpdate`, which `Textures` calls on both. One more difference: the WebGPU backend widens every
non-normalized 8- and 16-bit attribute and index to 32 bits and puts the wider copy in `attribute.array` (84190-84204),
so a kept index (the terrain chunks', `keepIndex: true`) costs twice its bytes on the CPU there. Part b below.

**What stands between today's port page and the game's own loop on WebGPU**, in order:

1. **The modules not yet on node materials** (the census's table): the animals' hero tier, reptiles, snakes and
   silhouettes, the player's bodies and the self-lit redraw (the animals lane), the weather (the weather lane), the
   start screen's ring bodies that wait on the animals (the start screen lane), the senses' overlays, the dig, the
   carrion, the acorns, the leaf level, the squirrel's cut, the roads overlay and the first session's beacons. Until each
   is ported it draws nothing or fails on WebGPU; the census lists which the game could switch without.
2. **An entry that hands the game a renderer and the node materials**: a second page whose module graph builds a
   `WebGPURenderer` (`await init()`, `NoToneMapping`, linear output), swaps each module's materials for its node forms
   (as the page does after each build: `portVegetation`, `portRocks`, ...), and calls `syncShared` and the ports' `sync`
   before each render. The game's `main.js` has no place to do this today: part 3 proposes the seam.
3. **The warm-up's WebGL-only steps**: `info.programs` and first use (1085, 1154-1162), `properties` (1098),
   `renderLists` (272) skipped on WebGPU; `compileAsync`'s frustum (above) handled so off-screen meshes still compile
   ahead.
4. **Device loss**: detection on `device.lost` (a `'destroyed'` loss included) and the rebuild through a new renderer
   (part c).
5. **The trail writer** (part a): `animals.js` `paintTrails` drawing through a writer on WebGPU.
6. **The frame timer** (part c): a timestamp frame time with `GpuTimer`'s meaning for the adaptive render scale and
   `?gpu=1`; until then the scale holds at its setting.
7. **Releasing static arrays** (part b): without it a WebGPU world keeps its uploaded arrays on the JS heap.
8. **The load's uploads** (part d): whole-texture uploads where the game bands; measured below.
9. **The checks after the switch** the census lists: the whole frame against the WebGL client at the start view and
   the low pass (the ship gate), the load's stalls, memory.

`client/index.html` and `client/src/main.js` are not edited in this lane, and no other WebGL-client file either.

## The switch's plumbing, part a: the trail writer (2026-12-20)

**What it does.** `gpu/trails.js` `TrailWriter` writes trail cells into the ground data texture's red channel, level 0,
on either backend, into the GPU texture three holds for the texture object (`renderer.backend.get(t)`), with the other
channels and the other levels untouched, as the game's `paintTrails` does:

- WebGPU: a render pass of its own on a view of level 0 (three gives every uncompressed texture `RENDER_ATTACHMENT`),
  one instanced quad per cell `ps` texels square (WebGPU draws a point one pixel wide), the colour target's `writeMask`
  `RED` and `loadOp: 'load'`, submitted on the device's queue between three's own submits. The data's row j is the GL
  draw's window row j from the bottom and WebGPU's from the top, so y is flipped in the vertex stage.
- The fallback: the game's own program and point draw on the backend's context, then `renderer.resetState()` (the
  WebGL2 backend resets its state cache there, as `WebGLRenderer.resetState` does for the game).

`trailCells` is `paintTrails`' CPU part as the game has it (each dirty cell's centre in texels and its value,
`T > 6 ? min(125, 8 + 0.46 T) / 255 : 0`), and `paintTrails(F, writer, tex, tileSize)` the whole of it with the writer
in place of the GL calls. On the page it is `?trails=1`; running free the page's animals have no field (their AI does not
run), so only the held state paints.

**The check** (`scratch/webgpu-port/plumbing.sh trails`, `GLQ='&date=2026-07-15'`): `state.js` `prep({ trails: true })`
keeps the game's trails; the dump then marks every cell with trail dirty and runs the game's own `paintTrails` once (so
the texture holds each cell's value at one field clock), and carries the field's cells (index, `T0`, `tT`), its clock
and size, and the ground data's level 0 red read back from the game (its weighted sum and each cell's centre byte). The
page builds a field of those cells on `HerdFields`' own `T()`, paints them all through the writer, reads its level 0 back
and checks it (`__wg.trailCheck`). Then the four page frames: WebGPU and the fallback, each with the writer and without
(`trails=0`), against the game's, with and without the animals (`compare.py`).

The game laid no trail of its own in a run's settle: 60 s at Lamar in July left `T0` all zero (a cell needs four passes
of a walking herd to reach the painted band). So the harness wears trails first (`SEED`, before the settle): the field's
own write (`HerdFields.walk`) every 5 m along the 80 m behind each animal on the ground, 10-82 units a cell; the game
paints them itself during the settle and again at the dump. 2,006 cells at the pose below. `SEED=` leaves the field as
the game has it.

| Lamar, eye, July, 7 m from an elk (`P.closeTo('lod', 7, 1.2)`, 42 meshes, 1,688 animals, `animalCheck` all `same`) | WebGPU | Fallback |
|---|---|---|
| `trailCheck`: cells painted, level 0's red against the game's, cells off | 2,006 of 2,006; `same`; 0 | 2,006 of 2,006; `same`; 0 |
| the writer's call (2,006 cells; CPU side, the GPU's work not waited for) | 0.9 ms | 2.1 ms |
| frame without the animals, with the writer (`diff_mad`, max) | 1.81 (79) | **0.000 (9)** |
| frame without the animals, without it | 7.46 (91) | 6.76 (32) |
| frame with the animals, with the writer | 1.82 (79) | 0.000 (54) |

The whole of level 0's red is the game's to the byte on both backends, and with it the fallback's frame is the game's
(within single pixels: max 9 over the frame, mean 0.000), where without a writer the worn ground reads 6.8 levels off
over the frame (these trails are heavier than the 0.5-0.7 of module 10, part 2's natural ones). WebGPU's remainder (1.8)
is its eye-level ground-detail class (module 10, part 2 read 0.85 at another Lamar pose), the same with and without the
animals, and the trails' share of it gone (7.5 without the writer). Load 13-18 through the runs: the times are
indicative only.

**For the switch**: `paintTrails` in `animals.js` would hand its cells to a writer instead of its GL calls on WebGPU
(part 3's proposal lists the line); the ground data texture on WebGPU is three's own (no banded `ExternalTexture`), so
`backend.get(t).texture` is always there once the texture is uploaded (`initTexture` otherwise). No WebGL-client line is
changed by part a.

## The switch's plumbing, part b: releasing static arrays after upload (2026-12-20)

**What it does.** `gpu/release.js` `releaseUploaded(renderer, roots)` does the job three's missing
`onUploadCallback` call did for `gpuRelease.js`: it walks the roots' geometries, and for every attribute
`releaseGeometry` registered (its `onUploadCallback` is not three's no-op) whose GPU buffer the backend holds
(`backend.get(a).buffer` on WebGPU, `.bufferGPU` on the fallback), drops the array and clears the callback. On the page,
`?release=1` sweeps the scene, the shadow scene and the AO scene once a second; `release=dry` sweeps without dropping
(the control); `release=manual` sweeps only on `frameCheck()`.

**Not gpuRelease's own drop.** `gpuRelease.js` sets `array = null`. Three's WebGPU path reads `attribute.array` again
whenever it builds nodes or a pipeline for the geometry (`WGSLNodeBuilder.getTypeFromArray`: `array.constructor`;
`createShaderVertexBuffers`: `array.BYTES_PER_ELEMENT`; `_getVertexFormat`), and every indexed draw reads the index's
(`setIndexBuffer`: `index.array instanceof Uint16Array`). So a null array breaks the next pipeline made on that geometry
(a shadow proxy, a material swap, a variant), on both of `WebGPURenderer`'s backends. The sweep leaves an empty array of
the same type instead, which answers all three the same as the full one (an index on WebGPU is already 32-bit: the
backend widens 8- and 16-bit indices and attributes and puts the copy in `attribute.array`, which the sweep then frees
too). `count` is a property set at construction and `releaseGeometry` computed the bounds first, so nothing else reads
the array. `nullTest()` shows it: a fresh kind of material on a released geometry drew with the empty stand-in and threw
with the null (`Cannot read properties of null (reading 'constructor')`, in the node build) on WebGPU and on the fallback.

**The measure** (`plumbing.sh release`, `NULLTEST=1`, `FRAMECHECK=1`): Lamar in July with every tree at all four tiers,
the rocks and the water (`trees=all&far=all&rocks=1&water=1`), 20 s of frames and sweeps, then three forced collections
(CDP `HeapProfiler.collectGarbage`) 4 s apart; every array a sweep took is registered with a `FinalizationRegistry`
(its byte length the held value), so what was freed is counted, not read off the heap.

| Page | Arrays swept | Bytes | Finalized after the collections | JS heap used after (CDP `getHeapUsage`) |
|---|---|---|---|---|
| WebGPU, `release=dry` | 156 | 27.7 MB | 0 (0 bytes) | 494 MB |
| WebGPU, `release=1` | 156 | 27.7 MB | 156 (27,683,264 bytes) | 575 MB |
| fallback, `release=1` | 156 | 27.7 MB | 156 (27,677,030 bytes) | 389 MB |

Every array the sweep dropped was collected, and none of the control's: the release frees them, and nothing else on the
page holds them (the ports' interleaved copies and the harness's sums were made before). The heap numbers say nothing
(the dropping load read 81 MB *more* than the control's: load-to-load scatter, as the memory notes warned); the
registry is the measure. The fallback's 6,234 bytes fewer are an index the WebGPU backend had widened to 32 bits. 1,065
registered attributes were never uploaded (tiers and species not drawn at this pose): they keep their arrays, as in the
game ("a geometry never drawn keeps its arrays"). A sweep costs 1.0-1.3 ms on the page's scene (indicative: load
11-17). `frameCheck` (the frame held): the frame after a sweep and after every cascade and the AO map rendered again is
the frame before it to the byte (`same`, `same`).

**For the switch.** This page's world is smaller than the game's (no grass, shrubs or ground cover here: 27.7 MB, where
the game's own measure of 2026-10-27 found 200 MB of uploaded copies), so the game's number on WebGPU is not measured.
Two ways in: `gpuRelease.js`'s `drop` leaves an empty array of the same type in place of `null` (a WebGL-client change,
harmless on WebGL: nothing reads a released array there), and the WebGPU entry runs a sweep after the frames that upload
(the warm-up's upload units, then every few seconds), since no backend calls the callback. No WebGL-client line is
changed by part b.

## The switch's plumbing, part c: the frame timer and device loss (2026-12-20)

**The frame timer** (`gpu/frameTimer.js` `FrameTimer`, `?ftimer=1`). `gpuTimer.js` sums each pass's GPU time and gives
the frame's as `lastFrameMs`, the adaptive render scale's input. On WebGPU three already writes a begin and an end
timestamp per render pass into its pool's query set (`trackTimestamp`); `FrameTimer.frameEnd()`, called after the
frame's last render (the page's scene to the canvas), resolves that frame's queries into one of four readback buffers
and starts the pool again (none free: the frame is dropped, counted). When the map lands it gives, per frame, `sum` (the
passes' own durations, three's number), `span` (first begin to last end) and `busy`: the union of the passes' intervals,
each clipped to start no earlier than the previous frame's last end, so neither the queue ahead of a pass (the tiler
writes a pass's begin when it is taken up) nor the idle gaps count. `lastFrameMs` is `busy`. Numbers land two or three
frames late, as `gpuTimer.js`'s do. WebGPU only (`FrameTimer.for` gives null on the fallback, whose timer queries read
3-5x the wall here). While it runs it owns three's pool, so the page's `__wg.bench` (three's own resolve) reads nothing.

| Lamar, every tree, far tier, July (`plumbing.sh timer`) | busy | span | sum | `__wg.wall` |
|---|---|---|---|---|
| live frames, 8 s (548 frames, 1 dropped) | 7.60 | 10.16 | 7.63 | |
| during `wall({ sh: 'c0' })` (38 frames read, 108 dropped: `wall` renders a burst) | 8.19 | 8.29 | 8.19 | 8.87 (8.53-9.42) |
| during `wall({ sh: 'all' })` | 9.37 | 9.37 | 9.76 | 9.24 (8.76-9.46) |

Medians in ms, load 10-12 (indicative). An earlier load of the same page read busy 13.2 against a wall of 8.5 (load 11.8,
another lane's page drawing): the timestamps count the GPU's time, other contexts' work included, as `gpuTimer.js`'s
queries do on ANGLE. **Can it feed `renderScale.js`?** `busy` can: within 10% of the wall at both shadow settings,
and with `ftimer=scale&budget=8` the client's own `RenderScale` (adaptive, unchanged, its `apply` and `adapt` called per
frame as `main.js` calls them) adapted on it: over 18 s busy 6.1-7.9, scale between 0.85 and 0.9, five changes (it hunts
one step either side of the budget, as it does on WebGL when the frame sits at the budget). The page's `span` should
not: on live frames it is a third over `busy` (it counts the gap between the shadow passes and the main pass while the
CPU records), and on a frame that starts while the last one runs it counts both.

**Device loss** (`?devloss=1`; `plumbing.sh loss`). `loss.lose()` forces one: `device.destroy()` on WebGPU,
`WEBGL_lose_context` on the fallback.

| | WebGPU, `device.destroy()` | fallback, `loseContext()` |
|---|---|---|
| `device.lost` / `webglcontextlost` | resolved at once, reason `destroyed` | fired at once |
| three's `onDeviceLost` | not called (three skips reason `destroyed`) | called (reason null, "Unknown reason") |
| three's `_isDeviceLost` (renders return early) | false | true |
| frames after, 3 s | 180, no error thrown, no `onError` | 180 (renders skipped) |

So a destroyed device is silent to three: the game must listen to `device.lost` itself (any reason), and a real loss
(a GPU reset: reason `unknown`) reaches three's `onDeviceLost`, which only sets the flag and logs. Three r186.1 has no
restore: the renderer's device is gone for good, and every texture, buffer and pipeline with it. **The rebuild**, built
as `devloss=reload`: on the loss the page notes the time and reloads; the next load reports `loss.rebuilt` (3.6 s from
loss to the page's world ready again, Lamar without trees, twice). For the game the same is the cheapest correct path,
and close to what it does today on a restored context (`switchWorld` builds the world again where the player was): the
entry page listens to `device.lost`, dispatches `webglcontextlost` on the canvas (so `main.js`'s own listener holds the
frames and says so), and reloads with the player's place and day in the URL (`urlPoint`'s `?lat=&lon=` and `?date=`, with `?skip=1`; the
player's body and state beyond the place and day are not carried: not checked against what today's restore keeps). An
in-page rebuild (a new `WebGPURenderer`, `await init()`, the canvas swapped, every module's GPU objects made again)
needs `main.js` to take a new renderer mid-session: not proposed. `chrome://gpucrash` in the harness Chrome (a GPU
process crash, the real case) did not reach the page's device within 6 s and hung the harness tab: not measured.

## The switch's plumbing, part d: the load's whole-texture uploads (2026-12-20)

`gpuUpload.js` bands the large textures in the WebGL client (`canBand` is false on `WebGPURenderer`: no `texStorage2D`
on its context), so on WebGPU each uploads whole on first use. `?upload=1` `upload.measure()` (`plumbing.sh upload`,
the home tile with every tree and the far tier, the frame held): each large texture the page draws, as a fresh clone of
the same image or data, through `renderer.initTexture`, the call's own time (the task's stall) and to the queue idle;
then the same size of RGBA8 level 0 written by `device.queue.writeTexture` in bands of 400 rows into a texture of its own.

| Texture | Size | Whole: call / to idle (ms) | Bands of 400 rows: worst call / all to idle (ms) |
|---|---|---|---|
| the ground photo (image, mips made on the GPU) | 4000x4000 | 56-61 / 81 (fallback 166-194) | 1.1-1.4 / 42-77 |
| the masks (image, mips made on the GPU) | 2000x2000 | 37 / 41-47 (fallback 42) | 1.7-1.9 / 12-15 |
| the ground data (data, 11 levels) | 2000x2000 | 2.3-2.4 / 7 (fallback 6) | 1.2 / 11-12 |
| the far atlases (data) | 1280x3712, two | not measured: the module freed their data once uploaded | 5.3-6.5 / 14-17 |
| the far tier's shadow maps | 2048, 2048, 1024 | render targets: nothing uploaded | |

Two runs each, load 9-11 (indicative). **Banding is needed for the two images**, not for the data textures. The photo's
call is a 56-61 ms task (three's `copyExternalImageToTexture` and its mip pass are recorded in it), the masks' 37 ms:
each near or over the 50 ms line of a long task, at the opening screen, one after the other, which is the stall `gpuUpload.js` was written for
(50-350 ms on WebGL). The ground data's 2.4 ms and the atlases' writes (a data texture's whole `writeTexture` is a copy
of its bytes: 19 MB, a few ms by the ground data's rate) need nothing. The WebGPU form: the image's level 0 by
`copyExternalImageToTexture` with a `sourceOrigin` and `copySize` a band of rows at a time (or the game's own
`createImageBitmap` crops), the mips made once after the last band (three's `generateMipmaps` on the GPU texture), into
a texture created with three's usage flags and handed back as an `ExternalTexture` (accepted with a `GPUTexture`), as
`gpuUpload.js` hands back today. Not built: the bands above are `writeTexture` of bytes, which shows a band's call stays
near a millisecond; `copyExternalImageToTexture` by bands is not measured.

## The switch's plumbing, part 3: the seam, proposed (not built, 2026-12-20)

Written for Aaron's approval; `client/src/main.js` is not changed by this lane. The smallest inert seam is **two lines**,
both reading one global that only a second entry page sets:

At `main.js` 371 (the renderer's construction), the line becomes:

```js
  renderer = window.__weGpu ? await window.__weGpu.renderer() : new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: true });   // stencil: the herd silhouettes mask out the herd's own bodies (herdSilhouette.js); __weGpu: a WebGPU entry page's renderer (client/webgpu-game.html), absent on index.html
```

Before `main.js` 1059 (`await w.next('compile');`, the warm-up), one new line:

```js
  if (window.__weGpu) await window.__weGpu.port(w, renderer);   // a WebGPU entry page puts the built world on node materials (absent on index.html)
```

**Why inert.** Nothing in `client/index.html` or `client/src` sets `window.__weGpu`; on the game's page the first line
evaluates the same `new THREE.WebGLRenderer(...)` with the same arguments (the `await` sits on the branch not taken)
and the second is one property read that is false, with no `await` on that path, so the build's order of tasks is the
same. `unchanged.sh` at 0 levels would be the proof once it is in (not run: the lines are not in).

**The entry page** (`client/webgpu-game.html`): `index.html`'s markup and styles, its import map with `three/webgpu`
added, and one module script that (1) asks for `navigator.gpu` and an adapter and, without them, replaces itself with
`index.html` and the same query (the fallback policy of 2026-12-19); (2) sets `window.__weGpu = { renderer, port }`:
`renderer()` builds `WebGPURenderer({ antialias: true, stencil: true, powerPreference: 'high-performance' })`, `await
init()`, fills in what `main.js` reads that it lacks (`info.programs`, `properties`, `renderLists`: the stock's item
3, as shims that keep the warm-up's bookkeeping working), watches `device.lost` (dispatch `webglcontextlost`, then the
reload of part c), and returns it; `port(w, renderer)` calls the page's `port*` functions on the world's modules (the
ones `client/src/gpu/main.js` calls today on its own instances), sets the page's output (`NoToneMapping`, the
materials' own transform) after `main.js` set ACES, and starts the release sweep (part b) and the trail writer (part a,
in place of `paintTrails`'s GL program); (3) imports `./src/main.js`. The client modules with WebGL-only code that is
not a material (`gpuTimer.js`, `gpuUpload.js`, `gpuRelease.js`) are swapped for their WebGPU forms by the entry's import
map (an import map can map a module's full URL, so `main.js`'s `./gpuTimer.js` resolves to `gpu/frameTimer.js`'s
wrapper there), with no line in `main.js`; that mapping is not tried.

**What would still draw wrong**, module by module, with that seam in and today's ports applied (from the census and the
Status table; a `ShaderMaterial` or a patched material on `WebGPURenderer` does not draw):
- *Drawn right as far as checked:* the terrain and sky, sun shadows and contact AO, every tree tier and the impostors,
  the shrub field, grass, rocks, water, the skinned herds and their shadows, the spirit's view, the ground cover (forbs,
  emergents, litter, fruit), the start screen's globe, map, relief and rings (the last in another lane), the herds'
  trails (part a).
- *Not drawn or wrong:* `animalModels.js`'s remaining twins and `birdWing.js` where module 10 has not reached them,
  `hero.js`'s fur shells (`onBeforeRender`) and `herdSilhouette.js` (stencil), the player's raven (`raven.js`),
  `closeLife.js`, the squirrel's cut (`squirrelControl.js`), `weather.js` (another lane), the senses' overlays
  (`scent`, `sight`, `sniffWave`, `quarry`, `forage`), `carrion.js`, `acorns.js`, the dig (`dig`, `digCarve`,
  `digRoots`), `roadsOverlay.js`, `firstSession.js`'s beacons, the close tier's leaf level (`treegen.js`
  `leafMaterial`), and the micro patch's frame (ported, not matched: Aaron's call).
- *Wrong without the entry's swaps:* the warm-up (`renderer.info.programs`, `properties`, `renderLists`, and
  `compileAsync` skipping frustum-culled meshes: the first frames would compile what the warm-up did not), `?gpu=1` and
  the adaptive scale (`GpuTimer` calls `getExtension` on a `GPUCanvasContext` and throws), the load's two image uploads
  (part d's stall), the JS heap (part b), and `disposeGpu`'s `gl.deleteTexture` (never reached: nothing is banded on
  WebGPU).

### The game's seam, added (2026-12-20, on Aaron's yes)

Aaron said "Add the seam" on 2026-12-20. The two lines proposed above are now in `client/src/main.js`, each under a
comment line of its own:

```js
  renderer = window.__weGpu ? await window.__weGpu.renderer() : new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: true });
  ...
  if (window.__weGpu) await window.__weGpu.port(w, renderer);
  await w.next('compile');
```

Nothing sets `window.__weGpu` yet: `client/index.html` never will, and the entry page that does
(`client/webgpu-game.html`) is the next lane. The game's picture before and after the edit, the same held frame from
each (`unchanged.sh`, a temporary copy pointed at the viewer, deleted after): home from 150 m, 0 levels at every pixel;
home at a coyote's eye with every tree tier (`PREP='{shadows:true,trees:"all"}'`), mean 0.000, the largest single
difference 1 level (that pose's own floor: the wind between two loads); Lamar at eye level, 0 at every pixel. The
module passes the ES-module syntax check and the 506 unit tests pass.

### The orchestrator's check of the switch's plumbing (2026-12-20, at the merge)

Four overlaps at the merge (the Status table, this document's sections, the harness README, and `state.js`, where two
lanes had appended before one closing brace), each resolved by keeping both sides. No file under `client/` outside
`client/src/gpu/` in the diff: `client/src/main.js` and `client/index.html` are untouched. The three new modules, the
merged `gpu/main.js` and `state.js` pass the ES-module syntax check; the 506 unit tests pass on the staged merge.
`plumbing.sh` on my own Chrome, no lane running:

- **Trails**, at a pose of my own (Lamar, December, eye level 6 m from an animal of the herd by (2420, -7790), trails
  worn by the script's seed): `trailCheck` on both backends 1,941 cells of 1,941, level 0 `same`, no cell differing.
  The frame without the animals against the game's: on the fallback 6.19 without the writer, 0.000 (max 8) with it; on
  WebGPU 6.82 without, 1.54 with (the eye-level ground's own speckle).
- **Release**: `release=dry` 156 arrays, 27.7 MB, none finalized; `release=1` all 156 finalized; the held frame `same`
  after the sweep and after the shadows run again. The heap figures (547 and 556 MB) say nothing, as the lane wrote.
- **Device loss**: on WebGPU `device.destroy()` resolves `device.lost` (`destroyed`), three's flag stays false and 180
  frames run on with no error; on the fallback three's `onDeviceLost` and `webglcontextlost` both fire. The reload
  rebuild: ready again in 3.5 s.
- **Uploads**: whole, the 4000 px ground photo 61 ms in one call and the masks 37 ms; in bands of 400 rows the worst
  call 1.6 to 1.7 ms. The far atlases' banded test fails in `writeTexture` ("Overload resolution failed"), as the lane's
  "not measured" says: their data is freed after upload.

The seam's two lines read against `client/src/main.js` as it stands: line 371 is the renderer's construction inside
`async function main()`, and the second line sits before `await w.next('compile')`. With `window.__weGpu` unset the
first is the same constructor call with the same arguments and the second one falsy property read. Not added; Aaron's
call.

Not re-run by me: the frame timer against the wall and the adaptive scale (`plumbing.sh timer`), the null drop's throw.

### Frame times owed since three lanes ran together (2026-12-20, 12:00, no lane drawing, load 7 to 8)

Wall time of the held frame, median of the harness's rounds (min to max), on my own headless Chrome; the page with only
the module under test and what its harness holds (no trees, grass or shrubs unless said):

| Frame | Game (WebGL client) | WebGPU | Fallback (`gl=1`) |
|---|---|---|---|
| Lamar, December, eye level 7 m from the hero bison herd (animals with every kind, casters, planar shadows) | 10.13 ms (9.14 to 10.88), 82 calls | 11.06 (10.64 to 11.38), span 10.53 | 13.26 |
| Lamar, December, the spirit's view from 40 m over the herd, animals on | 7.36 (6.98 to 7.67) | 7.61 (7.41 to 8.89), span 7.42 | 10.01 |
| the same without the spirit's passes | 7.13 | 6.44 | 7.73 |
| the start screen, home chosen, unported bodies hidden | 2.48 (2.03 to 3.64) | 2.91 (2.39 to 3.82) | 4.65 |
| home, December, the litter at the fox's scale | 7.68 (7.30 to 10.43) | 7.15 (6.60 to 7.38), span 6.81 | 9.15 |
| home, July, the forbs at eye level | 7.73 (6.87 to 9.95) | 8.16 (7.94 to 8.41), span 7.95 | 10.89 |
| home, December, snow from 30 m | 6.03 (5.26 to 7.58) | 5.04 (4.76 to 5.28), span 4.84 | 6.37 |

Read plainly: WebGPU is ahead on three of these frames and behind on four, by 3 to 17 %, with ranges that overlap on
all but the hero herd (9 % behind, 10.64 at its best against the game's 10.13 median) and the snow (ahead). None of
these is the ship gate's frame (the start view with everything on), which has still not been timed with every module
together; that page loads but nobody has held and timed its frame. The fallback is a quarter to a half slower than
the game throughout, which no longer matters to the gate (decisions, 2026-12-19). The load of 7 to 8 was not the
lanes': something else on the machine was busy, so these are indicative, not the gate's measure.

## The start screen: the stock, taken first (2026-12-20)

Written before any of the start screen's porting. Read from `client/src/title.js` (1,432 lines: `TitleScreen`),
`mapGlobe.js` (`MapGlobe`, `TileOutline`, the lat/lon helpers), `relief.js` (`Relief`), `bodyRing.js` (`BodyRing`,
`bodiesOf`), the callers in `client/src/main.js` (`openTitle`: the screen made with the page's shared `WebGLRenderer`,
`ownsCanvas` keeping the world's loop off the canvas while it is up) and `client/index.html` (`#opening`, `#boot`,
`title.css`), and a probe of the running screen (`client/?hub=stub`, 1280 x 800 CSS at pixel ratio 1.5): 19 places, 32
map tiles drawn at rest from space, 118 once Lamar (`utm12n_557_4964`) is chosen; Lamar's rings 74 bodies (15 on the
skin path, 56 on the part rig, 3 procedural part bodies: `animalSums.js` `animalKind`), its relief with its winter herd
dots, no skeins in December.

**What the screen draws, and with what.** Two scenes through one camera each, both on the page's renderer:

| Object | Kind | Inputs | State | Draws |
|---|---|---|---|---|
| the stars (`TitleScreen.stars`) | `ShaderMaterial` on `THREE.Points`, 1,500 points on a sphere of 40 about the camera | `position`, `aSize`, `aPhase`, `aDelay` (from `Math.random` at construction: each load's differ); `uT`, `uDpr`, `uIn`, `uGlint`, `uFade` | additive, transparent, no depth write, `toneMapped` false (the sRGB encode only), renderOrder -1; `gl_PointSize` max(1.5, 2.4 aSize uDpr (1 + glint/2)) px, `gl_PointCoord`; turned and moved to the camera each frame | the stars twinkling in, each at its own delay |
| the globe (`TitleScreen.globe`) | `ShaderMaterial` on a sphere of 0.996 (128 x 80) in the earth group | `map` (`assets/earth/bmng_MM.jpg` for the month, sRGB, anisotropy 8, mipmapped), `sunDir` (a Vector3 the screen moves), `exposure`, `fade` | opaque, `toneMapped` (ACES at the renderer's exposure, then sRGB, by `#include`) | the earth in the spirit view's palette (the post pass's hue pull and contrast written into the shader), the night side faint blue |
| the dots (`TitleScreen.dots`) | `ShaderMaterial` on `THREE.Points`, one per built place | `position` (the places' unit vectors), `aSize`, `aGlow` (the players' count), `aHot` (the hovered place); `uDpr`, `uFade`, `uLift`, `uCenter` (the earth's position, by reference) | additive, no depth test or write, renderOrder 4, `frustumCulled` false; a dot past the earth's horizon is put outside the clip volume (`gl_Position.z` 2, size 0); size by distance, `discard` outside the disc | the warm dots, larger and whiter with players, the hovered one larger still |
| the map (`MapGlobe`, `mapGlobe.js`) | a `ShaderMaterial` per drawn Web Mercator tile (a 16 x 16 or 32 x 32 grid on the sphere, positioned at its centre), made lazily in `update` | `map` (the tile's picture or an ancestor's: an `ImageBitmap` from `mapTiles.worker.js`, which draws OpenFreeMap's vector tiles on an OffscreenCanvas of 512 px; sRGB, mipmapped, anisotropy 8, `flipY` false), `rect` (the part of the picture), `mixA`, `sunDir` | transparent (normal blending of the encoded colour), depth write on, renderOrder 1; the sRGB encode, no tone map | OpenStreetMap's map over the earth, half over it from space, all of it near |
| the tiles' outlines (`TileOutline`) | `ShaderMaterial` per place (a ribbon of 96 x 2 vertices) | `position`, `side`; `width`, `lift`, `color`, `opacity` | transparent, no depth test or write, `DoubleSide`, renderOrder 3, `frustumCulled` false; `gl_FragColor` raw (no encode) | the chosen tile's square on the ground, the others' up close |
| the relief (`Relief`) | `ShaderMaterial` on a 192 x 192 grid with walls, built from the tile's `heights.png`, `canopy*.png`, `water.png` when a place is chosen | `position`, `color` (vertex colours), `normal` (computed); `sunDir`, `lightNW`, `opacity` | `DoubleSide`, depth write, transparent while it fades in (0.8 s) and out, opaque at 1; renderOrder 2; the sRGB encode | the chosen place as an exaggerated relief model; its child the winter herds' dark boxes (one geometry, the same material) |
| the skeins (`Relief.skeins`) | `MeshBasicMaterial` on an `InstancedMesh` of boxes (up to 800) | instance matrices from `skeinPlan.js` at `Date.now()` each frame; `opacity` | transparent, `toneMapped` (ACES and sRGB), renderOrder 3 | spring and fall migration V's over the relief (none in December) |
| the rings' tracks (`BodyRing`) | `MeshBasicMaterial` on a `RingGeometry`, four | `color`, `opacity` | additive, no depth write, `toneMapped` false, renderOrder -2 | each ring's faint track |
| the halo | `ShaderMaterial` (`HALO_FRAG`) on a plane | `uCol`, `uA` | additive, renderOrder 1; raw output | the ring under the chosen body |
| the beams | `ShaderMaterial` (`BEAM_FRAG`) per body on an open cylinder | `uCol` (the soul's colour, `animals.js` `rarityColor`), `uA` | additive, `DoubleSide`, renderOrder 2; raw | the beam each body arrives and leaves in |
| the contact shadows | `ShaderMaterial` (`SHADOW_FRAG`) per body on a plane | `uA` | transparent, no depth write, renderOrder -1; raw | a soft dark ellipse under each body |
| the bodies | `animalMaterial` (`MeshLambertMaterial`, vertex colours, flat shaded, the animals' chain on `onBeforeCompile`) with `bodyRing.js`'s own `patchLambert` (`PLAIN`: no atmosphere, no fog) and `ringPatch` (`uFlash`, `uFlashCol`, `uAlpha` after the dithering chunk), on an `InstancedMesh` of one | the model's attributes (the skin path: `skinIndex`, `skinWeight`, the bone texture; the part rig: `aPart`, `aPartW`, `aPivot`; `aAnim`, `aAnim2`), the ring scene's `HemisphereLight` and `DirectionalLight` | `toneMapped` false; transparent with no depth write while fading (reduced motion) | each animal the spirit can take there, standing or on the wing |
| the spirit (`Wisp`, `spirit.js`) | the wisp's ribbons, mist (`Points`, 7) and core sprite | as the spirit's view's (above) | as there | the spirit in the rings' middle |

So the four modules hold 9 `ShaderMaterial` kinds (stars, globe, dots, map tile, outline, relief, halo, beam, shadow),
two chunk patches (`bodyRing.js`'s `PLAIN.patchLambert` and `ringPatch`, on the animals' `animalMaterial` chain), three
built-in materials that need a node material of their own for the client's output transform (the tracks' and skeins'
`MeshBasicMaterial`; three would convert them, but onto the renderer's linear output), two point sets (stars and dots;
the wisp's mist is the spirit's, already quads on the page) and the wisp's three materials (ported with the spirit's
view: `gpu/spirit.js` `portWisp`).

**Render state.** No render target, no readback, no stencil. `TitleScreen.frame` draws with the shared renderer and
leaves it as it was: `setRenderTarget(null)`, `setScissorTest(false)`, `setViewport(0, 0, W, H)`, `autoClear` true and
the clear colour black, `render(scene, cam)`; then `BodyRing.render` (when a place is chosen and its tile is on screen)
turns `autoClear` off, `clearDepth()`, and renders its own scene through its own camera (the earth camera expressed in
the tile's frame, `frameCam`, with the earth camera's view offset); both are on `WebGPURenderer` (read in r186.1:
`setScissorTest`, `setViewport`, `clearDepth`, `getClearColor(target)`, `getClearAlpha`). The camera's view offset
(`setViewOffset`) centres the looked-at point in the space the side panels leave. Other renderer calls:
`renderer.capabilities.getMaxAnisotropy()` (the globe's and the map's anisotropy: `WebGPURenderer` has no
`capabilities`; its `getMaxAnisotropy()` is the same number), `renderer.initTexture(t)` (exists), `getPixelRatio`,
`getSize`, and `BodyRing.load`'s `compileAsync(holder, cam, scene)` before each body pops in (exists, the same
arguments). `wispLoop.js` is the card screen's (`arrival.js`, `?cards=1`), not this screen's: it keeps its own WebGL
context.

**The CPU per frame** (none of it touches a shader; it stays as it is, and the page runs it): the tweens (the landing,
the sun's swing, the map's fade, the flights), the camera from yaw, pitch, alt, tilt and lens with the view offset from
the DOM's panels, the stars' turn and `uT`, `uIn`, the map's quadtree (`update`: tiles chosen, pictures asked of the
worker, meshes made and dropped), the relief's fade and the skeins' matrices, the dots' fade and lift, the outlines'
widths, and the rings' turns, levels, each body's place, scale, facing, beat, beam and shadow, the halo, and
`Wisp.update`.

**The states and how to hold them.** (1) The title over the stars (loading), (2) the landing (the earth rising and the
title moving up), (3) the globe at rest, turning, the map half over it and the dots lit, (4) a place hovered (its dot's
`aHot` 1, its label shown in the DOM), (5) a place chosen: the flight (5-8 s), then the relief fading in and the rings'
bodies popping in as their models load, the rings turning, (6) the flight in (Start: the camera sinking toward the place
while the screen fades to black in CSS). Every frame is `TitleScreen.frame`: the CPU update, then the two renders.
Held: the screen's loop stopped (`frame` replaced by a no-op on the instance, so its `requestAnimationFrame` is not
taken again), the draw alone (the two renders as `frame` makes them) repeated at will. Reproduced on another page: the
page builds the client's own `TitleScreen` (with the stub hub, as the game's `?hub=stub`), holds it the same way, and
sets every drawn value from a dump of the game's: the camera (position, quaternion, lens, view offset), the earth
group, the stars' arrays (random per load) and transform, every uniform, the dots' arrays, the outlines', the map's
drawn tiles (each tile's key, its picture's key, `rect`, `mixA`; the pictures themselves made by the page's own worker
from the same vector tiles and checked by checksum), the relief (built by the page's own `Relief` from the same files,
checked by checksum; its opacity and the skeins' matrices dumped), the rings (each body's transforms, uniforms and
animation arrays, the ring camera, the halo and tracks, the wisp's arrays and its mist texture's bytes). The page's
time is never run for a held frame. The screen fetches place data (`features.json`, the territories, the relief's
rasters, the bodies' lists and models: the repo's own files) and the map's vector tiles from OpenFreeMap (as the game
does); it needs no hub: `?hub=stub` answers as one, and nothing signs in.

**Where the WebGPU form lives.** `client/webgpu.html` is a world page (a tile's terrain and sky with the modules
ported so far): the start screen draws none of that. Its own page, `client/webgpu-title.html` with
`client/src/gpu/titleMain.js`, builds the client's own `TitleScreen` (stub hub) on a `WebGPURenderer` (`?gl=1` its
WebGL2 backend), set to the convention's output (no tone mapping, linear output, each material its own transform),
with a `capabilities` stand-in for `getMaxAnisotropy`, and swaps node materials onto the screen's objects as they are
made: the stars, globe and dots at once (`gpu/title.js`), the map's tiles after each `update` and the outlines at once
(`gpu/mapGlobe.js`), the relief after each `build` (`gpu/relief.js`), the rings when a place is first chosen and each
body before its `compileAsync` (`gpu/bodyRing.js`, through the page's renderer). Each swap is the page's: an instance's
method wrapped, never the client's class. The points become instanced quads over the client's own arrays (WebGPU draws
a point one pixel wide), drawn as children of the hidden-material `Points` so they keep its transform, order and
visibility. The bodies: the skin path through `gpu/animals.js`'s exported `skinMaterial` (its vertex stage: the skin
body and the varyings) with the rings' own Lambert under the ring scene's two lights, `ringPatch`'s flash and fade, and
the sRGB encode; the part rig, the procedural part bodies and anything else wait on the animals lane and are hidden on
both sides of a comparison.

**The order of parts.** (1) The globe with the stars and dots. (2) The map (its tiles and the outlines). (3) The
relief (with the herd boxes and skeins). (4) The rings (tracks, halo, beams, shadows, the wisp, the skin path's
bodies). Each is checked as the other modules were: a page-side record of the screen's state against the game's from
one dump (`titleCheck`), held frames game | WebGPU | `gl=1` in each state (at rest, a place hovered, a place chosen with
its relief and rings), each module's change (the frame with it against without it, on both sides), and the globe at
rest's frame time on the game, WebGPU and the fallback by wall time.

## The start screen, part 1: the page, the globe, the stars and the dots (2026-12-20)

**The page.** `client/webgpu-title.html?tile=<id>` (`&gl=1` the WebGL2 backend) with `client/src/gpu/titleMain.js`: the
client's own `TitleScreen` with `hub: 'stub'` and no `onSelect` (a chosen place builds no world), on a
`WebGPURenderer` as the game's (antialias, pixel ratio at most 1.5) set to the convention's output, with
`renderer.capabilities = { getMaxAnisotropy }` (the only thing `title.js` and `mapGlobe.js` read from it). The page's
`renderer.render` runs `syncShared` and each port's sync first. The ports are swapped on right after the constructor,
before the screen's first frame. Parts not yet ported are stubbed on the page instance (the map's `update`, the
relief's `show`, the ring's `render` and `show`) and hidden on both sides of a comparison. The harness handle is
`window.__wgt` (`hold`, `run`, `applyState`, `check`, `capture(parts)`, `wall`).

**The port** (`client/src/gpu/title.js`): `earthMaterial`, `starMaterial`, `dotMaterial` write out `EARTH_*`, `STAR_*`
and `DOT_*` with the same constants and order, reading the client's `{ value }` uniforms (`live`: a uniform node
refreshed at each render call). The globe ends in `clientOutput` (its GLSL includes the tone map). The stars and dots end
in the sRGB encode alone (`toneMapped` false). GLSL's `smoothstep(1.0, 0.3, r)` and `smoothstep(0.55, 0.15, r)` (edge0 >
edge1) are written out (`smoothstepF`), since WGSL leaves them undefined. `pointQuads(points, mat)` draws a `Points` as
instanced quads: a child mesh whose instanced attributes share the points' own arrays (position as `iPos`; re-uploaded
when the client's attribute's version moves), `gl_PointSize` as `clip.xy += k * size / screenSize * clip.w`, and
`gl_PointCoord` from the corner. The `Points` gets a material with `visible` false, so its children still draw with its
transform, order and visibility. The dots' horizon test keeps the GLSL's answer (a vertex outside the clip volume). A
quad whose centre is past the screen's edge still draws its inside half where GL drops the whole point: at most a star's
few pixels at the frame's edge.

**The state** (`client/src/gpu/titleState.js`, imported by both sides; game side `scratch/webgpu-port/titleState.js`,
driver `scratch/webgpu-port/title.sh <rest|hover|chosen|flight>`): `hold` (the instance's `frame` a no-op),
`drawTitle` (the two renders as `frame` and `BodyRing.render` make them), `hide(parts)`, `titleState` (camera with view
offset, earth group, stars' four arrays (random per load) and uniforms, globe, dots' arrays and uniforms, every outline's
transform and uniforms), `applyTitle`, `titleSums` (counts and checksums of the geometry and the client's own material
types, read back), `titleCheck` (`before`: the uniforms the page's own screen had otherwise before the apply;
`uniforms`, `records`, `state` after it). The game's held frame is captured with its alpha cleared to 1 (the canvas
keeps alpha), the page's as `gpu/main.js` does.

**The check** (Lamar faced, 1920 x 1200 drawing buffer, map, outlines, relief and rings hidden on both sides):

| State | page check (WebGPU, gl=1) | game vs WebGPU: mad, gt8, max | game vs gl=1 | each part's change, game vs WebGPU: diff_mad, touched_gt8 |
|---|---|---|---|---|
| at rest | uniforms, records, state `same` | 0.009, 0.0003, 45 | 0.001, 0, 31 | stars 0.0002, 0.037 (max 31); dots 0.0004, 0.0002; globe 0.0086, 0.0005 |
| Hoh's dot hovered | `same` | 0.009, 0.0003, 47 | 0.001, 0, 36 | dots 0.0004, 0.0002 (gl=1: 0.0004, 0) |
| Lamar chosen (landed, close) | `same` | 0.003, 0, 53 | 0.000, 0, 2 | dots 0.0001, 0; globe 0.0028, 0 (stars off screen) |

`before` at rest held `stars.uT`, `stars.uIn`, `dots.uFade` (the page's own clock), and once chosen also every
outline's uniforms and `dots.uLift`: all carried over by the dump. The WebGPU frame's worst block is the globe's limb and
its grazing texels (the earth picture's anisotropic and mip sampling: WebGPU's sampler, not the shader; on the fallback
the same block is 0). The stars' touched pixels differ by up to 31 on WebGPU and on the fallback alike: a star's quad
against its point at the frame's edge and in the sub-pixel coverage of the smallest (1.5 px) points.

**Frame time, the globe at rest** (wall time of the held frame, 16 draws a round, median of 9, the map, outlines,
relief and rings hidden; indicative, other lanes on the GPU, load average 10-13): the game 0.69 ms, WebGPU 0.40 ms,
the fallback 0.62 ms.

## The start screen, part 2: the map and the outlines (2026-12-20)

**The port** (`client/src/gpu/mapGlobe.js`): `mapTileMaterial` (MAP_*: the picture's part, lit softly by the title's
sun, faded by `mixA`; the sRGB encode) and `outlineMaterial` (LINE_*: the ribbon as wide as `width` times its distance;
raw colour, transparent, no depth test, `DoubleSide` drawn in two passes as the WebGL renderer draws a transparent
double-sided material). `portMap(T)` swaps the outlines' materials at once and wraps the page instance's
`MapGlobe.update`, so each tile mesh it makes gets its node material straight after (a tile keeps its mesh and material
for its life). A tile's picture changes as its own or an ancestor's comes and goes. Its texture node takes the
uniform's picture in the mesh's `onBeforeRender`, not through `shared.js`'s `st`, whose registry would keep every
tile's uniforms for the page's life. The outline (and the stars) use `highpModelViewMatrix` (the model-view matrix
made on the CPU, as GL's `modelViewMatrix` uniform is): with TSL's default (the product in the shader, in float32) the
outline sat a pixel off near the ground.

**The state.** The dump carries the map's fade and each drawn tile: its key, its picture's tile (its own or an
ancestor's), `rect`, `mixA`, its position. `applyMap` runs the page's own quadtree at the dump's camera until every
picture the dump draws is the page's own: its own worker draws them from the same vector tiles, so nothing is carried
but keys. It then puts the meshes in the dump's order with its rects and fades. `mapPictures` checksums each drawn
picture's pixels on both sides (an `ImageBitmap` read back on a 2D canvas). Held means the player counts too: the stub
hub's counts move the dots' sizes and glows every few seconds, so `hold` makes the instance's `setCounts` a no-op, and
the dots are applied last.

**The check** (Lamar faced; relief and rings hidden):

| State | page check (WebGPU, gl=1) | game vs WebGPU: mad, gt8, max | game vs gl=1 | the change, game vs WebGPU: diff_mad, touched_gt8 (gl=1) |
|---|---|---|---|---|
| at rest (32 tiles, 32 pictures, mix 0.5) | records, state `same`, pictures `same (32)` | 0.010, 0.0003, 44 | 0.001, 0, 29 | map 0.009, 0.0005 (0.0001, 0) |
| Lamar chosen (118 tiles, mix 1, two outlines) | `same`, pictures `same (118)` | 0.014, 0.0004, 55 | 0.000, 0, 2 | map 0.011, 0.0007 (0.003, 0.0003); outlines 0.0125, 0.086 (0, 0) |

On the fallback the map and the outlines are the game's to two levels. On WebGPU the map differs at the limb's grazing
texels (the sampler, as the globe), and the outlines by an edge: one side of each ribbon a fraction of a pixel off
(signed mean over the touched pixels about 0, so no shift in colour, and none on the fallback with the same nodes).
Its cause is not found. A float32 product in the shader was the first one, and it went with `highpModelViewMatrix`.

**Frame time, the globe at rest with the map** (as part 1; load average 13-23): the game 0.91 ms, WebGPU 0.51 ms, the
fallback 0.69 ms. An earlier run at a busier moment gave 1.58, 1.25 and 1.40.

## The start screen, part 3: the relief (2026-12-20)

**The port** (`client/src/gpu/relief.js`): `reliefMaterial` (VERT and FRAG: vertex colours lit by the title's sun and
the fixed northwest light; the sRGB encode; `DoubleSide`, depth write, transparent while it fades) on the relief and
its herd boxes (one material, as in the game). `skeinMaterial` stands in for the skeins' `MeshBasicMaterial`: its
colour and opacity with the client's ACES and encode, since the game's is tone mapped. `portRelief(T)` wraps the page
instance's `Relief.build`, so the model's materials are swapped as it is made. `Relief.update` sets `transparent`
directly as the model fades. GL changes the blending at the next draw, but a WebGPU pipeline holds its blending, so the
port's sync sets `needsUpdate` when `transparent` changes. Without that the model would keep its fading pipeline at
full opacity.

**The state.** The relief's id, transform, uniforms, `transparent`, its exaggeration and range, and each part (relief,
herd boxes, skeins: visibility, and for the skeins the count, matrices and opacity, which `Date.now()` sets each frame).
`applyRelief` has the page's own `Relief` build the same place from the same files (`heights.png`, the canopy,
`water.png`, `herds.json`), then sets the dump's values. `reliefSums` checksums each part's index count, positions,
normals and colours, so the two builds are shown to be the same.

**The check** (Lamar chosen, landed, relief at full opacity; the rings hidden; December, so the skeins have count 0):

| | page check (WebGPU, gl=1) | game vs WebGPU: mad, gt8, max | game vs gl=1 | relief's change, game vs WebGPU: diff_mad, touched_gt8, signed (gl=1) |
|---|---|---|---|---|
| Lamar chosen | records (the relief's three parts' geometry), state, pictures `same` | 0.061, 0.0027, 124 | 0.000, 0, 2 | 0.053, 0.014, about 0 (0, 0, 0) |

On the fallback the relief is the game's to two levels. On WebGPU it differs at single pixels along the relief's
small triangles' edges and its walls against the map, with a signed mean of about 0. The ribbon's edge in part 2 is the
same kind of thing. The nodes are the same on both backends, so this is WebGPU's rasterization or its depth range
(three's WebGPU projection has z in [0, 1]) at the earth's scale, not the shader. The skeins' material is built but not
seen in a frame: none fly over Lamar in December. A frame with them needs the date moved on both sides, and that was
not done.

## The start screen, part 4: the rings (2026-12-20)

**The port** (`client/src/gpu/bodyRing.js`):

- `trackMaterial` replaces the tracks' `MeshBasicMaterial` (colour and opacity, encoded, additive).
- `haloMaterial`, `beamMaterial` (double sided, so two passes as in GL) and `shadowMaterial` write out `BEAM_VERT`
  with `HALO_FRAG`, `BEAM_FRAG` and `SHADOW_FRAG`. The halo's reversed `smoothstep`s are written out.
- The wisp goes through `gpu/spirit.js`'s `portWisp`, the spirit view's own port, used as it is.
- The bodies on the skin path use `gpu/animals.js` read-only. A `portAnimals` over a stand-in group (`{ drawn: { code:
  { tiers: [mesh], model } } }`) makes `skinMaterial` for each mesh: its body, its varyings and its per-instance
  buffers, synced by the port's own `sync`. The page then replaces the material's `outputNode` with the rings' own:
  three's Lambert under the ring scene's `HemisphereLight` and `DirectionalLight` (read from the light objects, in view
  space at each render), flat normals from the view position's derivatives, BRDF / pi, the sRGB encode alone
  (`toneMapped` false), then `ringPatch`'s flash over the encoded colour and its alpha. No atmosphere, no fog, as
  `bodyRing.js`'s `PLAIN` patch has it.

Three gaps between the skin material and the rings, each closed on the page alone:

1. The rings' geometry has no `aClip` or `aBend`. The page adds them as (0, 0, 0, 1), which is GL's value for a missing
   attribute, and the poses match the game's (the bodies' change on the fallback is within 2 levels).
2. `skinMaterial` places a body by its instance's matrix alone, since the world's meshes have the identity. The ring's
   meshes are placed and scaled by their groups, so the port writes each body's world matrix into its one instance
   before each render.
3. `BodyRing.step` sets `transparent` and `depthWrite` on the client's material when a body fades (reduced motion). The
   port mirrors them onto the node material and rebuilds its pipeline when they change.

`portRing` swaps the tracks, halo and wisp when the screen makes its `BodyRing` (its first choice; the page wraps the
instance's `choose`), and each body before its `compileAsync`: the page wraps `renderer.compileAsync` to swap first.
The part rig (56 at Lamar), the procedural part bodies (3) and anything else wait on the animals lane. Their meshes are
hidden on the page, and the game's frames are taken with them hidden too (`hide('unported')`). Their beams, shadows
and halo are ported and drawn.

**The state.** The ring camera (the earth camera in the tile's frame, with its view offset), the world group, each
ring's turn, group and track, the halo, and every body's state, holder, inner and mesh transforms, flash, fade,
flash colour, `transparent` and `depthWrite`, `aAnim` and `aAnim2`, its beam and its shadow. Also the wisp's arrays,
core and `uScale`, and its mist texture's bytes (`Math.random`'s, per load). The page makes its ring by choosing the
place, as the screen does, shows the tile, waits for every model, and then sets the dump's values. The rings are
applied first, because choosing moves the screen's own state, and everything else is set after. `ringSums` checksums
each body's kind, positions, colours, normals and material type, the wisp's arrays and the mist texture.

**The check** (Lamar chosen, landed, the relief in, all 74 bodies loaded, the rings turning; the 59 bodies waiting on
the animals lane hidden on both sides):

| | game vs WebGPU: mad, gt8, max | game vs gl=1 |
|---|---|---|
| the whole frame | 0.119, 0.006, 124 | 0.000, 0, 9 |

| Each part's change (with against without) | WebGPU: diff_mad, touched_gt8, touched_signed | gl=1: diff_mad, touched_gt8 |
|---|---|---|
| the map | 0.023, 0.0016, about 0 | 0.000, 0 |
| the outlines | 0.010, 0.094, about 0 | 0.000, 0 |
| the relief | 0.054, 0.014, about 0 | 0.000, 0 |
| the rings, all | 0.066, 0.052, about 0 | 0.0004, 0 |
| the 15 skin bodies | 0.052, 0.120, about 0 | 0.0002, 0 |
| the wisp | 0.005, 0.009, about 0 | 0.0002, 0 |
| the tracks, halo, beams and shadows | 0.014, 0.045, about 0 | 0.000, 0 |

The page's check, on both backends: uniforms, records (the bodies' geometry, kinds and materials, the wisp, the mist
texture), state and pictures (118) `same`. Ring: 74 bodies (56 rig, 15 skin, 3 part), wisp shown. On the fallback the
whole start screen is the game's to 9 levels at most and 0.000 on average. On WebGPU every part differs only at edges
and facets, with no signed shift: the relief's and outline's sub-pixel edges (part 3) and, on the bodies, the facet
seams of their flat normals, which come from WebGPU's derivatives. The first check found a bug of the port's own: two
light uniforms shared one `Vector3` as the value their updates returned, so the sun's direction became the sky's and
the bodies came out 20 levels dark on both backends.

**The other states, the whole screen** (no part hidden):

| State | page check (both backends) | game vs WebGPU: mad, gt8, max | game vs gl=1 |
|---|---|---|---|
| at rest (32 map tiles) | all `same`, pictures `same (32)` | 0.010, 0.0003, 47 | 0.001, 0, 47 |
| Hoh's dot hovered | all `same`, pictures `same (32)` | 0.010, 0.0003, 44 | 0.001, 0, 43 |

At rest, each part's change on WebGPU (diff_mad, touched_gt8): the stars 0.0001, 0.058; the dots 0.0005, 0.0002; the
globe 0.008, 0.0006; the map 0.009, 0.0005. The flight in (the camera moving between the states) was not held: every
object it draws is in the states above.

**Frame time** (the held frame's wall time, 16 draws a round, the median of 9; indicative only, with other lanes'
pages drawing, load average 9-15):

| State | game | WebGPU | fallback |
|---|---|---|---|
| the globe at rest (everything drawn) | 1.03 ms | 0.76 ms | 1.08 ms |
| Lamar chosen (relief, rings, 15 bodies; 59 hidden) | 1.96 ms | 2.04 ms | 3.61 ms |

**The game unchanged.** No line of the WebGL client changed: `git diff main` touches nothing in `client/src` outside
`client/src/gpu/`, and nothing in `client/index.html`. Control: the game's start screen at rest was held and dumped,
the page reloaded, the dump applied to the game's own screen (`applyTitle` works on either side), and held again. The
two frames are equal to the bit (mad 0, max 0), with records and state `same`.

**Open.** (1) The part rig, the procedural part bodies and the hero tier on the rings wait on the animals lane's port
of those paths. When it lands, `portRing` takes them through the same `portAnimals` stand-in and the rings' fragment
(the part rig's `aPartW` and the wings' underwing light want their own lines there). (2) The skeins have never been
seen in a frame (December). (3) The WebGPU edge class on the relief and outlines at the earth's scale is not
explained. (4) The page's `Points` are drawn as quads, so a star whose centre is past the frame's edge draws its inside
half where GL drops it.

### The orchestrator's check of the start screen (2026-12-20, at the merge)

One overlap at the merge (the decisions' tail), both sides kept. The diff adds `client/webgpu-title.html` and files
under `client/src/gpu/` and changes no file of the WebGL client; the seven new modules pass the ES-module syntax check;
the 506 unit tests pass on the staged merge (full log read). `title.sh` headless on my own Chrome, on the **home tile**
(`TILE=utm10n_680_4280`; the lane checked Lamar alone), two other lanes running:

| State | `titleCheck` | Fallback (`gl=1`) | WebGPU |
|---|---|---|---|
| the globe at rest | uniforms, records, state `same`; 32 of 32 map pictures equal, both backends | 0.000 (max 36) | 0.009 (max 42) |
| a place's dot hovered | the same | 0.001 (max 42) | 0.009 (max 42) |
| home chosen (relief, rings, the wisp), the unported bodies hidden on both sides (`HIDE=unported`) | the same; 118 of 118 pictures; 8 outlines; 83 bodies on the rings (67 rig, 10 skin, 6 part) | 0.001 (max 9) | 0.118 (max 112; edges and facet seams) |

Run without `HIDE=unported` the chosen state reads 1.33 (fallback) and 1.45 (WebGPU), 2.3 % of pixels over 32: that
is the 73 of home's 83 ring bodies that are not on the page yet (the part rig and the procedural parts), nothing else.
It is the page's real state today: on the home tile the WebGPU start screen shows 10 of 83 bodies. The part rig has
since merged in the world page (`gpu/animalParts.js`, module 10 part 3), so putting it on the rings is the next piece
here. Captures: `scratch/webgpu-port/captures/title_home_chosen_orchestrator.jpg` (hidden on both sides) and
`title_home_chosen_unported_orchestrator.jpg` (as the page is).

Held-frame wall time, chosen state, indicative (load 8 to 10, other lanes drawing): the game 2.16 ms, WebGPU 2.13,
the fallback 3.30; with only 10 bodies of 83 drawn on the page's side this says nothing yet about the full screen.

Not re-run by me: the parts isolated (`PARTS=`), the flight in, Lamar.

## The spirit's view, part 2: the post pass (2026-12-20)

**What is drawn.** The post quad on `postMaterial` (`gpu/spirit.js`): the frame read by
`viewportTexture(screenUV, null, framebufferTexture)`, then `SpiritLook.postMat`'s hue pull and contrast written out in
the GLSL's order (`mod` is three's `x - y * floor(x / y)` on both backends, as GLSL's). The copy is made by the node's
`updateBefore` inside the post render, after the world's pass and before the quad, which is where the client's
`copyFramebufferToTexture` puts it; the client's own call (outside a render) is passed over by the page. The quad's
`uv` would read the frame upside down on WebGPU (the first try did: the copy of the canvas is top-down there);
`screenUV` is the pixel's centre on both backends, as the game's `vUv` is. `&post=0` (page) and `{ post: false }`
(`state.js`) leave the quad out. Part 1's frames had it out on both sides.

**Records, fallback and WebGPU** (everything drawn: the post pass, the veil, glows, columns and wisp; `spiritCheck`
`same` for uniforms, records and the core texture at every pose and backend, as in part 1; "spirit": the change of
all the spirit's passes, "post": the post pass's own, the frame with the quad against the frame with it hidden; each
is `treedelta.py`'s `diff_mad` over the frame, `touched_gt8` over the pixels changed).

| Pose | Date | Souls | Spirit: pixels, mean | Post: pixels, mean | Fallback frame; spirit, post | WebGPU frame; spirit (touched gt8), post (touched gt8) |
|---|---|---|---|---|---|---|
| Lamar over the herds, 40 m | 12-20 | 592 | 98 %, 23.2 | 58 %, 2.05 | 0.001 (max 30); 0.0009, 0.0001 (max 2) | 0.016 (max 71); 0.0057 (0.0001), 0.0034 (0.0000) |
| Home over the pond, 60 m | 12-20 | 428 | 99 %, 6.33 | 56 %, 3.31 | 0.000 (max 29); 0.0002, 0.0000 (max 1) | 0.003 (max 30); 0.0017 (0.0000), 0.0009 (0.0000) |
| Lamar over the river, 60 m (2650, -6540) | 12-20 | 0 | 99 %, 4.85 | 63 %, 2.07 | 0.000 (max 2); 0.0004, 0.0000 (max 2) | 0.008 (max 61); 0.0022 (0.0000), 0.0014 (0.0000) |
| Home over the pond, 60 m | 07-15 | 439 | 85 %, 5.20 | 41 %, 2.61 | 0.000 (max 34); 0.0002, 0.0000 (max 2) | 0.006 (max 34); 0.0023 (0.0000), 0.0013 (0.0000) |
| Lamar over the herds, with the animals (`ANIMALS=1`) | 12-20 | 592 | 98 %, 23.2 | 58 %, 2.05 | 0.001 (max 26); 0.0009, 0.0001 (max 5) | 0.028 (max 80); 0.040 (0.0021), 0.0065 (0.0006) |

The post pass on the fallback is the game's to one or two levels in a handful of pixels; on WebGPU it adds nothing of
its own beyond the frame it is given (its change differs by 0.001-0.003 levels over the frame, no pixel over 8 away from
the animals): the copy is exact and the hue maths the GLSL's. The fallback's 25-34-level pixel group at (960, 832) is
in the frames without the spirit too. With the animals (the skin path on the page, its playable species redrawn on
layer 1 by their own `layers`), the fallback is still the game's; WebGPU adds the animals' outline class (module 10,
part 1). Capture: `scratch/webgpu-port/captures/spirit_lamar_herd_dec.jpg` (game | WebGPU | their difference x8, the
animals in).

**Time** (Lamar over the herds, the frame through `SpiritLook.render`, `wall` 16 frames a round, the median of 9;
WebGPU's `span` beside it; load 9-11 from the other lanes on the same GPU, so indicative only, for the orchestrator to
time at the merge):

| | Game | WebGPU wall (span) | Fallback |
|---|---|---|---|
| all the spirit's passes / the world's pass alone | 12.61 / 9.13 (the latter 5.1-11.1 over rounds) | 9.29 (9.96) / 7.49 (7.53) | 16.42 / 11.87 |
| the copy and the post quad (`k` 1 against 0, the wisp's redraw kept), two alternations in one load | 6.81, 6.91 / 6.93, 6.67 | 7.04, 7.11 / 6.57, 6.47 | 8.49, 8.71 / 7.78, 7.54 |

So the census's unsized item, the post pass's copy of the multisampled canvas on WebGPU, costs about 0.5-0.6 ms here
(the pass ended, the copy, the pass resumed with `load`), against no measurable cost in the game at this load; the
spirit's passes in all cost WebGPU about 1.8 ms of wall time against about 3.5 in the game, and WebGPU stays ahead of
the game with them. `__wg.bench` is not used (its sum, 121 ms, counts the four render calls' queue).

**The game unchanged.** No module of the WebGL client changed in either part (`client/src` outside `gpu/` untouched), so
`unchanged.sh` with `PREP='{shadows:true,spirit:true}'` is the load-to-load control through the spirit's own render:
Lamar over the herds (40 m) and home over the pond (60 m), 0 levels, max 0 (the mist texture carried by the dump into
the second load).

**Not done, and what waits.** The playable species' own layer-1 redraw is whatever the animals' port draws: the skin
path now; the part rig and wings, the hero tier, the procedural bodies and the reptiles with the animals lane. The other
players' wisps (`players.js`) are the same `Wisp` and would take `portWisp`, but the page builds no `RemotePlayers` and
no held pose had one; the souls leaving the dead are ported (the six `SoulPool` wisps) but no held pose had one out
(`souls` 0 at every pose). `sight.js`'s marks can take `columnMaterial` when the abilities are ported. Not checked: a
pose low among animals (the swell, a glow at contact), the arrival's fade (`k` between 0 and 1), dusk (`uGlow`'s
twilight term was at its December value only), the mist sprites at the screen's edge (a GL point whose centre leaves
the screen is dropped, a quad is clipped), and Safari.

### The orchestrator's check of the spirit's view (2026-12-20, at the merge)

The lane branched before the animals' part 2 merged, so the merge met four overlaps (the page's parameter block in
`gpu/main.js`, the Status table, the roadmap bullet, the decisions' tail), each resolved by keeping both sides. Then:
no file under `client/` outside `client/src/gpu/` in the diff; `gpu/spirit.js`, `gpu/spiritState.js`, the merged
`gpu/main.js` and `state.js` pass the ES-module syntax check; `spirit.sh` headless on my own Chrome at three poses of my
own, with the post pass, two other lanes running (no times taken):

| Pose | Drawn | `spiritCheck` | Fallback (`gl=1`) | WebGPU |
|---|---|---|---|---|
| Lamar, July, 40 m over (6700, -4700), yaw 0.5 | 176 glows and columns, the wisp, the post pass | uniforms, records, core `same`, both backends | frame 0.000 (max 18); the spirit's change 0.0002 over the frame; the post pass's 0.000 (max 1) | frame 0.012; the spirit's change 0.0025, 0.004 % of its pixels over 8; the post pass's 0.0021 |
| home, December, 30 m over (2500, -6700), yaw 1.0 | 490 | the same | frame 0.000 (max 23); 0.0003; 0.000 (max 2) | frame 0.030; 0.0058; 0.0046 |
| Lamar, December, 40 m over the herds (2538, -7700), with the animals (`ANIMALS=1`: the spirit and the animals' parts 1 and 2 together, a pairing neither lane ran after the merge) | 592 | the same | frame 0.001 (max 45); 0.0016; 0.0002 | frame 0.043; the spirit's change 0.055, 0.3 % over 8 (the animals' outline grain, redrawn as the spirit sees them); the post pass's 0.010 |

By eye the three frames match; capture `scratch/webgpu-port/captures/spirit_lamar_herd_animals_orchestrator.jpg` (game |
WebGPU | their difference). The unit tests: one failure in 506 on the first run, with the machine's load at 12, which
two further runs did not repeat (506 pass, the second with its full log kept until read); the first run's log was cut
to its tail, so the failing test is not known. The merge changes no Python.

Not re-run by me: any timing, `unchanged.sh`, and what the lane lists as unchecked (other players' wisps, a soul
leaving a body, a glow swelling at contact, the arrival's fade, dusk, mist at the screen's edge).

## The spirit's view, part 1: the veil, glows, columns and wisps (2026-12-20)

**What is drawn.** `?spirit=1` builds the client's own `SpiritControl` on the page (`spirit.js` unchanged: its
`SpiritLook`, `Wisp`s, `SoulPool` and their CPU code; stand-ins for the flight, the raven and the bodies it never enters,
the page's `Animals` with `?animals=1`, else an empty one) and swaps node materials onto its meshes (`gpu/spirit.js`):
`veilMaterial` (the shell; the atmosphere's lobe from `gpu/atmosphere.js` `atmoLobe`, which is the shell's `lobe` and
`lobeMie` term for term, then `clientOutput` for its `tonemapping_fragment` and `colorspace_fragment`), `glowMaterial`,
`columnMaterial` (`soulColumnMaterial`'s), `ribbonMaterial`, `mistMaterial` (the 7 points as instanced quads over the
client's own arrays, `gl_PointCoord` a varying), `coreMaterial` (a `SpriteNodeMaterial` ending in the sRGB encode). Each
reads the client material's own `{ value }`s at every render call (`onRenderUpdate`), the veil's atmosphere uniforms
through `su`. The node materials keep the client's `uniforms` object, since `SpiritLook.update` writes the veil's
through `shell.material.uniforms`. The page draws its frame through the client's own `SpiritLook.render`: the block in
`gpu/main.js` sends a `renderer.render` of the page's scene there (every other render as before), and passes over the
client's `copyFramebufferToTexture` of its own texture (outside a render: see the stock). Running free, the look is
applied after the atmosphere's update (the block wraps `applyWeatherHaze`, the call the client's `main.js` makes right
after `spirit.look`) and the wisp hovers 5.5 m ahead of the camera.

**The held frame.** `state.js` `prep({ spirit: true })` (or `{ post: false }`, the post quad hidden) moves the veil, the
glows, the columns and the seven wisps into the held scene and draws `capture` through `SpiritLook.render`;
`P.noSpirit()` is the frame of the world's pass alone (the look's light kept: it is the atmosphere's uniforms).
`gpu/spiritState.js` (imported by both sides) dumps and applies `k`, `SELF_LIT`, every spirit material's uniforms, the
veil's position, the glow and column records, each shown wisp's arrays and core, the souls' count, the post quad's
visibility and the mist texture's bytes (the game's `Math.random` noise, written into the page's canvas); `spiritCheck`
reads it back. `spirit.sh [pose...]` (`PART=mats` for part 1) runs both page backends.

**Records, fallback and WebGPU** (the post quad hidden on both sides; the spirit's change: `treedelta.py` on the frame
with and without the spirit's passes). `spiritCheck` at every pose and backend: uniforms `same`, records `same` (the
glows', columns', ribbons', mist's and core's sums), the core texture (the page's own canvas) `same` as the game's;
before the apply only the per-frame `uSpirit` (and at December poses `uGlow`) differed, so every constant the page's
`SpiritLook` made is the game's.

| Pose | Date | Souls | Spirit's pixels, mean change | Fallback: frame, change's diff, touched gt8 | WebGPU: frame, change's diff, touched, gt8 |
|---|---|---|---|---|---|
| Lamar over the winter herds, 40 m (2538, -7700) | 12-20 | 397 | 55 %, 21.0 levels | 0.001 (max 25), 0.0008, 0.0000 | 0.016 (max 45), 0.0041, 0.007, 0.0002 |
| Home over the pond, 60 m (5800, -6090) | 12-20 | 431 | 52 %, 3.95 | 0.000 (max 29), 0.0002, 0.0000 | 0.003 (max 29), 0.0010, 0.002, 0.0000 |
| Lamar over the herds, 40 m | 07-15 | 507 | 37 %, 5.12 | 0.000 (max 26), 0.0003, 0.0000 | 0.006 (max 28), 0.0016, 0.004, 0.0000 |

The fallback's frame is the game's but for one pixel group at (960, 832) of 25-29 levels, there with and without the
spirit's passes (so not this module's). WebGPU's differences are the veil's edge along the ridge line (the MSAA
resolve of the terrain's silhouette under a blended layer, the edge class of the other modules) and single pixels on
glow and column edges; no shift (touched signed within ±0.003). The veil is most of the spirit's pixels from the air
(the whole sky); the glows and columns of hundreds of souls the rest.

**The game unchanged**: no module of the WebGL client changed (`client/src` outside `gpu/` untouched).

## The spirit's view: the stock, taken first (2026-12-20)

Written before any of the spirit's porting. Read from `client/src/spirit.js` (867 lines: `SpiritControl`, `SpiritLook`,
`CameraBlend`, `Wisp`, `SoulPool`, the soul columns' exports), the callers in `main.js` (`spirit.look` after
`Atmosphere.update`, `spirit.draw`, `spirit.render` as the world's draw, the warm-up's `compileAsync` of the post
scene), `animals.js` (`SELF_LIT`, `selfLit`, `eachPlayable`, the playable meshes' `layers.enable(1)`), `players.js`,
`sight.js`, `wispLoop.js`, and a probe of the running game at Lamar from the air (2538, -7700, 40 m up, hour 10): the
look full on (`k` 1), the wisp shown 5.5 m ahead of the chase camera, 591 souls' glows and 591 columns, no soul leaving
the dead, no other player; the mist's sprites 70-180 px across (the shader caps them at 480; ANGLE/Metal allows 511).

**What the spirit's view is.** Two halves. The light: `SpiritLook.update`, after `Atmosphere.update` and before the
sky copies its uniforms to the lights, pulls the atmosphere's own `{ value }` uniforms (the sun's colour and light, the
sky light, the haze's colours, density and contrast, the sun's intensity) toward the faint blue-green look and floors
them at dusk. That is CPU code on shared uniforms: the page already draws it (every air pose of the harness is teal),
because the dump carries the uniforms after the look. The passes: `SpiritLook.render`, in place of `renderer.render`,
draws what follows. Neither half is in the held frame the harness has compared so far: `state.js` `capture` renders the
held scene alone, so the post pass, the veil, the glows, the columns and the wisp are in no comparison yet.

**The frame** (`SpiritLook.render(renderer, scene, camera)`, every frame in every form):

1. `renderer.render(scene, camera)`: the world on the camera's layers (0).
2. While the look is on (`k > 0.001`): `renderer.copyFramebufferToTexture(tex)` (a `FramebufferTexture` the drawing
   buffer's size, remade on a resize; Nearest, no mipmaps), then `uWarm = POST_WARM * k`, `uContrast = POST_CONTRAST * k`
   and the post scene (one 2 x 2 quad, an orthographic camera) drawn over the frame with `autoClear` off.
3. While the look is on or the wisp is shown (the arrival, a jump's dive): the camera set to layer 1 and the scene drawn
   again over the post pass, depth-tested against the world's depth: the veil, the glows, the columns, the player's
   wisp, and the playable species' meshes (`animals.js` puts every playable species' drawn tiers on layer 1 as well),
   so these are untouched by the pass. Every light in the scene at construction is put on layer 1 too.
4. While a soul is leaving a body (`SoulPool`) or another player's wisp is live (`players.js`): layer 2 (`SOUL_LAYER`),
   those wisps, in every form.

**The materials** (all on layers 1 or 2: none draws in the world's own pass):

| Material | Kind | Inputs | State | What it draws |
|---|---|---|---|---|
| the veil (`SpiritLook.shell`) | `ShaderMaterial` on a sphere of 30 km about the camera (48 x 24) | the atmosphere's `sunDir`, `skyHorizon`, `skySun`, `hazePhase` (shared objects); its own `uVeil`, `uGlow` (a Color), `uContrast` | `BackSide`, transparent, depth test on, no depth write, `CustomBlending` One / OneMinusSrcAlpha (premultiplied), `toneMapped` (ACES at the exposure and the sRGB encode inside, by `#include`), renderOrder -10, layer 1; shown while `k > 0.001`; its position copied from the camera in `update` | the horizon's mist over the sky (only sky pixels lie behind 30 km), with a blue-violet glow toward the sun at dusk |
| the post pass (`SpiritLook.postMat`) | `ShaderMaterial` on a full-screen quad, its own scene | `tMap` (the copied frame), `uWarm`, `uContrast` | no depth test or write, opaque, `toneMapped` false; `gl_Position = vec4(position.xy, 0, 1)` | the whole frame: warm hues pulled toward grey-blue-green by their distance from the 185 degree axis, contrast taken off about 0.42 |
| the glows (`SpiritLook.glowMat`) | `ShaderMaterial`, an `InstancedBufferGeometry` of a 2 x 2 plane, up to 1,024 instances | per instance `aPos` (vec3), `aColor` (vec4: the soul's colour, its rarity or 2 for a beacon), both `DynamicDrawUsage`; `uSpirit`, `uAmt`, `uTouch`, `uSwell`, `uFar`, `uBubble`, `uBubbleA`, `uLum`, `uReach`, `uRareSize`, `uBeacon` | additive, transparent, depth test, no depth write, `toneMapped` false, renderOrder 9, layer 1; a quad past its reach is put outside the clip volume in the vertex shader | a camera-facing soul at every playable animal present (`animals.eachPlayable`), brightening near the wisp |
| the columns (`soulColumnMaterial`, exported) | `ShaderMaterial`, `soulColumnGeometry` (the same plane, `aPos`, `aColor`, `aH`) | `uAmt`, `uSize`, `uLum` | additive, as the glows, renderOrder 10, layer 1 | a column of light over every soul, its height the species' rarity (`soulColumnHeights`); `sight.js` uses the same material and geometry for the predator's marks (not this lane's) |
| the ribbons and motes (`Wisp.ribbons`) | `ShaderMaterial` (`RIB_VERT`, `RIB_FRAG`), one indexed mesh: 8 strips of 41 pairs and 22 quads, 744 vertices | `position`, `aCol` (`DynamicDrawUsage`, written each frame by `Wisp.update`), `uv` | `DoubleSide`, additive, transparent, no depth write, `toneMapped` false, renderOrder 8 | the wisp's streamers and the specks in its mist |
| the mist (`Wisp.mist`) | `ShaderMaterial` (`MIST_VERT`, `MIST_FRAG`) on `THREE.Points`, 7 points | `position`, `aCol`, `aSize`, `aRot` (dynamic); `uScale` (the drawing buffer's height over 2 tan(fov / 2), set in `Wisp.update`), `uMap` (`mistTexture`: a 128 x 128 canvas of value noise from `Math.random`, so each page load's differs) | `gl_PointSize` up to 480 px, `gl_PointCoord`; additive, renderOrder 7 | the soft puffs round the core |
| the core (`Wisp.core`) | `THREE.Sprite`, `SpriteMaterial` | `map` (`coreTexture`: a radial gradient on a canvas, sRGB), `color` (set each frame) | additive, transparent, no depth write, `fog` false, `toneMapped` false, renderOrder 9; three's sprite chunks end in the sRGB encode | the small warm light at the centre |

So six `ShaderMaterial`s, as the census counts, and one built-in: three's WebGPU renderer turns the `SpriteMaterial` into
a `SpriteNodeMaterial` by itself, but that ends in the renderer's output transform, which is linear on the page (each
material encodes its own, "The two-renderer convention"), so the core needs a node material of its own with the encode.
113 GLSL lines in all (the census).

**Who has a wisp.** `SpiritControl` (the player's, layer 1), `SoulPool` (six, layer 2, sharing the player's textures),
`players.js` `RemotePlayers` (each other player's, layer 2), and `wispLoop.js` (the start screen's spinner, in a WebGL
context of its own: stays as it is, the census says so). Porting `Wisp`'s three materials once serves the first three.

**The CPU per frame.** `SpiritControl.look` (the light and the glow and column records: `eachPlayable` into `aPos`,
`aColor`, `aH`, their instance counts, the uniforms), `SpiritControl.draw` (the swell, then `Wisp.update`: the path,
the ribbons' and motes' vertices and colours, the mist's positions, sizes, turns and colours, `uScale`, the core's
position, scale and colour), `SoulPool.update`. None of it touches a shader: it stays as it is, and the page runs it.

**Raw GL and WebGL-only API.** `renderer.copyFramebufferToTexture` (the only one); `gl_PointSize` and `gl_PointCoord`;
`renderer.getDrawingBufferSize`; `autoClear` turned off for the passes after the first; `camera.layers`. Nothing else
(no stencil, no extension, no render target of its own).

**What depends on the animals lane.** Only the playable species redrawn on layer 1: those meshes are the animals', on
the animals' node materials (`gpu/animals.js`), and their self-lit colour is `SELF_LIT` read there. Layer 1 is the
client's own `layers` on those meshes, so once a path is on the page (the skin path is, `?animals=1`) the redraw
reaches it with no code here; the part rig, the hero tier, the procedural bodies and the reptiles wait on that lane. The
glows and columns are the spirit's own: their records come from `animals.eachPlayable` on the CPU, and the harness
carries them in the dump, so they need nothing of the animals' port. `sight.js`'s marks (the same column material) are
the abilities' overlays, not this lane's.

**How the post pass can be done on WebGPU.** Read in r186.1 (`build/three.webgpu.js`):

- `Renderer.copyFramebufferToTexture` outside a render, as `SpiritLook.render` calls it, cannot work on either backend
  of `WebGPURenderer`: with no render in progress it takes the render context of the frame-buffer target, which is null
  when there is no output pass (the page has none: tone mapping is in the materials), and both backends then read
  `renderContext.renderTarget` of null.
- `ViewportTextureNode` (`viewportTexture(uv, level, framebufferTexture)`) does the same copy from inside a render: its
  `updateBefore` (`NodeUpdateType.RENDER`, once per render call that draws the material) calls
  `copyFramebufferToTexture` while the render's pass is open. On WebGPU that ends the pass (its MSAA colour stored with
  `GPUStoreOp.Store` and resolved into the canvas texture), copies `context.getCurrentTexture()` into the framebuffer
  texture (made in the preferred canvas format, so the formats match) and resumes the pass with `load`; on the WebGL2
  backend it is `copyTexSubImage2D` from the bound framebuffer, the game's own copy. Chosen: the post quad's node
  material samples `viewportTexture` at the quad's `uv`, and the page runs the client's own `SpiritLook.render`, with
  the renderer's `copyFramebufferToTexture` passing over a call made outside a render (the client's own call, whose
  texture nothing on the page samples). The copy is then the same frame at the same moment: after the world's pass,
  before the quad. No change to `spirit.js`.
- Rejected: three's `PostProcessing` with `pass(scene, camera)`: it draws the scene into a target of its own (half
  float) and outputs through a final pass, so the layer-1 redraw would need the scene pass's depth texture bound in a
  second scene pass, and the frame would no longer be drawn onto the multisampled canvas as the game's is; and a render
  target of the page's own for the world's pass (the same depth problem, and a copy of depth or a second draw of the
  world).
- Its cost on WebGPU is the census's one unsized item. It is measured below with the passes on and off, as indicative
  figures (other lanes share the GPU).

**The mist's points.** WebGPU draws a point one pixel wide. The page hides the client's `Points` and draws its arrays
as 7 instanced quads in the same group, on the same layer and order: a quad of the point's size in drawing-buffer
pixels about the point's clip position, with `gl_PointCoord` as a varying (origin top left, as GL ES's), reading the
client's own attribute arrays (shared, not copied; marked for upload when the client's version moves). One difference
is known in advance: GL drops a point whose centre is outside the clip volume, where a quad is clipped at the screen's
edge.

**The held frame.** `state.js` `prep({ spirit: true })` moves the veil, the glows, the columns and every wisp (the
player's and the souls') into the held scene and `capture` draws it through the client's own `SpiritLook.render`
(`spirit: { post: false }` hides the post quad, for part 1). The dump carries, from a module both sides import
(`gpu/spiritState.js`): `k` and `amt`, `SELF_LIT`, the veil's uniforms, position and visibility, the glows' and
columns' counts, instance arrays and uniforms, each wisp's visibility and arrays (ribbons, mist, `uScale`, the core's
position, scale and colour), the souls' count, and the mist texture's bytes (random per load: the page writes the
game's into its own canvas), with checksums the page checks after setting its own (`spiritCheck`).

**On the page.** `?spirit=1` builds the client's own `SpiritControl` (with stand-ins for the flight, raven and the
bodies it never enters; the page's `Animals` with `?animals=1`, else an empty stand-in), swaps node materials onto its
meshes (`gpu/spirit.js`), and draws the frame through its `render`; while the page runs free it applies the look after
the atmosphere's update and keeps the wisp a few metres ahead of the camera. `&post=0` leaves the post pass out.

**The order of parts.** (1) The six drawn materials of layers 1 and 2 (veil, glows, columns, ribbons and motes, mist as
quads, core), with the held frame's post quad hidden on both sides. (2) The post pass. Air poses are the comparison
poses: the harness's air views are the spirit's (the look on, the wisp ahead of the camera). At eye level the harness
plays a coyote and the spirit draws nothing; a low spirit pose near animals is added only if part 1's checks need one.

## The ground cover: the stock, taken first (2026-12-20)

The ground cover is four modules of the client: `forbs.js` (the herbs and the dwarf-shrub carpet), `emergents.js`
(cattail, tule, the sedges, rushes and horsetail of the water's margins), `litter.js` (the litter ring round a small body)
and `fruit.js` (fruit and nuts on the plants, for a body that eats them). They are ported in that order, one part each,
behind `?forbs=1`, `?emergents=1`, `?litter=1` and `?fruit=1` on the port page. Each page block builds the client's own
class and swaps node materials onto its meshes. The harness is `scratch/webgpu-port/cover.sh <module> [pose ...]`, with
`state.js`'s ground-cover wrappers (`prep({ forbs: true })` and the like, `dump().cover`, `noForbs` and the like).

None of the four makes a `THREE.Points` set, so no point set has to become instanced quads. None registers a shadow
caster: no `addCaster`, no `castShadow`, and none is reached by `Shadows`. None has a CPU readback of its own.

| Module | Materials and patches | Uniforms (own, beyond the shared ones) | Vertex buffers (WebGPU: 8 a pipeline) | Textures | Season and wind hooks |
|---|---|---|---|---|---|
| `forbs.js` | one `ShaderMaterial` (VERT / FRAG, `DoubleSide`, alpha to coverage), mesh `forbs`, renderOrder 2, not frustum culled | wind, `groundUniforms`, `atmo`; `atlas`, `fade`, `carpetFade`, `carpetKmin`, `kParams`, `spBox[24]` vec4, `spMean[24]` vec3, `forbOn`, `glow` vec4, `glowSp[24]` float, `glowCol` | 4: `position`, `uv`, `aQuad`, and one interleaved instance buffer (stride 10: `iPos` vec4, `iVar` vec4, `iSlope` vec2) | the atlas, a 512 x 6144 `CanvasTexture` (sRGB, mipmaps, anisotropy 4) drawn on the CPU; the ground's own maps through `GROUND_GLSL` | `setLook(look)`: the month of `seasonState.date` (else the season's middle), and a month change bakes the atlas again. Wind: the uprights sway with `gust`. Snow from `wxGround.z`. The forager's glow from `forage.js` |
| `emergents.js` | one `ShaderMaterial` (`DoubleSide`, alpha to coverage), mesh `emergents`, renderOrder 2 | wind, ground, atmo; `atlas`, `fade`, `kParams`, `spBox[8]`, `emOn` | 4: `position`, `uv`, `aQuad`, one interleaved buffer (stride 8: `iPos`, `iVar`) | the atlas, a 256 x 2048 `CanvasTexture` (sRGB) | `setLook(look)`: the season's middle month (no date); a change bakes the atlas again. Wind as the forbs. Snow at half |
| `litter.js` | 11 `InstancedMesh`es (`litter <kind>`: grit, stone, leaf, acorn, twig, stem, needle, cone, wood, pebble, fungus), each a `MeshLambertMaterial` (vertex colours; flat for grit, stone and cone; double-sided for the leaf), with `atmosphere.patchLambert` and a `chainShader` per kind | `litRing` vec4 (shared), `litK`, `litGround`, `litBright`, `litTrans`, `litLeaf` (the leaf atlas), `litWet`, and `groundUniforms` | geometry 3 or 4 (`position`, `normal`, `color`, plus `aLitUv`, `aLitAx`, `aLitNut` or `aLitHook` by kind), `instanceMatrix`, `aLitC` vec3 and `aLitR` vec3. Read as three binds them that is 9 to 10, but the matrix's four columns come from one buffer when read by hand (`gpu/vegetation.js` `instanceColumns`), which makes 6 or 7 | the leaf atlas (a 2048 x 256 sRGB `DataTexture`, alpha binarized) | the ring follows `bodyScale` (drawn only under 0.6); the leaf kinds and fall by `seasonState`; wetness and snow from `wxGround`. No wind |
| `fruit.js` | per kind an `InstancedMesh` (cap 1600) on one shared `MeshPhongMaterial` (vertex colours, shininess 48) with an `onBeforeCompile` seat patch; one glow `InstancedMesh` (cap 6000), a `ShaderMaterial`, additive, transparent, no depth write, renderOrder 10 | `body` vec4, `self`, `gain` | fruit: `position`, `normal`, `color`, `aPlant`, `instanceMatrix` x 4, `instanceColor`: 9 as three binds them, 6 with the matrix in one buffer. Glow: `position`, `instanceMatrix` x 4, `instanceColor`, `aSize`, `aPlant`: 8, or 5 | none of its own; two Meshy models under `assets/fruit/` | the season (`seasonNow`) and the body (`setBody`) choose what shows. No wind, no atmosphere, no shadow |

Where they draw on the two tiles (probed in the client at hour 10, December, as the coyote):

- **Forbs.** Every cell with herbs within 45 m of a camera lower than 65 m. The dwarf-shrub carpet reaches up to 260 m
  wherever a mix row gives it a density. At home's meadow (6960, -7032) there are 4,613 records over 19 of the tile's 24
  species: filaree, poppy, fiddleneck, popcorn flower, blue dicks, lupines, clover and vetch. At the creek (5736, -6157)
  there are 3,533, mugwort, nettle, monkeyflower and miner's lettuce. At Lamar's steppe (8513, -7702) there are 6,338:
  silvery lupine, larkspur and cutleaf fleabane. Lamar's river bank (2551, -6529) has 5,012, sulphur buckwheat and
  arrowleaf balsamroot.
- **Emergents.** Home only. Its creeks and ponds hold 224 records at the creek pose, in six of the seven species. At
  Lamar no riparian row names an emergent species (the seven are California's), and a scan of every second cell found
  none on the tile.
- **Litter.** Nothing for the coyote, whose body scale is 0.61 against the 0.6 limit. It needs a smaller body: the gray
  fox (0.39) or anything smaller.
- **Fruit.** At home, for the coyote in December: toyon and California rose active, 40 rose clusters on one plant near the
  meadow. At Lamar, none for the coyote.

The order and plan: forbs and emergents become `MeshBasicNodeMaterial`s, their GLSL in its own order of operations, as
the shrub field's and the cards' are. Litter becomes eleven node materials over the patched Lambert, as `gpu/rocks.js`
does the rocks' Phong, with the instance matrix read by hand. Fruit becomes a Phong-style node material over the seat, plus
the additive glow.

## The ground cover, part 1: the forbs (2026-12-20)

`?forbs=1` builds the client's own `Forbs` on the page with grass's ground function: `grass.ground` with `?grass=1`, else
`terrainHeight(tile)`, which is the same function. Its season is baked by its own `setLook`, its update runs each frame
from the page's `cover` list, and its mesh is drawn by `gpu/forbs.js` `forbMaterial`.

`forbMaterial` is the GLSL VERT / FRAG in its own order of operations: the frustum test, the glow, the uprights' shear and
sway, the mats' plateau and ground tint, the cards' light, and the cloud and cast shadow per vertex. Three things change
place, not value:

- the vertex stage's early return becomes an If about the rest;
- `spBox`, `spMean` and `glowSp` become one `shared.js` Table;
- the ten varyings are packed in six.

The record buffer is set static (`fill` sets `needsUpdate` with its range). No WebGL-client line changed.

The harness: `cover.sh forbs <pose>`. `state.js`'s `prep({ forbs: true })` stages the client's forbs again about the held
camera by their own `update`, from an empty cell cache. The game's cached cells can be older than its inputs: at home's
meadow 4,613 records were cached, and 4,610 when made again; the page makes every cell at the held state. The page's
`forbCheck` compares:

- the season and month;
- the atlas canvas's bytes;
- the staged count and a checksum of the records;
- the staging centre;
- every own uniform: it lists the page's values that differ, then sets the dumped ones.

The forager's `glow` and `glowCol` always show there, because the game's `forage.js` writes them for the coyote. Once in
one load, `spMean[19]` (a carpet species' mean albedo, read back from the canvas) differed in the sixth digit; the atlas
bytes matched at every other pose.

| Pose (as the coyote at eye level; from the air at 20 m, pitch -0.55) | Records (both backends) | Fallback (`&gl=1`) | WebGPU |
|---|---|---|---|
| home meadow, eye, December | 4,610, sum, atlas and season same | frame 0.028 (max 67); the forbs' change 0.0009 over the frame, 0.024 over their pixels | frame 3.82 and 3.92 without the forbs (the eye-level ground speckle); the forbs' change 0.21 over the frame, 5.8 over their pixels, signed +0.06 / +0.13 / +0.10 |
| home meadow, air, December | 4,554, same | frame 0.002; change 0.0000 | frame 2.90, 2.90 without; change 0.017 over the frame, 4.5 over their pixels, signed +0.07 / +0.10 / +0.09 |
| Lamar steppe, eye, December (snow) | 6,338, same | frame 0.000 (max 1); change 0.000 | frame 0.133, 0.069 without; change 0.066 over the frame, 7.6 over their pixels, 18 % over 8, signed -0.27 / -0.25 / -0.32 (dark leaf edges on snow) |
| Lamar steppe, air, December | 6,338, same | frame 0.000; change 0.000 | frame 0.288, 0.286 without; change 0.002, 2.8 over their pixels |
| home meadow, eye, 15 July (in flower) | 4,622, same | frame 0.046 (max 102); change 0.004, 0.03 over their pixels | frame 8.66, 9.12 without; change 1.23 over the frame, 9.5 over their pixels, signed +0.08 / +0.10 / +0.1 |
| home meadow, air, 15 July | 4,549, same | frame 0.003; change 0.0001 | frame 4.65, 4.69 without; change 0.089, 7.0 over their pixels, signed within 0.01 |
| Lamar steppe, eye, 15 July | 6,338, same | frame 0.001 (max 2); change 0.000 | frame 2.24, 2.25 without; change 0.14 over the frame, 4.2 over their pixels, signed +0.02 / +0.03 |
| Lamar steppe, air, 15 July | 6,338, same | frame 0.000; change 0.000 | frame 0.165, 0.163 without; change 0.003, 1.2 over their pixels |

On the fallback the forbs are exact or within the last level. On WebGPU, the frames side by side show the same plants,
leaves and flowers. The difference over their pixels is unbiased grain: signed within 0.15 levels at every pose but one.
It is the eye-level ground's own speckle, the micro-patch class already listed (the frames without the forbs differ as
much), seen through the coverage edges. The one biased pose is Lamar in December: dark leaves on snow, the cut-out edges
covered differently by WebGPU's alpha to coverage than by ANGLE's (the worst crop shows a one-pixel outline, nothing
else).

The frame times are indicative only: other lanes were running on the GPU, at load 14-16. At home's meadow at eye level in
July (18 draws, 0.53 M triangles), the wall times were 9.29 ms for the game, 10.43 ms for WebGPU and 12.34 ms for the
fallback; WebGPU's span was 10.18 ms. The CPU side was 0.12 ms for the game and 0.19 ms for WebGPU.

## The ground cover, part 2: the emergents (2026-12-20)

`?emergents=1` builds the client's own `Emergents` on the page with the same ground function as the forbs. Its season is
baked by its own `setLook`, its update runs from the page's `cover` list, and its mesh is drawn by `gpu/emergents.js`
`emergentMaterial`: the GLSL in its own order (the frustum test, the stems' sway, the card turned to the camera, the light
and the cloud and cast shadow per vertex). `spBox` becomes a `shared.js` Table and the seven varyings are packed in five;
the record buffer is static. No WebGL-client line changed.

The harness: `cover.sh emergents <pose>`, staged as the forbs are. `emergentCheck` compares the same things plus
`enabled`. Lamar has no emergents: no riparian row there names an emergent species, so its river-bank pose checks only
that nothing is drawn on either side.

| Pose (as the coyote at eye level; from the air at 20 m, pitch -0.55) | Records (both backends) | Fallback (`&gl=1`) | WebGPU |
|---|---|---|---|
| home creek, eye, December | 651, sum, atlas and season same | frame 0.000; change 0 | frame 0.53, 0.143 without; change 0.39 over the frame, 9.8 over their pixels, 45 % over 8, signed within 0.02 |
| home creek, air, December | 624, same | frame 0.000; change 0 | frame 0.118, 0.066 without; change 0.053, 5.5 over their pixels, signed +0.09 / +0.13 / +0.12 |
| Lamar river bank, eye, December | 0 (none drawn), same | frame 0.000 | frame 1.455, 1.455 without (the river bank's own ground) |
| home creek, eye, 15 July | 651, same | frame 0.000; change 0 | frame 1.04, 0.36 without; change 0.69, 15.1 over their pixels, 47 % over 8, signed -0.11 / -0.09 / -0.08 |
| home creek, air, 15 July | 624, same | frame 0.000; change 0 | frame 0.181, 0.097 without; change 0.085, 7.7 over their pixels, signed within 0.04 |
| Lamar river bank, eye, 15 July | 0, same | frame 0.000 | frame 1.711, 1.711 without |

On the fallback the emergents are exact. On WebGPU the frames side by side show the same stems and heads; the difference
is on the thin stems' edges against the sky, unbiased (signed within 0.13). It is alpha to coverage, all of it: with
`alphaToCoverage` off on both renderers at home's creek in December, the frame's difference fell to 0.142, the 0.143 of
the frame without the emergents. WebGPU's coverage mask from alpha is not ANGLE/Metal's, so a cut-out edge falls on other
samples. The same holds for the forbs' edges (part 1's dark outline on Lamar's snow). It is a property of the two
backends, not of the port, and is left as it is.

## The ground cover, part 3: the litter (2026-12-20)

`?litter=1` builds the client's own `Litter` on the page (its plans, seats, fills and ring) with the page's trees as its
near plants when they are planted, else none; `&scale=` sets its body scale (default 0.39; it draws only under 0.6, so
not round the coyote). Its update runs from the page's `cover` list about the camera's ground point, and its eleven
meshes are drawn by `gpu/litter.js` `litterNodeMaterial`, one per kind, a new one when `ensure()` replaces a mesh's
arrays. Each is the GLSL the client compiles, written out: three's Lambert (vertex colours; flat shading for grit, stone
and cone; two-sided leaves; the sun and the hemisphere light), `atmosphere.patchLambert` (the cloud and cascaded shadow
on the sun term, after the chain's translucency; the aerial perspective) and `litterMaterial`'s chain (the ring and its
thinning, each kind's transform, the colour against the ground under it, the wet darkening, the sky occlusion and contact
AO on the indirect light, the leaf atlas, the wood's bark). The material reads the client's own uniform objects by running
its `onBeforeCompile` chain on an empty shader. Three things change place, not value:

- the ring's early return is a select of the clip position;
- the instance matrix is read as four columns of one buffer (`instanceColumns`), so a kind binds at most seven vertex
  buffers;
- flat shading's derivative normal is turned toward the camera, as GL's comes out on its own (WebGPU's derivatives' y
  runs the other way).

`aLitC` and `aLitR` are set static (`fill` sets `needsUpdate` with its range). No WebGL-client line changed.

The harness: `cover.sh litter <pose>`, with the coyote's camera at the gray fox's body scale (0.39, `setBodyScale` in
the game before the settle). `state.js` `prep({ litter: true })` moves the litter into the held scene and makes its cells
again from none about the body. The dump carries the scale, the ring, the body's position, the near plants its crowns are
built from, and per kind the count and checksums of its three instance arrays. The page's `litterCheck` stages the
client's litter from those plants and compares every kind.

A client bug, found by the check and left as it is (the game's picture must not change): `litter.js` `seat` gives every
acorn the size of the first acorn that `Litter` ever seated,
`M4.compose(..., this._sv || (this._sv = new THREE.Vector3(s, s, s)).set(s, s, s))`, because the `.set` binds to the
parenthesised assignment, not to the `||`. Once `_sv` exists it is passed on unchanged. So the acorns' size depends on
where the body first stood: at home the game's first acorn was 5.7 % smaller than the page's. The dump carries `_sv` so
both sides seat with it. The fix is to move the `.set` outside: `(this._sv || (this._sv = new THREE.Vector3())).set(s, s, s)`.
It is the user's call, since it changes the game's acorns (a few per cent each, on average none).

| Pose (as the coyote's camera at the gray fox's scale; from the air at 20 m, pitch -0.55) | Records (both backends) | Fallback (`&gl=1`): the litter's change | WebGPU: the litter's change |
|---|---|---|---|
| home, under blue oaks, eye, December | 31,336 instances (leaves 27,645, twigs 2,950, acorns 523), every kind same | 0.045 over the frame, 0.61 over its pixels, signed within 0.02 | 0.38 over the frame, 5.0 over its pixels, signed within 0.04 |
| home, air, December | same | 0.0001 (the ring is a few pixels from 20 m) | 0.0006 |
| Lamar, Douglas-fir stand, eye, December | 44,544 (needles 26,600, leaves 14,656, stones 558, grit 449, cones 122), same | 0.079, 1.4 over its pixels, signed +0.01 / +0.02 | 0.29, 4.8 over its pixels, signed within 0.02 |
| Lamar, air, December | same | 0.0000 | 0.0003 |
| home, eye, 15 July | 17,339, same | 0.082, 1.2 over its pixels, signed +0.02 | 0.75, 10.6 over its pixels, signed within 0.04 |
| home, air, 15 July | same | 0.0001 | 0.0007 |
| Lamar, eye, 15 July | 34,018, same | 0.10, 2.1 over its pixels, signed +0.08 / +0.11 | 0.33, 6.6 over its pixels, signed within 0.07 |
| Lamar, air, 15 July | same | 0.0000 | 0.0002 |

The records are equal at every pose. On the fallback the litter is within the last levels. Its worst crop is single
pixels along the needles and a cone's edge, which are thin and flat shaded. On WebGPU the frames side by side show the
same leaves, twigs, needles and stones. The difference is unbiased grain over the litter's pixels: the eye-level
ground's own speckle (the frames without the litter differ by 1.6 to 6.4 levels) seen around thin shapes.

## The ground cover, part 4: the fruit (2026-12-20)

`?fruit=1` builds the client's own `Fruit` on the page (its kinds, diet rows, season, models and instance arrays) for the
body `&body=` names. With no body nothing is in fruit; the spirit eats nothing. It gathers its plants from the page's
trees when they are planted, and its update runs from the page's `cover` list about the camera's ground point.
`gpu/fruit.js` draws it:

- `fruitNodeMaterial` is three's `MeshPhongMaterial` as the client compiles it (vertex colour times the instance's tint,
  shininess 48, specular 0.16, the sun and the hemisphere light; no atmosphere and no shadow, since the client patches
  neither) with fruit.js's seat (the fruit slid toward the eye in front of an impostor shrub's card, shrinking away from
  the body, lit a little from within).
- `glowNodeMaterial` is the glow's ShaderMaterial: an additive billboard, no depth write, written straight out with no
  tone mapping, as the GLSL is.

The instance matrix is read as one buffer and the tint as an instanced buffer of its own, so a fruit binds six vertex
buffers. `aPlant`, `aSize` and the glow's `aPlant` are set static. Each mesh gets a new material when its arrays are
replaced (a Meshy model arriving keeps them). No WebGL-client line changed.

The harness: `cover.sh fruit <pose>`, as the coyote. `prep({ fruit: true })` moves the fruit into the held scene and
rebuilds it by its own `rebuild` about the body. The dump carries the body, season, key and uniforms, and the plants
`gather()` found. Those are the near trees and the shrub field's cells, which the page does not hold, so the page's
`fruitCheck` rebuilds from that list. Per mesh the dump also carries the count, the checksums of its matrix, tint and
plant arrays, and whether its model is drawn. The page waits for the same models to load, then compares every mesh and
the glow.

| Pose (as the coyote's camera) | Records (both backends) | Fallback (`&gl=1`): the fruit's change | WebGPU: the fruit's change |
|---|---|---|---|
| home start, eye looking south, December | toyon 98, rose 27 (its Meshy model), glow 125, every mesh same | 0.0006 over the frame, 0.046 over its pixels (1.3 % of the frame) | 0.006, 0.44 over its pixels, signed within 0.05 |
| home start, eye looking west, December | the same | 0.0002, 0.027 over its pixels | 0.004, 0.50, signed within 0.03 |
| home start, eye looking west, 15 July | manzanita 63, currant 21, glow 84, same | 0.0002, 0.035 over its pixels | 0.003, 0.51, signed within 0.02 |
| home start, eye looking south, 15 July | the same, all behind the camera | 0 | 0 |
| home, air (the spirit), both dates | nothing in fruit, same | 0 | 0 |
| Lamar start, eye, both dates | nothing gathered (the coyote's kinds there are the library's, none of them grows at Lamar), same | 0 | 0 |

The fruit and the glow are within a level on both backends. The only differences are on the fruit's outline and on the
glow's last bit where it is added over the ground's grain.

Timing, home under the oaks at eye level in December with the litter on (31,336 instances), indicative only: other lanes
were running, at load 12-15. Wall times were 9.84 ms for the game, 9.49 ms for WebGPU (span 9.63 ms) and 11.91 ms for the
fallback. The CPU side was 0.18 ms for the game, 0.33 ms for WebGPU and 3.45 ms for the fallback. The fruit was not
timed: it is a few hundred instances.

### The orchestrator's check of the ground cover (2026-12-20, at the merge)

The lane branched first of the three and merged last, so it met five overlaps (the page's blocks in `gpu/main.js` and
the harness's in `state.js`, where two lanes had each appended before the same closing brace; the Status table; this
document's sections after "Next"; the roadmap bullet; the decisions' tail), each resolved by keeping both sides. No file
under `client/` outside `client/src/gpu/` in the diff; the four new modules and the merged `gpu/main.js` and `state.js`
pass the ES-module syntax check; the 506 unit tests pass on the staged merge (full log read). `cover.sh` headless on my
own Chrome at eye-level poses of my own, two other lanes running (no times taken):

| Module, pose | Check record | Fallback (`gl=1`): the module's change | WebGPU: the module's change |
|---|---|---|---|
| forbs, Lamar, July, at (4910, -2177) | 1,549 instances, atlas, season, checksum `same`, both backends | 0.0001 over the frame, 0.002 over its pixels (2.7 % of the frame) | 0.094 over the frame, 3.5 over its pixels, 19 % of them over 8, mean +0.02 |
| forbs, home, July, at (2500, -6700), yaw 1.0 | 3,314 | 0.0001, 0.001 (14.6 %) | 0.62, 4.2, 22 % over 8, mean within 0.04 |
| litter, home, December, at (4650, -5250), yaw 1.0, the gray fox's scale | 30,633 instances in the same kinds (24,055 leaves, 2,963 needles, 2,622 twigs, 454 acorns, ...), ring `same` | 0.097, 0.75 (12.7 %), 3 % over 8 | 0.89, 6.8, 38 % over 8, mean +0.01 |
| fruit, home, July, at (4720, -5150), yaw 2.0, the coyote | 667 fruit and as many glows on 18 plants, meshes `same` | 0.002, 0.03 (6.9 %) | 0.023, 0.33, 1.6 % over 8 |

By eye the forbs and the litter match (captures `scratch/webgpu-port/captures/cover_home_forbs_jul_orchestrator.jpg` and
`cover_home_litter_dec_orchestrator.jpg`, game | WebGPU | their difference): the forbs' difference is the cut-out
edges (alpha to coverage), the litter's is grain with no shift in the mean. A fifth pose, the emergents at home's pond
from (5750, -6140), built 575 instances equal on both backends but put none in view, so it shows nothing about their
picture and is not counted.

Seen on the way and not this lane's: at the fox's eye height the WebGPU frame **without** the litter differs from the
game by 3.4 levels (0.03 on the fallback), in blocks over the ground, the largest ground difference recorded so far.
It is the eye-level ground with the micro patch on, the item already waiting on the derivatives question ("Next");
small bodies make it worse because the eye is nearer the ground.

Every ported module together for the first time: `webgpu.html` with trees, shrubs, grass, rocks, water, animals,
forbs, emergents, litter, fruit and the spirit's view on the home tile loads to `ready` on WebGPU with no error. No
frame of that page was compared or timed.

Not re-run by me: any timing, the air poses, Lamar's litter, `unchanged.sh` (no WebGL-client line changed).

## What is left before the game can switch: a census (2026-12-20)

Searched in `client/src` outside `gpu/` (every `.js`, read where a count was unclear) for what three's WebGPURenderer
cannot run as it stands: `ShaderMaterial` / `RawShaderMaterial`, `onBeforeCompile` and the client's two wrappers of it
(`atmosphere.patchLambert`, `treegen.chainShader`), `onBeforeRender` hooks, `WebGL*RenderTarget`, `readPixels` and
`readRenderTargetPixels`, `copyFramebufferToTexture`, raw `gl.*` calls and extensions, `renderer.info`, stencil state,
and `THREE.Points` with `gl_PointSize` (WebGPU draws a point one pixel wide whatever its size: three r186.1's
`PointsNodeMaterial` says so; bigger points must become instanced quads). "GLSL" is the non-blank lines of the module's
GLSL template literals. Built-in materials with no patch (the `MeshBasicMaterial` foot marks and den holes, `identify.js`'s
sprites, the snake's tongue lines, unpatched Lamberts) convert by themselves and are not listed. Modules already on the
page (atmosphere, terrain and sky, shadows, trees and impostors, the shrub field, grass, rocks, water) are listed only for
what is still open in them. Size is for the port with its held-frame checks, at the pace of modules 6-9.

| Module | Sites | GLSL | What it draws; when a player sees it | Already ported that it needs | On the page | Size, why |
|---|---|---|---|---|---|---|
| `animalModels.js` (+ `birdWing.js`'s wing chunk) | 3 `ShaderMaterial` (depth twin, silhouette twin, planar shadow), 1 chain on a patched Lambert (`animalMaterial`) | 572 + 65 | every animal: the AI's instanced tiers, the player's body (`groundControl`, `flierControl`, `woodpeckerControl`, `raven.js`), the hero tier; always in the world | the Lambert lights (`gpu/vegetation.js`), `patchLambert`'s terms, `csmShadow`, `clientOutput` | no (module 10) | days (3-5): five animation bodies (part rig, reptile, snake, skin, wings), the carcass decay, the underwing light, the hero tier's maps and fur shells; 9-15 vertex attributes a mesh against WebGPU's 8 buffers |
| `animals.js` | 2 patches (`selfLit` on the playable species, the burrows' `patchLambert`); `paintTrails`: its own GL program drawing points into the terrain's ground texture (36 raw `gl` calls) | 6 | the playable species self-lit in the spirit's view (every session); the game trails worn into the ground, always | the terrain's ground texture (module 2) | no | half a day for the patches; a day for the trails (a render target three owns, or `writeTexture` of the changed cells: the GPU-only banded texture has no CPU copy) |
| `hero.js`, `herdSilhouette.js` | `onBeforeRender` (the fur shells), 3 stencil writes (`herdSilhouette`: a herd member's mark, its silhouette not over its own herd), `GreaterDepth` | 0 (theirs is in `animalModels.js`) | hero models near the eye; a hidden herd member's glow through foliage while playing a herd animal | `animalModels.js` | no | hours each after the animals: three r186.1 has the stencil and depth-function states |
| `raven.js`, `closeLife.js` | 1 `patchLambert` each (the player's raven, the granaries' holes and the close layer) | 0 | the player's raven; the trees' small life near the eye | the patched Lambert | no | hours: a `patchLambert` node material, once, serves both and the burrows |
| `squirrelControl.js` | 1 `chainShader` ('sq-cut', on the trees' near and close canopy and twigs) | 10 | the leaves cut away round the squirrel's view, playing a squirrel in a tree | the canopy materials (module 4) | no | hours: one more term on the ported canopy materials |
| `acorns.js` | 2 `ShaderMaterial`, 1 patch | 41 | the raven's acorns and stashes (the fall's acorn game) | atmosphere | no (the plan's item 11) | half a day |
| `forbs.js` | 1 `ShaderMaterial`, alpha to coverage | 79 | the herbs, always near the eye | atmosphere, wind, `GROUND_GLSL` | no | a day: the shrub field's near program's kind, with its canvas atlas |
| `emergents.js` | 1, alpha to coverage | 45 | cattail, tule, sedges at the water; always where there is water | the same | no | half a day: forbs' sibling |
| `litter.js` | 2 (a `patchLambert` and a `chainShader` per kind) | 44 | the litter ring round a small body (leaves, twigs, cones, fungi); a small animal at eye level | the patched Lambert, `GROUND_GLSL` | no | a day: eight kinds, each its own chain |
| `fruit.js` | 1 `ShaderMaterial` (the glow), 1 patch (the fruit models) | 42 | fruit and nuts on the plants, close to them | atmosphere | no | half a day |
| `weather.js` | 1 `ShaderMaterial` on `Points` (`gl_PointSize`), 1 raw `gl.getParameter` | 37 | rain and snow, whenever the day's weather has them (snow at Lamar today) | wind, atmosphere | no | a day: the points become instanced quads |
| `spirit.js` | 6 `ShaderMaterial` (the shell, the post pass, the glow, the soul columns, the ribbons, the mist on `Points`), `copyFramebufferToTexture`, a layer-1 redraw | 113 | the spirit: every session begins in it, and every air pose is its view (the post pass's warmth and contrast, the wisp, the souls' columns) | atmosphere | no (the page draws the spirit's teal look, which is the atmosphere's uniforms, not this pass) | days (2): six materials, the mist's points as quads, and the post pass's copy of a multisampled canvas, whose cost on WebGPU is not measured |
| `carrion.js` | 2 | 41 | carcasses and their glow after a kill (Scavenge) | atmosphere | no | half a day |
| `dig.js`, `digCarve.js`, `digRoots.js` | 3 + 2 + 2; a depth clear and a layer redraw (the x-ray) | 13 + 62 + 23 | the dig game (voles, coyotes): the soil's carved surface, its x-ray from above, the trail, the roots | none | no | a day and a half together: the carve's dirt and x-ray are most of it |
| `forage.js`, `scent.js`, `sight.js`, `sniffWave.js`, `quarry.js` | 1 each; `scent` and `sight` on `Points` (`gl_PointSize`), `onBeforeRender` in both; `sight` also the animals' silhouette twin | 21, 17, 9, 22, 9 | the senses' overlays: the forager's food glow, the smell wisps (every animal body), the predator's lit prey, the sniff's wave, the Tab ring | `animalModels.js` (`sight`) | no | hours each, half a day for the two on points |
| `roadsOverlay.js` | 1, `onBeforeRender` | 25 | the ghost roads, G, hidden by default | none | no | hours |
| `firstSession.js` | 1 (inline) | 2 | the first twenty minutes' beacons, `?first=1` only | none | no | hours |
| `title.js`, `mapGlobe.js`, `relief.js`, `bodyRing.js` | 3 (stars and dots on `Points`, the globe) + 2 + 1 + 3 with 2 patches (`bodyRing`'s own `patchLambert` and the animals' chain); scissor and viewport, depth clears | 72 + 22 + 14 + 19 | the start screen, every session: the earth, its map, the chosen place's relief, the bodies in rings | `animalModels.js` (`bodyRing`) | no | two days together: four modules, two point sets, the animals' material on the rings |
| `wispLoop.js` | 1 `ShaderMaterial`, a render target, its own `WebGLRenderer` | 2 | the start screen's wisp, in a small canvas of its own | | its own context | none needed: it keeps its own WebGL context (spirit's `Wisp` stays as long as its GLSL does) |
| `terrain.js` micro patch | the bake's render targets, `onBeforeRender` | (ported) | the relief under the body at eye level | | yes, `gpu/micro.js`: bakes exact, the frame with it not matched | open: the derivatives question is Aaron's call ("Next") |
| `treegen.js` leaf level (`leafMaterial`) | a chain on the close cards | 68 | the leaves of the close tier, within its leaf radius | the close tier (module 4, step 6) | no | a day |
| `main.js` | `new WebGLRenderer` (with stencil), `webglcontextlost` / `restored`, the warm-up reading `renderer.info.programs`, `gl.deleteTexture` on banded textures | 0 | the game itself | | | a day: the renderer, `await renderer.init()`, `compileAsync` for the warm-up (it exists on WebGPURenderer; `info.programs` does not), device loss for context loss |
| `gpuTimer.js` | `EXT_disjoint_timer_query_webgl2`, fences, `renderer.info` | 0 | `?gpu=1`'s overlay, and the adaptive render scale's input (`renderScale.js`) | the page's `span` (timestamps) | the page has its own | half a day |
| `gpuUpload.js` | `texStorage2D` / `texSubImage2D` banding into `ExternalTexture`s | 0 | the terrain's large rasters and the impostor atlases uploaded in bands at load, without a stall | | the page uploads whole | a day: `writeTexture` bands into textures three owns, or accept the stall |
| `gpuRelease.js` | `BufferAttribute.onUploadCallback`, which r186.1's WebGPU backend never calls (it is commented out in its attribute code; the texture path works) | 0 | the JS heap after a world loads: static arrays not freed (hundreds of MB, the 2026-10-27 measure) | | | hours: release after the first frame by the backend's own buffer record |

Not things to port: `lineup.js` and `lineupAnimals.js` (review pages with their own `WebGLRenderer`, readbacks and depth
targets), `webgpuTest.js`, `gpuPlaceTest.js` and `gpuplace/` (test pages), `speedBlur.js` and `minimap.js` (2D canvas),
and the bakes the page already runs in WebGL contexts of its own (the impostor atlases, the twig pictures), which can
stay so. `renderScale.js` works as it is (the pixel ratio); its adaptive mode needs `gpuTimer.js`'s WebGPU form.

**Total.** 35 modules with something to do (counted by file, `wispLoop` and the micro patch apart): 54 shader materials
and chunk patches, 6 point sets among them, 5 pieces of raw GL or WebGL-only API, 1,425 GLSL lines (the animals 643 of
them) and the leaf level's 68, and the micro patch's open question. Summed from the sizes above (hours 3, half a day 4, a
day 8, the animals 4 days), about 190 hours, roughly five weeks at eight hours a day; the animals and what draws through
them (module 10) are a fifth of it.

**Order recommended.** (1) The animals and what draws through them: `animalModels.js`, `birdWing.js`, `hero.js`, the
player's bodies, `herdSilhouette.js`, `raven.js` and `closeLife.js` with one patched-Lambert node material (module 10,
started below). (2) The spirit (`spirit.js`): every session starts in it and every air view is its. (3) The switch's own
plumbing on the page (`main.js`'s init and warm-up, `gpuUpload`, `gpuRelease`, `gpuTimer`): it decides whether the switch
can hold a frame rate at load at all. (4) The start screen (`title`, `mapGlobe`, `relief`, `bodyRing`). (5) The
world's small plants and ground: `forbs`, `emergents`, `litter`, the leaf level, the trails (`animals.js`). (6)
`weather.js`. (7) The abilities' overlays: `scent`, `sight`, `sniffWave`, `quarry`, `forage`, `fruit`, `carrion`,
`acorns`, the squirrel's cut, the dig.

**What the game could switch without**, and what a player would lose: `roadsOverlay` (hidden by default: the G key's
roads), `firstSession` (`?first=1` testers' beacons), `gpuTimer` (the `?gpu=1` overlay; the adaptive scale would hold at
its setting), the dig (the dig game's soil, for voles and coyotes), `carrion` (Scavenge's carcasses), `acorns` (the
raven's fall game), the squirrel's cut (the leaves would hide its view in a tree), `closeLife` (the granaries' holes),
`fruit` (fruit on the plants). Each would be switched off in a WebGPU build, not drawn wrong. Not without: the animals,
the spirit, the start screen, the herbs and emergents and litter (the world's look at eye level), the weather, the senses
(they are the game's play), the plumbing.

**What the switch needs outside the shaders.** The game's `main.js` builds a `WebGPURenderer` (with `stencil`, the
canvas's 4x MSAA, `NoToneMapping` and the materials' own output transform as the page does) and `await`s its `init()`
before any world is built; `compileAsync` replaces the warm-up over `info.programs`; device loss replaces context loss
(the viewer rebuilds today on a restored context). A browser without WebGPU gets today's WebGL client unchanged, as Aaron
decided (`docs/decisions.md` 2026-12-19): that is a choice at the entry (`navigator.gpu` and an adapter, before any module
loads), so the two clients stay two module graphs over the same shared CPU code and `{ value }` uniforms, and the WebGL
client keeps its GLSL. The checks needed after the switch: the whole frame against the WebGL client from one held state at
the start view and the low pass (the ship gate), the load's stalls, and memory with `gpuRelease`'s fix.

**Not sized, and why.** The spirit's post pass on WebGPU (a copy of a multisampled canvas mid-frame: the render scale's
note measured that kind of copy at 3.5-7 ms on ANGLE; WebGPU's cost here is not measured); the start screen's frame rate
on WebGPU (never timed); Safari's WebGPU (not tested on this machine); and how much of the ability overlays' look depends
on WebGL-only blending or point sprites, which only porting each shows.

### The orchestrator's check of module 10, parts 5 to 7 (2026-12-20, at the merge)

The merge took no overlap by hand. No file under `client/` outside `client/src/gpu/` in the diff; the six changed or new
modules and `state.js` pass the ES-module syntax check; the 506 unit tests pass on the staged merge (full log read).
`animals.sh` headless on my own Chrome at poses of my own, with
`KINDS="['skin','planar','rig','part','planarPart','hero','reptile','snake']"`; `animalCheck` `same` on both backends at
each (kinds, geometry, records, live rows, casters, stale casters). No times taken.

| Pose | Meshes, instances, casters | The part, its share of the frame | Fallback (`gl=1`): over its pixels | WebGPU: over its pixels |
|---|---|---|---|---|
| Lamar, December, eye level 7 m from a bison of the herd by (2420, -7790): textured hero bison in view | 51, 1,521, 37 (1 stale, `same`) | the animals, 9.9 % | 0.024, 0.07 % over 8, no shift | 1.14, 5 % over 8, mean +0.02 |
| | | their casters (the stale one among them), 4.5 % | 0.009 | 0.31, no shift |
| the same herd from (2520, -7860), 9 m, `SIL=bison_bison` | 48, 1,380, 35; 32 silhouettes on 1 mesh, 1 species marked, the stencil on | the silhouettes, 0.01 % | 0.43, mean -0.2 to -0.65 | 12.5, mean +2.1 red (the lane's +0.3 at its pose) |
| Lamar, July, the garter snake 1.2 m off from (5120, -4930) | 40, 1,208, 31 | the animals, 0.25 % | 1.55, 4.6 % over 8, mean -0.2 | 5.7, 22 % over 8, mean -0.2 |
| home, July, two fence lizards 0.8 m off from (5716, -6200) | 58, 657, 52 | the animals, 0.10 % | 1.70, 7.5 % over 8, mean -0.8 to -1.0 | 7.0, 25 % over 8, mean -0.9 to -1.3 |

By eye the hero bison, the elk and pronghorn behind them, and the snake are the same on the game and the page (captures
`scratch/webgpu-port/captures/module10_hero_lamar_dec_orchestrator.jpg`, `module10_snake_lamar_jul_orchestrator.jpg`).
Two things to read before the switch, neither traced: the lizards' pixels are darker than the game's by about a level
on **both** backends at my pose (the lane's lizard pose read no shift; mine has them on a trunk the harness does not
draw, lit from another side), and the silhouettes' red on WebGPU is larger at my pose than at the lane's, over a few
hundred pixels.

**Mistakes of mine on the way, recorded because they cost five runs.** `animals.sh` holds the hero, reptile and snake
kinds only when `KINDS` names them; its default does not. My first poses left them out of both frames, so they compared
nothing of parts 5 and 6, and a lizard pose 38 m from the lane's had no lizard drawn at all (they are placed at sites).
A pose counts for a part only when the check record shows the part (`staleCasters` above 0 for the hero pool, `sil` for
the silhouettes) or the frame shows the animal. The plumbing lane's cleanup also emptied the scratch folder my run was
writing to, which lost one pose; lanes' harness scripts default `OUT` into the orchestrator's scratchpad and should not.

**The rings after part 6.** `title.sh chosen` at home still draws 76 of 83: the start page's rule (`portedOnRings`)
was written before the reptiles' materials existed and still lists the seven as waiting. A small follow-up, not a fault
of either lane.

**All together.** `webgpu.html` at home in July with every module (`trees=all`, shrubs, grass, rocks, water, animals with
`asil=1`, forbs, emergents, litter, fruit, the spirit's view, the weather in rain) reaches `ready` on WebGPU.

Not re-run by me: the 30 m air pose, part 9's bias sweep, a crawling snake, toads and frogs.

## Module 10, part 9: the planar shadows' tone on WebGPU, a depth bias tried (2026-12-20)

Part 3 traced the planar shadows' darker tone on WebGPU to their depth test against the ground at the plane's polygon
offset (factor -2, units -2), which three r186.1 passes to WebGPU as `depthBias = units`, `depthBiasSlopeScale =
factor`, `depthBiasClamp = 0` (TriangleList only). Tried here: the page's planar node materials' offset swept live on
one held state (each pair a captured frame and one without the planar shadows; nothing in the repository changed for
it), the planar shadows' change against the game's (treedelta: touched, signed):

| Units, factor | `lamar_pair` | `home_pair` |
|---|---|---|
| -2, -2 (the game's, as now) | 8.9, -1.04 / -0.87 / -0.71 | 12.4, -3.9 / -4.3 / -4.0 |
| 0, 0 | 9.9, +2.0 / +2.5 / +2.4 | 29.8, +22 / +29 / +29 |
| -2, -1 | 8.7, +0.18 / +0.18 / +0.17 | 15.5, +5.4 / +7.2 / +7.3 |
| -2, -1.25 | 8.7, -0.16 / -0.12 / -0.09 | 13.5, +2.0 / +3.0 / +3.2 |
| -16, -1 | 8.8, -0.16 / -0.09 / -0.06 | 11.7, -0.22 / -0.16 / -0.10 |
| -2, -8 | 12.1, -7.1 / -5.4 / -4.0 | |
| -64, -1; -256, -1 | 9.3, -1.5; 12.9, -7.4 | |
| The fallback (WebGL2 backend, -2, -2) | 4.25, -0.02 | 1.05, -0.08 |

So (-16, -1) takes the mean shift out at both poses, but no pair brings the touched difference near the fallback's:
it stays 2 to 11 times the fallback's, with 47-60 % of the shadows' pixels over 8 levels against 6-17 %. The
difference is which pixels of each shadow pass the ground's depth, and a constant and slope bias only moves the mean
of that fringe: the depth format and its precision (Metal gives `depth24plus` as a 32-bit float) are the likelier
cause, and belong with whoever settles the depth format. Not changed: the page keeps the game's (-2, -2). The third
pose, 130 m over (6700, -4700) at Lamar in December (`lamar_far`), held no planar shadow in view (0.0 % of the frame:
the herds were elsewhere), so it says nothing either way. Not tried: a bias in the shader (`gl_FragDepth`-style depth
output), a different depth format, the planar shadows without the ground test (part 3's test: it removes the shift but
draws shadows the game hides).

## Module 10, part 8: the player's own body, not built (2026-12-20)

The page has no player, so it draws no player body. What building one takes, recorded for the lane that switches the
game: the body is one `InstancedMesh` of count 1 made by `groundControl.js` `meshFor` (the species' player model, its
own `aAnim`, `aAnim2`, `aClip`, `aBend`, a caster in cascade 0) on `animalMaterial` with two defines the page does not
port: `PLAYER_HEAD` (the look's `uHeadYaw` turning the head: one line in the part rig's head rotation, and in the skin
path the head chain turned about the neck base with `aBend.y`, already ported, so a uniform added to that sum) and,
for a snake, `SN_PATH` (the centreline read from the 82-float path the head has crawled instead of `snTheta`'s wave:
a uniform array and a second branch of `snakeBody`'s loop). The skinned quadrupeds' body runs the leg engine
(`legs.js` `LegsBody`): its row of the clip texture is the species' last live row, which the page already copies with
the herds'. A hero species' body is `hero.js` `heroPlayer`: hero lod0 with its full maps (part 5's material) and the
fur's shells (`HERO_SHELLS`: the body drawn again per shell in one instanced draw, pushed out along the normal, alpha
from a hair noise), which no part ports. So the work is: `PLAYER_HEAD` in the two bodies (small), `SN_PATH` (small),
the shells (a new material), and, the larger part, a held state that carries the player (its mesh, model, look and
path) into the dump and a harness pose that stands the camera behind it; the game's own frame loop places the body
(`groundControl.js` `update`), so on the switched game none of the CPU side changes. The herd silhouettes' stencil mark
on the player's body (part 7) comes with it: `setStencil` writes the mesh's material, whichever it is.

**Unit tests** (before the last commit of parts 5-9, the full log kept until the lane's end): 506 run, 9 skipped, one
error and one failure. The error is the pronghorn acceptance test (it needs main's ignored job files, absent from a
worktree). The failure was `tests.test_hub.HubTest.test_travel_together` (an unexpected `pos` message) under a machine
load near 16; nothing of the hub, the server or the tests changed in this lane, and run alone it passes (3.7 s).

## Module 10, part 7: the herd silhouettes (2026-12-20)

**What is drawn.** With `?animals=1&asil=1` the page can draw the game's herd silhouettes (`herdSilhouette.js`: while
the player runs in a group, the other members' bodies drawn again where something else hides them, a flat glow in their
soul colour, never over the herd's own bodies). The page makes the client's own `HerdSilhouette` and puts the held
dump's marks and silhouette instances into it (the harness's `P.silhouettes(species)` stands the player in for the
nearest group member of that species; the page itself has no player, so outside the harness nothing calls it). Each
silhouette mesh gets a node material (`gpu/animalSil.js` `silhouetteMaterial`): the same body as the mesh's lit
material (the skin's `skinBody`, or the part rig's, the reptile's or the snake's by the program's defines), the eye
distance to the fragment, `uSoul * (1 - smoothstep(fade.x, fade.y, d)) * gain` written raw (the gain read from the
client's fragment shader), and every piece of the client's material state copied: `GreaterDepth`, no depth write,
additive, front faces, polygon offset (-6, -16), and the stencil test (`NotEqual` 1, keep). The herd's bodies write the
stencil (`Always`, replace on depth pass) through the client's own `mark()`, which sets it on the mesh's material: the
page swaps those meshes to their node materials first, so the marks land on them.

**How r186.1 does stencil on WebGPU** (read in `build/three.webgpu.js`): the pipeline's `stencilFront` (compare, fail,
depth-fail and pass ops) is filled only when `material.stencilWrite === true`, and `stencilBack` is the same; the read
and write masks come from the material; the reference is set per draw (`setStencilReference`) when the render context
has a stencil buffer and the material writes it; the pipeline cache key carries every stencil field, so a mark set
after the first draw makes a new pipeline. A stencil buffer exists only if the renderer is created with `stencil: true`
(the game's renderer has it; the page's had not). So the page's renderer gains `stencil: P.get('asil') === '1'`, the
one line of part 7 outside the animals' block of `gpu/main.js`; without `&asil=1` the page's depth buffer is unchanged.
The GL backend (the fallback) enables the stencil test on the same `stencilWrite` flag, as three's WebGL renderer does.

**Records, fallback and WebGPU** (`SIL=bison_bison ./animals.sh lamar_sil`: Lamar, eye level 12 m from a running bison
herd; `animalCheck.sil`: 1 silhouette mesh, 32 members drawn, 1 species marked, none missing, stencil on; the rest of
`animalCheck` `same` as part 5's). The silhouettes cover 0.07 % of the frame, where a pronghorn and an elk stand in
front of hidden bison; the glow stops at every bison body in front (the stencil).

| Backend | The silhouettes' change: touched, over 8, signed |
|---|---|
| Fallback | 0.42, 3.0 %, -0.01 |
| WebGPU | 6.1, 37 %, +0.30 red |

The fallback is the game's to the shading noise class. On WebGPU the glow's shape is the same (by eye,
`scratch/webgpu-port/captures/module10_silhouettes_lamar.png`: game | fallback | WebGPU | the game's silhouettes x3)
but its edge grain and the colour under it differ: additive light over a lit surface carries the lit surface's WebGPU
difference, and the touched figure is over a small, bright area. Not checked: a silhouette behind the terrain (none
at this pose), the snake's or a reptile's silhouette, the player's own body's mark (the page has no player body).

**The game unchanged**: no WebGL-client module is changed by part 7.

## Module 10, part 6: the reptiles and the snakes (2026-12-20)

**What is drawn.** With `?animals=1` the page now also draws the kinds `reptile` (`RIG_REPTILE`: the fence and alligator
lizards, salamanders, ensatina, toads and frogs, every tier) and `snake` (`RIG_SNAKE`: the garter snake), with their
casters; `&areptile=0` leaves them out. The new module is `gpu/animalReptiles.js`: `reptileBody` (`REPTILE_BODY`: the
travelling wave and C-bend along the spine with its slope's yaw, the sprawl legs' swing and lift, the push-up's stretch
and pitch about the hip, the bask's flattening and drop, the head's flick, the tail tip's lag), `reptileColor`
(`REPTILE_COLOR`: the patches to their off colours, the flash) and `snakeBody` (`SNAKE_BODY` with `SNAKE_DECL`'s
`snTheta` and `snCurve`: the 40-step centreline integrated per vertex in a `Loop`, its mean point and heading taken out,
the head rigid about the neck, the coil, the ground's sag, the alert's raised fore body). They run on part 3's three
materials (`gpu/animalParts.js` `partMaterial`, `partDepthMaterial`, `planarPartMaterial`), which now pick the body by
the program's defines (`partConsts` `K.body`), and part 3's decay block is shared (`decayBody`). Every constant (`rep_*`,
`sn_*`, `rig_*`, `uAmp`, `SN_N`) is read from the GLSL the client's material compiles; no species is named. Not ported:
the hooded snake's display (`SN_HOOD`, the Brunei cobra) and the player's path (`SN_PATH`): such a program gets no node
material and stays hidden on the page, as before.

**Records, fallback and WebGPU** (`animalCheck` `same` for kinds, keys, geometry, records, live rows and casters, both
backends; `KINDS` with `'reptile','snake'`; July, `GLQ='&date=2026-07-15'`)

| Pose | Meshes, instances, ported, casters | The animals' pixels | Fallback: frame, touched, signed | WebGPU: frame, touched, signed |
|---|---|---|---|---|
| home, `home_rep`: two fence lizards on the ground 1.2 m off, two more on a trunk (the trees are not held) | 59, 669, 327, 53 | 0.19 % | 0.0025, 1.3, +0.2 | 0.013, 6.6, +0.05 |
| Lamar, `lamar_snake`: a coiled garter snake 1.5 m off at 0.6 m | 40, 1247, 472, 31 | 0.53 % | 0.0071, 1.35, +0.1 | 0.029, 5.5, +0.06 |

By eye the lizards and the coiled snake are the game's (`scratch/webgpu-port/captures/module10_snake_lamar_jul.png`: game
| fallback | WebGPU | the fallback's difference x4). The fallback's difference over their pixels (1.3 levels, 3-5 % of them over 8) is
higher than the part rig's (0.2-0.7) but is the same class, single pixels on the seams between flat faces: these bodies
are many small facets a pixel or two across, so the seams are a larger share of their pixels; the mean does not move.
WebGPU adds the outline grain. Their casters covered no pixel at either pose (a lizard's or a coiled snake's shadow
under its own body at noon): not checked by a frame. Not covered: a crawling snake (the wave), a lizard's push-up or
bask, a toad or frog close, December (none are out).

**The game unchanged**: no WebGL-client module is changed by part 6.

## Module 10, part 5: the hero tier (2026-12-20)

**What is drawn.** With `?animals=1` the page now also draws the textured tiers (`animalKind` `hero`; `&ahero=0` leaves
them out): the hero pool's tiers (`hero.js` `heroPool`: a skinned species' lod0 and lod1 swapped to the hero lod1 and lod2
with their colour, normal and occlusion maps; bison, wolf, grizzly and puma at Lamar) and the part rig's textured tiers
(the ground raven's and crow's lod0). The new module is `gpu/animalHero.js` `heroMaterial`: the skin body
(`gpu/animals.js` `skinBody`, now exported) or the part body (`gpu/animalParts.js` `partBody`) as the client's material
compiles it, smooth shaded as three's Lambert with a map: the posed normal and, with a normal map, the posed tangent
(`HERO_TANGENT`) through the instance's and the view's matrices as `defaultnormal_vertex`, the tangent frame from the
tangent's w, `normal_fragment_maps`; the colour map (sRGB, decoded by three's texture node) with the hero's grade
(`uHeroSat`, `uHeroVal`, read through `su` from the client's own `{ value }`s), `DECAY_FRAG`, the Lambert with
`patchLambert`'s cloud and cascaded shadow, the occlusion on the sky term and half the sun's, the coat's rim
(`HERO_LIGHT`, `uv1.x` the hair, `heroSettings.rim`), the atmosphere and `selfLit`. Which of these a mesh gets is read
from the client's material and its compiled GLSL (`HERO`, `ANIM_SKIN`, `ANIM_WEIGHTED`, the maps it holds); the player's
shells (`HERO_SHELLS`) and head are refused (null). Buffers: one interleaved per-vertex buffer of position, normal,
tangent, uv, uv1, `skinIndex`, `skinWeight` (the Uint8 indices and normalised weights unpacked to floats), one per
instance, the matrix's columns. `gpu/animals.js` `buffers` now keeps one per-vertex buffer per list of names on a
geometry (the planar shadow of a hero species shares the hero geometry and reads another list).

**The casters, copied as the game draws them.** A textured tier casts through its `customDepthMaterial`'s body (skin or
part). A hero pool tier's caster proxy keeps the geometry the swap disposed (part 4), without the instance attributes the
swap moved off it; the page builds that proxy's depth material over the proxy's own geometry with the missing instance
attributes at WebGL's (0, 0, 0, 1) (`port.caster(src, proxy)`, `skinBody`'s defaults), so the page draws the game's stale
shadow, not a fixed one. The harness checks it: the dump lists the held casters whose proxy keeps another geometry, with
that geometry's sums (`staleCasters`), and `animalCheck.staleCasters` compares the page's.

**What the stale proxy does to the game's frame** (asked by part 4; the game page's console only, no file changed for
it): Lamar, December, 14:30, the cloud shadow set to 0 for the capture so the cast shadows read, the eye 9 m from a
bison of a running herd (`P.closeTo('bison_bison mesh lod', 9, 1.6)` from (2468, -7822)), 147 bison on the hero lod1.
Eight pooled tiers hold stale proxies (bison, grizzly, wolf, puma lod0 and lod1: 1,687 vertices against the mesh's 1,262
for the bison lod1, and so on); the visible one, bison lod1, was re-bound to its mesh's geometry (`p.geometry =
src.geometry`), the cascades forced, and the frame captured again: the frame changes by 0.08 levels on average, 1.4 % of
its pixels by over 2 levels, 0.29 % by over 8 (max 61). By eye: with the stale proxy every running bison casts the
standing first frame of clip 0 in the old model's shape (legs together, the body square), so its shadow on the ground
does not run with it, and the shading of one bison's flank and legs by another's shadow is in the wrong place.
Capture: `scratch/webgpu-port/captures/module10_hero_stale_casters_lamar.jpg` (stale | re-bound | difference x6). A fix
is one line (re-read `p.geometry = s.geometry` for an instanced caster in `Shadows.sync`, as the far proxies do, or
re-add the caster after the swap): Aaron's call; the page follows whichever the game does.

**Records, fallback and WebGPU** (`animalCheck` `same` for kinds, keys, geometry, records, live rows, casters and stale
casters, both backends; `KINDS` with `'hero'`; poses `lamar_hero`, `lamar_hair` in `animals.sh`)

| Pose | Date | Meshes, instances, ported, casters | The part | Its pixels | Fallback: frame, touched, signed | WebGPU: frame, touched, signed |
|---|---|---|---|---|---|---|
| Lamar, hero (a running bison herd at 12 m, eye level) | 12-20 | 50, 1511, 451, 36 (1 stale) | the animals | 7.4 % | 0.0024, 0.032, ~0 | 0.095, 1.2, +0.04 |
| | | | their casters (the stale bison's among them) | 2.2 % | 0.0005, 0.016, ~0 | 0.0098, 0.24, ~0 |
| Lamar, hero air (30 m off, 12 m up, the spirit's teal light) | 12-20 | 47, 1488, 451, 35 (1 stale) | the animals | 2.9 % | 0.0003, 0.009, ~0 | 0.097, 3.3, +0.13 |

The fallback matches the textured bison to a hundredth of a level over their pixels; WebGPU shows the outline grain of
the other paths (no shift; the bison's flanks, horns and the normal-mapped coat compared by eye in the side-by-sides).
The textured raven and crow tiers were not in view at either pose (drawn only within their lod0 range): not checked by
a frame. Not checked: July, a hero close enough for the full rim at a low sun, a hero carcass, `selfLit` on a hero.

**The game unchanged**: no WebGL-client module is changed by part 5 (`client/src` outside `gpu/` untouched).

**The fur shells** (`heroPlayer`: the player's body drawn again per shell, `gl_InstanceID`, `onBeforeRender` raising
the count and re-uploading the views each frame) belong to the player's body: part 8.

## Module 10, part 3: the part rig, the wings and the procedural bodies (2026-12-20)

**What is drawn.** With `?animals=1` the page now also draws every mesh the client builds on the part rig: the
procedural bodies (`rigModel`, the small mammals, the procedural birds) and the modelled part models (the birds with
wings, the rodents), at every tier, with their casters and their planar shadows (`animalKind` `rig`, `part` and
`planarPart`). `&arig=0` leaves them out (part 2's page), `&aplanar=0` leaves out both kinds of planar shadow. The new
module is `gpu/animalParts.js`: `partMaterial` (the lit body), `partDepthMaterial` (its caster) and `planarPartMaterial`
(its planar shadow); `gpu/animals.js` routes the kinds to them and `gpu/main.js` (inside the animals' block) adds the
kinds and lets the `rig` and `part` meshes cast (`ANIMAL_CASTING`).

The port is the whole `ANIM_BODY` vertex body as TSL: the legs, tail, head and arms by part, the chest's sit and fore-fold
(7), the tail tip (8), the hands (9, 10), the weighted mix (`ANIM_WEIGHTED`), the parent chain, the eat tip, the wing
rig (`birdWing.js`'s `wingRig`, inlined: the flap, the glide, the stoop's fold, the hidden wing), and the carcass decay
(`DECAY_BODY`); the fragment is the client's: the vertex colour and its variant (`aColorB` by `aAnim2.w`), the far fade,
the flat-shaded Lambert, the underwing light (onto the indirect term, times `underwingLight` and the cloud cover alone,
as `RE_Direct_Underwing`), `csmShadow` on the direct term, the atmosphere and `selfLit`. Nothing is copied by hand: every
define and constant is read from the GLSL the client's own material compiles, by running its `onBeforeCompile` chain on
a stand-in shader (`animalSums.js` `compiledOf`, then `glslConsts`); the depth twin and the planar shadow read their
`ShaderMaterial`'s own vertex shader. A branch the GLSL decides by a constant (a rig without a turned fore leg, a wing
not hidden) is decided once in JS. A material with a define the port does not draw yet (`ANIM_SKIN`, `RIG_REPTILE`,
`RIG_SNAKE`, `ANIM_ANTLER`, `PLAYER_HEAD`, `HERO`, the snake path) keeps `noCasterMaterial`'s nothing and is not ported.
The buffers: position, normal, colour, `aPart`, `aPivot`, `aPartW`, `aColorB` per vertex and `aAnim`, `aAnim2` per
instance, under WebGPU's eight.

`animalKind` now tells the reptiles and snakes from the part rig by the compiled defines (`RIG_REPTILE`, `RIG_SNAKE`):
they share `aPart` and would have read as `rig` (their geometry carries `aBlue`).

**The held frame.** `prep({ animals })` keeps the `rig` and `part` caster proxies of the held kinds as it keeps the
skin's (`state.js`, additive); `P.noPlanars()` hides both planar kinds; `P.closeToAir(re, d, h, above)` puts the camera
`d` m from the nearest drawn animal more than `above` m over the ground, at its height plus `h`, looking at it (a bird
in flight). `animals.sh` holds `['skin', 'planar', 'rig', 'part', 'planarPart']` by default (`KINDS=`), and has new
poses: `lamar_bird` (a flier 8 m off, level), `lamar_under` (5 m off and 6 m below it: the underwing), `lamar_part` (a
modelled part bird 10 m off), `lamar_rodent` (2.5 m from a ground squirrel or marmot), `home_rig` (3 m from a quail,
jay, squirrel, raven or turkey) and `home_tree` (an air pose at home, which found a squirrel up a tree).

**Records, fallback and WebGPU** (`animalCheck` `same` for kinds, keys, geometry, records, live rows and casters at
every pose, both backends; figures as part 2's)

| Pose | Date | Meshes, instances, ported, casters | The part | Its pixels | Fallback: frame, touched, signed | WebGPU: frame, touched, signed |
|---|---|---|---|---|---|---|
| Lamar, bird (a hawk in flight, 8 m) | 12-20 | 46, 1427, 441, 34 | the animals | 0.06 % | 0.0005, 0.67, -0.1 / -0.2 | 0.0051, 8.3, -0.3 / -0.4 |
| | | | their casters | a few px | 2.4 | 3.4 |
| | | | the planar shadows | a few px | 2.0, ~0 | 13.8, -0.6 |
| Lamar, under (the same bird from below) | 12-20 | 46, 1426, 441, 34 | the animals | 0.13 % | 0.0001, 0.048, ~0 | 0.0049, 3.7, +0.1 |
| Lamar, part (a modelled flier, 10 m) | 12-20 | 46, 1427, 441, 34 | the animals | 0.08 % | 0.0003, 0.35, -0.05 | 0.0055, 6.7, +0.1 |
| Lamar, rodent (two ground squirrels sitting up, 2.5 m) | 12-20 | 48, 1418, 441, 35 | the animals | 1.2 % | 0.0018, 0.15, ~0 | 0.076, 5.7, ~0 |
| | | | their casters | 0.03 % | 0 | 0.0076, 0.6, +0.1 |
| | | | the planar shadows | a few px | 1.5 (max 7), ~0 | 8.8, +8 (max 17) |
| Lamar, eye (part 2's pose, the new kinds held) | 12-20 | 49, 1366, 441, 35 | the animals | 0.9 % | 0.0006, 0.069 | 0.037, 4.0 |
| | | | their casters | 0.07 % | 0.0001, 0.022 | 0.001, 0.28 |
| Home, rig (a squirrel, 3 m) | 12-20 | 57, 640, 308, 51 | the animals | 0.22 % | 0.0003, 0.15 | 0.0052, 2.4 |
| Home, tree (a squirrel up a tree) | 12-20 | 56, 564, 309, 49 | the animals | 0.07 % | 0.0001, 0.17 | 0.0026, 3.7 |

The fallback matches within 0.7 levels over the animals' own pixels at every pose (the hawk's thin wing edges the most)
and within 0.15 at the rest; WebGPU shows the outline grain parts 1 and 2 showed (no shift: the hawk's wing, its tail
and its pale breast from below, the squirrels' sit, crops compared by eye). The planar shadows at the bird and rodent
poses are a few pixels each (cascade 0 holds the real shadow at these distances). Not covered by a pose: the July date,
the stoop, a carcass (decay), and `selfLit` (a playable species as an animal).

**The underwing light.** The term is in and the same on both, but at Lamar's pose it is too faint to prove by the
picture: raising `underwingLight` from 1 to 30 changes the frame by 0.001 levels on average in the game, and the
page's change agrees with it within 0.13 levels over the bird on WebGPU and 0.006 on the fallback (max 2). It is gated by the cloud cover alone
(`cloudOnly`), and that day's held sky is high cloud. A clear-sky pose from below would show it; not taken.

**The planar shadows' tone on WebGPU, traced (part 2's open point).** On WebGPU the planar shadows come out a level or
so off the fallback (darker at Lamar's pair pose, -0.4 / -0.6 here as -0.6 / -0.8 there). The cause is the shadow's
depth test against the ground, not its shade or blend: at `lamar_pair` the planar shadows' change, held from one state,
reads signed -0.53 / -0.41 / -0.33 as drawn; with their depth test off on both renderers it reads +0.02 / +0.05 / +0.05
(and touched 5.4 against 9.4); with their depth write off and the ground test kept (so an animal's overlapping parts
darken twice on both) it still reads -0.34 / -0.51 / -0.51. So the difference is which pixels of each shadow pass the
ground's depth at the plane's polygon offset (factor -2, units -2): WebGPU's depth bias against GL's polygon offset,
over a 0..1 depth range and its own depth format, lets a different fringe through. Not fixed; the fix belongs with
whoever settles the depth format, and a re-check is `planarShadow` with its polygon offset in `depthBias` terms.

**The game unchanged**: no WebGL-client module is changed by part 3 (`git diff` lists nothing under `client/src`
outside `gpu/`), so `unchanged.sh` has nothing to swap; not re-run.

**Not done in part 3**: the hero tier (part 4, below), the reptiles and snakes, the silhouettes, the player's own body.
Not checked: July, a stoop, a carcass, `selfLit`, the antlers (`ANIM_ANTLER`, left out with the skin path's).

### The orchestrator's check of module 10, part 3 (2026-12-20, at the merge)

The lane branched before the spirit's view merged: three overlaps (the page's parameter block, the Status table, the
decisions' tail), each resolved by keeping both sides. No file under `client/` outside `client/src/gpu/` in the diff;
`gpu/animalParts.js`, `animalSums.js`, `animals.js`, the merged `main.js` and `state.js` pass the ES-module syntax check;
the 506 unit tests pass on the staged merge (full log read). `animals.sh` headless on my own Chrome at poses of my own,
two other lanes running (no times taken):

| Pose | Held | `animalCheck` | Fallback (`gl=1`) | WebGPU |
|---|---|---|---|---|
| Lamar, December, the nearest bird in flight from over (6700, -4700), 8 m off | 36 meshes, 1,013 animals, 29 casters, 442 materials ported | kinds, geometry, records, live rows, casters `same`, both backends | frame 0.000 (max 50), 0.000 (max 1) without the animals; the animals' change 0.25 over their pixels (0.04 % of the frame), 1 % of them over 8 | frame 0.021 / 0.017; the animals' change 8.6 over their pixels, 35 % over 8, mean +0.4 |
| Lamar, December, eye level 2 m from the nearest ground squirrel or marmot from (6700, -4700) | 37 meshes, 1,021 animals, 30 casters | the same | frame 0.003 (max 31), 0.000 (max 1) without; the animals' change (1.5 % of the frame: five rodents close, three pronghorn behind) 0.17 over their pixels, 0.45 % over 8; the casters' change 0.000 | frame 0.88 / 0.87 (the ground's speckle); the animals' change 2.0 over their pixels, 8 % over 8, mean -0.04; the casters' change 0.11 over their pixels |
| home, July, the nearest bird in flight from over (2500, -6700) | 53 meshes, 562 animals, 48 casters, 308 materials | the same | frame 0.000 (max 45), 0.000 (max 1) without; the animals' change 0.09 over their pixels (0.07 % of the frame) | frame 0.46 / 0.45; the animals' change 6.4 over their pixels, 24 % over 8, mean -0.3 to -0.1 |

The birds are a few hundred pixels each at 8 m, nearly all of it outline, which is why WebGPU's figure over their
pixels is high while the mean does not move; the rodents, larger in the frame, read 2.0. By eye the frames match at
all three; capture `scratch/webgpu-port/captures/module10_lamar_rodents_dec_orchestrator.jpg` (game | WebGPU | their
difference). A fourth pose of mine, the rodent pose in July from (4910, -2177), put no animal in view (the animals'
change was zero pixels on every renderer), so it showed nothing and is not counted.

The lane's part 4 is a finding about the game, not a port: where the hero pool swaps a model's geometry, the caster
proxies keep the geometry the swap disposed. I read the code and it agrees (`Shadows.addCaster` binds `src.geometry`
once; `hero.js` assigns `mesh.geometry` after); I did not reproduce the stale proxies in a page myself, and nobody has
yet shown what it does to a sunlit frame. Whether to fix it in the game is Aaron's call, since it changes the herds'
shadows.

Not re-run by me: any timing, the bird from below, the tree squirrel, `unchanged.sh` (no WebGL-client line changed).

## Module 10, part 4: the hero tier's casters, checked (2026-12-20)

**Found: the hero pool's caster proxies keep the geometry the swap disposed.** `hero.js` `heroPool` swaps a species'
tiers 0 and 1 to the hero lod1 and lod2 (`swap`: the instance attributes `aAnim`, `aAnim2`, `aClip`, `aBend` moved onto
the new geometry and deleted from the old, then `old.dispose()`), after `Animals` has queued those meshes as casters.
`Shadows.addCaster` made each proxy `new InstancedMesh(src.geometry, ...)` and never looks at the source's geometry
again (`update` copies the instance matrix and count only; the far proxies re-read theirs, the casters do not). Read in
the game page at Lamar (air pose, 2538 / -7700, 40 m up) with `heroSettings.log` listing bison, wolf, bear and puma
pooled: every pooled tier's proxy holds a different geometry from its mesh (bison lod1: 1,687 vertices against the
mesh's 1,262; wolf lod1 2,547 against 1,192; bear lod1 2,174 against 1,271), with none of the instance attributes
(`aAnim` and the rest are gone from it), and the bison lod1 proxy was visible with 61 instances. Three draws a disposed
geometry again by uploading it anew, so in the game each pooled species casts the pre-hero model, without its
animation attributes (WebGL reads a missing attribute as 0: one pose for the whole herd, the clip's first). The
non-hero meshes (the raven's and crow's textured tiers) keep their own geometry. Not fixed: it changes the game's
picture (the herds' shadows), so it is for the game, not the port; the fix is one line in `swap`'s callers or in
`Shadows.update` (re-read `p.geometry = s.geometry` for an instanced caster, as the far proxies do). What it looks like
was not measured: at the one eye pose tried (14 m from the bison, a high-cloud day) re-binding the proxies to their
meshes' geometry and forcing the cascades changed no pixel, but that day's shadows were too soft to show a pose and the
check did not confirm the cascades re-rendered, so a sunlit pose is still owed. The WebGPU page mirrors
the game here (it builds the client's own `Animals` and `Shadows`; `casters: same`), so both draw the stale shadow.

**The hero tier itself is not ported** (`hero` kind: the hero maps, normal and AO maps, rim and grade, the fur shells
for the player); left for the next part.

## Module 10, part 2: the herds' casters and planar shadows (2026-12-20)

**What is drawn.** With `?animals=1` the page's `Shadows` now takes the casters the animals' meshes queue (part 1 forgot
them; `&acast=0` still does). Each tier mesh queues itself for cascade 0 (`addCaster(m, { cascades: [0] })`, a proxy
`InstancedMesh` over the mesh's geometry and instance matrix); the page's caster seam (`gpu/animals.js`
`animalShadowMaterials`, chained after the rocks' in `gpu/main.js`) picks each proxy's material: the skin path's
`skinDepthMaterial` (the same skinning as `skinMaterial`, `skinBody` shared, written depth only), and for a path not yet
ported a material whose vertex leaves clip space (`noCasterMaterial`), so it casts nothing on the page while it draws
nothing. The planar shadows (`planarShadowMaterial`: a mesh `"<name> shadow lod<t>"` beside each tier, sharing its
geometry and instances, every vertex dropped down the sun onto a plane at the animal's feet, faded out where cascade 0
holds the real shadow) are drawn for the skin models (`animalKind` `planar`; the part rig's twins are `planarPart`, for
part 3); `&aplanar=0` leaves them out. Their constants are read from the client's own material, as compiled: the drop
from its vertex shader's ground line, the near fade from its `smoothstep(0.02, 0.08, edge)`, the opacity and polygon
offset from the material; the sun, `csmStrength` and cascade 0's matrix through `su`. One fix to the port's shared
code: cascade 0's matrix on WebGPU maps depth to 0..1, so the fade's inside-the-cascade test reads `csmDepth(z)`
(`gpu/shadows.js`, z to 2z-1 under WebGPU); before it, WebGPU drew the planar shadows unfaded inside cascade 0.

**The held frame.** `prep({ animals: true })` keeps the skin path's caster proxies in the held caster scene (`{ casters:
false }` drops them) and the planar meshes of the skin models; the dump lists the drawn keys with a proxy there, and
`animalCheck` reads `casters: same (n)` when the page holds the same. `P.noAnimalCasters()` / `P.noPlanar()` and the
page's own give each part's change; `noAnimals` now renders the shadows again without the animals. New poses
`lamar_pair` and `home_pair`: 130 m up and 60 m off, where cascade 0 is off and the planar shadows draw.

**Records, fallback and WebGPU** (`animalCheck` `same` for kinds, keys, geometry, records, live rows and casters at
every pose, both backends; figures as part 1's: `diff_mad` over the frame, `touched_mad` over the pixels the part
changes, signed the mean over them)

| Pose | Date | Meshes, instances, casters | The part | Its pixels | Fallback: frame, touched | WebGPU: frame, touched, signed |
|---|---|---|---|---|---|---|
| Lamar, air, 25 m up, 35 m from the nearest | 12-20 | 20, 888, 8 | the animals | not kept | 0.0003, 0.028 | 0.056, 5.1, ~0 |
| | | | their casters | under 0.01 % | ~0 | ~0 |
| | | | the planar shadows | 0 (faded under cascade 0) | 0 | 0 |
| Lamar, eye, 7 m from an elk | 12-20 | 24, 807, 10 | the animals | 3.9 % | 0.0041, 0.10 | 0.13, 3.3, +0.05 |
| | | | their casters | 0.54 % | 0.0003, 0.010 | 0.002, 0.088, ~0 |
| | | | the planar shadows | 0 | 0 | 0 |
| Lamar, pair, 130 m up, 60 m off | 12-20 | | the planar shadows | 1.1 % | 0.044, 3.8 (16 % over 8), ~0 | 0.10, 8.5, -0.6 / -0.8 |
| Home, eye, 7 m from a deer | 12-20 | 12, 43, 7 | the animals | 1.5 % | 0.0004, 0.020 | 0.037, 2.5, -0.1 |
| | | | their casters | under 0.01 % | 0.0001 | 0.0016 |
| Home, pair | 12-20 | 12, 35, 7 | the planar shadows | 0.01 % | 0.0002, 1.05, ~0 | 0.0022, 12.4, -4.0 |
| Lamar, eye | 07-15 | 14, 886, 5 | the animals | under 0.01 % | 0.0000, 0.083 | 0.0004, 6.7 |
| | | | casters and planar | a few pixels | single pixels | single pixels |
| Home, eye | 07-15 | 12, 49, 7 | the animals | 1.8 % | 0.0013, 0.071 | 0.075, 4.1, -0.1 |
| | | | their casters | 0.51 % | 0.0008, 0.15 | 0.0047, 0.85, -0.05 |
| | | | the planar shadows | 0 | 0 | 0 |

The casters match on the fallback within 0.01-0.15 levels over the ground they shade, and on WebGPU within 0.1-0.9,
the cascade-edge grain of every other caster's (no shift). The planar shadows draw only where cascade 0 is off (from 110
m up), as in the game; where they draw, the fallback's difference sits inside the shadows where an animal's parts
overlap: the GLSL's own trick (depth write and `LessDepth` on a flat plane, so the overlapping parts darken once) depends
on the last bit of the plane's depth, which the two compilers round differently; the mean is unchanged. WebGPU's is the
same with the outlines, a little darker in the mean (-0.6 at Lamar over 1.1 % of the frame; -4 at home over 0.01 %,
some 200 pixels): not traced. The Lamar eye row is the re-run after the trails fix below (part 1's was before it).

**The fallback's 0.5 levels at eye level, traced.** Part 1's open point (the near ground about 0.5 levels off on the
fallback once `P.closeTo` moves the camera) is not the renderer. The game paints its herds' trails into the ground
data texture's red channel (`animals.js` `paintTrails`: 10 m cells, level 0 only, by a raw WebGL draw onto the texture,
which lives on the GPU alone), and no dumped state carries them, so the page's ground has none. Near a herd the trail
weight reached 50 (of 125), a worn-ground tint of 1.6 % over the near ground; the boundary is where the ground's sampling
leaves level 0, which is why it curved. Found by bisection: with the fine mesh hidden, and then with the ground data
texture unbound on both sides, the difference was 0; zeroing the trail field and repainting it in the game made the
frame match (0.000, max 1). It shows only where `closeTo` puts the camera into a herd, and only on dry ground (snow
covers it: why it came and went between loads, the weather being live). `prep` now paints the trails out
(`P.clearTrails`; `{ trails: true }` keeps them); Lamar eye without the animals reads 0.000 (max 1) on the fallback, from
0.71. For the port, not the harness: the page cannot paint trails (`paintTrails` is WebGL calls); the trails need a
WebGPU writer before the switch (an open item for the census's ground module).

**Time: not measured.** The machine's load stood at 11-12 through this part (other lanes and the user's own Chrome);
one attempt at Lamar eye read WebGPU slower without the casters than with them (35.7 against 15.8 ms), an inversion that
is the load, so no figure is recorded. To re-run on a quiet machine: `SHT=1` at `lamar_eye` with `PREP={shadows:true,
animals:true}` against `PREP={shadows:true,animals:{casters:false}}` and `WQ=trees=0&animals=1&acast=0`.

**The game unchanged**: no WebGL-client module is changed by part 2 (`client/src` outside `gpu/` untouched).
`unchanged.sh` with `PREP={shadows:true,animals:true}` at Lamar (the `lamar_pair` air pose) reads 0 levels (max 0).

**Not done in part 2**: the part rig's casters and planar shadows (kind `planarPart`; part 3, with the rig), the hero
tier's, the reptiles' and snakes'. Not checked: the hero tier swaps tiers 0 and 1 to its own geometry after their
caster proxies are made (`hero.js`), so in the game those proxies may keep the geometry the swap disposed; part 4 should
check whether a hero casts in the game at all.

### The orchestrator's check of module 10, part 2 (2026-12-20, at the merge)

Before merging: the diff holds no file under `client/` outside `client/src/gpu/`; the four changed modules and
`state.js` pass the ES-module syntax check; the 506 unit tests pass on the staged merge in the main checkout (the lane's
one failure was the pronghorn acceptance test, which needs job files only main has). Then `animals.sh` headless at two
Lamar poses of my own, on my own Chrome (`CDP_PORT=9390`) with the two other lanes running, so no times were taken:

| Pose | Held | `animalCheck` | Fallback (`gl=1`) | WebGPU |
|---|---|---|---|---|
| eye, July, at (4910, -2177), to the nearest skinned animal at 5 m | 15 meshes, 877 animals, 6 casters, both backends | kinds, geometry, records, live rows and casters `same` | frame 0.001 (max 41), 0.000 (max 12) without the animals; the casters' change (0.07 % of pixels) 0.0000 over the frame, 0.055 over its pixels | frame 0.85 / 0.84 (the ground's speckle); the casters' change 0.0003 over the frame, 0.27 over its pixels, 0.25 % of them over 8 |
| 130 m over the nearest skinned animal from (6700, -4700), December | 11 meshes, 638 animals, 4 casters, both backends | the same | frame 0.000 (max 24), 0.000 (max 1) without; the planar shadows' change (0.01 % of pixels, a few hundred) 2.4 over its pixels, mean +0.05 / +0.15 / +0.16 | frame 0.030 / 0.029; the planar shadows' change 6.8 over its pixels, mean +0.10 / +1.2 / +1.5 |

The eye pose's trails are out of both frames (the harness's `P.clearTrails`): the fallback's frame without the animals
reads 0.000 there, which agrees with the lane's finding that the 0.5 levels were the trails. The planar shadows are a
few hundred pixels at the height where they draw at all, so their figures are weak; on WebGPU their tone is off by one
to two levels in green and blue at my pose and by under one the other way at the lane's Lamar pose (4 at its home
pose): not a steady shift, and not traced. It goes to the next lane. By eye the frames match at both poses.

Not re-run by me: any timing (the machine's load was 13 to 15 with three lanes), the home tile, `unchanged.sh`, the
proof by repainting that the trails were the cause.

## Module 10, part 1: the skinned herds (2026-12-20)

**What is drawn.** `?animals=1` builds the client's own `Animals` on the page (`animals.js` unchanged: its species, the
tile's stand-ins and herds, every drawn model by its own loaders, its tiers, far herds and hero pool) with a stub flight
and the page's camera; its AI never runs. The skin path with vertex colours (`animalKind` 'skin': every tier of a
skinned model without a map, and the far herds made from them) is drawn by `gpu/animals.js` `skinMaterial`, one node
material per mesh, written from the GLSL `animalMaterial` compiles for it: `SKIN_DECL`/`SKIN_BODY` (four joints'
matrices by `textureLoad` from the bone texture at two frames of the clip, the second clip blended in, the live row for
`aClip.x < 0`, the antlers, the legs' stepping turn, the head's lead, the spine's bend), `DECAY_BODY` and `DECAY_FRAG`,
the antlers' velvet, three's Lambert flat shaded (the face normal from the view position's derivatives), `patchLambert`'s
cloud and cascaded shadow on the sun term and the aerial perspective, `selfLit` for the playable species, then
`clientOutput`. The model's compiled-in constants (the clip table, ratio, head mask and neck, leg roles and their
reference frame, the decay box, the antler pivots) are read from the client's model exactly as `skinDecl`, `antlerDecl`
and `decayConsts` write them (`toFixed(4)`). Every other animal mesh (the hero tier, the part rig and wings, the
procedural bodies, the planar shadows, the burrows) is hidden on the page and, in the held frame, in the game. Part 1
casts nothing: the page forgets the casters the meshes queue (`forgetQueuedCasters`, before its `Shadows` is made) and
the game's held caster scene keeps the terrain alone, as before.

**Vertex buffers.** Each mesh's attributes the path reads are copied once into one interleaved per-vertex buffer
(position, normal, colour, `skinIndex`, `skinWeight`, and `aAntler`, `aTine` with antlers) and its per-instance ones
(`aAnim`, `aClip`, `aBend`, `aAnim2`) into one interleaved instanced buffer, refreshed from the client's attributes when
their versions move (`portAnimals().sync()`), beside the matrix's four columns (`instanceColumns`): four buffers with
three's position binding, where three would bind 9 to 13.

**The held frame.** `state.js` `prep({ animals: true })` moves `Animals.group` into the held scene with the sky's two
lights and hides every mesh of a path not ported; the dump carries per drawn mesh (shown, its material visible, a count)
its kind, program key, geometry sums, far-herds slot, count and instance arrays, the live pose rows by bone texture and
`SELF_LIT`; the page makes the far-herds meshes by the client's own `farMesh`, sets the arrays and rows, and checks
(`__wg.animalCheck`): meshes and instances, kinds and program keys (every compiled-in constant of the model), geometry,
records and live rows. `P.closeTo(re, d, h)` moves the held camera to the nearest drawn animal standing on the ground
(the fine mesh, cascades and cloud map made again about it), so a pose does not depend on where the herds wandered;
`P.apply` sets a dumped animals state into the game (for `unchanged.sh`). `animals.sh [pose...]`: both page backends,
`compare.py` with and without the animals, `treedelta.py` on their change. Eye poses watch as a raven (`setObserver`),
or the herds flee the coyote's body during the settle.

**Records, fallback and WebGPU** (the animals' change: `treedelta.py`'s `diff_mad` over the frame and `touched_mad`
over the pixels they touch; "interior": the mean difference over those pixels with all eight neighbours touched too,
edges excluded). `animalCheck` read `same` for kinds, keys, geometry, records and live rows at every pose, both
backends.

| Pose | Date | Meshes, instances | Animals' pixels | Fallback: frame, touched, interior | WebGPU: frame, touched, interior |
|---|---|---|---|---|---|
| Lamar, air, 35 m from the nearest | 12-20 | 11, 578 | 1.5 % | 0.0005, 0.034, 0.019 | 0.075, 4.9, 2.6 |
| Lamar, eye, 7 m from an elk | 12-20 | 13, 482 | 5.2 % | 0.007, 0.14, 0.074 | 0.098, 1.9, 1.2 |
| Lamar, air | 07-15 | 8, 476 | 0.5 % | 0.0001, 0.018, 0.009 | 0.014, 2.6, 0.69 |
| Lamar, eye | 07-15 | 8, 468 | 1.7 % | 0.0006, 0.035, 0.016 | 0.008, 0.46, 0.15 |
| Home, air, 30 m from a deer | 12-20 | 7, 20 | 0.1 % | 0.0000, 0.034 | 0.004, 3.8 |
| Home, eye, 7 m from a deer | 12-20 | 7, 31 | 1.5 % | 0.0003, 0.021 | 0.036, 2.5 |
| Home, air | 07-15 | 7, 20 | 0.1 % | 0.0000, 0.022, 0.002 | 0.003, 2.9, 1.0 |
| Home, eye | 07-15 | 7, 37 | 1.4 % | 0.001, 0.071, 0.057 | 0.072, 5.0, 2.5 |

The fallback's differences are single pixels on the seams between faces (0.1-0.3 % of the animals' pixels over 8
levels): the face normal from derivatives, with the world position composed in another order (the instance matrix
applied by hand, then the view matrix, where three's GLSL multiplies `modelViewMatrix` by the instanced position); the
mean is unchanged (signed -0.04 to +0.01). WebGPU's are the same seams and the outlines, wider: no colour shift (signed
within ±0.2 levels), the same grain as the rocks' and trees' outlines (MSAA resolve and derivatives on 2x2 quads that
straddle faces; WGSL's `dpdy` is negated by three, so the faces are not flipped). Close up (an elk at 7 m), WebGPU's
interior is 1.2 levels with 5 % of pixels over 8, every one on a face seam (`a_lamar_eye`, side by side, checked by eye).

**Fixed by the checks**: a burrowed rabbit was the nearest animal at home (0.25 m under the ground: nothing drawn), so
`closeTo` takes only animals standing on the ground.

**Time** (Lamar, the winter herds from the air, 35 m off and 25 m up: 21 draws and 0.44 M triangles with the animals,
of them 11 draws and 0.25 M triangles the animals; 10 and 0.19 M without; main-pass wall, 16 frames a round, the median
of 9 rounds; load 4.1-6.3, nothing else running): the game 8.18 ms with the animals and 7.58 without (+0.60), WebGPU
7.79 and 7.26 (+0.53; `__wg.span` 7.64 and 7.20). WebGPU is 0.3-0.4 ms ahead of the game either way, and the animals
cost it less. (On and off are two loads, each held from its own dump; the page's `bench` read 31 ms without the animals,
its queue sum, which module 9 found is not a frame.)

**The game unchanged**: no WebGL-client module is changed by part 1 (`client/src` outside `gpu/` untouched).
`unchanged.sh` with `PREP={shadows:true,animals:true}` at Lamar (12 meshes, 478 animals held and applied by `P.apply` in
both loads) reads 0 levels (max 0).

**Not done in part 1**: the casters (`animalDepthMaterial` through the `Shadows` seam) and the planar shadows (part 2),
the hero tier, the part rig and wings (the birds and small mammals), the procedural bodies, the reptiles and snakes, the
silhouettes, the player's own body. A bird in flight and a rodent close (poses the brief names) draw on parts not yet
ported, so part 1 has no such pose.

### The orchestrator's check of module 10, part 1, and of the water in one pass (2026-12-20, at the merge)

Before merging: the diff holds no file under `client/` outside `client/src/gpu/`; the five changed modules pass the
ES-module syntax check and the two scripts `bash -n`; the 506 unit tests pass on the staged merge. Then `animals.sh`
headless at two Lamar poses of my own (not the lane's), each frame held from one dumped state, the camera moved to the
nearest animal by `P.closeTo`:

| Pose | Held | `animalCheck` | Fallback (`gl=1`) | WebGPU |
|---|---|---|---|---|
| air, December, 40 m over (6700, -4700), yaw 0.5, to the nearest herd or far herd | 8 meshes, 629 animals, both backends | kinds, geometry, records, live rows `same`; none missing | frame 0.000 (max 41), 0.000 (max 1) without the animals; the animals' change 0.0001 over the frame, 0.06 over their pixels, 0.35 % of them over 8 | frame 1.39 with and without the animals (the winter ground's speckle); the animals' change 0.004 over the frame, 2.1 over their pixels, 10 % over 8, mean +0.10 / +0.05 / +0.03 |
| eye, July, at (4910, -2177), to the nearest skinned animal at 4 m | 9 meshes, 846 animals, both backends | the same | frame 0.001 (max 35), 0.000 (max 1) without; the animals' change 0.0014, 0.75 over their pixels, 1.3 % over 8 | frame 0.71 / 0.70; the animals' change 0.0085, 4.7 over their pixels, 18 % over 8, mean -0.02 / -0.03 / -0.08 |

These sit inside the lane's own rows: the fallback differs in single pixels on the seams between flat faces, WebGPU on
seams and outlines with no shift in the mean. The animals fill 0.2 % of either frame (three pronghorn from the air; a
badger close and elk on the ridge at eye level), so the figures over the frame say little and the figures over the
animals' own pixels are the ones to read. The lane's open point, the fallback's eye-level ground differing by about 0.5
levels once the camera is moved to an animal, did not show at my eye pose (0.000, max 1, without the animals): it is
not general, and stays untraced for the next lane. Capture: `scratch/webgpu-port/captures/module10_lamar_herd_dec_orchestrator.jpg`
(game | WebGPU | their difference).

The water in one pass, at my river pose of the module 9 check (Lamar, December, 40 m over (6700, -4700)), timed:
47 calls and 1,096,725 triangles on the game, on WebGPU and on the fallback (it was 54 on the page); `waterCheck` `same`
on both backends; the fallback's frame 0.000 (max 10), WebGPU's 0.028 with the water's change 0.008 over the frame and
0.07 over the water, as before the fix. Wall time: the game 6.26 ms, WebGPU 4.71 (span 4.58), the fallback 6.25, with
the machine's load at 8 to 9, so read them as an order, not as figures.

Not re-run by me: the animals' timing, the home tile's poses, the far herds on their own, `unchanged.sh`.

## Module 10, animals: the stock, taken first (2026-12-20)

Written before any of module 10's porting. Read from `client/src/animalModels.js` (2,281 lines), `animals.js` (the three
sites, `buildTiers`, `farMesh`), `hero.js`, `herdSilhouette.js`, `birdWing.js`, `raven.js`, `groundControl.js`, `snake.js`,
`hood.js`, `legs.js`, `gait.js`, `idle.js`, `bodyModels.js`, `herdField.js`, `closeLife.js`, and a probe of the running
client at Lamar (not kept): in December from the air over the winter bison and elk range (2538, -7700, 40 m up).

**Who draws an animal.** `Animals` (animals.js) makes one `InstancedMesh` per species slot on the procedural model
(`sp.build()`), and for every species with a drawn model (`DRAWN`, and each tile's fauna stand-ins) `buildTiers`: an
`InstancedMesh` per tier (lod0-lod2; a hybrid flier's air tier), each on `animalMaterial(atmosphere, model, { map })` with
`animalDepthMaterial(model)` as its `customDepthMaterial` and, for the deer-like, a planar shadow mesh sharing its
instance matrix; `heroPool` swaps the hero tier's lod0 and lod1 in when they load (hero.js); `farMesh` makes a species'
"far herds" mesh (a clone of its coarsest tier on its own `animalMaterial`). The procedural mesh's material is set
invisible while the drawn one is on. The player's own body is the same material on a mesh of its own
(`groundControl.js`, `flierControl.js`, `woodpeckerControl.js`, `squirrelControl.js`, `raven.js`, `snake.js`), with the
head uniform (`PLAYER_HEAD`), the snake's path (`SN_PATH`) or, for a hero species, `heroPlayer`'s fur shells. Per frame
on the CPU: `Animals.update` writes each drawn mesh's `count`, instance matrices and its per-instance `aAnim`,
`aAnim2`, `aClip`, `aBend`; the leg engine (`gait.js` `writeRow` through `legs.js` `LegsPool`, with `idle.js`'s layer)
writes the live pose rows into the species' bone texture (`model.live`, rows after the clips' frames) for the instances
within the near tier's range. `herdField.js`, `hood.js`, `gait.js`, `idle.js` and `bodyModels.js` reach no shader of
their own: they feed these attributes and rows, or a model's constants.

**The materials.** All in `animalModels.js`, keyed per model by `programKey` (the species' amplitudes and poses, its rig,
its skin's table, its decay box, its wing are compiled-in constants):

| Material | Base | What the chain adds | Used by |
|---|---|---|---|
| `animalMaterial` | `MeshLambertMaterial`, vertex colours, flat shaded (or `map`, smooth, for a textured or hero tier) + `patchLambert` (cloud and cascaded shadow on the sun term, the aerial perspective) | the body (one of five, below) at `begin_vertex`, the decay (`DECAY_BODY`, `DECAY_FRAG`), the variant's second colours, the antlers' velvet, the reptile's patches (`REPTILE_COLOR`), the underwing light for fliers (`UNDERWING_VERT`, an `RE_Direct` of its own), `PLAYER_HEAD`; the hero tier's tangent, grade, coat light, AO and fur shells (`HERO_*`); `selfLit` on the playable species (animals.js) | every drawn animal, every tier, the far herds, the player's body |
| `animalDepthMaterial` | `ShaderMaterial` | the same body, `gl_Position` only, `colorWrite` false, double-sided | each mesh's `customDepthMaterial`: cascade 0 (`addCaster(mesh, { cascades: [0] })`) |
| `planarShadowMaterial` | `ShaderMaterial`, transparent, `LessDepth`, polygon offset | the body squashed along the sun onto the plane through the feet, faded inside cascade 0 (`csm0`) | the deer-like species (`planar`): a second mesh sharing the instance matrix |
| `animalSilhouetteMaterial` | `ShaderMaterial`, additive, `GreaterDepth`, polygon offset | the body, a flat soul colour fading with distance | `herdSilhouette.js` (a herd member hidden behind foliage; stencil-marked so it skips its own herd) and `sight.js` |

The five bodies (`animBody`): `ANIM_BODY`, the part rig (`aPart`, `aPivot`, `aAnim`; with a rig template
`ANIM_RIG`, `aAnim2` and the `rig_*` constants, the chest and tail-tip chain, a ground raven's flicks, the eat), weighted
blends (`ANIM_WEIGHTED`, `aPartW`) and the wings (`birdWing.js` `WING_BODY`: three cards hinged per wing); `REPTILE_BODY`
(the lizard's undulation, bask and push-up); `SNAKE_BODY` (`SNAKE_DECL`: a 40-node centreline in the shader, a coil, a
hood, the player's path); `SKIN_BODY` (`SKIN_DECL`: four joints' matrices fetched from the bone texture at two frames of a
clip, a second clip blended, a live row (`SKIN_LIVE`), the antlers, the legs' stepping turn, the head's lead and the
player's look, the spine's bend). 572 GLSL lines in `animalModels.js`, 65 in `birdWing.js`.

**What is drawn at Lamar** (the probe's pose; meshes drawn, instances):

| Path | Meshes | Instances | Species there |
|---|---|---|---|
| skin, vertex coloured (lod1, lod2, far herds) | 11 | 578 | bison 86 + far-herd elk 182 and bighorn 145, elk 60, pronghorn 81, deer 12, buck 4, bull elk 4, coyote 4 |
| hero tier (skin with `map`, normal and AO maps) | 1 | 61 | bison lod1 |
| part rig, weighted, with wings (`rig`) | 20 | 268 | the modelled birds (goldeneye 67, blackbirds 38, cowbird 40, mallard 40, magpie 19...), the ground squirrels and marmots |
| procedural part bodies | 6 | 271 | the voles (112, 115), jumping mouse, muskrat; the crow's and raven's air tiers |
| planar shadows | 9 | 310 | the deer-like skin meshes |
| other | 1 | 27 | the ground squirrels' burrows (`patchLambert` alone) |

The garter snake (snake body) and the salamander were drawn elsewhere on the tile; reptiles are few.

**Attributes** (WebGPU: 8 vertex buffers a pipeline, each non-interleaved attribute one; 16 inter-stage values):

| Path | Per vertex (bound by the WebGL client) | Per instance | Buffers if bound as three binds them |
|---|---|---|---|
| procedural part | position, normal, color, `aPart`, `aPivot` | `aAnim`, the matrix | 7 |
| part rig, weighted | + `aPartW` (+ `aColorB` for a variant) | + `aAnim2` | 9-10 |
| skin, vertex coloured | position, color, `skinIndex`, `skinWeight`, normal (+ `aAntler`, `aTine` for antlers; `aPart`, `aPartW`, `aPivot` present, unread) | `aAnim`, `aClip`, `aBend` (+ `aAnim2` with antlers), the matrix | 9 (the buck 13) |
| hero | position, normal, tangent, uv, uv1, `skinIndex`, `skinWeight` | as the skin | 12 |

So every drawn path but the procedural one is over 8: the port interleaves each mesh's per-vertex attributes into one
buffer and its per-instance attributes into another, beside the matrix columns (`gpu/vegetation.js` `instanceColumns`),
three buffers in all. **Uniforms**: the atmosphere's and the cascades' (shared, `su`), the sky's two lights (as the trees'
Lambert), `SELF_LIT` and `underwingLight` (module-level `{ value }`s), the player's `uHeadYaw`, `uSnPath`, the hero's grade,
rim and shells; the rest are compiled-in constants. **Textures**: the WebGL client's skinned animal program is at the 16 units
(`SKIN_DECL`'s comment: the live rows share the clips' texture because no second sampler fits; not listed unit by unit
here). On WebGPU the skin path's node material binds the bone texture
(`textureLoad`, no sampler), the cloud shadow map and the three cascades with one comparison sampler (counted in part 1).

**How a frame is held.** The game's loop skips its whole frame while held (`gpu.hold`), so `Animals.update` and the leg
engine stop with their last writes in place. Chosen: the page builds the client's own `Animals` on the tile (its models,
tiers, materials and attributes, by its own loaders; the AI never runs: no `update`), waits for every drawn model to load,
and the harness sets it to the dumped state: per drawn mesh, by name, its count, visibility and instance arrays (matrix,
`aAnim`, `aAnim2`, `aClip`, `aBend`), each far-herds mesh made by the client's own `farMesh` first, and each skinned
model's live rows; checksums of every drawn mesh's arrays on both sides (`gpu/animalSums.js`, imported by both), and of the
live rows. Rejected: building the page's instances from its own AI from a seed (the AI depends on time, the observer and
the network), and feeding the page bare geometry (the client's models, tiers and constants are what is under test). The
harness's headless Chrome has one tab, but the viewer's animals channel can still make the game page a mirror of a
stale connection's host (seen this session: `__we.anet.members` 2, `mirror` true, no animals); `prep` leaves the channel
(`__we.anet.leave()`, which makes the page the host) and lets the AI run before holding.

**The order of parts.** (1) The skin path, vertex coloured (the herds: 578 of 1,186 drawn instances at the pose, and the
modelled mammals at home), with the decay and `selfLit`; no casters. (2) Its casters (`animalDepthMaterial` through
`Shadows`' `nodeMaterials` seam) and the planar shadows. (3) The part rig with the wings, and the procedural part bodies
(the birds and the small mammals: 539 instances). (4) The hero tier (maps, coat light, AO; the player's fur shells). (5)
The reptile and the snake (with the hood and the player's path). (6) The silhouettes (`herdSilhouette.js`, the stencil),
the underwing light where not already in (3), and the burrows. Part switches: `?animals=1`, `&askin=0`, `&acast=0`, later
parts their own.

## Module 9: time (2026-12-20)

Main-pass wall, ms (16 frames a round, the median of 9 rounds, the tab in front; the held scene with the terrain, sky,
shadows and all of the water, against the same without it; trees, grass, shrubs and rocks out of both), two runs per
pose, water before none in each; WebGPU's `span` (the timestamps' first begin to last end over 8 frames, / 8) beside
its wall. Load is the 1-minute average at each run's start; other lanes kept the machine at 5-8 throughout, and no unit
tests ran. `bench` is left out: it is not a frame time (`scratch/webgpu-port/README.md`).

| Pose | Game: water / none | WebGPU wall: water / none | WebGPU span: water / none | Load |
|---|---|---|---|---|
| `lamar_wair` (the river's white water; game 18 / 12 calls) | 3.92, 3.87 / 3.41, 3.58 | 3.31, 3.31 / 3.08, 3.08 | 3.24, 3.24 / 3.01, 3.01 | 5.6-6.5 |
| `home_weye` (the pond and creek; 35 / 30) | 6.46, 7.53 / 6.46, 6.40 | 5.70, 6.93 / 5.38, 5.39 | 5.64, 6.62 / 5.30, 5.32 | 6.8-7.5; 11.2 at run 2's none |
| `lamar_feye` (the fall; 15 / 10) | 8.43, 8.47 / 7.81, 7.83 | 7.79, 7.76 / 7.71, 7.64 | 7.72, 7.70 / 7.63, 7.56 | 6.2-8.1 |

WebGPU is ahead of the game with the water at every pose (0.6-0.7 ms), and the water costs it less (0.1-0.3 ms against
0.3-0.6; run 2 at `home_weye` moved both renderers by a millisecond with the water on, a different held state from run
1's, the second load). The renderers' own counters differ on the water (WebGPU 6 calls more than the game at
`lamar_wair` for its 6 water meshes, the game's counter 6 in all), reported as read.

**`__wg.bench`, traced.** Its timestamps add each render pass's own (end - begin) over K frames sent back to back. At
`lamar_feye` without the water, `span({ k })` gave sum / K = 11.2, 11.3, 18.7, 30.8 ms for K = 1, 2, 4, 8 while span /
K held at 7.6 (K >= 2) and the wall read 7.65: a pass's begin is stamped when the GPU takes it up, while the passes
ahead of it still run, so the intervals overlap and the sum counts the queue. A lone frame on an idle GPU reads 11.2 by
both (its wall 8.7): the wake from idle falls inside the pass. `span` (K >= 2) and `wall` are the frame; `bench` is
documented as not one (README, and its comment in `gpu/main.js`), not changed.

**The WebGL client unchanged.** No module outside `client/src/gpu/` changed in module 9. `unchanged.sh` with the water
in the held frame (`PREP='{shadows:true,water:true}'`, `BASE=4898767`): `lamar_wair` and `home_weye` 0 levels, max 0.

### The orchestrator's check of module 9 (2026-12-20, at the merge)

The staged merge changes nothing in `client/src` outside `client/src/gpu/` (the diff's file list read). Four modules pass
the ES-module syntax check; the 506 unit tests pass on the staged merge. Then `water.sh` (all parts) run headless against
main's server (8781) at three air poses of my own, none the lane's, found from the tiles' water rasters. At each the
page's `waterCheck` reads the season the same and `records`, `live`, `uniforms` and `visible` all `same`, on both backends.

| Pose | Water's pixels | Fallback | WebGPU |
|---|---|---|---|
| Lamar, December, 40 m up (6700, -4700, yaw 0.5): the river, two side streams, the glint | 11.5 % | frame 0.000 (max 1); the water's change 0.000 (max 1) | frame 0.029, 0.025 without the water; the water's change 0.008 over the frame, 0.07 over its pixels, 0.12 % over 8, signed within 0.001 |
| Lamar, 15 July, 8 m up (4300, -6300, yaw 2.0): open water to the horizon | 24.3 % | frame 0.000 (max 7, in a few pixels that differ without the water too); the water's change 0.000 (max 1) | frame 0.053, 0.043 without; the water's change 0.022 over the frame, 0.088 over its pixels, 0.05 % over 8, signed within 0.003 |
| Home, 15 July, 30 m up (2500, -6700, yaw 1.0): a perennial stream and its bed | 4.6 % | frame 0.000 (max 3); the water's change 0.0001, 0.003 over its pixels | frame 0.076, 0.073 without; the water's change 0.0035 over the frame, 0.071 over its pixels, 0.06 % over 8, signed +0.02 |

These agree with the lane's air rows. `captures/module9_lamar_river_dec_orchestrator.jpg` (game | WebGPU | fallback;
the teal light is the spirit's view).

Timed once at the Lamar river pose (main-pass wall, four frames; load 4.8-4.9, the tests finished, no other browser
drawing): the game 5.74 ms (5.63-7.74), WebGPU 4.63 (4.61-4.69; span 4.55), the fallback 6.20. WebGPU 1.1 ms ahead.

**Open, for the next lane:** the counters differ with the water on. At that pose the game reports 47 calls and 1.10 M
triangles and the page 54 calls and 1.41 M on both backends (with the rocks alone the two were equal, 54 and 1.30 M at my
rock pose). The frames are equal to max 1, so whatever the page draws more of is hidden or off screen (the lane saw 6
more calls and left it). To find: which water meshes the page submits that the game culls or skips, and whether the page
should cull them as the game does.

**Closed by the animals lane (2026-12-20): the page drew each water mesh twice.** Nothing is culled or skipped on either
side. A hook on the game's `renderBufferDirect` at that pose lists 47 draws: 40 terrain chunks and the fine mesh, then the
seven water meshes once each (beds 172,222 triangles, the three stream classes 20,792 + 71,522 + 46,096, the ponds 304 and
99, the falls 228: 311,263 in all). three's `ShaderMaterial` is `forceSinglePass` by default, so the game draws a
transparent double-sided water material in one pass, both faces at once; a `NodeMaterial` is not, so the page drew each
twice (back faces, then front): seven calls and 0.31 M triangles more, the second pass of a flat ribbon drawing what the
first left out, hence frames equal to max 1. The stock's sentence that both renderers draw it in two passes was wrong for
the game. `gpu/water.js` `base` now sets `forceSinglePass`, as the client's materials have it: the page reports 47 calls and
1,096,725 triangles on both backends at that pose, the game's numbers exactly; `water.sh` there reads the records, uniforms
and visibility `same`, the fallback's frame 0.000 (max 1) and the water's change 0.000, WebGPU's frame 0.029 (the water's
change 0.07 over its pixels, as at the merge).

Not re-run by me: every eye-level pose (the lane's 0.003-0.005 on the fallback there), the falls at a pose of their own
(they are in the records at my poses, not in view), the white water against rocks, and `unchanged.sh`.

## Module 9, part 3: the falls (2026-12-20)

**What was ported.** `waterfall.js`'s one mesh of falls (the curtain, the run-out's foam, the mist sprites and the boil,
`aFall.w` the kind) on `fallNodeMaterial` (`gpu/water.js`): its VERT written out (a class dry this season sent off
screen as the GLSL's early return does, the boil's rim pushed out by the season's flow, the mist billboards turned to
the camera from the view matrix's rows and swaying, a curtain held at least about 1.3 px wide and thinner in alpha
instead, the depth pull) and its FRAG (each kind's alpha and colour, the cloud and cascaded shadow, the scattering
light, `discard` under 0.004, the atmosphere and `clientOutput`). Its `fHash`/`fNoise` are NOISE_GLSL's expressions under
other names, so `wNoise` is used; `foamField` and `foamCut` are the streams'. Its uniforms are the material's own
(`classWet`, `flow`, `pull0`, `pullK`) and the water's shared `uTime` and `foamTune`. `&falls=0` leaves the falls out.
Home has none; Lamar four (three intermittent, one perennial: 15.3 m at 3348.2, n 1535.9). Nothing in the WebGL client
changed.

### Checks

Two poses at the perennial fall, from downstream looking up its run: `lamar_fair` (3406.1, -1585.2, 15 m up) and
`lamar_feye` (3375.6, -1559.3, the coyote's eye; `captures/module9_falls_lamar_eye_dec_game_webgpu.jpg`, the game
left). `PART=all water.sh` (everything of the water in both). `waterCheck`: records, live, uniforms, visibility `same`
on both dates, `waterfalls` drawn.

| Pose | Falls' pixels (Dec; Jul) | Fallback, Dec: frame; falls' change | Fallback, Jul | WebGPU, Dec: falls' change, over 8 | WebGPU, Jul |
|---|---|---|---|---|---|
| `lamar_fair` | 0.9 %; 0.3 % | 0.000 (max 33); 0.011 | 0.000 (max 7); 0.022 | 0.130, 0.45 % | 0.124, 0.34 % |
| `lamar_feye` | 2.7 %; 2.5 % | 0.001 (max 37); 0.030 | 0.001 (max 7); 0.043 | 0.086, 0.21 % | 0.067, 0.06 % |

The fallback's few larger pixels in December (0.01 % of the falls' pixels over 8) lie on the curtain's and the boil's
lace, where `smoothstep` cuts of the noise turn a last-bit difference into a pixel of foam or none (part 1's class); the
frames without the water read the game's (max 1). WebGPU adds its derivatives (`fine` from `fwidth`).

## Module 9, part 2: streams and rivers, with their white water (2026-12-20)

**What was ported.** The three classes' water ribbons (`streams.ephemeral`, `.intermittent`, `.perennial`) on
`waterNodeMaterial` with `pond` false (the flow coordinates, the channel profile's depth and riffles, the white water
walk's foam and roughness, the emergent rocks' wakes in a loop over this cell and four upstream, the standing waves of a
rapid, the bank's reflection, the foam lit as a scattering surface, the cliff fade), and the dry beds (`beds`) on
`bedNodeMaterial`, both with the vertex's `DRAPE` where the client compiles it. Written in part 1 with the ponds; this
part draws them (`&streams=0` leaves them out) and checks them. Nothing in the WebGL client changed.

**Found on the way: the drape flag.** The client marks a draped material with `defines = { DRAPE: '' }`; the port read
`!!defines.DRAPE`, which is false for an empty string, so the page's ribbons kept their 1 m heights where the game eases
them to the 10 m mesh outside the fine square. Lamar's ribbons are draped too (the stock said not; corrected there). From
the air at Lamar the river ran a few pixels off the game's and lost the depth test to the 10 m ground over much of its
length (the water's change 5.3 levels over its pixels, 14 over the stream's, the foam missing). Traced by turning the
depth test off on every water material in both (the river then drawn whole in both, displaced), then reading the page's
vertex program (no `aCoarseY`). Now read as `'DRAPE' in defines`. Ruled out first: the channel profile (off in both, the
difference stayed) and the depth pull (larger in both, it shrank but stayed).

### Checks

**Records**: `waterCheck` at every pose on both dates: records, live, uniforms, visibility `same`; drawn: December the
ponds, the seasonal ponds, all three stream classes and the beds; July the ponds, the pans, the perennial streams and
the beds (the game's season, summer, runs only the perennial class).

**Pictures** (`PART=streams water.sh` at five poses, the ponds in both as well; `lamar_reye`: 2235, -6485, the coyote's
eye on the Lamar River's bank among its emergent rocks, foam and wakes in view; the stream's change is the frame without
the streams and beds against the frame):

| Pose | Water's pixels (Dec; Jul) | Fallback, Dec: frame; water's change | Fallback, Jul | WebGPU, Dec: water's change, over 8, signed | WebGPU, Jul |
|---|---|---|---|---|---|
| `home_wair` | 4.9 %; 4.9 % | 0.000 (max 1); 0.000 | 0.000 (max 1); 0.000 | 0.031, 0.11 %, +0.02 | 0.023, 0.03 %, +0.01 |
| `home_weye` | 12.8 %; 16.8 % | 0.003 (max 5); 0.023 | 0.005 (max 5); 0.027 | 0.169, 0.07 %, +0.005 | 0.238, 0.06 %, 0.00 |
| `lamar_wair` | 1.7 %; 1.6 % | 0.000 (max 3); 0.001 | 0.000 (max 2); 0.001 | 0.237, 0.92 %, -0.01 | 0.053, 0.04 %, +0.004 |
| `lamar_weye` | 9.5 %; 6.9 % | 0.003 (max 4); 0.033 | 0.003 (max 3); 0.039 | 0.214, 0.14 %, +0.02 | 0.186, 0.18 %, +0.01 |
| `lamar_reye` | 4.6 %; 4.7 % | 0.000 (max 10); 0.000 | 0.000 (max 5); 0.000 | 0.295, 0.72 %, -0.06 | 0.289, 0.61 %, -0.07 |

The streams' own change (their pixels: 0.2-1.6 % of the frame where they are in view) on the fallback: 0.000-0.022 levels
(December), 0.000-0.016 (July), none over 8. The frames without the water read the game's (max 1-2) everywhere. The
fallback's eye-level levels are part 1's (the ripple normal's last bit through the glint).

**WebGPU** over the white water at Lamar from the air: 0.24 levels over the water's pixels, 0.9 % over 8 in December
(the river's foam lace is the part most made of thresholds: `foamCut`'s smoothstep over a 0.1 band of the noise, so the
noise's last bit and the derivatives' `coarse` fade move single pixels of lace), 0.05 in July with less foam.

## Module 9, part 1: still water (2026-12-20)

**What was ported.** `?water=1` builds the client's own `Water` into the drawn scene (the rocks, when on, use the same
one), sums its records before anything draws it (`gpu/waterSums.js`), waits for its channel profile, and swaps node
materials onto its meshes (`gpu/water.js` `portWater`): this part the ponds (`ponds`, `pondsSeasonal`: WATER_FRAG's pond
branch) and the intermittent ponds' dry pans (`pondBeds`: BED_FRAG). `waterNodeMaterial` and `bedNodeMaterial` are the
GLSL written out (VERT's depth pull; the value noise, the two-phase ripples and their finite-difference normal, the Fresnel
sky reflection, the bank colour, the cloud and cascaded shadow, the body over its bed, the glint, the shore fade; the bed's
sand and gravel, the grid's bed material, the class's wetness, Lambert with the cascaded shadow where lit), a
`NodeMaterial` with a `fragmentNode` ending in `clientOutput`, transparent, no depth write, double-sided (drawn in one pass, both faces, as the
game draws it: `forceSinglePass`, set 2026-12-20; before that the page drew it twice, back faces then front). `pond` is a constant of the material (the GLSL's ternaries on it pick a branch);
every other value is the material's own uniform through `su`, the textures through `st`. The page runs `water.update` each
frame (time, the fine square, the season). The streams' code is in the same function and not yet drawn (part 2); a part
not ported or switched off (`&ponds=0`, `&streams=0`, `&falls=0`) leaves the group. Nothing in the WebGL client changed.

**Found on the way: TSL's `mat2` takes its entries by rows.** `mat2(0.8, 0.6, -0.6, 0.8)` in TSL emits
`mat2(0.8, -0.6, 0.6, 0.8)`: the GLSL's rotation of the ripples' fine octave came out transposed. From the air the fine
octave fades out (the frames matched exactly) and at eye level the ripples were a different pattern (7.5-8 levels over the
water on both backends); found by reading the page's generated GLSL (`renderer._pipelines.programs.fragment`). Written
now as the GLSL's columns read by rows, with a comment.

**The harness.** `state.js` `prep({ water: true })` or `{ water: { ponds, streams, falls } }` (a part `false` hidden in the
game's held frame and on the page); the dump carries the water's uniforms (its base, each material's, the falls'), its
season, each mesh's visibility, and its records: the game's water releases most arrays after upload, so `dump` builds a
second `Water` from the tile in the game page and sums it before anything draws it, and checks the live water's kept
arrays (the streams') against it (`live`). The page's `applyState` runs `water.update` once at its look, puts in the
dumped time and fine square, then every dumped value, and reports `waterCheck` (season, records, live, uniforms that
differed before, visibility, the meshes drawn). Time is held: the game's loop skips `Water.update` while held, and the
page draws at the dumped `uTime`. `P.noWater()` / `__wg.noWater()`, `P.noWaterPart(part)` / `__wg.noWaterPart(part)`.
`water.sh [pose...]` (`PART=ponds|streams|all`; `ROCKS=1` the rocks in both) at four poses: `home_wair` (5800, -6090,
80 m up, looking north-west over the 3.9 ha pond to the creek), `home_weye` (its south-east shore, the coyote's eye, the
same bearing), `lamar_wair` (2650, -6540, 60 m up, west over the small pond to the Lamar River's white water),
`lamar_weye` (the pond's east shore, west).

### Checks

**Records**: at every pose on both dates `waterCheck` reads records `same` (every attribute and index of all eight meshes,
summed before upload on both sides), live `same`, uniforms `same`, visibility `same`, the season the game's (winter in
December, summer on 15 July at both tiles); drawn: `ponds` and `pondsSeasonal` in December, `ponds` and `pondBeds` in July.

**Pictures** (`PART=ponds water.sh`: the game and the page each with only the ponds and pans; `treedelta.py` on the
water's change, mean levels over its pixels, the share over 8, the signed mean):

| Pose | Water's pixels (Dec; Jul) | Fallback, Dec | Fallback, Jul | WebGPU, Dec | WebGPU, Jul |
|---|---|---|---|---|---|
| `home_wair` | 4.7 %; 4.7 % | frame 0.000 (max 1); 0.000 | 0.000 (max 1); 0.000 | 0.024, 0.11 % over 8, +0.02 | 0.021, 0.03 %, +0.01 |
| `home_weye` | 11.5 %; 11.5 % | frame 0.003 (max 4); 0.024, 0 % | 0.005 (max 5); 0.046, 0 % | 0.163, 0.01 %, +0.003 | 0.243, 0.02 %, +0.01 |
| `lamar_wair` | 1.1 %; 1.1 % | 0.000 (max 1); 0.001 | 0.000 (max 1); 0.001 | 0.015, 0 %, +0.005 | 0.006, 0 %, +0.002 |
| `lamar_weye` | 9.5 %; 6.9 % | 0.003 (max 2); 0.028, 0 % | 0.001 (max 3); 0.017, 0 % | 0.209, 0.12 %, +0.02 | 0.179, 0.17 %, +0.01 |

The frames without the water are the game's to the level on the fallback (max 1) at every pose.

**The fallback's last level at eye level, traced.** From the air the water is exact. At eye level 1-4 levels on scattered
pixels over the ponds, densest along the glint's streaks (`captures/module9_ponds_home_eye_dec_webgpu_side.jpg` shows
WebGPU's at the same pose). With `rippleAmp` 0 in the game and so on the page (the dump carries it; `OVRJS`) the frames are
equal (max 1): the difference is in the ripple normal. With the fine octave off on both sides (the game's shader patched
in place by `OVRJS`, the page's by a diagnostic since dropped) it stays (0.005, max 3): not the large-argument `sin` hash
(which would scatter whole pattern cells, as grass's did), but last-bit rounding in the finite-difference normal, which
the glint (Blinn-Phong to the 900th power) lifts to a level. The same class as the rocks' edges: the same expression
compiled from two forms rounds apart in the last bit. Left as it is.

**WebGPU** is that and its own derivatives (the ripples' `fwidth`-faded octaves, the glint's lobe): 0.16-0.24 levels over
the water at eye level, a signed mean within 0.02.

## Module 9, water: the stock, taken first (2026-12-20)

Written before any of module 9's porting. Read from `client/src/water.js` (919 lines), `client/src/waterfall.js` (363),
the parts of `atmosphere.js` (`ATMOSPHERE_GLSL`: `atmoInscatter`, `cloudOnly`, `csmShadow`, `atmosphereApply`) and
`gpuRelease.js` they use, three r186.1's two renderers (`three.module.js` `renderObject`, `three.webgpu.js`
`Renderer.renderObject`, `reversePainterSortStable`, `NodeMaterial.setup`), and the running WebGL client (a probe
of `__we.water`, not kept) on both tiles.

**What it is and who builds it.** `new Water(tile, scene)` and its `build()` generator (main.js runs it sliced): ponds
(`buildPonds`: flat polygons at the water system's level, an inset skirt fading to the shore), then streams
(`buildStreams`: every reach resampled every 10 m, a dry-bed ribbon draped on the ground and a water ribbon at the
reach's level, both merged into one geometry per class; the white water walk `walkFoam` bakes each section's foam,
roughness and the emergent rocks' stretches into vertex attributes and lists the rocks for `rocks.js`), then the falls
(`Waterfalls.build` over the runs the streams handed over). All of it is CPU code over the tile, static per world; the
port keeps it whole and draws its meshes.

| Mesh (`water.group`) | Material | Geometry | renderOrder | Home (`utm10n_680_4280`) | Lamar (`utm12n_557_4964`) |
|---|---|---|---|---|---|
| `ponds` (permanent) | `pondMaterial` (WATER_FRAG, `pond` 1, ripple 0.07, opacity 0.93) | 7 attributes, released after upload | 3 | 400 tris | 304 |
| `pondsSeasonal` (intermittent) | `pondMaterial` | the same | 3 | 71 | 99 |
| `pondBeds` (the intermittent ponds' dry pans) | `pondBedMaterial` (BED_FRAG, `classWet` 0, opacity 0.8) | the same, released | 1 | 71 | 99 |
| `streams.ephemeral`, `.intermittent`, `.perennial` | `waterMaterial` (WATER_FRAG, `pond` 0, ripple 0.22, opacity 0.88) | 8 attributes with `aCoarseY` at a lidar tile, 7 without; kept (the squirrel reads them) | 2 | 56,656 / 19,102 / 10,222 | 46,096 / 20,792 / 71,522 |
| `beds` (every reach's dry bed) | `bedMaterial` (BED_FRAG, `classWet` by season, opacity 1) | the same layout, released | 1 | 99,338 | 172,222 |
| `waterfalls` | `Waterfalls.material` (its own VERT and FRAG) | 5 attributes, released | 4 | none (no fall on the tile) | 4 falls, 228 tris |

Every material is a `ShaderMaterial`: transparent, `depthWrite: false`, `DoubleSide`, three's normal blending. Home is a
lidar tile, so its ribbons compile with `DRAPE` (the vertex height eased between the 1 m ground and the 10 m mesh across
the fine square's band); so do Lamar's (the stock first said they do not; corrected in part 2). Home's walk found 362 white-water vertices on its perennial reaches (336 at
rocks) and 898 emergent rocks; Lamar's 13,235 (10,388 at rocks) and 5,489 rocks, the Lamar River's cascades.

**The shaders.** One vertex shader for the ribbons and ponds (`VERT`: `DRAPE`, the depth pull toward the camera along the
view ray, `depthPull + d * depthPullK`, which lets a ribbon beat the terrain triangles it lies on without moving on screen);
two fragment shaders. `WATER_FRAG`: the ripple normal (two octaves of value noise in flow coordinates, advected in two
phases a half cycle apart, finite differences at 0.12 m), the profile's depth and riffle index (`profileTex`), the white
water (the walk's foam per vertex, patchy by the riffle index; the emergent rocks' wakes in a five-cell loop: pillow, tail,
vee, the ripples bent round each rock; the standing waves of a rapid), the Fresnel sky reflection (`atmoInscatter`,
`skyZenith`, a bank colour below a channel's horizon), the cloud and cascaded shadow (`cloudOnly`, `csmShadow` per
fragment, one call), the body and its bed through shallow water, the sun glint, the shore fade, the foam lace
(`FOAM_GLSL`: `foamField`, `foamCut`, `foamTune`), the cliff fade, `atmosphereApply`, three's tone mapping and sRGB.
`BED_FRAG`: sand and gravel noise, the bed material from the water system grid (`waterTex` G, nearest, at the cell's
centre), wet-dark where the class runs this season, Lambert with the cascaded shadow only where lit, the ragged edges.
The falls' shaders (`waterfall.js`): the four kinds (curtain, run-out, mist, boil) in one draw, a vertex shader that
clips a dry class, billboards the mist, widens the curtain to at least 1.3 px and pulls toward the camera; a fragment
shader with its own value noise (`fNoise`), `foamField` and `foamCut`, the cloud and cascaded shadow, and `discard` under
0.004 alpha. The noise (`wHash`: `fract(sin(dot(p, (127.1, 311.7))) * 43758.5453)`) is the same `sin` hash kind as
grass's, which rounded apart under the two compilers there ("Module 7, part 5"); `rHash` is integer and exact.

**Uniforms.** Shared `{ value }` objects, which the port reads by `su` / `st`: the atmosphere's (`sunDir`, `sunLight`,
`ambientSky`, `ambientGround`, `skyZenith`, the haze, the cloud map, the cascades); the water's own base
(`water.uniforms`: `uTime`, `depthPull`, `depthPullK`, `tileSize`, `fineRect`, `fineBand`, `foamTune`, which the falls
share); per material `rippleAmp`, `opacity`, `pond`, `classWet`, `hasWater`, `waterPx`, `profileTex`, `hasProfile`; the
falls' `classWet`, `flow`, `pull0`, `pullK`. **Textures**: `waterTex` (the water system grid, 2,000 px square, Nearest,
no mips; a 1 px DataTexture where the tile has none), `profileTex` (`channel_profile.png`, Linear, no mips, loaded after
the build: a 1 px stand-in until then). **No render target, no texture of the frame**: the water does not read the colour
or depth behind it. Its transparency is plain alpha blending over what the opaque pass drew (the shore fade is the pond's
skirt and the ribbon's flow coordinates, not a depth fade), so nothing like three's `viewportSharedTexture` or
`viewportDepthTexture` is needed (each would cost a copy of the frame's colour or depth mid-pass, about a full-screen
blit). **Per frame**: `Water.update(dt, look)` (`uTime` advances, mod 3600 s; `fineRect` and `fineBand` follow the
terrain's fine square; the season follows the look: which classes and ponds show, the beds' `classWet`, the falls'
`classWet` and `flow`). Nothing else changes after the build but `hasProfile` and `profileTex` when the profile arrives.

**What each needs on WebGPU.**

- One node material per GLSL material (four, and the falls'), a vertex node and a fragment node written out from the
  GLSL, the client's output transform at the end (`clientOutput`). `NodeMaterial` with `fragmentNode` (no lighting setup),
  transparent, `depthWrite` false, `DoubleSide`: both renderers draw a transparent double-sided material in two passes,
  back faces then front (`renderObject` in both builds), unless `forceSinglePass` is set, which every `ShaderMaterial` has
  (corrected 2026-12-20: the game draws its water in one pass, and so does the page now), and sort transparent draws by group, `renderOrder`, depth from the
  far end, id (`reversePainterSortStable`, the same function in both), so the game's order comes over as it is.
- Vertex buffers: 8 for a ribbon at a lidar tile, WebGPU's limit here (no instancing, so nothing more is bound); 7 for a
  pond, 5 for the falls.
- `waterTex` is Nearest: `st` starts the node on a filterable stand-in and swaps it in (the bed reads it at cell centres,
  so the sampler's filter cannot change a value). `profileTex` swaps in when it loads, the same way.
- `discard` in the falls (`Discard`), the rocks' wake loop with `continue` (`Loop`, `Continue`), `uint` arithmetic for
  `rHash` (as the rocks' `rkH`), `fwidth`, `pow`, `exp`, `reflect`: all generated as their GLSL (the function grid and
  module 8 showed it).
- The atmosphere's functions are in `gpu/atmosphere.js`; `atmoInscatter` with no `atmoTransmittance` before it in the
  invocation is `atmoSky(v) * atmoContrast(0.12, 0.0)`, which is `atmoSky(v)` times exactly 1. `csmShadow` is in
  `gpu/shadows.js`.

**What depends on other modules.** The terrain draws the water system's wet margins and the beds' stones under the water
(`terrain.js` `groundWater` and the near bed, ported in module 2: `waterMap`, `waterOn`); the water's depth test is against
the terrain, its fine square and the rocks. The atmosphere's uniforms and the cascaded shadows (module 3) light it; the
water casts no shadow and has no contact AO. The emergent rocks are `rocks.js`'s (module 8), placed from `water.js`'s
list; the page already builds the client's `Water` for them. The white water is woven into the stream shader (the
foam's coverage, the rocks' wakes bending the ripples, the rapids' standing waves changing the normal and the glint), so
it cannot be drawn apart from the streams; the falls are a mesh of their own and carry the rest of the white water.

**The order.** (1) Still water: the ponds and the intermittent ponds' dry pans (the WATER_FRAG pond branch and
BED_FRAG with no `DRAPE`), which builds the shared parts (the noise, the reflection, the body, the glint, the shading)
once. (2) Streams and rivers: the water ribbons and the dry beds, `DRAPE`, the profile, and the white water in the
channel (walk foam, riffles, the rocks' wakes, standing waves), since the stream shader carries it. (3) The falls
(`waterfall.js`), the white water that is a mesh of its own. Part switches on the page: `?water=1`, `&ponds=0`,
`&streams=0` (the ribbons and the beds), `&falls=0`. Records per mesh: its triangles, its visibility and checksums of
every attribute; the game releases most of its arrays after their upload, so `state.js` builds a second `Water` from the
tile in the game page, sums it before any upload and checks its streams' kept arrays against the drawn ones. Time is
held: the game's loop does not run `Water.update` while held, and the dump carries `uTime`, which the page sets.

## Module 8: the rocks on the page (2026-12-20)

**What was ported.** The client's own `Rocks` built on the page (`?rocks=1`; `&rkc=0` leaves their casters out), after
the client's own `Water` is built into a scene that is never drawn, since the rock plans place `water.js`'s emergent rocks
in the white water. Its plans, fills, seats, bands' registration and `{ value }` uniforms are the client's; `gpu/rocks.js`
swaps a node material onto every rock mesh (`portRocks(rocks).sync()`, each frame before the shadows): the GLSL the WebGL
client compiles for a rock, written out (three's Phong with one directional and one hemisphere light, Blinn-Phong as
three's `BRDF_BlinnPhong`; `patchLambert`'s cloud and cascaded shadow on the sun's diffuse and, as the rock's own regex
adds, its specular; the aerial perspective; the chain's band and collapse, normals by the inverse transpose of the sheared
instance matrix (cofactors over the determinant), the pebbles' sphere blend, the screen-space dither, the roughness bent
by screen derivatives, joints, cleavage leaves, slickensides, lichen, the far albedo, speckle, the pebbles' sky sheen),
then the client's output transform. The per-look values are constants of the material (the GLSL's uniforms are constants
per material too; as uniforms on the page the fallback's frame is the same to the pixel, tried and dropped). The
cleavage leaves are computed everywhere rather than only where `fadeF > 0` (a derivative inside a non-uniform branch is
not allowed in WGSL; where `fadeF` is 0 the term multiplies by exactly 1). The instance matrix comes in through
`gpu/vegetation.js` `instanceColumns` and the tint through an interleaved instanced buffer of the page's own over the
attribute's array (three's path for a plain attribute wraps the array in a buffer of its own that never sees the
client's `needsUpdate`); the tint and the pebbles' `aRound` are made static (r186.1 re-uploads a dynamic attribute on
every render). A mesh whose instance arrays `ensure` replaces gets a new material (three keys its pipeline on the mesh,
but does not see a replaced `instanceMatrix`). The pebbles bind six vertex attributes of their eight (`aFace` and `aJoint`
unread), so with the matrix and the tint they are at WebGPU's eight buffers.

The casters: `Shadows.addCaster` asks a new seam, `nodeMaterials?.caster?.(material, src)`, before taking the material
it is given; `gpu/rocks.js` `rockShadowMaterials` answers for the client's three rock caster materials with a depth node
material of the same band limits about the same `rockEye` object (a render-group uniform), back faces, no colour; a proxy
whose source's arrays were replaced gets a new one in `sync`.

**Changed in the WebGL client** (each inert: the game passes no `nodeMaterials`, and the exports change no value):

- `client/src/rocks.js`: `export const NEAR_SET = 310, NEAR_MOVE = 30, FAR_SET = 1700, FAR_MOVE = 150;` and
  `export const PEB_LOOK = { ... };` (the `export` keyword added to two existing lines).
- `client/src/shadows.js`: `this.nodeMaterials = nodeMaterials;` in the constructor (stored, read only by `addCaster`),
  and in `addCaster`: `const m = simple ? this.simpleDepth : this.nodeMaterials?.caster?.(material, src) || material ||
  src.customDepthMaterial || this.simpleDepth;` (the seam before the existing chain), with the comment above the
  constructor naming it.

**The harness.** `state.js` `prep({ rocks: true, rockCasters: true })`, `noRocks`, `noRockCasters`, the rocks' dump and
`apply` (for `unchanged.sh`); the page's `applyState` fills its own `Rocks` about the client's dumped near and far centres
(the two fills of `update`, by the exported radii), re-seats them and sums every drawn mesh against the client's
(`client/src/gpu/rockSums.js`, imported by both). `rocks.sh` runs it all at six poses.

### Checks

**Records**: at every pose and both dates the page's drawn rock meshes and instances equal the client's to the bit
(count and checksums of every mesh's instance matrices, tints and round flags), the casters' eye the same, the client's
own drawn counts the same; the page's caster proxies per group listed:

| Pose | Meshes | Instances (Dec; Jul) | Casters (far, bould proxies) |
|---|---|---|---|
| `home_rair` (8934, -976; 30 m up; slate) | 59 | 9,462; 9,462 | 21, 14 |
| `home_reye` (the same at the coyote's eye) | 59 | 10,393; 10,401 | 21, 14 |
| `home_geye` (5210, -6095; granite, the eye against a mass) | 74 | 6,033; 5,816 | 21, 14 |
| `home_seye` (526, -9790; serpentinite) | 37 | 10,389; 10,349 | 24, 14 |
| `lamar_rair` (4910, -2177; 40 m up; volcanic) | 31 | 9,818; 9,818 | 10, 12 |
| `lamar_reye` | 31 | 10,629; 10,149 | 10, 12 |

(The eye-level fills differ by date on both sides alike; not traced, as both sides agree.)

**Pictures** (`rocks.sh`, `treedelta.py` on the rocks' change: game with and without the rocks against the page with and
without; mean levels over the frame, mean over the pixels the rocks touch, share of those over 8 levels; the casters'
change the same way):

| Pose | Rocks' pixels (Dec; Jul) | Fallback, Dec | Fallback, Jul | WebGPU, Dec | WebGPU, Jul |
|---|---|---|---|---|---|
| `home_rair` | 0.5 %; 0.6 % | 0.0002; 0.03, 0.08 % | 0.0002; 0.03, 0.05 % | 0.008; 1.46, 5.3 % | 0.009; 1.47, 5.0 % |
| `home_reye` | 2.3 %; 2.4 % | 0.017; 0.74, 2.4 % | 0.030; 1.22, 3.1 % | 0.035; 1.50, 4.5 % | 0.073; 2.96, 8.7 % |
| `home_geye` | 80 %; 85 % | 1.53; 1.92, 3.6 % | 3.52; 4.16, 15.5 % | 1.63; 2.03, 4.2 % | 3.96; 4.67, 17.5 % |
| `home_seye` | 2.4 %; 2.3 % | 0.003; 0.13, 0.1 % | 0.007; 0.30, 0.3 % | 0.025; 1.06, 2.8 % | 0.040; 1.75, 5.7 % |
| `lamar_rair` | 6.7 %; 6.6 % | 0.003; 0.05, 0.05 % | 0.002; 0.03, 0.02 % | 0.048; 0.72, 2.8 % | 0.024; 0.36, 0.9 % |
| `lamar_reye` | 13.1 %; 13.3 % | 0.015; 0.12, 0.07 % | 0.030; 0.23, 0.06 % | 0.061; 0.47, 1.1 % | 0.186; 1.39, 3.7 % |

The casters' change on the fallback: 0.0000-0.0001 levels over the frame at every pose and date but `home_geye` (0.16
Dec, 0.20 Jul, where the shadows fall on the rocks of the class below); on WebGPU 0.0000-0.0025 (`home_geye` 0.16, 0.28).
At home in December the masses' shadows barely show (the game's own casters' change is 0.000-0.001 levels: the sun is low
and the cloud shadow covers most of it); Lamar in July has the most (0.055 levels, matched).

**The fallback is the game's but for one class, at the patterns' hard edges, growing as the eye comes close**
(`captures/module8_home_reye_dec_fallback_zoom.png`, `module8_home_geye_jul_fallback_zoom.png`: game | fallback | the
difference x 6-8). From the air the rocks' change is 0.0002-0.003 levels. At eye level the differences are single pixels
along the edges of lichen patches, cleavage-leaf lines, joint cracks and speckle grains, and nowhere inside a patch; with
lichen, leaves, joints and speckle turned off on both sides (the GLSL's uniforms set to 0 in the game, the same constants
on the page) the difference at `home_reye` halves (0.018 to 0.009 levels over the frame, pixels over 8 from 0.06 % to
0.01 %) and what is left lies along the creases (the roughness bend's screen derivatives). The cause: the patterns are
value noise of the world position `vAtmoPos` cut by narrow `smoothstep`s, `step`s and `floor`s, and 5-9 km from the tile's
origin a 32-bit world position is quantised to 0.5-1 mm, about a pixel at a metre's range. The two compiled forms of the
same expression (ANGLE's GLSL from three's chunks and from the node builder) round the last bit apart, and at a hard edge
that moves the edge by a pixel; the grain along a lichen patch's edge at `home_geye` is that quantisation itself, the same
in both frames but for which pixel carries it. The signed difference is within 0.02 levels at every pose: no shift in
tone. `home_geye` is the worst case on purpose (the eye a metre from a granite mass, 80 % of the frame rock). Rejected:
rewriting the rock patterns in camera-relative coordinates, which would change the game's rocks (a cleaner edge, no
grain). Left for Aaron, as grass's hash was.

**WebGPU** is that class plus its own derivatives and rasterisation (the recorded edge class), the same signed balance
but at `lamar_reye` in July (-0.13 levels over the rocks' pixels, not traced: the rocks' change there also carries the
ground they hide, where WebGPU's micro-patch speckle is, and the fallback at the same pose is within 0.001).
`captures/module8_home_geye_dec_webgpu_side.jpg`, `module8_lamar_reye_jul_webgpu_side.jpg`.

**Free run.** The page left running at Lamar with the camera moved across four rock windows 2-4 km apart: the client's
`update` refilled five times, its meshes' instance arrays grew (10,198 to 15,765 slots, so `ensure` replaced them and the
page built new materials and casters), no shader or WebGPU error, and the rocks drawn whole afterwards.

**Grass's check, the harness fix.** The page's `applyState` now sets grass's `bodyFade` from the dumped body ring's radius
(as `grass.js` `updateBody` last left it), so `__wg.grassCheck` no longer reports `bodyFade` when the client's ring ran
earlier and is off at the dump: `PART=sheets grass.sh home_grass home_geye` reads `differ: none` at both.

### The WebGL client unchanged

`unchanged.sh` at `home_reye` with the rocks and their casters in the held frame (`PREP='{shadows:true,rocks:true,
rockCasters:true}'`): the game before the two changed modules and after, the same dumped state, 0 levels at every pixel.

### Time

Main-pass wall, ms (four frames each, the tab in front; the held scene with the terrain, sky, shadows and the rocks with
their casters, against the same without the rocks; trees, grass and shrubs out of both), two runs per pose, rocks before
none in each. WebGPU's own timestamps (`bench`) read 19-23 ms on both scenes this session, with and without the rocks,
which no wall time bears out; they are left out until understood.

| Pose | Game: rocks / none | WebGPU: rocks / none | Load (1 min) |
|---|---|---|---|
| `home_reye` (59 meshes; 129 calls in the game) | 8.41, 8.48 / 7.36, 7.88 | 7.41, 7.61 / 6.94, 7.55 | 5.3-7.2; 16-36 on run 2 |
| `home_seye` (37) | 7.28, 7.55 / 5.64, 5.78 | 6.31, 6.28 / 5.29, 5.71 | 7.0-11.4 |
| `lamar_reye` (31) | 8.68, 8.83 / 8.35, 8.41 | 7.59, 7.59 / 7.84, 7.75 | 5.5-5.7 |

With the rocks WebGPU is ahead of the game at every pose, by 0.9-1.3 ms, and the rocks cost it less than they cost the
game (-0.3 to 1.0 ms against 0.3 to 1.8; at Lamar WebGPU's frame is a little faster with the rocks, which hide terrain). The second run at `home_reye` ran under a load spike (36) from another process and
moved both renderers by up to 0.5 ms; the first run's gap (1.0 ms) is the cleaner. The machine was not quiet (load 5-7
throughout from other lanes); the gaps judged are larger than the runs' spread.

### Open

- The patterns' hard edges at close range (above): the game's own rocks carry a pixel of grain there from 32-bit world
  positions; the port reproduces the game but for which pixel. Aaron's call whether the rocks' patterns should move to
  camera-relative or tile-local coordinates (a change to the game's look up close).
- The masses' shadows at home in December are faint in both renderers (the casters' change 0.000-0.001 levels over the
  frame), so the casters are checked there mostly by records; Lamar in July and `home_geye` carry them.
- WebGPU's timestamps (above).
- Not checked: the far masses' hand-over to the terrain's far detail beyond 1.5 km at a high air pose, and the white
  water's emergent rocks at a pose of their own (they are in the records wherever the plans place them, as the client's
  `Water` is built on the page, but no pose was chosen at a cascade).

### The orchestrator's check of module 8 (2026-12-20, at the merge)

The diff of the WebGL client read: the two bare exports in `rocks.js` and the seam in `shadows.js`
(`this.nodeMaterials` stored; `nodeMaterials?.caster?.()` is `undefined` in the game, which passes none, so `addCaster`
takes the chain it took). Six modules pass the ES-module syntax check; the 506 unit tests pass on the staged merge. Then
`rocks.sh` run headless against main's server (8781) at two poses of my own at Lamar, neither the lane's, found from the
tile's outcrop raster:

| Pose | Records | Rocks' pixels | Fallback | WebGPU |
|---|---|---|---|---|
| The eye, December (7643, -8078, yaw 1.2, as the coyote; snow falling) | 31 meshes, 9,542 instances, `differ: same`, the casters' eye the same, drawn counts the same (close 6, near 453, far 4,699, boulders 53 + 749, pebbles 312), on both backends | 0.22 % (the pose faces a bare slope; a few boulders) | frame 0.000 (max 12); without the rocks max 1; the rocks' change 0.0003 over the frame, 0.13 over their pixels, 0.14 % over 8 | frame 1.44, and 1.44 without the rocks (the eye-level ground speckle, the micro-patch class); the rocks' change 0.002 over the frame, 0.88 over their pixels, 3.9 % over 8, signed within 0.003 |
| The air, 15 July (2913, -4024, 25 m up, yaw 0.8, the spirit's view) | 31 meshes, 7,639 instances, the same (close 37, near 475, far 3,783, boulders 121 + 508, pebbles 609; 31 draws) | 7.0 % | frame 0.004 (max 39); without the rocks 0.000 (max 1); the rocks' change 0.004 over the frame, 0.055 over their pixels, 0.04 % over 8, signed 0.001; the casters' change 0.0000 (max 1) | frame 0.121, 0.119 without the rocks; the rocks' change 0.033 over the frame, 0.46 over their pixels, 1.1 % over 8, signed +0.006, 8 x 8 blocks 0.10; the casters' change 0.0001 |

Both agree with the lane's rows of the same kind (its `lamar_rair` and `lamar_reye`). The eye pose tests the records more
than the picture, since little rock is in view. `captures/module8_lamar_air_jul_orchestrator.jpg` (game | WebGPU |
fallback; the teal light is the game's spirit view, `spirit.js` `LOOK_SUN_TINT`, the same in all three).

Timed once at the air pose (54 calls, 1.30 M triangles; main-pass wall, four frames; load 6-7, the tests finished, no
other browser drawing): the game 9.92 ms (9.74-10.76), WebGPU 9.14 (9.09-9.31; span 9.04), the fallback 10.29. WebGPU
0.8 ms ahead, as the lane found at its eye poses. WebGPU's `bench` read 29.4 ms beside a 9.0 ms span (the span's own
`sum` reads 37 ms): the same unexplained timestamp figure as the lane's. The wall and the span agree and are the figures
used; the next lane is asked to find what `bench` adds up.

Not re-run by me: home's three rock classes, the close granite pose (the lane's worst case, 1.5-3.5 levels on the
fallback), `unchanged.sh`, the free run, and grass's `bodyFade` fix.

## Module 8, rocks: the stock, taken first (2026-12-20)

Written before any of module 8's porting. Read from `client/src/rocks.js` (1,580 lines), the parts of `shadows.js`,
`atmosphere.js` (`patchLambert`), `treegen.js` (`chainShader`) and `water.js` (`emergentRocksIn`) it uses, three r186.1's
Phong chunks (read from the running client's `ShaderChunk`), and the running WebGL client (a probe of `__we.rocks`, not
kept) on both tiles. Home (`utm10n_680_4280`) and Lamar (`utm12n_557_4964`) both have rocks; neither lacks the rasters.

**What it is and who builds it.** `new Rocks(tile, scene, atmosphere)`: per 30 m outcrop cell a plan (`plan(i, j)`:
masses from the outcrop and geology rasters, boulders from the soils' rock fragments, pebbles from talus, small-stone
groups and the stream and shore gravel, with `water.js`'s emergent rocks in the white water), made lazily and cached
(`warm` makes those about the bird in slices before the first frame). `update(camera)` re-seats the rocks on the 2 m fine
mesh when it moves, refills the near set (roles close, near, bclose, bould, peb; 310 m about the camera) when the camera
has moved 30 m and the far set (role far, 1,700 m) when it has moved 150 m, and registers new meshes' casters. Every
rock is an instance of one of six icosphere variants per class (`VARIANTS`), squashed and sheared by its instance matrix;
the mesh per role and class and variant is an `InstancedMesh` (`rock role class|variant`, the pebbles one `rock peb peb`
for every class, tinted per instance), capacity grown by replacing its instance arrays (`ensure`).

| Role (`ROLE`) | Geometry | Band it owns (`OWN`, dithered hand-overs) | Draws |
|---|---|---|---|
| close | outcrop masses, icosphere detail 8 (1,620 triangles) | from 50-70 m in | masses near the eye |
| near | masses, detail 2 (180) | 50-70 m to 225-275 m | |
| far | masses, detail 1 (80) | from 225-275 m out to `clamp(s x 400, 300, 1500)` | casts in cascades 0-2 (`casterMats.far`) |
| bclose | boulders, detail 3 (320) | in to 32-48 m, out at `clamp(s x 160, 40, 250)` | |
| bould | boulders, detail 1 | 32-48 m out to that | casts in cascades 0-1 (`casterMats.bould`) |
| peb | pebbles, detail 1, all classes in one mesh | out at `clamp(s x 220, 10, 50)` | the angular / water-worn blend (`aRound`) |

**The material** (`rockMaterial`; the evaluation's "MeshStandardMaterial" is wrong): a `MeshPhongMaterial` (vertex
colours, specular grey `spec`, `shin`) with `atmosphere.patchLambert` (the cloud and cascaded shadow on the direct
diffuse, the aerial perspective; fog off) and a chain of its own: the band in the vertex shader (a rock outside it is sent
off screen), normals by the inverse transpose of the sheared instance matrix, the pebbles' sphere blend; in the fragment
shader the screen-space dither, the roughness bent into the normal by screen derivatives, then per class granite's
joints and sheet edges (`joint`), slate's and schist's cleavage leaves (`flake`, along the regional strike),
serpentinite's slickensides (`slick`, which also raises the shininess), lichen (orange on tops, grey-green, black
crust), the far albedo, mineral speckle, the pebbles' sky sheen, and the rock's shadow on the specular term too. Its
uniforms (`rockLichen` and the rest) are constants per material. Two lights: the sky's sun (directional) and hemisphere.
The casters: a `ShaderMaterial` per band (`near`, `far`, `bould`), back faces, no colour, the band's distance limits about
`rockEye` (the camera, set by `update`).

**On the GPU**: no textures; uniforms only (the atmosphere's and the cascades'); the instance matrix and the tint per
instance, `aFace` and `aJoint` per vertex (the pebbles also `aSph`, `aSN`, `aRound`): seven vertex buffers for a rock,
eight for the pebbles if the two unread attributes are left unbound, at WebGPU's limit of eight.

**At the poses** (drawn by `drawn(camera)`, the client's own count; 1920 x 1200, the client's date):

| Pose | Census (masses, boulders, pebbles) | Meshes | close / near / far / bclose / bould / peb drawn | Casters (far, bould proxies) |
|---|---|---|---|---|
| home air (8934, -976; 30 m up, slate) | 18,578 / 476,377 / 3,095,517 over the tile | 59 | 67 / 678 / 2,468 / 209 / 1,707 / 577 | 21, 14 |
| home eye (the same, the coyote's eye) | | 59 | 85 / 707 / 2,436 / 368 / 1,678 / 1,090 | 21, 14 |
| Lamar air (4910, -2177; 40 m up, volcanic) | 32,343 / 518,774 / 4,559,301 | 31 | 57 / 614 / 2,588 / 131 / 1,571 / 370 | 10, 12 |
| Lamar eye | | 31 | 66 / 607 / 2,582 / 295 / 1,516 / 1,201 | 10, 12 |

Home's classes: schist, serpentinite, slate and phyllite, granitic, greenstone, other; Lamar's: volcanic knobs,
alluvium, limestone and marble, sandstone. The poses are the densest 300 m windows of masses on each tile.

**What it suggests.** One part: the client's own `Rocks` on the page (`?rocks=1`), node materials swapped onto its meshes,
its casters through `Shadows`' `nodeMaterials` seam. The client's `Water` must be built (not drawn) on the page first, as
the plans read its emergent rocks. Records: per drawn mesh its count and checksums of its instance arrays, the page
filling about the client's dumped near and far centres.

## Module 7, part 6: the sward sheets (2026-12-20)

**What was ported.** `SHEET_VERT` / `SHEET_FRAG` as a node material (`gpu/grassSheets.js` `sheetMaterial`) on the
client's own sheet set (`grass.sets.sheets`: its 10 m blocks, fill about its centre and cull the client's, its buffer made
static), reading the card atlas's last row (part 3's bake on the page) at the GLSL's explicit level, with alpha to
coverage. Its functions are part 4's; the cast shadow is `cloudShadow` per vertex, as the GLSL's; the GLSL's early return
for a faded or offscreen sheet is an `If` about the rest; its eleven varyings (27 floats) are packed by hand into seven,
every value but the strip's uv constant over a sheet. `&sheets=0` leaves them out. No WebGL client file changed (`SHEET`
and `IMP` were already exported).

**Checks** (`PART=sheets grass.sh`: shells, cards, blades and sheets in both; the page's `grassCheck.sheets` sums the
set's records at the held camera against the client's, after both stage it about the client's centre with every block
made). The sheets stand where the sward is not tufted and the eye is level: at home at eye level 1,616 (`home_geye`) and
735 (`home_eye`, the shrub field's pose) on both dates, equal; from 12 m 1,322, equal, faded to nothing drawn; none at
Lamar, whose grassland is tufts. A set hidden on both sides is skipped, as for the blades.

| Pose (Dec; Jul) | Sheets' pixels | Fallback: the sheets' change, touched, 8x8 block | WebGPU: touched, signed, 8x8 block |
|---|---|---|---|
| `home_geye` (eye level in the grassland) | 7.0 %; 4.9 % | 0.17, 0.06; 0.44, 0.15 | 5.56, within 0.10, 0.54; 12.62, within 0.08, 1.03 |
| `home_eye` (eye level by the shrubs) | 0.8 %; 2.0 % | 0.000, 0.000; 0.002, 0.000 | 2.63, within 0.17, 0.14; 7.83, +0.35, 0.54 |

The fallback draws the game's sheets: exact at `home_eye`, and at `home_geye` what is left is the body ring's blades in
front of them (part 5's hash: where a blade stands a pixel aside, another bit of sheet shows). WebGPU's are the
alpha-to-coverage class, as the cards' (`captures/module7_sheets_home_geye_jul_crop.jpg`: game | WebGPU | fallback).

**Time** (main-pass wall, ms, four frames each, the tab in front; the held scene with the shells, cards, blades, the shrub
field and its casters; `home_geye` the second and third runs, sheets off before on, load 7.0-9.8; `home_eye` one run, load
5.4-6.1):

| Pose | Game: sheets, none | WebGPU: sheets, none |
|---|---|---|
| `home_geye` (1,616 sheets) | 9.33, 9.40 / 9.68, 9.66 | 8.82, 8.86 / 8.88, 8.93 |
| `home_eye` (735) | 8.05 / 8.02 | 6.67 / 6.72 |

The sheets cost nothing: with them both renderers are a little faster at `home_geye` (the game by 0.3 ms, WebGPU by
0.05), where they hide terrain and shells behind them. WebGPU stays ahead of the game by 0.5 and 1.4 ms. The first run at
`home_geye` (game 10.70 without, 9.38 with) moved by more than the sheets do and is left out.

### The orchestrator's check of task 1 and module 7, parts 4 to 6 (2026-12-20, at the merge)

Grass, in the app's browser pane, at a pose the lane did not use: home (`utm10n_680_4280`), `date=2026-07-15`, 10:00, the
50 degree lens, as the spirit (no body: the lane's eye poses load as a coyote), the camera at 6737.6, 514.5, -6821.6
(the harness's `eye(7040, -6960, 2.0)` drifted there while it settled; the state carries the camera, so both sides hold
it), looking over a bare flat to a slope of tufts and shrubs.
`prep({ shadows: true, shrubs: true, shrubCasters: true, grass: { shells: true, cards: true, blades: true, sheets: true } })`:
2,022 tufts, 4,322 tussocks and 758 oat stalks as cards, 3,687 near and ground blade clumps in five sets, 1,362 sheets,
2,517 shrubs, 62 draws in the client's held scene. The shells draw nothing here (`aglFade` 0) and the body ring is off
(no small body), so neither was re-checked.

- **Records, both backends:** the three card fields' counts, checksums, cells and uniforms the same; the nine blade
  sets none differing; the sheets the same; the shells' grid the same; the shrub field's sum the same. Of grass's 41
  uniforms one differs, `bodyFade` (the page 2, 3; the client 5.25, 7): the client's body ring had run before the pose
  and was off at the dump, and the page sets `bodyFade` only when its own ring runs. Nothing draws with it here; the
  page's `applyState` could carry the ring's radius over so the check reads clean.
- **The fallback (`&gl=1`):** the frame 0.017 levels from the game's (largest 98; 0.098 % of pixels over 2, 0.019 % over
  8); without the sheets 0.018, without the blades 0.014, without the cards 0.018. Each part's change: the cards 0.008
  over the 3.7 % of pixels they touch, the sheets 0.014 over 7.9 %, the blades 0.48 over 0.6 % (signed -0.03): the
  lane's near-tier class (0.33-0.87). The game captured twice the same to the bit.
- **WebGPU:** the frame 4.2 levels (30 % of pixels over 2, 20 % over 8), and 4.0-4.2 with any of the three parts out:
  the bare flat that fills the lower half is the eye-level ground speckle already recorded ("The micro patch", 5.3 over
  its region at Lamar's eye), no shift in tone (signed within 0.25 in every band of the frame). Each part's change over
  the pixels it touches: the cards 7.0 over 4.7 % (signed +0.38, 1.06 over 8 x 8 blocks), the sheets 7.2 over 8.1 %
  (signed +0.49, 1.05 over blocks), the blades 10.0 over 0.8 % (signed +0.20, 2.1 over blocks): inside the lane's ranges
  (2.4-11.7, 2.6-12.6, 4.2-20.4), on top of the ground's speckle beneath them. Two captures of the page the same (largest
  13, mean 0.0001). Side by side the three frames are the same picture
  (`scratch/webgpu-port/captures/module7_grass_home_jul_orchestrator.jpg`).
- **Time:** WebGPU 8.3 ms a frame by wall (8.2-8.8; span 7.95) at a load of 6-7. The game was not timed (the pane's
  timings of it are not reliable). The page's first frame after `applyState` took about three minutes in the hidden
  pane (the pipelines of grass's new materials compiling there); later frames at once.

Task 1, at the orchestrator's sagebrush pose of the last merge (Lamar, December, 2.5 m up, the camera at 5343.1, 2005.5,
-5165.5; 17,826 plants, 570 close twig shrubs). The ground is under snow today where it was bare then (the tile's live
weather), so the numbers are not a before and after of the code alone.

- **Records:** the shrub field's sum the same, the twig shrubs' count, atlas and sets the same on WebGPU.
- **WebGPU's picture:** the frame 2.36 levels (14.6 % over 2, 9.7 % over 8; it was 1.15, 14.7 %, 5.9 %): the same share
  of pixels, each further off, the dark shrubs' edges now against white. Without the field 0.14. The field's change 4.5
  over the 52 % it touches, signed -0.01, 0.69 over blocks. Side by side the same picture.
- **WebGPU's time:** 10.8-11.1 ms a frame by wall (span 10.7), CPU slope 0.30, at a load of 5-6; it was 17.7 (span 17.3)
  at the last merge. The lane's 11.39 on a quiet GPU is the same figure. How much of the 6.9 ms is the lane's change, the
  snow, or what else drew on the GPU that day, this check cannot say; the game was not timed here.
- **The fallback, by the lane's own harness run headless (`shrubs.sh lamar_eye`, the game, WebGPU and the fallback in one
  Chrome):** in July and in December the frame, the frame without the field, with domes and without the casters all
  equal to the game's to the bit (largest 1, mean 0.000), where July's was 0.006-0.026 before the per-vertex shadow;
  records the same (2,715 plants, 50 twig shrubs). WebGPU there 2.3 levels in July and 0.8 in December, the edge class.
  The fallback page would not come up in the hidden pane at this tile (two tabs, the main thread held for over 100 s with
  the frame pump running); headless it loads and matches, so that is the pane's, not the page's.

506 unit tests pass on the merge (the lane's one error was its worktree lacking main's ignored job files). Nine modules
syntax-checked as ES modules. The WebGL client's change is ten constants' bare `export`s in `grass.js`. Not re-run: the
body tier (the lane's one open fallback difference, 3.2 levels at home and 13.2 at Lamar in December, the game's own
`fract(sin(n) * 43758.5)` hash rounding differently in the two compiled forms), Lamar's grass, December's grass, the
lane's timings against the game, `unchanged.sh`.

## Module 7, part 5: the near blades and the body tier (2026-12-19)

**What was ported.** `NEAR_VERT` and `BODY_VERT` (with `NEAR_FRAG`) as two node materials (`gpu/grassBlades.js`
`nearMaterial`, `bodyMaterial`), swapped onto the client's own nine blade sets: the seven of the near, close and ground
tiers and the body ring's two. Their pools, refills, per-block cull, the body ring's cells and its seats on the micro patch
stay the client's; their buffers are made static (each set marks its buffer when its cull changes what it holds). The
functions part 4 ported for the cards are shared; new here are `inDig` (the dig cuts, a `Table`), `grassAlbedo`,
`grassShade` and the tufts' shading. Shading stays per vertex, as the GLSL's, into one varying colour; the cast shadow is
`cloudShadow` per vertex. The GLSL's early return for a culled, faded or dug blade is an `If` about the rest. `&blades=0`
leaves the nine sets out.

Changes to the WebGL client: one more bare `export` in `client/src/grass.js` (`IMP_IN`, `IMP_W`, `TUFT_W`).

**Checks** (`PART=blades grass.sh`: shells, cards and blades in both, the shrub field and its casters in, no trees; the
page's `grassCheck.blades` sums each set's records at the held camera against the client's). The harness fills the
client's pools about the held camera until nothing is queued, makes the body ring's cells again (the client had made them
while its micro patch was on, which the held scene turns off: same counts, other heights) and seats them, and culls every
set at the held camera (the client's loop does not run grass's update while the scene is held); the page does the same
about the client's centres. Records equal at four poses on both dates (home at eye level: 5,009 annual, 1,009 bunch, 481
tussock and 189 oat clumps, 6,243 in the ground tier, 7,610 in the body ring; Lamar at eye level: 3,052 tussocks, 1,860 and
157 in the ground tier, 6,560 in the body ring; from 12 m no body ring). A hidden set is skipped: the client does not cull
it, and it keeps what it last held.

| Pose (Dec; Jul) | Blades' pixels | Fallback: the blades' change, touched, 8x8 block | WebGPU: touched, signed, 8x8 block |
|---|---|---|---|
| `home_geye` (eye level) | 20.9 %; 27.2 % | 1.09, 0.21; 1.56, 0.44 | 8.23, within 0.17, 0.73; 15.26, within 0.46, 1.64 |
| `lamar_geye` (eye level) | 8.1 %; 14.3 % | 4.33, 0.61; 1.63, 0.32 | 20.37, +0.25, 1.52; 12.40, within 0.01, 0.95 |
| `home_grass` (12 m) | 0.03 %; 0.18 % | 0.38, 0.01; 0.53, 0.03 | 4.24, within 0.18, 0.12; 7.35, within 0.09, 0.23 |
| `lamar_grass` (12 m) | none; none | none | none |

**The fallback's difference is the hash.** The near tiers alone are within 0.33 levels over their pixels at home (0.87
at Lamar); the body ring carries the rest (3.2 over its pixels at home, 13.2 at Lamar in December, where dark blades stand
on snow), and 99.9 % (home) and 90.6 % (Lamar) of its pixels more than 8 levels off sit on a blade's edge, the signed
mean within 0.16. Drawn white with the wind and the camera tilt off, a share of the body's blades stand a pixel or two to
one side on the page. With grass's `h11` (`fract(sin(n) * 43758.5453123)`) replaced in both by a smooth stand-in
(`fract(n * 0.618)`), the two silhouettes match (0.031 levels over the frame, the frame's floor 0.029). The per-blade
randoms (lean, height, which blades of a clump stand) come from `sin` of arguments up to about 200 times 43758, so a
last-bit difference in how the two compilers round `seed * 71.9 + br * 131.7` gives another value for that blade. The
game's own shader is no more stable than the page's: it is the same code, compiled by another route. Nothing was changed
for it.

WebGPU's blades are the edge class (thin blades over a busy ground, MSAA's coverage): the signed mean within 0.46 levels at
every pose, larger where the blades are densest (`home_geye` in July) or darkest against the ground (Lamar's snow in
December, +0.25), and side by side the same sward (`captures/module7_blades_home_geye_jul_crop.jpg`: game | WebGPU |
fallback).

**Time** (main-pass wall, ms, four frames each, the tab in front; the held scene with the shells, cards, the shrub field
and its casters; load 6.8-8.1):

| Pose | Game: blades, none | WebGPU: blades, none |
|---|---|---|
| `home_geye` (13,000 near clumps, 7,600 in the body ring) | 9.83 / 7.86 | 8.99 / 7.42 |
| `lamar_geye` (5,000 near, 6,600 in the body ring) | 12.72 / 10.63 | 12.52 / 10.67 |

The blades cost the game 2.0 and 2.1 ms and WebGPU 1.6 and 1.9; with them WebGPU is ahead at both.

**The game unchanged.** `unchanged.sh` at `home_geye` with the blades in (twig shrubs out) gives 0.44 levels with
`grass.js` swapped for the commit before, and 0.60 with nothing swapped (the two loads' players settle elsewhere, so the
pools and the body ring are filled about other centres); with the terrain alone at that pose 0.000, and from 12 m with
the blades in 0.007. The bare `export` is under the harness's own floor there.

## Module 7, part 4: the cards and the tussocks' casters (2026-12-19)

**What was ported.** `IMP_VERT` / `IMP_FRAG` as a node material (`gpu/grassCards.js` `cardMaterial`), swapped onto the
client's own three card fields (`grass.tufts`, `grass.clumps`, `grass.stalks`: ClumpFields with grass's shader; their
placement, density LOD, hand-overs and uniform objects the client's, their buffers made static). The functions the cards
call from `COMMON_VERT` and `SHADE_VERT` are ported once there for the blade tiers to share (`h11`, `vnoise`,
`offscreen`, `tiltCS` / `tilt`, `yawRot`, `groundMatch`, `skyOcc`, `plantCure`, `tuftDead`, `tuftLight`; grass's
per-species arrays in one `Table`). The cards read part 3's atlas directly at the GLSL's uv. The GLSL's early return for
a culled or faded plant is an `If` about the rest, so the shading work is skipped as there. The cast shadow is
`cloudShadow` per vertex, as the GLSL's (Task 1's tap). Its 18 varyings (41 floats) are packed by hand into ten vec4s and
a float; every value but the quad's corner is constant over a plant's quad, so the packing changes nothing. The
tussocks' casters come through `Shadows`' `clump` seam (the page passes `grass.clumps` with the shrub field; the seam's
node material already took grass, kind > 1.5). `&cards=0` leaves the cards and those casters out.

Changes to the WebGL client: bare `export`s of four constants in `client/src/grass.js` (`TUFT_MIN`, `DEAD_SIZE_EXP`,
`CARD_RK` / `CARD_HK`, `GS_MAX`); `unchanged.sh` with the file swapped for HEAD's at the sagebrush pose (twig shrubs off)
and at `home_grass` (shells): 0.000 (largest 4 and 0). `gpu/shared.js` `Table` takes a `Color` (grass's palettes).

**Checks** (`PART=cards grass.sh`: shells and cards in both, the shrub field and its casters in, no trees; the page's
`grassCheck.cards` sums each card field's records about the held camera against the client's). Records equal at every
pose on both dates: home 1,865-1,900 tufts, 4,795-5,126 tussocks and 1,181-1,217 oats; Lamar 75,488-83,655 tufts on the
tussock field (it draws its tufts there) and none of the other two; cells and the fields' own uniforms the same.

| Pose (Dec; Jul) | Cards' pixels | Fallback: the cards' change, touched | WebGPU: touched, signed, 8x8 block |
|---|---|---|---|
| `home_geye` (eye level) | 5.5 %; 6.4 % | 0.002; 0.004 | 5.09, within 0.09, 0.44; 11.68, within 0.08, 0.93 |
| `lamar_geye` (eye level) | 25.6 %; 28.6 % | 0.000; 0.001 | 4.25, within 0.12, 0.35; 5.82, within 0.16, 0.48 |
| `home_grass` (12 m) | 8.4 %; 13.7 % | 0.000; 0.001 | 3.11, within 0.09, 0.24; 4.68, within 0.11, 0.34 |
| `lamar_grass` (12 m) | 25.6 %; 27.5 % | 0.000; 0.000 | 2.98, within 0.20, 0.21; 2.43, within 0.12, 0.17 |

The fallback draws the game's cards. WebGPU's are the alpha-to-coverage class: at `home_geye` in July, the largest, 99.9 %
of the pixels more than 8 levels off sit on an edge of the game's own frame, the signed mean is within 0.08, and side by
side the tufts and tussocks read the same (`captures/module7_cards_home_geye_jul_crop.jpg`: game | WebGPU |
difference x8). Whole frames at the eye-level poses differ more than the cards do (`home_geye` 8.5 levels): the camera stands
inside a twig shrub and over the eye-level ground's speckle, both classes already recorded. The fallback's `home_geye`
frame is 0.029 levels off with and without the cards alike, so the cards are not in it.

**What WebGPU's atlas texels do to a frame.** At `lamar_geye` in December the page's cards were drawn once from their own
atlas and once from the game's (its 12 levels read back from the game by `atlas_gl.js` into a `DataTexture`,
`__wg.cardAtlas`): the two frames differ by 0.66 levels over the cards' pixels (25.7 % of the frame, signed -0.05, block
0.15, largest 49). WebGPU's cards differ from the game's by 4.25 there, so the 1.7-2.3 % of atlas texels that differ (all at
blades' edges) are about a sixth of it, without a shift of tone; the rest is the cards' own coverage on WebGPU.

**Time** (main-pass wall, ms, four frames each, the tab in front; the game's held scene and the page's with the shells and
cards, the shrub field and its casters; load 6.2-7.9):

| Pose | Game: cards, none | WebGPU: cards, none |
|---|---|---|
| `home_geye` | 8.00 / 7.69 | 7.43 / 7.02 |
| `lamar_geye` (75,000 tufts) | 10.69 / 9.82 | 10.62 / 10.22 |

The cards cost the game 0.3 and 0.9 ms and WebGPU 0.4 and 0.4; with them WebGPU is level with or ahead of the game at
both. Without them WebGPU is 0.4 ms behind at Lamar's grassland: the frame below the cards (the eye-level ground,
recorded under "The CPU side").

## Task 1: the shrub field's speed on WebGPU, and the cast shadow per vertex (2026-12-19)

**The per-vertex cast shadow.** The GLSL takes the cast shadow (`cloudShadow`'s one hardware-filtered compare) per vertex
on the twig shrubs' close meshes, the sward shells and the shrub field's far and near programs; the page took it per
fragment, because three's builders refuse a depth compare outside the fragment stage. The languages do not: WGSL's
`textureSampleCompareLevel` and GLSL ES 3's `texture(sampler2DShadow, vec3)` are legal in a vertex stage with the same 2x2
filter. `gpu/shadows.js` `anyStage` wraps the tap's `generateSnippet` so that outside the fragment stage it writes one of
those two (WebGPU or the fallback), and `csmShadow` is now called per vertex where the GLSL calls it: the far and near
programs (their two points, `vSun` carrying the product as the GLSL's), the twig meshes (`vSunC`, in the GLSL's order of
products) and the shells (`light` whole, as `SHELL_VERT`). This replaces the `textureLoad` and hand compare the last
lane planned: no filter to rebuild, and the cascade choice and blend are `csmShadow`'s own. `?shv=0` puts the
per-fragment taps back, for measuring.

Checked by `shrubs.sh` at its seven poses and `grass.sh` (shells) at its two, both dates (records, twig sets, the pictures'
atlas, grass's 41 uniforms and the shells' grid equal at every pose):

| | Before | After |
|---|---|---|
| Fallback, `lamar_eye` July, frame (twigs' change, touched) | 0.006-0.026 | 0.000 (0.001) |
| Fallback, `home_grass` shells' pixels, December / July | 0.09 / 1.0 | 0.000 / 0.000 |
| Fallback, every other pose and date, frame | 0.000-0.001 | 0.000-0.001 (largest 27, one pixel) |
| WebGPU, frame, the seven poses (Dec; Jul) | as recorded | 0.01-1.70; 0.002-2.32: the edge and alpha-to-coverage class, no shift of tone (signed means within 0.15) |

Both of the fallback's remaining differences are closed: the page's fallback now draws every shrub-field and shell pixel
the game draws. Sagebrush pose: fallback 0.000 (was 0.010), WebGPU 1.157 (was 1.16), the new WebGPU frame 0.01 from
the old.

**The 2-4 ms gap was another process's GPU load, not the page.** At the orchestrator's sagebrush pose, timed again in
this lane's headless harness with the measured tab in front (a hidden tab's timings run slow and scatter, 7.5 to 78 ms)
and nothing else drawing: game 11.66-11.88 ms of main-pass wall, WebGPU 11.37-11.47 before any change. The earlier lane's
gap came back only when a second Chrome drew the game freely at home beside the harness (load 9-20): game 15.1-15.9,
WebGPU 17.3-18.1, which is the earlier lane's 15.1-15.6 against 18.0-19.4. Under that contention WebGPU loses about 2.3
ms, by knock-out: the twig meshes +1.5 (game 1.5-2.1, WebGPU 2.9-3.0), the near program +0.7, the far program -0.5; the
frame without the field is level (9.0-10.6 / 9.4-10.0). On a quiet GPU the parts are level (game / WebGPU, ms): the far
program 2.2 / 2.1, the near 0.6 / 0.9, the twig meshes 1.6 / 1.75, the whole field 4.3 / 4.07, the rest 7.5 / 7.4.

Where each part's cost was looked for:
- **The per-fragment compares**: 0.8 ms under contention (the earlier lane's figure), within 0.2 ms on a quiet GPU at full
  size (11.42 per fragment against 11.51 per vertex) and 0.23 ms at 480 px wide, where the twigs are vertex-bound (4.28
  against 4.05). Kept per vertex: it is the GLSL's and it closes the fallback.
- **Draw order**: the game draws the near program, the far program, then the twig meshes (three's WebGL renderer sorts by
  program before depth, and the far material is made first); three's WebGPU renderer sorts by depth alone and drew 16
  twig meshes before the far mesh and 3 after. The far mesh's `renderOrder` -0.5 on the page gives the game's order: 0.15
  ms (11.54 to 11.39, twice). Depth and blend states are the same in both (shrubs `LessEqual` with writes and alpha to
  coverage, the ground `Less`).
- **The canvas pass's stores**: discarding the multisampled colour and depth at the pass's end made no difference (18.3
  against 17.6-18.2 under contention).
- **Vertex fetch**: Dawn runs with `metal_enable_vertex_pulling` on in this Chrome (chrome://gpu): attributes are fetched
  in the shader with bounds checks, where ANGLE uses Metal's fixed-function fetch. On the vertex-bound twig meshes that is
  worth about 0.2 ms on a quiet GPU (1.58 against 1.35 at 480 px) and most of their +1.5 under contention. It is Dawn's
  choice, not the page's; nothing in three or the page changes it.

**Re-timed after the changes** (main-pass wall, ms, three rounds of four frames each, the tab in front, no tests running):

| Pose | Game | WebGPU | Load |
|---|---|---|---|
| Sagebrush (Lamar, December, 2.5 m) | 11.73-11.88 (11.80) | 11.37-11.43 (11.39) | 4.7-5.2 |
| `lamar_eye` | 9.93-10.26 (10.08) | 8.72-8.75 (8.74) | 5.8-6.2 |
| `home_eye` | 7.41-7.65 (7.52) | 6.83-6.87 (6.85) | 7.0-7.6 |

WebGPU leads the game at all three, by 0.4, 1.3 and 0.7 ms. The earlier lane's `lamar_eye` (game 12.99, WebGPU 14.14) and
`home_eye` (9.81 / 9.40) were taken at load 4.5-11.8 with other sessions drawing; these replace them. What is left at the
sagebrush pose under another process's GPU load (about 2 ms, most of it the twig meshes) is Dawn's vertex pulling on
Metal and how the two backends share a contended GPU; the page cannot change either. The fallback was not re-timed.

The WebGL client is unchanged by this task (no file under `client/src` outside `gpu/`); `unchanged.sh` at the sagebrush
pose (twig shrubs off) and at `home_grass` (shells): 0.000 (largest 4 and 0).
`scratch/webgpu-port/captures/task1_lamar_eye_jul_pervertex.jpg` and `task1_home_grass_jul_shells_pervertex.jpg`: game |
WebGPU | fallback.

## The sagebrush pose timed, game against WebGPU (2026-12-19, owed from the merge)

The orchestrator's pose (Lamar, December, 10:00, lens 50, air 5340, -5170 at 2.5 m, yaw 0.6;
`prep({ shadows: true, shrubs: true, shrubCasters: true })`, the page at `trees=0&shrubs=1`) in the lane's headless
harness (`compare.sh` with `SHT=1`): records equal (17,826 plants, the checksum the same, 611 cells, 570 twig shrubs,
the atlas and every set the same); the fallback 0.010 levels from the game (as the orchestrator's), WebGPU 1.15. Load
4.1-5.4 (other sessions), one run and a knock-out run.

| | Game | WebGPU | Fallback |
|---|---|---|---|
| Main pass, wall (ms) | 15.48 (13.9-16.7); 15.07 and 15.61 in the knock-out run | 18.02 (16.1-22.3), span 16.63; 19.31 and 19.41 | 14.59 |
| Cascade 0 each frame / every cascade (wall) | 16.64 / 20.53 | 18.29 / 18.91 (span 18.24) | 15.51 / 16.19 |
| CPU submit slope | 0.18 | 0.33 | 2.80 |

So at this pose WebGPU is 2.5-4 ms behind the game on the main pass, past the noise (about 1 ms here), and 1.6 ms ahead
with every cascade re-rendered. Where it goes (wall, each part hidden in turn, game / WebGPU): the frame without the field
9.21 / 9.59, so the terrain and sky are level and the field costs the game 6.1 ms and WebGPU 9.8; the twig shrubs' close
meshes 1.5-2.1 / 2.9; the far program 2.4 / 2.6; the near program 0.5-1.0 / 0.9-1.0; the rest is their overlap. Of the
twig meshes' 2.9 ms on WebGPU, 0.8 is the cast shadow's compare taken per fragment (the page's twigs with `csmStrength`
0: 2.1 ms, the game's 1.5-2.1); the whole field's per-fragment taps come to 1.2 ms. The rest of the field's excess
(about 2 ms) was not split further: alpha to coverage over the dense far and near domes is the candidate (the two
programs' own knock-outs are level, the excess shows only when they overlap the twigs and each other). The per-vertex
compare that closes the twigs' fallback difference (module 6, Open) would also take the 0.8 ms back.

## Module 7, part 1: grass's season on the page (2026-12-19)

`?grass=1` on `client/webgpu.html` builds the client's own `Grass` (`grass.build()`, sliced) into a scene of its own
that is never drawn: its blades, cards, sheets and shells are still GLSL materials. The page's shrub field is then
grass's own (`grass.shrubs`, on grass's `ground` and `uniforms`, as in the game), drawn by module 6's node materials;
`?grass=1` implies `?shrubs=1`. After the date is set the page calls `grass.applyLook(look)` (what `Grass.update` calls
when its look key changes), so the palettes, `spCure`, `spHeads`, `heightScale`, `heads`, `thatch`, `leafScale`, `dry`
and `tuftVol` come from grass's own code, and the shrub field's foothill season (`fhSeason`, from `dry`) with them. The
harness's `applyState` calls it again for the dumped date. No client module changed; `gpu/main.js` only.

Checks (`scratch/webgpu-port/gseason.sh`): every grass uniform that is not the terrain's (43 keys: palettes, species
arrays, the season's values, the fades) read from the game after it loaded and from the page running free, at home and
Lamar on the client's date and on 15 July. Equal at all four but the five or two that `Grass.update` sets each frame
from the camera (`nearFade`, `groundFade`, `midIn`, `sheetFade`, `tuftPx`; at Lamar `bodyFade`): the page runs no grass
update yet. Season, `heightScale`, `heads`, `dry`: home December winter 0.5, 0, 0; home July summer 0.9, 1, 1; Lamar
December winter 0.783, 1, 0; Lamar July summer 0.925, 1, 1. The shrub field's foothill colours (`fhCol`) equal too.
`shrubs.sh lamar_eye` with the page at `?trees=0&grass=1`: the same numbers as with `?shrubs=1` (records and twig sets
equal, the fallback's field and twig changes 0.000).

So module 6's open free-run season is closed: the page's shrub field takes grass's season when grass is built.

Not done in module 7 (the order in the stock above): (2) the sward shells, (3) the card atlas's bake in TSL, (4) the
cards and the tussocks' casters, (5) the near blades and the body tier, (6) the sward sheets; and `grass.update` on the
page (its pools, culls and per-frame uniforms), which comes with the first part that draws.

## Module 7, parts 1 and 2: grass's frame update and the sward shells (2026-12-19)

**Part 1, the update.** With `?grass=1` the page runs the client's own `Grass.update(x, z, dt, camera, look)` each frame
in place of the shrub field's (it updates the field itself, as in the game): the per-frame fades (`nearFade`,
`groundFade`, `midIn`, `sheetFade`, `tuftPx`, the body ring's `bodyFade`), the pools' refill and cull, the body ring, the
sheets' blocks, the cards' and shells' updates. Two things in it are the renderer's: `tuftPx` reads `grass.renderer`'s
canvas (the page hands it its own renderer), and the card atlas's bake, which part 3 ports (until then `grass.bake` is the
page's no-op). `gpu/grass.js` `portGrass`; no client module changed.

**Part 2, the sward shells** (`grassShells.js` `VERT` / `FRAG`): `shellMaterial(shells)` on the client's own
`GrassShells` (its grid, recentring, density and uniform objects), its attributes made static (the client sets
`needsUpdate` when it refills them). `&shells=0` leaves them out. One change of place, not of value: the GLSL's
per-vertex `cloudShadow` (the cloud factor times one compare tap) keeps the cloud factor per vertex and takes the compare
in the fragment at the interpolated shell point (fragment-only in r186.1, as for the far trees and the shrub field), so
the vertex stage passes the sun's part of the light and the sky's apart (`vSun x shadow + vAmb`, the GLSL's
`vCol * light` regrouped). `gl_InstanceID` is TSL's `instanceIndex`; the GLSL's early return for the floor shell is an
`If` / `Else` writing one result; the tufts' early return a `select`.

**The harness.** `state.js` `prep({ grass: { shells: true } })` puts the game's shell grid in the held scene and dumps
grass's own uniforms (those not the terrain's), the body scale and the shells' centre and attribute sums; the page's
`applyState` sets the body scale, runs `grass.update` once at the held camera (dt 0), rebuilds the shells about the
game's centre and checks (`__wg.grassCheck`). `P.noShells()` / `__wg.noShells()`; `grass.sh [pose...]` (`PART=shells`)
runs both page renderers at six poses: the shrub poses `home_air` and `lamar_air`, open grassland at 12 m
(`home_grass` at 6960, -7032; `lamar_grass` at 8513, -7702, Lamar's largest stretch of grassland class with no shrub
cover) and the same two at eye level (`home_geye`, `lamar_geye`), the shrub field with its casters in both.

### Checks

Records: at all twelve (six poses, December and 15 July), the 41 grass uniforms equal to the game's, the per-frame ones
included, and the shell grids equal (centre, positions, normals and densities by checksum; visibility).

| Pose | Date | Shells (% of frame) | Fallback: frame (mean/max), shells' change over its pixels | WebGPU: frame, without the shells; shells' change (signed, 8 x 8 block) |
|---|---|---|---|---|
| home_grass (12 m) | Dec | 21.2 | 0.021/11; 0.089 | 0.38, 1.36; 5.63 (+0.01, 0.81) |
| home_grass | Jul | 21.4 | 0.219/32; 1.009 | 0.56, 1.63; 7.52 (-0.26, 1.65) |
| home_grass, no shrub casters | Dec | 21.2 | 0.000/9; 0.000 | 0.37, 1.37; 5.63 (+0.01, 0.81) |
| lamar_grass (12 m) | Dec | 27.8 | 0.000/1; 0.000 | 0.21, 0.12; 0.75 (+0.02, 0.09) |
| lamar_grass | Jul | 25.7 | 0.000/1; 0.000 | 0.13, 0.07; 0.42 (+0.01, 0.05) |
| home_air, lamar_air | both | 0.0 | 0.000-0.001 | 0.01-0.13 (no shell pixels: too thin or too far) |
| home_geye, lamar_geye | both | 0.0 (off below 6 m) | 0.000-0.033 | 2.0-8.3 (see below) |

The fallback matches wherever no cast shadow edge falls on the shells (Lamar's grassland, and home with the shrub
casters out: 0.000). At home the shrubs' shadows fall on the shells, and the compare taken per fragment draws their
edges sharp where the game blends them over the 2 m grid's vertices: 0.09 levels over the shells' pixels in December,
1.0 under July's sun (largest 32). The same open class as the twig shrubs' (module 6), with the same remedy (a per-vertex
compare by `textureLoad`). On WebGPU the shells' change is the alpha-to-coverage grain (0.4-7.5 levels over their pixels,
signed hundredths but home in July, -0.26, where the shadow edges add to it; blocks 0.05-1.65).

The eye-level poses draw no shells and test part 1 only (equal). Their whole frames on WebGPU (2.0-8.3 levels) are the
recorded classes: at `home_geye` the coyote's eye stands inside a twig shrub's close mesh, which fills the upper frame
with its alpha-to-coverage grain (`touched_signed` -2.6 over a handful of pixels; the fallback 0.03 there).

### Time

Wall ms of the main pass, at the two grassland poses at 12 m (shells drawn: an eye-level pose draws none), each with and
without the shells, twice; load 6.3-9.7 (other sessions), so read differences under 1 ms as noise.

| Pose | Game: with, without | WebGPU: with, without | Fallback: with, without |
|---|---|---|---|
| home_grass | 7.46 / 7.43; 8.68 / 7.96 | 7.94 / 7.73; 9.50 / 9.39 | 7.13 / 7.79; 9.55 / 9.12 |
| lamar_grass | 6.87 / 6.83; 8.49 / 8.86 | 8.54 / 8.54; 11.03 / 11.26 | 8.15 / 8.09; 10.55 / 10.47 |

The shells make every frame faster (they hide the ground's near-detail shader under them): 0.5-1.6 ms on the game,
1.6-2.7 on WebGPU. WebGPU's frame is behind the game's at Lamar's grassland by 1.7 ms with the shells and 2.3 without:
the gap is in the frame the shells cover (the ground's detail at 12 m, the class recorded under "The CPU side"), not in
the shells.

### Open

- The shells' cast shadow per fragment against the game's per vertex (home, under shrub shadows, 0.09-1.0 levels over
  the shells' pixels): the per-vertex compare, as for the twig shrubs.

## Module 7, part 3: the card atlas's bake on the page (2026-12-19)

**What was ported.** The bake's four small programs (`BAKE_VERT` / `BAKE_FRAG`, `COPY_VERT` / `COPY_FRAG`,
`SHEET_BAKE_VERT` / `SHEET_BAKE_FRAG`) as node materials (`gpu/grassBake.js` `portBake`), swapped onto the client's own
bake meshes, copy quad and sheets' plot after the client's own `Grass.bakeSetup` made them; the bake itself is the client's
`Grass.bake`, unchanged (its targets, its row-by-row loop, the copies into the atlas by viewport, the mipmaps made by the
renderer at the end), run by `Grass.update` with the page's renderer when the season's key changes. The stock's plan held:
no readback, no second context. Two bare exports in `client/src/grass.js` (`IMP`, `SHEET`).

Changes of form, not of value, each found by reading the atlas back:

- WebGPU clips depth to 0..1 where the GLSL writes -1..1 across the clump: the bake's depth is mapped as GL's viewport
  maps it (`z / 2 + 1/2`), so the tests and the clipping are the same.
- The uniforms the loop changes between draws (`bSeed`, `bType`, `bTuft`, `bView`, `bBox`) and the season's three it reads
  (`heads`, `thatch`, `leafScale`, which `applyLook` may have changed in the same update, before any `syncShared`) are read
  from their objects at each draw (objectGroup), not through the shared once-a-frame nodes.
- Three's WebGPU backend sizes a texture's mip levels when it creates it, from `generateMipmaps` then, and `Grass.bake`
  turns it off for its rows: the page first renders once into the atlas with it on (the first readback had one level).
- On WebGPU the strip is drawn upside down (clip y negated) and the copy reads it so. The GL client's strip is rasterized
  by ANGLE into a Metal texture the other way up, so its 4x MSAA sample pattern falls mirrored on the blades against
  WebGPU's. Unflipped, 3.8-5.9 % of the atlas's texels differed, at no integer shift (the best of +-2 texels was none);
  flipped, 1.7-2.3 %.
- Three's viewport y and its render-target v both count from the top on either backend, so the client's loop, unchanged,
  writes every row where the cards will sample it: the WebGPU atlas has the GL client's memory order, the fallback's is
  stored the other way up (three's GL backend draws targets upside down and samples them so).

**Checks** (`grass.sh` with `PART=atlas`: `atlas_gl.js` reads every level of the game's atlas into the Cache API, `atlas_wg.js`
reads the page's, `readAtlas`, and compares level by level in either orientation). Home and Lamar grassland, December and
15 July (the season's keys: home `0,0.35,1` and `1,0,0.8`; Lamar's tuft clump at `1,0.389,0.800` and `1,0.062,0.978`).

| Tile, date | Fallback: every level | WebGPU level 0: bytes differing (over 4 levels), texels differing (at an edge / empty / whole in the game) | WebGPU level 2, 4, 6: bytes differing, largest |
|---|---|---|---|
| home, Dec | equal to the bit, all 12 levels | 0.85 % (0.74 %); 1.73 % (61 / 15 / 23 %) | 3.3 % / 100; 6.5 % / 17; 12 % / 2 |
| home, Jul | equal to the bit | 1.10 % (0.98 %); 2.23 % (62 / 21 / 17 %) | 4.7 % / 87; 10 % / 15; 20 % / 2 |
| Lamar, Dec | two texels of level 0 by 1 | 1.33 % (1.18 %); 2.17 % (58 / 19 / 23 %) | 5.6 % / 80; 12 % / 13; 23 % / 1 |
| Lamar, Jul | two texels of level 0 (largest 64), their mips by 4 and 1 | 1.42 % (1.26 %); 2.33 % (57 / 19 / 25 %) | 5.8 % / 80; 12 % / 13; 24 % / 2 |

The fallback's atlas is the game's: so the four ported programs compute what the GLSL does. What is left on WebGPU is
in the rasterization, the same program compiled by Tint: the differing texels lie on the blades' edges and thin tips (the
side-by-side of one row's coverage shows no offset), a few blades' samples land on the other side of an edge. Not the
per-blade hash: `fntest.sh only=grass.h11` (a new case: `fract(sin(n) x 43758.5453123)` over the bake's arguments 0-150)
is exact on WebGPU. Not traced further (the depth format and a vertex stage's contraction are the candidates). The mips
take it down to a level or two from level 6 on (the 128 px tiles' 2 px); the mip filter itself could not be measured apart
from it. What it does to a card's pixels is part 4's to measure.

**Time** (the whole bake: 15 rows of 16 tiles, the sheets' row and the mips, the queue idle before and after, median of
seven, home, load 5-7): the game 0.3 ms, WebGPU 4.9 ms (3.0 fastest), the fallback 1.1 ms. WebGPU's is mostly the CPU's
33 render passes; the bake runs once a season change, never in a steady frame. The shells' frames at `home_grass` are
the same with the bake on the page as before it (`grass.sh home_grass`: grassCheck equal, the shells' change 0.089 on the
fallback and 5.63 on WebGPU, as in part 2).

**The WebGL client unchanged**: `unchanged.sh` at `home_grass` (12 m, the shrub field, its casters and the shells in the
held scene, twig shrubs off) with `grass.js` before and after its two bare exports: max 1, mean 0.000.

**Open**: WebGPU's atlas level 0 differs from the game's on 1.7-2.3 % of texels, at blades' edges (cause not traced past
the MSAA sample pattern, which was half of it); its effect on the cards is part 4's to measure.

### The orchestrator's check of module 7, parts 1 to 3 (2026-12-19, at the merge)

In the app's browser pane, at a pose the lane did not use: Lamar (`utm12n_557_4964`), `date=2026-07-15`, 10:00, the 50
degree lens, 15 m over the grassland in the tile's south-east (air 8200, -7400, yaw 1.0; the camera at 8204.6, 2381.0,
-7397.0), `prep({ shadows: true, shrubs: true, shrubCasters: true, grass: { shells: true } })`: the shells drawn
(`aglFade` 1, `shellH` 0.314), 962 shrubs, 37 draws in the client's held scene.

- Both page renderers: grass's 41 uniforms, none differing; the shells' grid the same (centre and the three attributes'
  sums); the shrub field's checksum the same.
- The fallback (`?gl=1`): the frame 0.002 levels from the game's (largest 13; 0.038 % of pixels over 2); without the
  shells equal (largest 1). The shells' change over the 18.7 % of the frame they touch: 0.011, signed -0.011 (0.2 % of
  those pixels over 2), the shadow-edge class the lane names (the cast shadow per pixel on the page, per vertex in the
  game), small here where few shrubs shade the sward.
- WebGPU: the frame 0.10 levels from the game's (0.96 % over 2, 0.05 % over 8); without the shells 0.05. The shells'
  change 0.39 over 19.5 % touched, signed -0.012, 8 x 8 block mean 0.06. Side by side the three read the same
  (`scratch/webgpu-port/captures/module7_shells_lamar_jul_orchestrator.jpg`).
- The card atlas (the lane's `atlas_gl.js` and `atlas_wg.js`, 2048 x 2048, 12 levels): the fallback's equal to the
  game's at every level to the rounding of the report (level 0 no texel counted as differing; levels 3 and 4 one or
  two bytes off by 1). WebGPU's: 2.33 % of level-0 texels differ, 57 % of them at blade edges, the share of bytes over
  4 levels 1.3 % at level 0 and 2.4 % at levels 1 and 2. That is the lane's figure (1.7 to 2.3 %). Nothing draws from
  the atlas yet, so what it does to a frame is part 4's to show.
- Speed, WebGPU only, the machine busy (load 7.5): 6.2 ms wall (span 5.9) at this pose. Not compared with the game by
  me. The lane's timing of the sagebrush pose stands as the port's open speed question: the game 15.1 to 15.6 ms,
  WebGPU 18.0 to 19.4, the shrub field the whole difference.
- 506 tests pass; eight modules pass the ES-module syntax check; the WebGL client's diff is two bare exports in
  `grass.js` (`IMP`, `SHEET`).

Not re-run by me: home, December, the lane's six poses, its timings and `unchanged.sh`.


## Module 7, grass: the stock, taken first (2026-12-19)

Written before any of module 7's porting. Read from `client/src/grass.js` (2056 lines), `grassBlades.js` (295),
`grassShells.js` (156), `forbs.js` (786: what it shares), `shrubfield.js` `ClumpField`, `shadows.js` and the client's
`main.js`, and from the running WebGL client (a probe of `__we.grass`, not kept) at `lamar_eye` (4054, -4028) and on
home's open grassland at (6960, -7032), both on the client's date (19 December), with the coyote's eye.

**What it is and who builds it.** `new Grass(tile, scene)` then `grass.build()` (a generator `main.js` runs sliced):
the density grid from the habitat and canopy rasters, the tile's grass species (`grassSet`, up to 16, the shaders' per-
species arrays), the blade clumps (`grassBlades.js`, CPU geometry), ten instanced blade sets, the shrub field
(`ShrubField`, module 6, built here with grass's own `ground` and `uniforms`), three card fields (`ClumpField`s with
grass's own shader), the sward shells (`GrassShells`) and a hook mesh whose `onBeforeRender` catches the renderer for
the card bake. One `uniforms` object (116 entries: `windUniforms`, `groundUniforms`, `atmo` and grass's own) is shared
by every grass material. `grass.update(x, z, dt, camera, look)` each frame: wind time, the season (`applyLook` when the
look key changes), the pools' refill about the camera and the per-block cull, the body ring, the sheets, the shrub
field's update, the card bake when the season changes what the blades carry, the cards' and shells' updates.
`forbs.js` (the herbs) is its own module with its own material; it takes only `grass.ground` and `ownGround` from grass.

| Part (where in `grass.js`) | Meshes and materials | Tiers / hand-overs | Reads | On the GPU | Lamar eye / home grassland (drawn) |
|---|---|---|---|---|---|
| The season (`applyLook`, `ownCurve`, `speciesPal`, `cureAt`) | none: uniforms | on a change of look, date or `seasonState.version` | `SEASON_LOOK`, `PALETTE`, `seasonState` (the measured grass colour), the species records' months and palettes | nothing | sets the type and per-species palettes, `spCure`, `spHeads`, `heightScale`, `heads`, `thatch`, `leafScale`, `dry`, `tuftVol.w`, `gapTuft`; the shrub field reads `heightScale`, `heads`, `dry` |
| Near blades (`COMMON_VERT`, `SHADE_VERT`, `NEAR_VERT`, `NEAR_FRAG`) | seven `Mesh`es on `InstancedBufferGeometry` (a clump's blades, `iPos` / `iVar` interleaved, 8 floats, `DynamicDrawUsage`): `annual`, `bunch`, `tussock`, `oat` (near and close tiers), `groundA`, `groundB`, `groundT` (ground tier); one `ShaderMaterial`, double sided, opaque | main tier to 55-85 m (30-45 m from the air), close tier 16-30 m, ground tier 10-16 m (off from 14 m up); a plant with a card hands over to it in place (`IMP_IN` 6-12 m, tufts `MID_IN`); blade-by-blade thinning, view-space widening | `groundAlbedo`, `groundMatch` (`textureLod` of the photo at level 8), `skyOcc`, `cloudShadow`, the gust field, `digCuts`, snow (`wxGround`), the species arrays | none (shading per vertex) | Lamar: 2 (the tile's tufts are cards from 6 m); home: 12,931 clumps (5,009 annual, 1,009 bunch, 481 tussock, 189 oat, 6,243 ground tier) |
| Body tier (`BODY_VERT`, `NEAR_FRAG`) | `bodyA`, `bodyB`: two more sets on the sward clumps (`buildSwardClump`) | a ring of 1.5-10 m about a small body's camera (7 m thinned for the big bodies), re-seated on the micro patch | as the near blades, `bodyFade` | none | home: 6,564 (coyote) |
| Cards (`IMP_VERT`, `IMP_FRAG`) | three `ClumpField`s (`grasstufts`, `grassclumps`, `grassstalks`: camera-facing quads, 8-float records) on grass's own shader, alpha to coverage | tufts 26-38 m (9-15 m from the air) out to 215-250 m; tussocks and oats 6-12 m out to 185-240 m; density LOD by rank | the atlas (`impAtlas`, four views per plant), the palettes, `groundMatch`, sun, sky occlusion, `tuftVol` (a tile with tufts) | the atlas, baked | Lamar: 3,073 tussock cards (the tile's tufts: `tuftOn`); home: 1,895 tufts, 5,139 tussocks, 1,220 oats |
| The card atlas (`bake`, `bakeSetup`: `BAKE_VERT`/`FRAG`, `COPY_*`, `SHEET_BAKE_*`) | a 2048 x 2048 `WebGLRenderTarget` with GPU mipmaps, a 4x MSAA strip target, an orthographic camera, 16 bake meshes and the sheets' plot | rebaked when `heads`, `thatch` or `leafScale` change (the season) | the blade clumps, `heads`, `thatch`, `leafScale` | three kinds x five elevations x 16 tiles of 128 px, plus the sheets' row, drawn and copied row by row, mipmapped by the GPU | both: 2048 x 2048 |
| Sward sheets (`SHEET_VERT`, `SHEET_FRAG`) | `grassSheets`: one instanced set of 3 x 0.75 m strips on the atlas's last row, alpha to coverage | 4-8 m in, 70-90 m out, for level eyes (off from 14 m up) | the atlas, the palettes, the ground | the atlas | Lamar: 1; home: 1,616 |
| Sward shells (`grassShells.js`) | `grassShells`: a 129 x 129 grid on the terrain's triangles drawn 4 times (`instanceCount` 4), alpha to coverage | 7-11 m in, 40-62 m out, camera 6-62 m up, faded by the view's depression | `groundAlbedo`, `groundSkyOcclusion`, `groundContactAO`, `cloudShadow`, the gust field; a hash in `uint` | none | off at both eye poses (from the air only) |
| Casters (`shadows.js` `CLUMP_VERT`, `clumpProxies`) | the tussock card field's proxy (`grass.clumps`), beside the shrub field's | the field's `band` uniform, which `grass.update` sets to the old contact-shadow band (45-60 m low down, 12-20 m from 10 m up) | as the shrub field's (`gpu/shrubfield.js` `clump` takes it: a `kind` above 1.5 is grass, `H *= heightScale`) | cascades 1 and 2 | both |

Neither the blades nor the shells cast shadows; the blades receive no sun shadow (`cloudShadow` only) and their sky
light is the ground's occlusion at the root.

**What it suggests.** The CPU side (placement, pools, culling, the season) is the client's own and stays so: the page
builds the client's `Grass` and swaps node materials in, as the trees and the shrub field do. The order:

1. **The season on the page**: `Grass` built on the page (`?grass=1`), none of its meshes drawn, `applyLook` giving
   the palettes and the shrub field's three values by grass's own code. Check: every grass uniform equal to the game's
   at both tiles and both dates. This closes module 6's open free-run season.
2. **The sward shells**: self-contained (no bake, no instances from the pools), one material, from 6 m up.
3. **The card atlas**: unlike the twig pictures, the client keeps it on the GPU (a render target's texture, GPU
   mipmaps), so a WebGL context of the page's own cannot hand it over without a readback of every level. Port the bake's
   four small programs to TSL and draw into a WebGPU `RenderTarget`; compare the atlas level by level against the
   client's (read back on both sides); the mip filter may differ by renderer and is the thing to measure.
4. **The cards** (`IMP_VERT` / `IMP_FRAG` on the three card fields) and with them the tussocks' casters (the `clump`
   seam takes `grass.clumps` as is).
5. **The near blades and the body tier** (`COMMON_VERT` + `SHADE_VERT` + `NEAR_VERT` / `BODY_VERT`, `NEAR_FRAG`): the
   largest shaders; varyings and vertex attributes to count against WebGPU's 16 outputs and 8 buffers.
6. **The sward sheets** (on the atlas's last row).

The harness needs, per part: the pools' and card fields' records about the held camera (checksums, as for the shrub
field), the atlas's bytes, and an open-grassland pose (home at 6960, -7032, eye level) beside the shrub poses.

## Module 6, steps 2 and 3: the twig shrubs, and the shrub field's casters and contact AO (2026-12-19)

`?shrubs=1` now draws the whole shrub field: the twig shrubs (their close meshes, and their pictures in the far program
past the hand-over), and the field's shadow casters and contact AO. `?twigs=0` leaves the twig pictures unbaked (the
twig shrubs are domes past their hand-over, step 1's frame); `?shc=0` leaves the casters and AO out.

**Step 2, the twig shrubs** (`gpu/shrubfield.js`):

- `twigMaterial(field, tuftMap)`: `TWIG_VERT` / `TWIG_FRAG` (and `TUFT_GLSL`) as a node material on the client's own
  `TwigShrubs` meshes (`field.twigs`, its variants, age classes, copies and `-lite` copies, its placement and hand-over
  test unchanged). One material for every mesh, as the client's. The cast shadow moves to the fragment as step 1's did
  (the vertex's shadow position as a varying, then the tap). The tuft picture is computed on every fragment and selected
  (no texture read inside a branch).
- `twigPicture` in the far program: a twig shrub past `twigBand` and low enough (`twEl`) draws its pictures from `twA` /
  `twB`, blended with the dome over the elevation band, as the GLSL does. The step 1 refusal is gone.
- **The bake.** The client bakes the pictures (`TwigShrubs.bake`) by drawing the skeletons into two `WebGLRenderTarget`s,
  reading them back at once (`readRenderTargetPixels`, synchronous) and building the mips on the CPU (`twigMips`), which
  it uploads as `DataTexture`s. On the page's renderer this cannot run as written: WebGPU reads a target back only
  asynchronously (`readRenderTargetPixelsAsync`), and the bake is called inside the field's frame update. Chosen: the
  client's own bake, unchanged, in a WebGL context of the page's own (`twigGL`, as the far atlas is baked), handed to the
  field as its renderer (`portShrubs(field, { bakeRenderer })`). The result is two `DataTexture`s the page's renderer
  uploads like any other. Rejected: porting the bake's two programs to TSL and making the field's update wait on an
  async readback (a second copy of a CPU path for no change in the picture). Proved: the page's atlas is equal to the
  client's to the bit at every pose (`atlasSum`: every mip level's bytes summed, `twigCheck.atlas`).
- The tuft picture (`bakeTuft`, a `DataTexture`) is uploaded by both renderers when the bake runs: `releaseTexture` would
  drop its bytes after the first upload, so the page sets its `onUpdate` to nothing.
- Four more bare exports in `client/src/shrubfield.js` (`TUFT_LEAVES`, `TUFT_TILT_MEAN`, `VIS_W`, `TWIG_COPIES` and the
  bake's `TB_*`, `porOf`, `tuftOf`) and one in `shadows.js` (`SHRUB_AO_RING`).

**Step 3, the casters and contact AO**: `shrubShadowMaterials()` gives `Shadows` two more node materials through its
`nodeMaterials` seam: `clump(field, viewEye)` (`CLUMP_VERT` / `CLUMP_FRAG`: the crown's sun-facing quad, dappled by
its porosity, depth only, double sided) and `shrubAO(field, viewEye)` (`SHRUB_AO_VERT` / `FRAG`, summed, with the ring
below zero). `shadows.js` gains the two seams (`nodeMaterials?.clump?.(f, viewEye) || new ShaderMaterial(...)` and
`nodeMaterials?.shrubAO?.(sf, viewEye) || ...`): the client passes no `nodeMaterials`, so its path is the one it was.
The page hands `Shadows` `grass: { shrubs }`, as the client's `Shadows` reaches the field through `grass.shrubs`; the
grass tussocks' casters (the same `clump` for `grass.clumps`) come with module 7.

**Found on the way.**

- The fallback was 0.3 levels off over the twig shrubs' pixels at `lamar_eye`, all of it single pixels along the thin
  stems and leaf edges, while every other part matched. With the wind still (`windStrength` 0 on both) it matched; at a
  fiftieth of the wind it was as far off as at full wind. So any lean at all moved the stems by a rounding step, enough to
  flip a sample on a stem a pixel wide. The cause was the shape of one line of the port: the GLSL adds the lean in place
  (`rp.xz += windDir * windStrength * (...)`), the port first made the lean a variable and then added it, and the GPU's
  compiler fuses a multiply-add in the one and not in the other. Written as the GLSL writes it (`rp.xz.addAssign(lean)`),
  the fallback matches. Kept as a rule for the port: where a thin thing moves by a small offset, add it the way the GLSL
  does.
- The harness's held frame in the game moved its wind between the dump and the capture (the client's loop and weather
  set `time`, `windDir` and `windStrength` each frame, and `hold` stops only the drawing). `state.js` now keeps the wind
  it dumped and puts it back before each capture. Not the cause above, but a trap for anything that sways.
- The page with `?twigs=0` still drew its own twig shrubs' close meshes (the game's harness hides them), so the first
  timing without the twigs drew 1.3 M triangles to the game's 0.7 M. `portShrubs` now hides the close meshes when it
  has no bake renderer, step 1's frame.
- The twig shrubs' variants are built for the median scale of the first plants the field meets (`scRef`), and their
  pictures' sizes come from the field's samples. The page meets other plants first, so the harness hands over the
  client's `scRef` per variant and its samples (`twigCheck.sets`: every set's count and checksum equal).

### Checks

| Pose | Date | Plants; twig instances | Pixels: field / twig shrubs / casters | Fallback: frame, without the field, twigs as domes (mean/max) | Fallback touched: field, twigs, casters | WebGPU: frame, without, domes | WebGPU touched (signed, block): field; twigs; casters |
|---|---|---|---|---|---|---|---|
| home_air | Dec | 3510 same; twigs 5 | 9.75 % / 0.00 % / 2.44 % | 0.001/15, 0.001/15, 0.001/15 | 0.000, 2.030, 0.000 | 0.130, 0.056, 0.130 | 0.81 (-0.001, 0.094); 1.53 (-0.500, 0.087); 0.18 (-0.001, 0.022) |
| home_air | Jul | 3510 same; twigs 5 | 11.06 % / 0.00 % / 3.24 % | 0.000/1, 0.000/1, 0.000/1 | 0.000, -, 0.000 | 0.129, 0.078, 0.129 | 0.55 (-0.006, 0.093); - (-, -); 0.20 (+0.001, 0.023) |
| home_eye | Dec | 4262 same; twigs 0 | 9.60 % / 0.06 % / 4.90 % | 0.000/7, 0.000/6, 0.000/6 | 0.000, 0.045, 0.000 | 0.354, 0.253, 0.353 | 1.30 (+0.002, 0.141); 7.25 (-0.151, 0.377); 0.22 (-0.000, 0.027) |
| home_eye | Jul | 4305 same; twigs 0 | 7.10 % / 0.14 % / 2.11 % | 0.000/1, 0.000/1, 0.000/1 | 0.000, 0.000, 0.000 | 0.747, 0.657, 0.741 | 1.83 (-0.007, 0.283); 5.78 (-0.329, 0.398); 0.82 (-0.007, 0.095) |
| home_chap | Dec | 4151 same; twigs 0 | 12.61 % / 0.04 % / 5.47 % | 0.000/9, 0.000/9, 0.000/9 | 0.000, 0.009, 0.000 | 0.325, 0.240, 0.324 | 0.94 (-0.010, 0.107); 6.14 (-0.216, 0.260); 0.22 (-0.002, 0.027) |
| home_chap | Jul | 4151 same; twigs 0 | 11.86 % / 0.10 % / 4.31 % | 0.000/1, 0.000/1, 0.000/1 | 0.000, 0.002, 0.001 | 0.372, 0.329, 0.370 | 0.81 (+0.005, 0.124); 2.84 (-0.129, 0.150); 0.37 (-0.001, 0.038) |
| home_dense | Dec | 5929 same; twigs 9 | 68.58 % / 0.13 % / 27.06 % | 0.000/27, 0.000/6, 0.000/27 | 0.000, 0.008, 0.000 | 0.681, 0.119, 0.681 | 1.07 (-0.004, 0.147); 7.14 (-0.138, 0.520); 0.41 (-0.000, 0.046) |
| home_dense | Jul | 5929 same; twigs 9 | 69.60 % / 0.14 % / 23.63 % | 0.000/23, 0.000/1, 0.000/23 | 0.000, 0.022, 0.000 | 0.480, 0.154, 0.477 | 0.83 (+0.009, 0.147); 3.00 (+0.074, 0.345); 0.54 (+0.005, 0.067) |
| lamar_air | Dec | 1063 same; twigs 2 | 0.55 % / 0.00 % / 0.00 % | 0.000/11, 0.000/11, 0.000/11 | 0.000, 1.000, 0.000 | 0.025, 0.009, 0.025 | 2.58 (+0.006, 0.164); 2.00 (+1.000, 0.052); 0.15 (+0.000, 0.016) |
| lamar_air | Jul | 1063 same; twigs 2 | 0.58 % / 0.00 % / 0.00 % | 0.000/1, 0.000/1, 0.000/1 | 0.000, -, 0.000 | 0.008, 0.005, 0.008 | 0.38 (+0.025, 0.038); - (-, -); 0.17 (+0.000, 0.008) |
| lamar_eye | Dec | 2715 same; twigs 50 | 13.00 % / 7.03 % / 5.06 % | 0.000/20, 0.000/20, 0.000/20 | 0.000, 0.000, 0.001 | 1.711, 1.145, 1.283 | 4.60 (-0.036, 0.380); 7.56 (-0.076, 0.601); 0.37 (+0.008, 0.038) |
| lamar_eye | Jul | 2720 same; twigs 41 | 16.60 % / 10.67 % / 4.03 % | 0.006/58, 0.000/1, 0.000/1 | 0.035, 0.053, 0.130 | 2.322, 1.848, 1.932 | 3.93 (-0.150, 0.603); 5.52 (-0.196, 0.867); 1.29 (-0.131, 0.166) |
| lamar_high | Dec | 447 same; twigs 2 | 0.16 % / 0.00 % / 0.00 % | 0.000/11, 0.000/11, 0.000/11 | 0.001, -, 1.583 | 0.010, 0.007, 0.010 | 1.81 (-0.041, 0.161); - (-, -); 0.00 (+0.000, 0.000) |
| lamar_high | Jul | 447 same; twigs 2 | 0.14 % / 0.00 % / 0.00 % | 0.000/1, 0.000/1, 0.000/1 | 0.000, -, - | 0.002, 0.002, 0.002 | 0.25 (-0.007, 0.031); - (-, -); - (-, -) |

Records: the field's plants, then the twig shrubs' close instances, both against the game's (count and checksum; the
pictures' atlas compared to the bit as well). The three percentages are the share of the frame the field, the twig
shrubs (their close tier and pictures against their domes) and the casters and AO change. Fallback: the frame with
everything, then without the field, then with the twig shrubs as domes (mean/max levels); then the change from the
field, the twig shrubs and the casters, compared over the pixels each touches. WebGPU: the same frames' means, then
each change's touched mean with its signed mean and 8x8 block mean.

Every record is equal at every pose on both dates: the field's plants (count and checksum), every twig set (18 variants
at Lamar, their counts and checksums) and the pictures' atlas to the bit. "-" is a change of no pixels; a touched mean
over 0.00 % of the frame is a handful of pixels (home_air's 2.03 is the twig shrubs' change over under 0.005 %).

The fallback matches at thirteen of the fourteen: every change to thousandths over its own pixels. The one left is
`lamar_eye` in July: the frame 0.006 off (826 pixels over 4 levels, largest 58; 0.026, largest 84, in a second run for the capture), the field's change 0.035, the twig
shrubs' 0.053, the casters' 0.130. It is all on twig stems and tufts in the shade of a neighbouring crown's cast shadow
(`module6_step2_3_lamar_eye_jul.jpg`, the side by side). Without the casters the frame is equal (0.000/1); with the
shadows off (`shadows=0` on the page, none in the game) every part is equal, the twigs' change 0.000. So it is the cast
shadow's tap, which the client takes per vertex of a twig mesh and the page per fragment (a depth compare is
fragment-only on WebGPU, step 1's choice). On the domes the two agree to the frame; on the twig meshes a stem is one long
triangle and a tuft a quad, so a shadow edge across one is drawn sharp on the page and as the vertices' blend in the
game. December at both tiles is overcast enough that no edge shows. Recorded as open, with a way to close it: read the
cascade per vertex with `textureLoad` on the depth texture and compare by hand (no compare sampler in a vertex stage),
four texels as the hardware's linear compare takes them.

On WebGPU the field's change is the step 1 class (0.4-4.6 levels over its pixels, signed hundredths, blocks to 0.60).
The twig shrubs' change is the largest of the field's parts, 2.8-7.6 levels over their pixels, blocks 0.15-0.87, signed
-0.08 to -0.33 where they fill more than 0.05 % of the frame (and +0.07 at home_dense in July): thin stems and tufts drawn
with alpha to coverage are all edge, so the class's grain is at its densest there. The negative signed means are small
against the grain but all but one negative; they are a few hundred pixels' worth at home and not traced further (open).
The casters' change: 0.15-0.82 levels, signed to thousandths, except `lamar_eye` in July, 1.29 signed -0.13, the same
shadow edges on the twigs as on the fallback plus the edge class.

### The WebGL client unchanged

`unchanged.sh` at `home_eye` and `lamar_eye` with the field, its casters and its contact AO in the held scene
(`prep({ shadows, shrubs, shrubCasters, twigs: false })`): the client before this step's edits (four bare exports in
`shrubfield.js`, one export and two `nodeMaterials` seams in `shadows.js`) and after, max 1, mean 0.000 at both. With
the twig shrubs on, the two loads differ (0.005 and 0.455), and they differ as much with no file changed (see Open).

### Time

`times.sh` (wall ms of the main pass; "all cascades": every cascade re-rendered each frame; WebGPU's GPU span; the CPU
submit's slope), the field with its casters in the held scene, no trees. The machine's load was 4.5-7.6 from other
sessions throughout (11.8 during the last row). One run each; at `home_eye`, where no twig shrub is within its
hand-over (0 close instances, the same 33 draws with and without), the game's wall moved by 1.2 ms between runs, which
is the noise to read the rest against.

| Pose | Parts | Game wall (all cascades) | WebGPU wall, span (all cascades), CPU slope | Fallback wall, CPU, slope |
|---|---|---|---|---|
| lamar_eye | field, twigs (50 close, 12 draws), casters | 12.99 (17.34) | 14.14, 12.67 (14.27), 0.38 | 14.58, 3.18, 3.08 |
| lamar_eye | without the twigs | 11.35 (17.47) | 13.58, 12.68 (14.13), 0.26 | 14.42, 3.06, 2.99 |
| lamar_eye | without the casters | 11.97 (17.47) | 13.96, 12.65 (14.10), 0.29 | 14.65, 3.12, 2.93 |
| home_eye | field and casters | 9.81 (14.14) | 9.40, 9.67 (10.82), 0.24 | 10.99, 2.64, 2.56 |
| home_eye | without the casters | 9.01 (14.46) | 10.42, 9.99 (11.44), 0.24 | 11.18, 2.73, 2.63 |

The twig shrubs cost the game about 1.6 ms at `lamar_eye` and WebGPU about 0.6 ms of wall and nothing measurable of GPU
span; their CPU cost on WebGPU is 0.12 ms of slope (12 more draws). The casters cost the game about 1 ms there and
WebGPU about 0.2 ms; at `home_eye` both differences are inside the noise. WebGPU's main-pass wall is above the game's
at `lamar_eye` in these runs (14.1 against 13.0) and below it at `home_eye`; with every cascade re-rendered it is below
the game's at both (14.3 against 17.3, 10.8 against 14.1). The fallback was timed once per configuration, as a record
only.

### Open

- The twig meshes' cast shadow per fragment against the client's per vertex: the one fallback mismatch (`lamar_eye`,
  July, 0.006-0.026 over the frame), with the way to close it above.
- The twig shrubs' slightly negative signed mean on WebGPU (-0.08 to -0.33 over their pixels): not traced.
- `unchanged.sh` with the twig shrubs on compares two loads of the game whose twig variants are built from whichever
  plants each load met first (`scRef`), so it cannot isolate the code; it was run with them off (below), and the twig
  code itself is untouched in the client (bare exports only).
- The page's season: still the held state's or 1 (module 7 brings grass's own; see "Module 7").

### The orchestrator's check of module 6, steps 2 and 3, and of `?grass=1` (2026-12-19, at the merge)

In the app's browser pane, at a pose the lane did not use: Lamar (`utm12n_557_4964`), December, 10:00, the 50 degree
lens, 2.5 m over the densest sagebrush the field had loaded (air 5340, -5170, yaw 0.6; the camera at 5343.1, 2005.5,
-5165.5), `prep({ shadows: true, shrubs: true, shrubCasters: true })`: 17,826 plants, 570 twig shrubs in the close
sets, 18 variants, 51 draws in the client's held scene. Both page renderers: plants 17,826 / 17,826, the checksum the
same, 611 / 611 cells, the twig shrubs 570 / 570, the atlas's sums the same, every close set the same.

- The fallback (`?gl=1`): the frame 0.010 levels from the game's (largest 21; 0.046 % of pixels over 2 levels, 0.001 %
  over 8). Without the field, with the twig shrubs as domes and without the casters, each 0.0004 (largest 13): what is
  left needs the twig shrubs and the casters together, which is the lane's open class (a twig stem at a neighbour's
  shadow edge, the cast shadow per fragment on the page and per vertex in the game). The lane met it only at
  `lamar_eye` in July; it is here in December too, at a third of that size. Each part's change over the pixels it
  touches: the field 0.018 over 54.6 % of the frame, the twig shrubs 0.035 over 27.8 %, the casters 0.040 over 24.5 %,
  each with no signed mean. The game's frame captured again after the three partial captures: equal (largest 1).
- WebGPU: the frame 1.15 levels from the game's (14.7 % over 2, 5.9 % over 8); without the field 0.78 (the eye-level
  ground class). The field's change 2.08 over 54.8 % touched (signed -0.022, 8 x 8 block mean 0.36), the twig shrubs'
  2.62 over 28.3 % (signed -0.030, block 0.41), the casters' 2.89 over 26.3 % (signed -0.020, block 0.51): the grain
  already recorded, at no shift of tone; side by side the three frames read the same
  (`scratch/webgpu-port/captures/module6_lamar_sage_orchestrator.jpg`). The page's frame captured again: 0.000
  (largest 2).
- Speed, WebGPU only, the machine busy (load 5.6, two other sessions and another app's window drawing): 17.7 ms wall
  (15.5 to 20.5; span 17.3), CPU slope 0.68, 47 draws, 1.17 M triangles. The game was not timed in the pane (its
  timings there are not to be trusted), so this pose has no comparison yet: 570 twig shrubs up close is the heaviest
  the field gets, and the lane's own `lamar_eye` had WebGPU 1.1 ms behind the game inside 1.2 ms of noise. To time, game
  against WebGPU, in the lane's harness before the ship gate is called.
- `?grass=1` (module 7, part 1), WebGPU, Lamar, `&date=07-15`, free run: the page loads, the season reads summer,
  `heightScale` 0.925, `heads` 1, `dry` 1; the shrub field is grass's own (2,230 plants about the start pose, 276 twig
  shrubs close), drawn. Nothing of grass itself is drawn yet, as the lane says.
- 506 tests pass; seven modules pass the ES-module syntax check; the WebGL client's diff is bare exports in
  `shrubfield.js`, one in `shadows.js`, and two seams in `Shadows` that only act when a caller passes `nodeMaterials`
  (the game passes none).

Not re-run by me: home, July, the lane's seven poses, and the before-and-after captures of the game.


## Module 6, step 1: the shrub field's far and near programs (2026-12-19)

`?shrubs=1` on `client/webgpu.html` builds the client's own `ShrubField` (`client/src/shrubfield.js`) from the tile, the
client's own ground function (`grass.js` `terrainHeight`, now exported) and three uniform objects of the page's own
(`heightScale`, `heads`, `dry`, set to 1 when the page runs free), without building grass. In the game these follow
grass's season: at home, 0.5, 0 and 0 on the client's date (19 December) and 0.9, 1 and 1 on 15 July; at Lamar in July,
0.92, 1 and 1. The harness hands the game's values to the page. The field
seats its plants itself each frame (`shrubs.update(camera, true, null)`, as `grass.update` calls it), and
`gpu/shrubfield.js` swaps node materials onto its two meshes:

- `shrubMaterial(field, { near })`: `VERT` / `FRAG` in TSL, the far program and (with `near`) the near one, alpha to
  coverage as in the client. The const tables of `fhLook` and `FH_TWIG` (now exported from `shrubfield.js`) and the
  field's own arrays (`fhCol`, `fhBark`, `fhLeaf`, `fhDeco`, `glowFh`, `twBase`) go into one `Table`; the leaf
  pictures, `groundAlbedo`, `canopyMap`, the cloud map and the trees' contact AO are read as the client reads them.
- Varyings are packed into vec4s by hand. WebGPU allows 16 vertex outputs; the GLSL program has 21, and three packs
  none. `vDry` is the uniform itself (it is constant over a draw).
- The cast shadow moves from the vertex to the fragment: both of the client's taps (cascade 1 at 0.3, cascade 2 at 0.6),
  each at the vertex's own shadow position passed as a varying, because a depth compare is fragment-only on WebGPU. Over a
  quad this differs from the client's per-vertex value interpolated; the numbers below show it does not reach the frame
  on the fallback (which runs the client's GLSL path on the page's GL renderer) and stays inside the edge class on WebGPU.
- `portShrubs(field)` returns the sync for the page's frame. It also sets the field's `onBeforeRender` to nothing (that
  hook hands the GL renderer to the twig shrubs' bake), hides the twig shrubs' group and keeps the instance buffer static
  between the field's own re-seats (it marks itself for upload when the field writes it).
- The GLSL's quirks are kept as written: the near program's `fdk *= mix(1., ..., lres)` reads `lres` before it is set
  (0 there, so the factor is 1); the wand loop's break is invariant across iterations and became a guarding `If`.
- Not ported in this step, and refused at build if used: the twig shrubs' pictures in the far program (`twigPicture`,
  any `twBase >= 0`). The page's field never bakes them (no GL renderer reaches it), so `twBase` stays -1 and the far
  program draws a twig shrub's dome, as the harness makes the game do.

The harness (`scratch/webgpu-port/state.js`):

- `prep({ shrubs: true })` adds the game's field to the held scene, hides its twig shrubs and sets `twBase` to -1 in the
  game. It then runs the field's own update (`ClumpField`'s, not `ShrubField`'s wrapper, which would bake the twig pictures
  again) once about the held camera. `prep` rebuilds the fine mesh about that camera, and the game's next frame re-seats
  the plants on it. Without this the held frame drew plants seated on the old fine mesh: home_chap, lamar_air and
  lamar_eye had other checksums, and the fallback was 0.7-1.8 levels off over the field.
- `dump` carries the field's state (its own uniforms, `last`, the record count, a checksum Σ a[i]·(1+i mod 97) over
  every float of the records, and the cell count). The page's `applyState` sets the uniforms, seats its own field from
  the same `last` (the field's update run until no cell is left uncached), and reports its count and checksum against
  the client's in `__wg.shrubCheck`.
- `noShrubs()` on both sides gives the frame without the field. `shrubs.sh` runs a pose on both renderers and reports the
  frame, the frame without the field, and the field's change (`treedelta.py`, with the field's pixels as the "trees").

### Checks

Six poses and one where the field fills much of the frame (`home_dense`, 3 m above home's densest chamise and
manzanita, at (5150, -5312), looking north). Each pose was run at the client's date (19 December) and at `&date=07-15`.
Shadows are on, with the terrain's and trees' casters. No trees. The shrub casters and AO are out of both
renderers. The records are the page's against the game's (count and checksum); "same" means every float equal. Levels are
of 255. "Touched" is the mean difference between the two renderers' change from the field, over the pixels the field
changes; "signed" is its signed mean; "block" is the 8x8 block mean.

| Pose | Date | Records | Field's pixels | Fallback: frame, without the field (mean/max) | Fallback: touched, block | WebGPU: frame, without the field | WebGPU: touched, signed, block |
|---|---|---|---|---|---|---|---|
| home_air | Dec | 4276 same | 6.2 % | 0.001/15, 0.001/15 | 0.000, 0.000 | 0.094/42, 0.028/27 | 1.10, -0.02, 0.120 |
| home_air | Jul | 4276 same | 6.7 % | 0.000/1, 0.000/1 | 0.000, 0.000 | 0.084/35, 0.035/19 | 0.82, -0.01, 0.122 |
| home_eye | Dec | 5029 same | 4.7 % | 0.001/20, 0.001/23 | 0.005, 0.003 | 0.268/97, 0.173/49 | 2.17, 0.01, 0.252 |
| home_eye | Jul | 4789 same | 5.1 % | 0.000/1, 0.000/1 | 0.000, 0.000 | 0.517/85, 0.398/54 | 2.47, -0.02, 0.385 |
| home_chap (6 m) | Dec | 4940 same | 6.7 % | 0.001/14, 0.001/14 | 0.003, 0.002 | 0.238/70, 0.176/39 | 1.53, 0.00, 0.172 |
| home_chap | Jul | 4940 same | 7.2 % | 0.000/1, 0.000/1 | 0.000, 0.000 | 0.244/51, 0.207/36 | 1.26, -0.01, 0.185 |
| home_dense (3 m) | Dec | 7328 same | 38.5 % | 0.000/22, 0.000/11 | 0.000, 0.000 | 0.524/168, 0.070/47 | 1.37, 0.00, 0.188 |
| home_dense | Jul | 7328 same | 40.1 % | 0.000/23, 0.000/1 | 0.000, 0.000 | 0.417/78, 0.090/41 | 1.10, 0.02, 0.195 |
| lamar_air (40 m) | Dec | 1727 same | 0.5 % | 0.001/13, 0.001/13 | 0.008, 0.001 | 0.026/78, 0.010/27 | 2.68, 0.02, 0.166 |
| lamar_air | Jul | 1727 same | 0.6 % | 0.000/3, 0.000/2 | 0.002, 0.000 | 0.009/24, 0.006/13 | 0.42, 0.03, 0.042 |
| lamar_eye | Dec | 3563 same | 3.0 % | 0.001/21, 0.001/21 | 0.002, 0.001 | 1.125/98, 1.025/53 | 3.32, -0.06, 0.305 |
| lamar_eye | Jul | 3651 same | 5.1 % | 0.000/1, 0.000/1 | 0.000, 0.000 | 1.645/143, 1.579/66 | 1.77, 0.04, 0.267 |
| lamar_high (150 m) | Dec | 938 same | 0.2 % | 0.001/16, 0.001/16 | 0.012, 0.002 | 0.012/32, 0.008/19 | 1.71, -0.01, 0.113 |
| lamar_high | Jul | 938 same | 0.2 % | 0.000/8, 0.000/1 | 0.010, 0.000 | 0.003/14, 0.002/8 | 0.28, 0.04, 0.028 |

The fallback matches at every pose, to hundredths or better over the field's own pixels. On WebGPU the field adds 1-3
levels over its pixels with a signed mean of hundredths and block means of 0.03-0.39. This is the recorded alpha-to-
coverage and silhouette class: per-pixel grain over the leaf masks, no tone shift. The frames without the field are
the earlier modules' own WebGPU classes (the eye-level ground at lamar_eye) and match before and after. `unchanged.sh` at
home_eye and lamar_eye with the field in the held scene: the game before and after this step's two bare exports, max 0
and max 1 (mean 0.000).

Timings, from `times.sh` (wall ms; WebGPU's GPU span; the fallback's CPU submit and its
slope), with no trees, the machine's load 4.6-7.1 throughout from other sessions (two other processes at 100 % CPU; none of
this lane's). Each figure is one run, so a few tenths are noise.

| Pose | Field | Game wall | WebGPU wall, span, CPU slope | Fallback wall, CPU, slope |
|---|---|---|---|---|
| home_eye | without | 6.08 | 4.65, 4.58, 0.25 | 6.33, 2.95, 2.90 |
| home_eye | with (5029 plants, 2 draws) | 7.04 / 7.08 | 5.62, 5.51, 0.38 | 6.94 / 6.57, 3.00 / 3.03, 2.94 / 2.96 |
| lamar_eye | without | 8.31 | 6.96, 6.68, 0.29 | 9.09, 3.39, 3.34 |
| lamar_eye | with (3563 plants) | 8.87 | 8.08, 7.75, 0.41 | 9.76, 3.53, 3.47 |

The field costs the game 0.6-1.0 ms of wall time here, WebGPU 1.0-1.1 ms of GPU span and the fallback 0.4-0.7 ms. On
WebGPU the field costs a little more than in the game, since the cast shadow's two taps run per fragment on the page and per vertex in the game.
WebGPU stays below the game at both poses. The first WebGPU run at home_eye with the field failed to read the page
(it had not loaded in time); the figure is the re-run's.

### Open

- The twig shrubs (step 2): their close meshes (`TwigShrubs`, `TWIG_VERT` / `TWIG_FRAG`, the tuft picture), the pictures'
  bake into `twA` / `twB` on the page's renderer, and `twigPicture` in the far program. Until then the page's twig
  shrubs (Lamar's sagebrush and snowberry, home's two) are domes everywhere.
- The shrub casters (`clumpProxies`) and the AO proxy (`ao.shrubs`) through `Shadows` (step 3).
- The page's season: `dry`, `heightScale` and `heads` are fixed at 1 when the page runs free (a summer field; the game's December at home is 0.5, 0, 0). The game derives them from
  grass's season (and `fhSeason` the foothill shrubs' season from `dry`). The harness hands the game's own values over, so
  the checks above do not depend on it; the page's free run will once grass (module 7) brings the season.

### The orchestrator's check of module 6, step 1 (2026-12-19, at the merge)

In the browser pane, 1920x1200, home (`utm10n_680_4280`), the client's date, 10:00, from main with the default lens
now 50 degrees (the lane ran at 70; the dump carries the lens), 3 m above the chaparral near 5133, -5321 looking
east-north-east (not one of the lane's poses), `prep({ shadows: true, shrubs: true })`, the page at `?trees=0&shrubs=1`.
The client's held frame: 33 draws, 0.62 M triangles; `prep` reported the field re-seated on the new fine square.
- Plants: 3733 / 3733, the checksum `same`, 711 / 711 cells, the same centre, on both backends.
- The fallback: the frame equal (largest difference 2 levels, none over 2), with and without the field; the field's
  change 0.000 over the 5.7 % of the frame it touches.
- WebGPU: the field's change 3.90 levels over 5.9 % touched (23 % over 2, 15 % over 8, largest 107), signed 0.000,
  0.41 over 8 x 8 blocks: zero-mean, the recorded classes, but above the lane's 1.1-3.3, so the shrubs' grain is one
  more thing to judge by eye at the switch (a longer lens and a lower camera than the lane's poses put more pixels on
  each shrub's edge and stipple; not traced further). The frame without the field 0.99 (1.1 % over 8), the near
  ground's class. Side by side they read the same (`scratch/webgpu-port/captures/module6_home_shrubs_orchestrator.jpg`,
  the client left, WebGPU right).
- Time, WebGPU only (load 6.0): 7.3 ms wall (span 6.95), CPU slope 0.31 ms, 120 draws. Not timed: the fallback, the game.
- 506 tests pass on the merged tree; six changed modules pass the ES-module syntax check; the WebGL client's own
  modules gain three bare `export`s and nothing else. Not re-run: Lamar, July (so the cloud bake's fix is the lane's
  measure alone), the lane's seven poses.

## Module 6, the shrub field: the stock, taken first (2026-12-19)

Written before any of module 6's porting. Read from `client/src/shrubfield.js` (1955 lines), `grass.js` (its
construction and update of the field), `shadows.js` (the field's casters and AO proxy) and from the running WebGL client
at both tiles (`scratch` inventory script, not kept: the field's meshes, materials, instance kinds, twig meshes,
shadow proxies), at `lamar_eye` and `home_eye`.

**What it is and who builds it.** `ShrubField(tile, ground, uniforms)` returns a `ClumpField` (one camera-facing quad
per plant, an instanced quad with an interleaved 8-float record: root x y z, R | H, seed, kind, rank) of the chaparral
(chamise kind 0, manzanita kind 1) and every library shrub but those two (the foothill shrubs `FH`, kind -1 - index, up
to 24). `grass.js` builds it in `Grass.build` (after baking the three leaf pictures, `shrubLeaves`) with its own
`ground` (`terrainHeight(tile)`) and its `uniforms`, of which the field reads three: `heightScale`, `heads`, `dry` (the
season's palette value, from which the field also sets the foothill shrubs' season, `fhSeason`). It is reached as
`grass.shrubs`, updated each frame by `grass.update` (`shrubs.update(camera, true, null)`), and added to the grass
group. Nothing else of grass's construction is needed: the field can be built on the page from the tile, a ground
function and those three uniform objects, without building grass. The `KIND` values 2-4 (grass.js's tuft, tussock and
oat impostors) are other `ClumpField`s with grass's own shader (`cfg.shader`): they belong to module 7, not here.

| Part (where in the client) | Meshes and materials | Tiers / hand-overs | Reads | On the GPU | At Lamar / home |
|---|---|---|---|---|---|
| The far impostor (`VERT` / `FRAG`) | `shrubfield`: one `Mesh` on an `InstancedBufferGeometry` (4 vertices, `iPos`, `iVar` interleaved, `DynamicDrawUsage`), a `ShaderMaterial` with alpha to coverage, front side | past the near hand-over (a radius per plant hashed in `nearBand`, 14-26 m), out to `band` (370-430 m, a dithered fade per plant); the density LOD (`kParams`: D0, KMIN) a rank cut; whole at the camera (`sIn`); a twig shrub hidden inside `twigBand` (9-13 m) | `groundUniforms` (`groundAlbedo`, `canopyMap`, `contactAO` .g: the trees' contact AO), `atmo` (sun, sky, haze, `cloudOnly`, `csmShadow` per vertex, two taps), `windUniforms` (`gust`), its own: `kParams`, `band`, `nearBand`, `heightScale`, `dry`, `fhCol`/`fhBark`/`fhLeaf`/`fhDeco` (24 each), `glow`, `glowFh`, `glowKind`, `glowCol`, `twigBand`, `twBase`, `twEl`, `twSize`, `twA`, `twB`, `twBark`, `twDead` | nothing baked | Lamar: 3,563 plants (sagebrush -13, snowberry -24, both twig shrubs); home: 5,063 (chamise, manzanita and 17 foothill kinds) |
| The near program (`VERT` / `FRAG` with `NEAR`) | `shrubfield-near`: a child `Mesh` on the same geometry, its own `ShaderMaterial` (`defines: { NEAR }`), alpha to coverage, `renderOrder` -1 | inside the near hand-over (whole plants, by the root's hash) | the same, and the leaf pictures `leafM`, `leafC`, `leafF` (`textureGrad`), `leafGain`, `leafGainF`, `leafMean` | the three leaf pictures are CPU canvas bakes (`bakeLeaves`, 512 px, mipmapped, `DataTexture`) | both |
| The twig shrubs' pictures (`FRAG` `twigPicture`, the far program only) | (the far mesh) | a twig shrub past `twigBand` and within `twEl` (8-12 degrees) of the horizontal, once its pictures are baked (`twBase` >= 0) | `twA`, `twB` (two atlases), `twSize`, `twEl`, `twBase` | `TwigShrubs.bake`: the skeletons drawn into two `WebGLRenderTarget`s (32 x 14 tiles of 64 px at both tiles) by `BAKE_VERT` / `BAKE_FRAG` with the main renderer, mipmapped on the CPU (`twigMips`) | Lamar: sagebrush and snowberry baked; home: two twig species (`ribes_roezlii`, `symphoricarpos_albus`) |
| The twig shrubs up close (`TwigShrubs`, `TWIG_VERT` / `TWIG_FRAG`, `TUFT_GLSL`) | `twigshrubs`: a `Group` under the far mesh, an instanced `Mesh` per species, age class and copy (36 at both tiles, each with a `-lite` copy past `TWIG_LITE`), one shared `ShaderMaterial` (double sided, alpha to coverage) with a baked tuft picture (`bakeTuft`, a `DataTexture`) | inside `twigBand` (the complement of the impostor's test) | the field's uniforms and `tuftMap` | the tuft picture (CPU); the renderer caught in the far mesh's `onBeforeRender` | both |
| Shadow casters (`shadows.js` `CLUMP_VERT` / `CLUMP_FRAG`, `clumpProxies`) | a proxy `Mesh` per clump field on the field's geometry (`grass.shrubs` and `grass.clumps`), cascades 1 and 2 (layers 6), double sided, no colour | the impostor's density LOD and band from the eye (`viewEye`), the quad facing the sun; an open crown dappled by its porosity (`clumpPor`) | `kParams`, `band`, `heightScale`, `viewEye`, `sunDir`, the wind | drawn into the cascades | both |
| Contact AO (`shadows.js` `SHRUB_AO_VERT` / `FRAG`, `ao.shrubs`) | one proxy on the field's geometry in the AO scene, after the trees' discs | the density LOD's rank cut | `kParams`, `viewEye` | into the AO map's r (half float: the ring goes below zero) | both |

So the port is, in this order: (1) the far and near programs as node materials over the client's own `ShrubField` built
on the page (`?shrubs=1`), with the per-vertex cast shadow moved to the fragment (a depth compare is fragment-only,
as the far trees found); (2) the twig shrubs (the close tier, the pictures' bake and their use in the far program);
(3) the shrub casters and the AO proxy through `Shadows` (the page's `nodeMaterials` seam). The harness compares (1)
with the client's twig shrubs set aside (their close meshes hidden, `twBase` -1, so the far program draws their domes
on both sides) and the shrub casters and AO out of both, as `prep` already leaves every caster but the terrain's and
the trees' out.

## Module 4, step 1

The near tier of one species, Douglas-fir (2026-12-19).

**The species.** `pseudotsuga_menziesii` is the only tree species planted on both comparison tiles: a stand-forming
tree at Lamar (share 0.278 of its trees) and rare at home (share 0.0012, two seeded variants, one tree near the
standard pose). It brings the canopy features the near tier has to carry for most conifers: the needle aux texture and
its own lighting (`needleNormal`), a per-plant tint (`color_var` 0.07 / 0.03), the crown's sway and flex, the shimmer,
and the bark with its hex tiling, parallax, moss, lichen and wet (`barkSurface`). Its trunk has every vertex attribute
the near trunk can have (roots, slope, a second bark layer), so the hardest case for the vertex buffers is the one
built.

**What was built.** `client/src/gpu/treegen.js`: treegen.js's GLSL in TSL, each function in the GLSL's own order of
operations (the wind tiers, `leafWave`, `crownMicro`, `crownSwayW`, `crownFlexW`, `crownLocal`, `leafShimmer`, the
plant hash; the near cards' shimmer and sway; the trunk's roots, flare, slope bend and flex; the needle normal; the bark
noise and surface; the tangent frame). `client/src/gpu/vegetation.js`: the near canopy and near trunk as node materials
(`canopyNear`, `trunkNear`) over the client's own uniform objects, with three's Lambert written out (one directional and
one hemisphere light, as `WebGLLights` sets them for these materials: `treeLights`), the drape (`SEAT_GLSL`), the LOD
band's collapse and dither, the cloud shadow, the cascades, the aerial perspective and the client's output transform;
the shadow casters and the contact-AO disc for `Shadows` (`shadowNodeMaterials`); `portVegetation`, which swaps them
onto the client's own meshes. The page (`gpu/main.js`) builds the client's own `Vegetation` for the one species
(`veg.ids = [id]`, the crown plan on a lidar tile, the season's look), so placement, variants, the near set and the
season are the client's CPU code, unchanged. `?trees=<id>` picks another species (refused unless its shaders use only
what the port has), `?trees=0` none. Every other tier of that species (close, leaf level, mid) is hidden on the page.

**What the GLSL really does** (read in the compiled programs, `scratch` dumps of the client's own shaders, then
ported as compiled, not as the source reads):
- `USE_INSTANCING` is defined in the vertex stage only, so every `#ifdef USE_INSTANCING` in the fragment is off: the
  near canopy's needle fade with distance never applies (`needleFade` is 1), and the near trunk's bark is at full
  strength at every distance (`barkNear` 1, the branch meant for single meshes).
- The trunk's normal map is read once by three's own `normal_fragment_maps` (`texture(normalMap, vNormalMapUv)`); the
  hex-blended bark normal (`barkNrmS`) is computed and not used for the normal.
- The near trunk's LOD band is 0 (no dither: its collapse at `lodR` is a cut); the near canopy's is `LOD_BAND` 15 with
  the close tier's inner hand-over over `CLOSE_BAND` 20.
- The canopy depth caster bends with the sway and the flex; the trunk's with the flex only (no slope bend, no roots).
- The canopy's normal is not flipped for back faces (the client removed the `faceDirection` flip).
These are recorded here, not changed: the port matches the client.

**Three things r186.1 needed** (also under "What r186.1 does"):
- *Eight vertex buffers.* WebGPU's limit here is 8 vertex buffers a pipeline (16 attributes). The plan counted
  attributes (12 for the near trunk, under 16) but not buffers: the trunk has 8 geometry attributes, each its own
  buffer, plus the instance matrix. And `NodeMaterial.setupPosition` emits three's own instancing for an
  `InstancedMesh` even when `vertexNode` is set, binding the matrix a second time (four more attributes, unused): 10
  buffers. The tree materials override `setupPosition` (three's instancing off; the GLSL works in the instance's own
  frame, so the matrix columns are read by hand from one `InstancedInterleavedBuffer` over the attribute's array), and
  the page gives each near mesh an interleaved copy of its per-vertex attributes (`interleaved()`: one buffer; the
  instanced `seatDc`/`slopeN` stay the client's own). Trunk: 4 buffers; canopy: 3.
- *A node first used inside an `If` is declared inside it.* The instance matrix `mat4` built from the columns was
  first referenced inside the flare's `If`, so its temporary was declared there, and the slope bend's `If` (a sibling)
  read it undeclared-as-assigned (WGSL keeps a private `var`, zero): the trunk was drawn as a pale pole from the
  origin's frame. `.toVar()` at the stage's top fixes it. Any node shared between sibling `If`s must be a `toVar()`
  made before them.
- *Per-cascade uniforms.* `Shadows` changes `U.lodR` between cascades inside one update, and `su` copies numbers once
  a frame, so the casters' `lodR` is an `onRenderUpdate` uniform reading `U.lodR` at each cascade's render.

**Time** (held frames, `compare.sh` with `SHT=1`, wall times of 16 frames to the queue idle, medians of 9; the GPU
span from WebGPU's timestamps, first begin to last end; three's timestamp sum and the WebGL `GpuTimer` were recorded
but not used, the timer reading 1.1-1.9x the wall time under this load). The load average was 5-7 throughout (two
unrelated processes held a core each; it reached 14 once, during the first home-eye run). Milliseconds, with the tree
tier on (`tm2`, after the caster fix below), and the same frame without the trees from the first run beside it:

| Pose (draws with / without trees) | WebGL wall | WebGPU wall (span) | Fallback wall | WebGL / WebGPU / fallback without trees |
|---|---|---|---|---|
| home air (37 / 35) | 6.20 | 6.36 (6.18) | 7.18 | 6.04 / 6.22 / 6.73 |
| home eye (39 / 37) | 6.74 | 7.22 (7.32) | 8.31 | 7.78 / 6.79 / 8.32 |
| Lamar air (57 / 51; 2.96 M triangles / 1.00 M) | 11.07 | 10.44 (9.16) | 10.16 | 6.61 / 7.22 / 8.05 |
| Lamar eye (50 / 44; 2.71 M / 0.87 M) | 12.82 | 10.07 (10.49) | 13.26 | 10.03 / 9.81 / 12.03 |

Run to run the same frame moved by up to 1.4 ms (the first run's trees-on walls: 6.27, 6.90, 9.66, 13.89 on WebGL;
6.46, 6.84, 9.93, 11.26 on WebGPU), so the home poses' differences are noise. The stand at Lamar, 2 M triangles of
fir, costs WebGL 2.8-4.5 ms, WebGPU 0.3-3.2 and the fallback 0.4-2.1 (trees-on minus trees-off across the two runs:
noisy). With the trees WebGPU is faster than WebGL at Lamar (by 0.6 and 2.8 ms) and 0.2 and 0.5 ms behind at home,
inside the run-to-run noise.

With every cascade re-rendered (`wall_all`, what happens when the sun or the eye moves far enough):

| Pose | WebGL | WebGPU (span) | Fallback |
|---|---|---|---|
| home air | 7.23 | 8.13 (7.26) | 7.74 |
| home eye | 8.28 | 7.82 (8.21) | 9.19 |
| Lamar air | 12.69 | 13.13 (13.93) | 14.19 |
| Lamar eye | 15.83 | 14.42 (14.39) | 17.22 |

**The casters' render-group uniform.** The first run had WebGPU's all-cascade time 4-5 ms above WebGL's at every pose
with trees, for one tree at home as for 900 at Lamar (11.2 against 7.5 at home from the air). Taking the casters off
the cascade layers one at a time put it on the canopy caster, and replacing pieces of its fragment put it on one
uniform: `leafOn`, read through `su` (a `renderGroup` uniform). The same comparison with a constant, or with a default
object-group `uniform`, cost nothing (7.0-7.7 against 10.4-11.7); a fresh `uniform().setGroup(renderGroup)` cost the
same as `su`. No pipeline was built per render (13 pipelines before and after, CPU 0.4 ms an update). Not found: why a
render-group uniform in the fragment stage of a material drawn in three `render` calls costs about 1.3 ms of GPU time
a render (likely the render group's buffer rewritten between passes that read it, which serialises them; the
vertex-stage `lodR` and eye uniforms of the same material, also render-group, cost nothing). The casters' `leafOn` is
now an object-group uniform; all-cascade time with trees went from 11.22 / 12.09 / 16.86 / 18.47 to the table's.

**CPU submit** (16 frames submitted back to back, the queue idle first; ms a frame, trees on): WebGL 0.14 / 0.13 /
0.15 / 0.14; WebGPU 0.28 / 0.31 / 0.40 / 0.51; fallback 3.1 / 3.3 / 4.8 / 4.0. A draw of the tier, from the trees-on
minus trees-off difference at Lamar (6 draws): WebGL 3-4 microseconds, WebGPU 8-12, the fallback 90-120. The fallback
spends 3-5 ms of CPU a frame on this page before the trees (it did not show in step 2's wall times, which overlap CPU
and GPU); at 100 microseconds a draw it will be the fallback's limit as the tiers come, which bears on clause 2 of the
ship gate.

**The seam in `Shadows`** (the first edit to the WebGL client beyond `export`s): a `nodeMaterials` constructor
argument, `null` by default. When given, its `depth(defines, src, side, U)` may return a node material for a caster
(the page's for the near trunk and canopy; `null` for anything else falls back to the GLSL one) and its `ao()` the
contact-AO disc material. The WebGL client passes nothing, so its code path is the same expression with a `null`
check in front.

**Held frames** (`compare.sh` with `PREP='{shadows:true,trees:"pseudotsuga_menziesii"}' TREES=1 NT=1`; the four poses
in `scratch/webgpu-port/trees.sh`; `AO=1` adds the AO map readback). On the WebGL client `state.js` `prep({ trees })` moves that species' near trunks and canopies
into the terrain-and-sky scene with the sky's two lights, keeps only the terrain's and those meshes' shadow proxies
and only their AO discs, and moves the close tier's hand-over out of reach (the page has no close tier, so the near
cards draw at every distance on both). Everything else the client draws (other species, other tiers, shrubs, grass,
rocks, water, animals) is out of the scene. The dump carries the wind (time, direction, strength), the bark's weather,
the LOD and drape uniforms, the material values and each near set's matrices, drape and slope; the page re-chooses its
own near set about the same eye with the client's code and checks it against the dump (`treeCheck`: equal to the bit
at every pose, 912-952 trees at Lamar's eye), then draws the client's. The live weather is held by the dump, as in step 2.

Two numbers per renderer. **Frame**: the whole frame against the WebGL client's (mean levels; share of pixels over 2,
over 8; largest), so the terrain's own differences are in it (the eye poses on WebGPU, step 2). **Trees' change**:
each renderer's frame minus its frame with the trees, their casters and their AO discs off (`noTrees`), the two changes
compared over the pixels the trees change in either (`treedelta.py`: mean; over 2, over 8; largest). This isolates
what the port draws.

| Pose | Pixels the trees change | WebGPU frame | WebGPU trees' change | Fallback frame | Fallback trees' change |
|---|---|---|---|---|---|
| home air (5060, -5010, 30 m up, one fir 70 m off) | 0.5 % | 0.03; 0.24 %, 0.03 %; 59 | 0.43; 5.1 %, 2.2 %; 59 | 0.001; 0.01 %, 0 %; 14 | 0.01; 0.4 %, 0.1 %; 11 |
| home eye (5125, -5040, the fir 17 m ahead) | 5.3 % | 0.20; 1.8 %, 0.1 %; 229 | 0.45; 2.5 %, 0.9 %; 229 | 0.006; 0.02 %, 0.01 %; 103 | 0.006; 0.1 %, 0.01 %; 25 |
| Lamar air (4050, -3950, 40 m up, a stand 100 m ahead) | 4.0 % | 0.06; 0.7 %, 0.3 %; 53 | 0.59; 9.8 %, 2.1 %; 53 | 0.03; 0.2 %, 0.2 %; 29 | 0.001; 0.02 %, 0.01 %; 18 |
| Lamar eye (4054, -4028, inside the stand) | 35 % | 1.20; 9.8 %, 5.5 %; 234 | 0.54; 3.6 %, 1.5 %; 234 | 0.000; 0 %, 0 %; 13 | 0.001; 0.01 %, 0 %; 19 |

The fallback draws the trees as the WebGL client does to within its own load-to-load noise: the near tier, its wind
at the held time, its drape, its shadows (cast and received) and its AO discs. (The fallback's largest frame
differences, 103 at home's eye and 29 at Lamar's air, sit at the same terrain spots in the WebGPU frame and are not in
the trees' change.)

On WebGPU the trees match except along edges: the differences over 8 levels are single pixels on the cards' alpha-
tested outlines and on the thin limbs' silhouettes, scattered over every tree, not a shift or a colour (the side-by-
sides show the same trees, the same light and the same shadows; the mean change the trees make is the same to 0.1 %).
Ruled out: the card map's mip levels (the client builds them on the CPU, `generateMipmaps` off, and both renderers
upload the same 9 levels); anisotropic filtering (at 1x on both renderers the edge differences stay, 2.1 % over 8 at
Lamar's eye); the near set (bit-equal); the wind time (held, and the fallback, which runs the same node materials,
matches). Not tested: Metal's own compile of the WGSL (fast-math contraction of the vertex position's multiply-adds,
which would move an edge by a fraction of a pixel and flip an alpha-tested pixel; the micro patch's remaining
difference was traced to the same class of float32 rounding). Recorded as not matched on edges, matched elsewhere.

**The orchestrator's check (2026-12-19, in the app's browser pane, another Chromium).** Lamar's eye pose, the WebGL
client held by `state.js` `prep({ shadows: true, trees })`, its state applied to the page: 50 draws and 2.71 M triangles
on the client, the page's near set equal to the client's (441 + 454 + 17 trees). The trees' change over the 35.1 % of
pixels they touch: mean 0.53 levels, 3.3 % over 2, 1.5 % over 8 (the table's 0.54; 3.6 %, 1.5 %); the whole frame 1.12
(the table's 1.20); the same WebGL frame rendered twice differs by at most 8 levels on a handful of pixels. Side by
side and at 2x the trees, their light and their shadows are the same; the differences are single pixels on the cards'
outlines. Wall time with the trees (16 frames to the queue idle, load average 6): WebGL 12.1-12.6 ms, WebGPU 10.0-11.7;
with every cascade re-rendered 15.3 and 15.5. The page's CPU figure did not reproduce there: `__wg.cpu` read about 2 ms
a frame with the trees and the same with them hidden (4.7 ms at K=4), so in that browser it measures a fixed cost per
round, not the draws; the WebGL client's read 0.14 as in the table. The trees add no CPU that the pane could measure.
The WebGL client loads and plays with the seam in place, no console errors; the 506 tests pass on the merged tree.
Not re-run: the other three poses, the fallback, the function grid, the AO map readback, `unchanged.sh`.

**What the next tiers will need** (from this one):
- *Vertex buffers, not attributes, are the limit.* Every tier with more than about six per-vertex attributes needs the
  page's `interleaved()` copy (or the client's geometry built interleaved, which would change the WebGL side). The
  close canopy (+`leafHand`), the mid canopy (+`cardOff`) and the leaf level (six vec4 + two) all pass through it; the
  leaf level's six instanced vec4s are six instanced buffers unless they are interleaved too (one
  `InstancedInterleavedBuffer`, as the matrix columns are).
- *Every tier's material needs `noInstancing`* (three's own instance matrix would be bound again).
- *The quirks above apply per tier*: read each tier's compiled GLSL (`USE_INSTANCING` off in fragments, which
  `#ifdef`s are live) before porting it, not the source.
- *Mid and far casters* are different materials in `Shadows` (octahedra, crown ellipses): the seam's `depth()` sees
  their `defines` and returns `null` today, so they would fall back to GLSL `ShaderMaterial`s, which WebGPURenderer
  cannot draw. Each needs its node material before its tier is turned on.
- *Several species at once*: `canopyNear` refuses a species whose shaders use features it does not have (broadleaf
  cards without the needle aux, no `color_var`, `leaf_on_var`, the squirrel cut with `sqCutA.w` > 0, a canopy without
  `seatDc`). Each refusal names the feature, so the next species shows what to port.
- *The CPU side*: the tier adds two draws per seeded variant with trees in reach (trunk and canopy) to the frame and
  the same again to each of cascades 0 and 1: at Lamar's stand 6 draws in the frame (three variants), up to 12 in the
  shadow maps, for one species. At 8-12 microseconds a draw on WebGPU (below; 3-4 on WebGL) every species and tier
  together stays well inside a frame, but the fallback's 90-120 microseconds a draw does not: see "Time".
- *No `renderGroup` uniform in a material drawn several times a frame* (the casters, drawn once per cascade): see
  "Time". The lit materials' `su` uniforms are drawn once a frame and cost nothing measurable; the casters now read
  `leafOn` as an object-group uniform.

**Function check** (`fn.html`, `gpu/treeTest.js`, 15 cases on the 64 x 64 grid): the wind tiers, `leafWave` with its
gate, slow and `leafShimmer`, `crownMicro` and `crownSwayW` (cards), `crownFlexW` and the twigs' sway, each at a breeze
(windStrength 0.25), a fresh wind (0.45) and a gale (0.9); `crownLocal` on a sheared, scaled instance at x = 5000; the
plant hash and phase over the whole tile; the bark's value noise and hashes. The GLSL is treegen.js's own
`LEAF_WAVE_GLSL` and bark functions. WebGPU: 0 everywhere but the twigs' flex (at most 1.0e-5 on a value scaled by 10,
relative 4e-4) and `crownLocal` (1.2e-7). Fallback: at most 1.2e-7. The cases' means are not trivial (the gale's
trunks 0.55, the breeze's 0, as the tiers say).

**Contact AO, the map itself**: both renderers' AO maps read back at Lamar's stand (the near trunks' 912 discs about
the same centre, 39 % of the 512 x 512 texels covered): WebGPU equals the WebGL client's to the half float's precision
(largest difference 0.0005; the rows are stored the other way up, as three's render targets are on WebGPU). The
fallback's readback of an RG half-float target returns nothing in r186.1 (`readRenderTargetPixelsAsync`, length 0),
so its AO is checked by the frames only (the trees' change above, which includes the discs).

## Module 4, step 2: the mid tier's shadow casters (2026-12-19)

**What was built.** The crown ellipsoids `Shadows` draws for the mid trees (`shadows.js` `crownCaster` with `LOD_MID`:
an octahedron per mid instance, scaled to the crown, back faces, dropped inside the near tier's `lodR` and beyond the
hand-over `farR.x`) as a node material: `gpu/vegetation.js` `ellipsoidDepth`, returned by the seam's `depth()` when
the defines carry `LOD_MID` and no canopy, trunk or `ALPHA`. As the near casters: `lodR` through `onRenderUpdate`
(`Shadows` moves it between cascade renders), the eye and `farR` as render-group uniforms in the vertex stage only, the
fragment a constant. Nothing in the WebGL client changed.

`?mid=casters` on the page keeps the mid meshes (so `Shadows` makes their proxies) but puts them on layer 31
(`CASTER_LAYER`), out of the main camera; `state.js` `prep({ mid: 'casters' })` does the same on the WebGL client
(keeps the mid meshes' proxies, adds none of them to the scene). The page re-chooses the mid sets about the same eye
with the client's code and checks them by checksum (the matrices and seats, `treeCheck` `mid`): equal at Lamar at
every pose (6731 + 6621 + 363 + 13 trees from the air), at home's eye (92); at home from the air the 90 trees'
checksum differed, but the same trees stand in both, to the bit, in another order (home is a lidar-crown tile; the
check now compares small sets' positions sorted as well): the order changes nothing drawn.

The far tier's casters (`Impostors.casterMaterial`, `CASTER_VERT`/`CASTER_FRAG`) are written as a node material
(`gpu/impostors.js` `farCasterMaterial`, not committed) but not checked: they need the far tier's records on the page
("What the far tier needs" below). `Shadows` asks `far.casterMaterial(crowns)` directly, so the page needs no seam for them: it passes a
`far` whose `casterMaterial` is the node one.

**Checks.** What the mid casters change: each renderer's frame minus its frame with the mid casters' sources hidden
(`scratch/webgpu-port/midoff_gl.js`, `midoff_wg.js`: the mid canopies invisible, every cascade re-rendered), compared
between renderers over the pixels they change.

| Pose | Pixels the mid casters shade | WebGPU | Fallback |
|---|---|---|---|
| home air | none (no mid fir casts into view) | | |
| Lamar air | 0.04 % | largest 2 | 1.1 % over 2, 0.1 % over 8 (of 0.04 %) |
| Lamar eye | 0.35 % | 0.11; 2.1 % over 2 | 0.002; 0.06 % over 2 |
| Lamar high (below) | 11.9 % | 0.085; 0.25 % over 2, 0.01 % over 8; 25 | 0.069; 0.11 % over 2, 0 % over 8; 3 |

The four standard poses hardly see the mid casters (the near tier's own shadows cover the near ground), so a fifth pose
was added to `trees.sh`: **Lamar high**, 150 m over the stand (4050, -3950), pitched 0.35 rad further down
(`OVRJS`), at 17:00 on 15 July (`HOUR=17 GLQ='&date=2026-07-15'`) with the haze thinned to 0.0001 (`OVR`) so the
distant ground is not washed out: long shadows from the mid firs over the valley. There the whole frame matched: WebGPU
0.09 levels (0.9 % over 2, 0.3 % over 8, largest 59), the fallback 0.07; the side-by-sides show the same shadows.

**Found, not chased:** at Lamar from the air and from high a band of terrain (about x 1600-1950, y 440-640 in the 2880 x
1620 frame, a strip of valley floor some 2-3 km off) is yellow-green on the page and blue-grey on the client, on both of
the page's renderers and with the trees off: a terrain port difference at a distance and angle the step-2 poses did not
see. It is the frames' worst block at those poses and is outside every tree number here (the trees' change subtracts it).

## Module 4, step 3: Douglas-fir's mid tier (2026-12-19)

**What the tier is.** Douglas-fir's `lod.mid_canopy` is `'blobs'`: the mid canopy is a few lumpy crown shells with
vertex colour, no map, no `cardOff`, no needle data (read from the client's compiled program, taken from the renderer's program
list in the browser: a `MeshLambertMaterial` with the near canopy's
shimmer, dither and leaf-rank patches and none of its card or needle ones). The mid trunk is the near trunk without the
bark texture (plain vertex colour). Both draw every mid instance, the near/mid hand-over by dither.

**What was built** (`gpu/vegetation.js`):
- `lodMid(L, I, band, fade)`: the client's `lodPatch` for the mid side: the instance collapses inside `lodR - band` and
  beyond the far hand-over; the canopy's fade `vLodT` is the near/mid band's (30 m about `lodR`) times the far
  hand-over's (`handover.r`, 35 m about `farR.x`), the fragment discarding where the screen dither is over it. The
  trunk has no band (it switches at `lodR`, as in the client).
- `canopyBlobs(mat, spec, L)`: the blob canopy. Vertex colour times the plant tint, the leaf rank against `leafOn`,
  the shimmer (`shimmerSway` with the mid flag: the client's mid canopy has the shimmer and the whole-crown bow
  `crownFlexW` but not the near cards' sway), the drape (`applySeat`), Lambert with `normal *= faceDirection`, the sun
  through the cloud and cascade shadows (normal offset 1.5, 1.5, soft), the hemisphere, the shimmer's highlight mix,
  aerial perspective, the client's tone map. It refuses a material it does not know (a map, `leafTrans`, any other
  `userData` patch), naming the key.
- `trunkMid(mat, L)`: plain Lambert trunk with the crown bow when `windTrunks()` is on, shadows, atmosphere.
- `portVegetation(veg, id, { mid: 'draw' })` puts both on each variant's mid meshes, interleaves their geometry
  (position, normal, colour, uv, leafRank, seatDc: the mid canopy's attributes are checked against that list) and
  sets the seat attribute static.
- `gpu/treegen.js` `shimmerSway(..., mid)`: the mid flag adds only the crown bow.

On the client `prep({ mid: true })` adds the species' mid trunks and canopies to the held scene with their shadow
proxies (ellipsoids and the mid trunk casters). The page's query is `?mid=draw`.

**A harness fix found here:** `compare.sh` gave the client's date (`GLQ='&date=…'`) to the client only, so at Lamar
high the page drew July's terrain from the dumped state but grew its trees in December's colours (the season of its
own date, `veg.setLookSteps`): the mid canopies 1-1.5 levels darker on both renderers over every row. The near tier had
not shown it because the dump carries the near canopy's colour. `compare.sh` now passes the date on.

**Held frames** (`WQ=mid=draw PREP='{shadows:true,trees:"pseudotsuga_menziesii",mid:true}'`, `trees.sh` at the five
poses; frame against the client's: mean; over 2, over 8; largest. Trees' change as in step 1, now the near and mid
tiers together with their casters):

| Pose | Pixels the trees change | WebGPU frame | WebGPU trees' change | Fallback frame | Fallback trees' change |
|---|---|---|---|---|---|
| home air | 0.5 % | 0.031; 0.25 %, 0.03 %; 33 | 0.55; 7.0 %, 2.5 %; 33 | 0.001; 0.01 %, 0 %; 15 | 0.01; 0.5 %, 0.14 %; 13 |
| home eye | 5.4 % | 0.20; 1.8 %, 0.12 %; 224 | 0.51; 2.7 %, 1.1 %; 224 | 0.006; 0.02 %, 0.01 %; 103 | 0.00; 0.1 %, 0.01 %; 34 |
| Lamar air | 12.2 % | 0.17; 2.3 %, 0.6 %; 101 | 1.12; 16.5 %, 3.5 %; 101 | 0.031; 0.2 %, 0.17 %; 60 | 0.01; 0.1 %, 0.04 %; 60 |
| Lamar eye | 36.3 % | 1.15; 9.2 %, 5.2 %; 233 | 0.63; 3.9 %, 1.8 %; 233 | 0.001; 0.01 %, 0 %; 54 | 0.00; 0.03 %, 0.01 %; 54 |
| Lamar high | 20.0 % | 0.31; 4.7 %, 1.0 %; 84 | 1.09; 16.9 %, 3.8 %; 84 | 0.088; 1.3 %, 0.2 %; 64 | 0.08; 0.6 %, 0.04 %; 64 |

The fallback draws the mid tier as the client does (0.04 % of the trees' pixels over 8 at worst; its frame's largest
differences are the terrain band above and step 2's terrain spots). The mean change the trees make is the same to
0.5 % on both renderers at every pose, and the signed difference over the trees' pixels at Lamar high is -0.03 levels.

On WebGPU the mid tier shows the near tier's edge class, more of it because a blob crown at a few hundred metres is
mostly outline: with the near tier hidden (`nearoff_wg.js`), the mid tier alone at Lamar from the air differs by 1.36
levels, 19.7 % over 2, 4.1 % over 8 of its pixels; 93 % of WebGPU's pixels over 8 and 79 % of those over 2 lie on
edges (a pixel whose 8 neighbours in the client's frame differ from it by more than 8), against 64 % of the trees'
pixels being edges; the crops show single-pixel speckle along the crowns' outlines, no shift in colour or light. With
the shadows off the share stays (16.6 % over 2, 3.5 % over 8), so it is not the shadow lookup. Recorded as for step 1:
not matched on edges, matched elsewhere.

**Not checked by a function grid:** the tier's new shader maths is selection (`lodMid`'s distances and clamps, the
dither compare) and Lambert; its wind is `crownFlexW` and `crownLocal`, gridded in step 1. The frames on the fallback
are the check.

**Time** (`scratch/webgpu-port/times.sh`: wall ms a frame, 16 frames to the queue idle, medians; WebGPU's GPU span
beside it; "all" with every cascade re-rendered each frame. The machine's load average was 6-10 throughout, from
other processes: a millisecond either way is noise.)

| Pose (mid tier drawn) | Draws, triangles | WebGL wall / all | WebGPU wall (span) / all (span) | Fallback wall / all |
|---|---|---|---|---|
| home air | 39, 0.74 M | 6.42 / 7.86 | 6.16 (5.62) / 6.69 (6.41) | 6.50 / 6.92 |
| home eye | 42, 0.80 M | 7.63 / 8.79 | 6.75 (6.18) / 7.75 (7.77) | 8.67 / 8.92 |
| Lamar air | 65, 11.5 M | 15.42 / 19.72 | 11.28 (12.62) / 19.82 (19.41) | 14.24 / 19.31 |
| Lamar eye | 58, 11.1 M | 14.59 / 22.07 | 12.24 (13.21) / 22.32 (21.17) | 15.16 / 21.29 |
| Lamar high | 65, 11.5 M | 13.27 / 17.26 | 13.86 (13.31) / 19.33 (18.42) | 14.06 / 18.59 |

At Lamar high with the near tier only, then with the mid casters added (step 2), then with the mid tier drawn: WebGL
11.36 / 12.29 all, 9.81 / 13.08, 13.27 / 17.26; WebGPU 9.55 / 11.04, 10.22 / 11.81, 13.86 / 19.33; fallback 10.89 /
12.51, 11.31 / 12.85, 14.06 / 18.59. The ellipsoids add about 0.8 ms with every cascade re-rendered on WebGL and on
WebGPU (an earlier run at a lower load read 2.2 and 1.0); the mid tier's 8.5 M triangles of blob crowns (about 13 000
crowns at Lamar, each a few hundred triangles) add 2-4 ms to the frame and 4-7 with every cascade, about the same on
the three renderers: the tier is triangle-bound, and the three draw it alike.

**The CPU measure** (`__wg.cpu`, `__p.cpu`). It times K frames submitted back to back after the queue has gone idle,
per frame. Its reading in the app's browser pane (a fixed 2 ms a frame at K = 16, trees or none, 4.7 at K = 4) fits a
fixed cost per round, not per frame: 16 c + F = 32 ms and 4 c + F = 19 ms give F of about 14 ms, a display frame,
and c of about 1.1 ms. A displayed canvas (the pane) presents through a swap chain and can wait for a free image on
the round's first frame; a headless one has none to wait for. So both pages now also report the **slope**: (time of
2K frames - time of K frames) / K, with the round's fixed cost taken out. Headless it equals the old figure within
0.01-0.09 ms (table), as it should where no fixed cost exists. Not checked in the pane (the pane is Aaron's), so
whether the slope there reads the headless figures is open; the slope is the figure to trust there.

| Pose | WebGL cpu / slope | WebGPU cpu / slope | Fallback cpu / slope |
|---|---|---|---|
| home air | 0.137 / 0.106 | 0.300 / 0.294 | 3.21 / 3.08 |
| home eye | 0.144 / 0.113 | 0.394 / 0.350 | 3.63 / 3.36 |
| Lamar air | 0.156 / 0.138 | 0.438 / 0.400 | 5.17 / 4.83 |
| Lamar eye | 0.169 / 0.144 | 0.394 / 0.375 | 4.47 / 4.39 |
| Lamar high | 0.156 / 0.156 | 0.481 / 0.387 | 5.24 / 5.11 |

**CPU per draw**, from the slope with and without the mid tier at Lamar high (57 against 65 draws in the frame):
WebGL 3 microseconds, WebGPU 3, the fallback 85 (0.131 / 0.156, 0.363 / 0.387, 4.44 / 5.11 ms); step 1's figures from
the near tier on and off were 3-4, 8-12 and 90-120. The WebGPU figure is within the noise of the measure
(0.02-0.05 ms a frame between runs), so 3-12 microseconds is the honest range; the fallback's 85-120 stands.

**The orchestrator's check of the mid tier (2026-12-19, in the app's browser pane, another Chromium).** Lamar from the
air (4050, -3950, 40 m up, 10:00), the client held by `prep({ shadows: true, trees, mid: true })`, the page at
`?mid=draw` with the client's state applied: 65 draws and 11.47 M triangles on the client; the page's near sets equal
(446 + 489 + 17) and its mid sets 6731 + 6621 + 363 + 13 trees. The trees' change over the 12.5 % of pixels they touch:
mean 1.09 levels, 16.2 % over 2, 3.4 % over 8, signed +0.02 (the table's 1.12; 16.5 %, 3.5 %); the whole frame 0.14
(the table's 0.17); with the trees off the two frames differ by 0.01. Side by side the stand, its shadows and the haze
are the same. Wall time, nothing else running beside it, load average 6: WebGL 15.2-15.7 ms, WebGPU 12.8-13.3 (span
12.2); with every cascade re-rendered 19.7 and 19.9. The `slope` measure works in the pane: WebGPU 0.54 ms a frame
where the plain figure still reads its fixed 2.2, WebGL 0.14 by both. The WebGL client loads with no console errors;
the 506 tests pass on the merged tree. Not re-run: the other four poses, the fallback, the casters alone, the bake's
bit comparison. Not looked into: the strip of valley floor the lane saw differ on the page with the trees off (a
terrain difference at Lamar from 150 m; at 40 m the tree-less frames differ by 0.01 levels).

## Module 4, the far tier: where it stands (2026-12-19)

Written before the draw; step 4 (below) carried out the list under "What the far draw still needs". Two things are settled
here; the draw is not written.

**The atlas bake needs no port.** `Impostors.build(null)` (the client's own class, on the page's tile) bakes with the
client's `impostorBake.js` in a WebGL context of its own: the bake's `WebGLRenderer`, made when no renderer is given
and lost again at the end (`forceContextLoss`), a path the client already has. On the WebGPU page and on its fallback
the result equals the WebGL client's own bake (its far `bakeList` baked again on its renderer) to the bit at Lamar:
the same 156-entry bake list, the 1280 x 2432 atlas, every mip level of the albedo and normal atlases, the frames and
the cell extents (`scratch/webgpu-port/bake_sum.js`, checksums). It takes 1.8 s on the page against 0.5 s on the client
(a new context and its compiles). What it costs: one more WebGL context while it runs (Chromium allows sixteen a
process; the page has none other on WebGPU, and one on the fallback), and a WebGPU-only page still needs WebGL2 for
the bake. A node-material bake would remove both; it needs the bake's `VERT`/`FRAG` as node materials, three's
`readRenderTargetPixelsAsync` in place of the synchronous read (WebGPU has no other: the bake's generator can yield the
promise, `runSliced` waits for it), and the CPU passes (`downsample`, `pad`, `mips`, `cellExtents`, `needleThinness`,
module-private) exported. Not needed to draw the tier; recorded as the choice for Aaron (below).

**The far casters** are written as a node material (`gpu/impostors.js` `farCasterMaterial`, from `CASTER_VERT` and
`CASTER_FRAG`, with `farGrowth` from `GROWTH_GLSL`; `smoothstep` with reversed edges written out, as both clients'
compilers emit it), not yet used or checked. `Shadows` calls `far.casterMaterial(crowns)` on the `far` it is given, so
the page passes a `far` whose `casterMaterial` returns the node one: no seam.

**What the far draw still needs** (in order):
1. `VERT`/`FRAG` (`impostors.js`, about 150 lines) as one node material with two variants (`BILLBOARD`, and `NEEDLE`
   when `Impostors.update` asks for it): `uniformArray`s for `frame`, `hrange` (NT), `vext` (NT x 5 vec4: up to 320),
   `tint`, `needle`, `needleTint`, `leafT` (NS), packed with `Table` if they pass the 12 buffers a stage; `iPos` and
   `iA` as one instanced interleaved buffer (the client's `sectorGeometry` already interleaves them, `DynamicDrawUsage`:
   set static, the rebuild sets `needsUpdate`); the quad's three paths (ring crossed quads, billboard with its two
   views' blend and mirror, the cap with its edge-on fade); the wind's lean faded by `swayPx` (each sector mesh's
   `onBeforeRender` sets it, which WebGPURenderer calls too); per-vertex sun, cloud shadow and haze (`cloudShadow` is
   `cloudOnly` times `csmShadow(p, 0, 0, 2, 0)`, which the page's `csmShadow` takes as it is); the fragment's two atlas taps, the
   `textureGrad` normal taps after the discards (gradients first, as the GLSL), the smooth-max sun, the hemisphere at
   N and -N, the needle term, and alpha to coverage (`alphaToCoverage: true` on the node material, the canvas
   multisampled as now).
2. The atlases on the page: `releaseTexture` drops their bytes after the first upload on WebGPU too; the client's
   banded upload (`uploadSteps`, `gpuUpload.js`) is WebGL-only (`canBand`), so the page uploads them whole.
3. The harness: `state.js` `prep({ far: true })` (the client's far sectors in the held scene, their casters kept, the
   mid tier with them so the hand-over at `farR` is complete), the page's `?far=1` building `Impostors` after the
   vegetation, its records checked against the client's (`count`, `castCount` and a checksum of the sector buffers),
   `far.update(camera, veg.radius)` each frame and the dump carrying the eye it was rebuilt about. Poses: Lamar high
   shows the hand-over band (about 1.2 km) and far sectors to the horizon.
4. Checks as for the mid tier, plus the hand-over band alone (mid and far crossing at `farR`).

**For Aaron:** whether the WebGPU client may keep baking its far atlas in a short-lived WebGL2 context (it works today,
equal to the bit) or the bake should be ported to node materials before WebGPU can ship alone.

## Module 4, step 4: the far draw (2026-12-19)

The far tier draws on the page for one species, Douglas-fir, on WebGPU and on the fallback: the client's own
`Impostors` (records, chunks, rebuilds every 80 m, season, its atlas baked by its own code as above) with its sector
meshes' materials swapped for node materials. The casters are not yet used (step 5).

**What was built:**
- `gpu/impostors.js`: `farMaterial(far, { billboard, needle })`, `VERT`/`FRAG` as one node material in the GLSL's own
  order of operations: the hand-over with the mid tier (`midShare`, the dither against it), `farGrowth` (distance
  thinning, crown keep, shrub widening, per-tree variety), the size and lean, the quad's three paths in `farView` (the
  ring's crossed side quads, the billboard's two nearest of eight views with their blend and mirror, the cap with its
  edge-on fade), the trim to the views' extents (`farTrim`) and the atlas cells (`cellUv`, `farUv`), the far-tree
  wind (the lean by `crownFlexW`, faded in by `swayPx`, which each sector mesh's `onBeforeRender` still sets), the
  per-tree sun, cloud shadow, sky and haze split (`atmoSplit`) as varyings, the tint, leaf light and needle light;
  the fragment's two atlas taps and their blend, the sharpened alpha, the discards, the normal taps by `.grad()` with
  the gradients taken first, the smooth-max sun, the hemisphere at N and -N, `clientOutput`. Alpha to coverage
  (`alphaToCoverage = true` on the node material). The seven small arrays (`frame`, `vext`, `hrange`, `tint`,
  `needle`, `needleTint`, `leafT`) packed into one uniform buffer (`shared.js` `Table`). `portFar(far)` swaps the ring
  and the six far sectors' materials for these (a variant per `BILLBOARD` / `NEEDLE` as `Impostors.update` leaves its
  own materials' defines) and sets their instance buffers static.
- One change of place from the GLSL: the cast shadow. The client's per-vertex `cloudShadow(eye + r)` is `cloudOnly`
  times one hardware-PCF tap of `csmShadow`; a depth compare is fragment-only in r186.1 (below), so `cloudOnly` stays
  per vertex and the one tap moves to the fragment, at the same point (the tree's mid-crown, constant over the quad,
  passed as a varying). The needle term, which the GLSL scales by the shadowed `vSun`, takes the tap in the fragment
  too.
- `gpu/farOnly.js`: `farOnly(far, species)` keeps one species' records (chunks rebuilt, rank order kept) and
  `farSums` checksums the meshes' instance buffers; used by the page and by `state.js`.
- `gpu/main.js`: `?far=1` builds `Impostors` after the vegetation (with the tile's crown plan), keeps the `TREES`
  species' records, sets the season and calls `far.update(camera, veg.radius)` each frame; `?far=all` every species
  (not checked). The state carries the far tier's centre, radius, eye and season uniforms; `applyState` rebuilds about
  the same centre and checks the records and uniforms against the client's. The WebGPU canvas is now opaque by default
  (`?alpha=1` the old way), and the fallback's capture clears the canvas's alpha to 1 before `toDataURL` (below).
- `gpu/farTest.js`: the function grid's far cases (below).
- Client modules: `impostors.js` `GROWTH_GLSL` exported (a bare `export`, for the function grid). Nothing else.

**The harness:** `state.js` `prep({ far: true })` puts the client's far sectors in the held scene (kept to the species
by `farOnly`; `far: 'all'` every species; `farCasters: true` keeps their shadow proxies), the dump carries the far
state, `noTrees` hides the far tier too, and the capture clears alpha (as the page's). `far.sh [pose...]` runs
`compare.sh` for both page renderers with `PREP='{shadows:true,trees:"pseudotsuga_menziesii",mid:true,far:true}'` and
`WQ=mid=draw&far=1`, captures each frame without the trees, without the far tier (`faroff_gl.js`, `faroff_wg.js`) and
without the mid tier (`midoff_*`), and prints the frame, the trees' change (all three tiers), the far tier's own change
(`treedelta.py` on the far-off frames), the hand-over band (`banddelta.py`: pixels both the far tier and the mid
canopies change, in either renderer) and `farcrop.py` (the 240 px window with most far pixels, side by side, the share
of WebGPU's pixels over 8 on edges). A new pose, `lamar_far` (6000, -3000, 150 m up, looking east, `trees.sh`): the
best far coverage of a scan of the tile (5 % of the frame Douglas-fir impostors), the ring's crossed quads and the
hand-over band in view; run at 17:00 on 15 July with the haze thinned (`HOUR=17 GLQ='&date=2026-07-15'
OVR='{"hazeDensity":0.00001}'`). The other poses as `trees.sh` has them (the client's date, 10:00).

**The records check** (every pose, both renderers): the page's far records equal the client's (91 118 at Lamar), so do
the drawn count (47 997 at Lamar far), the caster count (19 696) and the checksum of every sector's and the caster
mesh's instance buffer; the uniforms compared (`thin`, `nearRadius`, `crownKeep`, `grid`, `frame`, `vext`, `hrange`,
`needle`, and by hand `tint`, `leafT`, `needleTint`) are equal. The near set is the same and the mid sets equal.

**Function grid** (`fntest.sh "only=far.view.billboard,far.view.crossed,far.view.axes,far.view.vF,far.trim,far.uv.billboard,far.growth,far.growth.cast"`,
64 x 64; `GROWTH_GLSL` is the client's own chunk, VERT's view and trim lines written out in `farTest.js` as they stand
in its `main()`): every case 0 on both backends (the axes case 2.4e-7, a rounding), the view index, blend, mirror and
`dead` of the billboard and the crossed band, all four quads' axes, the trimmed corner uv and both atlas cells, and
`farGrowth` at `k2` 1 and 0.5, over 1-6000 m with shrubs.

The grid found a WebGPU fault first: the side quads' `vF` (the out-of-view axis, which sets the normal's sign for
light) came out zero on WebGPU, right on the fallback, though the WGSL three emitted read right (taken from
`renderer.debug.getShaderAsync`: `nodeVar10 = nodeVar8` in the branch). Three `select`s on one condition and then one
`If` of its own both failed; `vF` set after the branches from `vR` (a quarter turn about up, which is what the
billboard's and the side quads' `vF` are) passes. Below three (Dawn's WGSL to Metal on this Chrome); not chased
further. The held frames at Lamar far moved with it: WebGPU's far tier from 1.94 to 1.62 levels.

**Held frames** (frame against the client's: mean; over 2, over 8; largest. The changes are over the pixels they touch
in either renderer, as in steps 1-3. "Far tier": the frames with only the far sectors hidden subtracted.)

| Pose | Trees' pixels / far tier's | WebGPU frame | WebGPU trees' change | WebGPU far tier | Fallback frame | Fallback trees' change | Fallback far tier |
|---|---|---|---|---|---|---|---|
| home air | 0.5 % / 0.01 % | 0.031; 0.25 %, 0.03 %; 68 | 0.58; 7.6 %, 2.8 % | 2.05; 52 %, 15 %; 11 | 0.001; 0.01 %, 0 %; 15 | 0.006; 0.25 %, 0.05 % | 0.35; 16 %, 1.9 %; 11 |
| Lamar air | 12.2 % / 0.07 % | 0.172; 2.2 %, 0.58 %; 102 | 1.08; 16.1 %, 3.4 % | 1.26; 19 %, 5.4 %; 25 | 0.032; 0.21 %, 0.17 %; 59 | 0.015; 0.16 %, 0.04 % | 0.047; 1.6 %, 0.13 %; 13 |
| Lamar high | 5.5 % / 0.2 % | 0.114; 1.7 %, 0.32 %; 64 | 1.35; 23.8 %, 2.1 % | 2.36; 37 %, 9.3 %; 36 | 0.026; 0.31 %, 0.20 %; 48 | 0.028; 0.33 %, 0.07 % | 0.017; 0.41 %, 0.04 %; 12 |
| Lamar far | 10.3 % / 2.9 % | 0.185; 3.0 %, 0.55 %; 94 | 1.51; 26.8 %, 4.8 % | 1.62; 32 %, 2.7 %; 101 | 0.020; 0.32 %, 0.02 %; 64 | 0.126; 2.3 %, 0.14 % | 0.305; 5.4 %, 0.28 %; 19 |

(Lamar high here is at the client's date and 10:00, not step 3's July 17:00, so its trees' share differs from step 3's.)

The hand-over band (pixels both the far tier and the mid canopies change; mean; over 2, over 8; largest; signed page
minus client, R G B):

| Pose | Band pixels | WebGPU | Fallback |
|---|---|---|---|
| Lamar high | 1356 / 968 | 3.60; 57 %, 13 %; 45 (+0.01, +0.08, +0.08) | 0.05; 1.2 %, 0.3 %; 15 (-0.01, -0.01, 0) |
| Lamar air | 107 / 94 | 5.5; 69 %, 29 %; 33 | 0.31; 14 %, 0 %; 6 |
| Lamar far | 2290 / 1615 | 4.14; 68 %, 20 %; 48 (-0.48, -0.24, -0.15) | 0.60; 9.7 %, 0.12 %; 41 (-0.69, -0.52, -0.32) |
| home air | 22 | 0.46; 23 %, 0 %; 5 | the same |

**WebGPU**: the edge class of steps 1-3, larger because a far tree is a few pixels and most of it is outline: in the
window of most far pixels at Lamar far, 98.8 % of WebGPU's far pixels over 8 lie on edges (97.8 % at Lamar high, all at
Lamar air and home air), and the side by side (`captures/lamar_far_fartier_crop.jpg`: client, page, difference x 8)
shows speckle along the crowns and the skyline, no shift in colour. The trees' mean change is the same within 1 % on
both renderers at every pose. Recorded as for steps 1-3: not matched on edges, matched elsewhere.

**The fallback**: matched at the client's own date (0.017 levels over the far tier's pixels at Lamar high, 0.047 at
Lamar air; home air's 0.35 is 228 pixels). At Lamar far in July it is not: 0.305 levels over the far tier's pixels,
5.4 % over 2, 0.28 % over 8, largest 19, the page darker (signed -0.49, -0.37, -0.16 in the farcrop window), the >2
pixels in the far stands of the upper slope; the hand-over band likewise (-0.69, -0.52, -0.32). It grows with the sun:
the same pose and July date at 10:00 reads 1.00 (20.8 % over 2, 1.6 % over 8, largest 24); at 17:00 in December 0.018
(sun heights, `sunDir.y`: 0.43 at July 17:00, 0.83 at July 10:00, -0.085 in December: the sun below the horizon, so that
run checks every term but the sun's). What it is not: the records and every far uniform are equal (season tint and leaf light
included); with the page's cast-shadow tap held at 1 it gets worse (0.76 against 0.30), so the moved tap carries the
right shade to within that; flipping the face sign of every quad makes it worse (1.81 against 1.00), and of the caps
alone changes nothing (1.00); a `csmStrength` override cannot be used (the client resets it each frame, the page
holds it). **Found in step 5:** the terrain under those trees differs too, with no tree of any tier drawn: in the
tree-less frames the page is darker over the far tier's pixels by 0.27, 0.18, 0.10 levels at July 17:00 (0.009 levels
elsewhere in the frame), by 0.35, 0.29, 0.17 at July 10:00 (where the tree-less frames differ by about 1 level all
over), and by 0.001 with the sun down; in the far-left patch of the upper slope 0.67, 0.44, 0.22, on WebGPU as on the
fallback. So a sun-lit difference below the tree code, in the far end of the frame (the shadow cascades' far end or
the terrain's own sun term), which the far trees share (they read the same cascade) and which the far tier's change
picks up wherever a tree covers that terrain. Over the pixels the far tier changes strongly (by more than 12 levels in
the client) the fallback's frame is 0.9, 0.7, 0.4 darker at July 17:00, more than the terrain's 0.26 under them, so not
all of it is the terrain showing through; whether the rest is the same cause acting on the trees' own light is not
settled. Not the far tier's records, uniforms, shadow tap or face sign (above). Left for the shadows' and terrain's
owner, with the patch named.

**Time** (`times.sh` with `PREP='{shadows:true,trees:"pseudotsuga_menziesii",mid:true,far:true}' WQ='mid=draw&far=1'`:
wall ms a frame, 16 frames to the queue idle, medians; WebGPU's GPU span beside it; "all" with every cascade re-rendered;
the CPU `slope`. Load average 6-7 throughout, from other processes: half a millisecond either way is noise, and "all"
reading under the plain wall at some poses is that noise.)

| Pose (near, mid and far tiers) | Draws, triangles | WebGL wall / all; slope | WebGPU wall (span) / all (span); slope | Fallback wall / all; slope |
|---|---|---|---|---|
| home air | 43, 0.74 M | 5.62 / 5.09; 0.26 | 4.69 (4.53) / 4.81 (4.85); 0.31 | 5.11 / 5.39; 2.18 |
| home eye | 45, 0.79 M | 7.05 / 6.47; 0.25 | 5.84 (5.71) / 5.96 (5.95); 0.36 | 6.79 / 6.82; 2.29 |
| Lamar air | 69, 11.6 M | 11.51 / 14.28; 0.23 | 11.69 (10.98) / 12.57 (12.33); 0.46 | 11.12 / 13.14; 3.43 |
| Lamar eye | 62, 11.2 M | 13.74 / 16.35; 0.23 | 12.36 (12.22) / 13.37 (13.37); 0.42 | 13.21 / 15.14; 2.98 |
| Lamar high | 69, 11.6 M | 11.23 / 12.76; 0.14 | 11.31 (11.11) / 11.94 (11.86); 0.43 | 10.98 / 12.51; 3.47 |
| Lamar far | 61, 7.06 M | 8.02 / 7.95; 0.24 | 7.55 (7.25) / 7.74 (7.54); 0.43 | 7.44 / 8.13; 3.37 |

The far tier's own cost, the same run without it (`far` out of `PREP`, `WQ=mid=draw`): Lamar far WebGL 7.19 -> 8.02,
WebGPU 6.42 -> 7.55, fallback 7.28 -> 7.44; Lamar high 10.86 -> 11.23, 9.99 -> 11.31, 10.73 -> 10.98 (4-5 draws and
0.1 M triangles more). About 0.4-0.8 ms on WebGL, 1.1-1.3 on WebGPU. Not taken apart; the candidates are the cast-shadow
tap moved to the fragment (a compare per pixel where the client takes one per vertex), alpha to coverage, and the
packed uniform buffer's reads. WebGPU stays at or under WebGL at every pose (Lamar air and high level within the noise);
the start view (home) 4.69-5.84 against 5.62-7.05. The fallback's CPU slope (2-3.5 ms a frame) reads lower than step
3's on the same scenes: it moves by a millisecond or two between runs at this load, and is measured, not fixed, here.

**What the far tier still needs.** Its casters: step 5. The sun-lit patch (above). Other
species: the far material has no per-species code (the needle light, the broadleaf leaf light and the season tint are
uniforms per species, the `NEEDLE` variant where `Impostors.update` compiles it), so `?far=all` draws every species
the tile has, but only Douglas-fir's records and pixels are checked; at the real detail radii (900, 1500, 2400) the
ring compiles `NEEDLE` only at 900, which no pose here uses (not checked). The near and mid tiers of every other
species are what the port refuses today (`canopyBlobs` and the near canopy name the material keys they do not know).

## Module 4, step 5: the far tier's shadow casters (2026-12-19)

**What was built.** Nothing in the client: its `Shadows` already asks the far tier it is given for the casters'
material (`far.casterMaterial(crowns)`, with the crown sizes it reads from the mid canopies' bounds), so the page sets
`far.casterMaterial = crowns => farCasterMaterial(far, crowns)` and passes `far` to `Shadows` (`gpu/main.js`;
`?farc=0` leaves them out). `farCasterMaterial` (`gpu/impostors.js`, written in step 4's commit, unchanged but for
`farCasterAxes` split out for the grid) is `CASTER_VERT`/`CASTER_FRAG`: per far tree beyond the hand-over, thinned to
`CAST_KEEP` with the impostors' own growth, a sun-facing ellipse of the crown's outline, in cascade 2, drawn from the
caster mesh's own instance buffer (its `iPos` set static by `portFar`). Its fragment reads no uniform (the rule of
2026-12-19 for shadow-pass materials); its vertex reads `eye`, `hand`, `handEye`, `sunDir` as render-group uniforms,
which the rule allows.

**Checks.** The inputs: the caster count (19 696 at Lamar far, 14 582 at Lamar high) and the caster buffer's checksum
equal to the client's (step 4's records check), one far proxy on each, visible, in cascade 2's layer; the crown table
the page's `Shadows` builds equals the client's for Douglas-fir's four baked trees (centre height, half-height and
half-width: `crowns.js` in the scratchpad, read from both pages). The function grid: `far.caster.axes` (the ellipse's
axes and its extent along `up` for a sun all round and from 3 to 87 degrees up) and `far.growth.cast` (`farGrowth` at
`CAST_KEEP`) are 0 on both backends.

Held frames (`farc.sh`: the three tiers with every caster in both; the far casters' own change from the frames with
only the far casters taken out of the cascades, `farcoff_gl.js` / `farcoff_wg.js`; mean; over 2, over 8; largest):

| Pose | Pixels the far casters shade (client / page) | WebGPU frame | WebGPU far casters' change | Fallback frame | Fallback far casters' change |
|---|---|---|---|---|---|
| Lamar far, the client's date, 10:00 | 0.11 % / 0.11 % | 0.226; 3.6 %, 0.87 %; 91 | 0.41; 4.8 %, 0.27 %; 12 | 0.008; 0.10 %, 0.03 %; 63 | 0.075; 2.3 %, 0.24 %; 13 |
| Lamar far, 15 July, 17:00 | 0.64 % / 0.52 % | 0.177; 2.8 %, 0.52 %; 94 | 1.29; 27 %, 1.4 %; 31 | 0.013; 0.16 %, 0.01 %; 64 | 0.94; 21 %, 1.0 %; 14 |
| Lamar high, the client's date | 0 / 0 | 0.114; 1.7 %, 0.32 %; 54 | (none in view) | 0.026; 0.30 %, 0.20 %; 47 | (none in view) |

At the client's date the casters match on the fallback (0.075 levels over the pixels they shade, the same 0.11 % of the
frame) and on WebGPU but for the edge class (0.41); there the far tier itself is exact on the fallback as well (0.033
levels over its pixels; WebGPU 1.64, the edge class), and the trees' change over all three tiers and every caster is
0.044 on the fallback, 2.31 on WebGPU.

At Lamar high the far casters' shadows are not in view (no pixel changes in either renderer). At Lamar far, July 17:00,
they darken 0.64 % of the frame in the client and 0.52 % on the page, by the same amount a pixel (5.5 and 5.6 levels),
alike on both backends; the pixels only the client shades lie in one patch at the far left of the upper slope (rows
509-568, columns 14-308 of the 1920 x 1200 frame), which is step 4's patch: there the page's terrain is already darker
with no trees drawn (0.67, 0.44, 0.22 levels), so the far casters' shadow adds less to it. With the sun down the patch
is exact. Recorded with step 4's open item; outside it the casters' shadows match.

**Time** (`times.sh`, the three tiers with every caster against the same with `?farc=0` and the client's far proxies
removed; wall / all, ms; load average 5-6):

| Pose | WebGL with / without | WebGPU with / without (span) | Fallback with / without |
|---|---|---|---|
| Lamar high | 11.13 / 12.67 against 11.29 / 12.66 | 11.32 / 11.92 (11.97) against 11.27 / 11.84 (11.99) | 10.98 / 12.43 against 11.08 / 12.46 |
| Lamar far | 7.68 / 7.99 against 7.74 / 8.20 | 7.52 / 7.62 (7.57) against 7.37 / 7.64 (7.51) | 7.32 / 8.15 against 7.43 / 8.02 |

The casters cost nothing the measure can see on any renderer (one draw into cascade 2, 15-20 thousand quads).

**The orchestrator's check of the far tier (2026-12-19, at the merge).** In the app's browser pane, not the lane's
Chrome: Lamar from 150 m over the stand (4050, -3950, the harness's own pitch, so not the lane's Lamar high frame), the
client's date (December, snow and haze), 10:00, a 1920 x 1200 canvas, Douglas-fir's three tiers with every caster. One
held state from the WebGL client applied to the page on WebGPU and on its fallback.

- The inputs: near sets 446 + 489 + 17 the same, mid sets 6731 + 6621 + 363 + 13, the far tier's 91 118 records, 40 339
  drawn and 14 582 casters equal to the client's on both backends, no uniform differing. The WebGL client's frame
  rendered twice is equal to the bit.
- The fallback: the far tier's change over the pixels it touches (0.84 % of the frame) differs by 0 levels, 1 at most;
  the three tiers' change by 0.048 (0.22 % of their pixels over 8). Matched, as the lane found.
- WebGPU: the far tier's change differs by 1.72 levels (30 % over 2, 8.5 % over 8, 37 at most), against the lane's 2.36;
  37 %, 9.3 %; 36. The three tiers' change differs by 4.78 (32 % over 2, 23 % over 8) over 7.5 % of the frame, well above
  the lane's 1.35; 23.8 %, 2.1 % at its own frame: here the trees are smaller on screen (a flatter pitch, more pixels),
  dark on snow, so nearly every tree pixel is an outline. 99.4 % of the pixels over 8 lie on a 3 x 3 window where the
  WebGL frame itself steps by more than 12 levels, the mean level over the trees' pixels is 144.32 against 144.35, and a
  shift of the page's frame by a pixel either way makes the difference four to five times worse: the edge class, no
  colour shift, no offset. By eye the two frames show the same trees in the same places and tones, the far hillside
  included (`scratch/webgpu-port/captures/lamar_high_far_orchestrator.jpg`, the WebGL client left, the page right).
- A dark, sharp-edged patch of valley floor in the page's frame that the client does not draw (0.29 % of the frame, 49
  levels at most, on both backends, there with no tree drawn: the right of the capture). This is the strip the mid
  tier's lane noted from 150 m; it is the terrain's, not the trees', and looks like a water body's bed left bare. Not
  chased here; with the sun-lit patch of steps 4 and 5 it is the next thing for the terrain and shadows.
- Time: WebGPU 11.32 ms wall (span 11.12), 11.89 with every cascade, CPU slope 0.39 ms; the fallback 11.01, 12.43, CPU
  3.76: the lane's figures. The fallback also read 34 to 44 ms for minutes at a time in the pane, the terrain alone
  24 against 7.2, the same in every part of the frame; a Chrome of Aaron's was drawing on the same GPU through it, so
  it is put down to that and not to the page, but it was not proved. The WebGL client was not timed for the same reason.
- Not re-run: the other poses, the July date, the casters alone, the function grid, `?far=all`.

## Module 4, step 6: Douglas-fir's close tier (2026-12-19)

**What was built** (`?close=1`, no change to the client's modules). The close tier is three meshes per near entry on one
instance buffer that the client's own CPU code fills (`Vegetation.copyClose`: the near instances within
`CLOSE_R + CLOSE_BAND + CLOSE_MOVE + 2` of the close eye, their matrices, seats and leans copied): the close cards, their
twigs, and the surface roots. In `gpu/vegetation.js`:

- `canopyNear(mat, spec, L, true)`, the near cards' program with the close side of lodPatch: kept inside
  `closeR + CLOSE_BAND` of the close eye (3D, to the plant's base, `lodClose`), the share `vLodT` dithered in as the near
  cards give it up; the leaf level's hand-over in the discard (`leafHand` per instance, inside `leafR`), and alpha to
  coverage: no OPAQUE, the output alpha three's `smoothstep(alphaTest, alphaTest + fwidth(a), a)`, discarded at 0, and
  `material.alphaToCoverage` set (three's WebGPU backend turns it into the pipeline's `alphaToCoverageEnabled` with 4
  samples). It throws if the client's material and the call disagree on alpha to coverage.
- `twigsClose`, the twigs (twigSway on the trunk material, as compiled): the card's wood swaying with the crown at its
  `twigT` share (`crownSwayW` at rank 0.5 with no spray jitter, plus the crown's bow), three's Lambert, front faces only,
  dithered in as the close cards are, with the cloud and sun shadows.
- The roots draw with the near trunk's own node material, as the client draws them with the near bark material (it
  throws if that changes).

`gpu/main.js` keeps the close set as `Vegetation.updateClose` does (the close eye on the camera each frame, `copyClose`
every `CLOSE_MOVE` m or after a near refresh), without the leaf level, which would add GLSL meshes the page cannot draw:
so on the page no crown ever raises `leafHand`, and the close cards keep their pixels inside `leafR` where the client
would hand them to its leaves. `applyState` runs `copyClose` about the dumped close eye and checks the result against the
client's close sets (counts; checksums of the matrices, seats and leans). `state.js prep({ close: true })` keeps the
client's close tier, rebuilds the set exactly about the close eye and lowers every `leafHand` flag (the leaf level is not
in the held scene). Not ported: the squirrel's cut through the close cards (`sqCutA`, 0 in every held frame), the leaf
level, the close tier of any other species.

**A TSL trap.** The port's `crownMicro` and `crownSwayW` take the rank as a node; a JS number (0.5) built the twig
material into "rank.sub is not a function" on the page, which three logs and then draws nothing with: the fallback's
first close frame was 3.1 % over 8 from the missing twigs alone. `float(0.5)` fixed it.

**Checks** (`trees.sh` with `PREP='{shadows:true,trees:"pseudotsuga_menziesii",close:true}' WQ='close=1'`, the client's
date, 10:00, 1920 x 1200; tree change = the frame with the trees minus the frame without, compared over the pixels it
touches; mean; share over 2, over 8; max):

| Pose | Close sets, client = page | WebGPU frame | WebGPU tree change | Fallback frame | Fallback tree change |
|---|---|---|---|---|---|
| Lamar eye (4054, -4028) | 123 + 137 + 2 + 0 (near 441 + 454 + 17, mid equal) | 3.04; 16 %, 9.8 %; 201 | 7.09; 28 %, 18 %; 201 | 0.014; 0.09 %, 0.04 %; 108 | 0.047; 0.28 %, 0.14 %; 108 |
| Home eye (5125, -5040) | 0 + 1 | 0.62; 2.7 %, 0.94 %; 163 | 11.0; 25 %, 22 %; 163 | 0.003; 0.02 %, 0 %; 57 | 0.038; 0.24 %, 0.10 %; 57 |

The fallback matches. WebGPU differs by a per-pixel pattern over the close cards' foliage, with no colour shift (the
mean signed difference over the frame -0.017 levels) that averages away: over 8 x 8 blocks Lamar's frame differs by 0.56
(0.05 % of blocks over 8, 11 at most), home's by 0.12 (0.01 %, 10). The cause is alpha to coverage itself. With it off on
both renderers for a test (the client's close material `alphaToCoverage = false`, the page the plain alpha test), the
Lamar tree change on WebGPU falls from 7.09 to 1.13 (6.3 %, 3.1 %), and what is left is thin card outlines, the
multisample edge class of the near tier (0.54 there; the close cards are larger on screen, so more outline). So the two
backends turn the same alpha into different sample masks. Not proved, but the likely reason: Dawn hands it to Metal's
own alpha to coverage, while the WebGL client and the fallback go through ANGLE, which makes its own. Three r186's
TSL has no `sample_mask` output, so the page cannot write ANGLE's mask itself. Recorded as the alpha-to-coverage class,
WebGPU only, with the edge class; not chased further. The terrain's own speckle at the bottom of Lamar's eye frame (5.3
levels over its region, the same with and without the trees) is the micro patch's, not this tier's.

The side-by-side: `scratch/webgpu-port/captures/close_tier_lamar_eye.jpg` (top: the WebGL client, the page on WebGPU,
the page on its fallback; below each page frame its difference from the client x8).

**Time** (`times.sh`, the near tier with and without the close tier, the same shadows; wall ms / with every
cascade, WebGPU's span in brackets, the CPU slope; load average 5-7 from other sessions' CPU work, no other GPU drawing):

| Pose | Draws, triangles | WebGL client | WebGPU | Fallback |
|---|---|---|---|---|
| Lamar eye, near only | 50, 2.71 M | 9.90 / 10.76, 0.11 | 7.60 (7.60) / 9.59, 0.32 | 9.55 / 11.63, 3.72 |
| Lamar eye, near + close | 59, 3.75 M | 12.54 / 12.75, 0.13 | 9.32 (9.38) / 11.33, 0.36 | 11.91 / 13.80, 4.69 |
| Home eye, near only | 39, 0.73 M | 6.41 / 5.82, 0.10 | 5.01 (4.95) / 5.15, 0.26 | 6.34 / 6.52, 3.04 |
| Home eye, near + close | 42, 0.73 M | 6.19 / 5.93, 0.23 | 5.05 (4.97) / 5.38, 0.28 | 6.37 / 6.56, 3.18 |

At Lamar's eye, in a stand, the close tier adds a million triangles: 2.6 ms on the WebGL client, 1.7 on WebGPU, 2.4 on the
fallback (whose CPU submit grows by a millisecond for nine more draws). At home, one close tree, nothing measurable.

**Open.** The leaf level (the hand-over inside `leafR` is drawn with the close cards on the page, where the client
gives those pixels to its leaves; both checks above hold its flags down); the squirrel's cut; the other species' close
tiers (the broadleaf canopy is not ported at any tier); the alpha-to-coverage class on WebGPU.

**The orchestrator's check of the patches and the close tier (2026-12-19, at the merge).** In the browser pane at
1920 x 1200, Lamar, the client's own date (December), 10:00; 506 tests pass on the merged tree; no WebGL-client module
in the diff.

- The first patch, at the frame it was found in (150 m above 4050, -3950, near + mid + far with every caster; client 69
  draws, 11.57 M triangles; records, counts and casters equal as before). Frames without trees: WebGPU 0.008 (0.06 % over
  2, 0.006 % over 8, max 19), fallback 0.001 (max 17), where the same frames read 0.117 and 0.114 (max 49) before the
  fix. The patch is gone on both.
- The same frame's tree numbers had carried the patch. Whole frame: WebGPU 0.090 (was 0.474), fallback 0.002 (was
  0.118). The three tiers' change over the 5.9 % of pixels they touch: WebGPU 1.36; 23.8 % over 2, 2.2 % over 8 (was
  4.78; 31.8 %, 23 %), fallback 0.024. So the high share over 8 recorded at the far tier's merge was the hole, not the
  trees, and the lane's own 1.35; 23.8 %, 2.1 % stands.
- The close tier at an eye-level frame of my own (the body had walked on to 4054, -4163; near + close, 62 draws, 3.19 M
  triangles in the client). Close sets equal: 103, 80, 3, 0. The page's own near and mid sets differ there from the
  client's (484/482, 336/363, 15/16): the page rebuilds them about the dumped eye, the client had built them where the
  body last crossed its rebuild distance (my reading, not traced); the client's instances are the ones drawn, and the
  fallback's frame shows it: trees' change 0.019 over 11.7 % of pixels, frame 0.002, tree-less frames equal (max 1).
- WebGPU at that frame: trees' change 6.03 (20.8 % over 2, 16.9 % over 8, max 152), signed +0.01, 0.77 over 8 x 8
  blocks, tree-less 0.004: the lane's alpha-to-coverage class (7.09; 18 %; 0.56). By eye, enlarged
  (`scratch/webgpu-port/captures/close_grain_orchestrator.jpg`, client left, page right): both stipple the close
  foliage, the client in small clumps and the page in a finer, more even grain that reads a little thinner at the same
  mean. Whether that look is good enough to ship is a question for the gate, not settled here.
- Time, WebGPU only, at that frame: 8.7 ms wall (span 8.1), CPU 0.48 ms a frame. The fallback and the client were not
  timed, and the second patch (July, `lamar_far`) and the home pose were not re-run.

## Module 4, step 7: every planted species, the stock taken first (2026-12-19)

Written before any of step 7's porting, so the work is ordered by feature, not by species. Read from the WebGL client
itself (each tile loaded, `Vegetation`'s `ids` and meshes, each material's `customProgramCacheKey`, `userData` keys, map,
alpha to coverage and side, each tier's mesh attributes: `scratch` inventory script, not kept).

**What is planted.** `Vegetation` on Lamar (`utm12n_557_4964`) plants 15 species, on home (`utm10n_680_4280`) 55. They
are not all trees: the woody shrubs (`spec.shrub`) are grown and drawn by the same tiers, with the same materials, and
a shrub-tree (`multi_stem_shrub_tree`) is a tree to the code. "Every species" below is all of `Vegetation.ids`; the
shrub *field* (`shrubfield.js`, the clump impostors) is a different module and stays out.

- Lamar: Douglas-fir, whitebark, lodgepole and limber pine, subalpine fir, Engelmann spruce (needle trees); aspen
  (broadleaf, deciduous); serviceberry, chokecherry (shrub-trees, deciduous); big sagebrush (evergreen shrub);
  snowberry, Booth's willow, grouse whortleberry, Woods' rose, buffaloberry (deciduous shrubs).
- Home: Douglas-fir, white fir, ponderosa, gray and sugar pine (needle trees); incense cedar (scale foliage); 21 broadleaf
  trees and shrub-trees, 13 of them deciduous (blue, valley, black and interior live oaks, buckeye, the willows,
  cottonwood, alder, sycamore, ash, walnut, maple, madrone, bay, toyon, elderberry, ...); 28 shrubs, among them
  chamise (needle-type foliage drawn as plain wand cards).

**The features, and which `canopyNear` / the mid and close materials had** (one row per feature; the count is species
using it, Lamar + home):

| Feature (where in the client) | Tiers | Species | On the page before step 7 |
|---|---|---|---|
| Needle cards: the aux texture, needle normal, wrap, translucency, scatter (`canopyMaterial` `aux`) | near, close | 6 + 5 | yes (Douglas-fir) |
| Needle cards at the mid tier (the same, on `leaf-mid-...-thin-needle`) | mid | 3 + 3 | no |
| Two-sided broadleaf light: `RE_Direct_TwoSided` (sun through the back face) and the hemisphere on both faces (`leafTrans`) | near, mid, close | 9 + 47 | no (refused: "only the needle canopy is ported") |
| Plain cards: three's Lambert, no needle and no two-sided term (scale foliage, chamise's wands) | near, mid, close | 0 + 2 | no (refused) |
| Per-plant tint and leaf-out rank (`vary`: `color_var`, `leaf_on_var`) | every canopy | all | yes (every species has `color_var`; a species without would compile `vLeafRank = leafRank` and no tint) |
| Deciduous leaf-out and season colour: `leafOn`, `leafVar`, the material's colour, the season's or the winter-twig texture swapped into `map` (`applySeasonSteps`) | every canopy | 9 + 32 | read already (uniforms and `ref(mat, 'map')`), never exercised: Douglas-fir is evergreen |
| The whole-plant hand-over (`lodPatch` `whole`, a shrub's: the hash of its root instead of the pixel dither at near/mid, near/close and close/leaf; the leaf share at the root) | near, mid, close | 7 + 28 | no |
| Mid cards with the distance thinning (`leaf-mid-...-thin`, `cardOff`) | mid | 7 + 50 | no (`canopyBlobs` refused "mid cards") |
| Mid cards whose geometry has no `cardOff` (the GLSL reads the attribute's default (0, 0, 0, 1): the thinning moves nothing) | mid | some entries (serviceberry, chokecherry, three shrubs at Lamar, six at home) | no |
| Mid blobs (`mid_canopy: 'blobs'`) | mid | 3 + 2 (the firs and spruce) | yes |
| Bark: `bark2` + `trunk-flex` with `barkSp` (every species' near trunk is the same program, its own textures) | near, close roots | all | yes |
| The mid trunk (`trunk-lean`, one shared material) | mid | all | yes |
| The close twigs (`twig-sway`, one shared material) | close | all | yes |
| Surface roots (the near bark material on the close instances) | close | 2 + 17 | yes |
| Shadow casters: near canopy (`CANOPY` + `ALPHA`, per species' `leafOn` and map), near trunk, mid ellipsoids, far ellipses | cascades | all | yes: `shadowNodeMaterials` has no per-species code |
| The far impostors (per-species tint, leaf light and needle light are uniforms; `NEEDLE` variant) | far | every tree in the atlas | drawn with `?far=all`, never checked |
| The squirrel's cut (`sq-cut`), the leaf level (`leafMaterial`) | close | all / most | no (out of step 7; the leaf level is the optional last step) |

So the port needs, in this order: (1) the canopy cards' light as three models chosen from the material (needle, two-sided,
plain); (2) the whole-plant hand-over in the near, mid and close LOD code; (3) the mid cards (map, alpha test, thinning,
the three light models); (4) the page and the harness taking several species; then the checks, the far tier's included.

### What was ported (2026-12-19)

All in `gpu/vegetation.js`; no WebGL-client module changed.

- **One card material for near, close and mid** (`canopyCards(mat, spec, L, tier)`, replacing `canopyNear`, which stays
  as a wrapper). The light model is read from the material, never from the species' name: `userData.aux` the needle light
  (as before), `userData.leafTrans` the two-sided broadleaf light, neither one three's Lambert. Two-sided is
  `RE_Direct_TwoSided` (`C * BRDF * (sat(N.L) + LT * sat(-N.L))`) and the hemisphere on both faces
  (`hemi(N) + LT * hemi(-N)`); as in the client, no card normal is flipped by the face (the mid blobs keep their flip).
  `CANOPY_KEYS` takes `leafTrans` too, so the harness's values reach it. The material checks its program key against
  what it reads (`-whole` must agree with `spec.shrub`, `-thin` only at mid, alpha to coverage only at close) and refuses
  anything else.
- **The whole-plant hand-over** (`lodPatch`'s `whole`, the shrubs'): `wholeLod` gives the hash of the plant's root,
  `fract(sin(dot(floor(lodO.xz * 64), (12.9898, 78.233))) * 43758.5453)`, in place of the pixel dither at near/mid
  and near/close, and the leaf share's distance from the root to `closeEye` rather than the pixel's view distance.
- **Mid cards** (`midCanopy`: a mid material with a map is cards, without one the blobs as before): the alpha test, no
  alpha to coverage, the shimmer with the card flag (1.0, the bow in a gale and no sway), and the distance thinning
  (`thinD` the instance's distance from the camera, `thinF = clamp((300 / thinD)^1.5, 0.25, 1)`, the card pushed out
  along `cardOff.xyz` by `thinF^-0.6 * (1 - smoothstep(thinF, thinF + 0.08, cardOff.w)) - 1`). A geometry without
  `cardOff` gets a (0, 0, 0, 1) attribute (`withCardOff`), what GLSL reads for a missing attribute: no move.
- **Several species on the page**: `?trees=all` (the tile's own `Vegetation.ids`) or `?trees=a,b`; `portVegetation`
  and `farOnly` take a list; one shared mid trunk and twig material. `state.js` `prep({ trees })` takes `'all'`, a list or
  a comma-separated string, and the dump already carried every species' values (near canopy colour, alpha test and
  `userData`; bark; mid checksums; close sums); the mid and close canopies' season is the page's own, from the same date.

### Found on the way, both the page's or the harness's own

- **The canopy caster's map.** The game's `Shadows` takes `{ value: src.map }` when it is built (main.js builds it before
  the season is set), so a deciduous crown's caster keeps the texture it was built with while the lit canopy swaps in
  the winter twigs or the season's texture. The page read the canopy's map live (`ref(src, 'map')`), and the oaks at
  home in December shadowed the ground by their twigs where the game's shadow is their leaves' (1.98 levels over the
  oaks' pixels, all on the ground below them). The page now holds the map as the game does: 0.001. Whether the game should
  cast a bare crown's shadow through its summer leaves is a question for the game, left open below.
- **The sets' centres.** The client builds its mid set about `lastCenter` and its near set about `lastNear`, which lag
  the eye by up to `MID_MOVE` and `NEAR_MOVE`; the page built both about the eye. At `home_air` 14 species' sets
  differed (the page's frame still matched, as it draws the client's near set; its mid set was its own). The dump now
  carries both centres and the page builds about them: every species' sets equal at every pose.

### The checks (2026-12-19)

Every species, every tier: `PREP='{shadows:true,trees:"all",mid:true,far:"all",farCasters:true,close:true}'`,
`WQ='trees=all&mid=draw&far=all&close=1'`, `trees.sh` at the five poses, on the client's own date (2026-12-19) and on
`&date=07-15`. Sets: every species' near, mid and close sets equal the client's at every pose (15 at Lamar, 55 at home),
and the far tier's records, drawn count and caster count are equal (Lamar 423,132 records; home 467,718). The trees'
change over the pixels they touch (`treedelta.py`, levels of 255; signed is the mean of page minus game):

| Pose | Date | Trees' pixels | Fallback: touched mad, over 8, signed | WebGPU: touched mad, over 8, signed, 8 x 8 blocks |
|---|---|---|---|---|
| home_air | Dec | 41 % | 0.008, 0.03 %, -0.001 | 1.93, 9.9 %, -0.007, 0.43 |
| home_eye | Dec | 84 % | 0.007, 0.02 %, -0.001 | 2.97, 7.3 %, +0.002, 0.72 |
| lamar_air | Dec | 20 % | 0.012, 0.03 %, 0.000 | 0.83, 2.6 %, +0.005, 0.15 |
| lamar_eye | Dec | 38 % | 0.035, 0.11 %, +0.002 | 9.94, 21.6 %, +0.02, 1.76 |
| lamar_high | Dec | 9 % | 0.019, 0.05 %, +0.001 | 1.07, 2.4 %, +0.04, 0.14 |
| home_air | Jul | 44 % | 0.003, 0.01 %, 0.000 | 1.34, 6.5 %, +0.004, 0.32 |
| home_eye | Jul | 83 % | 0.006, 0.02 %, +0.001 | 3.25, 8.8 %, -0.02, 0.76 |
| lamar_air | Jul | 22 % | 0.093, 0.02 %, -0.07 | 0.52, 1.0 %, -0.02, 0.14 |
| lamar_eye | Jul | 57 % | 1.04, 4.9 %, -0.77 | 8.73, 26.6 %, -0.72, 1.98 |
| lamar_high | Jul | 8 % | 0.164, 0.03 %, -0.07 | 0.55, 0.4 %, +0.004, 0.11 |

On the fallback every pose matches to a few hundredths except Lamar in July. There the frames *without* trees already
differ: a sharp-edged region of the far valley and hills, 1-5 km off, is up to 19 levels brighter on the page (the
cloud shadow's field), and the trees standing in it carry the difference. With the cloud shadows off on both
(`OVR='{"cloudStrength":0}'`) `lamar_eye` in July matches: 0.000 without trees, 0.028 with every species (0.1 % over 8,
signed 0.001). So it is the sky's state, below the tree code; open below. On WebGPU the differences are the two recorded
classes, per-pixel grain on silhouettes (every pose) and on the close foliage's alpha to coverage (most at the eye poses),
and they average out over 8 x 8 blocks; the signed means are within ±0.04 everywhere but the same July cloud patch.

By feature, at `home_eye` in December on the fallback: the needle species alone (6) 0.001; the two oaks alone (two-sided
light, one of them deciduous) 0.001 after the caster's map fix; every species 0.007.

**The far tier, every species.** `far=all` is in every row above (its change is part of the trees'). On its own
(`far.sh`, the frames with only the far sectors hidden): at `home_air` on `&date=07-15`, with 13 deciduous broadleaf
trees in leaf and their season tint, the fallback 0.001 and WebGPU 0.66 (the edge class; 0.08 over 8 x 8 blocks).
**The `NEEDLE` variant**: the ring compiles it where the hand-over's inner edge is nearer than `NEEDLE_ON` (1200 m),
which the default 1500 m detail radius never gives. `prep({ radius: 900 })` sets the client's detail radius (its
`detail` setting's lowest) and the page takes it from the state: the hand-over at 643.8 m on both, the page drawing
`gpu far ring needle` (its ring's `defines` carry `NEEDLE`; the client's `Impostors.update` decides it from the same
numbers). Every species' sets and the far records equal. At `lamar_high` the far tier's own change: fallback 0.005,
WebGPU 0.94 (edge class, 98 % of the over-8 pixels on an edge); at `lamar_far` 0.012 and 0.51; the hand-over band
(pixels both the mid canopies and the far tier change) 0.12 and 0.87 on the fallback, a few hundred pixels.

**Time** (`times.sh`, every species and tier as above, the client's date; wall ms / with every cascade re-rendered,
WebGPU's span in brackets, then the CPU slope; the WebGL client's figures from its own timer-query harness). The owner's
Chrome was idle, but two other sessions' processes held a CPU core each (load average 5-11), so the CPU figures carry
that; the GPU figures were steady between poses:

| Pose | Draws, triangles | WebGL client | WebGPU | Fallback |
|---|---|---|---|---|
| lamar_air | 171, 17.0 M | 16.38 / 20.33, 0.60 | 16.34 (16.03) / 18.48, 1.61 | 17.88 / 20.55, 14.83 |
| lamar_eye | 184, 16.6 M | 23.29 / 25.31, 0.68 | 20.36 (20.08) / 21.96, 1.58 | 21.48 / 26.20, 14.94 |
| lamar_high | 153, 15.5 M | 14.34 / 16.49, 0.53 | 14.83 (14.56) / 15.82, 1.59 | 15.41 / 17.76, 13.76 |
| home_air | 386, 9.7 M | 18.45 / 18.35, 2.49 | 14.66 (13.40) / 15.09, 6.16 | 33.68 / 36.94, 32.71 |
| home_eye | 388, 9.8 M | 19.89 / 19.99, 2.74 | 14.36 (14.65) / 15.49, 6.48 | 35.08 / 37.73, 33.67 |

On WebGPU the page is as fast as the game or faster at every pose (home's 55 species: 14.4-14.7 ms against 18.5-19.9).
The fallback is bound by its CPU: about 0.087 ms a draw (three r186's WebGL2 backend of `WebGPURenderer`), so at home's
386 draws its frame is the CPU's 33-35 ms. WebGPU's own CPU grows by about 0.016 ms a draw (1.6 ms for 170, 6.3 for 387).
The draws are per species and tier, as in the game; batching species would be the page's lever, not the game's.

**The game unchanged.** No WebGL-client module was edited in step 7 (`git diff` touches `client/src/gpu/` and
`scratch/webgpu-port/` only); 506 tests pass. Side by side in `scratch/webgpu-port/captures/`: `step7_home_eye_dec_all_species.jpg`
and `step7_lamar_eye_jul_all_species.jpg` (the game | WebGPU | the fallback), `step7_oak_caster_map_before_fix.jpg` (red:
pixels only the game's oaks changed, their shadows, before the caster's map was held).

**Open.** The cloud shadow at Lamar in July (above; the sky's, not the trees'). The close tier's leaf level. The game's
bare-crown caster (a question for the game). Not checked: a walking body (the poses hold it), any tile but these two,
and the squirrel's cut. Only one NEEDLE pose pair was run (Lamar, from high and from the far pose).

**The orchestrator's check of step 7 (2026-12-19, at the merge).** In the browser pane, 1920x1200, home
(`utm10n_680_4280`), the client's own date, 10:00, every species and tier with all casters (the lane's `PREP` and `WQ`
above), with a body that had walked: placed at 5125, -5040, it stood at 5125.5, -5132.6 when the frame was held (the
case the lane did not check). The client: 410 draws, 9.76 M triangles. Sets: all 55 species' near, mid and close sets
`same` on both backends (the new set centres do their work for a walked body); far records 467,718 / 467,718, drawn
219,392 / 219,392, casters 86,681 / 86,681.
- The fallback: the trees' change 0.032 levels over the 62.7 % of the frame they touch (0.13 % over 2, 0.05 % over 8,
  signed 0.000, 0.02 over 8 x 8 blocks). The frame without trees 0.040 (0.45 % over 2, 0.12 % over 8, largest 73): about
  2,700 single pixels scattered over the near ground, not in the lane's standing pose; not traced.
- WebGPU: the trees' change 1.49 over 63.5 % touched (18.6 % over 2, 2.5 % over 8, signed -0.006, 0.27 over 8 x 8
  blocks): the edge class and the close grain. The frame without trees is 4.58 levels off the client's (31 % over 2,
  21.5 % over 8, largest 73), all of it on the near ground, which fills the lower half of this frame: zero-mean
  speckle (0.03 signed; 0.37 over 32 x 32 blocks). It is step 2's eye-level class (the sub-pixel ground detail, 0.63
  at the standing home pose), larger here: the same page re-captured is equal (0.0002), and its camera moved 1 mm
  changes the frame by 6.86 levels (33 % over 8), more than the renderer swap does. Seen side by side the ground and
  the trees read the same (`scratch/webgpu-port/captures/step7_home_eye_walked_orchestrator.jpg`, the client left,
  the page on WebGPU right).
- The trees shown again after the tree-less capture: 0.004 from the first capture (0.005 % over 8, largest 35), not
  equal to the byte as it was with one species; not traced.
- Time, WebGPU only (load 4.7): 18.1 ms wall (span 15.5), CPU slope 6.2 ms, 289 draws on the page's count. Not timed:
  the fallback, the game. Not re-run: Lamar, July, the air poses, the NEEDLE variant.
- 506 tests pass on the merged tree; the four changed files pass the ES-module syntax check; no WebGL-client module
  outside `client/src/gpu/` is in the merge.

The lane's timings bear on the ship gate's second clause: at home's 55 species the fallback takes 33-35 ms against the
game's 18-20 (its CPU, about 0.087 ms a draw at 386 draws), far outside "within about 15 %". That is decision 3 in
"Next" (keep the WebGL client for browsers without WebGPU), now with a number.

**Decided by Aaron the same day (2026-12-19).** The WebGL client is kept for browsers without WebGPU only as long as
keeping it does not slow the work in any way; otherwise those players upgrade (about 88 % of usage has WebGPU, good
enough). So the ship gate's second clause (the page's WebGL2 fallback within about 15 %) is dropped: the fallback
stays as the port's check (it must still match the game's frame, which is what proves a module's maths), and its speed
is recorded but gates nothing. Details in `docs/decisions.md`.

## Module 4: treegen and the vegetation, the plan (2026-12-19; written before step 1, kept as written: where step 1 found it wrong is above)

Read: `vegetation.js` (906 lines), `treegen.js` (3921), the depth proxies in `shadows.js`; `impostors.js` (696) and
`impostorBake.js` (302) only for where they join. Nothing of this module is on the page yet.

**The tiers** (`Vegetation`, each species with `VARIANTS` seeded variants, all `InstancedMesh`):
- *close* (within `CLOSE_R` 90 m, 3D distance): the close canopy (alpha-to-coverage cards), its twigs (`twigSway`)
  and its roots (the near bark material); handed to the near tier over `CLOSE_BAND` by a complementary pixel dither.
- *leaf level* (`leafMaterial`, inside `leafR` of the eye): single leaves as instanced quads with six vec4 attributes
  (`lC lA lN lS lK lM`); takes pixels from the close canopy (`leafHand`).
- *near* (within `NEAR_R` 180 m, 2D): trunk (`trunkFlex`: the flare, roots and the wind's bend, `rootT`, `slopeN`)
  and canopy cards; dither hand-over to mid over `LOD_BAND` 15 m.
- *mid*: trunk (`trunkLean`) and canopy (cards thinned with distance, `cardOff`, or blobs), out to the far hand-over.
- *far*: impostors (`impostors.js`), dithered against the mid canopies by `handover`.

**The materials and their patches**: every tier is a `MeshLambertMaterial` (vertex colours; cards with a map and
alpha test) taken through three's own light chunks, then `onBeforeCompile` patches chained by `chainShader`:
`atmosphere.patchLambert` (cloud shadow and `csmShadow` on the direct light, aerial perspective on the output),
the leaf patch (`leaf-near/mid/close`: leaf-out rank, per-plant tint from a position hash, the crown's sway and the
leaves' wave from `WIND_GLSL`, the mid cards' thinning, pine needles' own lighting with an aux texture, two-sided
light through the leaf via `RE_Direct_TwoSided` and a rewritten `lights_fragment_begin`), `twig-sway`, `trunk-flex`,
`trunk-lean`, `bark2` (a second bark layer, `barkMix`), and `vegetation.js` `lodPatch` (the seat drape `seatDc`,
the tier's discard and dither, the whole-plant hash for shrubs). On WebGPU none of these hooks exists: each tier
becomes a `MeshLambertNodeMaterial`-free node material with the lighting written out (sun with cloud and cascade
shadow, the hemisphere sky on both faces for leaves, the atmosphere on the output), the same way the ground's was;
three's Lambert node lighting would differ from three's GLSL chunks in small ways and would need its own lights.

**Attributes** (per draw, instance matrix counted as four): near canopy: position, normal, color, uv, leafRank,
seatDc + 4 = 10; close canopy + leafHand = 11; mid canopy with `cardOff` = 11; near trunk: position, normal, color,
uv, rootT, slopeN, barkMix (bark species), seatDc + 4 = 12; leaf level: position + six vec4 + seatDc/leafHand,
about 9. All under WebGPU's default 16 per pipeline (the 30 is an adapter maximum three would have to request; not
checked whether r186.1 does), so no packing is needed; the 16-slot ANGLE limit on the WebGL side is untouched.

**Shadow casters** (`shadows.js`, made from the real meshes, counts and visibility following them each frame):
near trunks and canopies with a GLSL depth `ShaderMaterial` (`DEPTH_VERT`/`DEPTH_FRAG`: the same wind and leaf-out,
alpha test for cards, a slope-scaled polygon offset), into cascades 0-1; mid canopies as crown-sized octahedra in
1-2; far impostors as crown ellipses in 2 (`far.casterMaterial`); shrub clumps with their own; the contact-AO discs
from the near trunks (the port has the material: `aoDiscMaterial`). On the page `Shadows` must be handed node
materials for these instead of building GLSL ones: a small seam in `shadows.js` (a materials argument), the first
client edit this module needs beyond exports.

**Order of work**: (1) the near tier of one species (canopy and trunk), its wind and drape, placed by the client's
own `Vegetation` CPU code with its materials swapped, checked on the function grid page (the wind and leaf
functions against their GLSL) and in held frames against the WebGL client with only that tier shown; (2) its
depth casters and AO discs through the `Shadows` seam; (3) mid, close, leaf level; (4) the far impostors and their
bake. Watch the CPU side as draws grow (6-7 microseconds a draw on WebGPU, "The CPU side").

