import * as THREE from 'three';

// The render scale (docs/decisions.md, 2026-12-18, the render quick wins): the world drawn into a target a fraction of
// the canvas's size and brought up to it by an upscale-and-sharpen pass, so the per-pixel three quarters of an
// eye-level frame shrinks with the square of the scale.
//
// The order of the passes, each frame (main.js):
//   shadows (shadows.js, their own targets)
//   main: begin() binds the scene target; the world's draw (spirit.js SpiritLook.render: the scene, the spirit's
//     copy-and-cool pass reading sceneTexture(), its layer-1 and layer-2 redraws), the underground x-ray (dig.js),
//     all into it; endScene() lets it go
//   post: present() upscales it to the canvas: EASU (FSR1's edge-adaptive upscale, into a canvas-sized target) then
//     RCAS (FSR1's contrast-adaptive sharpen, onto the canvas); or a plain bilinear stretch (?upscale=bilinear)
// At a scale of 1 none of this runs: the world draws to the canvas as it always has.
//
// What stays where it was: tone mapping and the sRGB encode happen once, in each material's own shader, as they do when
// drawing to the canvas, because the scene target is flagged as three flags an XR layer (isXRRenderTarget: tone map
// and encode to the target's colour space) and stored as plain RGBA8 (its internalFormat), so the target holds the
// same display-referred bytes the canvas would; EASU and RCAS are made to run on such perceptual values. Materials
// that opt out of tone mapping (glows, the spirit's pass) still opt out. MSAA: the target is multisampled with the
// canvas's own sample count (alpha-to-coverage works as on the canvas); its colour is resolved at the end of each
// render into it, its depth and stencil are kept for the next render into it (the spirit's redraw tests the world's
// depth) and never resolved.
//
// The adaptive mode lowers the scale only while the frame's GPU time is over the budget, and raises it again only once
// the time predicted at the next step up is well under it, with a pause after every change, so it does not pump.

export const SCALE_STEPS = [1, 0.9, 0.85, 0.8, 0.75, 0.7, 0.67, 0.6];
const FULL = 0.999;

let current = null;   // the page's RenderScale (one per renderer), for sceneTexture and sceneSize

// The colour of the frame drawn so far, as a texture, when the world draws into a render scale target (the spirit's
// copy-and-cool pass reads it in place of copyFramebufferToTexture); null when it draws to the canvas.
export function sceneTexture(renderer) {
  const c = current; return c && c.on && renderer.getRenderTarget() === c.rt ? c.rt.texture : null;
}
// The size in pixels of what the world draws into this frame: the scene target's at the scale now in use, else the
// drawing buffer's (point sprites and screen-space sizes are in these pixels: scent.js, weather.js, spirit.js; read
// during the frame's update, before the target is bound).
export function sceneSize(renderer, v) {
  renderer.getDrawingBufferSize(v);
  const c = current;
  if (c && c.renderer === renderer && c.scale < FULL) v.set(Math.max(1, Math.round(v.x * c.scale)), Math.max(1, Math.round(v.y * c.scale)));
  return v;
}

const VERT = /* glsl */`void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
// a full-screen triangle
function triangle() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  return g;
}

// FSR1 EASU, after AMD's ffx_fsr1.h (MIT), for one output pixel from the 12 input texels round it: the local edge
// direction and its strength from the luma of four 2x2 quads, a lanczos-like kernel stretched along the edge, the
// result clamped to the four nearest texels (no ringing).
const EASU = /* glsl */`
  precision highp float;
  uniform sampler2D tMap; uniform vec2 uScale; uniform ivec2 uMax;
  vec4 T(ivec2 p) { return texelFetch(tMap, clamp(p, ivec2(0), uMax), 0); }
  float L(vec3 c) { return c.b * 0.5 + (c.r * 0.5 + c.g); }
  void easuSet(inout vec2 dir, inout float len, float w, float lA, float lB, float lC, float lD, float lE) {
    float dc = lD - lC, cb = lC - lB, lenX = max(abs(dc), abs(cb)), dirX = lD - lB;
    lenX = lenX > 0.0 ? clamp(abs(dirX) / lenX, 0.0, 1.0) : 0.0; dir.x += dirX * w; len += lenX * lenX * w;
    float ec = lE - lC, ca = lC - lA, lenY = max(abs(ec), abs(ca)), dirY = lE - lA;
    lenY = lenY > 0.0 ? clamp(abs(dirY) / lenY, 0.0, 1.0) : 0.0; dir.y += dirY * w; len += lenY * lenY * w;
  }
  void easuTap(inout vec3 aC, inout float aW, vec2 off, vec2 dir, vec2 len, float lob, float clp, vec3 c) {
    vec2 v = vec2(dot(off, dir), dot(off, vec2(-dir.y, dir.x))) * len;
    float d2 = min(dot(v, v), clp), wB = 0.4 * d2 - 1.0, wA = lob * d2 - 1.0;
    wB *= wB; wA *= wA; wB = 1.5625 * wB - 0.5625;
    float w = wB * wA; aC += c * w; aW += w;
  }
  void main() {
    vec2 pp = gl_FragCoord.xy * uScale - 0.5, fp = floor(pp); pp -= fp;
    ivec2 i = ivec2(fp);
    vec4 f4 = T(i);
    vec3 b = T(i + ivec2(0, -1)).rgb, c = T(i + ivec2(1, -1)).rgb,
         e = T(i + ivec2(-1, 0)).rgb, f = f4.rgb, g = T(i + ivec2(1, 0)).rgb, h = T(i + ivec2(2, 0)).rgb,
         q = T(i + ivec2(-1, 1)).rgb, j = T(i + ivec2(0, 1)).rgb, k = T(i + ivec2(1, 1)).rgb, l = T(i + ivec2(2, 1)).rgb,
         n = T(i + ivec2(0, 2)).rgb, o = T(i + ivec2(1, 2)).rgb;
    float bL = L(b), cL = L(c), eL = L(e), fL = L(f), gL = L(g), hL = L(h), qL = L(q), jL = L(j), kL = L(k), lL = L(l), nL = L(n), oL = L(o);
    vec2 dir = vec2(0.0); float len = 0.0;
    easuSet(dir, len, (1.0 - pp.x) * (1.0 - pp.y), bL, eL, fL, gL, jL);
    easuSet(dir, len, pp.x * (1.0 - pp.y), cL, fL, gL, hL, kL);
    easuSet(dir, len, (1.0 - pp.x) * pp.y, fL, qL, jL, kL, nL);
    easuSet(dir, len, pp.x * pp.y, gL, jL, kL, lL, oL);
    float dirR = dot(dir, dir); bool zro = dirR < 1.0 / 32768.0;
    dirR = zro ? 1.0 : inversesqrt(dirR); dir.x = zro ? 1.0 : dir.x; dir *= dirR;
    len *= 0.5; len *= len;
    float stretch = dot(dir, dir) / max(abs(dir.x), abs(dir.y));
    vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);
    float lob = 0.5 + ((1.0 / 4.0 - 0.04) - 0.5) * len, clp = 1.0 / lob;
    vec3 aC = vec3(0.0); float aW = 0.0;
    easuTap(aC, aW, vec2(0.0, -1.0) - pp, dir, len2, lob, clp, b);
    easuTap(aC, aW, vec2(1.0, -1.0) - pp, dir, len2, lob, clp, c);
    easuTap(aC, aW, vec2(-1.0, 1.0) - pp, dir, len2, lob, clp, q);
    easuTap(aC, aW, vec2(0.0, 1.0) - pp, dir, len2, lob, clp, j);
    easuTap(aC, aW, vec2(0.0, 0.0) - pp, dir, len2, lob, clp, f);
    easuTap(aC, aW, vec2(-1.0, 0.0) - pp, dir, len2, lob, clp, e);
    easuTap(aC, aW, vec2(1.0, 1.0) - pp, dir, len2, lob, clp, k);
    easuTap(aC, aW, vec2(2.0, 1.0) - pp, dir, len2, lob, clp, l);
    easuTap(aC, aW, vec2(2.0, 0.0) - pp, dir, len2, lob, clp, h);
    easuTap(aC, aW, vec2(1.0, 0.0) - pp, dir, len2, lob, clp, g);
    easuTap(aC, aW, vec2(1.0, 2.0) - pp, dir, len2, lob, clp, o);
    easuTap(aC, aW, vec2(0.0, 2.0) - pp, dir, len2, lob, clp, n);
    vec3 mn = min(min(f, g), min(j, k)), mx = max(max(f, g), max(j, k));
    gl_FragColor = vec4(clamp(aC / aW, mn, mx), f4.a);
  }`;

// FSR1 RCAS (ffx_fsr1.h): sharpen each pixel against its four neighbours by the most the local contrast allows without
// clipping, less on noise; uSharp = 2^-stops (stops 0: the most).
const RCAS = /* glsl */`
  precision highp float;
  uniform sampler2D tMap; uniform float uSharp; uniform ivec2 uMax;
  vec4 T(ivec2 p) { return texelFetch(tMap, clamp(p, ivec2(0), uMax), 0); }
  float L(vec3 c) { return c.b * 0.5 + (c.r * 0.5 + c.g); }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec4 e4 = T(p);
    vec3 b = T(p + ivec2(0, 1)).rgb, d = T(p - ivec2(1, 0)).rgb, e = e4.rgb, f = T(p + ivec2(1, 0)).rgb, h = T(p - ivec2(0, 1)).rgb;
    vec3 mn4 = min(min(b, d), min(f, h)), mx4 = max(max(b, d), max(f, h));
    vec3 hitMin = min(mn4, e) / max(4.0 * mx4, vec3(1e-5));
    vec3 hitMax = (1.0 - max(mx4, e)) / min(4.0 * mn4 - 4.0, vec3(-1e-5));
    vec3 lobeC = max(-hitMin, hitMax);
    float lobe = max(-0.1875, min(max(lobeC.r, max(lobeC.g, lobeC.b)), 0.0)) * uSharp;
    float bL = L(b), dL = L(d), eL = L(e), fL = L(f), hL = L(h);
    float nz = abs(0.25 * (bL + dL + fL + hL) - eL) / max(max(max(bL, dL), max(eL, max(fL, hL))) - min(min(bL, dL), min(eL, min(fL, hL))), 1e-5);
    lobe *= 1.0 - 0.5 * clamp(nz, 0.0, 1.0);
    gl_FragColor = vec4((lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0), e4.a);
  }`;

const BILINEAR = /* glsl */`
  precision highp float;
  uniform sampler2D tMap; uniform vec2 uInv;
  void main() { gl_FragColor = texture2D(tMap, gl_FragCoord.xy * uInv); }`;

export class RenderScale {
  // scale: the fraction of the canvas's pixels each way; adaptive: let it move under budget (ms of GPU time a frame)
  // between 1 and min; upscale 'easu' (EASU then RCAS) or 'bilinear'; sharpen: RCAS stops (0 the most; null for none)
  constructor(renderer, { scale = 1, adaptive = false, budget = 14, min = 0.67, upscale = 'easu', sharpen = 0.25, samples = null, always = false } = {}) {
    this.renderer = renderer;
    this.target = Math.min(1, Math.max(0.5, scale));   // the chosen scale (the setting), or the ceiling when adaptive
    this.adaptive = adaptive; this.budget = budget; this.min = min;
    this.scale = this.target;   // the scale drawn at now
    this.upscale = upscale; this.sharpen = sharpen;
    const gl = renderer.getContext();
    this.samples = samples ?? (gl.getContextAttributes().antialias ? Math.min(4, gl.getParameter(gl.MAX_SAMPLES)) : 0);
    this.always = always;   // through the target at a scale of 1 too (a canvas made without MSAA: the target has it)
    this.rt = null; this.mid = null; this.on = false;
    this.pool = null;   // a Map of targets by size, kept while benches alternate scales (a new target each round costs its first frames)
    this._b = new THREE.Vector2();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = this.geo = triangle();
    const mat = (frag, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false, toneMapped: false });
    this.easu = mat(EASU, { tMap: { value: null }, uScale: { value: new THREE.Vector2() }, uMax: { value: new THREE.Vector2() } });
    this.rcas = mat(RCAS, { tMap: { value: null }, uSharp: { value: 1 }, uMax: { value: new THREE.Vector2() } });
    this.bilinear = mat(BILINEAR, { tMap: { value: null }, uInv: { value: new THREE.Vector2() } });
    this.quad = new THREE.Mesh(geo, this.easu); this.quad.frustumCulled = false;
    // the adaptive mode's state
    this.gpu = []; this.heldUntil = 0; this.changes = 0;
    current = this;
  }
  setScale(s) { this.target = Math.min(1, Math.max(0.5, s)); if (!this.adaptive || this.scale > this.target) this.scale = this.target; this.gpu.length = 0; }
  setAdaptive(on) { this.adaptive = on; if (!on) this.scale = this.target; this.gpu.length = 0; }
  // main.js, before the world's draw: bind the scene target, sized to this frame's scale (nothing at a scale of 1)
  begin() {
    this.on = this.scale < FULL || this.always;
    if (!this.on) return false;
    const r = this.renderer, b = r.getDrawingBufferSize(this._b);
    const w = Math.max(1, Math.round(b.x * this.scale)), h = Math.max(1, Math.round(b.y * this.scale));
    if (this.pool && this.rt && (this.rt.width !== w || this.rt.height !== h)) { this.pool.set(`${this.rt.width}x${this.rt.height}`, this.rt); this.rt = this.pool.get(`${w}x${h}`) || null; }
    if (!this.rt) {
      this.rt = new THREE.WebGLRenderTarget(w, h, { samples: this.samples, depthBuffer: true, stencilBuffer: true, resolveDepthBuffer: false, resolveStencilBuffer: false,
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
      this.rt.texture.colorSpace = THREE.SRGBColorSpace;   // the materials encode to sRGB in their shaders, as for the canvas ...
      this.rt.texture.internalFormat = 'RGBA8';   // ... into plain bytes, read back as they were written
      this.rt.isXRRenderTarget = true;   // three's flag for "tone map and encode as for the canvas" (WebGLPrograms, setProgram)
      this.rt.texture.name = 'render scale scene';
    } else if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    if (!this.mid) { this.mid = new THREE.WebGLRenderTarget(b.x, b.y, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); this.mid.texture.name = 'render scale easu'; }
    else if (this.mid.width !== b.x || this.mid.height !== b.y) this.mid.setSize(b.x, b.y);
    r.setRenderTarget(this.rt);
    return true;
  }
  endScene() { if (this.on) this.renderer.setRenderTarget(null); }
  // main.js, after the world's draw: the scene target up to the canvas
  present() {
    if (!this.on) return;
    // the canvas is cleared, not loaded, as each pass onto it begins (a clear costs a tiled GPU nothing; a load reads
    // every sample of the multisampled canvas back in)
    const r = this.renderer, rt = this.rt, ac = r.autoClear;
    r.autoClear = true;
    if (this.upscale === 'bilinear' || rt.width === this.mid.width) {
      this.bilinear.uniforms.tMap.value = rt.texture;
      this.bilinear.uniforms.uInv.value.set(1 / this.mid.width, 1 / this.mid.height);
      this.quad.material = this.bilinear; r.setRenderTarget(null); r.render(this.quad, this.cam);
    } else {
      const sharp = this.sharpen != null;
      const E = this.easu.uniforms; E.tMap.value = rt.texture; E.uScale.value.set(rt.width / this.mid.width, rt.height / this.mid.height); E.uMax.value.set(rt.width - 1, rt.height - 1);
      this.quad.material = this.easu; r.setRenderTarget(sharp ? this.mid : null); r.render(this.quad, this.cam);
      if (sharp) {
        const R = this.rcas.uniforms; R.tMap.value = this.mid.texture; R.uSharp.value = Math.pow(2, -this.sharpen); R.uMax.value.set(this.mid.width - 1, this.mid.height - 1);
        this.quad.material = this.rcas; r.setRenderTarget(null); r.render(this.quad, this.cam);
      }
    }
    r.autoClear = ac;
    this.on = false;
  }
  // main.js, once a frame: the adaptive step. gpuMs: this frame's GPU time (null: none known this frame)
  adapt(now, gpuMs) {
    if (!this.adaptive || gpuMs == null || !Number.isFinite(gpuMs)) return;
    const g = this.gpu; g.push(gpuMs); if (g.length > 40) g.shift();
    if (g.length < 20 || now < this.heldUntil) return;
    const s = [...g].sort((a, b) => a - b), med = s[s.length >> 1];
    const steps = SCALE_STEPS.filter(x => x <= this.target + 1e-6 && x >= this.min - 1e-6);
    const i = steps.findIndex(x => Math.abs(x - this.scale) < 1e-3);
    // the time at another scale, by the eye-level measure: a quarter fixed, three quarters with the pixels
    const at = s1 => med * (0.25 + 0.75 * (s1 / this.scale) ** 2);
    let next = this.scale;
    if (med > this.budget && i < steps.length - 1) {
      let j = Math.max(i, 0) + 1; while (j < steps.length - 1 && at(steps[j]) > this.budget * 0.95) j++;   // far over: down more than one step
      next = steps[j];
    } else if (i > 0 && at(steps[i - 1]) < this.budget * 0.8) next = steps[i - 1];
    if (next !== this.scale) { this.scale = next; g.length = 0; this.heldUntil = now + 1500; this.changes++; }
  }
  dispose() {
    if (this.pool) for (const t of this.pool.values()) if (t !== this.rt) t.dispose();
    this.rt?.dispose(); this.mid?.dispose(); this.geo.dispose(); this.easu.dispose(); this.rcas.dispose(); this.bilinear.dispose();
    if (current === this) current = null;
  }
}
