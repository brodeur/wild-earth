import * as THREE from 'three';
import { NodeMaterial, MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, If, Discard, float, vec2, vec3, vec4, attribute, positionGeometry, cameraProjectionMatrix, cameraViewMatrix, cameraPosition,
  modelWorldMatrix, normalize, cross, dot, sqrt, max, min, mix, clamp, pow, fract, sin, cos, atan, floor, mod, abs, length, distance,
  smoothstep, select, int, texture, dFdx, fwidth, frontFacing, uniform, varyingProperty } from 'three/tsl';
import { dFdy } from './flipy.js';
import { uniforms as atmo } from '../atmosphere.js';
import { CROWN_FLEX } from '../treegen.js';
import { VIEWS, SIDE_VIEWS, ALPHA_REF } from '../impostorBake.js';
import { su, sa, st, Table } from './shared.js';
import { clientOutput } from './output.js';
import { atmoSplit, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { windTrunks, windLimbs, windSlow, crownFlexW } from './treegen.js';
import { ditherN } from './vegetation.js';

// impostors.js on the WebGPU page (docs/webgpu-port.md, module 4, the far tier). The client's own Impostors (its records,
// chunks, rebuilds, season and uniform objects, its atlas baked by its own code in a WebGL context of its own) drawn by
// node materials that read its very uniform objects; each is the GLSL the WebGL client compiles, in its own order of
// operations: farMaterial (VERT / FRAG, the ring's and the far sectors' variants, with and without NEEDLE),
// farCasterMaterial (CASTER_VERT / CASTER_FRAG) and farGrowth (GROWTH_GLSL), which both share.
//
// One change of place, not of value: the GLSL takes the cascaded shadow per tree in the vertex shader (cloudShadow:
// csmShadow with one compare tap). A depth compare is fragment-only in r186.1's TSL on both backends (WGSL has
// textureSampleCompareLevel, but three emits only textureSampleCompare, and refuses any other stage), so the vertex
// stage passes the tree's point (constant over the quad) and the fragment takes the same single tap there; the cloud
// shadow stays per vertex. The sun term is linear in it, so the product is the GLSL's to rounding.

// GROWTH_GLSL's constants (impostors.js RING, CROWN_EASE, GROW_W, GROW_H, CAST_KEEP, NEEDLE_FADE: module-private there)
const RING = 250, CROWN_EASE = 600, GROW_W = 0.72, GROW_H = 0.28, CAST_KEEP = 0.5, NEEDLE_FADE = [900, 1500];
// GLSL smoothstep written out: farGrowth's `alive` takes it with its edges reversed (keep, keep * 0.88), which GLSL and
// WGSL leave undefined and Metal's built-in need not honour; the formula is what both clients' compilers emit
const sstep = (e0, e1, x) => { const t = clamp(x.sub(e0).div(e1.sub(e0)), 0.0, 1.0); return t.mul(t).mul(float(3.0).sub(t.mul(2.0))); };
const hsh = n => fract(sin(n).mul(43758.5453123));
const OUTSIDE = vec4(2.0, 2.0, 2.0, 1.0);

// GROWTH_GLSL farGrowth: a far tree's growth with distance d from the eye (x width and y height multipliers, z alive,
// w variety). U: the Impostors' uniform objects (thin, nearRadius, crownKeep); hr: the tree's hrange; k2: a further
// thinning (the casters' CAST_KEEP). Returns a vec4 var (0 when the tree is dropped, as the GLSL's early return).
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

// VERT's choice of what a quad shows (inside a Fn): the side quads of the crossed band, the billboard with the two
// nearest of eight views (4..7 the mirrors of 0..3) and the blend between them, or the cap. quad: position.z (0, 1 the
// side quads, 2 the cap); toCam: the unit direction to the eye (xz); rot: the tree's rotation; crossed: null for the
// billboard material (its condition is `true`), else the node `d > mix(thin.z, thin.w, r5)`. Returns vars: the quad's
// axes (vR right, vU up, vF out of the view), the two views and their mirrors, the blend, and `dead` (1 where the GLSL
// returns early: a billboard's second quad).
export function farView({ quad, toCam, rot, crossed }) {
  const cr = cos(rot), sr = sin(rot), lx = vec3(cr, 0.0, sr.negate()).toVar(), lz = vec3(sr, 0.0, cr).toVar();   // the tree's local +x and +z
  const vR = vec3(0.0).toVar(), vF = vec3(0.0).toVar(), vU = vec3(0.0, 1.0, 0.0).toVar();
  const view0 = float(0.0).toVar(), view1 = float(0.0).toVar(), blend = float(0.0).toVar(), m0 = float(1.0).toVar(), m1 = float(1.0).toVar(), dead = float(0.0).toVar();
  const billboard = () => {
    If(quad.greaterThan(0.5), () => { dead.assign(1.0); });   // billboard: one quad
    vR.assign(vec3(toCam.y, 0.0, toCam.x.negate()));
    const f = mod(atan(toCam.x, toCam.y).sub(rot).div(0.78539816), 8.0).toVar(), k0 = floor(f).toVar(), k1 = mod(k0.add(1.0), 8.0).toVar();
    blend.assign(f.sub(k0));
    view0.assign(mod(k0, 4.0)); m0.assign(select(k0.greaterThanEqual(4.0), float(-1.0), float(1.0)));   // views 4..7 are 0..3 seen from behind: mirrored
    view1.assign(mod(k1, 4.0)); m1.assign(select(k1.greaterThanEqual(4.0), float(-1.0), float(1.0)));
  };
  const side = q => {
    const a = q.lessThan(0.5);
    vR.assign(select(a, lx, lz.negate())); view0.assign(select(a, float(0.0), float(2.0))); view1.assign(view0);
  };
  If(quad.lessThan(1.5), () => {
    if (crossed === null) billboard();
    else If(crossed, billboard).Else(() => side(quad));
  }).Else(() => {
    vR.assign(lx); vU.assign(lz.negate()); vF.assign(vec3(0.0, 1.0, 0.0)); view0.assign(SIDE_VIEWS); view1.assign(SIDE_VIEWS);
  });
  // vF of the billboard (toCam) and of the side quads (lz, lx): vR turned a quarter about up, set here, not in their
  // branches as VERT does, because WebGPU on Metal (Chrome, r186.1) left it at zero on the side quads when it was assigned
  // there, by selects or by an If of its own, though the WGSL three emits reads right (the function grid's far.view.vF)
  If(quad.lessThan(1.5), () => { vF.assign(vec3(vR.z.negate(), 0.0, vR.x)); });
  return { lx, lz, vR, vU, vF, view0, view1, blend, m0, m1, dead };
}
// VERT's trim of the quad to the covered part of its view(s): the corner's atlas-cell uv (a mirrored view's u range is
// flipped). ext(view): the tree's extent vec4 for a view (vext[ti * VIEWS + view]); corner: position.xy.
export function farTrim(S, ext, corner) {
  const e0 = ext(int(S.view0)).toVar(), e1 = ext(int(S.view1)).toVar();
  const x0 = select(S.m0.greaterThan(0.0), e0.xy, vec2(1.0).sub(e0.yx)).toVar(), x1 = select(S.m1.greaterThan(0.0), e1.xy, vec2(1.0).sub(e1.yx)).toVar();
  return vec2(select(corner.x.lessThan(0.0), min(x0.x, x1.x), max(x0.y, x1.y)), select(corner.y.lessThan(0.5), min(e0.z, e1.z), max(e0.w, e1.w))).toVar();
}
// VERT cellUv: a view's uv in the atlas grid (tree: the baked tree's index as the float the record holds)
export function cellUv(tree, view, uv, grid) {
  const idx = tree.mul(VIEWS).add(view).toVar();
  return vec2(mod(idx, grid.x), floor(idx.div(grid.x))).add(clamp(uv, 0.002, 0.998)).div(grid);
}
// the two views' atlas uvs for a corner (VERT's vUv)
export const farUv = (S, tree, uv, grid) => vec4(cellUv(tree, S.view0, vec2(select(S.m0.greaterThan(0.0), uv.x, uv.x.oneMinus()), uv.y), grid),
  cellUv(tree, S.view1, vec2(select(S.m1.greaterThan(0.0), uv.x, uv.x.oneMinus()), uv.y), grid));

// The far uniforms' small arrays (frame, vext, hrange, tint, needle, needleTint, leafT: 7 arrays, up to 64 + 320 + ... vec4s)
// packed into one uniform buffer (shared.js Table), one per Impostors; the vec3 arrays as vec4 (.xyz).
const TABLES = new WeakMap();
function farTable(U) {
  let t = TABLES.get(U);
  if (!t) {
    const T = new Table();
    t = Object.fromEntries(['frame', 'vext', 'hrange', 'tint', 'needle', 'needleTint', 'leafT'].map(k => [k, T.add(U[k], 'vec4')]));
    TABLES.set(U, t);
  }
  return t;
}

// VERT / FRAG as a node material. far: the client's Impostors; billboard: the far sectors' variant (BILLBOARD), else the
// ring's; needle: the NEEDLE variant (Impostors.update compiles it where trees can be nearer than NEEDLE_ON).
export function farMaterial(far, { billboard = false, needle = false } = {}) {
  const U = far.uniforms, T = farTable(U);
  const eye = su(U.eye), hand = su(U.hand), handEye = su(U.handEye), thin = su(U.thin), grid = su(U.grid), CF = su(CROWN_FLEX);
  // swayPx: half the target's height, set by each sector mesh's onBeforeRender (which WebGPURenderer calls before the
  // object's uniforms update), so read per object
  const swayPx = uniform(600).onObjectUpdate(() => U.swayPx.value);
  const V = {
    midShare: varyingProperty('float', 'vMidShare'), uv: varyingProperty('vec4', 'vUv'), mirror: varyingProperty('vec2', 'vMirror'),
    blend: varyingProperty('float', 'vBlend'), R: varyingProperty('vec3', 'vR'), Up: varyingProperty('vec3', 'vU'), F: varyingProperty('vec3', 'vF'),
    fade: varyingProperty('float', 'vFade'), tint: varyingProperty('vec3', 'vTint'), sun: varyingProperty('vec3', 'vSun'),
    hazeT: varyingProperty('vec3', 'vHazeT'), hazeS: varyingProperty('vec3', 'vHazeS'), sky: varyingProperty('vec4', 'vSky'),
    shP: varyingProperty('vec3', 'vShadowP'), needle: varyingProperty('vec4', 'vNeedle'),
  };
  const m = new MeshBasicNodeMaterial(); m.side = THREE.DoubleSide; m.alphaToCoverage = true;
  m.name = `gpu far ${billboard ? 'sectors' : 'ring'}${needle ? ' needle' : ''}`;
  m.vertexNode = Fn(() => {
    // position.xy: quad corner (x -0.5..0.5, y 0..1); position.z: 0, 1 the side quads, 2 the cap
    const iPos = attribute('iPos', 'vec4'), iA = attribute('iA', 'vec4');
    const base = iPos.xyz.toVar(), rot = iPos.w.toVar(), s = iA.x.toVar(), rank = iA.z.toVar(), seed = fract(rank.mul(7919.131)).mul(100.0).toVar();
    const ti = int(iA.y.add(0.5)).toVar(), fr = T.frame.element(ti).toVar(), hr = T.hrange.element(ti).toVar();
    const d = distance(base.xz, eye.xz).toVar();
    V.midShare.assign(clamp(hand.x.add(hand.y).sub(distance(base.xz, handEye.xz)).div(hand.y.mul(2.0)), 0.0, 1.0));   // the mid tree's share (FRAG keeps the rest)
    const g = farGrowth(U, d, rank, hr, 1.0);
    const v = g.w.toVar(), hMul = g.y.toVar(), wMul = g.x.toVar();
    const r3 = hsh(seed.mul(37.719).add(3.0)), r4 = hsh(seed.mul(93.989).add(4.0)), r5 = hsh(seed.mul(51.137).add(5.0)), r6 = hsh(seed.mul(23.417).add(6.0)), r7 = hsh(seed.mul(67.351).add(7.0)).toVar();
    const W = fr.x.mul(s).mul(wMul).mul(iA.w).toVar(), H = fr.y.mul(s).mul(hMul).toVar(), y0 = fr.z.mul(s).mul(hMul).toVar();
    const lean = v.mul(r3.sub(0.5)).mul(0.16), ld = r4.mul(6.2831853).toVar();
    const leanV = vec2(cos(ld), sin(ld)).mul(lean).toVar();   // horizontal shift per metre of height
    const toCam = normalize(eye.xz.sub(base.xz).add(vec2(1e-4, 0.0))).toVar();
    const quad = positionGeometry.z;
    const S = farView({ quad, toCam, rot, crossed: billboard ? null : d.greaterThan(mix(thin.z, thin.w, r5)) });
    const uv = farTrim(S, k => T.vext.element(ti.mul(VIEWS).add(k)), positionGeometry.xy);
    const p = vec3(0.0).toVar(), fade = float(1.0).toVar();
    If(quad.lessThan(1.5), () => {
      const hy = y0.add(uv.y.mul(H)).toVar(), q = base.add(S.vR.mul(uv.x.sub(0.5).mul(W))).add(vec3(0.0, hy, 0.0)).toVar(), k = max(hy, 0.0);
      p.assign(vec3(q.x.add(leanV.x.mul(k)), q.y, q.z.add(leanV.y.mul(k))));
    }).Else(() => {
      const cy = fr.w.mul(s).mul(hMul).toVar(), q = base.add(S.lx.mul(uv.x.sub(0.5).mul(W))).sub(S.lz.mul(uv.y.sub(0.5).mul(W))).add(vec3(0.0, cy, 0.0)).toVar();
      p.assign(vec3(q.x.add(leanV.x.mul(cy)), q.y, q.z.add(leanV.y.mul(cy))));
      fade.mulAssign(smoothstep(0.1, 0.3, abs(normalize(eye.sub(p)).y)));   // edge-on from the side: hidden
      If(fade.lessThanEqual(0.0), () => { S.dead.assign(1.0); });
    });
    // the wind's lean, as the mid tree's: faded in by the reach of the tree's top on screen in px
    If(windTrunks().greaterThan(0.0), () => {
      const wb = modelWorldMatrix.mul(vec4(base, 1.0)).xyz.toVar();
      const tk = windTrunks().toVar(), top = y0.add(H).toVar();
      const reach = CF.x.mul(windLimbs().mul(0.25).add(tk.mul(3.0))).mul(float(1.0).add(CF.z).add(tk.mul(0.4))).mul(top).mul(min(top, 6.0)).div(6.0);
      const k = smoothstep(1.0, 2.0, reach.mul(swayPx).mul(cameraProjectionMatrix.element(1).y).div(max(distance(wb, cameraPosition), 1.0))).toVar();
      If(k.greaterThan(0.0), () => {
        const wv = modelWorldMatrix.mul(vec4(p, 1.0)).xyz.toVar(), sl = windSlow(wv);
        p.addAssign(k.mul(crownFlexW(p.sub(base), sl, fract(dot(wb.xz, vec2(0.1031, 0.1173))))));
      });
    });
    V.uv.assign(farUv(S, iA.y, uv, grid));
    V.mirror.assign(vec2(S.m0, S.m1)); V.blend.assign(S.blend); V.fade.assign(fade);
    V.R.assign(S.vR); V.Up.assign(S.vU); V.F.assign(S.vF);
    // per tree, not per pixel: the cloud shadow on the sun (the cast shadow is taken at the same point in the fragment,
    // see the header), a stand shadow (none at the hand-over), and the haze as transmittance and in-scatter
    const r = base.add(vec3(0.0, y0.add(H.mul(0.5)), 0.0)).sub(eye).toVar();
    V.shP.assign(eye.add(r));
    V.sun.assign(su(atmo.sunLight).mul(cloudOnly(eye.add(r))).mul(float(1.0).sub(v.mul(0.4))));
    const si = int(hr.w.add(0.5)).toVar();
    V.sky.assign(vec4(T.leafT.element(si).xyz, float(1.0).sub(v.mul(0.15))));   // the light through broadleaves; w: some of the sky light
    const split = atmoSplit(r, eye.y);
    V.hazeT.assign(split.T); V.hazeS.assign(split.inscatter(r.div(max(length(r), 1e-3))).mul(vec3(1.0).sub(split.T)));
    V.tint.assign(T.tint.element(si).xyz.mul(r6.mul(0.14).add(0.93)).mul(vec3(r7.sub(0.5).mul(0.06).add(1.0), 1.0, float(1.0).sub(r7.sub(0.5).mul(0.06)))));
    if (needle) {   // the needle light (pines), faded with the view distance as on the real pines; rgb before the cast shadow
      const nd = T.needle.element(si).mul(float(1.0).sub(smoothstep(NEEDLE_FADE[0], NEEDLE_FADE[1], length(r)))).toVar();
      const back = clamp(dot(normalize(r), su(atmo.sunDir)), 0.0, 1.0).toVar(), b2 = back.mul(back).toVar(), glow = T.needleTint.element(si).xyz.toVar();
      V.needle.assign(vec4(V.sun.mul(nd.y.mul(nd.w).mul(back.mul(0.25).add(b2.mul(0.75).mul(b2))).mul(glow).add(nd.z.mul(b2).mul(nd.w.mul(0.65).add(0.35)).mul(mix(vec3(1.0), glow, 0.6)))), nd.x));
    }
    const pos = cameraProjectionMatrix.mul(cameraViewMatrix).mul(modelWorldMatrix.mul(vec4(p, 1.0)));
    return select(V.midShare.greaterThanEqual(1.0).or(g.z.lessThanEqual(0.0)).or(S.dead.greaterThan(0.5)), OUTSIDE, pos);
  })();
  const albedo = st(U.albedoMap), normalMap = st(U.normalMap), sunDir = su(atmo.sunDir), aSky = su(atmo.ambientSky), aGround = su(atmo.ambientGround);
  m.outputNode = clientOutput(Fn(() => {
    // gradients first: the normal fetches run after the discards
    const dx0 = dFdx(V.uv.xy).toVar(), dy0 = dFdy(V.uv.xy).toVar(), dx1 = dFdx(V.uv.zw).toVar(), dy1 = dFdy(V.uv.zw).toVar();
    const c = mix(texture(albedo, V.uv.xy), texture(albedo, V.uv.zw), V.blend).toVar();
    // alpha to coverage, sharpened to about one pixel of soft edge at any mip level
    const a = c.a.sub(ALPHA_REF).div(max(fwidth(c.a), 1e-4)).add(0.5).toVar();
    Discard(a.lessThanEqual(0.0));
    const lodN = ditherN().toVar();
    Discard(lodN.lessThan(V.midShare).or(V.fade.lessThan(1.0).and(lodN.greaterThanEqual(V.fade))));   // the mid tree's pixels; the cap's edge-on fade
    const n0 = texture(normalMap, V.uv.xy).grad(dx0, dy0).xyz.mul(2.0).sub(1.0).toVar(), n1 = texture(normalMap, V.uv.zw).grad(dx1, dy1).xyz.mul(2.0).sub(1.0).toVar();
    const n = mix(vec3(n0.x.mul(V.mirror.x), n0.yz), vec3(n1.x.mul(V.mirror.y), n1.yz), V.blend).toVar();
    const N = V.R.mul(n.x).add(V.Up.mul(n.y)).add(V.F.mul(n.z.mul(select(frontFacing, float(1.0), float(-1.0))))).toVar();   // the mean normal: shorter where it spreads
    // the sun: a smooth max of the mean normal's term and its spread, with the pines' wrap; the cast shadow at the tree's point
    const cs = csmShadow(null, V.shP, vec3(0.0), 0.0, 2.0, 0.0).toVar(), sunC = V.sun.mul(cs).toVar();
    const w = needle ? V.needle.a : float(0.0);
    const l2 = dot(N, N), mm = dot(N, sunDir).add(w).div(float(1.0).add(w)).toVar();
    const q = sqrt(mm.mul(mm).add(max(0.0, float(1.0).sub(l2)).mul(0.25))).toVar(), sun = mm.add(q).mul(0.5);
    const irr = sunC.mul(sun.add(V.sky.xyz.mul(q.sub(mm).mul(0.5))))
      .add(mix(aGround, aSky, N.y.mul(0.5).add(0.5)).add(V.sky.xyz.mul(mix(aGround, aSky, float(0.5).sub(N.y.mul(0.5))))).mul(V.sky.w)).toVar();
    if (needle) irr.addAssign(V.needle.rgb.mul(cs).mul(float(1.0).sub(smoothstep(ALPHA_REF, 1.0, c.a))));
    const col = c.rgb.mul(V.tint).mul(irr).mul(0.3183099);
    return vec4(col.mul(V.hazeT).add(V.hazeS), clamp(a, 0.0, 1.0));
  })());
  return m;
}

// The far tier on the page: the Impostors' sector meshes drawn by farMaterial (the ring and the far sectors, each with
// or without the needle light as Impostors.update leaves its own materials' NEEDLE define), their instance buffers made
// static (r186.1's WebGPU path re-uploads a DynamicDrawUsage buffer on every render; rebuild() sets needsUpdate when it
// fills them, and a sector whose buffer grows gets a new geometry, made static at the next sync). sync() before each
// render.
export function portFar(far) {
  const cache = new Map(), variant = kind => { const needle = 'NEEDLE' in far.materials[kind].defines, key = kind + needle;
    if (!cache.has(key)) cache.set(key, farMaterial(far, { billboard: kind === 'far', needle })); return cache.get(key); };
  const sync = () => {
    for (const mesh of [...far.sectors, far.casterMesh]) {
      const buf = mesh.geometry.attributes.iPos.data;
      if (buf.usage !== THREE.StaticDrawUsage) buf.setUsage(THREE.StaticDrawUsage);
      if (mesh !== far.casterMesh) { const m = variant(mesh.kind); if (mesh.material !== m) mesh.material = m; }
    }
  };
  sync();
  return { sync, materials: cache };
}

// CASTER_VERT / CASTER_FRAG: each far impostor beyond the hand-over as a sun-facing ellipse of its crown (crowns: one
// Vector4 per baked tree, made by shadows.js), into the largest cascade. far: the client's Impostors. Its uniforms are
// read in the vertex stage only (the fragment reads none: a render-group uniform in the fragment stage of a material drawn
// in several renders a frame costs GPU time, docs/webgpu-port.md), and the instance records are the casterMesh's own
// interleaved buffer (iPos, iA).
// CASTER_VERT's sun-facing ellipse for a crown of half-width R and half-height Hh: its axes (right, up: across the
// sun's ray) and its half-extent along up (the ellipsoid's outline seen from the sun)
export function farCasterAxes(sunDir, R, Hh) {
  const right = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir).add(vec3(1e-4, 0.0, 0.0))).toVar(), up = cross(sunDir, right).toVar();
  const ce = up.y, ev = sqrt(Hh.mul(Hh).mul(ce).mul(ce).add(R.mul(R).mul(max(float(1.0).sub(ce.mul(ce)), 0.0))));
  return { right, up, ev };
}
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
    const { right, up, ev } = farCasterAxes(sunDir, R, Hh);
    const p = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(C.add(right.mul(vQ.x.mul(R))).add(up.mul(vQ.y.mul(ev))), 1.0));
    return select(g.z.lessThanEqual(0.0), vec4(2.0, 2.0, 2.0, 1.0), p);
  })();
  m.fragmentNode = Fn(() => { Discard(dot(vQ, vQ).greaterThan(1.0)); return vec4(1.0); })();
  return m;
}
