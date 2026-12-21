import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, select, float, int, vec2, vec3, vec4, attribute, varyingProperty, positionGeometry, positionLocal, cameraPosition,
  cameraProjectionMatrix, cameraViewMatrix, texture, abs, max, min, clamp, mix, smoothstep, step, floor, fract, sqrt, inverseSqrt, pow,
  sin, cos, atan, dot, cross, length, normalize, distance, exp, log2, mod, dFdx,
} from 'three/tsl';
import { dFdy } from './flipy.js';
import { IMP, CARD_RK, CARD_HK, TUFT_MIN, DEAD_SIZE_EXP } from '../grass.js';
import { su, Table } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { gust, windDir, windStrength } from './wind.js';
import { groundLib } from './terrain.js';
import { ditherN } from './vegetation.js';

// grass.js's cards on the WebGPU page (docs/webgpu-port.md, module 7, part 4): IMP_VERT / IMP_FRAG (with COMMON_VERT's and
// SHADE_VERT's functions the cards call: h11, vnoise, offscreen, tiltCS / tilt, yawRot, groundMatch, skyOcc, plantCure,
// tuftDead, tuftLight) on the client's own three card fields (grass.tufts, grass.clumps, grass.stalks: ClumpFields with
// grass's shader, their placement, density LOD, hand-overs and uniform objects the client's). The atlas they read is the
// one part 3 bakes on the page (grass.atlas: the GL client's memory order on WebGPU, the uv the GLSL's on both backends).
// In the GLSL's order of operations, its early return for a culled or faded plant an If about the rest (so the shading
// work is skipped as there). The cast shadow is SHADE_VERT's cloudShadow per vertex, as the GLSL's (gpu/shadows.js
// anyStage). The GLSL's 18 varyings (41 floats) are packed by hand into ten vec4s and a float (WebGPU takes 16 vertex
// outputs; every value but vQ is constant over a plant's quad, so the packing changes nothing).

const G_LUMA = vec3(0.299, 0.587, 0.114);
const OUTSIDE = vec4(0.0, 0.0, 2.0, 1.0);
const f5 = x => +x.toFixed(5), f6 = x => +x.toFixed(6);
const R_K = f5(1 / CARD_RK), H_K = f5(1 / CARD_HK), YAW_K = f6(2 * Math.PI / 0.999), EL_MAX = f5(IMP.EL_STEP * (IMP.EL - 1)), EL_STEP = f5(IMP.EL_STEP);
const AZ_K = f6(Math.PI / 4), MARGIN = f5(IMP.MARGIN), TXI = f6(1 / IMP.TX), TYI = f6(1 / IMP.TY), T_MIN = +TUFT_MIN.toFixed(2), DEAD_EXP = +DEAD_SIZE_EXP.toFixed(2);

// ---- COMMON_VERT's and SP_CURE_GLSL's functions
export const h11 = n => fract(sin(n).mul(43758.5453123));
const h21 = p => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
export const vnoise = p => {
  const i = floor(p).toVar(), f0 = fract(p).toVar(), f = f0.mul(f0).mul(float(3.0).sub(f0.mul(2.0))).toVar();
  return mix(mix(h21(i), h21(i.add(vec2(1, 0))), f.x), mix(h21(i.add(vec2(0, 1))), h21(i.add(vec2(1, 1))), f.x), f.y);
};
// the instance's bounding sphere (radius r about a point r above the root) outside the view
export const offscreen = (root, r) => {
  const c = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(root.add(vec3(0.0, r, 0.0)), 1.0))).toVar();
  const m = r.mul(2.0).mul(max(cameraProjectionMatrix.element(0).x, cameraProjectionMatrix.element(1).y)).toVar();
  return c.w.lessThan(r.negate()).or(abs(c.x).greaterThan(c.w.add(m))).or(abs(c.y).greaterThan(c.w.add(m)));
};
export const yawRot = (v, a) => { const c = cos(a).toVar(), s = sin(a).toVar(); return vec2(c.mul(v.x).add(s.mul(v.y)), s.negate().mul(v.x).add(c.mul(v.y))); };
export const tiltCS = (root, tiltOn) => {
  const r = root.sub(cameraPosition).toVar(), hd = length(r.xz);
  const a = clamp(atan(r.y.negate(), hd).mul(0.5), 0.0, 0.45).mul(tiltOn).toVar();
  return vec2(cos(a), sin(a));
};
export const tilt = (v0, root, cs) => {
  const v = vec3(v0).toVar();
  const away = normalize(root.xz.sub(cameraPosition.xz).add(vec2(1e-4, 0.0))).toVar();
  const along = dot(v.xz, away).toVar(), na = along.mul(cs.x).add(v.y.mul(cs.y));
  v.xz.addAssign(away.mul(na.sub(along))); v.y.assign(v.y.mul(cs.x).sub(along.mul(cs.y)));
  return v;
};

// grass's per-species uniform arrays (GS_MAX each, the tile's set) in one Table per uniforms object (shared.js)
const tables = new WeakMap();
export function grassTable(U) {
  let t = tables.get(U.spCure);
  if (!t) {
    const T = new Table();
    t = { spCure: T.add(U.spCure, 'vec4') };
    for (const k of ['spRoot', 'spTip', 'spHead', 'spAwn', 'spDRoot', 'spDTip', 'spDHead', 'spDAwn']) t[k] = T.add(U[k], 'vec4');
    t.spHeads = T.add(U.spHeads, 'float'); t.spLeaf = T.add(U.spLeaf, 'float');
    tables.set(U.spCure, t);
  }
  return t;
}
export const plantCure = (TB, sp, seed) => {
  const c = TB.spCure.element(sp).toVar(), uu = h11(seed.mul(61.7).add(0.29)).mul(2.0).sub(1.0).toVar();
  return select(uu.lessThan(0.0), mix(c.x, c.y, uu.negate()), mix(c.x, c.z, uu));
};
export const tuftDead = (TB, tuftVol, sp, sxz, seed) => {
  const w = TB.spCure.element(sp).w.toVar();
  const ratio = select(w.greaterThan(0.0), clamp(sxz.div(w), 0.3, 3.0), float(1.0));
  return clamp(tuftVol.w.mul(pow(ratio, DEAD_EXP)).mul(float(0.6).add(h11(seed.mul(13.9).add(0.61)).mul(0.8))), 0.0, 0.9);
};
// SHADE_VERT's tuft as a porous volume: the path out of the envelope along d, and the sun's (x) and sky's (y) shares at p
const tuftPath = (tuftVol, p, d) => {
  const R = tuftVol.x, a = dot(d.xz, d.xz).toVar(), b = dot(p.xz, d.xz).toVar(), c = dot(p.xz, p.xz).sub(R.mul(R)).toVar();
  const lh = select(c.greaterThanEqual(0.0), float(0.0), select(a.greaterThan(1e-6), b.negate().add(sqrt(max(b.mul(b).sub(a.mul(c)), 0.0))).div(a), float(1e3)));
  const lt = select(d.y.greaterThan(1e-3), max(tuftVol.y.sub(p.y), 0.0).div(d.y), float(1e3));
  return min(lh, lt);
};
export const tuftLight = (tuftVol, sunDir, p0, sx, sy) => {
  const p = vec3(p0).toVar();
  const sd = normalize(vec3(sunDir.x.div(sx), sunDir.y.div(sy), sunDir.z.div(sx))).toVar();
  const k = tuftVol.z, ds = max(tuftVol.x.sub(length(p.xz)), 0.0), dt = max(tuftVol.y.sub(p.y), 0.0);
  return vec2(exp(k.negate().mul(tuftPath(tuftVol, p, sd))), float(0.5).mul(exp(k.negate().mul(ds)).add(exp(k.negate().mul(dt)))));
};
// groundMatch (COMMON_VERT): the plant's colour factor tied to the ground under its root; its two early returns as Ifs
export const groundMatch = (G, u, c, type, root, m) => {
  const r = vec3(c).toVar();
  If(u('matchOn').greaterThanEqual(0.5), () => {
    const ga = G.groundAlbedo(root, float(1.0)), g = ga.c.toVar(), gw = ga.w;
    const on = smoothstep(0.05, 0.4, gw.r.add(gw.g.mul(0.5))).toVar();
    If(on.greaterThanEqual(0.01), () => {
      const guv = G.groundUv(root).toVar();
      const gr = G.groundRefl(G.groundRecolour(texture(G.T.map, guv).level(8.0).rgb, gw, guv, G.groundPave(guv, float(8.0)))).toVar();
      const local = r.mul(clamp(g.div(max(gr, vec3(1e-3))), vec3(0.75), vec3(1.3))).toVar();
      const mean = select(type.greaterThan(0.5), mix(u('bRoot'), u('bTip'), 0.6), mix(u('aRoot'), u('aTip'), 0.6)).toVar();
      const ml = dot(mean, G_LUMA).toVar(), gl = dot(g, G_LUMA).toVar();
      g.mulAssign(clamp(gl, ml.mul(0.6), ml.mul(1.5)).div(max(gl, 1e-4)));
      const far = r.div(max(mean, vec3(1e-3))).mul(g).mul(u('groundK')).toVar();
      If(type.greaterThan(0.5), () => { far.mulAssign(mix(vec3(0.9, 0.93, 0.95), vec3(0.77, 0.82, 0.82), u('dry'))); });
      r.assign(mix(r, mix(local, far, m), on));
    });
  });
  return r;
};
export const skyOcc = (G, root) => G.groundSkyOcclusion(G.groundUv(root)).mul(G.groundContactAO(root));

// IMP_VERT / IMP_FRAG on one card field (field: a ClumpField with grass's shader; atlas: grass.atlas.texture)
export function cardMaterial(field, atlas) {
  const U = field.uniforms, u = k => su(U[k]), G = groundLib(U), TB = grassTable(U);
  const m = new MeshBasicNodeMaterial(); m.alphaToCoverage = true; m.name = 'gpu grass cards ' + field.mesh.name;
  m.setupPosition = () => positionLocal;   // (no three instancing: the records are read as attributes)
  const vp = (t, n) => varyingProperty(t, n);
  const V0 = vp('vec4', 'vCd0'), V1 = vp('vec4', 'vCd1'), V2 = vp('vec4', 'vCd2'), V3 = vp('vec4', 'vCd3'), V4 = vp('vec4', 'vCd4'), V5 = vp('vec4', 'vCd5');
  const V6 = vp('vec4', 'vCd6'), V7 = vp('vec4', 'vCd7'), V8 = vp('vec4', 'vCd8'), V9 = vp('vec4', 'vCd9'), V10 = vp('float', 'vCd10');
  // vQ vSV | vTile | vF vWe | vFth vDiff | vSun vFade | vAmbG vSp | vAmbS vDc | vT vDead | vIn vBack.x | vTL | vBack.y
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), iVar = attribute('iVar', 'vec4');
    const heightScale = u('heightScale'), tuftVol = u('tuftVol'), tuftHand = u('tuftHand'), impKind = u('impKind'), sunDir = u('sunDir'), tiltOn = u('tiltOn');
    const R = iPos.w.mul(R_K).toVar(), H = iVar.x.mul(H_K).toVar(), seed = iVar.y.toVar(), rank = iVar.w.toVar(), yaw = fract(iVar.z).mul(YAW_K).toVar();
    const vSp = floor(iVar.z.div(8.0).add(0.001)).toVar();   // the species: kind + 8 species in the integer part
    const d = distance(cameraPosition, iPos.xyz).toVar();
    const kP = u('kParams');
    const keep = clamp(kP.x.mul(kP.x).div(max(d.mul(d), 1.0)), kP.y, 1.0).toVar();
    const band = vec4(u('cardBand')).toVar(), bw = float(u('bandW')).toVar();
    If(impKind.x.lessThan(0.5).and(tuftHand.y.greaterThan(0.0)), () => {   // a tuft's own hand-over (TUFT)
      const hs = clamp(iPos.w.mul(tuftHand.y), T_MIN, 1.0).toVar(); band.xy.mulAssign(hs); bw.mulAssign(hs);
    });
    const din = mix(band.x, band.y, h11(seed.mul(517.3).add(0.37))).toVar(), dout = mix(band.z, band.w, h11(seed.mul(91.3).add(0.71))).toVar();
    const wo = max(band.w.sub(band.z).mul(0.12), 0.4).toVar();
    const s = clamp(keep.sub(rank).div(0.05), 0.0, 1.0).mul(smoothstep(din.sub(bw), din.add(bw), d)).mul(smoothstep(dout.sub(wo), dout.add(wo), d).oneMinus()).toVar();
    const grow = inverseSqrt(keep).toVar();
    const spI = int(vSp.add(0.5)).toVar();
    const vDc = plantCure(TB, spI, seed).sub(TB.spCure.element(spI).x).toVar(), vDead = float(-1.0).toVar(), vTL = vec4(1.0).toVar();
    If(impKind.x.lessThan(0.5).and(tuftVol.z.greaterThan(0.0)), () => {
      // a tuft's card: the light on the leaves the eye meets, half a free path in from the envelope on the camera's side,
      // low (a quarter up) and high (0.8 up)
      const tuftBox = u('tuftBox'), sx = R.div(tuftBox.x).toVar(), sy = H.div(tuftBox.y).toVar();
      vDead.assign(tuftDead(TB, tuftVol, spI, sx, seed));
      const vh = normalize(cameraPosition.xz.sub(iPos.xz).add(vec2(1e-4, 0.0))).toVar();
      const rr = tuftVol.x.sub(min(float(0.5).div(tuftVol.z), tuftVol.x)).toVar();
      const ax = sx.mul(mix(0.8, 1.0, heightScale)).toVar(), ay = sy.mul(heightScale).toVar();
      const lo = tuftLight(tuftVol, sunDir, vec3(vh.x.mul(rr), tuftVol.y.mul(0.25), vh.y.mul(rr)), ax, ay).toVar();
      const hi = tuftLight(tuftVol, sunDir, vec3(vh.x.mul(rr), tuftVol.y.mul(0.8), vh.y.mul(rr)), ax, ay).toVar();
      vTL.assign(vec4(lo.x, hi.x, lo.y, hi.y));
    });
    R.mulAssign(mix(0.8, 1.0, heightScale).mul(grow)); H.mulAssign(heightScale.mul(sqrt(grow)));
    const pos = vec4(OUTSIDE).toVar();
    If(s.lessThan(0.01).or(offscreen(iPos.xyz, max(R, H).mul(0.6))).not(), () => {
      const cs = tiltCS(iPos.xyz, tiltOn).toVar();
      const C = iPos.xyz.add(tilt(vec3(0.0, H.mul(0.5), 0.0), iPos.xyz, cs)).toVar();
      const toC = cameraPosition.sub(C).toVar(), dC = max(length(toC), 1e-3).toVar(), V = toC.div(dC).toVar();
      const right = normalize(cross(vec3(0.0, 1.0, 0.0), V).add(vec3(1e-4, 0.0, 0.0))).toVar(), up = cross(V, right).toVar();
      const r = iPos.xyz.sub(cameraPosition).toVar();
      const e = atan(r.y.negate(), length(r.xz)).toVar(), ee = clamp(e.sub(clamp(e.mul(0.5), 0.0, 0.45).mul(tiltOn)), 0.0, EL_MAX).toVar();
      const hh = H.mul(0.5).mul(cos(ee)).add(R.mul(sin(ee))).toVar();
      const rf = ee.div(EL_STEP).toVar(), r0 = min(floor(rf), IMP.EL - 2).toVar(), e0 = r0.mul(EL_STEP).toVar(), e1 = e0.add(EL_STEP).toVar();
      const vSV = vec2(hh.div(H.mul(0.5).mul(cos(e0)).add(R.mul(sin(e0)))), hh.div(H.mul(0.5).mul(cos(e1)).add(R.mul(sin(e1))))).mul(MARGIN);
      const vl = yawRot(cameraPosition.xz.sub(iPos.xz), yaw.negate()).toVar();
      const af = mod(atan(vl.y, vl.x).div(AZ_K).add(8.0), 8.0).toVar(), c0 = min(floor(af), 7.0).toVar(), v = step(0.5, seed).mul(8.0);
      V1.assign(vec4(v.add(c0), v.add(mod(c0.add(1.0), 8.0)), impKind.x.mul(IMP.EL).add(r0), af.sub(c0)));
      const q = positionGeometry.xy;
      V0.assign(vec4(q, vSV));
      const pull = min(R.add(0.3), dC.mul(0.5)).toVar();
      const p = C.add(V.mul(pull)).add(right.mul(q.x).mul(R).add(up.mul(q.y).mul(hh)).mul(dC.sub(pull).div(dC))).toVar();
      const tq = float(0.5).add(q.y.mul(0.5)).toVar();
      p.xz.addAssign(windDir().mul(windStrength()).mul(gust(iPos.xz)).mul(tq).mul(tq).mul(H));
      // colour: grassAlbedo's per-clump and field variation, and groundMatch (linear in the colour, so a factor) at this distance
      const type = impKind.y, v1 = h11(seed.mul(7.7).add(0.1)), v2 = h11(seed.mul(3.3).add(1.0));
      const F = mix(vec3(0.94, 1.02, 1.05), vec3(1.06, 0.99, 0.88), v1).mul(float(0.86).add(v2.mul(0.26))).toVar();
      F.mulAssign(mix(vec3(0.95, 1.03, 1.0), vec3(1.06, 0.98, 0.9), vnoise(iPos.xz.mul(0.05))).mul(float(0.92).add(vnoise(iPos.xz.mul(0.13).add(7.0)).mul(0.16))));
      const mm = smoothstep(12.0, 45.0, d).toVar();
      const Gm = groundMatch(G, u, vec3(1.0), type, iPos.xyz, mm).toVar();
      V2.assign(vec4(F.mul(Gm), rf.sub(r0)));
      // light: grassShade's terms, the blades' normals as the mean of a clump of upright blades turned to the camera
      const sunUp = smoothstep(-0.03, 0.08, sunDir.y);
      const Nb = normalize(vec3(V.x, 0.0, V.z).add(vec3(1e-4, 0.0, 0.0))).toVar();
      V3.assign(vec4(F.mul(mix(Gm, vec3(dot(Gm, G_LUMA)), mm)), max(dot(normalize(Nb.add(vec3(0.0, 1.0, 0.0))), sunDir), 0.0)));
      // vSun = sunLight * cloudShadow(C), the compare per vertex as the GLSL's
      V4.assign(vec4(u('sunLight').mul(cloudOnly(C).mul(csmShadow(null, C, vec3(0.0), 0.0, 2.0, 0.0))), s));
      const back = vec2(max(dot(Nb, sunDir).negate(), 0.0).mul(0.3), pow(max(dot(V.negate(), sunDir), 0.0), 5.0).mul(0.55)).mul(sunUp).toVar();
      const occ = skyOcc(G, iPos.xyz).toVar();
      V5.assign(vec4(u('ambientGround').mul(occ), vSp)); V6.assign(vec4(u('ambientSky').mul(occ), vDc));
      const In = atmosphereApply(vec3(0.0), C, cameraPosition).toVar();
      V7.assign(vec4(atmosphereApply(vec3(1.0), C, cameraPosition).sub(In), vDead)); V8.assign(vec4(In, back.x)); V9.assign(vTL); V10.assign(back.y);
      pos.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0)));
    });
    return pos;
  })();

  const tap = (col, row, uv0) => texture(atlas, vec2(col, row).add(clamp(uv0, 0.0, 1.0)).mul(vec2(TXI, TYI)));
  m.outputNode = clientOutput(Fn(() => {
    const vQ = V0.xy, vSV = V0.zw, vTile = V1, vF = V2.xyz, vWe = V2.w, vFth = V3.xyz, vDiff = V3.w, vSun = V4.xyz, vFade = V4.w;
    const vAmbG = V5.xyz, vSp = V5.w, vAmbS = V6.xyz, vDc = V6.w, vT = V7.xyz, vDead = V7.w, vIn = V8.xyz, vBack = vec2(V8.w, V10), vTL = V9;
    // distance fades: the screen-space dither the tree tiers use
    Discard(vFade.lessThan(0.995).and(ditherN().greaterThanEqual(vFade)));
    const c0 = floor(vTile.x.add(0.5)).toVar(), c1 = floor(vTile.y.add(0.5)).toVar(), r0 = floor(vTile.z.add(0.5)).toVar();
    const wa = clamp(vTile.w, 0.0, 1.0).toVar(), we = clamp(vWe, 0.0, 1.0).toVar();
    const uu = float(0.5).add(vQ.x.mul(0.5).mul(MARGIN)).toVar();
    const uv0 = vec2(uu, float(0.5).add(vQ.y.mul(0.5).mul(vSV.x))).toVar(), uv1 = vec2(uu, float(0.5).add(vQ.y.mul(0.5).mul(vSV.y))).toVar();
    const g = mix(mix(tap(c0, r0, uv0), tap(c1, r0, uv0), wa), mix(tap(c0, r0.add(1.0), uv1), tap(c1, r0.add(1.0), uv1), wa), we).toVar();
    // coverage built up with the minification (none at the hand-over distances, where the card shows its texels 1:1)
    const tx = vec2(uu, uv0.y).mul(IMP.T).toVar();
    const mip = log2(max(max(length(dFdx(tx)), length(dFdy(tx))), 1.0));
    const cov = float(1.0).sub(pow(float(1.0).sub(clamp(g.g, 0.0, 1.0)), float(1.0).add(clamp(mip.sub(0.7), 0.0, 3.0).mul(2.0)))).toVar();
    Discard(cov.lessThan(0.04));
    const gc = max(g.g, 1e-4).toVar(), t = clamp(g.b.div(gc), 0.0, 1.0).toVar(), part = clamp(g.a.div(gc).mul(3.0), 0.0, 3.0).toVar(), th = clamp(g.r.div(gc), 0.0, 1.0).toVar();
    const sp = int(vSp.add(0.5)).toVar();   // the plant's species palette at its own curing (vDc)
    const root = TB.spRoot.element(sp).xyz.add(TB.spDRoot.element(sp).xyz.mul(vDc)).toVar(), tip = TB.spTip.element(sp).xyz.add(TB.spDTip.element(sp).xyz.mul(vDc)).toVar();
    const head = TB.spHead.element(sp).xyz.add(TB.spDHead.element(sp).xyz.mul(vDc)).toVar(), awn = TB.spAwn.element(sp).xyz.add(TB.spDAwn.element(sp).xyz.mul(vDc)).toVar();
    const tuft = vDead.greaterThanEqual(0.0).toVar(), thatchCol = u('thatchCol');
    const leafC = vec3(0.0).toVar();
    If(tuft, () => {   // as grassAlbedo's tuft: no shaded root; the atlas's r the leaves' age rank, below the dead share a dead leaf
      const straw = tip.add(float(1.0).sub(TB.spCure.element(sp).x).sub(vDc).mul(TB.spDTip.element(sp).xyz)).toVar();
      root.assign(mix(tip, straw, 0.3));
      th.assign(smoothstep(vDead.sub(0.04), vDead.add(0.04), th).oneMinus());
      leafC.assign(mix(mix(tip, straw, smoothstep(0.0, 0.35, t).oneMinus().mul(0.25)).mul(vF), thatchCol.mul(mix(0.8, 1.0, t)).mul(vFth), th));
    }).Else(() => { leafC.assign(mix(mix(root, tip, smoothstep(0.0, 0.9, t)).mul(vF), thatchCol.mul(mix(0.75, 1.05, t)).mul(vFth), th)); });
    const culmC = mix(root, mix(tip, head, 0.6), smoothstep(0.1, 1.0, t)).mul(vF).toVar();
    const c = select(part.lessThan(1.0), mix(leafC, culmC, part), select(part.lessThan(2.0), mix(culmC, head.mul(vF), part.sub(1.0)), mix(head, awn, part.sub(2.0)).mul(vF))).toVar();
    c.assign(mix(c, vec3(0.7, 0.73, 0.78), u('wxGround').z.mul(mix(1.0, 0.55, t))));   // lying snow, as grassShade
    const glow = mix(1.0, 1.6, clamp(part.sub(1.0), 0.0, 1.0));
    const trans = c.mul(normalize(c.add(1e-4))).mul(1.7);
    const sT = select(tuft, mix(vTL.x, vTL.y, t), mix(0.45, 1.0, t)).toVar();
    const amb = select(tuft, mix(vAmbG, vAmbS, float(0.4).add(t.mul(0.5))).mul(mix(vTL.z, vTL.w, t)),
      mix(vAmbG, vAmbS, float(0.3).add(t.mul(0.6))).mul(mix(0.35, 1.0, smoothstep(0.0, 0.7, t))));
    const col = c.mul(vSun.mul(vDiff).mul(sT).add(amb)).add(trans.mul(vSun).mul(vBack.x.add(vBack.y.mul(t))).mul(glow).mul(select(tuft, sT, float(1.0)))).mul(0.3183099).toVar();
    // a tuft's cuticle sheen (tuftShade), at its mean over leaves at all angles
    If(tuft, () => { col.addAssign(vAmbS.mul(mix(vTL.z, vTL.w, t)).add(vSun.mul(sT).mul(0.14)).mul(0.06).mul(0.3183099)); });
    return vec4(col.mul(vT).add(vIn), cov);   // coverage drives alpha to coverage
  })());
  return m;
}

// the three card fields on the page: their node materials, their instance buffers static (each field sets needsUpdate when
// it refills: r186.1's WebGPU path re-uploads a DynamicDrawUsage buffer on every render)
export function portCards(grass) {
  const fields = [grass.tufts, grass.clumps, grass.stalks], mats = fields.map(f => cardMaterial(f, grass.atlas.texture));
  const sync = () => fields.forEach((f, i) => {
    if (f.buf.usage !== THREE.StaticDrawUsage) f.buf.setUsage(THREE.StaticDrawUsage);
    if (!f.mesh.material.isNodeMaterial) f.mesh.material = mats[i];   // (the harness may swap in another node material)
  });
  sync();
  return { sync, fields, mats };
}
