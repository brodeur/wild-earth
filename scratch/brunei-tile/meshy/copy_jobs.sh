#!/bin/bash
# the git-ignored files of this lane's Meshy jobs (not job.json, which is tracked) cloned into the main checkout, so they outlive Meshy's three days
W=/Users/aaronbrodeur/Sites/wild-earth/.claude/worktrees/brunei-tile-1b09f0/library/animals/jobs; M=/Users/aaronbrodeur/Sites/wild-earth/library/animals/jobs; n=0
for d in "$W"/*/*/; do rel=${d#"$W"/}; [ -f "$d/job.json" ] || continue; git -C "$W" ls-files --error-unmatch "$rel/job.json" >/dev/null 2>&1 && continue
  mkdir -p "$M/$rel"; for f in "$d"*; do b=$(basename "$f"); [ "$b" = job.json ] && continue; [ -e "$M/$rel/$b" ] || { cp -c "$f" "$M/$rel/$b" && n=$((n+1)); }; done; done
echo "copied $n files"
