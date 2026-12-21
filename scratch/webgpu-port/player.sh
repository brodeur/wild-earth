#!/bin/bash
# player.sh <pose ...>: the player's own body (module 10, part 8; docs/webgpu-port.md) against the WebGL client. The game is
# put in a body (?as=<short>, the game's own playAs; if that gives up, playable.js playAs again with a longer timeout), placed
# by __h.eye and left to run SETTLE s with its own chase camera (ORBIT= turns the camera round the body by that yaw: a
# pose behind and beside it), then held with the animals and the body (state.js prep({ shadows, animals, player: true })).
# The page (compare.sh, SKIPGL) builds the same body by the client's meshFor and draws it on WebGPU and on its fallback
# (gl=1): the check record (__wg.animalCheck, its .player), the frames, and the body's change (noPlayer: the frame without
# it, its caster with it) by treedelta.py and over the game's own changed pixels (own.py: the body's pixels).
# ACT= an expression run in the game before the settle (e.g. keys held for a crawl). HEAD= the look's head yaw (radians) set as the game is held (PLAYER_HEAD). KINDS as animals.sh (the hero, reptile and snake kinds held only when named). Ports: PORT, CDP_PORT; OUT the captures.
HERE="$(cd "$(dirname "$0")" && pwd)"; H="$HERE/../quick-wins/harness"
N=~/.nvm/versions/node/v24.13.0/bin/node; PORT=${PORT:-8796}; export CDP_PORT=${CDP_PORT:-9389}
export OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/lane-body/cmp}; mkdir -p $OUT
KINDS=${KINDS:-"['skin','planar','rig','part','planarPart','hero','reptile','snake']"}
PY="arch -arm64 $HERE/../../.venv/bin/python"
wait_s() { perl -e "select(undef,undef,undef,$1)"; }
ev() { (cd "$H" && $N cdp.mjs eval "$1"); }
# Poses: tile, short name (the game's ?as=), x, z, yaw, name, [orbit yaw], [query for the game, e.g. &date=2026-07-15]
P_lamar_lion="utm12n_557_4964 lion 2468 -7822 0.3 p_lamar_lion 0.9"
P_lamar_wolf="utm12n_557_4964 canis_lupus 2468 -7822 0.3 p_lamar_wolf 0.9"
P_home_coyote="utm10n_680_4280 coyote 5736.3 -6156.6 0.805 p_home_coyote 0.9"
P_home_deer="utm10n_680_4280 deer 5736.3 -6156.6 0.805 p_home_deer 0.9"
P_home_rodent="utm10n_680_4280 groundsquirrel 5736.3 -6156.6 0.805 p_home_rodent 0.9"
P_home_lizard="utm10n_680_4280 lizard 5712 -6205 0.8 p_home_lizard 0.9 &date=2026-07-15"
P_lamar_snake="utm12n_557_4964 thamnophis_elegans 5134 -4912 0.8 p_lamar_snake 0.9 &date=2026-07-15"
# the hooded snake (SN_HOOD with SN_PATH) at Ulu Temburong: ACT="$HOOD_ON" raises the display (hood.js toggle)
P_brunei_cobra="utm50n_293_497 ophiophagus_hannah 5000 -5000 0.8 p_brunei_cobra 1.6"
P_brunei_cobrafront="utm50n_293_497 ophiophagus_hannah 5000 -5000 0.8 p_brunei_cobrafront 2.8"
HOOD_ON="import(new URL('src/hood.js', location.href).href).then(H => String(H.toggle(__we.ground, true)))"
# the raven (gpu/ravenState.js): ?as=raven, then perched where it stands (flight.settleOn) or flying from 30 m up (RAVEN=)
P_home_raven="utm10n_680_4280 raven 5736.3 -6156.6 0.805 p_home_raven 0.9"
P_home_ravenfly="utm10n_680_4280 raven 5736.3 -6156.6 0.805 p_home_ravenfly 2.6"
for k in "$@"; do v=P_$k; set -- ${!v}; T=$1; AS=$2; X=$3; Z=$4; Y=$5; NAME=$6; ORB=${7:-0}; GQ=$8; echo "== $k ($AS)"
  (cd "$H" && $N cdp.mjs nav "http://127.0.0.1:$PORT/client/?skip=1&tile=$T&gpu=1&as=$AS$GQ" >/dev/null)
  READY="!!(window.__we && __we.ground && __we.ground.on && __we.ground.body)"
  [ "$AS" = raven ] && READY="!!(window.__we && __we.raven && __we.raven.model && __we.raven.ground && !__we.ground.on && !(__we.spirit && __we.spirit.on))"
  for i in $(seq 1 90); do r=$(ev "$READY"); [ "$r" = true ] && break; wait_s 2; done
  if [ "$r" != true ] && [ "$AS" != raven ]; then echo "  ?as= gave up: playAs again, 5 min"
    ev "import(new URL('src/playable.js', location.href).href).then(m => m.playAs('$AS', { animals: __we.animals, spirit: __we.spirit, x: __we.flight.pos.x, z: __we.flight.pos.z, timeout: 300000 })).then(String)" >/dev/null
    for i in $(seq 1 150); do r=$(ev "!!(__we.ground.on && __we.ground.body)"); [ "$r" = true ] && break; wait_s 2; done; fi
  [ "$r" = true ] || { echo "  no body"; continue; }
  (cd "$H" && $N cdp.mjs evalf h.js >/dev/null)
  EYE="__h.eye($X, $Z, $Y)"
  case $NAME in *ravenfly) EYE="(__we.flight.reset($X, $Z, 30), __we.flight.yaw = $Y, 'fly')";; *raven) EYE="(() => { const f = __we.flight; f.pos.x = $X; f.pos.z = $Z; f.yaw = $Y; f.settleOn(null, f.heights.atXZ($X, $Z)); return 'perched'; })()";; esac
  ev "__we.anet && __we.anet.leave && __we.anet.leave(); __we.setHour(${HOUR:-10}); $EYE" >/dev/null
  [ -n "$ACT" ] && ev "$ACT" >/dev/null   # ACT= an expression in the game before the settle (keys held: a crawl, a turn)
  wait_s ${SETTLE:-8}
  ev "__we.flight.orbitYaw = $ORB; 'orbit'" >/dev/null; wait_s 3
  (cd "$H" && $N cdp.mjs evalf "$HERE/state.js" >/dev/null)
  PX="${HEAD:+__we.flight.headYaw.value = $HEAD; }__p.prep({ shadows: true, animals: { kinds: $KINDS }, player: true })"; r=$(ev "$PX"); echo "  game: $r"   # (bash 3.2 brace-expands such a literal inside \$( ))
  (cd "$H" && $N cdp.mjs evalo $OUT/${NAME}_state.json "__p.dump().then(JSON.stringify)" >/dev/null
    $N cdp.mjs evalo $OUT/${NAME}_gl.txt "__p.capture()" >/dev/null; $N cdp.mjs evalo $OUT/${NAME}_glx.txt "__p.noPlayer()" >/dev/null)
  for Q in "" gl=1 $XQ; do sfx=$( [ -n "$Q" ] && echo "_${Q//[=&]/}" )   # XQ='flipy=1': more page loads, each its own query (files _flipy1)
    SKIPGL=1 NOTIME=1 GLQ="$GQ" WQ="trees=0&animals=1" WGX='__wg.noPlayer()' WGX2='JSON.stringify(__wg.animalCheck.player)' "$HERE/compare.sh" $T eye $X $Z $Y $NAME $Q 2>&1 | grep -v '^applied\|"load"'
    echo "  page${Q:+ $Q} record: $(head -c 1200 $OUT/${NAME}_wgx2$sfx.txt)"
    echo "  frame: $(cd "$HERE" && $PY compare.py $OUT/${NAME}_gl.txt $OUT/${NAME}_wg$sfx.txt $OUT/${NAME}$sfx 2>&1 | tail -1)"
    echo "  the body's change: $(cd "$HERE" && $PY treedelta.py $OUT/${NAME}_gl.txt $OUT/${NAME}_glx.txt $OUT/${NAME}_wg$sfx.txt $OUT/${NAME}_wgx$sfx.txt)"
    echo "  over the body's own pixels: $($PY "$HERE/own.py" $OUT/${NAME}_gl.txt $OUT/${NAME}_glx.txt $OUT/${NAME}_wg$sfx.txt $OUT/${NAME}_wgx$sfx.txt)"
  done
  echo "  load: $(uptime | sed 's/.*averages: //')"
done
