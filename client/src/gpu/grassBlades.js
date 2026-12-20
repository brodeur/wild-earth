import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Loop, Break, select, float, int, vec2, vec3, vec4, attribute, varyingProperty, positionGeometry, positionLocal, cameraPosition,
  cameraProjectionMatrix, cameraViewMatrix, abs, max, min, clamp, mix, smoothstep, step, floor, sin, cos, dot, normalize, distance, pow, sqrt,
  inverseSqrt, mod,
} from 'three/tsl';
import { TUFT_MIN, TUFT_W } from '../grass.js';
import { su, Table } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { gust, windDir, windStrength, windTime } from './wind.js';
import { groundLib } from './terrain.js';
import { h11, vnoise, offscreen, yawRot, tiltCS, tilt, grassTable, plantCure, tuftDead, tuftLight, groundMatch, skyOcc } from './grassCards.js';

// grass.js's blade tiers on the WebGPU page (docs/webgpu-port.md, module 7, part 5): NEAR_VERT (the near, close and ground
// tiers and the plants handing over to cards: the client's seven blade sets, one program) and BODY_VERT (the body tier's
// two sets about a small body), each with NEAR_FRAG, on the client's own sets (their placement pools, blocks, culls and
// uniform objects the client's). Everything is per vertex as the GLSL's (grassAlbedo, groundMatch, grassShade or
// tuftShade, the cast shadow by gpu/shadows.js's per-vertex tap, the air); one colour reaches the fragment. The GLSL's
// early return for a culled blade an If about the rest.

const G_LUMA = vec3(0.299, 0.587, 0.114);
const OUTSIDE = vec4(0.0, 0.0, 2.0, 1.0);
const T_MIN = +TUFT_MIN.toFixed(2), T_W = +TUFT_W.toFixed(1);
// the camera's right in the world (the GLSL's vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]))
const camRight = () => vec3(cameraViewMatrix.element(0).x, cameraViewMatrix.element(1).x, cameraViewMatrix.element(2).x);
const cloudShadow = p => cloudOnly(p).mul(csmShadow(null, p, vec3(0.0), 0.0, 2.0, 0.0));

// COMMON_VERT's inDig: the Dig game's holes (groundUniforms.digCuts, digCutN)
const digTables = new WeakMap();
function inDig(U, p) {
  let t = digTables.get(U.digCuts);
  if (!t) { const T = new Table(); t = T.add(U.digCuts, 'vec4'); digTables.set(U.digCuts, t); }
  const n = su(U.digCutN, 'int'), r = float(0.0).toVar();
  Loop(8, ({ i }) => {
    If(i.greaterThanEqual(n), () => { Break(); });
    const c = t.element(i).toVar(), dc = p.xz.sub(c.xy).toVar(), rr = c.z.add(0.04);
    If(dot(dc, dc).lessThan(rr.mul(rr)), () => { r.assign(1.0); Break(); });
  });
  return r.greaterThan(0.5);
}

// COMMON_VERT's grassAlbedo (dead < 0: not a tuft)
function grassAlbedo(TB, u, sp, t, part, br, seed, wxz, dead) {
  const dc = plantCure(TB, sp, seed).sub(TB.spCure.element(sp).x).toVar();
  const root = TB.spRoot.element(sp).xyz.add(TB.spDRoot.element(sp).xyz.mul(dc)).toVar(), tip = TB.spTip.element(sp).xyz.add(TB.spDTip.element(sp).xyz.mul(dc)).toVar();
  const head = TB.spHead.element(sp).xyz.add(TB.spDHead.element(sp).xyz.mul(dc)).toVar(), awn = TB.spAwn.element(sp).xyz.add(TB.spDAwn.element(sp).xyz.mul(dc)).toVar();
  const thatchCol = u('thatchCol'), c = vec3(0.0).toVar();
  If(dead.greaterThanEqual(0.0), () => {
    const straw = tip.add(float(1.0).sub(TB.spCure.element(sp).x).sub(dc).mul(TB.spDTip.element(sp).xyz)).toVar();
    root.assign(mix(tip, straw, 0.3));
    If(part.lessThan(0.5), () => {
      If(br.lessThan(dead), () => { c.assign(thatchCol.mul(mix(0.8, 1.0, t)).mul(float(0.88).add(h11(br.mul(37.1).add(seed.mul(5.3))).mul(0.24)))); })
        .Else(() => { c.assign(mix(tip, straw, smoothstep(0.0, 0.35, t).oneMinus().mul(0.25)).mul(float(0.9).add(h11(br.mul(91.7).add(seed.mul(13.1))).mul(0.2)))); });
    }).ElseIf(part.lessThan(1.5), () => { c.assign(mix(root, mix(tip, head, 0.6), smoothstep(0.1, 1.0, t))); })
      .Else(() => { c.assign(select(part.lessThan(2.5), head, awn)); });
  }).ElseIf(part.lessThan(0.5), () => {
    c.assign(mix(root, tip, smoothstep(0.0, 0.9, t)));
    If(h11(br.mul(17.3).add(seed.mul(3.7))).lessThan(u('thatch')), () => { c.assign(thatchCol.mul(mix(0.75, 1.05, t))); })
      .Else(() => { c.mulAssign(float(0.88).add(h11(br.mul(91.7).add(seed.mul(13.1))).mul(0.24))); });
  }).ElseIf(part.lessThan(1.5), () => { c.assign(mix(root, mix(tip, head, 0.6), smoothstep(0.1, 1.0, t))); })
    .Else(() => { c.assign(select(part.lessThan(2.5), head, awn)); });
  const v1 = h11(seed.mul(7.7).add(0.1)), v2 = h11(seed.mul(3.3).add(1.0));
  c.mulAssign(mix(vec3(0.94, 1.02, 1.05), vec3(1.06, 0.99, 0.88), v1).mul(float(0.86).add(v2.mul(0.26))));
  c.mulAssign(mix(vec3(0.95, 1.03, 1.0), vec3(1.06, 0.98, 0.9), vnoise(wxz.mul(0.05))).mul(float(0.92).add(vnoise(wxz.mul(0.13).add(7.0)).mul(0.16))));
  return c;
}

// SHADE_VERT's grassShade and tuftShade
function grassShade(u, albedo0, N0, posW, t, ao, glow) {
  const sunDir = u('sunDir'), sunLight = u('sunLight');
  const albedo = mix(albedo0, vec3(0.7, 0.73, 0.78), u('wxGround').z.mul(mix(1.0, 0.55, t))).toVar();
  const V = normalize(cameraPosition.sub(posW)).toVar(), N = normalize(N0).toVar();
  If(dot(N, V).lessThan(0.0), () => { N.assign(N.negate()); });
  const Nl = normalize(N.add(vec3(0.0, 1.0, 0.0)));
  const sh = cloudShadow(posW).toVar(), sunUp = smoothstep(-0.03, 0.08, sunDir.y);
  const diff = max(dot(Nl, sunDir), 0.0).mul(mix(0.45, 1.0, t));
  const back = max(dot(N, sunDir).negate(), 0.0).mul(0.3).add(pow(max(dot(V.negate(), sunDir), 0.0), 5.0).mul(0.55).mul(t)).mul(glow).mul(sunUp);
  const trans = albedo.mul(normalize(albedo.add(1e-4))).mul(1.7);
  const amb = mix(u('ambientGround'), u('ambientSky'), float(0.3).add(t.mul(0.6))).mul(ao);
  const c = albedo.mul(sunLight.mul(diff).mul(sh).add(amb)).add(trans.mul(sunLight).mul(back).mul(sh)).mul(0.3183099);
  return atmosphereApply(c, posW, cameraPosition);
}
function tuftShade(u, albedo0, N0, posW, T, h, ao, glow) {
  const sunDir = u('sunDir'), sunLight = u('sunLight');
  const albedo = mix(albedo0, vec3(0.7, 0.73, 0.78), u('wxGround').z.mul(mix(1.0, 0.55, h))).toVar();
  const V = normalize(cameraPosition.sub(posW)).toVar(), N = normalize(N0).toVar();
  If(dot(N, V).lessThan(0.0), () => { N.assign(N.negate()); });
  const Nl = normalize(N.add(vec3(0.0, 1.0, 0.0)));
  const sh = cloudShadow(posW).mul(T.x).toVar(), sunUp = smoothstep(-0.03, 0.08, sunDir.y);
  const diff = max(dot(Nl, sunDir), 0.0);
  const back = max(dot(N, sunDir).negate(), 0.0).mul(0.3).add(pow(max(dot(V.negate(), sunDir), 0.0), 5.0).mul(0.55)).mul(glow).mul(sunUp);
  const trans = albedo.mul(normalize(albedo.add(1e-4))).mul(1.7);
  const amb = mix(u('ambientGround'), u('ambientSky'), float(0.4).add(h.mul(0.5))).mul(ao).mul(T.y);
  const F = float(0.04).add(pow(float(1.0).sub(abs(dot(N, V))), 4.0).mul(0.3));
  const sheen = F.mul(u('ambientSky').mul(ao).mul(T.y).add(sunLight.mul(sh).mul(pow(max(dot(N, normalize(sunDir.add(V))), 0.0), 6.0))));
  const c = albedo.mul(sunLight.mul(diff).mul(sh).add(amb)).add(trans.mul(sunLight).mul(back).mul(sh)).add(sheen).mul(0.3183099);
  return atmosphereApply(c, posW, cameraPosition);
}

function baseMaterial(name) {
  const m = new MeshBasicNodeMaterial(); m.side = THREE.DoubleSide; m.name = name;
  m.setupPosition = () => positionLocal;   // (no three instancing: the records are read as attributes)
  return m;
}

// NEAR_VERT / NEAR_FRAG (U: grass.uniforms)
export function nearMaterial(U) {
  const u = k => su(U[k]), G = groundLib(U), TB = grassTable(U), m = baseMaterial('gpu grass near');
  const vColor = varyingProperty('vec3', 'vGrassCol');
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), iVar = attribute('iVar', 'vec4'), aBlade = attribute('aBlade', 'vec4'), normal = attribute('normal', 'vec3');
    const heightScale = u('heightScale'), tuftVol = u('tuftVol'), tuftHand = u('tuftHand');
    const t = aBlade.x.toVar(), br = aBlade.y.toVar(), part = aBlade.z.toVar(), seed = iVar.z.toVar();
    const spf = floor(iVar.w.div(64.0).add(0.01)).toVar(), rest = iVar.w.sub(spf.mul(64.0)).toVar(), sp = int(spf).toVar();
    const role = floor(rest.div(8.0).add(0.01)).toVar(), code = rest.sub(role.mul(8.0)).toVar(), type = mod(code, 2.0).toVar();
    const tuft = role.greaterThan(1.5).and(role.lessThan(2.5)).and(tuftVol.z.greaterThan(0.0)).toVar();
    const d = distance(cameraPosition, iPos.xyz).toVar();
    const band = vec2(select(code.greaterThan(3.5), u('groundFade'), select(code.greaterThan(1.5), u('closeFade'), u('nearFade')))).toVar();
    const w = float(3.0).toVar();
    const hand = role.greaterThan(0.5).toVar();
    If(hand, () => { band.assign(select(role.lessThan(1.5), u('midIn'), u('impIn'))); w.assign(select(role.lessThan(1.5), float(T_W), u('impW'))); });
    If(hand.and(role.greaterThan(1.5)).and(role.lessThan(2.5)).and(tuftHand.y.greaterThan(0.0)), () => {
      const hs = clamp(iVar.x.mul(tuftHand.x), T_MIN, 1.0).toVar(); band.mulAssign(hs); w.mulAssign(hs);
    });
    const dOut = mix(band.x, band.y, h11(seed.mul(517.3).add(0.37))).toVar();
    const gs = select(role.greaterThan(0.5), select(seed.lessThan(0.5), float(0.25), float(0.75)), seed).toVar();
    const hb = h11(gs.mul(71.9).add(br.mul(131.7))).toVar();
    const s = step(h11(seed.mul(23.9).add(br.mul(97.3))), smoothstep(dOut.sub(w), dOut.add(w), d).oneMinus()).toVar();
    If(part.greaterThan(0.5), () => { s.mulAssign(step(hb, u('heads').mul(TB.spHeads.element(sp)).mul(select(type.lessThan(0.5), float(0.9), float(0.85))))); });
    const wf = float(1.0).toVar();
    If(hand.not(), () => {
      const kc = float(1.0).toVar(), kl = float(1.0).toVar();
      If(code.lessThan(1.5), () => { kc.assign(mix(1.0, 0.4, smoothstep(30.0, 80.0, d))); s.mulAssign(step(h11(seed.mul(41.3)), kc)); });
      If(part.greaterThan(2.5), () => { s.mulAssign(step(d, float(25.0).add(hb.mul(10.0)))); });
      If(part.lessThan(0.5), () => { kl.assign(mix(1.0, 0.5, smoothstep(25.0, 50.0, d))); s.mulAssign(step(hb, kl)); });
      const kb = smoothstep(dOut.sub(w), dOut.add(w), d).oneMinus();
      wf.assign(mix(1.0, min(inverseSqrt(max(kc.mul(kl).mul(max(kb, 0.3)), 0.05)), 1.8), u('widenOn')));
    });
    const pos = vec4(OUTSIDE).toVar();
    If(s.lessThan(0.01).or(offscreen(iPos.xyz, max(iVar.y, iVar.x).mul(0.6))).or(inDig(U, iPos.xyz)).not(), () => {
      const p = vec3(positionGeometry).toVar();
      p.y.mulAssign(float(0.75).add(h11(gs.mul(13.7).add(br.mul(57.1))).mul(0.5)).mul(select(part.lessThan(0.5), u('leafScale'), float(1.0))));
      const la = h11(gs.mul(3.1).add(br.mul(7.9))).mul(6.2832).toVar();
      p.xz.addAssign(vec2(cos(la), sin(la)).mul(t).mul(t).mul(0.07));
      const H = iVar.y.mul(heightScale).toVar();
      p.xz.mulAssign(iVar.x.mul(mix(0.8, 1.0, heightScale)));
      p.y.mulAssign(H);
      const w3 = vec3(yawRot(p.xz, iPos.w), p.y).xzy.toVar();
      const n = vec3(yawRot(normal.xz, iPos.w), normal.y).xzy.toVar();
      const cs = tiltCS(iPos.xyz, u('tiltOn')).toVar(); w3.assign(tilt(w3, iPos.xyz, cs)); n.assign(tilt(n, iPos.xyz, cs));
      const g = gust(iPos.xz).toVar();
      const b = windStrength().mul(g).mul(float(0.75).add(h11(br.mul(3.7).add(seed)).mul(0.5)));
      const fl = sin(windTime().mul(float(4.0).add(hb.mul(3.0))).add(br.mul(40.0)).add(iPos.x.mul(0.6))).mul(float(0.025).add(g.mul(0.045)));
      const wd = windDir();
      const off = wd.mul(b).add(vec2(wd.y.negate(), wd.x).mul(fl)).mul(t).mul(t).mul(max(H, 0.2)).toVar();
      w3.xz.addAssign(off); w3.y.subAssign(dot(off, off).mul(0.5).div(max(H, 0.2)).mul(t));
      const wp = iPos.xyz.add(w3).toVar();
      If(tuft.and(part.lessThan(0.5)).and(TB.spLeaf.element(sp).greaterThan(0.0)), () => {
        const tp = float(1.0).sub(pow(t, 1.8).mul(0.85)).toVar(), hw = tp.mul(0.012).mul(iVar.x).mul(mix(0.8, 1.0, heightScale)).toVar(), pxm = d.div(max(u('tuftPx'), 1.0));
        const r = clamp(max(TB.spLeaf.element(sp).mul(0.5).mul(tp), pxm.mul(0.6)).div(max(hw, 1e-5)), 0.15, 1.0);
        wp.addAssign(camRight().mul(aBlade.w.mul(hw).mul(r.sub(1.0))));
      });
      If(wf.greaterThan(1.001), () => {
        const hwid = select(part.lessThan(0.5), pow(t, 1.8).mul(0.85).oneMinus().mul(0.0075), select(part.lessThan(1.5), t.mul(0.35).oneMinus().mul(0.0023),
          select(part.lessThan(2.5), float(0.005), float(0.0012)))).mul(iVar.x);
        wp.addAssign(camRight().mul(aBlade.w.mul(hwid).mul(wf.sub(1.0))));
      });
      const mm = smoothstep(12.0, 45.0, d).toVar();
      const th = select(part.lessThan(0.5).and(h11(br.mul(17.3).add(seed.mul(3.7))).lessThan(u('thatch'))), mm, float(0.0));
      const Gm = groundMatch(G, u, vec3(1.0), type, iPos.xyz, mm).toVar();
      const dead = select(tuft, tuftDead(TB, tuftVol, sp, iVar.x, seed), float(-1.0));
      const alb = grassAlbedo(TB, u, sp, t, part, br, seed, iPos.xz, dead).mul(mix(Gm, vec3(dot(Gm, G_LUMA)), th)).toVar();
      const glow = select(part.greaterThan(1.5), float(1.6), float(1.0));
      If(tuft, () => {
        const pu = vec3(yawRot(positionGeometry.xz, iPos.w), positionGeometry.y).xzy.toVar();
        const T = tuftLight(tuftVol, u('sunDir'), pu, iVar.x.mul(mix(0.8, 1.0, heightScale)), max(H, 0.02)).toVar();
        vColor.assign(tuftShade(u, alb, n, wp, T, clamp(pu.y.div(tuftVol.y), 0.0, 1.0), skyOcc(G, iPos.xyz), glow));
      }).Else(() => {
        vColor.assign(grassShade(u, alb, n, wp, t, mix(0.35, 1.0, smoothstep(0.0, 0.7, t)).mul(skyOcc(G, iPos.xyz)), glow));
      });
      pos.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(wp, 1.0)));
    });
    return pos;
  })();
  m.outputNode = clientOutput(vec4(vColor, 1.0));
  return m;
}

// BODY_VERT / NEAR_FRAG
export function bodyMaterial(U) {
  const u = k => su(U[k]), G = groundLib(U), m = baseMaterial('gpu grass body');
  const vColor = varyingProperty('vec3', 'vGrassCol');
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), iVar = attribute('iVar', 'vec4'), aBlade = attribute('aBlade', 'vec4'), aSide = attribute('aSide', 'vec3'), normal = attribute('normal', 'vec3');
    const heightScale = u('heightScale'), bodyFade = u('bodyFade'), TB = grassTable(U);
    const t = aBlade.x.toVar(), br = aBlade.y.toVar(), seed = iVar.z.toVar(), type = mod(iVar.w, 2.0).toVar(), sp = int(floor(iVar.w.div(64.0).add(0.01))).toVar();
    const d = distance(cameraPosition.xz, iPos.xz).toVar();
    const nb = float(3.0).add(floor(h11(seed.mul(5.31).add(0.2)).mul(4.0)));
    const s = step(aBlade.z.mul(6.0), nb).mul(step(h11(seed.mul(23.9).add(br.mul(97.3))), smoothstep(bodyFade.x, bodyFade.y, d).oneMinus())).toVar();
    const H = iVar.y.mul(heightScale).toVar();
    const pos = vec4(OUTSIDE).toVar();
    If(s.lessThan(0.01).or(offscreen(iPos.xyz, H.mul(0.3).add(0.05))).or(inDig(U, iPos.xyz)).not(), () => {
      const hb = h11(seed.mul(71.9).add(br.mul(131.7))).toVar();
      const p = vec3(positionGeometry).toVar();
      p.y.mulAssign(float(0.7).add(h11(seed.mul(13.7).add(br.mul(57.1))).mul(0.6)).mul(u('leafScale')));
      const la = h11(seed.mul(3.1).add(br.mul(7.9))).mul(6.2832).toVar();
      p.xz.addAssign(vec2(cos(la), sin(la)).mul(t).mul(t).mul(0.02));
      p.xz.mulAssign(iVar.x.mul(mix(0.8, 1.0, heightScale)));
      p.y.mulAssign(H);
      const w3 = vec3(yawRot(p.xz, iPos.w), p.y).xzy.toVar();
      const n = vec3(yawRot(normal.xz, iPos.w), normal.y).xzy.toVar();
      const sd = vec3(yawRot(aSide.xz, iPos.w), aSide.y).xzy.toVar();
      const cs = tiltCS(iPos.xyz, u('tiltOn')).toVar(); w3.assign(tilt(w3, iPos.xyz, cs)); n.assign(tilt(n, iPos.xyz, cs)); sd.assign(tilt(sd, iPos.xyz, cs));
      const g = gust(iPos.xz).toVar();
      const b = windStrength().mul(g).mul(float(0.75).add(h11(br.mul(3.7).add(seed)).mul(0.5)));
      const L = max(H, 0.3).mul(0.3).toVar();
      const fl = sin(windTime().mul(float(5.0).add(hb.mul(4.0))).add(br.mul(40.0)).add(iPos.x.mul(2.0))).mul(float(0.03).add(g.mul(0.05)));
      const wd = windDir();
      const off = wd.mul(b).add(vec2(wd.y.negate(), wd.x).mul(fl)).mul(t).mul(t).mul(L).toVar();
      w3.xz.addAssign(off); w3.y.subAssign(dot(off, off).mul(0.5).div(L).mul(t));
      const wp = iPos.xyz.add(w3).toVar();
      If(dot(n, cameraPosition.sub(wp)).lessThan(0.0), () => { n.assign(n.negate()); });
      n.assign(normalize(n.add(sd.mul(aBlade.w.mul(0.6)))));
      const Gm = groundMatch(G, u, vec3(1.0), type, iPos.xyz, float(0.0)).toVar();
      const alb = grassAlbedo(TB, u, sp, t, float(0.0), br, seed, iPos.xz, float(-1.0)).mul(Gm).toVar();
      If(h11(br.mul(29.1).add(seed.mul(5.9))).lessThan(float(0.1).add(u('thatch').mul(0.5))), () => { alb.assign(u('thatchCol').mul(mix(0.65, 1.0, t)).mul(dot(Gm, G_LUMA))); });
      alb.mulAssign(mix(vec3(1.0), vec3(1.12, 1.06, 0.84), smoothstep(0.7, 1.0, t).mul(0.6).mul(hb)));
      vColor.assign(grassShade(u, alb, n, wp, t, mix(0.3, 1.0, smoothstep(0.0, 0.75, t)).mul(skyOcc(G, iPos.xyz)), float(1.0)));
      pos.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(wp, 1.0)));
    });
    return pos;
  })();
  m.outputNode = clientOutput(vec4(vColor, 1.0));
  return m;
}

// the blade sets on the page: nearMaterial on the seven NEAR_VERT sets, bodyMaterial on the body tier's two, their
// instance buffers static (each set sets needsUpdate when its cull changes what it holds)
export const BLADE_SETS = ['annual', 'bunch', 'tussock', 'oat', 'groundA', 'groundB', 'groundT'], BODY_SETS = ['bodyA', 'bodyB'];
export function portBlades(grass) {
  const near = nearMaterial(grass.uniforms), body = bodyMaterial(grass.uniforms), S = grass.sets;
  const sets = [...BLADE_SETS, ...BODY_SETS].map(k => [S[k], BODY_SETS.includes(k) ? body : near]);
  const sync = () => { for (const [s, mat] of sets) { if (s.buf.usage !== THREE.StaticDrawUsage) s.buf.setUsage(THREE.StaticDrawUsage); if (!s.mesh.material.isNodeMaterial) s.mesh.material = mat; } };
  sync();
  return { sync, sets: sets.map(([s]) => s), near, body };
}
