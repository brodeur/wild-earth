#!/bin/bash
# whole.sh [pose ...]: the whole page held in one frame against the game (docs/webgpu-port.md, "The whole page in one
# frame"). The game (the WebGL client) holds one state with every ported module's prep option on (state.js prep: the
# trees at all four tiers with their casters, the shrub field with its twigs and casters, grass's shells, cards, blades
# and sheets, the rocks and their casters, the water, the animals of every kind with their casters, the forbs, emergents,
# litter and fruit, the day's weather, the herds' trails, and from the air the spirit's view), dumps it once, captures the
# frame, then the same frame without each module in turn (whole_gl.js: hide, capture, put back, the cascades again after
# a caster). The page (client/webgpu.html with every parameter on) applies the one dump on WebGPU and on its WebGL2
# fallback, prints every module's check record reduced to `same` or what differs (whole_wg.js records), and captures the
# same frames. whole.py then prints, per backend, the whole frame against the game's and per module the frame without it
# and the module's own change in each (treedelta.py's numbers): a difference that goes when one module is left out is
# that module's.
#   NOTIME= (empty): also the game's and the page's wall time of the whole frame and the page's span (WebGPU), with uptime;
#           the default (NOTIME=1) takes none. Time only with the GPU quiet (no other lane or browser drawing).
#   HIDE='water,weather': modules left out of both sides for every capture (after the dump: the records are still checked).
#   NOMODS= (empty): no frames without each module (the whole frame only); MODS= the list to leave out in turn.
#   KINDS: the animals' kinds (default all eight); GLQ='&date=2026-07-15' July (the page takes the same date); HOUR= the hour;
#   SETTLE= seconds before the dump (default 25 from the air, 8 at eye level); MICRO=1 the micro patch on in both;
#   BODY=<species code> the game's body at eye level set to that species' scale first (the litter draws under 0.6).
#   LEAVES=1: the close tier's leaf level too (docs/webgpu-port.md, "The leaf level"): leaves_gl.js settles the game's at its
#           close eye into the held scene and dumps its choice, the page takes &leaves=1 and checks its own (record `leaves`),
#           and `leaves` is one of the modules left out in turn (the pool hidden and every hand flag 0 on both sides).
#   TAG=<word>: appended to the files' names (a pose's date is: _20260715); TPITCH= the body's look pitch with TREE.
#   QS='- flipy=1 gl=1': the page's loads, one query each ('-' none; default '- gl=1'), files suffixed by the query
#           (_flipy1, _gl1, _flipy1gl1); PTAG=<word> appended to the page's suffixes; REUSE=1 keeps the game's dump and
#           frames from an earlier run of the same pose and tag, so pages before and after a change read one held state.
#   ONLY=trees: the prep and the page's parameters for the trees alone (with LEAVES=1, the leaf level's own check).
#   TREE=<species>:<metres> at eye level: the body moved to stand that far from the nearest planted tree of that species
#           (within 300 m of x, z), facing its crown (the species named in the pose, not in code).
# Defaults: PORT 8798, CDP_PORT 9392, OUT this lane's scratch folder. Poses: home_start, lamar_start (the start view as the game
# opens: the spirit over the tile's centre, 150 m up, facing north, pitch -0.08: flight.reset's), home_eye, lamar_eye.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"; H="$HERE/../quick-wins/harness"
N=~/.nvm/versions/node/v24.13.0/bin/node; C="$H/cdp.mjs"; PY="arch -arm64 ../../.venv/bin/python"
export PORT=${PORT:-8798} CDP_PORT=${CDP_PORT:-9392}
OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/lane-whole/cmp}; mkdir -p "$OUT"
NOTIME=${NOTIME-1}
KINDS=${KINDS:-"['skin','planar','rig','part','planarPart','hero','reptile','snake']"}
wait_s() { perl -e "select(undef,undef,undef,$1)"; }
ev() { $N "$C" eval "$1"; }
evo() { $N "$C" evalo "$1" "$2" >/dev/null; }
EYEPRE="__we.anet && __we.anet.leave && __we.anet.leave(); __we.animals.setObserver('corvus_corax')"
AIRPRE="__we.anet && __we.anet.leave && __we.anet.leave()"
WQ0="trees=all&mid=draw&far=all&close=1&shrubs=1&grass=1&rocks=1&water=1&animals=1&forbs=1&emergents=1&litter=1&fruit=1&weather=1&trails=1&asil=1"
run() {
  local T=$1 V=$2 X=$3 Z=$4 Y=$5 NAME=$6 AGL=$7 SP=false SQ=
  local DT=$(printf '%s' "$GLQ" | grep -o 'date=[0-9-]*' | tr -d 'date=-'); [ -n "$DT" ] && NAME="${NAME}_$DT"
  [ -n "$TAG" ] && NAME="${NAME}_$TAG"
  [ "$V" = air ] && { SP=true; SQ="&spirit=1"; }
  local ALL="trees shrubs grass rocks water animals forbs emergents litter fruit weather$([ $SP = true ] && echo ' spirit')"
  [ "$ONLY" = trees ] && ALL=trees; [ -n "$LEAVES" ] && ALL="$ALL leaves"
  local MS=${MODS-$ALL}
  [ -z "${NOMODS-x}" ] && MS=
  local PREP0="{shadows:true,micro:$([ -n "$MICRO" ] && echo true || echo false),trees:'all',mid:true,far:'all',farCasters:true,close:true,spirit:$SP}"
  local PREP="{shadows:true,micro:$([ -n "$MICRO" ] && echo true || echo false),trees:'all',mid:true,far:'all',farCasters:true,close:true,shrubs:true,shrubCasters:true,grass:{shells:true,cards:true,blades:true,sheets:true},rocks:true,rockCasters:true,water:true,animals:{kinds:$KINDS},forbs:true,emergents:true,litter:true,fruit:true,weather:true,trails:true,spirit:$SP}"
  [ "$ONLY" = trees ] && PREP=$PREP0
  local Q0=$WQ0; [ "$ONLY" = trees ] && Q0="trees=all&mid=draw&far=all&close=1"; [ -n "$LEAVES" ] && Q0="$Q0&leaves=1"
  # the game (REUSE=1: kept from an earlier run of the same pose and tag when its dump and frames are there)
  if [ -n "$REUSE" ] && [ -f "$OUT/${NAME}_state.json" ] && [ -f "$OUT/${NAME}_gl.txt" ]; then echo "game: reused $OUT/${NAME}_state.json"; else
  if [ "$V" = eye ]; then (cd "$H" && ./load.sh $T "$GLQ" >/dev/null); ev "__h.eye($X,$Z,$Y)" >/dev/null; ev "$EYEPRE" >/dev/null
    [ -n "$BODY" ] && ev "import(new URL('src/bodyScale.js', location.href).href).then(m => m.setBodyScale('$BODY'))" >/dev/null
    local AN=${ANIMAL-$A}; [ -n "$TREE" ] && AN=
    if [ -n "$AN" ]; then wait_s 4; $N "$C" evalf "$HERE/treepose.js" >/dev/null; echo "animal: $(ev "__animalPose('$AN', ${TPITCH:-0})")"; wait_s 4; fi
    if [ -n "$TREE" ]; then wait_s 6; $N "$C" evalf "$HERE/treepose.js" >/dev/null; echo "tree: $(ev "__treePose('$TREE', ${TPITCH:-0})")"; fi
  else
    $N "$C" nav "http://127.0.0.1:$PORT/client/?skip=1&tile=$T&gpu=1$GLQ" >/dev/null
    for i in $(seq 1 60); do r=$(ev "!!(window.__we && __we.gpu && __we.gpu.stats().passes.main)"); [ "$r" = "true" ] && break; wait_s 3; done
    $N "$C" evalf "$H/h.js" >/dev/null
    [ "$X" = c ] && X="__we.tile.size / 2"; [ "$Z" = c ] && Z="-__we.tile.size / 2"
    ev "__we.setHour(10); __h.air($X, $Z, ${AGL:-150}, $Y)" >/dev/null
    ev "$AIRPRE; setInterval(() => { __we.flight.pitch = ${PITCH:--0.08}; }, 10)" >/dev/null
  fi
  [ -n "$HOUR" ] && ev "__we.setHour($HOUR)" >/dev/null
  wait_s ${SETTLE:-$([ "$V" = eye ] && echo 8 || echo 25)}
  $N "$C" evalf "$HERE/state.js" >/dev/null; $N "$C" evalf "$HERE/whole_gl.js" >/dev/null
  echo "game prep: $(ev "__p.prep($PREP)")"
  [ -n "$LEAVES" ] && { $N "$C" evalf "$HERE/leaves_gl.js" >/dev/null; echo "game leaves: $(ev '__p.leaves()')"; }
  [ -n "$OVRJS" ] && echo "game: $(ev "$OVRJS")"
  evo "$OUT/${NAME}_state.json" "__p.dump().then(JSON.stringify)"
  echo "state: $(wc -c < "$OUT/${NAME}_state.json") bytes; modules held: $(ev 'JSON.stringify(__p.whole.modules())'); camera $(ev 'JSON.stringify(__we.camera.position.toArray().map(v => +v.toFixed(1)))')"
  [ -n "$HIDE" ] && ev "__p.whole.hide('$HIDE')" >/dev/null
  evo "$OUT/${NAME}_gl.txt" "__p.capture()"
  for m in $MS; do evo "$OUT/${NAME}_gl_no$m.txt" "$([ $m = leaves ] && echo '__p.noLeaves()' || echo "__p.whole.without('$m')")"; done
  [ -z "$NOTIME" ] && echo "game time: $(ev '__p.whole.wall().then(JSON.stringify)') load $(uptime | sed 's/.*averages: //')"
  fi
  # the page, on WebGPU and on its fallback
  local DQ=$(printf '%s' "$GLQ" | grep -o 'date=[^&]*')
  { printf '__wg.applyState('; cat "$OUT/${NAME}_state.json"; printf ')'; } > "$OUT/${NAME}_apply.js"
  for q in ${QS:-- gl=1}; do [ "$q" = - ] && q=; local S=${q:+_$(printf %s "$q" | tr -d "=&")}; S="$S$PTAG"
    $N "$C" nav "http://127.0.0.1:$PORT/client/webgpu.html?tile=$T&$Q0$SQ${DQ:+&$DQ}${WQ:+&$WQ}${q:+&$q}" >/dev/null
    for i in $(seq 1 150); do r=$(ev "window.__wgReady ? 'ready' : window.__wgError ? 'ERR' : 'no'"); [ "$r" != no ] && break; wait_s 2; done
    [ "$r" = ERR ] && { echo "page$S: $(ev '__wgError' | head -c 1500)"; continue; }
    [ "$r" = no ] && { echo "page$S: not ready after 300 s"; continue; }
    wait_s 3
    echo "page$S ($(ev '__wg.backend')) $( $N "$C" evalf "$OUT/${NAME}_apply.js")"
    $N "$C" evalf "$HERE/whole_wg.js" >/dev/null
    echo "records$S: $(ev 'JSON.stringify(__wg.whole.records())')"
    [ -n "$MICRO" ] && echo "micro nodes$S: $(ev 'JSON.stringify(__wg.microCheck ?? null)')"
    evo "$OUT/${NAME}_records$S.json" "JSON.stringify(__wg.whole.raw())"
    [ -n "$HIDE" ] && ev "__wg.whole.hide('$HIDE')" >/dev/null
    evo "$OUT/${NAME}_wg$S.txt" "__wg.capture()"
    for m in $MS; do evo "$OUT/${NAME}_wg${S}_no$m.txt" "$([ $m = leaves ] && echo '__wg.noLeaves()' || echo "__wg.whole.without('$m')")"; done
    [ -z "$NOTIME" ] && echo "page$S time: wall $(ev '__wg.wall().then(JSON.stringify)')$([ -z "$S" ] && echo ", span $(ev '__wg.span().then(JSON.stringify)')") load $(uptime | sed 's/.*averages: //')"
  done
  for q in ${QS:-- gl=1}; do [ "$q" = - ] && q=; S=${q:+_$(printf %s "$q" | tr -d "=&")}; S="$S$PTAG"; echo "-- page${S:- (WebGPU)} against the game: the frame, then per module the frame without it and its change"
    [ -f "$OUT/${NAME}_wg$S.txt" ] && $PY whole.py "$OUT" "$NAME" "$S" $MS; done
}
# Poses: tile, air|eye, x, z, yaw, name, height for air (x and z c: the tile's centre, as flight.reset puts the spirit)
P_home_start="utm10n_680_4280 air c c 0 w_home_start 150"; P_lamar_start="utm12n_557_4964 air c c 0 w_lamar_start 150"
# eye level (the coyote's camera, the herds watched by a raven so they do not flee): from the animals' own eye poses
# (animals.sh home_eye, lamar_eye) the body is moved, before the prep, to stand A_<pose> from the nearest herd animal
# (treepose.js __animalPose; ANIMAL= another regex:metres, empty for none): trees, grass and a herd in one frame
P_home_eye="utm10n_680_4280 eye 5736.3 -6156.6 0.805 w_home_eye"; A_home_eye="^(deer|buck) mesh lod:14"
P_lamar_eye="utm12n_557_4964 eye 2468 -7822 0 w_lamar_eye"; A_lamar_eye="^(bison_bison|elk|cervus)[a-z_ ]* mesh lod:16"
# the leaf level's close poses (with TREE=): home's oak woodland at the start of the trees' poses, Lamar's Douglas-fir stand
P_home_leaf="utm10n_680_4280 eye 5125 -5040 0 w_home_leaf"; P_lamar_leaf="utm12n_557_4964 eye 4054 -4028 0 w_lamar_leaf"
for k in ${@:-home_start}; do v=P_$k; c=A_$k; echo "== $k ${GLQ}${HIDE:+ hide $HIDE}"; A=${!c} run ${!v}; done
