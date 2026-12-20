import { SELF_LIT } from '../animals.js';

// The spirit's view held from one state (docs/webgpu-port.md, "The spirit's view"): imported by the game page (the
// harness's state.js) and by the port page, so both read and write a SpiritControl's drawn state the same way.
// spiritState(spirit): the look's amount, SELF_LIT, every spirit material's uniforms (numbers and vectors), the veil's
//   position and visibility, the glows' and columns' instance counts and arrays, each wisp's visibility and arrays (the
//   player's and the six souls'), the souls' count, the post quad's visibility, and the mist texture's bytes (random per
//   page load) with the core texture's checksum.
// applySpirit(spirit, D): that state into another SpiritControl (the page's, or the game's for unchanged.sh).
// spiritSums(spirit): checksums of what applySpirit sets, read back from the spirit's own objects (spiritCheck).
const arr = a => Array.from(a);
const sum = (a, n = a.length) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
const ser = v => v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? +v : v.isTexture ? undefined : v.toArray ? v.toArray() : undefined;
const setValue = (o, v) => { const c = o.value; if (c == null || typeof c === 'number' || typeof c === 'boolean') o.value = v; else if (c.isColor) c.setRGB(v[0], v[1], v[2]); else if (c.fromArray) c.fromArray(v); };

// the spirit's materials by name: their uniforms (the node materials on the page keep the client's in `uniforms`)
export function spiritMaterials(spirit) {
  const V = spirit.view, M = { shell: V.shell.material, post: V.postMat, glow: V.glowMat, beam: V.beamMat };
  spiritWisps(spirit).forEach((w, i) => { M['mist' + i] = w.mistMat; });
  return M;
}
export const spiritWisps = spirit => [spirit.wisp, ...spirit.souls.slots.map(s => s.wisp)];
const uniformState = mat => { const u = {}; for (const [k, o] of Object.entries(mat.uniforms || {})) { const v = ser(o.value); if (v !== undefined) u[k] = v; } return u; };
// a canvas texture's pixels (the mist's: red channel; the core's: RGBA summed)
const pixels = t => { const c = t.image; if (!c?.getContext) return null; return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
const wispState = w => {
  if (!w.group.visible) return { visible: false };
  return { visible: true, rp: arr(w.rp), rc: arr(w.rc), mp: arr(w.mp), mc: arr(w.mc), ms: arr(w.ms), mr: arr(w.mr),
    core: { p: w.core.position.toArray(), s: w.core.scale.toArray(), c: w.core.material.color.toArray(), visible: w.core.visible } };
};

export function spiritState(spirit) {
  const V = spirit.view, g = V.glow.geometry, b = V.beam.geometry, ng = g.instanceCount, nb = b.instanceCount;
  const mist = pixels(spirit.wisp.maps.mist), core = pixels(spirit.wisp.maps.core);
  return {
    on: spirit.on, k: V.k, amt: V.amt, selfLit: SELF_LIT.value,
    u: Object.fromEntries(Object.entries(spiritMaterials(spirit)).map(([k, m]) => [k, uniformState(m)])),
    shell: { visible: V.shell.visible, p: V.shell.position.toArray() },
    glow: { visible: V.glow.visible, n: ng, pos: arr(V.gp.subarray(0, ng * 3)), col: arr(V.gc.subarray(0, ng * 4)) },
    beam: { visible: V.beam.visible, n: nb, pos: arr(V.bp.subarray(0, nb * 3)), col: arr(V.bc.subarray(0, nb * 3)), h: arr(V.bh.subarray(0, nb)) },
    wisps: spiritWisps(spirit).map(wispState),
    souls: spirit.souls.n, extra: spirit.others?.n || 0,
    post: { visible: V.post.scene.children[0].visible },
    mist: mist ? { w: spirit.wisp.maps.mist.image.width, r: arr(mist.filter((_, i) => i % 4 === 0)) } : null,
    core: core ? sum(core) : null,
    sums: spiritSums(spirit),
  };
}

export function applySpirit(spirit, D) {
  const V = spirit.view, M = spiritMaterials(spirit);
  spirit.on = D.on; V.k = D.k; V.amt = D.amt; SELF_LIT.value = D.selfLit;
  for (const [k, u] of Object.entries(D.u)) { const m = M[k]; if (!m) continue; for (const [q, v] of Object.entries(u)) if (m.uniforms[q]) setValue(m.uniforms[q], v); }
  V.shell.visible = D.shell.visible; V.shell.position.fromArray(D.shell.p); V.shell.updateMatrixWorld();
  const put = (mesh, n, pairs) => { mesh.geometry.instanceCount = n; for (const [name, src] of pairs) { const a = mesh.geometry.attributes[name]; a.array.set(src); a.clearUpdateRanges?.(); a.needsUpdate = true; } };
  V.glow.visible = D.glow.visible; put(V.glow, D.glow.n, [['aPos', D.glow.pos], ['aColor', D.glow.col]]);
  V.beam.visible = D.beam.visible; put(V.beam, D.beam.n, [['aPos', D.beam.pos], ['aColor', D.beam.col], ['aH', D.beam.h]]);
  spiritWisps(spirit).forEach((w, i) => {
    const d = D.wisps[i]; if (!d) return;
    w.group.visible = w.shown = d.visible; if (!d.visible) return;
    w.rp.set(d.rp); w.rc.set(d.rc); w.mp.set(d.mp); w.mc.set(d.mc); w.ms.set(d.ms); w.mr.set(d.mr);
    for (const a of Object.values(w.ribbons.geometry.attributes)) a.needsUpdate = true;
    for (const a of Object.values(w.mist.geometry.attributes)) a.needsUpdate = true;
    w.core.position.fromArray(d.core.p); w.core.scale.fromArray(d.core.s); w.core.material.color.fromArray(d.core.c); w.core.visible = d.core.visible;
    w.group.updateMatrixWorld(true);
  });
  spirit.souls.n = D.souls;
  V.post.scene.children[0].visible = D.post.visible;
  // the game's mist texture (Math.random's) written into this page's canvas, uploaded again
  const t = spirit.wisp.maps.mist, c = t.image;
  if (D.mist && c?.getContext && c.width === D.mist.w) {
    const g = c.getContext('2d'), img = g.createImageData(c.width, c.height);
    D.mist.r.forEach((v, i) => { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; });
    g.putImageData(img, 0, 0); t.needsUpdate = true;
  }
}

export function spiritSums(spirit) {
  const V = spirit.view, g = V.glow.geometry.attributes, b = V.beam.geometry.attributes, ng = V.glow.geometry.instanceCount, nb = V.beam.geometry.instanceCount;
  const mist = pixels(spirit.wisp.maps.mist);
  return {
    glow: [ng, sum(g.aPos.array, ng * 3), sum(g.aColor.array, ng * 4)], beam: [nb, sum(b.aPos.array, nb * 3), sum(b.aColor.array, nb * 3), sum(b.aH.array, nb)],
    wisps: spiritWisps(spirit).map(w => w.group.visible ? [sum(w.ribbons.geometry.attributes.position.array), sum(w.ribbons.geometry.attributes.aCol.array),
      ...['position', 'aCol', 'aSize', 'aRot'].map(k => sum(w.mist.geometry.attributes[k].array)), sum(w.core.position.toArray()), sum(w.core.scale.toArray()), sum(w.core.material.color.toArray())] : null),
    mist: mist ? sum(mist) : null,
  };
}

// the dump's uniforms that differ in this spirit (keys, or 'same'): run before applySpirit, it shows which the page's own
// SpiritControl made otherwise (its constants should not differ; the per-frame values of a page running free do)
export function uniformDiff(spirit, D) {
  const M = spiritMaterials(spirit), du = [], j = JSON.stringify;
  for (const [k, u] of Object.entries(D.u)) for (const [q, v] of Object.entries(u)) { const o = M[k]?.uniforms?.[q]; if (!o || j(ser(o.value)) !== j(v)) du.push(k + '.' + q); }
  return du.length ? du : 'same';
}
// the page's state against the dump's after applySpirit: every uniform, and the records' sums read back from the page's
// own objects; the core texture (the page's own canvas, not carried) against the game's; pre: uniformDiff before the apply
export function spiritCheck(spirit, D, pre = null) {
  const j = JSON.stringify, mine = spiritSums(spirit), sd = Object.keys(D.sums).filter(k => j(mine[k]) !== j(D.sums[k]));
  const core = pixels(spirit.wisp.maps.core);
  return { k: D.k, before: pre, uniforms: uniformDiff(spirit, D), records: sd.length ? sd.map(k => [k, mine[k], D.sums[k]]) : 'same',
    core: core && sum(core) === D.core ? 'same' : [core && sum(core), D.core],
    drawn: { glow: D.glow.n, beam: D.beam.n, wisps: D.wisps.filter(w => w.visible).length, souls: D.souls, extra: D.extra, post: D.post.visible } };
}
