import * as THREE from 'three';
import { NodeMaterial, SpriteNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, float, vec2, vec3, vec4, uniform, attribute, varyingProperty, positionGeometry, cameraPosition,
  cameraProjectionMatrix, cameraViewMatrix, modelWorldMatrix, modelViewMatrix, normalize, dot, cross, max, min, abs, pow,
  exp, sqrt, sin, cos, mix, smoothstep, step, length, distance, mod, select, texture, uv, screenSize, screenUV, viewportTexture,
  sRGBTransferOETF,
} from 'three/tsl';
import { SpiritControl } from '../spirit.js';
import { su } from './shared.js';
import { clipDirect, clipOffset } from './flipy.js';
import { clientOutput } from './output.js';
import { atmoLobe } from './atmosphere.js';

// spirit.js on the WebGPU page (docs/webgpu-port.md, "The spirit's view"): the client's own SpiritControl (its look,
// its glows, columns, wisps and souls, its SpiritLook.render and their CPU code, unchanged), with node materials swapped
// onto its meshes. Each is the GLSL the WebGL client compiles for it, written out in the same order with the same
// constants, reading the material's own `{ value }` uniforms; the veil's atmosphere uniforms are the shared objects
// (gpu/shared.js su). The spirit's own uniforms are read at every render call (onRenderUpdate): SpiritLook.render sets
// the post pass's between its renders. The mist's points (gl_PointSize, gl_PointCoord) are drawn as instanced quads over
// the client's own arrays; the core's sprite ends in the sRGB encode three's sprite chunks give it.

// a uniform node over a `{ value }`, refreshed at every render call
const live = o => uniform(o.value).onRenderUpdate(() => o.value);
const keep = (nm, src) => { nm.uniforms = src.uniforms; nm.userData.gpuSrcMaterial = src; nm.name = 'gpu ' + (src.name || 'spirit'); return nm; };
const additive = m => { m.transparent = true; m.depthWrite = false; m.blending = THREE.AdditiveBlending; m.forceSinglePass = true; return m; };

// ---- the veil (SpiritLook.shell): the horizon's mist over the sky, tone mapped and encoded, then its own contrast and glow
export function veilMaterial(src) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src);
  m.side = THREE.BackSide; m.transparent = true; m.depthWrite = false; m.forceSinglePass = true;
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  const vW = varyingProperty('vec3', 'vW');
  m.vertexNode = Fn(() => { const w = modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).toVar(); vW.assign(w.xyz); return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w); })();
  m.fragmentNode = Fn(() => {
    const sunDir = su(u.sunDir), uGlow = live(u.uGlow), uVeil = live(u.uVeil), uContrast = live(u.uContrast);
    const d = normalize(vW.sub(cameraPosition)).toVar(), hv = normalize(vec3(d.x, 0.0, d.z).add(vec3(1e-5, 0.0, 0.0))).toVar();
    // (atmoLobe is the shell's lobe and lobeMie: atmosphere.js atmoLobe, atmoMieLobe over the same uniforms)
    const mist = mix(su(u.skyHorizon), su(u.skySun), atmoLobe(hv)).mul(float(1.0).sub(float(0.07).mul(smoothstep(0.0, 1.0, d.y))));
    const tm = clientOutput(vec4(mist, 1.0)).rgb;   // #include <tonemapping_fragment>, <colorspace_fragment>
    const mm = tm.sub(0.42).mul(float(1.0).sub(uContrast)).add(0.42).toVar();
    const h = normalize(d.xz.add(1e-5)), s = normalize(sunDir.xz.add(1e-5));
    const band = exp(abs(d.y.sub(0.03)).mul(7.0).negate()), toward = pow(max(0.0, dot(h, s)), 3.0);
    const g = band.mul(float(0.15).add(float(0.85).mul(toward))).toVar();
    const a = uVeil.mul(float(1.0).sub(float(0.35).mul(g).mul(step(0.001, dot(uGlow, vec3(1.0)))))).toVar();
    return vec4(mm.mul(a).add(uGlow.mul(g)), a);
  })();
  return m;
}

// ---- the post pass (SpiritLook.postMat): the frame, copied from inside this render (viewportTexture's updateBefore), cooled
export function postMaterial(src, fb) {
  const u = src.uniforms, m = keep(new NodeMaterial(), src);
  m.depthTest = false; m.depthWrite = false;
  m.vertexNode = clipDirect(vec4(positionGeometry.xy, 0.0, 1.0));   // (mirrored under ?flipy=1, gpu/flipy.js)
  m.fragmentNode = Fn(() => {
    const uWarm = live(u.uWarm), uContrast = live(u.uContrast);
    const c = viewportTexture(screenUV, null, fb).rgb.toVar();   // (the quad's vUv is the pixel's centre: screenUV, the same on both backends)
    const mx = max(c.r, max(c.g, c.b)).toVar(), mn = min(c.r, min(c.g, c.b)).toVar(), ch = mx.sub(mn).toVar();
    const hue = float(0.0).toVar();   // degrees
    If(ch.greaterThan(1e-4), () => {
      If(mx.equal(c.r), () => { hue.assign(float(60.0).mul(mod(c.g.sub(c.b).div(ch), 6.0))); })
        .ElseIf(mx.equal(c.g), () => { hue.assign(float(60.0).mul(c.b.sub(c.r).div(ch).add(2.0))); })
        .Else(() => { hue.assign(float(60.0).mul(c.r.sub(c.g).div(ch).add(4.0))); });
    });
    const off = abs(mod(hue.sub(185.0).add(180.0), 360.0).sub(180.0)).div(180.0).toVar();
    const sat = ch.div(max(mx, 1e-4)).toVar();
    const pull = uWarm.mul(smoothstep(0.22, 0.55, off)).mul(smoothstep(0.02, 0.12, sat)).toVar();
    const l = dot(c, vec3(0.2126, 0.7152, 0.0722)).toVar();
    const o = mix(c, l.mul(vec3(0.86, 1.02, 1.04)), pull).toVar();
    o.assign(o.sub(0.42).mul(float(1.0).sub(uContrast)).add(0.42));
    return vec4(o, 1.0);
  })();
  return m;
}

// ---- the glows on the playable animals (SpiritLook.glowMat)
export function glowMaterial(src) {
  const u = src.uniforms, m = additive(keep(new NodeMaterial(), src));
  const vUv = varyingProperty('vec2', 'vUv'), vI = varyingProperty('float', 'vI'), vColor = varyingProperty('vec3', 'vColor');
  const uBubble = live(u.uBubble);
  m.vertexNode = Fn(() => {
    const aPos = attribute('aPos', 'vec3'), aColor = attribute('aColor', 'vec4');
    const uSpirit = live(u.uSpirit), uAmt = live(u.uAmt), uTouch = live(u.uTouch), uSwell = live(u.uSwell), uFar = live(u.uFar), uRareSize = live(u.uRareSize);
    const uLum = live(u.uLum), uReach = live(u.uReach), uBeacon = live(u.uBeacon);
    const ds = distance(aPos, uSpirit).toVar(), dc = distance(aPos, cameraPosition).toVar();
    const near = float(1.0).sub(smoothstep(uTouch, uSwell, ds)).toVar();
    const beacon = step(1.5, aColor.a).toVar(), rar = min(aColor.a, 1.0).toVar();
    const reach = mix(uReach.x, uReach.y, rar).toVar();
    const far = mix(float(1.0).sub(smoothstep(reach.mul(0.4), reach, ds)), 1.0, beacon);
    const lum = mix(mix(uLum.x, uLum.y, rar), uBeacon.x, beacon);
    const I = uAmt.mul(lum).mul(uFar.mul(far).add(float(1.0).sub(uFar).mul(near))).toVar();
    vI.assign(I); vColor.assign(aColor.rgb);
    const mv = cameraViewMatrix.mul(vec4(aPos, 1.0)).toVar();
    mv.xyz.addAssign(normalize(mv.xyz.negate()).mul(min(1.8, dc.mul(0.4))));
    const size = mix(mix(1.0, uRareSize, rar), uBeacon.y, beacon);
    mv.xy.addAssign(positionGeometry.xy.mul(uBubble).mul(size).mul(mix(0.6, 4.0, smoothstep(6.0, 200.0, dc)).mul(float(1.0).add(float(0.8).mul(near)))));
    vUv.assign(positionGeometry.xy);
    return select(I.greaterThan(0.002), cameraProjectionMatrix.mul(mv), vec4(2.0, 2.0, 2.0, 1.0));
  })();
  m.fragmentNode = Fn(() => {
    const uBubbleA = live(u.uBubbleA);
    const r = length(vUv).toVar(), rc = r.mul(uBubble).toVar();
    const core = pow(max(0.0, float(1.0).sub(rc)), 1.8).mul(0.9).add(float(0.5).mul(exp(rc.negate().mul(rc).mul(22.0))));
    const bubble = uBubbleA.mul(exp(r.negate().mul(r).mul(3.0))).mul(float(1.0).sub(smoothstep(0.8, 1.0, r)));
    const a = core.add(bubble).mul(vI).toVar();
    Discard(a.lessThan(0.003));
    return vec4(vColor.mul(a), 1.0);
  })();
  return m;
}

// ---- the souls' columns (spirit.js soulColumnMaterial; sight.js's marks use the same)
export function columnMaterial(src) {
  const u = src.uniforms, m = additive(keep(new NodeMaterial(), src));
  const vUv = varyingProperty('vec2', 'vUv'), vColor = varyingProperty('vec3', 'vColor');
  m.vertexNode = Fn(() => {
    const aPos = attribute('aPos', 'vec3'), aColor = attribute('aColor', 'vec3'), aH = attribute('aH', 'float'), uSize = live(u.uSize);
    const toCam = cameraPosition.sub(aPos).toVar(); toCam.y.assign(0.0);
    const fwd = normalize(toCam.add(vec3(1e-4, 0.0, 0.0))).toVar(), right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd)).toVar();
    const w = min(uSize.x, uSize.y.mul(sqrt(aH)));
    const p = aPos.add(right.mul(positionGeometry.x.mul(w))).add(vec3(0.0, positionGeometry.y.add(1.0).mul(0.5).mul(aH), 0.0));
    vUv.assign(positionGeometry.xy); vColor.assign(aColor);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0));
  })();
  m.fragmentNode = Fn(() => {
    const x = abs(vUv.x).toVar(), t = vUv.y.add(1.0).mul(0.5).toVar();
    const a = float(1.0).sub(smoothstep(0.0, 1.0, x)).mul(float(1.0).sub(t.mul(t))).mul(live(u.uAmt)).mul(live(u.uLum)).toVar();
    Discard(a.lessThan(0.003));
    return vec4(vColor.mul(a), 1.0);
  })();
  return m;
}

// ---- the wisp's ribbons and motes (RIB_VERT, RIB_FRAG)
export function ribbonMaterial(src) {
  const m = additive(keep(new NodeMaterial(), src)); m.side = THREE.DoubleSide;
  const vCol = varyingProperty('vec3', 'vCol'), vUv = varyingProperty('vec2', 'vUv');
  m.vertexNode = Fn(() => {
    const mv = modelViewMatrix.mul(vec4(positionGeometry, 1.0)).toVar();
    vCol.assign(attribute('aCol', 'vec3').mul(smoothstep(0.5, 1.6, mv.z.negate())));   // fade near the lens
    vUv.assign(uv());
    return cameraProjectionMatrix.mul(mv);
  })();
  m.fragmentNode = Fn(() => {
    const y = vUv.y.mul(2.0).sub(1.0).toVar(), across = pow(max(0.0, float(1.0).sub(y.mul(y))), 1.6);
    const along = smoothstep(0.0, 0.08, vUv.x).mul(float(1.0).sub(smoothstep(0.7, 1.0, vUv.x)));
    return vec4(vCol.mul(across).mul(along), 1.0);
  })();
  return m;
}

// ---- the wisp's mist (MIST_VERT, MIST_FRAG): each point a quad of its gl_PointSize in drawing-buffer pixels about its clip
// position, gl_PointCoord (origin top left) a varying
export function mistMaterial(src) {
  const u = src.uniforms, m = additive(keep(new NodeMaterial(), src));
  const vCol = varyingProperty('vec3', 'vCol'), vRot = varyingProperty('float', 'vRot'), vPc = varyingProperty('vec2', 'vPc');
  m.vertexNode = Fn(() => {
    const mv = modelViewMatrix.mul(vec4(attribute('iPos', 'vec3'), 1.0)).toVar();
    const d = mv.z.negate().toVar();
    vCol.assign(attribute('iCol', 'vec3').mul(smoothstep(0.6, 2.0, d))); vRot.assign(attribute('iRot', 'float'));
    const size = min(attribute('iSize', 'float').mul(live(u.uScale)).div(max(d, 0.05)), 480.0);
    const clip = cameraProjectionMatrix.mul(mv).toVar(), k = positionGeometry.xy;
    clip.xy.addAssign(clipOffset(k).mul(size).div(screenSize).mul(clip.w));
    vPc.assign(vec2(float(0.5).add(float(0.5).mul(k.x)), float(0.5).sub(float(0.5).mul(k.y))));
    return clip;
  })();
  m.fragmentNode = Fn(() => {
    const c = vPc.sub(0.5).toVar(), s = vec2(cos(vRot), sin(vRot)).toVar();
    const q = vec2(c.x.mul(s.x).sub(c.y.mul(s.y)), c.x.mul(s.y).add(c.y.mul(s.x))).add(0.5);
    return vec4(vCol.mul(texture(u.uMap.value, q).r), 1.0);
  })();
  return m;
}
// the quads' mesh over a wisp's mist arrays (the same Float32Arrays; uploaded when the client's attributes move)
function mistQuads(w, mat) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = w.mist.geometry.attributes, inst = { iPos: [A.position, 3], iCol: [A.aCol, 3], iSize: [A.aSize, 1], iRot: [A.aRot, 1] }, links = [];
  for (const [k, [a, n]] of Object.entries(inst)) { const b = new THREE.InstancedBufferAttribute(a.array, n); g.setAttribute(k, b); links.push([a, b, -1]); }
  g.instanceCount = A.position.count;
  const q = new THREE.Mesh(g, mat); q.frustumCulled = false; q.renderOrder = w.mist.renderOrder; q.layers.mask = w.mist.layers.mask; q.name = 'gpu spirit mist';
  w.group.add(q); w.mist.visible = false;
  return () => { for (const L of links) if (L[0].version !== L[2]) { L[2] = L[0].version; L[1].needsUpdate = true; } };
}

// ---- the wisp's core (SpriteMaterial): its map times its colour, then the sRGB encode (three's colorspace_fragment)
export function coreMaterial(src) {
  const m = additive(new SpriteNodeMaterial()); m.name = 'gpu spirit core'; m.fog = false; m.userData.gpuSrcMaterial = src;
  m.color.copy(src.color); m.map = src.map;
  const col = uniform(m.color);   // (Wisp.update writes the drawn material's colour: this one's, after the swap)
  m.fragmentNode = Fn(() => { const t = texture(src.map, uv()).toVar(); return vec4(sRGBTransferOETF(col.mul(t.rgb)), t.a); })();
  return m;
}

export function portWisp(w) {
  w.ribbons.material = ribbonMaterial(w.ribbons.material);
  w.core.material = coreMaterial(w.core.material);
  return mistQuads(w, mistMaterial(w.mistMat));
}

// The page's spirit: the client's SpiritControl on the page's scene, renderer and camera, with stand-ins for what the
// page has not got (the flight, its raven, the bodies it never enters; the page's Animals with ?animals=1, else an empty
// one), its materials swapped. The page draws its frames through spirit.render (main.js), with the renderer's
// copyFramebufferToTexture passing over the client's own copy, made outside a render: the post quad's viewportTexture
// copies the same frame from inside the post render. Returns { spirit, sync (before each render), step(dt) (a free
// frame: the look and the wisp, the wisp kept ahead of the camera) }.
const STUB_ANIMALS = { speciesList: () => [], eachPlayable() {}, rarity: [], playableNear: () => null, peek: () => null };
export function portSpirit({ renderer, scene, camera, atmosphere, animals = null, post = true }) {
  const flight = { pos: new THREE.Vector3(), yaw: 0, body: { visible: true }, keys: new Set(), setSpirit() {}, update() { return null; } };
  const nobody = { on: false, setOn() {} };
  const spirit = new SpiritControl({ scene, renderer, camera, flight, raven: { setHidden() {} }, animals: animals || STUB_ANIMALS, squirrel: nobody, woodpecker: nobody, atmosphere });
  const V = spirit.view;
  V.shell.material = veilMaterial(V.shell.material);
  const quad = V.post.scene.children[0], fb = new THREE.FramebufferTexture(1, 1);   // (viewportTexture sizes it to the drawing buffer)
  quad.material = postMaterial(V.postMat, fb); if (!post) quad.visible = false;
  V.glow.material = glowMaterial(V.glowMat);
  V.beam.material = columnMaterial(V.beamMat);
  const syncs = [spirit.wisp, ...spirit.souls.slots.map(s => s.wisp)].map(portWisp);
  const ahead = new THREE.Vector3();
  spirit.setOn(true);
  return {
    spirit, fb, post,
    sync() { for (const f of syncs) f(); },
    step(dt) {
      camera.getWorldDirection(ahead); flight.pos.copy(camera.position).addScaledVector(ahead, 5.5); flight.yaw = Math.atan2(ahead.x, ahead.z);
      spirit.look(dt); spirit.draw(dt);
    },
  };
}
