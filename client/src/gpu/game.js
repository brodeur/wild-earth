// The game on WebGPU (client/webgpu-game.html; docs/webgpu-port.md, "The entry page"): what window.__weGpu holds for
// main.js's two-line seam. renderer() builds the WebGPURenderer main.js draws with, with what main.js reads of a
// WebGLRenderer filled in; port(w, renderer) puts the world main.js has just built on node materials, by the same port
// functions the test page (gpu/main.js) calls on its own instances (shared through gpu/portWorld.js where a block moved).
// What the game makes later (the player's body, the souls, other players' wisps, the beacons, the silhouettes, a region
// of the dig, a ring on the start screen) is ported when it appears: at the next frame's sync, or when main.js's
// compileNew hands it to compileAsync. Nothing here sends anything anywhere or keeps a position.
import * as THREE from 'three';
import { WebGPURenderer, MaterialNode, NodeBuilder } from 'three/webgpu';
import { TitleScreen } from '../title.js';
import { groundUniforms } from '../terrain.js';
import { syncShared } from './shared.js';
import { portTerrain, portSkyDome, portSpiritControl, portSpiritWisp, portPrecip } from './portWorld.js';
import { groundMaterial } from './terrain.js';
import { portMicro, microTargets } from './micro.js';
import { portVegetation, shadowNodeMaterials, syncInstances, updateTreeLights, namedInst, forgetInstances } from './vegetation.js';
import { portLeaves } from './leaves.js';
import { portFar, farCasterMaterial } from './impostors.js';
import { portShrubs, shrubShadowMaterials } from './shrubfield.js';
import { portGrass } from './grass.js';
import { portCards } from './grassCards.js';
import { portBlades } from './grassBlades.js';
import { portSheets } from './grassSheets.js';
import { portRocks, rockShadowMaterials } from './rocks.js';
import { portWater } from './water.js';
import { portAnimals, animalShadowMaterials, syncBuffers } from './animals.js';
import { animalKind } from './animalSums.js';
import { silhouetteMaterial } from './animalSil.js';
import { shadowCoordinates } from './shadows.js';
import { portForbs } from './forbs.js';
import { portEmergents } from './emergents.js';
import { portLitter } from './litter.js';
import { portFruit } from './fruit.js';
import { portScent } from './scent.js';
import { portSniff } from './sniffWave.js';
import { portForage } from './forage.js';
import { portQuarry } from './quarry.js';
import { portSight, portHighlights } from './sight.js';
import { portCarrion } from './carrion.js';
import { portDig, plainLambert } from './dig.js';
import { portAcorns, basicNodeMaterial, spriteNodeMaterial } from './acorns.js';
import { portRoads } from './roads.js';
import { portCloseLife, portDens } from './treeLife.js';
import { portCut } from './squirrelCut.js';
import { beamMaterial } from './first.js';
import { portLambert, lambertNodeMaterial } from './lambert.js';
import { TrailWriter, paintTrails } from './trails.js';
import { releaseUploaded } from './release.js';
import { portTitle } from './title.js';
import { portMap } from './mapGlobe.js';
import { portRelief } from './relief.js';
import { portRing } from './bodyRing.js';
import { flipMainPass } from './flipy.js';

const P = new URLSearchParams(location.search);
const KINDS = ['skin', 'planar', 'rig', 'part', 'planarPart', 'hero', 'reptile', 'snake'];   // every path gpu/animals.js ports
const TRAIL_PAINT_S = 2;   // animals.js's own (TRAIL_PAINT_S there, not exported): s between paints of the changed cells
const NOOP_COMPILE = THREE.Material.prototype.onBeforeCompile;

// the state the entry keeps: the renderer, the world ported last (its scene, modules and ports), the open start screens
const G = {
  renderer: null, world: null, ports: null, titles: new Set(), dirty: true, inSpirit: false,
  unported: new Map(),   // material type + name -> what was left on a material WebGPURenderer cannot draw as the game does
  lost: null,
  keptAttrs: 0,   // attributes a disposed geometry's render objects drew but it no longer holds, kept on the GPU (renderer())
};
window.__weGpuState = G;   // debugging and the harness (scratch/webgpu-port/game.sh): no position or player state in it

// ---- the start screen (title.js TitleScreen): its globe, map and relief on node materials before its first frame, its
// rings (bodyRing.js) when a place is chosen; their syncs run at every render while the screen is open
const frame0 = TitleScreen.prototype.frame, choose0 = TitleScreen.prototype.choose;
TitleScreen.prototype.frame = function (now) {
  if (G.renderer && this.renderer === G.renderer && !this.gpuPort) {
    this.gpuPort = { syncs: [portTitle(this), portMap(this), portRelief(this)], ring: null, ringOf: null };
    G.titles.add(this);
  }
  return frame0.call(this, now);
};
TitleScreen.prototype.choose = function (id) {
  const r = choose0.call(this, id);
  const T = this.gpuPort;
  if (T && this.ring && T.ringOf !== this.ring) { T.ring = portRing(this.ring); T.ringOf = this.ring; }
  return r;
};
const titleSyncs = () => {
  for (const T of G.titles) {
    if (T.closed) { G.titles.delete(T); T.gpuPort = null; continue; }   // (its ring's ported materials hold the bodies' buffers)
    for (const f of T.gpuPort.syncs) f();
    T.gpuPort.ring?.sync();
  }
};

// three's material property nodes (MaterialNode getCache: one MaterialReferenceNode per property name for the page's
// life, in a module-level Map) each keep the last material they were read for as their reference; one a world drew last
// held that world (dropRenderObjects lets them go: each is read again from the material drawn before any use)
const matRefs = new Set();
{
  const gc0 = MaterialNode.prototype.getCache;
  MaterialNode.prototype.getCache = function (property, type) { const n = gc0.call(this, property, type); matRefs.add(n); return n; };
}

// three's shared bind groups (NodeBuilder._getBindGroup: a module-level WeakMap by render context, or by the renderer
// for a graph built outside a render, of a Map by the group's uniform node ids) are kept for the context's life, and the
// screen's context and the renderer live as long as the page: a world's light and camera uniforms stood in them after it
// went, the world with them. Each context's groups are kept under a stand-in key of the world's time instead, let go at
// the world's end (dropRenderObjects), so its Map goes with it; within a world they are shared as before
let bgKeys = new WeakMap();
{
  const gb0 = NodeBuilder.prototype._getBindGroup;
  NodeBuilder.prototype._getBindGroup = function (groupName, bindings) {
    const r = this.renderer, ctx0 = r._currentRenderContext, ctx = ctx0 || r;
    let k = bgKeys.get(ctx); if (!k) bgKeys.set(ctx, k = {});
    r._currentRenderContext = k;
    try { return gb0.call(this, groupName, bindings); } finally { r._currentRenderContext = ctx0; }
  };
}

// the geometry being disposed now (BufferGeometry.dispose), for the renderer's attribute disposal (renderer())
let disposing = null;
{
  const BG = THREE.BufferGeometry.prototype, dis0 = BG.dispose;
  BG.dispose = function () { const prev = disposing; disposing = this; try { return dis0.call(this); } finally { disposing = prev; } };
}

// a property the renderer must keep at one value whatever main.js sets (the page's output: the materials' own transform)
const pin = (o, k, v) => Object.defineProperty(o, k, { get: () => v, set: () => {}, configurable: true });

// ---- the renderer
export async function renderer() {
  const r = G.renderer = new WebGPURenderer({ antialias: true, stencil: true, alpha: false, powerPreference: 'high-performance', trackTimestamp: P.get('gpu') === '1' });
  await r.init();
  // ?flipy=1: the checking mode (gpu/flipy.js), before any material is built; for held frames against the game only
  if (P.get('flipy') === '1') flipMainPass(r);
  // the output: every node material ends in the game's own tone map and encode (gpu/output.js clientOutput), so the
  // renderer adds neither; main.js's ACES and sRGB assignments fall on the pins
  pin(r, 'toneMapping', THREE.NoToneMapping); pin(r, 'outputColorSpace', THREE.LinearSRGBColorSpace);
  // what main.js and the modules it builds read of a WebGLRenderer (docs/webgpu-port.md, "The entry page: the stock"):
  // the warm-up's program lists (none: WebGPU compiles pipelines, compileAsync awaited), the program of a material
  // (none), the render lists' disposal (three's own on WebGPU are freed with the scene), the anisotropy limit
  // (title.js, mapGlobe.js), and the one raw GL query weather.js's Precip makes at construction (the point size range:
  // gpu/weather.js draws its points as quads, so the game's own clamp of 511 px is what it should read)
  r.info.programs = [];
  r.properties = { get: () => ({}) };
  r.renderLists = { dispose() {} };
  r.capabilities = { getMaxAnisotropy: () => r.getMaxAnisotropy() };
  const ctx = r.getContext();
  ctx.ALIASED_POINT_SIZE_RANGE = 0x846D;
  ctx.getParameter = p => (p === 0x846D ? new Float32Array([1, 511]) : null);
  // every render: the shared uniforms (gpu/shared.js) and, once a frame and at each draw of the world to the screen,
  // every port's sync; the start screen's syncs while it is open
  const render0 = r.render.bind(r);
  const sc = new THREE.Vector4();
  r.render = (scene, camera) => {
    // main.js's upload step (each part of the scene rendered once into a 1 x 1 scissor with its counts 0 and every other
    // part hidden, the sun and sky lights among them, so WebGL uploads the part's buffers a task at a time): on WebGPU it
    // uploads nothing ahead (buffers go up at the first real draw either way) and the hidden lights change every render
    // object's cache key, so three built every material's graph again without lights and then a third time, with them,
    // in the first frame (docs/webgpu-port.md, "The entry page: the load and the black stretch"). Passed over
    if (G.ports && scene === G.world?.scene && r.getRenderTarget() === null && r.getScissorTest() && r.getScissor(sc).z <= 1 && sc.w <= 1) return;
    if (G.ports && !G.world.scene) forget();
    if (G.ports && G.world.ready && !G.world.gpuLater) { G.world.gpuLater = true; G.compileLater(G.world); }   // (main.js disposeWorld has emptied the world: back on the start screen)
    if (G.ports && (G.dirty || (scene === G.world.scene && !G.inSpirit && r.getRenderTarget() === null))) { G.dirty = false; frameSync(); }
    if (G.titles.size) titleSyncs();
    syncShared();
    return render0(scene, camera);
  };
  // a render object's bind groups are cloned from its node state's, whose texture bindings hold the texture each node
  // held when the state was built; three uploads that texture before the binding's own update moves it to the node's
  // current one. A shared texture replaced and disposed since (the twig shrubs' atlases at each re-bake, TwigShrubs.bake
  // on a twig species first seen) has lost its bytes to releaseTexture, so the upload of the old one throws in writeTexture
  // and the frame is lost (docs/webgpu-port.md, "The entry page: the texture asked for after its bytes were dropped").
  // Each texture binding is pointed at its node's texture before the groups are made
  // three keys an instanced mesh's node graph by the mesh's uuid (RenderObject.getMaterialCacheKey), so each chunk's
  // trunks, crowns and their casters built the same graph again: on a material whose instance columns come by name from
  // the geometry (userData.gpuNamedInst: gpu/vegetation.js namedInst), and a mesh whose geometry carries its own, the
  // uuid is left out and the meshes share one build (docs/webgpu-port.md, "The entry page: the load and the black stretch")
  const OB = r._objects, cro0 = OB.createRenderObject.bind(OB);
  OB.createRenderObject = (...a) => {
    const ro = cro0(...a), P = Object.getPrototypeOf(ro);
    if (!P.gpuShared) {
      P.gpuShared = true;
      const k0 = P.getMaterialCacheKey;
      P.getMaterialCacheKey = function () {
        const o = this.object;
        if (!o?.isInstancedMesh || !this.material?.userData?.gpuNamedInst || !namedInst(o, this.geometry)) return k0.call(this);
        const c = o.count;
        o.isInstancedMesh = false; o.count = 1;
        try { return k0.call(this); } finally { o.isInstancedMesh = true; o.count = c; }
      };
    }
    OB.createRenderObject = cro0;
    return ro;
  };
  const B = r._bindings, cb0 = B._createBindings.bind(B);
  B._createBindings = bindings => {
    for (const g of bindings) for (const b of g.bindings) {
      const v = b.isSampledTexture ? b.textureNode?.value : null;
      if (v && b.texture !== v) b.texture = v;
    }
    return cb0(bindings);
  };
  // A disposed geometry's GPU buffers, three destroys at once: every attribute the geometry holds, and every attribute
  // its render objects were last drawn with that it no longer holds (an InstancedMesh's instanceMatrix and instanceColor,
  // an attribute moved to another geometry). hero.js swap gives a herd's mesh the hero geometry, moving its instance
  // attributes (aAnim, ...) over, and disposes the old one: the mesh's own instanceMatrix and the moved attributes are
  // destroyed under the live mesh, which goes on drawing them. WebGL uploads such an attribute again; on WebGPU every later
  // submit that draws it is refused and the frame is black (docs/webgpu-port.md, "The entry page: Lamar's black frame").
  // So of a disposed geometry only what it holds itself is destroyed; the rest stays with the mesh, as on WebGL, where a geometry's dispose leaves them
  const At = r._attributes, del0 = At.delete.bind(At);
  At.delete = a => {
    const g = disposing;
    if (g && a !== g.index && !Object.values(g.attributes).includes(a)) { G.keptAttrs++; return null; }
    // An interleaved buffer: often shared by more than the geometry disposed (three's sprite quad, 80 bytes, is one
    // geometry module-wide; the trees' instance columns by name, vegetation.js namedInst, are views of one buffer; drawn with the transparents after Start at Lamar: "[Buffer] used in submit while destroyed", 26-454
    // device errors a step). WebGL makes a buffer again at its next draw; three's WebGPU path makes an interleaved
    // attribute's buffer once only (Geometries.updateAttribute) and looks at the geometry only on a full refresh, so the
    // destroyed one stays bound. Kept, as the node attributes above are (a buffer of a few bytes a geometry)
    if (g && a.isInterleavedBufferAttribute) { G.keptAttrs++; return null; }
    return del0(a);
  };
  // What the frames do with pipelines (docs/webgpu-port.md, "The entry page: the load and the black stretch"): three
  // builds a material's node state (its WGSL, in JS) and its pipeline on the first draw of a render object that
  // compileAsync did not reach, the pipeline then made synchronously; a pipeline compileAsync started but not finished
  // is not drawn (Pipelines.isReady false: the object is skipped, the frame drawn without it). Counted per frame drawn
  // to the screen (G.pipes: totals, and up to 600 frames with any of it as [t ms, states built, their ms, pipelines made
  // in the frame, their ms, draws skipped])
  const PL = r._pipelines, ND = r._nodes, pipes = G.pipes = { states: 0, statesMs: 0, made: 0, madeMs: 0, skipped: 0, frames: [], byName: {} };
  let fr = null;
  const frameOf = () => (fr ||= [Math.round(performance.now()), 0, 0, 0, 0, 0]);
  const ngr = ND.getForRender.bind(ND);
  // three's async build (compileAsync) puts a node state in its cache only when the build ends, so every render object
  // with the same key that compileAsync meets meanwhile builds it again (107 chunks' casters, each its own 18 ms): a
  // render object whose key is being built waits for that build and shares its state
  const building = new Map();
  ND.getForRender = (ro, useAsync) => {
    if (useAsync) {
      const d = ND.get(ro);
      if (d.nodeBuilderState === undefined) {
        const key = ND.getForRenderCacheKey(ro);
        if (ND.nodeBuilderCache.get(key) === undefined) {
          const p = building.get(key);
          if (p) return p.then(st => { if (d.nodeBuilderState === undefined) { st.usedTimes++; d.nodeBuilderState = st; } return d.nodeBuilderState; });
          const q = ngr(ro, true);
          if (q?.then) {
            building.set(key, q); q.then(() => building.delete(key), () => building.delete(key)); pipes.states++;
            const n = ro.material?.name || ro.material?.type; pipes.byName[n] = (pipes.byName[n] || 0) + 1;
          }
          return q;
        }
      }
    }
    const n0 = ND.nodeBuilderCache.size, t0 = performance.now(), out = ngr(ro, useAsync);
    if (ND.nodeBuilderCache.size !== n0) { const ms = performance.now() - t0; pipes.states++; pipes.statesMs += ms; if (r._compilationPromises === null) { const f = frameOf(); f[1]++; f[2] += ms; } }
    return out;
  };
  const pgr = PL.getForRender.bind(PL);
  PL.getForRender = (ro, promises = null) => {
    if (promises !== null || PL.get(ro).pipeline !== undefined) return pgr(ro, promises);
    const t0 = performance.now(), out = pgr(ro, promises), ms = performance.now() - t0, f = frameOf();
    pipes.made++; pipes.madeMs += ms; f[3]++; f[4] += ms;
    return out;
  };
  const prd = PL.isReady.bind(PL);
  PL.isReady = ro => { const ok = prd(ro); if (!ok && r._compilationPromises === null) { pipes.skipped++; frameOf()[5]++; } return ok; };
  let ticks = 0;
  const tick = () => {
    if (++ticks % 120 === 0) pruneNotes();
    if (fr) { if (pipes.frames.length < 600) pipes.frames.push(fr.map(v => Math.round(v * 10) / 10)); fr = null; }
    G.dirty = true; requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // the spirit's post pass reads the frame by viewportTexture inside its own render (gpu/spirit.js postMaterial): the
  // client's copy outside a render (r186.1's copyFramebufferToTexture fails there) is passed over
  const copy0 = r.copyFramebufferToTexture.bind(r);
  r.copyFramebufferToTexture = (t, rect) => (t === G.world?.m?.spirit?.view?.post.tex ? undefined : copy0(t, rect));
  // pipelines for what main.js compiles: the start screen's rings swapped first, and what is new to the world ported
  const compile0 = r.compileAsync.bind(r);
  r.compileAsync = (o, camera, scene) => {
    for (const T of G.titles) T.gpuPort.ring?.swapItems();
    G.ports?.shrubs?.sync();   // (a twig species' meshes made since the last frame: on the twig node material first)
    if (G.ports && o !== G.world.scene) { if (G.world.ready) lateNew(G.world, G.ports.animals); o.traverse?.(x => { leftover(x); if (x.material?.isShaderMaterial) note(x, x.material, 'compiled while still GLSL'); }); }
    // Three's compileAsync builds a material's graph (its WGSL, in JS: some 18 ms each) only for what is shown and in the
    // camera's frustum; the rest it skips, and their first draw builds them inside a frame. While a world loads (main.js's
    // compile step and the shadows' precompile, before w.ready), what is shown and in the frustum is compiled now, as
    // main.js asks; the rest waits (compiled with it, the hidden tiers in the frustum made the load 16 s longer), and once
    // the world is ready it is compiled whole (shown or not, wherever it stands) an object at a time in the background
    // (three's build yields between the stages of each) (docs/webgpu-port.md, "The entry page: the load and the black stretch")
    if (o?.isScene || !o?.traverse) return compile0(o, camera, scene);
    const W = G.world;
    if (W && !W.ready) {
      if (inView(o, camera)) return compile0(o, camera, scene);
      G.later.push([o, camera, scene, r.getRenderTarget()]); return Promise.resolve();
    }
    if (inView(o, camera)) {
      // (an object that draws nothing now: started after what draws, its promise not handed back, so main.js's arrival
      // gate does not wait on it; see drawsNothing)
      if (drawsNothing(o)) { queued(W, o, camera, scene, false).catch(() => {}); return Promise.resolve(); }
      return queued(W, o, camera, scene, true);
    }
    G.later.push([o, camera, scene, r.getRenderTarget()]); if (W.gpuLater) G.compileLater(W);
    return Promise.resolve();
  };
  // An object that draws nothing now: an instanced mesh with no instances, a geometry with no instance or no vertex
  // drawn (an animal's tiers and their caster proxies as they are made: the client's frames fill them later). main.js
  // waits on the promise of every compile it asks for while a frame is gated (behind the start screen, under an entry's
  // black), and in a later world it asks for hundreds of these, so the arrival after an Exit stayed black 3-4 s where the
  // game's is 0.3-0.5 s (docs/webgpu-port.md, "The arrival after an Exit"). Such a compile still starts one a task, as
  // before, but after the compiles of what draws, and main.js is handed a settled promise for it: a draw it is asked for
  // before its build ends is passed over in that frame as any draw new to the world is (_renderObjectDirect, below)
  const drawsNothing = o => {
    if (o.children?.length) return false;
    if (o.isInstancedMesh && o.count === 0) return true;
    const g = o.geometry;
    return !!g && ((g.isInstancedBufferGeometry && g.instanceCount === 0) || g.drawRange?.count === 0);
  };
  // After the world is ready the objects main.js compiles (animals, their casters, rock sets: compileNew, a frame at a
  // time) go as at the load: what is shown and in the frustum is started one a task, the rest joins the background
  // compile. Three's compileAsync builds the start of each new material's graph before its first await (17-240 ms each),
  // and a world whose animals all came after it was ready (every place after an Exit: 509-674 objects, their hidden
  // tiers with them, in its first frame) held that frame 7-11 s; compiled one a task but whole, the arrival stayed
  // black 4 s (docs/webgpu-port.md, "The entry page: the play not yet run"). Each call gets the promise of its own
  // compile. Two lines, one a task between them: what draws (front) before what draws nothing yet (back)
  const qFront = [], qBack = [];
  let qRun = false;
  const queued = (W, o, camera, scene, front) => new Promise(res => {
    (front ? qFront : qBack).push([W, o, camera, scene, r.getRenderTarget(), res]);
    qPump();
  });
  const qPump = async () => {
    if (qRun) return;
    qRun = true;
    try {
      while (qFront.length || qBack.length) {
        await new Promise(res => setTimeout(res, 0));
        const [W, o, camera, scene, rt, res] = (qFront.length ? qFront : qBack).shift();
        if (G.world !== W) { res(null); continue; }
        let top = o; while (top.parent) top = top.parent;
        if (top !== scene) { res(null); continue; }   // (taken out of the world while it waited)
        const prev = r.getRenderTarget();
        try { r.setRenderTarget(rt); res(compileWhole(o, camera, scene)); } catch (e) { res(null); } finally { r.setRenderTarget(prev); }
      }
    } finally { qRun = false; }
  };
  const inView = (o, camera) => {
    for (let x = o; x; x = x.parent) if (!x.visible) return false;
    if (!o.frustumCulled || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return true;
    camera.updateMatrixWorld(); PS.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    FR.setFromProjectionMatrix(PS, camera.coordinateSystem, camera.reversedDepth);
    return FR.intersectsObject(o);
  };
  // o and everything under it built: the frustum and the visibility flags set aside while three projects it (synchronously,
  // before its first await) and put back at once
  const compileWhole = (o, camera, scene) => {
    const flags = [];
    o.traverse(x => { if (x.frustumCulled || !x.visible) { flags.push([x, x.frustumCulled, x.visible]); x.frustumCulled = false; x.visible = true; } });
    try { return compile0(o, camera, scene); } finally { for (const [x, f, v] of flags) { x.frustumCulled = f; x.visible = v; } }
  };
  const PS = new THREE.Matrix4(), FR = new THREE.Frustum();
  G.later = [];
  // the world's waiting compiles, after it is ready: one object at a time, each into the render target it was asked for
  // (one run at a time: what is pushed while it runs is taken in by the same run)
  G.compileLater = async w => {
    if (G.laterRun) return;
    G.laterRun = w;
    try { while (G.later.length && G.world === w) await laterList(w); } finally { if (G.laterRun === w) G.laterRun = null; }
  };
  const laterList = async w => {
    const list = G.later; G.later = [];
    G.laterLeft = list.length;
    for (const [o, camera, scene, rt] of list) {
      if (G.world !== w) return;
      G.laterLeft--;
      let top = o; while (top.parent) top = top.parent;
      if (top !== scene) continue;   // (taken out of the world while it waited)
      let p;
      const prev = r.getRenderTarget();
      try { r.setRenderTarget(rt); p = compileWhole(o, camera, scene); } catch (e) { p = null; } finally { r.setRenderTarget(prev); }
      try { await p; } catch (e) { /* (an object since disposed: its build is three's to drop) */ }
      await new Promise(res => setTimeout(res, 0));
    }
  };
  // A draw in a frame whose graph is not built (a level of detail first shown, a body or a caster new to the world) is
  // passed over in that frame and its graph built in the background, as three's own getForRenderDeferred does: drawn a
  // few frames late instead of a frame of a second or more (docs/webgpu-port.md, "The entry page: the load and the black
  // stretch"). Only once the world is ready, only the world's scene and its shadow passes, and never the ground, the
  // sky or the water (a post pass is in a scene of its own): their absence would be a hole in the frame
  // (one build at a time: each build's first stage runs before it yields, and a frame's hundred started at once were a
  // task of 1.3 s)
  const buildQ = [];
  let pumping = false;
  const pump = async () => {
    if (pumping) return;
    pumping = true;
    try {
      while (buildQ.length) {
        const [ro, d] = buildQ.shift();
        if (d.nodeBuilderState === undefined) try { await ND.getForRender(ro, true); } catch (e) { /* (a render object since disposed) */ }
        d.gpuQueued = false;
      }
    } finally { pumping = false; }
  };
  const rod0 = r._renderObjectDirect, KEEP = /^(ground|sky|gpu water)/;
  G.deferred = 0;
  const NODEFER = P.get('nodefer') === '1';   // (?nodefer=1: built in the frame, as three does, for the measure)
  const deferOK = (material, scene) => {
    const W = G.world, S = W?.m?.shadows;
    return !NODEFER && !!W?.ready && r._compilationPromises === null && !KEEP.test(material.name) && (scene === W.scene || scene === S?.scene || scene === S?.ao?.scene);
  };
  r._renderObjectDirect = function (object, material, scene, camera, lightsNode, group, clippingContext, passId) {
    if (deferOK(material, scene)) {
      const ro = this._objects.get(object, material, scene, camera, lightsNode, this._currentRenderContext, clippingContext, passId);
      const d = ND.get(ro);
      if (d.nodeBuilderState === undefined && ND.nodeBuilderCache.get(ND.getForRenderCacheKey(ro)) === undefined) {
        if (!d.gpuQueued) { d.gpuQueued = true; buildQ.push([ro, d]); pump(); }
        G.deferred++;
        return;
      }
    }
    return rod0.call(this, object, material, scene, camera, lightsNode, group, clippingContext, passId);
  };
  // and its pipeline made as compileAsync makes one (createRenderPipelineAsync), the draw passed over until it is ready
  // (made in the frame, the GPU's compile of a hundred new pipelines held the frames for seconds)
  const pur0 = PL.updateForRender.bind(PL);
  G.asyncPipes = 0;
  PL.updateForRender = ro => {
    if (PL.get(ro).pipeline === undefined && deferOK(ro.material, ro.scene)) { PL.getForRender(ro, []); G.asyncPipes++; return; }
    return pur0(ro);
  };
  // the device lost (three does not report a destroyed one: docs/webgpu-port.md, part c): main.js's own listener holds
  // the frames and says so, then the page reloads on the same tile and day (the place within it is not carried)
  r.backend.device.lost.then(info => {
    G.lost = { reason: info?.reason ?? null, at: Math.round(performance.now()) };
    r.domElement.dispatchEvent(new Event('webglcontextlost'));
    if (info?.reason === 'destroyed' && G.leaving) return;
    const q = new URLSearchParams(location.search), id = G.world?.tileId;
    if (id) q.set('tile', id);
    q.set('skip', '1');
    setTimeout(() => location.replace(`${location.pathname}?${q}`), 1500);
  });
  addEventListener('pagehide', () => { G.leaving = true; });
  // the device's own errors (a validation error drops that submit's frame: three reports none of them), counted, the
  // first few kept by their message (WebGPU's, naming the buffer or pipeline; no position, nothing sent)
  G.gpuErrors = { n: 0, first: [] };
  r.backend.device.addEventListener('uncapturederror', e => {
    G.gpuErrors.n++;
    if (G.gpuErrors.first.length < 8) G.gpuErrors.first.push({ at: Math.round(performance.now()), msg: String(e.error?.message).slice(0, 400) });
  });
  return r;
}

// the world let go of (disposed by main.js, or replaced by the next port): no sync or sweep holds it, nor three's renderer
function forget(next = null) {
  const had = G.world;
  clearInterval(G.sweep); G.later = []; G.laterRun = null; G.world = null; G.ports = null; G.syncs = null; G.seams.rock = G.seams.animal = null;
  if (had) G.dropped = dropRenderObjects(next);
}
// Three's WebGPU renderer keeps every render object it made (RenderObjects._renderObjects, with its object, material,
// geometry and scene) until that material or object is disposed, and each geometry's dispose listener
// (Geometries._geometryDisposeListeners, a closure holding the render object that first drew it) until the geometry is;
// WebGLRenderer keeps the same state in WeakMaps. main.js's teardown disposes what is in the world's scenes when it goes,
// so whatever the world took out of them while played and did not dispose (casters of rock sets and animals put away,
// a body's parts, the wisp, the title's own stars on their node forms) kept a render object, and each held its scene,
// the whole world with it, for the page's life (docs/webgpu-port.md, "The exited world: what kept it"). At the world's
// end every render object whose scene is not live (an open start screen's earth and ring, the world main.js holds now
// or the one being ported, if not this one) and whose object is not in a live scene either is disposed. A geometry no
// remaining render object draws is not disposed but let go of by three's geometries (its dispose listener taken off,
// its record forgotten; its attributes' GPU buffers stay with the attributes, freed with them): a first form disposed
// it, and a geometry the page keeps across worlds (its CPU arrays dropped after their upload, gpu/release.js; or one
// whose first render object brought node attributes another world binds) was then drawn from buffers destroyed or
// uploaded again empty: the place entered after an Exit drew its far sage wrong (docs/webgpu-port.md, "The exited
// world: what kept it"). Drawn again, three takes it up afresh. An object drawn or compiled by itself has three's one
// placeholder scene for the page as its render object's scene: its own place decides
function dropRenderObjects(next) {
  const r = G.renderer; if (!r?._objects?._renderObjects) return null;
  const live = new Set();
  for (const T of G.titles) if (!T.closed) for (const s of [T.scene, T.ring?.scene]) if (s) live.add(s);
  const cur = typeof window.__weWorld === 'function' ? window.__weWorld() : null;
  for (const w of [cur, next]) {
    if (!w?.scene) continue;
    const m = w.m || {};
    for (const s of [w.scene, m.shadows?.scene, m.shadows?.ao?.scene, m.grass?.bakeScene, m.grass?.copyScene, m.spirit?.view?.post?.scene, m.atmosphere?.cloudBake?.scene]) if (s) live.add(s);
  }
  const top = o => { while (o.parent) o = o.parent; return o; };
  const kept = new Set(), gone = [];
  for (const ro of r._objects._renderObjects) { if (live.has(ro.scene) || live.has(top(ro.object))) kept.add(ro.geometry); else gone.push(ro); }
  for (const ro of gone) ro.dispose();
  let geos = 0;
  const GS = r._geometries;
  for (const [g, f] of [...GS._geometryDisposeListeners]) if (!kept.has(g)) { g.removeEventListener('dispose', f); GS._geometryDisposeListeners.delete(g); GS.delete(g); GS.info.memory.geometries--; geos++; }
  for (const n of matRefs) n.reference = null;
  bgKeys = new WeakMap();
  forgetInstances();
  return { renderObjects: gone.length, geometries: geos, at: Math.round(performance.now()) };
}

// ---- what is left on a material WebGPURenderer cannot draw as the game does: the plain ones by their node forms (the
// same the ported modules use; a material the client puts on again later is ported again), an animal body outside the
// animals' group (a player's: the woodpecker's procedural one, say) through the animals' port; the rest is what
// G.report() lists, never guessed at
const generic = new WeakMap();
G.sweepNow = () => G.world?.scene.traverse(leftover);   // (the harness: the sweep at once)
// The game writes the uniforms of some ported objects' materials every frame (sight.js: marks.points.material.uniforms):
// a node material that stands in for a GLSL one keeps the GLSL one's uniforms object (the shared quads-in-place stand-in,
// gpu/scent.js NOTHING and its like, never drawn, cloned per object first, so no two objects' uniforms meet)
function keepUniforms(o) {
  const mt = o.material, src = o.userData.gpuSrcMaterial;
  if (!mt?.isNodeMaterial || !src?.uniforms || mt.uniforms === src.uniforms) return;
  if (mt.uniforms) return;   // (a port that kept its own)
  if (mt.visible === false) { const c = mt.clone(); c.name = mt.name; o.material = c; }
  o.material.uniforms = src.uniforms;
}
function leftover(o) {
  if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
  const mt = o.material;
  if (mt?.isNodeMaterial) { keepUniforms(o); return; }
  if (!mt || Array.isArray(mt)) return;
  const A = G.ports?.animals;
  if (A && o.isMesh && mt.type !== 'ShaderMaterial' && animalKind(o) !== 'other') { looseAnimal(o, A); return; }
  const nm = nodeFor(mt);
  if (nm) { o.userData.gpuSrcMaterial = mt; o.material = nm; }
}
// a plain material's node form, made once per material (its userData kept: a tag's aspect, say); null for none
function nodeFor(mt) {
  let nm = generic.get(mt);
  if (nm === undefined) {
    const patched = mt.onBeforeCompile !== NOOP_COMPILE;
    nm = null;
    if (mt.isMeshLambertMaterial) nm = patched ? lambertNodeMaterial(mt) : plainLambert(mt);
    else if (mt.isMeshBasicMaterial && !patched && !mt.map && mt.colorWrite !== false) nm = basicNodeMaterial(mt);
    else if (mt.isSpriteMaterial && mt.map && !patched) nm = spriteNodeMaterial(mt);
    if (nm) for (const [k, v] of Object.entries(mt.userData)) if (!(k in nm.userData)) nm.userData[k] = v;
    generic.set(mt, nm);
  }
  return nm;
}
// the name tags (animals.js and identify.js tagMaterial): the material handed out is the node form, so the client's own
// `if (sp.material !== m) sp.material = m` each frame keeps the node one
function portTags(mod) {
  if (!mod || typeof mod.tagMaterial !== 'function' || mod.tagMaterial.gpu) return;
  const t0 = mod.tagMaterial.bind(mod);
  mod.tagMaterial = (...a) => { const mt = t0(...a); return (mt && !mt.isNodeMaterial && nodeFor(mt)) || mt; };
  mod.tagMaterial.gpu = true;
}
// an animal path's mesh: under the animals' group the port's swap() takes it; outside (a player's body) it is made a root
// of the caster seam and its caster made again
function looseAnimal(o, A) {
  for (let p = o; p; p = p.parent) if (p === A.A.group) return;
  A.roots.add(o);
  if (!A.material(o)) { if (!o.userData.gpuWaiting) o.userData.gpuWaiting = note(o, o.material, 'animal path without a node form here'); return; }
  // (a mesh met before its model was known, ported since: its note goes, by the key it was made under; the material's
  // type and name now are the node form's)
  if (typeof o.userData.gpuWaiting === 'string') { G.unported.delete(o.userData.gpuWaiting); delete o.userData.gpuWaiting; }
  A.casters.delete(o);
  for (const p of G.world.m.shadows?.casters.get(o) || []) { const mat = A.caster(o, p); if (mat) p.material = mat; }
}
// what is drawn now on a material WebGPURenderer cannot draw as the game does (a GLSL or patched one, or a built-in one
// without the game's output transform): by material type and name, with a count and whether any is shown
G.report = () => {
  const out = {}, W = G.world; if (!W) return out;
  const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const roots = [W.scene, W.m.shadows?.scene, W.m.shadows?.ao?.scene].filter(Boolean);
  for (const R of roots) R.traverse(o => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    for (const mt of [o.material].flat()) {
      if (!mt || mt.isNodeMaterial) continue;
      const builtinOk = (mt.isMeshBasicMaterial || mt.isMeshDepthMaterial) && mt.colorWrite === false && mt.onBeforeCompile === NOOP_COMPILE;   // (depth only: three's own form draws the same)
      if (builtinOk) continue;
      const k = `${R === W.scene ? '' : 'shadow: '}${mt.type} ${mt.name || o.name || ''}`.trim(), e = out[k] ||= { n: 0, shown: 0 };
      e.n++; if (shown(o)) e.shown++;
    }
  });
  return out;
};
function note(o, mt, why) {
  const k = `${mt.type} ${mt.name || o.name || ''}`.trim();
  if (!G.unported.has(k)) G.unported.set(k, { why, object: o.name || o.type, parent: o.parent ? o.parent.name || o.parent.type : null, at: Math.round(performance.now()), ref: new WeakRef(o), node: !!mt.isNodeMaterial });
  return k;
}
// a note whose object has left every scene since (a body put down, a model swapped), or has been put on its node form
// since, is dropped: it no longer stands in play (docs/webgpu-port.md, "The entry page: the note that stood through play")
G.prunedNotes = [];
function pruneNotes() {
  for (const [k, v] of G.unported) {
    const o = v.ref?.deref(); if (!v.ref) continue;
    let r = o; while (r?.parent) r = r.parent;
    if (!o || !r?.isScene || (!v.node && o.material?.isNodeMaterial)) { G.unported.delete(k); if (G.prunedNotes.length < 20) G.prunedNotes.push([k, v.why, v.object, v.parent, v.at, Math.round(performance.now())]); }
  }
}

// ---- the port of a built world (main.js, before its compile step)
export async function port(w, renderer) {
  const m = w.m, H = w.handle, scene = w.scene, camera = H.camera, tile = w.tile, shadows = m.shadows;
  performance.mark('we:gpu.port');   // (main.js marks its phases 'we:<phase>': the port runs from here to its 'we:compile')
  const syncs = [], ports = {};
  forget(w); G.world = w;
  // the ground: its chunks, the fine mesh's attributes, the micro patch (its bakes and its mesh; gpu/micro.js)
  portTerrain(m.terrain);
  if (m.terrain.micro) await portMicro(m.terrain.micro, renderer, camera, groundMaterial(m.terrain.uniforms, { micro: microTargets(m.terrain.micro) }));
  // the sky and the cloud shadows' bake
  portSkyDome(H.sky, m.atmosphere);
  // the trees, every species planted, every tier, the leaf level; the far tier; the squirrel's cut
  const veg = m.veg, ids = Object.keys(veg.meshes);
  ports.veg = portVegetation(veg, ids, { mid: 'draw', close: true });
  ports.leaves = portLeaves(veg, ids);
  ports.cut = portCut(veg, ports.veg); syncs.push(ports.cut.sync);
  ports.far = portFar(H.far); syncs.push(ports.far.sync);
  // the shrub field (its twig pictures baked in a WebGL context of its own, as the test page bakes them) and grass
  const grass = m.grass;
  const twigGL = grass.shrubs?.twigs ? new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false, alpha: true, powerPreference: 'high-performance' }) : null;
  ports.shrubs = portShrubs(grass.shrubs, { bakeRenderer: twigGL }); syncs.push(ports.shrubs.sync);
  ports.grass = portGrass(grass, { renderer, shells: true }); syncs.push(ports.grass.sync);
  ports.cards = portCards(grass); syncs.push(ports.cards.sync);
  ports.blades = portBlades(grass); syncs.push(ports.blades.sync);
  ports.sheets = portSheets(grass); syncs.push(ports.sheets.sync);
  // the rocks, the water, the animals (every path), and the casters' seam both answer through
  ports.rocks = portRocks(H.rocks); ports.rocks.shadows = shadows; syncs.push(ports.rocks.sync);
  ports.water = portWater(H.water);
  ports.animals = portAnimals(H.animals, { kinds: KINDS }); ports.animals.shadows = shadows;
  G.seams.rock = rockShadowMaterials(ports.rocks); G.seams.animal = animalShadowMaterials(ports.animals);
  ports.animals.swap();
  // the casters added before the seam could answer, made again through it (the options each was added with)
  for (const o of [...shadows.casters.keys()]) { const opts = shadows.gpuOpts?.get(o); if (opts && !opts.simple) shadows.addCaster(o, opts); }
  // the ground cover
  syncs.push(portForbs(m.forbs).sync, portEmergents(m.emergents).sync);
  ports.litter = portLitter(m.litter); syncs.push(ports.litter.sync);
  ports.fruit = portFruit(m.fruit); syncs.push(ports.fruit.sync);
  // the spirit's view (its look, glows, columns, the player's wisp and the souls'), the day's rain or snow
  ports.spirit = portSpiritControl(m.spirit); syncs.push(ports.spirit.sync);
  const sr0 = m.spirit.render.bind(m.spirit);
  m.spirit.render = (r, s, c) => { G.inSpirit = false; frameSync(); G.dirty = false; G.inSpirit = true; try { return sr0(r, s, c); } finally { G.inSpirit = false; } };
  if (m.weather?.precip) syncs.push(portPrecip(m.weather.precip));
  // the senses' overlays and the highlighted bodies
  syncs.push(portScent(m.scent), portSniff(m.sniffWave), portForage(m.forage), portQuarry(m.quarry), portSight(m.sight), portCarrion(m.carrion), portHighlights(m.sight));
  // the games: the dig (its regions, trail, glows, fade, specks, roots), the acorns, the roads, the close life, the dens
  ports.dig = portDig(m.dig, renderer, camera);
  ports.acorns = portAcorns(m.acorns, camera); syncs.push(ports.acorns.sync);
  if (H.roads) portRoads(H.roads);
  portCloseLife(m.life); syncs.push(lifeArrays(m.life));
  if (m.dig.dens) portDens(m.dig.dens);
  // the name tags (the animals' and the field guide's identify)
  for (const mod of new Set([...Object.values(m), ...Object.values(H)])) if (mod && typeof mod === 'object') portTags(mod);
  // the player's raven (its flying model on the patched Lambert's node form)
  if (H.raven?.group) portLambert(H.raven.group);
  // the herds' trails into the ground data texture, by the writer (gpu/trails.js) in place of paintTrails' GL program
  const writer = new TrailWriter(renderer), A = H.animals;
  A.paintTrails = function (dt) {
    const F = this.fields, tex = groundUniforms.roads.value;
    if (!F || !F.trailDirty.size || !tex) return;
    if ((this._ptT = (this._ptT || 0) - dt) > 0) return;
    this._ptT = TRAIL_PAINT_S;
    paintTrails(F, writer, tex, tile.size);
  };
  // gpuRelease.js's job (three's WebGPU path never calls onUploadCallback): a sweep a second, the CPU copies of what is
  // on the GPU dropped (gpu/release.js: an empty array in place of gpuRelease's null), and the leftovers looked for
  clearInterval(G.sweep);
  const seen = new WeakSet();
  G.sweep = setInterval(() => {
    const W = G.world; if (!W || W !== w || !W.scene) return;
    releaseUploaded(renderer, [W.scene, shadows.scene, shadows.ao?.scene].filter(Boolean), { drop: true, seen });
    W.scene.traverse(leftover);
  }, 1000);
  G.syncs = syncs; G.ports = ports;
  scene.traverse(leftover);
  frameSync();
}

// the close life's meshes (closeLife.js ensure) get new instance arrays as they outgrow theirs: a node material binds the
// arrays it was first drawn with (the GPU buffer kept its first size: "Instance range ... requires a larger buffer"), so
// a mesh whose arrays were replaced gets its node material made again, as gpu/litter.js and gpu/fruit.js do for theirs
function lifeArrays(L) {
  const meshes = [L.holes, L.butts, L.galls].filter(Boolean), seen = new Map(meshes.map(x => [x, [x.instanceMatrix, x.instanceColor]]));
  return () => {
    for (const x of meshes) {
      const [M, C] = seen.get(x); if (x.instanceMatrix === M && x.instanceColor === C) continue;
      const src = x.userData.gpuSrcMaterial, old = x.material, nm = lambertNodeMaterial(src);
      for (const k of ['polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits']) nm[k] = src[k];
      nm.name = old.name; x.material = nm; old.dispose(); seen.set(x, [x.instanceMatrix, x.instanceColor]);
    }
  };
}

// ---- before a frame's renders: what the game made since (the bodies, silhouettes, beacons, other players' wisps),
// then every port's sync, the instance buffers and the trees' lights, as the test page's sync() does
function frameSync() {
  const w = G.world, H = w.handle, ports = G.ports, camera = H.camera;
  const A = ports.animals;
  A.swap();
  lateNew(w, A);
  A.sync();
  syncInstances(); camera.updateMatrixWorld(); updateTreeLights(camera);
  for (const f of G.syncs) f();
}
// what the game made since, on its node forms; also run when main.js's compileNew hands a new drawable to compileAsync,
// which comes before the frame's first render: without it a silhouette or beacon made in the frame's update was compiled
// on its GLSL material first (docs/webgpu-port.md, "The entry page: the play not yet run")
function lateNew(w, A) {
  latePlayers(w, A);
  lateSilhouettes(w, A);
  lateBeacons(w.m.first);
  lateWisps(w.m.players);
}
// the player's body: any controller holding one (a body { mesh, model }, or a mesh with its model) is ported through the
// animals' port, its mesh a root of the caster seam, its caster made again
const playerPorted = new WeakSet();
function latePlayers(w, A) {
  for (const c of Object.values(w.m).concat(Object.values(w.handle))) {
    if (!c || typeof c !== 'object') continue;
    const b = c.body?.mesh?.isMesh && c.body.model ? c.body : c.mesh?.isMesh && c.model && c.mesh.customDepthMaterial ? c : null;
    for (const [mesh, model] of [b ? [b.mesh, b.model] : null, b?.hero?.shell ? [b.hero.shell, b.model] : null, c.ground?.isMesh && c.groundModel ? [c.ground, c.groundModel] : null].filter(Boolean)) {
      if (!mesh || playerPorted.has(mesh)) continue;
      A.models.set(mesh, model); A.roots.add(mesh);
      if (A.made.has(mesh) && !A.made.get(mesh)) { A.made.delete(mesh); G.unported.delete(typeof mesh.userData.gpuWaiting === 'string' ? mesh.userData.gpuWaiting : `${mesh.material.type} ${mesh.material.name || mesh.name || ''}`.trim()); delete mesh.userData.gpuWaiting; }   // (the sweep met it before its model was known)
      if (!A.material(mesh)) note(mesh, mesh.material, 'player body path not ported');
      A.casters.delete(mesh);
      const S = w.m.shadows;
      for (const p of S?.casters.get(mesh) || []) { const mat = A.caster(mesh, p); if (mat) p.material = mat; }
      playerPorted.add(mesh);
    }
  }
}
// the herd's silhouettes (herdSilhouette.js, on a walker's controller): each species' mesh on gpu/animalSil.js's form.
// The walker's controller (GroundControl, which holds them) is in the world's handle, not its modules: looked for in
// both, as latePlayers does (looked for in the modules alone, a herd's silhouettes stayed on their GLSL material, for
// which three's library has no node form: never drawn as the game draws them; "The entry page: the play not yet run")
function lateSilhouettes(w, A) {
  for (const c of Object.values(w.m).concat(Object.values(w.handle))) {
    const sil = c?.sil; if (!sil?.meshes || !(sil.meshes instanceof Map)) continue;
    for (const [k, mesh] of sil.meshes) {
      if (!mesh.userData.gpuSrcMaterial && !mesh.userData.gpuNoPort) {
        const S = sil.animals, st = S.drawn?.[k], model = S.meshOn(k) && st?.tiers?.[0] ? st.model : S.speciesList()[k].model;
        const nm = silhouetteMaterial(mesh, model, mesh.material);
        if (nm) { mesh.userData.gpuSrcMaterial = mesh.material; mesh.material = nm; } else { mesh.userData.gpuNoPort = true; note(mesh, mesh.material, 'silhouette path not ported'); }
      }
      if (mesh.visible && mesh.material.isNodeMaterial) syncBuffers(mesh);
    }
  }
}
// the first session's beacons (firstSession.js Beam): its own shader, by gpu/first.js's node form, as each is made
function lateBeacons(F) {
  if (!F) return;
  for (const b of [...(F.beams || []), F.treeBeam]) if (b?.mesh && !b.mesh.material.isNodeMaterial) { b.mesh.userData.gpuSrcMaterial = b.mesh.material; b.mesh.material = beamMaterial(b.mat || b.mesh.material); }
}
// the other players' wisps (players.js): each wisp by the spirit's own port, its mist's sync kept
const wispSyncs = new WeakMap();
function lateWisps(players) {
  for (const s of players?.slots || []) {
    const W = s?.wisp; if (!W) continue;
    let f = wispSyncs.get(W); if (!f) { f = portSpiritWisp(W); wispSyncs.set(W, f); }
    f();
  }
}

// ---- the Shadows' node materials (gpu/gameShadows.js asks for them as main.js builds the Shadows): the trees' and the
// shrubs' as the test page gives them, and the casters' seam, which answers once port() has made the rocks' and the
// animals' ports (until then a caster keeps its own depth material, and port() adds it again)
G.seams = { rock: null, animal: null };
export function shadowMaterials() {
  shadowCoordinates(G.renderer);
  return { ...shadowNodeMaterials(), ...shrubShadowMaterials(),
    caster: (material, src) => G.seams.rock?.caster(material, src) || G.seams.animal?.caster(material, src) || null };
}
// the cascade cameras in the renderer's coordinates from the start (three sets a camera's system on its first render,
// after Shadows.update has made the matrix), as the test page does
export function madeShadows(S) {
  for (const c of [...S.cascades.map(c => c.cam), S.ao.cam]) { c.coordinateSystem = G.renderer.coordinateSystem; c.updateProjectionMatrix(); }
}
export { farCasterMaterial };
// Shadows.sync has just pointed each instanced caster proxy at its source's instance array (gameShadows.js): a proxy
// whose array was replaced since its node material was built (the rocks' fill grows its sets) has it made again, by the
// rocks' port (its check reads the source's array, which the proxy did not yet hold when it last ran); any other is
// reported
const proxyArrays = new WeakMap();
export function shadowSynced(S) {
  if (!G.ports) return;
  let rocks = false;
  for (const proxies of S.casters.values()) for (const p of proxies) {
    if (!p.isInstancedMesh || !p.material?.isNodeMaterial) continue;
    const e = proxyArrays.get(p);
    if (!e || e.mat !== p.material) { proxyArrays.set(p, { mat: p.material, im: p.instanceMatrix }); continue; }
    if (e.im === p.instanceMatrix) continue;
    if (p.material.userData.rockRole) { p.material.userData.attr = null; rocks = true; }
    else note(p, p.material, 'a caster whose instance array was replaced, its material kept');
    e.im = p.instanceMatrix;
  }
  if (rocks) {
    G.ports.rocks?.sync();
    for (const proxies of S.casters.values()) for (const p of proxies) if (p.material?.userData.rockRole) proxyArrays.set(p, { mat: p.material, im: p.instanceMatrix });
  }
}

// ---- for the harness (scratch/webgpu-port/game.sh): the world's frame drawn now and the canvas read in the same task
export function capture() {
  const w = G.world, H = w.handle, r = G.renderer;
  G.dirty = true;
  H.spirit.render(r, w.scene, H.camera); H.dig.xray(r);
  return r.domElement.toDataURL('image/png');
}
