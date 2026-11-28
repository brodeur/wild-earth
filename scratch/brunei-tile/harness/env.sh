export CDP_PORT=9381
N=~/.nvm/versions/node/v24.13.0/bin/node
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
c() { $N "$HERE/cdp.mjs" "$@"; }
# the canvas montage in window.__shot saved as a jpeg
getshot() { c evalo "$HERE/shot.b64" "window.__shot" >/dev/null && python3 -I -c "import sys,base64; d=open(sys.argv[2]).read().strip(); open(sys.argv[1],'wb').write(base64.b64decode(d.split(',',1)[1]))" "$1" "$HERE/shot.b64" && sips -Z ${2:-1600} "$1" >/dev/null && echo saved $1; }
