// fnTest.js's cases for terrain.js NOISE_GLSL and GROUND_GLSL against gpu/terrain.js, over textures of random texels
// (the same bytes on every renderer) and the module's own uniform objects.
import * as THREE from 'three';
import { vec2, vec3, vec4, float, floor, fract, uint } from 'three/tsl';
import { groundUniforms, ripUniforms, cliffUniforms, strataUniforms, GROUND_GLSL, NOISE_GLSL } from '../terrain.js';
import { detailUniforms } from '../groundDetail.js';
import { windUniforms } from '../wind.js';
import { uniforms as atmo } from '../atmosphere.js';
import { groundLib, hash, hash4, vnoise, vnoise2, rnoise, gHash2, gVnoise, gBare, gStrokes, gapQ } from './terrain.js';

// the sward's hash, noise and strokes, copied from terrain.js's FRAG (they live in its main shader, not GROUND_GLSL)
const SWARD_GLSL = /* glsl */`
  float gapQ(float p) { p = clamp(p, 0.001, 0.999); return 0.5 + 0.158 * 4.91 * (pow(p, 0.14) - pow(1.0 - p, 0.14)); }
  float gHash2(vec2 ij, uint s) { uint h = uint(int(ij.x)) * 374761393u + uint(int(ij.y)) * 668265263u + s * 982451653u;
    h = (h ^ (h >> 13)) * 1274126177u; return float(h ^ (h >> 16)) * (1.0 / 4294967296.0); }
  float gVnoise(vec2 p, uint s) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    float a = gHash2(i, s), b = gHash2(i + vec2(1.0, 0.0), s), c = gHash2(i + vec2(0.0, 1.0), s), d = gHash2(i + vec2(1.0, 1.0), s);
    return a + (b - a) * f.x + (c - a) * f.y + (a - b - c + d) * f.x * f.y; }
  float gBare(vec2 xn) { return 0.6 * gVnoise(xn / 11.0, 3u) + 0.4 * gVnoise(xn / 4.0, 4u); }
  // One lattice of blade strokes lying along dir: lanes W wide across it, cells L long along it, each lane's cells shifted
  // along by a hash so no row shows; each cell one blade of its own length and width, tapering to its tip. Returns the
  // blade's coverage at this pixel (aa: the pixel's width in lanes), t along it (0 root .. 1 tip) and a per-blade random.
  vec3 gStrokes(vec2 p, vec2 dir, float L, float W, float aa) {
    vec2 q = vec2(dot(p, dir), dot(p, vec2(-dir.y, dir.x))) / vec2(L, W);
    q.x += gHash2(vec2(floor(q.y), 7.0), 11u) * 4.0;
    vec2 i = floor(q), f = fract(q);
    vec3 h = vec3(gHash2(i, 21u), gHash2(i, 22u), gHash2(i, 23u));
    float t = f.x / (0.5 + 0.5 * h.x);
    if (t > 1.0) return vec3(0.0);
    float hw = 0.45 * (1.0 - 0.8 * t * t) * (0.65 + 0.35 * h.y);
    return vec3(clamp((hw - abs(f.y - 0.5)) / max(aa, 1e-3) + 0.5, 0.0, 1.0), t, h.z);
  }
  // The sward at this pixel from the photo's colour c: the shade floor (c, darker) under the strokes of the octaves that
  // still resolve at this footprint (foot: metres per pixel), each blade coloured by the palette's root-to-tip ratio to
`;

const U = { ...groundUniforms, ...windUniforms, ...atmo, ...detailUniforms, ...ripUniforms, ...cliffUniforms, ...strataUniforms, geoSlope: { value: 0 } };
let G = null;
const lib = () => (G ||= groundLib(U));
function rnd(seed) { let a = seed; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function tex(n, seed, { srgb = false, mips = true, nearest = false, f = r => r() * 255 } = {}) {
  const r = rnd(seed), d = new Uint8Array(n * n * 4);
  for (let i = 0; i < d.length; i++) d[i] = f(r, i & 3);
  const t = new THREE.DataTexture(d, n, n); t.needsUpdate = true;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = mips; t.minFilter = nearest ? THREE.NearestFilter : mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
  return t;
}
export async function setupGround() {
  const g = groundUniforms;
  g.map.value = tex(256, 1, { srgb: true }); g.masks.value = tex(256, 2); g.roads.value = tex(256, 3); g.canopyMap.value = tex(64, 4);
  g.seasonMap.value = tex(64, 5, { srgb: true, mips: false });
  // water codes: R zone 0..7 in the low bits, order bits above; G material 0..7; B level
  g.waterMap.value = tex(64, 6, { mips: false, nearest: true, f: (r, c) => c === 0 ? Math.floor(r() * 8) + 16 * Math.floor(r() * 8) : c === 1 ? Math.floor(r() * 8) : r() * 255 });
  g.waterOn.value = 1; g.waterPx.value = 64;
  g.contactAO.value = tex(64, 7, { mips: false });
  g.contactAOMatrix.value.set(1 / 4000, 0, 0, 0.5, 0, 0, 1 / 4000, 0.5, 0, 0, 0, 0, 0, 0, 0, 1);   // world xz -> uv over 4 km
  g.wxGround.value.set(0.4, 0.3, 0);
  g.groundGain.value.set(0.7, 0.72, 0.65); g.groundSat.value = 0.8;
  g.oakMix.value = 0.6; g.tileSize.value = 10000;
  for (const k of ['map', 'masks', 'roads', 'canopyMap', 'seasonMap', 'waterMap', 'contactAO']) g[k].value.onUpdate = null;
  return { uniforms: U, glsl: `${GROUND_GLSL}\n${NOISE_GLSL}\n${SWARD_GLSL}` };
}
const P = (g, s) => g.sub(0.5).mul(s);
const set = (o) => () => { for (const [k, v] of Object.entries(o)) U[k].value = v; };
export const CASES = [
  { name: 'gap.q', glsl: 'o = vec4(gapQ(g.x), gapQ(g.y * 0.01), gapQ(1.0 - g.y * 0.01), 0.0);', tsl: g => vec4(gapQ(g.x), gapQ(g.y.mul(0.01)), gapQ(g.y.mul(0.01).oneMinus()), 0.0) },
  { name: 'gap.cells', glsl: 'vec2 xn = (g - 0.5) * 9000.0 + vec2(4000.0, -3000.0); vec2 q = xn / 0.015; vec4 h = hash4(floor(q)); o = vec4(h.xy, fract(q).x, vnoise(vec2(xn.x * 8.0, xn.y * 90.0)));',
    tsl: g => { const xn = P(g, 9000.0).add(vec2(4000.0, -3000.0)).toVar(); const q = xn.div(0.015).toVar(); const h = hash4(floor(q)); return vec4(h.xy, fract(q).x, vnoise(vec2(xn.x.mul(8.0), xn.y.mul(90.0)))); } },
  { name: 'sward.hash', glsl: 'vec2 p = floor((g - 0.5) * 2000.0); o = vec4(gHash2(p, 3u), gHash2(p, 21u), gVnoise((g - 0.5) * 300.0, 3u), gBare((g - 0.5) * 900.0));',
    tsl: g => { const p = floor(P(g, 2000.0)).toVar(); return vec4(gHash2(p, uint(3)), gHash2(p, uint(21)), gVnoise(P(g, 300.0), uint(3)), gBare(P(g, 900.0))); } },
  { name: 'sward.strokes', glsl: 'vec2 p = (g - 0.5) * 40.0; o = vec4(gStrokes(p, normalize(vec2(0.6, 0.8)), 0.75, 0.12, 0.3), 0.0);',
    tsl: g => vec4(gStrokes(P(g, 40.0), vec2(0.6, 0.8).normalize(), float(0.75), float(0.12), float(0.3)), 0.0) },
  { name: 'noise.hash', glsl: 'vec2 p = floor((g - 0.5) * 100000.0); o = vec4(hash(p), hash4(p).xyz);',
    tsl: g => { const p = floor(P(g, 100000.0)).toVar(); return vec4(hash(p), hash4(p).xyz); } },
  { name: 'noise.vnoise', glsl: 'vec2 p = (g - 0.5) * 20000.0; o = vec4(vnoise(p * 0.37), vnoise2(p * 0.21), rnoise(p, 1.45, 9.1));',
    tsl: g => { const p = P(g, 20000.0).toVar(); return vec4(vnoise(p.mul(0.37)), vnoise2(p.mul(0.21)), rnoise(p, float(1.45), float(9.1))); } },
  { name: 'noise.rnoiseFine', glsl: 'vec2 p = (g - 0.5) * 3000.0; o = vec4(rnoise(p, 0.6, 0.22), rnoise(p + 3.7, 1.9, 0.8), rnoise(p, 0.73, 0.012), rnoise(p, 0.0, 7.0));',
    tsl: g => { const p = P(g, 3000.0).toVar(); return vec4(rnoise(p, float(0.6), float(0.22)), rnoise(p.add(3.7), float(1.9), float(0.8)), rnoise(p, float(0.73), float(0.012)), rnoise(p, float(0.0), float(7.0))); } },
  { name: 'ground.refl', glsl: 'vec3 c = vec3(g, 1.0 - g.x); o = vec4(groundRefl(c), 0.0);', tsl: g => vec4(lib().groundRefl(vec3(g, g.x.oneMinus())), 0.0) },
  { name: 'ground.waterTint', glsl: 'vec3 c = vec3(g, 0.4); float z = floor(g.x * 8.0); o = vec4(waterTintOf(z, c), z);',
    tsl: g => { const z = floor(g.x.mul(8.0)).toVar(); return vec4(lib().waterTintOf(z, vec3(g, 0.4)), z); } },
  { name: 'ground.water', glsl: 'o = vec4(groundWater(vec3(g, 0.4), g * 0.9 + 0.05), 0.0);', tsl: g => vec4(lib().groundWater(vec3(g, 0.4), g.mul(0.9).add(0.05)), 0.0) },
  { name: 'ground.weather', glsl: 'o = vec4(groundWeather(vec3(g, 0.4), g.y, g.x, 1.0 - g.y), 0.0);', tsl: g => vec4(lib().groundWeather(vec3(g, 0.4), g.y, g.x, g.y.oneMinus()), 0.0) },
  { name: 'ground.recolourSeason', before: set({ seasonOn: 1, imagery: 0 }), glsl: 'vec3 w = vec3(g, 0.3); o = vec4(groundRecolour(vec3(0.3, g), w, g, g.x * g.y), 0.0);',
    tsl: g => vec4(lib().groundRecolour(vec3(0.3, g), vec3(g, 0.3), g, g.x.mul(g.y)), 0.0) },
  { name: 'ground.recolourImagery', before: set({ seasonOn: 0, imagery: 1 }), glsl: 'vec3 w = vec3(g, 0.3); o = vec4(groundRecolour(vec3(0.3, g), w, g, 0.0), 0.0);',
    tsl: g => vec4(lib().groundRecolour(vec3(0.3, g), vec3(g, 0.3), g, float(0.0)), 0.0) },
  { name: 'ground.recolourHabitat', before: set({ seasonOn: 0, imagery: 0 }), glsl: 'vec3 w = vec3(g, 0.3); o = vec4(groundRecolour(vec3(0.3, g), w, g, 0.0), 0.0);',
    tsl: g => vec4(lib().groundRecolour(vec3(0.3, g), vec3(g, 0.3), g, float(0.0)), 0.0) },
  { name: 'ground.weightsLod0', glsl: 'o = vec4(groundWeights(g, 0.0), groundPave(g, 0.0));', tsl: g => vec4(lib().groundWeights(g, float(0.0)), lib().groundPave(g, float(0.0))) },
  { name: 'ground.weightsLod1.5', glsl: 'o = vec4(groundWeights(g, 1.5), groundPave(g, 1.5));', tsl: g => vec4(lib().groundWeights(g, float(1.5)), lib().groundPave(g, float(1.5))) },
  { name: 'ground.occlusion', glsl: 'vec3 p = vec3((g.x - 0.5) * 5000.0, 0.0, (g.y - 0.5) * 5000.0); o = vec4(groundSkyOcclusion(g), groundContactAO(p), groundUv(p));',
    tsl: g => { const p = vec3(g.x.sub(0.5).mul(5000.0), 0.0, g.y.sub(0.5).mul(5000.0)); return vec4(lib().groundSkyOcclusion(g), lib().groundContactAO(p), lib().groundUv(p)); } },
  { name: 'ground.albedoLod0', before: set({ seasonOn: 1 }), glsl: 'vec3 w; vec3 p = vec3(g.x * 10000.0, 0.0, -g.y * 10000.0); vec3 a = groundAlbedo(p, 0.0, w); o = vec4(a, w.r);',
    tsl: g => { const p = vec3(g.x.mul(10000.0), 0.0, g.y.mul(-10000.0)); const r = lib().groundAlbedo(p, float(0.0)); return vec4(r.c, r.w.r); } },
  { name: 'ground.albedoLod1', before: set({ seasonOn: 0, imagery: 1 }), glsl: 'vec3 w; vec3 p = vec3(g.x * 10000.0, 0.0, -g.y * 10000.0); vec3 a = groundAlbedo(p, 1.0, w); o = vec4(a, w.g);',
    tsl: g => { const p = vec3(g.x.mul(10000.0), 0.0, g.y.mul(-10000.0)); const r = lib().groundAlbedo(p, float(1.0)); return vec4(r.c, r.w.g); } },
];
export { gHash2, gVnoise, uint, vec2 };
