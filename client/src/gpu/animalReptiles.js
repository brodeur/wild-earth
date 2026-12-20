import * as THREE from 'three';
import { If, Loop, float, int, vec2, vec3, vec4, max, min, clamp, mix, smoothstep, select, sin, cos, sqrt, atan, pow, floor, uniformArray } from 'three/tsl';
import { instanceColumns } from './vegetation.js';
import { vAttr, iAttr } from './animals.js';
import { PI3, RX, RY, RZ, mv, mm, ident, setM, ANY, decayBody } from './animalParts.js';

// Module 10, part 6 (docs/webgpu-port.md): the reptile's and the snake's bodies (animalModels.js REPTILE_BODY and
// SNAKE_BODY with SNAKE_DECL's snTheta and snCurve), written out in TSL for gpu/animalParts.js's three materials (the lit
// body, its caster, its planar shadow), which pick the body by the program's defines (partConsts: RIG_REPTILE, RIG_SNAKE)
// and read every constant (rep_*, sn_*, rig_*, uAmp) from the GLSL the client's material compiles. REPTILE_COLOR (the
// patches' off colours and the push-up's flash) is reptileColor. Part 8: the player's snake (SN_PATH: the centreline the
// head has crawled, uSnPath's 41 headings and heights, K.path, a uniform array copied from the client's { value } before
// each render by syncSnPaths). The hooded snake's display (SN_HOOD: the fore body reared and pitched, the neck's
// section widened and flattened, the raised part turned to face; aAnim2.w the display; the hd_* constants from the
// program), K.hood.
// Each body returns what partBody returns: the posed point t, its rotation R (as columns), the instance columns I, the
// decay's stage, weight and fed share, aAnim, aAnim2, position and the part.

const pre = (e, mesh, K) => {
  const C = K.c, I = instanceColumns(mesh.instanceMatrix);
  const position = vAttr(e, 'position'), normal = vAttr(e, 'normal'), aPivot = vAttr(e, 'aPivot');
  const aAnim = iAttr(e, 'aAnim'), aAnim2 = iAttr(e, 'aAnim2') || vec4(0.0, 0.0, 0.0, 1.0);
  return { C, I, position, normal, aPivot, aAnim, aAnim2, uAmp: C.uAmp };
};

// REPTILE_BODY: the travelling wave and the C-bend along the spine, the sprawl legs, the bask and the push-up
export function reptileBody(e, mesh, K, { lit = false } = {}) {
  const { C, I, position, normal, aPivot, aAnim, aAnim2, uAmp } = pre(e, mesh, K);
  const k = n => float(C['rig_' + n]), r = n => float(C['rep_' + n]);
  const W = K.defs.has('ANIM_WEIGHTED');
  const animP = position.sub(aPivot);
  const R = ident();
  const part = int(vAttr(e, 'aPart').add(0.5)).toVar();
  const pose = aAnim.z;
  const rpBask = max(pose.negate(), 0.0).toVar(), rpPush = max(pose, 0.0).toVar(), rpGait = aAnim.y, rpPh = aAnim.x;
  const rpSide = select(aPivot.x.greaterThanEqual(0.0), float(1.0), float(-1.0)).toVar();
  const rpW = (W ? vAttr(e, 'aPartW') : float(1.0)).toVar();
  const rpRigid = ANY(part, 1, 2, 6).toVar();
  const rpZ = select(rpRigid, mix(position.z, aPivot.z, rpW), position.z).toVar();
  const rpSpan = r('snoutZ').sub(r('tailEndZ')).toVar();
  const rpS = clamp(r('snoutZ').sub(rpZ).div(rpSpan), 0.0, 1.0).toVar();
  const rpEnv = k('envS').add(float(1.0).sub(k('envS')).mul(rpS).mul(rpS)).toVar(), rpDEnv = float(2.0).mul(float(1.0).sub(k('envS'))).mul(rpS).toVar();
  const rpArg = rpPh.sub(k('waveK').mul(rpS)).toVar(), rpA = k('wave').mul(rpGait).toVar(), rpB = aAnim2.x.mul(k('bend')).toVar();
  const rpOff = rpA.mul(rpEnv).mul(sin(rpArg)).add(rpB.mul(rpS.sub(0.2)).mul(rpS.sub(0.2))).toVar();
  const rpDOff = rpA.mul(rpDEnv.mul(sin(rpArg)).sub(rpEnv.mul(k('waveK')).mul(cos(rpArg)))).add(rpB.mul(2.0).mul(rpS.sub(0.2))).toVar();
  const rpYaw = atan(rpDOff.negate().div(rpSpan)).toVar();
  const rpPitch = k('pushPitch').mul(rpPush).toVar();
  const rpQ = animP.toVar();
  If(ANY(part, 1, 2), () => {
    const rpFore = aPivot.z.greaterThan(r('hipZ')).toVar();
    const rpLeg = select(part.equal(2), float(PI3), float(0.0)).toVar();
    const rpSwing = sin(rpPh.add(rpLeg)).mul(rpGait).mul(uAmp[0]).mul(select(rpFore, float(1.0), k('hindK'))).toVar();
    const rpLift = max(0.0, cos(rpPh.add(rpLeg))).mul(rpGait).mul(k('legLift')).toVar();
    If(rpFore.and(rpQ.y.lessThan(0.0)), () => {
      const rpRise = aPivot.z.sub(r('hipZ')).mul(sin(rpPitch)).add(aPivot.y.sub(r('hipY')).mul(cos(rpPitch).sub(1.0)));
      rpQ.y.assign(rpQ.y.mul(float(1.0).add(rpRise.div(max(aPivot.y, 0.004)))));
    });
    setM(R, mm(RY(rpYaw.sub(rpSide.mul(rpSwing))), RZ(rpSide.mul(rpLift.add(rpBask.mul(k('baskAbduct')))))));
    If(rpFore, () => { setM(R, mm(RX(rpPitch), R)); });
  }).ElseIf(part.equal(6), () => {
    setM(R, mm(RY(float(0.5).mul(rpYaw).add(aAnim.w.mul(k('flickYaw')))), RX(rpBask.mul(0.25).sub(rpPush.mul(0.2)))));
  }).ElseIf(part.equal(8), () => {
    setM(R, RY(aAnim2.y.mul(k('tipLag'))));
  });
  rpQ.assign(mix(rpQ, mv(R, rpQ), rpW));
  const rpP = rpQ.add(aPivot).toVar();
  If(part.equal(0), () => {
    const aBlue = vAttr(e, 'aBlue');
    rpP.x.assign(rpP.x.mul(float(1.0).add(rpBask.mul(0.15)).sub(rpPush.mul(0.25).mul(float(1.0).sub(aBlue.mul(0.7))))));
    If(rpP.y.greaterThan(r('bellyY')), () => { rpP.y.assign(r('bellyY').add(rpP.y.sub(r('bellyY')).mul(float(1.0).sub(k('squash').mul(rpBask))))); });
    rpP.y.assign(rpP.y.sub(rpPush.mul(0.002).mul(aBlue)));
  });
  rpP.y.assign(rpP.y.sub(r('drop').mul(rpBask).mul(select(rpRigid, float(1.0), clamp(position.y.div(r('bellyY')), 0.0, 1.0)))));
  const rpF = smoothstep(r('hipZ').sub(0.004), r('hipZ').add(0.008), rpZ).toVar();
  If(rpF.greaterThan(0.0), () => {
    const rpH = vec3(rpP.x, r('hipY'), r('hipZ')).toVar();
    rpP.assign(mv(RX(rpPitch.negate().mul(rpF)), rpP.sub(rpH)).add(rpH));
  });
  rpP.x.assign(rpP.x.add(rpOff));
  const t = rpP;
  const { dec, decW, decFed } = decayBody(t, R, I, position, normal, aAnim, C, lit);
  return { t, R, I, dec, decW, decFed, aAnim, aAnim2, position, part };
}

// REPTILE_COLOR (color_vertex): the patches mixed to the off colours (the throat's forward of the fore legs), brightened
// by the push-up or aAnim2.z
export function reptileColor(vColor, e, K, position, aAnim, aAnim2) {
  const C = K.c, rpBlue = clamp(vAttr(e, 'aBlue'), 0.0, 1.0).toVar();
  const off = select(position.z.greaterThan(C.rep_throatZ), vec3(...C.rep_throatOff), vec3(...C.rep_blueOff));
  vColor.assign(mix(vColor, off, rpBlue.mul(float(1.0).sub(aAnim2.w))));
  vColor.mulAssign(float(1.0).add(float(0.9).mul(max(max(aAnim.z, 0.0), aAnim2.z)).mul(aAnim2.w).mul(smoothstep(0.6, 0.9, rpBlue))));
}

// SN_PATH's uniform (the client's { value: Float32Array(82) }) as a uniform array of 41 vec2, one node per object, copied
// in place before each render
const PATHS = new Map();
export function snPathNode(obj) {
  let e = PATHS.get(obj);
  if (!e) { const v = Array.from({ length: 41 }, () => new THREE.Vector2()); e = { obj, v, node: uniformArray(v, 'vec2') }; PATHS.set(obj, e); syncOne(e); }
  return e.node;
}
const syncOne = e => { const a = e.obj.value; for (let i = 0; i < 41; i++) e.v[i].set(a[2 * i], a[2 * i + 1]); };
export function syncSnPaths() { for (const e of PATHS.values()) syncOne(e); }

// SNAKE_BODY with SNAKE_DECL (SN_PATH with K.path and SN_HOOD with K.hood, part 8): the centreline as headings theta(s) integrated from the snout in
// SN_N steps, its mean point and heading taken out, each cross-section carried round to its point and heading; the head
// rigid, turned about the neck by the flick; the ground's sag, and the alert's raised fore body
export function snakeBody(e, mesh, K, { lit = false } = {}) {
  const { C, I, position, normal, aPivot, aAnim, aAnim2 } = pre(e, mesh, K);
  const k = n => float(C['rig_' + n]), SN = C.SN_N | 0 || 40;
  const snoutZ = float(C.sn_snoutZ), tailZ = float(C.sn_tailZ), neckZ = float(C.sn_neckZ), rad = float(C.sn_rad);
  const animP = position.sub(aPivot);
  // the per-instance terms of snTheta, once
  const L = snoutZ.sub(tailZ).toVar();
  const g = clamp(aAnim.y, 0.0, 1.0).toVar();
  const A = mix(k('restA'), k('waveA'), g).toVar(), kk = float(6.28318).mul(mix(k('restN'), k('waveN'), g)).div(L).toVar();
  const d = float(2.0).mul(rad), b = d.mul(k('coilGap')).div(6.28318).toVar(), r0 = d.mul(k('coilR')).toVar();
  const hand = select(aAnim2.y.lessThan(0.0), float(1.0), float(-1.0)).toVar(), coilK = clamp(aAnim.z, 0.0, 1.0).toVar();
  const path = K.path || null, SNF = float(SN), HOOD = K.defs.has('SN_HOOD');
  const h = n => float(C['hd_' + n]);
  // SN_HOOD's curves (snRearK, snHoodK, snRearU, snPitch, snFace)
  const rearK = HOOD ? smoothstep(0.0, 0.7, clamp(aAnim2.w, 0.0, 1.0)).toVar() : null, hoodK = HOOD ? smoothstep(0.35, 1.0, clamp(aAnim2.w, 0.0, 1.0)).toVar() : null;
  const rearU = s => max(s, snoutZ.sub(neckZ)).div(h('rear').mul(snoutZ.sub(tailZ)));
  const snPitch = s => {
    const u = rearU(s).toVar(), hu = snoutZ.sub(neckZ).div(h('rear').mul(snoutZ.sub(tailZ))).toVar();
    return rearK.mul(h('pitch')).mul(smoothstep(hu, hu.add(h('nape')), u)).mul(float(1.0).sub(smoothstep(0.65, 1.0, u)));
  };
  const snFace = s => aAnim.w.mul(h('turn')).mul(rearK).mul(float(1.0).sub(smoothstep(0.3, 1.0, rearU(s))));
  const snTheta = s => HOOD ? snTheta0(s).add(snFace(s)) : snTheta0(s);
  const snTheta0 = s => {
    const sh = max(s, snoutZ.sub(neckZ)).toVar();
    if (path) {   // SN_PATH: the heading of the path's step under sh
      const pu = clamp(sh.div(L).mul(SNF).sub(0.5), 0.0, float(SN - 1)).toVar(), p0 = int(floor(pu)).toVar(), p1 = min(p0.add(1), SN - 1);
      return mix(path.element(p0).x, path.element(p1).x, pu.sub(floor(pu)));
    }
    const env = mix(k('envH'), 1.0, smoothstep(0.0, 0.3, sh.div(L)));
    const wave = A.mul(env).mul(sin(aAnim.x.sub(kk.mul(sh)))).sub(aAnim2.x.mul(k('bendA')).mul(sh).div(L));
    const u = L.sub(sh);
    const coil = hand.mul(sqrt(r0.mul(r0).add(float(2.0).mul(b).mul(u))).sub(r0)).div(b);
    return mix(wave, coil, coilK);
  };
  // snCurve(sv): the point at arc sv, the neck's, the mean point and heading
  const snL = L, snSv = clamp(snoutZ.sub(aPivot.z), 0.0, snL).toVar(), snNeck = snoutZ.sub(neckZ).toVar();
  const ds = L.div(float(SN)).toVar();
  const P = vec2(0.0).toVar(), Pv = vec2(0.0).toVar(), Pn = vec2(0.0).toVar(), Pm = vec2(0.0).toVar(), thm = float(0.0).toVar();
  const iv = min(int(snSv.div(ds)), SN - 1).toVar(), in_ = min(int(snNeck.div(ds)), SN - 1).toVar();
  // SN_HOOD: the body as it lies unraised, the ground the pitch gave up, the rise so far; the rises at sv and the neck
  const Pu = vec2(0.0).toVar(), Pc = vec2(0.0).toVar(), Y = float(0.0).toVar(), Yv = float(0.0).toVar(), Yn = float(0.0).toVar();
  Loop({ start: int(0), end: int(SN), type: 'int', condition: '<' }, ({ i }) => {
    const s0 = float(i).mul(ds).toVar(), th = snTheta(s0.add(ds.mul(0.5))).toVar();
    const D = vec2(sin(th).negate(), cos(th).negate()).toVar();
    if (HOOD) {
      const ph = snPitch(s0.add(ds.mul(0.5))).toVar(), cp = cos(ph).toVar(), sp = sin(ph).toVar();
      const P1 = P.add(D.mul(ds.mul(cp))).toVar(), Pu1 = Pu.add(D.mul(ds)).toVar();
      If(i.equal(iv), () => { Pv.assign(P.add(D.mul(snSv.sub(s0).mul(cp)))); Yv.assign(Y.add(sp.mul(snSv.sub(s0)))); });
      If(i.equal(in_), () => { Pn.assign(P.add(D.mul(snNeck.sub(s0).mul(cp)))); Yn.assign(Y.add(sp.mul(snNeck.sub(s0)))); });
      Pm.addAssign(Pu.add(Pu1).mul(0.5)); thm.addAssign(th.sub(snFace(s0.add(ds.mul(0.5))))); Pc.addAssign(D.mul(ds.mul(float(1.0).sub(cp)))); Y.addAssign(sp.mul(ds)); P.assign(P1); Pu.assign(Pu1);
    } else {
      const P1 = P.add(D.mul(ds)).toVar();
      If(i.equal(iv), () => { Pv.assign(P.add(D.mul(snSv.sub(s0)))); });
      If(i.equal(in_), () => { Pn.assign(P.add(D.mul(snNeck.sub(s0)))); });
      Pm.addAssign(P.add(P1).mul(0.5)); thm.addAssign(th); P.assign(P1);
    }
  });
  Pm.divAssign(float(SN)); thm.divAssign(float(SN));
  if (HOOD) { Pv.addAssign(Pc); Pn.addAssign(Pc); Yv.assign(Y.sub(Yv)); Yn.assign(Y.sub(Yn)); }
  if (path) { Pm.assign(vec2(0.0)); thm.assign(0.0); }   // SN_PATH: not re-centred
  const snM = RY(thm.negate());
  const snZ0 = snoutZ.sub(snL.mul(0.5)).toVar();
  const snC = mv(snM, vec3(Pv.x.sub(Pm.x), 0.0, Pv.y.sub(Pm.y))).add(vec3(0.0, aPivot.y, snZ0));
  const R = ident();
  setM(R, RY(snTheta(snSv).sub(thm)));
  const snU = snSv.div(snL).toVar();
  let t, rise = null;
  if (HOOD) {   // the hood: the neck's section widened and flattened, thinning to its edges, then pitched with the raised body
    const snHk = hoodK.mul(float(1.0).sub(coilK)).toVar(), snHp = mix(h('from'), h('to'), h('peak'));
    const snHw = snHk.mul(smoothstep(h('from'), snHp, snU)).mul(float(1.0).sub(smoothstep(mix(h('from'), h('to'), max(h('peak'), h('hold'))), h('to'), snU))).toVar();
    const snHs = vec3(float(1.0).add(h('width').sub(1.0).mul(snHw)), float(1.0).sub(float(1.0).sub(h('flat')).mul(snHw)), 1.0).toVar();
    const snEdge = clamp(animP.x.abs().div(max(rad.mul(0.75), 1e-5)), 0.0, 1.0).toVar();
    snHs.y.mulAssign(float(1.0).sub(float(0.55).mul(snHw).mul(snEdge).mul(snEdge)));
    const aP = animP.mul(snHs).toVar();
    setM(R, mm(mm(R, RX(snPitch(snSv).negate())), [vec3(float(1.0).div(snHs.x), 0.0, 0.0), vec3(0.0, float(1.0).div(snHs.y), 0.0), vec3(0.0, 0.0, 1.0)]));
    t = snC.add(mv(R, aP.mul(snHs))).toVar();
    rise = Yv.toVar();
  } else t = snC.add(mv(R, animP)).toVar();
  If(snSv.lessThan(snNeck), () => {
    const snN = mv(snM, vec3(Pn.x.sub(Pm.x), 0.0, Pn.y.sub(Pm.y))).add(vec3(0.0, aPivot.y, snZ0)).toVar();
    const snF = RY(HOOD ? aAnim.w.mul(k('flickYaw')).mul(float(1.0).sub(rearK)) : aAnim.w.mul(k('flickYaw')));   // (reared, the flick turns the raised part: snFace)
    if (HOOD) rise.assign(Yn);
    t.assign(snN.add(mv(snF, t.sub(snN))));
    setM(R, mm(snF, R));
  });
  if (HOOD) t.y.addAssign(rise.mul(float(1.0).sub(coilK)));
  if (path) {   // SN_PATH: the ground the head crossed (the raised part stands on the ground where the body leaves it)
    const pq = clamp((HOOD ? mix(snU, max(snU, h('rear')), rearK) : snU).mul(SNF), 0.0, SNF).toVar(), q0 = int(floor(pq)).toVar(), q1 = min(q0.add(1), SN);
    t.y.assign(t.y.add(mix(path.element(q0).y, path.element(q1).y, pq.sub(floor(pq)))));
  } else t.y.assign(t.y.add(aAnim2.z.mul(4.0).mul(snU).mul(float(1.0).sub(snU)).mul(float(1.0).sub(coilK))));
  const snUp = max(aAnim.z.negate(), 0.0).mul(k('lift')).mul(snL).mul(pow(max(0.0, float(1.0).sub(snSv.div(snL.mul(0.2)))), 2.0));
  t.y.assign(t.y.add(snUp));
  const part = int(vAttr(e, 'aPart').add(0.5));
  const { dec, decW, decFed } = decayBody(t, R, I, position, normal, aAnim, C, lit);
  return { t, R, I, dec, decW, decFed, aAnim, aAnim2, position, part };
}
