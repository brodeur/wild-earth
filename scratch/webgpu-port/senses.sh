#!/bin/bash
# senses.sh <module> [pose ...]: the senses' overlays (docs/webgpu-port.md, "The senses' overlays") against the WebGL client:
# the game in a body (load.sh: the coyote) with the module's own update run at the held pose (state.js prep({ senses })),
# the page (?<module>=1) on WebGPU and on its WebGL2 fallback, each frame with and without the module (__p.noSense /
# __wg.noSense); the page's senseCheck (every part's sums, uniforms and material state against the game's) is printed
# after each page, then compare.py on the frames and on the frames without it, treedelta.py on the module's change and sensedelta.py
# on the frames over the pixels it touches, with it and without it (the ground's own difference under an overlay that covers it).
# module: scent, sniff, forage, quarry, sight, carrion. OPT= the module's options in prep (state.js: '{phase:0.6}' for the
# sniff's wave, '{s:3}' ...). The trees, grass, the shrub field, the rocks and the animals are out of both; the sun's
# shadows on, cast by the terrain. GLQ='&date=2026-07-15' for July. NOTIME= (empty) also times (not while other lanes draw).
# PORT 8797 and CDP_PORT 9391 by default (this lane's server and Chrome), OUT in the lane's scratch folder.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
M=$1; shift
case $M in scent|sniff|forage|quarry|sight|carrion) ;; *) echo "senses.sh: module scent, sniff, forage, quarry, sight or carrion"; exit 1 ;; esac
export OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/lane-senses/cmp} NOTIME=${NOTIME-1} PORT=${PORT:-8797} CDP_PORT=${CDP_PORT:-9391}
# XQ='flipy=1 flipy=1&gl=1': more page loads after the two, each its own query (files _flipy1, _flipy1gl1); REUSE=1 runs only those,
# on the dump and game frames already in OUT (docs/webgpu-port.md, "The checking mode").
export PREP=${PREP:-"{shadows:true,senses:{$M:${OPT:-true}}}"} WQ=${WQ:-"trees=0&$M=1"}
# the animals channel left first (animals.sh), so the game is the host of its animals and runs their AI in the settle
export PRE=${PRE-"__we.anet && __we.anet.leave && __we.anet.leave()"}
export GLX="__p.noSense('$M')" WGX="__wg.noSense('$M')" WGX2="JSON.stringify(__wg.senseCheck)"
mkdir -p $OUT
PY="arch -arm64 ../../.venv/bin/python"
# a pose: tile, eye, x, z, yaw, name (the coyote's chase camera at eye level)
run() { n=${6}_$M; [ -z "$REUSE" ] && { ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; echo "game: $(grep -o "\"note\":\"[^\"]*\"" $OUT/${n}_state.json | tail -1)"; echo "check: $(head -c 1500 $OUT/${n}_wgx2.txt)"
  SKIPGL=1 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; echo "check (gl=1): $(head -c 1500 $OUT/${n}_wgx2_gl1.txt)"; }
  for q in $XQ; do SKIPGL=1 ./compare.sh $1 $2 $3 $4 $5 $n $q 2>&1 | grep -v "^applied"; echo "check ($q): $(head -c 1500 $OUT/${n}_wgx2_${q//[=&]/}.txt)"; done
  for r in "" _gl1 $(for q in $XQ; do printf ' _%s' "${q//[=&]/}"; done); do echo "page$r: frame | without the module; its change:"
    $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_no 2>&1 | tail -1
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt; $PY sensedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt; done; }
# home's start among the shrubs (the coyote: toyon and rose in winter), looking south and west; Lamar's start
P_home_eye="utm10n_680_4280 eye 4704 -5192 0 s_home_eye"; P_home_eyew="utm10n_680_4280 eye 4704 -5192 1.4 s_home_eyew"
P_lamar_eye="utm12n_557_4964 eye 5221 -4839 0 s_lamar_eye"
# home, three metres south of a toyon (the coyote's food shrub in winter, the near plants' nearest), facing it
P_home_shrub="utm10n_680_4280 eye 4520 -5279 0 s_home_shrub"
# home start facing south (birds, a rabbit and a coyote 40-70 m off at the settle)
P_home_south="utm10n_680_4280 eye 4704 -5192 3.14 s_home_south"
for k in ${@:-home_eye}; do v=P_$k; echo "== $M $k ${GLQ}"; run ${!v}; done
