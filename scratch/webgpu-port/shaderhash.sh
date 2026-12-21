#!/bin/bash
# shaderhash.sh <name> <tile> <query> <out file>: the page (client/webgpu.html?tile=<tile>&<query>) loaded, whole.sh's dump
# $OUT/<name>_state.json applied (so the lazily built materials are there too), then shaderhash.js's hashes of every
# material's WGSL written to <out file> (docs/webgpu-port.md, "The checking mode": the upright page's shaders unchanged).
HERE="$(cd "$(dirname "$0")" && pwd)"; H="$HERE/../quick-wins/harness"
N=~/.nvm/versions/node/v24.13.0/bin/node; C="$H/cdp.mjs"
export PORT=${PORT:-8798} CDP_PORT=${CDP_PORT:-9392}
wait_s() { perl -e "select(undef,undef,undef,$1)"; }
ev() { $N "$C" eval "$1"; }
NAME=$1; T=$2; Q=$3; F=$4
{ printf '__wg.applyState('; cat "$OUT/${NAME}_state.json"; printf ')'; } > "$OUT/${NAME}_apply.js"
$N "$C" nav "http://127.0.0.1:$PORT/client/webgpu.html?tile=$T&$Q" >/dev/null
for i in $(seq 1 150); do r=$(ev "window.__wgReady ? 'ready' : window.__wgError ? 'ERR' : 'no'"); [ "$r" != no ] && break; wait_s 2; done
[ "$r" = ready ] || { echo "page: $r"; exit 1; }
wait_s 3
echo "page ($(ev '__wg.backend')) $($N "$C" evalf "$OUT/${NAME}_apply.js")"
$N "$C" evalf "$HERE/shaderhash.js" >/dev/null
$N "$C" evalo "$F" "__shaderHashes()" >/dev/null
head -c 160 "$F"; echo
