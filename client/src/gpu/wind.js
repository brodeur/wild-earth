import { vec2, float, floor, fract, sin, cos, dot, mix, smoothstep } from 'three/tsl';
import { windUniforms } from '../wind.js';
import { su } from './shared.js';

// wind.js WIND_GLSL in TSL, over the same windUniforms (time, windDir, windStrength).
export const windTime = () => su(windUniforms.time), windDir = () => su(windUniforms.windDir), windStrength = () => su(windUniforms.windStrength);

export const wHash = p => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
export function wNoise(p) {
  const i = floor(p).toVar(), f0 = fract(p), f = f0.mul(f0).mul(f0.mul(-2).add(3)).toVar();
  return mix(mix(wHash(i), wHash(i.add(vec2(1, 0))), f.x), mix(wHash(i.add(vec2(0, 1))), wHash(i.add(vec2(1, 1))), f.x), f.y);
}
// Gust field: about 0.15 in a lull to 1.25 in a gust (WIND_GLSL gust).
export function gust(p) {
  const t = windTime();
  const slow = wNoise(p.sub(windDir().mul(t).mul(4.0)).mul(0.045));
  const o1 = sin(dot(p, vec2(0.21, 0.13)).sub(t.mul(1.9))).mul(cos(dot(p, vec2(-0.07, 0.17)).sub(t.mul(1.3))));
  const o2 = sin(dot(p, vec2(0.53, -0.41)).sub(t.mul(3.7)));
  return float(0.15).add(smoothstep(0.25, 0.85, slow).mul(0.85)).add(o1.mul(0.16)).add(o2.mul(0.06));
}
