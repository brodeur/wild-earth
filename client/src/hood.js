import { hoodOf, SN_N } from './animalModels.js';

// A hooded snake's display (Aaron, 2026-11-27: the king cobra's "hood flare thing"): the fore body reared off the
// ground and the neck's ribs spread into a hood, as a player's ability and as an AI snake's threat display.
//
// Which snakes have one is not decided here. library/animals/locomotion.json states a `hood` block at the taxon that
// has it (the genus: Ophiophagus, Naja), the snake builds write it into the model's file (extras.rig.hood,
// pipeline/locomotion.py hood_of) and the snake template draws it (animalModels.js SN_HOOD: the pitch of the raised
// body, the section widened and flattened at the neck). A snake whose model carries no hood block has none: hoodOf.
//
// The display is one number, 0 to 1, on the snake template's spare channel (aAnim2.w; e3 in the shared animals'
// stream): the body rears over the first 0.7 of it and the hood spreads from 0.35 on (rearK, hoodK: the shader's own
// curves). What is sent is the target (0, 1, or STRIKE_DIP in a mock strike); every page eases its own drawn value
// to it (ease), so a mirror's 4 Hz samples draw as smoothly as the host's. While reared the flick's channel turns
// the raised part to face (of the block's `turn`), not the head about the neck.
//
// This module holds what the shader's maths needs on the CPU (rear: where the head is, for the tongue and the
// camera), the AI's rules (AI: when a snake displays, for how long, what ends it; bigNear: a large animal close by)
// and the player's toggle (toggle, playerStep). animals.js snUpdate and snake.js call them.

export { hoodOf };
export const SN_DISPLAY = 175;   // animals.js's snake states run 170-174; the display is the next
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const rearK = d => smooth(0, 0.7, clamp(d, 0, 1));
export const hoodK = d => smooth(0.35, 1, clamp(d, 0, 1));
// The drawn display eased to its target: up in about 0.9 s, down in about 1.2 s (a cobra rears quickly and settles
// slowly), at an even pace so the rear and the hood each take their part of it.
const UP_S = 0.9, DOWN_S = 1.2;
export const ease = (k, target, dt) => target > k ? Math.min(target, k + dt / UP_S) : Math.max(target, k - dt / DOWN_S);

// The AI's rules, in the snake's own lengths and seconds:
//   at      the display starts when a threat it has noticed comes within this many flight distances (animals.js
//           SNK.flee x the root of its length: 4 m for a 3.4 m king cobra, so about 6 m)
//   big     another animal is a reason when it is at least this many times the snake's mass and at least bigKg
//   hold    seconds it holds the display while the threat stays (then it gives way: down and off to its cover)
//   away    it lowers once the threat is this many display distances off for calm s
//   strike  a threat within this share of its length gets a mock strike (the raised part thrown forward and back,
//           STRIKE_S long, the display dipped to STRIKE_DIP), then it goes
//   again   seconds before it will display again after one ends
// No sourced number exists for these distances (docs/decisions.md 2026-11-27 lists what was read); they are set so
// that the display comes before the flight and the flight still comes.
export const AI = { at: 1.5, big: 4, bigKg: 5, hold: [8, 16], away: 1.6, calm: 2, strike: 0.45, strikeS: 0.6, again: 20, scanS: 0.5 };
export const STRIKE_DIP = 0.4;

// A large animal within r of the snake a (not its own kind, alive, on the ground near it): the nearest, or null.
// Looked for every AI.scanS s per snake (the list is every animal near the player: a few hundred).
export function bigNear(A, a, r, mass) {
  let best = null, bd = r * r;
  const min = Math.max(AI.bigKg, AI.big * mass);
  for (const b of A.list) {
    if (b === a || b.sp === a.sp || b.dead || b.gone || b.culled || (b.vis ?? 1) < 0.3) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
    if (d2 >= bd || Math.abs((b.y ?? a.y) - a.y) > 3) continue;
    if (A.massOf(b) < min) continue;
    bd = d2; best = b;
  }
  return best;
}

// Where the raised head is (the shader's snCurve and snPitch on the CPU, for a body whose steps' headings are th, in
// the instance's frame, snout first): out.back the metres the snout is drawn back along the body, as (x, z) in the
// instance's frame; out.rise the head's height over the ground it would lie on; out.face the head's heading added.
// H the hood block, L the body's length (m), neck the head's share of it, d the display, w the flick's channel.
export function rear(H, th, L, neck, d, w, out = {}) {
  const rk = rearK(d), ds = L / SN_N, hu = neck / H.rear;
  let bx = 0, bz = 0, y = 0;
  if (rk > 1e-4) for (let i = 0; i < SN_N; i++) {
    const s = Math.max((i + 0.5) * ds, neck * L), u = s / (H.rear * L);
    if (u >= 1) break;
    const ph = rk * H.pitch * smooth(hu, hu + H.nape, u) * (1 - smooth(0.65, 1, u));
    const t = th[i] + w * H.turn * rk * (1 - smooth(0.3, 1, u)), k = ds * (1 - Math.cos(ph));
    bx += -Math.sin(t) * k; bz += -Math.cos(t) * k; y += Math.sin(ph) * ds;
  }
  out.bx = bx; out.bz = bz; out.rise = y; out.face = w * H.turn * rk;
  return out;
}
// the head's share of the body's length (the snout to the neck), from the model's own pivots
export function neckOf(model) { const v = model?.rig?.piv || {}, sz = v.snout_z ?? 0.5, tz = v.tail_end_z ?? -0.5; return (sz - (v.neck_z ?? sz - 0.045 * (sz - tz))) / (sz - tz); }
// The head's height when fully reared, of the body's length (the tree's numbers alone: for the docs and the tests).
export function headHeight(H, neck = 0.04) { return rear(H, new Float32Array(SN_N), 1, neck, 1, 0).rise; }

// ---- the player (snake.js) ---------------------------------------------------------------------------------
// Q, or 1 while no prey is targeted (1 is then free of the strike: combat.js), toggles the display, as the birds' dive is
// toggled. Reared, the snake stops; A and D turn the raised part to face (to the block's `turn` either way, then the
// body creeps round); W creeps forward still reared (a king cobra advances with its head up); Shift W, a coil, a
// strike or the key again lowers it.
// (the press is taken from the key's own event, not from the keys held at the frame: a quick tap between two slow frames
// would be missed)
let pressed = null;
if (typeof addEventListener === 'function') addEventListener('keydown', e => {
  const t = e.target, typing = typeof HTMLElement !== 'undefined' && t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName));
  if (e.repeat || typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'KeyQ' || e.code === 'Digit1') pressed = e.code;
});
export function keyDown(g) {
  const sn = g.sn, key = pressed; pressed = null;
  const edge = key === 'KeyQ' || (key === 'Digit1' && !g.combat?.target?.()) || !!sn.hoodAsk; sn.hoodAsk = false;
  return edge;
}
export function ask(g) { if (g.sn) g.sn.hoodAsk = true; }   // the action bar's slot pressed (abilities.js): as the key
// ---- the AI (animals.js snUpdate) ---------------------------------------------------------------------------
// One step of a hooded AI snake's display. a: the animal; T: its threat (animals.js threat: the player or a hunter it has
// noticed, T.n how far it notices it); near: metres to it; danger: animals.js's own flight test; L: its length; fleeD:
// its flight distance; S: the states { BASK, CRAWL, ALERT, FLEE, HIDE }. Returns 'flee' when the display gives way (the
// caller sends it to its cover), 'hold' while it displays (the caller does nothing else with it), or null (no display:
// the caller's own rules stand). Sets a.state, a.hoodT (the display's target, sent as e3), a.fl (the facing, on the
// flick's channel) and turns a.yaw when the threat is past what the raised part can face.
export function aiStep(A, a, H, dt, T, near, danger, L, fleeD, S) {
  const r = a.rng, dispD = AI.at * fleeD, mass = A.massOf(a);
  // a reason: the noticed threat within the display's distance, or a large animal close by (looked for now and then)
  a.bigT = (a.bigT || 0) - dt;
  if (a.bigT <= 0) { a.bigT = AI.scanS; a.big = bigNear(A, a, dispD, mass); }
  let tx = T.x, tz = T.z, d = near, reason = T.n > 0 && near < Math.min(dispD, T.n);
  if (a.big && !(reason && near <= Math.hypot(a.big.x - a.x, a.big.z - a.z))) { tx = a.big.x; tz = a.big.z; d = Math.hypot(tx - a.x, tz - a.z); reason = d < dispD; }
  if (a.state !== SN_DISPLAY) {
    const lying = a.state === S.BASK || a.state === S.ALERT || (a.state === S.CRAWL && !a.toCover);
    if (!reason || !lying || (a.dispAgain || 0) > A.time) { a.hoodT = 0; return null; }
    a.state = SN_DISPLAY; a.t = AI.hold[0] + r() * (AI.hold[1] - AI.hold[0]); a.calm = 0; a.strikeT = 0; a.struck = false; a.coil = 0;
  }
  // displaying: reared and spread, the raised part turned to the threat (the body turning under it past what it can face)
  const hx = a.x + Math.sin(a.yaw) * (0.5 - H.rear) * L, hz = a.z + Math.cos(a.yaw) * (0.5 - H.rear) * L;
  const want = wrap(Math.atan2(tx - hx, tz - hz) - a.yaw), over = Math.abs(want) - 0.85 * H.turn;
  if (over > 0) a.yaw += Math.sign(want) * Math.min(over, 0.8 * dt);
  a.fl = clamp(want / H.turn, -1, 1);
  a.hoodT = 1;
  a.calm = reason || d < AI.away * dispD ? 0 : a.calm + dt;
  if (a.strikeT > 0) {   // the mock strike: thrown forward and back, then it goes
    a.strikeT -= dt; a.hoodT = STRIKE_DIP;
    if (a.strikeT <= 0) { a.hoodT = 0; a.dispAgain = A.time + AI.again; return 'flee'; }
    return 'hold';
  }
  if (reason && d < AI.strike * L + 0.3 && !a.struck) { a.struck = true; a.strikeT = AI.strikeS; return 'hold'; }
  if (a.calm > AI.calm) { a.state = S.ALERT; a.t = 3 + r() * 4; a.hoodT = 0; a.dispAgain = A.time + AI.again * 0.5; return null; }   // the threat gone: down, still watching
  if (a.t <= 0) { a.hoodT = 0; a.dispAgain = A.time + AI.again; return reason ? 'flee' : null; }   // held long enough and it is still there: it gives way
  return 'hold';
}

export function toggle(g, on = !g.sn.hoodOn) {
  const sn = g.sn; if (!hoodOf(g.body?.model)) return false;
  sn.hoodOn = !!on; if (!on) sn.faceT = 0;
  return true;
}
