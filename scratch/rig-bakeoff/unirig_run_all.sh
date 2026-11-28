#!/bin/bash
# Rig bake-off, UniRig lane: the whole run, from the worktree root. Skeletons for all six first (written at once to
# out/<code>_skeleton.npz), then the wolf's two extra seeds, then skinning with the skeleton model gone.
#   bash scratch/rig-bakeoff/unirig_run_all.sh [skeleton|seeds|skin ...]     (default: all three, in that order)
set -u
B=scratch/rig-bakeoff
U=$B/work/unirig
PY="$U/venv/bin/python -I"
ARGS="--code $U/code --weights $U/weights --flash-attn-src $U/third_party/flash_attn_src/flash_attn-2.8.3/flash_attn --in $B/work/in --out $U/out"
ALL=canis_lupus,bison_bison,ursus_arctos,otospermophilus_beecheyi,cyanocitta_stelleri,aquila_chrysaetos
STEPS="${*:-skeleton seeds skin}"
for step in $STEPS; do
  case $step in
    skeleton) $PY $B/unirig_run.py $ARGS --codes $ALL --stage skeleton --seed 12345 ;;
    seeds)    $PY $B/unirig_run.py $ARGS --codes canis_lupus --stage skeleton --seed 1 --suffix _seed1
              $PY $B/unirig_run.py $ARGS --codes canis_lupus --stage skeleton --seed 2 --suffix _seed2 ;;
    skin)     $PY $B/unirig_run.py $ARGS --codes $ALL --stage skin --seed 12345 ;;
  esac
  echo "step $step exit $?"
done
