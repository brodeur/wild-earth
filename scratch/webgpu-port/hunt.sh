#!/bin/bash
# hunt.sh <tile> <variants...>: one load of the WebGL client at a coyote's eye with the micro patch on; for each variant
# (a JS expression run on the client before its capture, undone after by reloading nothing: each variant sets what it
# needs from the "base" state) the client's frame and state; then each state applied to the fallback page (gl=1) and
# the frames compared. A variant is NAME=EXPR; EXPR runs on the client (W = __we) and, after applyState, on the page
# with W = the page's terrain-holding object (PAGE_EXPR, default the same text with __we -> __wg).
HERE="$(cd "$(dirname "$0")" && pwd)"; H="$HERE/../quick-wins/harness"; cd "$H"
N=~/.nvm/versions/node/v24.13.0/bin/node; O=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/hunt}; T=$1; shift
Q=${Q:-gl=1}
ev() { $N cdp.mjs eval "$1"; }
./load.sh $T "${GLQ:-}" >/dev/null; ev "__h.eye(5000,-5000,0)" >/dev/null; perl -e 'select(undef,undef,undef,25)'
$N cdp.mjs evalf "$HERE/state.js" >/dev/null; PR=${PREP:-"{micro:true}"}; ev "__p.prep($PR)" >/dev/null
for v in "$@"; do nm=${v%%=*}; ex=${v#*=}
  ev "(()=>{ $ex; return 1 })()" >/dev/null
  $N cdp.mjs evalo $O/${nm}_state.json "__p.dump().then(JSON.stringify)" >/dev/null
  $N cdp.mjs evalo $O/${nm}_gl.txt "__p.capture()" >/dev/null
done
$N cdp.mjs nav "http://127.0.0.1:8784/client/webgpu.html?tile=$T&$Q" >/dev/null
for i in $(seq 1 60); do r=$(ev "window.__wgReady?1:0"); [ "$r" = 1 ] && break; sleep 2; done; sleep 3
for v in "$@"; do nm=${v%%=*}; ex=${v#*=}
  { printf '__wg.applyState('; cat $O/${nm}_state.json; printf ')'; } > $O/apply.js; $N cdp.mjs evalf $O/apply.js >/dev/null
  ev "(()=>{ ${ex//__we/__wg}; return 1 })()" >/dev/null
  $N cdp.mjs evalo $O/${nm}_pg.txt "__wg.capture()" >/dev/null
  echo "$nm: $(arch -arm64 $HERE/../../.venv/bin/python $HERE/compare.py $O/${nm}_gl.txt $O/${nm}_pg.txt $O/$nm | cut -c1-150)"
done
