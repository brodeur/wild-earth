#!/bin/bash
# shrubs.sh [pose ...]: the shrub field (module 6) against the WebGL client at the trees' poses (trees.sh) plus home_chap
# (the chaparral filling the frame): the WebGL client, the page on WebGPU and on its WebGL2 fallback, each frame with and
# without the field (noShrubs), with the twig shrubs as domes (noTwigs: step 1's frame) and without the field's casters and
# contact AO (noShrubCasters), compare.py on the frames, the frames without the field and the dome frames, and treedelta.py
# on the field's change, the twig shrubs' change (against the domes) and the casters' change.
# The trees are out of both (PREP below); GLQ='&date=2026-07-15' for July; NOTIME= (empty) also times.
# PREP='{shadows:true,shrubs:true}' and WQ='trees=0&shrubs=1&shc=0' leave the casters out of both, as step 1's checks did;
# PREP='{shadows:true,shrubs:true,twigs:false}' and WQ='trees=0&shrubs=1&twigs=0&shc=0' are step 1's runs as they were.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
export OUT=${OUT:-/private/tmp/cmp} NOTIME=${NOTIME-1} PREP=${PREP:-'{shadows:true,shrubs:true,shrubCasters:true}'} WQ=${WQ:-'trees=0&shrubs=1'}
export GLX='__p.noShrubs()' WGX='__wg.noShrubs()' WGX2='JSON.stringify({ shrubs: __wg.shrubCheck, twigs: __wg.twigCheck })'
export GLX3='__p.noTwigs()' WGX3='__wg.noTwigs()' GLX4='__p.noShrubCasters()' WGX4='__wg.noShrubCasters()'
PY="arch -arm64 ../../.venv/bin/python"
run() { n=$6; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2.txt; echo
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2_gl1.txt; echo
  for r in "" _gl1; do echo "page$r: frame | without the field | twigs as domes | without the casters; the field's change | the twigs' change | the casters' change:"
    $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_ns 2>&1 | tail -1
    $PY compare.py $OUT/${n}_glx3.txt $OUT/${n}_wgx3$r.txt $OUT/${n}${r}_dome 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx4.txt $OUT/${n}_wgx4$r.txt $OUT/${n}${r}_nc 2>&1 | tail -1
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx3.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx3$r.txt
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx4.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx4$r.txt; done; }
P_home_air="utm10n_680_4280 air 5060 -5010 -0.92 s_home_air 30"; P_home_eye="utm10n_680_4280 eye 5125 -5040 0 s_home_eye"; P_home_chap="utm10n_680_4280 air 5125 -5040 0 s_home_chap 6"
P_home_dense="utm10n_680_4280 air 5150 -5312 0 s_home_dense 3"
P_lamar_air="utm12n_557_4964 air 4050 -3950 0 s_lamar_air 40"; P_lamar_high="utm12n_557_4964 air 4050 -3950 0 s_lamar_high 150"; P_lamar_eye="utm12n_557_4964 eye 4054 -4028 0 s_lamar_eye"
for k in ${@:-home_eye}; do v=P_$k; echo "== $k"; run ${!v}; done
