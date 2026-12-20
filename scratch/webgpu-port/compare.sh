#!/bin/bash
# compare.sh <tile> <air|eye> <x> <z> <yaw> <name> [query for webgpu.html, e.g. gl=1]: the same held frame (terrain and
# sky only) from the WebGL client and from client/webgpu.html: captures, numbers (compare.py) and GPU times.
# HOUR= the hour (default 10); GLQ='&date=2026-07-15' more of the WebGL client's query; PREP='{shadows:true}' the sun shadows on, cast by the terrain alone.
# NT=1 also captures each frame without the trees (<name>_gl_nt, <name>_wg[_q]_nt: treedelta.py).
# GLX= / WGX= an expression evaluated after each renderer's capture, its value into <name>_glx.txt / <name>_wgx[_q].txt (GLX2 / WGX2 a second, 3 and 4 more).
# WQ= more of the page's query, kept out of the capture names (WQ=mid=casters).
# AGL= the height above ground for air (default 150). NOTIME=1 skips the timings (captures only).
# SHT=1 also times the frame with the shadows' update before it (wall_c0: cascade 0 as in play; wall_all: all three).
# PRE= an expression evaluated in the game before the settle (animals.sh).
# OVR='{"k":v}' sets terrain uniforms first (both renderers, through the state), to find where a difference comes from.
# Output: $OUT/<name>_{gl,wg}.txt (data URLs, in the scratchpad), the state JSON, and a line of JSON per renderer.
H="$(cd "$(dirname "$0")/../quick-wins/harness" && pwd)"; HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$H"
N=~/.nvm/versions/node/v24.13.0/bin/node; PORT=${PORT:-8784}
T=$1; V=$2; X=$3; Z=$4; Y=$5; NAME=$6; Q=$7; OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/cmp}; mkdir -p $OUT
wait_s() { perl -e "select(undef,undef,undef,$1)"; }
ev() { $N cdp.mjs eval "$1"; }
if [ "${SKIPGL:-0}" != 1 ]; then
  if [ "$V" = eye ]; then ./load.sh $T "$GLQ" >/dev/null; ev "__h.eye($X,$Z,$Y)" >/dev/null
  else
    $N cdp.mjs nav "http://127.0.0.1:$PORT/client/?skip=1&tile=$T&gpu=1$GLQ" >/dev/null
    for i in $(seq 1 60); do r=$(ev "!!(window.__we && __we.gpu && __we.gpu.stats().passes.main)"); [ "$r" = "true" ] && break; wait_s 3; done
    for f in h.js; do $N cdp.mjs evalf $f >/dev/null; done
    ev "__we.setHour(10); __h.air($X,$Z,${AGL:-150},$Y)" >/dev/null
  fi
  [ -n "$HOUR" ] && ev "__we.setHour($HOUR)" >/dev/null   # HOUR=17.5: a low sun (long shadows)
  [ -n "$PRE" ] && ev "$PRE" >/dev/null   # PRE=: an expression before the settle (animals.sh: leave the animals channel, so the page is the host)
  wait_s ${SETTLE:-25}
  $N cdp.mjs evalf "$HERE/state.js" >/dev/null
  PR=${PREP:-"{}"}; ev "__p.prep($PR)" >/dev/null; wait_s 0.5
  [ -n "$OVR" ] && ev "Object.entries($OVR).forEach(([k, v]) => __we.terrain.uniforms[k].value = v)" >/dev/null   # OVR='{"detailOn":0}': a diagnostic override, carried by the state
  [ -n "$OVRJS" ] && ev "$OVRJS" >/dev/null   # OVRJS='__we.terrain.uniforms.wxGround.value.set(0, 0.26, 0)': any expression before the dump
  $N cdp.mjs evalo $OUT/${NAME}_state.json "__p.dump().then(JSON.stringify)" >/dev/null
  $N cdp.mjs evalo $OUT/${NAME}_gl.txt "__p.capture()" >/dev/null
  [ -n "$GLX" ] && $N cdp.mjs evalo $OUT/${NAME}_glx.txt "$GLX" >/dev/null
  [ -n "$GLX2" ] && $N cdp.mjs evalo $OUT/${NAME}_glx2.txt "$GLX2" >/dev/null
  [ -n "$GLX3" ] && $N cdp.mjs evalo $OUT/${NAME}_glx3.txt "$GLX3" >/dev/null
  [ -n "$GLX4" ] && $N cdp.mjs evalo $OUT/${NAME}_glx4.txt "$GLX4" >/dev/null
  [ -n "$NT" ] && $N cdp.mjs evalo $OUT/${NAME}_gl_nt.txt "__p.noTrees()" >/dev/null
  [ -z "$NOTIME" ] && echo "{\"r\":\"webgl\",\"info\":$(ev 'JSON.stringify(__p.info())'),\"bench\":$(ev '__p.bench({k:8,rounds:15}).then(JSON.stringify)'),\"wall\":$(ev '__p.wall().then(JSON.stringify)'),\"cpu\":$(ev '__p.cpu().then(JSON.stringify)')$([ -n "$SHT" ] && echo ",\"wall_c0\":$(ev "__p.wall({sh:'c0'}).then(JSON.stringify)"),\"wall_all\":$(ev "__p.wall({sh:'all'}).then(JSON.stringify)")")}"
fi
# the client's date (GLQ's date=) to the page too: the trees' season (colour, leaf-on) is the page's own, from its date
DQ=$(printf '%s' "$GLQ" | grep -o 'date=[^&]*')
$N cdp.mjs nav "http://127.0.0.1:$PORT/client/${PAGE:-webgpu.html}?tile=$T&$Q${WQ:+&$WQ}${DQ:+&$DQ}" >/dev/null
for i in $(seq 1 90); do r=$(ev "window.__wgReady ? 'ready' : window.__wgError ? 'ERR' : 'no'"); [ "$r" != no ] && break; wait_s 2; done
[ "$r" = ERR ] && { ev "__wgError"; exit 1; }
wait_s 3
{ printf '__wg.applyState('; cat $OUT/${NAME}_state.json; printf ')'; } > $OUT/apply.js
$N cdp.mjs evalf $OUT/apply.js; wait_s 1; [ -n "$TREES" ] && ev "JSON.stringify(__wg.treeCheck)"
$N cdp.mjs evalo $OUT/${NAME}_wg$( [ -n "$Q" ] && echo "_${Q//[=&]/}").txt "__wg.capture()" >/dev/null
[ -n "$WGX" ] && $N cdp.mjs evalo $OUT/${NAME}_wgx$( [ -n "$Q" ] && echo "_${Q//[=&]/}").txt "$WGX" >/dev/null
[ -n "$WGX2" ] && $N cdp.mjs evalo $OUT/${NAME}_wgx2$( [ -n "$Q" ] && echo "_${Q//[=&]/}").txt "$WGX2" >/dev/null
[ -n "$WGX3" ] && $N cdp.mjs evalo $OUT/${NAME}_wgx3$( [ -n "$Q" ] && echo "_${Q//[=&]/}").txt "$WGX3" >/dev/null
[ -n "$WGX4" ] && $N cdp.mjs evalo $OUT/${NAME}_wgx4$( [ -n "$Q" ] && echo "_${Q//[=&]/}").txt "$WGX4" >/dev/null
[ -n "$NT" ] && $N cdp.mjs evalo $OUT/${NAME}_wg$( [ -n "$Q" ] && echo "_${Q//[=&]/}")_nt.txt "__wg.noTrees()" >/dev/null
[ -z "$NOTIME" ] && echo "{\"r\":\"$(ev '__wg.backend')$( [ -n "$Q" ] && echo " $Q")\",\"bench\":$(ev '__wg.bench({k:8,rounds:15}).then(JSON.stringify)'),\"wall\":$(ev '__wg.wall().then(JSON.stringify)'),\"cpu\":$(ev '__wg.cpu().then(JSON.stringify)'),\"span\":$(ev '__wg.span().then(JSON.stringify)')$([ -n "$SHT" ] && echo ",\"wall_c0\":$(ev "__wg.wall({sh:'c0'}).then(JSON.stringify)"),\"wall_all\":$(ev "__wg.wall({sh:'all'}).then(JSON.stringify)"),\"span_all\":$(ev "__wg.span({sh:'all'}).then(JSON.stringify)")")}"
echo "{\"load\":\"$(uptime | sed 's/.*averages: //')\"}"
