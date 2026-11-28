# Rig bake-off: our rigging against an outside rigger (2026-11-27, stopped part-way)

Aaron asked on 2026-11-27 whether Tripo's rigger would give better results than our own at the rigging step. This note
is the measured part of the answer. **The study was stopped before the outside rigger had been compared**: UniRig, the
open model, was running on this Mac beside five other lanes when the disk filled, and the orchestrator ended the run.
One UniRig skeleton (the wolf's) had been written; no UniRig skin weights were ever computed. So what follows is a full
baseline of our own rig, two tests on our rig that need no outside tool, one joint comparison on one animal, a reading
of UniRig's licences and of Tripo's docs and terms, and what a fair test would need.

**Recommendation: leave the rig ours for now, and fix three things in it that this study found.** Nothing measured
here says an outside rigger would do better, and nothing says it would not: the comparison that would decide it was
not finished. What is decided is narrower: the faults found in our rig are ones we can fix ourselves, for nothing.

Everything is under `scratch/rig-bakeoff/` (scripts and sheets; the working data in its git-ignored `work/`).

## The six meshes

| | mesh measured | our rig |
|---|---|---|
| gray wolf, bison, grizzly | the hero model's lod0 (20,000 triangles, the mesh bone heat was solved on) | `tools/rig_quadruped.py` joints, `tools/hero_model.py` bone-heat weights, 22 joints |
| California ground squirrel | the Meshy preview the game model was built from, aligned to it | the part rig (rodent template), 8 pivots |
| Steller's jay (wings folded) | the same | the part rig (bird), 8 pivots |
| golden eagle (wings spread) | the Meshy refine, aligned | the part rig (bird, soarer), 6 pivots |

`prep.py` writes each as an `.obj` and an `.npz` in the game's frame. `sheet_six_rigs.jpg` shows the six with our
joints or pivots. The alignment of the two small previews to their game models is loose (the squirrel's median 9.6 mm,
the jay's 8.4 mm with 5 % of points over 51 mm on a 31 cm bird): good enough to draw pivots on, not to measure with.

## The measures

Poses are `tools/hero_model.py`'s own (`bone_mats`, linear blend), so the numbers are what the hero build's pose tests
give. The five: a fore leg reaching 40 degrees (the build's `fore_fwd`), a hind leg extended 40 degrees behind, the
neck down to graze (chest 12, neck 50, head 25 degrees), the sit (the build's), a tail swing (30, 25, 20 degrees).

- **Edge stretch**: the worst edge's length over its rest length, and the 95th percentile of the change over the edges
  within reach of a posed joint (0.6 of its bone's length, held between 6 % and 25 % of the withers height). The
  percentile is taken at the joints because over the whole mesh most edges do not move.
- **Inverted faces**: faces turned inside out, as the hero build counts them.
- **Volume**: the whole mesh's, and at each posed joint the solid between the joint and the skin within reach of it,
  posed over rest (under 1: the skin has closed in on the joint).
- **The leg engine's own** (`gait_variants.mjs`, the code of `tools/gait_measure.mjs`): stride, duty factor, the
  standing leg's swing from the vertical, foot slide, on a skeleton's joints.
- **What a joint is judged by** (`anatomy.py`, no rig in the loop): cut the mesh below a height and the legs fall
  apart; a leg's column is the piece that holds its foot, and its centreline the middle of each 2 % band. The point of
  the hock is the centreline's farthest point behind the line from the column's foot to its top; left and right
  agree within 0.04 of the withers height on all three animals. A leg joint is then judged by its distance from the
  centreline in band radii and by its height against that landmark, a trunk joint by whether it is inside the body and
  how high in the body's section it sits. The fore leg has no such landmark (the sharpest bend of a wolf's fore column
  is the pastern, not the wrist), so wrists are judged by eye on the sheets.

## Baseline: our rig in the five poses

Bone heat on the hero mesh, our skeleton (`bake.py`; `sheet_<code>_poses.jpg`: red where edges stretch, blue where
they shorten).

| pose | | wolf | bison | grizzly |
|---|---|---|---|---|
| fore leg reach 40 | worst stretch / 95th at the joints / inverted | x4.0 / 42 % / 31 | x5.8 / 24 % / 39 | x4.9 / 23 % / 10 |
| | least joint volume | 0.82 shoulder | 0.86 shoulder | 0.87 shoulder |
| hind leg extended | worst / 95th / inverted | x3.9 / 37 % / 34 | x3.6 / 24 % / 0 | x4.9 / 22 % / 31 |
| | least joint volume | 0.68 hip | 0.99 | 0.84 hip |
| graze | worst / 95th / inverted | x7.5 / 41 % / 125 | x7.3 / 113 % / 164 | x5.9 / 43 % / 126 |
| | least joint volume | 0.87 neck | (none under 1) | 0.35 chest |
| sit | worst / 95th / inverted | x7.5 / 42 % / 384 | x4.1 / 31 % / 168 | x6.6 / 32 % / 534 |
| | trunk volume / least joint volume | -14.9 % / 0.25 stifle | -14.1 % / 0.43 stifle | -20.8 % / 0.27 stifle |
| tail swing | worst / 95th / inverted | x4.1 / 18 % / 13 | x1.2 / 5 % / 0 | x1.4 / 5 % / 0 |

The sit's volumes match `docs/avatar-realism.md` (-15 % and -21 %). The worst-edge figures are single small edges in
fur; the percentile and the inverted count carry more. By eye on the sheets: the bison's fore reach pulls a pale
stretch across the whole flank (the upper fore leg's bone lies inside the deep chest and bone heat spreads it over the
trunk); the graze curls the bison's already lowered head into its chest, so its 113 % is partly the pose being wrong
for a bison, not only the skin.

The part rig, by the same measures on the game's own reduced meshes (`generic.py`):

| | pose | worst stretch / 95th at the joints / inverted |
|---|---|---|
| ground squirrel | fore leg 40 / hind leg 40 / head down / sit up / tail swing | x1.7 / 15 % / 2; x3.3 / 42 % / 4; x2.6 / 36 % / 2; x4.9 / 35 % / 0 (volume +13 %); x1.5 / 11 % / 0 |
| Steller's jay | head turn 40 / head down 40 / tail | x2.0 / 43 % / 0; x2.3 / 87 % / 6; x1.3 / 10 % / 0 (the folded wing and the leg turn rigidly: no stretch) |
| golden eagle | wings up 40 / hands folded 50 / head turn / tail | x15.4 / 15 % / 26 (volume -6.9 %, 0.67 at the wing root); x2.2 / 49 % / 85; x1.8 / 52 % / 0; x1.5 / 6 % / 0 |

## Three things found in our own rig

**1. The rig fitter does not know the posture of a pipeline species.** `pipeline/fauna_models.py` calls
`tools/rig_quadruped.py` with no posture, the fitter asks `pipeline.locomotion.resolve` for the species, and that finds
nothing for a species that is not in the hand-kept library. So the bison (hoofed) and the grizzly (flat-footed) were
both fitted with the dog's fractions: all three hero models record `posture: digitigrade, wrist 0.42, hock 0.5`. The
tile's own locomotion rows know better (the elk's says `unguligrade`). Measured on the bison: the hock joint stands at
0.156 of the withers height where the mesh's hock is at 0.23 to 0.27 (10 to 15 cm low on a 1.36 m animal), both wrist
joints lie outside the mesh by a nearest-surface test, and the hip stands at 0.55 where the wolf's is at 0.69. The hoofed fractions alone would
not put it right (0.55 of a stifle at 0.31 is 0.17): the fitter takes the belly line for the stifle, and a bison's
stifle is hidden in its flank above that. This is the "legs are short for the body" of `docs/avatar-realism.md`
item 7, with a cause. The wolf's hock is right (0.227 against 0.23 to 0.25), and the grizzly's near enough (0.155
against 0.11 to 0.13).

**2. One neck joint costs half the graze's torn faces.** The same bone-heat weights, the neck's share re-split along
three joints as the build already splits it along two, and the same total turn spread along the chain
(`variants.py`):

| graze | wolf | bison | grizzly |
|---|---|---|---|
| inverted faces, one neck joint | 125 | 164 | 126 |
| inverted faces, three | 62 | 102 | 50 |
| 95th percentile at the joints | 41 to 34 % | 113 to 77 % | 43 to 42 % |

No rigger was needed for that: it is the skeleton, and the build can add neck joints the way it added ears.

**3. The sit's lost volume is the pose and the blend, not the weights.** Dual-quaternion blending with the same
weights brings the solid at the stifle back from 0.25 to 0.47 (wolf), 0.43 to 0.64 (bison) and 0.27 to 0.65 (grizzly),
but the trunk's volume only from -14.9 to -12.7 %, -14.1 to -12.7 % and -20.8 to -18.4 %, and it turns no fewer faces
inside out. Most of the loss is the folded hind leg passing into the belly. A rigger's weights would not return it;
a corrective for the pose would.

## UniRig

**Licences, read from the files** (code at commit `6793c66`, weights at Hugging Face revision `36842e2`):

- The code is MIT (`LICENSE`), **except `src/model/michelangelo/`, which is GPL-3.0** (its own `LICENSE`), and both
  models are built on it (`src/model/parse_encoder.py` imports it; the skeleton model's mesh encoder and the skin
  model's global encoder). As GPL is generally understood, running the tool puts no condition on what it outputs. Shipping the tool inside this
  repository would bring GPL-3.0 with it, so it could only ever be called as an outside tool.
- The weights are MIT (the model card). The two released checkpoints were trained on Articulation-XL 2.0 (CC BY 4.0,
  "filtered from Objaverse-XL", whose objects carry their own licences, not listed). **The checkpoints behind the
  paper's results, trained on Rig-XL and VRoid, are not released** ("coming soon" on both the README and the card).
- Upstream requires `bpy` (GPL), `spconv` and `flash_attn` (both CUDA builds) and says "CUDA-capable GPU (>8GB VRAM)".
  The model's constructor also fetches the config of `facebook/opt-350m` (its licence tag is "other", as the run
  reported; I did not read it); nothing was downloaded from it. The packages that were installed, with their licences,
  are listed in `scratch/rig-bakeoff/unirig_packages.txt`.

**Does it run on this Mac? The skeleton stage does; the skin stage was never reached.** A subagent got it running on
the CPU without editing UniRig's tree: Blender 4.1's bundled Python 3.11, torch 2.7.0 in float32, real macOS wheels for
`torch_scatter` and `torch_cluster`, and stand-ins for the three things that will not install (`unirig_run.py`,
`unirig_shims/`): the mesh fed through UniRig's own transforms instead of `bpy`; UniRig's own non-flash attention path;
and `spconv`'s one layer type reimplemented from its source, since no macOS wheel exists. That last stand-in was
checked against a transcription of spconv's code, never against a real spconv binary, and spconv's CPU and CUDA paths
disagree when points share a grid cell, so even a faithful CPU run is not exactly what upstream gets on a GPU.

What it cost, as far as it got:

| | |
|---|---|
| disk | 6.5 GB: the skeleton checkpoint 1.4 GB, the skin checkpoint 4.4 GB, the environment 1.0 GB |
| the wolf's skeleton | 255 s to generate, 31 s to load, 7.9 GB peak memory, on a machine at load 33 and deep in swap |
| the other five skeletons, two more seeds for the wolf, every skin | not run: the disk filled (0.67 GB free) and the orchestrator stopped the run |

The weights, the environment and the code copy were deleted afterwards (6.5 GB freed). The wolf's skeleton, the
package list with licences, the checkpoints' hashes and the licence files are kept in `work/unirig_saved/` (ignored).

**The one skeleton** (`sheet_wolf_joints.jpg`: ours red, UniRig's blue, seed 12345, class token `articulationxl`).
Thirty joints: a root at the hips, three spine joints, a three-joint tail, a four-joint chain up the neck into the
skull, fore legs of five joints (a shoulder blade, shoulder, elbow, wrist, paw) and hind legs of four (hip, stifle,
hock, paw). No jaw, no ears. By eye it is a sound dog skeleton, inside the mesh everywhere, left and right matching in
height.

Against ours on the same mesh, the joints matched by hand from its tree (`sheets.py`):

| | ours | UniRig |
|---|---|---|
| hock height, of the withers (the mesh's: 0.25 left, 0.23 right) | 0.227, 0.227 | 0.268, 0.256 |
| hip joint height | 0.69 | 0.79, 0.80 |
| shoulder joint height | 0.75 | 0.68, 0.70 |
| elbow and stifle, distance from the leg's centreline in radii | 0.44, 0.49, 0.77, 1.03 | 1.03, 0.90, 1.08, 1.45 |
| wrist and hock, the same | 0.86, 0.46, 0.19, 0.23 | 0.26, 0.53, 0.56, 0.43 |
| spine joints, height in the body's section (hips, mid, chest) | 0.75, 0.59, 0.76 | 0.79, 0.73, 0.72 |
| a leg's reach over its joint's height | 1.03 to 1.07 | 0.99 to 1.02 |

The elbows, stifles, wrists and hocks of the two differ by 2 to 7 % of the withers height, the hips and shoulders by
11 to 15 %. Neither is plainly nearer the animal by these rulers: both hocks are within 0.03 of the mesh's, ours a
little under and UniRig's a little over; UniRig's spine follows the back where ours dips at the middle; ours sits
nearer the middle of the upper leg. One animal, one sample, and a ruler with no skeleton of a real wolf behind it:
this does not rank them.

**The leg engine on UniRig's joints**, carried into our joint order (`gait_variants.mjs`): foot slide stays 0.0 mm,
but the walk fails its own check (fore duty factor 0.50 where a walk needs over 0.5; ours 0.62) and the stride
shortens from 0.68 to 0.52 m. Its legs stand almost straight at rest (reach 1.00 of the joint's height), which leaves
the engine no slack to plant a foot ahead. So an outside rigger's joints cannot simply be dropped into our skeleton:
the engine's reach rules were tuned to the fitter's proportions.

**What using it would mean.** The skeleton is sampled (temperature 1.5, fifteen beams), so its joint count and tree
can differ between runs and between animals; a pipeline others re-run would not get the same rig twice unless the seed
and the build are pinned, and CPU float32 will not reproduce a GPU's draw. Whether two seeds agree was the next thing
to measure and was not.

## Tripo (read only; no account made, nothing uploaded)

No `TRIPO_API_KEY` is in the main checkout's `.env`. Read from Tripo's developer docs, API pricing page, SDK and its
web terms dated 2026-11-13 (through a Wayback copy; the live site answers a bot challenge that was not passed). The
full reading with sources is in the session notes (`rig-bakeoff-tripo-2026-11-27.md`).

| | |
|---|---|
| needs from Aaron | a Tripo Console account, an API key as `TRIPO_API_KEY` in `.env`, about $2 of API credit (top-up from $1; the API wallet is separate from a web subscription), and his word that uploading the six meshes is acceptable |
| price | rig check free; a rig 25 credits ($0.25); a preset animation 10; failed tasks not charged. Six meshes: $1.50 |
| meshes made elsewhere | yes: the rig call takes an uploaded file or a URL (GLB, FBX, OBJ, STL, 150 MB). The mesh is rescaled and moved, with the factors returned; whether it is turned or re-posed is not said |
| rig types | biped, quadruped, avian, serpentine, hexapod, octopod, aquatic, and "others"; the caller picks, the check recommends. No way to pass joint positions, a skeleton or a joint count |
| the skeleton returned | not documented for any animal type: bone names, count, neck or spine chains, jaw, wing bones, influences a vertex. Only an output would show it |
| licence | outputs made with paid credits may be distributed and licensed, so a CC BY-SA release looks permitted; outputs must not be used to train a competing model, a condition CC BY-SA cannot pass on to others (a lawyer's question); Tripo may embed an invisible watermark; free outputs are public and waived to everyone |
| is it UniRig | Tripo says nothing either way; the UniRig paper compared against Tripo's rigger as a separate system |

The 2026-11-12 finding of "about 25 credits a rig" holds; the terms can now be read; the rigger does take uploads.

## The three questions

**Is our weak point joint placement, skin weights, or the skeleton itself?** The skeleton first, joint placement
second, and the weights not shown to be weak. The skeleton: three neck joints halve the graze's inverted faces with
no change to the weights, and the sit's loss is the pose and the blend. Joint placement: the fitter's posture bug and
its belly-line stifle put the bison's hock 10 to 15 cm low and its hip low; the wolf's are sound. The weights: bone
heat was never set against another rigger's here, so the honest statement is that nothing measured blames them, and
one thing seen by eye (the bison's flank moving with the fore leg) is theirs.

**Does an outside rigger fix the one that matters?** Not shown, and for the skeleton the answer leans no. UniRig's
wolf has the neck chain, the shoulder blades and the extra paw joint ours lacks, and still no jaw or ears; to use any
of it the engine would have to take a skeleton whose joint count changes with the sample, or we carry only positions
onto our own, where the leg engine's walk check then fails. The neck chain and a jaw are cheaper added to our own
skeleton, where the engine already knows the joint order. Whether an outside rigger's skin weights beat bone heat is
the open question, and the only one an outside rigger could win on our skeleton.

**For the body plans with no generic build (rodents, amphibians, insects, fish), would an outside rigger save real
work?** Not tested: UniRig never reached the squirrel or the birds. What is known: both tools claim those plans
(Tripo's hexapod, aquatic and serpentine types; UniRig's training lists name insects and water creatures, though the
released checkpoints are the general ones). A rig alone would not make such an animal move here, because the part rig
and the leg engine are what drive bodies, and neither reads an arbitrary skeleton. An outside rig would save the
fitting; the motion would still be ours to write. This is where a test is most worth its cost, and the place where our
own measures say the least.

## What a fair test would need

- **UniRig**: the machine to itself, or another machine. About 7 GB of disk and 8 GB of free memory for the skeleton
  stage as measured (the skin stage is estimated at 4 to 10 GB, never run); perhaps five minutes a skeleton on this
  CPU when it is not swapping; a GPU machine with CUDA would run upstream's own code with no stand-ins, which is the
  cleaner test. The commands are in `unirig_run_all.sh`; the stand-ins are unproven beyond one skeleton.
- **Tripo**: the account, key and $2 above. It uses no local disk or memory, and it is the quicker way to see an
  outside rigger's skin weights on our six meshes, at the price of uploading them and of a result nobody else can
  re-run for free.
- Either way the comparison code is ready: `sheets.py` and `bake.py` take any skeleton and weights on these meshes.

## Not tested, and why

- UniRig's skin weights on anything, and its skeleton on five of the six: the run was stopped for disk.
- Skin weights carried onto our skeleton against bone heat, and the side-by-side pose sheets: no outside weights
  exist to carry. The sheets show our rig alone, and the wolf's two skeletons.
- Whether two UniRig seeds give the same skeleton.
- Tripo's output: no account.
- The leg engine's scratch-reach test on UniRig's joints (the stride measures were run; the idle layer's gate was not).
- Every number in the wolf's joint table rests on my matching of UniRig's joints to ours by hand, and on a hock
  landmark read from fur-covered geometry.
- The stride measures ran with no locomotion row for these species ("the body alone"), for both skeletons alike.

## Follow-ups this leaves (none done here)

1. Pass the tile's posture to `tools/rig_quadruped.py` from `pipeline/fauna_models.py`, and find the stifle and hock
   from the leg's own centreline (`anatomy.py` has the landmark) instead of the belly line. Rebuilds every pipeline
   quadruped's rig and clips.
2. A neck chain of three and a jaw in the hero skeleton (`docs/avatar-realism.md` item 2), now with a number behind it.
3. Finish the comparison one of the two ways above, if Aaron wants it.
