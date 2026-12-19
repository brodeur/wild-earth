#!/bin/bash
# ko.sh <knockouts> (comma list of nosample,nowarp,noextra; or 'none'): after ab.sh has set up its two tabs, the same
# parts of the near-detail layer knocked out of both renderers' ground shaders (the WebGL client's by a runtime edit
# of its GLSL in the tab, the WebGPU page's by ?diag=), then wall times taken in turn. A diagnostic only.
HERE="$(cd "$(dirname "$0")" && pwd)"; H="$HERE/../quick-wins/harness"; cd "$H"
N=~/.nvm/versions/node/v24.13.0/bin/node; K=$1; OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/cmp}
GL() { TAB_URL="as=coyote" $N cdp.mjs eval "$1"; }; WG() { TAB_URL="webgpu.html" $N cdp.mjs eval "$1"; }
GL "(()=>{const T=__we.terrain; for (const m of [T.material, T.materialNoCliff].filter(Boolean)) { m.userData.src0 ||= m.fragmentShader; let s = m.userData.src0; const k='$K';
  if (k.includes('nosample')) s = s.replace(/textureGrad\(detail(Albedo|Normal), L, gx, gy\)/g, 'vec4(0.5, 0.5, 1.0, 1.0)');
  if (k.includes('nowarp')) s = s.replace(/vec2 warp = [^;]*;/, 'vec2 warp = vec2(0.0);');
  if (k.includes('noextra')) s = s.replace('if (axA == 1) {', 'if (axA == 99) {');
  m.fragmentShader = s; m.needsUpdate = true; } __p.capture(); return 'gl ok'})()" >/dev/null
TAB_URL="webgpu.html" $N cdp.mjs nav "http://127.0.0.1:${PORT:-8784}/client/webgpu.html?tile=$(WG "__wg.tile.id")&diag=$K&$2" >/dev/null
for i in $(seq 1 90); do r=$(WG "window.__wgReady ? 'ready' : window.__wgError ? 'ERR' : 'no'"); [ "$r" != no ] && break; perl -e 'select(undef,undef,undef,2)'; done
perl -e 'select(undef,undef,undef,3)'; TAB_URL="webgpu.html" $N cdp.mjs evalf $OUT/apply.js >/dev/null; WG "__wg.capture().length" >/dev/null
a=(); b=(); for i in 1 2 3 4; do a+=($(GL "__p.wall().then(r=>r.ms)")); b+=($(WG "__wg.wall().then(r=>r.ms)")); done
echo "$K webgl ${a[*]} | webgpu ${b[*]} | load $(sysctl -n vm.loadavg)"
