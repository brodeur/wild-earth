import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, Discard, float, vec2, vec3, vec4, mat4, attribute, instancedBufferAttribute, varyingProperty, positionGeometry, positionLocal,
  modelWorldMatrix, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, normalize, dot, max, min, mix, smoothstep, distance, length,
  select, saturate, pow, exp, exp2,
} from 'three/tsl';
import { uniforms as atmo } from '../atmosphere.js';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { instanceColumns, treeLights } from './vegetation.js';

// fruit.js on the WebGPU page (docs/webgpu-port.md, "The ground cover", part 4): the client's own Fruit (its kinds, diet
// rows, season, models and instance arrays, built by the page with ?fruit=1) drawn by node materials. fruitNodeMaterial is
// the GLSL the WebGL client compiles for a fruit mesh, written out: three's MeshPhongMaterial (vertex colour times the
// instance's tint, shininess 48, specular 0.16; one directional and one hemisphere light; no atmosphere, no shadow: the
// client does not patch it) with fruit.js's seat patch (the fruit slid toward the eye in front of an impostor shrub's card,
// shrinking away from the body, lit a little from within), then the client's output transform. glowNodeMaterial is the
// glow's ShaderMaterial (an additive billboard, written straight out with no tone mapping, as the GLSL's). The instance
// matrix is read as four columns of one buffer (gpu/vegetation.js instanceColumns) and the tint as an instanced buffer of
// its own over the attribute's array (its version passed on in sync), so a fruit needs six vertex buffers.

const RECIPROCAL_PI = 0.3183098861837907;
const OUTSIDE = vec4(2.0, 2.0, 2.0, 1.0);
const SHININESS = 48, SPECULAR = 0.16;   // fruit.js fruitMaterial's own
const hemi = N => mix(su(atmo.ambientGround), su(atmo.ambientSky), dot(N, su(treeLights.upView)).mul(0.5).add(0.5));

// an instanced attribute that is not the geometry's (instanceColor): an InstancedInterleavedBuffer over its array
const COLS = new Map();
function instAttr(attr, type) {
  let e = COLS.get(attr);
  if (!e) { const ib = new THREE.InstancedInterleavedBuffer(attr.array, attr.itemSize, 1); e = { attr, ib, node: instancedBufferAttribute(ib, type, attr.itemSize, 0) }; COLS.set(attr, e); }
  return e.node;
}
function syncCols() { for (const [a, e] of COLS) if (e.ib.version !== a.version) e.ib.version = a.version; }

// fruit.js SEAT: the distance to slide toward the eye (y) and keep (x: 0 hidden), for the fruit at f on plant p (C, R)
const fruitSeat = (f, p) => {
  const V0 = cameraPosition.sub(p.xyz).toVar(), dc = length(V0).toVar(), V = V0.div(max(dc, 1e-3)).toVar();
  const pull = min(p.w.mul(0.6), max(dc.sub(0.3), 0.0)), off = dot(f.sub(p.xyz), V).toVar();
  const keep = smoothstep(-0.3, -0.1, off.div(p.w));
  return select(p.w.lessThanEqual(0.0), vec2(1.0, 0.0), vec2(keep, max(0.0, pull.add(0.03).sub(off))));
};

export function fruitNodeMaterial(U) {
  const m = new MeshBasicNodeMaterial(); m.name = 'gpu fruit';
  m.setupPosition = () => positionLocal;   // (the instance matrix read by hand)
  const vNormal = varyingProperty('vec3', 'vNormal'), vView = varyingProperty('vec3', 'vViewPosition'), vColor = varyingProperty('vec3', 'vColor'), vK = varyingProperty('float', 'vFruitK');
  m.vertexNode = Fn(builder => {
    const obj = builder.object;
    if (!obj.instanceMatrix || !obj.instanceColor) throw new Error('gpu/fruit: a fruit material on a mesh without instances');
    const I = instanceColumns(obj.instanceMatrix), IM = mat4(I[0], I[1], I[2], I[3]).toVar(), MI = modelWorldMatrix.mul(IM).toVar();
    const body = su(U.body);
    const fc = MI.mul(vec4(0.0, 0.0, 0.0, 1.0)).toVar();
    const seat = fruitSeat(fc.xyz, attribute('aPlant', 'vec4')).toVar();
    const fk = float(1.0).sub(smoothstep(body.z, body.w, distance(fc.xz, body.xy))).mul(seat.x).toVar();
    vK.assign(fk);
    vColor.assign(attribute('color', 'vec3').mul(instAttr(obj.instanceColor, 'vec3')));
    const bm0 = I[0].xyz, bm1 = I[1].xyz, bm2 = I[2].xyz, tn = attribute('normal', 'vec3').div(vec3(dot(bm0, bm0), dot(bm1, bm1), dot(bm2, bm2))).toVar();
    vNormal.assign(normalize(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(bm0.mul(tn.x).add(bm1.mul(tn.y)).add(bm2.mul(tn.z)), 0.0))).xyz));
    const mp = MI.mul(vec4(positionGeometry.mul(fk), 1.0)).toVar();
    const toEye = cameraPosition.sub(fc.xyz).toVar(), de = length(toEye).toVar(), sk = de.sub(seat.y).div(max(de, 1e-3));
    const w = fc.xyz.add(mp.xyz.sub(fc.xyz).mul(sk)).add(toEye.div(max(de, 1e-3)).mul(seat.y));
    const mv = cameraViewMatrix.mul(vec4(w, mp.w)).toVar();
    vView.assign(mv.xyz.negate());
    return cameraProjectionMatrix.mul(mv);
  })();
  m.outputNode = clientOutput(Fn(() => {
    const diffuse = vColor.toVar(), N = normalize(vNormal).toVar(), V = normalize(vView).toVar();
    // three's Blinn-Phong: the sun (one directional light) and the hemisphere light
    const L0 = su(treeLights.sunView), C = su(atmo.sunLight);
    const irr = C.mul(saturate(dot(N, L0))).toVar();
    const H = normalize(L0.add(V)).toVar(), dotNH = saturate(dot(N, H)), dotVH = saturate(dot(V, H)).toVar();
    const fres = exp2(dotVH.mul(-5.55473).sub(6.98316).mul(dotVH));
    const F = vec3(SPECULAR).mul(float(1.0).sub(fres)).add(fres);
    const D = float(RECIPROCAL_PI).mul(SHININESS * 0.5 + 1.0).mul(pow(dotNH, SHININESS));
    const out = irr.mul(diffuse.mul(RECIPROCAL_PI)).add(hemi(N).mul(diffuse.mul(RECIPROCAL_PI))).add(irr.mul(F.mul(D.mul(0.25))))
      .add(diffuse.mul(su(U.self)).mul(vK));   // (the emissive: lit a little from within by the fade)
    return vec4(out, 1.0);
  })());
  return m;
}

// fruit.js glowMaterial: the billboard, additive, no depth write, its colour the instance's, written as the GLSL's
export function glowNodeMaterial(U) {
  const m = new MeshBasicNodeMaterial(); m.name = 'gpu fruit glow';
  m.transparent = true; m.depthWrite = false; m.blending = THREE.AdditiveBlending;
  m.setupPosition = () => positionLocal;
  const vUv = varyingProperty('vec2', 'vUv'), vI = varyingProperty('float', 'vI'), vCol = varyingProperty('vec3', 'vCol');
  m.vertexNode = Fn(builder => {
    const obj = builder.object, I = instanceColumns(obj.instanceMatrix), body = su(U.body);
    const c = modelWorldMatrix.mul(mat4(I[0], I[1], I[2], I[3])).mul(vec4(0.0, 0.0, 0.0, 1.0)).toVar();
    const seat = fruitSeat(c.xyz, attribute('aPlant', 'vec4')).toVar();
    const fk = float(1.0).sub(smoothstep(body.z, body.w, distance(c.xz, body.xy))).mul(seat.x);
    const d = distance(c.xyz, cameraPosition).toVar();
    const i = fk.mul(su(U.gain)).mul(smoothstep(0.25, 1.2, d)).toVar();
    vI.assign(i);
    c.xyz.addAssign(normalize(cameraPosition.sub(c.xyz)).mul(seat.y)); d.subAssign(seat.y);
    const mv = cameraViewMatrix.mul(c).toVar();
    mv.xyz.addAssign(normalize(mv.xyz.negate()).mul(select(seat.y.greaterThan(0.0), float(0.03), min(0.35, d.mul(0.2)))));
    mv.xy.addAssign(positionGeometry.xy.mul(attribute('aSize', 'float')).mul(float(1.0).add(d.mul(0.04))));
    vUv.assign(positionGeometry.xy); vCol.assign(instAttr(obj.instanceColor, 'vec3'));
    return select(i.greaterThan(0.002), cameraProjectionMatrix.mul(mv), OUTSIDE);
  })();
  m.outputNode = Fn(() => {
    const r = length(vUv).toVar();
    const a = pow(max(0.0, float(1.0).sub(r)), 1.6).mul(0.95).add(exp(r.mul(r).mul(-30.0)).mul(0.35)).mul(vI).mul(smoothstep(1.0, 0.85, r)).toVar();
    Discard(a.lessThan(0.003));
    return vec4(vCol, a);
  })();
  return m;
}

// The page's fruit: every kind's mesh on fruitNodeMaterial (made per mesh, and again when its instance arrays are
// replaced), the glow on glowNodeMaterial; aPlant and aSize static (the client sets needsUpdate when it rebuilds)
export function portFruit(F) {
  const mats = new WeakMap(), glow = glowNodeMaterial(F.U);
  const port = {
    sync() {
      for (const m of F.meshes.values()) {
        let e = mats.get(m);
        if (!e || e.attr !== m.instanceMatrix || e.col !== m.instanceColor) { if (e) e.mat.dispose(); e = { attr: m.instanceMatrix, col: m.instanceColor, mat: fruitNodeMaterial(F.U) }; mats.set(m, e); }
        if (m.material !== e.mat) m.material = e.mat;
        const a = m.geometry.attributes.aPlant; if (a && a.usage !== THREE.StaticDrawUsage) a.setUsage(THREE.StaticDrawUsage);
      }
      if (F.glow.material !== glow) F.glow.material = glow;
      for (const a of [F.aSize, F.gPlant]) if (a.usage !== THREE.StaticDrawUsage) a.setUsage(THREE.StaticDrawUsage);
      syncCols();
    },
  };
  port.sync();
  return port;
}
