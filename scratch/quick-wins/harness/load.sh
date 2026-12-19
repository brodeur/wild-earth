#!/bin/bash
# load.sh <tile> [extra query]: open the viewer in a coyote, load the harness files
cd "$(dirname "$0")"; NODE=~/.nvm/versions/node/v24.13.0/bin/node
$NODE cdp.mjs nav "http://127.0.0.1:${PORT:-8784}/client/?skip=1&tile=$1&gpu=1&as=coyote$2" >/dev/null
for i in $(seq 1 60); do r=$($NODE cdp.mjs eval "!!(window.__we && __we.ground && __we.ground.on)"); [ "$r" = "true" ] && break; sleep 3; done
for f in h.js tiers.js order.js prepass.js diff.js; do $NODE cdp.mjs evalf $f >/dev/null; done
$NODE cdp.mjs eval "__we.setHour(10); 'loaded $1 ' + $r"
