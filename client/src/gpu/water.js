import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import {
  Fn, If, Loop, Continue, float, int, uint, vec2, vec3, vec4, mat2, attribute, varyingProperty, positionGeometry, cameraPosition,
  cameraProjectionMatrix, cameraViewMatrix, modelWorldMatrix, normalize, dot, max, min, clamp, mix, smoothstep, step, length,
  fract, floor, sin, pow, exp, sqrt, abs, reflect, fwidth, mod, texture, select, Discard,
} from 'three/tsl';
import { uniforms as atmo } from '../atmosphere.js';
import { su, st } from './shared.js';
import { clientOutput } from './output.js';
import { atmoSky, atmoContrast, atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { waterMeshes, WATER_PARTS } from './waterSums.js';

// water.js on the WebGPU page (docs/webgpu-port.md, module 9): the client's own Water (its ponds, streams, dry beds, white
// water walk and emergent rocks, built by its own code from the tile, unchanged) drawn by node materials. Each material is
// the GLSL the WebGL client compiles for it (water.js VERT with WATER_FRAG or BED_FRAG, FOAM_GLSL and NOISE_GLSL from
// waterfall.js), written out in the same order with the same constants, reading the material's own `{ value }` uniforms
// (water.uniforms, the per-material ones, the atmosphere's) through gpu/shared.js. A GLSL ternary on the `pond` uniform,
// which is fixed per material, is taken when the material is made; every other uniform stays a uniform.

const A = new Proxy({}, { get: (_, k) => su(atmo[k]) });

// ---- NOISE_GLSL (waterfall.js), pure: emitted once as shader functions
export const wHash = Fn(([p]) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453)), { p: 'vec2', return: 'float' });
export const wNoise = Fn(([p]) => {
  const i = floor(p).toVar(), f = fract(p).toVar(), u = f.mul(f).mul(float(3.0).sub(f.mul(2.0))).toVar();
  return mix(mix(wHash(i), wHash(i.add(vec2(1, 0))), u.x), mix(wHash(i.add(vec2(0, 1))), wHash(i.add(vec2(1, 1))), u.x), u.y);
}, { p: 'vec2', return: 'float' });

// ---- FOAM_GLSL (waterfall.js): rHash exact in uint; foamN pure; foamField and foamCut read uTime and foamTune, passed in
export const rHash = Fn(([k, seed]) => {
  const x = uint(k.add(0.5)).mul(uint(2654435761)).add(uint(seed.add(0.5)).mul(uint(2246822519))).toVar();
  x.assign(x.bitXor(x.shiftRight(uint(15)))); x.assign(x.mul(uint(2246822507)));
  x.assign(x.bitXor(x.shiftRight(uint(13)))); x.assign(x.mul(uint(3266489909)));
  x.assign(x.bitXor(x.shiftRight(uint(16))));
  return float(x.bitAnd(uint(0xFFFFFF))).div(16777216.0);
}, { k: 'float', seed: 'float', return: 'float' });
const inv = v => float(1.0).div(v);   // the GLSL's `1.0 / 1.5` constants, written as the GLSL writes them
export const foamN = Fn(([q]) => {
  const a = wNoise(q.mul(vec2(inv(1.5), inv(0.38)))).toVar();
  const b = wNoise(q.mul(vec2(inv(0.55), inv(0.17))).add(3.3)).toVar();
  return a.mul(0.6).add(float(1.0).sub(abs(b.mul(2.0).sub(1.0))).mul(0.4));
}, { q: 'vec2', return: 'float' });
export const foamField = Fn(([q, sp, t]) => {
  const T = 3.0, p1 = fract(t.div(T)).toVar(), p2 = fract(p1.add(0.5)).toVar(), wA = float(1.0).sub(abs(p1.mul(2.0).sub(1.0))).toVar();
  const n1 = foamN(q.sub(vec2(sp.mul(T).mul(p1), 0.0))).toVar(), n2 = foamN(q.sub(vec2(sp.mul(T).mul(p2), 0.0)).add(vec2(13.7, 4.1))).toVar();
  const n = wA.mul(n1.sub(0.5)).add(float(1.0).sub(wA).mul(n2.sub(0.5))).toVar();
  return float(0.5).add(n.div(sqrt(wA.mul(wA).add(float(1.0).sub(wA).mul(float(1.0).sub(wA))))));
}, { q: 'vec2', sp: 'float', t: 'float', return: 'float' });
export const foamCut = Fn(([n, cov0, tune]) => {
  const cov = clamp(cov0.mul(tune.x), 0.0, 1.0).toVar();
  const th = tune.y.sub(tune.z.mul(cov)).toVar();
  return smoothstep(th.sub(0.06), th.add(0.04), n).mul(smoothstep(0.0, 0.05, cov));
}, { n: 'float', cov0: 'float', tune: 'vec4', return: 'float' });

// ---- WATER_FRAG's ripples (uTime passed in)
const rippleP = Fn(([q, speed, fine, ph, t]) => {
  const a = q.mul(vec2(inv(0.9), inv(2.2))).sub(vec2(speed.mul(1.1).mul(ph), 0.0)).toVar();
  // (TSL's mat2 takes its entries by rows and emits them by columns: this is the GLSL's mat2(0.8, 0.6, -0.6, 0.8))
  const b = mat2(0.8, -0.6, 0.6, 0.8).mul(q.mul(vec2(inv(0.33), inv(0.6)))).sub(vec2(speed.mul(2.6).mul(ph), t.mul(0.3))).toVar();
  return wNoise(a).add(float(0.45).mul(fine).mul(wNoise(b)));
}, { q: 'vec2', speed: 'float', fine: 'float', ph: 'float', t: 'float', return: 'float' });
const ripple = Fn(([q, speed, fine, t]) => {
  const T = 4.0, p1 = fract(t.div(T)).toVar(), p2 = fract(p1.add(0.5)).toVar(), wA = float(1.0).sub(abs(p1.mul(2.0).sub(1.0))).toVar();
  const n = wA.mul(rippleP(q, speed, fine, p1.mul(T), t).sub(0.725)).add(float(1.0).sub(wA).mul(rippleP(q.add(vec2(31.0, 7.0)), speed, fine, p2.mul(T), t).sub(0.725))).toVar();
  return float(0.725).add(n.div(sqrt(wA.mul(wA).add(float(1.0).sub(wA).mul(float(1.0).sub(wA))))));
}, { q: 'vec2', speed: 'float', fine: 'float', t: 'float', return: 'float' });
const standing = Fn(([q, t]) => wNoise(q.mul(vec2(inv(2.4), inv(1.5)))).add(float(0.5).mul(wNoise(q.mul(vec2(inv(1.1), inv(0.7))).add(vec2(t.mul(0.25), 0.0))))),
  { q: 'vec2', t: 'float', return: 'float' });

// ---- the ribbons' and ponds' vertex shader (water.js VERT): DRAPE, then the pull toward the camera along the view ray
const V = () => ({
  posW: varyingProperty('vec3', 'vPosW'), normalW: varyingProperty('vec3', 'vNormalW'), flow: varyingProperty('vec4', 'vFlow'),
  dir: varyingProperty('vec2', 'vDir'), extra: varyingProperty('vec2', 'vExtra'), foam: varyingProperty('vec4', 'vFoam'), rock: varyingProperty('vec4', 'vRock'),
});
function vertexNode(U, drape, v) {
  return Fn(() => {
    const p = positionGeometry.toVar();
    if (drape) {
      const R = su(U.fineRect), e = min(min(p.x.sub(R.x), R.y.sub(p.x)), min(p.z.negate().sub(R.z), R.w.add(p.z))).toVar();
      p.assign(vec3(p.x, mix(attribute('aCoarseY', 'float'), p.y, smoothstep(0.0, su(U.fineBand), e)), p.z));
    }
    const wp = modelWorldMatrix.mul(vec4(p, 1.0)).toVar();
    v.posW.assign(wp.xyz); v.normalW.assign(attribute('normal', 'vec3')); v.flow.assign(attribute('aFlow', 'vec4')); v.dir.assign(attribute('aDir', 'vec2'));
    v.extra.assign(attribute('aExtra', 'vec2')); v.foam.assign(attribute('aFoam', 'vec4')); v.rock.assign(attribute('aRock', 'vec4'));
    const toCam = cameraPosition.sub(wp.xyz).toVar(), d = length(toCam).toVar();
    const wq = vec4(wp.xyz.add(toCam.mul(su(U.depthPull).add(d.mul(su(U.depthPullK))).div(max(d, 1e-3)))), wp.w);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(wq);
  })();
}
const cliffFade = v => smoothstep(0.4, 0.65, normalize(v.normalW).y);

function base(name) {
  const m = new NodeMaterial(); m.name = name;
  m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide;
  // one pass, both faces, as the game draws it: three's ShaderMaterial is forceSinglePass by default (a NodeMaterial is
  // not, and both renderers then draw a transparent double-sided material twice, back faces then front)
  m.forceSinglePass = true;
  return m;
}

// WATER_FRAG for one material (water.js waterMaterial: the streams, pond 0; pondMaterial: the ponds, pond 1)
export function waterNodeMaterial(mat, U, { pond, drape }) {
  const u = mat.uniforms, v = V(), m = base(pond ? 'gpu water pond' : 'gpu water stream');
  m.vertexNode = vertexNode(U, drape, v);
  m.fragmentNode = clientOutput(Fn(() => {
    const t = su(U.uTime), tune = su(U.foamTune);
    const P = v.posW.toVar(), F4 = v.flow.toVar(), FO = v.foam.toVar(), RK = v.rock.toVar();
    const px = length(fwidth(P.xz)).toVar();
    const dir = normalize(v.dir).toVar(), perp = vec2(dir.y.negate(), dir.x).toVar();
    const q = (pond ? P.xz.mul(0.8).add(vec2(t.mul(0.08), t.mul(0.05))) : vec2(F4.x, F4.y)).toVar();
    const speed = float(pond ? 0.15 : F4.w).toVar();
    const dep = float(0.4).toVar(), rif = float(0.0).toVar();
    if (!pond) {
      If(su(u.hasProfile).greaterThan(0.5), () => {
        const pr = texture(st(u.profileTex), vec2(P.x, P.z.negate()).div(su(U.tileSize))).toVar();
        const r = clamp(abs(F4.y).div(max(F4.z, 1e-3)), 0.0, 1.0).toVar();
        dep.assign(pr.r.mul(255.0).mul(0.02).mul(float(1.0).sub(r.mul(r))));
        rif.assign(select(pr.g.greaterThan(0.0), pr.g.mul(2.0).sub(1.0), 0.0));
        speed.mulAssign(float(1.0).add(rif.mul(0.6)));
      });
    }
    const fine = float(1.0).sub(smoothstep(0.04, 0.2, px)).toVar(), coarse = float(1.0).sub(smoothstep(0.15, 0.8, px)).toVar();
    const rough = float(pond ? 0.0 : FO.y).toVar();
    const cov = float(0.0).toVar(), slow = float(1.0).toVar(), qw = q.toVar();
    if (!pond) {
      const patchy = mix(0.55, 1.0, smoothstep(-0.8, 0.5, rif)).mul(float(0.7).add(float(0.3).mul(wNoise(vec2(F4.x.div(9.0), F4.y.div(4.0).add(7.0)))))).toVar();
      cov.assign(FO.x.mul(patchy).add(float(0.32).mul(smoothstep(0.45, 1.0, rif))).add(float(0.2).mul(rough)));
      // the emergent rocks' wakes: this cell and four upstream (water.js)
      If(RK.x.greaterThan(0.0), () => {
        const Pc = RK.x, seed = RK.y, kc = floor(F4.x.div(Pc)).toVar();
        Loop({ start: int(0), end: int(5), type: 'int', condition: '<' }, ({ i }) => {
          const k = kc.sub(float(i)).toVar();
          If(k.lessThan(0.0), () => { Continue(); });
          const sk = k.add(0.3).add(float(0.4).mul(rHash(k.mul(3.0), seed))).mul(Pc).toVar();
          If(sk.lessThan(FO.z).or(sk.greaterThan(FO.w)).and(sk.lessThan(RK.z).or(sk.greaterThan(RK.w))), () => { Continue(); });
          const ok = rHash(k.mul(3.0).add(1.0), seed).sub(0.5).mul(1.3).mul(F4.z).toVar();
          const r = clamp(float(0.3).add(float(0.35).mul(rHash(k.mul(3.0).add(2.0), seed))).mul(min(2.0, float(0.5).add(F4.z.div(3.0)))), 0.3, 1.2).toVar();
          const ds = F4.x.sub(sk).toVar(), dd = F4.y.sub(ok).toVar(), d2 = ds.mul(ds).add(dd.mul(dd)).toVar();
          const L = float(6.0).add(float(7.0).mul(r)).toVar(), down = step(0.0, ds).toVar();
          qw.assign(vec2(qw.x, qw.y.add(float(1.2).mul(r).mul(r).mul(dd).div(d2.add(0.25)).mul(exp(max(ds, 0.0).negate().div(L))).mul(float(1.0).sub(smoothstep(float(2.5).mul(Pc), float(3.2).mul(Pc), ds))))));
          const pillow = float(1.0).sub(smoothstep(r, r.add(0.9), sqrt(d2))).mul(float(1.0).sub(smoothstep(0.0, 0.6, ds))).toVar();
          const win = float(1.0).sub(smoothstep(float(3.2).mul(Pc), float(4.2).mul(Pc), ds)).toVar();
          const tail = down.mul(win).mul(exp(ds.negate().div(L))).mul(float(1.0).sub(smoothstep(r.mul(0.8).add(float(0.1).mul(ds)), r.mul(1.2).add(float(0.24).mul(ds)), abs(dd)))).toVar();
          const vee = down.mul(win).mul(exp(ds.negate().div(L.mul(1.6)))).mul(float(1.0).sub(smoothstep(0.0, 0.4, abs(abs(dd).sub(r.add(float(0.22).mul(ds))))))).toVar();
          cov.addAssign(pillow.mul(0.95).add(tail.mul(0.8)).add(vee.mul(0.55)));
          slow.assign(min(slow, float(1.0).sub(float(0.6).mul(tail))));
        });
      });
    }
    cov.assign(clamp(cov, 0.0, 1.0));
    const e = 0.12, h0 = ripple(qw, speed, fine, t).toVar();
    const g = vec2(ripple(qw.add(vec2(e, 0.0)), speed, fine, t).sub(h0), ripple(qw.add(vec2(0.0, e)), speed, fine, t).sub(h0)).div(e).toVar();
    g.mulAssign(su(u.rippleAmp).mul(max(coarse, 0.15)).mul(float(1.0).add(float(0.9).mul(max(rif, 0.0))).sub(float(0.35).mul(max(rif.negate(), 0.0)))).mul(float(1.0).add(float(1.6).mul(rough))));
    if (!pond) {
      If(rough.greaterThan(0.01), () => {   // the surface breaks in a rapid: standing waves under the foam
        const s0 = standing(qw, t).toVar();
        const gs = vec2(standing(qw.add(vec2(e, 0.0)), t).sub(s0), standing(qw.add(vec2(0.0, e)), t).sub(s0)).div(e).toVar();
        g.addAssign(gs.mul(0.5).mul(rough).mul(max(coarse, 0.15)));
      });
    }
    const gw = (pond ? g : g.x.mul(dir).add(g.y.mul(perp))).toVar();
    const N = normalize(vec3(gw.x.negate(), 1.0, gw.y.negate())).toVar();
    const Vv = normalize(cameraPosition.sub(P)).toVar();
    const NdV = max(dot(N, Vv), 0.0).toVar();
    const Fr = float(0.02).add(float(0.98).mul(pow(float(1.0).sub(NdV), 5.0))).toVar();
    const R0 = reflect(Vv.negate(), N).toVar(), R = vec3(R0.x, abs(R0.y), R0.z).toVar();
    const skyR = mix(atmoSky(normalize(vec3(R.x, 1e-3, R.z))).mul(atmoContrast(float(0.12), float(0.0))), A.skyZenith, smoothstep(0.0, 0.6, R.y)).toVar();
    const sh = cloudOnly(P).mul(csmShadow(null, P, vec3(0.0, 1.0, 0.0), 1.0, 1.0, 1.0)).toVar();
    const bank = vec3(0.07, 0.075, 0.05).mul(A.sunLight.mul(max(A.sunDir.y, 0.0)).mul(0.5).add(A.ambientSky)).mul(0.3183099).toVar();
    skyR.assign(mix(bank, skyR, smoothstep(pond ? -0.02 : 0.08, pond ? 0.08 : 0.3, R.y)));
    skyR.mulAssign(mix(0.55, 1.0, sh));
    const lit = A.sunLight.mul(max(A.sunDir.y, 0.0)).mul(sh).add(A.ambientSky.mul(2.0)).mul(0.3183099).toVar();
    const body = vec3(0.020, 0.045, 0.040).mul(lit).toVar();
    const column = float(1.0).sub(exp(dep.negate().div(0.2))).toVar();
    body.assign(mix(vec3(0.16, 0.14, 0.09).mul(lit), body.mul(mix(1.1, 0.5, smoothstep(0.25, 1.0, dep))), column));
    const H = normalize(Vv.add(A.sunDir)).toVar();
    const shin = mix(900.0, 90.0, smoothstep(0.03, 1.5, px)).mul(mix(1.0, 0.25, rough)).toVar();
    const Fs = float(0.02).add(float(0.98).mul(pow(float(1.0).sub(max(dot(H, Vv), 0.0)), 5.0))).toVar();
    const glint = Fs.mul(shin.add(8.0)).div(25.13).mul(pow(max(dot(N, H), 0.0), shin)).mul(max(A.sunDir.y, 0.0)).toVar();
    const col = body.mul(float(1.0).sub(Fr)).add(skyR.mul(Fr)).add(A.sunLight.mul(glint).mul(sh)).toVar();
    const edge = (pond ? smoothstep(0.0, 1.0, v.extra.x) : float(1.0).sub(smoothstep(0.55, 1.0, abs(F4.y).div(F4.z)))).toVar();
    const a = clamp(edge.mul(mix(su(u.opacity).mul(mix(0.6, 1.0, column)), 1.0, Fr)).add(glint.mul(0.5).mul(pond ? edge : float(1.0))), 0.0, 1.0).toVar();
    if (!pond) {
      If(cov.greaterThan(0.0), () => {   // the foam: opaque white lace riding the flow
        const fsp = speed.mul(float(1.0).add(float(1.5).mul(rough))).mul(slow).toVar();
        const n = foamField(qw, fsp, t).toVar();
        const f = foamCut(n, cov, tune).toVar();
        f.assign(mix(cov.mul(0.7), f, coarse).mul(float(1.0).sub(smoothstep(0.75, 1.0, abs(F4.y).div(F4.z)))));
        const foamLit = A.sunLight.mul(sh).mul(float(0.45).add(float(0.55).mul(max(dot(N, A.sunDir), 0.0)))).add(A.ambientSky.mul(1.5)).mul(0.3183099).toVar();
        const foamCol = vec3(0.86, 0.88, 0.89).mul(foamLit).mul(float(0.74).add(float(0.26).mul(n))).mul(tune.w).toVar();
        col.assign(mix(col, foamCol, f));
        a.assign(max(a, f.mul(0.97)));
      });
    }
    a.mulAssign(cliffFade(v));
    return vec4(atmosphereApply(col, P, cameraPosition), a);
  })());
  return m;
}

// BED_FRAG for one material (water.js bedMaterial: the dry beds; pondBedMaterial: the intermittent ponds' dry pans)
export function bedNodeMaterial(mat, U, { drape, name }) {
  const u = mat.uniforms, v = V(), m = base(name);
  m.vertexNode = vertexNode(U, drape, v);
  m.fragmentNode = clientOutput(Fn(() => {
    const P = v.posW.toVar(), F4 = v.flow.toVar();
    const px = length(fwidth(P.xz)).toVar();
    const q = vec2(F4.x, F4.y).toVar();
    const n1 = wNoise(q.mul(vec2(0.12, 0.5))).toVar(), n2 = wNoise(q.mul(vec2(0.6, 1.2)).add(7.3)).toVar(), n3 = wNoise(q.mul(vec2(2.0, 2.6)).add(3.1)).toVar();
    const fineK = float(1.0).sub(smoothstep(0.1, 0.5, px)).toVar();
    const sand = vec3(0.50, 0.45, 0.36), gravel = vec3(0.36, 0.33, 0.28);
    const c = mix(sand, gravel, smoothstep(0.35, 0.75, n1.mul(0.6).add(n2.mul(0.4)))).toVar();
    If(su(u.hasWater).greaterThan(0.5), () => {   // the bed material at the nearest grid cell
      const wpx = su(u.waterPx);
      const wuv = floor(vec2(P.x, P.z.negate()).div(su(U.tileSize)).mul(wpx)).add(0.5).div(wpx).toVar();
      const mm = mod(floor(texture(st(u.waterTex), wuv).g.mul(255.0).add(0.5)), 8.0).toVar();
      const mc = select(mm.lessThan(0.5), c, select(mm.lessThan(1.5), vec3(0.30, 0.27, 0.22), select(mm.lessThan(2.5), vec3(0.56, 0.50, 0.38),
        select(mm.lessThan(3.5), vec3(0.42, 0.38, 0.31), select(mm.lessThan(4.5), vec3(0.34, 0.34, 0.32), vec3(0.30, 0.30, 0.29)))))).toVar();
      const grain = select(mm.lessThan(2.5), float(0.08), select(mm.lessThan(3.5), float(0.22), float(0.3))).toVar();
      c.assign(mix(mc, mc.mul(float(0.8).add(float(0.4).mul(n2))), grain).mul(float(0.92).add(float(0.16).mul(n1))));
    });
    c.mulAssign(float(0.9).add(float(0.2).mul(fineK).mul(n3.sub(0.5))));
    const cls = int(v.extra.y.add(0.5)).toVar(), W = su(u.classWet);
    const wet = select(cls.equal(int(0)), W.x, select(cls.equal(int(1)), W.y, W.z)).toVar();
    c.mulAssign(mix(1.0, 0.62, wet));
    const n = normalize(v.normalW).toVar();
    const diff = max(dot(n, A.sunDir), 0.0).toVar();
    const sunVis = float(1.0).toVar();
    If(diff.greaterThan(0.0), () => { sunVis.assign(csmShadow(null, P, n, 1.0, 1.0, 1.0)); });
    const light = A.sunLight.mul(diff).mul(cloudOnly(P)).mul(sunVis).add(mix(A.ambientGround, A.ambientSky, float(0.5).add(float(0.5).mul(n.y)))).toVar();
    const tt = abs(F4.y).div(F4.z).add(n2.sub(0.5).mul(0.45)).toVar();
    const a = v.extra.x.mul(su(u.opacity)).mul(float(1.0).sub(smoothstep(0.45, 1.0, tt))).mul(cliffFade(v));
    return vec4(atmosphereApply(c.mul(light).mul(0.3183099), P, cameraPosition), a);
  })());
  return m;
}


// ---- the falls (waterfall.js VERT and FRAG): the curtain, the run-out, the mist and the boil in one draw. A dry class is
// sent off screen as the GLSL's early return does (its varyings are then unread); fHash and fNoise are NOISE_GLSL's own
// expressions under other names, so wNoise is used
export function fallNodeMaterial(mat, U) {
  const u = mat.uniforms, m = base('gpu waterfalls');
  const vPosW = varyingProperty('vec3', 'vPosW'), vN = varyingProperty('vec3', 'vN'), vFall = varyingProperty('vec4', 'vFall'), vInfo = varyingProperty('vec4', 'vInfo'), vThin = varyingProperty('float', 'vThin');
  m.vertexNode = Fn(() => {
    const t = su(U.uTime), flow = su(u.flow), W = su(u.classWet);
    const aSide = attribute('aSide', 'vec3'), aFall = attribute('aFall', 'vec4').toVar(), aInfo = attribute('aInfo', 'vec4').toVar();
    const cls = int(aInfo.y.add(0.5)).toVar();
    const wet = select(cls.equal(int(0)), W.x, select(cls.equal(int(1)), W.y, W.z)).toVar();
    const p = modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz.toVar();
    const d0 = length(cameraPosition.sub(p)).toVar();
    const pxm = float(2.0).mul(d0).div(cameraProjectionMatrix.element(1).y.mul(900.0)).toVar();
    const thin = float(1.0).toVar();
    If(aFall.w.greaterThan(2.5), () => {
      p.addAssign(aSide.mul(float(0.6).add(float(0.4).mul(flow))));
    }).ElseIf(aFall.w.greaterThan(1.5), () => {
      const Vm = cameraViewMatrix, r = vec3(Vm.element(0).x, Vm.element(1).x, Vm.element(2).x), up = vec3(Vm.element(0).y, Vm.element(1).y, Vm.element(2).y);
      const small = aSide.y.toVar(), ph = t.mul(0.5).add(aInfo.z).toVar();
      p.addAssign(r.mul(aFall.x.add(small.mul(0.25).mul(sin(ph)))).add(up.mul(aFall.y.add(small.mul(float(0.5).add(float(0.5).mul(sin(ph.mul(0.7).add(1.0)))))))).mul(aFall.z).mul(sqrt(flow)));
    }).Else(() => {
      const hw = length(aSide).toVar(), k = select(hw.greaterThan(0.0), max(1.0, float(1.3).mul(pxm).div(hw)), float(1.0)).toVar();
      p.addAssign(aSide.mul(aFall.x).mul(k).mul(flow)); thin.assign(float(1.0).div(k));
    });
    vThin.assign(thin); vPosW.assign(p); vN.assign(attribute('normal', 'vec3')); vFall.assign(aFall); vInfo.assign(aInfo);
    const toCam = cameraPosition.sub(p).toVar(), d = length(toCam).toVar();
    const q = p.add(toCam.mul(su(u.pull0).add(d.mul(su(u.pullK))).div(max(d, 1e-3))));
    return select(wet.lessThan(0.5), vec4(2.0, 2.0, 2.0, 1.0), cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(q, 1.0)));
  })();
  m.fragmentNode = clientOutput(Fn(() => {
    const t = su(U.uTime), tune = su(U.foamTune), flow = su(u.flow);
    const P = vPosW.toVar(), FA = vFall.toVar(), IN = vInfo.toVar();
    const kind = FA.w, seed = IN.z, strength = IN.w;
    const px = length(fwidth(P)).toVar();
    const fine = float(1.0).sub(smoothstep(0.15, 1.2, px)).toVar();
    const sh = cloudOnly(P).mul(csmShadow(null, P, normalize(vN), 1.0, 1.0, 1.0)).toVar();
    const sunK = select(kind.greaterThan(1.5), float(0.55), float(0.35).add(float(0.65).mul(max(dot(normalize(vN), A.sunDir), 0.0)))).toVar();
    const lit = A.sunLight.mul(sunK).mul(sh).mul(smoothstep(-0.05, 0.1, A.sunDir.y)).add(A.ambientSky.mul(1.3)).mul(0.3183099).toVar();
    const a = float(0.0).toVar(), col = vec3(0.0).toVar();
    If(kind.lessThan(0.5), () => {   // the curtain
      const uu = FA.x, dv = FA.y, D = max(FA.z, 1.0), w = IN.x;
      const tt = clamp(dv.div(D), 0.0, 1.0).toVar();
      const tof = sqrt(float(2.0).mul(max(dv, 0.0)).div(9.8)).toVar();
      const ax = uu.mul(w).mul(0.5).toVar();
      const n1 = wNoise(vec2(ax.div(0.9).add(seed), tof.sub(t).mul(2.2))).toVar();
      const n2 = wNoise(vec2(ax.div(0.3).add(seed.mul(3.1)), tof.sub(t).mul(6.0).add(17.0))).toVar();
      const streak = mix(0.5, n1.mul(0.6).add(n2.mul(0.4)), max(fine, 0.25)).toVar();
      const brk = smoothstep(0.0, 0.85, tt).toVar();
      const edge = float(1.0).sub(smoothstep(mix(0.75, 0.25, brk), 1.0, abs(uu).add(n1.sub(0.5).mul(0.5).mul(brk)))).toVar();
      const body = mix(0.95, 0.75, brk).mul(smoothstep(mix(-0.2, 0.25, brk), mix(0.3, 0.62, brk), streak)).toVar();
      const clump = smoothstep(0.7, 1.0, tt).mul(float(1.0).sub(smoothstep(0.0, 1.0, abs(uu)))).toVar();
      const m2 = wNoise(vec2(ax.div(1.6).add(seed), tof.sub(t).mul(3.0))).toVar();
      a.assign(edge.mul(body));
      a.assign(mix(a, float(0.8).mul(edge).mul(smoothstep(0.3, 0.7, n1.mul(0.5).add(m2.mul(0.5)))), clump.mul(0.7)));
      a.mulAssign(smoothstep(-2.0, 1.0, dv).mul(mix(0.55, 1.0, strength)));
      col.assign(vec3(0.9, 0.92, 0.93).mul(lit).mul(mix(1.0, 0.85, brk.mul(float(1.0).sub(n2)))));
    }).ElseIf(kind.lessThan(1.5), () => {   // the run-out
      const uu = FA.x, dv = FA.y, D = max(FA.z, 1.0).toVar(), w = IN.x;
      const tt = clamp(dv.div(D), 0.0, 1.0).toVar();
      const cov = pow(float(1.0).sub(tt), 1.4).mul(float(1.0).sub(float(0.3).mul(abs(uu)))).mul(mix(0.6, 1.0, strength)).toVar();
      const n = foamField(vec2(dv, uu.mul(w).mul(0.5)).add(seed), float(1.5).add(float(0.02).mul(D)), t).toVar();
      const f = mix(cov.mul(0.7), foamCut(n, cov, tune), fine).toVar();
      const edge = float(1.0).sub(smoothstep(0.6, 1.0, abs(uu).add(n.sub(0.5).mul(0.3)))).toVar();
      a.assign(f.mul(edge).mul(0.97));
      col.assign(vec3(0.93, 0.95, 0.96).mul(lit).mul(float(0.86).add(float(0.14).mul(n))).mul(tune.w));
    }).ElseIf(kind.lessThan(2.5), () => {   // a mist sprite
      const c = FA.xy.toVar(), r = length(c).toVar(), small = IN.x;
      const b = wNoise(c.mul(2.5).add(vec2(seed, t.negate().mul(0.35)))).mul(0.6).add(wNoise(c.mul(5.0).add(vec2(t.mul(0.2), seed.mul(2.0)))).mul(0.4)).toVar();
      const rag = smoothstep(0.3, 0.75, b).toVar();
      a.assign(float(1.0).sub(smoothstep(0.1, 0.95, r)).mul(rag).mul(mix(0.14, 0.32, small)).mul(mix(0.5, 1.0, strength)).mul(min(1.0, float(0.45).add(float(0.4).mul(flow)))));
      col.assign(vec3(0.88, 0.9, 0.92).mul(lit));
    }).Else(() => {   // the boil
      const c = FA.xy.toVar(), rr = length(c).toVar(), R = FA.z;
      const q = c.mul(R).toVar();
      const n = foamField(q.add(seed), float(0.9), t).toVar();
      const churn = wNoise(q.mul(0.7).add(vec2(seed, t.mul(0.6)))).mul(0.5).add(wNoise(q.mul(1.8).sub(vec2(t.mul(0.9), seed))).mul(0.5)).toVar();
      const cov = float(1.0).sub(float(0.55).mul(smoothstep(0.25, 1.0, rr))).mul(mix(0.6, 1.0, strength)).toVar();
      const f = mix(cov.mul(0.8), foamCut(n, cov, tune), fine).toVar();
      const disc = float(1.0).sub(smoothstep(0.75, 1.0, rr.add(n.sub(0.5).mul(0.35)))).toVar();
      a.assign(max(f, float(0.6).add(float(0.3).mul(churn)).mul(float(1.0).sub(smoothstep(0.0, 0.7, rr)))).mul(disc).mul(0.97));
      col.assign(vec3(0.94, 0.96, 0.97).mul(lit).mul(float(0.82).add(float(0.18).mul(n.mul(0.5).add(churn.mul(0.5))))).mul(tune.w));
    });
    a.assign(clamp(a.mul(vThin), 0.0, 1.0));
    Discard(a.lessThan(0.004));
    return vec4(atmosphereApply(col, P, cameraPosition), a);
  })());
  return m;
}

// The page's water: the client's own Water's meshes on node materials (parts: { ponds, streams, falls }; a part off
// leaves the group). Returns { water, mats, meshes: { key: mesh } }.
export function portWater(water, parts = {}) {
  const U = water.uniforms, drape = 'DRAPE' in (water.waterMaterial.defines || {});   // (its value is '': present, not truthy)
  const mats = new Map();
  const meshes = waterMeshes(water);
  const swap = (key, mesh, make) => { if (!mats.has(mesh.material)) mats.set(mesh.material, make()); mesh.material = mats.get(mesh.material); };
  for (const [key, mesh] of Object.entries(meshes)) {
    if (!mesh) continue;
    const off = () => { water.group.remove(mesh); };
    if (parts[WATER_PARTS[key]] === false) { off(); continue; }
    if (key === 'ponds' || key === 'pondsSeasonal') swap(key, mesh, () => waterNodeMaterial(water.pondMaterial, U, { pond: true, drape: false }));
    else if (key === 'pondBeds') swap(key, mesh, () => bedNodeMaterial(water.pondBedMaterial, U, { drape: false, name: 'gpu water pond bed' }));
    else if (key.startsWith('streams.')) swap(key, mesh, () => waterNodeMaterial(water.waterMaterial, U, { pond: false, drape }));
    else if (key === 'beds') swap(key, mesh, () => bedNodeMaterial(water.bedMaterial, U, { drape, name: 'gpu water bed' }));
    else if (key === 'waterfalls') swap(key, mesh, () => fallNodeMaterial(water.waterfalls.material, U));
    else off();   // (none left: every mesh of the water has its material)
  }
  return { water, mats, meshes };
}
