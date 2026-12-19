import * as THREE from 'three';
import { float, vec2, vec3, vec4, texture, If, select, smoothstep, mix, abs, max } from 'three/tsl';
import { uniforms as atmo } from '../atmosphere.js';
import { su, st } from './shared.js';

// atmosphere.js csmShadow in TSL: shadows.js's three cascades, read with hardware compare (each tap a bilinear 2x2
// PCF), the sharpest cascade whose box holds the point, blended into the next over the box's outer 12 %; four taps
// (soft) or one. The maps are rendered by shadows.js's own Shadows (its update() scheduling, unchanged) through the
// WebGPU renderer (gpu/main.js), so atmo.csmMap0-2 and csmMatrix are the very objects the GLSL reads.
//
// The one difference is the renderer's coordinates. csmMatrix is BIAS * projection * view of the cascade camera. On
// the WebGPU backend three gives that camera a projection with depth in 0..1 (WebGPUCoordinateSystem), so the depth
// compared is 2 z - 1 there; on the WebGL2 fallback it is z, as in the GLSL. Both backends read a render target with
// v running down (on the fallback three's TextureNode flips v back for render-target and depth textures, which it
// draws upside down to match), so the map's uv is (x, 1 - y) on both. The four soft taps are offset before the flip,
// so they fall on the same texels as the GLSL's.
let z01 = true;
export function shadowCoordinates(renderer) { z01 = renderer.coordinateSystem === THREE.WebGPUCoordinateSystem; }

const BAND = 0.12;
const M = [0, 1, 2].map(i => su({ value: atmo.csmMatrix.value[i] }, 'mat4'));   // (the array's matrices are copied into, never replaced)
const comp = (v, i) => (i === 0 ? v.x : i === 1 ? v.y : v.z);
const maps = () => [st(atmo.csmMap0, 'depth'), st(atmo.csmMap1, 'depth'), st(atmo.csmMap2, 'depth')];

function tap(map, xy, z) {
  return texture(map, vec2(xy.x, xy.y.oneMinus())).compare(z01 ? z.mul(2.0).sub(1.0) : z);
}
function csmTap(i, c, soft) {
  const map = maps()[i];
  if (soft < 0.5) return tap(map, c.xy, c.z);
  const d = comp(su(atmo.csmInvSize), i);
  return tap(map, c.xy.add(vec2(-0.6, -1.4).mul(d)), c.z).add(tap(map, c.xy.add(vec2(1.4, -0.6).mul(d)), c.z))
    .add(tap(map, c.xy.add(vec2(0.6, 1.4).mul(d)), c.z)).add(tap(map, c.xy.add(vec2(-1.4, 0.6).mul(d)), c.z)).mul(0.25);
}
const csmCoord = (i, p, o) => M[i].mul(vec4(p.add(o.mul(comp(su(atmo.csmTexel), i))), 1.0)).xyz;
const csmEdge = c => { const a = abs(c.xy.sub(0.5)).mul(2.0); return select(c.z.greaterThan(1.0), float(2.0), max(a.x, a.y)); };

// 1 lit, 0 in a cast shadow. kN, kL, soft: numbers (as every GLSL caller passes them).
export function csmShadow(U, p, n, kN, kL, soft) {
  const strength = su(atmo.csmStrength), sunDir = su(atmo.sunDir);
  const s = float(1.0).toVar();
  If(strength.greaterThan(0.0), () => {
    const o = n.mul(kN).add(sunDir.mul(kL)).toVar();
    const c0 = csmCoord(0, p, o).toVar(), e0 = csmEdge(c0).toVar();
    If(e0.lessThan(1.0), () => {
      s.assign(csmTap(0, c0, soft));
      const b = smoothstep(1.0 - BAND, 1.0, e0).toVar();
      If(b.greaterThan(0.0), () => {
        const c1 = csmCoord(1, p, o).toVar(), t = float(1.0).toVar();
        If(csmEdge(c1).lessThan(1.0), () => { t.assign(csmTap(1, c1, soft)); });
        s.assign(mix(s, t, b));
      });
    }).Else(() => {
      const c1 = csmCoord(1, p, o).toVar(), e1 = csmEdge(c1).toVar();
      If(e1.lessThan(1.0), () => {
        s.assign(csmTap(1, c1, soft));
        const b = smoothstep(1.0 - BAND, 1.0, e1).toVar();
        If(b.greaterThan(0.0), () => {
          const c2 = csmCoord(2, p, o).toVar(), t = float(1.0).toVar();
          If(csmEdge(c2).lessThan(1.0), () => { t.assign(csmTap(2, c2, soft)); });
          s.assign(mix(s, t, b));
        });
      }).Else(() => {
        const c2 = csmCoord(2, p, o).toVar(), e2 = csmEdge(c2).toVar();
        If(e2.lessThan(1.0), () => { s.assign(mix(csmTap(2, c2, soft), 1.0, smoothstep(1.0 - BAND, 1.0, e2))); });
      });
    });
    s.assign(mix(1.0, s, strength));
  });
  return s;
}
