import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import { float, vec2, vec3, vec4, texture, If, select, smoothstep, mix, abs, max, uv, uniform, renderGroup, cameraProjectionMatrix, cameraViewMatrix } from 'three/tsl';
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
// a csmMatrix point's z as the GLSL has it (the map's stored depth): 2 z - 1 on the WebGPU backend, z on the fallback
export const csmDepth = z => (z01 ? z.mul(2.0).sub(1.0) : z);

// The planar shadows' clip position (animalModels.js planarShadowMaterial: gl_Position = projectionMatrix * viewMatrix * w,
// w the posed point dropped onto the plane in world coordinates, kilometres from the origin). (P * V) * w in float32
// cancels kilometres down to the eye distance in clip z, so each vertex's depth carries several depth steps of rounding
// (a centimetre or two at 130 m), and the polygon offset's slope term, taken over the squashed body's sliver triangles, multiplies
// that noise; which fringe fragments pass the ground's depth is decided by it. The game's noise is that of its own matrix:
// three's WebGL projection, then ANGLE's (z + w) / 2 to Metal's 0..1 depth. On the WebGPU backend three's camera holds a
// 0..1 projection, whose z row rounds otherwise, so the fringe came out otherwise (docs/webgpu-port.md, "The animals'
// WebGPU-only residues"). Here the WebGPU backend takes the GL matrix (three's own formula with WebGLCoordinateSystem,
// every other element the camera's) and the same conversion, as the game's program runs; the fallback is unchanged.
// ?aplz=0 on the page: three's own matrix, as before (to compare).
const PLZ = typeof location === 'undefined' || new URLSearchParams(location.search).get('aplz') !== '0';
const PGL = new THREE.Matrix4();
const glProjection = uniform(PGL).setGroup(renderGroup).onRenderUpdate(({ camera }) => {
  PGL.copy(camera.projectionMatrix); const e = PGL.elements, n = camera.near, f = camera.far;
  if (camera.isPerspectiveCamera) { e[10] = -(f + n) / (f - n); e[14] = (-2 * f * n) / (f - n); } else { e[10] = -2 / (f - n); e[14] = -(f + n) / (f - n); }
  return PGL;
});
export function planarClip(w) {
  if (!z01 || !PLZ) return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  const c = glProjection.mul(cameraViewMatrix).mul(w).toVar();
  return vec4(c.x, c.y, c.z.add(c.w).mul(0.5), c.w);
}

const BAND = 0.12;
const M = [0, 1, 2].map(i => su({ value: atmo.csmMatrix.value[i] }, 'mat4'));   // (the array's matrices are copied into, never replaced)
const comp = (v, i) => (i === 0 ? v.x : i === 1 ? v.y : v.z);
const maps = () => [st(atmo.csmMap0, 'depth'), st(atmo.csmMap1, 'depth'), st(atmo.csmMap2, 'depth')];

// A compare tap that also builds in a vertex stage. r186.1's builders emit a depth compare in the fragment stage only
// (both generateTextureCompare refuse any other), but both languages have one that runs anywhere: WGSL's
// textureSampleCompareLevel (level 0, the same filtered 2x2 compare) and GLSL ES 3.0's texture(sampler2DShadow) in a vertex
// shader (the GL client's own per-vertex taps). So a per-vertex caller takes its tap where the GLSL does; in a fragment
// stage the snippet is three's own.
function anyStage(node) {
  const own = node.generateSnippet;
  node.generateSnippet = function (builder, tp, uv, level, bias, depth, cmp, ...rest) {
    if (cmp !== null && builder.shaderStage !== 'fragment' && !depth) {
      return builder.renderer.backend.isWebGPUBackend ? `textureSampleCompareLevel( ${tp}, ${tp}_sampler, ${uv}, ${cmp} )` : `texture( ${tp}, vec3( ${uv}, ${cmp} ) )`;
    }
    return own.call(this, builder, tp, uv, level, bias, depth, cmp, ...rest);
  };
  return node;
}
function tap(map, xy, z) {
  return anyStage(texture(map, vec2(xy.x, xy.y.oneMinus())).compare(z01 ? z.mul(2.0).sub(1.0) : z));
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

// 1 lit, 0 in a cast shadow. kN, kL, soft: numbers (as every GLSL caller passes them). In a vertex stage as in a
// fragment one (anyStage above): the GLSL's per-vertex callers take it per vertex.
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

// shadows.js's contact AO discs (AO_VERT / AO_FRAG) as a node material, for its top-down map (an RG half-float target,
// max-blended): a = strength * (1 - d)^1.6 over the disc, d the distance from its centre in radii, written to r and g.
// The GLSL lays the plane flat in its vertex shader (m[3] + mat3(m) * (x, 0, -y)); here the plane geometry is turned
// flat once (aoDiscGeometry), and the instance matrix does the rest, which is the same sum. fragmentNode bypasses
// lighting, tone mapping and the colour space, as the GLSL's raw gl_FragColor does.
export const aoStrength = uniform(0.45);
export function aoDiscMaterial() {
  const m = new NodeMaterial();
  const q = uv().mul(2.0).sub(1.0), a = aoStrength.mul(max(float(1.0).sub(q.length()), 0.0).pow(1.6));
  m.fragmentNode = vec4(a, a, 0.0, 1.0);
  m.transparent = true; m.blending = THREE.CustomBlending; m.blendEquation = THREE.MaxEquation;
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.depthTest = false; m.depthWrite = false;
  return m;
}
export function aoDiscGeometry(r) { return new THREE.PlaneGeometry(2 * r, 2 * r).rotateX(-Math.PI / 2); }

