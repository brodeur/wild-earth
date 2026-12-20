import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, float, int, vec2, vec3, vec4, attribute, varyingProperty, positionGeometry, positionLocal, cameraPosition,
  cameraProjectionMatrix, cameraViewMatrix, texture, max, clamp, mix, smoothstep, step, pow, sin, cos, dot, normalize, distance,
} from 'three/tsl';
import { su, st, Table } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { gust, windDir, windStrength } from './wind.js';
import { groundLib } from './terrain.js';
import { ditherN } from './vegetation.js';

// emergents.js on the WebGPU page (docs/webgpu-port.md, "The ground cover", part 2): the client's own Emergents (cattail,
// tule, the sedges, rushes and horsetail of the water system's margins: its cells, staging, season bake of the picture
// atlas and uniform objects, built by the page with ?emergents=1) drawn by emergentMaterial, the GLSL VERT / FRAG in its own
// order of operations, reading its very uniform objects. As gpu/forbs.js: the early return an If about the rest, spBox in a
// shared.js Table, the seven varyings packed in four. The FRAG's pow(t.rgb, 2.2) on the sRGB atlas the sampler has already
// decoded is kept as written (the game's look).

const GS_MAX = 8;   // emergents.js's own (the GLSL's ${GS_MAX})
const OUTSIDE = vec4(0.0, 0.0, 2.0, 1.0);

export function emergentMaterial(E) {
  const U = E.uniforms, u = k => su(U[k]), G = groundLib(U), TB = new Table();
  const spBox = TB.add(U.spBox, 'vec4');
  if (U.spBox.value.length !== GS_MAX) throw new Error('gpu/emergents: GS_MAX is not the client\'s');
  const m = new MeshBasicNodeMaterial(); m.name = 'gpu emergents'; m.side = THREE.DoubleSide; m.alphaToCoverage = true;
  m.setupPosition = () => positionLocal;   // (no three instancing: the records are read as attributes)
  // vUv vFade vDiff | vSun | vAmb | vT | vIn
  const V0 = varyingProperty('vec4', 'vEm0'), VS = varyingProperty('vec3', 'vEmSun'), VA = varyingProperty('vec3', 'vEmAmb');
  const VT = varyingProperty('vec3', 'vEmT'), VI = varyingProperty('vec3', 'vEmIn');
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), iVar = attribute('iVar', 'vec4'), aQuad = attribute('aQuad', 'float');
    const position = positionGeometry, uv = attribute('uv', 'vec2');
    const sp = int(iVar.x.add(0.5)).toVar(), B = spBox.element(sp).toVar();
    const d = distance(cameraPosition, iPos.xyz).toVar();
    const kP = u('kParams'), fade = u('fade');
    const keep = clamp(kP.x.mul(kP.x).div(max(d.mul(d), 1.0)), kP.y, 1.0).toVar();
    const s = step(iVar.w, keep).mul(smoothstep(fade.x, fade.y, d).oneMinus()).mul(u('emOn')).toVar();
    const pos = vec4(OUTSIDE).toVar();
    If(s.greaterThanEqual(0.01).and(B.z.greaterThan(0.0)), () => {
      const sc = iPos.w, yaw = iVar.z.add(aQuad.mul(1.5707963)).toVar();
      const c = cos(yaw).toVar(), sn = sin(yaw).toVar();
      const q = vec2(position.x.mul(B.x), uv.y.mul(B.y)).mul(sc).toVar();
      const p = iPos.xyz.add(vec3(q.x.mul(c), q.y, q.x.negate().mul(sn))).toVar();
      const t = uv.y;
      p.xz.addAssign(windDir().mul(windStrength()).mul(gust(iPos.xz)).mul(t).mul(t).mul(0.22).mul(B.y).mul(sc));   // the tops sway with the gusts
      const vUv = vec2(uv.x, uv.y.add(float(sp)).div(GS_MAX));
      const Vw = normalize(cameraPosition.sub(iPos.xyz)).toVar();
      const Nb = normalize(vec3(Vw.x, 0.0, Vw.z).add(vec3(1e-4, 0.0, 0.0)));
      const vDiff = max(dot(normalize(Nb.add(vec3(0.0, 1.0, 0.0))), u('sunDir')), 0.0);
      VS.assign(u('sunLight').mul(cloudOnly(iPos.xyz).mul(csmShadow(null, iPos.xyz, vec3(0.0), 0.0, 2.0, 0.0))));
      const occ = G.groundSkyOcclusion(G.groundUv(iPos.xyz)).mul(G.groundContactAO(iPos.xyz));
      VA.assign(mix(u('ambientGround'), u('ambientSky'), 0.6).mul(occ));
      const In = atmosphereApply(vec3(0.0), iPos.xyz, cameraPosition).toVar();
      VI.assign(In); VT.assign(atmosphereApply(vec3(1.0), iPos.xyz, cameraPosition).sub(In));
      V0.assign(vec4(vUv, s, vDiff));
      pos.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0)));
    });
    return pos;
  })();
  m.outputNode = clientOutput(Fn(() => {
    const vUv = V0.xy, vFade = V0.z, vDiff = V0.w;
    Discard(vFade.lessThan(0.995).and(ditherN().greaterThanEqual(vFade)));
    const t = texture(st(U.atlas), vUv).toVar();
    Discard(t.a.lessThan(0.35));
    const alb = pow(t.rgb, vec3(2.2)).toVar();
    alb.assign(mix(alb, vec3(0.7, 0.73, 0.78), u('wxGround').z.mul(0.5)));
    const col = alb.mul(VS.mul(float(0.45).add(vDiff.mul(0.55))).add(VA)).add(alb.mul(alb).mul(VS).mul(0.12)).mul(0.3183099);
    return vec4(col.mul(VT).add(VI), t.a);
  })());
  return m;
}

// The client's Emergents on the page: its mesh on emergentMaterial, its record buffer static (fill sets needsUpdate)
export function portEmergents(E) {
  const mat = emergentMaterial(E);
  const sync = () => {
    if (E.buf.usage !== THREE.StaticDrawUsage) E.buf.setUsage(THREE.StaticDrawUsage);
    if (E.mesh.material !== mat) E.mesh.material = mat;
  };
  sync();
  return { sync, mat };
}
