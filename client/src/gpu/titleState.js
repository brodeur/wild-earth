import * as THREE from 'three';

// The start screen held from one state (docs/webgpu-port.md, "The start screen"): imported by the game page (the
// harness's scratch/webgpu-port/titleState.js) and by the port page (client/webgpu-title.html), so both hold, read,
// write and draw a TitleScreen the same way. Nothing here names a place or a species: the dump carries tile ids and the
// bodies' codes as the screen holds them.
// hold(T) / run(T): the screen's own loop stopped (its frame a no-op on the instance) and started again.
// drawTitle(T, renderer): the frame's two renders as TitleScreen.frame and BodyRing.render make them, nothing updated.
// hide(T, parts): parts ('stars', 'globe', 'dots', 'map', 'outlines', 'relief', 'ring') out of the frame; returns the undo.
// titleState(T, renderer): the drawn state (the camera, every drawn object's transform, uniforms and arrays).
// applyTitle(T, D, renderer): that state into another TitleScreen (async: the map's pictures and the relief are the
//   page's own, made from the same files). titleSums(T) and titleCheck(T, D, pre): what the page holds against the dump.

const arr = a => Array.from(a);
export const sum = (a, n = a.length) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
const ser = v => v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? +v : v.isTexture ? undefined : v.toArray ? v.toArray() : undefined;
export const setValue = (o, v) => { const c = o.value; if (c == null || typeof c === 'number' || typeof c === 'boolean') o.value = v; else if (c.isColor) c.setRGB(v[0], v[1], v[2]); else if (c.fromArray) c.fromArray(v); };
const uniformState = u => { const o = {}; for (const [k, x] of Object.entries(u || {})) { const v = ser(x.value); if (v !== undefined) o[k] = v; } return o; };
const setUniforms = (u, D) => { for (const [k, v] of Object.entries(D || {})) if (u[k]) setValue(u[k], v); };
const xform = o => ({ p: o.position.toArray(), q: o.quaternion.toArray(), s: o.scale.toArray(), visible: o.visible });
const setXform = (o, d) => { o.position.fromArray(d.p); o.quaternion.fromArray(d.q); o.scale.fromArray(d.s); o.visible = d.visible; };
const camState = c => ({ p: c.position.toArray(), q: c.quaternion.toArray(), up: c.up.toArray(), fov: c.fov, aspect: c.aspect, near: c.near, far: c.far, zoom: c.zoom,
  view: c.view?.enabled ? { ...c.view } : null });
const setCam = (c, d) => {
  c.position.fromArray(d.p); c.quaternion.fromArray(d.q); c.up.fromArray(d.up); c.fov = d.fov; c.aspect = d.aspect; c.near = d.near; c.far = d.far; c.zoom = d.zoom;
  if (d.view) c.setViewOffset(d.view.fullWidth, d.view.fullHeight, d.view.offsetX, d.view.offsetY, d.view.width, d.view.height); else c.clearViewOffset();
  c.updateProjectionMatrix(); c.updateMatrixWorld(true);
};
const srcMat = o => o.material?.userData?.gpuSrcMaterial || o.userData?.gpuSrcMaterial || o.material;   // the client's own material where the page swapped a node material in

// ---- holding and drawing ------------------------------------------------------------------------------------------
export function hold(T) { cancelAnimationFrame(T.raf); T.frame = () => {}; return 'held'; }
export function run(T) { delete T.frame; T.last = performance.now(); T.raf = requestAnimationFrame(T.frameFn); return 'running'; }
const _size = new THREE.Vector2(), _cc = new THREE.Color();
export function drawTitle(T, r) {
  const size = r.getSize(_size), ac = r.autoClear, ca = r.getClearAlpha(); r.getClearColor(_cc);
  r.setRenderTarget(null); r.setScissorTest(false); r.setViewport(0, 0, size.x, size.y); r.autoClear = true; r.setClearColor(0x000000, 1);
  r.render(T.scene, T.cam);
  const R = T.ring;
  if (R && R.shown && R.renderer && !T._noRing) { r.autoClear = false; r.clearDepth(); r.render(R.scene, R.cam); }
  r.setClearColor(_cc, ca); r.autoClear = ac;
}
export const PARTS = ['stars', 'globe', 'dots', 'map', 'outlines', 'relief', 'ring'];
export function hide(T, parts = []) {
  const undo = [], off = o => { if (!o) return; const v = o.visible; o.visible = false; undo.push(() => { o.visible = v; }); };
  for (const p of [].concat(parts).filter(Boolean)) {
    if (p === 'stars') off(T.stars); else if (p === 'globe') off(T.globe); else if (p === 'dots') off(T.dots);
    else if (p === 'map') off(T.map.root); else if (p === 'outlines') for (const pl of T.places) off(pl.outline.mesh);
    else if (p === 'relief') { off(T.relief.mesh); for (const m of T.relief.fading) off(m); }
    else if (p === 'ring') { const v = T._noRing; T._noRing = true; undo.push(() => { T._noRing = v; }); }
    else throw new Error(`hide: no part ${p}`);
  }
  return () => { for (const f of undo.reverse()) f(); };
}

// ---- the state ----------------------------------------------------------------------------------------------------
export function titleState(T, r) {
  const size = r.getSize(new THREE.Vector2()), sg = T.stars.geometry.attributes, dg = T.dots.geometry.attributes;
  const D = {
    size: size.toArray(), pr: r.getPixelRatio(), exposure: r.toneMappingExposure, phase: T.phase, sel: T.sel, hot: T.hot ?? null,
    cam: camState(T.cam), earth: xform(T.earth),
    stars: { ...xform(T.stars), u: uniformState(T.starU), a: Object.fromEntries(Object.entries(sg).map(([k, a]) => [k, arr(a.array)])) },
    globe: { ...xform(T.globe), u: uniformState(T.earthU), map: T.earthU.map.value?.image?.src?.replace(/^.*\/assets\//, 'assets/') || null },
    dots: { ...xform(T.dots), u: uniformState(T.dotU), a: { aSize: arr(dg.aSize.array), aGlow: arr(dg.aGlow.array), aHot: arr(dg.aHot.array) } },
    outlines: T.places.map(p => ({ id: p.id, ...xform(p.outline.mesh), u: uniformState(p.outline.uniforms) })),
  };
  D.sums = titleSums(T);
  return D;
}

export async function applyTitle(T, D, r) {
  setCam(T.cam, D.cam); setXform(T.earth, D.earth);
  setXform(T.stars, D.stars); setUniforms(T.starU, D.stars.u);
  const sg = T.stars.geometry.attributes;
  for (const [k, a] of Object.entries(D.stars.a)) if (sg[k] && sg[k].array.length === a.length) { sg[k].array.set(a); sg[k].needsUpdate = true; }
  setXform(T.globe, D.globe); setUniforms(T.earthU, D.globe.u);
  setXform(T.dots, D.dots); setUniforms(T.dotU, D.dots.u);
  const dg = T.dots.geometry.attributes;
  for (const k of ['aSize', 'aGlow', 'aHot']) { dg[k].array.set(D.dots.a[k]); dg[k].needsUpdate = true; }
  D.outlines.forEach(o => { const p = T.byId[o.id]; if (!p) return; setXform(p.outline.mesh, o); setUniforms(p.outline.uniforms, o.u); });
  if (r) r.toneMappingExposure = D.exposure;
  T.scene.updateMatrixWorld(true);
  return 'applied';
}

// checksums of what applyTitle sets, read back from the screen's own objects (and the client's own materials)
export function titleSums(T) {
  const sg = T.stars.geometry.attributes, dg = T.dots.geometry.attributes;
  return {
    stars: [sg.position.count, ...['position', 'aSize', 'aPhase', 'aDelay'].map(k => sum(sg[k].array)), srcMat(T.stars).type],
    dots: [dg.position.count, sum(dg.position.array), sum(dg.aSize.array), sum(dg.aGlow.array), sum(dg.aHot.array), srcMat(T.dots).type],
    globe: [T.globe.geometry.attributes.position.count, sum(T.globe.geometry.attributes.position.array), srcMat(T.globe).type],
    outlines: T.places.map(p => [p.id, p.outline.mesh.geometry.attributes.position.count, sum(p.outline.mesh.geometry.attributes.position.array)]),
  };
}
const diffKeys = (a, b) => { const j = JSON.stringify, d = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => j(a?.[k]) !== j(b?.[k])); return d.length ? d.map(k => [k, a?.[k], b?.[k]]) : 'same'; };
// the uniforms that differ between this screen and the dump (run before the apply: which the page's own screen made otherwise)
export function uniformDiff(T, D) {
  const out = [], j = JSON.stringify, cmp = (name, u, d) => { for (const [k, v] of Object.entries(d || {})) if (j(ser(u[k]?.value)) !== j(v)) out.push(`${name}.${k}`); };
  cmp('stars', T.starU, D.stars.u); cmp('globe', T.earthU, D.globe.u); cmp('dots', T.dotU, D.dots.u);
  D.outlines.forEach(o => cmp(`outline ${o.id}`, T.byId[o.id]?.outline.uniforms || {}, o.u));
  return out.length ? out : 'same';
}
// after applyTitle: the page's state read back against the dump
export function titleCheck(T, D, pre = null) {
  const now = titleState(T, { getSize: v => v.fromArray(D.size), getPixelRatio: () => D.pr, toneMappingExposure: D.exposure });
  const j = JSON.stringify, parts = {};
  for (const k of ['cam', 'earth', 'stars', 'globe', 'dots', 'outlines']) parts[k] = j(now[k]) === j(D[k]) ? 'same' : k;
  return { before: pre, uniforms: uniformDiff(T, D), records: diffKeys(titleSums(T), D.sums), state: Object.values(parts).every(v => v === 'same') ? 'same' : Object.values(parts).filter(v => v !== 'same'),
    drawn: { phase: D.phase, sel: D.sel, hot: D.hot, stars: D.stars.visible, dots: D.dots.visible, outlines: D.outlines.filter(o => o.visible).map(o => o.id) } };
}
