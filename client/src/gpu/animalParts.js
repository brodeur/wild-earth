import * as THREE from 'three';
import { MeshBasicNodeMaterial, NodeMaterial } from 'three/webgpu';
import {
  Fn, If, float, int, vec3, vec4, mat4, varyingProperty, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, positionLocal,
  normalize, dot, cross, max, min, clamp, mix, smoothstep, step, floor, cos, sin, abs, saturate, dFdx, select, length,
} from 'three/tsl';
import { dFdy } from './flipy.js';
import { uniforms as atmo } from '../atmosphere.js';
import { SELF_LIT } from '../animals.js';
import { underwingLight } from '../animalModels.js';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow, csmDepth, planarClip } from './shadows.js';
import { instanceColumns, treeLights } from './vegetation.js';
import { RECIPROCAL_PI, hemi, worldNormal, buffers, vAttr, iAttr, worldOf, playerHead } from './animals.js';
import { compiledOf, glslConsts } from './animalSums.js';
import { reptileBody, snakeBody, reptileColor, snPathNode } from './animalReptiles.js';

// Module 10, part 3 (docs/webgpu-port.md): the part rig's bodies on the WebGPU page, the client's ANIM_BODY (animalModels.js)
// written out in TSL with birdWing.js's WING_BODY (the segmented wing on the wing rig), DECAY_BODY and, for the lit
// material, the colour variant, the underwing light (UNDERWING_VERT and its RE_Direct) and three's flat-shaded Lambert
// with patchLambert's terms, as gpu/animals.js does for the skin path. Two kinds (gpu/animalSums.js animalKind): 'rig', a
// drawn model's tiers on a rig template (the birds, the small mammals, the soarers, the ground raven's untextured tiers:
// ANIM_RIG, ANIM_WEIGHTED and what the template defines), and 'part', a procedural model (the voles, the ravens' and
// crows' air tiers, the procedural birds with the wing rig). Every define and constant is read from the GLSL the
// client's own material compiles for that mesh (animalSums.js compiledOf, glslConsts), so the program's toFixed constants
// are the port's and no species is named. A program with a body not ported here (the skin, the reptile, the snake, the
// antlers on this path, the player's head) gets no node material (null: the page leaves the mesh hidden).
//
// Vertex buffers: one interleaved per-vertex buffer (position, normal, colour, aPart, aPivot, aPartW, aColorB, those the
// geometry has) and one per-instance (aAnim, aAnim2), beside the instance matrix's columns: six buffers where three would
// bind 7-10. The depth twin (cascade 0) and the planar shadow share the mesh's geometry and so its buffers.

export const PI3 = 3.14159;   // (the GLSL's own)
// rotations as column triples (GLSL's animRX/RY/RZ, column-major), applied by hand as the skin path's matrices are
export const RX = a => { const c = cos(a).toVar(), s = sin(a).toVar(); return [vec3(1.0, 0.0, 0.0), vec3(0.0, c, s), vec3(0.0, s.negate(), c)]; };
export const RY = a => { const c = cos(a).toVar(), s = sin(a).toVar(); return [vec3(c, 0.0, s.negate()), vec3(0.0, 1.0, 0.0), vec3(s, 0.0, c)]; };
export const RZ = a => { const c = cos(a).toVar(), s = sin(a).toVar(); return [vec3(c, s, 0.0), vec3(s.negate(), c, 0.0), vec3(0.0, 0.0, 1.0)]; };
export const mv = (M, v) => M[0].mul(v.x).add(M[1].mul(v.y)).add(M[2].mul(v.z));   // M * v
export const mm = (A, B) => B.map(b => mv(A, b));                                 // A * B
export const vars = M => M.map(c => c.toVar());
export const ident = () => [vec3(1.0, 0.0, 0.0).toVar(), vec3(0.0, 1.0, 0.0).toVar(), vec3(0.0, 0.0, 1.0).toVar()];
export const setM = (R, M) => { const t = vars(M); R.forEach((c, i) => c.assign(t[i])); };   // (through temporaries: M may read R)
const v3c = a => vec3(float(a[0]), float(a[1]), float(a[2]));
export const ANY = (p, ...ns) => ns.map(n => p.equal(n)).reduce((a, b) => a.or(b));

// the body's attributes for a part-rig geometry (the same list for the lit material and its twins: one buffer set a geometry)
const PART_ATTRS = ['position', 'normal', 'color', 'aPart', 'aPivot', 'aPartW', 'aColorB', 'aBlue'];   // (aBlue: the reptile's patches, part 6)
// the defines this port does not draw on the part path (the mesh then gets no node material)
// (part 6: the reptile and the snake are drawn, by their own bodies, gpu/animalReptiles.js; the hooded snake's display and the
// player's path are not)
const NOT_PORTED = ['ANIM_SKIN', 'ANIM_ANTLER', 'HERO'];   // (part 8: PLAYER_HEAD drawn, K.head; SN_PATH, K.path; SN_HOOD in snakeBody)

// A program's constants and defines (glslConsts) with what the body needs from its text: is the wing's bow aAnim2.x
export function partConsts(src) {
  const K = glslConsts(src);
  K.bow = /float bow = aAnim2\.x/.test(src);
  K.ok = /\bANIM_BODY_MARK\b/.test(src) || /int animPart = int\(aPart \+ 0\.5\);/.test(src) || K.defs.has('RIG_SNAKE');   // ANIM_BODY (or the reptile's, the snake's) is the body
  for (const d of NOT_PORTED) if (K.defs.has(d)) K.ok = false;
  // the body this program compiles (part 6): REPTILE_BODY, SNAKE_BODY or ANIM_BODY
  K.body = K.defs.has('RIG_REPTILE') ? reptileBody : K.defs.has('RIG_SNAKE') ? snakeBody : partBody;
  return K;
}

// ---- ANIM_BODY (+ WING_BODY, the rig's parent chain, the eat's lean) then DECAY_BODY, for the lit material and its two
// twins. Returns the posed point t (model space), its rotation R (animR, as columns), the instance columns I, the decay's
// stage, weight (lit only) and fed share, and the attribute nodes the callers read.
export function partBody(e, mesh, K, { lit = false } = {}) {
  const D = K.defs, C = K.c, has = n => D.has(n);
  const RIG = has('ANIM_RIG'), GROUND = has('RIG_GROUND'), GAIT = has('ANIM_GAIT'), WEIGHTED = has('ANIM_WEIGHTED'), WING = has('WING_RIG'), STOOP = has('WING_STOOP');
  const k = n => float(C['rig_' + n]);
  const I = instanceColumns(mesh.instanceMatrix);
  const position = vAttr(e, 'position'), normal = vAttr(e, 'normal'), aPivot = vAttr(e, 'aPivot');
  const aPartW = WEIGHTED ? vAttr(e, 'aPartW') : null;
  const aAnim = iAttr(e, 'aAnim'), aAnim2 = iAttr(e, 'aAnim2') || vec4(0.0, 0.0, 0.0, 1.0);
  const uAmp = vec4(...C.uAmp), uPose = vec4(...C.uPose);
  const animPos = position;
  const animP = position.sub(aPivot).toVar();
  const R = ident();
  const part = int(vAttr(e, 'aPart').add(0.5)).toVar();
  const pose = aAnim.z.toVar();
  let rigSide = null, chestR = null, tailR = null, rigEat = null, ARM = null;
  if (RIG) {
    rigSide = select(aPivot.x.greaterThanEqual(0.0), float(1.0), float(-1.0)).toVar();
    chestR = vars(RX(sin(aAnim.x.add(k('spinePhase'))).mul(aAnim.y).mul(k('spine')).add(pose.mul(k('sit'))).negate()));
    tailR = vars(RX(min(aAnim.w, 1.0).mul(uAmp.y).add(pose.mul(uPose.y))));
    rigEat = clamp(aAnim.w.sub(1.0), 0.0, 1.0).toVar();
    // RIG_ARM(s)
    ARM = s => GROUND ? mm(RZ(s.mul(aAnim2.x).mul(k('flickLift'))), RY(s.negate().mul(aAnim2.x).mul(k('flickOpen'))))
      : mm(RY(s.mul(pose).mul(uPose.w)), RZ(s.mul(sin(aAnim.x).mul(aAnim.y).mul(uAmp.w).sub(aAnim2.x.mul(k('bow')).mul(0.4)))));
  }
  let chain = If(ANY(part, 1, 2), () => {
    animP.assign(vec3(animP.x, animP.y.mul(mix(1.0, uPose.x, pose)), animP.z));
    const legOff = select(part.equal(2), float(PI3), float(0.0)).toVar();
    if (GAIT) legOff.assign(mix(legOff, select(aPivot.z.greaterThan(0.0), float(0.0), float(PI3)), aAnim2.w));
    if (GROUND) legOff.mulAssign(float(1.0).sub(aAnim2.z));
    setM(R, RX(sin(aAnim.x.add(legOff)).mul(aAnim.y).mul(uAmp.x)));
    if (GAIT) {   // (!ANIM_ANTLER: an antlered program is not ported on this path)
      const lt = select(aPivot.z.greaterThan(0.0), aAnim2.z, aAnim2.z.negate()).toVar();
      setM(R, mm(mm(RY(lt), R), RY(lt.negate())));
    }
    if (RIG && !GROUND && C.rig_turnFore > 0) {   // (rig_turnFore is a constant: the GLSL's branch taken here)
      If(part.equal(1), () => { setM(R, mm(mm(RY(aAnim2.z), R), RY(aAnim2.z.negate()))); })
        .Else(() => { setM(R, RX(sin(aAnim.x.add(legOff)).mul(aAnim.y).mul(uAmp.x).mul(cos(aAnim2.z)))); });
    }
    if (RIG && !GROUND && C.rig_legTuck > 0) {
      const legDown = clamp(pose, 0.0, 1.0).toVar();
      setM(R, mm(RX(k('legTuck').mul(legDown.oneMinus())), RX(sin(aAnim.x.add(legOff)).mul(aAnim.y).mul(uAmp.x).mul(legDown))));
    }
    if (RIG) {
      If(part.equal(1), () => { setM(R, mm(RX(pose.mul(k('foreFold'))), R)); });
      setM(R, mm(RZ(rigSide.mul(aAnim2.x).mul(k('abduct'))), R));
    }
  }).ElseIf(part.equal(3), () => {
    if (RIG) { animP.assign(vec3(animP.x.mul(float(1.0).add(aAnim2.y.mul(k('spread')))), animP.y, animP.z)); setM(R, tailR); }
    else setM(R, RX(aAnim.w.mul(uAmp.y).add(pose.mul(uPose.y))));
  }).ElseIf(part.equal(6), () => {
    if (RIG) {
      const eatH = has('RIG_CHEST') ? rigEat.mul(float(1.0).sub(clamp(pose, 0.0, 1.0))) : rigEat;
      setM(R, RX(min(aAnim.w, 1.0).mul(uAmp.z).add(eatH.mul(k('eatHead').sub(uAmp.z))).add(pose.mul(uPose.z))));
    } else setM(R, RX(aAnim.w.mul(uAmp.z).add(pose.mul(uPose.z))));
    if (K.head) setM(R, mm(RY(K.head), R));   // PLAYER_HEAD: the player's head turned by the look (part 8)
    if (RIG) setM(R, mm(RX(sin(float(2.0).mul(aAnim.x).add(0.6)).mul(aAnim.y).mul(k('bob'))), R));
    if (GROUND) setM(R, mm(RY(aAnim2.y), R));
    else if (RIG) setM(R, mm(RY(aAnim2.z.mul(k('turnHead'))), R));
  }).ElseIf(ANY(part, 4, 5), () => {
    const side = select(part.equal(4), float(1.0), float(-1.0)).toVar();
    if (RIG) setM(R, ARM(side));
    else {
      animP.assign(vec3(animP.x.mul(mix(1.0, 0.55, pose)), animP.y, animP.z));
      setM(R, mm(RY(side.mul(pose).mul(uPose.w)), RZ(side.mul(sin(aAnim.x)).mul(aAnim.y).mul(uAmp.w))));
    }
  });
  if (RIG) {
    chain = chain.ElseIf(part.equal(7), () => { setM(R, chestR); })
      .ElseIf(part.equal(8), () => { setM(R, RX(aAnim2.y.mul(k('tipLag')).add(pose.mul(k('tipCurl'))).add(sin(aAnim.x.sub(1.0)).mul(aAnim.y).mul(k('tipWave'))))); })
      .ElseIf(ANY(part, 9, 10), () => {
        const side = select(part.equal(9), float(1.0), float(-1.0)).toVar();
        setM(R, RZ(side.mul(sin(aAnim.x.sub(k('handLag'))).mul(aAnim.y).mul(uAmp.w).mul(k('handAmp')).sub(sin(aAnim.x).mul(aAnim.y).mul(uAmp.w)).sub(aAnim2.x.mul(k('bow'))))));
      });
  }
  const t = mv(R, animP).add(aPivot).toVar();
  if (WEIGHTED) t.assign(mix(animPos, t, aPartW));
  if (WING) If(ANY(part, 4, 5).or(part.greaterThanEqual(9).and(part.lessThanEqual(12))), () => {
    wingRig(t, R, animPos, part, uAmp.w, uPose.w, WEIGHTED ? aPartW : float(1.0), C, K.bow, aAnim, aAnim2, STOOP);
  });
  if (RIG) {
    if (has('RIG_CHEST')) { const pc = v3c(C.rig_pivChest); If(ANY(part, 1, 6), () => { t.assign(mv(chestR, t.sub(pc)).add(pc)); }); }
    if (has('RIG_TAILTIP')) { const pt = v3c(C.rig_pivTail); If(part.equal(8), () => { t.assign(mv(tailR, t.sub(pt)).add(pt)); }); }
    if (has('RIG_WING')) If(ANY(part, 4, 5, 9, 10), () => {
      const side = select(ANY(part, 4, 9), float(1.0), float(-1.0)).toVar();
      const wp = vec3(side.mul(C.rig_pivWing[0]), C.rig_pivWing[1], C.rig_pivWing[2]).toVar();
      If(part.greaterThanEqual(9), () => { t.assign(mv(ARM(side), t.sub(wp)).add(wp)); });
      t.assign(mix(t, wp, pose.mul(k('collapse'))));
    });
    if (has('RIG_EATTIP')) {
      const hip = v3c(C.rig_pivHip);
      If(rigEat.greaterThan(0.0), () => {
        const drop = rigEat.mul(k('eatDrop')).toVar();
        If(ANY(part, 1, 2), () => { t.assign(vec3(t.x, t.y.mul(float(1.0).sub(drop.div(hip.y))), t.z)); })
          .Else(() => {
            const tipR = vars(RX(rigEat.mul(k('eatTip'))));
            t.assign(mv(tipR, t.sub(hip)).add(hip));
            t.assign(vec3(t.x, t.y.sub(drop), t.z));
            setM(R, mm(tipR, R));
          });
      });
    }
  }
  const { dec, decW, decFed } = decayBody(t, R, I, position, normal, aAnim, C, lit);
  return { t, R, I, dec, decW, decFed, aAnim, aAnim2, position, part };
}

// DECAY_BODY (as gpu/animals.js skinBody's: every path's body, the twins' too; only the lit material reads the weight), on
// the posed point t (assigned) and rotation R; the program's decay_c, decay_hz, decay_hy from C
export function decayBody(t, R, I, position, normal, aAnim, C, lit) {
  const decayC = v3c(C.decay_c), decayHz = float(C.decay_hz), decayHy = float(C.decay_hy);
  const dkV = select(aAnim.x.lessThan(-0.5), aAnim.x.negate().sub(1.0), float(0.0)).toVar(), dkK = floor(dkV.mul(0.5).add(0.0001)).toVar();
  const dec = clamp(dkV.sub(dkK.mul(2.0)), 0.0, 1.0).toVar(), decW = float(0.0).toVar();
  If(dec.greaterThan(0.0), () => {
    const dkTw = float(1.0).sub(smoothstep(0.45, 0.95, abs(position.z.sub(decayC.z)).div(decayHz))).toVar();
    const dkUp = normalize(vec3(I[0].y, I[1].y, I[2].y)).toVar();
    const dkBloat = smoothstep(0.04, 0.22, dec).mul(float(1.0).sub(smoothstep(0.3, 0.5, dec))).toVar(), dkDry = smoothstep(0.45, 0.8, dec).toVar();
    const dkRel = t.sub(decayC).toVar(), dkRadial = dkRel.sub(vec3(0.0, 0.0, dkRel.z));
    t.addAssign(dkRadial.mul(dkBloat.mul(0.22).sub(dkDry.mul(0.17))).mul(dkTw));
    const dkH = dot(t.sub(decayC), dkUp).add(decayHy).toVar();
    t.subAssign(dkUp.mul(dkH).mul(0.22).mul(dkDry).mul(dkTw));
    if (lit) {
      const dkMid = float(1.0).sub(clamp(abs(position.z.sub(decayC.z)).div(decayHz), 0.0, 1.0));
      decW.assign(dkMid.mul(smoothstep(0.15, 0.6, dot(normalize(mv(R, normal)), dkUp))));
    }
  });
  return { dec, decW, decFed: dkK.div(15.0) };
}

// birdWing.js wingRig(p, part, ampW, poseW, w, out R), inlined: writes the posed point into t and the rotation into R
function wingRig(t, R, p0, part, ampW, poseW, w, C, bowOn, aAnim, aAnim2, STOOP) {
  const s = select(ANY(part, 4, 9, 11), float(1.0), float(-1.0)).toVar();
  const sh = vec3(s.mul(C.wing_sh[0]), C.wing_sh[1], C.wing_sh[2]).toVar(), wr = vec3(s.mul(C.wing_wr[0]), C.wing_wr[1], C.wing_wr[2]).toVar();
  const tp = vec3(s.mul(C.wing_tp[0]), C.wing_tp[1], C.wing_tp[2]).toVar();
  const [k0x, k0y, k0z, k0w] = C.wing_k0, [k1x, k1y, k1z, k1w] = C.wing_k1, [f0x, f0y, f0z, f0w] = C.wing_f0, fTip = C.wing_fTip;
  const ph = aAnim.x, g = aAnim.y;
  const bow = (bowOn ? aAnim2.x : float(0.0)).mul(C.wing_bowK).toVar();
  const pf = (STOOP ? aAnim.z : clamp(aAnim.z, 0.0, 1.0)).toVar(), pz = (STOOP ? float(0.0) : pf).toVar();
  const fl = float(1.0).sub(pz).toVar();
  const A = ampW.mul(g).toVar(), cu = cos(ph).toVar();
  const up = g.mul(max(cu, 0.0)).toVar(), dn = g.mul(max(cu.negate(), 0.0)).toVar();
  const armE = sin(ph).mul(A).add(float(k1w).mul(float(1.0).sub(g))).sub(float(0.4).mul(bow)).mul(fl).toVar();
  const handE = sin(ph.sub(k0x)).mul(k0y).sub(sin(ph)).mul(A).sub(bow).mul(fl).toVar();
  const tipE = sin(ph.sub(k0x).sub(k0z)).mul(k0w).sub(sin(ph.sub(k0x)).mul(k0y)).mul(A).sub(float(0.5).mul(bow)).mul(fl).toVar();
  let Ra, Rh, Rt;
  if (STOOP) {
    Ra = vars(mm(mm(RY(s.mul(pf).mul(poseW)), RZ(s.mul(armE))), RY(s.mul(k1y).mul(up))));
    Rh = vars(mm(RZ(s.mul(handE)), RY(s.mul(float(k1x).mul(up).add(float(f0w).mul(pf))))));
    Rt = vars(mm(RZ(s.mul(tipE)), RY(s.mul(float(0.35).mul(k1x).mul(up).sub(float(k1z).mul(dn)).add(float(fTip).mul(pf))))));
  } else {
    Ra = vars(mm(mm(mm(RY(s.mul(f0x).mul(pz)), RX(float(f0y).mul(pz))), RZ(s.mul(armE))), RY(s.mul(float(f0z).mul(pz).add(float(k1y).mul(up).mul(fl))))));
    Rh = vars(mm(RZ(s.mul(handE)), RY(s.mul(float(k1x).mul(up).mul(fl).add(float(f0w).mul(pz))))));
    Rt = vars(mm(RZ(s.mul(tipE)), RY(s.mul(float(0.35).mul(k1x).mul(up).sub(float(k1z).mul(dn)).mul(fl).add(float(fTip).mul(pz))))));
  }
  setM(R, Ra);
  const p = p0.toVar();
  If(part.greaterThanEqual(11), () => {
    p.assign(vec3(p.x, p.y, tp.z.add(p.z.sub(tp.z).mul(float(1.0).sub(float(0.6).mul(pz)).sub(float(0.15).mul(up).mul(fl))))));
    p.assign(tp.add(mv(Rt, p.sub(tp))));
    setM(R, mm(mm(Ra, Rh), Rt));
  });
  If(part.greaterThanEqual(9), () => {
    p.assign(mix(p0, wr.add(mv(Rh, p.sub(wr))), w));
    If(part.lessThan(11), () => { setM(R, mm(Ra, Rh)); });
  });
  const sq = mix(1.0, C.wing_squeeze, pz).toVar();
  If(part.greaterThanEqual(9), () => { p.assign(vec3(p.x.sub(s.mul(float(1.0).sub(sq)).mul(float(C.wing_wr[0]).sub(C.wing_sh[0]))), p.y, p.z)); })
    .Else(() => { p.assign(vec3(sh.x.add(p.x.sub(sh.x).mul(sq)), p.y, p.z)); });
  p.assign(sh.add(mv(Ra, p.sub(sh))));
  If(part.lessThan(9), () => { p.assign(mix(p0, p, w)); });
  p.assign(vec3(p.x.add(s.mul(C.wing_out).mul(pz)), p.y, p.z));
  if (C.wing_hide[3] !== 0) {   // (wing_hide.w is a constant: 0, the fold's tuck is off)
    const hc = vec3(C.wing_hide[0], C.wing_hide[1], C.wing_hide[2]);
    const hk = float(C.wing_hide[3]).mul(smoothstep(0.6, 1.0, pz)).toVar();
    If(hk.greaterThan(0.0), () => { p.assign(mix(p, hc.add(p.sub(hc).mul(0.25)), hk)); });
  }
  t.assign(p);
}

// ---- the lit material (animalMaterial on the part path, flat shaded, vertex coloured): ANIM_BODY + DECAY_BODY, the
// colour variant, the underwing light, three's Lambert with patchLambert's cloud and cascaded shadow on the sun term and
// the aerial perspective, DECAY_FRAG, selfLit, the client's output. null when the program is not this port's.
export function partMaterial(mesh, src) {
  const cp = compiledOf(src); if (!cp) return null;
  const K = partConsts(cp.vs); if (!K.ok) return null;
  playerHead(K, src);
  if (K.defs.has('SN_PATH')) { if (!cp.uniforms.uSnPath) return null; K.path = snPathNode(cp.uniforms.uSnPath); }   // (part 8: the player's snake)
  const VARIANT = K.defs.has('ANIM_VARIANT'), UW = K.defs.has('ANIM_UNDERWING'), PERCH = K.defs.has('UNDERWING_PERCH');
  const e = buffers(mesh, PART_ATTRS);
  const vColor = varyingProperty('vec3', 'vColor'), vView = varyingProperty('vec3', 'vViewPos'), vAtmo = varyingProperty('vec3', 'vAtmoPos');
  const vDecay = varyingProperty('float', 'vDecay'), vDecayW = varyingProperty('float', 'vDecayW'), vDecayFed = varyingProperty('float', 'vDecayFed');
  const vUw = UW ? varyingProperty('float', 'vUnderwing') : null;
  const m = new MeshBasicNodeMaterial(); m.name = `gpu animal part ${mesh.name}`; m.side = src.side;
  m.setupPosition = () => positionLocal;
  m.vertexNode = Fn(() => {
    const { t, I, dec, decW, decFed, aAnim, aAnim2, position, part } = K.body(e, mesh, K, { lit: true });
    vDecay.assign(dec); vDecayFed.assign(decFed); vDecayW.assign(decW);
    // color_vertex, then the variant's second colours
    vColor.assign(vAttr(e, 'color').xyz);
    if (VARIANT) vColor.assign(mix(vColor, vAttr(e, 'aColorB').xyz, aAnim2.w));
    if (K.defs.has('RIG_REPTILE')) reptileColor(vColor, e, K, position, aAnim, aAnim2);   // REPTILE_COLOR (part 6)
    // UNDERWING_VERT: the feathers' thinness by part and chord, times how much light the colour passes
    if (UW) {
      const chord = clamp(float(K.c.uw_lead).sub(position.z).mul(K.c.uw_invChord), 0.0, 1.0).toVar();
      const thin = select(part.greaterThanEqual(9).and(part.lessThanEqual(12)), mix(0.8, 1.0, chord),
        select(ANY(part, 4, 5), mix(0.35, 1.0, chord.mul(chord)), select(part.equal(3), float(0.7), float(0.08))));
      vUw.assign(thin.mul(smoothstep(0.02, 0.45, dot(vColor, vec3(0.2126, 0.7152, 0.0722)))));
      if (PERCH) vUw.mulAssign(float(1.0).sub(clamp(aAnim.z, 0.0, 1.0)));
    }
    const wp = worldOf(I, t).toVar();
    const mvp = cameraViewMatrix.mul(wp).toVar();
    vView.assign(mvp.xyz.negate()); vAtmo.assign(wp.xyz);
    if (UW) vUw.mulAssign(float(1.0).sub(smoothstep(300.0, 420.0, length(mvp.xyz))));   // (at fog_vertex)
    return cameraProjectionMatrix.mul(mvp);
  })();
  const selfLit = /\|selflit/.test(src.customProgramCacheKey?.() || '');
  const diffuse = su({ value: src.color });
  m.outputNode = clientOutput(Fn(() => {
    const dcol = diffuse.mul(vColor).toVar();
    If(vDecay.greaterThan(0.0), () => {   // DECAY_FRAG
      const dkReach = clamp(max(vDecayFed.mul(1.6), smoothstep(0.28, 0.5, vDecay).mul(0.18)), 0.0, 1.0).toVar();
      const dkOpen = smoothstep(dkReach.oneMinus(), dkReach.oneMinus().add(0.1), vDecayW).mul(step(0.001, dkReach)).toVar();
      const dkDry = smoothstep(0.5, 0.85, vDecay).toVar(), dkLum = dot(dcol, vec3(0.2126, 0.7152, 0.0722)).toVar();
      dcol.mulAssign(float(1.0).sub(smoothstep(0.08, 0.3, vDecay).mul(0.25).mul(dkDry.oneMinus())));
      dcol.assign(mix(dcol, vec3(0.17, 0.055, 0.04), dkOpen));
      dcol.assign(mix(dcol, vec3(0.30, 0.25, 0.18).mul(dkLum.mul(0.8).add(0.6)).mul(float(1.0).sub(dkOpen.mul(0.4))), dkDry));
    });
    const N = normalize(cross(dFdx(vView), dFdy(vView))).toVar();   // FLAT_SHADED
    const L = su(treeLights.sunView), brdf = dcol.mul(RECIPROCAL_PI).toVar();
    const direct = saturate(dot(N, L)).mul(su(atmo.sunLight)).mul(brdf).toVar(), indirect = hemi(N).mul(brdf).toVar();
    if (UW) {   // RE_Direct_Underwing's light through the face, onto the indirect term with the cloud shadow alone
      const through = saturate(dot(N, L).negate()), fwd = saturate(dot(normalize(vView), L).negate()).toVar();
      const uw = su(atmo.sunLight).mul(brdf).mul(vUw.mul(through).mul(float(0.8).add(float(1.2).mul(fwd).mul(fwd))));
      indirect.addAssign(uw.mul(su(underwingLight)).mul(cloudOnly(vAtmo)));
    }
    direct.mulAssign(cloudOnly(vAtmo).mul(csmShadow(null, vAtmo, worldNormal(N), 1.5, 1.5, 1.0)));
    let out = atmosphereApply(direct.add(indirect), vAtmo, cameraPosition);
    if (selfLit) out = mix(out, dcol.mul(1.15), su(SELF_LIT));
    return vec4(out, 1.0);
  })());
  return m;
}

// ---- the depth twin (the mesh's customDepthMaterial, animalDepthMaterial: the same body, gl_Position only, double sided),
// for its Shadows caster proxy in cascade 0; its constants from its own vertex shader
export function partDepthMaterial(mesh, depth) {
  const K = partConsts(depth?.vertexShader || ''); if (!K.ok) return null;
  if (K.defs.has('SN_PATH')) { if (!depth.uniforms?.uSnPath) return null; K.path = snPathNode(depth.uniforms.uSnPath); }   // (part 8)
  const e = buffers(mesh, PART_ATTRS);
  const m = new NodeMaterial(); m.name = `gpu animal part caster ${mesh.name}`; m.side = THREE.DoubleSide; m.colorWrite = false;
  m.setupPosition = () => positionLocal;
  m.vertexNode = Fn(() => { const { t, I } = K.body(e, mesh, K); return cameraProjectionMatrix.mul(cameraViewMatrix).mul(worldOf(I, t)); })();
  m.fragmentNode = vec4(1.0);
  return m;
}

// ---- the planar shadow of a part model (planarShadowMaterial, kind 'planarPart'): as gpu/animals.js planarMaterial with
// the part body; drop, nearFade and opacity read from the client's material
export function planarPartMaterial(mesh, src) {
  const vs = src.vertexShader || '', K = partConsts(vs); if (!K.ok) return null;
  const e = buffers(mesh, PART_ATTRS);
  const dm = vs.match(/float ground = m\[3\]\.y \+ ([-\d.]+) \* aAnim\.z/);
  const drop = dm ? +dm[1] : 0, nearFade = /smoothstep\(0\.02, 0\.08, edge\)/.test(vs), opacity = src.uniforms.opacity;
  const vFade = varyingProperty('float', 'vFade');
  const sunDir = su(atmo.sunDir), csmStrength = su(atmo.csmStrength), csm0 = su({ value: atmo.csmMatrix.value[0] }, 'mat4');
  const m = new NodeMaterial(); m.name = `gpu animal planar part ${mesh.name}`;
  m.transparent = true; m.depthWrite = true; m.depthFunc = THREE.LessDepth; m.side = THREE.DoubleSide;
  m.polygonOffset = true; m.polygonOffsetFactor = src.polygonOffsetFactor; m.polygonOffsetUnits = src.polygonOffsetUnits;
  m.forceSinglePass = true;
  m.setupPosition = () => positionLocal;
  m.vertexNode = Fn(() => {
    const { t, I, aAnim } = K.body(e, mesh, K);
    const w = mat4(I[0], I[1], I[2], I[3]).mul(vec4(t, 1.0)).toVar();
    const ground = (drop > 0 ? I[3].y.add(float(drop).mul(aAnim.z).mul(I[0].xyz.length())) : I[3].y).add(0.08).toVar();
    const L = vec3(sunDir.x, max(sunDir.y, 0.12), sunDir.z).toVar();
    const q = w.xyz.sub(L.mul(max(w.y.sub(ground), 0.0).div(L.y))).toVar();
    w.assign(vec4(q.x, ground, q.z, w.w));
    const fade = csmStrength.mul(smoothstep(0.03, 0.15, sunDir.y)).toVar();
    if (nearFade) {
      const c0h = csm0.mul(vec4(I[3].xyz, 1.0)).xyz, c0 = vec3(c0h.x, c0h.y, csmDepth(c0h.z)).toVar();
      const edge = min(min(c0.x, c0.x.oneMinus()), min(min(c0.y, c0.y.oneMinus()), min(c0.z, c0.z.oneMinus())));
      fade.mulAssign(float(1.0).sub(smoothstep(0.02, 0.08, edge)));
    }
    vFade.assign(fade);
    return planarClip(w);   // (projectionMatrix * viewMatrix * w, rounded as the game's: gpu/shadows.js)
  })();
  m.fragmentNode = vec4(0.02, 0.025, 0.02, su(opacity).mul(vFade));
  return m;
}
