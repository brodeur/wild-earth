#!/bin/bash
# cloudmap.sh [webgpu query]: the cloud shadow map each renderer bakes at the same held state (Lamar, from the air),
# read back (red channel) to $OUT/cm_{gl,wg}.txt; then compare with cloudmap.py
H="$(cd "$(dirname "$0")/../quick-wins/harness" && pwd)"; HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$H"
N=~/.nvm/versions/node/v24.13.0/bin/node; OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/cmp}
wait_s() { perl -e "select(undef,undef,undef,$1)"; }; ev() { $N cdp.mjs eval "$1"; }
RD='const r = new Uint8Array(768 * 768); for (let i = 0; i < r.length; i++) r[i] = a[i * 4]; let s = ""; for (let i = 0; i < r.length; i += 8192) s += String.fromCharCode(...r.subarray(i, i + 8192)); return JSON.stringify({ data: btoa(s) });'
$N cdp.mjs nav "http://127.0.0.1:8784/client/?skip=1&tile=utm12n_557_4964&gpu=1" >/dev/null
for i in $(seq 1 60); do r=$(ev "!!(window.__we && __we.gpu && __we.gpu.stats().passes.main)"); [ "$r" = "true" ] && break; wait_s 3; done
$N cdp.mjs evalf h.js >/dev/null; ev "__we.setHour(10); __h.air(5000,-5000,150,0)" >/dev/null; wait_s 12
$N cdp.mjs evalf "$HERE/state.js" >/dev/null; ev "__p.prep()" >/dev/null
$N cdp.mjs evalo $OUT/cm_state.json "__p.dump().then(JSON.stringify)" >/dev/null
$N cdp.mjs evalo $OUT/cm_gl.txt "(() => { const W = __we, b = W.atmosphere.cloudBake, t = b.targets[1 - b.back], a = new Uint8Array(768 * 768 * 4); W.renderer.readRenderTargetPixels(t, 0, 0, 768, 768, a); $RD })()" >/dev/null
$N cdp.mjs nav "http://127.0.0.1:8784/client/webgpu.html?tile=utm12n_557_4964&$1" >/dev/null
for i in $(seq 1 90); do r=$(ev "window.__wgReady ? 'ready' : 'no'"); [ "$r" = ready ] && break; wait_s 2; done; wait_s 2
{ printf '__wg.applyState('; cat $OUT/cm_state.json; printf ')'; } > $OUT/apply.js; $N cdp.mjs evalf $OUT/apply.js >/dev/null
$N cdp.mjs evalo $OUT/cm_wg.txt "(async () => { const b = __wg.sky.bake, t = b.targets[1 - b.back]; const a = await __wg.renderer.readRenderTargetPixelsAsync(t, 0, 0, 768, 768); $RD })()" >/dev/null
echo done
