#!/bin/bash
# spirit.sh [pose ...]: the spirit's view (spirit.js) against the WebGL client: the WebGL client's held frame drawn through
# its own SpiritLook.render (state.js prep({ spirit })), the page (?spirit=1) on WebGPU and on its WebGL2 fallback, each
# frame with and without the spirit's passes (noSpirit: the world's pass alone, the look's light kept) and, with the post
# pass, without it alone; compare.py on the frames and on the frames without, treedelta.py on the spirit's change and the
# post pass's. The page's spiritCheck (uniforms, records, the core texture, what is drawn) is printed first.
# PART=mats: the post quad hidden on both sides (part 1); all (the default): with the post pass (part 2).
# Trees, grass, shrubs, rocks, water and animals are out of both (ANIMALS=1 puts the animals' ported paths in both: their
# playable species are redrawn on layer 1). GLQ='&date=2026-07-15' for July. TIME=1 also times the frame with and
# without the spirit's passes on both (wall; span on WebGPU): indicative only, with other lanes on the GPU.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
case ${PART:-all} in mats) SP='{post:false}';; *) SP='true';; esac
AN=; AQ=; [ -n "$ANIMALS" ] && { AN=',animals:true'; AQ='&animals=1'; }
export OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/spirit/cmp} NOTIME=${NOTIME-1} PORT=${PORT:-8792}
export PREP=${PREP:-"{shadows:true,spirit:$SP$AN}"} WQ=${WQ:-"trees=0&spirit=1$AQ"}
[ -n "$ANIMALS" ] && export PRE=${PRE:-"__we.anet && __we.anet.leave && __we.anet.leave()"}
export GLX='__p.noSpirit()' WGX='__wg.noSpirit()' WGX2='JSON.stringify(__wg.spiritCheck)'
NOPOST='(() => { const q = SP.view.post.scene.children[0], v = q.visible; q.visible = false; const r = CAP; q.visible = v; return r; })()'
GN=${NOPOST//SP/__we.spirit}; WN=${NOPOST//SP/__wg.spirit}; export GLX3=${GN//CAP/__p.capture()} WGX3=${WN//CAP/__wg.capture()}
if [ -n "$TIME" ]; then
  export GLX4='(async () => JSON.stringify({ spirit: await __p.wallSpirit(), none: await __p.wall() }))()'
  export WGX4='(async () => { const P = __wg.spiritPort, o = {}; o.spirit = await __wg.wall(); P.on = false; o.none = await __wg.wall(); P.on = true; if (__wg.backend === "WebGPU") { o.spanSpirit = await __wg.span(); P.on = false; o.spanNone = await __wg.span(); P.on = true; } return JSON.stringify(o); })()'
fi
PY="arch -arm64 ../../.venv/bin/python"
run() { n=$6; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2.txt; echo
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; head -c 400 $OUT/${n}_wgx2_gl1.txt; echo
  [ -n "$TIME" ] && { echo "times (game, page, fallback):"; cat $OUT/${n}_glx4.txt; echo; cat $OUT/${n}_wgx4.txt; echo; cat $OUT/${n}_wgx4_gl1.txt; echo; uptime; }
  for r in "" _gl1; do echo "page$r: frame | without the spirit's passes | without the post pass; the spirit's change | the post pass's change:"
    $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_ns 2>&1 | tail -1
    $PY compare.py $OUT/${n}_glx3.txt $OUT/${n}_wgx3$r.txt $OUT/${n}${r}_np 2>&1 | tail -1
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx3.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx3$r.txt; done; }
# Poses (air: the spirit's view, hovering, the wisp ahead of the chase camera): Lamar over the winter herds (hundreds of
# souls' glows and columns), Lamar over the river, home over the pond and creek, home over the slate outcrop
P_lamar_sair="utm12n_557_4964 air 2538 -7700 0 s_lamar_herd 40"; P_lamar_rair="utm12n_557_4964 air 2650 -6540 1.51 s_lamar_river 60"
P_home_sair="utm10n_680_4280 air 5800 -6090 0.805 s_home_pond 60"; P_home_rair="utm10n_680_4280 air 8934 -976 0 s_home_slate 30"
for k in ${@:-lamar_sair home_sair}; do v=P_$k; echo "== $k"; run ${!v}; done
