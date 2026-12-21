import * as THREE from 'three';
import { uniform, uniformArray, texture, int, renderGroup } from 'three/tsl';
import { TextureNode, WGSLNodeBuilder } from 'three/webgpu';

// three r186.1's TextureNode.clone (every texture(node, uv), .sample, .grad, .level, .compare, textureLoad of a node makes
// one) builds the clone with a null uv, so it applies the texture's uv matrix again whatever the node it is made from was
// set to; a node set without it (setUpdateMatrix(false): st below, the trees' per-draw maps, the bone textures) keeps
// that in its clones here. A node three made with the matrix is unchanged (docs/webgpu-port.md, "The speed lane")
{
  const P = TextureNode.prototype, clone0 = P.clone;
  if (!P.gpuKeepsMatrix) {
    P.gpuKeepsMatrix = true;
    P.clone = function () { const n = clone0.call(this); if (this.updateMatrix === false && n.updateMatrix === true) n.setUpdateMatrix(false); return n; };
  }
}

// The two-renderer convention (docs/webgpu-port.md): every module keeps its CPU side and its `{ value }` uniform objects
// where they are (atmosphere.js `uniforms`, wind.js `windUniforms`, terrain.js `groundUniforms`, ...), shared by both
// renderers, and its GLSL stays beside them until the cutover. Its WebGPU form is a file under client/src/gpu/ whose
// node materials read those very objects through the helpers below: one node per shared object (so every material that
// binds `atmo.sunDir` binds one uniform), its value copied from the object once a frame by syncShared() (called before
// each render), so the CPU code that sets `uniforms.x.value` needs no change and knows nothing of nodes.
//
// - su(obj, type): a uniform node for a `{ value }` holding a number, Vector2/3/4, Color or Matrix4. Objects are held by
//   reference (three's uniform buffer compares and uploads their components each render); a number is copied in sync.
// - sa(obj, type): a uniform array node for a `{ value: [...] }` of numbers, vectors or matrices (updated each render by
//   three, from the same array).
// - st(obj, blank): a texture node for a `{ value: Texture }`. The node's kind (2D, array, depth, its sample type) is fixed
//   when a material is built, so `blank` must be the same kind as what the object will hold; a null value shows `blank`.
//   sync() swaps the texture in when the object's changes.
const U = new Map(), A = new Map(), T = new Map();
// one uniform buffer for them all, compared and written once a render (three's renderGroup), rather than three's default
// of a buffer per object (objectGroup) holding a copy of every one, compared and rewritten for each draw
// (docs/webgpu-port.md, "The CPU side"). ?ugroup=object restores the default, for the measure
const SHARED_GROUP = new URLSearchParams(location.search).get('ugroup') === 'object' ? null : renderGroup;

export function su(obj, type = null) {
  let n = U.get(obj);
  if (!n) {
    const v = obj.value;
    n = (type ? uniform(v, type) : uniform(v));
    if (SHARED_GROUP) n.setGroup(SHARED_GROUP);
    U.set(obj, n);
  }
  return n;
}
export function sa(obj, type) {
  let n = A.get(obj);
  if (!n) { n = uniformArray(obj.value, type); if (SHARED_GROUP) n.setGroup(SHARED_GROUP); A.set(obj, n); }
  return n;
}
const blanks = {};
export function blank(kind = '2d') {
  return blanks[kind] || (blanks[kind] = makeBlank(kind));
}
function makeBlank(kind) {
  let t;
  if (kind === 'array') t = new THREE.DataArrayTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, 1);
  else if (kind === 'float') t = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
  else if (kind === 'depth') { t = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); t.compareFunction = THREE.LessEqualCompare; }   // a shadow map's kind: compared
  else t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  t.magFilter = t.minFilter = THREE.LinearFilter;   // filterable: a sampler is bound (see st)
  if (kind !== 'depth') t.needsUpdate = true;
  return t;
}
// Each st() node shows a blank of its own: three's builder binds texture nodes by their texture's uuid (TextureNode
// getUniformHash), so two nodes holding the same blank when a material is built share one binding, and the material
// samples the first's texture for both after sync has put two different ones in. The shrub field's twig pictures (twA,
// twB: null until the first bake) did so whenever the far program was built before the pictures, the next place after an
// Exit among them: its far sage drew twB's coverage from twA (docs/webgpu-port.md, "The exited world: what kept it")
const ownBlank = e => e.blank || (e.blank = makeBlank(e.kind));
// The shader a node material compiles to binds a sampler for a texture only if the texture it holds then is filterable
// (WGSLNodeBuilder.isUnfilterable: Nearest min and mag, an integer format, a multisampled one); a texture swapped in
// later does not change that. So a node starts on a filterable blank whenever the object holds a Nearest one then
// (groundDetail.js's 1x1 stand-ins), and sync swaps the object's texture in.
const nearest = t => t && t.minFilter === THREE.NearestFilter && t.magFilter === THREE.NearestFilter;
// A node's material can be built after sync has put a Nearest texture in: a material made later (the next world's
// ground after an Exit, whose node was made in the first world and holds groundDetail.js's Nearest stand-in again by
// then, resetDetailUniforms), or one compiled after a render of the title screen synced it. Built so, its WGSL had no
// sampler while its textureGrad names one ("unresolved value 'nodeUniform49_sampler'": the ground's pipeline invalid in
// every world after the first, docs/webgpu-port.md, "The entry page: the play not yet run"). A Nearest 8-bit texture
// that sync puts in a node is marked, and three's builder counts a marked one as filterable, as the blank it was made
// on: a sampler is bound, and it samples by the texture's own Nearest filters as the first world's did after its sync
const SAMPLED = new WeakSet();
{
  const P = WGSLNodeBuilder.prototype, iu0 = P.isUnfilterable;
  if (!P.gpuSampled) { P.gpuSampled = true; P.isUnfilterable = function (t) { return SAMPLED.has(t) ? false : iu0.call(this, t); }; }
}
const markSampled = t => { if (nearest(t) && t.type === THREE.UnsignedByteType) SAMPLED.add(t); return t; };
// The node is made without three's uv transform (setUpdateMatrix(false)): a texture node made with no uv applies the
// texture's matrix (offset, repeat) to every fetch made from it, a mat3 uniform times vec3(uv, 1) per tap in the WGSL and a
// node update per draw on the CPU, where the GLSL samples its uniforms' textures at the uv it is given (docs/webgpu-port.md,
// "The speed lane": 18 such products a ground pixel, 60 a skinned vertex)
export function st(obj, kind = '2d') {
  let e = T.get(obj);
  if (!e) { const v = obj.value; e = { kind, blank: null }; e.node = texture(v && !nearest(v) ? v : ownBlank(e)).setUpdateMatrix(false); T.set(obj, e); }
  return e.node;
}
// Many small `{ value: [...] }` arrays packed into one uniform array of vec4 (WebGPU allows 12 uniform buffers a shader
// stage, and each uniformArray node is a buffer of its own): add(obj, type) gives an accessor with element(i) as the
// GLSL's obj[i] reads ('vec4', 'vec2' or 'float' elements; a Color's r, g, b as a vec3's); sync copies every source array in each frame.
const TABLES = new Set();
export class Table {
  constructor() { this.arr = []; this.ents = []; this.node = null; TABLES.add(this); }
  add(obj, type) {
    let e = this.ents.find(x => x.obj === obj);
    if (!e) {
      if (this.node) throw new Error('Table: add after the table is in use');
      e = { obj, type, off: this.arr.length, n: obj.value.length };
      for (let i = 0; i < e.n; i++) this.arr.push(new THREE.Vector4());
      this.ents.push(e); this.copy(e);
    }
    return { element: i => {
      if (!this.node) { this.node = uniformArray(this.arr, 'vec4'); if (SHARED_GROUP) this.node.setGroup(SHARED_GROUP); }
      const el = this.node.element(typeof i === 'number' ? int(i + e.off) : int(i).add(e.off));
      return e.type === 'vec4' ? el : e.type === 'vec2' ? el.xy : el.x;
    } };
  }
  copy(e) {
    const src = e.obj.value;
    for (let i = 0; i < e.n; i++) { const v = src[i], d = this.arr[e.off + i]; if (typeof v === 'number') d.set(v, 0, 0, 0); else if (v.isVector4) d.copy(v); else if (v.isColor) d.set(v.r, v.g, v.b, 0); else d.set(v.x, v.y, v.z ?? 0, 0); }
  }
  sync() { for (const e of this.ents) this.copy(e); }
}
// Before each render: numbers into their nodes, and textures swapped where the object's changed.
export function syncShared() {
  for (const [obj, n] of U) { const v = obj.value; if (typeof v === 'number' || typeof v === 'boolean') n.value = +v; else if (v !== n.value && v) n.value = v; }
  for (const [obj, n] of A) if (n.array !== obj.value) n.array = obj.value;
  for (const [obj, e] of T) { const v = obj.value || ownBlank(e); if (e.node.value !== v) e.node.value = markSampled(v); }
  for (const t of TABLES) t.sync();
}
