#!/bin/bash
# measure.sh <tile> <air|eye> <x> <z> <yaw|agl> [settle s]: one pose's numbers (JSON lines)
cd "$(dirname "$0")"; NODE=~/.nvm/versions/node/v24.13.0/bin/node
T=$1; V=$2; X=$3; Z=$4; A=$5; SET=${6:-30}
if [ "$V" = eye ]; then ./load.sh $T >/dev/null; $NODE cdp.mjs eval "__h.eye($X,$Z,$A)" >/dev/null
else
  $NODE cdp.mjs nav "http://127.0.0.1:${PORT:-8784}/client/?skip=1&tile=$T&gpu=1" >/dev/null
  for i in $(seq 1 60); do r=$($NODE cdp.mjs eval "!!(window.__we && __we.gpu && __we.gpu.stats().passes.main)"); [ "$r" = "true" ] && break; sleep 3; done
  for f in h.js tiers.js order.js prepass.js diff.js; do $NODE cdp.mjs evalf $f >/dev/null; done
  $NODE cdp.mjs eval "__we.setHour(10); __h.air($X,$Z,$A,0)" >/dev/null
fi
sleep $SET
ev() { $NODE cdp.mjs eval "$1"; }
C=$(ev 'JSON.stringify(__h.cam())'); P=$(ev 'JSON.stringify(__h.cam().p)'); Q=$(ev 'JSON.stringify(__h.cam().q)'); WX=$(ev 'JSON.stringify(__we.weather.describe()?.text)')
echo "{\"tile\":\"$T\",\"view\":\"$V\",\"cam\":$C,\"weather\":$WX}"
R=$(ev '__h.bench({k:3,rounds:12}).then(JSON.stringify)'); echo "base $R"
R=$(ev "__h.ppTest($P,$Q,{now:{}, old:{terrain:0, micro:-1}}, {k:3, rounds:12}).then(JSON.stringify)"); echo "order $R"
R=$(ev "__h.ab($P,$Q,{s100:[1], s085:[0.85], s075:[0.75], s067:[0.67], s067bil:[0.67,'bilinear'], s050:[0.5]},{k:3,rounds:12}).then(JSON.stringify)"); echo "scales $R"
echo "load $(uptime | sed 's/.*averages: //')"
