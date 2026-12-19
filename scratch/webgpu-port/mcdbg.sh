#!/bin/bash
# mcdbg.sh <tile> <diag...>: the micro patch's intermediates as colour in both renderers, from one load of the WebGL
# client (its patch's GLSL ends with gl_FragColor = the intermediate) and the fallback page (?mcdiag=, gpu/terrain.js).
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE/../quick-wins/harness"
N=~/.nvm/versions/node/v24.13.0/bin/node; O=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/hunt}; T=$1; shift
ev() { $N cdp.mjs eval "$1"; }
declare_glsl() { case $1 in pos) echo 'fract(vPosW * 2.0)';; ngeo) echo 'nGeo * 0.5 + 0.5';; nmac) echo 'nMac * 0.5 + 0.5';;
  uv) echo 'vec3(fract(vUv * 500.0), 0.0)';; rel) echo 'fract(vRel * 2.0)';; dpx) echo 'dpx * 50.0 + 0.5';; esac; }
./load.sh $T "" >/dev/null; ev "__h.eye(5000,-5000,0)" >/dev/null; perl -e 'select(undef,undef,undef,25)'
$N cdp.mjs evalf "$HERE/state.js" >/dev/null; ev "__p.prep({micro:true})" >/dev/null
$N cdp.mjs evalo $O/dbg_state.json "__p.dump().then(JSON.stringify)" >/dev/null
ev "window.__mcSrc = __we.terrain.micro.material.fragmentShader" >/dev/null
for d in "$@"; do X=$(declare_glsl $d)
  ev "(()=>{ const m = __we.terrain.micro.material, s = window.__mcSrc, i = s.lastIndexOf('}'); m.fragmentShader = s.slice(0, i) + 'gl_FragColor = vec4($X, 1.0);\n' + s.slice(i); m.needsUpdate = true; return 1 })()" >/dev/null
  $N cdp.mjs evalo $O/d_${d}_gl.txt "__p.capture()" >/dev/null
done
{ printf '__wg.applyState('; cat $O/dbg_state.json; printf ')'; } > $O/apply.js
for d in "$@"; do
  $N cdp.mjs nav "http://127.0.0.1:8784/client/webgpu.html?tile=$T&gl=1&mcdiag=$d" >/dev/null
  for i in $(seq 1 60); do r=$(ev "window.__wgReady?1:0"); [ "$r" = 1 ] && break; sleep 2; done; sleep 2
  $N cdp.mjs evalf $O/apply.js >/dev/null; $N cdp.mjs evalo $O/d_${d}_pg.txt "__wg.capture()" >/dev/null
  echo "$d: $(arch -arm64 $HERE/../../.venv/bin/python $HERE/compare.py $O/d_${d}_gl.txt $O/d_${d}_pg.txt $O/d_$d | cut -c1-120)"
done
