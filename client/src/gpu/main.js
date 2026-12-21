// The WebGPU port's entry page (client/webgpu.html; docs/webgpu-port.md): a tile's terrain and sky drawn by three's
// WebGPURenderer from the client's own CPU code (tilepackage.js loadTile, atmosphere.js Atmosphere, terrain.js Terrain
// and its chunk and fine-mesh builds, season.js) and the node materials of client/src/gpu/. Nothing here is the game:
// a held or slowly orbiting camera, the hour and date from the query, and a harness API on window.__wg for the
// comparisons against the WebGL client (scratch/webgpu-port/).
import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { loadTile } from '../tilepackage.js';
import { runSliced } from '../slice.js';
import { Atmosphere, uniforms as atmo } from '../atmosphere.js';
import { windUniforms } from '../wind.js';
import { barkUniforms } from '../treegen.js';
import { Terrain } from '../terrain.js';
import { SEASON_LOOK, seasonOfDate, sunDirection, parseDate, setSeasonMonths } from '../season.js';
import { syncShared } from './shared.js';
import { groundMaterial } from './terrain.js';
import { portMicro, microTargets } from './micro.js';
import { SkyDomeGPU } from './sky.js';
import { Shadows, forgetQueuedCasters } from '../shadows.js';
import { shadowCoordinates, aoDiscMaterial, aoDiscGeometry } from './shadows.js';
import { glMipped } from './diag.js';
import { Vegetation, crownPlan, CLOSE_MOVE } from '../vegetation.js';
import { portVegetation, shadowNodeMaterials, syncInstances, updateTreeLights } from './vegetation.js';
import { portLeaves } from './leaves.js';
import { settleLeaves } from './leafSums.js';
import { Impostors } from '../impostors.js';
import { portFar, farCasterMaterial } from './impostors.js';
import { farOnly, farSums } from './farOnly.js';
import { ShrubField, ClumpField } from '../shrubfield.js';
import { terrainHeight, Grass } from '../grass.js';
import { portShrubs, shrubSum, shrubShadowMaterials } from './shrubfield.js';
import { twigSums, atlasSum, buildAt, resetTwigs } from './shrubSums.js';
import { portGrass, shellSums } from './grass.js';
import { portCards, cardMaterial } from './grassCards.js';
import { portBlades, BLADE_SETS, BODY_SETS } from './grassBlades.js';
import { portSheets } from './grassSheets.js';
import { Rocks, NEAR_SET, NEAR_R, NEAR_W, FAR_SET, FAR_R1 } from '../rocks.js';
import { Water } from '../water.js';
import { portRocks, rockShadowMaterials } from './rocks.js';
import { rockSums, rockDiffer } from './rockSums.js';
import { portWater } from './water.js';
import { waterSums, waterDiffer, waterMeshes, WATER_PARTS } from './waterSums.js';
import { Animals, SELF_LIT } from '../animals.js';
import { portAnimals, animalShadowMaterials } from './animals.js';
import { animalMeshes, animalKind, animalSums, liveSums, animalDiffer, modelOf, liveRows, geoSum, INST_ATTRS } from './animalSums.js';
import { Forbs } from '../forbs.js';
import { portForbs } from './forbs.js';
import { Emergents } from '../emergents.js';
import { portEmergents } from './emergents.js';
import { Litter } from '../litter.js';
import { portLitter } from './litter.js';
import { Fruit } from '../fruit.js';
import { portFruit } from './fruit.js';

const P = new URLSearchParams(location.search);
const OUT = P.get('out') === 'pass' ? 'pass' : 'material';
// the species planted (docs/webgpu-port.md, module 4): ?trees=<id>, a comma-separated list, or all (every species the
// tile plants, Vegetation's own ids); ?trees=0 plants none. Default Douglas-fir, the first species ported
const TREES = P.get('trees') ?? 'pseudotsuga_menziesii';
const TREE_IDS = TREES === 'all' || TREES === '0' ? null : TREES.split(',').filter(Boolean);
// the mid tier: ?mid=casters its shadow casters only (the ellipsoids, the mid meshes kept out of the main camera)
const MID = P.get('mid') || null;
// ?close=1: the close tier too (the close cards, twigs and roots within CLOSE_R of the camera; the client's copyClose
// fills the set, the leaf level is not ported)
const CLOSE = P.get('close') === '1';
// &leaves=1 with ?close=1: the close tier's leaf level on node materials (gpu/leaves.js; docs/webgpu-port.md, "The leaf level")
const LEAVES = CLOSE && P.get('leaves') === '1';
// the far tier (impostors): ?far=1 that species' far trees (the client's Impostors, its records kept to the species by
// farOnly), ?far=all every species'; the atlas is baked by the client's own code in a WebGL context of its own
const FAR = P.get('far') || null; const FAR_CASTERS = FAR && P.get('farc') !== '0';
// ?shrubs=1: the shrub field (shrubfield.js ShrubField, module 6), built alone from the tile with grass.js's own ground
// function and the three of grass's uniforms it reads (heightScale, heads, dry: grass's season, set from the held state);
// its far and near programs, its twig shrubs (close meshes and pictures; ?twigs=0 leaves the pictures unbaked, so the
// twig shrubs are domes past their hand-over) and its shadow casters and contact AO (?shc=0 leaves them out) on node
// materials (gpu/shrubfield.js)
// ?grass=1 (module 7, part 1): the client's own Grass built on the page (grass.js: its placement, its uniforms and its
// season, applyLook), none of its meshes drawn yet; the shrub field is then grass's own (grass.shrubs), its season grass's
const GRASS = P.get('grass') === '1';
// with ?grass=1 the client's Grass.update runs each frame (module 7, part 1) and its parts are drawn as they are ported
// (gpu/grass.js): the sward shells (part 2; &shells=0 leaves them out), the cards (part 4, gpu/grassCards.js: the three card
// fields and the tussocks' shadow casters; &cards=0 leaves them out), the blades (part 5, gpu/grassBlades.js: the near, close
// and ground tiers' seven sets and the body tier's two; &blades=0 leaves them out), the sward sheets (part 6, gpu/grassSheets.js;
// &sheets=0 leaves them out)
const SHELLS = GRASS && P.get('shells') !== '0', CARDS = GRASS && P.get('cards') !== '0', BLADES = GRASS && P.get('blades') !== '0';
const SHEETS = GRASS && P.get('sheets') !== '0';
// ?rocks=1 (module 8): the client's own Rocks (rocks.js: its plans, fills, seats and casters) on node materials (gpu/rocks.js),
// with the client's Water built (never drawn) for the white water's emergent rocks it places; &rkc=0 leaves their casters out
const ROCKS = P.get('rocks') === '1', ROCK_CASTERS = ROCKS && P.get('rkc') !== '0';
// ?water=1 (module 9): the client's own Water (water.js: its ponds, streams, dry beds, white water walk and emergent rocks,
// and its falls, waterfall.js) drawn on node materials (gpu/water.js); &ponds=0, &streams=0 (the ribbons and the dry beds),
// &falls=0 leave a part out
// the animals (module 10): the client's own Animals, its drawn meshes of the ported paths on node materials (part 1: the
// skin path, vertex coloured; part 2: its casters, &acast=0 leaves them out, and the planar shadows, &aplanar=0); its AI
// never runs, the harness sets every drawn mesh to the game's state (applyState)
const ANIMALS = P.get('animals') === '1', ANIMAL_CASTERS = ANIMALS && P.get('acast') !== '0';
const ANIMAL_KINDS = ['skin', ...(P.get('aplanar') === '0' ? [] : ['planar'])];
// part 3: the part rig and the procedural bodies (gpu/animalParts.js: kinds 'rig' and 'part', their casters, and a part
// model's planar shadow 'planarPart'); &arig=0 leaves them out
if (ANIMALS && P.get('arig') !== '0') ANIMAL_KINDS.push('rig', 'part', ...(P.get('aplanar') === '0' ? [] : ['planarPart']));
// part 5: the textured tiers (gpu/animalHero.js: kind 'hero', the hero pool's and the part rig's, with their casters, the hero
// pool's stale ones as the game draws them); &ahero=0 leaves them out
if (ANIMALS && P.get('ahero') !== '0') ANIMAL_KINDS.push('hero');
// part 6: the reptiles and the snakes (gpu/animalReptiles.js, on gpu/animalParts.js's materials), their casters; &areptile=0 leaves them out
if (ANIMALS && P.get('areptile') !== '0') ANIMAL_KINDS.push('reptile', 'snake');
const ANIMAL_CASTING = ['skin', 'rig', 'part', 'hero', 'reptile', 'snake'];
// ?spirit=1 (the spirit's view, spirit.js): the client's own SpiritControl drawing the frame (the block before 'ready'); &post=0 without its post pass
const SPIRIT = P.get('spirit') === '1';
const WEATHER = P.get('weather') === '1';
const WATER = P.get('water') === '1', WATER_ON = { ponds: P.get('ponds') !== '0', streams: P.get('streams') !== '0', falls: P.get('falls') !== '0' };
// the ground cover (docs/webgpu-port.md, "The ground cover"): ?forbs=1 the client's own Forbs on node materials (gpu/forbs.js)
const FORBS = P.get('forbs') === '1';
// ?emergents=1 the client's own Emergents on node materials (gpu/emergents.js)
const EMERGENTS = P.get('emergents') === '1';
// ?litter=1 the client's own Litter on node materials (gpu/litter.js); &scale= its body scale (default 0.39: it draws under 0.6)
const LITTER = P.get('litter') === '1';
// ?fruit=1 the client's own Fruit on node materials (gpu/fruit.js); &body=<species code> the body it is in fruit for
const FRUIT = P.get('fruit') === '1';
// the senses' overlays (docs/webgpu-port.md, "The senses' overlays"): ?scent=1, ?sniff=1, ?forage=1, ?quarry=1, ?sight=1, ?carrion=1 the client's own classes on node materials (gpu/scent.js, ...)
const SENSES = ['scent', 'sniff', 'forage', 'quarry', 'sight', 'carrion'].filter(k => P.get(k) === '1');
// the games' overlays (docs/webgpu-port.md, "The games' overlays"): ?dig=1, ?acorns=1, ?roads=1, ?first=1 the client's own classes on node materials (gpu/dig.js, ...)
const GAMES = ['dig', 'acorns', 'roads', 'first', 'highlights'].filter(k => P.get(k) === '1');   // (highlights: sight's highlighted bodies, with ?sight=1&animals=1)
// the trees' last pieces (docs/webgpu-port.md, "The trees' last pieces"): ?closelife=1 the client's own CloseLife (closeLife.js) on node
// materials (gpu/treeLife.js); ?sqcut=1 the squirrel's cut on the canopy and twig materials (gpu/squirrelCut.js); ?dens=1 (with
// ?dig=1) the dig's dens (digDen.js: the silhouette and the plans' outlines) on node materials
const CLOSELIFE = P.get('closelife') === '1', SQCUT = P.get('sqcut') === '1', DENS = P.get('dens') === '1';
// the switch's plumbing (docs/webgpu-port.md, "The switch's plumbing"): ?trails=1 the herds' trails written into the ground data (gpu/trails.js);
// ?release=1 static arrays released once uploaded (gpu/release.js; release=dry counts them, dropping none; release=manual on frameCheck alone)
// ?ftimer=1 the frame's GPU time by timestamps (gpu/frameTimer.js; ftimer=scale feeds it to the client's adaptive RenderScale, &budget=);
// ?devloss=1 the device's loss watched (devloss=reload builds the page again on a loss)
// ?upload=1 the whole-texture uploads' stall measured (upload.measure()), against banded writeTexture
const PLUMB = { trails: P.get('trails') === '1', release: P.get('release'), ftimer: P.get('ftimer'), devloss: P.get('devloss'), upload: P.get('upload') === '1' };
const SHRUBS = P.get('shrubs') === '1' || GRASS, TWIGS = SHRUBS && P.get('twigs') !== '0', SHRUB_CASTERS = SHRUBS && P.get('shc') !== '0';
const $status = document.getElementById('status');
const status = t => { $status.textContent = t; };

// shadows.js reads these of the vegetation (vegetation.js Vegetation): nothing planted, so no proxies are made
const STUB_VEG = () => ({ meshes: {}, canopyMat: {}, slots: {}, trunkMat: { near: { side: THREE.FrontSide, userData: {} } },
  lodU: { lodEye: { value: new THREE.Vector3() } }, group: new THREE.Group(), nearVersion: 0, version: 0 });

async function main() {
  // alpha: an opaque canvas on WebGPU (the far impostors' alpha to coverage writes partial alpha, which toDataURL would
  // un-premultiply in a capture; the screen shows the stored RGB over the page's black either way). ?alpha=1 three's default
  const renderer = new WebGPURenderer({ antialias: true, alpha: P.get('alpha') === '1', powerPreference: 'high-performance', forceWebGL: P.get('gl') === '1', trackTimestamp: P.get('ts') !== '0', stencil: P.get('asil') === '1' });   // (stencil: the animals' herd silhouettes, module 10 part 7, &asil=1)
  renderer.setPixelRatio(+(P.get('pr') || Math.min(devicePixelRatio, 1.5))); renderer.setSize(innerWidth, innerHeight);
  if (OUT === 'material') {
    // tone mapping and the sRGB encode in each material, straight onto the 4x multisampled canvas, as the WebGL client
    // does; with ACES set here three would draw into a half-float target and tone map in an output pass instead
    renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  } else { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace; }
  document.body.appendChild(renderer.domElement);
  await renderer.init();
  if (P.get('flipy') === '1') (await import('./flipy.js')).flipMainPass(renderer);   // a prototype (docs/webgpu-port.md, "The eye-level ground on WebGPU, traced")
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  status(`${backend}: loading tile…`);

  const tile = await loadTile(P.get('tile'));
  setSeasonMonths(tile.manifest?.layers?.['climate.normals']?.season_months ?? null);
  const scene = new THREE.Scene();
  const atmosphere = new Atmosphere(tile);
  if (P.get('glmips') === '1') atmo.cloudNoise.value = glMipped(atmo.cloudNoise.value);
  status(`${backend}: building terrain…`);
  const terrain = new Terrain(tile); await runSliced(terrain.build(), 'terrain'); scene.add(terrain.group);
  await terrain.detail?.ready;   // the near-detail arrays in place before the materials compile (shared.js st)
  if (P.get('daniso')) for (const k of ['detailAlbedo', 'detailNormal']) terrain.uniforms[k].value.anisotropy = +P.get('daniso');   // a diagnostic (docs/webgpu-port.md, "The CPU side")
  // The sun's cascaded shadows: shadows.js's own Shadows (its targets, proxies and update() scheduling unchanged), drawn
  // by this renderer. Only the terrain exists on the page, so the vegetation and the raven are empty stand-ins and the
  // casters are the terrain's back faces, as the WebGL client's terrain proxies are. Made before the ground's materials,
  // so their map nodes are built on the cascades' depth textures (shared.js st). ?shadows=0 leaves them out.
  // The trees: the client's own Vegetation (vegetation.js: its trees, placement, near set and season) planting one
  // species, its near trunks and cards drawn by gpu/vegetation.js's node materials, every other mesh of it hidden. On a
  // tile with a lidar crown list the trees stand on the crowns, as in the client (its crownPlan, then useCrownPlan).
  let veg = null, port = null, far = null, farPort = null, leafPort = null;
  if (TREES !== '0') {
    status(`${backend}: growing ${TREES}…`);
    veg = new Vegetation(tile, scene, atmosphere); if (TREE_IDS) veg.ids = TREE_IDS;
    await runSliced(veg.build(), 'trees');
    const cp = crownPlan(tile), plan = cp ? await cp : null; if (cp) veg.useCrownPlan(plan);
    // the far tier: the client's own Impostors on this tile (its records, its bake in a context of its own, its crown
    // plan, as the client's main.js builds it), drawn by gpu/impostors.js's node materials
    if (FAR) {
      status(`${backend}: baking the far atlas…`);
      far = new Impostors(tile, scene); await runSliced(far.build(null), 'far');
      if (cp) await runSliced(far.useCrownPlan(plan), 'far crowns');
      if (FAR !== 'all') farOnly(far, veg.ids);
      // its shadow casters (a sun-facing crown ellipse per tree beyond the far hand-over, cascade 2): Shadows asks the far
      // tier for their material, so the page's far gives the node one; ?farc=0 leaves them out
      if (FAR_CASTERS) far.casterMaterial = crowns => farCasterMaterial(far, crowns);
    }
  }
  // the shrub field (built before the Shadows, which takes its casters and AO proxy; its node materials after, as they read
  // the contact-AO map the Shadows makes)
  let shrubs = null, shrubPort = null, twigGL = null, grass = null;
  if (GRASS) {
    // built into a scene of its own, which is never drawn: its blades, cards and shells are GLSL materials, not ported yet
    status(`${backend}: grass…`);
    grass = new Grass(tile, new THREE.Scene()); await runSliced(grass.build(), 'grass');
    shrubs = grass.shrubs; scene.add(shrubs.mesh);
    if (SHELLS) scene.add(grass.shells.mesh);
    if (CARDS) for (const f of [grass.tufts, grass.clumps, grass.stalks]) scene.add(f.mesh);
    if (BLADES) for (const k of [...BLADE_SETS, ...BODY_SETS]) scene.add(grass.sets[k].mesh);
    if (SHEETS) scene.add(grass.sets.sheets.mesh);
  } else if (SHRUBS) {
    status(`${backend}: the shrub field…`);
    shrubs = ShrubField(tile, terrainHeight(tile), { heightScale: { value: 1 }, heads: { value: 1 }, dry: { value: 1 } });
    scene.add(shrubs.mesh);
  }
  // the rocks (before the Shadows, which their casters' seam reads; the water's emergent rocks are in their plans)
  let rocks = null, rockPort = null, water = null, waterPort = null, waterRec = null;
  if (ROCKS || WATER) {
    status(`${backend}: water…`);
    water = new Water(tile, WATER ? scene : new THREE.Scene()); await runSliced(water.build(), 'water');
    // (its records summed before anything is drawn: water.js releases most arrays after their upload)
    if (WATER) { waterRec = waterSums(water); await water.profileReady; waterPort = portWater(water, WATER_ON); }
  }
  if (ROCKS) {
    status(`${backend}: rocks…`);
    rocks = new Rocks(tile, scene, atmosphere); rockPort = portRocks(rocks);
    if (!ROCK_CASTERS) rocks.registerCasters = () => {};
  }
  // the animals (before the Shadows: the casters their meshes queue are taken by it once every drawn model has loaded,
  // through the caster seam, animalShadowMaterials; with &acast=0 they are forgotten, as part 1 did)
  let animals = null, animalPort = null;
  if (ANIMALS) {
    status(`${backend}: animals…`);
    animals = new Animals({ tile, scene, flight: {}, veg: veg || STUB_VEG(), atmosphere, camera: new THREE.PerspectiveCamera() });
    await Promise.all(Object.values(animals.drawn).map(st => st.loading).filter(Boolean));   // (each resolves, a failed load too: the procedural model stays)
    await new Promise(r => setTimeout(r, 0));   // setMesh's own continuation (its casters queued) after each load
    if (!ANIMAL_CASTERS) forgetQueuedCasters();
    animals.tagGroup.visible = false;
    for (const { mesh } of Object.values(animalMeshes(animals))) mesh.visible = false;   // nothing drawn until a state is applied
    animalPort = portAnimals(animals, { kinds: ANIMAL_KINDS });
  }
  shadowCoordinates(renderer);
  // with the trees or the shrubs, the Shadows takes their casters and contact-AO discs as node materials (shadows.js's
  // nodeMaterials); the shrub field's through grass.shrubs, as the client's Shadows reaches it, and with the cards the
  // tussocks' (grass.clumps) through the same clump seam
  // (the casters' seam is one function: the rocks' first, then the animals' for what is not a rock)
  const rockSeam = rockPort ? rockShadowMaterials(rockPort) : null, animalSeam = animalPort && ANIMAL_CASTERS ? animalShadowMaterials(animalPort) : null;
  const casterSeam = rockSeam || animalSeam ? { caster: (material, src) => rockSeam?.caster(material, src) || animalSeam?.caster(material, src) || null } : {};
  const nodeMats = veg || shrubs || rocks || animalSeam ? { ...shadowNodeMaterials(), ...shrubShadowMaterials(), ...casterSeam } : null;
  const shadows = P.get('shadows') === '0' ? null : new Shadows({ renderer, scene, tile, terrain, veg: veg || STUB_VEG(), raven: { group: new THREE.Group(), mixer: null }, far: FAR_CASTERS ? far : null,
    grass: SHRUB_CASTERS ? { shrubs, clumps: CARDS ? grass.clumps : null } : null, nodeMaterials: nodeMats });
  // the cascade cameras in this renderer's coordinates from the start, so the first maps' matrices are made as later ones
  // (three sets a camera's coordinate system when it first renders with it, after Shadows.update has made the matrix)
  if (rockPort) rockPort.shadows = shadows;
  if (animalPort) animalPort.shadows = ANIMAL_CASTERS ? shadows : null;
  if (shadows) for (const c of [...shadows.cascades.map(c => c.cam), shadows.ao.cam]) { c.coordinateSystem = renderer.coordinateSystem; c.updateProjectionMatrix(); }
  // the node materials, over terrain.uniforms (the GLSL ShaderMaterials' own uniform objects)
  const mats = new Map([[terrain.material, groundMaterial(terrain.uniforms, { output: OUT })]]);
  if (terrain.materialNoCliff) mats.set(terrain.materialNoCliff, groundMaterial(terrain.uniforms, { noCliff: true, output: OUT }));
  terrain.group.traverse(o => { if (o.isMesh && mats.has(o.material)) o.material = mats.get(o.material); });
  // the micro patch (terrain.js MicroPatch, its CPU side unchanged): its bakes and its mesh on node materials, and the
  // renderer and camera handed in (gpu/micro.js). ?micro=0 parks it, so the fine mesh shows beneath
  // (after the camera, below)
  const microOn = !!terrain.micro && P.get('micro') !== '0';
  if (!microOn) terrain.setMicro(false);
  // the fine mesh's attributes as static: r186.1's WebGPU path re-uploads a DynamicDrawUsage attribute on every render
  // (Attributes.update), 414 KB a frame here, where WebGL uploads on a version change only; the fine mesh sets
  // needsUpdate when it rebuilds, so static draws the same (docs/webgpu-port.md, "The CPU side"). ?dyn=1 keeps three's way
  if (P.get('dyn') !== '1') for (const a of Object.values(terrain.fine?.geo.attributes ?? {})) a.setUsage(THREE.StaticDrawUsage);
  const sky = new SkyDomeGPU(scene, renderer, atmosphere, { output: OUT });
  if (shrubs) {
    // the twig shrubs' pictures: the client's own bake (TwigShrubs.bake) in a WebGL context of the page's own, kept for the
    // species the field meets later (docs/webgpu-port.md, module 6 step 2)
    if (TWIGS && shrubs.twigs) twigGL = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false, alpha: true, powerPreference: 'high-performance' });
    shrubPort = portShrubs(shrubs, { bakeRenderer: twigGL });
  }
  const grassPort = grass ? portGrass(grass, { renderer, shells: SHELLS }) : null;
  const cardPort = grass && CARDS ? portCards(grass) : null;   // (after portGrass: the atlas made)
  const bladePort = grass && BLADES ? portBlades(grass) : null;
  const sheetPort = grass && SHEETS ? portSheets(grass) : null;   // (after portGrass: the atlas made)

  const photo = tile.groundTextureImage || tile.imageryTextureImage;
  const imagery = P.get('base') !== 'rewilded' && photo;
  terrain.useLitter = photo === tile.groundTextureImage;
  terrain.setTexture(imagery ? photo : tile.textureImage); terrain.setImagery(!!imagery, tile.imageryRef);
  const date = parseDate(P.get('date')) || new Date();
  await runSliced(terrain.setDateSteps(date), 'season colour');
  const season = seasonOfDate(date), look = SEASON_LOOK[season];
  // grass's season for the date, by grass's own code (Grass.update's look key, then applyLook): its palettes and the three
  // values the shrub field reads (heightScale, heads, dry; the field takes its foothill shrubs' season from dry)
  if (grass) grass.applyLook(look);
  if (veg) { await runSliced(veg.setLookSteps(look), 'trees season'); port = portVegetation(veg, veg.ids, { mid: MID, close: CLOSE }); if (LEAVES) leafPort = portLeaves(veg, veg.ids); }
  if (far) { far.setSeason(season); farPort = portFar(far); }
  const state = { hour: +(P.get('hour') || 10), held: false, hold: false };

  const camera = new THREE.PerspectiveCamera(+(P.get('fov') || 50), innerWidth / innerHeight, 0.5, 60000);
  if (microOn) await portMicro(terrain.micro, renderer, camera, groundMaterial(terrain.uniforms, { output: OUT, micro: microTargets(terrain.micro) }));
  const x = +(P.get('x') || tile.size / 2), z = +(P.get('z') || -tile.size / 2), agl = +(P.get('agl') || 150);
  camera.position.set(x, tile.heights.at(x, -z) + agl, z);
  camera.rotation.order = 'YXZ'; camera.rotation.set(+(P.get('pitch') || -0.15), +(P.get('yaw') || 0), 0);
  if (animals) { animals.camera = camera; animals.camPos = camera.position; }
  if (veg) veg.update(x, z, true);
  if (far) far.update(camera, veg.radius);
  if (rocks) { camera.updateMatrixWorld(); rocks.update(camera); rockPort.sync(); }
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  // the ground cover's frame updates (each module's block below, after the harness, pushes its own)
  const cover = [];
  let last = performance.now(), frames = 0;
  const update = dt => {
    if (!state.held) {
      const sun = sunDirection(tile.latitude, season, state.hour);
      windUniforms.time.value += dt;
      atmosphere.update(dt, sun, look, season, state.hour, camera, null);
      atmosphere.applyWeatherHaze();
      terrain.setLook(look);
    }
    terrain.update(camera.position.x, camera.position.z);
    if (veg && !state.held) veg.update(camera.position.x, camera.position.z);   // (the client's eye is the bird's; here the camera's)
    // the close set as Vegetation.updateClose keeps it, with its leaf level only with &leaves=1 (gpu/leaves.js)
    if (veg && CLOSE && !state.held) { const e = camera.position; veg.lodU.closeEye.value.copy(e);
      if (!veg.lastClose || veg.closeVersion !== veg.nearVersion || veg.lastClose.distanceToSquared(e) >= CLOSE_MOVE * CLOSE_MOVE) { veg.copyClose(e); veg.leafDirty = true; }
      if (LEAVES) veg.updateLeaves(e); }
    if (far && !state.held) far.update(camera, veg.radius);
    // grass's own frame update (its fades, pools, culls, body ring, sheets, cards and shells), which updates the shrub
    // field as the game's does; the shrub field alone without grass
    if (grass && !state.held) grass.update(camera.position.x, camera.position.z, dt, camera, look);
    else if (shrubs && !state.held) shrubs.update(camera, true, null);
    if (rocks && !state.held) rocks.update(camera);
    if (waterPort && !state.held) water.update(dt, look);
    if (!state.held) for (const c of cover) c.update(dt);
    // (before the shadows: a caster whose instance arrays were replaced gets its new material)
    if (rockPort) rockPort.sync();
    sky.update(camera);
    if (veg || rocks || animals) syncInstances();
    if (shadows && !state.held) shadows.update(camera);
    sync();
  };
  // before a render: the trees' instance buffers and lights, then every shared uniform
  const sync = () => { if (animalPort) animalPort.sync(); if (veg || rocks || animals) { syncInstances(); camera.updateMatrixWorld(); updateTreeLights(camera); } if (rockPort) rockPort.sync(); if (farPort) farPort.sync(); if (shrubPort) shrubPort.sync(); if (grassPort) grassPort.sync(); if (cardPort) cardPort.sync(); if (bladePort) bladePort.sync(); if (sheetPort) sheetPort.sync(); syncShared(); };
  const draw = () => renderer.render(scene, camera);
  function frame(now) {
    requestAnimationFrame(frame);
    if (state.hold) return;
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    update(dt); draw();
    if (++frames % 30 === 1) { const i = renderer.info.render; status(`${backend} (${OUT}) ${tile.id}\n${i.drawCalls ?? i.calls} calls, ${((i.triangles || 0) / 1e6).toFixed(2)} M tris`); }
  }
  requestAnimationFrame(frame);

  // ---- the harness (scratch/webgpu-port/): hold a pose and state from the WebGL client, capture, time
  // grass's blade pools and body ring completed about their centres (the same steps as state.js's prep); grass's own
  // update then culls them at the held camera
  const bladeFill = (G, cam) => {
    for (let n = 0; n < 200; n++) { for (const pool of ['near', 'ground']) if (G.last[pool]) G.fill(G.last[pool][0], G.last[pool][1], pool); if (!G.queue.size) break; G.drain(1e9); }
    const B = G.body; if (B?.active && B.last) { for (let n = 0; n < 200; n++) { for (const [k, [i, j]] of B.queue) { B.queue.delete(k); if (!B.cache.has(k)) G.bodyCellData(i, j); } G.bodyFill(B.last[0], B.last[1]); if (!B.queue.size) break; }
      for (let n = 0; n < 2000 && (B.reseat || B.work || (G.tile.heights.micro?.version ?? 0) !== B.microV); n++) G.bodySeat(1e9); }
    for (const s of Object.values(G.sets)) s.sig = NaN;
  };
  // the micro patch's nodes against the game's (state.js microNodes): the record, then the game's put in J
  const microNodes = (J, D) => {
    if (!D) return null;
    const sum = a => { let t = 0; for (let i = 0; i < a.length; i++) t += a[i] * (1 + (i % 97)); return t; };
    let nodes = 0, maxd = 0;
    for (let k = 0; k < J.mat.length; k += 4) { let d = 0; for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(J.mat[k + c] - D.mat[k + c])); if (d > 0) nodes++; maxd = Math.max(maxd, d); }
    const rec = { nodes: nodes ? { differ: nodes, max: +maxd.toPrecision(3) } : 'same', base: sum(J.base) === D.base ? 'same' : 'differs', nrm: sum(J.nrm) === D.nrm ? 'same' : 'differs',
      origin: J.Ox === D.Ox && J.On === D.On && J.nNodes === D.nNodes ? 'same' : 'differs' };
    J.mat.set(D.mat);
    return rec;
  };
  const setSum = S => { const a = S.buf.array, n = S.n * 8; let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return { n: S.n, sum: t }; };
  const setValue = (obj, v) => {
    const cur = obj.value;
    if (typeof cur === 'number' || typeof cur === 'boolean' || cur === null || cur === undefined) obj.value = v;
    else if (Array.isArray(cur)) cur.forEach((c, i) => { if (c?.fromArray) c.fromArray(v[i]); else cur[i] = v[i]; });
    else if (cur.isColor) cur.setRGB(v[0], v[1], v[2]);
    else if (cur.fromArray) cur.fromArray(v);
  };
  const tick = () => new Promise(r => setTimeout(r, 0));
  // the water's uniforms as state.js's dump writes them (the base, every material's own, the falls'), its season
  const waterState = () => {
    const u = {}, put = (pre, o) => { for (const [k, x] of Object.entries(o)) { const v = ser(x.value); if (typeof v === 'number' || Array.isArray(v)) u[pre + k] = v; } };
    put('', water.uniforms);
    for (const [n, m] of [['water.', water.waterMaterial], ['pond.', water.pondMaterial], ['bed.', water.bedMaterial], ['pondBed.', water.pondBedMaterial]])
      for (const k of ['rippleAmp', 'opacity', 'pond', 'classWet', 'hasWater', 'waterPx', 'hasProfile']) if (m.uniforms[k]) put(n, { [k]: m.uniforms[k] });
    if (water.waterfalls?.material) for (const k of ['classWet', 'flow', 'pull0', 'pullK']) put('falls.', { [k]: water.waterfalls.material.uniforms[k] });
    return { u, season: water.season };
  };
  // every cascade and the contact-AO map rendered again at the held state (twice: cascade 0 is double buffered)
  const reshadow = () => { if (!shadows) return; shadows.force = true; shadows.update(camera); sync(); shadows.update(camera); shadows.force = false; sync(); };
  // a uniform's value as state.js's dump writes it (numbers, vectors, arrays of them)
  const ser = v => v == null ? null : typeof v === 'number' ? v : Array.isArray(v) ? v.map(ser) : v.toArray ? v.toArray() : v;
  window.__wg = {
    renderer, scene, camera, terrain, atmosphere, sky, shadows, tile, backend, out: OUT, state, syncShared: sync, veg, port, far, farPort, shrubs, shrubPort, grass, grassPort, cardPort, bladePort, sheetPort, rocks, rockPort, water, waterPort, waterRec, animals, animalPort,
    // state from the WebGL client (scratch/webgpu-port/state.js dumpState): the camera, every shared uniform's value,
    // the dome's own and the exposure; the atmosphere then stops updating, so both draw the same inputs
    async applyState(s) {
      state.hold = true; state.held = true;
      camera.position.fromArray(s.camera.p); camera.quaternion.fromArray(s.camera.q);
      camera.fov = s.camera.fov; camera.near = s.camera.near; camera.far = s.camera.far; camera.aspect = s.camera.aspect;
      camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      if (s.date) { await runSliced(terrain.setDateSteps(new Date(s.date)), 'season colour'); if (grass) grass.applyLook(SEASON_LOOK[seasonOfDate(new Date(s.date))]); }
      // the fine mesh built at once around the held camera (state.js rebuilds the client's the same way)
      terrain.setMicro(!!s.micro);   // the micro patch as the WebGL client's was (state.js prep({ micro: true }))
      // the old square's hole in the coarse chunks closed first: FineTerrain.hole re-indexes a chunk the new square leaves
      // only when given the old square, and cur = null loses it (the page's start square near (5000, -5000) stayed cut out
      // of the chunks it touched, and what lies behind showed through: a sharp patch 1-2 km off at Lamar from 150 m)
      const F = terrain.fine; if (F && s.noFine) terrain.setFine(false); else if (F) { if (F.cur) F.hole(F.cur, { x0: 0, x1: 0, n0: 0, n1: 0 }); F.cur = null; F.job = null; }
      terrain.update(camera.position.x, camera.position.z);
      // the micro patch as the WebGL client's: its side (the body scale: a coyote's 18.75 m on 0.195 m cells, where the
      // page's default body is 24 m on 0.25 m) and its centre (built where the camera was then; it recentres only after
      // a tenth of its side). Built here about the held camera at the default scale, it sampled the same relief on
      // another grid, and the frames differed by ~2 levels of speckle in the near ground's grain
      if (s.micro?.cx !== undefined && terrain.micro) { const M = terrain.micro; M.setScale((s.micro.L / 24) ** 2); const J = M.start(s.micro.cx, s.micro.cn); M.run(J, Infinity);
        // its material nodes as the game's (state.js microNodes): MicroPatch.run reuses a node from the patch before, so the
        // game's carry the duff under the near crowns as litter.js had them when each node was first made, which no fresh
        // build reproduces (docs/webgpu-port.md, "Three differences on the fallback"); the page's own checked against them first
        this.microCheck = microNodes(J, s.micro.nodes);
        M.commit(J); M.job = null; }
      for (const [k, v] of Object.entries(s.uniforms)) if (terrain.uniforms[k] && !terrain.uniforms[k].value?.isTexture) setValue(terrain.uniforms[k], v);
      for (const [k, v] of Object.entries(s.sky)) if (sky.uniformsDict[k]) setValue(sky.uniformsDict[k], v);
      atmosphere.exposure = s.exposure; renderer.toneMappingExposure = s.exposure;
      sync();   // the nodes take the state before the bake draws with them
      for (let i = 0; i < 8; i++) sky.bake.bake(renderer, camera);   // two whole cloud maps, at the held state (state.js does the same)
      sync();
      // the trees as the WebGL client's (state.js prep({ trees })): its LOD, drape and wind uniforms and the species' material
      // values; the page's own near set built about the same eye by the client's code, checked against the client's
      // (treeCheck: equal to the bit, or the differences), then the client's drawn, so both draw the very instances
      this.treeCheck = null;
      if (veg) {
        veg.group.visible = !!s.trees;
        if (s.trees) {
          const T = s.trees, L = veg.lodU;
          for (const k of ['lodEye', 'lodR', 'closeEye', 'closeR']) setValue(L[k], T.lod[k]);
          for (const k of ['time', 'windDir', 'windStrength']) setValue(windUniforms[k], T.wind[k]);
          setValue(barkUniforms.barkWx, T.barkWx);
          if (T.radius) veg.radius = T.radius;
          // the mid and near sets about the client's own centres (lastCenter, lastNear: they rebuild only after MID_MOVE
          // and NEAR_MOVE, so they can lag the eye), then the eye put back (update sets lodEye to the centre it builds about)
          const C = T.midCentre || [T.lod.lodEye[0], T.lod.lodEye[2]], N = T.nearCentre || C;
          veg.update(C[0], C[1], true); veg.refreshNear(N[0], N[1]); setValue(L.lodEye, T.lod.lodEye);
          for (const k of ['seatF', 'seatB', 'seatOn']) setValue(L[k], T.lod[k]);
          const check = this.treeCheck = {};
          for (const [id, D] of Object.entries(T.species)) {
            if (!veg.meshes[id]) { check[id] = 'not planted on the page'; continue; }
            const cm = veg.canopyMat[id].near, bm = veg.barkMat[id].near;
            cm.color.fromArray(D.canopy.color); cm.alphaTest = D.canopy.alphaTest;
            for (const [k, v] of Object.entries(D.canopy.u)) if (cm.userData[k]) setValue(cm.userData[k], v);
            bm.color.fromArray(D.trunk.color); bm.normalScale.fromArray(D.trunk.normalScale); setValue(bm.userData.barkSp, D.trunk.barkSp);
            const c = check[id] = { entries: veg.meshes[id].length, client: D.near.length, n: [], same: true };
            // the mid sets (the page's own, built about the same eye by the client's code) against the client's checksums
            if (D.mid) { const sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
              c.handR = [veg.handR, T.handR]; c.mid = veg.meshes[id].map((e, i) => { const d = D.mid[i]; if (!d || d.seed !== e.seed || d.n !== e.mid.n) return `${e.mid.n}/${d?.n} differs`;
                const dm = sum(e.mid.trunk.instanceMatrix.array, e.mid.n * 16) - d.sum, ds = sum(e.mid.seat.array, e.mid.n) - d.seat;
                if (dm === 0 && ds === 0) return e.mid.n;
                // a small set (the dump carries its positions): the largest offset per axis, and the nearest tree to the eye with y off
                let pos = ''; if (d.pos) { const M = e.mid.trunk.instanceMatrix.array, o = [0, 0, 0]; let near = Infinity;
                  for (let i = 0; i < e.mid.n; i++) for (let k = 0; k < 3; k++) { const q = Math.abs(M[i * 16 + 12 + k] - d.pos[i * 3 + k]); o[k] = Math.max(o[k], q);
                    if (k === 1 && q > 1e-3) near = Math.min(near, Math.hypot(M[i * 16 + 12] - T.lod.lodEye[0], M[i * 16 + 14] - T.lod.lodEye[2])); }
                  // the same trees in another order? both sets sorted by x, z
                  const key = a => Array.from({ length: e.mid.n }, (_, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]]).sort((p, q) => p[0] - q[0] || p[2] - q[2]);
                  const A = key(Array.from({ length: e.mid.n * 3 }, (_, j) => M[Math.floor(j / 3) * 16 + 12 + j % 3])), B = key(d.pos), so = [0, 0, 0];
                  A.forEach((p, i) => p.forEach((v, k) => { so[k] = Math.max(so[k], Math.abs(v - B[i][k])); }));
                  pos = `; xyz off by ${o.map(v => v.toPrecision(2)).join(' ')}, y off from ${near.toFixed(0)} m; sorted, off by ${so.map(v => v.toPrecision(2)).join(' ')}`; }
                return `${e.mid.n}: matrices ${dm.toPrecision(3)}, seat ${ds.toPrecision(3)} off${pos}`; }); }
            veg.meshes[id].forEach((e, i) => {
              const d = D.near[i], N = e.near;
              if (!d || d.seed !== e.seed) { c.same = false; c.n.push('seed?'); return; }
              const m = N.trunk.instanceMatrix.array, eq = d.n === N.n && d.m.every((v, j) => Math.fround(v) === m[j]) && d.seat.every((v, j) => Math.fround(v) === N.seat.array[j]) && d.lean.every((v, j) => Math.fround(v) === N.lean.array[j]);
              c.n.push(N.n === d.n ? d.n : `${N.n}/${d.n}`); if (!eq) c.same = false;
              m.set(d.m); N.seat.array.set(d.seat); N.lean.array.set(d.lean); N.n = d.n;
              N.trunk.count = N.canopy.count = d.n;
              N.trunk.instanceMatrix.needsUpdate = true;
              for (const a of [N.seat, N.lean]) { a.clearUpdateRanges(); a.needsUpdate = true; }
            });
          }
          // the close tier (state.js prep({ close: true })): the client's copyClose about the dumped close eye, from the near
          // set just put in, checked against the client's close sets (counts; checksums of the matrices, seats and leans)
          if (T.close && CLOSE) {
            veg.copyClose(new THREE.Vector3().fromArray(T.lod.closeEye));
            const sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
            for (const [id, D] of Object.entries(T.species)) if (D.close && veg.meshes[id]) check[id].close = veg.meshes[id].map((e, i) => {
              const d = D.close[i], c = e.close, m = sum(c.canopy.instanceMatrix.array, c.n * 16), s = sum(c.seat.array, c.n), l = c.lean ? sum(c.lean.array, c.n * 2) : 0;
              return d && d.n === c.n && d.m === m && d.seat === s && d.lean === l ? c.n : `${c.n}/${d?.n}: matrices ${(m - d?.m).toPrecision(3)}, seat ${(s - d?.seat).toPrecision(3)}, lean ${(l - d?.lean).toPrecision(3)} off`; });
          }
          veg.nearVersion++; port.hide(); syncInstances();
          // the far tier as the client's (state.js prep({ far: true })): its rebuild about the same centre at the same
          // radius, its eye, season colours and thinning; the records it put in each mesh checked against the client's
          if (far && s.far) {
            const F = s.far, u = far.uniforms;
            far.center = null; far.R = null; far.update({ position: new THREE.Vector3(F.center[0], 0, F.center[1]) }, F.R);
            u.eye.value.fromArray(F.eye);
            u.tint.value.forEach((t, i) => t.fromArray(F.tint[i])); u.leafT.value.forEach((t, i) => t.fromArray(F.leafT[i]));
            const mine = farSums(far);
            check.far = { records: [far.nRecords, F.records], count: [far.count, F.count], castCount: [far.castCount, F.castCount],
              meshes: mine.map((m, i) => m[0] === F.sums[i][0] && m[1] === F.sums[i][1] ? m[0] : `${m[0]}/${F.sums[i][0]} sum ${(m[1] - F.sums[i][1]).toPrecision(3)}`),
              uniforms: ['thin', 'nearRadius', 'crownKeep', 'grid', 'frame', 'vext', 'hrange', 'needle'].filter(k => JSON.stringify(ser(u[k].value)) !== JSON.stringify(F.u[k])) };
            farPort.sync();
          }
          if (far) far.group.visible = !!s.far;
          if (shadows && T.aoCentre) { const A = shadows.ao; A.centre = new THREE.Vector3().fromArray(T.aoCentre); A.version = 'held'; shadows.updateAO(camera); }
        }
        sync();
      }
      // the sun's shadows at the held state when the WebGL client's were on (state.js prep({ shadows: true })): every
      // cascade rendered, twice, so the double-buffered cascade 0 shows a map of this state (state.js does the same)
      // the WebGL client's test casters (state.js prep({ towers: true })), into this page's shadow scene the same way
      if (s.towers && shadows) {
        const mat = new THREE.MeshBasicMaterial({ colorWrite: false });
        for (const [x, y, z, h, w] of s.towers) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat); m.position.set(x, y + h / 2 - 1, z); m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.layers.mask = 2 | 4 | 8; m.frustumCulled = false; shadows.scene.add(m); }
      }
      // the WebGL client's test contact-AO discs (state.js prep({ ao: true })), drawn into this page's AO map about the
      // same centre, so both maps hold the same texels
      if (s.ao && shadows) {
        const mat = aoDiscMaterial(), A = shadows.ao;
        for (const [x, y, z, r] of s.ao.discs) { const m = new THREE.InstancedMesh(aoDiscGeometry(r), mat, 1); m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, y, z)); m.frustumCulled = false; m.matrixAutoUpdate = false; A.scene.add(m); }
        A.centre = new THREE.Vector3().fromArray(s.ao.centre); A.version = 'held'; shadows.updateAO(camera); sync();
      }
      // the shrub field as the WebGL client's (state.js prep({ shrubs: true })): its own uniforms' values (grass's season
      // among them), its cells gathered about the client's own centre (field.last: it moves only after REFILL_MOVE), every
      // cell in range generated at once, then its instance records about the held camera checked against the client's
      // (shrubCheck: the count and a checksum). The ClumpField's own update, not the ShrubField's wrapper, whose season
      // (fhSeason) would overwrite the dumped colours
      // grass as the WebGL client's (state.js prep({ grass })): its body scale, then its own frame update once at the held
      // camera (dt 0) before the shrub field's state goes in (the update runs the field's own, which the dump overrides
      // below); then every grass uniform not the terrain's against the client's (grassCheck: the per-frame fades among
      // them), and the shells' grid rebuilt about the client's centre and checked (its attributes' sums)
      this.grassCheck = null;
      if (grass && s.grass) {
        const Gs = s.grass, look0 = SEASON_LOOK[seasonOfDate(new Date(s.date || Date.now()))];
        grass.body.scale = Gs.body.scale; camera.updateMatrixWorld(true);
        // the body ring's fade as the client's last ring left it (grass.js updateBody sets it only when a ring runs, and the
        // client's may have run before the pose and be off now): it draws nothing while the ring is off
        if (Gs.body.R) grass.uniforms.bodyFade.value.set(0.75 * Gs.body.R, Gs.body.R);
        grass.update(camera.position.x, camera.position.z, 0, camera, look0);
        const S = grass.shells; if (Gs.shells?.centre) { S.build(Gs.shells.centre[0], Gs.shells.centre[1]); S.update(camera, camera.position.y - grass.ground(camera.position.x, -camera.position.z), grass.uniforms.heightScale.value); }
        S.mesh.visible = S.mesh.visible && !!Gs.shells?.on;
        const sv = v => ArrayBuffer.isView(v) ? Array.from(v) : ser(v), differ = [];
        for (const [k, v] of Object.entries(Gs.u)) if (JSON.stringify(sv(grass.uniforms[k]?.value)) !== JSON.stringify(v)) differ.push(k);
        const mine = shellSums(S), su2 = {}; for (const k of ['aglFade', 'shellH']) su2[k] = [S.uniforms[k].value, Gs.shells?.u?.[k]];
        this.grassCheck = { keys: Object.keys(Gs.u).length, differ: differ.length ? differ.map(k => [k, sv(grass.uniforms[k]?.value), Gs.u[k]]) : 'none',
          shells: Gs.shells ? { same: ['pos', 'nrm', 'dens', 'visible'].every(k => mine[k] === Gs.shells.sums[k]) && JSON.stringify(mine.centre) === JSON.stringify(Gs.shells.sums.centre), mine, theirs: Gs.shells.sums, u: su2 } : null };
        // the cards (part 4): each card field gathered about the client's centre, every cell in range generated, then its
        // records about the held camera summed against the client's (its count and checksum, its cells, its own uniforms)
        if (Gs.cards && cardPort) {
          this.grassCheck.cards = {};
          for (const [k, D] of Object.entries(Gs.cards)) {
            const f = grass[k], H = f.tile.habitat.img.width, todo = () => f.cells.some(([, i, j]) => !f.cache.has(j * H + i));
            if (D.last) { f.last = D.last.slice(); f.gather(D.last[0], D.last[1]); f.sig = NaN;
              for (let n = 0; n < 4000; n++) { ClumpField.prototype.update.call(f, camera, true, null); if (!todo()) break; }
              ClumpField.prototype.update.call(f, camera, true, null); }
            f.mesh.visible = D.visible;
            const m = shrubSum(f), du = [];
            for (const [q, v] of Object.entries(D.u)) if (JSON.stringify(ser(f.uniforms[q]?.value)) !== JSON.stringify(v)) du.push([q, ser(f.uniforms[q]?.value), v]);
            this.grassCheck.cards[k] = { n: [m.n, D.n], sum: m.sum === D.sum ? 'same' : (m.sum - D.sum).toPrecision(4), cells: [f.cells.length, D.cells], visible: [f.mesh.visible, D.visible], u: du.length ? du : 'same' };
          }
          cardPort.sync();
        }
        // the blades (part 5): the pools filled about the client's centres with every cell in range generated, the body
        // ring about the client's with its cells and seats done, then each set culled at the held camera and its records
        // summed against the client's (state.js bladeFill: the same steps the client took before its dump)
        if (Gs.blades && bladePort) {
          grass.last = { near: Gs.blades.last.near?.slice() ?? null, ground: Gs.blades.last.ground?.slice() ?? null };
          if (Gs.blades.body) grass.body.last = Gs.blades.body.slice();
          grass.body.cache.clear(); grass.body.queue.clear();   // (made again, as state.js does: cells made with the micro patch on keep its heights)
          bladeFill(grass, camera); grass.update(camera.position.x, camera.position.z, 0, camera, look0);
          const D = Gs.blades.sets, out = {};
          for (const k of Object.keys(D)) { const S = grass.sets[k], m = setSum(S);
            if (!S.mesh.visible && !D[k].visible) continue;   // (a hidden set is not culled, and keeps whatever it last held)
            if (m.n !== D[k].n || m.sum !== D[k].sum || S.mesh.visible !== D[k].visible) out[k] = { mine: [m.n, m.sum, S.mesh.visible], theirs: [D[k].n, D[k].sum, D[k].visible] }; }
          this.grassCheck.blades = { sets: Object.keys(D).length, differ: Object.keys(out).length ? out : 'none', n: Object.fromEntries(Object.entries(D).map(([k, v]) => [k, v.n])) };
          bladePort.sync();
        }
        // the sward sheets (part 6): staged about the client's centre with every block made, culled at the held camera, and
        // their records summed against the client's (state.js: the same steps)
        if (Gs.sheets && sheetPort) {
          grass.update(camera.position.x, camera.position.z, 0, camera, look0);
          if (Gs.sheets.last) { grass.sheetLast = Gs.sheets.last.slice(); grass.sheetFill(grass.sheetLast[0], grass.sheetLast[1], 1e9); }
          const S = grass.sets.sheets; S.sig = NaN; grass.cull(camera);
          const m = setSum(S), D = Gs.sheets.set;
          this.grassCheck.sheets = ((!S.mesh.visible && !D.visible) || (m.n === D.n && m.sum === D.sum && S.mesh.visible === D.visible)) ? { same: true, n: m.n, visible: S.mesh.visible } : { mine: [m.n, m.sum, S.mesh.visible], theirs: [D.n, D.sum, D.visible] };
          sheetPort.sync();
        }
        grassPort.sync(); sync();
      }
      this.shrubCheck = null;
      if (shrubs) {
        shrubs.mesh.visible = !!s.shrubs;
        if (s.shrubs) {
          const S = s.shrubs, SU = shrubs.uniforms;
          for (const [k, v] of Object.entries(S.u)) { const o = SU[k]; if (!o || o.value?.isTexture) continue; if (ArrayBuffer.isView(o.value)) o.value.set(v); else setValue(o, v); }
          shrubs.last = S.last.slice(); shrubs.gather(S.last[0], S.last[1]); shrubs.sig = NaN;
          const H = shrubs.tile.habitat.img.width, todo = () => shrubs.cells.some(([, i, j]) => !shrubs.cache.has(j * H + i));
          camera.updateMatrixWorld(true);
          for (let k = 0; k < 2000; k++) { ClumpField.prototype.update.call(shrubs, camera, true, null); if (!todo()) break; }
          ClumpField.prototype.update.call(shrubs, camera, true, null);
          const mine = shrubSum(shrubs);
          this.shrubCheck = { n: [mine.n, S.n], sum: mine.sum === S.sum ? 'same' : (mine.sum - S.sum).toPrecision(4), last: [shrubs.last, S.last], cells: [shrubs.cells.length, S.cells] };
          // the twig shrubs as the client's (state.js prep: its twigs on): the page's TwigShrubs emptied, each variant the client
          // built built again at the client's scRef, the client's samples of the field (they set the pictures' sizes), the
          // pictures baked by the client's own bake in the page's GL context and summed before their first upload, then the
          // close sets about the held camera; each checked against the client's (twigCheck)
          const T = shrubs.twigs;
          if (T && S.twigs && twigGL) {
            const D = S.twigs; resetTwigs(T);
            T.samples = new Map(D.samples.map(([fk, H, R]) => { const h = []; H.forEach((a, i) => { if (a) h[i] = a; }); return [fk, { H: h, R, baked: false }]; }));
            for (const [fk, names] of D.kinds) { const K = T.kind(fk); for (const [name, sc] of names) { const v = K.variants.find(x => x.name === name); if (v && sc != null) buildAt(T, v, sc); } }
            for (const c of shrubs.cache.values()) T.scanned.add(c);
            T.bake(twigGL);
            const atlas = atlasSum(shrubs.uniforms);
            T.last = null; T.update(camera);
            const mine = twigSums(T), theirs = D.sets, eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
            const sets = Object.keys({ ...mine, ...theirs }).filter(k => !eq(mine[k], theirs[k])).map(k => [k, mine[k], theirs[k]]);
            this.twigCheck = { count: [T.count, D.count], atlas: eq(atlas, D.atlas) ? 'same' : [atlas, D.atlas], sets: sets.length ? sets : 'same', variants: Object.keys(mine).length };
          } else this.twigCheck = { skipped: !T ? 'no twig shrubs here' : !S.twigs ? 'the client\'s twigs were off' : 'the page bakes no pictures (?twigs=0)' };
          shrubPort.sync(); sync();
          // its contact AO as the client's (state.js prep({ shrubCasters: true })): the map about the same centre
          if (shadows && S.aoCentre) { const A = shadows.ao; A.centre = new THREE.Vector3().fromArray(S.aoCentre); A.version = 'held'; shadows.updateAO(camera); sync(); }
        }
      }
      // the rocks as the WebGL client's (state.js prep({ rocks: true })): the page's own Rocks filled about the client's near and
      // far centres (rocks.js update's two fills; the plans are the same tile's), re-seated on the page's fine square, its eye
      // at the held camera; then every drawn mesh's records summed against the client's (rockCheck)
      this.rockCheck = null;
      if (rocks) {
        rocks.group.visible = !!s.rocks;
        if (s.rocks) {
          const D = s.rocks, R = rocks, v3 = a => ({ x: a[0], y: a[1], z: a[2] });
          if (D.near) { R.fill(['close', 'near', 'bclose', 'bould', 'peb'], D.near[0], D.near[1], D.near[2], NEAR_SET, NEAR_SET - NEAR_R - NEAR_W); R.nearCentre = v3(D.near); }
          if (D.far) { R.fill(['far'], D.far[0], D.far[1], D.far[2], FAR_SET, FAR_SET - FAR_R1); R.farCentre = v3(D.far); }
          camera.updateMatrixWorld(true); R.fine = null; R.update(camera); rockPort.sync();
          const mine = rockSums(R), eye = R.casterMats.far.uniforms.rockEye.value.toArray();
          this.rockCheck = { meshes: [Object.keys(mine).length, Object.keys(D.meshes).length], instances: [Object.values(mine).reduce((a, m) => a + m.n, 0), Object.values(D.meshes).reduce((a, m) => a + m.n, 0)],
            differ: rockDiffer(mine, D.meshes), eye: JSON.stringify(eye) === JSON.stringify(D.eye) ? 'same' : [eye, D.eye], drawn: [R.drawn(camera), D.drawn],
            casters: shadows ? [rocks.groups.far, rocks.groups.bould].map(g => (shadows.casters.get(g) || []).length) : null };
          sync();
        }
      }
      // the water as the WebGL client's (state.js prep({ water })): its season by its own update at the page's look, then the
      // drawn instant (uTime) and the fine square's rect as the client's last frame left them; the parts the client left out
      // hidden; its records (summed at the build) and uniforms against the client's (waterCheck)
      this.waterCheck = null;
      if (waterPort) {
        water.group.visible = !!s.water;
        if (s.water) {
          const D = s.water, look0 = SEASON_LOOK[seasonOfDate(new Date(s.date || Date.now()))], U = water.uniforms;
          water.update(0, look0);
          setValue(U.uTime, D.u.uTime); setValue(U.fineRect, D.u.fineRect); setValue(U.fineBand, D.u.fineBand);
          const mine = waterState(), M = waterMeshes(water), vis = {};
          for (const [k, m] of Object.entries(M)) if (m) { vis[k] = m.visible; if (D.parts[WATER_PARTS[k]] === false) m.visible = false; }
          const du = Object.keys(D.u).filter(k => JSON.stringify(mine.u[k]) !== JSON.stringify(D.u[k])).map(k => [k, mine.u[k], D.u[k]]);
          const dv = Object.keys(D.visible).filter(k => vis[k] !== D.visible[k]).map(k => [k, vis[k], D.visible[k]]);
          // then every dumped value put in (a diagnostic override in the client, OVRJS, is carried over; the check above reports it)
          const dicts = { '': U, 'water.': water.waterMaterial.uniforms, 'pond.': water.pondMaterial.uniforms, 'bed.': water.bedMaterial.uniforms, 'pondBed.': water.pondBedMaterial.uniforms, 'falls.': water.waterfalls?.material?.uniforms || {} };
          for (const [k, x] of Object.entries(D.u)) { const i = k.indexOf('.'), pre = i < 0 ? '' : k.slice(0, i + 1), o = dicts[pre]?.[k.slice(pre.length)]; if (o) setValue(o, x); }
          this.waterCheck = { season: [water.season, D.season], records: waterDiffer(waterRec, D.sums), live: D.live, uniforms: du.length ? du : 'same', visible: dv.length ? dv : 'same',
            drawn: Object.entries(M).filter(([, m]) => m && m.visible && m.parent === water.group).map(([k]) => k) };
          sync();
        }
      }
      // the animals as the WebGL client's (state.js prep({ animals })): every far-herds mesh the client had made by its own
      // farMesh, each drawn mesh of the ported paths set to the client's count and instance arrays and shown (every other
      // mesh hidden), each skinned model's live pose rows, SELF_LIT; then the meshes' kinds, program keys (the model's
      // constants), geometry and records against the client's (animalCheck)
      this.animalCheck = null;
      if (animals) {
        animals.group.visible = !!s.animals;
        if (s.animals) {
          const D = s.animals, A = animals;
          A.farT ||= { meshes: new Map(), acc: 0, used: new Set() };
          for (const d of Object.values(D.meshes)) if (d.far != null) A.farMesh(d.far, d.n);
          // a hero tier still loading on the page (hero.js heroPool is not awaited): wait for the kinds to agree
          for (let n = 0; n < 300; n++) { const M = animalMeshes(A); if (Object.entries(D.meshes).every(([k, d]) => M[k] && animalKind(M[k].mesh) === d.kind)) break; await new Promise(r => setTimeout(r, 100)); }
          const M = animalMeshes(A), missing = [], kinds = [], keys = [], geo = [];
          for (const { mesh } of Object.values(M)) mesh.visible = false;
          for (const [k, d] of Object.entries(D.meshes)) {
            const e = M[k]; if (!e) { missing.push(k); continue; }
            const m = e.mesh, src = m.userData.gpuSrcMaterial || m.material, key = src.customProgramCacheKey?.() || '';
            if (animalKind(m) !== d.kind || key !== d.key) kinds.push([k, animalKind(m), d.kind, key === d.key ? 'key same' : 'key differs']);
            const g = geoSum(m.geometry); if (JSON.stringify(g) !== JSON.stringify(d.g)) geo.push([k, g, d.g]);
            if (m.count !== undefined && d.n > m.instanceMatrix.count) { missing.push(`${k}: ${d.n} over its cap ${m.instanceMatrix.count}`); continue; }
            m.count = d.n; m.instanceMatrix.array.set(d.m); m.instanceMatrix.needsUpdate = true;
            for (const a of INST_ATTRS) if (d[a]) { const at = m.geometry.attributes[a]; at.array.set(d[a]); at.needsUpdate = true; }
            m.visible = true; keys.push(k);
          }
          // the live rows by bone texture (several species can share one clip texture)
          const seen = new Set(), liveMiss = [];
          for (const k of keys) { const md = modelOf(A, M[k].mesh), r = liveRows(md); if (!r || seen.has(md.live.tex)) continue; seen.add(md.live.tex);
            const rows = D.live[md.live.tex.name]; if (!rows) { liveMiss.push(md.live.tex.name); continue; } r.set(rows); md.live.tex.needsUpdate = true; }
          SELF_LIT.value = D.selfLit;
          animalPort.swap();
          // the casters kept in the game's held caster scene (state.js prep: casters true), by mesh name, against the page's
          const cast = ANIMAL_CASTERS && shadows ? keys.filter(k => shadows.casters.has(M[k].mesh) && ANIMAL_CASTING.includes(animalKind(M[k].mesh))) : [];
          const castD = D.casters || [];
          this.animalCheck = { meshes: [keys.length, Object.keys(D.meshes).length], instances: [keys.reduce((a, k) => a + M[k].mesh.count, 0), Object.values(D.meshes).reduce((a, d) => a + d.n, 0)],
            missing: missing.length ? missing : 'none', kinds: kinds.length ? kinds : 'same', geometry: geo.length ? geo : 'same',
            records: animalDiffer(animalSums(A, keys), D.sums), live: liveMiss.length ? liveMiss : animalDiffer(liveSums(A, keys), D.liveSums),
            ported: [...animalPort.made.values()].filter(Boolean).length,
            casters: JSON.stringify([...cast].sort()) === JSON.stringify([...castD].sort()) ? `same (${cast.length})` : { page: cast, game: castD } };
          // part 5: the caster proxies that keep another geometry than their mesh's (the hero pool's swap), by key, with that geometry's sums
          // part 7: the herd silhouettes (state.js P.silhouettes): the client's own HerdSilhouette on the page, the dumped marks
          // set after the swap (on the herd's node materials), each silhouette mesh's count and arrays, on gpu/animalSil.js's materials
          if (D.sil) {
            const { HerdSilhouette } = await import('../herdSilhouette.js'), { silhouetteMaterial } = await import('./animalSil.js'), { syncBuffers } = await import('./animals.js');
            const sil = this.sil ||= new HerdSilhouette({ scene, animals: A, atmosphere }), silMiss = [];
            for (const k of D.sil.marked) { for (const m of [A.meshes[+k], ...(A.drawn?.[+k]?.tiers || [])]) if (m) animalPort.material(m); sil.mark(+k, true); }   // (swapped first: the marks go on the node materials)
            for (const d of D.sil.meshes) { const m = sil.mesh(d.k); if (!m) { silMiss.push(d.k); continue; }
              m.count = d.n; m.visible = d.visible; m.instanceMatrix.array.set(d.m); m.instanceMatrix.needsUpdate = true;
              for (const a of INST_ATTRS) if (d[a] && m.geometry.attributes[a]) { m.geometry.attributes[a].array.set(d[a]); m.geometry.attributes[a].needsUpdate = true; }
              if (!m.userData.gpuSrcMaterial) { const st = A.drawn?.[d.k], model = A.meshOn(d.k) && st?.tiers?.[0] ? st.model : A.speciesList()[d.k].model, nm = silhouetteMaterial(m, model, m.material);
                if (nm) { m.userData.gpuSrcMaterial = m.material; m.material = nm; } else { silMiss.push(`${d.k} not ported`); m.visible = false; } }
              syncBuffers(m); }
            this.animalCheck.sil = { meshes: D.sil.meshes.length, drawn: D.sil.meshes.reduce((a, d) => a + d.n, 0), marked: D.sil.marked.length, missing: silMiss.length ? silMiss : 'none', stencil: !!renderer.stencil };
          }
          if (D.staleCasters) { const st = {}; for (const k of cast) { const p = (shadows.casters.get(M[k].mesh) || [])[0]; if (p && p.geometry !== M[k].mesh.geometry) st[k] = geoSum(p.geometry); }
            this.animalCheck.staleCasters = animalDiffer(st, D.staleCasters) === 'same' ? `same (${Object.keys(st).length})` : { page: st, game: D.staleCasters }; }
          // part 8: the player's own body (state.js prep({ player: true })), built by the client's meshFor (gpu/player.js)
          if (D.player || this.player) { const { holdPlayer } = await import('./player.js'); this.player = await holdPlayer({ animals: A, atmosphere, scene, port: animalPort, shadows }, D.player || null, this.player); this.animalCheck.player = D.player ? this.player.check : null; }
          sync();
        }
      }
      if (s.shadows && shadows) { shadows.force = true; shadows.update(camera); sync(); shadows.update(camera); shadows.force = false; sync(); }
      // one frame drawn and thrown away: the first WebGPU frame after the state differed from every later one on the
      // skinned bodies near planar shadows (docs/webgpu-port.md, the animals' residues, 3); play never shows that frame
      if (renderer.backend.isWebGPUBackend) { sync(); renderer.render(scene, camera); }
      return 'applied';
    },
    // the same held frame without the trees (their casters and AO discs out too: the shadows and AO map re-rendered)
    noTrees() { if (veg) veg.group.visible = false; if (far) far.group.visible = false; if (shadows) { shadows.force = true; shadows.update(camera); sync(); shadows.update(camera); shadows.force = false; } return this.capture(); },
    // the same held frame without the shrub field (its casters and AO proxy with it: the shadows and the AO map re-rendered
    // without, then with it again)
    noShrubs() { if (!shrubs) return this.capture(); const v = shrubs.mesh.visible; shrubs.mesh.visible = false; reshadow(); const r = this.capture(); shrubs.mesh.visible = v; reshadow(); return r; },
    // the same held frame without grass's cards (their casters with them: the shadows re-rendered without, then with them)
    noCards() { if (!cardPort) return this.capture(); const F = cardPort.fields, v = F.map(f => f.mesh.visible); F.forEach(f => { f.mesh.visible = false; }); reshadow();
      const r = this.capture(); F.forEach((f, i) => { f.mesh.visible = v[i]; }); reshadow(); return r; },
    // the same held frame without the rocks (their casters with them: the shadows re-rendered without, then with them)
    noRocks() { if (!rocks) return this.capture(); const v = rocks.group.visible; rocks.group.visible = false; reshadow(); const r = this.capture(); rocks.group.visible = v; reshadow(); return r; },
    // the same held frame without the water, and without one part of it (ponds, streams, falls); it casts nothing
    // the same held frame without the animals (their casters with them: the shadows re-rendered without, then with them),
    // and without their casters alone (the animals drawn)
    noAnimals() { if (!animals) return this.capture(); const v = animals.group.visible; animals.group.visible = false; reshadow(); const r = this.capture(); animals.group.visible = v; reshadow(); return r; },
    noAnimalCasters() { if (!animals || !shadows) return this.capture(); const C = [...shadows.casters.entries()].filter(([o]) => animalPort.casters.has(o)).flatMap(([, ps]) => ps).filter(p => p.parent === shadows.scene);
      for (const p of C) shadows.scene.remove(p); reshadow(); const r = this.capture(); for (const p of C) shadows.scene.add(p); reshadow(); return r; },
    // part 7: the same held frame without the herd silhouettes
    noSil() { const g = this.sil?.group; if (!g) return this.capture(); g.visible = false; const r = this.capture(); g.visible = true; return r; },
    // part 8: the same held frame without the player's body (its caster with it: the shadows re-rendered without, then with it)
    noPlayer() { const g = this.player?.group; if (!g?.visible) return this.capture(); g.visible = false; reshadow(); const r = this.capture(); g.visible = true; reshadow(); return r; },
    // the same held frame without the planar shadows (the animals and their casters drawn)
    noPlanar() { if (!animals) return this.capture(); const M = Object.values(animalMeshes(animals)).map(e => e.mesh).filter(m => ['planar', 'planarPart'].includes(animalKind(m)) && m.visible); M.forEach(m => { m.visible = false; }); const r = this.capture(); M.forEach(m => { m.visible = true; }); return r; },
    noWater() { if (!waterPort) return this.capture(); const v = water.group.visible; water.group.visible = false; const r = this.capture(); water.group.visible = v; return r; },
    noWaterPart(part) { if (!waterPort) return this.capture(); const M = Object.entries(waterMeshes(water)).filter(([k, m]) => m && WATER_PARTS[k] === part).map(([, m]) => m), v = M.map(m => m.visible);
      M.forEach(m => { m.visible = false; }); const r = this.capture(); M.forEach((m, i) => { m.visible = v[i]; }); return r; },
    // the same held frame without the rocks' casters (the rocks drawn)
    noRockCasters() { if (!rocks || !shadows) return this.capture(); const C = [rocks.groups.far, rocks.groups.bould].flatMap(g => shadows.casters.get(g) || []).filter(p => p.parent === shadows.scene);
      for (const p of C) shadows.scene.remove(p); reshadow(); const r = this.capture(); for (const p of C) shadows.scene.add(p); reshadow(); return r; },
    // the same held frame without grass's sward sheets
    noSheets() { if (!sheetPort) return this.capture(); const m = sheetPort.set.mesh, v = m.visible; m.visible = false; const r = this.capture(); m.visible = v; return r; },
    // the same held frame without grass's blades (every blade set)
    noBlades() { if (!bladePort) return this.capture(); const S = bladePort.sets, v = S.map(s => s.mesh.visible); S.forEach(s => { s.mesh.visible = false; });
      const r = this.capture(); S.forEach((s, i) => { s.mesh.visible = v[i]; }); return r; },
    // the cards drawn from another atlas (tex; null: their own again): what the atlas's own differences do to a frame
    cardAtlas(tex) { if (!cardPort) return 'no cards'; cardPort.fields.forEach((f, i) => { f.mesh.material = tex ? cardMaterial(f, tex) : cardPort.mats[i]; }); cardPort.own = !tex; return tex ? 'other' : 'own'; },
    // the same held frame without grass's shells
    noShells() { const m = grass?.shells.mesh; if (!m) return this.capture(); const v = m.visible; m.visible = false; const r = this.capture(); m.visible = v; return r; },
    // the same held frame with the twig shrubs as domes (their close meshes hidden, twBase -1: module 6 step 1's frame)
    noTwigs() { const T = shrubs?.twigs; if (!T) return this.capture(); const b = Float32Array.from(shrubs.uniforms.twBase.value), v = T.group.visible;
      T.group.visible = false; shrubs.uniforms.twBase.value.fill(-1); const r = this.capture(); T.group.visible = v; shrubs.uniforms.twBase.value.set(b); return r; },
    // the same held frame without the shrub field's casters and contact AO (the field drawn)
    noShrubCasters() { if (!shadows) return this.capture(); const C = shadows.clumpProxies, A = shadows.ao, P = A.shrubs;
      for (const p of C) shadows.scene.remove(p); if (P) A.scene.remove(P); A.version = 'off'; reshadow();
      const r = this.capture(); for (const p of C) shadows.scene.add(p); if (P) A.scene.add(P); A.version = 'on'; reshadow(); return r; },
    // one frame at the held state, as a PNG data URL (read in the same task as the draw)
    // On the WebGL2 fallback the canvas always has alpha (three makes its context so): its alpha is set to 1 after the
    // render, the GL state put back, so the capture is the stored RGB, as the WebGL client's (state.js capture)
    capture() {
      sync(); renderer.render(scene, camera);
      if (!renderer.backend.isWebGPUBackend) {
        const gl = renderer.backend.gl, rf = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), df = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
        const cm = gl.getParameter(gl.COLOR_WRITEMASK), cc = gl.getParameter(gl.COLOR_CLEAR_VALUE), sc = gl.isEnabled(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.colorMask(false, false, false, true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.colorMask(...cm); gl.clearColor(...cc); if (sc) gl.enable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rf); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, df);
      }
      return renderer.domElement.toDataURL('image/png');
    },
    // the render passes' timestamps (three's trackTimestamp) summed over K frames, per frame: per round one untimed
    // frame, the queue idle, then K frames. Not the frame's GPU time on a tiler: a pass's begin is written when it is
    // taken up, while the passes ahead of it still run, so the sum counts the queue (scratch/webgpu-port/README.md);
    // span() is the frame
    async bench({ k = 6, rounds = 12 } = {}) {
      state.hold = true; await tick();
      const out = [], dev = renderer.backend.device;
      const idle = async () => { if (dev) await dev.queue.onSubmittedWorkDone(); else { const gl = renderer.backend.gl, f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (let i = 0; i < 2000; i++) { await tick(); if (gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED) break; } gl.deleteSync(f); } };
      sync();
      let info = null;
      for (let r = 0; r < rounds; r++) {
        renderer.info.reset(); draw(); info = { calls: renderer.info.render.drawCalls ?? renderer.info.render.calls, tris: renderer.info.render.triangles };
        await idle(); await renderer.resolveTimestampsAsync('render'); await idle();
        for (let i = 0; i < k; i++) draw();
        await idle();
        let ms = await renderer.resolveTimestampsAsync('render');
        for (let i = 0; i < 20 && !(ms > 0); i++) { await tick(); ms = await renderer.resolveTimestampsAsync('render'); }
        if (ms > 0) out.push(ms / k);
      }
      const s = [...out].sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
      const med = s.length ? (s.length % 2 ? s[s.length >> 1] : (s[(s.length >> 1) - 1] + s[s.length >> 1]) / 2) : null;
      return { ms: med && +med.toFixed(2), iqr: s.length ? +(q(0.75) - q(0.25)).toFixed(2) : null, n: s.length, samples: s.map(v => +v.toFixed(2)), ...info, backend, out: OUT };
    },
    // a cross-check on the timestamps, the same on every renderer (scratch/webgpu-port/state.js wall): the wall time
    // from the first of K frames submitted to the queue idle again, per frame; medians over rounds
    // sh: 'c0' each frame runs the shadows' own update first (cascade 0 re-rendered, as in play at eye level), 'all'
    // every cascade re-rendered each frame (shadows.force), anything else the main pass alone
    async wall({ k = 16, rounds = 9, sh = null } = {}) {
      state.hold = true; await tick();
      const dev = renderer.backend.device, gl = renderer.backend.gl;
      const idle = async () => { if (dev) return dev.queue.onSubmittedWorkDone(); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (;;) { const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break; await new Promise(q => setTimeout(q, 0)); } gl.deleteSync(f); };
      const frame = sh && shadows ? () => { shadows.force = sh === 'all'; shadows.update(camera); shadows.force = false; sync(); draw(); } : draw;
      sync(); frame(); await idle();
      const out = [];
      for (let r = 0; r < rounds; r++) { await idle(); const t0 = performance.now(); for (let i = 0; i < k; i++) frame(); await idle(); out.push((performance.now() - t0) / k); }
      out.sort((a, b) => a - b);
      return { ms: +out[out.length >> 1].toFixed(2), min: +out[0].toFixed(2), max: +out[out.length - 1].toFixed(2) };
    },
    // the CPU side of the frame: K frames submitted back to back (no wait between them), the queue idle before; per
    // frame, medians over rounds. sync: the per-render sync (sync(): instances, tree lights, syncShared) alone, the same way
    async cpu({ k = 16, rounds = 9 } = {}) {
      state.hold = true; await tick();
      const dev = renderer.backend.device, gl = renderer.backend.gl;
      const idle = async () => { if (dev) return dev.queue.onSubmittedWorkDone(); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (;;) { const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break; await new Promise(q => setTimeout(q, 0)); } gl.deleteSync(f); };
      sync(); draw(); await idle();
      // slope: (2K frames' time - K frames') / K, the per-frame cost with any fixed cost of a round taken out (a wait
      // on the first frame of a round, as a displayed canvas's swap chain may make; docs/webgpu-port.md, "The CPU measure")
      const out = [], syn = [], slope = [];
      for (let r = 0; r < rounds; r++) {
        await idle(); let t0 = performance.now(); for (let i = 0; i < k; i++) draw(); const tk = performance.now() - t0; out.push(tk / k);
        await idle(); t0 = performance.now(); for (let i = 0; i < 2 * k; i++) draw(); slope.push((performance.now() - t0 - tk) / k);
        await idle(); t0 = performance.now(); for (let i = 0; i < k; i++) sync(); syn.push((performance.now() - t0) / k);
      }
      const med = a => +[...a].sort((x, y) => x - y)[a.length >> 1].toFixed(3);
      return { ms: med(out), min: +Math.min(...out).toFixed(3), slope: med(slope), sync: med(syn) };
    },
    // the GPU's busy span by the same timestamps, read raw: per round K frames back to back, (last pass's end - first
    // pass's begin) / K, and beside it the sum of the passes' own durations / K (bench's number). When frames overlap on
    // the GPU (a tiler runs one frame's vertices under the last one's fragments) the sum counts the overlap twice and
    // overstates; the span does not. WebGPU only
    async span({ k = 8, rounds = 15, sh = null } = {}) {
      const dev = renderer.backend.device, pool = renderer.backend.timestampQueryPool?.render;
      if (!dev || !pool) return { error: 'WebGPU with timestamps only' };
      state.hold = true; await tick();
      const res = dev.createBuffer({ size: 2048 * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
      const rd = dev.createBuffer({ size: 2048 * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const read = async () => {
        const n = pool.currentQueryIndex; if (!n) return null;
        const enc = dev.createCommandEncoder(); enc.resolveQuerySet(pool.querySet, 0, n, res, 0); enc.copyBufferToBuffer(res, 0, rd, 0, n * 8); dev.queue.submit([enc.finish()]);
        pool.currentQueryIndex = 0; pool.queryOffsets.clear();
        await rd.mapAsync(GPUMapMode.READ, 0, n * 8); const t = new BigUint64Array(rd.getMappedRange(0, n * 8)).slice(); rd.unmap();
        let lo = null, hi = null, sum = 0;
        for (let i = 0; i < n; i += 2) { const a = t[i], b = t[i + 1]; if (!a || !b || b < a) continue; sum += Number(b - a); if (lo === null || a < lo) lo = a; if (hi === null || b > hi) hi = b; }
        return { span: Number(hi - lo) / 1e6, sum: sum / 1e6 };
      };
      const frame = sh && shadows ? () => { shadows.force = sh === 'all'; shadows.update(camera); shadows.force = false; sync(); draw(); } : draw;
      sync(); const sp = [], su = [];
      for (let r = 0; r < rounds; r++) {
        frame(); await dev.queue.onSubmittedWorkDone(); await read();
        for (let i = 0; i < k; i++) frame();
        await dev.queue.onSubmittedWorkDone(); const x = await read(); if (x) { sp.push(x.span / k); su.push(x.sum / k); }
      }
      res.destroy(); rd.destroy();
      const med = a => +[...a].sort((x, y) => x - y)[a.length >> 1].toFixed(2);
      return { span: med(sp), sum: med(su), n: sp.length };
    },
    release() { state.hold = false; return 'released'; },
  };
  // ---- the ground cover, part 1: the forbs (?forbs=1). The client's own Forbs (forbs.js: its species set, cells, staging and
  // season bake) built on the page with grass's ground function (grass.ground with ?grass=1, else terrainHeight: the same
  // function), its mesh drawn by gpu/forbs.js, its own update run each frame (cover). The harness's held state (state.js
  // prep({ forbs: true })): the season baked as the client's, its own uniforms (not the terrain's) set as the client's, its
  // records staged about the held camera by its own update and checked against the client's (forbCheck); noForbs
  if (FORBS) {
    const forbs = new Forbs(tile, scene, grass || { ground: terrainHeight(tile) }); forbs.setLook(look);
    const forbPort = portForbs(forbs), sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
    cover.push({ update: () => forbs.update(camera, look) });
    const applyForbs = (D, s) => {
      forbs.setLook(SEASON_LOOK[seasonOfDate(new Date(s.date || Date.now()))]); const own = [forbs.season, forbs.month];
      if (forbs.season !== D.season || forbs.month !== D.month) { forbs.season = D.season; forbs.bake(D.month); }
      camera.updateMatrixWorld(true); forbs.cache.clear(); forbs.mixCache.clear(); forbs.last = null; forbs.update(camera, null);
      const du = [];
      for (const [k, v] of Object.entries(D.u)) { const o = forbs.uniforms[k]; if (!o || o.value?.isTexture) continue; const cur = ArrayBuffer.isView(o.value) ? Array.from(o.value) : ser(o.value);
        if (JSON.stringify(cur) !== JSON.stringify(v)) du.push([k, cur, v]); if (ArrayBuffer.isView(o.value)) o.value.set(v); else setValue(o, v); }
      forbPort.sync();
      const mine = sum(forbs.buf.array, forbs.n * 10), d = forbs.canvas.getContext('2d').getImageData(0, 0, forbs.canvas.width, forbs.canvas.height).data;
      let atlas = 0; for (let i = 0; i < d.length; i++) atlas += d[i] * (1 + (i % 251));   // (state.js atlasSum)
      return { season: [own, [D.season, D.month]], atlas: atlas === D.atlas ? 'same' : (atlas - D.atlas).toPrecision(4), n: [forbs.n, D.n], sum: mine === D.sum ? 'same' : (mine - D.sum).toPrecision(4), last: [forbs.last, D.last], u: du.length ? du : 'same', visible: [forbs.mesh.visible, D.visible] };
    };
    const W = window.__wg, apply0 = W.applyState;
    Object.assign(W, { forbs, forbPort,
      async applyState(s) { const r = await apply0.call(this, s); this.forbCheck = null; forbs.group.visible = !!s.cover?.forbs; if (s.cover?.forbs) { this.forbCheck = applyForbs(s.cover.forbs, s); sync(); } return r; },
      noForbs() { const v = forbs.group.visible; forbs.group.visible = false; const r = this.capture(); forbs.group.visible = v; return r; } });
  }
  // ---- the ground cover, part 2: the emergents (?emergents=1). The client's own Emergents (emergents.js: its cells on the
  // water system's margins, staging and season bake), its mesh drawn by gpu/emergents.js, its own update run each frame
  // (cover); the held state as the forbs' (emergentCheck); noEmergents
  if (EMERGENTS) {
    const em = new Emergents(tile, scene); em.setLook(look);
    const emPort = portEmergents(em), sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
    cover.push({ update: () => em.update(camera, look) });
    const applyEm = (D, s) => {
      em.setLook(SEASON_LOOK[seasonOfDate(new Date(s.date || Date.now()))]); const own = [em.season, em.month];
      if (em.season !== D.season || em.month !== D.month) { em.season = D.season; em.bake(D.month, D.season); }
      camera.updateMatrixWorld(true); em.cache.clear(); em.mixCache.clear(); em.last = null; em.update(camera, null);
      const du = [];
      for (const [k, v] of Object.entries(D.u)) { const o = em.uniforms[k]; if (!o || o.value?.isTexture) continue; const cur = ser(o.value);
        if (JSON.stringify(cur) !== JSON.stringify(v)) du.push([k, cur, v]); setValue(o, v); }
      emPort.sync();
      let atlas = null; if (em.canvas) { const d = em.canvas.getContext('2d').getImageData(0, 0, em.canvas.width, em.canvas.height).data; atlas = 0; for (let i = 0; i < d.length; i++) atlas += d[i] * (1 + (i % 251)); }
      const mine = sum(em.buf.array, em.n * 8);
      return { enabled: [em.enabled, D.enabled], season: [own, [D.season, D.month]], atlas: atlas === D.atlas ? 'same' : atlas === null ? 'none' : (atlas - D.atlas).toPrecision(4), n: [em.n, D.n], sum: mine === D.sum ? 'same' : (mine - D.sum).toPrecision(4),
        last: [em.last, D.last], u: du.length ? du : 'same', visible: [em.mesh.visible, D.visible] };
    };
    const W = window.__wg, apply0 = W.applyState;
    Object.assign(W, { emergents: em, emPort,
      async applyState(s) { const r = await apply0.call(this, s); this.emergentCheck = null; em.group.visible = !!s.cover?.emergents; if (s.cover?.emergents) { this.emergentCheck = applyEm(s.cover.emergents, s); sync(); } return r; },
      noEmergents() { const v = em.group.visible; em.group.visible = false; const r = this.capture(); em.group.visible = v; return r; } });
  }
  // ---- the ground cover, part 3: the litter (?litter=1). The client's own Litter (litter.js: its plans, seats, fills and
  // ring) at a small body's scale (&scale=, default 0.39: it draws only under 0.6), its near trees' crowns from the
  // page's trees when planted (?trees=...), else from none; its meshes drawn by gpu/litter.js, its update run each frame
  // about the camera's ground point (cover). The harness's held state (state.js prep({ litter: true })): the scale, the
  // client's near plants (its crowns' input), the cells made from none about the client's body, then every kind's records
  // against the client's (litterCheck); noLitter
  if (LITTER) {
    const nearV = { nearPlants: [], nearVersion: 0 };
    const L = new Litter(tile, scene, { terrain, atmosphere, veg: veg || nearV }), litPort = portLitter(L);
    const sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
    L.setScale(+(P.get('scale') || 0.39));
    const at = new THREE.Vector3(), light = () => { syncInstances(); camera.updateMatrixWorld(); updateTreeLights(camera); };
    cover.push({ update: dt => { at.set(camera.position.x, tile.heights.at(camera.position.x, -camera.position.z), camera.position.z); L.update(dt, camera, at); litPort.sync(); light(); } });
    const sums = () => Object.fromEntries(Object.entries(L.meshes).map(([k, m]) => [k, { n: m.count, m: sum(m.instanceMatrix.array, m.count * 16), c: sum(m.geometry.attributes.aLitC.array, m.count * 3), r: sum(m.geometry.attributes.aLitR.array, m.count * 3), visible: m.visible }]));
    const applyLitter = D => {
      // with the page's own trees planted (the whole page, whole.sh) the crowns still come from the client's near plants: the
      // staging reads them through nearV, then the page's trees go back (their near set as the crowns' version, so nothing rebuilds)
      const own = veg ? JSON.stringify(veg.nearPlants.map(p => [p.id, p.species, p.x, p.z, p.crownR, p.trunkR, p.old, p.snag])) === JSON.stringify(D.plants.map(p => [p.id, p.species, p.x, p.z, p.crownR, p.trunkR, p.old, p.snag])) ? 'same' : 'differ' : null;
      L.veg = nearV; L.setScale(D.scale); nearV.nearPlants = D.plants.map(p => ({ ...p })); nearV.nearVersion++;
      if (D.sv) L._sv = new THREE.Vector3().fromArray(D.sv);   // the acorns' size as the client's seat keeps it (the first acorn it seated; docs/webgpu-port.md, part 3)
      const pos = new THREE.Vector3().fromArray(D.pos);
      L.cells.clear(); L.fillAt = null; L.dirty = true;
      for (let n = 0; n < 3000 && L.maskGen; n++) L.update(0, camera, pos);
      let k = -1; for (let n = 0; n < 3000; n++) { L.update(0, camera, pos); const c = L.stats.planned + L.stats.reseats; if (c === k && !L.dirty) break; k = c; }
      if (veg) { L.veg = veg; L.crownsV = veg.nearVersion; }
      litPort.sync(); light();
      // hidden on both (a body of scale 0.6 or more, the spirit): nothing drawn, and the page's meshes keep what its free frames filled
      if (!D.visible && !L.group.visible) return { ...(own ? { pagePlants: own } : {}), scale: [L.scale, D.scale], visible: [false, false], drawn: 'none (hidden on both)' };
      const mine = sums(), differ = Object.keys(D.kinds).filter(q => JSON.stringify(mine[q]) !== JSON.stringify(D.kinds[q])).map(q => [q, mine[q], D.kinds[q]]);
      return { ...(own ? { pagePlants: own } : {}), scale: [L.scale, D.scale], ring: JSON.stringify(L.ring.value.toArray()) === JSON.stringify(D.ring) ? 'same' : [L.ring.value.toArray(), D.ring], plants: D.plants.length, crowns: L.stats.crowns,
        instances: [Object.values(mine).reduce((a, m) => a + m.n, 0), Object.values(D.kinds).reduce((a, m) => a + m.n, 0)], kinds: differ.length ? differ : 'same', n: Object.fromEntries(Object.entries(mine).map(([q, m]) => [q, m.n])), visible: [L.group.visible, D.visible], cells: [L.cells.size, D.cells] };
    };
    const W = window.__wg, apply0 = W.applyState;
    Object.assign(W, { litter: L, litPort,
      async applyState(s) { const r = await apply0.call(this, s); this.litterCheck = null; L.group.visible = !!s.cover?.litter; if (s.cover?.litter) { this.litterCheck = applyLitter(s.cover.litter); sync(); } return r; },
      noLitter() { const v = L.group.visible; L.group.visible = false; const r = this.capture(); L.group.visible = v; return r; } });
  }
  // ---- the ground cover, part 4: the fruit (?fruit=1). The client's own Fruit (fruit.js: its kinds, diet rows, season,
  // models and instance arrays) for the body &body= names (none: nothing in fruit), its plants gathered from the page's
  // trees when planted and its update run each frame about the camera's ground point (cover); its meshes and glow drawn
  // by gpu/fruit.js. The harness's held state (state.js prep({ fruit: true })): the body, season, uniforms, the plants the
  // client gathered (gather() reads the near trees and the shrub field's cells, which the page does not hold) and its
  // models, the arrays rebuilt by the client's own rebuild, then every mesh's records against the client's (fruitCheck)
  if (FRUIT) {
    const near = { nearPlants: [], nearVersion: 0 }, at = new THREE.Vector3();
    const F = new Fruit({ tile, scene, flight: { pos: at }, veg: veg || near, shrubs: null, season: () => season });
    if (P.get('body')) F.setBody(P.get('body'));
    const frPort = portFruit(F);
    const sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
    const light = () => { syncInstances(); camera.updateMatrixWorld(); updateTreeLights(camera); };
    cover.push({ update: dt => { at.set(camera.position.x, tile.heights.at(camera.position.x, -camera.position.z), camera.position.z); F.update(dt); frPort.sync(); light(); } });
    const sums = () => { const o = {}; for (const [id, m] of F.meshes) if (m.count) o[id] = { n: m.count, m: sum(m.instanceMatrix.array, m.count * 16), c: sum(m.instanceColor.array, m.count * 3), p: sum(m.geometry.attributes.aPlant.array, m.count * 4), model: F.models.has(id) };
      const G = F.glow, n = G.count; o.glow = { n, m: sum(G.instanceMatrix.array, n * 16), c: sum(G.instanceColor.array, n * 3), s: sum(F.aSize.array, n), p: sum(F.gPlant.array, n * 4) }; return o; };
    const applyFruit = async D => {
      F.setBody(D.code); F.all = D.all; F.k = D.k; F.setKey(D.code, D.season);
      const ids = Object.keys(D.meshes).filter(k => k !== 'glow' && D.meshes[k].model);   // the models the client drew, loaded here too
      for (let i = 0; i < 200 && ids.some(id => !F.models.has(id)); i++) await new Promise(r => setTimeout(r, 50));
      const gather0 = F.gather; F.gather = () => D.plants.map(p => ({ ...p }));
      F.U.body.value.fromArray(D.u.body); F.U.self.value = D.u.self; F.U.gain.value = D.u.gain;
      F.rebuild(D.pos[0], D.pos[1]); F.gather = gather0; F.last = null; F.group.visible = true;
      frPort.sync(); light();
      const mine = sums(), keys = new Set([...Object.keys(mine), ...Object.keys(D.meshes)]);
      const differ = [...keys].filter(k => JSON.stringify(mine[k]) !== JSON.stringify(D.meshes[k])).map(k => [k, mine[k], D.meshes[k]]);
      return { body: [F.code, D.code], season: D.season, key: [F.key, D.key], active: [[...F.active.keys()].length, D.active], plants: D.plants.length,
        meshes: differ.length ? differ : 'same', n: Object.fromEntries(Object.entries(mine).map(([k, v]) => [k, v.n])), models: ids };
    };
    const W = window.__wg, apply0 = W.applyState;
    Object.assign(W, { fruit: F, frPort,
      async applyState(s) { const r = await apply0.call(this, s); this.fruitCheck = null; F.group.visible = false; if (s.cover?.fruit) { this.fruitCheck = await applyFruit(s.cover.fruit); sync(); } return r; },
      noFruit() { const v = F.group.visible; F.group.visible = false; const r = this.capture(); F.group.visible = v; return r; } });
  }
  // ---- the switch's plumbing (docs/webgpu-port.md, "The switch's plumbing"), each piece behind its parameter (PLUMB).
  // a. ?trails=1: the herds' trails (gpu/trails.js TrailWriter: the game's paintTrails draw on either backend, into the GPU
  // texture three holds for the ground data). Held (state.js prep({ trails: true }), whose dump repaints every cell with
  // trail in the game first and carries the field's cells, clock and level 0's red read back): a field made of the dumped
  // cells on HerdFields' own T(), every cell painted by the writer, the page's level 0 read back and checked (trailCheck)
  if (PLUMB.trails) {
    const { TrailWriter, paintTrails, redSum } = await import('./trails.js'), { HerdFields, FCELL } = await import('../herdField.js');
    const writer = new TrailWriter(renderer), W = window.__wg, apply0 = W.applyState;
    W.trails = { writer, paintTrails, redSum };
    W.applyState = async function (s) {
      const r = await apply0.call(this, s); this.trailCheck = null; const D = s.trails; if (!D) return r;
      const F = Object.create(HerdFields.prototype), n2 = D.N * D.N;
      Object.assign(F, { N: D.N, h: D.h, T0: new Uint8Array(n2), tT: new Uint16Array(n2), trailDirty: new Set() });
      D.k.forEach((k, i) => { F.T0[k] = D.T0[i]; F.tT[k] = D.tT[i]; F.trailDirty.add(k); });
      const tex = terrain.uniforms.roads.value, Wt = tex.image.width, Ht = tex.image.height, t0 = performance.now();
      const n = paintTrails(F, writer, tex, tile.size), ms = performance.now() - t0;
      const red = await writer.readRed(tex, Wt, Ht), sum = redSum(red), per = FCELL / (tile.size / Wt);
      let differ = 0, worst = 0;
      D.k.forEach((k, i) => { const x = Math.floor((k % D.N + 0.5) * per), y = Math.floor((Math.floor(k / D.N) + 0.5) * per), d = Math.abs(red[y * Wt + x] - D.red[i]); if (d) differ++; worst = Math.max(worst, d); });
      this.trailCheck = { cells: [n, D.k.length], size: [[Wt, Ht], D.size], level0: sum === D.rsum ? 'same' : (sum - D.rsum).toPrecision(4), cellsDiffer: differ, worst, paintMs: +ms.toFixed(2) };
      sync(); return r;
    };
  }
  // b. ?release=1: gpuRelease.js's job done from outside (gpu/release.js releaseUploaded: every attribute releaseGeometry
  // registered and the backend has uploaded, its array dropped), a sweep a second over the page's scene and the shadow and
  // AO scenes; release=dry the same sweep dropping nothing. Each array swept is registered with a FinalizationRegistry, so
  // the harness can tell what was freed (an idle wait after a forced collection), not guess it from heap numbers
  if (PLUMB.release) {
    const R = await import('./release.js'), { MeshNormalNodeMaterial, MeshLambertNodeMaterial } = await import('three/webgpu'), drop = PLUMB.release === '1' || PLUMB.release === 'manual', W = window.__wg;
    const fin = { n: 0, bytes: 0 }, registry = new FinalizationRegistry(b => { fin.n++; fin.bytes += b; });
    const tot = { n: 0, bytes: 0, sweeps: 0, waiting: 0, ms: 0 }, seen = new WeakSet();
    const sweep = () => { const t0 = performance.now(), r = R.releaseUploaded(renderer, [scene, shadows?.scene, shadows?.ao?.scene], { drop, registry, seen });
      tot.n += r.n; tot.bytes += r.bytes; tot.waiting = r.waiting; tot.sweeps++; tot.ms = Math.max(tot.ms, performance.now() - t0); return r; };
    const timer = PLUMB.release === 'manual' ? null : setInterval(sweep, 1000);
    W.release = { sweep, stop: () => clearInterval(timer), stats: () => ({ mode: drop ? 'drop' : 'dry', ...tot, ms: +tot.ms.toFixed(2), finalized: { ...fin } }),
      // a new pipeline on a released geometry (a material of a kind the page draws nothing with, so its nodes and pipeline
      // are built afresh, rendered once), with the empty stand-in, then with gpuRelease's own null on the same attribute
      // (another fresh kind): whether each builds and draws (the disposal apart: a half-built render object can throw there)
      nullTest() {
        let g = null; scene.traverse(o => { if (!g && o.isMesh && !o.isInstancedMesh && o.geometry.attributes.position?.array?.length === 0) g = o.geometry; });
        if (!g) return 'no released geometry';
        const try1 = Mat => { const s = new THREE.Scene(), m = new THREE.Mesh(g, new Mat()); m.frustumCulled = false; s.add(m); let r;
          try { renderer.render(s, camera); r = 'drew'; } catch (e) { r = 'threw: ' + String(e.message || e).slice(0, 160); }
          try { m.material.dispose(); } catch (e) { r += ' (its disposal threw)'; } return r; };
        const a = g.attributes.position, empty = a.array, out = { standIn: try1(MeshNormalNodeMaterial) };
        R.dropNull(a); try { out.null = try1(MeshLambertNodeMaterial); } finally { a.array = empty; } return out;
      },
      // release=manual (no sweeps of its own): the frame held, captured, one sweep, captured again, then every cascade and
      // the AO map rendered again (the shadow passes after the release) and captured: whether the frames are the same
      frameCheck() { state.hold = true; const a = W.capture(), r = sweep(), b = W.capture(); reshadow(); const c = W.capture();
        return { released: r.n, bytes: r.bytes, afterSweep: a === b ? 'same' : 'differs', afterShadows: a === c ? 'same' : 'differs' }; } };
  }
  // c. ?ftimer=1: gpu/frameTimer.js FrameTimer read after each render of the page's scene to the canvas (the frame's last;
  // the shadows render before it), its busy time as lastFrameMs; ftimer=scale also runs the client's own RenderScale
  // (renderScale.js, adaptive, &budget= ms) on it each frame, as main.js runs it on gpuTimer.js's lastFrameMs.
  // ?devloss=1: the device's lost promise watched (three reports a loss through onDeviceLost but not one with reason
  // 'destroyed'), three's own report and its uncaptured errors counted, the frames counted after; loss.lose() forces one
  // (device.destroy() on WebGPU, WEBGL_lose_context on the fallback); devloss=reload builds the page again on a loss (the
  // game's rebuild: a new renderer and the world built again), and the next load reports how long that took (rebuilt)
  if (PLUMB.ftimer) {
    const { FrameTimer } = await import('./frameTimer.js'), { RenderScale } = await import('../renderScale.js'), W = window.__wg;
    let timer = null; const rs = PLUMB.ftimer === 'scale' ? new RenderScale(renderer, { adaptive: true, budget: +(P.get('budget') || 14) }) : null;
    const r0 = renderer.render.bind(renderer);
    renderer.render = (s, c) => { const out = r0(s, c);
      if (s === scene && renderer.getRenderTarget() === null) { timer ||= FrameTimer.for(renderer); timer?.frameEnd(); if (rs) { rs.apply(true); rs.adapt(performance.now(), timer?.lastFrameMs ?? null); } }
      return out; };
    W.ftimer = { get timer() { return timer; }, reset: () => timer?.reset(), stats: () => ({ ...(timer ? timer.stats() : { error: 'no timestamp pool (WebGPU with trackTimestamp only)' }), scale: rs ? rs.scale : null, changes: rs ? rs.changes : null, pr: renderer.getPixelRatio() }) };
  }
  if (PLUMB.devloss) {
    const W = window.__wg, dev = renderer.backend.device, events = [], at = () => Math.round(performance.now());
    let errors = 0; const err0 = renderer.onError, lost0 = renderer.onDeviceLost;
    renderer.onError = info => { errors++; if (errors <= 3) err0.call(renderer, info); };
    renderer.onDeviceLost = info => { events.push({ by: 'three onDeviceLost', reason: info.reason, message: String(info.message).slice(0, 120), at: at(), frame: frames }); lost0.call(renderer, info); };
    const lost = info => { events.push({ by: dev ? 'device.lost' : 'webglcontextlost', reason: info?.reason ?? null, message: String(info?.message ?? '').slice(0, 120), at: at(), frame: frames });
      if (PLUMB.devloss === 'reload') { sessionStorage.setItem('weLostAt', String(Date.now())); setTimeout(() => location.reload(), 0); } };
    if (dev) dev.lost.then(lost); else renderer.domElement.addEventListener('webglcontextlost', lost);
    const lostAt = sessionStorage.getItem('weLostAt'); sessionStorage.removeItem('weLostAt');
    W.loss = { events, errors: () => errors, frames: () => frames, threeLost: () => renderer._isDeviceLost, rebuilt: lostAt ? { ms: Date.now() - +lostAt } : null,
      lose() { if (dev) dev.destroy(); else renderer.backend.gl.getExtension('WEBGL_lose_context').loseContext(); return { at: at(), frame: frames }; } };
  }
  // d. ?upload=1: what the page's whole-texture uploads cost (the game bands the large ones through gpuUpload.js, a GL-only
  // path that is off on WebGPU, so they upload whole on first use). upload.measure(): each large texture the frame draws
  // (the ground photo, masks, ground data, and the far atlases with ?far=) as a fresh copy over the same image, uploaded by
  // initTexture: the call's own time (the task's stall) and to the queue idle after; then the same bytes as a DataTexture's
  // level 0 written by device.queue.writeTexture in bands of BAND rows into a texture of its own (WebGPU only): the
  // longest band's call, and all of them to the queue idle
  if (PLUMB.upload) {
    const W = window.__wg, dev = renderer.backend.device;
    const idle = async () => { if (dev) await dev.queue.onSubmittedWorkDone(); else { const gl = renderer.backend.gl; gl.finish(); } };
    W.upload = { async measure({ band = 400 } = {}) {
      state.hold = true; await idle();
      const list = [['map', terrain.uniforms.map.value], ['masks', terrain.uniforms.masks.value], ['roads', terrain.uniforms.roads.value]];
      if (far) for (const [k, u] of Object.entries(far.uniforms)) if (u.value?.isTexture && (u.value.image?.width || u.value.mipmaps?.[0]?.width) >= 1024) list.push(['far.' + k, u.value]);
      const out = [];
      for (const [name, t] of list) {
        if (!t) continue;
        const c = t.clone(); c.needsUpdate = true; await idle();
        const t0 = performance.now(); let fail = null; try { renderer.initTexture(c); } catch (e) { fail = String(e.message || e).slice(0, 100); }
        const call = performance.now() - t0; await idle(); const all = performance.now() - t0;
        const w = c.image?.width || c.mipmaps?.[0]?.width, h = c.image?.height || c.mipmaps?.[0]?.height;
        const row = { name, size: [w, h], mips: c.mipmaps?.length || (c.generateMipmaps ? 'generated' : 1), kind: c.isDataTexture ? 'data' : c.image?.constructor?.name, call: +call.toFixed(1), toIdle: +all.toFixed(1), ...(fail ? { fail, data: c.mipmaps?.[0]?.data?.constructor?.name ?? c.image?.data?.constructor?.name } : {}) };
        c.dispose();
        if (dev && w && h) {   // the same size's level 0, RGBA8, in bands by writeTexture (the bytes: a data texture's own, else zeros)
          const bytes = c.isDataTexture && c.image.data?.length === w * h * 4 ? c.image.data : new Uint8Array(w * h * 4);
          const g = dev.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
          await idle(); let worst = 0; const b0 = performance.now();
          for (let y = 0; y < h; y += band) { const n = Math.min(band, h - y), t1 = performance.now();
            dev.queue.writeTexture({ texture: g, origin: [0, y] }, bytes, { offset: y * w * 4, bytesPerRow: w * 4 }, [w, n]); worst = Math.max(worst, performance.now() - t1); }
          await idle(); row.banded = { band, bands: Math.ceil(h / band), worstCall: +worst.toFixed(2), toIdle: +(performance.now() - b0).toFixed(1) }; g.destroy();
        }
        out.push(row);
      }
      state.hold = false; return out;
    } };
  }
  // ---- the spirit's view (docs/webgpu-port.md, "The spirit's view"): ?spirit=1 builds the client's own SpiritControl on
  // the page (gpu/spirit.js: its veil, post pass, glows, columns and wisps on node materials) and draws the page's frame
  // through its render (the world, the post pass, the layer-1 redraw, the souls' layer 2): a renderer.render of the page's
  // scene goes there, every other render as it was, and the client's own framebuffer copy (made outside a render) is passed
  // over, as the post quad's viewportTexture copies the same frame inside its render. &post=0 leaves the post pass out.
  // Running free, the look is applied after the atmosphere's update, where the client's main.js applies it (before the
  // weather's haze), and the wisp hovers ahead of the camera; held, applyState sets the game's dumped spirit
  // (gpu/spiritState.js) and checks it (spiritCheck); noSpirit() is the same held frame with the world's pass alone, and
  // spiritPort.on = false times the frame without the spirit's passes
  if (SPIRIT) {
    const { portSpirit } = await import('./spirit.js'), SS = await import('./spiritState.js'), W = window.__wg;
    const sp = portSpirit({ renderer, scene, camera, atmosphere, animals, post: P.get('post') !== '0' }), spirit = sp.spirit;
    const render0 = renderer.render.bind(renderer), copy0 = renderer.copyFramebufferToTexture.bind(renderer);
    let inner = false; sp.on = true;
    renderer.render = (s, c) => { if (inner || s !== scene || !sp.on) return render0(s, c); inner = true; try { sp.sync(); spirit.render(renderer, s, c); } finally { inner = false; } };
    renderer.copyFramebufferToTexture = (t, r) => t === spirit.view.post.tex ? undefined : copy0(t, r);
    const haze0 = atmosphere.applyWeatherHaze.bind(atmosphere); let t0 = performance.now();
    atmosphere.applyWeatherHaze = (...a) => { const now = performance.now(); sp.step(Math.min((now - t0) / 1000, 0.1)); t0 = now; return haze0(...a); };
    const apply0 = W.applyState;
    W.applyState = async function (s) {
      const r = await apply0.call(this, s); this.spiritCheck = null;
      if (s.spirit) { const pre = SS.uniformDiff(spirit, s.spirit); SS.applySpirit(spirit, s.spirit); if (!sp.post) spirit.view.post.scene.children[0].visible = false; sync(); this.spiritCheck = SS.spiritCheck(spirit, s.spirit, pre); }
      return r;
    };
    W.noSpirit = () => { sp.on = false; try { return W.capture(); } finally { sp.on = true; } };
    W.spirit = spirit; W.spiritPort = sp;
  }
  // ---- the weather (docs/webgpu-port.md, "The weather"): ?weather=1 builds the client's own Precip (weather.js: its seeds,
  // its update, its uniforms) on the page's scene and camera, its Points drawn as instanced quads (gpu/weather.js); the
  // page runs no Weather (no forecast is fetched). Running free, &wx=rain or &wx=snow feeds Precip.update a fixed rain or
  // snow after the atmosphere's update; held, applyState sets the game's dumped Precip (gpu/weatherState.js) and checks it
  // (weatherCheck), and a dump without one hides it; noWeather() is the same held frame without the rain or snow
  if (WEATHER) {
    const { portWeather } = await import('./weather.js'), WS = await import('./weatherState.js'), W = window.__wg;
    const wp = portWeather({ renderer, scene, camera }), precip = wp.precip;
    const render1 = renderer.render.bind(renderer);
    renderer.render = (s, c) => { if (s === scene) wp.sync(); return render1(s, c); };
    const wx = P.get('wx');
    if (wx === 'rain' || wx === 'snow') {
      const fx = { rain: wx === 'rain' ? 3 : 0, snow: wx === 'snow' ? 1 : 0, drizzle: 0, windMs: 2.8, gust: 1, windTo: [1, 0.25] };
      const haze1 = atmosphere.applyWeatherHaze.bind(atmosphere); let t1 = performance.now();
      atmosphere.applyWeatherHaze = (...a) => { const now = performance.now(); precip.update(Math.min((now - t1) / 1000, 0.1), fx); t1 = now; return haze1(...a); };
    }
    const apply1 = W.applyState;
    W.applyState = async function (s) {
      const r = await apply1.call(this, s); this.weatherCheck = null;
      if (s.weather) { const pre = WS.precipUniformDiff(precip, s.weather); WS.applyPrecip(precip, s.weather); this.weatherCheck = WS.precipCheck(precip, s.weather, pre); }
      else precip.points.visible = false;
      return r;
    };
    W.noWeather = () => { const v = precip.points.visible; precip.points.visible = false; try { return W.capture(); } finally { precip.points.visible = v; } };
    W.precip = precip; W.weatherPort = wp;
  }
  // ---- the senses' overlays (docs/webgpu-port.md, "The senses' overlays"): ?scent=1, ?sniff=1, ?forage=1, ?quarry=1,
  // ?sight=1, ?carrion=1 build the client's own Scent, SniffWave, Forage, Quarry, Sight and Carrion on the page's scene and
  // camera, each constructor given stand-ins for the body, the animals and the needs (none of which it reads when built),
  // and swap node materials onto what they draw (gpu/scent.js, sniffWave.js, forage.js, quarry.js, sight.js, carrion.js).
  // The page has no player body, so running free nothing of theirs is drawn; held, applyState puts the game's dumped draw
  // state into each (gpu/sensesState.js) and checks it (senseCheck), and a dump without one hides it; noSense(name) is the
  // same held frame without that module
  if (SENSES.length) {
    const SS = await import('./sensesState.js'), W = window.__wg, built = {};
    const flight = { pos: new THREE.Vector3(), yaw: 0 }, seasonNow = () => season;
    const A0 = { observer: null, list: [], meshes: [], rarity: [], heights: tile.heights, speciesList: () => [], scentSources() {}, alive: () => false, scentHeight: () => 0, scavenges: () => false };
    const make = {
      scent: async () => { const [{ Scent }, G] = await Promise.all([import('../scent.js'), import('./scent.js')]); const m = new Scent({ tile, animals: A0, flight, ground: null, flier: null, scene, camera }); return { m, sync: G.portScent(m) }; },
      sniff: async () => { const [{ SniffWave }, G] = await Promise.all([import('../sniffWave.js'), import('./sniffWave.js')]); const m = new SniffWave({ tile, scene, camera, animals: A0, forage: null, scent: null, flight, season: seasonNow }); return { m, sync: G.portSniff(m) }; },
      forage: async () => { const [{ Forage }, G] = await Promise.all([import('../forage.js'), import('./forage.js')]);
        const m = new Forage({ tile, needs: { foodPlants: () => new Set() }, forbs: W.forbs || { uniforms: {}, species: [], states: [] }, shrubs: shrubs || { uniforms: {} }, veg, grass, scene, flight, ground: null, season: seasonNow }); return { m, sync: G.portForage(m) }; },
      quarry: async () => { const [{ Quarry }, G] = await Promise.all([import('../quarry.js'), import('./quarry.js')]); const m = new Quarry({ animals: A0, sight: { focus: null }, camera, scene, dom: renderer.domElement, flight }); return { m, sync: G.portQuarry(m) }; },
      sight: async () => { const [{ Sight }, G] = await Promise.all([import('../sight.js'), import('./sight.js')]); const m = new Sight({ tile, animals: A0, flight, veg: null, scene, camera }); return { m, sync: G.portSight(m) }; },
      carrion: async () => { const [{ Carrion }, G] = await Promise.all([import('../carrion.js'), import('./carrion.js')]); const m = new Carrion({ tile, animals: A0, scene, flight, ground: null, flier: null, needs: null, season: seasonNow }); return { m, sync: G.portCarrion(m) }; },
    };
    for (const k of SENSES) { built[k] = await make[k](); SS.hideSense(k, built[k].m); }
    const render2 = renderer.render.bind(renderer);
    renderer.render = (s, c) => { if (s === scene) for (const b of Object.values(built)) b.sync(); return render2(s, c); };
    const apply2 = W.applyState;
    W.applyState = async function (s) {
      const r = await apply2.call(this, s); const D = s.senses || {}; this.senseCheck = {};
      for (const [k, b] of Object.entries(built)) {
        if (!D[k]) { SS.hideSense(k, b.m); this.senseCheck[k] = 'none in the dump'; continue; }
        const pre = SS.senseUniformDiff(k, b.m, D[k]); SS.applySense(k, b.m, D[k]); this.senseCheck[k] = SS.senseCheck(k, b.m, D[k], pre);
      }
      sync(); return r;
    };
    W.noSense = k => { const P0 = Object.values(SS.senseParts(k, built[k].m)), v = P0.map(p => p.obj.visible); P0.forEach(p => { p.obj.visible = false; });
      try { return W.capture(); } finally { P0.forEach((p, i) => { p.obj.visible = v[i]; }); } };
    W.senses = built;
  }
  // ---- the close tier's leaf level (?close=1&leaves=1; docs/webgpu-port.md, "The leaf level"): the client's own updateLeaves
  // choosing, building and placing the leaf meshes (each frame while running), their material gpu/leaves.js's. Held
  // (scratch/webgpu-port/leaves_gl.js: the game's leaf level settled at its close eye and dumped as s.leaves): the dumped
  // leafR, the page's own leaf level settled at the same close eye (gpu/leafSums.js), its choice, geometry and hand flags
  // against the game's (leafCheck); a dump without it: the leaf level off (the pool hidden, every hand flag 0). noLeaves
  if (LEAVES && veg) {
    const W = window.__wg, apply2 = W.applyState;
    const kept = new Map(), hands = on => { for (const arr of Object.values(veg.meshes)) for (const e of arr) { const h = e.close.hand; if (!on) { kept.set(h, Float32Array.from(h.array)); h.array.fill(0); } else if (kept.has(h)) h.array.set(kept.get(h)); h.clearUpdateRanges(); h.needsUpdate = true; } };
    W.leafPort = leafPort;
    W.applyState = async function (s) {
      const r = await apply2.call(this, s); this.leafCheck = null;
      if (s.trees && s.leaves) {
        const D = s.leaves, j = JSON.stringify; veg.lodU.leafR.value.fromArray(D.leafR);
        const c = settleLeaves(veg, veg.lodU.closeEye.value.clone()); sync();
        this.leafCheck = { trees: [c.trees, D.trees], quads: [c.quads, D.quads], drawn: j(c.drawn) === j(D.drawn) ? 'same' : { page: c.drawn, game: D.drawn },
          geo: j(c.geo) === j(D.geo) ? 'same' : { page: c.geo, game: D.geo }, hands: [c.hands, D.hands], hsum: c.hsum === D.hsum ? 'same' : [c.hsum, D.hsum], leafR: [c.leafR, D.leafR], stats: { ...veg.leafStats } };
      } else { for (const m of veg.leafPool) m.visible = false; hands(false); sync(); }
      return r;
    };
    W.noLeaves = () => { const M = veg.leafPool.filter(m => m.visible); M.forEach(m => { m.visible = false; }); hands(false);
      try { return W.capture(); } finally { M.forEach(m => { m.visible = true; }); hands(true); } };
  }
  // ---- the games' overlays (docs/webgpu-port.md, "The games' overlays"): ?dig=1, ?acorns=1, ?roads=1, ?first=1 build the
  // client's own Dig (with its Carve and Roots), AcornGame, RoadsOverlay and FirstSession's beams on the page's scene and
  // camera, each given stand-ins for the body, the animals and the game's other parts (none of which it reads when built,
  // nor when drawn), and swap node materials onto what they draw (gpu/dig.js, ...). The page has no player body, no dig
  // channel, no acorn world, so running free nothing of theirs is drawn; held, applyState puts the game's dumped draw state
  // into each (gpu/gamesState.js: the dig's regions made by Carve's own rebuild) and checks it (gameCheck), and a dump
  // without one hides it. The dig's underground view is the client's own Dig.xray after the frame, as main.js drawWorld
  // has it. noGame(name) is the same held frame without that module
  if (GAMES.length) {
    const GS = await import('./gamesState.js'), W = window.__wg, built = {};
    const flight = { pos: new THREE.Vector3(), yaw: 0 }, none = () => null;
    const make = {
      dig: async () => { const [{ Dig }, G] = await Promise.all([import('../dig.js'), import('./dig.js')]);
        const gc = { on: false, mode: null, code: null, flight, S: {}, say() {} };
        const m = new Dig({ tile, scene, camera, flight, ground: gc, animals: { heights: tile.heights, list: [] }, squirrel: null, needs: null, season: none });
        const port = G.portDig(m, renderer, camera); return { m, sync: port.sync, after: port.draw, ctx: {} };
      },
      acorns: async () => { const [{ AcornGame }, G] = await Promise.all([import('../acorns.js'), import('./acorns.js')]);
        const m = new AcornGame(tile, scene, flight, { oaks: [], version: 0 }, {}); m.camera = camera;
        return { m, sync: G.portAcorns(m, camera).sync, ctx: { camera } };
      },
      roads: async () => { const [{ RoadsOverlay }, G] = await Promise.all([import('../roadsOverlay.js'), import('./roads.js')]);
        const m = new RoadsOverlay(tile, scene); G.portRoads(m); return { m, ctx: {} };
      },
      // sight's highlighted bodies: the senses' Sight given the page's Animals (its own mesh(k) then clones their drawn tiers)
      highlights: async () => { const S = W.senses?.sight?.m; if (!S || !animals) throw new Error('?highlights=1 needs ?sight=1 and ?animals=1');
        const G = await import('./sight.js'); S.animals = animals; return { m: S, ctx: {}, sync: G.portHighlights(S) };
      },
      first: async () => { const G = await import('./first.js'), Beam = G.beamClass(scene, tile);
        return { m: { beams: [] }, ctx: { beam: (h, r) => G.makeBeam(Beam, scene, h, r) } };
      },
    };
    for (const k of GAMES) { built[k] = await make[k](); GS.hideGame(k, built[k].m); }
    const render3 = renderer.render.bind(renderer);
    renderer.render = (s, c) => {
      if (s !== scene) return render3(s, c);
      for (const b of Object.values(built)) b.sync?.();
      const r = render3(s, c); for (const b of Object.values(built)) b.after?.(); return r;
    };
    const apply3 = W.applyState;
    W.applyState = async function (s) {
      const r = await apply3.call(this, s); const D = s.games || {}; this.gameCheck = {};
      for (const [k, b] of Object.entries(built)) {
        if (!D[k]) { GS.hideGame(k, b.m); this.gameCheck[k] = 'none in the dump'; continue; }
        const pre = GS.gameUniformDiff(k, b.m, D[k]); GS.applyGame(k, b.m, D[k], b.ctx); this.gameCheck[k] = GS.gameCheck(k, b.m, D[k], pre);
      }
      sync(); return r;
    };
    W.noGame = k => GS.withoutGame(k, built[k].m, () => W.capture());
    W.games = built;
  }
  // ---- the trees' last pieces (docs/webgpu-port.md, "The trees' last pieces"), held from the game's state (gpu/treeLifeState.js):
  // ?closelife=1 the client's own CloseLife on the page's Vegetation (its near set the trees' apply made the game's), a
  // stand-in acorn game holding the dumped granary counts, its own update at the dumped eye, its three meshes on patched
  // Lambert node materials (gpu/treeLife.js); lifeCheck. ?dens=1 (with ?dig=1) the games' block's Dig's own Dens on node
  // materials, the dumped silhouette and outlines put in, drawn by the client's own xray; densCheck. ?sqcut=1 the squirrel's
  // cut (gpu/squirrelCut.js): the dumped LEAF_CUT put into the client's own objects, and before each frame its switch puts
  // the cut twins of the near cards, close cards and close twigs in while a.w > 0 (the materials without it otherwise);
  // cutCheck. noLife, noDens, noCut
  if (CLOSELIFE || SQCUT || DENS) {
    const TL = await import('./treeLifeState.js'), TP = await import('./treeLife.js'), W = window.__wg, tl = W.treeLife = {};
    if (CLOSELIFE) {
      if (!veg) throw new Error('?closelife=1 needs the trees (?trees=...)');
      const [{ CloseLife }, { seasonState }] = await Promise.all([import('../closeLife.js'), import('../terrain.js')]);
      tl.life = new CloseLife({ scene, veg, atmosphere, acorns: { world: { granaries: {} } } }); tl.life.set(false); TP.portCloseLife(tl.life);
      tl.month = () => (seasonState.date || new Date()).getMonth();
    }
    if (DENS) {
      const D = W.games?.dig?.m; if (!D) throw new Error('?dens=1 needs ?dig=1');
      tl.dens = D.dens; TP.portDens(tl.dens); for (const m of Object.values(TL.densParts(tl.dens))) m.visible = false;
    }
    if (SQCUT) {
      if (!veg || !port) throw new Error('?sqcut=1 needs the trees (?trees=...)');
      const [{ portCut }, { LEAF_CUT }] = await Promise.all([import('./squirrelCut.js'), import('../squirrelControl.js')]);
      tl.cutU = LEAF_CUT; tl.cut = portCut(veg, port);
      const render4 = renderer.render.bind(renderer);
      renderer.render = (s, c) => { if (s === scene) tl.cut.sync(); return render4(s, c); };
    }
    const apply4 = W.applyState;
    W.applyState = async function (s) {
      const r = await apply4.call(this, s); this.lifeCheck = this.densCheck = this.cutCheck = null;
      if (tl.cut) { if (s.sqCut) { TL.cutApply(tl.cutU, s.sqCut); this.cutCheck = TL.cutCheck(tl.cutU, s.sqCut); } else { tl.cutU.a.value.w = 0; this.cutCheck = 'none in the dump'; } tl.cut.sync(); }
      if (tl.life) { if (s.closeLife && s.trees) { TL.lifeApply(tl.life, s.closeLife); this.lifeCheck = TL.lifeCheck(tl.life, s.closeLife, tl.month()); } else { tl.life.set(false); this.lifeCheck = 'none in the dump'; } }
      if (tl.dens) { if (s.dens) { TL.densApply(tl.dens, s.dens); this.densCheck = TL.densCheck(tl.dens, s.dens); } else { for (const m of Object.values(TL.densParts(tl.dens))) m.visible = false; this.densCheck = 'none in the dump'; } }
      sync(); return r;
    };
    W.noLife = () => TL.withoutLife(tl.life, () => W.capture());
    W.noDens = () => TL.withoutDens(tl.dens, () => W.capture());
    W.noCut = () => TL.withoutCut(tl.cutU, () => W.capture());
  }
  status(`${backend} (${OUT}) ${tile.id}: ready`);
  window.__wgReady = true;
}
main().catch(e => { console.error(e); status('error: ' + e.message); window.__wgError = String(e.stack || e); });
