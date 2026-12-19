// The trees' cases of the function test page (fnTest.js): treegen.js's LEAF_WAVE_GLSL and bark noise against
// gpu/treegen.js over a grid, at three wind strengths (a breeze, a fresh wind, a gale), the time held at fnTest's 37.3.
import { vec3, vec4, float, fract, sin } from 'three/tsl';
import { windUniforms } from '../wind.js';
import { CROWN_SWAY, CROWN_FLEX, LEAF_WAVE_GLSL } from '../treegen.js';
import * as TT from './treegen.js';

export const TREE_GLSL = `${LEAF_WAVE_GLSL}
  vec2 barkHash2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
  float barkH3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float barkVN(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(barkH3(i), barkH3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(barkH3(i + vec3(0.0, 1.0, 0.0)), barkH3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
               mix(mix(barkH3(i + vec3(0.0, 0.0, 1.0)), barkH3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(barkH3(i + vec3(0.0, 1.0, 1.0)), barkH3(i + vec3(1.0)), f.x), f.y), f.z);
  }
`;
export const TREE_UNIFORMS = { crownSway: CROWN_SWAY, crownFlex: CROWN_FLEX };

// a crown point (rel to the plant's base, up to 15 m up and 6 m out), its card's rank and the gust's slow factor, from g
const REL_GLSL = 'vec3 rel = vec3((g.x - 0.5) * 12.0, g.y * 15.0, (g.y - 0.5) * 8.0 + sin(g.x * 9.0) * 2.0); float rank = fract(g.x * 7.31 + g.y * 3.17); float slow = fract(g.x * 3.7 + g.y * 5.3);';
const rel = g => vec3(g.x.sub(0.5).mul(12.0), g.y.mul(15.0), g.y.sub(0.5).mul(8.0).add(sin(g.x.mul(9.0)).mul(2.0))).toVar();
const rank = g => fract(g.x.mul(7.31).add(g.y.mul(3.17))).toVar();
const slowOf = g => fract(g.x.mul(3.7).add(g.y.mul(5.3))).toVar();

const winds = [['breeze', 0.25], ['fresh', 0.45], ['gale', 0.9]];
let held = null;   // the wind as it was, put back after each case (the cases run once per renderer, the others between)
const at = s => () => { held ||= [windUniforms.windStrength.value, windUniforms.windDir.value.clone()]; windUniforms.windStrength.value = s; windUniforms.windDir.value.set(0.8, -0.6); };
const back = () => { if (held) { windUniforms.windStrength.value = held[0]; windUniforms.windDir.value.copy(held[1]); held = null; } };

export const TREE_CASES = [
  ...winds.map(([w, s]) => ({ name: `tree.tiers.${w}`, after: back, before: at(s),
    glsl: 'o = vec4(windMs() * 0.1 + g.x * 0.0, windLeaves(), windLimbs(), windTrunks());',
    tsl: g => vec4(TT.windMs().mul(0.1).add(g.x.mul(0.0)), TT.windLeaves(), TT.windLimbs(), TT.windTrunks()) })),
  ...winds.map(([w, s]) => ({ name: `tree.leafWave.${w}`, after: back, before: at(s),
    glsl: 'vec3 wp = vec3((g.x - 0.5) * 400.0 + 5000.0, 120.0 + g.y * 30.0, (g.y - 0.5) * 400.0 - 5000.0); float gate, slow; float wave = leafWave(wp, fract(g.x * 13.7), gate, slow); o = vec4(wave, gate, slow, leafShimmer(wave, gate, fract(g.y * 11.3)));',
    tsl: g => { const wp = vec3(g.x.sub(0.5).mul(400.0).add(5000.0), g.y.mul(30.0).add(120.0), g.y.sub(0.5).mul(400.0).sub(5000.0)).toVar();
      const L = TT.leafWave(wp, fract(g.x.mul(13.7))); const wave = L.wave.toVar(), gate = L.gate.toVar();
      return vec4(wave, gate, L.slow, TT.leafShimmer(wave, gate, fract(g.y.mul(11.3)))); } })),
  ...winds.map(([w, s]) => ({ name: `tree.sway.${w}`, after: back, before: at(s),
    glsl: `${REL_GLSL} float m = crownMicro(rel, rank); o = vec4(crownSwayW(rel, m, slow, rank, 1.0) * 10.0, m);`,
    tsl: g => { const r = rel(g), k = rank(g), sl = slowOf(g); const m = TT.crownMicro(r, k).toVar(); return vec4(TT.crownSwayW(r, m, sl, k, 1).mul(10.0), m); } })),
  ...winds.map(([w, s]) => ({ name: `tree.twigFlex.${w}`, after: back, before: at(s),
    glsl: `${REL_GLSL} o = vec4(crownFlexW(rel, slow, fract(g.y * 5.1)), crownSwayW(rel, crownMicro(rel, 0.5), slow, 0.5, 0.0).x * 10.0);`,
    tsl: g => { const r = rel(g), sl = slowOf(g); return vec4(TT.crownFlexW(r, sl, fract(g.y.mul(5.1))), TT.crownSwayW(r, TT.crownMicro(r, float(0.5)), sl, float(0.5), 0).x.mul(10.0)); } })),
  { name: 'tree.crownLocal', after: back, before: at(0.45),
    glsl: 'mat4 M = mat4(vec4(0.6 + g.x, 0.0, 0.48, 0.0), vec4(0.0, 0.68 + g.y, 0.0, 0.0), vec4(-0.48, 0.0, 0.6 + g.x, 0.0), vec4(5124.5, 474.4, -5056.5, 1.0)); vec3 d = vec3(g.y - 0.3, 0.2, g.x * 0.5); o = vec4(crownLocal(M, d), 0.0);',
    tsl: g => { const I = [vec4(g.x.add(0.6), 0.0, 0.48, 0.0), vec4(0.0, g.y.add(0.68), 0.0, 0.0), vec4(-0.48, 0.0, g.x.add(0.6), 0.0), vec4(5124.5, 474.4, -5056.5, 1.0)];
      return vec4(TT.crownLocal(I, vec3(g.y.sub(0.3), 0.2, g.x.mul(0.5))), 0.0); } },
  { name: 'tree.plantHash', after: back, before: at(0.45),
    glsl: 'vec3 p = vec3((g.x - 0.5) * 10000.0 + 5000.0, 0.0, (g.y - 0.5) * 10000.0 - 5000.0); vec3 plantH = fract(p.xzx * vec3(0.1031, 0.1030, 0.0973)); plantH += dot(plantH, plantH.yxz + 33.33); plantH = fract((plantH.xxy + plantH.yxx) * plantH.zyx); o = vec4(plantH, fract(dot(p.xz, vec2(0.1031, 0.1173))));',
    tsl: g => { const p = vec3(g.x.sub(0.5).mul(10000.0).add(5000.0), 0.0, g.y.sub(0.5).mul(10000.0).sub(5000.0)).toVar(); return vec4(TT.plantHash(p), TT.plantPhase(p)); } },
  { name: 'tree.barkNoise', after: back, before: at(0.45),
    glsl: 'vec3 p = vec3(g * 37.0, g.x * g.y * 11.0); o = vec4(barkVN(p), barkH3(p * 3.1), barkHash2(g * 91.0));',
    tsl: g => { const p = vec3(g.mul(37.0), g.x.mul(g.y).mul(11.0)).toVar(); return vec4(TT.barkVN(p), TT.barkH3(p.mul(3.1)), TT.barkHash2(g.mul(91.0))); } },
];
