#!/bin/bash
# plumbing.sh <piece> [args]: the switch's plumbing on the port page (docs/webgpu-port.md, "The switch's plumbing").
#   trails [pose ...]  part a: the herds' trails kept in the game (prep({ trails: true })) and written on the page by its
#                      writer (?trails=1) or not (trails=0), on WebGPU and on the fallback; compare.py on the frames and on
#                      the frames without the animals, and the page's trailCheck. Poses as animals.sh's (default lamar_eye;
#                      run July with GLQ='&date=2026-07-15').
#   release            part b: release=dry against release=1 (NULLTEST=1 the null drop, FRAMECHECK=1 the held frame)
#   timer              part c: the page's FrameTimer live, then against __wg.wall (one shadow cascade, then all);
#                      with SCALE=<budget ms> the client's adaptive RenderScale fed by it, its scale read every 3 s
#   loss               part c: device.destroy() on WebGPU, WEBGL_lose_context on the fallback, and the reload rebuild
#   upload             part d: the large textures' whole uploads timed, against writeTexture bands (home, far=all)
#   page <query>       one load of the page with <query> (the other pieces: release, timer, loss, upload), then EXPR=
#                      evaluated and printed (after the page is ready).
# Exports PORT (the viewer, default 8798) and CDP_PORT (the harness Chrome, default 9392): set them for your own lane.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
export PORT=${PORT:-8798} CDP_PORT=${CDP_PORT:-9392} OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/plumb}
mkdir -p "$OUT"
N=~/.nvm/versions/node/v24.13.0/bin/node; C="$HERE/../quick-wins/harness/cdp.mjs"; PY="arch -arm64 ../../.venv/bin/python"
wait_s() { perl -e "select(undef,undef,undef,$1)"; }
# a forced collection in the page (CDP HeapProfiler.collectGarbage), then the JS heap's used and total bytes
GC="const t = (await (await fetch('http://127.0.0.1:$CDP_PORT/json/list')).json()).filter(t => t.type === 'page')[0], ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r)); let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('HeapProfiler.enable'); await send('HeapProfiler.collectGarbage'); const h = await send('Runtime.getHeapUsage');
console.log(JSON.stringify({ usedMB: +(h.result.usedSize / 1048576).toFixed(1), totalMB: +(h.result.totalSize / 1048576).toFixed(1) })); ws.close(); process.exit(0);"
piece=$1; shift
case "$piece" in
trails)
  KINDS=${KINDS:-"['skin','planar','rig','part','planarPart']"}
  export NOTIME=${NOTIME-1} PREP=${PREP:-"{shadows:true,trails:true,animals:{kinds:$KINDS}}"} WQ=${WQ:-"trees=0&animals=1"}
  export GLX='__p.noAnimals()' WGX='__wg.noAnimals()' WGX2='JSON.stringify(__wg.trailCheck)' WGX3='JSON.stringify(__wg.animalCheck)'
  EYEPRE="__we.anet && __we.anet.leave && __we.anet.leave(); __we.animals.setObserver('corvus_corax')"
  # trails worn first (a few minutes of a herd's walking stand in for the hours the game needs): the field's own write
  # (HerdFields.walk) every 5 m along the 80 m behind each animal on the ground, 10-82 units a cell; the game paints them
  # in its next paints (TRAIL_PAINT_S) during the settle. SEED= (empty) leaves the field as the game has it
  SEED=${SEED-"(() => { const A = __we.animals, F = A.fields, H = __we.tile.heights; let n = 0; for (const a of A.list) { if (!a || a.y < H.atXZ(a.x, a.z) - 0.05 || a.y > H.atXZ(a.x, a.z) + 1) continue; const c = Math.cos(a.yaw || 0), s = Math.sin(a.yaw || 0); for (let j = 0; j < 16; j++) { F.walk(a.x - s * 5 * j, -(a.z - c * 5 * j), 10 + (j % 7) * 12); n++; } } return n; })()"}
  P_lamar_eye="utm12n_557_4964 eye 2468 -7822 0 p_lamar_eye"; C_lamar_eye="'lod',7,1.2"
  P_lamar_jeye="utm12n_557_4964 eye 6141 -3000 0 p_lamar_jeye"; C_lamar_jeye="'lod',7,1.2"
  for k in ${@:-lamar_eye}; do v=P_$k; c=C_$k; set -- ${!v}; n=$6; echo "== $k"
    PRE="$EYEPRE${SEED:+; $SEED}" SETTLE=${SETTLE:-6} OVRJS="__p.closeTo(${!c})" ./compare.sh $1 $2 $3 $4 $5 $n trails=1 2>&1 | grep -v "^applied"
    echo "trailCheck: $(cat $OUT/${n}_wgx2_trails1.txt)"; head -c 400 $OUT/${n}_wgx3_trails1.txt; echo
    for q in trails=0 gl=1\&trails=1 gl=1\&trails=0; do SKIPGL=1 ./compare.sh $1 $2 $3 $4 $5 $n "$q" 2>&1 | grep -v "^applied"; done
    echo "trailCheck (fallback): $(cat $OUT/${n}_wgx2_gl1trails1.txt)"
    for r in _trails1 _trails0 _gl1trails1 _gl1trails0; do echo "page$r: frame | without the animals:"
      $PY compare.py $OUT/${n}_gl.txt $OUT/${n}_wg$r.txt $OUT/${n}$r 2>&1 | tail -1; $PY compare.py $OUT/${n}_glx.txt $OUT/${n}_wgx$r.txt $OUT/${n}${r}_na 2>&1 | tail -1; done
  done ;;
release)
  # part b: the same world loaded with release=dry (every array the sweep would drop counted and registered, none dropped)
  # and release=1 (dropped); each settles SETTLE s (frames drawn, sweeps run), then a forced collection (CDP
  # HeapProfiler.collectGarbage), an idle wait, another; the registry's finalized count and bytes, the sweep's totals and
  # the JS heap (Runtime.getHeapUsage) after. Q= the page's world (default Lamar with every tree, rocks and water)
  Q=${Q:-"tile=utm12n_557_4964&trees=all&far=all&rocks=1&water=1&date=2026-07-15"}
  for m in ${MODES:-dry 1}; do $0 page "$Q&release=$m" >/dev/null; wait_s ${SETTLE:-20}
    for i in 1 2 3; do $N --input-type=module -e "$GC" >/dev/null; wait_s 4; done
    echo "release=$m: $($N "$C" eval 'JSON.stringify(__wg.release.stats())') heap $($N --input-type=module -e "$GC")"
    [ -n "$NULLTEST" ] && echo "  nullTest: $($N "$C" eval 'JSON.stringify(__wg.release.nullTest())')"; done
  # the frame held, captured before and after one sweep and after the shadow passes run again (release=manual)
  [ -n "$FRAMECHECK" ] && { $0 page "$Q&release=manual" >/dev/null; wait_s ${SETTLE:-20}; echo "frameCheck: $($N "$C" eval 'JSON.stringify(__wg.release.frameCheck())')"; } ;;
timer)
  Q=${Q:-"tile=utm12n_557_4964&trees=all&far=all&date=2026-07-15"}
  if [ -n "$SCALE" ]; then EXPR="(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const out = []; for (let i = 0; i < 6; i++) { await w(3000); out.push(__wg.ftimer.stats()); } return JSON.stringify(out.map(s => [s.busy, s.scale, s.changes, s.pr])); })()" $0 page "$Q&ftimer=scale&budget=$SCALE"
  else EXPR="(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); await w(8000); const live = __wg.ftimer.stats(); __wg.ftimer.reset(); const wc0 = await __wg.wall({ sh: 'c0' }); await w(500); const t0 = __wg.ftimer.stats(); __wg.ftimer.reset(); const wa = await __wg.wall({ sh: 'all' }); await w(500); return JSON.stringify({ live, wall_c0: wc0, timer_c0: t0, wall_all: wa, timer_all: __wg.ftimer.stats() }); })()" $0 page "$Q&ftimer=1"; fi ;;
loss)
  E="(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); await w(2000); const l = __wg.loss.lose(); await w(3000); return JSON.stringify({ lose: l, events: __wg.loss.events, threeLost: __wg.loss.threeLost(), errors: __wg.loss.errors(), framesAfter: __wg.loss.frames() - l.frame }); })()"
  EXPR="$E" $0 page "tile=utm12n_557_4964&trees=0&devloss=1"; EXPR="$E" $0 page "tile=utm12n_557_4964&trees=0&devloss=1&gl=1"
  $0 page "tile=utm12n_557_4964&trees=0&devloss=reload" >/dev/null; $N "$C" eval "__wg.loss.lose().at" >/dev/null
  for i in $(seq 1 30); do wait_s 1; r=$($N "$C" eval "window.__wgReady && __wg.loss && __wg.loss.rebuilt ? JSON.stringify(__wg.loss.rebuilt) : 'no'" 2>/dev/null); [ -n "$r" ] && [ "$r" != no ] && break; done
  echo "reload rebuilt: $r" ;;
upload)
  EXPR="(async () => { await new Promise(r => setTimeout(r, 4000)); const a = await __wg.upload.measure(); const b = await __wg.upload.measure(); return JSON.stringify({ first: a, second: b }); })()" $0 page "${Q:-tile=utm10n_680_4280&trees=all&far=all&date=2026-07-15}&upload=1" ;;
page)
  Q=$1; $N "$C" nav "http://127.0.0.1:$PORT/client/webgpu.html?$Q" >/dev/null
  for i in $(seq 1 120); do r=$($N "$C" eval "window.__wgReady ? 'ready' : window.__wgError ? 'ERR' : 'no'"); [ "$r" != no ] && break; wait_s 1; done
  [ "$r" = ERR ] && { $N "$C" eval "__wgError"; exit 1; }
  echo "ready after ~${i} s"; [ -n "$EXPR" ] && $N "$C" eval "$EXPR" ;;
*) echo "plumbing.sh trails|page ..."; exit 1 ;;
esac
echo "{\"load\":\"$(uptime | sed 's/.*averages: //')\"}"
