#!/bin/bash
# trees.sh [pose ...]: the near tier of one species (TREE, default Douglas-fir) against the WebGL client at four poses
# (home_air home_eye lamar_air lamar_eye; lamar_far, 150 m up at 6000, -3000 looking west over the far forest; lamar_high, 150 m up over the stand, for the mid and far tiers and their casters, with
# HOUR=17 GLQ='&date=2026-07-15' for long shadows): the WebGL client, the page on WebGPU and on its WebGL2 fallback, each frame
# with and without the trees (NT), compare.py on the frames and treedelta.py on the trees' change. NOTIME= (empty) also
# times. AO=1 also reads back both renderers' contact-AO maps (treeao_gl.js, treeao_wg.js) and compares them (treeao.py).
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
TREE=${TREE:-pseudotsuga_menziesii}
export OUT=${OUT:-/private/tmp/cmp} TREES=1 NT=1 NOTIME=${NOTIME-1} PREP=${PREP:-"{shadows:true,trees:\"$TREE\"}"}
[ -n "$AO" ] && export GLX="$(cat treeao_gl.js)" WGX="$(cat treeao_wg.js)"
PY="arch -arm64 ../../.venv/bin/python"
run() { n=$6; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg.txt $OUT/$n 2>&1 | tail -1
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg_gl1.txt $OUT/${n}_fb 2>&1 | tail -1
  echo "trees' change, WebGPU | fallback:"; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_gl_nt.txt $OUT/${n}_wg.txt $OUT/${n}_wg_nt.txt; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_gl_nt.txt $OUT/${n}_wg_gl1.txt $OUT/${n}_wg_gl1_nt.txt
  [ -n "$AO" ] && { echo "AO map, WebGPU:"; $PY treeao.py $OUT/${n}_glx.txt $OUT/${n}_wgx.txt; }; }
P_home_air="utm10n_680_4280 air 5060 -5010 -0.92 t_home_air 30"; P_home_eye="utm10n_680_4280 eye 5125 -5040 0 t_home_eye"
P_lamar_far="utm12n_557_4964 air 6000 -3000 1.5708 t_lamar_far 150"; P_lamar_air="utm12n_557_4964 air 4050 -3950 0 t_lamar_air 40"; P_lamar_high="utm12n_557_4964 air 4050 -3950 0 t_lamar_high 150"; P_lamar_eye="utm12n_557_4964 eye 4054 -4028 0 t_lamar_eye"
for k in ${@:-home_air home_eye lamar_air lamar_eye}; do v=P_$k; echo "== $k"; run ${!v}; done
