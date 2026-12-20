import * as THREE from 'three';
import { mulberry32, SPECIES as PLANTS } from './trees.js';
import { hash } from './vegetation.js';
import { addCaster, removeCaster } from './shadows.js';
import { seasonOfDate, parseDate } from './season.js';
import { uniforms as atmo } from './atmosphere.js';
import { fieldGuide } from './fieldguide.js';
import { scentCarry } from './wind.js';
import * as Hood from './hood.js';   // a hooded snake's display (snUpdate; the drawn hood eased per page)
import { LegsPool } from './legs.js';   // the quadrupeds' leg engine (gait.js; docs/movement.md "The legs")
import { NF, F, FL_AIR, FL_GM, FL_BURIED, FL_HIDDEN, FL_DEAD } from './animalNet.js';
import { MOVES, bodyOf, maxHp, damage, reachOf, movesFor, venomous, REGEN, REGEN_DELAY, FIGHT_K, FIGHT_P } from './strikes.js';   // the hunt's strikes: health and damage from the bodies (hurt)   // the shared animals' stream (the mirror below)
import { buildSquirrel, buildWoodpecker, buildRaven, buildDeer, buildQuail, buildJay, buildHawk, buildVulture, buildStellersJay,
  buildDeerBuck, buildFox, buildCoyote, buildCougar, buildRabbit, buildVole, buildJackrabbit, buildTurkey, buildGroundSquirrel, buildLizard, buildBear, buildMountainQuail,
  animalMaterial, animalDepthMaterial, planarShadowMaterial, loadDeerMesh, loadSquirrelMesh, loadQuailMesh, loadJayMesh, driveClips, makeClipState, DEER_DRIVE, turnFollow, bendOf, PART_TURN,
  loadStellersJayMesh, loadRedtailMesh, loadVultureMesh, loadDeerBuckMesh, loadFoxMesh, loadCoyoteMesh, loadCougarMesh,
  loadRabbitMesh, loadJackrabbitMesh, loadVoleMesh, loadRavenGroundMesh, loadTurkeyMesh, loadGroundSquirrelMesh, loadLizardMesh, loadBearMesh,
  loadMountainQuailMesh, RAVEN_GROUND, hasAnim2, antlerState, SEASON_MONTH, eatTurn,
  loadElkBullMesh, loadElkCowMesh, loadBobcatMesh, loadOtterMesh, loadHareMesh, loadDouglasSquirrelMesh, loadChipmunkMesh, loadDeerMouseMesh,
  loadWrenMesh, loadGrayJayMesh, loadChickadeeMesh, loadOwlMesh, loadKingfisherMesh, loadEagleMesh, loadCrowGroundMesh, CROW_GROUND,
  loadHeronMesh, loadMerganserMesh, loadSalamanderMesh, loadEnsatinaMesh, scaledModel, buildSlug,
  loadRobinMesh, loadStarlingMesh, loadVariedThrushMesh, loadJuncoMesh, loadKingletMesh, loadFlycatcherMesh, loadScreechOwlMesh, loadSawWhetOwlMesh,
  loadOspreyMesh, loadSharpShinnedMesh, loadMerlinMesh, loadGlaucousGullMesh, loadCaliforniaGullMesh, loadWesternGullMesh, loadMallardMesh,
  loadGrouseMesh, loadMarmotMesh, loadYellowPineChipmunkMesh, loadShrewMesh, loadToadMesh, loadFrogMesh, buildHairyWoodpecker,
  loadFaunaModel, faunaTemplate } from './animalModels.js';
import { heroPool } from './hero.js';   // the hero tier: a species' textured near tiers when client/assets/hero lists it
import { depthAt as waterDepthAt } from './water.js';
import { segmentWings } from './birdWing.js';
import { activeSkeins, birdIn } from './skeinPlan.js';   // migration skeins (skeinUpdate)
import { HerdFields, FCELL, FEAR_R_ALARM, FEAR_R_KILL } from './herdField.js';   // the herds' stigmergy fields (herdPass, herdSteer)
import { groundUniforms } from './terrain.js';
import { loadImageData } from './tilepackage.js';   // the tile's forage score for the fields (makeFields)   // the ground data texture: game trails painted into its spare band (paintTrails)   // the stand-in birds' own wings (ownWings)
import { ACT as ACTIVITY, parseDoing, say, familyOf, STATIC_ARCHETYPE, BIRD_FAMILIES } from './activities.js';   // what an animal is doing: one vocabulary (doing, activity)

// Ambient animals: the first step toward "many of each species always present" (docs/brief.md,
// Direction; roadmap visual pass step 6 "Life"). Western gray squirrels, acorn woodpeckers, other
// common ravens and black-tailed deer, each a procedural low-poly model (animalModels.js) drawn as
// one InstancedMesh, posed in the vertex shader from a per-instance vec4.
//
// Population is deterministic per 30 m habitat cell, like the vegetation: a cell's hash against an
// expected count from habitat suitability (class and tree canopy, woodland edges), a weak prior from
// the tile's CC0 / CC BY occurrence records within ~500 m (client.species_prior), and the season.
// Only cells within LIVE_R of the player hold animals; the set is rebuilt when the player has moved
// REBUILD_MOVE m, and an animal that stays in the set keeps its state. Behaviour is a small state
// machine per animal, anchored on the oaks the vegetation placed (veg.oaks). Only species the
// player's species perceives are created (tile.perception.perceives[observer]); setObserver(code)
// switches.
//
// Life seen from the air (a raven at 30-150 m): birds in flight are what a real raven notices, so
// there are flocks and flights. California quail coveys run across openings and burst into a short
// whirring flight when the raven passes low (or a hawk stoops at them, or now and then by
// themselves); scrub-jay groups hop tree to tree through the oaks; woodpeckers make long undulating
// flights between granaries 50-150 m apart; red-tailed hawks soar 100-250 m up with an occasional
// stoop; turkey vultures teeter in slow circles and long glides; Steller's jays work up through the pines
// branch by branch in small groups and glide down to the next tree. Birds in flight are drawn up to 1.6x
// their size with distance (true size within 30 m, 1.6x beyond 100 m) so they stay a few pixels
// wide; ground animals stay true scale. Deer move in herds of 3-6 that leave cover for open savanna
// at dawn and dusk and walk in file. Hawks and vultures are not tied to 30 m cells but to coarse
// territory cells (one bird per cell at most, at least one of each within the live radius).
// Turkey vulture is not in the tile's species list or perception matrix yet: it is a visual only,
// seen by every observer (VISUAL_ONLY) until the pipeline adds it.
//
// Shadows: animals receive the cascaded sun shadows through patchLambert. To cast, every species'
// InstancedMesh is registered with shadows.js addCaster on the near cascade (the only one
// re-rendered every frame, so the shadows move with the animals; it is off above ~110 m camera
// height), drawn with its customDepthMaterial (animalDepthMaterial: the same part animation, so a
// wingbeat's shadow beats). Deer also keep a planar shadow: the posed model projected onto the
// plane through its feet along the sun, which works at any height and gives the long dawn and dusk
// shadows that make a herd readable from the air; it fades out inside cascade 0's map, where the
// real shadow is drawn, so the ground under a near deer is not darkened twice.
//
// Mammals (2026-10-25): gray foxes along woodland and chaparral edges, coyotes (alone or a pair) on grassland and
// savanna, brush rabbits at brush edges, California voles on their runways in the grass and a mountain lion (one
// adult, or a mother with one or two young, per coarse territory cell; at most one group in the live set) in oak
// and chaparral. Foxes, rabbits and the lion are about at dawn, dusk and night and bedded (in a form, for the rabbit)
// through the day; coyotes at dawn and dusk; voles at any hour. Each walks, trots (the drawn quadrupeds also gallop:
// the gait selector, aAnim2.w), stands alert, sniffs and forages, and reacts to a low player: foxes and coyotes trot
// off at 30-40 m (a fox may climb a leaning oak), the lion slinks away at 50 m, rabbits freeze at ~22 m and bolt for
// cover inside ~9 m, voles dash down the runway and hide. Rabbits are drawn within 120 m of the eye, voles within 40 m
// of a camera under 10 m above the ground (and only think there). Bucks (their own species slot, BK, sharing the code
// and the herds) are one in three or four of the herd's followers; their antlers follow the date (antlers()).
// Black-tailed jackrabbits (2026-10-25; jkUpdate): alone or in twos on open grassland, savanna and pasture and in
// sparse chaparral, hunched in a form by day (beside a shrub when the near set has one, else in the grass); out at
// dawn, dusk and night to feed in short hops with head dips, sitting up now and then and loping on in 1-3 m bounds.
// A low player within ~30 m: it freezes, ears up, then bolts in a zigzag at ~14 m/s, bounds to ~6 m, swinging
// 30-60 degrees off its line every 2-4 bounds. Drawn within 250 m of the eye (lod 12 / 40 m). Until the tile's
// species step has run with the jackrabbit in pipeline/species_data.py, it is seen by everyone (PENDING).
//
// Wild turkeys, California ground squirrels and western fence lizards (2026-10-26; tkUpdate, gsUpdate, lzUpdate):
// turkeys in flocks of 6-15 in oak woodland and savanna, walking and foraging together (pecking, scratching), flushing
// into a short heavy flight up into an oak from a raven within 15 m or a squirrel within 8 m, and roosting in the oaks
// after dusk (on a limb of the drawn wood, else out of sight in the crown). Ground squirrels in colonies of 4-12 round
// a cluster of burrow mouths (dark discs in a ring of bare dirt) in grassland and open savanna, March to November by
// day: one sentinel bolt upright at a time, the rest feeding low; a raven or hawk within 25 m, or a player within
// 10 m, sends them all running down the burrows, to come up again 20-40 s after it has gone. Fence lizards on rock
// tops (rocks.js, read only: the drawn close tiers), the bottom 1.5 m of oak and pine trunks (perch.js: the drawn
// bark, the instance oriented onto it) and the open ground beside them, March to October by day when the air is 15 C
// or more: basking flat, alert with head flicks, the males doing push-up bouts every 10-30 s; a player within 2 m
// sends one in a dash into a crack or round the trunk, gone for 30 s. Drawn and thought within 25 m of the eye.
//
// American black bear (2026-10-28; the Yosemite tile; mmUpdate with the lion and the canids): one adult, or a sow with
// one or two cubs, per coarse territory cell (spawnBear, as the lion), its home in conifer or mixed forest, riparian
// woodland or chaparral at 1,000 m and above, or in oak woodland from 800 m in fall (acorns); at most one group in the
// live set; few in winter (denned). About at dawn and dusk, all day in fall (hyperphagia), bedded through the summer
// midday at the foot of a tree. It ambles, stops to sniff and dig with its head down for long spells, walks to an oak
// in fall to feed under it, and comes to carrion within 300 m and feeds there a minute. It hunts nothing here and
// flees from nothing: a low player inside 8 m gets a short bluff charge or a hard stare, head up.
//
// Mountain quail (2026-10-28; the Yosemite tile): the California quail's covey machinery (coveyUpdate, flushCovey,
// quUpdate; each covey carries its species, g.sp) on its own coveys (this.mcoveys, so sound.js's California quail
// clucks and "chi-ca-go" stay with the California quail's this.coveys). Coveys of 6-12 (pairs in spring) in chaparral,
// brushy forest edges and the shrubby understory of mixed and conifer forest from 600 m to 3,000 m (down to 2,000 m at
// most in winter: they walk below the snow), so absent from the foothill tiles but for their highest brush. Hours as
// the California quail's. The covey runs across openings and flushes on whirring wings from a low player, a stooping
// hawk or an AI hunter (threat()), gliding downhill into brush (flushCovey picks a landing in chaparral or forest).
//
// Events (for sound.js): on(type, fn) / off(type, fn). 'flush' { group, x, y, z, n, cause, species, covey } when a
// quail covey bursts up (x, y, z: where it takes off; cause 'raven', 'hawk', 'self' or 'debug'; group is null for a
// mountain quail covey, whose assembly call is not the California quail's: covey and species say which it was);
// 'stoop' { animal, x, y, z, target } when a red-tailed hawk tips into a stoop.
//
// Acorn game v2 (acorns.js, docs/game-acorn-stash.md): while a game runs, woodpeckers, squirrels and ravens are
// collectors. They take acorns from the game's supply (the same acorns as the player, claimed so two animals do
// not head for one) and store them through the game's events: woodpecker families fly to oaks within ~150 m of
// their granary, pick an acorn, carry it back and hammer it in (deposit); a squirrel picks one under an oak, runs
// it up to 30 m off and buries it (bury), and now and then digs one up and eats it (dig); ravens glide down for a
// ground acorn now and then and cache it under a shrub (bury, kind 'cache'). The existing motions carry it out;
// the acorn rides at the bill or mouth (carryPoint: the head part's rotation on the CPU). Acorn searches are
// capped at SEARCHES per frame. Woodpeckers come in both sexes: the female is her own slot (WF), as bucks are.
//
// Acorn game v4 (docs/game-acorn-stash.md, "v4: defence and pilfering"): stores get robbed and defended. A woodpecker
// family goes out gathering together in cycles (famAway: AWAY.out of every AWAY.cycle game seconds, phased per
// granary from the shared world clock, so every browser sees the same family away at the same time) and is home in
// between. A raider at a granary (raider(): the player through acorns.js, a scrub-jay or Steller's jay, a squirrel up
// the trunk) is a threat; a family with members within DEFEND_R m of its granary rallies (the 'rally' event, sound.js
// gives the waka), and one or two of them fly at the raider and dive through it (W_MOB) until one hits: the raid is
// interrupted or the acorn dropped (acorns.js 'mob') and the raider is driven off. A raid comes free only when no
// family member is within RAID_GUARD_R m of the hole. Squirrels guard their buried acorns weakly: one whose cache is
// dug up by someone else while it is within GUARD.notice m runs to the spot, and chases the thief if it gets within
// GUARD.chase m of it (sqGuard). AI squirrels now and then keep a pilfered acorn and bury it again; ravens glide down to
// dig up someone else's cache (less often than they forage) and cache it again; jays on the ground dig one up and eat
// it, and jays and squirrels raid granaries.

//
// The spirit (spirit.js, 2026-10-26): the player starts as a wisp that every animal here is blind to (observer 'spirit':
// it perceives everything, and update() hands the animals' reactions a player position far off, so nothing flushes,
// freezes or climbs from it). Touching any animal (2026-10-26: every species, PLAYABLE; the raven, squirrel and
// woodpecker have their own controls, the rest groundControl.js and flierControl.js) puts the player in that
// body: playableNear finds the one in reach, take(id) lifts it out of the population (held: rebuilds do not respawn it,
// so there is no double) and hands back where and how it was (info), and release(id, where) puts it back where the
// player leaves it, in a state its own behaviour carries on from (on the ground, the bark or a limb, or in the air),
// kept through rebuilds while it stays within reach of the player (freed) even if its home cell is out of the set.

const TERRAIN_SPACING = 10;   // terrain.js default vertex spacing (main.js builds it with the defaults)
const LIVE_R = 400, REBUILD_MOVE = 100, NEAR_R = 150, TAG_R = 40, TAG_MAX = 6, BUCKET = 30;
// Drawn meshes (DRAWN below): the deer (a CC0 download, tools/build_deer.py) and the scrub-jay, quail,
// squirrel, Steller's jay, red-tailed hawk and turkey vulture (Meshy previews, tools/build_scrubjay.py,
// build_quail.py, build_squirrel.py, build_stellersjay.py, build_redtail.py, build_vulture.py) are drawn from a
// GLB in three tiers by distance from the eye: lod0 within lod[0] m, lod1 within lod[1] m, lod2 beyond. The
// procedural model (animalModels.js build*) still holds every animal's matrix and pose and is drawn instead
// until the GLB has loaded, if it fails to load, or with ?<param>=proc (?deer=proc, ?squirrel=proc,
// ?quail=proc, ?jay=proc, ?stjay=proc, ?hawk=proc, ?vulture=proc, ?fox=proc, ?coyote=proc, ?rabbit=proc, ?jackrabbit=proc, ?vole=proc,
// ?lion=proc or ?cougar=proc, ?buck=proc (?deer=proc covers the buck too), ?turkey=proc, ?gsquirrel=proc, ?lizard=proc, ?bear=proc,
// ?mquail=proc;
// ?animals=proc for all) for A/B; live:
// __we.animals.setMesh('quail', false) (and
// __we.animals.deerMesh = false as before). __we.animals.lodForce.quail = 0/1/2 pins every quail to one tier
// (deerLodForce still works). The drawn birds and squirrel take a second per-instance vec4 (aAnim2, see
// animalModels.js rig templates), filled here per animal: wing bow and tail spread for birds, leg splay and
// a lagged tail-tip flick for the squirrel, and the colour variant (female quail).
// Ravens are drawn by two models (DRAWN[RV].hybrid): in the air the procedural flying raven (buildRaven), on the ground
// or perched (standing, walking, hopping, pecking, caching) the ground raven (raven_ground.glb, loadRavenGroundMesh; its
// three tiers within 15 / 50 m / beyond). The swap is at touchdown (the end of a glide) and at take-off (leaving
// R_PERCH): same position and heading, and the flying model is drawn RAVEN_LIFT higher along its own up axis so its body
// is where the ground model's body is (the two origins differ: the ground raven stands on its feet, its body 0.21 m up;
// the procedural raven's body is 0.09 m above its origin). On touchdown the ground raven's folded wings settle (a flick
// dying away); before take-off they lift and open, and the flying model starts half unfolded. On the ground ravens
// walk (legs alternate) and hop (legs together, aAnim2.z), glance about (head yaw, aAnim2.y), flick their wings
// (aAnim2.x), peck, and now and then walk or hop to a shrub to cache. ?ravenground=proc draws the procedural raven
// throughout (A/B); live: __we.animals.setMesh('raven', false); __we.animals.lodForce.raven = 0/1/2 pins the tier;
// __we.animals.ravenCache() sends the nearest raven on the ground to cache beside a shrub.
const LOD_R2 = 250 * 250;   // ground animals farther than this from the eye think on alternate frames (with the summed dt)
const FLY_NEAR = 30, FLY_FAR = 100, FLY_GROW = 0.6;   // birds in flight: true size within FLY_NEAR m of the eye, 1.6x beyond FLY_FAR
const VISUAL_ONLY = new Set(['cathartes_aura']);     // not in the species list or perception matrix yet: seen by everyone
// in pipeline/species_data.py but maybe not yet in this tile's package (run its species step): seen by everyone until
// the tile's perception matrix names it, then as the matrix says
const PENDING = new Set(['lepus_californicus', 'meleagris_gallopavo', 'otospermophilus_beecheyi', 'sceloporus_occidentalis', 'ursus_americanus',
  'oreortyx_pictus']);
const TAU = Math.PI * 2;
const CLING_PITCH = -1.72;   // a clinging woodpecker: nose up, tipped just past vertical so the tail braces on the bark

// FNV-1a over the oak id with the acorn game's stash salt: the same "one oak in eight has a stash
// hole" rule as acorns.js oakInfo(), so woodpecker granaries are the acorn game's stash trees.
function seedOf(str, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export const isStashTree = oak => oak.cls !== 'sapling' && mulberry32(seedOf(oak.id, 0x57a5))() < 1 / 8;   // snags are real granaries; saplings are not

// Suitability by habitat class (pipeline/habitat.py codes): 1 oak woodland, 2 conifer, 3 mixed,
// 4 chaparral, 5 grassland, 6 riparian, 7 water, 8 barren, 9 human (rewilded: treat as grassland).
const SUIT = {
  sciurus_griseus:         { 1: 1, 2: 0.45, 3: 0.9, 4: 0.1, 5: 0.2, 6: 0.75, 9: 0.15 },
  melanerpes_formicivorus: { 1: 1, 2: 0.2, 3: 0.7, 4: 0.05, 5: 0.35, 6: 0.6, 9: 0.3 },
  corvus_corax:            { 1: 0.6, 2: 0.45, 3: 0.55, 4: 0.5, 5: 0.6, 6: 0.6, 7: 0.4, 8: 0.6, 9: 0.6 },
  odocoileus_hemionus:     { 1: 0.8, 2: 0.3, 3: 0.5, 4: 0.35, 5: 0.7, 6: 1, 9: 0.6 },
  callipepla_californica:  { 1: 0.6, 3: 0.3, 4: 0.75, 5: 0.85, 6: 0.7, 9: 0.8 },
  aphelocoma_californica:  { 1: 1, 2: 0.15, 3: 0.8, 4: 0.45, 5: 0.15, 6: 0.8, 9: 0.3 },
  cyanocitta_stelleri:     { 2: 1, 3: 0.7, 6: 0.2 },   // conifer and mixed forest (sound.js uses the same weights)
  urocyon_cinereoargenteus: { 1: 1, 2: 0.3, 3: 0.8, 4: 0.9, 5: 0.25, 6: 0.8, 9: 0.4 },   // woodland and chaparral, edges (below)
  canis_latrans:            { 1: 0.6, 2: 0.15, 3: 0.3, 4: 0.5, 5: 1, 6: 0.5, 8: 0.3, 9: 0.8 },   // grassland and savanna
  sylvilagus_bachmani:      { 1: 0.5, 3: 0.4, 4: 1, 5: 0.35, 6: 0.8, 9: 0.3 },   // brush; times the brush-edge factor
  lepus_californicus:       { 1: 0.45, 3: 0.05, 4: 0.25, 5: 1, 6: 0.15, 8: 0.3, 9: 0.9 },   // open ground; times openness (canopy)
  microtus_californicus:    { 1: 0.35, 4: 0.1, 5: 1, 6: 0.5, 9: 0.6 },   // grass
  puma_concolor:            { 1: 1, 2: 0.4, 3: 0.7, 4: 0.9, 6: 0.6 },   // a territory's home: oak and chaparral
  meleagris_gallopavo:      { 1: 1, 2: 0.15, 3: 0.6, 4: 0.15, 5: 0.45, 6: 0.7, 9: 0.5 },   // oak woodland and savanna; times some trees
  otospermophilus_beecheyi: { 1: 0.6, 4: 0.2, 5: 1, 6: 0.3, 8: 0.3, 9: 0.9 },   // grass and open savanna; times openness
  sceloporus_occidentalis:  { 1: 1, 2: 0.5, 3: 0.8, 4: 0.9, 5: 0.5, 6: 0.4, 8: 0.8, 9: 0.8 },   // times rock and trunks (spawnCell)
  ursus_americanus:         { 1: 1, 2: 1, 3: 1, 4: 1, 6: 1 },   // a territory's home (bearHome: forest and chaparral from 1,000 m; oak in fall)
  oreortyx_pictus:          { 1: 0.35, 2: 0.5, 3: 0.8, 4: 1, 5: 0.1, 6: 0.55, 8: 0.15 },   // mountain chaparral, brushy edges, forest understory; 600-3,000 m (rebuild)
  // the Hoh rain forest batch (2026-11-05; see HOH below for the per-species spawn rules)
  cervus_canadensis:        { 1: 0.5, 2: 0.35, 3: 0.6, 4: 0.3, 5: 1, 6: 1, 8: 0.2, 9: 0.8 },   // the river flats, meadows and open forest; a herd per cell (k)
  tamiasciurus_douglasii:   { 2: 1, 3: 0.85, 6: 0.45 },                     // conifer crowns (the cone crop); times tree cover
  troglodytes_pacificus:    { 2: 1, 3: 1, 6: 1, 4: 0.3 },                   // the forest floor's logs, roots and ferns
  perisoreus_canadensis:    { 2: 1, 3: 0.6, 6: 0.3 },                       // conifer forest, commoner up the slopes
  poecile_rufescens:        { 2: 1, 3: 1, 6: 0.7 },                         // conifer crowns, mixed flocks
  strix_varia:              { 2: 1, 3: 1, 6: 0.9 },                         // old forest near water; one per territory cell
  megaceryle_alcyon:        { 6: 1, 7: 1 },                                  // perches over streams and rivers (rebuild: near water)
  corvus_brachyrhynchos:    { 5: 1, 6: 1, 7: 0.6, 8: 0.6, 3: 0.4, 2: 0.15, 9: 1 },   // river bars, meadows and the forest's open edges
  lynx_rufus:               { 1: 0.8, 2: 0.6, 3: 0.9, 4: 0.9, 5: 0.6, 6: 0.9 },     // forest edges, meadows, clearings
  lontra_canadensis:        { 6: 1, 7: 1 },                                  // streams and rivers (rebuild: near water)
  lepus_americanus:         { 2: 0.7, 3: 1, 6: 1, 4: 0.8 },                 // dense understory (salal, huckleberry, young conifers)
  tamias_townsendii:        { 2: 0.8, 3: 1, 6: 0.8, 4: 0.6 },               // the forest floor and its logs
  peromyscus_maniculatus:   { 2: 1, 3: 1, 4: 0.8, 5: 0.6, 6: 1, 8: 0.3 },   // everywhere on the forest floor
  plethodon_vehiculum:      { 2: 1, 3: 1, 6: 0.8 },                         // moist forest floor under logs and moss
  ensatina_eschscholtzii:   { 2: 1, 3: 1, 6: 0.6, 4: 0.4 },                 // forest floor, drier than the red-backed's
  ariolimax_columbianus:    { 2: 1, 3: 1, 6: 1 },                           // the wet forest floor
  ardea_herodias:           { 6: 1, 7: 1, 5: 0.3 },                         // the shallows of rivers, streams and ponds (rebuild: water's edge)
  mergus_merganser:         { 6: 1, 7: 1 },                                  // rivers and big streams (rebuild: on water)
  // the second batch (2026-11-06)
  turdus_migratorius:       { 2: 0.6, 3: 1, 5: 1, 6: 1, 9: 1, 4: 0.5 },     // forest edges, meadows, river bars
  sturnus_vulgaris:         { 5: 1, 9: 1, 6: 0.5, 8: 0.4 },                  // open ground (few here: the tile's few records)
  ixoreus_naevius:          { 2: 1, 3: 1, 6: 0.9 },                          // the dark wet forest floor
  junco_hyemalis:           { 2: 0.8, 3: 1, 5: 0.8, 6: 0.9, 4: 0.8, 8: 0.5 }, // edges, clearings, the subalpine
  regulus_satrapa:          { 2: 1, 3: 0.8 },                                // conifer crowns
  empidonax_difficilis:     { 2: 1, 3: 1, 6: 1 },                            // shaded forest, streamsides
  megascops_kennicottii:    { 3: 1, 6: 1, 2: 0.6 },                          // riparian and mixed woods
  aegolius_acadicus:        { 2: 1, 3: 1, 6: 0.7 },
  leuconotopicus_villosus:  { 2: 1, 3: 1, 6: 0.9 },                          // trunks of the conifers and alders
  anas_platyrhynchos:       { 6: 1, 7: 1 },                                  // ponds, sloughs, quiet river edges (rebuild: on water)
  dendragapus_fuliginosus:  { 2: 1, 3: 0.8, 4: 0.6, 5: 0.5 },                // conifer forest and the subalpine edges (rebuild: elevation)
  marmota_olympus:          { 5: 1, 8: 0.8, 4: 0.4 },                        // subalpine meadows and talus (rebuild: elevation)
  tamias_amoenus:           { 2: 0.8, 3: 0.6, 4: 1, 5: 0.6, 8: 0.6 },        // open forest, brush and rock up high (rebuild: elevation)
  sorex_monticolus:         { 2: 1, 3: 1, 6: 1, 5: 0.7, 4: 0.7 },            // the damp floor, meadows
  anaxyrus_boreas:          { 2: 0.6, 3: 0.8, 5: 1, 6: 1, 4: 0.6, 8: 0.4 },  // meadows and forest near water
  rana_cascadae:            { 5: 1, 6: 1, 7: 0.6 },                          // subalpine ponds and wet meadows (rebuild: elevation, water)
};
// Expected individuals (or groups) per 30 m cell at suitability 1, and season multipliers.
const SEASON = {
  sciurus_griseus:         { fall: 1.25, winter: 0.8, spring: 1, summer: 0.9 },
  melanerpes_formicivorus: { fall: 1.2, winter: 1, spring: 1, summer: 0.9 },
  corvus_corax:            { fall: 1, winter: 1, spring: 1, summer: 1 },
  odocoileus_hemionus:     { fall: 1, winter: 1, spring: 1, summer: 1 },
  callipepla_californica:  { fall: 1.1, winter: 1, spring: 1.2, summer: 1 },
  aphelocoma_californica:  { fall: 1.2, winter: 1, spring: 0.9, summer: 0.9 },
  cyanocitta_stelleri:     { fall: 1.15, winter: 1.1, spring: 0.9, summer: 0.9 },
  urocyon_cinereoargenteus: { fall: 1.1, winter: 1, spring: 1, summer: 1 },
  canis_latrans:            { fall: 1, winter: 1, spring: 1, summer: 1 },
  sylvilagus_bachmani:      { fall: 0.9, winter: 0.85, spring: 1.1, summer: 1 },
  lepus_californicus:       { fall: 0.95, winter: 0.85, spring: 1.1, summer: 1.05 },   // leverets from late winter to summer
  microtus_californicus:    { fall: 0.8, winter: 1, spring: 1.3, summer: 0.8 },
  puma_concolor:            { fall: 1, winter: 1, spring: 1, summer: 1 },
  meleagris_gallopavo:      { fall: 1, winter: 1, spring: 1, summer: 1 },
  otospermophilus_beecheyi: { fall: 0.9, winter: 0, spring: 1, summer: 1 },   // below ground December to February
  sceloporus_occidentalis:  { fall: 1, winter: 0, spring: 1, summer: 1 },     // March to October (lzActive narrows fall)
  ursus_americanus:         { fall: 1, winter: 0.15, spring: 1, summer: 1 },  // denned December to March (a few out on warm days)
  oreortyx_pictus:          { fall: 1, winter: 0.9, spring: 1, summer: 1.1 },  // the winter coveys walk down below 2,000 m (rebuild)
  cervus_canadensis:        { fall: 1, winter: 1.2, spring: 1, summer: 0.8 },   // more on the valley floor in winter (the rebuild's elevation rule)
  tamiasciurus_douglasii:   { fall: 1.2, winter: 0.9, spring: 1, summer: 1 },
  troglodytes_pacificus:    { fall: 1, winter: 1, spring: 1.1, summer: 1 },
  perisoreus_canadensis:    { fall: 1, winter: 1.1, spring: 0.9, summer: 1 },
  poecile_rufescens:        { fall: 1.1, winter: 1.2, spring: 0.9, summer: 1 },
  strix_varia:              { fall: 1, winter: 1, spring: 1, summer: 1 },
  megaceryle_alcyon:        { fall: 1, winter: 0.8, spring: 1, summer: 1 },
  corvus_brachyrhynchos:    { fall: 1, winter: 1, spring: 1, summer: 1 },
  lynx_rufus:               { fall: 1, winter: 1, spring: 1, summer: 1 },
  lontra_canadensis:        { fall: 1, winter: 1, spring: 1, summer: 1 },
  lepus_americanus:         { fall: 1, winter: 0.9, spring: 1.1, summer: 1.1 },
  tamias_townsendii:        { fall: 1, winter: 0.1, spring: 1, summer: 1 },   // below ground through the coldest weeks
  peromyscus_maniculatus:   { fall: 1.2, winter: 1, spring: 0.9, summer: 1 },
  plethodon_vehiculum:      { fall: 1.2, winter: 0.5, spring: 1.2, summer: 0.6 },   // out in the wet seasons; fewer (deep under logs) in a dry summer
  ensatina_eschscholtzii:   { fall: 1.2, winter: 0.5, spring: 1.2, summer: 0.6 },
  ariolimax_columbianus:    { fall: 1.2, winter: 0.3, spring: 1.1, summer: 0.7 },
  ardea_herodias:           { fall: 1, winter: 1, spring: 1, summer: 1 },
  mergus_merganser:         { fall: 1, winter: 1.2, spring: 1, summer: 0.8 },
  turdus_migratorius:       { fall: 0.8, winter: 0.5, spring: 1.2, summer: 1.1 },
  sturnus_vulgaris:         { fall: 1, winter: 1, spring: 1, summer: 1 },
  ixoreus_naevius:          { fall: 1.1, winter: 1.3, spring: 1, summer: 0.7 },   // down in the valley forest in winter
  junco_hyemalis:           { fall: 1.2, winter: 1.3, spring: 1, summer: 0.9 },
  regulus_satrapa:          { fall: 1, winter: 1.1, spring: 1, summer: 1 },
  empidonax_difficilis:     { fall: 0.3, winter: 0, spring: 1, summer: 1.2 },     // a summer visitor (Mexico in winter)
  megascops_kennicottii:    { fall: 1, winter: 1, spring: 1, summer: 1 },
  aegolius_acadicus:        { fall: 1, winter: 1, spring: 1, summer: 1 },
  leuconotopicus_villosus:  { fall: 1, winter: 1, spring: 1, summer: 1 },
  anas_platyrhynchos:       { fall: 1.2, winter: 1.3, spring: 1, summer: 0.8 },
  dendragapus_fuliginosus:  { fall: 1, winter: 0.8, spring: 1.1, summer: 1 },
  marmota_olympus:          { fall: 0.6, winter: 0, spring: 0.5, summer: 1 },     // hibernating October to May
  tamias_amoenus:           { fall: 1, winter: 0.1, spring: 0.8, summer: 1 },
  sorex_monticolus:         { fall: 1, winter: 0.8, spring: 1, summer: 1 },
  anaxyrus_boreas:          { fall: 0.6, winter: 0.1, spring: 1.2, summer: 1 },
  rana_cascadae:            { fall: 0.5, winter: 0, spring: 1, summer: 1.2 },
};
const SPECIES = [
  { code: 'sciurus_griseus', one: 'squirrel', many: 'squirrels', k: 0.45, salt: 9101, cap: 160, scale: 1, build: buildSquirrel },
  { code: 'melanerpes_formicivorus', one: 'woodpecker', many: 'woodpeckers', k: 0.075, salt: 9202, cap: 200, scale: 1, build: buildWoodpecker },
  { code: 'corvus_corax', one: 'raven', many: 'ravens', k: 0.022, salt: 9303, cap: 60, scale: 1, build: buildRaven },
  { code: 'odocoileus_hemionus', one: 'deer', many: 'deer', k: 0.017, salt: 9404, cap: 90, scale: 1, build: buildDeer },
  { code: 'callipepla_californica', one: 'quail', many: 'quail', k: 0.04, salt: 9505, cap: 200, scale: 1, build: buildQuail, bird: true, common: 'California quail' },
  { code: 'aphelocoma_californica', one: 'scrub-jay', many: 'scrub-jays', k: 0.07, salt: 9606, cap: 100, scale: 1, build: buildJay, bird: true, common: 'California scrub-jay' },
  { code: 'buteo_jamaicensis', one: 'hawk', many: 'hawks', salt: 9707, cap: 6, scale: 1, build: buildHawk, bird: true, common: 'Red-tailed hawk', grid: 500, p: 0.45 },
  { code: 'cathartes_aura', one: 'vulture', many: 'vultures', salt: 9808, cap: 6, scale: 1, build: buildVulture, bird: true, common: 'Turkey vulture', grid: 450, p: 0.4 },
  { code: 'cyanocitta_stelleri', one: "Steller's jay", many: "Steller's jays", k: 0.06, salt: 9909, cap: 60, scale: 1, build: buildStellersJay, bird: true, common: "Steller's jay" },
  // mammals (see the header). liveR: spawned only within this distance of the player (the small ones are culled
  // near the eye anyway, and a 400 m set would fill the cap far from it). planar: the planar sun shadow too.
  { code: 'urocyon_cinereoargenteus', one: 'gray fox', many: 'gray foxes', k: 0.035, salt: 9131, cap: 16, scale: 1, build: buildFox, planar: true, common: 'Gray fox' },
  { code: 'canis_latrans', one: 'coyote', many: 'coyotes', k: 0.012, salt: 9232, cap: 8, scale: 1, build: buildCoyote, planar: true, common: 'Coyote' },
  { code: 'sylvilagus_bachmani', one: 'brush rabbit', many: 'brush rabbits', k: 0.4, salt: 9333, cap: 80, scale: 1, build: buildRabbit, liveR: 220, common: 'Brush rabbit' },
  { code: 'microtus_californicus', one: 'vole', many: 'voles', k: 0.9, salt: 9434, cap: 150, scale: 1, build: buildVole, liveR: 140, common: 'California vole' },
  { code: 'puma_concolor', one: 'mountain lion', many: 'mountain lions', salt: 9535, cap: 3, scale: 1, build: buildCougar, planar: true, common: 'Mountain lion', territory: 1500, p: 0.4 },
  // the buck: the deer's code and herds, its own mesh slot (spawned by the deer herds, not by cells)
  { code: 'odocoileus_hemionus', one: 'buck', many: 'bucks', salt: 9636, cap: 40, scale: 1, build: buildDeerBuck, planar: true, variantOf: 3 },
  // the female acorn woodpecker: the woodpecker's code and families, her own colouring (a black band between the
  // white forehead and the red), so her own mesh slot
  { code: 'melanerpes_formicivorus', one: 'female woodpecker', many: 'female woodpeckers', salt: 9737, cap: 200, scale: 1, build: () => buildWoodpecker(true), variantOf: 1 },
  // the black-tailed jackrabbit: open ground, one or two per cell, 40 at most (culled beyond 250 m of the eye)
  { code: 'lepus_californicus', one: 'jackrabbit', many: 'jackrabbits', k: 0.12, salt: 9838, cap: 40, scale: 1, build: buildJackrabbit, liveR: 300, common: 'Black-tailed jackrabbit' },
  // 2026-10-26: wild turkey flocks (k per 30 m cell for a flock: a few dozen flocks on a 10 km tile), ground squirrel
  // colonies, fence lizards (k per cell for a group at its rocks and trunks; spawned within 70 m, culled at 25 m)
  { code: 'meleagris_gallopavo', one: 'wild turkey', many: 'wild turkeys', k: 0.0014, salt: 9939, cap: 90, scale: 1, build: buildTurkey, bird: true, common: 'Wild turkey' },
  { code: 'otospermophilus_beecheyi', one: 'ground squirrel', many: 'ground squirrels', k: 0.012, salt: 9940, cap: 160, scale: 1, build: buildGroundSquirrel, liveR: 220, common: 'California ground squirrel' },
  { code: 'sceloporus_occidentalis', one: 'fence lizard', many: 'fence lizards', k: 0.55, salt: 9941, cap: 120, scale: 1, build: buildLizard, liveR: 70, common: 'Western fence lizard' },
  // 2026-10-28: the American black bear, on territory cells like the lion (spawnBear)
  { code: 'ursus_americanus', one: 'bear', many: 'bears', salt: 9942, cap: 3, scale: 1, build: buildBear, planar: true, common: 'Black bear', territory: 1500, p: 0.45 },
  // 2026-10-28: the mountain quail, coveys per 30 m cell as the California quail's (k for a covey), within its band
  { code: 'oreortyx_pictus', one: 'mountain quail', many: 'mountain quail', k: 0.02, salt: 9943, cap: 120, scale: 1, build: buildMountainQuail, bird: true, common: 'Mountain quail' },
  // 2026-11-05: the Hoh rain forest batch (see HOH below). Each new slot reuses an existing species' behaviour (KIN), with
  // its own mesh, numbers, habitat and a few rules of its own; the elk's bulls are a variant slot in its herds as the bucks are.
  { code: 'cervus_canadensis', one: 'elk', many: 'elk', k: 0.004, salt: 9944, cap: 60, scale: 1, build: () => scaledModel(buildDeer(), 1.4), planar: true, common: 'Roosevelt elk' },
  { code: 'cervus_canadensis', one: 'bull elk', many: 'bull elk', salt: 9945, cap: 24, scale: 1, build: () => scaledModel(buildDeerBuck(), 1.5), planar: true, variantOf: 22 },
  { code: 'tamiasciurus_douglasii', one: 'Douglas squirrel', many: 'Douglas squirrels', k: 0.25, salt: 9946, cap: 120, scale: 1, build: () => scaledModel(buildSquirrel(), 0.6), liveR: 300, common: 'Douglas squirrel' },
  { code: 'troglodytes_pacificus', one: 'Pacific wren', many: 'Pacific wrens', k: 0.12, salt: 9947, cap: 80, scale: 1, build: () => scaledModel(buildStellersJay(), 0.33), bird: true, liveR: 200, common: 'Pacific wren' },
  { code: 'perisoreus_canadensis', one: 'gray jay', many: 'gray jays', k: 0.02, salt: 9948, cap: 40, scale: 1, build: () => scaledModel(buildStellersJay(), 0.93), bird: true, common: 'Canada jay' },
  { code: 'poecile_rufescens', one: 'chickadee', many: 'chickadees', k: 0.05, salt: 9949, cap: 120, scale: 1, build: () => scaledModel(buildStellersJay(), 0.37), bird: true, liveR: 250, common: 'Chestnut-backed chickadee' },
  { code: 'strix_varia', one: 'barred owl', many: 'barred owls', k: 0.0012, salt: 9950, cap: 4, scale: 1, build: () => scaledModel(buildStellersJay(), 1.6), bird: true, common: 'Barred owl' },
  { code: 'megaceryle_alcyon', one: 'kingfisher', many: 'kingfishers', k: 0.02, salt: 9951, cap: 8, scale: 1, build: () => scaledModel(buildStellersJay(), 1.0), bird: true, common: 'Belted kingfisher' },
  { code: 'haliaeetus_leucocephalus', one: 'bald eagle', many: 'bald eagles', salt: 9952, cap: 4, scale: 1, build: () => scaledModel(buildHawk(), 1.6), bird: true, common: 'Bald eagle', grid: 1400, p: 0.5 },
  { code: 'corvus_brachyrhynchos', one: 'crow', many: 'crows', k: 0.012, salt: 9953, cap: 40, scale: 1, build: () => scaledModel(buildRaven(), 0.72), bird: true, common: 'American crow' },
  { code: 'lynx_rufus', one: 'bobcat', many: 'bobcats', k: 0.003, salt: 9954, cap: 4, scale: 1, build: () => scaledModel(buildFox(), 1.3), planar: true, common: 'Bobcat' },
  { code: 'lontra_canadensis', one: 'river otter', many: 'river otters', k: 0.03, salt: 9955, cap: 12, scale: 1, build: () => scaledModel(buildFox(), 0.9), common: 'North American river otter' },
  { code: 'lepus_americanus', one: 'snowshoe hare', many: 'snowshoe hares', k: 0.12, salt: 9956, cap: 60, scale: 1, build: () => scaledModel(buildRabbit(), 1.25), liveR: 220, common: 'Snowshoe hare' },
  { code: 'tamias_townsendii', one: 'chipmunk', many: 'chipmunks', k: 0.25, salt: 9957, cap: 100, scale: 1, build: () => scaledModel(buildGroundSquirrel(), 0.6), liveR: 140, common: "Townsend's chipmunk" },
  { code: 'peromyscus_maniculatus', one: 'deer mouse', many: 'deer mice', k: 0.5, salt: 9958, cap: 120, scale: 1, build: () => scaledModel(buildVole(), 0.75), liveR: 120, common: 'Deer mouse' },
  { code: 'plethodon_vehiculum', one: 'red-backed salamander', many: 'red-backed salamanders', k: 0.8, salt: 9959, cap: 100, scale: 1, build: () => scaledModel(buildLizard(), 0.55), liveR: 70, common: 'Western red-backed salamander' },
  { code: 'ensatina_eschscholtzii', one: 'ensatina', many: 'ensatinas', k: 0.6, salt: 9960, cap: 80, scale: 1, build: () => scaledModel(buildLizard(), 0.6), liveR: 70, common: 'Ensatina' },
  { code: 'ariolimax_columbianus', one: 'banana slug', many: 'banana slugs', k: 1.0, salt: 9961, cap: 120, scale: 1, build: buildSlug, liveR: 50, common: 'Pacific banana slug' },
  { code: 'ardea_herodias', one: 'great blue heron', many: 'great blue herons', k: 0.02, salt: 9962, cap: 8, scale: 1, build: () => scaledModel(buildTurkey(), 1.0), bird: true, common: 'Great blue heron' },
  { code: 'mergus_merganser', one: 'merganser', many: 'mergansers', k: 0.04, salt: 9963, cap: 40, scale: 1, build: () => scaledModel(buildQuail(), 2.4), bird: true, common: 'Common merganser' },
  // 2026-11-06: the rest of the Hoh and Mount Olympus lists (HOH2 below)
  { code: 'turdus_migratorius', one: 'robin', many: 'robins', k: 0.06, salt: 9964, cap: 60, scale: 1, build: () => scaledModel(buildStellersJay(), 0.8), bird: true, liveR: 300, common: 'American robin' },
  { code: 'sturnus_vulgaris', one: 'starling', many: 'starlings', k: 0.008, salt: 9965, cap: 30, scale: 1, build: () => scaledModel(buildStellersJay(), 0.68), bird: true, liveR: 300, common: 'European starling' },
  { code: 'ixoreus_naevius', one: 'varied thrush', many: 'varied thrushes', k: 0.05, salt: 9966, cap: 50, scale: 1, build: () => scaledModel(buildStellersJay(), 0.77), bird: true, liveR: 300, common: 'Varied thrush' },
  { code: 'junco_hyemalis', one: 'junco', many: 'juncos', k: 0.06, salt: 9967, cap: 80, scale: 1, build: () => scaledModel(buildStellersJay(), 0.48), bird: true, liveR: 250, common: 'Dark-eyed junco' },
  { code: 'regulus_satrapa', one: 'kinglet', many: 'kinglets', k: 0.05, salt: 9968, cap: 80, scale: 1, build: () => scaledModel(buildStellersJay(), 0.29), bird: true, liveR: 200, common: 'Golden-crowned kinglet' },
  { code: 'empidonax_difficilis', one: 'flycatcher', many: 'flycatchers', k: 0.04, salt: 9969, cap: 40, scale: 1, build: () => scaledModel(buildStellersJay(), 0.45), bird: true, liveR: 250, common: 'Pacific-slope flycatcher' },
  { code: 'megascops_kennicottii', one: 'screech-owl', many: 'screech-owls', k: 0.0012, salt: 9970, cap: 4, scale: 1, build: () => scaledModel(buildStellersJay(), 0.7), bird: true, common: 'Western screech-owl' },
  { code: 'aegolius_acadicus', one: 'saw-whet owl', many: 'saw-whet owls', k: 0.0012, salt: 9971, cap: 4, scale: 1, build: () => scaledModel(buildStellersJay(), 0.65), bird: true, common: 'Northern saw-whet owl' },
  { code: 'leuconotopicus_villosus', one: 'hairy woodpecker', many: 'hairy woodpeckers', k: 0.02, salt: 9972, cap: 30, scale: 1, build: () => buildHairyWoodpecker(), bird: true, common: 'Hairy woodpecker' },
  { code: 'pandion_haliaetus', one: 'osprey', many: 'ospreys', salt: 9973, cap: 3, scale: 1, build: () => scaledModel(buildHawk(), 1.3), bird: true, common: 'Osprey', grid: 1800, p: 0.4 },
  { code: 'accipiter_striatus', one: 'sharp-shinned hawk', many: 'sharp-shinned hawks', salt: 9974, cap: 3, scale: 1, build: () => scaledModel(buildHawk(), 0.47), bird: true, common: 'Sharp-shinned hawk', grid: 1500, p: 0.35 },
  { code: 'falco_columbarius', one: 'merlin', many: 'merlins', salt: 9975, cap: 3, scale: 1, build: () => scaledModel(buildHawk(), 0.48), bird: true, common: 'Merlin', grid: 1800, p: 0.25 },
  { code: 'larus_glaucescens', one: 'glaucous-winged gull', many: 'glaucous-winged gulls', salt: 9976, cap: 4, scale: 1, build: () => scaledModel(buildVulture(), 0.8), bird: true, common: 'Glaucous-winged gull', grid: 1600, p: 0.3 },
  { code: 'larus_californicus', one: 'California gull', many: 'California gulls', salt: 9977, cap: 4, scale: 1, build: () => scaledModel(buildVulture(), 0.74), bird: true, common: 'California gull', grid: 1800, p: 0.2 },
  { code: 'larus_occidentalis', one: 'western gull', many: 'western gulls', salt: 9978, cap: 4, scale: 1, build: () => scaledModel(buildVulture(), 0.8), bird: true, common: 'Western gull', grid: 2000, p: 0.2 },
  { code: 'anas_platyrhynchos', one: 'mallard', many: 'mallards', k: 0.03, salt: 9979, cap: 40, scale: 1, build: () => scaledModel(buildQuail(), 2.2), bird: true, common: 'Mallard' },
  { code: 'dendragapus_fuliginosus', one: 'sooty grouse', many: 'sooty grouse', k: 0.006, salt: 9980, cap: 20, scale: 1, build: () => scaledModel(buildMountainQuail(), 1.8), bird: true, common: 'Sooty grouse' },
  { code: 'marmota_olympus', one: 'Olympic marmot', many: 'Olympic marmots', k: 0.03, salt: 9981, cap: 60, scale: 1, build: () => scaledModel(buildGroundSquirrel(), 2.3), liveR: 300, common: 'Olympic marmot' },
  { code: 'tamias_amoenus', one: 'yellow-pine chipmunk', many: 'yellow-pine chipmunks', k: 0.25, salt: 9982, cap: 80, scale: 1, build: () => scaledModel(buildGroundSquirrel(), 0.5), liveR: 140, common: 'Yellow-pine chipmunk' },
  { code: 'sorex_monticolus', one: 'montane shrew', many: 'montane shrews', k: 0.4, salt: 9983, cap: 80, scale: 1, build: () => scaledModel(buildVole(), 0.6), liveR: 100, common: 'Montane shrew' },
  { code: 'anaxyrus_boreas', one: 'western toad', many: 'western toads', k: 0.3, salt: 9984, cap: 60, scale: 1, build: () => scaledModel(buildLizard(), 0.55), liveR: 70, common: 'Western toad' },
  { code: 'rana_cascadae', one: 'Cascades frog', many: 'Cascades frogs', k: 0.3, salt: 9985, cap: 60, scale: 1, build: () => scaledModel(buildLizard(), 0.4), liveR: 70, common: 'Cascades frog' },
];
const SQ = 0, WP = 1, RV = 2, DR = 3, QU = 4, SJ = 5, HK = 6, TV = 7, ST = 8, FX = 9, CY = 10, RB = 11, VO = 12, ML = 13, BK = 14, WF = 15, JR = 16, TK = 17, GS = 18, LZ = 19, BE = 20,
  MQ = 21;
// the Hoh rain forest batch (2026-11-05): elk (cows and calves) and bull elk, Douglas squirrel, Pacific wren, gray (Canada) jay,
// chestnut-backed chickadee, barred owl, belted kingfisher, bald eagle, American crow, bobcat, river otter, snowshoe hare,
// Townsend's chipmunk, deer mouse, western red-backed salamander, ensatina, Pacific banana slug, great blue heron, common merganser
const EL = 22, EB = 23, DS = 24, PW = 25, GJ = 26, CB = 27, BO = 28, KF = 29, BA = 30, CR = 31, BC = 32, OT = 33, SH = 34, TC = 35, DM = 36,
  RS = 37, EN = 38, BS = 39, GH = 40, CM = 41;
// the second Hoh batch (2026-11-06): robin, starling, varied thrush, junco, kinglet, flycatcher, screech-owl, saw-whet owl, hairy
// woodpecker, osprey, sharp-shinned hawk, merlin, three gulls, mallard, sooty grouse, Olympic marmot, yellow-pine chipmunk,
// montane shrew, western toad, Cascades frog
const RO = 42, SL = 43, VT = 44, JU = 45, KL = 46, FC = 47, SO = 48, SW = 49, HW = 50, OS = 51, SS = 52, ME = 53, GW = 54, CG = 55, WG = 56,
  MA = 57, SG = 58, MO = 59, YC = 60, SR = 61, WT = 62, CF = 63;
// KIN: the behaviour each new slot reuses (the update, spawn and extra() of that species; the per-species rules in HOH): elk the
// deer's herds (the bulls the bucks'), the Douglas squirrel the gray squirrel's trees (conifers here), the small birds and the owl the
// Steller's jay's conifers, the kingfisher too (trees over water), the eagle the hawk's soaring, the crow the raven's ground and air,
// the bobcat and the otter the fox's (the otter along the water), the hare the brush rabbit's, the chipmunk and the deer mouse the
// vole's runways, the salamanders the fence lizard's sites, the heron and the merganser the quail's covey machine on the water, and
// the slug its own crawl (slUpdate). An original species is its own kin.
const KIN_OF = { [EL]: DR, [EB]: BK, [DS]: SQ, [PW]: ST, [GJ]: ST, [CB]: ST, [BO]: ST, [KF]: ST, [BA]: HK, [CR]: RV, [BC]: FX, [OT]: FX,
  [SH]: RB, [TC]: VO, [DM]: VO, [RS]: LZ, [EN]: LZ, [BS]: BS, [GH]: QU, [CM]: QU,
  // the second batch: the thrushes, starling, junco, kinglet, flycatcher, small owls and the hairy woodpecker (on the trunk) the
  // Steller's jay's; the osprey and the small raptors the hawk's; the gulls the vulture's circling glides; the mallard the
  // mergansers' water covey; the grouse the quail's covey in the forest; the marmot the ground squirrel's colonies; the yellow-pine
  // chipmunk and the shrew the vole's runways; the toad and the frog the salamanders'
  [RO]: ST, [SL]: ST, [VT]: ST, [JU]: ST, [KL]: ST, [FC]: ST, [SO]: ST, [SW]: ST, [HW]: ST, [OS]: HK, [SS]: HK, [ME]: HK,
  [GW]: TV, [CG]: TV, [WG]: TV, [MA]: QU, [SG]: QU, [MO]: GS, [YC]: VO, [SR]: VO, [WT]: LZ, [CF]: LZ };
const KIN = SPECIES.map((sp, k) => KIN_OF[k] ?? k);
const BASE = SPECIES.map((sp, k) => sp.variantOf ?? k);   // the species a variant slot belongs to (buck: deer; bull elk: elk)
// Per-species rules of the Hoh batch on their kin's machinery: group sizes, perch heights in the crown, flight beat, how often
// the group moves on, the chance it drops to the ground, flush distance, hours (day / night), water (on it, at its edge).
const HOH = {
  [PW]: { n: [1, 2], h: [0.01, 0.06], beat: 22, move: [6, 18], ground: 0.65, flush: 6, hop: 0.02 },
  [GJ]: { n: [2, 4], h: [0.3, 0.3], beat: 10, move: [10, 30], ground: 0.2, flush: 8, hop: 0.06 },
  [CB]: { n: [3, 7], h: [0.45, 0.35], beat: 20, move: [5, 14], ground: 0.03, flush: 6, hop: 0.05 },
  [BO]: { n: [1, 1], h: [0.25, 0.2], beat: 4, move: [80, 200], ground: 0.05, flush: 18, hop: 0, night: true },
  [KF]: { n: [1, 1], h: [0.15, 0.2], beat: 9, move: [20, 60], ground: 0, flush: 25, hop: 0, water: true },
  [GH]: { n: [1, 1], walk: 0.15, run: 0.6, spread: 0.5, beat: 2.5, flyV: 7, peak: [6, 12], fly: [80, 220], flush: 35, depth: [0.02, 0.5], edge: true, water: true },
  [CM]: { n: [3, 8], walk: 0.3, run: 0.7, spread: 2.2, beat: 8, flyV: 15, peak: [2, 4], fly: [100, 260], flush: 40, depth: [0.25, 9], dive: true, water: true },
  // the second batch
  [RO]: { n: [1, 3], h: [0.2, 0.3], beat: 14, move: [8, 25], ground: 0.65, flush: 10, hop: 0.05 },
  [SL]: { n: [3, 8], h: [0.5, 0.35], beat: 16, move: [6, 20], ground: 0.6, flush: 12, hop: 0.03 },
  [VT]: { n: [1, 2], h: [0.15, 0.3], beat: 14, move: [10, 30], ground: 0.55, flush: 10, hop: 0.05 },
  [JU]: { n: [3, 8], h: [0.05, 0.2], beat: 18, move: [5, 15], ground: 0.7, flush: 7, hop: 0.03 },
  [KL]: { n: [2, 6], h: [0.5, 0.35], beat: 22, move: [4, 12], ground: 0, flush: 5, hop: 0.06 },
  [FC]: { n: [1, 1], h: [0.25, 0.25], beat: 18, move: [6, 20], ground: 0.02, flush: 6, hop: 0 },
  [SO]: { n: [1, 1], h: [0.15, 0.15], beat: 6, move: [80, 200], ground: 0.05, flush: 10, hop: 0, night: true },
  [SW]: { n: [1, 1], h: [0.12, 0.15], beat: 6, move: [80, 200], ground: 0.05, flush: 8, hop: 0, night: true },
  [HW]: { n: [1, 2], h: [0.1, 0.4], beat: 12, move: [15, 45], ground: 0, flush: 10, hop: 0.04, trunk: true },
  [MA]: { n: [2, 8], walk: 0.3, run: 0.7, spread: 2.0, beat: 9, flyV: 16, peak: [2, 5], fly: [100, 260], flush: 35, depth: [0.08, 9], water: true },
  [SG]: { n: [1, 3], beat: 12 },
};
const VARIANT = new Set([QU, MQ, TK, KF, CM, SH, RO, MA, SG]);   // slots whose aAnim2.w is the colour variant (a.variant): the hens, the male kingfisher and merganser, the hare's winter coat
const UPRIGHT = new Set([BO, KF, SO, SW, FC]);   // perched upright (the meshes stand so): pitched level in flight
// the species that look for conifers in the near set (indexConifers): the Steller's jay, the lizards' trunks, and the Hoh batch's tree users
const CONIFER_USERS = ['cyanocitta_stelleri', 'sceloporus_occidentalis', 'tamiasciurus_douglasii', 'troglodytes_pacificus', 'perisoreus_canadensis',
  'poecile_rufescens', 'strix_varia', 'megaceryle_alcyon', 'lepus_americanus', 'lynx_rufus', 'plethodon_vehiculum', 'ensatina_eschscholtzii',
  'turdus_migratorius', 'sturnus_vulgaris', 'ixoreus_naevius', 'junco_hyemalis', 'regulus_satrapa', 'empidonax_difficilis', 'megascops_kennicottii',
  'aegolius_acadicus', 'leuconotopicus_villosus', 'anaxyrus_boreas', 'rana_cascadae'];
SPECIES[DR].planar = true;
// the spirit's bodies (playableNear): the species a player can take over (all of them), and their body centre over the
// origin standing (m; in the air the origin is the body)
const PLAYABLE = SPECIES.map((sp, k) => k).filter(k => k !== BS);   // (not the banana slug: no controller crawls yet)
const BODY_Y = SPECIES.map(() => 0); BODY_Y[SQ] = 0.12; BODY_Y[RV] = 0.2; BODY_Y[WP] = BODY_Y[WF] = 0.05;
BODY_Y[DR] = 0.75; BODY_Y[BK] = 0.8; BODY_Y[FX] = 0.25; BODY_Y[CY] = 0.4; BODY_Y[ML] = 0.5; BODY_Y[RB] = 0.1; BODY_Y[JR] = 0.15;
BODY_Y[VO] = 0.02; BODY_Y[TK] = 0.45; BODY_Y[GS] = 0.08; BODY_Y[LZ] = 0.02; BODY_Y[QU] = 0.1; BODY_Y[SJ] = BODY_Y[ST] = 0.1; BODY_Y[BE] = 0.55; BODY_Y[MQ] = 0.11;
Object.assign(BODY_Y, { [EL]: 1.1, [EB]: 1.2, [DS]: 0.07, [PW]: 0.04, [GJ]: 0.1, [CB]: 0.04, [BO]: 0.25, [KF]: 0.1, [CR]: 0.15, [BC]: 0.3, [OT]: 0.15,
  [SH]: 0.12, [TC]: 0.04, [DM]: 0.02, [RS]: 0.005, [EN]: 0.006, [BS]: 0.01, [GH]: 0.75, [CM]: 0.05,
  [RO]: 0.08, [SL]: 0.07, [VT]: 0.08, [JU]: 0.05, [KL]: 0.03, [FC]: 0.05, [SO]: 0.12, [SW]: 0.11, [HW]: 0.06, [MA]: 0.05, [SG]: 0.15,
  [MO]: 0.12, [YC]: 0.03, [SR]: 0.015, [WT]: 0.02, [CF]: 0.015 });
// The spirit's view (spirit.js SpiritLook): while the world's light goes faint and blue-green, the playable species are
// drawn in their own colour, self-lit and clear of the haze: SELF_LIT.value (0..1) blends their lit and hazed colour
// toward their albedo times SELF_LIGHT. A wrapper on their materials (selfLit), with its own program cache key. Their meshes are also on camera
// layer 1, which spirit.js redraws over its post pass so they keep their colour.
export const SELF_LIT = { value: 0 };
// A species' rarity, 0 the most abundant to 1 the rarest (Animals.rarity, by index): the spirit's view colours each soul
// by it (rarityColor: purple for the abundant through blue, green and yellow to red for the rare) and makes the rare ones
// brighter (spirit.js). Ranked by the game's own expected population (expectedPerKm2 below), the same order on every
// tile, evenly spaced so the spectrum is read whatever the numbers. (2026-10-27: the tile's GBIF record counts ranked
// first, but those count reports, not animals: a lion with 7 records outranked a vole with none.)
export function rarityColor(r, out = new THREE.Color()) { return out.setHSL(((1 - r) * 275) / 360, 0.85, 0.62); }
// The same ranking by species code (a variant takes its base's), for a screen with no world: the title screen's card
// colours each animal's arrival with its soul colour (title.js).
export function rarityByCode() {
  const order = SPECIES.map((sp, k) => k).sort((a, b) => (expectedPerKm2(b) - expectedPerKm2(a)) || (a - b)), out = {};
  order.forEach((k, i) => { const c = SPECIES[k].code; if (!(c in out)) out[c] = i / Math.max(1, order.length - 1); });
  return out;
}
const SELF_LIGHT = 1.15;
function selfLit(m) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev?.call(m, shader, renderer);
    shader.uniforms.uSelfLit = SELF_LIT;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSelfLit;')
      .replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight, diffuseColor.rgb * ${SELF_LIGHT.toFixed(2)}, uSelfLit);\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${key ? key() : ''}|selflit`;
  m.needsUpdate = true;
  return m;
}
const TAG_DY = [0.5, 0.5, 0.7, 2.1, 0.4, 0.4, 0.7, 0.7, 0.45, 0.65, 0.95, 0.4, 0.2, 1.1, 2.2, 0.5, 0.6, 1.2, 0.32, 0.12, 1.25, 0.45,
  2.6, 2.9, 0.3, 0.2, 0.35, 0.2, 0.7, 0.4, 0.7, 0.45, 0.75, 0.5, 0.45, 0.2, 0.12, 0.06, 0.06, 0.06, 1.4, 0.45,
  0.3, 0.28, 0.3, 0.22, 0.15, 0.25, 0.35, 0.32, 0.3, 0.6, 0.4, 0.4, 0.6, 0.55, 0.6, 0.45, 0.5, 0.55, 0.18, 0.1, 0.12, 0.1];
const INDEX = Object.fromEntries(SPECIES.map((sp, k) => [sp.code, k]).filter(([, k]) => SPECIES[k].variantOf === undefined));
// The expected population per km^2 of each species, from the spawn rules above: a cell species (k per BUCKET m cell,
// spawnCell) is k times the mean size of what a cell spawns (GROUP: a woodpecker family of 3-6, a quail covey of 5-20, a
// turkey flock of 6-15, a ground squirrel colony of 4-12, a raven pair 55% of the time...) over the cell's area, at a
// mean suitability of 0.5; a soarer (hawk, vulture) is one per `grid` m cell with probability p (spawnSoarers); the lion
// one adult, or a mother with young, per `territory` m cell with probability p (spawnLion; the bear's spawnBear); a
// variant (buck, female woodpecker) is its base species. Only the order matters (rarity). The mountain quail: coveys of
// 6-12 (9), half the California quail's k: rarer than it, commoner than the turkey.
const GROUP = { [WP]: 4.5, [RV]: 1.55, [DR]: 1.6, [QU]: 12, [SJ]: 3, [ST]: 3, [CY]: 1.4, [RB]: 1.3, [VO]: 1.3, [TK]: 10.5, [GS]: 8, [ML]: 1.3, [BE]: 1.4,
  [MQ]: 9, [EL]: 9.5, [PW]: 1.5, [GJ]: 3, [CB]: 5, [CR]: 3, [OT]: 2, [DM]: 1.3, [TC]: 1.3, [RS]: 1.5, [EN]: 1.5, [BS]: 2, [CM]: 5.5,
  [RO]: 2, [SL]: 5.5, [VT]: 1.5, [JU]: 5.5, [KL]: 4, [HW]: 1.5, [MA]: 5, [SG]: 2, [MO]: 6, [YC]: 1.3, [SR]: 1.3, [WT]: 1.5, [CF]: 1.5 };
export function expectedPerKm2(s) {
  const sp = SPECIES[s];
  if (sp.variantOf !== undefined) return expectedPerKm2(sp.variantOf);
  if (sp.territory) return (sp.p || 1) * (GROUP[s] || 1) / (sp.territory / 1000) ** 2;
  if (sp.grid) return (sp.p || 1) * (GROUP[s] || 1) / (sp.grid / 1000) ** 2;
  return (sp.k || 0) * (GROUP[s] || 1) * 0.5 / (BUCKET / 1000) ** 2;
}
const DRAWN = {
  [DR]: { name: 'deer', param: 'deer', load: loadDeerMesh, lod: [30, 90], planar: true },
  [SQ]: { name: 'squirrel', param: 'squirrel', load: loadSquirrelMesh, lod: [12, 40] },
  [QU]: { name: 'quail', param: 'quail', load: loadQuailMesh, lod: [12, 40] },
  [MQ]: { name: 'mountain-quail', param: 'mquail', load: loadMountainQuailMesh, lod: [12, 40] },
  [SJ]: { name: 'scrub-jay', param: 'jay', load: loadJayMesh, lod: [12, 40] },
  [ST]: { name: 'stellers-jay', param: 'stjay', load: loadStellersJayMesh, lod: [12, 40] },
  // soarers: seen at 100-400 m nearly always; lod0 only on pull-outs near the ground or a raven alongside
  [HK]: { name: 'hawk', param: 'hawk', load: loadRedtailMesh, lod: [40, 150] },
  [TV]: { name: 'vulture', param: 'vulture', load: loadVultureMesh, lod: [50, 180] },
  // mammals: the lane's switch distances; cull: not drawn (nor thought) beyond this from the eye
  [FX]: { name: 'fox', param: 'fox', load: loadFoxMesh, lod: [18, 56], planar: true },
  [CY]: { name: 'coyote', param: 'coyote', load: loadCoyoteMesh, lod: [22, 68], planar: true },
  [RB]: { name: 'rabbit', param: 'rabbit', load: loadRabbitMesh, lod: [6, 20] },
  [JR]: { name: 'jackrabbit', param: 'jackrabbit', load: loadJackrabbitMesh, lod: [12, 40] },
  [VO]: { name: 'vole', param: 'vole', load: loadVoleMesh, lod: [3, 10] },
  [ML]: { name: 'lion', param: 'lion', alias: 'cougar', load: loadCougarMesh, lod: [40, 124], planar: true },
  [BE]: { name: 'bear', param: 'bear', load: loadBearMesh, lod: [40, 124], planar: true },
  [BK]: { name: 'buck', param: 'buck', alias: 'deer', load: loadDeerBuckMesh, lod: [30, 90], planar: true },
  [TK]: { name: 'turkey', param: 'turkey', load: loadTurkeyMesh, lod: [25, 80] },
  [GS]: { name: 'ground-squirrel', param: 'gsquirrel', load: loadGroundSquirrelMesh, lod: [12, 40] },
  [LZ]: { name: 'lizard', param: 'lizard', load: loadLizardMesh, lod: [2, 8] },
  // the raven on the ground or perched; in the air the procedural flying raven (hybrid: see the header)
  [RV]: { name: 'raven', param: 'ravenground', load: loadRavenGroundMesh, lod: [15, 50], hybrid: true },
  // the Hoh rain forest batch (2026-11-05)
  [EL]: { name: 'elk', param: 'elk', load: loadElkCowMesh, lod: [40, 120], planar: true },
  [EB]: { name: 'bull-elk', param: 'bullelk', alias: 'elk', load: loadElkBullMesh, lod: [40, 130], planar: true },
  [DS]: { name: 'douglas-squirrel', param: 'dsquirrel', load: loadDouglasSquirrelMesh, lod: [10, 32] },
  [PW]: { name: 'wren', param: 'wren', load: loadWrenMesh, lod: [6, 20] },
  [GJ]: { name: 'gray-jay', param: 'grayjay', load: loadGrayJayMesh, lod: [12, 40] },
  [CB]: { name: 'chickadee', param: 'chickadee', load: loadChickadeeMesh, lod: [6, 20] },
  [BO]: { name: 'barred-owl', param: 'owl', load: loadOwlMesh, lod: [20, 60] },
  [KF]: { name: 'kingfisher', param: 'kingfisher', load: loadKingfisherMesh, lod: [12, 40] },
  [BA]: { name: 'eagle', param: 'eagle', load: loadEagleMesh, lod: [50, 180] },
  [CR]: { name: 'crow', param: 'crow', load: loadCrowGroundMesh, lod: [12, 40], hybrid: true },
  [BC]: { name: 'bobcat', param: 'bobcat', load: loadBobcatMesh, lod: [22, 70], planar: true },
  [OT]: { name: 'otter', param: 'otter', load: loadOtterMesh, lod: [18, 56] },
  [SH]: { name: 'snowshoe-hare', param: 'hare', load: loadHareMesh, lod: [8, 26] },
  [TC]: { name: 'chipmunk', param: 'chipmunk', load: loadChipmunkMesh, lod: [4, 12] },
  [DM]: { name: 'deer-mouse', param: 'mouse', load: loadDeerMouseMesh, lod: [3, 10] },
  [RS]: { name: 'salamander', param: 'salamander', load: loadSalamanderMesh, lod: [2, 7] },
  [EN]: { name: 'ensatina', param: 'ensatina', load: loadEnsatinaMesh, lod: [2, 7] },
  [GH]: { name: 'heron', param: 'heron', load: loadHeronMesh, lod: [30, 90] },
  [CM]: { name: 'merganser', param: 'merganser', load: loadMerganserMesh, lod: [15, 50] },
  // the second batch (2026-11-06; the hairy woodpecker is procedural, as the acorn woodpecker)
  [RO]: { name: 'robin', param: 'robin', load: loadRobinMesh, lod: [10, 32] },
  [SL]: { name: 'starling', param: 'starling', load: loadStarlingMesh, lod: [10, 32] },
  [VT]: { name: 'varied-thrush', param: 'thrush', load: loadVariedThrushMesh, lod: [10, 32] },
  [JU]: { name: 'junco', param: 'junco', load: loadJuncoMesh, lod: [8, 24] },
  [KL]: { name: 'kinglet', param: 'kinglet', load: loadKingletMesh, lod: [5, 16] },
  [FC]: { name: 'flycatcher', param: 'flycatcher', load: loadFlycatcherMesh, lod: [7, 22] },
  [SO]: { name: 'screech-owl', param: 'screechowl', load: loadScreechOwlMesh, lod: [10, 32] },
  [SW]: { name: 'saw-whet-owl', param: 'sawwhet', load: loadSawWhetOwlMesh, lod: [10, 32] },
  [OS]: { name: 'osprey', param: 'osprey', load: loadOspreyMesh, lod: [45, 160] },
  [SS]: { name: 'sharp-shinned-hawk', param: 'sharpie', load: loadSharpShinnedMesh, lod: [25, 90] },
  [ME]: { name: 'merlin', param: 'merlin', load: loadMerlinMesh, lod: [25, 90] },
  [GW]: { name: 'glaucous-winged-gull', param: 'gwgull', load: loadGlaucousGullMesh, lod: [40, 150] },
  [CG]: { name: 'california-gull', param: 'cagull', load: loadCaliforniaGullMesh, lod: [40, 150] },
  [WG]: { name: 'western-gull', param: 'wegull', load: loadWesternGullMesh, lod: [40, 150] },
  [MA]: { name: 'mallard', param: 'mallard', load: loadMallardMesh, lod: [15, 50] },
  [SG]: { name: 'sooty-grouse', param: 'grouse', load: loadGrouseMesh, lod: [15, 50] },
  [MO]: { name: 'marmot', param: 'marmot', load: loadMarmotMesh, lod: [15, 50] },
  [YC]: { name: 'yellow-pine-chipmunk', param: 'ypchipmunk', load: loadYellowPineChipmunkMesh, lod: [4, 12] },
  [SR]: { name: 'shrew', param: 'shrew', load: loadShrewMesh, lod: [2, 8] },
  [WT]: { name: 'toad', param: 'toad', load: loadToadMesh, lod: [3, 10] },
  [CF]: { name: 'frog', param: 'frog', load: loadFrogMesh, lod: [2, 8] },
};
const PROC_RAVEN_BODY_Y = 0.09, RAVEN_LIFT = RAVEN_GROUND.bodyY - PROC_RAVEN_BODY_Y;   // m, at size 1
// the hybrids' lift: the flying (procedural) model drawn this much higher along its up axis than the ground model's origin,
// so the bodies line up at a swap (the crow's flying model is the raven's at 0.72)
const LIFT = { [RV]: RAVEN_LIFT, [CR]: CROW_GROUND.bodyY - PROC_RAVEN_BODY_Y * 0.72 };
const CULL = { [RB]: 120, [VO]: 40, [JR]: 250, [GS]: 150, [LZ]: 25,
  [DS]: 150, [PW]: 80, [CB]: 100, [SH]: 120, [TC]: 40, [DM]: 30, [RS]: 20, [EN]: 20, [BS]: 15,
  [JU]: 120, [KL]: 70, [FC]: 90, [YC]: 40, [SR]: 25, [WT]: 25, [CF]: 20, [MO]: 200 }, VOLE_CAM = 10;   // m from the eye; voles (and the vole's kin) also only under a camera this low (m above ground)
// Steller's jays perch in conifers (veg.nearPlants, the plants within ~240 m of the eye; veg.oaks holds only oaks)
// Crown radius as a fraction of the tree's height, by height fraction (the crown envelopes in library/species/).
// (2026-11-05: every conifer of the tree generator by genus, so the Olympic forest's hemlock, spruce, fir and cedar hold
// the Steller's jays and the conifer birds and squirrel of the Hoh; before, only the two foothill pines did)
const CONIFER_GENERA = /^(pinus|picea|tsuga|abies|pseudotsuga|thuja|calocedrus|sequoia|sequoiadendron|juniperus|hesperocyparis|taxus|larix|chamaecyparis|xanthocyparis)_/;
const CONIFERS = { has: id => CONIFER_GENERA.test(id) };
const CROWN = {
  pinus_ponderosa: [[0.4, 0.2], [0.6, 0.22], [0.8, 0.2], [0.92, 0.13], [1.0, 0.04]],
  pinus_sabiniana: [[0.22, 0.16], [0.38, 0.29], [0.55, 0.33], [0.7, 0.31], [0.84, 0.23], [0.94, 0.13], [1.0, 0.04]],
};
function crownR(sp, h) {
  const t = CROWN[sp] || CROWN.pinus_ponderosa;
  if (h <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (h <= t[i][0]) return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * (h - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
  return t[t.length - 1][1];
}

// states
const S_PAUSE = 0, S_RUN = 1, S_CLIMB = 2, S_OUT = 3, S_SIT = 4, S_IN = 5, S_DOWN = 6;   // squirrel
const S_WORK = 7, S_EAT = 8;                                                            // squirrel, acorn game: pick, bury or dig; eat
const W_CLING = 10, W_TOP = 11, W_FLY = 12, W_PICK = 13;                                // woodpecker (W_PICK: taking an acorn)
const R_SOAR = 20, R_GLIDE = 21, R_PERCH = 22, R_CLIMB = 23, R_GROUND = 24;            // raven (R_GROUND: picking or caching)
const R_WALK = 25;                                                                      // raven: walking or hopping on the ground (or on its perch)
const RAVEN_STAB = { t: 0.75, hz: 4 };   // the corvid's bill work at carrion (rvUpdate, the catch 2026-10-30): a burst's length (s) and the stabs' rate
// The eat (Aaron, 2026-11-03: "a quail's head should lower all the way to the ground"): a feeding peck or nibble on the part
// rig (the birds, the vole, the ground squirrel, the gray squirrel) peaks at flick EAT_PECK, the bill or nose at the ground
// (animalModels.js eatReach); a.eatK carries it for the pulse a.flickV runs, so only the pecks of a feeding state go down
// to the food and the other flicks (a look round, a tail flick) keep their old dip. On the leg engine (the fox, coyote,
// lion, bear and the rabbits) a flick of 1 is already the nose at the ground (gait.js reachDip).
const EAT_PECK = 2;
const D_WALK = 30, D_GRAZE = 31, D_BED = 32;                                           // deer
const Q_FORAGE = 40, Q_WAIT = 41, Q_FLY = 42;                                           // quail (bird)
const Q_DIVE = 43;                                                                      // a merganser under the water (HOH)
const G_FORAGE = 0, G_RUN = 1, G_SETTLE = 2;                                            // quail (covey)
const J_PERCH = 50, J_GROUND = 51, J_FLY = 52;                                          // scrub-jay
const H_SOAR = 60, H_STOOP = 61, H_PULL = 62, H_MANTLE = 63;                            // hawk (H_MANTLE: on the ground over its kill, the catch 2026-10-30)
const V_SOAR = 70, V_GLIDE = 71;                                                        // vulture
const M_BED = 80, M_STAND = 81, M_MOVE = 82, M_SNIFF = 83, M_POUNCE = 84, M_FLEE = 85,
  M_CLIMB = 86, M_TREE = 87, M_DOWN = 88, M_STALK = 89, M_CROUCH = 90, M_RUSH = 91,     // fox, coyote, lion (M_RUSH: a hunt's trot or rush, huntStart)
  M_CHARGE = 92,                                                                        // bear: a bluff charge at a close player
  M_LEAP = 93, M_FEED = 94,                                                             // lion: the rush's last bound onto the prey, and crouched over its kill (the catch, 2026-10-30)
  M_FIX = 95, M_PAW = 96, M_TOSS = 97,                                                  // fox, coyote: the mousing pounce's fix before it, the paw strikes after a miss, the head toss after a kill
  M_DIGP = 98;                                                                          // coyote: digging a pit over a vole it smells underground (the Dig game, dig.js; the AI host)
const B_FORM = 100, B_FORAGE = 101, B_HOP = 102, B_SIT = 103, B_FREEZE = 104, B_BOLT = 105;   // brush rabbit
const B_TOHOLE = 106, B_BURROW = 107, B_DIG = 108, RB_DIG_P = 0.3;   // brush rabbit, the Dig game (dig.js): to its burrow, in it, digging one (the chance a day's settling digs)
const VL_RUN = 110, VL_PAUSE = 111, VL_SIT = 112, VL_HIDE = 113, VL_TOHOLE = 114, VL_TUN = 115, VL_DIG = 116;   // vole (the last three: the Dig game, dig.js)
const JK_FORM = 120, JK_FEED = 121, JK_HOP = 122, JK_SIT = 123, JK_FREEZE = 124, JK_BOLT = 125;   // jackrabbit
// Jackrabbit (jkUpdate): speeds (m/s; lope a range), how far out from the form it feeds (m), the freeze and the
// flush-at-once distances for a low player (m; in the form it sits tighter), what counts as low (m above it), the
// bolt's length (m), the hunched day rest's pose (below 0, see animalModels.js RIG.jackrabbit) and the bound length
// by speed (m per bound: 0.7 m at a feeding hop, 1.6 m at a 4.5 m/s lope, 4.3 m at the bolt; a high bound now and
// then is 1.35x longer and 1.7x higher).
const JACK = { hop: 1.2, lope: [3, 5.5], bolt: 14, out: [10, 40], range: 45, freeze: 30, flush: 10, formFlush: 7, low: 25,
  run: [60, 150], hunch: -0.6, alert: 0.35,
  bound: (v, k) => Math.min(6, (0.35 + 0.28 * v) * k), lift: v => 0.035 + 0.02 * v };
// Wild turkey (tkUpdate; the flock is the unit, flockUpdate): states per bird and per flock; flush distances by the
// player's species (m, 3D); walking speeds (m/s) and the stride (m per leg cycle); the flush flight's speed (m/s) and
// the wingbeat (Hz); how long a flushed flock stays up in its tree (s); the flock's spread (m) and wander (m from home).
const T_FORAGE = 130, T_SCRATCH = 131, T_WAIT = 132, T_FLY = 133, T_PERCH = 134, T_DOWN = 135;
const TF_FORAGE = 0, TF_WALK = 1, TF_TREE = 2, TF_ROOST = 3;
const TURKEY = { flush: { corvus_corax: 15, buteo_jamaicensis: 15, sciurus_griseus: 8, melanerpes_formicivorus: 10 }, flushOther: 12,
  walk: 0.35, move: [0.5, 0.8], stride: 0.55, fly: 8, beat: 5, tree: [25, 60], spread: 6, range: 150, hen: 0.6, roostMinH: 3 };
// California ground squirrel (gsUpdate; the colony is the unit, colonyUpdate): states; the alarm distances (m, 3D: the
// raven or hawk, the player otherwise); run and feed speeds (m/s); how long they stay down (s); the colony's burrows
// and members; the sentinel's watch (s).
const G_FEED = 140, G_HOP = 141, G_SIT = 142, G_SENTRY = 143, G_DIVE = 144, G_DOWN = 145, G_PEEK = 146;
const C_OK = 0, C_ALARM = 1, C_DOWN = 2;
const GSQ = { raptor: 25, player: 10, run: 3.6, feed: [0.3, 0.7], down: [20, 40], burrows: [3, 6], members: [4, 12], watch: [15, 60], spread: 5 };
// Western fence lizard (lzUpdate): states; the flight distance (m), dash speed (m/s), how long it stays hidden (s), the
// push-up bouts (males: one every 10-30 s, 3-8 bobs at 2 Hz), the stride (m), and the air temperature it needs (C).
const L_BASK = 150, L_ALERT = 151, L_PUSH = 152, L_TURN = 153, L_SPRINT = 154, L_HIDE = 155, L_MOVE = 156;
// a tile's own large reptiles (rpUpdate): on the bank, walking, in the water (floating, swimming, sunk to the eyes); a
// tortoise grazing, resting, still with its head drawn in
const RP_LIE = 160, RP_WALK = 161, RP_FLOAT = 162, RP_SWIM = 163, RP_SINK = 164, RP_GRAZE = 165, RP_REST = 166, RP_HIDE = 167;
// walk, dash (to the water), swim (m/s); flee: a player within it sends it off (m); bask: the hours a crocodile lies out
// on the bank (Nile crocodiles bask through the morning and late afternoon, in the water in the midday heat and the
// night; Downs et al. 2008); stride: a fraction of the body's length per leg cycle
const RP = { croc: { walk: 0.35, dash: 1.8, swim: 0.3, flee: 7, bask: [[7, 11], [15, 18]], stride: 0.35 },
  tortoise: { walk: 0.07, flee: 2.5, stride: 0.25 } };
// a tile's own snakes (snUpdate; fauna.json `reptile` 'snake'): basking stretched out or coiled, crawling, raised and
// alert, fleeing into cover, hidden in it
const SN_BASK = 170, SN_CRAWL = 171, SN_ALERT = 172, SN_FLEE = 173, SN_HIDE = 174;
const SN_STATES = { BASK: SN_BASK, CRAWL: SN_CRAWL, ALERT: SN_ALERT, FLEE: SN_FLEE, HIDE: SN_HIDE };   // for hood.js aiStep (a hooded snake's display, state Hood.SN_DISPLAY 175)
// crawl and dash (m/s) for a 0.4 kg snake, slower the heavier (times (0.4 kg / mass)^0.1, 0.5-1.1: a garter snake's
// dash is about 1 m/s, a python's crawl a slow glide); flee (m, times the root of the body's length in m: a player within
// it sends it to cover), alert (the same, times 1.8: it raises its head and watches first); hide (s in cover); bask and
// crawl (s); range (m from its cover it wanders to bask); cool (C: under it a basking snake coils, over hot it stays in
// cover)
const SNK = { crawl: 0.12, dash: 0.9, flee: 2.2, alert: 1.8, hide: [25, 60], bask: [40, 150], crawl_s: [6, 20], range: 7, cool: 22 };
const SL_CRAWL = 160, SL_REST = 161, SL_IN = 162;   // the banana slug (slUpdate)
const LIZ = { flee: 2, dash: 2, hide: 30, push: [10, 30], bobs: [3, 8], bobHz: 2, stride: 0.1, warm: 15, hot: 34, resolves: 2 };
// Air temperature (C) for the foothills at ~600 m (Placerville normals, rounded): the mean daily low and high by month,
// a low at 6:00 and a high at 15:00. For the lizards; nothing else reads it yet.
const T_LOW = [1, 2, 4, 6, 9, 13, 16, 15, 13, 9, 4, 1], T_HIGH = [13, 15, 17, 20, 25, 30, 34, 33, 30, 24, 17, 12];
export function airTemp(month, hour) {
  const m = month - 1.5, i = ((Math.floor(m) % 12) + 12) % 12, j = (i + 1) % 12, f = m - Math.floor(m);
  const lo = T_LOW[i] + (T_LOW[j] - T_LOW[i]) * f, hi = T_HIGH[i] + (T_HIGH[j] - T_HIGH[i]) * f;
  const h = hour < 6 ? hour + 24 : hour;
  const u = h <= 15 ? (h - 6) / 9 : 1 - (h - 15) / 15;   // up from 6:00 to 15:00, down to the next 6:00
  return lo + (hi - lo) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u))));
}
// Fox, coyote, lion and bear: speeds (m/s), stride (m per cycle at a walk; it lengthens with speed), half the body
// length (for the slope pitch), flee and flee-to distances (m), home range (m), when they are about (hour, season),
// climbing and pouncing chances. The bear flees from nothing (flee 0); a low player inside `charge` m gets a bluff
// charge of `chargeD` m (or a stare) and then it watches for `watch` s; it stays `feed` s at carrion within `scav` m.
const MAMMAL = {
  [FX]: { walk: 0.9, trot: 2.3, run: 5.5, stride: 0.6, half: 0.25, flee: 32, fleeTo: [40, 70], range: 110, climb: 0.35, pounce: 0.25,
    active: h => h < 9 || h > 16.5 },
  [CY]: { walk: 1.1, trot: 2.8, run: 7, stride: 0.8, half: 0.35, flee: 40, fleeTo: [60, 110], range: 220, climb: 0, pounce: 0.3,
    active: h => h < 9 || h > 16.5 },
  [ML]: { walk: 0.9, trot: 2.0, run: 6, stride: 1.0, half: 0.45, flee: 50, fleeTo: [60, 100], range: 250, climb: 0, pounce: 0,
    active: h => h < 8.5 || h > 17 },
  // dawn and dusk; all day in fall (hyperphagia: acorns); bedded through the summer midday; in winter only a warm midday
  [BE]: { walk: 1.0, trot: 2.6, run: 9, stride: 0.9, half: 0.5, flee: 0, fleeTo: [40, 80], range: 300, climb: 0, pounce: 0,
    charge: 8, chargeD: [3, 5], watch: [6, 10], feed: 60, scav: 300,
    active: (h, s) => s === 'fall' ? h > 5.5 && h < 20.5 : s === 'summer' ? (h > 5 && h < 10.5) || (h > 16.5 && h < 21.5)
      : s === 'winter' ? h > 10.5 && h < 15 : (h > 5.5 && h < 11.5) || (h > 14.5 && h < 20.5) },
  // the Hoh batch on the fox's machinery: the bobcat (dawn and dusk and often by day in the wet forest; mouses and pounces
  // on hares, voles and mice, does not climb here), the river otter (about at any hour along the water; no pounce)
  [BC]: { walk: 0.8, trot: 2.0, run: 7, stride: 0.6, half: 0.32, flee: 30, fleeTo: [40, 80], range: 200, climb: 0, pounce: 0.3,
    active: h => h < 10 || h > 15.5 },
  [OT]: { walk: 0.7, trot: 1.8, run: 4, stride: 0.34, half: 0.3, flee: 25, fleeTo: [30, 60], range: 160, climb: 0, pounce: 0,
    active: h => h < 11 || h > 14.5 },
};

// Acorn game (see the header): collector tasks, acorn searches per frame, and how keen each species is to forage
// by season (chance per decision). CARRY: where the acorn rides, in the model's space: the head part's pivot (py,
// pz), the point at the bill or mouth (ty, tz) and how the head turns (flick and pose gains, as animalModels.js).
const T_GET = 1, T_STORE = 2, T_DIG = 3, T_RAID = 4;
const S_RAIDP = 9, W_MOB = 14, J_RAID = 53;                 // v4: a squirrel or a jay at a granary hole; a woodpecker mobbing
const AWAY = { cycle: 100, out: 40 };                        // a family's gathering cycle (game s): out, then home
const DEFEND_R = 20, RAID_GUARD_R = 8, FLEE_R = 20, DRIVEN_T = 25;   // m, m, m (with the acorn), s an AI raider keeps off
const GUARD = { notice: 20, chase: 5 };                      // m: a squirrel notices a dig of its cache; chases a thief this close
const RAID_ODDS = { sq: { fall: 0.05, winter: 0.04 }, jay: { fall: 0.012, winter: 0.008 } };   // per squirrel pause; per jay-second perched
const SEARCHES = 2;
// What each machine's states mean in the shared vocabulary (activities.js ACT; animals.doing): 'act' or 'act:how'. A new
// state gets its row here; doingOf refines a few by context (the group's state, the water, the hour, a carcass, a task,
// a hunt). The machines by the kin they run (machineOf): sq the gray squirrel's, wp the woodpecker's, rv the raven's, dr
// the deer's, mm the fox's (coyote, lion, bear), rb the brush rabbit's, jk the jackrabbit's, vo the vole's, tk the
// turkey's, gs the ground squirrel's, lz the fence lizard's (rp a large reptile's, sn a snake's), sl the slug's, qu the
// quail's (the water birds' coveys too), sj the jays', hk the hawk's, tv the vulture's.
const DOING = {
  sq: { [S_PAUSE]: 'forage', [S_RUN]: 'travel', [S_CLIMB]: 'travel:climb', [S_DOWN]: 'travel:climb', [S_OUT]: 'travel:limb', [S_IN]: 'travel:limb',
    [S_SIT]: 'perch:limb', [S_WORK]: 'forage:cache', [S_EAT]: 'forage:eat', [S_RAIDP]: 'forage:raid' },
  wp: { [W_CLING]: 'forage:bark', [W_TOP]: 'perch:top', [W_FLY]: 'fly', [W_PICK]: 'forage:acorn', [W_MOB]: 'alert:mob', [S_RAIDP]: 'forage:bark' },
  rv: { [R_SOAR]: 'fly:soar', [R_GLIDE]: 'fly:glide', [R_CLIMB]: 'fly:climb', [R_PERCH]: 'perch', [R_GROUND]: 'forage:ground', [R_WALK]: 'forage:walk' },
  dr: { [D_WALK]: 'travel', [D_GRAZE]: 'forage:graze', [D_BED]: 'rest:bed' },
  mm: { [M_BED]: 'rest:bed', [M_STAND]: 'alert', [M_MOVE]: 'travel', [M_SNIFF]: 'forage:sniff', [M_POUNCE]: 'hunt:pounce', [M_FLEE]: 'flee', [M_CLIMB]: 'flee:tree',
    [M_TREE]: 'perch:limb', [M_DOWN]: 'travel:climb', [M_STALK]: 'hunt:stalk', [M_CROUCH]: 'hunt:crouch', [M_RUSH]: 'hunt:rush', [M_CHARGE]: 'alert:charge',
    [M_LEAP]: 'hunt:pounce', [M_FEED]: 'forage:kill', [M_FIX]: 'hunt:fix', [M_PAW]: 'hunt:pounce', [M_TOSS]: 'forage:kill', [M_DIGP]: 'hunt:dig' },
  rb: { [B_FORM]: 'rest:form', [B_FORAGE]: 'forage', [B_HOP]: 'travel', [B_SIT]: 'alert:sit', [B_FREEZE]: 'hide:freeze', [B_BOLT]: 'flee', [B_TOHOLE]: 'travel:home',
    [B_BURROW]: 'hide:burrow', [B_DIG]: 'nest:dig' },
  jk: { [JK_FORM]: 'rest:form', [JK_FEED]: 'forage', [JK_HOP]: 'travel', [JK_SIT]: 'alert:sit', [JK_FREEZE]: 'hide:freeze', [JK_BOLT]: 'flee' },
  vo: { [VL_RUN]: 'travel:runway', [VL_PAUSE]: 'forage', [VL_SIT]: 'alert:sit', [VL_HIDE]: 'hide', [VL_TOHOLE]: 'travel:home', [VL_TUN]: 'hide:burrow', [VL_DIG]: 'nest:dig' },
  tk: { [T_FORAGE]: 'forage', [T_SCRATCH]: 'forage:scratch', [T_WAIT]: 'forage', [T_FLY]: 'fly:up', [T_PERCH]: 'perch', [T_DOWN]: 'fly:down' },
  gs: { [G_FEED]: 'forage', [G_HOP]: 'forage', [G_SIT]: 'alert:sit', [G_SENTRY]: 'alert:sentry', [G_DIVE]: 'flee:burrow', [G_DOWN]: 'hide:burrow', [G_PEEK]: 'alert:peek' },
  lz: { [L_BASK]: 'bask', [L_ALERT]: 'alert', [L_PUSH]: 'court:pushup', [L_TURN]: 'alert', [L_SPRINT]: 'flee:cover', [L_HIDE]: 'hide', [L_MOVE]: 'travel' },
  rp: { [RP_LIE]: 'bask', [RP_WALK]: 'travel', [RP_FLOAT]: 'swim:float', [RP_SWIM]: 'swim', [RP_SINK]: 'hide:sink', [RP_GRAZE]: 'forage:graze', [RP_REST]: 'rest',
    [RP_HIDE]: 'hide:withdraw' },
  sn: { [SN_BASK]: 'bask', [SN_CRAWL]: 'travel', [SN_ALERT]: 'alert', [SN_FLEE]: 'flee:cover', [SN_HIDE]: 'hide', [Hood.SN_DISPLAY]: 'alert:display' },
  sl: { [SL_CRAWL]: 'travel', [SL_REST]: 'rest', [SL_IN]: 'hide:withdraw' },
  qu: { [Q_FORAGE]: 'forage', [Q_WAIT]: 'alert:crouch', [Q_FLY]: 'fly:flush', [Q_DIVE]: 'swim:dive' },
  sj: { [J_PERCH]: 'perch', [J_GROUND]: 'forage:ground', [J_FLY]: 'fly', [J_RAID]: 'forage:raid' },
  hk: { [H_SOAR]: 'fly:soar', [H_STOOP]: 'hunt:stoop', [H_PULL]: 'fly:climb', [H_MANTLE]: 'forage:kill' },
  tv: { [V_SOAR]: 'fly:soar', [V_GLIDE]: 'fly:glide' },
};
export const MACHINE_DOING = DOING;   // (read only: the tests and debugging list each machine's states)
const FORAGE = {
  [WP]: { fall: 0.55, winter: 0.3, spring: 0.12, summer: 0.12 },
  [SQ]: { fall: 0.2, winter: 0.12, spring: 0.05, summer: 0.05 },
  [RV]: { fall: 0.6, winter: 0.4, spring: 0.15, summer: 0.15 },
};
const CARRY = {
  [WP]: { py: 0.062, pz: 0.05, ty: 0.066, tz: 0.137, flick: 0.45, pose: 0 },
  [RV]: { py: 0.11, pz: 0.14, ty: 0.118, tz: 0.335, flick: 0.4, pose: 0 },
  [SQ]: { py: 0.12, pz: 0.09, ty: 0.125, tz: 0.192, flick: 0.35, pose: -0.2 },          // the procedural squirrel
  sqRig: { py: 0.116, pz: 0.106, ty: 0.1, tz: 0.172, flick: 0.35, pose: 0.75, cy: 0.099, cz: 0.017 },   // the drawn one (rodent rig)
  // the ground raven (raven_ground.glb): head pivot at the base of the neck, the acorn a little behind the bill tip
  rvGround: { py: RAVEN_GROUND.head[1], pz: RAVEN_GROUND.head[2], ty: RAVEN_GROUND.bill[1] - 0.004, tz: RAVEN_GROUND.bill[2] - 0.02, flick: 0.6, pose: 0 },
};
CARRY[WF] = CARRY[WP];
CARRY[SJ] = { py: 0.07, pz: 0.06, ty: 0.083, tz: 0.13, flick: 0.4, pose: 0 };     // the procedural scrub-jay's bill (animalModels.js)
CARRY[ST] = { py: 0.11, pz: 0.06, ty: 0.128, tz: 0.125, flick: 0.4, pose: 0 };    // the Steller's jay's

const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const monthOf = d => d.getMonth() + 1 + (d.getDate() - 1) / 31;   // 1 = 1 January
const FG_SEEN = { [TK]: 25, [GS]: 15, [LZ]: 3 };   // m from the player: the field guide's first-sighting card
// Noticing (2026-10-27, docs/games.md): perception.json `detects` says how far each species notices each other by
// sight, sound and scent. With the player in a species, notice[sp] is how far species sp notices the player; an animal
// is alert (head up, frozen, the sentinel up) within min(notice, ALERT_MAX) m, and the flee and flush radii below are
// capped by it, so a stalking lion is not fled until it is noticed. Alarm calls: a species in perception.json
// `alarm_calls` that notices the player within ALARM_NEAR m, when the player's species hunts anyone here (games.json relations), calls
// (once per ALARM_COOL s per species, the 'alarm' event); every animal of a species the player hunts within the
// call's carry is alarmed for ALARM_T s, and an alarmed animal goes to cover or flees as if the player were at its
// flee radius while it is within ALARM_REACT_R m of it.
const EYE_R = 320;   // m: how far a predator's eyes keep its prey alive and drawn (eyeOf), past their near cull
const ALERT_MAX = 120, ALARM_NEAR = 120, ALARM_T = 8, ALARM_COOL = 12, ALARM_REACT_R = 150, DEER_FLEE = 35;   // ALARM_NEAR: a watcher calls at a predator this close (and noticed), not one it merely sees far off
// A deer's turn (drSteer): at most w rad/s walking and fast fleeing; it walks on at full speed within go rad of its way,
// slows past it and stands to step round from stop rad (about 80 degrees). Standing, it steps round at slow rad/s to face
// a threat it is alert to more than face rad off, and, grazing, takes a new heading about every 1/graze s.
const DEER_TURN = { w: 2.2, fast: 6, go: 0.5, stop: 1.4, slow: 1.2, face: 0.7, graze: 0.07 };
// AI hunters (2026-10-27): the threat an animal reacts to is the nearest predator of it that it notices: the player (at
// notice[sp], as before) or an AI hunter, an animal whose species hunts it (games.json relations.predation), not bedded
// or up a tree, within HUNT.r m of the player (huntersOf, rebuilt every HUNT.every s), noticed at perception.json
// detects[prey][hunter] m and no more than 30 m above it. threat() picks it; the per-species updates feed its position
// to their alert, freeze, flee, bolt, flush and dive code where the player's was. The player as a camera stays the
// player's (field-guide sightings, the raven's low pass over a covey, the acorn game's raiders). Watchers call at an AI
// fox, coyote, lion or hawk (ALARM_AT) as at the player (aiAlarms; the same cooldown per watcher species), alarming
// that hunter's prey within the call's carry, who then flee from it. Hunts (huntStart): a lion in its hours stalks the
// nearest deer herd, jackrabbit or turkey flock within HUNT.lionR m (walking in, creeping the last HUNT.near m) and
// rushes at its run for HUNT.rushT s from HUNT.rush m, or as soon as the prey breaks within HUNT.rushFar m, then stands
// and goes back to its routine, at most once per HUNT.lionCool s. A fox or coyote trots at a vole, rabbit, jackrabbit
// or ground squirrel within HUNT.canidR m and pounces on it (a short run first if it bolts). A hawk stoops now and then
// (HUNT.hawk of its stoops) at a vole or ground squirrel. Nothing is caught yet: the hunter gives up after the rush.
// Kills (2026-10-28, the hunt archetype's end): a rush that reaches its prey, a pounce that lands, or the player's E
// within reach of prey its species hunts (reach by hunter) kills it with the chance given; the prey lies where it fell
// as carrion for t s (small prey small s), on its side, then goes (its cell's rebuild brings another in later). The
// scavengers of games.json relations.scavenge come: ravens circle in from scavR m and land beside it, vultures bring
// their circle over it, a coyote trots to it. Only KILLABLE species die: those without a flock, covey or colony whose
// unit the code keeps a member list for (the lizard, solitary, since 2026-10-30: the fox's pounce and the raven's and
// jay's takes land on it). feed: how long the lion crouches over its kill. The death (2026-10-30): a killed animal
// falls over `fall` s (lieStill): the roll onto its side and the drop of the legs under gravity (slow to start, hard
// at the ground), the gait's amplitude slackening to nothing and the pose going to the species' rest (REST_POSE: the
// deer's bed clip blended in at a third of its usual time, a lizard flat), instead of snapping onto its side.
// The tree squirrels die too (2026-11-14): no AI hunter picks one (the hunts' kinds below), so the deaths are a player's
// catch where the tile's relations give that hunter the squirrel, and the first session's one hawk (stoopTake). One
// killed up a tree drops to the ground under it (kill: dropH; lieStill).
const CARRION = { t: 600, small: 150, reach: { [ML]: 2.4, [CY]: 1.6, [FX]: 1.3, [HK]: 1.4, [RV]: 0.9, [SJ]: 0.6, [BC]: 1.4, [BA]: 1.6, [CR]: 0.7 }, lionCatch: 0.35, canidCatch: 0.4, scavR: 300, ravenStay: [20, 45], feed: 45, fall: 0.4 };
const VENOM_EMIT = 0.5;   // s between the venom's 'hp' events (venomTick)
const KILLABLE = new Set([DR, BK, JR, RB, VO, LZ, SH, DM, TC, EL, EB, YC, SR, RS, EN, WT, CF, SQ]);   // (+ 2026-11-06, the snakes' prey: the yellow-pine chipmunk, the shrew, the salamanders, the toad and the frog; pipeline/games.py snake_predation)   // (+ the elk, 2026-11-06: on the deer's machine, it dies as the deer does; the Serengeti's zebra, wildebeest and buffalo stand in on it)   // (+ the Hoh batch's hare, deer mouse and chipmunk: the bobcat's and the hawk's prey)
const REST_POSE = { [LZ]: -0.95 };   // the pose a dead body settles to (1 for the rest: the deer's bed, the small bodies' rest); the lizard flat
const HUNT = { r: 300, every: 0.3, lionR: 200, near: 60, stalk: 0.5, rush: 25, rushFar: 50, rushT: [4, 5], lose: 260, stalkMax: 180,
  lionCool: [60, 120], canidR: 60, trotMax: 25, pounceD: 2.4, chaseT: [2, 3.5], canidCool: [20, 45], look: [8, 16], hawk: 0.5, quail: 30,
  // the cat's catch (M_LEAP, 2026-10-30; docs/movement.md "The catch"): the rush's last bound from leapD m is a leap of leapT s and
  // leapH m onto the prey, landing with its forequarters over the prey's back (leapOver m short of it); the kill at the landing
  // within CARRION.reach, the miss a twist away (twistT s); then CARRION.feed s crouched over the kill, head low (M_FEED)
  leapD: 3.2, leapT: 0.45, leapH: 0.55, leapOver: 0.7, twistT: 0.4,
  // the canids' mousing pounce (M_FIX, M_POUNCE, M_PAW, M_TOSS): within pounceD m of the prey the hunter fixes it, frozen and
  // braced for fixT s with the head cocked to each side, then springs high and stiff-legged onto where the prey was (the
  // prey may have moved: the first pounce often misses), the forelegs straight for the jar, the head down at the forepaws at
  // the landing; a kill (within CARRION.reach, canidCatch) is taken with a head toss of tossT s and the nose down at it; a miss
  // gets pawHz quick paw strikes for pawT s, then the nose and paws dig at the spot
  fixT: [0.45, 0.8], tossT: 0.3, pawT: 0.75, pawHz: 4,
  // the hawk's catch (H_STOOP at prey, H_MANTLE): a stoop at a vole, rabbit, jackrabbit or lizard ends hawkOver m over it; in its
  // last hawkBrake s the body pitches up and the wings and tail flare (the brake) while the feet come forward (no leg parts yet:
  // tools/build_redtail.py deletes the feet); the kill at the end within CARRION.reach with hawkCatch; then it mantles over the kill
  // for mantleT s (wings half spread and drooped round it, the tail fanned, the head down and tearing) before it flaps up
  hawkBrake: 0.4, hawkOver: 0.35, hawkCatch: 0.4, mantleT: [18, 35] };
if (typeof globalThis !== 'undefined') { globalThis.__weCarrion = CARRION; globalThis.__weHunt = HUNT; }   // debugging: lionCatch = 1 makes every rush that reaches its prey a kill
const ALARM_AT = new Set([FX, CY, ML, HK, BC, BA]);
// A ground squirrel's burrow mouth: a dark hole in a low ring of bare dirt, 0.27 m across, coloured per vertex.
function burrowGeometry() {
  const R = [0, 0.045, 0.07, 0.15, 0.27], Y = [-0.03, 0, 0.022, 0.012, 0], C = [0x060504, 0x16110c, 0x6c5a46, 0x786650, 0x7d6b55], N = 14;
  const pos = [], col = [], c = new THREE.Color();
  const pt = (k, i) => { const a = i / N * TAU; return [Math.cos(a) * R[k], Y[k], Math.sin(a) * R[k]]; };
  const put = (k, i) => { pos.push(...pt(k, i)); c.setHex(C[k]); col.push(c.r, c.g, c.b); };
  for (let k = 0; k < R.length - 1; k++) for (let i = 0; i < N; i++) {
    put(k, i); put(k + 1, i + 1); put(k + 1, i);   // facing up
    put(k, i); put(k, i + 1); put(k + 1, i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
// the mirror (becomeMirror below): a run between two samples lasts their spacing clamped to [RUN_MIN, RUN_MAX] s, carries on
// EXTRA s past its end at its velocity, snaps over SNAP m or after HOLD s of silence
const MIRROR_RUN_MIN = 0.1, MIRROR_RUN_MAX = 1.2, MIRROR_EXTRA = 0.4, MIRROR_SNAP = 20, MIRROR_HOLD = 3;

// A point on an oak's trunk axis at height h above the ground, following the variant's lean (the
// same frame as acorns.js trunkPoint: limb along +y, rotateZ(lean), rotateY(leanDir + rot), scale).
export function trunkAt(oak, h, out) {
  const st = oak.stem, s = oak.scale;
  if (!st) { out.x = oak.x; out.y = oak.y + h; out.z = oak.z; out.r = oak.trunkR ? oak.trunkR * Math.max(0.35, 1 - h / Math.max(4, oak.height || 8)) : 0.25 * s; return out; }
  const sl = Math.sin(st.lean), cl = Math.cos(st.lean), A = st.leanDir + oak.rot;
  const t = (h + 0.3) / (s * cl);
  out.x = oak.x - sl * Math.cos(A) * t * s; out.y = oak.y + h; out.z = oak.z + sl * Math.sin(A) * t * s;
  out.r = s * (st.r0 + (st.r1 - st.r0) * Math.min(1, t / st.len));
  return out;
}
const forkHeight = oak => oak.stem ? Math.max(1.5, oak.scale * oak.stem.len * Math.cos(oak.stem.lean) - 0.3) : oak.conifer ? Math.min(14, Math.max(3, (oak.height || 10) * 0.3)) : 2.5;   // a conifer (the Douglas squirrel's): up to its first live limbs
const treeHeight = oak => Math.max(3, (oak.height || 8) * oak.scale);

// ---- the tile's own fauna (client/fauna.json, manifest layer client.fauna; tilepackage.js tile.fauna) -------------------
// The cast above is a North American one. A tile elsewhere says which of it belongs there and what else lives there:
// `gate` (with `allow`, the static species the tile's research or records list): every other static slot is never spawned
// here (add() refuses it, perceivedOf leaves it out: no cell, territory, grid, herd variant, flock, colony, burrow, water
// spawn, summon or carcass); a variant slot follows its base. `slots`: the tile's own species, each a STAND-IN on an
// existing species' (its `kin`'s) mesh, scaled (scaledModel) and tinted, running the kin's behaviour machine as the Hoh
// batch's slots run theirs (KIN), with the kin's per-species rules (HOH, MAMMAL, the cell rules by ID below), its group
// size (`group`), numbers from `density_km2` (the kin's spawn parameter scaled by density / expectedPerKm2(kin)),
// `night` (the jays' and the mammals' hours) and `water` (a water twin's rules: the mallard's, otter's or kingfisher's).
// The slots are appended to SPECIES and its tables when the tile's Animals is made (installFauna) and taken out again
// when it goes (restoreFauna, main.js disposeWorld; the next world's installFauna also restores first), so switching
// tiles never leaks slots. A tile without the layer: no gate, no slots, everything as before.
// A slot with its own `model` ({ path, kind: 'quadruped', skin }: a GLB under client/assets, tools/build_quadruped.py; or
// { path, kind: 'bird', archetype, skin: false }: tools/build_bird.py, on a bird template, animalModels.js faunaTemplate) is
// drawn by it as the static drawn quadrupeds are (a DRAWN entry for the slot, out again with the slot), still on its kin's
// rules; the stand-in body is its fallback (the mesh failed, or ?animals=proc / ?<code>=proc).
// ID[s]: the static slot whose identity rules slot s runs (itself for every static slot; the kin, or its water twin, for a
// stand-in): every `s === XX` identity test in the class reads ID[s], so a stand-in takes its kin's branch everywhere.
const STATIC_N = SPECIES.length, STATIC_PLAYABLE = PLAYABLE.length, STATIC_CONIFER = CONIFER_USERS.length, STATIC_TAG = TAG_DY.length;
const ID = SPECIES.map((sp, k) => k);
let GATE = null;                       // Set of the static codes allowed here, or null (no gate)
const FAUNA = { owner: null, codes: [] };
const GRP = {};                        // a stand-in's group size [lo, hi] (fauna.json `group`), over its kin machine's own
const WATERY = new Set();              // stand-ins kept to water with no water twin: only cells at running or standing water
// A slot's own day and rest (client/fauna.json active_hours, rest; pipeline/fauna_slots.py behaviour(): EltonTraits and
// PanTHERIA): ACT[slot] the 24 hours, 1 = about (the kin's clock where absent); REST_STAND the slots that rest on their feet
const ACT = {}, REST_STAND = new Set();
// A ground bird's way of life (fauna.json flightless, gait, habitat_density; pipeline/fauna_slots.py bird_life and gait:
// AVONET and the trait card's locomotion row), read by the turkey's and the quail's machines (tkUpdate, flockUpdate,
// tkFlush; coveyUpdate, flushCovey, quUpdate): FLIGHTLESS the slots that never take off (the flush becomes a run on the
// ground at the bird's cruise to where the flight would have gone; no roost in a tree: the night on the ground);
// BGAIT[slot] { speed, stride } the slot's walk and stride over its kin's (the kin's speeds and leg cycles times them),
// cruise (m/s) its run, flushR its flush distance over the kin's (the body's length ratio: a bigger bird flushes
// farther; Blumstein 2006, flight initiation distance rises with body size), open: a bird of open country (AVONET
// habitat density 3) picks its feeding patches by the least canopy, not the turkey's open oak woodland.
const FLIGHTLESS = new Set(), BGAIT = {};
const BG1 = { speed: 1, stride: 1, cruise: 0, flushR: 1, open: false };
const bg = s => BGAIT[s] || BG1;
const actAt = (s, h) => ACT[s][(((h | 0) % 24) + 24) % 24] === 1;
const STAND_IN_MAX = 48;               // the pipeline sends at most 40 mammals and birds and 6 reptiles and amphibians; each is one instanced draw (and a planar shadow for the big)
// A reptile's way on the fence lizard's machine (fauna.json `reptile`: pipeline/fauna_slots.py reptile_way): REPT[slot]
// 'bask' (the lizard's own: rocks, trunks, the ground beside them), 'water' (a crocodilian) or 'walk' (a tortoise), the
// last two run by rpUpdate; PUSHUP the slots whose males bob (fauna.json `pushup`: the iguanians, an agama); SZ[slot] the
// stand-in's scale (fauna.json `scale`: its body over the fence lizard's), for the lizard's metres (stride, flee).
const REPT = {}, PUSHUP = new Set(), SZ = {};
const WATER_IDS = new Set([KF, OT, GH, CM, MA]);
const WATER_TWIN = { [QU]: MA, [MQ]: MA, [SG]: MA, [FX]: OT, [CY]: OT, [BC]: OT, [ST]: KF, [SJ]: KF };
const NIGHT_PERCH = { n: [1, 1], h: [0.2, 0.2], beat: 6, move: [80, 200], ground: 0.05, flush: 12, hop: 0, night: true };   // a night bird on a jay's machine (the owls')
const FLAT_SEASON = { fall: 1, winter: 1, spring: 1, summer: 1 };
// A procedural model's colours times rgb (its vertex colours and the variant set); the geometry is the caller's own clone.
function tintedModel(m, rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3 || !rgb.every(Number.isFinite)) return m;
  for (const name of ['color', 'aColorB']) {
    const at = m.geometry.getAttribute(name); if (!at) continue;
    const A = at.array, n = at.itemSize;
    for (let i = 0; i < A.length; i += n) for (let c = 0; c < 3; c++) A[i + c] *= rgb[c];
    at.needsUpdate = true;
  }
  return m;
}
const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// A drawn model's tiers tinted as tintedModel tints a procedural body (fauna.json `tint`: pipeline/appearance.py
// model_tint, a recorded coat colour over the mesh's own). The loaded model is shared (the loader's cache: the player's
// body, a second visit), so each geometry is tinted once, marked with the tint it carries.
function tintedTiers(m, rgb) {
  if (!m?.tiers || !Array.isArray(rgb) || rgb.length < 3 || !rgb.every(Number.isFinite)) return m;
  const key = rgb.slice(0, 3).join(',');
  for (const geo of m.tiers) {
    if (!geo?.getAttribute || geo.userData.tint === key) continue;
    const was = geo.userData.tint ? geo.userData.tint.split(',').map(Number) : [1, 1, 1];
    for (const name of ['color', 'aColorB']) {
      const at = geo.getAttribute(name); if (!at) continue;
      const A = at.array, n = at.itemSize;
      for (let i = 0; i < A.length; i += n) for (let c = 0; c < 3; c++) A[i + c] *= rgb[c] / was[c];
      at.needsUpdate = true;
    }
    geo.userData.tint = key;
  }
  return m;
}
// A bird stand-in's wing re-made for its own species (birdWing.js): the kin's segmented wing at the slot's scale, shaped by
// the slot's Hand-Wing Index (fauna.json hand_wing_index, AVONET) and mass, so a falcon on the hawk's body gets a falcon's
// pointed wing and a harrier a slotted one
const ownWings = (m, f) => (m.wing && m.wingPlan && (Number.isFinite(f.hand_wing_index) || Number.isFinite(f.mass_kg))
  ? segmentWings(m, { hwi: f.hand_wing_index, mass: f.mass_kg, family: f.family }) : m);
// Put the tile's fauna in (owner: the Animals it belongs to); restores the static cast first.
function installFauna(fauna, owner) {
  restoreFauna(null);
  if (!fauna || typeof fauna !== 'object') return;   // no layer: the static cast, no gate (every tile before the pipeline wrote one)
  FAUNA.owner = owner;
  if (fauna.gate) GATE = new Set(Array.isArray(fauna.allow) ? fauna.allow : []);
  for (const f of (Array.isArray(fauna.slots) ? fauna.slots : []).slice(0, STAND_IN_MAX)) {
    if (!f || typeof f.code !== 'string' || !f.code) continue;
    if (INDEX[f.code] !== undefined) { if (GATE && INDEX[f.code] < STATIC_N) GATE.add(f.code); continue; }   // the client draws it already: allowed
    const K = INDEX[f.kin];
    if (K === undefined || K >= STATIC_N) { console.warn(`animals: fauna slot ${f.code}: no kin '${f.kin}' to stand in on`); continue; }
    // a snake (fauna.json `reptile` 'snake') is drawn by its own model alone: the fence lizard's body is no snake's
    if (f.reptile === 'snake' && !(f.model && typeof f.model === 'object' && f.model.kind === 'snake')) { console.info(`animals: fauna slot ${f.code}: a snake with no model of its own, not drawn`); continue; }
    const water = !!f.water && !WATER_IDS.has(ID[K]), I = water && WATER_TWIN[K] !== undefined ? WATER_TWIN[K] : K;   // I: the rules it runs
    const sK = SPECIES[K], sI = SPECIES[I], sc = Number.isFinite(f.scale) && f.scale > 0 ? clampN(f.scale, 0.05, 20) : 1;
    const d = SPECIES.length;
    const herd = f.archetype === HERD_ARCH, gMax = herd ? HERD_MAX : 40;   // a herd species' groups run to the hundreds (installHerds)
    const grp = Array.isArray(f.group) && f.group.length === 2 && f.group.every(Number.isFinite)
      ? [clampN(Math.round(Math.min(f.group[0], f.group[1])), 1, gMax), clampN(Math.round(Math.max(f.group[0], f.group[1])), 1, gMax)] : null;
    GROUP[d] = grp ? (grp[0] + grp[1]) / 2 : GROUP[I] || 1;
    if (grp) GRP[d] = grp;
    // numbers: the kin's spawn parameter times the density over the kin's own (per group: a bigger group, fewer groups)
    const e0 = expectedPerKm2(I), ratio = Number.isFinite(f.density_km2) && f.density_km2 > 0 && e0 > 0 ? f.density_km2 / e0 * (GROUP[I] || 1) / GROUP[d] : 1;
    const e = { code: f.code, one: f.one || f.common || f.code, many: f.many || f.one || f.common || f.code, common: f.common || f.one || f.code,
      salt: 20000 + seedOf(f.code, 0xfa) % 60000, cap: clampN(Math.max(Math.round(sI.cap * clampN(ratio, 0.5, 2)), 2 * (grp?.[1] || 2)), 4, herd ? HERD_CAP : 160), scale: 1,
      build: () => tintedModel(ownWings(scaledModel(sK.build(), sc), f), f.tint), standIn: { kin: sK.code, rules: sI.code, scale: sc, ...(f.reptile ? { reptile: f.reptile } : {}), ...(f.family ? { family: f.family } : {}), ...(typeof f.swims === 'boolean' ? { swims: f.swims } : {}), ...(Number.isFinite(f.mass_kg) ? { mass_kg: f.mass_kg } : {}) } };   // reptile, family, swims, mass: a snake's body for the player (playable.js snakeEntry)
    if (sK.planar || sI.planar) e.planar = true;
    if (sI.liveR) e.liveR = sI.liveR;
    if (f.bird ?? sK.bird) e.bird = true;
    if (f.archetype) e.archetype = f.archetype;
    if (Number.isFinite(f.mass_kg)) e.mass_kg = f.mass_kg;
    const spread = (G, p) => { p *= ratio; if (p > 0.9) { G /= Math.sqrt(p / 0.9); p = 0.9; } return [Math.max(150, G), Math.max(0.01, p)]; };
    if (sI.grid) [e.grid, e.p] = spread(sI.grid, sI.p || 1);
    else if (sI.territory) [e.territory, e.p] = spread(sI.territory, sI.p || 1);
    else e.k = clampN((sI.k || 0) * ratio, 1e-5, 1.5);
    SPECIES.push(e);
    ID[d] = I; KIN[d] = KIN[I]; BASE[d] = d;
    BODY_Y[d] = (BODY_Y[K] || 0) * sc; TAG_DY[d] = (TAG_DY[K] ?? 0.5) * sc;
    if (CULL[I]) CULL[d] = CULL[I] * Math.max(1, Math.sqrt(sc));
    if (Array.isArray(f.active_hours) && f.active_hours.length === 24) ACT[d] = Uint8Array.from(f.active_hours, v => (v ? 1 : 0));
    if (f.rest === 'stand') REST_STAND.add(d);
    if (f.bird ?? sK.bird) {
      const G = f.gait && typeof f.gait === 'object' ? f.gait : {}, num = (v, lo, hi, dflt) => Number.isFinite(v) && v > 0 ? clampN(v, lo, hi) : dflt;
      BGAIT[d] = { speed: num(G.speed_k, 0.2, 6, 1), stride: num(G.stride_k, 0.2, 6, 1), cruise: num(G.cruise_mps, 0.5, 25, 0),
        flushR: clampN(sc, 0.5, 4), open: f.habitat_density === 3 };
      if (f.flightless === true) FLIGHTLESS.add(d);
      e.standIn.flightless = f.flightless === true;
      if (f.gait) e.standIn.gait = { speed: BGAIT[d].speed, stride: BGAIT[d].stride, cruise: BGAIT[d].cruise, top: num(G.top_mps, 0.5, 30, 0) };
    }
    if (MAMMAL[I]) MAMMAL[d] = ACT[d] ? { ...MAMMAL[I], active: h => actAt(d, h) } : f.night === true ? { ...MAMMAL[I], active: h => h < 8 || h > 17.5 } : MAMMAL[I];
    if (HOH[I]) HOH[d] = { ...HOH[I] };
    if (f.night === true && (KIN[I] === ST || KIN[I] === SJ)) HOH[d] = { ...(HOH[d] || NIGHT_PERCH), night: true };
    if (grp && HOH[d]?.n) HOH[d].n = grp;
    if (FG_SEEN[I]) FG_SEEN[d] = FG_SEEN[I];
    if (REST_POSE[I] !== undefined) REST_POSE[d] = REST_POSE[I];
    if (CARRION.reach[I] !== undefined) CARRION.reach[d] = CARRION.reach[I] * sc;
    if (UPRIGHT.has(K)) UPRIGHT.add(d);
    if (KILLABLE.has(I)) KILLABLE.add(d);
    if (ALARM_AT.has(I)) ALARM_AT.add(d);
    if (water && I === K) WATERY.add(d);
    const statConifer = CONIFER_USERS.slice(0, STATIC_CONIFER);   // the near set's trees indexed for it (indexConifers: its conifers, and standInTree)
    if (statConifer.includes(sI.code) || statConifer.includes(SPECIES[KIN[I]].code) || [SQ, SJ, ST].includes(KIN[I])) CONIFER_USERS.push(f.code);
    if (I !== BS) PLAYABLE.push(d);
    // its own body (fauna.json `model`): a drawn mesh like the static quadrupeds' (DRAWN), at its real size (the slot's
    // scale stays 1; the procedural fallback above keeps its baked scale), on its kin's template or one by what it is
    // (animalModels.js faunaTemplate), switched like the kin's (lod) times the size ratio
    if (ID[I] === LZ && I < STATIC_N && (f.reptile === 'bask' || f.reptile === 'water' || f.reptile === 'walk' || f.reptile === 'snake')) {
      REPT[d] = f.reptile; SZ[d] = sc;
      if (f.pushup === true) PUSHUP.add(d);
      if (sI.liveR) e.liveR = sI.liveR * Math.max(1, Math.sqrt(sc));   // a crocodile is seen farther than a fence lizard
      if (Number.isFinite(f.mass_kg) && f.mass_kg > 1) KILLABLE.delete(d);   // no hawk's or bobcat's prey
      TAG_DY[d] = (TAG_DY[K] ?? 0.5) * Math.sqrt(sc);   // a long, low body: its name a little over its back, not its length's height
    }
    // A kin drawn by two models (DRAWN hybrid: the raven's standing mesh and its procedural flier, swapped at touchdown
    // and take-off) gives a slot none of its own, but for a bird's (2026-11-27, the black-billed magpie): a pipeline
    // bird stands with its wings folded and flies on its own flight cards, one model for the ground and the air, so
    // the slot is drawn as any other drawn bird's (no swap, no lift) and the raven's machine poses it (extra()).
    const M = f.model, KD = DRAWN[K];
    if (M && typeof M === 'object' && (M.kind === 'quadruped' || M.kind === 'bird' || M.kind === 'reptile' || M.kind === 'snake' || M.kind === 'rodent') && typeof M.path === 'string' && (!KD?.hybrid || M.kind === 'bird')) {
      const tpl = faunaTemplate(KD?.load, f), skin = M.skin !== false, lod0 = (KD?.lod || [30, 90]).map(r => r * sc);
      const l0 = clampN(lod0[0], 4, 120), l1 = clampN(lod0[1], l0 * 1.5, 360);
      DRAWN[d] = { name: f.code, param: f.code, load: () => loadFaunaModel(M.path, tpl, { skin, hwi: f.hand_wing_index, family: f.family }).then(m => tintedTiers(m, f.tint)), lod: [l0, l1], planar: !!(KD ? KD.planar : sK.planar), fauna: tpl };
      e.standIn.model = M.path;
    }
    INDEX[f.code] = d; SUIT[f.code] = SUIT[sI.code]; SEASON[f.code] = FLAT_SEASON;
    // a snake's own habitats on this tile, from its records (fauna.json habitat_affinity, pipeline/fauna_slots.py) in place of its kin's table
    if (f.reptile === 'snake' && f.habitat_affinity?.classes && typeof f.habitat_affinity.classes === 'object') SUIT[f.code] = Object.fromEntries(Object.entries(f.habitat_affinity.classes).map(([c, v]) => [+c, +v || 0]));
    FAUNA.codes.push(f.code);
  }
}
// ---- herds of hundreds (client/herds.json, pipeline/herds.py; 2026-11-07) ------------------------------------------------
// A herd species (fauna.json archetype 'grazing or browsing herd', and the static elk and mule deer) gathers where the
// pipeline's aggregation rule puts it: per season, a few herds with a centre (x east, n north of the tile's south-west
// corner, metres), a size and a radius, on the open, low, watered ground of the seasonal range. A slot with a plan for the
// season is spawned from it (spawnHerds) and not from the cells; every other slot and season as before. HERD_MAX: the
// ceiling on one herd (the frame budget's); HERD_CAP: on one slot's pool (two big herds in view).
const HERD_ARCH = 'grazing or browsing herd', HERD_MAX = 400, HERD_CAP = 900;
// The motion archetypes (herdSteer; 2026-11-08): Couzin's zones of repulsion, orientation and attraction (zor, zoo, zoa,
// in body lengths), the rear blind half-angle (rad) and the heading noise (rad); speeds (m/s) grazing on (walk), to
// water (trot), stepping (step), in flight (flee, gallop); the flight's end (stopR, m from the threat) and the chance of
// turning to look back (look); how far an informed member looks for forage (reach, m) and the weight of its goal for
// forage and water; hours between drinks (thirst; 0: none) and intake (forage units a second for a 500 kg grazer,
// scaled by mass^0.75: 2 % of body mass a day over twelve hours' grazing, about 0.6 kg a unit). Chosen from the body
// (motionOf), not the species: a large bovid's tight herd (bison graze shoulder to shoulder), a cervid's or antelope's
// looser one (elk, deer, pronghorn, sheep), a grazing flock (geese, cranes), a raft (ducks, coots), and the field
// flocks that murmur (starlings, blackbirds: air, the murmuration's own zones and speed).
const MOTION_NB = 7, MOTION_INF = 2.5, MOTION_QUORUM = 0.62;
const MOTION = {
  tight: { zor: 1.0, zoo: 3.2, zoa: 9, blind: 0.6, noise: 0.1, walk: 0.7, trot: 1.4, step: 0.6, flee: 4.5, gallop: 11, stopR: 170, look: 0.8, reach: [45, 110], wForage: 0.8, wWater: 1.4, thirst: 20, intake: 3.9e-4 },
  loose: { zor: 1.6, zoo: 5.5, zoa: 16, blind: 0.7, noise: 0.16, walk: 0.8, trot: 1.6, step: 0.6, flee: 5, gallop: 12, stopR: 260, look: 0.9, reach: [50, 130], wForage: 0.8, wWater: 1.4, thirst: 18, intake: 3.9e-4 },
  geese: { zor: 1.1, zoo: 3.0, zoa: 9, blind: 0.5, noise: 0.18, walk: 0.35, trot: 0.6, step: 0.35, flee: 0, gallop: 0, stopR: 0, look: 0, reach: [25, 60], wForage: 0.7, wWater: 0, thirst: 0, intake: 3.9e-4 },
  raft: { zor: 1.2, zoo: 4.0, zoa: 12, blind: 0.5, noise: 0.2, walk: 0.3, trot: 0.5, step: 0.3, flee: 0, gallop: 0, stopR: 0, look: 0, reach: [], wForage: 0, wWater: 0, thirst: 0, intake: 0 },
  murmur: { zor: 1.0, zoo: 3.5, zoa: 10, blind: 0.45, noise: 0.12, walk: 0.35, trot: 0.6, step: 0.35, flee: 0, gallop: 0, stopR: 0, look: 0, reach: [20, 50], wForage: 0.6, wWater: 0, thirst: 0, intake: 3.9e-4,
    air: { speed: 11, zor: 1.6, zoo: 6, zoa: 16, blind: 0.4, noise: 0.06, roostR: 80, lo: 25, hi: 110 } },
};
function motionOf(s) {
  const fl = FLOCK[s]; if (fl) return fl === 'grazer' ? 'geese' : fl === 'water' ? 'raft' : 'murmur';
  const si = SPECIES[s]?.standIn; return si && si.family === 'Bovidae' && (si.mass_kg || 0) > 200 ? 'tight' : 'loose';
}
const ELK_BAND = { base: 0.09, winter: 0.36, mid: 0.70, summer: 1.05 };   // the elk's elevation band as fractions of the tile's height span (spawnCell)
const AGG_GOAL_S = 300;
const FLEE_ON = 90;   // m an alarmed herd member runs at least beyond where the alarm found it (drUpdate)
const HERD_OPT_S = 20;   // s between a herd's readings of the land round it (herdOptions)
const MUR_S = 240;   // s a dusk murmuration lasts (murStep)
const TRAIL_PAINT_S = 2;   // s between paints of the changed trail cells on the ground (paintTrails)   // s between a far herd's goals (aggStep)
const HERD_MOVE = 0.5;   // m a herd's centre moves before the host sends its row again (herdRows)
const FLOCK_FLUSH = 45, FLOCK_BEAT = 3.2;   // a flock's flush distance (m, the danger's base) and a 3 kg bird's wingbeats per second (flockStep, skeins)
const SKEIN_PX = 8, SKEIN_GROW = 12;         // a skein bird's least wingspan on screen (px) and most growth (skeinUpdate)
const FAR_TPL = 8, FAR_PX = 3, FAR_GROW = 5, FAR_STEP = 0.25;   // the far tier (farHerds): pose rows, a far body's least length in px and most growth, the rewrite interval
const HERDS = {};                      // slot -> { season: [{ x, n, count, r }] }
const HERD_RUT = {};                   // slot -> [first, last] month of the rut (herds.json rut: library/herds/species.json)
const FLOCK = {};                      // slot -> 'grazer' | 'water' | 'field': a bird whose planned herds are flocks (herds.json flocks)
const SKEINS = {};                     // slot -> { spring, fall: skein plan } (herds.json skeins; skeinPlan.js)
const STATIC_CAP = SPECIES.map(sp => sp.cap);   // a plan raises a static slot's pool (the elk's); restoreFauna puts it back
function installHerds(herds) {
  if (!herds || typeof herds.herds !== 'object' || !herds.herds) return;
  for (const [code, bySeason] of Object.entries(herds.herds)) {
    const s = INDEX[code]; if (s === undefined || !bySeason || typeof bySeason !== 'object') continue;
    const plan = {}; let need = 0;
    for (const [season, list] of Object.entries(bySeason)) {
      if (!Array.isArray(list)) continue;
      const hs = list.filter(h => h && [h.x, h.n, h.count, h.r].every(Number.isFinite) && h.count >= 1)
        .map(h => ({ x: h.x, n: h.n, count: Math.min(HERD_MAX, Math.round(h.count)), r: clampN(h.r, 4, 400) }));
      if (!hs.length) continue;
      plan[season] = hs;
      const top = hs.map(h => h.count).sort((a, b) => b - a);
      need = Math.max(need, top[0] + (top[1] || 0));
    }
    if (!Object.keys(plan).length) continue;
    HERDS[s] = plan;
    const sp = SPECIES[s];
    sp.cap = Math.max(sp.cap, Math.min(HERD_CAP, Math.ceil(need * 1.1)));
    for (let v = 0; v < SPECIES.length; v++) if (SPECIES[v].variantOf === s) SPECIES[v].cap = Math.max(SPECIES[v].cap, Math.ceil(sp.cap * 0.25));   // the static elk's bulls (EB)
    const rut = herds.rut?.[code]; if (Array.isArray(rut) && rut.length === 2 && rut.every(Number.isFinite)) HERD_RUT[s] = rut;
    const fl = herds.flocks?.[code]?.guild; if (fl === 'grazer' || fl === 'water' || fl === 'field') FLOCK[s] = fl;
  }
  for (const [code, bySeason] of Object.entries(herds.skeins || {})) {
    const s = INDEX[code]; if (s === undefined || !bySeason || typeof bySeason !== 'object') continue;
    const ok = p => p && Number.isFinite(p.per_hour) && p.per_hour > 0 && Number.isFinite(p.heading_deg);
    const pl = {}; for (const season of ['spring', 'fall']) if (ok(bySeason[season])) pl[season] = bySeason[season];
    if (Object.keys(pl).length) SKEINS[s] = pl;
  }
}
// Take the tile's fauna out again (owner: only when it is still that Animals' own; null: whatever is in).
function restoreFauna(owner) {
  if (owner && FAUNA.owner !== owner) return;
  for (const k of Object.keys(HERDS)) delete HERDS[k];
  for (const k of Object.keys(HERD_RUT)) delete HERD_RUT[k];
  for (const T of [FLOCK, SKEINS]) for (const k of Object.keys(T)) delete T[k];
  for (let k = 0; k < STATIC_N; k++) SPECIES[k].cap = STATIC_CAP[k];
  for (let k = STATIC_N; k < SPECIES.length; k++) {
    for (const T of [HOH, CULL, GROUP, MAMMAL, FG_SEEN, REST_POSE, CARRION.reach, GRP, DRAWN]) delete T[k];
    UPRIGHT.delete(k); KILLABLE.delete(k); ALARM_AT.delete(k);
  }
  for (const c of FAUNA.codes) { delete INDEX[c]; delete SUIT[c]; delete SEASON[c]; }
  for (const A of [SPECIES, KIN, BASE, BODY_Y, ID]) A.length = STATIC_N;
  TAG_DY.length = STATIC_TAG; PLAYABLE.length = STATIC_PLAYABLE; CONIFER_USERS.length = STATIC_CONIFER;
  WATERY.clear(); REST_STAND.clear(); FLIGHTLESS.clear(); PUSHUP.clear(); for (const k of Object.keys(REPT)) { delete REPT[k]; delete SZ[k]; } for (const k of Object.keys(ACT)) delete ACT[k]; for (const k of Object.keys(BGAIT)) delete BGAIT[k]; FAUNA.codes = []; FAUNA.owner = null; GATE = null;
}
// The slots running slot k's identity rules (k and the stand-ins on it): the group and territory spawns, the coveys.
const slotsOf = (...ks) => { const out = []; for (let s = 0; s < SPECIES.length; s++) if (ks.includes(ID[s])) out.push(s); return out; };
// A stand-in's group size (GRP) over the kin machine's own n; a static slot keeps n (and draws nothing more from rnd).
const grpN = (s, n, rnd) => { const g = GRP[s]; return g ? g[0] + Math.floor(rnd() * (g[1] - g[0] + 1)) : n; };

export class Animals {
  constructor({ tile, scene, flight, veg, atmosphere, camera, identify = null, game = null }) {
    Object.assign(this, { tile, flight, veg, camera, identify, atmosphere, game });   // game: the acorn game (acorns.js), or null
    installFauna(tile.fauna || null, this);   // the tile's own fauna (client/fauna.json): the gate and the stand-in slots, before any per-slot table
    installHerds(tile.herds || null);         // where its herds gather (client/herds.json): before the pools are sized
    this.searches = SEARCHES;
    // v4: families by granary (rebuilt with the live set), raiders the families may chase
    this.fams = new Map(); this.threats = new Map();
    this.notice = SPECIES.map(() => Infinity); this.preyOf = new Set(); this.alarmCool = {}; this.lastAlarm = null; this.carrion = []; this.lastKill = null;   // noticing (ALERT_MAX above); carrion (CARRION)
    if (game) { game.animals = this; game.on?.('dig', e => this.onDig(e)); }
    // Animals stand on the terrain as drawn this frame (tilepackage.js Heightfield.ground: the near fine mesh of the
    // lidar ground where the tile has one, else the 10 m mesh with each square split SW-NE), which in a hollow runs
    // above the bilinear height field and would bury a bedded deer or hide a vole. Same sampler as flight.meshAt.
    const hts = tile.heights;
    this.heights = { at: (x, north) => hts.ground(x, north), atXZ: (x, z) => hts.ground(x, -z) };
    this.group = new THREE.Group(); this.group.name = 'animals'; scene.add(this.group);
    this.names = Object.fromEntries((tile.species || []).map(s => [s.code, s.common]));
    { const order = SPECIES.map((sp, k) => k).sort((a, b) => (expectedPerKm2(b) - expectedPerKm2(a)) || (a - b));   // the abundant first
      this.rarity = new Float32Array(SPECIES.length); order.forEach((k, i) => { this.rarity[k] = i / Math.max(1, order.length - 1); }); }
    this.time = 0; this.season = null; this.hour = 9;
    this.list = []; this.byId = new Map(); this.bySpecies = SPECIES.map(() => []);
    this.lastCenter = null; this.vegVersion = -1; this.dirty = true;
    this.observer = null; this.perceived = new Set();
    this.held = new Map(); this.freed = new Set();   // the spirit's: animals the player is in, and ones it has left
    // the shared animals (animalNet.js; docs/multiplayer.md "Shared animals"): this page the host (mirror false: the AI
    // runs here, for every player in the world) or a mirror (the host's animals drawn from its stream, no AI); byN the
    // stream's numbers; mgroups the mirrored groups; centres where the other players are (the host simulates round
    // them and the species they perceive: sim); remotes the group members' bodies (players.js), mirrored the same way
    this.mirror = false; this.relay = null; this.byN = new Map(); this.mgroups = new Map(); this.centres = []; this.lastCentres = [];
    this.remotes = new Map(); this.sim = SPECIES.map(() => true); this.simSet = null; this.catchPending = 0; this.onCaught = null; this.onMiss = null;
    this.ms = 0; this.counts = new Int32Array(SPECIES.length); this.lastDescribe = -1e9; this.text = '–';
    this.prior = null; this.priorReady = false; this.priorDeadline = performance.now() + 4000;
    this.loadPrior();
    // one InstancedMesh per species
    this.meshes = SPECIES.map((sp, k) => {
      const model = sp.build();
      const geo = model.geometry;
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(sp.cap * 4), 4); anim.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aAnim', anim);
      const mesh = new THREE.InstancedMesh(geo, animalMaterial(atmosphere, model), sp.cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0; mesh.frustumCulled = false; mesh.name = sp.one;
      mesh.castShadow = mesh.receiveShadow = true;   // receive: patchLambert's csmShadow; cast: the proxies below
      this.group.add(mesh);
      sp.tris = model.tris; sp.model = model;
      if (PLAYABLE.includes(k)) { selfLit(mesh.material); mesh.layers.enable(1); }   // layer 1: redrawn over the spirit's post pass
      return mesh;
    });
    // Shadow casters (see the header): every species on the near cascade through shadows.js
    // addCaster, which follows the mesh's count, visibility and instance buffer itself; deer also a
    // planar shadow.
    this.listeners = {};
    this.planars = SPECIES.map(() => null);
    SPECIES.forEach((sp, k) => {
      const mesh = this.meshes[k];
      mesh.customDepthMaterial = animalDepthMaterial(sp.model);
      addCaster(mesh, { cascades: [0], simple: false });
      if (sp.planar) {
        const ps = new THREE.InstancedMesh(mesh.geometry, planarShadowMaterial(sp.model, { nearFade: true }), sp.cap);
        ps.instanceMatrix = mesh.instanceMatrix; ps.count = 0; ps.frustumCulled = false; ps.name = `${sp.one} shadow`; ps.renderOrder = 1;
        this.group.add(ps); this.planars[k] = ps;
      }
    });
    this.planar = this.planars[DR];
    // ground squirrel burrow mouths (colonyUpdate): a dark hole in a ring of bare dirt, one draw for all of them
    this.colonies = []; this.flocks = []; this.burrowN = 0;
    {
      const bm = new THREE.MeshLambertMaterial({ vertexColors: true });
      atmosphere.patchLambert(bm);
      this.burrows = new THREE.InstancedMesh(burrowGeometry(), bm, 120);
      this.burrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.burrows.count = 0; this.burrows.frustumCulled = false; this.burrows.name = 'ground squirrel burrows'; this.burrows.receiveShadow = true;
      this.group.add(this.burrows);
    }
    this.fgSeen = new Set(); this.lzBudget = LIZ.resolves;
    if (identify) identify.animals = this;   // animal species cards (identify.js)
    // how far each species' body drops when bedded (pose 1): the drawn mesh's when it is on, else the procedural's
    this.drops = SPECIES.map(sp => sp.model.drop || 0); this.poseMax = SPECIES.map(sp => sp.model.poseMax || 1);
    this.month = 10.5;
    this.tris = Object.fromEntries(SPECIES.map(sp => [sp.one, sp.tris]));
    // oak lookup (rebuilt when the vegetation rebuilds); conifer lookup (rebuilt when the near set refreshes)
    this.oaks = []; this.oakGrid = new Map(); this.granary = new Uint8Array(0);
    this.conifers = []; this.coniferGrid = new Map(); this.nearVersion = -1;
    // temporaries
    this._t = { x: 0, y: 0, z: 0, r: 0 }; this._p = new THREE.Vector3(); this._q = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._s = new THREE.Vector3(); this._m = new THREE.Matrix4();
    this._sqF = new THREE.Vector3(); this._sqN = new THREE.Vector3(); this._sqX = new THREE.Vector3(); this._sqM = new THREE.Matrix4(); this._sqE = new THREE.Euler(0, 0, 0, 'YXZ');
    // name tags
    this.tagGroup = new THREE.Group(); this.tagGroup.renderOrder = 19; this.group.add(this.tagGroup);
    this.coveys = []; this.mcoveys = []; this.wcoveys = []; this.frame = 0; this.camPos = camera.position;
    this.tagPool = []; this.tagMats = {}; this.tagged = [];
    this.setObserver((typeof window !== 'undefined' && window.__we?.playerSpecies) || 'corvus_corax');
    // drawn meshes (DRAWN): per species { on, tiers, planar, loading, casting }, filled by setMesh
    this.drawn = {}; this.lodForce = {}; this._dc = [0, 0, 0];
    this.anim2 = SPECIES.map((sp, k) => DRAWN[k] ? new Float32Array(sp.cap * 4) : null);
    this.clip = SPECIES.map((sp, k) => DRAWN[k] ? new Float32Array(sp.cap * 4) : null);   // aClip for the skinned models (deer, buck)
    this.bend = SPECIES.map((sp, k) => DRAWN[k] ? new Float32Array(sp.cap * 4) : null);   // aBend: their spine, head and legs' step in a turn
    this.debugIds = new Set(); this.debugN = 0;
    this._legInp = { x: 0, y: 0, z: 0, yaw: 0, size: 1, v: 0, wr: 0, pose: 0, flick: 0, bend: 0, twitch: 0, ears: NaN, air: false, dig: 0, floor: null, terrain: (x, z) => this._legInp.floor ?? this.heights.atXZ(x, z) };   // the leg engine's input (legs.js); floor: a burrow's (lagoInput)
    const q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
    this.fixedDate = parseDate(q.get('date'));   // ?date=MM-DD: the month (lizards, ground squirrels, antlers) follows it
    this.feetMarks = q.get('feet') === '1';      // ?feet=1: the leg engine's plant points marked (legs.js FootMarks)
    for (const k of Object.keys(DRAWN)) {
      const D = DRAWN[k], proc = q.get(D.param) === 'proc' || (D.alias && q.get(D.alias) === 'proc') || q.get('animals') === 'proc';
      if (!proc) this.setMesh(+k, true);
    }
  }

  // ---- drawn meshes (see DRAWN) ------------------------------------------------------------------------
  get deerMesh() { return !!this.drawn[DR]?.on; }
  set deerMesh(on) { this.setMesh(DR, !!on); }
  get deerLodForce() { return this.lodForce.deer ?? null; }
  set deerLodForce(t) { this.lodForce.deer = t; }
  // which: a species index, DRAWN name ('deer', 'squirrel', 'quail', 'scrub-jay') or URL param ('jay').
  async setMesh(which, on) {
    const k = typeof which === 'number' ? which : +Object.keys(DRAWN).find(i => DRAWN[i].name === which || DRAWN[i].param === which);
    const D = DRAWN[k]; if (!D) return;
    const st = this.drawn[k] ||= { on: false, tiers: null, planar: null, loading: null, casting: false };
    st.on = !!on;
    if (st.on && !st.tiers) {
      if (!st.loading) st.loading = D.load().then(model => this.buildTiers(k, model))
        .catch(e => console.warn(`${D.name} mesh failed to load; drawing the procedural ${D.name}`, e));
      await st.loading;
    }
    if (!st.tiers) { st.on = false; return; }   // fallback: the procedural model stays
    const proc = this.meshes[k], use = st.on;
    proc.material.visible = !use;
    const mdl = use ? st.model : SPECIES[k].model;
    this.drops[k] = mdl.drop || 0; this.poseMax[k] = mdl.poseMax || 1;
    if (use !== st.casting) {
      st.casting = use;
      if (use) { removeCaster(proc); for (const m of st.tiers) addCaster(m, { cascades: [0], simple: false }); }
      else { for (const m of st.tiers) removeCaster(m); addCaster(proc, { cascades: [0], simple: false }); }
    }
    for (const m of st.tiers) m.visible = false;
    if (st.planar) for (const m of st.planar) m.visible = false;
  }
  meshOn(k) { const st = this.drawn[k]; return !!(st && st.on && st.tiers); }
  // The player's own animal (squirrelControl.js) draws from the same model as the AI's: the drawn mesh's lod0 once it
  // has loaded (else the procedural model), with its rig and template values. Resolves to { model, geometry, drawn, sp };
  // sp is the species slot carryPoint() takes.
  // air: a hybrid's flying model (the crow's procedural flyer, flierControl.js); a species with no drawn mesh (the slug) by its name.
  async playerModel(which = 'squirrel', { air = false } = {}) {
    let k = +Object.keys(DRAWN).find(i => DRAWN[i].name === which);
    if (!(k >= 0)) k = SPECIES.findIndex(sp => sp.one === which);
    const st = this.drawn[k]; if (st?.loading) await st.loading;
    return this.meshOn(k) && !(air && DRAWN[k]?.hybrid) ? { model: st.model, geometry: st.tiers[0].geometry, drawn: true, sp: k }
      : { model: SPECIES[k].model, geometry: this.meshes[k].geometry, drawn: false, sp: k };
  }
  buildTiers(k, model) {
    const sp = SPECIES[k], cap = sp.cap, D = DRAWN[k], st = this.drawn[k];
    st.model = model;
    // the leg engine (legs.js, gait.js): a skinned quadruped with a skeleton runs live within D.lod[1] of the eye (its
    // rows in the clip texture, SKIN_LIVE); the rest draw the engine's baked cycles
    if (model.legs) st.legs = new LegsPool(model, cap, this.tile?.locomotion?.species?.[sp.code] || null, { liveR: D.lod[1], marks: this.feetMarks ? this.group : null });
    st.tiers = model.tiers.map((geo, t) => {
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); anim.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aAnim', anim);
      if (hasAnim2(model)) { const a2 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a2.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aAnim2', a2); }
      if (model.skin) {
        const ac = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); ac.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aClip', ac);
        const ab = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); ab.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aBend', ab);
      }
      const m = new THREE.InstancedMesh(geo, animalMaterial(this.atmosphere, model, { map: model.maps?.[t] || null }), cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0; m.frustumCulled = false; m.name = `${D.name} mesh lod${t}`; m.visible = false;
      m.castShadow = m.receiveShadow = true;
      m.customDepthMaterial = animalDepthMaterial(model);
      if (PLAYABLE.includes(k)) { selfLit(m.material); m.layers.enable(1); }
      this.group.add(m);
      return m;
    });
    st.planar = D.planar ? st.tiers.map((m, t) => {
      const ps = new THREE.InstancedMesh(m.geometry, planarShadowMaterial(model, { nearFade: true }), cap);
      ps.instanceMatrix = m.instanceMatrix; ps.count = 0; ps.frustumCulled = false; ps.name = `${D.name} mesh shadow lod${t}`; ps.renderOrder = 1; ps.visible = false;
      this.group.add(ps);
      return ps;
    }) : null;
    if (D.hybrid) {   // the flying model in the air: the procedural geometry with its own instance buffers (tier 3)
      const pm = sp.model, geo = pm.geometry.clone();
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); anim.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aAnim', anim);
      const m = new THREE.InstancedMesh(geo, animalMaterial(this.atmosphere, pm), cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0; m.frustumCulled = false; m.name = `${D.name} mesh air`; m.visible = false;
      m.castShadow = m.receiveShadow = true;
      m.customDepthMaterial = animalDepthMaterial(pm);
      if (PLAYABLE.includes(k)) { selfLit(m.material); m.layers.enable(1); }
      this.group.add(m);
      st.tiers.push(m);
      (this.gmOf ||= {})[k] ||= new Uint8Array(cap); if (ID[k] === RV) this.rvGM = this.gmOf[k];   // per slot: on the ground (the ground model) or in the air
    }
    sp.meshTris = model.tris;
    if (!D.hybrid) heroPool(sp.code, st, model, { atmosphere: this.atmosphere, decorate: PLAYABLE.includes(k) ? selfLit : null });   // swaps lod0 and lod1 in when loaded
  }
  // The ravens (DRAWN[RV].hybrid): those on the ground (rvGM, set per animal in update) into the ground model's tiers
  // by distance, those in the air into tier 3, the flying model, lifted RAVEN_LIFT along their own up axis.
  distributeHybrid(k) {
    const st = this.drawn[k], D = DRAWN[k], G = this.gmOf[k], LIFTK = LIFT[k] ?? RAVEN_LIFT;
    const src = this.meshes[k], n = src.count, M = src.instanceMatrix.array, A = src.geometry.attributes.aAnim.array, A2 = this.anim2[k];
    const C = this.camPos, cnt = this._dc4 ||= [0, 0, 0, 0], T = st.tiers, f = this.lodForce[D.name] ?? null;
    const r0 = D.lod[0] * D.lod[0], r1 = D.lod[1] * D.lod[1];
    cnt[0] = cnt[1] = cnt[2] = cnt[3] = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      if (M[o] === 0 && M[o + 1] === 0 && M[o + 2] === 0) continue;   // culled or hidden (scale 0)
      if (!G[i]) {
        const m = T[3], j = cnt[3]++, D16 = m.instanceMatrix.array;
        D16.set(M.subarray(o, o + 16), j * 16);
        D16[j * 16 + 12] += M[o + 4] * LIFTK; D16[j * 16 + 13] += M[o + 5] * LIFTK; D16[j * 16 + 14] += M[o + 6] * LIFTK;
        m.geometry.attributes.aAnim.array.set(A.subarray(i * 4, i * 4 + 4), j * 4);
        continue;
      }
      const x = M[o + 12] - C.x, y = M[o + 13] - C.y, z = M[o + 14] - C.z, d2 = x * x + y * y + z * z;
      const t = f ?? (d2 < r0 ? 0 : d2 < r1 ? 1 : 2), m = T[t], j = cnt[t]++;
      m.instanceMatrix.array.set(M.subarray(o, o + 16), j * 16);
      m.geometry.attributes.aAnim.array.set(A.subarray(i * 4, i * 4 + 4), j * 4);
      m.geometry.attributes.aAnim2.array.set(A2.subarray(i * 4, i * 4 + 4), j * 4);
    }
    for (let t = 0; t < 4; t++) {
      const m = T[t], c = cnt[t], an = m.geometry.attributes.aAnim;
      m.count = c; m.visible = src.visible && c > 0;
      if (!c) continue;
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, c * 16); m.instanceMatrix.needsUpdate = true;
      an.clearUpdateRanges(); an.addUpdateRange(0, c * 4); an.needsUpdate = true;
      if (t < 3) { const a2 = m.geometry.attributes.aAnim2; a2.clearUpdateRanges(); a2.addUpdateRange(0, c * 4); a2.needsUpdate = true; }
    }
  }
  // Copy each animal's matrix and pose from the procedural mesh's buffers (written by update) into its tier.
  distribute(k) {
    const st = this.drawn[k], D = DRAWN[k];
    if (D.hybrid) return this.distributeHybrid(k);
    const src = this.meshes[k], n = src.count, M = src.instanceMatrix.array, A = src.geometry.attributes.aAnim.array, A2 = this.anim2[k], AC = this.clip[k], AB = this.bend[k];
    const C = this.camPos, cnt = this._dc, T = st.tiers, f = this.lodForce[D.name] ?? null, rig = hasAnim2(st.model), skin = !!st.model.skin;
    const r0 = D.lod[0] * D.lod[0], r1 = D.lod[1] * D.lod[1];
    cnt[0] = cnt[1] = cnt[2] = 0;
    for (let i = 0; i < n; i++) {
      if (M[i * 16] === 0 && M[i * 16 + 1] === 0 && M[i * 16 + 2] === 0) continue;   // culled or hidden (scale 0)
      const x = M[i * 16 + 12] - C.x, y = M[i * 16 + 13] - C.y, z = M[i * 16 + 14] - C.z, d2 = x * x + y * y + z * z;
      const t = f ?? (d2 < r0 ? 0 : d2 < r1 ? 1 : 2), m = T[t], j = cnt[t]++;
      m.instanceMatrix.array.set(M.subarray(i * 16, i * 16 + 16), j * 16);
      m.geometry.attributes.aAnim.array.set(A.subarray(i * 4, i * 4 + 4), j * 4);
      if (rig) m.geometry.attributes.aAnim2.array.set(A2.subarray(i * 4, i * 4 + 4), j * 4);
      if (skin) { m.geometry.attributes.aClip.array.set(AC.subarray(i * 4, i * 4 + 4), j * 4); m.geometry.attributes.aBend.array.set(AB.subarray(i * 4, i * 4 + 4), j * 4); }
    }
    for (let t = 0; t < 3; t++) {
      const m = T[t], c = cnt[t], an = m.geometry.attributes.aAnim;
      m.count = c; m.visible = src.visible && c > 0;
      if (st.planar) { st.planar[t].count = c; st.planar[t].visible = m.visible; }
      if (!c) continue;
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, c * 16); m.instanceMatrix.needsUpdate = true;
      an.clearUpdateRanges(); an.addUpdateRange(0, c * 4); an.needsUpdate = true;
      if (rig) { const a2 = m.geometry.attributes.aAnim2; a2.clearUpdateRanges(); a2.addUpdateRange(0, c * 4); a2.needsUpdate = true; }
      if (skin) for (const ac of [m.geometry.attributes.aClip, m.geometry.attributes.aBend]) { ac.clearUpdateRanges(); ac.addUpdateRange(0, c * 4); ac.needsUpdate = true; }
    }
  }

  // ---- events (see the header) --------------------------------------------------------------------
  on(type, fn) { (this.listeners[type] ||= []).push(fn); return () => this.off(type, fn); }
  off(type, fn) { const a = this.listeners[type]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  emit(type, e) {
    if (this.relay && this.relay.host) this.relay.emitted(type, e);   // the shared animals: the mirrors get it as an event
    const a = this.listeners[type]; if (!a) return;
    for (const fn of a.slice()) { try { fn(e); } catch (err) { console.error(`animals: '${type}' listener`, err); } }
  }
  // Unregister the shadow casters (a teardown; main.js keeps one Animals for the page's life).
  dispose() { for (const m of this.meshes) removeCaster(m); this.group.removeFromParent(); this.releaseFauna(); }
  // The tile's stand-in slots and gate out of the module's tables (main.js disposeWorld): the static cast as it was.
  releaseFauna() { restoreFauna(this); }
  // The stand-ins this tile drew (fauna.json slots that took): { code, one, common, kin, rules, scale } by slot index, and
  // for a slot with its own model (DRAWN) model (its path) and drawn (its DRAWN name, playerModel's: the player's body)
  // (playable.js registerStandIns; debugging).
  get standIns() {
    const o = {};
    for (let k = STATIC_N; k < SPECIES.length; k++) o[k] = { code: SPECIES[k].code, one: SPECIES[k].one, common: SPECIES[k].common, ...SPECIES[k].standIn, ...(DRAWN[k] ? { drawn: DRAWN[k].name } : {}) };
    return o;
  }

  // ---- perception --------------------------------------------------------------------------------
  // The species an observer of `code` perceives here (perception.json perceives): the spirit (no row) the present
  // species; no matrix at all, everything; plus the visual-only and the pending species (PENDING).
  perceivedOf(code) {
    const list = this.tile.perception?.perceives?.[code];
    const named = new Set(Object.values(this.tile.perception?.perceives || {}).flat());   // every species some observer here perceives: the present ones
    const out = new Set(list || (named.size ? [...named] : SPECIES.map(s => s.code)));   // the spirit (no row): the present species; no matrix: everything
    for (const c of VISUAL_ONLY) out.add(c);
    // PENDING: species the client draws that this tile package predates (not in its species.json at all); a species the
    // package knows and leaves out of every row is absent from the place (species.json `present`, 2026-10-28), not pending
    const known = new Set((this.tile.species || []).map(s => s.code));
    for (const c of PENDING) if (!named.has(c) && !known.has(c)) out.add(c);
    // the tile's own fauna: its stand-ins seen as the matrix says, or by everyone when no row names them (as PENDING);
    // the gate takes out every static species the tile does not list
    for (const c of FAUNA.codes) if (!named.has(c)) out.add(c);
    if (GATE) for (const c of [...out]) { const k = INDEX[c]; if (k !== undefined && k < STATIC_N && !GATE.has(c)) out.delete(c); }
    return out;
  }
  // The species simulated on this page (sim): the ones this player perceives and, as the host, the ones every other
  // player in the world perceives (centres, from animalNet.js apos); a change rebuilds the live set.
  simAll() {
    const all = new Set(this.perceived);
    for (const c of this.centres) for (const code of this.perceivedOf(c.sp || 'spirit')) all.add(code);
    let same = !!this.simSet && this.simSet.size === all.size;
    if (same) for (const c of all) if (!this.simSet.has(c)) { same = false; break; }
    if (same) return;
    this.simSet = all; this.sim = SPECIES.map(sp => all.has(sp.code)); this.dirty = true;
  }
  // Where the other players are and what they are (animalNet.js: the host alone gets them): the live set covers them.
  setCentres(list) { this.centres = list; this.simAll(); }
  centresMoved() {
    const L = this.lastCentres, C = this.centres; if (L.length !== C.length) return true;
    for (let i = 0; i < C.length; i++) if (Math.hypot(C[i].x - L[i][0], C[i].z - L[i][1]) > REBUILD_MOVE) return true;
    return false;
  }
  setObserver(code) {
    this.observer = code;
    this.perceived = this.perceivedOf(code);
    SPECIES.forEach((sp, k) => { this.meshes[k].visible = this.perceived.has(sp.code); });
    this.simAll();
    // noticing: how far each species notices this observer (perception.json detects), and whom it hunts (games.json)
    const det = this.tile.perception?.detects || null, sen = this.tile.perception?.senses || null, sig = this.tile.perception?.signatures?.[code] || null;
    this.noticeBase = SPECIES.map(sp => { const row = det?.[sp.code.split(':')[0]]; const v = row ? row[code] : undefined; return typeof v === 'number' ? v : Infinity; });
    // the nose (2026-10-29, noticeAt): the notice split into what the species sees and hears of this observer and what
    // it smells (perception.json senses against the observer's signature; a tile without senses: all sight, no wind)
    this.noticeSight = SPECIES.map((sp, k) => { const o = sen?.[sp.code.split(':')[0]]; if (!o || !sig) return this.noticeBase[k]; return Math.max(Math.min(o.vision ?? 0, sig.sight ?? 0), Math.min(o.hearing ?? 0, sig.sound ?? 0)); });
    this.noticeSmell = SPECIES.map(sp => { const o = sen?.[sp.code.split(':')[0]]; return o && sig ? Math.min(o.smell ?? 0, sig.scent ?? 0) : 0; });
    this.stalkK = 1; this.notice = this.noticeBase.slice();
    this.preyOf = new Set((this.tile.games?.relations?.predation || []).filter(([pr]) => pr === code).map(([, q]) => q));
    this.eyeR = this.eyeOf(code);
    this.dirty = true;
  }
  // A predator's eyes (sight.js, 2026-11-06): the species code hunts (preySlots) are kept alive and drawn out to EYE_R m
  // from its eye in place of their near cull (CULL), and a vole is not hidden from a high camera, so a hawk soaring high
  // sees the voles and rabbits below it; null for a species that hunts nothing. By species slot; cached by code.
  eyeOf(code) {
    const k = code ? INDEX[code] : undefined; if (k === undefined) return null;
    const c = this._eyes ||= new Map(); if (c.has(code)) return c.get(code);
    if (!this.preySlots) this.buildHunts();
    const prey = this.preySlots?.[k];
    let out = null;
    if (prey?.size) { out = []; for (const q of prey) if (CULL[q]) out[q] = Math.max(CULL[q], EYE_R); }
    c.set(code, out); return out;
  }
  // a culled-at-distance animal (cull) the player's eyes or, as the host, another hunting player's (centres: c.sp) still reach
  inEye(a, sp, d2) {
    const R = this.eyeR?.[sp]; if (R && d2 < R * R) return true;
    for (const c of this.centres) { const r = c.sp && this.eyeOf(c.sp)?.[sp]; if (r && (a.x - c.x) ** 2 + (a.z - c.z) ** 2 < r * r) return true; }
    return false;
  }
  // A prey animal that has seen the player's dive coming (dive.js): it is alarmed (ALARM_T s), so its own flight from
  // danger runs as it does at a watcher's call, from the diver at (x, y, z). On a mirror the host is asked to; on the host
  // a remote diver (remote: the request of another page) is a stand-in hunter record at its point (threat()).
  startle(a, x, y, z, code, remote = false) {
    if (!a || a.dead || a.gone || a.remote || ![x, y, z].every(Number.isFinite)) return false;
    if (this.mirror) { if (a.n >= 0 || a.group?.agg) this.relay?.request({ k: 'startle', n: a.n, id: a.n >= 0 ? undefined : a.id, x: r2(x), y: r2(y), z: r2(z), sp: code }); return true; }
    const k = INDEX[code]; if (k === undefined) return false;
    const by = remote ? { id: -1, sp: k, x, y, z, diver: true } : null, until = this.time + ALARM_T;
    a.alarmUntil = a.seenUntil = until; a.alarmBy = by; if (a.group) { a.group.alarmUntil = a.group.seenUntil = until; a.group.alarmBy = by; }
    this.lastStartle = { prey: SPECIES[a.sp].code, by: code, t: this.time };
    return true;
  }
  // The player's stalk (groundControl): k scales how far every species notices the player (1 walking; 0.55 creeping,
  // 0.4 frozen, 1.3 running: the signature of a hunter moving low and slow is smaller, a running one's larger).
  setStalk(k) {
    const kk = k * (this.time < (this.knownUntil || 0) ? 1.6 : 1);   // known: a rush that failed (hunt.js), every species watches for you
    if (kk === this.stalkK || !this.noticeBase) return; this.stalkK = kk; this.notice = this.noticeBase.map(v => v * kk);
  }
  known(t = 45) { this.knownUntil = this.time + t; }
  // How far species sp at (x, z) notices the player at (px, pz) (2026-10-29, the nose): what it sees and hears
  // (noticeSight, scaled by the stalk and by being known: setStalk) or what it smells (noticeSmell, shaped by the wind,
  // wind.js scentCarry: the full reach with the wind blowing from the player to it, a fifth with it blowing the other
  // way, 0.45 in still air; not by the stalk, since a hunter low and slow smells the same; 1.6x while known), whichever
  // is farther. threat() uses it for the player; notice[sp] (the two at their best, as perception.json detects) stays
  // for the callers with no position (a watcher's alarm call, a bird's flush) and for the AI hunters' prey.
  noticeAt(sp, x, z, px, pz) {
    const sight = (this.noticeSight?.[sp] ?? this.noticeBase?.[sp] ?? Infinity) * this.stalkK, m = this.noticeSmell?.[sp] || 0;
    if (!(m > 0)) return sight;
    const kn = this.time < (this.knownUntil || 0) ? 1.6 : 1;
    return Math.max(sight, m * kn * scentCarry(x - px, z - pz));
  }
  // Danger to an animal or a group o of species sp at distance d from the player, whose own flee radius is base: within
  // base and noticed, or alarmed by a call and within ALARM_REACT_R. alert: noticed, within ALERT_MAX.
  // n: how far sp notices the threat at hand (threat() T.n; the player's notice[sp] by default).
  // The flee radius shrinks for a threat the species can barely see (n under ALERT_MAX: a hunter frozen in brush is
  // noticed at 40-60 m and fled at a third of base), so the stalk and the cover decide how close an ambush gets.
  danger(sp, o, d, base, n = this.notice[sp]) { return ((o?.alarmUntil || 0) > this.time && d < ALARM_REACT_R) || d < Math.min(base * Math.max(0.35, Math.min(1, n / ALERT_MAX)), n); }
  alert(sp, d, n = this.notice[sp]) { return d < Math.min(n, ALERT_MAX); }
  alarmed(o) { return (o?.alarmUntil || 0) > this.time; }
  // The alarm calls (the header): a watcher species that notices the player, while the player hunts someone here.
  alarms(px, py, pz) {
    if (!this.preyOf.size) return;
    const calls = this.tile.perception?.alarm_calls; if (!calls) return;
    for (const code in calls) {
      const k = INDEX[code]; if (k === undefined || !this.meshes[k]?.visible || (this.alarmCool[code] || 0) > this.time) continue;
      const R = Math.min(this.notice[k], ALARM_NEAR); if (!isFinite(R)) continue;
      let caller = null;
      for (const a of this.bySpecies[k]) { if (a.culled) continue; const dx = a.x - px, dy = a.y - py, dz = a.z - pz; if (dx * dx + dy * dy + dz * dz < R * R) { caller = a; break; } }
      if (!caller) continue;
      this.alarmCool[code] = this.time + ALARM_COOL;
      const carry = calls[code], until = this.time + ALARM_T; let n = 0;
      for (const a of this.list) {
        if (!this.preyOf.has(SPECIES[a.sp].code.split(':')[0])) continue;
        const dx = a.x - caller.x, dz = a.z - caller.z; if (dx * dx + dz * dz > carry * carry) continue;
        a.alarmUntil = until; a.alarmBy = null; if (a.group) { a.group.alarmUntil = until; a.group.alarmBy = null; } n++;
      }
      this.lastAlarm = { code, t: this.time, n };
      this.emit('alarm', { species: code, x: caller.x, y: caller.y, z: caller.z, carry, alarmed: n, predator: this.observer });
    }
  }
  // ---- AI hunters (HUNT above) ------------------------------------------------------------------------
  // Who hunts whom by slot (preySlots[hunter]: a Set of prey slots; the buck shares the deer's code) and how far each
  // species notices each other (det[prey][hunter], m; Infinity when perception.json does not say).
  buildHunts() {
    const slots = code => SPECIES.map((s, k) => s.code === code ? k : -1).filter(k => k >= 0);
    this.preySlots = SPECIES.map(() => null);
    for (const [h, q] of this.tile.games?.relations?.predation || []) for (const hk of slots(h)) {
      const s = this.preySlots[hk] ||= new Set();
      for (const qk of slots(q)) s.add(qk);
    }
    const det = this.tile.perception?.detects || {};
    this.det = SPECIES.map(p => SPECIES.map(h => { const v = det[p.code.split(':')[0]]?.[h.code.split(':')[0]]; return typeof v === 'number' ? v : Infinity; }));
    this.huntersOf = SPECIES.map(() => []); this.hunterList = [];
    // each hunter's catch by its family (tiles/<id>/locomotion.json from library/animals/locomotion.json; docs/movement.md
    // "The catch"): the move (leap, pounce, talon, stab, swat) and its reach; CARRION.reach's hand-set values win, the table
    // fills the rest, so a hunter new to a tile catches as its family does
    const L = this.tile.locomotion?.species || {};
    this.catchOf = SPECIES.map(s => L[s.code]?.catch || null);
    this.reach = SPECIES.map((s, k) => CARRION.reach[k] ?? this.catchOf[k]?.reach_m ?? null);
  }
  // The live AI hunters near the player (not bedded, not up a tree), by the prey slot they hunt.
  refreshHunters(P) {
    if (!this.preySlots) this.buildHunts();
    for (const l of this.huntersOf) l.length = 0;
    this.hunterList.length = 0;
    const R2 = HUNT.r * HUNT.r;
    for (const a of this.list) {
      const prey = this.preySlots[a.sp]; if (!prey) continue;
      if (a.state === M_BED || a.state === M_TREE || a.state === M_CLIMB || a.state === M_DOWN || a.state === M_FEED || a.state === H_MANTLE) continue;
      if ((a.x - P.x) ** 2 + (a.z - P.z) ** 2 > R2) continue;
      this.hunterList.push(a);
      for (const k of prey) this.huntersOf[k].push(a);
    }
  }
  // The threat to an animal or group o of species sp at (x, y, z): the player at (px, py, pz) when it is noticed (or
  // its alarm call is on o) and no noticed AI hunter is nearer; else the nearest AI hunter of sp that sp notices; else,
  // when o is alarmed by an AI hunter's call, that hunter; else the player (so with no AI hunter about, exactly as
  // before). Returns a shared { x, y, z, n (how far sp notices it), who (the hunter, or null for the player) }.
  threat(sp, o, x, y, z, px, py, pz) {
    const T = this._T ||= { x: 0, y: 0, z: 0, n: 0, who: null };
    T.x = px; T.y = py; T.z = pz; T.n = this.noticeAt(sp, x, z, px, pz); T.who = null;   // the player, by sight and sound or by the nose (the wind)
    const hs = this.huntersOf?.[sp], by = (o?.alarmUntil || 0) > this.time ? (o.alarmBy ?? null) : undefined;
    if ((!hs?.length && !by) || !this.det) return this.diveSeen(o, y, T);
    const pn = T.n, dp = (px - x) ** 2 + (pz - z) ** 2, row = this.det[sp];
    const lim = dp < pn * pn || by === null ? dp : Infinity;
    let best = null, bd = lim;
    for (const h of hs || []) {
      if (h === o || h.y - y > 30) continue;
      const d2 = (h.x - x) ** 2 + (h.z - z) ** 2, n = row[h.sp];
      if (d2 < bd && d2 < n * n) { bd = d2; best = h; }
    }
    if (!best && by && lim === Infinity && (this.alive(by) || by.diver)) best = by;   // (a diver: another page's player, startle)
    if (best) { T.x = best.x; T.y = best.y; T.z = best.z; T.n = row[best.sp]; T.who = best; }
    return this.diveSeen(o, y, T);
  }
  // ---- the hunt's strikes (strikes.js; combat.js plays them) --------------------------------------------------
  // A species' body (mass, length, family), once per slot; an animal's health: full until struck, then what the last hit
  // left, coming back REGEN of the full a second once REGEN_DELAY s have passed with no hit (worked out when read, so a
  // mirror's bar, set by the host's 'hp' event, comes back at the same pace with no stream of its own).
  bodyK(k) {
    const B = this._bodies ||= [];
    if (B[k]) return B[k];
    const b = bodyOf(this.tile, SPECIES[k]);
    if (REPT[k] === 'snake') {   // a snake: its own model's length (the shader's body; until it loads, not kept), a snake's family unless its tile names one
      const len = this.drawn[k]?.model?.rig?.piv?.length_m;
      if (!this.tile?.locomotion?.species?.[SPECIES[k].code]) b.family = SPECIES[k].standIn?.family || 'Colubridae';
      if (!len) return b;
      b.len = len;
    }
    return B[k] = b;
  }
  // A tile's own snake (fauna.json `reptile` 'snake') as the player's body (playable.js snakeEntry): the AI's crawl and
  // dash (SNK) for its mass, its length, whether it swims; null for any other species.
  snakeOf(code) {
    const k = INDEX[code]; if (k === undefined || REPT[k] !== 'snake') return null;
    const m = SPECIES[k].standIn?.mass_kg ?? SPECIES[k].mass_kg ?? 0.4, fk = clampN((0.4 / Math.max(m, 0.02)) ** 0.1, 0.5, 1.1);
    return { k, mass: m, crawl: SNK.crawl * fk, dash: SNK.dash * fk, len: this.drawn[k]?.model?.rig?.piv?.length_m || this.rpLen({ sp: k }),
      swims: SPECIES[k].standIn?.swims ?? true, family: this.bodyK(k).family };
  }
  massOf(a) { return this.bodyK(a.sp).m * (a.size || 1) ** 3; }
  hpMax(a) { return a.hpMax ??= maxHp(this.massOf(a)); }
  hpNow(a) {
    const M = this.hpMax(a); if (a.hp === undefined || a.dead) return a.dead ? 0 : M;
    const idle = this.time - (a.hitAt || 0) - REGEN_DELAY;
    return idle > 0 ? Math.min(M, a.hp + REGEN * M * idle) : a.hp;
  }
  // How far (m, centre to centre) the move by a striker of species code reaches at a.
  strikeReach(move, code, a) { const k = INDEX[code]; return k === undefined ? 0 : reachOf(move, this.bodyK(k).len * (code === this.observer ? (this.playerSize || 1) : 1), this.bodyK(a.sp).len * (a.size || 1)); }
  // A strike landed (combat.js; on the host, or a mirror's `hit` request: from its number, at its point x, y, z): the damage
  // by the striker's mass, everyone's bar ('hp' event), and at none left the kill (as the catch's: the striker's own catch).
  // Struck prey flees as at a dive it saw (startle), or, much the bigger, now and then fights back ('kick'). On a mirror:
  // the host is asked. Returns 'kill', 'hit', 'asked' or null (not prey it can be struck: no move, no killable body).
  hurt(a, mv, code, from = 0, x = NaN, y = NaN, z = NaN) {
    const move = MOVES[mv], k = INDEX[code];
    if (!a || !move || k === undefined || a.dead || a.gone || a.remote || !KILLABLE.has(a.sp)) return null;
    if (this.mirror) {
      if (a.n < 0) return null;
      this.catchPending = this.time + 1;
      this.relay?.request({ k: 'hit', n: a.n, id: a.n >= 0 ? undefined : a.id, mv, sp: code, x: r2(x), y: r2(y), z: r2(z) });
      return 'asked';
    }
    const M = this.massOf(a), hp = Math.max(0, this.hpNow(a) - damage(move, this.bodyK(k).m * (from ? 1 : (this.playerSize || 1)) ** 3));
    a.hp = hp; a.hitAt = this.time;
    this.emit('hp', { animal: a, hp, max: this.hpMax(a), aid: from, move: mv });
    if (hp <= 0) { this.kill(a, from ? { code, aid: from } : 'player'); return 'kill'; }
    if (move.venom && venomous(this.bodyK(k).family)) {   // a viper's bite: the venom works on over move.venomT s (venomTick), the prey running off with it
      a.venom = { dps: damage({ dmg: move.venom }, this.bodyK(k).m * (from ? 1 : (this.playerSize || 1)) ** 3) / move.venomT, until: this.time + move.venomT, code, from, emitAt: 0 };
      (this.venomed ||= new Set()).add(a);
    }
    const big = M > FIGHT_K * this.bodyK(k).m;
    if (big && Math.random() < FIGHT_P) { this.emit('kick', { animal: a, aid: from }); if (!from) this.onKicked?.(a); }   // the zebra kicks back
    else if ([x, y, z].every(Number.isFinite)) this.startle(a, x, y, z, code, !!from);
    return 'hit';
  }
  // The venom in struck prey (hurt: a viper's bite): its health falls by dps a second until the venom is spent (no coming
  // back while it works), everyone's bar every VENOM_EMIT s; at none left the kill is the striker's, wherever the prey has
  // run ('kill' with venom: combat.js takes it as the player's catch). On the host (a mirror's bars follow its 'hp').
  venomTick(dt) {
    for (const a of this.venomed) {
      const V = a.venom;
      if (!V || a.dead || a.gone || !this.alive(a) && !this.held.has(a.id)) { a.venom = null; this.venomed.delete(a); continue; }
      const hp = Math.max(0, this.hpNow(a) - V.dps * Math.min(dt, Math.max(0, V.until - this.time + dt)));
      a.hp = hp; a.hitAt = this.time;
      if (hp <= 0) { a.venom = null; this.venomed.delete(a); this.venomKill = true; this.kill(a, V.from ? { code: V.code, aid: V.from } : 'player'); this.venomKill = false; continue; }
      if (this.time >= V.emitAt) { V.emitAt = this.time + VENOM_EMIT; this.emit('hp', { animal: a, hp, max: this.hpMax(a), aid: V.from, move: 'venom' }); }
      if (this.time >= V.until) { a.venom = null; this.venomed.delete(a); }
    }
  }
  // Whether the catch can take this animal at all (KILLABLE: the ground squirrels and quail are not yet; dive.js offers no dive at them)
  killable(a) { return !!a && !a.remote && KILLABLE.has(a.sp); }
  // A prey animal that saw a dive coming (startle) and has got to cover (a vole hidden in the grass, a ground squirrel
  // down its burrow, a lizard in its crevice: the hiding states fled() and huntable() know) is not there to take; one
  // still running (a bolting rabbit or jackrabbit) can still be caught.
  reachedCover(a) {
    if (!((a.seenUntil || 0) > this.time)) return false;
    switch (ID[a.sp]) { case VO: return a.state === VL_HIDE; case GS: return a.state === G_DOWN; case LZ: return a.state === L_HIDE; }
    return false;
  }
  // A dive the prey saw coming (startle): for that while the diver counts as at the prey's own level, so the height over
  // which a ground animal pays a flier no mind (a vole's 4 m, a rabbit's 20) does not hide the hawk stooping at it.
  diveSeen(o, y, T) { if ((o?.seenUntil || 0) > this.time && T.y > y) T.y = y; return T; }
  // The watchers' alarm calls at AI hunters (a fox, coyote, lion or hawk; ALARM_AT): as alarms() does for the player,
  // with 2.5x the cooldown per watcher species (the hunters are about all dawn); the alarmed are that hunter's prey within the carry, and flee from it.
  aiAlarms() {
    const calls = this.tile.perception?.alarm_calls; if (!calls || !this.hunterList?.length) return;
    for (const code in calls) {
      const k = INDEX[code]; if (k === undefined || !this.meshes[k]?.visible || (this.alarmCool[code] || 0) > this.time) continue;
      let caller = null, by = null;
      for (const h of this.hunterList) {
        if (!ALARM_AT.has(h.sp) || h.sp === k) continue;
        const R = Math.min(this.det[k][h.sp], ALARM_NEAR);
        for (const w of this.bySpecies[k]) {
          if (w.culled) continue;
          const dx = w.x - h.x, dy = w.y - h.y, dz = w.z - h.z;
          if (dx * dx + dy * dy + dz * dz < R * R) { caller = w; break; }
        }
        if (caller) { by = h; break; }
      }
      if (!caller) continue;
      this.alarmCool[code] = this.time + ALARM_COOL * 2.5;   // AI hunters are about all dawn: a watcher species calls at them a third as often as at the player
      const carry = calls[code], until = this.time + ALARM_T, prey = this.preySlots[by.sp]; let n = 0;
      for (const a of this.list) {
        if (!prey.has(a.sp)) continue;
        const dx = a.x - caller.x, dz = a.z - caller.z; if (dx * dx + dz * dz > carry * carry) continue;
        a.alarmUntil = until; a.alarmBy = by; if (a.group) { a.group.alarmUntil = until; a.group.alarmBy = by; } n++;
      }
      const predator = SPECIES[by.sp].code;
      this.lastAlarm = { code, t: this.time, n, predator };
      this.emit('alarm', { species: code, x: caller.x, y: caller.y, z: caller.z, carry, alarmed: n, predator, hunter: by });
    }
  }
  // A hunt's target (an animal, or a turkey flock) still there, and broken away (fled).
  huntAlive(t) { return t.sp === undefined ? this.flocks.includes(t) : this.alive(t); }
  fled(t) {
    if (t.sp === undefined) return t.state === TF_TREE || t.state === TF_ROOST;
    switch (ID[t.sp]) {
      case DR: case BK: return (t.group?.fleeT || 0) > 0;
      case JR: return t.state === JK_BOLT;
      case RB: return t.state === B_BOLT;
      case VO: return t.state === VL_HIDE || (t.state === VL_RUN && t.next === VL_HIDE);
      case GS: return t.state === G_DIVE || t.state === G_DOWN;
      case LZ: return t.state === L_SPRINT || t.state === L_HIDE;
    }
    return false;
  }
  huntable(b) {
    if (b.remote) return false;   // another player's body (players.js): not the AI's prey
    switch (ID[b.sp]) {
      case VO: return b.state !== VL_HIDE && !b.buried;   // not under the ground (dig.js)
      case RB: return b.state !== B_FORM && b.state !== B_BOLT && !b.buried;
      case JR: return b.state !== JK_BOLT;
      case GS: return b.state !== G_DOWN && b.state !== G_DIVE && b.group?.state === C_OK;
      case LZ: return !REPT[b.sp] && b.state !== L_HIDE && !!b.home && b.vis > 0.5 && b.site?.kind !== 'trunk';   // not one up a trunk; no tile's own reptile (a crocodile is no hawk's prey)
    }
    return true;
  }
  // The nearest prey for hunter a within R m: a lion's a deer herd (its leader), a jackrabbit or a turkey flock; a fox's
  // or coyote's (and a hawk's) a vole, rabbit, jackrabbit or ground squirrel; only species a's hunts (relations).
  huntTarget(a, R, kinds) {
    const prey = this.preySlots?.[a.sp]; if (!prey) return null;
    let best = null, bd = R * R;
    for (const k of STATIC_N < SPECIES.length ? slotsOf(...kinds) : kinds) {   // (the tile's stand-ins on those kinds too)
      if (!prey.has(k) || !this.sim[k]) continue;
      for (const b of this.bySpecies[k]) {
        if (!this.huntable(b)) continue;
        const d2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2; if (d2 < bd) { bd = d2; best = b; }
      }
    }
    if (ID[a.sp] === ML) for (const g of this.flocks) {
      if (!prey.has(g.fsp ?? TK) || !this.sim[g.fsp ?? TK]) continue;
      if (g.state !== TF_FORAGE && g.state !== TF_WALK) continue;
      const d2 = (g.x - a.x) ** 2 + (g.z - a.z) ** 2; if (d2 < bd) { bd = d2; best = g; }
    }
    if (best && (ID[best.sp] === DR || ID[best.sp] === BK) && best.group?.leader && this.alive(best.group.leader)) best = best.group.leader;
    return best;
  }
  // A fox, coyote or lion (a group's leader or alone) looks for prey: when it is off its cooldown and finds some, the
  // ---- kills and carrion (CARRION above) ------------------------------------------------------------
  // by: 'player', the hunter's record, or { code, aid } (a remote player's catch the host confirms; the mirror: { code }).
  kill(prey, by) {
    if (!prey || prey.dead || prey.remote || prey.sp === undefined || !KILLABLE.has(prey.sp)) return false;
    if (prey.group?.agg && prey.rank >= 0) (prey.group.agg.dead ||= new Set()).add(prey.rank);   // a planned herd's member: not spawned again this season
    if (!this.mirror) this.fields?.scare(prey.x, -prey.z, FEAR_R_KILL, 255);   // a kill marks the ground with fear (herdField.js)
    const pk = KIN[prey.sp], small = pk === VO || pk === RB || pk === LZ || pk === SQ;   // (the Hoh batch's hare, chipmunk and deer mouse by their kin)
    if (pk === SQ) { this.dropTask(prey); prey.task = 0; prey.carry = 0; prey.path = null; prey.guard = null; }   // its claimed acorn is free again (acorns.js)
    prey.dead = true; prey.diedAt = this.time; prey.carrionUntil = this.time + (small ? CARRION.small : CARRION.t);
    prey.hunt = null; prey.air = 0; prey.speed = 0; prey.flickV = 0; prey.lift = 0; prey.fleeT = 0; prey.spd = 0;
    prey.state = pk === VO ? VL_SIT : pk === RB ? B_FORM : pk === JR ? JK_FORM : pk === LZ ? L_BASK : pk === SQ ? S_PAUSE : D_BED;
    // the fall (lieStill): from the gait and pose it died in to the rest pose on its side over CARRION.fall s
    const skin = !!this.drawn[prey.sp]?.model?.skin;
    prey.fall = 0; prey.amp0 = prey.amp; prey.pose0 = skin ? 1 : prey.pose; prey.pitch0 = prey.pitch; prey.flick0 = prey.flick;
    prey.under = !!(prey.tun || prey.dig); if (prey.under) this.dig?.aiDead?.(prey);   // killed in a tunnel or a pit (dig.js): it lies there
    prey.yDead = prey.under ? prey.y : Math.max(prey.y, this.heights.atXZ(prey.x, prey.z));   // where it died (a lizard on its rock stays on the rock)
    prey.dropH = 0; prey.dropV = 0;
    if (pk === SQ && !prey.under) { const g = this.heights.atXZ(prey.x, prey.z); prey.dropH = Math.max(0, prey.yDead - g); prey.yDead = g; }   // a squirrel killed on a bole or a limb: it lies on the ground under it (the record's height), and falls there (lieStill)
    if (skin) (prey.cs ||= makeClipState()).quick = 0.35;   // the deer: the bed clip from the first frame, blended in at a third of its time
    prey.lieRoll = (prey.rng ? prey.rng() : Math.random()) < 0.5 ? -1 : 1;
    if (prey.group) {   // a herd member: the herd goes on without it
      const g = prey.group; prey.group = null;
      if (g.leader === prey) { const o = this.list.find(b => b !== prey && b.group === g && !b.dead); if (o) g.leader = o; else prey.group = g; }
    }
    this.carrion.push(prey);
    const who = by === 'player' ? this.observer || 'player' : by === 'shared' ? 'shared' : by.code || SPECIES[by.sp].code;
    if (this.scav) this.scav.onKill(prey, by === 'player' || by === 'shared' ? by : who, small);   // Scavenge (carrion.js): the carcass record, its day of decay, the shared world's event; it ends the body itself
    this.lastKill = { prey: SPECIES[prey.sp].code, by: who, t: this.time, x: Math.round(prey.x), z: Math.round(prey.z) };
    this.emit('kill', { prey: SPECIES[prey.sp].code, by: who, x: prey.x, y: prey.y, z: prey.z, small,
      sp: prey.sp, id: prey.id, h: TAG_DY[prey.sp] * (prey.size || 1), animal: prey, aid: by.aid || 0, mine: by === 'player', venom: !!this.venomKill });   // its species index, id and body height (m): the soul that leaves it (spirit.js SoulPool); the record and the catcher's number (the stream, animalNet.js)
    return true;
  }
  lieStill(a, dt = 0) {   // the fall over CARRION.fall s, then on its side on the ground, a little up so the body is not under it
    const u = a.fall = Math.min(1, (a.fall ?? 1) + dt / CARRION.fall), e = u * u, rest = REST_POSE[a.sp] ?? 1;
    if (a.dropH > 0) { a.dropV += 9.8 * dt; a.dropH = Math.max(0, a.dropH - a.dropV * dt); }   // out of the tree it died in
    a.y = (a.under ? a.yDead : Math.max(this.heights.atXZ(a.x, a.z), a.yDead ?? -Infinity)) + (a.under ? 0.01 : 0.04) * e + (a.dropH || 0);
    a.roll = a.lieRoll * 1.45 * e; a.pitch = (a.pitch0 || 0) * (1 - e); a.speed = 0;
    a.amp = (a.amp0 || 0) * (1 - u); a.pose = (a.pose0 || 0) + (rest - (a.pose0 || 0)) * e; a.flick = (a.flick0 || 0) * (1 - u);
  }
  bury(a) {   // the carrion goes: unseen at once, dropped by the next rebuild
    if (this.relay?.host) this.relay.emitted('gone', { animal: a });
    a.gone = true; a.vis = 0; a.culled = true;
    if (a.slot >= 0 && this.meshes[a.sp]) this.meshes[a.sp].instanceMatrix.array.fill(0, a.slot * 16, a.slot * 16 + 16);
    this.byId.delete(a.id); this.carrion = this.carrion.filter(c => c !== a); this.dirty = true;
  }
  carrionNear(x, z, R, a = null) {
    if (a && this.scav) return this.scav.aiNear(a);   // the AI's finding, by what its species would notice (carrion.js)
    let best = null, bd = R * R;
    for (const c of this.carrion) { if (c.gone) continue; const d2 = (c.x - x) ** 2 + (c.z - z) ** 2; if (d2 < bd) { bd = d2; best = c; } }
    return best;
  }
  // The player's feed at carrion (a scavenger of games.json relations.scavenge, or the lion at a kill, within reach of a
  // carcass): the carcass, or null. playerFeed(c) takes the bite (carrion.js: the store drawn, the share of a belly).
  feedNear(x, y, z, reach = 2.5) {
    const code = this.observer; if (!code) return null;
    if (!this.scavengers) this.scavengers = new Set((this.tile.games?.relations?.scavenge || []).map(([s]) => s));
    if (!this.scavengers.has(code) && !(this.scav && code === 'puma_concolor')) return null;
    const c = this.carrionNear(x, z, reach); if (!c || Math.abs(c.y - y) > 3) return null;
    return c;
  }
  // The player's bite at carcass c: { kg, share, text } or null (too soon; or, with no Scavenge module, once per carcass
  // and a full belly as before). The controls (groundControl.js, flierControl.js, flight.js stabDone) call it on E, the
  // vulture's contact and the raven's last stab.
  playerFeed(c) {
    if (this.scav) return this.scav.playerFeed(c);
    if (this.fedLast === c) return null; this.fedLast = c;
    return { kg: 0, share: 1, text: `fed at the ${SPECIES[c.sp]?.one || 'carcass'}` };
  }
  // Scavenge (carrion.js): a carcass the shared world holds whose animal is not here (a kill elsewhere, a reload): a dead
  // body of its species at its place, in the species' mesh, kept by rebuild while near. The record: { id, one, x, y, z,
  // yaw, size }. Returns the animal, or null (no such species, or its mesh full). The live animal of that id (its cell
  // spawned it again: the ids are the cells') is the one that died: it becomes the carcass where the record says.
  spawnCarcass(rec) {
    const k = SPECIES.findIndex(s => s.one === rec.one); if (k < 0) return null;
    let a = this.byId.get(rec.id);
    if (a?.dead) return a;
    if (!a) {
      const arr = this.bySpecies[k]; if (arr && arr.length >= SPECIES[k].cap) return null;
      const keep = new Set(), rnd = mulberry32(hash(seedOf(rec.id, 0x5cab), 1, 2));
      this.add(rec.id, k, rnd, b => { b.x = rec.x; b.z = rec.z; b.yaw = rec.yaw || 0; b.size = rec.size || 1; }, keep);
      a = this.byId.get(rec.id); if (!a) return null;
    } else { a.x = rec.x; a.z = rec.z; a.yaw = rec.yaw || 0; if (a.group) { const g = a.group; a.group = null; if (g.leader === a) { const o = this.list.find(b => b !== a && b.group === g && !b.dead); if (o) g.leader = o; } } }
    const skin = !!this.drawn[k]?.model?.skin;
    a.dead = true; a.diedAt = this.time; a.carrionUntil = Infinity; a.hunt = null; a.air = 0; a.speed = 0; a.spd = 0;
    a.state = ID[k] === VO ? VL_SIT : ID[k] === RB ? B_FORM : ID[k] === JR ? JK_FORM : ID[k] === LZ ? L_BASK : D_BED;
    a.fall = 1; a.amp0 = 0; a.pose0 = skin ? 1 : REST_POSE[k] ?? 1; a.pitch0 = 0; a.flick0 = 0; a.under = false;
    a.yDead = Math.max(rec.y ?? -Infinity, this.heights.atXZ(rec.x, rec.z)); a.y = a.yDead;
    if (skin) (a.cs ||= makeClipState()).quick = 0.35;
    a.lieRoll = seedOf(rec.id, 0x11) & 1 ? -1 : 1;
    this.lieStill(a, 0);
    this.carrion.push(a); this.dirty = true;
    return a;
  }
  // ---- the smell sense's sources (scent.js) --------------------------------------------------------------
  // Every animal within R m of (x, z) on the level that the observer's species perceives (a species it does not perceive
  // at all it does not smell either): fn(a, k, carrion, y) with k its species index (Animals.rarity[k], speciesList()[k]),
  // carrion true for a carcass not yet gone (kill), y the height its scent rises from (the body's centre standing, the
  // ground under a carcass, the body in the air). The player's own body is held out of the list (take), so it never
  // smells itself; the rest of its herd it does. No allocation; scent.js calls it four times a second.
  // The height a scent comes from: a body's at BODY_Y over its feet; a carcass's or a flier's at its position.
  scentHeight(a) { return a.y + (a.dead || a.air ? 0 : BODY_Y[a.sp]); }
  scentSources(x, z, R, fn) {
    const r2 = R * R, P = this.perceived;
    for (const a of this.list) {
      if (a.gone || a.sp === undefined) continue;
      const dx = a.x - x, dz = a.z - z; if (dx * dx + dz * dz > r2) continue;
      const sp = SPECIES[a.sp]; if (!P.has(sp.code)) continue;
      fn(a, a.sp, !!a.dead, this.scentHeight(a));
    }
  }
  // Does `code` scavenge (games.json relations.scavenge): its nose is drawn to carrion (scent.js).
  scavenges(code) {
    if (!this.scavengers) this.scavengers = new Set((this.tile.games?.relations?.scavenge || []).map(([s]) => s));
    return this.scavengers.has(code);
  }
  // The nearest live prey of the player's species within R m of (x, y, z) (height counted a quarter), and, given a
  // heading (the flight's yaw: 0 faces -z), within `cone` rad of it ahead; or null. The catch moves (groundControl's leap
  // and pounce, flierControl's strike) aim at it; catchNear kills it.
  preyNear(x, y, z, R = null, yaw = NaN, cone = 0.7) {
    const k = INDEX[this.observer], prey = this.preySlots?.[k], reach = R ?? this.reach?.[k]; if (!prey || !reach) return null;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), cc = Math.cos(cone);
    let best = null, bd = reach * reach;
    for (const a of this.list) {
      if (!prey.has(a.sp) || a.dead || a.culled || a.buried || a.remote || !KILLABLE.has(a.sp) || this.reachedCover(a)) continue;   // buried: in a tunnel not opened (dig.js); remote: another player's body; reachedCover: it saw the dive coming
      const dx = a.x - x, dz = a.z - z, d2 = dx * dx + (a.y - y) ** 2 * 0.25 + dz * dz; if (d2 >= bd) continue;
      if (yaw === yaw && d2 > 0.25 && (dx * fx + dz * fz) < cc * Math.sqrt(dx * dx + dz * dz)) continue;   // not ahead
      bd = d2; best = a;
    }
    return best;
  }
  // An AI canid's exposed vole within R m (the Dig game's pit: dig.js), or null.
  preyNear2(a, R) {
    let best = null, bd = R * R;
    for (const b of this.bySpecies[VO]) { if (b.dead || b.culled || b.buried || b.state !== VL_TUN) continue; const d2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2; if (d2 < bd) { bd = d2; best = b; } }
    return best;
  }
  // The player's catch (E within reach of prey its species hunts, or the catch move landing on it): the kill, or null.
  catchNear(x, y, z) {
    const best = this.preyNear(x, y, z);
    if (best && this.mirror) {   // the host confirms (animalNet.js areq): the kill it orders is the one everyone sees; a miss is a miss
      if ((best.n >= 0 || best.group?.agg) && this.time >= (best.askedAt || 0)) { best.askedAt = this.time + 0.5; this.catchPending = this.time + 1; this.relay?.request({ k: 'catch', n: best.n, id: best.n >= 0 ? undefined : best.id, x: r2(x), y: r2(y), z: r2(z), sp: this.observer }); }
      return null;
    }
    if (best) this.kill(best, 'player');
    return best;
  }
  // Is a catch asked of the host still unanswered (the controls hold their "misses" toast while it is)?
  get catchAsked() { return this.mirror && this.time < this.catchPending; }
  // lion stalks (M_STALK with a.hunt), a canid trots at it (M_RUSH). true when a hunt starts.
  huntStart(a) {
    if (this.time < (a.huntAt || 0) || !this.preySlots?.[a.sp]) return false;
    const r = a.rng, lion = ID[a.sp] === ML;
    if (ID[a.sp] === OT) return false;   // (the otter's fish and crayfish are not in the world yet)
    const t = lion ? this.huntTarget(a, HUNT.lionR, [DR, BK, JR]) : this.huntTarget(a, HUNT.canidR, ID[a.sp] === FX ? [VO, RB, JR, GS, LZ] : ID[a.sp] === BC ? [SH, DM, TC, DS, VO, RB] : [VO, RB, JR, GS]);
    if (!t) { a.huntAt = this.time + HUNT.look[0] + r() * (HUNT.look[1] - HUNT.look[0]); return false; }
    a.hunt = t; a.rush = 0; a.rolled = 0; a.huntEnd = this.time + (lion ? HUNT.stalkMax : HUNT.trotMax); a.tx = t.x; a.tz = t.z;
    if (lion) { a.state = M_STALK; a.speed = MAMMAL[ML].walk; a.t = 1e9; }
    else { a.state = M_RUSH; a.speed = MAMMAL[a.sp].trot; }
    this.lastHunt = { id: a.id, hunter: SPECIES[a.sp].code, prey: t.sp === undefined ? 'meleagris_gallopavo' : SPECIES[t.sp].code, t: this.time };
    this.emit('hunt', { animal: a, prey: t.sp === undefined ? null : t });
    return true;
  }
  // The hunt is over (a kill or not): stand or feed (the lion) or sniff (a canid), and no new hunt for a while.
  huntOver(a, state) {
    const r = a.rng, cool = ID[a.sp] === ML ? HUNT.lionCool : HUNT.canidCool;
    a.hunt = null; a.rush = 0; a.state = state; a.t = state === M_SNIFF ? 2 + r() * 3 : 3 + r() * 4;
    a.huntAt = this.time + cool[0] + r() * (cool[1] - cool[0]);
  }

  // ---- occurrence prior --------------------------------------------------------------------------
  // The pipeline's density prior (client/species_prior.json, manifest layer client.species_prior;
  // pipeline/derive.py species_prior), built from CC0 and CC BY occurrence records only: per species a
  // byte per 100 m cell, w / 255 = d / (d + dMean), d = records summed over an 11 x 11 box (~500 m
  // radius). prior = 0.6 + 0.8 w / 255: 0.6 where nobody recorded the species, up to 1.4 where many did.
  // A weak prior on purpose: records follow observers (roads, houses), not animals. The records
  // themselves (species/occurrences.geojson, CC BY-NC ones among them) are never fetched by a client.
  async loadPrior() {
    try {
      const g = this.tile.speciesPrior;   // tilepackage.js loadSpeciesPrior
      if (!g) throw new Error('tile has no client.species_prior layer; run the species_prior step');
      const prior = {};
      for (const [code, w] of Object.entries(g.species))
        if (SPECIES.some(sp => sp.code === code)) prior[code] = { w, N: g.cells, cell: g.cellM };
      this.prior = prior;
    } catch (e) { console.warn('animals: no occurrence prior', e); }
    this.priorReady = true; this.dirty = true;
  }
  priorAt(code, x, north) {
    const p = this.prior?.[code]; if (!p) return 1;   // no prior loaded: neutral; species with no usable records: neutral too
    const i = Math.min(p.N - 1, Math.max(0, Math.floor(x / p.cell))), j = Math.min(p.N - 1, Math.max(0, Math.floor(north / p.cell)));
    return 0.6 + 0.8 * p.w[(p.N - 1 - j) * p.N + i] / 255;   // row 0 = north edge
  }

  // ---- oaks ---------------------------------------------------------------------------------------
  indexOaks() {
    this.oaks = this.veg.oaks; this.vegVersion = this.veg.version;
    const grid = new Map(), n = this.oaks.length, gran = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      const o = this.oaks[k];
      const key = Math.floor(o.x / BUCKET) + Math.floor(-o.z / BUCKET) * 4096;
      let arr = grid.get(key); if (!arr) grid.set(key, arr = []);
      arr.push(k); gran[k] = isStashTree(o) ? 1 : 0;
    }
    this.oakGrid = grid; this.granary = gran;
  }
  // Nearest oak to (x, z) within r (granaryOnly: stash trees only), or null. No allocation.
  nearestOak(x, z, r, granaryOnly = false) {
    const n = -z, b = Math.ceil(r / BUCKET), bi = Math.floor(x / BUCKET), bj = Math.floor(n / BUCKET);
    let best = null, bd = r * r;
    for (let j = bj - b; j <= bj + b; j++) for (let i = bi - b; i <= bi + b; i++) {
      const arr = this.oakGrid.get(i + j * 4096); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const idx = arr[k]; if (granaryOnly && !this.granary[idx]) continue;
        const o = this.oaks[idx], dx = o.x - x, dz = o.z - z, d2 = dx * dx + dz * dz;
        if (d2 < bd) { bd = d2; best = o; }
      }
    }
    return best;
  }
  // The family granary for a woodpecker at (x, z), the families' rule (spawnCell): the nearest stash tree within
  // 150 m, else the nearest oak (within 400 m). For the player woodpecker (woodpeckerControl.js); indexes the oaks
  // first when the forest was just rebuilt there.
  familyGranary(x, z) {
    if (this.veg.version !== this.vegVersion && this.veg.oaks.length) this.indexOaks();
    return this.nearestOak(x, z, 150, true) || this.nearestOak(x, z, 400);
  }
  // The player woodpecker's family on its granary: the woodpeckers anchored there, or (none living there) a family of
  // 3-6 spawned on it as a cell would (spawnCell), kept through rebuilds while it is the player's granary.
  // Returns the family's members.
  familyOn(oak) {
    if (!oak) { this.familyIds = null; this.dirty = true; return []; }
    const on = a => (ID[a.sp] === WP || ID[a.sp] === WF) && a.anchor && Math.abs(a.anchor.x - oak.x) < 0.5 && Math.abs(a.anchor.z - oak.z) < 0.5;
    let fam = this.list.filter(on);
    if (!fam.length) {
      const keep = new Set(), rnd = mulberry32(seedOf(oak.id, 0xfa31));
      this._near = true; this.spawnCell(WP, 'family', oak.id, oak.x, -oak.z, rnd, keep, 0); this._near = false;
      this.familyIds = keep; this.dirty = true;
      fam = [...keep].map(id => this.byId.get(id)).filter(Boolean);
    }
    return fam;
  }
  // A random oak within r of (x, z), other than `not` (reservoir sampling, no allocation).
  randomOak(x, z, r, rng, not = null, minH = 0) {
    const n = -z, b = Math.ceil(r / BUCKET), bi = Math.floor(x / BUCKET), bj = Math.floor(n / BUCKET);
    let pick = null, seen = 0;
    for (let j = bj - b; j <= bj + b; j++) for (let i = bi - b; i <= bi + b; i++) {
      const arr = this.oakGrid.get(i + j * 4096); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const o = this.oaks[arr[k]]; if (o === not) continue;
        const dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz > r * r) continue;
        if (minH && treeHeight(o) < minH) continue;
        seen++; if (rng() * seen < 1) pick = o;
      }
    }
    return pick;
  }

  // A random oak between rMin and rMax of (x, z) (granaryOnly: stash trees only), or null. No allocation.
  ringOak(x, z, rMin, rMax, rng, granaryOnly = false, not = null) {
    const n = -z, b = Math.ceil(rMax / BUCKET), bi = Math.floor(x / BUCKET), bj = Math.floor(n / BUCKET);
    let pick = null, seen = 0;
    for (let j = bj - b; j <= bj + b; j++) for (let i = bi - b; i <= bi + b; i++) {
      const arr = this.oakGrid.get(i + j * 4096); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const idx = arr[k]; if (granaryOnly && !this.granary[idx]) continue;
        const o = this.oaks[idx]; if (o === not) continue;
        const dx = o.x - x, dz = o.z - z, d2 = dx * dx + dz * dz; if (d2 > rMax * rMax || d2 < rMin * rMin) continue;
        seen++; if (rng() * seen < 1) pick = o;
      }
    }
    return pick;
  }

  // ---- conifers (Steller's jays) ------------------------------------------------------------------
  // { x, y, z, height } per pine in the vegetation's near set; y is the ground at the trunk.
  indexConifers() {
    this.nearVersion = this.veg.nearVersion;
    const had = this.conifers.length, grid = new Map(), list = [];
    const trees = [];   // every tree of the near set over 4 m (the kingfisher's perches over the water: alders, maples, cottonwoods too)
    for (const pl of this.veg.nearPlants || []) {
      if (!(pl.height > 4)) continue;
      // scale 1, no stem: the gray squirrel's oak helpers (trunkAt, forkHeight, sqStart) read a conifer through these (the
      // Douglas squirrel); trunkR the drawn trunk's radius
      const o = { id: pl.id, sp: pl.species, x: pl.x, y: pl.y, z: pl.z, height: pl.height, conifer: true, scale: 1, stem: null, trunkR: pl.trunkR, cls: pl.cls };
      trees.push(o);
      if (!CONIFERS.has(pl.species)) continue;
      const key = Math.floor(o.x / BUCKET) + Math.floor(-o.z / BUCKET) * 4096;
      let arr = grid.get(key); if (!arr) grid.set(key, arr = []);
      arr.push(list.length); list.push(o);
    }
    this.conifers = list; this.coniferGrid = grid; this.nearTrees = trees;
    if (!had && list.length) this.dirty = true;   // the first near set: place the jays now rather than after 100 m
  }
  // A stand-in's home tree where its kin's kind is missing (installFauna: a savanna starling on the Steller's jay's
  // machine has no conifer, a monkey on the gray squirrel's no oak): the nearest tree over 4 m of the near set within r
  // (nearTrees, indexConifers; read through the oak helpers as the Douglas squirrel's conifers are), or null. A static
  // slot: null (its own rule only).
  standInTree(s, x, z, r) {
    if (s < STATIC_N) return null;
    let best = null, bd = r * r;
    for (const o of this.nearTrees || []) { const dx = o.x - x, dz = o.z - z, d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = o; } }
    return best;
  }
  // A tree within r of (x, z) whose trunk stands within 10 m of running or standing water (the kingfisher's perch), or null.
  waterTree(x, z, r, rng) {
    const T = this.nearTrees || [], cand = [];
    for (const o of T) { const dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz < r * r) cand.push(o); }
    for (let k = 0; k < Math.min(12, cand.length); k++) {
      const o = cand[Math.floor(rng() * cand.length)];
      if (this.wetCell(o.x, -o.z, 0.15, 8)) return o;
    }
    return null;
  }
  // Nearest conifer to (x, z) within r, or a random one between rMin and rMax (other than `not`); no allocation.
  nearestConifer(x, z, r) {
    const b = Math.ceil(r / BUCKET), bi = Math.floor(x / BUCKET), bj = Math.floor(-z / BUCKET);
    let best = null, bd = r * r;
    for (let j = bj - b; j <= bj + b; j++) for (let i = bi - b; i <= bi + b; i++) {
      const arr = this.coniferGrid.get(i + j * 4096); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) { const o = this.conifers[arr[k]], dx = o.x - x, dz = o.z - z, d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = o; } }
    }
    return best;
  }
  ringConifer(x, z, rMin, rMax, rng, not = null) {
    const b = Math.ceil(rMax / BUCKET), bi = Math.floor(x / BUCKET), bj = Math.floor(-z / BUCKET);
    let pick = null, seen = 0;
    for (let j = bj - b; j <= bj + b; j++) for (let i = bi - b; i <= bi + b; i++) {
      const arr = this.coniferGrid.get(i + j * 4096); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const o = this.conifers[arr[k]]; if (o === not || (not && o.id === not.id)) continue;
        const dx = o.x - x, dz = o.z - z, d2 = dx * dx + dz * dz; if (d2 > rMax * rMax || d2 < rMin * rMin) continue;
        seen++; if (rng() * seen < 1) pick = o;
      }
    }
    return pick;
  }

  // ---- population ---------------------------------------------------------------------------------
  rebuild(px, pz) {
    this.lastCenter = [px, pz]; this.dirty = false;
    this.lastCentres = this.centres.map(c => [c.x, c.z]);
    const t = this.tile, hab = t.habitat, can = t.canopy, res = hab.res, size = t.size, north = -pz;
    const cells = Math.ceil(LIVE_R / res);
    const keep = new Set();
    const live = this.sim;   // this player's perception and, as the host, every other player's (simAll)
    const lzOn = this.lzMonth();   // March to October (a cool day keeps them hidden, lzUpdate)
    // the cells within LIVE_R of this player and, as the host, of each other player in the world (centres), each once
    const C = [[px, north]]; for (const c of this.centres) C.push([c.x, -c.z]);
    const seen = C.length > 1 ? new Set() : null;
    // a predator's prey spawned out to its eyes (eyeOf), this player's or, as the host, another's
    const eyeLive = []; for (const E of [this.eyeR, ...this.centres.map(c => this.eyeOf(c.sp))]) if (E) E.forEach((r, s) => { if (r > (eyeLive[s] || 0)) eyeLive[s] = r; });
    for (const [qx, qn] of C) {
    const [ci, cj] = hab.cellOf(qx, qn);
    for (let j = cj - cells; j <= cj + cells; j++) for (let i = ci - cells; i <= ci + cells; i++) {
      if (i < 0 || j < 0 || i >= hab.img.width || j >= hab.img.height) continue;
      if (seen) { const key = j * hab.img.width + i; if (seen.has(key)) continue; }
      const cx = (i + 0.5) * res, cn = size - (j + 0.5) * res;
      let dist = Math.hypot(cx - qx, cn - qn);
      if (dist > LIVE_R) continue;
      if (seen) { seen.add(j * hab.img.width + i); for (const [ox, on] of C) dist = Math.min(dist, Math.hypot(cx - ox, cn - on)); }
      const cls = hab.channel(i, j, 0); if (!cls) continue;
      const tree = can.channel(i, j, 0) / 100;
      let edge = 0;   // woodland next to open ground within 60 m
      if (cls !== 7) {
        const wood = c => c === 1 || c === 2 || c === 3 || c === 6, open = c => c === 4 || c === 5 || c === 9;
        const me = wood(cls);
        for (const [di, dj] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
          const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= hab.img.width || jj >= hab.img.height) continue;
          const c2 = hab.channel(ii, jj, 0); if (me ? open(c2) : wood(c2) && open(cls)) { edge = 1; break; }
        }
      }
      let brushEdge = 0;   // brush rabbits: brush (chaparral, riparian) beside grass, or grass beside brush
      if (live[RB] && dist < Math.max(SPECIES[RB].liveR, eyeLive[RB] || 0)) {
        const brush = c => c === 4 || c === 6, grass = c => c === 5 || c === 9;
        if (brush(cls) || grass(cls)) for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
          const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= hab.img.width || jj >= hab.img.height) continue;
          const c2 = hab.channel(ii, jj, 0); if (brush(cls) ? grass(c2) : brush(c2)) { brushEdge = 1; break; }
        }
        if (!brushEdge) brushEdge = brush(cls) ? 0.35 : cls === 1 && edge ? 0.5 : 0;
      }
      for (let s = 0; s < SPECIES.length; s++) {
        if (!live[s] || SPECIES[s].grid || SPECIES[s].territory || SPECIES[s].variantOf !== undefined) continue;   // soarers, lion: territory cells; bucks: in the herds
        if (HERDS[s]?.[this.season]) continue;   // gathered in the season's planned herds (spawnHerds)
        const sp = SPECIES[s]; if (sp.liveR && dist > Math.max(sp.liveR, eyeLive[s] || 0)) continue;
        const band = s < STATIC_N;   // the elevation bands below are the Sierra's and the Olympics' own: a stand-in (installFauna) keeps its kin's habitat rule, not its range
        const suit = SUIT[sp.code][cls] || 0; if (!suit) continue;
        let f = suit;
        if (ID[s] === SQ) f *= 0.25 + 0.75 * Math.min(1, tree * 1.5);
        else if (ID[s] === WP) f *= 0.3 + 0.7 * Math.min(1, tree * 2);
        else if (ID[s] === RV) f *= 0.6 + 0.6 * edge;
        else if (ID[s] === QU) f *= (0.35 + 0.65 * edge) * (1 - 0.5 * Math.min(1, tree));   // open ground with cover near
        else if (ID[s] === MQ) {   // brush and brushy edges in the mountains: 600-3,000 m (below 2,000 m in winter, under the snow)
          const e = band ? t.heights.at(cx, cn) : 1000; if (e < 600 || e > (this.season === 'winter' ? 2000 : 3000)) continue;
          f *= (0.5 + 0.5 * edge) * (1 - 0.4 * Math.max(0, tree - 0.5)) * (0.3 + 0.7 * clamp01((e - 600) / 250));   // thins out toward the band's foot
        }
        else if (ID[s] === SJ) f *= 0.4 + 0.6 * Math.min(1, tree * 2);
        else if (ID[s] === ST) f *= 0.3 + 0.7 * Math.min(1, tree * 1.5);
        else if (ID[s] === FX) f *= 0.35 + 0.65 * edge;                                  // woodland and chaparral edges
        else if (ID[s] === CY) f *= (1 - 0.6 * Math.min(1, tree * 1.5)) * (0.8 + 0.3 * edge);   // open grass and savanna
        else if (ID[s] === RB) f *= brushEdge;
        else if (ID[s] === VO) f *= 1 - 0.8 * Math.min(1, tree * 1.5);                    // runways in open grass
        else if (ID[s] === JR) f *= 1 - 0.9 * Math.min(1, tree * 1.6);                    // open: grass, savanna, pasture
        else if (ID[s] === TK) f *= (0.3 + 0.7 * Math.min(1, tree * 2.5)) * (1 - 0.5 * Math.max(0, tree - 0.6));   // oaks with openings
        else if (ID[s] === GS) f *= 1 - 0.9 * Math.min(1, tree * 1.8);                    // open grass, low shrubs
        else if (ID[s] === LZ) {
          if (REPT[s] === 'water') f *= 1;                                                 // a crocodilian: at its water (WATERY)
          else if (REPT[s] === 'walk') f *= 1 - 0.6 * Math.min(1, tree * 1.5);             // a tortoise: grass and open bush
          else if (REPT[s] === 'snake') {   // a snake: in the cell, the better of its two kinds of spot: open ground with rocks or an edge (a garter snake's), or the shaded floor under the canopy, its litter and roots (a forest viper's); the habitat (SUIT: its records, else its kin's) says which cells
            const open = Math.min(1, (t.outcrop ? t.outcrop.at(cx, cn) / 255 : 0) * 2.5 + edge), floor = Math.min(1, tree * 1.3);
            f *= 0.45 + 0.55 * Math.max(open, floor);
          }
          else {   // the basking lizards (the fence lizard's season is the Sierra's: a stand-in's warmth alone, lzUpdate)
            if (s < STATIC_N && !lzOn) continue;
            f *= 0.25 + 0.75 * Math.min(1, (t.outcrop ? t.outcrop.at(cx, cn) / 255 : 0) * 2.5 + tree * 1.2);
          }
        }
        else if (ID[s] >= EL) {   // the Hoh batch (HOH)
          if (ID[s] === EL) {   // the river flats and meadows; the valley floor in winter, up to the subalpine meadows in summer
            // the band from the tile's own range (ELK_BAND: fractions of its height span above its lowest ground, fitted so
            // the Hoh keeps the Olympic numbers it was drawn with, 300 m and 700 / 1,200 / 1,700 m): the valley floor in
            // winter, the high ground of the range in summer, on Lamar's 1,970-2,930 m as on the Hoh's 165-1,640 m
            const lo = t.heights.min, span = Math.max(1, t.heights.max - lo), base = lo + ELK_BAND.base * span;
            const e = band ? t.heights.at(cx, cn) : base, top = lo + span * (this.season === 'winter' ? ELK_BAND.winter : this.season === 'summer' ? ELK_BAND.summer : ELK_BAND.mid);
            if (e > top) continue;
            f *= (0.55 + 0.45 * edge) * (1 - 0.5 * Math.max(0, tree - 0.6)) * (1 - 0.6 * clamp01((e - base) / Math.max(1, top - base)));
          }
          else if (ID[s] === DS || ID[s] === GJ || ID[s] === CB || ID[s] === BO) f *= 0.2 + 0.8 * Math.min(1, tree * 1.4);   // in the crowns
          else if (ID[s] === PW || ID[s] === SH || ID[s] === TC || ID[s] === RS || ID[s] === EN || ID[s] === BS) f *= 0.35 + 0.65 * Math.min(1, tree * 1.3);   // the shaded floor
          else if (ID[s] === CR) f *= (0.4 + 0.6 * edge) * (1 - 0.6 * Math.min(1, tree));   // open ground and edges
          else if (ID[s] === BC) f *= 0.5 + 0.6 * edge;
          else if (ID[s] === KF || ID[s] === OT || ID[s] === GH || ID[s] === CM) {   // the water: a cell on or beside a stream or pond running now
            const w = this.wetCell(cx, cn, ID[s] === CM ? 0.3 : 0.05, ID[s] === CM ? 6 : 18); if (!w) continue;
            f *= ID[s] === CM || ID[s] === OT ? 0.4 + 0.6 * Math.min(1, w / 0.8) : 1;   // the mergansers and otters where it is deep
          }
          else if (ID[s] === RO || ID[s] === JU || ID[s] === SL) f *= 0.4 + 0.6 * edge;   // the forest's edges and openings
          else if (ID[s] === VT || ID[s] === SR) f *= 0.35 + 0.65 * Math.min(1, tree * 1.3);
          else if (ID[s] === KL || ID[s] === FC || ID[s] === SO || ID[s] === SW || ID[s] === HW) f *= 0.2 + 0.8 * Math.min(1, tree * 1.4);
          else if (ID[s] === MA) { const w = this.wetCell(cx, cn, 0.08, 12); if (!w) continue; }
          else if (ID[s] === SG) { const e = band ? t.heights.at(cx, cn) : 900; if (e < 400) continue; f *= 0.3 + 0.7 * clamp01((e - 400) / 500); }   // the mountain forest
          else if (ID[s] === MO) { const e = band ? t.heights.at(cx, cn) : 1600; if (e < 1300 || e > 2000) continue; f *= 1 - 0.8 * Math.min(1, tree * 2); }   // open subalpine meadows
          else if (ID[s] === YC) { const e = band ? t.heights.at(cx, cn) : 1000; if (e < 900) continue; f *= 1 - 0.5 * Math.min(1, tree); }
          else if (ID[s] === WT || ID[s] === CF) {   // near water: the toad within 150 m of it, the frog at subalpine ponds and wet meadows
            if (ID[s] === CF && band && t.heights.at(cx, cn) < 700) continue;
            const w = this.wetCell(cx, cn, 0.03, ID[s] === CF ? 25 : 60); if (!w && (ID[s] === CF || cls !== 5)) continue;
          }
          if (band && (ID[s] === PW || ID[s] === TC || ID[s] === VT)) { const e = t.heights.at(cx, cn); if (e > 1600) continue; }   // not on the high slopes and ice
          if (band && (ID[s] === RS || ID[s] === EN || ID[s] === BS)) { const e = t.heights.at(cx, cn); if (e > 1200) continue; }   // the lowland and montane forest floor (species_data RANGE)
        }
        else f *= 0.6 + 0.5 * edge;
        if (WATERY.has(s) && !this.wetCell(cx, cn, 0.03, 40)) continue;   // a stand-in kept to water with no water twin (installFauna)
        const lambda = sp.k * f * this.priorAt(sp.code, cx, cn) * (SEASON[sp.code][this.season] ?? 1);
        const rnd = mulberry32(hash(i, j, sp.salt));
        if (rnd() >= lambda) continue;
        this.spawnCell(s, i, j, cx, cn, rnd, keep);
      }
    }
    }
    this.spawnHerds(C, keep);
    for (const s of slotsOf(HK, TV, BA, OS, SS, ME, GW, CG, WG)) if (live[s]) this.spawnSoarers(s, px, pz, keep);
    for (const s of slotsOf(ML)) if (live[s]) this.spawnLion(px, pz, keep, s);   // (and the tile's stand-ins on them: slotsOf)
    for (const s of slotsOf(BE)) if (live[s]) this.spawnBear(px, pz, keep, s);
    for (const id of this.debugIds) if (this.byId.has(id)) keep.add(id);   // summoned (debugging) animals stay
    for (const a of this.remotes.values()) keep.add(a.id);                  // the group members' bodies (players.js)
    if (this.familyIds) for (const id of this.familyIds) if (this.byId.has(id)) keep.add(id);   // the player woodpecker's family
    for (const c of this.carrion) if (!c.gone && Math.hypot(c.x - px, c.z - pz) < LIVE_R + 100) keep.add(c.id);   // a carcass stays while near (carrion.js makes it again when the player comes back)
    for (const id of this.freed) {   // left by the player (release): kept while near, wherever its home cell is
      const a = this.byId.get(id);
      if (a && Math.hypot(a.x - px, a.z - pz) < LIVE_R + 100 && this.perceived.has(SPECIES[a.sp].code)) keep.add(id); else this.freed.delete(id);
    }
    // drop animals whose home cell left the live set; rebuild the per-species slot lists
    for (const [id, a] of this.byId) if (!keep.has(id)) this.byId.delete(id);
    this.layoutSlots();
  }
  // The live set's slots in the species' pools (the remote players' bodies first: a slot is kept for them), the
  // per-species lists, the coveys, flocks, colonies and families: rebuild's tail, and the mirror's layout.
  layoutSlots() {
    const all = [...this.byId.values()];
    this.list = all.filter(a => a.remote).concat(all.filter(a => !a.remote));
    this.bySpecies = SPECIES.map(() => []);
    for (const a of this.list) { const arr = this.bySpecies[a.sp]; if (arr.length < SPECIES[a.sp].cap) { a.slot = arr.length; arr.push(a); } else a.slot = -1; }
    this.list = this.list.filter(a => a.slot >= 0);
    this.bySpecies.forEach((arr, s) => { this.meshes[s].count = arr.length; });
    this.cullOn = SPECIES.map((sp, k) => !!CULL[k]);
    for (const a of this.list) a.culled = false;
    // (each with the tile's stand-ins on it: slotsOf; static tiles: the same slots as ever)
    const cov = new Set(); for (const s of slotsOf(QU)) for (const a of this.bySpecies[s]) if (a.group) cov.add(a.group);
    this.coveys = [...cov];
    // the herds on the deer machine (herdRoles, herdPass, herdSteer): each one's members and their places
    const hg = new Map();
    for (const a of this.list) { const g = a.group; if (!g || a.remote || a.mirror || (KIN[a.sp] !== DR && KIN[a.sp] !== BK && !g.agg)) continue; let M = hg.get(g); if (!M) hg.set(g, M = []); M.push(a); }   // (and a planned flock, whatever its kin)
    this.herdGroups = [...hg.keys()];
    for (const [g, mem] of hg) this.herdRoles(g, mem);
    const mcov = new Set(); for (const s of slotsOf(MQ)) for (const a of this.bySpecies[s]) if (a.group) mcov.add(a.group);
    this.mcoveys = [...mcov];
    const wcov = new Set(); for (const s of slotsOf(GH, CM)) for (const a of this.bySpecies[s]) if (a.group) wcov.add(a.group);   // the water birds (HOH)
    this.wcoveys = [...wcov];
    const fl = new Set(); for (const s of slotsOf(TK)) for (const a of this.bySpecies[s]) if (a.group) fl.add(a.group);
    this.flocks = [...fl];
    const col = new Set(); for (const s of slotsOf(GS, MO)) for (const a of this.bySpecies[s]) if (a.group?.burrows) col.add(a.group);
    this.colonies = [...col]; this.placeBurrows();
    this.fams = new Map();   // v4: each granary's family
    for (const a of this.list) if ((ID[a.sp] === WP || ID[a.sp] === WF) && a.anchor) { let f = this.fams.get(a.anchor.id); if (!f) this.fams.set(a.anchor.id, f = []); f.push(a); }
    this.tagged.length = 0;
  }

  // The water near a cell centre (x, north): the deepest of the centre and eight points r m round it, running or holding
  // water this season (water.js depthAt), or 0 when none reaches minD (HOH: the kingfisher, otter, heron, mergansers).
  wetCell(x, n, minD, r) {
    let best = waterDepthAt(x, n);
    for (let k = 0; k < 8 && best < 2; k++) { const a = k * TAU / 8; best = Math.max(best, waterDepthAt(x + Math.cos(a) * r, n + Math.sin(a) * r)); }
    return best >= minD ? best : 0;
  }
  // A point in the water near (x, z) (scene axes) with depth in [lo, hi]: the best of n tries within r m, nearest the
  // wanted distance from it (dMin..dMax); null when none. The water birds' and the otter's moves.
  waterSpot(x, z, dMin, dMax, lo, hi, rng, tries = 14) {
    let best = null, bs = -Infinity;
    for (let k = 0; k < tries; k++) {
      const ang = rng() * TAU, d = dMin + rng() * (dMax - dMin), wx = x + Math.cos(ang) * d, wz = z + Math.sin(ang) * d;
      const D = waterDepthAt(wx, -wz); if (D < lo || D > hi) continue;
      const sc = D - lo + rng() * 0.2; if (sc > bs) { bs = sc; best = { x: wx, z: wz, d: D }; }
    }
    return best;
  }
  // The water's surface at (x, z): a pond's level or a stream ribbon's height (squirrelControl.js waterAt, wired by main.js
  // as this.waterAt), else the drawn ground (the ribbon lies draped on it).
  surfAt(x, z) { const w = this.waterAt?.(x, z); return w && w.surf != null ? w.surf : this.heights.atXZ(x, z); }
  // Hawks and vultures: one bird per coarse territory cell with probability sp.p, its home a hashed
  // point in the cell; those within LIVE_R + 100 m live. At least one of each always: if no cell
  // passes, the cell whose draw came closest does.
  spawnSoarers(s, px, pz, keep) {
    const sp = SPECIES[s], G = sp.grid, north = -pz, R = LIVE_R + 100, size = this.tile.size;
    let best = null, bestU = 2, n = 0;
    for (let J = Math.floor((north - R) / G); J <= Math.floor((north + R) / G); J++)
      for (let I = Math.floor((px - R) / G); I <= Math.floor((px + R) / G); I++) {
        const rnd = mulberry32(hash(I + 1000, J + 1000, sp.salt)), u = rnd();
        const hx = (I + 0.1 + 0.8 * rnd()) * G, hn = (J + 0.1 + 0.8 * rnd()) * G;
        if (hx < 0 || hn < 0 || hx > size || hn > size || Math.hypot(hx - px, hn - north) > R) continue;
        if (u < sp.p) { this.spawnSoarer(s, I, J, hx, -hn, rnd, keep); n++; }
        else if (u < bestU) { bestU = u; best = [I, J, hx, -hn, rnd]; }
      }
    if (!n && best) this.spawnSoarer(s, best[0], best[1], best[2], best[3], best[4], keep);
  }
  spawnSoarer(s, I, J, x, z, rnd, keep) {
    this.add(`${s}:T${I},${J}`, s, rnd, a => {
      a.hx = x; a.hz = z;
      const dir = rnd() < 0.5 ? 1 : -1, th = rnd() * TAU;
      if (ID[s] === HK) this.soarStart(a, x, z, 45 + rnd() * 45, 100 + rnd() * 150, dir, th, H_SOAR);
      else if (ID[s] === BA) this.soarStart(a, x, z, 70 + rnd() * 60, 80 + rnd() * 180, dir, th, H_SOAR);   // the eagle: wider circles over the river valley
      else if (ID[s] === OS) this.soarStart(a, x, z, 50 + rnd() * 50, 40 + rnd() * 90, dir, th, H_SOAR);   // the osprey: over the river, lower
      else if (ID[s] === SS || ID[s] === ME) this.soarStart(a, x, z, 25 + rnd() * 30, 25 + rnd() * 60, dir, th, H_SOAR);   // the small raptors: low and tight
      else if (ID[s] === GW || ID[s] === CG || ID[s] === WG) this.soarStart(a, x, z, 60 + rnd() * 60, 30 + rnd() * 80, dir, th, V_SOAR);   // the gulls: up the river valley
      else this.soarStart(a, x, z, 50 + rnd() * 60, 40 + rnd() * 140, dir, th, V_SOAR);
    }, keep);
  }

  // The mountain lion: one per coarse territory cell (sp.territory m) with probability sp.p, its home a hashed point in
  // the cell that must be oak, mixed, chaparral or riparian; of the cells within LIVE_R + 150 m only the nearest
  // passing one lives (at most one adult, or a mother with young, in the live set; none is forced).
  spawnLion(px, pz, keep, s = ML) {
    const sp = SPECIES[s], G = sp.territory, north = -pz, R = LIVE_R + 150, size = this.tile.size;
    let best = null, bd = Infinity;
    for (let J = Math.floor((north - R) / G); J <= Math.floor((north + R) / G); J++)
      for (let I = Math.floor((px - R) / G); I <= Math.floor((px + R) / G); I++) {
        const rnd = mulberry32(hash(I + 3000, J + 3000, sp.salt)); if (rnd() >= sp.p) continue;
        const hx = (I + 0.15 + 0.7 * rnd()) * G, hn = (J + 0.15 + 0.7 * rnd()) * G;
        if (hx < 0 || hn < 0 || hx > size || hn > size) continue;
        const d = Math.hypot(hx - px, hn - north); if (d > R || d >= bd) continue;
        if (!this.territoryHome(s, hx, hn, (SUIT.puma_concolor[this.tile.habitat.at(hx, hn)] || 0) >= 0.6)) continue;
        bd = d; best = [I, J, hx, -hn, rnd];
      }
    if (best) this.spawnLionGroup(`${s}:L${best[0]},${best[1]}`, best[2], best[3], best[4], keep, s);
  }
  spawnLionGroup(base, x, z, rnd, keep, s = ML) {
    const female = rnd() < 0.6, young = grpN(s, female && rnd() < 0.4 ? 2 + (rnd() < 0.4) : 1, rnd) - 1;
    const bed = this.nearestOak(x, z, 60);
    const g = { hx: x, hz: z, leader: null, bx: bed ? bed.x + 1.2 : x, bz: bed ? bed.z + 0.8 : z };
    for (let m = 0; m <= young; m++) this.add(`${base}:${m}`, s, rnd, a => {
      a.group = g; a.rank = m; if (!m) g.leader = a;
      a.size = m ? (GRP[s] ? 0.85 + 0.2 * rnd() : 0.6 * (0.95 + 0.1 * rnd())) : female ? 0.94 : 1.04;   // (a stand-in's group, a pride or a pack: grown)
      a.ox = m ? (rnd() - 0.5) * 3 : 0; a.oz = m ? -1 - rnd() * 2 : 0;
      this.mmStart(a, x, z);
    }, keep);
  }

  // The black bear: as the lion, one group per coarse territory cell (sp.territory m) with probability sp.p (times the
  // season: few in winter, denned), its home a hashed point in the cell that bearHome accepts; only the nearest passing
  // cell within LIVE_R + 150 m lives (a lone bear, or a sow with one or two cubs).
  spawnBear(px, pz, keep, s = BE) {
    const sp = SPECIES[s], G = sp.territory, north = -pz, R = LIVE_R + 150, size = this.tile.size;
    const p = sp.p * (SEASON[sp.code][this.season] ?? 1);
    let best = null, bd = Infinity;
    for (let J = Math.floor((north - R) / G); J <= Math.floor((north + R) / G); J++)
      for (let I = Math.floor((px - R) / G); I <= Math.floor((px + R) / G); I++) {
        const rnd = mulberry32(hash(I + 5000, J + 5000, sp.salt)); if (rnd() >= p) continue;
        const hx = (I + 0.15 + 0.7 * rnd()) * G, hn = (J + 0.15 + 0.7 * rnd()) * G;
        if (hx < 0 || hn < 0 || hx > size || hn > size) continue;
        const d = Math.hypot(hx - px, hn - north); if (d > R || d >= bd) continue;
        if (!this.territoryHome(s, hx, hn, this.bearHome(hx, hn))) continue;
        bd = d; best = [I, J, hx, -hn, rnd];
      }
    if (best) this.spawnBearGroup(`${s}:B${best[0]},${best[1]}`, best[2], best[3], best[4], keep, s);
  }
  // A territory's home for slot s: the static lion's and bear's own rule (ok); a stand-in on them (installFauna) any land
  // but open water and bare rock (the tile's research put it here; its numbers are the pipeline's density)
  territoryHome(s, x, north, ok) {
    if (s < STATIC_N || ok) return ok;
    const c = this.tile.habitat.at(x, north); return c !== 0 && c !== 7 && c !== 8;
  }
  // A bear's home ground (x, north): conifer or mixed forest, riparian woodland or chaparral at 1,000 m and above; oak
  // woodland from 800 m in fall, when the bears come down to the acorns (the pipeline's range is 800-3,000 m).
  bearHome(x, north) {
    const c = this.tile.habitat.at(x, north), e = this.tile.heights.at(x, north);
    if (c === 1) return this.season === 'fall' && e >= 800;
    return (c === 2 || c === 3 || c === 4 || c === 6) && e >= 1000 && e <= 3000;
  }
  spawnBearGroup(base, x, z, rnd, keep, s = BE) {
    const sow = rnd() < 0.55, cubs = grpN(s, sow && rnd() < 0.5 ? 2 + (rnd() < 0.45) : 1, rnd) - 1;
    const bed = this.nearestOak(x, z, 60) || this.nearestConifer(x, z, 60);   // bedded at the foot of a tree
    const g = { hx: x, hz: z, leader: null, bx: bed ? bed.x + 1.6 : x, bz: bed ? bed.z + 1.0 : z };
    for (let m = 0; m <= cubs; m++) this.add(`${base}:${m}`, s, rnd, a => {
      a.group = g; a.rank = m; if (!m) g.leader = a;
      a.size = m ? (GRP[s] ? 0.8 + 0.25 * rnd() : 0.45 * (0.9 + 0.2 * rnd())) : sow ? 0.92 : 1.06;   // cubs of the year; a sow; a boar (a stand-in's group, a troop: grown)
      a.ox = m ? (rnd() - 0.5) * 2.5 : 0; a.oz = m ? -0.8 - rnd() * 1.5 : 0;
      this.mmStart(a, x, z);
    }, keep);
  }

  // One cell's animals (a squirrel; a woodpecker family; a raven or a pair; a deer group).
  spawnCell(s, i, j, cx, cn, rnd, keep, jitter = 30) {
    const x = cx + (rnd() - 0.5) * jitter, z = -(cn + (rnd() - 0.5) * jitter);
    const base = `${s}:${i},${j}`, kn = KIN[s], H2 = HOH[s];
    if (ID[s] === BS) {   // banana slugs: one to three on the forest floor, a few metres apart
      const n = 1 + Math.floor(rnd() * rnd() * 3);
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        a.x = x + (rnd() - 0.5) * 6; a.z = z + (rnd() - 0.5) * 6; a.y = this.heights.atXZ(a.x, a.z); a.yaw = rnd() * TAU;
        a.size = 0.8 + rnd() * 0.4; a.state = SL_CRAWL; a.t = rnd() * 60;
      }, keep);
    } else if (kn === SQ) {   // the gray squirrel round an oak; the Douglas squirrel round a conifer
      const home = (ID[s] === DS ? this.nearestConifer(x, z, 45) : this.nearestOak(x, z, 45)) || this.standInTree(s, x, z, 45); if (!home) return;
      this.add(base, s, rnd, a => { a.anchor = home; a.tree = home; this.sqStart(a); }, keep);
    } else if (ID[s] === WP) {   // a family of 3-6 on its granary (a stash tree; summoned ones take the nearest oak)
      const gran = (this._near && (this.nearestOak(x, z, 30, true) || this.nearestOak(x, z, 30))) || this.nearestOak(x, z, 150, true) || this.nearestOak(x, z, 60);
      if (!gran) return;
      const n = grpN(s, 3 + Math.floor(rnd() * 4), rnd);
      for (let m = 0; m < n; m++) {
        const id = `${base}:${m}`, female = (seedOf(id, 0xfe3) & 1) === 1;
        this.add(id, female && s < STATIC_N ? WF : s, rnd, a => { a.anchor = gran; this.wpStart(a, m); }, keep);   // (a stand-in: one slot, no female colouring)
      }
    } else if (kn === RV) {   // a raven pair (or one); crows in a family group of two to four, lower
      const n = grpN(s, ID[s] === CR ? 2 + Math.floor(rnd() * 3) : rnd() < 0.55 ? 2 : 1, rnd), R = 35 + rnd() * 40, alt = (ID[s] === CR ? 25 : 50) + rnd() * (ID[s] === CR ? 50 : 100), dir = rnd() < 0.5 ? 1 : -1, th = rnd() * TAU;
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        a.hx = x; a.hz = z; this.rvStart(a, x, z, R + m * 8, alt + m * 6, dir, th + m * 0.6);
      }, keep);
    } else if (kn === QU || kn === MQ) {   // a covey (the mountain quail's: a pair or three in spring, 6-12 the rest of the year)
      const se = this.season, W = H2?.water ? H2 : null;
      let n = ID[s] === MQ ? (se === 'spring' ? 2 + (rnd() < 0.3) : 6 + Math.floor(rnd() * 7))
        : se === 'spring' ? 2 + Math.floor(rnd() * 3) : se === 'summer' ? 6 + Math.floor(rnd() * 7) : 8 + Math.floor(rnd() * 8);
      let gx = x, gz = z;
      if (H2 && !W) n = H2.n[0] + Math.floor(rnd() * (H2.n[1] - H2.n[0] + 1));   // the sooty grouse: one to three
      else if (!W) n = grpN(s, n, rnd);   // a stand-in's group (with HOH, its n is the group already)
      if (W) {   // the heron alone at the water's edge; the mergansers in a knot on the water (HOH)
        n = W.n[0] + Math.floor(rnd() * (W.n[1] - W.n[0] + 1));
        const w = this.waterSpot(x, z, 0, 40, W.depth[0], W.depth[1], rnd, 24); if (!w) return;
        gx = w.x; gz = w.z;
      }
      const g = { sp: s, x: gx, z: gz, hx: gx, hz: gz, tx: gx, tz: gz, dx: 0, dz: 1, state: G_FORAGE, t: 5 + rnd() * 30, cool: 10 + rnd() * 60, n, leader: null, speed: 3 };
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        a.group = g; a.rank = m; if (!m) g.leader = a;
        const ang = rnd() * TAU, d = Math.sqrt(rnd()) * (W ? W.spread : 2.8);
        a.ox = Math.cos(ang) * d; a.oz = Math.sin(ang) * d;
        a.x = gx + a.ox; a.z = gz + a.oz; a.y = W ? this.surfAt(a.x, a.z) : this.heights.atXZ(a.x, a.z); a.yaw = rnd() * TAU;
        a.state = Q_FORAGE; a.pose = 1; a.t = rnd() * 3;
        if (ID[s] === CM) a.variant = (seedOf(a.id, 0xd8a) % 100) < 35 ? 1 : 0;   // a drake now and then among the redheads
      }, keep);
    } else if (kn === SJ || kn === ST) {   // a family group around a home tree (oaks; pines for the Steller's jay; HOH: the conifer birds, the kingfisher's tree over the water)
      const home = (ID[s] === KF ? this.waterTree(x, z, 70, rnd) : ID[s] === SJ ? this.nearestOak(x, z, 60) : this.nearestConifer(x, z, 60)) || this.standInTree(s, x, z, 60); if (!home) return;
      const n = H2 ? H2.n[0] + Math.floor(rnd() * (H2.n[1] - H2.n[0] + 1)) : grpN(s, 2 + Math.floor(rnd() * 3), rnd), g = { home, tree: home, leader: null, move: 0, t: 4 + rnd() * 15, ground: false };
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        a.group = g; a.rank = m; if (!m) g.leader = a; a.anchor = home; a.tree = home;
        this.jaySpot(a, home, false); a.x = a.tx; a.y = a.ty; a.z = a.tz;
        a.state = J_PERCH; a.pose = 1; a.yaw = rnd() * TAU; a.t = rnd() * 4;
        if (ID[s] === KF) a.variant = (seedOf(a.id, 0xb1f) & 1);   // the male (no rufous band) half the time
      }, keep);
    } else if (kn === FX || kn === CY) {   // a fox alone; a coyote alone or a pair; HOH: a bobcat alone, an otter or a mother with one or two young by the water
      let hx = x, hz = z;
      if (ID[s] === OT) { const w = this.waterSpot(x, z, 0, 40, 0.15, 9, rnd, 24); if (!w) return; hx = w.x; hz = w.z; }
      const n = grpN(s, ID[s] === CY && rnd() < 0.4 ? 2 : ID[s] === OT && rnd() < 0.45 ? 2 + (rnd() < 0.4 ? 1 : 0) : 1, rnd), bed = ID[s] === FX ? this.nearestOak(x, z, 40) : ID[s] === BC ? this.nearestConifer(x, z, 40) : null;
      const g = { hx, hz, leader: null, bx: bed ? bed.x + 1.5 : hx, bz: bed ? bed.z - 1 : hz };
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        a.group = g; a.rank = m; if (!m) g.leader = a;
        a.ox = m ? (rnd() - 0.5) * 4 : 0; a.oz = m ? -2 - rnd() * 3 : 0;
        this.mmStart(a, hx, hz);
        if (ID[s] === OT && m) a.size *= 0.65;   // the young
      }, keep);
    } else if (kn === RB) {   // one to three brush rabbits around a patch of cover (an oak if one is near, else the brush); a snowshoe hare or two under the conifers
      const n = grpN(s, ID[s] === SH ? 1 + (rnd() < 0.25 ? 1 : 0) : 1 + Math.floor(rnd() * rnd() * 3), rnd), o = ID[s] === SH ? this.nearestConifer(x, z, 20) : this.nearestOak(x, z, 20);
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        const ang = rnd() * TAU, d = rnd() * 4;
        a.hx = (o ? o.x : x) + Math.cos(ang) * d; a.hz = (o ? o.z : z) + Math.sin(ang) * d;
        a.x = a.hx; a.z = a.hz; a.y = this.heights.atXZ(a.x, a.z); a.yaw = rnd() * TAU; a.size = 0.9 + rnd() * 0.15;
        a.state = B_FORM; a.t = rnd() * 6;
        if (ID[s] === SH) a.variant = this.season === 'winter' && this.heights.atXZ(a.x, a.z) > 900 ? 1 : 0;   // white above ~900 m in winter; the lowland hares stay brown
      }, keep);
    } else if (ID[s] === JR) {   // a jackrabbit, or two a few metres apart: each its own form, beside a shrub if one is near
      const n = grpN(s, rnd() < 0.3 ? 2 : 1, rnd);
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        let fx = x + (m ? (rnd() - 0.5) * 14 : 0), fz = z + (m ? (rnd() - 0.5) * 14 : 0);
        const sh = this.shrubSpot(fx, fz, 10); if (sh) { fx = sh.x; fz = sh.z; }
        a.hx = fx; a.hz = fz; a.x = fx; a.z = fz; a.yaw = rnd() * TAU; a.size = 0.92 + rnd() * 0.16; a.u1 = rnd(); a.peak = 1;
        a.state = JK_FORM; a.t = rnd() * 8; a.pose = JACK.hunch;
        if (this.jkActive(a)) {   // spawned at night: already out on its feeding ground
          const ang = rnd() * TAU, d = JACK.out[0] + rnd() * (JACK.out[1] - JACK.out[0]);
          a.bx = fx + Math.cos(ang) * d; a.bz = fz + Math.sin(ang) * d;
          if (this.landOK(a.bx, a.bz)) { a.x = a.bx; a.z = a.bz; a.state = JK_FEED; a.pose = 0; a.t = rnd() * 4; }
        }
        a.y = this.heights.atXZ(a.x, a.z);
      }, keep);
    } else if (ID[s] === TK) {   // a flock of 6-15 wild turkeys: hens (0.8 scale, the hen colours) and toms
      const n = grpN(s, 6 + Math.floor(rnd() * 10), rnd);
      const g = { fsp: s, x, z, hx: x, hz: z, tx: x, tz: z, state: TF_FORAGE, t: 5 + rnd() * 30, cool: 0, n, leader: null, tree: null, roost: false, ft: 0 };
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        a.group = g; a.rank = m; if (!m) g.leader = a;
        const ang = rnd() * TAU, d = Math.sqrt(rnd()) * TURKEY.spread * Math.max(1, bg(s).stride);   // (a bigger bird: a wider flock)
        a.ox = Math.cos(ang) * d; a.oz = Math.sin(ang) * d;
        a.x = x + a.ox; a.z = z + a.oz; a.y = this.heights.atXZ(a.x, a.z); a.yaw = rnd() * TAU;
        a.variant = (seedOf(a.id, 0x7e4) % 100) < TURKEY.hen * 100 ? 1 : 0;   // hen
        a.size = (a.variant ? 0.8 : 1) * (0.95 + 0.1 * rnd());
        a.state = T_FORAGE; a.pose = 1; a.t = rnd() * 3;
      }, keep);
    } else if (kn === GS) {   // a colony of 4-12 round 3-6 burrow mouths (HOH: a marmot family of 3-8 on a subalpine meadow)
      const nb = GSQ.burrows[0] + Math.floor(rnd() * (GSQ.burrows[1] - GSQ.burrows[0] + 1)), burrows = [];
      for (let b = 0; b < nb * 3 && burrows.length < nb; b++) {
        const ang = rnd() * TAU, d = 1 + rnd() * 4, bx = x + Math.cos(ang) * d, bz = z + Math.sin(ang) * d;
        if (this.landOK(bx, bz)) burrows.push({ x: bx, z: bz, y: 0, yaw: rnd() * TAU });
      }
      if (!burrows.length) return;
      const n = grpN(s, GSQ.members[0] + Math.floor(rnd() * (GSQ.members[1] - GSQ.members[0] + 1)), rnd);
      const g = { sp: s, x, z, burrows, state: C_OK, t: 0, sentinel: null, watch: 5 + rnd() * 20, leader: null, threat: 0 };
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        a.group = g; a.rank = m; if (!m) g.leader = a;
        const b = burrows[m % burrows.length], ang = rnd() * TAU, d = rnd() * 4;
        a.hb = b; a.x = b.x + Math.cos(ang) * d; a.z = b.z + Math.sin(ang) * d; a.y = this.heights.atXZ(a.x, a.z);
        a.yaw = rnd() * TAU; a.size = 0.85 + rnd() * 0.25; a.state = G_FEED; a.t = rnd() * 3;
      }, keep);
    } else if (kn === LZ && (REPT[s] === 'water' || REPT[s] === 'walk')) this.rpSpawn(s, base, x, z, rnd, keep);   // a crocodilian at its water, a tortoise on the open ground
    else if (kn === LZ && REPT[s] === 'snake') this.snSpawn(s, base, x, z, cx, cn, rnd, keep);   // a snake by its cover
    else if (kn === LZ) {   // fence lizards at the cell's rocks and trunks (a male at each, a female or two near); the salamanders on the floor beside them
      const amph = ID[s] !== LZ, sites = amph ? this.amphSites(x, z, rnd) : this.lzSites(x, z, cx, cn, rnd);
      for (let k = 0, m = 0; k < sites.length; k++) {
        const site = sites[k], nf = rnd() < 0.5 ? 0 : 1 + (rnd() < 0.3 ? 1 : 0);
        for (let f = 0; f <= nf; f++, m++) this.add(`${base}:${m}`, s, rnd, a => {
          a.site = site; a.male = f === 0 && !amph && (s < STATIC_N || PUSHUP.has(s)) ? 1 : 0; a.home = null; a.tries = 0; a.vis = 0;
          a.size = (a.male ? 1 : 0.85) * (0.9 + 0.2 * rnd()); a.x = site.x; a.z = site.z; a.y = this.heights.atXZ(site.x, site.z);
          a.state = L_BASK; a.t = rnd() * 2; a.next = LIZ.push[0] + rnd() * (LIZ.push[1] - LIZ.push[0]);
        }, keep);
      }
    } else if (kn === VO) {   // a vole on its runway (two now and then): a 2-5 m track through the grass (HOH: a chipmunk along a log, a deer mouse on the floor)
      const n = grpN(s, rnd() < 0.3 ? 2 : 1, rnd);
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        const ang = rnd() * TAU, L = 2 + rnd() * 3, cx = x + (rnd() - 0.5) * 6, cz = z + (rnd() - 0.5) * 6;
        a.sx = cx - Math.cos(ang) * L / 2; a.sz = cz - Math.sin(ang) * L / 2; a.tx = cx + Math.cos(ang) * L / 2; a.tz = cz + Math.sin(ang) * L / 2;
        a.u = rnd(); a.h = a.u; a.x = a.sx + (a.tx - a.sx) * a.u; a.z = a.sz + (a.tz - a.sz) * a.u; a.y = this.heights.atXZ(a.x, a.z); a.yaw = Math.atan2(a.tx - a.sx, a.tz - a.sz);
        a.state = VL_PAUSE; a.t = rnd() * 3;
      }, keep);
    } else if (kn === DR) {
      // deer: a herd of 3-6 around a leader doe; about one follower in three is a buck (its own slot, BK). Elk (HOH): a herd of
      // 5-16 cows, calves and yearlings round a lead cow; in the rut (September, October) a herd bull with it and a satellite or
      // two; otherwise a bull in seven or so (young bulls; the old ones in their own bands, not drawn yet)
      const elk = ID[s] === EL, n = grpN(s, elk ? 5 + Math.floor(rnd() * 12) : 3 + Math.floor(rnd() * 4), rnd), g = { hx: x, hz: z, leader: null, wx: x, wz: z, gap: elk ? 3.6 : 2.6, spread: elk ? 16 : 9 };
      const rut = this.month >= 9 && this.month < 11;
      for (let m = 0; m < n; m++) {
        const id = `${base}:${m}`, buck = m > 0 && (this._forceBuck || (elk ? (rut && m <= 2) || (seedOf(id, 0xb0c) % 1000) < 140 : (seedOf(id, 0xb0c) % 1000) < 300));
        this.add(id, buck && s < STATIC_N ? (elk ? EB : BK) : s, rnd, a => {   // (a stand-in's herd: all in its own slot)
          a.group = g; a.rank = m; a.ox = m ? (rnd() - 0.5) * g.spread : 0; a.oz = m ? (rnd() - 0.5) * g.spread : 0;
          if (elk && !buck && m > 0 && this.month >= 5 && (seedOf(id, 0xca1) % 100) < 30) a.size *= 0.55 + 0.25 * Math.min(1, (this.month - 5) / 7);   // the year's calves
          if (!m) g.leader = a;
          a.x = x + a.ox; a.z = z + a.oz; a.yaw = rnd() * TAU; a.state = D_GRAZE; a.t = rnd() * 10;
          if (buck) { const h = seedOf(id, 0xa47); a.u1 = (h & 1023) / 1023; a.u2 = ((h >>> 10) & 1023) / 1023; a.u3 = ((h >>> 20) & 1023) / 1023; a.young = (seedOf(id, 0x7e5) % 100) < 35 ? 1 : 0; if (a.young) a.size *= 0.94; }
        }, keep);
      }
    }
  }
  // The season's planned herds (installHerds): each a herd aggregate (this.herdAgg: its centre, kept while the season
  // lasts, so a herd that walked off is met where it went), its members live while its centre is within LIVE_R + its
  // radius of this player or, as the host, another (C: [x, north] pairs).
  spawnHerds(C, keep) {
    const season = this.season, live = this.sim;
    if (this.herdSeason !== season || !this.herdAgg) { this.herdAgg = new Map(); this.herdSeason = season; }
    for (const k of Object.keys(HERDS)) {
      const s = +k, plan = HERDS[s][season]; if (!plan || !live[s]) continue;
      if (GATE && s < STATIC_N && !GATE.has(SPECIES[s].code)) continue;
      for (let i = 0; i < plan.length; i++) {
        const h = plan[i], key = `${s}:${i}`;
        let A = this.herdAgg.get(key);
        if (!A) this.herdAgg.set(key, A = { key, flock: FLOCK[s] || null, s, i, n: h.count, r: h.r, x: h.x, z: -h.n, hx: h.x, hz: -h.n, g: null, live: false, lay: null, wx: undefined, wz: undefined, rng: mulberry32(seedOf(`${SPECIES[s].code}:${season}:${i}`, 0xa66)), wt: 0 });
        let near = false;
        for (const [qx, qn] of C) if (Math.hypot(A.x - qx, -A.z - qn) < LIVE_R + A.r) { near = true; break; }
        if (!near && A.live) this.herdKeep(A);   // going far: the far tier draws them where they were
        if (near !== A.live && this.farT) this.farT.acc = FAR_STEP;   // the far tier redrawn this frame: never both, never neither
        A.live = near;
        if (near) this.spawnHerd(A, keep); else A.g = null;
      }
    }
  }
  // A herd's rut, from herds.json (library/herds/species.json) or the kin's months.
  herdRut(s) {
    const elk = ID[s] === EL, deer = ID[s] === DR, R = HERD_RUT[s] || (elk ? [9, 10] : deer ? [11, 12] : null), mo = this.month;
    return !!R && mo >= R[0] && mo < R[1] + 1;
  }
  // Whether a herd of slot s is up and about at this hour (drUpdate's rule), and lies down when not.
  herdUp(s, hour = this.hour) { return REST_STAND.has(s) || (ACT[s] ? actAt(s, hour) : hour < 9.5 || hour > 16.5); }
  // The members' places round the aggregate's centre, seeded by their ids, exactly as spawnHerd makes them (each id's
  // rnd draws in add()'s order: its own seed, its size, then the angle, distance, heading, its first pause and a calf's
  // offset): Float32Array of [ox, oz, yaw, size, bull, calf] per member. Cows in a disc of 0.85 radii, the lead cow at
  // the front the way it faces, calves at the last cow's flank, the year's calves smaller from April, bulls larger.
  herdLayout(A) {
    const s = A.s, code = SPECIES[s].code, mo = this.month, rut = this.herdRut(s), out = new Float32Array(A.n * 6);
    let cowX = 0, cowZ = 0;
    for (let m = 0; m < A.n; m++) {
      const id = `herd:${code}:${this.season}:${A.i}:${m}`, rnd = mulberry32(seedOf(id, 0x4e7d));
      const bull = !FLOCK[s] && m > 0 && (seedOf(id, 0xb0c) % 1000) < (rut ? 140 : 60);   // (a flock: no bulls, no calves)
      rnd(); let size = 0.9 + rnd() * 0.2;
      const ang = rnd() * TAU, d = Math.sqrt(rnd()) * A.r * 0.85, yaw = rnd() * TAU; rnd();
      let ox = Math.cos(ang) * d, oz = Math.sin(ang) * d, calf = 0;
      if (!m) { ox = Math.sin(yaw) * 0.55 * A.r; oz = Math.cos(yaw) * 0.55 * A.r; }
      if (!FLOCK[s] && !bull && m > 0 && mo >= 4 && mo < 10 && (seedOf(id, 0xca1) % 100) < 22) { calf = 1; size *= 0.5 + 0.3 * Math.min(1, (mo - 4) / 6); ox = cowX + (rnd() - 0.5) * 3; oz = cowZ + (rnd() - 0.5) * 3; }
      else if (!bull) { cowX = ox; cowZ = oz; }
      if (bull) { if ((seedOf(id, 0x7e5) % 100) < 35) size *= 0.94; else if (s >= STATIC_N) size *= 1.08; }
      out.set([ox, oz, yaw, size, bull ? 1 : 0, calf], m * 6);
    }
    return out;
  }
  // One planned herd's members round its aggregate's centre: cows, the year's calves (spring and summer), bulls (in the rut
  // a share of the herd; otherwise a few, at its edge); a static elk's bulls in their own slot (EB), a mule deer's bucks (BK).
  // Placed from the layout the far tier drew (A.lay: kept from the members when the herd last went far, else herdLayout),
  // lying down if the herd is down at this hour, so the bodies the far tier drew become these with nothing moving.
  spawnHerd(A, keep) {
    const s = A.s, code = SPECIES[s].code, elk = ID[s] === EL, deer = ID[s] === DR, rut = this.herdRut(s);
    const g = A.g ||= { hx: A.hx, hz: A.hz, leader: null, wx: A.wx ?? A.x, wz: A.wz ?? A.z, gap: elk ? 3.6 : 2.6, spread: A.r, r: A.r, agg: A, n: A.n, rut };
    A.flock = FLOCK[s] || null;
    const vs = s < STATIC_N ? (elk ? EB : deer ? BK : s) : s, L = A.lay || (A.lay = this.herdLayout(A)), up = this.herdUp(s);
    for (let m = 0; m < A.n; m++) {
      if (A.dead?.has(m) && !this.byId.has(`herd:${code}:${this.season}:${A.i}:${m}`)) continue;   // killed (its carcass gone): not again this season
      const id = `herd:${code}:${this.season}:${A.i}:${m}`, rnd = mulberry32(seedOf(id, 0x4e7d)), o = m * 6, bull = L[o + 4] > 0;
      this.add(id, bull ? vs : s, rnd, a => {
        a.group = g; a.rank = m; a.bull = bull; a.calf = L[o + 5] > 0;
        a.ox = L[o]; a.oz = L[o + 1]; a.yaw = L[o + 2]; a.size = L[o + 3];
        if (!m) g.leader = a;
        a.x = A.x + a.ox; a.z = A.z + a.oz; a.y = this.heights.atXZ(a.x, a.z); a.state = up ? D_GRAZE : D_BED; a.pose = up ? 0 : 1; a.t = rnd() * 10;
        if (FLOCK[s]) { a.state = D_GRAZE; a.pose = 1; a.air = 0; if (FLOCK[s] === 'water') a.y = this.surfAt(a.x, a.z); }   // a flock bird: folded, on its feet or on the water
        if (bull) { const hh = seedOf(id, 0xa47); a.u1 = (hh & 1023) / 1023; a.u2 = ((hh >>> 10) & 1023) / 1023; a.u3 = ((hh >>> 20) & 1023) / 1023; a.young = (seedOf(id, 0x7e5) % 100) < 35 ? 1 : 0; }
      }, keep);
    }
  }
  // The herd went far: its members' places round its centre kept (A.lay), for the far tier to draw and spawnHerd to put
  // them back. (Members the player is in, or that died, keep their slot in the layout where they were last.)
  herdKeep(A) {
    const g = A.g; if (!g?.mem?.length) return;
    const L = A.lay && A.lay.length === A.n * 6 ? A.lay : (A.lay = this.herdLayout(A));
    for (const a of g.mem) { if (a.rank === undefined || a.rank >= A.n) continue; const o = a.rank * 6; L[o] = a.x - A.x; L[o + 1] = a.z - A.z; L[o + 2] = a.yaw; L[o + 3] = a.size; }
    A.wx = g.wx; A.wz = g.wz;
  }
  add(id, s, rnd, init, keep) {
    if (GATE && s < STATIC_N && !GATE.has(SPECIES[s].code)) return;   // not on this tile (installFauna's gate; a variant by its base's code)
    keep.add(id);
    if (this.held.has(id)) return;   // the player is in it (take)
    const old = this.byId.get(id);
    if (old) return;   // still live: keeps its state
    const seed = (rnd() * 4294967296) >>> 0;
    const a = this.record(id, s, mulberry32(seed), 0.9 + rnd() * 0.2);
    init(a);
    this.byId.set(id, a);
  }
  // A fresh record of species s (the fields every update reads), not yet placed.
  record(id, s, rng, size) {
    const a = {
      id, sp: s, slot: -1, rng, size, n: -1, mirror: false, remote: null,
      x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, lift: 0,
      state: 0, t: 0, u: 0, dur: 1, speed: 0, next: 0,
      phase: rng() * TAU, amp: 0, pose: 0, flick: 0, flickV: 0,
      sx: 0, sy: 0, sz: 0, tx: 0, ty: 0, tz: 0, arc: 0,
      anchor: null, tree: null, face: 0, h: 0, scared: 0,
      hx: 0, hz: 0, cx: 0, cz: 0, R: 50, alt: 80, dir: 1, th: 0, flapT: 0,
      group: null, ox: 0, oz: 0, rank: 0, air: 0, fly: 0, acc: 0, wait: 0, moveSeen: 0, peak: 0, V: 10, rock: 0,
      e0: 0, e1: 0, variant: ID[s] === QU || ID[s] === MQ ? seedOf(id, 0x5e7) & 1 : 0,   // aAnim2 (drawn meshes); the quail's sex (from the id)
      hopU: 1, hopX: 0, hopZ: 0, hopDX: 0, hopDZ: 0, hopH: 0,         // scrub-jay ground hop
      hFrac: 0.5,                                                      // Steller's jay: perch height in the crown (fraction of the tree)
      e2: 0, e3: 0, vis: 1, culled: false, next2: 0, cool: 0, zig: 0, zigT: 0,   // mammals (aAnim2.z, .w; hidden; pounce lift)
      wy: NaN,                                                          // deer: the heading a standing deer steps round to (drUpdate)
      u1: 0.5, u2: 0.5, u3: 0.5, young: 0,                             // buck: antler calendar jitter, forked-horn
      task: 0, acorn: null, carry: 0, ep: -1, bx: 0, bz: 0, cid: null, work: 0,   // acorn game collector
      raidOak: null, raidH: 0, fleeOak: null, offT: 0, eatT: 0, guard: null, mob: null, mobT: 0, dive: 0,   // v4: raids, guards, mobbing
      gm: 0, wfV: 0, wing: 0, look: 0, hopping: 0, after: 0, afterT: 0, perchY: null, perchTop: false, hop0: 0, tRest: 0,   // raven on the ground (ground model)
      spd: 0, wr: 0, phz: 0, phaseP: 0,   // the gait's speed and turn rate, the wing beat's rate (the stream, animalNet.js)
    };
    return a;
  }

  // ---- squirrel -----------------------------------------------------------------------------------
  sqStart(a) {
    const o = a.tree, r = a.rng;
    if (r() < (this.season === 'fall' ? 0.25 : 0.45)) {   // start up in the crown
      const rec = this.sqWood(o), k = rec ? Math.floor(r() * rec.sqLimbs.length) : -1, p = rec && this.sqPath(rec, -1, k);
      if (p) {   // out on a limb of the drawn wood
        a.path = p; a.prec = rec; a.limb = k; a.pdir = 1; a.pu = p.len; a.pi = 0; this.sqFollow(a, 0, 0);
        a.state = S_SIT; a.t = 3 + r() * 20; a.pose = 0.6; return;
      }
      a.path = null; a.face = r() * TAU; this.sqBranch(a); a.state = S_SIT; a.t = 3 + r() * 20; a.pose = 1;
      a.x = a.tx; a.y = a.ty; a.z = a.tz; a.pitch = -0.5;
    } else {
      const ang = r() * TAU, d = Math.sqrt(r()) * (3 + 3 * o.scale);
      a.x = o.x + Math.cos(ang) * d; a.z = o.z + Math.sin(ang) * d; a.y = this.heights.atXZ(a.x, a.z);
      a.yaw = r() * TAU; a.state = S_PAUSE; a.t = r() * 3;
    }
  }
  sqBranch(a) {   // a sitting place out on a limb, just above the fork
    const o = a.tree, r = a.rng, fh = forkHeight(o), t = trunkAt(o, fh, this._t);
    const d = (1.0 + r() * 1.6) * o.scale, hh = 0.3 + r() * 0.9;
    a.tx = t.x + Math.sin(a.face) * d; a.ty = t.y + hh; a.tz = t.z + Math.cos(a.face) * d;
  }
  sqRunTo(a, x, z, speed, next) {
    a.tx = x; a.tz = z; a.speed = speed; a.next = next; a.state = S_RUN; a.via = false;
    a.yaw = Math.atan2(x - a.x, z - a.z);
  }
  // Run to the trunk base and climb. With the drawn wood known (sqWood): up the trunk and out along a limb (sqPath),
  // a scared one out the limb on the far side of the trunk from the player; running round the trunk's foot to the
  // limb's side first. Otherwise (a raid; wood not known) up the trunk on the side facing us to the fork, as before.
  sqToTrunk(a, speed) {
    const o = a.tree, r = a.rng; a.face = Math.atan2(a.x - o.x, a.z - o.z);
    const rec = a.task === T_RAID ? null : this.sqWood(o);
    if (rec) {
      const L = rec.sqLimbs, P = this.flight.pos;
      let k = Math.floor(r() * L.length);
      if (a.scared) {
        const px = P.x - o.x, pz = P.z - o.z, pl = Math.hypot(px, pz) || 1;
        let bv = Infinity;
        L.forEach((l, i) => { const v = (l.hx * px + l.hz * pz) / pl + 0.3 * r(); if (v < bv) { bv = v; k = i; } });
      }
      const p = this.sqPath(rec, -1, k);
      if (p) {
        a.path = p; a.prec = rec; a.limb = k; a.pdir = 1; a.pu = 0; a.pi = 0;
        const t = trunkAt(o, 0, this._t), x = p.pts[0], z = p.pts[2];
        this.sqRunTo(a, x, z, speed, S_CLIMB);
        // the straight way passes the trunk: first round its foot on our side
        const ex = x - a.x, ez = z - a.z, e2 = ex * ex + ez * ez, u = e2 > 1e-6 ? Math.max(0, Math.min(1, ((t.x - a.x) * ex + (t.z - a.z) * ez) / e2)) : 0;
        const R = t.r + 0.35;
        if (Math.hypot(a.x + ex * u - t.x, a.z + ez * u - t.z) < R) {
          const side = Math.sign(Math.sin(Math.atan2(x - t.x, z - t.z) - a.face)) || 1, ang = a.face + side * Math.PI / 2;
          a.vx = x; a.vz = z; a.via = true; a.tx = t.x + Math.sin(ang) * R; a.tz = t.z + Math.cos(ang) * R; a.yaw = Math.atan2(a.tx - a.x, a.tz - a.z);
        }
        return;
      }
    }
    a.path = null;
    const t = trunkAt(o, 0, this._t), rr = t.r + 0.06;
    this.sqRunTo(a, t.x + Math.sin(a.face) * rr, t.z + Math.cos(a.face) * rr, speed, S_CLIMB);
  }

  // ---- squirrel in the canopy: the drawn wood (perch.js) ------------------------------------------
  // The tree's wood as perch.js knows it (the near set's instance of this oak), with the limbs a squirrel goes out on
  // (sqLimbs) and its paths (sqPaths), both cached on the record; null when the wood is not known (the trunk-and-fork
  // climb then). Limbs: off the bole or the main stem's wood, at least 3 cm thick at the base, with a metre or more of
  // wood 2 cm thick, ending 2 m or more above the ground, not steeper than ~44 degrees there, reaching 0.5 m out.
  sqWood(o) {
    const Q = this.flight.perchQuery?.(); if (!Q) return null;
    let rec = o.prec;
    if (!rec || Q.byKey.get(rec.key) !== rec) rec = o.prec = Q.recAt(o.x, o.z);
    if (!rec) return null;
    if (!rec.sqLimbs) {
      const stems = Q.joins(rec), fk = Q.fork(rec), L = [], q = {};
      rec.sqRoot = fk ? fk.st : null; rec.sqPaths = new Map();
      if (fk) for (const st of stems) {
        if (!st.par) continue;
        const b = Q.baseS(st), e = Q.thinEnd(st, 0.02) - 0.1;
        if (st.rad[0] < 0.03 || e - b < 1) continue;
        Q.at(st, e, q);
        if (q.y - this.heights.atXZ(q.x, q.z) < 2 || Math.abs(q.dy) > 0.7) continue;
        const hx = q.x - rec.x, hz = q.z - rec.z, h = Math.hypot(hx, hz); if (h < 0.5) continue;
        L.push({ st, s: e, hx: hx / h, hz: hz / h });
      }
      rec.sqLimbs = L;
    }
    return rec.sqLimbs.length ? rec : null;
  }
  // The path along the wood (perch.js route) from the ground (-1) or limb `from` to limb `to`, cached per tree: the feet
  // on the bark every 0.25 m at most, on the side away from the trunk (on top of a limb; on the trunk, the limb's side)
  // and the way out of the bark there: { pts, ups, cum, len }.
  sqPath(rec, from, to) {
    const key = from * 1000 + to; let p = rec.sqPaths.get(key); if (p !== undefined) return p;
    const Q = this.flight.perchQuery(), L = rec.sqLimbs, end = k => k < 0 ? { st: rec.sqRoot, s: 0.35 } : L[k];
    const R = Q.route(rec, end(from), end(to));
    if (!R || R.rad.length < 2) { rec.sqPaths.set(key, null); return null; }
    const side = L[to], n = R.rad.length, A = R.pts, pts = new Float32Array(n * 3), ups = new Float32Array(n * 3), cum = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const j = Math.min(i, n - 2), dx = A[j * 3 + 3] - A[j * 3], dy = A[j * 3 + 4] - A[j * 3 + 1], dz = A[j * 3 + 5] - A[j * 3 + 2], d2 = dx * dx + dy * dy + dz * dz || 1;
      const x = A[i * 3], y = A[i * 3 + 1], z = A[i * 3 + 2];
      let hx = x - rec.x, hz = z - rec.z; const h = Math.hypot(hx, hz);
      if (h < 0.8) { hx = side.hx; hz = side.hz; } else { hx /= h; hz /= h; }
      let px = hx, py = 0.8, pz = hz; const k = (px * dx + py * dy + pz * dz) / d2;
      px -= dx * k; py -= dy * k; pz -= dz * k; const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
      const rr = R.rad[i] + 0.015;
      pts[i * 3] = x + px * rr; pts[i * 3 + 1] = y + py * rr; pts[i * 3 + 2] = z + pz * rr; ups[i * 3] = px; ups[i * 3 + 1] = py; ups[i * 3 + 2] = pz;
      if (i) cum[i] = cum[i - 1] + Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2], pts[i * 3 + 2] - pts[i * 3 - 1]);
    }
    p = { pts, ups, cum, len: cum[n - 1] }; rec.sqPaths.set(key, p);
    return p;
  }
  // Along a.path at `speed` m/s in a.pdir (+1 out, -1 back): position, the body set by the bark (forward along the path,
  // up out of it: Euler from the basis), the bound. True at the path's end.
  sqFollow(a, dt, speed) {
    const p = a.path, C = p.cum, n = C.length;
    a.pu = Math.max(0, Math.min(p.len, a.pu + a.pdir * speed * dt));
    let i = Math.min(a.pi, n - 2); while (i < n - 2 && C[i + 1] < a.pu) i++; while (i > 0 && C[i] > a.pu) i--; a.pi = i;
    const L = C[i + 1] - C[i], t = L > 1e-6 ? (a.pu - C[i]) / L : 0, P = p.pts, U = p.ups, o = i * 3;
    a.x = P[o] + (P[o + 3] - P[o]) * t; a.y = P[o + 1] + (P[o + 4] - P[o + 1]) * t; a.z = P[o + 2] + (P[o + 5] - P[o + 2]) * t;
    if (L > 1e-4) {
      const F = this._sqF.set((P[o + 3] - P[o]) * a.pdir, (P[o + 4] - P[o + 1]) * a.pdir, (P[o + 5] - P[o + 2]) * a.pdir).normalize();
      const N = this._sqN.set(U[o] + (U[o + 3] - U[o]) * t, U[o + 1] + (U[o + 4] - U[o + 1]) * t, U[o + 2] + (U[o + 5] - U[o + 2]) * t);
      N.addScaledVector(F, -N.dot(F)).normalize();
      this._sqM.makeBasis(this._sqX.crossVectors(N, F), N, F); this._sqE.setFromRotationMatrix(this._sqM, 'YXZ');
      a.pitch = this._sqE.x; a.yaw = this._sqE.y; a.roll = this._sqE.z;
      a.splay = Math.abs(F.y) > 0.5 || N.y < 0.5 ? 1 : 0;
    }
    if (speed > 0) { a.amp = 1; a.phase += dt * TAU * (2.5 + 1.2 * speed); a.pose = 0; }
    return a.pdir > 0 ? a.pu >= p.len - 1e-4 : a.pu <= 1e-4;
  }
  // Back down from where it is on a path (the way it came), to the ground.
  sqDownPath(a) {
    if (a.limb >= 0 && a.path !== a.prec.sqPaths.get(-1000 + a.limb)) {   // out on a limb it went to from another: home path
      const p = this.sqPath(a.prec, -1, a.limb); if (p) { a.path = p; a.pu = p.len; a.pi = p.cum.length - 2; }
    }
    a.pdir = -1; a.state = S_IN; a.pose = 0;
  }
  sqOffPath(a) {   // at the foot of the trunk: onto the ground
    a.path = null; a.state = S_PAUSE; a.t = 1 + a.rng() * 2; a.pitch = 0; a.roll = 0; a.yaw = a.face + (a.rng() - 0.5) * 2; a.scared = 0; a.splay = 0;
    a.y = this.heights.atXZ(a.x, a.z);
  }
  sqUpdate(a, dt, px, py, pz) {
    const r = a.rng, H = this.heights;
    a.turnC = null;   // the drawn body's lag: on the ground only (below)
    if (a.guard) { a.yP = a.yaw; a.e2 = 0; this.sqGuard(a, dt); return; }   // v4: off to its dug-up cache, or after the thief
    let sqV = 0;   // the run's speed after the turn (S_RUN)
    if (a.fleeOak) this.fleeing(a);
    const dx = a.x - px, dy = a.y - py, dz = a.z - pz, near2 = dx * dx + dy * dy + dz * dz;
    // (a player squirrel, squirrelControl.js, is one of them: it does not send them up the trees by being near)
    // (a player squirrel only when it runs at one: within 4 m at over 2.5 m/s, on the ground: a chase)
    const pSq = this.observer === SPECIES[SQ].code, chase = pSq && near2 < 4 * 4 && (this.flight.speed || 0) > 2.5 && Math.abs(dy) < 1.5;
    if ((a.state === S_PAUSE || a.state === S_WORK || a.state === S_EAT || (a.state === S_RUN && a.next !== S_CLIMB)) && ((near2 < 15 * 15 && (!pSq || chase)) || (!pSq && this.alarmed(a)))) {   // (alarmed: a watcher's call, or a hawk's dive it saw coming: startle)
      if (a.task !== T_STORE) this.dropTask(a);   // an acorn it holds goes up the tree with it
      if (a.state === S_EAT) a.carry = 0;          // (dropped while eating)
      a.tree = (ID[a.sp] === DS ? this.nearestConifer(a.x, a.z, 30) : this.nearestOak(a.x, a.z, 30)) || a.anchor; a.scared = 1;
      this.sqToTrunk(a, 4.5);
    }
    a.t -= dt;
    switch (a.state) {
      case S_PAUSE: {
        if (!(a.tq > 0)) a.amp = damp(a.amp, 0, 10, dt);   // (stepping round a turn: turnStep's, below)
        a.pose = damp(a.pose, 0.15, 4, dt); a.pitch = damp(a.pitch, 0, 6, dt);
        if (r() < dt * 1.2) a.flickV = 1;   // tail flicks and a dip of the head
        a.y = H.atXZ(a.x, a.z);
        if (a.t <= 0 && this.gameOn(a) && this.sqCollect(a)) break;
        if (a.t <= 0) {
          const fall = this.season === 'fall', q = r(), o = a.tree;
          if (q < (fall ? 0.7 : 0.45)) {   // forage: a hop to another spot under this oak
            const ang = r() * TAU, d = Math.sqrt(r()) * (2 + 3.5 * o.scale);
            const x = o.x + Math.cos(ang) * d, z = o.z + Math.sin(ang) * d, dd = Math.hypot(x - a.x, z - a.z);
            this.sqRunTo(a, x, z, dd > 2 ? 3 : 1.5, S_PAUSE);
          } else if (q < (fall ? 0.86 : 0.65)) {   // over to another oak in the home range
            const o2 = (ID[a.sp] === DS ? this.ringConifer(a.anchor.x, a.anchor.z, 0, 40, r, o) : this.randomOak(a.anchor.x, a.anchor.z, 40, r, o)) || a.anchor;
            a.tree = o2; const ang = r() * TAU, d = (1 + r() * 2.5) * o2.scale;
            this.sqRunTo(a, o2.x + Math.cos(ang) * d, o2.z + Math.sin(ang) * d, 3, S_PAUSE);
          } else this.sqToTrunk(a, 2.5);   // up the tree
        }
        break;
      }
      case S_RUN: {   // turned at the small bodies' rates (PART_TURN.rodent), on the spot first when well off its way
        const ex = a.tx - a.x, ez = a.tz - a.z, d = Math.hypot(ex, ez), RT = PART_TURN.rodent, fast = a.scared || a.speed > 2.5;
        sqV = d > 1e-4 ? a.speed * this.drSteer(a, Math.atan2(ex, ez), 12, dt, fast, fast ? RT.fast : RT.w) : a.speed;
        const step = sqV * dt;
        a.pose = damp(a.pose, 0, 10, dt);
        if (d <= Math.max(step, a.speed * dt * 0.05)) {
          a.x = a.tx; a.z = a.tz;
          if (a.via) { a.via = false; a.tx = a.vx; a.tz = a.vz; a.y = H.atXZ(a.x, a.z); break; }   // round the trunk's foot, then on
          if (a.next === S_CLIMB) { a.state = S_CLIMB; a.h = 0; if (a.path) { a.pu = 0; a.pi = 0; a.pdir = 1; } }
          else if (a.task) {   // at the acorn, the burying spot or the cache: to work
            a.state = S_WORK; a.work = a.task;
            a.t = a.task === T_GET ? 0.5 + r() * 0.4 : a.task === T_STORE ? 2.2 + r() * 1.2 : 1.6 + r();
          } else { a.state = S_PAUSE; a.t = (this.season === 'fall' ? 2 : 1) + r() * 4; }
        } else { a.x += ex / d * step; a.z += ez / d * step; }
        break;
      }
      case S_CLIMB: case S_DOWN: {
        if (a.path) {   // up the trunk and out along the limb, then sits (a scared one freezes)
          if (this.sqFollow(a, dt, a.scared ? 2.4 : 1.4)) { a.state = S_SIT; a.t = a.scared ? 15 + r() * 25 : 5 + r() * 20; }
          break;
        }
        const up = a.state === S_CLIMB, fh = forkHeight(a.tree), v = a.scared ? 2.2 : 1.3;
        a.h += (up ? v : -1.1) * dt;
        a.amp = 1; a.phase += dt * TAU * 3.5; a.pose = 0;
        a.pitch = up ? -Math.PI / 2 : Math.PI / 2; a.yaw = up ? a.face + Math.PI : a.face;
        const t = trunkAt(a.tree, Math.max(0, Math.min(a.h, fh)), this._t), rr = t.r + 0.06;
        a.x = t.x + Math.sin(a.face) * rr; a.y = t.y; a.z = t.z + Math.cos(a.face) * rr;
        if (up && a.task === T_RAID && a.h >= a.raidH) { a.state = S_RAIDP; a.t = 1.8 + r() * 0.8; a.wait = 7; }   // v4: at the granary's holes
        else if (up && a.h >= fh) { this.sqBranch(a); a.sx = a.x; a.sy = a.y; a.sz = a.z; a.u = 0; a.state = S_OUT; }
        else if (!up && a.h <= 0) { a.state = S_PAUSE; a.t = 1 + r() * 2; a.pitch = 0; a.yaw = a.face; a.wy = a.face + (r() - 0.5) * 2; a.scared = 0; }   // down, then stepped round to a new heading (below)
        break;
      }
      case S_OUT: case S_IN: {
        if (a.path) {   // out to another limb (S_OUT), or back along the way it came and down (S_IN)
          if (this.sqFollow(a, dt, a.state === S_IN ? (a.scared ? 2.2 : 1.4) : 1.6)) {
            if (a.state === S_OUT) { a.state = S_SIT; a.t = 4 + r() * 16; } else this.sqOffPath(a);
          }
          break;
        }
        a.u = Math.min(1, a.u + dt / 1.1);
        const k = a.u; a.amp = 1; a.phase += dt * TAU * 4;
        a.x = a.sx + (a.tx - a.sx) * k; a.y = a.sy + (a.ty - a.sy) * k; a.z = a.sz + (a.tz - a.sz) * k;
        a.yaw = Math.atan2(a.tx - a.sx, a.tz - a.sz); a.pitch = -0.15;
        if (a.u >= 1) {
          if (a.state === S_OUT) { a.state = S_SIT; a.t = a.scared ? 15 + r() * 25 : 5 + r() * 20; }
          else { a.state = S_DOWN; a.h = forkHeight(a.tree); }
        }
        break;
      }
      case S_WORK: {   // nose down and paws going: working an acorn free, digging a hole and tamping it, digging one up
        const pick = a.work === T_GET;
        a.amp = damp(a.amp, pick ? 0 : 0.35, 10, dt); a.pose = damp(a.pose, 0, 6, dt); a.pitch = damp(a.pitch, 0.15, 6, dt);
        if (!pick) a.phase += dt * TAU * 4.5;
        a.flick = pick ? damp(a.flick, EAT_PECK, 10, dt) : 1.4 + 0.5 * Math.sin(this.time * 15 + a.phase * 0.1);   // the nose at the acorn on the ground, or in the hole
        a.y = H.atXZ(a.x, a.z);
        if (a.t <= 0) this.sqWorkDone(a);
        break;
      }
      case S_RAIDP: {  // v4: on a granary's trunk, working an acorn out of a hole
        a.amp = damp(a.amp, 0, 10, dt); a.pose = 0; a.pitch = -Math.PI / 2; a.yaw = a.face + Math.PI;
        a.flick = 0.4 + 0.4 * Math.sin(this.time * 14);
        this.raidStep(a, dt, () => { a.state = S_DOWN; });
        break;
      }
      case S_EAT: {    // sitting up with it, nibbling
        a.amp = damp(a.amp, 0, 10, dt); a.pose = damp(a.pose, 1, 4, dt); a.pitch = damp(a.pitch, 0, 4, dt);
        a.flick = 0.25 + 0.25 * Math.sin(this.time * 11);
        a.y = H.atXZ(a.x, a.z);
        if (a.t <= 0) { a.carry = 0; a.state = S_PAUSE; a.t = 1 + r() * 2; }
        break;
      }
      case S_SIT: {
        if (a.path) {   // on a limb: sitting up and looking about, or (scared) frozen flat along it
          a.amp = damp(a.amp, 0, 8, dt); a.pose = damp(a.pose, a.scared ? 0 : 0.6, 3, dt);
          if (!a.scared && r() < dt * 0.5) a.flickV = 1;
          if (near2 < 20 * 20) a.t = Math.max(a.t, 4);
          if (a.t > 0) break;
          const L = a.prec.sqLimbs;
          if (!a.scared && L.length > 1 && r() < 0.45) {   // foraging: along the wood to another limb
            let k = Math.floor(r() * (L.length - 1)); if (k >= a.limb) k++;
            const p = this.sqPath(a.prec, a.limb, k);
            if (p) { a.path = p; a.limb = k; a.pdir = 1; a.pu = 0; a.pi = 0; a.state = S_OUT; break; }
          }
          this.sqDownPath(a);
          break;
        }
        a.amp = damp(a.amp, 0, 8, dt); a.pose = damp(a.pose, 1, 3, dt); a.pitch = damp(a.pitch, -0.55, 3, dt);
        if (r() < dt * 0.5) a.flickV = 1;
        if (r() < dt * 0.15) a.yaw += (r() - 0.5) * 1.5;   // looks around
        if (near2 < 20 * 20) a.t = Math.max(a.t, 4);      // stays put while the raven is close
        if (a.t <= 0) {   // back along the limb to the trunk, then down
          const t = trunkAt(a.tree, forkHeight(a.tree), this._t), rr = t.r + 0.06;
          a.sx = a.x; a.sy = a.y; a.sz = a.z; a.tx = t.x + Math.sin(a.face) * rr; a.ty = t.y; a.tz = t.z + Math.cos(a.face) * rr;
          a.u = 0; a.state = S_IN; a.pose = 0;
        }
        break;
      }
    }
    // on the ground (pausing, running, working, eating): the stepping turn as the rabbit's (PART_TURN.rodent), the run's
    // bound by its speed after the turn; on the trunk and the limbs nothing changes
    const gnd = a.state === S_PAUSE || a.state === S_RUN || a.state === S_WORK || a.state === S_EAT;
    if (!gnd) { a.yP = a.yaw; a.tq = 0; a.wr = 0; a.e2 = 0; return; }
    const RT = PART_TURN.rodent, lever = 0.24 * a.size, run = a.state === S_RUN;
    if (a.state === S_PAUSE) this.turnTo(a, dt, RT); else a.wy = NaN;
    const tA = this.turnStep(a, dt, RT, sqV < 0.05 && a.pose < 0.5 && (a.state === S_PAUSE || run), lever, 0.48);
    if (run && !tA) { a.amp = damp(a.amp, sqV > 0.05 ? 1 : 0, 12, dt); a.phase += dt * TAU * sqV / 0.42; }
    a.e2 = a.amp > 0.05 ? Math.atan2(a.wr * lever, Math.max(sqV, RT.vMin)) : damp(a.e2 || 0, 0, 8, dt);   // the fore legs' step turned (aAnim2.z)
    a.spd = sqV;
    if (run || tA) a.y = H.atXZ(a.x, a.z) + Math.abs(Math.sin(a.phase)) * 0.05 * a.amp;
  }

  // Acorn game: the squirrel's part at a pause. Carrying: off to bury it, 4-30 m from where it was found. Otherwise
  // now and then back to a buried one (any squirrel's: they pilfer each other), or out to the nearest free acorn
  // on the ground within 40 m. True when it chose.
  sqCollect(a) {
    const r = a.rng, G = this.game;
    if (a.carry && a.task !== T_DIG) {
      let x = a.x, z = a.z;
      for (let k = 0; k < 5; k++) {
        const ang = r() * TAU, d = 4 + r() * 26;
        x = a.bx + Math.cos(ang) * d; z = a.bz + Math.sin(ang) * d;
        if (this.landOK(x, z)) break;
      }
      a.task = T_STORE; this.sqRunTo(a, x, z, 2.8, S_PAUSE); return true;
    }
    const se = this.season;
    if (this.time > a.offT && r() < (RAID_ODDS.sq[se] || 0)) {   // v4: up a granary's trunk for one of the woodpeckers' acorns
      const o = this.granaryNear(a.x, a.z, 25);
      if (o) {
        a.task = T_RAID; a.tree = o; a.raidOak = o; a.raidH = Math.min(forkHeight(o) * 0.9, 1.1 + r() * 1.4);
        this.sqToTrunk(a, 3); return true;
      }
    }
    if (r() < (se === 'winter' ? 0.25 : se === 'fall' ? 0.06 : 0.12)) {
      const k = G.cacheNear(a.x, a.z, 30, 'scatter');
      if (k) { a.cid = k.id; a.task = T_DIG; this.sqRunTo(a, k.x, k.z, 2.5, S_PAUSE); return true; }
    }
    if (r() >= (FORAGE[SQ][se] || 0.1)) return false;
    const ac = this.findAcorn(a.x, a.z, 40, r, true, false, true); if (!ac) return false;
    this.claim(a, ac);
    const ex = a.x - ac.x, ez = a.z - ac.z, e = Math.hypot(ex, ez) || 1;   // stop with the nose at it
    this.sqRunTo(a, ac.x + ex / e * 0.3, ac.z + ez / e * 0.3, 3, S_PAUSE);
    return true;
  }
  sqWorkDone(a) {
    const r = a.rng, G = this.game, task = a.work; a.work = 0;
    a.state = S_PAUSE; a.t = 0.3 + r() * 0.5;
    if (!this.gameOn(a)) return;
    if (task === T_GET) {
      if (this.takeAcorn(a)) { a.bx = a.x; a.bz = a.z; } else a.task = 0;
    } else if (task === T_STORE) {
      if (a.carry && G.bury(a.id, a.x, a.y, a.z, 'scatter')) a.carry = 0;
      a.task = 0; a.t = 1 + r() * 2;
    } else if (task === T_DIG) {
      a.task = 0;
      // dug up and eaten on the spot; someone else's, half the time carried off and buried again elsewhere (v4)
      const k = G.world.caches.find(c => c.id === a.cid), keep = !!k && k.by !== a.id && r() < 0.5;
      if (keep) G.collector(a.id, SPECIES[SQ].code).carrying = a.carry;
      if (G.dig(a.id, a.cid, keep)) {
        a.carry = 1;
        if (keep) { a.bx = a.x; a.bz = a.z; a.t = 0.3; } else { a.state = S_EAT; a.t = 4 + r() * 3; }
      }
    }
  }

  // ---- woodpecker ---------------------------------------------------------------------------------
  wpStart(a, m) {
    const r = a.rng, o = m === 0 || r() < 0.5 ? a.anchor : (this.randomOak(a.anchor.x, a.anchor.z, 45, r) || a.anchor);
    if (r() < 0.25) this.wpPlaceTop(a, o); else this.wpPlaceCling(a, o, r() * TAU);
    a.x = a.tx; a.y = a.ty; a.z = a.tz; a.state = a.next; a.t = r() * 8; a.pose = 1;
    a.yaw = a.state === W_CLING ? a.face + Math.PI : r() * TAU; a.pitch = a.state === W_CLING ? CLING_PITCH : -0.35;
  }
  wpPlaceCling(a, o, face) {
    const r = a.rng, top = Math.min(forkHeight(o) * 0.95, 6), h = 1.2 + r() * Math.max(0.3, top - 1.2);
    const t = trunkAt(o, h, this._t), rr = t.r + 0.02;
    a.tree = o; a.h = h; a.face = face;
    a.tx = t.x + Math.sin(face) * rr; a.ty = t.y; a.tz = t.z + Math.cos(face) * rr; a.next = W_CLING;
  }
  wpPlaceTop(a, o) {
    const r = a.rng, ang = r() * TAU, d = r() * 1.2 * o.scale;
    a.tree = o; a.tx = o.x + Math.cos(ang) * d; a.tz = o.z + Math.sin(ang) * d; a.ty = o.y + treeHeight(o) * 0.96; a.next = W_TOP;
  }
  wpFly(a, o, toTop) {
    a.sx = a.x; a.sy = a.y; a.sz = a.z;
    if (toTop) this.wpPlaceTop(a, o);
    else this.wpPlaceCling(a, o, Math.atan2(a.x - o.x, a.z - o.z) + (a.rng() - 0.5));
    this.wpLaunch(a);
  }
  // Fly to a point (an acorn: in the lower branches, or on the ground) and land in state `next`.
  wpFlyTo(a, x, y, z, next) {
    a.sx = a.x; a.sy = a.y; a.sz = a.z; a.tx = x; a.ty = y; a.tz = z; a.next = next;
    this.wpLaunch(a);
  }
  wpLaunch(a) {
    const d = Math.hypot(a.tx - a.sx, a.ty - a.sy, a.tz - a.sz), long = d > 40;
    // long flights between granaries go up over the crowns, in deeper undulations
    a.dur = Math.max(0.5, d / (long ? 9.5 : 8)); a.arc = long ? Math.min(14, 5 + d * 0.06) : Math.min(4, d * 0.12) + 0.3;
    a.peak = long ? 0.7 : 0.25; a.u = 0; a.state = W_FLY; a.speed = d;
  }
  wpUpdate(a, dt, px, py, pz) {
    const r = a.rng; a.t -= dt;
    if (a.state === W_MOB) { this.wpMob(a, dt); return; }
    if (a.state === W_FLY) {
      a.u = Math.min(1, a.u + dt / a.dur);
      const u = a.u, d = a.speed;
      const ox = a.x, oy = a.y, oz = a.z;
      a.x = a.sx + (a.tx - a.sx) * u; a.z = a.sz + (a.tz - a.sz) * u;
      a.y = a.sy + (a.ty - a.sy) * u + a.arc * Math.sin(Math.PI * u) + a.peak * Math.sin(u * d / (a.peak > 0.5 ? 6 : 2.5) * TAU) * Math.sin(Math.PI * u);
      a.air = 1;
      // bounding flight: bursts of quick beats with the wings shut between them; flap through take-off and landing
      const burst = u < 0.15 || u > 0.8 || Math.sin(this.time * TAU * 2.2 + a.phase * 0.1) > -0.2;
      a.amp = damp(a.amp, burst ? 1 : 0, 20, dt); a.pose = damp(a.pose, burst ? 0 : 0.8, 20, dt);
      a.phase += dt * TAU * 13;
      const vx = a.x - ox, vy = a.y - oy, vz = a.z - oz, vh = Math.hypot(vx, vz);
      if (vh > 1e-5) a.yaw = Math.atan2(vx, vz);
      a.pitch = u > 0.85 && a.next === W_CLING ? damp(a.pitch, CLING_PITCH, 10, dt) : -Math.atan2(vy, vh + 1e-5) * 0.7;
      a.flick = 0;
      if (u >= 1) {
        a.state = a.next; a.amp = 0; a.air = 0;
        a.t = a.state === W_CLING ? (a.tree === a.anchor && this.season === 'fall' ? 6 : 3) + r() * 9 : 4 + r() * 10;
        if (a.state === W_CLING) a.yaw = a.face + Math.PI;
        if (a.state === W_PICK) a.t = 0.7 + r() * 0.6;                                   // a few pecks to work it free
        else if (a.task === T_STORE && a.carry && a.tree === a.anchor) a.t = 1.6 + r() * 1.4;   // hammer it into the granary
      }
      return;
    }
    a.amp = damp(a.amp, 0, 10, dt); a.pose = damp(a.pose, 1, 8, dt); a.air = 0;
    // in a game they let the player watch from closer; a player woodpecker (woodpeckerControl.js) is one of them: it
    // flushes none of them, at its granary or anywhere
    const game = this.gameOn(a), fr = this.observer === SPECIES[WP].code ? 0 : game ? 5 : 8;
    const dx = a.x - px, dy = a.y - py, dz = a.z - pz, flush = fr > 0 && this.danger(a.sp, a, Math.sqrt(dx * dx + dy * dy + dz * dz), fr);
    if (a.state === W_CLING) {
      a.pitch = damp(a.pitch, CLING_PITCH, 8, dt); a.yaw = a.face + Math.PI;
      // pecking: drilling and wedging acorns at the granary in fall, probing bark otherwise
      const granaryFall = a.tree === a.anchor && this.season === 'fall';
      if (a.task === T_STORE && a.carry && a.tree === a.anchor) a.flickV = Math.max(a.flickV, 1);   // hammering it home
      else if (r() < dt * (granaryFall ? 1.2 : 0.5)) a.flickV = 1.6;
      a.flick = a.flickV > 0 ? Math.max(0, Math.sin(this.time * 38)) * Math.min(1, a.flickV) : 0;
      a.flickV -= dt;
      if (r() < dt * 0.15 && a.h < forkHeight(a.tree) * 0.85) {   // hitch up the trunk
        a.h += 0.25; const t = trunkAt(a.tree, a.h, this._t), rr = t.r + 0.02;
        a.x = t.x + Math.sin(a.face) * rr; a.y = t.y; a.z = t.z + Math.cos(a.face) * rr;
      }
    } else if (a.state === W_PICK) {   // at an acorn: bent to it, pecking
      a.pitch = damp(a.pitch, 0.45, 8, dt);
      if (r() < dt * 3) a.flickV = 0.8;
      a.flick = a.flickV > 0 ? Math.max(0, Math.sin(this.time * 20)) * Math.min(1, a.flickV) : damp(a.flick, 0, 6, dt);
      a.flickV -= dt;
    } else {   // W_TOP: a sentinel on the crown
      a.pitch = damp(a.pitch, -0.35, 6, dt); a.flick = damp(a.flick, 0, 6, dt);
      if (r() < dt * 0.4) a.yaw += (r() - 0.5) * 2;
    }
    if (flush && a.task === T_GET) this.dropTask(a);
    // v4: in a game the family goes out gathering together in cycles (famAway) and keeps near home in between
    const inGame = !!this.game?.active, away = inGame && (a.t <= 0 || flush) && !!a.anchor && this.famAway(a.anchor.id);
    if ((a.t <= 0 || flush) && game && this.wpCollect(a, flush, away)) return;
    if (a.t <= 0 || flush) {
      if (away && !flush) { this.wpFly(a, this.nearAnchor(a, 25) ? this.awayOak(a) : (this.randomOak(a.x, a.z, 30, r, a.tree) || a.tree), false); return; }
      const q = r(), fall = this.season === 'fall';
      const far = !flush && !inGame && r() < (fall ? 0.18 : 0.12) ? (this.ringOak(a.x, a.z, 50, 150, r, true, a.tree) || this.ringOak(a.x, a.z, 50, 120, r, false, a.tree)) : null;
      if (far) this.wpFly(a, far, r() < 0.3);   // a long flight to a granary (or any oak) 50-150 m off
      else if (a.tree !== a.anchor && q < (fall ? 0.55 : 0.3)) this.wpFly(a, a.anchor, false);
      else if (q < 0.8 || flush) this.wpFly(a, this.randomOak(a.anchor.x, a.anchor.z, 45, r, a.tree) || a.anchor, false);
      else this.wpFly(a, r() < 0.5 ? a.tree : (this.randomOak(a.anchor.x, a.anchor.z, 45, r, a.tree) || a.anchor), true);
    }
  }

  // Acorn game: the woodpecker's part at a decision point. True when it chose (and started) what to do next.
  wpCollect(a, flush, away = false) {
    const r = a.rng, G = this.game;
    if (a.state === W_PICK && !flush && a.task === T_GET) {
      // home with it, or (the family out gathering) on to an oak away from the granary to wait with it
      if (this.takeAcorn(a)) { a.task = T_STORE; this.wpFly(a, away ? this.awayOak(a) : a.anchor, false); return true; }
      a.task = 0;   // someone was quicker: back to the usual round
      return false;
    }
    if (a.carry && a.task === T_STORE && a.state === W_CLING && a.tree === a.anchor && !flush) {
      const t = trunkAt(a.anchor, a.h, this._t);
      if (G.depositGranary(a.id, a.anchor.id, a.x + (a.x - t.x) * 0.5, a.y, a.z + (a.z - t.z) * 0.5)) a.carry = 0;
      else a.carry = G.world.collectors[a.id]?.carrying || 0;
      a.task = 0; a.t = 1 + r() * 4; a.flickV = 0;
      return true;
    }
    if (a.carry && away && !flush) {   // out gathering: it holds the acorn until the family goes home
      a.task = T_STORE;
      if (this.nearAnchor(a, 25)) this.wpFly(a, this.awayOak(a), false); else a.t = 2 + r() * 3;
      return true;
    }
    if (away && !flush && !a.carry && this.nearAnchor(a, 25)) { this.wpFly(a, this.awayOak(a), false); return true; }
    if (a.carry) { a.task = T_STORE; this.wpFly(a, a.anchor, false); return true; }   // flushed with it: back to the granary
    if (flush || r() >= (FORAGE[WP][this.season] || 0.1)) return false;
    const branch = r() < 0.7;   // mostly off the tree, as they do; the ground under it when the branches are bare
    const fx = away ? a.x : a.anchor.x, fz = away ? a.z : a.anchor.z, fr = away ? 60 : 150;   // out: near where it is
    const ac = this.findAcorn(fx, fz, fr, r, false, branch) || (branch && this.findAcorn(fx, fz, fr, r, false, false));
    if (!ac) return false;
    this.claim(a, ac);
    const ang = r() * TAU, ground = !ac.branch;
    const x = ac.x + Math.sin(ang) * 0.1, z = ac.z + Math.cos(ang) * 0.1;
    this.wpFlyTo(a, x, ground ? this.heights.atXZ(x, z) : ac.y - 0.05, z, W_PICK);
    return true;
  }

  // ---- raven --------------------------------------------------------------------------------------
  rvStart(a, cx, cz, R, alt, dir, th) {
    a.cx = cx; a.cz = cz; a.R = R; a.alt = alt; a.dir = dir; a.th = th; a.state = R_SOAR; a.t = 15 + a.rng() * 40;
    a.x = cx + R * Math.cos(th); a.z = cz + R * Math.sin(th); a.y = this.heights.atXZ(cx, cz) + alt;
  }
  rvUpdate(a, dt) {
    const r = a.rng, H = this.heights, V = 10, gm = this.meshOn(a.sp); a.t -= dt;
    a.flapT -= dt;
    a.air = a.state === R_PERCH || a.state === R_GROUND || a.state === R_WALK ? 0 : 1;
    if (a.state === R_SOAR) {
      if (a.carr && (a.carr.gone || a.carr.carrionUntil < this.time)) a.carr = null;
      if (!a.carr && this.carrion.length && this.time > (a.fedAt || 0) && r() < dt * 0.5) {   // carrion in sight: the circle moves over it
        const c = this.carrionNear(a.x, a.z, CARRION.scavR, a); if (c) { a.carr = c; a.hx = c.x; a.hz = c.z; a.alt = 18; a.t = 6 + r() * 8; }
      }
      if (a.carr && a.t <= 0 && Math.hypot(a.x - a.carr.x, a.z - a.carr.z) < 80) {   // down to it: a glide to the ground beside it
        const c = a.carr; a.sx = a.x; a.sy = a.y; a.sz = a.z; a.tx = c.x + (r() - 0.5) * 3; a.tz = c.z + (r() - 0.5) * 3; a.ty = H.atXZ(a.tx, a.tz);
        a.task = 0; a.perchTop = false; a.arc = 0; a.fedAt = this.time + CARRION.t; a.carr = null; a.feedOn = c; a.hx = a.cx; a.hz = a.cz;   // feedOn: the carcass it feeds at on the ground (the bill stabs)
        const d = Math.hypot(a.tx - a.sx, a.ty - a.sy, a.tz - a.sz); a.dur = Math.max(1.5, d / V); a.u = 0; a.state = R_GLIDE;
        return;
      }
      // the centre drifts on the breeze and is pulled back toward home
      const hx = a.hx - a.cx, hz = a.hz - a.cz, hd = Math.hypot(hx, hz);
      a.cx += (0.6 + (hd > 120 ? hx / hd * 1.5 : 0)) * dt; a.cz += (0.3 + (hd > 120 ? hz / hd * 1.5 : 0)) * dt;
      a.th += a.dir * V / a.R * dt;
      a.x = a.cx + a.R * Math.cos(a.th); a.z = a.cz + a.R * Math.sin(a.th);
      const gy = H.atXZ(a.cx, a.cz) + a.alt + 5 * Math.sin(a.th * 0.5 + a.phase);
      a.y = damp(a.y, Math.max(gy, H.atXZ(a.x, a.z) + 25), 0.5, dt);
      const vx = -Math.sin(a.th) * a.dir, vz = Math.cos(a.th) * a.dir;
      a.yaw = Math.atan2(vx, vz);
      const lx = Math.cos(a.yaw), lz = -Math.sin(a.yaw), left = (a.cx - a.x) * lx + (a.cz - a.z) * lz;
      a.roll = damp(a.roll, (left > 0 ? -1 : 1) * Math.atan(V * V / (9.8 * a.R)) * 1.4, 2, dt);
      a.pitch = damp(a.pitch, 0, 2, dt);
      if (a.flapT <= 0 && r() < dt * 0.08) a.flapT = 1 + r() * 1.5;   // a few beats now and then
      a.amp = damp(a.amp, a.flapT > 0 ? 1 : 0, 6, dt); a.pose = damp(a.pose, 0, 4, dt);
      if (a.flapT > 0) a.phase += dt * TAU * 2.6; else a.phase = damp(a.phase, Math.round(a.phase / Math.PI) * Math.PI, 3, dt);
      a.flick = damp(a.flick, 0, 3, dt);
      if (a.t <= 0 && this.gameOn(a) && r() < (FORAGE[RV][this.season] || 0.1)) {   // acorn game: down for one on the ground
        const k = r() < 0.2 ? this.game.cacheNear(a.cx, a.cz, 150, null, a.id) : null;   // v4: or someone else's cache to rob
        if (k) {
          a.task = T_DIG; a.cid = k.id; a.tree = null;
          this.rvGlide(a, k.x + 0.3, k.z + 0.3, 0);
          return;
        }
        const ac = this.findAcorn(a.cx, a.cz, 150, r, true, false);
        if (ac) {
          this.claim(a, ac); a.tree = null;
          const ex = a.x - ac.x, ez = a.z - ac.z, e = Math.hypot(ex, ez) || 1;
          this.rvGlide(a, ac.x + ex / e * 0.35, ac.z + ez / e * 0.35, 0);
          return;
        }
      }
      if (a.t <= 0) {
        const o = r() < 0.35 ? this.randomOak(a.cx, a.cz, 140, r, null, 7) : null;
        if (o) {   // glide down to a treetop
          a.tree = o; a.sx = a.x; a.sy = a.y; a.sz = a.z; a.arc = 0; a.perchTop = true;
          a.tx = o.x + (r() - 0.5) * o.scale; a.tz = o.z + (r() - 0.5) * o.scale; a.ty = o.y + treeHeight(o) * 0.97;
          const d = Math.hypot(a.tx - a.sx, a.ty - a.sy, a.tz - a.sz); a.dur = d / V; a.u = 0; a.state = R_GLIDE;
        } else a.t = 20 + r() * 40;
      }
    } else if (a.state === R_GLIDE || a.state === R_CLIMB) {
      a.u = Math.min(1, a.u + dt / a.dur);
      const u = a.u, e = a.state === R_GLIDE ? 1 - (1 - u) * (1 - u) : u * u * (3 - 2 * u);   // glide: steep at first, flat on the approach
      const ox = a.x, oy = a.y, oz = a.z;
      a.x = a.sx + (a.tx - a.sx) * u; a.z = a.sz + (a.tz - a.sz) * u; a.y = a.sy + (a.ty - a.sy) * e + a.arc * Math.sin(Math.PI * u);
      const vx = a.x - ox, vy = a.y - oy, vz = a.z - oz, vh = Math.hypot(vx, vz);
      if (vh > 1e-5) a.yaw += wrapAngle(Math.atan2(vx, vz) - a.yaw) * (1 - Math.exp(-dt * 7));   // turns into the line (no snap off the ground)
      a.pitch = damp(a.pitch, -Math.atan2(vy, vh + 1e-5) * 0.6, 4, dt); a.roll = damp(a.roll, 0, 2, dt);
      const flap = a.state === R_CLIMB || u > 0.85 || a.arc > 0;   // (arc: a short low hop, flapped)
      a.amp = damp(a.amp, flap ? 1 : 0, 6, dt); a.pose = damp(a.pose, 0, 6, dt);
      if (flap) a.phase += dt * TAU * 3;
      if (u >= 1) {
        if (a.state === R_GLIDE && a.task) { a.state = R_GROUND; a.t = a.task === T_GET || a.task === T_DIG ? 1 + r() * 0.6 : 2.4 + r() * 1.2; a.pitch = 0; this.rvLand(a); }
        else if (a.state === R_GLIDE) { a.state = R_PERCH; a.t = 15 + r() * 35; a.pitch = 0; this.rvLand(a); }
        else { a.state = R_SOAR; a.th = Math.atan2(a.z - a.cz, a.x - a.cx); a.t = this.game?.active ? 8 + r() * 20 : 30 + r() * 60; }
      }
    } else if (a.state === R_GROUND) {   // on the ground at an acorn, or pushing one under a shrub (caching)
      // (the ground model leans in a little and pecks with its head; the procedural raven tips its whole body)
      a.amp = damp(a.amp, 0, 6, dt); a.pose = damp(a.pose, 1, 4, dt); a.roll = damp(a.roll, 0, 4, dt); a.pitch = damp(a.pitch, gm ? 0.12 : 0.3, 4, dt);
      a.y = H.atXZ(a.x, a.z); a.look = 0;
      if (r() < dt * 2.5) { a.flickV = 1; a.eatK = EAT_PECK; }   // pecks: working it loose, then poking it in and covering it, the bill at the ground
      if (a.t <= 0) this.rvGroundDone(a);
    } else if (a.state === R_WALK) {
      this.rvWalk(a, dt);
    } else {   // R_PERCH on a treetop, or standing on the ground (a beat before taking off, or a while when summoned)
      a.amp = damp(a.amp, 0, 6, dt); a.pose = damp(a.pose, 1, 3, dt); a.roll = damp(a.roll, 0, 4, dt); a.pitch = damp(a.pitch, -0.1, 3, dt);
      // feeding at carrion (feedOn, within 2.5 m; the catch 2026-10-30): the corvid's bill work, bursts of three quick hard
      // stabs (flickV 0.75: a 0.25 s dip each) with pauses between, the head turned to it
      const feeding = a.feedOn && !a.feedOn.gone && a.perchY === null && Math.hypot(a.feedOn.x - a.x, a.feedOn.z - a.z) < 2.5;
      if (feeding && this.scav?.yields(a, a.feedOn)) { a.feedOn = null; a.t = Math.min(a.t, 0.4); a.fedAt = this.time + 45; }   // a coyote, a bear or a lion at the carcass: the raven gives way (carrion.js), back later
      else if (feeding) {   // a burst: stabT s of stabs at stabHz, the head driven down and up each (flick set outright: the frame's slow decay would hold it down)
        if (a.stabT > 0) { a.stabT -= dt; a.flick = (gm ? EAT_PECK : 1.15) * Math.abs(Math.sin(Math.PI * (RAVEN_STAB.t - a.stabT) * RAVEN_STAB.hz)); }   // the ground model's bill into the carcass
        else if (r() < dt * 0.6) { a.stabT = RAVEN_STAB.t; if (this.scav && !this.scav.aiFeed(a, a.feedOn)) { a.feedOn = null; a.t = Math.min(a.t, 1); } }   // each burst draws from the carcass (carrion.js); nothing left: off
      } else if (r() < dt * 0.3) a.flickV = 1;
      if (a.feedOn && (a.feedOn.gone || a.perchY !== null)) a.feedOn = null;
      if (gm) {   // the ground model: glances about, flicks its wings, turns with a hop, walks or hops about and caches
        const ground = a.perchY === null;
        if (ground) a.y = H.atXZ(a.x, a.z);
        if (r() < dt * 0.6) a.look = r() < 0.3 ? 0 : (r() - 0.5) * 2;
        if (r() < dt * 0.07) a.wfV = 1;
        a.wing = a.t < 0.3 ? 0.75 : 0;   // the wings lift and open just before take-off
        if (a.t > 1.5) {
          if (r() < dt * 0.1) {   // turn round with a hop on the spot
            const yaw = a.yaw + (r() < 0.5 ? -1 : 1) * (0.6 + r() * 1.2);
            this.rvStep(a, a.x + Math.sin(yaw) * 0.08, a.z + Math.cos(yaw) * 0.08, 1, R_PERCH, 0);
          } else if (ground && a.t > 4 && r() < dt * 0.04) {   // cache something beside a shrub, if one is close
            const spot = this.shrubSpot(a.x, a.z, 6), d = spot ? Math.hypot(spot.x - a.x, spot.z - a.z) : 0;
            if (d > 0.3) this.rvStep(a, spot.x, spot.z, d > 2 ? 1 : 0, R_GROUND, 2.4 + r() * 1.2);
          } else if (ground && r() < dt * 0.12) {   // a few steps, or a few hops
            const ang = a.yaw + (r() - 0.5) * 2.4, d = 0.4 + r() * 1.8, x = a.x + Math.sin(ang) * d, z = a.z + Math.cos(ang) * d;
            if (this.landOK(x, z)) this.rvStep(a, x, z, d > 1.2 && r() < 0.6 ? 1 : 0, R_PERCH, 0);
          }
        }
      } else if (r() < dt * 0.1) a.yaw += (r() - 0.5) * 2;
      if (a.t <= 0) {   // back up to a new circle near home
        if (gm) { a.pose = Math.min(a.pose, 0.55); a.wing = 0; a.look = 0; }   // the flying model starts half unfolded
        a.perchY = null;
        a.cx = a.hx + (r() - 0.5) * 120; a.cz = a.hz + (r() - 0.5) * 120; a.R = 35 + r() * 40;
        a.th = Math.atan2(a.z - a.cz, a.x - a.cx); a.alt = 50 + r() * 100;
        a.sx = a.x; a.sy = a.y; a.sz = a.z;
        a.tx = a.cx + a.R * Math.cos(a.th); a.tz = a.cz + a.R * Math.sin(a.th); a.ty = H.atXZ(a.cx, a.cz) + a.alt;
        a.dur = Math.max(4, Math.hypot(a.tx - a.sx, a.ty - a.sy, a.tz - a.sz) / 7); a.u = 0; a.state = R_CLIMB; a.arc = 0;
      }
    }
  }

  // A glide (from a soar, arc 0) or a low flapped hop (arc > 0) to a point on the ground, as R_GLIDE.
  rvGlide(a, x, z, arc) {
    a.sx = a.x; a.sy = a.y; a.sz = a.z; a.tx = x; a.tz = z; a.ty = this.heights.atXZ(x, z); a.arc = arc; a.perchTop = false;
    const d = Math.hypot(a.tx - a.sx, a.ty - a.sy, a.tz - a.sz); a.dur = Math.max(1.2, d / (arc ? 7 : 10)); a.u = 0; a.state = R_GLIDE;
  }
  rvGroundDone(a) {
    const r = a.rng, G = this.game, task = a.task;
    a.task = 0;
    if (this.gameOn(a) && ((task === T_GET && this.takeAcorn(a)) || (task === T_DIG && this.rvDig(a)))) {   // got it: hop to a shrub to hide it
      const near = this.meshOn(a.sp) ? this.shrubSpot(a.x, a.z, 6) : null;
      const spot = near || this.cacheSpot(a.x, a.z, r), d = Math.hypot(spot.x - a.x, spot.z - a.z);
      a.task = T_STORE;
      // a shrub close by: on foot (the ground model: walks, or hops past 2 m); farther, a low flapped hop
      if (near || (this.meshOn(a.sp) && d < 6)) this.rvStep(a, spot.x, spot.z, d > 2 ? 1 : 0, R_GROUND, 2.4 + r() * 1.2);
      else this.rvGlide(a, spot.x, spot.z, Math.min(4, 1 + d * 0.1));
      return;
    }
    if (task === T_STORE && a.carry && this.gameOn(a) && G.bury(a.id, a.x, a.y, a.z, 'cache')) a.carry = 0;
    a.state = R_PERCH; a.t = 0.6 + r() * 1.2;   // a beat, then back up to the circle
    if (!task && a.tRest > 0) { a.t = a.tRest; a.tRest = 0; }   // cached on its own while standing about: stands on
  }
  // v4: dig up the cache it came down for (someone else's), to cache again; false when it is gone.
  rvDig(a) {
    const G = this.game; G.collector(a.id, SPECIES[RV].code).carrying = a.carry;
    if (!G.dig(a.id, a.cid, true)) return false;
    a.carry = 1; return true;
  }
  // Touchdown at the end of a glide (on the ground, or a treetop: perchY holds its height). The ground model takes over
  // here: its folded wings settle (a flick dying away) and the landing shuffle is short.
  rvLand(a) {
    a.perchY = a.perchTop ? a.y : null; a.perchTop = false;
    a.e0 = 0.9; a.wfV = 0; a.wing = 0; a.look = 0; a.e1 = 0; a.hopping = 0; a.e2 = 0;
    a.amp = Math.min(a.amp, 0.3);
  }
  // Walk (hop 0: legs alternate, ~0.55 m/s) or hop (hop 1: legs together, 0.42 m hops) to (x, z) on the ground or along
  // the perch, then go on as `after` (R_PERCH, or R_GROUND for afterT s: caching).
  rvStep(a, x, z, hop, after, afterT) {
    if (after === R_GROUND && !a.task) a.tRest = a.t;   // the standing time left, after caching
    a.tx = x; a.tz = z; a.hopping = hop; a.after = after; a.afterT = afterT; a.state = R_WALK; a.hopU = 1.3;
  }
  rvWalk(a, dt) {
    const H = this.heights, dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
    const base = () => a.perchY ?? H.atXZ(a.x, a.z);
    a.pose = damp(a.pose, 1, 6, dt); a.roll = damp(a.roll, 0, 6, dt); a.pitch = damp(a.pitch, 0.04, 6, dt); a.look = damp(a.look, 0, 4, dt);
    if (d > 0.02) a.yaw += wrapAngle(Math.atan2(dx, dz) - a.yaw) * (1 - Math.exp(-dt * (a.hopping ? 14 : 8)));
    let done = false;
    if (!a.hopping) {
      const step = Math.min(d, 0.55 * dt);
      if (d > 1e-4) { a.x += dx / d * step; a.z += dz / d * step; }
      a.amp = damp(a.amp, d > 0.02 ? 1 : 0, 10, dt); a.phase += dt * TAU * 2.4;
      a.y = base();
      done = d <= 0.02;
    } else {
      if (a.hopU >= 1.3) {   // the next hop
        if (d <= 0.02) done = true;
        else { const L = Math.min(d, 0.42); a.hopX = a.x; a.hopZ = a.z; a.hopDX = dx / d * L; a.hopDZ = dz / d * L; a.hopU = 0; a.hop0 = Math.round(a.phase / TAU) * TAU; }
      }
      if (!done) {
        a.hopU += dt / 0.28;
        const h = Math.min(1, a.hopU), e = h * h * (3 - 2 * h);
        a.x = a.hopX + a.hopDX * e; a.z = a.hopZ + a.hopDZ * e;
        a.y = base() + 0.07 * Math.sin(Math.PI * h) * Math.min(1, Math.hypot(a.hopDX, a.hopDZ) / 0.15 + 0.4);
        a.phase = a.hop0 + h * TAU; a.amp = damp(a.amp, h < 1 ? 1 : 0, 12, dt);
      }
    }
    if (done) {
      a.state = a.after; a.hopping = 0; a.y = base();
      if (a.after === R_GROUND) a.t = a.afterT;
    }
  }
  // debugging: a raven on the ground (a, else the nearest to the eye) walks or hops to a shrub within 6 m and caches
  // there. Returns the distance, or null.
  ravenCache(a = null) {
    const C = this.camPos; a ||= this.nearestOf('corvus_corax', C.x, C.y, C.z, 200);
    if (!a || !(a.state === R_PERCH || a.state === R_GROUND) || a.perchY !== null) return null;
    const spot = this.shrubSpot(a.x, a.z, 6), d = spot ? Math.hypot(spot.x - a.x, spot.z - a.z) : 0;
    if (!spot) return null;
    a.t = Math.max(a.t, 8);
    this.rvStep(a, spot.x, spot.z, d > 2 ? 1 : 0, R_GROUND, 2.4 + a.rng() * 1.2);
    return +d.toFixed(2);
  }
  // Beside the nearest shrub of the near set within r m (the side facing x, z), or null.
  shrubSpot(x, z, r) {
    let pick = null, bd = r * r;
    for (const p of this.veg.nearPlants || []) {
      const dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz; if (d2 > bd || !PLANTS[p.species]?.shrub) continue;
      bd = d2; pick = p;
    }
    if (!pick) return null;
    const ang = Math.atan2(x - pick.x, z - pick.z), d = 0.4 + 0.25 * (pick.scale || 1);
    return { x: pick.x + Math.sin(ang) * d, z: pick.z + Math.cos(ang) * d };
  }
  // A caching place: beside a shrub of the near set within 40 m (reservoir pick), else open ground 8-25 m off.
  cacheSpot(x, z, rng) {
    let pick = null, seen = 0;
    for (const p of this.veg.nearPlants || []) {
      const dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz > 1600 || !PLANTS[p.species]?.shrub) continue;
      seen++; if (rng() * seen < 1) pick = p;
    }
    if (pick) {
      const ang = Math.atan2(x - pick.x, z - pick.z), d = 0.4 + 0.25 * (pick.scale || 1);
      return { x: pick.x + Math.sin(ang) * d, z: pick.z + Math.cos(ang) * d };
    }
    for (let k = 0; k < 5; k++) {
      const ang = rng() * TAU, d = 8 + rng() * 17, px = x + Math.cos(ang) * d, pz = z + Math.sin(ang) * d;
      if (this.landOK(px, pz)) return { x: px, z: pz };
    }
    return { x, z };
  }

  // ---- acorn game v4: granary defence, cache guarding, raids (see the header) ----------------------------
  // Is the family of this granary out gathering? AWAY.out of every AWAY.cycle s of the world clock, phased per granary.
  famAway(id) {
    const G = this.game; if (!G?.active || !id) return false;
    return (G.world.clock + (seedOf(id, 0xa3a7) % 1000) / 1000 * AWAY.cycle) % AWAY.cycle < AWAY.out;
  }
  // How many of the family of granary oakId are within r m of (x, y, z).
  familyWithin(oakId, x, y, z, r) {
    const f = this.fams.get(oakId); if (!f) return 0;
    let n = 0;
    for (const a of f) { if (this.byId.get(a.id) !== a) continue; const dx = a.x - x, dy = a.y - y, dz = a.z - z; if (dx * dx + dy * dy + dz * dz < r * r) n++; }
    return n;
  }
  nearAnchor(a, r) { return Math.hypot(a.x - a.anchor.x, a.z - a.anchor.z) < r; }
  // An oak away from the granary for a family out gathering.
  awayOak(a) { return this.ringOak(a.anchor.x, a.anchor.z, 30, 120, a.rng) || this.randomOak(a.anchor.x, a.anchor.z, 120, a.rng, a.anchor) || a.anchor; }
  // The nearest granary holding acorns within r m of (x, z) (the world's granaries), or null.
  granaryNear(x, z, r) {
    const G = this.game, g = G?.world?.granaries; if (!g) return null;
    let best = null, bd = r * r;
    for (const id in g) {
      if (!(g[id] > 0)) continue;
      const o = G.oakById(id); if (!o) continue;
      const dx = o.x - x, dz = o.z - z, d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = o; }
    }
    return best;
  }
  // A raider at granary oakId (called every frame while it is at it): the family may chase it; hit() when one strikes.
  raider(id, oakId, x, y, z, hit) {
    let t = this.threats.get(id);
    if (!t || t.oak !== oakId || (t.done && this.time - t.doneAt > 3)) {
      t = { id, oak: oakId, x, y, z, hit, seen: this.time, rallied: false, again: 0, chasers: 0, done: false, doneAt: 0 };
      this.threats.set(id, t);
    }
    t.x = x; t.y = y; t.z = z; t.hit = hit; t.seen = this.time;
    return t;
  }
  // Each frame in a game: families with members within DEFEND_R m of their granary answer a raider there with the rally
  // call and one or two birds flying at it (the nearest; two when three or more are home). Again after 6 s if it stays.
  defend() {
    if (!this.threats.size) return;
    for (const [id, t] of this.threats) {
      if (this.time - t.seen > 0.5) { this.threats.delete(id); continue; }   // gone, or not at it any more
      if (t.done || t.chasers > 0 || (t.rallied && this.time < t.again)) continue;
      const f = this.fams.get(t.oak), o = f?.[0]?.anchor; if (!o) continue;
      let n = 0, best = null, bd = Infinity, second = null, sd = Infinity;
      for (const a of f) {
        if (this.byId.get(a.id) !== a || a.state === W_MOB) continue;
        const gx = a.x - o.x, gz = a.z - o.z; if (gx * gx + gz * gz > DEFEND_R * DEFEND_R) continue;
        n++;
        const d = (a.x - t.x) ** 2 + (a.y - t.y) ** 2 + (a.z - t.z) ** 2;
        if (d < bd) { second = best; sd = bd; best = a; bd = d; } else if (d < sd) { second = a; sd = d; }
      }
      if (!n) continue;
      t.rallied = true; t.again = this.time + 6;
      this.emit('rally', { animal: best, x: best.x, y: best.y, z: best.z, oak: t.oak });
      for (const a of n > 2 && second ? [best, second] : [best]) this.wpMobStart(a, t);
    }
  }
  wpMobStart(a, t) {
    if (a.task === T_GET) this.dropTask(a);
    a.mob = t; t.chasers++; a.state = W_MOB; a.mobT = 7; a.dive = 0; a.air = 1; a.passes = 0;
  }
  // Mobbing: up over the raider, then a dive straight through where it is and on past; again until one strikes (within
  // 0.8 m: the raider's hit(); the first swoop is a warning that only brushes past) or 7 s pass, then home.
  wpMob(a, dt) {
    const t = a.mob; a.mobT -= dt;
    if (!t || a.mobT <= 0 || this.time - t.seen > 0.5 || (t.done && !a.dive)) {
      if (t) t.chasers = Math.max(0, t.chasers - 1);
      a.mob = null; a.dive = 0; this.wpFly(a, a.anchor, false); return;
    }
    const ox = a.x, oy = a.y, oz = a.z;
    if (!a.dive) {
      const dx = t.x - a.x, dy = t.y + 2.2 - a.y, dz = t.z - a.z, d = Math.hypot(dx, dy, dz), step = Math.min(d, 10 * dt);
      if (d < 1.2) {
        const ex = t.x - a.x, ey = t.y + 0.15 - a.y, ez = t.z - a.z, e = Math.hypot(ex, ey, ez) || 1;
        a.dive = 1; a.tx = ex / e; a.ty = ey / e; a.tz = ez / e; a.u = e + 2.5;
      } else if (d > 1e-4) { a.x += dx / d * step; a.y += dy / d * step; a.z += dz / d * step; }
    } else {
      const step = 12 * dt; a.x += a.tx * step; a.y += a.ty * step; a.z += a.tz * step; a.u -= step;
      if (!t.done && a.passes > 0 && Math.hypot(a.x - t.x, a.y - t.y, a.z - t.z) < 0.8) { t.done = true; t.doneAt = this.time; t.hit?.(); }
      if (a.u <= 0) { a.dive = 0; a.passes++; }
    }
    a.y = Math.max(a.y, this.heights.atXZ(a.x, a.z) + 0.3);
    a.air = 1; a.amp = damp(a.amp, a.dive ? 0.25 : 1, 20, dt); a.pose = damp(a.pose, a.dive ? 0.8 : 0, 20, dt); a.phase += dt * TAU * 13;
    const vx = a.x - ox, vy = a.y - oy, vz = a.z - oz, vh = Math.hypot(vx, vz);
    if (vh > 1e-5) a.yaw = Math.atan2(vx, vz);
    a.pitch = -Math.atan2(vy, vh + 1e-5) * 0.8; a.flick = 0;
  }
  // An AI raider at a granary hole (a squirrel on the trunk, a jay): a threat to the family while it works; after a.t s
  // the acorn comes free if no family member is within RAID_GUARD_R m (else it keeps at it, up to a.wait s). done(): away.
  raidStep(a, dt, done) {
    const G = this.game, o = a.raidOak;
    if (!o || !this.gameOn(a)) { a.raidOak = null; a.task = 0; done(); return; }
    this.raider(a.id, o.id, a.x, a.y, a.z, () => this.aiMobbed(a));
    a.wait -= dt;
    if (a.t > 0) return;
    if (a.wait <= 0) { a.raidOak = null; a.task = 0; done(); return; }
    if (this.familyWithin(o.id, a.x, a.y, a.z, RAID_GUARD_R)) { a.t = 0.3; return; }
    G.collector(a.id, SPECIES[a.sp].code).carrying = a.carry;
    if (G.raid(a.id, o.id, a.x, a.y, a.z)) { a.carry = 1; a.fleeOak = o; a.bx = a.x; a.bz = a.z; a.eatT = 0; a.task = ID[a.sp] === SQ ? T_STORE : 0; }
    else a.task = 0;
    a.raidOak = null; done();
  }
  // Off with a stolen acorn: still a target while within FLEE_R m of the granary.
  fleeing(a) {
    const o = a.fleeOak;
    if (!a.carry || !this.game?.active || Math.hypot(a.x - o.x, a.z - o.z) > FLEE_R) { a.fleeOak = null; return; }
    this.raider(a.id, o.id, a.x, a.y, a.z, () => this.aiMobbed(a));
  }
  jayRaid(a, o) {
    const r = a.rng, h = Math.min(forkHeight(o) * 0.9, 1.4 + r() * 1.6), face = Math.atan2(a.x - o.x, a.z - o.z) + (r() - 0.5);
    const t = trunkAt(o, h, this._t), rr = t.r + 0.05;
    a.sx = a.x; a.sy = a.y; a.sz = a.z; a.tx = t.x + Math.sin(face) * rr; a.ty = t.y; a.tz = t.z + Math.cos(face) * rr;
    a.face = face; a.raidOak = o; a.next = J_RAID; a.tree = o;
    const d = Math.hypot(a.tx - a.sx, a.tz - a.sz); a.dur = Math.max(0.8, d / 9); a.u = 0; a.state = J_FLY; a.air = 1; a.peak = 0;
  }
  jayFlee(a) {
    const r = a.rng, o = this.ringOak(a.x, a.z, 30, 70, r) || a.group?.tree || a.anchor; if (!o) return;
    a.sx = a.x; a.sy = a.y; a.sz = a.z; a.tree = o; this.jaySpot(a, o, false);
    const d = Math.hypot(a.tx - a.sx, a.tz - a.sz); a.dur = Math.max(0.8, d / 10); a.u = 0; a.state = J_FLY; a.air = 1; a.peak = 0;
  }
  // A jay on the ground probes out a buried acorn within 2.5 m (not its own) and eats it.
  jayDig(a) {
    const G = this.game, k = G.cacheNear(a.x, a.z, 2.5, null, a.id); if (!k) return;
    a.yaw = Math.atan2(k.x - a.x, k.z - a.z); a.flickV = 1;
    G.collector(a.id, SPECIES[a.sp].code).carrying = 0;
    G.dig(a.id, k.id, false);
  }
  // Someone else's cache dug up (acorns.js 'dig', with the place: this browser's own digs only). Its owner, a squirrel
  // on the ground within GUARD.notice m, runs to the spot (sqGuard).
  onDig(e) {
    const G = this.game;
    if (!G?.active || !e.pil || e.x === undefined || (e.by !== 'player' && G.aiLocal === false)) return;
    const o = e.own != null ? this.byId.get(e.own) : null;
    if (!o || ID[o.sp] !== SQ || o.guard || o.state === S_CLIMB || o.state === S_OUT || o.state === S_SIT || o.state === S_IN
      || o.state === S_DOWN || o.state === S_RAIDP) return;   // up a tree: it does not see
    if (Math.hypot(o.x - e.x, o.z - e.z) > GUARD.notice) return;
    if (o.task === T_GET) this.dropTask(o);
    o.guard = { x: e.x, z: e.z, by: e.by, t: 10, chase: false, look: 0.5 + o.rng() * 0.6 };   // a look up first
    o.state = S_PAUSE;
  }
  // The owner at its dug-up cache: a run to the spot; a thief within GUARD.chase m is chased (5.5 m/s, up to 5 s) and,
  // caught (0.6 m), mobbed: it drops what it carries and is driven off.
  sqGuard(a, dt) {
    const g = a.guard, r = a.rng, H = this.heights;
    if (g.look > 0) {   // sat up, looking: then off
      g.look -= dt; a.amp = damp(a.amp, 0, 10, dt); a.pose = damp(a.pose, 1, 8, dt); a.pitch = damp(a.pitch, -0.3, 6, dt);
      a.yaw = Math.atan2(g.x - a.x, g.z - a.z); if (r() < dt * 4) a.flickV = 1;
      return;
    }
    g.t -= dt;
    const p = g.by === 'player' ? this.flight.pos : this.byId.get(g.by);
    const px = p ? p.x : g.x, pz = p ? p.z : g.z, dp = Math.hypot(px - a.x, pz - a.z);
    if (!g.chase && p && dp < GUARD.chase) { g.chase = true; g.t = Math.min(g.t, 5); }
    if (g.t <= 0 || (g.chase && !p)) { this.sqGuardEnd(a); return; }
    const tx = g.chase ? px : g.x, tz = g.chase ? pz : g.z, speed = g.chase ? 5.5 : 3.2;
    const ex = tx - a.x, ez = tz - a.z, d = Math.hypot(ex, ez), step = speed * dt;
    a.state = S_RUN; a.next = S_PAUSE; a.tx = tx; a.tz = tz; a.speed = speed;   // drawn as a run
    a.amp = damp(a.amp, 1, 12, dt); a.pose = damp(a.pose, 0, 10, dt); a.pitch = damp(a.pitch, 0, 8, dt);
    a.phase += dt * TAU * speed / 0.42;
    if (d > 1e-3) a.yaw = Math.atan2(ex, ez);
    if (r() < dt * 3) a.flickV = 1;   // the tail going
    const stop = g.chase ? 0.35 : 0;   // (up to the thief, not into it)
    if (d > step + stop) { a.x += ex / d * step; a.z += ez / d * step; } else if (!g.chase) { a.x = tx; a.z = tz; }
    a.y = H.atXZ(a.x, a.z) + Math.abs(Math.sin(a.phase)) * 0.05;
    if (g.chase && dp < 0.6 && Math.abs(p.y - a.y) < 1.2) { this.chaseHit(g.by); this.sqGuardEnd(a); return; }
    if (!g.chase && d < 0.3) this.sqGuardEnd(a);   // at the spot: a sniff; the thief is gone
  }
  sqGuardEnd(a) { a.guard = null; a.state = S_PAUSE; a.t = 1.5 + a.rng() * 2; if (a.task !== T_STORE) a.task = 0; }
  chaseHit(by) {
    if (by === 'player') { this.game.playerMobbed('squirrel'); return; }
    const a = this.byId.get(by); if (a) this.aiMobbed(a);
  }
  // An AI raider struck by the family (or caught by a cache's owner): a 'mob' event (it drops what it carries) on the
  // AI host, and off it goes; it keeps away from granaries for DRIVEN_T s.
  aiMobbed(a) {
    const G = this.game, r = a.rng;
    if (this.gameOn(a)) {
      G.collector(a.id, SPECIES[a.sp].code).carrying = a.carry;
      if (G.mob(a.id, a.carry > 0) && a.carry) a.carry = 0;
    }
    a.raidOak = null; a.fleeOak = null; a.offT = this.time + DRIVEN_T; a.acorn = null;
    if (a.task !== T_STORE || !a.carry) a.task = 0;
    if (ID[a.sp] === SQ) {
      if (a.state === S_CLIMB && a.path) { a.scared = 1; a.pdir = -1; a.state = S_IN; }
      else if (a.state === S_RAIDP || a.state === S_CLIMB) { a.scared = 1; a.state = S_DOWN; }
      else if (a.state !== S_DOWN && a.state !== S_OUT && a.state !== S_SIT && a.state !== S_IN) {
        const ang = r() * TAU, d = 10 + r() * 10; this.sqRunTo(a, a.x + Math.cos(ang) * d, a.z + Math.sin(ang) * d, 5, S_PAUSE);
      }
    } else if (ID[a.sp] === SJ || ID[a.sp] === ST) this.jayFlee(a);
    else if (ID[a.sp] === RV) { a.task = 0; a.state = R_PERCH; a.t = 0; }
  }

  // ---- acorn game: collectors (see the header) -------------------------------------------------------
  // Is the game on for this animal? A task from a game that has stopped, or from another world, is dropped.
  // Shared world (net.js): the AI collectors run in one browser per world, the server's AI host (G.aiLocal); elsewhere
  // the animals go about as they do outside a game and show the acorns the host's animals carry (the carry loop).
  gameOn(a) {
    const G = this.game;
    // (the Hoh batch on a collector's machinery, the crow and the Douglas squirrel, collects nothing: KIN)
    if (!G || !G.active || G.aiLocal === false || KIN[a.sp] !== a.sp) { if (a.task || a.carry) { a.task = 0; a.acorn = null; a.carry = 0; } return false; }
    if (a.ep !== G.epoch) { a.ep = G.epoch; a.task = 0; a.acorn = null; a.carry = 0; }
    return true;
  }
  dropTask(a) { if (a.acorn && this.game) this.game.release(a.acorn.key, a.id); a.acorn = null; if (a.task !== T_STORE) a.task = 0; }
  claim(a, ac) { this.game.reserve(ac.key, a.id); a.acorn = ac; a.task = T_GET; }
  // Take the claimed acorn (a pickup event); false when someone was there first.
  takeAcorn(a) {
    const G = this.game, ac = a.acorn; a.acorn = null;
    if (!ac || !G) return false;
    const rec = G.collector(a.id, SPECIES[a.sp].code); rec.carrying = a.carry;   // an animal re-made by a rebuild starts empty
    if (!G.take(a.id, ac)) return false;
    a.carry = 1; return true;
  }
  // A free acorn within r of (x, z) from the game's supply: ground or branch only when asked; a random one, or the
  // nearest. At most SEARCHES per frame (null when the budget is spent; the animal goes on as usual).
  findAcorn(x, z, r, rng, ground = false, branch = false, nearest = false) {
    const G = this.game; if (!G || this.searches <= 0) return null;
    this.searches--;
    const b = Math.ceil(r / BUCKET), bi = Math.floor(x / BUCKET), bj = Math.floor(-z / BUCKET);
    let pick = null, seen = 0, bd = r * r;
    for (let j = bj - b; j <= bj + b; j++) for (let i = bi - b; i <= bi + b; i++) {
      const arr = this.oakGrid.get(i + j * 4096); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const o = this.oaks[arr[k]], dx = o.x - x, dz = o.z - z, d2 = dx * dx + dz * dz;
        if (d2 > r * r || (nearest && d2 >= bd)) continue;
        const ac = G.freeAcorn(o, ground, branch); if (!ac) continue;
        if (nearest) { bd = d2; pick = ac; } else { seen++; if (rng() * seen < 1) pick = ac; }
      }
    }
    return pick;
  }
  // Where the carried acorn is: the bill or mouth point (CARRY) turned with the head part (and, for the drawn
  // squirrel, the chest it hangs from) as the vertex shader does, then through the instance matrix m.
  carryPoint(a, m) {
    let C = CARRY[a.sp], chest = false, lift = 0, yaw = 0;
    const own = !!DRAWN[a.sp]?.fauna;   // a corvid slot's own model: no head yaw in e1, no lift (one model, extra())
    if (ID[a.sp] === RV && this.meshOn(RV)) { if (a.gm) { C = CARRY.rvGround; yaw = own ? 0 : a.e1; } else if (own) C = CARRY.rvGround; else lift = RAVEN_LIFT; }
    if (ID[a.sp] === SQ && this.meshOn(SQ)) {
      C = CARRY.sqRig; chest = true;
      const piv = this.drawn[SQ].model?.rig?.piv;
      if (piv?.head && !C.fromModel) { C.py = piv.head[1]; C.pz = piv.head[2]; if (piv.chest) { C.cy = piv.chest[1]; C.cz = piv.chest[2]; } C.fromModel = true; }
    }
    let y = C.ty - C.py, z = C.tz - C.pz;
    // the eat past a flick of 1 (EAT_PECK) on a drawn rig model: the head's turn and the body's lean as the shader's (eatTurn)
    const M = a.flick > 1 && ((ID[a.sp] === RV && a.gm && !own) || chest) ? this.drawn[a.sp]?.model : null, E = M ? eatTurn(M, a.flick, a.pose) : null;
    let g = (E ? E.head : a.flick * C.flick) + a.pose * C.pose, c = Math.cos(g), s = Math.sin(g);
    let y2 = c * y - s * z + C.py, z2 = s * y + c * z + C.pz;
    if (chest) {
      g = -(Math.sin(a.phase + 1.2) * a.amp * 0.28 + a.pose * 0.7); c = Math.cos(g); s = Math.sin(g);
      y = y2 - C.cy; z = z2 - C.cz; y2 = c * y - s * z + C.cy; z2 = s * y + c * z + C.cz;
    }
    if (E?.tip && E.hip) { c = Math.cos(E.tip); s = Math.sin(E.tip); y = y2 - E.hip[1]; z = z2 - E.hip[2]; y2 = c * y - s * z + E.hip[1] - E.drop; z2 = s * y + c * z + E.hip[2]; }
    let x2 = 0;
    if (yaw) { z = z2 - C.pz; x2 = Math.sin(yaw) * z; z2 = C.pz + Math.cos(yaw) * z; }   // the ground raven's head turn
    return (this._cp ||= new THREE.Vector3()).set(x2, y2 + lift, z2).applyMatrix4(m);
  }

  // ---- deer ---------------------------------------------------------------------------------------
  // How open a spot is for a herd at dawn or dusk: grassland and savanna best, closed woods and
  // chaparral poor, water and conifer forest never (-1).
  openness(x, z) {
    const c = this.tile.habitat.at(x, -z); if (c === 7 || c === 2 || !c) return -1;
    const can = this.tile.canopy.at(x, -z) / 100;
    return c === 5 ? 1 : c === 9 ? 0.9 : c === 1 ? 0.95 - can : c === 6 ? 0.5 : c === 3 ? 0.35 - can * 0.2 : 0.2;
  }
  // Turn a deer toward `want` (rate k /s, at most DEER_TURN.w rad/s, `fast` when fleeing) and return how much of its
  // walk to keep: one facing more than DEER_TURN.go off its way slows, and past DEER_TURN.stop turns on the spot first,
  // stepping round (animalModels.js driveClips' turn), as a deer does, rather than crabbing off sideways while it spins.
  drSteer(a, want, k, dt, fast, wMax = fast ? DEER_TURN.fast : DEER_TURN.w) {
    const e = wrapAngle(want - a.yaw), m = wMax * dt;
    let s = e * Math.min(1, dt * (fast ? Math.max(k, 8) : k)); if (s > m) s = m; else if (s < -m) s = -m;
    a.yaw += s;
    const ae = Math.abs(e);
    return ae <= DEER_TURN.go ? 1 : ae >= DEER_TURN.stop ? 0 : (DEER_TURN.stop - ae) / (DEER_TURN.stop - DEER_TURN.go);
  }
  // ---- herd and flock motion from the rules of collective movement (2026-11-08) -----------------------------------
  // Aaron: "Do a bit of research on stygmergy and the rules of movements for flocks/herds... the general principles can
  // create more dynamic movement. What are they all running towards right now?" Before, every member held a slot in a
  // frame whose centre crept toward one open spot, and a flight was every member steering at one shared point. Now no
  // herd has a waypoint or a frame. Each member (deer, elk and their stand-ins on the deer machine, and the planned
  // flocks) steers by:
  //   its neighbours: the MOTION_NB nearest of its species (topological, not a radius: Ballerini et al. 2008, PNAS 105:
  //     1232-1237), in Couzin's three zones (Couzin, Krause, James, Ruxton and Franks 2002, J. Theor. Biol. 218: 1-11):
  //     any inside the zone of repulsion and it moves away, else it turns with those in the zone of orientation and
  //     toward those in the zone of attraction, none of them in its rear blind angle, with a little noise; the zones per
  //     motion archetype (MOTION, chosen from the body: a large bovid's tight herd, a cervid's or antelope's looser one,
  //     a grazing flock, a raft, a murmuration), in body lengths;
  //   the land, through an informed minority (Couzin, Krause, Franks and Levin 2005, Nature 433: 513-516): a share of
  //     each herd, smaller the bigger the herd (MOTION_INF / sqrt(n), 5-50 %), reads where to go from the fields
  //     (herdField.js: fresh forage and its quality, away from feared ground) and, when thirsty, the way to water; the
  //     rest only follow. Close goals average out; goals far apart pull a herd in two (fission), and a herd meets and
  //     joins others of its species, since neighbours are any of its species (fusion);
  //   rest by quorum: each member gets up at its own time, and the herd's informed only set off once MOTION_QUORUM of
  //     it is standing (red deer leave rest at about 62 % standing: Conradt and Roper 2003, Nature 421: 155-158);
  //   a flight in the selfish herd (Hamilton 1971, J. Theor. Biol. 31: 295-311): each runs on its own heading away from
  //     the threat (as it saw it, or as the alarm that reached it placed it), bunching toward its neighbours, and stops
  //     once it is MOTION.stopR from it, then often turns to look back; the alarm still passes as a wave (0.25-0.6 s a
  //     neighbour).
  // And writes back: grazing takes forage, walking lays trail (and walking takes the cheaper way: less slope, more
  // trail), alarms and kills write fear. The host owns the fields; mirrors get them as deltas (animalNet.js).
  herdAlarm(g, a, px, pz, r) {
    a.alarmT = this.time; a.ax = px; a.az = pz;   // this one saw it, there
    if (!this.mirror) this.fields?.scare(px, -pz, FEAR_R_ALARM, 200);
    if ((g.fleeT || 0) > 0) { g.fleeT = Math.max(g.fleeT, 6); return; }
    if (this.mirror && g.agg?.remote) this.relay?.request({ k: 'herdAlarm', key: g.agg.key, x: r2(px), z: r2(pz) });   // the host starts it for everyone
    g.fleeSeq = (g.fleeSeq || 0) + 1; g.fleeT = 14; g.ax = px; g.az = pz;
  }
  // The tile's fields for the season (herdField.js): Bmax from the canopy grid's herb cover (open grass at least 0.6),
  // less under trees; water from the water system's depth and the habitat's open water.
  makeFields() {
    const t = this.tile, C = t.canopy, W = C.img.width, res = t.size / W;
    const px = (x, n, ch) => C.channel(Math.min(W - 1, Math.max(0, Math.floor(x / res))), Math.min(W - 1, Math.max(0, Math.floor((t.size - n) / res))), ch) / 100;
    // the forage a cell can grow, from its habitat class and cover (the canopy grid: tree, shrub, herb %): grassland 0.9,
    // riparian 0.65, oak savanna 0.6, open shrubland (under 60 % shrub) a grass understory in its open share (the
    // sagebrush steppe; closed chaparral 0.1), forest 0.15, barren 0.05, and LANDFIRE's herb cover where it is higher;
    // trees take it down (HerdFields: 1 - 0.6 x tree cover)
    const herb = (x, n) => {
      const c = t.habitat.at(x, n), sh = px(x, n, 1);
      const base = c === 5 ? 0.9 : c === 6 ? 0.65 : c === 1 ? 0.6 : c === 4 ? (sh < 0.6 ? 0.75 * (1 - sh) : 0.1) : c === 9 ? 0.5 : c === 2 || c === 3 ? 0.15 : c === 8 ? 0.05 : 0;
      return Math.max(px(x, n, 2), base);
    };
    this.fields = new HerdFields({ size: t.size, habitat: t.habitat, depth: (x, n) => waterDepthAt(x, n), herb, tree: (x, n) => px(x, n, 0) });
    this.fieldsSeason = this.season;
    for (const f of this._fq || []) this.fields.apply(f);
    this._fq = null;
  }
  // A mirror: the host's field delta (animalNet.js), kept until the fields are made
  applyFields(f) { if (this.fields && this.fieldsSeason === this.season) this.fields.apply(f); else (this._fq ||= []).push(f); }
  // Game trails on the ground (2026-11-08): the trail field's cells changed since the last paint written into the ground
  // data texture's R channel (terrain.js groundDataSteps: the decayed-road weight, all zero since the roads went) in the
  // band below the pavement's (up to 125 of 255; the terrain draws 0.03-0.4 as worn ground and 0.55 up as pavement). The
  // texture is on the GPU alone (gpuUpload.js bands it up and the CPU copy goes), so the cells are drawn into it: one
  // point per cell, FCELL m square, through a framebuffer with only red written (colorMask), its other channels (rock,
  // lithology, patches) untouched, on level 0 (the farther mip levels keep the plain ground). No new texture unit: the
  // terrain's programs use 15 of 16. Every TRAIL_PAINT_S; three's GL state is reset after.
  paintTrails(dt) {
    const F = this.fields, tex = groundUniforms.roads.value, R = this.renderer;
    if (!F || !F.trailDirty.size || !R || !tex) return;
    if ((this._ptT = (this._ptT || 0) - dt) > 0) return;
    this._ptT = TRAIL_PAINT_S;
    const gl = R.getContext(), from = tex.userData?.banded?.from, W = from?.image?.width || tex.image?.width, H = from?.image?.height || tex.image?.height;
    const glTex = tex.isExternalTexture ? tex.sourceTexture : R.properties.get(tex)?.__webglTexture;
    if (!glTex || !W || !H || !gl.createVertexArray) { F.trailDirty.clear(); return; }
    const P = this._tp ||= (() => {
      const vs = `#version 300 es
        in vec2 p; in float v; uniform vec2 size; uniform float ps; out float vv;
        void main() { vv = v; gl_PointSize = ps; gl_Position = vec4(p / size * 2.0 - 1.0, 0.0, 1.0); }`;
      const fs = `#version 300 es
        precision mediump float; in float vv; out vec4 o; void main() { o = vec4(vv, 0.0, 0.0, 1.0); }`;
      const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); return x; };
      const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
      return { pr, vao: gl.createVertexArray(), buf: gl.createBuffer(), fb: gl.createFramebuffer(), size: gl.getUniformLocation(pr, 'size'), ps: gl.getUniformLocation(pr, 'ps'), lp: gl.getAttribLocation(pr, 'p'), lv: gl.getAttribLocation(pr, 'v') };
    })();
    if (!P) { F.trailDirty.clear(); return; }
    const tx = this.tile.size / W, per = FCELL / tx, n = F.trailDirty.size, buf = new Float32Array(n * 3); let o = 0;
    for (const k of F.trailDirty) {
      const i = k % F.N, j = Math.floor(k / F.N), T = F.T(k);
      buf[o++] = (i + 0.5) * per; buf[o++] = (j + 0.5) * per; buf[o++] = T > 6 ? Math.min(125, 8 + T * 0.46) / 255 : 0;   // (rows south to north, as the texture's)
    }
    F.trailDirty.clear();
    gl.bindFramebuffer(gl.FRAMEBUFFER, P.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glTex, 0);
    // (the completeness check waits for the GPU, 50-70 ms: once per texture)
    if (P.okFor !== glTex) P.okFor = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE ? glTex : null;
    if (P.okFor === glTex) {
      gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
      gl.colorMask(true, false, false, false);
      gl.useProgram(P.pr); gl.uniform2f(P.size, W, H); gl.uniform1f(P.ps, Math.max(1, Math.round(per)));
      gl.bindVertexArray(P.vao); gl.bindBuffer(gl.ARRAY_BUFFER, P.buf); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(P.lp); gl.vertexAttribPointer(P.lp, 2, gl.FLOAT, false, 12, 0);
      gl.enableVertexAttribArray(P.lv); gl.vertexAttribPointer(P.lv, 1, gl.FLOAT, false, 12, 8);
      gl.drawArrays(gl.POINTS, 0, n);
      gl.bindVertexArray(null);
    }
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.colorMask(true, true, true, true);
    R.resetState();
  }
  // body length (m) for slot s: twice and a bit its body height
  herdLen(a) { return 2.2 * (BODY_Y[a.sp] || 0.75) * (a.size || 1); }
  // Each herd's members and their parts (layoutSlots): calves to their mothers, the informed share, each one's waking
  // offset and thirst.
  herdRoles(g, mem) {
    mem.sort((p, q) => p.rank - q.rank);
    g.r = g.r || (g.spread || 9) * 0.6; g.big = mem.length >= 30 || !!g.agg?.flock; g.mem = mem;
    const isBull = b => !!b.bull || SPECIES[b.sp].variantOf !== undefined, n = mem.length;
    const p = Math.min(0.5, Math.max(0.05, MOTION_INF / Math.sqrt(Math.max(1, n))));
    for (let k = 0; k < n; k++) {
      const b = mem[k], h = seedOf(b.id, 0x1f0);
      b.mot = motionOf(b.sp); b.mom = null;
      b.informed = (h % 1000) / 1000 < p;
      b.wkh = ((h >>> 10) % 1000) / 1000 * 0.4;   // gets up (and lies down) up to 24 min after the herd's hour
      if (b.th === undefined) b.th = ((h >>> 20) % 1000) / 1000 * MOTION[b.mot].thirst;   // hours since it drank
      if (b.calf) for (let q = k - 1; q >= 0; q--) if (!mem[q].calf && !isBull(mem[q])) { b.mom = mem[q]; break; }
    }
  }
  // Every frame before the animals think: the herd members in BUCKET cells (any of a species finds any other: fusion),
  // each herd's centre, standing share and its informed members' goal (for the mirrors); the fields' clock.
  herdPass(dt) {
    if (!this.fields || this.fieldsSeason !== this.season) { if (Object.keys(HERDS).length && this.season) this.makeFields(); }
    const H = this.hHash ||= new Map();
    if (H.size > 6000) H.clear(); else for (const arr of H.values()) arr.length = 0;
    const G = this.herdGroups || [];
    for (let k = 0; k < G.length; k++) { const g = G[k]; g._sx = 0; g._sz = 0; g._n = 0; g._st = 0; g._gx = 0; g._gz = 0; g._gn = 0; }
    const list = this.list;
    for (let k = 0; k < list.length; k++) {
      const a = list[k], g = a.group; if (!g || !g.mem || a.dead || a.mirror) continue;
      g._sx += a.x; g._sz += a.z; g._n++; if (a.pose < 0.5) g._st++;
      if (a.informed && a.goalW > 0) { g._gx += a.gx * a.goalW; g._gz += a.gz * a.goalW; g._gn++; }
      const key = Math.floor(a.x / BUCKET) + Math.floor(-a.z / BUCKET) * 4096;
      let arr = H.get(key); if (!arr) H.set(key, arr = []);
      arr.push(a);
    }
    for (let k = 0; k < G.length; k++) {
      const g = G[k]; if (!g._n) continue;
      g.cx = g._sx / g._n; g.cz = g._sz / g._n; g.standF = g._st / g._n;
      if (g.murT > 0) {
        g.murT -= dt;
        let n = 0, sx = 0, sy = 0, sz = 0; for (const b of g.mem) if (b.mur) { n++; sx += b.x; sy += b.y; sz += b.z; }
        if (n) { g.mcx = sx / n; g.mcy = sy / n; g.mcz = sz / n; } else g.mcx = undefined;
      }
      else if (g.agg?.flock === 'field' && g._n >= 30 && (this.season === 'fall' || this.season === 'winter') && this.hour > 16.6 && this.hour < 17.4 && g.murDay !== Math.floor(this.time / 86400 + this.hour / 24)) {
        g.murDay = Math.floor(this.time / 86400 + this.hour / 24); g.murT = MUR_S * (0.7 + 0.6 * ((seedOf(g.agg.key, 0x3a7) % 100) / 100)); g.mx = g.cx; g.mz = g.cz;   // dusk: the murmuration over the roost
      }
      const gl = Math.hypot(g._gx, g._gz); g.gx = gl > 1e-6 ? g._gx / gl : 0; g.gz = gl > 1e-6 ? g._gz / gl : 0; g.gw = g._gn ? Math.min(1, gl / g._gn) : 0;
      if (g.agg) { g.agg.x = g.cx; g.agg.z = g.cz; }   // the herd aggregate follows the herd (spawnHerds meets it there)
      const HA = g.agg?.remote ? g.agg : null;
      if (HA && HA.fleeT > 0 && !(g.fleeT > 0) && Number.isFinite(HA.ax) && g.mem?.length) {   // a mirror: the host's flight, started here from the member nearest its origin
        let b = g.mem[0], bd = Infinity; for (const m of g.mem) { const d2 = (m.x - HA.ax) ** 2 + (m.z - HA.az) ** 2; if (!m.dead && d2 < bd) { bd = d2; b = m; } }
        b.alarmT = this.time; b.ax = HA.ax; b.az = HA.az; g.fleeT = HA.fleeT; g.ax = HA.ax; g.az = HA.az;
      }
    }
    if (this.fields) this.fields.advance(dt);
  }
  // An informed member's goal (every 8-16 s): water when thirsty, else the best place for forage within reach if it is
  // worth the walk; a unit vector (gx, gz: scene axes) and its weight goalW (0: none, graze here). A mirror's informed
  // take their herd's goal from the host (herdRows), so the herd goes the same way on every page.
  herdGoal(a, g, P, r) {
    a.goalT = 8 + r() * 8;
    const F = this.fields, HA = g.agg?.remote ? g.agg : null;
    if (HA) { const l = Math.hypot(HA.hgx || 0, HA.hgz || 0); a.goalW = l > 0.1 ? (HA.hgw || 0.7) : 0; if (a.goalW) { a.gx = HA.hgx / l; a.gz = HA.hgz / l; a.goalKind = 0; } return; }
    if (g.pilot) { const ex = g.pilot.x - a.x, ez = g.pilot.z - a.z, l = Math.hypot(ex, ez); a.goalW = l > 3 ? 1.5 : 0; a.goalKind = 2; if (l > 3) { a.gx = ex / l; a.gz = ez / l; } return; }
    if (!F) { a.goalW = 0; return; }
    if (P.thirst && a.th > P.thirst) {   // thirsty: the way to water from where it stands
      const w = F.waterDir(a.x, -a.z, this._wd ||= { x: 0, n: 0 });
      if (w) { a.gx = w.x; a.gz = -w.n; a.goalW = P.wWater; a.goalKind = 1; return; }
    }
    // forage: the herd's own reading of the land round it (herdOptions), the first choice, or for a quarter of the
    // informed a strong second one that lies well apart (the herd may split)
    const O = this.herdOptions(g, P, r); if (!O) { a.goalW = 0; return; }
    const second = O.b && (seedOf(a.id, 0x2b) % 100) < 25;
    const o = second ? O.b : O.a, j = (r() - 0.5) * 0.5;
    a.gx = Math.sin(o.an + j); a.gz = Math.cos(o.an + j); a.goalW = P.wForage; a.goalKind = 0;
  }
  // The land round a herd as its informed read it, every HERD_OPT_S: the utility (forage, less fear) at 12 headings at
  // its reach beyond its radius against its own ground; { a, b }: the best heading and, when it lies over 70 degrees from
  // the best and is worth 85 % of it, the next; null when nothing is worth the walk (it grazes where it is).
  herdOptions(g, P, r) {
    if (g.optAt !== undefined && this.time - g.optAt < HERD_OPT_S) return g.opt;
    g.optAt = this.time; g.opt = null;
    const F = this.fields, cx = g.cx ?? 0, cn = -(g.cz ?? 0), R0 = g.r || 20; if (!F || !P.reach.length) return null;
    let here = 0; for (let q = 0; q < 6; q++) { const an = q * TAU / 6; here += F.utility(cx + Math.cos(an) * R0 * 0.5, cn + Math.sin(an) * R0 * 0.5); } here /= 6;
    const opts = [];
    for (let q = 0; q < 12; q++) {
      const an = (q + r() * 0.4) * TAU / 12; let u = 0;
      for (const R of P.reach) u += F.utility(cx + Math.sin(an) * (R0 + R), cn - Math.cos(an) * (R0 + R)) - R * 0.0006;
      opts.push({ an, u: u / P.reach.length });   // (an: a heading in the scene, x = sin, z = cos)
    }
    opts.sort((p, q) => q.u - p.u);
    if (opts[0].u < here * 1.08 + 0.02) return null;
    const A = opts[0], B = opts.find(o => Math.abs(wrapAngle(o.an - A.an)) > 1.22 && o.u > A.u * 0.85) || null;
    g.opt = { a: A, b: B }; return g.opt;
  }
  // The way to take toward (dx, dz) (unit, scene axes): of five headings within 40 degrees of it, the one that costs
  // least, the slope ahead counting against and trail for (the active walker); kept 0.6 s.
  herdRoute(a, dx, dz, r) {
    if ((a.rtT = (a.rtT || 0) - 1) > 0 && a.rdx !== undefined) return;
    a.rtT = 20;   // (frames)
    const F = this.fields, H = this.heights, h0 = H.atXZ(a.x, a.z), base = Math.atan2(dx, dz); let best = -1e9;
    for (let q = -2; q <= 2; q++) {
      const an = base + q * 0.35, sx = Math.sin(an), sz = Math.cos(an), x = a.x + sx * 10, z = a.z + sz * 10;
      const slope = Math.abs(H.atXZ(x, z) - h0) / 10, tr = F ? F.trail(x, -z) : 0;
      const s = Math.cos(q * 0.35) - 2.2 * slope ** 1.4 + 0.5 * tr;
      if (s > best) { best = s; a.rdx = sx; a.rdz = sz; }
    }
  }
  // One member's step on the ground or the water: returns its speed (m/s) and moves it.
  herdSteer(a, g, dt, r, fleeing) {
    const P = MOTION[a.mot || (a.mot = motionOf(a.sp))], H = this.hHash, now = this.time, bl = this.herdLen(a);
    const zor = P.zor * bl, zoo = P.zoo * bl, zoa = P.zoa * bl, R2 = zoa * zoa, cb = -Math.cos(P.blind);
    // the MOTION_NB nearest of its species within the zone of attraction (an insertion into a short sorted list)
    const NB = this._nb ||= [], ND = this._nd ||= new Float64Array(MOTION_NB + 1); let nn = 0;
    if (H) {
      const c = Math.ceil(zoa / BUCKET), bi = Math.floor(a.x / BUCKET), bj = Math.floor(-a.z / BUCKET);
      for (let j = bj - c; j <= bj + c; j++) for (let i = bi - c; i <= bi + c; i++) {
        const arr = H.get(i + j * 4096); if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const b = arr[k]; if (b === a || b.sp !== a.sp || b.air) continue;
          const dx = b.x - a.x, dz = b.z - a.z, q = dx * dx + dz * dz; if (q > R2) continue;
          if (nn === MOTION_NB && q >= ND[nn - 1]) continue;
          let p = nn < MOTION_NB ? nn++ : nn - 1;
          while (p > 0 && ND[p - 1] > q) { ND[p] = ND[p - 1]; NB[p] = NB[p - 1]; p--; }
          ND[p] = q; NB[p] = b;
        }
      }
    }
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    let rx = 0, rz = 0, nr = 0, ox = 0, oz = 0, no = 0, ax = 0, az = 0, na = 0, mvx = 0, mvz = 0, mvs = 0, nmv = 0, cx = 0, cz = 0, wave = Infinity, wb = null;
    for (let k = 0; k < nn; k++) {
      const b = NB[k], dx = b.x - a.x, dz = b.z - a.z, d = Math.sqrt(ND[k]) || 1e-3, ux = dx / d, uz = dz / d;
      cx += b.x; cz += b.z;
      if (b.alarmT > 0 && b.alarmT < wave) { wave = b.alarmT; wb = b; }
      if (d < zor) { rx -= ux; rz -= uz; nr++; continue; }
      if (ux * fx + uz * fz < cb) continue;   // in its rear blind angle
      const bs = b.spd || 0;
      if (d < zoo) { ox += Math.sin(b.yaw) * (0.2 + bs); oz += Math.cos(b.yaw) * (0.2 + bs); no++; } else { ax += ux; az += uz; na++; }
      if (bs > 0.25) { mvx += Math.sin(b.yaw); mvz += Math.cos(b.yaw); mvs += bs; nmv++; }
    }
    if (g.fleeT > 0 && !(a.alarmT > 0) && wave < Infinity) { a.alarmT = Math.max(now, wave) + 0.25 + 0.35 * r(); a.ax = wb.ax; a.az = wb.az; }   // the wave reaches it after its reaction
    let vx = 0, vz = 0, speed = 0;
    const M = a.mom && !a.mom.dead && a.mom.group === g ? a.mom : null;
    if (fleeing) {
      // the selfish herd: away from the threat on its own heading, bunching toward its neighbours, never toward a point
      const ex = a.x - a.ax, ez = a.z - a.az, el = Math.hypot(ex, ez) || 1;
      vx = ex / el * 1.0; vz = ez / el * 1.0;
      if (nn) { const lx = cx / nn - a.x, lz = cz / nn - a.z, ll = Math.hypot(lx, lz) || 1; vx += lx / ll * 0.55; vz += lz / ll * 0.55; }
      if (nmv) { vx += mvx / nmv * 0.35; vz += mvz / nmv * 0.35; }
      vx += rx * 1.4; vz += rz * 1.4;
      speed = (a.gallopT || 0) > 0 ? P.gallop : P.flee;
      a.state = D_WALK;
    } else if (M && !g.pilot) {   // a calf: at its mother's flank, at her pace
      const mb = this.herdLen(M), tx = M.x - Math.sin(M.yaw) * 0.6 * mb + Math.cos(M.yaw) * 0.8, tz = M.z - Math.cos(M.yaw) * 0.6 * mb - Math.sin(M.yaw) * 0.8;
      const ex = tx - a.x, ez = tz - a.z, d = Math.hypot(ex, ez);
      if (d > 1.3 * mb || (M.spd || 0) > 0.3) { vx = ex / (d || 1); vz = ez / (d || 1); speed = Math.min(P.trot * 1.2, Math.max(M.spd || 0, 0.4 + d * 0.2)); }
    } else {
      // the goal: an informed member's (herdGoal), once its herd has a quorum standing
      if (a.informed || g.pilot) { if ((a.goalT = (a.goalT || 0) - dt) <= 0) this.herdGoal(a, g, P, r); } else a.goalW = 0;
      const quorum = (g.standF ?? 1) >= MOTION_QUORUM || !!g.pilot;
      // a forage goal is walked in bouts (6-12 s on, 10-25 s grazing): a grazing herd drifts; water and a pilot, straight on
      if (a.goalKind === 0 && a.goalW > 0) { if ((a.bout = (a.bout ?? 0) - dt) <= 0) { a.boutOn = !a.boutOn; a.bout = a.boutOn ? 6 + r() * 6 : 10 + r() * 15; } } else a.boutOn = true;
      const goal = quorum && a.goalW > 0 && a.boutOn;
      // Couzin: repulsion alone when any is too close, else orientation and attraction
      let sx = 0, sz = 0;
      if (nr) { sx = rx; sz = rz; }
      else {
        const ol = Math.hypot(ox, oz), al = Math.hypot(ax, az);
        if (ol > 1e-6) { sx += ox / ol; sz += oz / ol; }
        if (al > 1e-6) { sx += al / Math.max(1, na) * ax / al; sz += al / Math.max(1, na) * az / al; }
      }
      const nearest = nn ? Math.sqrt(ND[0]) : Infinity;
      const crowd = nr > 0 && nearest < zor * 0.6, lone = !nr && nearest > zoo * 1.5;
      const follow = nmv >= 3 && mvs / nmv > 0.55;   // most of its neighbours are on the move: it goes with them, a little slower (the motion fades down the chain)
      const wasWalking = a.state === D_WALK && (a.walkHold = (a.walkHold || 0) - dt) > 0;
      if (goal || crowd || lone || follow || wasWalking) {
        if (goal) { vx = sx * 0.6 + a.gx * a.goalW; vz = sz * 0.6 + a.gz * a.goalW; }
        else if (follow) { const ml = Math.hypot(mvx, mvz) || 1; vx = mvx / ml + sx * 0.4; vz = mvz / ml + sz * 0.4; }   // with the way its moving neighbours go
        else { vx = sx; vz = sz; }
        const no2 = (r() - 0.5) * P.noise * 2, c2 = Math.cos(no2), s2 = Math.sin(no2); [vx, vz] = [vx * c2 - vz * s2, vx * s2 + vz * c2];
        speed = goal ? (a.goalKind === 1 ? P.trot : a.goalKind === 2 ? P.trot * 1.5 : P.walk) : follow ? Math.min(P.trot, mvs / nmv * 0.85) : P.step;
        if (goal || follow) a.walkHold = 1.2;
        a.state = D_WALK;
      } else a.state = D_GRAZE;
    }
    const v = Math.hypot(vx, vz);
    if (!(speed > 0) || v < 1e-6) { a.state = fleeing ? D_WALK : D_GRAZE; this.herdWrites(a, P, 0, dt); return 0; }
    vx /= v; vz /= v;
    if (!fleeing && speed > 0.5) { this.herdRoute(a, vx, vz, r); vx = vx * 0.5 + a.rdx * 0.5; vz = vz * 0.5 + a.rdz * 0.5; const l = Math.hypot(vx, vz) || 1; vx /= l; vz /= l; }
    speed *= this.drSteer(a, Math.atan2(vx, vz), 3, dt, fleeing || speed > 3);
    a.x += vx * speed * dt; a.z += vz * speed * dt;
    this.herdWrites(a, P, speed, dt);
    return speed;
  }
  // What a member writes on the land (the host's): grazing takes forage at its intake, walking lays trail every ~10 m;
  // and its thirst: hours since it drank, back to 0 at the water.
  herdWrites(a, P, speed, dt) {
    const F = this.fields; if (!F) return;
    a.th = (a.th || 0) + dt / 3600;
    if (a.th > 0.5 && F.water(a.x, -a.z) < 18) a.th = 0;   // drinks
    if (this.mirror) return;
    if (speed < 0.2 && a.state === D_GRAZE && a.pose < 0.3) {
      a.bite = (a.bite || 0) + P.intake * Math.pow((SPECIES[a.sp].mass_kg || 150) / 500, 0.75) * dt;
      if (a.bite >= 1) { F.graze(a.x, -a.z, Math.floor(a.bite)); a.bite -= Math.floor(a.bite); }
    } else if (speed > 0.5) {
      a.trl = (a.trl || 0) + speed * dt;
      if (a.trl >= 10) { a.trl = 0; F.walk(a.x, -a.z); }
    }
  }
  drUpdate(a, dt, px = 1e7, py = 1e7, pz = 1e7) {
    const r = a.rng, g = a.group, H = this.heights, hr = this.hour;
    // the player: alert (head up, standing) when noticed within ALERT_MAX; off at a trot when within DEER_FLEE and
    // noticed, or alarmed by a call: the leader takes the herd 80-120 m the other way (the pilot's point, if piloted).
    // The player or an AI hunter of deer, whichever is the threat (threat()).
    const T = this.threat(BASE[a.sp], a, a.x, a.y, a.z, px, py, pz), tn = T.n; px = T.x; py = T.y; pz = T.z;
    const dh = Math.hypot(a.x - px, a.z - pz), low = py - a.y < 30, alertNow = low && this.alert(BASE[a.sp], dh, tn);
    // any member that sees the danger starts the herd's flight there; the rest take it up as it reaches them (herdAlarm,
    // herdSteer: the alarm passes neighbour to neighbour, a wave through the herd rather than all at once)
    if (low && !g.pilot && !(a.alarmT > 0 && this.time >= a.alarmT) && this.danger(BASE[a.sp], a, dh, DEER_FLEE, tn)) this.herdAlarm(g, a, px, pz, r);
    const P = MOTION[a.mot || (a.mot = motionOf(a.sp))];
    if ((g.leader === a || !g.leader || g.leader.dead) && g.fleeT > 0) g.fleeT -= dt;
    if (!(g.fleeT > 0)) a.alarmT = 0;
    // the flight (herdSteer): the alarm has reached it and the threat, as it knows it, is within its stop distance; past
    // that it stops, and often turns to look back
    let fleeing = false;
    if (a.alarmT > 0 && this.time >= a.alarmT) {
      // it runs until it is stopR from the threat, and at least FLEE_ON m farther than it was when the alarm reached it
      if (a.stopAt === undefined) a.stopAt = Math.max(P.stopR, Math.hypot(a.x - a.ax, a.z - a.az) + FLEE_ON);
      if (Math.hypot(a.x - a.ax, a.z - a.az) < a.stopAt) { fleeing = true; g.fleeT = Math.max(g.fleeT || 0, 2); }
      else if (!a.looked) { a.looked = true; if (r() < P.look) a.lookT = 3 + r() * 6; }
    } else { a.looked = false; a.stopAt = undefined; }
    if (fleeing && a.pose > 0.3) a.pose = 0.3;   // up off its bed at once
    // the gallop: a fleeing animal with the threat within 40 m bounds off at a gallop, trotting again 2 s after it falls behind (the hunt's chase is decided in the first seconds)
    if (fleeing && dh < 40 && this.time - a.alarmT > 1) a.gallopT = Math.max(a.gallopT || 0, 2);   // the first second of a flight is a startled trot: the ambush's window
    if ((a.gallopT || 0) > 0) a.gallopT -= dt;
    if (g.leader === a) g.gallopT = a.gallopT || 0;   // (the hunt reads the herd's)
    // up at its own time: the herd's hours shifted by its own waking offset (herdRoles wkh), so a herd gets up over
    // twenty minutes and sets off on a quorum (herdSteer)
    const hw = ((hr - (a.wkh || 0)) % 24 + 24) % 24;
    const active = !!g.pilot || fleeing || alertNow || a.lookT > 0 || (ACT[a.sp] ? actAt(a.sp, hw) : hw < 9.5 || hw > 16.5);   // dawn and dusk; bedded through the middle of the day (a piloted, fleeing, alert or watchful animal is up); a tile's slot by its own day (ACT)
    a.t -= dt;
    let speed = 0;
    if (!active && REST_STAND.has(a.sp)) {   // resting on its feet (an elephant, a giraffe): still, head level
      a.state = D_GRAZE; a.pose = damp(a.pose, 0, 1.2, dt); a.flick = damp(a.flick, 0, 2, dt);
    } else if (!active) {
      a.state = D_BED; a.pose = damp(a.pose, 1, 0.8, dt); a.flick = damp(a.flick, 0, 2, dt);
    } else {
      a.pose = damp(a.pose, 0, 1.2, dt);
      if (a.pose > 0.3) { a.state = D_GRAZE; }
      else if (a.lookT > 0) {   // stopped after a flight: turned to look back at what it ran from
        a.lookT -= dt; a.state = D_GRAZE; a.wy = Math.atan2(a.ax - a.x, a.az - a.z);
        this.drSteer(a, a.wy, 3, dt, false, DEER_TURN.slow); a.flick = damp(a.flick, 0, 4, dt);
      }
      else speed = this.herdSteer(a, g, dt, r, fleeing);   // every member: its neighbours, its goals, its flight (herdSteer)
      if (a.state === D_GRAZE && speed === 0 && a.pose < 0.3 && !(a.lookT > 0)) {   // standing: steps round to face a threat it is alert to; grazing, now and then a new heading
        if (alertNow && Math.abs(wrapAngle(Math.atan2(px - a.x, pz - a.z) - a.yaw)) > DEER_TURN.face) a.wy = Math.atan2(px - a.x, pz - a.z);
        else if (!alertNow && a.wy !== a.wy && r() < dt * DEER_TURN.graze) a.wy = a.yaw + (r() - 0.5) * 2.4;
        if (a.wy === a.wy) { this.drSteer(a, a.wy, 3, dt, false, DEER_TURN.slow); if (Math.abs(wrapAngle(a.wy - a.yaw)) < 0.05) a.wy = NaN; }
      } else a.wy = NaN;
      a.flick = damp(a.flick, a.state === D_GRAZE && !alertNow ? 1 : 0, 2, dt);   // alert: head up
    }
    a.amp = damp(a.amp, speed > 0.05 ? 1 : 0, 5, dt); a.spd = speed;   // spd: the skinned deer's clip choice (driveClips)
    a.phase += dt * TAU * speed / 1.5;
    const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
    const hf = H.atXZ(a.x + sy * 0.6, a.z + cy * 0.6), hb = H.atXZ(a.x - sy * 0.6, a.z - cy * 0.6);
    a.pitch = -Math.atan2(hf - hb, 1.2) * 0.8;
    // bedded: the body drops by the drawn model's drop (doe 0.49 m, buck 0.515 m) or the procedural deer's 0.6 m
    a.y = Math.min(hf, hb) * 0.5 + H.atXZ(a.x, a.z) * 0.5 - this.drops[a.sp] * a.pose * a.size;
  }

  // ---- California quail ---------------------------------------------------------------------------
  // The covey is the unit: it forages in a loose knot, now and then runs across an opening in a
  // stream, and flushes all at once (staggered by a few tenths of a second) away from a threat: the
  // raven low overhead, a stooping hawk, or now and then nothing anyone can see.
  // ---- piloting a group (owner, 2026-10-27: "herd species piloted as a herd, a chaotic centre of gravity the animals
  // trend towards; when the user stops moving for too long the herd takes back over") -------------------------------
  // While the player is in a member of a deer herd, a quail covey or a turkey flock (groundControl.js herdDrive), the
  // group trends toward a point the player steers: pilot(g, x, z) every frame sets it. The herd's leader walks to it at
  // a trot when far behind and the rest follow in file as they do; the covey's and the flock's centre runs to it and the
  // members keep their slots round the centre. pilot(g, null) hands the group back to its own life where it stands (its
  // home moves there, so it does not walk back to the old one). A piloted herd is up and moving whatever the hour; a
  // piloted covey or flock is not flushed by the player among it, but keeps its own flushes and the roost.
  pilot(g, x, z) {
    if (!g) return;
    if (x == null) {
      if (g.pilot) { const L = g.leader; g.hx = g.x ?? L?.x ?? g.hx; g.hz = g.z ?? L?.z ?? g.hz; g.pilot = null; }
      return;
    }
    (g.pilot ||= { x: 0, z: 0 }).x = x; g.pilot.z = z;
  }
  groupRng(g, list) {
    // A group can lose its leader (member cap hit while placing, or a rebuild mid-season); adopt any member.
    if (!g.leader || !g.leader.rng) { g.leader = null; for (const a of list) if (a.group === g) { g.leader = a; break; } }
    return g.leader ? g.leader.rng : null;
  }
  coveyUpdate(g, dt, px, py, pz) {
    const s = g.sp ?? QU;   // California or mountain quail (the same machinery); HOH: the heron and the mergansers on the water (W)
    const r = this.groupRng(g, this.bySpecies[s]); if (!r) return;
    const H = this.heights, W = HOH[s]?.water ? HOH[s] : null, G = bg(s);
    g.t -= dt; g.cool -= dt;
    if (g.state !== G_SETTLE && (g.cool <= 0 || this.alarmed(g))) {   // an alarm call sends a settled covey to cover again
      // the player's low pass (48 m), or an AI hunter of quail on the ground within HUNT.quail m (threat())
      const gy = H.atXZ(g.x, g.z), T = this.threat(s, g, g.x, gy, g.z, px, py, pz), ai = T.who;
      const dx = T.x - g.x, dz = T.z - g.z;
      const d = Math.hypot(dx, dz), al = this.alarmed(g);
      if (!g.pilot && ((d < Math.min((ai ? HUNT.quail : W ? W.flush : 48) * G.flushR, T.n) && T.y - gy < 42) || (al && d < ALARM_REACT_R))) {
        this.flushCovey(g, T.x, T.z, al ? 'alarm' : !ai ? 'raven' : ID[ai.sp] === HK ? 'hawk' : ID[ai.sp] === RV ? 'raven' : 'hunter'); return;
      }
      if (g.cool <= 0 && r() < dt / 160) { const ang = r() * TAU; this.flushCovey(g, g.x + Math.cos(ang) * 30, g.z + Math.sin(ang) * 30, 'self'); return; }
    }
    if (g.pilot && g.state !== G_SETTLE) {   // piloted: the knot runs to the player's point and forages there (pilot above)
      const ex = g.pilot.x - g.x, ez = g.pilot.z - g.z, d = Math.hypot(ex, ez);
      if (d > 2.5) { g.tx = g.pilot.x; g.tz = g.pilot.z; g.dx = ex / d; g.dz = ez / d; g.speed = Math.min(3.6, 1.4 + d * 0.3) * G.speed; g.state = G_RUN; }
      else if (g.state === G_RUN) { g.state = G_FORAGE; g.t = 8 + r() * 10; }
    }
    if (g.state === G_FORAGE) {
      if (g.t <= 0 && W) {   // the heron stalks a few metres along the shallows; the mergansers swim on 10-40 m (back toward home when strayed)
        const hx = g.hx - g.x, hz = g.hz - g.z, far = Math.hypot(hx, hz) > 120;
        const w = this.waterSpot(far ? g.hx : g.x, far ? g.hz : g.z, W.edge ? 2 : 10, W.edge ? 10 : 40, W.depth[0], W.depth[1], r);
        if (w) { const ex = w.x - g.x, ez = w.z - g.z, L = Math.hypot(ex, ez) || 1; g.tx = w.x; g.tz = w.z; g.dx = ex / L; g.dz = ez / L; g.speed = W.walk * (0.7 + 0.6 * r()); g.state = G_RUN; }
        else g.t = 5 + r() * 10;
      } else if (g.t <= 0) {   // run across an opening: 15-40 m, back toward home when strayed
        const hx = g.hx - g.x, hz = g.hz - g.z, hd = Math.hypot(hx, hz);
        let ang = r() * TAU; if (hd > 45) ang = Math.atan2(hz, hx) + (r() - 0.5);
        const d = 15 + r() * 25;
        g.tx = g.x + Math.cos(ang) * d; g.tz = g.z + Math.sin(ang) * d; g.dx = Math.cos(ang); g.dz = Math.sin(ang);
        g.speed = (2.4 + r() * 1.2) * G.speed; g.state = G_RUN;
      }
    } else if (g.state === G_RUN) {
      const ex = g.tx - g.x, ez = g.tz - g.z, d = Math.hypot(ex, ez), step = g.speed * dt;
      if (d <= step) { g.x = g.tx; g.z = g.tz; g.state = G_FORAGE; g.t = W?.edge ? 20 + r() * 60 : 15 + r() * 35; }
      else { g.x += ex / d * step; g.z += ez / d * step; }
    } else if (g.t <= 0) { g.state = G_FORAGE; g.t = 20 + r() * 30; }   // G_SETTLE: everyone down, regrouping
  }
  flushCovey(g, fx, fz, cause = 'raven') {
    if (g.state === G_SETTLE) return;
    const s = g.sp ?? QU, list = this.bySpecies[s];
    const r = this.groupRng(g, list); if (!r) return;
    let n = 0; for (const a of list) if (a.group === g) n++;
    if (n && !FLIGHTLESS.has(s)) this.emit(HOH[s] ? 'waterFlush' : 'flush', { group: ID[s] === QU ? g : null, covey: g, species: SPECIES[s].code, x: g.x, y: this.heights.atXZ(g.x, g.z), z: g.z, n, cause });   // (the water birds: no quail whirr in sound.js)
    let ang = Math.atan2(g.z - fz, g.x - fx) + (r() - 0.5) * 0.8;   // away from the threat
    const W = HOH[s]?.water ? HOH[s] : null, d = W ? W.fly[0] + r() * (W.fly[1] - W.fly[0]) : 35 + r() * 40;
    let lx = g.x + Math.cos(ang) * d, lz = g.z + Math.sin(ang) * d;
    if (W) {   // the heron and the mergansers: up or down the river to water away from the threat (the best of a few tries)
      let best = -Infinity;
      for (let k = 0; k < 10; k++) {
        const a2 = ang + (r() - 0.5) * 2.2, d2 = W.fly[0] + r() * (W.fly[1] - W.fly[0]), x2 = g.x + Math.cos(a2) * d2, z2 = g.z + Math.sin(a2) * d2;
        const D = waterDepthAt(x2, -z2); if (D < W.depth[0] || D > W.depth[1]) continue;
        const sc = Math.hypot(x2 - fx, z2 - fz) / 100 + r() * 0.3; if (sc > best) { best = sc; lx = x2; lz = z2; }
      }
      if (best === -Infinity) { lx = g.hx; lz = g.hz; }   // nowhere else: back to its home water
    } else if (ID[s] === MQ) {   // the mountain quail: downhill if it can, into brush (chaparral best, then forest understory and streamside)
      const hab = this.tile.habitat, H = this.heights;
      let best = -Infinity;
      for (let k = 0; k < 6; k++) {
        const a2 = ang + (k - 2.5) * 0.3, x2 = g.x + Math.cos(a2) * d, z2 = g.z + Math.sin(a2) * d, c = hab.at(x2, -z2);
        const sc = (c === 4 ? 2 : c === 2 || c === 3 || c === 6 ? 1 : 0) + (H.atXZ(g.x, g.z) - H.atXZ(x2, z2)) / 20 + r() * 0.3;
        if (sc > best) { best = sc; lx = x2; lz = z2; }
      }
    } else { const o = this.nearestOak(lx, lz, 30); if (o) { lx = o.x + (lx - o.x) * 0.3; lz = o.z + (lz - o.z) * 0.3; } }   // into cover
    if (FLIGHTLESS.has(s)) {   // flightless (FLIGHTLESS): the covey runs there on the ground at its cruise, in a stream, and soon runs on if still pressed
      const ex = lx - g.x, ez = lz - g.z, L = Math.hypot(ex, ez) || 1, G = bg(s);
      g.tx = lx; g.tz = lz; g.dx = ex / L; g.dz = ez / L; g.speed = G.cruise || 3.6 * G.speed; g.state = G_RUN; g.cool = 3 + r() * 3;
      return;
    }
    g.x = lx; g.z = lz; g.state = G_SETTLE; g.t = 9; g.cool = 40 + r() * 40;
    for (const a of list) if (a.group === g) {
      a.state = Q_WAIT; a.wait = a.rank * 0.04 + r() * 0.45;
      a.tx = lx + a.ox * (W ? 1 : 2.2) + (r() - 0.5) * (W ? 1.5 : 5); a.tz = lz + a.oz * (W ? 1 : 2.2) + (r() - 0.5) * (W ? 1.5 : 5);
    }
  }
  quUpdate(a, dt) {
    const r = a.rng, g = a.group, H = this.heights, W = HOH[a.sp]?.water ? HOH[a.sp] : null;
    a.t -= dt;
    if (a.state === Q_WAIT || a.state === Q_FLY || a.state === Q_DIVE) { a.turnC = null; a.yP = a.yaw; a.tq = 0; a.wr = 0; a.e2 = damp(a.e2 || 0, 0, 8, dt); }   // off the ground: no stepping turn
    if (a.state === Q_DIVE) {   // a merganser under the water after fish (out of sight), up again a few metres on
      a.vis = a.vis < 0.03 ? 0 : damp(a.vis, 0, 12, dt); a.amp = 0;
      if (a.t <= 0) { a.state = Q_FORAGE; a.t = 2 + r() * 4; a.ox += (r() - 0.5) * 4; a.oz += (r() - 0.5) * 4; a.x = g.x + a.ox; a.z = g.z + a.oz; a.y = this.surfAt(a.x, a.z); }
      return;
    }
    if (a.state === Q_WAIT) {   // crouch, then go
      a.wait -= dt; a.amp = damp(a.amp, 0, 10, dt); if (W) a.vis = damp(a.vis, 1, 8, dt);
      if (a.wait <= 0) {
        a.sx = a.x; a.sy = a.y; a.sz = a.z; a.ty = W ? this.surfAt(a.tx, a.tz) : H.atXZ(a.tx, a.tz);
        const d = Math.hypot(a.tx - a.sx, a.tz - a.sz);
        a.dur = Math.max(1.5, d / (W ? W.flyV : 13)); a.peak = W ? W.peak[0] + r() * (W.peak[1] - W.peak[0]) : 2.5 + r() * 3 + d * 0.03; a.u = 0; a.state = Q_FLY; a.air = 1;
      }
      return;
    }
    if (a.state === Q_FLY) {
      a.u = Math.min(1, a.u + dt / a.dur);
      const u = a.u, ox = a.x, oy = a.y, oz = a.z;
      a.x = a.sx + (a.tx - a.sx) * u; a.z = a.sz + (a.tz - a.sz) * u;
      // up steeply on whirring wings, then a long flat glide down into cover
      const rise = u < 0.25 ? Math.sin(u / 0.25 * Math.PI / 2) : 1 - Math.pow((u - 0.25) / 0.75, 2.2);
      a.y = Math.max(H.atXZ(a.x, a.z) + 0.15, a.sy + (a.ty - a.sy) * u + a.peak * rise);
      const whirr = W ? (W.edge ? u < 0.3 || u > 0.9 || Math.sin(u * 40) > -0.2 : u < 0.97) : u < 0.5 || u > 0.93;   // the heron's slow beats and glides; the mergansers beat all the way
      a.amp = damp(a.amp, whirr ? 1 : 0, W ? 8 : 25, dt); a.pose = damp(a.pose, 0, 20, dt);
      if (whirr) a.phase += dt * TAU * (HOH[a.sp]?.beat ?? 19); else a.phase = damp(a.phase, Math.round(a.phase / TAU) * TAU + 0.6, 8, dt);
      const vx = a.x - ox, vy = a.y - oy, vz = a.z - oz, vh = Math.hypot(vx, vz);
      if (vh > 1e-5) a.yaw = Math.atan2(vx, vz);
      a.pitch = -Math.atan2(vy, vh + 1e-5) * 0.6;
      if (u >= 1) {
        a.state = Q_FORAGE; a.air = 0; a.t = 1 + r() * 3; a.pitch = 0;
        a.ox = a.x - g.x; a.oz = a.z - g.z;   // landed scattered; drift back into a knot
      }
      return;
    }
    // Q_FORAGE: keep to a slot around the covey centre (or a place in the stream while it runs); a stand-in's speeds and
    // leg cycles by its gait over the kin's (BGAIT)
    a.air = 0;
    const G = bg(a.sp);
    let tx, tz;
    if (g.state === G_RUN) {
      const back = a.rank * 0.75 * Math.max(1, G.stride), side = a.oz * 0.35;
      tx = g.x - g.dx * back - g.dz * side; tz = g.z - g.dz * back + g.dx * side;
    } else {
      if (g.state === G_FORAGE) { const k = Math.min(1, dt * 0.15); a.ox -= a.ox * k * (Math.abs(a.ox) > 3 ? 1 : 0); a.oz -= a.oz * k * (Math.abs(a.oz) > 3 ? 1 : 0); }
      if (a.t <= 0) { a.t = 1.5 + r() * 4; a.ox += (r() - 0.5) * 1.2; a.oz += (r() - 0.5) * 1.2; }
      tx = g.x + a.ox; tz = g.z + a.oz;
    }
    const ex = tx - a.x, ez = tz - a.z, d = Math.hypot(ex, ez);
    let speed = 0;
    const BT = PART_TURN.bird;
    if (d > 0.25) {   // turned at the small bodies' rates (PART_TURN.bird), on the spot first when well off its way
      const fast = g.state === G_RUN;
      speed = Math.min(g.state === G_RUN ? (BGAIT[a.sp] ? Math.max(4.5 * G.speed, g.speed * 1.3) : 4.5) : 3 * G.speed, d * 2.5) * this.drSteer(a, Math.atan2(ex, ez), 10, dt, fast, fast ? BT.fast : BT.w);
      a.x += ex / d * speed * dt; a.z += ez / d * speed * dt;
    } else if (W?.dive && r() < dt * 0.06) { a.state = Q_DIVE; a.t = 8 + r() * 14; return; }   // a merganser dives
    else if (r() < dt * (W?.edge ? 0.12 : W ? 0.5 : 1.5)) { a.flickV = 1; a.eatK = EAT_PECK; }   // peck: the bill to the seed on the ground (the heron's strike, rarer; a merganser's dip)
    // standing and turning: walking in place in short steps, the head leading the turn (PART_TURN.bird; aAnim2.z)
    const tA = this.turnStep(a, dt, BT, speed < 0.05, (ID[a.sp] === MQ ? 0.11 : W?.edge ? 0.3 : W ? 0.18 : 0.1) * a.size * G.stride, (W?.edge ? 0.5 : 0.14) * G.stride);
    if (!tA) { a.amp = damp(a.amp, speed > 0.1 ? 1 : 0, 12, dt); a.phase += dt * TAU * speed / ((W?.edge ? 0.5 : W ? 0.25 : 0.14) * G.stride); }
    a.pose = damp(a.pose, 1, 10, dt);
    a.e2 = damp(a.e2 || 0, Math.max(-BT.leadMax, Math.min(BT.leadMax, a.wr * BT.lead)), 10, dt);
    a.spd = speed;
    a.pitch = damp(a.pitch, 0, 8, dt);
    if (W) { a.vis = damp(a.vis, 1, 6, dt); a.y = W.edge ? H.atXZ(a.x, a.z) : this.surfAt(a.x, a.z) + 0.01 * Math.sin(this.time * 1.3 + a.rank); }   // the heron stands on the stream bed (the shallows to its shanks), the mergansers ride the water
    else a.y = H.atXZ(a.x, a.z);
  }

  // ---- California scrub-jay -----------------------------------------------------------------------
  // A family group moves through the oaks together: the leader flies to a tree 20-90 m off (or drops
  // to the ground under one to forage and, in fall, to bury acorns), the others follow one by one.
  // The Steller's jay does the same in the pines (stellerSpot), and between moves works up its tree in short hops
  // from branch to branch (jayFly with hop > 0), then glides down to the next tree with the group.
  jaySpot(a, o, ground, hop = 0) {
    if (o.conifer) return this.stellerSpot(a, o, ground, hop);
    const r = a.rng, ang = r() * TAU;
    if (ground) {
      const d = (1.5 + r() * 4) * o.scale;
      a.tx = o.x + Math.cos(ang) * d; a.tz = o.z + Math.sin(ang) * d; a.ty = this.heights.atXZ(a.tx, a.tz);
    } else {
      const d = r() * 1.6 * o.scale;
      a.tx = o.x + Math.cos(ang) * d; a.tz = o.z + Math.sin(ang) * d; a.ty = o.y + treeHeight(o) * (0.86 + 0.1 * r());
    }
    a.next = ground ? J_GROUND : J_PERCH;
  }
  // A branch in a pine's crown: out along a limb (30-80 % of the crown's radius at that height), on the side
  // facing a random direction; hop > 0 climbs that much (fraction of the height) above the present perch.
  stellerSpot(a, o, ground, hop) {
    const r = a.rng, H = o.height, J = HOH[a.sp];   // J: the Hoh birds' perch heights (HOH)
    const ang = hop ? Math.atan2(a.z - o.z, a.x - o.x) + (r() - 0.5) * 1.2 : r() * TAU;   // a hop stays on the same side of the trunk
    if (ground && J?.water) {   // the kingfisher's dive: to the water within 15 m of its tree, at the surface
      const w = this.waterSpot(o.x, o.z, 2, 15, 0.12, 9, r) || { x: o.x + Math.cos(ang) * 3, z: o.z + Math.sin(ang) * 3 };
      a.tx = w.x; a.tz = w.z; a.ty = this.surfAt(a.tx, a.tz) - 0.05;
    } else if (ground) {
      const d = 1 + r() * Math.max(1.5, 0.12 * H);
      a.tx = o.x + Math.cos(ang) * d; a.tz = o.z + Math.sin(ang) * d; a.ty = this.heights.atXZ(a.tx, a.tz);
    } else {
      const lo = J ? J.h[0] : o.sp === 'pinus_sabiniana' ? 0.3 : 0.45, span = J ? J.h[1] : 0.25;
      const h = hop ? Math.min(J ? lo + span : 0.9, a.hFrac + hop) : lo + r() * span; a.hFrac = h;
      // the hairy woodpecker (J.trunk) clings to the bark itself: at the trunk's radius there, facing it (a.face, J_PERCH)
      const d = J?.trunk ? (o.trunkR || 0.3) * Math.max(0.3, 1 - h) + 0.04 : H * crownR(o.sp, h) * (0.3 + 0.5 * r());
      a.tx = o.x + Math.cos(ang) * d; a.tz = o.z + Math.sin(ang) * d; a.ty = o.y + H * h;
      if (J?.trunk) a.face = Math.atan2(o.x - a.tx, o.z - a.tz);
    }
    a.next = ground ? J_GROUND : J_PERCH;
  }
  jayFly(a, o, ground, hop = 0) {
    a.sx = a.x; a.sy = a.y; a.sz = a.z; a.tree = o;
    this.jaySpot(a, o, ground, hop);
    const d = Math.hypot(a.tx - a.sx, a.tz - a.sz);
    a.dur = hop ? Math.min(0.9, 0.3 + Math.hypot(d, a.ty - a.sy) / 10) : Math.max(0.8, d / 9); a.u = 0; a.state = J_FLY; a.air = 1;
    if (hop) { a.peak = -0.3; return; }   // a short bound up to the next branch
    // a drop from the perch, low across the gap, and a swoop up into the next crown
    a.peak = ground ? -Math.min(2, d * 0.1) : Math.min(0.4 * Math.max(0, Math.min(a.sy, a.ty) - this.heights.atXZ((a.sx + a.tx) / 2, (a.sz + a.tz) / 2) - 2), d * 0.25);
  }
  sjUpdate(a, dt, px, py, pz) {
    const r = a.rng, g = a.group, H = this.heights;
    a.t -= dt;
    if (a.fleeOak) this.fleeing(a);
    if (a.state === J_FLY) {
      a.u = Math.min(1, a.u + dt / a.dur);
      const u = a.u, ox = a.x, oy = a.y, oz = a.z;
      const e = u * u * (3 - 2 * u);
      a.x = a.sx + (a.tx - a.sx) * u; a.z = a.sz + (a.tz - a.sz) * u;
      a.y = Math.max(H.atXZ(a.x, a.z) + 0.8 * (1 - (u > 0.9 && a.next === J_GROUND ? (u - 0.9) * 10 : 0)), a.sy + (a.ty - a.sy) * e - a.peak * Math.sin(Math.PI * u));
      const glide = u > 0.78 || Math.sin(this.time * TAU * 1.6 + a.phase * 0.05) < -0.45;   // rowing beats with short glides; glide in
      a.amp = damp(a.amp, glide ? 0 : 1, 18, dt); a.pose = damp(a.pose, 0, 14, dt);
      if (!glide) a.phase += dt * TAU * (HOH[a.sp]?.beat ?? 11);
      const vx = a.x - ox, vy = a.y - oy, vz = a.z - oz, vh = Math.hypot(vx, vz);
      if (vh > 1e-5) a.yaw = Math.atan2(vx, vz);
      a.pitch = -Math.atan2(vy, vh + 1e-5) * 0.7 + (UPRIGHT.has(a.sp) ? 0.9 * Math.min(1, u * 6, (1 - u) * 6) : 0);   // the upright owl and kingfisher lie level to fly
      if (u >= 1) {
        a.state = a.next; a.air = 0; a.t = 3 + r() * 8; a.pitch = 0;
        if (a.state === J_RAID) { a.t = 1.4 + r() * 0.8; a.wait = 6; a.yaw = a.face + Math.PI; }   // v4: at a granary hole
      }
      return;
    }
    a.air = 0;
    if (a.state === J_RAID) {   // v4: clinging at a granary hole, working an acorn out
      a.amp = damp(a.amp, 0, 10, dt); a.pose = damp(a.pose, 1, 8, dt); a.pitch = damp(a.pitch, -1.1, 8, dt); a.yaw = a.face + Math.PI;
      if (r() < dt * 4) a.flickV = 1;
      this.raidStep(a, dt, () => this.jayFlee(a));
      return;
    }
    a.amp = damp(a.amp, 0, 10, dt); a.pose = damp(a.pose, 1, 8, dt);
    const J = HOH[a.sp];
    if (J?.water && a.state === J_GROUND) {   // the kingfisher in the water after its dive: a moment under, then back up to a perch
      a.y = this.surfAt(a.x, a.z) - 0.04; a.pitch = damp(a.pitch, 0.6, 8, dt);
      if (a.t > 1.2) a.t = 0.5 + r() * 0.5;
      if (a.t <= 0) { this.jayFly(a, a.tree, false); this.emit('kingfisherDive', { animal: a, x: a.x, y: a.y, z: a.z }); }
      return;
    }
    if (a.state === J_PERCH) {
      if (J?.trunk) { a.pitch = damp(a.pitch, CLING_PITCH, 8, dt); a.yaw = a.face ?? a.yaw; if (r() < dt * 2.5) a.flickV = 1; }   // clinging, the bill at the bark (drumming, probing)
      else { a.pitch = damp(a.pitch, UPRIGHT.has(a.sp) ? 0 : -0.2, 5, dt); if (r() < dt * (J ? 0.25 : 0.6)) a.flickV = 1; if (r() < dt * (J?.night ? 0.12 : 0.3)) a.yaw += (r() - 0.5) * 2; }
      if (a.tree?.conifer && (J ? J.hop > 0 && a.hFrac < J.h[0] + J.h[1] : a.hFrac < 0.84) && a.moveSeen === g.move && r() < dt * 0.08) { this.jayFly(a, a.tree, false, J ? J.hop * (1 + r()) : 0.05 + 0.07 * r()); return; }
      if (a.carry && (a.eatT += dt) > 5) a.carry = 0;   // v4: a stolen acorn, eaten on the perch
      if (!a.carry && this.time > a.offT && r() < dt * (RAID_ODDS.jay[this.season] || 0) && this.gameOn(a)) {   // v4: a raid on a granary
        const o = this.granaryNear(a.x, a.z, 50); if (o) { this.jayRaid(a, o); return; }
      }
    }
    else {   // J_GROUND: hops, probes and (in fall) pushes acorns into the ground
      a.pitch = damp(a.pitch, 0, 6, dt);
      if (a.hopU < 1) {   // a two-footed hop: a low arc over 0.16 s, tail flicked up on landing
        a.hopU = Math.min(1, a.hopU + dt / 0.16); const k = a.hopU;
        a.x = a.hopX + a.hopDX * k; a.z = a.hopZ + a.hopDZ * k;
        a.y = H.atXZ(a.x, a.z) + Math.sin(Math.PI * k) * a.hopH;
        if (a.hopU >= 1) a.e1 = 1;
      } else {
        if (r() < dt * (this.season === 'fall' ? 1.4 : 0.8)) { a.flickV = 1; a.eatK = EAT_PECK; }   // probing, or pushing an acorn in: the bill in the ground
        if (r() < dt * 0.04 && this.gameOn(a)) this.jayDig(a);               // v4: someone's buried acorn, dug up and eaten
        if (r() < dt * 0.5) {
          const h = 0.3 + r() * 0.4; a.yaw += (r() - 0.5) * 1.5;
          a.hopX = a.x; a.hopZ = a.z; a.hopDX = Math.sin(a.yaw) * h; a.hopDZ = Math.cos(a.yaw) * h; a.hopH = 0.03 + h * 0.1; a.hopU = 0;
        }
        a.y = H.atXZ(a.x, a.z);
      }
    }
    const FL = J ? J.flush : 10, dx = a.x - px, dy = a.y - py, dz = a.z - pz, flush = dx * dx + dy * dy + dz * dz < FL * FL;
    if (g.leader === a) {
      g.t -= dt;
      // the barred owl sits out the day on its roost (only a close player moves it) and hunts from perch to perch by night
      if (J?.night && atmo.sunDir.value.y > 0.05 && !flush) g.t = Math.max(g.t, 5);
      if (g.t <= 0 || flush) {   // the group moves on
        const ground = !flush && r() < (J ? J.ground : this.season === 'fall' ? 0.4 : 0.25);
        const o = ground && r() < (J?.water ? 1 : 0.5) ? g.tree : J?.water ? (this.waterTree(g.home.x, g.home.z, 120, r) || g.home)
          : g.home.conifer ? (this.ringConifer(g.home.x, g.home.z, 0, J ? 60 : 90, r, g.tree) || g.home)
          : (this.ringOak(g.home.x, g.home.z, 0, 90, r, false, g.tree) || g.home);
        g.tree = o; g.ground = ground; g.move++; g.t = J ? J.move[0] + r() * (J.move[1] - J.move[0]) : 8 + r() * 22;
        a.moveSeen = g.move; this.jayFly(a, o, ground);
      }
    } else if (a.moveSeen !== g.move) {   // follow, one after another
      if (a.wait <= 0) a.wait = 0.4 + a.rank * 0.7 + r() * 1.5;
      a.wait -= dt;
      if (a.wait <= 0 || flush) { a.moveSeen = g.move; a.wait = 0; this.jayFly(a, g.tree, g.ground); }
    }
  }

  // ---- soarers: red-tailed hawk, turkey vulture ---------------------------------------------------
  soarStart(a, cx, cz, R, alt, dir, th, state) {
    a.cx = cx; a.cz = cz; a.R = R; a.alt = alt; a.dir = dir; a.th = th; a.state = state; a.air = 1;
    a.t = state === H_SOAR ? 30 + a.rng() * 60 : 40 + a.rng() * 60; a.V = state === H_SOAR ? 9 : 9.5;
    a.x = cx + R * Math.cos(th); a.z = cz + R * Math.sin(th); a.y = this.heights.atXZ(cx, cz) + alt;
    a.rock = a.rng() * 100;
  }
  // One step around the circle; returns the bank angle for it.
  circle(a, dt, floor) {
    const H = this.heights;
    a.th += a.dir * a.V / a.R * dt;
    a.x = a.cx + a.R * Math.cos(a.th); a.z = a.cz + a.R * Math.sin(a.th);
    const gy = H.atXZ(a.cx, a.cz) + a.alt + 6 * Math.sin(a.th * 0.5 + a.phase);
    a.y = damp(a.y, Math.max(gy, H.atXZ(a.x, a.z) + floor), 0.12, dt);   // a thermal: slow rises, never into the hill
    a.yaw = Math.atan2(-Math.sin(a.th) * a.dir, Math.cos(a.th) * a.dir);
    return a.dir * Math.atan(a.V * a.V / (9.8 * a.R)) * 1.3;   // same sense as the raven's: right turn, left wing up
  }
  // Re-centre the circle on the bird's present heading so a new one starts where it is (no jump).
  joinCircle(a, R, dir) {
    a.R = R; a.dir = dir; a.th = dir > 0 ? -a.yaw : Math.PI - a.yaw;
    a.cx = a.x - R * Math.cos(a.th); a.cz = a.z - R * Math.sin(a.th);
  }
  hkUpdate(a, dt) {
    const r = a.rng, H = this.heights; a.t -= dt; a.flapT -= dt; a.air = 1;
    if (a.state === H_SOAR) {
      const hx = a.hx - a.cx, hz = a.hz - a.cz, hd = Math.hypot(hx, hz);
      a.cx += (0.5 + (hd > 200 ? hx / hd * 1.2 : 0)) * dt; a.cz += (0.25 + (hd > 200 ? hz / hd * 1.2 : 0)) * dt;
      const bank = this.circle(a, dt, 40);
      a.roll = damp(a.roll, bank, 1.5, dt); a.pitch = damp(a.pitch, 0, 2, dt);
      const low = a.y < H.atXZ(a.cx, a.cz) + a.alt - 40;   // working up out of a stoop: flap now and then
      if (a.flapT <= 0 && r() < dt * (low ? 0.4 : 0.04)) a.flapT = 0.8 + r();
      a.amp = damp(a.amp, a.flapT > 0 ? 1 : 0, 6, dt); a.pose = damp(a.pose, 0, 3, dt);
      if (a.flapT > 0) a.phase += dt * TAU * 2.4; else a.phase = damp(a.phase, Math.round(a.phase / Math.PI) * Math.PI, 3, dt);
      if (a.t <= 0) {   // stoop: at a covey in reach (if this observer sees quail), else at open ground below
        let tx = 0, tz = 0, cov = null, bd = 230 * 230;
        for (const [k, list] of [[QU, this.coveys], [MQ, this.mcoveys]]) if (this.meshes[k].visible)
          for (const g of list) { const dx = g.x - a.x, dz = g.z - a.z, d2 = dx * dx + dz * dz; if (d2 < bd && g.state !== G_SETTLE) { bd = d2; cov = g; } }
        // now and then a vole or a ground squirrel below instead, when nearer (HUNT.hawk; they react to it as a threat)
        let prey = null;
        if (r() < HUNT.hawk) { prey = this.huntTarget(a, Math.sqrt(bd), [VO, GS, RB, JR, LZ]); if (prey) cov = null; }
        if (prey) { tx = prey.x; tz = prey.z; }
        else if (cov) { tx = cov.x; tz = cov.z; }
        else { const ang = r() * TAU, d = 30 + r() * 90; tx = a.x + Math.cos(ang) * d; tz = a.z + Math.sin(ang) * d; }
        if (cov || prey || this.openness(tx, tz) > 0.5) this.hkStoop(a, tx, tz, cov, prey);
        else a.t = 15 + r() * 30;
      }
    } else if (a.state === H_STOOP) {
      a.u = Math.min(1, a.u + dt / a.dur);
      const u = a.u, ox = a.x, oy = a.y, oz = a.z, e = u * u * (1.6 - 0.6 * u);   // tips over slowly, then falls fast
      const prey = a.prey && this.alive(a.prey) && !a.prey.dead ? a.prey : null;
      if (prey && u > 0.5) { a.tx = prey.x; a.tz = prey.z; a.ty = H.atXZ(prey.x, prey.z) + HUNT.hawkOver; }   // the last half tracks the prey
      a.x = a.sx + (a.tx - a.sx) * e; a.z = a.sz + (a.tz - a.sz) * e; a.y = a.sy + (a.ty - a.sy) * e;
      const vx = a.x - ox, vy = a.y - oy, vz = a.z - oz, vh = Math.hypot(vx, vz);
      if (vh > 1e-5) a.yaw = Math.atan2(vx, vz);
      // the brake (HUNT.hawkBrake): the last moments at prey, the body pitched up, the wings thrown open and the tail fanned
      // (extra: a.brake), the feet swung forward to grab
      a.brake = a.prey && (1 - u) * a.dur < HUNT.hawkBrake ? 1 : 0;
      a.pitch = damp(a.pitch, a.brake ? -0.45 : -Math.atan2(vy, vh + 1e-5) * 0.9, a.brake ? 12 : 4, dt); a.roll = damp(a.roll, 0, 4, dt);
      a.amp = damp(a.amp, 0, 6, dt); a.pose = damp(a.pose, a.brake ? 0 : u > 0.15 ? 0.75 : 0.2, a.brake ? 14 : 3, dt);   // wings swept back, then flared
      if (u > 0.9 && a.group) { this.flushCovey(a.group, a.x, a.z, 'hawk'); a.group = null; }
      if (u >= 1) {   // the grab: the kill within reach (the talons), then the mantle on the ground; else pull up out of it
        const d = prey ? Math.hypot(prey.x - a.x, prey.z - a.z) : Infinity;
        if (!(prey && d < (this.reach?.[HK] ?? CARRION.reach[HK]) && KILLABLE.has(prey.sp) && (a.sure || r() < HUNT.hawkCatch) && this.hkGrab(a, prey))) {
          a.state = H_PULL; a.t = 2.5; a.speed = 18; a.brake = 0; a.prey = null; a.sure = false;
        }
      }
    } else if (a.state === H_MANTLE) {   // on the ground over its kill: wings half spread and drooped round it, the tail fanned, the head down and tearing at it
      a.air = 0; a.brake = 2; a.y = H.atXZ(a.x, a.z) + 0.25;
      a.pitch = damp(a.pitch, 0.05, 6, dt); a.roll = damp(a.roll, 0, 6, dt); a.amp = damp(a.amp, 0, 8, dt);
      a.pose = damp(a.pose, 0.45, 6, dt); a.flick = 0.85 + 0.15 * Math.sin(this.time * 3.5 + a.rock);
      if (a.t <= 0) { a.state = H_PULL; a.t = 3; a.speed = 6; a.air = 1; a.brake = 0; a.y += 0.3; }
    } else {   // H_PULL: wings open, flap up out of the dive, then rejoin a circle and climb in it
      a.speed = damp(a.speed, 9, 0.8, dt);
      a.x += Math.sin(a.yaw) * a.speed * dt; a.z += Math.cos(a.yaw) * a.speed * dt;
      a.y = Math.max(a.y + 3.5 * dt, H.atXZ(a.x, a.z) + 2);
      a.pitch = damp(a.pitch, 0.35, 3, dt); a.pose = damp(a.pose, 0, 6, dt); a.amp = damp(a.amp, 1, 6, dt); a.phase += dt * TAU * 3;
      if (a.t <= 0) {
        this.joinCircle(a, 40 + r() * 45, r() < 0.5 ? 1 : -1);
        a.alt = 100 + r() * 150; a.state = H_SOAR; a.t = 50 + r() * 70;
      }
    }
  }
  // The talons close on prey: the kill, then the hawk on the ground over it (H_MANTLE). False when the prey cannot die.
  hkGrab(a, prey) {
    if (!this.kill(prey, a)) return false;
    const r = a.rng;
    a.state = H_MANTLE; a.t = HUNT.mantleT[0] + r() * (HUNT.mantleT[1] - HUNT.mantleT[0]);
    a.x = prey.x; a.z = prey.z; a.y = this.heights.atXZ(a.x, a.z) + 0.25; a.air = 0; a.speed = 0; a.prey = null; a.sure = false;
    this.lastHawkKill = { id: a.id, prey: SPECIES[prey.sp].code, t: this.time };
    return true;
  }
  // A hawk tips into a stoop at (tx, tz): at a covey (cov), at prey (a vole, rabbit, jackrabbit or lizard: the catch,
  // HUNT.hawkBrake and on), or at open ground. The stoop ends hawkOver m over prey, 2.5 m over anything else.
  hkStoop(a, tx, tz, cov = null, prey = null) {
    const H = this.heights;
    a.group = cov; a.prey = prey; a.brake = 0; a.sx = a.x; a.sy = a.y; a.sz = a.z; a.tx = tx; a.tz = tz; a.ty = H.atXZ(tx, tz) + (prey ? HUNT.hawkOver : 2.5);
    a.dur = Math.hypot(a.tx - a.sx, a.ty - a.sy, a.tz - a.sz) / 24 + 0.8; a.u = 0; a.state = H_STOOP;
    if (prey) this.lastStoop = { id: a.id, prey: SPECIES[prey.sp].code, t: this.time };
    this.emit('stoop', { animal: a, x: a.x, y: a.y, z: a.z, target: cov || prey });
  }
  // One hunt started on purpose (the first session, firstSession.js): a red-tail put `off` m from (x, z) and `up` m over the
  // ground there and tipped into a stoop at that point, with no prey (it pulls up `over` m over it); stoopAim moves the
  // point while it falls. Null on a mirror page, or where no hawk lives. stoopTake ends it as a catch: `prey` (an animal
  // of this world: the body the player has just left) is the stoop's prey from there, the last of the fall tracks it
  // and the grab at its end does not miss; a stoop already over (a long frame) grabs it from within 12 m.
  stoopOn(x, z, off = 75, up = 48) {
    if (this.mirror) return null;
    const h = this.list.find(a => ID[a.sp] === HK && !a.dead && !a.remote && this.alive(a)); if (!h) return null;
    const ang = Math.random() * TAU, H = this.heights;
    h.x = x + Math.cos(ang) * off; h.z = z + Math.sin(ang) * off; h.y = H.atXZ(h.x, h.z) + up; h.state = H_SOAR; h.t = 1e9; h.air = 1;
    this.hkStoop(h, x, z); return h;
  }
  stoopAim(h, x, z, over = 2.5) { if (h?.state !== H_STOOP) return; h.tx = x; h.tz = z; h.ty = this.heights.atXZ(x, z) + over; }
  stoopTake(h, prey) {
    if (!h || this.mirror || !prey || prey.dead || prey.remote || !KILLABLE.has(prey.sp) || this.byId.get(prey.id) !== prey) return false;
    if (h.state === H_STOOP) { h.prey = prey; h.sure = true; return true; }
    return h.state === H_PULL && Math.hypot(h.x - prey.x, h.z - prey.z) < 12 && this.hkGrab(h, prey);
  }
  tvUpdate(a, dt) {
    const r = a.rng, H = this.heights; a.t -= dt; a.air = 1;
    // teetering: an uneven rock on the dihedral, the vulture's signature at any distance
    const rock = 0.2 * Math.sin(this.time * 1.7 + a.rock) + 0.09 * Math.sin(this.time * 3.3 + a.rock * 2.1);
    if (a.state === V_SOAR) {
      if (a.carr && (a.carr.gone || a.carr.carrionUntil < this.time)) { a.carr = null; a.alt = 40 + r() * 140; }
      if (!a.carr && this.carrion.length && r() < dt * 0.3) { const c = this.carrionNear(a.x, a.z, CARRION.scavR * 2, a); if (c) { a.carr = c; a.t = 60 + r() * 90; } }
      if (a.carr) {   // the circle slides over the carrion and tightens and lowers
        const k = Math.min(1, dt * 0.06); a.cx += (a.carr.x - a.cx) * k; a.cz += (a.carr.z - a.cz) * k; a.alt = damp(a.alt, 28, 0.08, dt); a.R = damp(a.R, 28, 0.08, dt);
      }
      a.cx += 0.4 * dt; a.cz += 0.2 * dt;   // drifts on the breeze
      const bank = this.circle(a, dt, 30);
      a.roll = damp(a.roll, bank * 0.8 + rock, 3, dt); a.pitch = damp(a.pitch, 0.05, 2, dt);
      if (a.t <= 0) {   // set off on a long straight glide, quartering the slopes, back toward home if strayed
        const hx = a.hx - a.x, hz = a.hz - a.z, hd = Math.hypot(hx, hz);
        const ang = hd > 250 ? Math.atan2(hx, hz) + (r() - 0.5) * 0.6 : a.yaw + (r() - 0.5) * 1.2;
        const d = 150 + r() * 200;
        a.sx = a.x; a.sz = a.z; a.tx = a.x + Math.sin(ang) * d; a.tz = a.z + Math.cos(ang) * d;
        a.alt = 40 + r() * 140; a.u = 0; a.dur = d / a.V; a.state = V_GLIDE;
      }
    } else {   // V_GLIDE
      a.u = Math.min(1, a.u + dt / a.dur);
      const want = Math.atan2(a.tx - a.sx, a.tz - a.sz);
      a.yaw += wrapAngle(want - a.yaw) * Math.min(1, dt * 0.6);   // turns out of the circle onto the line
      a.x += Math.sin(a.yaw) * a.V * dt; a.z += Math.cos(a.yaw) * a.V * dt;
      a.y = damp(a.y, Math.max(H.atXZ(a.x, a.z) + a.alt, H.atXZ(a.x, a.z) + 30), 0.15, dt);
      a.roll = damp(a.roll, rock * 1.2, 3, dt); a.pitch = damp(a.pitch, 0.05, 2, dt);
      if (a.u >= 1) { this.joinCircle(a, 50 + r() * 60, r() < 0.5 ? 1 : -1); a.state = V_SOAR; a.t = 40 + r() * 80; }
    }
    a.amp = damp(a.amp, 0, 3, dt); a.pose = damp(a.pose, 0, 3, dt);   // hardly ever flaps
  }

  // ---- gray fox, coyote, mountain lion, black bear ----------------------------------------------------
  // One state machine for the three (MAMMAL holds what differs). The group's leader (or a lone animal) chooses:
  // stand alert, sniff and forage (the canids end some of it in a mouse pounce), move off within its home range at
  // a walk or a trot, and, for the lion, stalk (slow, low, head down) with crouched waits, the tail tip twitching.
  // Out of its active hours it walks to the group's bed spot (an oak's foot for the fox and the lion) and beds.
  // Followers (a coyote's mate, a lioness's young) keep a slot behind the leader on the move, near it otherwise,
  // and bed beside it. A low player within cfg.flee sends it off (cool-down 6 s); a fox may run up a leaning oak.
  mmStart(a, x, z) {
    const g = a.group, r = a.rng;
    a.hx = g.hx; a.hz = g.hz; a.rock = r() * 100;
    if (!MAMMAL[a.sp].active(this.hour, this.season)) { a.x = g.bx + a.ox; a.z = g.bz + a.oz; a.state = M_BED; a.pose = this.poseMax[a.sp]; a.t = 5 + r() * 20; }
    else { a.x = x + a.ox; a.z = z + a.oz; a.state = M_STAND; a.t = r() * 4; }
    a.yaw = r() * TAU; a.y = this.heights.atXZ(a.x, a.z);
  }
  landOK(x, z) { const c = this.tile.habitat.at(x, -z); return c && c !== 7 && x > 5 && -z > 5 && x < this.tile.size - 5 && -z < this.tile.size - 5; }
  // A point d m off in direction ang (radians from +x), pulled back to within `range` of home; dry land, a few tries.
  mmPoint(a, dMin, dMax, range, ang = null) {
    const r = a.rng; let x = a.x, z = a.z;
    if (ID[a.sp] === OT) {   // the otter keeps to the water: a point on the stream or pond within its range, else along the bank
      const w = this.waterSpot(a.x, a.z, dMin, dMax, 0.05, 9, r);
      if (w && Math.hypot(w.x - a.hx, w.z - a.hz) < range + 40) { a.tx = w.x; a.tz = w.z; return; }
    }
    for (let k = 0; k < 4; k++) {
      const th = ang ?? r() * TAU, d = dMin + r() * (dMax - dMin);
      x = a.x + Math.cos(th) * d; z = a.z + Math.sin(th) * d;
      const hx = x - a.hx, hz = z - a.hz, hd = Math.hypot(hx, hz);
      if (hd > range) { x = a.hx + hx / hd * range; z = a.hz + hz / hd * range; }
      if (this.landOK(x, z)) break;
      ang = null;
    }
    a.tx = x; a.tz = z;
  }
  mmGo(a, speed, next, state = M_MOVE) { a.speed = speed; a.next = next; a.state = state; }
  // Step toward (tx, tz) at a.speed, turning smoothly (an arc), straight in for the last metre and a half. true on arrival.
  // Toward (a.tx, a.tz) at `speed`, turning at rate `turn` /s by drSteer: at most DEER_TURN.w rad/s, DEER_TURN.fast
  // fleeing, rushing, charging or over 3 m/s; the travel scaled by the heading error (a.mvK, which mmUpdate applies to
  // the gait), so one facing well off its way turns on the spot first, stepping round (PART_TURN), instead of crabbing.
  mmStep(a, dt, speed, turn = 3) {
    const ex = a.tx - a.x, ez = a.tz - a.z, d = Math.hypot(ex, ez);
    if (d <= Math.max(speed * dt, 0.05)) { a.x = a.tx; a.z = a.tz; return true; }
    const fast = a.state === M_FLEE || a.state === M_RUSH || a.state === M_CHARGE || speed > 3;
    a.mvK = this.drSteer(a, Math.atan2(ex, ez), turn, dt, fast);
    const step = speed * a.mvK * dt;
    if (d < 1.5) { a.x += ex / d * step; a.z += ez / d * step; }
    else { a.x += Math.sin(a.yaw) * step; a.z += Math.cos(a.yaw) * step; }
    return false;
  }
  mmNext(a, act) {
    const r = a.rng, cfg = MAMMAL[a.sp], g = a.group, q = r();
    if (!act) { a.tx = g.bx + a.ox; a.tz = g.bz + a.oz; this.mmGo(a, cfg.walk, M_BED); return; }
    a.carr = null; a.ate = 0;   // (a feeding spell over: carrion.js aiFeedTick)
    if (this.huntStart(a)) return;   // prey in reach: a stalk (the lion) or a trot at it (HUNT above)
    if ((ID[a.sp] === CY || ID[a.sp] === BE) && this.carrion.length && this.time > (a.fedAt || 0)) {   // carrion about: trot (amble) to it and feed (Scavenge: carrion.js aiFeedTick in M_SNIFF)
      const bear = ID[a.sp] === BE, c = this.carrionNear(a.x, a.z, bear ? cfg.scav : 200, a);
      if (c) {
        a.tx = c.x + (r() - 0.5) * 2; a.tz = c.z + (r() - 0.5) * 2; a.fedAt = this.time + CARRION.t; a.carr = c;
        a.stay = bear ? cfg.feed : 25 + r() * 20; a.stay0 = a.stay;   // the bear stands over it and feeds a minute, the coyote half that
        this.mmGo(a, bear ? cfg.walk * 1.4 : cfg.trot, M_SNIFF); return;
      }
    }
    if (ID[a.sp] === BE) {   // the bear: ambles, sniffs and digs for long spells; in fall it goes to an oak to feed under it
      if (this.season === 'fall' && q < 0.4) {
        const o = this.nearestOak(a.x, a.z, 90);
        if (o) { const th = r() * TAU, d = 1.5 + r() * 3; a.tx = o.x + Math.cos(th) * d; a.tz = o.z + Math.sin(th) * d; a.stay = 15 + r() * 25; this.mmGo(a, cfg.walk, M_SNIFF); return; }
      }
      if (q < 0.35) { this.mmPoint(a, 12, 60, cfg.range); a.stay = 0; this.mmGo(a, r() < 0.15 ? cfg.trot : cfg.walk, r() < 0.5 ? M_SNIFF : M_STAND); return; }
      if (q < 0.85) { a.state = M_SNIFF; a.t = 6 + r() * 12; return; }
      a.state = M_STAND; a.t = 2 + r() * 4; return;
    }
    if (ID[a.sp] === ML && q < 0.45) { this.mmPoint(a, 15, 40, cfg.range); a.speed = 0.35; a.state = M_STALK; a.t = 4 + r() * 6; return; }
    if (q < 0.5) {
      const far = ID[a.sp] === CY ? [30, 120] : ID[a.sp] === FX ? [15, 60] : [40, 150];
      this.mmPoint(a, far[0], far[1], cfg.range);
      const trot = ID[a.sp] === CY ? r() < 0.6 : ID[a.sp] === FX ? r() < 0.4 : false;
      this.mmGo(a, trot ? cfg.trot : cfg.walk, M_STAND); return;
    }
    if (q < 0.8) { a.state = M_SNIFF; a.t = 3 + r() * 7; return; }
    a.state = M_STAND; a.t = 2 + r() * 4;
  }
  mmUpdate(a, dt, px, py, pz) {
    const r = a.rng, cfg = MAMMAL[a.sp], g = a.group, H = this.heights, act = cfg.active(this.hour, this.season), lion = ID[a.sp] === ML, bear = ID[a.sp] === BE;
    const pmax = this.poseMax[a.sp];
    a.t -= dt; a.cool -= dt; a.mvK = 1;
    let speed = 0, wantPose = 0, wantFlick = 0, twitch = 0;
    const treed = a.state === M_CLIMB || a.state === M_TREE || a.state === M_DOWN || (a.state === M_FLEE && a.next === M_CLIMB);
    // a low player (or an AI hunter of it: a coyote from a lion; threat()) close by: off (bedded canids sit tighter;
    // the lion slinks off at its full distance). A hunt is dropped.
    const T = this.threat(a.sp, a, a.x, a.y, a.z, px, py, pz), tn = T.n; px = T.x; py = T.y; pz = T.z;
    const dx = a.x - px, dz = a.z - pz, dh = Math.hypot(dx, dz);
    if (!treed && a.cool <= 0 && a.state !== M_FLEE && py - a.y < 30 && this.danger(a.sp, a, dh, cfg.flee * (a.state === M_BED && !lion ? 0.6 : 1), tn)) {
      a.cool = 6; a.lift = 0; if (a.hunt) { a.hunt = null; a.rush = 0; a.huntAt = this.time + 20; }
      const o = cfg.climb && r() < cfg.climb ? this.nearestOak(a.x, a.z, 14) : null;
      if (o && forkHeight(o) > 2) {   // a gray fox up a tree
        a.tree = o; a.face = Math.atan2(a.x - o.x, a.z - o.z);
        const t = trunkAt(o, 0, this._t), rr = t.r + 0.1;
        a.tx = t.x + Math.sin(a.face) * rr; a.tz = t.z + Math.cos(a.face) * rr; this.mmGo(a, cfg.run * 0.8, M_CLIMB, M_FLEE);
      } else {
        this.mmPoint(a, cfg.fleeTo[0], cfg.fleeTo[1], cfg.range + 80, Math.atan2(dz, dx) + (r() - 0.5) * 0.8);
        this.mmGo(a, lion ? cfg.trot : dh < cfg.flee * 0.5 ? cfg.run : cfg.trot * 1.15, M_STAND, M_FLEE);
      }
    }
    // the bear flees from nothing; a low player it notices inside cfg.charge m: a bluff charge of a few metres at it
    // (or, bedded or one time in three, it gets up and stares), then it stands watching it, head up (a cub stays by its mother)
    if (bear && (!g || g.leader === a) && a.cool <= 0 && a.state !== M_CHARGE && py - a.y < 30 && dh < Math.min(cfg.charge, tn)) {
      a.cool = 12 + r() * 6; a.stay = 0;
      a.watch = cfg.watch[0] + r() * (cfg.watch[1] - cfg.watch[0]);
      const d = Math.min(dh - 2.5, cfg.chargeD[0] + r() * (cfg.chargeD[1] - cfg.chargeD[0]));
      if (a.state !== M_BED && d > 0.8 && r() < 0.67) {   // (no snap to face it: the charge steers round to its target, the stare steps round to the player)
        a.tx = a.x - dx / dh * d; a.tz = a.z - dz / dh * d; a.speed = cfg.run * 0.7; a.t = 1.6; a.state = M_CHARGE;
        this.lastCharge = { id: a.id, d: Math.round(dh * 10) / 10, t: this.time };
      } else { a.state = M_STAND; a.t = a.watch; }
    }
    const L = g && g.leader !== a && g.leader && this.alive(g.leader) ? g.leader : null;
    if (L && a.state !== M_FLEE && !treed) {
      // follower: bed beside the leader, keep a slot behind it on the move, stay near it otherwise
      const lbed = L.state === M_BED || (L.state === M_MOVE && L.next === M_BED), moving = L.state === M_MOVE || L.state === M_FLEE || L.state === M_STALK || L.state === M_RUSH;
      const fx = Math.sin(L.yaw), fz = Math.cos(L.yaw), back = 1.2 + a.rank * 1.4 * a.size + (lion ? 0.6 : 0);
      if (lbed) { a.tx = g.bx + a.ox; a.tz = g.bz + a.oz; }
      else if (moving) { a.tx = L.x - fx * back + fz * a.ox * 0.4; a.tz = L.z - fz * back - fx * a.ox * 0.4; }
      else { a.tx = L.x + a.ox; a.tz = L.z + a.oz; }
      const d = Math.hypot(a.tx - a.x, a.tz - a.z);
      if (d > (moving ? 0.4 : lbed ? 0.6 : 3)) {
        speed = Math.min(Math.max(L.speed * 1.25, cfg.walk), Math.max(cfg.walk * 0.6, d * 1.2));
        if (L.state === M_FLEE || L.state === M_RUSH) speed = Math.max(speed, L.speed);
        this.mmStep(a, dt, speed); a.state = M_MOVE; a.next = M_STAND;
        if (L.state === M_STALK) { wantPose = 0.45; wantFlick = 0.25; }
      } else {
        a.state = lbed ? M_BED : L.state === M_SNIFF || L.state === M_CROUCH || L.state === M_STALK ? L.state : M_STAND;
        if (a.state === M_STALK) a.state = M_CROUCH;
      }
      if (a.state === M_BED) wantPose = pmax;
      else if (a.state === M_CROUCH) { wantPose = pmax; wantFlick = 0.15; twitch = 1; }
      else if (a.state === M_SNIFF) wantFlick = 1;
      else if (a.state === M_STAND) wantFlick = -0.3;
    } else switch (a.state) {
      case M_BED:
        wantPose = pmax;
        if (act && a.t <= 0) { a.state = M_STAND; a.t = 2 + r() * 4; }
        else if (!act) a.t = Math.max(a.t, 3);
        break;
      case M_STAND:
        wantFlick = -0.3;   // head up, alert
        if (bear && a.watch > 0) {   // after a charge or at a close player: turned to it, head up, still
          a.watch -= dt; wantFlick = -0.4;
          a.wy = Math.atan2(px - a.x, pz - a.z);   // stepped round to it (below)
        }
        if (a.t <= 0) this.mmNext(a, act);
        break;
      case M_CHARGE:   // the bear's bluff charge: a short run straight at the player, stopping short
        speed = a.speed; wantFlick = -0.1;
        if (this.mmStep(a, dt, speed, 6) || a.t <= 0) { a.state = M_STAND; a.t = a.watch; speed = 0; }
        break;
      case M_SNIFF:
        wantFlick = 1;
        if (a.carr && this.scav && this.scav.aiFeedTick(a, a.carr, dt) === false) { a.carr = null; a.t = 0; a.fedAt = this.time + 40; }   // feeding at carrion (carrion.js): the store drawn; off when it is empty or a bigger scavenger comes
        if (a.wy !== a.wy && r() < dt * 0.4) a.wy = a.yaw + (r() - 0.5) * 1.2;   // a new heading, stepped round to (below)
        if (a.t <= 0) {
          if (act && this.huntStart(a)) break;   // a vole, rabbit, jackrabbit or ground squirrel in reach: after it
          if (act && ID[a.sp] === CY && this.dig && (!g || g.leader === a) && (a.digAt ?? 0) < this.time) {   // the Dig game: a vole it smells underground, within 15 m: over it, and dig
            a.digAt = this.time + 30;
            const v = this.dig.aiPitTarget(a, 15);
            if (v) { const back = 0.4 * a.size; a.digX = v.x; a.digZ = v.z; const d = Math.hypot(v.x - a.x, v.z - a.z) || 1; a.tx = v.x - (v.x - a.x) / d * back; a.tz = v.z - (v.z - a.z) / d * back; a.digT = 40 + r() * 50; this.mmGo(a, cfg.trot, M_DIGP); break; }
          }
          if (cfg.pounce && r() < cfg.pounce) {   // a mouse pounce at a sound in the grass: the fix, then up and over onto the forepaws
            a.state = M_FIX; a.t = HUNT.fixT[0] + r() * (HUNT.fixT[1] - HUNT.fixT[0]); a.cock = r() < 0.5 ? -1 : 1;
          } else this.mmNext(a, act);
        }
        break;
      case M_FIX: {   // the fix: frozen, braced in a slight crouch, the head cocked to each side (the whole body rolls a
        // little: the plain quadruped rig has no head roll), the ears on the sound; then the spring at where the prey is now
        const t = a.hunt, alive = t && this.huntAlive(t);
        wantPose = 0.15; wantFlick = -0.3; a.roll = a.cock * 0.13 * Math.sin(this.time * 7 + a.rock);
        if (a.t <= 0) {
          if (alive) a.yaw = Math.atan2(t.x - a.x, t.z - a.z);
          const L = alive ? Math.min(Math.hypot(t.x - a.x, t.z - a.z), HUNT.pounceD) : (ID[a.sp] === CY ? 1.5 : 1.1) + r() * 0.8;
          a.sx = a.x; a.sz = a.z; a.tx = a.x + Math.sin(a.yaw) * L; a.tz = a.z + Math.cos(a.yaw) * L;
          a.u = 0; a.dur = 0.5 + L * 0.08; a.peak = ID[a.sp] === CY ? 0.75 : 0.5; a.roll = 0; a.state = M_POUNCE;
          if (alive) this.lastPounce = { id: a.id, prey: SPECIES[t.sp].code, t: this.time };
        }
        break;
      }
      case M_POUNCE: {   // the spring: high and stiff-legged (no leg swing), nose-up at the launch, nose-down and the head at the forepaws
        // at the landing; then the kill (within reach, CARRION.canidCatch: the head toss), the miss (the paw strikes) or, at nothing, the nose down
        a.u = Math.min(1, a.u + dt / a.dur);
        const u = a.u; a.x = a.sx + (a.tx - a.sx) * u; a.z = a.sz + (a.tz - a.sz) * u;
        a.lift = a.peak * Math.sin(Math.PI * u); a.pitch = -0.6 * Math.cos(Math.PI * u);
        wantFlick = u > 0.55 ? 1 : -0.3; a.amp = 0;
        if (u >= 1) {
          a.lift = 0;
          const t = a.hunt, alive = t && this.huntAlive(t), d = alive ? Math.hypot(t.x - a.x, t.z - a.z) : Infinity;
          if (alive && d < (this.reach?.[a.sp] ?? CARRION.reach[a.sp] ?? 1.5) && KILLABLE.has(t.sp) && r() < CARRION.canidCatch) { this.kill(t, a); this.huntOver(a, M_TOSS); a.t = HUNT.tossT; }
          else if (a.hunt) { this.huntOver(a, M_PAW); a.t = HUNT.pawT; }
          else { a.state = M_SNIFF; a.t = 2 + r() * 3; }
        }
        break;
      }
      case M_PAW: {   // the miss: quick paw strikes (the forequarters dropped on the spot, a small hop with each), then the nose and paws dig at it
        const k = (HUNT.pawT - a.t) * HUNT.pawHz, pulse = Math.max(0, Math.sin(TAU * k));
        a.pitch = 0.35 * pulse; a.lift = 0.05 * pulse; a.amp = 0; wantFlick = 0.7; wantPose = 0.1;
        if (a.t <= 0) { a.lift = 0; a.state = M_SNIFF; a.t = 2 + r() * 2; }
        break;
      }
      case M_DIGP: {   // the Dig game (dig.js aiPit): the paw strikes over the vole's tunnel, the pit deepening at the rate;
        // a vole the opened tunnel shows within the pounce's reach gets the fix and the pounce; gives up after a.digT s
        a.yaw = Math.atan2(a.digX - a.x, a.digZ - a.z); a.digT -= dt;
        const k = this.time * HUNT.pawHz * 1.5, pulse = Math.max(0, Math.sin(TAU * k));
        a.pitch = 0.3 * pulse + 0.1; a.lift = 0.035 * pulse; a.amp = 0; wantFlick = 0.85; wantPose = 0.25;
        const res = this.dig.aiPit(a, dt, a.digX, a.digZ);
        const t = res !== 'stop' ? this.preyNear2?.(a, HUNT.pounceD) : null;
        if (t) { a.hunt = t; a.state = M_FIX; a.t = HUNT.fixT[0]; a.cock = r() < 0.5 ? -1 : 1; a.pitch = 0; a.lift = 0; this.dig.aiPitDone(a); break; }
        if (res === 'stop' || a.digT <= 0) { a.pitch = 0; a.lift = 0; this.dig.aiPitDone(a); a.state = M_SNIFF; a.t = 2 + r() * 3; a.digAt = this.time + 60; }
        break;
      }
      case M_TOSS:   // the kill taken in the jaws with a toss of the head, then the nose down at it
        wantFlick = -1.2; wantPose = 0;
        if (a.t <= 0) { a.state = M_SNIFF; a.t = 2.5 + r() * 2; }
        break;
      case M_MOVE: case M_FLEE:
        if (a.state === M_MOVE && a.next !== M_BED && act && r() < dt * 0.5 && this.huntStart(a)) break;   // prey seen on the way
        speed = a.speed;
        if (this.mmStep(a, dt, speed, a.state === M_FLEE ? 4 : 2.5)) {
          const fled = a.state === M_FLEE;
          a.state = a.next; speed = 0;
          if (a.state === M_BED) a.t = 20 + r() * 40;
          else if (a.state === M_CLIMB) { a.h = 0; a.pose = 0; }
          else { a.t = fled ? 4 + r() * 5 : a.stay || 2 + r() * 4; a.stay = 0; if (fled) a.wy = Math.atan2(px - a.x, pz - a.z); }   // looks back; a.stay: a bear feeding (carrion, an oak's acorns)
        }
        if (lion && a.state === M_FLEE) { wantPose = 0.35; wantFlick = 0.2; }   // slinks, low
        break;
      case M_STALK:
        speed = 0.35; wantPose = 0.45; wantFlick = 0.25; twitch = 0.6;
        if (a.hunt) {   // a hunt (huntStart): walk in low, creep the last HUNT.near m; rush from HUNT.rush m or when it breaks
          const t = a.hunt, d = this.huntAlive(t) ? Math.hypot(t.x - a.x, t.z - a.z) : Infinity, broke = d < Infinity && this.fled(t);
          if (d > HUNT.lose || this.time > a.huntEnd || (broke && d > HUNT.rushFar)) { speed = 0; this.huntOver(a, M_STAND); break; }
          a.tx = t.x; a.tz = t.z;
          if (d < HUNT.rush || broke) {
            a.state = M_RUSH; a.rush = 1; a.t = HUNT.rushT[0] + r() * (HUNT.rushT[1] - HUNT.rushT[0]); a.speed = cfg.run;
            this.lastRush = { id: a.id, d, t: this.time, broke };
            break;
          }
          speed = a.speed = d > HUNT.near ? cfg.walk : HUNT.stalk;
          this.mmStep(a, dt, speed, 1.5);
          break;
        }
        if (act && r() < dt * 0.2 && this.huntStart(a)) break;   // a stalk with prey in reach becomes a hunt
        if (this.mmStep(a, dt, speed, 1.5)) { a.state = M_STAND; a.t = 3 + r() * 4; }
        else if (a.t <= 0) { a.state = M_CROUCH; a.t = 3 + r() * 5; }
        break;
      case M_RUSH: {   // a hunt: the lion's rush (a.rush) at its run for a.t s; a canid's trot at the prey, a run if it bolts
        const t = a.hunt, d = t && this.huntAlive(t) ? Math.hypot(t.x - a.x, t.z - a.z) : Infinity;
        if (d === Infinity) { this.huntOver(a, lion ? M_STAND : M_SNIFF); break; }
        a.tx = t.x; a.tz = t.z;
        const leap = (this.catchOf?.[a.sp]?.move || (lion ? 'leap' : 'pounce')) === 'leap';   // the catch by family (buildHunts): a cat leaps, a canid pounces
        if (leap && a.rush && !a.rolled && d < HUNT.leapD) {   // the rush's last bound: the leap onto it (M_LEAP: the kill or the miss at the landing)
          a.sx = a.x; a.sz = a.z; a.tx = t.x; a.tz = t.z; a.u = 0; a.dur = HUNT.leapT; a.lift = 0; a.state = M_LEAP;
          this.lastLeap = { id: a.id, d, t: this.time };
          break;
        }
        if (!leap && d < HUNT.pounceD) {   // on it: the fix (M_FIX: a beat of stillness, head cocked), then the spring (M_POUNCE: the kill at the landing)
          a.yaw = Math.atan2(t.x - a.x, t.z - a.z); a.state = M_FIX; a.t = HUNT.fixT[0] + r() * (HUNT.fixT[1] - HUNT.fixT[0]); a.cock = r() < 0.5 ? -1 : 1;
          speed = 0; break;
        }
        if (!a.rush) {
          if (this.fled(t) && ID[t.sp] !== VO) { a.rush = 1; a.t = HUNT.chaseT[0] + r() * (HUNT.chaseT[1] - HUNT.chaseT[0]); }   // it bolts
          else if (this.time > a.huntEnd || d > HUNT.canidR * 1.5) { this.huntOver(a, M_SNIFF); break; }
        } else if (a.t <= 0) { speed = 0; this.huntOver(a, lion ? M_STAND : M_SNIFF); break; }
        speed = a.speed = a.rush ? cfg.run : cfg.trot;
        wantPose = lion ? 0.2 : 0; wantFlick = a.rush ? 0.3 : 0.6;
        this.mmStep(a, dt, speed, a.rush ? 5 : 4);
        break;
      }
      case M_CROUCH:
        wantPose = pmax; wantFlick = 0.15; twitch = 1;
        if (a.t <= 0) { if (r() < 0.6) { a.state = M_STALK; a.t = 4 + r() * 6; } else { a.state = M_STAND; a.t = 2 + r() * 3; } }
        break;
      case M_LEAP: {   // the cat's leap (HUNT.leapD): a bound of leapT s that homes on the prey, the forelegs reaching (the gallop's
        // flight pose held), the body pitching from nose-up at the launch to nose-down at the landing, the head driven down into the
        // neck as it lands with its forequarters over the prey's back; at the landing the kill (within reach, CARRION.lionCatch) or
        // the miss, a twist away
        const t = a.hunt, alive = t && this.huntAlive(t);
        a.u = Math.min(1, a.u + dt / a.dur); const u = a.u, k = u * u * (3 - 2 * u);
        if (alive) { a.yaw = Math.atan2(t.x - a.x, t.z - a.z); a.tx = t.x - Math.sin(a.yaw) * HUNT.leapOver; a.tz = t.z - Math.cos(a.yaw) * HUNT.leapOver; }
        a.x = a.sx + (a.tx - a.sx) * k; a.z = a.sz + (a.tz - a.sz) * k;
        a.lift = HUNT.leapH * Math.sin(Math.PI * u); a.pitch = -0.45 + 0.9 * u;
        a.amp = 1.25; a.phase = Math.PI * 0.5 + Math.PI * k;   // the fore pair reaching forward, the hind pair back; gathered under it by the landing
        wantFlick = u > 0.6 ? 1 : -0.2; wantPose = u > 0.7 ? 0.4 : 0.1;
        if (u >= 1) {
          a.lift = 0; a.rolled = 1;
          const d = alive ? Math.hypot(t.x - a.x, t.z - a.z) : Infinity;
          if (d < (this.reach?.[a.sp] ?? CARRION.reach[ML]) && KILLABLE.has(t.sp) && r() < CARRION.lionCatch) { this.kill(t, a); this.huntOver(a, M_FEED); a.t = CARRION.feed; this.scav?.aiFeed(a, t); }   // the feed draws from the kill (carrion.js)
          else { this.huntOver(a, M_STAND); a.twist = HUNT.twistT; a.twistS = r() < 0.5 ? -1 : 1; }
        }
        break;
      }
      case M_FEED:   // crouched over its kill, the head low and working at it, the tail tip twitching; up when the feed is done
        wantPose = pmax; wantFlick = 0.85 + 0.15 * Math.sin(this.time * 2.5 + a.rock); twitch = 0.6;
        if (a.t <= 0) { a.state = M_STAND; a.t = 2 + r() * 3; }
        break;
      case M_CLIMB: case M_DOWN: {   // up (or down) the trunk, nose to the bark
        const up = a.state === M_CLIMB, top = Math.min(forkHeight(a.tree), 3.5);
        a.h += (up ? 1.3 : -1.0) * dt; speed = 1.2;
        const t = trunkAt(a.tree, Math.max(0, Math.min(a.h, top)), this._t), rr = t.r + 0.1;
        a.x = t.x + Math.sin(a.face) * rr; a.y = t.y; a.z = t.z + Math.cos(a.face) * rr;
        a.pitch = up ? -1.15 : 1.0; a.yaw = up ? a.face + Math.PI : a.face;
        if (up && a.h >= top) { a.state = M_TREE; a.t = 20 + r() * 25; const d = 0.7 * a.tree.scale; a.x += Math.sin(a.face) * d; a.z += Math.cos(a.face) * d; a.pitch = 0; }
        else if (!up && a.h <= 0) { a.state = M_STAND; a.t = 2 + r() * 3; a.pitch = 0; a.cool = 4; }
        break;
      }
      case M_TREE:   // lying along a limb, watching
        wantPose = 0.5; wantFlick = -0.2;
        if (a.t <= 0 && !(py - a.y < 30 && dh < cfg.flee)) { a.state = M_DOWN; a.h = Math.min(forkHeight(a.tree), 3.5); }
        break;
    }
    speed *= a.mvK;   // the travel mmStep kept (turning on the spot: none)
    if (a.twist > 0) {   // the leap that missed: a twist away, the body rolling and the heading swinging round (HUNT.twistT)
      const k = Math.max(0, a.twist / HUNT.twistT); a.twist -= dt;
      a.roll = a.twistS * 0.45 * Math.sin(Math.PI * k); a.yaw += a.twistS * 2.5 * dt; a.wy = NaN;
      if (a.twist <= 0) a.roll = 0;
    }
    const air = a.state === M_POUNCE || a.state === M_LEAP || a.state === M_PAW;   // the catch moves set the gait, the pitch and the lift themselves
    // standing (sniffing, alert, watching, back from a flight): stepped round to a new heading (a.wy), as the deer
    const standing = speed < 0.05 && (a.state === M_STAND || a.state === M_SNIFF || a.state === M_MOVE || a.state === M_FLEE);
    if (standing && a.wy === a.wy) { this.drSteer(a, a.wy, 3, dt, false, DEER_TURN.slow); if (Math.abs(wrapAngle(a.wy - a.yaw)) < 0.05) a.wy = NaN; }
    else if (!standing) a.wy = NaN;
    // the turn rate this frame (a.wr, rad/s, smoothed as turnFollow's), the stepping turn's hysteresis (a.tq) and the
    // hoof's lever round the turning centre (half the body)
    const PT = PART_TURN.turn, half = cfg.half * a.size;
    { const yp = a.yP ?? a.yaw, d = wrapAngle(a.yaw - yp); a.yP = a.yaw;
      const raw = Math.abs(d) > 1.2 || !(dt > 0) ? 0 : Math.max(-PT.maxRate, Math.min(PT.maxRate, d / dt));
      a.wr = raw + ((a.wr || 0) - raw) * Math.exp(-PT.rateK * dt); }
    const aw = Math.abs(a.wr), still = speed < 0.05 && !air && a.state !== M_BED && a.state !== M_FEED && a.pose < 0.5 && !treed && a.state !== M_TREE;
    if (still && aw > ((a.tq || 0) > 0 ? PT.off : PT.on)) a.tq = PT.hold; else a.tq = still ? (a.tq || 0) - dt : 0;
    // gait: amplitude by speed (walk, trot, gallop) and the gait selector to the fore-against-hind gallop; standing and
    // turning, the legs step round first (PART_TURN: amp and rate from the turn rate)
    if (a.tq > 0) {
      const u = Math.min(1, Math.max(0, (aw - PT.on) / (2 - PT.on))), tAmp = PT.amp[0] + (PT.amp[1] - PT.amp[0]) * u;
      a.amp = damp(a.amp, tAmp, 5, dt);
      a.phase += dt * TAU * Math.min(PT.hz[1], Math.max(PT.hz[0], aw * half / (tAmp * cfg.stride * a.size)));
    } else if (!air) {
      a.amp = damp(a.amp, speed < 0.05 ? 0 : speed < cfg.trot * 0.75 ? 0.75 : speed < cfg.trot * 1.4 ? 1 : 1.25, 5, dt);
      a.phase += dt * TAU * speed / (cfg.stride * a.size * (0.8 + 0.25 * speed));
    }
    a.e3 = damp(a.e3, a.state === M_LEAP || speed > cfg.trot * 1.4 ? 1 : 0, 4, dt);
    a.e2 = a.amp > 0.05 && !air && !treed ? Math.atan2(a.wr * half, Math.max(speed, PART_TURN.vMin)) : 0;   // the legs' step turned round the turn (aAnim2.z)
    a.spd = speed;   // the drawn body's lag behind a turn (update: turnFollow)
    if (bear && a.state === M_SNIFF) wantPose = Math.max(wantPose, 0.3);   // digging and foraging: the shoulders down
    a.pose = damp(a.pose, Math.min(wantPose, pmax), 2, dt);
    a.flick = damp(a.flick, wantFlick, 3, dt);
    a.e1 = damp(a.e1, twitch * 0.7 * Math.sin(this.time * 3.3 + a.rock) * (Math.sin(this.time * 0.6 + a.rock) > 0.1 ? 1 : 0.15), 8, dt);
    if (a.state === M_CLIMB || a.state === M_DOWN) return;
    if (a.state === M_TREE) { a.y = trunkAt(a.tree, Math.min(forkHeight(a.tree), 3.5), this._t).y + 0.15 - this.drops[a.sp] * a.pose * a.size; return; }
    const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
    const hf = H.atXZ(a.x + sy * half, a.z + cy * half), hb = H.atXZ(a.x - sy * half, a.z - cy * half);
    if (!air) a.pitch = damp(a.pitch, -Math.atan2(hf - hb, 2 * half) * 0.8, 6, dt);
    a.y = Math.min(hf, hb) * 0.5 + H.atXZ(a.x, a.z) * 0.5 - this.drops[a.sp] * a.pose * a.size + a.lift;
    if (ID[a.sp] === OT) {   // the otter in the water: swimming low, the back and head just out, level (HOH)
      const D = waterDepthAt(a.x, -a.z), sw = D > 0.18 ? Math.min(1, (D - 0.18) / 0.2) : 0;
      a.swim = damp(a.swim || 0, sw, 4, dt);
      if (a.swim > 0.01) { a.y = a.y * (1 - a.swim) + (this.surfAt(a.x, a.z) - 0.13 * a.size) * a.swim; a.pitch *= 1 - a.swim; }
    }
  }

  // The stepping turn of the small walkers and the ground birds (animalModels.js PART_TURN.rodent, .bird, .turkey; the
  // deer's and the part rig's pattern, mmUpdate): the turn rate this frame from the yaw a frame before (a.wr, rad/s,
  // smoothed as turnFollow's; a jump of over 1.2 rad is a placement) and the hysteresis (a.tq). Standing (`still`) and
  // turning over C.turn.on rad/s the legs step round at C.turn.amp of the gait, the rate from the feet's travel round
  // the turn (`lever` m) over a step of `len` m at full amplitude. Returns the step's amplitude, 0 when not stepping
  // (the caller's own gait then). a.turnC: the drawn body's lag (the draw loop's turnFollow) while it is on the ground.
  turnStep(a, dt, C, still, lever, len) {
    const T = C.turn, d = wrapAngle(a.yaw - (a.yP ?? a.yaw)); a.yP = a.yaw;
    const raw = Math.abs(d) > 1.2 || !(dt > 0) ? 0 : Math.max(-T.maxRate, Math.min(T.maxRate, d / dt));
    a.wr = raw + ((a.wr || 0) - raw) * Math.exp(-T.rateK * dt);
    const aw = Math.abs(a.wr);
    if (still && aw > ((a.tq || 0) > 0 ? T.off : T.on)) a.tq = T.hold; else a.tq = still ? (a.tq || 0) - dt : 0;
    a.turnC = C;
    if (!(a.tq > 0)) return 0;
    const tAmp = T.amp[0] + (T.amp[1] - T.amp[0]) * Math.min(1, Math.max(0, (aw - T.on) / (2 - T.on)));
    a.amp = damp(a.amp, tAmp, 10, dt);
    a.phase += dt * TAU * Math.min(T.hz[1], Math.max(T.hz[0], aw * lever / (tAmp * len)));
    return tAmp;
  }
  // A standing small body's turn to a new heading (a.wy; NaN: none), stepped round at C.slow rad/s (turnStep).
  turnTo(a, dt, C) {
    if (a.wy !== a.wy) return;
    this.drSteer(a, a.wy, 3, dt, false, C.slow);
    if (Math.abs(wrapAngle(a.wy - a.yaw)) < 0.05) a.wy = NaN;
  }

  // The rabbits' states as the leg engine's pose and ears (gait.js hopStep; docs/movement.md "The rabbits"): the form
  // is the crouch at -1 (in its scrape), the freeze crouched flat at -0.6 with the ears laid back, the sit-up the AI's
  // pose (0..1) with the ears up and turning; a bolt lays them back and a brush rabbit's scut goes up (the white flash),
  // the head no longer dipped by the flick that flashed it on the part rig. The zigzag stays the AI's.
  lagoInput(a, I) {
    const st = a.state;
    if (a.tun || a.dig || a.buried) I.floor = a.y;   // underground (dig.js): its feet on the burrow's floor
    if (a.digK && (st === B_DIG || st === JK_FORM)) I.dig = 1;   // digging its burrow or scraping its form: the fore feet
    if (KIN[a.sp] === RB) {   // the brush rabbit and the snowshoe hare
      if (st === B_FORM) { I.pose = -1; I.ears = -0.8; }
      else if (st === B_BURROW && !(a.spd > 0.05)) { I.pose = -1; I.ears = -0.8; }   // lying up in its nest
      else if (st === B_FREEZE) { I.pose = -0.6; I.ears = -1; }
      else if (st === B_SIT) I.ears = 1;
      else if (st === B_BOLT) { I.ears = -1; I.twitch = 1; I.flick = 0; }
      if (st !== B_SIT) I.pose = Math.min(I.pose, 0);
    } else {
      if (st === JK_FORM) { I.pose = I.dig ? 0 : -1; I.ears = I.dig ? 0.2 : -0.8; }
      else if (st === JK_FREEZE) { I.pose = -0.6; I.ears = -1; }
      else if (st === JK_SIT) { I.pose = Math.max(0, a.pose); I.ears = 1; }
      else if (st === JK_BOLT) I.ears = -1;
      else I.pose = Math.max(0, a.pose);
    }
  }

  // ---- brush rabbit -------------------------------------------------------------------------------
  // Out of cover (its form, a.hx/hz: under an oak or in the brush) at dawn and dusk to feed within ~7 m of it in short
  // hops, nibbling, now and then sitting up; in the form through the day. A low player inside ~22 m: it freezes; inside
  // ~9 m (or still within 15 m when the freeze ends) it bolts for cover in a zig-zag bound, the white tail up, and
  // sits tight there.
  rbBolt(a, px, pz) {
    const D = ID[a.sp] === RB ? this.dig : null, h = D?.holeNear(a.x, a.z, 6, a, false, D.BURROW.fit);   // a burrow within reach that is not past the player: down it (dig.js; the hare does not burrow)
    if (h && Math.hypot(h.x - px, h.z - pz) > Math.hypot(a.x - px, a.z - pz) * 0.8) { a.hole = h.id; a.state = B_TOHOLE; a.speed = 5; a.zigT = 0; a.bolted = true; return; }
    const r = a.rng, toCover = Math.hypot(a.hx - a.x, a.hz - a.z), coverToP = Math.hypot(a.hx - px, a.hz - pz), meToP = Math.hypot(a.x - px, a.z - pz);
    if (toCover > 1 && coverToP > meToP * 0.8) {   // cover is not past the player: into it and a little beyond
      const ang = Math.atan2(a.hz - pz, a.hx - px), d = 1 + r() * 2;
      a.tx = a.hx + Math.cos(ang) * d; a.tz = a.hz + Math.sin(ang) * d;
    } else { const ang = Math.atan2(a.z - pz, a.x - px) + (r() - 0.5) * 0.6, d = 8 + r() * 8; a.tx = a.x + Math.cos(ang) * d; a.tz = a.z + Math.sin(ang) * d; a.hx = a.tx; a.hz = a.tz; }
    a.state = B_BOLT; a.speed = 5 + r(); a.zigT = 0;
  }
  rbHop(a, d, next) {
    const r = a.rng, ang = r() * TAU;
    let x = a.x + Math.cos(ang) * d, z = a.z + Math.sin(ang) * d;
    const hx = x - a.hx, hz = z - a.hz, hd = Math.hypot(hx, hz);
    if (hd > 7) { x = a.hx + hx / hd * 7; z = a.hz + hz / hd * 7; }
    a.tx = x; a.tz = z; a.state = B_HOP; a.next = next; a.speed = 1.1;
  }
  rbUpdate(a, dt, px, py, pz) {
    const r = a.rng, H = this.heights, hr = this.hour, act = hr < 9.5 || hr > 16.5, S = a.sp, hare = ID[S] === SH;
    a.t -= dt;
    if (hare && this.season === 'winter') a.variant = this.heights.atXZ(a.hx, a.hz) > 900 ? 1 : 0;   // the montane hares white in winter (aAnim2.w)
    else if (hare) a.variant = 0;
    const T = this.threat(S, a, a.x, a.y, a.z, px, py, pz), tn = T.n; px = T.x; py = T.y; pz = T.z;   // the player or an AI hunter
    const near = py - a.y < 20 ? Math.hypot(a.x - px, a.z - pz) : Infinity;
    if (this.dig && !hare && (a.state === B_TOHOLE || a.state === B_BURROW || a.state === B_DIG)) return this.rbBurrow(a, dt, this.danger(S, a, near, 9, tn), act);
    if (a.state !== B_BOLT && this.danger(S, a, near, hare ? 7 : 9, tn)) this.rbBolt(a, px, pz);
    else if (this.alert(S, near, tn) && (a.state === B_FORAGE || (a.state === B_HOP && a.next !== B_FORM) || a.state === B_SIT)) { a.state = B_FREEZE; a.t = 4 + r() * 6; }
    let speed = 0, lift = 0, wantPose = 0, wantFlick = 0;
    switch (a.state) {
      case B_FORM:
        if (a.t <= 0) { if (act && near > 30) { const ang = r() * TAU; a.tx = a.hx + Math.cos(ang) * (2 + r() * 5); a.tz = a.hz + Math.sin(ang) * (2 + r() * 5); a.state = B_HOP; a.next = B_FORAGE; a.speed = 1.1; } else { a.t = 5 + r() * 10; if (this.dig && !act && !hare) this.rbDen(a); } }
        break;
      case B_FORAGE:
        if (r() < dt * 1.2) a.flickV = 1;   // nibbling
        if (a.t <= 0) {
          const q = r();
          if (!act) { a.tx = a.hx; a.tz = a.hz; a.state = B_HOP; a.next = B_FORM; a.speed = 1.1; }
          else if (q < 0.2) { a.state = B_SIT; a.t = 2 + r() * 3; }
          else this.rbHop(a, 0.3 + r() * 1.2, B_FORAGE);
        }
        break;
      case B_SIT: wantPose = 1; if (a.t <= 0) { a.state = B_FORAGE; a.t = 2 + r() * 5; } break;
      case B_FREEZE:
        if (a.t <= 0) {   // still close: bolt; still about: hop quietly back into cover; gone: feed again
          if (near < 15) this.rbBolt(a, px, pz);
          else if (near < 22) { a.tx = a.hx; a.tz = a.hz; a.state = B_HOP; a.next = B_FORM; a.speed = 1.4; }
          else { a.state = B_FORAGE; a.t = 1 + r() * 3; }
        }
        break;
      case B_HOP: case B_BOLT: {
        const bolt = a.state === B_BOLT;
        speed = a.speed;
        if (bolt && (a.zigT -= dt) <= 0) { a.zig = (r() < 0.5 ? -1 : 1) * (0.4 + r() * 0.5); a.zigT = 0.35 + r() * 0.4; }   // zig-zag
        const ex = a.tx - a.x, ez = a.tz - a.z, d = Math.hypot(ex, ez), step = speed * dt;
        if (d <= step) {
          a.x = a.tx; a.z = a.tz; speed = 0; a.zig = 0;
          if (bolt) { a.state = B_FORM; a.t = 15 + r() * 20; } else { a.state = a.next; a.t = a.next === B_FORM ? 20 + r() * 30 : 1.5 + r() * 4; }
        } else {   // turned at the small bodies' rate (PART_TURN.rodent), on the spot first when well off its way
          const want = Math.atan2(ex, ez) + (bolt && d > 2 ? a.zig : 0), RT = PART_TURN.rodent;
          speed *= this.drSteer(a, want, bolt ? 12 : 8, dt, bolt, bolt ? RT.fast : RT.w);
          a.x += Math.sin(a.yaw) * speed * dt; a.z += Math.cos(a.yaw) * speed * dt;
          if (speed > 0.05) lift = (bolt ? 0.13 : 0.06) * Math.max(0, Math.sin(a.phase));
        }
        if (bolt) wantFlick = 0.8;   // the tail up: the white flash
        break;
      }
    }
    // standing and turning: the bound at low amplitude, the fore feet hopping round the hind feet (PART_TURN.rodent)
    const RT = PART_TURN.rodent, lever = 0.24 * a.size, tA = this.turnStep(a, dt, RT, speed < 0.05 && a.pose < 0.5, lever, 0.32);
    if (!tA) { a.amp = damp(a.amp, speed > 0.05 ? 1 : 0, 10, dt); a.phase += dt * TAU * speed / (speed > 2 ? 0.9 : 0.32); }
    else lift = 0.06 * a.amp * Math.max(0, Math.sin(a.phase));
    a.e2 = a.amp > 0.05 ? Math.atan2(a.wr * lever, Math.max(speed, RT.vMin)) : damp(a.e2 || 0, 0, 8, dt);   // the fore legs' step turned (aAnim2.z)
    a.spd = speed;
    a.pose = damp(a.pose, wantPose, 5, dt);
    if (wantFlick) a.flick = damp(a.flick, wantFlick, 8, dt);
    a.pitch = damp(a.pitch, speed > 0.05 ? -0.18 * Math.cos(a.phase) : tA ? -0.18 * a.amp * Math.cos(a.phase) : 0, 12, dt);
    a.y = H.atXZ(a.x, a.z) + lift; a.hopY = lift;   // hopY: the bound's lift, which the leg engine draws itself (the drawn body stays on the ground)
  }

  // ---- black-tailed jackrabbit --------------------------------------------------------------------
  // By day hunched in its form (a.hx/hz; pose JACK.hunch); about at dawn, dusk and night, and a few by day (a.u1):
  // it lopes 10-40 m out to a feeding ground (a.bx/bz) and feeds there in short hops (0.3-0.6 m) with the head down
  // for a few seconds at a time (a.look, a.wait), sits up now and then, lopes on to another patch within JACK.range m
  // of the form; back to the form (beside a shrub if the near set has one) when it is light. A low player within
  // JACK.freeze m: it freezes, ears up, for 1-4 s (in the form, longer: it sits tight) and then, if the player is still
  // inside it, bolts (at once inside JACK.flush m): ~14 m/s away from the player in bounds to ~6 m, 15-30 degrees to
  // one side of that line and then the other, a 30-60 degree turn every 2-4 bounds (a.zig, a.zigT counts bounds;
  // turned back off water and the tile edge),
  // a high bound now and then (a.peak), for 60-150 m (a.u), then a lope and a sit, looking back (a.sx/sz).
  jkActive(a) { const h = this.hour; return h < 8 || h > 17.5 || a.u1 < 0.08; }
  jkGo(a, x, z, speed, next) { a.tx = x; a.tz = z; a.speed = speed; a.next = next; a.state = JK_HOP; }
  jkLope(a) { return JACK.lope[0] + a.rng() * (JACK.lope[1] - JACK.lope[0]); }
  jkBolt(a, px, pz) {
    const r = a.rng;
    if (a.state !== JK_HOP) a.speed = 2;
    a.state = JK_BOLT; a.sx = px; a.sz = pz; a.u = JACK.run[0] + r() * (JACK.run[1] - JACK.run[0]);
    a.zig = (r() < 0.5 ? -1 : 1) * (0.26 + r() * 0.26); a.zigT = 2 + Math.floor(r() * 3); a.peak = 1;
  }
  jkUpdate(a, dt, px, py, pz) {
    const r = a.rng, H = this.heights, act = this.jkActive(a);
    a.t -= dt;
    const T = this.threat(JR, a, a.x, a.y, a.z, px, py, pz), tn = T.n; px = T.x; py = T.y; pz = T.z;   // the player or an AI hunter
    const near = py - a.y < JACK.low ? Math.hypot(a.x - px, a.z - pz) : Infinity;
    if (a.state !== JK_BOLT) {
      const form = a.state === JK_FORM || (a.state === JK_FREEZE && a.next === JK_FORM);
      if (this.danger(JR, a, near, form ? JACK.formFlush : JACK.flush, tn)) this.jkBolt(a, px, pz);
      else if (this.alert(JR, near, tn) && a.state !== JK_FREEZE) {
        a.next = a.state === JK_FORM ? JK_FORM : JK_FEED; a.state = JK_FREEZE; a.speed = 0;
        a.t = a.next === JK_FORM ? 4 + r() * 6 : 1 + r() * 3; a.sx = px; a.sz = pz;
      }
    }
    let speed = 0, wantPose = 0, wantFlick = 0;
    switch (a.state) {
      case JK_FORM:
        wantPose = JACK.hunch;
        a.digK = this.dig?.aiForm(a, dt) ? 1 : 0;   // the Dig game (dig.js): it scrapes its form before it hunches in it
        if (a.t <= 0) {
          if (act && near > JACK.freeze) {   // out to feed: a point 10-40 m off on dry land
            for (let k = 0; k < 4; k++) {
              const ang = r() * TAU, d = JACK.out[0] + r() * (JACK.out[1] - JACK.out[0]);
              a.bx = a.hx + Math.cos(ang) * d; a.bz = a.hz + Math.sin(ang) * d;
              if (this.landOK(a.bx, a.bz)) break;
            }
            this.jkGo(a, a.bx, a.bz, this.jkLope(a), JK_FEED);
          } else a.t = 5 + r() * 10;
        }
        break;
      case JK_FEED:
        if ((a.wait -= dt) <= 0) { a.look = a.look ? 0 : 1; a.wait = a.look ? 1 + r() * 2.5 : 0.6 + r() * 1.5; }
        wantFlick = a.look ? 0.9 : 0;   // head down, cropping; then up, chewing and watching
        if (a.look && r() < dt * 2) a.flickV = 0.5;
        if (a.t <= 0) {
          const q = r();
          if (!act) {   // light: home to the form, beside a shrub if one is near it now
            const sh = this.shrubSpot(a.hx, a.hz, 10); if (sh) { a.hx = sh.x; a.hz = sh.z; }
            this.jkGo(a, a.hx, a.hz, this.jkLope(a), JK_FORM);
          } else if (q < 0.12) { a.state = JK_SIT; a.t = 2 + r() * 4; a.look = 0; }
          else if (q < 0.22) {   // on to another patch, within range of the form
            const ang = r() * TAU, d = 5 + r() * 15;
            let x = a.x + Math.cos(ang) * d, z = a.z + Math.sin(ang) * d;
            const hx = x - a.hx, hz = z - a.hz, hd = Math.hypot(hx, hz);
            if (hd > JACK.range) { x = a.hx + hx / hd * JACK.range; z = a.hz + hz / hd * JACK.range; }
            if (this.landOK(x, z)) this.jkGo(a, x, z, this.jkLope(a), JK_FEED); else a.t = 1 + r() * 2;
          } else {   // a short hop: 0.3-0.6 m
            const ang = a.yaw + (r() - 0.5) * 2.2, d = 0.3 + r() * 0.3;
            this.jkGo(a, a.x + Math.sin(ang) * d, a.z + Math.cos(ang) * d, JACK.hop, JK_FEED);
          }
        }
        break;
      case JK_SIT: wantPose = a.wy === a.wy ? 0 : 1; if (a.t <= 0) { a.state = JK_FEED; a.t = 1 + r() * 3; } break;   // round first (stepping, below), then up
      case JK_FREEZE:
        wantPose = a.next === JK_FORM ? JACK.hunch * 0.3 : JACK.alert;   // ears up, still; in the form it raises its head a little
        if (a.t <= 0) {
          if (near < JACK.freeze) this.jkBolt(a, px, pz);
          else if (near < JACK.freeze * 1.5) a.t = 1 + r() * 2;   // still about: stay still
          else { a.state = a.next; a.t = a.next === JK_FORM ? 10 + r() * 20 : 1 + r() * 3; }
        }
        break;
      case JK_HOP: {   // (mmStep's arc at the small bodies' turn rates, PART_TURN.rodent: on the spot first when well off its way)
        speed = a.speed;
        const ex = a.tx - a.x, ez = a.tz - a.z, d = Math.hypot(ex, ez);
        if (d <= Math.max(speed * dt, 0.05)) {
          a.x = a.tx; a.z = a.tz;
          speed = 0; a.state = a.next;
          if (a.state === JK_FORM) { a.t = 30 + r() * 60; a.wy = a.yaw + (r() - 0.5) * 2; }   // settles in, stepped round (below)
          else if (a.state === JK_SIT) { a.t = 3 + r() * 4; a.wy = Math.atan2(a.sx - a.x, a.sz - a.z); }   // looks back
          else a.t = 1.5 + r() * 4;
        } else {
          const RT = PART_TURN.rodent, fast = speed > 3;
          speed *= this.drSteer(a, Math.atan2(ex, ez), speed > 2 ? 6 : 10, dt, fast, fast ? RT.fast : RT.w);
          if (d < 1.5) { a.x += ex / d * speed * dt; a.z += ez / d * speed * dt; }
          else { a.x += Math.sin(a.yaw) * speed * dt; a.z += Math.cos(a.yaw) * speed * dt; }
        }
        break;
      }
      case JK_BOLT: {
        speed = a.speed = Math.min(JACK.bolt * (0.9 + 0.15 * a.size), a.speed + dt * 16);   // full speed in ~1 s
        const T = near < 60 ? [px, pz] : [a.sx, a.sz]; a.sx = T[0]; a.sz = T[1];
        let want = Math.atan2(a.x - a.sx, a.z - a.sz) + a.zig;
        const ax = a.x + Math.sin(want) * 8, az = a.z + Math.cos(want) * 8;
        if (!this.landOK(ax, az)) { a.zig = -a.zig; want = Math.atan2(a.x - a.sx, a.z - a.sz) + a.zig; }
        speed *= this.drSteer(a, want, 12, dt, true, PART_TURN.rodent.fast);   // facing the threat: round on the spot first
        const step = speed * dt;
        a.x += Math.sin(a.yaw) * step; a.z += Math.cos(a.yaw) * step; a.u -= step;
        if (a.u <= 0) {   // run out: lope a few metres on and sit up, looking back
          a.zig = 0;
          const d = 4 + r() * 6;
          this.jkGo(a, a.x + Math.sin(a.yaw) * d, a.z + Math.cos(a.yaw) * d, JACK.lope[0], JK_SIT);
          a.hx = a.x + (a.hx - a.x) * 0.5; a.hz = a.z + (a.hz - a.z) * 0.5;   // a new form between here and the old one
        }
        break;
      }
    }
    // standing: stepped round to a new heading (a.wy: the form, a look back), as the deer
    if (speed < 0.05 && (a.state === JK_FORM || a.state === JK_SIT || a.state === JK_FEED || a.state === JK_FREEZE)) this.turnTo(a, dt, PART_TURN.rodent);
    else a.wy = NaN;
    // the bound: amplitude and length by speed, the body lifted through the flight phase of each bound; standing and
    // turning, the bound at low amplitude, the fore feet hopping round the hind feet (PART_TURN.rodent)
    const prev = a.phase, L = JACK.bound(Math.max(speed, 0.5), a.peak), RT = PART_TURN.rodent, lever = 0.4 * a.size;
    const tA = this.turnStep(a, dt, RT, speed < 0.05 && a.pose < 0.5, lever, JACK.bound(0.5, 1));
    if (!tA) { a.amp = damp(a.amp, speed < 0.05 ? 0 : speed < 2 ? 0.7 : speed < 7 ? 1 : 1.15, 8, dt); a.phase += dt * TAU * speed / L; }
    a.e2 = a.amp > 0.05 ? Math.atan2(a.wr * lever, Math.max(speed, RT.vMin)) : damp(a.e2 || 0, 0, 8, dt);   // the fore legs' step turned (aAnim2.z)
    a.spd = speed;
    if (speed > 0.05 && Math.floor(a.phase / TAU) !== Math.floor(prev / TAU)) {   // a bound landed
      a.peak = a.state === JK_BOLT && r() < 0.12 ? 1.35 : 1;
      if (a.state === JK_BOLT && --a.zigT <= 0) {   // the zigzag: 15-30 degrees to the other side of the line, a 30-60 degree turn
        a.zig = -Math.sign(a.zig || 1) * (0.26 + r() * 0.26); a.zigT = 2 + Math.floor(r() * 3);
      }
    }
    const lift = speed > 0.05 ? JACK.lift(speed) * (a.peak > 1 ? 1.7 : 1) * Math.max(0, Math.sin(a.phase)) : tA ? JACK.lift(0.5) * a.amp * Math.max(0, Math.sin(a.phase)) : 0;
    a.pose = damp(a.pose, wantPose, a.state === JK_FREEZE ? 8 : 4, dt);
    if (wantFlick) a.flick = damp(a.flick, wantFlick, 6, dt);
    a.pitch = damp(a.pitch, speed > 0.05 ? -0.14 * Math.cos(a.phase) * Math.min(1, speed / 4 + 0.4) : tA ? -0.14 * a.amp * Math.cos(a.phase) : 0, 12, dt);
    a.y = H.atXZ(a.x, a.z) + lift; a.hopY = lift;
  }

  // The Dig game's brush rabbit (dig.js; docs/game-dig.md "The rabbits"). By day in its form it goes down a burrow there
  // that fits it (B_TOHOLE, then B_BURROW: dig.aiStep to its far end or nest, a long wait, up by a hole, where its form
  // is then), or on the AI host now and then digs one (B_DIG: dig.aiDigStep, a short burrow and its nest); bolting, it
  // makes for a burrow within 6 m that is not past the danger (rbBolt).
  rbDen(a) {
    const D = this.dig, h = D.holeNear(a.x, a.z, 2, a, false, D.BURROW.fit);
    if (h) { a.hole = h.id; a.state = B_TOHOLE; a.speed = 0.9; a.bolted = false; return; }
    if (a.rng() < RB_DIG_P && D.aiDigStart(a, D.BURROW)) a.state = B_DIG;
  }
  rbBurrow(a, dt, scared, act) {
    const D = this.dig, r = a.rng;
    if (a.state === B_TOHOLE) {
      const h = D.node(a.hole);
      if (!h || !h.hole) { a.state = B_FORM; a.t = 2; return; }
      const ex = h.x - a.x, ez = h.z - a.z, d = Math.hypot(ex, ez), step = a.speed * dt;
      if (d <= Math.max(step, 0.03)) { if (D.aiEnter(a, h, a.bolted ? [20, 60] : [90, 240])) a.state = B_BURROW; else { a.state = B_FORM; a.t = 3; } a.spd = 0; return; }
      a.x += ex / d * step; a.z += ez / d * step; a.yaw = Math.atan2(ex, ez); a.spd = a.speed;
      a.amp = damp(a.amp, 1, 10, dt); a.phase += dt * TAU * a.speed / (a.speed > 2 ? 0.9 : 0.32); a.pose = damp(a.pose, 0, 8, dt);
      a.y = this.heights.atXZ(a.x, a.z);
      return;
    }
    if (a.state === B_DIG) { if (!D.aiDigStep(a, dt, scared)) { a.digK = 0; if (a.tun) a.state = B_BURROW; else { a.state = B_FORM; a.t = 5 + r() * 10; a.hx = a.x; a.hz = a.z; } } return; }
    if (!D.aiStep(a, dt, scared)) { a.state = B_FORM; a.t = act ? 1 : 20 + r() * 40; a.hx = a.x; a.hz = a.z; a.buried = false; }   // up at a hole: its form is there now
  }

  // ---- California vole ----------------------------------------------------------------------------
  // Up and down its runway (a.sx/sz to a.tx/tz; a.u where it is, 0-1, a.h where it is going): scurries, stops to
  // clip grass, sits up to eat; a low player within 4 m sends it down the runway, away, into a burrow (scaled out)
  // for a while. Any hour.
  voUpdate(a, dt, px, py, pz) {
    const r = a.rng, H = this.heights, L = Math.max(0.5, Math.hypot(a.tx - a.sx, a.tz - a.sz));
    a.t -= dt;
    const S = a.sp, T = this.threat(S, a, a.x, a.y, a.z, px, py, pz), tn = T.n; px = T.x; py = T.y; pz = T.z;   // the player or an AI hunter
    const near = py - a.y < 4 ? Math.hypot(a.x - px, a.z - pz) : Infinity;
    // the Dig game (dig.js): to a hole, through the tunnels, digging a burrow (the AI host's; the vole only)
    const D = ID[S] === VO ? this.dig : null, scared = this.danger(S, a, near, ID[S] === TC ? 5 : 4, tn);
    if (ID[S] !== VO && ID[S] !== SR) {   // HOH: the chipmunks are out by day, the deer mouse by night (a quarter of them about by day too; the shrew at any hour); otherwise down out of sight
      const day = atmo.sunDir.value.y > 0.02, out = ID[S] === TC || ID[S] === YC ? day : !day || (a.u1x ??= r()) < 0.25;
      if (!out) { a.state = VL_HIDE; a.t = Math.max(a.t, 2); }
    }
    if (D && (a.state === VL_TOHOLE || a.state === VL_TUN || a.state === VL_DIG)) return this.voBurrow(a, dt, scared, near);
    if (D && scared && a.state !== VL_HIDE) {   // alarmed with a hole within reach: down it (else the runway and the grass, as before)
      const h = D.holeNear(a.x, a.z, D.HOLE_SEEK, a); if (h) { a.hole = h.id; a.state = VL_TOHOLE; a.speed = 1.6; return this.voBurrow(a, dt, scared, near); }
    }
    if (D && a.state === VL_PAUSE && a.t <= 0 && !scared) {   // now and then a calm vole goes down a hole nearby, or (the AI host) digs a burrow
      const q = r();
      if (q < 0.08) { const h = D.holeNear(a.x, a.z, 3, a); if (h) { a.hole = h.id; a.state = VL_TOHOLE; a.speed = 0.45; return this.voBurrow(a, dt, scared, near); } }
      else if (q < 0.08 + D.AI_DIG_P && D.aiDigStart(a)) { a.state = VL_DIG; return this.voBurrow(a, dt, scared, near); }
    }
    if (scared && a.state !== VL_HIDE && !(a.state === VL_RUN && a.next === VL_HIDE)) {
      const d0 = Math.hypot(a.sx - px, a.sz - pz), d1 = Math.hypot(a.tx - px, a.tz - pz);
      a.h = d0 > d1 ? 0 : 1; a.speed = 1.6; a.state = VL_RUN; a.next = VL_HIDE;
    }
    let speed = 0, wantPose = 0;
    switch (a.state) {
      case VL_RUN: {   // along the runway, turned round at the small bodies' rate (PART_TURN.rodent): about on the spot first
        const dir = Math.sign(a.h - a.u), flee = a.next === VL_HIDE, RT = PART_TURN.rodent;
        speed = a.speed * this.drSteer(a, Math.atan2(a.tx - a.sx, a.tz - a.sz) + (dir < 0 ? Math.PI : 0), 12, dt, flee, flee ? RT.fast : RT.w);
        const du = speed * dt / L;
        if (Math.abs(a.h - a.u) <= Math.max(du, 1e-4)) { a.u = a.h; a.state = a.next; a.t = a.next === VL_HIDE ? 6 + r() * 14 : 1 + r() * 3; speed = 0; }
        else a.u += dir * du;
        break;
      }
      case VL_PAUSE:
        if (r() < dt * 1.5) { a.flickV = 1; a.eatK = EAT_PECK; }   // clipping grass, the nose at its foot
        if (a.t <= 0) {
          const q = r();
          if (q < 0.25) { a.state = VL_SIT; a.t = 1.5 + r() * 2.5; }
          else { let u = r(); if (Math.abs(u - a.u) < 0.3) u = a.u < 0.5 ? Math.min(1, a.u + 0.3 + r() * 0.4) : Math.max(0, a.u - 0.3 - r() * 0.4); a.h = u; a.speed = 0.35 + r() * 0.4; a.state = VL_RUN; a.next = VL_PAUSE; }
        }
        break;
      case VL_SIT: wantPose = 1; if (r() < dt * 2) a.flickV = 0.6; if (a.t <= 0) { a.state = VL_PAUSE; a.t = 1 + r() * 2; } break;
      case VL_HIDE: if (a.t <= 0 && near > 6) { a.state = VL_PAUSE; a.t = 2 + r() * 3; } break;
    }
    a.vis = a.state === VL_HIDE ? (a.vis < 0.03 ? 0 : damp(a.vis, 0, 14, dt)) : damp(a.vis, 1, 6, dt);
    a.x = a.sx + (a.tx - a.sx) * a.u; a.z = a.sz + (a.tz - a.sz) * a.u;
    // standing and turning: small shuffles of the fore feet round the hind feet (PART_TURN.rodent)
    const RT = PART_TURN.rodent, lever = 0.1 * a.size, tA = this.turnStep(a, dt, RT, speed < 0.05 && a.pose < 0.5 && a.state !== VL_HIDE, lever, 0.09);
    if (!tA) { a.amp = damp(a.amp, speed > 0.05 ? 1 : 0, 14, dt); a.phase += dt * TAU * speed / 0.09; }
    a.e2 = a.amp > 0.05 ? Math.atan2(a.wr * lever, Math.max(speed, RT.vMin)) : damp(a.e2 || 0, 0, 8, dt);   // the fore legs' step turned (aAnim2.z)
    a.spd = speed;
    a.pose = damp(a.pose, wantPose, 6, dt);
    a.y = H.atXZ(a.x, a.z) + 0.004 * Math.abs(Math.sin(a.phase)) * a.amp;
  }

  // The Dig game's vole (dig.js): VL_TOHOLE runs to its hole (a.hole) and goes down it, VL_TUN goes through the tunnels
  // (dig.aiStep: to the far end or a chamber, a wait, back up a hole to forage, or away down the other branches when a
  // pit opens the system), VL_DIG digs a burrow on the AI host (dig.aiDigStep). Out again: a runway from the hole.
  voBurrow(a, dt, scared, near) {
    const D = this.dig, r = a.rng;
    if (a.state === VL_TOHOLE) {
      const h = D.node(a.hole);
      if (!h || !h.hole) { a.state = VL_PAUSE; a.t = 1; this.voRunway(a); return; }
      const ex = h.x - a.x, ez = h.z - a.z, d = Math.hypot(ex, ez), step = a.speed * dt;
      if (d <= Math.max(step, 0.02)) { if (D.aiEnter(a, h)) a.state = VL_TUN; else { a.state = VL_PAUSE; a.t = 1; this.voRunway(a); } return; }
      a.x += ex / d * step; a.z += ez / d * step; a.yaw = Math.atan2(ex, ez); a.spd = a.speed;
      a.amp = damp(a.amp, 1, 14, dt); a.phase += dt * TAU * a.speed / 0.09; a.pose = damp(a.pose, 0, 8, dt); a.vis = damp(a.vis, 1, 6, dt);
      a.y = this.heights.atXZ(a.x, a.z) + 0.004 * Math.abs(Math.sin(a.phase)) * a.amp;
      return;
    }
    if (a.state === VL_DIG) { if (!D.aiDigStep(a, dt, scared)) { a.state = VL_PAUSE; a.t = 1 + r() * 2; } return; }
    if (!D.aiStep(a, dt, scared || near < 3)) { a.state = VL_PAUSE; a.t = 1 + r() * 2; a.buried = false; }
  }
  // a fresh runway through where the vole is (after a burrow or a hole that went)
  voRunway(a) {
    const r = a.rng, ang = r() * TAU, L = 2 + r() * 2;
    a.sx = a.x; a.sz = a.z; a.tx = a.x + Math.cos(ang) * L; a.tz = a.z + Math.sin(ang) * L; a.u = 0; a.h = 0; a.buried = false; a.tun = null;
  }

  // ---- wild turkey --------------------------------------------------------------------------------
  // The flock is the unit (g): it forages in a loose spread round its centre, now and then walks on 15-40 m to another
  // patch of open oak woodland (the birds strung out behind), flushes up into an oak from the player (TURKEY.flush, by
  // the player's species) and comes down after 25-60 s, and flies up to roost in a tall oak at dusk, down at dawn.
  tkFlushR() { return TURKEY.flush[this.observer] ?? TURKEY.flushOther; }
  flockUpdate(g, dt, px, pz) {
    const S = g.fsp ?? TK, r = this.groupRng(g, this.bySpecies[S]); if (!r) return;
    g.t -= dt; g.cool -= dt;
    const sun = atmo.sunDir.value.y, G = bg(S), walker = FLIGHTLESS.has(S);
    // a flightless flock (FLIGHTLESS) has no tree: the night on the ground where it is, standing still (it still runs from a threat)
    if (walker) { g.sleep = sun < 0.04 && !g.pilot; if (g.state === TF_TREE || g.state === TF_ROOST) { g.state = TF_FORAGE; g.t = 0; } }
    else if (sun < 0.04 && g.state !== TF_ROOST) {   // dusk: up to roost (a flushed flock already up stays in its tree)
      if (g.state === TF_TREE) g.state = TF_ROOST; else this.tkToTree(g, null, true);
      return;
    }
    if (g.state === TF_ROOST) { if (sun > 0.08) this.tkDown(g); return; }
    if (g.state === TF_TREE) { if (g.t <= 0) this.tkDown(g); return; }
    const near = g.near; g.near = false;
    if (near && g.cool <= 0 && !g.pilot) { this.tkFlush(g, g.nx ?? px, g.nz ?? pz); return; }   // away from the threat that was near
    if (g.pilot && (g.state === TF_FORAGE || g.state === TF_WALK)) {   // piloted: to the player's point, then forage there (pilot above)
      const ex = g.pilot.x - g.x, ez = g.pilot.z - g.z, d = Math.hypot(ex, ez);
      if (d > 2.5) { g.tx = g.pilot.x; g.tz = g.pilot.z; g.state = TF_WALK; g.speed = Math.min(2.6, 0.6 + d * 0.2) * G.speed; }
      else if (g.state === TF_WALK) { g.state = TF_FORAGE; g.t = 20 + r() * 40; g.speed = TURKEY.move[0] * G.speed; }
    }
    if (g.state === TF_FORAGE) {
      if (g.sleep) g.t = Math.max(g.t, 2);   // asleep: it stays where it is
      else if (g.t <= 0) {   // walk on 15-40 m to the best of a few spots among the oaks (open woodland), back toward home when strayed
        let best = -Infinity;
        for (let k = 0; k < 5; k++) {
          const ang = r() * TAU, d = 15 + r() * 25;
          let x = g.x + Math.cos(ang) * d, z = g.z + Math.sin(ang) * d;
          const hx = x - g.hx, hz = z - g.hz, hd = Math.hypot(hx, hz);
          if (hd > TURKEY.range) { x = g.hx + hx / hd * TURKEY.range; z = g.hz + hz / hd * TURKEY.range; }
          if (!this.landOK(x, z) || this.openness(x, z) < 0) continue;
          const can = this.tile.canopy.at(x, -z) / 100, sc = (G.open ? 1 - can * 3 : Math.min(1, can * 3) - Math.max(0, can - 0.7) * 2) + r() * 0.5;   // (a bird of open country: the least canopy)
          if (sc > best) { best = sc; g.tx = x; g.tz = z; }
        }
        if (best > -Infinity) { g.state = TF_WALK; g.run = false; g.speed = (TURKEY.move[0] + r() * (TURKEY.move[1] - TURKEY.move[0])) * G.speed; }
        else g.t = 10 + r() * 20;
      }
    } else if (g.state === TF_WALK) {
      const ex = g.tx - g.x, ez = g.tz - g.z, d = Math.hypot(ex, ez), step = g.speed * dt;
      if (d <= step) { g.state = TF_FORAGE; g.t = 20 + r() * 40; g.speed = TURKEY.move[0] * G.speed; g.run = false; }
      else { g.x += ex / d * step; g.z += ez / d * step; g.dx = ex / d; g.dz = ez / d; }
    }
  }
  // Flushed: up into the oak 12-70 m off that lies most nearly away from the threat; with none, the flock runs off.
  tkFlush(g, px, pz) {
    const S = g.fsp ?? TK, r = this.groupRng(g, this.bySpecies[S]);
    const ax = g.x - px, az = g.z - pz, al = Math.hypot(ax, az) || 1;
    if (FLIGHTLESS.has(S)) {   // a flightless flock runs: away at its cruise for 8-16 s of running (40-250 m), on land
      const G = bg(S), v = G.cruise || 2.2 * G.speed, L = clampN(v * (8 + 8 * r()), 40, 250);
      let ux = ax / al, uz = az / al;
      for (let k = 0; k < 6 && !this.landOK(g.x + ux * L, g.z + uz * L); k++) { const a2 = Math.atan2(uz, ux) + (k % 2 ? 1 : -1) * 0.5 * Math.ceil((k + 1) / 2); ux = Math.cos(a2); uz = Math.sin(a2); }
      g.tx = g.x + ux * L; g.tz = g.z + uz * L; g.dx = ux; g.dz = uz; g.state = TF_WALK; g.speed = v; g.run = true; g.cool = 3 + r() * 3;   // (still pressed after a few seconds: it runs on)
      return;
    }
    let best = null, bs = -Infinity;
    for (let k = 0; k < 6; k++) {
      const o = this.ringOak(g.x, g.z, 12, 70, r); if (!o || treeHeight(o) < 6) continue;
      const dx = o.x - g.x, dz = o.z - g.z, dl = Math.hypot(dx, dz) || 1, sc = (dx * ax + dz * az) / (dl * al) + 0.3 * r();
      if (sc > bs) { bs = sc; best = o; }
    }
    g.cool = 60 + r() * 60;
    this.emit('turkeyFlush', { group: g, x: g.x, y: this.heights.atXZ(g.x, g.z), z: g.z, tree: best });
    if (best) { this.tkToTree(g, best, false); return; }
    g.tx = g.x + ax / al * 40; g.tz = g.z + az / al * 40; g.dx = ax / al; g.dz = az / al; g.state = TF_WALK; g.speed = 2.2;
  }
  // The flock up into an oak (a flush; or at dusk the roost, a tall oak within 60 m, else the nearest): each bird to a
  // perch on top of a limb of the drawn wood 3 m or more up, else (the wood not known: beyond the near set) a place in
  // the crown, where it is out of sight once it gets there. At dusk with no oak in reach they are simply not drawn.
  tkToTree(g, oak, roost) {
    const r = this.groupRng(g, this.bySpecies[g.fsp ?? TK]); if (!r) return;
    if (!oak && roost) oak = this.randomOak(g.x, g.z, 60, r, null, 9) || this.nearestOak(g.x, g.z, 150);
    g.state = roost ? TF_ROOST : TF_TREE; g.t = TURKEY.tree[0] + r() * (TURKEY.tree[1] - TURKEY.tree[0]); g.tree = oak;
    let k = 0;
    for (const a of this.bySpecies[g.fsp ?? TK]) if (a.group === g) {
      a.down = 0;
      if (!oak) { a.state = T_PERCH; a.hidden = 1; continue; }
      const P = this.tkPerch(oak, k++, r);
      a.tx = P.x; a.ty = P.y; a.tz = P.z; a.perchYaw = P.yaw; a.hidden = P.hidden ? 1 : 0;
      a.state = T_WAIT; a.wait = roost ? r() * 8 : a.rank * 0.05 + r() * 0.8;
    }
  }
  tkPerch(oak, k, r) {
    const out = this._tkP ||= { x: 0, y: 0, z: 0, yaw: 0, hidden: false }, rec = this.sqWood(oak);
    if (rec) {
      const Q = this.flight.perchQuery(), L = rec.sqLimbs, q = this._tkQ ||= {};
      for (let n = 0; n < L.length; n++) {
        const l = L[(k + n) % L.length], b = Q.baseS(l.st), s = b + (l.s - b) * (0.2 + 0.45 * r());
        Q.at(l.st, s, q); if (q.r < 0.035) continue;
        const yaw = Math.atan2(q.dx, q.dz) + (r() < 0.5 ? 1 : -1) * Math.PI / 2;   // across the limb
        Q.top(l.st, s, q);
        if (q.y - this.heights.atXZ(q.x, q.z) < TURKEY.roostMinH) continue;
        out.x = q.x; out.y = q.y; out.z = q.z; out.yaw = yaw; out.hidden = false;
        return out;
      }
    }
    const H = treeHeight(oak), t = trunkAt(oak, forkHeight(oak), this._t), ang = r() * TAU, d = (0.15 + 0.15 * r()) * H;
    out.x = t.x + Math.sin(ang) * d; out.y = Math.max(t.y + 1, oak.y + H * (0.45 + 0.15 * r())); out.z = t.z + Math.cos(ang) * d;
    out.yaw = r() * TAU; out.hidden = true;
    return out;
  }
  // Down from the tree (after a flush, or at dawn) to the ground 12-27 m out, staggered.
  tkDown(g) {
    const r = this.groupRng(g, this.bySpecies[g.fsp ?? TK]); if (!r) return;
    const o = g.tree, dawn = g.state === TF_ROOST, ang = r() * TAU, d = 12 + r() * 15;
    let x = (o ? o.x : g.x) + Math.cos(ang) * d, z = (o ? o.z : g.z) + Math.sin(ang) * d;
    if (!this.landOK(x, z)) { x = o ? o.x + 3 : g.x; z = o ? o.z + 3 : g.z; }
    g.x = x; g.z = z; g.state = TF_FORAGE; g.t = 10 + r() * 20; g.tree = null;
    for (const a of this.bySpecies[g.fsp ?? TK]) if (a.group === g) {
      if (!o) { a.hidden = 0; a.state = T_FORAGE; a.down = 0; continue; }   // a roost with no oak: they were just not drawn
      a.tx = x + a.ox; a.tz = z + a.oz; a.ty = this.heights.atXZ(a.tx, a.tz);
      a.state = T_WAIT; a.wait = dawn ? r() * 10 : r() * 4; a.down = 1;
    }
  }
  tkUpdate(a, dt, px, py, pz) {
    const r = a.rng, g = a.group, H = this.heights;
    a.t -= dt;
    if (a.state === T_FORAGE || a.state === T_SCRATCH) {   // the player (or an AI hunter, threat()) close to a bird on the ground: the flock flushes
      const T = this.threat(a.sp, g, a.x, a.y, a.z, px, py, pz);   // (by its own slot: a stand-in notices and is hunted as itself)
      const dx = a.x - T.x, dy = a.y - T.y, dz = a.z - T.z, R = (T.who ? TURKEY.flushOther : this.tkFlushR()) * bg(a.sp).flushR;
      if (this.danger(a.sp, g, Math.sqrt(dx * dx + dy * dy + dz * dz), R, T.n)) { g.near = true; g.nx = T.x; g.nz = T.z; }
    }
    if (a.state === T_WAIT || a.state === T_FLY || a.state === T_PERCH) { a.turnC = null; a.yP = a.yaw; a.tq = 0; a.wr = 0; a.e2 = damp(a.e2 || 0, 0, 8, dt); }   // off the ground: no stepping turn
    if (a.state === T_WAIT) {   // a crouch (or a few seconds on the limb at dawn), then off
      a.wait -= dt; a.amp = damp(a.amp, 0, 8, dt); a.pose = damp(a.pose, 1, 8, dt);
      if (a.wait <= 0) {
        a.sx = a.x; a.sy = a.y; a.sz = a.z;
        const d = Math.hypot(a.tx - a.sx, a.tz - a.sz);
        a.dur = Math.max(1.4, (d + Math.max(0, a.ty - a.sy) * 1.5) / TURKEY.fly); a.u = 0; a.state = T_FLY; a.air = 1;
        a.peak = 0.6 + 0.03 * d;
      }
      return this.tkVis(a, dt);
    }
    if (a.state === T_FLY) {   // a heavy climb on beating wings, a glide on set wings, a few beats to land
      a.u = Math.min(1, a.u + dt / a.dur);
      const u = a.u, ox = a.x, oy = a.y, oz = a.z, up = a.ty > a.sy + 1;
      a.x = a.sx + (a.tx - a.sx) * u; a.z = a.sz + (a.tz - a.sz) * u;
      const k = up ? Math.sin(u * Math.PI / 2) : u * u * (3 - 2 * u);
      a.y = Math.max(H.atXZ(a.x, a.z) + 0.05, a.sy + (a.ty - a.sy) * k + a.peak * Math.sin(Math.PI * u));
      const beat = up ? u < 0.6 || u > 0.9 : u < 0.2 || u > 0.88;
      a.amp = damp(a.amp, beat ? 1 : 0, 14, dt); a.pose = damp(a.pose, 0, 12, dt);
      if (beat) a.phase += dt * TAU * TURKEY.beat; else a.phase = damp(a.phase, Math.round(a.phase / TAU) * TAU + 0.6, 6, dt);
      const vx = a.x - ox, vy = a.y - oy, vz = a.z - oz, vh = Math.hypot(vx, vz);
      if (vh > 1e-5) a.yaw = Math.atan2(vx, vz);
      a.pitch = -Math.atan2(vy, vh + 1e-5) * 0.5;
      if (u >= 1) {
        a.air = 0; a.pitch = 0;
        if (a.down) { a.down = 0; a.state = T_FORAGE; a.t = 1 + r() * 3; a.ox = a.x - g.x; a.oz = a.z - g.z; a.hidden = 0; }
        else { a.state = T_PERCH; a.yaw = a.perchYaw; }
      }
      return this.tkVis(a, dt);
    }
    if (a.state === T_PERCH) {   // in the tree: still, a look round now and then
      a.amp = damp(a.amp, 0, 8, dt); a.pose = damp(a.pose, 1, 6, dt);
      if (r() < dt * 0.15) a.flickV = 0.4;
      return this.tkVis(a, dt);
    }
    // on the ground: a slot round the flock's centre (strung out behind it on a walk); pecks and scratches
    // (a stand-in's speeds and leg cycles by its own gait over the kin's, BGAIT; a sleeping flightless flock stands)
    const G = bg(a.sp), K = Math.max(1, G.stride);
    let tx, tz;
    if (g.state === TF_WALK) {
      const back = ((a.rank % 5) * 1.6 + Math.floor(a.rank / 5) * 1.1) * K, side = a.oz * 0.4;
      tx = g.x - g.dx * back - g.dz * side; tz = g.z - g.dz * back + g.dx * side;
    } else {
      if (a.t <= 0 && !g.sleep) {
        a.t = 2 + r() * 5; a.ox += (r() - 0.5) * 2 * K; a.oz += (r() - 0.5) * 2 * K;
        const sp = TURKEY.spread * K, od = Math.hypot(a.ox, a.oz); if (od > sp) { a.ox *= sp / od; a.oz *= sp / od; }
      }
      tx = g.x + a.ox; tz = g.z + a.oz;
    }
    const ex = tx - a.x, ez = tz - a.z, d = Math.hypot(ex, ez);
    let speed = 0;
    if (a.state === T_SCRATCH) {   // two or three kicks back through the litter, then a look at what turned up
      a.scr -= dt; a.phase += dt * TAU * 2.4; a.amp = damp(a.amp, 0.8, 10, dt);
      if (a.scr <= 0 || d > 2) { a.state = T_FORAGE; a.flickV = 1; a.eatK = EAT_PECK; }
    } else if (d > 0.3 * K) {   // turned at the deer's rates (PART_TURN.turkey), on the spot first when well off its way
      const BT = PART_TURN.turkey, fast = g.speed > 2 * G.speed;
      speed = Math.min(g.state === TF_WALK ? g.speed * 1.4 : TURKEY.walk * G.speed, d * (g.run ? 2 : 0.8)) * this.drSteer(a, Math.atan2(ex, ez), 3, dt, fast, fast ? BT.fast : BT.w);
      a.x += ex / d * speed * dt; a.z += ez / d * speed * dt;
    } else if (g.sleep) { /* asleep on its feet */ }
    else if (r() < dt * 0.9) { a.flickV = 1; a.eatK = EAT_PECK; }   // peck
    else if (r() < dt * 0.25) { a.state = T_SCRATCH; a.scr = 0.7 + r() * 0.8; }
    // standing and turning: walking in place in short steps, the head leading the turn (PART_TURN.turkey; aAnim2.z)
    const BT = PART_TURN.turkey, tA = this.turnStep(a, dt, BT, speed < 0.05 && a.state !== T_SCRATCH, 0.3 * a.size * G.stride, TURKEY.stride * G.stride);
    if (a.state !== T_SCRATCH && !tA) { a.amp = damp(a.amp, speed > 0.05 ? Math.min(1, 0.45 + speed / G.speed * 0.6) : 0, 6, dt); a.phase += dt * TAU * speed / (TURKEY.stride * G.stride); }
    a.e2 = damp(a.e2 || 0, Math.max(-BT.leadMax, Math.min(BT.leadMax, a.wr * BT.lead)), 10, dt);
    a.spd = speed;
    a.pose = damp(a.pose, 1, 6, dt); a.pitch = damp(a.pitch, 0, 6, dt);
    a.y = H.atXZ(a.x, a.z);
    this.tkVis(a, dt);
  }
  tkVis(a, dt) {   // hidden in the crown (the wood not known): out of sight once it is up there
    const off = a.hidden && (a.state === T_PERCH || (a.state === T_FLY && a.u > 0.85 && !a.down));
    a.vis = off ? (a.vis < 0.03 ? 0 : damp(a.vis, 0, 8, dt)) : damp(a.vis, 1, 6, dt);
  }

  // ---- California ground squirrel -----------------------------------------------------------------
  // The colony (g) is the unit: its burrow mouths (g.burrows, drawn by placeBurrows), one sentinel at a time sitting bolt
  // upright at a burrow for 15-60 s (g.watch) while the others feed low within a few metres of their own burrow, sit up
  // now and then and move on in short runs. A threat (a raven or hawk within GSQ.raptor m, the player of any other
  // species within GSQ.player m; or night) sends them all running for the nearest burrow, where they vanish; 20-40 s
  // after it has gone they come up again one by one, sit at the mouth a moment and go back to feeding.
  colonyUpdate(g, dt, px, py, pz) {
    const S = g.sp ?? GS;   // the ground squirrel's colony, or the marmots' (HOH): the members are of g.sp
    const r = this.groupRng(g, this.bySpecies[S]); if (!r) return;
    g.t -= dt; g.watch -= dt;
    const H = this.heights, gy = H.atXZ(g.x, g.z);
    const R = (this.observer === 'corvus_corax' || this.observer === 'buteo_jamaicensis' ? GSQ.raptor : GSQ.player) + GSQ.spread;
    let threat = this.danger(S, g, Math.sqrt((px - g.x) ** 2 + (py - gy) ** 2 + (pz - g.z) ** 2), R);
    if (!threat) {   // an AI hunter of ground squirrels (threat(); the player out of it): a raptor at GSQ.raptor m, others at GSQ.player
      const T = this.threat(S, g, g.x, gy, g.z, 1e7, 1e7, 1e7), h = T.who;
      if (h) threat = this.danger(S, g, Math.sqrt((T.x - g.x) ** 2 + (T.y - gy) ** 2 + (T.z - g.z) ** 2), (ID[h.sp] === HK || ID[h.sp] === RV ? GSQ.raptor : GSQ.player) + GSQ.spread, T.n);
    }
    if (!threat) for (const h of this.bySpecies[HK]) if ((h.x - g.x) ** 2 + (h.y - gy) ** 2 + (h.z - g.z) ** 2 < (GSQ.raptor + GSQ.spread) ** 2) { threat = true; break; }
    const night = atmo.sunDir.value.y < 0.06;
    g.threat = threat;
    if ((threat || night) && g.state === C_OK) {
      g.state = C_ALARM; g.sentinel = null;
      for (const a of this.bySpecies[S]) if (a.group === g && a.state !== G_DOWN) this.gsDive(a, a.state === G_SENTRY ? 0 : 0.15 + r() * 0.5);
      if (threat) this.emit('gsAlarm', { group: g, x: g.x, y: gy, z: g.z });
    }
    if (g.state !== C_OK) {
      if (threat || night) g.t = GSQ.down[0] + r() * (GSQ.down[1] - GSQ.down[0]);   // down while it lasts, then 20-40 s more
      else if (g.t <= 0) {
        g.state = C_OK; g.watch = 4 + r() * 6;
        for (const a of this.bySpecies[S]) if (a.group === g) { a.state = G_DOWN; a.t = r() * 8; a.up = 1; }
      }
      return;
    }
    if (g.watch <= 0 || !g.sentinel || g.sentinel.group !== g || !this.alive(g.sentinel)) {   // a new sentinel
      const old = g.sentinel; let pick = null, seen = 0;
      for (const a of this.bySpecies[S]) if (a.group === g && a !== old && (a.state === G_FEED || a.state === G_SIT)) { seen++; if (r() * seen < 1) pick = a; }
      if (old && old.state === G_SENTRY) { old.state = G_FEED; old.t = 1 + r() * 3; }
      g.sentinel = pick; g.watch = GSQ.watch[0] + r() * (GSQ.watch[1] - GSQ.watch[0]);
      if (pick) {
        let b = pick.hb, bd = Infinity;
        for (const c of g.burrows) { const d = Math.hypot(c.x - pick.x, c.z - pick.z); if (d < bd) { bd = d; b = c; } }
        const ang = r() * TAU; pick.tx = b.x + Math.cos(ang) * 0.2; pick.tz = b.z + Math.sin(ang) * 0.2;
        pick.speed = 1.2; pick.state = G_HOP; pick.next = G_SENTRY;
      }
    }
  }
  gsDive(a, wait) {
    const g = a.group; let b = a.hb, bd = Infinity;
    for (const c of g.burrows) { const d = Math.hypot(c.x - a.x, c.z - a.z); if (d < bd) { bd = d; b = c; } }
    a.tx = b.x; a.tz = b.z; a.state = G_DIVE; a.wait = wait; a.up = 0;
  }
  gsUpdate(a, dt) {
    const r = a.rng, g = a.group, H = this.heights;
    a.t -= dt;
    let speed = 0, pose = 0;
    switch (a.state) {
      case G_FEED:   // low in the grass, head down picking seeds; now and then a few steps on, or a sit-up to look
        if (r() < dt * 1.2) { a.flickV = 1; a.eatK = EAT_PECK; }
        if (a.t <= 0) {
          if (r() < 0.2) { a.state = G_SIT; a.t = 1 + r() * 3; }
          else {
            const b = a.hb, ang = r() * TAU, d = r() * 6;
            a.tx = b.x + Math.cos(ang) * d; a.tz = b.z + Math.sin(ang) * d; a.speed = GSQ.feed[0] + r() * (GSQ.feed[1] - GSQ.feed[0]);
            a.state = G_HOP; a.next = G_FEED;
          }
        }
        break;
      case G_HOP: case G_DIVE: {
        if (a.state === G_DIVE && a.wait > 0) { a.wait -= dt; pose = 0.4; break; }   // a startled look first
        const ex = a.tx - a.x, ez = a.tz - a.z, d = Math.hypot(ex, ez);
        speed = a.state === G_DIVE ? GSQ.run : a.speed;
        if (d <= speed * dt + 0.02) {
          a.x = a.tx; a.z = a.tz; speed = 0;
          if (a.state === G_DIVE) a.state = G_DOWN;
          else { a.state = a.next; a.t = 2 + r() * 4; }
        } else {   // turned at the small bodies' rates (PART_TURN.rodent), on the spot first when well off its way
          const RT = PART_TURN.rodent, dive = a.state === G_DIVE;
          speed *= this.drSteer(a, Math.atan2(ex, ez), 12, dt, dive, dive ? RT.fast : RT.w);
          a.x += ex / d * speed * dt; a.z += ez / d * speed * dt;
        }
        break;
      }
      case G_SIT: pose = 0.75; if (a.t <= 0) { a.state = G_FEED; a.t = 2 + r() * 4; } break;
      case G_SENTRY: pose = 1; if (a.wy !== a.wy && r() < dt * 0.35) a.wy = a.yaw + (r() - 0.5) * 1.4; break;   // bolt upright, turning to look (below)
      case G_DOWN:
        if (a.up && a.t <= 0) { a.up = 0; a.state = G_PEEK; a.t = 2 + r() * 3; a.x = a.hb.x; a.z = a.hb.z; a.yaw = a.yP = r() * TAU; }   // (up out of sight: no turn)
        break;
      case G_PEEK: pose = 0.6; if (a.t <= 0) { a.state = G_FEED; a.t = 1 + r() * 3; } break;
    }
    a.vis = a.state === G_DOWN ? (a.vis < 0.03 ? 0 : damp(a.vis, 0, 18, dt)) : damp(a.vis, 1, a.state === G_PEEK ? 3 : 6, dt);
    if (a.state === G_SENTRY || a.state === G_SIT || a.state === G_FEED || a.state === G_PEEK) this.turnTo(a, dt, PART_TURN.rodent); else a.wy = NaN;
    // standing and turning: the bound at low amplitude, the fore feet hopping round the hind feet (PART_TURN.rodent)
    const RT = PART_TURN.rodent, lever = 0.2 * a.size, tA = this.turnStep(a, dt, RT, speed < 0.05 && a.pose < 0.5 && a.state !== G_DOWN, lever, 0.16);
    if (!tA) { a.amp = damp(a.amp, speed > 0.05 ? 1 : 0, 12, dt); a.phase += dt * TAU * speed / (speed > 2 ? 0.32 : 0.16); }
    a.e2 = a.amp > 0.05 ? Math.atan2(a.wr * lever, Math.max(speed, RT.vMin)) : damp(a.e2 || 0, 0, 8, dt);   // the fore legs' step turned (aAnim2.z)
    a.spd = speed;
    a.pose = damp(a.pose, pose, 5, dt);
    a.y = H.atXZ(a.x, a.z) - this.drops[a.sp] * Math.max(0, a.pose) * a.size;
  }
  // The burrow mouths of the live colonies (a dark hole in a ring of bare dirt, tilted to the slope).
  placeBurrows() {
    const B = this.burrows, H = this.heights, M = this._m, q = this._q, p = this._p, s = this._s.setScalar(1);
    const up = this._up ||= new THREE.Vector3(0, 1, 0), n = this._bn ||= new THREE.Vector3(), cap = B.instanceMatrix.count;
    let k = 0;
    for (const g of this.colonies) for (const b of g.burrows) {
      if (k >= cap) break;
      n.set(H.atXZ(b.x - 0.3, b.z) - H.atXZ(b.x + 0.3, b.z), 0.6, H.atXZ(b.x, b.z - 0.3) - H.atXZ(b.x, b.z + 0.3)).normalize();
      this._e.set(0, b.yaw, 0, 'YXZ'); q.setFromUnitVectors(up, n).multiply((this._q2 ||= new THREE.Quaternion()).setFromEuler(this._e));
      p.set(b.x, H.atXZ(b.x, b.z) + 0.006, b.z); M.compose(p, q, s); M.toArray(B.instanceMatrix.array, k * 16); k++;
    }
    B.count = k; B.instanceMatrix.needsUpdate = true; this.burrowN = k;
  }

  // ---- western fence lizard -----------------------------------------------------------------------
  // Each lizard has a site (spawnCell: a rock of the cell's plan, an oak or pine trunk, or the open ground beside one)
  // and is placed on it (lzResolve) the first time it comes within the cull distance of the eye: on a rock, the highest
  // of a few downward rays on the rock's drawn close tier (its own instance matrix and geometry, read only), the
  // surface's normal for its up; on a trunk, the bark perch.js gives at 0.2-1.5 m (the drawn wood), belly to it, head
  // up the stem (or down it, one in three); on the ground, the terrain's normal. Active (lzOn) March to October while
  // the sun is up and the air is 15-34 C; else not drawn. Basks flat (longer in cool air), sits alert with head flicks,
  // turns, moves a little on a trunk or the ground; males push up every 10-30 s (3-8 bobs at 2 Hz). A player within
  // 2 m: a dash of a few tenths of a second (away over the rock, up the trunk, or to its rock or tree) and it is gone
  // into a crack for 30 s, back at its spot once the player is 3.5 m off.
  lzMonth() { return this.month >= 3 && this.month < 11; }
  lzSites(x, z, cx, cn, rnd) {
    const sites = [], R = typeof window !== 'undefined' ? window.__we?.rocks : null;
    if (R?.enabled && R.on) {
      const res = R.res, i = Math.floor(cx / res), j = Math.floor((this.tile.size - cn) / res);
      if (i >= 0 && j >= 0 && i < R.W && j < R.W) {
        const id = j * R.W + i, p = R.plans.has(id) ? R.plans.get(id) : R.plan(i, j);   // the rocks' own cached plan
        if (p) {
          const cand = [];
          for (const it of p.out) cand.push({ it, role: 'close' });
          for (const it of p.bould) if (it.s >= 0.45) cand.push({ it, role: 'bclose' });
          cand.sort((a, b) => b.it.s - a.it.s);
          const n = Math.min(cand.length, 1 + Math.floor(rnd() * 3));
          for (let k = 0; k < n; k++) sites.push({ kind: 'rock', role: cand[k].role, item: cand[k].it, x: cand[k].it.x, z: cand[k].it.z });
        }
      }
    }
    const o = this.nearestOak(x, z, 18);
    if (o && o.cls !== 'sapling' && rnd() < 0.7) sites.push({ kind: 'trunk', tree: o, x: o.x, z: o.z });
    const pine = this.conifers.length ? this.nearestConifer(x, z, 18) : null;
    if (pine && rnd() < 0.6) sites.push({ kind: 'trunk', tree: pine, x: pine.x, z: pine.z });
    if (sites.length && rnd() < 0.5) {   // the sunny open ground beside one of them
      const b = sites[Math.floor(rnd() * sites.length)], ang = rnd() * TAU, d = 1 + rnd() * 2;
      sites.push({ kind: 'ground', x: b.x + Math.cos(ang) * d, z: b.z + Math.sin(ang) * d, near: b });
    }
    if (!sites.length && this._near) sites.push({ kind: 'ground', x, z });   // summoned
    return sites;
  }
  // The salamanders' sites (HOH): the damp floor at the foot of a conifer (the logs and roots it stands among, a proxy
  // until the forest's fallen logs are queryable) and the open floor beside it; a dash goes back toward the trunk.
  amphSites(x, z, rnd) {
    const sites = [], o = this.conifers.length ? this.nearestConifer(x, z, 20) : null;
    if (o) {
      const ang = rnd() * TAU, d = (o.trunkR || 0.4) + 0.3 + rnd() * 1.2;
      sites.push({ kind: 'ground', x: o.x + Math.cos(ang) * d, z: o.z + Math.sin(ang) * d, near: { x: o.x, z: o.z } });
    }
    if (rnd() < 0.6 || !sites.length) sites.push({ kind: 'ground', x: x + (rnd() - 0.5) * 8, z: z + (rnd() - 0.5) * 8, near: o ? { x: o.x, z: o.z } : null });
    return sites;
  }
  lzResolve(a) {
    const S = a.site, r = a.rng, H = this.heights;
    const h = a.home ||= { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, fx: 0, fy: 0, fz: 1 };
    let fx = Math.sin(r() * TAU), fy = 0, fz = 0; fz = Math.sqrt(1 - fx * fx) * (r() < 0.5 ? -1 : 1);
    if (S.kind === 'rock') {
      const R = window.__we?.rocks, m = R?.meshes.get(`${S.role}|${S.item.key}`);
      const items = m?.visible ? m.userData.items : null, q = items ? items.indexOf(S.item) : -1;
      if (q < 0 || q >= m.count) { a.home = null; return false; }
      const M = this._lzM ||= new THREE.Matrix4(), tmp = this._lzMesh ||= new THREE.Mesh(), ray = this._lzRay ||= new THREE.Raycaster(), hits = this._lzHits ||= [];
      const nm = this._lzN ||= new THREE.Matrix3(), n = this._lzV ||= new THREE.Vector3();
      M.fromArray(m.instanceMatrix.array, q * 16); tmp.geometry = m.geometry; tmp.material = m.material; tmp.matrixWorld.copy(M); nm.getNormalMatrix(M);
      const s = S.item.s; let best = null;
      for (let k = 0; k < 6; k++) {
        const ang = r() * TAU, d = Math.sqrt(r()) * 0.35 * s, x = S.item.x + Math.cos(ang) * d, z = S.item.z + Math.sin(ang) * d;
        ray.ray.origin.set(x, M.elements[13] + 3 * s + 2, z); ray.ray.direction.set(0, -1, 0); ray.near = 0; ray.far = 3 * s + 6;
        hits.length = 0; tmp.raycast(ray, hits);
        if (!hits.length) continue;
        n.copy(hits[0].face.normal).applyMatrix3(nm).normalize();
        if (n.y < 0.45) continue;
        if (!best || hits[0].point.y > best.y) best = { x: hits[0].point.x, y: hits[0].point.y, z: hits[0].point.z, nx: n.x, ny: n.y, nz: n.z };
      }
      tmp.geometry = null;
      if (!best) { a.home = null; return false; }
      Object.assign(h, best);
    } else if (S.kind === 'trunk') {
      const Q = this.flight.perchQuery?.(), rec = Q?.recAt(S.tree.x, S.tree.z);
      if (!rec) { a.home = null; return false; }
      const g = H.atXZ(S.tree.x, S.tree.z), ang = r() * TAU, y = g + 0.2 + r() * 1.3;
      const hit = Q.nearOn(rec, S.tree.x + Math.sin(ang) * 1.2, y, S.tree.z + Math.cos(ang) * 1.2, 1.5, 0.05);
      if (!hit || hit.ay - g > 1.8 || hit.ay - g < 0.1) { a.home = null; return false; }
      const off = hit.r + 0.002;
      h.x = hit.ax + hit.nx * off; h.y = hit.ay + hit.ny * off; h.z = hit.az + hit.nz * off; h.nx = hit.nx; h.ny = hit.ny; h.nz = hit.nz;
      const sg = (hit.dy < 0 ? -1 : 1) * (r() < 0.33 ? -1 : 1);   // head up the stem, one in three down it
      fx = hit.dx * sg; fy = hit.dy * sg; fz = hit.dz * sg;
    } else {
      h.x = S.x; h.z = S.z; this.groundNormal(h.x, h.z, h); h.y = H.atXZ(h.x, h.z);
    }
    const d = fx * h.nx + fy * h.ny + fz * h.nz; fx -= h.nx * d; fy -= h.ny * d; fz -= h.nz * d;
    const L = Math.hypot(fx, fy, fz) || 1; h.fx = fx / L; h.fy = fy / L; h.fz = fz / L;
    this.lzHome(a);
    return true;
  }
  groundNormal(x, z, out) {
    const H = this.heights, nx = H.atXZ(x - 0.25, z) - H.atXZ(x + 0.25, z), nz = H.atXZ(x, z - 0.25) - H.atXZ(x, z + 0.25), L = Math.hypot(nx, 0.5, nz);
    out.nx = nx / L; out.ny = 0.5 / L; out.nz = nz / L; return out;
  }
  lzHome(a) {
    const h = a.home; a.x = h.x; a.y = h.y; a.z = h.z;
    a.N ||= new THREE.Vector3(); a.F ||= new THREE.Vector3(); a.N.set(h.nx, h.ny, h.nz); a.F.set(h.fx, h.fy, h.fz);
    this.lzOrient(a);
  }
  // pitch, yaw and roll (YXZ) of the body: up the surface normal N, forward F (in the surface)
  lzOrient(a) {
    const N = a.N, F = a.F; F.addScaledVector(N, -F.dot(N)).normalize();
    this._sqM.makeBasis(this._sqX.crossVectors(N, F), N, F); this._sqE.setFromRotationMatrix(this._sqM, 'YXZ');
    a.pitch = this._sqE.x; a.yaw = this._sqE.y; a.roll = this._sqE.z;
  }
  lzNext(a) {
    const r = a.rng, q = r(), cool = this.airT < 24;
    if (q < (cool ? 0.45 : 0.2)) { a.state = L_BASK; a.t = 5 + r() * (cool ? 20 : 8); }
    else if (q < 0.7) { a.state = L_ALERT; a.t = 2 + r() * 6; }
    else if (q < 0.85 || a.site.kind === 'rock') { a.state = L_TURN; a.u = 0; a.dur = 0.3 + r() * 0.3; a.turn = (r() < 0.5 ? -1 : 1) * (0.5 + r() * 1.5); }
    else { a.state = L_MOVE; a.u = 0; a.dur = 0.2 + r() * 0.4; a.mdir = r() < 0.5 ? 1 : -1; }
  }
  lzSprint(a, px, py, pz) {
    const r = a.rng, S = a.site, N = a.N, F = this._lzF ||= new THREE.Vector3();
    if (S.kind === 'trunk') F.copy(a.F).multiplyScalar(a.F.y < 0 ? -1 : 1);   // up the trunk and round it
    else if (S.kind === 'ground' && S.near) F.set(S.near.x - a.x, 0, S.near.z - a.z);   // to its rock or tree
    else F.set(a.x - px, 0, a.z - pz);   // away over the rock
    F.addScaledVector(N, -F.dot(N)); if (F.lengthSq() < 1e-6) F.copy(a.F);
    a.F.copy(F.normalize()); this.lzOrient(a);
    a.state = L_SPRINT; a.u = 0; a.dur = 0.25 + r() * 0.3; a.flick = 0; a.fl = 0;
  }
  lzUpdate(a, dt, px, py, pz) {
    if (REPT[a.sp] === 'water' || REPT[a.sp] === 'walk') return this.rpUpdate(a, dt, px, py, pz);
    if (REPT[a.sp] === 'snake') return this.snUpdate(a, dt, px, py, pz);
    const r = a.rng, H = this.heights, amph = ID[a.sp] !== LZ, k = SZ[a.sp] || 1;   // amph: the salamanders (HOH): out in cool damp air, never basking, slow; k: a stand-in's size
    a.t -= dt;
    if (!(amph ? this.amOn : a.sp < STATIC_N ? this.lzOn : this.lzWarm)) { a.vis = a.vis < 0.03 ? 0 : damp(a.vis, 0, 10, dt); a.amp = 0; return; }   // cold, dark or out of season (the salamanders: freezing or hot and dry)
    if (!a.home) {   // placed the first time it is near the eye (a budget per frame; retried while the rock or wood is not drawn)
      if (a.tries > 0) { a.tries -= dt; return; }
      if (this.lzBudget <= 0) return;
      this.lzBudget--;
      if (!this.lzResolve(a)) {
        a.fails = (a.fails || 0) + 1; a.tries = 0.5;
        if (a.fails > 6 && a.site.kind !== 'ground') a.site = { kind: 'ground', x: a.site.x + 1.5, z: a.site.z + 0.5, near: a.site };
        return;
      }
      a.state = this.airT < 24 ? L_BASK : L_ALERT; a.t = r() * 8; a.vis = 0.001;
    }
    const T = this.threat(a.sp, a, a.x, a.y, a.z, px, py, pz), tn = T.n; px = T.x; py = T.y; pz = T.z;   // the player or an AI hunter
    const dx = a.x - px, dy = a.y - py, dz = a.z - pz, near = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (this.danger(a.sp, a, near, amph ? 1.2 : LIZ.flee * Math.sqrt(k), tn) && a.state !== L_SPRINT && a.state !== L_HIDE) this.lzSprint(a, px, py, pz);
    let speed = 0, pose = 0, bend = 0, turnW = 0;
    switch (a.state) {
      case L_HIDE:
        if (a.t <= 0 && near > LIZ.flee * Math.sqrt(k) + 1.5) { this.lzHome(a); a.state = L_ALERT; a.t = 3 + r() * 5; }
        break;
      case L_BASK: pose = amph ? -0.3 : this.airT < 27 ? -0.95 : -0.6; if (r() < dt * 0.15) a.fl = (r() - 0.5) * 1.2; if (a.t <= 0) this.lzNext(a); break;
      case L_ALERT: if (r() < dt * 0.9) a.fl = (r() - 0.5) * 2; if (a.t <= 0) this.lzNext(a); break;
      case L_PUSH: {   // a bout of push-ups, the head bobbing with them
        a.u += dt; const k = a.u * LIZ.bobHz; pose = 0.5 - 0.5 * Math.cos(TAU * k); a.fl = 0;
        if (k >= a.bobs) { a.state = L_ALERT; a.t = 2 + r() * 4; }
        break;
      }
      case L_TURN: {   // a quick turn on the spot (at most PART_TURN.lizard.w rad/s), the body curved into it by the turn rate, the legs stepping round
        const LT = PART_TURN.lizard;
        if (a.u === 0) a.dur = Math.max(a.dur, Math.abs(a.turn) / LT.w);
        a.u += dt; const w = a.turn / a.dur;
        a.F.applyAxisAngle(a.N, w * dt); this.lzOrient(a); bend = Math.max(-LT.bendMax, Math.min(LT.bendMax, w * LT.bendK)); turnW = w;
        if (a.u >= a.dur) { a.state = L_ALERT; a.t = 1 + r() * 4; }
        break;
      }
      case L_MOVE: {   // a few steps on the trunk (along it) or the ground, staying near its spot (a salamander's slow walk)
        a.u += dt; speed = amph ? 0.04 : 0.6; if (amph && a.u < dt * 1.5) a.dur *= 6;
        const h = a.home, nx = a.x + a.F.x * a.mdir * speed * dt, nz = a.z + a.F.z * a.mdir * speed * dt, ny = a.y + a.F.y * a.mdir * speed * dt;
        if (Math.hypot(nx - h.x, ny - h.y, nz - h.z) < (a.site.kind === 'trunk' ? 0.4 : 1.2)) {
          a.x = nx; a.z = nz;
          if (a.site.kind === 'trunk') a.y = ny; else { a.y = H.atXZ(a.x, a.z); this.groundNormal(a.x, a.z, this._gn ||= {}); a.N.set(this._gn.nx, this._gn.ny, this._gn.nz); this.lzOrient(a); }
        } else a.u = a.dur;
        if (a.u >= a.dur) { a.state = L_ALERT; a.t = 1 + r() * 3; }
        break;
      }
      case L_SPRINT: {   // the dash: legs a blur, the body and tail whipping, then into the crack (a salamander: a wriggle under the litter)
        a.u += dt; speed = amph ? 0.2 : LIZ.dash;
        a.x += a.F.x * speed * dt; a.y += a.F.y * speed * dt; a.z += a.F.z * speed * dt;
        if (a.site.kind === 'ground') a.y = H.atXZ(a.x, a.z);
        if (a.u >= a.dur) { a.state = L_HIDE; a.t = LIZ.hide; }
        break;
      }
    }
    if (a.male && (a.state === L_ALERT || a.state === L_BASK)) {   // males: a push-up bout every 10-30 s
      a.next -= dt;
      if (a.next <= 0) { a.state = L_PUSH; a.u = 0; a.bobs = LIZ.bobs[0] + Math.floor(r() * (LIZ.bobs[1] - LIZ.bobs[0] + 1)); a.next = LIZ.push[0] + r() * (LIZ.push[1] - LIZ.push[0]); }
    }
    a.fl = (a.fl || 0) * Math.exp(-1.5 * dt);
    a.flick = damp(a.flick, a.fl, 12, dt);
    a.bend = damp(a.bend || 0, bend, 10, dt);
    a.vis = a.state === L_HIDE ? (a.vis < 0.05 ? 0 : damp(a.vis, 0, 25, dt)) : damp(a.vis, 1, 4, dt);
    a.wr = turnW;
    if (turnW) {   // the turn's step: the sprawl gait at low amplitude at the rate of the feet's travel round it (lever the 4 cm half length)
      const T = PART_TURN.lizard.turn, aw = Math.abs(turnW), tAmp = T.amp[0] + (T.amp[1] - T.amp[0]) * Math.min(1, Math.max(0, (aw - T.on) / (2 - T.on)));
      a.amp = damp(a.amp, tAmp, 20, dt);
      a.phase += dt * TAU * Math.min(T.hz[1], Math.max(T.hz[0], aw * 0.04 * a.size / (tAmp * LIZ.stride)));
    } else {
      a.amp = damp(a.amp, speed > 0.05 ? Math.min(1, speed / LIZ.dash + 0.3) : 0, 20, dt);
      a.phase += dt * TAU * Math.min(12, speed / (LIZ.stride * k));
    }
    a.pose = a.state === L_PUSH ? pose : damp(a.pose, pose, 4, dt);
  }
  // ---- a tile's own large reptiles (fauna.json `reptile` 'water' or 'walk'; REPT) -----------------------------------------
  // The fence lizard's machine places them (its cells: a crocodilian's kept to water, WATERY) and this runs them, drawn on
  // the reptile template (animalModels.js 'sprawler', 'tortoise'):
  //   water  a crocodilian: its home a spot on the bank beside water at least 0.3 m deep within 40 m of the cell's point
  //          (waterSpot; the bank the nearest dry ground to it), lying flat on its belly (pose -0.95, the bask) facing
  //          the water in the basking hours (RP.croc.bask), in the water the rest of the day and the night: floating with
  //          its back awash (pose -0.95, legs out), now and then swimming slowly to another spot near home (the tail
  //          sculling, aAnim2.y), walking out to bask at a slow high walk. A player within RP.croc.flee m of one on the
  //          bank sends it into the water at RP.croc.dash m/s, where it sinks to its eyes until the player is gone.
  //   walk   a tortoise: wanders the open ground near its home at RP.tortoise.walk m/s, stops to graze (the head down),
  //          rests long spells (out of its hours, ACT, and the midday heat); a player within RP.tortoise.flee m stops it
  //          still, the head down, until the player is twice as far.
  // A body's length (for the stride and its draft) is the drawn model's (extras.rig.length_m), else the stand-in's.
  rpLen(a) { return this.drawn[a.sp]?.model?.rig?.piv?.length_m || 0.18 * (SZ[a.sp] || 1); }
  rpSpawn(s, base, x, z, rnd, keep) {
    const croc = REPT[s] === 'water';
    if (croc) {
      const w = this.waterSpot(x, z, 0, 40, 0.3, 50, rnd, 24) || (this._near ? { x, z, d: 0 } : null);
      if (!w) return;
      const bank = this.rpBank(w.x, w.z, rnd) || (this._near ? { x: w.x, z: w.z } : null);
      if (!bank) return;
      const n = grpN(s, 1 + (rnd() < 0.3 ? 1 : 0), rnd);
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        const ang = Math.atan2(w.x - bank.x, w.z - bank.z), side = (m - (n - 1) / 2) * 3;
        a.hx = bank.x + Math.cos(ang) * side; a.hz = bank.z - Math.sin(ang) * side; a.wx = w.x; a.wz = w.z; a.face = ang;
        a.size = 0.8 + rnd() * 0.35; a.vis = 1; a.male = 0; a.state = RP_LIE; a.t = rnd() * 20;
        a.x = a.hx; a.z = a.hz; a.y = this.heights.atXZ(a.x, a.z); a.yaw = ang + (rnd() - 0.5) * 0.6; a.pose = -0.95; a.N ||= new THREE.Vector3(0, 1, 0); a.F ||= new THREE.Vector3();
      }, keep);
    } else {
      const n = grpN(s, 1, rnd);
      for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
        a.hx = x + (rnd() - 0.5) * 10; a.hz = z + (rnd() - 0.5) * 10; a.size = 0.85 + rnd() * 0.3; a.vis = 1; a.male = 0;
        a.x = a.hx; a.z = a.hz; a.y = this.heights.atXZ(a.x, a.z); a.yaw = rnd() * TAU; a.state = RP_GRAZE; a.t = rnd() * 10; a.pose = 0;
        a.N ||= new THREE.Vector3(0, 1, 0); a.F ||= new THREE.Vector3();
      }, keep);
    }
  }
  // The nearest dry ground to a point in the water (x, z scene axes), out to 12 m, or null.
  rpBank(x, z, rnd) {
    const a0 = rnd() * TAU;
    for (let d = 1; d <= 12; d += 1) for (let k = 0; k < 12; k++) {
      const a = a0 + k * TAU / 12, bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
      if (waterDepthAt(bx, -bz) <= 0) { const ex = bx + Math.cos(a) * 0.5 * d, ez = bz + Math.sin(a) * 0.5 * d; return { x: (bx + ex) / 2, z: (bz + ez) / 2 }; }   // a little up the bank
    }
    return null;
  }
  // Toward (tx, tz) at speed v (m/s), turning at most w rad/s: the yaw, the C-bend by the turn, the position. True when there.
  rpSteer(a, tx, tz, v, w, dt) {
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    if (d < Math.max(0.3, v * dt * 1.5)) { a.bend = 0; return true; }
    const want = Math.atan2(dx, dz), turn = wrapAngle(want - a.yaw), step = Math.max(-w * dt, Math.min(w * dt, turn));
    a.yaw += step; a.bend = Math.max(-0.8, Math.min(0.8, step / Math.max(dt, 1e-3) * 0.3));
    const go = v * Math.max(0, Math.cos(turn)) * dt; a.x += Math.sin(a.yaw) * go; a.z += Math.cos(a.yaw) * go; a.spd = go / Math.max(dt, 1e-3);
    return false;
  }
  // The body's attitude on the ground (the slope under it) or level in the water
  rpOrient(a, wet) {
    if (wet) { a.pitch = 0; a.roll = 0; return; }
    a.N ||= new THREE.Vector3(); a.F ||= new THREE.Vector3();
    this.groundNormal(a.x, a.z, this._gn ||= {}); a.N.set(this._gn.nx, this._gn.ny, this._gn.nz); a.F.set(Math.sin(a.yaw), 0, Math.cos(a.yaw));
    this.lzOrient(a);
  }
  rpUpdate(a, dt, px, py, pz) {
    const r = a.rng, H = this.heights, croc = REPT[a.sp] === 'water', C = croc ? RP.croc : RP.tortoise, L = this.rpLen(a) * a.size;
    a.t -= dt; a.spd = 0;
    const T = this.threat(a.sp, a, a.x, a.y, a.z, px, py, pz), near = Math.hypot(a.x - T.x, a.z - T.z);
    const scared = this.danger(a.sp, a, near, C.flee, T.n);
    let speed = 0, pose = 0, wet = false;
    if (croc) {
      const hr = this.hour, bask = C.bask.some(([h0, h1]) => hr >= h0 && hr < h1);
      const depth = waterDepthAt(a.x, -a.z);
      if (scared && (a.state === RP_LIE || a.state === RP_WALK) && !a.toWater) { a.state = RP_WALK; a.toWater = true; a.tx = a.wx; a.tz = a.wz; a.dash = true; }
      switch (a.state) {
        case RP_LIE:   // flat on the bank, the head to the water; now and then a turn of the head
          pose = -0.95; if (r() < dt * 0.05) a.fl = (r() - 0.5) * 0.8;
          if (a.t <= 0) { if (!bask) { a.state = RP_WALK; a.toWater = true; a.tx = a.wx; a.tz = a.wz; a.dash = false; } else a.t = 10 + r() * 30; }
          break;
        case RP_WALK: {   // a slow high walk, to the water or out onto the bank
          speed = a.dash ? C.dash : C.walk;
          if (this.rpSteer(a, a.tx, a.tz, speed, a.dash ? 2 : 0.7, dt) || (a.toWater && depth > 0.25)) {
            if (a.toWater) { a.state = a.dash ? RP_SINK : RP_FLOAT; a.t = a.dash ? 30 + r() * 30 : 20 + r() * 40; a.toWater = false; a.dash = false; }
            else { a.state = RP_LIE; a.t = 20 + r() * 60; a.yaw = Math.atan2(a.wx - a.x, a.wz - a.z); }
          }
          break;
        }
        case RP_FLOAT: case RP_SINK:   // awash at the surface, or sunk to the eyes after a fright
          pose = -0.95; wet = true; if (r() < dt * 0.04) a.fl = (r() - 0.5) * 0.6;
          if (a.t <= 0) {
            if (a.state === RP_SINK && near < C.flee * 2) { a.t = 10; break; }
            if (bask && near > C.flee * 2) { a.state = RP_WALK; a.toWater = false; a.dash = false; a.tx = a.hx; a.tz = a.hz; }
            else {
              const w = this.waterSpot(a.wx, a.wz, 2, 20, 0.3, 50, r, 10);
              if (w) { a.state = RP_SWIM; a.tx = w.x; a.tz = w.z; } else { a.state = RP_FLOAT; a.t = 20 + r() * 40; }
            }
          }
          break;
        case RP_SWIM:   // a slow swim to another spot near home, the tail sculling
          pose = -0.95; wet = true; speed = C.swim;
          if (this.rpSteer(a, a.tx, a.tz, speed, 0.5, dt) || waterDepthAt(a.x, -a.z) < 0.15) { a.state = RP_FLOAT; a.t = 20 + r() * 60; }
          break;
      }
      const surf = this.surfAt(a.x, a.z), g = H.atXZ(a.x, a.z), back = (this.drawn[a.sp]?.model?.rig?.piv?.back_y || 0.13 * this.rpLen(a)) * a.size;
      wet = wet || (a.state === RP_WALK && waterDepthAt(a.x, -a.z) > 0.25);
      // in the water: the back awash (floating) or only the eyes above it (sunk); never below the bed
      a.y = wet ? Math.max(g, surf - back * (a.state === RP_SINK ? 0.95 : 0.75)) : g;
    } else {
      const act = ACT[a.sp] ? actAt(a.sp, this.hour) : true;
      if (scared && a.state !== RP_HIDE) { a.state = RP_HIDE; a.t = 5; }
      switch (a.state) {
        case RP_HIDE: pose = -0.4; if (a.t <= 0 && near > C.flee * 2) { a.state = RP_REST; a.t = 3 + r() * 5; } break;
        case RP_REST: pose = -0.2; if (a.t <= 0) { if (act) { a.state = RP_WALK; this.rpWander(a, r); } else a.t = 30 + r() * 60; } break;
        case RP_GRAZE:   // the head low, turning from one bite to the next
          pose = -0.25; if (r() < dt * 0.6) a.fl = (r() - 0.5) * 1.2;
          if (a.t <= 0) { if (!act || r() < 0.2) { a.state = RP_REST; a.t = 30 + r() * 90; } else { a.state = RP_WALK; this.rpWander(a, r); } }
          break;
        case RP_WALK:
          speed = C.walk;
          if (this.rpSteer(a, a.tx, a.tz, speed, 0.4, dt) || a.t <= 0) { a.state = RP_GRAZE; a.t = 5 + r() * 20; }
          break;
      }
      a.y = H.atXZ(a.x, a.z);
    }
    this.rpOrient(a, wet);
    a.fl = (a.fl || 0) * Math.exp(-1.0 * dt);
    a.flick = damp(a.flick, a.fl, 6, dt);
    a.amp = damp(a.amp, speed > 0.02 ? (wet ? 0.25 : croc ? (a.dash ? 0.9 : 0.5) : 0.6) : 0, 6, dt);
    a.phase += dt * TAU * speed / Math.max(0.02, C.stride * L);
    a.pose = damp(a.pose, pose, 3, dt);
    a.vis = damp(a.vis, 1, 4, dt);
  }
  rpWander(a, r) {
    const ang = r() * TAU, d = 2 + r() * 6;
    a.tx = a.hx + Math.cos(ang) * d; a.tz = a.hz + Math.sin(ang) * d; a.t = 60 + r() * 60;
  }
  // ---- a tile's own snakes (fauna.json `reptile` 'snake'; REPT) ---------------------------------------------------------
  // Drawn on the snake template (animalModels.js SNAKE_BODY): the body bent along its centreline. Each has its cover (the
  // fence lizard's sites: a rock of the cell's plan, the foot of an oak or a pine, else a patch of the cell's ground) and
  // basks in the open within SNK.range m of it while it is warm (lzWarm, the basking lizards' rule): stretched out in a gentle S,
  // or coiled flat when the air is under SNK.cool C; now and then it glides to another spot (the travelling wave: the
  // phase advanced by the wave number times the distance, so the wave stands on the ground and the body slides along its
  // own track, the head leading; a turn bends it in a C). A player within SNK.alert x the flight distance raises its head
  // to watch; within the flight distance (SNK.flee m x the root of its length) it dashes to its cover and is gone (not
  // drawn, not present) until the player is twice as far and a while has passed. Cold, dark or out of its hours: in cover.
  // The body follows the ground: pitched along the chord between its ends, the middle raised or lowered by the ground's
  // hump or hollow under it (aAnim2.z).
  snSpawn(s, base, x, z, cx, cn, rnd, keep) {
    const sites = this.lzSites(x, z, cx, cn, rnd), c = sites.find(q => q.kind !== 'ground') || sites[0] || { x, z };
    const n = grpN(s, 1, rnd);
    for (let m = 0; m < n; m++) this.add(`${base}:${m}`, s, rnd, a => {
      const ang = rnd() * TAU, d = 1.5 + rnd() * 2;
      a.cx = c.x + Math.cos(ang) * 0.6; a.cz = c.z + Math.sin(ang) * 0.6;   // its cover, beside the rock or the trunk
      a.hx = c.x + Math.cos(ang) * d; a.hz = c.z + Math.sin(ang) * d;   // its basking spot
      a.x = a.hx; a.z = a.hz; a.y = this.heights.atXZ(a.x, a.z); a.yaw = rnd() * TAU; a.size = 0.85 + rnd() * 0.3;
      a.state = SN_BASK; a.t = rnd() * 40; a.coil = this.airT < SNK.cool ? 1 : 0; a.pose = a.coil; a.hand = rnd() < 0.5 ? -1 : 1;
      a.vis = 1; a.male = 0; a.sag = 0; a.N ||= new THREE.Vector3(0, 1, 0); a.F ||= new THREE.Vector3();
    }, keep);
  }
  snGo(a, tx, tz, state, t) { a.state = state; a.tx = tx; a.tz = tz; a.t = t; }
  snUpdate(a, dt, px, py, pz) {
    const r = a.rng, H = this.heights, L = this.rpLen(a) * a.size, mkg = SPECIES[a.sp].mass_kg || 0.4;
    const fk = clampN((0.4 / Math.max(mkg, 0.02)) ** 0.1, 0.5, 1.1), N = this.drawn[a.sp]?.model?.rig?.k;
    a.t -= dt; a.spd = 0;
    const out = this.lzWarm;   // an ectotherm's day is its warmth (as the basking lizards'), not the slot's diet-guessed hours
    const T = this.threat(a.sp, a, a.x, a.y, a.z, px, py, pz), near = Math.hypot(a.x - T.x, a.z - T.z), fleeD = SNK.flee * Math.sqrt(Math.max(0.2, L));
    const shown = a.state !== SN_HIDE;
    // a hooded snake (its model's hood block: hood.js) displays before it flees: reared, the hood spread, facing the threat
    const hood = shown && a.state !== SN_FLEE && out ? Hood.hoodOf(this.drawn[a.sp]?.model) : null;
    const disp = hood ? Hood.aiStep(this, a, hood, dt, T, near, this.danger(a.sp, a, near, fleeD, T.n), L, fleeD, SN_STATES) : null;
    if (!hood) { a.hoodT = 0; if (a.state === Hood.SN_DISPLAY) { a.state = SN_BASK; a.t = 5; } }
    if (disp === 'flee') { this.snGo(a, a.cx, a.cz, SN_FLEE, 6); a.coil = 0; }
    else if (disp === 'hold') { /* the display holds: neither the flight nor the watch below */ }
    else if (shown && a.state !== SN_FLEE && this.danger(a.sp, a, near, fleeD, T.n)) { this.snGo(a, a.cx, a.cz, SN_FLEE, 6); a.coil = 0; }
    else if (shown && (a.state === SN_BASK || a.state === SN_CRAWL && !a.toCover) && near < fleeD * SNK.alert && T.n) { a.state = SN_ALERT; a.t = 3 + r() * 5; a.yaw += wrapAngle(Math.atan2(T.x - a.x, T.z - a.z) - a.yaw) * 0.3; }
    if (!out && (a.state === SN_BASK || a.state === SN_ALERT || a.state === SN_CRAWL && !a.toCover)) { this.snGo(a, a.cx, a.cz, SN_CRAWL, 60); a.toCover = true; a.coil = 0; }
    let speed = 0, gait = 0, pose = a.coil;
    switch (a.state) {
      case SN_BASK:   // lying still in the sun; a turn of the head now and then
        if (r() < dt * 0.08) a.fl = (r() - 0.5) * 1.4;
        if (a.t <= 0) {
          if (r() < 0.6) { const ang = r() * TAU, d = 1 + r() * SNK.range; this.snGo(a, a.cx + Math.cos(ang) * d, a.cz + Math.sin(ang) * d, SN_CRAWL, SNK.crawl_s[0] + r() * (SNK.crawl_s[1] - SNK.crawl_s[0])); a.toCover = false; a.coil = 0; }
          else { a.t = SNK.bask[0] + r() * (SNK.bask[1] - SNK.bask[0]); a.coil = this.airT < SNK.cool ? (r() < 0.75 ? 1 : 0) : (r() < 0.2 ? 1 : 0); }
        }
        break;
      case Hood.SN_DISPLAY: pose = 0; break;   // reared, the hood spread (hood.js aiStep set the facing and the target)
      case SN_ALERT:   // the fore body raised, watching
        pose = -0.8; if (r() < dt * 0.5) a.fl = (r() - 0.5) * 0.8;
        if (a.t <= 0) { a.state = SN_BASK; a.t = 10 + r() * 30; }
        break;
      case SN_CRAWL: case SN_FLEE: {   // gliding to a spot, or dashing for cover
        const flee = a.state === SN_FLEE; pose = 0; gait = flee ? 1 : 0.7; speed = (flee ? SNK.dash : SNK.crawl) * fk;
        const there = this.rpSteer(a, a.tx, a.tz, speed, flee ? 3 : 1.2, dt);
        if (there || a.t <= 0) {
          if (flee || a.toCover) { a.state = SN_HIDE; a.t = SNK.hide[0] + r() * (SNK.hide[1] - SNK.hide[0]); a.toCover = false; }
          else { a.state = SN_BASK; a.t = SNK.bask[0] + r() * (SNK.bask[1] - SNK.bask[0]); a.coil = this.airT < SNK.cool ? (r() < 0.75 ? 1 : 0) : (r() < 0.2 ? 1 : 0); }
        }
        break;
      }
      case SN_HIDE:   // in cover, out of sight
        pose = 0;
        if (a.t <= 0 && out && near > fleeD * 2) { const ang = r() * TAU, d = 1 + r() * SNK.range * 0.5; this.snGo(a, a.cx + Math.cos(ang) * d, a.cz + Math.sin(ang) * d, SN_CRAWL, 20); a.toCover = false; a.coil = 0; }
        else if (a.t <= 0) a.t = 5 + r() * 10;
        break;
    }
    if (speed === 0) a.bend = 0;
    a.y = H.atXZ(a.x, a.z);
    this.rpOrient(a, false);
    // the body on the ground: pitched along the chord between its ends, its middle by the hump or hollow under it
    const c = clamp01(a.pose), h2 = 0.5 * L * (1 - 0.75 * c), sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
    const hf = H.atXZ(a.x + sy * h2, a.z + cy * h2), hb = H.atXZ(a.x - sy * h2, a.z - cy * h2), mid = (hf + hb) / 2;
    a.pitch = -Math.atan2(hf - hb, 2 * h2);
    a.sag = (a.y - mid) / Math.max(a.size, 1e-3) * (1 - c); a.y = mid + (a.y - mid) * c;
    if (a.state !== Hood.SN_DISPLAY) a.fl = (a.fl || 0) * Math.exp(-1.0 * dt);
    a.flick = damp(a.flick, a.fl, 5, dt);
    a.amp = damp(a.amp, gait, 3, dt);
    const waves = N ? N.restN + (N.waveN - N.restN) * clamp01(a.amp) : 1;
    a.phase += dt * TAU * waves * speed / Math.max(0.05, L);   // the wave stands on the ground as the body slides through it
    a.pose = damp(a.pose, pose, a.state === SN_ALERT ? 4 : 0.8, dt);
    a.vis = a.state === SN_HIDE ? (a.vis < 0.03 ? 0 : damp(a.vis, 0, 6, dt)) : damp(a.vis, 1, 3, dt);
  }
  // ---- Pacific banana slug (HOH) ------------------------------------------------------------------
  // Crawls over the wet forest floor at a few millimetres a second, wandering in slow curves, and rests a while with its
  // eyestalks out and swaying; a body within half a metre (a touch) pulls the head in (pose -1) for half a minute. Out in
  // cool damp air (amOn: the salamanders' rule); on a freezing or hot dry day it is under the litter (not drawn). The
  // procedural slug (animalModels.js buildSlug) has no legs: the sway is the flick on its head, the crawl the motion alone.
  slUpdate(a, dt, px, py, pz) {
    const r = a.rng, H = this.heights;
    a.t -= dt;
    const near = Math.hypot(a.x - px, a.y - py, a.z - pz);
    if (near < 0.5 && a.state !== SL_IN) { a.state = SL_IN; a.t = 20 + r() * 20; }
    let speed = 0, pose = 0;
    if (a.state === SL_IN) { pose = -1; if (a.t <= 0 && near > 1) { a.state = SL_REST; a.t = 5 + r() * 10; } }
    else if (a.state === SL_REST) { if (a.t <= 0) { a.state = SL_CRAWL; a.t = 30 + r() * 90; a.turn = (r() - 0.5) * 0.02; } }
    else {
      speed = 0.004 * a.size; a.yaw += (a.turn || 0) * dt;
      if (r() < dt * 0.02) a.turn = (r() - 0.5) * 0.03;
      a.x += Math.sin(a.yaw) * speed * dt; a.z += Math.cos(a.yaw) * speed * dt;
      if (a.t <= 0) { a.state = SL_REST; a.t = 20 + r() * 60; }
    }
    a.amp = 0; a.phase += dt * 0.8;
    a.flick = a.state === SL_IN ? damp(a.flick, 0, 4, dt) : 0.35 * Math.sin(this.time * 0.7 + a.rock * 7) * (a.state === SL_REST ? 1 : 0.4);   // the head and eyestalks sway
    a.pose = damp(a.pose, pose, 3, dt); a.spd = speed;
    const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), hf = H.atXZ(a.x + sy * 0.08, a.z + cy * 0.08), hb = H.atXZ(a.x - sy * 0.08, a.z - cy * 0.08);
    a.pitch = -Math.atan2(hf - hb, 0.16);
    a.y = (hf + hb) * 0.5;
    a.vis = this.amOn ? damp(a.vis, 1, 2, dt) : (a.vis < 0.03 ? 0 : damp(a.vis, 0, 2, dt));
  }
  // ---- what an animal is doing (activities.js: one vocabulary for every machine) ------------------------------------------
  // The machine slot s runs (update()'s dispatch by KIN, a reptile's way by REPT): a key of DOING.
  machineOf(s) {
    const k = KIN[s];
    if (k === SQ) return 'sq';
    if (k === WP || k === WF) return 'wp';
    if (k === RV) return 'rv';
    if (k === DR || k === BK) return 'dr';
    if (k === FX || k === CY || k === ML || k === BE) return 'mm';
    if (k === RB) return 'rb';
    if (k === JR) return 'jk';
    if (k === VO) return 'vo';
    if (k === TK) return 'tk';
    if (k === GS) return 'gs';
    if (k === LZ) return REPT[s] === 'water' || REPT[s] === 'walk' ? 'rp' : REPT[s] === 'snake' ? 'sn' : 'lz';
    if (k === QU || k === MQ) return 'qu';
    if (k === SJ || k === ST) return 'sj';
    if (k === HK) return 'hk';
    if (k === BS) return 'sl';
    return 'tv';
  }
  // A slot's archetype: the fauna slot's own (fauna.json), else the static cast's (activities.js STATIC_ARCHETYPE).
  archetypeOf(s) { const sp = SPECIES[s]; return sp?.archetype || STATIC_ARCHETYPE[sp?.code] || ''; }
  // A lion's or a bear's family (the static spawns: a mother and her young; a stand-in's group is grown, GRP): 'mother'
  // (the leader with young beside her), 'cub', or ''.
  youngOf(a) {
    const g = a.group; if (!g || GRP[a.sp] || (ID[a.sp] !== ML && ID[a.sp] !== BE)) return '';
    if (g.leader !== a) return 'cub';
    for (const b of this.list) if (b !== a && b.group === g && !b.dead) return 'mother';
    return '';
  }
  // 'act' or 'act:how' (activities.js ACT): the state's row in DOING, refined by context.
  doingOf(a) {
    if (a.dead) return 'rest:dead';
    const s = a.sp, m = this.machineOf(s), st = a.state, g = a.group, J = HOH[s], day = atmo.sunDir.value.y > 0.05;
    let d = DOING[m]?.[st] || 'rest';
    switch (m) {
      case 'sq': if (a.scared) d = st === S_SIT ? 'hide:freeze' : st === S_RUN ? 'flee' : st === S_CLIMB ? 'flee:tree' : d; break;
      case 'wp': if (st === W_CLING && a.task === T_STORE && a.carry && a.tree === a.anchor) d = 'forage:cache'; break;
      case 'rv':
        if (st === R_GROUND) d = a.feedOn ? 'forage:carcass' : a.task === T_STORE ? 'forage:cache' : d;
        else if (st === R_SOAR && a.carr) d = 'forage:circle';
        else if (st === R_PERCH && a.perchY == null) d = 'perch:ground';
        break;
      case 'dr': if (st === D_WALK && g?.fleeT > 0) d = 'flee:group'; break;
      case 'mm':
        if (a.swim > 0.5) { d = 'swim'; break; }   // the otter in the water
        if (st === M_MOVE && a.hunt) d = 'hunt:approach';
        else if (st === M_MOVE && a.carr) d = 'travel:carcass';
        else if (st === M_SNIFF && a.carr) d = 'forage:carcass';
        else if (st === M_STAND && a.watch > 0) d = 'alert:stare';
        if (d !== 'alert:stare' && (st === M_BED || st === M_STAND) && this.youngOf(a) === 'mother') d = st === M_BED ? 'young:bed' : 'young:guard';
        break;
      case 'tk': {
        const fs = g?.state;
        if (st === T_FLY) d = a.down ? 'fly:down' : 'fly:up';
        else if (st === T_PERCH || st === T_WAIT && !a.down && fs !== TF_FORAGE) d = fs === TF_ROOST ? 'rest:roost' : 'perch';
        else if (st !== T_SCRATCH) d = fs === TF_WALK ? 'travel' : 'forage';
        break;
      }
      case 'qu': {   // the coveys; the water birds' (HOH water): the heron stalks or waits, the divers swim, the dabblers dabble
        const W = J?.water ? J : null;
        if (st === Q_FORAGE) d = W ? (W.edge ? (g?.state === G_RUN ? 'hunt:stalk' : 'hunt:watch') : W.dive ? 'swim' : 'forage:dabble') : g?.state === G_RUN ? 'travel' : 'forage';
        else if (st === Q_FLY && FLIGHTLESS.has(s)) d = 'flee';
        break;
      }
      case 'sj':   // the trunk birds probe the bark; the kingfisher watches the water and dives; a night bird roosts by day, hunts by night
        if (st === J_PERCH) d = J?.trunk ? 'forage:bark' : J?.water ? 'hunt:perch' : J?.night ? (day ? 'rest:roost' : 'hunt:perch') : d;
        else if (st === J_GROUND && J?.water) d = 'hunt:dive';
        break;
      case 'tv': if (a.carr) d = 'forage:circle'; break;
      case 'lz': if (ID[s] !== LZ && d === 'bask') d = 'rest'; break;   // the amphibians never bask
      case 'sn': if (st === SN_BASK && a.coil) d = 'bask:coil'; else if (st === SN_CRAWL && a.toCover) d = 'travel:cover'; break;
    }
    // the hour: a day bird perched in the dark is roosting
    if (d.startsWith('perch') && atmo.sunDir.value.y < -0.05 && !J?.night) {
      const fam = familyOf(this.archetypeOf(s), m);
      if (BIRD_FAMILIES.has(fam) && fam !== 'owl') d = 'rest:roost';
    }
    return d;
  }
  // What it is doing, as one of activities.js ACT ('rest', 'forage', 'hunt', ...): for the sniff, the hunt, the identify
  // cards and the shared animals (a mirror's state is the host's).
  doing(a) { return parseDoing(this.doingOf(a)).act; }
  // { act, how }: the act and its manner ('graze', 'stalk', 'carcass', ...).
  doingDetail(a) { return parseDoing(this.doingOf(a)); }
  get acts() { return ACTIVITY; }   // the vocabulary (activities.js ACT), for a caller without the import: animals.doing(a) === animals.acts.HUNT
  // What an animal is doing, in a few words (identify.js species cards): activities.js say() from the act, the archetype
  // and the moment (the habitat under it, its group, a mother's young, its prey); a species' own lines first (PHRASES).
  activity(a) {
    const { act, how } = this.doingDetail(a), s = a.sp, m = this.machineOf(s), sp = SPECIES[s], prey = a.hunt || a.prey;
    let n = 1;
    if (a.group) for (const b of this.list) if (b !== a && b.group === a.group && BASE[b.sp] === BASE[s] && !b.dead) n++;
    return say(act, how, { code: sp.code, archetype: this.archetypeOf(s), machine: m, habitat: this.tile?.habitat?.at?.(a.x, -a.z) | 0, groupN: n,
      young: m === 'mm' ? this.youngOf(a) : '', mass: sp.mass_kg || 0, prey: prey && !prey.dead && SPECIES[prey.sp] ? SPECIES[prey.sp].one : '' });
  }
  codeOf(a) { return SPECIES[a.sp].code; }
  // Drawn and in view now (identify.js picks only these).
  shown(a) { return this.meshes[a.sp].visible && !a.culled && a.vis > 0.3 && this.present(a); }
  // Is this one present (the HUD and the cards): not down a burrow, not hidden in a crack or a crown, not too cold.
  present(a) {
    if (REPT[a.sp] === 'water' || REPT[a.sp] === 'walk') return a.vis > 0.3;
    if (REPT[a.sp] === 'snake') return a.vis > 0.3 && a.state !== SN_HIDE;
    if (ID[a.sp] === LZ) return (a.sp < STATIC_N ? this.lzOn : this.lzWarm) && a.state !== L_HIDE;
    if (KIN[a.sp] === LZ) return this.amOn && a.state !== L_HIDE;   // the salamanders
    if (ID[a.sp] === BS) return a.vis > 0.3;   // the slug: not under the litter
    if (ID[a.sp] === CM) return a.state !== Q_DIVE;   // a merganser under the water
    if (KIN[a.sp] === VO) return !a.buried && a.state !== VL_HIDE;   // the chipmunk and deer mouse below, out of sight
    if (KIN[a.sp] === GS) return a.state !== G_DOWN;
    if (ID[a.sp] === TK) return a.vis > 0.3;
    if (ID[a.sp] === VO) return !a.buried;   // down its tunnels (dig.js)
    return true;
  }

  // debugging: a group of a species (code, SPECIES index, or its one/DRAWN name: 'gray fox', 'fox', 'buck', 'lion', 'bear',
  // 'mountain quail' or 'mountain-quail' or 'mquail'; 'quail' is the California quail)
  // d m ahead of the camera, kept through rebuilds until clearSummoned(). Returns the new animals.
  summon(which, d = 12, at = null) {   // at: { x, z } there instead of d m ahead of the camera
    const k = typeof which === 'number' ? which : SPECIES.findIndex((sp, i) => sp.code === which && sp.variantOf === undefined || sp.one === which || DRAWN[i]?.name === which || DRAWN[i]?.param === which || DRAWN[i]?.alias === which);
    if (k < 0) return null;
    const C = this.camera, dir = new THREE.Vector3(); C.getWorldDirection(dir); dir.y = 0; dir.normalize();
    const x = at ? at.x : C.position.x + dir.x * d, z = at ? at.z : C.position.z + dir.z * d, keep = new Set(), n = ++this.debugN;
    const rnd = mulberry32(hash(n, 7, 9999 + k)), before = new Set(this.byId.keys());
    if (ID[k] === ML) this.spawnLionGroup(`${k}:dbg${n}`, x, z, rnd, keep, k);
    else if (ID[k] === BE) this.spawnBearGroup(`${k}:dbg${n}`, x, z, rnd, keep, k);
    else { this._forceBuck = ID[k] === BK || ID[k] === EB; this._near = true; this.spawnCell(ID[k] === BK ? DR : ID[k] === EB ? EL : ID[k] === WF ? WP : k, 'dbg', n, x, -z, rnd, keep, 0); this._forceBuck = this._near = false; }
    for (const id of keep) this.debugIds.add(id);
    this.dirty = true;
    const fresh = [...this.byId.values()].filter(a => !before.has(a.id));
    if (ID[k] === RV) fresh.forEach((a, i) => {   // ravens come down: standing on the ground a while at the spot
      a.x = x + (i ? 0.9 : 0); a.z = z + (i ? 0.5 : 0); a.y = this.heights.atXZ(a.x, a.z); a.yaw = rnd() * TAU;
      a.state = R_PERCH; a.t = 30 + rnd() * 30; a.pose = 1; a.amp = 0; a.pitch = 0; a.roll = 0; a.fly = 0; a.perchY = null; a.air = 0;
    });
    return fresh;
  }
  clearSummoned() { this.debugIds.clear(); this.dirty = true; }

  // The animal of a species nearest to (x, y, z) within maxR, or null (for sound.js: calls placed on
  // real birds). No allocation.
  nearestOf(code, x, y, z, maxR = Infinity) {
    const s = INDEX[code]; if (s === undefined || !this.meshes[s].visible) return null;
    const arr = this.bySpecies[s]; let best = null, bd = maxR * maxR;
    for (let k = 0; k < arr.length; k++) { const a = arr[k], dx = a.x - x, dy = a.y - y, dz = a.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < bd) { bd = d2; best = a; } }
    return best;
  }
  // Every animal of a species within maxR of (x, y, z), pushed into out (cleared first). For sound.js.
  within(code, x, y, z, maxR, out = []) {
    out.length = 0;
    const s = INDEX[code]; if (s === undefined || !this.meshes[s].visible) return out;
    const arr = this.bySpecies[s], r2 = maxR * maxR;
    for (let k = 0; k < arr.length; k++) { const a = arr[k], dx = a.x - x, dy = a.y - y, dz = a.z - z; if (dx * dx + dy * dy + dz * dz < r2) out.push(a); }
    return out;
  }
  // ---- the spirit's bodies (see the header) --------------------------------------------------------------
  // The playable animal nearest (x, y, z) within r of its body (a raven in the air within rAir: it is catchable at
  // speed), other than `skip` (an id), or null: info() of it. Any species (PLAYABLE).
  playableNear(x, y, z, r = 2.5, rAir = 4, skip = null) {
    let best = null, bd = Infinity;
    for (const s of PLAYABLE) {
      if (!this.meshes[s].visible) continue;
      const arr = this.bySpecies[s];
      for (let k = 0; k < arr.length; k++) {
        const a = arr[k]; if (a.culled || a.dead || a.remote || a.id === skip || !this.present(a)) continue;   // not the dead: no body to take; not another player's
        const R = a.air ? rAir : r, dx = a.x - x, dy = a.y + BODY_Y[s] * (a.air ? 0 : 1) - y, dz = a.z - z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < R * R && d2 < bd) { bd = d2; best = a; }
      }
    }
    return best ? this.info(best) : null;
  }
  // Where and how a playable animal is, for the player to carry on from: species code and sex, position (its origin:
  // the feet on the ground or bark, the body in the air), yaw in the flight's frame (forward -z at 0; the animals'
  // forward is +z), speed, and where: 'air', 'ground', 'trunk' (a squirrel on the bole: tree, face, h), 'tree' (a
  // squirrel out on the wood), 'cling' (a woodpecker on the bark: tree, face, h) or 'top' (perched up in a tree).
  info(a) {
    const s = a.sp, g = this.heights.atXZ(a.x, a.z);
    const o = { id: a.id, code: SPECIES[s].code, sex: ID[s] === WF ? 'female' : ID[s] === WP ? 'male' : null, x: a.x, y: a.y, z: a.z,
      yaw: wrapAngle(a.yaw + Math.PI), pitch: 0, speed: 0, where: 'ground', tree: a.tree || null, face: a.face, h: a.h, anchor: a.anchor || null,
      size: a.size, soaring: false };
    if (ID[s] === SQ) {
      if ((a.state === S_CLIMB || a.state === S_DOWN || a.state === S_RAIDP) && !a.path && a.tree) o.where = 'trunk';
      else if (a.y - g > 0.4) o.where = 'tree';
    } else if (ID[s] === RV) {
      if (a.state === R_SOAR) { o.where = 'air'; o.speed = 10; }
      else if (a.state === R_GLIDE || a.state === R_CLIMB) { o.where = 'air'; o.speed = Math.min(25, Math.hypot(a.tx - a.sx, a.ty - a.sy, a.tz - a.sz) / Math.max(0.5, a.dur)); }
      else o.where = a.perchY !== null && a.y - g > 0.5 ? 'top' : 'ground';
      if (o.where === 'air') o.pitch = -a.pitch;   // the animals' pitch is nose down positive
    } else if (ID[s] === WP || ID[s] === WF) {
      if (a.state === W_CLING || a.state === S_RAIDP) o.where = 'cling';
      else if (a.state === W_FLY || a.state === W_MOB) { o.where = 'air'; o.speed = a.state === W_FLY ? Math.min(12, a.speed / Math.max(0.5, a.dur)) : 8; }
      else o.where = a.y - g < 0.3 ? 'ground' : 'top';
    } else {   // the rest (groundControl.js, flierControl.js): in the air, up a tree or a rock, or on the ground
      o.where = a.air ? 'air' : a.y - g > 0.5 ? 'top' : 'ground';
      if (o.where === 'air') {
        o.pitch = -a.pitch;
        o.soaring = a.state === H_SOAR || a.state === V_SOAR || a.state === V_GLIDE;
        const k = KIN[s];   // (the Hoh batch by its kin: the eagle as the hawk, the water birds as the quail)
        o.speed = ID[k] === HK || ID[s] === TV ? (a.state === H_STOOP ? 24 : a.state === H_PULL ? a.speed : a.V || 9)
          : ID[k] === QU || ID[k] === MQ ? (HOH[s]?.flyV ?? 13) : ID[s] === TK ? TURKEY.fly : Math.min(14, Math.hypot(a.tx - a.sx, a.tz - a.sz) / Math.max(0.5, a.dur));
      } else o.speed = a.amp > 0.3 ? a.speed || 0 : 0;
    }
    return o;
  }
  // Each living playable animal drawn now: fn(x, y, z, s) at its body (the spirit's glow and column on them, spirit.js).
  // Not the dead: their soul has left (spirit.js SoulPool), and the carrion carries no glow.
  speciesList() { return SPECIES; }   // the bar's (nearBar.js): code, one, many, common, by the index counts and rarity use
  eachPlayable(fn) {
    for (const s of PLAYABLE) {
      if (!this.meshes[s].visible || !this.group.visible) continue;
      for (const a of this.bySpecies[s]) if (!a.culled && !a.dead && !a.remote && this.present(a)) fn(a.x, a.y + BODY_Y[s] * (a.air ? 0 : 1), a.z, s);
    }
  }
  // A held or living animal's info by id (the spirit's flash closes on it), or null.
  peek(id) { const a = this.byId.get(id); return a ? this.info(a) : null; }
  // whether the spirit could become this animal (take's own test: a species with a body to play, not another player's, not dead)
  playable(a) { return !!a && !a.remote && !a.dead && this.byId.get(a.id) === a && PLAYABLE.includes(a.sp); }
  // Lift a playable animal out of the population (the player is in it now); returns its info, or null.
  take(id) {
    const a = this.byId.get(id); if (!a || a.remote || a.dead || !PLAYABLE.includes(a.sp)) return null;   // (not the dead: no body to take)
    const o = this.info(a);
    this.dropTask(a);
    if (a.state === W_MOB) a.mob = null;
    const g = a.group;   // a group's leader: another member leads while the player is in it (it comes back a follower)
    if (g && g.leader === a) { g.leader = null; for (const b of this.list) if (b !== a && b.group === g && this.byId.get(b.id) === b) { g.leader = b; break; } }
    this.byId.delete(id); this.freed.delete(id); this.held.set(id, a);
    this.dirty = true;   // rebuilt (and every matrix rewritten) on this frame's update
    if (this.mirror && (a.n >= 0 || a.group?.agg)) this.relay?.request({ k: 'take', n: a.n, id: a.n >= 0 ? undefined : a.id });   // the host takes it out of everyone's world
    return o;
  }
  // Put a held animal back where the player leaves it: o is { x, y, z, yaw (the flight's frame), where (as info), tree
  // (a trunk record, for 'trunk', 'tree' and 'cling'), face, h, speed }. It carries on from a state of its own.
  release(id, o) {
    const a = this.held.get(id); if (!a) return null;
    this.held.delete(id);
    const r = a.rng, H = this.heights, g = H.atXZ(o.x, o.z), oak = t => (t && this.nearestOak(t.x, t.z, 1.5)) || t;
    a.x = o.x; a.y = o.y; a.z = o.z; a.yaw = wrapAngle(o.yaw + Math.PI); a.pitch = 0; a.roll = 0; a.amp = 0;
    a.task = 0; a.acorn = null; a.guard = null; a.fleeOak = null; a.raidOak = null; a.mob = null; a.scared = 0;
    a.vis = 1; a.culled = false; a.acc = 0; a.air = 0; a.flickV = 0;
    if (ID[a.sp] === SQ) {
      a.path = null; a.via = false;
      const tr = oak(o.tree);
      if (o.where === 'trunk' && tr) { a.tree = tr; a.face = o.face; a.h = Math.max(0, o.h); a.state = S_DOWN; }   // down the bole
      else if (o.where === 'tree' && tr) {   // sits a while, then back along to the trunk and down (S_SIT without a path)
        a.tree = tr; a.face = Math.atan2(o.x - tr.x, o.z - tr.z); a.state = S_SIT; a.t = 3 + r() * 6; a.pose = 1; a.pitch = -0.55;
      } else { a.y = g; a.tree = this.nearestOak(o.x, o.z, 30) || a.anchor; a.state = S_PAUSE; a.t = 1 + r() * 2; }
    } else if (ID[a.sp] === RV) {
      a.perchY = null; a.perchTop = false; a.task = 0; a.tRest = 0; a.hopping = 0; a.wing = 0; a.look = 0;
      if (o.where === 'air') {   // soaring on: a circle that passes through here along its heading
        const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw), R = 35 + r() * 30, th = Math.atan2(-fx, fz);
        a.dir = 1; a.R = R; a.th = th; a.cx = o.x - R * Math.cos(th); a.cz = o.z - R * Math.sin(th);
        a.alt = Math.max(25, o.y - H.atXZ(a.cx, a.cz)); a.state = R_SOAR; a.t = 20 + r() * 30; a.air = 1; a.fly = 1;
      } else {   // standing a while (on the ground, or the limb: perchY), then back up to a circle
        if (o.where === 'top') a.perchY = o.y; else a.y = g;
        a.state = R_PERCH; a.t = 4 + r() * 10; a.pose = 1; a.gm = this.meshOn(a.sp) ? 1 : 0;
      }
    } else if (ID[a.sp] !== WP && ID[a.sp] !== WF) this.releaseOther(a, o, g);
    else {
      a.path = null;
      if (o.where === 'cling' && o.tree) {
        const tr = oak(o.tree);
        a.tree = tr; a.face = o.face; a.h = Math.max(0.3, o.h); a.state = W_CLING; a.t = 3 + r() * 6; a.yaw = a.face + Math.PI; a.pitch = CLING_PITCH; a.pose = 1;
      } else if (o.where === 'top') { a.state = W_TOP; a.t = 2 + r() * 6; a.pose = 1; a.tree = this.nearestOak(o.x, o.z, 15) || a.anchor; }
      else {   // off to an oak near home (a mirror's record has no home of its own: the nearest oak; the host runs it on)
        if (o.where === 'ground') a.y = g;
        const home = a.anchor || this.nearestOak(o.x, o.z, 80);
        if (home) this.wpFly(a, this.randomOak(home.x, home.z, 45, r, null) || home, false);
      }
    }
    this.byId.set(id, a); this.freed.add(id); this.dirty = true;
    if (this.mirror) {   // it stands where it was left until the host, told, runs it again
      a.mirror = true; a.n = -1; this.mirrorSeed(a);
      this.relay?.request({ k: 'release', id, x: r2(o.x), y: r2(o.y), z: r2(o.z), yaw: r3(o.yaw), where: o.where, speed: r2(o.speed || 0), pose: r2(o.pose || 0), resting: !!o.resting, soaring: !!o.soaring });
    } else a.mirror = false;
    return a;
  }
  // release() for the species of groundControl.js and flierControl.js: back into a state of its own behaviour where the
  // player left it (o: leaveInfo: where 'air' or 'ground' or 'top', speed, soaring, resting), its group kept.
  releaseOther(a, o, g) {
    const r = a.rng, s = KIN[a.sp], grp = a.group;   // s: the behaviour it runs (KIN: the Hoh batch by its kin's states)
    a.path = null; a.hidden = 0; a.down = 0; a.lift = 0; a.zig = 0; a.speed = 0; a.e3 = 0; a.wait = 0; a.look = 0;
    const far = (x, z) => Math.hypot(o.x - x, o.z - z) > 30;
    if (ID[s] === HK || ID[s] === TV) {   // soaring on in a circle through here; a hawk off a perch or out of a glide flaps up first
      a.air = 1; a.fly = 1; a.pose = 0;
      if (ID[s] === HK && !(o.where === 'air' && o.soaring)) { a.state = H_PULL; a.t = 4; a.speed = 9; a.pitch = 0; a.brake = 0; return; }
      this.joinCircle(a, ID[s] === HK ? 40 + r() * 40 : 50 + r() * 50, r() < 0.5 ? 1 : -1);
      a.alt = Math.max(ID[s] === HK ? 40 : 30, o.y - this.heights.atXZ(a.cx, a.cz)); a.V = 9;
      a.state = ID[s] === HK ? H_SOAR : V_SOAR; a.t = 30 + r() * 40; return;
    }
    if (ID[s] === SJ || ID[s] === ST) {   // perched, on the ground, or flying on to the group's tree
      a.air = 0; a.moveSeen = grp ? grp.move : 0; a.hopU = 1;
      if (o.where === 'top') { a.state = J_PERCH; a.t = 3 + r() * 6; a.pose = 1; a.tree = (ID[s] === ST ? this.nearestConifer(o.x, o.z, 20) : this.nearestOak(o.x, o.z, 20)) || a.tree || a.anchor; }
      else if (o.where === 'ground') { a.y = g; a.state = J_GROUND; a.t = 3 + r() * 5; a.pose = 1; }
      else this.jayFly(a, grp?.tree || a.tree || a.anchor, false);
      return;
    }
    a.air = 0; a.fly = 0; a.y = g; a.vis = 1;
    if (ID[s] === DR || ID[s] === BK) { a.state = D_GRAZE; a.t = 2 + r() * 4; a.pose = o.resting ? 1 : Math.min(a.pose, 0.2); }
    else if (ID[s] === FX || ID[s] === CY || ID[s] === ML || ID[s] === BE) {
      a.tree = null; a.cool = 4; a.pose = o.resting ? this.poseMax[a.sp] : 0;
      a.state = o.resting ? M_BED : M_STAND; a.t = o.resting ? 20 + r() * 30 : 2 + r() * 4;
    } else if (ID[s] === RB) { if (far(a.hx, a.hz)) { a.hx = o.x; a.hz = o.z; } a.state = B_FORAGE; a.t = 1 + r() * 3; a.pose = 0; }
    else if (ID[s] === JR) {
      if (far(a.hx, a.hz)) { a.hx = o.x; a.hz = o.z; }
      a.state = o.resting ? JK_FORM : JK_FEED; a.t = o.resting ? 20 + r() * 30 : 1 + r() * 3; a.pose = o.resting ? JACK.hunch : 0;
    } else if (ID[s] === VO) {   // a new runway from here along its heading (the old one may be far)
      const L = 1.5 + r() * 2;
      a.sx = o.x; a.sz = o.z; a.tx = o.x + Math.sin(a.yaw) * L; a.tz = o.z + Math.cos(a.yaw) * L; a.u = 0; a.h = 0; a.state = VL_PAUSE; a.t = 1 + r() * 2;
    } else if (ID[s] === GS) { a.state = G_FEED; a.t = 2 + r() * 3; a.pose = 0; }
    else if (REPT[a.sp] === 'snake') {   // a snake lies where it was left (coiled or stretched out), its cover kept unless far
      if (far(a.cx, a.cz)) { a.cx = o.x; a.cz = o.z; }
      a.hx = o.x; a.hz = o.z; a.state = SN_BASK; a.t = 10 + r() * 30; a.toCover = false;
      a.coil = (o.pose || 0) > 0.5 ? 1 : 0; a.pose = clamp01(o.pose || 0); a.phase = o.phase ?? a.phase; a.amp = 0; a.bend = 0; a.sag = 0; a.vis = 1;
      a.y = g;
    } else if (ID[s] === LZ) {   // a new home on the ground here, facing its way
      a.site = { kind: 'ground', x: o.x, z: o.z, near: null };
      const h = a.home ||= { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, fx: 0, fy: 0, fz: 1 };
      h.x = o.x; h.z = o.z; this.groundNormal(h.x, h.z, h); h.y = g;
      let fx = Math.sin(a.yaw), fz = Math.cos(a.yaw); const d = fx * h.nx + fz * h.nz;
      let fy = -h.ny * d; fx -= h.nx * d; fz -= h.nz * d; const L = Math.hypot(fx, fy, fz) || 1; h.fx = fx / L; h.fy = fy / L; h.fz = fz / L;
      this.lzHome(a); a.state = L_ALERT; a.t = 2 + r() * 4; a.tries = 0; a.fails = 0; a.pose = 0;
    } else if (ID[s] === QU || ID[s] === MQ) { a.state = Q_FORAGE; a.t = 1 + r() * 2; a.pose = 1; a.pitch = 0; if (grp) { a.ox = a.x - grp.x; a.oz = a.z - grp.z; } }
    else if (ID[s] === TK) { a.state = T_FORAGE; a.t = 1 + r() * 3; a.pose = 1; a.pitch = 0; if (grp) { a.ox = a.x - grp.x; a.oz = a.z - grp.z; } }
  }
  // Is this animal still in the live set (not dropped by a rebuild)?
  alive(a) { return this.byId.get(a.id) === a; }
  // debugging: flush the covey nearest to the player, as if the raven had dropped onto it
  flush() {
    const P = this.flight.pos; let best = null, bd = Infinity;
    for (const g of [...this.coveys, ...this.mcoveys, ...this.wcoveys]) { const d = Math.hypot(g.x - P.x, g.z - P.z); if (d < bd) { bd = d; best = g; } }
    if (best) { best.cool = 0; if (best.state === G_SETTLE) best.state = G_FORAGE; this.flushCovey(best, P.x, P.z, 'debug'); }
    return best ? Math.round(bd) : null;
  }
  // debugging: send the hawk nearest the player into a stoop on its next frame, or (prey: an animal) at that prey now
  stoop(prey = null) {
    const P = this.flight.pos, h = this.nearestOf('buteo_jamaicensis', P.x, P.y, P.z);
    if (!h) return null;
    if (prey && h.state !== H_MANTLE) this.hkStoop(h, prey.x, prey.z, null, prey);
    else if (h.state === H_SOAR) h.t = 0;
    return Math.round(Math.hypot(h.x - P.x, h.y - P.y, h.z - P.z));
  }

  // ---- the shared animals: the mirror (animalNet.js; docs/multiplayer.md "Shared animals") ---------------------------
  // A mirrored record (a.mirror) is drawn from two samples, m0 (where it was drawn when the newer came) and m1 (the
  // newer), each the stream's FIELDS: between them over their measured spacing (mdur), then on at the run's velocity
  // for MIRROR_EXTRA s, then still; a jump of MIRROR_SNAP m snaps. The state, flags and phase rate step to the newer
  // sample at once; the phase advances by the rate and is pulled the shorter way round to each sample. No allocation
  // per frame or per sample: the two Float32Arrays live on the record.
  becomeMirror() {
    if (this.mirror) return;
    this.mirror = true;
    for (const A of this.herdAgg?.values() || []) { if (A.live) this.herdKeep(A); A.live = false; A.g = null; A.remote = true; }   // the members go with the rest; the host's rows bring the herds back
    for (const a of this.byId.values()) if (!a.remote) { this.byId.delete(a.id); if (a.slot >= 0) this.meshes[a.sp].instanceMatrix.array.fill(0, a.slot * 16, a.slot * 16 + 16); }
    this.byN.clear(); this.mgroups.clear(); this.carrion.length = 0; this.freed.clear(); this.threats.clear();
    this.dirty = true;
  }
  // Named the host (the one before left): the live set is rebuilt here and each animal mirrored carries on from where
  // the stream last had it (as a body the player leaves does: release), so nothing vanishes or jumps.
  becomeHost() {
    if (!this.mirror) return 0;
    this.mirror = false;
    for (const A of this.herdAgg?.values() || []) { A.remote = false; if (A.g) { A.g.agg = A; } }   // this page's herds now: they drift and spawn here (spawnHerds)
    const old = [...this.byId.values()].filter(a => a.mirror && !a.remote);
    for (const a of old) this.byId.delete(a.id);
    this.byN.clear(); this.mgroups.clear(); this.carrion = this.carrion.filter(c => !c.mirror);
    const P = this.flight.pos; this.rebuild(P.x, P.z);
    let kept = 0;
    for (const m of old) {
      m.mirror = false; m.n = -1;
      if (m.dead) { if (!m.gone) { this.byId.set(m.id, m); this.carrion.push(m); } continue; }   // carrion stays where it lies
      const a = this.byId.get(m.id); if (!a) continue;
      a.x = m.x; a.y = m.y; a.z = m.z; a.yaw = m.yaw; a.pitch = m.pitch; a.roll = m.roll; a.pose = m.pose; a.amp = m.amp; a.flick = m.flick;
      a.phase = m.phase; a.vis = m.vis; a.e0 = m.e0; a.e1 = m.e1; a.e2 = m.e2; a.e3 = m.e3; a.spd = m.spd; a.wr = m.wr;
      const g = this.heights.atXZ(m.x, m.z), where = m.air ? 'air' : m.y - g > 0.5 ? 'top' : 'ground';
      this.byId.delete(a.id); this.held.set(a.id, a);
      this.release(a.id, { x: m.x, y: m.y, z: m.z, yaw: wrapAngle(m.yaw + Math.PI), where, tree: null, face: 0, h: 0, speed: m.spd || 0, pose: m.pose, resting: m.pose > 0.5 * (this.poseMax[m.sp] || 1), soaring: !!m.air });
      kept++;
    }
    this.dirty = true;
    return kept;
  }
  mgroup(n) {
    let g = this.mgroups.get(n);
    if (!g) { g = { gn: n, leader: null, state: 0, x: undefined, z: undefined, hx: 0, hz: 0, fleeT: 0, n: 0, move: 0 }; this.mgroups.set(n, g); }
    return g;
  }
  mirrorSpawn(r, now = performance.now()) {
    const [n, id, sp, size, variant, male, young, u1, u2, u3, gn, rank] = r;
    if (typeof id !== 'string' || !SPECIES[sp]) return;
    const old = this.byN.get(n); if (old && old.id !== id) this.mirrorDrop(n);
    let a = this.byId.get(id) || this.held.get(id);
    if (!a) { a = this.record(id, sp, mulberry32(seedOf(id)), size); a.mirror = true; a.group = null; this.byId.set(id, a); this.dirty = true; }
    if (a.n >= 0 && a.n !== n) this.byN.delete(a.n);
    a.n = n; this.byN.set(n, a);
    if (this.held.has(id)) return;   // the body this player is in: numbered (its release goes by n), not drawn from the stream
    a.mirror = true; a.size = size; a.variant = variant; a.male = male; a.young = young; a.u1 = u1; a.u2 = u2; a.u3 = u3; a.rank = rank;
    a.group = gn >= 0 ? this.mgroup(gn) : null;
    if (!a.m0) { a.m0 = new Float32Array(NF); a.m1 = new Float32Array(NF); }
    a.mn = 0; a.mt = 0; a.mdur = 0; a.mAt = 0;
    this.mirrorSeed(a);
    if (r.length > 13) this.mirrorSample(a, r, 13, r[12], now);   // its first sample: placed before it is drawn
  }
  mirrorGroup(r) {
    const g = this.mgroup(r[0]);
    g.leader = r[1] >= 0 ? this.byN.get(r[1]) || null : null; g.state = r[2];
    if (r.length > 3) { g.x = r[3]; g.z = r[4]; }
  }
  // the record's fields as a sample (the stream's order), into out
  fieldsOf(a, out) {
    out[F.x] = a.x; out[F.y] = a.y; out[F.z] = a.z; out[F.yaw] = a.yaw; out[F.pitch] = a.pitch; out[F.roll] = a.roll;
    out[F.spd] = a.spd || 0; out[F.wr] = a.wr || 0; out[F.pose] = a.pose; out[F.amp] = a.amp; out[F.flick] = a.flick; out[F.vis] = a.vis; out[F.lift] = a.lift || 0;
    out[F.e0] = a.e0; out[F.e1] = a.e1; out[F.e2] = a.e2; out[F.e3] = a.e3; out[F.state] = a.state; out[F.phase] = a.phase % TAU; out[F.phz] = a.phz || 0;
    out[F.fl] = (a.air ? FL_AIR : 0) | (a.gm ? FL_GM : 0) | (a.buried ? FL_BURIED : 0) | (a.hidden ? FL_HIDDEN : 0); out[F.speed] = a.speed || 0;
  }
  mirrorSeed(a) {   // both samples from where the record is now: it stands there until a row comes
    if (!a.m0) { a.m0 = new Float32Array(NF); a.m1 = new Float32Array(NF); }
    this.fieldsOf(a, a.m1); a.m0.set(a.m1); a.mn = 0; a.mt = 0; a.mdur = 0;
  }
  // A row of the stream: [n, mask, ...the fields whose bit is set]; now: performance.now().
  mirrorRow(r, now) {
    const a = this.byN.get(r[0]); if (!a || !a.mirror || this.held.has(a.id)) return;
    this.mirrorSample(a, r, 2, r[1], now);
  }
  mirrorSample(a, r, k, mask, now) {
    const m0 = a.m0, m1 = a.m1;
    this.fieldsOf(a, m0);   // the run starts where it is drawn now
    for (let i = 0; i < NF; i++) if (mask & (1 << i)) m1[i] = +r[k++] || 0;
    const gap = a.mn ? (now - a.mAt) / 1000 : 0; a.mAt = now;
    a.mdur = a.mn ? Math.min(MIRROR_RUN_MAX, Math.max(MIRROR_RUN_MIN, gap)) : 0; a.mt = 0; a.mn++;
    const dx = m1[F.x] - m0[F.x], dy = m1[F.y] - m0[F.y], dz = m1[F.z] - m0[F.z];
    if (a.mn === 1 || gap > MIRROR_HOLD || dx * dx + dy * dy + dz * dz > MIRROR_SNAP * MIRROR_SNAP) { m0.set(m1); a.mdur = 0; }   // the first, a long silence, a jump: no run
    // the discrete fields: now
    a.state = m1[F.state]; const fl = m1[F.fl];
    a.air = fl & FL_AIR ? 1 : 0; a.gm = fl & FL_GM ? 1 : 0; a.buried = !!(fl & FL_BURIED); a.hidden = fl & FL_HIDDEN ? 1 : 0;
    if (this.gmOf?.[a.sp] && KIN[a.sp] === RV && a.slot >= 0) this.gmOf[a.sp][a.slot] = a.gm;
    a.phz = m1[F.phz]; a.e3 = m1[F.e3]; a.speed = m1[F.speed];
    if (fl & FL_DEAD && !a.dead) {   // carrion already lying when this page joined: as it lies, no fall and no soul
      a.dead = true; a.fall = 1; a.carrionUntil = Infinity; a.lieRoll = m1[F.roll] < 0 ? -1 : 1; a.yDead = KIN[a.sp] === SQ ? this.heights.atXZ(m1[F.x], m1[F.z]) : m1[F.y] - 0.04;   /* (a squirrel lies on the ground, whatever the sample caught of its drop) */
      a.pose0 = a.pose = m1[F.pose]; a.amp0 = 0; a.flick0 = 0; a.pitch0 = 0; a.group = null; this.carrion.push(a);
    }
    a.phase += wrapAngle(m1[F.phase] - (a.phase % TAU));
    if (a.mdur === 0) this.mirrorStep(a, 0);
  }
  // Every frame for a mirrored record: its fields from the samples.
  mirrorStep(a, dt) {
    const m0 = a.m0, m1 = a.m1; if (!m1) return;
    a.mt += dt;
    const dur = a.mdur;
    if (dur <= 0 || a.mt >= dur) {
      const k = dur > 0 ? Math.min(a.mt - dur, MIRROR_EXTRA) / dur : 0;   // on at the run's velocity, briefly
      a.x = m1[F.x] + (m1[F.x] - m0[F.x]) * k; a.y = m1[F.y] + (m1[F.y] - m0[F.y]) * k; a.z = m1[F.z] + (m1[F.z] - m0[F.z]) * k;
      a.yaw = m1[F.yaw]; a.pitch = m1[F.pitch]; a.roll = m1[F.roll];
      a.spd = m1[F.spd]; a.wr = m1[F.wr]; a.pose = m1[F.pose]; a.amp = m1[F.amp]; a.flick = m1[F.flick]; a.vis = m1[F.vis]; a.lift = m1[F.lift];
      a.e0 = m1[F.e0]; a.e1 = m1[F.e1]; a.e2 = m1[F.e2];
    } else {
      const u = a.mt / dur, v = 1 - u;
      a.x = m0[F.x] * v + m1[F.x] * u; a.y = m0[F.y] * v + m1[F.y] * u; a.z = m0[F.z] * v + m1[F.z] * u;
      a.yaw = m0[F.yaw] + wrapAngle(m1[F.yaw] - m0[F.yaw]) * u; a.pitch = m0[F.pitch] + wrapAngle(m1[F.pitch] - m0[F.pitch]) * u; a.roll = m0[F.roll] + wrapAngle(m1[F.roll] - m0[F.roll]) * u;
      a.spd = m0[F.spd] * v + m1[F.spd] * u; a.wr = m0[F.wr] * v + m1[F.wr] * u; a.pose = m0[F.pose] * v + m1[F.pose] * u; a.amp = m0[F.amp] * v + m1[F.amp] * u;
      a.flick = m0[F.flick] * v + m1[F.flick] * u; a.vis = m0[F.vis] * v + m1[F.vis] * u; a.lift = m0[F.lift] * v + m1[F.lift] * u;
      a.e0 = m0[F.e0] * v + m1[F.e0] * u; a.e1 = m0[F.e1] * v + m1[F.e1] * u; a.e2 = m0[F.e2] * v + m1[F.e2] * u;
    }
    a.phase += (a.phz || 0) * dt;
    if (KIN[a.sp] === ML || KIN[a.sp] === FX || ID[a.sp] === CY || ID[a.sp] === BE) a.lift = Math.max(0, a.lift);
  }
  mirrorDrop(n) {
    const a = this.byN.get(n); if (!a) return;
    this.byN.delete(n); a.n = -1;
    if (this.held.has(a.id)) return;   // the body this player is in stays with the player
    this.byId.delete(a.id);
    if (a.dead) this.carrion = this.carrion.filter(c => c !== a);
    if (a.slot >= 0 && this.meshes[a.sp]) this.meshes[a.sp].instanceMatrix.array.fill(0, a.slot * 16, a.slot * 16 + 16);
    this.dirty = true;
  }
  // The animal the stream numbers n: a mirror's byN, the host's own count (animalNet.js byNum).
  numbered(n) { return this.mirror ? this.byN.get(n) : this.relay?.byNum.get(n); }
  // A mirror's request's animal: by its stream number, else (a herd member, never numbered) by its id.
  reqAnimal(e) { return (e.n >= 0 ? this.numbered(e.n) : null) || (typeof e.id === 'string' && e.id.startsWith('herd:') ? this.byId.get(e.id) || null : null); }
  // An ordered event from the host (animalNet.js aev); me: this page's number on the channel.
  applyEvent(e, me) {
    const a = e.n >= 0 ? this.byN.get(e.n) : typeof e.id === 'string' ? this.byId.get(e.id) || null : null;   // (a herd member: by its id, this page's own)
    switch (e.k) {
      case 'kill': {
        if (!a) return;
        const mine = e.by === `p:${me}`;
        if (a.dead) { if (mine && this.catchPending) { this.catchPending = 0; this.onCaught?.(a); } return; }   // the carcass's own message (carrion.js adopt, the dig channel) can come first and kill it as 'shared': the catch is still this page's
        a.x = e.x; a.y = e.y; a.z = e.z; a.yaw = e.yaw; a.pitch = e.pitch; a.roll = e.roll; a.amp = e.amp; a.pose = e.pose; a.flick = e.flick; a.air = 0; a.lift = 0;
        this.kill(a, mine ? 'player' : { code: e.bysp || e.by });
        a.lieRoll = e.lr || 1; this.mirrorSeed(a);
        if (mine) { this.catchPending = 0; this.onCaught?.(a); }
        return;
      }
      case 'miss': if (e.to === me) { this.catchPending = 0; this.onMiss?.(a); } return;
      case 'hp': if (a && !a.dead) { a.hp = +e.hp; a.hpMax = +e.max || a.hpMax; a.hitAt = this.time; if (e.by === me && +e.hp > 0) this.catchPending = 0;   /* (a fatal hit leaves the catch pending: the kill, or the carcass's message before it, is still this page's) */ this.emit('hp', { animal: a, hp: a.hp, max: a.hpMax, aid: e.by, move: e.mv, mine: e.by === me }); } return;
      case 'kick': if (a && e.to === me) this.onKicked?.(a); return;
      case 'gone': if (a && a.dead && !a.gone) this.bury(a); return;
      case 'flush': case 'turkeyFlush': case 'gsAlarm': {
        const g = e.g >= 0 ? this.mgroup(e.g) : null, quail = INDEX[e.species] === QU;
        this.emit(e.k, { group: e.k === 'flush' ? (quail ? g : null) : g, covey: g, species: e.species, x: e.x, y: e.y, z: e.z, n: e.n, cause: e.cause });
        return;
      }
      case 'alarm': this.lastAlarm = { code: e.species, t: this.time }; this.emit('alarm', { species: e.species, x: e.x, y: e.y, z: e.z, carry: e.carry, alarmed: e.alarmed, predator: this.observer }); return;
      case 'stoop': this.emit('stoop', { animal: a, x: e.x, y: e.y, z: e.z, target: e.target >= 0 ? this.byN.get(e.target) || null : null }); return;
      case 'rally': this.emit('rally', { animal: a, x: e.x, y: e.y, z: e.z, oak: null }); return;
      case 'hunt': if (a) { a.hunt = e.prey >= 0 ? this.byN.get(e.prey) || null : null; this.lastHunt = { id: a.id, hunter: SPECIES[a.sp].code, prey: a.hunt ? SPECIES[a.hunt.sp].code : 'meleagris_gallopavo', t: this.time }; } return;
    }
  }
  // A mirror asks the host (animalNet.js areq; from: its number): a catch (confirmed within the species' reach of the
  // point it struck at, a little slack for the stream's lag), a body taken (out of everyone's world), a body given back.
  request(e, from) {
    if (e.k === 'catch') {
      const a = this.reqAnimal(e), k = INDEX[e.sp];
      if (!this.preySlots) this.buildHunts();
      const P = k === undefined ? null : this.preySlots?.[k], R = k === undefined ? null : this.reach?.[k];
      let ok = !!(a && !a.dead && !a.buried && P && R && P.has(a.sp) && KILLABLE.has(a.sp) && !this.reachedCover(a));
      if (ok) { const dx = a.x - e.x, dz = a.z - e.z, d2 = dx * dx + (a.y - e.y) ** 2 * 0.25 + dz * dz, slack = R + 1 + 0.3 * (a.spd || 0); ok = d2 <= slack * slack; }
      if (ok) this.kill(a, { code: e.sp, aid: from }); else this.relay?.emitted('miss', { aid: from, animal: a });
    } else if (e.k === 'hit') {   // a mirror's strike: its move is one its species has, it is within that move's reach (and the stream's slack), and not sooner than the move's cooldown allows
      const a = this.reqAnimal(e), k = INDEX[e.sp], move = MOVES[e.mv];
      if (!this.preySlots) this.buildHunts();
      let ok = !!(a && move && k !== undefined && !a.dead && this.preySlots?.[k]?.has(a.sp) && movesFor(this.bodyK(k).family).includes(move));
      const key = `${from}:${e.mv}`, last = (this._hitAt ||= new Map()).get(key) ?? -1e9;
      if (ok) { const d = Math.hypot(a.x - e.x, a.z - e.z), R = this.strikeReach(move, e.sp, a) + 1 + 0.3 * (a.spd || 0); ok = d <= R && this.time - last >= move.cd * 0.8; }
      if (ok) { this._hitAt.set(key, this.time); this.hurt(a, e.mv, e.sp, from, +e.x, +e.y, +e.z); } else this.relay?.emitted('miss', { aid: from, animal: a });
    } else if (e.k === 'startle') {   // a mirror's dive was seen coming (startle): within the stream's slack of where the diver says it is
      const a = this.reqAnimal(e), x = +e.x, y = +e.y, z = +e.z;
      if (a && !a.dead && typeof e.sp === 'string' && INDEX[e.sp] !== undefined && (a.x - x) ** 2 + (a.z - z) ** 2 < 600 * 600) this.startle(a, x, y, z, e.sp, true);
    } else if (e.k === 'take') {
      const a = this.reqAnimal(e); if (!a || a.dead || a.remote || !PLAYABLE.includes(a.sp) || this.held.has(a.id)) return;
      const o = this.take(a.id); if (o) this.relay?.remoteHeld.set(a.id, { from, o });
    } else if (e.k === 'herdAlarm') {   // a mirror's herd took fright (herdAlarm there): the flight starts here for everyone
      const A = this.herdAgg?.get(e.key), x = +e.x, z = +e.z;
      if (A?.g?.mem?.length && Number.isFinite(x) && Number.isFinite(z) && !(A.g.fleeT > 0)) {
        let b = A.g.mem[0], bd = Infinity; for (const m of A.g.mem) { const d2 = (m.x - x) ** 2 + (m.z - z) ** 2; if (!m.dead && d2 < bd) { bd = d2; b = m; } }
        if (bd < 400 * 400) this.herdAlarm(A.g, b, x, z, b.rng);
      }
    } else if (e.k === 'release') {
      const h = this.relay?.remoteHeld.get(e.id); if (!h || h.from !== from) return;
      this.relay.remoteHeld.delete(e.id);
      this.release(e.id, { x: +e.x || 0, y: +e.y || 0, z: +e.z || 0, yaw: +e.yaw || 0, where: e.where === 'air' || e.where === 'top' ? e.where : 'ground', tree: null, face: 0, h: 0, speed: +e.speed || 0, pose: +e.pose || 0, resting: !!e.resting, soaring: !!e.soaring });
    }
  }
  // A group member's body (players.js; docs/multiplayer.md "Players as their animals"): a record in the species' pool,
  // mirrored from the hub's 5 Hz samples as the host's animals are. v: the sample (the stream's FIELDS, all of them);
  // c: the body's constants { size, variant, male, young, u1, u2, u3 }; returns the record.
  remoteSample(user, code, v, c, now) {
    const base = INDEX[code]; if (base === undefined) return null;
    const s = c && c.slot >= 0 && SPECIES[c.slot] && SPECIES[c.slot].code.split(':')[0] === code ? c.slot : base;   // the slot: a buck, a female woodpecker
    let a = this.remotes.get(user);
    if (a && a.sp !== s) { this.remoteDrop(user); a = null; }
    if (!a) {
      a = this.record(`remote:${user}`, s, mulberry32(seedOf(user)), c?.size || 1); a.remote = user; a.mirror = true; a.group = null;
      a.m0 = new Float32Array(NF); a.m1 = new Float32Array(NF); a.mn = 0; a.mt = 0; a.mdur = 0; a.mAt = 0;
      this.remotes.set(user, a); this.byId.set(a.id, a); this.dirty = true;
    }
    if (c) { a.size = c.size || 1; a.variant = c.variant || 0; a.male = c.male || 0; a.young = c.young || 0; a.u1 = c.u1 ?? 0.5; a.u2 = c.u2 ?? 0.5; a.u3 = c.u3 ?? 0.5; }
    this.mirrorSample(a, v, 0, (1 << NF) - 1, now);
    return a;
  }
  tagHeight(a) { return TAG_DY[a.sp] * (a.size || 1); }   // m over the feet: a name tag's height (players.js)
  // A group member is seen in any form (docs/multiplayer.md "Who sees whom"), but a species this observer does not
  // perceive is hidden whole (setObserver): such a species with a remote body in it is drawn with only its remote bodies,
  // which layoutSlots puts in its first slots, so the count stops after them. Every frame while any remote body exists
  // (and once after, to put the counts back).
  showRemoteBodies() {
    const rk = this._rk ||= new Int16Array(SPECIES.length); rk.fill(0);
    for (const a of this.remotes.values()) if (a.slot >= 0) rk[a.sp]++;
    let any = false;
    for (let k = 0; k < SPECIES.length; k++) {
      if (this.perceived?.has(SPECIES[k].code)) continue;
      const m = this.meshes[k], r = rk[k];
      if (r) { m.visible = true; m.count = r; any = true; }
      else if (m.visible) { m.visible = false; m.count = this.bySpecies[k].length; }
    }
    this.remoteOnly = any;
  }
  remoteDrop(user) {
    const a = this.remotes.get(user); if (!a) return;
    this.remotes.delete(user); this.byId.delete(a.id);
    if (a.slot >= 0 && this.meshes[a.sp]) this.meshes[a.sp].instanceMatrix.array.fill(0, a.slot * 16, a.slot * 16 + 16);
    this.dirty = true;
  }

  // ---- frame --------------------------------------------------------------------------------------
  update(dt, season, hour) {
    const t0 = performance.now();
    dt = Math.max(0, dt);   // the page's first frame can arrive with a timestamp before the loop's start
    this.time += dt; this.hour = hour; this.searches = SEARCHES;
    if (this.venomed?.size && !this.mirror) this.venomTick(dt);   // struck prey with a viper's venom in it (hurt)
    if (season !== this.season) { this.season = season; this.dirty = true; }
    const want = typeof window !== 'undefined' && window.__we?.playerSpecies;   // a species switch elsewhere, when one exists
    if (want && want !== this.observer) this.setObserver(want);
    const P = this.flight.pos;
    if (this.veg.version !== this.vegVersion && this.veg.oaks.length) { this.indexOaks(); this.dirty = true; }
    if (this.veg.nearVersion !== this.nearVersion && CONIFER_USERS.some(c => this.perceived.has(c))) this.indexConifers();
    if (!this.priorReady && performance.now() < this.priorDeadline) return;   // wait (briefly) for the occurrence prior
    // The fine square of the 1 m ground moved (terrain.js): an animal standing or bedded on the ground keeps its
    // height between moves in several states (a quail crouched to flush, a raven on the ground, ...), so one placed
    // on the 10 m mesh would float or sink once the fine mesh arrives under it. Each one on or near the old surface
    // (within 1 m: a bedded body's drop, a pounce) moves by the new surface minus the old under it.
    const hf = this.tile.heights;
    if (hf.fine !== this.fineSeen) {
      const F0 = this.fineSeen, F1 = hf.fine; this.fineSeen = F1;
      if (F0 !== undefined) for (const a of this.list) {
        if (a.air) continue;
        const n = -a.z, g0 = hf.groundIn(F0, a.x, n);
        if (Math.abs(a.y - g0) < 1) { const dg = hf.groundIn(F1, a.x, n) - g0; a.y += dg; if (a.home) a.home.y += dg; }
      }
      this.placeBurrows();
    }
    this.month = this.antlerMonth ?? (this.fixedDate && seasonOfDate(this.fixedDate) === season ? monthOf(this.fixedDate)
      : season === seasonOfDate() ? monthOf(new Date()) : SEASON_MONTH[season] ?? 10.5);
    if (this.lzMonth() !== this.lzMonthWas) { this.lzMonthWas = this.lzMonth(); this.dirty = true; }
    this.airT = this.weatherTemp?.() ?? airTemp(this.month, hour);   // the day's measured air (main.js: weather.js), else the normals
    this.lzWarm = atmo.sunDir.value.y > 0.1 && this.airT >= LIZ.warm && this.airT <= LIZ.hot;   // a tile's own basking lizards: any month warm enough
    this.lzOn = this.lzMonth() && this.lzWarm; this.lzBudget = LIZ.resolves;
    this.amOn = this.airT >= 3 && this.airT <= 24;   // the salamanders (HOH): any hour above freezing, under the logs on a hot dry day
    let fresh = false;   // slots were reassigned: every animal writes its matrix this frame
    const mirror = this.mirror;
    if (mirror) { if (this.dirty) { this.dirty = false; this.layoutSlots(); fresh = true; } }   // the live set is the host's (animalNet.js)
    else if (this.dirty || !this.lastCenter || Math.hypot(P.x - this.lastCenter[0], P.z - this.lastCenter[1]) > REBUILD_MOVE || this.centresMoved()) { this.rebuild(P.x, P.z); fresh = true; }
    const odd = (++this.frame) & 1;
    if (mirror) this.mirrorHerdLive(dt);   // a mirror's own herds: spawned from the host's aggregates as its player comes near
    this.herdPass(dt);   // the herds' cells and frames (herdSteer)
    const ghost = this.observer === 'spirit';   // the spirit: nothing reacts to it (see the header)
    const px = ghost ? 1e7 : P.x, py = ghost ? 1e7 : P.y, pz = ghost ? 1e7 : P.z;
    const list = this.list, e = this._e, q = this._q, p = this._p, s = this._s, m = this._m;
    if (!ghost && !mirror) this.alarms(px, py, pz);   // the watchers' alarm calls (danger, alert above)
    this.huntT = (this.huntT || 0) - dt;
    if (!mirror && (fresh || this.huntT <= 0)) { this.huntT = HUNT.every; this.refreshHunters(P); this.aiAlarms(); }   // the AI hunters (HUNT above)
    const sim = this.sim;   // the species run here: this player's perception and, as the host, every other player's
    if (!mirror) for (let k = 0; k < this.coveys.length; k++) if (sim[this.coveys[k].sp ?? QU]) this.coveyUpdate(this.coveys[k], dt, px, py, pz);   // (each by its own slot: a stand-in's too)
    if (!mirror) for (let k = 0; k < this.mcoveys.length; k++) if (sim[this.mcoveys[k].sp ?? MQ]) this.coveyUpdate(this.mcoveys[k], dt, px, py, pz);
    if (!mirror) for (let k = 0; k < this.wcoveys.length; k++) this.coveyUpdate(this.wcoveys[k], dt, px, py, pz);   // the heron's and the mergansers' (HOH)
    if (!mirror) for (let k = 0; k < this.flocks.length; k++) if (sim[this.flocks[k].fsp ?? TK]) this.flockUpdate(this.flocks[k], dt, px, pz);
    if (!mirror) for (let k = 0; k < this.colonies.length; k++) if (sim[this.colonies[k].sp ?? GS]) this.colonyUpdate(this.colonies[k], dt, px, py, pz);
    this.burrows.visible = this.colonies.some(g => this.meshes[g.sp ?? GS]?.visible) && this.burrowN > 0;
    const C = this.camPos, cx = C.x, cy = C.y, cz = C.z;
    const dt0 = dt;
    const camAGL = cy - this.heights.atXZ(cx, cz), cull = this.cullOn || [];
    const CE = this.centres, NC = mirror ? 0 : CE.length;   // the host: an animal near another player is as near as one near the eye
    for (let k = 0; k < list.length; k++) {
      const a = list[k], sp = a.sp, kn = KIN[sp];   // kn: the behaviour this slot runs (KIN)
      const ex = a.x - cx, ey = a.y - cy, ez = a.z - cz, d2 = ex * ex + ey * ey + ez * ez;
      let dn2 = d2, nearOther = false;
      if (NC) for (let c = 0; c < NC; c++) { const dx = a.x - CE[c].x, dz = a.z - CE[c].z, q = dx * dx + dz * dz; if (q < dn2) { dn2 = q; nearOther = true; } }
      a.acc += dt0;
      const dead = a.dead;   // carrion (kill): lies where it fell (no thinking, still drawn), then goes
      if (dead) { if (!a.gone) { if (this.time > a.carrionUntil && !mirror) this.bury(a); else this.lieStill(a, dt0); } if (a.gone) { a.acc = 0; continue; } }
      if (cull[sp]) {   // rabbits, jackrabbits and voles: neither drawn nor thought beyond CULL (voles: also under a high camera)
        const R = CULL[sp];
        if ((dn2 > R * R || (kn === VO && camAGL > VOLE_CAM && !nearOther)) && !this.inEye(a, sp, d2)) {   // (a predator's eyes reach farther: eyeOf)
          if (!a.culled || fresh) { this.meshes[sp].instanceMatrix.array.fill(0, a.slot * 16, a.slot * 16 + 16); a.culled = true; }
          a.acc = 0; continue;
        }
        a.culled = false;
      }
      if (!fresh && !a.air && dn2 > LOD_R2 && ((k & 1) === odd)) continue;   // far and on the ground: every other frame
      const dt = a.acc; a.acc = 0;
      a.flick = kn === WP || kn === WF || kn === LZ ? a.flick : damp(a.flick, 0, 1, dt);
      if (dead) a.acc = 0;
      else if (a.mirror) this.mirrorStep(a, dt);   // the host's animal, or a group member's body: between its samples
      else if (kn === SQ) this.sqUpdate(a, dt, px, py, pz);
      else if (kn === WP || kn === WF) this.wpUpdate(a, dt, px, py, pz);
      else if (kn === RV) {
        this.rvUpdate(a, dt);
        a.gm = this.meshOn(sp) && (a.state === R_GROUND || a.state === R_PERCH || a.state === R_WALK) ? 1 : 0;
        if (this.gmOf?.[sp]) this.gmOf[sp][a.slot] = a.gm;
      }
      else if (a.group?.agg?.flock) this.flockStep(a, dt, px, py, pz);   // a planned flock's bird (flockStep), whatever its kin
      else if (kn === DR || kn === BK) this.drUpdate(a, dt, px, py, pz);
      else if (kn === FX || kn === CY || kn === ML || kn === BE) this.mmUpdate(a, dt, px, py, pz);
      else if (kn === RB) this.rbUpdate(a, dt, px, py, pz);
      else if (kn === JR) this.jkUpdate(a, dt, px, py, pz);
      else if (kn === VO) this.voUpdate(a, dt, px, py, pz);
      else if (kn === TK) this.tkUpdate(a, dt, px, py, pz);
      else if (kn === GS) this.gsUpdate(a, dt);
      else if (kn === LZ) this.lzUpdate(a, dt, px, py, pz);
      else if (kn === QU || kn === MQ) this.quUpdate(a, dt);
      else if (kn === SJ || kn === ST) this.sjUpdate(a, dt, px, py, pz);
      else if (kn === HK) this.hkUpdate(a, dt);
      else if (kn === BS) this.slUpdate(a, dt, px, py, pz);
      else this.tvUpdate(a, dt);
      if (a.flickV > 0 && kn !== WP && kn !== WF && kn !== LZ) { a.flick = Math.max(a.flick, Math.sin(Math.min(1, 1 - a.flickV) * Math.PI) * (a.eatK || 1)); a.flickV -= dt * 3; if (a.flickV <= 0) a.eatK = 0; }
      if (!a.mirror) a.phz = dt > 1e-4 ? (a.phase - a.phaseP) / dt : a.phz;   // the wing beat's or the gait's rate, for the stream (a mirror advances the phase by it)
      if (a.phase > 1e4) a.phase -= TAU * 1000;
      a.phaseP = a.phase;
      const mesh = this.meshes[a.sp], o = a.slot;
      // birds in flight grow with distance from the eye so they stay a few pixels wide
      let grow = 1;
      if (a.air || a.fly > 0.01) {
        a.fly = damp(a.fly, a.air, 3, dt);
        grow = 1 + FLY_GROW * a.fly * clamp01((Math.sqrt(d2) - FLY_NEAR) / (FLY_FAR - FLY_NEAR));
      }
      // the skinned models (deer, buck) step round a turn and are drawn a beat behind it (animalModels.js turnFollow)
      // and so do the part rig's fox, coyote, lion and bear (PART_TURN; their legs' step: mmUpdate), and on the ground the
      // rodents, the gray squirrel and the ground birds (a.turnC: PART_TURN.rodent, .bird, .turkey; turnStep)
      const sk = this.drawn[sp]?.model?.skin, LG = this.drawn[sp]?.legs;   // LG: the leg engine's pool (legs.js) for the fox, coyote, lion, bear and the two rabbits
      const lago = !!LG?.P.hop;   // a rabbit on the engine's hop (gait.js hopStep): the body drawn on the ground, the bound's lift and rock are the engine's
      const TF = sk && !LG ? DEER_DRIVE : kn === FX || kn === CY || kn === ML || kn === BE ? PART_TURN : a.turnC;
      if (!TF && a.cs) a.cs.y0 = NaN;   // off the ground: the lag starts afresh when it is back
      const dyaw = TF ? turnFollow(TF, a.cs ||= makeClipState(), a.yaw, a.spd || 0, dt) : a.yaw;
      // a live body on the leg engine meets the slope with its legs: its matrix stays level (the far tier keeps a.pitch)
      const legRow = LG ? LG.row(a, d2, a.vis > 0 && !dead) : -1;
      e.set(legRow >= 0 || lago ? 0 : a.pitch, dyaw, a.roll, 'YXZ'); q.setFromEuler(e); p.set(a.x, lago ? a.y - (a.hopY || 0) : a.y, a.z); s.setScalar(a.size * SPECIES[sp].scale * grow * a.vis);
      m.compose(p, q, s); m.toArray(mesh.instanceMatrix.array, o * 16);
      const an = mesh.geometry.attributes.aAnim.array;
      an[o * 4] = dead && a.fall >= 1 ? -(1 + Math.min(0.999, a.decay || 0) + 2 * Math.round((a.fed || 0) * 15)) : a.phase % TAU; an[o * 4 + 1] = a.amp; an[o * 4 + 2] = a.pose; an[o * 4 + 3] = a.flick;   // a fallen body's phase channel carries its decay and the share eaten (carrion.js; animalModels.js DECAY_BODY)
      const a2 = this.anim2[sp];
      if (a2) { if (!a.mirror || kn === BK) this.extra(a, dt); a2[o * 4] = a.e0; a2[o * 4 + 1] = a.e1; a2[o * 4 + 2] = a.e2; a2[o * 4 + 3] = VARIANT.has(sp) ? a.variant : REPT[sp] === 'snake' ? (a.hk = Hood.ease(a.hk || 0, a.e3 || 0, dt)) : a.e3; }   // (a snake's e3 is its display's target: each page eases its own drawn hood to it, hood.js)
      // the skinned models (deer, buck): clip and phase from the speed, pose, flick and turn (animalModels.js driveClips)
      if (sk && !LG) { driveClips(sk, DEER_DRIVE, a.cs, a.spd || 0, a.pose, a.flick, dt, this.clip[sp], o); bendOf(DEER_DRIVE, a.cs, a.spd || 0, a.yaw, sk, this.bend[sp], o); }
      else if (LG) {   // the leg engine (legs.js): live within reach, the baked cycles beyond; dead: bedded, on its side by the matrix
        const treed = a.state === M_CLIMB || a.state === M_DOWN || a.state === M_TREE;
        const I = this._legInp;
        I.x = a.x; I.y = lago ? a.y - (a.hopY || 0) : a.y; I.z = a.z; I.yaw = dyaw; I.size = a.size * SPECIES[sp].scale;
        I.v = dead ? 0 : a.spd || 0; I.wr = dead ? 0 : a.wr || 0; I.pose = dead ? (lago ? -1 : 1) : a.pose; I.flick = dead ? 0 : a.flick;
        I.bend = dead ? 0 : wrapAngle(a.yaw - dyaw); I.twitch = kn === ML ? a.e1 : 0; I.air = !dead && ((a.lift || 0) > 0.03 || treed); I.ears = NaN;
        I.dig = 0; I.floor = null;
        if (lago && !dead) this.lagoInput(a, I);
        LG.write(a, o, dt, legRow, this._legInp, this.clip[sp], this.bend[sp]);
      }
    }
    for (const k in this.drawn) this.drawn[k].legs?.end();   // the pose textures uploaded once a frame
    // acorn game v4: the families' defence of their granaries
    if (this.game?.active && !mirror) this.defend(); else if (this.threats.size) this.threats.clear();
    // acorn game: the acorns carried in bills and mouths, every frame (also for animals thinking on alternate frames)
    const G = this.game;
    if (G && G.active) {
      G.carryBegin();
      for (let k = 0; k < list.length; k++) {
        const a = list[k], carry = G.aiLocal === false ? G.world.collectors[a.id]?.carrying : a.carry;   // not the AI host: as the events say
        if (!carry || a.culled || !this.meshes[a.sp].visible) continue;
        const ex = a.x - cx, ey = a.y - cy, ez = a.z - cz;
        const grow = a.fly > 0.01 ? 1 + FLY_GROW * a.fly * clamp01((Math.sqrt(ex * ex + ey * ey + ez * ez) - FLY_NEAR) / (FLY_FAR - FLY_NEAR)) : 1;
        e.set(a.pitch, a.yaw, a.roll, 'YXZ'); q.setFromEuler(e); p.set(a.x, a.y, a.z); s.setScalar(a.size * SPECIES[a.sp].scale * grow * a.vis);
        m.compose(p, q, s);
        const c = this.carryPoint(a, m);
        G.carryAt(c.x, c.y, c.z, a.yaw, a.pitch, a.size * grow);
      }
      G.carryEnd();
    }
    if (this.remotes.size || this.remoteOnly) this.showRemoteBodies();
    for (let k = 0; k < this.meshes.length; k++) {
      const mesh = this.meshes[k], n = mesh.count; if (!n) continue;
      mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true;
      const an = mesh.geometry.attributes.aAnim; an.clearUpdateRanges(); an.addUpdateRange(0, n * 4); an.needsUpdate = true;
    }
    // (the shadow casters follow the meshes inside shadows.js)
    for (let k = 0; k < SPECIES.length; k++) {   // procedural planar shadows, while the drawn mesh is off
      const ps = this.planars[k]; if (!ps) continue;
      const d = this.meshes[k]; ps.count = d.count; ps.visible = d.visible && d.count > 0 && !this.meshOn(k);
    }
    for (const k in DRAWN) if (this.meshOn(k)) this.distribute(k);
    this.farHerds(dt0, mirror);   // the planned herds beyond LIVE_R (the far tier)
    this.skeinUpdate(dt0);         // the migration skeins overhead (scenery, on the wall clock)
    this.paintTrails(dt0);         // the game trails worn into the ground (paintTrails)
    this.placeTags();
    this.ms = this.ms * 0.95 + (performance.now() - t0) * 0.05;
  }

  // ---- flocks (2026-11-07, Aaron: "Make sure big herds is also applying to big flocks") -------------------------------
  // A planned flock's bird (herds.json flocks: geese, cranes, ducks, coots, pelicans, blackbirds, starlings) runs this,
  // not its kin's machine: on the ground or the water it grazes and steps among its neighbours as a herd member does
  // (herdSteer: its nearest neighbours, its informed members' forage), pecking as it goes; any bird that sees the danger
  // starts the flight (herdAlarm), and each takes off as the alarm reaches it from a neighbour (the wave) and flies off on
  // its own line away from the threat, bending a little toward the flock (140-320 m; a raft's to open water), climbing and
  // gliding down on a beat by its mass (FLOCK_BEAT x (mass / 3 kg)^-0.35), lands and grazes on. The water guild rides
  // the water (surfAt).
  flockStep(a, dt, px, py, pz) {
    const g = a.group, r = a.rng, H = this.heights, W = g.agg.flock === 'water';
    if ((g.murT > 0 || a.mur) && !a.fl) { this.murStep(a, g, dt); return; }   // a field flock in its murmuration
    if (!a.fl) {
      const T = this.threat(BASE[a.sp], a, a.x, a.y, a.z, px, py, pz), dh = Math.hypot(a.x - T.x, a.z - T.z), low = T.y - a.y < 40;
      if (low && !g.pilot && !(a.alarmT > 0 && this.time >= a.alarmT) && this.danger(BASE[a.sp], a, dh, FLOCK_FLUSH, T.n)) this.herdAlarm(g, a, T.x, T.z, r);
    }
    if (g.leader === a && g.fleeT > 0) g.fleeT -= dt;
    if (!(g.fleeT > 0) && !a.fl) a.alarmT = 0;
    const go = g.fleeT > 0 && a.alarmT > 0 && this.time >= a.alarmT && a.flSeq !== g.fleeSeq && !a.fl;
    if (go) {   // up: away from the threat on its own line (the selfish herd), bending a little toward the flock's centre
      let ex = a.x - (a.ax ?? a.x - 1), ez = a.z - (a.az ?? a.z); const el = Math.hypot(ex, ez) || 1; ex /= el; ez /= el;
      const ccx = (g.cx ?? a.x) - a.x, ccz = (g.cz ?? a.z) - a.z, cl = Math.hypot(ccx, ccz) || 1;
      let dx = ex + ccx / cl * 0.25, dz = ez + ccz / cl * 0.25; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      const D = 140 + r() * 180; let tx = a.x + dx * D, tz = a.z + dz * D;
      if (W) { const w = this.waterSpot(tx, tz, 0, 250, 0.2, 99, r, 12); if (w) { tx = w.x; tz = w.z; } else { tx = a.x + dx * 30; tz = a.z + dz * 30; } }   // a raft's bird to open water
      const d = Math.hypot(tx - a.x, tz - a.z), v = 11 + r() * 3;
      a.fl = { sx: a.x, sy: a.y, sz: a.z, tx, tz, ty: W ? this.surfAt(tx, tz) : H.atXZ(tx, tz), u: 0, dur: Math.max(2, d / v), peak: 12 + r() * 14 + d * 0.04 };
      a.flSeq = g.fleeSeq; a.air = 1; a.turnC = null; a.spd = v;
    }
    const mass = SPECIES[a.sp].mass_kg || 3, beat = FLOCK_BEAT * Math.pow(Math.max(0.02, mass) / 3, -0.35);
    if (a.fl) {
      const F = a.fl; F.u = Math.min(1, F.u + dt / F.dur);
      const u = F.u, ox = a.x, oy = a.y, oz = a.z;
      a.x = F.sx + (F.tx - F.sx) * u; a.z = F.sz + (F.tz - F.sz) * u;
      const rise = u < 0.2 ? Math.sin(u / 0.2 * Math.PI / 2) : 1 - Math.pow((u - 0.2) / 0.8, 2.4);
      a.y = Math.max((W ? this.surfAt(a.x, a.z) : H.atXZ(a.x, a.z)) + 0.1, F.sy + (F.ty - F.sy) * u + F.peak * rise);
      const flap = u < 0.6 || u > 0.94;   // beating up and away, a glide down, a few beats to land
      a.amp = damp(a.amp, flap ? 1 : 0, 6, dt); a.pose = damp(a.pose, 0, 10, dt);
      if (flap) a.phase += dt * TAU * beat; else a.phase = damp(a.phase, Math.round(a.phase / TAU) * TAU + 0.6, 6, dt);
      const vx = a.x - ox, vy = a.y - oy, vz = a.z - oz, vh = Math.hypot(vx, vz);
      if (vh > 1e-5) a.yaw = Math.atan2(vx, vz);
      a.pitch = -Math.atan2(vy, vh + 1e-5) * 0.5; a.spd = vh / Math.max(dt, 1e-4);
      if (u >= 1) { a.fl = null; a.air = 0; a.pitch = 0; a.state = D_GRAZE; a.t = 1 + r() * 3; }
      return;
    }
    a.air = 0;
    const speed = this.herdSteer(a, g, dt, r, false);
    if (speed < 0.05 && r() < dt * 0.8) { a.flickV = 1; a.eatK = EAT_PECK; }   // a peck at the grass (a dabble on the water)
    a.amp = damp(a.amp, speed > 0.1 ? 1 : 0, 10, dt);
    a.phase += dt * TAU * speed / Math.max(0.12, 0.35 * Math.cbrt(mass));
    a.pose = damp(a.pose, 1, 8, dt); a.pitch = damp(a.pitch, 0, 8, dt); a.spd = speed;
    a.y = W ? this.surfAt(a.x, a.z) + 0.01 * Math.sin(this.time * 1.3 + a.rank) : H.atXZ(a.x, a.z);
  }
  // ---- the murmuration (2026-11-08) ----------------------------------------------------------------------------------
  // A field flock (starlings, blackbirds: motion 'murmur') of 30 or more takes to the air for MUR_S at dusk in fall and
  // winter (or when murmur(key) asks, for debugging) and wheels over its roost: each bird flies by Couzin's zones in
  // three dimensions with its MOTION_NB nearest flying neighbours (repulsion inside zor, else orientation and attraction,
  // none in its rear blind angle), held within roostR of the roost horizontally and lo-hi m over the ground, at a
  // starling's speed; now and then one bird turns sharply and the turn runs through the flock (orientation passes it
  // neighbour to neighbour: the waves of a murmuration, Attanasi et al. 2014, Nature Physics 10: 691-696, Cavagna et al.
  // 2010, PNAS 107: 11865). Then they come down round the roost. Zones in metres here: the birds are drawn grown in flight.
  murStep(a, g, dt) {
    const P = MOTION.murmur.air, H = this.heights, r = a.rng, Hh = this.hHash;
    if (!a.mur) {   // up: from where it stands, up and out
      a.mur = true; a.air = 1; a.turnC = null; const an = r() * TAU;
      a.vx = Math.sin(an) * 4; a.vz = Math.cos(an) * 4; a.vy = 5 + r() * 3;
      g.mx ??= g.cx ?? a.x; g.mz ??= g.cz ?? a.z;
    }
    if (!(g.murT > 0)) {   // down round the roost
      const an = r() * TAU, d = Math.sqrt(r()) * 30, tx = g.mx + Math.cos(an) * d, tz = g.mz + Math.sin(an) * d, dd = Math.hypot(tx - a.x, tz - a.z);
      a.fl = { sx: a.x, sy: a.y, sz: a.z, tx, tz, ty: H.atXZ(tx, tz), u: 0, dur: Math.max(2, dd / 10), peak: 4 };
      a.mur = false; return;
    }
    const NB = this._nb ||= [], ND = this._nd ||= new Float64Array(MOTION_NB + 1); let nn = 0;
    const R2 = P.zoa * P.zoa, c = Math.ceil(P.zoa / BUCKET), bi = Math.floor(a.x / BUCKET), bj = Math.floor(-a.z / BUCKET);
    if (Hh) for (let j = bj - c; j <= bj + c; j++) for (let i = bi - c; i <= bi + c; i++) {
      const arr = Hh.get(i + j * 4096); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const b = arr[k]; if (b === a || !b.mur || b.sp !== a.sp) continue;
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, q = dx * dx + dy * dy + dz * dz; if (q > R2) continue;
        if (nn === MOTION_NB && q >= ND[nn - 1]) continue;
        let p = nn < MOTION_NB ? nn++ : nn - 1;
        while (p > 0 && ND[p - 1] > q) { ND[p] = ND[p - 1]; NB[p] = NB[p - 1]; p--; }
        ND[p] = q; NB[p] = b;
      }
    }
    const sp0 = Math.hypot(a.vx, a.vy, a.vz) || 1, fx = a.vx / sp0, fy = a.vy / sp0, fz = a.vz / sp0, cb = -Math.cos(P.blind);
    let rx = 0, ry = 0, rz = 0, nr = 0, ox = 0, oy = 0, oz = 0, no = 0, ax = 0, ay = 0, az = 0, na = 0, lx = 0, ly = 0, lz = 0;
    for (let k = 0; k < nn; k++) {
      const b = NB[k], d = Math.sqrt(ND[k]) || 1e-3, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d, uz = (b.z - a.z) / d;
      lx += b.x; ly += b.y; lz += b.z;
      if (d < P.zor) { rx -= ux; ry -= uy; rz -= uz; nr++; continue; }
      if (ux * fx + uy * fy + uz * fz < cb) continue;
      const bs = Math.hypot(b.vx, b.vy, b.vz) || 1;
      if (d < P.zoo) { ox += b.vx / bs; oy += b.vy / bs; oz += b.vz / bs; no++; } else { ax += ux; ay += uy; az += uz; na++; }
    }
    // orientation with its neighbours, a steady pull to their centre (the flock holds together), repulsion inside zor
    let dx = 0, dy = 0, dz = 0;
    if (no) { const l = Math.hypot(ox, oy, oz) || 1; dx += ox / l; dy += oy / l; dz += oz / l; }
    if (na) { const l = Math.hypot(ax, ay, az) || 1; dx += ax / l * 0.6; dy += ay / l * 0.6; dz += az / l * 0.6; }
    if (nn) { const cx = lx / nn - a.x, cy = ly / nn - a.y, cz = lz / nn - a.z, l = Math.hypot(cx, cy, cz) || 1; dx += cx / l * 0.35; dy += cy / l * 0.35; dz += cz / l * 0.35; }
    if (nr) { const l = Math.hypot(rx, ry, rz) || 1; dx += rx / l * 1.4; dy += ry / l * 1.4; dz += rz / l * 1.4; }
    // and a weak pull to the whole flock's centre (the cohesion a roosting murmuration keeps: Hildenbrandt, Carere and
    // Hemelrijk 2010, Behavioral Ecology 21: 1349-1359, the StarDisplay model's roost attraction)
    if (g.mcx !== undefined) { const cx = g.mcx - a.x, cy = g.mcy - a.y, cz = g.mcz - a.z, l = Math.hypot(cx, cy, cz) || 1, k = Math.min(0.5, l / 120); dx += cx / l * k; dy += cy / l * k; dz += cz / l * k; }
    const dl = Math.hypot(dx, dy, dz); if (dl > 1e-6) { dx /= dl; dy /= dl; dz /= dl; } else { dx = fx; dy = fy; dz = fz; }
    // the roost holds it, and the band of air over the ground
    const hx = g.mx - a.x, hz = g.mz - a.z, hd = Math.hypot(hx, hz), gy = H.atXZ(a.x, a.z);
    if (hd > P.roostR) { const k = Math.min(1.5, (hd - P.roostR) / P.roostR); dx += hx / hd * k; dz += hz / hd * k; }
    if (a.y < gy + P.lo) dy += Math.min(1.5, (gy + P.lo - a.y) / 10); else if (a.y > gy + P.hi) dy -= Math.min(1.5, (a.y - gy - P.hi) / 10);
    dx += fx * 1.2 + (r() - 0.5) * P.noise * 2; dy += fy * 1.2 + (r() - 0.5) * P.noise; dz += fz * 1.2 + (r() - 0.5) * P.noise * 2;
    if (r() < dt * 0.1 / Math.max(10, g.mem?.length || 10)) { const t = (r() < 0.5 ? -1 : 1) * 1.3, c2 = Math.cos(t), s2 = Math.sin(t); [dx, dz] = [dx * c2 - dz * s2, dx * s2 + dz * c2]; }   // a sudden turn: the wave starts here
    const L = Math.hypot(dx, dy, dz) || 1, tr = Math.min(1, dt * 3.2), v = P.speed * (0.9 + 0.2 * Math.sin(this.time * 0.7 + a.rank));
    const oyaw = a.yaw;
    a.vx += (dx / L * v - a.vx) * tr; a.vy += (dy / L * v * 0.6 - a.vy) * tr; a.vz += (dz / L * v - a.vz) * tr;
    a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
    a.y = Math.max(a.y, H.atXZ(a.x, a.z) + 3);
    const vh = Math.hypot(a.vx, a.vz);
    a.yaw = Math.atan2(a.vx, a.vz); a.pitch = -Math.atan2(a.vy, vh + 1e-5) * 0.7; a.roll = damp(a.roll || 0, Math.max(-0.9, Math.min(0.9, wrapAngle(a.yaw - oyaw) / Math.max(dt, 1e-3) * 0.25)), 6, dt);
    const mass = SPECIES[a.sp].mass_kg || 0.08, beat = FLOCK_BEAT * Math.pow(Math.max(0.02, mass) / 3, -0.35), glide = Math.sin(this.time * 0.9 + a.rank * 0.7) < -0.5;
    a.amp = damp(a.amp, glide ? 0 : 1, 8, dt); a.pose = damp(a.pose, 0, 10, dt);
    if (!glide) a.phase += dt * TAU * beat; a.spd = Math.hypot(vh, a.vy);
  }
  // A field flock's murmuration now (debugging; key: its aggregate's, or the largest field flock live).
  murmur(key = null, seconds = MUR_S) {
    let A = key ? this.herdAgg?.get(key) : null;
    if (!A) for (const B of this.herdAgg?.values() || []) if (B.live && B.g?.mem?.length && motionOf(B.s) === 'murmur' && (!A || B.n > A.n)) A = B;
    if (!A?.g) return null;
    A.g.murT = seconds; A.g.mx = A.g.cx; A.g.mz = A.g.cz; return A.key;
  }
  // ---- migration skeins (2026-11-07; skeinPlan.js) ---------------------------------------------------------------------
  // Each species with a skein plan for the season (herds.json skeins: the V-flying migrants, spring north and fall south
  // along the valley axis) crosses the tile in V's and echelons on the wall clock's schedule (skeinPlan.js
  // activeSkeins), every page seeing the same ones. Drawn on one InstancedMesh per species on the live bird's own body
  // (the drawn model's middle tier, else the procedural one) with its wings spread and beating (aAnim phase per bird,
  // amp 1, pose 0) on the segmented wing rig, grown with distance as birds in flight are so a skein stays readable from
  // the ground kilometres off (SKEIN_PX px of wingspan at least, SKEIN_GROW times at most). Flying height: its
  // plan's height over the highest ground at its lead and up to 1.2 km ahead, eased (skeinBase). Scenery: not hunted, perceived, counted or streamed.
  skeinUpdate(dt) {
    const S = this.skeinT ||= { meshes: new Map(), used: new Set(), clear: new Map(), o: {} };
    S.used.clear();
    const season = this.season, T = Date.now() / 1000, id = this.tile.id || 'tile', size = this.tile.size || 10000;
    if (Object.keys(SKEINS).length) {
      const C = this.camPos, cam = this.camera, px = cam ? 2 * Math.tan((cam.fov || 50) * Math.PI / 360) / Math.max(200, (typeof window !== 'undefined' && window.innerHeight) || 800) : 0.0012;
      const e = this._e, q = this._q, p = this._p, sc = this._s, m4 = this._m, o = S.o;
      for (const k of Object.keys(SKEINS)) {
        const s = +k, plan = SKEINS[s][season]; if (!plan) continue;
        const list = activeSkeins(id, SPECIES[s].code, plan, T, size); if (!list.length) continue;
        let need = 0; for (const sk of list) need += sk.n;
        const M = this.skeinMesh(s, need), mesh = M.mesh, IM = mesh.instanceMatrix.array, an = mesh.geometry.attributes.aAnim;
        const sp = SPECIES[s], mass = sp.mass_kg || 3, span = 1.6 * Math.cbrt(mass / 3), beat = FLOCK_BEAT * Math.pow(Math.max(0.02, mass) / 3, -0.35) * 0.85;
        let j = 0;
        for (const sk of list) {
          // the whole skein grown about its lead place by one factor, so its V keeps its shape on screen as its birds grow
          birdIn(sk, 0, T, span, beat, o); const lx = o.x, ln = o.n;
          const y0 = this.skeinBase(sk, lx, ln, dt, S) + sk.agl, d0 = Math.hypot(lx - C.x, y0 - C.y, -ln - C.z);
          const grow = Math.min(SKEIN_GROW, Math.max(1, d0 * px * SKEIN_PX / span));
          for (let i = 0; i < sk.n; i++, j++) {
            birdIn(sk, i, T, span, beat, o);
            const x = lx + (o.x - lx) * grow, z = -(ln + (o.n - ln) * grow), y = y0 + o.up * grow;
            e.set(0, Math.PI - o.yaw, 0, 'YXZ'); q.setFromEuler(e); p.set(x, y, z); sc.setScalar(sp.scale * grow * (M.unit || 1));   // (a compass heading to the scene's yaw: z points south)
            m4.compose(p, q, sc); m4.toArray(IM, j * 16);
            if (an) { an.array[j * 4] = o.phase; an.array[j * 4 + 1] = 1; an.array[j * 4 + 2] = 0; an.array[j * 4 + 3] = 0; }
          }
        }
        mesh.count = j; mesh.visible = j > 0; mesh.instanceMatrix.needsUpdate = true; if (an) an.needsUpdate = true;
        S.used.add(s);
      }
    }
    for (const [s, M] of S.meshes) if (!S.used.has(s)) { M.mesh.count = 0; M.mesh.visible = false; }
    if (S.clear.size > 64) S.clear.clear();
  }
  // a skein's flying base: the highest ground at its lead and 600 and 1,200 m ahead (inside the tile), eased over ~15 s,
  // so it climbs over a ridge before it reaches it and comes down over a valley; kept per skein
  skeinBase(sk, x, n, dt, S) {
    const H = this.heights, fx = Math.sin(sk.heading), fn = Math.cos(sk.heading), size = this.tile.size || 10000;
    const at = (d) => { const xx = Math.min(size, Math.max(0, x + fx * d)), nn = Math.min(size, Math.max(0, n + fn * d)); return H.atXZ(xx, -nn); };
    const want = Math.max(at(0), at(600), at(1200)), was = S.clear.get(sk.id);
    const y = was === undefined ? want : was + (want - was) * Math.min(1, dt / 15);
    S.clear.set(sk.id, y); return y;
  }
  skeinMesh(k, need) {
    const S = this.skeinT, st = this.drawn[k], drawn = this.meshOn(k);
    const tier = drawn ? Math.min(1, st.tiers.length - 1) : -1, src = drawn ? st.tiers[tier] : this.meshes[k];
    let M = S.meshes.get(k);
    if (M && M.src === src && M.cap >= need) return M;
    if (M) { this.group.remove(M.mesh); M.mesh.geometry.dispose(); M.mesh.material.dispose(); }
    const model = drawn ? st.model : SPECIES[k].model, cap = Math.max(32, Math.ceil(need * 1.5));
    const geo = src.geometry.clone();
    for (const name of ['aAnim', 'aAnim2', 'aClip', 'aBend']) if (geo.attributes[name]) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
    const mesh = new THREE.InstancedMesh(geo, animalMaterial(this.atmosphere, model, { map: drawn ? model.maps?.[tier] || null : null }), cap);
    mesh.count = 0; mesh.frustumCulled = false; mesh.name = `${SPECIES[k].one} skeins`;
    this.group.add(mesh);
    M = { mesh, src, cap, unit: 1 };
    S.meshes.set(k, M);
    return M;
  }
  // ---- the far tier (2026-11-07) ------------------------------------------------------------------------------------
  // A planned herd whose centre is beyond LIVE_R + its radius (spawnHerds) is one aggregate (herdAgg: its centre, its
  // grazing front's waypoint and its members' places round the centre, A.lay), drifting as a big herd's frame drifts
  // (aggDrift: 0.08 m/s toward the most open of a few spots 30-80 m on, within twice its radius of home; still while the
  // herd is down), and drawn as its members' bodies: one InstancedMesh per species on the geometry, material and haze of
  // the tier the live animals are drawn with at that range (the drawn model's farthest tier, else the procedural body),
  // posed from FAR_TPL template rows of the same far clip drive (grazing, or bedded at the herd's hours). Each body is
  // grown so it stays about FAR_PX px long (at most FAR_GROW times), so a herd reads as a spread of dots from a ridge
  // 1-3 km off. The places are the members' own (herdLayout, or where they were when the herd went far: herdKeep), so
  // when the eye comes in the members spawn exactly where their far bodies stood, in the pose they were drawn in (no
  // pop); going out, the far bodies take the members' last places. Rewritten every FAR_STEP s (the drift is 2 cm a step).
  // Not hunted, counted, perceived, streamed or souled: nothing but these meshes knows the far bodies.
  // A far herd on the fields (2026-11-08): the same goals as its informed members', taken by the herd as a whole every
  // AGG_GOAL_S: water when its thirst passes the archetype's hours (the way down the water distance, at a trot), else the
  // best forage within reach if it is worth the walk (at a grazing walk), else it stays; it grazes the cells under it at
  // its members' intake, lays trail every ~10 m it travels (more for more animals), drinks at the water. Still while the
  // herd is down at its hours, and a raft holds its water. hour: the hour it runs at (a fast-forward passes its own).
  aggStep(A, dt, hour = this.hour) {
    const F = this.fields, P = MOTION[motionOf(A.s)];
    if (A.flock === 'water' || !F) return;
    const n = -A.z, rr = A.rng;
    A.th = (A.th ?? rr() * (P.thirst || 1)) + dt / 3600;   // (thirst runs day and night; it walks to water when up)
    if (!A.flock && !this.herdUp(A.s, hour)) return;
    if (P.thirst && A.th > 0.5 && F.water(A.x, n) < Math.max(20, A.r * 0.4)) A.th = 0;
    if ((A.gT = (A.gT ?? 0) - dt) <= 0) {
      A.gT = AGG_GOAL_S * (0.7 + 0.6 * rr()); A.gw = 0; A.gk = 0;
      if (P.thirst && A.th > P.thirst) { const w = F.waterDir(A.x, n, this._wd ||= { x: 0, n: 0 }); if (w) { A.gx = w.x; A.gz = -w.n; A.gw = 1; A.gk = 1; } }
      if (!A.gw && P.reach.length) {
        const here = F.utility(A.x, n); let best = here;
        for (const R of [...P.reach, P.reach[P.reach.length - 1] * 2]) for (let q = 0; q < 8; q++) {
          const an = (q + rr() * 0.5) * TAU / 8, u = F.utility(A.x + Math.cos(an) * (R + A.r), n + Math.sin(an) * (R + A.r)) - R * 0.0006;
          if (u > best) { best = u; A.gx = Math.cos(an); A.gz = -Math.sin(an); }
        }
        if (best > here * 1.08 + 0.02) A.gw = 1;
      }
    }
    const v = !A.gw ? 0 : A.gk ? P.trot * 0.8 : P.walk * 0.3, step = v * dt;
    if (step > 0) {
      // the way: of five headings near the goal, the cheapest (slope against, trail for), as a walker takes it
      const H = this.heights, h0 = H.atXZ(A.x, A.z), base = Math.atan2(A.gx, A.gz); let best = -1e9, bx = A.gx, bz = A.gz;
      for (let q = -2; q <= 2; q++) {
        const an = base + q * 0.35, sx = Math.sin(an), sz = Math.cos(an), x = A.x + sx * 15, z = A.z + sz * 15;
        const sc = Math.cos(q * 0.35) - 2.2 * (Math.abs(H.atXZ(x, z) - h0) / 15) ** 1.4 + 0.5 * F.trail(x, -z);
        if (sc > best) { best = sc; bx = sx; bz = sz; }
      }
      const ox = A.x, oz = A.z; A.x += bx * step; A.z += bz * step;
      A.trl = (A.trl || 0) + step;
      while (A.trl >= 10) { A.trl -= 10; const u = 1 - A.trl / Math.max(step, 1e-3); F.walk(ox + (A.x - ox) * u, -(oz + (A.z - oz) * u), Math.min(40, 2 + A.n * 0.12)); }
    }
    if (A.gk !== 1 && P.intake) {   // grazing as it goes: its members' intake over the cells under it
      A.bite = (A.bite || 0) + A.n * P.intake * Math.pow((SPECIES[A.s].mass_kg || 150) / 500, 0.75) * dt;
      while (A.bite >= 6) { A.bite -= 6; const an = rr() * TAU, d = Math.sqrt(rr()) * A.r * 0.8; F.graze(A.x + Math.cos(an) * d, n - Math.sin(an) * d, 6); }
    }
  }
  // A debugging fast-forward (the host's): the far herds and the fields run `hours` on at `stepS` a step, the hour of the
  // day advancing with them (the live members are put back on the far tier first). For the time-lapse captures.
  herdFastForward(hours, stepS = 60, startHour = this.hour) {
    if (this.mirror || !this.herdAgg || !this.fields) return 0;
    for (const A of this.herdAgg.values()) if (A.live) { this.herdKeep(A); A.live = false; for (const a of A.g?.mem || []) this.byId.delete(a.id); A.g = null; }
    this.dirty = true;
    const steps = Math.round(hours * 3600 / stepS); let h = startHour;
    for (let k = 0; k < steps; k++) {
      this.fields.advance(stepS); h = (h + stepS / 3600) % 24;
      for (const A of this.herdAgg.values()) this.aggStep(A, stepS, h);
    }
    this.ffHour = h;
    return steps;
  }
  // ---- herds between pages (phase 5; animalNet.js "Herds") ------------------------------------------------------------
  // The host's `h` rows: each planned herd's aggregate, when it moved more than HERD_MOVE m, its flight began or ended,
  // a member died, or HERD_EVERY ticks passed (all of them on a full snapshot). A row:
  //   [key, slot, plan index, live, x, z, gx, gz, gw, th, 0, 0, fleeT, ax, az, dead ranks]
  // (2026-11-08: gx, gz, gw the herd's informed members' goal, its weight; th the far herd's thirst)
  // (x, z its centre; wx, wz its front's waypoint or flight point; fc, hd its frame; fleeT the flight left; ax, az the
  // flight's origin, the threat; NaN-free: a value not known goes as null).
  herdRows(full, sent, every) {
    const out = []; if (!this.herdAgg) return out;
    const q = v => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null), q3 = v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
    for (const [key, A] of this.herdAgg) {
      const g = A.live ? A.g : null, flee = g ? (g.fleeT > 0 ? q(g.fleeT) : 0) : 0, dead = A.dead ? [...A.dead] : [];
      const last = sent.get(key);
      const moved = !last || Math.hypot(A.x - last.x, A.z - last.z) > HERD_MOVE, changed = !last || (flee > 0) !== (last.flee > 0) || dead.length !== last.dead || A.live !== last.live;
      if (!full && !moved && !changed && ++last.ticks < every) continue;
      out.push([key, A.s, A.i, A.live ? 1 : 0, q(A.x), q(A.z), q3(g ? g.gx : A.gw ? A.gx : 0), q3(g ? g.gz : A.gw ? A.gz : 0), q3(g ? g.gw : A.gw || 0), q(A.th), 0, 0, flee, q(g?.ax), q(g?.az), dead]);
      sent.set(key, { x: A.x, z: A.z, flee, dead: dead.length, live: A.live, ticks: 0 });
    }
    return out;
  }
  // A mirror's: the host's rows into this page's aggregates (made on first sight, the season's), for the far tier and
  // for spawning the members here (mirrorHerdLive).
  mirrorHerds(rows) {
    const season = this.season; if (!season) return;
    if (this.herdSeason !== season || !this.herdAgg) { this.herdAgg = new Map(); this.herdSeason = season; }
    for (const r of rows) {
      if (!Array.isArray(r) || r.length < 16) continue;
      const [key, s, i, live, x, z, gx, gz, gw, th, , , fleeT, ax, az, dead] = r, plan = HERDS[s]?.[season]?.[i];
      if (!plan || typeof key !== 'string') continue;
      let A = this.herdAgg.get(key);
      if (!A) this.herdAgg.set(key, A = { key, flock: FLOCK[s] || null, s, i, n: plan.count, r: plan.r, x: plan.x, z: -plan.n, hx: plan.x, hz: -plan.n, g: null, live: false, lay: null, wx: undefined, wz: undefined, rng: mulberry32(seedOf(`${SPECIES[s].code}:${season}:${i}`, 0xa66)), wt: 0 });
      A.remote = true; A.hostLive = !!live;
      if (Number.isFinite(x) && !A.live) { A.x = x; A.z = z; }   // (while its members live here, they carry the centre: herdPass)
      A.hgx = +gx || 0; A.hgz = +gz || 0; A.hgw = +gw || 0; if (Number.isFinite(th)) A.th = th;
      A.fleeT = +fleeT || 0; A.ax = ax; A.az = az;
      if (Array.isArray(dead) && dead.length) { A.dead ||= new Set(); for (const m of dead) if (Number.isInteger(m)) A.dead.add(m); }
    }
  }
  // A mirror's own herds: every 0.5 s, each aggregate within LIVE_R + its radius of this player spawns its members here
  // (spawnHerd, the same ids and places as the host's) and one that falls out of range keeps its members' places
  // (herdKeep) and goes back to the far tier. Its members run the herd steering here under the host's frame.
  mirrorHerdLive(dt) {
    if (!this.herdAgg?.size) return;
    if ((this._mhT = (this._mhT || 0) - dt) > 0) return;
    this._mhT = 0.5;
    const P = this.flight.pos; let changed = false;
    for (const A of this.herdAgg.values()) {
      if (!A.remote || !this.sim[A.s]) continue;
      const near = Math.hypot(A.x - P.x, A.z - P.z) < LIVE_R + A.r;
      if (near === A.live) continue;
      changed = true;
      if (near) { const keep = new Set(); A.live = true; this.spawnHerd(A, keep); if (this.farT) this.farT.acc = FAR_STEP; }
      else {
        this.herdKeep(A); A.live = false;
        for (const a of A.g?.mem || []) if (!this.held.has(a.id) && !a.dead) this.byId.delete(a.id);
        A.g = null; if (this.farT) this.farT.acc = FAR_STEP;
      }
    }
    if (changed) this.dirty = true;
  }
  // Slot k's far mesh, made (again) when its source tier changed (the drawn model loaded) or it needs more room.
  farMesh(k, need) {
    const F = this.farT, st = this.drawn[k], drawn = this.meshOn(k);
    const tier = drawn ? Math.min(2, st.tiers.length - 1) : -1, src = drawn ? st.tiers[tier] : this.meshes[k];
    let M = F.meshes.get(k);
    if (M && M.src === src && M.cap >= need) return M;
    if (M) { this.group.remove(M.mesh); M.mesh.geometry.dispose(); M.mesh.material.dispose(); }
    const model = drawn ? st.model : SPECIES[k].model, cap = Math.max(16, Math.ceil(need * 1.25));
    const geo = src.geometry.clone();
    for (const name of ['aAnim', 'aAnim2', 'aClip', 'aBend']) if (geo.attributes[name]) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
    const mesh = new THREE.InstancedMesh(geo, animalMaterial(this.atmosphere, model, { map: drawn ? model.maps?.[tier] || null : null }), cap);
    mesh.count = 0; mesh.frustumCulled = false; mesh.name = `${SPECIES[k].one} far herds`; mesh.receiveShadow = true;
    if (PLAYABLE.includes(k)) { selfLit(mesh.material); mesh.layers.enable(1); }
    this.group.add(mesh);
    M = { mesh, src, cap, model, skin: drawn ? st.model.skin : null, legs: drawn ? st.legs : null, tpl: null, drop: this.drops[k] };
    F.meshes.set(k, M);
    return M;
  }
  // FAR_TPL pose rows per state (0 grazing, 1 bedded) from the live animals' own drives: the leg engine's far drive, the
  // skinned clips', or none (the procedural body: aAnim alone).
  farTemplates(M) {
    const T = [];
    for (const pose of [0, 1]) {
      const A4 = new Float32Array(FAR_TPL * 4), C4 = new Float32Array(FAR_TPL * 4), B4 = new Float32Array(FAR_TPL * 4), r = mulberry32(0xfa7 + pose);
      for (let j = 0; j < FAR_TPL; j++) {
        A4.set([r() * TAU, 0, pose, pose ? 0 : 1], j * 4);
        if (M.legs) { const d = { far: null }, I = { v: 0, pose, flick: pose ? 0 : 1 }; M.legs.write(d, j, 0.016, -1, I, C4, B4); M.legs.write(d, j, r() * 3, -1, I, C4, B4); }
        else if (M.skin) { const cs = makeClipState(); driveClips(M.skin, DEER_DRIVE, cs, 0, pose, pose ? 0 : 1, 0.016, C4, j); driveClips(M.skin, DEER_DRIVE, cs, 0, pose, pose ? 0 : 1, 2 + r() * 3, C4, j); bendOf(DEER_DRIVE, cs, 0, 0, M.skin, B4, j); }
      }
      T.push({ A4, C4, B4 });
    }
    { const A4 = new Float32Array(FAR_TPL * 4), r = mulberry32(0xfa9); for (let j = 0; j < FAR_TPL; j++) A4.set([r() * TAU, 0, 1, 0], j * 4); T.push({ A4, C4: new Float32Array(FAR_TPL * 4), B4: new Float32Array(FAR_TPL * 4) }); }   // a flock bird: folded, on its feet
    return T;
  }
  farHerds(dt, mirror) {
    const F = this.farT ||= { meshes: new Map(), acc: FAR_STEP, used: new Set() };
    F.acc += dt;
    if (F.acc < FAR_STEP) return;
    const step = F.acc; F.acc = 0;
    const aggs = this.herdAgg; F.used.clear();
    if (aggs && aggs.size) {
      const by = new Map();
      for (const A of aggs.values()) {
        if (A.live || !this.sim[A.s]) continue;
        if (!mirror) this.aggStep(A, step);
        let L = by.get(A.s); if (!L) by.set(A.s, L = []); L.push(A);
      }
      const C = this.camPos, cam = this.camera, px = cam ? 2 * Math.tan((cam.fov || 50) * Math.PI / 360) / Math.max(200, (typeof window !== 'undefined' && window.innerHeight) || 800) : 0.0012;
      const e = this._e, q = this._q, p = this._p, sc = this._s, m4 = this._m;
      for (const [k, list] of by) {
        let need = 0; for (const A of list) need += A.n;
        if (!need) continue;
        const M = this.farMesh(k, need), mesh = M.mesh, IM = mesh.instanceMatrix.array, at = mesh.geometry.attributes;
        M.tpl ||= this.farTemplates(M);
        const sp = SPECIES[k], bl = 2.2 * (BODY_Y[k] || 0.75), bird = !!FLOCK[k], up = bird || this.herdUp(k), Tp = M.tpl[bird ? 2 : up ? 0 : 1], pose = bird ? 0 : up ? 0 : 1;
        const dMax = bl * FAR_GROW / Math.max(1e-5, px);   // past this a grown body is under a pixel: not drawn
        let j = 0;
        for (const A of list) {
          if (Math.hypot(A.x - C.x, A.z - C.z) - A.r > dMax) continue;
          const Lay = A.lay || (A.lay = this.herdLayout(A)), W = A.flock === 'water';
          for (let mi = 0; mi < A.n; mi++, j++) {
            const o = mi * 6, x = A.x + Lay[o], z = A.z + Lay[o + 1], size = Lay[o + 3];
            const d = Math.hypot(x - C.x, z - C.z, this.heights.atXZ(x, z) - C.y);
            const grow = clamp01((d * px * FAR_PX / (bl * size) - 1) / (FAR_GROW - 1)) * (FAR_GROW - 1) + 1;
            e.set(0, Lay[o + 2], 0, 'YXZ'); q.setFromEuler(e);
            p.set(x, W ? this.surfAt(x, z) : this.heights.atXZ(x, z) - M.drop * pose * size, z); sc.setScalar(size * sp.scale * grow);
            m4.compose(p, q, sc); m4.toArray(IM, j * 16);
            const t = (mi % FAR_TPL) * 4;
            if (at.aAnim) at.aAnim.array.set(Tp.A4.subarray(t, t + 4), j * 4);
            if (at.aClip) at.aClip.array.set(Tp.C4.subarray(t, t + 4), j * 4);
            if (at.aBend) at.aBend.array.set(Tp.B4.subarray(t, t + 4), j * 4);
          }
        }
        mesh.count = j; mesh.visible = j > 0; mesh.instanceMatrix.needsUpdate = true;
        for (const name of ['aAnim', 'aAnim2', 'aClip', 'aBend']) if (at[name]) at[name].needsUpdate = true;
        F.used.add(k);
      }
    }
    for (const [k, M] of F.meshes) if (!F.used.has(k)) { M.mesh.count = 0; M.mesh.visible = false; }
  }
  // The drawn meshes' second channel (aAnim2.x, .y; see animalModels.js rig templates), eased per animal.
  extra(a, dt) {
    const kn = KIN[a.sp];
    if (kn === SQ) {
      const wood = a.path && (a.state === S_CLIMB || a.state === S_OUT || a.state === S_IN || a.state === S_SIT);
      a.e0 = damp(a.e0, wood ? a.splay || 0 : a.state === S_CLIMB || a.state === S_DOWN || a.state === S_RAIDP ? 1 : 0, 8, dt);   // legs splayed round the trunk
      a.e1 = damp(a.e1, a.flick, 5, dt);                                             // the tail tip lags the flick
    } else if (kn === QU || kn === MQ) {
      const fly = a.state === Q_FLY;
      a.e0 = damp(a.e0, fly && a.amp < 0.5 ? 1 : 0, 6, dt);                          // wings set and bowed in the glide
      a.e1 = damp(a.e1, fly ? (a.u > 0.85 ? 1 : 0.4) : 0, 8, dt);                    // tail fanned to land
    } else if (kn === SJ || kn === ST) {
      const fly = a.state === J_FLY;
      a.e0 = damp(a.e0, fly && a.amp < 0.5 ? 0.4 : 0, 6, dt);
      a.e1 = damp(a.e1, fly ? (a.u > 0.75 ? 1 : 0.35) : 0, a.e1 > 0.9 && !fly ? 3 : 8, dt);   // fanned in, and briefly on a hop's landing
    } else if (kn === HK) {
      const stoop = a.state === H_STOOP, brake = a.brake === 1, mantle = a.brake === 2;   // the brake at prey, the mantle over the kill (hkUpdate)
      a.e0 = damp(a.e0, mantle ? 1 : stoop && !brake ? a.pose : 0, brake || mantle ? 10 : 4, dt);   // hands droop as the wings tuck; drooped round the kill
      a.e1 = damp(a.e1, mantle ? 0.7 : brake ? 1 : stoop ? -a.pose : a.state === H_PULL ? 0.3 : 0, brake ? 10 : 4, dt);   // tail closed in the dive, fanned to brake, pulling out, and over the kill
    } else if (kn === RV && DRAWN[a.sp]?.fauna) {   // a corvid slot's own model (installFauna): a bird template's wing bow and tail spread
      a.e0 = damp(a.e0, a.air && a.amp < 0.5 ? 0.12 : 0, 6, dt);                     // wings set, barely bowed, in a glide (a corvid soars flat)
      a.e1 = damp(a.e1, a.air ? 0.35 : 0, 8, dt);                                    // the tail a little spread in the air
      a.e2 = 0; a.e3 = 0;
    } else if (kn === RV) {   // the ground raven: wing flick, head yaw, hop (legs together)
      if (a.wfV > 0) { a.e0 = Math.max(a.e0 * Math.exp(-6 * dt), Math.sin(Math.PI * (1 - a.wfV)) * 0.9); a.wfV -= dt / 0.4; }
      else a.e0 = damp(a.e0, a.wing, a.wing > a.e0 ? 10 : 5, dt);
      a.e1 = damp(a.e1, a.look, 7, dt);
      a.e2 = damp(a.e2, a.hopping, 14, dt); a.e3 = 0;
    } else if (kn === BK) this.antlers(a);
    else if (kn === TK) {
      const fly = a.state === T_FLY;
      a.e0 = damp(a.e0, fly && a.amp < 0.5 ? 1 : 0, 5, dt);                          // wings set and bowed in the glide
      a.e1 = damp(a.e1, fly ? (a.u > 0.85 ? 1 : 0.3) : 0, 6, dt);                    // tail fanned to land
    } else if (kn === GS) { a.e0 = 0; a.e1 = damp(a.e1, a.flick, 5, dt); }       // the tail tip lags the flick
    else if (kn === LZ && REPT[a.sp] === 'snake') { a.e0 = damp(a.e0, a.bend || 0, 4, dt); a.e1 = a.hand || 1; a.e2 = a.sag || 0; a.e3 = a.hoodT || 0; }   // the turn's C, the coil's hand, the ground's sag (snUpdate)
    else if (kn === LZ && (REPT[a.sp] === 'water' || REPT[a.sp] === 'walk')) {   // the C-bend; a swimming crocodile's tail sculls
      a.e0 = a.bend || 0; a.e1 = damp(a.e1, a.state === RP_SWIM ? 0.8 * Math.sin(a.phase) : 0, 6, dt); a.e2 = 0; a.e3 = 0;
    }
    else if (kn === LZ) {   // C-bend, tail-tip whip, blue flash, male
      a.e0 = a.bend || 0;
      a.e1 = damp(a.e1, a.state === L_SPRINT ? Math.sin(a.phase * 0.5) : a.state === L_PUSH ? 0.3 * Math.sin(a.u * 9) : 0, 10, dt);
      a.e2 = 0; a.e3 = a.male;
    }
    // fox, coyote, lion, bear: e3 (gait selector) and the lion's e1 (tail-tip twitch) are set in mmUpdate
  }
  // A buck's antlers for the date (this.month): aAnim2 = (growth, velvet, young forked-horn). Each buck casts on
  // its own day between 1 January and 1 March and regrows from late April (u1-u3, from its id).
  antlers(a) {
    const st = antlerState(this.month, a.u1, a.u2, a.u3);
    a.e0 = st.growth; a.e1 = st.velvet; a.e2 = a.young;
  }

  // ---- HUD and tags (main.js HUD tick) ------------------------------------------------------------
  // "4 squirrels · 2 woodpeckers · 1 raven" within NEAR_R of the player, at most 4 times a second.
  describe(now = performance.now()) {
    if (now - this.lastDescribe < 250) return this.text;
    this.lastDescribe = now;
    const P = this.flight.pos, c = this.counts; c.fill(0);
    for (const a of this.list) {
      const dx = a.x - P.x, dy = a.y - P.y, dz = a.z - P.z, d2 = dx * dx + dy * dy + dz * dz;
      if (a.remote) continue;   // another player's body: named by players.js, not counted
      if (d2 < NEAR_R * NEAR_R && this.present(a)) c[a.sp]++;
      // the field guide's card for a turkey, ground squirrel or fence lizard the first time one is close and in view
      const fg = FG_SEEN[a.sp];
      if (fg && d2 < fg * fg && !this.fgSeen.has(a.sp) && a.vis > 0.5 && this.present(a) && this.meshes[a.sp].visible) {
        this.fgSeen.add(a.sp); fieldGuide.animalSeen(SPECIES[a.sp].code);
      }
    }
    c[DR] += c[BK]; c[BK] = 0;   // bucks count as deer
    c[WP] += c[WF]; c[WF] = 0;   // and female woodpeckers as woodpeckers
    const parts = [];
    for (let k = 0; k < SPECIES.length; k++) if (c[k]) parts.push(`${c[k]} ${c[k] === 1 ? SPECIES[k].one : SPECIES[k].many}`);
    this.text = parts.length ? parts.join(' · ') : (this.list.length ? `none within ${NEAR_R} m` : '–');
    if (this.lastAlarm && this.time - this.lastAlarm.t < 4) this.text = `${SPECIES[INDEX[this.lastAlarm.code]]?.one || this.lastAlarm.code} calls the alarm · ` + this.text;
    this.scanTags();
    return this.text;
  }
  get tagsOn() { return this.identify ? this.identify.tagsOn : true; }
  scanTags() {
    this.tagged.length = 0;
    if (!this.tagsOn) return;
    const cam = this.camera.position, cand = [];
    for (const a of this.list) {
      if (a.vis < 0.3 || a.culled || a.remote || !this.present(a)) continue;   // down a burrow, in a crack, out of sight; another player (named by players.js)
      const dx = a.x - cam.x, dy = a.y - cam.y, dz = a.z - cam.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < TAG_R * TAG_R) cand.push([d2, a]);
    }
    cand.sort((x, y) => x[0] - y[0]);
    for (let i = 0; i < Math.min(TAG_MAX, cand.length); i++) this.tagged.push(cand[i][1]);
  }
  tagMaterial(sp) {
    if (this.tagMats[sp]) return this.tagMats[sp];
    const name = this.names[SPECIES[sp].code] || SPECIES[sp].common || SPECIES[sp].one, font = '600 30px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif';
    const c = document.createElement('canvas'), g = c.getContext('2d');
    g.font = font; const w = Math.ceil(g.measureText(name).width) + 28; c.width = w; c.height = 46;
    g.font = font; g.fillStyle = 'rgba(28,20,10,0.66)'; g.beginPath(); g.roundRect(1, 1, w - 2, 44, 12); g.fill();
    g.fillStyle = '#ffe2b8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, w / 2, 24);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, sizeAttenuation: false, fog: false });
    m.userData.aspect = w / 46;
    return (this.tagMats[sp] = m);
  }
  placeTags() {   // per frame: follow the tagged animals (at most TAG_MAX sprites)
    const on = this.tagsOn; this.tagGroup.visible = on;
    const H = 0.028 * Math.tan(((this.camera && this.camera.fov) || 50) * Math.PI / 360) / 0.7002; let used = 0;   // the same height on screen at any lens (0.028 at the 70 degrees it was sized for; 0.7002 = tan 35)
    if (on) for (const a of this.tagged) {
      if (!this.byId.has(a.id)) continue;
      let sp = this.tagPool[used];
      if (!sp) { sp = new THREE.Sprite(this.tagMaterial(a.sp)); sp.renderOrder = 19; this.tagPool.push(sp); this.tagGroup.add(sp); }
      const m = this.tagMaterial(a.sp); if (sp.material !== m) sp.material = m;
      sp.scale.set(H * m.userData.aspect, H, 1);
      sp.position.set(a.x, a.y + TAG_DY[a.sp], a.z); sp.visible = true; used++;
    }
    for (let i = used; i < this.tagPool.length; i++) this.tagPool[i].visible = false;
  }

  // debugging: { total, squirrel, woodpecker, raven, deer, ms }
  get stats() {
    const o = { total: this.list.length, ms: +this.ms.toFixed(3) };
    SPECIES.forEach((sp, k) => { o[sp.one] = this.bySpecies[k].length; });
    return o;
  }
}
