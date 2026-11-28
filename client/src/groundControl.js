import * as THREE from 'three';
import { trunkAt } from './animals.js';
import { animalMaterial, animalDepthMaterial, hasAnim2, antlerState, driveClips, makeClipState, DEER_DRIVE, turnFollow, bendOf, PART_TURN } from './animalModels.js';
import { heroPlayer } from './hero.js';
import { addCaster } from './shadows.js';
import { HerdMarks } from './herdMarks.js';
import { HerdSilhouette } from './herdSilhouette.js';
import { Locomotion } from './locomotion.js';
import { LegsBody } from './legs.js';   // the quadrupeds' leg engine (gait.js; docs/movement.md "The legs")
import * as Snake from './snake.js';   // a tile's own snakes (rig 'snake': the body along the head's path; docs/movement.md "The snake")

// The playable walkers (owner's request 2026-10-26, "make the other animals playable"): one controller for every
// species that lives on the ground, parameterised per species by GROUND below. Black-tailed deer (doe and buck), gray
// fox, coyote, mountain lion, black bear, brush rabbit, black-tailed jackrabbit, California vole, California ground squirrel,
// western fence lizard, and the wild turkey, California quail and mountain quail on foot. When the player is one of them main.js calls
// this instead of flight.update; it drives `flight.pos` and `flight.yaw` (forward -z at yaw 0) as the squirrel's
// controller does, so the forest, grass, minimap, identify, animals and sound follow it. The raven's body is hidden.
//
// The ground is the squirrel controller's (squirrelControl.js, read only): footing() for the drawn terrain, close rock
// tops (stepped onto up to the species' `step`, otherwise a wall to jump), creek beds and pond levels; its tree index
// and animals.js trunkAt keep the body out of the drawn trunks; crownClear keeps the camera's line out of the crowns.
//
// Controls: W runs (a walk at first, building to the species' top speed over `ramp` s: a deer walks, trots, then
// gallops; Shift + W keeps to a walk, a stalk for the lion), S backs, A / D or a drag turn, a vertical drag tilts the
// look. Space jumps (`jumpH` m high, `jumpL` m long from a stand, further at a run); the turkey and the quail, from a
// run, flush instead: a whirring climb, a glide on bowed wings and a landing within a few seconds (A / D steer it,
// Space again a few more beats). Shift held still: alert, head up (the canids, deer, lion and birds) or sat up on the
// haunches (rabbits, vole, ground squirrel: the sentinel's bolt upright); the lizard does its push-ups. E: the species'
// idle act (graze, sniff, nibble, peck, a turkey's scratch, a lizard's head flick). X: lie down (bed), a jackrabbit's
// hunch in its form, the lizard's flat bask; X again or any move gets up. Water deeper than `wade` stops it at the
// edge (the small ones at the shore; deer, coyote and lion wade in), and wading slows it.
//
// The model is the AI's: animals.playerModel(name) (the drawn mesh's lod0, or the procedural model while it loads),
// one extra instance per model with its own aAnim / aAnim2, posed from this controller's state by the same rig
// templates the AI drives (quadruped walk / trot / gallop with the gait selector, the rodent's bound and sit-up, the
// bird's walk, peck and flush, the reptile's dash, bend and push-up). Entering from the spirit (enterAt) carries over
// the AI animal's size, colour variant (a hen quail or turkey, a male lizard), a buck's antlers, and its pose and gait
// phase, so a bedded deer stays bedded and a running fox keeps its stride.

const TAU = Math.PI * 2, G = 9.8;
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = u => u * u * (3 - 2 * u);

// Per species (m, m/s, rad/s, s). rig: how the model is posed (quad, rodent, bird, lizard); model: animals.js DRAWN
// name. walk / run / back: speeds (W builds from walk to run over ramp s); accel, stop: 1/s toward the target speed;
// turn: rad/s at a walk (less at a run); jumpH, jumpL: a standing jump's height and length; step: a rise taken without
// a jump; wade: the deepest water it walks in; half: half its body length (the slope it stands on); rad: its body's
// radius (kept off the trunks); shoulder: its height at the shoulder (the trunk test's height, the HUD). cam: the
// chase camera, scaled to the body: back, up, look (the aim ahead), aimUp, side (rad off the heading), clear (m over
// the ground round the lens) and near (the near plane). Gait: quad stride (m, as animals.js MAMMAL) and trot (m/s: the
// trot-to-gallop switch); rodent bound(v) (m per bound), lift(v) (m of air in a bound), rock (pitch in a bound);
// bird stride. act: E's head dip (flick; dig: a quadruped's shoulders down and the head working) and how long (s); alert: Shift's head lift (flick) or sit-up (pose); rest:
// X's pose (null: none). flush (birds): the flush flight from a run over `from` m/s: speed, duration, climb, beat Hz.
// Framing (owner, 2026-10-27: "raise the camera so that the animal is in the bottom third of the screen"): the camera
// sits CAM_RAISE times higher than each body's `up`, and its pitch is set each frame from the line to the body's centre
// so that centre lands FRAME_Y of the half view below the screen's middle (-0.45: a little under a third up from the
// bottom), whatever the body's size, its sitting or the ground; the drag's tilt adds to it. The yaw stays the aim's.
export const CAM_RAISE = 1.3, FRAME_Y = -0.45, CAM_PLUS = { back: 0.5, up: 0.2 };   // CAM_PLUS: m added to every body's chase distance (owner, 2026-10-27: a rabbit's camera sat on its back)
// The herd pilot (owner, 2026-10-27): in a member of a herd, covey or flock (HERD_WORD's species; the animal's group,
// animals.js pilot) the group trends toward a point HERD_LEAD body half-lengths ahead of the player while the player
// steers; after HERD_IDLE s without a key the group takes back over: it goes on with its own life from where it is,
// and the player's body walks with it as a member (herdDrive: keys synthesized toward its slot, behind the leader in
// file or round the centre) until any key, which takes the reins back. The HUD's where line says which.
const HERD_WORD = { odocoileus_hemionus: 'herd', callipepla_californica: 'covey', oreortyx_pictus: 'covey', meleagris_gallopavo: 'flock',
  cervus_canadensis: 'herd', mergus_merganser: 'flock', anas_platyrhynchos: 'flock' };
const HERD_LEAD = 5, HERD_IDLE = 6;
// The catch (2026-10-30, docs/movement.md "The catch"): a hunter's catch move is its family's (S.catch). 'leap' (Felidae): the
// rush's last bound within d m of prey ahead is a leap of dur s and peak m that homes on the prey and lands with the
// forequarters over its back (over m short of it), the head driven down into the neck; the kill at the landing within
// reach (animals.js catchNear), a miss a twist away; then the body crouches over its kill for feed s, head low, until a
// key moves it (E beside a kill crouches again). CARRION.feed in animals.js is the AI's 45 s.
// 'pounce' (Canidae: the mousing pounce): E within d m of prey ahead (or a rush that reaches it) fixes it, frozen and
// braced with the head cocked for fix s (none from a run), then springs high and stiff-legged (peak: the body's jump
// height x peakK) onto where the prey was, the head down at the forepaws at the landing; a kill is taken with a head
// toss of toss s and the nose down at it; a miss gets quick paw strikes (pawHz) for paw s, then the nose down.
// The eat (Aaron, 2026-11-03: "a more dramatic eating/gathering animation - for instance a quail's head should lower all
// the way to the ground"): while E's act runs where the body's food is (needs.js: one of its gather resources this season
// scores at least EAT_MIN under it, or a named food plant; or a carcass it is feeding on), the head goes all the way down
// to it: a flick of 1 on the leg engine (gait.js reachDip: the nose at the ground, the forequarters lowered if the neck is
// short) and for the deer's Eating clip, EAT_PECK on the part rig (animalModels.js eatReach: a bird leans over its feet
// and its bill reaches the ground; a rodent's nose goes to the grass). The quails and the turkey peck faster at food; the
// rodents keep their nose down, nibbling. An act with no food here is the old, shallower dip (a look, a sniff).
const EAT_MIN = 25, EAT_PECK = 2;
const CATCH = { leap: { d: 3.2, dur: 0.45, peak: 0.55, over: 0.7, feed: 45, twist: 0.4 },
  pounce: { d: 2.6, fix: 0.45, dur: 0.55, peakK: 0.65, toss: 0.3, paw: 0.75, pawHz: 4 } };
export const GROUND = {
  odocoileus_hemionus: { short: 'deer', common: 'black-tailed deer', model: 'deer', rig: 'quad',
    walk: 1.3, run: 12, back: 0.8, ramp: 3, accel: 2.2, stop: 4, turn: 1.8, jumpH: 1.6, jumpL: 3.5, step: 0.5, wade: 0.7,
    half: 0.6, rad: 0.3, shoulder: 0.95, stride: 1.0, trot: 3,
    cam: { back: 4, up: 1.7, look: 3, aimUp: 1.0, side: 0.35, clear: 0.35, near: 0.25 },
    act: { flick: 1, t: 4, word: 'grazing' }, alert: { flick: -0.4 }, rest: 'bed' },
  urocyon_cinereoargenteus: { short: 'fox', common: 'gray fox', model: 'fox', rig: 'quad',
    walk: 1.0, run: 9, back: 0.7, ramp: 2, accel: 3.5, stop: 6, turn: 2.6, jumpH: 0.8, jumpL: 1.6, step: 0.35, wade: 0.2,
    half: 0.25, rad: 0.12, shoulder: 0.37, stride: 0.6, trot: 2.3, sprint: 4, recover: 25, catch: 'pounce',
    cam: { back: 2.2, up: 0.75, look: 1.5, aimUp: 0.35, side: 0.4, clear: 0.25, near: 0.15 },
    act: { flick: 1, t: 3, word: 'sniffing' }, alert: { flick: -0.3 }, rest: 'bed' },
  canis_latrans: { short: 'coyote', common: 'coyote', model: 'coyote', rig: 'quad',
    walk: 1.2, run: 12, back: 0.8, ramp: 2.5, accel: 3, stop: 5, turn: 2.2, jumpH: 1.0, jumpL: 2.2, step: 0.4, wade: 0.4,
    half: 0.35, rad: 0.18, shoulder: 0.58, stride: 0.8, trot: 2.8, sprint: 7, recover: 30, catch: 'pounce',
    cam: { back: 2.8, up: 1.0, look: 2, aimUp: 0.5, side: 0.4, clear: 0.3, near: 0.2 },
    act: { flick: 1, t: 3, word: 'sniffing' }, alert: { flick: -0.3 }, rest: 'bed' },
  puma_concolor: { short: 'lion', common: 'mountain lion', model: 'lion', rig: 'quad',
    walk: 1.0, run: 14, back: 0.7, ramp: 1.0, accel: 4, stop: 5, turn: 2.0, jumpH: 1.6, jumpL: 4.5, step: 0.5, wade: 0.45,   // ramp 1 s: a cat's rush is explosive (the hunt)
    half: 0.45, rad: 0.25, shoulder: 0.72, stride: 1.0, trot: 2.0, stalk: 0.45, sprint: 3, recover: 25, catch: 'leap',
    cam: { back: 3.5, up: 1.3, look: 2.5, aimUp: 0.6, side: 0.35, clear: 0.3, near: 0.2 },
    act: { flick: 0.6, t: 3, word: 'sniffing' }, alert: { flick: -0.3 }, rest: 'bed' },
  // the black bear: an amble, a bounding run in bursts (to ~13 m/s), a heavy short jump; E digs and scratches at the
  // ground (the head down), X lies down
  ursus_americanus: { short: 'bear', common: 'black bear', model: 'bear', rig: 'quad',
    walk: 1.0, run: 11, back: 0.6, ramp: 3, accel: 2.5, stop: 4, turn: 1.6, jumpH: 0.7, jumpL: 1.8, step: 0.55, wade: 0.7,
    half: 0.5, rad: 0.3, shoulder: 0.8, stride: 0.9, trot: 2.6,
    cam: { back: 3.8, up: 1.4, look: 2.5, aimUp: 0.6, side: 0.35, clear: 0.35, near: 0.2 },
    act: { flick: 1, dig: true, t: 4, word: 'digging' }, alert: { flick: -0.4 }, rest: 'bed' },
  sylvilagus_bachmani: { short: 'rabbit', common: 'brush rabbit', model: 'rabbit', rig: 'rodent',
    walk: 1.0, run: 7, back: 0.5, ramp: 1, accel: 5, stop: 8, turn: 3.5, jumpH: 0.35, jumpL: 0.9, step: 0.15, wade: 0.04,
    half: 0.12, rad: 0.07, shoulder: 0.15,
    bound: v => v > 2 ? 0.9 : 0.32, lift: v => v > 2 ? 0.13 : 0.06, rock: 0.18,
    cam: { back: 1.0, up: 0.32, look: 0.8, aimUp: 0.15, side: 0.4, clear: 0.12, near: 0.06 },
    act: { nibble: true, t: 3, word: 'nibbling' }, alert: { pose: 1 }, rest: 'freeze' },
  lepus_californicus: { short: 'jackrabbit', common: 'black-tailed jackrabbit', model: 'jackrabbit', rig: 'rodent',
    walk: 1.2, run: 14, back: 0.6, ramp: 1.5, accel: 4, stop: 6, turn: 3, jumpH: 0.6, jumpL: 2.2, step: 0.2, wade: 0.07,
    half: 0.2, rad: 0.09, shoulder: 0.3,
    bound: v => Math.min(6, 0.35 + 0.28 * v), lift: v => 0.035 + 0.02 * v, rock: 0.14,
    cam: { back: 1.5, up: 0.5, look: 1.2, aimUp: 0.25, side: 0.4, clear: 0.15, near: 0.08 },
    act: { flick: 0.9, nibble: true, t: 3, word: 'feeding' }, alert: { pose: 1 }, rest: 'hunch' },
  microtus_californicus: { short: 'vole', common: 'California vole', model: 'vole', rig: 'rodent',
    walk: 0.4, run: 1.6, back: 0.3, ramp: 0.6, accel: 8, stop: 12, turn: 4, jumpH: 0.05, jumpL: 0.12, step: 0.04, wade: 0.01,
    half: 0.05, rad: 0.025, shoulder: 0.04,
    bound: () => 0.09, lift: () => 0.004, rock: 0,
    cam: { back: 0.2, up: 0.07, look: 0.25, aimUp: 0.03, side: 0.35, clear: 0.035, near: 0.02 },
    act: { nibble: true, t: 2.5, word: 'clipping grass' }, alert: { pose: 1 }, rest: null },
  otospermophilus_beecheyi: { short: 'groundsquirrel', common: 'California ground squirrel', model: 'ground-squirrel', rig: 'rodent',
    walk: 0.5, run: 4.5, back: 0.4, ramp: 0.8, accel: 6, stop: 9, turn: 3.5, jumpH: 0.15, jumpL: 0.35, step: 0.1, wade: 0.02,
    half: 0.1, rad: 0.05, shoulder: 0.09,
    bound: v => v > 2 ? 0.32 : 0.16, lift: v => v > 2 ? 0.025 : 0.01, rock: 0.1,
    cam: { back: 0.6, up: 0.18, look: 0.5, aimUp: 0.08, side: 0.4, clear: 0.07, near: 0.04 },
    act: { nibble: true, t: 3, word: 'picking seeds' }, alert: { pose: 1 }, rest: null },
  sceloporus_occidentalis: { short: 'lizard', common: 'western fence lizard', model: 'lizard', rig: 'lizard',
    walk: 0.6, run: 2.5, back: 0.3, ramp: 0.4, accel: 10, stop: 14, turn: 4, jumpH: 0.05, jumpL: 0.15, step: 1.2, wade: 0.01,
    half: 0.04, rad: 0.02, shoulder: 0.025,
    cam: { back: 0.3, up: 0.09, look: 0.3, aimUp: 0.02, side: 0.35, clear: 0.035, near: 0.02 },
    act: { headFlick: true, t: 0.8, word: 'watching' }, alert: { pushups: true }, rest: 'bask' },
  meleagris_gallopavo: { short: 'turkey', common: 'wild turkey', model: 'turkey', rig: 'bird',
    walk: 0.7, run: 6, back: 0.4, ramp: 2, accel: 3, stop: 5, turn: 2.2, jumpH: 0.25, jumpL: 0.4, step: 0.3, wade: 0.15,
    half: 0.3, rad: 0.15, shoulder: 0.6, stride: 0.55,
    flush: { from: 2.5, v: 9, T: 3.2, peak: 3.5, beat: 5, up: 0.6 },
    cam: { back: 2.6, up: 1.2, look: 2, aimUp: 0.6, side: 0.35, clear: 0.3, near: 0.15 },
    act: { peck: true, scratch: true, t: 1.6, word: 'pecking' }, alert: { flick: -0.4 }, rest: null },
  callipepla_californica: { short: 'quail', common: 'California quail', model: 'quail', rig: 'bird',
    walk: 0.8, run: 4.5, back: 0.4, ramp: 0.8, accel: 6, stop: 9, turn: 4, jumpH: 0.12, jumpL: 0.25, step: 0.12, wade: 0.03,
    half: 0.1, rad: 0.06, shoulder: 0.15, stride: 0.14,
    flush: { from: 2, v: 13, T: 2.4, peak: 3, beat: 19, up: 0.5 },
    cam: { back: 0.9, up: 0.35, look: 0.8, aimUp: 0.12, side: 0.4, clear: 0.1, near: 0.05 },
    act: { peck: true, t: 1, word: 'pecking' }, alert: { flick: -0.4 }, rest: null },
  // the mountain quail: the California quail's body a size up; a runner first (it flies only when pressed), the flush a
  // whirring burst and a long glide downhill
  oreortyx_pictus: { short: 'mtnquail', common: 'mountain quail', model: 'mountain-quail', rig: 'bird',
    walk: 0.8, run: 5, back: 0.4, ramp: 0.8, accel: 6, stop: 9, turn: 4, jumpH: 0.13, jumpL: 0.28, step: 0.13, wade: 0.035,
    half: 0.11, rad: 0.065, shoulder: 0.16, stride: 0.15,
    flush: { from: 2.2, v: 13, T: 2.8, peak: 3, beat: 19, up: 0.5 },
    cam: { back: 0.95, up: 0.37, look: 0.85, aimUp: 0.13, side: 0.4, clear: 0.1, near: 0.05 },
    act: { peck: true, t: 1, word: 'scratching and pecking' }, alert: { flick: -0.4 }, rest: null },
  // ---- the Hoh rain forest batch (2026-11-05; animals.js HOH) ----
  // Roosevelt elk: the deer's body three times over; a long trot, a heavy gallop, wades the river (the bull: model bull-elk)
  cervus_canadensis: { short: 'elk', common: 'Roosevelt elk', model: 'elk', rig: 'quad',
    walk: 1.4, run: 13, back: 0.8, ramp: 3.5, accel: 1.8, stop: 3, turn: 1.4, jumpH: 1.5, jumpL: 3.5, step: 0.6, wade: 1.1,
    half: 1.0, rad: 0.45, shoulder: 1.4, stride: 1.6, trot: 4,
    cam: { back: 6.5, up: 2.8, look: 4.5, aimUp: 1.6, side: 0.35, clear: 0.5, near: 0.3 },
    act: { flick: 1, t: 5, word: 'grazing' }, alert: { flick: -0.4 }, rest: 'bed' },
  // the bobcat: a cat's walk, a short explosive rush and the leap onto a hare or a mouse
  lynx_rufus: { short: 'bobcat', common: 'bobcat', model: 'bobcat', rig: 'quad',
    walk: 0.9, run: 13, back: 0.6, ramp: 1.0, accel: 4, stop: 6, turn: 2.4, jumpH: 1.2, jumpL: 3, step: 0.4, wade: 0.25,
    half: 0.32, rad: 0.14, shoulder: 0.5, stride: 0.6, trot: 2.0, stalk: 0.4, catch: 'leap',
    cam: { back: 2.5, up: 0.95, look: 1.7, aimUp: 0.4, side: 0.4, clear: 0.25, near: 0.15 },
    act: { flick: 0.7, t: 3, word: 'sniffing' }, alert: { flick: -0.3 }, rest: 'bed' },
  // the river otter: low and quick on land, into the river (it wades deep: animals.js lowers the AI's body to swim)
  lontra_canadensis: { short: 'otter', common: 'river otter', model: 'otter', rig: 'quad',
    walk: 0.8, run: 6.5, back: 0.5, ramp: 1.2, accel: 4, stop: 6, turn: 2.8, jumpH: 0.4, jumpL: 1.0, step: 0.3, wade: 3,
    half: 0.3, rad: 0.12, shoulder: 0.28, stride: 0.34, trot: 1.8,
    cam: { back: 2.0, up: 0.7, look: 1.4, aimUp: 0.3, side: 0.4, clear: 0.2, near: 0.12 },
    act: { flick: 1, t: 3, word: 'nosing along the bank' }, alert: { flick: -0.3 }, rest: 'bed' },
  // the snowshoe hare: the brush rabbit's hop on big feet, a long fast bound
  lepus_americanus: { short: 'hare', common: 'snowshoe hare', model: 'snowshoe-hare', rig: 'rodent',
    walk: 1.1, run: 12, back: 0.5, ramp: 1.2, accel: 5, stop: 7, turn: 3.2, jumpH: 0.5, jumpL: 1.6, step: 0.2, wade: 0.06,
    half: 0.18, rad: 0.08, shoulder: 0.22,
    bound: v => v > 2 ? Math.min(3, 0.6 + 0.2 * v) : 0.4, lift: v => v > 2 ? 0.15 : 0.07, rock: 0.16,
    cam: { back: 1.3, up: 0.42, look: 1.0, aimUp: 0.2, side: 0.4, clear: 0.14, near: 0.07 },
    act: { nibble: true, t: 3, word: 'nibbling' }, alert: { pose: 1 }, rest: 'freeze' },
  // the Douglas squirrel on the ground (it does not climb as the player: the gray squirrel's controller is its own)
  tamiasciurus_douglasii: { short: 'dsquirrel', common: 'Douglas squirrel', model: 'douglas-squirrel', rig: 'rodent',
    walk: 0.6, run: 5, back: 0.4, ramp: 0.8, accel: 6, stop: 9, turn: 3.8, jumpH: 0.3, jumpL: 0.8, step: 0.15, wade: 0.02,
    half: 0.09, rad: 0.04, shoulder: 0.08,
    bound: v => v > 2 ? 0.45 : 0.18, lift: v => v > 2 ? 0.04 : 0.015, rock: 0.12,
    cam: { back: 0.6, up: 0.18, look: 0.5, aimUp: 0.08, side: 0.4, clear: 0.07, near: 0.04 },
    act: { nibble: true, t: 3, word: 'shredding a cone' }, alert: { pose: 1 }, rest: null },
  tamias_townsendii: { short: 'chipmunk', common: "Townsend's chipmunk", model: 'chipmunk', rig: 'rodent',
    walk: 0.5, run: 4, back: 0.4, ramp: 0.6, accel: 7, stop: 10, turn: 4, jumpH: 0.15, jumpL: 0.35, step: 0.1, wade: 0.015,
    half: 0.07, rad: 0.035, shoulder: 0.06,
    bound: v => v > 2 ? 0.3 : 0.14, lift: v => v > 2 ? 0.025 : 0.01, rock: 0.1,
    cam: { back: 0.45, up: 0.14, look: 0.4, aimUp: 0.06, side: 0.4, clear: 0.05, near: 0.03 },
    act: { nibble: true, t: 3, word: 'filling its cheeks' }, alert: { pose: 1 }, rest: null },
  peromyscus_maniculatus: { short: 'mouse', common: 'deer mouse', model: 'deer-mouse', rig: 'rodent',
    walk: 0.5, run: 2.5, back: 0.3, ramp: 0.5, accel: 8, stop: 12, turn: 4.5, jumpH: 0.12, jumpL: 0.25, step: 0.04, wade: 0.01,
    half: 0.045, rad: 0.022, shoulder: 0.04,
    bound: () => 0.1, lift: () => 0.006, rock: 0,
    cam: { back: 0.22, up: 0.075, look: 0.25, aimUp: 0.03, side: 0.35, clear: 0.035, near: 0.02 },
    act: { nibble: true, t: 2.5, word: 'eating seeds' }, alert: { pose: 1 }, rest: null },
  // the salamanders: a slow sprawling walk on the reptile template, no push-ups, rest flat in the moss
  plethodon_vehiculum: { short: 'salamander', common: 'western red-backed salamander', model: 'salamander', rig: 'lizard',
    walk: 0.05, run: 0.25, back: 0.03, ramp: 0.5, accel: 6, stop: 10, turn: 2, jumpH: 0.01, jumpL: 0.03, step: 0.6, wade: 0.01,
    half: 0.025, rad: 0.01, shoulder: 0.008,
    cam: { back: 0.18, up: 0.05, look: 0.18, aimUp: 0.01, side: 0.35, clear: 0.02, near: 0.01 },
    act: { headFlick: true, t: 0.8, word: 'nosing the moss' }, alert: { flick: -0.2 }, rest: 'bask' },
  ensatina_eschscholtzii: { short: 'ensatina', common: 'ensatina', model: 'ensatina', rig: 'lizard',
    walk: 0.05, run: 0.25, back: 0.03, ramp: 0.5, accel: 6, stop: 10, turn: 2, jumpH: 0.01, jumpL: 0.03, step: 0.6, wade: 0.01,
    half: 0.028, rad: 0.012, shoulder: 0.009,
    cam: { back: 0.2, up: 0.055, look: 0.2, aimUp: 0.01, side: 0.35, clear: 0.02, near: 0.01 },
    act: { headFlick: true, t: 0.8, word: 'nosing the moss' }, alert: { flick: -0.2 }, rest: 'bask' },
  // the great blue heron: a slow stalk through the shallows, the strike (E), a heavy flush on slow beats
  ardea_herodias: { short: 'heron', common: 'great blue heron', model: 'heron', rig: 'bird',
    walk: 0.5, run: 3, back: 0.3, ramp: 2, accel: 3, stop: 5, turn: 2, jumpH: 0.3, jumpL: 0.6, step: 0.3, wade: 0.45,
    half: 0.3, rad: 0.12, shoulder: 0.75, stride: 0.5,
    flush: { from: 1.5, v: 7, T: 5, peak: 6, beat: 2.5, up: 0.8 },
    cam: { back: 3.2, up: 1.5, look: 2.2, aimUp: 0.8, side: 0.35, clear: 0.3, near: 0.15 },
    act: { peck: true, t: 1.2, word: 'striking at a fish' }, alert: { flick: -0.4 }, rest: null },
  // the common merganser: on a gravel bar or wading the river (wade deep: the body rides the water as the AI's does)
  mergus_merganser: { short: 'merganser', common: 'common merganser', model: 'merganser', rig: 'bird',
    walk: 0.6, run: 3, back: 0.3, ramp: 1, accel: 4, stop: 6, turn: 3, jumpH: 0.15, jumpL: 0.3, step: 0.15, wade: 9,
    half: 0.2, rad: 0.1, shoulder: 0.2, stride: 0.25,
    flush: { from: 1.5, v: 14, T: 4, peak: 2, beat: 8, up: 0.5 },
    cam: { back: 1.7, up: 0.65, look: 1.3, aimUp: 0.25, side: 0.4, clear: 0.15, near: 0.08 },
    act: { peck: true, t: 1, word: 'dipping its head for fish' }, alert: { flick: -0.4 }, rest: null },
  // ---- the second batch (2026-11-06) ----
  anas_platyrhynchos: { short: 'mallard', common: 'mallard', model: 'mallard', rig: 'bird',
    walk: 0.6, run: 3, back: 0.3, ramp: 1, accel: 4, stop: 6, turn: 3, jumpH: 0.15, jumpL: 0.3, step: 0.15, wade: 9,
    half: 0.2, rad: 0.1, shoulder: 0.2, stride: 0.25,
    flush: { from: 1.5, v: 15, T: 4, peak: 3, beat: 9, up: 0.6 },
    cam: { back: 1.6, up: 0.6, look: 1.2, aimUp: 0.25, side: 0.4, clear: 0.15, near: 0.08 },
    act: { peck: true, t: 1, word: 'dabbling' }, alert: { flick: -0.4 }, rest: null },
  dendragapus_fuliginosus: { short: 'grouse', common: 'sooty grouse', model: 'sooty-grouse', rig: 'bird',
    walk: 0.7, run: 5, back: 0.4, ramp: 1, accel: 5, stop: 8, turn: 3, jumpH: 0.2, jumpL: 0.4, step: 0.2, wade: 0.08,
    half: 0.2, rad: 0.1, shoulder: 0.25, stride: 0.22,
    flush: { from: 2, v: 12, T: 3, peak: 4, beat: 12, up: 0.6 },
    cam: { back: 1.4, up: 0.55, look: 1.1, aimUp: 0.2, side: 0.4, clear: 0.15, near: 0.08 },
    act: { peck: true, t: 1.2, word: 'picking at needles and berries' }, alert: { flick: -0.4 }, rest: null },
  marmota_olympus: { short: 'marmot', common: 'Olympic marmot', model: 'marmot', rig: 'rodent',
    walk: 0.6, run: 4, back: 0.4, ramp: 0.8, accel: 5, stop: 8, turn: 3, jumpH: 0.25, jumpL: 0.6, step: 0.2, wade: 0.06,
    half: 0.25, rad: 0.15, shoulder: 0.3,
    bound: v => v > 2 ? 0.6 : 0.25, lift: v => v > 2 ? 0.05 : 0.02, rock: 0.08,
    cam: { back: 1.6, up: 0.5, look: 1.2, aimUp: 0.2, side: 0.4, clear: 0.15, near: 0.08 },
    act: { nibble: true, t: 3, word: 'grazing the meadow' }, alert: { pose: 1 }, rest: null },
  tamias_amoenus: { short: 'ypchipmunk', common: 'yellow-pine chipmunk', model: 'yellow-pine-chipmunk', rig: 'rodent',
    walk: 0.5, run: 4, back: 0.4, ramp: 0.6, accel: 7, stop: 10, turn: 4, jumpH: 0.15, jumpL: 0.35, step: 0.1, wade: 0.015,
    half: 0.06, rad: 0.03, shoulder: 0.05,
    bound: v => v > 2 ? 0.28 : 0.13, lift: v => v > 2 ? 0.025 : 0.01, rock: 0.1,
    cam: { back: 0.42, up: 0.13, look: 0.38, aimUp: 0.06, side: 0.4, clear: 0.05, near: 0.03 },
    act: { nibble: true, t: 3, word: 'filling its cheeks' }, alert: { pose: 1 }, rest: null },
  sorex_monticolus: { short: 'shrew', common: 'montane shrew', model: 'shrew', rig: 'rodent',
    walk: 0.5, run: 2, back: 0.3, ramp: 0.4, accel: 9, stop: 12, turn: 5, jumpH: 0.05, jumpL: 0.1, step: 0.03, wade: 0.01,
    half: 0.035, rad: 0.015, shoulder: 0.025,
    bound: () => 0.07, lift: () => 0.004, rock: 0,
    cam: { back: 0.18, up: 0.06, look: 0.2, aimUp: 0.02, side: 0.35, clear: 0.03, near: 0.015 },
    act: { nibble: true, t: 2, word: 'nosing for insects' }, alert: { pose: 1 }, rest: null },
  anaxyrus_boreas: { short: 'toad', common: 'western toad', model: 'toad', rig: 'lizard',
    walk: 0.08, run: 0.4, back: 0.04, ramp: 0.5, accel: 6, stop: 10, turn: 2, jumpH: 0.03, jumpL: 0.1, step: 0.6, wade: 0.05,
    half: 0.05, rad: 0.03, shoulder: 0.04,
    cam: { back: 0.35, up: 0.1, look: 0.3, aimUp: 0.02, side: 0.35, clear: 0.03, near: 0.015 },
    act: { headFlick: true, t: 0.8, word: 'snapping at insects' }, alert: { flick: -0.2 }, rest: 'bask' },
  rana_cascadae: { short: 'frog', common: 'Cascades frog', model: 'frog', rig: 'lizard',
    walk: 0.1, run: 0.6, back: 0.05, ramp: 0.4, accel: 8, stop: 10, turn: 2.5, jumpH: 0.08, jumpL: 0.35, step: 0.6, wade: 0.1,
    half: 0.035, rad: 0.02, shoulder: 0.025,
    cam: { back: 0.28, up: 0.08, look: 0.25, aimUp: 0.02, side: 0.35, clear: 0.025, near: 0.012 },
    act: { headFlick: true, t: 0.8, word: 'snapping at insects' }, alert: { flick: -0.2 }, rest: 'bask' },
};
// The legs (owner, 2026-10-29: "All animals should have a top speed that is not their top speed - and a sprint button
// (shift) with a sprint meter that is appropriate for their species"): per species [cruise, sprint, recover]. cruise is
// the top of W alone (m/s, the pace the body can hold); Shift W is the sprint at S.run, the true top, for `sprint` s
// of full speed, then the legs are tired (the top falls to 0.6 of the cruise) until they come back over `recover` s
// (sprinting again from half). A deer runs long, a coyote longer; a cat's rush is short and explosive; the small bodies
// a few seconds; a lizard's legs go in a couple. The hunters' rush and the catch ride the sprint as before (hunt.js).
const LEGS = {
  odocoileus_hemionus: [7, 10, 40], urocyon_cinereoargenteus: [5.5, 5, 30], canis_latrans: [7.5, 9, 25], puma_concolor: [6, 3, 25],
  ursus_americanus: [5.5, 5, 35], sylvilagus_bachmani: [4, 4, 30], lepus_californicus: [8, 7, 30], microtus_californicus: [1.0, 3, 15],
  otospermophilus_beecheyi: [2.8, 4, 20], sceloporus_occidentalis: [1.4, 2.5, 25], meleagris_gallopavo: [3.8, 4, 25],
  callipepla_californica: [2.8, 3, 20], oreortyx_pictus: [3.2, 3, 20],
  cervus_canadensis: [8, 10, 40], lynx_rufus: [5, 3, 25], lontra_canadensis: [3.5, 4, 20], lepus_americanus: [6, 6, 30],
  tamiasciurus_douglasii: [3, 4, 20], tamias_townsendii: [2.5, 4, 20], peromyscus_maniculatus: [1.4, 3, 15],
  plethodon_vehiculum: [0.12, 2, 25], ensatina_eschscholtzii: [0.12, 2, 25], ardea_herodias: [1.5, 3, 25], mergus_merganser: [1.5, 3, 25],
  anas_platyrhynchos: [1.5, 3, 25], dendragapus_fuliginosus: [3, 3, 20], marmota_olympus: [2.5, 4, 25], tamias_amoenus: [2.5, 4, 20],
  sorex_monticolus: [1.2, 3, 15], anaxyrus_boreas: [0.2, 2, 25], rana_cascadae: [0.3, 2, 20],
};
for (const [code, [cruise, sprint, recover]] of Object.entries(LEGS)) Object.assign(GROUND[code], { cruise, sprint, recover });

export class GroundControl {
  constructor({ tile, scene, camera, flight, veg, animals, atmosphere, squirrel }) {
    Object.assign(this, { tile, scene, camera, flight, veg, animals, atmosphere, sq: squirrel });
    this.heights = animals.heights;
    this.on = false; this.code = null; this.S = null; this.mode = 'ground';
    this.v = 0; this.vel = new THREE.Vector3(); this.holdT = 0; this.sit = 0; this.resting = false; this.actT = 0; this.pushT = 0;
    this.size = 1; this.variant = 0; this.male = 0; this.buck = null; this.modelName = null;
    this.pose = { phase: 0, amp: 0, pose: 0, flick: 0, flickV: 0, e0: 0, e1: 0, e2: 0, e3: 0, pitch: 0, roll: 0, lift: 0, fl: 0, bend: 0 };
    this.jumpQ = false; this.actQ = false; this.restQ = false; this.wet = null; this.told = 0; this.fl = null;
    this.dig = null; this.digging = 0;   // the Dig game (dig.js; main.js sets dig): the vole's tunnels (mode 'tunnel'), the coyote's pit
    this.camOff = new THREE.Vector3(); this.aimOff = new THREE.Vector3(); this.camSettled = false; this.camSide = 0.4; this.camLift = 0;
    this.marks = new HerdMarks({ el: document.getElementById('herdMarks'), camera, animals });   // off-screen herd members (herdMarks.js)
    this.sil = new HerdSilhouette({ scene, animals, atmosphere });   // hidden herd members as luminous silhouettes (herdSilhouette.js)
    this.last = new THREE.Vector3(); this.N = new THREE.Vector3(0, 1, 0);
    this.meshes = new Map();   // model name -> Promise of { mesh, model, rig }
    this._t = { x: 0, y: 0, z: 0, r: 0 }; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._qt = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._x = new THREE.Vector3(); this._f = new THREE.Vector3(); this._mb = new THREE.Matrix4();
    this.toast = document.createElement('div'); this.toast.id = 'gcToast';
    this.toast.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:6;padding:6px 12px;border-radius:7px;'
      + 'background:#0f1512d8;border:1px solid #263128;color:#e6ede7;font:13px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;'
      + 'pointer-events:none;opacity:0;transition:opacity .3s;white-space:nowrap;max-width:calc(100vw - 32px);overflow:hidden;text-overflow:ellipsis';
    document.body.appendChild(this.toast);
    const typing = e => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
    addEventListener('keydown', e => {
      if (!this.on || typing(e) || e.metaKey || e.ctrlKey) return;
      if (e.code === 'Space') { this.jumpQ = true; e.preventDefault(); }
      if (e.code === 'KeyE' && !e.repeat) this.actQ = true;
      if (e.code === 'KeyX' && !e.repeat) this.restQ = true;
    });
  }

  // ---- model ---------------------------------------------------------------------------------------
  // One instance of the AI's model (animals.playerModel: the drawn lod0, else the procedural model), built once per model.
  meshFor(name) {
    let p = this.meshes.get(name);
    if (!p) {
      p = this.animals.playerModel(name).then(({ model, geometry }) => {
        const geo = geometry.clone(), rig = hasAnim2(model);
        // a skinned quadruped with a skeleton (model.legs): the player's body on the leg engine, the last live row of the
        // species' clip texture (legs.js LegsBody; the AI's rows come before it)
        const legs = model.legs ? new LegsBody(model, this.loco?.get(this.code) || null, new URLSearchParams(location.search).get('feet') === '1' ? this.scene : null) : null;
        geo.setAttribute('aAnim', new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
        if (rig) geo.setAttribute('aAnim2', new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
        if (model.skin) {   // the skinned deer: clip, phase, blend; the bend (spine, head, legs' step)
          geo.setAttribute('aClip', new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
          geo.setAttribute('aBend', new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
        }
        const snPath = model.rig?.kind === 'snake' ? { value: new Float32Array(82) } : null;   // a snake: its body along the head's path (snake.js; animalModels.js SN_PATH)
        const mesh = new THREE.InstancedMesh(geo, animalMaterial(this.atmosphere, model, { map: model.maps?.[0] || null, head: this.flight.headYaw, snakePath: snPath }), 1);   // head: the look (flight.js)
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.name = `player ${name}`;
        mesh.customDepthMaterial = animalDepthMaterial(model, { snakePath: snPath });
        mesh.visible = false; this.scene.add(mesh);
        addCaster(mesh, { cascades: [0], simple: false });   // follows the mesh's visibility
        const out = { mesh, model, rig, legs, snPath, hero: null };
        // the hero tier (hero.js): hero lod0, its full maps and the fur's shells, swapped in when loaded
        heroPlayer(model.extras?.species || name, mesh, model, { atmosphere: this.atmosphere, head: this.flight.headYaw }).then(h => { out.hero = h; });
        return out;
      }).catch(e => { console.warn(`groundControl: no player model for ${name}`, e); return null; });
      this.meshes.set(name, p);
    }
    return p;
  }
  // The species (GROUND key) and model this body uses; the mesh comes in when it has loaded.
  useSpecies(code, modelName = null) {
    // the species' entry: the hand-tuned table, filled from the tile's locomotion table (cruise, sprint, recover it may
    // lack; client/src/locomotion.js, docs/movement.md), or a whole entry derived from the species' taxon and body when
    // the table has none (a new species on a new tile walks from its taxonomy alone; its mesh must still exist)
    const L = this.tile?.locomotion ? (this.loco ||= new Locomotion(this.tile.locomotion)) : null;
    const S = GROUND[code] ? (L ? L.fill(code, GROUND[code]) : GROUND[code]) : L?.groundEntry(code); if (!S || !S.model) return false;
    this.code = code; this.S = S; this.modelName = modelName || S.model; this.body = null; this.cs = null;   // cs: a fresh turn state (turnFollow) per body
    this.meshFor(this.modelName).then(b => { if (b?.legs) b.legs.reset(); });   // the leg engine's feet replanted for a new body
    { const A = this.animals; if (A && !A.preySlots) A.buildHunts?.(); const k = A ? A.speciesList().findIndex(sp => sp.code === code) : -1;
      if (this.needs) { this.needs.hunter = !!(k >= 0 && A.preySlots?.[k]); } }   // a hunter's hunger drains until a catch (needs.js); needs.setSpecies takes the body hungry
    this.stamina = 1; this.tired = false; this.rush = null; this.rushes = 0;
    const want = this.modelName;
    for (const [n, p] of this.meshes) if (n !== want) p.then(b => { if (b) b.mesh.visible = false; });
    this.meshFor(want).then(b => { if (this.modelName !== want) return; this.body = b; if (b) b.mesh.visible = this.on; });
    return true;
  }

  // ---- on and off ---------------------------------------------------------------------------------
  // On as `code` (a GROUND key; enterAt sets it from the animal entered), or off (back to the spirit, which places itself).
  setOn(on, code = null) {
    on = !!on;
    if (on && code && code !== this.code) this.useSpecies(code);
    if (on && !this.S) this.useSpecies('odocoileus_hemionus');
    if (on === this.on) return;
    this.on = on;
    const f = this.flight;
    f.body.visible = !on && f.view === 'chase';
    if (this.body) this.body.mesh.visible = on;
    if (!on) { for (const p of this.meshes.values()) p.then(b => { if (b) b.mesh.visible = false; }); Snake.hideTongue(this); }
    if (!on && this.herd) { this.animals.pilot(this.herd.g, null); this.herd = null; }   // the group goes on with its own life
    if (!on) this.animals?.setStalk?.(1);
    if (!on) { this.marks.clear(); this.sil.clear(); }
    if (this.hudRow) this.hudRow.style.display = on ? '' : 'none';
    f.look = 0; f.headYaw.value = 0; f.resetOrbit(); f.lookMax = on ? (this.S.rig === 'quad' ? 1.0 : this.S.rig === 'bird' ? 1.3 : 1.2) : 0;   // how far this body's head turns before the body follows a drag
    if (on) { f.pitch = 0; f.roll = 0; f.hover = false; this.camSettled = false; this.place(f.pos.x, f.pos.z); }
    else {
      this.camera.up.set(0, 1, 0); f.reset(f.pos.x, f.pos.z, 30);
      this.mode = 'ground'; this.fl = null; this.resting = false; this.jumpQ = this.actQ = this.restQ = false; this.digging = 0; if (this.dig) this.dig.tun = null;
    }
    if (on) this.nearWas = this.camera.near;
    this.camera.near = on ? this.S.cam.near : this.nearWas || 0.5; this.camera.updateProjectionMatrix();
    this.hud(on);
  }

  // The HUD's words for the species (the originals come back on setOn(false)).
  hud(on) {
    const $ = id => document.getElementById(id), h1 = $('hud')?.querySelector('h1'), help = $('help'), S = this.S;
    if (!this.hudWas) this.hudWas = {
      h1: h1?.firstChild?.nodeValue, help: help?.innerHTML,
      agl: $('agl')?.previousElementSibling?.textContent, speed: $('speed')?.previousElementSibling?.textContent,
    };
    const W = this.hudWas;
    if (h1?.firstChild) h1.firstChild.nodeValue = on ? `${this.buck ? 'black-tailed deer (buck)' : S.common} ` : W.h1;
    if (help) help.innerHTML = on ? this.helpLine() : W.help;
    const agl = $('agl')?.previousElementSibling, sp = $('speed')?.previousElementSibling;
    if (agl) agl.textContent = on ? 'height above ground' : W.agl;
    if (sp) sp.textContent = on ? 'speed' : W.speed;
    const hb = $('hoverBtn'); if (hb) hb.style.display = on ? 'none' : '';
  }
  helpLine() {
    const S = this.S, k = s => `<kbd>${s}</kbd>`;
    if (S.rig === 'snake') return `${k('W')} crawl (${k('shift')}${k('W')} dash) · ${k('A')}${k('D')} steer · ${k('S')} stop · ${k('shift')} raise the head · ${k('E')} flick the tongue (a strike at prey in reach) · ${k('X')} coil, again to stretch out and bask · `
      + `${k('M')} map · ${k('G')} roads · ${k('P')} present day · ${k('T')} tags · ${k('N')} mute · ${k('B')} back to spirit form · click a tree to identify · drag to orbit the camera`;
    const space = S.flush ? `${k('space')} hop; from a run, flush and fly` : `${k('space')} jump`;
    const shift = S.alert.pushups ? 'push-ups' : S.alert.pose ? 'sit up' : 'alert';
    const rest = S.rest === 'bed' ? ` · ${k('X')} lie down` : S.rest === 'hunch' ? ` · ${k('X')} hunch in a form` : S.rest === 'freeze' ? ` · ${k('X')} freeze` : S.rest === 'bask' ? ` · ${k('X')} bask` : '';
    return `${k('W')}${k('S')} run, back (${k('shift')}${k('W')} sprint, ${k('alt')}${k('W')} ${S.stalk ? 'stalk' : 'walk'}) · ${k('A')}${k('D')} turn · ${space} · ${k('shift')} ${shift} · ${k('E')} ${S.act.word}${rest} · `
      + `${k('M')} map · ${k('G')} roads · ${k('P')} present day · ${k('T')} tags · ${k('N')} mute · ${k('B')} back to spirit form · click a tree to identify · drag to orbit the camera`;
  }
  say(text) {
    const t = this.toast; t.textContent = text; t.style.opacity = '1';
    clearTimeout(this.toastT); this.toastT = setTimeout(() => { t.style.opacity = '0'; }, 2200);
  }

  // ---- placing -------------------------------------------------------------------------------------
  // On the ground at (x, z), facing the way it faced (a switch, R, Go to).
  place(x, z) {
    const P = this.flight.pos, F = this.sq.footing(x, z, this.heights.atXZ(x, z) + 50);
    P.set(x, F.surf !== null ? F.bed : F.y, z); this.setWet(F);
    if (this.dig) this.dig.tun = null;
    this.mode = 'ground'; this.v = 0; this.vel.set(0, 0, 0); this.fl = null; this.holdT = 0;
    this.last.copy(P); this.camSettled = false;
  }
  // The spirit (spirit.js) comes into an AI animal (animals.js info o): the player carries on as it was, where it was:
  // its size, colour, antlers, pose and stride; on the ground, or falling from a limb (a fox or a lion up an oak, a
  // turkey in its roost), or in a quail's or turkey's flush (it glides on down).
  enterAt(o) {
    const f = this.flight, a = this.animals.held?.get(o.id) || this.animals.byId?.get(o.id) || null;
    const buck = a && this.animals.meshes?.[a.sp]?.name === 'buck', bull = a && this.animals.meshes?.[a.sp]?.name === 'bull elk';
    this.useSpecies(o.code, buck ? 'buck' : bull ? 'bull-elk' : null);
    this.size = a?.size ?? 1; this.variant = a?.variant ?? 0; this.male = a?.male ?? 0;
    this.buck = buck ? { u1: a.u1, u2: a.u2, u3: a.u3, young: a.young || 0 } : null;
    const ps = this.pose, S = this.S;
    ps.phase = a?.phase ?? 0; ps.amp = a?.amp ?? 0; ps.pose = a?.pose ?? 0; ps.flick = a?.flick ?? 0; ps.flickV = 0;
    ps.e0 = a?.e0 ?? 0; ps.e1 = a?.e1 ?? 0; ps.e2 = a?.e2 ?? 0; ps.e3 = a?.e3 ?? 0; ps.pitch = 0; ps.roll = 0; ps.lift = 0;
    f.yaw = o.yaw; f.pitch = 0; f.roll = 0;
    this.place(o.x, o.z);
    if (S.rig === 'snake') {   // a snake: the trail seeded with the animal's own body once the mesh is in (snake.js enter)
      this.herd = null; this.idleT = 0; this.auto = false; this.fl = null;
      const code = o.code; Snake.enter(this, null);
      this.meshFor(this.modelName).then(b => { if (b && this.code === code) { this.body = b; Snake.enter(this, a); this.camSettled = false; } });
      this.camSettled = false; this.hud(this.on); return;
    }
    this.resting = S.rig === 'quad' ? ps.pose > 0.5 * (this.modelPoseMax() || 1) : S.rest === 'hunch' || S.rest === 'freeze' ? ps.pose < -0.3 : false;
    const g = f.pos.y;
    if (o.where === 'air' && S.flush) {   // mid-flush: the rest of the flight, gliding down
      f.pos.y = Math.max(o.y, g + 0.3);
      this.fl = { u: 0.5, T: S.flush.T, y0: f.pos.y + (f.pos.y - g), peak: 0, v: S.flush.v * 0.8, more: 0 }; this.mode = 'fly';
    } else if (o.y > g + 0.4) {   // up a tree: down to the ground
      f.pos.y = o.y; this.vel.set(0, 0.5, 0); this.mode = 'air';
    }
    this.v = Math.min(S.run, o.speed || 0);
    this.camSettled = false; this.last.copy(f.pos);
    this.herd = a?.group && HERD_WORD[o.code.split(':')[0]] ? { g: a.group, a, word: HERD_WORD[o.code.split(':')[0]] } : null;   // the herd pilot (herdDrive)
    this.idleT = 0; this.auto = false;
    this.hud(this.on);
  }
  // Where the player leaves this animal (spirit.js), for the AI to carry on from (animals.js release): as info.
  leaveInfo() {
    if (this.S?.rig === 'snake') return Snake.leave(this, { x: 0, y: 0, z: 0, yaw: 0, where: 'ground', tree: null, face: 0, h: 0, speed: Math.abs(this.v), pose: 0, resting: this.resting });
    const P = this.flight.pos, air = this.mode === 'fly' || this.mode === 'air';
    if (this.mode === 'tunnel' && this.dig?.leavePoint(this._lp ||= {})) P.set(this._lp.x, this._lp.y, this._lp.z);   // underground: the AI takes it at its system's nearest hole
    return { x: P.x, y: air ? P.y : P.y, z: P.z, yaw: this.flight.yaw, where: air ? 'air' : 'ground', tree: null, face: 0, h: 0,
      speed: Math.abs(this.v), pose: this.pose.pose, resting: this.resting };
  }
  modelPoseMax() { return this.body?.model?.poseMax || 1; }
  // a snake's body on the AI's channels for the group's members (bodySample.js; snake.js sample)
  snakeSample(out) { return this.S?.rig === 'snake' && Snake.sample(this, out); }

  // ---- the frame -----------------------------------------------------------------------------------
  input() {
    const k = this.flight.keys, digK = (k.has('ArrowUp') || k.has('ArrowDown')) && !!this.dig?.wantDig(this);
    return {
      fwd: (k.has('KeyW') || k.has('ArrowUp') && !digK ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') && !digK ? 1 : 0),   // with the dig key held the arrows steer the dig's slope (dig.js KEY_DRAG), not the walk
      turn: (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0),
      shift: k.has('ShiftLeft') || k.has('ShiftRight'),
      alt: k.has('AltLeft') || k.has('AltRight'),   // a walk (the lion's stalk) under W
    };
  }
  update(dt) {
    const f = this.flight, P = f.pos, S = this.S;
    f.body.visible = false; f.flap = 0; f.flapping = false; f.hover = false;   // the raven's keys still land in flight; ignore them
    if (P.distanceToSquared(this.last) > 20 * 20) { this.place(P.x, P.z); if (S.rig === 'snake') Snake.enter(this, null); }       // moved from outside (R, Go to): onto the ground there (a snake laid out straight there)
    f.pitch = clamp(f.pitch, -0.6, 0.7);
    const k = this.herdDrive(dt, this.input(), this.jumpQ || this.actQ || this.restQ), jump = this.jumpQ, act = this.actQ, rest = this.restQ;
    this.jumpQ = this.actQ = this.restQ = false;
    if (S.rig === 'snake') Snake.step(this, dt, k, jump, act, rest);   // a snake (snake.js): its crawl, coil, strike
    else if (this.mode === 'air') this.air(dt);
    else if (this.mode === 'fly') this.fly(dt, k, jump);
    else if (this.mode === 'leap') this.leapStep(dt);
    else if (this.mode === 'pounce') this.pounceStep(dt);
    else if (this.mode === 'strike') this.strikeStep(dt);
    else if (this.mode === 'kicked') this.kickedStep(dt);
    else if (this.mode === 'tunnel') this.dig.tunnelStep(dt, k, rest);   // the vole or the brush rabbit underground (dig.js)
    else this.ground(dt, k, jump, act, rest);
    if (this.mode === 'ground') this.trunkPush(P);
    this.draw(dt);
    this.updateCamera(dt);   // underground too: the camera stays above, the ground seen through (dig.js xray)
    if (this.herd) { this.marks.update(this.herd.g, this.herd.a, (S.shoulder || 0.3) * 0.5); this.sil.update(this.herd.g, this.herd.a, this.body?.mesh || null); } else { if (this.marks.marks.size) this.marks.clear(); this.sil.clear(); }
    this.last.copy(P);
    const ground = Math.max(this.heights.atXZ(P.x, P.z), this.wet ? this.wet.surf : -Infinity);
    const speed = this.mode === 'fly' ? this.fl.v : this.mode === 'air' ? Math.hypot(this.vel.x, this.vel.z) : Math.abs(this.v);
    f.speed = speed;
    this.hudLine(ground);
    return { hover: false, agl: P.y - ground, elev: P.y, speed, heading: ((f.yaw * -180 / Math.PI) % 360 + 360) % 360 };
  }

  ground(dt, k, jump, act, rest) {
    const f = this.flight, P = f.pos, S = this.S, ps = this.pose;
    if (rest) {
      if (!S.rest) this.say(`a ${S.common} does not lie down here`);
      else this.resting = !this.resting;
    }
    if (k.fwd || jump) this.resting = false;
    const still = !k.fwd && Math.abs(this.v) < 0.6;
    const alert = k.shift && still && !this.resting;
    this.sit = damp(this.sit, alert ? 1 : 0, alert ? 4 : 8, dt);
    if (this.needs?.hunter && this.animals?.setStalk) {   // a hunter's stalk: still 0.4, creeping 0.55, walking 1, running 1.3, times the cover (animals.js setStalk)
      const v = Math.abs(this.v), can = this.tile?.canopy, cell = can ? can.cellOf(P.x, -P.z) : null;
      this.cover = cell ? Math.min(1, (can.channel(cell[0], cell[1], 0) + can.channel(cell[0], cell[1], 1)) / 100) : 0;   // tree and shrub cover here
      this.animals.setStalk((this.sit > 0.5 ? 0.4 : v < 0.9 ? 0.55 : v < 2.4 ? 1 : 1.3) * (1 - 0.65 * this.cover));
    }
    // a plant target out of reach (quarry.js eatReach, the one rule): E walks the body to it, then eats (approach below)
    if (act && this.quarry?.target?.plant && !this.quarry.canEat()) { this.approach = { key: this.quarry.target.key }; act = false; this.resting = false; }
    if (act) { this.actT = S.act.t; this.resting = false; if (S.act.headFlick) ps.fl = (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.6); if (S.act.scratch) this.scratch = Math.random() < 0.4; }
    const fights = !!this.combat?.active;   // a hunter with strikes (combat.js): E is its bite, the rush no longer kills on its own
    if (act && fights && this.combat.useNear('bite')) { this.actT = 0; return; }
    if (act && S.catch === 'pounce' && this.needs?.hunter && !fights) {   // a canid's E: prey within CATCH.pounce.d m ahead gets the mousing pounce (pounceStep: the fix, the spring, the kill at the landing)
      const p = this.animals.preyNear?.(P.x, P.y, P.z, CATCH.pounce.d, f.yaw, 1.0);
      if (p) return this.startPounce(p, true);
    }
    if (act && this.animals?.catchNear) {   // a hunter's E within reach of its prey: the catch (animals.js kill, CARRION)
      const c = fights ? null : this.animals.catchNear(P.x, P.y, P.z);
      if (c) this.caught(c);
      else { const k = this.animals.feedNear?.(P.x, P.y, P.z); if (k) { const f = this.animals.playerFeed?.(k); if (f) { this.needs?.fed?.(f.share); this.say(f.text); } } }   // a scavenger at carrion: a bite from it (carrion.js)
      if (!c && S.catch === 'leap' && this.needs?.hunter) { const c2 = this.animals.carrionNear?.(P.x, P.z, 2.5); if (c2) this.feeding = { t: CATCH.leap.feed, at: c2 }; }   // E beside a kill: crouch over it and feed
    }
    if (this.feeding) {   // crouched over the kill (caught, or E beside it): still, head low, until a key moves the body
      if (k.fwd || k.turn || jump || this.feeding.t <= 0) this.feeding = null; else this.feeding.t -= dt;
    }
    // the Dig game (dig.js): Q held, or E held with nothing else for it to do, standing: the vole digs in at its nose (and
    // is in the tunnel from then), the coyote digs a pit at its paws
    if (this.dig && !k.fwd && !jump && !this.feeding && this.dig.wantDig(this)) { this.v = 0; if (this.dig.surfaceDig(dt)) return; }
    else this.digging = 0;
    if (k.fwd || Math.abs(this.v) > 0.5) this.actT = 0;
    this.actT = Math.max(0, this.actT - dt);
    // speed: W from a walk to the cruise over `ramp` s, Shift W the sprint to the true top (LEGS: the legs last S.sprint s),
    // Alt W a walk (the lion's stalk), S back; wading slows it
    this.holdT = k.fwd > 0 ? this.holdT + dt : 0;
    const cruise = S.cruise ?? S.run * 0.65, sprinting = k.shift && k.fwd > 0 && !k.alt && !this.tired && !this.resting;
    const runK = k.alt ? 0 : smooth(Math.min(1, this.holdT / S.ramp));
    let target = k.fwd > 0 ? (k.alt && S.stalk ? S.stalk : S.walk + ((sprinting ? S.run : cruise) - S.walk) * runK) : k.fwd < 0 ? -S.back : 0;
    if (this.resting) target = 0;
    if (this.carry) {   // a Join comes in at the friend's speed (main.js joinAs): held until a key, or a moment (carry.t s)
      if (k.fwd || k.turn || jump || (this.carry.t -= dt) <= 0) this.carry = null;
      else { target = this.carry.v; this.holdT = S.ramp; }
    }
    if (this.wet) target *= 1 - 0.6 * Math.min(1, this.wet.depth / S.wade);
    target *= this.needs?.slow ?? 1;   // hungry or thirsty: slower (needs.js)
    {   // the legs: a sprint lasts S.sprint s over the cruise, then the body is tired (0.6 of the cruise at most) until the legs come back over S.recover s
      const fast = sprinting && Math.abs(this.v) > cruise * 0.95;
      this.stamina = Math.max(0, Math.min(1, (this.stamina ?? 1) + (fast ? -dt / (S.sprint || 5) : dt / (S.recover || 25))));
      if (this.stamina <= 0) this.tired = true; else if (this.stamina > 0.5) this.tired = false;
      if (this.tired && target > cruise * 0.6) target = cruise * 0.6;
      const rushing = fast && !this.tired;
      if (rushing && !this.rush) { this.rush = { t: 0, kill: false }; this.rushes = (this.rushes || 0) + 1; }
      if (this.rush) { this.rush.t += dt; if (!rushing) { if (!this.rush.kill && this.rush.t > 1 && this.needs?.hunter) this.animals?.known?.(45); this.rush = null; } }   // a hunter's failed rush makes it known; a deer's sprint is just a sprint
      if (rushing && this.needs?.hunter && !fights && (this.catchT = (this.catchT || 0) - dt) <= 0) {   // the rush that reaches its prey catches it
        this.catchT = 0.1;
        if (S.catch === 'leap') {   // the cat: the last bound is a leap onto prey within CATCH.leap.d m ahead (leapStep: the kill at the landing)
          const p = this.animals.preyNear?.(P.x, P.y, P.z, CATCH.leap.d, f.yaw, 0.8);
          if (p) return this.startLeap(p);
        } else if (S.catch === 'pounce') {   // a canid's run onto prey: the spring at once, no fix
          const p = this.animals.preyNear?.(P.x, P.y, P.z, CATCH.pounce.d, f.yaw, 0.8);
          if (p) return this.startPounce(p, false);
        } else { const c = this.animals.catchNear(P.x, P.y, P.z); if (c) this.caught(c); }
      }
    }
    if (this.feeding) target = 0;
    if (this.approach) {   // walking to the plant target: any key takes the body back; within reach it eats (the act)
      const t = this.quarry?.target;
      if (k.fwd || k.turn || jump || !t || !t.plant || t.key !== this.approach.key) this.approach = null;
      else if (this.quarry.canEat() || this.approach.there) {   // in reach: stop, then eat (the act is cleared while the body still moves)
        this.approach.there = true; target = 0;
        if (Math.abs(this.v) < 0.4) { this.approach = null; this.v = 0; this.actT = S.act.t; }
      }
      else {
        const want = Math.atan2(-(t.x - P.x), -(t.z - P.z)), dy = Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)), d = Math.hypot(t.x - P.x, t.z - P.z);
        f.yaw += Math.max(-1, Math.min(1, dy / 0.3)) * S.turn * dt;
        target = Math.abs(dy) > 1.2 ? 0 : d > 6 ? (S.cruise ?? S.run * 0.65) : Math.max(S.walk * 0.6, Math.min(S.walk, d));   // turn on the spot first; a trot far off, a walk in
      }
    }
    this.v = damp(this.v, target, Math.abs(target) < Math.abs(this.v) ? S.stop : S.accel, dt);
    if (Math.abs(this.v) < 0.01 && !target) this.v = 0;
    if (!this.resting) f.yaw += k.turn * S.turn * (1 - 0.45 * Math.min(1, Math.abs(this.v) / S.run)) * dt;
    if (k.fwd || k.turn) f.settleLook(dt);   // moving: the body turns into the look
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw);
    if (jump) {
      if (S.flush && this.v >= S.flush.from) return this.startFlush();
      const up = Math.sqrt(2 * G * S.jumpH), T = 2 * up / G, fw = Math.max(Math.abs(this.v) < 0.3 ? 0 : S.jumpL / T, this.v * 1.05);
      this.vel.set(fx * fw, up, fz * fw); this.mode = 'air'; this.sit = 0; return;
    }
    // the step: water too deep stops it (unless it is no deeper than where it stands: back out), a rock face is a wall
    const nx = P.x + fx * this.v * dt, nz = P.z + fz * this.v * dt;
    // the ground under the body rose (the fine square or the micro patch arriving, a tussock where the spirit's patch
    // had none: terrain.js): lift the body onto it before the step test, else the rise reads as a wall and it is stuck under it
    { const U = this.sq.footing(P.x, P.z, P.y + S.step + 0.1), uy = U.surf !== null ? U.bed : U.y; if (uy > P.y && uy - P.y < 0.5) P.y = uy; }
    const F = this.sq.footing(nx, nz, P.y + S.step + 0.1), deep = F.depth > S.wade && F.depth > (this.wet?.depth ?? 0) + 1e-3;
    if (deep) {
      this.v = 0;
      const now = performance.now(); if (now > this.told) { this.told = now + 6000; this.say(`too deep for a ${S.common}`); }
    } else if (F.bed - P.y > S.step) this.v = 0;
    else {
      P.x = clamp(nx, 5, this.tile.size - 5); P.z = clamp(nz, -this.tile.size + 5, -5);
      const y = F.surf !== null ? F.bed : F.y;
      if (y < P.y - Math.max(0.35, S.step * 1.5)) { this.vel.set(fx * this.v, 0, fz * this.v); this.mode = 'air'; }   // off a rock's edge
      else { P.y = y; this.setWet(F); }
    }
    this.animate(dt, Math.abs(this.v), alert);
  }
  // The catch landed: fed, the hunt's count (hunt.js reads the kill event), the word; a cat crouches over it and feeds.
  caught(c) {
    if (this.rush) this.rush.kill = true;
    this.needs?.fed?.(); this.say(`caught a ${this.animals.speciesList()[c.sp]?.one || 'prey'}`);
    if (this.S.catch === 'leap') this.feeding = { t: CATCH.leap.feed, at: c };
  }
  // The cat's leap (CATCH.leap): from the rush, a bound of dur s that homes on the prey p and lands with the forequarters
  // over its back; the controls are the leap's until it lands.
  startLeap(p, o = null) {   // o: a strike's pounce (combat.js): { dur, peak, onLand } in place of the catch at the landing
    const P = this.flight.pos, L = CATCH.leap;
    this.leap = { u: 0, dur: o?.dur ?? L.dur, sx: P.x, sz: P.z, tx: p.x, tz: p.z, prey: p, peak: o?.peak ?? L.peak, onLand: o?.onLand || null };
    this.mode = 'leap'; this.sit = 0; this.resting = false; this.actT = 0;
  }
  leapStep(dt) {
    const f = this.flight, P = f.pos, L = this.leap, S = this.S, ps = this.pose, t = L.prey, C = CATCH.leap;
    L.u = Math.min(1, L.u + dt / L.dur); const u = L.u, k = u * u * (3 - 2 * u);
    if (t && !t.dead && !t.gone) { f.yaw = Math.atan2(-(t.x - P.x), -(t.z - P.z)); L.tx = t.x + Math.sin(f.yaw) * C.over; L.tz = t.z + Math.cos(f.yaw) * C.over; }
    P.x = clamp(L.sx + (L.tx - L.sx) * k, 5, this.tile.size - 5); P.z = clamp(L.sz + (L.tz - L.sz) * k, -this.tile.size + 5, -5);
    const F = this.sq.footing(P.x, P.z, P.y + 1), g = F.surf !== null ? F.bed : F.y;
    P.y = g + L.peak * Math.sin(Math.PI * u);
    // the body: the forelegs reaching (the gallop's flight pose held, then gathered under it), nose-up at the launch to
    // nose-down at the landing, the head driven down into the neck
    ps.lift = 0; ps.amp = 1.25; ps.e3 = 1; ps.phase = Math.PI * 0.5 + Math.PI * k; ps.pitch = -0.45 + 0.9 * u;
    ps.flick = damp(ps.flick, u > 0.6 ? 1 : -0.2, 12, dt); ps.pose = damp(ps.pose, (u > 0.7 ? 0.4 : 0.1) * this.modelPoseMax() / 0.6, 8, dt);
    ps.e2 = 0; ps.roll = damp(ps.roll, 0, 8, dt);
    this.v = Math.hypot(L.tx - L.sx, L.tz - L.sz) / L.dur;
    if (u >= 1) {   // the landing: the kill within reach, or the miss (a twist away, and the rush that failed makes the hunter known: ground)
      P.y = g; this.setWet(F); this.mode = 'ground'; this.v = S.walk * 0.5;
      const on = L.onLand; this.leap = null; if (on) { on(); this.spd = this.v; this.inAir = false; return; }   // a strike's pounce: its hit at the landing (combat.js)
      const c = this.animals.catchNear(P.x, P.y, P.z);
      if (c) this.caught(c); else if (!this.animals.catchAsked) { this.twist = { t: C.twist, s: Math.random() < 0.5 ? -1 : 1 }; this.say('the leap misses'); }   // (asked of the animal host: its answer comes as a catch or a miss, animals.js)
    }
    this.spd = this.v; this.inAir = true;
  }
  // The canid's mousing pounce (CATCH.pounce) at prey p: the fix (when `fix`), the spring, and at the landing the kill
  // (the head toss) or the miss (the paw strikes); the controls are the pounce's until it is done.
  startPounce(p, fix, onLand = null) {   // onLand: a strike's lunge (combat.js): its hit at the landing in place of the catch
    const P = this.flight.pos, C = CATCH.pounce;
    this.pounce = { ph: fix ? 'fix' : 'spring', t: 0, u: 0, dur: C.dur, sx: P.x, sz: P.z, tx: p.x, tz: p.z, prey: p, peak: this.S.jumpH * C.peakK, cock: Math.random() < 0.5 ? -1 : 1, onLand };
    if (!fix) this.aimPounce();
    this.mode = 'pounce'; this.sit = 0; this.resting = false; this.actT = 0; this.v = 0;
  }
  aimPounce() {   // the spring goes where the prey is now (it may move while the body is in the air: the first pounce often misses)
    const f = this.flight, P = f.pos, Q = this.pounce, t = Q.prey;
    if (t && !t.dead && !t.gone) { Q.tx = t.x; Q.tz = t.z; }
    f.yaw = Math.atan2(-(Q.tx - P.x), -(Q.tz - P.z)); Q.sx = P.x; Q.sz = P.z; Q.dur = CATCH.pounce.dur + Math.hypot(Q.tx - P.x, Q.tz - P.z) * 0.06;
  }
  pounceStep(dt) {
    const f = this.flight, P = f.pos, Q = this.pounce, S = this.S, ps = this.pose, C = CATCH.pounce, pmax = this.modelPoseMax();
    const F = this.sq.footing(P.x, P.z, P.y + 1), g = F.surf !== null ? F.bed : F.y;
    ps.lift = 0; ps.e2 = 0; this.v = 0;
    if (Q.ph === 'fix') {   // frozen, braced in a slight crouch, the head cocked to each side (the body rolls a little: no head roll on this rig)
      Q.t += dt; ps.amp = damp(ps.amp, 0, 12, dt); ps.pose = damp(ps.pose, 0.15 * pmax, 8, dt); ps.flick = damp(ps.flick, -0.3, 8, dt);
      ps.roll = Q.cock * 0.13 * Math.sin(Q.t * 7); ps.pitch = damp(ps.pitch, 0, 8, dt);
      if (Q.t >= C.fix) { Q.ph = 'spring'; Q.u = 0; ps.roll = 0; this.aimPounce(); }
    } else if (Q.ph === 'spring') {   // high and stiff-legged, nose-up to nose-down, the head down at the forepaws as it lands
      Q.u = Math.min(1, Q.u + dt / Q.dur); const u = Q.u;
      P.x = clamp(Q.sx + (Q.tx - Q.sx) * u, 5, this.tile.size - 5); P.z = clamp(Q.sz + (Q.tz - Q.sz) * u, -this.tile.size + 5, -5);
      P.y = g + Q.peak * Math.sin(Math.PI * u);
      ps.amp = 0; ps.pitch = -0.6 * Math.cos(Math.PI * u); ps.flick = damp(ps.flick, u > 0.55 ? 1 : -0.3, 14, dt); ps.roll = damp(ps.roll, 0, 10, dt); ps.pose = damp(ps.pose, 0, 8, dt);
      if (u >= 1) {
        P.y = g; this.setWet(F); Q.t = 0;
        if (Q.onLand) { const on = Q.onLand; Q.onLand = null; Q.ph = on() === 'kill' ? 'toss' : 'paw'; Q.t = Q.ph === 'paw' ? CATCH.pounce.paw * 0.6 : 0; this.spd = 0; this.inAir = false; return; }   // a lunge: its hit (combat.js), then the head toss for a kill, a short paw for a hit
        const c = this.animals.catchNear(P.x, P.y, P.z);
        if (c) { this.caught(c); Q.ph = 'toss'; } else { Q.ph = 'paw'; if (!this.animals.catchAsked) this.say('the pounce misses'); }
      }
    } else if (Q.ph === 'toss') {   // the kill taken in the jaws with a toss of the head
      Q.t += dt; ps.flick = damp(ps.flick, -1.2, 14, dt); ps.pitch = damp(ps.pitch, 0, 8, dt); ps.amp = 0;
      if (Q.t >= C.toss) { this.mode = 'ground'; this.pounce = null; this.actT = 2.5; }   // then the nose down at it (the act's sniff)
    } else {   // 'paw': quick strikes, the forequarters dropped on the spot with a small hop each, then the nose and paws at it
      Q.t += dt; const pulse = Math.max(0, Math.sin(TAU * Q.t * C.pawHz));
      ps.pitch = 0.35 * pulse; ps.lift = 0.05 * pulse; ps.amp = 0; ps.flick = damp(ps.flick, 0.7, 10, dt); ps.pose = damp(ps.pose, 0.1 * pmax, 8, dt);
      if (Q.t >= C.paw) { this.mode = 'ground'; this.pounce = null; this.actT = 2; ps.lift = 0; }
    }
    this.spd = 0; this.inAir = Q.ph === 'spring';
  }
  // A strike (combat.js): the bite (a lunge forward and a snap: the head drawn up and back, then driven down and forward
  // through the prey, the forequarters dipping) or the swipe (the forequarters up and turned, one foreleg reaching, then
  // raked across and down), its hit at hitAt s; the pounce is the leap above (startLeap with a crouch first), the lunge the
  // canids' spring (startPounce). The controls are the strike's until it ends.
  attack(kind, p, o) {
    if (this.S?.rig === 'snake') return Snake.attack(this, p, o);   // a snake's strike (snake.js)
    const f = this.flight, P = f.pos;
    f.yaw = Math.atan2(-(p.x - P.x), -(p.z - P.z));
    this.sit = 0; this.resting = false; this.actT = 0; this.feeding = null;
    if (kind === 'pounce') {   // the crouch, then the leap (strikeStep hands over)
      this.strike = { kind, t: 0, dur: 0.28, p, o, crouch: true }; this.mode = 'strike'; this.v = 0; return;
    }
    if (kind === 'lunge') { this.startPounce(p, false, o.onLand); return; }
    this.strike = { kind, t: 0, dur: o.dur, hitAt: o.hitAt, p, o, fired: false, side: Math.random() < 0.5 ? -1 : 1, sx: P.x, sz: P.z }; this.mode = 'strike'; this.v = 0;
  }
  strikeStep(dt) {
    const f = this.flight, P = f.pos, T = this.strike, ps = this.pose, p = T.p, pmax = this.modelPoseMax();
    T.t += dt; const u = Math.min(1, T.t / T.dur);
    if (p && !p.dead && !p.gone) f.yaw = Math.atan2(-(p.x - P.x), -(p.z - P.z));
    const F = this.sq.footing(P.x, P.z, P.y + 1), g = F.surf !== null ? F.bed : F.y;
    ps.amp = damp(ps.amp, 0, 14, dt); ps.lift = 0; ps.e2 = 0;
    if (T.crouch) {   // the pounce's crouch: low on the haunches, the head level and fixed on it, the tail tip working
      ps.pose = damp(ps.pose, 0.35 * pmax, 14, dt); ps.pitch = damp(ps.pitch, 0.12, 12, dt); ps.flick = damp(ps.flick, -0.1, 12, dt);
      P.y = g;
      if (u >= 1) { this.strike = null; this.mode = 'ground'; const d = p ? Math.hypot(p.x - P.x, p.z - P.z) : 3; this.startLeap(p, { dur: 0.3 + d * 0.045, peak: 0.35 + d * 0.06, onLand: T.o.onLand }); }
      this.spd = 0; this.inAir = false; return;
    }
    const s = Math.sin(Math.PI * u);
    if (T.kind === 'bite') {   // up and back (wind-up), then down and through: a lunge of up to 0.6 m that stops at the prey
      const snap = u < 0.4 ? -0.5 * (u / 0.4) : u < 0.6 ? -0.5 + 1.9 * ((u - 0.4) / 0.2) : 1.4 * (1 - (u - 0.6) / 0.4);
      ps.flick = snap; ps.pitch = u < 0.4 ? -0.12 * (u / 0.4) : 0.18 * s; ps.pose = damp(ps.pose, 0.12 * pmax, 10, dt);
      if (p && u > 0.25 && u < 0.6) { const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz), stop = (T.o.stop || 0.8); if (d > stop) { const m = Math.min(d - stop, 6 * dt); P.x += dx / d * m; P.z += dz / d * m; } }   // the lunge: up to a metre in
    } else {   // swipe: the forequarters up and over to one side, the near foreleg reaching (the gallop's flight pose), then raked across
      ps.pitch = -0.32 * s; ps.roll = T.side * 0.16 * s; ps.lift = 0.08 * s;
      ps.amp = 1.2 * s; ps.phase = Math.PI * (0.5 + (u < 0.45 ? 0 : 0.9 * (u - 0.45) / 0.55)); ps.flick = damp(ps.flick, 0.2, 12, dt);
    }
    P.y = g + ps.lift;
    if (!T.fired && T.t >= T.hitAt) { T.fired = true; T.o.onHit?.(); }
    if (u >= 1) { this.strike = null; this.mode = 'ground'; ps.roll = 0; ps.lift = 0; }
    this.spd = 0; this.inAir = false;
  }
  // Big prey fighting back (animals.js hurt 'kick'): thrown back from it, a short stagger, the controls back after STUN s
  kicked(from) {
    const P = this.flight.pos, dx = P.x - from.x, dz = P.z - from.z, d = Math.hypot(dx, dz) || 1;
    this.kick = { t: 0, vx: dx / d * 4, vz: dz / d * 4 }; this.mode = 'kicked'; this.strike = null; this.leap = null; this.pounce = null; this.v = 0;
  }
  kickedStep(dt) {
    const f = this.flight, P = f.pos, K = this.kick, ps = this.pose; K.t += dt;
    const k = Math.max(0, 1 - K.t / 0.5); P.x = clamp(P.x + K.vx * k * dt, 5, this.tile.size - 5); P.z = clamp(P.z + K.vz * k * dt, -this.tile.size + 5, -5);
    const F = this.sq.footing(P.x, P.z, P.y + 1); P.y = F.surf !== null ? F.bed : F.y;
    ps.roll = 0.3 * Math.sin(K.t * 18) * k; ps.pitch = -0.2 * k; ps.amp = 0;
    if (K.t >= 0.9) { this.mode = 'ground'; this.kick = null; ps.roll = 0; }
    this.spd = 0; this.inAir = false;
  }
  setWet(F) {
    if (F.surf === null || F.depth <= 0.005) { this.wet = null; return; }
    const w = this.wet ??= { surf: 0, depth: 0 }; w.surf = F.surf; w.depth = F.depth;
  }

  // A jump (or a fall off a rock): ballistic, landing on whatever is under it.
  air(dt) {
    const f = this.flight, P = f.pos, V = this.vel, S = this.S;
    V.y -= G * dt;
    const nx = P.x + V.x * dt, nz = P.z + V.z * dt, ny = P.y + V.y * dt;
    const s = this.sq.surface(nx, nz, Math.max(P.y, ny) + 0.05);
    if (s - ny > S.step + 0.15 && s > P.y) { V.x *= -0.2; V.z *= -0.2; }   // the side of a rock: drop back
    else { P.x = clamp(nx, 5, this.tile.size - 5); P.z = clamp(nz, -this.tile.size + 5, -5); }
    P.y = ny;
    const F = this.sq.footing(P.x, P.z, P.y + 0.05), y = F.surf !== null ? F.bed : F.y;
    if (P.y <= y && V.y <= 0) { P.y = y; this.mode = 'ground'; this.v = Math.hypot(V.x, V.z) * 0.85; this.setWet(F); }
    this.animate(dt, Math.hypot(V.x, V.z), false, true);
  }

  // The flush (turkey, quail): up steeply on whirring wings, a long flat glide down on bowed ones, a few beats to land.
  startFlush() {
    const P = this.flight.pos, S = this.S;
    this.fl = { u: 0, T: S.flush.T, y0: P.y, peak: S.flush.peak, v: S.flush.v, more: 0 };
    this.mode = 'fly'; this.resting = false; this.sit = 0;
  }
  // The dive of a bird that flies only in a flush (dive.js, 2026-11-11: every bird has one): 1 or Q in the flush and it
  // shuts its wings and drops to the ground under it, as a quail drops into cover: the fall's own speed (the tree's
  // terminal speed for its mass), no steeper than the tree's angle; it lands where it comes down (over deep water it
  // opens its wings and glides on instead).
  dropFlush() {
    const L = this.fl; if (this.mode !== 'fly' || !L || L.drop) return false;
    L.drop = true; L.vy = 0; return true;
  }
  fly(dt, k, again) {
    const f = this.flight, P = f.pos, S = this.S, ps = this.pose, L = this.fl;
    if (again && L.more < 3 && L.u > 0.3 && !L.drop) { L.more++; L.u = Math.max(0.3, L.u - 0.3); L.y0 = P.y; L.peak = 1; }   // a few more beats
    if (!L.drop) L.u = Math.min(1, L.u + dt / L.T);
    f.yaw += k.turn * S.turn * 0.5 * dt;
    const u = L.u, oy = P.y, fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw);
    P.x = clamp(P.x + fx * L.v * dt, 5, this.tile.size - 5); P.z = clamp(P.z + fz * L.v * dt, -this.tile.size + 5, -5);
    const F = this.sq.footing(P.x, P.z, P.y + 1), g = F.surf !== null ? Math.max(F.bed, F.surf) : F.y;
    const rise = u < 0.25 ? Math.sin(u / 0.25 * Math.PI / 2) : 1 - Math.pow((u - 0.25) / 0.75, 2.2);
    let down = u >= 1;
    if (L.drop) {   // the dive: a fall with the wings shut (dropFlush)
      const D = this.dive?.spec('flush') || null, vt = D?.vt || 40, steep = Math.tan(D?.angle || 1.1);
      L.vy = Math.max(-L.v * steep, L.vy - 9.81 * (1 - (Math.hypot(L.v, L.vy) / vt) ** 2) * dt);
      P.y = oy + L.vy * dt; down = P.y <= g + 0.02;
      if (down && F.depth > S.wade) { L.drop = false; P.y = g + 0.3; }
    } else P.y = Math.max(g + 0.15 * (1 - u), L.y0 + (g - L.y0) * u + L.peak * rise);
    if (down) {
      if (F.depth > S.wade) { L.u = 0.85; L.y0 = P.y; L.peak = 0.3; }   // over water: glide on
      else { P.y = F.surf !== null ? F.bed : F.y; this.setWet(F); this.mode = 'ground'; this.v = Math.min(S.run, L.v * 0.3); this.fl = null; }
    }
    const drop = !!L.drop, whirr = !drop && (u < S.flush.up || u > 0.93), glide = !whirr && !drop;
    ps.amp = damp(ps.amp, whirr ? 1 : 0, 25, dt); ps.pose = damp(ps.pose, this.mode === 'fly' && !drop ? 0 : 1, drop ? 12 : 20, dt);   // (a dive: the wings shut)
    if (whirr) ps.phase += dt * TAU * S.flush.beat; else ps.phase = damp(ps.phase, Math.round(ps.phase / TAU) * TAU + 0.6, 8, dt);
    ps.e0 = damp(ps.e0, glide ? 1 : 0, 6, dt); ps.e1 = damp(ps.e1, u > 0.85 ? 1 : 0.4, 8, dt);
    ps.pitch = -Math.atan2((P.y - oy) / Math.max(dt, 1e-3), L.v) * (drop ? 1 : 0.6); ps.roll = damp(ps.roll, -k.turn * 0.4, 4, dt); ps.lift = 0; ps.flick = damp(ps.flick, 0, 6, dt);   // (a dive: the body along the fall)
    ps.e2 = damp(ps.e2, 0, 8, dt);   // the head's lead into a turn (animate): straight in the air
  }

  // The rig's channels from the controller's state (as the AI's update functions drive them for this species).
  animate(dt, sp, alert, inAir = false) {
    const S = this.S, ps = this.pose, f = this.flight, P = f.pos, act = this.actT > 0;
    this.spd = sp; this.inAir = inAir;   // for the skinned deer's clip choice (draw)
    const N = this.needs, eating = act && !inAir && (!!N && (N.foodHere >= EAT_MIN || !!N.plant) || !!this.animals.feedNear?.(P.x, P.y, P.z));   // food under it, or a carcass it feeds on
    const eatTo = this.body?.legs || this.body?.model.skin ? 1 : EAT_PECK;   // the leg engine and the deer's clips: 1 is the ground
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), h = S.half * this.size;
    const hf = this.heights.atXZ(P.x + fx * h, P.z + fz * h), hb = this.heights.atXZ(P.x - fx * h, P.z - fz * h);
    const slope = -Math.atan2(hf - hb, 2 * h);   // nose down positive (the animals' pitch), as the ground runs
    ps.lift = 0; ps.roll = damp(ps.roll, 0, 8, dt);
    if (S.rig === 'quad') {
      const pmax = this.modelPoseMax();
      // the stepping turn (animalModels.js PART_TURN; the part rig's quadrupeds, draw's turnFollow measures cs.wr):
      // standing and turning, the legs step round first and the drawn body follows them
      const part = !!this.body && !this.body.model.skin, cs = part ? this.cs : null, T = PART_TURN.turn;
      const wr = cs?.wr || 0, aw = Math.abs(wr), r = S.half * this.size, still = sp < 0.05 && !inAir && !this.resting;
      if (cs && still && aw > (cs.tq > 0 ? T.off : T.on)) cs.tq = T.hold; else if (cs) cs.tq = still ? cs.tq - dt : 0;
      if (cs && cs.tq > 0) {
        const u = clamp((aw - T.on) / (2 - T.on), 0, 1), tAmp = T.amp[0] + (T.amp[1] - T.amp[0]) * u;
        ps.amp = damp(ps.amp, tAmp, 5, dt);
        ps.phase += dt * TAU * clamp(aw * r / (tAmp * S.stride * this.size), T.hz[0], T.hz[1]);
      } else {
        ps.amp = damp(ps.amp, inAir ? 1.25 : sp < 0.05 ? 0 : sp < S.trot * 0.75 ? 0.75 : sp < S.trot * 1.4 ? 1 : 1.25, 5, dt);
        ps.phase += dt * TAU * sp / (S.stride * this.size * (0.8 + 0.25 * sp));
      }
      ps.e3 = damp(ps.e3, inAir || sp > S.trot * 1.4 ? 1 : 0, 4, dt);
      if (part && !this.buck) ps.e2 = ps.amp > 0.05 && !inAir ? Math.atan2(wr * r, Math.max(sp, PART_TURN.vMin)) : damp(ps.e2, 0, 8, dt);   // the legs' step turned round the turn (aAnim2.z)
      const stalk = S.stalk && this.input().alt && sp > 0.05, feeding = !!this.feeding;
      ps.pose = damp(ps.pose, this.resting || feeding ? pmax : stalk ? (this.body?.legs ? 0.45 : 0.45 * pmax / 0.6) : 0, this.resting ? 0.9 : feeding ? 3 : 2, dt);   // on the leg engine pose to a half is a crouch
      ps.flick = damp(ps.flick, feeding ? 0.85 + 0.15 * Math.sin(performance.now() * 0.0025) : eating ? eatTo : act ? S.act.flick : alert ? S.alert.flick : stalk ? 0.25 : 0, 3, dt);
      if (this.twist) {   // the leap that missed: a twist away, the body rolling and the heading swinging round (CATCH.leap.twist)
        const T = this.twist, k = Math.max(0, T.t / CATCH.leap.twist); T.t -= dt;
        ps.roll = T.s * 0.45 * Math.sin(Math.PI * k); f.yaw += T.s * 2.5 * dt;
        if (T.t <= 0) this.twist = null;
      }
      if (act && S.act.dig) { ps.pose = damp(ps.pose, 0.3 * pmax, 3, dt); ps.flick += 0.1 * Math.sin(performance.now() * 0.013); }   // a dig: shoulders down, the head working
      if (this.digging) {   // the Dig game's pit (dig.js): the canid's paw strikes (pounceStep's 'paw'), shoulders down, the nose at the pit
        const pulse = Math.max(0, Math.sin(TAU * performance.now() * 0.001 * CATCH.pounce.pawHz * 1.5));
        ps.pose = damp(ps.pose, 0.25 * pmax, 6, dt); ps.flick = damp(ps.flick, 0.85, 8, dt); ps.amp = damp(ps.amp, 0, 10, dt);
        ps.pitch = 0.3 * pulse + 0.1; ps.lift = 0.035 * pulse;
      }
      if (this.code === 'puma_concolor') ps.e1 = damp(ps.e1, (stalk || this.resting ? 0.7 : 0.15) * Math.sin(performance.now() * 0.0033) * (Math.sin(performance.now() * 0.0006) > 0.1 ? 1 : 0.15), 8, dt);
      if (this.buck) { const st = antlerState(this.animals.month ?? 10.5, this.buck.u1, this.buck.u2, this.buck.u3); ps.e0 = st.growth; ps.e1 = st.velvet; ps.e2 = this.buck.young; }
      if (!inAir) ps.pitch = damp(ps.pitch, slope * 0.8, 6, dt);
      else ps.pitch = damp(ps.pitch, -Math.atan2(this.vel.y, Math.max(1, Math.hypot(this.vel.x, this.vel.z))) * 0.5, 8, dt);
    } else if (S.rig === 'rodent') {
      // the stepping turn (animalModels.js PART_TURN.rodent; draw's turnFollow measures cs.wr): standing and turning, the
      // bound at low amplitude, the fore feet hopping round the hind feet they pivot on (lever twice the half length)
      const RT = PART_TURN.rodent, T = RT.turn, cs = this.cs, wr = cs?.wr || 0, aw = Math.abs(wr), r = 2 * S.half * this.size;
      const still = sp < 0.05 && !inAir && !this.resting && ps.pose < 0.5;
      if (cs && still && aw > (cs.tq > 0 ? T.off : T.on)) cs.tq = T.hold; else if (cs) cs.tq = still ? cs.tq - dt : 0;
      const tAmp = cs && cs.tq > 0 ? T.amp[0] + (T.amp[1] - T.amp[0]) * clamp((aw - T.on) / (2 - T.on), 0, 1) : 0;
      if (tAmp) {
        ps.amp = damp(ps.amp, tAmp, 10, dt);
        ps.phase += dt * TAU * clamp(aw * r / (tAmp * S.bound(0.5)), T.hz[0], T.hz[1]);
      } else {
        ps.amp = damp(ps.amp, inAir ? 0.3 : sp > 0.05 ? (this.code === 'lepus_californicus' ? (sp < 2 ? 0.7 : sp < 7 ? 1 : 1.15) : 1) : 0, 10, dt);
        ps.phase += dt * TAU * (inAir ? 2 : sp / S.bound(Math.max(sp, 0.5)));
      }
      ps.e2 = ps.amp > 0.05 && !inAir ? Math.atan2(wr * r, Math.max(sp, RT.vMin)) : damp(ps.e2, 0, 8, dt);   // the fore legs' step turned round the turn (aAnim2.z)
      const rest = this.resting && (S.rest === 'hunch' || S.rest === 'freeze') ? -0.6 : 0;   // a brush rabbit's X is the freeze, a jackrabbit's its form
      ps.pose = damp(ps.pose, alert ? S.alert.pose : rest, alert ? 5 : 4, dt);
      if (eating && ps.pose < 0.5) ps.flick = damp(ps.flick, eatTo * (0.9 + 0.1 * Math.sin(performance.now() * 0.02)), 6, dt);   // the nose down in the food, nibbling
      else {
        if (act && S.act.nibble && Math.random() < dt * 1.5) ps.flickV = 0.8;
        if (ps.flickV > 0) { ps.flick = Math.max(ps.flick, Math.sin(Math.min(1, 1 - ps.flickV) * Math.PI)); ps.flickV -= dt * 3; }
        else ps.flick = damp(ps.flick, act && S.act.flick ? S.act.flick : 0, act ? 6 : 2, dt);
      }
      ps.lift = this.body?.legs ? 0 : !inAir && sp > 0.05 ? S.lift(sp) * Math.max(0, Math.sin(ps.phase)) : tAmp ? S.lift(0.5) * ps.amp * Math.max(0, Math.sin(ps.phase)) : 0;   // on the leg engine the hop is the engine's
      ps.pitch = damp(ps.pitch, inAir ? 0 : (sp > 0.05 ? -S.rock * Math.cos(ps.phase) * Math.min(1, sp / 4 + 0.4) : tAmp ? -S.rock * ps.amp * Math.cos(ps.phase) : 0) + slope * (1 - Math.max(0, ps.pose)) * 0.8, 12, dt);
      ps.e0 = 0; ps.e1 = damp(ps.e1, ps.flick, 5, dt);
      if (this.mode === 'tunnel') ps.lift = 0;   // in a tunnel the hop kept to the floor
    } else if (S.rig === 'bird') {
      const turkey = this.code === 'meleagris_gallopavo', scratching = act && turkey && this.scratch;
      // the stepping turn (PART_TURN.bird, .turkey): standing and turning, it walks in place in short steps, the feet's
      // travel round the turn (lever the half length) giving the rate; the head leads the turn (aAnim2.z)
      const BT = turkey ? PART_TURN.turkey : PART_TURN.bird, T = BT.turn, cs = this.cs, wr = cs?.wr || 0, aw = Math.abs(wr);
      const still = sp < 0.05 && !inAir && !scratching;
      if (cs && still && aw > (cs.tq > 0 ? T.off : T.on)) cs.tq = T.hold; else if (cs) cs.tq = still ? cs.tq - dt : 0;
      ps.pose = damp(ps.pose, 1, 10, dt);
      if (scratching) { ps.phase += dt * TAU * 2.4; ps.amp = damp(ps.amp, 0.8, 10, dt); }
      else if (cs && cs.tq > 0) {
        const tAmp = T.amp[0] + (T.amp[1] - T.amp[0]) * clamp((aw - T.on) / (2 - T.on), 0, 1);
        ps.amp = damp(ps.amp, tAmp, 10, dt);
        ps.phase += dt * TAU * clamp(aw * S.half * this.size / (tAmp * S.stride * this.size), T.hz[0], T.hz[1]);
      }
      else { ps.amp = damp(ps.amp, sp > 0.1 ? (turkey ? Math.min(1, 0.45 + sp * 0.6) : 1) : 0, turkey ? 6 : 12, dt); ps.phase += dt * TAU * sp / S.stride; }
      ps.e2 = damp(ps.e2, inAir ? 0 : clamp(wr * BT.lead, -BT.leadMax, BT.leadMax), 10, dt);   // the head leads the turn
      if (act && S.act.peck && !scratching && ps.flickV <= 0 && Math.random() < dt * (eating ? 4 : 2)) { ps.flickV = 1; ps.peak = eating ? eatTo : 1; }   // at food: quicker pecks, the bill to the ground
      if (ps.flickV > 0) { ps.flick = Math.max(ps.flick, Math.sin(Math.min(1, 1 - ps.flickV) * Math.PI) * (ps.peak || 1)); ps.flickV -= dt * 3; if (ps.flickV <= 0) ps.flick = Math.min(ps.flick, eating ? 0.9 * eatTo : 1); }
      else ps.flick = damp(ps.flick, eating ? 0.8 * eatTo : alert ? S.alert.flick : 0, 4, dt);   // feeding: the head kept low between the pecks
      ps.e0 = damp(ps.e0, 0, 6, dt); ps.e1 = damp(ps.e1, 0, 6, dt); ps.e3 = this.variant;
      ps.pitch = damp(ps.pitch, inAir ? 0 : slope * 0.5, 6, dt);
    } else {   // lizard: the dash, the bend into a turn, the tail whip, push-ups, the flat bask
      // the turn (PART_TURN.lizard; draw's turnFollow measures cs.wr, no lag): the C-bend from the turn rate, and standing,
      // the legs stepping at the sprawl gait's low amplitude at the rate of the feet's travel round it
      const LT = PART_TURN.lizard, T = LT.turn, cs = this.cs, wr = cs?.wr || 0, aw = Math.abs(wr), r = S.half * this.size;
      const still = sp < 0.05 && !inAir && !this.resting && !alert;
      if (cs && still && aw > (cs.tq > 0 ? T.off : T.on)) cs.tq = T.hold; else if (cs) cs.tq = still ? cs.tq - dt : 0;
      if (cs && cs.tq > 0) {
        const tAmp = T.amp[0] + (T.amp[1] - T.amp[0]) * clamp((aw - T.on) / (2 - T.on), 0, 1);
        ps.amp = damp(ps.amp, tAmp, 20, dt);
        ps.phase += dt * TAU * clamp(aw * r / (tAmp * 0.1), T.hz[0], T.hz[1]);
      } else {
        ps.amp = damp(ps.amp, sp > 0.05 ? Math.min(1, sp / S.run + 0.3) : 0, 20, dt);
        ps.phase += dt * TAU * Math.min(12, sp / 0.1);
      }
      this.pushT = alert ? this.pushT + dt : 0;
      const push = alert ? 0.5 - 0.5 * Math.cos(TAU * this.pushT * 2) : 0;
      if (alert) ps.pose = push; else ps.pose = damp(ps.pose, this.resting ? -0.95 : 0, 4, dt);
      ps.fl *= Math.exp(-1.5 * dt); ps.flick = damp(ps.flick, ps.fl, 12, dt);
      ps.bend = damp(ps.bend, sp < 1.2 && !inAir ? clamp(wr * LT.bendK, -LT.bendMax, LT.bendMax) : 0, 10, dt);
      ps.e0 = ps.bend; ps.e1 = damp(ps.e1, sp > 1.5 ? Math.sin(ps.phase * 0.5) : alert ? 0.3 * Math.sin(this.pushT * 9) : 0, 10, dt);
      ps.e2 = 0; ps.e3 = this.male;
    }
  }

  // Keep the body out of the drawn trunks of the near set (the squirrel controller's tree index, animals.js trunkAt).
  trunkPush(P) {
    const sq = this.sq; sq.indexTrees();
    const R = this.S.rad * this.size, h = clamp(this.S.shoulder * 0.6, 0.05, 0.8), t = this._t;
    const ci = Math.floor(P.x / 10), cj = Math.floor(P.z / 10);
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      for (const tr of sq.trees.get(`${i},${j}`) || []) {
        trunkAt(tr, h, t);
        const dx = P.x - t.x, dz = P.z - t.z, d = Math.hypot(dx, dz), min = t.r + R;
        if (d < min && d > 1e-4) { P.x = t.x + dx / d * min; P.z = t.z + dz / d * min; }
      }
    }
  }

  // ---- drawing -------------------------------------------------------------------------------------
  draw(dt) {
    if (this.S?.rig === 'snake') return Snake.draw(this, dt);   // along the head's path (snake.js)
    const b = this.body; if (!b) return;
    const m = b.mesh, ps = this.pose, P = this.flight.pos, S = this.S;
    m.visible = true;
    // the skinned deer steps round a turn and its body follows the legs a beat later (animalModels.js turnFollow,
    // DEER_DRIVE.turn): the drawn yaw lags flight.yaw; the control yaw, the camera and the look are untouched
    const sk = b.model.skin, sv = this.inAir ? Math.max(this.spd || 0, DEER_DRIVE.runAt + 0.1) : (this.spd || 0);
    // the part rig's quadrupeds (fox, coyote, lion, bear) the same, with PART_TURN (their legs' step: animate); the
    // rodents and the ground birds with their own lag (PART_TURN.rodent, .bird, .turkey) and the lizard with none
    // (PART_TURN.lizard: the turn rate for its bend), on the ground or in a jump; in a flush the drawn yaw is the control's
    const TC = sk && !b.legs ? DEER_DRIVE : S.rig === 'quad' ? PART_TURN : this.mode !== 'ground' && this.mode !== 'air' ? null
      : S.rig === 'rodent' ? PART_TURN.rodent : S.rig === 'bird' ? (this.code === 'meleagris_gallopavo' ? PART_TURN.turkey : PART_TURN.bird) : S.rig === 'lizard' ? PART_TURN.lizard : null;
    if (!TC && this.cs) this.cs.y0 = NaN;   // back on the ground: the turn state starts from where it is
    const yawA = (TC ? turnFollow(TC, this.cs ||= makeClipState(), this.flight.yaw, sk ? sv : this.spd || 0, dt) : this.flight.yaw) + Math.PI;
    if (S.rig === 'lizard' && this.mode === 'ground') {   // flat on the ground it stands on (a rock top, the slope)
      const sq = this.sq, d = 0.06, top = P.y + 0.3;
      const nx = sq.surface(P.x - d, P.z, top) - sq.surface(P.x + d, P.z, top), nz = sq.surface(P.x, P.z - d, top) - sq.surface(P.x, P.z + d, top);
      const N = this._v.set(nx, 2 * d, nz).normalize();
      this.N.lerp(N, 1 - Math.exp(-dt * 12)).normalize();
      const F = this._f.set(Math.sin(yawA), 0, Math.cos(yawA)); F.addScaledVector(this.N, -F.dot(this.N)).normalize();
      this._mb.makeBasis(this._x.crossVectors(this.N, F), this.N, F); this._qt.setFromRotationMatrix(this._mb);
    } else { this._e.set(b.legs ? 0 : ps.pitch, yawA, ps.roll, 'YXZ'); this._qt.setFromEuler(this._e); }   // a body on the leg engine meets the slope with its legs
    if (this.qFresh) this._q.slerp(this._qt, 1 - Math.exp(-dt * 20)); else { this._q.copy(this._qt); this.qFresh = true; }
    const drop = (S.rig === 'quad' || this.code === 'otospermophilus_beecheyi') ? (b.model.drop || 0) * Math.max(0, ps.pose) * this.size : 0;
    const sqz = this.mode === 'tunnel' ? this.dig?.squeeze : null;   // in a tunnel: narrowed and lowered to its bore (dig.js)
    this._p.set(P.x, P.y + ps.lift - drop, P.z); if (sqz) this._s.set(this.size * sqz.x, this.size * sqz.y, this.size); else this._s.setScalar(this.size);
    this._m.compose(this._p, this._q, this._s);
    this._m.toArray(m.instanceMatrix.array, 0); m.instanceMatrix.needsUpdate = true;
    const an = m.geometry.attributes.aAnim; an.array[0] = ps.phase % TAU; an.array[1] = ps.amp; an.array[2] = ps.pose; an.array[3] = ps.flick; an.needsUpdate = true;
    if (b.rig) { const a2 = m.geometry.attributes.aAnim2; a2.array[0] = ps.e0; a2.array[1] = ps.e1; a2.array[2] = ps.e2; a2.array[3] = ps.e3; a2.needsUpdate = true; }
    if (b.legs) {   // the leg engine (legs.js LegsBody): the feet planted on the footing, the body's speed and turn, a jump in the air
      const ac = m.geometry.attributes.aClip, ab = m.geometry.attributes.aBend, air = this.mode === 'air' || this.mode === 'fly';
      const L = this._legInp ||= { terrain: (x, z) => { if (this.mode === 'tunnel' && this.dig) return this.dig.floorAt(x, z); const t = this.sq.surface(x, z, this.flight.pos.y + 0.6); return t === null || t === undefined || !(t === t) ? this.heights.atXZ(x, z) : t; } };   // in a tunnel its floor (dig.js)
      L.x = P.x; L.y = P.y; L.z = P.z; L.yaw = yawA; L.size = this.size; L.v = air ? Math.hypot(this.vel.x, this.vel.z) : this.v; L.wr = this.cs?.wr || 0;
      L.pose = Math.max(0, ps.pose); L.flick = ps.flick; L.bend = wrap(this.flight.yaw + Math.PI - yawA); L.twitch = this.code === 'puma_concolor' ? ps.e1 : 0; L.air = air; L.ears = NaN;
      if (b.legs.P.hop) {   // a rabbit on the engine's hop: the sit-up above 0, the freeze at -0.6, a jackrabbit's form at -1; a running brush rabbit's scut up
        L.pose = this.resting && S.rest === 'hunch' ? -1 : ps.pose;
        L.twitch = this.code === 'sylvilagus_bachmani' && L.v > 3 ? 1 : 0;
        L.dig = this.digging ? 1 : 0;   // the Dig game (dig.js): the fore feet scrabbling, the soil thrown back
        L.crawl = this.mode === 'tunnel' ? 1 : 0;   // in a tunnel: the crawl (gait.js hopStep)
      }
      b.legs.write(L, dt, ac.array, ab.array); ac.needsUpdate = true; ab.needsUpdate = true;
    } else if (sk) {   // the skinned deer: a jump runs the gallop in the air
      const ac = m.geometry.attributes.aClip, ab = m.geometry.attributes.aBend;
      driveClips(sk, DEER_DRIVE, this.cs, sv, Math.max(0, ps.pose) / (this.modelPoseMax() || 1), ps.flick, dt, ac.array, 0); ac.needsUpdate = true;
      bendOf(DEER_DRIVE, this.cs, sv, this.flight.yaw, sk, ab.array, 0); ab.needsUpdate = true;   // the spine, the head and the legs' step in a turn
    }
    if (ps.phase > 1e4) ps.phase -= TAU * 1000;
  }

  // Chase camera, scaled to the body (S.cam): behind and above, a three-quarter view `side` off the heading on the
  // inside of the last turn (as the squirrel's), lower and nearer sitting up or lying down; the look tilted by a drag.
  // Kept over the drawn terrain round the lens, the sight line clear of a slope between, over a pond, and out of the
  // crowns (squirrelControl.js crownClear, for the taller bodies).
  updateCamera(dt) {
    const f = this.flight, cam = this.camera, C = this.S.cam, off = this._v, aim = this._w;
    const P = this.mode === 'tunnel' ? (this._pu ||= new THREE.Vector3()).set(f.pos.x, Math.max(f.pos.y, this.heights.atXZ(f.pos.x, f.pos.z)), f.pos.z)   // underground: framed from the ground over the body (dig.js xray)
      : this.S.rig === 'snake' && this.sn?.n ? (this._pc ||= new THREE.Vector3()).set(this.sn.px ?? this.sn.cx, this.sn.py ?? this.sn.cy, this.sn.pz ?? this.sn.cz) : f.pos;   // a snake: round its body's middle (snake.js), not its head; reared (a hooded snake's display), toward the raised head
    const kk = f.keys, steerOnly = !!this.digging && !['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'Space'].some(c => kk.has(c));   // digging, ↑ ↓ steer the slope: not a move that brings the orbit back
    f.easeOrbit(dt, f.moving() && !steerOnly, this.mode === 'tunnel' || !!this.digging);   // the drag's orbit round the body (flight.js), back behind once the keys move it; underground and digging its pitch held (the dig's aim, dig.js aimPitch)
    const rate = wrap(f.yaw - (this.camYaw ?? f.yaw)) / Math.max(dt, 1e-3); this.camYaw = f.yaw;
    if (Math.abs(rate) > 0.3) this.camSide = damp(this.camSide, -Math.sign(rate) * C.side, 1.6, dt);
    const low = this.resting ? 0.7 : 1, fly = this.mode === 'fly' ? 1.4 : 1;
    this.camUnder = damp(this.camUnder || 0, this.mode === 'tunnel' ? 1 : 0, 2, dt); const ug = 1 + 0.7 * this.camUnder;   // underground: a little higher, looking down into the ground
    const plus = C.plus || CAM_PLUS, z = (f.zoom || 1) * (this.S.rig === 'snake' ? this.sn?.camZoom ?? 1 : 1), back = (C.back + plus.back) * (1 - 0.15 * this.sit) * fly * z * (1 + 0.15 * this.camUnder), up = (C.up * CAM_RAISE + plus.up) * low * (1 + 0.3 * this.sit) * fly * z * ug, ly = f.yaw + f.look + f.orbitYaw, a = ly + this.camSide;   // z: the wheel's zoom; ly: the look's yaw (flight.js)
    off.set(Math.sin(a) * back, up, Math.cos(a) * back);
    if (f.orbitPitch) { const r = Math.hypot(back, up), e = clamp(Math.atan2(up, back) + f.orbitPitch, -0.15, 1.4), h = r * Math.cos(e); off.set(Math.sin(a) * h, r * Math.sin(e), Math.cos(a) * h); }   // the orbit up or down round the body
    const ahead = C.look * (1 - 0.85 * Math.min(1, Math.abs(f.orbitPitch) / 0.5)), fx = -Math.sin(ly) * ahead / Math.max(C.look, 1e-6), fz = -Math.cos(ly) * ahead / Math.max(C.look, 1e-6);
    aim.set(fx * C.look, C.aimUp * low + Math.tan(f.pitch) * (back + C.look), fz * C.look);
    if (C.up > 0.5) this.sq.crownClear(P, off);
    if (!this.camSettled) { this.camOff.copy(off); this.aimOff.copy(aim); this.camSettled = true; this.camLift = 0; }
    else { const u = 1 - Math.exp(-dt * 6); this.camOff.lerp(off, u); this.aimOff.lerp(aim, u); }
    cam.position.copy(P).add(this.camOff);
    const need = this.camClear(P, cam.position, C) - cam.position.y;
    this.camLift = need > this.camLift ? need : damp(this.camLift, need, 3, dt);
    if (this.camLift > 0) cam.position.y += this.camLift;
    cam.up.set(0, 1, 0);
    // the aim point: the smoothed aim's x and z (the three-quarter view's yaw), its height from the framing rule above
    aim.copy(P).add(this.aimOff);
    const S = this.S, bodyY = P.y + (f.pos.y - P.y) * this.camUnder + (S.shoulder || C.aimUp) * 0.5, hd = Math.hypot(P.x - cam.position.x, P.z - cam.position.z);
    const toBody = Math.atan2(bodyY - cam.position.y, Math.max(hd, 1e-3)), above = Math.atan(-(C.frameY ?? FRAME_Y) * Math.tan(cam.fov * Math.PI / 360));
    const ha = Math.hypot(aim.x - cam.position.x, aim.z - cam.position.z);
    aim.y = cam.position.y + Math.max(ha, 1e-3) * Math.tan(toBody + above + f.pitch);
    cam.lookAt(aim);
  }
  camClear(P, Cp, C) {
    const H = this.heights, r = Math.max(0.05, C.near * 1.6);
    let y = -Infinity;
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) y = Math.max(y, H.atXZ(Cp.x + dx, Cp.z + dz) + C.clear);
    const w = this.sq.pondLevel(Cp.x, Cp.z); if (w !== null) y = Math.max(y, w + Math.max(C.clear, 0.1));
    const y0 = P.y + C.aimUp * 0.5, sight = C.clear * 0.5;
    if (this.mode !== 'tunnel') for (const t of [0.25, 0.5, 0.75]) {   // (underground the ground between is seen through)
      const g = H.atXZ(P.x + (Cp.x - P.x) * t, P.z + (Cp.z - P.z) * t) + sight;
      if (g > y0) y = Math.max(y, y0 + (g - y0) / t);
    }
    return y;
  }

  // A HUD row: what the body is doing.
  // The herd pilot: see HERD_WORD above. Returns the keys to drive the body with: the player's, or, once the group has
  // taken back over, the ones that keep the body in its slot.
  herdDrive(dt, k, pressed) {
    const h = this.herd; if (!h) return k;
    const f = this.flight, P = f.pos, S = this.S, A = this.animals, g = h.g, a = h.a;
    if (k.fwd || k.turn || k.shift || pressed) { this.idleT = 0; if (this.auto) { this.auto = false; this.say(`you lead the ${h.word}`); } }
    else this.idleT += dt;
    if (!this.auto && this.idleT > HERD_IDLE) { this.auto = true; A.pilot(g, null); this.say(`the ${h.word} moves on; any key to lead it`); }
    if (!this.auto) {   // the point the group trends toward: ahead of the body
      const lead = Math.max(1, HERD_LEAD * S.half);
      A.pilot(g, P.x - Math.sin(f.yaw) * lead, P.z - Math.cos(f.yaw) * lead);
      return k;
    }
    // the group leads: the body keeps its slot (round the covey's or flock's centre; behind the herd's leader in file
    // while it walks, spread round it while it grazes)
    let tx, tz;
    const L = g.leader && g.leader !== a ? g.leader : null;
    if (g.x != null) { tx = g.x + (a.ox || 0); tz = g.z + (a.oz || 0); }
    else if (L) {
      if ((L.amp || 0) > 0.5) { const fx = Math.sin(L.yaw), fz = Math.cos(L.yaw), back = Math.max(1, a.rank || 1) * 2.6, side = (a.ox || 0) * 0.18; tx = L.x - fx * back + fz * side; tz = L.z - fz * back - fx * side; }
      else { tx = L.x + (a.ox || 0); tz = L.z + (a.oz || 0); }
    } else return { fwd: 0, turn: 0, shift: false, alt: false };
    const ex = tx - P.x, ez = tz - P.z, d = Math.hypot(ex, ez), dy = wrap(Math.atan2(-ex, -ez) - f.yaw);
    const go = d > (Math.abs(this.v) > 0.1 ? 0.8 : 2.5) && Math.abs(dy) < 1.2;
    return { fwd: go ? 1 : 0, turn: d > 0.5 ? Math.max(-1, Math.min(1, dy / 0.35)) : 0, shift: false, alt: d < 10 };   // near its slot it walks
  }
  hudLine(ground) {
    if (!this.hudRow) {
      const hud = document.getElementById('hud'); if (!hud) return;
      this.hudRow = Object.assign(document.createElement('div'), { className: 'row wide', id: 'gcWhere', innerHTML: '<span>where</span><b></b>' });
      const h1 = hud.querySelector('h1'); if (h1) h1.after(this.hudRow); else hud.prepend(this.hudRow);
    }
    const S = this.S, P = this.flight.pos, rest = { bed: 'lying down', hunch: 'hunched in a form', bask: 'basking' }[S.rest];
    let text;
    if (S.rig === 'snake') text = Snake.hudText(this);
    else if (this.mode === 'fly') text = `flying, ${Math.max(0, Math.round(P.y - ground))} m up`;
    else if (this.mode === 'air') text = 'in the air';
    else if (this.mode === 'leap') text = 'leaping';
    else if (this.mode === 'pounce') text = this.pounce?.ph === 'fix' ? 'fixing it' : this.pounce?.ph === 'spring' ? 'pouncing' : this.pounce?.ph === 'toss' ? 'the kill tossed' : 'striking at it';
    else if (this.mode === 'tunnel') text = this.dig.hudText();
    else if (this.digging && this.dig?.pit) text = `digging, the pit ${Math.round(this.dig.pit.depth * 100)} cm deep${this.dig.pit.open.length ? ' · a tunnel open' : ''}`;
    else if (this.feeding) text = 'feeding at the kill';
    else if (this.resting) text = rest;
    else if (this.wet) text = `wading, ${Math.round(this.wet.depth * 100)} cm deep`;
    else if (this.actT > 0) text = S.act.word;
    else if (this.sit > 0.5) text = S.alert.pushups ? 'doing push-ups' : S.alert.pose ? 'sitting up' : 'alert';
    else text = Math.abs(this.v) > (S.trot ?? S.run * 0.4) * 1.4 ? 'running' : Math.abs(this.v) > 0.05 ? 'on the move' : 'on the ground';
    if (this.herd) text += this.auto ? ` · the ${this.herd.word} leads` : ` · leading the ${this.herd.word}`;
    this.hudRow.style.display = '';
    const b = this.hudRow.lastChild; if (b.textContent !== text) b.textContent = text;
  }
}
