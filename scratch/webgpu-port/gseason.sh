#!/bin/bash
# gseason.sh <tile> [&date=2026-07-15]: grass's own uniforms (those not in terrain.uniforms) in the game and on the page
# (?grass=1, free run), compared key by key; the ones grass.update sets per frame from the camera differ (the page runs no update)
HERE="$(cd "$(dirname "$0")" && pwd)"; S=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/cmp}; mkdir -p $S; cd "$HERE/../quick-wins/harness"
N=~/.nvm/versions/node/v24.13.0/bin/node; T=$1; DQ=$2
./load.sh $T "$DQ" >/dev/null 2>&1
$N cdp.mjs evalf $HERE/gseason.js > $S/gs_game.json
$N cdp.mjs nav "http://127.0.0.1:8784/client/webgpu.html?tile=$T&trees=0&grass=1$(printf '%s' "$DQ" | sed 's/2026-//')" >/dev/null
for i in $(seq 1 90); do r=$($N cdp.mjs eval "window.__wgReady ? 'ready' : window.__wgError ? 'ERR' : 'no'"); [ "$r" != no ] && break; perl -e 'select(undef,undef,undef,2)'; done
[ "$r" = ERR ] && { $N cdp.mjs eval "__wgError"; exit 1; }
$N cdp.mjs evalf $HERE/gseason.js > $S/gs_page.json
S=$S python3 - <<'PY'
import json
import os; S=os.environ['S']
a=json.loads(json.load(open(S+'/gs_game.json')) if open(S+'/gs_game.json').read(1)=='"' else open(S+'/gs_game.json').read())
b=json.loads(json.load(open(S+'/gs_page.json')) if open(S+'/gs_page.json').read(1)=='"' else open(S+'/gs_page.json').read())
diff=[k for k in sorted(set(a)|set(b)) if a.get(k)!=b.get(k)]
print(json.dumps({'keys':len(a),'season':[a.get('_season'),b.get('_season')],'heightScale':[a.get('heightScale'),b.get('heightScale')],'heads':[a.get('heads'),b.get('heads')],'dry':[a.get('dry'),b.get('dry')],'differ':diff}))
PY
