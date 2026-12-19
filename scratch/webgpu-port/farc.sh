#!/bin/bash
# farc.sh [pose ...]: the far tier's shadow casters (shadows.js far proxies, gpu/impostors.js farCasterMaterial) against
# the WebGL client's: the near, mid and far tiers of TREE with every caster, the page on WebGPU and on its fallback. Per
# renderer: the frame, the trees' change (all three tiers and their casters), the far casters' own change (the frames
# with only the far casters taken out of the cascades, farcoff_gl.js / farcoff_wg.js) and the far tier's own change
# (faroff_*.js). PREP, WQ, HOUR, GLQ, OVR, OVRJS as for trees.sh.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
TREE=${TREE:-pseudotsuga_menziesii}
export OUT=${OUT:-/private/tmp/cmp} TREES=1 NT=1 NOTIME=${NOTIME-1}
export PREP=${PREP:-"{shadows:true,trees:\"$TREE\",mid:true,far:true,farCasters:true}"} WQ=${WQ:-"mid=draw&far=1"}
export GLX="$(cat farcoff_gl.js)" WGX="$(cat farcoff_wg.js)" GLX2="$(cat faroff_gl.js)" WGX2="$(cat faroff_wg.js)"
PY="arch -arm64 ../../.venv/bin/python"
eval "$(grep -o 'P_[a-z_]*="[^"]*"' trees.sh | tr '\n' ';')"
run() { n=$6; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg.txt $OUT/$n 2>&1 | tail -1
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg_gl1.txt $OUT/${n}_fb 2>&1 | tail -1
  echo "trees' change, WebGPU | fallback:"; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_gl_nt.txt $OUT/${n}_wg.txt $OUT/${n}_wg_nt.txt; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_gl_nt.txt $OUT/${n}_wg_gl1.txt $OUT/${n}_wg_gl1_nt.txt
  echo "far casters' change, WebGPU | fallback:"; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg.txt $OUT/${n}_wgx.txt; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg_gl1.txt $OUT/${n}_wgx_gl1.txt
  echo "far tier's change, WebGPU | fallback:"; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx2.txt $OUT/${n}_wg.txt $OUT/${n}_wgx2.txt; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx2.txt $OUT/${n}_wg_gl1.txt $OUT/${n}_wgx2_gl1.txt; }
for k in ${@:-lamar_far lamar_high}; do v=P_$k; echo "== $k"; run ${!v}; done
