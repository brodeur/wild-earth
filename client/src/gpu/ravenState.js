import * as THREE from 'three';
import { Raven } from '../raven.js';
import { geoSum } from './animalSums.js';

// The player's raven held from one state (docs/webgpu-port.md, "Module 10, part 8"), as gpu/playerState.js holds a ground
// body: imported by the game page (state.js prep({ player: true }) when the raven is the body) and by the page
// (gpu/player.js holdRaven), so both read, write and check it the same way. The raven is raven.js's Raven: the flying model
// (a skinned glTF on patched Lambert, posed by its mixer and the fold) hanging from flight.body, and the ground raven (one
// instance of the ambient ravens' ground model on animalMaterial with the look's head) in the scene. The page builds its
// own Raven on a stand-in flight body; the pose is carried as the flight body's world matrix, the model group's tilt and
// every bone's local transform (the mixer is not run on the page), the opacities as the swaps left them.
// - ravenBody(W): the game's raven when it is the body (no other control on), else null.
// - ravenState(R, head): the dump. buildRaven({ atmosphere, scene }, D): the page's Raven (waits for both models).
// - applyRaven(P, D), ravenSums(R, head), ravenCheck(P, D).

const arr = a => Array.from(a);
const sum = (a, n = a.length) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * (1 + (i % 97)); return s; };
const bones = R => { const out = []; R.model?.traverse(o => { if (o.isBone) out.push(o); }); return out; };
export function ravenBody(W) {
  const R = W.raven, on = o => o?.on;
  if (!R || on(W.ground) || on(W.squirrel) || on(W.woodpecker) || on(W.flier) || on(W.spirit) || W.flight?.spirit || R.hidden) return null;
  return R;
}
export function ravenSums(R, head) {
  const out = { kind: R.kind, fly: R.group.visible, body: sum(R.parent.matrixWorld.elements), tilt: R.group.rotation.x, op: R.opFly, head: head.value };
  out.bones = sum(bones(R).flatMap(b => [...b.position.toArray(), ...b.quaternion.toArray(), ...b.scale.toArray()]));
  const meshes = []; R.model?.traverse(o => { if (o.isMesh) meshes.push(geoSum(o.geometry)); }); out.meshes = meshes;
  const G = R.ground;
  out.ground = G ? { visible: G.visible, g: geoSum(G.geometry), m: sum(G.instanceMatrix.array, 16), aAnim: sum(G.geometry.attributes.aAnim.array, 4), aAnim2: sum(G.geometry.attributes.aAnim2.array, 4), op: (G.userData.gpuSrcMaterial || G.material).opacity } : null;
  return out;
}
export function ravenState(R, head) {
  const d = { raven: true, kind: R.kind, fly: R.group.visible, body: arr(R.parent.matrixWorld.elements), tilt: R.group.rotation.x, op: R.opFly, head: head.value };
  d.bones = bones(R).map(b => [...b.position.toArray(), ...b.quaternion.toArray(), ...b.scale.toArray()]);
  const G = R.ground;
  if (G) d.ground = { visible: G.visible, m: arr(G.instanceMatrix.array.subarray(0, 16)), aAnim: arr(G.geometry.attributes.aAnim.array), aAnim2: arr(G.geometry.attributes.aAnim2.array), op: (G.userData.gpuSrcMaterial || G.material).opacity };
  d.sums = ravenSums(R, head);
  return d;
}
const wait = (f, ms) => new Promise((res, rej) => { const t0 = performance.now(), go = () => f() ? res() : performance.now() - t0 > ms ? rej(new Error('gpu/ravenState: the raven did not load')) : setTimeout(go, 100); go(); });
export async function buildRaven({ atmosphere, scene }, D) {
  const head = { value: 0 }, parent = new THREE.Group();
  parent.name = 'player raven body'; parent.matrixAutoUpdate = false; parent.userData.flight = { headYaw: head, gnd: {}, pos: new THREE.Vector3() };
  scene.add(parent);
  const R = new Raven(parent, atmosphere);
  await R.setModel(D.kind);
  if (D.ground) await wait(() => R.ground, 60000);
  return { raven: R, head };
}
export function applyRaven(P, D) {
  const R = P.raven; P.head.value = D.head;
  R.parent.matrix.fromArray(D.body); R.parent.matrixWorldNeedsUpdate = true;
  R.group.rotation.x = D.tilt; R.group.visible = D.fly;
  R.setFlyOpacity(D.op);
  bones(R).forEach((b, i) => { const v = D.bones[i]; if (!v) return; b.position.fromArray(v, 0); b.quaternion.fromArray(v, 3); b.scale.fromArray(v, 7); });
  const G = R.ground, g = D.ground;
  if (G && g) {
    G.visible = g.visible; G.instanceMatrix.array.set(g.m); G.instanceMatrix.needsUpdate = true;
    for (const n of ['aAnim', 'aAnim2']) { const a = G.geometry.attributes[n]; a.array.set(g[n]); a.needsUpdate = true; }
    (G.userData.gpuSrcMaterial || G.material).opacity = g.op;
  }
  R.parent.updateMatrixWorld(true);
}
export function ravenCheck(P, D) {
  const a = ravenSums(P.raven, P.head), b = D.sums, diff = [];
  for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) diff.push(k);
  return diff.length ? diff : 'same';
}
