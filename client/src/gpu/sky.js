import * as THREE from 'three';
import { MeshBasicNodeMaterial, RenderTarget } from 'three/webgpu';
import {
  Fn, If, vec2, vec3, vec4, float, abs, max, min, clamp, mix, smoothstep, exp, pow, sqrt, acos, dot, normalize, varying, uv,
  texture, modelWorldMatrix, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, positionGeometry,
} from 'three/tsl';
import { Sky } from '../preethamSky.js';
import { SKY_ORDER } from '../sky.js';
import { uniforms as atmo, CLOUD_LAYERS, CLOUD_SLICES, CLOUD_PERIOD, CLOUD_BAKE_RES, CLOUD_BAKE_STRIPS } from '../atmosphere.js';
import { clientOutput } from './output.js';
import { su } from './shared.js';
import { A, cloudNoise, rot, rotOf, inv, cloudLarge, cloudShapeAt, cloudBodyAt, cloudCover0, atmoMieLobe, atmoLobe, atmoSky, atmoLum, atmosphereApply } from './atmosphere.js';

// sky.js and preethamSky.js in TSL: three r170's Preetham dome (kept verbatim in preethamSky.js; r186's TSL SkyMesh is
// the r183+ dome, whose look the client did not keep: preethamSky.js's header), with atmosphere.js's attachSky patch (the
// gold sun lobe, the hazy plain below the horizon, the weather, the cirrus and the cumulus slab) and the cloud shadow bake.

// The dome's fragment colour (linear, before tone mapping): S is the Sky's own uniforms dict (turbidity, rayleigh,
// mieCoefficient, mieDirectionalG, sunPosition, up), set by Atmosphere.update through atmosphere.skyMaterial.
export function skyColour(S) {
  const sunPosition = su(S.sunPosition), up = su(S.up);
  const e = 2.71828182845904523536028747135266249775724709369995957;
  const totalRayleigh = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
  const MieConst = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
  const cutoffAngle = 1.6110731556870734, steepness = 1.5, EE = 1000.0;
  // the vertex stage's values (Sky.SkyShader.vertexShader), as varyings
  const vWorldPosition = varying(modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz);
  const sunDirV = normalize(sunPosition);
  const vSunDirection = varying(sunDirV);
  const zc = clamp(dot(sunDirV, up), -1.0, 1.0);
  const vSunE = varying(float(EE).mul(max(0.0, float(1.0).sub(pow(float(e), float(cutoffAngle).sub(acos(zc)).div(steepness).negate())))));
  const sunfadeV = float(1.0).sub(clamp(float(1.0).sub(exp(sunPosition.y.div(450000.0))), 0.0, 1.0));
  const vSunfade = varying(sunfadeV);
  const vBetaR = varying(totalRayleigh.mul(su(S.rayleigh).sub(float(1.0).mul(sunfadeV.oneMinus()))));
  const vBetaM = varying(MieConst.mul(float(0.434).mul(float(0.2).mul(su(S.turbidity)).mul(10E-18))).mul(su(S.mieCoefficient)));
  return Fn(() => {
    const pi = 3.141592653589793238462643383279502884197169;
    const rayleighZenithLength = 8.4E3, mieZenithLength = 1.25E3;
    const sunAngularDiameterCos = 0.999956676946448443553574619906976478926848692873900859324;
    const THREE_OVER_SIXTEENPI = 0.05968310365946075, ONE_OVER_FOURPI = 0.07957747154594767;
    const direction = normalize(vWorldPosition.sub(cameraPosition)).toVar();
    const zenithAngle = acos(max(0.0, dot(up, direction))).toVar();
    const inverse = float(1.0).div(zenithAngle.cos().add(float(0.15).mul(pow(float(93.885).sub(zenithAngle.mul(180.0).div(pi)), -1.253)))).toVar();
    const sR = inverse.mul(rayleighZenithLength), sM = inverse.mul(mieZenithLength);
    const Fex = exp(vBetaR.mul(sR).add(vBetaM.mul(sM)).negate()).toVar();
    const cosTheta = dot(direction, vSunDirection).toVar();
    const ct = cosTheta.mul(0.5).add(0.5);
    const rPhase = float(THREE_OVER_SIXTEENPI).mul(pow(ct, 2.0).add(1.0));
    const betaRTheta = vBetaR.mul(rPhase);
    const g = su(S.mieDirectionalG), g2 = pow(g, 2.0);
    const mPhase = float(ONE_OVER_FOURPI).mul(g2.oneMinus().mul(float(1.0).div(pow(float(1.0).sub(g.mul(2.0).mul(cosTheta)).add(g2), 1.5))));
    const betaMTheta = vBetaM.mul(mPhase);
    const ratio = betaRTheta.add(betaMTheta).div(vBetaR.add(vBetaM)).toVar();
    const Lin = pow(vSunE.mul(ratio).mul(Fex.oneMinus()), vec3(1.5)).toVar();
    Lin.mulAssign(mix(vec3(1.0), pow(vSunE.mul(ratio).mul(Fex), vec3(1.0 / 2.0)), clamp(pow(float(1.0).sub(dot(up, vSunDirection)), 5.0), 0.0, 1.0)));
    const L0 = vec3(0.1).mul(Fex).toVar();
    const sundisk = smoothstep(sunAngularDiameterCos, sunAngularDiameterCos + 0.00002, cosTheta);
    L0.addAssign(vSunE.mul(19000.0).mul(Fex).mul(sundisk));
    const texColor = Lin.add(L0).mul(0.04).add(vec3(0.0, 0.0003, 0.00075));
    const retColor = pow(texColor, vec3(float(1.0).div(vSunfade.mul(1.2).add(1.2)))).toVar();
    attachSkyPatch(retColor, direction);
    return vec4(retColor, 1.0);
  })();
}

// atmosphere.js attachSky's replacement of the dome's last line, on retColor in place
const R = Object.fromEntries(Object.keys(CLOUD_LAYERS).map(k => [k, rotOf(CLOUD_LAYERS[k][1])]));
function attachSkyPatch(retColor, direction) {
  const camY = cameraPosition.y;
  retColor.mulAssign(mix(vec3(1.0), A.sunGlowTint, max(sqrt(atmoMieLobe(direction)), atmoLobe(direction).mul(smoothstep(0.0, 0.35, direction.y).oneMinus()))));
  If(direction.y.lessThan(0.0).and(camY.greaterThan(A.landHeight)), () => {
    const r = direction.mul(min(camY.sub(A.landHeight).div(direction.y.negate()), 80000.0));
    const land = vec3(0.15, 0.145, 0.095).mul(A.sunLight.mul(max(A.sunDir.y, 0.0)).add(A.ambientSky)).mul(0.3183099);
    retColor.assign(atmosphereApply(land, cameraPosition.add(r), cameraPosition));
  });
  If(direction.y.greaterThan(0.0), () => {
    const wx = A.skyWx;
    retColor.assign(mix(retColor, vec3(atmoLum(retColor)).mul(wx.w), wx.x));
    retColor.assign(mix(retColor, atmoSky(direction), wx.y.mul(float(1.0).sub(smoothstep(0.1, 0.9, direction.y).mul(0.6)))));
    const mu = dot(direction, A.sunDir), horizon = smoothstep(0.0, 0.1, direction.y).toVar();
    const silver = float(0.5).add(float(0.5 * 0.6975).div(pow(float(1.3025).sub(mu.mul(1.1)), 1.5))).toVar();
    const tc = A.cloudHeight.add(A.cloudCirrus.w).sub(camY).div(direction.y).toVar();
    const cpw = cameraPosition.xz.add(direction.xz.mul(tc));
    const cp = rot(cpw, R.cirrus).mul(vec2(inv('cirrus'), +(3 / CLOUD_LAYERS.cirrus[0]).toExponential(6))).add(A.cloudCirrus.xy);
    const cn = texture(cloudNoise(), cp).ga.toVar();
    const ci = smoothstep(0.5, 1.15, cn.x.mul(0.85).add(cn.y.mul(0.25))).mul(A.cloudCirrus.z).mul(horizon);
    const cirrus = A.cloudSun.mul(silver.mul(0.16).add(0.10)).add(A.ambientSky.mul(0.75)).toVar();
    cirrus.assign(mix(cirrus, atmoSky(direction), exp(tc.negate().mul(A.hazeDensity.mul(0.3).add(A.hazeRayleigh.g)).mul(0.5)).oneMinus()));
    retColor.assign(mix(retColor, cirrus, min(ci.mul(0.4), wx.z)));
    const EH = A.cloudShape.z, TK = A.cloudShape.w;
    const tb = A.cloudHeight.sub(camY).div(direction.y).toVar();
    const pb = cameraPosition.xz.add(direction.xz.mul(tb)).toVar(), dxz = direction.xz.mul(TK.div(direction.y)).toVar();
    const L = cloudLarge(pb).toVar();
    const T = float(1.0).toVar(), wf = float(0.0).toVar(), wh = float(0.0).toVar(), wd = float(0.0).toVar(), w0 = float(0.0).toVar(), wp = vec2(0.0).toVar();
    for (let k = 0; k < CLOUD_SLICES; k++) {
      // the GLSL loop's `if (T < 0.03) break;`: T only falls, so each later slice is skipped once it is under
      If(T.greaterThanEqual(0.03), () => {
        const f = k / CLOUD_SLICES;
        const p = pb.add(dxz.mul(f)).toVar();
        const s = cloudShapeAt(p, L);
        const x = s.x.sub(EH.mul(f * f)).toVar(), w = cloudCover0(x).mul(T).toVar();
        wf.addAssign(w.mul(f)); wh.addAssign(w.mul(clamp(x.div(EH), 0.0, 1.0))); wd.addAssign(w.mul(s.d)); wp.addAssign(p.mul(w));
        if (k === 0) w0.assign(w);
        T.subAssign(w);
      });
    }
    const a = T.oneMinus().toVar();
    If(a.greaterThan(0.003), () => {
      const hf = wf.div(a).toVar(), hh = wh.div(a).toVar(), hd = wd.div(a), ph = wp.div(a).toVar();
      const stp = A.sunDir.xz.div(max(A.sunDir.y, 0.15)).mul(TK.mul(0.3)).toVar();
      const occ = max(cloudBodyAt(ph.add(stp), L).sub(hf.add(0.3).mul(EH)), 0.0).add(max(cloudBodyAt(ph.add(stp.mul(2.2)), L).sub(hf.add(0.66).mul(EH)), 0.0));
      const sunC = A.cloudSun.mul(exp(occ.div(EH).mul(2.5).negate())).toVar();
      const lump = mix(0.8, 1.12, hd);
      const base = A.ambientSky.mul(float(0.62).sub(hh.mul(0.25))).add(A.ambientGround.mul(0.25)).add(sunC.mul(exp(hh.mul(-3.0)).mul(0.05).add(silver.mul(0.12).mul(exp(hh.mul(-7.0))))));
      const facing = mix(float(0.5).sub(dot(normalize(direction.xz.add(1e-5)), normalize(A.sunDir.xz.add(1e-5))).mul(0.5)), float(1.0), clamp(A.sunDir.y.mul(1.4), 0.0, 1.0));
      const side = A.ambientSky.mul(hf.mul(0.2).add(0.5)).add(A.ambientGround.mul(0.12))
        .add(sunC.mul(facing.mul(0.32).add(0.05).mul(hf.mul(0.4).add(0.6)).add(silver.mul(0.06).mul(exp(hh.mul(-4.0))))));
      const cc = mix(side, base, w0.div(a)).mul(lump).toVar();
      cc.assign(mix(cc, atmoSky(direction), exp(tb.negate().mul(A.hazeDensity.add(A.hazeRayleigh.g)).mul(0.5)).oneMinus()));
      retColor.assign(mix(retColor, cc, a.mul(horizon).mul(A.cloudOpacity)));
    });
  });
}

export function skyMaterial(S, { output = 'material' } = {}) {
  const m = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  m.name = 'sky';
  const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(positionGeometry, 1.0))));
  m.vertexNode = vec4(clip.xy, clip.w, clip.w);   // on the far plane (the GLSL's gl_Position.z = gl_Position.w)
  const col = skyColour(S);
  m.outputNode = output === 'material' ? clientOutput(col) : col;
  return m;
}

// The cloud shadow bake (atmosphere.js cloudBakePass) on a WebGPURenderer: the same strips, origin and swap, into
// RenderTargets; uniforms.cloudMap takes the finished one, as the WebGL bake does.
export class CloudBake {
  constructor() {
    this.targets = [0, 1].map(() => {
      const t = new RenderTarget(CLOUD_BAKE_RES, CLOUD_BAKE_RES, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false });
      t.texture.colorSpace = THREE.NoColorSpace; t.texture.wrapS = t.texture.wrapT = THREE.ClampToEdgeWrapping; t.scissorTest = true;
      return t;
    });
    this.back = 1; this.step = 0; this.origin = new THREE.Vector2();
    // the origin the strips are baked at, one vector for good, copied into in place (as the client's bakeOrigin uniform):
    // su holds a vector by reference and takes a new object only at syncShared, so a fresh one put in its { value } was
    // read only from the next sync, and every strip baked before it (a map's first strip in play, all eight of
    // applyState's) drew at the previous origin while cloudOffset placed the map at the new one: a shifted cloud shadow
    this.bakeOrigin = new THREE.Vector2(); this.originU = { value: this.bakeOrigin };
    const m = this.material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    m.vertexNode = vec4(positionGeometry.xy, 0.0, 1.0);
    // the map's v as three's WebGPURenderer samples a render target: its v = 0 is the image's top on both backends (the
    // GLSL backend flips v for a render-target texture, TextureNode.setupUV; WebGPU's rows are top-down), where the GL
    // client's is the bottom. With the plane's own uv the strips were baked mirrored in v and the ground read each cloud
    // shadow reflected across the map's middle row (docs/webgpu-port.md, "The cloud shadow at Lamar in July")
    const vUv = varying(vec2(uv().x, uv().y.oneMinus()));
    m.outputNode = Fn(() => {
      const p = su(this.originU).add(vUv.mul(CLOUD_PERIOD)).toVar(), dxz = A.sunDir.xz.div(max(A.sunDir.y, 0.12)).mul(A.cloudShape.w).toVar();
      const L = cloudLarge(p).toVar();
      const T = float(1.0).toVar(), xm = float(0.0).toVar();
      for (let k = 0; k < CLOUD_SLICES; k++) {
        const f = k / CLOUD_SLICES;
        const x = cloudShapeAt(p.add(dxz.mul(f)), L).x.sub(A.cloudShape.z.mul(f * f)).toVar();
        T.mulAssign(cloudCover0(x).oneMinus()); xm.assign(max(xm, x));
      }
      return vec4(T.oneMinus().mul(mix(0.55, 1.0, smoothstep(float(0.0), A.cloudShape.z.mul(0.6), xm))), 0.0, 0.0, 1.0);
    })();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(quad); this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    atmo.cloudMap.value = this.targets[0].texture;
  }
  // atmosphere.js Atmosphere.bakeClouds, line for line
  bake(renderer, camera) {
    const k = this.step++ % CLOUD_BAKE_STRIPS, texel = CLOUD_PERIOD / CLOUD_BAKE_RES;
    if (k === 0) {
      const s = atmo.sunDir.value, d = (atmo.cloudHeight.value - atmo.hazeBase.value) / Math.max(s.y, 0.12) * 0.6;
      this.origin.set(Math.round((camera.position.x + s.x * d - CLOUD_PERIOD / 2) / texel) * texel, Math.round((camera.position.z + s.z * d - CLOUD_PERIOD / 2) / texel) * texel);
      this.bakeOrigin.copy(this.origin);
    }
    const t = this.targets[this.back], h = CLOUD_BAKE_RES / CLOUD_BAKE_STRIPS;
    t.scissor.set(0, k * h, CLOUD_BAKE_RES, h);
    const prev = renderer.getRenderTarget(), clr = renderer.autoClear, sct = renderer.getScissorTest();
    // a WebGPU pass clears the whole attachment whatever the scissor: load, and let the quad write its strip
    renderer.autoClear = false; renderer.setScissorTest(true);
    renderer.setRenderTarget(t); renderer.render(this.scene, this.camera); renderer.setRenderTarget(prev);
    renderer.autoClear = clr; renderer.setScissorTest(sct);
    if (k === CLOUD_BAKE_STRIPS - 1) {
      atmo.cloudMap.value = t.texture;
      atmo.cloudOffset.value.set(-this.bakeOrigin.x / CLOUD_PERIOD, -this.bakeOrigin.y / CLOUD_PERIOD);
      this.back = 1 - this.back;
    }
  }
}

// sky.js SkyDome for a WebGPURenderer: the same dome and order, the node material, and the bake above.
export class SkyDomeGPU {
  constructor(scene, renderer, atmosphere, { output = 'material' } = {}) {
    this.sky = new Sky(); this.sky.scale.setScalar(450000); scene.add(this.sky);
    this.sky.renderOrder = SKY_ORDER;
    this.renderer = renderer; this.atmosphere = atmosphere;
    scene.fog = null;
    atmosphere.attachSky(this.sky);   // Atmosphere.update sets the dome's own uniforms through it (sky.material stays its uniforms' home)
    this.uniformsDict = this.sky.material.uniforms;
    this.glslMaterial = this.sky.material;
    this.sky.material = skyMaterial(this.uniformsDict, { output });
    this.bake = new CloudBake();
  }
  update(camera) {
    this.renderer.toneMappingExposure = this.atmosphere.exposure;
    this.bake.bake(this.renderer, camera);
  }
}
