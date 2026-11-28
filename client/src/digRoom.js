// A room's shape (Dig: docs/game-dig.md "Chambers"). Shared by the soil's mesher (digMesh.js, in its worker), the game
// (dig.js: the floor walked on, the walls that stop the body, the doorways, the inside test), the roots (digRoots.js: the
// ceiling they hang from) and the dens (digDen.js: the silhouette placed and the plans' outlines). No three.js here.
//
// Aaron, 2026-11-27: "When I dig and make a burrow, it is just a big sphere. I want it to be more like a chamber I can
// walk around. So it should be an oblate shape, and have irregular sides".
//
// A room is a node of the tunnels: a point (x, y, z) and a radius r (dig.js). Until now it was carved as the ellipsoid
// (r, 0.8 r, r) about that point. Now, from the same four numbers, the room's id and the bore of the tunnels into it:
// - the footprint: an ellipse of r (1 + e) by r (1 - 0.6 e), e 0.06 to 0.14, turned by the id's hash;
// - the height H: FLAT of the footprint's width (0.38: 12 cm in a vole's 32 cm den, 23 cm in a brush rabbit's 60 cm
//   one), never under HEAD bores (2.9 of the bore's radius: a body that fills its tunnel stands with a third of its
//   height over it) and never over the old 0.8 (a rabbit's 22 cm nest stays nearly round: it only just holds the body);
// - the floor: a level plane one bore's radius under the node, so a level tunnel walks in on the flat;
// - the roof and walls: the upper two thirds of an ellipsoid whose widest ring is a third of the way up, meeting the
//   floor in a rounded corner (a smooth maximum of FILLET of the height);
// - irregular sides: the walls and roof moved in and out by value noise in the world's own coordinates, seeded by the
//   id: bulges and alcoves of BULGE r (0.11) about LUMP r across (0.7), finer roughness of ROUGH r on top; the floor
//   only by FLOOR r (0.012). In the world's coordinates and by the *plan's* radius (rN), so while a den is dug out
//   (its r growing, dig.js denPlace) the soil's lumps stay where they are and the wall is carved back through them.
// No Math.random: every page meshes the same chamber from the same events.
//
// The field (roomDist) is negative in the room's air and close to a distance near its surface. The noise fades out
// away from the surface (it never moves the zero: the fade starts where the plain distance is past the noise's most),
// so most samples cost no noise. Its slope is bounded: BULGE / LUMP * 3 (a value noise's steepest, along an axis)
// is under a half.

export const FLAT = 0.38, HEAD = 1.45, TALL = 0.8, FILLET = 0.25;
export const BULGE = 0.11, LUMP = 0.7, ROUGH = 0.02, FLOOR = 0.012;
// cells by the smallest radius in reach (digMesh.js hFor): about a third of it, in powers of two
export const hFor = s => (s < 0.045 ? 0.01 : s < 0.12 ? 0.02 : 0.04);

// half a room's height: by its radius r and the widest bore into it
export function roomHalf(r, bore) { return Math.min(TALL * r, Math.max(FLAT * r, HEAD * bore)); }

// a string id's hash, 24 bits (exact in the mesher's Float32 primitives)
export function idSeed(id) { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) & 0xffffff; }

function ih(i, j, k, s) {   // a lattice point's value, -1..1
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(k, 0x9e3779b1) ^ s) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 2147483648 - 1;
}
// value noise, -1..1, C1 (a smoothstep between lattice values)
export function vnoise3(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = ih(xi, yi, zi, s), b = ih(xi + 1, yi, zi, s), c = ih(xi, yi + 1, zi, s), d = ih(xi + 1, yi + 1, zi, s);
  const e = ih(xi, yi, zi + 1, s), f = ih(xi + 1, yi, zi + 1, s), g = ih(xi, yi + 1, zi + 1, s), h = ih(xi + 1, yi + 1, zi + 1, s);
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx, ef = e + (f - e) * fx, gh = g + (h - g) * fx;
  const lo = ab + (cd - ab) * fy, hi = ef + (gh - ef) * fy;
  return lo + (hi - lo) * fz;
}
function vnoise2(x, z, s) {
  const xi = Math.floor(x), zi = Math.floor(z);
  let fx = x - xi, fz = z - zi; fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = ih(xi, 7, zi, s), b = ih(xi + 1, 7, zi, s), c = ih(xi, 7, zi + 1, s), d = ih(xi + 1, 7, zi + 1, s);
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
  return ab + (cd - ab) * fz;
}

// The shape of a room: seed (idSeed of its id), the node's place and radius, the widest bore into it, and the radius
// its lumps are sized by (rN: a den's planned radius while it is dug, else r).
export function roomShape(seed, x, y, z, r, bore, rN = r) {
  const u = k => { let h = Math.imul((seed + k * 0x9e3779b1) | 0, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  if (!(bore > 0)) bore = Math.min(0.03, r);
  if (!(rN >= r)) rN = r;
  const b = roomHalf(r, bore), H = 2 * b, f0 = Math.min(bore, b), e = 0.06 + 0.08 * u(2), yaw = Math.PI * u(1);
  const a1 = r * (1 + e), a2 = r * (1 - 0.6 * e), bv = H / 1.5, c = H / 3, yF = y - f0, yC = yF + c;
  const hp = hFor(b), L1 = LUMP * rN, L2 = Math.max(0.25 * rN, 2.5 * hp), A1 = BULGE * r, A2 = Math.min(ROUGH * r, 0.09 * L2), Af = FLOOR * r;
  return {
    seed, x, y, z, r, bore, rN, b, H, f0, yaw, cs: Math.cos(yaw), sn: Math.sin(yaw), a1, a2, bv, c, yF, yC, top: yF + H,
    i1: 1 / a1, i2: 1 / a2, iv: 1 / bv, rmin: Math.min(a2, bv), kf: FILLET * H, hp,
    A1, A2, Af, At: A1 + A2, f1: 1 / L1, f2: 1 / L2, s2: (seed ^ 0x5bd1e995) | 0, s3: (seed ^ 0x1b873593) | 0,
    o1: 31.7 * u(3), o2: 17.3 * u(4), o3: 23.9 * u(5),
  };
}
// the box that holds its air: [x0, y0, z0, x1, y1, z1]
export function roomBox(S) { const R = S.a1 + S.At; return [S.x - R, S.yF - S.Af, S.z - R, S.x + R, S.top + S.At, S.z + R]; }

// the room's field at a point: negative in its air
export function roomDist(S, x, y, z) {
  const dx = x - S.x, dz = z - S.z, w = y - S.yC;
  const qx = (dx * S.cs + dz * S.sn) * S.i1, qy = w * S.iv, qz = (dz * S.cs - dx * S.sn) * S.i2;
  const k0 = Math.sqrt(qx * qx + qy * qy + qz * qz);
  let dE;
  if (k0 < 1e-6) dE = -S.rmin; else { const gx = qx * S.i1, gy = qy * S.iv, gz = qz * S.i2; dE = k0 * (k0 - 1) / Math.sqrt(gx * gx + gy * gy + gz * gz); }
  let dF = S.yF - y;
  const kf = S.kf, At = S.At;
  if (dF - S.Af >= dE + At + kf) {   // well under the floor's plane: the floor alone
    const af = dF < 0 ? -dF : dF, Af = S.Af;
    if (af < 6 * Af) { const t = af <= 2 * Af ? 1 : 1 - (af - 2 * Af) / (4 * Af); dF += Af * vnoise2(x * S.f1 + S.o3, z * S.f1 + S.o1, S.s3) * t * t * (3 - 2 * t); }
    return dF;
  }
  // the walls and roof: the lumps within two of their heights of the plain surface, the roughness within two of its own
  const A1 = S.A1, ad = dE < 0 ? -dE : dE;
  if (ad < 2 * A1) {
    const t = ad <= A1 ? 1 : 2 - ad / A1;
    dE -= A1 * vnoise3(x * S.f1 + S.o1, y * S.f1 + S.o2, z * S.f1 + S.o3, S.seed) * t * t * (3 - 2 * t);
    const A2 = S.A2, a2 = dE < 0 ? -dE : dE;
    if (a2 < 2 * A2) { const t2 = a2 <= A2 ? 1 : 2 - a2 / A2; dE -= A2 * vnoise3(x * S.f2 + S.o2, y * S.f2 + S.o3, z * S.f2 + S.o1, S.s2) * t2 * t2 * (3 - 2 * t2); }
  }
  { const af = dF < 0 ? -dF : dF, Af = S.Af;
    if (af < 6 * Af) { const t = af <= 2 * Af ? 1 : 1 - (af - 2 * Af) / (4 * Af); dF += Af * vnoise2(x * S.f1 + S.o3, z * S.f1 + S.o1, S.s3) * t * t * (3 - 2 * t); } }
  const hh = kf - Math.abs(dE - dF);   // the corner where the wall meets the floor, rounded
  return hh <= 0 ? Math.max(dE, dF) : Math.max(dE, dF) + hh * hh * 0.25 / kf;
}

// the room's walls and roof alone at a point (its lumps with them, no floor): negative inside them. What stops a body
// walking the floor (dig.js airIn), asked at the height of its feet.
export function roomWall(S, x, y, z) {
  const dx = x - S.x, dz = z - S.z, w = y - S.yC;
  const qx = (dx * S.cs + dz * S.sn) * S.i1, qy = w * S.iv, qz = (dz * S.cs - dx * S.sn) * S.i2;
  const k0 = Math.sqrt(qx * qx + qy * qy + qz * qz);
  if (k0 < 1e-6) return -S.rmin;
  const gx = qx * S.i1, gy = qy * S.iv, gz = qz * S.i2; let dE = k0 * (k0 - 1) / Math.sqrt(gx * gx + gy * gy + gz * gz);
  const A1 = S.A1, ad = dE < 0 ? -dE : dE;
  if (ad < 2 * A1) { const t = ad <= A1 ? 1 : 2 - ad / A1; dE -= A1 * vnoise3(x * S.f1 + S.o1, y * S.f1 + S.o2, z * S.f1 + S.o3, S.seed) * t * t * (3 - 2 * t); }
  return dE;
}

// the floor under (x, z) and the roof over it: null outside the room's footprint (no air in the column at the height
// of its widest ring). By bisection on the field: what the mesher draws, but for the tunnels' fillets.
export function roomFloor(S, x, z) {
  let hi = S.yC; if (roomDist(S, x, hi, z) >= 0) return null;
  let lo = S.yF - S.Af - 0.01;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (roomDist(S, x, m, z) < 0) hi = m; else lo = m; }
  return hi;
}
export function roomCeil(S, x, z) {
  let lo = S.yC; if (roomDist(S, x, lo, z) >= 0) return null;
  let hi = S.top + S.At + 0.01;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (roomDist(S, x, m, z) < 0) lo = m; else hi = m; }
  return lo;
}
// where the line from p (inside) to q first leaves the room: its fraction 0..1 along; 1 when q is inside too
export function roomExit(S, px, py, pz, qx, qy, qz, n = 24) {
  let t0 = 0;
  for (let i = 1; i <= n; i++) {
    const t = i / n; if (roomDist(S, px + (qx - px) * t, py + (qy - py) * t, pz + (qz - pz) * t) < 0) { t0 = t; continue; }
    let a = t0, b = t; for (let k = 0; k < 10; k++) { const m = (a + b) / 2; if (roomDist(S, px + (qx - px) * m, py + (qy - py) * m, pz + (qz - pz) * m) < 0) a = m; else b = m; }
    return b;
  }
  return 1;
}

// The room's surface as a closed grid of points for a silhouette (digDen.js): nu round by nv + 1 rings from the roof's
// crown to the floor's middle, each found along a ray from the middle of the room (x, yC, z) and written relative to
// it. Into `out` (Float32Array, nu * (nv + 1) * 3); returns it. roomGridIndex: its triangles.
export function roomGrid(S, nu, nv, out) {
  const cx = S.x, cy = S.yC, cz = S.z, far = S.a1 + S.bv + S.At + 0.02; let o = 0;
  for (let j = 0; j <= nv; j++) {
    const ph = Math.PI * j / nv, sy = Math.cos(ph), sr = Math.sin(ph);
    for (let i = 0; i < nu; i++) {
      const th = 2 * Math.PI * i / nu, ux = sr * Math.cos(th), uz = sr * Math.sin(th);
      let a = 0, b = far;
      for (let k = 0; k < 10; k++) { const m = (a + b) / 2; if (roomDist(S, cx + ux * m, cy + sy * m, cz + uz * m) < 0) a = m; else b = m; }
      out[o++] = ux * a; out[o++] = sy * a; out[o++] = uz * a;
    }
  }
  return out;
}
export function roomGridIndex(nu, nv) {
  const I = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + (i + 1) % nu, c = a + nu, d = b + nu; if (j > 0) I.push(a, c, b); if (j < nv - 1) I.push(b, c, d); }
  return I;
}
