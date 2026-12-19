#!/bin/bash
# fntest.sh [query]: run client/webgpu_fn_test.html in the harness Chrome and print its table
cd "$(dirname "$0")/../quick-wins/harness"; N=~/.nvm/versions/node/v24.13.0/bin/node
$N cdp.mjs nav "http://127.0.0.1:${PORT:-8784}/client/webgpu_fn_test.html?$1" >/dev/null
for i in $(seq 1 90); do r=$($N cdp.mjs eval "window.RESULT && RESULT.done"); [ "$r" = "true" ] && break; perl -e 'select(undef,undef,undef,1)'; done
$N cdp.mjs eval "document.getElementById('out').textContent"
