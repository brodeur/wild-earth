#!/bin/bash
# airorder.sh <tile> <x> <z>: overdraw and time, new order vs old, from the air
cd "$(dirname "$0")"; N=~/.nvm/versions/node/v24.13.0/bin/node
$N cdp.mjs nav "http://127.0.0.1:8784/client/?skip=1&tile=$1&gpu=1" >/dev/null
for i in $(seq 1 60); do r=$($N cdp.mjs eval "!!(window.__we && __we.gpu && __we.gpu.stats().passes.main)"); [ "$r" = "true" ] && break; sleep 3; done
for f in h.js tiers.js order.js prepass.js diff.js overdraw.js scale.js; do $N cdp.mjs evalf $f >/dev/null; done
$N cdp.mjs eval "__we.setHour(10); __h.air($2,$3,150,0)" >/dev/null; sleep 35
P=$($N cdp.mjs eval 'JSON.stringify(__h.cam().p)'); QQ=$($N cdp.mjs eval 'JSON.stringify(__h.cam().q)')
A=$($N cdp.mjs eval "__h.overdraw($P,$QQ,{}).then(JSON.stringify)"); echo "$1 od new $A"
A=$($N cdp.mjs eval "__h.overdraw($P,$QQ,{terrain:0, micro:-1, sky:0}).then(JSON.stringify)"); echo "$1 od old $A"
$N cdp.mjs eval "__h.ppTest($P,$QQ,{now:{}, old:{terrain:0, micro:-1, sky:0}, now2:{}, old2:{terrain:0, micro:-1, sky:0}}, {k:3, rounds:14}).then(JSON.stringify)"
