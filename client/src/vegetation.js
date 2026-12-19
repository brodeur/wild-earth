import * as THREE from 'three';
import { SPECIES, SPECIES_IDS, mulberry32, resolveSpecies } from './trees.js';
import { ROOT_LOD, buildTree, canopyMaterial, trunkMaterial, applySeasonSteps, chainShader, SLOTS, variantSlots, seasonMonth, leafTextureSteps, barkTextureSteps, leafMaterial, leafGeometrySteps, twigSway, trunkFlex, trunkLean } from './treegen.js';
import { bodyScale, onBodyScale } from './bodyScale.js';
import { SEASON_LOOK } from './season.js';
import { rockKeep } from './tilepackage.js';
import { hasCrowns, crownCell, loadCrowns, planCrownsSteps, oldClassOf, crownId, crownOf, SCALE, ASPECT } from './crowns.js';
import { stature, cellStature, emergentOf, drawTree, shrubSlot } from './stature.js';
import { runSliced, drain } from './slice.js';
import { releaseGeometry } from './gpuRelease.js';

// Species mix per habitat class (codes from pipeline/habitat.py). Weights sum to 1. Ids may be the
// short aliases; trees.js maps them to the species library (library/species/<id>.json).
// Exported with pick, hash and variantSeed so the far impostors (impostors.js) place the same trees.
export const MIX = {
  1: { blue_oak: 0.55, live_oak: 0.25, gray_pine: 0.2 },                       // oak woodland
  2: { ponderosa: 0.7, gray_pine: 0.12, live_oak: 0.18 },                      // conifer forest
  3: { ponderosa: 0.3, live_oak: 0.3, blue_oak: 0.2, gray_pine: 0.2 },         // mixed forest
  4: { gray_pine: 1.0 },                                                       // chaparral: occasional pine; shrubs below
  5: { blue_oak: 0.85, gray_pine: 0.15 },                                      // grassland / savanna
  6: { live_oak: 0.6, blue_oak: 0.2, ponderosa: 0.2 },                         // riparian (stand-ins)
};
export const SHRUB_MIX = { 4: { chamise: 0.6, manzanita: 0.4 }, 1: { manzanita: 1 }, 3: { manzanita: 1 }, 2: { manzanita: 1 }, 6: { manzanita: 1 }, 5: { chamise: 1 } };
// Variant slots per species: each plant draws one (one random number, as always) and treegen.variantSlots
// maps the slots to the species' age classes and snag in proportion to their weights (12 slots: shares in
// twelfths). Slots of the same tree share one set of meshes; the far impostors bake every slot.
export const VARIANTS = SLOTS;
// The acorn game's oaks (acorns.js finds them through Vegetation.oaks), by their short names: blue oak and
// interior live oak, and since 2026-10-26 valley oak, canyon live oak and black oak.
const OAK_SHORT = { quercus_douglasii: 'blue_oak', quercus_wislizeni: 'live_oak', quercus_lobata: 'valley_oak',
  quercus_chrysolepis: 'canyon_live_oak', quercus_kelloggii: 'black_oak' };
const CAP = 24000;
export const variantSeed = (id, v) => variantSlots(id, VARIANTS)[v].seed;   // canonical species id, slot 0..VARIANTS-1
// Hand-over to the far impostors (impostors.js), per tree and by its distance to the eye (the bird,
// lodEye), never by where the mid set was last built: across FAR_W m either side of handover.r.x the
// mid tree and its own impostor share the pixels with the same complementary screen-space dither as the
// near / mid switch, so the band thins and fills tree by tree and a rebuild never flips a ring. The mid
// set (rebuilt every MID_MOVE m, cells whose centre is within `radius` of the rebuild point) must hold
// every tree that can reach the band's outer edge, so the hand-over sits MID_MOVE plus half a cell's
// diagonal plus FAR_W inside `radius` (1244 m with the 1.5 km setting); mid trees beyond the band are
// collapsed in the vertex shader. handover.eye is lodEye (the same object); handover.r = (radius, FAR_W).
const MID_MOVE = 200, FAR_W = 35;
export const handover = { eye: { value: new THREE.Vector3() }, r: { value: new THREE.Vector2(1e9, FAR_W) } };
export const handoverRadius = (radius, res) => radius - MID_MOVE - res * Math.SQRT1_2 - FAR_W;
// Two LODs. Every placed plant is in the mid set (rebuilt by the cell scan every 200 m); the near set
// holds the plants within NEAR_R + NEAR_MARGIN of where it was last refreshed (every NEAR_MOVE m, a
// copy out of the mid set, no cell scan). The switch itself is per frame in the vertex shader: near
// instances beyond NEAR_R of the eye and mid instances within it are collapsed, so each plant draws once.
export const NEAR_R = 180;
const NEAR_MARGIN = 60, NEAR_MOVE = 40, NEAR_CAP = { tree: 1500, shrub: 3000 };
// Close tier: within CLOSE_R of the camera (3D, to the plant's base) canopies switch from the near
// cards to the denser close cards (treegen 'close'), cross-faded over CLOSE_R +/- CLOSE_BAND (70-110 m).
// The close set is a copy of the near instances within reach, refreshed when the camera has moved
// CLOSE_MOVE m; it is empty whenever the camera is more than about 130 m from every plant (the start
// view), so it costs nothing there. Trunks are not duplicated: the near trunk is drawn with it. The
// close twigs (treegen spec.twigs, the cards' wood) are a second mesh on the close canopy's instance
// matrices, faded in over the same band, drawn in every season.
export const CLOSE_R = 90;
export const CLOSE_BAND = 20, CLOSE_MOVE = 15, CLOSE_CAP = { tree: 600, shrub: 1500 };
const ROOT_R2 = (ROOT_LOD[1] + CLOSE_MOVE + 2) ** 2;   // the surface roots (treegen ROOT_LOD) are drawn for a close set with a tree this near
// Leaf level (2026-10-28; treegen.js "Leaf level"): inside R_leaf of the camera each close card is replaced by its single
// leaves (or needle tufts, or spray segments). R_leaf = 15 + 9 x clamp((1 - scale) / 0.9, 0, 1) m by the body scale
// (bodyScale.js): a deer and the spirit 15 m (2026-10-29, Aaron: "expand the radius where I see that from 10 ft or so
// to 50 feet"; it was 6 m), the squirrel and anything smaller 24 m; a hawk in the air is 15 m from any leaf only when
// it skims a crown. The handover is per fragment, by the fragment's own distance to the camera:
// across R_leaf +/- leafBand (a fifth of R_leaf, at least 1.5 m) the leaves keep the pixels whose dither value is at
// least 1 - share and the close cards the others (lodPatch), so the band thins and fills with no tree-sized pop and
// no seam on a crown that straddles it. Trees: the close instances whose crown (the close canopy's bounding sphere,
// scaled) comes within R_leaf + band, nearest first, while the leaves drawn stay under LEAF_FRAME_CAP quads; each such
// instance is flagged in the close canopy's leafHand attribute (only a flagged crown gives pixels up), so a tree whose
// leaves are not built yet, or are over the budget, stays on its close cards. The geometry of a (species, seed) is built
// when its crown first comes within LEAF_AHEAD m of that reach (treegen leafGeometrySteps, stepped LEAF_BUILD_MS a frame,
// nearest first, one at a time, so it is ready before its leaves can enter the band) and kept in an LRU of LEAF_LRU;
// each tree drawing leaves is a Mesh from a pool (LEAF_TREES) on its (species, seed) geometry with the close
// instance's matrix (no drape: within 18 m of the camera the ground is the fine square, where the drape is nil), so it
// is frustum-culled by its own crown. Outside R_leaf + band nothing is drawn by it and the close cards are as they
// were. A species whose close cards show what single leaves cannot (bare twigs, flowers, berries: leafMaterial
// userData.off) stays on its cards. leafStats (trees, quads, built, bytes, buildMs) is for inspection.
const LEAF_R0 = 24, LEAF_R1 = 36, LEAF_FRAME_CAP = 2200000, LEAF_LRU = 32, LEAF_TREES = 72, LEAF_BUILD_MS = 5, LEAF_AHEAD = 6;
export const leafRadius = scale => LEAF_R0 + (LEAF_R1 - LEAF_R0) * Math.min(1, Math.max(0, (1 - scale) / 0.9));
const leafBand = R => Math.max(1.5, 0.2 * R);

// Per-cell plan, shared by every placer (Vegetation.update; impostors.js should call it too, so the far
// trees follow the same mix). The cell's random stream is the one placement has always used: this
// draws its first number (the stochastic extra tree) only where the class has a tree mix, exactly as
// before, and the caller then draws six per plant (species, variant, x, north, scale, rotation), so a
// plant k sits where it always did and only the mapping of its species draw changed.
// With tile.speciesMix (LANDFIRE weights per cell) the species come from the cell's mix and the counts
// scale by its density multipliers (clamped DENSITY); without it, or where the cell has no mix, the
// fixed class MIX / SHRUB_MIX and multiplier 1 apply. Returns null for a cell that grows nothing.
const DENSITY = [0.3, 2.0];
const OAKS_ONLY = { blue_oak: 1 };
const oakMixes = new Map();   // savanna rows -> their oak weights, renormalised
const oakMix = row => {
  let m = oakMixes.get(row); if (m) return m;
  const b = row.oaks.blue, l = row.oaks.live;
  m = l ? { blue_oak: b / (b + l), live_oak: l / (b + l) } : OAKS_ONLY; oakMixes.set(row, m); return m;
};
// A row may name a species the library does not have (a tile built against a newer library): it is left
// out and the others renormalised, with a warning. A row whose species are all known is used as it is, so
// its draws are unchanged.
const knownMixes = new WeakMap();
const knownMix = mix => {
  let m = knownMixes.get(mix); if (m) return m;
  const miss = Object.keys(mix).filter(k => !resolveSpecies(k));
  if (!miss.length) m = mix;
  else {
    console.warn(`species mix: ${miss.join(', ')} not in the species library; left out of the mix`);
    const keep = Object.entries(mix).filter(([k]) => resolveSpecies(k)), tot = keep.reduce((s, [, w]) => s + w, 0);
    m = tot > 0 ? Object.fromEntries(keep.map(([k, w]) => [k, w / tot])) : null;
  }
  knownMixes.set(mix, m); return m;
};
// Whether a tile borrows nothing from the client's habitat-class tables (MIX, SHRUB_MIX above: California's foothill
// species): built outside the regional tables (species_mix.json class_fallback false), or in LANDFIRE's reach but in no
// natural region the species tables were written for (natural_regions empty: Grand Teton, Yellowstone's Lamar Valley).
// Such a tile draws and names only its own rows' species: a cell whose row has no trees (or no shrubs) draws none, and
// the crown plan's last resort is the tile's own tree shares (2026-11-06, iteration 8: blue oak and gray pine on Teton's
// sagebrush steppe). The same test as grass.js ownGround. A tile with neither key (California's) keeps the class mixes.
export function borrowsNothing(tile) {
  const json = tile?.speciesMix?.json;
  return json?.class_fallback === false || (Array.isArray(json?.natural_regions) && json.natural_regions.length === 0);
}
// The crown plan's last resort for a crown with no tree mix within two cells: the class savanna mix (California's) on a
// tile that may borrow it, else the tile's own tree shares (species_mix.json fractions.tree_share, the drawn species
// only), or null when the tile's rows name no tree.
const ownTreeShares = new WeakMap();
export function crownFallback(tile) {
  if (!borrowsNothing(tile)) return MIX[5];
  if (ownTreeShares.has(tile)) return ownTreeShares.get(tile);
  const sh = tile.speciesMix?.json?.fractions?.tree_share || {}, out = {};
  let tot = 0;
  for (const [k, w] of Object.entries(sh)) { const id = resolveSpecies(k); if (id && w > 0 && !SPECIES[id].shrub) { out[id] = (out[id] || 0) + w; tot += w; } }
  const m = tot > 0 ? Object.fromEntries(Object.entries(out).map(([k, w]) => [k, w / tot])) : null;
  ownTreeShares.set(tile, m); return m;
}
export function cellPlan(tile, i, j) {
  const cls = tile.habitat.channel(i, j, 0); if (!MIX[cls] && !SHRUB_MIX[cls]) return null;
  const can = tile.canopy, tree = can.channel(i, j, 0) / 100, shrub = can.channel(i, j, 1) / 100;
  const row = tile.speciesMix ? tile.speciesMix.at(i, j) : null;
  const clampD = v => Math.min(DENSITY[1], Math.max(DENSITY[0], v));
  const dens = row ? tile.speciesMix.density(i, j, row) : null;   // per cell (format 2) or the row's
  const td = dens ? clampD(dens[0]) : 1, sd = dens ? clampD(dens[1]) : 1;
  // a tile built outside the regional tables never borrows the class mix, which is California's: a row without trees draws
  // none (world pipeline phase 1, 2026-11-06: pines in the Amazon; iteration 8: blue oaks on Teton, borrowsNothing above)
  const noFallback = borrowsNothing(tile);
  const treeMix = (row && row.treeSum && knownMix(row.trees)) || (noFallback ? null : MIX[cls]),
    shrubMix = (row && row.shrubSum && knownMix(row.shrubs)) || (noFallback ? null : SHRUB_MIX[cls]);
  // A tile in LANDFIRE's reach but no natural region (class_fallback true, natural_regions empty) drew the class mix until
  // iteration 8: its cells keep counting the plants the class mix drew (skipDraws), and the placers skip them after their
  // draws, so every plant of its own rows stands where it stood (only the borrowed blue oaks, gray pines, chamise and
  // manzanita are gone).
  const skipDraws = noFallback && tile.speciesMix?.json?.class_fallback !== false;
  const rnd = mulberry32(hash(i, j, 7)), t = tree * td;
  let nTrees = MIX[cls] && (treeMix || skipDraws) ? Math.round(t * (cls === 5 ? 3 : 11) + (rnd() < (t * 11) % 1 ? 1 : 0)) : 0;
  const nShrubs = SHRUB_MIX[cls] && (shrubMix || skipDraws) ? Math.round(shrub * sd * (cls === 4 ? 18 : 6)) : 0;
  // Blue oak savanna the canopy layer calls treeless (EVC tree cover 0): about one oak per two cells.
  let savannaOak = false;
  if (!nTrees && tree === 0 && row?.savanna && (cls === 5 || cls === 1) && (hash(i, j, 23) & 1)) { nTrees = 1; savannaOak = true; }
  return { cls, rnd, nTrees, nShrubs: shrubScale(tile, i, j, nShrubs), treeMix: savannaOak ? oakMix(row) : treeMix, shrubMix, skipDraws };
}
// Shrub counts follow the lidar's shrub cover where the tile exposes it (tile.canopyHeight, client/canopy_height.png:
// B shrub cover % of the 0.5-4 m layer on a 10 m grid): a cell's count is scaled by the lidar cover over the 30 m
// cell against the canopy layer's (clamped 0.25..2.5). Without it (every tile without the lidar step) counts are
// as before.
function shrubScale(tile, i, j, nShrubs) {
  const ch = tile.canopyHeight; if (!nShrubs || !ch?.img || typeof ch.channel !== 'function') return nShrubs;
  const hab = tile.habitat, f = ch.img.width / hab.img.width, x0 = Math.floor(i * f), y0 = Math.floor(j * f), x1 = Math.max(x0 + 1, Math.floor((i + 1) * f)), y1 = Math.max(y0 + 1, Math.floor((j + 1) * f));
  let s = 0, k = 0;
  for (let y = y0; y < y1 && y < ch.img.height; y++) for (let x = x0; x < x1 && x < ch.img.width; x++) { s += ch.channel(x, y, 2); k++; }
  const lidar = k ? s / k : 0, layer = tile.canopy.channel(i, j, 1);
  return Math.round(nShrubs * Math.min(2.5, Math.max(0.25, (lidar + 5) / (layer + 5))));
}
// The tree mix of cell (i, j) as cellPlan draws its trees (the LANDFIRE row's, else the habitat class's), or null
// where the class grows no trees. The crown plan (crowns.js) draws a crown's species from it.
export function cellTreeMix(tile, i, j) {
  const cls = tile.habitat.channel(i, j, 0), row = tile.speciesMix ? tile.speciesMix.at(i, j) : null;
  if (borrowsNothing(tile)) return (row && row.treeSum && knownMix(row.trees)) || null;
  return (row && row.treeSum && knownMix(row.trees)) || MIX[cls] || null;
}

// Rare species share their meshes between age classes (2026-10-26, the draw-call budget: each distinct tree is a
// mesh set, two draw calls per tier). By the tile's shares (species_mix.json fractions.tree_share, shrub_share):
// a tree species under RARE_TREE[1] (2%) of the trees draws one tree, its base (mature) class's first seed, for
// every slot; under RARE_TREE[0] (3%), two: that one, and the old class's first seed for the old class and the
// snag. A shrub under RARE_SHRUB (10%) of the shrubs draws its base tree only. Slots keep their classes (the
// crown plan reads them) and a crown's tree is still scaled to the crown; only the mesh set is shared (an oak's
// record carries the drawn tree's class). Tiles without a species mix share nothing. Returns Map id -> 1 (one
// tree) | 2 (mature and old). On a crown tile a level-1 tree species also gets its old class's tree in the near and
// close tiers only (Vegetation.oldNear, 2026-10-26): its old crowns and snags draw it within about 240 m, where the
// gnarl and deadwood show, for two draw calls per species with such a crown in the near set.
const RARE_TREE = [0.03, 0.02], RARE_SHRUB = 0.1;
const rareSets = new WeakMap();
export function rareSpecies(tile) {
  let out = rareSets.get(tile); if (out) return out;
  out = new Map(); const f = tile.speciesMix?.json?.fractions;
  for (const [k, s] of Object.entries(f?.tree_share || {})) { const id = resolveSpecies(k); if (id && s < RARE_TREE[0]) out.set(id, s < RARE_TREE[1] ? 1 : 2); }
  for (const [k, s] of Object.entries(f?.shrub_share || {})) { const id = resolveSpecies(k); if (id && s < RARE_SHRUB) out.set(id, 1); }
  rareSets.set(tile, out); return out;
}
// The seed slot v of species id is drawn with (Vegetation's meshes; the far atlas bakes the same tree); level from rareSpecies.
export function drawnSeed(id, v, level) {
  const slots = variantSlots(id, VARIANTS), own = slots[v];
  if (!level || !SPECIES[id].classes) return own.seed;
  const cl = SPECIES[id].classes, base = cl.find(c => c.base)?.name, old = level === 2 && !SPECIES[id].shrub ? oldClassOf(id) : null;
  const want = old && (own.snag || own.cls === old) ? old : base;
  return (slots.find(s => !s.snag && s.cls === want && s.copy === 0) || own).seed;
}
// Whether plant k of cell (i, j) at (px, pn) is skipped: road pavement and verge (as before), ponds
// and stream channels (tile.waterMask), and riparian thinning: a tree within RIPARIAN_M of a stream
// centreline is kept with odds rising from 0.35 at the channel to 1 at the band's edge, except the
// streamside species (BANK: willow, alder), which belong in the band; `name` (any alias) says which
// species it is, and a caller that leaves it out thins every tree as before. Uses hashes, never the
// cell's random stream, so a skip moves nothing else.
// Plants (not rocks: rocks.js passes plant = false) also thin on outcrop cells by tilepackage's rockKeep.
// Rewilded water beds (tile.rewild, pipeline species_mix rows rewilded_meadow / rewilded_riparian): a
// corridor cell's trees keep to the 12 m corridor along the restored channel (on the open bed beside
// it 85% of them are skipped), so the gallery follows the channel instead of filling 30 m squares;
// the meadow cells' scattered oaks are cellPlan's savanna rule and are left alone.
export function placementSkip(tile, i, j, k, px, pn, isTree, plant = true, name = null) {
  const roads = tile.roads, rw = roads ? roads.at(px, pn) : 0;
  // The water system (tile.water, 2026-10-29): nothing woody in a channel's bed, a pond's basin or its drawdown
  // margin; on the wet margin only the bank species (BANK: the willows, alder) and the shrubs.
  if (plant && tile.water) { const wz = tile.water.zone(px, pn); if (wz === 1 || wz === 5 || wz === 6 || (wz === 2 && isTree && !(name && BANK[resolveSpecies(name)]))) return true; }
  if (rw > 140 || (isTree && rw > 0 && hash(k, i + j * 4096, 13) / 4294967296 < rw / 255)) return true;
  if (plant && tile.outcrop) { const rk = rockKeep(tile, px, pn); if (rk < 1 && hash(k, i + j * 4096, 41) / 4294967296 > rk) return true; }
  if (plant && isTree && tile.rewild && tile.speciesMix?.at(i, j)?.rule === 'rewilded_riparian'
      && tile.rewild.at(px, pn) === 255 && hash(k, i + j * 4096, 43) / 4294967296 < 0.85) return true;
  const wm = tile.waterMask; if (!wm) return false;
  if (wm.inWater(px, pn)) return true;
  if (isTree && !(name && BANK[resolveSpecies(name)])) { const d = wm.streamDist(px, pn); if (d < 8 && hash(k, i + j * 4096, 29) / 4294967296 > 0.35 + 0.65 * d / 8) return true; }
  return false;
}

// Streamside species keep to the bank. BANK[id] = [near, far] metres from the channel's edge (the
// water mask's channel half-width, water width / 2 + 1 m, from the centreline). A willow or alder whose
// drawn position has a perennial or intermittent channel (not an ephemeral swale, not a pond) within
// PULL_M of it moves straight toward that channel's nearest point (down the gradient of the distance to
// it) to near + (far - near) * h of its edge, h from the plant's own hash (salt 47), so willows line the
// bank in thickets and alders stand behind them; one already inside that band stays put. In a
// rewilded_riparian cell (an old reservoir bed, tile.rewild) the restored channel counts even where it
// is an ephemeral reach (NHD / DEM class; the corridor exists for it), and the band stops 1 m inside
// the 12 m corridor (pipeline/rewild_hydro.py CORRIDOR_M) so the bed rule does not thin it. A move that
// would land in water (another reach, a pond), on a road (any width) or off the tile is not made: the
// plant keeps its drawn position. Cottonwood and every other species stay where they fall.
const BANK = { salix_lasiolepis: [2, 10], alnus_rhombifolia: [3, 15], salix_laevigata: [3, 14], salix_lasiandra: [3, 12], salix_exigua: [1, 6], cephalanthus_occidentalis: [1, 6], cornus_sericea: [2, 10] }, PULL_M = 30, CORRIDOR_M = 12;
const placed = { x: 0, n: 0 };
// Nearest channel centreline (a segment with a channel, s[4] > 0, or any reach with `swales`) within
// PULL_M of (x, north): [distance, half-width, nearest point x, north], or null. The water mask's
// buckets are PULL_M wide and hold every segment reaching them, so the 3 x 3 around the point suffice.
function nearestChannel(wm, x, north, swales) {
  const B = wm.B, bi = Math.floor(x / B), bj = Math.floor(north / B);
  let best = PULL_M, hw = -1, qx = 0, qn = 0;
  for (let J = bj - 1; J <= bj + 1; J++) for (let I = bi - 1; I <= bi + 1; I++) {
    if (I < 0 || J < 0 || I >= wm.nb || J >= wm.nb) continue;
    const b = wm.buckets.get(J * wm.nb + I); if (!b) continue;
    for (const s of b.segs) {
      if (!(s[4] > 0) && !swales) continue;
      const dx = s[2] - s[0], dy = s[3] - s[1], L = dx * dx + dy * dy;
      const t = L ? Math.min(1, Math.max(0, ((x - s[0]) * dx + (north - s[1]) * dy) / L)) : 0;
      const ex = s[0] + t * dx, en = s[1] + t * dy, d = Math.hypot(x - ex, north - en);
      if (d < best) { best = d; hw = s[4]; qx = ex; qn = en; }
    }
  }
  return hw >= 0 ? [best, hw, qx, qn] : null;
}
// The shared placement of plant k of cell (i, j), drawn at (px, pn) as species `name` (alias or id):
// null when it is skipped (placementSkip), else where it stands, { x, n } (one object, reused: copy it).
// Every species but BANK's returns its drawn position, bit-identical to placementSkip alone; BANK
// species are pulled to the bank first and then tested where they land. Both placers call this
// (Vegetation.update; impostors.js buildRecords should too, in place of placementSkip, so the far
// trees stand where the near ones do).
export function placePlant(tile, i, j, k, name, px, pn, isTree) {
  const bank = isTree ? BANK[resolveSpecies(name)] : null, wm = tile.waterMask;
  if (bank && wm) {
    const corridor = tile.rewild && tile.speciesMix?.at(i, j)?.rule === 'rewilded_riparian';
    const c = nearestChannel(wm, px, pn, corridor);
    if (c) {
      const [d, hw, qx, qn] = c, lo = hw + bank[0], hi = corridor ? Math.max(lo, Math.min(hw + bank[1], CORRIDOR_M - 1)) : hw + bank[1];
      if (d > hi || d < lo) {
        const want = lo + (hi - lo) * (hash(k, i + j * 4096, 47) / 4294967296);
        let ux = px - qx, un = pn - qn, L = Math.hypot(ux, un);
        if (L < 1e-6) { ux = 1; un = 0; L = 1; }   // on the centreline: out to one side
        const x = qx + ux / L * want, n = qn + un / L * want;
        if (x >= 0 && n >= 0 && x < tile.size && n < tile.size && !wm.inWater(x, n) && !(tile.roads && tile.roads.at(x, n) > 0)) { px = x; pn = n; }
      }
    }
  }
  if (placementSkip(tile, i, j, k, px, pn, isTree, true, name)) return null;
  placed.x = px; placed.n = pn; return placed;
}

// The species plant k of cell (i, j) drawn at (px, pn) becomes on the water system's riparian zones (tile.water,
// 2026-10-29): on a bank, a terrace, a pond's shore or terrace the zone row's trees or shrubs (SpeciesMix.ripRow,
// pipeline species_mix.py riparian_rows) replace the cell's draw, by a hash of the plant (salt 53), never the cell's
// stream, so nothing else moves; on the wet margin a tree becomes a margin tree (a willow) when the row has one.
// Elsewhere, or on a tile without the grid, the name is returned as it is. The far impostors (impostors.js) call it
// too, so a tree is one species on both sides of the hand-over.
export function zoneSpecies(tile, i, j, k, isTree, name, px, pn) {
  const W = tile.water, M = tile.speciesMix; if (!W || !M?.rip?.size) return name;
  const z = W.info(px, pn); if (!z.zone || z.zone === 1 || z.zone === 5 || z.zone === 6) return name;
  const row = M.ripRow(z); if (!row) return name;
  const mix = isTree ? row.trees : row.shrubs;
  if (!(isTree ? row.treeSum : row.shrubSum)) return name;
  const u = hash(k, i + j * 4096, 53) / 4294967296;
  let acc = 0, last = name;
  for (const [id, w] of Object.entries(mix)) { if (!resolveSpecies(id)) continue; acc += w; last = id; if (u < acc) return id; }
  return last;
}
// The extra trees of a cell's riparian gallery (tile.water cellShare: the share of the 30 m cell on a bank, terrace,
// pond shore or terrace), beyond the cell's own count: a gallery runs about a tree per RIP_TREE_M2, times the zone's
// tree density (the row's); 0 on a crown tile (the lidar's crowns are the gallery) or without the grid.
const RIP_TREE_M2 = 60;
export function riparianExtra(tile, i, j, crowns) {
  const W = tile.water; if (!W || crowns || !tile.speciesMix?.rip?.size) return 0;
  const res = tile.habitat.res, [woody] = W.cellShare(i, j, res); if (woody <= 0) return 0;
  return Math.round(woody * res * res / RIP_TREE_M2 * 1.3 + (hash(i, j, 59) / 4294967296));
}

// The species (canonical ids) a tile can place: every species its mix rows draw, plus the class
// mixes' (cells without a row). Vegetation builds meshes and the far impostors bake trees only for these,
// so a library of any size costs a tile only what it grows.
export function tileSpecies(tile) {
  const out = new Set();
  if (!borrowsNothing(tile)) for (const m of [...Object.values(MIX), ...Object.values(SHRUB_MIX)]) for (const k of Object.keys(m)) out.add(resolveSpecies(k));
  for (const k of tile.speciesMix?.species || []) { const id = resolveSpecies(k); if (id) out.add(id); }   // the riparian rows' trees and shrubs are in it too
  return SPECIES_IDS.filter(id => out.has(id) && !SPECIES[id].groundForm);   // library order; never a grass, forb or emergent (grass.js, forbs.js, emergents.js)
}
// The month (1 to 12.99) a season stands for in the client: today's date when the season is today's,
// else the season's middle month (treegen seasonMonth), for leaf_on_by_month, flowers and berries.
export const monthFor = season => seasonMonth(season);

// The tile's crown plan (crowns.js planCrowns), a promise per tile (null without a crown list, or when it fails to
// load: the trees then come from cellPlan as on every other tile). The tree slot v of a species draws is described
// to the plan by slotDims, which Vegetation fills with its meshes' heights and crown radii (so a crown's drawn tree
// is scaled from the tree actually drawn); the far impostors read the same plan.
const slotDims = new Map();   // `${id}:${v}` -> { H, R }
const crownPlans = new WeakMap();
export function crownPlan(tile) {
  if (!hasCrowns(tile)) return null;
  let p = crownPlans.get(tile);
  if (!p) {
    const t0 = performance.now();
    // Planned in slices (crowns.js planCrownsSteps, slice.js) so the opening screen stays responsive; the same plan.
    p = loadCrowns(tile).then(async raw => {
      const t1 = performance.now();
      const plan = await runSliced(planCrownsSteps(tile, raw, { treeMix: Object.assign((i, j) => cellTreeMix(tile, i, j), { fallback: crownFallback(tile) }),
        dims: (id, v) => slotDims.get(`${id}:${v}`), speciesIds: SPECIES_IDS }), 'planCrowns', { signal: tile.signal });
      const old = Object.values(plan.stats).reduce((a, s) => a + s.old, 0), snag = Object.values(plan.stats).reduce((a, s) => a + s.snag, 0);
      console.info(`crowns: ${plan.count.toLocaleString()} lidar crowns loaded in ${Math.round(t1 - t0)} ms (page at ${(t1 / 1000).toFixed(1)} s), planned in ${plan.ms} ms: ${Object.keys(plan.stats).length} species, ${old.toLocaleString()} old, ${snag.toLocaleString()} snags, ${plan.landmarks.length} landmarks; ${plan.moved} moved off water (${plan.wet} wet), ${plan.borrowed.toLocaleString()} drew a neighbour's mix`);
      return plan;
    }).catch(err => { if (!tile.signal?.aborted) console.warn(`crowns: ${err.message}; trees from the cell plan`); return null; });   // an abandoned world's plan stops quietly
    crownPlans.set(tile, p);
  }
  return p;
}

// A crown's tree scales as crowns.js fits it (planCrowns step 4): [height scale, width scale] of entry e on crown q.
// The plan's aspect is fitted to the tree the slot draws in the mid tier; a rare species' old tree in the near tier
// (Vegetation.oldNear) is fitted here to its own height and crown radius.
const fitCrown = (P, q, e) => {
  const sh = Math.min(SCALE[1], Math.max(SCALE[0], P.h[q] / e.height));
  return [sh, sh * Math.min(ASPECT[1], Math.max(ASPECT[0], P.r[q] / Math.max(0.3, e.radius * sh)))];
};
// The per-instance drape offset (SEAT_GLSL): one float per instance, uploaded with the matrices.
const seatAttr = cap => new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
const seatUpload = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(n, 1)); a.needsUpdate = true; };
// The slope bend (treegen.js trunkFlex, SLOPE_BEND_M): two floats per instance, the x and z of the ground's unit normal at
// the plant's foot, from the 1 m heightfield a metre either side (north is -z). The mid set keeps a plain array; the
// near trunk carries the attribute (the only mesh that bends), filled with the matrices in refreshNear.
const leanAttr = cap => new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2).setUsage(THREE.DynamicDrawUsage);
const leanUpload = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(n, 1) * 2); a.needsUpdate = true; };
function groundLean(heights, x, n, out, k) {
  const gx = (heights.at(x + 1, n) - heights.at(x - 1, n)) * 0.5, gn = (heights.at(x, n + 1) - heights.at(x, n - 1)) * 0.5;
  const l = Math.hypot(gx, gn, 1);
  out[k] = -gx / l; out[k + 1] = gn / l;
}

export function pick(mix, r) { let acc = 0; for (const [k, w] of Object.entries(mix)) { acc += w; if (r <= acc) return k; } return Object.keys(mix)[0]; }
export function hash(i, j, salt) { let h = (i * 73856093) ^ (j * 19349663) ^ (salt * 83492791); return h >>> 0; }

// Collapse instances on the wrong side of the switch. Canopies cross-fade over +/-LOD_BAND m with
// complementary screen-space dither (both LODs draw in the band, each keeps the pixels the other drops);
// trunks switch hard at NEAR_R (the two LODs share a skeleton, so they barely differ).
// role: 'near' | 'mid' (the 2D switch at NEAR_R), or 'close' (the 3D switch at CLOSE_R). A near
// canopy (`inner`) also hands over to the close tier inside CLOSE_R, with the complementary dither.
// The mid canopies also hand over to the far impostors around farR.x (see handover above): each keeps
// the pixels whose dither value is below its share of the band, and the impostor (impostors.js FRAG)
// the others. vLodT is one value per tree (all its vertices compute the same), as the impostor's
// share; it is not declared flat: flat varyings cost about 0.85 ms at the start view here (ANGLE on
// Metal). Mid trunks (a fraction of a pixel there) stop at farR.x without a dither.
export const LOD_BAND = 15;
// The drape onto the drawn surface (2026-10-26). On a tile with the lidar residual a plant is placed on the 1 m ground
// (Heightfield.at), which only the fine square near the player draws (terrain.js FineTerrain); beyond it the 10 m mesh
// is drawn. Each instance carries seatDc, the 10 m mesh minus the 1 m ground at its root (0 elsewhere), and is drawn
// raised or lowered by (1 - fineShare) x seatDc, fineShare being the square's own 0..1 ease across its outer band
// (Heightfield.fineShare, from seatF = (x0, x1, n0, n1) and seatB = band; band 0: no square, the 10 m mesh everywhere).
// The instance matrices stay on the 1 m ground, so what reads them (perch.js's wood, the squirrel, nearPlants, the
// close copies) is unchanged, and so is the tree drawn wherever a bird can reach it: within 90 m of the square's centre
// the share is 1. Moving the square moves only two uniforms.
const SEAT_GLSL = `#ifdef USE_INSTANCING
  { vec3 seatP = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float seatE = min(min(seatP.x - seatF.x, seatF.y - seatP.x), min(-seatP.z - seatF.z, seatF.w + seatP.z));
    float seatS = seatB > 0.0 ? smoothstep(0.0, 1.0, seatE / seatB) : 0.0;
    transformed.y += seatOn * (1.0 - seatS) * seatDc / instanceMatrix[1][1]; }
  #endif
  `;
// role 'leaf' (the leaf level): a vertex beyond R_leaf + band + 1 m is collapsed; in the fragment the leaf keeps the
// pixels whose dither value is at least 1 - its share, by the fragment's distance. `hand` (the close canopy): a flagged
// instance (leafHand 1) gives those pixels up, the complement.
// `whole` (a shrub's materials, 2026-11-06, iteration 8): every hand-over of the plant (near / mid, near / close, close /
// leaf level) keeps or gives up the whole plant by a hash of its root instead of a dither of its pixels, and the leaf
// level's share is taken at the plant's root, not per fragment: a shrub is a metre across, and the pixel dither read as a
// haze over every sagebrush in its bands (Teton). The two sides of each hand-over hash the same root, so they stay
// complementary; trees keep the pixel dither (a crown straddling a band would pop as one).
function lodPatch(material, u, role, fade = false, inner = false, hand = false, whole = false) {
  const W = fade ? LOD_BAND.toFixed(1) : '0.0', CW = CLOSE_BAND.toFixed(1), near = role === 'near', mid = role === 'mid', leaf = role === 'leaf';
  const leafS = `clamp((leafR.x + leafR.y - ${whole ? 'vLodD' : 'length(vViewPosition)'}) / (2.0 * leafR.y), 0.0, 1.0)`;
  const wholeV = whole ? `
        { vec3 lodO = modelMatrix[3].xyz;
          #ifdef USE_INSTANCING
          lodO = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          #endif
          vLodH = fract(sin(dot(floor(lodO.xz * 64.0), vec2(12.9898, 78.233))) * 43758.5453); vLodD = distance(lodO, closeEye); }` : '';
  const keep = leaf ? ''
    : role === 'close'   // vLodT: the fraction of pixels this layer gives up (near) or keeps (mid, close)
    ? `float cD = distance(lodP, closeEye);${hand ? '\n       vLeafH = leafHand;' : ''}
       vLodT = clamp((closeR + ${CW} - cD) / (2.0 * ${CW}), 0.0, 1.0);
       if (cD > closeR + ${CW}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`
    : `float lodD = distance(lodP.xz, lodEye.xz);
       vLodT = clamp((lodD - lodR + ${W}) / (2.0 * ${W} + 1e-4), 0.0, 1.0);
       if (lodD ${near ? '>' : '<='} lodR ${near ? '+' : '-'} ${W}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
       ${mid && fade ? `vLodT = min(vLodT, clamp((farR.x + farR.y - lodD) / (2.0 * farR.y), 0.0, 1.0));
       if (lodD > farR.x + farR.y) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);` : ''}
       ${mid && !fade ? 'if (lodD > farR.x) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);' : ''}
       ${inner ? `float cD = distance(lodP, closeEye);
       vLodT = max(vLodT, clamp((closeR + ${CW} - cD) / (2.0 * ${CW}), 0.0, 1.0));
       if (cD < closeR - ${CW}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);` : ''}`;
  return chainShader(material, `lod-${role}${fade ? '-fade' : ''}${inner ? '-inner' : ''}${hand ? '-hand' : ''}${whole ? '-whole' : ''}`, shader => {
    shader.uniforms.lodEye = u.lodEye; shader.uniforms.lodR = u.lodR; shader.uniforms.closeEye = u.closeEye; shader.uniforms.closeR = u.closeR; shader.uniforms.leafR = u.leafR;
    shader.uniforms.farR = handover.r;
    shader.uniforms.seatF = u.seatF; shader.uniforms.seatB = u.seatB; shader.uniforms.seatOn = u.seatOn;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 lodEye;\nuniform float lodR;\nuniform vec3 closeEye;\nuniform float closeR;\nuniform vec2 farR;\nvarying float vLodT;\nuniform vec4 seatF;\nuniform float seatB;\nuniform float seatOn;\nuniform vec2 leafR;\n#ifdef USE_INSTANCING\nattribute float seatDc;\n#endif' + (whole ? '\nvarying float vLodH;\nvarying float vLodD;' : '') + (hand ? '\nvarying float vLeafH;\n#ifdef USE_INSTANCING\nattribute float leafHand;\n#endif' : ''))
      .replace('#include <project_vertex>', `${SEAT_GLSL}#include <project_vertex>
        vLodT = 0.0;${hand ? ' vLeafH = 0.0;' : ''}${wholeV}${leaf ? `
        if (distance((modelMatrix * vec4(transformed, 1.0)).xyz, closeEye) > leafR.x + leafR.y + 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);` : ''}
        #ifdef USE_INSTANCING
        { vec3 lodP = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          ${keep} }
        #endif`);
    if (fade) shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLodT;\nuniform vec2 leafR;' + (hand ? '\nvarying float vLeafH;' : '') + (whole ? '\nvarying float vLodH;\nvarying float vLodD;' : ''))
      .replace('#include <clipping_planes_fragment>', `{ float lodN = ${whole ? 'vLodH' : 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))'};
          if (${leaf ? `lodN < 1.0 - ${leafS}` : hand ? `lodN >= min(vLodT, 1.0 - vLeafH * ${leafS})` : near ? 'lodN < vLodT' : 'lodN >= vLodT'}) discard; }
        #include <clipping_planes_fragment>`);
  });
}

// Built in two parts: the constructor sets up, build() (a generator, stepped by main.js through slice.js runSliced so
// the opening screen keeps responding) grows every species' trees and materials, then useCrownPlan(plan) once the
// tile's crown plan (crownPlan below) is in. new Vegetation(...) then drain(veg.build()) is the old constructor.
export class Vegetation {
  constructor(tile, scene, atmosphere) {
    this.tile = tile; this.scene = scene; this.group = new THREE.Group(); scene.add(this.group);
    this.radius = 1500; this.lastCenter = null; this.lastNear = null; this.count = 0; this.nearCount = 0;
    this.oaks = []; this.version = 0;   // oaks placed by the last update (acorn game) and a counter bumped per rebuild
    this.nearPlants = []; this.nearVersion = 0;   // every plant in the near set: { id, species, x, y, z, scale, height, crownR, trunkR, snag }
    this.closeCount = 0; this.lastClose = null; this.closeVersion = -1;
    this.lodU = { lodEye: handover.eye, lodR: { value: NEAR_R }, closeEye: { value: new THREE.Vector3(0, 1e9, 0) }, closeR: { value: CLOSE_R },
      seatF: { value: new THREE.Vector4() }, seatB: { value: 0 }, seatOn: { value: 1 },   // the drape (SEAT_GLSL)
      leafR: { value: new THREE.Vector2(LEAF_R0, leafBand(LEAF_R0)) } };   // the leaf level: (R_leaf, band)
    this.leafMat = {};          // species id -> the leaf level's material (null: the species has no leaf level)
    this.leafCache = new Map(); // `${id}:${seed}` -> { geometry, material, holder, leaves, total, keep, grow, bytes, used, ms } (LRU, LEAF_LRU)
    this.leafJob = null; this.leafDirty = true; this.lastLeaf = null; this.leafFrame = 0; this.leafPool = [];   // the pool: one Mesh per tree drawing leaves
    this.leafStats = { trees: 0, quads: 0, built: 0, bytes: 0, buildMs: 0 };
    this.setBodyScale(bodyScale.v);
    { const ref = new WeakRef(this), sig = tile.signal;   // no strong reference: a dropped world's vegetation unhooks itself
      const off = onBodyScale(v => { const me = ref.deref(); if (!me || sig?.aborted) { off(); return; } me.setBodyScale(v); });
      this.offBody = off; }
    this.drape = !!tile.heights.detail; this.crownDc = null;
    const patch = this.patch = m => atmosphere.patchLambert(m);   // cloud shadow + aerial perspective
    this.trunkMat = { near: lodPatch(trunkFlex(trunkMaterial(patch)), this.lodU, 'near'), mid: lodPatch(trunkLean(trunkMaterial(patch)), this.lodU, 'mid') };   // shared (shadow casters use it); the near trunks flex with the limbs
    this.twigMat = lodPatch(twigSway(trunkMaterial(patch)), this.lodU, 'close', true);   // close twigs: plain vertex colour, dithered in like the close canopy, swaying with it
    this.barkMat = {};     // species id -> { near, mid }: the species' bark texture and normal map (treegen barkTexture)
    this.canopyMat = {};   // species id -> { near, mid, close }
    this.meshes = {};      // species id -> [{ near: {trunk, canopy, cap, n, ids}, mid: {...}, close: {canopy, cap, n}, stem, height, tris, cls }], one per distinct tree
    this.slots = {};       // species id -> VARIANTS entries of this.meshes (a class with several slots repeats its entries)
    this.stats = {};
    this.oldNear = {};     // species id -> { entry, slots, host }: a rare species' old tree in the near and close tiers (see the constructor)
    if (hasCrowns(tile)) loadCrowns(tile);   // the crown list downloads while the meshes build (planned once they have)
    this.ids = tileSpecies(tile);   // the species this tile places (library order)
    this.rare = rareSpecies(tile);
    this.tmp = new THREE.Object3D();
    // Lidar crowns (crowns.js): on a tile with a crown list every tree stands on a crown; cellPlan keeps the shrubs.
    // The list loads after construction, so until it is planned the tile shows its shrubs only; then useCrownPlan
    // rebuilds the mid and near sets. If it fails to load, the trees come from cellPlan as before.
    this.crownMode = hasCrowns(tile); this.plan = null; this.landmarks = [];
  }
  // Every species' materials and distinct trees (buildEntry), a step at a time (yield: a checkpoint for runSliced).
  *build() {
    const tile = this.tile, patch = this.patch, rare = this.rare;
    const treeShare = new Set(Object.keys(tile.speciesMix?.json?.fractions?.tree_share || {}).map(resolveSpecies));   // the species crowns can draw
    for (const id of this.ids) {
      const spec = SPECIES[id];
      // The textures canopyMaterial and trunkMaterial draw, drawn here first in slices (treegen caches them).
      for (const lod of ['near', 'mid', 'close']) {
        const close = lod === 'close', cards = close || lod === 'near' || spec.lod.mid_canopy === 'cards';
        if (cards) { yield `${id} ${lod} leaves`; yield* leafTextureSteps(spec, close ? spec.lod.close_scale : lod === 'mid' ? spec.lod.mid_tex_scale ?? 2 : 1); }
      }
      if (typeof document !== 'undefined') { yield `${id} bark`; yield* barkTextureSteps(spec); }
      const whole = !!spec.shrub;   // a shrub hands over whole (lodPatch)
      const near = lodPatch(canopyMaterial(spec, 'near', patch), this.lodU, 'near', true, true, false, whole); yield;
      const mid = lodPatch(canopyMaterial(spec, 'mid', patch), this.lodU, 'mid', true, false, false, whole); yield;
      this.canopyMat[id] = { near, mid, close: lodPatch(canopyMaterial(spec, 'close', patch), this.lodU, 'close', true, false, true, whole) }; yield;
      const lm = leafMaterial(spec, patch); this.leafMat[id] = lm ? lodPatch(lm, this.lodU, 'leaf', true, false, false, whole) : null; yield;
      this.barkMat[id] = { near: lodPatch(trunkFlex(trunkMaterial(patch, spec)), this.lodU, 'near'), mid: this.trunkMat.mid };   // bark texture within NEAR_R; beyond, plain vertex colour (same mean)
      yield;
      this.meshes[id] = []; this.slots[id] = [];
      const bySeed = new Map();
      for (let v = 0; v < VARIANTS; v++) {
        const seed = drawnSeed(id, v, rare.get(id));   // the slot's own seed, or a rare species' shared one
        if (bySeed.has(seed)) { this.slots[id].push(bySeed.get(seed)); continue; }
        const slot = variantSlots(id, VARIANTS).find(s => s.seed === seed) || variantSlots(id, VARIANTS)[v];
        const entry = yield* this.entrySteps(id, seed, slot);
        bySeed.set(seed, entry); this.slots[id].push(entry);
      }
      this.slots[id].forEach((e, v) => slotDims.set(`${id}:${v}`, { H: e.height, R: e.radius }));
      // A rare species drawn as one tree (rareSpecies level 1) on a crown tile: its old crowns and snags get the old
      // class's tree in the near and close tiers (this.oldNear; placeCrowns tags them in the shared mid set, refreshNear
      // moves them into the old tree's near set); the mid tier and the far atlas keep drawing them as the shared tree.
      const old = rare.get(id) === 1 && !spec.shrub && hasCrowns(tile) && treeShare.has(id) ? oldClassOf(id) : null;
      if (old) {
        const slots = variantSlots(id, VARIANTS), os = slots.find(s => !s.snag && s.cls === old && s.copy === 0);
        if (os && !bySeed.has(os.seed)) {
          const entry = yield* this.entrySteps(id, os.seed, os, 1), vs = new Set();
          slots.forEach((s, v) => { if (s.snag || s.cls === old) vs.add(v); });
          const host = this.slots[id][[...vs][0]];
          host.mid.to = new Array(host.mid.cap).fill(null);   // per mid instance: the entry whose near set draws it (null: its own)
          this.oldNear[id] = { entry, slots: vs, host };
        }
      }
      const avg = lod => Math.round(this.meshes[id].reduce((s, e) => s + e[lod].tris, 0) / this.meshes[id].length);
      this.stats[id] = { near: avg('near'), mid: avg('mid'), closeCanopy: avg('close'), closeTwigs: Math.round(this.meshes[id].reduce((s, e) => s + e.close.twigTris, 0) / this.meshes[id].length) };
    }
  }
  // The tile's crown plan (crownPlan; null when it failed: the trees come from cellPlan). The plan reads slotDims,
  // which build() fills, so it is made only once the build is done.
  useCrownPlan(plan) {
    if (!this.crownMode) return;
    if (plan) { this.plan = plan; this.landmarks = plan.landmarks; } else this.crownMode = false;
    if (this.lastCenter) { const e = this.lodU.lodEye.value; this.update(e.x, e.z, true); }   // lodEye: the bird, as of the last update
  }
  // One distinct tree's mesh sets (near, mid, close) for species id grown from seed (slot: its variantSlots entry),
  // added to this.meshes. midCap: the mid set's capacity (default the species' usual). entrySteps yields after each tree.
  buildEntry(id, seed, slot, midCap = 0) { return drain(this.entrySteps(id, seed, slot, midCap)); }
  *entrySteps(id, seed, slot, midCap = 0) {
    const spec = SPECIES[id], entry = { seed, cls: slot.cls, snag: slot.snag };
    for (const lod of ['near', 'mid']) {
      const t = buildTree(id, seed, lod); yield;
      const cap = lod === 'mid' ? (midCap || (spec.shrub ? CAP : CAP / 2)) : NEAR_CAP[spec.shrub ? 'shrub' : 'tree'];
      const trunk = new THREE.InstancedMesh(t.trunk, this.barkMat[id][lod], cap);
      const canopy = new THREE.InstancedMesh(t.canopy, this.canopyMat[id][lod], cap);
      canopy.instanceMatrix = trunk.instanceMatrix;   // one matrix buffer for both parts
      trunk.count = canopy.count = 0; trunk.frustumCulled = canopy.frustumCulled = false;
      this.group.add(trunk, canopy);
      const seat = seatAttr(cap); t.trunk.setAttribute('seatDc', seat); t.canopy.setAttribute('seatDc', seat);   // one per tier, both parts
      const lean = lod === 'near' ? leanAttr(cap) : new Float32Array(cap * 2); if (lod === 'near') t.trunk.setAttribute('slopeN', lean);
      entry[lod] = { trunk, canopy, cap, n: 0, tris: t.tris.trunk + t.tris.canopy, ids: new Uint32Array(cap), seat, lean };
      if (lod === 'near') {
        entry.stem = t.stem; entry.height = t.height; entry.rootGeo = t.roots;   // the surface roots: drawn by the close tier below
        const g = t.canopy; if (!g.boundingBox) g.computeBoundingBox();
        const b = g.boundingBox; entry.radius = Math.max(0.5, (b.max.x - b.min.x + b.max.z - b.min.z) / 4);   // mean crown half-width
      }
      // The CPU arrays go once uploaded (gpuRelease.js). The near tier keeps what identify.js's pick raycasts (position and
      // index; the canopy's uv and leafRank for opaque()); the mid tier keeps nothing (shadows.js takes its bounds, computed here).
      if (lod === 'near') { releaseGeometry(t.trunk, { keep: ['position'], keepIndex: true }); releaseGeometry(t.canopy, { keep: ['position', 'uv', 'leafRank'], keepIndex: true }); }
      else { releaseGeometry(t.trunk); releaseGeometry(t.canopy); }
    }
    yield;
    const c = buildTree(id, seed, 'close'), ccap = CLOSE_CAP[spec.shrub ? 'shrub' : 'tree'];
    yield;
    const closeSeat = seatAttr(ccap); c.canopy.setAttribute('seatDc', closeSeat); if (c.twigs) c.twigs.setAttribute('seatDc', closeSeat);
    const hand = seatAttr(ccap); c.canopy.setAttribute('leafHand', hand);   // per close instance: 1 while its leaf level draws
    releaseGeometry(c.canopy, { keep: ['position', 'uv', 'leafRank'], keepIndex: true }); if (c.twigs) releaseGeometry(c.twigs);   // as the near canopy: picked within CLOSE_R
    const closeCanopy = new THREE.InstancedMesh(c.canopy, this.canopyMat[id].close, ccap);
    closeCanopy.count = 0; closeCanopy.frustumCulled = false; closeCanopy.visible = false;
    this.group.add(closeCanopy);
    let closeTwigs = null;
    if (c.twigs) {
      closeTwigs = new THREE.InstancedMesh(c.twigs, this.twigMat, ccap);
      closeTwigs.instanceMatrix = closeCanopy.instanceMatrix;   // one matrix buffer for both parts
      closeTwigs.count = 0; closeTwigs.frustumCulled = false; closeTwigs.visible = false;
      this.group.add(closeTwigs);
    }
    // The surface roots (treegen rootGeometry) on the close instances only: past ROOT_LOD they are not drawn, so the near
    // trunks beyond carry the flare alone. They bend to the slope as the near trunk does, so each close instance carries
    // the near instance's slopeN too.
    let closeRoots = null, closeLean = null;
    if (entry.rootGeo) {
      const g = entry.rootGeo; entry.rootGeo = null;
      closeLean = leanAttr(ccap); g.setAttribute('slopeN', closeLean); g.setAttribute('seatDc', closeSeat);
      releaseGeometry(g);
      closeRoots = new THREE.InstancedMesh(g, this.barkMat[id].near, ccap);
      closeRoots.instanceMatrix = closeCanopy.instanceMatrix;
      closeRoots.count = 0; closeRoots.frustumCulled = false; closeRoots.visible = false;
      closeRoots.renderOrder = 1;   // after the ground: the buried two-thirds of each root fail the depth test before their bark is shaded
      this.group.add(closeRoots);
    }
    entry.close = { canopy: closeCanopy, twigs: closeTwigs, roots: closeRoots, lean: closeLean, cap: ccap, n: 0, tris: c.tris.canopy, twigTris: c.tris.twigs || 0, seat: closeSeat, hand, handN: 0 };
    this.meshes[id].push(entry);
    return entry;
  }
  // setLookSteps: the same as a generator that yields while it draws season textures (slice.js; main.js steps it
  // during the build, so the later setLook finds them drawn).
  setLook(look) { drain(this.setLookSteps(look)); }
  *setLookSteps(look) {
    const season = Object.keys(SEASON_LOOK).find(k => SEASON_LOOK[k] === look) || 'summer', month = monthFor(season);
    this.leafOn = {};
    for (const id of this.ids) for (const lod of ['near', 'mid', 'close']) {
      const on = yield* applySeasonSteps(this.canopyMat[id][lod], SPECIES[id], season, month);
      this.leafOn[id] = on;
      for (const e of this.meshes[id]) e[lod].canopy.visible = on > 0 && (lod !== 'close' || e.close.n > 0);   // a bare crown draws nothing
    }
    for (const id of this.ids) if (this.leafMat[id]) yield* applySeasonSteps(this.leafMat[id], SPECIES[id], season, month);
    this.leafDirty = true;
  }
  // Rebuild instances for cells within radius of (x, z). Deterministic per cell, so a tree is always in the same place.
  update(x, z, force = false) {
    this.lodU.lodEye.value.set(x, 0, z);
    const F = this.tile.heights.fine;   // the fine square as drawn now (terrain.js updates it before this, each frame)
    if (F) this.lodU.seatF.value.set(F.x0, F.x1, F.n0, F.n1);
    this.lodU.seatB.value = F ? F.band : 0;
    if (!force && this.lastCenter && Math.hypot(x - this.lastCenter[0], z - this.lastCenter[1]) < MID_MOVE) {
      if (Math.hypot(x - this.lastNear[0], z - this.lastNear[1]) > NEAR_MOVE) this.refreshNear(x, z);
      return;
    }
    this.lastCenter = [x, z];
    const tile = this.tile, hab = tile.habitat, res = hab.res, size = tile.size, heights = tile.heights;
    handover.r.value.x = this.handR = handoverRadius(this.radius, res);
    for (const arr of Object.values(this.meshes)) for (const e of arr) e.mid.n = 0;
    const oaks = [];
    const north = -z, r = this.radius, cells = Math.ceil(r / res);
    const [ci, cj] = hab.cellOf(x, north);
    const crowns = this.crownMode;   // trees from the crown list (placeCrowns below), not from the cells' draws
    let total = 0;
    for (let j = cj - cells; j <= cj + cells; j++) for (let i = ci - cells; i <= ci + cells; i++) {
      if (i < 0 || j < 0 || i >= hab.img.width || j >= hab.img.height) continue;
      const cx = (i + 0.5) * res, cn = size - (j + 0.5) * res;
      if (Math.hypot(cx - x, cn - north) > r) continue;
      const plan = cellPlan(tile, i, j); if (!plan) continue;
      const cc = crownCell(tile, crowns, i, j);   // this cell's trees are the lidar's crowns (a part-lidar tile: not beyond the point cloud)
      const { rnd, nTrees, nShrubs, treeMix, shrubMix } = plan, nRip = riparianExtra(tile, i, j, cc);
      const kE = cc ? -1 : emergentOf(i, j, nTrees + nRip);   // the cell's emergent, as an index among its trees (stature.js)
      let site = null;   // the cell's stature (stature.js: the measured stand height, else the site factor), once a canopy tree needs it
      for (let k = 0; k < nTrees + nShrubs + nRip; k++) {
        const isTree = k < nTrees || k >= nTrees + nShrubs, rip = k >= nTrees + nShrubs;
        if (!(isTree ? treeMix : shrubMix)) { if (plan.skipDraws) for (let q = 0; q < 6; q++) rnd(); continue; }   // a tile that borrows nothing (borrowsNothing): no mix, no plant (the riparian extras too); its six draws taken where the class mix drew one (cellPlan skipDraws)
        let name = pick(isTree ? treeMix : shrubMix, rnd());
        const vdraw = rnd();
        let px = (i + rnd()) * res, pn = size - (j + rnd()) * res;
        const us = rnd(), rot = rnd() * Math.PI * 2;   // all draws before any skip, so neighbours keep their place
        let s = 0.75 + us * 0.5;   // a shrub's, a young tree's or a snag's scale; a canopy tree's height comes from its species' curve
        if (rip) { const at = tile.water.woodyPoint(i, j, res, hash(k, i + j * 4096, 61) / 4294967296); if (!at) continue; px = at[0] + (hash(k, i, 63) / 4294967296 - 0.5) * 5; pn = at[1] + (hash(k, j, 67) / 4294967296 - 0.5) * 5; }
        name = zoneSpecies(tile, i, j, k, isTree, name, px, pn);   // a bank, terrace or pond-shore plant takes its zone's species
        const sid = resolveSpecies(name), variants = this.slots[sid]; if (!variants) continue;
        let v = Math.floor(vdraw * variants.length);   // slot draw as before: VARIANTS slots, weighted by class
        v = shrubSlot(sid, v, q => variants[q].height);   // a shrub's slot at its own record's size (stature.js)
        if (isTree && cc) continue;   // after the draws, so the shrubs stand where they always did
        const st = isTree ? stature(sid) : null;
        let wide = 1;
        if (st && st.canopy[v]) {   // a canopy tree: its height from the curve, its class (and so its slot) from the height
          if (!site) site = cellStature(tile, i, j, treeMix);
          const T = drawTree(st, i, j, k, us, site, (rip ? k - nShrubs : k) === kE);
          v = T.v; s = Math.min(SCALE[1], Math.max(SCALE[0], T.h / variants[v].height));   // as the far record's (impostors.js mapRecords)
          wide = T.w;   // a measured cell's lowered tree keeps its crown's width (stature.js OUT.w)
        }
        const e = variants[v], m = e.mid;
        if (m.n >= m.cap) continue;   // after the draws: a full model slot must not shift the rest of the cell (impostors use the same sequence)
        // Decayed roads: nothing on the pavement; trees thin out across the verge (shrubs creep in).
        // Nothing in ponds or stream channels; trees thin out toward a stream (placementSkip) but for
        // willow and alder, which keep to the bank (placePlant).
        const at = placePlant(tile, i, j, k, name, px, pn, isTree); if (!at) continue;
        const ax = at.x, an = at.n;
        this.tmp.position.set(ax, heights.at(ax, an) - 0.3, -an);
        this.tmp.rotation.set(0, rot, 0); this.tmp.scale.set(s * wide, s, s * wide); this.tmp.updateMatrix();
        m.trunk.setMatrixAt(m.n, this.tmp.matrix); m.ids[m.n] = hash(i, j, k + 101);
        m.seat.array[m.n] = this.drape ? heights.coarse(ax, an) - this.tmp.position.y - 0.3 : 0;
        groundLean(heights, ax, an, m.lean, m.n * 2);
        if (m.to) m.to[m.n] = null;
        m.n++; total++;
        const oak = OAK_SHORT[sid];   // the acorn game's oaks, by their short names as before
        if (oak) oaks.push({ id: `${i},${j},${k}`, x: ax, z: -an, y: this.tmp.position.y + 0.3, scale: s, species: oak, rot, stem: e.stem, height: e.height, cls: e.cls, snag: e.snag });
      }
    }
    if (crowns && this.plan) total += this.placeCrowns(x, north, r, oaks);
    for (const arr of Object.values(this.meshes)) for (const e of arr) {
      e.mid.trunk.count = e.mid.canopy.count = e.mid.n;
      e.mid.trunk.instanceMatrix.addUpdateRange(0, e.mid.n * 16); e.mid.trunk.instanceMatrix.needsUpdate = true;
      seatUpload(e.mid.seat, e.mid.n);
    }
    this.count = total; this.oaks = oaks; this.version++;
    this.refreshNear(x, z);
  }
  // The crowns within r of (x, north) into the mid set (crowns.js plan): one tree per crown, the slot's tree
  // scaled to the crown's height and (within crowns.js ASPECT) its radius. Index cells nearest first, so if a
  // model's set were ever full it would be the farthest trees that wait for the far tier.
  placeCrowns(x, north, r, oaks) {
    const P = this.plan, cm = P.cellM, nc = P.cells, off = P.offsets, heights = this.tile.heights, r2 = r * r, tmp = this.tmp;
    const dcs = this.drape ? (this.crownDc ??= new Float32Array(P.count).fill(NaN)) : null;   // per crown, once: the 10 m mesh minus the 1 m ground
    const cells = [];
    for (let j = Math.max(0, Math.floor((north - r) / cm)); j <= Math.min(nc - 1, Math.floor((north + r) / cm)); j++)
      for (let i = Math.max(0, Math.floor((x - r) / cm)); i <= Math.min(nc - 1, Math.floor((x + r) / cm)); i++) {
        const dx = Math.max(i * cm - x, 0, x - (i + 1) * cm), dn = Math.max(j * cm - north, 0, north - (j + 1) * cm), d2 = dx * dx + dn * dn;
        if (d2 <= r2 && off[j * nc + i + 1] > off[j * nc + i]) cells.push([d2, j * nc + i]);
      }
    cells.sort((a, b) => a[0] - b[0]);
    let total = 0, full = 0;
    for (const [, c] of cells) for (let q = off[c]; q < off[c + 1]; q++) {
      const px = P.x[q], pn = P.n[q], dx = px - x, dn = pn - north;
      if (dx * dx + dn * dn > r2) continue;
      const sid = P.speciesIds[P.sp[q]], e = this.slots[sid]?.[P.slot[q]]; if (!e) continue;
      const m = e.mid; if (m.n >= m.cap) { full++; continue; }
      const sh = Math.min(SCALE[1], Math.max(SCALE[0], P.h[q] / e.height)), sw = sh * P.aspect[q], rot = P.rot[q];
      const g = heights.at(px, pn);
      tmp.position.set(px, g - 0.3, -pn);
      tmp.rotation.set(0, rot, 0); tmp.scale.set(sw, sh, sw); tmp.updateMatrix();
      m.trunk.setMatrixAt(m.n, tmp.matrix); m.ids[m.n] = crownId(q);
      m.seat.array[m.n] = dcs ? (Number.isNaN(dcs[q]) ? (dcs[q] = heights.coarse(px, pn) - g) : dcs[q]) : 0;
      groundLean(heights, px, pn, m.lean, m.n * 2);
      const on = this.oldNear[sid], to = on && on.slots.has(P.slot[q]) ? on.entry : null;   // a rare species' old crown: the old tree when near
      if (m.to) m.to[m.n] = to;
      m.n++; total++;
      const oak = OAK_SHORT[sid], d = to || e;
      if (oak) oaks.push({ id: `L${q}`, x: px, z: -pn, y: tmp.position.y + 0.3, scale: to ? fitCrown(P, q, to)[0] : sh, species: oak, rot, stem: d.stem, height: d.height, cls: d.cls, snag: d.snag,
        old: !!(P.flags[q] & 1), landmark: P.landmarkOf.get(q) || null });
    }
    if (full && !this.warnedFull) { this.warnedFull = true; console.warn(`vegetation: ${full} crowns beyond a full model set (mid cap ${CAP / 2}); the farthest wait for the far tier`); }
    return total;
  }
  // Copy the mid instances near (x, z) into the near set: no cell scan, no height lookups.
  // A mid instance hosted for another entry (mid.to, a rare species' old crown) is copied into that entry's near
  // set, its matrix rescaled from the shared tree's fit to the crown to the old tree's (fitCrown).
  refreshNear(x, z) {
    this.lastNear = [x, z];
    const R2 = (NEAR_R + NEAR_MARGIN) ** 2, P = this.plan;
    let total = 0, dropped = 0;
    const plants = [];
    for (const arr of Object.values(this.meshes)) for (const e of arr) e.near.n = 0;
    for (const [species, arr] of Object.entries(this.meshes)) for (const e of arr) {
      const src = e.mid.trunk.instanceMatrix.array, sS = e.mid.seat.array, sL = e.mid.lean, to = e.mid.to;
      for (let i = 0; i < e.mid.n; i++) {
        const o = i * 16, dx = src[o + 12] - x, dz = src[o + 14] - z;
        if (dx * dx + dz * dz > R2) continue;
        const t = (to && to[i]) || e, N = t.near, n = N.n, dst = N.trunk.instanceMatrix.array;
        if (n >= N.cap) { dropped++; continue; }
        for (let k = 0; k < 16; k++) dst[n * 16 + k] = src[o + k];
        const id = e.mid.ids[i];
        N.ids[n] = id; N.seat.array[n] = sS[i]; N.lean.array[n * 2] = sL[i * 2]; N.lean.array[n * 2 + 1] = sL[i * 2 + 1];
        let q = P ? crownOf(id) : -1;   // a crown's tree (a cell shrub's hashed id can have the high bit too: check the position)
        if (q >= P?.count || (q >= 0 && Math.abs(P.x[q] - src[o + 12]) > 0.01)) q = -1;
        if (t !== e && q >= 0) {   // the old tree's own fit: columns 0 and 2 by the width ratio, 1 by the height ratio
          const [sh, sw] = fitCrown(P, q, t), kw = sw / Math.hypot(src[o], src[o + 1], src[o + 2]), kh = sh / Math.hypot(src[o + 4], src[o + 5], src[o + 6]);
          for (const k of [0, 1, 2, 8, 9, 10]) dst[n * 16 + k] *= kw;
          for (const k of [4, 5, 6]) dst[n * 16 + k] *= kh;
        }
        // scale: the horizontal scale (a crown tree's height scale differs, crowns.js ASPECT); height: the drawn height;
        // crownR the drawn crown's mean half-width, trunkR the bole's radius at its foot (litter.js lays the ground under them)
        const b = n * 16, scale = Math.hypot(dst[b], dst[b + 1], dst[b + 2]), sy = Math.hypot(dst[b + 4], dst[b + 5], dst[b + 6]);
        plants.push({ id, species, x: dst[b + 12], y: dst[b + 13] + 0.3, z: dst[b + 14], scale, height: t.height * sy, crownR: t.radius * scale, trunkR: (t.stem ? t.stem.r0 : 0.12) * scale, snag: !!t.snag, ...(q >= 0 ? { crown: q, landmark: P.landmarkOf.get(q) || null, old: !!(P.flags[q] & 1) } : {}) });
        N.n++;
      }
    }
    for (const arr of Object.values(this.meshes)) for (const e of arr) {
      const n = e.near.n;
      e.near.trunk.count = e.near.canopy.count = n; total += n;
      e.near.trunk.instanceMatrix.addUpdateRange(0, n * 16); e.near.trunk.instanceMatrix.needsUpdate = true; seatUpload(e.near.seat, n); leanUpload(e.near.lean, n);
    }
    if (dropped && !this.warned) { this.warned = true; console.warn(`vegetation: near set full, ${dropped} plants within ${NEAR_R} m are not drawn; raise NEAR_CAP`); }
    this.nearCount = total; this.nearPlants = plants; this.nearVersion++;
  }
  // Close tier, per frame from the camera: moves the fade centre, and every CLOSE_MOVE m (or after a
  // near refresh) copies the near instances within reach into the close set. A plain array copy.
  updateClose(eye) {
    this.lodU.closeEye.value.copy(eye);
    if (!(this.closeVersion === this.nearVersion && this.lastClose && this.lastClose.distanceToSquared(eye) < CLOSE_MOVE * CLOSE_MOVE)) { this.copyClose(eye); this.leafDirty = true; }
    this.updateLeaves(eye);
  }
  copyClose(eye) {
    this.lastClose = (this.lastClose || new THREE.Vector3()).copy(eye); this.closeVersion = this.nearVersion;
    const R2 = (CLOSE_R + CLOSE_BAND + CLOSE_MOVE + 2) ** 2;
    let total = 0;
    for (const [id, arr] of Object.entries(this.meshes)) for (const e of arr) {
      const src = e.near.trunk.instanceMatrix.array, c = e.close, dst = c.canopy.instanceMatrix.array, sS = e.near.seat.array, sD = c.seat.array;
      const lS = e.near.lean.array, lD = c.lean ? c.lean.array : null;
      let n = 0, dMin = Infinity;
      for (let i = 0; i < e.near.n && n < c.cap; i++) {
        const o = i * 16, dx = src[o + 12] - eye.x, dy = src[o + 13] - eye.y, dz = src[o + 14] - eye.z;
        if (dx * dx + dy * dy + dz * dz > R2) continue;
        for (let k = 0; k < 16; k++) dst[n * 16 + k] = src[o + k];
        sD[n] = sS[i]; if (lD) { lD[n * 2] = lS[i * 2]; lD[n * 2 + 1] = lS[i * 2 + 1]; }
        dMin = Math.min(dMin, dx * dx + dy * dy + dz * dz); n++;
      }
      if (n || c.n) { c.canopy.instanceMatrix.addUpdateRange(0, n * 16); c.canopy.instanceMatrix.needsUpdate = true; seatUpload(c.seat, n); if (c.lean) leanUpload(c.lean, n); }
      c.n = c.canopy.count = n; total += n;
      c.canopy.visible = n > 0 && (this.leafOn?.[id] ?? 1) > 0;
      if (c.twigs) { c.twigs.count = n; c.twigs.visible = n > 0; }   // bare crowns keep their twigs
      if (c.roots) { c.roots.count = n; c.roots.visible = n > 0 && dMin < ROOT_R2; }   // a draw only while one of its trees is within the roots' reach
    }
    this.closeCount = total;
  }
  // The leaf level's radius from the body scale (bodyScale.js; Vegetation subscribes in its constructor).
  setBodyScale(v) {
    const R = leafRadius(v); this.lodU.leafR.value.set(R, leafBand(R)); this.leafDirty = true;
  }
  // Per frame (from updateClose): step the geometry being built, and when the camera has moved 0.5 m or the close set
  // or the season changed, choose the trees that draw leaves (nearest first, within LEAF_FRAME_CAP quads and LEAF_TREES
  // trees), give each a mesh from the pool on its (species, seed) geometry with the close instance's matrix, and flag
  // their close instances (leafHand).
  updateLeaves(eye) {
    this.leafFrame++;
    if (this.leafJob) this.stepLeafJob();
    if (!this.leafDirty && this.lastLeaf && this.lastLeaf.distanceToSquared(eye) < 0.25) return;
    this.leafDirty = false; (this.lastLeaf ||= new THREE.Vector3()).copy(eye);
    const LR = this.lodU.leafR.value, reach = LR.x + LR.y, cands = [];
    for (const [id, arr] of Object.entries(this.meshes)) {
      const mat = this.leafMat[id]; if (!mat || mat.userData.off) continue;
      for (const e of arr) {
        const c = e.close; if (!c.n || !c.canopy.visible) continue;
        const bs = c.canopy.geometry.boundingSphere, M = c.canopy.instanceMatrix.array, bx = bs.center.x, by = bs.center.y, bz = bs.center.z;
        for (let i = 0; i < c.n; i++) {
          const o = i * 16, k = Math.max(Math.hypot(M[o], M[o + 1], M[o + 2]), Math.hypot(M[o + 4], M[o + 5], M[o + 6]));
          const x = M[o] * bx + M[o + 4] * by + M[o + 8] * bz + M[o + 12], y = M[o + 1] * bx + M[o + 5] * by + M[o + 9] * bz + M[o + 13], z = M[o + 2] * bx + M[o + 6] * by + M[o + 10] * bz + M[o + 14];
          const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z) - bs.radius * k;
          if (d < reach + LEAF_AHEAD) cands.push([d, id, e, i]);
        }
      }
    }
    cands.sort((a, b) => a[0] - b[0]);
    let quads = 0, trees = 0;
    const flags = new Map();
    for (const [d, id, e, i] of cands) {
      if (trees >= LEAF_TREES) break;
      const L = this.leafEntry(id, e); if (!L || d >= reach) continue;   // beyond reach: only queued, built ahead of need
      if (quads + L.leaves > LEAF_FRAME_CAP) continue;
      let m = this.leafPool[trees];
      if (!m) { m = this.leafPool[trees] = new THREE.Mesh(L.geometry, L.material); m.matrixAutoUpdate = false; m.raycast = () => {}; this.group.add(m); }
      m.geometry = L.geometry; m.material = L.material; m.visible = true;
      m.matrix.fromArray(e.close.canopy.instanceMatrix.array, i * 16); m.matrixWorldNeedsUpdate = true;
      quads += L.leaves; trees++;
      let f = flags.get(e); if (!f) flags.set(e, f = new Set()); f.add(i);
    }
    for (let k = trees; k < this.leafPool.length; k++) this.leafPool[k].visible = false;
    for (const arr of Object.values(this.meshes)) for (const e of arr) {
      const c = e.close, f = flags.get(e), h = c.hand.array, m = Math.max(c.n, c.handN);
      let changed = false;
      for (let i = 0; i < m; i++) { const v = f && f.has(i) ? 1 : 0; if (h[i] !== v) { h[i] = v; changed = true; } }
      c.handN = c.n;
      if (changed) seatUpload(c.hand, m);
    }
    Object.assign(this.leafStats, { trees, quads, built: this.leafCache.size, bytes: [...this.leafCache.values()].reduce((s, L) => s + (L.bytes || 0), 0) });
  }
  // The built leaf geometry of entry e (species id), or null: then it is queued (one at a time; the LRU makes room).
  leafEntry(id, e) {
    const key = `${id}:${e.seed}`, L = this.leafCache.get(key);
    if (L) { L.used = this.leafFrame; return L.geometry ? L : null; }
    if (!this.leafJob) this.leafJob = { key, id, gen: leafGeometrySteps(id, e.seed), ms: 0 };
    return null;
  }
  stepLeafJob() {
    const J = this.leafJob, t0 = performance.now();
    let r;
    do { r = J.gen.next(); } while (!r.done && performance.now() - t0 < LEAF_BUILD_MS);
    J.ms += performance.now() - t0;
    if (!r.done) return;
    this.leafJob = null; this.leafDirty = true;
    const out = r.value;
    if (!out || !out.leaves) { this.leafCache.set(J.key, { geometry: null, used: this.leafFrame }); return; }
    // a hidden holder in the group, so the world's teardown (main.js disposeGpu, a scene traversal) finds the geometry
    const holder = new THREE.Mesh(out.geometry, this.leafMat[J.id]); holder.visible = false; holder.raycast = () => {}; this.group.add(holder);
    this.leafCache.set(J.key, { geometry: out.geometry, material: this.leafMat[J.id], holder, leaves: out.leaves, total: out.total, keep: out.keep, grow: out.grow,
      bytes: out.bytes, used: this.leafFrame, ms: Math.round(J.ms) });
    this.leafStats.buildMs = Math.round(J.ms);
    // the LRU: drop the least recently wanted geometry that no tree draws now
    while (this.leafCache.size > LEAF_LRU) {
      let worst = null, wk = null;
      const drawn = new Set(this.leafPool.filter(m => m.visible).map(m => m.geometry));
      for (const [k, L] of this.leafCache) if (k !== J.key && !drawn.has(L.geometry) && (!worst || L.used < worst.used)) { worst = L; wk = k; }
      if (!worst) break;
      this.dropLeaves(wk);
    }
  }
  dropLeaves(key) {
    const L = this.leafCache.get(key); this.leafCache.delete(key); if (!L?.geometry) return;
    for (const m of this.leafPool) if (m.geometry === L.geometry) m.visible = false;   // reassigned before it is shown again
    this.group.remove(L.holder);
    L.geometry.dispose();
  }
  // Releases the leaf level (geometries, the body-scale hook). The world's teardown disposes the rest with the scene.
  dispose() {
    this.offBody?.(); this.offBody = null; this.leafJob = null;
    for (const k of [...this.leafCache.keys()]) this.dropLeaves(k);
    for (const m of this.leafPool) this.group.remove(m);
    this.leafPool = [];
  }
}
