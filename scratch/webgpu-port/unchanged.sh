#!/bin/bash
# unchanged.sh <tile> <air|eye> <x> <z> <yaw> <name>: the WebGL client before this branch's shared-module changes
# (the changed modules under client/src swapped for their versions at BASE, default HEAD, for the first load and put
# back after it; the server serves only client/, so the swap is in place) and after, the same held terrain-and-sky
# frame from each (state.js dump, then apply), compared pixel by pixel.
H="$(cd "$(dirname "$0")/../quick-wins/harness" && pwd)"; HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; cd "$H"
N=~/.nvm/versions/node/v24.13.0/bin/node; OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/cmp}; T=$1; V=$2; X=$3; Z=$4; Y=$5; NAME=$6
wait_s() { perl -e "select(undef,undef,undef,$1)"; }; ev() { $N cdp.mjs eval "$1"; }
KEEP=$OUT/unchanged_after; rm -rf $KEEP; mkdir -p $KEEP
# the WebGL client's modules changed since BASE: files that exist at BASE, outside client/src/gpu/ (kept by full path)
FILES=$(cd "$ROOT" && git diff --name-only --diff-filter=M ${BASE:-HEAD} -- client/src ':!client/src/gpu')
restore() { for f in $FILES; do cp "$KEEP/${f//\//__}" "$ROOT/$f"; done; }
for f in $FILES; do cp "$ROOT/$f" "$KEEP/${f//\//__}" || exit 1; done
for f in $FILES; do (cd "$ROOT" && git show ${BASE:-HEAD}:$f > "$f.base" && mv "$f.base" "$f") || { restore; exit 1; }; done
trap restore EXIT
load() {   # $1: client dir (the cache emptied first: the modules must be fetched again)
  $N "$HERE/clearcache.mjs" >/dev/null
  if [ "$V" = eye ]; then $N cdp.mjs nav "http://127.0.0.1:8784/$1/?skip=1&tile=$T&gpu=1&as=coyote" >/dev/null
    for i in $(seq 1 60); do r=$(ev "!!(window.__we && __we.ground && __we.ground.on)"); [ "$r" = "true" ] && break; wait_s 3; done
  else $N cdp.mjs nav "http://127.0.0.1:8784/$1/?skip=1&tile=$T&gpu=1" >/dev/null
    for i in $(seq 1 60); do r=$(ev "!!(window.__we && __we.gpu && __we.gpu.stats().passes.main)"); [ "$r" = "true" ] && break; wait_s 3; done; fi
  $N cdp.mjs evalf h.js >/dev/null
  if [ "$V" = eye ]; then ev "__h.eye($X,$Z,$Y)" >/dev/null; else ev "__we.setHour(10); __h.air($X,$Z,150,$Y)" >/dev/null; fi
  wait_s 15; $N cdp.mjs evalf "$HERE/state.js" >/dev/null; ev "__p.prep()" >/dev/null
}
load client; $N cdp.mjs evalo $OUT/${NAME}_ustate.json "__p.dump().then(JSON.stringify)" >/dev/null
{ printf '__p.apply('; cat $OUT/${NAME}_ustate.json; printf ')'; } > $OUT/uapply.js
$N cdp.mjs evalf $OUT/uapply.js >/dev/null; $N cdp.mjs evalo $OUT/${NAME}_before.txt "__p.capture()" >/dev/null
restore; echo "swapped: $FILES; restored: $(cd "$ROOT" && git status --short -- client/src | grep -v "^??" | wc -l) tracked files differ from HEAD"
load client; $N cdp.mjs evalf $OUT/uapply.js >/dev/null; $N cdp.mjs evalo $OUT/${NAME}_after.txt "__p.capture()" >/dev/null
cd "$HERE"; arch -arm64 "$ROOT/.venv/bin/python" compare.py $OUT/${NAME}_before.txt $OUT/${NAME}_after.txt $OUT/${NAME}_unch
