#!/bin/bash
# exp.sh <home|lamar> '<suite>' : the start view held on the game and on the test page (as whole.sh's air poses, every
# module on), then __xp.suite(<suite>) on each: the held frame's wall time and its commands with each entry's parts hidden
# (xp.js). SIDES='game page' (default) or one of them; Q= more of the page's query; SUITEOPT='{}' the suite's options.
HERE="$(cd "$(dirname "$0")" && pwd)"; W="$HERE/.."; H="$W/../quick-wins/harness"; cd "$W"
N=~/.nvm/versions/node/v24.13.0/bin/node; C="$H/cdp.mjs"
export PORT=${PORT:-8795} CDP_PORT=${CDP_PORT:-9388}
OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/lane-speed/xp}; mkdir -p "$OUT"
wait_s() { perl -e "select(undef,undef,undef,$1)"; }
ev() { $N "$C" eval "$1"; }
case $1 in home) T=utm10n_680_4280 ;; lamar) T=utm12n_557_4964 ;; *) echo "exp.sh home|lamar suite"; exit 1 ;; esac
SUITE=${2:-"['', 'trees']"}; SO=${SUITEOPT:-'{}'}
KINDS="['skin','planar','rig','part','planarPart','hero','reptile','snake']"
PREP="{shadows:true,micro:false,trees:'all',mid:true,far:'all',farCasters:true,close:true,shrubs:true,shrubCasters:true,grass:{shells:true,cards:true,blades:true,sheets:true},rocks:true,rockCasters:true,water:true,animals:{kinds:$KINDS},forbs:true,emergents:true,litter:true,fruit:true,weather:true,trails:true,spirit:true}"
WQ0="trees=all&mid=draw&far=all&close=1&shrubs=1&grass=1&rocks=1&water=1&animals=1&forbs=1&emergents=1&litter=1&fruit=1&weather=1&trails=1&asil=1&spirit=1"
NAME=$1_start
for S in ${SIDES:-game page}; do
if [ $S = game ]; then
  $N "$C" nav "http://127.0.0.1:$PORT/client/?skip=1&tile=$T&gpu=1" >/dev/null
  for i in $(seq 1 60); do r=$(ev "!!(window.__we && __we.gpu && __we.gpu.stats().passes.main)"); [ "$r" = "true" ] && break; wait_s 3; done
  $N "$C" evalf "$H/h.js" >/dev/null
  ev "__we.setHour(10); __h.air(__we.tile.size / 2, -__we.tile.size / 2, 150, 0)" >/dev/null
  ev "__we.anet && __we.anet.leave && __we.anet.leave(); setInterval(() => { __we.flight.pitch = -0.08; }, 10)" >/dev/null
  wait_s ${SETTLE:-25}
  $N "$C" evalf "$W/state.js" >/dev/null; $N "$C" evalf "$W/whole_gl.js" >/dev/null
  echo "game prep: $(ev "__p.prep($PREP)" | head -c 120)"
  $N "$C" evalo "$OUT/${NAME}_state.json" "__p.dump().then(JSON.stringify)" >/dev/null
  $N "$C" evalf "$HERE/count.js" >/dev/null; echo "game: $($N "$C" evalf "$HERE/xp.js")"
  [ -n "$PARTS" ] && echo "game parts: $(ev '__xp.parts().then(JSON.stringify)')"
  echo "game suite: $(ev "__xp.suite($SUITE, $SO).then(JSON.stringify)") load $(sysctl -n vm.loadavg)"
else
  { printf '__wg.applyState('; cat "$OUT/${NAME}_state.json"; printf ')'; } > "$OUT/${NAME}_apply.js"
  $N "$C" nav "http://127.0.0.1:$PORT/client/webgpu.html?tile=$T&$WQ0$Q" >/dev/null
  for i in $(seq 1 150); do r=$(ev "window.__wgReady ? 'ready' : window.__wgError ? 'ERR' : 'no'"); [ "$r" != no ] && break; wait_s 2; done
  [ "$r" != ready ] && { echo "page: $r $(ev '__wgError' | head -c 800)"; continue; }
  wait_s 3; echo "page ($(ev '__wg.backend')) $($N "$C" evalf "$OUT/${NAME}_apply.js")"
  $N "$C" evalf "$W/whole_wg.js" >/dev/null; $N "$C" evalf "$HERE/count.js" >/dev/null; echo "page: $($N "$C" evalf "$HERE/xp.js")"
  [ -n "$PARTS" ] && echo "page parts: $(ev '__xp.parts().then(JSON.stringify)')"
  [ -n "$XPAGE" ] && echo "page pre: $(ev "$XPAGE" | head -c 600)"
  echo "page suite: $(ev "__xp.suite($SUITE, $SO).then(JSON.stringify)") load $(sysctl -n vm.loadavg)"
fi
done
