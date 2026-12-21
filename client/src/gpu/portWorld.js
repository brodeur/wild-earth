// The swaps both WebGPU pages make on the client's own instances (docs/webgpu-port.md, "The entry page"): the test page
// (client/webgpu.html, gpu/main.js) on the instances it builds, the game's entry page (client/webgpu-game.html,
// gpu/game.js) on the game's own world as main.js built it. Each takes a client object and puts its meshes on the node
// materials of client/src/gpu/; none builds anything of the client's.
import * as THREE from 'three';
import { groundMaterial } from './terrain.js';
import { skyMaterial, CloudBake } from './sky.js';
import { veilMaterial, postMaterial, glowMaterial, columnMaterial, portWisp } from './spirit.js';
import { precipQuads } from './weather.js';
import { NOTHING } from './scent.js';

// The terrain's chunks on the ground's node materials (each GLSL material's node twin, over terrain.uniforms: the
// ShaderMaterials' own uniform objects), and the fine mesh's attributes static: r186.1's WebGPU path re-uploads a
// DynamicDrawUsage attribute on every render (Attributes.update), 414 KB a frame there, where WebGL uploads on a version
// change only; the fine mesh sets needsUpdate when it rebuilds, so static draws the same (docs/webgpu-port.md, "The CPU
// side"). dyn: keep three's way. Returns the map of GLSL material to node material.
export function portTerrain(terrain, { output = 'material', dyn = false } = {}) {
  const mats = new Map([[terrain.material, groundMaterial(terrain.uniforms, { output })]]);
  if (terrain.materialNoCliff) mats.set(terrain.materialNoCliff, groundMaterial(terrain.uniforms, { noCliff: true, output }));
  terrain.group.traverse(o => { if (o.isMesh && mats.has(o.material)) o.material = mats.get(o.material); });
  if (!dyn) for (const a of Object.values(terrain.fine?.geo.attributes ?? {})) a.setUsage(THREE.StaticDrawUsage);
  return mats;
}

// The game's own SkyDome (sky.js) on the sky's node material, and the atmosphere's cloud shadow bake on gpu/sky.js's
// CloudBake (the same strips, origin and swap into RenderTargets): Atmosphere.bakeClouds, which SkyDome.update calls, goes
// to it, and atmosphere.cloudBake is it (main.js's warm-up compiles its scene, disposeGpu frees its targets and material).
export function portSkyDome(sky, atmosphere, { output = 'material' } = {}) {
  const src = sky.sky.material;
  sky.sky.material = skyMaterial(src.uniforms, { output });
  sky.sky.material.uniforms = src.uniforms;   // (the dome's uniforms stay where the game's code and the harness look for them)
  sky.sky.userData.gpuSrcMaterial = src;
  const bake = new CloudBake();
  atmosphere.cloudBake = bake;
  atmosphere.bakeClouds = (renderer, camera) => bake.bake(renderer, camera);
  return bake;
}

// The game's own SpiritControl (spirit.js) on node materials: the veil, the post pass (its copy by viewportTexture inside
// the post render: the renderer's copyFramebufferToTexture must pass over spirit.view.post.tex, which the caller sees to),
// the glow, the soul columns and every wisp, the player's and the souls'. post: false hides the post quad. Returns
// { sync } (before each render: the wisps' mist quads).
export function portSpiritControl(spirit, { post = true } = {}) {
  const V = spirit.view;
  V.shell.material = veilMaterial(V.shell.material);
  const quad = V.post.scene.children[0], fb = new THREE.FramebufferTexture(1, 1);   // (viewportTexture sizes it to the drawing buffer)
  quad.material = postMaterial(V.postMat, fb); if (!post) quad.visible = false;
  V.glow.material = glowMaterial(V.glowMat);
  V.beam.material = columnMaterial(V.beamMat);
  const syncs = [spirit.wisp, ...spirit.souls.slots.map(s => s.wisp)].map(portSpiritWisp);
  return { fb, sync() { for (const f of syncs) f(); } };
}

// a wisp (spirit.js Wisp) by gpu/spirit.js portWisp, its hidden mist points given a node material that draws nothing (so
// a compile of the hidden points, as main.js's compileNew makes, finds no GLSL). Returns the wisp's sync.
export function portSpiritWisp(w) {
  const sync = portWisp(w);
  w.mist.userData.gpuSrcMaterial = w.mist.material; w.mist.material = NOTHING;
  return sync;
}

// The game's own Precip (weather.js, the day's rain or snow) drawn as instanced quads (gpu/weather.js). Returns its sync.
export function portPrecip(precip) { return precipQuads(precip.points); }
