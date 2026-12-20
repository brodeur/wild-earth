#!/bin/bash
# grass.sh [pose ...]: grass (module 7) against the WebGL client: the WebGL client, the page on WebGPU and on its WebGL2
# fallback, each frame with and without the part checked (PART: shells, the default, cards, part 4, blades, part 5, or sheets, part 6), compare.py on the frames and the frames
# without the part, treedelta.py on the part's change. The page's grassCheck (every grass uniform and the part's records
# against the client's) is printed first. The trees are out of both; the shrub field, its casters and AO are in.
# GLQ='&date=2026-07-15' for July; NOTIME= (empty) also times.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
PART=${PART:-shells}
case $PART in shells) GX='__p.noShells()'; WX='__wg.noShells()'; PG='{shells:true}'; PQ='&cards=0&blades=0&sheets=0';;
  cards) GX='__p.noCards()'; WX='__wg.noCards()'; PG='{shells:true,cards:true}'; PQ='&blades=0&sheets=0';;
  blades) GX='__p.noBlades()'; WX='__wg.noBlades()'; PG='{shells:true,cards:true,blades:true}'; PQ='&sheets=0';;
  sheets) GX='__p.noSheets()'; WX='__wg.noSheets()'; PG='{shells:true,cards:true,blades:true,sheets:true}';;
  atlas) GX="$(cat atlas_gl.js)"; WX="$(cat atlas_wg.js)"; PG='{}';; esac
export OUT=${OUT:-/private/tmp/cmp} NOTIME=${NOTIME-1} PREP=${PREP:-"{shadows:true,shrubs:true,shrubCasters:true,grass:$PG}"} WQ=${WQ:-"trees=0&grass=1$PQ"}
export GLX="$GX" WGX="$WX" WGX2='JSON.stringify(__wg.grassCheck)'
PY="arch -arm64 ../../.venv/bin/python"
# PART=atlas: the card atlas only (part 3): the game's levels stashed (atlas_gl.js), each page renderer's compared (atlas_wg.js)
runatlas() { n=$6; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; echo "game: $(cat $OUT/${n}_glx.txt)"; echo "webgpu: $(cat $OUT/${n}_wgx.txt)"
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; echo "fallback: $(cat $OUT/${n}_wgx_gl1.txt)"; ~/.nvm/versions/node/v24.13.0/bin/node ../quick-wins/harness/cdp.mjs eval "caches.delete('wg-atlas')" >/dev/null; }
run() { n=$6; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2.txt; echo
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; cat $OUT/${n}_wgx2_gl1.txt | head -c 400; echo
  for r in "" _gl1; do echo "page$r: frame | without the $PART; the $PART's change:"
    $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_np 2>&1 | tail -1
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt; done; }
P_home_air="utm10n_680_4280 air 5060 -5010 -0.92 g_home_air 30"; P_lamar_air="utm12n_557_4964 air 4050 -3950 0 g_lamar_air 40"
P_home_grass="utm10n_680_4280 air 6960 -7032 0 g_home_grass 12"; P_lamar_grass="utm12n_557_4964 air 8513 -7702 0 g_lamar_grass 12"
P_home_geye="utm10n_680_4280 eye 6960 -7032 0 g_home_geye"; P_home_eye="utm10n_680_4280 eye 5125 -5040 0 g_home_eye"; P_lamar_geye="utm12n_557_4964 eye 8513 -7702 0 g_lamar_geye"
[ "$PART" = atlas ] && run() { runatlas "$@"; }
for k in ${@:-home_grass}; do v=P_$k; echo "== $k"; run ${!v}; done
