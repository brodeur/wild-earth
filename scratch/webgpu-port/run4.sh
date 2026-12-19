#!/bin/bash
# run4.sh: compare.sh at the port's four poses, the WebGPU page as it was (?ugroup=object&dyn=1: three's default uniform
# groups, the fine mesh's attributes dynamic), as it is, and its WebGL2 fallback; then compare.py for each.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"; O=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/cmp}
P="arch -arm64 $HERE/../../.venv/bin/python"
for pose in "utm12n_557_4964 air lamar_air" "utm12n_557_4964 eye lamar_eye" "utm10n_680_4280 air home_air" "utm10n_680_4280 eye home_eye"; do
  set -- $pose; echo "== $3"
  SETTLE=${SETTLE:-25} ./compare.sh $1 $2 5000 -5000 0 $3 "ugroup=object&dyn=1" 2>&1 | grep -v nvm
  SKIPGL=1 ./compare.sh $1 $2 5000 -5000 0 $3 2>&1 | grep -v nvm
  SKIPGL=1 ./compare.sh $1 $2 5000 -5000 0 $3 gl=1 2>&1 | grep -v nvm
  $P compare.py $O/$3_gl.txt $O/$3_wg.txt $O/$3_new; $P compare.py $O/$3_wg_ugroupobjectdyn1.txt $O/$3_wg.txt $O/$3_oldnew; $P compare.py $O/$3_gl.txt $O/$3_wg_gl1.txt $O/$3_fb
done
