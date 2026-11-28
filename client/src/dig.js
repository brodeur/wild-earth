import * as THREE from 'three';
import { uniforms as atmo } from './atmosphere.js';
import { groundUniforms } from './terrain.js';
import { GLOW_COL } from './forage.js';
import { Carve, holeCut } from './digCarve.js';
import { Roots } from './digRoots.js';
import { Dens } from './digDen.js';
import { idSeed, roomShape, roomDist, roomWall, roomFloor, roomCeil, roomBox } from './digRoom.js';

// Dig: a game for the vole and the coyote (Aaron, 2026-11-02: "a new game for voles and coyotes. Dig! Voles may dig
// tunnels at a rate of .5"/s. They can create tunnel systems, big chambers etc. coyotes may dig down at a rate of .5"/s
// if where they dig intersects with a tunnel they are able to see the tunnel along with a bright glow from the tunnel
// side containing voles"). docs/game-dig.md.
//
// The model. A tile's tunnels are a graph: nodes (a point on a tunnel's centreline with the tube's radius there; a hole
// where it meets the surface; a chamber where the radius has grown) and segments between them, kept per tile in
// `world` and changed only through applyEvent(world, e) with the events below, as the acorn game's world is, so the
// shared-world socket can carry the same events later. A pit is the coyote's: a bowl at its paws, deepened while it
// digs; a tunnel its bottom meets is opened. The world is saved to localStorage (`wild-earth:dig:<tile>`) at most every
// SAVE_S s while it changes and on pagehide.
//
// Drawing (2026-11-04, Aaron: "is there a way instead to "remove" from a polygon?"): the soil is a solid and digging
// removes it. Every segment, room, hole and pit is a primitive of the carved air; the soil's surface is meshed from
// that field in sparse chunks (digCarve.js, digMesh.js, a Web Worker), so loops, crossings, chambers joined from two
// sides and pits breaking into tunnels are one watertight surface, and a hole's mouth is the ground and its spoil
// running down into the tunnel's wall. Drawn in the dirt material (the soil colour from the tile's soils layer,
// stones by its rock fragments; lit inside only by the light down the nearest holes and pits; the scent glow along an
// opened system). The terrain is not edited: its shader discards a disc just inside each of the eight nearest
// openings' patches (groundUniforms.digCuts), under the spoil.
//
// Controls. The vole (groundControl.js, mode 'tunnel'): Q held, or E held with nothing to eat under the nose, digs
// from the nose at RATE m/s the way the orbit camera looks (aimPitch: the camera swung up over the body digs down, to
// near straight down; swung low digs up; the camera's heading steers; see DOWN_MAX; from the surface it starts at
// START_PITCH or steeper until it is under; ↑ / ↓ with the key held turn it up or down: see KEY_DRAG), turning as it
// turns (A / D or the camera); a dig that brings the face within
// CHAMBER_NEAR of another node of the system joins them and widens the nodes round into a chamber (up to R_CHAMBER);
// a face that reaches the surface breaks out as a hole. W walks the tunnel along its centreline (the branch nearest
// the way it faces at a junction), S backs, W at a hole with no tunnel ahead climbs out; a vole on the surface walking
// onto a hole goes down. The coyote: Q held, or E held over ground with no prey in reach, digs a pit at its paws at
// the same rate (the mousing dig's paw strikes), a tunnel it meets opens: the voles in it flee down the other branches
// and the tunnel glows toward where they are (GLOW_COL, brightest at a vole, dimming with distance along the tunnel).
// AI voles (animals.js voUpdate, state VL_TUN) run for a hole within HOLE_SEEK m when alarmed, go down to the far end
// or a chamber, and come up after HIDE_S s; a system holds SYS_CAP of them. AI coyotes dig over a vole they smell.
// The rabbits (Aaron, 2026-11-03: "Rabbits should also be able to dig holes for themselves"; DIGGERS): the brush rabbit
// digs a short burrow of its own radius ending in a nest chamber, the jackrabbit scrapes a shallow form (a pit of kind
// 'form'); the player's with the dig key, the AI's on the AI host as they settle for the day.
//
// The underground view (Aaron, 2026-11-03: "the camera should stay where it is but the ground/outside should become
// semi-transparent, and the hole becomes visible as a glowing channel that the animal is in"): with the player's body
// underground the chase camera stays above, and after the world's draw a second pass (xray) dims the outside toward the
// soil, clears the depth and draws, on layer XR, the player's own body, a soft glow at every other animal underground,
// and the tunnels within XR_R m as a glowing channel (the same buffers as the dirt, a cheap rim-lit shader).
//
// A chamber (Aaron, 2026-11-27: "more like a chamber I can walk around. So it should be an oblate shape, and have
// irregular sides"; digRoom.js): every room node is carved wide and low on a level floor, its walls and roof lumpy by
// its id (roomOf: the shape from the node, its id and the bore of the tunnels into it; no event changed). In a finished
// room the player's body is off the graph: it walks the floor in two dimensions, stopped by the walls (freeStep), and a
// doorway (where any segment's centreline crosses the room's surface: doorsOf) puts it back on that tunnel when it
// walks into it facing along the tunnel. The dig key in a room starts a tunnel where the body stands (digFree). The AI's
// animals keep to the graph.
//
// window.__weDig: `mult` multiplies the dig rate (verification), `world`, `reset()`, `stats` (update ms).

const TAU = Math.PI * 2;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);

// The pace (Aaron, 2026-11-04: "lets increase the dig speed of all animals, and make it continuous rather than chunks"):
// every digger at DIG_SPEED times the first pace, half an inch a second; the vole now 5 cm/s (20 s a metre), the brush
// rabbit 10, the coyote's pit 5 cm deeper a second, the jackrabbit's form 3.2. The face is drawn where it is, not where
// the last 2 cm step left it (digFrom: faceAhead).
export const DIG_SPEED = 4;
export const RATE = 0.0127 * DIG_SPEED;     // m/s
export const R_TUBE = 0.03, R_CHAMBER = 0.10, CHAMBER_NEAR = 0.13, WIDEN_STEP = 0.025;
const R_MAX = R_CHAMBER;
const JOIN_PATH = 0.3, R_TURN = 0.07;   // m along the tunnel within which a node is the face's own last stretch, not a place to join; the tightest curve a digging vole makes (a chamber is dug round one)
// The aim (Aaron, 2026-11-05: "make the orbit controls work for digging - so that it's easy to dig down"): the player's
// dig goes the way the orbit camera looks. The drag's orbit pitch (flight.js orbitPitch) is the dig's slope: the camera
// swung up over the body (looking down) digs down, to DOWN_MAX at AIM_DOWN rad of orbit, swung low (looking up) digs
// up, to UP_MAX at the orbit's lowest (AIM_UP); within AIM_DZ of the set-up it digs level, as before. Underground the
// orbit's pitch is held (groundControl updateCamera), so a steep dig stays steep while the keys walk and dig. The
// drag's orbit yaw steers: while digging, the body turns toward the camera's heading (when the camera is within
// STEER_MAX of behind it) as fast as the face can carry the curve, and the orbit gives up what the body turns, so the
// view stays still. The face's slope turns at the same rate (D.pitch, aimed by digFrom). A dig nearing the digger's
// depthMax levels off within 2.5 radii of it (digDir).
// The arrows (Aaron, 2026-11-06: "While digging, the purpose of the arrow keys changes upArrow begins to dig up,
// downarrow begins to dig down"): with the dig key held, ↑ turns the face's slope up and ↓ down, from the slope the face
// has, as fast as the face can carry the curve, to UP_MAX or DOWN_MAX; let go, the slope holds (keyAim). The camera's
// aim yields to the keys: once an arrow has set the slope, the orbit's pitch no longer moves it until a drag swings the
// camera KEY_DRAG rad up or down, which hands the aim back to the camera; leaving the tunnel or a new dig from the
// surface clears it. While the dig key is held the arrows do nothing else (groundControl input: not the walk).
const DOWN_MAX = 1.45, UP_MAX = 1.0, AIM_DZ = 0.04, AIM_DOWN = 0.9, AIM_UP = 0.45, STEER_MAX = 1.75, KEY_DRAG = 0.08;
const START_PITCH = -0.55, STEP = 0.02, BEND = 0.2, SEG_MAX = 0.35;
const PIT_R0 = 0.1, PIT_RK = 0.45, PIT_MAX = 0.6, PIT_STEP = 0.01, PAW_AHEAD = 1.1;   // PAW_AHEAD: body half-lengths ahead of the centre
const COLLAR_UP = 0.45;    // where the light down a hole comes from: radii over the ground
const SAVE_S = 2, GLOW_T = 0.25, GLOW_L = 1.0, VISIT_MS = 3600e3;   // glow falls by e per GLOW_L m along the tunnel from a vole
// Going down (Aaron, 2026-11-04: "if someone is running for cover, we want to make it easy to get into the hole"): a body
// moving toward a hole goes down once its front (centre to nose) is within ENTER_K of the hole's radii, then walks
// ENTER_WALK body half-lengths in on its own (any back key or the dig key takes over), eased from where it stood to the
// tunnel's floor over ENTER_BLEND s.
const ENTER_K = 1.75, ENTER_WALK = 3, ENTER_BLEND = 0.35;
// A chamber walked in (freeStep): the centreline this far inside a finished room's air takes the body off the graph;
// a doorway takes it back when its middle is as near it as the wall lets it stand and DOOR_K bores more (one overhead:
// its half-width and DOOR_K bores from under it), walking toward the doorway (within 60 degrees: DOOR_TO) and facing
// along the tunnel (aimDot over DOOR_COS: within 45 degrees). So a body walking round the floor along the wall passes
// a doorway (there its heading is across the tunnel's line), and one that turns into it goes in.
const FREE_IN = 0.012, DOOR_K = 0.75, DOOR_COS = 0.7, DOOR_TO = 0.5;
const BULB_S = 5, PILE_S = 8, PULL_S = 1.0;   // s: eating a bulb or corm out, eating a pulled plant's heap away, pulling a herb down (rootStep)
const HOLE_SEEK = 2.5, HIDE_S = [15, 40], SYS_CAP = 4, AI_WALK = 0.45, AI_FLEE = 1.0;
const AI_DIG_P = 0.004, AI_DIG_MAX = 2, AI_DIG_HOLES = 40, AI_FORMS = 30;   // a calm AI vole's chance per pause of starting a burrow (the AI host), at most two at once, and none past forty holes in the world
const MAX_S = 5000, MAX_N = 5000, MAX_P = 120;   // segments, nodes, pits (digworld.py N_MAX, S_MAX, P_MAX): carving has no per-slot buffers, so a group can build big
// Who digs what (docs/game-dig.md "The rabbits"). kind 'tunnel': a hole and a tunnel of radius r dug at `rate` m/s, no
// deeper than `depth`, a room at a dead end of radius `nest` (the rest key); fit: the narrowest tunnel the body goes down.
// kind 'form': a shallow scrape (a pit of kind 'form') of radius r and depth `depth`, scraped at `rate`. kind 'pit': the
// coyote's. The brush rabbit's burrow goes beyond the biology (it uses others' burrows and digs none: Chapman 1990; Aaron
// asked for it): a short one, 6.5 cm in radius (the body is about 10 cm wide), 20-30 cm down, an inch a second.
export const DIGGERS = {
  microtus_californicus: { kind: 'tunnel', r: R_TUBE, rate: RATE, depth: 0.5, fit: 0.025, crawl: [0.04, 0.058], den: { r: 0.16, depth: 0.28, s: 40 } },
  sylvilagus_bachmani: { kind: 'tunnel', r: 0.065, rate: 2 * RATE, depth: 0.32, nest: 0.11, fit: 0.055, crawl: [0.137, 0.137], den: { r: 0.3, depth: 0.42, s: 45 } },
  lepus_californicus: { kind: 'form', r: 0.15, r0: 0.08, depth: 0.07, rate: 0.008 * DIG_SPEED },
  canis_latrans: { kind: 'pit' },
};
const BURROW = DIGGERS.sylvilagus_bachmani, FORM = DIGGERS.lepus_californicus;
const XR = 5, XR_R = 10, XR_BLOBS = 24;   // the underground view: its layer, how far along the ground its channel is drawn (m), the glows of other animals underground
const CUTS = 8, LIGHTS = 8;
const SOIL = {   // the soil colour by the map unit's surface texture class (SSURGO, soils/classes.json), linear
  'silt loam': [0.33, 0.23, 0.13], loam: [0.34, 0.24, 0.14], 'clay loam': [0.36, 0.22, 0.13], clay: [0.38, 0.2, 0.12],
  'sandy loam': [0.42, 0.33, 0.2], sand: [0.48, 0.4, 0.26], 'gravelly loam': [0.36, 0.28, 0.18], 'silty clay loam': [0.35, 0.22, 0.13],
};
const SOIL_DEFAULT = [0.34, 0.24, 0.14];

// ---- the world and its events ---------------------------------------------------------------------
// The client's copy of a tile's tunnels (digworld.py holds the server's, in its shared shape: toShared/fromShared).
// node: { id, x, y, z, r, hole, sys, open, segs: [segId] } (y the centreline; a hole's y is one radius under the
// ground; sys the id of the hole the system began at); seg: { id, a, b }; pit: { id, x, z, y0, r, depth, hx, hz,
// open: [segId], k } (k 'form': a jackrabbit's scrape, else a coyote's pit). Ids are strings, `<tag>.<n>`: a tag of this page's and its own counter, so two players never make
// the same id (the server refuses one it already has). Every event is anonymous.
export const STEP_MAX = 0.6, ROOM_REACH = 0.45, PULL_MAX = 3000;
// a den (digDen.js; digworld.py the same): a room node planned off node `at`, its plan in node.den { ax, ay, az, ar (where
// it starts: at's place and bore), x, y, z, r (its centre and radius), k (dug, 0..1, only rising) }; the node stands at
// the plan's k (denPlace), so the cavity grows out of the tunnel toward its centre as it is dug
export const DEN_R_MIN = 0.08, DEN_R_MAX = 0.4, DEN_REACH = 0.7, DEN_MAX = 200, DEN_AT = 0.05;
export function denPlace(n) { const D = n.den, k = D.k; n.x = D.ax + (D.x - D.ax) * k; n.y = D.ay + (D.y - D.ay) * k; n.z = D.az + (D.z - D.az) * k; n.r = D.ar + (D.r - D.ar) * k; n.gy = undefined; return n; }   // m: the longest step a dig event may make from its node (digworld.py STEP_MAX)
export function newWorld(tile) { return { v: 1, tile, nodes: [], segs: [], pits: [], byId: new Map(), pulls: new Map() }; }
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
// (the world's `ver` counts its applied events: what is worked out from the graph is kept until it changes)
export function applyEvent(w, e) { const ok = applyEvent0(w, e); if (ok) w.ver = (w.ver || 0) + 1; return ok; }
function applyEvent0(w, e) {
  const get = id => w.byId.get(id), taken = id => w.byId.has(id);
  switch (e.type) {
    case 'hole': {   // a tunnel's first node, at the surface (y one radius under the ground there); its own system
      if (taken(e.id)) return false;
      const n = { id: e.id, x: e.x, y: e.y, z: e.z, r: e.r ?? R_TUBE, hole: true, sys: e.id, open: false, segs: [], i: w.nodes.length };
      w.nodes.push(n); w.byId.set(n.id, n); return true;
    }
    case 'dig': {   // a new node joined to `from` by a new segment (the face advancing)
      const a = get(e.from); if (!a || !a.segs || taken(e.id) || taken(e.seg) || e.id === e.seg || d3(a, e) > STEP_MAX) return false;
      const n = { id: e.id, x: e.x, y: e.y, z: e.z, r: e.r ?? Math.min(a.r, R_TUBE), hole: false, sys: a.sys, open: false, segs: [], i: w.nodes.length };
      const s = { id: e.seg, a: a.id, b: n.id, i: w.segs.length };
      w.nodes.push(n); w.segs.push(s); w.byId.set(n.id, n); w.byId.set(s.id, s); a.segs.push(s.id); n.segs.push(s.id);
      return true;
    }
    case 'grow': {   // the face advancing without a new node: a leaf node moves
      const n = get(e.id); if (!n || !n.segs || n.segs.length !== 1 || n.hole || n.room) return false;
      const s = get(n.segs[0]), o = get(s.a === n.id ? s.b : s.a); if (d3(o, e) > STEP_MAX) return false;
      n.x = e.x; n.y = e.y; n.z = e.z; n.gy = undefined; return true;
    }
    case 'join': {   // a new segment between two existing nodes (a loop closes; the systems merge)
      const a = get(e.a), b = get(e.b); if (!a?.segs || !b?.segs || a === b || taken(e.seg) || d3(a, b) > STEP_MAX) return false;
      for (const id of a.segs) { const s = get(id); if (s.a === b.id || s.b === b.id) return false; }
      const s = { id: e.seg, a: a.id, b: b.id, i: w.segs.length }; w.segs.push(s); w.byId.set(s.id, s); a.segs.push(s.id); b.segs.push(s.id);
      if (a.sys !== b.sys) { const from = b.sys; for (const n of w.nodes) if (n.sys === from) n.sys = a.sys; }
      return true;
    }
    case 'widen': {   // nodes grown toward a chamber
      let ok = false; for (const id of e.ids) { const n = get(id); if (!n?.segs || n.den) continue; const r = Math.min(R_MAX, Math.max(n.r, e.r)); if (r !== n.r) { n.r = r; ok = true; } }
      return ok;
    }
    case 'room': {   // a chamber: one node (a sphere of radius r) in place of the nodes round it (digworld.py, the same rule)
      if (taken(e.id)) return false;
      const ab = e.absorb.map(get); if (ab.some(n => !n?.segs || n.hole || n.den)) return false;   // (a den is never absorbed)
      const sys = ab[0].sys; if (ab.some(n => n.sys !== sys || d3(n, e) > ROOM_REACH)) return false;
      const gone = new Set(e.absorb), room = { id: e.id, x: e.x, y: e.y, z: e.z, r: e.r, hole: false, sys, open: ab.some(n => n.open), segs: [], room: true, i: 0 };
      const ids = [...new Set(ab.flatMap(n => n.segs))].sort(), dropped = new Set(), outside = new Set();
      for (const sid of ids) {
        const sg = get(sid); if (gone.has(sg.a) && gone.has(sg.b)) { dropped.add(sid); continue; }
        const other = gone.has(sg.a) ? sg.b : sg.a; if (outside.has(other)) { dropped.add(sid); continue; }
        outside.add(other); sg.a = room.id; sg.b = other; room.segs.push(sid);
      }
      w.nodes = w.nodes.filter(n => !gone.has(n.id)); w.nodes.push(room); w.byId.set(room.id, room);
      for (const id of gone) w.byId.delete(id);
      w.segs = w.segs.filter(sg => !dropped.has(sg.id)); for (const id of dropped) w.byId.delete(id);
      for (const n of w.nodes) if (n !== room) n.segs = n.segs.filter(id => !dropped.has(id));
      for (const p of w.pits) p.open = p.open.filter(id => !dropped.has(id));
      reindex(w); return true;
    }
    case 'surface': {   // the face broke out: the node is a hole
      const n = get(e.id); if (!n?.segs || n.hole) return false;
      n.hole = true; n.y = e.y; return true;
    }
    case 'pit': {   // a pit made or deepened
      let p = get(e.id);
      if (!p) { p = { id: e.id, x: e.x, z: e.z, y0: e.y0, r: e.r, depth: e.depth, hx: e.hx, hz: e.hz, open: [], pit: true, k: e.k === 'form' ? 'form' : undefined, i: w.pits.length }; w.pits.push(p); w.byId.set(p.id, p); return true; }
      if (!p.pit || (e.depth <= p.depth && e.r <= p.r)) return false;
      p.depth = Math.max(p.depth, e.depth); p.r = Math.max(p.r, e.r); return true;
    }
    case 'open': {   // the pit's bottom met these segments: the tunnel is open to the sky there
      const p = get(e.pit); if (!p?.pit) return false;
      let ok = false;
      for (const id of e.segs) { const s = get(id); if (!s || s.segs || s.pit || p.open.includes(id)) continue; p.open.push(id); get(s.a).open = get(s.b).open = true; ok = true; }
      return ok;
    }
    case 'pull': {   // a plant pulled down from below (digRoots.js): gone from the surface for the tile and season, food below
      const u = w.pulls.get(e.id), left = clamp(e.left ?? 1, 0, 1);
      if (!u) { if (w.pulls.size >= PULL_MAX) return false; w.pulls.set(e.id, { id: e.id, x: e.x, y: e.y, z: e.z, sp: e.sp, left }); return true; }
      if (left >= u.left) return false;
      u.left = left; return true;
    }
    case 'den': {   // a den planned off node `at` (digDen.js): a room node where `at` stands, grown toward its centre as it is dug
      const a = get(e.at); if (!a?.segs || (a.den && a.den.k < 1) || taken(e.id) || taken(e.seg) || e.id === e.seg) return false;
      if (!(e.r >= DEN_R_MIN && e.r <= DEN_R_MAX) || Math.hypot(a.x - e.ax, a.y - e.ay, a.z - e.az) > DEN_AT || Math.hypot(e.x - e.ax, e.y - e.ay, e.z - e.az) > DEN_REACH) return false;
      let dens = 0; for (const o of w.nodes) if (o.den) dens++; if (dens >= DEN_MAX) return false;
      const n = denPlace({ id: e.id, x: 0, y: 0, z: 0, r: 0, hole: false, sys: a.sys, open: false, segs: [], room: true, i: w.nodes.length,
        den: { ax: e.ax, ay: e.ay, az: e.az, ar: e.ar, x: e.x, y: e.y, z: e.z, r: e.r, k: 0 } });
      const s = { id: e.seg, a: a.id, b: n.id, i: w.segs.length };
      w.nodes.push(n); w.segs.push(s); w.byId.set(n.id, n); w.byId.set(s.id, s); a.segs.push(s.id); n.segs.push(s.id);
      return true;
    }
    case 'denk': {   // a den dug further (its progress only rises)
      const n = get(e.id), k = clamp(+e.k || 0, 0, 1); if (!n?.den || !(k > n.den.k)) return false;
      n.den.k = k; denPlace(n); return true;
    }
    case 'visit': return true;   // the server's clock of the last animal inside (the decay); nothing drawn changes
    case 'decay': {   // the server removed a system or a pit no animal entered for a week
      const gone = new Set([...(e.nodes || []), ...(e.segs || []), ...(e.pits || [])]); if (!gone.size) return false;
      w.nodes = w.nodes.filter(n => !gone.has(n.id)); w.segs = w.segs.filter(s => !gone.has(s.id)); w.pits = w.pits.filter(p => !gone.has(p.id));
      for (const id of gone) w.byId.delete(id);
      for (const n of w.nodes) n.segs = n.segs.filter(id => !gone.has(id));
      for (const p of w.pits) p.open = p.open.filter(id => !gone.has(id));
      reindex(w); return true;
    }
  }
  return false;
}
// the server's shape (digworld.py) and back: the welcome, the offline copy in localStorage, a clone
export function toShared(w) {
  const nodes = {}, segs = {}, pits = {};
  for (const n of w.nodes) { const D = n.den; nodes[n.id] = { x: n.x, y: n.y, z: n.z, r: n.r, h: n.hole ? 1 : 0, sys: n.sys, o: n.open ? 1 : 0, ...(n.room ? { k: 1 } : {}), ...(D ? { dn: [D.ax, D.ay, D.az, D.ar, D.x, D.y, D.z, D.r, D.k] } : {}) }; }
  for (const s of w.segs) segs[s.id] = [s.a, s.b];
  for (const p of w.pits) pits[p.id] = { x: p.x, z: p.z, y0: p.y0, r: p.r, d: p.depth, hx: p.hx, hz: p.hz, o: [...p.open], ...(p.k ? { k: p.k } : {}) };
  const pulls = {}; for (const u of w.pulls.values()) pulls[u.id] = { x: u.x, y: u.y, z: u.z, sp: u.sp, l: u.left };
  return { v: 1, nodes, segs, pits, pulls };
}
export function fromShared(tile, d) {
  const w = newWorld(tile); if (!d) return w;
  for (const [id, n] of Object.entries(d.nodes || {})) {
    const o = { id, x: n.x, y: n.y, z: n.z, r: n.r, hole: !!n.h, sys: n.sys, open: !!n.o, segs: [], ...(n.k ? { room: true } : {}) };
    if (Array.isArray(n.dn) && n.dn.length === 9) { const [ax, ay, az, ar, x, y, z, r, k] = n.dn; o.den = { ax, ay, az, ar, x, y, z, r, k }; denPlace(o); }
    w.nodes.push(o); w.byId.set(id, o);
  }
  for (const [id, [a, b]] of Object.entries(d.segs || {})) { const A = w.byId.get(a), B = w.byId.get(b); if (!A || !B) continue; const s = { id, a, b }; w.segs.push(s); w.byId.set(id, s); A.segs.push(id); B.segs.push(id); }
  for (const [id, u] of Object.entries(d.pulls || {})) w.pulls.set(id, { id, x: u.x, y: u.y, z: u.z, sp: u.sp, left: u.l });
  for (const [id, p] of Object.entries(d.pits || {})) { const o = { id, x: p.x, z: p.z, y0: p.y0, r: p.r, depth: p.d, hx: p.hx, hz: p.hz, open: (p.o || []).filter(s => w.byId.has(s)), pit: true, k: p.k === 'form' ? 'form' : undefined }; w.pits.push(o); w.byId.set(id, o); }
  return reindex(w);
}
function reindex(w) { w.nodes.forEach((n, i) => { n.i = i; }); w.segs.forEach((s, i) => { s.i = i; }); w.pits.forEach((p, i) => { p.i = i; }); return w; }

// ---- a room's shape (digRoom.js) ---------------------------------------------------------------------
// The rooms joined to room n through rooms only (a den off a den), n first; and the widest bore of the tunnels into
// any of them: what the room's height and floor are set by (a room knows no species: the tunnels into it do).
export function roomCluster(w, n) {
  const out = [n], seen = new Set([n.id]);
  for (let q = 0; q < out.length && out.length < 64; q++) for (const sid of out[q].segs) { const s = w.byId.get(sid), o = s && w.byId.get(s.a === out[q].id ? s.b : s.a); if (o?.room && !seen.has(o.id)) { seen.add(o.id); out.push(o); } }
  return out;
}
export function roomBore(w, n) {
  let bore = 0;
  for (const m of roomCluster(w, n)) for (const sid of m.segs) { const s = w.byId.get(sid), o = s && w.byId.get(s.a === m.id ? s.b : s.a); if (o && !o.room && o.r > bore) bore = o.r; }
  return bore || Math.min(R_TUBE, n.r);
}
const fr = Math.fround, r4 = v => Math.round(v * 1e4) / 1e4;
// how far a room's wall leans in from its widest ring (a third of the way up) down to the floor: the floor's edge is at
// 0.866 of the footprint (digRoom.js), less the rounded corner
const wallLean = S => 0.134 * S.r + 0.3 * S.kf;
const RING = Array.from({ length: 16 }, (_, i) => (i % 2 ? Math.sin : Math.cos)((i >> 1) * Math.PI / 4));   // eight points round a body's footprint (cos, sin)
// the shape of room n as every page works it out: from its id, its place and radius (a den's as dug so far, its lumps
// sized by its plan) and that bore, rounded as the mesher's primitives are (Float32), kept on the node until the world changes
export function roomOf(w, n) {
  if (n._S && n._Sv === (w.ver || 0)) return n._S;
  const bore = roomBore(w, n), rN = n.den ? n.den.r : n.r, K = n._Sk;
  if (!K || K[0] !== n.x || K[1] !== n.y || K[2] !== n.z || K[3] !== n.r || K[4] !== bore || K[5] !== rN) {
    n._Sk = [n.x, n.y, n.z, n.r, bore, rN];
    n._S = roomShape(n._seed ??= idSeed(n.id), fr(n.x), fr(n.y), fr(n.z), fr(n.r), fr(bore), fr(rN));
  }
  n._Sv = w.ver || 0;
  return n._S;
}

// The dig channel of the game socket (server.py GameWorld, the hello `t: 'dig'`): one per page while a world is up,
// whatever the body and whether or not the acorn game runs. As net.js does for the acorn game: `confirmed` is the
// server's world as of the last dseq, the game's `world` that plus this page's events not yet answered (the
// prediction drawn); a reject, or a remote event that does not apply to the prediction, rebuilds it. With no game
// endpoint (a static host, ?net=0) the world is this browser's alone, kept in localStorage per tile and season.
const RETRY_MAX = 30000;
export class DigNet {
  constructor(game) {
    this.game = game; const q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
    this.forcedOff = q.get('net') === '0'; this.mode = this.forcedOff ? 'offline' : 'probing';
    this.want = null; this.ws = null; this.connected = false; this.host = true; this.n = 1; this.dseq = 0;
    this.confirmed = null; this.pending = []; this.c = 0; this.retry = 0; this.timer = null; this.needRebuild = false;
    this.stats = { sent: 0, accepted: 0, rejected: 0, remote: 0, rebuilds: 0, reconnects: 0 };
    this.also = [];   // other riders on this socket (carrion.js: the carcasses' `cev` events): each sees every message, the welcome first
  }
  get live() { return this.mode === 'online' && !!this.want; }
  send(obj) { if (this.ws && this.connected) this.ws.send(JSON.stringify(obj)); }   // a rider's own message
  async probe() {
    if (this.forcedOff) return (this.mode = 'offline');
    let mode = 'offline';
    try { const r = await fetch('/api/game', { cache: 'no-store' }); if (r.ok && (await r.json()).protocol === 1) mode = 'online'; } catch (e) { /* offline */ }
    return (this.mode = mode);
  }
  async join(tile, season) {
    this.leave(); this.want = { tile, season }; this.confirmed = null; this.pending = []; this.dseq = 0;
    const mode = await this.probe();
    if (this.want?.tile !== tile || this.want?.season !== season) return;
    if (mode === 'online') this.open(); else this.game.offline(tile, season);
  }
  leave() {
    clearTimeout(this.timer); this.want = null;
    if (this.ws) { const ws = this.ws; this.ws = null; ws.onclose = null; try { ws.close(); } catch (e) { /* closing */ } }
    this.connected = false; this.host = true;
  }
  open() {
    clearTimeout(this.timer);
    if (this.ws) { const old = this.ws; this.ws = null; old.onclose = null; try { old.close(); } catch (e) { /* closing */ } }
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/game/ws`); this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'dig', tile: this.want.tile, season: this.want.season, ...(this.pg ? { pg: this.pg } : {}) }));   // pg: the page's id, shared with its acorn and animals channels (main.js)
    ws.onmessage = m => { if (this.ws !== ws) return; let d; try { d = JSON.parse(m.data); } catch (e) { return; } this.on(d); };
    ws.onerror = () => {};
    ws.onclose = () => { if (this.ws !== ws) return; this.ws = null; this.connected = false; if (this.want) this.later(); };
  }
  later() {
    clearTimeout(this.timer);
    const d = Math.min(RETRY_MAX, 1000 * 2 ** this.retry) * (0.75 + Math.random() * 0.5); this.retry = Math.min(this.retry + 1, 6);
    this.timer = setTimeout(async () => { if (!this.want) return; this.stats.reconnects++; if ((await this.probe()) === 'online') this.open(); else if (this.want) this.later(); }, d);
  }
  event(e) {   // a locally applied event: to the server, held until it answers
    if (!this.live) return;
    const p = { c: ++this.c, e }; this.pending.push(p); if (this.pending.length > 400) this.pending.shift();
    this.stats.sent++; if (this.ws && this.connected) this.ws.send(JSON.stringify({ t: 'dev', c: p.c, e }));
  }
  on(d) {
    const G = this.game;
    if (d.t === 'dwelcome') { this.connected = true; this.host = !!d.host; }
    for (const f of this.also) f(d);
    if (d.t === 'dwelcome') {
      this.connected = true; this.retry = 0; this.host = !!d.host; this.n = d.n; this.dseq = d.dig.seq; this.idle = d.idle;
      this.confirmed = fromShared(G.tile.id, d.dig);
      for (const p of this.pending) this.ws.send(JSON.stringify({ t: 'dev', c: p.c, e: p.e }));   // still unanswered: the server decides
      this.rebuild(); return;
    }
    if (d.t === 'dhost') { this.host = !!d.host; this.n = d.n; return; }
    if (!this.confirmed) return;
    if (d.t === 'dev') {
      if (d.dseq !== this.dseq + 1) { this.stats.reconnects++; this.open(); return; }   // a gap: a fresh welcome
      this.dseq = d.dseq;
      applyEvent(this.confirmed, d.e);
      if (d.c !== undefined) { const i = this.pending.findIndex(p => p.c === d.c); if (i >= 0) this.pending.splice(i, 1); this.stats.accepted++; return; }   // already drawn when it was predicted
      this.stats.remote++;
      if (applyEvent(G.world, d.e)) G.drawEvent(d.e); else this.needRebuild = true;
    } else if (d.t === 'drej') {
      const i = this.pending.findIndex(p => p.c === d.c); if (i >= 0) this.pending.splice(i, 1);
      this.stats.rejected++; this.needRebuild = true;
    }
  }
  tick() { if (this.needRebuild && this.confirmed) this.rebuild(); }
  rebuild() {
    this.needRebuild = false; this.stats.rebuilds++;
    const w = fromShared(this.game.tile.id, toShared(this.confirmed));
    for (const p of this.pending) applyEvent(w, p.e);
    this.game.adopt(w);
  }
}

export class Dig {
  constructor({ tile, scene, camera, flight, ground, animals, squirrel, needs, season, forbs = null, veg = null, grass = null }) {
    Object.assign(this, { tile, scene, camera, flight, gc: ground, animals, sq: squirrel, needs, seasonNow: season, forbs });
    this.heights = animals.heights;
    this.mult = 1; this.stats = { ms: 0, max: 0 }; this.time = 0;
    this.tag = Math.random().toString(36).slice(2, 8); this.n = 0;   // this page's ids: <tag>.<n> (base 36)
    this.world = newWorld(tile.id); this.season = null; this.local = false;
    this.saveT = -1; this.dirty = false; this.visits = new Map(); this.seasonT = 0;
    this.tun = null;            // the player's vole in the tunnel: { a, b, t, prev }
    this.face = 0; this.digging = 0; this.pit = null;
    this.pd = { at: null, prev: null, yaw: 0, pitch: 0, face: 0, startDown: false };   // the player's vole's dig (digCore)
    this.HOLE_SEEK = HOLE_SEEK; this.AI_DIG_P = AI_DIG_P; this.BURROW = BURROW;   // animals.js reads them
    this.glowT = 0; this.glowOf = new Float32Array(MAX_N); this.dist = new Float32Array(MAX_N); this.heap = new Int32Array(MAX_N); this.parent = new Int32Array(MAX_N);
    this.soil = new THREE.Color(...SOIL_DEFAULT);
    this.build();
    this.roots = new Roots(this, { forbs, veg, grass });   // the roots hanging from the ceilings (digRoots.js)
    this.DIGGERS = DIGGERS; this.dens = new Dens(this);   // the player's dens: key 1 underground (digDen.js)
    this.eatT = 0; this.pullT = 0; this.rootNow = null;
    if (forbs) forbs.gone = { has: id => this.world.pulls.has(id) };   // a plant pulled down is not drawn on the surface
    this.net = new DigNet(this);
    this.onHide = () => this.save(); addEventListener('pagehide', this.onHide);
    this.soilFrom(tile);
    if (typeof window !== 'undefined') window.__weDig = this;
  }
  get key() { return `wild-earth:dig:${this.tile.id}/${this.season}`; }
  newId() { return `${this.tag}.${(this.n++).toString(36)}`; }
  // the season's world: the server's (DigNet) or, with no game endpoint, this browser's own
  join(season) {
    this.season = season; this.adopt(newWorld(this.tile.id)); this.local = false;
    this.net.join(this.tile.id, season);
  }
  offline(tile, season) {
    this.local = true; let w = null;
    try { const j = JSON.parse(localStorage.getItem(this.key) || 'null'); if (j?.v === 1) w = fromShared(tile, j); } catch (e) { /* private mode */ }
    this.adopt(w || newWorld(tile));
  }

  // ---- geometry -------------------------------------------------------------------------------------
  build() {
    this.u = {
      lights: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector4()) }, lightN: { value: 0 },
      nose: { value: new THREE.Vector4(0, -1e4, 0, 0.1) }, soil: { value: this.soil }, stones: { value: 0.2 }, glowCol: { value: GLOW_COL.clone() }, time: { value: 0 }, skyK: { value: 1 },
      sunDir: atmo.sunDir, sunLight: atmo.sunLight, ambientSky: atmo.ambientSky, ambientGround: atmo.ambientGround,
    };
    this.XR = XR; this.xu = { xrK: { value: 0 }, xrAt: { value: new THREE.Vector3(0, -1e4, 0) }, scr: { value: new THREE.Vector2() }, aspect: { value: 1 } };
    this.carve = new Carve(this);   // the soil's surface, carved (digCarve.js)
    // the scent trail over an opened system (a canid's nose): soft additive spots on the ground over its nodes and
    // segments, as bright as the tunnel's glow there (glowPass), drawn while the player is a coyote or a fox
    const TRAIL_N = this.TRAIL_N = 160, tg = new THREE.InstancedBufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); tg.setIndex([0, 1, 2, 0, 2, 3]);
    tg.setAttribute('aSpot', new THREE.InstancedBufferAttribute(new Float32Array(TRAIL_N * 4), 4).setUsage(THREE.DynamicDrawUsage));
    tg.instanceCount = 0;
    this.trail = new THREE.Mesh(tg, new THREE.ShaderMaterial({
      uniforms: { glowCol: this.u.glowCol, time: this.u.time },
      vertexShader: `attribute vec4 aSpot; varying vec2 vQ; varying float vG; uniform float time;
        void main(){ vQ = position.xy; vG = aSpot.w * (0.8 + 0.2 * sin(time * 3.0 + aSpot.x * 7.0));
          vec4 c = viewMatrix * vec4(aSpot.xyz, 1.0); float s = 0.1 + 0.12 * aSpot.w; c.xy += position.xy * s; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform vec3 glowCol; varying vec2 vQ; varying float vG;
        void main(){ float r = dot(vQ, vQ); if (r > 1.0) discard; gl_FragColor = vec4(glowCol * vG * (1.0 - r) * (1.0 - r) * 1.3, 1.0); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.trail.frustumCulled = false; this.trail.name = 'dig scent trail'; this.trail.renderOrder = 2; this.trail.visible = false; this.scene.add(this.trail);
    // the dirt thrown back: a pool of specks (DIRT_N) recycled from the nose or the paws
    const DIRT_N = this.DIRT_N = 48;
    this.specks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.6, 0), new THREE.MeshLambertMaterial({ color: new THREE.Color(0.25, 0.17, 0.1) }), DIRT_N);
    this.specks.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.specks.frustumCulled = false; this.specks.count = 0; this.specks.name = 'dig specks'; this.scene.add(this.specks);
    this.sp = new Float32Array(DIRT_N * 8); this.spN = 0;   // x y z vx vy vz life size
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._x = new THREE.Vector3();
    this.cuts = groundUniforms.digCuts.value;
    this.buildXray();
  }
  // The underground view's meshes, all on layer XR only (the world's draw never sees them; xray draws only them): the
  // fade over the outside (a full-screen quad, first: opaque list, no depth), the channel (the carved surface's regions
  // under digCarve's XRAY_FRAG, added: Carve makes them), the glows of the other animals underground (soft added discs). The player's own body joins
  // the layer while it is underground (update).
  buildXray() {
    this.xk = 0; this.xrMesh = null; this.xrList = []; this.xrLit = false;
    // every blend keeps the canvas's alpha as the world's draw left it (the page composites the canvas by it)
    const ADD = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
    // the outside dimmed toward the soil, more round the body (where the ground is looked through)
    this.fade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { xrK: this.xu.xrK, scr: this.xu.scr, aspect: this.xu.aspect, soil: { value: this.soil } },
      vertexShader: `varying vec2 vQ; void main(){ vQ = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform float xrK; uniform vec2 scr; uniform float aspect; uniform vec3 soil; varying vec2 vQ;
        void main(){ vec2 d = (vQ - scr) * vec2(aspect, 1.0); float f = exp(-dot(d, d) * 1.5);
          gl_FragColor = vec4(soil * 0.2, xrK * (0.5 + 0.3 * f)); }`,
      depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
    this.fade.frustumCulled = false; this.fade.layers.set(XR); this.fade.renderOrder = -100; this.fade.name = 'dig xray fade'; this.fade.visible = false; this.scene.add(this.fade);
    // the other animals underground: a warm glow each, the size of its tunnel
    const bg = new THREE.InstancedBufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); bg.setIndex([0, 1, 2, 0, 2, 3]);
    bg.setAttribute('aSpot', new THREE.InstancedBufferAttribute(new Float32Array(XR_BLOBS * 4), 4).setUsage(THREE.DynamicDrawUsage)); bg.instanceCount = 0;
    this.blobs = new THREE.Mesh(bg, new THREE.ShaderMaterial({
      uniforms: { xrK: this.xu.xrK, time: this.u.time },
      vertexShader: `attribute vec4 aSpot; varying vec2 vQ; varying float vP; uniform float time;
        void main(){ vQ = position.xy; vP = 0.85 + 0.15 * sin(time * 4.0 + aSpot.x * 13.0); vec4 c = viewMatrix * vec4(aSpot.xyz, 1.0); c.xy += position.xy * aSpot.w * 1.6; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform float xrK; varying vec2 vQ; varying float vP;
        void main(){ float r = dot(vQ, vQ); if (r > 1.0) discard; float c = (1.0 - r) * (1.0 - r); gl_FragColor = vec4(vec3(1.0, 0.85, 0.6) * (0.25 * c + 0.9 * c * c) * vP * xrK, 1.0); }`,
      transparent: true, ...ADD, depthWrite: false }));
    this.blobs.frustumCulled = false; this.blobs.layers.set(XR); this.blobs.renderOrder = 6; this.blobs.name = 'dig xray glows'; this.blobs.visible = false; this.scene.add(this.blobs);
  }
  // after the world's draw (main.js): the underground view's pass while it is on. The lights join layer XR once, so
  // the body is lit as in the first draw (spirit.js does the same for its layer 1).
  xray(renderer) {
    if (this.xk <= 0.002) return;
    const cam = this.camera, mask = cam.layers.mask, ac = renderer.autoClear;
    if (!this.xrLit) { this.scene.traverse(o => { if (o.isLight) o.layers.enable(XR); }); this.xrLit = true; }
    cam.updateMatrixWorld(); const v = this._x.copy(this.xu.xrAt.value).project(cam);
    this.xu.scr.value.set(clamp(v.x, -2, 2), clamp(v.y, -2, 2)); this.xu.aspect.value = cam.aspect;
    renderer.autoClear = false; renderer.clearDepth();
    cam.layers.set(XR); renderer.render(this.scene, cam);
    cam.layers.mask = mask; renderer.autoClear = ac;
  }
  // which animals underground get a glow (four times a second): any within XR_R m that is buried, in a tunnel or
  // digging (the AI host's, a mirror's streamed `buried`, another player's body underground)
  xrPass() {
    const L = this.xrList; L.length = 0; if (this.xk <= 0) return;
    const P = this.gc.flight.pos, A = this.animals;
    for (const a of A.list || []) {
      if (L.length >= XR_BLOBS) break;
      if (a.dead || a.culled || !(a.buried || a.tun || a.dig)) continue;
      const d2 = (a.x - P.x) ** 2 + (a.z - P.z) ** 2; if (d2 > XR_R * XR_R || d2 < 0.0025) continue;   // (not the player's own body)
      L.push(a);
    }
  }
  xrBlobs() {
    const G = this.blobs.geometry, S = G.attributes.aSpot.array, L = this.xrList; let k = 0;
    for (const a of L) {
      const sp = DIGGERS[this.animals.codeOf?.(a)], r = Math.max(0.03, (sp?.fit || 0.04) * 1.2);
      S[k * 4] = a.x; S[k * 4 + 1] = a.y + r * 0.6; S[k * 4 + 2] = a.z; S[k * 4 + 3] = r; k++;
    }
    if (k || G.instanceCount) { G.instanceCount = k; G.attributes.aSpot.needsUpdate = true; }
    this.blobs.visible = k > 0 && this.xk > 0;
  }
  // the soil under the tile's origin cell for now: the map unit under the first hole (or the player) names the texture
  // class in soils/classes.json; its rock fragments set the stones
  async soilFrom(tile) {
    const g = tile.soils; if (!g) return;
    try {
      const r = await fetch(`../tiles/${tile.id}/soils/classes.json`); if (!r.ok) return;
      this.soilClasses = (await r.json()).mapunits || null;
    } catch (e) { this.soilClasses = null; }
    this.soilAt(this.flight.pos.x, -this.flight.pos.z);
  }
  soilAt(x, north) {
    const g = this.tile.soils; if (!g) return;
    const [i, j] = g.cellOf(x, north), idx = g.channel(i, j, 0), frag = g.channel(i, j, 1);
    const u = this.soilClasses?.[idx], c = SOIL[u?.texture_class] || SOIL_DEFAULT;
    this.soil.setRGB(c[0], c[1], c[2]); this.u.stones.value = clamp(frag / 100, 0.03, 0.7);
  }
  // ---- events ---------------------------------------------------------------------------------------
  // Every change: applied to the prediction, drawn, sent (online) or saved (offline). ai: the AI's digging, sent only
  // by the AI host (the first page on the world's dig channel; offline, this page).
  dispatch(e, ai = false) {
    if (ai && !this.net.host && !this.local) return false;
    if (e.type === 'room') { e.x = r4(e.x); e.y = r4(e.y); e.z = r4(e.z); e.r = r4(e.r); }   // as the server keeps them (a tenth of a millimetre): the page that made a room shapes it as every other page does
    if (!applyEvent(this.world, e)) return false;
    this.drawEvent(e);
    if (this.local) { this.dirty = true; if (this.saveT < 0) this.saveT = SAVE_S; }
    else this.net.event(ai ? { ...e, ai: true } : e);
    return true;
  }
  // what an applied event changes on screen: the carve's primitives at what changed (digCarve.js meshes their chunks again)
  drawEvent(e) {
    const C = this.carve;
    switch (e.type) {
      case 'hole': case 'grow': case 'surface': C.touchNode(e.id); break;
      case 'dig': C.touchNode(e.from); C.touchNode(e.id); this.retouch(e.from); break;
      case 'join': C.touchNode(e.a); C.touchNode(e.b); this.retouch(e.a, e.b); break;
      case 'widen': for (const id of e.ids) { C.touchNode(id); const n = this.node(id); if (n?.segs) for (const sid of n.segs) this.retouch(this.otherEnd(sid, n)); } break;
      case 'pit': C.touchPit(e.id); break;
      case 'open': { this.glowT = 0; const s0 = this.node(e.segs[0]); if (s0?.a) { this.flee(this.node(s0.a).sys, this.node(s0.a)); this.dens?.opened(this.node(s0.a).sys); } break; }   // the voles of that system run
      case 'room': this.remap(e); C.syncAll(); this.checkTun(); break;
      case 'decay': C.syncAll(); this.checkTun(); break;
      case 'pull': this.forbs?.forget(e.id); break;
      case 'den': C.touchNode(e.at); C.touchNode(e.id); this.retouch(e.at); this.roots.dirty = true; break;
      case 'denk': C.touchNode(e.id); this.roots.dirty = true; break;
    }
    if (e.type !== 'visit' && e.type !== 'open' && this.roots) this.roots.dirty = true;
  }
  // a tunnel newly into a room can change the bore its cluster's rooms are shaped by: their primitives made again
  // (nothing is meshed again where the shape is the same)
  retouch(...ids) { for (const id of ids) { const n = this.node(id); if (!n?.room) continue; for (const m of roomCluster(this.world, n)) this.carve.touchNode(m.id); } }
  // a whole new world (a welcome, a rebuild, a season): every primitive set again
  adopt(w) {
    this.world = w; this.ahead = null; this.glowOf.fill(0); this.carve.syncAll(); this.checkTun();
    if (this.roots) this.roots.dirty = true;
    if (this.forbs) { this.forbs.cache.clear(); this.forbs.last = null; }   // the season's pulled plants off the surface
  }
  // a room absorbed nodes: whoever was on one is in the room now (the player's vole, the AI's walkers and diggers)
  remap(e) {
    const gone = new Set(e.absorb), to = id => (gone.has(id) ? e.id : id), T = this.tun;
    if (T && (gone.has(T.a) || gone.has(T.b))) Object.assign(T, { a: e.id, b: e.id, t: 1, prev: null });   // in place: a tunnelStep under way holds it
    if (this.pd && gone.has(this.pd.at)) { this.pd.at = e.id; this.pd.prev = null; }
    for (const a of this.aiIn) {
      if (a.tun) { const p = a.tun.path.map(to).filter((id, k, arr) => k === 0 || id !== arr[k - 1]); a.tun.i = Math.min(a.tun.i, p.length - 1); a.tun.path = p; a.tun.t = 0; }
      if (a.dig) { a.dig.D.at = to(a.dig.D.at); if (a.dig.D.prev && gone.has(a.dig.D.prev)) a.dig.D.prev = null; }
    }
  }
  // the player's vole underground in a system that is gone (decayed, or rolled back): back up on the surface
  checkTun() {
    const T = this.tun; if (!T || (this.world.byId.has(T.a) && this.world.byId.has(T.b))) return;
    const gc = this.gc, P = gc.flight.pos; this.tun = null; gc.mode = 'ground'; P.y = this.groundY(P.x, P.z); gc.camSettled = false; gc.last.copy(P);
  }
  save() {
    if (!this.local || !this.dirty || !this.season) return;
    try { localStorage.setItem(this.key, JSON.stringify(toShared(this.world))); this.dirty = false; } catch (e) { /* private mode or full */ }
    this.saveT = -1;
  }
  // an animal inside a system or a pit: the server's clock for the decay, at most once an hour per place
  visit(key, isPit, ai = false) {
    const now = Date.now(), last = this.visits.get(key) || 0; if (now - last < VISIT_MS) return;
    this.visits.set(key, now); if (this.local) return;
    if (ai && !this.net.host) return;
    this.net.event(isPit ? { type: 'visit', pit: key, ...(ai ? { ai: true } : {}) } : { type: 'visit', sys: key, ...(ai ? { ai: true } : {}) });
  }
  // ---- geometry of the ground --------------------------------------------------------------------------
  groundY(x, z) { const F = this.sq.footing(x, z, this.heights.atXZ(x, z) + 2); return F.surf !== null ? F.bed : F.y; }
  node(id) { return this.world.byId.get(id); }
  nearestNode(x, y, z, R, skip = null, skip2 = null) {
    let best = null, bd = R * R;
    for (const n of this.world.nodes) { if (n === skip || n === skip2) continue; const d2 = (n.x - x) ** 2 + (n.y - y) ** 2 + (n.z - z) ** 2; if (d2 < bd) { bd = d2; best = n; } }
    return best;
  }
  // the hole within R m of (x, z) on the ground (for an AI animal: in a system with room)
  holeNear(x, z, R, a = null, bare = false, fit = 0) {   // fit: the narrowest hole the body goes down
    let best = null, bd = R * R;
    for (const n of this.world.nodes) {
      if (!n.hole || (n.segs.length === 0 && !bare) || n.r < fit) continue;
      const d2 = (n.x - x) ** 2 + (n.z - z) ** 2; if (d2 >= bd) continue;
      if (a && this.sysCount(n.sys) >= SYS_CAP) continue;
      bd = d2; best = n;
    }
    return best;
  }
  sysCount(sys) { let n = 0; for (const a of this.aiIn) if (a.tun && this.node(a.tun.a)?.sys === sys) n++; return n; }
  get aiIn() { return this._aiIn ||= new Set(); }

  // ---- the player's dig: when ----------------------------------------------------------------------------
  // The dig key: Q held; or E held when it would do nothing else (the vole with nothing to eat under its nose, the
  // coyote with no prey within the pounce's reach and no carcass beside it).
  wantDig(gc, act) {
    const code = gc.code; if (!DIGGERS[code]) return false;
    const plays = this.tile.games?.plays?.dig?.species; if (plays && !plays.includes(code)) return false;   // games.json: the tile's species that play Dig (pipeline/games.py PLAYS)
    const k = gc.flight.keys; if (k.has('KeyQ')) return true;
    if (!k.has('KeyE')) return false;
    if (code === 'microtus_californicus') return !(this.needs && this.needs.foodHere >= 25);
    if (code !== 'canis_latrans') return false;   // a rabbit's E nibbles: Q alone digs
    const P = gc.flight.pos;
    if (this.animals.preyNear?.(P.x, P.y, P.z, 2.6, gc.flight.yaw, 1.0)) return false;
    if (this.animals.carrionNear?.(P.x, P.z, 2.5)) return false;
    if (this.needs?.atWater) return false;
    return true;
  }
  // on the ground with the key held: the vole and the brush rabbit start a tunnel at the nose (or go down a hole there
  // that fits), the jackrabbit scrapes its form, the coyote digs its pit. true when the body left the ground
  // (groundControl returns).
  surfaceDig(dt) {
    const gc = this.gc, f = gc.flight, P = f.pos, S = gc.S, spec = DIGGERS[gc.code];
    if (spec.kind === 'tunnel') {
      const r = spec.r, fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), nx = P.x + fx * S.half * gc.size * 1.2, nz = P.z + fz * S.half * gc.size * 1.2;
      const h = this.holeNear(nx, nz, CHAMBER_NEAR + r, null, true, spec.fit); if (h) { this.enterHole(h); return true; }   // a hole at the nose: down it
      const gy = this.groundY(nx, nz), id = this.newId();
      if (this.nearestNode(nx, gy - r, nz, CHAMBER_NEAR + r - R_TUBE)) { gc.say('a tunnel runs just here'); return false; }
      if (!this.dispatch({ type: 'hole', id, x: nx, y: gy - r, z: nz, r })) return false;
      const n = this.node(id); this.tun = { a: n.id, b: n.id, t: 1, prev: -1 }; this.pd.face = 0; this.pd.startDown = true; this.keyAim = null;
      gc.mode = 'tunnel'; gc.v = 0; gc.sit = 0; gc.resting = false; gc.actT = 0; this.soilAt(nx, -nz);
      gc.say(spec.nest ? 'digging a burrow: swing the view up over you to dig down' : 'digging in: swing the view up over you to dig down');
      return true;
    }
    if (spec.kind === 'form') return this.formDig(dt);
    // the coyote: the pit at its paws, widened and deepened while held; the paw strikes (groundControl animate)
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), px = P.x + fx * S.half * gc.size * PAW_AHEAD, pz = P.z + fz * S.half * gc.size * PAW_AHEAD;
    let p = this.pit && Math.hypot(this.pit.x - px, this.pit.z - pz) < 0.35 ? this.pit : null;
    if (!p) { for (const q of this.world.pits) if (Math.hypot(q.x - px, q.z - pz) < Math.max(0.35, q.r)) { p = q; break; } }
    if (!p) {
      const id = this.newId(), y0 = this.groundY(px, pz);
      if (!this.dispatch({ type: 'pit', id, x: px, z: pz, y0, r: PIT_R0, depth: 0.004, hx: P.x - fx * S.half * gc.size * 1.3, hz: P.z - fz * S.half * gc.size * 1.3 })) return false;
      p = this.world.pits.find(q => q.id === id); this.face = 0; this.soilAt(px, -pz);
    }
    this.pit = p; gc.digging = 1; gc.actT = 0; this.visit(p.id, true);
    if (p.depth >= PIT_MAX) return false;
    this.specksFrom(px, p.y0 - p.depth * 0.5, pz, -fx, -fz, 0.012 * gc.size, dt, 40, 0.9);
    if (this.pitStep(p, dt, null, false) === 'open') this.gc.say('a tunnel opens under the paws');
    return false;
  }
  // the jackrabbit's form: a shallow scrape under the chest, the fore feet throwing the soil back behind it, to FORM.depth;
  // X then hunches in it (gait.js hopStep sinks the form's crouch into the scrape)
  formDig(dt) {
    const gc = this.gc, f = gc.flight, P = f.pos, S = gc.S, fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw);
    const px = P.x + fx * S.half * gc.size * 0.3, pz = P.z + fz * S.half * gc.size * 0.3;
    let p = this.pit && Math.hypot(this.pit.x - px, this.pit.z - pz) < 0.3 ? this.pit : null;
    if (!p) { for (const q of this.world.pits) if (Math.hypot(q.x - px, q.z - pz) < Math.max(0.2, q.r)) { p = q; break; } }
    if (!p) {
      const id = this.newId();
      if (!this.dispatch({ type: 'pit', id, k: 'form', x: px, z: pz, y0: this.groundY(px, pz), r: FORM.r0, depth: 0.004, hx: P.x - fx * S.half * gc.size * 1.8, hz: P.z - fz * S.half * gc.size * 1.8 })) return false;
      p = this.node(id); this.face = 0; this.soilAt(px, -pz);
    }
    this.pit = p; this.visit(p.id, true);
    if (p.depth >= FORM.depth - 1e-4) { gc.digging = 0; if (!this.toldForm) { this.toldForm = true; gc.say('the form is scraped: X settles into it'); } return false; }
    this.toldForm = false; gc.digging = 1; gc.actT = 0;
    const ax = P.x + fx * S.half * gc.size * 0.6, az = P.z + fz * S.half * gc.size * 0.6;   // the fore paws
    this.specksFrom(ax, p.y0 + 0.01, az, -fx, -fz, 0.007 * gc.size, dt, 45, 0.9);
    this.pitStep(p, dt, null, false, FORM);
    return false;
  }
  // the pit's bottom against the tunnels: a segment whose tube reaches up into the bowl opens
  openCheck(p, ai = false) {
    const w = this.world, bottom = p.y0 - p.depth, open = [];
    for (const s of w.segs) {
      if (p.open.includes(s.id)) continue;
      const A = w.byId.get(s.a), B = w.byId.get(s.b);
      // the nearest point of the axis to the pit's centre line (vertical), then the bowl's floor there
      let t = 0; { const dx = B.x - A.x, dz = B.z - A.z, l2 = dx * dx + dz * dz; if (l2 > 1e-9) t = clamp(((p.x - A.x) * dx + (p.z - A.z) * dz) / l2, 0, 1); }
      const qx = A.x + (B.x - A.x) * t, qy = A.y + (B.y - A.y) * t, qz = A.z + (B.z - A.z) * t, r = A.r + (B.r - A.r) * t;
      const rho2 = (qx - p.x) ** 2 + (qz - p.z) ** 2; if (rho2 >= p.r * p.r) continue;
      const floor = bottom + p.depth * (rho2 / (p.r * p.r));
      if (qy + r > floor + 0.002) open.push(s.id);
    }
    if (!open.length) return false;
    return this.dispatch({ type: 'open', pit: p.id, segs: open }, ai);   // (drawEvent sends the system's voles off, here and on every page)
  }

  // ---- the vole underground ------------------------------------------------------------------------------
  enterHole(h) {
    const gc = this.gc, f = gc.flight; if (h.r < (DIGGERS[gc.code]?.fit ?? 0)) return;   // too narrow for this body
    // on the first segment down, facing along it, carrying some of the run in (a walk in the tunnel at most 1.5 m/s)
    const s = h.segs.length ? this.node(this.otherEnd(h.segs[0], h)) : null;
    this.tun = s ? { a: h.id, b: s.id, t: 0, prev: -1 } : { a: h.id, b: h.id, t: 1, prev: -1 }; this.pd.face = 0; this.pd.startDown = false; this.keyAim = null;
    if (s) f.yaw = Math.atan2(-(s.x - h.x), -(s.z - h.z));
    const en = this.enter ||= { from: new THREE.Vector3(), k: 1, left: 0 };
    en.from.copy(f.pos); en.k = 0; en.left = s ? ENTER_WALK * gc.S.half * gc.size : 0;
    gc.v = s ? Math.min(Math.abs(gc.v), 1.5) : 0;
    gc.mode = 'tunnel'; gc.sit = 0; gc.resting = false; gc.actT = 0; this.soilAt(h.x, -h.z);
    gc.say('down the hole');
  }
  // how near the body's front (the line from its centre P to its nose, L m along fx, fz) comes to the hole's centre
  mouthGap(h, P, fx, fz, L) { const t = clamp((h.x - P.x) * fx + (h.z - P.z) * fz, 0, L); return Math.hypot(P.x + fx * t - h.x, P.z + fz * t - h.z); }
  // the nodes within L m of n along the tunnels (n's own last stretch: never a chamber's join)
  within(n, L) {
    const seen = this._within ||= new Set(), q = this._wq ||= [], dq = this._wd ||= []; seen.clear(); q.length = 0; dq.length = 0;
    seen.add(n); q.push(n); dq.push(0);
    for (let i = 0; i < q.length; i++) {
      const m = q[i], d = dq[i];
      for (const id of m.segs) { const o = this.node(this.otherEnd(id, m)); if (seen.has(o)) continue; const nd = d + Math.max(0, Math.hypot(o.x - m.x, o.y - m.y, o.z - m.z) - (m.room ? m.r : 0) - (o.room ? o.r : 0)); if (nd > L) continue; seen.add(o); q.push(o); dq.push(nd); }   // (across a room's own air is no distance: two tunnels out of one room are not a loop)
    }
    return seen;
  }
  otherEnd(segId, n) { const s = this.node(segId); return s.a === n.id ? s.b : s.a; }
  // where the player's body is along the segment (a, b, t): the centreline point and the tube's radius there
  // (a room's end counts as its floor's depth under its node, wOf, not its radius; a body free in a chamber: where it
  // stands, at the node's height, with half the room's height)
  axisAt(T, out) {
    const A = this.node(T.a), B = this.node(T.b), t = T.t;
    if (T.free && A.room) { const P = this.gc.flight.pos; out.x = P.x; out.y = A.y; out.z = P.z; out.w = this.shapeOf(A).b; return out; }
    const wa = this.wOf(A), wb = this.wOf(B); out.x = A.x + (B.x - A.x) * t; out.y = A.y + (B.y - A.y) * t; out.z = A.z + (B.z - A.z) * t; out.w = wa + (wb - wa) * t; return out;
  }
  // one frame in the tunnel (groundControl mode 'tunnel'): W along the centreline the way it faces, S back, A D turn
  // on the spot, the dig key digs from a node ahead, W at a hole with nothing ahead climbs out
  tunnelStep(dt, k, rest = false) {
    const gc = this.gc, f = gc.flight, P = f.pos, S = gc.S, T = this.tun, ps = gc.pose, spec = DIGGERS[gc.code] || DIGGERS.microtus_californicus;
    if (!T) { gc.mode = 'ground'; return; }
    const held = this.wantDig(gc); if (!held) this.broke = false;
    const en = this.enter;   // walking in from the hole: forward on its own until the steps are walked, a back key or the dig key
    if (en && en.left > 0) { if (k.fwd < 0 || held) en.left = 0; else { const kk = this._kEnter ||= {}; Object.assign(kk, k); kk.fwd = 1; k = kk; en.left -= Math.max(Math.abs(gc.v), 0.1) * dt; } }
    const denOn = this.dens.step(dt, k, held);   // a den being dug (digDen.js): the body at work on it, no tunnel dug
    const dig = held && !this.broke && !denOn;   // after a break-out the key must be let go before the next dig
    if (k.fwd || dig) gc.resting = false;
    const wDig = Math.min(S.turn, spec.rate * this.mult / (R_TURN * spec.r / R_TUBE));
    f.yaw += k.turn * (this.digging ? wDig : S.turn) * dt;   // digging, the body turns only as the face can carry a curve
    if (this.digging && f.orbitYaw && Math.abs(f.orbitYaw) < STEER_MAX) { const d = clamp(f.orbitYaw, -wDig * dt, wDig * dt); f.yaw += d; f.orbitYaw -= d; }   // steered by the camera's heading (see DOWN_MAX)
    let A = this.node(T.a), B = this.node(T.b);
    // in a finished chamber the body is off the graph: it walks the floor (freeStep); the dig key there starts a tunnel
    // where it stands (digFree: back on the graph, on that tunnel's first node)
    if (T.a === T.b && !T.free && this.finished(A) && !(en && en.left > 0)) this.goFree(A);
    if (T.free && !this.finished(A)) T.free = false;
    if (T.free && dig && this.digFree(A)) { A = this.node(T.a); B = this.node(T.b); }
    if (T.free) { this.freeStep(dt, k, rest, denOn, spec); return; }
    let L = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z);
    const aim = this.aimPitch(), c0 = L > 1e-6 ? this.aimDot(A, B, f.yaw, aim) : 1;
    const fwd = T.fwd = Math.abs(c0) < 0.02 && T.fwd !== undefined ? T.fwd : c0 >= 0;   // facing toward B (by the aim: down a shaft looking down; kept while the aim is square across it)
    // speed along the tunnel (a walk; W builds to the cruise), signed toward B
    const vw = Math.min(1, 0.5 * Math.sqrt(Math.max(1, S.half / 0.05)));   // a walk in the tunnel: the vole's 0.5 m/s, a rabbit's a little more
    const want = k.fwd > 0 ? vw : k.fwd < 0 ? -0.6 * vw : (dig ? 0.3 : 0);   // the dig key walks it on to the node ahead
    gc.v = damp(gc.v, want, Math.abs(want) < Math.abs(gc.v) ? 12 : 8, dt); if (Math.abs(gc.v) < 0.005) gc.v = 0;
    const along = gc.v * (fwd ? 1 : -1);
    let atNode = null;
    if (L > 1e-6 && along !== 0) {
      T.t += along * dt / L;
      if (T.t >= 1) { T.t = 1; atNode = B; } else if (T.t <= 0) { T.t = 0; atNode = A; }
    } else if (L <= 1e-6) atNode = B;
    // at a node: the branch nearest the way it faces (within 100 degrees), else stop; out of a hole facing no branch
    if (atNode && along !== 0 || (atNode && dig)) {
      const n = atNode, cur = T.a === T.b ? null : (T.a === n.id ? T.b : T.a), back = k.fwd < 0 && !dig;
      let best = null, bc = -0.17;
      for (const id of n.segs) {
        const o = this.node(this.otherEnd(id, n)); if (o.id === cur && n.segs.length > 1 && (k.fwd > 0 || back)) continue;
        if (!o.room && o.r < (spec.fit ?? 0)) continue;   // a bore too narrow for the body
        const c = back ? this.aimDot(n, o, f.yaw + Math.PI, -aim) : this.aimDot(n, o, f.yaw, aim);   // backing (2026-11-27): the branch behind it, so S backs on past a node (and into a chamber) as W walks on
        if (c > bc) { bc = c; best = o; }
      }
      if (best && (k.fwd > 0 || back || (dig && !this.wantNewDig(n, f)))) { T.prev = cur ?? T.prev; T.a = n.id; T.b = best.id; T.t = 0; T.fwd = !back; A = n; B = best; L = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z); }
      else if (n.hole && k.fwd > 0 && !dig) { this.leaveHole(n); return; }
      else if (!dig) gc.v = 0;
    }
    // the dig: from the node the body stands at, the way it faces, down the slope it looks along
    const at = T.t >= 1 ? B : T.t <= 0 ? A : null;
    this.denOn = denOn;
    if (denOn) { this.digging = 1; gc.digging = 1; gc.actT = 0; if (this.ahead) this.faceAhead(null, this.pd); }
    else if (dig && at && (at === B || T.a === T.b || k.fwd <= 0)) this.digFrom(at, dt); else { this.digging = 0; gc.digging = 0; if (this.ahead) this.faceAhead(null, this.pd); }
    if (rest) this.restAt(at, spec);
    this.rootStep(dt, k);
    // the body on the tunnel's floor, pitched with the slope; its camera on the centreline behind (camera())
    const Q = this.axisAt(T, this._ax ||= new THREE.Vector4());
    P.set(Q.x, Q.y - Q.w * 0.85, Q.z);
    if (this.ahead && T.t >= 1 && T.b === this.ahead.id) { P.x += this.ahead.x; P.y += this.ahead.y; P.z += this.ahead.z; }   // standing at the drawn face
    if (en && en.k < 1) { en.k = Math.min(1, en.k + dt / ENTER_BLEND); P.lerpVectors(en.from, P, en.k * en.k * (3 - 2 * en.k)); }   // from where it stood
    // walked into a finished chamber's air (the centreline FREE_IN inside it): off the graph, onto its floor
    if (!dig && !denOn && !this.digging && !(en && en.left > 0)) { const R = this.roomAt(Q.x, Q.y, Q.z, FREE_IN); if (R) this.goFree(R); }
    // the body kept inside the bore (Aaron, 2026-11-04): spec.crawl, the crawling body's width and height at size 1 (m),
    // narrowed and lowered to fit the tube's inside (less a margin) from the floor it stands on, eased in going down
    const sq = this.squeeze ||= { x: 1, y: 1 }, cw = spec.crawl, ek = en && en.k < 1 ? en.k : 1;
    sq.x = cw ? 1 + (Math.min(1, 1.7 * Q.w / (cw[0] * gc.size)) - 1) * ek : 1; sq.y = cw ? 1 + (Math.min(1, 1.68 * Q.w / (cw[1] * gc.size)) - 1) * ek : 1;
    gc.animate(dt, Math.abs(gc.v), false);
    this.visit(this.node(T.b).sys, false);
    const A2 = this.node(T.a), B2 = this.node(T.b), dh = Math.hypot(B2.x - A2.x, B2.z - A2.z), dy = B2.y - A2.y;
    const pitch = dh > 1e-6 ? -Math.atan2(dy, dh) : 0, fwd2 = Math.cos(wrap(f.yaw - (dh > 1e-6 ? Math.atan2(-(B2.x - A2.x), -(B2.z - A2.z)) : f.yaw))) >= 0;
    ps.pitch = damp(ps.pitch, (fwd2 ? pitch : -pitch) * 0.9, 10, dt);
    if (this.digging) {   // the dig's pose: nose down into the face, the fore feet scrabbling fast and low, the dirt back
      // nose into the face (down a steep dig), the fore feet scrabbling
      ps.pitch = damp(ps.pitch, clamp(0.35 - 0.8 * (this.denOn ? 0 : this.pd.d?.phi || 0), 0, 1.45) + 0.08 * Math.sin(this.time * 40), 14, dt); ps.amp = 0.45; ps.phase += dt * TAU * 9; ps.lift = 0.002 * Math.max(0, Math.sin(ps.phase * 2));
      ps.flick = damp(ps.flick, 0.6 + 0.3 * Math.sin(this.time * 31), 12, dt);
    }
    gc.spd = Math.abs(gc.v); gc.inAir = false;
  }
  // The roots at the nose (digRoots.js; Aaron: "letting players either pull the plant down or eat the roots"). E held
  // eats it (the act's nibble; needs.js fills the belly by its score through underFood): a bulb or a corm eaten out
  // in BULB_S s takes the plant above with it (a pull, left 0), a pulled plant's heap is eaten away over PILE_S s; F held
  // PULL_S s pulls a herb down into the tunnel by its roots (the `pull` world event: gone from the surface for everyone
  // this season, its heap lying here as food).
  rootStep(dt, k) {
    const gc = this.gc, K = gc.flight.keys, it = this.rootNow;
    if (k.fwd) { gc.actT = 0; this.eatT = this.pullT = 0; return; }
    const eating = K.has('KeyE') && !!it;
    gc.actT = eating ? Math.max(gc.actT, 0.3) : Math.max(0, gc.actT - dt);
    if (eating && (it.kind === 'bulb' || it.kind === 'corm' || it.kind === 'pile') && this.needs?.hunger < 0.995) {
      if (this.eatOf !== it.plantId) { this.eatOf = it.plantId; this.eatT = 0; }
      this.eatT += dt;
      if (it.kind === 'pile') {
        const left = Math.max(0, Math.ceil((it.left - dt / PILE_S) * 10) / 10);
        it.left = Math.max(0, it.left - dt / PILE_S);
        if (left < (this.world.pulls.get(it.plantId)?.left ?? 0) - 0.05) { this.dispatch({ type: 'pull', id: it.plantId, x: it.x, y: it.y, z: it.z, sp: it.sp, left }); if (left <= 0) gc.say(`the ${it.label.split(',')[0]} is eaten`); }
      } else if (this.eatT >= BULB_S) {
        this.dispatch({ type: 'pull', id: it.plantId, x: it.x, y: it.floor ?? it.y, z: it.z, sp: it.sp, left: 0 }); this.eatT = 0;
        gc.say(`the ${it.label} eaten from below: the plant over it is gone`);
      }
    } else this.eatT = 0;
    if (K.has('KeyF') && it?.pull && it.plantId && !this.world.pulls.has(it.plantId)) {
      if (this.pullOf !== it.plantId) { this.pullOf = it.plantId; this.pullT = 0; }
      this.pullT += dt; gc.actT = Math.max(gc.actT, 0.3);
      if (this.pullT >= PULL_S) {
        const P = gc.flight.pos;
        if (this.dispatch({ type: 'pull', id: it.plantId, x: it.x, y: Math.min(it.floor ?? P.y, P.y + 0.01), z: it.z, sp: it.sp, left: 1 })) gc.say(`pulled the ${it.label.replace(/ (roots|bulb|corm)$/, '')} down into the tunnel`);
        this.pullT = 0;
      }
    } else this.pullT = 0;
  }
  // what the nose can eat underground (needs.js): the nearest root at it, its score and name; null above ground
  underFood() {
    const T = this.tun, gc = this.gc; if (!T || !gc.on) { this.rootNow = null; return null; }
    const f = gc.flight, P = f.pos, Q = this.axisAt(T, this._ax ||= new THREE.Vector4()), L = gc.S.half * gc.size * 0.9;
    const it = this.roots.near(P.x - Math.sin(f.yaw) * L, P.y, P.z - Math.cos(f.yaw) * L, Math.max(0.05, Q.w * 1.6), Q.w * 2.3);
    this.rootNow = it;
    return it ? { score: it.score, label: it.label } : { score: 0, label: null };
  }
  // ---- a chamber walked in (2026-11-27; digRoom.js) -----------------------------------------------------------
  finished(n) { return !!n && !!n.room && (!n.den || n.den.k >= 1); }
  shapeOf(n) { return roomOf(this.world, n); }
  wOf(n) { return n.room ? this.shapeOf(n).f0 : n.r; }   // how far under a node its floor is: a tunnel's radius, a room's floor
  stubOf(n) { return !n.room && !n.hole && n.segs.length === 1 && !!this.node(this.otherEnd(n.segs[0], n))?.room; }
  // the finished rooms (kept until the world changes), and the one whose air holds a point by `inBy` m
  rooms() { const w = this.world, c = this._rooms; if (c && c.w === w && c.ver === (w.ver || 0)) return c.L; const L = w.nodes.filter(n => this.finished(n)); this._rooms = { w, ver: w.ver || 0, L }; return L; }
  roomAt(x, y, z, inBy = 0) {
    for (const n of this.rooms()) { const S = this.shapeOf(n), R = S.a1 + S.At; if (x < S.x - R || x > S.x + R || z < S.z - R || z > S.z + R || y < S.yF - 0.02 || y > S.top + S.At) continue; if (roomDist(S, x, y, z) < -inBy) return n; }
    return null;
  }
  // the rooms a body free in room R may be in: R and the finished rooms joined to it through rooms (overlapping dens
  // are one cavity: the body walks from one into the next where their air meets)
  freeRooms(R) { const c = this._free, w = this.world; if (c && c.w === w && c.ver === (w.ver || 0) && c.id === R.id) return c.L; const L = roomCluster(w, R).filter(n => this.finished(n)).slice(0, 12); this._free = { w, ver: w.ver || 0, id: R.id, L }; return L; }
  // How far a body's middle at (x, z) is from where it may stand in those rooms (negative: it may). Its footprint, a
  // disc of its half-width m, has to lie within the rooms' walls taken together at the height of its feet (where a
  // wall has leaned in from the room's widest ring), clear of the rounded corner where wall meets floor: the worst of
  // eight points round the disc, each by the room it is deepest in. So the waist between two dens that overlap is as
  // wide as it is drawn, and the feet stay on the flat. Into _in: the room the middle is deepest in.
  airIn(L, x, z, m) {
    let g = -Infinity, cd = Infinity; this._in = null;
    for (let j = 0; j < 8; j++) {
      const px = x + m * RING[2 * j], pz = z + m * RING[2 * j + 1]; let d = Infinity;
      for (const n of L) { const S = this.shapeOf(n), v = roomWall(S, px, S.yF + 0.004, pz) + 0.3 * S.kf; if (v < d) d = v; }
      if (d > g) g = d;
    }
    for (const n of L) { const S = this.shapeOf(n), v = roomWall(S, x, S.yF + 0.004, z); if (v < cd) { cd = v; this._in = n; } }
    return g;
  }
  floorIn(L, x, z) { let fl = null; for (const n of L) { const v = roomFloor(this.shapeOf(n), x, z); if (v !== null && (fl === null || v < fl)) fl = v; } return fl; }
  ceilIn(L, x, z) { let c = null; for (const n of L) { const v = roomCeil(this.shapeOf(n), x, z); if (v !== null && (c === null || v > c)) c = v; } return c; }
  // The doorways of those rooms: every place a segment's centreline crosses their surface (a tunnel into the room, an
  // older tunnel the room was dug across, the neck between two rooms that do not overlap). { a, b (node ids, a the
  // inside end's side), t (along a to b: just outside), x, y, z, r (the bore there) }. Kept until the world changes.
  doorsOf(R, L) {
    const w = this.world, c = this._doors; if (c && c.w === w && c.ver === (w.ver || 0) && c.id === R.id) return c.D;
    const D = [], B = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], S = L.map(n => this.shapeOf(n));
    for (const sh of S) { const b = roomBox(sh); for (let q = 0; q < 3; q++) { B[q] = Math.min(B[q], b[q]); B[q + 3] = Math.max(B[q + 3], b[q + 3]); } }
    const air = (x, y, z) => { let d = Infinity; for (const sh of S) { const v = roomDist(sh, x, y, z); if (v < d) d = v; } return d; };
    for (const s of w.segs) {
      const a = w.byId.get(s.a), b = w.byId.get(s.b); if (!a || !b) continue;
      if (Math.max(a.x, b.x) < B[0] || Math.min(a.x, b.x) > B[3] || Math.max(a.y, b.y) < B[1] || Math.min(a.y, b.y) > B[4] || Math.max(a.z, b.z) < B[2] || Math.min(a.z, b.z) > B[5]) continue;
      const at = t => air(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t), N = 16, r = Math.min(this.wOf(a), this.wOf(b));
      const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1e-6;
      let t0 = 0, in0 = at(0) < 0;
      for (let i = 1; i <= N; i++) {
        const t1 = i / N, in1 = at(t1) < 0;
        if (in1 !== in0) {
          let lo = t0, hi = t1; for (let q = 0; q < 10; q++) { const m = (lo + hi) / 2; if ((at(m) < 0) === in0) lo = m; else hi = m; }
          const out = in0 ? 1 : -1, t = clamp((lo + hi) / 2 + out * 0.004 / len, 0, 1);   // (in0: the way out is toward b)
          D.push({ a: in0 ? a.id : b.id, b: in0 ? b.id : a.id, t: in0 ? t : 1 - t, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, r });
        }
        t0 = t1; in0 = in1;
      }
    }
    this._doors = { w, ver: w.ver || 0, id: R.id, D };
    return D;
  }
  goFree(R) {
    const T = this.tun, P = this.gc.flight.pos;
    T.a = T.b = R.id; T.t = 1; T.prev = null; T.free = true; T.fwd = undefined; T.fy = P.y;
    if (this.ahead) this.faceAhead(null, this.pd);
  }
  // One frame free in a chamber: W the way it faces and S back over the floor, A D turn (tunnelStep turned it); the
  // walls stop it (its footprint kept inside the rooms' walls at its feet: airIn; it slides along them); a doorway
  // walked into, facing along its tunnel (by the aim, as a branch is chosen: a shaft in the roof by looking up it),
  // puts it back on that tunnel. A den at hand is dug from where it stands (digDen.js).
  freeStep(dt, k, rest, denOn, spec) {
    const gc = this.gc, f = gc.flight, P = f.pos, S = gc.S, T = this.tun, ps = gc.pose, cw = spec.crawl || [0.04, 0.058];
    let R = this.node(T.a); const L = this.freeRooms(R);
    const vw = Math.min(1, 0.5 * Math.sqrt(Math.max(1, S.half / 0.05))), want = denOn ? 0 : k.fwd > 0 ? vw : k.fwd < 0 ? -0.6 * vw : 0;
    gc.v = damp(gc.v, want, Math.abs(want) < Math.abs(gc.v) ? 12 : 8, dt); if (Math.abs(gc.v) < 0.005) gc.v = 0;
    if (k.fwd) gc.resting = false;
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), m = 0.5 * cw[0] * gc.size;
    // the doorways first: as near one as the wall lets it come, walking at it and facing along its tunnel
    if (gc.v !== 0) {
      const dir = gc.v > 0 ? 0 : Math.PI, aim = this.aimPitch() * (gc.v > 0 ? 1 : -1); let best = null, bc = DOOR_COS;
      for (const d of this.doorsOf(R, L)) {
        const A = this.node(d.a), B = this.node(d.b); if (!A || !B) continue;
        if (!B.room && B.r < (spec.fit ?? 0) && !A.room && A.r < (spec.fit ?? 0)) continue;   // a bore too narrow for the body
        const dd = Math.hypot(d.x - P.x, d.z - P.z), bore = Math.max(d.r, 0.03), SR = this.shapeOf(R); if (dd > m + wallLean(SR) + SR.At + bore * DOOR_K + 0.005) continue;
        // how near it the body can come: a doorway in a wall is that wall's own margin away (more where the wall bulges
        // in beside it); one overhead (a shaft down through the roof) is walked right under
        const gap = this.airIn(L, d.x, d.z, m); if (dd > bore * DOOR_K + 0.005 + (gap > 0 ? gap : m)) continue;
        if (dd > m && ((d.x - P.x) * fx + (d.z - P.z) * fz) * Math.sign(gc.v) < DOOR_TO * dd) continue;   // walking at it, not past it (right under one: by the aim alone)
        const c = this.aimDot(A, B, f.yaw + dir, aim); if (c > bc) { bc = c; best = d; }
      }
      if (best) {
        const en = this.enter ||= { from: new THREE.Vector3(), k: 1, left: 0 }; en.from.copy(P); en.k = 0; en.left = 0;   // eased onto the tunnel's floor
        T.a = best.a; T.b = best.b; T.t = best.t; T.prev = null; T.free = false; T.fwd = gc.v > 0;
        gc.animate(dt, Math.abs(gc.v), false); gc.spd = Math.abs(gc.v); gc.inAir = false;
        return;
      }
    }
    // the move, then the walls
    const x0 = P.x, z0 = P.z, d0 = this.airIn(L, x0, z0, m);
    let x = x0 + fx * gc.v * dt, z = z0 + fz * gc.v * dt, d = this.airIn(L, x, z, m), left = Math.abs(gc.v) * dt + 0.5 * dt;
    for (let it = 0; it < 4 && d > 0 && left > 1e-5; it++) {
      const e = 0.004, gx = this.airIn(L, x + e, z, m) - this.airIn(L, x - e, z, m), gz = this.airIn(L, x, z + e, m) - this.airIn(L, x, z - e, m), gl = Math.hypot(gx, gz) / (2 * e);
      if (gl < 1e-3) break;
      const st = Math.min(d / Math.max(gl, 0.3), left); left -= st; x -= gx / (2 * e) / gl * st; z -= gz / (2 * e) / gl * st;
      d = this.airIn(L, x, z, m);
    }
    if (d > Math.max(d0, 0) + 3e-4) { x = x0; z = z0; gc.v = 0; }   // no way on: it stays (never further into a wall than it was)
    else if (gc.v !== 0 && d0 <= 0 && Math.hypot(x - x0, z - z0) < 0.3 * Math.abs(gc.v) * dt) gc.v *= Math.exp(-14 * dt);   // head on to a wall: it slows to a stop
    this.airIn(L, x, z, m); if (this._in && this._in !== R) { R = this._in; T.a = T.b = R.id; }   // through into the next room of the cavity
    P.x = x; P.z = z;
    let fl = this.floorIn(L, x, z); if (fl === null) fl = this.shapeOf(R).yF;
    T.fy = damp(T.fy ?? fl, fl, 18, dt); P.y = T.fy;
    // full size under the roof; lowered where the roof is low
    const sq = this.squeeze ||= { x: 1, y: 1 }, ce = this.ceilIn(L, x, z), head = ce === null ? 1 : ce - fl;
    sq.x = damp(sq.x, 1, 10, dt); sq.y = damp(sq.y, Math.min(1, 0.92 * head / (cw[1] * gc.size)), 10, dt);
    this.denOn = denOn;
    if (denOn) { this.digging = 1; gc.digging = 1; gc.actT = 0; } else { this.digging = 0; gc.digging = 0; }
    if (rest) gc.resting = !gc.resting;
    this.rootStep(dt, k);
    gc.animate(dt, Math.abs(gc.v), false);
    this.visit(R.sys, false);
    ps.pitch = damp(ps.pitch, 0, 10, dt);
    if (this.digging) { ps.pitch = damp(ps.pitch, 0.35 + 0.08 * Math.sin(this.time * 40), 14, dt); ps.amp = 0.45; ps.phase += dt * TAU * 9; ps.lift = 0.002 * Math.max(0, Math.sin(ps.phase * 2)); ps.flick = damp(ps.flick, 0.6 + 0.3 * Math.sin(this.time * 31), 12, dt); }
    gc.spd = Math.abs(gc.v); gc.inAir = false;
  }
  // The dig key in a chamber: a tunnel from where the body stands. The world's tunnels are a graph, so it starts as a
  // short segment from the room's node to a new node under the body (inside the room's air: nothing drawn changes),
  // or takes up a dead end already there; the dig then goes on from that node as any tunnel's face. true: the body is
  // on the graph again.
  digFree(R) {
    const gc = this.gc, P = gc.flight.pos, T = this.tun, spec = DIGGERS[gc.code] || DIGGERS.microtus_californicus, r = spec.r, y = P.y + r;
    let n = null, bd = r * r;
    for (const o of this.world.nodes) { if (o.room || o.hole || o.segs.length !== 1 || o.sys !== R.sys) continue; const d2 = (o.x - P.x) ** 2 + (o.y - y) ** 2 + (o.z - P.z) ** 2; if (d2 < bd) { bd = d2; n = o; } }
    if (!n) {
      const id = this.newId(), seg = this.newId();
      if (Math.hypot(P.x - R.x, y - R.y, P.z - R.z) > STEP_MAX - 0.01 || !this.dispatch({ type: 'dig', from: R.id, id, seg, x: P.x, y, z: P.z, ...(r !== R_TUBE ? { r } : {}) })) return false;
      n = this.node(id);
    }
    const o = this.node(this.otherEnd(n.segs[0], n));
    T.a = o.id; T.b = n.id; T.t = 1; T.prev = null; T.free = false; T.fwd = true; this.pd.face = 0;
    return true;
  }
  // X underground: the body rests (its crouch); a burrower's X at the dead end of its tunnel digs the nest out round it
  // (a room of spec.nest)
  restAt(n, spec) {
    const gc = this.gc; gc.resting = !gc.resting; if (!gc.resting) return;
    if (!spec.nest || !n || n.hole || n.room || n.segs.length !== 1) return;
    if (this.dispatch({ type: 'room', id: this.newId(), x: n.x, y: n.y, z: n.z, r: spec.nest, absorb: [n.id] })) gc.say('a nest chamber, dug out round the body');
  }
  // the floor of the tunnel under (x, z), along the segment the body is on and on past its ends (the legs' ground in a
  // tunnel: groundControl draw)
  floorAt(x, z) {
    const T = this.tun, A = T && this.node(T.a), B = T && this.node(T.b); if (!A || !B) return this.gc.flight.pos.y;
    if (T.free && A.room) return this.floorIn(this.freeRooms(A), x, z) ?? this.gc.flight.pos.y;   // a chamber's own floor
    const dx = B.x - A.x, dz = B.z - A.z, l2 = dx * dx + dz * dz, t = l2 > 1e-8 ? clamp(((x - A.x) * dx + (z - A.z) * dz) / l2, -1, 2) : 0, tr = clamp(t, 0, 1), wa = this.wOf(A), wb = this.wOf(B);
    return A.y + (B.y - A.y) * (l2 > 1e-8 ? t : 0) - (wa + (wb - wa) * tr) * 0.85;
  }
  // the player's aim pitch (see DOWN_MAX): the arrows' slope while it holds (keyAim), else the orbit camera's pitch off
  // its set-up, as a slope; + the flight's own pitch
  aimPitch() {
    const f = this.gc.flight, op = f.orbitPitch || 0;
    if (this.keyAim != null) { if (Math.abs(op - this.keyOp) < KEY_DRAG) return this.keyAim; this.keyAim = null; }   // the arrows' slope, until a drag takes the aim back
    const a = op > AIM_DZ ? -Math.min(1, (op - AIM_DZ) / (AIM_DOWN - AIM_DZ)) * DOWN_MAX : op < -AIM_DZ ? Math.min(1, (-op - AIM_DZ) / (AIM_UP - AIM_DZ)) * UP_MAX : 0;
    return clamp(a + (f.pitch || 0), -DOWN_MAX, UP_MAX);
  }
  // how well the way from n to o matches a heading yaw and aim pitch: the horizontal cosine weighted by the aim's
  // cos, the slope's sine by its sin. A level aim on a slope up to the old 0.6 rad is the old horizontal test; a
  // steeper segment's heading counts for less (a shaft is chosen, and walked, by looking down or up it)
  aimDot(n, o, yaw, pitch) {
    const dx = o.x - n.x, dy = o.y - n.y, dz = o.z - n.z, h = Math.hypot(dx, dz), l = Math.hypot(h, dy) || 1e-6;
    const hc = h > 1e-3 * l ? -(dx * Math.sin(yaw) + dz * Math.cos(yaw)) / h * Math.min(1, h / (0.825 * l)) : 0;
    return Math.cos(pitch) * hc + Math.sin(pitch) * dy / l;
  }
  // a dig from node n goes a new way when the body faces no existing segment within BEND of it (else it walks on)
  wantNewDig(n, f) {
    if (this.stubOf(n)) return true;   // the start of a tunnel out of a chamber (digFree): its only segment is the way back into the room's air
    const d = this.digDir(n, f.yaw, this.aimPitch(), this.pd), w = this.world;
    for (const id of n.segs) { const o = this.node(this.otherEnd(id, n)); const dx = o.x - n.x, dy = o.y - n.y, dz = o.z - n.z, l = Math.hypot(dx, dy, dz) || 1e-6; if ((dx * d.x + dy * d.y + dz * d.z) / l > Math.cos(BEND)) return false; }
    return true;
  }
  // the way a dig from node n goes: the heading yaw (the flight's convention: forward -z at 0) and the aim's pitch,
  // steeply down from the surface until under (D.startDown), level or up once as deep as the digger goes. Into D.d.
  digDir(n, yaw, pitch, D) {
    const d = D.d ||= { x: 0, y: 0, z: 0, phi: 0 }, gy = this.groundY(n.x, n.z), depth = gy - n.y;
    const r = D.r || R_TUBE, dm = D.depthMax || 0.5;
    let phi = clamp(pitch, -DOWN_MAX, UP_MAX);
    if (D.startDown && depth < 3 * r) phi = Math.min(phi, START_PITCH); else D.startDown = false;
    if (depth > dm) phi = Math.max(phi, Math.min(0.08, 4 * (depth - dm))); else phi = Math.max(phi, -DOWN_MAX * clamp((dm - depth) / (2.5 * r), 0, 1));   // levelling off over the last 2.5 radii above the deepest
    const c = Math.cos(phi); d.x = -Math.sin(yaw) * c; d.y = Math.sin(phi); d.z = -Math.cos(yaw) * c; d.phi = phi;
    return d;
  }
  // The face advancing, for the player's vole and the AI's alike: D = { at, prev (node ids), yaw, pitch, face (m dug
  // since the last step), startDown; a burrower's r, rate, depthMax, nest (DIGGERS) }; dt of digging at the rate. Returns 'join' (a chamber's join and widening), 'meet' (another system's tunnel reached and joined),
  // 'surface' (broke out: D.at is the new hole), 'stop' (refused) or ''.
  digCore(D, dt, ai) {
    const w = this.world; let n = this.node(D.at); if (!n) return 'stop';
    D.face += (D.rate || RATE) * this.mult * dt;
    const kR = Math.min(1.5, (D.r || R_TUBE) / R_TUBE);   // a wider tunnel's chamber join, in its own widths
    const d = this.digDir(n, D.yaw, D.pitch, D);
    let steps = Math.floor(D.face / STEP); if (steps <= 0) return '';
    D.face -= steps * STEP; if (steps > 4) steps = 4;
    for (let i = 0; i < steps; i++) {
      this.digDir(n, D.yaw, D.pitch, D);
      const cx = n.x + d.x * STEP, cy = n.y + d.y * STEP, cz = n.z + d.z * STEP, cur = D.prev ? this.node(D.prev) : null;
      // a chamber: the face comes within CHAMBER_NEAR of an older part of the system (not its own last stretch)
      const near = this.nearestNode(cx, cy, cz, CHAMBER_NEAR * kR, n, cur);
      // another system's tunnel reached (two diggers meeting, 2026-11-04): a segment between the face and it, the
      // systems one (the carving draws the meeting as one bore)
      if (near && near.sys !== n.sys && !near.room && near.r >= 0.8 * (D.r || R_TUBE)) {   // (one the digger fits: a rabbit's burrow does not open into a vole's bore)
        if (this.dispatch({ type: 'join', a: n.id, b: near.id, seg: this.newId() }, ai)) { D.face = 0; D.met = near.id; return 'meet'; }
      }
      if (near && near.sys === n.sys && !this.within(n, JOIN_PATH * kR).has(near)) {   // the loop closed round: the nodes round the face become one room
        const ids = []; let mx = 0, my = 0, mz = 0;
        for (const o of w.nodes) if (o.sys === n.sys && !o.hole && !o.den && ids.length < 64 && (o.x - cx) ** 2 + (o.y - cy) ** 2 + (o.z - cz) ** 2 < (2 * CHAMBER_NEAR * kR) ** 2) { ids.push(o.id); mx += o.x; my += o.y; mz += o.z; }
        if (ids.length >= 2) {
          mx /= ids.length; my /= ids.length; mz /= ids.length; let far = 0;
          for (const id of ids) { const o = this.node(id); far = Math.max(far, Math.hypot(o.x - mx, o.y - my, o.z - mz) + o.r); }
          const r = clamp(far, (D.r || R_TUBE) + 0.03, D.nest || R_CHAMBER), id = this.newId();
          if (this.dispatch({ type: 'room', id, x: mx, y: my, z: mz, r, absorb: ids }, ai)) { D.prev = null; D.at = id; D.face = 0; D.joinR = r; return 'join'; }
        }
      }
      // straight on and short: the leaf node moves; else a new node
      let grown = false;
      if (cur && n.segs.length === 1 && !n.hole) {
        const sx = n.x - cur.x, sy = n.y - cur.y, sz = n.z - cur.z, sl = Math.hypot(sx, sy, sz) || 1e-6;
        if ((sx * d.x + sy * d.y + sz * d.z) / sl > Math.cos(BEND) && sl + STEP < SEG_MAX) grown = this.dispatch({ type: 'grow', id: n.id, x: cx, y: cy, z: cz }, ai);
      }
      if (!grown) {
        const id = this.newId(), seg = this.newId();
        if (!this.dispatch({ type: 'dig', from: n.id, id, seg, x: cx, y: cy, z: cz, ...(D.r ? { r: D.r } : {}) }, ai)) { D.face = 0; return 'stop'; }
        D.prev = n.id; D.at = id; n = this.node(id);
      }
      const gy = this.groundY(n.x, n.z);
      if (n.y + n.r >= gy - 0.003 && !D.startDown) { this.dispatch({ type: 'surface', id: n.id, y: gy - n.r }, ai); D.face = 0; return 'surface'; }
    }
    return '';
  }
  // The face drawn where it is (2026-11-04): the world steps the face 2 cm at a time (STEP, the shared events), so the
  // tunnel's end and the body on it would jump; between steps the player's own leaf node is drawn D.face further along
  // the way it digs (its segment rewritten with the node moved there and put back: the world is unchanged) and the body
  // stands there too (tunnelStep reads this.ahead). Drawing only: a step, a stop or a turn into a new node rewrites the
  // segment where the world has it. Other players' tunnels still grow in 2 cm steps, now about 2.5 a second.
  faceAhead(n, D) {
    const a = this.ahead;
    if (a && (!n || a.id !== n.id)) { this.ahead = null; if (this.node(a.id)) this.carve.touchNode(a.id); }
    if (!n || n.hole || n.segs.length !== 1 || !(D.face > 1e-4)) { if (this.ahead) { const id = this.ahead.id; this.ahead = null; if (this.node(id)) this.carve.touchNode(id); } return; }
    const d = this.digDir(n, D.yaw, D.pitch, D), k = Math.min(D.face, STEP);
    const e = this.ahead ||= { id: null, x: 0, y: 0, z: 0 }; e.id = n.id; e.x = d.x * k; e.y = d.y * k; e.z = d.z * k;
    this.carve.touchNode(n.id);   // its segment's primitive with the leaf drawn there (digCarve pos): the face's chunk meshed again
  }
  // the player's vole digging from node n, the way it faces and looks
  digFrom(n, dt) {
    const gc = this.gc, f = gc.flight, T = this.tun, D = this.pd, spec = DIGGERS[gc.code] || DIGGERS.microtus_californicus;
    D.r = spec.r !== R_TUBE ? spec.r : undefined; D.rate = spec.rate; D.depthMax = spec.depth; D.nest = spec.nest;
    if (!this.wantNewDig(n, f)) { this.digging = 0; gc.digging = 0; return; }
    const wP = spec.rate * this.mult / (R_TURN * spec.r / R_TUBE) * dt;   // the most the face's slope turns this frame
    const K = f.keys, ka = (K.has('ArrowUp') ? 1 : 0) - (K.has('ArrowDown') ? 1 : 0);   // the arrows (see KEY_DRAG)
    if (ka) {
      if (!this.kaWas || this.keyAim == null) { this.keyAim = this.digging && D.d ? D.d.phi : this.aimPitch(); D.pitch = this.keyAim; }   // from the slope the face has
      this.keyAim = clamp(this.keyAim + ka * wP, -DOWN_MAX, UP_MAX); this.keyOp = f.orbitPitch || 0;
    }
    this.kaWas = !!ka;
    const aim = this.aimPitch();
    if (n.hole && n.segs.length && this.digDir(n, f.yaw, aim, D).y > -0.15) {   // at a hole the way up is the open air: W climbs out
      this.digging = 0; gc.digging = 0; if (!this.toldOut) { this.toldOut = true; gc.say('at the surface: W climbs out'); } return;
    }
    // the face's slope toward the aim, turning as fast as the face can carry the curve (a fresh dig takes it at once)
    D.pitch = this.digging && Number.isFinite(D.pitch) ? D.pitch + clamp(aim - D.pitch, -wP, wP) : aim;
    this.toldOut = false; this.digging = 1; gc.digging = 1; gc.actT = 0;
    const d = this.digDir(n, f.yaw, D.pitch, D);
    const big = spec.r > 0.04;   // a rabbit's fore feet throw more, and further
    this.specksFrom(n.x + d.x * n.r, n.y - n.r * 0.5, n.z + d.z * n.r, -d.x, -d.z, big ? 0.008 : 0.004, dt, big ? 45 : 30, big ? 0.6 : 0.25);
    D.at = n.id; D.prev = T.a === T.b ? null : (T.a === n.id ? T.b : T.a); D.yaw = f.yaw;
    const res = this.digCore(D, dt, false);
    if (D.at !== n.id) { T.prev = D.prev; T.a = D.prev ?? D.at; T.b = D.at; T.t = 1; }
    this.faceAhead(res ? null : this.node(D.at), D);
    if (res === 'join') gc.say(D.joinR >= R_CHAMBER ? 'a chamber' : 'the tunnel joins; the room widens');
    if (res === 'meet') { gc.say('the tunnels meet'); this.broke = true; this.digging = 0; gc.digging = 0; }   // let the key go: W walks on through
    if (res === 'surface') { gc.say('out into the light: W climbs out'); this.broke = true; this.digging = 0; gc.digging = 0; }
  }
  leaveHole(n) {
    const gc = this.gc, P = gc.flight.pos, gy = n.y + n.r;
    this.keyAim = null; gc.mode = 'ground'; P.set(n.x, gy, n.z); gc.v = 0.2; gc.digging = 0; this.digging = 0; this.tun = null; gc.last.copy(P);   // the camera was above all along: no cut
    this.outOf = n;   // not straight back down it: ignored until the body is off it
    gc.say('up on the surface');
  }
  // (x, y, z) inside the tunnels by `margin` m: within some segment's tube of the nodes given
  inside(x, y, z, nodes, margin) {
    for (const n of nodes) if (n.room && roomDist(this.shapeOf(n), x, y, z) < -margin) return true;   // a room's own shape (digRoom.js)
    for (const n of nodes) for (const id of n.segs) {
      const s = this.node(id), A = this.node(s.a), B = this.node(s.b);
      const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, l2 = dx * dx + dy * dy + dz * dz;
      const t = l2 > 1e-12 ? clamp(((x - A.x) * dx + (y - A.y) * dy + (z - A.z) * dz) / l2, 0, 1) : 0;
      const ra = this.wOf(A), rb = this.wOf(B), r = ra + (rb - ra) * t, ex = A.x + dx * t - x, ey = A.y + dy * t - y, ez = A.z + dz * t - z;
      if (ex * ex + ey * ey + ez * ez < (r - margin) * (r - margin)) return true;
    }
    return false;
  }
  hudText() {
    const T = this.tun; if (!T) return '';
    const Q = this.axisAt(T, this._ax ||= new THREE.Vector4()), depth = this.groundY(Q.x, Q.z) - Q.y;
    const d = `${Math.max(0, Math.round(depth * 100))} cm down`;
    const dk = this.denOn ? this.dens.progress() : null;
    if (dk !== null) return `digging the den · ${Math.floor(dk * 100)}% · ${d}`;
    if (this.pullT > 0 && this.rootNow) return `pulling the ${this.rootNow.label.replace(/ (roots|bulb|corm)$/, '')} down · ${d}`;
    if (this.digging) { const phi = this.pd.d?.phi || 0; return `digging, ${Math.abs(phi) < 0.08 ? 'level' : (phi < 0 ? 'down ' : 'up ') + Math.round(Math.abs(phi) * 180 / Math.PI) + '°'} · ${d}`; }
    const rabbit = this.gc.code === 'sylvilagus_bachmani';
    const nb = this.node(T.b);
    return `${nb?.den ? 'in the den' : nb?.room ? (rabbit ? 'in the nest' : 'in a chamber') : rabbit ? 'in the burrow' : 'in the tunnel'} · ${d}`;
  }
  // the player leaves the body underground (spirit.js): the AI vole takes it at the nearest hole on the surface
  leavePoint(out) {
    const T = this.tun; if (!T) return false;
    const n = this.node(T.b), h = this.nearestHoleOf(n); if (!h) return false;
    out.x = h.x; out.y = h.y + h.r; out.z = h.z; this.tun = null; this.gc.mode = 'ground'; return true;
  }
  nearestHoleOf(n) { let best = null, bd = Infinity; for (const o of this.world.nodes) if (o.hole && o.sys === n.sys) { const d = (o.x - n.x) ** 2 + (o.z - n.z) ** 2; if (d < bd) { bd = d; best = o; } } return best; }

  // ---- the dirt thrown back ------------------------------------------------------------------------------
  specksFrom(x, y, z, bx, bz, size, dt, rate, speed) {
    const S = this.sp, N = this.DIRT_N; let n = Math.floor(rate * dt + Math.random());
    for (let i = 0; i < N && n > 0; i++) {
      const o = i * 8; if (S[o + 6] > 0) continue;
      S[o] = x; S[o + 1] = y; S[o + 2] = z; const sp = speed * (0.6 + 0.8 * Math.random());
      S[o + 3] = bx * sp + (Math.random() - 0.5) * sp * 0.5; S[o + 4] = sp * (0.8 + 0.8 * Math.random()); S[o + 5] = bz * sp + (Math.random() - 0.5) * sp * 0.5;
      S[o + 6] = 0.35 + 0.35 * Math.random(); S[o + 7] = size * (0.6 + 0.8 * Math.random()); n--;
    }
  }
  specksStep(dt) {
    const S = this.sp, N = this.DIRT_N, M = this.specks, m = this._m, q = this._q, p = this._p, s = this._s; let k = 0;
    for (let i = 0; i < N; i++) {
      const o = i * 8; if (S[o + 6] <= 0) continue;
      S[o + 6] -= dt; S[o + 4] -= 9.8 * dt; S[o] += S[o + 3] * dt; S[o + 1] += S[o + 4] * dt; S[o + 2] += S[o + 5] * dt;
      p.set(S[o], S[o + 1], S[o + 2]); s.setScalar(S[o + 7]); q.set(0, 0, 0, 1); m.compose(p, q, s); m.toArray(M.instanceMatrix.array, k * 16); k++;
    }
    if (k !== M.count || k) { M.count = k; M.instanceMatrix.needsUpdate = true; }
    M.visible = k > 0;
  }

  // ---- the AI voles -----------------------------------------------------------------------------------------
  // animals.js voBurrow: a vole at a hole goes down (aiEnter), through the system to its far end or a chamber, waits
  // HIDE_S s, then back to a hole and up (aiStep false: out, with a runway from the hole); a vole the AI host sets
  // digging (aiDigStart) digs a burrow at the rate (aiDigStep): down, along, round into a chamber, up to a second hole.
  aiEnter(a, hole, wait = HIDE_S) {   // wait: [min, max] s at the far end (a rabbit's day in its burrow is longer)
    if (!hole || !hole.segs.length) return false;
    const goal = this.farNode(hole, null, true) || hole;
    a.tun = { path: this.pathTo(hole, goal), i: 0, t: 0, wait: wait[0] + Math.random() * (wait[1] - wait[0]), speed: AI_WALK, out: false };
    this.aiIn.add(a); a.buried = true; a.vis = 1;
    return true;
  }
  aiStep(a, dt, danger) {
    const T = a.tun; if (!T) { this.aiIn.delete(a); return false; }
    const r = a.rng || Math.random, last = this.node(T.path[T.path.length - 1]);
    if (!last) return this.aiOut(a);   // its tunnels went (decayed, or rolled back): up where it is
    if (T.i >= T.path.length - 1) {   // at the goal: wait, then head for a hole; out when there
      if (T.out) { if (last.hole) { this.aiLeave(a, last); return false; } const h = this.nearestHoleOf(last); if (!h) return this.aiOut(a); T.path = this.pathTo(last, h); T.i = 0; T.t = 0; T.out = false; T.going = true; if (T.path.length < 2) { this.aiLeave(a, last); return false; } }
      else if (T.going) { T.out = true; }
      else { T.wait -= dt; a.amp = damp(a.amp, 0, 10, dt); a.spd = 0; if (r() < dt * 0.5) a.flickV = 0.5; if (T.wait <= 0 && !danger) { T.out = true; T.speed = AI_WALK; } }
      this.visit(last.sys, false, true);
    }
    if (T.i < T.path.length - 1) {
      const A = this.node(T.path[T.i]), B = this.node(T.path[T.i + 1]);
      if (!A || !B) return this.aiOut(a);
      const L = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z) || 1e-6;
      T.t += T.speed * dt / L;
      if (T.t >= 1) { T.t = 0; T.i++; if (T.i >= T.path.length - 1 && T.going) T.out = true; }
      const t = Math.min(1, T.t), wa = this.wOf(A), rr = wa + (this.wOf(B) - wa) * t;   // (a room's floor, not its radius)
      a.x = A.x + (B.x - A.x) * t; a.z = A.z + (B.z - A.z) * t; a.y = A.y + (B.y - A.y) * t - rr * 0.85 + 0.004 * Math.abs(Math.sin(a.phase)) * a.amp;
      a.yaw = Math.atan2(B.x - A.x, B.z - A.z); a.pitch = -Math.atan2(B.y - A.y, Math.hypot(B.x - A.x, B.z - A.z) || 1e-6);
      a.amp = damp(a.amp, 1, 14, dt); a.phase += dt * TAU * T.speed / 0.09; a.spd = T.speed;
      a.buried = !(A.open || B.open);
    } else a.buried = !last.open;
    a.vis = 1; a.pose = damp(a.pose, 0, 6, dt); a.roll = 0; a.e2 = 0; a.digK = 0;
    return true;
  }
  aiLeave(a, hole) {
    a.tun = null; a.dig = null; a.buried = false; a.digK = 0; this.aiIn.delete(a);
    const L = 2 + Math.random() * 2, ang = Math.random() * TAU;
    a.x = hole.x; a.z = hole.z; a.y = hole.y + hole.r; a.pitch = 0;
    a.sx = hole.x; a.sz = hole.z; a.tx = hole.x + Math.cos(ang) * L; a.tz = hole.z + Math.sin(ang) * L; a.u = 0; a.h = 0;
  }
  aiDead(a) { a.tun = null; a.dig = null; this.aiIn.delete(a); }   // killed down here (animals.js kill): it lies where it died
  aiOut(a) {   // its tunnels are gone: on the surface where it was
    a.tun = null; a.dig = null; a.buried = false; a.digK = 0; this.aiIn.delete(a);
    a.y = this.groundY(a.x, a.z); a.pitch = 0; a.sx = a.x; a.sz = a.z; a.tx = a.x + 2; a.tz = a.z; a.u = 0; a.h = 0;
    return false;
  }
  // the AI host starts a calm vole digging a burrow where it is: none within 4 m of another hole, at most AI_DIG_MAX
  // at once, none past AI_DIG_HOLES holes in the world, not in water. spec (DIGGERS): a brush rabbit's burrow, shorter
  // and wider, no loop, ending in its nest (aiDigStep), 3 m from another hole
  aiDigStart(a, spec = null) {
    if (!this.local && !this.net.host) return false;
    let n = 0; for (const b of this.aiIn) if (b.dig) n++; if (n >= AI_DIG_MAX) return false;
    let holes = 0; for (const o of this.world.nodes) if (o.hole) holes++; if (holes >= AI_DIG_HOLES) return false;
    const nest = !!spec?.nest, R = spec?.r ?? R_TUBE;
    if (this.holeNear(a.x, a.z, nest ? 3 : 4, null, true)) return false;
    const F = this.sq.footing(a.x, a.z, this.heights.atXZ(a.x, a.z) + 1); if (F.surf !== null) return false;
    const id = this.newId(), gy = F.y;
    if (!this.dispatch({ type: 'hole', id, x: a.x, y: gy - R, z: a.z, r: R }, true)) return false;
    const r = a.rng || Math.random, yaw = nest ? a.yaw + Math.PI : r() * TAU;   // a rabbit digs on the way it faces
    a.dig = { D: { at: id, prev: null, yaw, pitch: -0.5, face: 0, startDown: true, ...(nest ? { r: R, rate: spec.rate, depthMax: spec.depth, nest: spec.nest } : {}) },
      stage: 0, depth: nest ? 0.2 + 0.08 * r() : 0.12 + 0.12 * r(), len: nest ? 0.3 + 0.4 * r() : 0.6 + 0.8 * r(), run: 0, turn: 0, wob: r() * TAU, side: r() < 0.5 ? -1 : 1, nest };
    this.aiIn.add(a); a.buried = true; a.tun = null;
    return true;
  }
  aiDigStep(a, dt, scared) {
    const G = a.dig; if (!G) return false;
    const D = G.D, n = this.node(D.at); if (!n) return this.aiOut(a);
    const gy = this.groundY(n.x, n.z), depth = gy - n.y, adv = (D.rate || RATE) * this.mult * dt;
    if (G.stage === 0) { D.pitch = -0.5; if (depth >= G.depth) G.stage = 1; }
    else if (G.stage === 1 || G.stage === 3) { D.pitch = clamp((G.depth - depth) * -3, -0.2, 0.2); G.wob += dt * 0.05 * this.mult; D.yaw += Math.sin(G.wob) * 0.4 * adv; G.run += adv; if (G.run >= (G.stage === 1 ? G.len : 0.35)) { if (G.nest) return this.aiNest(a, n); G.stage++; G.run = 0; } }
    else if (G.stage === 2) { D.pitch = 0; const w = Math.min(3, RATE * this.mult / R_TURN) * dt; D.yaw += G.side * w; G.turn += w; if (G.turn > TAU * 1.15) G.stage = 3; }
    else D.pitch = 0.5;
    const res = this.digCore(D, dt, true);
    const m = this.node(D.at); if (!m) return this.aiOut(a);
    a.x = m.x; a.z = m.z; a.y = m.y - this.wOf(m) * 0.85; a.yaw = D.yaw + Math.PI; a.pitch = -(D.d?.phi || 0) * 0.8;
    a.amp = 0.45; a.phase += dt * TAU * 9; a.spd = 0; a.vis = 1; a.buried = !m.open; a.pose = damp(a.pose, 0, 6, dt); a.digK = 1;
    if (res === 'surface') { this.aiLeave(a, m); return false; }
    if ((res === 'stop' || res === 'meet') && G.stage < 4) { if (G.nest) return this.aiNest(a, m); G.stage = 4; }
    return true;
  }
  // a rabbit's burrow long enough: the nest dug out round its end, and the rabbit lies up in it (aiStep: its wait, then
  // out by the hole)
  aiNest(a, n) {
    const D = a.dig.D; let at = n;
    if (!n.hole && !n.room && n.segs.length === 1) { const id = this.newId(); if (this.dispatch({ type: 'room', id, x: n.x, y: n.y, z: n.z, r: D.nest, absorb: [n.id] }, true)) at = this.node(id) || n; }
    a.dig = null; a.digK = 0;
    a.tun = { path: [at.id], i: 0, t: 0, wait: 60 + Math.random() * 120, speed: AI_WALK, out: false };
    a.x = at.x; a.z = at.z; a.y = at.y - this.wOf(at); a.spd = 0;   // on the nest's floor
    return true;
  }
  // An AI jackrabbit settling into its form scrapes it first (the AI host): a pit of kind 'form' under it (its own, or
  // one within 30 cm), deepened at FORM.rate to FORM.depth, the soil thrown back by the fore feet. true while it
  // scrapes. The form's clock (visit) while it lies in it. None past AI_FORMS forms in the world.
  aiForm(a, dt) {
    if (!this.local && !this.net.host) return false;
    let p = a.formId ? this.node(a.formId) : null;
    if (p && Math.hypot(p.x - a.x, p.z - a.z) > 0.4) p = null;
    if (!p) {
      let forms = 0; for (const q of this.world.pits) { if (q.k === 'form') forms++; if (!p && Math.hypot(q.x - a.x, q.z - a.z) < 0.3) p = q; }
      if (!p) {
        if (forms >= AI_FORMS || this.world.pits.length >= MAX_P - 10) return false;
        const F = this.sq.footing(a.x, a.z, this.heights.atXZ(a.x, a.z) + 1); if (F.surf !== null) return false;
        const id = this.newId(), bx = -Math.sin(a.yaw) * 0.45 * (a.size || 1), bz = -Math.cos(a.yaw) * 0.45 * (a.size || 1);   // the spoil behind it (the AI's forward is (sin, cos) of its yaw)
        if (!this.dispatch({ type: 'pit', id, k: 'form', x: a.x, z: a.z, y0: F.y, r: FORM.r0, depth: 0.004, hx: a.x + bx, hz: a.z + bz }, true)) return false;
        p = this.node(id);
      }
      a.formId = p.id; a.pitFace = 0;
    }
    this.visit(p.id, true, true);
    if (p.depth >= FORM.depth - 1e-4 || p.k !== 'form') return false;
    const C = this.camera.position, fx = Math.sin(a.yaw), fz = Math.cos(a.yaw), d2 = (a.x - C.x) ** 2 + (a.z - C.z) ** 2;
    if (d2 < 400) this.specksFrom(a.x + fx * 0.1, p.y0 + 0.01, a.z + fz * 0.1, -fx, -fz, 0.007 * (a.size || 1), dt, 30, 0.9);
    this.pitStep(p, dt, a, true, FORM);
    return true;
  }
  // ---- the AI coyotes (animals.js M_DIGP; the AI host) -------------------------------------------------------
  // a buried AI vole within R m of the coyote that its nose finds (the wind's notice is the coyote's own: animals.js
  // decides it smelt it), the point over it on the ground; null on a page that is not the AI host
  aiPitTarget(c, R) {
    if (!this.local && !this.net.host) return null;
    let best = null, bd = R * R;
    for (const a of this.aiIn) { if (!a.buried || a.dead) continue; const d2 = (a.x - c.x) ** 2 + (a.z - c.z) ** 2; if (d2 < bd) { bd = d2; best = a; } }
    return best ? { x: best.x, z: best.z } : null;
  }
  // a frame of an AI coyote's dig at (x, z): its own pit (c.pitId), widened and deepened at the rate. 'open' when
  // a tunnel opened, 'stop' at the pit's full depth or a refusal, else ''
  aiPit(c, dt, x, z) {
    let p = c.pitId ? this.node(c.pitId) : null;
    if (!p) {
      for (const q of this.world.pits) if (Math.hypot(q.x - x, q.z - z) < Math.max(0.35, q.r)) { p = q; break; }
      if (!p) { const id = this.newId(); if (!this.dispatch({ type: 'pit', id, x, z, y0: this.groundY(x, z), r: PIT_R0, depth: 0.004, hx: c.x - (x - c.x), hz: c.z - (z - c.z) }, true)) return 'stop'; p = this.node(id); }
      c.pitId = p.id; c.pitFace = 0;
    }
    return this.pitStep(p, dt, c, true);
  }
  aiPitDone(c) { c.pitId = null; }
  // a pit deepened by dt of digging (the player's coyote or an AI's: dig = c.pitFace / this.face); spec: a form's
  // (FORM: its own rate, widening from r0 to r as it deepens to its depth)
  pitStep(p, dt, c, ai, spec = null) {
    const max = spec ? spec.depth : PIT_MAX; if (p.depth >= max - 1e-4) return 'stop';
    const face = (ai ? c.pitFace || 0 : this.face) + (spec ? spec.rate : RATE) * this.mult * dt;
    let res = '';
    if (face >= PIT_STEP) {
      const depth = Math.min(max, p.depth + Math.floor(face / PIT_STEP) * PIT_STEP);
      const r = spec ? Math.max(p.r, spec.r0 + (spec.r - spec.r0) * depth / spec.depth) : Math.min(1.0, PIT_R0 + PIT_RK * depth);
      if (!this.dispatch({ type: 'pit', id: p.id, x: p.x, z: p.z, y0: p.y0, r, depth, hx: p.hx, hz: p.hz, ...(p.k ? { k: p.k } : {}) }, ai)) return 'stop';
      if (this.openCheck(p, ai)) res = 'open';
      this.visit(p.id, true, ai);
    }
    if (ai) c.pitFace = face % PIT_STEP; else this.face = face % PIT_STEP;
    return res;
  }
  // the voles of a system flee the opened node down the other branches: each to the node farthest from it
  flee(sys, from) {
    for (const a of this.aiIn) {
      const T = a.tun; if (!T) continue; const here = this.node(T.path[Math.min(T.i, T.path.length - 1)]); if (!here || here.sys !== sys) continue;
      let goal = this.farNode(from, null, true) || here, going = false;
      if (goal.open) { const h = this.nearestHoleOf(here); if (h) { goal = h; going = true; } }   // nowhere closed left: out a hole
      T.path = this.pathTo(here, goal); T.i = 0; T.t = 0; T.speed = AI_FLEE; T.wait = HIDE_S[1]; T.out = false; T.going = going;
    }
  }
  // graph search over a system (Dijkstra, preallocated): dist from `src` (a node, or every vole when `multi`)
  search(src, multi) {
    const w = this.world, N = w.nodes, dist = this.dist, par = this.parent, H = this.heap; let hn = 0;
    const idx = n => (n && N[n.i] === n ? n.i : -1);
    dist.fill(Infinity, 0, N.length); par.fill(-1, 0, N.length);
    const push = i => { H[hn++] = i; let c = hn - 1; while (c > 0) { const p = (c - 1) >> 1; if (dist[H[p]] <= dist[H[c]]) break; const t = H[p]; H[p] = H[c]; H[c] = t; c = p; } };
    const pop = () => { const top = H[0]; H[0] = H[--hn]; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < hn && dist[H[l]] < dist[H[m]]) m = l; if (r < hn && dist[H[r]] < dist[H[m]]) m = r; if (m === c) break; const t = H[m]; H[m] = H[c]; H[c] = t; c = m; } return top; };
    if (multi) { for (const s of multi) { const i = idx(s.n); if (i >= 0 && hn < MAX_N) { if (s.d < dist[i]) { dist[i] = s.d; push(i); } } } }
    else { const i = idx(src); if (i < 0) return; dist[i] = 0; push(i); }
    while (hn > 0) {
      const i = pop(), n = N[i], d = dist[i];
      for (const id of n.segs) { const o = w.byId.get(this.otherEnd(id, n)), j = idx(o); if (j < 0) continue; const nd = d + Math.hypot(o.x - n.x, o.y - n.y, o.z - n.z); if (nd < dist[j]) { dist[j] = nd; par[j] = i; if (hn < MAX_N) push(j); } }
    }
  }
  farNode(from, _, chamberFirst = false) {
    this.search(from, null); const N = this.world.nodes; let best = null, bd = -1;
    for (let i = 0; i < N.length; i++) { const n = N[i]; if (!isFinite(this.dist[i]) || n.hole) continue; const sc = this.dist[i] + (chamberFirst && n.room ? 1 : 0) - (n.open ? 100 : 0); if (sc > bd) { bd = sc; best = n; } }   // never an opened node while a closed one is left
    return best;
  }
  pathTo(from, to) {
    this.search(from, null); const N = this.world.nodes, path = []; let i = N.indexOf(to);
    if (i < 0 || !isFinite(this.dist[i])) return [from.id];
    while (i >= 0) { path.push(N[i].id); i = this.parent[i]; }
    return path.reverse();
  }
  // the scent glow along an opened system: brightest at a vole, falling by e per GLOW_L m along the tunnel; the
  // player's vole counts
  glowPass() {
    const w = this.world, N = w.nodes, G = this.glowOf;
    const open = this._open ||= new Set(); open.clear(); for (const n of N) if (n.open) open.add(n.sys);
    const old = this._gl ||= new Float32Array(MAX_N); old.set(G.subarray(0, N.length));
    G.fill(0, 0, N.length);
    if (open.size) {
      const src = this._src ||= []; src.length = 0; this.srcN = 0;
      for (const a of this.aiIn) { const T = a.tun, n = T ? this.node(T.path[Math.min(T.i, T.path.length - 1)]) : a.dig ? this.node(a.dig.D.at) : null; if (n && open.has(n.sys)) src.push(this.srcOf(n)); }
      if (this.tun) { const n = this.node(this.tun.b); if (n && open.has(n.sys)) src.push(this.srcOf(n)); }
      if (src.length) { this.search(null, src); for (let i = 0; i < N.length; i++) if (isFinite(this.dist[i]) && open.has(N[i].sys)) G[i] = Math.exp(-this.dist[i] / GLOW_L); }
    }
    for (const n of N) if (G[n.i] !== old[n.i]) this.carve.setGlow(n.id, G[n.i]);
    // the trail on the ground: a spot over each lit node and at each lit segment's middle
    const canid = this.gc.on && (this.gc.code === 'canis_latrans' || this.gc.code === 'urocyon_cinereoargenteus');
    const T = this.trail.geometry, A = T.attributes.aSpot.array; let k = 0;
    if (canid && open.size) {
      const gyOf = n => (n.gy ??= this.groundY(n.x, n.z));
      for (const n of N) { if (k >= this.TRAIL_N) break; const g = G[n.i]; if (g < 0.04) continue; A[k * 4] = n.x; A[k * 4 + 1] = gyOf(n) + 0.03; A[k * 4 + 2] = n.z; A[k * 4 + 3] = g; k++; }
      for (const s of w.segs) {
        if (k >= this.TRAIL_N) break; const a = w.byId.get(s.a), b = w.byId.get(s.b), g = (G[a.i] + G[b.i]) / 2; if (g < 0.04) continue;
        if (Math.hypot(a.x - b.x, a.z - b.z) < 0.08) continue;
        A[k * 4] = (a.x + b.x) / 2; A[k * 4 + 1] = (gyOf(a) + gyOf(b)) / 2 + 0.03; A[k * 4 + 2] = (a.z + b.z) / 2; A[k * 4 + 3] = g; k++;
      }
    }
    if (k || T.instanceCount) { T.instanceCount = k; T.attributes.aSpot.needsUpdate = true; }
    this.trail.visible = k > 0;
  }

  // Which regions of the carved surface are drawn (digCarve visPass): in the world those near an opening (elsewhere the
  // ground hides them), in the underground view those within its reach of the body
  visPass() {
    const w = this.world, opens = this._opens ||= []; opens.length = 0;
    for (const n of w.nodes) if (n.hole) opens.push(n); for (const p of w.pits) opens.push(p);
    this.carve.visPass(opens, this.xk > 0 ? this.xu.xrAt.value : null);
  }
  srcOf(n) { const pool = this._srcPool ||= []; const o = pool[this.srcN] ||= { n: null, d: 0 }; this.srcN++; o.n = n; o.d = 0; return o; }   // no allocation per pass
  // ---- each frame -----------------------------------------------------------------------------------------
  update(dt) {
    const t0 = performance.now(); this.time += dt; this.u.time.value = this.time;
    if ((this.seasonT -= dt) <= 0) { this.seasonT = 1; const s = this.seasonNow?.(); if (s && s !== this.season) this.join(s); }   // the season's world
    this.net.tick();
    const gc = this.gc, w = this.world, C = this.camera.position;
    this._C = C;
    const under = gc.on && gc.mode === 'tunnel';
    if (!under && this.tun) this.tun = null;
    if (!under && this.enter) { this.enter.k = 1; this.enter.left = 0; }
    if (!gc.on || !gc.digging) { gc.digging = 0; this.digging = 0; }
    if (gc.on && gc.mode === 'ground' && !gc.digging) this.pit = null;
    // a tunneller on the surface walking onto a hole that fits it goes down
    const spec = gc.on ? DIGGERS[gc.code] : null;
    if (spec?.kind === 'tunnel' && gc.mode === 'ground' && Math.abs(gc.v) > 0.05) {
      const P = gc.flight.pos, fx = -Math.sin(gc.flight.yaw), fz = -Math.cos(gc.flight.yaw), L = gc.S.half * gc.size * 1.2;
      if (this.outOf && this.mouthGap(this.outOf, P, fx, fz, L) > this.outOf.r * (ENTER_K + 1.5)) this.outOf = null;
      const h = this.holeNear(P.x + fx * L * 0.5, P.z + fz * L * 0.5, L * 0.5 + ENTER_K * R_MAX, null, false, spec.fit);
      if (h && h.segs.length && h !== this.outOf && (h.x - P.x) * fx + (h.z - P.z) * fz > -0.01 && this.mouthGap(h, P, fx, fz, L) < ENTER_K * h.r) this.enterHole(h);
    }
    // a jackrabbit lying in its form keeps the form's clock (the decay)
    if (spec?.kind === 'form' && gc.resting) { const P = gc.flight.pos; for (const p of w.pits) if (p.k === 'form' && Math.hypot(p.x - P.x, p.z - P.z) < p.r + 0.1) { this.visit(p.id, true); break; } }
    // the underground view (xray): eased in going down, out coming up; the player's body on its layer meanwhile
    this.xk = damp(this.xk, under ? 1 : 0, under ? 5 : 4, dt); if (!under && this.xk < 0.003) this.xk = 0;
    const bm = gc.on ? gc.body?.mesh || null : null;
    if (bm !== this.xrMesh) { this.xrMesh?.layers.disable(XR); this.xrMesh = bm; }
    if (bm) { if (this.xk > 0) bm.layers.enable(XR); else bm.layers.disable(XR); }
    this.xu.xrK.value = this.xk; if (gc.on) this.xu.xrAt.value.copy(gc.flight.pos);
    this.carve.setXray(this.xk > 0);
    this.fade.visible = this.xk > 0;
    // the ground's cut discs (the eight nearest holes and pits) and the tunnel's lights (the same openings)
    let k = 0; const cuts = this.cuts, lights = this.u.lights.value;
    const cand = this._cand ||= []; cand.length = 0;
    for (const n of w.nodes) if (n.hole) cand.push(n); for (const p of w.pits) cand.push(p);
    if (cand.length > CUTS) cand.sort(this.byNear ||= (a, b) => ((a.x - this._C.x) ** 2 + (a.z - this._C.z) ** 2) - ((b.x - this._C.x) ** 2 + (b.z - this._C.z) ** 2));
    for (let i = 0; i < cand.length && k < CUTS; i++, k++) {
      const o = cand[i];
      if (o.hole) { cuts[k].set(o.x, o.z, holeCut(o.r), 0); lights[k].set(o.x, o.y + o.r * (1 + COLLAR_UP), o.z, o.r); }
      else { cuts[k].set(o.x, o.z, o.r, 0); lights[k].set(o.x, o.y0 - o.depth, o.z, o.r * 0.7); }
    }
    groundUniforms.digCutN.value = k; this.u.lightN.value = k;
    this.u.skyK.value = clamp(0.25 + 0.75 * clamp(atmo.sunDir.value.y * 4 + 0.4, 0, 1), 0.08, 1);
    this.specksStep(dt);
    if ((this.glowT -= dt) <= 0) {
      this.glowT = GLOW_T;
      const byId = this.animals.byId;   // an AI animal dropped from the population (out of everyone's range) while underground: no longer held here (it held a digger's slot)
      if (byId) for (const a of this.aiIn) if (byId.get(a.id) !== a) { a.tun = null; a.dig = null; this.aiIn.delete(a); }
      this.glowPass(); this.visPass(); this.xrPass();
    }
    this.xrBlobs();
    this.dens.update();
    this.carve.update();
    if (this.world.nodes.length) this.roots.update(dt);
    if (this.saveT >= 0 && (this.saveT -= dt) <= 0) this.save();
    const ms = performance.now() - t0; this.stats.ms += (ms - this.stats.ms) * 0.05; if (ms > this.stats.max) this.stats.max = ms;
  }
  dispose(all = true) {
    if (all) { this.save(); this.net.leave(); removeEventListener('pagehide', this.onHide); if (window.__weDig === this) delete window.__weDig; groundUniforms.digCutN.value = 0; }
    for (const m of [this.specks, this.trail, this.fade, this.blobs]) { if (!m) continue; this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
    this.carve?.dispose(); this.roots?.dispose(); this.dens?.dispose();
    if (this.forbs?.gone) this.forbs.gone = null;
    this.xrMesh?.layers.disable(XR);
    for (const a of this.aiIn) { a.tun = null; a.buried = false; } this.aiIn.clear();
  }
}
