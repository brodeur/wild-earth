#!/bin/bash
# weather.sh [pose ...]: the weather's rain and snow (weather.js Precip) against the WebGL client: the game's held frame
# with its Precip in the held scene (state.js prep({ weather })), the page (?weather=1) on WebGPU and on its WebGL2
# fallback, each frame with and without the rain or snow (noWeather); compare.py on the frames and on the frames
# without, treedelta.py on the weather's change. The page's weatherCheck (uniforms, records: seeds, draw range, the
# client's material) is printed first.
# WX=rain (the default) or snow: forced through the client's own Precip.update with the day's wind and light (the live
# weather changes between loads; everything compared comes from the one dump). WX=day: the day's own, as it is.
# RATE= mm/h of rain or cm/h of snow (default the forcePrecip's: 3, 1). Trees, grass, shrubs, rocks, water and animals
# are out of both; the terrain casts the sun's shadows. GLQ='&date=2026-07-15' for July.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
WX=${WX:-rain}; case $WX in day) WP='true';; *) WP="{force:'$WX'${RATE:+,rate:$RATE}}";; esac
export OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/weather/cmp} NOTIME=${NOTIME-1} PORT=${PORT:-8797}
export PREP=${PREP:-"{shadows:true,weather:$WP}"} WQ=${WQ:-"trees=0&weather=1"} SETTLE=${SETTLE:-20}
export GLX='__p.noWeather()' WGX='__wg.noWeather()' WGX2='JSON.stringify(__wg.weatherCheck)'
mkdir -p $OUT
PY="arch -arm64 ../../.venv/bin/python"
run() { n=${6}_$WX; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2.txt; echo
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2_gl1.txt; echo
  for r in "" _gl1; do echo "page$r: frame | without the weather; the weather's change:"
    $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_nw 2>&1 | tail -1
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt; done; }
# Poses: eye level (the observer a coyote, 1.2 m) and from the air (the spirit's height over the ground)
P_home_eye="utm10n_680_4280 eye 5800 -6090 0.805 w_home_eye"; P_home_air="utm10n_680_4280 air 5800 -6090 0.805 w_home_air 40"
P_lamar_eye="utm12n_557_4964 eye 2468 -7822 0 w_lamar_eye"; P_lamar_air="utm12n_557_4964 air 2538 -7700 0 w_lamar_air 40"
for k in ${@:-home_eye home_air}; do v=P_$k; echo "== $k ($WX)"; run ${!v}; done
