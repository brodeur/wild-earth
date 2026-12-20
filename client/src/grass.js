import * as THREE from 'three';
import { uniforms as atmo, ATMOSPHERE_GLSL } from './atmosphere.js';
import { SEASON_LOOK, seasonOfDate } from './season.js';
import { buildAnnualClump, buildBunchClump, buildTussockClump, buildOatClump, buildSwardClump, buildTuftClump, tuftEnvelope } from './grassBlades.js';
import { windUniforms, WIND_GLSL } from './wind.js';
import { groundUniforms, GROUND_GLSL, seasonState } from './terrain.js';
import { ShrubField, ClumpField, KIND, waterAt, shrubLeaves } from './shrubfield.js';
import { GrassShells } from './grassShells.js';
import { rockKeep } from './tilepackage.js';
import { bodyScale, onBodyScale } from './bodyScale.js';
import { SPECIES, SPECIES_IDS, mulberry32 } from './trees.js';
import { seasonMonth } from './treegen.js';

// Grass in the Sierra foothill savanna: non-native annuals (wild oat, bromes, medusahead) over
// purple needlegrass bunchgrass. One population of plants, drawn two ways:
//   blades (to ~85 m): instanced clumps of real blade geometry, one mesh per type (annual, bunch),
//                    in three tiers that read nested rank ranges of the same placement: every plant
//                    within ~16 m (the ground tier, its own pair of meshes, refilled more often), the
//                    lowest 41% of ranks to 16-30 m (close), the lowest 5.5% to 55-85 m (main);
//   impostors (to 250 m): some plants also carry a card, a baked picture of their own blade clump
//                    (bake): annual tufts (the lowest ranks of the annuals), needlegrass tussocks (the
//                    lowest 22% of the bunchgrass, drawn as full tussocks) and wild oats (annuals in
//                    oat stands, with tall nodding panicles). Three ClumpFields (shrubfield.js) with
//                    their own shader; the tussock and oat plants' blade clumps have their own meshes.
// A card and its blade clump are the same plant (position, type, size, yaw, seed): each plant has one
// hand-over distance, where its blades thin out blade by blade as its card dithers in, in place (tufts
// at 26-38 m low down, 9-15 m from the air; tussocks and oats at 6-12 m at every height). A plant
// without a card thins out at its tier's band edge as before (density LOD). Nothing changes size in a
// fade: a scaled fade reads as plants growing out of the ground and sinking back into it.
// Placement is deterministic per 30 m habitat cell (candidate k of a cell is a pure function of the
// cell and k) and cached, so nothing re-rolls as you move; each frame only the cells in view are
// submitted to the GPU (see cull). Past 250 m the ground texture carries the sward.
// Seen from the air (docs/grass-notes.md) the sward shells (8-60 m up, grassShells.js) and the
// chaparral shrub impostors (shrubfield.js) hang off this class too.
// Every grass material takes its colour from the ground texture under it (terrain.js GROUND_GLSL)
// and moves with the shared gust field (wind.js), which the terrain also paints as a sheen.
// The body tier (2026-10-28): the tiers above are tuned for a chase camera 3-5 m up, and to a lizard or a vole (its
// eye a few cm up, its chase camera ~0.3 m) the ground tier's 8 plants per m^2 read as sparse stalks on a blurred photo, where the
// real sward is blades 2-5 cm apart. So under a small body (bodyScale.js, scale below BODY_MAX = 0.6: lizard,
// vole, ground squirrel, rabbits, fox) a ring of blades at real density follows the camera: radius
// 16 sqrt(scale) m clamped to 1.5-10 m (lizard 2.6, vole 3.3, rabbit 6.4, fox 10), thinning blade by blade
// over its outer quarter. The big bodies (2026-11-01, step 4 of the grassland sward: the deer, the lion, the coyote, the
// bear, the turkey, the spirit and a landed flier, whose frames had none of it) get the same ring thinned to a third of
// the density (an even subsample: the cells are in rank order) at BODY_BIG_R, so there is lots of grass close for every
// body within the full ring's cost. Its unit is a young tiller clump of 3-6 leaves (grassBlades.js buildSwardClump: real
// sizes, tapered, rolled and twisted, normals rounded across each blade), annual or needlegrass by the same
// share and drifts as the plants, placed on a jittered 6.7 cm grid (225 clumps, ~1000 blades per m^2 on open
// grassland) thinned by the habitat's density, herb cover, outcrops, roads, water and the bare patches as the
// plants are, sized by the season's height like the other tiers. It has its own hashed placement, cached per
// 2 m cell (a pure function of the world position: every client sees the same blades) and sorted by rank, so
// any prefix of a cell is an even subsample: a 10 m ring for the fox would stage ~115 k clumps, so the ring is
// staged at BODY_CAP / its area (a lizard's and a rabbit's whole, a fox's about half). Cells
// within half the radius are made at once, the rest of the ring queued and made under 1 ms a frame, so moving
// never stalls a frame (a cell is ~0.2-0.4 ms). Inside terrain.js's micro patch (a few cm of relief under the body)
// the roots are re-seated on its surface as drawn, nearest first, in what is left of ~1.5 ms a frame (bodySeat).
// Its shader (BODY_VERT) is the near tier's: the palette's root-to-tip ramp, the ground match, wind, sky
// occlusion and grassShade, with a share of grey dead leaves, paler drying tips and a deeper shade at the root.
// The tiers above draw on unchanged inside it: their culms and seed heads stand out of this sward. Measured
// 2026-10-28 (M-series, open grassland at 6960, 7032 on 680_4280): drawn after culling, lizard ~7.9 k clumps,
// vole ~10 k, rabbit ~21 k, fox ~20 k (of ~60 k staged); the tier's own draws, timed alone, 0.6 ms at the lizard,
// 0.7 at the vole, 1.2-1.3 at the rabbit and fox (best of 40; more under load).

const NEAR_FADE = [55, 85], NEAR_REBUILD = 25, NEAR_PLACE = NEAR_FADE[1] + NEAR_REBUILD + 2;
const MID_END = 250;
const NEAR_PER_M2 = 1 / 1.35, MID_PER_M2 = 1 / 4;
// Close tier: more clumps near the camera, where a 1.35 m^2 spacing reads as bare ground between
// wisps. They hand over (thin out) between 16 and 30 m, where the grazing view fills in anyway.
const CLOSE_FADE = [16, 30], CLOSE_PLACE = CLOSE_FADE[1] + NEAR_REBUILD + 2, CLOSE_PER_M2 = 1 / 0.18;
// Ground tier: more clumps again within ~16 m. The chase camera sits 3.5-5 m up even with the raven
// on the ground, so it looks down 15-50 degrees at this ring, and the close tier alone (tuned for a
// level eye at 2 m, where the grazing view stacks blades into a solid sward) covered only a few per
// cent of the screen there: a bare disc around the camera. Its own meshes, refilled every 8 m, so it
// is placed only to 34 m (two refills beyond the cells that must exist now, so a cell entering the
// radius is always queued and built in the background before it is needed); cheap to draw, since
// the ring is small and culled in 10 m blocks.
const GROUND_FADE = [10, 16], GROUND_REBUILD = 8, GROUND_PLACE = GROUND_FADE[1] + 2 * GROUND_REBUILD + 2, GROUND_PER_M2 = 8;
// Tuft cards hand over at 26-38 m, just past the close tier's band, whatever the blades do: the main
// tier alone (one clump per 1.35 m^2) is too thin to carry 30-55 m from a camera a few metres up.
const MID_IN = [26, 38], MID_IN_HIGH = [9, 15];   // seen from the air (6-10 m up and more) at 9-15 m
// Tussock and oat cards hand over at 6-12 m at every height, so the plants you see from the air are
// the plants around you when you land.
export const IMP_IN = [6, 12], IMP_W = 1.5, TUFT_W = 3;
// Body tier (see the header): on below BODY_MAX scale; BODY_CELL m cells of BODY_G x BODY_G candidates; at most
// BODY_CAP clumps staged; the ring's radius from the scale.
const BODY_MAX = 0.6, BODY_CELL = 2, BODY_G = 30, BODY_CAP = 60000, BODY_TIER = 3, BODY_LN = 5;
const BODY_BIG_R = 7, BODY_BIG_THIN = 1 / 3;   // the big bodies' ring: radius (m) and its share of the density
const bodyRadius = s => Math.min(Math.max(16 * Math.sqrt(s), 1.5), 10);

// ---- one placement per cell, read by every tier -----------------------------------------------
// A cell holds N = 900 m^2 x P_TOTAL candidate plants, candidate k with rank (k + 0.5) / N. Each tier
// reads a rank range: ground all, close the lowest R_CLOSE, main the lowest R_MAIN; the impostor
// fields read the plants given a card (`role`): tufts are annuals ranked below R_TUFT, tussocks
// bunchgrass below R_TUS, oats annuals in [R_TUFT, R_TUFT + OAT_K x stand). A role plant is always a
// main- or close-tier plant, so its blade clump exists at its hand-over distance.
const P_TOTAL = CLOSE_PER_M2 + GROUND_PER_M2;                 // 13.6 plants per m^2 at full density
const R_MAIN = NEAR_PER_M2 / P_TOTAL, R_CLOSE = CLOSE_PER_M2 / P_TOTAL;
const R_TUFT = MID_PER_M2 / 0.75 / P_TOTAL;                    // ~0.25 tufts / m^2 where 3/4 of the grass is annual
// Tussocks: 0.6 x the needlegrass share as cover of 0.27 m crowns (the old GrassClumps density, x1.15
// for the sward density it was placed with); oats: up to 0.37 x the annual share as cover of 0.32 m stands.
const R_TUS = 1.15 * 0.6 / (Math.PI * 0.27 ** 2) / P_TOTAL;
const OAT_K = 1.15 / (Math.PI * 0.32 ** 2) / P_TOTAL, R_OAT_END = R_TUFT + OAT_K * 0.37;
const ROLE = { none: 0, tuft: 1, tussock: 2, oat: 3 };
// ---- the tuft rule (2026-11-06): a tile's own perennial bunchgrasses as whole tufts, as many as their cover needs --------
// On a tile that borrows nothing, a grass whose record gives a tuft (library/species ground.tuft: height_m, width_m, written by
// pipeline/ground_cards.py from PLANTS' mature height for a Growth Form Bunch perennial) is no longer a sprinkle of 9-leaf
// wisps with a fifth of them grown into tussocks: every plant of it is a tuft of its own size (buildTuftClump at height_m x
// width_m), and their number follows from the cover. In a cell, species s of the ground layer (its share g_s of the row's
// ground weights, grasses and forbs together) covers herb x g_s, herb the row's herb cover (species_mix.json herb_cover, the
// middle of its community's LANDFIRE range: the montane sagebrush steppe's 40-85 %), else the cell's own (canopy.png B);
// so its tufts per m^2 are herb x g_s / (pi width_m^2 / 4), and the cell's sum n is drawn: candidate k (rank r) is a tuft
// where r < n / (P_TOTAL x TUFT_F x density) (density: the cell's, which the candidate must also pass, so n per m^2 comes
// out wherever grass grows at all), and not in a bare patch (its open share). The species of a tuft is drawn by g_s / area,
// so each species' cover is its share. The forbs are the herb cover's other part (forbs.js). Lamar's steppe: 0.625 x
// 22.2 = 13.9 tufts per m^2 (Sandberg bluegrass 5.9, Idaho fescue 3.2, squirreltail 2.9, bluebunch wheatgrass 1.4,
// slender wheatgrass 0.55), grass cover 0.40. A grass with no tuft (a rhizomatous one, the generic tufted grass, every
// regional tile) is drawn as before, its plants thinned to its share of the cell's grasses.
// A tile with tufts reads TUFT_F x the candidates per cell (the tufts' ranks run past the close tier's into the ground
// tier's: groundT draws those), the plants without a tuft thinned by 1 / TUFT_F, so their density is unchanged.
// Each tuft's blades hand over to its card at a distance in proportion to its width (TUFT_REF: the needlegrass tussock's
// leaf mass, for which IMP_IN was tuned; never under 0.7 of it: nearer, a camera a metre up saw its tufts thinning blade
// by blade), so a 0.14 m Sandberg tuft goes at 4-8 m, not at 6-12. The sward sheets (SHEET, a continuous sward of strips)
// stand only for a cell's grasses without a tuft (kept at that share): a steppe's tufts are its cards beyond the blades.
export const TUFT_F = 1.25, TUFT_REF_R = 0.17, TUFT_MIN = 0.7;
// ---- a tuft up close (2026-11-06, eye level): plant-to-plant variation from data, light through a porous volume ----------
// At 1-4 m the tufts read dark and spiky: the palettes' root (the record's live colour x ROOT_K, pipeline/ground_cards.py:
// the shaded base of a continuous sward) and grassShade's terms for a sward (light falling off toward the root by t, the
// ambient ground-weighted at the root) darkened their lower half twice over. A tuft is a dense mass of fine leaves: the
// light reaches its outside and falls off inward. So a tuft's leaf is its own colour along its length (the tip's, the
// sheath a little toward straw), and it is lit as a porous volume (tuftLight): sun and sky reach a leaf through the leaves
// between it and the tuft's envelope by Beer's law, exp(-k s), k from the drawn clump's own leaf area and envelope
// (grassBlades.js tuftEnvelope). Its dead leaves of past years (standing litter, grey straw) are its lowest age ranks, at
// the rim and the base (buildTuftClump), as many as the plant's dead share.
// Each plant differs from the next, by rules from data (none per species):
//   size   lognormal about the record's tuft (ground.tuft width_m): w = w_rec exp(sigma z - sigma^2), so the mean area,
//          hence the cover the tufts per m^2 were counted for, is the record's; sigma = ln(25 / 15) / 2 = 0.255, FEIS's
//          range for Idaho fescue's tuft (15-25 cm, Zouhar 2000) read as +-1 SD. Height as w^0.5 (a big old tuft spreads
//          more than it rises: a stated choice).
//   curing a plant's phenology runs up to PHENO_DAYS ahead of or behind its species' (uniform, SD 7 days: a stated spread,
//          a population's flowering lasting two to three weeks); its cured share is the species' curve at the date
//          shifted by that (speciesPal at month +- PHENO_DAYS), so the spread is wide where the species is drying fast
//          (Sandberg bluegrass dries over 1.5 months, so +-12 days spans 0.27 of its curing) and nil where it is all green
//          or all straw.
//   dead   the plant's share of dead leaves: the tile's tuft dead share (ownSeasonCurve thatchTuft) x (w / w_rec)^1.5 x
//          (0.6 .. 1.4): older tufts are bigger and hold more dead leaves (FEIS: old Idaho fescue plants die out in the
//          centre); the exponent and the +-40 % own spread are stated choices.
//   colour grassAlbedo's per-plant hue and brightness (+-13 %) as before.
export const TUFT_SIGMA = 0.255, PHENO_DAYS = 12, DEAD_SIZE_EXP = 1.5;
// z from a uniform (Tukey's lambda approximation of the normal quantile, within 0.01 over 0.001-0.999)
const normalZ = u => { u = Math.min(Math.max(u, 1e-4), 1 - 1e-4); return 4.91 * (u ** 0.14 - (1 - u) ** 0.14); };
// A card's quad is its clump's full reach (bake box R, H); the instance carries the dense leaf mass,
// CARD_RK and CARD_HK of that, which shadows.js casts its contact-shadow ellipse from.
export const CARD_RK = 0.5, CARD_HK = 0.65;
// Placement layers of the blade tiers, each cached per cell. `r`: rank range. `now`: a cell nearer
// than this is visible already and is generated at once; farther ones (the new ring at the edge of the
// placement radius) are queued and built a few per frame, so flying into new ground does not stall a
// frame. `place`: placement radius. `sub`: block size (m) a cell's instances are split into for
// culling (a 30 m cell block submitted ~2.4x the instances actually in view).
const LAYERS = [
  { r: [0, R_MAIN], tier: 0, now: NEAR_FADE[1] + 3, place: NEAR_PLACE, sub: 10, pool: 'near' },          // main
  { r: [R_MAIN, R_CLOSE], tier: 1, now: CLOSE_FADE[1] + 3, place: CLOSE_PLACE, sub: 10, pool: 'near' },  // close
  { r: [R_CLOSE, 1], tier: 2, now: GROUND_FADE[1] + 3, place: GROUND_PLACE, sub: 10, pool: 'ground' },    // ground
];
// Refill pools: each restages its own meshes (by type) from its layers when the camera has moved
// `rebuild` metres from where it last filled, out to `place`.
const POOLS = {
  near: { layers: [0, 1], sets: ['annual', 'bunch', 'tussock', 'oat'], rebuild: NEAR_REBUILD, place: NEAR_PLACE },
  ground: { layers: [2], sets: ['groundA', 'groundB', 'groundT'], rebuild: GROUND_REBUILD, place: GROUND_PLACE },   // groundT: tufts ranked in the ground tier (TUFT)
};
// Habitat class -> relative density and the annual share (the rest is needlegrass).
const HABITAT = { 5: { dens: 1.0, annual: 0.75 }, 1: { dens: 0.5, annual: 0.55 }, 6: { dens: 0.12, annual: 0.5 } };
const WET_MEADOW_ANNUAL = 0.4;
// A tile that borrows nothing (ownGround): the grass density of a class HABITAT gives none, where the cell's own mix
// lists grasses: a steppe's shrubland (the montane sagebrush steppe's herb layer is 40-85 % cover between the shrubs,
// LANDFIRE BpS 11260), the forests' and the barren ground's sparse grass.
// A shrubland's (2026-11-06, iteration 8): its herb cover from its community's LANDFIRE description where it gives one
// (species_mix.json mixes[].herb_cover, the range's middle: the montane sagebrush steppe's 40-85 %), else OWN_HERB; the
// herbs grow on the ground the shrubs leave open (canopy.png's shrub cover), so between the shrubs the sward is that cover
// over the open share, at a grassland's density (Lamar: 0.625 / 0.65 = 0.96 of a grassland's, was 0.8 x 0.6 with more and
// larger bare patches). Forests and barren ground keep OWN_DENS.
const OWN_DENS = { 4: 0.8, 2: 0.2, 3: 0.3, 8: 0.2 }, OWN_HERB = 0.6;   // annual share on a rewilded lakebed or stock-pond floor (annualAt)
// per instance: x, y, z, yaw | scale xz, scale y, seed, type + 2 * tier + 8 * role
// (type 0 annual, 1 bunch; tier 0 main, 1 close, 2 ground; role ROLE)
const STRIDE = 8;

// Impostor atlas: every card kind baked from its blade clump, 8 azimuths x 5 elevations x 2 variants.
// Kinds (atlas row blocks): 0 needlegrass tussock, 1 annual (tufts), 2 wild oat.
export const IMP = { T: 128, AZ: 8, EL: 5, VAR: 2, KINDS: 3, EL_STEP: 16 * Math.PI / 180, MARGIN: 124 / 128 };
IMP.TX = IMP.AZ * IMP.VAR; IMP.TY = IMP.EL * IMP.KINDS + 1;   // + the sward sheets' strip in the last row (SHEET)
// Sward sheets (2026-11-01, step 3 of the grassland sward): for a level eye (the deer, the lion, the fox, the chase camera a
// couple of metres up) the 5-80 m band is seen at grazing angles, where the shells separate into layers and the thinned blade
// tiers show the ground between them. So, for that view only, strips of baked sward silhouette stand across the view on a
// jittered 2 m grid: each W x H m (x0.7-1.3), bowed so its ends swing away from the camera, on the ground's local plane, its
// window of a 6 m strip of annual and needlegrass clumps baked from the side into the last row of the card atlas (bakeSetup,
// bake); at grazing angles they stack into a continuous fuzzy sward with a soft horizon. Coloured and lit as the cards are
// (the ground under each, the season's palette root to tip, sky occlusion, light through the blades), the top shearing with
// the gust. One instanced draw. They dither in from 4-8 m, out at 70-90 m, fade out toward down-looking views (the sine of
// the depression angle over EL, where the shells come in) and from 8-14 m up. Placed per 2 m cell of the world grid, a pure
// function of the cell (nothing re-rolls), in 10 m blocks cached and culled like the tiers'; thinned by the sward density
// (habitat, herb cover, the bare patches, outcrops, roads, water) as the plants are.
export const SHEET = { W: 3.0, H: 0.75, SPACING: 2, BLOCK: 10, PLACE: 92, REBUILD: 10, CAP: 14000, BAND: [4, 8, 70, 90], EL: [0.12, 0.3], TEXW: 6, ROW: IMP.EL * IMP.KINDS, TIER: 4, PLOT: [84, 26] };

// Season palettes (sRGB). Annuals: wild oat and bromes; bunch: purple needlegrass. The season's
// `grass` tint stays the overall tone: these are scaled by tint / SEASON_LOOK[season].grass.
const PALETTE = {
  winter: { dry: 0, height: 0.5, heads: 0, thatch: 0.35, leaf: 1.0,
    annual: { root: [0.22, 0.29, 0.15], tip: [0.47, 0.66, 0.30], head: [0.62, 0.66, 0.36], awn: [0.62, 0.66, 0.40] },
    bunch: { root: [0.29, 0.33, 0.24], tip: [0.43, 0.57, 0.32], head: [0.50, 0.52, 0.40], awn: [0.55, 0.52, 0.45] } },
  spring: { dry: 0.15, height: 1.0, heads: 1, thatch: 0.08, leaf: 1.0,
    annual: { root: [0.21, 0.31, 0.12], tip: [0.50, 0.70, 0.26], head: [0.74, 0.77, 0.38], awn: [0.70, 0.74, 0.40] },
    bunch: { root: [0.27, 0.35, 0.21], tip: [0.45, 0.61, 0.28], head: [0.52, 0.44, 0.44], awn: [0.55, 0.42, 0.50] } },   // needlegrass awns: dusky purple
  summer: { dry: 1, height: 0.9, heads: 1, thatch: 0.0, leaf: 0.8,
    annual: { root: [0.46, 0.40, 0.27], tip: [0.86, 0.75, 0.48], head: [0.93, 0.86, 0.64], awn: [0.88, 0.80, 0.60] },
    bunch: { root: [0.37, 0.41, 0.32], tip: [0.73, 0.66, 0.47], head: [0.80, 0.75, 0.62], awn: [0.84, 0.79, 0.66] } },
  fall: { dry: 0.85, height: 0.8, heads: 1, thatch: 0.0, leaf: 0.7,
    annual: { root: [0.41, 0.37, 0.28], tip: [0.78, 0.69, 0.50], head: [0.83, 0.78, 0.63], awn: [0.79, 0.75, 0.63] },
    bunch: { root: [0.35, 0.39, 0.31], tip: [0.67, 0.62, 0.47], head: [0.74, 0.71, 0.62], awn: [0.76, 0.73, 0.64] } },
};
const THATCH = [0.58, 0.54, 0.45];   // last year's grey dead leaves, in among the new growth

// ---- the grass species (2026-10-29) ------------------------------------------------------------------
// The library's records of form "grass" (library/species, docs/species-library.md "Grasses, herbs and shrubs of
// the foothill understory"): each is drawn as its `ground.type`'s blade clump (annual or bunch, the two geometries
// above), at `ground.height` x `ground.width` of it, in its own season palette (root, tip, head, awn), with its
// seed heads in its `heads.months`. Every plant (blades, body tier, cards) carries its species index: the instance
// code's 64s (blades: type + 2 tier + 8 role + 64 species; cards: kind + 8 species in iVar.z's integer part), and the
// shaders read the species' palette from uniform arrays (spRoot ... spHeads, GS_MAX slots). A plant's species is
// drawn from its cell's ground mix (tile.speciesMix row.ground, pipeline species_mix.py ground_bytes: the grasses'
// share of it, by type; GS_DEFAULT by habitat class where a cell has no row): the type (annual or bunch) is still
// the needlegrass share and its drifts, so the sward's pattern is unchanged, and the wild oat stands (ROLE.oat)
// are the wild oat. The old two-palette sward is exactly the first annual and the first bunch species (the wild oat
// and the needlegrass carry the former palettes).
export const GS_MAX = 16;   // 16 (2026-11-06, round 5; was 12): room for a tile's small riparian and alpine communities' own graminoids beside the steppe's
const CLASS_NAME = { 1: 'oak_woodland', 2: 'conifer_forest', 3: 'mixed_forest', 4: 'chaparral', 5: 'grassland', 6: 'riparian' };
// The generic grass (2026-11-06): a tile outside the regional tables (species_mix.json class_fallback false) whose mix
// lists no grass of its own never borrows California's grasses (their class weights) any more, as its trees, shrubs
// and forbs already don't. It draws this instead: a fine-leaved perennial tussock grass, the structure the grasses of
// the open ground share wherever no annual grassland is recorded (the hair-grasses, fescues, mat-grass and sweet
// vernal grass of an Atlantic heath and its grasslands; the bunchgrasses of tundra, steppe and savanna), green while
// it grows and straw-tipped as it cures, its colour by date from the tile's own measured season like every grass.
// Not a species: registered in SPECIES (here, not in the library, so nothing else draws it) so the field guide can
// name it, with no habitat classes (never drawn from the class weights).
const GENERIC_GRASS = {
  id: 'tufted_grass', scientific: 'Poaceae', common: 'grass (species not yet recorded)', form: 'grass', lifespan: 'perennial', generic: true,
  description: "A fine-leaved perennial bunchgrass standing in for this place's own grasses, which have no record in the library yet: a tuft of narrow leaves 20-50 cm tall, green while it grows, its tips and flowering stems curing to straw.",
  ground: { type: 'bunch', height: 0.75, width: 0.8, cure: 0.4, heads: { months: [6, 8] },
    palette: {   // sRGB 0-255; the measured season (seasonState) scales the whole by date
      winter: { root: [92, 88, 66], tip: [176, 160, 120], head: [170, 156, 124], awn: [176, 164, 132] },
      spring: { root: [62, 88, 48], tip: [118, 156, 74], head: [126, 132, 92], awn: [132, 136, 100] },
      summer: { root: [60, 86, 50], tip: [128, 152, 84], head: [168, 160, 118], awn: [178, 168, 128] },
      fall: { root: [80, 86, 58], tip: [170, 152, 102], head: [184, 170, 132], awn: [190, 176, 140] } } },
  habitat: { classes: {} },
};
if (!SPECIES[GENERIC_GRASS.id]) SPECIES[GENERIC_GRASS.id] = GENERIC_GRASS;
const grassEntry = (id, k) => {
  const s = SPECIES[id], g = s.ground || {};
  return { id, k, type: g.type === 'bunch' ? 1 : 0, height: g.height ?? 1, width: g.width ?? 1, palette: g.palette || null,
    heads: g.heads?.months || null, cure: g.cure ?? 1, annual: s.lifespan === 'annual', classes: s.habitat?.classes || {}, common: s.common, generic: !!s.generic,
    tuft: g.tuft?.width_m > 0 && g.tuft?.height_m > 0 ? { w: g.tuft.width_m, h: g.tuft.height_m } : null, months: g.months?.live && g.months?.cured ? g.months : null,
    leafW: g.leaf_width_m > 0 ? g.leaf_width_m : 0 };
};
const LIB_GRASSES = SPECIES_IDS.filter(id => SPECIES[id].form === 'grass');
// The library-wide set (the only one before 2026-11-06, iteration 7): the first GS_MAX - 1 grasses and the generic one.
export const GRASS_SPECIES = [...LIB_GRASSES.slice(0, GS_MAX - 1), GENERIC_GRASS.id].map(grassEntry);
// A tile's own set (2026-11-06, iteration 7), chosen when it loads, as forbs.js forbSet chooses the herbs: the library
// has more grasses than the GS_MAX slots (the tiles outside the regional tables bring their own, pipeline/ground_cards.py).
//   a tile that borrows nothing (ownGround): the grasses of its own mix, by their share of its cells;
//   a regional tile whose mix names its natural regions (species_mix.json natural_regions): the library's grasses that
//     grow there (a record without `regions` is the regional tables' own, as communities.regions_of reads it);
//   an older mix without the field: the library-wide set, exactly as before.
// In library order, the generic tufted grass last; the shaders' arrays are indexed by the set's k.
export function ownGround(json) {
  return json?.class_fallback === false || (Array.isArray(json?.natural_regions) && json.natural_regions.length === 0);
}
export function grassSet(tile) {
  const json = tile?.speciesMix?.json, regions = Array.isArray(json?.natural_regions) ? json.natural_regions : null;
  const order = id => SPECIES_IDS.indexOf(id);
  let ids;
  if (ownGround(json)) {
    const score = new Map();
    for (const m of json?.mixes || []) for (const [id, b] of m.ground_bytes || []) {
      const s = SPECIES[id]; if (s?.form === 'grass') score.set(s.id || id, (score.get(s.id || id) || 0) + b * (m.cells || 1));
    }
    ids = [...score.keys()].sort((a, b) => score.get(b) - score.get(a)).slice(0, GS_MAX - 1).sort((a, b) => order(a) - order(b));
  } else if (regions) {
    ids = LIB_GRASSES.filter(id => { const r = SPECIES[id].regions; return !r?.length || r.some(x => regions.includes(x)); }).slice(0, GS_MAX - 1);
  } else ids = LIB_GRASSES.slice(0, GS_MAX - 1);
  const gs = [...ids, GENERIC_GRASS.id].map(grassEntry);
  const generic = gs.length - 1, fallback = [gs.find(s => s.type === 0)?.k ?? 0, gs.find(s => s.type === 1)?.k ?? 0];
  const oat = gs.find(s => s.id === 'avena_fatua' || (SPECIES[s.id].aliases || []).includes('wild_oats'))?.k ?? fallback[0];
  return Object.assign(gs, { generic, fallback, oat });
}
const spDraw = seed => (seed * 7919.17) % 1;   // a second uniform from a plant's seed, for its species

// ---- a grass's shape through the year on a tile outside the regional tables (2026-11-06, iteration 6) -------------
// PALETTE's shape rows (height, heads, thatch, leaf by season) are California's annual grassland: green and half grown
// in the winter rains, tall and flowering in spring, cured in summer. A tile that borrows nothing (class_fallback false)
// takes them from its own measured season instead, where the client has it: the open grass's median NDVI of each
// calendar month (the manifest's client.season_rgb months[].classes, open_grass else grassland; Sentinel-2, all years).
//   live share g: the month's NDVI on the tile's own range, 1 at its greenest month, 0 at its driest; a tile whose
//     NDVI swings less than 0.15 a year has a muted season (g never falls below 1 - swing / 0.15);
//   standing grass, as shares of the sward at its green peak, run a year at a time to a steady cycle: live L = g; what
//     dies back (L falling) is this year's straw F; a third of that straw weathers each month into last year's grey
//     dead leaves O; and a fifth of all standing dead goes each month (grazing, trampling, decay and fire). The sward's
//     height follows the standing total S = L + F + O (at most 1): it grows half the way to it a month while the grass
//     grows, and drops with it at once; heightScale = hMin + (1 - hMin) height, hMin 0.5 for a perennial tussock (its
//     base stands all year) and 0.3 for an annual (it starts again from seed), weighted by the grasses' share of the
//     sward (their records' `lifespan`);
//   thatch (the grey dead leaves among the live) = cure x O / S, and leaf length = 1 - 0.35 cure (F + O) / S (the dry
//     leaves curl and break), with `cure` the records' (how fully the grass dries to straw; weighted the same way);
//   heads: the season's `heads` stays up; each grass shows its own in its record's `heads.months`, read as calendar
//     months at the tile (wrapping the year), from the first until four months after the last. The generic tufted grass
//     has no months of its own: its heads come the two months before the tile's greenest month and in it.
// The regional tiles (California, Teton, the Hoh) keep PALETTE's rows exactly. Returns null without a measured year.
const OWN = { SWING: 0.15, GROW: 0.5, WEATHER: 1 / 3, LOSS: 0.2, H_PERENNIAL: 0.5, H_ANNUAL: 0.3, LEAF: 0.35, LOSS_TUFT: 1 / 12 };
// A bunchgrass's tuft holds its dead leaves (2026-11-06, eye level): the sward's 0.2 a month (grazing, trampling, decay and
// fire take a fifth of the standing dead each month) is for loose leaves in a sward; a tuft's last-year leaves stand in it,
// matted at its base and rim, until they weather off, so its standing dead goes at LOSS_TUFT, a year's mean residence (FEIS,
// Zouhar 2000, Festuca idahoensis: the bunch accumulates fine dead material, which is why a fire burns down into its crown;
// a stated value, no measured residence time was found). The curve's `thatchTuft` is the dead share of a tuft's standing
// leaves by month, as `thatch` is the sward's.
function ownSeasonCurve(tile, w, gs) {
  const months = tile.manifest?.layers?.['client.season_rgb']?.months;
  if (!Array.isArray(months) || months.length !== 12) return null;
  const nd = months.map(m => (m.classes?.open_grass || m.classes?.grassland)?.ndvi);
  if (nd.some(v => !Number.isFinite(v))) return null;
  const lo = Math.min(...nd), hi = Math.max(...nd), swing = Math.min((hi - lo) / OWN.SWING, 1);
  const g = nd.map(v => hi > lo ? 1 - swing * (hi - v) / (hi - lo) : 1);
  let wt = 0, cure = 0, ann = 0;
  for (const G of gs) { const x = w[G.k]; if (!(x > 0)) continue; wt += x; cure += x * G.cure; ann += x * (G.annual ? 1 : 0); }
  cure = wt ? cure / wt : 1; ann = wt ? ann / wt : 0;
  const hMin = OWN.H_PERENNIAL + (OWN.H_ANNUAL - OWN.H_PERENNIAL) * ann;
  const height = new Array(12), thatch = new Array(12), leaf = new Array(12);
  const thatchTuft = new Array(12);
  let F = 0, O = 0, Ot = 0, h = 0.5, prev = g[11];
  for (let yr = 0; yr < 6; yr++) for (let m = 0; m < 12; m++) {   // six years from bare: the cycle has settled
    const L = g[m], died = Math.max(prev - L, 0); prev = L;
    O = (O + OWN.WEATHER * F) * (1 - OWN.LOSS); Ot = (Ot + OWN.WEATHER * F) * (1 - OWN.LOSS_TUFT); F = F * (1 - OWN.WEATHER) * (1 - OWN.LOSS) + died;
    const S = L + F + O, top = Math.min(S, 1);
    h = top > h ? h + OWN.GROW * (top - h) : top;
    const St = L + F + Ot; thatchTuft[m] = St > 0 ? cure * Ot / St : 0;
    height[m] = hMin + (1 - hMin) * h; thatch[m] = S > 0 ? cure * O / S : 0; leaf[m] = S > 0 ? 1 - OWN.LEAF * cure * (F + O) / S : 1;
  }
  const peak = g.indexOf(1) + 1;
  return { ndvi: nd, g, height, thatch, thatchTuft, leaf, cure, hMin, heads: [((peak + 9) % 12) + 1, peak] };
}
// A month-by-month value (12, January first, each the middle of its month) at a fractional month (1 = 1 January), round the year.
function atMonth(v, month) {
  const t = month - 1.5, i = Math.floor(t), f = t - i, a = ((i % 12) + 12) % 12;
  return v[a] * (1 - f) + v[(a + 1) % 12] * f;
}

// The per-species curing spread and the tuft's volume (TUFT_SIGMA's block), declared in the vertex shaders and the cards' fragment
// shader alike. spCure: the species' cured share for the date (x), at the date less and plus PHENO_DAYS (y, z), its record's
// tuft width in m (w; 0 without one); spD*: its cured palette less its live one, as the shaders' colours (0 for a species with
// no live and cured palettes, so it never varies); tuftVol: the envelope's radius and height (unit tuft), k per unit length,
// and the tile's tuft dead share for the date (0 off: no tufts).
const SP_CURE_GLSL = /* glsl */`
  uniform vec4 spCure[${GS_MAX}]; uniform vec3 spDRoot[${GS_MAX}]; uniform vec3 spDTip[${GS_MAX}]; uniform vec3 spDHead[${GS_MAX}]; uniform vec3 spDAwn[${GS_MAX}];
  uniform vec4 tuftVol;
  uniform float spLeaf[${GS_MAX}];   // round 5: each species' leaf width (m, ground.leaf_width_m; 0 none) for a tuft's near leaves
  uniform float tuftPx;              // pixels per metre at 1 m from the camera (the drawing buffer's height x P11 / 2)
  float plantCure(int sp, float seed) { vec4 c = spCure[sp]; float u = fract(sin(seed * 61.7 + 0.29) * 43758.5453123) * 2.0 - 1.0; return u < 0.0 ? mix(c.x, c.y, -u) : mix(c.x, c.z, u); }
  float tuftDead(int sp, float sxz, float seed) {
    // the size ratio against the record's tuft; 1 for a grass with none (the generic tufted grass, a riparian row's stand-in:
    // its w is 0, and sxz / 0.001 clamped to 3 gave it a dead share of 0.9, rust-brown tufts on Lamar's river bank)
    float ratio = spCure[sp].w > 0.0 ? clamp(sxz / spCure[sp].w, 0.3, 3.0) : 1.0;
    return clamp(tuftVol.w * pow(ratio, ${DEAD_SIZE_EXP.toFixed(2)}) * (0.6 + 0.8 * fract(sin(seed * 13.9 + 0.61) * 43758.5453123)), 0.0, 0.9);
  }
`;
// ---- GLSL shared by both LODs ---------------------------------------------------------------
const COMMON_VERT = /* glsl */`
  ${WIND_GLSL}
  ${GROUND_GLSL}
  uniform vec4 digCuts[8]; uniform int digCutN;   // the Dig game's holes and pits (terrain.js groundUniforms, dig.js): no clump stands in one
  bool inDig(vec3 p) { for (int i = 0; i < 8; i++) { if (i >= digCutN) break; vec2 dc = p.xz - digCuts[i].xy; float r = digCuts[i].z + 0.04; if (dot(dc, dc) < r * r) return true; } return false; }
  uniform vec2 nearFade; uniform vec2 closeFade; uniform vec2 groundFade; uniform vec2 midIn; uniform vec2 impIn; uniform float impW;
  uniform float groundK; uniform float matchOn; uniform float tiltOn; uniform float widenOn;
  uniform vec2 tuftHand;   // the tuft rule (TUFT): a tuft's hand-over scales with its leaf mass's radius (x: per unit sxz, y: per metre); 0 off
  uniform float heightScale; uniform float heads; uniform float thatch; uniform float leafScale; uniform float dry;
  uniform vec3 aRoot; uniform vec3 aTip; uniform vec3 aHead; uniform vec3 aAwn;
  uniform vec3 bRoot; uniform vec3 bTip; uniform vec3 bHead; uniform vec3 bAwn; uniform vec3 thatchCol;
  uniform vec3 spRoot[${GS_MAX}]; uniform vec3 spTip[${GS_MAX}]; uniform vec3 spHead[${GS_MAX}]; uniform vec3 spAwn[${GS_MAX}]; uniform float spHeads[${GS_MAX}];   // per species (the tile's set, grassSet)
  ${SP_CURE_GLSL}
  attribute vec4 iPos; attribute vec4 iVar;   // blades: x y z yaw | scale xz, scale y, seed, code (+ 64 species); cards: see IMP_VERT
  float h11(float n) { return fract(sin(n) * 43758.5453123); }
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  // Instance outside the view frustum (bounding sphere of radius r around a point r above the
  // root)? Lets the vertex shader skip the shading work for the ~2/3 of instances off screen.
  bool offscreen(vec3 root, float r) {
    vec4 c = projectionMatrix * (viewMatrix * vec4(root + vec3(0.0, r, 0.0), 1.0));
    float m = r * 2.0 * max(projectionMatrix[0][0], projectionMatrix[1][1]);
    return c.w < -r || abs(c.x) > c.w + m || abs(c.y) > c.w + m;
  }
  vec2 yawRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x + s * v.y, -s * v.x + c * v.y); }
  // Albedo (linear): root-to-tip gradient per type, culms grading to the head colour, last year's
  // thatch in the green seasons, per-blade and per-clump hue/brightness, and field-scale patches.
  // dead: a tuft's share of dead leaves (tuftDead; its blades below that age rank are dead), or < 0 for any other plant.
  // Each plant takes its own place on its species' curing curve (plantCure: dc, along the live-to-cured palette's delta).
  vec3 grassAlbedo(int sp, float t, float part, float br, float seed, vec2 wxz, float dead) {
    float dc = plantCure(sp, seed) - spCure[sp].x;
    vec3 root = spRoot[sp] + dc * spDRoot[sp], tip = spTip[sp] + dc * spDTip[sp], head = spHead[sp] + dc * spDHead[sp], awn = spAwn[sp] + dc * spDAwn[sp];
    vec3 c;
    if (dead >= 0.0) {   // a tuft (TUFT_SIGMA's block): no shaded root in its colour, tuftLight shades it; the sheath a little toward straw
      vec3 straw = tip + (1.0 - spCure[sp].x - dc) * spDTip[sp];
      root = mix(tip, straw, 0.3);
      if (part < 0.5) {
        if (br < dead) c = thatchCol * mix(0.8, 1.0, t) * (0.88 + 0.24 * h11(br * 37.1 + seed * 5.3));   // last years' leaves, grey straw
        else c = mix(tip, straw, 0.25 * (1.0 - smoothstep(0.0, 0.35, t))) * (0.9 + 0.2 * h11(br * 91.7 + seed * 13.1));
      } else if (part < 1.5) c = mix(root, mix(tip, head, 0.6), smoothstep(0.1, 1.0, t));
      else c = part < 2.5 ? head : awn;
    } else if (part < 0.5) {
      c = mix(root, tip, smoothstep(0.0, 0.9, t));
      if (h11(br * 17.3 + seed * 3.7) < thatch) c = thatchCol * mix(0.75, 1.05, t);
      else c *= 0.88 + 0.24 * h11(br * 91.7 + seed * 13.1);
    } else if (part < 1.5) c = mix(root, mix(tip, head, 0.6), smoothstep(0.1, 1.0, t));
    else c = part < 2.5 ? head : awn;
    float v1 = h11(seed * 7.7 + 0.1), v2 = h11(seed * 3.3 + 1.0);
    c *= mix(vec3(0.94, 1.02, 1.05), vec3(1.06, 0.99, 0.88), v1) * (0.86 + 0.26 * v2);
    c *= mix(vec3(0.95, 1.03, 1.0), vec3(1.06, 0.98, 0.9), vnoise(wxz * 0.05)) * (0.92 + 0.16 * vnoise(wxz * 0.13 + 7.0));
    return c;
  }
  // Tie a grass albedo to the ground under the root. Up close (m = 0) the blade keeps its palette,
  // which stands out paler than the ground as real wisps do, and takes only the ground's local
  // patchiness (the texel over a ~600 m regional mean). Toward the hand-over (m = 1) it keeps its
  // own variation (its ratio to its type's mean leaf colour) but takes the mean from the ground,
  // so the far sward is the colour of the texture it hands over to. The photo is of the annual sward:
  // needlegrass is held a little darker and greyer than it (most in the dry season, when it stays
  // grey-green while the annuals cure gold; the old tussock impostors' factor), so the tussocks still
  // show from the air. Grassland (and grass under oaks) only.
  vec3 groundMatch(vec3 c, float type, vec3 root, float m) {
    if (matchOn < 0.5) return c;
    vec3 gw; vec3 g = groundAlbedo(root, 1.0, gw);
    float on = smoothstep(0.05, 0.4, gw.r + 0.5 * gw.g);
    if (on < 0.01) return c;
    vec2 guv = groundUv(root);
    vec3 gr = groundRefl(groundRecolour(textureLod(map, guv, 8.0).rgb, gw, guv, groundPave(guv, 8.0)));   // as groundAlbedo's g
    vec3 local = c * clamp(g / max(gr, vec3(1e-3)), vec3(0.75), vec3(1.3));
    vec3 mean = type > 0.5 ? mix(bRoot, bTip, 0.6) : mix(aRoot, aTip, 0.6);
    float ml = dot(mean, G_LUMA), gl = dot(g, G_LUMA);
    g *= clamp(gl, 0.6 * ml, 1.5 * ml) / max(gl, 1e-4);   // the photo's dark smudges do not make black grass
    vec3 far = c / max(mean, vec3(1e-3)) * g * groundK;
    if (type > 0.5) far *= mix(vec3(0.9, 0.93, 0.95), vec3(0.77, 0.82, 0.82), dry);
    return mix(c, mix(local, far, m), on);
  }
  // Sky light reaching a plant at its root: the canopy cover's soft woodland shade and the contact
  // AO blob under each near tree, exactly the terms the terrain's ambient takes, so grass under an
  // oak is as much darker than open grass as the ground under it is (sun shadow: cloudShadow).
  float skyOcc(vec3 root) { return groundSkyOcclusion(groundUv(root)) * groundContactAO(root); }
  // Lean away from the camera by part of the view's depression angle, so blades seen from above
  // show their faces rather than their edges (Horizon's camera tilt); nothing at eye level.
  vec2 tiltCS(vec3 root) {
    vec3 r = root - cameraPosition; float hd = length(r.xz);
    float a = clamp(atan(-r.y, hd) * 0.5, 0.0, 0.45) * tiltOn;
    return vec2(cos(a), sin(a));
  }
  vec3 tilt(vec3 v, vec3 root, vec2 cs) {
    vec2 away = normalize(root.xz - cameraPosition.xz + vec2(1e-4, 0.0));
    float along = dot(v.xz, away), na = along * cs.x + v.y * cs.y;
    v.xz += away * (na - along); v.y = v.y * cs.x - along * cs.y;
    return v;
  }
`;
// Shading runs per vertex (blades are 4-5 vertex rows tall, so Gouraud loses nothing visible and
// the thin, overlapping blades no longer pay for haze and cloud shadow per fragment).
const SHADE_VERT = /* glsl */`
  ${ATMOSPHERE_GLSL}
  // Light on a blade in a sward: diffuse on the camera-facing side, bent toward the ground normal
  // (blades share the ground's light), fewer sun flecks low in the sward, ambient occlusion toward
  // the root, and light through the blade when the sun is behind it, strongest looking into the sun.
  vec3 grassShade(vec3 albedo, vec3 N, vec3 posW, float t, float ao, float glow) {
    albedo = mix(albedo, vec3(0.7, 0.73, 0.78), wxGround.z * mix(1.0, 0.55, t));   // lying snow (weather.js), the tips standing out of it
    vec3 V = normalize(cameraPosition - posW);
    N = normalize(N); if (dot(N, V) < 0.0) N = -N;
    vec3 Nl = normalize(N + vec3(0.0, 1.0, 0.0));
    float sh = cloudShadow(posW), sunUp = smoothstep(-0.03, 0.08, sunDir.y);
    float diff = max(dot(Nl, sunDir), 0.0) * mix(0.45, 1.0, t);
    float back = (max(-dot(N, sunDir), 0.0) * 0.3 + pow(max(dot(-V, sunDir), 0.0), 5.0) * 0.55 * t) * glow * sunUp;
    vec3 trans = albedo * normalize(albedo + 1e-4) * 1.7;   // light through a blade comes out more saturated
    vec3 amb = mix(ambientGround, ambientSky, 0.3 + 0.6 * t) * ao;
    vec3 c = (albedo * (sunLight * diff * sh + amb) + trans * sunLight * back * sh) * 0.3183099;
    return atmosphereApply(c, posW, cameraPosition);
  }
  // A tuft as a porous volume (TUFT_SIGMA's block): at p (unit tuft, world-aligned axes) of a tuft sx across and sy tall per
  // unit, the share of the sun that reaches it through the leaves on its way out of the envelope (a cylinder tuftVol.x
  // round, tuftVol.y tall), exp(-k s) with s the path in the unit tuft (the sun's direction taken into it), and of the sky:
  // half through the side (the depth from the rim), half through the top. x sun, y sky.
  float tuftPath(vec3 p, vec3 d) {
    float R = tuftVol.x, a = dot(d.xz, d.xz), b = dot(p.xz, d.xz), c = dot(p.xz, p.xz) - R * R;
    float lh = c >= 0.0 ? 0.0 : a > 1e-6 ? (-b + sqrt(max(b * b - a * c, 0.0))) / a : 1e3;
    float lt = d.y > 1e-3 ? max(tuftVol.y - p.y, 0.0) / d.y : 1e3;
    return min(lh, lt);
  }
  vec2 tuftLight(vec3 p, float sx, float sy) {
    vec3 su = normalize(vec3(sunDir.x / sx, sunDir.y / sy, sunDir.z / sx));
    float k = tuftVol.z, ds = max(tuftVol.x - length(p.xz), 0.0), dt = max(tuftVol.y - p.y, 0.0);
    return vec2(exp(-k * tuftPath(p, su)), 0.5 * (exp(-k * ds) + exp(-k * dt)));
  }
  // grassShade for a tuft's blade: the volume's light (T: tuftLight) in place of the sward's root-to-tip falloff; h the height
  // in the tuft (0..1), for the ambient's ground-to-sky weight; ao the ground's own sky occlusion at its root.
  vec3 tuftShade(vec3 albedo, vec3 N, vec3 posW, vec2 T, float h, float ao, float glow) {
    albedo = mix(albedo, vec3(0.7, 0.73, 0.78), wxGround.z * mix(1.0, 0.55, h));
    vec3 V = normalize(cameraPosition - posW);
    N = normalize(N); if (dot(N, V) < 0.0) N = -N;
    vec3 Nl = normalize(N + vec3(0.0, 1.0, 0.0));
    float sh = cloudShadow(posW) * T.x, sunUp = smoothstep(-0.03, 0.08, sunDir.y);
    float diff = max(dot(Nl, sunDir), 0.0);
    float back = (max(-dot(N, sunDir), 0.0) * 0.3 + pow(max(dot(-V, sunDir), 0.0), 5.0) * 0.55) * glow * sunUp;
    vec3 trans = albedo * normalize(albedo + 1e-4) * 1.7;
    vec3 amb = mix(ambientGround, ambientSky, 0.4 + 0.5 * h) * ao * T.y;
    // the leaves' cuticle (a dielectric, n about 1.5: 0.04 at normal incidence) reflects the sky and, as a broad lobe for a
    // waxy leaf, the sun, unsaturated: the grey sheen of a tuft of fine leaves, most where they are seen edge-on (rising to
    // 0.34 there, not Schlick's 1: a leaf is rough, and a full mirror at grazing drew white streaks)
    float F = 0.04 + 0.3 * pow(1.0 - abs(dot(N, V)), 4.0);
    vec3 sheen = F * (ambientSky * ao * T.y + sunLight * sh * pow(max(dot(N, normalize(sunDir + V)), 0.0), 6.0));
    vec3 c = (albedo * (sunLight * diff * sh + amb) + trans * sunLight * back * sh + sheen) * 0.3183099;
    return atmosphereApply(c, posW, cameraPosition);
  }
`;

const NEAR_VERT = /* glsl */`
  ${COMMON_VERT}
  ${SHADE_VERT}
  attribute vec4 aBlade;   // t, blade random, part, -
  varying vec3 vColor;
  void main() {
    float t = aBlade.x, br = aBlade.y, part = aBlade.z, seed = iVar.z;
    float spf = floor(iVar.w / 64.0 + 0.01), rest = iVar.w - 64.0 * spf; int sp = int(spf);   // the species (the tile's set, grassSet)
    float role = floor(rest / 8.0 + 0.01), code = rest - 8.0 * role, type = mod(code, 2.0);
    bool tuft = role > 1.5 && role < 2.5 && tuftVol.z > 0.0;   // a tile's own bunchgrass drawn as a tuft (TUFT)
    float d = distance(cameraPosition, iPos.xyz);
    // Hand-over: the clump thins blade by blade over dOut +/- w (a stable threshold per blade), at
    // full height; no fragment discard, so the opaque blades keep their hidden-surface removal. A plant
    // with a card hands over to it at the card's own distance (IMP_VERT computes the same dOut), so
    // the card dithers in exactly as its blades thin out, in place; the rest at their tier's band.
    vec2 band = code > 3.5 ? groundFade : code > 1.5 ? closeFade : nearFade;
    float w = 3.0;
    bool hand = role > 0.5;
    if (hand) { band = role < 1.5 ? midIn : impIn; w = role < 1.5 ? ${TUFT_W.toFixed(1)} : impW; }
    if (hand && role > 1.5 && role < 2.5 && tuftHand.y > 0.0) { float hs = clamp(iVar.x * tuftHand.x, ${TUFT_MIN.toFixed(2)}, 1.0); band *= hs; w *= hs; }
    float dOut = mix(band.x, band.y, h11(seed * 517.3 + 0.37));   // this clump's own hand-over distance
    // A plant with a card comes in one of the atlas's two geometry variants (its blade heights, leans
    // and which culms flower), so blades and card are the same clump; the rest vary freely.
    float gs = role > 0.5 ? (seed < 0.5 ? 0.25 : 0.75) : seed;
    float hb = h11(gs * 71.9 + br * 131.7);
    float s = step(h11(seed * 23.9 + br * 97.3), 1.0 - smoothstep(dOut - w, dOut + w, d));
    if (part > 0.5) s *= step(hb, heads * spHeads[sp] * (type < 0.5 ? 0.9 : 0.85));   // culms (~1/3 of blades): none in winter, nor out of the species' months
    // Distance LOD (collapsed triangles never reach the tiler, and sub-pixel triangles are what
    // this GPU pays for): main-tier clumps thin to 40% from 30 to 80 m, leaves to half from 25 to
    // 50 m, awns go once sub-pixel. The grazing view keeps the far band looking full regardless.
    // Cover held as a tier thins (2026-11-01, AMD's width *= max / count, docs/grass-notes.md): the blades that survive
    // a thinning (the tier's hand-over band, the main tier's clump and leaf cuts) are widened in view space by the
    // square root of what was cut (at most 1.8x), so the sward keeps its cover while the count drops; a full 1 / keep
    // was tried before and cost ~4 ms of overdraw. A clump handing over to its card stays whole until it does, so the
    // two match, and is not widened.
    float wf = 1.0;
    if (!hand) {
      float kc = 1.0, kl = 1.0;
      if (code < 1.5) { kc = mix(1.0, 0.4, smoothstep(30.0, 80.0, d)); s *= step(h11(seed * 41.3), kc); }
      if (part > 2.5) s *= step(d, 25.0 + 10.0 * hb);
      if (part < 0.5) { kl = mix(1.0, 0.5, smoothstep(25.0, 50.0, d)); s *= step(hb, kl); }
      float kb = 1.0 - smoothstep(dOut - w, dOut + w, d);   // the tier's own hand-over: what is left of it here
      wf = mix(1.0, min(inversesqrt(max(kc * kl * max(kb, 0.3), 0.05)), 1.8), widenOn);   // widenOn 0: A/B timing
    }
    if (s < 0.01 || offscreen(iPos.xyz, 0.6 * max(iVar.y, iVar.x)) || inDig(iPos.xyz)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    vec3 p = position;
    // Per blade per clump: height and a lean, so one clump mesh never repeats exactly.
    p.y *= (0.75 + 0.5 * h11(gs * 13.7 + br * 57.1)) * (part < 0.5 ? leafScale : 1.0);
    float la = h11(gs * 3.1 + br * 7.9) * 6.2832;
    p.xz += vec2(cos(la), sin(la)) * t * t * 0.07;
    float H = iVar.y * heightScale;
    p.xz *= iVar.x * mix(0.8, 1.0, heightScale);
    p.y *= H;
    vec3 w3 = vec3(yawRot(p.xz, iPos.w), p.y).xzy;
    vec3 n = vec3(yawRot(normal.xz, iPos.w), normal.y).xzy;
    vec2 cs = tiltCS(iPos.xyz); w3 = tilt(w3, iPos.xyz, cs); n = tilt(n, iPos.xyz, cs);
    // Wind: bend grows with t^2 so the root stays put; blades differ in stiffness and flutter.
    float g = gust(iPos.xz);
    float b = windStrength * g * (0.75 + 0.5 * h11(br * 3.7 + seed));
    float fl = sin(time * (4.0 + 3.0 * hb) + br * 40.0 + iPos.x * 0.6) * (0.025 + 0.045 * g);
    vec2 off = (windDir * b + vec2(-windDir.y, windDir.x) * fl) * t * t * max(H, 0.2);
    w3.xz += off; w3.y -= 0.5 * dot(off, off) / max(H, 0.2) * t;   // roughly keep the blade's length
    vec3 wp = iPos.xyz + w3;
    // A tuft's leaves at their species' own width (round 5): the drawn leaf (buildTuftClump: 2.4 % of the tuft on average)
    // narrowed in view space toward ground.leaf_width_m (Idaho fescue 1.5 mm), never under 1.2 px across (pxm: a pixel's size
    // here), so near a fescue is fine-leaved and from a few metres out its leaves keep the clump's cover without aliasing
    if (tuft && part < 0.5 && spLeaf[sp] > 0.0) {
      float tp = 1.0 - 0.85 * pow(t, 1.8), hw = 0.012 * tp * iVar.x * mix(0.8, 1.0, heightScale), pxm = d / max(tuftPx, 1.0);
      float r = clamp(max(0.5 * spLeaf[sp] * tp, 0.6 * pxm) / max(hw, 1e-5), 0.15, 1.0);
      wp += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * (aBlade.w * hw * (r - 1.0));
    }
    // the widening: the vertex is pushed out on its side of the blade along the camera's right, by the extra half width
    // (the blade's own half width by part and taper, times wf - 1), so an edge-on blade never collapses to a sliver either
    if (wf > 1.001) {
      float hwid = (part < 0.5 ? 0.0075 * (1.0 - 0.85 * pow(t, 1.8)) : part < 1.5 ? 0.0023 * (1.0 - 0.35 * t) : part < 2.5 ? 0.005 : 0.0012) * iVar.x;
      wp += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * (aBlade.w * hwid * (wf - 1.0));
    }
    // papery glumes and awns glow against the sun
    // groundMatch is linear in the colour, so a factor G. Last year's grey thatch takes only its
    // brightness far off: through the green mean's ratios it turned rust-red.
    float m = smoothstep(12.0, 45.0, d), th = part < 0.5 && h11(br * 17.3 + seed * 3.7) < thatch ? m : 0.0;
    vec3 G = groundMatch(vec3(1.0), type, iPos.xyz, m);
    vec3 alb = grassAlbedo(sp, t, part, br, seed, iPos.xz, tuft ? tuftDead(sp, iVar.x, seed) : -1.0) * mix(G, vec3(dot(G, G_LUMA)), th);
    if (tuft) {
      // the tuft's light (tuftLight) at this vertex: its place in the unit tuft, turned with the plant, the culms above the leaves in full light
      vec3 pu = vec3(yawRot(position.xz, iPos.w), position.y).xzy;
      vec2 T = tuftLight(pu, iVar.x * mix(0.8, 1.0, heightScale), max(H, 0.02));
      vColor = tuftShade(alb, n, wp, T, clamp(pu.y / tuftVol.y, 0.0, 1.0), skyOcc(iPos.xyz), part > 1.5 ? 1.6 : 1.0);
    } else
    vColor = grassShade(alb, n, wp, t, mix(0.35, 1.0, smoothstep(0.0, 0.7, t)) * skyOcc(iPos.xyz), part > 1.5 ? 1.6 : 1.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;
const NEAR_FRAG = /* glsl */`
  varying vec3 vColor;
  void main() {
    gl_FragColor = vec4(vColor, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// The body tier's blades (header): NEAR_VERT's rules for a sward clump at real size. A clump keeps its first 3-6
// blades and thins out blade by blade (a stable threshold per blade) over bodyFade, the ring's outer quarter,
// measured across the ground from the camera. Each blade's normal leans toward its edge on either side (aBlade.w,
// aSide), so a flat strip shades as if round; the wind bends it in proportion to its own length; a share of the
// leaves are last year's grey dead ones, the tips pale as they dry, and the root sits in the shade of the sward.
const BODY_VERT = /* glsl */`
  ${COMMON_VERT}
  ${SHADE_VERT}
  uniform vec2 bodyFade;
  attribute vec4 aBlade; attribute vec3 aSide;   // t, blade random, blade index / 6, side | width direction
  varying vec3 vColor;
  void main() {
    float t = aBlade.x, br = aBlade.y, seed = iVar.z, type = mod(iVar.w, 2.0); int sp = int(floor(iVar.w / 64.0 + 0.01));
    float d = distance(cameraPosition.xz, iPos.xz);
    float nb = 3.0 + floor(4.0 * h11(seed * 5.31 + 0.2));
    float s = step(aBlade.z * 6.0, nb) * step(h11(seed * 23.9 + br * 97.3), 1.0 - smoothstep(bodyFade.x, bodyFade.y, d));
    float H = iVar.y * heightScale;
    if (s < 0.01 || offscreen(iPos.xyz, 0.3 * H + 0.05) || inDig(iPos.xyz)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    float hb = h11(seed * 71.9 + br * 131.7);
    vec3 p = position;
    p.y *= (0.7 + 0.6 * h11(seed * 13.7 + br * 57.1)) * leafScale;
    float la = h11(seed * 3.1 + br * 7.9) * 6.2832;
    p.xz += vec2(cos(la), sin(la)) * t * t * 0.02;
    p.xz *= iVar.x * mix(0.8, 1.0, heightScale);
    p.y *= H;
    vec3 w3 = vec3(yawRot(p.xz, iPos.w), p.y).xzy;
    vec3 n = vec3(yawRot(normal.xz, iPos.w), normal.y).xzy;
    vec3 sd = vec3(yawRot(aSide.xz, iPos.w), aSide.y).xzy;
    vec2 cs = tiltCS(iPos.xyz); w3 = tilt(w3, iPos.xyz, cs); n = tilt(n, iPos.xyz, cs); sd = tilt(sd, iPos.xyz, cs);
    float g = gust(iPos.xz);
    float b = windStrength * g * (0.75 + 0.5 * h11(br * 3.7 + seed));
    float L = 0.3 * max(H, 0.3);
    float fl = sin(time * (5.0 + 4.0 * hb) + br * 40.0 + iPos.x * 2.0) * (0.03 + 0.05 * g);
    vec2 off = (windDir * b + vec2(-windDir.y, windDir.x) * fl) * t * t * L;
    w3.xz += off; w3.y -= 0.5 * dot(off, off) / L * t;
    vec3 wp = iPos.xyz + w3;
    if (dot(n, cameraPosition - wp) < 0.0) n = -n;
    n = normalize(n + 0.6 * aBlade.w * sd);
    vec3 G = groundMatch(vec3(1.0), type, iPos.xyz, 0.0);
    vec3 alb = grassAlbedo(sp, t, 0.0, br, seed, iPos.xz, -1.0) * G;
    if (h11(br * 29.1 + seed * 5.9) < 0.1 + 0.5 * thatch) alb = thatchCol * mix(0.65, 1.0, t) * dot(G, G_LUMA);
    alb *= mix(vec3(1.0), vec3(1.12, 1.06, 0.84), 0.6 * smoothstep(0.7, 1.0, t) * hb);
    vColor = grassShade(alb, n, wp, t, mix(0.3, 1.0, smoothstep(0.0, 0.75, t)) * skyOcc(iPos.xyz), 1.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;

// ---- cards: a baked picture of the plant's own blade clump -------------------------------------
// One camera-facing quad per plant (ClumpField instance layout: root x y z, R | H, seed, kind + yaw /
// 2pi, rank; R and H are the clump's bake box at this plant's scale). The quad samples the atlas at
// the four views nearest the one the camera has of this plant (azimuth in the plant's own frame, so
// it turns with the yaw of its blades; elevation less the lean the blades take away from the camera,
// since a leaning clump seen from above shows as the upright clump seen from lower down). The atlas
// holds coverage, the height along the blade (t) and the part (leaf, culm, head, awn), so the card is
// coloured and lit by the blades' own rules here: palette root to tip and seed heads, the per-clump
// and field variation, the ground match at this distance, sun, sky occlusion, light through the blades.
const IMP_VERT = /* glsl */`
  ${COMMON_VERT}
  ${SHADE_VERT}
  uniform vec2 kParams; uniform vec4 cardBand; uniform float bandW; uniform vec2 impKind;   // atlas kind, grass type
  uniform vec2 tuftBox;   // the tuft clump's bake box (R, H) at unit scale (TUFT_SIGMA's block)
  // (the field's own band uniform is what shadows.js casts with: see update)
  varying vec2 vQ; varying vec4 vTile; varying vec2 vSV; varying float vWe; varying vec3 vF; varying vec3 vFth; varying vec3 vSun; varying float vDiff;
  varying vec2 vBack; varying vec3 vAmbG; varying vec3 vAmbS; varying vec3 vT; varying vec3 vIn; varying float vFade; varying float vSp;
  varying float vDc; varying float vDead; varying vec4 vTL;   // the plant's own curing, a tuft's dead share (< 0: not a tuft) and its light (sun low, top; sky low, top)
  void main() {
    float R = iPos.w * ${(1 / CARD_RK).toFixed(5)}, H = iVar.x * ${(1 / CARD_HK).toFixed(5)}, seed = iVar.y, rank = iVar.w, yaw = fract(iVar.z) * ${(2 * Math.PI / 0.999).toFixed(6)};
    vSp = floor(iVar.z / 8.0 + 0.001);   // the species: kind + 8 species in the integer part
    float d = distance(cameraPosition, iPos.xyz);
    float keep = clamp(kParams.x * kParams.x / max(d * d, 1.0), kParams.y, 1.0);
    // In at the plant's own hand-over distance (the hash its blade clump uses), out past band.zw; both
    // dithered (vFade), never a size change. The density LOD's rank cut is dithered the same way.
    vec4 band = cardBand; float bw = bandW;
    if (impKind.x < 0.5 && tuftHand.y > 0.0) { float hs = clamp(iPos.w * tuftHand.y, ${TUFT_MIN.toFixed(2)}, 1.0); band.xy *= hs; bw *= hs; }   // a tuft's own hand-over (TUFT)
    float din = mix(band.x, band.y, h11(seed * 517.3 + 0.37)), dout = mix(band.z, band.w, h11(seed * 91.3 + 0.71));
    float wo = max(0.12 * (band.w - band.z), 0.4);
    float s = clamp((keep - rank) / 0.05, 0.0, 1.0) * smoothstep(din - bw, din + bw, d) * (1.0 - smoothstep(dout - wo, dout + wo, d));
    float grow = inversesqrt(keep);
    int spI = int(vSp + 0.5);
    vDc = plantCure(spI, seed) - spCure[spI].x; vDead = -1.0; vTL = vec4(1.0);
    if (impKind.x < 0.5 && tuftVol.z > 0.0) {
      // a tuft's card (TUFT_SIGMA's block): the light on the leaves the eye meets, half a free path (1 / 2k) in from the
      // envelope on the camera's side, low (a quarter up) and high (0.8 up), interpolated by the atlas's height t
      float sx = R / tuftBox.x, sy = H / tuftBox.y;
      vDead = tuftDead(spI, sx, seed);
      vec2 vh = normalize(cameraPosition.xz - iPos.xz + vec2(1e-4, 0.0));
      float rr = tuftVol.x - min(0.5 / tuftVol.z, tuftVol.x);
      vec2 lo = tuftLight(vec3(vh.x * rr, 0.25 * tuftVol.y, vh.y * rr), sx * mix(0.8, 1.0, heightScale), sy * heightScale);
      vec2 hi = tuftLight(vec3(vh.x * rr, 0.8 * tuftVol.y, vh.y * rr), sx * mix(0.8, 1.0, heightScale), sy * heightScale);
      vTL = vec4(lo.x, hi.x, lo.y, hi.y);
    }
    R *= mix(0.8, 1.0, heightScale) * grow; H *= heightScale * sqrt(grow);
    if (s < 0.01 || offscreen(iPos.xyz, 0.6 * max(R, H))) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    vFade = s;
    vec2 cs = tiltCS(iPos.xyz);
    vec3 C = iPos.xyz + tilt(vec3(0.0, 0.5 * H, 0.0), iPos.xyz, cs);
    vec3 toC = cameraPosition - C; float dC = max(length(toC), 1e-3); vec3 V = toC / dC;
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), V) + vec3(1e-4, 0.0, 0.0)), up = cross(V, right);
    vec3 r = iPos.xyz - cameraPosition;
    float e = atan(-r.y, length(r.xz)), ee = clamp(e - clamp(e * 0.5, 0.0, 0.45) * tiltOn, 0.0, ${(IMP.EL_STEP * (IMP.EL - 1)).toFixed(5)});
    float hh = 0.5 * H * cos(ee) + R * sin(ee);
    float rf = ee / ${IMP.EL_STEP.toFixed(5)}, r0 = min(floor(rf), ${(IMP.EL - 2).toFixed(1)}), e0 = r0 * ${IMP.EL_STEP.toFixed(5)}, e1 = e0 + ${IMP.EL_STEP.toFixed(5)};
    vSV = vec2(hh / (0.5 * H * cos(e0) + R * sin(e0)), hh / (0.5 * H * cos(e1) + R * sin(e1))) * ${IMP.MARGIN.toFixed(5)};
    vec2 vl = yawRot(cameraPosition.xz - iPos.xz, -yaw);
    float af = mod(atan(vl.y, vl.x) / ${(Math.PI / 4).toFixed(6)} + 8.0, 8.0), c0 = min(floor(af), 7.0), v = step(0.5, seed) * 8.0;
    vTile = vec4(v + c0, v + mod(c0 + 1.0, 8.0), impKind.x * ${IMP.EL.toFixed(1)} + r0, af - c0);
    vWe = rf - r0;
    // Pulled toward the camera, shrunk to keep its size on screen, so neither the ground nor the sward
    // shells (a 0.3 m deep sward drawn from 7 m out once the camera is 6-10 m up) clip its lower half:
    // the leaf mass of a tussock is mostly under 0.3 m. The top sways with the gust as the blade tips do.
    vec2 q = position.xy; vQ = q;
    float pull = min(R + 0.3, 0.5 * dC);
    vec3 p = C + V * pull + (right * q.x * R + up * q.y * hh) * ((dC - pull) / dC);
    float tq = 0.5 + 0.5 * q.y;
    p.xz += windDir * windStrength * gust(iPos.xz) * tq * tq * H;
    // Colour: grassAlbedo's per-clump and field variation, and groundMatch (linear in the colour, so
    // a factor) at this distance, exactly as the blades take them.
    float type = impKind.y, v1 = h11(seed * 7.7 + 0.1), v2 = h11(seed * 3.3 + 1.0);
    vec3 F = mix(vec3(0.94, 1.02, 1.05), vec3(1.06, 0.99, 0.88), v1) * (0.86 + 0.26 * v2);
    F *= mix(vec3(0.95, 1.03, 1.0), vec3(1.06, 0.98, 0.9), vnoise(iPos.xz * 0.05)) * (0.92 + 0.16 * vnoise(iPos.xz * 0.13 + 7.0));
    float m = smoothstep(12.0, 45.0, d);
    vec3 G = groundMatch(vec3(1.0), type, iPos.xyz, m);
    vF = F * G; vFth = F * mix(G, vec3(dot(G, G_LUMA)), m);   // thatch: as NEAR_VERT
    // Light: grassShade's terms, with the blades' normals taken as the mean of a clump of upright
    // blades turned to face the camera (horizontal, toward it).
    float sunUp = smoothstep(-0.03, 0.08, sunDir.y);
    vec3 Nb = normalize(vec3(V.x, 0.0, V.z) + vec3(1e-4, 0.0, 0.0));
    vSun = sunLight * cloudShadow(C);
    vDiff = max(dot(normalize(Nb + vec3(0.0, 1.0, 0.0)), sunDir), 0.0);
    vBack = vec2(max(-dot(Nb, sunDir), 0.0) * 0.3, pow(max(dot(-V, sunDir), 0.0), 5.0) * 0.55) * sunUp;
    float occ = skyOcc(iPos.xyz);
    vAmbG = ambientGround * occ; vAmbS = ambientSky * occ;
    vIn = atmosphereApply(vec3(0.0), C, cameraPosition);
    vT = atmosphereApply(vec3(1.0), C, cameraPosition) - vIn;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const IMP_FRAG = /* glsl */`
  uniform sampler2D impAtlas; uniform vec2 impKind; uniform vec3 wxGround;
  uniform vec3 aRoot; uniform vec3 aTip; uniform vec3 aHead; uniform vec3 aAwn;
  uniform vec3 bRoot; uniform vec3 bTip; uniform vec3 bHead; uniform vec3 bAwn; uniform vec3 thatchCol;
  uniform vec3 spRoot[${GS_MAX}]; uniform vec3 spTip[${GS_MAX}]; uniform vec3 spHead[${GS_MAX}]; uniform vec3 spAwn[${GS_MAX}];
  ${SP_CURE_GLSL}
  varying vec2 vQ; varying vec4 vTile; varying vec2 vSV; varying float vWe; varying vec3 vF; varying vec3 vFth; varying vec3 vSun; varying float vDiff;
  varying vec2 vBack; varying vec3 vAmbG; varying vec3 vAmbS; varying vec3 vT; varying vec3 vIn; varying float vFade; varying float vSp;
  varying float vDc; varying float vDead; varying vec4 vTL;
  vec4 tap(float col, float row, vec2 uv) { return texture(impAtlas, (vec2(col, row) + clamp(uv, 0.0, 1.0)) * vec2(${(1 / IMP.TX).toFixed(6)}, ${(1 / IMP.TY).toFixed(6)})); }
  void main() {
    // Distance fades: screen-space dither (the interleaved gradient noise the tree tiers use).
    if (vFade < 0.995 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= vFade) discard;
    float c0 = floor(vTile.x + 0.5), c1 = floor(vTile.y + 0.5), r0 = floor(vTile.z + 0.5), wa = clamp(vTile.w, 0.0, 1.0), we = clamp(vWe, 0.0, 1.0);
    float u = 0.5 + 0.5 * vQ.x * ${IMP.MARGIN.toFixed(5)};
    vec2 uv0 = vec2(u, 0.5 + 0.5 * vQ.y * vSV.x), uv1 = vec2(u, 0.5 + 0.5 * vQ.y * vSV.y);
    vec4 g = mix(mix(tap(c0, r0, uv0), tap(c1, r0, uv0), wa), mix(tap(c0, r0 + 1.0, uv1), tap(c1, r0 + 1.0, uv1), wa), we);
    // Far off, a clump's leaves are a fraction of a pixel wide and the mips average them into a faint
    // haze, where the real plant (hundreds of leaves, not the clump's dozens) still reads as a solid
    // tuft: coverage is built up with the minification, as if the clump had more leaves (the way
    // survivors of a thinned field are widened to hold the cover). None at the hand-over distances,
    // where the card shows its texels one to one and must match its blades.
    vec2 tx = vec2(u, uv0.y) * ${(IMP.T).toFixed(1)};
    float mip = log2(max(max(length(dFdx(tx)), length(dFdy(tx))), 1.0));
    float cov = 1.0 - pow(1.0 - clamp(g.g, 0.0, 1.0), 1.0 + 2.0 * clamp(mip - 0.7, 0.0, 3.0));
    if (cov < 0.04) discard;
    float gc = max(g.g, 1e-4), t = clamp(g.b / gc, 0.0, 1.0), part = clamp(g.a / gc * 3.0, 0.0, 3.0), th = clamp(g.r / gc, 0.0, 1.0);
    int sp = int(vSp + 0.5);   // the plant's species palette (the tile's set, grassSet), at the plant's own curing (vDc)
    vec3 root = spRoot[sp] + vDc * spDRoot[sp], tip = spTip[sp] + vDc * spDTip[sp], head = spHead[sp] + vDc * spDHead[sp], awn = spAwn[sp] + vDc * spDAwn[sp];
    bool tuft = vDead >= 0.0;
    vec3 leafC;
    if (tuft) {   // as grassAlbedo's tuft: no shaded root; the atlas's r is the leaves' age rank, below the plant's dead share a dead leaf
      vec3 straw = tip + (1.0 - spCure[sp].x - vDc) * spDTip[sp];
      root = mix(tip, straw, 0.3);
      th = 1.0 - smoothstep(vDead - 0.04, vDead + 0.04, th);
      leafC = mix(mix(tip, straw, 0.25 * (1.0 - smoothstep(0.0, 0.35, t))) * vF, thatchCol * mix(0.8, 1.0, t) * vFth, th);
    } else leafC = mix(mix(root, tip, smoothstep(0.0, 0.9, t)) * vF, thatchCol * mix(0.75, 1.05, t) * vFth, th);
    vec3 culmC = mix(root, mix(tip, head, 0.6), smoothstep(0.1, 1.0, t)) * vF;
    vec3 c = part < 1.0 ? mix(leafC, culmC, part) : part < 2.0 ? mix(culmC, head * vF, part - 1.0) : mix(head, awn, part - 2.0) * vF;
    c = mix(c, vec3(0.7, 0.73, 0.78), wxGround.z * mix(1.0, 0.55, t));   // lying snow, as grassShade
    float glow = mix(1.0, 1.6, clamp(part - 1.0, 0.0, 1.0));
    vec3 trans = c * normalize(c + 1e-4) * 1.7;
    float sT = tuft ? mix(vTL.x, vTL.y, t) : mix(0.45, 1.0, t);   // a tuft: tuftLight on the leaves the eye meets (vTL)
    vec3 amb = tuft ? mix(vAmbG, vAmbS, 0.4 + 0.5 * t) * mix(vTL.z, vTL.w, t) : mix(vAmbG, vAmbS, 0.3 + 0.6 * t) * mix(0.35, 1.0, smoothstep(0.0, 0.7, t));
    vec3 col = (c * (vSun * vDiff * sT + amb) + trans * vSun * (vBack.x + vBack.y * t) * glow * (tuft ? sT : 1.0)) * 0.3183099;
    // a tuft's cuticle sheen (tuftShade), at its mean over leaves at all angles: F 0.06, the sun's lobe 1 / 7
    if (tuft) col += 0.06 * (vAmbS * mix(vTL.z, vTL.w, t) + vSun * sT * 0.14) * 0.3183099;
    gl_FragColor = vec4(col * vT + vIn, cov);   // coverage drives MSAA alpha-to-coverage
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
// Bake: the blade clump with NEAR_VERT's own per-blade heights, leans, flowering culms and thatch for
// one geometry variant seed, seen orthographically from one view, written into its tile of a strip.
// Out: r thatch, g coverage, b t, a part / 3 (premultiplied by coverage through the MSAA resolve and the
// mips, so the card divides by g).
const BAKE_VERT = /* glsl */`
  uniform float bSeed; uniform float bType; uniform vec2 bView; uniform vec3 bBox;   // R, H, tile column
  uniform float heads; uniform float thatch; uniform float leafScale; uniform float bTuft;   // bTuft 1: the tuft clump (r carries the leaves' age rank)
  attribute vec4 aBlade;
  varying vec2 vXY; varying float vT; varying float vPart; varying float vTh;
  float h11(float n) { return fract(sin(n) * 43758.5453123); }
  void main() {
    float t = aBlade.x, br = aBlade.y, part = aBlade.z, seed = bSeed;
    float hb = h11(seed * 71.9 + br * 131.7);
    bool on = part < 0.5 || hb <= heads * (bType < 0.5 ? 0.9 : 0.85);
    vec3 p = position;
    p.y *= (0.75 + 0.5 * h11(seed * 13.7 + br * 57.1)) * (part < 0.5 ? leafScale : 1.0);
    float la = h11(seed * 3.1 + br * 7.9) * 6.2832;
    p.xz += vec2(cos(la), sin(la)) * t * t * 0.07;
    vTh = bTuft > 0.5 ? (part < 0.5 ? br : 1.0) : part < 0.5 && h11(br * 17.3 + seed * 3.7) < thatch ? 1.0 : 0.0;
    vT = t; vPart = part;
    float e = bView.x, a = bView.y;
    vec3 V = vec3(cos(e) * cos(a), sin(e), cos(e) * sin(a));
    vec3 right = normalize(vec3(V.z, 0.0, -V.x)), up = cross(V, right);
    vec3 q = p - vec3(0.0, 0.5 * bBox.y, 0.0);
    float hh = 0.5 * bBox.y * cos(e) + bBox.x * sin(e);
    vXY = vec2(dot(q, right) / bBox.x, dot(q, up) / hh);
    vec2 uv = 0.5 + 0.5 * vXY * ${IMP.MARGIN.toFixed(5)};
    gl_Position = on ? vec4((bBox.z + uv.x) / ${IMP.TX.toFixed(1)} * 2.0 - 1.0, uv.y * 2.0 - 1.0, -dot(q, V) / (bBox.x + bBox.y), 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
  }`;
const BAKE_FRAG = /* glsl */`
  varying vec2 vXY; varying float vT; varying float vPart; varying float vTh;
  void main() {
    if (abs(vXY.x) > 1.0 || abs(vXY.y) > 1.0) discard;
    gl_FragColor = vec4(vTh, 1.0, vT, vPart / 3.0);
  }`;
const COPY_VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const COPY_FRAG = /* glsl */`uniform sampler2D src; varying vec2 vUv; void main() { gl_FragColor = texture2D(src, vUv); }`;

// ---- the sward sheets (SHEET) ---------------------------------------------------------------------------------------
// Instance: iPos x y z seed | iVar density, dy/dx, dy/dz (the ground's local plane), the start of its window of the strip.
const SHEET_VERT = /* glsl */`
  ${COMMON_VERT}
  ${SHADE_VERT}
  uniform vec4 sheetBand; uniform vec2 sheetEl; uniform float sheetFade; uniform vec2 sheetSize;   // W, H (m)
  varying vec2 vUv; varying vec3 vF; varying vec3 vFth; varying vec3 vSun; varying float vDiff; varying vec2 vBack; varying vec3 vAmbG; varying vec3 vAmbS; varying vec3 vT; varying vec3 vIn; varying float vFade;
  void main() {
    vec3 root = iPos.xyz; float seed = iPos.w, dens = iVar.x;
    vec3 r = root - cameraPosition; float d = length(r), hd = length(r.xz);
    float el = -r.y / max(d, 1e-3);   // the sine of the view's depression angle at this sheet
    float din = mix(sheetBand.x, sheetBand.y, h11(seed * 517.3 + 0.37)), dout = mix(sheetBand.z, sheetBand.w, h11(seed * 91.3 + 0.71));
    float s = smoothstep(0.1, 0.5, dens) * sheetFade * smoothstep(din - 1.0, din + 1.0, d) * (1.0 - smoothstep(dout - 4.0, dout + 4.0, d)) * (1.0 - smoothstep(sheetEl.x, sheetEl.y, el));
    float W = sheetSize.x * (0.7 + 0.6 * h11(seed * 3.1)), H = sheetSize.y * heightScale * (0.75 + 0.5 * h11(seed * 7.7));
    if (s < 0.02 || offscreen(root, 0.6 * W)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    vFade = s;
    // across the view (yaw only), bowed so the ends swing away from the camera, its base on the ground's local plane
    vec2 to = r.xz / max(hd, 1e-3), right = vec2(-to.y, to.x);
    float x = position.x * 0.5 * W;
    vec2 off = right * x + to * (0.1 * W * position.x * position.x);
    vec3 p = root + vec3(off.x, iVar.y * off.x + iVar.z * off.y, off.y);
    p.y += position.y * H;
    p.xz += windDir * windStrength * gust(root.xz) * position.y * position.y * H;   // the top shears with the gust as the card tops do
    vUv = vec2(iVar.w + position.x * 0.5 * W / ${SHEET.TEXW.toFixed(1)}, position.y);
    // colour and light as the cards (IMP_VERT): the per-sheet and field variation, the ground under the sheet at this distance
    float v1 = h11(seed * 7.7 + 0.1), v2 = h11(seed * 3.3 + 1.0);
    vec3 F = mix(vec3(0.94, 1.02, 1.05), vec3(1.06, 0.99, 0.88), v1) * (0.9 + 0.2 * v2);
    F *= mix(vec3(0.95, 1.03, 1.0), vec3(1.06, 0.98, 0.9), vnoise(root.xz * 0.05)) * (0.92 + 0.16 * vnoise(root.xz * 0.13 + 7.0));
    float m = smoothstep(12.0, 45.0, d);
    vec3 G = groundMatch(vec3(1.0), 0.0, root, m);
    vF = F * G; vFth = F * mix(G, vec3(dot(G, G_LUMA)), m);
    float sunUp = smoothstep(-0.03, 0.08, sunDir.y);
    vec3 V = -r / max(d, 1e-3); vec3 Nb = normalize(vec3(V.x, 0.0, V.z) + vec3(1e-4, 0.0, 0.0));
    vSun = sunLight * cloudShadow(root);
    vDiff = max(dot(normalize(Nb + vec3(0.0, 1.0, 0.0)), sunDir), 0.0);
    vBack = vec2(max(-dot(Nb, sunDir), 0.0) * 0.3, pow(max(dot(-V, sunDir), 0.0), 5.0) * 0.55) * sunUp;
    float occ = skyOcc(root);
    vAmbG = ambientGround * occ; vAmbS = ambientSky * occ;
    vIn = atmosphereApply(vec3(0.0), root, cameraPosition);
    vT = atmosphereApply(vec3(1.0), root, cameraPosition) - vIn;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const SHEET_FRAG = /* glsl */`
  uniform sampler2D impAtlas; uniform vec3 wxGround;
  uniform vec3 aRoot; uniform vec3 aTip; uniform vec3 aHead; uniform vec3 aAwn; uniform vec3 thatchCol;
  varying vec2 vUv; varying vec3 vF; varying vec3 vFth; varying vec3 vSun; varying float vDiff; varying vec2 vBack; varying vec3 vAmbG; varying vec3 vAmbS; varying vec3 vT; varying vec3 vIn; varying float vFade;
  void main() {
    if (vFade < 0.995 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= vFade) discard;
    // the strip wraps along u (the mip from the unwrapped coordinate, so the seam has no pixel of its own); far off the
    // coverage builds up with the minification as the cards' does (a sward of hundreds of leaves, not the plot's dozens)
    vec2 tx = vec2(vUv.x * ${(IMP.T * IMP.TX).toFixed(1)}, vUv.y * ${IMP.T.toFixed(1)});
    float mip = log2(max(max(length(dFdx(tx)), length(dFdy(tx))), 1.0));
    vec2 uv = vec2(fract(vUv.x), (${SHEET.ROW.toFixed(1)} + 0.01 + 0.98 * clamp(vUv.y, 0.0, 1.0)) / ${IMP.TY.toFixed(1)});
    vec4 g = textureLod(impAtlas, uv, mip);
    float cov = 1.0 - pow(1.0 - clamp(g.g, 0.0, 1.0), 1.0 + 1.5 * clamp(mip - 0.7, 0.0, 3.0));
    if (cov < 0.04) discard;
    float gc = max(g.g, 1e-4), t = clamp(g.b / gc, 0.0, 1.0), part = clamp(g.a / gc * 3.0, 0.0, 3.0), th = clamp(g.r / gc, 0.0, 1.0);
    vec3 leafC = mix(mix(aRoot, aTip, smoothstep(0.0, 0.9, t)) * vF, thatchCol * mix(0.75, 1.05, t) * vFth, th) * 0.92;   // a little under the blades: the sheets stand in the sward's own shade
    vec3 culmC = mix(aRoot, mix(aTip, aHead, 0.6), smoothstep(0.1, 1.0, t)) * vF;
    vec3 c = part < 1.0 ? mix(leafC, culmC, part) : part < 2.0 ? mix(culmC, aHead * vF, part - 1.0) : mix(aHead, aAwn, part - 2.0) * vF;
    c = mix(c, vec3(0.7, 0.73, 0.78), wxGround.z * mix(1.0, 0.55, t));
    float glow = mix(1.0, 1.6, clamp(part - 1.0, 0.0, 1.0));
    vec3 trans = c * normalize(c + 1e-4) * 1.7;
    vec3 amb = mix(vAmbG, vAmbS, 0.3 + 0.6 * t) * mix(0.35, 1.0, smoothstep(0.0, 0.7, t));
    vec3 col = (c * (vSun * vDiff * mix(0.45, 1.0, t) + amb) + trans * vSun * (vBack.x + vBack.y * t) * glow) * 0.3183099;
    gl_FragColor = vec4(col * vT + vIn, cov);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
// The strip's bake: a plot of clumps (sInst: x along the strip, z into it, scale, seed), each with NEAR_VERT's per-blade
// heights, leans and flowering and its own yaw, seen orthographically from the side; out as BAKE_FRAG (thatch, coverage, t, part / 3).
const SHEET_BAKE_VERT = /* glsl */`
  uniform float heads; uniform float thatch; uniform float leafScale; uniform float bType; uniform vec2 bSpan;   // the plot's width and the strip's height (m)
  attribute vec4 aBlade; attribute vec4 sInst;
  varying float vT; varying float vPart; varying float vTh;
  float h11(float n) { return fract(sin(n) * 43758.5453123); }
  void main() {
    float t = aBlade.x, br = aBlade.y, part = aBlade.z, seed = sInst.w;
    float hb = h11(seed * 71.9 + br * 131.7);
    bool on = part < 0.5 || hb <= heads * (bType < 0.5 ? 0.9 : 0.85);
    vec3 p = position;
    p.y *= (0.75 + 0.5 * h11(seed * 13.7 + br * 57.1)) * (part < 0.5 ? leafScale : 1.0);
    float la = h11(seed * 3.1 + br * 7.9) * 6.2832;
    p.xz += vec2(cos(la), sin(la)) * t * t * 0.07;
    float yaw = h11(seed * 5.3) * 6.2832, c = cos(yaw), s = sin(yaw);
    p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) * sInst.z;
    vTh = part < 0.5 && h11(br * 17.3 + seed * 3.7) < thatch ? 1.0 : 0.0; vT = t; vPart = part;
    gl_Position = on ? vec4((sInst.x + p.x) / bSpan.x * 2.0 - 1.0, p.y / bSpan.y * 2.0 - 1.0, (sInst.y + p.z) / 4.0, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
  }`;
const SHEET_BAKE_FRAG = /* glsl */`
  varying float vT; varying float vPart; varying float vTh;
  void main() { gl_FragColor = vec4(vTh, 1.0, vT, vPart / 3.0); }`;

// ---- placement helpers ----------------------------------------------------------------------
function hash2(i, j, s) { let h = (i * 374761393 + j * 668265263 + s * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y); let fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash2(i, j, s), b = hash2(i + 1, j, s), c = hash2(i, j + 1, s), d = hash2(i + 1, j + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
// Field for bare patches (gopher workings, rock, trails), 11 m and 4 m: a few metres across, not
// the 30 m bald spots a coarser field gave.
// The water system (tile.water, 2026-10-29): the sward thins to a fifth on a channel's dry bed (gravel and cobble),
// to nothing in a pond's basin and on its drawdown mud, and to half on the wet margin (the sedges and rushes of
// emergents.js stand there instead); 1 elsewhere and on a tile without the grid.
const ZONE_GRASS = [1, 0.2, 0.5, 1, 1, 0, 0, 0.8, 1];
const zoneGrass = (tile, x, n) => tile.water ? ZONE_GRASS[tile.water.zone(x, n)] : 1;
const bareField = (x, n) => 0.6 * vnoise(x / 11, n / 11, 3) + 0.4 * vnoise(x / 4, n / 4, 4);
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
// Needlegrass drifts (18 m and 6 m): needlegrass holds the thin-soiled knolls and old ground, the annuals
// the rest, so from the air the tussocks show as grey-green drifts rather than an even sprinkle. The
// bunchgrass share at a point is the habitat's, times this factor (mean 1).
const driftRaw = (x, n) => 0.25 + 1.5 * smooth(0.3, 0.75, 0.7 * vnoise(x / 18, n / 18, 51) + 0.3 * vnoise(x / 6, n / 6, 52));
const DRIFT_MEAN = (() => { let s = 0; for (let j = 0; j < 120; j++) for (let i = 0; i < 120; i++) s += driftRaw(i * 13.7, j * 13.7); return s / 14400; })();
// The chance a plant at (x, n) is the bunch type, for the cell's annual share: the share and the drifts; a mix with no
// annual grass at all (annualAt 0, only on a tile that borrows nothing) is all bunchgrass.
const bunchP = (share, x, n) => share <= 0 ? 1 : Math.min((1 - share) * driftRaw(x, n) / DRIFT_MEAN, 0.95);
// Wild oat stands, 10-30 m across where the annuals are thickest, plus a thin scatter: cover 0.01-0.37.
const oatStand = (x, n) => 0.01 + 0.36 * smooth(0.52, 0.72, 0.7 * vnoise(x / 22, n / 22, 41) + 0.3 * vnoise(x / 7, n / 7, 42));
// Candidate k of cell (i, j): ten uniforms, a pure function of (i, j, k) (mulberry32 steps from a
// per-candidate seed), so any tier can read any rank range of a cell and see the same plants.
const U = new Float64Array(10);
function draw(i, j, k) {
  let a = (Math.imul(i, 92821) ^ Math.imul(j, 68917) ^ Math.imul(k + 1, 0x9E3779B1) ^ 0x2c1b3c6d) | 0;
  for (let m = 0; m < 10; m++) {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    U[m] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
// Body tier candidate (gi, gj) on the tile-wide 6.7 cm grid: nine uniforms (jitter x, y, keep, type, size, yaw,
// width, seed, rank), a pure function of the grid point.
const UB = new Float64Array(9);
function bodyDraw(gi, gj) {
  let a = (Math.imul(gi, 0x27d4eb2d) ^ Math.imul(gj + 7, 0x165667b1) ^ 0x5bd1e995) | 0;
  for (let m = 0; m < 9; m++) {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    UB[m] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
const EMPTY = new Float32Array(0);

// Ground height on the rendered terrain mesh (Terrain's default 10 chunks of ~10 m quads, split
// NW-SE as PlaneGeometry does), so roots sit exactly on the triangles rather than the heightfield.
// On a tile with the lidar residual the terrain near the player is the 2 m fine mesh of
// Heightfield.at (terrain.js FineTerrain), out past where any blade is drawn, so roots stand on that;
// the cards beyond it are moved onto the 10 m mesh where that is drawn (shrubfield.js ClumpField).
export function terrainHeight(tile) {
  const size = tile.size, cs = size / 10, sp = cs / Math.round(cs / 10), H = tile.heights;
  if (H.detail) return (x, north) => H.at(x, north);
  return (x, north) => {
    const u = x / sp, v = (size - north) / sp, i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
    const x0 = i * sp, x1 = x0 + sp, n0 = size - j * sp, n1 = n0 - sp;
    const b = H.at(x0, n1), d = H.at(x1, n0);
    if (fx + fy <= 1) { const a = H.at(x0, n0); return a + (d - a) * fx + (b - a) * fy; }
    const c = H.at(x1, n1); return c + (b - c) * (1 - fx) + (d - c) * (1 - fy);
  };
}

function seasonOf(look) {
  let best = 'summer', bd = Infinity;
  for (const [k, v] of Object.entries(SEASON_LOOK)) {
    if (v === look) return k;
    const d = v.grass.reduce((s, c, i) => s + (c - look.grass[i]) ** 2, 0);
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

// A clump's bake box at unit scale: R the farthest any blade reaches from the root (with the lean
// NEAR_VERT adds), H the highest tip (with its tallest per-blade height, 1.25x).
function clumpBox(geo) {
  const p = geo.attributes.position.array, b = geo.attributes.aBlade.array;
  let R = 0, H = 0;
  for (let k = 0; k < p.length / 3; k++) {
    const t = b[k * 4];
    R = Math.max(R, Math.hypot(p[k * 3], p[k * 3 + 2]) + 0.07 * t * t);
    H = Math.max(H, p[k * 3 + 1] * 1.25);
  }
  return { R: R * 1.02, H: H * 1.02 };
}

export class Grass {
  // The near blade meshes stage up to 90k instances each, the ground tier's 50k. The constructor only records its
  // arguments: build() (a generator main.js steps with slice.js runSliced, so the opening screen keeps responding
  // while it runs; drain(grass.build()) runs it in one go) makes everything, in the order it always has.
  constructor(tile, scene) { this.tile = tile; this.scene = scene; }
  *build() {
    const tile = this.tile, scene = this.scene;
    this.nearCap = 90000; this.groundCap = 50000;
    this.ground = terrainHeight(tile);
    this.last = { near: null, ground: null }; this.lookKey = '';
    this.cache = LAYERS.map(() => new Map());   // per layer: cell index -> instance groups
    this.queue = new Map(); this.dirty = { near: false, ground: false };   // cells waiting to be generated; pools to refill
    // a tile outside the regional tables (species_mix.json class_fallback false, or natural_regions empty: 2026-11-06,
    // iteration 7, the Lamar and Teton, LANDFIRE tiles in no natural-region table) borrows no grass: its own (the mix's
    // grasses), else the generic tufted grass (GENERIC_GRASS); and the annual share is its own grasses' (annualAt)
    this.noFallback = ownGround(tile.speciesMix?.json);
    this.gs = grassSet(tile);   // the tile's grass species (grassSet): the shaders' per-species arrays are indexed by its k
    this.tuftOn = this.noFallback && this.gs.some(s => s.tuft);   // the tuft rule (TUFT)
    this.mixCache = new Map();   // species mix row (or -habitat class) -> the cell's grass species by type (speciesMix)
    this.buildDensityGrid();
    this._p = { ux: 0, uy: 0, px: 0, pn: 0, yaw: 0, sxz: 0, sy: 0, seed: 0, type: 0, role: 0, sp: 0 };
    const col = () => new THREE.Color();
    this.uniforms = {
      ...windUniforms, ...groundUniforms, groundK: { value: 1.12 }, matchOn: { value: 1 }, tiltOn: { value: 1 }, widenOn: { value: 1 },
      nearFade: { value: new THREE.Vector2(...NEAR_FADE) }, closeFade: { value: new THREE.Vector2(...CLOSE_FADE) },
      groundFade: { value: new THREE.Vector2(...GROUND_FADE) }, midIn: { value: new THREE.Vector2(...MID_IN) },
      impIn: { value: new THREE.Vector2(...IMP_IN) }, impW: { value: IMP_W }, bodyFade: { value: new THREE.Vector2(2, 3) }, sheetFade: { value: 1 },
      heightScale: { value: 1 }, heads: { value: 1 }, thatch: { value: 0 }, leafScale: { value: 1 }, dry: { value: 1 }, tuftHand: { value: new THREE.Vector2(0, 0) },
      aRoot: { value: col() }, aTip: { value: col() }, aHead: { value: col() }, aAwn: { value: col() },
      bRoot: { value: col() }, bTip: { value: col() }, bHead: { value: col() }, bAwn: { value: col() },
      thatchCol: { value: col().setRGB(...THATCH, THREE.SRGBColorSpace) },
      spRoot: { value: Array.from({ length: GS_MAX }, col) }, spTip: { value: Array.from({ length: GS_MAX }, col) },
      spHead: { value: Array.from({ length: GS_MAX }, col) }, spAwn: { value: Array.from({ length: GS_MAX }, col) },
      spHeads: { value: new Float32Array(GS_MAX).fill(1) },   // per species (the tile's set, grassSet): this season's palette and whether its heads show
      // the per-plant curing spread and the tuft's volume (SP_CURE_GLSL); all zero (no variation, no tuft) until applyLook
      spCure: { value: Array.from({ length: GS_MAX }, () => new THREE.Vector4()) }, spDRoot: { value: Array.from({ length: GS_MAX }, col) },
      spDTip: { value: Array.from({ length: GS_MAX }, col) }, spDHead: { value: Array.from({ length: GS_MAX }, col) }, spDAwn: { value: Array.from({ length: GS_MAX }, col) },
      tuftVol: { value: new THREE.Vector4() }, tuftBox: { value: new THREE.Vector2(1, 1) },
      spLeaf: { value: new Float32Array(GS_MAX) }, tuftPx: { value: 800 },
      ...atmo,
    };
    const nearMat = new THREE.ShaderMaterial({ vertexShader: NEAR_VERT, fragmentShader: NEAR_FRAG, uniforms: this.uniforms, side: THREE.DoubleSide });
    // Visible distance per tier (indexed by tier; update moves the main tier's with height).
    const nearBands = [[0, NEAR_FADE[1] + 3], [0, CLOSE_FADE[1] + 3]], groundBands = [null, null, [0, GROUND_FADE[1] + 3]];
    this._frustum = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._inv = new THREE.Matrix4(); this._sphere = new THREE.Sphere(); this._pick = [];
    yield 'setup';
    // a tile with tufts (TUFT) draws them in the tussock's place (its meshes and card kind); every other tile the needlegrass tussock
    const annualGeo = buildAnnualClump(), bunchGeo = buildBunchClump(), tussockGeo = this.tuftOn ? buildTuftClump() : buildTussockClump(), oatGeo = buildOatClump();
    yield 'clumps';
    this.geos = [tussockGeo, annualGeo, oatGeo];   // by atlas kind
    // The tussock and wild oat plants (the ones with those cards) have their own clumps and meshes,
    // drawn only out to where they hand over (12 m), so their fuller geometry costs little.
    const cardBands = () => [[0, IMP_IN[1] + IMP_W + 2], [0, IMP_IN[1] + IMP_W + 2]];
    this.sets = {
      annual: this.makeSet(annualGeo, nearMat, this.nearCap, nearBands),
      bunch: this.makeSet(bunchGeo, nearMat, this.nearCap, nearBands),
      tussock: this.makeSet(tussockGeo, nearMat, 30000, cardBands()),
      oat: this.makeSet(oatGeo, nearMat, 30000, cardBands()),
      groundA: this.makeSet(annualGeo, nearMat, this.groundCap, groundBands),
      groundB: this.makeSet(bunchGeo, nearMat, this.groundCap, groundBands),
      groundT: this.makeSet(tussockGeo, nearMat, this.tuftOn ? 30000 : 16, [null, null, [0, IMP_IN[1] + IMP_W + 2]]),   // tufts of ground-tier rank (TUFT)
    };
    // The body tier's two meshes (annual and needlegrass sward clumps), off until a small body is taken. Its
    // band (indexed by tier) is set with the ring's radius; the listener holds this world only weakly, so a world
    // torn down without dispose() is still freed (and the listener drops itself on the next body change).
    const bodyMat = new THREE.ShaderMaterial({ vertexShader: BODY_VERT, fragmentShader: NEAR_FRAG, uniforms: this.uniforms, side: THREE.DoubleSide });
    const bodyBands = () => [null, null, null, [0, 0]];
    this.sets.bodyA = this.makeSet(buildSwardClump(false), bodyMat, BODY_CAP, bodyBands());
    this.sets.bodyB = this.makeSet(buildSwardClump(true), bodyMat, BODY_CAP, bodyBands());
    // The sward sheets (SHEET): one instanced draw of W x H strips, their own material on the card atlas's last row.
    this.bladeGeos = { annual: annualGeo, bunch: bunchGeo };
    const sheetMat = new THREE.ShaderMaterial({ vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG, side: THREE.DoubleSide, alphaToCoverage: true,
      uniforms: { ...this.uniforms, impAtlas: { value: null }, sheetBand: { value: new THREE.Vector4(...SHEET.BAND) }, sheetEl: { value: new THREE.Vector2(...SHEET.EL) }, sheetSize: { value: new THREE.Vector2(SHEET.W, SHEET.H) } } });
    this.sets.sheets = this.makeSet(new THREE.PlaneGeometry(2, 1, 8, 1).translate(0, 0.5, 0), sheetMat, SHEET.CAP, [null, null, null, null, [SHEET.BAND[0] - 2, SHEET.BAND[3] + 5]]);
    this.sets.sheets.mesh.name = 'grassSheets'; this.sheetCache = new Map(); this.sheetLast = null; this.sheetDirty = false;
    this.body = { scale: bodyScale.v, R: 0, rebuild: 1, last: null, dirty: false, active: false, microV: 0, seat: null, stale: null, work: null, wi: 0, reseat: false, cache: new Map(), queue: new Map(),
      kf: new Float32Array(BODY_LN * BODY_LN), sz: new Float32Array(BODY_LN * BODY_LN), bt: new Float32Array(BODY_LN * BODY_LN) };
    const ref = new WeakRef(this);
    const off = onBodyScale(v => { const g = ref.deref(); if (!g || !g.body) { off(); return; } g.body.scale = v; });
    this._offBody = off;
    this.group = new THREE.Group(); this.group.name = 'grass';
    for (const s of Object.values(this.sets)) this.group.add(s.mesh);
    scene.add(this.group);
    yield 'sets';
    shrubLeaves(true); yield 'shrub leaves (manzanita)';
    shrubLeaves(false); yield 'shrub leaves (chamise)';
    shrubLeaves('sprig'); yield 'shrub leaves (fine-leaved shrubs)';
    // Chaparral's closed shrub canopy (shrubfield.js).
    this.shrubs = ShrubField(tile, this.ground, this.uniforms);
    yield 'ShrubField';
    // The cards: annual tufts, needlegrass tussocks and wild oats. Each card kind's bake box (R, H) at
    // unit plant scale, from its clump's geometry: a plant's card is this box times its own scale. LOD
    // as the old fields: tufts thin from ~120 m to 40%, tussocks and oats past 30-34 m (survivors grow).
    this.box = this.geos.map(clumpBox);
    if (this.tuftOn) this.uniforms.tuftHand.value.set(CARD_RK * this.box[0].R / TUFT_REF_R, 1 / TUFT_REF_R);
    // the tuft as a porous volume (TUFT_SIGMA's block): its envelope and extinction from the clump; w (its dead share) by date
    if (this.tuftOn) {
      this.tuftEnv = tuftEnvelope(tussockGeo);
      this.uniforms.tuftVol.value.set(this.tuftEnv.R, this.tuftEnv.H, this.tuftEnv.k, this.uniforms.tuftVol.value.w);
      this.uniforms.tuftBox.value.set(this.box[0].R, this.box[0].H);
    }
    this.impKinds = [];
    const card = (role, kind, type, cfg) => {
      const f = new ClumpField(tile, this.ground, this.uniforms, {
        cellAny: (i, j) => this.cellAny(i, j), cellList: (i, j) => this.cardCell(i, j, role, kind), now: 60, roadsMax: 140, ...cfg,
        shader: { vertexShader: IMP_VERT, fragmentShader: IMP_FRAG,
          uniforms: { ...this.uniforms, impAtlas: { value: null }, impKind: { value: new THREE.Vector2(kind, type) }, cardBand: { value: new THREE.Vector4(...cfg.band) },
            bandW: { value: role === ROLE.tuft ? TUFT_W : IMP_W } } },
      });
      this.impKinds.push(f); return f;
    };
    this.tufts = card(ROLE.tuft, 1, 0, { name: 'grasstufts', cap: 40000, D0: 120, KMIN: 0.4, band: [...MID_IN, MID_END - 35, MID_END] }); yield 'tufts';
    this.clumps = card(ROLE.tussock, 0, 1, { name: 'grassclumps', cap: 60000, D0: 34, KMIN: 0.14, band: [...IMP_IN, 185, 225] }); yield 'clumpField';
    // A tile with tufts (TUFT): its cards' density LOD floor in proportion to the tufts per m^2 against the tussocks' this LOD
    // was tuned for (R_TUS x P_TOTAL, 3 per m^2): KMIN x q, not under 0.08 (a far survivor grows at most 3.5x; at 0.03 the far
    // tufts on a slope read as straw bales); D0 stays 34 m (scaled down too, the grown cards showed from 20 m on).
    if (this.tuftOn) {
      const q = Math.min(1, R_TUS * P_TOTAL / this.tuftDensity()), cf = this.clumps.cfg;
      cf.KMIN = Math.max(0.14 * q, 0.08); this.clumps.uniforms.kParams.value.set(cf.D0, cf.KMIN);
      // and its cap by 1 / q (at most 3x): ClumpField keeps a whole 30 m cell at its nearest point's density, so the cells
      // around the camera hold 1 / q times the cards they did and filled the cap within ~45 m, dropping every card beyond
      this.clumps.setCap(Math.round(60000 * Math.min(3, 1 / q)));
    }
    this.stalks = card(ROLE.oat, 2, 0, { name: 'grassstalks', cap: 30000, D0: 30, KMIN: 0.14, band: [...IMP_IN, 200, 240] }); yield 'stalks';
    this.group.add(this.shrubs.mesh, this.tufts.mesh, this.clumps.mesh, this.stalks.mesh);
    // The atlas is baked with the main renderer, which this class is not handed: a never-drawn mesh
    // in the group records it when the scene renders, and update bakes on the next frame.
    const hook = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    hook.geometry.setDrawRange(0, 0); hook.frustumCulled = false;
    hook.onBeforeRender = r => { this.renderer = r; };
    this.group.add(hook);
    this.bakeKey = '';
    yield 'hook';
    // Sward shells for the 8-60 m band (grassShells.js), at the density the clumps are placed with.
    this.shells = new GrassShells(tile, this.ground, (x, n) => this.swardDensity(x, n), {});
    this.group.add(this.shells.mesh);
    this.mesh = this.tufts.mesh;   // kept for debugging handles that used the old single mesh
  }
  // Instances placed (staged) and drawn this frame, per LOD.
  get counts() {
    const s = this.sets;
    return { nearPlaced: s.annual.staged + s.bunch.staged + s.tussock.staged + s.oat.staged + s.groundA.staged + s.groundB.staged + s.groundT.staged,
      nearDrawn: s.annual.n + s.bunch.n + s.tussock.n + s.oat.n + s.groundA.n + s.groundB.n + s.groundT.n,
      annualDrawn: s.annual.n + s.oat.n + s.groundA.n, bunchDrawn: s.bunch.n + s.tussock.n + s.groundB.n + s.groundT.n, cardBladesDrawn: s.tussock.n + s.oat.n + s.groundT.n,
      groundDrawn: s.groundA.n + s.groundB.n, bodyPlaced: s.bodyA.staged + s.bodyB.staged, bodyDrawn: s.bodyA.n + s.bodyB.n,
      bodyR: this.body?.active ? this.body.R : 0, midDrawn: this.tufts.n, tussockDrawn: this.clumps.n, oatDrawn: this.stalks.n };
  }

  // Bake the card atlas (IMP) from the blade clumps with the main renderer: each row of tiles (one
  // card kind at one elevation, 8 azimuths x 2 geometry variants) into a 4x MSAA strip, copied into
  // its row of the atlas; mipmaps once at the end. Rebaked when the season changes what the blades
  // draw (flowering culms, thatch, leaf length). A few ms.
  bake(renderer) {
    const T = IMP.T;
    this.bakeSetup();
    const prevRT = renderer.getRenderTarget(), prevAuto = renderer.autoClear, prevCol = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    this.atlas.texture.generateMipmaps = false;
    for (let kind = 0; kind < IMP.KINDS; kind++) for (let r = 0; r < IMP.EL; r++) {
      const box = this.box[kind];
      this.bakeMeshes.forEach((m, c) => {
        const mu = m.material.uniforms, v = Math.floor(c / IMP.AZ);
        m.geometry = this.geos[kind];
        mu.bSeed.value = v === 0 ? 0.25 : 0.75; mu.bType.value = kind === 0 ? 1 : 0; mu.bTuft.value = kind === 0 && this.tuftOn ? 1 : 0;
        mu.bView.value.set(r * IMP.EL_STEP, (c % IMP.AZ) * Math.PI / 4); mu.bBox.value.set(box.R, box.H, c);
      });
      renderer.autoClear = true; renderer.setRenderTarget(this.strip); renderer.render(this.bakeScene, this.bakeCam);
      this.atlas.viewport.set(0, (kind * IMP.EL + r) * T, T * IMP.TX, T);
      renderer.autoClear = false; renderer.setRenderTarget(this.atlas); renderer.render(this.copyScene, this.bakeCam);
    }
    // the sward sheets' strip (SHEET): the plot seen from the side, into the last row
    renderer.autoClear = true; renderer.setRenderTarget(this.strip); renderer.render(this.sheetScene, this.bakeCam);
    this.atlas.viewport.set(0, SHEET.ROW * T, T * IMP.TX, T);
    renderer.autoClear = false; renderer.setRenderTarget(this.atlas); renderer.render(this.copyScene, this.bakeCam);
    this.atlas.viewport.set(0, 0, T * IMP.TX, T * IMP.TY);
    this.atlas.texture.generateMipmaps = true;
    renderer.setRenderTarget(this.atlas); renderer.render(this.emptyScene, this.bakeCam);   // builds the mipmaps
    renderer.setRenderTarget(prevRT); renderer.autoClear = prevAuto; renderer.setClearColor(prevCol, prevA);
  }
  // The bake's targets, scenes and materials, made once (on the first bake, or by precompileBake).
  bakeSetup() {
    if (this.atlas) return;
    const T = IMP.T, u = this.uniforms;
    this.atlas = new THREE.WebGLRenderTarget(T * IMP.TX, T * IMP.TY, { depthBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.strip = new THREE.WebGLRenderTarget(T * IMP.TX, T, { samples: 4, depthBuffer: true });
    this.bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.bakeScene = new THREE.Scene(); this.bakeMeshes = [];
    for (let c = 0; c < IMP.TX; c++) {
      const m = new THREE.Mesh(this.geos[0], new THREE.ShaderMaterial({ vertexShader: BAKE_VERT, fragmentShader: BAKE_FRAG, side: THREE.DoubleSide,
        uniforms: { bSeed: { value: 0 }, bType: { value: 0 }, bTuft: { value: 0 }, bView: { value: new THREE.Vector2() }, bBox: { value: new THREE.Vector3() },
          heads: u.heads, thatch: u.thatch, leafScale: u.leafScale } }));
      m.frustumCulled = false; this.bakeScene.add(m); this.bakeMeshes.push(m);
    }
    const copy = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: COPY_VERT, fragmentShader: COPY_FRAG,
      uniforms: { src: { value: this.strip.texture } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
    copy.frustumCulled = false;
    this.copyScene = new THREE.Scene(); this.copyScene.add(copy); this.emptyScene = new THREE.Scene();
    for (const f of this.impKinds) f.uniforms.impAtlas.value = this.atlas.texture;
    // The sheets' plot (SHEET.PLOT annual and needlegrass clumps over TEXW x 1.2 m at 0.7-1.3 scale, mulberry32: the same
    // plot every load), two instanced meshes drawn from the side into the strip.
    this.sheetScene = new THREE.Scene();
    const rnd = mulberry32(97);
    [[this.bladeGeos.annual, 0, SHEET.PLOT[0]], [this.bladeGeos.bunch, 1, SHEET.PLOT[1]]].forEach(([geo, type, n]) => {
      const g = new THREE.InstancedBufferGeometry(); g.index = geo.index;
      for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
      const inst = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { inst[i * 4] = rnd() * SHEET.TEXW; inst[i * 4 + 1] = rnd() * 1.2; inst[i * 4 + 2] = 0.7 + 0.6 * rnd(); inst[i * 4 + 3] = rnd(); }
      g.setAttribute('sInst', new THREE.InstancedBufferAttribute(inst, 4)); g.instanceCount = n;
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: SHEET_BAKE_VERT, fragmentShader: SHEET_BAKE_FRAG, side: THREE.DoubleSide,
        uniforms: { bType: { value: type }, bSpan: { value: new THREE.Vector2(SHEET.TEXW, SHEET.H) }, heads: u.heads, thatch: u.thatch, leafScale: u.leafScale } }));
      m.frustumCulled = false; this.sheetScene.add(m);
    });
    this.sets.sheets.mesh.material.uniforms.impAtlas.value = this.atlas.texture;
  }
  // The bake's programs compiled ahead (main.js, while the opening screen is up), each with its render target bound,
  // so the first bake does not compile them inside a frame. Returns the compileAsync promises.
  precompileBake(renderer) {
    this.bakeSetup();
    const prev = renderer.getRenderTarget(), out = [];
    renderer.setRenderTarget(this.strip); out.push(renderer.compileAsync(this.bakeScene, this.bakeCam)); out.push(renderer.compileAsync(this.sheetScene, this.bakeCam));
    renderer.setRenderTarget(this.atlas); out.push(renderer.compileAsync(this.copyScene, this.bakeCam));
    renderer.setRenderTarget(prev);
    // the body tier's program too (both its meshes share it), against the screen as it is drawn, so taking a small
    // body does not compile it inside a frame
    const bm = this.sets.bodyA.mesh; bm.visible = true;
    try { out.push(renderer.compileAsync(bm, this.bakeCam, this.scene)); } finally { bm.visible = false; }
    return out;
  }

  // An instanced mesh plus a CPU staging copy of every placed instance, grouped in blocks (one
  // per cell and tier). Each frame only the blocks in view and in their distance band are copied
  // to the GPU buffer: the cost is per instance submitted (every vertex runs, even when the shader
  // throws it away), so drawing the ~1/3 that can be seen is the main saving.
  makeSet(geo, material, cap, bands) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = geo.index;
    for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
    const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE), STRIDE, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buf, 4, 0));
    g.setAttribute('iVar', new THREE.InterleavedBufferAttribute(buf, 4, 4));
    g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.visible = false;
    return { mesh, buf, cap, bands, stage: new Float32Array(cap * STRIDE), blocks: [], staged: 0, n: 0, sig: NaN };
  }

  // Per-cell density (habitat factor x herb cover) and herb cover, sampled bilinearly between
  // cell centres so density and size change smoothly instead of in 30 m squares.
  buildDensityGrid() {
    const hab = this.tile.habitat, can = this.tile.canopy, W = hab.img.width, Hh = hab.img.height;
    this.W = W; this.Hh = Hh; this.dens = new Float32Array(W * Hh); this.herb = new Float32Array(W * Hh);
    const mixRows = this.mixRows = new Map((this.tile.speciesMix?.json?.mixes || []).map(m => [m.index, m]));
    for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
      // herb floored at 0.3 as before: a 0 is more often a data gap (or an oak's shade) than bare dirt
      const k = j * W + i, cls = hab.channel(i, j, 0), hb = HABITAT[cls];
      let h = Math.min(Math.max(can.channel(i, j, 2) / 100, 0.3), 1), d = hb ? hb.dens : 0;
      // A tile that borrows nothing (2026-11-06, iteration 7): its own grasses grow wherever its own mix lists them, at
      // OWN_DENS of the class (a sagebrush steppe is a shrubland class with a bunchgrass understory: none drew there);
      // the classes HABITAT has keep their density. Under a shrub canopy the herb cover is not measured (LANDFIRE's EVC
      // gives a shrub-dominated cell its shrub cover, herb 0), so the floor there is OWN_HERB, not the 0.3 that opened
      // the steppe into bare patches (its description: 40-85 % herb cover between the shrubs).
      if (this.noFallback && OWN_DENS[cls] > d && this.ownGrassAt(i, j)) {
        d = OWN_DENS[cls];
        if (cls === 4) {
          const hc = mixRows.get(this.tile.speciesMix.at(i, j)?.index)?.herb_cover, s = can.channel(i, j, 1) / 100;
          h = Math.min(1, Math.max(h, hc ? (hc[0] + hc[1]) / 2 : OWN_HERB) / Math.max(0.15, 1 - s));
          d = h;
        }
      }
      this.herb[k] = h; this.dens[k] = d ? d * (0.6 + 0.4 * h) : 0;
    }
  }
  // Does cell (i, j)'s own mix row list a grass (a tile that borrows nothing)?
  ownGrassAt(i, j) {
    const row = this.tile.speciesMix?.at(i, j);
    return !!(row?.groundSum && Object.keys(row.ground).some(id => SPECIES[id]?.form === 'grass'));
  }
  sample(grid, x, north) {
    const res = this.tile.habitat.res, u = x / res - 0.5, v = (this.tile.size - north) / res - 0.5;
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, W = this.W, H1 = this.Hh - 1;
    const i0 = Math.min(Math.max(i, 0), W - 1), i1 = Math.min(Math.max(i + 1, 0), W - 1);
    const r0 = Math.min(Math.max(j, 0), H1) * W, r1 = Math.min(Math.max(j + 1, 0), H1) * W;
    return (grid[r0 + i0] * (1 - fx) + grid[r0 + i1] * fx) * (1 - fy) + (grid[r1 + i0] * (1 - fx) + grid[r1 + i1] * fx) * fy;
  }

  // Grass density at a point as the clump placement sees it (habitat x herb cover, bare patches,
  // decayed pavement and its verge, none on ponds or in stream channels), for the shells, tussocks and oats.
  swardDensity(x, n) {
    const dens = this.sample(this.dens, x, n) * zoneGrass(this.tile, x, n);
    if (dens <= 0 || waterAt(this.tile.waterMask, x, n) === 255) return 0;
    const herb = this.sample(this.herb, x, n), thr = 0.28 + 0.14 * (1 - herb), rw = this.tile.roads ? this.tile.roads.at(x, n) : 0;
    return Math.min(dens * smooth(thr - 0.1, thr + 0.1, bareField(x, n)) * (rw > 140 ? 0 : rw > 0 ? 0.5 : 1) * 1.15, 1) * rockKeep(this.tile, x, n);   // thin on outcrops
  }

  // May this cell (or a neighbour, for the bilinear density) hold grass?
  cellAny(i, j) {
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj;
      if (a >= 0 && b >= 0 && a < this.W && b < this.Hh && this.dens[b * this.W + a] > 0) return true;
    }
    return false;
  }
  candidates() { const res = this.tile.habitat.res; return Math.round(res * res * P_TOTAL * (this.tuftOn ? TUFT_F : 1)); }

  // Candidate k of N in cell (i, j): the plant, or false where none grows (density, outcrops, roads,
  // water, bare patches). Fills this._p. A pure function of (i, j, k), so every tier that reads this
  // rank sees the same plant: position, type, size, yaw, seed, and its card (role), if any.
  plantAt(i, j, k, N, annualShare, mix = null) {
    draw(i, j, k);
    const { habitat: hab, size, roads, waterMask: wm } = this.tile, res = hab.res, P = this._p;
    const ux = U[0], uy = U[1], keep = U[2], px = (i + ux) * res, pn = size - (j + uy) * res;
    const d0 = this.sample(this.dens, px, pn), dens = d0 * rockKeep(this.tile, px, pn) * zoneGrass(this.tile, px, pn);   // thin on outcrops, the dry beds and the mud too
    if (keep >= dens) return false;
    // Decayed roads: no grass on the pavement, half density across the verge.
    const rw = roads ? roads.at(px, pn) : 0;
    if (rw > 140 || (rw > 0 && U[8] < 0.5)) return false;
    // None on ponds or in stream channels (the riparian band keeps its grass).
    const wv = wm ? waterAt(wm, px, pn) : 0;
    if (wv === 255) return false;
    // Bare patches, more of them where herb cover is thin, thinning out over a feathered edge; clumps
    // also shorten toward them. The blades keep 40% of their (shorter) clumps in a patch: seen from the
    // chase camera a few metres up, an empty patch (they are often 10-30 m across) read as the grass
    // vanishing around you rather than as thin ground. Those plants carry no card, so the patches
    // still show open from the air (as the shells leave them).
    const herb = this.sample(this.herb, px, pn), bare = bareField(px, pn), thr = 0.28 + 0.14 * (1 - herb);
    const open = smooth(thr - 0.06, thr + 0.06, bare);
    // The tuft rule (TUFT): a tuft where the rank is under the cell's tuft share, at its record's size; nothing else in
    // that slot. The rest are the cell's grasses without a tuft, thinned to their share.
    let m = null;
    if (this.tuftOn) {
      m = mix || this.speciesMix(i, j);
      const r = (k + 0.5) / N;
      if (m.tuftN > 0 && r < m.tuftN * (m.herbMid ?? herb) / (P_TOTAL * TUFT_F * Math.max(d0, 0.05))) {
        if (keep >= dens * open || U[9] < 0.75 * wv / 200) return false;
        const sp = this.pickTuft(m, spDraw(U[7])), T = this.gs[sp].tuft;
        // its size: lognormal about the record's, the mean area kept (TUFT_SIGMA's block), smaller toward a bare patch
        const ln = Math.exp(TUFT_SIGMA * normalZ(U[4]) - TUFT_SIGMA * TUFT_SIGMA), f = 0.75 + 0.25 * smooth(thr, thr + 0.15, bare);
        P.ux = ux; P.uy = uy; P.px = px; P.pn = pn; P.yaw = U[3] * Math.PI * 2; P.sxz = T.w * ln * f * (0.95 + 0.1 * U[5]); P.sy = T.h * Math.sqrt(ln) * f;
        P.seed = U[7]; P.type = 1; P.role = ROLE.tussock; P.sp = sp;
        return true;
      }
      if (((U[3] * 7717.31) % 1) >= (1 - m.tuftFrac) / TUFT_F) return false;
      if (m.tuftN > 0) annualShare = m.annualN;
    }
    if (keep >= dens * (0.4 + 0.6 * open)) return false;
    const type = U[6] < bunchP(annualShare, px, pn) ? 1 : 0;
    const s = (0.75 + 0.5 * U[4]) * (0.7 + 0.45 * herb) * (0.6 + 0.4 * smooth(thr, thr + 0.15, bare));
    // The card: tussocks and oats thin out toward a creek (75% and 85% gone at the centreline).
    const r = (k + 0.5) / N; let role = ROLE.none;
    if (keep < dens * open) {
      if (type === 1) { if (r < R_TUS && U[9] >= 0.75 * wv / 200) role = ROLE.tussock; }
      else if (r < R_TUFT) role = ROLE.tuft;
      else if (r < R_TUFT + OAT_K * oatStand(px, pn) && rw <= 120 && U[9] >= 0.85 * wv / 200 && this.oatsIn(mix || this.speciesMix(i, j))) role = ROLE.oat;
    }
    // A needlegrass with a card is a mature tussock, a little larger than the young bunches around it.
    const big = role === ROLE.tussock ? 1.2 : 1;
    // The species: the wild oat for an oat stand, else drawn from the cell's mix of this type (this.gs), at its own size.
    const sp = role === ROLE.oat ? this.gs.oat : this.pickSpecies(mix || this.speciesMix(i, j), type, spDraw(U[7]), m?.tuftN > 0), G = this.gs[sp];
    P.ux = ux; P.uy = uy; P.px = px; P.pn = pn; P.yaw = U[3] * Math.PI * 2; P.sxz = s * (0.85 + 0.3 * U[5]) * big * (G ? G.width : 1); P.sy = s * big * (G ? G.height : 1);
    P.seed = U[7]; P.type = type; P.role = role; P.sp = sp;
    return true;
  }
  // A former reservoir or stock-pond bed (species mix row rewilded_meadow) is a wet meadow: perennial
  // bunchgrass more than annuals.
  // On a tile that borrows nothing (noFallback) the annual share is its own grasses': the annual-type share of the
  // cell's mix (0 for the generic tufted grass, the Serengeti's red oat grass, any perennial bunchgrass).
  annualAt(i, j) {
    if (this.noFallback) return this.speciesMix(i, j).annual;
    if (this.tile.rewild && this.tile.speciesMix?.at(i, j)?.rule === 'rewilded_meadow') return WET_MEADOW_ANNUAL;
    const hb = HABITAT[this.tile.habitat.channel(i, j, 0)]; return hb ? hb.annual : 0.6;
  }
  // Wild oat stands (ROLE.oat) only where the cell's mix holds the wild oat, on a tile that borrows nothing; elsewhere
  // as before (the class weights hold it in every class with grass).
  oatsIn(m) { return !this.noFallback || m.w[this.gs.oat] > 0; }
  // The grass species of cell (i, j) by type (this.gs, the tile's set): { w: weight per species, cum: [[k, cumulative]] per type },
  // from the cell's species mix row (its ground weights, the grasses among them), else the records' own habitat class
  // weights (GS_DEFAULT); cached per row.
  speciesMix(i, j) {
    const row = this.tile.speciesMix?.at(i, j), key = row ? row.index : -this.tile.habitat.channel(i, j, 0);
    let m = this.mixCache.get(key); if (m) return m;
    const GS = this.gs, w = new Float64Array(GS.length), cls = CLASS_NAME[this.tile.habitat.channel(i, j, 0)];
    const own = row?.groundSum && Object.keys(row.ground).some(id => SPECIES[id]?.form === 'grass');
    for (const s of GS) w[s.k] = own ? row.ground[s.id] || 0 : this.noFallback ? 0 : s.classes[cls] || 0;
    if (this.noFallback && !own) w[GS.generic] = 1;   // no grass of its own: the generic tufted grass, not California's
    const cum = [[], []];
    for (const s of GS) if (w[s.k] > 0) cum[s.type].push([s.k, w[s.k]]);
    const tot = cum.map(c => c.reduce((a, e) => a + e[1], 0));
    // the tuft rule (TUFT): the tufts per m^2 per unit herb cover (each tufted species' share of the ground layer over its
    // tuft's area), the tufts' species by that, the tufted share of the cell's grasses, and the rest's own cum and annual share
    let tuftN = 0, tuftCum = [], tuftW = 0, gW = 0, cumN = [[], []];
    if (own && this.tuftOn) {
      for (const s of GS) {
        const x = w[s.k]; if (!(x > 0)) continue; gW += x;
        if (s.tuft) { const per = x / (Math.PI * s.tuft.w * s.tuft.w / 4); tuftN += per; tuftCum.push([s.k, per]); tuftW += x; }
        else cumN[s.type].push([s.k, x]);
      }
      let acc = 0; for (const e of tuftCum) { acc += e[1] / (tuftN || 1); e[1] = acc; }
    }
    const totN = cumN.map(c => c.reduce((a, e) => a + e[1], 0));
    for (const c of [...cum, ...cumN]) { const t = c.reduce((a, e) => a + e[1], 0) || 1; let acc = 0; for (const e of c) { acc += e[1] / t; e[1] = acc; } }
    const hc = row && this.mixRows?.get(row.index)?.herb_cover;
    m = { w, cum, annual: tot[0] + tot[1] > 0 ? tot[0] / (tot[0] + tot[1]) : 0,
      tuftN, tuftCum, tuftFrac: gW ? tuftW / gW : 0, herbMid: hc ? (hc[0] + hc[1]) / 2 : null, cumN, annualN: totN[0] + totN[1] > 0 ? totN[0] / (totN[0] + totN[1]) : 0 };
    this.mixCache.set(key, m); return m;
  }
  // A type the cell's mix has no species of: on a tile that borrows nothing, its other type's species (annualAt gives
  // it none of that type, so this is only the body tier's and the cards' edge cases); else the library's first of the type.
  pickSpecies(m, type, r, untufted = false) {
    const cs = untufted && (m.cumN[0].length || m.cumN[1].length) ? m.cumN : m.cum;   // a tuft tile's plants without a tuft: those species only
    let c = cs[type]; if (!c.length && this.noFallback) c = cs[1 - type];
    for (let q = 0; q < c.length; q++) if (r <= c[q][1]) return c[q][0];
    return c.length ? c[c.length - 1][0] : this.noFallback ? this.gs.generic : this.gs.fallback[type];
  }
  // The tile's tufts per m^2 where they grow (TUFT): the mean over its rows with tufts, by cells, of herb x the tufted species'
  // share / area (speciesMix's tuftN at the row's herb cover, else OWN_HERB).
  tuftDensity() {
    const sm = this.tile.speciesMix; let n = 0, c = 0;
    for (const mx of sm?.json?.mixes || []) {
      const row = sm.rows?.[mx.index]; if (!row?.groundSum) continue;
      let per = 0; for (const s of this.gs) if (s.tuft && row.ground[s.id] > 0) per += row.ground[s.id] / (Math.PI * s.tuft.w * s.tuft.w / 4);
      if (!(per > 0)) continue;
      const h = mx.herb_cover ? (mx.herb_cover[0] + mx.herb_cover[1]) / 2 : OWN_HERB, w = mx.cells || 1;
      n += w * h * per; c += w;
    }
    return c ? n / c : 1;
  }
  // A tuft's species (TUFT): drawn by each tufted species' share over its tuft's area, so each covers its share.
  pickTuft(m, r) {
    const c = m.tuftCum; for (let q = 0; q < c.length; q++) if (r <= c[q][1]) return c[q][0];
    return c[c.length - 1][0];
  }
  // The grass at a point, for the field guide and the needs (identify.js, needs.js): the leading species of the type the
  // drifts give there, and every species the cell's mix holds; null where no grass grows.
  speciesAt(x, north) {
    const hab = this.tile.habitat, [i, j] = hab.cellOf(x, north);
    if (i < 0 || j < 0 || i >= this.W || j >= this.Hh || !this.cellAny(i, j) || this.sample(this.dens, x, north) <= 0) return null;
    const share = this.annualAt(i, j), bunch = bunchP(share, x, north), type = bunch > 0.5 ? 1 : 0, m = this.speciesMix(i, j);
    const GS = this.gs; let best = -1, bw = 0; for (const s of GS) if (s.type === type && m.w[s.k] > bw) { bw = m.w[s.k]; best = s.k; }
    if (best < 0) for (const s of GS) if (m.w[s.k] > bw) { bw = m.w[s.k]; best = s.k; }
    if (best < 0) return null;
    return { id: GS[best].id, type, bunch, ids: GS.filter(s => m.w[s.k] > 0).map(s => s.id) };
  }

  // Instances of one cell for one blade layer (its rank range), generated once and cached, sorted into
  // groups by mesh (annual, bunch) and by L.sub-metre block, each with a bounding sphere.
  cellData(i, j, layer) {
    const key = j * this.W + i, cache = this.cache[layer], L = LAYERS[layer];
    let groups = cache.get(key);
    if (groups) return groups;
    const ns = Math.max(1, Math.round(this.tile.habitat.res / L.sub)), nb = ns * ns;
    const out = Array.from({ length: 4 * nb }, () => []);   // by mesh (annual, bunch, tussock, oat), then block
    if (this.cellAny(i, j)) {
      const N = this.candidates(), k1 = Math.round(N * L.r[1]), share = this.annualAt(i, j), P = this._p, mix = this.speciesMix(i, j);
      for (let k = Math.round(N * L.r[0]); k < k1; k++) {
        if (!this.plantAt(i, j, k, N, share, mix)) continue;
        const blk = Math.min(Math.floor(P.uy * ns), ns - 1) * ns + Math.min(Math.floor(P.ux * ns), ns - 1);
        const mesh = P.role === ROLE.tussock ? 2 : P.role === ROLE.oat ? 3 : P.type;
        out[mesh * nb + blk].push(P.px, this.ground(P.px, P.pn), -P.pn, P.yaw, P.sxz, P.sy, P.seed, P.type + 2 * L.tier + 8 * P.role + 64 * P.sp);
      }
    }
    groups = [];
    out.forEach((a, g) => {
      if (!a.length) return;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, sy = 0;
      for (let o = 0; o < a.length; o += STRIDE) {
        x0 = Math.min(x0, a[o]); x1 = Math.max(x1, a[o]); y0 = Math.min(y0, a[o + 1]); y1 = Math.max(y1, a[o + 1]);
        z0 = Math.min(z0, a[o + 2]); z1 = Math.max(z1, a[o + 2]); sy = Math.max(sy, a[o + 5]);
      }
      const h = 1.7 * sy + 0.3;   // grass height above the highest root (wild oat culms reach 1.5 x sy; sy carries the species' height)
      groups.push({ mesh: Math.floor(g / nb), tier: L.tier, data: new Float32Array(a), x: (x0 + x1) / 2, y: (y0 + y1 + h) / 2, z: (z0 + z1) / 2,
        r: Math.hypot((x1 - x0) / 2 + 0.6, (y1 - y0 + h) / 2, (z1 - z0) / 2 + 0.6) });
    });
    if (cache.size > 400) cache.clear();   // bounded at a few tens of MB
    cache.set(key, groups);
    return groups;
  }

  // One card field's instances in a cell (ClumpField layout, in rank order): the plants of that role,
  // read from the same candidates as the blades, so each card is its plant's blade clump.
  cardCell(i, j, role, kind) {
    const out = [];
    if (!this.cellAny(i, j)) return out;
    const N = this.candidates(), share = this.annualAt(i, j), P = this._p, box = this.box[kind], code = [0, KIND.annual, KIND.bunch, KIND.stalk][role], mix = this.speciesMix(i, j);
    let k1 = Math.ceil(N * (role === ROLE.tussock ? R_TUS : role === ROLE.tuft ? R_TUFT : R_OAT_END));
    // a tile with tufts (TUFT): the cell's tufts run to its tuft rank (at the lowest density in the cell's neighbourhood)
    if (role === ROLE.tussock && this.tuftOn && mix.tuftN > 0) {
      let dmin = Infinity; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = Math.min(Math.max(i + di, 0), this.W - 1), b = Math.min(Math.max(j + dj, 0), this.Hh - 1); if (this.dens[b * this.W + a] > 0) dmin = Math.min(dmin, this.dens[b * this.W + a]); }
      const herbMax = mix.herbMid ?? 1;
      k1 = Math.max(k1, Math.ceil(N * Math.min(1, mix.tuftN * herbMax / (P_TOTAL * TUFT_F * Math.max(dmin, 0.05)))));
    }
    const k0 = role === ROLE.oat ? Math.floor(N * R_TUFT) : 0;
    for (let k = k0; k < k1; k++) {
      if (!this.plantAt(i, j, k, N, share, mix) || P.role !== role) continue;
      out.push(P.px, this.ground(P.px, P.pn), -P.pn, CARD_RK * box.R * P.sxz, CARD_HK * box.H * P.sy, P.seed, code + 8 * P.sp + 0.999 * P.yaw / (Math.PI * 2), 0);
    }
    return out;
  }

  // ---- the body tier ----------------------------------------------------------------------------
  // One 2 m cell of the body tier: its clumps by type (annual, needlegrass), each a Float32Array in rank order (so
  // any prefix is an even subsample), and the cell's bounding sphere. The plant rules are read at a 0.5 m lattice
  // (5 x 5 points) and interpolated: density x outcrops x roads (none on the pavement, half on the verge) x water x
  // the bare patches (a fifth of the sward in them, so they read as open ground), the size factor of herb cover and
  // bare ground, and the needlegrass share with its drifts, all as plantAt takes them. Made once and cached.
  bodyCellData(ci, cj) {
    const B = this.body, key = cj * 100000 + ci;
    let c = B.cache.get(key);
    if (c) return c;
    const tile = this.tile, size = tile.size, res = tile.habitat.res, x0 = ci * BODY_CELL, n0 = cj * BODY_CELL, h = BODY_CELL / 2;
    c = { a: EMPTY, b: EMPTY, x: x0 + h, y: 0, z: -(n0 + h), r: 0 };
    const hi = Math.floor((x0 + h) / res), hj = Math.floor((size - n0 - h) / res);
    if (x0 >= 0 && n0 >= 0 && x0 < size && n0 < size && this.cellAny(hi, hj)) {
      const LN = BODY_LN, st = BODY_CELL / (LN - 1), kf = B.kf, sz = B.sz, bt = B.bt, wm = tile.waterMask, roads = tile.roads;
      const ci0 = Math.min(Math.max(hi, 0), this.W - 1), cj0 = Math.min(Math.max(hj, 0), this.Hh - 1);
      const share = this.annualAt(ci0, cj0), mix = this.speciesMix(ci0, cj0);
      let any = 0;
      for (let b = 0; b < LN; b++) for (let a = 0; a < LN; a++) {
        const x = x0 + a * st, n = n0 + b * st, o = b * LN + a;
        const dens = this.sample(this.dens, x, n) * rockKeep(tile, x, n) * zoneGrass(tile, x, n), rw = roads ? roads.at(x, n) : 0;
        const herb = this.sample(this.herb, x, n), bare = bareField(x, n), thr = 0.28 + 0.14 * (1 - herb);
        const wet = wm && waterAt(wm, x, n) === 255;
        kf[o] = dens <= 0 || wet || rw > 140 ? 0 : dens * (rw > 0 ? 0.5 : 1) * (0.2 + 0.8 * smooth(thr - 0.06, thr + 0.06, bare));
        sz[o] = (0.7 + 0.45 * herb) * (0.6 + 0.4 * smooth(thr, thr + 0.15, bare));
        bt[o] = bunchP(share, x, n);
        any = Math.max(any, kf[o]);
      }
      if (any > 0) {
        const G = BODY_G, sp = BODY_CELL / G, lists = [[], []];
        let o = 0, tx = 0, ty = 0, y0 = Infinity, y1 = -Infinity;
        const bil = A => (A[o] * (1 - tx) + A[o + 1] * tx) * (1 - ty) + (A[o + LN] * (1 - tx) + A[o + LN + 1] * tx) * ty;
        for (let gb = 0; gb < G; gb++) for (let ga = 0; ga < G; ga++) {
          bodyDraw(ci * G + ga, cj * G + gb);
          const lx = (ga + UB[0]) * sp, ln = (gb + UB[1]) * sp, fx = lx / st, fy = ln / st;
          const ia = Math.min(Math.floor(fx), LN - 2), ib = Math.min(Math.floor(fy), LN - 2);
          o = ib * LN + ia; tx = fx - ia; ty = fy - ib;
          if (UB[2] >= bil(kf)) continue;
          const x = x0 + lx, n = n0 + ln, type = UB[3] < bil(bt) ? 1 : 0, sc = (0.75 + 0.5 * UB[4]) * bil(sz), y = this.ground(x, n);
          const spk = this.pickSpecies(mix, type, spDraw(UB[7])), GS = this.gs[spk];   // the species, at its own size (G and sp are the lattice's)
          y0 = Math.min(y0, y); y1 = Math.max(y1, y);
          lists[type].push(UB[8], x, y, -n, UB[5] * Math.PI * 2, sc * (0.85 + 0.3 * UB[6]) * (GS ? GS.width : 1), sc * (GS ? GS.height : 1), UB[7], type + 2 * BODY_TIER + 64 * spk);
        }
        const sorted = L => {
          const m = L.length / 9, idx = Array.from({ length: m }, (_, k) => k), out = new Float32Array(m * STRIDE);
          idx.sort((u, v) => L[u * 9] - L[v * 9]);
          for (let k = 0; k < m; k++) for (let q = 0; q < STRIDE; q++) out[k * STRIDE + q] = L[idx[k] * 9 + 1 + q];
          return out;
        };
        c.a = sorted(lists[0]); c.b = sorted(lists[1]);
        for (const A of [c.a, c.b]) { const m = A.length / STRIDE, ys = A.base = new Float32Array(m); for (let k = 0; k < m; k++) ys[k] = A[k * STRIDE + 1]; }
        if (y1 >= y0) { c.y = (y0 + y1) / 2 + 0.15; c.r = Math.hypot(h + 0.3, (y1 - y0) / 2 + 0.35, h + 0.3); }
      }
    }
    if (B.cache.size > 400) {   // a few MB; drop the cells far from the ring first
      const lp = B.last;
      for (const [k, v] of B.cache) if (!lp || Math.hypot(v.x - lp[0], v.z + lp[1]) > 3 * (B.R + B.rebuild) + 4) B.cache.delete(k);
      if (B.cache.size > 400) B.cache.clear();
    }
    B.cache.set(key, c);
    return c;
  }

  // Stage the body ring around (x, north): every 2 m cell out to the ring plus a refill's travel, nearest first,
  // each cell's rank-order prefix at the ring's staging fraction (BODY_CAP over the ring's candidate count, fixed
  // per radius so the density never shifts as cells arrive). Cells within half the radius are made at once if
  // missing (a few, on taking the body); the rest are queued (updateBody drains them).
  bodyFill(x, north) {
    const B = this.body, S = this.sets, tA = S.bodyA, tB = S.bodyB, place = B.R + B.rebuild + 0.75, h = BODY_CELL / 2;
    for (const t of [tA, tB]) { t.staged = 0; t.blocks.length = 0; t.sig = NaN; }
    B.queue.clear();
    const frac = Math.min(1, BODY_CAP / (Math.PI * place * place * (BODY_G / BODY_CELL) ** 2)) * (B.thin || 1);
    const i0 = Math.floor((x - place) / BODY_CELL), i1 = Math.floor((x + place) / BODY_CELL);
    const j0 = Math.floor((north - place) / BODY_CELL), j1 = Math.floor((north + place) / BODY_CELL), cells = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot((i + 0.5) * BODY_CELL - x, (j + 0.5) * BODY_CELL - north);
      if (d - h * 1.42 <= place) cells.push([d, i, j]);
    }
    cells.sort((a, b) => a[0] - b[0]);
    for (const [d, i, j] of cells) {
      const key = j * 100000 + i;
      if (!B.cache.has(key) && d - h * 1.42 > 0.5 * B.R) { B.queue.set(key, [i, j]); continue; }
      const c = this.bodyCellData(i, j);
      for (const [t, arr] of [[tA, c.a], [tB, c.b]]) {
        const n = Math.round(arr.length / STRIDE * frac);
        if (!n || t.staged + n > t.cap) continue;
        t.stage.set(arr.subarray(0, n * STRIDE), t.staged * STRIDE);
        t.blocks.push({ x: c.x, y: c.y, z: c.z, r: c.r, tier: BODY_TIER, start: t.staged, count: n, src: arr });
        t.staged += n;
      }
    }
    B.reseat = true;
  }
  // Under the body the ground is terrain.js's micro patch (a few cm of relief over the fine mesh, Heightfield.micro):
  // the roots inside its square are re-seated on its surface as drawn, so no blade stands in the air over a hollow or
  // grows out of a bump. The seated heights are written into the cell's own arrays (each keeps its ground heights in
  // .base and the patch version it was seated at in .sv), so a refill copies them as they are. When the patch moves
  // or rebuilds (its version) the blocks under the new square are re-seated and those only under the old one put back
  // on the ground, nearest first, under `budget` ms a frame (a block, ~700 roots, at a time): the relief is anchored to
  // the world, so a block still waiting is off only in the patch's eased rim. A reseat (after a refill) only seats
  // the cells not yet seated at this version, and puts back any cell seated before that is now off the patch.
  bodySeat(budget) {
    const B = this.body, M = this.tile.heights.micro, v = M ? M.version : 0;
    const hit = (k, R) => R && !(k.x + k.r < R.x0 || k.x - k.r > R.x1 || -k.z + k.r < R.n0 || -k.z - k.r > R.n1);
    if (v !== B.microV || B.reseat) {
      if (B.seat) { const o = B.stale, q = B.seat; B.stale = o ? { x0: Math.min(o.x0, q.x0), x1: Math.max(o.x1, q.x1), n0: Math.min(o.n0, q.n0), n1: Math.max(o.n1, q.n1) } : { ...q }; }
      B.microV = v; B.reseat = false; B.seat = M ? { x0: M.x0, x1: M.x1, n0: M.n0, n1: M.n1 } : null;
      const work = [], lp = B.last || [0, 0];
      for (const t of [this.sets.bodyA, this.sets.bodyB]) for (const k of t.blocks) if (hit(k, B.seat) || hit(k, B.stale) || (k.src.sv | 0) !== 0) work.push([Math.hypot(k.x - lp[0], k.z + lp[1]), t, k]);
      B.work = work.sort((a, b) => a[0] - b[0]); B.wi = 0;
    }
    if (!B.work) return;
    const t0 = performance.now(), R = B.seat;
    while (B.wi < B.work.length) {
      const [, t, k] = B.work[B.wi++], src = k.src, ys = src.base, inR = hit(k, R);
      if (inR ? src.sv !== v || src.sn < k.count : (src.sv | 0) !== 0) {
        const m = inR ? k.count : src.sn | 0;
        for (let q = 0; q < m; q++) {
          const o = q * STRIDE, x = src[o], n = -src[o + 2];
          src[o + 1] = inR && x > R.x0 && x < R.x1 && n > R.n0 && n < R.n1 ? M.ground(x, n) : ys[q];
        }
        src.sv = inR ? v : 0; src.sn = inR ? m : 0;
      }
      t.stage.set(src.subarray(0, k.count * STRIDE), k.start * STRIDE); t.sig = NaN;
      if (performance.now() - t0 > budget) break;
    }
    if (B.wi >= B.work.length) { B.work = null; B.stale = null; }
  }

  // The body ring each frame: on below BODY_MAX scale while the camera is near the ground; its radius from the
  // scale; refilled when the camera has moved a fifth of the radius, or when queued cells have been made (under
  // 1 ms of them a frame); then the roots under the micro patch re-seated in what is left of ~1.5 ms. Off, it
  // stages nothing and its meshes stay hidden: a deer's frame is untouched.
  updateBody(cp, north, agl) {
    const B = this.body, S = this.sets;
    const big = B.scale >= BODY_MAX, R = big ? BODY_BIG_R : bodyRadius(B.scale), thin = big ? BODY_BIG_THIN : 1;
    const on = this.bodyOn !== false && agl < Math.max(3, 0.5 * R);   // bodyOn: false for A/B timing
    if (!on) {
      if (B.active) {
        B.active = false; B.last = null; B.queue.clear(); B.work = null;
        for (const t of [S.bodyA, S.bodyB]) { t.staged = t.n = 0; t.blocks.length = 0; t.sig = NaN; t.mesh.geometry.instanceCount = 0; }
      }
      S.bodyA.mesh.visible = S.bodyB.mesh.visible = false;
      return;
    }
    B.active = true;
    if (R !== B.R || thin !== B.thin) {
      B.R = R; B.thin = thin; B.rebuild = Math.max(0.4, 0.2 * R); B.last = null;
      this.uniforms.bodyFade.value.set(0.75 * R, R);
      S.bodyA.bands[BODY_TIER] = [0, R + 2]; S.bodyB.bands[BODY_TIER] = [0, R + 2];
    }
    const t0 = performance.now();
    if (B.queue.size) {
      for (const [k, [i, j]] of B.queue) {
        B.queue.delete(k);
        if (B.cache.has(k)) continue;
        this.bodyCellData(i, j); B.dirty = true;
        if (performance.now() - t0 > 1) break;
      }
    }
    const move = !B.last || Math.hypot(cp.x - B.last[0], north - B.last[1]) > B.rebuild;
    if (move || B.dirty) {
      if (move) B.last = [cp.x, north];
      B.dirty = false;
      this.bodyFill(B.last[0], B.last[1]);
    }
    // the micro patch's re-seat takes what is left of ~1.5 ms after the cells and the refill (none if they used it)
    const left = Math.min(0.75, 1.5 - (performance.now() - t0));
    if (left > 0 && (B.reseat || B.work || (this.tile.heights.micro?.version ?? 0) !== B.microV)) this.bodySeat(left);
    S.bodyA.mesh.visible = S.bodyA.staged > 0; S.bodyB.mesh.visible = S.bodyB.staged > 0;
  }

  // Let go of what the body tier holds and unhook its body-scale listener. The meshes stay in the group, so the
  // world's GPU sweep (main.js disposeGpu) frees their geometry and material with the rest of the grass; disposing
  // them here as well is harmless (three's dispose is idempotent).
  dispose() {
    this._offBody?.(); this._offBody = null;
    if (this.body) { this.body.cache.clear(); this.body.queue.clear(); this.body = null; }
    for (const k of ['bodyA', 'bodyB']) {
      const set = this.sets?.[k]; if (!set) continue;
      set.mesh.visible = false; set.mesh.geometry.dispose(); set.stage = EMPTY; set.blocks.length = 0; set.staged = set.n = 0;
    }
    this.sets?.bodyA?.mesh.material.dispose();
  }

  // ---- the sward sheets ---------------------------------------------------------------------------------------
  // One 10 m block of sheets: a sheet per 2 m cell of the world grid, jittered by the cell's hash (a pure function of the
  // cell), where the sward density is over 0.15, with the ground's gradient under it. Cached; null where the block is empty.
  sheetBlock(bi, bj) {
    const key = bj * 100000 + bi, S = SHEET; let b = this.sheetCache.get(key);
    if (b !== undefined) return b;
    const n = S.BLOCK / S.SPACING, size = this.tile.size, a = [];
    let y0 = Infinity, y1 = -Infinity;
    for (let cj = 0; cj < n; cj++) for (let ci = 0; ci < n; ci++) {
      const gi = bi * n + ci, gj = bj * n + cj;
      const px = (gi + 0.1 + 0.8 * hash2(gi, gj, 71)) * S.SPACING, pn = (gj + 0.1 + 0.8 * hash2(gi, gj, 72)) * S.SPACING;
      if (px < 1 || pn < 1 || px > size - 1 || pn > size - 1) continue;
      const dens = this.swardDensity(px, pn); if (dens < 0.15) continue;
      if (this.tuftOn) { const [ci, cj] = this.tile.habitat.cellOf(px, pn), m = this.speciesMix(ci, cj); if (m.tuftN > 0 && hash2(gi, gj, 75) >= 1 - m.tuftFrac) continue; }   // the tuft rule: sheets for the untufted share only
      const y = this.ground(px, pn), gx = (this.ground(px + 1, pn) - this.ground(px - 1, pn)) / 2, gn = (this.ground(px, pn + 1) - this.ground(px, pn - 1)) / 2;
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      a.push(px, y, -pn, hash2(gi, gj, 73), dens, gx, -gn, hash2(gi, gj, 74));
    }
    b = a.length ? { data: new Float32Array(a), x: (bi + 0.5) * S.BLOCK, y: (y0 + y1) / 2 + 0.4, z: -(bj + 0.5) * S.BLOCK, r: Math.hypot(S.BLOCK * 0.71 + 2, (y1 - y0) / 2 + 0.8) } : null;
    if (this.sheetCache.size > 800) this.sheetCache.clear();
    this.sheetCache.set(key, b);
    return b;
  }
  // Stage the sheets around (x, north) out to SHEET.PLACE, nearest block first; blocks not yet made are made under `budget`
  // ms, the rest left for the next frame (sheetDirty).
  sheetFill(x, north, budget = 2) {
    const t = this.sets.sheets, S = SHEET, place = S.PLACE, t0 = performance.now();
    t.staged = 0; t.blocks.length = 0; t.sig = NaN; this.sheetDirty = false;
    const i0 = Math.floor((x - place) / S.BLOCK), i1 = Math.floor((x + place) / S.BLOCK), j0 = Math.floor((north - place) / S.BLOCK), j1 = Math.floor((north + place) / S.BLOCK), blocks = [];
    for (let bj = j0; bj <= j1; bj++) for (let bi = i0; bi <= i1; bi++) {
      const d = Math.hypot((bi + 0.5) * S.BLOCK - x, (bj + 0.5) * S.BLOCK - north);
      if (d - S.BLOCK * 0.71 <= place) blocks.push([d, bi, bj]);
    }
    blocks.sort((p, q) => p[0] - q[0]);
    for (const [, bi, bj] of blocks) {
      const key = bj * 100000 + bi;
      if (!this.sheetCache.has(key) && performance.now() - t0 > budget) { this.sheetDirty = true; continue; }
      const b = this.sheetBlock(bi, bj); if (!b) continue;
      const n = b.data.length / STRIDE; if (t.staged + n > t.cap) continue;
      t.stage.set(b.data, t.staged * STRIDE);
      t.blocks.push({ x: b.x, y: b.y, z: b.z, r: b.r, tier: S.TIER, start: t.staged, count: n });
      t.staged += n;
    }
  }

  // Cells within r of (x, north), nearest first, so a full buffer drops the farthest.
  cellsAround(x, north, r) {
    const hab = this.tile.habitat, res = hab.res, size = this.tile.size, cells = [];
    const i0 = Math.max(0, Math.floor((x - r) / res)), i1 = Math.min(this.W - 1, Math.floor((x + r) / res));
    const j0 = Math.max(0, Math.floor((size - north - r) / res)), j1 = Math.min(this.Hh - 1, Math.floor((size - north + r) / res));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = (i + 0.5) * res, cn = size - (j + 0.5) * res, d = Math.hypot(cx - x, cn - north);
      if (d <= r + res * 0.71) cells.push([d, i, j]);
    }
    return cells.sort((a, b) => a[0] - b[0]);
  }

  // Stage one pool's layers around (x, north), each out to its own placement radius, nearest cell
  // first, one block per cell group (blocks wholly outside the radius are skipped): plain copies, so
  // a refill costs no per-instance work. Cells not yet generated are made now if they are visible,
  // else queued (see update).
  fill(x, north, pool) {
    const P = POOLS[pool], targets = P.sets.map(k => this.sets[k]), half = this.tile.habitat.res * 0.71, layers = P.layers;
    for (const t of targets) { t.staged = 0; t.blocks.length = 0; t.sig = NaN; }
    for (const [k, q] of this.queue) if (layers.includes(q[2])) this.queue.delete(k);   // re-queued below if still wanted
    for (const [d, i, j] of this.cellsAround(x, north, P.place)) {
      for (const layer of layers) {
        const L = LAYERS[layer];
        if (d - half > L.place) continue;
        const key = j * this.W + i;
        if (!this.cache[layer].has(key) && d - half > L.now) { this.queue.set(layer * 1e7 + key, [i, j, layer]); continue; }
        for (const g of this.cellData(i, j, layer)) {
          if (Math.hypot(g.x - x, g.z + north) - g.r > L.place) continue;
          const t = targets[g.mesh], n = g.data.length / STRIDE;
          if (t.staged + n > t.cap) continue;
          t.stage.set(g.data, t.staged * STRIDE);
          t.blocks.push({ x: g.x, y: g.y, z: g.z, r: g.r, tier: g.tier, start: t.staged, count: n });
          t.staged += n;
        }
      }
    }
  }

  // Generate queued cells for up to `budget` ms, then mark their pools for a refill. The budget is
  // checked after each cell, and a ground-tier cell takes ~2 ms, so 2 ms means one such cell a frame.
  drain(budget = 2) {
    const t0 = performance.now();
    for (const [k, [i, j, layer]] of this.queue) {
      this.queue.delete(k);
      if (this.cache[layer].has(j * this.W + i)) continue;
      this.cellData(i, j, layer); this.dirty[LAYERS[layer].pool] = true;
      if (performance.now() - t0 > budget) break;
    }
  }

  // Copy the blocks in view and inside their distance band to the GPU buffer.
  cull(camera) {
    camera.updateMatrixWorld();
    this._m.multiplyMatrices(camera.projectionMatrix, this._inv.copy(camera.matrixWorld).invert());
    this._frustum.setFromProjectionMatrix(this._m);
    const cp = camera.position, sph = this._sphere;
    for (const set of Object.values(this.sets)) {
      if (!set.mesh.visible) continue;
      const pick = this._pick; pick.length = 0; let sig = 0;
      for (let b = 0; b < set.blocks.length; b++) {
        const k = set.blocks[b], band = set.bands[k.tier], d = Math.hypot(k.x - cp.x, k.y - cp.y, k.z - cp.z);
        if (d + k.r < band[0] || d - k.r > band[1]) continue;
        sph.center.set(k.x, k.y, k.z); sph.radius = k.r;
        if (!this._frustum.intersectsSphere(sph)) continue;
        pick.push(k); sig = (Math.imul(sig, 31) + b + 1) | 0;
      }
      if (sig === set.sig) continue;
      set.sig = sig; let n = 0;
      for (const k of pick) { set.buf.array.set(set.stage.subarray(k.start * STRIDE, (k.start + k.count) * STRIDE), n * STRIDE); n += k.count; }
      set.n = n; set.mesh.geometry.instanceCount = n;
      set.buf.clearUpdateRanges(); set.buf.addUpdateRange(0, Math.max(n, 1) * STRIDE); set.buf.needsUpdate = true;
    }
  }

  applyLook(look) {
    const season = seasonOf(look), P = PALETTE[season], ref = SEASON_LOOK[season].grass, u = this.uniforms;
    const k = look.grass.map((v, i) => Math.min(Math.max(v / ref[i], 0.6), 1.6));   // the tint sets the overall tone
    // Measured season (terrain.js seasonState): the season's palette keeps its shape (root to tip, heads,
    // awns), and its mean leaf colour is set, in linear light, to the summer palette's (made for the July
    // photo) times the open grass's measured ratio for the date over July, so the blades are the colour of
    // the ground they stand on.
    // A tile that borrows nothing (2026-11-06) draws its own grasses' palettes, each authored for the tile's own seasons
    // (season.js setSeasonMonths: the Serengeti's 'winter' is December-February after the short rains, its record's
    // fresh green tussocks), so the California normalisation is not for it: that set every season's mean to the
    // California annuals' cured gold of July times the measured ratio, and turned the Serengeti's green February
    // straw-red. There the measured ratio (date over July) scales only the palette of July's own season (Lofoten's
    // summer: as before); in its other seasons the records' palettes stand as written.
    let kl = null;
    const g = seasonState.grass;
    if (g && this.noFallback) {
      if (season === seasonOfDate(new Date(2001, 6, 15))) kl = g.map(v => Math.min(Math.max(v, 0.4), 2.5));
    } else if (g) {
      const lin = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      const mean = p => p.root.map((r, i) => lin(r + 0.6 * (p.tip[i] - r)));
      const ms = mean(PALETTE.summer.annual), mp = mean(P.annual);
      kl = ms.map((v, i) => Math.min(Math.max(v * g[i] / mp[i], 0.4), 2.5));
    }
    // Every palette is drawn at the ground's reflectance (groundUniforms.groundGain, atmosphere.js groundLook): the
    // palettes were made to match the photo's display colour, so they take the same factor as the photo under them.
    const gg = u.groundGain.value, gs = u.groundSat?.value ?? 1;
    // and the ground's saturation about its luminance (terrain.js groundRefl)
    const sat = c => { const y = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b; c.r = Math.max(0, y + gs * (c.r - y)); c.g = Math.max(0, y + gs * (c.g - y)); c.b = Math.max(0, y + gs * (c.b - y)); };
    const set = kl   // uni: a uniform, or a Color of the species arrays
      ? (uni, rgb) => { const c = uni.value || uni; c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace); c.r *= kl[0] * gg.x; c.g *= kl[1] * gg.y; c.b *= kl[2] * gg.z; sat(c); }
      : (uni, rgb) => { const c = (uni.value || uni).setRGB(rgb[0] * k[0], rgb[1] * k[1], rgb[2] * k[2], THREE.SRGBColorSpace); c.r *= gg.x; c.g *= gg.y; c.b *= gg.z; sat(c); };
    { const c = u.thatchCol.value.setRGB(...THATCH, THREE.SRGBColorSpace); c.r *= gg.x; c.g *= gg.y; c.b *= gg.z; sat(c); }
    // The type palettes (the sward sheets, the ground's sward paint, the far colour match): California's annual sward and
    // needlegrass, or on a tile that borrows nothing its own grasses' (ownTypes: the Serengeti's red oat grass, the
    // generic tufted grass at Lofoten).
    const TP = this.noFallback ? this.ownTypes(season, P) : P;
    set(u.aRoot, TP.annual.root); set(u.aTip, TP.annual.tip); set(u.aHead, TP.annual.head); set(u.aAwn, TP.annual.awn);
    set(u.bRoot, TP.bunch.root); set(u.bTip, TP.bunch.tip); set(u.bHead, TP.bunch.head); set(u.bAwn, TP.bunch.awn);
    // The sward painted on the ground (terrain.js swardPaint) takes the annual palette's root and tip: the photo is of the annual sward.
    u.swardRoot.value.copy(u.aRoot.value); u.swardTip.value.copy(u.aTip.value);
    // Each species' palette for the season (its record's sRGB 0-255, scaled as the type palettes are), and whether its
    // seed heads show this month; a species without a palette takes its type's.
    const month = seasonMonth(season, seasonState.date || undefined), s255 = rgb => rgb.map(v => v / 255);   // the day shown (a fixed date), else today
    const own = this.ownCurve();   // the tile's own shape through the year (outside the regional tables), else PALETTE's
    const dPh = PHENO_DAYS / 30.44, cL = new THREE.Color(), cC = new THREE.Color();
    for (let k = 0; k < GS_MAX; k++) {
      const G = this.gs[k], T = G && G.type ? P.bunch : P.annual;
      const pal = G && this.speciesPal(G, season);
      // the per-plant curing spread (TUFT_SIGMA's block): the species' cured share at the date and PHENO_DAYS either side, and
      // its cured palette less its live one, both through the same scaling as the palette (set is linear but for a clamp)
      const cu = u.spCure.value[k], dpal = [u.spDRoot, u.spDTip, u.spDHead, u.spDAwn];
      cu.set(0, 0, 0, G?.tuft ? G.tuft.w : 0); for (const d of dpal) d.value[k].setRGB(0, 0, 0);
      u.spLeaf.value[k] = G?.leafW || 0;
      if (G && own && G.months) {
        cu.x = this.cureAt(G, month); cu.y = this.cureAt(G, month - dPh); cu.z = this.cureAt(G, month + dPh);
        ['root', 'tip', 'head', 'awn'].forEach((q, i) => { set(cL, s255(G.months.live[q])); set(cC, s255(G.months.cured[q])); dpal[i].value[k].setRGB(cC.r - cL.r, cC.g - cL.g, cC.b - cL.b); });
      }
      set(u.spRoot.value[k], pal ? s255(pal.root) : T.root); set(u.spTip.value[k], pal ? s255(pal.tip) : T.tip);
      set(u.spHead.value[k], pal ? s255(pal.head) : T.head); set(u.spAwn.value[k], pal ? s255(pal.awn) : T.awn);
      // the heads stand from the species' first flowering month until four months after its last (the dry culms and
      // empty glumes of the cured sward stand into the fall); the season's `heads` still takes them all down in winter.
      // On a tile with its own season curve (ownSeasonCurve) the months wrap the year and nothing else takes them down.
      if (own) {
        const hm = G?.generic ? own.heads : G?.heads;
        u.spHeads.value[k] = !hm ? 1 : (month - hm[0] + 12) % 12 < Math.min((hm[1] - hm[0] + 12) % 12 + 5, 12) ? 1 : 0;
      } else {
        const hm = G?.heads; u.spHeads.value[k] = !hm ? 1 : month >= hm[0] && month < Math.min(hm[1] + 5, 12) ? 1 : 0;
      }
    }
    // `dry` stays the season's (the chaparral field reads its season from it, shrubfield.js seasonOfDry).
    u.heightScale.value = P.height; u.heads.value = P.heads; u.thatch.value = P.thatch; u.leafScale.value = P.leaf; u.dry.value = P.dry;
    if (own) {
      u.heightScale.value = atMonth(own.height, month); u.heads.value = 1;
      u.thatch.value = atMonth(own.thatch, month); u.leafScale.value = atMonth(own.leaf, month);
    }
    u.tuftVol.value.w = own && this.tuftOn ? atMonth(own.thatchTuft, month) : 0;   // a tuft's dead share for the date (TUFT_SIGMA's block)
    // the tufts as the photo sees them from above, for the terrain's unmixing of the ground between them (terrain.js gapTuft):
    // the sward palette's mean with their dead share in grey thatch, over the share of a footprint the leaves hide from above,
    // 1 - exp(-k H) by the tuft light's envelope (Lamar: 0.76)
    if (this.tuftOn && u.gapTuft) {
      const d = u.tuftVol.value.w, sr = u.swardRoot.value, st = u.swardTip.value, th = u.thatchCol.value, m = (a, b) => a + 0.6 * (b - a);
      u.gapTuft.value.set(m(sr.r, st.r) * (1 - d) + th.r * d, m(sr.g, st.g) * (1 - d) + th.g * d, m(sr.b, st.b) * (1 - d) + th.b * d, 1 - Math.exp(-this.tuftEnv.k * this.tuftEnv.H));
    }
    this.season = season;
  }

  // A grass's palette for the season shown (sRGB 0-255), or null. Its colour by date (2026-11-06), on a tile with its own
  // measured season, for a record with a live and a cured palette (ground.months, pipeline/ground_cards.py): the share cured
  // = 1 - g (1 - e), g the open grass's live share for the date (ownSeasonCurve) and e, for a grass that grows in spring only
  // ("after_flowering"), its drying from the middle of its first flowering month, complete 1.5 months on (Sandberg bluegrass:
  // drying 23 May, dry 9 July on the upper Snake River Plain, FEIS); a grass that keeps growing ("with_the_season") cures with
  // the tile. (The record's quarter palettes put Idaho fescue's mid June in its curing summer.) Else the record's quarter.
  // PLANTS' bloom months are the species' over its US range, not this tile's (a grass of 2,000 m flowers weeks after the
  // range's): they are shifted together so that the tile's grasses' mean flowering (by their share of its cells) falls the
  // month before its greenest month, as the generic grass's heads come (ownSeasonCurve): Lamar +0.55 months, so Sandberg
  // bluegrass (PLANTS: late spring) dries from early June.
  speciesPal(G, season) {
    const own = this.ownCurve();
    if (!own || !G.months) return G.palette?.[season] || null;
    const month = seasonMonth(season, seasonState.date || undefined);
    const c = this.cureAt(G, month), L = G.months.live, C = G.months.cured, mx = (a, b) => a.map((v, i) => v + (b[i] - v) * c);
    G.curedNow = c;
    return { root: mx(L.root, C.root), tip: mx(L.tip, C.tip), head: mx(L.head, C.head), awn: mx(L.awn, C.awn) };
  }
  // The share of a grass with live and cured palettes that is cured at a (fractional) month, on a tile with its own season
  // (speciesPal's rule); 0 without one.
  cureAt(G, month) {
    const own = this.ownCurve();
    if (!own || !G.months) return 0;
    if (this.bloomShift === undefined) {
      const w = this.ownWeights(); let a = 0, b = 0;
      for (const S of this.gs) if (S.months && S.heads && w[S.k] > 0) { a += w[S.k] * ((S.heads[0] + S.heads[1]) / 2 + 0.5); b += w[S.k]; }
      this.bloomShift = b ? (((own.heads[1] - 0.5) - a / b) % 12 + 18) % 12 - 6 : 0;   // own.heads[1]: the greenest month; the middle of the month before it
    }
    let e = 0;
    if (G.months.cures === 'after_flowering' && G.heads) { const dm = ((month - (G.heads[0] + 0.5 + this.bloomShift)) % 12 + 12) % 12; e = dm < 8 ? smooth(0, 1.5, dm) : 0; }
    return 1 - atMonth(own.g, month) * (1 - e);
  }
  // A tile that borrows nothing: its grasses' weights (their share of its cells, species_mix.json ground_bytes x cells; a
  // row with no grass counts as the generic tufted grass), and its own season curve from them (null where unmeasured).
  ownWeights() {
    if (!this.ownW) {
      const GS = this.gs, w = this.ownW = new Float64Array(GS.length), byId = new Map(GS.map(s => [s.id, s.k]));
      for (const m of this.tile.speciesMix?.json?.mixes || []) {
        let any = false;
        for (const [id, b] of m.ground_bytes || []) { const k = byId.get(SPECIES[id]?.id || id); if (k !== undefined) { w[k] += b * (m.cells || 1); any = true; } }
        if (!any) w[GS.generic] += 255 * (m.cells || 1);
      }
      if (!w.some(v => v > 0)) w[GS.generic] = 1;
    }
    return this.ownW;
  }
  ownCurve() {
    if (this._own === undefined) this._own = this.noFallback ? ownSeasonCurve(this.tile, this.ownWeights(), this.gs) : null;
    return this._own;
  }

  // The type palettes of a tile that borrows nothing, for the season: by type (annual, bunch), the mean of its own grasses'
  // palettes weighted by their share of its cells (species_mix.json ground_bytes x cells; a row with no grass counts as
  // the generic tufted grass); a type it has none of takes the other's. Palette values sRGB 0-1, as PALETTE's.
  ownTypes(season, P) {
    this.ownWeights();
    const parts = ['root', 'tip', 'head', 'awn'], acc = [null, null];
    for (const G of this.gs) {
      const wt = this.ownW[G.k]; if (!(wt > 0)) continue;
      const pal = this.speciesPal(G, season), T = G.type ? P.bunch : P.annual, a = acc[G.type] || (acc[G.type] = { w: 0, root: [0, 0, 0], tip: [0, 0, 0], head: [0, 0, 0], awn: [0, 0, 0] });
      a.w += wt; for (const q of parts) for (let c = 0; c < 3; c++) a[q][c] += wt * (pal ? pal[q][c] / 255 : T[q][c]);
    }
    const out = t => { const a = acc[t] || acc[1 - t]; const o = {}; for (const q of parts) o[q] = a[q].map(v => v / a.w); return o; };
    return { annual: out(0), bunch: out(1) };
  }

  // x, z (the flight position) are kept for the caller's signature; the camera position is used.
  update(x, z, dt, camera, look) {
    this.uniforms.time.value += dt;
    if (this.renderer) this.uniforms.tuftPx.value = this.renderer.domElement.height * camera.projectionMatrix.elements[5] / 2;   // a tuft leaf's pixel floor (round 5)
    const key = look.grass.join(',') + (look === SEASON_LOOK[this.season] ? '' : '?') + seasonState.version;
    if (key !== this.lookKey) { this.lookKey = key; this.applyLook(look); }
    const cp = camera.position, north = -cp.z, agl = cp.y - this.ground(cp.x, north);
    // From the air the blade clumps are sub-pixel and the shells and tussocks carry the sward, so the
    // blades hand over nearer the camera the higher it is: 55-85 m below 8 m, 30-45 m from 28 m up
    // (the tufts have dithered in by 38 m at every height, so no gap opens). A plant with a card hands
    // over to it nearer than that, so this moves only the plants without one.
    const k = this.altLod === false ? 0 : smooth(8, 28, agl), nf = this.uniforms.nearFade.value;   // altLod: false for A/B timing
    nf.set(NEAR_FADE[0] + (30 - NEAR_FADE[0]) * k, NEAR_FADE[1] + (45 - NEAR_FADE[1]) * k);
    this.sets.annual.bands[0][1] = nf.y + 3;
    // The ground tier is for the low chase camera looking down at the ring around it; once the shells
    // carry the sward (camera 10 m up and more) it is mostly under them, so it thins out blade by
    // blade from the camera outward over 8-14 m and is off above that.
    const gk = 1 - smooth(8, 14, agl);
    this.uniforms.groundFade.value.set(GROUND_FADE[0] * gk, GROUND_FADE[1] * gk);
    const on = { near: agl < nf.y + 3, ground: agl < 14 };
    if (this.queue.size) this.drain();
    for (const pool of ['near', 'ground']) {
      if (!on[pool]) continue;
      const last = this.last[pool], move = !last || Math.hypot(cp.x - last[0], north - last[1]) > POOLS[pool].rebuild;
      if (!move && !this.dirty[pool]) continue;
      if (move) this.last[pool] = [cp.x, north];
      this.dirty[pool] = false;
      this.fill(this.last[pool][0], this.last[pool][1], pool);
    }
    const S = this.sets;
    for (const [pool, P] of Object.entries(POOLS)) for (const k of P.sets) S[k].mesh.visible = on[pool] && S[k].staged > 0;
    if (this.body) this.updateBody(cp, north, agl);
    // The sward sheets (SHEET): for level eyes, so off from 14 m up, where the shells carry the sward.
    const sh = S.sheets, shOn = this.sheetsOn !== false && agl < 14;   // sheetsOn: false for A/B timing
    this.uniforms.sheetFade.value = 1 - smooth(8, 14, agl);
    if (shOn) {
      const last = this.sheetLast, move = !last || Math.hypot(cp.x - last[0], north - last[1]) > SHEET.REBUILD;
      if (move || this.sheetDirty) { if (move) this.sheetLast = [cp.x, north]; this.sheetFill(this.sheetLast[0], this.sheetLast[1]); }
    }
    sh.mesh.visible = shOn && sh.staged > 0 && !!this.bakeKey;
    this.cull(camera);
    for (const set of Object.values(S)) if (set.n === 0) set.mesh.visible = false;
    // Shrub impostors: drawn to within 1.2-3.5 m of the camera at every height. The 3D shrubs of
    // vegetation.js are a few per 30 m cell (~6% cover against the 30-85% canopy shrub cover the
    // impostors fill to), so handing the near field over to them below 8 m (as this once did, at
    // 25-40 m) emptied a disc around the camera: the stand sank away as you came down to it.
    this.shrubs.update(camera, true, null);
    // The cards. Baked first (the renderer is known once the scene has drawn once), and rebaked when
    // the season changes what the blade clumps carry.
    const u = this.uniforms, bk = `${u.heads.value},${u.thatch.value},${u.leafScale.value}`;
    if (this.renderer && bk !== this.bakeKey) { this.bake(this.renderer); this.bakeKey = bk; }
    const ready = !!this.bakeKey;
    // Tufts: low down they hand over at 26-38 m behind the blade tiers, but from 8 m up the blade
    // clumps are sub-pixel and the shells too faint on a cured sward to carry the near field, so they
    // hand over at 9-15 m instead (a bare disc opened around a camera 10-30 m up otherwise). The edge
    // moves with height over 6-10 m; each plant's blades and card follow it together, in place.
    const up = smooth(6, 10, agl);
    u.midIn.value.set(MID_IN[0] + (MID_IN_HIGH[0] - MID_IN[0]) * up, MID_IN[1] + (MID_IN_HIGH[1] - MID_IN[1]) * up);
    this.tufts.uniforms.cardBand.value.set(u.midIn.value.x, u.midIn.value.y, MID_END - 35, MID_END);
    this.tufts.update(camera, ready && agl < MID_END, null);
    // Tussocks (to 225 m, so the sward keeps a grain from 60-200 m up) and wild oats (to 240 m) hand
    // over at 6-12 m at every height and in every season: the plants you see from the air are the plants
    // around you on the ground. The tussock field's `band` uniform is no longer its card fade but what
    // shadows.js casts its contact-shadow ellipses with: kept where those shadows always were (from
    // 45-60 m low down, 12-20 m from 10 m up), since a solid ellipse under a near clump of blades reads
    // as a dark blot on the ground.
    this.clumps.update(camera, ready && agl < 225, [45 - 33 * up, 60 - 40 * up, 185, 225]);
    this.stalks.update(camera, ready && agl < 240, null);
    this.shells.update(camera, agl, this.uniforms.heightScale.value);
  }
}
