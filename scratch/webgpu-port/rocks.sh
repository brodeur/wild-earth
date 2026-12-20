#!/bin/bash
# rocks.sh [pose ...]: the rocks (module 8) against the WebGL client: the WebGL client, the page on WebGPU and on its WebGL2
# fallback, each frame with and without the rocks (noRocks: their casters go with them) and without their casters alone
# (noRockCasters), compare.py on the frames, the frames without the rocks and without their casters, and treedelta.py on the
# rocks' change and the casters' change. The page's rockCheck (every drawn mesh's records against the client's) is printed
# first (home_reye slate, home_geye granite, home_seye serpentinite; lamar volcanic). The trees, grass and the shrub field are out of both. GLQ='&date=2026-07-15' for July; NOTIME= (empty) also times.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
export OUT=${OUT:-/private/tmp/cmp} NOTIME=${NOTIME-1} PREP=${PREP:-'{shadows:true,rocks:true,rockCasters:true}'} WQ=${WQ:-'trees=0&rocks=1'}
export GLX='__p.noRocks()' WGX='__wg.noRocks()' WGX2='JSON.stringify(__wg.rockCheck)' GLX3='__p.noRockCasters()' WGX3='__wg.noRockCasters()'
PY="arch -arm64 ../../.venv/bin/python"
run() { n=$6; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2.txt; echo
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2_gl1.txt | head -c 600; echo
  for r in "" _gl1; do echo "page$r: frame | without the rocks | without their casters; the rocks' change | the casters' change:"
    $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_nr 2>&1 | tail -1
    $PY compare.py $OUT/${n}_glx3.txt $OUT/${n}_wgx3$r.txt $OUT/${n}${r}_nc 2>&1 | tail -1
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx3.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx3$r.txt; done; }
P_home_rair="utm10n_680_4280 air 8934 -976 0 r_home_air 30"; P_home_reye="utm10n_680_4280 eye 8934 -976 0 r_home_eye"
P_home_geye="utm10n_680_4280 eye 5210 -6095 0 r_home_geye"; P_home_seye="utm10n_680_4280 eye 526 -9790 0 r_home_seye"
P_lamar_rair="utm12n_557_4964 air 4910 -2177 0 r_lamar_air 40"; P_lamar_reye="utm12n_557_4964 eye 4910 -2177 0 r_lamar_eye"
for k in ${@:-home_reye}; do v=P_$k; echo "== $k"; run ${!v}; done
