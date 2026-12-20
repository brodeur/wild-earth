import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, select, float, int, vec2, vec3, vec4, attribute, varyingProperty, positionGeometry, positionLocal, cameraPosition,
  cameraProjectionMatrix, cameraViewMatrix, texture, abs, max, min, clamp, mix, smoothstep, step, floor, fract, sqrt, inverseSqrt, pow, sin, cos,
  dot, normalize, distance,
} from 'three/tsl';
import { su, st, Table } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { gust, windDir, windStrength } from './wind.js';
import { groundLib } from './terrain.js';
import { ditherN } from './vegetation.js';

// forbs.js on the WebGPU page (docs/webgpu-port.md, "The ground cover", part 1): the client's own Forbs (its species set,
// cells, staging, season bake of the picture atlas and uniform objects, built by the page with ?forbs=1) drawn by
// forbMaterial, the GLSL VERT / FRAG in its own order of operations, reading its very uniform objects. Three things change
// place, not value:
// - the early return of the vertex stage (off, or out of view) is an If about the rest, the position left outside the clip
//   volume (0, 0, 2, 1) as the GLSL's;
// - the per-species uniform arrays (spBox, spMean, glowSp) are one shared.js Table (one uniform buffer);
// - the ten varyings are packed in six (WebGPU's 16 vertex outputs; every one is constant over a plant's quad but vUv).
// The constants the GLSL bakes in from forbs.js (GS_MAX, MAT_UP, MAT_R) are read from the same numbers: the attribute
// layout and the atlas's rows are the client's.

const GS_MAX = 24, MAT_UP = 0.35, MAT_R = 0.36;   // forbs.js's own (the GLSL's ${GS_MAX}, ${MAT_UP.toFixed(2)}, ${(MAT_R * MAT_R).toFixed(4)})
const OUTSIDE = vec4(0.0, 0.0, 2.0, 1.0);
const h11 = n => fract(sin(n).mul(43758.5453123));

export function forbMaterial(F) {
  const U = F.uniforms, u = k => su(U[k]), G = groundLib(U), TB = new Table();
  const spBox = TB.add(U.spBox, 'vec4'), spMean = TB.add(U.spMean, 'vec4'), glowSp = TB.add(U.glowSp, 'float');
  if (U.spBox.value.length !== GS_MAX) throw new Error('gpu/forbs: GS_MAX is not the client\'s');
  const m = new MeshBasicNodeMaterial(); m.name = 'gpu forbs'; m.side = THREE.DoubleSide; m.alphaToCoverage = true;
  m.setupPosition = () => positionLocal;   // (no three instancing: the records are read as attributes)
  // vUv vFade vDiff | vSun vGlow | vAmb vSkirt | vT | vIn | vTint
  const V0 = varyingProperty('vec4', 'vFb0'), V1 = varyingProperty('vec4', 'vFb1'), V2 = varyingProperty('vec4', 'vFb2');
  const VT = varyingProperty('vec3', 'vFbT'), VI = varyingProperty('vec3', 'vFbIn'), VN = varyingProperty('vec3', 'vFbTint');
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), iVar = attribute('iVar', 'vec4'), iSlope = attribute('iSlope', 'vec2'), aQuad = attribute('aQuad', 'float');
    const position = positionGeometry, uv = attribute('uv', 'vec2');
    const sp = int(iVar.x.add(0.5)).toVar(), B = spBox.element(sp).toVar();
    const d = distance(cameraPosition, iPos.xyz).toVar();
    const mat = step(1.5, iVar.w).toVar();
    const kP = u('kParams');
    const keep = clamp(kP.x.mul(kP.x).div(max(d.mul(d), 1.0)), select(mat.greaterThan(0.5), u('carpetKmin'), kP.y), 1.0).toVar();
    const fd = select(mat.greaterThan(0.5), u('carpetFade'), u('fade')).toVar();
    const s = step(iVar.w.sub(mat.mul(2.0)), keep).mul(smoothstep(fd.x, fd.y, d).oneMinus()).mul(u('forbOn')).toVar();
    const pos = vec4(OUTSIDE).toVar();
    If(s.greaterThanEqual(0.01).and(B.z.greaterThan(0.0)), () => {
      // out of view: the plant's bounding sphere outside a side plane of the frustum
      const rad = max(B.x.mul(iPos.w).mul(mix(1.0, inverseSqrt(keep), mat)), B.y.mul(iPos.w)).mul(0.6).add(0.3).toVar();
      const v = cameraViewMatrix.mul(vec4(iPos.xyz.add(vec3(0.0, B.y.mul(0.3).mul(iPos.w), 0.0)), 1.0)).toVar();
      const w = v.z.negate().toVar(), P0 = cameraProjectionMatrix.element(0).x.toVar(), P1 = cameraProjectionMatrix.element(1).y.toVar();
      const out = w.lessThan(rad.negate()).or(P0.mul(abs(v.x)).sub(w).greaterThan(rad.mul(sqrt(P0.mul(P0).add(1.0)))))
        .or(P1.mul(abs(v.y)).sub(w).greaterThan(rad.mul(sqrt(P1.mul(P1).add(1.0)))));
      If(out.not(), () => {
        const glow = u('glow');
        const gd = distance(iPos.xz, glow.xy).toVar();
        const vGlow = glowSp.element(sp).mul(glow.w).mul(pow(clamp(float(1.0).sub(gd.div(max(glow.z, 0.01))), 0.0, 1.0), 1.2))
          .mul(float(1.0).add(float(0.8).mul(float(1.0).sub(smoothstep(0.0, glow.z.mul(0.15), gd)))));
        const sc = iPos.w.mul(mix(1.0, inverseSqrt(keep), mat)).toVar();
        const scY = select(mat.greaterThan(0.5), pow(iPos.w, MAT_UP), iPos.w).toVar();
        const yaw = iVar.z.add(aQuad.mul(1.5707963)).toVar();
        const c = cos(yaw).toVar(), sn = sin(yaw).toVar();
        const p = vec3(0.0).toVar();
        If(aQuad.lessThan(1.5), () => {   // upright: x across, y up, sheared to the ground's slope
          const q = vec2(position.x.mul(B.x).mul(sc), uv.y.mul(B.y).mul(scY)).toVar();
          p.assign(iPos.xyz.add(vec3(q.x.mul(c), q.y.add(dot(vec2(q.x.mul(c), q.x.negate().mul(sn)), iSlope)), q.x.negate().mul(sn))));
          const t = uv.y;
          p.xz.addAssign(windDir().mul(windStrength()).mul(gust(iPos.xz)).mul(t).mul(t).mul(0.18).mul(B.y).mul(scY));
        }).Else(() => {   // on the ground: the top view (none for a tall rosette), a mat's plateau
          const q = vec2(position.x, position.y).mul(B.x).mul(sc).mul(select(B.w.lessThan(0.0), 0.0, 1.0)).toVar();
          const o = vec2(q.x.mul(c).sub(q.y.mul(sn)), q.x.mul(sn).add(q.y.mul(c)).negate()).toVar();
          const qq = dot(position.xy, position.xy).div(+(MAT_R * MAT_R).toFixed(4)).toVar();
          const lift = select(mat.greaterThan(0.5), mix(0.02, B.w, sqrt(max(float(1.0).sub(qq.mul(qq)), 0.0))).mul(scY), max(B.w, 0.0));
          p.assign(iPos.xyz.add(vec3(o.x, lift.add(dot(o, iSlope)), o.y)));
        });
        const vUv = vec2(uv.x.add(select(aQuad.greaterThan(1.5), 1.0, 0.0)).mul(0.5), uv.y.add(float(GS_MAX - 1).sub(float(sp))).div(GS_MAX));
        // the carpet's colour: the ground texture under the mat sets it (forbs.js VERT)
        const tint = vec3(1.0).toVar(), skirt = float(1.0).toVar();
        If(mat.greaterThan(0.5), () => {
          skirt.assign(select(aQuad.greaterThan(1.5), smoothstep(0.55, 0.9, floor(iVar.y).div(32.0)), 1.0));
          const g = G.groundAlbedo(iPos.xyz, float(1.0)).c;
          const r = clamp(g.div(max(spMean.element(sp).xyz.mul(u('groundGain')), vec3(1e-3))), vec3(0.25), vec3(4.0)).toVar();
          const hv = h11(iVar.y.mul(517.3).add(3.1)).toVar(), hw = h11(iVar.y.mul(91.7).add(7.3)).sub(0.5).toVar();
          const own = sqrt(r).mul(mix(vec3(0.86, 0.9, 0.86), vec3(1.12, 1.08, 1.1), hv)).mul(vec3(float(1.0).add(hw.mul(0.14)), 1.0, float(1.0).sub(hw.mul(0.14))));
          tint.assign(mix(own, r, smoothstep(fd.x.mul(0.45), fd.x, d)));
        });
        // light as the grass cards take it (forbs.js VERT)
        const Vw = normalize(cameraPosition.sub(iPos.xyz)).toVar();
        const Nb = select(aQuad.greaterThan(1.5), normalize(vec3(iSlope.x.negate(), 1.0, iSlope.y.negate())), normalize(vec3(Vw.x, 0.0, Vw.z).add(vec3(1e-4, 0.0, 0.0))));
        const vDiff = max(dot(normalize(Nb.add(vec3(0.0, 1.0, 0.0))), u('sunDir')), 0.0);
        const vSun = u('sunLight').mul(cloudOnly(iPos.xyz).mul(csmShadow(null, iPos.xyz, vec3(0.0), 0.0, 2.0, 0.0)));
        const occ = G.groundSkyOcclusion(G.groundUv(iPos.xyz)).mul(G.groundContactAO(iPos.xyz));
        const vAmb = mix(u('ambientGround'), u('ambientSky'), 0.55).mul(occ);
        const In = atmosphereApply(vec3(0.0), iPos.xyz, cameraPosition).toVar();
        V0.assign(vec4(vUv, s, vDiff)); V1.assign(vec4(vSun, vGlow)); V2.assign(vec4(vAmb, skirt));
        VI.assign(In); VT.assign(atmosphereApply(vec3(1.0), iPos.xyz, cameraPosition).sub(In)); VN.assign(tint);
        pos.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0)));
      });
    });
    return pos;
  })();
  m.outputNode = clientOutput(Fn(() => {
    const vUv = V0.xy, vFade = V0.z, vDiff = V0.w, vSun = V1.xyz, vGlow = V1.w, vAmb = V2.xyz, vSkirt = V2.w;
    Discard(vFade.lessThan(0.995).and(ditherN().greaterThanEqual(vFade)));
    const t = texture(st(U.atlas), vUv).toVar();
    If(t.a.lessThan(0.8), () => { t.a.mulAssign(vSkirt); });
    Discard(t.a.lessThan(0.3));
    const a0 = t.rgb.mul(VN).mul(u('groundGain')).toVar();
    const alb = max(mix(vec3(dot(a0, vec3(0.299, 0.587, 0.114))), a0, u('groundSat')), vec3(0.0)).toVar();
    alb.assign(mix(alb, vec3(0.7, 0.73, 0.78), u('wxGround').z.mul(0.6)));
    const col = alb.mul(vSun.mul(float(0.4).add(vDiff.mul(0.6))).add(vAmb)).add(alb.mul(alb).mul(vSun).mul(0.15)).mul(0.3183099).toVar();
    If(vGlow.greaterThan(0.0), () => {
      col.addAssign(u('glowCol').mul(vGlow).mul(dot(vSun.mul(0.5).add(vAmb.mul(1.5)), vec3(0.3333))).mul(0.3183099).mul(0.6)
        .mul(float(0.35).add(smoothstep(0.3, 0.8, t.a).mul(0.65))).mul(float(0.4).add(min(1.0, dot(alb.div(max(u('groundGain'), vec3(0.05))), vec3(0.3333)).div(0.2)).mul(0.6))));
    });
    return vec4(col.mul(VT).add(VI), t.a);
  })());
  return m;
}

// The client's Forbs on the page: its mesh on forbMaterial, its record buffer static (fill sets needsUpdate with its
// range when it refills; r186.1's WebGPU path re-uploads a DynamicDrawUsage buffer on every render)
export function portForbs(F) {
  const mat = forbMaterial(F);
  const sync = () => {
    if (F.buf.usage !== THREE.StaticDrawUsage) F.buf.setUsage(THREE.StaticDrawUsage);
    if (F.mesh.material !== mat) F.mesh.material = mat;
  };
  sync();
  return { sync, mat };
}
