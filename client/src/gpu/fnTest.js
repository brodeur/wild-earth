// The TSL library against its GLSL, numerically (client/webgpu_fn_test.html; docs/webgpu-port.md "Step 1").
// Each case is one expression of the grid coordinate g (0..1 on an N x N grid of pixel centres), written once in GLSL
// over the client's own chunks (ATMOSPHERE_GLSL, WIND_GLSL, GROUND_GLSL, ...) and once in TSL over gpu/*.js, rendered
// into an RGBA float target by WebGLRenderer, by WebGPURenderer and by WebGPURenderer on its WebGL2 backend, with the
// same uniform values (the shared objects) and textures; RESULT holds the largest absolute and relative difference per
// case and channel. ?n= the grid size (default 64), ?only=name,name.
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { Fn, vec2, vec3, vec4, float, uv, floor, fract, exp, mix, cos, sin, dFdx, dFdy, fwidth } from 'three/tsl';
import { Atmosphere, uniforms as atmo, ATMOSPHERE_GLSL } from '../atmosphere.js';
import { windUniforms, WIND_GLSL } from '../wind.js';
import { sunDirection, SEASON_LOOK } from '../season.js';
import { glMipped } from './diag.js';
import { syncShared } from './shared.js';
import * as TA from './atmosphere.js';
import * as TW from './wind.js';
import { CASES as GROUND_CASES, setupGround } from './groundTest.js';
import { SHADOW_CASES } from './shadowTest.js';
import { TREE_CASES, TREE_GLSL, TREE_UNIFORMS } from './treeTest.js';
import { FAR_CASES, FAR_GLSL, FAR_UNIFORMS } from './farTest.js';

const P = new URLSearchParams(location.search);
const N = +(P.get('n') || 64), ONLY = P.get('only')?.split(',');
const out = document.getElementById('out'), log = s => { out.textContent += '\n' + s; };
out.textContent = `grid ${N} x ${N}`;
const RESULT = window.RESULT = { n: N, cases: {}, done: false };

// a direction from g: azimuth around, elevation -85..85 degrees
const DIR_GLSL = 'vec3 dirOf(vec2 g) { float az = g.x * 6.2831853, el = (g.y - 0.5) * 2.967; return vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az)); }';
const dirOf = g => { const az = g.x.mul(6.2831853), el = g.y.sub(0.5).mul(2.967); return vec3(cos(el).mul(cos(az)), sin(el), cos(el).mul(sin(az))); };

const CASES = [
  // grass.js's per-blade hash (h11: fract(sin(n) x 43758.5453123)) over the card bake's arguments (0..150), and sin alone
  { name: 'grass.h11', glsl: 'float n = g.x * 150.0 + g.y * 0.37; o = vec4(fract(sin(n) * 43758.5453123), sin(n), fract(sin(n * 0.5 + 3.0) * 43758.5453123), 0.0);',
    tsl: g => { const n = g.x.mul(150.0).add(g.y.mul(0.37)).toVar(); return vec4(fract(sin(n).mul(43758.5453123)), sin(n), fract(sin(n.mul(0.5).add(3.0)).mul(43758.5453123)), 0.0); } },
  { name: 'wind.gust', glsl: 'vec2 p = (g - 0.5) * 400.0; o = vec4(gust(p), wNoise(p * 0.1), wHash(floor(p)), 0.0);',
    tsl: g => { const p = g.sub(0.5).mul(400.0); return vec4(TW.gust(p), TW.wNoise(p.mul(0.1)), TW.wHash(floor(p)), 0.0); } },
  { name: 'diag.derivatives', glsl: 'vec2 p = g.yx * g * 1000.0 + sin(g * 37.0 + g.yx * 11.0) * 5.0; o = vec4(dFdx(p.x), dFdy(p.y), fwidth(p.x), dFdy(p.x));',
    tsl: g => { const p = g.yx.mul(g).mul(1000.0).add(sin(g.mul(37.0).add(g.yx.mul(11.0))).mul(5.0)).toVar(); return vec4(dFdx(p.x), dFdy(p.y), fwidth(p.x), dFdy(p.x)); } },
  { name: 'wind.gustWorld', glsl: 'vec2 p = (g - 0.5) * 400.0 + vec2(5000.0, -5000.0); o = vec4(gust(p), wNoise(p * 0.1), wHash(floor(p)), 0.0);',
    tsl: g => { const p = g.sub(0.5).mul(400.0).add(vec2(5000.0, -5000.0)); return vec4(TW.gust(p), TW.wNoise(p.mul(0.1)), TW.wHash(floor(p)), 0.0); } },
  { name: 'atmo.sky', glsl: 'vec3 v = dirOf(g); o = vec4(atmoSky(v), atmoMieLobe(v));',
    tsl: g => { const v = dirOf(g); return vec4(TA.atmoSky(v), TA.atmoMieLobe(v)); } },
  { name: 'atmo.lobe', glsl: 'vec3 v = dirOf(g); o = vec4(atmoLobe(v), atmoLum(v * 0.5 + 0.5), 0.0, 0.0);',
    tsl: g => { const v = dirOf(g); return vec4(TA.atmoLobe(v), TA.atmoLum(v.mul(0.5).add(0.5)), 0.0, 0.0); } },
  { name: 'atmo.T', glsl: 'vec3 r = dirOf(g) * exp(g.x * 11.0); o = vec4(atmoT(r, cameraPosition.y), atmoDepth(hazeHeightFalloff, length(r), r.y, cameraPosition.y) * 1e-4);',
    tsl: g => { const r = dirOf(g).mul(exp(g.x.mul(11.0))).toVar(); return vec4(TA.atmoT(r, W.TSL.cameraPosition.y), TA.atmoDepth(TA.A.hazeHeightFalloff, r.length(), r.y, W.TSL.cameraPosition.y).mul(1e-4)); } },
  { name: 'atmo.apply', glsl: 'vec3 r = dirOf(g) * exp(1.0 + g.x * 10.0); vec3 c = vec3(g, 0.3) * 0.6; o = vec4(atmosphereApply(c, cameraPosition + r, cameraPosition), 0.0);',
    tsl: g => { const r = dirOf(g).mul(exp(g.x.mul(10.0).add(1.0))); const c = vec3(g, 0.3).mul(0.6); return vec4(TA.atmosphereApply(c, W.TSL.cameraPosition.add(r), W.TSL.cameraPosition), 0.0); } },
  { name: 'atmo.split', glsl: 'vec3 v = dirOf(g); vec3 r = v * exp(1.0 + g.x * 10.0); vec3 T = atmoTransmittance(r, cameraPosition.y); o = vec4(atmoInscatter(v), T.b);',
    tsl: g => { const v = dirOf(g).toVar(), r = v.mul(exp(g.x.mul(10.0).add(1.0))); const s = TA.atmoSplit(r, W.TSL.cameraPosition.y); return vec4(s.inscatter(v), s.T.b); } },
  { name: 'cloud.large', glsl: 'vec2 p = (g - 0.5) * 60000.0; vec3 L = cloudLarge(p); o = vec4(L.xy / 900.0, L.z, cloudBodyAt(p, L));',
    tsl: g => { const p = g.sub(0.5).mul(60000.0).toVar(), L = TA.cloudLarge(p).toVar(); return vec4(L.xy.div(900.0), L.z, TA.cloudBodyAt(p, L)); } },
  { name: 'cloud.shape', glsl: 'vec2 p = (g - 0.5) * 60000.0; vec3 L = cloudLarge(p); float x = cloudShapeAt(p, L); o = vec4(x, cloudBillow, cloudCover0(x), cloudCover0(x + 0.1));',
    tsl: g => { const p = g.sub(0.5).mul(60000.0).toVar(), L = TA.cloudLarge(p).toVar(); const s = TA.cloudShapeAt(p, L); const x = s.x.toVar(); return vec4(x, s.d, TA.cloudCover0(x), TA.cloudCover0(x.add(0.1))); } },
  { name: 'cloud.only', glsl: 'vec3 wp = vec3((g.x - 0.5) * 40000.0, 1500.0 + g.y * 300.0, (g.y - 0.5) * 40000.0); o = vec4(cloudOnly(wp), atmoCloudDensity(wp.xz), 0.0, 0.0);',
    tsl: g => { const wp = vec3(g.x.sub(0.5).mul(40000.0), g.y.mul(300.0).add(1500.0), g.y.sub(0.5).mul(40000.0)).toVar(); return vec4(TA.cloudOnly(wp), TA.atmoCloudDensity(wp.xz), 0.0, 0.0); } },
  { name: 'diag.noiseLod0', glsl: 'o = textureLod(cloudNoise, g * 3.7 + 0.013, 0.0);', tsl: g => TA.cloudNoiseLod(g.mul(3.7).add(0.013), 0.0) },
  { name: 'diag.noiseLod2', glsl: 'o = textureLod(cloudNoise, g * 3.7 + 0.013, 2.0);', tsl: g => TA.cloudNoiseLod(g.mul(3.7).add(0.013), 2.0) },
  { name: 'diag.noiseAuto', glsl: 'o = texture2D(cloudNoise, g * 23.7 + 0.013);', tsl: g => TA.cloudNoiseLod(g.mul(23.7).add(0.013), null) },
  ...GROUND_CASES,
  ...SHADOW_CASES,
  ...TREE_CASES,
  ...FAR_CASES,
];

const PROBE = { name: 'probe', glsl: 'o = vec4(g, 0.0, 1.0);', tsl: g => vec4(g, 0.0, 1.0) };

function glslRun(renderer, cases, uniformsAll, extraGLSL) {
  const rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 0.5, 60000);
  cam.position.set(300, 1650, -200); cam.updateMatrixWorld();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const res = {};
  for (const c of cases) {
    c.setup?.(renderer);
    quad.material = new THREE.ShaderMaterial({ uniforms: uniformsAll, toneMapped: false, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv;\n${ATMOSPHERE_GLSL}\n${WIND_GLSL}\n${extraGLSL}\n${DIR_GLSL}\nvoid main() { vec2 g = vUv; vec4 o = vec4(0.0);\n${c.glsl}\n gl_FragColor = o; }` });
    c.before?.();
    renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); c.after?.();
    const a = new Float32Array(N * N * 4); renderer.readRenderTargetPixels(rt, 0, 0, N, N, a);
    res[c.name] = a; quad.material.dispose();
  }
  return res;
}
async function tslRun(renderer, cases) {
  const rt = new W.RenderTarget(N, N, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 0.5, 60000);
  cam.position.set(300, 1650, -200); cam.updateMatrixWorld();
  const mat0 = new W.MeshBasicNodeMaterial();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat0); quad.frustumCulled = false; scene.add(quad);
  const res = {};
  for (const c of cases) {
    c.setup?.(renderer);
    const m = new W.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    m.vertexNode = vec4(W.TSL.positionGeometry.xy, 0.0, 1.0);
    m.fragmentNode = Fn(() => c.tsl(uv()))();
    quad.material = m;
    c.before?.();
    syncShared();
    renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); c.after?.();
    const a = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, N, N);
    res[c.name] = new Float32Array(a.buffer ? a : a);
    m.dispose();
  }
  return res;
}
// rows in g.y order, from the probe's own g.y in each row
function orient(arrs) {
  const p = arrs.probe, flip = p[1] > p[(N - 1) * N * 4 + 1];
  if (!flip) return arrs;
  const o = {};
  for (const [k, a] of Object.entries(arrs)) { const b = new Float32Array(a.length); for (let j = 0; j < N; j++) b.set(a.subarray(j * N * 4, (j + 1) * N * 4), (N - 1 - j) * N * 4); o[k] = b; }
  return o;
}
function compare(a, b) {
  let absMax = [0, 0, 0, 0], relMax = [0, 0, 0, 0], at = [0, 0, 0, 0], nan = 0, over = [0, 0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i], ch = i & 3;
    if (Number.isNaN(x) !== Number.isNaN(y)) { nan++; continue; }
    if (Number.isNaN(x)) continue;
    const d = Math.abs(x - y), r = d / Math.max(Math.abs(x), 1e-3);
    if (d > absMax[ch]) { absMax[ch] = d; at[ch] = i >> 2; }
    if (r > 1e-3) over[ch]++;
    if (r > relMax[ch]) relMax[ch] = r;
  }
  const f = v => +v.toPrecision(3);
  return { abs: absMax.map(f), rel: relMax.map(f), worstCell: at.map(c => [c % N, Math.floor(c / N)]), cellsOver1e3: over, nanMismatch: nan };
}

async function main() {
  // the uniform values of a real day: the home tile's floor, its latitude, 10:00 in spring, a camera 150 m up
  const tile = { heights: { at: () => 120 }, size: 10000 };
  const atm = new Atmosphere(tile);
  atmo.cloudNoise.value.onUpdate = null;   // keep its texels: three renderers upload it here (gpuRelease.js drops them after the first)
  if (P.get('aniso')) atmo.cloudNoise.value.anisotropy = +P.get('aniso');   // a diagnostic: the noise's anisotropy (4 in the client)
  if (P.get('glmips') === '1') atmo.cloudNoise.value = glMipped(atmo.cloudNoise.value);   // the GL's own mip levels (diag.js)
  const cam = new THREE.PerspectiveCamera(50, 1.6, 0.5, 60000); cam.position.set(300, 1650, -200); cam.lookAt(2000, 1500, -3000); cam.updateMatrixWorld();
  const sun = sunDirection(38.6, 'spring', 10);
  for (let i = 0; i < 5; i++) atm.update(0.2, sun, SEASON_LOOK.spring, 'spring', 10, cam, null);
  windUniforms.time.value = 37.3;
  // a cloud bake stand-in, the same texels on both renderers (each renderer's own bake is compared in its own case)
  const cm = new Uint8Array(64 * 64 * 4); for (let i = 0; i < cm.length; i++) cm[i] = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * 255;
  const cmt = new THREE.DataTexture(cm, 64, 64); cmt.magFilter = cmt.minFilter = THREE.LinearFilter; cmt.needsUpdate = true; atm.cloudBake.targets[0].texture;
  atmo.cloudMap.value = cmt;
  const g = await setupGround();   // the ground's uniforms and textures (groundTest.js)
  const uniformsAll = { ...atmo, ...windUniforms, ...g.uniforms, ...TREE_UNIFORMS, ...FAR_UNIFORMS };
  const cases = [PROBE, ...CASES.filter(c => !ONLY || ONLY.includes(c.name))];

  const glr = new THREE.WebGLRenderer(); glr.setSize(N, N);
  const ref = orient(glslRun(glr, cases, uniformsAll, g.glsl + TREE_GLSL + FAR_GLSL));
  log('GLSL on WebGLRenderer: done');
  for (const [label, opts] of [['webgpu', {}], ['webgl2-fallback', { forceWebGL: true }]]) {
    const r = new W.WebGPURenderer(opts); await r.init(); r.setSize(N, N);
    RESULT.backend = RESULT.backend || {}; RESULT.backend[label] = r.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    let got;
    try { got = orient(await tslRun(r, cases)); } catch (e) { log(`${label}: ${e.message}`); RESULT.error = (RESULT.error || '') + e.stack; continue; }
    for (const c of cases) {
      if (c === PROBE) continue;
      const cmp = compare(ref[c.name], got[c.name]);
      (RESULT.cases[c.name] ||= {})[label] = cmp;
      log(`${label.padEnd(16)} ${c.name.padEnd(18)} abs ${cmp.abs.join(' ')}  rel ${cmp.rel.join(' ')}${cmp.nanMismatch ? ' NaN ' + cmp.nanMismatch : ''}`);
    }
    r.dispose();
  }
  // per case and channel, the reference's mean and the share of cells under 0.5 (a shadow case should hold both)
  RESULT.spread = Object.fromEntries(cases.map(c => { const a = ref[c.name], m = [0, 0, 0, 0], lo = [0, 0, 0, 0]; for (let i = 0; i < a.length; i++) { m[i & 3] += a[i]; if (a[i] < 0.5) lo[i & 3]++; } return [c.name, { mean: m.map(v => +(v / (a.length / 4)).toPrecision(3)), under: lo.map(v => +(v / (a.length / 4)).toFixed(3)) }]; }));
  RESULT.sample = Object.fromEntries(cases.map(c => [c.name, Array.from(ref[c.name].slice(4 * (N * (N >> 1) + (N >> 1)), 4 * (N * (N >> 1) + (N >> 1)) + 4)).map(v => +v.toPrecision(5))]));
  RESULT.done = true; log('done');
}
main().catch(e => { log('error: ' + e.stack); RESULT.error = e.stack; RESULT.done = true; });
