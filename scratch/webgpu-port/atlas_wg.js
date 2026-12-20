// Evaluated in the WebGPU page after __wg.applyState (grass.sh PART=atlas): its card atlas read back level by level
// (gpu/grassBake.js readAtlas) against the WebGL client's stashed by atlas_gl.js, each level in memory order and flipped
// top to bottom (the fallback's GL backend stores render targets the other way up); per level the orientation that fits,
// the share of bytes that differ, by more than 1 and more than 4 levels, the largest difference and the mean per channel.
// The stash is kept (both page renderers read it; grass.sh deletes it).
(async () => {
  const W = __wg, G = W.grass, { readAtlas } = await import(new URL('src/gpu/grassBake.js', location.href).href);
  const mine = await readAtlas(W.renderer, G.atlas.texture), c = await caches.open('wg-atlas'), res = await c.match('/atlas');
  if (!res) return 'no stash';
  const all = new Uint8Array(await res.arrayBuffer());
  const Wd = G.atlas.texture.image.width, H = G.atlas.texture.image.height, out = []; let off = 0;
  for (let L = 0; L < mine.length; L++) {
    const w = Math.max(1, Wd >> L), h = Math.max(1, H >> L), n = w * h * 4, theirs = all.subarray(off, off + n), a = mine[L]; off += n;
    const cmp = flip => { let d1 = 0, d2 = 0, d4 = 0, mx = 0; const ch = [0, 0, 0, 0];
      for (let y = 0; y < h; y++) { const ya = flip ? h - 1 - y : y; for (let x = 0; x < w * 4; x++) { const d = Math.abs(a[ya * w * 4 + x] - theirs[y * w * 4 + x]); if (d) { d1++; ch[x & 3] += d; if (d > 1) d2++; if (d > 4) d4++; if (d > mx) mx = d; } } }
      return { flip, ne: +(d1 / n).toFixed(5), gt1: +(d2 / n).toFixed(5), gt4: +(d4 / n).toFixed(5), max: mx, mean: ch.map(v => +(v / (n / 4)).toFixed(4)) }; };
    const A = cmp(false), B = L < 11 ? cmp(true) : null, best = !B || A.ne <= B.ne ? A : B;
    // level 0: of the texels that differ, the share on a partly covered texel in the game's (g strictly between 0 and 255:
    // a blade's edge), on an empty one, and on a whole one
    if (L === 0) { let e = 0, z = 0, f = 0, n0 = 0; for (let i = 0; i < w * h; i++) { const ya = best.flip ? (h - 1 - Math.floor(i / w)) * w + i % w : i; let d = false; for (let k = 0; k < 4; k++) if (a[ya * 4 + k] !== theirs[i * 4 + k]) d = true; if (!d) continue; n0++; const g = theirs[i * 4 + 1]; if (g === 0) z++; else if (g === 255) f++; else e++; }
      best.texels = n0 ? { differ: +(n0 / (w * h)).toFixed(4), edge: +(e / n0).toFixed(3), empty: +(z / n0).toFixed(3), whole: +(f / n0).toFixed(3) } : null; }
    out.push([L, w, best]);
  }
  return JSON.stringify({ key: G.bakeKey, levels: out });
})()
