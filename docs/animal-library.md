# Animal library

Plants are grown from parameter files ([species-library.md](species-library.md)). Animals are
curated meshes, one per species (decision log, 2026-10-25), recorded in `library/animals/`
([README](../library/animals/README.md) has the entry schema and what the client expects from a
GLB). This page is the pipeline around the library and what the first generated model showed.

## Pipeline

1. **Resolve.** A tile's `species/species.json` (from GBIF occurrences) lists its animals by
   `code`. Each code resolves against `library/animals/<code>.json` (or an entry's `aliases`).
   Found and adopted: the client draws it. Missing, or only `candidates`: the gap is flagged in the
   tile build report and in the viewer, and the client falls back to the procedural low-poly body
   (`animalModels.js`) for that species' body plan.
2. **Fill a gap.** A maintainer looks for a CC0 or CC BY mesh first. If there is none, they
   generate one with `tools/meshy_generate.py` using their own key. Generation is a maintainer
   tool: it is never part of a tile build, it costs money, and its output is reviewed before
   anything ships. A crowdfunded region would pay for exactly this step.
3. **Adopt.** A build script per species (`tools/build_deer.py` is the model) scales the mesh to
   the entry's `size`, recolours it to the local animal, decimates to the tiers, and writes the
   rig template's per-vertex `_PART`, `_PARTW` and `_PIVOT` for the body plan, so the animal is
   posed by the same shader as every other (one draw call per species, motion from four floats).
4. **Sign off.** An animal lineup page (to build, like `client/lineup.html` for plants): every
   adopted species at true scale against 1 m poles, each tier, idle, walk and the body plan's
   poses, with the triangle counts. A local naturalist checks it against the animals they know and
   signs the entry off.

Rig templates by body plan: quadruped (legs A/B, tail, head), bird (adds wings L/R), rodent
(bounding pairs, tail curl), snake (to design). Meshy's auto-rigging is humanoid only (its rigging
docs: biped characters with clear limbs; animals return 422), so it does not replace the templates.
The tool wires it (`rig`) but refuses non-humanoid body plans unless forced.

## The tool

`tools/meshy_generate.py` (standard library only):

- `balance`: credits left (free).
- `pricing`: the credit cost per job, with the doc URL and the date it was read.
- `generate --species <id> --mode preview|refine|image`: `--prompt` for a preview, `--preview-job`
  (and `--texture-prompt` or `--texture-image`) for a refine, `--image` (file or URL) for
  image-to-3D, plus `--ai-model`, topology and polycount options. It prints the estimated cost,
  checks the balance, asks before spending (or `--yes`), submits, polls with backoff, downloads the
  GLB, textures and thumbnail into `library/animals/jobs/<species>/<job_id>/`, and writes
  `job.json`: mode, prompt, settings, task id, timestamps, credits charged (`consumed_credits`),
  balance before and after, each file's sha256, and a licence note. `--dry-run` prints the request
  with the key redacted and sends nothing.
- `status --job <dir> [--wait]`: resume an interrupted job and download it.
- `rig --job <dir>`: Meshy auto-rigging, wired but refused for animals (see above).

The key comes from `MESHY_API_KEY` in the environment or the git-ignored `.env` (see
`.env.example`); it is never printed or written. Requests are paced (20 per second is the plan
limit; the tool sends at most 4) and a 429 waits for `Retry-After`. Meshy deletes API output three
days after generation (Terms of Use 2.5), so the tool downloads as soon as a job succeeds.

## Cost (read 2026-10-24 from <https://docs.meshy.ai/en/api/pricing>)

| job | credits |
|---|---|
| text-to-3D preview, mesh only | 5 (`meshy-6-lite`, `meshy-t2`, `meshy-t2.5`), 20 (`meshy-6`, `latest` = `meshy-7.1`) |
| text-to-3D refine (texturing a preview) | 10 at 2K or 4K, 15 at 8K, on top of the preview |
| image-to-3D, mesh only | 5 or 20 as above |
| image-to-3D, textured | 15 (lite and t2 models, 2K) to 30 (`meshy-6`, `latest`, 2K or 4K), 35 at 8K |
| auto-rigging | 5 (humanoids only) |
| animation | 3 per action |

A textured species from text is a preview plus a refine: 15 to 30 credits. Failed tasks are
refunded. The API needs a paid plan.

## Licence

Meshy Terms of Use (<https://www.meshy.ai/terms-of-use>, last updated 2026-09-19):

- **3.2:** customers on a paid plan own their Customer Output, to the extent the law allows;
  free-plan output is owned by Meshy and offered under CC BY 4.0 with credit to Meshy. The API
  refuses free plans (402), so every API-generated model is paid-plan output owned by the account
  holder, who may release it under the project's CC BY-SA 4.0 asset licence. Meshy's help article
  on commercial use agrees (paid plans: private ownership, no attribution required;
  <https://intercom.help/meshy/en/articles/16102098-can-i-use-meshy-assets-commercially>).
- **2.4:** do not remove or alter AI-identifying metadata or watermarks Meshy embeds. The first
  GLB carried none (generator string only, no copyright or extras), but build scripts must carry
  over any that appear.
- **2.5:** non-Enterprise API output is deleted three days after generation.
- **2.6(xi):** generated assets may not be used to train AI models that compete with Meshy. This
  binds the account holder, not CC BY-SA licensees downstream, but note it in the entry.
- Caveat: AI-generated output may carry little or no copyright in some jurisdictions (the US
  Copyright Office position), so the CC BY-SA licence covers what rights exist; the credit
  "generated with Meshy" goes in the entry, the build script header and the GLB's
  `asset.copyright` regardless.

Redistribution in the open library is therefore allowed for API (paid) output. A model made on a
free web-app account is CC BY 4.0 owned by Meshy: also redistributable, with credit to Meshy, but
not relicensable as CC BY-SA. Meshy Community models are CC0 (3.3).

## First job: a standing common raven (2026-10-25 UTC)

One text-to-3D preview, `meshy-6-lite`, triangle remesh to 20,000 faces, 5 credits (balance 3,052
before, 3,047 after), 34 s of processing. Prompt and settings are in
`library/animals/jobs/corvus_corax/01a1718c-6181-76da-923a-ce2ae3f4293e/job.json`.

- **Silhouette:** reads as a raven from the side at once: a heavy, arched bill with a culmen
  ridge, shaggy throat hackles, a defined crown and eye, layered coverts and long primaries, a long
  tail. Better species likeness than the current flying model, which has a generic bill.
- **Wings:** folded, but they stand off the flanks at the shoulders, so the bird looks puffed or
  mantling: about 0.32 m wide at true scale against about 0.2 m for a sleek raven. A folded-wing
  mesh also cannot open into flight under the part rig, so it is a ground and perch model only.
- **Feet:** good: scaled tarsi, three forward toes and a hind toe with claws, flat on the ground.
- **Bill:** the best part. Nasal bristles are only hinted by feather shards at the base.
- **Tail:** long and tapered in plan; the wedge (graduated outer feathers) is weak.
- **Posture:** a forward hunch rather than an upright stance; plausible for a foraging raven.
- **Topology:** remesher triangle soup with sculpted feather shards, 20,627 triangles, 3% slivers,
  14 pieces once UV seams are welded, 20 open edges. UV-unwrapped, but no material or texture
  (a preview is mesh only). Normalised to 1.9 units long, +y up, bill toward +z, which matches
  the client's axes. It will decimate to 2,000 / 1,000 / 300 triangles without trouble; the
  feather shards will go.
- **Texture:** none. A raven is black with a blue-purple gloss, which the client can draw from
  vertex colour and the shader; a 10-credit refine would bake a 2K colour map with lighting
  partly baked in, which the deer pipeline would discard anyway.

Judgement: a good start for a ground raven. A refine is not worth paying for this species. If
more is spent, it should be one more `meshy-6-lite` preview (5 credits) with the wings pressed flat
to the flanks, or one `latest` preview (20 credits) to compare the full model, and a separate
spread-wing glide preview if a mesh flying raven is wanted.

## Rig templates

The drawn animals are posed by the procedural part rig in `client/src/animalModels.js`: no skeleton, each vertex
carries a part (`_PART`), that part's weight (`_PARTW`) and its pivot (`_PIVOT`), and the vertex shader turns
parts about their pivots from one per-instance vec4 (phase, gait, pose, flick). Parts 0-6 (body, legs A/B, tail,
wings L/R, head) are the original scheme the deer and every procedural model use, unchanged. Two templates extend
it (adopted 2026-10-25 for the scrub-jay, quail and squirrel):

- **Bird:** body, legs A/B (procedural legs added by the build script), tail, head (with the neck; pivot at the
  neck's base, nodding with each step on the quail), wing L/R (the arm, pivot at the shoulder) and HAND_L/R (9,
  10; pivot at the wrist). The generated mesh's folded wings stay body geometry. Flight uses wing cards; since
  2026-11-07 every bird's (drawn or procedural) are made at load by `client/src/birdWing.js`: three cards per side
  (the arm to the wrist, the hand, and the tip, TIP_L/R 11/12: a rounded or pointed tip, or a fan of fingers on a
  heavy low-index wing), shaped by the old cards' span and chord and AVONET's Hand-Wing Index, and posed by one
  wing rig (shoulder, wrist, fingertip joint: the wave out along the wing, the wrist bent on the upstroke, a Z-fold
  against the body on pose, tucked inside a drawn mesh's own folded wing at the end of the fold). The soarers'
  flight meshes keep their own wings on the same rig (pose their stoop). See decisions.md, 2026-11-07, segmented
  wings.
- **Rodent:** body (hindquarters), CHEST (7; pivot at the lumbar: flexes with the bound, rises to sit up),
  head and fore legs (children of the chest), hind legs, tail and TAIL_TIP (8; child of the tail: a lagged wave
  and an extra curl on pose). A tile's own rodents and rabbits are built for it by `tools/build_rodent.py`
  ("The rodent build", 2026-11-27).

The parent chain is one level: a child's own rotation first, then its parent's about the parent's pivot (read
from the GLB's `extras.rig`). A second per-instance vec4, `aAnim2`, carries what the four floats cannot: wing bow
in a glide and tail spread for birds, leg splay (climbing) and the lagged tail-tip flick for the rodent, and a
colour variant (the female quail's second colour set, `_COLORB`). Per-species constants (sit-up angle, spine
flex, hand lag, collapse and so on) are in `RIG` in `animalModels.js`; a rebuild that moves a joint needs no
client change. Each drawn species falls back to its procedural model while loading or on error, and
`?<name>=proc` (`deer`, `squirrel`, `quail`, `jay`, `stjay`, `hawk`, `vulture`, `fox`, `coyote`, `rabbit`, `jackrabbit`, `vole`,
`lion` or `cougar`, `buck`; `animals` for all) draws the procedural one for A/B.

- **Quadruped:** the deer's parts (body, legs A/B as diagonal pairs, tail, head), on the plain path (doe, buck,
  gray fox, coyote, black bear: a Meshy mesh adopted by tools/build_bear.py, 2026-10-28) or the rig path when the tail has a TAIL_TIP (mountain lion). `aAnim2.w` is a gait selector:
  0 diagonal pairs (walk, trot), 1 fore pair against hind pair (gallop), read from the sign of each leg pivot's z.
  Every model carries `drop` (how far the body lowers at pose 1 so the folded legs meet the ground) and the lion
  `poseMax` 0.6 (past it the elbows sink).

### Soarers and the Steller's jay (2026-10-25)

- **Red-tailed hawk, turkey vulture** (`tools/build_redtail.py`, `build_vulture.py`): flight meshes on the bird
  template with the wings spread for good (`collapse` 0). The generated body, head and tail are kept and fixed
  (feet off, nose-up pitch levelled, the vulture's head shrunk and tail stretched); the generated wings are cut at
  the body and lofted from their traced plan outline, so dihedral (5 and 17 degrees), chord, hand shape and finger
  count (five and six) are set by the script and the underwing pattern is rows of faces at every tier. The client's
  existing soaring, banking, teetering, flapping and stoop drive them (arm at the shoulder, hand lagging at the
  wrist; the hawk's hands droop and tail closes in a stoop through `aAnim2`). Tiers 2,500 / 900 / 250 at 40 and
  150 m (hawk), 50 and 180 m (vulture); lod2 wings are 2.5x thicker so they never thin out edge-on.
  `?hawk=proc`, `?vulture=proc`.
- **Steller's jay** (`tools/build_stellersjay.py`): the scrub-jay's template and constants; one tail replaces the
  generated doubled one, crest blades replace the crest block. It is a new species in `animals.js` (it was sound
  only): the scrub-jay state machine anchored on pines from the vegetation's near set (`veg.nearPlants`; `veg.oaks`
  holds only oaks), conifer and mixed forest, groups of 2-4, cap 60; perched birds hop up their tree branch by
  branch and the group moves on to the next pine. Perches sit in the crown envelope, not on modelled branches.
  `?stjay=proc`.
- **Light through the feathers** (`animalModels.js` `UNDERWING`, 2026-10-25): flying birds get a transmission term in
  the shared animal material, so a wing or tail seen with the sun beyond it is lit through by its own vertex colour:
  the red-tail's pale lining glows with the wrist commas and dark edges standing out, the vulture's silver flight
  feathers read against the black lining. Thinness comes from the rig's parts (hand most, arm ramping to the trailing
  edge, tail 0.7, body 0.08) and the colour's brightness (dark feathers pass almost nothing: the raven stays black).
  Cloud shadow applies, the cascaded map does not (the wing would shadow its own underside); fades out at 300-420 m.
  Not on the ground raven or the mammals (they compile without it); gated off by pose for perched and ground birds;
  `underwingLight.value` scales it live. From below at 30-250 m the hawk's mean went from ~(63, 54, 43) to
  ~(140, 131, 116) and the vulture's from ~(42, 40, 36) to ~(81, 78, 73); views from above, the raven, a deer and a
  perched jay are unchanged. The lineup page's three.js shadow map does shadow the term (the game's does not).

### Mammals in the client (2026-10-25)

Wired in `animals.js` / `animalModels.js` from the mammal build lane's GLBs. Per species: cap, tier switches,
habitat, hours, groups, motions.

- **Gray fox** (`loadFoxMesh`, plain path, amp `[0.5, 0.35, 1.0, 0]`, pose `[0.3, -0.25, 0.2, 0]`, drop 0.17 m):
  cap 16, tiers at 18 / 56 m; woodland and chaparral edges; about before 9:00 and after 16:30, bedded at an oak's
  foot by day; alone. Walks, trots, stands alert, sniffs and mouse-pounces; trots off from a low player inside
  32 m, or (one time in three) runs up a leaning oak to the fork and lies on a limb.
- **Coyote** (`loadCoyoteMesh`, amp `[0.45, 0.3, 1.1, 0]`, pose `[0.3, -0.35, 0.2, 0]`, drop 0.26 m): cap 8,
  22 / 68 m; grassland and open savanna; dawn and dusk (and night), bedded by day; alone or a pair (the mate keeps
  a slot behind). Long trots, pounces; flees at 40 m (a gallop when close), stops 60-110 m off and looks back.
- **Brush rabbit** (`loadRabbitMesh`, template R with a chest, no tail tip; `RIG.rabbit`): cap 80, 6 / 20 m, drawn
  and thought only within 120 m of the eye, spawned within 220 m; brush edges (brush beside grass); 1-3 around a
  patch of cover. Dawn and dusk: hops out to feed within 7 m of cover, nibbles, sits up; by day still in its form.
  A low player inside 22 m: it freezes, then hops quietly back to cover; inside 9 m (or 15 m when the freeze
  ends) it bolts for cover in a zig-zag bound, tail up. Rebuilt 2026-10-25 with the ear fix: `build_rabbit.py`
  shrank the right ear about the left ear's base (symmetrize copies the left half's group names onto the right),
  so it sat 1 cm nearer the midline; each ear is now picked by side (x sign), and lod2 keeps each ear's top 4 mm
  so the now-symmetric collapse does not take the ears down to stubs (898 / 300 / 58 triangles).
- **Black-tailed jackrabbit** (`loadJackrabbitMesh`, template R with a chest, no tail tip; `RIG.jackrabbit`: the
  rabbit's with amp `[0.95, 0.4, 0.85, 0]` (longer reach, a deep head dip) and spine 0.26): cap 40, 12 / 40 m,
  drawn and thought only within 250 m of the eye, spawned within 300 m; open grassland, savanna and pasture, sparse
  chaparral (`SUIT` times openness); one or two per cell, each its own form (beside a shrub of the near set, else
  in the grass). By day hunched in the form (pose -0.6: chest down, forelegs forward, head tilted back; the ears
  stay up, no ears part); about before 8:00 and after 17:30 (and 8% of them by day): lopes 10-40 m out at 3-5.5
  m/s, feeds in 0.3-0.6 m hops with the head down 1-3.5 s at a time, sits up, lopes on to another patch within
  45 m of the form. A low player (under 25 m above it) inside 30 m: it freezes, ears up, 1-4 s (in the form 4-10 s,
  flushing only inside 7 m), then bolts if still inside 30 m (at once inside 10 m): ~14 m/s, bounds of ~4-5 m
  (6 m on an occasional high bound), 15-30 degrees to one side of the line away from the player and then the
  other (a 30-60 degree turn every 2-4 bounds), 60-150 m, then a lope and a sit, looking back. Constants in
  `animals.js` `JACK`. Until a tile's species step has run with the jackrabbit in `species_data.py` it is seen by
  every observer (`PENDING`). Sound: a thump (the rabbit's synth, a little louder) now and then on a freeze or bolt.
- **California vole** (`loadVoleMesh`, template R, no tail part; `RIG.vole`): cap 150, 3 / 10 m, drawn and thought
  only within 40 m of a camera under 10 m above the ground, spawned within 140 m; grass; any hour; one or two per
  2-5 m runway. Scurries, clips grass, sits up to eat; a player within 4 m sends it down the runway into a burrow.
- **Mountain lion** (`loadCougarMesh`, rig path for TAIL_TIP 8; `RIG.lion`, amp `[0.35, 0.3, 0.6, 0]`, pose
  `[0.35, 0.6, 0.3, 0]`, poseMax 0.6, drop 0.19 m): cap 3, 40 / 124 m. One territory per 1.5 km cell (p 0.4) whose
  home is oak, mixed, chaparral or riparian; only the nearest within 550 m lives, so at most one group: a lone adult
  or a mother with one or two young at 0.6 scale. About before 8:30 and after 17:00, crouched under an oak by day.
  Stalks (slow, low, head down, tail tip twitching) with crouched waits; slinks off low from a player inside 50 m.
  The brief's tail pose (-0.2) became +0.6: the tail's J reaches the ground, and a lowered tail sank into it.
- **Buck** (`loadDeerBuckMesh`, the doe's constants, drop 0.515 m): its own slot (BK, cap 40, 30 / 90 m, planar
  shadow), about one in three of a herd's followers. Antlers per instance (`ANIM_ANTLER`, `aAnim2` = growth,
  velvet, young): each buck casts between 1 January and 1 March, regrows in velvet from late April (full by July),
  sheds the velvet in late August or early September; so hard in fall and early winter, cast in late winter and
  spring, velvet in summer. The date is today's when the season is the real one, else the season's midpoint.
  Cast: every antler vertex but the burr ring folds into the burr (mirrored in x); velvet: pushed out along the
  normal (most at the base) and greyed; a young forked-horn (35%) folds the rear second fork (`_TINE` 1) into its
  base. Procedural fallback: `buildDeerBuck` (buildDeer 5% larger with cone antlers).
- **Deer bedded drop:** the drawn deer drop 0.49 m (doe) and 0.515 m (buck), scaled with the instance, in
  `drUpdate`, the planar shadow (which now scales the drop by the instance) and the lineup; the procedural deer
  keeps 0.6 m.
- **Ground:** animals now stand on the rendered terrain (the 10 m triangle mesh, rocks.js `meshH`), not on the
  finer bilinear height field, which in a hollow lies up to ~0.6 m under the mesh and buried bedded deer.
- Procedural fallbacks for all five (`buildFox`, `buildCoyote`, `buildCougar`: one box-and-ball quadruped
  builder; `buildRabbit`, `buildVole`). Planar sun shadows for fox, coyote, lion and buck as for the doe.
- Sound: a coyote yip-and-howl caller in `sound.js` (dawn, dusk and night over grass; on a real coyote within
  300 m when there is one).
- Cost (2026-10-25, the start view, 281 animals): `animals.update` 0.11-0.16 ms a frame, the mammals' updates
  0.016 ms of it; frame time with the six new species shown or hidden within noise at the start view and beside a
  herd. Debugging: `__we.animals.summon('fox' | 'coyote' | 'rabbit' | 'jackrabbit' | 'vole' | 'lion' | 'buck', d)` puts a group
  d m ahead of the camera until `clearSummoned()`; `antlerMonth` pins the antler date.

## Lineup page

`client/lineup_animals.html` (`client/src/lineupAnimals.js`) is the sign-off page, the animals' counterpart of
`client/lineup.html`. One row per species in `index.json` plus every species with a drawn mesh (the buck has its
own row): the drawn GLB on the left and the procedural model on the right, at true size beside a 1 m pole and
ground bar in 10 cm bands, under the game's atmosphere (sun, sky light, exposure; cloud shadow off) for any
season and hour. The camera stands a fixed 5.5 m off so sizes compare between rows; "zoom to fit" frames each row
instead, "three-quarter" and "from above" turn it, and dragging a view turns that row. Switches: tier (lod0-2),
pose or motion (idle, walk / bound / hop, run (gallop, bolt, dash), graze / tail flick / peck, bedded / sit up /
perched, flap, glide, climb), each model with its own bedded drop and pose limit, the buck's antlers for the
season (the second-colour box draws a young forked-horn), written to the same `aAnim` / `aAnim2` attributes `animals.js` writes; a motion the body plan lacks
shows idle and says so. GLBs load as their rows scroll into view (`?all=1` loads every one); a missing or broken
file leaves the procedural model and a note. A GLB without a loader in `animalModels.js` is read the same way
with generic rig constants (marked on the row); a new `load<Name>Mesh` export or a GLB whose `extras.species`
names a species joins its row.

Metrics, from the rest geometry: triangles per tier, GLB size, length (with the tail), head and body (nose to
the TAIL pivot), shoulder (top of the body over the fore legs' pivot) or wingspan, top, and the area-weighted
mean colour of the up-facing body faces (buried faces of the procedural primitives skipped) against the brief's
back or coat colour for the season (ΔE76). The brief's numbers are the entry's `size` (head and body or total
length, by its note), then the draft's "draw" values. Red marks a difference over 10% (ΔE over 10). Two
reference photos per species from the draft's section 3 (image-to-3D picks first), thumbnailed only when CC0 or
CC BY and served cross-origin (Wikimedia Commons and iNaturalist APIs), else a link. A local picks a verdict and
writes notes; both stay in that browser's localStorage, and "copy JSON" gives `{species, verdict, notes}` for an
issue. Scripting: `__animalLineup.metrics()`, `.table()`, `.loadAll()`, `.set({tier, motion, season, hour,
view, fit})`. URL: `?only=<id,...>&tier=&motion=&season=&hour=&view=&fit=1&slow=1&all=1`.

Known measurement limits: the vole's tail is part of BODY, so its head and body reads as the whole length; the
rabbit crouches, so its straight-line length is shorter than the spine the build script scaled; the squirrel's
curled tail shortens its total length the same way.

## Ground raven wired (2026-10-25)

`raven_ground.glb` is drawn by `animalModels.js` `loadRavenGroundMesh` on the bird template with a ground variant
(RIG_GROUND): aAnim2 = (wing flick, head yaw, hop). The folded wings never collapse; a flick lifts and opens WING at
the shoulder with HAND following at the wrist; hop swings both legs together (0 alternates them: a walk). lod0 is
drawn with its texture and smooth file normals (turned with the parts), vertex colours off; lod1 and lod2 with
vertex colours. Ambient ravens (`animals.js`, DRAWN[RV] hybrid) use it on the ground and perched (standing,
walking, hopping, pecking, caching beside a shrub within 6 m on foot), tiers at 15 / 50 m, and the procedural
flying raven in the air; the swap is at touchdown and take-off with position and heading kept and the flying model
lifted 0.12 m so the bodies line up. The player (`raven.js`) lands with hover then Z (`flight.js` `landed`) and
stands on the ground model, head following the look and the body catching up in hops (since: walking, below).
`?ravenground=proc` for A/B. Still a shape change at the swap itself (spread or folded procedural wings against the
mesh's folded ones), softened by the wings settling after touchdown and lifting before take-off.

## The player raven on foot: landing by contact, hopping, the swaps hidden (2026-10-25)

**Landing is by contact** (`flight.js` `contacts`, swept every 0.15 m of each frame's move so a long frame or a dive
cannot pass through): the body within 0.35 m of the ground (drawn terrain or a close rock top, the squirrel
controller's footing) or the bark of a limb within 0.3 m, at under 7 m/s airspeed, and the raven takes hold. On the
ground it keeps its heading; on a branch it turns along the limb (toward the tip or the trunk, whichever is nearer
its heading) with its feet on the bark's top. Over 0.25 s it slides from where it touched to the perch while the
wings fold, then the models swap (below); the camera dips slightly. Faster than 7 m/s, or into wood it cannot stand
on (a trunk, a limb steeper than ~44 degrees), it bounces: heading mirrored about the contact normal, 85% of the
speed kept, a flap (the flare); grazing the ground it skims (the old 2 m flight floor is gone). Deep water is
skimmed, not landed on. Hover then Z down still works and is the gentle way in. After a take-off contacts are
ignored for 0.6 s, and the plant just left for 1 s. A HUD row ("landed") says "perched on a blue oak, 4 m up" or
"on the ground".

**Branches** (`perch.js` `Perches`): the plants of the vegetation's near set, read from the near instances themselves
(species, the variant's seed, the instance matrix), so the wood is exactly the drawn wood: `treegen.treeWood`
exports the stems the near tier tubes for that (species, seed) from the cached skeleton (nothing regrown). A plant's
world-space stems (points, radii, arc lengths, a box each) are built the first time a query comes near it (about
0.2 ms for an oak) and kept while it stays in the near set. Plants sit on a 10 m grid by their crown reach; a query
reads one cell and tests only stems whose box holds the point: about 4 segments and 0.012 ms per query, 0.02 ms per
flight frame. Perchable: wood at least 1.5 cm thick, sloping less than ~44 degrees, its top 0.8 m or more above the
ground, and clear (0.1 m) of the parent limb at its base. Thinner wood (the close tier's twigs, the near tier's
outer twigs) is passed through.

**On foot** (`updateGround`, state in `flight.gnd`, drawn by `raven.js`): no walking gait; ravens on the ground
mostly hop. **W / S** hop forward 0.6 m and back 0.4 m on both feet (held: hop after hop); on the ground each hop
goes as far as the footing lets it (rises up to 0.45 m, the arc raised over what it crosses, no deep water); on a
branch it moves along the limb the way the body faces along it and stops where the limb stops being perchable (the
thin end, a steep bend, the parent limb), the body keeping to the limb as it bends; facing across the limb, a hop on
the spot. **A / D** held hop round 45 degrees at a time; tapped (under 0.14 s), a step round of about 17 degrees.
**Arrows, a drag, or Shift with W A S D** look about (the head follows; on the ground the body hops round when the look
runs more than ~57 degrees ahead). **Space** takes off: from the ground forward and up to 2 m, from a branch a drop
(nose down, falling at first) into a glide; **X** straight up into a hover; either way the folded wings lift and
open for 0.2 s first. **E** pecks up an acorn within 0.8 m of the bill on the ground, or from a branch a crown
acorn within 1.2 m (`acorns.js` `acornNear` / `playerPick`; the raven's automatic 6 m pickup often gets there
first). Chase camera on the ground 0.8 m up and 2.5 m back, about 23 degrees off the tail; perched 0.55 m up and
1.7 m back, pulled in short of any limb between it and the bird.

**Swaps**: on touchdown the flying model's wings fold over 0.25 s (bones swept back, lowered and scaled toward the
folded wing's length, the body tilted 0.3 rad nose up with the head kept level), then a 0.12 s alpha-hash dissolve
to the ground model (incoming fully in over the first half, outgoing out over the second); on take-off the ground
model's wings lift and open over 0.2 s, then the flying model dissolves in from half folded at the top of a
wingbeat and unfolds over 0.3 s. The touchdown slide and the turn onto the limb are continuous (largest per-frame
step 4 cm). Known: the dissolve's dither shows for 6-7 frames; a turn onto a limb at right angles to the approach
is a quick swivel (0.25 s); perched, the camera often sits in the crown's foliage; bouncing off a low limb just
after a take-off under a crown is common; the ambient ravens still perch on treetops their own way (`animals.js`
does not use `perch.js` yet).

## Next (adoption lane)

1. `tools/build_raven_ground.py` on the deer model: scale to 0.62 m bill to tail, weld, decimate to
   three tiers, colour (black, a slightly browner worn wing, black bill and legs), assign the bird
   template's parts (head and neck, legs A/B, tail; folded wings as body or as a small "tuck" part)
   and pivots, and carry over any Meshy identifiers.
2. Done (see "Ground raven wired"): the ground and perched raven (acorn game, ambient, the landed player) uses
   the new mesh, with a swap on landing and take-off.
3. The animal lineup page and the GBIF gap report in the tile build.

## Western fence lizard and the reptile template (proposal, 2026-10-26)

`client/assets/fence_lizard.glb` (`tools/build_fence_lizard.py`; brief `library/animals/drafts/sceloporus_occidentalis.md`;
entry `library/animals/sceloporus_occidentalis.json`): one Meshy `latest` preview (20 credits) and a refine kept as a
colour reference (10); no CC0 or CC BY lizard was usable. 0.18 m (snout to vent 0.07 m, tail 0.11 m), back 2.6 cm,
belly 8 mm up; lod0 1,200, lod1 400, lod2 120 triangles. Not wired: no `load…Mesh`, no `RIG` entry, not in `index.json`
or any tile's `species.json` (the GBIF step has no reptiles). The wiring lane adds the template below.

**Parts** (`_PART`, `_PARTW`, `_PIVOT`, as the other templates): BODY 0 (the root), LEG_A 1 (left fore, right hind) and
LEG_B 2 (right fore, left hind), splayed out, pivots at the shoulder and hip rings where the limb leaves the trunk;
HEAD 6, pivot at the neck; TAIL 3 (inner half, pivot at the vent) and TAIL_TIP 8 (outer half, pivot mid-tail, a child
of TAIL: one-level chain as the lion's). No CHEST. A per-vertex `_BLUE` (1 the male's belly and throat patches, 0.5 the
patch's black edge, 0 elsewhere). `extras.rig` (`kind: 'reptile'`): `head`, `tail`, `tail_tip`, `fore` and `hind` (the
left pivots, as the rodent's), `legs` {FL, FR, HL, HR}, `snout_z`, `vent_z`, `tail_end_z` (the spine's ends, for the
wave), `belly_y`, `back_y`, `drop` (0.007 m), `blue_off` and `throat_off` (linear colours the patches fade to).

**aAnim** (phase, gait, pose, flick):
- **phase**: the stride. Legs in diagonal pairs (A against B, half a cycle apart), a sprawling swing: each leg turns
  about the vertical through its pivot (protraction and retraction, hind legs ~1.3x the fore) and lifts about the
  body's long axis on the forward half (max(0, cos)) so the foot clears. And the **lateral undulation**: every vertex is
  bent sideways by a travelling wave along the spine, s = (snout_z - z) / (snout_z - tail_end_z), x += A · gait ·
  env(s) · sin(phase - k·s) with env ~0.25 at the shoulders rising to 1 at the tail tip, and the tangent's yaw applied
  to the parts so legs and head ride the curve (the head counter-turns a little to stay on line). Bend after the part
  rotations; no extra attribute (z is the spine coordinate, the rest pose is straight).
- **gait**: 0 still to 1 sprint: scales the swing and the wave. A burst is 0.5-3 m to cover at ~2 m/s; the phase rate
  from distance over a ~0.1 m stride, capped near 12 Hz on screen (the wave carries the read past that).
- **pose**: -1 basking flat, 0 alert (the mesh), +1 the top of a push-up.
  - pose < 0 (bask): BODY down by `drop`·|pose| (belly onto the rock), BODY spread in x (1 + 0.15|pose|) and squashed in
    y toward the belly, legs abducted further (~0.5 rad about the long axis) with the feet kept in place, head down onto
    the rock (~0.25 rad), tail flat.
  - pose > 0 (push-up): the fore body pitches up about the hip axis (the line through HL and HR, ~0.35 rad at 1), the
    fore legs extend to keep the fore feet planted, the head lifts a further ~0.2 rad, and the trunk is compressed in x
    (1 - 0.25·pose) with `_BLUE` vertices pushed down and out, so the blue sides face the viewer; the patches brighten by
    pose · `_BLUE`. The client bobs pose (a bout of 3-8 push-ups, ~2 per second, with head bobs).
- **flick**: a head turn or jerk about the neck (signed yaw, ±0.5 rad).

**aAnim2**: x a static lateral C-bend (signed: steering in a turn, curling round a trunk), y the tail tip's lag and
whip (TAIL_TIP behind the tail's wave plus a flick, as the rodent's `tipLag`), z blue flash (0-1, the patches' colour
alone, for a lateral display without the push-up), w the colour variant (1 male vivid; 0 female: `_BLUE` mixed to
`blue_off` / `throat_off`). Starting constants for a `RIG.lizard`: amp `[0.6, 0.35, 0.4, 0]`, pose `[1, 0, 0, 0]`,
k { wave 0.006 m at the tail tip, waveK 1.6π, pushPitch 0.35, baskAbduct 0.5, squash 0.25, tipLag 0.6 }, drop from the
file; all estimates to tune on the lineup.

**Placement and behaviour** (for `animals.js`): rock outcrops and boulder tops (rocks.js), oak and pine trunks (the
instance on the bark, belly to the trunk, head up or down: the instance needs a full orientation, not yaw only), fence
lines, posts, woodpiles, walls and road edges of the human footprint, and sunny open slopes in grassland, oak savanna and
chaparral; not in deep shade. One male per rock or post with 1-3 females near; cap ~120, LOD switches at 2 and 8 m,
cull past ~25 m from a low camera. Active March-October, by day: out once the sun has warmed the rock, all day in spring
and fall, morning and late afternoon in summer heat (shade at midday); hiding under ~15 C air (cool mornings, cloud,
winter; a few on warm winter days). States: bask (pose -0.6 to -1), alert (pose 0, head flicks), push-up bouts (males,
spring most), sprint to cover from a low player, raven or hawk inside ~2-4 m (a crack, under the rock, or round the
trunk to its far side), hide (culled in the crack), re-emerge after 10-60 s.

## California ground squirrel (2026-10-26)

`client/assets/ground_squirrel.glb` (`tools/build_ground_squirrel.py`; entry `library/animals/otospermophilus_beecheyi.json`,
brief `drafts/otospermophilus_beecheyi.md`). No CC0 or CC BY ground squirrel mesh was usable (Poly Pizza's CC BY 3.0
squirrels are faceted tree squirrels; Sketchfab's CC BY *Spermophilus* models are a toy and a skull and need an account),
so it was generated: two `latest` previews (20 credits each; the first came out half sitting up with a rat tail) and a
refine of the second (10 credits, kept as a colour reference only: its legs and eye ring drifted orange). 50 credits.
The build drops whiskers and fur shards, lofts a new tail (0.18 m, held out behind, 1.7:1, mottled core, darker band,
pale fringe) in place of the strand fan, raises the head 8 degrees, opens the eyes in a wide whitish ring, scales head
and body to 0.26 m, and colours by region with hashed buff and dusky flecks: the pale mantle on the shoulders and neck
in a V either side of a darker band down the back, buff belly. Tiers 2,000 / 600 / 200 triangles; rodent template
(BODY, CHEST 7, HEAD and LEG_A children of the chest, LEG_B, TAIL, TAIL_TIP 8), pivots in `extras.rig`. Not wired yet:
the entry's `rig_notes` give the proposed `RIG` constants for the sentinel sit-up (sit 1.25, foreFold 2.2, pose
`[0.4, -0.3, 1.05, 0]`, drop 0.016 m), checked only by posing the GLB with the shader's math in Blender. The species is
in GBIF for all three tiles (8, 5 and 1 records) but not yet in `species_data.py` `SPECIES`, so no tile's
`species.json` lists it.

## Wild turkey (2026-10-26)

`client/assets/turkey.glb` (`tools/build_turkey.py`; entry `library/animals/meleagris_gallopavo.json`, brief
`drafts/meleagris_gallopavo.md`). No usable CC0 or CC BY mesh (Poly Pizza's CC BY 3.0 turkeys are a faceted strutting
tom and cartoons; Sketchfab's CC BY wild turkey is a flat museum skin), so it was generated with `latest`: the first
preview came back half strutting (fan up, wings drooped) despite "NOT strutting", but with the best head and neck; a
second preview framed as a field-guide foraging bird got the folded tail and wings but hunched the head into the breast;
a refine of the second (10 credits) gave the plumage pattern, too dark. 50 credits (balance 2,822 before this lane's
first job, 2,692 after the three lanes). The build grafts the first preview's head and neck (stretched to the alert
walk) onto the second's body, tilts the body 10 degrees nose-up, lengthens the tail to 0.31 m, adds procedural legs
(drumstick, pink-grey tarsus with a spur, toes), a beard and flush wing cards (bronze coverts, flight feathers barred
white, 1.27 m span), and samples the refine's texture per face, graded to bronze (hen in `_COLORB`). Scaled to 1.10 m
along the spine and 0.95 m to the top of the head (belly 0.35 m, back 0.71 m). Tiers 3,000 / 899 / 300 triangles (lod2
with a procedural neck and head); bird template: BODY, LEG_A/B (hip), TAIL, HEAD with the neck (neck base), WING_L/R and
HAND_L/R, pivots in `extras.rig`. Collapse decimation stalled at ~800 triangles on the generated body's non-manifold
seams (edges with three faces); deleting those faces and filling the holes fixed it, which may help other `latest`
meshes. Not wired; not in any tile's `species.json` or in `index.json` yet.

## Turkey, ground squirrel and fence lizard wired (2026-10-26)

In `animals.js` (slots 17-19: `TK`, `GS`, `LZ`), `animalModels.js`, `lineupAnimals.js`, `identify.js` and `fieldguide.js`.
`pipeline/species_data.py` lists all three (GBIF taxon keys 9606290, 8080937, 2451234; habitat, senses, perception,
calendar; the lizard is the first `reptile`), and the species step was re-run on the three tiles. GBIF records
(home 680_4280 / Placerville 690_4280 / Cosumnes 680_4270): wild turkey 271 / 332 / 37, ground squirrel 8 / 5 / 1,
fence lizard 37 / 21 / 8; each tile's `species.json`, prior and perception matrix carry them (raven, gray squirrel and
acorn woodpecker players perceive all three). Placement does not need a record: like every cell species it is habitat
suitability times the weak occurrence prior (0.6 where no one recorded it), as the hawk's territory cells are habitat
and chance alone. Until a tile's species step has run they are seen by everyone (`PENDING`).

- **Wild turkey** (`loadTurkeyMesh`, bird template, `RIG.turkey`: the quail's constants with amp `[0.55, 0.25, 0.9,
  1.0]` (a far peck on the long neck), collapse 1, bob 0.12, spread 0.5; aAnim2.w the hen colour set, hens drawn at
  0.8 scale): cap 90, tiers at 25 / 80 m. Oak woodland and savanna (`SUIT` times some tree cover, fewer under closed
  canopy), k 0.0014 per 30 m cell for a flock: about 38 flocks on the home tile (computed over its 110,889 cells with
  the prior), 6-15 birds, 60% hens. A flock forages in a loose 6 m spread (walks, pecks, scratches: a few kicks back,
  then a look down), and every 20-60 s walks on 15-40 m (strung out behind the lead) to the best of a few spots of open
  woodland within 150 m of home. Flush: a bird on the ground within 15 m of a raven or hawk player, 8 m of a squirrel,
  10 m of a woodpecker (12 m otherwise) sends the flock, staggered over 0.8 s, on a heavy flight (5 Hz beats on the
  climb, a glide on bowed wings, beats to land) to perches on the drawn wood (perch.js through `sqWood`: on top of a
  limb 3.5 cm or more thick, 3 m or more up, across it) of the oak 12-70 m off that lies most nearly away from the
  threat; down again after 25-60 s to the ground 12-27 m from the tree; wary for 60-120 s after. At dusk (sun under
  about 2 degrees) the flock flies up to a tall oak within 60 m, down at dawn; where the wood is not known (beyond the
  near set) a bird flies into the crown and is not drawn once there. Event `turkeyFlush` (sound.js plays the heavy flush on it).
- **California ground squirrel** (`loadGroundSquirrelMesh`, rodent template, `RIG.groundSquirrel` with the build
  lane's sit-up constants: sit 1.25, foreFold 2.2, spine 0.2, spinePhase 1.2, tipLag 0.6, tipWave 0.25, tipCurl 0.2,
  drop 0.016 m): cap 160, tiers 12 / 40 m, culled beyond 150 m of the eye, spawned within 220 m. Grassland and open
  savanna (`SUIT` times openness), k 0.012 per cell for a colony (about 270 colonies on the home tile in summer; none
  December to February: `SEASON` winter 0, now read with `??` so a 0 holds), 4-12 squirrels round 3-6 burrow mouths
  (one instanced draw: a dark hole in a 0.27 m ring of bare dirt, tilted to the slope). One sentinel at a time sits
  bolt upright (pose 1) at a burrow mouth for 15-60 s; the rest feed low, sit up now and then and move in short runs.
  A raven or hawk player within 25 m (3D, of the colony's 5 m spread), any other player within 10 m, an ambient hawk
  within 25 m, or night: all run for the nearest burrow (3.6 m/s) and vanish; 20-40 s after the threat has gone they
  come up one by one, sit at the mouth, and feed again. Event `gsAlarm`.
- **Western fence lizard** (`loadLizardMesh`, the new reptile template, `RIG.lizard`: amp.x 0.8, wave 0.024 m at the tail
  tip, waveK 5.03, envS 0.2, pushPitch 0.35, baskAbduct 0.5, squash 0.25, legLift 0.4, hindK 1.3, bend 0.05, flickYaw
  0.5, tipLag 0.6): cap 120, tiers 2 / 8 m, drawn and thought only within 25 m of the eye, spawned within 70 m.
  `REPTILE_BODY` in `animalModels.js` replaces the part code for `extras.rig.kind === 'reptile'` (material, shadow depth
  and planar shaders alike): the diagonal legs swing about the vertical and lift on the forward half, a lateral wave
  travels down the spine from each vertex's z (legs and head rigid at their pivot's offset and tangent), basking
  settles the body by the file's drop onto the belly, wider and flatter with the legs splayed, and the push-up pitches
  the fore body about the hip axis with the fore legs stretched to the ground, the trunk compressed sideways and the
  `_BLUE` patches pushed down, out and brightened (`REPTILE_COLOR`; aAnim2.w 0 mixes them to the female's
  `blue_off` / `throat_off`). Sites per cell (`lzSites`): the cell's biggest rocks from rocks.js's own cached plan
  (read only), an oak and a pine trunk, and the open ground beside one; one male at each with 0-2 females. Placed the
  first time it comes within 25 m of the eye (two per frame): on a rock, the highest of six downward rays on the
  rock's drawn close tier (its instance matrix and geometry) with the face normal for up; on a trunk, perch.js's bark
  (`nearOn`) at 0.2-1.5 m, belly to it, head up the stem (one in three down), so the instance takes a full orientation
  (pitch, yaw, roll from the surface basis); on the ground, the terrain's normal. Active March to October while the
  sun is up and the air is 15-34 C (`airTemp`: Placerville monthly normals, low at 6:00, high at 15:00; nothing else
  reads it); otherwise not drawn and not counted. Basks (longer in air under 24 C), sits alert with head flicks, turns
  on the spot curved into the turn, steps on a trunk or the ground; males push up every 10-30 s (3-8 bobs at 2 Hz). A
  player within 2 m: a 0.25-0.55 s dash at 2 m/s (up the trunk, away over the rock, or to its rock or tree) and it is
  gone for 30 s, back at its spot once the player is 3.5 m off.
- HUD "animals near" counts only those present (not down a burrow, in a crack, cold or hidden in a crown); tags skip
  hidden animals. Species cards: clicking one of the three (identify.js `pickAnimal`: a sphere per animal at least
  ~1.2 degrees across) shows its names, distance, what it is doing (`animals.activity`), the season's line and a field
  guide button; the field guide's card for each (what it is, who eats it here, when, and an invitation) also shows the
  first time the player is within 25 m of a turkey, 15 m of a ground squirrel or 3 m of a lizard. The month follows
  `?date=MM-DD` (it also sets the antler date). Procedural fallbacks `buildTurkey`, `buildGroundSquirrel`,
  `buildLizard` (the plain path: no spine wave or push-up); `?turkey=proc`, `?gsquirrel=proc`, `?lizard=proc`;
  `summon('turkey' | 'gsquirrel' | 'lizard', d)`. Lineup: rows for the three with their loaders; motions walk and
  flap / glide (turkey), walk, run and rest = sit-up (ground squirrel), walk, run = sprint, rest = bask, graze = head
  flicks and a new display = push-up (lizard); the second-colour box draws the hen and the female lizard.
- Verified on the home tile (2026-10-26, `?date=06-15`, 9:00): a summoned flock of 13 (6 hens) foraging in the
  savanna flushed from a squirrel player at 6 m and from the raven 12 m off, all 13 onto limbs of an oak 51 m off at
  3.2-8 m, and came down after the timer; the colony 65 m from the squirrel start (7 squirrels, 4 burrows, in open
  oak woodland) kept one sentinel upright, all dived within 1 s of the player coming to 12 m, and came up 22.6 s
  after it left; lizards resolved on an oak trunk (head up, belly to the bark), on a slate fin, push-ups on the
  trunk, a dash up 0.57 m and gone 30 s; with `?date=01-15` no lizards (4 C) and no ground squirrels. Cost at the raven's
  start view: `animals.update` 0.37 ms a frame in all (234 animals, 7 ground squirrels and 14 lizards live, all lizards
  culled from the air), the three species' own updates about 0.015 ms of it; the other tiles load with them, the
  woodpecker and squirrel players unaffected. Captures in the session scratchpad.
- Known: the lizard's wave is gentle at 0.024 m (the build's tail is a stretched copy and thin); its back reads pale
  from directly above in strong sun; a lizard on a rock sprinting moves on the rock's tangent plane, so on a curved top
  it can lift off it for the 0.3 s before it vanishes; the turkey's wing cards read edge-on from the side; a flushed
  flock's perches are often hidden by the crown's leaves (as real ones are); roosting birds beyond the near set are
  simply not drawn.
- Sounds (2026-10-26, `sound.js`, all synthesised; this replaces the "no sounds yet" above). Turkey: a flock foraging
  or walking within 40 m gives a contact call every 12-28 s from a random bird, a soft "putt" (1-3 notes, a sawtooth
  falling a fifth in 50-70 ms through 1.3 and 2.6 kHz formants with a noise click) or, one time in three, a purr (a
  420 Hz voiced tone chopped at 20-26 pulses a second for 0.6-1.3 s); March to May, from first light to two hours after
  sunrise (computed from the latitude and season as `sunDirection` does), a tom of a flock within 300 m gobbles every
  1-3 minutes (a ~1 s rattle: an 11-14 Hz pulse train on a voiced tone rising 330 -> 560 Hz and falling to 300, with
  warble, two formants and breath), and two times in five a tom of another flock within 600 m answers. `turkeyFlush`
  with an oak gives heavy wingbeats (one 5-6 Hz run of broadband thumps and feather hiss per bird, staggered as
  `tkToTree` sends them) and alarm putts from several birds; the near layer adds a few settling flaps (and the crown's
  leaves) as birds go from flight to perch, at most two per flush; with no oak the flock runs off putting. Ground
  squirrel: `gsAlarm` gives a 2-4 note whistle-chirp (a near-pure tone rising 4.3 -> 5.4 kHz and falling to 4.5 kHz,
  90-140 ms each) from the sentinel (the member that dived with no wait), then a soft scuffle when the first of the
  others reaches its burrow (no sooner than 0.6 s after); a colony feeding within 50 m chirps softly now and then.
  Fence lizard: a dash (`L_SPRINT`, or a hide that came between ticks) within 6 m of the listener gives a 0.1-0.2 s dry
  scuttle of claw clicks (noise high-passed at 24 dB/octave, sharper on rock, duller on bark), refDistance 2.5 m;
  nothing else. All of these use the near layer's slots, cooldowns and log (HUD labels "wild turkey", "ground
  squirrel", "fence lizard"); the player cannot be these species, so C gives none of them.

## The skin path: the deer from its own clips (2026-10-27)

Decision log, 2026-10-27 ("the deer is skinned and clip-animated on the GPU"). A species whose adopted GLB keeps its
source's skin (`JOINTS_0` / `WEIGHTS_0`, the skin's joint order and the build's frame in `extras.skin`) and has a baked
clip set beside it is drawn skinned instead of by the part rig, still one InstancedMesh and one draw call a tier.

- **Bake:** `.venv/bin/python tools/bake_clips.py <source.glb> client/assets/<name>_clips --fit client/assets/<name>.glb
  --recipe library/animals/clips/<species>.json [--rate 30] [--f32]`. The recipe lists the clips to bake (loop; `gait`
  with the hoof joint to measure the stride and touchdown; an optional `stride_m` override) and synthetic one-frame poses
  (a frame of a clip with joints aimed or rotated about their heads and every joint moved by `root`). Output: the texture
  (`.bin`, RGBA16F, joints x 3 texels wide, one row a frame) and the index (`.json`: rate, size, joints, scale and offset
  of the frame, per clip first / count / loop / duration / root_motion / stride_m / touchdown / speed_mps). The tool
  prints each clip's numbers and a synthetic pose's hoof heads and lowest joint so a recipe can be tuned blind, then
  checked in the game.
- **Build:** `tools/build_deer.py` (doe and buck) writes the skin attributes; a build script for another skinned source
  does the same (the four heaviest groups, normalised, in the source skin's joint order, read from the GLB's JSON).
- **Client:** `animalModels.js` `loadTiers(url, model, { skin: true })` loads the clip set named by `extras.skin.clips`
  (shared between models of one skeleton; the buck scales the translation column by its size over the texture's) and
  sets `model.skin` and `drop` 0; a missing clip set leaves the part rig. `animalMaterial`, `animalDepthMaterial` and
  `planarShadowMaterial` swap in the skin body and declare only its attributes (Metal has 16 vertex attribute slots).
  The third per-instance vec4 `aClip` = (clip, phase 0..1, blend-to clip + its phase in the fraction, blend weight) is
  written by `driveClips(skin, DEER_DRIVE, state, speed, pose, flick, dt, out, slot)` from the part rig's values, in
  `animals.js` update (per deer and buck; `a.spd` is the AI's speed) and `groundControl.js` draw (the player). Gait clips
  advance by distance over the clip's stride (planted hooves), loops on the clock from a seed; a change blends over
  0.3-1.0 s. `__weDeerDrive.force = 'bed' | 'walk' | 'run' | 'graze' | 'idle' | 'alert'` holds every deer in one clip for
  checking; `__weDeerDrive` also holds the thresholds and rates.
- **Deer clips** (`client/assets/deer_clips.json`, 138 x 531, 586 KB): Idle, Idle_2, Idle_Headlow (100 frames each),
  Eating (180), Walk (35; stride 0.65 m, left fore touchdown at 0.4, authored at 0.56 m/s), Gallop (15; stride set to
  3 m), bed (1, synthetic). Open: no trot clip (the Walk hurries, capped at 2.6 Hz), no eared alert pose, the lineup page
  shows the first frame only.


## What the animals eat and hide in (2026-10-29)

The plant records carry the animals (`library/species/<id>.json` `relations`: `eaten_by` [{animal, part, seasons}],
`cover_for` [animal ids]; the schema in `docs/species-library.md`, "Grasses, herbs and shrubs of the foothill
understory"), so the food web is written once, on the plant's side, and `pipeline/games.py` turns it into each
tile's `games.json` `relations.forage` ([animal, plant, part, resource, seasons]: a grass's or herb's leaves, seeds,
flowers, bulbs and roots are the grass_forbs resource, a shrub's leaves, flowers and berries browse, acorns
acorn_mast) and `relations.cover`, and lists each gather game's `plants`. On the home tile: 187 forage relations.
A deer browses buckbrush, deerbrush, mountain mahogany, toyon, coffeeberry, redbud, wild rose, snowberry, poison
oak, elderberry, monkeyflower and the manzanitas, and grazes the grasses, filaree, clover, vetch, miner's lettuce,
mule's ears and the poppy in spring; the brush rabbit and the jackrabbit graze filaree, clover, vetch, the annual
grasses and needlegrass and hide in buckbrush, coyote brush, poison oak, toyon, wild rose and snowberry; the vole
grazes the grasses, filaree, popcorn flower and clover and digs blue dicks; the ground squirrel takes the grass
seed, filaree, clover and the corms; the quail take seed of the grasses, filaree, lupine, fiddleneck, popcorn
flower and madia and the berries of toyon, snowberry, coffeeberry, elderberry and poison oak, and hide in
buckbrush, coyote brush, toyon, wild rose and the tall grasses; the turkey the acorns, the grass seed, poison
oak's and elderberry's berries. The client reads it in `needs.js` (the plant under a feeding body is named: "blue
dicks here: hold E") and `identify.js` (every plant card's "eaten by" and "shelter for" lines).

## The Hoh rain forest batch (2026-11-05)

The Hoh rain forest tile (`utm10n_429_5293`) listed 39 animals and drew six, all California carry-overs. Aaron approved
the rest of the Meshy allowance for about fifteen Hoh animals. This batch adds nineteen species, drawn and animated, for
120 credits (the ledger, `library/*/jobs/*/*/job.json`: 550 -> 670 of 1,000). Lineup:
[lineup-hoh-animals.jpg](lineup-hoh-animals.jpg) (lod0 with vertex colours, each framed to its own size, a pole in 10 cm
bands; the slug is procedural and is on `client/lineup_animals.html`).

| species | how | credits | build | client (kin, see below) |
|---|---|---|---|---|
| Roosevelt elk, bull and cow | two `latest` previews; both prompts asked for a cow and both came back antlered: the cow is the second bull with its antlers cut and the mane pulled in | 40 | `build_elk.py --sex`, `rig_quadruped.py`, `bake_gait.mjs` | the deer's herds (cows and calves round a lead cow, bulls as the buck's variant slot), the leg engine |
| river otter | `latest` preview | 20 | `build_otter.py` (the lion's template, tail and tip), skinned | the fox's walker kept to the water; it swims low where the stream is deep |
| great blue heron | `latest` preview | 20 | `build_heron.py` (the turkey's template, procedural legs) | the quail's covey machine on the water's edge: a slow stalk, strikes, a slow heavy flush |
| Pacific wren, Canada jay, chestnut-backed chickadee, barred owl, belted kingfisher | lite previews | 25 | `build_songbird.py --species` (the Steller's jay's template) | the Steller's jay's conifer machine with per-species heights, groups, beats; the owl roosts by day, the kingfisher perches over water and dives |
| common merganser | lite preview | 5 | `build_merganser.py` (hen; the drake in `_COLORB`) | the covey machine on the water: swims in a knot, dives, flies fast up the river |
| western red-backed salamander | lite preview | 5 | `build_salamander.py` (the fence lizard's reptile template) | the lizard's machine: the damp floor by a conifer's foot, no basking or push-ups, a slow walk |
| bald eagle | the red-tail's preview (the eagle's lite preview, 5 credits, came back flapping and is not used) | 5 | `build_bald_eagle.py` (the red-tail's template, plank wings lofted) | the hawk's soaring over the valley |
| bobcat | variant of the mountain lion's preview | 0 | `build_bobcat.py`, skinned | the fox's walker and pounce; hunts hares, mice, chipmunks, the Douglas squirrel |
| snowshoe hare | variant of the CC0 rabbit | 0 | `build_snowshoe_hare.py`, skinned (lagomorph); winter white in `_COLORB` above 900 m | the brush rabbit's |
| Douglas squirrel | variant of the gray squirrel's preview | 0 | `build_douglas_squirrel.py` | the gray squirrel's, on conifers |
| Townsend's chipmunk | variant of the ground squirrel's preview | 0 | `build_chipmunk.py` | the vole's runways, by day |
| deer mouse | variant of the vole's preview (a lofted tail) | 0 | `build_deer_mouse.py` | the vole's runways, by night |
| American crow | variant of the ground raven | 0 | `build_crow_ground.py` | the raven's ground and air (the flying crow is the procedural raven at 0.72) |
| ensatina | variant of the salamander | 0 | `build_ensatina.py` | as the salamander |
| Pacific banana slug | procedural | 0 | `animalModels.js buildSlug` | its own crawl, `slUpdate` |

**Kin.** `animals.js` gives every new slot the behaviour of an existing species (`KIN`), with its own mesh, numbers,
habitat (`SUIT`, `SEASON`, the spawn rules in `rebuild`) and the per-species differences in `HOH` (group sizes, perch
heights in the crown, wingbeat, how often a group moves on, how often it drops to the ground, the flush distance, day or
night, water). The update dispatch, `extra()`, the spawns and the few species checks inside the machines read `KIN`; a
variant slot's threat and alarm read its base (`BASE`). Water: `wetCell`, `waterSpot` (water.js `depthAt`) and `surfAt`
(the stream ribbon's or pond's height, through `squirrelControl.waterAt`, wired in `main.js`). The conifers the Steller's
jay needed were only the two foothill pines, so the Hoh's Steller's jays never spawned; `CONIFERS` is now every conifer
genus, and the near set's other trees (alder, maple, cottonwood) are indexed for the kingfisher.

**Playing.** Every new species but the slug is playable from the spirit: the walkers in `groundControl.js GROUND` (elk,
bobcat, otter, hare, the three rodents, the salamanders, the heron, the merganser), the fliers in `flierControl.js
FLIERS` (the four perching birds, the eagle, and the crow on its procedural flyer: `playerModel(name, { air })`).

**Fauna and registry.** `species_data.py` has all nineteen (senses, habitat, an Olympic range band, perception, calendar,
signature, needs, a few diets and alarm calls), pinned to the GBIF keys the tile's records use. `fauna.py` names GBIF's
lumped American animals by the American species (`AMERICAS`: Cervus elaphus -> Cervus canadensis on tiles in UTM zones
1-24) and uses the library's common name where it has one, so the elk shows as "Roosevelt elk"; the generated red deer
traits are gone. On both Hoh tiles all nineteen are present by their records, and the registry puts each at fidelity 3
(rigged and animated; 4 needs a voice). The registry's Meshy ledger now reads the fruit's jobs too (`library/*/jobs`).

**Still wrong or open.** The bull elk's antlers rise only 0.47 m above the poll (the source's beams sweep back), and he
keeps them all year (no cast or velvet yet); the elk bodies are a little short. The owl and the kingfisher are modelled
upright, and are pitched level only for the jay machine's flights (the player's flier still flies them upright). The
otter's swim is the walker lowered into the water (no paddling gait); the fish the otter, kingfisher, mergansers, heron and
eagle eat are not in the world. The salamanders sit at a conifer's foot as a stand-in for the logs they live under. The
deer mouse's rump is heavy; the chipmunk has no stripes on lod2; the bobcat's spots read as mottling. No voices yet. The
camera often sits in the foliage when playing a small bird or the merganser among trees.

## The rest of the Hoh and Mount Olympus (2026-11-06)

Aaron approved modelling the animals both Olympic tiles still listed without a model: the Hoh's fourteen and Mount
Olympus's eight more. Twenty-two species for 25 credits (670 -> 695 of 1,000), five lite previews and the rest variants;
both tiles' queues are now empty and every listed animal has a model (fidelity 3; level 4 needs voices). Lineup:
[lineup-hoh-animals-2.jpg](lineup-hoh-animals-2.jpg).

| species | how | credits | build | client (KIN) |
|---|---|---|---|---|
| American robin, European starling | lite previews | 10 | `build_songbird.py` | the Steller's jay's machine, mostly on the ground (`HOH` ground 0.6-0.65) |
| varied thrush | variant of the robin | 0 | `build_songbird.py` | as the robin, the dark forest floor |
| dark-eyed junco, golden-crowned kinglet, Pacific-slope flycatcher | variants of the chickadee | 0 | `build_songbird.py` | juncos in flocks low and on the ground; kinglets high in the crowns; the flycatcher alone, upright |
| western screech-owl, northern saw-whet owl | variants of the barred owl | 0 | `build_songbird.py` | the barred owl's rules (roost by day) |
| hairy woodpecker | procedural (the acorn woodpecker's builder, recoloured) | 0 | `animalModels.js buildHairyWoodpecker` | the jay machine with `trunk`: clings to the bark facing it, hops up, flies tree to tree |
| osprey, sharp-shinned hawk, merlin | variants of the red-tail | 0 | `build_soarer.py --species` | the hawk's soaring, lower and tighter for the small two |
| glaucous-winged, California and western gulls | variants of the red-tail (lofted gull wings and bill) | 0 | `build_soarer.py` | the vulture's circling glides up the river |
| mallard (hen; drake in `_COLORB`) | variant of the merganser | 0 | `build_mallard.py` | the mergansers' water covey, dabbling (no dive) |
| sooty grouse (male; hen in `_COLORB`) | lite preview (came back pigeon-like, reshaped) | 5 | `build_grouse.py` | the quail's covey in the mountain forest (from 400 m) |
| Olympic marmot | lite preview | 5 | `build_marmot.py` | the ground squirrel's colonies and sentinel, on the subalpine meadows and talus (1,300-2,000 m) |
| yellow-pine chipmunk | variant of Townsend's chipmunk | 0 | `build_yellow_pine_chipmunk.py` | the vole's runways by day, from 900 m |
| montane shrew | variant of the deer mouse | 0 | `build_shrew.py` | the vole's runways at any hour (absent on both tiles by the presence rule: under 3 records) |
| western toad | lite preview | 5 | `build_toad.py` (the salamander's reptile template, tail stubs) | the salamanders' slow walk, near water and on meadows |
| Cascades frog | variant of the toad | 0 | `build_frog.py` | as the toad, at subalpine ponds and wet meadows (from 700 m) |

Also: the colony machine reads its own species (`g.sp`), so the marmots' colonies run beside the ground squirrel's; the
covey machine's water rules key on `HOH.water` (the grouse walks the forest); the near bar's stills and the lineup rows
for all twenty-two. All but the shrew (absent) and the soarers were summoned or met in the world and moved; the robin,
junco, hairy woodpecker, a gull, the marmot, the frog, the grouse, the kinglet and the owls entered from the spirit.

**The two fixes.** `tools/rig_quadruped.py` no longer crashes on a short decimated leg: each leg band (the toe, the
wrist or hock, the ring under the elbow) widens until it holds three vertices, else takes the nearest (`band_at`;
`tests/test_rig_quadruped.py`); the fox, otter and bear rig as before. The owls, the kingfisher and the flycatcher,
modelled perched upright, now fly level as the player: `flierControl.js FLIERS[...].upright` tips the drawn body
forward in the air (the AI's were already pitched by `UPRIGHT`).

**Still wrong or open.** The flat plate tails read as sticks side-on; per-face colour turns fine barring and speckle
into mottling (the starling, the owls, the sharp-shin); the raptors and gulls keep the red-tail's head; no juvenile gull
plumages; the hairy woodpecker is primitive shapes with no braced tail; the toad's and frog's far tier is a lump; the
marmot colonies' burrow mouths are the ground squirrel's size; no voices.

## Snakes built procedurally (2026-11-07)

Meshy kept curling snakes. Asked for a terciopelo stretched out, it returned one short and thick, then one coiled into a
ring, and `tools/build_snake.py`'s gate refused both (40 credits). A snake is mostly a tube along a centreline, so the
pipeline now builds every snake procedurally first, with no source mesh and no credits: `tools/build_snake_proc.py`,
called by `pipeline/fauna_models.py procedural_snake` (in `run` for every snake before any Meshy job, or
`--procedural --codes ...`). It writes the GLB form `build_snake.py` writes (lod0-2 structured tubes of 16, 10 and 6
points round, POSITION, COLOR_0, _PART, _PARTW, _PIVOT, `extras.rig`), so the client draws it on the snake template
unchanged.

- **Size.** Its volume is its mass (the trait card's; the reptiles' from the amniote life-history database) at 1,000 kg/m³,
  as `build_snake.py` sizes a mesh. Its length comes from the amniote database's snout-vent length plus the family's
  tail, where there is one; else from the family's slenderness (total length over the largest girth). The girth follows
  from the volume.
- **Shape, by family** (`FAMILY`; Greene 1997, Feldman and Meiri 2013):
  - vipers: stout (18 girths long), a short tail (12%), and a broad flat triangular head, widest at the jaws' hinge,
    on a thin neck;
  - boas and pythons: heavy;
  - colubrids and elapids: slim (30 to 32 girths) and long-tailed, the head a little wider than the neck.
  The girth profile runs from the snout to the neck, swells to its thickest near the middle, narrows at the vent and
  tapers along the tail. The cross-section is a flattened ellipse with the belly on the floor.
- **Pattern.**
  - The source is the reference photo rule's texture reference (`pipeline/reference_photos.py`: CC0, CC BY or
    CC BY-SA, attribution kept in the GLB's `extras.reference` and the registry).
  - The snake is cut out by the rule's segmenters. Its centreline is the longest path through the mask's skeleton,
    the head the wider end, and each cross-section is re-centred on the mask.
  - Across the body, the colours from one flank over the back to the other are unrolled into a strip. Only the
    light's smooth fall-off to the flanks is divided out: a parabola fitted over the columns, so a stripe stays.
  - The back and upper flanks come from the strip, and the belly from the appearance card's first underparts colour.
  - A palette of 10 (k-means, as `build_snake.py`) gives one flat colour per face.
- **Judged and served by the rule** (`procedural_snake`). The procedural model gets the acceptance rule's check, the
  fitted appearance check as for any model. It is served when it passes and the species has no model that passes. If
  the species has one, the procedural model must also score at least as well on the check and keep at least
  `PATTERN_KEEP` (0.8) of the served model's pattern contrast (the area-weighted spread of lightness over the back and
  flanks). Every decision is recorded in `models.json` under the species' `procedural`, with its numbers.
  - **The terciopelo** (no model; 1.04 kg, 0.88 m as a viper; its pattern from Bernard Dupont's CC BY-SA 2.0 photo
    on Wikimedia Commons): check 1.0, served. Corcovado's slot draws it.
  - **The western terrestrial garter snake** (its pattern from Kathy Lichtendahl's CC BY photo on iNaturalist):
    check 0.976 against the Meshy model's 0.441, but a pattern contrast of 13.5 against 29.2. Its photo shows a pale
    snake whose faint stripes the unrolling blurs at the bends, while the Meshy model's dark body and bold pale stripe
    read as a garter snake. The Meshy model stays. Without the pattern condition the rule would have swapped them.
- **Open.**
  - The pattern is coarse at 16 faces round: blotches read as mottling.
  - A thin body seen obliquely in its photo unrolls with wavy stripes.
  - No eyes or scale detail are drawn.
  - The slenderness and head numbers per family are rule constants from the literature, not measured per species.

## Lamar Valley's 32 stand-ins: what each needs for a model of its own (2026-11-27, phase 1, no credits)

Aaron, looking at the Lamar Valley tile (`utm12n_557_4964`): "we have a number of animals sharing the same model. Can
you run a lane to get models for all the given species we're running with for Lamar Valley". Of the tile's 43 slots 11
have their own model; 32 draw through a kin's, scaled and tinted. This section is what was found before any credits;
the run itself is recorded below it when it happens.

**What the generic pipeline can build today.** `pipeline/fauna_models.py` has four builds: a four-legged mammal whose
trait card's body plan is `quadruped`, a bird by its archetype (soar, perch, ground, wade, water), a sprawling reptile
or tortoise, a snake. That takes 20 of the 32:

- 2 mammals: the American badger and the red fox.
- 18 birds: the Canada goose, Barrow's goldeneye and American coot (water); Brewer's blackbird, western meadowlark and
  brown-headed cowbird (ground); cliff swallow, American dipper, mountain bluebird, vesper sparrow, Clark's
  nutcracker, red-winged blackbird and northern flicker (perch); spotted sandpiper (wade); prairie falcon, American
  kestrel, hen harrier and Swainson's hawk (soar).

**What it cannot, and why** (12; nothing was invented for them):

- **Nine small mammals** (Uinta ground squirrel, yellow-bellied marmot, American beaver, muskrat, least chipmunk,
  montane and meadow voles, western jumping mouse, mountain cottontail): their body plan is `rodent` or `lagomorph`.
  The client draws their kin on the rodent part rig (or the rabbit's skinned rig), and every model on those rigs was
  made by a script written for one species (`build_ground_squirrel.py`, `build_marmot.py`, `build_vole.py`,
  `build_rabbit.py`). There is no generic rodent build. Tried, free: the four-legged build on the library's five
  rodent meshes on disk passes four (the gray squirrel's and the California ground squirrel's three) and refuses the
  vole's (three leg columns under a round body). So a squirrel-sized rodent standing on four feet could go through the
  leg engine as a quadruped; what its kin's colony or runway machine (the sit-up, the dive down a burrow) looks like on
  a skinned quadruped was not tried in the client, and the mouse-sized five would mostly be refused at the preview.
- **The black-billed magpie**: a "walking corvid" on the raven, whose two models (a standing mesh and a procedural
  flier) the client swaps at take-off; `installFauna` gives a slot no model of its own when its kin is such a pair.
- **The Columbia spotted frog and the barred tiger salamander**: archetype `amphibian`, on the red-backed salamander,
  which was built by its own script on the reptile part rig. The reptile build is asked for only by reptile slots. A
  tiger salamander is a sprawler in shape and could take that build by a small rule; a frog is not.

**Free jobs on disk.** Only the badger has any: six jobs, 130 credits, refused (a ringed tail on the text model, the
photo models legless or lifting a foot). The acceptance rule's `due` for it is one refine with a photo as the texture
reference, 10 credits.

**Before credits** (each a rule, none per species):

- *The descriptions were wrong in ways the texture prompt and the colour check would both have followed.* Read from
  Wikipedia and Animal Diversity Web, the Canada goose's neck was white, the coot's and the spotted sandpiper's heads
  the colours of their bills, the Swainson's hawk's wings red (from "the red-tailed hawk"), the red-winged blackbird's
  male spotted brown, yellow and beige (its account's juvenile and winter plumages), the mountain bluebird's and the
  brown-headed cowbird's males the females' greys and browns. Fixed in `pipeline/appearance.py` (`tests/test_appearance.py`
  `LamarBirds`): a bill and a rump are read as places of their own and stored as a marking of the head and the back; a
  colour before two body words is both's; a colour lies where it is said to lie after it ("... on their belly and
  rump"); a colour hyphened into another animal's name is not a colour; the sex a text is on holds until it names the
  other; a part of a sentence about the female or the young goes with all its "with ..."; a plumage of one season or
  year is not the adult's; plural body words and "upper parts"; a named form ("Cross foxes") is not the animal.
  Read again by the new rules from the cached sources, 38 of the library's 59 stored descriptions would change (the
  pronghorn gains its white flanks and rump, the sandhill crane loses a red body); only this lane's 20 were rewritten.
- *A bird named with `--codes` would have been built as a four-legged animal*, after its preview and refine were paid:
  a named slot now carries its build as `choose()` gives it, and a slot no generic build takes is left out and said.
- *A bird's or reptile's preview went to its refine unbuilt.* It is now built untextured first (the gate snakes had):
  a preview the build cannot use costs its 20, not 30. Of the library's 22 standing or soaring bird meshes on disk
  the bird build refuses 8 (all made before the pipeline's pose prompt: four of them an acorn woodpecker clinging to a trunk).
- `--preview-model meshy-6-lite` makes a run's previews with Meshy's lite model (5 credits, not 20). The bird build
  takes the lite meshes on disk as often as the others (7 of 10 against 7 of 12); a lite preview's refine has not
  been bought yet.
- The photo rule searched for a subspecies' name ("Urocyon cinereoargenteus townsendi") and found nothing: genus and
  species only, as the appearance rule.
- The likeness gate judges four-legged animals only. For the 18 birds the gates are the build and the colour check.
- *Kin photos for the two mammals.* The red fox (19 photos the gate can read) and the badger (7) were in the store
  with the coyote, the wolf and the jackal; the gray fox (15 of 60 candidates) and the raccoon (10 of 72) were
  fetched. With the raccoon there, the gate reads the badger's text model as a raccoon (0.66 against its own
  species' 0.64), which is what the judge's eye said of its tail and mask on 2026-11-06 and what the gate had
  passed (its nearest rival then was the red fox, 0.50). No badger photo stands whole, side-on and square enough
  for image-to-3D (0 of 60), so its next rung is a texture from a photo or a new text preview.

**Ranked** by how much a player sees the wrong body: the square root of the tile's GBIF records, times the body's
length (the cube root of its mass), times how unlike the stand-in is (1 near, 2 plain to see, 3 another kind of
animal: my call). Credits: a text preview and refine are 30; "expected" adds a refused preview in six, a re-refine in
four (birds), the pose gate's one refusal in four and a likeness refine (the fox).

| rank | species | records | drawn today as | route | credits (expected) |
|---|---|---|---|---|---|
| 1 | Canada goose | 897 | a merganser x1.23 | text preview + refine, water | 30 (36) |
| 2 | black-billed magpie | 876 | a raven x0.53 | none: the raven's two models | - |
| 3 | American badger | 60 | a gray fox x1.21 | the due refine from a photo (10), then a new text preview if it is still refused | 10 (40) |
| 4 | American coot | 285 | a merganser x0.75 | text, water | 30 (36) |
| 5 | Barrow's goldeneye | 293 | a merganser x0.85 | text, water | 30 (36) |
| 6 | Brewer's blackbird | 562 | a quail x0.7 | text, ground (lite: 15) | 30 (36) |
| 7 | prairie falcon | 149 | a red-tail x0.86 | text, soar | 30 (36) |
| 8 | spotted sandpiper | 403 | a heron x0.26 | text, wade (lite: 15) | 30 (36) |
| 9 | American beaver | 6 | a ground squirrel x3.31 | none: no generic rodent build | - |
| 10 | cliff swallow | 505 | a Steller's jay x0.56 | text, perch (lite: 15) | 30 (36) |
| 11 | hen harrier | 163 | a red-tail x0.71 | text, soar | 30 (36) |
| 12 | brown-headed cowbird | 317 | a quail x0.61 | text, ground (lite: 15) | 30 (36) |
| 13 | western meadowlark | 371 | a quail x0.82 | text, ground (lite: 15) | 30 (36) |
| 14 | American kestrel | 320 | a red-tail x0.47 | text, soar | 30 (36) |
| 15 | northern flicker | 280 | a hairy woodpecker x1.23 | text, perch (lite: 15) | 30 (36) |
| 16 | red fox | 21 | a gray fox x1.11 | text; pose, shape and likeness gates | 30 (42) |
| 17 | American dipper | 408 | a Steller's jay x0.78 | text, perch (lite: 15) | 30 (36) |
| 18 | red-winged blackbird | 338 | a Steller's jay x0.75 | text, perch (lite: 15) | 30 (36) |
| 19 | mountain bluebird | 395 | a Steller's jay x0.63 | text, perch (lite: 15) | 30 (36) |
| 20 | Uinta ground squirrel | 196 | a California ground squirrel | none: no generic rodent build | - |
| 21 | vesper sparrow | 369 | a Steller's jay x0.6 | text, perch (lite: 15) | 30 (36) |
| 22 | Swainson's hawk | 94 | a red-tail x0.95 | text, soar | 30 (36) |
| 23 | Clark's nutcracker | 286 | a Steller's jay | text, perch (lite: 15) | 30 (36) |
| 24 | yellow-bellied marmot | 5 | a ground squirrel x1.77 | none: no generic rodent build | - |
| 25 | muskrat | 4 | a deer mouse x3.76 | none | - |
| 26 | least chipmunk | 4 | a vole x1.5 | none | - |
| 27 | Columbia spotted frog | 6 | a salamander x1.88 | none: no amphibian build | - |
| 28 | mountain cottontail | 3 | a brush rabbit | none: no generic rabbit build | - |
| 29 | barred tiger salamander | 4 | a salamander x1.88 | none today (a sprawler by a small rule) | - |
| 30 | montane vole | 8 | a deer mouse x1.22 | none | - |
| 31 | western jumping mouse | 7 | a deer mouse x1.13 | none | - |
| 32 | meadow vole | 4 | a deer mouse x1.22 | none | - |

The 20 the pipeline can build: 580 credits if nothing is refused, about 730 expected; with the lite model's previews
for the eleven standing birds under 0.2 kg, 415 and about 555.

### The run (2026-11-27, phase 2): 19 of the 32 have a model of their own, for 710 credits

Aaron approved the spend the same day ("Looks like I have a balance of 4500 credits - go crazy"; the orchestrating
session set the lane's cap at 1,500). The 20 species the pipeline can build were run in rank order, the latest model's
previews throughout, the gates as they stand. The balance went from 4,500 to 3,790: 49 jobs, 710 credits. The tile's
`client/fauna.json` now carries 30 slots with a model (11 before); 13 keep a stand-in. Sheets:
`scratch/lamar-models/lineup_19_models_three_quarter.jpg`, `lineup_19_models_side.jpg` (the lineup page,
`client/lineup_animals.html?tile=utm12n_557_4964`, which now draws a tile's own models) and
`world_19_models_on_the_lamar_tile.jpg` (each one summoned on the tile and pictured from beside it).

| species | jobs | credits | result |
|---|---|---|---|
| Canada goose | preview, refine | 30 | served |
| American badger | preview, refine, refine from a photo | 40 (170 with the 130 of 2026-11-06) | served; likeness 0.72 against the raccoon's 0.63 |
| American coot | preview, refine, refine again | 40 | served; the second texture for its white bill |
| Barrow's goldeneye | preview, refine, refine again | 40 | served; its bill still pale where the bird's is black |
| Brewer's blackbird | preview, refine | 30 | served |
| prairie falcon | preview, refine | 30 | served |
| spotted sandpiper | preview, refine | 30 | served |
| cliff swallow | preview, refine | 30 | served |
| hen harrier | preview (refused by the build: no wing root), preview, refine | 50 | served |
| brown-headed cowbird | preview, refine | 30 | served; its back browner than the bird's |
| western meadowlark | preview, refine, refine from a photo | 40 | served; the first texture had no yellow breast |
| American kestrel | preview, refine | 30 | served |
| northern flicker | preview, refine, refine from a photo | 40 | **not served** (withheld by a recorded override): see below |
| red fox | preview (refused by the pose gate: a stride), preview, refine | 50 | served; likeness passes |
| American dipper | preview, refine, refine again | 40 | served on its first texture (the judge kept it) |
| red-winged blackbird | preview, refine, refine again | 40 | served |
| mountain bluebird | preview, refine | 30 | served |
| vesper sparrow | preview, refine | 30 | served |
| Swainson's hawk | preview, refine | 30 | served |
| Clark's nutcracker | preview, refine | 30 | served |

Two previews of 22 were refused, both before their refine was paid (40 credits, not 60). No species needed a third
mesh.

**What the run showed wrong, each fixed as a rule or recorded as a choice:**

- *A bill's colours, said together.* The coot's "white bill" with "a reddish-brown spot" and "a red swelling" read
  "white, reddish-brown, red bill" and was textured pink; the goldeneye's "white patch ... at the base of the bill"
  gave it a white bill. A bill and a rump are now said by the colour named of them first ("head with a white bill"),
  and a marking beside the bill is the face's. Both birds were textured again (10 each).
- *The build, read and asked for.* The badger's sources say "stocky and low-slung bodies with short, powerful legs";
  none of it reached the mesh prompt, and the 2026-11-06 model stood tall under a European badger's face. The words
  for a build (stocky, low-slung, short legs, slender ...) are read with the tail and the horns and lead the mesh
  prompt ("Build stocky, low-slung, with short legs."). The new preview is low and flat. Its face was still the
  European badger's broad white band, so the rule's own next rung was run: a refine with the species' most typical
  photo as the texture reference (Chris Light's, CC BY-SA 4.0, Wikimedia Commons), which the rule kept (own species
  0.62 to 0.72, the raccoon 0.60 to 0.63). It came out silver-grey, greyer than most badgers.
- *A wing bar is a line.* The red-winged blackbird's "yellow wing bar", the edge of its red shoulder, was asked for
  as barring over 1.5 % of the wings, and its model, black with the red shoulder, was refused for it. "Wing bar",
  "wing-bar" and "wingbar" are one narrow line (the pattern `lines`, which the check does not ask for by area);
  barred wings are still bars. Judged again, the model is served.
- *A re-refine that passes is kept, better or not.* The dipper's second texture (from the corrected description)
  passed the check with a rufous head and breast. `--keep CODE --job DIR --why "..."` records the judge keeping an
  earlier paid job: the model is built again from it, the job goes last on the record, the reason is kept (`kept`).
- *The check does not ask a region for its own colours.* The meadowlark's first texture had a white belly, and the
  check passed it: white is its flanks' colour, and a region may wear its neighbours'. A floor on a region's own
  colours was measured on the library's 87 described regions and not adopted: it would refuse four served models for
  what their descriptions get wrong (a crocodile's "yellowish-green" flanks, an ostrich's "red" legs, the pelican's
  "vivid orange" underparts). The meadowlark was textured from a photo instead (Yves Bas's, CC BY 4.0, iNaturalist),
  by eye; the photo rule had to be asked for a bird's photos by hand, since the likeness gate that would ask is the
  four-legged animals'.
- *A woodpecker has no build.* The flicker was built as a perching bird (`"woodpecker": "perch"`), standing on
  straight legs as the build needs. Its kin's machine clings to trunks: the body is pitched nose up about its feet,
  and the standing mesh's legs stick out from the bark (`scratch/lamar-models/world_flicker_on_a_trunk.jpg`). The
  hairy woodpecker stand-in clings rightly, so the flicker stays on it: `--withhold CODE --why "..."` records an
  override that does not serve a model for a reason that is not its look (the rule's own verdict on the model stays
  accepted, so the fit of the rule to the recorded verdicts is not taught that this flicker looks wrong), and
  `BIRD_BUILD` no longer sends a woodpecker to the perching build. Its model and jobs (40 credits) stay for a
  clinging build.
- *A new model dropped its predecessor's verdict.* Registering the badger's new model lost the judge's 2026-11-06
  rejection of its first text model, one of the verdicts the rule is fitted on. A judge's verdict on a model being
  replaced now stays on the record as a judged job. Against the 62 recorded verdicts the rule still refuses no
  accepted model and 10 of the 12 rejected; left out of the fit in turn, two accepted models are refused, the garter
  snake as before and the new badger, whose nearest judged neighbour is its own rejected first model. The badger is
  the lane's least certain acceptance.
- The stills step's headless Chrome no longer looks for devices on the local network.

**By eye, what is weak in what is served:** every standing bird stands on long straight legs with a gap between them
(the pose the build needs to find two legs), which reads tall on a swallow or a nutcracker; the goldeneye's bill; the
cowbird's brown back; the badger's grey; the dipper's yellow bill and legs (its one source says so; the bird's are
dark and pale pink). Perching birds sit in the crown's envelope, not on a branch, as the Steller's jay's machine
always has.

**The 13 that keep a stand-in, and why:**

| species | why |
|---|---|
| black-billed magpie | its kin, the raven, is two models swapped at take-off; the client gives such a slot no model of its own |
| Uinta ground squirrel, yellow-bellied marmot, American beaver, muskrat, least chipmunk, montane vole, meadow vole, western jumping mouse | no generic build for the rodent part rig |
| mountain cottontail | no generic build for the rabbit's skinned rig |
| Columbia spotted frog, barred tiger salamander | no amphibian build |
| northern flicker | built and withheld: no clinging build (above) |

*A rodent on the leg engine, tried and not adopted* (free: the California ground squirrel's mesh built as a
four-legged Uinta ground squirrel and put on its slot in the world, `scratch/lamar-models/test_rodent_on_the_leg_engine.jpg`):
it draws and runs, but its colony's sentinel pose, which stands a rodent-rig body upright, lays a skinned quadruped
flat on the ground with its legs stretched behind. A rodent needs a generic build for the rodent rig, not the
four-legged one.

**Not checked:** any of this on a phone or in two browsers; the new models in motion beyond a still each (the
raptors soaring and the water birds swimming were seen moving in the pane, not filmed); the birds' flight cards;
the species chips with the new stills in the game's near bar (the stills were rendered and indexed, not looked at
there); five older Lamar models' stills (bison, wolf, bighorn, moose, mountain goat), which the stills step says are
older than their models and which this lane left alone.

**Credits owed and not yet shown:** the badger's and the meadowlark's textures were made from CC BY-SA and CC BY
photographs. Their attribution is in `library/animals/models.json` and each job's `reference.json`, as for the
earlier photo-made models (the pronghorn's mesh, the terciopelo's pattern), and the game's credits
panel, which is built from a tile's manifest, shows none of them.

### The missing routes, 1: a corvid on the raven's pair of models (the black-billed magpie, 2026-11-27)

Aaron, asked whether the lane should build the routes the twelve lacked: "Yes, build the routes". The magpie first, the
second most-recorded wrong body on the tile (876 records, drawn as a raven at half size).

- **Why it had none.** The raven is drawn by two models, a standing mesh and a procedural flier swapped at touchdown
  and take-off (`DRAWN[RV].hybrid`), and `installFauna` gave a slot on such a kin no model of its own.
- **The rule now** (`client/src/animals.js installFauna`, `extra`, `carryPoint`): a slot on a two-model kin takes its
  own model when that model is a bird's. A pipeline bird stands with its wings folded and flies on its own flight
  cards, so it is one model for the ground and the air: drawn as any other drawn bird's, no swap and no lift. The
  raven's machine poses it; its second pose vector carries a bird template's values (a barely bowed glide, the tail a
  little spread in the air) in place of the ground raven's (wing flick, head yaw, hop). In the pipeline the corvids on
  the raven's machine (`walking corvid`, `corvid`) take the perching build.
- **A standing bird's legs in flight** (`animalModels.js`, `rig_legTuck`, set by `loadFaunaModel` for a tile's own
  standing birds): the build needs the legs straight down and apart to find them, and in the air they hung there, on
  every pipeline bird that stands. They now trail back under the tail as the wings open (pose to 0) and stop
  swinging with the beat. Seen in the lineup's flap and glide on the magpie, nutcracker, bluebird, meadowlark, goose
  and sandpiper (standing and walking unchanged), and on the magpie soaring over the tile.
- **The run.** One preview, one refine: 30 credits, the build's gate and the colour check passed, served. In the
  lineup and on the tile it is a magpie: black head and breast, white belly and shoulders, blue-green wings, the long
  tail (`scratch/lamar-models/lineup_magpie_and_tiger_salamander.jpg`, `world_magpie_and_tiger_salamander.jpg`).
- **What stands in for a gate that does not judge this body.** No likeness gate judges a bird. What judged the magpie:
  the build on the untextured preview (two legs, a neck, a tail found), the colour check against the description, and
  the eye, in the lineup and on the tile, on the ground and in the air.
- **Weak.** Its flight cards are the folded wing's black, where a magpie's open wing shows white primaries. The raven's
  machine soars it at 50 to 150 m as it soars ravens, higher than magpies fly. Not seen: a magpie carrying food, a
  player in a magpie's body, the swap of the raven itself after the change (the raven's own path is not touched: the
  rule adds a case and takes none away, and the tile's ravens drew as before in the same session).

### The missing routes, 2: a sprawling amphibian on the reptile build (the barred tiger salamander, 2026-11-27)

- **The rule** (`pipeline/fauna_models.py reptile_build`, `SPRAWLING_AMPHIBIANS`): an amphibian slot whose order is
  Caudata (the salamanders and newts: a tail, four legs splayed from the flanks) takes the reptile build's sprawler,
  the pose the build asks a lizard for, and the reptile part rig, which its kin the red-backed salamander is drawn on
  already. The client needed nothing: a `reptile` model on any slot draws on the sprawler template, and the
  salamanders' machine (out in cool damp air, never basking, a slow walk) poses it. A frog is not routed: no tail,
  the hind legs folded under it, and the sprawler's build would find neither.
- **Its size.** An amphibian's trait card carries its class's default mass, 20 g, and the builds size by mass; a tiger
  salamander is six times that. The mass a description gives ("weigh an average of 126 g") is now read with the tail
  and the build (`appearance.py` features `mass_kg`), and a build takes it where the card's mass is only a class
  default (`fauna_models.described_mass`). It came out 25.5 cm long (its sources: 20 cm on average, to 36).
- **Its description.** "As larvae they are ... dark yellow-green with light brown spots and black lateral stripes" was
  read as the adult: larvae, tadpoles and efts are the young.
- **The run.** Two previews (the first stood on two feet a side, the build found feet in two quadrants and refused it
  before its refine) and one refine: 50 credits, served. Dark with bold yellow bars
  (`scratch/lamar-models/lineup_magpie_and_tiger_salamander.jpg`, `world_magpie_and_tiger_salamander.jpg`).
- **What stands in for a gate that does not judge this body.** As for a lizard: the build on the untextured preview
  (four feet in four quadrants, a tail, a neck) and the colour check against the description; no likeness gate, and
  the eye in the lineup and on the tile.
- **Seen on the tile** with the date set to 15 June: under today's date (late November, the air below freezing) the
  salamanders' rule keeps it under the ground and it is not drawn, which is right.
- **Weak.** It is placed by its kin's habitats (the forest floor by a conifer's foot), and a tiger salamander is an
  animal of ponds and open ground. None stood on the tile by its own count; the one seen was summoned.

### The squirrel-sized rodents and the cottontail on the four-legged build: tried, and stopped

Asked to finish the free test before routing them (a ground squirrel built as a quadruped, drawn by its colony's
machine). Done again at close range with the frames running: the California ground squirrel's mesh built by
`tools/build_quadruped.py` as a Uinta ground squirrel (it builds: withers 9 cm, head and body 31 cm, no tail found),
put on the slot, a colony summoned on the tile (`scratch/lamar-models/test_rodent_on_the_leg_engine_close.jpg`).

- **The sentinel does not sit up.** The colony's machine raises pose to stand a rodent-rig body bolt upright on its
  haunches. On a skinned quadruped pose is the bedded pose: the sentinel lies flat on its belly with its legs out.
- **Feeding and running** it is carried on very short legs that the engine's stride splays out to the sides; in
  the stills the body lies along the ground at every state.
- **The dive down a burrow** was not watched (the test stopped at the sit-up); the scale is right.
- **So the group is not routed.** Ground squirrel, marmot, beaver, muskrat, chipmunk and cottontail keep their
  stand-ins. What they need is a generic build for the rodent part rig (the kin's own template: chest, sit-up,
  tail tip), as `tools/build_bird.py` is for the bird templates; the cottontail the same for the rabbit's rig.

### The rodent build: a generic build for the rodent part rig (2026-11-27)

Aaron approved the build the test above asked for. `tools/build_rodent.py` is the fifth generic build, beside the
quadruped's, the bird's, the reptile's and the snake's: a species whose trait card's body plan is `rodent` or
`lagomorph` goes from a generated mesh to a model the client draws on the rodent part rig (body, CHEST about the
lumbar, the head and the fore pair its children, the hind pair, TAIL and TAIL_TIP where a tail is traced), with no
skin and no clips. The client gives it its kin's own rodent template (`animalModels.js faunaTemplate`: the ground
squirrel's, the vole's, the deer mouse's, the rabbit's), so the kin's machine drives it as it drives the hand-built
animal: the colony's sentinel bolt upright, the bound, the dive down a burrow, the runways, the rabbit's sit and
bolt. Nothing in the build is per species: every cut is a proportion of the mesh's own length, depth and width
(the leg line 0.18 up the trunk's depth, the lumbar a fifth of the way from the hips to the shoulders, the neck 0.6
of the way from the nose to the shoulders), the size is the card's mass at a fur envelope's density (420 kg/m3,
fitted on the hand builds' meshes and their field-guide lengths), the colour is the texture's palette.

**The route** (`pipeline/fauna_models.py rodent_route`): a mammal of those body plans whose slot's machine is the
animal's own life: its archetype one of the rodent machines' own (`ground colony`, `small rodent`, `hopper`), and
the animal no more than 2.5 times its kin's length. That leaves out two of Lamar's:

- **American beaver** (archetype `large rodent`, fauna_slots' fallback "a large rodent on a ground squirrel's
  body", 3.3 ground squirrels long) and **muskrat** (3.8 deer mice long): the rig could carry the body and a flat
  or long tail, but what makes them themselves is the water, and no rodent machine swims, dives or keeps a lodge.
  A model of their own would be a beaver posted as a sentinel on dry ground. They stay stand-ins, nothing spent;
  what they need is a water machine, not a mesh.

**The preview check** (`rodent_gate`) stands in for the pose gate and the shape gate, which judge a four-legged
animal's skeleton and its horns and tail on the quadruped rig. It measures two things on the untextured preview,
before the refine is paid:

- *the pose*, by the build itself run to a scratch file. It refuses: no feet on the floor in four quadrants; the
  fore feet not ahead of the hind; a pair of feet more than 12% of the length apart along the body (a stride); the
  belly on the floor between the feet; the back sloping more than 40 degrees from the hips to the shoulders
  (sitting up or rearing: the sentinel's pose, which the rig makes itself); a fore body that cannot be set level;
  no leg at the leg line on a side; a head under 1% or over 35% of the mesh, legs under 0.5% or over 30%.
- *the shape*: the tail the build traced against the head and body, refused when it is more than 1.6 times the
  described ratio and 0.05 over it, or over a quarter where the description only says short (the four-legged
  animals' rule). A head and body described as long as the whole animal is the total read twice, and is taken as
  the total less the tail.

It does not judge the likeness (no photographs are compared; the acceptance rule's likeness stage is the
quadrupeds'), the ears, or a tail the build could not trace (a bushy tail thicker than 0.45 of the trunk stays with
the body: it is drawn, not measured and not flicked).

**Proved free first**, on the five rodent meshes on disk (the Olympic marmot's is no longer there):

| mesh | the build | against the hand-built |
|---|---|---|
| California ground squirrel, 3 jobs | 2 build, the half-sitting one refused (back 52 degrees) | 0.418 m long at 0.6 kg, the hand-built 0.43; sitting up, 68 edges stretched over 2 cm (worst 4.7 cm), the hand-built 126 (8.7 cm); no tail traced (bushy) |
| California vole | builds | 0.175 m, the hand-built 0.169; tail traced |
| western gray squirrel | builds | no tail traced (an S over the back) |

In the lineup the built ground squirrel sits bolt upright and bounds as the hand-built one beside it, and the vole
on the vole's template; put on the Uinta ground squirrel's slot on the tile, the colony posted it as a sentinel at a
burrow's mouth and ran it to a burrow on an alarm (captures in the lane's shared notes:
`rodent_build_free_proof_*`, `rodent_build_free_world_test_*`). Two faults found and fixed on the way: a paw
reached forward under the chin was tagged head (the legs are now what joins each foot below the leg line), and
the tiers took their parts from vertex groups a collapse had averaged, which tore the neck when the chest rose
(each tier's vertex now takes the nearest full-mesh vertex's part).

**What the paid previews taught** (all four rules, none a species' constant):

- *A pose named is a pose given.* Asked to stand "not sitting up, not crouching", the Uinta ground squirrel's
  three previews came mid-stride, sitting on its haunches and half reared. The prompt now only says what is
  wanted, as a field guide's plate draws a rodent: on all fours in profile, the back one level line.
- *A ground squirrel stands with its fore body raised.* Its next three came on all fours with the hindquarters
  low and the back rising 23 to 27 degrees to the shoulders: its own stance. The build now sets such a mesh
  level (12 to 40 degrees) with the rig's own parts run backwards: the fore body turned down about the lumbar,
  the head turned back to the pitch it was modelled with, the fore legs carried down upright and shortened to the
  floor. One of the two reads right levelled and is the model; the other's fore legs became a slab and it was
  rejected by eye.
- *Feet close together are still feet.* The feet finder cut a strip from the midline to keep a tail on the floor
  out, and lost the least chipmunk's feet under it. Left and right are now split by a 1.2% gap, and a tail lying
  on the floor is told by nothing of the body standing over it.
- *A coat described with no markings is asked for plain.* The Uinta ground squirrel's texture came twice with a
  golden-mantled ground squirrel's white side stripe, and the colour check, which reads colours by region,
  passed both. The texture prompt now says "plain and even" where no marking is described; it did not stop the
  stripe, and the species' reference photo as the texture reference did (plain, pale grey).
- *The lite preview model is enough for a rodent.* At 1,300 to 2,400 triangles the latest model's finer surface
  is decimated away; all four models are from 5-credit previews.

**The run**: four of Lamar's rodents and its rabbit have a model of their own, for 165 credits.

| species | jobs | credits | verdict |
|---|---|---|---|
| Uinta ground squirrel | 3 latest previews (01a22029, 01a2202a, 01a2202b): a stride, sitting, a tail 0.54 of the head and body; 3 lite previews (01a2202d slab fore legs when levelled, 01a2202e-20da reared 41 degrees, 01a2202e-d47f levelled 23 degrees: the mesh); 2 text refines (01a22035, 01a22036: striped); the photo refine 01a22039 | 105 | served: plain pale grey, paler than the animal |
| yellow-bellied marmot | lite preview 01a2203a, refine 01a2203b | 15 | served; its tail is thin and 0.49 of the head and body (a marmot's is a short brush: inside the gate's tolerance, wrong to the eye) |
| least chipmunk | 3 lite previews (01a2203c-54e1 passes, unused; 01a2203c-c87d a tail for feet, refused; 01a2203d levelled 15 degrees: the mesh), refine 01a22043 | 25 | served: striped; plump for a chipmunk |
| mountain cottontail | 2 lite previews (01a2203d-c08a legs 44% of the mesh, refused; 01a2203e: the mesh), refine 01a2203f | 20 | served; it stands where a rabbit crouches, and its alert sit rears the fore body with the paws lifted |
| American beaver, muskrat | none | 0 | stand-ins: the route's reason above |

The Uinta ground squirrel's texture is made from a photograph: lwolfartist, CC BY 2.0, via Wikimedia Commons
(recorded in the registry and beside the job); like the badger's and the meadowlark's, it is not yet shown in the
game's credits panel.

On the tile (captures in the shared notes: `world_uinta_ground_squirrel_sentinel_and_run_to_burrow.jpg`,
`world_marmot_sentinel_and_burrow.jpg`, `world_cottontail_and_chipmunk.jpg`, `lineup_four_rodents_idle_situp_run.jpg`):
the Uinta ground squirrels' colony feeds, hops, posts a sentinel bolt upright at a burrow's mouth and runs for
the burrows on an alarm; the marmot stands sentinel on its mound and goes down its burrow. The tile now draws 36
of its 43 slots on a model of their own; the seven stand-ins are the flicker (withheld), the beaver, the muskrat,
the two voles, the jumping mouse and the spotted frog.

*Not checked*: the cottontail's sit and bolt and the chipmunk's runways in the world (one still each, standing);
the far tiers; a real session's frame rate with the four; Aaron's eye. Sizes are by the card's mass at the
envelope density, and three are off their described lengths: the least chipmunk's card gives 135 g where its
description gives 42 to 53 g (built 24 cm with its tail, described 18.5 to 22); the Uinta ground squirrel's card
mass is its family's (head and body built 30 cm, described nearer 23); the cottontail comes 24 cm in the head and
body where 31 to 39 is described (the density was fitted on squirrels and a vole; the hand-built brush rabbit
beside it is the same size).
## The king cobra and the hooded snakes (2026-11-27)

The Brunei tile's king cobra (`ophiophagus_hannah`; Borneo's is the Sunda king cobra, *O. bungarus* in Das et al. 2024)
is the third snake with a model and the second built procedurally (`tools/build_snake_proc.py`, no credits).

- **Size from measurements, where the card has them.** The build's length was the amniote database's snout-vent length
  or the family's slenderness. The elapids' 32 girths made an 8 kg king cobra 2.6 m long with a 14 cm head. A trait
  card may now carry a measured total length and head length with their source (`size.length_m`, `length_source`,
  `head_length_m`; here from the range-listed entry: live Sunda adults 3.1 to 3.5 m, the head about 2.2 % of the
  snout-vent length in Das et al.'s series), and the build uses them: 3.3 m, 6.5 cm thick (Das et al.'s largest
  midbody diameter is 6.45 cm), a 6 cm head.
- **Pattern** from the reference photo rule's pick, Huey's CC BY 4.0 photograph (iNaturalist observation 348478386):
  an unbanded brown adult, as large Sunda animals are. Two rule changes got there. A subject with no colour scores low
  when the description names a hue (the first pick was a swimming snake's white wake). A dim photo's mask is cut at
  its own valley. No openly licensed photograph within 300 km of the tile exists (one Sabah observation, the animal
  small in the frame), so the photo is not a Bornean animal.
- **Belly**: the description gives no underparts colour, so the neck's is used ("light yellow"): the throat is the front
  of the belly. It is the same yellow the whole way down; a real one darkens toward the tail.
- **The hood** comes from the tree by the snake's genus (`pipeline/locomotion.py hood_of`) and is written into the
  file as `extras.rig.hood`; the client's snake template draws it (docs/movement.md "The hood"). A hooded snake's
  rings are set 2.5 times as close along the part that rears, since that part bends through a right angle and its
  sections are stretched wide. `tools/build_snake.py` (the Meshy route) writes the same block.
- **Check** 0.76, pattern contrast 12.7, served by the rule. Tests: `tests/test_hood.py`.
- **Open**: the back of the hood has no chevron or nape marking of its own (the pattern is the photo's body); the head
  is the elapid template's shape; juveniles (banded) are not drawn; no hiss.

