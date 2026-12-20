#!/bin/bash
# title.sh <state> [name]: the start screen (docs/webgpu-port.md, "The start screen") held in the WebGL client and drawn
# from its dump on client/webgpu-title.html, on WebGPU and on its WebGL2 fallback (gl=1): the page's titleCheck, the
# frames (compare.py), and with PARTS each part's change (the frame against the frame without it, treedelta.py).
# States: rest (the globe at rest, lit, the map settled), hover (a place's dot hovered: HOT=<tile id>, else the first
# place on screen other than TILE), chosen (TILE chosen: its flight landed, its relief faded in, its rings' bodies in),
# flight (TILE chosen and held FLY seconds into its flight).
# TILE= the place faced and chosen (default Lamar's). HIDE='map,relief' parts out of every frame on both sides (parts
# not yet ported). PARTS='stars dots globe' the parts isolated. TIME=1: the held frame's wall time on the game, WebGPU
# and the fallback (indicative only: other lanes draw on the same GPU). OUT= captures and states (the scratchpad).
# The game runs ?hub=stub (hubStub.js answers as a hub; nothing signs in) and its chosen place builds no world
# (__t.place takes onSelect off). Ports: the server on PORT (8795), Chrome's CDP on CDP_PORT (9388).
HERE="$(cd "$(dirname "$0")" && pwd)"; H="$HERE/../quick-wins/harness"; cd "$H"
N=~/.nvm/versions/node/v24.13.0/bin/node; PORT=${PORT:-8795}; export CDP_PORT=${CDP_PORT:-9388}
S=${1:-rest}; NAME=${2:-t_$S}; TILE=${TILE:-utm12n_557_4964}; OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/title}; mkdir -p $OUT
PY="arch -arm64 $HERE/../../.venv/bin/python"
wait_s() { perl -e "select(undef,undef,undef,$1)"; }
ev() { $N cdp.mjs eval "$1"; }
until_true() { for i in $(seq 1 ${2:-60}); do r=$(ev "$1"); [ "$r" = true ] && return 0; wait_s 1; done; echo "timed out: $1" >&2; return 1; }
HJ="[$(printf '%s' "$HIDE" | sed "s/[^,][^,]*/'&'/g")]"
# ---- the game
$N cdp.mjs nav "http://127.0.0.1:$PORT/client/?hub=stub&tile=$TILE" >/dev/null
until_true "!!(window.__weTitle && __weTitle.landed && __weTitle.phase === 'lit')" 90
$N cdp.mjs evalf "$HERE/titleState.js" >/dev/null; ev "__t.load()" >/dev/null
case $S in
  hover) ev "(() => { const T = __weTitle, id = '${HOT:-}' || T.places.find(p => p.onScreen && p.id !== '$TILE')?.id; T.hotRow = id; return id; })()" ;;
  chosen|flight) ev "__t.place('$TILE')" >/dev/null ;;
esac
if [ "$S" = flight ]; then wait_s ${FLY:-2.5}
else
  [ "$S" = chosen ] && until_true "(() => { const T = __weTitle, R = T.ring; return !T.flying && !!T.relief.mesh && T.relief.mesh.material.uniforms.opacity.value >= 1 && !!R && R.items.size > 0 && [...R.items.values()].every(it => it.state === 'in' && it.t > 1.5); })()" 120
  wait_s ${SETTLE:-4}; until_true "__t.settled()" 90
fi
ev "__t.hold()" >/dev/null; wait_s 0.3
$N cdp.mjs evalo $OUT/${NAME}_state.json "__t.dump().then(JSON.stringify)" >/dev/null
$N cdp.mjs evalo $OUT/${NAME}_gl.txt "__t.capture($HJ)" >/dev/null
for p in $PARTS; do $N cdp.mjs evalo $OUT/${NAME}_gl_no$p.txt "__t.capture($HJ.concat(['$p']))" >/dev/null; done
[ -n "$TIME" ] && { echo "game wall: $(ev "__t.wall({ parts: $HJ }).then(JSON.stringify)")"; }
# ---- the page, on each backend
for Q in "" gl=1; do
  sfx=$( [ -n "$Q" ] && echo _gl1 )
  $N cdp.mjs nav "http://127.0.0.1:$PORT/client/webgpu-title.html?tile=$TILE${Q:+&$Q}" >/dev/null
  until_true "!!(window.__wgtError || (window.__wgtReady && __wgt.T.landed && __wgt.T.phase === 'lit'))" 90
  [ "$(ev '!!window.__wgtError')" = true ] && { ev "__wgtError"; exit 1; }
  { printf '__wgt.applyState('; cat $OUT/${NAME}_state.json; printf ')'; } > $OUT/apply.js
  $N cdp.mjs evalf $OUT/apply.js >/dev/null
  echo "page${Q:+ $Q} ($(ev '__wgt.backend')) check: $(ev 'JSON.stringify(__wgt.check)')"
  $N cdp.mjs evalo $OUT/${NAME}_wg$sfx.txt "__wgt.capture($HJ)" >/dev/null
  for p in $PARTS; do $N cdp.mjs evalo $OUT/${NAME}_wg${sfx}_no$p.txt "__wgt.capture($HJ.concat(['$p']))" >/dev/null; done
  [ -n "$TIME" ] && echo "page${Q:+ $Q} wall: $(ev "__wgt.wall({ parts: $HJ }).then(JSON.stringify)")"
done
echo "load: $(uptime | sed 's/.*averages: //')"
# ---- the numbers
cd "$HERE"
for sfx in "" _gl1; do
  echo "frame, game | page${sfx:+ (gl=1)}: $($PY compare.py $OUT/${NAME}_gl.txt $OUT/${NAME}_wg$sfx.txt $OUT/${NAME}$sfx 2>&1 | tail -1)"
  for p in $PARTS; do echo "  $p's change: $($PY treedelta.py $OUT/${NAME}_gl.txt $OUT/${NAME}_gl_no$p.txt $OUT/${NAME}_wg$sfx.txt $OUT/${NAME}_wg${sfx}_no$p.txt 2>&1 | tail -1)"; done
done
