#!/bin/bash
# animals.sh [pose ...]: the animals (module 10) against the WebGL client: the WebGL client, the page on WebGPU and on its
# WebGL2 fallback, each frame with and without the animals (noAnimals), compare.py on the frames and on the frames without
# them, and treedelta.py on the animals' change. The page's animalCheck (meshes, instances, kinds and program keys,
# geometry, records, live rows) is printed first. The game leaves the animals channel before the settle (PRE: a stale
# connection can make it a mirror with no animals) and holds with the ported paths alone (prep({ animals: true }));
# trees, grass, shrubs, rocks and water are out of both. GLQ='&date=2026-07-15' for July; NOTIME= (empty) also times.
# Part 2: the skin path's casters (cascade 0) and the planar shadows are in both; the frames without each, and each one's
# change, follow the animals' change.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
# Part 3: the part rig and the procedural bodies (kinds rig, part, planarPart) are held too (KINDS=; the page draws them
# unless &arig=0); GLX4/WGX4 are then every planar shadow (P.noPlanars). Poses lamar_bird (the nearest bird in the air,
# P.closeToAir), lamar_rodent (the nearest ground squirrel or marmot at eye level) and lamar_part (a procedural flier).
KINDS=${KINDS:-"['skin','planar','rig','part','planarPart']"}
export OUT=${OUT:-/private/tmp/cmp} NOTIME=${NOTIME-1} PREP=${PREP:-"{shadows:true,animals:{kinds:$KINDS}}"} WQ=${WQ:-"trees=0&animals=1"}
export PRE=${PRE:-"__we.anet && __we.anet.leave && __we.anet.leave()"} SETTLE=${SETTLE:-30}
export OVRJS
export GLX='__p.noAnimals()' WGX='__wg.noAnimals()' WGX2='JSON.stringify(__wg.animalCheck)'
# part 2: the frames without the animals' casters (GLX3) and without the planar shadows (GLX4), and those parts' change
export GLX3='__p.noAnimalCasters()' WGX3='__wg.noAnimalCasters()' GLX4='__p.noPlanars()' WGX4='__wg.noPlanar()'
# part 7: SIL=<species regex> holds the herd silhouettes of that species' nearest group (state.js P.silhouettes, after the
# pose) on the page's &asil=1 (its stencil); "the casters' change" is then the silhouettes' change (noSil)
if [ -n "$SIL" ]; then export GLX3='__p.noSil()' WGX3='__wg.noSil()' WQ="$WQ&asil=1"; fi
PY="arch -arm64 ../../.venv/bin/python"
run() { n=$6; AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; head -c 1500 $OUT/${n}_wgx2.txt; echo
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; head -c 300 $OUT/${n}_wgx2_gl1.txt; echo
  for r in "" _gl1; do echo "page$r: frame | without the animals; the animals' change:"
    $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_na 2>&1 | tail -1
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt
    echo "  the casters' change:"; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx3.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx3$r.txt
    echo "  the planar shadows' change:"; $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx4.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx4$r.txt; done; }
# Poses: a start (tile, air or eye, x, z, yaw, name, height for air), then the held camera moved to the nearest drawn animal
# of the ported paths (state.js P.closeTo(name regex, distance, height): C_<pose>), so the pose does not depend on where
# the herds wandered. Air: 35 m off, 25 m up (the spirit's view); eye: 7 m off, 1.2 m up, the observer a raven (PRE) so
# the herds do not flee the coyote's body, and a short settle. Home: the nearest deer (its rabbits are a few pixels at these distances)
P_lamar_air="utm12n_557_4964 air 2538 -7700 0 a_lamar_air 40"; C_lamar_air="'lod|far',35,25"
P_lamar_eye="utm12n_557_4964 eye 2468 -7822 0 a_lamar_eye"; C_lamar_eye="'lod',7,1.2"
P_lamar_jair="utm12n_557_4964 air 6141 -3000 0 a_lamar_jair 40"; C_lamar_jair="'lod|far',35,25"
P_lamar_jeye="utm12n_557_4964 eye 6141 -3000 0 a_lamar_jeye"; C_lamar_jeye="'lod',7,1.2"
# planar shadows (part 2): high enough that cascade 0 is off (over 110 m above the ground), so the planar shadows are not faded
P_lamar_pair="utm12n_557_4964 air 2538 -7700 0 a_lamar_pair 40"; C_lamar_pair="'lod',60,130"
P_home_pair="utm10n_680_4280 air 5800 -6090 0.805 a_home_pair 60"; C_home_pair="'deer|buck',60,130"
P_home_air="utm10n_680_4280 air 5800 -6090 0.805 a_home_air 60"; C_home_air="'deer|buck',30,20"
P_home_eye="utm10n_680_4280 eye 5736.3 -6156.6 0.805 a_home_eye"; C_home_eye="'deer|buck|coyote|bobcat|fox',7,1.2"
# part 3: a bird in flight (the nearest drawn animal over 3 m up, 8 m off at its height), a rodent at eye level, the procedural
# air tiers (the crows' and ravens': kind part)
P_lamar_bird="utm12n_557_4964 air 2538 -7700 0 a_lamar_bird 40"; A_lamar_bird="'mesh lod|mesh air',8,0.5"
P_lamar_part="utm12n_557_4964 air 2538 -7700 0 a_lamar_part 40"; A_lamar_part="'mesh air',10,1"
P_lamar_under="utm12n_557_4964 air 2538 -7700 0 a_lamar_under 40"; A_lamar_under="'mesh lod',5,-6"   # from below: the underwing light
P_home_tree="utm10n_680_4280 air 5800 -6090 0.805 a_home_tree 60"; A_home_tree="'mesh lod|mesh air|^[a-z -]+$',6,-2"   # (caught a squirrel up a tree)
P_home_rig="utm10n_680_4280 eye 5736.3 -6156.6 0.805 a_home_rig"; C_home_rig="'quail|jay|squirrel|raven|turkey',3,0.8"
P_lamar_rodent="utm12n_557_4964 eye 2538 -7700 0 a_lamar_rodent"; C_lamar_rodent="'urocitellus|marmota',2.5,0.6"
# part 5: the hero pool's tiers (kind hero: held with KINDS carrying 'hero'), a bison 12 m off at eye level and from 30 m up
P_lamar_hero="utm12n_557_4964 eye 2468 -7822 0 a_lamar_hero"; C_lamar_hero="'bison_bison mesh lod',12,1.4"
P_lamar_hair="utm12n_557_4964 air 2538 -7700 0 a_lamar_hair 40"; C_lamar_hair="'bison_bison mesh lod',30,12"
# part 6: a fence lizard at home in July (GLQ='&date=2026-07-15'), 1.2 m off at 0.4 m; KINDS with 'reptile','snake'
P_home_rep="utm10n_680_4280 eye 5712 -6205 0.8 a_home_rep"; C_home_rep="'lizard mesh|salamander mesh|ensatina mesh|toad mesh|frog mesh',1.2,0.4"
# part 6: the garter snake at Lamar in July (GLQ='&date=2026-07-15'), 1.5 m off at 0.6 m
# part 7: the bison's herd silhouettes (SIL=bison_bison) from among the herd at eye level
P_lamar_sil="utm12n_557_4964 eye 2468 -7822 0 a_lamar_sil"; C_lamar_sil="'bison_bison mesh lod',12,1.4"
# part 9: the planar shadows from 130 m over (6700, -4700) at Lamar in December (no animal sought: the start's camera)
P_lamar_far="utm12n_557_4964 air 6700 -4700 0 a_lamar_far 130"; C_lamar_far="'^none$'"
P_lamar_snake="utm12n_557_4964 eye 5134 -4912 0.8 a_lamar_snake"; C_lamar_snake="'thamnophis',1.5,0.6"
EYEPRE="__we.anet && __we.anet.leave && __we.anet.leave(); __we.animals.setObserver('corvus_corax')"
for k in ${@:-lamar_air lamar_eye}; do v=P_$k; c=C_$k; ca=A_$k; set -- ${!v}; echo "== $k"
  if [ -n "${!ca}" ]; then OVRJS="__p.closeToAir(${!ca})" run ${!v}; continue; fi
  SJ=${SIL:+"; __p.silhouettes('$SIL')"}
  if [ "$2" = eye ]; then PRE="$EYEPRE" SETTLE=6 OVRJS="__p.closeTo(${!c})$SJ" run ${!v}; else OVRJS="__p.closeTo(${!c})$SJ" run ${!v}; fi; done
