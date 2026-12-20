import * as THREE from 'three';
import { animalKind } from './animalSums.js';
import { buildPlayer, applyPlayer, playerCheck } from './playerState.js';
import { buildRaven, applyRaven, ravenCheck } from './ravenState.js';
import { portLambert } from './lambert.js';

// The player's own body on the WebGPU page (docs/webgpu-port.md, "Module 10, part 8"): the page has no player, so the
// harness's dump (state.js prep({ player: true }): s.animals.player, gpu/playerState.js) builds one by the client's own
// meshFor (gpu/playerState.js buildPlayer) in a group of its own, sets the game's arrays and uniforms into it, and puts
// its meshes on node materials through the animals' port (gpu/animals.js portAnimals: the body's model given by mesh, its
// group a root of the caster seam), its caster proxy (cascade 0) on the body's depth twin. A body whose path has no node
// material yet is hidden and reported (check.ported false).
// holdPlayer(ctx, D, prev): ctx { animals, atmosphere, scene, port, shadows }; D the dump's player (null: the body hidden);
// prev the last call's result (the same body is kept for the same model). Returns { body, head, group, name, check }.
export async function holdPlayer(ctx, D, prev = null) {
  if (!D) { if (prev) prev.group.visible = false; return prev; }
  if (D.raven) return holdRaven(ctx, D, prev);
  let P = prev && prev.name === D.name ? prev : null;
  if (!P) {
    if (prev) prev.group.removeFromParent();
    const group = new THREE.Group(); group.name = 'player'; ctx.scene.add(group); ctx.port.roots.add(group);
    P = { ...(await buildPlayer({ animals: ctx.animals, atmosphere: ctx.atmosphere, scene: group }, D)), group, name: D.name };
  }
  P.group.visible = true;
  applyPlayer(P, D);
  const m = P.body.mesh;
  ctx.port.models.set(m, P.body.model);
  const nm = ctx.port.material(m);
  if (!nm) { m.visible = false; m.userData.gpuWaiting = true; }
  // the caster proxy: made again now that the port knows the body's model (addCaster ran inside meshFor, before it did)
  ctx.port.casters.delete(m);
  for (const p of ctx.shadows?.casters.get(m) || []) { const mat = ctx.port.caster(m, p); if (mat) p.material = mat; }
  const shell = P.body.hero?.shell || null;
  if (shell) { ctx.port.models.set(shell, P.body.model); const sm = ctx.port.material(shell); if (!sm) { shell.visible = false; shell.userData.gpuWaiting = true; } }
  P.check = { kind: animalKind(m), ported: !!nm, shells: shell ? !!(shell.material.isNodeMaterial) : null, records: playerCheck(P, D) };
  return P;
}

// The player's raven (gpu/ravenState.js): raven.js's own Raven on a stand-in flight body; its flying model's meshes on the
// patched Lambert node material (gpu/lambert.js; their caster is the simple depth, as the game's), the ground raven through
// the animals' port (its model given, its depth twin's caster).
async function holdRaven(ctx, D, prev) {
  let P = prev && prev.name === 'raven ' + D.kind ? prev : null;
  if (!P) {
    if (prev) prev.group.removeFromParent();
    const group = new THREE.Group(); group.name = 'player'; ctx.scene.add(group); ctx.port.roots.add(group);
    P = { ...(await buildRaven({ atmosphere: ctx.atmosphere, scene: group }, D)), group, name: 'raven ' + D.kind };
  }
  P.group.visible = true;
  const R = P.raven;
  portLambert(R.group);
  applyRaven(P, D);
  let ported = true;
  const G = R.ground;
  if (G) {
    ctx.port.models.set(G, R.groundModel);
    if (!ctx.port.material(G)) { G.visible = false; G.userData.gpuWaiting = true; ported = false; }
    ctx.port.casters.delete(G);
    for (const p of ctx.shadows?.casters.get(G) || []) { const mat = ctx.port.caster(G, p); if (mat) p.material = mat; }
  }
  P.check = { kind: 'raven', ported, fly: D.fly, ground: !!D.ground?.visible, records: ravenCheck(P, D) };
  return P;
}
