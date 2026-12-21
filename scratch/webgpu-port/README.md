# The WebGPU port's harness (docs/webgpu-port.md)

Runs in the quick-wins harness's Chrome (`../quick-wins/harness/chrome.sh`, CDP on 9384) against a viewer on
127.0.0.1:8784. Captures and states go to the scratchpad (`OUT=`); `captures/` keeps the ones the docs cite.

- `fntest.sh [query]`: `client/webgpu_fn_test.html`, each TSL function against its GLSL on a grid (`?only=a,b`,
  `?n=`; diagnostics `?glmips=1` the GL's own cloud-noise mips, `?aniso=` the noise's anisotropy).
- `compare.sh <tile> <air|eye> x z yaw name [webgpu query]`: the same held terrain-and-sky frame from the WebGL client
  (`state.js`: `__p.prep`, `dump`, `capture`, `bench`, `wall`, `apply`) and from `client/webgpu.html` (`__wg.applyState`,
  `capture`, `bench`, `wall`), with times; `compare.py a.txt b.txt out` the numbers and a side-by-side. `SKIPGL=1`
  reuses the last WebGL state; `OVR='{"uniform":value}'` sets terrain uniforms in both (to find where a difference
  comes from); `PREP='{noFine:true}'` leaves the fine mesh out.
- `unchanged.sh <tile> <air|eye> x z yaw name`: the WebGL client before and after the branch's changes to shared modules
  (`BASE=`, default HEAD; `BASE=HEAD` after a commit is the load-to-load control), compared pixel by pixel.
- Trees (module 4): `state.js` `prep({ trees: id | 'all', shadows: true })` puts a species' near tier, its casters and AO
  discs in the held scene; `compare.sh` with `TREES=1` prints the page's near-set check, `NT=1` also captures each
  frame without the trees, `GLX=`/`WGX=` evaluate an expression after each capture; `treedelta.py gl gl_nt wg wg_nt`
  the trees' change in each renderer compared; `trees.sh [pose...]` all of it at the four tree poses (`AO=1` the AO
  maps through `treeao_gl.js`, `treeao_wg.js`, `treeao.py`). `unchanged.sh` takes `PREP=` and `AGL=`.
  Several species (step 7): `trees: 'all'` or a list (`['a', 'b']` or `'a,b'`), with the page's `?trees=all` or
  `?trees=a,b`; `radius: 900` sets the client's detail radius first (the far ring's `NEEDLE` variant compiles there).
  `treedelta.py` also prints `touched_signed` (the mean signed difference over the touched pixels: a colour shift) and
  `block8_mad` (the same over 8 x 8 blocks: the edge and alpha-to-coverage grain averages out there). The dump carries
  the client's set centres (`midCentre`, `nearCentre`: they lag the eye), and the page builds its own sets about them.
- The far tier: `prep({ far: true })` (one species' far sectors, `farCasters: true` their shadow proxies, `far: 'all'`
  every species); `far.sh [pose...]` both page renderers at the trees' poses plus `lamar_far` (`faroff_*.js` the frames
  without the far tier, `midoff_*.js` without the mid tier; `treedelta.py` the far tier's change, `banddelta.py` the
  hand-over band, `farcrop.py` the window of most far pixels side by side and its edge share). `compare.sh` takes
  `GLX2=`/`WGX2=` (a second expression). `times.sh` with the same `PREP`/`WQ` times all three tiers.
  `far.sh` leaves the far casters out of both (`?farc=0`; `FARC=1` keeps them); `farc.sh [pose...]` checks them: every
  caster in both, `farcoff_*.js` the frames with only the far casters out of the cascades.
- The shrub field (module 6): `prep({ shrubs: true })` puts the field in the held scene with its twig shrubs (close
  meshes and pictures; `twigs: false` sets them aside, `twBase` -1) and `shrubCasters: true` its casters and contact AO.
  The dump carries the field's records' checksum and, for the twig shrubs, each variant's `scRef`, the field's samples
  and the atlas's sums, which the page rebuilds and checks (`__wg.shrubCheck`, `__wg.twigCheck`). `shrubs.sh [pose...]`
  runs both page renderers at seven poses: the frame, without the field (`noShrubs`), the twig shrubs as domes
  (`noTwigs`), without the casters (`noShrubCasters`), and each part's change (`treedelta.py`); `GLX3`/`GLX4` and
  `WGX3`/`WGX4` are compare.sh's third and fourth expressions. `capture` puts back the wind the dump read (the client's
  loop and weather move `time`, `windDir` and `windStrength` between calls). The page's `?shv=0` takes the cast shadow per
  fragment again on the far and near programs, the twig meshes and the shells (the GLSL's is per vertex), for timing.
  Time with the measured tab in front (`cdp.mjs` brings it there only for `nav`): a hidden tab's frames run slow and
  scatter, and another process drawing on the GPU (a second browser running the game) adds 2-4 ms to WebGPU's wall at
  the densest sagebrush (docs/webgpu-port.md, "Task 1").
- Grass (module 7): `gseason.sh <tile> [&date=2026-07-15]` reads grass's own uniforms (`gseason.js`) from the game and
  from the page at `?grass=1` running free, and lists the keys that differ.
- Grass, parts 1 and 2: `prep({ grass: { shells: true } })` dumps grass's own uniforms, its body scale and (with shells)
  its shell grid, which go into the held scene; the page (`?grass=1`, `&shells=0` without them) runs `grass.update` once
  at the held camera and checks (`__wg.grassCheck`). `P.noShells()` / `__wg.noShells()`. `grass.sh [pose...]` both page
  renderers at six poses (`PART=shells`; `GLQ='&date=2026-07-15'`).
- Grass, part 3 (the card atlas): `PART=atlas grass.sh [pose...]`: `atlas_gl.js` reads every mip level of the game's atlas
  into the Cache API ('wg-atlas', deleted after), `atlas_wg.js` reads the page's (`gpu/grassBake.js` `readAtlas`) and
  compares level by level in either orientation (bytes and texels that differ, and where). `fntest.sh only=grass.h11`
  checks the blades' hash.
- Grass, part 4 (the cards): `prep({ grass: { shells: true, cards: true } })` puts the three card fields into the held
  scene, every cell in range generated, and keeps the tussocks' casters; the dump carries each field's records' count
  and checksum, its cells and its own uniforms, which the page checks (`__wg.grassCheck.cards`). `P.noCards()` /
  `__wg.noCards()` (their casters out with them). `PART=cards grass.sh [pose...]` (the shells part runs the page at
  `&cards=0`); `home_geye` and `lamar_geye` are the eye-level grassland poses.
  `__wg.cardAtlas(tex)` draws the cards from another atlas (`null`: their own), for the game's atlas read back by
  `atlas_gl.js`: what the atlas's own differences do to a frame.
- Grass, part 5 (the near blades and the body tier): `prep({ grass: { shells: true, cards: true, blades: true } })` puts
  the nine blade sets into the held scene, the near pools filled about the held camera until nothing is queued, the
  body ring's cells made again (the game made them while its micro patch was on) and seated, every set culled at the
  held camera; the dump carries each set's count and checksum and the pools' and ring's centres, which the page fills
  about and checks (`__wg.grassCheck.blades`). `P.noBlades()` / `__wg.noBlades()`. `PART=blades grass.sh [pose...]`
  (the shells and cards parts run the page at `&blades=0`).
- Grass, part 6 (the sward sheets): `prep({ grass: { ..., sheets: true } })` puts the sheet set into the held scene,
  staged about its centre with every block made and culled at the held camera; the dump carries the centre and the
  set's count and checksum (`__wg.grassCheck.sheets`). `P.noSheets()` / `__wg.noSheets()`. `PART=sheets grass.sh
  [pose...]` (the other parts run the page at `&sheets=0`).
- Rocks (module 8): `prep({ rocks: true, rockCasters: true })` puts the client's rock group and the sky's two lights into
  the held scene (its own `update` once at the held camera) and keeps the far masses' and far boulders' caster proxies;
  the dump carries the near and far fills' centres, the casters' eye and every drawn mesh's count and checksums
  (`client/src/gpu/rockSums.js`, imported by both sides). The page (`?rocks=1`, `&rkc=0` without their casters) fills
  its own `Rocks` about those centres and checks (`__wg.rockCheck`: meshes, instances, `differ`, eye, drawn counts).
  `P.noRocks()` / `__wg.noRocks()` (their casters out with them), `P.noRockCasters()` / `__wg.noRockCasters()`.
  `rocks.sh [pose...]` (`home_rair`, `home_reye` slate, `home_geye` granite, `home_seye` serpentinite, `lamar_rair`,
  `lamar_reye`): both page backends, `compare.py` on the frames and `treedelta.py` on the rocks' and casters' change;
  `GLQ='&date=2026-07-15'` for July. With `PREP` carrying `rocks`, `unchanged.sh` fills the client after the change
  about the dumped centres too (`P.loadTreeMats` loads `rocks.js`'s radii).
- Water (module 9): `prep({ water: true })` or `{ water: { ponds, streams, falls } }` (a part `false` hidden) puts the
  client's water group in the held scene; the dump carries its uniforms (the base, each material's, the falls'), its
  season, each mesh's visibility and its records (`client/src/gpu/waterSums.js`: a second `Water` built from the tile
  in the game page and summed before upload, since the live one releases its arrays; the live one's kept arrays checked
  against it). The page (`?water=1`; `&ponds=0`, `&streams=0`, `&falls=0`) puts in the dumped values and time and
  checks (`__wg.waterCheck`). `P.noWater()` / `__wg.noWater()`, `P.noWaterPart(part)` / `__wg.noWaterPart(part)`.
  `water.sh [pose...]` (`PART=ponds|streams|all`, `ROCKS=1`): both page backends, `compare.py` on the frames, the
  frames without the water and without the part, `treedelta.py` on the water's and the part's change. To find where
  a difference comes from, `OVRJS` sets a client value before the dump (the page takes it from the dump); `GLX`/`WGX`
  can change both sides before a capture (the depth test off on the water's materials found the drape flag).
- Grass's `body.R` in the dump now also sets the page's `bodyFade` (as `grass.js` `updateBody` left it), so
  `__wg.grassCheck` no longer reports it when the client's ring ran before the pose and was off at the dump.
- `cloudmap.sh` / `cloudmap.py`: the baked cloud shadow map from each renderer at one state. Since the v fix the
  WebGPU page's map reads back as the game's (`mad`), the fallback's flipped (`flipY_mad`).
- `tonemap.js`, `quant.js`, `srgbmip.js`, `glmips.js`: evaluated in the fn-test page (`cdp.mjs evalf`): the output
  transform, the 8-bit conversion, sRGB mip filtering and the GL's mip levels, renderer against renderer.
- `cdplog.mjs URL secs`: a page's console (shader compile errors land there), the cache off; `clearcache.mjs`.
- `run4.sh`: `compare.sh` at the four poses for the page as it was (`?ugroup=object&dyn=1`), as it is, and the fallback,
  then `compare.py` for each pair. `compare.sh` also reports the CPU submit (`cpu`) and the timestamps' span (`span`).
- `ab.sh <tile> x z yaw [overrides...]`: the WebGL client and the page in two tabs at the same eye pose, wall times in
  turn for each override of terrain uniforms (`'{"detailOn":0}'`). `ko.sh <parts> [query]`: after `ab.sh`, parts of the
  near-detail layer knocked out of both shaders (`nosample,nowarp,noextra`; the page's `?diag=`); `aniso.sh`.
- `profile.mjs EXPR`: V8's CPU profile while EXPR runs, self time by function.
- `__wg.bench` is not a frame time on WebGPU; read `span` (or `wall`). Its number is three's timestamp pool summed: each
  render pass's own (end - begin), over K frames submitted back to back, / K. On this Apple GPU a pass's begin
  timestamp is written when the pass is taken up, long before the passes queued ahead of it finish, so the passes'
  intervals overlap and the sum counts the queue: at Lamar's fall pose (2026-12-20, the page's terrain and sky, one main
  pass a frame) `span({ k })` gave sum / K = 11.2, 11.3, 18.7, 30.8 ms for K = 1, 2, 4, 8 while the span / K held at
  7.6 ms (K >= 2) and `wall` read 7.65. A lone frame on an idle GPU (K = 1) reads 11.2 by both, above its wall (8.7):
  the GPU's wake from idle is inside the pass. So `span` with K >= 2 is the GPU's frame, as `wall` is; `bench` grows
  with the queue (29.4 against 9.0 at module 8's densest pose was this) and is kept only to compare with old notes.
- Animals (module 10): `prep({ animals: true })` puts the client's `Animals` group and the sky's two lights into the held
  scene, the meshes of paths not ported hidden (`{ kinds: [...] }`; part 1 `skin`); the dump carries each drawn mesh's
  kind, program key, geometry sums, far-herds slot, count and instance arrays, the live pose rows and `SELF_LIT`
  (`client/src/gpu/animalSums.js`, imported by both sides), which the page (`?animals=1`) sets and checks
  (`__wg.animalCheck`). `P.closeTo(re, d, h)` moves the held camera to the nearest drawn animal standing on the ground
  (call it before the dump: `OVRJS`); `P.noAnimals()` / `__wg.noAnimals()`; `P.apply` sets a dumped animals state
  (`unchanged.sh` with `PREP` carrying `animals`). `compare.sh` takes `PRE=` (an expression before the settle: leave the
  animals channel, `__we.anet.leave()`, or the page can be a mirror of a stale host with no animals). `animals.sh
  [pose...]`: `lamar_air`, `lamar_eye`, `lamar_jair`, `lamar_jeye` (July: run with `GLQ='&date=2026-07-15'`), `home_air`,
  `home_eye`; both page backends, the frames with and without the animals and their change (`treedelta.py`).
  Part 2: `prep` keeps the skin path's caster proxies (`{ casters: false }` drops them; the page's `&acast=0`) and the
  skin model's planar shadows (kind `planar`; the part rig's are `planarPart`; the page's `&aplanar=0`);
  `P.noAnimalCasters()` / `P.noPlanar()` and the page's own give each part's change; poses `lamar_pair` and `home_pair`
  (130 m up and 60 m off, over cascade 0, where the planar shadows draw). `prep` paints the herds' trails out of the
  ground data (`P.clearTrails`; `{ trails: true }` keeps them): the game paints them on the GPU alone, so no state
  carries them, and near a herd they were the fallback's 0.5 levels on the near ground.
  Part 5: kind `hero` (the textured tiers) is held with `KINDS` carrying `'hero'` (the page draws it unless `&ahero=0`);
  `prep` keeps their caster proxies, the dump lists the stale ones (`staleCasters`: the hero pool's proxies keep the
  disposed geometry) and `animalCheck.staleCasters` compares; poses `lamar_hero` (a bison at 12 m) and `lamar_hair`.
  Part 6: kinds `reptile` and `snake` (the page's `&areptile=0`), held with `KINDS` carrying them, their casters kept by
  `prep`; poses `home_rep` (a fence lizard) and `lamar_snake` (the garter snake), both with `GLQ='&date=2026-07-15'`.
  Part 7: `SIL=<species> ./animals.sh lamar_sil` holds the herd silhouettes of that species' nearest group
  (`P.silhouettes`) on the page's `&asil=1`; "the casters' change" lines are then the silhouettes' (`noSil`).
- The switch's plumbing (docs/webgpu-port.md, "The switch's plumbing"): `plumbing.sh trails [pose...]` the trail writer
  (`prep({ trails: true })`: the dump repaints every cell with trail in the game and carries the field's cells and level
  0's red; the page's `?trails=1` paints them and checks, `__wg.trailCheck`; `SEED` wears trails first); `plumbing.sh
  page <query>` one load of the page, then `EXPR=` (the release, timer, loss and upload pieces). `PORT` and `CDP_PORT`
  default to 8798 and 9392 there: set your own.
- The whole page in one frame (docs/webgpu-port.md, "The whole page in one frame"): `whole.sh [pose ...]` holds every
  ported module's prep option in the game at once (`whole_gl.js`: each module's objects in the held scene, `without(m)`),
  dumps once, and applies the one dump to the page with every parameter on, on WebGPU and on `&gl=1`
  (`whole_wg.js`: every check record reduced to `same` or what differs, `without(m)`); `whole.py` prints the whole
  frame against the game's and, per module, the frame without it and its own change. Poses `home_start`, `lamar_start`
  (the start view as the game opens), `home_eye`, `lamar_eye`; `GLQ='&date=2026-07-15'` July (files get `_20260715`),
  `HIDE=`, `MODS=`, `NOMODS=`, `NOTIME=` (empty: wall and span, indicative only), `KINDS`, `TAG`. The leaf level:
  `LEAVES=1` (`leaves_gl.js` settles the game's at its close eye into the held scene; the page's `&leaves=1` settles its
  own and checks, record `leaves`; module `leaves` left out in turn), `ONLY=trees` for the trees alone,
  `TREE=<species>:<metres>` (`treepose.js`) to stand that far from the nearest tree of that species, facing it.
- The trees' last pieces (docs/webgpu-port.md, "The trees' last pieces"): `treelife.sh <closelife|cut|dens> [pose ...]`
  holds the module in the game by its own code (`state.js` `prep({ closeLife | sqCut | dens })`), dumps, and applies the
  dump to the page with its parameter (`?closelife=1`, `?sqcut=1`, `?dens=1` with `?dig=1`) on WebGPU and on `&gl=1`,
  printing the page's check record and compare.py, treedelta.py, sensedelta.py and own.py over the module's change.
  `closelife`: the stash tree nearest the pose (`D`, `PITCH`, `LOOK=<m>` the held camera that far from its bole);
  `cut`: the squirrel on a limb (`SP=<species regex>`, `LIMB`, `S`, `SIGN`, `NEAR=1` the near tier alone, `LEAVES=1`),
  then the cut's shaders off and on and on the page without `?sqcut=1` (`getShaderAsync` hashes); `dens`: the dig's
  underground view with a den planned off the tunnel (`OPT='{k:0.6}'`). `PORT` 8797, `CDP_PORT` 9391 by default.

**Checking under the flip** (docs/webgpu-port.md, "The checking mode: the page drawn upside down"). Add `flipy=1` to the
page's query and WebGPU rasterises the canvas pass as ANGLE does, so its frame reads against the game's to hundredths at
eye level; the fallback ignores it. `whole.sh` takes `QS='- flipy=1 gl=1'` (one page load per query, files suffixed
`_flipy1`; `PTAG=` appended), and `REUSE=1` keeps the game's dump and frames from an earlier run of the same pose, so
pages before and after a change are held from one state; `games.sh` and `senses.sh` take `XQ='flipy=1'` (and `REUSE=1`
for the extra pages alone), `treelife.sh` and `player.sh` `XQ='flipy=1'`. A module that reads the screen's y takes its
sign from `gpu/flipy.js` (`dFdy`, `glFragY`, `clipOffset`, `clipDirect`), never from its own test of the parameter; prove
an upright change left the shaders alone with `shaderhash.sh <name> <tile> <query> <out>` on a whole.sh dump before
and after (grass's and the shrub field's eight programs vary from load to load: compare their text, `__shaderText`).
