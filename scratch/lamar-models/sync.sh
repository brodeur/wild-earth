#!/bin/bash
# Copy each job's ignored files (everything but job.json, which is tracked and comes with the merge) to the main checkout.
cd "$(dirname "$0")/../.." || exit 1
M=/Users/aaronbrodeur/Sites/wild-earth/library/animals/jobs
n=0
for d in library/animals/jobs/*/*/; do
  sp=$(basename "$(dirname "$d")"); job=$(basename "$d")
  for f in "$d"*; do
    b=$(basename "$f"); [ "$b" = job.json ] && continue
    # a refused preview's mesh, deleted here once its verdict was recorded, is not copied back
    grep -q "$sp/$job" scratch/lamar-models/refused_previews.txt 2>/dev/null && [ "$b" != thumbnail.png ] && continue
    if [ ! -e "$M/$sp/$job/$b" ]; then mkdir -p "$M/$sp/$job" && cp -c "$f" "$M/$sp/$job/$b" && n=$((n+1)); fi
  done
done
echo "sync: $n file(s) copied to the main checkout"
