#!/bin/bash
# dl.sh <expr giving a data URL> <out.jpg>
cd "$(dirname "$0")"; N=~/.nvm/versions/node/v24.13.0/bin/node
$N cdp.mjs evalo "$(dirname "$0")/dl.txt" "$1" >/dev/null
sed 's/^data:image\/[a-z]*;base64,//' "$(dirname "$0")/dl.txt" | base64 -d > "$2"; rm "$(dirname "$0")/dl.txt"
