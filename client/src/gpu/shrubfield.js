import * as THREE from 'three';
import { MeshBasicNodeMaterial, NodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, select, float, int, uint, vec2, vec3, vec4, ivec2, ivec3, uvec2, uvec3, tan, attribute, varyingProperty, positionGeometry, positionLocal,
  cameraPosition, cameraProjectionMatrix, cameraViewMatrix, texture, abs, max, min, clamp, mix, smoothstep, step, floor, fract, sqrt,
  inverseSqrt, pow, sin, cos, atan, asin, dot, cross, length, normalize, distance, radians, dFdx, fwidth, exp, log, mod,
} from 'three/tsl';
import { dFdy } from './flipy.js';
import { FH, fhLook, FH_TWIG, porOf, tuftOf, TUFT_TILT_MEAN, VIS_W, TWIG_COPIES, TB_T, TB_AZ, TB_EL, TB_COLS } from '../shrubfield.js';
import { SHRUB_AO_RING } from '../shadows.js';
import { su, st, Table } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, atmoT, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { gust, wNoise, windDir, windStrength, windTime } from './wind.js';
import { groundLib } from './terrain.js';
import { ditherN } from './vegetation.js';

// shrubfield.js's clump field on the WebGPU page (docs/webgpu-port.md, module 6): the client's own ShrubField (its
// placement, cells, density LOD, season and uniform objects) drawn by node materials that read its very uniform objects.
// shrubMaterial(field, { near }) is the GLSL VERT / FRAG the WebGL client compiles for the far program and (near: the
// NEAR define) for the near one, in its own order of operations. The cast
// shadow (csmShadow, two single-tap compares per plant) is taken per vertex, as the GLSL takes it (gpu/shadows.js anyStage:
// a compare in a vertex stage, which r186.1's builders do not emit); ?shv=0 takes it in the fragment at the same two points
// (the vertex stage passing them), as the port first did, for the measure. One change of place, not of value:
// - The twig shrubs' pictures (FRAG twigPicture, the far program past a twig shrub's hand-over, module 6 step 2) are the
//   client's own atlases (TwigShrubs.bake), baked by the client's code in a WebGL context of the page's own (portShrubs):
//   the bake reads its targets back at once to build its coverage-keeping mips on the CPU, which WebGPU's readback (async
//   only) cannot do inside the field's update. Its early return becomes an If / Else about the dome (see the far program).
// twigMaterial: the twig shrubs up close (TWIG_VERT / TWIG_FRAG, the tuft picture), its cast shadow moved to the fragment
// per vertex as the far program's. shrubShadowMaterials: shadows.js's CLUMP_VERT / CLUMP_FRAG and SHRUB_AO_VERT / SHRUB_AO_FRAG
// (module 6 step 3), through its nodeMaterials seam (clump, shrubAO).

const FH_N = FH.length, LOOK = FH.map(fhLook), INV32 = 1.0 / 4294967296.0;
const KA = 1597334677, KB = 3812015801, KC = 2246822519, KD = 2798796415;
const G_LUMA = vec3(0.299, 0.587, 0.114);
const OUTSIDE = vec4(0.0, 0.0, 2.0, 1.0);
// the GLSL's const arrays (FH_LOBE ... FH_T, FH_TWIG) and the field's own uniform arrays, packed in one uniform array
// (shared.js Table: one buffer, element(i) as the GLSL's arr[i]); the const ones are { value } objects of their own
const constArr = i => ({ value: LOOK.map(l => +l[i].toFixed(2)) });
const C_LOBE = constArr(0), C_OPEN = constArr(1), C_VASE = constArr(2), C_FINE = constArr(3), C_POR = constArr(4), C_T = constArr(5);
const C_TWIG = { value: FH_TWIG.map(t => (t ? 1 : 0)) };
const C_TUFT = { value: FH.map(id => +tuftOf(id).toFixed(3)) };   // TWIG_VERT's TW_TUFT
// clumpPor (shrubfield.js CLUMP_POR_GLSL): CP_FH is FH_POR; chamise's and manzanita's from their records
const POR_CHAMISE = +porOf('adenostoma_fasciculatum').toFixed(3), POR_MANZ = +porOf('arctostaphylos_viscida').toFixed(3);
// ?shv=0: the cast shadow's compare in the fragment, as the port first had it (a depth compare was fragment-only there)
const SHV = new URLSearchParams(globalThis.location?.search || '').get('shv') !== '0';
const TILT = +TUFT_TILT_MEAN.toFixed(2), VIS_H = +(VIS_W / 2).toFixed(3), TB_PER = TWIG_COPIES * TB_EL * TB_AZ;

// ---- the GLSL's hashes and noise
const hh = n => fract(sin(n).mul(43758.5453123));
// ph: a stable random per plant from its root position (cm grid); salt a JS number
const ph = (p, salt) => {
  const q = ivec2(floor(p.mul(64.0))).add(4194304).toVar();
  const h = uint(q.x).mul(uint(KA)).bitXor(uint(q.y).mul(uint(KB))).bitXor(uint(Math.imul(salt, KD) >>> 0)).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(KC))); h.assign(h.bitXor(h.shiftRight(uint(13))));
  return float(h).mul(INV32);
};
const h3 = Fn(([p]) => {
  const q = uvec3(ivec3(floor(p)).add(4096)).toVar();
  const h = q.x.mul(uint(KA)).bitXor(q.y.mul(uint(KB))).bitXor(q.z.mul(uint(KD))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(KC))); h.assign(h.bitXor(h.shiftRight(uint(13))));
  return float(h).mul(INV32);
}).setLayout({ name: 'sfH3', type: 'float', inputs: [{ name: 'p', type: 'vec3' }] });
const n3 = Fn(([p]) => {
  const i = floor(p).toVar(), f0 = fract(p).toVar(), f = f0.mul(f0).mul(float(3.0).sub(f0.mul(2.0))).toVar();
  const c = (x, y, z) => h3(i.add(vec3(x, y, z)));
  return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), f.x), mix(c(0, 1, 0), c(1, 1, 0), f.x), f.y),
    mix(mix(c(0, 0, 1), c(1, 0, 1), f.x), mix(c(0, 1, 1), c(1, 1, 1), f.x), f.y), f.z);
}).setLayout({ name: 'sfN3', type: 'float', inputs: [{ name: 'p', type: 'vec3' }] });
const h2 = p => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const h33 = Fn(([p]) => {
  const q = uvec3(ivec3(floor(p)).add(65536)).toVar(), k = uvec3(uint(1597334673), uint(KB), uint(KD));
  q.assign(q.mul(k));
  q.assign(uvec3(q.x.bitXor(q.y).bitXor(q.z)).mul(k));
  return vec3(q).mul(INV32);
}).setLayout({ name: 'sfH33', type: 'vec3', inputs: [{ name: 'p', type: 'vec3' }] });

// the field's own uniform arrays and the GLSL's const ones, one Table per field (its uniform objects are the field's)
const tables = new WeakMap();
function fieldTable(U) {
  let t = tables.get(U);
  if (!t) {
    const T = new Table();
    t = { lobe: T.add(C_LOBE, 'float'), open: T.add(C_OPEN, 'float'), vase: T.add(C_VASE, 'float'), fine: T.add(C_FINE, 'float'), por: T.add(C_POR, 'float'),
      tile: T.add(C_T, 'float'), twig: T.add(C_TWIG, 'float'), fhCol: T.add(U.fhCol, 'vec4'), fhBark: T.add(U.fhBark, 'vec4'), fhLeaf: T.add(U.fhLeaf, 'float'),
      fhDeco: T.add(U.fhDeco, 'vec4'), glowFh: T.add(U.glowFh, 'float'), twBase: T.add(U.twBase, 'float'),
      twBark: T.add(U.twBark, 'vec4'), twDead: T.add(U.twDead, 'vec4'), tuft: T.add(C_TUFT, 'float') };
    tables.set(U, t);
  }
  return t;
}

// The two programs' varyings, packed: WebGPU takes 16 vertex outputs and three packs none, where the GLSL's 21 are packed by
// the GL. Every one is constant over a plant's quad but vQ, so the packing changes no value. (vDry is the dry uniform.)
const vary = () => {
  const P0 = varyingProperty('vec4', 'vP0'), P1 = varyingProperty('vec4', 'vP1'), P2 = varyingProperty('vec4', 'vP2');
  return { P0, P1, P2, Q: P0.xy, seed: P0.z, kind: P0.w, lobes: P1.x, YS: P1.y, Var: P1.z, fade: P1.w, right: P2.xyz, glow: P2.w,
    up: varyingProperty('vec3', 'vUp'), view: varyingProperty('vec3', 'vView'), albedo: varyingProperty('vec3', 'vAlbedo'), sun: varyingProperty('vec3', 'vSunB'),
    amb: varyingProperty('vec3', 'vAmb'), ambUp: varyingProperty('vec3', 'vAmbUp'), T: varyingProperty('vec3', 'vT'), In: varyingProperty('vec3', 'vIn'),
    dim: varyingProperty('vec4', 'vDim'), sh1: varyingProperty('vec3', 'vShP1'), sh2: varyingProperty('vec3', 'vShP2'),
    Tw: varyingProperty('vec4', 'vTw') };   // (the far program's only: a twig shrub's pictures, as the GLSL's vTw; the 15th output)
};

// the trees' contact AO only (its g), as terrain's groundContactAO reads the map (x, 1 - y) when it is the page's target
const treeAOf = (U, G) => {
  const aoFlip = !!U.contactAO.value?.isRenderTargetTexture;
  return p => {
    const uv0 = su(U.contactAOMatrix).mul(vec4(p, 1.0)).xy.toVar(), e = abs(uv0.sub(0.5)).mul(2.0).toVar(), mm = max(e.x, e.y).toVar();
    const at = aoFlip ? vec2(uv0.x, uv0.y.oneMinus()) : uv0;
    return select(mm.greaterThanEqual(1.0), float(1.0), float(1.0).sub(texture(G.T.contactAO, at).level(0).g.mul(smoothstep(0.8, 1.0, mm).oneMinus())));
  };
};

// FRAG twigPicture (the far program only): a twig shrub's pictures past its hand-over, each texel lit as the close tier lights
// that leaf or piece of wood. Returns the coverage (0 where nothing is drawn), the light leaving it before the air, and pk, the
// pictures' share against the dome. L: the fragment's vSun (with its cast shadow), vAmb, vAmbUp, vGlow, sunDir, glowCol
function twigPicture(fk, V, TB, u, L) {
  const col = vec3(0.0).toVar(), pk = float(0.0).toVar(), aOut = float(0.0).toVar();
  const vTw = V.Tw, vDim = V.dim, twEl = u('twEl');
  const g = vTw.w, R1 = vDim.x.div(g).toVar(), H1 = vDim.z.mul(inverseSqrt(g)).toVar(), ce = V.up.y, se = sqrt(max(float(1.0).sub(ce.mul(ce)), 0.0));
  const ev1 = sqrt(H1.mul(H1).mul(ce).mul(ce).add(R1.mul(R1).mul(se).mul(se))).toVar();
  const uq = vec2(V.Q.x.mul(g), V.Q.y.mul(vDim.y).div(ev1)).toVar();   // the card in the plant's own radii (x) and half extents (y)
  const base = floor(vTw.x), copy = fract(vTw.x).mul(4.0);
  pk.assign(smoothstep(twEl.x, twEl.y, vTw.z.mul(30.0)).oneMinus().mul(smoothstep(1.1, 1.5, g).oneMinus()));
  If(pk.greaterThan(0.0), () => {
    const twSize = u('twSize'), twA = st(L.U.twA), twB = st(L.U.twB);
    const uv = uq.div(2.4).add(0.5).toVar(), gx = dFdx(uq).div(2.4).div(twSize).toVar(), gy = dFdy(uq).div(2.4).div(twSize).toVar();
    // (no coarser than the 8 px mip of a tile: the tiles' margins hold 5 px)
    const gm = max(length(gx.mul(twSize)), length(gy.mul(twSize))).mul(TB_T).toVar(), gm0 = gm.toVar();
    If(gm.greaterThan(8.0), () => { gx.mulAssign(float(8.0).div(gm)); gy.mulAssign(float(8.0).div(gm)); });
    const a0 = floor(vTw.y).toVar(), wa = smoothstep(0.3, 0.7, vTw.y.sub(a0)).toVar();
    const e0 = min(floor(vTw.z), TB_EL - 2).toVar(), we = smoothstep(0.3, 0.7, vTw.z.sub(e0)).toVar();
    const tA = base.add(copy.mul(TB_EL * TB_AZ)).add(e0.mul(TB_AZ)).toVar(), tB = tA.add(TB_AZ).toVar();
    const c0 = mod(a0, TB_AZ).toVar(), c1 = mod(a0.add(1.0), TB_AZ).toVar();
    const t = [tA.add(c0), tA.add(c1), tB.add(c0), tB.add(c1)].map(x => x.toVar());
    const w = [wa.oneMinus().mul(we.oneMinus()), wa.mul(we.oneMinus()), wa.oneMinus().mul(we), wa.mul(we)].map(x => x.toVar());
    const cell = x => vec2(mod(x, TB_COLS), floor(x.div(TB_COLS)));
    const alpha = float(0.0).toVar(), best = float(-1.0).toVar(), tb = t[0].toVar(), A = vec4(0.0).toVar();
    for (let i = 0; i < 4; i++) {
      If(w[i].greaterThan(0.0), () => {
        const s = texture(twA, cell(t[i]).add(uv).div(twSize)).grad(gx, gy).toVar();
        alpha.addAssign(w[i].mul(s.a));
        If(w[i].mul(s.a).greaterThan(best), () => { best.assign(w[i].mul(s.a)); A.assign(s); tb.assign(t[i]); });
      });
    }
    // the alpha sharpened about 0.5 where the tiles are magnified or near full size (twigMips keeps the covered share over 0.5)
    alpha.assign(mix(clamp(alpha.sub(0.5).div(max(fwidth(alpha), 0.05)).add(0.5), 0.0, 1.0), alpha, smoothstep(1.0, 3.0, gm0)));
    If(alpha.lessThan(0.02).or(A.a.lessThan(0.004)).not(), () => {
      const B = texture(twB, cell(tb).add(uv).div(twSize)).grad(gx, gy).div(A.a).toVar();
      const Ar = A.rgb.div(A.a).toVar();
      const type = B.a.mul(3.0).toVar(), rnd = B.b.toVar(), leaf = type.lessThan(0.5).toVar();
      const deco = select(leaf, step(TB.fhDeco.element(fk).w.oneMinus(), fract(rnd.mul(7.31))), float(0.0)).toVar();
      // (a leafing-out or dropping crown: that share of its tufts is not drawn)
      If(leaf.and(rnd.greaterThanEqual(TB.fhLeaf.element(fk))).and(deco.lessThan(0.5)).not(), () => {
        const Rc = vec3(R1.mul(VIS_H), H1, R1.mul(VIS_H)).toVar();
        const qv = V.right.mul(uq.x.mul(R1)).add(V.up.mul(uq.y.mul(ev1))).add(V.view.mul(Ar.r.mul(2.0).sub(1.0).mul(1.3).mul(max(Rc.x, H1)))).div(Rc).toVar();
        const Ls = L.sunDir.div(Rc).toVar();
        const qa = dot(Ls, Ls), qb = dot(qv, Ls).toVar(), qc = dot(qv, qv).sub(1.0);
        const tx = max(qb.negate().add(sqrt(max(qb.mul(qb).sub(qa.mul(qc)), 0.0))).div(qa), 0.0);
        const trans = exp(log(max(TB.por.element(fk), 0.05)).div(float(2.0).mul(dot(Rc, vec3(0.3333)))).mul(tx));
        const n2 = Ar.gb.mul(2.0).sub(1.0).toVar();
        const Nf = normalize(V.right.mul(n2.x).add(V.up.mul(n2.y)).add(V.view.mul(sqrt(max(float(1.0).sub(dot(n2, n2)), 0.0))))).toVar();
        const sf = dot(Nf, L.sunDir).toVar(), r = length(qv), hf = float(0.5).add(qv.y.mul(0.5));
        const N = select(leaf, normalize(normalize(qv.div(Rc)).add(vec3(0.0, 0.35, 0.0))), Nf);
        const diff = select(leaf, select(sf.greaterThan(0.0), sf, sf.mul(-0.2)).mul(B.g).div(TILT), float(0.25).add(max(sf, 0.0).mul(0.75)));
        const ao = mix(0.4, 1.0, smoothstep(0.15, 1.0, r)).mul(mix(0.65, 1.0, clamp(hf.mul(1.4), 0.0, 1.0)));
        const amb = mix(L.vAmb, L.vAmbUp, N.y.mul(0.5).add(0.5)).mul(ao.div(0.68));
        const alb = select(leaf, mix(TB.fhCol.element(fk).xyz.mul(mix(0.86, 1.14, fract(rnd.mul(5.3)))), TB.fhDeco.element(fk).xyz, deco),
          select(type.lessThan(1.5), TB.twBark.element(fk).xyz, select(type.lessThan(2.5), TB.fhBark.element(fk).xyz, TB.twDead.element(fk).xyz)));
        col.assign(alb.mul(amb.add(L.vSun.mul(trans.mul(diff).div(0.58)))).mul(select(leaf, B.r.mul(1.25), float(1.0))).mul(0.3183099));
        If(L.vGlow.greaterThan(0.0), () => { col.addAssign(L.glowCol.mul(L.vGlow).mul(dot(L.vSun.mul(0.5).add(L.vAmb.mul(1.5)), vec3(0.3333))).mul(0.3183099).mul(select(leaf, float(0.25), float(0.08)))); });
        aOut.assign(alpha);
      });
    });
  });
  return { a: aOut, col, pk };
}

// field: the client's ShrubField (shrubfield.js); near: the NEAR program
export function shrubMaterial(field, { near = false } = {}) {
  const U = field.uniforms;
  const u = k => su(U[k]), G = groundLib(U), TB = fieldTable(U), V = vary();
  const m = new MeshBasicNodeMaterial(); m.alphaToCoverage = true; m.name = near ? 'gpu shrubfield near' : 'gpu shrubfield';
  m.setupPosition = () => positionLocal;   // (no three instancing: the records are read as attributes)
  const treeAO = treeAOf(U, G);
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), iVar = attribute('iVar', 'vec4');
    const root = iPos.xyz.toVar(), R0 = iPos.w.toVar(), H0 = iVar.x.toVar(), seed = iVar.y.toVar(), kind = iVar.z.toVar(), rank = iVar.w.toVar();
    const kP = u('kParams'), band = u('band'), nearBand = u('nearBand'), twigBand = u('twigBand'), twEl = u('twEl');
    const d = distance(cameraPosition, root).toVar();
    const keep = clamp(kP.x.mul(kP.x).div(max(d.mul(d), 1.0)), kP.y, 1.0).toVar();
    const dout = mix(band.z, band.w, ph(root.xz, 2)).toVar(), wo = max(band.w.sub(band.z).mul(0.12), 0.4).toVar();
    const sIn = step(max(R0, H0.mul(0.5)).mul(1.05).add(mix(0.1, 0.4, ph(root.xz, 1))), distance(cameraPosition, root.add(vec3(0.0, H0.mul(0.5), 0.0))));
    const s = clamp(keep.sub(rank).div(0.05), 0.0, 1.0).mul(sIn).mul(smoothstep(dout.sub(wo), dout.add(wo), d).oneMinus()).toVar();
    const fh = kind.lessThan(-0.5), fki = select(fh, int(kind.negate().sub(0.5)), int(0)).toVar();
    const isTwig = fh.and(TB.twig.element(fki).greaterThan(0.5)).toVar();
    If(isTwig.and(distance(cameraPosition.xz, root.xz).lessThan(mix(twigBand.x, twigBand.y, ph(root.xz, 4)))), () => { s.assign(0.0); });
    const nearK = select(d.lessThan(mix(nearBand.x, nearBand.y, ph(root.xz, 3))), float(1.0), float(0.0)).toVar();
    const twP = isTwig.and(TB.twBase.element(fki).greaterThanEqual(0.0))
      .and(normalize(cameraPosition.sub(root).sub(vec3(0.0, H0.mul(0.5), 0.0))).y.lessThan(sin(radians(twEl.y)))).toVar();
    If(twP, () => { nearK.assign(0.0); });
    const gone = s.lessThan(0.01).or(near ? nearK.lessThanEqual(0.0) : nearK.greaterThanEqual(1.0));
    const grow = inverseSqrt(keep).toVar(), R = R0.mul(grow).toVar(), H = H0.mul(sqrt(grow)).toVar();
    const glow = u('glow'), glowKind = u('glowKind');
    const gwt = select(fh, TB.glowFh.element(fki), select(kind.lessThan(0.5), glowKind.x, select(kind.lessThan(1.5), glowKind.y, float(0.0))));
    const gd = distance(root.xz, glow.xy).toVar();
    const vGlow = (gwt.mul(glow.w).mul(pow(clamp(float(1.0).sub(gd.div(max(glow.z, 0.01))), 0.0, 1.0), 1.2))
      .mul(float(1.0).add(float(0.8).mul(smoothstep(0.0, glow.z.mul(0.15), gd).oneMinus())))).toVar();
    const C = root.add(vec3(0.0, H.mul(0.5), 0.0)).toVar();
    const g = gust(root.xz);
    const w = windDir().mul(windStrength()).mul(g).mul(0.06).mul(H).toVar();
    C.assign(C.add(vec3(w.x, 0.0, w.y)));
    const Vw = normalize(cameraPosition.sub(C)).toVar();
    const right = normalize(cross(vec3(0.0, 1.0, 0.0), Vw).add(vec3(1e-4, 0.0, 0.0))).toVar(), up = cross(Vw, right).toVar();
    const ce = up.y, se = sqrt(max(float(1.0).sub(ce.mul(ce)), 0.0));
    const ev = sqrt(H.mul(H).mul(0.25).mul(ce).mul(ce).add(R.mul(R).mul(se).mul(se))).toVar();
    const q = positionGeometry.xy.mul(1.2).toVar();
    const dc = distance(cameraPosition, C).toVar(), pull = min(R.mul(0.6), max(dc.sub(0.3), 0.0)).toVar();
    const p = C.add(Vw.mul(pull)).add(right.mul(q.x).mul(R).add(up.mul(q.y).mul(ev)).mul(dc.sub(pull).div(max(dc, 1e-3))));
    V.P0.assign(vec4(q, seed, kind)); V.P2.assign(vec4(right, vGlow)); V.view.assign(Vw); V.up.assign(up);
    V.P1.assign(vec4(mix(1.0, 2.6, clamp(grow.sub(1.0).div(1.5), 0.0, 1.0)), R.div(max(H.mul(0.5), 0.01)), floor(fract(seed).mul(4.0)), s));
    V.dim.assign(vec4(R, ev, H.mul(0.5), nearK));
    const gc = G.groundAlbedo(root, float(1.5)).c.toVar(), gl = dot(gc, G_LUMA).toVar();
    const guv = G.groundUv(root);
    const occ = float(1.0).sub(clamp(texture(G.T.canopyMap, guv).level(0).r.mul(2.55), 0.0, 1.0).mul(0.35)).mul(treeAO(root)).toVar();
    const manz = kind.greaterThan(0.5);
    const a = select(fh, TB.fhCol.element(fki).xyz, select(manz, vec3(0.09, 0.11, 0.07), vec3(0.108, 0.113, 0.06))).toVar();
    const v1 = hh(seed.mul(7.1)), v2 = hh(seed.mul(3.3)), stand = wNoise(root.xz.mul(0.025).add(select(manz, float(7.0), select(fh, kind, float(0.0)))));
    a.mulAssign(select(manz.or(fh), mix(vec3(0.94, 1.0, 1.1), vec3(1.06, 1.03, 0.9), v1), mix(vec3(0.9, 1.0, 1.04), vec3(1.1, 1.03, 0.86), v1)));
    a.mulAssign(mix(vec3(1.05, 1.0, 0.9), vec3(0.94, 1.0, 1.06), stand).mul(float(0.78).add(v2.mul(0.44))));
    const al = dot(a, G_LUMA);
    If(fh.not(), () => {
      a.assign(mix(a, gc.mul(al).div(max(gl, 1e-3)), 0.2).mul(mix(1.0, clamp(gl.div(dot(u('groundGain'), G_LUMA).mul(0.075)), 0.8, 1.25), 0.5)));
    });
    V.albedo.assign(a);
    const sunDir = u('sunDir');
    const sh1 = C.add(sunDir.mul(max(R, H.mul(0.5)))).add(vec3(0.0, H.mul(0.25), 0.0)), sh2 = C.add(vec3(0.0, H.mul(0.5), 0.0));
    const tw = select(isTwig, vec2(0.58, 0.68), vec2(1.0, 1.0));   // TW_LIGHT for a twig shrub past its hand-over
    if (SHV) {
      // the cast shadow per vertex, at the GLSL's two points (vSun = sunLight * cloudOnly(C) * shS, then TW_LIGHT)
      const shS = csmShadow(null, sh1, vec3(0.0), 0.0, 0.3, 0.0).add(csmShadow(null, sh2, vec3(0.0), 0.0, 0.6, 0.0)).mul(0.5);
      V.sun.assign(u('sunLight').mul(cloudOnly(C)).mul(shS).mul(tw.x));
    } else { V.sh1.assign(sh1); V.sh2.assign(sh2); V.sun.assign(u('sunLight').mul(cloudOnly(C)).mul(tw.x)); }
    V.amb.assign(u('ambientGround').mul(occ).mul(tw.y)); V.ambUp.assign(u('ambientSky').mul(occ).mul(tw.y));
    const vIn = atmosphereApply(vec3(0.0), C, cameraPosition).toVar();
    V.In.assign(vIn); V.T.assign(atmosphereApply(vec3(1.0), C, cameraPosition).sub(vIn));
    if (!near) {
      // a twig shrub's pictures: the view in the plant's own frame (TwigShrubs turns it by ph salt 6), in tiles of azimuth and elevation
      V.Tw.assign(vec4(0.0));
      If(twP, () => {
        const rot = ph(root.xz, 6).mul(6.2831853).toVar(), cr = cos(rot), sr = sin(rot);
        const az = atan(cr.mul(Vw.x).add(sr.mul(Vw.z)), sr.negate().mul(Vw.x).add(cr.mul(Vw.z)));
        const cls = min(floor(seed.div(100.0)), 7.0), copy = floor(ph(root.xz, 5).mul(TWIG_COPIES));
        V.Tw.assign(vec4(TB.twBase.element(fki).add(cls.mul(TB_PER)).add(copy.mul(0.25)), fract(az.div(6.2831853).add(1.0)).mul(TB_AZ),
          clamp(asin(clamp(Vw.y, -1.0, 1.0)).mul(57.29578).div(30.0), 0.0, TB_EL - 1), grow));
      });
    }
    return select(gone, OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0)));
  })();

  m.outputNode = clientOutput(Fn(() => {
    Discard(V.fade.lessThan(0.995).and(ditherN().greaterThanEqual(V.fade)));
    const sunDir = u('sunDir'), dry = u('dry');
    // (?shv=0: the cast shadow at the vertex stage's two points, here; see the header)
    const vSun = (SHV ? V.sun : V.sun.mul(csmShadow(null, V.sh1, vec3(0.0), 0.0, 0.3, 0.0).add(csmShadow(null, V.sh2, vec3(0.0), 0.0, 0.6, 0.0)).mul(0.5))).toVar(), vAmb = V.amb, vAmbUp = V.ambUp;
    const kind = V.kind.toVar(), vv = V.Var.toVar(), vSeed = V.seed.toVar(), vDim = V.dim.toVar();
    const fh = kind.lessThan(-0.5).toVar(), fk = select(fh, int(kind.negate().sub(0.5)), int(0)).toVar();
    const manz = kind.greaterThan(0.5).toVar(), broad = manz.or(fh).toVar(), fine = fh.and(TB.fine.element(fk).greaterThan(0.5)).toVar();
    const picM = broad.and(fine.not()), picF = fine;
    const FH_POR = TB.por.element(fk), fhLeaf = TB.fhLeaf.element(fk).toVar(), fhDeco = TB.fhDeco.element(fk).toVar(), fhBark = TB.fhBark.element(fk).xyz.toVar();
    const glowCol = u('glowCol'), vGlow = V.glow;
    // A twig shrub past its hand-over (far only): its pictures (twigPicture); the dome only for a plant grown to stand for
    // several (blended by vTw.w as it grows). The GLSL returns early with the pictures alone (pk >= 0.999): here an If / Else
    const aP = float(0.0).toVar(), pk = float(0.0).toVar(), cP = vec3(0.0).toVar();
    const res = vec4(0.0).toVar();
    if (!near) If(V.Tw.w.greaterThan(0.0), () => {
      const t = twigPicture(fk, V, TB, u, { U, sunDir, vSun, vAmb, vAmbUp, vGlow, glowCol });
      aP.assign(t.a); pk.assign(t.pk); cP.assign(t.col);
    });
    const dome = () => {
    const q0 = V.Q.toVar(), q = q0.toVar();
    const sc = float(0.8).toVar(), kSub = float(0.0).toVar(), seam = float(1.0).toVar();
    {
      const k1 = h2(vec2(vSeed, 1.7)).mul(6.2832).toVar(), k2 = h2(vec2(vSeed, 2.9)).toVar(), k3 = h2(vec2(vSeed, 4.1)).toVar();
      const o1 = vec2(cos(k1), sin(k1)).mul(float(0.3).add(k2.mul(0.18))).toVar(), o2 = vec2(cos(k1.add(2.2).add(k3)), sin(k1.add(2.2).add(k3))).mul(float(0.28).add(k3.mul(0.2))).toVar();
      const s0 = 0.8, s1 = float(0.5).add(k2.mul(0.14)).toVar(), s2 = float(0.44).add(k3.mul(0.14)).toVar();
      const e0 = float(s0).sub(length(q)).toVar(), e1 = s1.sub(length(q.sub(o1))).toVar(), e2 = s2.sub(length(q.sub(o2))).toVar();
      if (near) {
        const wb = sin(q0.x.mul(17.0).add(vSeed)).mul(sin(q0.y.mul(13.0).add(vSeed.mul(2.3)))).mul(0.035).toVar();
        e1.addAssign(wb); e2.subAssign(wb);
      }
      If(e1.greaterThan(e0).and(e1.greaterThanEqual(e2)), () => { q.assign(q.sub(o1).div(s1)); sc.assign(s1); kSub.assign(1.0); })
        .ElseIf(e2.greaterThan(e0), () => { q.assign(q.sub(o2).div(s2)); sc.assign(s2); kSub.assign(2.0); })
        .Else(() => { q.assign(q.div(s0)); });
      const eb = max(e0, max(e1, e2));
      seam.assign(eb.mul(2.0).sub(e0.add(e1).add(e2).sub(min(e0, min(e1, e2)))));
      Discard(near ? dot(q, q).greaterThan(select(broad, float(1.9), float(2.2))) : dot(q, q).greaterThan(1.9).and(aP.lessThan(0.02)));
    }
    const r2 = dot(q, q).toVar();
    const z = sqrt(max(float(1.0).sub(min(r2, 1.0)), 0.0)).toVar();
    const nW0 = V.right.mul(q.x).add(V.up.mul(q.y)).add(V.view.mul(z));
    const nW = normalize(vec3(nW0.x, nW0.y.mul(V.YS), nW0.z)).toVar();
    const vLobes = V.lobes;
    const lobe = n3(nW.mul(1.6).mul(vLobes).add(vSeed.mul(37.0))).toVar(), twig = n3(nW.mul(6.0).mul(vLobes).add(vSeed.mul(11.0))).toVar();
    const fdk = float(0.0).toVar();
    If(fh.and(fhDeco.w.greaterThan(0.0)), () => {
      const fcl = nW.mul(13.0).mul(vLobes).add(vSeed.mul(13.0)).toVar();
      const s = fhDeco.w;
      const thr = select(s.lessThan(0.05), mix(0.8035, 0.7245, s.sub(0.01).div(0.04)), select(s.lessThan(0.15), mix(0.7245, 0.646, s.sub(0.05).div(0.1)),
        select(s.lessThan(0.3), mix(0.646, 0.5756, s.sub(0.15).div(0.15)), mix(0.5756, 0.4635, s.sub(0.3).div(0.3))))).toVar();
      fdk.assign(smoothstep(thr.sub(0.012), thr.add(0.012), n3(fcl).mul(0.65).add(n3(fcl.mul(2.3).add(17.0)).mul(0.35))).mul(smoothstep(-0.45, 0.25, nW.y)));
    });
    const rr = sqrt(r2).toVar(), aa = fwidth(rr).add(1e-3).toVar();
    const dead = float(0.0).toVar();
    const rb = float(0.72).add(lobe.mul(0.34)).add(twig.sub(0.5).mul(0.14)).toVar();
    const streak = select(broad, float(0.5), n3(vec3(nW.x.mul(9.0), nW.y.mul(1.6), nW.z.mul(9.0)).mul(vLobes).add(vSeed.mul(17.0)))).toVar();
    const vase = broad.not().and(vv.greaterThan(0.5)).toVar();
    If(manz, () => { rb.addAssign(smoothstep(0.0, 0.8, q.y).mul(0.12).mul(lobe.sub(0.4)).sub(smoothstep(-0.2, -0.9, q.y).mul(0.08))); });
    If(fh, () => { rb.addAssign(TB.lobe.element(fk).mul(lobe.sub(0.5)).sub(TB.vase.element(fk).mul(smoothstep(0.1, -0.8, nW.y))).add(select(fine, twig.sub(0.5).mul(0.08), float(0.0)))); });
    If(fh.and(TB.twig.element(fk).greaterThan(0.5)), () => { rb.subAssign(0.06); });
    If(vase, () => { rb.addAssign(smoothstep(0.15, -0.75, nW.y).mul(-0.24).add(streak.sub(0.45).mul(0.26).mul(smoothstep(-0.1, 0.6, nW.y)))); })
      .ElseIf(broad.not(), () => { rb.addAssign(streak.sub(0.5).mul(0.1).mul(smoothstep(0.0, 0.7, nW.y))); });
    If(manz.and(vv.greaterThan(1.5)), () => { rb.addAssign(lobe.sub(0.5).mul(0.1)); });
    const alpha = clamp(rb.sub(rr).div(aa).add(0.5), 0.0, 1.0).toVar();
    const fringe = smoothstep(rb.sub(select(vase, float(0.32), float(0.25))), rb, rr).toVar();
    if (!near) {
      If(fringe.greaterThan(0.0), () => {
        const o = TB.open.element(fk);
        const lo = select(fh, o, select(manz, float(0.55), select(vase, float(0.4), float(0.45))));
        const hi = select(fh, o.add(0.15), select(manz, float(0.7), select(vase, float(0.55), float(0.6))));
        alpha.mulAssign(float(1.0).sub(fringe.mul(smoothstep(lo, hi, n3(nW.mul(14.0).mul(vLobes).add(vSeed.mul(3.0)))))));
      });
      If(fh.and(fhLeaf.lessThan(0.999)), () => { alpha.mulAssign(mix(max(smoothstep(0.42, 0.6, twig).mul(0.42), fdk), 1.0, clamp(fhLeaf.mul(1.4), 0.0, 1.0))); });
      If(broad.not().and(vv.greaterThan(1.5)), () => {
        const ridge = float(1.0).sub(smoothstep(0.0, 0.15, abs(n3(vec3(nW.x.mul(5.0), nW.y.mul(1.2), nW.z.mul(5.0)).add(vSeed.mul(5.0))).sub(0.5))));
        dead.assign(ridge.mul(smoothstep(-0.3, 0.4, nW.y)).mul(step(rr, rb.add(0.3))));
        alpha.assign(max(alpha, dead.mul(smoothstep(rb.add(0.3), rb, rr)).mul(clamp(float(0.06).div(aa), 0.0, 1.0))));
      });
    }

    // ---- Near: the plant's own parts (the leaf pictures, the wands and stems)
    const lres = float(0.0).toVar(), rim = float(0.0).toVar(), wandCov = float(0.0).toVar(), wandLeaf = float(0.0).toVar(), wandTip = float(0.0).toVar(), wandDead = float(0.0).toVar();
    const stemCov = float(0.0).toVar(), stemDead = float(0.0).toVar(), hgt = float(0.0).toVar(), body = float(1.0).toVar(), Hh = vDim.z;
    const tex = vec4(0.5, 1.0, 0.5, 0.0).toVar();
    const spray = float(0.5).toVar();
    if (near) {
      const leafM = st(U.leafM), leafC = st(U.leafC), leafF = st(U.leafF);
      const Rm = vDim.x, ce = V.up.y;
      const rootY = Hh.negate().mul(ce).div(vDim.y);
      const wm = vec2(q0.x.mul(Rm), q0.y.sub(rootY).mul(vDim.y)).toVar();
      const pxm = length(fwidth(wm)).add(1e-5).toVar();
      hgt.assign(wm.y); const side = smoothstep(0.25, 0.65, ce).toVar();
      const baseH = Hh.mul(2.0).mul(select(broad, float(0.17), float(0.13))).mul(lobe.mul(0.9).add(0.55)).mul(side).toVar();
      spray.assign(select(broad, twig, streak));
      const rbN = rb.add(select(broad, float(0.34).add(select(picF, FH_POR, float(0.0))).mul(twig.sub(0.5)), streak.sub(0.5).mul(0.45).add(twig.sub(0.5).mul(0.12))).mul(smoothstep(-0.5, 0.2, nW.y))).toVar();
      const dEdge = min(select(broad, rbN, rbN.mul(0.93)).sub(rr), hgt.sub(baseH).div(max(vDim.y.mul(sc), 0.1))).toVar();
      const s3 = V.right.mul(q.x).add(V.up.mul(q.y)).add(V.view.mul(z)).toVar();
      const P = s3.mul(vec3(Rm, Hh, Rm)).mul(sc).toVar();
      const T = select(picM, float(1.0), select(picF, TB.tile.element(fk), float(0.8))).toVar();
      const Nu = max(1.0, floor(Rm.mul(sc).mul(6.2832).div(T).add(0.5))).div(6.2832).toVar();
      const az = atan(s3.z, s3.x);
      const hx = dFdx(s3.xz).toVar(), hy = dFdy(s3.xz).toVar();
      const gA = vec2(s3.x.mul(hx.y).sub(s3.z.mul(hx.x)), s3.x.mul(hy.y).sub(s3.z.mul(hy.x))).div(max(dot(s3.xz, s3.xz), 1e-4)).mul(Nu).toVar();
      const off = vec2(fract(vSeed.mul(0.37)).add(kSub.mul(0.31)), fract(vSeed.mul(0.61))).toVar();
      const shear = fract(vSeed.mul(0.83)).sub(0.5).mul(0.8).toVar(), ro = max(rr.sub(1.0), 0.0).mul(Rm).mul(sc).div(T);
      const uv = vec2(az.mul(Nu).add(P.y.div(T).mul(shear)).add(ro), P.y.div(T)).add(off).toVar();
      const ddx = vec2(gA.x.add(dFdx(P.y).div(T).mul(shear)), dFdx(P.y).div(T)).toVar(), ddy = vec2(gA.y.add(dFdy(P.y).div(T).mul(shear)), dFdy(P.y).div(T)).toVar();
      const uvT = P.xz.div(T).add(off.yx).toVar(), dxT = dFdx(P.xz).div(T).toVar(), dyT = dFdy(P.xz).div(T).toVar();
      const wc = smoothstep(0.45, 0.7, s3.y.div(max(length(s3), 1e-3))).toVar();
      const pic = (uv0, dx, dy) => select(picM, texture(leafM, uv0).grad(dx, dy), select(picF, texture(leafF, uv0).grad(dx, dy), texture(leafC, uv0).grad(dx, dy)));
      tex.assign(pic(uv, ddx, ddy));
      If(wc.greaterThan(0.0), () => { tex.assign(mix(tex, pic(uvT, dxT, dyT), wc)); });
      // (lres is still 0 here in the GLSL: the line reads it before it is set, so fdk is unchanged)
      If(fdk.greaterThan(0.0), () => { fdk.mulAssign(mix(1.0, step(fract(tex.z.mul(3.71)), 0.8).mul(smoothstep(0.4, 0.55, tex.y)), lres)); });
      const see = select(picF, step(twig, clamp(FH_POR.mul(float(1.2).add(smoothstep(0.25, 0.9, rr.div(max(rbN, 0.3))).mul(1.3))), 0.0, 1.0)), float(0.0)).toVar();
      If(picF.and(see.lessThan(0.5)).and(tex.y.lessThan(0.45)), () => {
        const t2 = texture(leafF, uv.mul(0.79).add(vec2(0.37, 0.61))).grad(ddx.mul(0.79), ddy.mul(0.79)).toVar();
        tex.assign(vec4(mix(tex.x, t2.x.mul(0.55), step(0.45, t2.y)), max(tex.y, t2.y), t2.z, t2.w.mul(step(0.45, t2.y))));
      });
      lres.assign(float(1.0).sub(smoothstep(3.0, 9.0, max(max(length(ddx), length(ddy)), wc.mul(max(length(dxT), length(dyT)))).mul(512.0))));
      rim.assign(smoothstep(0.22, 0.0, dEdge));
      const outer = clamp(dEdge.negate().div(0.2), 0.0, 1.0), thr = mix(0.5, 0.93, outer).toVar(), gw = fwidth(tex.y).mul(0.5).add(0.02).toVar();
      body.assign(mix(alpha, mix(1.0, smoothstep(thr.sub(gw), thr.add(gw), tex.y), max(rim, see)).mul(step(-0.2, dEdge)), lres));
      If(fh.and(fhLeaf.lessThan(0.999)), () => { body.mulAssign(max(step(fract(tex.z.mul(5.31)), fhLeaf), fdk)); });
      const need = body.lessThan(0.99).or(tex.y.lessThan(0.5).and(hgt.lessThan(Hh.mul(0.75))));
      const alphaN = float(0.0).toVar();
      If(need.not(), () => { alphaN.assign(body); }).ElseIf(broad.not(), () => {
        // The fine-leaved kind (not broad): wands fanning up from the base
        const rho = length(wm).toVar(), th = atan(wm.x, wm.y).toVar();
        const spread = mix(3.1416, 0.8, side).toVar();
        const nw = floor(mix(16.0, 34.0, h2(vec2(vSeed, 8.3))).mul(spread).div(0.8)).toVar();
        const slot = spread.mul(2.0).div(nw).toVar(), i0 = floor(th.add(spread).div(slot)).toVar();
        const deadShare = select(vv.greaterThan(1.5), float(0.45), float(0.08)), bow = float(0.18).div(max(Hh, 0.3)).toVar();
        // (the GLSL's break is the same test at every j: past every wand's reach the loop does nothing)
        If(rr.sub(rbN).greaterThan(0.45).and(hgt.greaterThan(Hh.mul(0.9))).not(), () => {
          for (let j = -1; j <= 1; j++) {
            const id = i0.add(j).toVar();
            If(id.greaterThanEqual(0.0).and(id.lessThan(nw)), () => {
              const r = h33(vec3(id, floor(vSeed.mul(7.0)), 11.0)).toVar();
              const tc = id.add(0.5).add(r.x.sub(0.5).mul(0.7)).mul(slot).sub(spread).toVar();
              const dw = r.y.lessThan(deadShare).toVar();
              const ext = select(dw, mix(0.0, 0.45, r.z), mix(-0.3, 0.36, r.z)).toVar();
              const ex = step(rr.sub(rbN), ext).add(step(hgt, Hh.mul(0.9)));
              If(ex.greaterThan(0.0).and(rho.greaterThanEqual(0.02)), () => {
                const leafy = select(dw, float(0.0), smoothstep(baseH, baseH.add(0.2), hgt)).toVar();
                const bead = smoothstep(0.34, 0.06, abs(fract(rho.div(0.045).add(r.z.mul(5.0))).sub(0.5))).mul(leafy).toVar();
                const hw = float(0.003).add(bead.mul(0.009));
                const dd = rho.mul(abs(th.sub(tc.mul(float(1.0).add(bow.mul(rho))))));
                const cov = clamp(hw.sub(dd).div(pxm).add(0.5), 0.0, 1.0).toVar();
                If(cov.greaterThan(wandCov), () => {
                  wandCov.assign(cov); wandLeaf.assign(bead); wandDead.assign(select(dw, float(1.0), float(0.0)));
                  wandTip.assign(smoothstep(ext.sub(0.22), ext, rr.sub(rbN)).mul(leafy));
                });
              });
            });
          }
        });
        alphaN.assign(max(body, wandCov));
      }).Else(() => {
        // The broad-leaved kinds (and the foothill kinds): crooked stems from one base
        const ns = float(3.0).add(floor(h2(vec2(vSeed, 5.5)).mul(2.0))).toVar();
        const inside = side.mul(max(step(-0.08, dEdge), step(hgt, baseH.mul(1.4)))).toVar();
        If(inside.greaterThan(0.0).and(hgt.greaterThan(0.0)).and(hgt.lessThan(max(baseH.mul(1.4), Hh.mul(1.2)))).and(abs(wm.x).lessThan(Rm.mul(0.12).add(hgt.mul(1.6)).add(0.08))), () => {
          for (let j = 0; j < 4; j++) {
            If(float(j).lessThan(ns), () => {
              const r = h33(vec3(float(j), floor(vSeed.mul(7.0)), 23.0)).toVar();
              const a = float(j).add(0.3).add(r.x.mul(0.4)).div(ns).mul(2.0).sub(1.0).mul(0.8).toVar();
              const x0 = r.y.sub(0.5).mul(0.15).mul(Rm).toVar(), hf = float(0.25).add(r.z.mul(0.3)).mul(Hh).toVar();
              const wig = Rm.mul(0.04).mul(sin(hgt.mul(9.0).div(max(Hh, 0.4)).add(r.z.mul(6.28)))).mul(min(hgt.mul(4.0), 1.0)).toVar();
              const xs = x0.add(hgt.mul(tan(a))).add(wig);
              const hw = mix(0.035, 0.012, clamp(hgt.div(Hh.mul(1.3)), 0.0, 1.0)).mul(float(0.7).add(r.y.mul(0.5))).mul(clamp(Rm, 0.6, 1.4)).toVar();
              const cov = clamp(hw.sub(abs(wm.x.sub(xs)).mul(cos(a))).div(pxm).add(0.5), 0.0, 1.0).toVar();
              If(hgt.greaterThan(hf), () => {
                const a2 = a.add(select(r.x.greaterThan(0.5), float(0.45), float(-0.45))).toVar();
                const xf = x0.add(hf.mul(tan(a))).add(wig).add(hgt.sub(hf).mul(tan(a2).sub(tan(a))));
                cov.assign(max(cov, clamp(hw.mul(0.75).sub(abs(wm.x.sub(xf)).mul(cos(a2))).div(pxm).add(0.5), 0.0, 1.0)));
              });
              cov.mulAssign(smoothstep(Hh.mul(1.4), Hh.mul(0.9), hgt));
              If(cov.greaterThan(stemCov), () => { stemCov.assign(cov); stemDead.assign(step(r.z, select(vv.greaterThan(1.5), float(0.3), float(0.12)))); });
            });
          }
          stemCov.mulAssign(inside);
        });
        alphaN.assign(max(body, stemCov));
      });
      alpha.assign(alphaN);
    }
    const gref = dot(vSun.mul(0.5).add(vAmb.mul(1.5)), vec3(0.3333)).mul(0.3183099).toVar();
    If(near ? alpha.lessThan(0.05) : alpha.lessThan(0.05).and(aP.lessThan(0.02)), () => {
      const hal = vGlow.mul(smoothstep(rb, rb.add(0.25), rr).oneMinus()).mul(0.22).toVar();
      Discard(hal.lessThan(0.02));
      res.assign(vec4(glowCol.mul(hal).mul(gref).mul(V.T), hal));
    }).Else(() => {
      const lc = (near ? lobe.mul(0.35).add(twig.mul(0.65)) : n3(nW.mul(4.0).mul(vLobes).add(vSeed.mul(5.0))).mul(0.6).add(twig.mul(0.4))).toVar();
      const N = normalize(nW.add(vec3(lobe, 0.5, twig).sub(0.5).mul(select(fine, FH_POR.mul(2.0).add(0.9), float(0.9))))).toVar();
      const diff = max(dot(N, sunDir), 0.0).toVar();
      If(fh, () => { const wr = FH_POR.mul(2.0).toVar(); diff.assign(max(dot(N, sunDir).add(wr).div(wr.add(1.0)), 0.0)); });
      const ao = mix(0.6, 1.0, smoothstep(-0.7, 0.6, nW.y)).mul(mix(0.75, 1.0, lc)).toVar();
      const amb = mix(vAmb, vAmbUp, N.y.mul(0.5).add(0.5)).toVar();
      const vAlbedo = V.albedo;
      const outC = vec3(0.0).toVar();
      if (!near) {
        const lch = lc.toVar();
        const close = smoothstep(0.01, 0.03, aa).oneMinus().toVar(), gap = float(1.0).toVar();
        If(close.greaterThan(0.0), () => {
          const f1 = n3(nW.mul(22.0).add(vSeed.mul(7.0))).toVar(), f2 = n3(nW.mul(55.0).add(vSeed.mul(2.0))).toVar();
          lch.assign(mix(lc, lc.mul(0.5).add(f1.mul(0.32)).add(f2.mul(0.3)), close));
          gap.assign(mix(1.0, smoothstep(0.18, 0.42, f2).mul(0.55).add(0.45), close));
        });
        const col = vAlbedo.mul(lch.mul(0.8).add(0.6)).mul(gap).toVar();
        If(fh, () => {
          const hole = smoothstep(0.3, 0.16, lch).mul(fringe.mul(0.7).oneMinus()).toVar();
          col.assign(mix(col, vAlbedo.mul(0.4), hole.mul(0.7)));
          col.assign(mix(fhBark.mul(lch.mul(0.6).add(0.7)), col, clamp(fhLeaf.mul(1.25), 0.0, 1.0)));
          col.assign(mix(col, fhDeco.xyz.mul(lch.mul(0.3).add(0.85)), fdk.mul(0.95)));
        }).ElseIf(manz, () => {
          const stem = step(0.8, h2(floor(vec2(q.x.mul(7.0).add(vSeed.mul(3.0)), 1.0)))).mul(smoothstep(0.0, -0.6, q.y)).mul(smoothstep(0.3, -0.2, nW.y)).toVar();
          const holeT = select(vv.greaterThan(1.5), float(0.42), select(vv.greaterThan(0.5), float(0.26), float(0.34))).toVar();
          const hole = smoothstep(holeT, holeT.sub(0.14), lch).mul(fringe.mul(0.7).oneMinus()).toVar();
          const branch = float(1.0).sub(smoothstep(0.0, 0.1, abs(n3(vec3(nW.x.mul(2.2), nW.y.mul(4.5), nW.z.mul(2.2)).add(vSeed.mul(9.0))).sub(0.5)))).toVar();
          const bark = vec3(0.2, 0.055, 0.03);
          const under = smoothstep(0.15, -0.5, nW.y).mul(select(vv.greaterThan(0.5).and(vv.lessThan(1.5)), float(0.3), float(1.0)));
          const showB = clamp(hole.mul(smoothstep(0.1, -0.3, nW.y.sub(0.3))).add(under.mul(smoothstep(0.6, 0.35, lch))), 0.0, 1.0);
          col.assign(mix(col, vAlbedo.mul(0.35), hole.mul(0.8)));
          col.assign(mix(col, bark, max(stem.mul(0.6), branch.mul(showB).mul(0.85)).mul(float(1.0).sub(lch.mul(0.5)))));
        }).Else(() => {
          If(dead.greaterThan(0.0), () => { col.assign(mix(col, vec3(0.27, 0.255, 0.23), dead.mul(smoothstep(0.55, 0.85, lch).oneMinus()))); });
          const rust = dry.mul(step(0.45, fract(vSeed.mul(0.731)))).mul(smoothstep(0.55, 0.8, lch)).mul(smoothstep(0.0, 0.6, nW.y));
          col.assign(mix(col, vAlbedo.mul(vec3(1.9, 1.15, 0.7)), rust.mul(0.6)));
        });
        const aoH = mix(0.6, 1.0, smoothstep(-0.7, 0.6, nW.y)).mul(mix(0.75, 1.0, lch));
        outC.assign(col.mul(vSun.mul(diff).mul(mix(0.75, 1.0, lch)).add(amb.mul(aoH))));
      } else {
        const wW = step(0.05, dry).oneMinus(), wF = step(0.5, dry).mul(step(0.93, dry).oneMinus()), wS = step(0.05, dry).mul(step(0.5, dry).oneMinus()), wU = step(0.93, dry);
        const tint = select(fh, vec3(1.0), select(manz, vec3(0.93, 0.98, 0.99).mul(wW).add(vec3(1.08, 0.98, 1.03).mul(wS)).add(wU).add(vec3(0.96, 0.98, 1.0).mul(wF)),
          vec3(0.8, 0.96, 0.78).mul(wW).add(vec3(1.08, 1.06, 1.04).mul(wS)).add(wU).add(vec3(1.08, 0.96, 0.94).mul(wF)))).toVar();
        const tipRel = select(fh, fhDeco.xyz.div(max(vAlbedo, vec3(1e-3))), select(manz, vec3(2.6, 2.3, 2.4),
          vec3(1.4, 0.8, 0.55).mul(wW).add(vec3(3.2, 3.0, 2.9).mul(wS)).add(vec3(2.1, 1.15, 0.65).mul(wU)).add(vec3(1.8, 0.82, 0.5).mul(wF)))).toVar();
        const pl = fract(vSeed.mul(0.731));
        const tipShare = select(fh, float(0.0), select(manz, wW.mul(0.06).add(wS.mul(0.025)), step(0.3, pl).mul(wW.mul(0.08).add(wS.mul(0.2)).add(wU.add(wF).mul(0.22))))).toVar();
        const fol = vAlbedo.mul(tint).toVar();
        const cl = lc.mul(0.8).add(0.6).mul(mix(0.8, 1.05, smoothstep(0.25, 0.65, spray))).toVar();
        const sunL = vSun.mul(diff).mul(mix(0.75, 1.0, lc)).mul(mix(0.7, 1.0, smoothstep(0.2, 0.6, spray))).toVar(), ambL = amb.mul(ao).toVar();
        const shade = tex.x.mul(mix(1.0, mix(0.78, 1.04, clamp(tex.y.mul(2.0).sub(1.0), 0.0, 1.0)), step(0.5, tex.y).mul(lres))).toVar();
        const rnd = tex.z.toVar(), woodF = tex.w.toVar(), lv = fract(rnd.mul(7.31)).toVar();
        const leafSun = float(1.0).toVar(), colF = vec3(0.0).toVar();
        If(broad.and(fine.not()), () => {
          const laz = rnd.mul(6.2832).toVar();
          leafSun.assign(mix(1.0, abs(dot(vec3(cos(laz), 0.0, sin(laz)), sunDir)).mul(1.1).add(0.45), lres.mul(woodF.oneMinus())));
          colF.assign(fol.mul(mix(vec3(0.85, 0.9, 0.86), vec3(1.2, 1.2, 1.28), lv)));
        }).Else(() => { colF.assign(fol.mul(mix(0.8, 1.2, lv)).mul(vec3(0.92, 1.0, 1.04))); });
        If(fh, () => { colF.assign(mix(colF, fhDeco.xyz.mul(mix(0.9, 1.15, lv)), fdk)); });
        colF.assign(mix(colF, fol.mul(tipRel).mul(select(broad, float(1.0), float(0.6))),
          select(rnd.lessThan(tipShare.mul(smoothstep(select(broad, float(0.0), float(0.1)), 0.6, nW.y))), float(1.0), float(0.0)).mul(lres)));
        const barkC = select(fh, fhBark, select(manz, vec3(0.12, 0.042, 0.038), vec3(0.15, 0.11, 0.08))), deadC = select(broad, vec3(0.24, 0.23, 0.2), vec3(0.24, 0.225, 0.2));
        const woodCov = select(broad, stemCov, wandCov);
        const woodLit = mix(barkC, deadC, select(broad, stemDead, wandDead)).mul(sunL.mul(0.4).add(amb.mul(1.1))).toVar();
        const texWood = mix(barkC, deadC, step(0.5, rnd)).mul(0.8);
        If(broad.not(), () => { woodLit.assign(mix(woodLit, mix(fol, fol.mul(tipRel).mul(0.6), wandTip.mul(step(0.001, tipShare))).mul(cl).mul(sunL.mul(0.8).add(ambL)), wandLeaf)); });
        const base = mix(colF, texWood, woodF).toVar();
        const LG = u('leafGain'), gn = select(picM, LG.xz, select(picF, u('leafGainF'), LG.yw));
        const folLit = base.mul(cl).mul(sunL.mul(leafSun).mul(shade).mul(gn.x).add(ambL.mul(shade.mul(0.5).add(0.5)).mul(gn.y))).toVar();
        If(fh, () => {
          const LM = u('leafMean');
          const kS = mix(1.0, shade.div(select(picM, LM.x, select(picF, LM.z, LM.y))), 0.6);
          folLit.assign(base.mul(lc.mul(0.8).add(0.6)).mul(kS).mul(vSun.mul(diff).mul(mix(0.75, 1.0, lc)).mul(leafSun).add(ambL)));
          folLit.mulAssign(mix(1.0, float(0.4).div(lc.mul(0.8).add(0.6)), smoothstep(0.3, 0.16, lc).mul(fringe.mul(0.7).oneMinus()).mul(0.7).mul(lres.oneMinus())));
        });
        const show = max(rim, smoothstep(Hh.mul(0.75), Hh.mul(0.45), hgt));
        folLit.assign(mix(folLit, woodLit, woodCov.mul(show).mul(smoothstep(0.3, 0.5, tex.y).oneMinus()).mul(lres)));
        const crev = mix(0.6, 1.0, smoothstep(0.0, 0.12, seam));
        outC.assign(mix(woodLit, folLit, clamp(body.div(max(alpha, 1e-3)), 0.0, 1.0)).mul(crev));
      }
      outC.mulAssign(0.3183099);
      If(vGlow.greaterThan(0.0), () => { outC.addAssign(glowCol.mul(vGlow).mul(gref).mul(float(0.12).add(z.mul(z).oneMinus().mul(0.38)))); });
      if (!near) If(pk.greaterThan(0.0), () => {   // between the pictures and the dome (a growing far plant)
        const aD = select(alpha.lessThan(0.05), float(0.0), alpha).toVar(), a2 = mix(aD, aP, pk).toVar();
        Discard(a2.lessThan(0.02));
        outC.assign(outC.mul(aD).mul(pk.oneMinus()).add(cP.mul(aP).mul(pk)).div(a2)); alpha.assign(a2);
      });
      res.assign(vec4(outC.mul(V.T).add(V.In), alpha));
    });
    };
    if (near) dome();
    else If(pk.greaterThanEqual(0.999), () => { Discard(aP.lessThan(0.02)); res.assign(vec4(cP.mul(V.T).add(V.In), aP)); }).Else(dome);
    return res;
  })());
  return m;
}

// ---- The twig shrubs up close (shrubfield.js TwigShrubs: TWIG_VERT / TWIG_FRAG and TUFT_GLSL's tuft), one material for
// every species, age class and copy, as the client's. Their cast shadow (one tap at the crown's sunward surface) is taken
// per vertex, as the GLSL's (?shv=0: in the fragment at the vertex's point, as the port first did).
// tuftMap: the client's { value } holding its tuft picture (bakeTuft)
export function twigMaterial(field, tuftMap) {
  const U = field.uniforms, u = k => su(U[k]), G = groundLib(U), TB = fieldTable(U), treeAO = treeAOf(U, G);
  const m = new MeshBasicNodeMaterial(); m.side = THREE.DoubleSide; m.alphaToCoverage = true; m.name = 'gpu twigshrubs';
  m.setupPosition = () => positionLocal;
  const P0 = varyingProperty('vec4', 'vTwP0'), P1 = varyingProperty('vec4', 'vTwP1');   // uv, leaf, rnd | the sky's light, glow
  const vSunC = varyingProperty('vec3', 'vTwSunC'), vT = varyingProperty('vec3', 'vTwT'), vIn = varyingProperty('vec3', 'vTwIn'), vShP = varyingProperty('vec3', 'vTwShP');
  m.vertexNode = Fn(() => {
    const iP = attribute('iP', 'vec4'), iS = attribute('iS', 'vec4'), aT = attribute('aT', 'vec4'), aOff = attribute('aOff', 'vec3');
    const nrm0 = attribute('normal', 'vec3'), uv0 = attribute('uv', 'vec2');
    const twigBand = u('twigBand'), sunDir = u('sunDir');
    // the impostor's hand-over test (VERT), so each plant is drawn by exactly one of the two
    const away = distance(cameraPosition.xz, iP.xz).greaterThanEqual(mix(twigBand.x, twigBand.y, ph(iP.xz, 4))).toVar();
    const fk = int(iS.w.add(0.5)).toVar();
    const type = aT.x.toVar(), sc = iS.x.toVar(), H = iS.z.toVar();
    const leaf = type.greaterThan(2.5).toVar();
    const deco = select(leaf, step(TB.fhDeco.element(fk).w.oneMinus(), fract(aT.z.mul(7.31))), float(0.0)).toVar();
    const thin = leaf.and(aT.y.greaterThan(sc.mul(sc)).or(aT.z.greaterThanEqual(TB.fhLeaf.element(fk)).and(deco.lessThan(0.5)))).toVar();
    const c = cos(iP.w).toVar(), s = sin(iP.w).toVar();
    const lp = positionGeometry.mul(vec3(iS.y, 1.0, iS.y)).mul(sc).toVar();
    const rp = vec3(c.mul(lp.x).sub(s.mul(lp.z)), lp.y, s.mul(lp.x).add(c.mul(lp.z))).toVar();
    const nrm = vec3(c.mul(nrm0.x).sub(s.mul(nrm0.z)), nrm0.y, s.mul(nrm0.x).add(c.mul(nrm0.z))).toVar();
    const Nf = nrm.toVar();
    If(leaf, () => {
      // the tuft's quad facing the eye, the shoot as seen as its up; its leaves' faces (aOff) turned to the eye (two-sided)
      const V = normalize(cameraPosition.sub(iP.xyz.add(rp))).toVar(), up2 = nrm.sub(V.mul(dot(nrm, V))).toVar();
      const l2 = dot(up2, up2).toVar();
      up2.assign(select(l2.greaterThan(1e-4), up2.mul(inverseSqrt(l2)), normalize(cross(V, select(abs(V.y).lessThan(0.9), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0))))));
      const side = cross(up2, V);
      rp.addAssign(side.mul(uv0.x).mul(0.5).add(up2.mul(uv0.y.sub(0.15))).mul(TB.tuft.element(fk)));
      Nf.assign(vec3(c.mul(aOff.x).sub(s.mul(aOff.z)), aOff.y, s.mul(aOff.x).add(c.mul(aOff.z))));
      Nf.assign(select(dot(Nf, V).lessThan(0.0), Nf.negate(), Nf));
    });
    // wind: the plant leans a few cm in gusts, its tufts flutter
    const hf = clamp(rp.y.div(max(H, 0.05)), 0.0, 1.3).toVar(), g = gust(iP.xz).toVar();
    const lean = windDir().mul(windStrength()).mul(g.mul(0.09).mul(H).mul(hf).mul(hf).add(select(leaf, sin(windTime().mul(7.0).add(aT.z.mul(40.0))).mul(0.012).mul(g), float(0.0))));
    rp.xz.addAssign(lean);
    const wp = iP.xyz.add(rp).toVar();
    // the crown as an ellipsoid: its centre, half extents, the point's place in it
    const Rc = vec3(H.mul(0.55).mul(iS.y), H.mul(0.5), H.mul(0.55).mul(iS.y)).toVar(), Cc = iP.xyz.add(vec3(0.0, H.mul(0.5), 0.0)).toVar();
    const qv = wp.sub(Cc).div(Rc).toVar(), r = length(qv).toVar(), nC = normalize(qv.div(Rc));
    const N = select(leaf, normalize(nC.add(vec3(0.0, 0.35, 0.0))), nrm).toVar();
    // the sun through the crown: the chord from the point to the crown's sunward surface, the record's porosity across a diameter
    const Ls = sunDir.div(Rc).toVar();
    const qa = dot(Ls, Ls).toVar(), qb = dot(qv, Ls).toVar(), qc = dot(qv, qv).sub(1.0).toVar();
    const tx = max(qb.negate().add(sqrt(max(qb.mul(qb).sub(qa.mul(qc)), 0.0))).div(qa), 0.0).toVar();
    const kd = log(max(TB.por.element(fk), 0.05)).negate().div(float(2.0).mul(max(dot(Rc, vec3(0.3333)), 0.05)));
    const trans = exp(kd.negate().mul(tx));
    const shP = wp.add(sunDir.mul(tx.add(0.15)));
    if (!SHV) vShP.assign(shP);
    const sf = dot(Nf, sunDir).toVar();
    const diff = select(leaf, select(sf.greaterThan(0.0), sf, sf.mul(-0.2)), float(0.25).add(max(dot(N, sunDir), 0.0).mul(0.75)));
    const guv = G.groundUv(iP.xyz);
    const occ = float(1.0).sub(clamp(texture(G.T.canopyMap, guv).level(0).r.mul(2.55), 0.0, 1.0).mul(0.35)).mul(treeAO(iP.xyz));
    const ao = mix(0.4, 1.0, smoothstep(0.15, 1.0, r)).mul(mix(0.65, 1.0, clamp(hf.mul(1.4), 0.0, 1.0)));
    const amb = mix(u('ambientGround'), u('ambientSky'), N.y.mul(0.5).add(0.5)).mul(occ).mul(ao);
    const alb = select(leaf, mix(TB.fhCol.element(fk).xyz.mul(mix(0.86, 1.14, fract(aT.z.mul(5.3)))), TB.fhDeco.element(fk).xyz, deco),
      select(type.lessThan(0.5), TB.twBark.element(fk).xyz, select(type.lessThan(1.5), TB.fhBark.element(fk).xyz, TB.twDead.element(fk).xyz))).toVar();
    const glow = u('glow'), gd = distance(iP.xz, glow.xy).toVar();
    const vGlow = TB.glowFh.element(fk).mul(glow.w).mul(pow(clamp(float(1.0).sub(gd.div(max(glow.z, 0.01))), 0.0, 1.0), 1.2))
      .mul(float(1.0).add(float(0.8).mul(smoothstep(0.0, glow.z.mul(0.15), gd).oneMinus()))).mul(select(leaf, float(1.0), float(0.3)));
    P1.assign(vec4(alb.mul(amb).mul(0.3183099), vGlow));
    vSunC.assign(SHV ? alb.mul(u('sunLight')).mul(cloudOnly(Cc).mul(csmShadow(null, shP, vec3(0.0), 0.0, 0.5, 0.0)).mul(trans).mul(diff).mul(0.3183099))
      : alb.mul(u('sunLight')).mul(cloudOnly(Cc).mul(trans).mul(diff).mul(0.3183099)));   // (?shv=0: times the cast shadow in the fragment)
    vIn.assign(atmosphereApply(vec3(0.0), wp, cameraPosition));
    vT.assign(atmoT(wp.sub(cameraPosition), cameraPosition.y));
    P0.assign(vec4(uv0, select(leaf, float(1.0), float(0.0)), aT.z));
    return select(away.or(thin), OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(wp, 1.0)));
  })();
  const tuftTex = st(tuftMap);
  m.outputNode = clientOutput(Fn(() => {
    const vUv = P0.xy, vLeaf = P0.z, vRnd = P0.w;
    // tuft(): the coverage sharpened to the pixel, the shade and the leaf's own sun; far off a solid oval of the leaves' cover
    // (taken for every fragment: a wood fragment selects 1 below, as the GLSL's branch would)
    const Pq = vec2(vUv.x.mul(0.5), vUv.y).toVar();
    const tq = vec2(Pq.x.add(0.5), Pq.y.oneMinus()).mul(0.98).add(0.01).add(vec2(floor(fract(vRnd.mul(3.71)).mul(2.0)), floor(fract(vRnd.mul(7.13)).mul(2.0)))).mul(0.5);
    const t = texture(tuftTex, tq).toVar();
    const px = max(length(fwidth(Pq)), 1e-4).toVar();
    const cov = clamp(t.r.sub(0.5).div(max(fwidth(t.r), 0.02)).add(0.5), 0.0, 1.0).toVar();
    const shade = t.g.div(max(t.r, 0.05)).toVar(), tilt = t.b.div(max(t.r, 0.05)).toVar();
    const blur = smoothstep(0.06, 0.16, px).toVar();
    const blob = clamp(float(0.27).sub(length(Pq.sub(vec2(0.0, 0.4)).mul(vec2(1.25, 0.9)))).div(px).add(0.5), 0.0, 1.0).toVar();
    If(blur.greaterThan(0.0).and(blob.greaterThan(cov)), () => { shade.assign(0.9); tilt.assign(TILT); });
    const ta = select(blur.lessThanEqual(0.0), cov, mix(cov, blob, blur));
    const isLeaf = vLeaf.greaterThan(0.5).toVar();
    const a = select(isLeaf, ta, float(1.0)).toVar(), sh = select(isLeaf, shade, float(1.0)), tl = select(isLeaf, tilt, float(1.0));
    Discard(isLeaf.and(a.lessThan(0.02)));
    const col = P1.xyz.add((SHV ? vSunC : vSunC.mul(csmShadow(null, vShP, vec3(0.0), 0.0, 0.5, 0.0))).mul(tl.div(TILT))).mul(sh).toVar();
    const vGlow = P1.w;
    If(vGlow.greaterThan(0.0), () => { col.addAssign(u('glowCol').mul(vGlow).mul(dot(u('sunLight').mul(0.5).add(u('ambientSky').mul(1.5)), vec3(0.3333))).mul(0.3183099).mul(0.25)); });
    return vec4(col.mul(vT).add(vIn), a);
  })());
  return m;
}

// ---- shadows.js's clump-field casters (CLUMP_VERT / CLUMP_FRAG) and the shrub field's contact AO (SHRUB_AO_VERT /
// SHRUB_AO_FRAG), handed to its Shadows through the nodeMaterials seam: clump(field, viewEye), shrubAO(field, viewEye).
// Only the shrub field's porosities are known here (clumpPor: a grass.js field's kinds, over 1.5, cast solid, as its GLSL
// without clumpPorGLSL). viewEye is the Shadows' own (read in the vertex stage only: a renderGroup uniform in a shadow pass's
// fragment stage costs GPU time, docs/webgpu-port.md).
const clumpPor = (kind, TB) => select(kind.lessThan(-0.5), TB.por.element(select(kind.lessThan(-0.5), int(kind.negate().sub(0.5)), int(0))),
  select(kind.lessThan(0.5), float(POR_CHAMISE), select(kind.lessThan(1.5), float(POR_MANZ), float(0.0))));
export function shrubShadowMaterials() {
  return {
    clump(field, viewEye) {
      const U = field.uniforms, u = k => su(U[k]), TB = field.clumpPorGLSL ? fieldTable(U) : null;
      const m = new NodeMaterial(); m.side = THREE.DoubleSide; m.colorWrite = false; m.name = 'gpu clump caster';
      m.setupPosition = () => positionLocal;
      const vQ = varyingProperty('vec2', 'vCQ'), vP = varyingProperty('vec4', 'vCP');
      m.vertexNode = Fn(() => {
        const iPos = attribute('iPos', 'vec4'), iVar = attribute('iVar', 'vec4'), kP = u('kParams'), band = u('band'), sunDir = u('sunDir'), eye = su(viewEye);
        const R0 = iPos.w, H0 = iVar.x, kind = iVar.z.toVar(), rank = iVar.w;
        const grass = kind.greaterThan(1.5).toVar();
        const d = distance(eye, iPos.xyz).toVar();
        const keep = clamp(kP.x.mul(kP.x).div(max(d.mul(d), 1.0)), kP.y, 1.0).toVar();
        const s = smoothstep(0.0, 0.05, keep.sub(rank)).mul(smoothstep(band.x, band.y, d)).mul(smoothstep(band.z, band.w, d).oneMinus()).toVar();
        const grow = inverseSqrt(keep).toVar();
        const H = select(grass, H0.mul(u('heightScale')), H0).mul(sqrt(grow)).mul(s).toVar(), R = R0.mul(grow).mul(s).toVar();
        const C = iPos.xyz.add(vec3(0.0, H.mul(0.5), 0.0)).toVar();
        const w = windDir().mul(windStrength()).mul(gust(iPos.xz)).mul(select(grass, float(0.35), float(0.06))).mul(H);
        C.assign(C.add(vec3(w.x, 0.0, w.y)));
        const right = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir).add(vec3(1e-4, 0.0, 0.0))).toVar(), up = cross(sunDir, right).toVar();
        const ce = up.y, se = sqrt(max(float(1.0).sub(ce.mul(ce)), 0.0));
        const ev = sqrt(H.mul(H).mul(0.25).mul(ce).mul(ce).add(R.mul(R).mul(se).mul(se))).toVar();
        vQ.assign(positionGeometry.xy);
        const por = (TB ? clumpPor(kind, TB) : float(0.0)).toVar();
        const Rc = vec3(R, H.mul(0.5), R).toVar();
        vP.assign(vec4(R.mul(0.9), ev.mul(0.9), select(por.greaterThan(0.0), log(por).negate().div(max(dot(Rc, vec3(0.3333)), 0.01)).div(max(length(sunDir.div(Rc)), 1e-3)), float(0.0)),
          fract(iVar.y.mul(0.6180339)).mul(977.0)));
        const p = C.add(right.mul(positionGeometry.x).mul(R).add(up.mul(positionGeometry.y).mul(ev)).mul(0.9));
        return select(s.lessThan(0.01), OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0)));
      })();
      m.fragmentNode = Fn(() => {
        const r2 = dot(vQ, vQ).toVar();
        Discard(r2.greaterThan(1.0));
        If(vP.z.greaterThan(0.0), () => {   // (vP.z: kd x the chord through the middle; the chord here is that x sqrt(1 - r2))
          const cc = uvec2(ivec2(floor(vQ.mul(vP.xy).div(0.1).add(vP.w))).add(65536)).toVar();
          const h = cc.x.mul(uint(KA)).bitXor(cc.y.mul(uint(KB))).toVar();
          h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(KC))); h.assign(h.bitXor(h.shiftRight(uint(13))));
          Discard(float(h).mul(INV32).lessThan(exp(vP.z.negate().mul(sqrt(float(1.0).sub(r2))))));
        });
        return vec4(1.0);
      })();
      return m;
    },
    shrubAO(field, viewEye) {
      const U = field.uniforms, TB = fieldTable(U), RING = +SHRUB_AO_RING.toFixed(5);
      const m = new NodeMaterial(); m.name = 'gpu shrub ao';
      m.setupPosition = () => positionLocal;
      m.transparent = true; m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation;   // (summed: core and ring)
      m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.depthTest = false; m.depthWrite = false;
      const vQ = varyingProperty('vec2', 'vAQ'), vS = varyingProperty('float', 'vAS');
      m.vertexNode = Fn(() => {
        const iPos = attribute('iPos', 'vec4'), iVar = attribute('iVar', 'vec4'), kP = su(U.kParams), eye = su(viewEye);
        const kind = iVar.z.toVar(), rank = iVar.w, por = clumpPor(kind, TB).toVar();
        const d = distance(eye, iPos.xyz).toVar(), keep = clamp(kP.x.mul(kP.x).div(max(d.mul(d), 1.0)), kP.y, 1.0).toVar();
        const R = iPos.w.mul(inverseSqrt(keep)).mul(+(1.75 / 2).toFixed(3)).mul(1.1).toVar();   // the visible crown (VIS_W), a little past it
        vQ.assign(positionGeometry.xy.mul(2.0)); vS.assign(por.oneMinus());
        const p = iPos.xyz.add(vec3(positionGeometry.x.mul(R).mul(2.0), 0.0, positionGeometry.y.negate().mul(R).mul(2.0)));
        return select(por.lessThanEqual(0.0).or(rank.greaterThan(keep)), OUTSIDE, cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0)));
      })();
      m.fragmentNode = Fn(() => {
        const d = length(vQ).toVar();
        Discard(d.greaterThan(2.0));
        return vec4(vS.mul(select(d.lessThan(1.0), pow(float(1.0).sub(d), 1.2), float(-RING))), 0.0, 0.0, 1.0);
      })();
      return m;
    },
  };
}

// The field on the page: its far mesh and near mesh on the node materials, its instance buffer static (the field sets
// needsUpdate when it refills it; r186.1's WebGPU path re-uploads a DynamicDrawUsage buffer on every render), and its
// twig shrubs (module 6, step 2): their close meshes on twigMaterial as TwigShrubs builds them (their instance attributes
// made static the same way), and their pictures baked by the client's own TwigShrubs.bake in bakeRenderer, a WebGLRenderer
// of the page's own (the far mesh's onBeforeRender, which hands the GL client's renderer to the bake, is set to nothing).
// Without a bakeRenderer the pictures are never baked (twBase stays -1) and the close meshes are hidden: the twig shrubs
// are domes past their hand-over and absent inside it, step 1's frame (as the harness sets the game with twigs off).
// The tuft picture is uploaded by both renderers (the bake samples it): its bytes are kept (releaseTexture's onUpdate off).
export function portShrubs(field, { bakeRenderer = null } = {}) {
  const far = shrubMaterial(field), near = shrubMaterial(field, { near: true });
  field.mesh.onBeforeRender = () => {};
  // The game draws the far plants before the twig shrubs' close meshes: three's WebGL renderer sorts opaque draws of one
  // renderOrder by program before depth, and the far mesh's material is made first. Three's WebGPU renderer sorts by depth
  // alone, which put the far mesh among the twig meshes. Its renderOrder between the near mesh's (-1) and theirs (0) gives
  // the game's order on the page (0.15 ms of the main pass at the densest sagebrush; docs/webgpu-port.md, "Task 1").
  field.mesh.renderOrder = -0.5;
  const T = field.twigs;
  let twig = null;
  if (T) {
    const tuft = T.material.uniforms.tuftMap;
    tuft.value.onUpdate = null;
    twig = twigMaterial(field, tuft);
    T.renderer = bakeRenderer;
  }
  const sync = () => {
    if (field.buf.usage !== THREE.StaticDrawUsage) field.buf.setUsage(THREE.StaticDrawUsage);
    if (field.mesh.material !== far) field.mesh.material = far;
    if (field.nearMesh && field.nearMesh.material !== near) field.nearMesh.material = near;
    if (T && !bakeRenderer) T.group.visible = false;
    if (T) for (const o of T.group.children) {
      if (o.material !== twig) o.material = twig;
      for (const k of ['iP', 'iS']) { const a = o.geometry.attributes[k]; if (a && a.usage !== THREE.StaticDrawUsage) a.setUsage(THREE.StaticDrawUsage); }
    }
  };
  sync();
  return { sync, far, near, twig };
}

// the field's instance records as the harness checks them: the count and a checksum of the records submitted
export function shrubSum(field) {
  const a = field.buf.array, n = field.n * 8; let t = 0;
  for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97));
  return { n: field.n, sum: t };
}
