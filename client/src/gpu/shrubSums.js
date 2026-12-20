// The twig shrubs' state as the WebGPU port's harness checks it (docs/webgpu-port.md, module 6 step 2), the same code on
// the WebGL client (scratch/webgpu-port/state.js imports it) and on the page (gpu/main.js). No imports: the client's page
// has no import map entry for three/webgpu.
const sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };

// shrubfield.js TwigShrubs: every variant's skeleton (built or not, its scRef) and the instances its full and lite meshes
// hold (count and checksums of iP and iS), by variant name
export function twigSums(T) {
  const out = {};
  for (const K of T.kinds.values()) for (const v of K.variants) {
    const f = v.mesh ? [v.n, sum(v.iP.array, v.n * 4), sum(v.iS.array, v.n * 4)] : null;
    const l = v.lite?.mesh ? [v.lite.n, sum(v.lite.iP.array, v.lite.n * 4), sum(v.lite.iS.array, v.lite.n * 4)] : null;
    out[v.name] = { scRef: v.scRef ?? null, full: f, lite: l };
  }
  return out;
}

// the pictures (twA, twB: DataTextures with their mip chains, TwigShrubs.bake) summed, while their bytes are still held (a
// renderer's first upload drops them: gpuRelease.js releaseTexture); null once dropped
export function atlasSum(U) {
  const one = t => {
    if (!t || !t.mipmaps?.length || !t.mipmaps[0].data) return null;
    let s = 0, n = 0;
    t.mipmaps.forEach((m, k) => { s += sum(m.data, m.data.length) * (k + 1); n += m.data.length; });
    return [t.image.width, t.image.height, t.mipmaps.length, n, s];
  };
  return { A: one(U.twA.value), B: one(U.twB.value), base: Array.from(U.twBase.value), size: U.twSize.value.toArray() };
}

// TwigShrubs.build(v, sc) for a variant built with scRef = clamp(1.1 sc, 0.2, 1.5) in another client: an sc whose product
// with 1.1 rounds to that scRef exactly (a few ulps about scRef / 1.1)
export function buildAt(T, v, scRef) {
  const f = x => Math.min(1.5, Math.max(0.2, x * 1.1));
  let sc = scRef / 1.1;
  if (f(sc) !== scRef) {
    const b = new Float64Array(1), i = new BigInt64Array(b.buffer);
    for (let d = 1n; d <= 16n && f(sc) !== scRef; d++) for (const s of [d, -d]) { b[0] = scRef / 1.1; i[0] += s; if (f(b[0]) === scRef) { sc = b[0]; break; } }
  }
  if (f(sc) !== scRef) throw new Error(`buildAt: no sc for scRef ${scRef}`);
  T.build(v, sc);
  return sc;
}

// a TwigShrubs emptied: its variants' meshes out of its group and disposed, its kinds, samples and scans forgotten (the
// page then builds them again from another client's state); the material and the tuft picture are kept
export function resetTwigs(T) {
  for (const o of [...T.group.children]) { T.group.remove(o); o.geometry.dispose(); }
  T.kinds = new Map(); T.samples = new Map(); T.scanned = new WeakSet(); T.last = null; T.sig = NaN; T.count = 0;
}
