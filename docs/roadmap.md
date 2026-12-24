# Roadmap

Kept current at each commit. Done is a record; Next is in order; Then is agreed but not
sequenced; Parked is in the brief but deliberately not started.

## Done

- Tile package spec 0.2.0 (`docs/tile-spec.md`).
- Pipeline: terrain, imagery, footprint mask, hydrology, vegetation with backfill,
  seasonal resource rasters, species occurrences, client rasters, Unreal export.
- Two tiles built: `utm10n_690_4280` (Placerville) and `utm10n_680_4280` (home).
- Admin viewer: 2D/3D, three textures, habitat and resource layers, perception filter,
  season calendar, verify/flag edits exported as JSON, density grid, pipeline status.
- Client: fly the tile as a raven; 10 m terrain, season-recolored texture, latitude
  sun, procedural forest of six species, ~30k instances at 65 fps; X/Z altitude keys;
  mini-map of present-day imagery, roads, streams and the raven's trail (M toggles,
  click to fly there); lat/long location box with a dev server build API; decayed
  roads (worn pavement, no trees on it) and a G-key ghost overlay with names;
  third-person chase camera on a CC0 rigged raven with flap and glide clips (V
  toggles first person).

- First game, 2026-10-24: the acorn stash (`docs/game-acorn-stash.md`): glowing acorns
  on oaks, proximity pickup (carry three), stash holes revealed on first pickup with
  current / capacity labels, a screen-constant acorn marker over full stashes, state
  saved per world (tile plus season) in the browser. Flight gained hover (H and a
  button), S slows to a stop then reverses, and slower pitch and bank settling.

- Species library, 2026-10-24: parametric trees from per-species parameter files
  (`library/species/`, Weber-Penn style generator, Hallé architectural model per
  species, two levels of detail, far foliage as leaf cards), six foothill species as
  agent drafts awaiting local sign-off, and a lineup review page (`client/lineup.html`).
  Start view went from ~38 to ~50-60 fps. Weak: chaparral reads far too sparse (shrub
  counts were tuned for blobs), ponderosa limbs too straight, leaf cards alias under
  5 m, no wind in canopies yet (the crowns sway since 2026-10-29).
- Species library, 2026-10-26: twenty-six species. The seventeen foothill species Aaron
  sees around him (valley, canyon live and black oak, buckeye, madrone, bay, walnut,
  maple, ash, incense cedar, Douglas-fir, toyon, redbud, poison oak, coyote brush,
  elderberry, coffeeberry) are placed on all three tiles from species-mix rows that
  follow the ground within each community (floor, mid-slope, steep; north-facing;
  elevation band), and the six new shrubs are impostors like chamise and manzanita.
  Weak: the start view costs 1.4 ms more CPU in draw calls (rare species' age classes
  do not share meshes), buckeye's May candles and elderberry's flower plates are faint,
  crown bases sit high on four shrubs, and woodland shrubs are impostors only (not
  clickable).
- Lidar, 2026-10-26: the home tile has a 1 m ground, a canopy height model and a list of
  395k real tree crowns from USGS 3DEP (pipeline `lidar` step, 26 min for 2.1 billion
  points). The client draws a 2 m mesh of the lidar ground within 110 m of the player and
  the 10 m grid beyond (no cracks, 26k triangles, fps within 3%); the raven, the animals,
  rocks and grass stand on the drawn ground; the Hwy 50 cut reads as geometry. A half-pixel
  registration error in the height sampler is fixed (the terrain moved 2.5 m to line up
  with the textures). The 10 m mesh beyond the square passes through the 1 m ground at its
  vertices, and grass, shrubs, rocks and still animals follow the drawn surface (re-seated
  when the square moves); trees are draped onto the drawn surface in the vertex shader
  (their matrices, which the raven perches on and the squirrel climbs, stay put), and a rare
  species' old crowns get its old tree up close. Weak: crests rise by what the 10 m mesh
  cuts under them (typically 0.4 m) when the square arrives; an old rare tree's trunk
  switches branching at the 180 m hand-over; crowns taller than 1.7x their tree are drawn
  shorter than measured.
- The understory, 2026-10-29: thirty more species in the library (56), every one with the animals that eat it and
  shelter in it and where it belongs: nine shrubs (buckbrush, deerbrush, common manzanita, mountain mahogany,
  monkeyflower, wild rose, snowberry, gooseberry, currant) grown and drawn as the six of 10-26, the shrub impostor
  field taking any shrub of the library; seven grasses drawn by grass.js as species (palette, height, heads per
  record, from each cell's ground mix); fourteen herbs in a new layer (forbs.js: side and top pictures baked from the
  record per month, crossed quads within 45 m). The species mix carries a ground layer per community from the
  records' habitat blocks; games.json carries who eats which plant; the needs widget names the plant under the body;
  the field guide names a herb or the grass under the cursor and says who eats it. Weak: the herbs are flat pictures
  (no shadow, a visible X from above), the chaparral impostors' near leaf pictures repeat on big crowns as before,
  the 3D shrubs of the woodland understory are still few (the impostors carry it), the grass species change only the
  blades' colour and size (one clump shape per type), and the nine shrubs are unmeasured on the lineup.
- Trees on the lidar crowns, 2026-10-26: one tree per real crown on the home tile, species by the cell's mix and the crown's height, the biggest real trees old-growth with landmark ids; start view 295 draw calls (412 before). Weak: shrub-only for the first moments after load, rare species' old crowns are scaled mature trees.
- Ground colour by date, 2026-10-26: the base is the NAIP photo with the tree crowns replaced by ground, recoloured per 20 m by the Sentinel-2 monthly median for the day over July (class-aware 100 m blur of open ground, slope shading regressed out, per-class flat-ground brightness), forest litter under closed canopy, grass blades and the rewilded palette from the same means; fps unchanged. Weak: oak-woodland and chaparral open ground greens less than grassland (measured, reads grey-olive in April), litter is one fixed colour, the first build costs 0.6 s at load.

- Yosemite, 2026-10-28: `utm11n_270_4180` (Half Dome, Yosemite Falls, the village meadows) built end to end with the DEM-only lidar fallback (no public point cloud); Half Dome recognisable from the meadow. Weak: no fall drawn, flat grey granite, foothill species on a Sierra tile, start point on Tioga Road.
- Night 2026-10-27/28 (standing authorization, up to $100 of credits; docs/report-2026-10-26-morning.md rows from fbc2c07): the herd silhouettes masked by the herd's own bodies (stencil); the Yosemite tile finished; the world hunts without the player (AI hunters as threats, watchers calling at them, lions stalking herds, canids pouncing, hawks stooping); alarm calls heard; kills and carrion with ravens, vultures and coyotes coming (a death in the world: Aaron's call to keep); the player's catch as lion, coyote, fox, hawk or raven; waterfalls on steep channels (Yosemite Falls); cliffs read as rock at any distance; bark plates at their size on old trees; the skinned, clip-animated deer merged; species present per tile from GBIF records (pipeline). Weak: ~~no kill sound or feeding pose~~ (the kill's cry is in sound.js; the lion's feeding crouch landed 2026-10-30, the catch branch); the fliers have no hunger; the falls are a few metres wide where May's plume is twenty; the Sierra species (bear, mule deer, mountain quail) have no models yet.
- Overnight 2026-10-24/25 (Aaron asleep, standing authorization): present-day peek (P)
  with place names; pipeline present-day texture, LANDFIRE species mix per cell, acorn
  woodpecker and scrub-jay; local-knowledge edits saved to the manifest from the viewer
  (verify/flag, mask polygons, species notes) with a contributing guide and a fix for
  builds dropping edits; a synthesised soundscape (wind, wingbeats, raven call,
  habitat birds, stream, crickets); grass and chaparral for the third-person camera
  (shells, shrub field, ground wind); horizon silhouettes as one baked impostor per
  real tree. Each verified in the browser and pushed separately.

- Daytime 2026-10-24/25: streams routed by gravity on the lidar DEM with NHD names
  and permanence; geology and soils step with an outcrop likelihood; near-ground
  detail layer (CC0 thatch, litter, gravel, rock, pavement chosen per pixel from
  data); pines with needle bundles, blue oak dense again, foliage set per square metre
  of crown so big trees are as full as small ones. Weak: sunlit ponderosa at 20-60 m
  still partly lobed (needs light through needles); needles under 3 m soft; the north
  edge of the home tile's photo is smeared.

- Night 2026-10-25/26 (standing authorization, see docs/report-2026-10-26-morning.md):
  imagery erase fixed (only built pixels in low-intensity cells); pines with per-needle
  shading and transmission; twig tier in the close trees; rocks reshaped and clustered with
  talus and stream cobbles; grass continuity (one placement per cell, cards are the blade
  plants); the animal library and Meshy maintainer tool, 14 species briefs, bird and rodent
  rig templates, meshes adopted for deer, scrub-jay, quail, squirrel, hawk, vulture,
  Steller's jay, fox, coyote, rabbit, jackrabbit, buck, mountain lion and vole, an animal
  lineup page; the raven lands by contact on the ground or a limb and hops; the squirrel climbs whole trees, runs the limbs and leaps between them; the woodpecker is playable; acorn
  game v2-v4 (AI collectors, leaderboard, a shared world per tile, granary defence and
  pilfering); hydrology rewilded with willow, alder and cottonwood corridors; a third tile
  built from scratch; attribution on every source and a credits panel; three.js 0.186.
  Sentinel-2 monthly ground colour on a crown-inpainted base photo; the turkey, ground
  squirrel and fence lizard with their sounds; two San Francisco cells built from scratch as
  a stress test, then a dense-urban rule that rewilds a city whole (streets gone, blocks
  synthesised from the pre-settlement class, bridges and street trees dropped from the crown
  finder; a `crowns` step after derive); the player arrives as a spirit in a misty blue-green
  world and becomes the glowing raven, squirrel or woodpecker it touches, the opening screen
  is map cards and a season slider; every day has its real weather (Open-Meteo: last year's
  hour by hour per tile, today's live), drawn as cloud, mist, wind, rain and snow (2026-10-26); a
  tile is built in place when its card is clicked or the Location box leaves for it, abandoned
  when another is chosen, no reload, no URL (2026-10-27); the HUD behind a hamburger, a nearby-animals bar in spirit form, souls coloured and brightened by rarity, the rare lit from further off, a mountain-lion beacon for testing (2026-10-27); a soul leaves every animal that dies, a wisp like the player's in the species' colour, seen in every form, and in spirit form every soul carries a column whose height is the log of its species' inverse frequency, the lion's 90 m dimmed by 30%, a vole's a foot (0.06-0.08 ms a frame, 2026-11-01); herd species piloted as a herd, the herd taking over when the player stops (2026-10-27); a games step classifies every species' games per tile from the calendar, resources and perception (docs/games.md, 2026-10-27); the animals notice the player at their own distance and heed alarm calls; the wheel zooms every view; off-screen herd members are marked at the screen's edge (2026-10-27). Weak: woodpecker stays procedural; a
  coastal tile has no sea (the seabed is drawn as terrain), the city fill is a flat olive
  scrub, and the species library is the foothills' (see decisions.md, 2026-10-26).

- The water system, 2026-10-29: a `water` pipeline pass carves every creek's bed and wet
  margin and every pond's basin into the terrain, lays the bed material (boulders, cobble,
  gravel, sand, silt, bars), writes the water level and the riparian zones (channel, margin,
  bank, terrace; the pond's water, margin, shore, terrace) for the client, and builds a species
  mix per zone from the records' new `habitat.riparian` blocks; twenty-one riparian records
  (willows, sycamore, buttonbush, dogwood, blackberry, grape, spicebush, cattail, tule, bulrush,
  sedges, rush, horsetail, mugwort, nettle, monkeyflower, watercress, duckweed) and a new
  `emergent` form drawn by `emergents.js`; the streams drawn at their level in the carved
  channel, the dry beds rocky, the margins tinted, the gallery trees by zone.

- Water at the lowest point, 2026-11-04 (pipeline/reroute.py, decisions.md "water at the lowest point"): every stream
  moved from the 5 m routing onto the 1 m lidar thalweg (priority-flood breaching in a corridor kept to the network's
  topology, the erased roads' culverts cut in, nodes snapped, the line centred on the lowest ground), the levels from the
  1 m ground with no rise anywhere downstream, and a checker (pipeline/water_check.py). Beds within 5 cm of the lowest
  ground 46% -> 89% on the home tile (95% away from the roads), water over the bank 40% -> 0.6%; Placerville, Cosumnes
  and Yosemite 270_4180 the same way; their water passes run for the first time.

- Streams across seams and meltwater from the ice, 2026-11-05 (pipeline/water_seams.py, decisions.md "streams continue
  across a tile seam"): every stream crossing a tile edge is a record in hydro/edges.json; the first tile built decides,
  a neighbour adopts its point, tangent, identity and the higher order, the level is the mean of the two sides' own;
  lines on the ice are `on_ice` (not drawn), meltwater streams start at the toes, and glaciers are no longer ponds.
  The two Hoh tiles' seam passes (8 crossings matched at 0.00 m, levels within 1 mm); Olympus's audit runs.

- The catch, 2026-10-30 (branch claude/catch-rigging-4301f4, docs/decisions.md "the catch rigged", docs/movement.md
  "The catch"): the prey falls over 0.4 s instead of snapping onto its side (the deer's bed clip blended in fast), the
  lizard can be taken (the fox's pounce, the raven's and jay's takes). The lion's catch is a leap onto the prey's back
  with the head driven into the neck, AI and player, then CARRION.feed s crouched over the kill (the feeding pose that
  was open), a miss a twist away. The canids' pounce is the mousing pounce: the fix with the head cocked, the high
  stiff-legged spring onto where the prey was, the head toss on a kill, the paw strikes on a miss; the player's E does
  the same. The hawk's catch (open before): the stoop at prey brakes in its last 0.4 s (pitched up, wings and tail
  flared), kills within reach and mantles over the kill, AI and player; the feet coming forward are not drawn (the
  red-tail builder has no leg parts: the next step for the hawk). The raven's strike and feed (grey before): three
  quick hard bill stabs on E, the kill on the last; the AI ravens at carrion stab in bursts; the jay's take sets it
  down on the lizard with a few pecks. The catch is a family-level principle in the locomotion tree (a `catch` block
  per family, resolved into the tile's table; the client picks a hunter's catch by it), so a new hunter on a new tile
  gets its family's catch. Open: the hawk's feet (leg parts in the red-tail builder), the bear's swat, AI corvid hunts,
  the jay carrying its take off, the prey's own struggle in the hold.
- The legs, 2026-10-30: the gray fox, coyote, mountain lion and black bear skinned to one
  20-joint skeleton from their geometry (`tools/rig_quadruped.py`) and posed live by a gait engine
  (`client/src/gait.js`) from the locomotion row: planted feet, knees and hocks bending, the gaits
  by the Froude bands with Hildebrand's footfalls, the body's height from the feet, a far tier baked
  from the same engine (`tools/bake_gait.mjs`); the AI and the player on it in the world (`legs.js`).
  Verified on the lineup and as the player's coyote in the world (flat, an 18-degree slope, a turn, a
  gallop). Weak: the numbers (duty, cadence, clearance) are first guesses; the rodents and the birds
  still swing rigid legs; the lion and bear unseen in the world.
- The rabbits on the legs, 2026-11-02 (Aaron: "Can you run a rigging pass on the rabbit"): the brush rabbit and the
  jackrabbit rigged by the same tool's lagomorph path (the long hind foot, two ear joints, the scut) and posed by the
  engine's half-bound set from the tree's Lagomorpha `hop`: the shuffle, the half-bound, the hares' lope and
  observation hop, the turn on the hind feet, the sit-up, the freeze and the form, the ears; the AI and the player on
  it, the far tier baked. Weak: the numbers by eye, the belly's stretch at full extension; next: the vole and the
  ground squirrel (Rodentia's bound) and the ground birds' walk.
- Tree heights on a long-tailed curve, 2026-11-02 (Aaron: the flat horizon on Yosemite Valley's floor): on tiles
  without lidar a canopy tree's height comes from its species' size curve (`client/src/stature.js`; typical, tall
  and record heights in the records' `stature`), its age class from the height, an emergent in about one cell of 250
  trees; the far tier keeps each tree's height at every distance; the scale clamp 1.7 -> 3. Weak: the valley floor's
  meadow belt is mostly broadleaf in the tile's mix, so few conifer giants stand near the meadows; no sugar pine or
  white fir in the library.

- Cliffs with sharp geometry, 2026-11-02 (Aaron: "Yosemite's cliffs look 'soft' because of their repeating
  patterns and lack of sharp geometry"; docs/decisions.md): a cliff material on faces past ~42-55 degrees chosen by
  the rock class (granite sheeted and pale with dark streaks and lichen, slate bedded and grey-brown, greenstone
  blocky), no repeat (hex-tiled joints at two scales, arching sheet scars, streak zones, a bulge field in the light);
  instanced slabs and wedges seated in the faces past ~55 degrees (granite big facets, beds, blocks), casting hard
  shadows, the rims' silhouettes breaking within a few hundred metres. The rims' heights measured and left as they
  are (knees already ~14 m, edges wandering ~2.5 m RMS; two edit rules gained under a metre). Weak: from 600 m on
  the slabs read as small rectangles, El Capitan's face is still one smooth surface at a kilometre in the afternoon
  haze; no talus placed at the walls' feet; the slabs are not stood on.

- Fruit on the plants, 2026-11-04 (Aaron: "For each edible fruit, render a small version of it ... glowing around the
  plant just like we do for acorns ... visible only when I'm close"; docs/decisions.md, `client/src/fruit.js`): a
  procedural model for each of the 19 woody fruits, nuts and seeds the records' `eaten_by` names, hanging on the crowns
  or lying under the trees, glowing as the acorns do, in fruit by the species' berry months and only for a body that
  eats them, within 16 m of the body. The acorn and the rose hips are Meshy models (130 credits; tools/build_fruit.py
  decimates them and bakes their textures into colours), and the acorns near the eye are life size and on the ground
  again. Weak: clusters on an ellipsoid rather than the twigs, no sway, nothing eaten from them yet; the herbs' seeds
  and pine nuts not modelled; the grape, walnut and bay nut Meshy tries not adopted.

- The close layer, 2026-11-04 (Aaron: "Is there an even better layer of detail realism we can achieve at <1m?";
  docs/decisions.md "the close layer"): the last metre round a small body, procedural and conditioned on the spot. The
  litter under each crown is that tree's own (eight leaf shapes by species and month, pine fascicles and cones, acorn
  caps, twigs, fallen branches more under old trees and snags, surface roots), pebbles on the bars, the duff raising
  the micro relief; bark with hex tiling, parallax and self-shadowed fissures within 2.5 m, moss on the north side by
  species, rainfall and month, lichen, darkening when wet; leaf veins on the single-leaf level; the acorn woodpeckers'
  granaries drilled into the game's stash trees and filled by the season and the game; oak galls; a fungi placeholder
  (off). Weak: no displaced trunk geometry (the bark's outline is still the polygon), galls and holes do not sway with a
  gale, needles a tone dark in deep shade; nothing of it for a body of scale 0.6 and up.

- Root flare and surface roots, 2026-11-05 (Aaron: "especially if the tree is not on a flat surface it will have some
  evidence of flaring or roots"; docs/decisions.md "root flare and surface roots"): each near trunk flares by its
  record's `trunk.flare` (round on pines and oaks, fluted and buttressed on cedars, redwoods and Sitka spruce) and the
  trees within 80 m have surface roots; both fitted to the slope from each tree's ground normal (uphill buried,
  downhill buttressed with roots standing clear of the falling ground and gripping it), still in a gale, within the
  noise of the frame. Weak: no stilt roots over rotted nurse logs (hemlock, Sitka spruce); the slope is the plane at the
  foot, so a root on a convex brow can show its tip; roots cast no shadow of their own.

- The tile pipeline as one repeatable command, and the species registry, 2026-11-04 (Aaron: "When we create a new
  tile, we need to be going through all the steps... repeatable... anywhere on earth... generate all of the species for
  that tile if they don't already exist... a registry of species"; docs/pipeline.md): `build_tile --all` runs a graph
  of 22 steps with fingerprints (skips what is current, reruns what a code or input change reaches), records per step
  its version, code hash, outputs, sources, fallbacks and coverage, stops at a failure, and ends with the licence
  audit; NASADEM as the global DEM; every GBIF read cached. `pipeline/registry.py` scans every plant and animal asset
  into `library/registry.json` with a fidelity level 0-4; the plants step grows each species a tile needs from its
  trait card (29 cards: the high Sierra set and the coast), the registry step writes each tile's species at their level
  and queues Meshy jobs with estimates (never run). Yosemite now draws red and white fir, Jeffrey, lodgepole,
  whitebark, western white pine, hemlock, juniper and aspen over greenleaf manzanita, whitethorn and huckleberry oak;
  San Francisco coast live oak, redwood, tanoak, Monterey pine and cypress over coyote brush, sagebrush, monkeyflower
  and lupine (gray pine 47-63 % -> 0). A new tile, Calaveras Big Trees (`utm10n_731_4235`), built by `--all` alone.
  Weak: generated records are not yet reviewed in the lineup (held at level 2); the riparian zone rows and the ground
  layer are still foothill-only at Yosemite's elevations; a tile outside CONUS stops at naip and veg.

- Four stages, a cost meter, research first, no California in the defaults, 2026-11-04 (later; docs/pipeline.md):
  `--stage base|flora|fauna|games|all`; `tiles/<id>/cost.json` and `--cost`; ranked species lists per tile (cover,
  GBIF records, every predator and scavenger from EltonTraits) to the home tile's density; generated animal traits;
  region-tagged rules with the Pacific Northwest's own (the whole Olympic zonation) and no silent foothill fallback;
  permanent ice; seams with built neighbours; 20 Olympic trait cards for the Hoh test (built after the merge by the
  brief's session).

## Next: the pipeline outside the US and the species queue (2026-11-04)

1. A global vegetation step: ESA WorldCover 2021 (CC BY 4.0) for the classes and cover, RESOLVE Ecoregions 2017
   (CC BY 4.0) for the community, the species-mix rules keyed on them; and a Sentinel-2 true-colour imagery step for
   tiles outside NAIP (docs/pipeline.md, Anywhere on Earth).
2. Review the 29 generated plant records in the lineup and add each card's `review`; tune the weakest (sugar pine's
   few huge limbs, whitebark krummholz, red mountain heather).
3. Elevation-aware riparian zone rows and ground layer (with the water lane): the high Sierra's willows, mountain alder,
   meadow sedges and perennial grasses.
4. The Meshy queue (`library/registry.json` meshy.queued): pick the first animals for Aaron's go-ahead; the
   remaining budget is 580 credits.
5. Grown age classes by default: a `growth` block (height and dbh by age) on every trait card, so `tools/grow_species.mjs`
   grows each species' age classes (today only valley, blue and live oak).
6. With the water lane: meltwater streams seeded from the ice's toes (`terrain/ice.json`), and streams continuous across
   a seam (route each tile with its neighbour's DEM as a margin).
7. The forbs per tile: forbs.js draws the first 24 forbs of the library; choose a tile's 24 by its ground layer.
8. Region-neutral habitat classes (alpine heath falls in "chaparral") and resources (acorn mast by habitat class).
9. The San Francisco cells' lidar re-streamed (`--force lidar`): their products predate multi_1m and lidar_micro, so
   their crowns step fails loudly until then.

## Next: the world pipeline, after Aaron's review (designed 2026-11-05; `docs/world-pipeline.md` supersedes the order below)

Phase 1, the global floor (global land sources, the ecosystem map and cards, the monthly state, behaviour from traits, the
satellite judge); phase 2, places feel true (the list below); phase 3, the rest of Earth (sea surface and shore, tropical,
polar and arid forms, swim and snake rigs). First run: probes on the Serengeti, Lofoten and Danum Valley after phase 1,
then the Serengeti deep.

Where it stands (2026-11-06): phase 1 iterations 1 and 2 are on branch claude/sweet-feistel-2054bb, with the seven probes as
the regression set (docs/probes-2026-11.md). The Serengeti deep pass ran: 11 signature species modelled by the pipeline for
480 Meshy credits (`pipeline/fauna_models.py`, `tools/build_quadruped.py`). Iteration 3 added behaviour from traits (each slot's own hours, rest posture,
groups and measured density: EltonTraits, PanTHERIA), two-sided broadleaf leaves and a fair judge (the satellite through
the viewer's own light). Iteration 4 made the ground layer and the canopy a tile's own (per-tile
forb atlas, dwarf shrubs as carpets, tree cards from open plots and records), learned the Grand Canyon's strata from map
and DEM, gave birds a generic build (5 Serengeti birds, 150 credits) and prides their size (Prox and Farine 2020). Held:
physical ground albedo (for Aaron). Next: a palm architecture; kin rules for ground birds; a sprawling build for
reptiles; heights from the canopy height map; Lofoten's carpet density.

The earlier gestalt order, now phase 2:

`docs/gestalt-pipeline.md`; page: https://claude.ai/artifact/CRXGhhEe16r6njnDD8dKvU. In this order:

1. The place stage (settings_map, structure, sources, photos, photo_stats, the paragon agent, paragon_check) and the
   judge stage (poses, headless render, statistics, rubric, score): the Hoh gets a score before any generator changes.
2. look.json plumbing (bark moss season, fog, animals' numbers), the moss ground layer and the ground colour from the
   palette, a bounded colour grade, wet sheen.
3. New generators: epiphytes (limb moss, clubmoss curtains, licorice fern), deadwood (logs by decay class, nurse logs,
   colonnades, jams), a fern habit.
4. The interactions step (GloBI, EltonTraits, the paragon's links) and the games that read it (browse pressure,
   cavities, cone caches).
5. The first new place: Lamar Valley, Yellowstone (`utm12n_558_4964`), then Saguaro West, then the Smokies.

## Next: the first twenty minutes (first build 2026-11-13; `docs/first-twenty-minutes.md`, `docs/review-2026-11-13.md`)

A guide for a first-time player who lives on the tile, behind `?first=1` (`client/src/firstSession.js`): today's
photograph dissolved into the rewilded world, three bodies, a known place from the air, acorns hidden in the player's
own oak, the squirrel's side with one hawk, a card for tomorrow and outdoors. In order:

1. Play it with five adults and two children of the home tile (the note's test); change what they stall on.
2. ~~Tree squirrels killable, so the hawk's catch is a death that is drawn.~~ Done 2026-11-14 (seen on the home tile;
   not seen from a mirror page, nor a player hawk's dive at a squirrel).
3. A sharp present-day patch round the point of arrival (pipeline), so roofs read in the opening.
4. The photograph drawn before the vegetation, so loading is the opening shot.
5. The deer's path, the centre start and a mirror page played through; then the guide on by default for a new visitor.

## Next: the behaviour rig (designed 2026-11-11; `docs/behaviour-rig.md`; nothing built)

Aaron, 2026-11-11: animals that build a nest, feed their young and carry prey, generated per species reliably, and
gaits with organic variation ("not every stride or movement is the same"). The design: behaviours are contact tasks
(an effector brought to a world point, as the gait engine brings feet), built from ten primitives on one skeleton per
body plan with named sockets, the variant read from the taxonomy tree (`care` and `carry` blocks beside `catch`), and
gated by reach tests and a behaviour lineup, with a symbolic tier for a species that fails a gate. In order:

1. Stride variation on the gait engine (the ground, the individual, the stride, the gait, attention, soft parts).
2. The reading: `care`, `carry` and the load shares in the tree, with sources.
3. Sockets, a jaw and carrying on the quadruped skeleton.
4. One fitter with reach tests; the rodents onto the skeleton.
5. The bird skeleton.
6. The nest object and the young; feeding.
7. Building.

No lane has started; the order (variation first or carrying first) is Aaron's call.

**The rig bake-off (2026-11-27, `docs/rig-bakeoff.md`; stopped part-way for disk).** Our rig was measured in five
poses; an outside rigger (UniRig, Tripo) was not compared beyond one wolf skeleton. Three follow-ups from it, none
built: the rig fitter is given no posture for a pipeline species (the bison's hock stands 10 to 15 cm low); a neck of
three joints halves the graze's inverted faces with the same weights (item 3 above gains a neck chain); and the
comparison itself, on a machine with room for it or through Tripo for about $2, is Aaron's call.
**Gait from video, a probe (2026-11-27; `docs/gait-from-video.md`; the engine untouched).** Stride timing can be measured
from open side-on footage with an Apache-licensed pose model (ViTPose+; DeepLabCut's SuperAnimal weights are
non-commercial), but about one clip in thirty is usable: of some 120 looked at for elk, bison and wolf, an elk's trot, a
bison's walk and a wolf's walk, and no gallop. Against them the engine's footfall order, duty factor and nod hold; its
cadence at a speed is 16 to 25 % off, the walk too quick and the trot too slow. Proposed, Aaron's call: a table of
measured clips that judges the engine (`tools/gait_measure.mjs` at each clip's relative speed), a cadence curve per gait
and the walk's stride cap looked at against more walks and trots (domestic stand-ins, our own filming at a high frame
rate, Muybridge's plates for the gallop), and the plentiful footage of standing and grazing animals put to the idle
layer's by-eye rates. Not a stage of the tile pipeline.

## Next: the visual pass, in order of effect per hour

1. ~~Horizon~~ done 2026-10-23: two crossed-quad impostors with a canopy cap per
   30 m forested cell across the whole tile, fading where the near forest begins.
2. ~~Ground~~ done 2026-10-23: habitat colour upsampled bilinearly, darkened by canopy,
   broken with value noise; soft season masks; 2 m detail noise in the shader; grass
   tufts within 220 m. Still to do: cloud shadows and distance haze (step 3).
   Imagery base done 2026-10-24: NAIP as the default texture with the human footprint
   inpainted (thin) or synthesized from same-habitat pixels (large); highways and
   county roads stay as bleached pavement, minor streets fade to faint traces. Open
   blemishes: small unmapped structures and tank pads survive, baked tree shadows,
   the Placerville airport runway (aeroway is not a footprint class yet).
3. ~~Atmosphere~~ done 2026-10-24: aerial perspective fitted to the sky dome each
   frame (warm toward the sun, blue-grey away), haze by season and sun elevation,
   exposure by sky brightness, procedural cumulus with shadows cast along the sun
   ray, one tone-mapped lighting pipeline for all materials. Clouds reworked 2026-10-25: no repeat, cumulus with flat grey bases and lit tops in a 900 m layer, cirrus above, shadows matching. Open: horizon clouds flaky
   every 2.5 km, no cast shadows from terrain or trees, summer noon ground is bright.
   Grass done 2026-10-24: procedural blade clumps up close (wild oat, bromes,
   medusahead over purple needlegrass), seed heads and awns, wind with gusts, backlight,
   season palettes and heights, tuft cards to 250 m, 3 draw calls, ~2.6 ms at ground
   level and ~0 at altitude. Weak: from 10-40 m up the grass reads as stubble and the
   ground texture carries it; a mid-height grass impression (denser tufts or a shaded
   ground cover) is a follow-up.
   The grassland as a continuous sward, 2026-11-01 (docs/grass-notes.md seventh pass): the ground
   between the plants painted as the sward itself (blade strokes along the wind, root to tip, by
   season), the thinned tiers' survivors widened, sward sheets stacking into a fuzzy horizon for level
   eyes at 5-80 m, and the body-tier ring thinned to a third for the big bodies; the open ground no
   longer reads as dirt at any distance. Open: the painted strokes are a tone past ~10 m at a level
   eye (the sheets carry that band, as a pale haze rather than blades); the sheets' lower edge shows
   at 4-8 m from the eye; the fall sward is as pale as the photo; costs measured on a loaded machine.
4. Wind: done 2026-10-29 for the crowns (treegen.js CROWN_SWAY: a wave across each crown from the windward side,
   the single leaves and the close twigs with it); open: the shadow casters do not sway, no whole-crown limb bend,
   not stronger on ridges.
5. Water: streams and ponds from the hydrology layer, with reflection.
6. Life: a circling hawk and a deer herd as placeholder motion, filtered by the
   perception matrix.

7. Cliffs, next (after 2026-11-02): the walls' big geometry from the valley (a coarse cliff mesh at 2-3 m over the
   steep cells, or slabs that follow the wall's own buttresses and dihedrals rather than a lattice); talus cones at
   the walls' feet from the rocks module where the slope breaks; standing on the slabs; the micro patch's program
   at 17 texture units (three.js warns; one sampler is lost there) to bring under 16.

Then judge the result against the "beautiful enough" bar and decide whether the
browser stays the renderer.

## Browser push (before any native engine)

1. ~~WebGPU renderer evaluation~~ done 2026-10-25: [webgpu-evaluation.md](webgpu-evaluation.md).
   Stay on WebGLRenderer for the demo: at client scale WebGPU draws no faster (r186 at parity,
   r170 slower), none of the ~1,900 lines of GLSL run on it, and its WebGL2 fallback is slower than
   today. Next: upgrade three to the current release on WebGL, then a standalone compute-driven
   ground-cover prototype (GPU placement measured at about 1 ms against 25-80 ms on the CPU per 100 k).
   The port, if that prototype earns it, is one cutover in the order the evaluation gives.
   Prototype done 2026-10-25: [gpu-placement-prototype.md](gpu-placement-prototype.md). The GPU
   places grass.js's plants exactly. It earns the port only for 4-8x denser ground cover (the CPU
   path stalls there), as a GPU cell cache with a per-frame cull. At today's density the CPU cache
   copes at any speed.
2. ~~Cast shadows from trees and terrain~~ done overnight (three cascades, contact AO).
   Canopy wind: still to do.
3. ~~Chaparral density and a shrub-field layer; impostors for far trees~~ done overnight.
4. ~~Close-range grass band~~ done overnight (grassland still reads as photo at 120 m).
5. ~~Water in the streams~~ done overnight (seasonal surfaces, dry beds, ponds). Volumetric
   clouds: still to do.
6. ~~Tree frame cost~~ recovered overnight (far cards capped and thinned).
7. ~~Consume the per-cell species mix~~ done overnight (client/species_mix_*.png) in vegetation.js so the
   forest composition follows LANDFIRE instead of a fixed mix per habitat class.
   Judge each against the success metric in the brief (a resident finds their own hill
   from the air without the mini-map), not against Unreal.
8. The render push, December 2026 (Aaron: push the limits of what is possible; quick wins on WebGL first, then the
   WebGPU port). Quick wins done 2026-12-18 (docs/decisions.md, five entries that day; captures and harness in
   scratch/quick-wins/): ~~a GPU timer for the frame's passes~~ (`?gpu=1`, `__we.benchFrame`); ~~a render scale~~
   (the canvas's pixel ratio: Settings 100/85/75/67 % or auto, default 100 %; up to a quarter of an eye-level frame;
   the scaled target with FSR1 EASU and RCAS lost to ANGLE/Metal's MSAA resolve and stays in history for the port);
   ~~shade each pixel once~~ (the ground after what stands on it, the sky last: a fifth fewer fragments at eye level,
   and 34 -> 26 ms at a heavy Lamar pose, 39 -> 36 ms at home, once the ground tests with "less" so the picture is
   the old one; a depth pre-pass dropped); ~~the far forest in the wind~~ (the impostors bow with the mid
   trees, faded in from 1..2 px). Still to do, in order of what the measures say:
   - culling the mid tier and the grass by chunk (the mid tier submits every instance within 1.5 km each frame and
     collapses the far ones in the vertex shader; the grass submits 7.5 M blades at Lamar): an eye-level frame is
     three quarters geometry, so this is where the milliseconds are, in WebGL (CPU chunks) or in the port (GPU culling
     and indirect draws);
   - the WebGPU port (its own lane): the frame's passes in order are the shadow cascades (0 each frame, double
     buffered; 1 and 2 on change; contact AO), the world (opaque by renderOrder: roots and dirt need the ground's
     depth; transparent after), the spirit's copy-and-cool pass when it is on, the underground x-ray pass on its own
     layer, then present; MSAA 4x with a discarded multisample and a resolve target makes the scaled target and
     EASU + RCAS pay there; a temporal upscale needs motion vectors from every vertex-animated material.
     Begun 2026-12-19 ([webgpu-port.md](webgpu-port.md)): the TSL function library and the terrain and sky on
     `client/webgpu.html`, matched to the WebGL client's frames; level with WebGL on the GPU and about 15 % behind by
     wall time on Lamar, the WebGL2 fallback 11-46 % behind (outside the ship gate: the old client may have to stay
     for browsers without WebGPU). The CPU side then cut to a third and the sun shadows ported the same night: with shadows on, WebGPU is level with or
     ahead of the WebGL client at four poses. Contact AO then ported and matched; the micro patch ported but its frame not yet matched (about 2 levels off at
     eye level); the vegetation's plan written. The patch's fault narrowed to a float32 step in the world position's screen derivative; the remedy changes the
     WebGL client's picture and waits for Aaron. The near tree tier of one species (Douglas-fir: trunk, canopy, wind, shadows cast and received,
     contact-AO discs) then ported and merged 2026-12-19 through a `nodeMaterials` seam in `Shadows`; matched on the fallback, single-pixel edge
     differences on WebGPU; WebGPU level with or ahead of WebGL with the stand drawn. The mid tier (crown-ellipsoid casters, Douglas-fir's mid trunk and blob canopy, the hand-overs) merged the same day with no change to the
     WebGL client; the far tier's atlas bakes on the page by the client's own bake in a WebGL context of its own (Aaron to decide whether that stays).
     The far draw (Douglas-fir's impostors, the hand-over at `farR`) and its casters merged the same day with one bare export in the WebGL client:
     records equal to the bit, the fallback matched, WebGPU differing on outline pixels only, WebGPU at or under WebGL at six poses. Open, both the
     terrain's: a sun-lit patch at Lamar under a July sun and a dark patch of valley floor from 150 m. Both closed the same day (main, the
     merge after ca03602): they were the page's own state handling (a stale fine-mesh hole left by `applyState`, the cloud bake's origin read a
     sync late), not the ported terrain. Douglas-fir's close tier (cards, twigs, roots; `?close=1`) merged with them: the fallback matched,
     WebGPU with a finer alpha-to-coverage grain on the close foliage at the same mean (a look to judge at the ship gate); the leaf level not ported.
     Every planted species (Lamar's 15, home's 55, `?trees=all`) merged 2026-12-19 at all four tiers with their casters: the fallback matched,
     WebGPU the edge class and the close grain, as fast as the game or faster; the fallback at home 33-35 ms against the game's 18-20 (its CPU
     per draw), outside the ship gate's 15 %. Open: the leaf level, the squirrel's cut, the cloud shadow at Lamar in July (the sky's).
     The shrub field's far and near programs merged 2026-12-19 (`?shrubs=1`): plants equal, the fallback exact, WebGPU zero-mean grain; the page's
     cloud shadow map was baked upside down and is fixed (Lamar in July now matches). Left of the shrub field: the twig shrubs (domes on the page
     until then), its shadow casters and AO. Aaron the same day: the WebGL client stays for browsers without WebGPU only while it costs nothing,
     so the fallback's speed gates nothing. The rest of the shrub field merged the same day: the twig shrubs (close meshes and pictures), its
     shadow casters and contact AO; records equal, the fallback matched but for twig stems at a shadow edge (0.01 levels), WebGPU the same grain.
     Grass (`?grass=1`): its stock taken, its season and its frame update on the page by its own code, the sward shells drawn and the card
     atlas baked in TSL (merged 2026-12-19: the fallback matched, WebGPU 0.4 levels on the shells, 2.3 % of atlas texels at blade edges).
     The dense sagebrush pose timed: the game 15.1-15.6 ms, WebGPU 18.0-19.4, the shrub field the whole difference. The next lane found that gap was another browser drawing on the GPU: on a
     quiet GPU WebGPU leads the game there (11.4 ms against 11.8) and at both eye poses. Merged 2026-12-20: the cast shadow per vertex
     (the fallback's last two differences closed) and the whole of grass (cards and the tussocks' casters, near blades and body tier,
     sward sheets; `&cards=0`, `&blades=0`, `&sheets=0`), WebGPU level with or ahead of the game with grass on. Open: the body tier's
     blades a pixel aside on the fallback (the game's own hash; Aaron's call whether to change it). Merged later on 2026-12-20: the
     rocks (`?rocks=1`, `&rkc=0`; every role and class with their casters), records equal to the bit, the fallback 0.0002-0.03 levels
     from the game's but for a pixel's shift along the patterns' hard edges up close (32-bit world positions; Aaron's call whether the
     game's rock patterns move to local coordinates), WebGPU 0.8-1.3 ms ahead of the game with the rocks on. The water (module 9,
     `?water=1`; the ponds and pans, the streams and dry beds with their white water, the falls) merged the same day: records equal to the bit at seven poses on both
     dates, the fallback exact from the air and within 0.005 levels at eye level (the ripple normal's last bit through the glint),
     WebGPU 0.02-0.30 levels over the water and 0.6-1.1 ms ahead of the game with it; no change to the WebGL client. Open: the page
     submits 7 more draw calls than the game with the water on (nothing of them shows). Next: a census of every shader the plan did
     not list (the spirit's, the weather's, the start screen's and others), then the animals. Merged the same day
     (checked by the orchestrator at two Lamar poses of its own): the page's water in one pass (its 7 extra draws were each water mesh drawn twice: `forceSinglePass`), the
     census (35 modules, 54 shader sites, 1,425 GLSL lines, about 190 hours), the animals' stock, and the animals' part 1
     (`?animals=1`: the skinned herds with vertex colours; records equal, the fallback within 0.007 levels, WebGPU outline and
     face-seam grain, 0.3-0.4 ms ahead of the game with them; no change to the WebGL client). Their casters and planar shadows (part 2) merged the same day; the
     game's herd trails, painted with raw WebGL, need a WebGPU writer before the switch. From 2026-12-20 the port runs in three
     lanes at once: the animals (next the part rig: birds with wings, small mammals, the procedural bodies), the spirit's view,
     and the ground cover (forbs, emergents, litter, fruit).
     The spirit's view (`?spirit=1`, its own lane, 2026-12-20): the client's own
     `SpiritControl` on the page with its veil, glows, columns, wisps and the post pass on node materials (the copy taken
     inside the post render); records equal, the fallback the game's, WebGPU adding edge pixels only; no change to the WebGL client.
     The animals' part 3 (the part rig: birds with wings, small mammals, the procedural bodies, with their casters and planar
     shadows) merged the same day; left of the animals: the hero tier, reptiles and snakes, silhouettes, the player's own body.
     The start screen (the globe, map, relief and rings) merged the same day on a page of its own (`client/webgpu-title.html`),
     with the rings' skin-path bodies; their part-rig and procedural bodies (73 of home's 83) are next, then the weather.
     The ground cover (forbs, emergents, litter, fruit; `?forbs=1`, `?emergents=1`, `?litter=1`, `?fruit=1`)
     ported 2026-12-20 with no change to the WebGL client: records equal at every pose, the fallback within a level, WebGPU unbiased grain; a client bug in the acorns' size recorded for Aaron.
     Merged the same day, with every ported module loading together on one page for the first time. Lanes after it: the rest of
     the animals (hero tier, reptiles and snakes, silhouettes), the rings' remaining bodies then the weather, and the switch's
     plumbing (stock, the trail writer, release, timer and device loss on the page; the seam in the game proposed, not added).
     All three merged 2026-12-20 (main: the rings at 76 of 83 and the weather; the hero tier, reptiles, snakes and silhouettes;
     the plumbing's pieces on the page). The seam in the game's `main.js` is written and waits for Aaron. Frame times taken on a
     quiet GPU: WebGPU ahead on three of seven frames and behind on four (3 to 17 % either way), module by module; the whole page is not yet timed. Next: the
     player's own body and the rings' reptiles; the senses' overlays and carrion; the whole page held and timed, with the leaf level.
     The player's body (head, fur shells, the snake's path, the raven) and the rings' reptiles (83 of 83 at home) merged the same
     day, as did the six senses' overlays (`?scent=1`, `?sniff=1`, `?forage=1`, `?quarry=1`, `?sight=1`, `?carrion=1`). Open from them:
     the player's lizard far from the tile's origin (float32 noise in the game's own picture, left), sight's highlighted bodies, the
     carcass's body. The hooded snake, the whole page in one frame (`whole.sh`) and the trees' leaf level (`?close=1&leaves=1`) merged
     the same afternoon. Found at that merge: the bare ground at eye level is 8 levels from the game's on WebGPU (0.06 on the fallback),
     the largest difference left. The games' overlays merged that evening (`?dig=1`, `?acorns=1`, `?roads=1`, `?first=1`, `?highlights=1`, the carcass): every
     overlay a player meets now draws on the page. The eye-level ground traced: float32 rounding that differs because ANGLE rasterises upside down (`?flipy=1` brings the bare ground
     to 0.01); the micro patch's clip order fixed (exact at Lamar, still open at home). The trees' last pieces merged (`?closelife=1`, `?sqcut=1`, `?dens=1`): the census is ported but for the entry page. The seam is in the game's
     `main.js` (Aaron's yes, 2026-12-20; the game unchanged, shown); next the entry page `client/webgpu-game.html`. The animals' WebGPU-only residues traced and merged (the planar shadows' tone fixed; the far herds are the raster's direction;
     the first WebGPU frame after a state is wrong and the harness drops it). The ship gate's
     frame, timed at last (a lane holding its drawing): home 16.2 ms on WebGPU against the game's 17.4, Lamar 14.5 to 15.6 against 12.3:
     the gate passes at home and not yet at Lamar. Lamar's 2.5 ms are the trees (1.5), the animals (0.8) and the shrub field (0.5): a speed lane to
     come, alone on the GPU. The checking mode merged (`?flipy=1` across every module: home's eye-level frame 0.33 from the game where upright
     reads 8.2; it uncovers the grass, the forbs, the animals' outline and Lamar's water as the real WebGPU-only differences). The three differences left on the fallback are fixed and merged
     (the micro patch at home, the granary holes' rims, the dens' wire: each 0.00 at the poses that failed). The entry page is merged:
     `client/webgpu-game.html` plays the game itself on WebGPU (played on home and Lamar, start screen to Exit; unlinked, the game's default still WebGL).
     The entry page's faults and load merged 2026-12-21 after Aaron played it: ready at 23 s at home against the game's 16 (it was 63-90 s and then a
     frame of 20 s: three built each graph three times), the dropped atlas and Lamar's black frame fixed, 0 device errors through a Lamar play,
     Lamar at eye level 1.84 from the game. Open on it: Lamar's load at 1.83x, a black frame in play nobody reproduced, the items of play not run
     (a start as a ring-picked body, a chunk walk, a season change, a second place). The speed lane (2026-12-21, merged): three's uv matrix taken out of the port's
     texture fetches; Lamar's start view 10.4 ms on the entry page against the game's 10.1 (was 1.5-2.5 behind), home 12.7 against 14.9,
     both eye poses ahead. Left: 0.3 ms at Lamar over four programs, untraced. Next: Aaron's call on whether that passes the ship gate
     and on the switch of the default; the play items not run.
     The play items run (2026-12-21, merged after the orchestrator's own Exit play and compare): a ring-picked start, many animals at Lamar, a chunk walk, two seasons, Exit and a second place; fixed the herd silhouettes left GLSL, the ground invalid and a frame of 7-11 s in every place after an Exit; open: a 3-4 s black arrival after an Exit, the exited world kept (on the game too), the owner's black frame not reproduced.
     The arrival after an Exit (2026-12-21): no longer black on the entry page (373-484 ms at every place, the game 262-606), in `gpu/game.js` alone (compiles of what draws nothing yet are not waited on); main.js unchanged. Merged 2026-12-21 after the orchestrator's check (the entry 370-542 ms, the game 259-496; the picture unchanged old code against new). The leak lane's merge is held: one of its fixes changes the picture at Lamar's eye pose.
     The exited world released (2026-12-21): eight retainers found by heap snapshot (two in main.js, proposed; three in title.js and animalNet.js; four in three's WebGPU renderer and the port), every world finalized after Exit on both pages with the proposal applied at run time (heap after three places and an Exit 293 MB on the game, 392 on the entry, from 2759 and 3242). A place entered after an Exit now compared against the old code (`FIRST=` in game.sh compare); it found the twig pictures sharing one blank texture binding, fixed in shared.js. Merged 2026-12-21 after the orchestrator's second check (506 tests; worlds finalized on both pages; the picture the same old code against new at four poses and in a second world); open: a few draws up to 1.2 s late after an Exit. main.js's two handles let go at teardown on Aaron's yes (2026-12-24): every world finalized after an Exit, 294 MB at the title on the game and 372 on the entry.

## The acorn game, version two

- Three player species: acorn woodpecker (granary trees drilled with hundreds of
  holes), western gray squirrel (scatter-hoarding in the ground), common raven
  (caching). Each has its own pickup, stash and theft rules.
- Many of each species always present, driven by AI foraging behaviour; a person can
  take over any individual. Perception matrix decides who sees whom.
- Species-level leaderboard per world (tile plus season), persistent on the server.
- Needs: acorn woodpecker added to the species list and pipeline; an authoritative game
  server (the dev server grows into it; Rust is the candidate for the real node);
  WebSocket multiplayer (designed 2026-11-01: `docs/multiplayer.md`); AI behaviour trees driven by the activity calendar.
- Always on (2026-11-02, Aaron: "Games, rather than being something you turn on, are always available and
  playable"): no Start button, the shared world joined on entry, the player's acorn actions in a collector body,
  the board shown once the player carries or caches, and the round is the calendar's season (player ids rotate
  per season). `docs/game-acorn-stash.md` "v5: always on".

- Water, next: the white water's open list (decisions.md 2026-11-01: a foam scale that follows the channel's
  width, spray and wet rock at a boil, the wide May spray cloud, the Cosumnes tile's cascades once its water pass has
  run); the ponds' drawdown ring and basin checked in the client; the raven's frame rate
  over the creek; the emergents' far tier and their look against references (the tule and rush
  pictures read dark against the water); the stones' contrast on the dry beds from the chase
  camera; `utm11n_267_4175`'s `terrain/dem.tif` rebuilt from its 1 m DEM (it is the 3DEP seamless product, 13 m std off
  the lidar) and then `--steps reroute,water` (the reroute step refuses it until then); the San Francisco cells
  rerouted (and their seam made with edges.json); the terrain's own step across a seam on steep creeks (up to 6 m
  between the Hoh tiles: the shared water level sits up to 3 m off one side's ground near the edge); crossings for
  tiles without a 1 m DEM (no reroute step); Strahler order recomputed below meltwater heads and inflows; culverts under the fills the 1 m ground still holds (a reach under a 19 m fill drapes over it); the
  rerouted lines' 40-50% more water triangles thinned where a reach is straight; a water temperature from
  `relations.shades_water`; the animals' crossings at the bars (deer, raven) made deliberate.

- Tree bases perpendicular to the slope, 2026-11-01: each near-trunk instance carries the ground's normal at its foot;
  the shader moves the collar uphill onto the surface and bends the first 1.8 m from the normal to the vertical, the
  axis and the crown unmoved. Weak: the mid trunks past 180 m stay straight; the squirrel climbs the straight axis.
- Trees that grow their age, built 2026-11-01 for valley oak, blue oak and ponderosa (`tools/grow_species.mjs`, the
  `growth` block, the fitted classes, the grown skeleton beside each class on the lineup page): the valley oak's limbs
  go from rising to level with rising ends to dipping below horizontal with the ends turned up; the blue oak stays
  compact with limbs at 30 degrees up to 80 years; the pine keeps its leader and level whorls. Weak: the limbs' effective modulus
  is the one tuned number (2.8 GPa against the Handbook's 8.6 over creep); the 200-year oak's crown is 1.18 x its
  height where the photographs show 1.3-1.8 and its sag milder than theirs; the blue oak weeps at 200 years on three
  scaffolds where it should not; the pine's mature crown base is 0.5 H against the photographs' 0.4-0.6
  but its grown pole still has limbs to the ground; run to run the sag moves by 10-20 degrees with which limbs live. Open: the
  other 18 tree species' growth blocks, the generator reading the model (reiteration), classes blending by height.
- Trees that grow their age, designed 2026-11-01 (`docs/tree-architecture.md`): a growth tool that runs the
  limb mechanics (a growing cantilever with shape memory and tension wood, apical control decaying by leaf type) once
  per species from a `growth` block in its record and writes the generator's age classes; the records filled from
  GWDD, Tallo, Bechtold, Silvics and the Urban Tree Database; the generator reading `architectural_model` for the
  insertion angles and reiteration; the lineup at four ages against photographs and the lidar crowns. Valley oak
  first, blue oak the counter-case, then the ponderosa.
- Hosting, set up 2026-11-02 (`docs/hosting.md`): the Dockerfile, `fly.toml` and a Caddy compose file for one
  always-on container serving the client, the tiles and the hub from one origin; the pipeline a workstation
  dependency; Aaron's accounts, domain and Discord registration to do; not yet deployed. Then: a CDN for the tiles,
  shared animals between players.
- Scavenge, built 2026-11-02 (`docs/game-scavenge.md`, branch claude/scavenge-game-e5b676): a kill is a carcass for a
  real day (a deer 24 h, a jackrabbit 12, a vole 6; faster in summer, the afternoon and as it is eaten), drawn on the
  body through fresh, bloated, opened, dried and bones; a "dead animal" scent whose reach grows with the stage; a glow
  for the carrion eaters from the vulture's 3 km to the lion's 60 m; bites from a meat store; the AI scavengers by eye
  and nose with a pecking order; shared through the game server (`carrionworld.py`, `cev` on the dig channel's socket),
  so a reload keeps it. Next: the vulture lands to feed (it only circles: no ground model), the bear and the fox at
  carrion verified, the kill hung on the shared-animals lane's server-ordered event once it lands, the frame cost
  measured on a quiet machine.
- Dig, built 2026-11-02 (`docs/game-dig.md`, branch claude/dig-game-aed701): the vole digs tunnels at 1.27 cm/s down,
  along and up the way it looks, a dug loop becomes a chamber, a break-out a second hole; it walks the tunnels and the
  camera goes with it into the dirt; the coyote digs a pit at the same rate, a tunnel it meets opens, the voles run down
  the other branches and a scent glow leads to them, and the pounce takes one in the opened stretch. Shared from the
  first hole through the game server's world for the tile and season (a dig channel, `digworld.py`), every page in
  the tile on it; a system or pit unseen for 7 days decays, a tree hole empty for 30 days too. The AI voles hide in
  the tunnels and (on the AI host) dig burrows; the AI coyotes dig for buried voles. 2026-11-04: the soil is carved
  (a distance field meshed in sparse chunks in a worker, `digCarve.js`, `digMesh.js`): loops, crossings, chambers and
  pits breaking into tunnels are one surface, a mouth is the ground running into the wall, two diggers' tunnels that
  meet join, the caps raised to 5,000 nodes. Roots hang from the ceilings under the grass, the herbs (soap plant's
  bulb, blue dicks' corm), the shrubs and the oaks; E eats them, F pulls a herb down (the `pull` event, per tile and
  season). The dig goes the way the orbit camera looks (2026-11-05): the view up over the body digs down, to nearly
  straight down, low digs up, round steers; with Q held ↑ / ↓ angle it up or down (2026-11-06); dens on 1 underground, dug over time, overlapping ones one room (2026-11-06); every room a low wide chamber with lumpy walls, its floor walked freely (2026-11-27, `client/src/digRoom.js`). Next: the chamber seen by a second player and at the real rate; the AI walking a room's floor; the AI digging dens; the AI voles eating roots and pulling plants; roots that slow a dig; the vole's body lit by the dirt; the animals and bodies shared so another player's
  vole is seen in the tunnel; a server check that a dig is near its digger.
- Multiplayer, designed 2026-11-01 (`docs/multiplayer.md`, from Aaron's spec): the title on stars, the earth
  rising as a crescent, the sign-in (username and password, Discord; Google and Apple greyed until their
  keys exist), the lit earth with a dot per built tile and a list of the places in view sorted by how many
  players are in each, friends and groups, the chat, going somewhere together (the joiners arrive in spirit
  form above and behind the picker), video and audio last. The hub beside `server.py` with SQLite;
  positions relayed to group members in the same tile and persisted nowhere; a place is a tile. Lanes in
  order: the title and the earth, the hub, the social screen, group travel, video and audio.
  Lane 1 landed 2026-11-01 (`client/src/title.js`: the title on stars, the crescent, the lit earth with the dots
  and the list, a stub hub behind `?hub=stub`; the card screen behind `?cards=1` until the earth is signed off).
  The hub (lane 2) is built (2026-11-01, branch claude/mp-hub-54b819): `ws.py` shared by the game and the
  hub, `hub.py` (accounts, recovery codes, Discord when its keys exist, sessions, friends, blocks, groups,
  group chat, presence, rooms, counts, the position relay, invites), `tests/test_hub.py`. The social screen
  (lane 3) is built (2026-11-01, branch claude/optimistic-margulis-d0e20d): `account.js` (the sign-in modal,
  sign-up with recovery codes, recovery, Explore with no hub), `social.js` (the avatars row and the list: search,
  requests, friends, groups, the wisp avatar from the id), `chat.js` (the input and the fading pane: group and
  tile chat), `multiplayer.js` (the hookup; the title's counts from the real hub), the greyed Video and Audio
  toggles. Lane 4 (group travel) is built (2026-11-02, branch claude/epic-ritchie-24d56d): a choice of place by a
  player in a group asks the group along (the dialog on the earth and over the HUD, Join · Not now), the joiner's
  world built and entered by itself, the arrival 6 m above and 10 m behind the picker from the relayed position
  (`arrival.js` follow), the room joined at the world's entry and left on a switch, the spirit's position to the
  group at 5 Hz and kept nowhere, the picker's chat pane saying who joined and who declined. The group's players
  are seen (2026-11-02, `client/src/players.js`): each member in the same tile as a spirit wisp in their avatar's
  colours gliding between the relayed samples with their name over it within 60 m (a small wisp over the body of a
  member in a body), a dot in their hue on the mini-map pinned at the rim when beyond it, and off screen their
  avatar at the screen's edge nearest them with the distance, as the herd marks place a herd member. The animals are shared
  (2026-11-02, `client/src/animalNet.js`, `docs/multiplayer.md` "Shared animals"): one page per world runs them for
  everyone and streams them at 4 Hz under a 24 KB/s cap, the others mirror the stream through the same draw and leg
  engine, kills and flushes are ordered events, a mirror's catch is confirmed by the host, and the next page takes
  over when the host leaves. The group's members in a body are drawn as their animals (the same pool, legs and
  draw), named over the body. The home screen is redesigned (2026-11-04, branch claude/home-map; docs/decisions.md):
  the places on the left with a search box (Photon, any place on earth) and two sorts ("Most Active (global)", then
  "(visible)" once the player moves the earth), the social panel on the right, the earth as OpenStreetMap's map from
  OpenFreeMap's vector tiles draped on the globe down to a few hundred metres, a choice flying to 10,000 ft with the
  tile outlined and a card naming its players, a loading bar with Invite (groups or people: `place` takes `to`) and
  Start, each player starting on their own and a joiner arriving behind and above the inviter whether or not the
  inviter has entered. Next: lane 5 (video and audio over WebRTC, signalling through the hub); the players on

  draw), named over the body. Voice and video (lane 5) are built (2026-11-04, branch claude/voice-video-a2143c,
  `client/src/voice.js`): the controls row beside the menu button (sound, then the microphone and the camera, which
  show only while another group member is in the same world), a WebRTC mesh between the group's members in the tile
  with the hub relaying the signalling, each voice panned at the member's wisp or body through the soundscape's volume
  and mute, a speaking dot on the name and a ring on the edge avatar, each camera a small tile over the member (or in
  their edge avatar) and a self-view in the row; public STUN, TURN from env when Aaron sets one up (the TURN section in
  `docs/multiplayer.md`). The menu under the X (2026-11-04, the same branch): Settings (the old right-hand panel, Perceives
  removed) and Exit to main screen (back to the earth, signed in still); the data panel on the right under the
  mini-map in smaller type. Next: TURN set up on the public hub (some NATs fail without it); MediaPipe cut-out figures in
  place of the tiles; an SFU (LiveKit) past about six; a push-to-talk key. Who sees whom (2026-11-06, Aaron widened
  the rule; `docs/multiplayer.md` "Who sees whom"): a world is a tile and a season; spirits are public within it (a
  stranger's wisp with their name within 30 m), the group sees each other in any form with the embody and leave seen,
  strangers in a body stay unseen; `tools/mp/visibility.mjs` checks every case both ways with three headless pages.
  Next there: a stranger's body drawn as an ordinary animal through the shared-animals stream; the stream's rate under many players
  and the far fliers' detail; Discord needs Aaron's application registered; Google and Apple their keys.

## Then

- Detail at every scale (2026-10-28, docs/decisions.md "detail at every scale"): done, one body-scale number
  (bodyScale.js) drives the body-scaled grass ring, the litter ring, the micro-relief patch with its 20 cm octave, the
  leaf level and the leaf shimmer; the lidar micro raster (4 m: intensity, roughness about the DEM, low vegetation)
  conditions the bumps on the lidar tiles. Open: the gray squirrel's own control has no body-scaled hooks beyond the leaf
  level and the smell (2026-10-29); the leaf level does not cover chamise or bare-twig textures; a mid-scale (fox, coyote) is the
  least served, its ring at half density; the DEM-only Yosemite tile has no roughness to condition on. The HUD's
  abilities row and the smell sense (scent.js) landed the same day. The rig (2026-10-29): a turning deer steps and its
  body follows the legs; the same day its spine bends into the turn (the head faces where it is going, the hips come
  round behind), the head leads, and the legs step sideways round a standing turn and arc on a curve (docs/decisions.md);
  next in the rig, in order: the Walk backwards on S, a trot, leg length to the slope, an alert pose of its own, a true
  sideways-step clip if the turned swing is not enough; the fox, coyote, lion and bear step round their turns the same way on the
  part rig (2026-10-30: they left the part rig for the leg engine, docs/movement.md "The legs"; the rabbits followed
  on its half-bound, 2026-11-02; next on the engine: the vole's and ground squirrel's bound and the ground birds' walk,
  the deer where its clips run out,
  the numbers tuned by eye), and the same day every other walker in its order's way (the rodents' fore-foot hops, the birds' steps in
  place with the head leading, the lizard's C-bend; 2026-10-29); the mini-map shows the 800 m round the player and a
  click opens the full tile (2026-10-29); the crown wave loosens in a strong wind and the limbs flex
  downwind with the near trunks, and the near shadows move with them (2026-10-29); every body cruises on W and sprints on Shift with a
  species-sized legs meter (2026-10-29); docs/movement.md and the locomotion layer (library tree,
  pipeline/locomotion.py, tile locomotion.json, client/src/locomotion.js) say how every species moves from its taxon
  and body (2026-10-29); next: the part rig's spine bend, the AI's gaits from the Froude bands, the templates for
  snakes, frogs, fish, bats and arthropods; "scented" on the hunt panel and the leaf level to
  15 m for a deer (24 for the smallest) on 2026-10-29. Next: the greyed abilities one by one (dig, pounce, carry, swim,
  climb, call, mark, den, display); the prey's nose landed 2026-10-29 (animals.js noticeAt: the wind decides how far an
  animal smells the player). Open: no wind between AI animals (an AI lion's prey notices it at detects, as before).
  The player's own senses as indicators (2026-10-29, docs/decisions.md "the eyes and the ears" and "the sniff"):
  sight.js lights a predator or prey the camera has in sight in its rarity colour for a 5 s hold (a chance per second by
  distance, motion and a line test through the ground, the near trees and shrubs and the canopy raster), and throbs one
  that has the player in sight; soundCues.js rings a heard one on the screen at its point, or at the nearest edge;
  scent.js draws a scent only when new (it fades in and away) or while the player sniffs (L, the slot, or the
  canids' and the lion's E), every strand with its label. Open: the chance's numbers are first guesses to tune
  (sight.js RATE, STILL..BOLT, SEES_K); one colour for "spotted" and "it sees you" (the throb tells them apart); the
  fliers' sight untried; the sniff slot untried with the pointer; a carcass's "dead" label unseen. A predator's eyes,
  the quarry and the dive (2026-11-06, docs/decisions.md "a predator's eyes, the selected quarry and the dive"): the
  player's prey seen to 600 m by the line of sight alone and lit in its colour (a dot far off), Tab or a click selects
  one (a ring under it), and a hunting bird above it dives (Q) at it; the prey may see it coming and run its own escape;
  works from a mirror page. Since 2026-11-11 every bird has a free dive on the same key with no prey needed (the
  fall's speed from the taxonomy tree, the wings tucked, streaks at the edges of the view: docs/movement.md "The
  dive", decisions "Every bird dives"). Open: the raven and the ground predators have no stoop at prey (a lion's rush at a selection would
  be the next); the ground squirrels, tree squirrels and quail are not killable yet, so no dive is offered at them (nor
  at the Serengeti's hyraxes and lapwings, on those kin); the Serengeti has no predation pairs (pipeline DIET is North
  American), and its stand-in raptors on the vulture's flight (the tawny eagle) have no catch reach; the chase camera
  trails a stoop far behind the bird; the vole's escape (a run along its runway) rarely beats a stoop. Then the same day
  (decisions "the hunt's strikes, keys for the moves, and the spirit's targets"): the movement slots gone (the keys in the
  strip), the walkers' strikes with health bars and cooldowns (cats bite, swipe, pounce; the rest bite and lunge), the
  host deciding every hit, the dive from far away, and the spirit's targets, chips that fly it there, and Embody. Open:
  the numbers want playing (cooldowns, the 18% fight-back, the regeneration); no strikes for the raven, the squirrel, the
  woodpecker or the bird's dive; ground squirrels, tree squirrels and quail not killable. The forager's food
  (2026-11-01, docs/decisions.md "the forager's food glows", client/src/forage.js): for a body with forage rows this
  season the herbs, the shrub impostors, the near 3D shrubs and the sward under the nose glow warm within the body's
  radius (a deer 22 m, a vole 3), brighter hungry and for the part in season, and the food plants are scents (0.35 of
  the species' reach, drawn as the animals' are, three plant slots beside the six animals); the act slot lights "ready"
  at a named plant. The fruit of the woody plants (2026-11-04, fruit.js) is drawn and glows near the body for a body
  that eats it. Open: the trees' browse and the emergents do not glow; no part-of-plant mask on the herb
  pictures; a lit sward round the body rather than a pool under the nose; a forager in flight.

- Geology and soils step done 2026-10-24 (Macrostrat/SGMC lithology at 1:750k, SSURGO
  texture, fragments and depth to bedrock; client rasters and an outcrop likelihood).
  Outcrops and boulders placed from it in the client 2026-10-25 (rocks.js), with grass,
  shrubs, impostors and placed plants thinned on outcrop cells so the rocks show from
  the air, in strips along the strike with brush between; the rock detail texture's
  repeat broken by a second turned copy. Next: jagged fin edges and jointed granite;
  strike from the geology polygons; gravel and dirt detail blended from the soils raster.

- Choose licences (code, assets and species parameters, spec), add LICENSE and a short
  CONTRIBUTING with the contribution paths; set up the public repository.

- Decide state flow between season-worlds before the first persistent state is built
  (open question in the decision log).
- Get a licensing read on density surfaces derived from CC BY-NC mammal records
  before any paid product (open question in the decision log).

- ~~First animals with behaviour from the activity calendar; perception matrix decides
  who is rendered for whom.~~ done: twenty species with behaviour, the detection matrix, hunts and kills (2026-10-28).
- Competitors for the acorn stash (squirrels, other ravens) and cache recovery in the
  winter world.
- Species density surfaces from CWHR habitat suitability; then the +10-year delta.
- Erase masked landforms from the DEM (vegetation backfill is done; terrain is not).
- Hand-drawn mask polygons in the viewer (mining scars, ditches, terraces) and
  appending viewer edits to the manifest's `edits` log.
- Ground-truth the footprint mask on foot with the viewer on a phone.
- Neighbouring tiles side by side in the viewer and client. (A tile at any whole-kilometre origin builds since 2026-10-29: the re-centred Yosemite
  tile utm11n_267_4175 holds the valley from El Capitan meadow to Half Dome; the first stitch is the next step.)
- ~~World selection in the client (where, when, who) as the opening screen~~ done overnight.
- Test the Unreal import on a real install.

## Parked (in the brief, not started)

- Federation protocol between nodes.
- Crowdfunding, matching pool, invites.
- CARE-aligned governance for community-held knowledge.
- Insect scale and the full progressive LOD system.
- ~~Pre-dam channel reconstruction~~ first pass 2026-10-25: build step `rewild_hydro` takes out
  reservoirs and dammed stock ponds (30 in the home tile, 53.9 ha, Patterson Lake and Indian Creek
  Reservoir the largest; 41 in Placerville, 15.1 ha), carves the restored channel through each bed,
  exports creek depth with pools and riffles from the DEM profile (`depthAt()` in water.js) and a
  rewilded-bed mask. Still open: the beds keep the photo's water and no vegetation until the erase
  and vegetation read the mask; the dams stay in the terrain; the squirrel still uses its own
  notional creek depth.
- Sound.
