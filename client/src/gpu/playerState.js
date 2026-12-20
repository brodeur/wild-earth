import { GroundControl } from '../groundControl.js';
import { heroSettings } from '../hero.js';
import { playerLiveRow } from '../animalModels.js';
import { animalKind, geoSum, INST_ATTRS } from './animalSums.js';

// The player's own body held from one state (docs/webgpu-port.md, "Module 10, part 8: the player's body"): imported by the
// game page (scratch/webgpu-port/state.js prep({ player: true })) and by client/webgpu.html (gpu/main.js, the animals'
// block), so both read, write and check the body the same way. The body is the ground control's (groundControl.js meshFor:
// one InstancedMesh of count 1 on animalMaterial with the look's head, a snake's path, the leg engine's live row, and for a
// hero species hero.js heroPlayer's hero lod0 with its fur's shells as a child mesh). The page builds its own body by the
// client's own meshFor, called on a stand-in of the ground control (the fields meshFor reads), so the CPU side is the game's.
// Nothing here names a species: the dump carries the model's name and the body's code as the game holds them.
// - playerBody(W): the game's body now (the ground control's, when it is on), or null.
// - playerState(body, head): what the page needs to draw it (its model, instance arrays, the look's yaw, the snake's path,
//   the live row, the hero's shells) and its sums.
// - buildPlayer({ animals, atmosphere, scene }, D): the page's body for a dump, by the client's meshFor; waits for the hero
//   swap when the game's body had one. Returns { body, head } (head the stand-in's look uniform).
// - applyPlayer(P, D): the dump's arrays and uniforms into the page's body. playerSums(body, head) and playerCheck(P, D).

const arr = a => Array.from(a);
const sum = (a, n = a.length) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * (1 + (i % 97)); return s; };
export function playerBody(W) { const g = W.ground; return g?.on && g.body?.mesh ? g.body : null; }
const liveRow = model => { const L = model.live; if (!L) return null; const r = playerLiveRow(model); return L.data.subarray(r * L.width * 4, (r + 1) * L.width * 4); };
const shellOf = body => body.hero?.shell || null;

export function playerSums(body, head) {
  const m = body.mesh, g = m.geometry, out = { kind: animalKind(m), key: (m.userData.gpuSrcMaterial || m.material).customProgramCacheKey?.() || '', g: geoSum(g), n: m.count, m: sum(m.instanceMatrix.array, 16), head: head.value };
  for (const a of INST_ATTRS) { const at = g.attributes[a]; if (at?.isInstancedBufferAttribute) out[a] = sum(at.array, 4); }
  if (body.snPath) out.snPath = sum(body.snPath.value);
  const r = liveRow(body.model); if (r) out.live = sum(r);
  const sh = shellOf(body); out.hero = sh ? { shells: heroSettings.shells, visible: sh.visible || !!sh.userData.gpuWaiting, len: body.hero.fur.len.value, density: body.hero.fur.density.value, key: (sh.userData.gpuSrcMaterial || sh.material).customProgramCacheKey?.() || '' } : null;
  return out;
}
export function playerState(body, head) {
  const m = body.mesh, g = m.geometry, d = { name: body.mesh.name.replace(/^player /, ''), visible: m.visible, m: arr(m.instanceMatrix.array.subarray(0, 16)), head: head.value };
  for (const a of INST_ATTRS) { const at = g.attributes[a]; if (at?.isInstancedBufferAttribute) d[a] = arr(at.array.subarray(0, 4)); }
  if (body.snPath) d.snPath = arr(body.snPath.value);
  const r = liveRow(body.model); if (r) d.live = arr(r);
  d.sums = playerSums(body, head);
  return d;
}
// the page's body, by the client's own meshFor on a stand-in of the ground control (meshFor reads animals, atmosphere, the
// look's uniform, the locomotion table, the code and the scene, and keeps its promise in meshes)
export async function buildPlayer({ animals, atmosphere, scene }, D, { timeout = 120000 } = {}) {
  const head = { value: 0 };
  const stub = { animals, atmosphere, scene, flight: { headYaw: head }, loco: null, code: null, meshes: new Map() };
  const body = await GroundControl.prototype.meshFor.call(stub, D.name);
  if (!body) throw new Error(`playerState: no body for ${D.name}`);
  if (D.sums.hero) { const t0 = performance.now(); while (!body.hero && performance.now() - t0 < timeout) await new Promise(r => setTimeout(r, 100)); }
  return { body, head };
}
export function applyPlayer({ body, head }, D) {
  const m = body.mesh, g = m.geometry;
  m.instanceMatrix.array.set(D.m); m.instanceMatrix.needsUpdate = true; m.count = 1; m.visible = D.visible;
  for (const a of INST_ATTRS) if (D[a]) { const at = g.attributes[a]; at.array.set(D[a]); at.needsUpdate = true; }
  head.value = D.head;
  if (D.snPath && body.snPath) body.snPath.value.set(D.snPath);
  const r = liveRow(body.model); if (r && D.live) { r.set(D.live); body.model.live.tex.needsUpdate = true; }
  if (D.sums.hero && body.hero) { heroSettings.setShells(D.sums.hero.shells); body.hero.fur.shells.value = Math.max(1, D.sums.hero.shells); body.hero.shell.count = D.sums.hero.shells; }
}
export function playerCheck(P, D) {
  const s = playerSums(P.body, P.head), d = Object.keys({ ...s, ...D.sums }).filter(k => JSON.stringify(s[k]) !== JSON.stringify(D.sums[k]));
  return d.length ? d.map(k => [k, s[k], D.sums[k]]) : 'same';
}
