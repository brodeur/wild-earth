import { NodeMaterial } from 'three/webgpu';
import { Fn, Discard, float, vec2, vec3, vec4, attribute, positionGeometry, cameraProjectionMatrix, cameraViewMatrix,
  normalize, cross, dot, sqrt, max, mix, clamp, pow, fract, sin, distance, select, int } from 'three/tsl';
import { uniforms as atmo } from '../atmosphere.js';
import { su, sa } from './shared.js';

// impostors.js on the WebGPU page (docs/webgpu-port.md, module 4). The client's own Impostors (its records, chunks,
// rebuilds, season and uniform objects) drawn by node materials that read its very uniform objects; each is the GLSL
// the WebGL client compiles, in its own order of operations.
// NOT YET USED OR CHECKED (2026-12-19): farGrowth and the far casters' material are written, the far draw is not; the
// page builds no far tier yet ("Module 4, the far tier: where it stands" in the doc says what it needs).

// GROWTH_GLSL's constants (impostors.js RING, CROWN_EASE, GROW_W, GROW_H, CAST_KEEP: module-private there)
const RING = 250, CROWN_EASE = 600, GROW_W = 0.72, GROW_H = 0.28, CAST_KEEP = 0.5;
// GLSL smoothstep written out: farGrowth's `alive` takes it with its edges reversed (keep, keep * 0.88), which GLSL and
// WGSL leave undefined and Metal's built-in need not honour; the formula is what both clients' compilers emit
const sstep = (e0, e1, x) => { const t = clamp(x.sub(e0).div(e1.sub(e0)), 0.0, 1.0); return t.mul(t).mul(float(3.0).sub(t.mul(2.0))); };
const hsh = n => fract(sin(n).mul(43758.5453123));

// GROWTH_GLSL farGrowth: a far tree's growth with distance d from the eye (x width and y height multipliers, z alive,
// w variety). U: the Impostors' uniform objects; hr: the tree's hrange; k2: a further thinning (the casters' CAST_KEEP).
// Returns a vec4 var (0 when the tree is dropped, as the GLSL's early return).
export function farGrowth(U, d, rank, hr, k2) {
  const thin = su(U.thin), nearRadius = su(U.nearRadius), crownKeep = su(U.crownKeep);
  const keep = select(d.lessThan(thin.x), float(1.0), pow(thin.x.div(d), thin.y).mul(mix(1.0, crownKeep, sstep(thin.x, thin.x.add(CROWN_EASE), d)))).mul(k2).toVar();
  const shrubFar = hr.z.mul(sstep(nearRadius.add(RING), nearRadius.add(1000.0), d)).toVar();
  keep.mulAssign(float(1.0).sub(shrubFar.mul(0.5)));
  const alive = sstep(keep, keep.mul(0.88), rank).toVar();
  const v = sstep(nearRadius.add(RING), nearRadius.add(1450.0), d);
  const seed = fract(rank.mul(7919.131)).mul(100.0).toVar(), r1 = hsh(seed.mul(12.9898).add(1.0)), r2 = hsh(seed.mul(78.233).add(2.0));
  const hMul = mix(1.0, mix(hr.x, hr.y, r1), v).mul(pow(keep, -GROW_H)).mul(shrubFar.mul(0.5).add(1.0)).mul(alive);
  const wMul = mix(1.0, r2.mul(0.3).add(0.85), v).mul(pow(keep, -GROW_W)).mul(shrubFar.mul(2.0).add(1.0)).mul(alive);
  return select(alive.lessThanEqual(0.0), vec4(0.0), vec4(wMul, hMul, alive, v)).toVar();
}

// CASTER_VERT / CASTER_FRAG: each far impostor beyond the hand-over as a sun-facing ellipse of its crown (crowns: one
// Vector4 per baked tree, made by shadows.js), into the largest cascade. far: the client's Impostors. Its uniforms are
// read in the vertex stage only (the fragment reads none: a render-group uniform in the fragment stage of a material drawn
// in several renders a frame costs GPU time, docs/webgpu-port.md), and the instance records are the casterMesh's own
// interleaved buffer (iPos, iA).
export function farCasterMaterial(far, crowns) {
  const U = far.uniforms, crown = sa({ value: crowns }, 'vec4'), hrange = sa(U.hrange, 'vec4');
  const eye = su(U.eye), handEye = su(U.handEye), hand = su(U.hand), sunDir = su(atmo.sunDir);
  const m = new NodeMaterial(); m.colorWrite = false; m.side = 2; m.name = 'gpu far caster';   // (DoubleSide)
  const vQ = vec2(positionGeometry.x.mul(2.0), positionGeometry.y.mul(2.0).sub(1.0)).toVarying('vQ');
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), iA = attribute('iA', 'vec4');
    const base = iPos.xyz.toVar(), s = iA.x, rank = iA.z, ti = int(iA.y.add(0.5)).toVar();
    const g = select(distance(base.xz, handEye.xz).lessThanEqual(hand.x), vec4(0.0),
      farGrowth(U, distance(base.xz, eye.xz), rank, hrange.element(ti), CAST_KEEP)).toVar();
    const cb = crown.element(ti).toVar();
    const R = cb.z.mul(s).mul(g.x).mul(iA.w), Hh = cb.y.mul(s).mul(g.y);
    const C = base.add(vec3(0.0, cb.x.mul(s).mul(g.y), 0.0));
    const right = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir).add(vec3(1e-4, 0.0, 0.0))).toVar(), up = cross(sunDir, right).toVar();
    const ce = up.y, ev = sqrt(Hh.mul(Hh).mul(ce).mul(ce).add(R.mul(R).mul(max(float(1.0).sub(ce.mul(ce)), 0.0))));
    const p = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(C.add(right.mul(vQ.x.mul(R))).add(up.mul(vQ.y.mul(ev))), 1.0));
    return select(g.z.lessThanEqual(0.0), vec4(2.0, 2.0, 2.0, 1.0), p);
  })();
  m.fragmentNode = Fn(() => { Discard(dot(vQ, vQ).greaterThan(1.0)); return vec4(1.0); })();
  return m;
}
