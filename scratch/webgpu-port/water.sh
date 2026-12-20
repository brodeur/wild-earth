#!/bin/bash
# water.sh [pose ...]: the water (module 9) against the WebGL client: the WebGL client, the page on WebGPU and on its WebGL2
# fallback, each frame with and without the water (noWater) and without the part under test (noWaterPart), compare.py on
# the frames and the frames without the water, and treedelta.py on the water's change and the part's. The page's
# waterCheck (every mesh's records and uniforms against the client's, the season, the drawn meshes) is printed first.
# PART=ponds (the ponds and their dry pans only, on both sides), streams (ponds and streams with their beds), all (the
# falls too; the default). The trees, grass, shrubs and rocks are out of both (ROCKS=1 puts the rocks in both, without
# their casters). GLQ='&date=2026-07-15' for July; NOTIME= (empty) also times.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
PART=${PART:-all}
case $PART in
  ponds) WP='{ponds:true,streams:false,falls:false}'; WW='water=1&streams=0&falls=0'; PP=ponds;;
  streams) WP='{falls:false}'; WW='water=1&falls=0'; PP=streams;;
  *) WP='true'; WW='water=1'; PP=falls;;
esac
RK=; RQ=; [ -n "$ROCKS" ] && { RK=',rocks:true'; RQ='&rocks=1&rkc=0'; }
export OUT=${OUT:-/private/tmp/cmp} NOTIME=${NOTIME-1} PREP=${PREP:-"{shadows:true,water:$WP$RK}"} WQ=${WQ:-"trees=0&$WW$RQ"}
export GLX='__p.noWater()' WGX='__wg.noWater()' WGX2='JSON.stringify(__wg.waterCheck)' GLX3="__p.noWaterPart('$PP')" WGX3="__wg.noWaterPart('$PP')"
PY="arch -arm64 ../../.venv/bin/python"
run() { n=$6; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2.txt; echo
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2_gl1.txt | head -c 300; echo
  for r in "" _gl1; do echo "page$r: frame | without the water | without the part ($PP); the water's change | the part's change:"
    $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_nw 2>&1 | tail -1
    $PY compare.py $OUT/${n}_glx3.txt $OUT/${n}_wgx3$r.txt $OUT/${n}${r}_np 2>&1 | tail -1
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx3.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx3$r.txt; done; }
P_home_wair="utm10n_680_4280 air 5800 -6090 0.805 w_home_air 80"; P_home_weye="utm10n_680_4280 eye 5736.3 -6156.6 0.805 w_home_eye"
P_lamar_wair="utm12n_557_4964 air 2650 -6540 1.51 w_lamar_air 60"; P_lamar_weye="utm12n_557_4964 eye 2550.6 -6528.5 1.51 w_lamar_eye"
P_lamar_reye="utm12n_557_4964 eye 2235 -6485 0 w_lamar_rocks"
# the perennial fall at (3348.2, n 1535.9), 15 m, seen from downstream looking up at it
P_lamar_fair="utm12n_557_4964 air 3406.1 -1585.2 2.28 w_lamar_fall_air 15"; P_lamar_feye="utm12n_557_4964 eye 3375.6 -1559.3 2.28 w_lamar_fall_eye"
for k in ${@:-home_wair home_weye lamar_wair lamar_weye}; do v=P_$k; echo "== $k"; run ${!v}; done
