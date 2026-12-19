# The WebGPU port

The plan is `docs/webgpu-evaluation.md` §4; the reasons for its order are in `docs/decisions.md` (2026-12-18 and
2026-12-19). This file is the port's working record: where each module stands, the convention every module follows, what
was learned about three r186.1's TSL and WebGPURenderer (from its source), the numbers against the ship gate, and the
next module's plan. Update it with every commit of the port.

## Status

| # | Module | State |
|---|---|---|
| 1 | TSL function library: `atmosphere.js` (aerial perspective, sun and sky light, the cloud field and its shadows), `wind.js` (the gust field), `terrain.js` `NOISE_GLSL` and `GROUND_GLSL`, and the sward's hash, noise and strokes | Done: `client/src/gpu/atmosphere.js`, `wind.js`, `terrain.js`; checked function by function (below) |
| 2 | Terrain (chunks and the 2 m fine mesh) and the sky dome on an entry page | Done: `client/webgpu.html`, `client/src/gpu/main.js`, `terrain.js` (the chunks' material), `sky.js` (the dome and the cloud shadow bake), `output.js`. The micro patch and its bake are not ported (below) |
| 3 | Shadows (`shadows.js`: cascades, depth proxies, contact AO) | Not started. `gpu/shadows.js` is a stub: `csmShadow` returns 1 (lit), which is what the GLSL returns while `csmStrength` is 0 |
| 4-11 | treegen/vegetation, impostors, shrubfield, grass, rocks, water, animals | Not started |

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
  `EXT_disjoint_timer_query_webgl2` and its numbers here are 3-5x the wall time: not used.
- `textureLoad`, `.depth(layer)`, `.grad(dx, dy)`, `.level(l)`, `textureSize`, `Loop({ start, end, condition, type })`,
  `Break`, `Continue`, `Discard`, `If/ElseIf/Else`, `select`, `uint` bit operations (`bitXor`, `shiftRight`) all
  generate what their GLSL counterparts do (the numeric checks below are exact).
- A texture's `onUpdate` runs on the WebGPU backend too, so `gpuRelease.js` drops a texture's bytes after its first
  upload there as well.
- Mipmaps: three's WebGPU mipmap pass and ANGLE/Metal's `glGenerateMipmap` differ by one level on some texels of the
  cloud noise (no simple CPU box filter reproduces the GL's: `scratch/webgpu-port/glmips.js`).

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

## Next: shadows (`shadows.js`)

The plan's step 3. The cascades' depth targets as `RenderTarget`s with `DepthTexture` (compare function set, so the
node builder gives a comparison sampler); the depth proxies (trees, shrubs, rocks, the raven) drawn with
`MeshBasicNodeMaterial`s that write depth only and run the same vertex wind; `csmShadow` in `gpu/shadows.js` over
`atmo.csmMatrix`, `csmTexel`, `csmInvSize`, `csmStrength` and the three maps (`texture(depth).compare(ref)`, the GLSL's
taps and soft blend); cascade 0 every frame, 1 and 2 on change, through the existing `Shadows.update` scheduling with
the renderer calls swapped. Compare against r186's `CSMShadowNode` for picture and time and keep ours unless it matches
and is not slower. Check: the same held frames with `csmStrength` on, and the contact AO (its own small depth pass)
after.
