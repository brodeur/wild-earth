#!/bin/bash
# boot.sh <tile> : load the tile in the headless Chrome and wait for its animals
cd "$(dirname "$0")"; . ./env.sh
c nav "http://127.0.0.1:8796/client/?skip=1&tile=${1:-utm50n_293_497}"; sleep 8
for i in $(seq 1 60); do r=$(c eval "!!(window.__we && __we.animals && __we.animals.list.length > ${2:-20})"); [ "$r" = "true" ] && break; sleep 4; done
c evalf h.js; c eval "__we.setHour(11); JSON.stringify({ready: $r, mirror: __we.animals.mirror, n: __we.animals.list.length})"
