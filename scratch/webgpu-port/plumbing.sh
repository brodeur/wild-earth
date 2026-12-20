#!/bin/bash
# plumbing.sh <piece> [args]: the switch's plumbing on the port page (docs/webgpu-port.md, "The switch's plumbing").
#   trails [pose ...]  part a: the herds' trails kept in the game (prep({ trails: true })) and written on the page by its
#                      writer (?trails=1) or not (trails=0), on WebGPU and on the fallback; compare.py on the frames and on
#                      the frames without the animals, and the page's trailCheck. Poses as animals.sh's (default lamar_eye;
#                      run July with GLQ='&date=2026-07-15').
#   page <query>       one load of the page with <query> (the other pieces: release, timer, loss, upload), then EXPR=
#                      evaluated and printed (after the page is ready).
# Exports PORT (the viewer, default 8798) and CDP_PORT (the harness Chrome, default 9392): set them for your own lane.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
export PORT=${PORT:-8798} CDP_PORT=${CDP_PORT:-9392} OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/plumb}
mkdir -p "$OUT"
N=~/.nvm/versions/node/v24.13.0/bin/node; C="$HERE/../quick-wins/harness/cdp.mjs"; PY="arch -arm64 ../../.venv/bin/python"
wait_s() { perl -e "select(undef,undef,undef,$1)"; }
piece=$1; shift
case "$piece" in
trails)
  KINDS=${KINDS:-"['skin','planar','rig','part','planarPart']"}
  export NOTIME=${NOTIME-1} PREP=${PREP:-"{shadows:true,trails:true,animals:{kinds:$KINDS}}"} WQ=${WQ:-"trees=0&animals=1"}
  export GLX='__p.noAnimals()' WGX='__wg.noAnimals()' WGX2='JSON.stringify(__wg.trailCheck)' WGX3='JSON.stringify(__wg.animalCheck)'
  EYEPRE="__we.anet && __we.anet.leave && __we.anet.leave(); __we.animals.setObserver('corvus_corax')"
  # trails worn first (a few minutes of a herd's walking stand in for the hours the game needs): the field's own write
  # (HerdFields.walk) every 5 m along the 80 m behind each animal on the ground, 10-82 units a cell; the game paints them
  # in its next paints (TRAIL_PAINT_S) during the settle. SEED= (empty) leaves the field as the game has it
  SEED=${SEED-"(() => { const A = __we.animals, F = A.fields, H = __we.tile.heights; let n = 0; for (const a of A.list) { if (!a || a.y < H.atXZ(a.x, a.z) - 0.05 || a.y > H.atXZ(a.x, a.z) + 1) continue; const c = Math.cos(a.yaw || 0), s = Math.sin(a.yaw || 0); for (let j = 0; j < 16; j++) { F.walk(a.x - s * 5 * j, -(a.z - c * 5 * j), 10 + (j % 7) * 12); n++; } } return n; })()"}
  P_lamar_eye="utm12n_557_4964 eye 2468 -7822 0 p_lamar_eye"; C_lamar_eye="'lod',7,1.2"
  P_lamar_jeye="utm12n_557_4964 eye 6141 -3000 0 p_lamar_jeye"; C_lamar_jeye="'lod',7,1.2"
  for k in ${@:-lamar_eye}; do v=P_$k; c=C_$k; set -- ${!v}; n=$6; echo "== $k"
    PRE="$EYEPRE${SEED:+; $SEED}" SETTLE=${SETTLE:-6} OVRJS="__p.closeTo(${!c})" ./compare.sh $1 $2 $3 $4 $5 $n trails=1 2>&1 | grep -v "^applied"
    echo "trailCheck: $(cat $OUT/${n}_wgx2_trails1.txt)"; head -c 400 $OUT/${n}_wgx3_trails1.txt; echo
    for q in trails=0 gl=1\&trails=1 gl=1\&trails=0; do SKIPGL=1 ./compare.sh $1 $2 $3 $4 $5 $n "$q" 2>&1 | grep -v "^applied"; done
    echo "trailCheck (fallback): $(cat $OUT/${n}_wgx2_gl1trails1.txt)"
    for r in _trails1 _trails0 _gl1trails1 _gl1trails0; do echo "page$r: frame | without the animals:"
      $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_na 2>&1 | tail -1; done
  done ;;
page)
  Q=$1; $N "$C" nav "http://127.0.0.1:$PORT/client/webgpu.html?$Q" >/dev/null
  for i in $(seq 1 120); do r=$($N "$C" eval "window.__wgReady ? 'ready' : window.__wgError ? 'ERR' : 'no'"); [ "$r" != no ] && break; wait_s 1; done
  [ "$r" = ERR ] && { $N "$C" eval "__wgError"; exit 1; }
  echo "ready after ~${i} s"; [ -n "$EXPR" ] && $N "$C" eval "$EXPR" ;;
*) echo "plumbing.sh trails|page ..."; exit 1 ;;
esac
echo "{\"load\":\"$(uptime | sed 's/.*averages: //')\"}"
