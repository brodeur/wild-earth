import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import {
  Fn, If, Return, select, vec2, vec4, float, int, uint, ivec2, uvec2, abs, max, min, clamp, floor, length, atan, dot,
  texture, textureLoad, positionGeometry, screenCoordinate,
} from 'three/tsl';
import { microUniforms, MICRO_M, MICRO_FRAMES, MICRO_NODES, MICRO_CELLS, MICRO_NRM } from '../terrain.js';
import { su, Table } from './shared.js';

// terrain.js MicroPatch on the WebGPU page: MICRO_GLSL (the relief under the body) in TSL, its two bakes as node
// materials into the patch's own render targets, and the patch's mesh drawn with the chunks' material in its micro form
// (gpu/terrain.js groundMaterial's `micro` option). The CPU side (the patch's build, its uniforms, its scheduling) is
// the client's own MicroPatch, unchanged: only its materials are swapped and its renderer and camera handed in.
//
// The bakes differ from the GLSL's in one way. The GLSL draws every vertex as a 1-pixel point onto its own texel of
// mcDisp, its position read from the patch's position attribute. Here the bake is a quad over the 97 x 97 target and
// texel (i, j) works out its vertex's position from the patch's span: x0 + side * i / 96 (less the origin), which is the
// CPU's lx[i] = cx - Ox + side * (i / 96 - 0.5) to float32 rounding. Points are 1 pixel only on WebGPU anyway, and the
// quad needs no vertex-to-texel mapping that would differ between the backends.
//
// Coordinates: both bakes are written in screen coordinates (screenCoordinate, rows from the top on WebGPU) and read
// in the same terms (textureLoad at the vertex's (column, row); texture() at uv), so the rows meet on WebGPU; on the
// WebGL2 fallback three flips screenCoordinate, textureLoad and texture() for a render target alike.

const NN = MICRO_NODES;

// the lattice frames' matrices (MC_M) and the patch's split offsets (mcAi, mcAf) as one table of vec4: the offsets'
// object is read at every sync, so the table follows what MicroPatch.commit writes
const tab = new Table();
const MM = tab.add({ value: Array.from({ length: MICRO_FRAMES }, (_, k) => new THREE.Vector4(MICRO_M[k * 4], MICRO_M[k * 4 + 1], MICRO_M[k * 4 + 2], MICRO_M[k * 4 + 3])) }, 'vec4');
const AV = Array.from({ length: MICRO_FRAMES }, () => new THREE.Vector4());
const AA = tab.add({ get value() {
  const Ai = microUniforms.mcAi.value, Af = microUniforms.mcAf.value;
  for (let k = 0; k < MICRO_FRAMES; k++) AV[k].set(Ai[k * 2], Ai[k * 2 + 1], Af[k * 2], Af[k * 2 + 1]);
  return AV;
} }, 'vec4');
// the table's buffer node made now, outside any shader build: made lazily inside the first bake's build, r186.1 left it
// undeclared in that first WGSL ('unresolved value NodeBuffer_...'; a rebuild compiled)
MM.element(0);

const mcHash = Fn(([i]) => {
  const q = uvec2(i.add(65536)).toVar();
  const h = q.x.mul(uint(1597334677)).bitXor(q.y.mul(uint(3812015801))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(2246822519)));
  h.assign(h.bitXor(h.shiftRight(uint(13))));
  return float(h).mul(1.0 / 4294967296.0);
}, { i: 'ivec2', return: 'float' });

// value noise of frame k at pl (metres from the origin), the lattice point split as the GLSL's
// (inline, not a Fn with a layout: r186.1 leaves a uniform array read only inside such a function undeclared in the
// WGSL, 'unresolved value NodeBuffer_...')
const mcNoise = (k, pl) => {
  const M = MM.element(k).toVar(), A = AA.element(k).toVar();   // k: a JS number or an int node
  const u = vec2(dot(M.xy, pl), dot(M.zw, pl)).add(A.zw).toVar();   // dot, as the GLSL's (its own rounding)
  const fl = floor(u).toVar(), f = u.sub(fl).toVar();
  const i = ivec2(fl).add(ivec2(A.xy)).toVar();
  f.assign(f.mul(f).mul(f.mul(-2.0).add(3.0)));
  const a = mcHash(i), b = mcHash(i.add(ivec2(1, 0))), c = mcHash(i.add(ivec2(0, 1))), d = mcHash(i.add(ivec2(1, 1)));
  return a.add(b.sub(a).mul(f.x)).mul(f.y.oneMinus()).add(c.add(d.sub(c).mul(f.x)).mul(f.y));
};

export function microLib() {
  const matTex = texture(microUniforms.mcMat.value);
  const mcBil = (i, f) => {
    const a = textureLoad(matTex, i, int(0)).toVar(), b = textureLoad(matTex, i.add(ivec2(1, 0)), int(0)).toVar();
    const c = textureLoad(matTex, i.add(ivec2(0, 1)), int(0)).toVar(), d = textureLoad(matTex, i.add(ivec2(1, 1)), int(0)).toVar();
    return a.add(b.sub(a).mul(f.x)).mul(f.y.oneMinus()).add(c.add(d.sub(c).mul(f.x)).mul(f.y));
  };
  const Rect = su(microUniforms.mcRect), Par = su(microUniforms.mcPar), Fade = su(microUniforms.mcFade);
  const mcRaw = pl => {
    const g = clamp(pl, vec2(0.0), vec2(NN - 1 - 0.001)).toVar(), fl = floor(g).toVar();
    const i = ivec2(fl).toVar(), f = g.sub(fl).toVar();
    const A = mcBil(i, f).toVar();
    const out = float(0.0).toVar();
    If(A.x.add(A.y).add(A.z).add(A.w).greaterThan(0.0), () => {
      const sv = mcBil(i.add(ivec2(NN, 0)), f).xy.toVar();
      const n0 = mcNoise(int(0), pl).toVar(), n1 = mcNoise(int(1), pl).toVar(), st = length(sv).toVar();
      If(st.greaterThan(0.001), () => {
        const th = atan(sv.y, sv.x).mul(0.5).toVar();
        If(th.lessThan(0.0), () => { th.addAssign(3.14159265358979); });
        const q = th.div(0.785398163397448).toVar(), d0 = int(floor(q)).toVar(), fr = q.sub(float(d0)).toVar();
        d0.assign(min(d0, int(3))); const d1 = d0.add(1).bitAnd(3).toVar();
        const s0 = mcNoise(d0.add(5), pl), s1 = mcNoise(d1.add(5), pl), s2 = mcNoise(d0.add(9), pl), s3 = mcNoise(d1.add(9), pl);
        n0.addAssign(s0.add(s1.sub(s0).mul(fr)).sub(n0).mul(st)); n1.addAssign(s2.add(s3.sub(s2).mul(fr)).sub(n1).mul(st));
      });
      const n2 = select(Fade.x.greaterThan(0.0), mcNoise(int(2), pl), float(0.0)).toVar();
      const n3 = select(Fade.y.greaterThan(0.0), mcNoise(int(3), pl), float(0.0)).toVar();
      const nt = select(Fade.z.greaterThan(0.0), mcNoise(int(4), pl), float(0.0)).toVar();
      const r0 = abs(n0.mul(2.0).sub(1.0)).oneMinus().toVar(), r1 = abs(n1.mul(2.0).sub(1.0)).oneMinus().toVar(), r2 = abs(n2.mul(2.0).sub(1.0)).oneMinus();
      const rock = float(0.52).mul(r0).mul(r0).add(float(0.28).mul(r1).mul(r1)).add(Fade.x.mul(0.13).mul(r2)).add(Fade.y.mul(0.07).mul(n3));
      const grav = n0.mul(0.2).add(n1.mul(0.3)).add(Fade.x.mul(0.3).mul(n2)).add(Fade.y.mul(0.2).mul(n3));
      const tt = clamp(nt.sub(0.35).div(0.4), 0.0, 1.0).toVar();
      const thatch = Fade.z.mul(tt).mul(tt).mul(tt.mul(-2.0).add(3.0)).mul(n0.mul(0.45).add(0.55)).add(Fade.x.mul(0.12).mul(n2));
      const litter = n0.mul(0.6).add(n1.mul(0.4));
      out.assign(A.x.mul(rock).add(A.y.mul(grav)).add(A.z.mul(thatch)).add(A.w.mul(litter)));
    });
    return out;
  };
  const mcEase = pl => {
    const e = min(min(pl.x.sub(Rect.x), Rect.y.sub(pl.x)), min(pl.y.sub(Rect.z), Rect.w.sub(pl.y)));
    const s = clamp(e.div(Par.x), 0.0, 1.0).toVar(); return s.mul(s).mul(s.mul(-2.0).add(3.0));
  };
  const microAt = p0 => {
    const pl = vec2(p0).toVar();
    const t = mcEase(pl).toVar(), r = float(0.0).toVar();
    If(t.greaterThan(0.0), () => { r.assign(t.mul(mcRaw(pl))); });
    return r;
  };
  return { microAt, mcRaw, mcEase };
}

// The two bakes as quads over their targets (vertexNode: the plane's corners straight to clip space).
function bakeQuad(frag) {
  const m = new NodeMaterial();
  m.vertexNode = vec4(positionGeometry.xy, 0.0, 1.0);
  m.fragmentNode = frag; m.depthTest = false; m.depthWrite = false;
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false;
  const s = new THREE.Scene(); s.add(q); return s;
}

// MicroPatch (terrain.js) onto the page's renderer: the bakes' scenes swapped for node ones, the mesh's material for the
// chunks' in its micro form (made by the caller, gpu/terrain.js groundMaterial(U, { micro: microTargets(patch) })), and
// the renderer and camera the GLSL patch takes from the terrain material's onBeforeRender handed in.
export function microTargets(patch) { return { disp: patch.dispRT.texture, nrm: patch.nrmRT.texture, cells: MICRO_CELLS }; }
export async function portMicro(patch, renderer, camera, material) {
  const { microAt } = microLib(), Span = su(microUniforms.mcSpan);
  const sc = ivec2(floor(screenCoordinate.xy));
  // relief at each vertex: texel (i, j) is vertex j * 97 + i (rows south to north), at the vertex's own coordinates as
  // float32 holds them (the patch's lx[i], ln[j], which its position attribute holds): recomputed from the span they
  // differed by ~1e-6 m, the relief by ~1e-8, enough to flip the rounding of a raised height at 2000 m (one float32
  // step there is 1.2e-4 m) and with it the screen derivatives of the position the ground's detail is sampled by
  const n = MICRO_CELLS + 1, lxln = new Float32Array(n * 4);
  const coordTex = new THREE.DataTexture(lxln, n, 1, THREE.RGBAFormat, THREE.FloatType);
  coordTex.minFilter = coordTex.magFilter = THREE.NearestFilter; coordTex.generateMipmaps = false;
  const coords = texture(coordTex);
  const plV = vec2(textureLoad(coords, ivec2(sc.x, 0), int(0)).x, textureLoad(coords, ivec2(sc.y, 0), int(0)).y);
  patch.bakeScene = bakeQuad(Fn(() => vec4(microAt(plV), plV, 1.0))());
  // the relief's gradient at MICRO_NRM texels a side: central differences over a texel, at the texel's centre
  const nrm = Fn(() => {
    const h = Span.z.div(MICRO_NRM).toVar(), pl = Span.xy.add(screenCoordinate.xy.mul(h)).toVar();
    const ex = vec2(h, 0.0), ey = vec2(0.0, h);
    return vec4(microAt(pl.add(ex)).sub(microAt(pl.sub(ex))).div(h.mul(2.0)), microAt(pl.add(ey)).sub(microAt(pl.sub(ey))).div(h.mul(2.0)), 0.0, 1.0);
  })();
  patch.nrmScene = bakeQuad(nrm);
  patch.material = material; patch.mesh.material = material;
  patch.renderer = renderer; patch.cam = camera;
  // MicroPatch.commit writes the patch's lattice offsets and bakes in the same call, before the frame's syncShared:
  // the offsets' table synced first, so the bake reads this patch's (the vectors are held by reference already)
  const bake = patch.bake.bind(patch);
  patch.bake = () => {
    tab.sync();
    // (from the position attribute commit has just written: commit bakes before it makes the new patch current)
    const P = patch.geo.attributes.position.array;
    for (let i = 0; i < n; i++) { lxln[i * 4] = P[i * 3]; lxln[i * 4 + 1] = -P[i * n * 3 + 2]; }
    coordTex.needsUpdate = true;
    bake();
  };
  patch.bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);   // (WebGPURenderer updates a camera's projection; the quads ignore it)
  // the bakes' pipelines made ahead of the first bake (cheap insurance; whether a first bake would otherwise draw
  // nothing was not isolated: the zeros first seen were the unsynced offsets below)
  await renderer.compileAsync(patch.bakeScene, patch.bakeCam); await renderer.compileAsync(patch.nrmScene, patch.bakeCam);
}
