#!/bin/bash
# cover.sh <module> [pose ...]: the ground cover (docs/webgpu-port.md, "The ground cover") against the WebGL client: the
# WebGL client, the page on WebGPU and on its WebGL2 fallback, each frame with and without the module (__p.noX / __wg.noX),
# compare.py on the frames and on the frames without it, and treedelta.py on the module's own change. The page's check of
# its records and uniforms against the client's (forbCheck, ...) is printed after each page. The trees, grass, the shrub field
# and the rocks are out of both; the sun shadows on, cast by the terrain.
# module: forbs, emergents, fruit, litter (litter at eye level with the coyote's camera and BODY's scale, default the gray fox's 0.39:
# the ring draws only under 0.6). GLQ='&date=2026-07-15' for July; NOTIME= (empty) also times; PORT (default 8793) and CDP_PORT as the harness's.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
M=$1; shift
case $M in
  forbs) X=Forbs; CHECK=forbCheck ;;
  emergents) X=Emergents; CHECK=emergentCheck ;;
  litter) X=Litter; CHECK=litterCheck; BODY="import(new URL('src/bodyScale.js', location.href).href).then(m => m.setBodyScale('${BODY:-urocyon_cinereoargenteus}'))" ;;
  fruit) X=Fruit; CHECK=fruitCheck ;;
  *) echo "cover.sh: module forbs, emergents, litter or fruit"; exit 1 ;;
esac
export OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/cover/cmp} NOTIME=${NOTIME-1} PORT=${PORT:-8793} CDP_PORT=${CDP_PORT:-9386}
export PREP=${PREP:-"{shadows:true,$M:true}"} WQ=${WQ:-"trees=0&$M=1"}
export GLX="__p.no$X()" WGX="__wg.no$X()" WGX2="JSON.stringify(__wg.$CHECK)"
PY="arch -arm64 ../../.venv/bin/python"
# a pose: tile, air|eye, x, z, yaw, name, the height for air; PITCH= (air) the camera's pitch, held through the settle (the
# hover levels out otherwise)
run() { n=$6; [ "$2" = air ] && export PRE="setInterval(() => { __we.flight.pitch = ${PITCH:--0.55}; }, 10)" || unset PRE
  [ -n "$BODY" ] && export PRE="${PRE:+$PRE; }$BODY"
  AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n 2>&1 | grep -v "^applied"; echo "check: $(head -c 900 $OUT/${n}_wgx2.txt)"
  SKIPGL=1 AGL=$7 ./compare.sh $1 $2 $3 $4 $5 $n gl=1 2>&1 | grep -v "^applied"; echo "check (gl=1): $(head -c 900 $OUT/${n}_wgx2_gl1.txt)"
  for r in "" _gl1; do echo "page$r: frame | without the module; its change:"
    $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_no 2>&1 | tail -1
    $PY treedelta.py $OUT/${n}_gl.txt $OUT/${n}_glx.txt $OUT/${n}_wg$r.txt $OUT/${n}_wgx$r.txt; done; }
# forbs: home's foothill meadow (filaree, poppies, lupines) and Lamar's sagebrush steppe (lupine, larkspur, fleabane)
P_home_feye="utm10n_680_4280 eye 6960 -7032 0 f_home_eye"; P_home_fair="utm10n_680_4280 air 6960 -7032 0 f_home_air 20"
P_lamar_feye="utm12n_557_4964 eye 8513 -7702 0 f_lamar_eye"; P_lamar_fair="utm12n_557_4964 air 8513 -7702 0 f_lamar_air 20"
# emergents: home's creek below the meadow (sedges, rushes, cattail) and Lamar's river bank (none: no riparian row there names one)
P_home_eeye="utm10n_680_4280 eye 5736.3 -6156.6 0.805 e_home_eye"; P_home_eair="utm10n_680_4280 air 5736.3 -6156.6 0.805 e_home_air 20"
P_lamar_eeye="utm12n_557_4964 eye 2550.6 -6528.5 1.51 e_lamar_eye"
# litter: home's start under the blue oaks (leaves, acorns, twigs) and Lamar's Douglas-fir stand (needles, cones, stones)
P_home_leye="utm10n_680_4280 eye 4704 -5199 0 l_home_eye"; P_lamar_leye="utm12n_557_4964 eye 5874 -5058 0 l_lamar_eye"
P_home_lair="utm10n_680_4280 air 4704 -5199 0 l_home_air 20"; P_lamar_lair="utm12n_557_4964 air 5874 -5058 0 l_lamar_air 20"
# fruit (the coyote's: toyon and California rose in winter, manzanita and currant in summer): home's start among the shrubs,
# looking south (reye) and west (reyew); Lamar's start (none: no plant the coyote eats grows there). From the air the spirit eats nothing.
P_home_reye="utm10n_680_4280 eye 4704 -5192 0 r_home_eye"; P_home_reyew="utm10n_680_4280 eye 4704 -5192 1.4 r_home_eyew"; P_home_rair="utm10n_680_4280 air 4704 -5192 0 r_home_air 20"
P_lamar_reye="utm12n_557_4964 eye 5221 -4839 0 r_lamar_eye"
for k in ${@:-home_feye}; do v=P_$k; echo "== $k ${GLQ}"; run ${!v}; done
