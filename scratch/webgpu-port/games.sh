#!/bin/bash
# games.sh <module> [pose ...]: the games' overlays (docs/webgpu-port.md, "The games' overlays") against the WebGL client:
# the game in a body (load.sh: the coyote) with the module driven by its own code to a state at the held pose (state.js
# prep({ games })), the page (?<module>=1) on WebGPU and on its WebGL2 fallback, each frame with and without the module
# (__p.noGame / __wg.noGame); the page's gameCheck (every part's sums, uniforms and material state against the game's; the
# dig's regions too) is printed after each page, then compare.py on the frames and on the frames without it, treedelta.py
# on the module's change and sensedelta.py on the frames over the pixels it touches, with it and without it.
# module: dig, acorns, roads, first, highlights (sight's highlighted bodies), carcass (the carcass's body). OPT= the module's options in prep (state.js: the dig's '{xray:true}', its tunnel's
# d, s, n, step, depth). The trees, grass, the shrub field, the rocks and the animals are out of both; the sun's shadows
# on, cast by the terrain. GLQ='&date=2026-10-15' the game's date. NOTIME= (empty) also times (not while other lanes draw).
# PORT 8797 and CDP_PORT 9391 by default (this lane's server and Chrome), OUT in the lane's scratch folder.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
M=$1; shift
case $M in dig|acorns|roads|first|highlights|carcass) ;; *) echo "games.sh: module dig, acorns, roads, first, highlights or carcass"; exit 1 ;; esac
export OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/lane-games/cmp} NOTIME=${NOTIME-1} PORT=${PORT:-8797} CDP_PORT=${CDP_PORT:-9391}
# XQ='flipy=1 flipy=1&gl=1': more page loads after the two, each its own query (files _flipy1, _flipy1gl1); REUSE=1 runs only those,
# on the dump and game frames already in OUT (docs/webgpu-port.md, "The checking mode").
# the dig with the micro patch on (the game's own ground: Carve meshes a mouth's patch against the drawn ground, and turned
# off after, the terrain under the lip moves by millimetres and wins or loses it otherwise than in play)
MICRO=; [ $M = dig ] && MICRO=micro:true,
export PREP=${PREP:-"{shadows:true,$MICRO games:{$M:${OPT:-true}}}"} WQ=${WQ:-"trees=0&$M=1"}
export GLX="__p.noGame('$M')" WGX="__wg.noGame('$M')" WGX2="JSON.stringify(__wg.gameCheck)"
# sight's highlighted bodies: the animals held (the skinned and rigged kinds) and the senses' sight run at the pose, the
# animals channel left first so the game runs their AI; the page with ?animals=1&sight=1
if [ $M = highlights ]; then export PREP="{shadows:true,animals:{kinds:['skin','planar','rig','part','planarPart']},senses:{sight:true},games:{highlights:true}}" WQ="trees=0&animals=1&sight=1&highlights=1"
  export PRE=${PRE-"__we.anet && __we.anet.leave && __we.anet.leave()"}; fi
# the carcass's body: no overlay of its own (the dead body is an instance of its species' mesh, the animals' DECAY_* path);
# before the settle the nearest deer is killed by the client's own kill (by a stand-in killer, { code: 'harness' }), and
# 5 s on the client's carrion clock is moved AGE h (default 10) by its own debugging hook (Carrion.age: the record is the
# shared world's, so its own fields do not hold); the settle runs the fall and the client's Carrion sets the body's decay;
# the animals are held as animals.sh holds them and the camera put 5 m off the body (P.closeToDead). The change is the
# animals' (noAnimals); animalCheck in the record.
if [ $M = carcass ]; then export PREP="{shadows:true,animals:{kinds:['skin','planar','rig','part','planarPart']}}" WQ="trees=0&animals=1"
  export GLX='__p.noAnimals()' WGX='__wg.noAnimals()' WGX2='JSON.stringify(__wg.animalCheck)' OVRJS=${OVRJS:-"__p.closeToDead(5,1.0)"}
  export PRE="__we.anet && __we.anet.leave && __we.anet.leave(); (() => { const A = __we.animals, c = __we.camera, C = A.scav;
    const a = A.list.filter(a => !a.dead && !a.gone && a.sp !== undefined && /deer/.test(A.speciesList()[a.sp].one)).sort((p, q) => Math.hypot(p.x - c.position.x, p.z - c.position.z) - Math.hypot(q.x - c.position.x, q.z - c.position.z))[0];
    if (!a || !A.kill(a, { code: 'harness' })) return 'no kill'; setTimeout(() => C && C.age(${AGE:-10}), 5000); return 'killed'; })()"; fi
mkdir -p $OUT
PY="arch -arm64 ../../.venv/bin/python"
# a pose: tile, eye, x, z, yaw, name (the coyote's chase camera at eye level); SUF= a suffix for the names (another OPT)
run() { n=${6}_$M$SUF; [ -z "$REUSE" ] && { ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; echo "game: $(grep -o "\"note\":\"[^\"]*\"" $OUT/${n}_state.json | tail -1)"; echo "check: $(head -c 2500 $OUT/${n}_wgx2.txt)"
  SKIPGL=1 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; echo "check (gl=1): $(head -c 2500 $OUT/${n}_wgx2_gl1.txt)"; }
  for q in $XQ; do SKIPGL=1 ./compare.sh $1 $2 $3 $4 $5 $n $q 2>&1 | grep -v "^applied"; echo "check ($q): $(head -c 2500 $OUT/${n}_wgx2_${q//[=&]/}.txt)"; done
  for r in "" _gl1 $(for q in $XQ; do printf ' _%s' "${q//[=&]/}"; done); do echo "page$r: frame | without the module; its change:"
    $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_no 2>&1 | tail -1
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt; $PY sensedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt; done; }
# home's start (the coyote's chase camera), looking north and south; Lamar's start
P_home_eye="utm10n_680_4280 eye 4704 -5192 0 g_home_eye"; P_home_south="utm10n_680_4280 eye 4704 -5192 3.14 g_home_south"
P_lamar_eye="utm12n_557_4964 eye 5221 -4839 0 g_lamar_eye"
# home from 150 m (AGL=), looking north (the ghost roads read from the air)
P_home_air="utm10n_680_4280 air 4704 -5192 0 g_home_air"
for k in ${@:-home_eye}; do v=P_$k; echo "== $M $k ${OPT} ${GLQ}"; run ${!v}; done
