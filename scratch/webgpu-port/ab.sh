#!/bin/bash
# ab.sh <tile> <x> <z> <yaw> [overrides...]: the WebGL client and the WebGPU page side by side in two tabs of the
# harness Chrome at the same coyote's-eye pose (held, terrain and sky only), then wall times taken in turn, tab by tab,
# for each override of terrain uniforms given (JSON, e.g. '{"detailOn":0}'; '{}' is the frame as it is), so a per-part
# difference between the renderers can be read with the load the same for both. SETUP=0 reuses open tabs.
HERE="$(cd "$(dirname "$0")" && pwd)"; H="$HERE/../quick-wins/harness"; cd "$H"
N=~/.nvm/versions/node/v24.13.0/bin/node; T=$1; X=$2; Z=$3; Y=$4; shift 4
GL() { TAB_URL="as=coyote" $N cdp.mjs eval "$1"; }; WG() { TAB_URL="webgpu.html" $N cdp.mjs eval "$1"; }
if [ "${SETUP:-1}" = 1 ]; then
  "$HERE/compare.sh" $T eye $X $Z $Y ab >/dev/null 2>&1
  $N cdp.mjs newtab "http://127.0.0.1:${PORT:-8784}/client/?skip=1&tile=$T&gpu=1&as=coyote" >/dev/null
  for i in $(seq 1 60); do r=$(GL "!!(window.__we && __we.ground && __we.ground.on)"); [ "$r" = "true" ] && break; perl -e 'select(undef,undef,undef,3)'; done
  TAB_URL="as=coyote" $N cdp.mjs evalf h.js >/dev/null; GL "__we.setHour(10); __h.eye($X,$Z,$Y)" >/dev/null; perl -e 'select(undef,undef,undef,25)'
  TAB_URL="as=coyote" $N cdp.mjs evalf "$HERE/state.js" >/dev/null; GL "__p.prep({})" >/dev/null
fi
for o in "$@"; do
  GL "(()=>{const u=__we.terrain.uniforms;__p.saved=__p.saved||{};for(const[k,v]of Object.entries($o)){const o=u[k].value;if(!(k in __p.saved))__p.saved[k]=o?.toArray?o.toArray():o;if(o?.fromArray)o.fromArray(v);else u[k].value=v}return 1})()" >/dev/null
  WG "(()=>{const u=__wg.terrain.uniforms;window.__sv=window.__sv||{};for(const[k,v]of Object.entries($o)){const o=u[k].value;if(!(k in __sv))__sv[k]=o?.toArray?o.toArray():o;if(o?.fromArray)o.fromArray(v);else u[k].value=v}__wg.syncShared();return 1})()" >/dev/null
  a=(); b=()
  for i in 1 2 3 4; do a+=($(GL "__p.wall().then(r=>r.ms)")); b+=($(WG "__wg.wall().then(r=>r.ms)")); done
  echo "$o webgl ${a[*]} | webgpu ${b[*]} | load $(sysctl -n vm.loadavg)"
  GL "(()=>{const u=__we.terrain.uniforms;for(const[k,v]of Object.entries(__p.saved||{})){const o=u[k].value;if(o?.fromArray)o.fromArray(v);else u[k].value=v}__p.saved={};return 1})()" >/dev/null
  WG "(()=>{const u=__wg.terrain.uniforms;for(const[k,v]of Object.entries(window.__sv||{})){const o=u[k].value;if(o?.fromArray)o.fromArray(v);else u[k].value=v}window.__sv={};__wg.syncShared();return 1})()" >/dev/null
done
