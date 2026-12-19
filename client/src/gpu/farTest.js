// The far tier's cases of the function test page (fnTest.js): impostors.js VERT's choice of view (the billboard's two
// nearest of eight views and their blend, the crossed band's side quads, the cap), its trim of the quad to the views'
// extents and its atlas cell, and GROWTH_GLSL's farGrowth, against gpu/impostors.js's farView, farTrim, cellUv, farUv
// and farGrowth. GROWTH_GLSL is the client's own chunk; VERT's lines live inside its main(), so they are written out
// here as they stand there (the early return of a billboard's second quad as `dead`). Four baked trees with made-up
// extents, the real thinning (radius 1500: thin 1750, 0.7, 1650, 1950), an atlas grid of 16 x 19 cells.
import * as THREE from 'three';
import { vec2, vec3, vec4, float, int, floor, fract, sin, cos, normalize, mix, select, step } from 'three/tsl';
import { GROWTH_GLSL } from '../impostors.js';
import { VIEWS, SIDE_VIEWS } from '../impostorBake.js';
import { su, Table } from './shared.js';
import { farGrowth, farView, farTrim, cellUv, farUv, farCasterAxes } from './impostors.js';

const NT = 4;
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const U = {
  hrange: { value: Array.from({ length: NT }, () => new THREE.Vector4()) },
  nearRadius: { value: 1500 }, thin: { value: new THREE.Vector4(1750, 0.7, 1650, 1950) }, crownKeep: { value: 0.7 },
  vext: { value: Array.from({ length: NT * VIEWS }, () => new THREE.Vector4(0.05 + 0.4 * rnd(), 0.55 + 0.4 * rnd(), 0.1 * rnd(), 0.85 + 0.15 * rnd())) },
  grid: { value: new THREE.Vector2(16, 19) },
};
export const FAR_UNIFORMS = U;
const T = new Table(), VX = T.add(U.vext, 'vec4');

export const FAR_GLSL = `
  #define NT ${NT}
  ${GROWTH_GLSL}
  uniform vec4 vext[NT * ${VIEWS}]; uniform vec2 grid;
  vec2 cellUv(float tree, float view, vec2 uv) {
    float idx = tree * ${VIEWS.toFixed(1)} + view;
    return (vec2(mod(idx, grid.x), floor(idx / grid.x)) + clamp(uv, 0.002, 0.998)) / grid;
  }
  struct FarView { vec3 vR; vec3 vU; vec3 vF; float view0; float view1; float blend; float m0; float m1; float dead; };
  FarView farViewG(float quad, vec2 toCam, float rot, bool crossed) {
    FarView s; s.vR = vec3(0.0); s.vF = vec3(0.0); s.vU = vec3(0.0, 1.0, 0.0);
    s.view0 = 0.0; s.view1 = 0.0; s.blend = 0.0; s.m0 = 1.0; s.m1 = 1.0; s.dead = 0.0;
    float cr = cos(rot), sr = sin(rot);
    vec3 lx = vec3(cr, 0.0, -sr), lz = vec3(sr, 0.0, cr);
    if (quad < 1.5) {
      if (crossed) {
        if (quad > 0.5) s.dead = 1.0;
        s.vR = vec3(toCam.y, 0.0, -toCam.x); s.vF = vec3(toCam.x, 0.0, toCam.y);
        float f = mod((atan(toCam.x, toCam.y) - rot) / 0.78539816, 8.0), k0 = floor(f), k1 = mod(k0 + 1.0, 8.0);
        s.blend = f - k0;
        s.view0 = mod(k0, 4.0); s.m0 = k0 >= 4.0 ? -1.0 : 1.0;
        s.view1 = mod(k1, 4.0); s.m1 = k1 >= 4.0 ? -1.0 : 1.0;
      } else {
        s.vR = quad < 0.5 ? lx : -lz; s.vF = quad < 0.5 ? lz : lx; s.view0 = s.view1 = quad < 0.5 ? 0.0 : 2.0;
      }
    } else {
      s.vR = lx; s.vU = -lz; s.vF = vec3(0.0, 1.0, 0.0); s.view0 = s.view1 = ${SIDE_VIEWS.toFixed(1)};
    }
    return s;
  }
  vec2 farTrimG(FarView s, int ti, vec2 corner) {
    vec4 e0 = vext[ti * ${VIEWS} + int(s.view0)], e1 = vext[ti * ${VIEWS} + int(s.view1)];
    vec2 x0 = s.m0 > 0.0 ? e0.xy : 1.0 - e0.yx, x1 = s.m1 > 0.0 ? e1.xy : 1.0 - e1.yx;
    return vec2(corner.x < 0.0 ? min(x0.x, x1.x) : max(x0.y, x1.y), corner.y < 0.5 ? min(e0.z, e1.z) : max(e0.w, e1.w));
  }
`;

// from g: the quad (thirds of the grid's rows: side quad 0, 1, the cap), the direction to the eye all the way round,
// the tree's rotation (-3..9 rad: mod of negatives), the distance and r5 for the crossed / billboard switch, a corner
const IN_GLSL = `float quad = min(floor(g.y * 3.0), 2.0); float a = g.x * 6.2831853 + 0.37; vec2 toCam = normalize(vec2(sin(a), cos(a)));
  float rot = fract(g.y * 3.0) * 12.0 - 3.0, d = 1500.0 + fract(g.x * 5.0) * 600.0, r5 = fract(g.y * 17.3);
  bool crossed = d > mix(thin.z, thin.w, r5); int ti = int(fract(g.x * 7.0) * 4.0);
  vec2 corner = vec2(fract(g.x * 31.0) < 0.5 ? -0.5 : 0.5, fract(g.y * 29.0) < 0.5 ? 0.0 : 1.0);`;
const inputs = g => {
  const thin = su(U.thin), a = g.x.mul(6.2831853).add(0.37);
  const quad = g.y.mul(3.0).floor().min(2.0).toVar(), toCam = normalize(vec2(sin(a), cos(a))).toVar();
  const rot = fract(g.y.mul(3.0)).mul(12.0).sub(3.0).toVar(), d = fract(g.x.mul(5.0)).mul(600.0).add(1500.0).toVar(), r5 = fract(g.y.mul(17.3));
  const crossed = d.greaterThan(mix(thin.z, thin.w, r5)), ti = int(fract(g.x.mul(7.0)).mul(4.0)).toVar();
  const corner = vec2(select(fract(g.x.mul(31.0)).lessThan(0.5), float(-0.5), float(0.5)), select(fract(g.y.mul(29.0)).lessThan(0.5), float(0.0), float(1.0))).toVar();
  return { quad, toCam, rot, crossed, ti, corner };
};
const view = (g, billboard) => { const I = inputs(g); return { I, S: farView({ quad: I.quad, toCam: I.toCam, rot: I.rot, crossed: billboard ? null : I.crossed }) }; };
const trim = ({ I, S }) => farTrim(S, k => VX.element(I.ti.mul(VIEWS).add(k)), I.corner);

// a distance 1..6001 m, the rank, the tree's height range (and a shrub flag on about a third)
const GROW_GLSL = 'float d = g.x * 6000.0 + 1.0, rank = g.y; vec4 hr = vec4(0.94 + 0.05 * fract(g.x * 9.1), 1.06, step(0.7, fract(g.y * 13.7 + g.x * 3.1)), 0.0);';
const grow = (g, k2) => farGrowth(U, g.x.mul(6000.0).add(1.0), g.y, vec4(fract(g.x.mul(9.1)).mul(0.05).add(0.94), 1.06, step(0.7, fract(g.y.mul(13.7).add(g.x.mul(3.1)))), 0.0), float(k2));

export const FAR_CASES = [
  { name: 'far.view.billboard', glsl: `${IN_GLSL} FarView s = farViewG(quad, toCam, rot, true); o = vec4(s.view0, s.view1, s.blend, s.m0 * 2.0 + s.m1 + s.dead * 8.0);`,
    tsl: g => { const { S } = view(g, true); return vec4(S.view0, S.view1, S.blend, S.m0.mul(2.0).add(S.m1).add(S.dead.mul(8.0))); } },
  { name: 'far.view.crossed', glsl: `${IN_GLSL} FarView s = farViewG(quad, toCam, rot, crossed); o = vec4(s.view0, s.view1, s.blend, s.m0 * 2.0 + s.m1 + s.dead * 8.0);`,
    tsl: g => { const { S } = view(g, false); return vec4(S.view0, S.view1, S.blend, S.m0.mul(2.0).add(S.m1).add(S.dead.mul(8.0))); } },
  { name: 'far.view.axes', glsl: `${IN_GLSL} FarView s = farViewG(quad, toCam, rot, crossed); o = vec4(s.vR.x + s.vR.z * 3.0, s.vF.x + s.vF.z * 3.0 + s.vF.y * 7.0, s.vU.y + s.vU.z * 3.0, s.vR.y);`,
    tsl: g => { const { S } = view(g, false); return vec4(S.vR.x.add(S.vR.z.mul(3.0)), S.vF.x.add(S.vF.z.mul(3.0)).add(S.vF.y.mul(7.0)), S.vU.y.add(S.vU.z.mul(3.0)), S.vR.y); } },
  { name: 'far.view.vF', glsl: `${IN_GLSL} FarView s = farViewG(quad, toCam, rot, crossed); o = vec4(s.vF, quad);`,
    tsl: g => { const { I, S } = view(g, false); return vec4(S.vF, I.quad); } },
  { name: 'far.trim', glsl: `${IN_GLSL} FarView s = farViewG(quad, toCam, rot, crossed); vec2 uv = farTrimG(s, ti, corner); o = vec4(uv, cellUv(float(ti), s.view0, uv));`,
    tsl: g => { const V = view(g, false), uv = trim(V); return vec4(uv, cellUv(float(V.I.ti), V.S.view0, uv, su(U.grid))); } },
  { name: 'far.uv.billboard', glsl: `${IN_GLSL} FarView s = farViewG(quad, toCam, rot, true); vec2 uv = farTrimG(s, ti, corner);
      o = vec4(cellUv(float(ti), s.view0, vec2(s.m0 > 0.0 ? uv.x : 1.0 - uv.x, uv.y)), cellUv(float(ti), s.view1, vec2(s.m1 > 0.0 ? uv.x : 1.0 - uv.x, uv.y)));`,
    tsl: g => { const V = view(g, true), uv = trim(V); return farUv(V.S, float(V.I.ti), uv, su(U.grid)); } },
  // CASTER_VERT's sun-facing ellipse: its axes and its extent along `up`, for a sun all round and from 3 to 87 degrees
  // up, crowns 1-10 m wide and 2-22 m tall
  { name: 'far.caster.axes', glsl: `float az = g.x * 6.2831853, el = 0.05 + g.y * 1.47; vec3 sunDir = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el));
      float R = 1.0 + g.x * 9.0, Hh = 2.0 + g.y * 20.0;
      vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir) + vec3(1e-4, 0.0, 0.0)), up = cross(sunDir, right);
      float ce = up.y, ev = sqrt(Hh * Hh * ce * ce + R * R * max(1.0 - ce * ce, 0.0));
      o = vec4(right.x + right.z * 3.0, up.x + up.y * 3.0 + up.z * 7.0, ev, right.y);`,
    tsl: g => { const az = g.x.mul(6.2831853), el = g.y.mul(1.47).add(0.05);
      const sunDir = vec3(cos(az).mul(cos(el)), sin(el), sin(az).mul(cos(el))).toVar();
      const { right, up, ev } = farCasterAxes(sunDir, g.x.mul(9.0).add(1.0), g.y.mul(20.0).add(2.0));
      return vec4(right.x.add(right.z.mul(3.0)), up.x.add(up.y.mul(3.0)).add(up.z.mul(7.0)), ev, right.y); } },
  { name: 'far.growth', glsl: `${GROW_GLSL} o = farGrowth(d, 1.0, rank, hr, 1.0);`, tsl: g => grow(g, 1.0) },
  { name: 'far.growth.cast', glsl: `${GROW_GLSL} o = farGrowth(d, 1.0, rank, hr, 0.5);`, tsl: g => grow(g, 0.5) },
];
