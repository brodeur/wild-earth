#!/bin/bash
# micro.sh <tile> <name>: the micro patch checked against the WebGL client's at a coyote's eye (the default eye pose):
# the frame with the patch on (state.js prep({ micro: true })) and off, from each renderer; frames compared
# (compare.py), the patch's own change compared (shdelta.py), and its time.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"; O=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/cmp}
P="arch -arm64 $HERE/../../.venv/bin/python"; T=$1; NM=$2
for mode in off on; do
  [ $mode = on ] && export PREP='{micro:true}' || export PREP='{}'
  ./compare.sh $T eye 5000 -5000 0 ${mode}_$NM 2>&1 | grep -v nvm | sed 's/"samples":\[[^]]*\],//g'
  SKIPGL=1 ./compare.sh $T eye 5000 -5000 0 ${mode}_$NM gl=1 2>&1 | grep -v nvm | sed 's/"samples":\[[^]]*\],//g'
done
echo "frame with the patch, WebGPU | fallback; without, WebGPU:"
$P compare.py $O/on_${NM}_gl.txt $O/on_${NM}_wg.txt $O/on_${NM}; $P compare.py $O/on_${NM}_gl.txt $O/on_${NM}_wg_gl1.txt $O/on_${NM}_fb; $P compare.py $O/off_${NM}_gl.txt $O/off_${NM}_wg.txt $O/off_${NM}
echo "the patch's change, WebGPU | fallback:"
$P "$HERE/shdelta.py" $O/on_${NM}_gl.txt $O/off_${NM}_gl.txt $O/on_${NM}_wg.txt $O/off_${NM}_wg.txt; $P "$HERE/shdelta.py" $O/on_${NM}_gl.txt $O/off_${NM}_gl.txt $O/on_${NM}_wg_gl1.txt $O/off_${NM}_wg_gl1.txt
