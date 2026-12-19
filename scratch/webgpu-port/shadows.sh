#!/bin/bash
# shadows.sh <tile> <air|eye> <name>: the sun shadows checked against the WebGL client at one pose (summer 17:00, the haze
# thinned so the ground shows: GLQ, HOUR, OVR below), the terrain and five test towers casting (state.js prep): the frame
# with shadows and without from each of the three renderers, the change the shadows make in each compared
# (shdelta.py), the frames compared as compare.py does, and the times with the shadows' passes (SHT).
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"; O=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/cmp}
P="arch -arm64 $HERE/../../.venv/bin/python"; T=$1; V=$2; NM=$3
export GLQ=${GLQ:-'&date=2026-07-15'} HOUR=${HOUR:-17} OVR=${OVR:-'{"hazeDensity":0.0001}'}
for mode in ns sh; do
  [ $mode = sh ] && export PREP='{shadows:true,towers:true}' SHT=1 || export PREP='{}' SHT=
  ./compare.sh $T $V 5000 -5000 0 ${mode}_$NM 2>&1 | grep -v nvm | sed 's/"samples":\[[^]]*\],//g'
  SKIPGL=1 ./compare.sh $T $V 5000 -5000 0 ${mode}_$NM gl=1 2>&1 | grep -v nvm | sed 's/"samples":\[[^]]*\],//g'
done
echo "frame with shadows, WebGPU | fallback:"; $P compare.py $O/sh_${NM}_gl.txt $O/sh_${NM}_wg.txt $O/sh_${NM}; $P compare.py $O/sh_${NM}_gl.txt $O/sh_${NM}_wg_gl1.txt $O/sh_${NM}_fb
echo "the shadows' change, WebGPU | fallback:"; $P "$HERE/shdelta.py" $O/sh_${NM}_gl.txt $O/ns_${NM}_gl.txt $O/sh_${NM}_wg.txt $O/ns_${NM}_wg.txt; $P "$HERE/shdelta.py" $O/sh_${NM}_gl.txt $O/ns_${NM}_gl.txt $O/sh_${NM}_wg_gl1.txt $O/ns_${NM}_wg_gl1.txt
