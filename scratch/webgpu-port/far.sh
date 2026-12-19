#!/bin/bash
# far.sh [pose ...]: the far tier (impostors) of one species against the WebGL client at trees.sh's poses: the near, mid and
# far tiers of TREE with their casters (FARC=1 the far casters too), the page on WebGPU and on its WebGL2 fallback. Per
# renderer: the frame (compare.py), the trees' change (all three tiers: treedelta.py on the frames without the trees), and
# the far tier's own change (the frames with only the far sectors hidden, faroff_gl.js / faroff_wg.js), and the hand-over
# band (banddelta.py: the pixels both the far tier and the mid canopies change, midoff_gl.js / midoff_wg.js).
# PREP, WQ, HOUR, GLQ, OVR, OVRJS as for trees.sh.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
TREE=${TREE:-pseudotsuga_menziesii}
export OUT=${OUT:-/private/tmp/cmp} TREES=1 NT=1 NOTIME=${NOTIME-1}
export PREP=${PREP:-"{shadows:true,trees:\"$TREE\",mid:true,far:true$([ -n "$FARC" ] && echo ',farCasters:true')}"} WQ=${WQ:-"mid=draw&far=1$([ -z "$FARC" ] && echo '&farc=0')"}
export GLX="$(cat faroff_gl.js)" WGX="$(cat faroff_wg.js)" GLX2="$(cat midoff_gl.js)" WGX2="$(cat midoff_wg.js)"
PY="arch -arm64 ../../.venv/bin/python"
eval "$(grep -o 'P_[a-z_]*="[^"]*"' trees.sh | tr '\n' ';')"
run() { n=$6; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg.txt $OUT/$n 2>&1 | tail -1
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg_gl1.txt $OUT/${n}_fb 2>&1 | tail -1
  echo "trees' change, WebGPU | fallback:"; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_gl_nt.txt $OUT/${n}_wg.txt $OUT/${n}_wg_nt.txt; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_gl_nt.txt $OUT/${n}_wg_gl1.txt $OUT/${n}_wg_gl1_nt.txt
  echo "far tier's change, WebGPU | fallback:"; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg.txt $OUT/${n}_wgx.txt; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg_gl1.txt $OUT/${n}_wgx_gl1.txt
  echo "hand-over band (pixels both the mid canopies and the far tier change), WebGPU | fallback:"; $PY banddelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_glx2.txt $OUT/${n}_wg.txt $OUT/${n}_wgx.txt $OUT/${n}_wgx2.txt; $PY banddelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_glx2.txt $OUT/${n}_wg_gl1.txt $OUT/${n}_wgx_gl1.txt $OUT/${n}_wgx2_gl1.txt
  $PY farcrop.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg.txt $OUT/${n}_wgx.txt $OUT/${n}_farcrop.png 240; }
for k in ${@:-lamar_high lamar_air home_air}; do v=P_$k; echo "== $k"; run ${!v}; done
