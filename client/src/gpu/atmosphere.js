import { vec2, vec3, float, abs, max, min, clamp, mix, smoothstep, exp, sqrt, length, dot, select, texture } from 'three/tsl';
import { uniforms as atmo, CLOUD_LAYERS } from '../atmosphere.js';
import { su, st } from './shared.js';

// atmosphere.js ATMOSPHERE_GLSL (and its CLOUD_FIELD_GLSL) in TSL, over the same `uniforms` objects. Each function
// builds the same expression as its GLSL namesake; the two that kept state in a GLSL global return it instead
// (cloudShapeAt returns the billow with the shape; atmoSplit returns the transmittance its inscatter needs).
// The cascaded shadow lookup (csmShadow) is in gpu/shadows.js.
export const A = new Proxy({}, { get: (_, k) => su(atmo[k]) });
export const cloudNoiseLod = (u, l) => l === null ? texture(cloudNoise(), u) : texture(cloudNoise(), u).level(l);
export const cloudNoise = () => st(atmo.cloudNoise), cloudMap = () => st(atmo.cloudMap);

// rotGLSL in atmosphere.js: mat2(c, s, -s, c) with each entry printed to 6 decimals; M * p written out
const r6 = v => +v.toFixed(6);
export const rotOf = a => [r6(Math.cos(a)), r6(Math.sin(a))];
export const rot = (p, [c, s]) => vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)));
export const inv = k => +(1 / CLOUD_LAYERS[k][0]).toExponential(6);
const R = Object.fromEntries(Object.keys(CLOUD_LAYERS).map(k => [k, rotOf(CLOUD_LAYERS[k][1])]));

// ---- the cloud field (CLOUD_FIELD_GLSL)
export function cloudLarge(p) {
  const cov = texture(cloudNoise(), rot(p, R.cover).mul(inv('cover')).add(A.cloudOfsA.xy)).r;
  const w = texture(cloudNoise(), rot(p, R.warp).mul(inv('warp')).add(A.cloudOfsA.zw)).gb.sub(0.5);
  return vec3(w.mul(900.0), cov.sub(0.5).mul(0.7).add(A.cloudCover));
}
// { x: the shape (relative to the threshold), d: the billow (GLSL's cloudBillow) }
export function cloudShapeAt(p, L) {
  const q = p.add(L.xy).toVar();
  const b = texture(cloudNoise(), rot(q, R.base).mul(inv('base')).add(A.cloudOfsB.xy)).r;
  const d = texture(cloudNoise(), rot(q, R.detail).mul(inv('detail')).add(A.cloudOfsB.zw)).a.toVar();
  const x = b.add(L.z).sub(A.cloudShape.x).toVar();
  return { x: x.sub(d.oneMinus().mul(mix(0.22, 0.1, smoothstep(0.0, 0.2, x)))), d };
}
export const cloudBodyAt = (p, L) => texture(cloudNoise(), rot(p.add(L.xy), R.base).mul(inv('base')).add(A.cloudOfsB.xy)).r.add(L.z).sub(A.cloudShape.x);
export function cloudCover0(x0) { const x = max(x0, 0.0).toVar(); return exp(x.negate().mul(A.cloudShape.y).sub(x.mul(x).mul(400.0))).oneMinus(); }

// ---- cloud shadows
export function atmoCloudDensity(xz) {
  const uv = xz.mul(A.cloudBakeInv).add(A.cloudOffset).toVar(), e = abs(uv.sub(0.5)).mul(2.0);
  return texture(cloudMap(), uv).r.mul(smoothstep(0.85, 1.0, max(e.x, e.y)).oneMinus());
}
export function cloudOnly(worldPos) {
  const s = A.sunDir;
  const xz = worldPos.xz.add(s.xz.mul(A.cloudHeight.sub(worldPos.y)).div(max(s.y, 0.12)));
  return float(1.0).sub(A.cloudStrength.mul(atmoCloudDensity(xz)));
}

// ---- aerial perspective
export const atmoLum = c => dot(c, vec3(0.2126, 0.7152, 0.0722));
export function atmoMieLobe(v) {
  const d = float(1.64).sub(dot(v, A.sunDir).mul(1.6)).toVar();
  return clamp(float(1.0).div(d.mul(sqrt(d))).sub(A.hazePhase.y).mul(A.hazePhase.z), 0.0, 1.0);
}
export const atmoLobe = v => mix(clamp(dot(v, A.sunDir).mul(0.5).div(A.hazePhase.w).add(0.5), 0.0, 1.0), atmoMieLobe(v), A.hazePhase.x);
export const atmoSky = v => mix(A.skyHorizon, A.skySun, atmoLobe(v));
export function atmoDepth(k, dist, ry, cameraY) {
  const t = k.mul(ry).toVar();
  const f = select(abs(t).greaterThan(1e-3), exp(t.negate()).oneMinus().div(t), float(1.0).sub(t.mul(0.5)));
  return dist.mul(exp(k.negate().mul(cameraY.sub(A.hazeBase)))).mul(f);
}
export function atmoT(r, cameraY) {
  const dist = length(r).toVar();
  return exp(A.hazeRayleigh.mul(atmoDepth(A.hazeRayleighFalloff, dist, r.y, cameraY))
    .add(A.hazeDensity.mul(atmoDepth(A.hazeHeightFalloff, dist, r.y, cameraY)).mul(vec3(0.92, 1.0, 1.08))).negate());
}
export const atmoContrast = (k, T) => float(1.0).sub(A.hazeContrast.mul(clamp(k, 0.0, 1.0).oneMinus()).mul(T));
// GLSL's atmoTransmittance + atmoInscatter pair (ATMO_SPLIT_K, default 0.12): T, and inscatter(v) for that T
export function atmoSplit(r, cameraY, splitK = 0.12) {
  const T = atmoT(r, cameraY).toVar();
  return { T, inscatter: v => atmoSky(v).mul(atmoContrast(float(splitK), T.g)) };
}
export function atmosphereApply(color, worldPos, cameraPos) {
  const c = color.toVar(), r = worldPos.sub(cameraPos).toVar();
  const T = atmoT(r, cameraPos.y).toVar();
  const S = atmoSky(r.div(max(length(r), 1e-3))).toVar();
  return c.mul(T).add(S.mul(T.oneMinus()).mul(atmoContrast(atmoLum(c).div(max(atmoLum(S), 1e-3)), T.g)));
}
