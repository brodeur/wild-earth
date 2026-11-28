import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { uniforms as atmo } from './atmosphere.js';
import { skeletonOf } from './gait.js';
import { heroSkinFor, heroEntry } from './hero.js';
import { segmentWings, scaleWing, wingDecl, WING_BODY, HWI, MASS, FAMILY } from './birdWing.js';

// Procedural low-poly animals for the ambient population (animals.js). Each species is one merged,
// non-indexed geometry built from scaled spheres, boxes and cones, flat shaded, coloured per vertex.
// Every vertex carries the part it belongs to (aPart) and that part's pivot (aPivot); the vertex shader
// rotates each part about its pivot from one per-instance vec4, aAnim = (phase, gait, pose, flick):
//   legs     swing with sin(phase [+ pi for the B pair]) * gait, and squash toward the body with pose
//   tail     lifts with flick (a flick or a raise) and with pose (sitting squirrel, bedded deer)
//   head     dips with flick (pecking, grazing) and with pose
//   wings    every bird's: birdWing.js (the segmented wing and the shared wing rig, WING_RIG), from phase, gait and pose
// Space: metres, +z forward, +y up, +x the animal's left; the origin is where it stands or perches.
// No skeleton and no animation clips: one draw call per species, all motion from four floats.
//
// Rig templates (the drawn meshes, built by tools/build_<species>.py; see RIG below). They extend PART and add a
// one-level parent chain and a second per-instance vec4, aAnim2, without changing what parts 0-6 do for the deer
// and the procedural models:
//   bird    BODY, LEG_A/B, TAIL, HEAD (head and neck, pivot at the base of the neck; the quails' plumes), WING_L/R (the arm, pivot
//           at the shoulder) and HAND_L/R (pivot at the wrist; child of the wing). Folded wings stay body geometry;
//           the flight wings are cards, re-made at load as the segmented wing (birdWing.js: arm, hand and tip, TIP_L/R,
//           on the shared wing rig, which Z-folds them against the body as pose goes to 1 and tucks them inside the
//           mesh's own folded wing). aAnim2 = (wing bow, tail spread, -, colour variant).
//           The ground raven (RIG_GROUND; loadRavenGroundMesh) is the template on a standing mesh: its folded wings
//           are WING/HAND parts that never collapse, and aAnim2 = (wing flick, head yaw, hop, -): the flick lifts and
//           opens the folded wing at the shoulder with the hand following at the wrist, the head turns about the
//           base of the neck, and hop swings both legs together (0 alternates them: a walk).
//           The soarers (red-tailed hawk, turkey vulture) use the same template on a flight mesh: the wings are mesh,
//           spread for good (collapse 0), the arm turning at the shoulder and the hand at the wrist.
//   rodent  BODY (hindquarters), CHEST (pivot at the lumbar; flexes with the bound, rises to sit up), HEAD and
//           LEG_A (fore pair), both children of the chest, LEG_B (hind pair), TAIL and TAIL_TIP (child of the
//           tail; lags it for a wave, curls further on pose). aAnim2 = (leg splay for climbing, tail-tip lag, -, -).
//   quadruped  the deer's parts (BODY, LEG_A left fore + right hind, LEG_B, TAIL, HEAD), drawn by the plain path
//           (doe, buck, gray fox, coyote) or the rig path when it has a TAIL_TIP (mountain lion: the outer tail, child
//           of the tail) or RIG constants of its own (black bear: a stub tail, a head bob). aAnim2.w is the gait selector (0 diagonal pairs: walk, trot; 1 fore pair against the hind
//           pair: bound, gallop), from the sign of each leg's pivot z. The buck adds its antlers (ANIM_ANTLER below):
//           aAnim2 = (antler growth, velvet, young forked-horn, gait).
// Every model also carries `drop`: how far animals.js lowers the body at pose 1 (bedded) so the folded legs meet the
// ground, and `poseMax` where the squash stops reading (the lion).
//
// The skin path (2026-10-27; the black-tailed deer, doe and buck). A model whose GLB keeps the source's skin
// (JOINTS_0 / WEIGHTS_0 and extras.skin, from tools/build_deer.py) and has a baked clip set beside it
// (<name>_clips.json + .bin from tools/bake_clips.py: one texture row per frame, three RGBA texels per joint, the 3x4
// matrix that carries a rest-pose vertex to its posed place) is drawn skinned instead of by the part rig: the vertex
// shader fetches its four joints' matrices at the instance's clip and frame (texelFetch, two frames blended) and, for a
// transition, a second clip's, from a third per-instance vec4, aClip = (clip, phase 0..1, blend-to clip + its phase in
// the fraction, blend weight). Still one InstancedMesh per species and one draw call; the lighting, self-lit and shadow
// paths are the part rig's (the same material code with the body swapped; the skin path declares only its own
// attributes, since the part rig's five plus the skin's three plus the instance matrix's four overran the 16 vertex
// attribute slots on Metal). The part rig's drive values (aAnim: phase,
// gait, pose, flick; aAnim2.w the gait selector) are turned into clips by driveClips below, on the CPU, so animals.js
// and groundControl.js change nothing in how they think; the model's drop is 0 (the bedded clip carries its own).

export const PART = { BODY: 0, LEG_A: 1, LEG_B: 2, TAIL: 3, WING_L: 4, WING_R: 5, HEAD: 6, CHEST: 7, TAIL_TIP: 8, HAND_L: 9, HAND_R: 10, TIP_L: 11, TIP_R: 12 };

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

// One piece: a unit primitive scaled, rotated and placed, tagged with a part, a pivot and a colour.
function piece(geo, { color, part = PART.BODY, pivot = [0, 0, 0], pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] }) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  geo.dispose?.();
  g.deleteAttribute('uv');
  _m.compose(_v.set(...pos), _q.setFromEuler(_e.set(...rot)), _s.set(...scale));
  g.applyMatrix4(_m);
  g.computeVertexNormals();
  const n = g.attributes.position.count, c = new THREE.Color(color);
  const col = new Float32Array(n * 3), pa = new Float32Array(n), pv = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; pa[i] = part; pv[i * 3] = pivot[0]; pv[i * 3 + 1] = pivot[1]; pv[i * 3 + 2] = pivot[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(pa, 1));
  g.setAttribute('aPivot', new THREE.BufferAttribute(pv, 3));
  return g;
}
const ball = (o, w = 6, h = 4) => piece(new THREE.SphereGeometry(1, w, h), o);       // 6x4: 36 triangles
const box = o => piece(new THREE.BoxGeometry(1, 1, 1), o);                           // 12 triangles
const cone = o => piece(new THREE.ConeGeometry(1, 1, 5, 1, true), o);               // 10 triangles, apex +y
const FWD = [Math.PI / 2, 0, 0];   // rotate a +y cone to point along +z

function finish(pieces, anim) {
  const geometry = mergeGeometries(pieces);
  for (const p of pieces) p.dispose();
  return { geometry, tris: geometry.attributes.position.count / 3, ...anim };
}
const mirror = (fn) => [fn(1), fn(-1)];   // left (+x) and right (-x) copies
// A procedural bird's wings: its slabs (wingSlab, or the woodpeckers' and the raven's boxes) give the span, chord and
// colours; birdWing.js makes them the segmented wing on the shared wing rig (the species' Hand-Wing Index and mass from
// AVONET). mode 'fold' a bird that perches (pose folds the wing against the body), 'stoop' a soarer (pose sweeps it back).
const winged = (m, code, mode = 'fold') => segmentWings(m, { hwi: HWI[code], mass: MASS[code], family: FAMILY[code], mode, poseW: m.pose[3] });

// Western gray squirrel, ~0.5 m nose to tail tip: grey back, white belly, a long plume of a tail that
// streams behind when running and curls up over the back when sitting (pose). Bounding gait: front
// pair (A) and hind pair (B) half a cycle apart.
export function buildSquirrel() {
  const grey = 0x5b5f66, frost = 0x767a81, belly = 0xcdc7ba, dark = 0x3e4045;
  const tail = { part: PART.TAIL, pivot: [0, 0.11, -0.11] };
  const p = [
    ball({ color: grey, pos: [0, 0.1, 0], scale: [0.058, 0.064, 0.125] }),
    ball({ color: belly, pos: [0, 0.074, 0.012], scale: [0.044, 0.04, 0.1] }),
    ball({ color: grey, part: PART.HEAD, pivot: [0, 0.12, 0.09], pos: [0, 0.142, 0.135], scale: [0.041, 0.042, 0.055] }),
    ...mirror(s => cone({ color: dark, part: PART.HEAD, pivot: [0, 0.12, 0.09], pos: [s * 0.022, 0.185, 0.122], scale: [0.012, 0.032, 0.012] })),
    // tail: one plume of three overlapping puffs, streaming back and a little up from the rump
    ball({ color: grey, ...tail, pos: [0, 0.125, -0.18], rot: [-0.4, 0, 0], scale: [0.05, 0.058, 0.105] }),
    ball({ color: frost, ...tail, pos: [0, 0.165, -0.27], rot: [-0.25, 0, 0], scale: [0.068, 0.08, 0.115] }, 7, 4),
    ball({ color: frost, ...tail, pos: [0, 0.2, -0.355], rot: [0.2, 0, 0], scale: [0.058, 0.068, 0.085] }),
    // legs: front (A), haunches (B)
    ...mirror(s => box({ color: grey, part: PART.LEG_A, pivot: [s * 0.03, 0.085, 0.075], pos: [s * 0.03, 0.05, 0.08], scale: [0.022, 0.075, 0.026] })),
    ...mirror(s => box({ color: grey, part: PART.LEG_B, pivot: [s * 0.038, 0.09, -0.06], pos: [s * 0.038, 0.048, -0.066], scale: [0.026, 0.085, 0.05] })),
  ];
  // amp: leg swing, tail flick, head dip, wing flap (rad). pose: leg squash factor, tail, head, wing fold.
  return finish(p, { amp: [0.9, 0.5, 0.35, 0], pose: [0.6, 1.15, -0.2, 0] });
}

// Acorn woodpecker, ~0.22 m, painted by region from the mesh brief (library/animals/drafts/melanerpes_formicivorus.md):
// glossy blue-black back, wings, tail and breast band; white belly, rump and wing patches; the clown face: a black
// mask round the bill base, lores and chin, ringed by the white forehead band that runs down in front of each eye
// into the pale yellow-cream throat; black sides of the head with the pale cream iris staring out of them; the red
// cap. The male's red reaches the white forehead; the female (female = true) has a black band between the forehead
// and a smaller red patch at the back of the crown. Seen at 3-10 m at the granaries, so the head is a third of the
// triangles. Origin at the feet, so a bird pitched nose-up clings by them.
export function buildWoodpecker(female = false) {
  const black = 0x15161c, sheen = 0x1d2230, white = 0xf2f0e8, cream = 0xefe2a6, red = 0xc8102e, iris = 0xf3efd8, bill = 0x111114;
  const head = { part: PART.HEAD, pivot: [0, 0.062, 0.05] };
  const p = [
    // body: black back and breast band, white belly, white rump above the tail
    ball({ color: black, pos: [0, 0.045, 0], scale: [0.034, 0.036, 0.075] }, 7, 5),
    ball({ color: white, pos: [0, 0.03, 0.006], scale: [0.029, 0.029, 0.06] }, 7, 4),
    ball({ color: black, pos: [0, 0.047, 0.05], scale: [0.027, 0.024, 0.022] }, 6, 4),   // breast band, under the throat
    ball({ color: white, pos: [0, 0.073, -0.052], scale: [0.019, 0.008, 0.021] }, 6, 3),  // rump
    // head: black sides and nape
    ball({ color: black, ...head, pos: [0, 0.075, 0.068], scale: [0.028, 0.03, 0.033] }, 9, 7),
    // red cap on the crown (the female's sits back, behind a black band)
    female
      ? ball({ color: red, ...head, pos: [0, 0.094, 0.05], scale: [0.019, 0.014, 0.02] }, 7, 4)
      : ball({ color: red, ...head, pos: [0, 0.093, 0.062], scale: [0.022, 0.016, 0.03] }, 8, 5),
    ...(female ? [ball({ color: black, ...head, pos: [0, 0.0975, 0.074], scale: [0.0205, 0.0128, 0.0115] }, 7, 4)] : []),
    // white forehead band above the bill, running down in front of each eye
    ball({ color: white, ...head, pos: [0, 0.0885, 0.088], scale: [0.019, 0.0098, 0.0115] }, 7, 4),
    ...mirror(s => ball({ color: white, ...head, pos: [s * 0.0165, 0.077, 0.09], rot: [0, 0, s * 0.15], scale: [0.0065, 0.016, 0.0085] }, 5, 4)),
    // pale yellow-cream throat and foreneck, joining the bands below the eyes
    ball({ color: cream, ...head, pos: [0, 0.06, 0.082], scale: [0.021, 0.015, 0.018] }, 7, 4),
    ...mirror(s => ball({ color: cream, ...head, pos: [s * 0.014, 0.066, 0.09], scale: [0.0075, 0.009, 0.008] }, 5, 3)),
    // black mask round the bill base, lores and chin
    ball({ color: bill, ...head, pos: [0, 0.071, 0.097], scale: [0.0125, 0.012, 0.01] }, 6, 4),
    ball({ color: bill, ...head, pos: [0, 0.062, 0.095], scale: [0.009, 0.0065, 0.008] }, 5, 3),
    // eyes: the cream iris round a black pupil, in the black of the face
    ...mirror(s => ball({ color: iris, ...head, pos: [s * 0.0252, 0.08, 0.077], scale: [0.0048, 0.0048, 0.0048] }, 6, 4)),
    ...mirror(s => ball({ color: bill, ...head, pos: [s * 0.0293, 0.08, 0.0775], scale: [0.0022, 0.0022, 0.0022] }, 5, 3)),
    // the straight chisel bill, about as long as the head
    cone({ color: bill, ...head, pos: [0, 0.071, 0.114], rot: FWD, scale: [0.0062, 0.032, 0.0058] }),
    box({ color: black, part: PART.TAIL, pivot: [0, 0.04, -0.06], pos: [0, 0.033, -0.1], rot: [0.25, 0, 0], scale: [0.03, 0.006, 0.075] }),
    // wings: blue-black with the white patch at the base of the primaries, on the upper and the under side
    ...mirror(s => box({ color: sheen, part: s > 0 ? PART.WING_L : PART.WING_R, pivot: [s * 0.03, 0.06, 0], pos: [s * 0.115, 0.06, 0], scale: [0.17, 0.006, 0.06] })),
    ...mirror(s => box({ color: white, part: s > 0 ? PART.WING_L : PART.WING_R, pivot: [s * 0.03, 0.06, 0], pos: [s * 0.15, 0.06, 0.002], scale: [0.04, 0.0085, 0.045] })),
  ];
  return winged(finish(p, { amp: [0, 0.25, 0.45, 1.1], pose: [1, 0, 0, 1.5] }), 'melanerpes_formicivorus');
}

// Common raven, ~0.6 m, 1.25 m span: black throughout, heavy beak, wedge tail, long fingered wings
// (two slabs per wing). Soars with wings flat and flaps in short bursts; folds them when perched.
export function buildRaven() {
  const black = 0x121319, sheen = 0x1b1d26;
  const head = { part: PART.HEAD, pivot: [0, 0.11, 0.14] };
  const wing = s => ({ part: s > 0 ? PART.WING_L : PART.WING_R, pivot: [s * 0.06, 0.1, 0.02] });
  const p = [
    ball({ color: black, pos: [0, 0.09, 0], scale: [0.075, 0.075, 0.2] }),
    ball({ color: black, ...head, pos: [0, 0.13, 0.2], scale: [0.05, 0.052, 0.065] }),
    cone({ color: 0x1a1a1e, ...head, pos: [0, 0.124, 0.29], rot: FWD, scale: [0.018, 0.075, 0.016] }),
    box({ color: sheen, part: PART.TAIL, pivot: [0, 0.085, -0.17], pos: [0, 0.08, -0.27], scale: [0.11, 0.01, 0.2] }),
    ...mirror(s => box({ color: sheen, ...wing(s), pos: [s * 0.2, 0.1, 0], scale: [0.28, 0.014, 0.24] })),
    ...mirror(s => box({ color: black, ...wing(s), pos: [s * 0.48, 0.1, -0.025], scale: [0.29, 0.01, 0.17] })),
    ...mirror(s => box({ color: 0x202024, pos: [s * 0.03, 0.02, 0.02], scale: [0.014, 0.05, 0.014] })),
  ];
  return winged(finish(p, { amp: [0, 0.2, 0.4, 0.75], pose: [1, -0.25, 0, 1.45] }), 'corvus_corax');
}

// Black-tailed deer, ~1 m at the shoulder: tan-grey coat, paler belly and rump, the black tail that
// names it, big ears. Diagonal walk: left fore and right hind (A) against right fore and left hind (B).
// pose beds it down (legs squashed into the body; animals.js lowers the body), flick lowers the head to browse.
export function buildDeer() {
  const coat = 0x86694b, pale = 0xbfa98a, rump = 0xddd2bb, leg = 0x6f5640, dark = 0x241a14;
  const head = { part: PART.HEAD, pivot: [0, 1.08, 0.42] };
  const p = [
    ball({ color: coat, pos: [0, 0.98, 0], scale: [0.21, 0.24, 0.55] }),
    ball({ color: pale, pos: [0, 0.86, 0.02], scale: [0.17, 0.15, 0.42] }),
    ball({ color: rump, pos: [0, 1.0, -0.5], scale: [0.13, 0.15, 0.07] }, 5, 3),
    box({ color: dark, part: PART.TAIL, pivot: [0, 1.08, -0.54], pos: [0, 0.99, -0.58], rot: [0.25, 0, 0], scale: [0.07, 0.18, 0.05] }),
    box({ color: coat, ...head, pos: [0, 1.25, 0.5], rot: [0.5, 0, 0], scale: [0.13, 0.42, 0.16] }),
    ball({ color: coat, ...head, pos: [0, 1.47, 0.67], rot: [0.5, 0, 0], scale: [0.085, 0.095, 0.15] }),
    box({ color: dark, ...head, pos: [0, 1.395, 0.79], scale: [0.05, 0.05, 0.06] }),
    ...mirror(s => box({ color: coat, ...head, pos: [s * 0.1, 1.58, 0.62], rot: [0, 0, s * 0.7], scale: [0.03, 0.15, 0.085] })),
    ...mirror(s => box({ color: leg, part: s > 0 ? PART.LEG_A : PART.LEG_B, pivot: [s * 0.11, 0.85, 0.38], pos: [s * 0.11, 0.425, 0.38], scale: [0.06, 0.85, 0.07] })),
    ...mirror(s => box({ color: leg, part: s > 0 ? PART.LEG_B : PART.LEG_A, pivot: [s * 0.12, 0.85, -0.38], pos: [s * 0.12, 0.425, -0.38], scale: [0.065, 0.85, 0.08] })),
  ];
  return finish(p, { amp: [0.3, 0.6, 1.5, 0], pose: [0.12, 0, -0.15, 0], drop: 0.6 });
}

// Black-tailed buck, the fallback for deer_buck.glb: buildDeer 5% larger with a darker forehead and a forked rack
// of cones on the head (the season does not change it; the drawn buck's antlers follow it).
export function buildDeerBuck() {
  const m = buildDeer(), g = m.geometry, k = 1.05;
  g.scale(k, k, k);
  const pv = g.attributes.aPivot; for (let i = 0; i < pv.count; i++) pv.setXYZ(i, pv.getX(i) * k, pv.getY(i) * k, pv.getZ(i) * k);
  const head = { part: PART.HEAD, pivot: [0, 1.08 * k, 0.42 * k] }, ant = 0x8a7a63;
  const rack = [
    box({ color: 0x3b2c22, ...head, pos: [0, 1.6, 0.74], rot: [0.5, 0, 0], scale: [0.1, 0.04, 0.12] }),
    ...mirror(s => cone({ color: ant, ...head, pos: [s * 0.1, 1.79, 0.66], rot: [-0.35, 0, -s * 0.45], scale: [0.018, 0.34, 0.018] })),
    ...mirror(s => cone({ color: ant, ...head, pos: [s * 0.19, 1.95, 0.6], rot: [0.2, 0, -s * 0.25], scale: [0.014, 0.2, 0.014] })),
    ...mirror(s => cone({ color: ant, ...head, pos: [s * 0.2, 1.93, 0.5], rot: [-0.7, 0, -s * 0.3], scale: [0.014, 0.2, 0.014] })),
  ];
  const geometry = mergeGeometries([g, ...rack]);
  g.dispose(); for (const r of rack) r.dispose();
  return { ...m, geometry, tris: geometry.attributes.position.count / 3, drop: 0.6 * k };
}

// A generic low-poly quadruped for the fallbacks of the drawn canids and the lion (no hole when a GLB fails to load,
// and ?fox=proc etc. for A/B): body, chest and rump, belly, neck and head with ears and muzzle (HEAD, pivot at the
// withers), a tail (TAIL, pivot at the rump), four legs in the diagonal pairs. W withers, L head and body (nose to
// tail root), leg the leg pivots' height (the leg length), bw and bh the body's half width and depth, tail length,
// tailR its radius, tailDown its droop (rad), head length, ear height, c colours (back, flank, belly, leg, dark, tip;
// optional muzzle and ear, else belly and dark). Optional: headY, the head's centre height when it is carried low (the
// neck then follows the line from the withers to it; default a little above the withers), and hump, a rounded rise
// of the back over the shoulders as a fraction of the body's depth (0 none).
function quadruped({ W, L, leg, bw, bh, tail, tailR, tailDown, head, ear, earW = 0.6, muzzle = 0.5, c, anim, headY = null, hump = 0 }) {
  const yb = W - bh, zf = L * 0.27, zh = -L * 0.26;
  const hp = { part: PART.HEAD, pivot: [0, yb + bh * 0.3, zf + L * 0.06] };
  const hy = headY ?? W + head * 0.35, hz = zf + L * 0.2;
  const neckRot = headY === null ? 0.75 : Math.atan2(hz - zf, hy - yb);
  const tp = { part: PART.TAIL, pivot: [0, yb + bh * 0.45, -L * 0.42] };
  const tdz = -Math.cos(tailDown) * tail, tdy = -Math.sin(tailDown) * tail;
  const p = [
    ball({ color: c.flank, pos: [0, yb, 0], scale: [bw, bh, L * 0.33] }),
    ball({ color: c.back, pos: [0, yb + bh * 0.25, -0.01 * L], scale: [bw * 0.85, bh * 0.8, L * 0.31] }),
    ball({ color: c.flank, pos: [0, yb + bh * 0.05, zf * 0.85], scale: [bw * 1.05, bh * 1.05, L * 0.17] }),
    ball({ color: c.back, pos: [0, yb + bh * 0.05, zh * 0.95], scale: [bw, bh, L * 0.16] }),
    ball({ color: c.belly, pos: [0, yb - bh * 0.45, 0.02 * L], scale: [bw * 0.75, bh * 0.55, L * 0.26] }, 5, 3),
    ...(hump > 0 ? [ball({ color: c.back, pos: [0, yb + bh * (0.55 + 0.3 * hump), zf * 0.55], scale: [bw * 0.8, bh * (0.35 + 0.4 * hump), L * 0.22] })] : []),
    // neck and head
    box({ color: c.flank, ...hp, pos: [0, (yb + hy) / 2, (zf + hz) / 2], rot: [neckRot, 0, 0], scale: [bw * 1.1, Math.hypot(hy - yb, hz - zf) * 1.1, bw * 1.2] }),
    ball({ color: c.back, ...hp, pos: [0, hy, hz], scale: [bw * 0.75, head * 0.32, head * 0.42] }),
    box({ color: c.muzzle ?? c.belly, ...hp, pos: [0, hy - head * 0.1, hz + head * (0.3 + muzzle * 0.3)], scale: [bw * 0.45, head * 0.24, head * muzzle] }),
    box({ color: c.dark, ...hp, pos: [0, hy - head * 0.02, hz + head * (0.3 + muzzle * 0.8)], scale: [bw * 0.25, head * 0.12, head * 0.08] }),
    ...mirror(s => cone({ color: c.ear ?? c.dark, ...hp, pos: [s * bw * 0.45, hy + head * 0.25 + ear * 0.5, hz - head * 0.1], rot: [-0.15, 0, -s * 0.25], scale: [ear * 0.3 * earW, ear, ear * 0.18] })),
    // tail: two pieces, the tip darker
    box({ color: c.back, ...tp, pos: [0, tp.pivot[1] + tdy * 0.35, tp.pivot[2] + tdz * 0.35], rot: [-(Math.PI / 2 + tailDown), 0, 0], scale: [tailR * 2, tail * 0.7, tailR * 2] }),
    box({ color: c.tip, ...tp, pos: [0, tp.pivot[1] + tdy * 0.85, tp.pivot[2] + tdz * 0.85], rot: [-(Math.PI / 2 + tailDown), 0, 0], scale: [tailR * 1.6, tail * 0.32, tailR * 1.6] }),
    // legs: left fore + right hind (A), right fore + left hind (B)
    // (each reaches up into the body to the leg pivot plus half the body's depth, so no gap shows under the belly)
    ...mirror(s => box({ color: c.leg, part: s > 0 ? PART.LEG_A : PART.LEG_B, pivot: [s * bw * 0.6, leg, zf], pos: [s * bw * 0.6, (leg + bh) / 2, zf], scale: [bw * 0.32, leg + bh, bw * 0.36] })),
    ...mirror(s => box({ color: c.leg, part: s > 0 ? PART.LEG_B : PART.LEG_A, pivot: [s * bw * 0.6, leg, zh], pos: [s * bw * 0.6, (leg + bh) / 2, zh], scale: [bw * 0.36, leg + bh, bw * 0.42] })),
  ];
  return finish(p, { ...anim, drop: anim.drop ?? leg * 0.9 });   // bedded: the belly on the ground (the squashed legs sink)
}
// Gray fox, 0.37 m at the shoulder, 0.6 m head and body, 0.36 m tail: grizzled grey back, rust flanks and legs,
// white throat and belly, the black-tipped tail (brief palette).
export const buildFox = () => quadruped({ W: 0.37, L: 0.6, leg: 0.22, bw: 0.065, bh: 0.075, tail: 0.36, tailR: 0.04, tailDown: 0.55, head: 0.15, ear: 0.07,
  c: { back: 0x7c7d7f, flank: 0x8e7a66, belly: 0xe8e2d6, leg: 0xa2683e, dark: 0x1a1817, tip: 0x1d1b1a },
  anim: { amp: [0.5, 0.35, 1.0, 0], pose: [0.3, -0.25, 0.2, 0] } });
// Coyote, 0.58 m at the shoulder, 0.85 m head and body, 0.4 m tail hung low: grizzled tan back, buff flanks, rufous
// legs, pale belly, black tail tip.
export const buildCoyote = () => quadruped({ W: 0.58, L: 0.85, leg: 0.36, bw: 0.085, bh: 0.11, tail: 0.4, tailR: 0.045, tailDown: 1.0, head: 0.21, ear: 0.1,
  c: { back: 0x7e6650, flank: 0xa48563, belly: 0xe2d9c9, leg: 0xb27c4e, dark: 0x4b3b2e, tip: 0x1f1a17 },
  anim: { amp: [0.45, 0.3, 1.1, 0], pose: [0.3, -0.35, 0.2, 0] } });
// Mountain lion, 0.72 m at the shoulder, 1.07 m head and body, a long tail hanging in a J with a dark tip: plain
// tawny coat, darker back, cream belly; small round head.
export const buildCougar = () => quadruped({ W: 0.72, L: 1.07, leg: 0.3, bw: 0.13, bh: 0.19, tail: 0.75, tailR: 0.04, tailDown: 1.2, head: 0.2, ear: 0.05, earW: 1.2, muzzle: 0.3,
  c: { back: 0x8b6a4b, flank: 0xa37e58, belly: 0xe4dccd, leg: 0xa37e58, dark: 0x2a221d, tip: 0x2a221d },
  anim: { amp: [0.35, 0.3, 0.6, 0], pose: [0.35, 0.6, 0.3, 0], poseMax: 0.6 } });
// American black bear, 0.8 m at the shoulder, 1.34 m nose to rump: a heavy, round body on short thick legs, the head
// carried below the back line, small round ears, a low rise of the back over the shoulders, a stub tail; dark brown,
// darker legs, a tan muzzle (the drawn bear's palette, tools/build_bear.py).
export const buildBear = () => quadruped({ W: 0.8, L: 1.34, leg: 0.27, bw: 0.22, bh: 0.27, tail: 0.1, tailR: 0.04, tailDown: 0.7, head: 0.3, ear: 0.07,
  earW: 1.6, muzzle: 0.5, headY: 0.64, hump: 0.4,
  c: { back: 0x36261b, flank: 0x45301f, belly: 0x50392a, leg: 0x2b201a, dark: 0x1d1714, tip: 0x36261b, muzzle: 0xa8845e, ear: 0x36261b },
  anim: { amp: [0.3, 0.1, 0.85, 0], pose: [0.3, 0.1, 0.35, 0], drop: 0.19 } });

// Brush rabbit, 0.33 m head and body, crouched 0.17 m at the back: grey-brown, short dark-rimmed ears, a small tail
// pale beneath. Bounds fore pair (A) against the hind pair (B); pose raises the head and ears (sitting up).
export function buildRabbit() {
  const back = 0x7a6553, flank = 0x8a7663, nape = 0x7b5a40, belly = 0xc6bfb2, feet = 0x9a856c, rim = 0x3a2e25;
  const head = { part: PART.HEAD, pivot: [0, 0.12, 0.06] };
  const p = [
    ball({ color: back, pos: [0, 0.1, -0.02], scale: [0.065, 0.07, 0.12] }),
    ball({ color: flank, pos: [0, 0.085, -0.05], scale: [0.07, 0.065, 0.08] }),
    ball({ color: belly, pos: [0, 0.06, 0.01], scale: [0.045, 0.035, 0.08] }, 5, 3),
    ball({ color: nape, ...head, pos: [0, 0.15, 0.1], scale: [0.04, 0.042, 0.055] }),
    ...mirror(s => box({ color: nape, ...head, pos: [s * 0.018, 0.21, 0.08], rot: [-0.3, 0, -s * 0.15], scale: [0.016, 0.06, 0.008] })),
    ...mirror(s => box({ color: rim, ...head, pos: [s * 0.018, 0.24, 0.07], rot: [-0.3, 0, -s * 0.15], scale: [0.014, 0.012, 0.009] })),
    ball({ color: belly, part: PART.TAIL, pivot: [0, 0.09, -0.12], pos: [0, 0.095, -0.14], scale: [0.018, 0.018, 0.015] }, 5, 3),
    ...mirror(s => box({ color: feet, part: PART.LEG_A, pivot: [s * 0.025, 0.06, 0.06], pos: [s * 0.025, 0.03, 0.065], scale: [0.014, 0.06, 0.016] })),
    ...mirror(s => box({ color: feet, part: PART.LEG_B, pivot: [s * 0.045, 0.07, -0.06], pos: [s * 0.045, 0.012, -0.03], scale: [0.02, 0.024, 0.08] })),
  ];
  return finish(p, { amp: [0.8, 0.6, 0.35, 0], pose: [1, 0.3, -0.35, 0] });
}
// Black-tailed jackrabbit, 0.55 m head and body, sitting 0.29 m at the back and 0.43 m to the ear tips: a lean
// grizzled grey-buff hare on long legs, very long ears with black tips, a black-topped tail, creamy belly. The fallback
// for jackrabbit.glb (?jackrabbit=proc); bounds fore pair (A) against hind pair (B), pose sits it up (alert).
export function buildJackrabbit() {
  const back = 0x8a7d6b, flank = 0x9d907d, nape = 0x9c8160, belly = 0xe0d9cb, leg = 0xc6b79d, ear = 0x8f8576, tip = 0x1c1814;
  const head = { part: PART.HEAD, pivot: [0, 0.26, 0.06] };
  const p = [
    ball({ color: back, pos: [0, 0.19, -0.04], scale: [0.072, 0.1, 0.15] }),
    ball({ color: flank, pos: [0, 0.13, -0.1], scale: [0.085, 0.09, 0.1] }),
    ball({ color: belly, pos: [0, 0.14, 0.03], scale: [0.05, 0.06, 0.09] }, 5, 3),
    ball({ color: nape, pos: [0, 0.21, 0.06], scale: [0.055, 0.075, 0.065] }),
    ball({ color: nape, ...head, pos: [0, 0.28, 0.1], scale: [0.045, 0.05, 0.07] }),
    ...mirror(s => box({ color: ear, ...head, pos: [s * 0.022, 0.37, 0.07], rot: [-0.2, 0, -s * 0.12], scale: [0.03, 0.12, 0.008] })),
    ...mirror(s => box({ color: tip, ...head, pos: [s * 0.029, 0.43, 0.058], rot: [-0.2, 0, -s * 0.12], scale: [0.026, 0.03, 0.009] })),
    box({ color: tip, part: PART.TAIL, pivot: [0, 0.13, -0.18], pos: [0, 0.14, -0.2], rot: [0.5, 0, 0], scale: [0.03, 0.03, 0.06] }),
    ...mirror(s => box({ color: leg, part: PART.LEG_A, pivot: [s * 0.03, 0.15, 0.08], pos: [s * 0.03, 0.075, 0.085], scale: [0.016, 0.15, 0.018] })),
    ...mirror(s => box({ color: leg, part: PART.LEG_B, pivot: [s * 0.06, 0.11, -0.08], pos: [s * 0.06, 0.012, -0.05], scale: [0.026, 0.024, 0.13] })),
  ];
  return finish(p, { amp: [0.95, 0.4, 0.8, 0], pose: [1, 0.2, -0.35, 0] });
}
// California vole, 0.17 m with the tail: a stocky cylinder of grizzled brown, blue-grey belly, a short dark tail.
export function buildVole() {
  const back = 0x6b5a48, belly = 0x8f8b86, feet = 0xa39b91, tail = 0x3d342d;
  const head = { part: PART.HEAD, pivot: [0, 0.03, 0.03] };
  const p = [
    ball({ color: back, pos: [0, 0.027, -0.01], scale: [0.026, 0.026, 0.055] }),
    ball({ color: belly, pos: [0, 0.018, -0.005], scale: [0.02, 0.014, 0.045] }, 5, 3),
    ball({ color: back, ...head, pos: [0, 0.03, 0.05], scale: [0.021, 0.02, 0.028] }),
    box({ color: tail, pos: [0, 0.02, -0.085], rot: [0.15, 0, 0], scale: [0.006, 0.006, 0.045] }),
    ...mirror(s => box({ color: feet, part: PART.LEG_A, pivot: [s * 0.012, 0.012, 0.025], pos: [s * 0.012, 0.006, 0.027], scale: [0.006, 0.012, 0.008] })),
    ...mirror(s => box({ color: feet, part: PART.LEG_B, pivot: [s * 0.015, 0.012, -0.035], pos: [s * 0.015, 0.006, -0.03], scale: [0.007, 0.012, 0.014] })),
  ];
  return finish(p, { amp: [0.9, 0, 0.35, 0], pose: [1, 0, -0.3, 0] });
}

// Wild turkey, the fallback for turkey.glb (?turkey=proc): a tom 1.1 m bill to tail, 0.95 m to the top of the head,
// dark bronze body on long pink-grey legs, the folded wedge tail, a thin upright neck to a small bare blue head with
// a red wattle, and broad wing slabs (barred) that fold away on the ground (pose) and open for the heavy flush.
export function buildTurkey() {
  const bronze = 0x3b2a1c, sheen = 0x4a3524, rump = 0x2a1e15, tail = 0x4f3a27, leg = 0x9c8580, skin = 0x8fa7c4, red = 0xb02a22, bar = 0xcfc6b4;
  const head = { part: PART.HEAD, pivot: [0, 0.66, 0.16] };
  const wp = s => [s * 0.08, 0.63, 0.13];
  const p = [
    ball({ color: bronze, pos: [0, 0.53, 0], scale: [0.17, 0.17, 0.3] }, 8, 5),
    ball({ color: sheen, pos: [0, 0.6, -0.04], scale: [0.15, 0.1, 0.26] }, 7, 4),
    ball({ color: rump, pos: [0, 0.5, -0.24], scale: [0.11, 0.1, 0.1] }, 6, 4),
    ball({ color: bar, pos: [0, 0.56, -0.02], scale: [0.172, 0.05, 0.12] }, 6, 3),   // the barred secondaries on the folded wing
    box({ color: tail, part: PART.TAIL, pivot: [0, 0.48, -0.25], pos: [0, 0.44, -0.4], rot: [0.35, 0, 0], scale: [0.16, 0.025, 0.3] }),
    // neck and head
    box({ color: bronze, ...head, pos: [0, 0.74, 0.21], rot: [-0.25, 0, 0], scale: [0.06, 0.2, 0.06] }),
    ball({ color: skin, ...head, pos: [0, 0.86, 0.25], scale: [0.04, 0.045, 0.055] }, 6, 4),
    ball({ color: red, ...head, pos: [0, 0.81, 0.27], scale: [0.025, 0.04, 0.025] }, 5, 3),
    cone({ color: 0xc9b99a, ...head, pos: [0, 0.855, 0.31], rot: FWD, scale: [0.014, 0.04, 0.012] }),
    box({ color: 0x15110d, pos: [0, 0.48, 0.2], rot: [0.3, 0, 0], scale: [0.015, 0.14, 0.015] }),   // beard
    ...mirror(s => box({ color: leg, part: s > 0 ? PART.LEG_A : PART.LEG_B, pivot: [s * 0.07, 0.37, 0], pos: [s * 0.07, 0.185, 0.01], scale: [0.025, 0.37, 0.03] })),
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.32, len: 0.55, chord: 0.3, thick: 0.02, dihedral: 0.05, color: sheen, under: bar })).flat(),
  ];
  // wings fold hard on the ground (pose 1.5); the head dips far to peck (amp.z) on the long neck
  return winged(finish(p, { amp: [0.55, 0.25, 0.9, 1.0], pose: [1, 0, 0, 1.5] }), 'meleagris_gallopavo');
}
// California ground squirrel, the fallback for ground_squirrel.glb (?gsquirrel=proc): 0.26 m head and body on short
// legs, mottled grey-brown with a pale mantle and a buff belly, a flattened tail two thirds of the body held out
// behind. pose sits it bolt upright (the sentinel): legs squashed, tail laid back, head kept level.
export function buildGroundSquirrel() {
  const back = 0x6e5e4c, mantle = 0x9a948a, belly = 0xb9a582, tail = 0x7a6b5a, fringe = 0xa9a092, dark = 0x2d241c;
  const head = { part: PART.HEAD, pivot: [0, 0.075, 0.08] }, tp = { part: PART.TAIL, pivot: [0, 0.066, -0.095] };
  const p = [
    ball({ color: back, pos: [0, 0.075, -0.01], scale: [0.052, 0.05, 0.12] }),
    ball({ color: mantle, pos: [0, 0.085, 0.05], scale: [0.048, 0.042, 0.05] }),
    ball({ color: belly, pos: [0, 0.052, 0.0], scale: [0.04, 0.03, 0.09] }, 5, 3),
    ball({ color: back, ...head, pos: [0, 0.09, 0.115], scale: [0.032, 0.032, 0.042] }),
    ball({ color: 0xd8d0c0, ...head, pos: [0, 0.098, 0.13], scale: [0.03, 0.012, 0.022] }, 5, 3),   // the pale eye ring
    ...mirror(s => box({ color: dark, ...head, pos: [s * 0.016, 0.122, 0.1], scale: [0.012, 0.014, 0.006] })),
    ball({ color: tail, ...tp, pos: [0, 0.085, -0.17], rot: [-0.3, 0, 0], scale: [0.03, 0.02, 0.085] }),
    ball({ color: fringe, ...tp, pos: [0, 0.083, -0.18], rot: [-0.3, 0, 0], scale: [0.036, 0.012, 0.08] }, 5, 3),
    ...mirror(s => box({ color: back, part: PART.LEG_A, pivot: [s * 0.023, 0.035, 0.05], pos: [s * 0.023, 0.018, 0.052], scale: [0.014, 0.036, 0.016] })),
    ...mirror(s => box({ color: back, part: PART.LEG_B, pivot: [s * 0.03, 0.03, -0.07], pos: [s * 0.03, 0.012, -0.055], scale: [0.018, 0.024, 0.05] })),
  ];
  return finish(p, { amp: [0.9, 0.5, 0.35, 0], pose: [0.4, -0.3, -0.3, 0] });
}
// Western fence lizard, the fallback for fence_lizard.glb (?lizard=proc): 0.18 m snout to tail tip, grey-brown with
// dark blotches, the blue belly patches, legs splayed. The plain path: legs swing, pose lifts the head (a push-up)
// or lowers it (basking); the reptile template's wave and push-up need the drawn mesh.
export function buildLizard() {
  const back = 0x5e5245, blotch = 0x2c2620, belly = 0x8a8a84, blue = 0x2a4fa0, leg = 0x6a5c4c;
  const head = { part: PART.HEAD, pivot: [0, 0.022, 0.024] }, tp = { part: PART.TAIL, pivot: [0, 0.015, -0.024] };
  const p = [
    ball({ color: back, pos: [0, 0.017, 0.0], scale: [0.011, 0.008, 0.03] }),
    ball({ color: blotch, pos: [0, 0.022, -0.004], scale: [0.006, 0.004, 0.022] }, 5, 3),
    ...mirror(s => ball({ color: blue, pos: [s * 0.008, 0.012, 0.0], scale: [0.004, 0.004, 0.016] }, 5, 3)),
    ball({ color: belly, pos: [0, 0.011, 0.0], scale: [0.009, 0.004, 0.024] }, 5, 3),
    ball({ color: back, ...head, pos: [0, 0.02, 0.038], scale: [0.0085, 0.006, 0.013] }),
    cone({ color: back, ...tp, pos: [0, 0.008, -0.08], rot: [-Math.PI / 2 - 0.08, 0, 0], scale: [0.006, 0.11, 0.006] }),
    ...mirror(s => box({ color: leg, part: s > 0 ? PART.LEG_A : PART.LEG_B, pivot: [s * 0.009, 0.014, 0.017], pos: [s * 0.017, 0.007, 0.019], rot: [0, 0, s * 0.9], scale: [0.004, 0.02, 0.004] })),
    ...mirror(s => box({ color: leg, part: s > 0 ? PART.LEG_B : PART.LEG_A, pivot: [s * 0.01, 0.012, -0.017], pos: [s * 0.019, 0.006, -0.02], rot: [0, 0, s * 0.9], scale: [0.0045, 0.022, 0.0045] })),
  ];
  return finish(p, { amp: [0.6, 0.35, 0.4, 0], pose: [1, 0, -0.3, 0] });
}

// The drawn black-tailed deer (animals.js; buildDeer above is the fallback): "Deer" by Quaternius
// (Ultimate Animated Animal Pack, poly.pizza/m/T6Cs7tmMHJ), CC0, rebuilt by tools/build_deer.py (source,
// licence and the Blender command are in its header): rest pose baked, 0.95 m at the withers, ears 1.3x,
// recoloured with buildDeer's palette (darker brow, small dark eye, tail black on top and at the tip,
// white rump patch), three tiers (lod0 2096, lod1 1000, lod2 ~300 triangles). Each vertex carries the
// procedural rig's part, its pivot (the joint) and the skin weight of that part (aPartW), so the shader
// poses it like buildDeer with the same amp and pose.
// drop 0.49: the doe stands 0.95 m at the withers (belly 0.525 m, leg pivots 0.56-0.60 m), so the procedural deer's
// 0.6 m sank the belly 5-8 cm; 0.49 sets the squashed legs on the ground with the belly just above it.
const DEER = { amp: [0.3, 0.6, 1.5, 0], pose: [0.12, 0, -0.15, 0] };
export async function loadDeerMesh() {
  return loadTiers(new URL('../assets/deer.glb', import.meta.url), { ...DEER, drop: 0.49, gait: true }, { skin: true });
}
// The buck (tools/build_deer.py --buck): the doe 5% larger with a thicker neck and procedural antlers (per-vertex
// _ANTLER 0 off the antler, else 0.05 + 0.95 x the way from burr to tip; _TINE 0 beam, 1 the rear second fork,
// 2 brow tine, 3 burr ring; extras.antler_burr the left burr, the right mirrors in x). The shader (ANIM_ANTLER)
// grows, thickens (velvet) and hides them per instance from aAnim2 (growth, velvet, young); animals.js antlers()
// sets those from the date. The base of the rear second fork (hidden on a young forked-horn) is found here.
export async function loadDeerBuckMesh() {
  const m = await loadTiers(new URL('../assets/deer_buck.glb', import.meta.url), { ...DEER, drop: 0.515, gait: true }, { skin: true });
  const g = m.tiers[0], P = g.attributes.position, A = g.getAttribute('aAntler'), T = g.getAttribute('aTine');
  if (A && T && m.extras.antler_burr) {
    let best = Infinity, fork = null;
    for (let i = 0; i < P.count; i++) if (Math.round(T.getX(i)) === 1 && P.getX(i) > 0 && A.getX(i) < best) { best = A.getX(i); fork = [P.getX(i), P.getY(i), P.getZ(i)]; }
    m.antler = { burr: m.extras.antler_burr, fork: fork || m.extras.antler_burr };
  }
  return m;
}
// Antler calendar (month as a float, 1 = 1 January; brief odocoileus_hemionus_buck.md): each buck casts between
// 1 January and 1 March (u1), regrows in velvet from late April (u2; full length by July) and sheds the velvet late
// August to early September (u3); hard from then to the next cast. So hard in fall and early winter, antlerless in
// late winter and spring, velvet in summer. Returns aAnim2.x and .y for the buck: { growth, velvet }.
export const SEASON_MONTH = { winter: 1.5, spring: 4.5, summer: 7.5, fall: 10.5 };
export function antlerState(month, u1 = 0.5, u2 = 0.5, u3 = 0.5) {
  const cast = 1 + 2 * u1, grow = 4.6 + 0.4 * u2, full = grow + 2.6, strip = 8.6 + 0.4 * u3;
  if (month >= strip || month < cast) return { growth: 1, velvet: 0 };
  if (month < grow) return { growth: 0, velvet: 0 };
  return { growth: 0.15 + 0.85 * Math.min(1, Math.max(0, (month - grow) / (full - grow))), velvet: 1 };
}

// Gray fox and coyote (tools/build_fox.py, build_coyote.py; Quaternius CC0): the quadruped template on the plain
// path like the doe. drop: leg pivots x (1 - pose.x), the squashed legs on the ground (fox belly 0.21 m, coyote 0.31 m).
// Skinned since 2026-10-30 (tools/rig_quadruped.py; the leg engine, gait.js): the part rig's constants stay for the fallback.
export const loadFoxMesh = () => loadTiers(new URL('../assets/fox.glb', import.meta.url),
  { amp: [0.5, 0.35, 1.0, 0], pose: [0.3, -0.25, 0.2, 0], drop: 0.17, gait: true }, { skin: true });
const COYOTE = { amp: [0.45, 0.3, 1.1, 0], pose: [0.3, -0.35, 0.2, 0], drop: 0.26, gait: true };
export const loadCoyoteMesh = pipelineOr('canis_latrans', () => loadTiers(new URL('../assets/coyote.glb', import.meta.url), { ...COYOTE }, { skin: true }),
  () => loadTiers(new URL('../assets/fauna/canis_latrans.glb', import.meta.url), { ...COYOTE }, { skin: true }));

// A built GLB (tools/build_*.py): meshes lod0-lod2 with COLOR_0 and the custom attributes _PART, _PARTW, _PIVOT
// (and _COLORB, a second colour set for a variant), the rig's parent pivots in the file's extras.rig.
// keepNormals: keep the file's normals (a textured tier drawn smooth); maps: each tier's base-colour texture or null.
// skin: load the clip set named by extras.skin.clips (a sibling <clips>.json and .bin) and draw the model skinned (see the
// header); a missing or failed clip set leaves the part rig in charge, with a warning.
async function loadTiers(url, model, { keepNormals = false, skin = false } = {}) {
  const gltf = await new GLTFLoader().loadAsync(url.href);
  const rename = { _part: 'aPart', _partw: 'aPartW', _pivot: 'aPivot', _colorb: 'aColorB', _antler: 'aAntler', _tine: 'aTine', _blue: 'aBlue' };
  const maps = [];
  const tiers = ['lod0', 'lod1', 'lod2'].map(n => {
    const o = gltf.scene.getObjectByName(n), g = o.geometry;
    for (const [a, b] of Object.entries(rename)) { const at = g.getAttribute(a); if (at) { g.setAttribute(b, at); g.deleteAttribute(a); } }
    if (!keepNormals || !g.getAttribute('normal')) g.computeVertexNormals();
    maps.push(o.material?.map || null);
    return g;
  });
  const extras = gltf.parser.json.extras || {};
  const out = { tiers, maps, tris: tiers.map(g => g.index.count / 3), weighted: true, extras, ...model };
  if (skin && extras.skin?.clips && tiers.every(g => g.getAttribute('skinIndex') && g.getAttribute('skinWeight'))) {
    const liveRows = extras.skin.legs ? LIVE_ROWS : 0;
    try { out.skin = await loadClips(new URL(`${extras.skin.clips}`, url), extras.skin, liveRows); out.drop = 0; }
    catch (e) {
      if (extras.skin.legs) { out.skin = restOnlySkin(extras.skin, liveRows); out.drop = 0; console.warn(`${url.pathname}: clip set ${extras.skin.clips} failed to load; the leg engine draws it live, the far tier at rest`, e); }
      else console.warn(`${url.pathname}: clip set ${extras.skin.clips} failed to load; the part rig draws it`, e);
    }
    // the leg engine's skeleton (tools/rig_quadruped.py; gait.js): the quadrupeds whose pose is computed live into the
    // clip texture's live rows, the far tier on the engine's baked cycles; pose is the engine's (a crouch, then bedded)
    // a clip set baked on a wider skeleton than this file's (the hero's, with its ears: hero.js) poses on the hero's skeleton
    let sk = extras.skin;
    if (out.skin?.joints && out.skin.joints.length !== sk.joints.length) {
      const hs = await heroSkinFor(extras.species, out.skin.joints.length).catch(() => null);
      if (hs) sk = hs; else console.warn(`${url.pathname}: clip set ${out.skin.joints.length} joints wide, the skeleton ${sk.joints.length}`);
    }
    if (out.skin && sk.legs) { out.legs = skeletonOf(sk); out.poseMax = 1; out.live = out.skin.live; }
  }
  return out;
}
// A skin with no clip set (the baked cycles missing): one identity frame, so the far tier stands at rest and the engine
// draws the near tier live.
function restOnlySkin(sk, liveRows = 0) {
  const n = sk.joints.length, w = n * 3, rows = 1 + liveRows, data = new Float32Array(w * rows * 4);
  for (let r = 0; r < rows; r++) for (let j = 0; j < n; j++) { const b = (r * w + j * 3) * 4; data[b] = 1; data[b + 5] = 1; data[b + 10] = 1; }
  const tex = new THREE.DataTexture(data, w, rows, THREE.RGBAFormat, THREE.FloatType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const index = { joints: sk.joints, joint_rest: sk.joint_rest, scale: 1, clips: { Idle: { first: 0, count: 1, loop: false, duration: 0 } } };
  const headIdx = sk.joints.map((nm, i) => /^(Neck|Head|Ear)/.test(nm) ? i : -1).filter(i => i >= 0);
  const head = headIdx.length ? { first: headIdx[0], last: headIdx[headIdx.length - 1], set: headIdx, pivot: sk.joint_rest[headIdx[0]] } : null;
  const live = liveRows ? { tex, data, base: 1, rows: liveRows, width: w } : null;
  return { index, tex, names: ['Idle'], clip: { Idle: 0 }, table: [index.clips.Idle], joints: sk.joints, head, legs: null, texScale: 1, ratio: 1, live, key: `rest${n}${liveRows ? ':live' : ''}` };
}
const halfToFloat = h => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff; return e === 0 ? s * Math.pow(2, -14) * (m / 1024) : e === 31 ? (m ? NaN : s * Infinity) : s * Math.pow(2, e - 15) * (1 + m / 1024); };
// The clip set (tools/bake_clips.py): the index and the texture, shared by every model of the skeleton (the buck reuses the
// doe's; its translation column is scaled by its own extras.skin.scale over the texture's). The index's clips become a GLSL
// constant table (first frame, frame count, loop) in clip order; `clip` maps names to indices for the drive.
const clipCache = new Map();
// liveRows: rows appended after the clips' frames for the leg engine's live poses (the texture then RGBA32F, the clips
// decoded from half floats): skin.live = { tex, data, base, rows, width }
async function loadClips(base, skinExtras, liveRows = 0) {
  const key = `${base.href}|${liveRows}`;
  if (!clipCache.has(key)) clipCache.set(key, (async () => {
    const [index, bin] = await Promise.all([fetch(`${base.href}.json`).then(r => { if (!r.ok) throw new Error(`${r.status} ${base.href}.json`); return r.json(); }),
      fetch(`${base.href}.bin`).then(r => { if (!r.ok) throw new Error(`${r.status} ${base.href}.bin`); return r.arrayBuffer(); })]);
    const half = index.format !== 'rgba32f';
    let data = half ? new Uint16Array(bin) : new Float32Array(bin), type = half ? THREE.HalfFloatType : THREE.FloatType, rows = index.height;
    if (data.length !== index.width * index.height * 4) throw new Error(`clip texture ${base.href}.bin: ${data.length} values for ${index.width}x${index.height}`);
    let live = null;
    if (liveRows > 0) {
      rows += liveRows; const src = data, w = index.width; data = new Float32Array(w * rows * 4); type = THREE.FloatType;
      for (let i = 0; i < src.length; i++) data[i] = half ? halfToFloat(src[i]) : src[i];
      for (let r = index.height; r < rows; r++) for (let j = 0; j < w / 3; j++) { const b = (r * w + j * 3) * 4; data[b] = 1; data[b + 5] = 1; data[b + 10] = 1; }   // at rest until written
      live = { data, base: index.height, rows: liveRows, width: w };
    }
    const tex = new THREE.DataTexture(data, index.width, rows, THREE.RGBAFormat, type);
    tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true; tex.name = `${base.pathname} bones`;
    if (live) live.tex = tex;
    const names = Object.keys(index.clips), clip = Object.fromEntries(names.map((n, i) => [n, i]));
    const table = names.map(n => index.clips[n]);
    // the head chain (neck, head, ears: contiguous in the skin order) and the neck base, for the player's look (PLAYER_HEAD)
    const headIdx = index.joints.map((n, i) => /^(Neck|Head|Ear)/.test(n) ? i : -1).filter(i => i >= 0);
    // a set, not a range: the ears (Ear.L, Ear.R) come after the legs and the tail in a hero skeleton (indices 20, 21)
    const head = headIdx.length ? { first: headIdx[0], last: headIdx[headIdx.length - 1], set: headIdx, pivot: index.joint_rest?.[headIdx[0]] || [0, 0, 0] } : null;
    // the bend (SKIN_BODY, bendOf): each joint's role (1 a fore leg, 2 a hind leg, 0 the rest), the fore and hind hoof's
    // rest z (their lever round the turning centre), the hips' and the neck base's z (the spine's bend runs between them)
    // and the standing reference frame (Idle's first) a leg's swing is measured from
    const jz = n => index.joint_rest?.[index.joints.indexOf(n)]?.[2];
    const roles = index.joints.map(n => /^(FrontShoulder|FrontUpperLeg|FrontLowerLeg|IKFrontLeg|FF\.|PoleTarget\.)/.test(n) ? 1 : /^(BackShoulder|BackLeg|BackUpperLeg|BackLowerLeg|IKBackLeg|FFB\.|PoleTargetBack)/.test(n) ? 2 : 0);
    const legs = roles.some(r => r) ? { roles, legZ: [jz('FF.L') ?? 0.33, jz('FFB.L') ?? -0.45], hipZ: jz('BackShoulder.L') ?? -0.27, neckZ: (head && index.joint_rest?.[head.first]?.[2]) ?? 0.4, ref: index.clips.Idle?.first ?? 0 } : null;
    return { index, tex, names, clip, table, joints: index.joints, head, legs, live, texScale: index.scale, key: `${index.width}x${index.height}|${table.map(c => `${c.first},${c.count},${c.loop ? 1 : 0}`).join(';')}|${legs ? roles.join('') : ''}${live ? '|live' : ''}` };
  })());
  const shared = await clipCache.get(key);
  return { ...shared, ratio: (skinExtras.scale || shared.texScale) / shared.texScale };
}

// Rig constants per drawn species (radians unless noted). Pivots come from the GLB (extras.rig) so a rebuild
// that moves a joint needs no change here. Keys (GLSL const float rig_<key>):
//   spine, spinePhase  chest flex with the bound (amplitude, phase against the fore legs)
//   sit                chest pitch up as pose goes to 1;  foreFold  fore legs folding to the chest on pose
//   tipLag, tipWave, tipCurl   tail tip: lagged flick (aAnim2.y), wave with the gait, extra curl on pose
//   abduct             legs splayed sideways by aAnim2.x (climbing)
//   bob                head nod with each step (twice per stride)
//   handLag, handAmp   hand phase lag behind the arm and its stroke relative to the arm's;  bow  hands and arms
//                      droop by aAnim2.x (a set-wing glide);  spread  tail fans out by aAnim2.y (x scale)
//   collapse           1: the wing cards shrink into the shoulder as pose goes to 1
//   ground             1: RIG_GROUND (the ground raven): aAnim2 = (wing flick, head yaw, hop, -);  flickLift,
//                      flickOpen  the folded wing's lift (about the body axis) and swing out (about the vertical)
//                      at the shoulder for a flick of 1 (the hand follows by bow, negative: further than the arm)
//   turnFore           1: the stepping turn of the small walkers (PART_TURN.rodent; aAnim2.z, free on the rodent
//                      template): the fore pair's swing turned about the vertical by aAnim2.z, the hind pair's fore-aft
//                      swing scaled by its cosine (a standing rabbit pivots on its hind feet)
//   turnHead           1: a ground bird's head leads its turn (PART_TURN.bird; aAnim2.z, free on the bird template)
const RIG = {
  // California scrub-jay (tools/build_scrubjay.py): hops on the ground, perches, short rowing flights
  jay: { amp: [0.35, 0.35, 0.4, 1.0], pose: [1, 0.15, 0, 0.2],
    k: { handLag: 0.7, handAmp: 0.8, bow: 0.25, spread: 0.6, collapse: 1, bob: 0 } },
  // California quail (tools/build_quail.py): walks with a nod, whirrs up and glides on bowed wings
  quail: { amp: [0.9, 0.25, 0.5, 1.0], pose: [1, 0, 0, 0.2],
    k: { handLag: 0.6, handAmp: 0.7, bow: 0.35, spread: 0.5, collapse: 1, bob: 0.12, turnHead: 1 } },
  // Mountain quail (tools/build_mountain_quail.py): the California quail's template and constants; the plumes are HEAD
  // geometry, so they nod and dip with it
  mquail: { amp: [0.9, 0.25, 0.5, 1.0], pose: [1, 0, 0, 0.2],
    k: { handLag: 0.6, handAmp: 0.7, bow: 0.35, spread: 0.5, collapse: 1, bob: 0.12, turnHead: 1 } },
  // Western gray squirrel (tools/build_squirrel.py): bounds, sits up, flicks and curls the plume, climbs
  squirrel: { amp: [0.9, 0.5, 0.35, 0], pose: [1, 0.95, 0.75, 0],
    k: { spine: 0.28, spinePhase: 1.2, sit: 0.7, foreFold: 1.1, tipLag: 0.7, tipWave: 0.25, tipCurl: 1.1, abduct: 0.9, turnFore: 1 } },
  // Steller's jay (tools/build_stellersjay.py): the scrub-jay's hops, perches and rowing flights, in the conifers
  stjay: { amp: [0.35, 0.35, 0.4, 1.0], pose: [1, 0.15, 0, 0.2],
    k: { handLag: 0.7, handAmp: 0.8, bow: 0.25, spread: 0.6, collapse: 1, bob: 0 } },
  // The soarers are flight meshes, wings spread and never folded (collapse 0); amp and pose as buildHawk and
  // buildVulture, so the client's soaring, flapping and stooping drive them unchanged. The arm turns at the
  // shoulder, the hand at the wrist a little behind it (handLag) and a little further (handAmp); aAnim2.x bows
  // both (the red-tail's hands droop as it tucks into a stoop), aAnim2.y closes (negative) or fans the tail.
  // Red-tailed hawk (tools/build_redtail.py): soars on broad flat wings, flaps in short bursts, sweeps them back to stoop
  hawk: { amp: [0, 0.15, 0.3, 0.6], pose: [1, -0.2, 0, 1.4],
    k: { handLag: 0.5, handAmp: 1.15, bow: 0.6, spread: 0.6, collapse: 0, bob: 0 } },
  // Turkey vulture (tools/build_vulture.py): circles and glides on its raised V, teeters, hardly ever flaps
  vulture: { amp: [0, 0.15, 0.25, 0.45], pose: [1, 0, 0, 1.3],
    k: { handLag: 0.5, handAmp: 1.15, bow: 0.4, spread: 0.5, collapse: 0, bob: 0 } },
  // Mountain lion (tools/build_cougar.py): the quadruped template with the outer tail as TAIL_TIP (child of the tail),
  // so it takes the rig path. aAnim2.y twitches the tip (stalking, crouched), the tip waves a little with the stride
  // and curls up on pose. pose squashes the legs for the stalk and the crouch; past ~0.6 the elbows sink, so
  // animals.js keeps it there (poseMax). drop: leg pivots 0.29 m x (1 - 0.35). The brief's tail pose (-0.2) is +0.6
  // here: the J of the tail reaches the ground standing, so as the body drops the tail swings back and the tip curls
  // up (tipCurl) to keep it out of the ground.
  lion: { amp: [0.35, 0.3, 0.6, 0], pose: [0.35, 0.6, 0.3, 0], drop: 0.19, poseMax: 0.6, gait: true,
    k: { tipLag: 0.55, tipWave: 0.25, tipCurl: 0.6, bob: 0.04, foreFold: 0, abduct: 0, spine: 0, sit: 0 } },
  // American black bear (tools/build_bear.py): the quadruped template with a stub tail (no TAIL_TIP), on the rig path for
  // its constants. A short leg swing (amp.x) at a long amble; the head dips far (amp.z) to sniff, dig and forage, and
  // nods a little with each step (bob); pose 1 is bedded (legs folded, belly down, head lowered). drop: the leg pivots
  // 0.27 m x (1 - 0.3), the file's extras.rig.drop.
  bear: { amp: [0.3, 0.1, 0.85, 0], pose: [0.3, 0.1, 0.35, 0], drop: 0.19, gait: true,
    k: { tipLag: 0, tipWave: 0, tipCurl: 0, bob: 0.05, foreFold: 0, abduct: 0, spine: 0, sit: 0 } },
  // Brush rabbit (tools/build_rabbit.py): template R with a chest and a stub tail (no tip). Bounds fore pair against
  // hind pair, the chest flexing; pose sits it up on its haunches (alert), the head kept about level; flick nibbles
  // and flashes the white tail.
  rabbit: { amp: [0.8, 0.6, 0.35, 0], pose: [1, 0.3, 0.4, 0],
    k: { spine: 0.16, spinePhase: 1.2, sit: 0.55, foreFold: 0.5, tipLag: 0, tipWave: 0, tipCurl: 0, abduct: 0, turnFore: 1 } },
  // Black-tailed jackrabbit (tools/build_jackrabbit.py): the brush rabbit's template on a hare (chest, no tail tip),
  // with a longer reach in the bound (amp.x) and more chest flex; flick dips the head much further (amp.z: the nose
  // to the grass from the raised fore body when feeding).
  // animals.js also drives pose below 0 for the day rest: the chest pitched down, the forelegs reaching forward and
  // the head tilted back up, a low hunch with the ears still up (there is no ears part to lay them flat).
  jackrabbit: { amp: [0.95, 0.4, 0.85, 0], pose: [1, 0.2, 0.4, 0],
    k: { spine: 0.26, spinePhase: 1.2, sit: 0.5, foreFold: 0.5, tipLag: 0, tipWave: 0, tipCurl: 0, abduct: 0, turnFore: 1 } },
  // California vole (tools/build_vole.py): template R without a tail part (too short; it stays with the body).
  // Scurries in quick small steps; pose lifts the chest to sit up and eat; flick dips the head to clip grass.
  vole: { amp: [0.9, 0, 0.35, 0], pose: [1, 0, 0.45, 0],
    k: { spine: 0.15, spinePhase: 1.2, sit: 0.6, foreFold: 0.8, tipLag: 0, tipWave: 0, tipCurl: 0, abduct: 0, turnFore: 1 } },
  // Common raven on the ground (tools/build_raven_ground.py): walks (legs alternate) and hops (together, aAnim2.z),
  // pecks and caches (flick dips the head, the tail lifts a little), turns its head (aAnim2.y) and flicks its folded
  // wings (aAnim2.x). The folded wings never collapse (collapse 0) and gait never flaps them (amp.w 0); pose does
  // nothing (the ambient ravens keep pose 1 on the ground for the flying model's folded wings).
  ravenGround: { amp: [0.55, 0.3, 0.6, 0], pose: [1, 0, 0, 0],
    k: { handLag: 0, handAmp: 0, bow: -0.6, spread: 0, collapse: 0, bob: 0.1, ground: 1, flickLift: 0.42, flickOpen: 0.38 } },
  // Wild turkey (tools/build_turkey.py): the quail's template and constants on a bird ten times its weight. Walks with
  // the head nodding (bob) on the long neck, pecks far down (amp.z), scratches (a leg kicked back); the flush is a
  // short heavy flight on the wing cards, which collapse into the shoulder on the ground (collapse 1). aAnim2 = (wing
  // bow, tail spread, -, hen): the hen's colour set (_COLORB) at 0.8 scale (animals.js).
  turkey: { amp: [0.55, 0.25, 0.9, 1.0], pose: [1, 0, 0, 0.2],
    k: { handLag: 0.6, handAmp: 0.7, bow: 0.35, spread: 0.5, collapse: 1, bob: 0.12, turnHead: 1 } },
  // California ground squirrel (tools/build_ground_squirrel.py): the rodent template with the build lane's sit-up
  // constants (the entry's rig_notes): pose 1 is the sentinel bolt upright (sit 1.25 rad, the fore legs folded to the
  // chest, the tail laid out behind on the ground, the head pitched back to level), the rump down by drop.
  groundSquirrel: { amp: [0.9, 0.5, 0.35, 0], pose: [0.4, -0.3, 1.05, 0], drop: 0.016,
    k: { spine: 0.2, spinePhase: 1.2, sit: 1.25, foreFold: 2.2, tipLag: 0.6, tipWave: 0.25, tipCurl: 0.2, abduct: 0, turnFore: 1 } },
  // Western fence lizard (tools/build_fence_lizard.py): the reptile template (RIG_REPTILE below). amp.x the legs'
  // swing; k: wave (m of lateral offset at the tail tip at a sprint), waveK (rad of phase along the body), envS (the
  // wave's envelope at the snout), pushPitch (rad, the fore body about the hips at the top of a push-up), baskAbduct
  // (rad, legs splayed further when flat), squash (the back toward the belly when flat), legLift (rad, the foot
  // raised on the forward swing), hindK (hind legs' swing against the fore's), bend (m at the tail tip for a C-bend
  // of 1), flickYaw (rad of head turn for a flick of 1), tipLag (rad of tail-tip whip for aAnim2.y 1). The basking drop
  // is the file's (extras.rig.drop) and is done in the shader, so animals.js lowers nothing (drop 0).
  lizard: { amp: [0.8, 0.35, 0.4, 0], pose: [1, 0, 0, 0],
    k: { wave: 0.024, waveK: 5.03, envS: 0.2, pushPitch: 0.35, baskAbduct: 0.5, squash: 0.25, legLift: 0.4, hindK: 1.3, bend: 0.05,
      flickYaw: 0.5, tipLag: 0.6 } },
  // A tile's own reptiles (tools/build_reptile.py; loadFaunaModel): the reptile template on two archetypes, written for a
  // 0.18 m body as the fence lizard's (the lengths, wave and bend, are scaled to the model's own length_m at load).
  // sprawler: the crocodilians and the large lizards, a slower, heavier sprawl than the fence lizard's, the wave
  //           mostly in the tail (envS low), a little squash basking flat; push-ups as the fence lizard's (an agama bobs;
  //           animals.js drives one only for the iguanians, fauna.json `pushup`)
  // tortoise: a rigid shell (no wave, no bend, no squash), short leg swings with a high lift, the head turning
  sprawler: { amp: [0.6, 0.3, 0.35, 0], pose: [1, 0, 0, 0],
    k: { wave: 0.02, waveK: 4.0, envS: 0.1, pushPitch: 0.3, baskAbduct: 0.35, squash: 0.12, legLift: 0.35, hindK: 1.2, bend: 0.04,
      flickYaw: 0.45, tipLag: 0.5 } },
  tortoise: { amp: [0.45, 0, 0.3, 0], pose: [1, 0, 0, 0],
    k: { wave: 0, waveK: 0, envS: 0, pushPitch: 0, baskAbduct: 0.15, squash: 0, legLift: 0.45, hindK: 1.0, bend: 0,
      flickYaw: 0.5, tipLag: 0 } },
  // A tile's own snakes (tools/build_snake.py; loadFaunaModel; SNAKE_BODY): the body straight along +z, bent along its
  // centreline. Everything is in the body's own length or diameter or in radians, so no constant is per species:
  // waveA (rad) the heading's swing along the body at a full crawl, waveN the waves along the body then (lateral
  // undulation: the wave stands in the ground's frame as the body slides through it); restA, restN the gentle S of a
  // body lying still; envH the swing at the head over the body's (the head leads, steadier); coilR the coil's inner radius
  // and coilGap the loops' pitch, in diameters; bendA (rad) the heading's change snout to tail in a turn of 1; lift (of
  // the length) the fore body raised when alert; flickYaw (rad) the head's turn about the neck.
  snake: { amp: [0, 0, 0, 0], pose: [0, 0, 0, 0],
    k: { flickYaw: 0.5, waveA: 0.65, waveN: 1.35, restA: 0.32, restN: 0.75, envH: 0.35, coilR: 1.3, coilGap: 1.06, bendA: 1.4, lift: 0.07 } },
  // ---- the Hoh rain forest batch (2026-11-05; docs/animal-library.md "The Hoh rain forest batch"). Each is drawn with its
  // template's constants (its build script keeps that template's parts, pivots and extras.rig keys).
  // Roosevelt elk, bull and cow (tools/build_elk.py): skinned on the leg engine (tools/rig_quadruped.py, unguligrade); the
  // part rig's constants (the bear's template Q, the head and neck with the antlers as HEAD) only for the fallback
  elkBull: { amp: [0.3, 0.2, 1.3, 0], pose: [0.12, 0, -0.15, 0], drop: 0.51, gait: true,
    k: { tipLag: 0, tipWave: 0, tipCurl: 0, bob: 0.03, foreFold: 0, abduct: 0, spine: 0, sit: 0 } },
  elkCow: { amp: [0.3, 0.2, 1.3, 0], pose: [0.12, 0, -0.15, 0], drop: 0.46, gait: true,
    k: { tipLag: 0, tipWave: 0, tipCurl: 0, bob: 0.03, foreFold: 0, abduct: 0, spine: 0, sit: 0 } },
  // bobcat (tools/build_bobcat.py, the lion's mesh with a stub tail): the bear's template constants, a cat's head dip
  bobcat: { amp: [0.35, 0.2, 0.7, 0], pose: [0.35, 0.3, 0.3, 0], drop: 0.11, gait: true,
    k: { tipLag: 0, tipWave: 0, tipCurl: 0, bob: 0.04, foreFold: 0, abduct: 0, spine: 0, sit: 0 } },
  // river otter (tools/build_otter.py): the lion's template (the long tail with its tip as a child), low on short legs
  otter: { amp: [0.45, 0.35, 0.6, 0], pose: [0.3, 0.3, 0.2, 0], drop: 0.03, gait: true,
    k: { tipLag: 0.6, tipWave: 0.35, tipCurl: 0.2, bob: 0.03, foreFold: 0, abduct: 0, spine: 0, sit: 0 } },
  // snowshoe hare (tools/build_snowshoe_hare.py, the CC0 rabbit as a hare): the brush rabbit's template and constants
  hare: { amp: [0.85, 0.5, 0.45, 0], pose: [1, 0.25, 0.4, 0],
    k: { spine: 0.2, spinePhase: 1.2, sit: 0.55, foreFold: 0.5, tipLag: 0, tipWave: 0, tipCurl: 0, abduct: 0, turnFore: 1 } },
  // Douglas squirrel (tools/build_douglas_squirrel.py, the gray squirrel's mesh): the gray squirrel's constants
  dsquirrel: { amp: [0.9, 0.5, 0.35, 0], pose: [1, 0.95, 0.75, 0],
    k: { spine: 0.28, spinePhase: 1.2, sit: 0.7, foreFold: 1.1, tipLag: 0.7, tipWave: 0.25, tipCurl: 0.9, abduct: 0.9, turnFore: 1 } },
  // Townsend's chipmunk (tools/build_chipmunk.py, the ground squirrel's mesh): its sit-up a little lower
  chipmunk: { amp: [0.9, 0.5, 0.35, 0], pose: [0.4, -0.3, 0.9, 0], drop: 0.01,
    k: { spine: 0.2, spinePhase: 1.2, sit: 1.0, foreFold: 1.8, tipLag: 0.6, tipWave: 0.3, tipCurl: 0.3, abduct: 0, turnFore: 1 } },
  // deer mouse (tools/build_deer_mouse.py, the vole's mesh with a long tail): the vole's, the tail swinging with the flick
  deermouse: { amp: [0.9, 0.35, 0.35, 0], pose: [1, 0.2, 0.45, 0],
    k: { spine: 0.15, spinePhase: 1.2, sit: 0.6, foreFold: 0.8, tipLag: 0, tipWave: 0, tipCurl: 0, abduct: 0, turnFore: 1 } },
  // the perching birds of the conifers (tools/build_songbird.py): the Steller's jay's template and constants
  wren: { amp: [0.35, 0.45, 0.4, 1.0], pose: [1, 0.25, 0, 0.2],
    k: { handLag: 0.7, handAmp: 0.8, bow: 0.2, spread: 0.4, collapse: 1, bob: 0.06 } },
  grayjay: { amp: [0.35, 0.35, 0.4, 1.0], pose: [1, 0.15, 0, 0.2],
    k: { handLag: 0.7, handAmp: 0.8, bow: 0.3, spread: 0.6, collapse: 1, bob: 0 } },
  chickadee: { amp: [0.35, 0.35, 0.45, 1.0], pose: [1, 0.15, 0, 0.2],
    k: { handLag: 0.7, handAmp: 0.8, bow: 0.2, spread: 0.5, collapse: 1, bob: 0.04 } },
  owl: { amp: [0.2, 0.2, 0.5, 0.9], pose: [1, 0.1, 0, 0.2],
    k: { handLag: 0.6, handAmp: 0.9, bow: 0.4, spread: 0.5, collapse: 1, bob: 0 } },
  kingfisher: { amp: [0.25, 0.35, 0.5, 1.0], pose: [1, 0.2, 0, 0.2],
    k: { handLag: 0.6, handAmp: 0.8, bow: 0.2, spread: 0.5, collapse: 1, bob: 0 } },
  // bald eagle (tools/build_bald_eagle.py, a flight mesh on the red-tail's template): flat plank wings, slow deep beats
  eagle: { amp: [0, 0.12, 0.3, 0.55], pose: [1, -0.2, 0, 1.3],
    k: { handLag: 0.5, handAmp: 1.1, bow: 0.45, spread: 0.5, collapse: 0, bob: 0 } },
  // American crow on the ground (tools/build_crow_ground.py, the ground raven's mesh): the ground raven's constants
  crowGround: { amp: [0.55, 0.3, 0.6, 0], pose: [1, 0, 0, 0],
    k: { handLag: 0, handAmp: 0, bow: -0.6, spread: 0, collapse: 0, bob: 0.1, ground: 1, flickLift: 0.42, flickOpen: 0.38 } },
  // great blue heron (tools/build_heron.py, the turkey's template): a slow stalk with the head nodding, the strike a far
  // swing of the whole neck (amp.z), the heavy flight on the wing cards
  heron: { amp: [0.4, 0.2, 1.1, 1.0], pose: [1, 0, 0, 0.2],
    k: { handLag: 0.6, handAmp: 0.7, bow: 0.35, spread: 0.4, collapse: 1, bob: 0.08, turnHead: 1 } },
  // common merganser (tools/build_merganser.py): swims (the legs paddle under the water), dips its head, flies fast
  merganser: { amp: [0.5, 0.25, 0.6, 1.0], pose: [1, 0, 0, 0.2],
    k: { handLag: 0.5, handAmp: 0.6, bow: 0.25, spread: 0.4, collapse: 1, bob: 0.05, turnHead: 1 } },
  // western red-backed salamander and ensatina (tools/build_salamander.py, build_ensatina.py): the reptile template, a
  // slower, gentler sprawl with a wider wave; no push-up (animals.js never drives one)
  salamander: { amp: [0.7, 0.3, 0.3, 0], pose: [1, 0, 0, 0],
    k: { wave: 0.012, waveK: 5.03, envS: 0.25, pushPitch: 0.2, baskAbduct: 0.35, squash: 0.15, legLift: 0.35, hindK: 1.2, bend: 0.03,
      flickYaw: 0.4, tipLag: 0.5 } },
  ensatina: { amp: [0.7, 0.3, 0.3, 0], pose: [1, 0, 0, 0],
    k: { wave: 0.012, waveK: 5.03, envS: 0.25, pushPitch: 0.2, baskAbduct: 0.35, squash: 0.15, legLift: 0.4, hindK: 1.2, bend: 0.03,
      flickYaw: 0.4, tipLag: 0.5 } },
  // ---- the second Hoh batch (2026-11-06): the same templates. The perching birds (tools/build_songbird.py): the Steller's
  // jay's; the thrushes and the starling run and peck on the ground (a deeper peck), the owls sit still
  robin: { amp: [0.4, 0.35, 0.5, 1.0], pose: [1, 0.15, 0, 0.2], k: { handLag: 0.7, handAmp: 0.8, bow: 0.25, spread: 0.5, collapse: 1, bob: 0.04 } },
  starling: { amp: [0.45, 0.3, 0.5, 1.0], pose: [1, 0.1, 0, 0.2], k: { handLag: 0.7, handAmp: 0.8, bow: 0.25, spread: 0.5, collapse: 1, bob: 0.04 } },
  vthrush: { amp: [0.4, 0.35, 0.5, 1.0], pose: [1, 0.15, 0, 0.2], k: { handLag: 0.7, handAmp: 0.8, bow: 0.25, spread: 0.5, collapse: 1, bob: 0.04 } },
  junco: { amp: [0.35, 0.4, 0.45, 1.0], pose: [1, 0.2, 0, 0.2], k: { handLag: 0.7, handAmp: 0.8, bow: 0.25, spread: 0.5, collapse: 1, bob: 0.04 } },
  kinglet: { amp: [0.35, 0.35, 0.45, 1.0], pose: [1, 0.15, 0, 0.2], k: { handLag: 0.7, handAmp: 0.8, bow: 0.25, spread: 0.5, collapse: 1, bob: 0.04 } },
  flycatcher: { amp: [0.3, 0.3, 0.4, 1.0], pose: [1, 0.15, 0, 0.2], k: { handLag: 0.7, handAmp: 0.8, bow: 0.25, spread: 0.5, collapse: 1, bob: 0.04 } },
  screechowl: { amp: [0.2, 0.2, 0.5, 0.9], pose: [1, 0.1, 0, 0.2], k: { handLag: 0.6, handAmp: 0.9, bow: 0.4, spread: 0.5, collapse: 1, bob: 0 } },
  sawwhet: { amp: [0.2, 0.2, 0.5, 0.9], pose: [1, 0.1, 0, 0.2], k: { handLag: 0.6, handAmp: 0.9, bow: 0.4, spread: 0.5, collapse: 1, bob: 0 } },
  // the flight meshes (tools/build_soarer.py): the osprey and the small raptors on the hawk's constants, the gulls on the vulture's
  osprey: { amp: [0, 0.15, 0.3, 0.65], pose: [1, -0.2, 0, 1.4], k: { handLag: 0.5, handAmp: 1.15, bow: 0.5, spread: 0.6, collapse: 0, bob: 0 } },
  sharpie: { amp: [0, 0.2, 0.3, 0.75], pose: [1, -0.2, 0, 1.4], k: { handLag: 0.45, handAmp: 1.1, bow: 0.4, spread: 0.7, collapse: 0, bob: 0 } },
  merlin: { amp: [0, 0.15, 0.3, 0.75], pose: [1, -0.2, 0, 1.4], k: { handLag: 0.4, handAmp: 1.05, bow: 0.4, spread: 0.5, collapse: 0, bob: 0 } },
  gwgull: { amp: [0, 0.15, 0.25, 0.55], pose: [1, 0, 0, 1.3], k: { handLag: 0.5, handAmp: 1.1, bow: 0.35, spread: 0.4, collapse: 0, bob: 0 } },
  cagull: { amp: [0, 0.15, 0.25, 0.55], pose: [1, 0, 0, 1.3], k: { handLag: 0.5, handAmp: 1.1, bow: 0.35, spread: 0.4, collapse: 0, bob: 0 } },
  wegull: { amp: [0, 0.15, 0.25, 0.55], pose: [1, 0, 0, 1.3], k: { handLag: 0.5, handAmp: 1.1, bow: 0.35, spread: 0.4, collapse: 0, bob: 0 } },
  // the mallard (tools/build_mallard.py) as the merganser; the sooty grouse (tools/build_grouse.py) on the turkey's template
  mallard: { amp: [0.5, 0.3, 0.6, 1.0], pose: [1, 0, 0, 0.2],
    k: { handLag: 0.5, handAmp: 0.6, bow: 0.25, spread: 0.4, collapse: 1, bob: 0.05, turnHead: 1 } },
  grouse: { amp: [0.6, 0.25, 0.7, 1.0], pose: [1, 0, 0, 0.2],
    k: { handLag: 0.6, handAmp: 0.7, bow: 0.35, spread: 0.5, collapse: 1, bob: 0.1, turnHead: 1 } },
  // the Olympic marmot (tools/build_marmot.py) on the ground squirrel's sit-up, heavier and lower; the yellow-pine chipmunk as
  // Townsend's; the shrew as the deer mouse; the toad and the frog as the salamanders with the wave nearly off
  marmot: { amp: [0.7, 0.35, 0.35, 0], pose: [0.4, -0.3, 0.9, 0], drop: 0.03,
    k: { spine: 0.12, spinePhase: 1.2, sit: 1.0, foreFold: 1.6, tipLag: 0.5, tipWave: 0.2, tipCurl: 0.15, abduct: 0, turnFore: 1 } },
  ypchipmunk: { amp: [0.9, 0.5, 0.35, 0], pose: [0.4, -0.3, 0.9, 0], drop: 0.01,
    k: { spine: 0.2, spinePhase: 1.2, sit: 1.0, foreFold: 1.8, tipLag: 0.6, tipWave: 0.3, tipCurl: 0.3, abduct: 0, turnFore: 1 } },
  shrew: { amp: [1.0, 0.3, 0.4, 0], pose: [1, 0.1, 0.3, 0],
    k: { spine: 0.15, spinePhase: 1.2, sit: 0.3, foreFold: 0.5, tipLag: 0, tipWave: 0, tipCurl: 0, abduct: 0, turnFore: 1 } },
  toad: { amp: [0.5, 0.1, 0.25, 0], pose: [1, 0, 0, 0],
    k: { wave: 0.004, waveK: 2.5, envS: 0.6, pushPitch: 0.15, baskAbduct: 0.2, squash: 0.1, legLift: 0.45, hindK: 1.1, bend: 0.01,
      flickYaw: 0.3, tipLag: 0 } },
  frog: { amp: [0.6, 0.1, 0.25, 0], pose: [1, 0, 0, 0],
    k: { wave: 0.005, waveK: 2.5, envS: 0.6, pushPitch: 0.15, baskAbduct: 0.2, squash: 0.1, legLift: 0.5, hindK: 1.3, bend: 0.01,
      flickYaw: 0.3, tipLag: 0 } },
};
const urls = { jay: '../assets/scrubjay.glb', quail: '../assets/quail.glb', squirrel: '../assets/squirrel.glb',
  stjay: '../assets/stellersjay.glb', hawk: '../assets/redtail.glb', vulture: '../assets/vulture.glb',
  lion: '../assets/cougar.glb', rabbit: '../assets/rabbit.glb', jackrabbit: '../assets/jackrabbit.glb', vole: '../assets/vole.glb', ravenGround: '../assets/raven_ground.glb',
  turkey: '../assets/turkey.glb', groundSquirrel: '../assets/ground_squirrel.glb', lizard: '../assets/fence_lizard.glb',
  bear: '../assets/bear.glb', mquail: '../assets/mountain_quail.glb',
  elkBull: '../assets/elk_bull.glb', elkCow: '../assets/elk_cow.glb', bobcat: '../assets/bobcat.glb', otter: '../assets/otter.glb',
  hare: '../assets/snowshoe_hare.glb', dsquirrel: '../assets/douglas_squirrel.glb', chipmunk: '../assets/chipmunk.glb',
  deermouse: '../assets/deer_mouse.glb', wren: '../assets/pacific_wren.glb', grayjay: '../assets/gray_jay.glb',
  chickadee: '../assets/chickadee.glb', owl: '../assets/barred_owl.glb', kingfisher: '../assets/kingfisher.glb',
  eagle: '../assets/bald_eagle.glb', crowGround: '../assets/crow_ground.glb', heron: '../assets/heron.glb',
  merganser: '../assets/merganser.glb', salamander: '../assets/salamander.glb', ensatina: '../assets/ensatina.glb',
  robin: '../assets/american_robin.glb', starling: '../assets/starling.glb', vthrush: '../assets/varied_thrush.glb', junco: '../assets/junco.glb',
  kinglet: '../assets/kinglet.glb', flycatcher: '../assets/flycatcher.glb', screechowl: '../assets/screech_owl.glb', sawwhet: '../assets/saw_whet_owl.glb',
  osprey: '../assets/osprey.glb', sharpie: '../assets/sharp_shinned_hawk.glb', merlin: '../assets/merlin.glb',
  gwgull: '../assets/glaucous_winged_gull.glb', cagull: '../assets/california_gull.glb', wegull: '../assets/western_gull.glb',
  mallard: '../assets/mallard.glb', grouse: '../assets/sooty_grouse.glb', marmot: '../assets/marmot.glb',
  ypchipmunk: '../assets/yellow_pine_chipmunk.glb', shrew: '../assets/montane_shrew.glb', toad: '../assets/western_toad.glb', frog: '../assets/cascades_frog.glb' };
// url: another file drawn with RIG[name]'s constants (loadFaunaModel); rigName: the program's name for it (the part rig's
// pivots are baked into the program, so a different mesh on the same constants needs its own)
function rigModel(name, opts, url = new URL(urls[name], import.meta.url), rigName = name) {
  const r = RIG[name];
  return loadTiers(url, { amp: r.amp, pose: r.pose, drop: r.drop || 0, poseMax: r.poseMax || 1, gait: !!r.gait, rig: { name: rigName, template: name, k: { ...r.k } } }, opts)
    .then(m => { m.rig.piv = m.extras.rig || {}; m.rig.kind = m.rig.piv.kind; m.variant = m.tiers[0].hasAttribute('aColorB'); birdWings(m, name, opts); eatReach(m); return m; });
}
// The species of a hand-built bird's file that carries none in its extras (for its Hand-Wing Index and mass: birdWing.js)
const RIG_CODE = { jay: 'aphelocoma_californica', quail: 'callipepla_californica', mquail: 'oreortyx_pictus', stjay: 'cyanocitta_stelleri',
  hawk: 'buteo_jamaicensis', vulture: 'cathartes_aura', turkey: 'meleagris_gallopavo', wren: 'troglodytes_pacificus', grayjay: 'perisoreus_canadensis',
  chickadee: 'poecile_rufescens', owl: 'strix_varia', kingfisher: 'megaceryle_alcyon', eagle: 'haliaeetus_leucocephalus', heron: 'ardea_herodias',
  merganser: 'mergus_merganser', robin: 'turdus_migratorius', starling: 'sturnus_vulgaris', vthrush: 'ixoreus_naevius', junco: 'junco_hyemalis',
  kinglet: 'regulus_satrapa', flycatcher: 'empidonax_difficilis', screechowl: 'megascops_kennicottii', sawwhet: 'aegolius_acadicus',
  osprey: 'pandion_haliaetus', sharpie: 'accipiter_striatus', merlin: 'falco_columbarius', gwgull: 'larus_glaucescens', cagull: 'larus_californicus',
  wegull: 'larus_occidentalis', mallard: 'anas_platyrhynchos', grouse: 'dendragapus_fuliginosus' };
// A drawn bird on the shared wing rig (birdWing.js): a standing mesh's flight cards (collapse 1) made the segmented wing,
// folding against the body and tucked inside it (the mesh's own folded wing shows); a flight mesh (collapse 0: the
// soarers) keeps its own wings, on the rig with its file's shoulder and wrist. The ground raven's and crow's folded wings
// (RIG_GROUND) are mesh and stay as they are. opts.hwi: a fauna slot's own index (loadFaunaModel).
function birdWings(m, name, opts) {
  const r = m.rig, piv = r.piv;
  if (r.kind !== 'bird' || r.k.ground || !Array.isArray(piv.wing) || r.k.handLag === undefined) return;
  const code = m.extras.species || RIG_CODE[name];
  if (r.k.collapse === 0) segmentWings(m, { sh: piv.wing, wristAt: piv.wrist, mode: 'stoop', keep: true, poseW: m.pose[3] });
  else segmentWings(m, { sh: piv.wing, hwi: Number.isFinite(opts?.hwi) ? opts.hwi : HWI[code], mass: m.extras.mass_kg ?? MASS[code], family: opts?.family ?? FAMILY[code], ownFold: true });
}
// A loader on RIG[name], tagged with it (faunaTemplate reads the tag: the template a kin is drawn with)
function rigLoader(name, opts) { return Object.assign(() => rigModel(name, opts), { rig: name, skin: !!opts?.skin }); }

// ---- a tile's own modelled animals (fauna.json slot `model`; animals.js installFauna) ---------------------------------
// A slot of the tile's fauna may carry its own body: model = { path, kind: 'quadruped', skin } with path under client/assets
// (or kind 'bird', skin false, archetype: tools/build_bird.py's part-rigged bird, the same file shape as the hand-built birds)
// (fauna/<code>.glb, tools/build_quadruped.py at its real size, skinned by tools/rig_quadruped.py, its gait clips beside it
// as <code>_clips.json/.bin, tools/bake_gait.mjs): the same file shape as the skinned quadrupeds above, so it loads the
// same way, on the constants of a template (RIG) for the part rig's fallback and the program's tables.
// The template: the kin's own when the kin is drawn by a skinned quadruped template (a rigLoader with skin on a RIG entry
// with the part rig's gait: the lion, bear, bobcat, elk, otter); else by what the slot is: a carnivore (its role or
// archetype a predator's) on a cat's (the bobcat's under 25 kg, else the lion's), anything else on the elk cow's.
// A bird (model.kind 'bird', tools/build_bird.py: the part rig, no skin) is drawn on a bird template whose wings match
// its build (model.archetype): a soarer's flight mesh on a template whose wings never fold (collapse 0: the vulture's,
// hawk's, eagle's, gulls'), a standing bird's on one whose flight cards fold into the shoulder (collapse 1): the kin's
// own template when it is such a bird template (the kin's behaviour machine is tuned to it), else by the archetype.
const BIRD_TEMPLATE = { soar: 'hawk', perch: 'stjay', ground: 'turkey', wade: 'heron', water: 'merganser' };
// A reptile (model.kind 'reptile', tools/build_reptile.py: the reptile part rig, no skin) on the reptile template of its
// build: a tortoise's shell on 'tortoise', a sprawler (the crocodilians, the lizards) on 'sprawler'.
// A snake (model.kind 'snake', tools/build_snake.py) on the snake template.
// A rodent (model.kind 'rodent', tools/build_rodent.py: the rodent part rig, no skin) on its kin's rodent template.
export function faunaTemplate(kinLoad, { role, archetype, mass_kg, model } = {}) {
  const t = kinLoad?.rig;
  if (model?.kind === 'snake') return 'snake';
  if (model?.kind === 'reptile') return model.archetype === 'tortoise' ? 'tortoise' : 'sprawler';
  // A rodent or a rabbit (model.kind 'rodent', tools/build_rodent.py: the rodent part rig, no skin; 2026-11-27) on its
  // kin's own rodent template (a chest that sits up: the ground squirrel's sentinel, the vole's and deer mouse's sit to
  // eat, the rabbit's haunches), whose constants the kin's machine is tuned to; else the ground squirrel's.
  if (model?.kind === 'rodent') return RIG[t]?.k?.sit > 0 && RIG[t].k.handLag === undefined ? t : 'groundSquirrel';
  if (model?.kind === 'bird') {
    const a = BIRD_TEMPLATE[model.archetype] ? model.archetype : 'perch', k = RIG[t]?.k;
    if (k && k.handLag !== undefined && !k.ground && (k.collapse === 0) === (a === 'soar')) return t;
    if (a === 'soar' && /scaveng/i.test([...(Array.isArray(role) ? role : [role]), archetype].join(' '))) return 'vulture';
    if (a === 'ground' && !(mass_kg > 1.5)) return 'quail';
    return BIRD_TEMPLATE[a];
  }
  if (t && kinLoad.skin && RIG[t]?.gait) return t;
  const words = [...(Array.isArray(role) ? role : [role]), archetype].filter(w => typeof w === 'string').join(' ');
  if (/predat|carniv|hunt|ambush|pursuit/i.test(words)) return Number.isFinite(mass_kg) && mass_kg > 0 && mass_kg < 25 ? 'bobcat' : 'lion';
  return 'elkCow';
}
// Load a fauna model (path relative to client/assets) on RIG[template]. The drop on the part rig's fallback (no clip set,
// no leg skeleton) is the file's own: its fore leg pivot's height times the template's leg squash (pose.x), as the hand-
// built ones' (the cougar's 0.29 m x (1 - 0.35)); a skinned model drops nothing (the clips and the engine bed it).
const FAUNA_PATH = /^[A-Za-z0-9_\-/]+\.glb$/;
const LEG_TUCK = 1.35;   // rad: a flying bird's legs, from straight down to trailing under the tail
export const REPTILE_REF_M = 0.18;   // the reptile templates' body length (the fence lizard's, snout to tail tip)
// A hand-built species that has since come through the pipeline (2026-11-12: the home tile's lion and coyote): its fauna
// model (fauna/<code>.glb, tools/build_quadruped.py from a Meshy source, on the same constants) when client/assets/hero
// lists the species, so hero.js puts the hero tiers on it; the hand-built file otherwise, under ?hero=0, and if the
// fauna model fails to load. The hand loader's tags (rig, skin: faunaTemplate reads them) are kept.
function pipelineOr(code, hand, pipe) {
  const load = async () => {
    if (!(await heroEntry(code))) return hand();
    try { return await pipe(); } catch (e) { console.warn(`${code}: pipeline model failed to load; the hand-built one draws`, e); return hand(); }
  };
  return Object.assign(load, { rig: hand.rig, skin: hand.skin });
}
export function loadFaunaModel(path, template = 'lion', { skin = true, hwi = null, family = null } = {}) {
  if (typeof path !== 'string' || !FAUNA_PATH.test(path) || path.split('/').some(p => !p || p === '.' || p === '..'))
    return Promise.reject(new Error(`fauna model: bad path '${path}'`));
  const name = RIG[template] ? template : 'lion';
  return rigModel(name, { skin, hwi, family }, new URL('../assets/' + path, import.meta.url), `${name}|${path}`).then(m => {
    const fore = m.rig.piv?.fore;
    if (!m.skin && Array.isArray(fore) && Number.isFinite(fore[1])) m.drop = Math.max(0, fore[1] * (1 - (m.pose?.[0] || 0)));
    // a reptile template's lengths (the wave's and the C-bend's metres at the tail tip) are a 0.18 m body's: the model's own
    const L = m.rig.piv?.length_m;
    if (m.rig.kind === 'reptile' && Number.isFinite(L) && L > 0) { const r = L / REPTILE_REF_M; m.rig.k.wave *= r; m.rig.k.bend *= r; }
    // a standing bird of the pipeline (tools/build_bird.py: legs straight down to the ground, flight cards that fold on
    // pose): its legs trail back in flight (ANIM_BODY rig_legTuck; 2026-11-27: the magpie soared with its legs hanging)
    if (m.rig.kind === 'bird' && m.rig.k?.collapse === 1 && m.rig.k.handLag !== undefined && !m.rig.k.ground) m.rig.k.legTuck = LEG_TUCK;
    return m;
  });
}
// The eat's reach (Aaron, 2026-11-03: "a more dramatic eating/gathering animation - for instance a quail's head should
// lower all the way to the ground"), solved once per model from its own geometry, so no species needs a hand number: a
// flick of 2 (the eat; animals.js and the controls drive it while a body feeds) puts the lowest point of the HEAD part
// (the bill or the nose) EAT_CLEAR of the body's length above the ground it stands on. A ground bird leans its body
// forward over its feet, about the hips (the legs' pivots), by the least lean (from EAT_TIP[0], in steps, to at most
// EAT_TIP[1], and never so far that its breast comes within 0.3 of its height of the ground) at which a turn of the head
// down about the base of the neck of at most EAT_NECK reaches; rig_eatHead is that turn (from 0: a bird that leans far
// may hold its head a little higher than the old dip). A bird still short at the most lean (the turkey, whose HEAD part
// is the head alone, the long neck being body) crouches the rest on its legs (rig_eatDrop, at most EAT_CROUCH of the
// hips' height: the legs shortened, everything above them lowered). A rodent turns only its head (a nose to the grass from all
// fours). The soarers (wings spread for good) lean nothing, and a mesh whose head already sits at the ground at the old
// dip keeps it. A model that cannot reach keeps the lean and turn that take it lowest (r.eat.reach says how far off).
const EAT_TIP = [0.2, 0.8], EAT_CLEAR = 0.012, EAT_NECK = 1.6, EAT_HEAD_MAX = 2.2, EAT_CROUCH = 0.5;
function eatReach(m) {
  const r = m.rig, k = r.k, g = m.tiers[0], pos = g.getAttribute('position'), pa = g.getAttribute('aPart'), pv = g.getAttribute('aPivot');
  k.eatHead = m.amp[2]; k.eatTip = 0; k.eatDrop = 0;
  if (!pos || !pa || !pv || (r.kind !== 'bird' && r.kind !== 'rodent')) return;
  const head = [], body = [], hip = [0, 0, 0]; let nh = 0, ph = null, minY = Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const p = Math.round(pa.getX(i)), v = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    minY = Math.min(minY, v[1]); minZ = Math.min(minZ, v[2]); maxZ = Math.max(maxZ, v[2]);
    if (p === PART.HEAD) { head.push(v); ph ||= [pv.getX(i), pv.getY(i), pv.getZ(i)]; }
    else if (p === PART.LEG_A || p === PART.LEG_B) { hip[1] += pv.getY(i); hip[2] += pv.getZ(i); nh++; }
    else body.push(v);
  }
  if (!head.length || !ph) return;
  const ground = Math.max(0, minY), clear = EAT_CLEAR * (maxZ - minZ), H = nh ? [0, hip[1] / nh, hip[2] / nh] : null;
  const turn = (v, a, c) => { const y = v[1] - c[1], z = v[2] - c[2], co = Math.cos(a), si = Math.sin(a); return [v[0], co * y - si * z + c[1], si * y + co * z + c[2]]; };
  const lowest = (a, tip) => head.reduce((lo, v) => { let w = turn(v, a, ph); if (tip) w = turn(w, tip, H); return Math.min(lo, w[1]); }, Infinity);
  // the least head turn at this lean that reaches the ground, or the one that comes lowest: [angle, gap]
  const solve = (tip, max) => { let best = 0, by = Infinity; for (let a = 0; a <= max + 1e-6; a += 0.02) { const y = lowest(a, tip) - ground - clear; if (y <= 0) return [a, y]; if (y < by) { by = y; best = a; } } return [best, by]; };
  if (lowest(m.amp[2], 0) <= ground + clear) { r.eat = { head: k.eatHead, tip: 0, hip: null, reach: +(lowest(m.amp[2], 0) - ground).toFixed(4) }; return; }   // already down at the old dip
  let tip = 0, sol = solve(0, EAT_HEAD_MAX);
  if (r.kind === 'bird' && H && !(k.collapse === 0 && !k.ground)) {
    const bodyLow = t => body.reduce((lo, v) => Math.min(lo, turn(v, t, H)[1]), Infinity);
    const floor = ground + 0.3 * (bodyLow(0) - ground);   // the breast keeps 0.3 of its height off the ground
    let low = null;
    for (let t = EAT_TIP[0]; t <= EAT_TIP[1] + 1e-6 && bodyLow(t) >= floor; t += 0.05) {
      const s1 = solve(t, EAT_NECK);
      if (s1[1] <= 0) { tip = t; sol = s1; low = null; break; }
      const s2 = solve(t, EAT_HEAD_MAX); if (!low || s2[1] < low[2]) low = [t, s2[0], s2[1]];
    }
    if (low && low[2] < sol[1]) { tip = low[0]; sol = [low[1], low[2]]; }
    if (tip) { k.eatTip = tip; r.eatHip = H; }
    if (tip && sol[1] > 0) { k.eatDrop = Math.min(sol[1], EAT_CROUCH * (H[1] - ground)); sol = [sol[0], sol[1] - k.eatDrop]; }   // the rest on the legs
  }
  k.eatHead = sol[0];
  r.eat = { head: +sol[0].toFixed(3), tip: +tip.toFixed(3), drop: +k.eatDrop.toFixed(4), hip: tip ? H : null, reach: +(sol[1] + clear).toFixed(4) };   // debugging: reach, how far above the ground the mouth ends
}
// The head's turn and the body's lean for a flick (the part rig's, as the vertex shader turns them; animals.js carryPoint)
export function eatTurn(model, flick, pose = 0) {
  const k = model?.rig?.k, e = Math.min(Math.max(flick - 1, 0), 1), sit = model?.rig?.piv?.chest ? Math.min(Math.max(pose, 0), 1) : 0;
  if (!k || k.eatHead === undefined) return { head: flick * (model?.amp?.[2] ?? 0), tip: 0, drop: 0, hip: null };
  return { head: Math.min(flick, 1) * model.amp[2] + e * (1 - sit) * (k.eatHead - model.amp[2]), tip: e * (k.eatTip || 0), drop: e * (k.eatDrop || 0), hip: model.rig.eatHip || null };
}
export const loadJayMesh = rigLoader('jay');
export const loadQuailMesh = rigLoader('quail');
export const loadMountainQuailMesh = rigLoader('mquail');
export const loadSquirrelMesh = rigLoader('squirrel');
export const loadStellersJayMesh = rigLoader('stjay');
export const loadRedtailMesh = rigLoader('hawk');
export const loadVultureMesh = rigLoader('vulture');
export const loadCougarMesh = pipelineOr('puma_concolor', rigLoader('lion', { skin: true }), () => loadFaunaModel('fauna/puma_concolor.glb', 'lion'));   // skinned, the leg engine (gait.js); the rig path's constants for the fallback
export const loadBearMesh = rigLoader('bear', { skin: true });
export const loadRabbitMesh = rigLoader('rabbit', { skin: true });   // skinned, the leg engine's hop (gait.js hopStep); the rig path's constants for the fallback
export const loadJackrabbitMesh = rigLoader('jackrabbit', { skin: true });
export const loadVoleMesh = rigLoader('vole');
export const loadTurkeyMesh = rigLoader('turkey');
export const loadGroundSquirrelMesh = rigLoader('groundSquirrel');
export const loadLizardMesh = rigLoader('lizard');
// The common raven on the ground (client/assets/raven_ground.glb, tools/build_raven_ground.py; generated with Meshy,
// meshy.ai, CC BY-SA 4.0): 0.62 m, origin on the ground between the feet, bill toward +z; lod0 1,496 triangles drawn
// with its 1K texture (vertex colours off, the file's smooth normals), lod1 496 and lod2 150 with vertex colours. One
// load for the page: the ambient ravens (animals.js) and the player's (raven.js) share the tiers, so a caller that
// sets per-instance attributes on a tier clones it first (animals.js owns the originals). GROUND_BODY_Y: the body's
// centre above the feet (the flying models hang from their body: the procedural raven's is 0.09 m above its origin,
// raven_player.glb's at its origin), so a swap keeps the body where it was.
let ravenGround = null;
export const loadRavenGroundMesh = () => ravenGround ||= rigModel('ravenGround', { keepNormals: true });
// The Hoh rain forest batch (2026-11-05): the skinned quadrupeds on the leg engine, the rest on their template's part rig.
export const loadElkBullMesh = rigLoader('elkBull', { skin: true });
export const loadElkCowMesh = rigLoader('elkCow', { skin: true });
export const loadBobcatMesh = rigLoader('bobcat', { skin: true });
export const loadOtterMesh = rigLoader('otter', { skin: true });
export const loadHareMesh = rigLoader('hare', { skin: true });
export const loadDouglasSquirrelMesh = rigLoader('dsquirrel');
export const loadChipmunkMesh = rigLoader('chipmunk');
export const loadDeerMouseMesh = rigLoader('deermouse');
export const loadWrenMesh = rigLoader('wren');
export const loadGrayJayMesh = rigLoader('grayjay');
export const loadChickadeeMesh = rigLoader('chickadee');
export const loadOwlMesh = rigLoader('owl');
export const loadKingfisherMesh = rigLoader('kingfisher');
export const loadEagleMesh = rigLoader('eagle');
// the crow on the ground: the ground raven's model, smaller (0.44 m), its body 0.157 m above the feet (extras.ground)
export const loadCrowGroundMesh = () => rigModel('crowGround', { keepNormals: true });
export const CROW_GROUND = { bodyY: 0.157, head: [0, 0.178, 0.1195], bill: [0, 0.1861, 0.2237] };
export const loadHeronMesh = rigLoader('heron');
export const loadMerganserMesh = rigLoader('merganser');
export const loadSalamanderMesh = rigLoader('salamander');
export const loadEnsatinaMesh = rigLoader('ensatina');
// the second Hoh batch (2026-11-06)
export const loadRobinMesh = rigLoader('robin');
export const loadStarlingMesh = rigLoader('starling');
export const loadVariedThrushMesh = rigLoader('vthrush');
export const loadJuncoMesh = rigLoader('junco');
export const loadKingletMesh = rigLoader('kinglet');
export const loadFlycatcherMesh = rigLoader('flycatcher');
export const loadScreechOwlMesh = rigLoader('screechowl');
export const loadSawWhetOwlMesh = rigLoader('sawwhet');
export const loadOspreyMesh = rigLoader('osprey');
export const loadSharpShinnedMesh = rigLoader('sharpie');
export const loadMerlinMesh = rigLoader('merlin');
export const loadGlaucousGullMesh = rigLoader('gwgull');
export const loadCaliforniaGullMesh = rigLoader('cagull');
export const loadWesternGullMesh = rigLoader('wegull');
export const loadMallardMesh = rigLoader('mallard');
export const loadGrouseMesh = rigLoader('grouse');
export const loadMarmotMesh = rigLoader('marmot');
export const loadYellowPineChipmunkMesh = rigLoader('ypchipmunk');
export const loadShrewMesh = rigLoader('shrew');
export const loadToadMesh = rigLoader('toad');
export const loadFrogMesh = rigLoader('frog');

// A procedural model at another size: its geometry and pivots scaled by s (the fallback a species shows while its drawn
// mesh loads; the flying crow is the procedural raven at 0.72).
export function scaledModel(m, s) {
  const g = m.geometry.clone();
  g.attributes.position.array.forEach((v, i, a) => { a[i] = v * s; });
  const pv = g.getAttribute('aPivot'); if (pv) pv.array.forEach((v, i, a) => { a[i] = v * s; });
  g.computeBoundingSphere(); g.computeBoundingBox();
  const out = { ...m, geometry: g, drop: (m.drop || 0) * s };
  scaleWing(out, s);
  return out;
}

// Hairy woodpecker (Leuconotopicus villosus), ~0.23 m, procedural as the acorn woodpecker is (its five Meshy candidates never
// read; buildWoodpecker's proportions a size up): black and white, a broad white stripe down the black back, white below, the
// black wings spotted white, a black-and-white striped face (a white eyebrow and moustache stripe), the long chisel bill, the
// male's small red nape patch. Clings to the conifers' bark (animals.js HOH: the Steller's jay's machine with `trunk`).
export function buildHairyWoodpecker() {
  const black = 0x141418, white = 0xf1f0ea, red = 0xc4122c, bill = 0x2a2a2e;
  const head = { part: PART.HEAD, pivot: [0, 0.066, 0.053] };
  const p = [
    ball({ color: black, pos: [0, 0.048, 0], scale: [0.036, 0.038, 0.08] }, 7, 5),
    ball({ color: white, pos: [0, 0.032, 0.006], scale: [0.031, 0.03, 0.064] }, 7, 4),            // the white underparts
    ball({ color: white, pos: [0, 0.083, -0.01], scale: [0.011, 0.006, 0.05] }, 6, 3),             // the white back stripe
    ...mirror(s => ball({ color: white, pos: [s * 0.03, 0.06, -0.02], scale: [0.006, 0.006, 0.008] }, 4, 3)),   // wing spots
    ...mirror(s => ball({ color: white, pos: [s * 0.031, 0.056, -0.045], scale: [0.006, 0.006, 0.008] }, 4, 3)),
    ball({ color: black, ...head, pos: [0, 0.08, 0.072], scale: [0.029, 0.031, 0.034] }, 9, 7),
    ...mirror(s => ball({ color: white, ...head, pos: [s * 0.022, 0.088, 0.07], rot: [0, 0, s * 0.2], scale: [0.007, 0.006, 0.022] }, 5, 3)),   // eyebrow
    ...mirror(s => ball({ color: white, ...head, pos: [s * 0.021, 0.07, 0.08], rot: [0, 0, s * 0.2], scale: [0.007, 0.006, 0.02] }, 5, 3)),    // moustache
    ball({ color: red, ...head, pos: [0, 0.092, 0.045], scale: [0.016, 0.01, 0.01] }, 6, 3),         // the male's red nape
    ...mirror(s => ball({ color: 0x0b0b0e, ...head, pos: [s * 0.026, 0.082, 0.082], scale: [0.004, 0.004, 0.004] }, 5, 3)),
    cone({ color: bill, ...head, pos: [0, 0.076, 0.121], rot: FWD, scale: [0.0065, 0.036, 0.006] }),
    box({ color: black, part: PART.TAIL, pivot: [0, 0.042, -0.064], pos: [0, 0.035, -0.105], rot: [0.25, 0, 0], scale: [0.032, 0.006, 0.08] }),
    ...mirror(s => box({ color: black, part: s > 0 ? PART.WING_L : PART.WING_R, pivot: [s * 0.032, 0.064, 0], pos: [s * 0.12, 0.064, 0], scale: [0.18, 0.006, 0.065] })),
    ...mirror(s => box({ color: white, part: s > 0 ? PART.WING_L : PART.WING_R, pivot: [s * 0.032, 0.064, 0], pos: [s * 0.13, 0.065, -0.012], scale: [0.12, 0.0068, 0.012] })),
  ];
  return winged(finish(p, { amp: [0, 0.25, 0.45, 1.1], pose: [1, 0, 0, 1.5] }), 'leuconotopicus_villosus');
}

// Pacific banana slug (Ariolimax columbianus), procedural (no mesh needed; docs/pipeline.md "gastropod"): 0.18 m long,
// a smooth olive-yellow body with black blotches, the mantle a raised saddle over the front third, the foot fringe paler,
// two long upper tentacles (eyestalks) and two short ones. Parts: BODY (the mantle and the middle), TAIL (the rear half,
// pivot behind the mantle: it bends a little as it turns) and HEAD (the head and tentacles, pivot at the mantle's front:
// it lifts and sways). The gait's phase is the foot's wave (amp.x 0: no legs); pose -1 withdraws (the head pulled in and
// down, a curl), flick lifts and sways the head. Crawls at millimetres a second (animals.js slUpdate).
export function buildSlug() {
  const yel = 0xa79a3a, dark = 0x2c2a18, foot = 0xb9ae63, mantle = 0x9b8f33;
  const head = { part: PART.HEAD, pivot: [0, 0.012, 0.045] }, tail = { part: PART.TAIL, pivot: [0, 0.012, -0.015] };
  const p = [
    ball({ color: yel, pos: [0, 0.012, 0.01], scale: [0.013, 0.012, 0.05] }, 8, 5),
    ball({ color: mantle, pos: [0, 0.019, 0.032], scale: [0.012, 0.008, 0.032] }, 7, 4),            // the mantle saddle
    ball({ color: dark, pos: [0.006, 0.02, 0.04], scale: [0.004, 0.003, 0.007] }, 5, 3),             // blotches
    ball({ color: dark, pos: [-0.007, 0.018, 0.022], scale: [0.004, 0.003, 0.006] }, 5, 3),
    ball({ color: foot, pos: [0, 0.004, 0.0], scale: [0.016, 0.004, 0.085] }, 8, 3),                 // the foot fringe
    ball({ color: yel, ...tail, pos: [0, 0.01, -0.05], scale: [0.011, 0.01, 0.05] }, 7, 4),
    ball({ color: dark, ...tail, pos: [-0.005, 0.016, -0.04], scale: [0.004, 0.003, 0.008] }, 5, 3),
    ball({ color: dark, ...tail, pos: [0.004, 0.014, -0.065], scale: [0.003, 0.003, 0.007] }, 5, 3),
    cone({ color: yel, ...tail, pos: [0, 0.007, -0.105], rot: [-Math.PI / 2, 0, 0], scale: [0.008, 0.02, 0.006] }),   // the pointed tail
    ball({ color: yel, ...head, pos: [0, 0.011, 0.068], scale: [0.01, 0.009, 0.014] }, 6, 4),
    ...mirror(s => cone({ color: dark, ...head, pos: [s * 0.004, 0.026, 0.078], rot: [0.5, 0, s * -0.25], scale: [0.0016, 0.022, 0.0016] })),   // eyestalks
    ...mirror(s => cone({ color: dark, ...head, pos: [s * 0.005, 0.008, 0.082], rot: [1.3, 0, s * -0.4], scale: [0.0012, 0.008, 0.0012] })),
  ];
  return finish(p, { amp: [0, 0.25, 0.35, 0], pose: [0, -0.25, -0.6, 0] });
}
export const RAVEN_GROUND = { bodyY: 0.21, head: [0, 0.238, 0.16], bill: [0, 0.227, 0.327] };

// A wing slab hinged at `pivot` on side s (+1 left, -1 right), raised by `dihedral` (rad) about the
// body axis: its centre sits `dx` out along the raised span and `dz` fore (+) or aft (-) of the pivot.
// `under`: a second, slightly lower slab in another colour, so the wing reads one way from above
// (the raven's view) and another from below (the player looking up).
function wingSlab(s, pivot, { dx, dz = 0, len, chord, thick = 0.012, dihedral = 0, color, under = null }) {
  const part = s > 0 ? PART.WING_L : PART.WING_R, c = Math.cos(dihedral), sn = Math.sin(dihedral);
  const at = dy => [pivot[0] + s * dx * c - s * dy * sn, pivot[1] + dx * sn + dy * c, pivot[2] + dz];
  const out = [box({ color, part, pivot, pos: at(thick * 0.5), rot: [0, 0, s * dihedral], scale: [len, thick, chord] })];
  if (under) out.push(box({ color: under, part, pivot, pos: at(-thick * 0.5), rot: [0, 0, s * dihedral], scale: [len * 0.98, thick, chord * 0.98] }));
  return out;
}

// California quail, ~0.25 m: plump, blue-grey breast and brown back, scaled buff belly, black face
// and the forward-curling black topknot. Runs on quick legs; bursts off the ground on short round
// wings beating ~20 times a second, then sets them and glides in.
export function buildQuail() {
  const back = 0x6f604f, breast = 0x5f6874, belly = 0xb79c74, face = 0x18181a, wingc = 0x7a6853, cap = 0x6b4a32;
  const head = { part: PART.HEAD, pivot: [0, 0.11, 0.06] };
  const wp = s => [s * 0.04, 0.1, 0.0];
  const p = [
    ball({ color: back, pos: [0, 0.085, -0.005], scale: [0.062, 0.058, 0.1] }),
    ball({ color: breast, pos: [0, 0.08, 0.04], scale: [0.054, 0.055, 0.06] }),
    ball({ color: belly, pos: [0, 0.062, 0.0], scale: [0.05, 0.04, 0.075] }, 5, 3),
    ball({ color: cap, ...head, pos: [0, 0.135, 0.075], scale: [0.03, 0.03, 0.034] }, 5, 3),
    ball({ color: face, ...head, pos: [0, 0.128, 0.095], scale: [0.024, 0.02, 0.016] }, 5, 3),
    cone({ color: face, ...head, pos: [0, 0.185, 0.09], rot: [0.55, 0, 0], scale: [0.012, 0.05, 0.016] }),   // topknot
    cone({ color: 0x2a2a2a, ...head, pos: [0, 0.128, 0.112], rot: FWD, scale: [0.007, 0.016, 0.006] }),
    box({ color: back, part: PART.TAIL, pivot: [0, 0.09, -0.08], pos: [0, 0.09, -0.11], rot: [0.2, 0, 0], scale: [0.045, 0.01, 0.06] }),
    ...mirror(s => box({ color: 0x8a7560, part: s > 0 ? PART.LEG_A : PART.LEG_B, pivot: [s * 0.022, 0.05, 0.005], pos: [s * 0.022, 0.025, 0.005], scale: [0.01, 0.05, 0.012] })),
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.085, len: 0.17, chord: 0.085, thick: 0.008, dihedral: 0.05, color: wingc, under: 0xb7a58b })).flat(),
  ];
  // wings fold hard (pose 1.5) on the ground, where they read as part of the body
  return winged(finish(p, { amp: [0.9, 0.25, 0.5, 1.0], pose: [0.5, 0, 0, 1.5] }), 'callipepla_californica');
}

// Mountain quail, ~0.27 m: the California quail's body a little larger and longer, slate blue-grey head and breast, a
// chestnut throat bordered white, chestnut flanks barred white, an olive-brown back, and two long STRAIGHT black plumes
// standing up and back from the crown (not the California quail's forward teardrop). The same quick legs and whirring
// flush (the drawn mesh: tools/build_mountain_quail.py).
export function buildMountainQuail() {
  const back = 0x6a5a43, grey = 0x5e6a79, flank = 0x7a3a22, bar = 0xece6d8, throat = 0x76321f, white = 0xebe7dc, plume = 0x18161a;
  const head = { part: PART.HEAD, pivot: [0, 0.12, 0.065] };
  const wp = s => [s * 0.043, 0.105, 0.0];
  const p = [
    ball({ color: back, pos: [0, 0.09, -0.008], scale: [0.066, 0.06, 0.108] }),
    ball({ color: grey, pos: [0, 0.085, 0.045], scale: [0.058, 0.058, 0.064] }),
    ...mirror(s => ball({ color: flank, pos: [s * 0.03, 0.07, -0.005], scale: [0.04, 0.04, 0.07] }, 5, 3)),
    ...mirror(s => box({ color: bar, pos: [s * 0.062, 0.072, 0.0], rot: [0.25, 0, 0], scale: [0.006, 0.05, 0.012] })),
    ...mirror(s => box({ color: bar, pos: [s * 0.06, 0.07, -0.035], rot: [0.25, 0, 0], scale: [0.006, 0.045, 0.012] })),
    ball({ color: grey, ...head, pos: [0, 0.14, 0.08], scale: [0.031, 0.031, 0.036] }, 5, 3),
    ball({ color: throat, ...head, pos: [0, 0.125, 0.095], scale: [0.022, 0.02, 0.018] }, 5, 3),
    ...mirror(s => box({ color: white, ...head, pos: [s * 0.02, 0.128, 0.09], rot: [0.6, 0, 0], scale: [0.004, 0.03, 0.006] })),
    ...mirror(s => cone({ color: plume, ...head, pos: [s * 0.002, 0.193, 0.068], rot: [-0.45, 0, 0], scale: [0.004, 0.06, 0.004] })),   // the plumes
    cone({ color: 0x1c1c1e, ...head, pos: [0, 0.133, 0.118], rot: FWD, scale: [0.007, 0.015, 0.006] }),
    box({ color: back, part: PART.TAIL, pivot: [0, 0.095, -0.085], pos: [0, 0.092, -0.12], rot: [0.25, 0, 0], scale: [0.045, 0.01, 0.07] }),
    ...mirror(s => box({ color: 0x7a7672, part: s > 0 ? PART.LEG_A : PART.LEG_B, pivot: [s * 0.022, 0.05, 0.005], pos: [s * 0.022, 0.025, 0.005], scale: [0.011, 0.05, 0.012] })),
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.075, len: 0.15, chord: 0.088, thick: 0.008, dihedral: 0.05, color: back, under: 0xa89878 })).flat(),
  ];
  return winged(finish(p, { amp: [0.9, 0.25, 0.5, 1.0], pose: [0.5, 0, 0, 1.5] }), 'oreortyx_pictus');
}

// California scrub-jay, ~0.29 m: blue head, wings and long tail, grey-brown back, whitish below.
// Rowing flight on rounded wings with glides between beats and a swoop up to the perch.
export function buildJay() {
  const blue = 0x2f5fae, deep = 0x24498a, back = 0x8a8074, white = 0xd9d6cf;
  const head = { part: PART.HEAD, pivot: [0, 0.07, 0.06] };
  const wp = s => [s * 0.03, 0.07, 0.01];
  const p = [
    ball({ color: white, pos: [0, 0.055, 0], scale: [0.038, 0.04, 0.085] }),
    ball({ color: back, pos: [0, 0.07, -0.005], scale: [0.034, 0.025, 0.07] }, 5, 3),
    ball({ color: blue, ...head, pos: [0, 0.085, 0.08], scale: [0.03, 0.03, 0.035] }),
    cone({ color: 0x1b1b1f, ...head, pos: [0, 0.083, 0.12], rot: FWD, scale: [0.008, 0.03, 0.007] }),
    box({ color: deep, part: PART.TAIL, pivot: [0, 0.06, -0.07], pos: [0, 0.058, -0.14], rot: [0.12, 0, 0], scale: [0.045, 0.008, 0.14] }),
    ...mirror(s => box({ color: 0x2b2b2e, part: s > 0 ? PART.LEG_A : PART.LEG_B, pivot: [s * 0.016, 0.03, 0], pos: [s * 0.016, 0.015, 0], scale: [0.007, 0.03, 0.008] })),
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.08, len: 0.16, chord: 0.075, thick: 0.007, dihedral: 0.04, color: blue, under: 0x8a8f99 })).flat(),
  ];
  return winged(finish(p, { amp: [0.5, 0.35, 0.4, 1.0], pose: [0.6, 0.15, 0, 1.45] }), 'aphelocoma_californica');
}

// Steller's jay, ~0.31 m: the fallback for the drawn mesh (tools/build_stellersjay.py), buildJay a size up with
// the Sierra palette (sooty black head and crest, sooty grey-brown breast and mantle, cobalt body, wings and tail)
// and a spiky crest swept back from the crown.
export function buildStellersJay() {
  const blue = 0x2a4fa0, body = 0x2c4f8a, sooty = 0x3e3e44, black = 0x1c1c22;
  const head = { part: PART.HEAD, pivot: [0, 0.076, 0.065] };
  const wp = s => [s * 0.032, 0.076, 0.01];
  const p = [
    ball({ color: body, pos: [0, 0.058, -0.005], scale: [0.041, 0.042, 0.09] }),
    ball({ color: sooty, pos: [0, 0.066, 0.03], scale: [0.038, 0.04, 0.05] }, 5, 3),
    ball({ color: black, ...head, pos: [0, 0.092, 0.085], scale: [0.031, 0.032, 0.036] }),
    cone({ color: black, ...head, pos: [0, 0.128, 0.068], rot: [-0.75, 0, 0], scale: [0.01, 0.05, 0.008] }),   // crest
    cone({ color: 0x141416, ...head, pos: [0, 0.09, 0.126], rot: FWD, scale: [0.009, 0.03, 0.008] }),
    box({ color: blue, part: PART.TAIL, pivot: [0, 0.064, -0.075], pos: [0, 0.06, -0.15], rot: [0.1, 0, 0], scale: [0.05, 0.008, 0.15] }),
    ...mirror(s => box({ color: 0x141416, part: s > 0 ? PART.LEG_A : PART.LEG_B, pivot: [s * 0.017, 0.033, 0], pos: [s * 0.017, 0.016, 0], scale: [0.007, 0.033, 0.008] })),
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.09, len: 0.18, chord: 0.08, thick: 0.007, dihedral: 0.04, color: blue, under: 0x4a5f80 })).flat(),
  ];
  return winged(finish(p, { amp: [0.5, 0.35, 0.4, 1.0], pose: [0.6, 0.15, 0, 1.45] }), 'cyanocitta_stelleri');
}

// Red-tailed hawk, ~0.55 m, 1.25 m span: dark brown above with paler mottled scapulars and the
// brick-red tail that names it; pale below with a dark belly band and dark leading edges.
// Soars on broad flat wings with a slight dihedral, folds them back to stoop.
export function buildHawk() {
  const brown = 0x5a3f2a, mottle = 0x8a6a4c, rufous = 0xb4502b, cream = 0xe3d7bf, band = 0x6a4c34;
  const head = { part: PART.HEAD, pivot: [0, 0.11, 0.15] };
  const wp = s => [s * 0.06, 0.11, 0.02];
  const p = [
    ball({ color: cream, pos: [0, 0.085, 0.01], scale: [0.078, 0.07, 0.19] }),
    ball({ color: brown, pos: [0, 0.11, -0.01], scale: [0.085, 0.065, 0.2] }),
    ball({ color: band, pos: [0, 0.07, 0.03], scale: [0.07, 0.035, 0.07] }, 5, 3),
    ball({ color: brown, ...head, pos: [0, 0.125, 0.19], scale: [0.05, 0.05, 0.06] }),
    cone({ color: 0x2a2622, ...head, pos: [0, 0.115, 0.255], rot: FWD, scale: [0.016, 0.04, 0.016] }),
    box({ color: rufous, part: PART.TAIL, pivot: [0, 0.1, -0.16], pos: [0, 0.1, -0.26], scale: [0.15, 0.012, 0.2] }),
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.17, dz: 0.0, len: 0.3, chord: 0.3, thick: 0.014, dihedral: 0.07, color: mottle, under: cream })).flat(),
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.47, dz: -0.01, len: 0.32, chord: 0.24, thick: 0.012, dihedral: 0.07, color: brown, under: 0xd8ccb6 })).flat(),
    ...mirror(s => box({ color: 0xc9b25a, pos: [s * 0.035, 0.03, 0.02], scale: [0.016, 0.05, 0.016] })),
  ];
  return winged(finish(p, { amp: [0, 0.15, 0.3, 0.6], pose: [1, -0.2, 0, 1.4] }), 'buteo_jamaicensis', 'stoop');
}

// Turkey vulture, ~0.7 m, 1.75 m span: blackish-brown above with browner flight feathers, the
// two-toned underwing (black lining, silver flight feathers) and a small bare red head. Holds its
// long wings in a raised V (dihedral ~17 degrees) and teeters from side to side; almost never flaps.
export function buildVulture() {
  const black = 0x231d19, flight = 0x3f352d, silver = 0xa7a7a2, red = 0xb2392c;
  const head = { part: PART.HEAD, pivot: [0, 0.11, 0.16] };
  const wp = s => [s * 0.07, 0.11, 0.02], D = 0.3;
  const p = [
    ball({ color: black, pos: [0, 0.1, 0], scale: [0.09, 0.08, 0.26] }),
    ball({ color: red, ...head, pos: [0, 0.115, 0.27], scale: [0.032, 0.032, 0.05] }, 5, 3),
    cone({ color: 0xe8dccb, ...head, pos: [0, 0.11, 0.325], rot: FWD, scale: [0.012, 0.03, 0.012] }),
    box({ color: black, part: PART.TAIL, pivot: [0, 0.1, -0.2], pos: [0, 0.1, -0.33], scale: [0.15, 0.012, 0.28] }),
    // inner wing: black lining in front, flight feathers behind (silver underneath)
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.2, dz: 0.06, len: 0.36, chord: 0.14, thick: 0.014, dihedral: D, color: black, under: black })).flat(),
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.2, dz: -0.09, len: 0.36, chord: 0.17, thick: 0.012, dihedral: D, color: flight, under: silver })).flat(),
    // outer wing and fingered tip
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.56, dz: -0.02, len: 0.38, chord: 0.26, thick: 0.012, dihedral: D, color: flight, under: silver })).flat(),
    ...mirror(s => wingSlab(s, wp(s), { dx: 0.82, dz: -0.04, len: 0.16, chord: 0.15, thick: 0.01, dihedral: D + 0.08, color: black, under: 0x8d8d88 })).flat(),
  ];
  return winged(finish(p, { amp: [0, 0.15, 0.25, 0.45], pose: [1, 0, 0, 1.3] }), 'cathartes_aura', 'stoop');
}

// Lambert, flat shaded, vertex coloured, patched by the atmosphere (sun, sky, cloud shadow, haze)
// like the trees and the player's raven, then chained with the part animation.
const ANIM_DECL_BASE = `
attribute float aPart; attribute vec3 aPivot; attribute vec4 aAnim;
mat3 animRX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 animRY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 animRZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }`;
const ANIM_BODY = `
vec3 animPos = position;
#ifdef ANIM_ANTLER
  // The buck's antlers, before any part rotation (they ride with the head): aAnim2 = (growth, velvet, young).
  // growth 0 draws them cast (all but the burr ring folded into the burr, a pedicel knob), 1 full; velvet
  // thickens them out along the normal (most at the base) and greys them (color_vertex); young folds the rear
  // branch's second fork into its base (a forked-horn). The right antler mirrors the left in x.
  if (aAntler > 0.0) {
    float antSide = position.x >= 0.0 ? 1.0 : -1.0;
    int antTine = int(aTine + 0.5);
    vec3 antBurr = vec3(antSide * antler_burr.x, antler_burr.yz);
    animPos += normal * (0.0045 * (1.0 - 0.55 * aAntler) * aAnim2.y);
    if (antTine == 1) animPos = mix(animPos, vec3(antSide * antler_fork.x, antler_fork.yz), aAnim2.z);
    if (antTine != 3) animPos = antBurr + (animPos - antBurr) * aAnim2.x;
  }
#endif
vec3 animP = animPos - aPivot;
mat3 animR = mat3(1.0);
int animPart = int(aPart + 0.5);
float animPose = aAnim.z;
#ifdef ANIM_RIG
  float rigSide = aPivot.x >= 0.0 ? 1.0 : -1.0;
  // the parents' rotations, shared by their own vertices and their children's
  mat3 rigChestR = animRX(-(sin(aAnim.x + rig_spinePhase) * aAnim.y * rig_spine + animPose * rig_sit));
  mat3 rigTailR = animRX(min(aAnim.w, 1.0) * uAmp.y + animPose * uPose.y);
  // the eat (a flick past 1, to 2): the mouth taken to the food on the ground, the head turned on by rig_eatHead (the
  // load's solve, eatReach) and a bird's body tipped forward over its feet by rig_eatTip; sitting up (a rodent's pose 1)
  // the head stays at the old dip, to the forepaws
  float rigEat = clamp(aAnim.w - 1.0, 0.0, 1.0);
  #ifdef RIG_GROUND
  // the folded wing flicks: lifted off the body and swung out at the shoulder (the hand follows, below)
  #define RIG_ARM(s) (animRZ(s * aAnim2.x * rig_flickLift) * animRY(-s * aAnim2.x * rig_flickOpen))
  #else
  #define RIG_ARM(s) (animRY(s * animPose * uPose.w) * animRZ(s * (sin(aAnim.x) * aAnim.y * uAmp.w - aAnim2.x * rig_bow * 0.4)))
  #endif
#endif
if (animPart == 1 || animPart == 2) {
  animP.y *= mix(1.0, uPose.x, animPose);
  float legOff = animPart == 2 ? 3.14159 : 0.0;
#ifdef ANIM_GAIT
  legOff = mix(legOff, aPivot.z > 0.0 ? 0.0 : 3.14159, aAnim2.w);   // diagonal pairs -> fore pair against hind pair
#endif
#ifdef RIG_GROUND
  legOff *= 1.0 - aAnim2.z;   // a hop: both legs together
#endif
  animR = animRX(sin(aAnim.x + legOff) * aAnim.y * uAmp.x);
#if defined(ANIM_GAIT) && !defined(ANIM_ANTLER)
  // a turn's step (PART_TURN; aAnim2.z): the swing turned about the vertical through its pivot, the fore legs by the
  // angle and the hind legs against it, so a standing turn steps sideways round it and a walk on a curve arcs
  float legTurn = aPivot.z > 0.0 ? aAnim2.z : -aAnim2.z;
  animR = animRY(legTurn) * animR * animRY(-legTurn);
#endif
#if defined(ANIM_RIG) && !defined(RIG_GROUND)
  // the small walkers' stepping turn (PART_TURN.rodent; aAnim2.z): the fore pair's swing turned about the vertical
  // toward the turn, the hind pair's fore-aft swing fading by its cosine (a standing rabbit pivots on its hind feet)
  if (rig_turnFore > 0.0) {
    if (animPart == 1) animR = animRY(aAnim2.z) * animR * animRY(-aAnim2.z);
    else animR = animRX(sin(aAnim.x + legOff) * aAnim.y * uAmp.x * cos(aAnim2.z));
  }
#endif
#if defined(ANIM_RIG) && !defined(RIG_GROUND)
  // a standing bird's long legs in flight (rig_legTuck; loadFaunaModel sets it for a tile's own standing birds): as the
  // wings open (pose to 0) the legs trail back under the tail and stop swinging with the beat
  if (rig_legTuck > 0.0) {
    float legDown = clamp(animPose, 0.0, 1.0);
    animR = animRX(rig_legTuck * (1.0 - legDown)) * animRX(sin(aAnim.x + legOff) * aAnim.y * uAmp.x * legDown);
  }
#endif
#ifdef ANIM_RIG
  if (animPart == 1) animR = animRX(animPose * rig_foreFold) * animR;
  animR = animRZ(rigSide * aAnim2.x * rig_abduct) * animR;   // splay outward
#endif
} else if (animPart == 3) {
#ifdef ANIM_RIG
  animP.x *= 1.0 + aAnim2.y * rig_spread;
  animR = rigTailR;
#else
  animR = animRX(aAnim.w * uAmp.y + animPose * uPose.y);
#endif
} else if (animPart == 6) {
#ifdef ANIM_RIG
  #ifdef RIG_CHEST
  float rigEatH = rigEat * (1.0 - clamp(animPose, 0.0, 1.0));
  #else
  float rigEatH = rigEat;
  #endif
  animR = animRX(min(aAnim.w, 1.0) * uAmp.z + rigEatH * (rig_eatHead - uAmp.z) + animPose * uPose.z);
#else
  animR = animRX(aAnim.w * uAmp.z + animPose * uPose.z);
#endif
#ifdef PLAYER_HEAD
  animR = animRY(uHeadYaw) * animR;   // the player's head turned by the look (animalMaterial head; flight.js look)
#endif
#ifdef ANIM_RIG
  animR = animRX(sin(2.0 * aAnim.x + 0.6) * aAnim.y * rig_bob) * animR;
#endif
#ifdef RIG_GROUND
  animR = animRY(aAnim2.y) * animR;   // the head turns about the base of the neck
#else
  #ifdef ANIM_RIG
  animR = animRY(aAnim2.z * rig_turnHead) * animR;   // a ground bird's head leads its turn (PART_TURN.bird)
  #endif
#endif
} else if (animPart == 4 || animPart == 5) {
  float side = animPart == 4 ? 1.0 : -1.0;
#ifdef ANIM_RIG
  animR = RIG_ARM(side);
#else
  animP.x *= mix(1.0, 0.55, animPose);
  animR = animRY(side * animPose * uPose.w) * animRZ(side * sin(aAnim.x) * aAnim.y * uAmp.w);
#endif
}
#ifdef ANIM_RIG
else if (animPart == 7) animR = rigChestR;
else if (animPart == 8) animR = animRX(aAnim2.y * rig_tipLag + animPose * rig_tipCurl + sin(aAnim.x - 1.0) * aAnim.y * rig_tipWave);
else if (animPart == 9 || animPart == 10) {
  float side = animPart == 9 ? 1.0 : -1.0;
  animR = animRZ(side * (sin(aAnim.x - rig_handLag) * aAnim.y * uAmp.w * rig_handAmp - sin(aAnim.x) * aAnim.y * uAmp.w - aAnim2.x * rig_bow));
}
#endif
vec3 transformed = animR * animP + aPivot;
#ifdef ANIM_WEIGHTED
  transformed = mix(animPos, transformed, aPartW);
#endif
${WING_BODY}
#ifdef ANIM_RIG
  // one-level parent chain: the child's own pose first (above), then its parent's rotation about the parent's pivot
  #ifdef RIG_CHEST
  if (animPart == 1 || animPart == 6) transformed = rigChestR * (transformed - rig_pivChest) + rig_pivChest;
  #endif
  #ifdef RIG_TAILTIP
  if (animPart == 8) transformed = rigTailR * (transformed - rig_pivTail) + rig_pivTail;
  #endif
  #ifdef RIG_WING
  if (animPart == 4 || animPart == 5 || animPart == 9 || animPart == 10) {
    float side = (animPart == 4 || animPart == 9) ? 1.0 : -1.0;
    vec3 wp = vec3(side * rig_pivWing.x, rig_pivWing.yz);
    if (animPart >= 9) transformed = RIG_ARM(side) * (transformed - wp) + wp;
    transformed = mix(transformed, wp, animPose * rig_collapse);   // folded: the cards vanish into the shoulder
  }
  #endif
  #ifdef RIG_EATTIP
  if (rigEat > 0.0) {   // the bird leans down over its feet to the food (and crouches on its legs, if it must)
    float rigDrop = rigEat * rig_eatDrop;
    if (animPart == 1 || animPart == 2) transformed.y *= 1.0 - rigDrop / rig_pivHip.y;
    else {
      mat3 rigTipR = animRX(rigEat * rig_eatTip);
      transformed = rigTipR * (transformed - rig_pivHip) + rig_pivHip;
      transformed.y -= rigDrop;
      animR = rigTipR * animR;
    }
  }
  #endif
#endif
#ifdef USE_ALPHAHASH
  vPosition = vec3( position );
#endif`;
// The reptile template (the western fence lizard; docs/animal-library.md "Western fence lizard and the reptile template"):
// BODY 0, LEG_A 1 (left fore, right hind) and LEG_B 2 (right fore, left hind) splayed out, pivots at the shoulder and
// hip; HEAD 6 (pivot at the neck); TAIL 3 (inner half, pivot at the vent) and TAIL_TIP 8 (outer half, pivot mid-tail).
// aAnim = (phase, gait, pose, flick):
//   phase  the stride: the diagonal pairs swing about the vertical through their pivots (protraction and retraction;
//          hind legs hindK x the fore) and lift about the long axis on the forward half so the foot clears; and the
//          lateral undulation, a wave travelling down the spine (s = 0 snout to 1 tail tip, from each vertex's z: the
//          rest pose is straight), its envelope envS at the snout growing to 1 at the tail tip. Legs and head are rigid:
//          they take the wave's offset and its tangent at their pivot (the head half of it: it stays on line).
//   gait   0 still to 1 sprint: scales the swing and the wave.
//   pose   below 0 basking: the body settles by the file's drop onto the belly (the tail, already down, stays), wider
//          and flatter, the legs splayed further (the feet stay on the rock), the head down on the rock. Above 0 the
//          push-up: the fore body pitches up about the hip axis (the fore legs stretch to keep the fore feet planted),
//          the head lifts, the trunk is compressed sideways and the blue patches (_BLUE) are pushed down and out so the
//          blue faces the side, and brighten (color_vertex).
//   flick  a head turn about the neck (signed).
// aAnim2 = (C-bend: signed, steering or round a trunk; tail-tip lag and whip; blue flash without the push-up; male 1 /
// female 0: _BLUE mixed to the file's blue_off and throat_off).
const REPTILE_BODY = `
vec3 animPos = position;
vec3 animP = animPos - aPivot;
mat3 animR = mat3(1.0);
int animPart = int(aPart + 0.5);
float animPose = aAnim.z;
vec3 transformed;
{
  float rpBask = max(-animPose, 0.0), rpPush = max(animPose, 0.0), rpGait = aAnim.y, rpPh = aAnim.x;
  float rpSide = aPivot.x >= 0.0 ? 1.0 : -1.0;
  #ifdef ANIM_WEIGHTED
  float rpW = aPartW;
  #else
  float rpW = 1.0;
  #endif
  bool rpRigid = animPart == 1 || animPart == 2 || animPart == 6;
  float rpZ = rpRigid ? mix(position.z, aPivot.z, rpW) : position.z;
  float rpSpan = rep_snoutZ - rep_tailEndZ;
  float rpS = clamp((rep_snoutZ - rpZ) / rpSpan, 0.0, 1.0);
  // the travelling wave and the C-bend: lateral offset at s and its slope (d offset / d s)
  float rpEnv = rig_envS + (1.0 - rig_envS) * rpS * rpS, rpDEnv = 2.0 * (1.0 - rig_envS) * rpS;
  float rpArg = rpPh - rig_waveK * rpS, rpA = rig_wave * rpGait, rpB = aAnim2.x * rig_bend;
  float rpOff = rpA * rpEnv * sin(rpArg) + rpB * (rpS - 0.2) * (rpS - 0.2);
  float rpDOff = rpA * (rpDEnv * sin(rpArg) - rpEnv * rig_waveK * cos(rpArg)) + rpB * 2.0 * (rpS - 0.2);
  float rpYaw = atan(-rpDOff / rpSpan);   // dx/dz along the spine
  float rpPitch = rig_pushPitch * rpPush;
  vec3 rpQ = animP;
  if (animPart == 1 || animPart == 2) {
    bool rpFore = aPivot.z > rep_hipZ;
    float rpLeg = animPart == 2 ? 3.14159 : 0.0;
    float rpSwing = sin(rpPh + rpLeg) * rpGait * uAmp.x * (rpFore ? 1.0 : rig_hindK);
    float rpLift = max(0.0, cos(rpPh + rpLeg)) * rpGait * rig_legLift;
    if (rpFore && rpQ.y < 0.0) {   // the push-up: stretch to keep the fore feet planted as the shoulders rise
      float rpRise = (aPivot.z - rep_hipZ) * sin(rpPitch) + (aPivot.y - rep_hipY) * (cos(rpPitch) - 1.0);
      rpQ.y *= 1.0 + rpRise / max(aPivot.y, 0.004);
    }
    animR = animRY(rpYaw - rpSide * rpSwing) * animRZ(rpSide * (rpLift + rpBask * rig_baskAbduct));
    if (rpFore) animR = animRX(rpPitch) * animR;   // upright again once the fore body has pitched (below)
  } else if (animPart == 6) {
    animR = animRY(0.5 * rpYaw + aAnim.w * rig_flickYaw) * animRX(rpBask * 0.25 - rpPush * 0.2);
  } else if (animPart == 8) {
    animR = animRY(aAnim2.y * rig_tipLag);
  }
  rpQ = mix(rpQ, animR * rpQ, rpW);
  vec3 rpP = rpQ + aPivot;
  if (animPart == 0) {   // the trunk: wider and flatter basking; compressed sideways, the blue pushed down and out, in a push-up
    rpP.x *= 1.0 + 0.15 * rpBask - 0.25 * rpPush * (1.0 - 0.7 * aBlue);
    if (rpP.y > rep_bellyY) rpP.y = rep_bellyY + (rpP.y - rep_bellyY) * (1.0 - rig_squash * rpBask);
    rpP.y -= 0.002 * rpPush * aBlue;
  }
  rpP.y -= rep_drop * rpBask * (rpRigid ? 1.0 : clamp(position.y / rep_bellyY, 0.0, 1.0));   // onto the belly; the tail stays down
  float rpF = smoothstep(rep_hipZ - 0.004, rep_hipZ + 0.008, rpZ);
  if (rpF > 0.0) {   // the push-up: the fore body about the hip axis
    vec3 rpH = vec3(rpP.x, rep_hipY, rep_hipZ);
    rpP = animRX(-rpPitch * rpF) * (rpP - rpH) + rpH;
  }
  rpP.x += rpOff;
  transformed = rpP;
}
#ifdef USE_ALPHAHASH
  vPosition = vec3( position );
#endif`;
// The snake template (tools/build_snake.py; RIG.snake): the body lies straight along +z, each vertex's aPivot its point
// on the centreline (x 0, z its arc: s = snout z - aPivot.z from the snout). The centreline is drawn again as a curve of
// headings theta(s) (snTheta), integrated from the snout in SN_N steps (snCurve), its mean point and mean heading taken
// out (the body stays centred on the instance and along its yaw), and each cross-section (position - aPivot) carried
// round to its point and heading. The head (ahead of the neck) keeps the neck's heading, rigid, and turns about the neck
// by the flick. aAnim = (phase, gait, pose, flick):
//   phase  the travelling wave theta = A env(s) sin(phase - k s): animals.js advances it by k times the distance crawled,
//          so the wave stands in the ground's frame and the body slides along its own track (lateral undulation), the
//          head leading;
//   gait   0 lying still (the gentle S: restA, restN) to 1 a full crawl (waveA, waveN);
//   pose   0 stretched out to 1 coiled flat (a spiral from the tail tip at its middle out to the head, the loops
//          touching); below 0 alert, the fore body raised (lift);
//   flick  the head's turn about the neck (signed).
// aAnim2 = (turn: a C along the body, signed as the yaw's turn; the coil's hand: below 0 the other way; the ground's sag
// under the middle of the body, m, signed: the body follows a hollow or a hump; -).
// The player's snake (SN_PATH, groundControl.js): the centreline is the path the head has crawled, so no wave and no coil
// are made here: uSnPath[i].x is the heading of step i (radians, in the instance's frame, as snTheta's), uSnPath[i].y the
// height of node i (the step's start, the snout node 0; m in the model's units, from the instance's origin): the body
// lies over whatever ground, rock or water the head crossed. The curve is not re-centred: the snout stays on the instance
// (0, sn_snoutZ - L/2), where the controller puts its head.
const SNAKE_DECL = `
const int SN_N = 40;
#ifdef SN_PATH
uniform vec2 uSnPath[41];
#endif
#ifdef SN_HOOD
// The hood's display (a hooded snake's alone: the model's rig.hood, from the tree's hood block; see SNAKE_BODY's note).
// aAnim2.w is the display, 0 to 1: the fore body rears first (snRearK), the hood spreads behind it (snHoodK).
float snRearK() { return smoothstep(0.0, 0.7, clamp(aAnim2.w, 0.0, 1.0)); }
float snHoodK() { return smoothstep(0.35, 1.0, clamp(aAnim2.w, 0.0, 1.0)); }
// how far up the raised part the arc s is: 0 at the snout, 1 where the body leaves the ground
float snRearU(float s) { return max(s, sn_snoutZ - sn_neckZ) / (hd_rear * (sn_snoutZ - sn_tailZ)); }
// the body's pitch at arc s (rad, up toward the head): flat on the ground, bending up over the lowest third of the raised
// part to the column's pitch, and level again at the neck, so the head is carried level on top of the column
float snPitch(float s) {
  float u = snRearU(s), hu = (sn_snoutZ - sn_neckZ) / (hd_rear * (sn_snoutZ - sn_tailZ));
  return snRearK() * hd_pitch * smoothstep(hu, hu + hd_nape, u) * (1.0 - smoothstep(0.65, 1.0, u));
}
// the raised part turned to face (the flick's channel, of hd_turn): the column twists, most of it low down
float snFace(float s) { return aAnim.w * hd_turn * snRearK() * (1.0 - smoothstep(0.3, 1.0, snRearU(s))); }
#endif
float snTheta(float s) {
  float L = sn_snoutZ - sn_tailZ, sh = max(s, sn_snoutZ - sn_neckZ);
#ifdef SN_PATH
  float pu = clamp(sh / L * float(SN_N) - 0.5, 0.0, float(SN_N - 1));
  int p0 = int(floor(pu)), p1 = min(p0 + 1, SN_N - 1);
#ifdef SN_HOOD
  return mix(uSnPath[p0].x, uSnPath[p1].x, pu - floor(pu)) + snFace(s);
#else
  return mix(uSnPath[p0].x, uSnPath[p1].x, pu - floor(pu));
#endif
#endif
  float g = clamp(aAnim.y, 0.0, 1.0);
  float A = mix(rig_restA, rig_waveA, g), k = 6.28318 * mix(rig_restN, rig_waveN, g) / L;
  float env = mix(rig_envH, 1.0, smoothstep(0.0, 0.3, sh / L));
  float wave = A * env * sin(aAnim.x - k * sh) - aAnim2.x * rig_bendA * sh / L;
  float d = 2.0 * sn_rad, b = d * rig_coilGap / 6.28318, r0 = d * rig_coilR, u = L - sh;
  float coil = (aAnim2.y < 0.0 ? 1.0 : -1.0) * (sqrt(r0 * r0 + 2.0 * b * u) - r0) / b;
#ifdef SN_HOOD
  return mix(wave, coil, clamp(aAnim.z, 0.0, 1.0)) + snFace(s);
#else
  return mix(wave, coil, clamp(aAnim.z, 0.0, 1.0));
#endif
}
// the centreline in the ground plane (x, z) from the snout: the point at arc sv, the neck's, the mean point and heading
// (a hooded snake's display, SN_HOOD: the raised part's steps are pitched, so they cover less ground and the snout is
// drawn back toward where the body leaves it, the tail staying put; Yv, Yn the rise of the points at sv and the neck)
void snCurve(float sv, out vec2 Pv, out vec2 Pn, out vec2 Pm, out float thm, out float Yv, out float Yn) {
  float L = sn_snoutZ - sn_tailZ, ds = L / float(SN_N), sn = sn_snoutZ - sn_neckZ;
  vec2 P = vec2(0.0); Pv = vec2(0.0); Pn = vec2(0.0); Pm = vec2(0.0); thm = 0.0; Yv = 0.0; Yn = 0.0;
  int iv = min(int(sv / ds), SN_N - 1), in_ = min(int(sn / ds), SN_N - 1);   // the steps holding sv and the neck (the tail tip in the last)
#ifdef SN_HOOD
  vec2 Pu = vec2(0.0), Pc = vec2(0.0); float Y = 0.0;   // the body as it lies unraised; the ground the pitch gave up; the rise so far, from the snout
#endif
  for (int i = 0; i < SN_N; i++) {
    float s0 = float(i) * ds, th = snTheta(s0 + 0.5 * ds);
#ifdef SN_HOOD
    float ph = snPitch(s0 + 0.5 * ds), cp = cos(ph), sp = sin(ph);
    vec2 D = vec2(-sin(th), -cos(th)), P1 = P + D * (ds * cp), Pu1 = Pu + D * ds;
    if (i == iv) { Pv = P + D * ((sv - s0) * cp); Yv = Y + sp * (sv - s0); }
    if (i == in_) { Pn = P + D * ((sn - s0) * cp); Yn = Y + sp * (sn - s0); }
    Pm += 0.5 * (Pu + Pu1); thm += th - snFace(s0 + 0.5 * ds); Pc += D * (ds * (1.0 - cp)); Y += sp * ds; P = P1; Pu = Pu1;
#else
    vec2 D = vec2(-sin(th), -cos(th)), P1 = P + D * ds;
    if (i == iv) Pv = P + D * (sv - s0);
    if (i == in_) Pn = P + D * (sn - s0);
    Pm += 0.5 * (P + P1); thm += th; P = P1;
#endif
  }
  Pm /= float(SN_N); thm /= float(SN_N);
#ifdef SN_HOOD
  Pv += Pc; Pn += Pc; Yv = Y - Yv; Yn = Y - Yn;
#endif
#ifdef SN_PATH
  Pm = vec2(0.0); thm = 0.0;
#endif
}`;
const SNAKE_BODY = `
vec3 animPos = position;
vec3 animP = animPos - aPivot;
mat3 animR = mat3(1.0);
vec3 transformed;
{
  float snL = sn_snoutZ - sn_tailZ, snSv = clamp(sn_snoutZ - aPivot.z, 0.0, snL), snNeck = sn_snoutZ - sn_neckZ;
  vec2 snPv, snPn, snPm; float snThm, snYv, snYn;
  snCurve(snSv, snPv, snPn, snPm, snThm, snYv, snYn);
  mat3 snM = animRY(-snThm);
  float snZ0 = sn_snoutZ - 0.5 * snL;
  vec3 snC = snM * vec3(snPv.x - snPm.x, 0.0, snPv.y - snPm.y) + vec3(0.0, aPivot.y, snZ0);
  animR = animRY(snTheta(snSv) - snThm);
  float snU = snSv / snL, snCoil = clamp(aAnim.z, 0.0, 1.0);
#ifdef SN_HOOD
  // The hood (rig.hood): the ribs of the neck swung out and forward, so the section there widens (hd_width of its
  // width at the widest, hd_peak of the way from hd_from to hd_to along the body, the sides near parallel on to hd_hold
  // of the way, then tapering) and flattens (hd_flat of its depth
  // kept), thinning to its edges as a flap of skin over ribs does; then the section pitched with the raised body.
  // The normals take the section's inverse scale (animR is theirs too).
  float snHk = snHoodK() * (1.0 - snCoil);
  float snHp = mix(hd_from, hd_to, hd_peak), snHw = snHk * smoothstep(hd_from, snHp, snU) * (1.0 - smoothstep(mix(hd_from, hd_to, max(hd_peak, hd_hold)), hd_to, snU));
  vec3 snHs = vec3(1.0 + (hd_width - 1.0) * snHw, 1.0 - (1.0 - hd_flat) * snHw, 1.0);
  float snEdge = clamp(abs(animP.x) / max(0.75 * sn_rad, 1e-5), 0.0, 1.0);
  snHs.y *= 1.0 - 0.55 * snHw * snEdge * snEdge;
  animP *= snHs;
  animR = animR * animRX(-snPitch(snSv)) * mat3(1.0 / snHs.x, 0.0, 0.0, 0.0, 1.0 / snHs.y, 0.0, 0.0, 0.0, 1.0);
  transformed = snC + animR * (animP * snHs);
  float snRise = snYv;
#else
  transformed = snC + animR * animP;
#endif
  if (snSv < snNeck) {   // the head: rigid, turned about the neck by the flick
    vec3 snN = snM * vec3(snPn.x - snPm.x, 0.0, snPn.y - snPm.y) + vec3(0.0, aPivot.y, snZ0);
#ifdef SN_HOOD
    mat3 snF = animRY(aAnim.w * rig_flickYaw * (1.0 - snRearK()));   // (reared, the flick's channel turns the whole raised part: snFace)
    snRise = snYn;
#else
    mat3 snF = animRY(aAnim.w * rig_flickYaw);
#endif
    transformed = snN + snF * (transformed - snN); animR = snF * animR;
  }
#ifdef SN_HOOD
  transformed.y += snRise * (1.0 - snCoil);
#endif
#ifdef SN_PATH
#ifdef SN_HOOD
  { float pq = clamp(mix(snU, max(snU, hd_rear), snRearK()) * float(SN_N), 0.0, float(SN_N)); int q0 = int(floor(pq)), q1 = min(q0 + 1, SN_N); transformed.y += mix(uSnPath[q0].y, uSnPath[q1].y, pq - floor(pq)); }   // the ground the head crossed; the raised part stands on the ground where the body leaves it
#else
  { float pq = clamp(snU * float(SN_N), 0.0, float(SN_N)); int q0 = int(floor(pq)), q1 = min(q0 + 1, SN_N); transformed.y += mix(uSnPath[q0].y, uSnPath[q1].y, pq - floor(pq)); }   // the ground the head crossed
#endif
#else
  transformed.y += aAnim2.z * 4.0 * snU * (1.0 - snU) * (1.0 - snCoil);   // the ground's sag or hump under the body
#endif
  float snUp = max(-aAnim.z, 0.0) * rig_lift * snL * pow(max(0.0, 1.0 - snSv / (0.2 * snL)), 2.0);
  transformed.y += snUp;   // alert: the fore body raised
}
#ifdef USE_ALPHAHASH
  vPosition = vec3( position );
#endif`;
// The female's colours and the push-up's flash (color_vertex): the patches mixed to the file's off colours (the throat's
// forward of the fore legs), brightened by the push-up or aAnim2.z (the patch itself, not its black edge).
const REPTILE_COLOR = `
#ifdef RIG_REPTILE
{
  float rpBlue = clamp(aBlue, 0.0, 1.0);
  vColor.rgb = mix(vColor.rgb, position.z > rep_throatZ ? rep_throatOff : rep_blueOff, rpBlue * (1.0 - aAnim2.w));
  vColor.rgb *= 1.0 + 0.9 * max(max(aAnim.z, 0.0), aAnim2.z) * aAnim2.w * smoothstep(0.6, 0.9, rpBlue);
}
#endif`;
// The skin path's body (see the header): the antlers first (they ride with the head in rest space), then the four joints'
// matrices from the bone texture at the instance's clip and frame, two frames blended, and a second clip blended in for a
// transition. Matrices are blended linearly (a hair of shrink mid-blend, nothing the eye reads on a 0.3 s transition).
const SKIN_DECL = `
attribute vec4 skinIndex; attribute vec4 skinWeight; attribute vec4 aClip; attribute vec4 aBend;
uniform highp sampler2D uBones;
mat3 skinRY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat4 skinBone(int frame, int j) {
  vec4 r0 = texelFetch(uBones, ivec2(j * 3, frame), 0), r1 = texelFetch(uBones, ivec2(j * 3 + 1, frame), 0), r2 = texelFetch(uBones, ivec2(j * 3 + 2, frame), 0);
  return mat4(vec4(r0.x, r1.x, r2.x, 0.0), vec4(r0.y, r1.y, r2.y, 0.0), vec4(r0.z, r1.z, r2.z, 0.0), vec4(r0.w, r1.w, r2.w, 0.0) * skin_ratio + vec4(0.0, 0.0, 0.0, 1.0));
}

// the instance's skinning matrix at phase 0..1 of a clip (first frame, frame count, loop): the two frames round the phase
mat4 skinClip(vec4 c, float phase) {
  float fp = c.x + clamp(phase, 0.0, 0.99999) * c.y;
  int f0 = int(floor(fp)), f1 = f0 + 1, last = int(c.x + c.y) - 1;
  if (f1 > last) f1 = c.z > 0.5 ? int(c.x) : last;
  float u = fp - floor(fp);
  ivec4 j = ivec4(skinIndex + 0.5);
  mat4 M = (skinBone(f0, j.x) * (1.0 - u) + skinBone(f1, j.x) * u) * skinWeight.x;
  if (skinWeight.y > 0.0) M += (skinBone(f0, j.y) * (1.0 - u) + skinBone(f1, j.y) * u) * skinWeight.y;
  if (skinWeight.z > 0.0) M += (skinBone(f0, j.z) * (1.0 - u) + skinBone(f1, j.z) * u) * skinWeight.z;
  if (skinWeight.w > 0.0) M += (skinBone(f0, j.w) * (1.0 - u) + skinBone(f1, j.w) * u) * skinWeight.w;
  return M;
}
// the instance's skinning matrix at one frame (the standing reference the legs' step is measured from)
mat4 skinFrame(int frame) {
  ivec4 j = ivec4(skinIndex + 0.5);
  mat4 M = skinBone(frame, j.x) * skinWeight.x;
  if (skinWeight.y > 0.0) M += skinBone(frame, j.y) * skinWeight.y;
  if (skinWeight.z > 0.0) M += skinBone(frame, j.z) * skinWeight.z;
  if (skinWeight.w > 0.0) M += skinBone(frame, j.w) * skinWeight.w;
  return M;
}`;
const SKIN_BODY = `
vec3 animPos = position;
#ifdef ANIM_ANTLER
  if (aAntler > 0.0) {
    float antSide = position.x >= 0.0 ? 1.0 : -1.0;
    int antTine = int(aTine + 0.5);
    vec3 antBurr = vec3(antSide * antler_burr.x, antler_burr.yz);
    animPos += normal * (0.0045 * (1.0 - 0.55 * aAntler) * aAnim2.y);
    if (antTine == 1) animPos = mix(animPos, vec3(antSide * antler_fork.x, antler_fork.yz), aAnim2.z);
    if (antTine != 3) animPos = antBurr + (animPos - antBurr) * aAnim2.x;
  }
#endif
mat4 skinM;
#ifdef SKIN_LIVE
// a live row (gait.js writeRow: the rows after the clips' frames in the same texture, one per near instance, the
// row -aClip.x - 1; the GPU's sixteen texture units leave no room for a second sampler)
if (aClip.x < -0.5) skinM = skinFrame(int(-aClip.x - 0.5));
else
#endif
skinM = skinClip(skin_clips[int(aClip.x + 0.5)], aClip.y);
if (aClip.w > 0.001) {
  float clipB = floor(aClip.z);
  skinM = skinM * (1.0 - aClip.w) + skinClip(skin_clips[int(clipB + 0.5)], aClip.z - clipB) * aClip.w;
}
mat3 animR = mat3(skinM);
vec3 transformed = (skinM * vec4(animPos, 1.0)).xyz;
// the bend (aBend, from bendOf): the legs' step direction, the head's lead, then the spine, in the body's frame
#ifdef SKIN_LEGS
if (abs(aBend.z) + abs(aBend.w) > 0.002) {
  // the stepping turn: each leg's swing out of standing (its place under the reference frame) is turned about the
  // vertical, the fore legs by aBend.z and the hind legs by aBend.w, so a planted hoof travels round the turn rather
  // than straight back (a standing turn steps sideways, a walk on a curve arcs)
  vec3 legRef = (skinFrame(skin_ref) * vec4(animPos, 1.0)).xyz, legD = transformed - legRef;
  ivec4 lj = ivec4(skinIndex + 0.5);
  vec4 lr = vec4(skin_role[lj.x], skin_role[lj.y], skin_role[lj.z], skin_role[lj.w]);
  float wF = dot(step(0.5, lr) * step(lr, vec4(1.5)), skinWeight), wH = dot(step(1.5, lr), skinWeight);
  if (wF > 0.0) transformed += wF * (skinRY(aBend.z) * legD - legD);
  if (wH > 0.0) transformed += wH * (skinRY(aBend.w) * legD - legD);
}
#endif
#ifdef SKIN_HEAD
{   // the head's lead into a turn (aBend.y) and the player's look (uHeadYaw): the vertices weighted to the neck and
    // head joints turn about the vertical through the neck base
  float headYaw = aBend.y;
  #ifdef PLAYER_HEAD
  headYaw += uHeadYaw;
  #endif
  if (abs(headYaw) > 0.0005) {
    ivec4 hj = ivec4(skinIndex + 0.5);
    float headW = dot(vec4(skin_isHead[hj.x], skin_isHead[hj.y], skin_isHead[hj.z], skin_isHead[hj.w]), skinWeight);
    if (headW > 0.0) {
      vec3 hp = (skinM * vec4(skin_neck, 1.0)).xyz;
      transformed = mix(transformed, skinRY(headYaw) * (transformed - hp) + hp, headW);
    }
  }
}
#endif
#ifdef SKIN_LEGS
if (abs(aBend.x) > 0.0005) {
  // the spine's bend in a turn (aBend.x, rad at the neck): the forequarters swing about the vertical through the hips,
  // the more the further forward (nothing at the hips, all of it from the neck base on), toward the heading the hips
  // lag behind
  float bendT = smoothstep(skin_hipZ, skin_neckZ, animPos.z);
  if (bendT > 0.0) {
    mat3 bendR = skinRY(aBend.x * bendT);
    vec3 bc = vec3(0.0, transformed.y, skin_hipZ);
    transformed = bendR * (transformed - bc) + bc; animR = bendR * animR;
  }
}
#endif
#ifdef USE_ALPHAHASH
  vPosition = vec3( position );
#endif`;
function skinDecl(model) {
  const sk = model.skin; if (!sk) return '';
  const f = x => (+x || 0).toFixed(4);
  const rows = sk.table.map(c => `vec4(${c.first.toFixed(1)}, ${c.count.toFixed(1)}, ${c.loop ? '1.0' : '0.0'}, 0.0)`);
  // the head's joints as a per-joint mask (Neck, Head and the ears: not contiguous once the ears follow the tail)
  const nJ = sk.joints?.length || 0, hs = new Set(sk.head?.set || []);
  const head = sk.head && nJ ? `#define SKIN_HEAD\nconst float skin_isHead[${nJ}] = float[${nJ}](${Array.from({ length: nJ }, (_, j) => hs.has(j) ? '1.0' : '0.0').join(', ')});\nconst vec3 skin_neck = vec3(${sk.head.pivot.map(f).join(', ')});\n` : '';
  const L = sk.legs, legs = L ? `#define SKIN_LEGS\nconst int skin_ref = ${L.ref | 0};\nconst float skin_hipZ = ${f(L.hipZ)}, skin_neckZ = ${f(L.neckZ)};\nconst float skin_role[${L.roles.length}] = float[${L.roles.length}](${L.roles.map(r => r.toFixed(1)).join(', ')});\n` : '';
  return `#define ANIM_SKIN\n${model.live ? '#define SKIN_LIVE\n' : ''}const float skin_ratio = ${f(sk.ratio)};\nconst vec4 skin_clips[${rows.length}] = vec4[${rows.length}](${rows.join(', ')});\n${head}${legs}${SKIN_DECL}\n`;
}
export const skinUniforms = model => model.skin ? { uBones: { value: model.skin.tex } } : {};
// The live pose rows of a model with legs (loadClips: LIVE_ROWS rows after the clips' frames in the clip texture, which is
// then RGBA32F; model.live = { tex, data, base, rows, width }): gait.js writeRow fills row base + r; animals.js takes rows
// 0 .. rows - 2 for its instances and the player's body (groundControl.js) and the lineup page the last. The texture is
// uploaded whole (tens of KB) when needsUpdate is set.
export const LIVE_ROWS = 32;
export const liveRowOf = (model, r) => model.live.base + r;
export const playerLiveRow = model => model.live.base + model.live.rows - 1;
// The carcass's decay (carrion.js, Scavenge 2026-11-02): a dead body writes -(1 + decay) into aAnim.x, the gait phase,
// which is free once the fall is over (the gait's amplitude is 0; a live body's phase is never negative). DECAY_BODY,
// after the pose: the trunk (the middle of the body's length, decay_hz its half length from decay_c) swells by a sixth
// in the bloated band (0.04-0.5), then shrinks toward the spine's line and sinks toward the ground (world up in the
// body's frame, from the instance matrix; decay_hy the half height) in the dried band (0.45-0.8): hide over bones.
// vDecay and vDecayW (the trunk weight times how much the face looks up: the flank the scavengers open) go to the
// fragment (vDecayW: the upper flank, more toward the trunk's middle), where DECAY_FRAG dulls the bloated body, darkens the upper flank to raw red-brown from the opened band
// (0.28 on, and from the first bite, growing down the flank with the share eaten: the channel's whole part, in 15ths) and greys the hide brown in the dried band. Every path (the part rig, the reptile, the skin, the textured
// tier, the depth and silhouette twins) gets the body; only the lit material the colour.
const DECAY_BODY = `
float dkV = aAnim.x < -0.5 ? -aAnim.x - 1.0 : 0.0, dkK = floor(dkV * 0.5 + 0.0001);
vDecay = clamp(dkV - 2.0 * dkK, 0.0, 1.0); vDecayFed = dkK / 15.0; vDecayW = 0.0;
if (vDecay > 0.0) {
  float dkTw = 1.0 - smoothstep(0.45, 0.95, abs(position.z - decay_c.z) / decay_hz);
  vec3 dkUp = normalize(vec3(instanceMatrix[0].y, instanceMatrix[1].y, instanceMatrix[2].y));
  float dkBloat = smoothstep(0.04, 0.22, vDecay) * (1.0 - smoothstep(0.3, 0.5, vDecay));
  float dkDry = smoothstep(0.45, 0.8, vDecay);
  vec3 dkRel = transformed - decay_c;
  vec3 dkRadial = dkRel - vec3(0.0, 0.0, dkRel.z);
  transformed += dkRadial * (0.22 * dkBloat - 0.17 * dkDry) * dkTw;
  float dkH = dot(transformed - decay_c, dkUp) + decay_hy;
  transformed -= dkUp * dkH * 0.22 * dkDry * dkTw;
  float dkMid = 1.0 - clamp(abs(position.z - decay_c.z) / decay_hz, 0.0, 1.0);   // 1 at the trunk's middle, 0 at its ends
  vDecayW = dkMid * smoothstep(0.15, 0.6, dot(normalize(animR * normal), dkUp));   // the upper flank, by how near the middle
}`;
const DECAY_FRAG = `
if (vDecay > 0.0) {
  // opened: the upper flank from the top down, the more the more has been eaten (vDecayFed) and, unfed, a little by the stage
  float dkReach = clamp(max(vDecayFed * 1.6, 0.18 * smoothstep(0.28, 0.5, vDecay)), 0.0, 1.0);
  float dkOpen = smoothstep(1.0 - dkReach, 1.0 - dkReach + 0.1, vDecayW) * step(0.001, dkReach);
  float dkDry = smoothstep(0.5, 0.85, vDecay);
  float dkLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb *= 1.0 - 0.25 * smoothstep(0.08, 0.3, vDecay) * (1.0 - dkDry);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.055, 0.04), dkOpen);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.25, 0.18) * (0.6 + 0.8 * dkLum) * (1.0 - 0.4 * dkOpen), dkDry);   // dried over the opened flank too, darker there
}`;
const decayConsts = model => {
  const g = model.geometry || model.tiers?.[0]; let c = [0, 0.2, 0], hz = 0.5, hy = 0.2;
  if (g) {
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox; if (b && isFinite(b.min.x) && isFinite(b.max.x)) { c = [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2]; hz = Math.max(0.02, (b.max.z - b.min.z) / 2); hy = Math.max(0.01, (b.max.y - b.min.y) / 2); }
  }
  const f = x => x.toFixed(4);
  return { key: `d${c.map(f).join(',')},${f(hz)},${f(hy)}`, decl: `\nvarying float vDecay; varying float vDecayW; varying float vDecayFed;\nconst vec3 decay_c = vec3(${c.map(f).join(', ')});\nconst float decay_hz = ${f(hz)}, decay_hy = ${f(hy)};\n` };
};
const animBody = model => (model.skin ? SKIN_BODY : model.rig?.kind === 'reptile' ? REPTILE_BODY : model.rig?.kind === 'snake' ? SNAKE_BODY : ANIM_BODY) + DECAY_BODY;
const RIG_KEYS = ['spine', 'spinePhase', 'sit', 'foreFold', 'tipLag', 'tipWave', 'tipCurl', 'abduct', 'bob', 'handLag', 'handAmp', 'bow', 'spread', 'collapse', 'flickLift', 'flickOpen',
  'wave', 'waveK', 'envS', 'pushPitch', 'baskAbduct', 'squash', 'legLift', 'hindK', 'bend', 'flickYaw', 'turnFore', 'turnHead', 'eatHead', 'eatTip', 'eatDrop', 'legTuck'];
const SNAKE_KEYS = ['waveA', 'waveN', 'restA', 'restN', 'envH', 'coilR', 'coilGap', 'bendA', 'lift'];   // the snake template's own (RIG.snake; declared for it alone)
// A hooded snake's display (library/animals/locomotion.json's `hood` block at the taxon that has one, written into the
// model's file by the snake builds: extras.rig.hood): rear the share of the body's length raised, pitch the raised
// column's steepest pitch (rad), nape the share of the raised part over which the neck bends from the level head down
// into the column, turn (rad) how far the raised part twists to face; the hood from `from` to `to` along the body (of
// its length, from the snout), widest `peak` of the way along it at `width` times the unspread neck, its sides near
// parallel on to `hold` of the way (a king cobra's long hood; a Naja's oval has hold at its peak), `flat` of its depth kept. hoodOf: the block, complete, or null (no hood: the program is as it was).
export const HOOD_KEYS = ['rear', 'pitch', 'nape', 'turn', 'from', 'to', 'peak', 'hold', 'width', 'flat'];
export const hoodOf = model => { const h = model?.rig?.piv?.hood; return h && model.rig.kind === 'snake' && HOOD_KEYS.every(k => Number.isFinite(+h[k])) ? h : null; };
// aAnim2 is declared for the rig templates, the quadrupeds' gait selector and the antlers (the geometry must then
// carry it: a missing instanced attribute reads (0, 0, 0, 1), a bound gait and no antler growth).
const hasAnim2 = model => !!(model.rig || model.gait || model.antler);
function antlerDecl(model) {
  const f = x => (+x || 0).toFixed(4), v3 = a => `vec3(${a.map(f).join(', ')})`;
  return model.antler ? `#define ANIM_ANTLER\nattribute float aAntler; attribute float aTine;\nconst vec3 antler_burr = ${v3(model.antler.burr)};\nconst vec3 antler_fork = ${v3(model.antler.fork)};\n` : '';
}
function extraDecl(model) {
  let d = hasAnim2(model) && !model.rig ? 'attribute vec4 aAnim2;\n' : '';
  if (model.gait) d += '#define ANIM_GAIT\n';
  return d + antlerDecl(model) + rigDecl(model) + wingDecl(model, { bow: !!model.rig });
}
function rigDecl(model) {
  const r = model.rig; if (!r) return '';
  const f = x => (+x || 0).toFixed(4), v3 = a => `vec3(${a.map(f).join(', ')})`;
  const piv = r.piv || {};
  let d = '#define ANIM_RIG\nattribute vec4 aAnim2;\n';
  if (r.k.ground) d += '#define RIG_GROUND\n';
  for (const k of RIG_KEYS) d += `const float rig_${k} = ${f(r.k[k])};\n`;
  if (piv.chest) d += `#define RIG_CHEST\nconst vec3 rig_pivChest = ${v3(piv.chest)};\n`;
  if (piv.tail_tip) d += `#define RIG_TAILTIP\nconst vec3 rig_pivTail = ${v3(piv.tail)};\n`;
  if (piv.wing && !model.wing) d += `#define RIG_WING\nconst vec3 rig_pivWing = ${v3(piv.wing)};\n`;
  if (r.k.eatTip > 0 && r.eatHip) d += `#define RIG_EATTIP\nconst vec3 rig_pivHip = ${v3(r.eatHip)};\n`;
  if (model.variant) d += '#define ANIM_VARIANT\nattribute vec3 aColorB;\n';
  if (r.kind === 'reptile') {   // the reptile template's spine and patches (extras.rig; see REPTILE_BODY)
    const L = piv.legs || {}, hip = [L.HL, L.HR].filter(Boolean), hy = hip.length ? hip.reduce((a, h) => a + h[1], 0) / hip.length : (piv.hind?.[1] ?? 0.012);
    const hz = hip.length ? hip.reduce((a, h) => a + h[2], 0) / hip.length : (piv.hind?.[2] ?? -0.017);
    d += `#define RIG_REPTILE\nattribute float aBlue;\nconst float rep_snoutZ = ${f(piv.snout_z ?? 0.048)};\nconst float rep_tailEndZ = ${f(piv.tail_end_z ?? -0.13)};\n`
      + `const float rep_bellyY = ${f(piv.belly_y ?? 0.008)};\nconst float rep_drop = ${f(piv.drop ?? 0.007)};\nconst float rep_hipY = ${f(hy)};\nconst float rep_hipZ = ${f(hz)};\n`
      + `const float rep_throatZ = ${f((piv.fore?.[2] ?? 0.017) + 0.004)};\nconst vec3 rep_blueOff = ${v3(piv.blue_off || [0.45, 0.42, 0.35])};\nconst vec3 rep_throatOff = ${v3(piv.throat_off || [0.48, 0.445, 0.38])};\n`;
  }
  if (r.kind === 'snake') {   // the snake template's body (extras.rig; see SNAKE_BODY) and its constants (RIG.snake)
    const sz = piv.snout_z ?? 0.5, tz = piv.tail_end_z ?? -0.5;
    d += `#define RIG_SNAKE\nconst float sn_snoutZ = ${f(sz)};\nconst float sn_tailZ = ${f(tz)};\nconst float sn_neckZ = ${f(piv.neck_z ?? sz - 0.045 * (sz - tz))};\n`
      + `const float sn_rad = ${f(piv.radius_m ?? 0.02 * (sz - tz))};\n`;
    for (const k of SNAKE_KEYS) d += `const float rig_${k} = ${f(r.k[k])};\n`;
    const H = hoodOf(model);   // a hooded snake (the tree's hood block, written into the file by its build): the display's constants
    if (H) d += '#define SN_HOOD\n' + HOOD_KEYS.map(k => `const float hd_${k} = ${f(H[k])};\n`).join('');
    d += SNAKE_DECL + '\n';
  }
  return d;
}
// (the skin path declares aAnim too, for the decay: the deer's twelve attribute slots, the buck's fifteen, under Metal's sixteen)
const animDecl = model => (model.skin ? 'attribute vec4 aAnim;\n' + (model.antler ? 'attribute vec4 aAnim2;\n' : '') + antlerDecl(model) + skinDecl(model)
  : (model.weighted ? '#define ANIM_WEIGHTED\nattribute float aPartW;' : '') + ANIM_DECL_BASE + '\n' + extraDecl(model)) + decayConsts(model).decl;
const programKey = model => `${model.amp.join(',')}|${model.pose.join(',')}|${model.weighted ? 'w' : ''}|${model.rig ? model.rig.name : ''}${hoodOf(model) ? 'h' + HOOD_KEYS.map(k => (+hoodOf(model)[k]).toFixed(3)).join(',') : ''}|${model.gait ? 'g' : ''}|${model.antler ? 'a' : ''}|${model.skin ? `s${model.skin.ratio.toFixed(4)}:${model.skin.key}${model.live ? ':live' : ''}` : ''}|${decayConsts(model).key}${model.wing ? '|' + model.wing.key : ''}`;
export { hasAnim2 };
// The snake template's centreline on the CPU (SNAKE_DECL's snTheta and snCurve, line for line, without SN_PATH): for a
// snake model (model.rig.kind 'snake') posed by (phase, gait, pose, flick) and (bend, hand), the SN_N + 1 nodes from the
// snout to the tail tip in the model's ground plane, re-centred as the shader does: out[2i], out[2i + 1] the node's x and
// z (model units, the snout end first). The player's snake (groundControl.js) seeds its trail with it from the animal it
// enters, so the body it takes is the one it saw: its wave, its turn, its coil.
export const SN_N = 40;
export function snakeLine(model, phase, gait, pose, bend, hand, out = new Float32Array(2 * (SN_N + 1))) {
  const r = model.rig, piv = r.piv || {}, K = r.k, sz = piv.snout_z ?? 0.5, tz = piv.tail_end_z ?? -0.5, L = sz - tz;
  const nz = piv.neck_z ?? sz - 0.045 * L, rad = piv.radius_m ?? 0.02 * L, sn = sz - nz;
  const g = Math.min(1, Math.max(0, gait)), A = K.restA + (K.waveA - K.restA) * g, k = 2 * Math.PI * (K.restN + (K.waveN - K.restN) * g) / L;
  const d = 2 * rad, b = d * K.coilGap / (2 * Math.PI), r0 = d * K.coilR, c = Math.min(1, Math.max(0, pose));
  const theta = s => {
    const sh = Math.max(s, sn), t = Math.min(1, Math.max(0, sh / L / 0.3)), env = K.envH + (1 - K.envH) * t * t * (3 - 2 * t);
    const wave = A * env * Math.sin(phase - k * sh) - bend * K.bendA * sh / L;
    const coil = (hand < 0 ? 1 : -1) * (Math.sqrt(r0 * r0 + 2 * b * (L - sh)) - r0) / b;
    return wave + (coil - wave) * c;
  };
  const ds = L / SN_N; let x = 0, z = 0, mx = 0, mz = 0, thm = 0;
  out[0] = 0; out[1] = 0;
  for (let i = 0; i < SN_N; i++) {
    const th = theta((i + 0.5) * ds), x1 = x - Math.sin(th) * ds, z1 = z - Math.cos(th) * ds;
    mx += 0.5 * (x + x1); mz += 0.5 * (z + z1); thm += th; x = x1; z = z1;
    out[2 * i + 2] = x; out[2 * i + 3] = z;
  }
  mx /= SN_N; mz /= SN_N; thm /= SN_N;
  const cs = Math.cos(thm), sn2 = Math.sin(thm), z0 = sz - 0.5 * L;   // animRY(-thm) (P - Pm) + (0, z0)
  for (let i = 0; i <= SN_N; i++) {
    const vx = out[2 * i] - mx, vz = out[2 * i + 1] - mz;
    out[2 * i] = cs * vx - sn2 * vz; out[2 * i + 1] = sn2 * vx + cs * vz + z0;
  }
  return out;
}

// Light through the feathers (UNDERWING): a bird's wing and tail seen with the sun beyond them glow with the light
// coming through, tinted by the feathers (a red-tail's pale lining and translucent primaries, a turkey vulture's
// silver flight feathers against the black lining), which is what identifies them from below. A transmission term
// for the face the viewer sees when it looks away from the sun: the sun's irradiance through the face (the cosine
// on its far side), stronger toward the sun (a forward-scattering lobe), times the face's own colour, times a
// per-vertex thinness from the parts the rig already tags: the hand (fingers and primaries) most, the arm ramping up
// from the leading edge to the thin trailing edge, the tail less, the body and head hardly at all. The vertex colour's
// brightness stands in for how much light the feathers pass, so dark feathers pass almost none (the raven stays
// black, the hawk's patagial bars and the vulture's lining stay dark). Cloud shadow applies; the cascaded shadow does
// not (the wing would shadow its own underside). Fades out from 300 to 420 m. Flying birds only: not the ground
// raven, and gated by pose for the birds that perch (wings folded, pose 1); the soarers (collapse 0) never perch.
// Cost: a few vertex instructions and two dot products a fragment; ground animals compile without it.
export const underwingLight = { value: 1.0 };   // strength (live tuning)
function underwingSpec(model) {
  const r = model.rig;
  const bird = r ? r.kind === 'bird' && !r.k.ground : (model.amp[3] > 0 || model.pose[3] > 0);
  if (!bird) return null;
  const g = model.geometry || model.tiers?.[0], pa = g?.getAttribute('aPart'), pos = g?.getAttribute('position');
  let lead = -Infinity, trail = Infinity;
  if (pa) for (let i = 0; i < pa.count; i++) { const p = Math.round(pa.getX(i)); if (p === PART.WING_L || p === PART.WING_R) { const z = pos.getZ(i); if (z > lead) lead = z; if (z < trail) trail = z; } }
  if (!(lead > trail)) { lead = 0.1; trail = -0.1; }
  return { lead, inv: 1 / (lead - trail), perch: model.wing ? model.wing.mode === 'fold' : !(r && r.k.collapse === 0) };
}
const UNDERWING_VERT = `
#ifdef ANIM_UNDERWING
{
  int uwPart = int(aPart + 0.5);
  float uwChord = clamp((uw_lead - position.z) * uw_invChord, 0.0, 1.0);   // 0 the leading edge, 1 the trailing edge
  float uwThin = (uwPart >= 9 && uwPart <= 12) ? mix(0.8, 1.0, uwChord)
    : (uwPart == 4 || uwPart == 5) ? mix(0.35, 1.0, uwChord * uwChord)
    : uwPart == 3 ? 0.7 : 0.08;
  vUnderwing = uwThin * smoothstep(0.02, 0.45, dot(vColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
  #ifdef UNDERWING_PERCH
  vUnderwing *= 1.0 - clamp(aAnim.z, 0.0, 1.0);
  #endif
}
#endif`;
const UNDERWING_RE = `
void RE_Direct_Underwing( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_Lambert( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float through = saturate( -dot( geometryNormal, directLight.direction ) ), fwd = saturate( -dot( geometryViewDir, directLight.direction ) );
  uwLight += directLight.color * BRDF_Lambert( material.diffuseColor ) * ( vUnderwing * through * ( 0.8 + 1.2 * fwd * fwd ) );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Underwing`;

// The hero tier (hero.js; tools/hero_model.py): a textured, smooth tier whose normal map rides on the file's tangents
// (HERO_TANGENT: turned by the skin as the normal is; the attribute takes the 14th of Metal's 16 slots on the skin path),
// whose occlusion map darkens the sky light and half the sun's, and whose coat (TEXCOORD_1.x, vHair: 0 bare .. 1 the
// longest hair) scatters light at grazing angles, tinted by the base colour, strongest with the sun behind it (HERO_LIGHT:
// the cloud's and the cascaded shadow on it as on the sun). The player's body adds the shells (HERO_SHELLS, hero.js): the
// body drawn again per shell (gl_InstanceID), pushed out along the skinned normal by its share of the hair's length and
// sagging a little, its strands a hash of the UV: each strand its own length and taper, its root dark and its tip light,
// faded to the strands' mean coverage where a strand is under a pixel (fwidth), so the coat neither shimmers nor crawls.
const HERO_TANGENT = `
#ifdef USE_TANGENT
  #if defined(ANIM_SKIN)
  vec3 objectTangent = normalize(animR * tangent.xyz);
  #else
  vec3 objectTangent = vec3(tangent.xyz);
  #endif
#endif`;
const HERO_VERT = `
vHair = uv1.x;
#ifdef HERO_SHELLS
vLayer = (float(gl_InstanceID) + 1.0) / uShells;
transformed += (objectNormal - vec3(0.0, 0.3 * vLayer, 0.0)) * (vLayer * uFurLen * uv1.x);
#endif`;
const HERO_FUR_FRAG = `
#ifdef HERO_SHELLS
{
  if (vHair < 0.06) discard;
  vec2 fp = vMapUv * uFurDensity, cell = floor(fp), f = fract(fp);
  vec3 h = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))) * 43758.5453);
  float len = mix(0.45, 1.0, h.z);                              // each strand its own length
  float r = 0.5 * max(0.0, 1.0 - vLayer / len);                  // tapering to its tip
  float d = length(f - (0.5 + (h.xy - 0.5) * 0.4));
  float px = max(length(fwidth(fp)), 1e-4);
  float a = step(vLayer, len) * (1.0 - smoothstep(0.35 * r, r + 0.5 * px, d));   // a soft round strand, no hard disc
  float covMean = 0.55 * (1.0 - vLayer) * (1.0 - vLayer) * clamp((1.0 - vLayer) / 0.55, 0.0, 1.0);
  a = mix(a, covMean, smoothstep(0.35, 1.2, px));                // a strand under a pixel: its mean coverage
  a *= smoothstep(0.06, 0.25, vHair);                            // no fur on the nose, eyes and pads
  diffuseColor.rgb *= mix(0.78, 1.12, vLayer);                    // dark at the roots, light at the tips
  diffuseColor.a = a;
  if (a < 0.03) discard;
}
#endif`;
const HERO_LIGHT = `
#ifdef HERO
{
  vec3 hN = inverseTransformDirection(normal, viewMatrix), hV = normalize(cameraPosition - vAtmoPos);
  float rim = pow(1.0 - saturate(dot(hN, hV)), 3.0), back = saturate(dot(-hV, sunDir));
  float coat = rim * (0.12 + 1.3 * back * back) * smoothstep(0.05, 0.3, vHair) * uHeroRim;
  #ifdef HERO_SHELLS
  float lit = cloudOnly(vAtmoPos) * smoothstep(-0.05, 0.1, sunDir.y);   // (the shells: the body under them carries the cascaded shadow's rim)
  #else
  float lit = cloudOnly(vAtmoPos) * csmShadow(vAtmoPos, hN, 1.5, 1.5, 1.0) * smoothstep(-0.05, 0.1, sunDir.y);
  #endif
  reflectedLight.indirectDiffuse += sunLight * BRDF_Lambert(diffuseColor.rgb) * (coat * lit);
  #ifdef USE_AOMAP
  reflectedLight.directDiffuse *= mix(1.0, ambientOcclusion, 0.5);
  #endif
}
#endif`;

// map: a textured tier (the ground raven's lod0): the texture instead of the vertex colours, smooth shaded.
// head: a { value } uniform (radians) that turns the HEAD part about the vertical through its pivot: the player's own
// body (groundControl.js and the other controls), whose head follows the camera's look (flight.js look).
export function animalMaterial(atmosphere, model, { map = null, head = null, snakePath = null, hero = null } = {}) {   // snakePath: the player's snake's { value: Float32Array(82) } (SN_PATH above)
  const m = map ? new THREE.MeshLambertMaterial({ map, vertexColors: false, normalMap: hero?.normalMap || null, aoMap: hero?.aoMap || null }) : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  if (map && hero?.shells) { m.transparent = true; m.depthWrite = false; }
  atmosphere.patchLambert(m);
  const prev = m.onBeforeCompile;
  // The species' amplitudes and poses are baked in as constants, with a cache key per species: the
  // materials would otherwise share one program, and with it the first material's uniform values.
  const v4 = a => `vec4(${a.map(x => x.toFixed(4)).join(', ')})`;
  const consts = `\nconst vec4 uAmp = ${v4(model.amp)};\nconst vec4 uPose = ${v4(model.pose)};`;
  const uw = map ? null : underwingSpec(model);
  const key = `atmosphere-lambert|animal|${programKey(model)}${map ? "|map" : ""}${uw ? `|uw${uw.lead.toFixed(4)},${uw.inv.toFixed(3)},${uw.perch ? 1 : 0}` : ''}${head ? '|head' : ''}${snakePath ? '|snpath' : ''}${map && hero ? `|hero${hero.normalMap ? 'n' : ''}${hero.aoMap ? 'a' : ''}${hero.shells ? 's' : ''}` : ''}`;
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    if (snakePath) shader.uniforms.uSnPath = snakePath;
    if (model.skin) Object.assign(shader.uniforms, skinUniforms(model));
    const uwDecl = uw ? `\n#define ANIM_UNDERWING\n${uw.perch ? '#define UNDERWING_PERCH\n' : ''}const float uw_lead = ${uw.lead.toFixed(4)};\nconst float uw_invChord = ${uw.inv.toFixed(4)};\nvarying float vUnderwing;` : '';
    if (head) shader.uniforms.uHeadYaw = head;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + (snakePath ? '#define SN_PATH\n' : '') + animDecl(model) + consts + uwDecl + (head ? '\n#define PLAYER_HEAD\nuniform float uHeadYaw;' : ''));
    // Smooth shaded (a textured tier): pose first, where the normal begins, so the normals turn with the parts.
    if (map) shader.vertexShader = shader.vertexShader
      .replace('#include <beginnormal_vertex>', animBody(model) + '\nvec3 objectNormal = normal;\n#if defined(ANIM_SKIN)\n  objectNormal = normalize(animR * normal);\n#elif defined(ANIM_WEIGHTED)\n  objectNormal = normalize(mix(normal, animR * normal, aPartW));\n#else\n  objectNormal = animR * normal;\n#endif' + HERO_TANGENT + (hero ? HERO_VERT : ''))
      .replace('#include <begin_vertex>', '');
    if (map && hero) {
      shader.uniforms.uHeroRim = hero.rim || { value: 1 };
      shader.uniforms.uHeroSat = hero.grade || { value: 1 };
      shader.uniforms.uHeroVal = hero.gradeV || { value: 1 };
      if (hero.shells) Object.assign(shader.uniforms, { uShells: hero.shells.shells, uFurLen: hero.shells.len, uFurDensity: hero.shells.density });
      const sh = hero.shells ? '#define HERO_SHELLS\nuniform float uShells; uniform float uFurLen; varying float vLayer;\n' : '';
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n#define HERO\n' + sh + '#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying float vHair;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n#define HERO\n' + (hero.shells ? '#define HERO_SHELLS\nuniform float uShells; uniform float uFurDensity; varying float vLayer;\n' : '') + 'varying float vHair; uniform float uHeroRim; uniform float uHeroSat; uniform float uHeroVal;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, uHeroSat) * uHeroVal;   // the colour rule (hero.js grade)' + HERO_FUR_FRAG)
        .replace('vec3 outgoingLight = reflectedLight.directDiffuse', HERO_LIGHT + '\nvec3 outgoingLight = reflectedLight.directDiffuse');
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <begin_vertex>', animBody(model))
      // a second colour set (the female quail), picked per instance by aAnim2.w
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef ANIM_VARIANT\n  vColor.rgb = mix(vColor.rgb, aColorB, aAnim2.w);\n#endif'
        // velvet: grey-brown skin over the growing antler (the burr ring keeps its colour)
        + '\n#ifdef ANIM_ANTLER\n  if (aAntler > 0.0 && int(aTine + 0.5) != 3) vColor.rgb = mix(vColor.rgb, vec3(0.13, 0.095, 0.07), aAnim2.y);\n#endif'
        + REPTILE_COLOR + UNDERWING_VERT);
    // the carcass's colour (DECAY_FRAG): after the texture and the vertex colour
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vDecay; varying float vDecayW; varying float vDecayFed;')
      .replace('#include <color_fragment>', '#include <color_fragment>' + DECAY_FRAG);
    if (uw) {
      shader.uniforms.underwingK = underwingLight;
      shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', 'vUnderwing *= 1.0 - smoothstep(300.0, 420.0, length(mvPosition.xyz));\n#include <fog_vertex>');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vUnderwing;\nuniform float underwingK;\nvec3 uwLight = vec3(0.0);')
        .replace('#include <lights_lambert_pars_fragment>', '#include <lights_lambert_pars_fragment>' + UNDERWING_RE)
        .replace('vec3 outgoingLight = reflectedLight.directDiffuse', 'reflectedLight.indirectDiffuse += uwLight * underwingK * cloudOnly(vAtmoPos);\nvec3 outgoingLight = reflectedLight.directDiffuse');
    }
  };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
  return m;
}


// Depth-only twin of animalMaterial for the shadow scene (shadows.js renders it with colorWrite off):
// same part animation, so a flapping wing's shadow flaps.
export function animalDepthMaterial(model, { snakePath = null } = {}) {
  const v4 = a => `vec4(${a.map(x => x.toFixed(4)).join(', ')})`;
  return new THREE.ShaderMaterial({
    uniforms: snakePath ? { ...skinUniforms(model), uSnPath: snakePath } : skinUniforms(model),
    vertexShader: `${snakePath ? '#define SN_PATH\n' : ''}${animDecl(model)}
const vec4 uAmp = ${v4(model.amp)};
const vec4 uPose = ${v4(model.pose)};
void main() {
${animBody(model)}
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(transformed, 1.0);
}`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    colorWrite: false, side: THREE.DoubleSide,
  });
}

// The silhouette twin of animalMaterial (herdSilhouette.js: a hidden herd member seen through foliage): the same part
// animation, a flat glow in `soul` fading from fade.x to fade.y m from the eye, drawn only where the body is behind
// what is already drawn (depthFunc GreaterDepth), additive, no depth write.
export function animalSilhouetteMaterial(model, { soul, fade, gain = 0.85 }) {
  const v4 = a => `vec4(${a.map(x => x.toFixed(4)).join(', ')})`;
  return new THREE.ShaderMaterial({
    uniforms: { uSoul: { value: soul }, uSilFade: { value: fade }, ...skinUniforms(model) },
    vertexShader: `${animDecl(model)}
const vec4 uAmp = ${v4(model.amp)};
const vec4 uPose = ${v4(model.pose)};
varying float vSilD;
void main() {
${animBody(model)}
  vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(transformed, 1.0);
  vSilD = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform vec3 uSoul; uniform vec2 uSilFade; varying float vSilD;
void main() { gl_FragColor = vec4(uSoul * ((1.0 - smoothstep(uSilFade.x, uSilFade.y, vSilD)) * ${gain.toFixed(2)}), 1.0); }`,
    // front faces only, pushed a little toward the eye (the polygon offset), so a body's own far side and its parts just
    // behind its nearer parts do not count as hidden; what foliage covers does
    depthFunc: THREE.GreaterDepth, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.FrontSide,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -16,
  });
}

// Planar sun shadow for ground animals: the posed model squashed onto the plane through its feet
// along the sun direction, drawn as one translucent dark shape. Works at any height (the cascaded
// maps only re-render the near cascade per frame, and it switches off above ~110 m). The plane is
// lifted for bedded deer (pose lowers the body by `drop` m). Overlaps of body parts in the merged
// mesh are drawn once each: the stencil-free trick is depthWrite with depthFunc Less on a plane, so
// a second fragment at the same depth fails.
// nearFade: the caster is also in shadows.js cascade 0 (addCaster), so fade the planar shadow out
// where the animal's feet are inside that map (csmMatrix[0] maps them into [0, 1]; it maps everything
// far outside while the cascade is off), handing over across the outer 2-8 % of the box.
export function planarShadowMaterial(model, { drop = model.drop || 0, opacity = 0.42, nearFade = false } = {}) {
  const v4 = a => `vec4(${a.map(x => x.toFixed(4)).join(', ')})`;
  return new THREE.ShaderMaterial({
    uniforms: { sunDir: atmo.sunDir, csmStrength: atmo.csmStrength, opacity: { value: opacity }, csm0: { value: atmo.csmMatrix.value[0] }, ...skinUniforms(model) },
    vertexShader: `${animDecl(model)}
const vec4 uAmp = ${v4(model.amp)};
const vec4 uPose = ${v4(model.pose)};
uniform vec3 sunDir; uniform float csmStrength; uniform mat4 csm0;
varying float vFade;
void main() {
${animBody(model)}
  mat4 m = modelMatrix * instanceMatrix;
  vec4 w = m * vec4(transformed, 1.0);
  float ground = m[3].y + ${drop > 0 ? `${drop.toFixed(3)} * aAnim.z * length(m[0].xyz) + ` : ''}0.08;   // the drop scales with the instance
  vec3 L = sunDir; L.y = max(L.y, 0.12);
  w.xyz -= L * (max(w.y - ground, 0.0) / L.y);
  w.y = ground;
  vFade = csmStrength * smoothstep(0.03, 0.15, sunDir.y);
  ${nearFade ? `vec3 c0 = (csm0 * vec4(m[3].xyz, 1.0)).xyz;
  float edge = min(min(c0.x, 1.0 - c0.x), min(min(c0.y, 1.0 - c0.y), min(c0.z, 1.0 - c0.z)));
  vFade *= 1.0 - smoothstep(0.02, 0.08, edge);` : ''}
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: `uniform float opacity; varying float vFade;
void main() { gl_FragColor = vec4(0.02, 0.025, 0.02, opacity * vFade); }`,
    transparent: true, depthWrite: true, depthFunc: THREE.LessDepth, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}


// ---- the skin path's drive -----------------------------------------------------------------------------------------
// From the part rig's drive values to a clip and a phase, on the CPU, per instance and frame (animals.js update for the
// AI, groundControl.js draw for the player): the state machine below picks a target clip from the speed (m/s), the bedded
// pose (aAnim.z, 0..1) and the head flick (aAnim.w: 1 grazing, below 0 alert), keeps the current clip's phase running,
// and on a change blends from the old clip over `blend` seconds (the old one goes on running in the second slot).
// Gait clips advance by distance: the Walk's stride (tools/bake_clips.py: the planted hoof's ground travel spread over
// the cycle, 0.65 m on the doe) gives planted hooves at any walking speed; the cycle rate is capped so a hurried walk
// (the trot regime, 2.2-3.5 m/s) does not blur, and the Gallop's rate runs between 1.3 and 2.8 Hz about its hand-set
// 3 m stride (an in-place gallop cannot say how far it flies). Idle loops run on the clock from a per-animal seed so a
// herd is not in unison. Clip names are the deer's (library/animals/clips/odocoileus_hemionus.json); another skinned
// species would pass its own table.
export const DEER_DRIVE = {
  idle: ['Idle', 'Idle_2'], relax: 'Idle_Headlow', graze: 'Eating', walk: 'Walk', run: 'Gallop', bed: 'bed', alert: 'Idle',
  runAt: 3.5, walkAt: 2.8, walkMaxHz: 2.6, runHz: [1.3, 2.8], blend: { bed: 1.0, graze: 0.5, gait: 0.3, idle: 0.5, turn: 0.2, turnOut: 0.5 },
  // The stepping turn (owner, 2026-10-29: "when a deer rotates or turns in place it should move its legs and step for its
  // torso to move"). Standing (under 0.08 m/s) and turning faster than `on` rad/s, the deer steps: the Walk clip over the
  // standing clip it came from (idle, grazing or alert), at `amp` of its stride (0.4 for a slow turn, 0.6 at 2 rad/s and
  // over), the step rate from the hooves' ground travel round the turn (`r` m from the turning centre to a hoof: a radian
  // of turn moves a hoof r m, a step covers amp x the Walk's 0.65 m stride), held to `hz`. It goes back to standing once
  // the turn has been under `off` for `hold` s (the step under way finishes), so it does not flicker at the threshold.
  // The drawn body follows the legs (turnFollow): its yaw lags the control yaw by `lag` s, never more than `maxLag` rad,
  // fully under lagV[0] m/s and not at all from lagV[1] (a walking or running body faces where it goes).
  turn: { on: 0.45, off: 0.2, hold: 0.35, r: 0.42, amp: [0.4, 0.6], hz: [0.7, 2.4], lag: 0.15, maxLag: 0.44, lagV: [0.3, 1.2], rateK: 12, maxRate: 8 },
  // The bend (bendOf, drawn by SKIN_BODY): the spine bends `spine` of the lag between the control yaw and the drawn hips
  // (1: the head faces where the deer is going, the hips still behind), the head leads a turn by `lead` rad per rad/s
  // up to `leadMax`, and the legs' step turns by the hooves' travel round the turn against the travel ahead, the speed
  // floored at `vMin` m/s so a standing turn steps square sideways.
  bend: { spine: 1.0, lead: 0.12, leadMax: 0.25, vMin: 0.1 },
};
// The stepping turn on the part rig (the gray fox, coyote, mountain lion and black bear; owner, 2026-10-29: the legs move
// first and pull the body round): DEER_DRIVE.turn's thresholds, step amplitude and rate and the drawn body's lag
// (turnFollow takes this as its D), the hoof's lever r from each body's half length (groundControl.js S.half,
// animals.js MAMMAL half). The legs' swing is turned about the vertical by atan2(w r, max(v, vMin)) in aAnim2.z
// (ANIM_BODY under ANIM_GAIT): the fore legs toward the turn, the hind legs away.
// The other walkers (owner, 2026-10-29: "did you do this for all animals"), each in its own way, as turnFollow's D (.turn)
// and for the step (groundControl.js animate, squirrelControl.js ground, animals.js turnStep and the updates):
//   rodent  the brush rabbit, jackrabbit, vole, ground squirrel and gray squirrel on the ground: the bound at `amp` of
//           its slow length (GROUND bound(0.5); the squirrel's 0.48 m), the rate from the fore feet's travel round the
//           hind feet they pivot on (lever twice the half length), the lift and rock at the slow values times the amp;
//           the fore pair's swing turned by atan2(w lever, max(v, vMin)) in aAnim2.z (RIG turnFore). The body lags
//           0.1 s, never more than 0.3 rad (small bodies turn quick).
//   bird    the quails and the turkey: walking in place, short steps at `amp` of the walk (lever the half length, the
//           walk's stride); the head leads the turn by `lead` rad per rad/s up to `leadMax` (aAnim2.z, RIG turnHead).
//           The turkey turns at the deer's rates (w, fast); the quails at the small bodies'.
//   lizard  no lag (lag 0): the C-bend (aAnim2.x) is `bendK` x the turn rate, capped at `bendMax` (the template's 0.8),
//           the legs at the sprawl gait at `amp` (lever the half length, LIZ.stride per cycle).
// w, fast: the AI's turn-rate cap (rad/s walking, fleeing; animals.js drSteer); slow: a standing turn to a new heading.
const SMALL_TURN = { on: 0.45, off: 0.2, hold: 0.3, hz: [1, 3.5], lagV: [0.2, 1.0], rateK: 12, maxRate: 10 };
const BIRD_TURN = { turn: { ...SMALL_TURN, amp: [0.45, 0.65], lag: 0.12, maxLag: 0.35 }, vMin: 0.1, lead: 0.15, leadMax: 0.35, w: 3.5, fast: 8, slow: 2.5 };
export const PART_TURN = { turn: { on: 0.45, off: 0.2, hold: 0.35, amp: [0.4, 0.6], hz: [0.7, 2.4], lag: 0.15, maxLag: 0.44, lagV: [0.3, 1.2], rateK: 12, maxRate: 8 }, vMin: 0.1,
  rodent: { turn: { ...SMALL_TURN, amp: [0.35, 0.5], lag: 0.1, maxLag: 0.3 }, vMin: 0.1, w: 3.5, fast: 8, slow: 2.5 },
  bird: BIRD_TURN, turkey: { ...BIRD_TURN, w: 2.2, fast: 6, slow: 1.2 },
  lizard: { turn: { ...SMALL_TURN, hold: 0.25, amp: [0.3, 0.45], hz: [1.2, 4], lag: 0, maxLag: 0 }, bendK: 0.25, bendMax: 0.8, w: 3.5, fast: 8 } };
if (typeof globalThis !== 'undefined') globalThis.__weDeerDrive = DEER_DRIVE;   // debugging: thresholds, rates, force
export function makeClipState() { return { cur: -1, prev: 0, pA: 0, pB: 0, blend: 0, seed: Math.random(), kind: '', kindB: '', tBlend: 0.3, y0: NaN, dy: 0, wr: 0, tq: 0, th: 0, quick: 0 }; }
const standKind = (flick) => flick > 0.5 ? 'graze' : flick < -0.15 ? 'alert' : 'idle';
// kind: what the current clip is for (idle, graze, bed, walk, run, turn), for the hysteresis and the blend time
function pickClip(D, st, speed, pose, flick, dt) {
  if (D.force) return D.force;   // debugging: __weDeerDrive.force = 'bed' holds every deer in one clip
  if (pose > 0.5) { st.tq = 0; return 'bed'; }
  if (speed > D.runAt || (st.kind === 'run' && speed > D.walkAt)) { st.tq = 0; return 'run'; }
  if (speed > 0.08) { st.tq = 0; return 'walk'; }
  const T = D.turn;
  if (T) {
    if (Math.abs(st.wr) > (st.kind === 'turn' || st.kind === 'walk' ? T.off : T.on)) st.tq = T.hold; else st.tq -= dt;   // a walk that stops mid-turn steps on
    if (st.tq > 0) return 'turn';
  }
  return standKind(flick);
}
// The inverse of the blend's ease (smoothstep): the blend parameter whose eased weight is y.
const unEase = y => 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, Math.max(0, y))) / 3);
// The yaw the body is drawn at, and the turn rate the drive steps to (st.wr, rad/s, smoothed), from the control yaw
// (flight.yaw for the player, a.yaw for the AI) each frame. Call it before driveClips. The control yaw is untouched;
// only the drawn body lags (D.turn: lag, maxLag, lagV). A jump of over 1.2 rad in a frame (a placement) snaps.
export function turnFollow(D, st, yaw, speed, dt) {
  const T = D.turn;
  if (!T || st.y0 !== st.y0 || !(dt > 0)) { st.y0 = yaw; st.dy = yaw; st.wr = 0; return yaw; }
  let d = yaw - st.y0; d = Math.atan2(Math.sin(d), Math.cos(d)); st.y0 = yaw;
  if (Math.abs(d) > 1.2) { st.dy = yaw; st.wr = 0; return yaw; }
  const raw = Math.max(-T.maxRate, Math.min(T.maxRate, d / dt));
  st.wr = raw + (st.wr - raw) * Math.exp(-T.rateK * dt);
  const k = Math.min(1, Math.max(0, (T.lagV[1] - speed) / (T.lagV[1] - T.lagV[0])));
  if (k <= 0) { st.dy = yaw; return yaw; }
  let e = st.dy - yaw; e = Math.atan2(Math.sin(e), Math.cos(e)) * Math.exp(-dt / (T.lag * k));
  const m = T.maxLag * k; if (e > m) e = m; else if (e < -m) e = -m;
  st.dy = yaw + e;
  return st.dy;
}
// The bend the body is drawn with (aBend; after turnFollow and driveClips): x the spine's bend at the neck (rad: the
// forequarters swing on toward the control yaw the hips lag behind), y the head's lead into the turn, z and w the fore
// and hind legs' step direction: the angle the Walk's leg swing is turned about the vertical, from the hooves' travel
// round the turn against the travel ahead (atan2(w r, v): a standing turn steps sideways, the fore hooves toward the
// turn and the hind hooves away; a walk on a curve arcs). Only while a gait clip plays (the standing clips' legs stay).
export function bendOf(D, st, speed, yaw, skin, out, o) {
  const B = D.bend, L = skin.legs;
  let e = yaw - st.dy; e = Math.atan2(Math.sin(e), Math.cos(e));
  const stepping = st.kind === 'turn' || st.kind === 'walk' || st.kind === 'run' || (st.blend > 0 && (st.kindB === 'turn' || st.kindB === 'walk' || st.kindB === 'run'));
  const v = Math.max(speed, B.vMin);
  out[o * 4] = B ? e * B.spine : 0;
  out[o * 4 + 1] = B ? Math.max(-B.leadMax, Math.min(B.leadMax, st.wr * B.lead)) : 0;
  out[o * 4 + 2] = stepping && L ? Math.atan2(st.wr * L.legZ[0], v) : 0;
  out[o * 4 + 3] = stepping && L ? Math.atan2(st.wr * L.legZ[1], v) : 0;
}
export function driveClips(skin, D, st, speed, pose, flick, dt, out, o) {
  const kind = pickClip(D, st, speed, pose, flick, dt);
  const C = skin.clip, T = skin.table, TN = D.turn;
  if (kind !== st.kind) {
    const nameOf = k => k === 'idle' ? D.idle[Math.floor(st.seed * D.idle.length) % D.idle.length] : k === 'turn' ? D.walk : D[k];
    const next = C[nameOf(kind)] ?? 0, fromTurn = st.kind === 'turn';
    const tB = () => (st.quick || 1) * D.blend[kind === 'bed' || st.kind === 'bed' ? 'bed' : fromTurn ? 'turnOut' : kind === 'turn' ? 'turn' : kind === 'graze' || st.kind === 'graze' ? 'graze' : kind === 'walk' || kind === 'run' ? 'gait' : 'idle'];   // quick: a dead body's bed clip (animals.js kill)
    if (st.blend > 0 && next === st.prev && next !== st.cur) {
      // back to the clip it is leaving (out of a turn to the standing clip it stepped over, or a change undone mid-blend):
      // swap the slots, each clip keeping its phase and the outgoing one fading from the share it had
      st.prev = st.cur; const p = st.pA; st.pA = st.pB; st.pB = p; st.blend = 1 - st.blend; st.kindB = st.kind; st.tBlend = tB();
    } else if (st.cur >= 0 && next !== st.cur) {
      st.prev = st.cur; st.pB = st.pA; st.kindB = st.kind;
      st.blend = fromTurn ? 1 - st.blend : 1;   // out of a turn the Walk leaves from the share it had
      // a gait change keeps the left fore hoof where it is in the stride
      const a = T[st.cur], b = T[next];
      st.pA = a.stride_m && b.stride_m ? ((st.pA - (a.touchdown || 0) + (b.touchdown || 0)) % 1 + 1) % 1 : st.seed;
      st.tBlend = tB();
    } else if (st.cur < 0) { st.pA = st.seed; st.blend = 0; }
    else if (kind === 'turn') {   // from the walk (the same clip): the standing clip comes in under it
      if (st.blend < 0.001 || st.prev === st.cur) { const sk = standKind(flick); st.prev = C[nameOf(sk)] ?? 0; st.pB = st.seed; st.kindB = sk; st.blend = 0; }
      st.tBlend = D.blend.turn;
    } else if (fromTurn) st.tBlend = D.blend.gait;   // into the walk (the same clip): the standing clip fades
    st.cur = next; st.kind = kind;
  }
  // the turn's step: amplitude and rate from the turn rate (D.turn above)
  let tAmp = 1;
  if (kind === 'turn' || st.kindB === 'turn') {
    const w = Math.abs(st.wr), u = Math.min(1, Math.max(0, (w - TN.on) / (2 - TN.on))), stride = T[C[D.walk] ?? 0].stride_m || 0.65;
    tAmp = TN.amp[0] + (TN.amp[1] - TN.amp[0]) * u;
    st.th = Math.min(TN.hz[1], Math.max(TN.hz[0], w * TN.r / (tAmp * stride)));
  }
  // phases: the current clip's by distance (a gait), by the turn (a stepping turn) or on the clock (a loop); the old one goes on the same way
  const rate = (c, k) => {
    if (k === 'turn') return st.th;
    if (c.stride_m) {
      if (k === 'run') return Math.min(D.runHz[1], Math.max(D.runHz[0], speed / c.stride_m));
      return Math.min(D.walkMaxHz, Math.max(speed, TN ? Math.abs(st.wr) * TN.r : 0) / c.stride_m);   // a tight turn at a walk steps quicker
    }
    return c.duration > 0 ? 1 / c.duration : 0;
  };
  st.pA = (st.pA + dt * rate(T[st.cur], kind)) % 1;
  if (kind === 'turn') {   // the standing clip stays under the Walk at 1 - amp
    const bt = unEase(1 - tAmp), s = dt / (st.tBlend || 0.2);
    st.blend = st.blend > bt ? Math.max(bt, st.blend - s) : Math.min(bt, st.blend + s);
    st.pB = (st.pB + dt * rate(T[st.prev], st.kindB)) % 1;
  } else if (st.blend > 0) { st.pB = (st.pB + dt * rate(T[st.prev], st.kindB)) % 1; st.blend = Math.max(0, st.blend - dt / (st.tBlend || 0.3)); }
  const w = st.blend * st.blend * (3 - 2 * st.blend);   // eased
  out[o * 4] = st.cur; out[o * 4 + 1] = st.pA; out[o * 4 + 2] = st.prev + Math.min(st.pB, 0.9999); out[o * 4 + 3] = w;
}
