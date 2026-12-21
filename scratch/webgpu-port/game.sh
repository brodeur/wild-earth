#!/bin/bash
# game.sh play [tile] | compare [pose ...]: the game itself on WebGPU (client/webgpu-game.html; docs/webgpu-port.md, "The
# entry page").
#   play: the page played as a player would, a canvas frame per step into $OUT/play_<nn>_<step>.png and what was left on
#         a material WebGPU cannot draw as the game does (__weGpuState.report()) after each: the start screen, a place
#         chosen (its rings), a body picked on the ring and put back (the spirit), Start and the flight in, the spirit's
#         view, a body by ?as= (the coyote, as load.sh and player.sh choose it; playable.js playAs if ?as= gives up), walking
#         (W held), the senses' keys (L, the sniff), the day's weather (rain forced into the weather's effects, as
#         weather.sh does on the test page: no forecast fetched), the dig (Q held), and Exit to the start screen.
#         GP=client/ plays the same steps on the WebGL game (its report then reads "no entry state"). PICK=1 keeps the body
#         picked on the ring (Start arrives in it; load/play.mjs ring is the longer run of that). QS= is added to the
#         play's queries (e.g. '&date=2026-07-15', '&net=0').
#   compare: the same held frame from the game (client/?...) and from the entry page, from one state the game dumps
#         (state.js: prep, dump, then apply and capture on each side, as unchanged.sh does), compared by compare.py.
#         Poses: home_start, lamar_start (the start view: the tile's centre, 150 m, north, pitch -0.08), home_eye and
#         lamar_eye (the coyote's camera at whole.sh's eye poses). PREP= state.js prep's options (default: terrain, sky,
#         shadows and every tree tier; the eye poses add the micro patch). EQ='&flipy=1': added to the entry's query
#         (the checking mode). SKIPGAME=1 keeps the game's last dump and frame; XPRE=<file> is evaluated on the entry after
#         the settle, XPOST=<expr> after its capture (watches while tracing). CQ= is added to both sides' queries (a date:
#         CQ='&date=2026-07-15').
# Defaults: PORT 8795, CDP_PORT 9388, OUT this lane's scratch folder. Takes no frame times unless TIME= is set (above).
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"; H="$HERE/../quick-wins/harness"
N=~/.nvm/versions/node/v24.13.0/bin/node; C="$H/cdp.mjs"; PY="arch -arm64 ../../.venv/bin/python"
export PORT=${PORT:-8795} CDP_PORT=${CDP_PORT:-9388}
OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/lane-entry/cmp}; mkdir -p "$OUT"
wait_s() { perl -e "select(undef,undef,undef,$1)"; }
ev() { $N "$C" eval "$1"; }
evo() { $N "$C" evalo "$1" "$2" >/dev/null; }
# a data URL in a .txt file written out as a PNG
png() { $PY -c "import base64,sys; d=open(sys.argv[1]).read(); open(sys.argv[2],'wb').write(base64.b64decode(d.split(',',1)[1])) if d.startswith('data:image/png') else print('no image:', d[:300])" "$1" "$2"; }
# the frame: in a world, the game's own drawWorld run now and the canvas read in the same task (__weGpu.capture: a WebGPU
# canvas is cleared once presented, and a callback of ours may run before or after the page's own in a frame); on the
# start screen, the canvas read in the next frame's task
NEXT="(async () => { await new Promise(r => setTimeout(r, 1500)); if (window.__weGpuState?.ports && window.__we && (!window.__weTitle || __weTitle.closed)) return __weGpu.capture(); return await new Promise(r => requestAnimationFrame(() => r(document.querySelector('canvas').toDataURL('image/png')))); })()"
REPORT="(() => { const G = window.__weGpuState; if (!G) return 'no entry state'; const r = G.report(); return JSON.stringify({ shown: Object.entries(r).filter(([k, v]) => v.shown).map(([k, v]) => k + ' x' + v.shown), notes: [...G.unported].map(([k, v]) => k + ' (' + v.object + '): ' + v.why).slice(0, 12), lost: G.lost, gpuErrors: G.gpuErrors?.n, gpuErrorFirst: G.gpuErrors?.first[0]?.msg.slice(0, 200), pipes: G.pipes && { states: G.pipes.states, made: G.pipes.made, madeMs: Math.round(G.pipes.madeMs), skipped: G.pipes.skipped }, err: document.getElementById('status')?.textContent.startsWith('error') ? document.getElementById('status').textContent : null }); })()"
step() {   # step <nn_name> [expr before the frame]: run the expression (its value printed), wait, take the frame, print the report
  local NM=$1; shift
  [ -n "$1" ] && echo "  $(ev "$1" | head -c 400)"
  evo "$OUT/play_$NM.txt" "$NEXT"; png "$OUT/play_$NM.txt" "$OUT/play_$NM.png" && rm -f "$OUT/play_$NM.txt"
  echo "$NM: $(ev "$REPORT" | head -c 1500)"
}
pump() { ev "new Promise(r => setTimeout(() => r('waited $1 s'), $1 * 1000))" >/dev/null; }   # frames run while a call is open
key() { ev "(async () => { const k = c => new KeyboardEvent('$2', { code: c, key: c, bubbles: true }); for (const c of '$1'.split(',')) window.dispatchEvent(k(c)); return '$2 $1'; })()"; }
hold() { key "$1" keydown >/dev/null; pump "$2"; key "$1" keyup >/dev/null; }

play() {
  local T=${1:-utm10n_680_4280}
  echo "== play $T"
  # a place's world builds only for a signed-in player (title.js build: a visitor's choice builds nothing): a throwaway
  # test account on this server's own local hub (data/hub.sqlite of the checkout it runs from), made fresh each run,
  # its name and password random and never printed; the session cookie stays in the harness's own Chrome profile
  # (the viewer, 8781, only when asked: VIEWER_OK=1 puts the throwaway account in the main checkout's local hub)
  case "$PORT" in 8781) [ -n "$VIEWER_OK" ] || { echo "game.sh: not on the viewer's port (VIEWER_OK=1 to allow)"; exit 1; } ;; esac
  $N "$C" nav "http://127.0.0.1:$PORT/${GP:-client/webgpu-game.html}?tile=$T$QS" >/dev/null
  SIGNUP="(async () => { const a = new Uint8Array(12); crypto.getRandomValues(a); const hx = [...a].map(b => b.toString(16).padStart(2, '0')).join(''); const r = await fetch('/api/hub/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 't' + hx.slice(0, 10), password: hx + hx }) }); return r.status; })()"
  r=$(ev "$SIGNUP"); echo "  sign-in on the local hub: $r"
  $N "$C" nav "http://127.0.0.1:$PORT/${GP:-client/webgpu-game.html}?tile=$T$QS" >/dev/null
  for i in $(seq 1 40); do r=$(ev "window.__weTitle ? __weTitle.phase : 'none'"); [ "$r" = lit ] || [ "$r" = list ] && break; pump 3; done
  step 01_title
  step 02_place "(__weTitle.choose('$T'), 'chose ' + __weTitle.sel)"
  for i in $(seq 1 20); do r=$(ev "!!(__weTitle.ring && __weTitle.ring.items.size)"); [ "$r" = true ] && break; pump 2; done
  step 03_ring_body "(() => { const R = __weTitle.ring, c = [...R.items.keys()][0]; R.select(c); return 'picked a body on the ring: ' + (__weTitle.body !== 'spirit') + ', rings drawn ' + R.items.size; })()"
  [ -z "$PICK" ] && ev "__weTitle.ring.select('spirit')" >/dev/null   # (PICK=1: the body kept, Start arrives in it)
  for i in $(seq 1 60); do r=$(ev "!!__weTitle.ready"); [ "$r" = true ] && break; pump 3; done
  step 04_start "(__weTitle.begin(), 'begun')"
  for i in $(seq 1 100); do r=$(ev "!!(window.__we && window.__weGpuState && __weGpuState.ports && (!window.__weTitle || __weTitle.closed))"); [ "$r" = true ] && break; pump 3; done
  step 05_flight_in
  key KeyX keydown >/dev/null; key KeyX keyup >/dev/null; pump 6
  step 06_spirit "JSON.stringify({ form: __we.playerSpecies || 'spirit', look: +__we.spirit.view.k.toFixed(2) })"
  # a body by ?as= (the coyote: the harness's usual), then walking, the senses, the weather, the dig
  $N "$C" nav "http://127.0.0.1:$PORT/${GP:-client/webgpu-game.html}?tile=$T&skip=1&as=coyote$QS" >/dev/null
  for i in $(seq 1 30); do r=$(ev "!!(window.__we && __we.ground && __we.ground.on)"); [ "$r" = true ] && break; pump 3; done
  if [ "$r" != true ]; then echo "  ?as= gave up: playAs again, 5 min"
    ev "import(new URL('src/playable.js', location.href).href).then(m => m.playAs('coyote', { animals: __we.animals, spirit: __we.spirit, x: __we.flight.pos.x, z: __we.flight.pos.z, timeout: 300000 })).then(String)" >/dev/null
    for i in $(seq 1 30); do r=$(ev "!!(__we.ground && __we.ground.on)"); [ "$r" = true ] && break; pump 3; done; fi
  pump 6
  step 07_body "JSON.stringify({ on: __we.ground.on, body: !!__we.ground.body, ported: !!__we.ground.body?.mesh.material.isNodeMaterial })"
  hold KeyW 4
  step 08_walked "JSON.stringify(__we.flight.pos.toArray().map(v => Math.round(v)).length ? 'walked' : '')"
  key KeyL keydown >/dev/null; pump 0.4; key KeyL keyup >/dev/null; pump 1
  step 09_sniff "JSON.stringify({ sniff: !!__we.sniffWave?.mesh?.visible, ring: !!__we.sniffWave?.ring?.visible, wave: __we.sniffWave?.last || null, reach: __we.scent?.reach ?? null })"
  step 10_rain "(() => { const W = __we.weather; W.day = null; Object.assign(W.fx, { rain: 3, windMs: 2.8, gust: 1 }); return 'rain forced'; })()"
  ev "(() => { const W = __we.weather; W.fx.rain = 0; return 'dry'; })()" >/dev/null
  key KeyQ keydown >/dev/null; pump 6
  step 11_dig "JSON.stringify({ plays: __we.tile.games?.plays?.dig?.species?.includes(__we.ground.code) ?? 'no list', pits: __we.dig.world.pits.length, regions: __we.dig.carve.regions.size, mode: __we.ground.mode })"
  key KeyQ keyup >/dev/null
  step 12_exit "(document.getElementById('exitBtn').click(), 'exit clicked')"
  for i in $(seq 1 30); do r=$(ev "window.__weTitle && !__weTitle.closed ? __weTitle.phase : 'none'"); [ "$r" = lit ] || [ "$r" = list ] && break; pump 2; done
  step 13_title_again
}

compare() {
  local T=$1 V=$2 X=$3 Z=$4 Y=$5 NAME=$6
  local SP=$([ $V = air ] && echo true || echo false)
  local PR=${PREP:-"{shadows:true,micro:$([ $V = eye ] && echo true || echo false),trees:'all',mid:true,far:'all',farCasters:true,close:true,shrubs:true,shrubCasters:true,grass:{shells:true,cards:true,blades:true,sheets:true},rocks:true,rockCasters:true,water:true,animals:{kinds:['skin','planar','rig','part','planarPart','hero','reptile','snake']},forbs:true,emergents:true,litter:true,fruit:true,weather:true,trails:true,spirit:$SP}"}
  for side in game entry; do
    [ $side = game ] && [ -n "$SKIPGAME" ] && [ -s "$OUT/${NAME}_gapply.js" ] && { echo "game: the last dump and frame kept (SKIPGAME)"; continue; }
    local PAGE=$([ $side = game ] && echo "client/" || echo "client/webgpu-game.html")
    local Q=$([ $side = entry ] && echo "$EQ")$CQ
    $N "$HERE/clearcache.mjs" >/dev/null
    if [ $V = eye ] && [ -n "$FIRST" ] && [ $side = entry ]; then
      # FIRST=<tile>: the entry's world is the page's second, entered after an Exit as a player enters it: the start
      # screen (a throwaway account on this server's own local hub, as play's), $FIRST chosen and begun in the spirit,
      # Exit (main.js exitToTitle: the first world torn down, gpu/game.js forget), $T chosen and begun, then the coyote
      # (playable.js playAs); the game's dump is applied after as ever. No Location box: its lookup can start a tile build
      $N "$C" nav "http://127.0.0.1:$PORT/$PAGE?tile=$FIRST&gpu=1$Q" >/dev/null
      SIGNUP="(async () => { const a = new Uint8Array(12); crypto.getRandomValues(a); const hx = [...a].map(b => b.toString(16).padStart(2, '0')).join(''); const r = await fetch('/api/hub/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 't' + hx.slice(0, 10), password: hx + hx }) }); return r.status; })()"
      echo "sign-in on the local hub: $(ev "$SIGNUP")"
      for pl in $FIRST $T; do
        [ $pl = $FIRST ] && $N "$C" nav "http://127.0.0.1:$PORT/$PAGE?tile=$FIRST&gpu=1$Q" >/dev/null
        for i in $(seq 1 40); do r=$(ev "window.__weTitle && !__weTitle.closed ? __weTitle.phase : 'none'"); [ "$r" = lit ] || [ "$r" = list ] && break; pump 3; done
        ev "__weTitle.choose('$pl')" >/dev/null
        for i in $(seq 1 20); do r=$(ev "!!(__weTitle.ring && __weTitle.ring.items.size)"); [ "$r" = true ] && break; pump 2; done
        ev "__weTitle.ring.select('spirit')" >/dev/null
        for i in $(seq 1 60); do r=$(ev "!!__weTitle.ready"); [ "$r" = true ] && break; pump 3; done
        ev "__weTitle.begin()" >/dev/null
        for i in $(seq 1 100); do r=$(ev "!!(window.__we && __we.tile.id === '$pl' && window.__weGpuState && __weGpuState.ports && (!window.__weTitle || __weTitle.closed))"); [ "$r" = true ] && break; pump 3; done
        pump 6
        WX="JSON.stringify({ tile: __we.tile.id, dropped: __weGpuState.dropped || null })"; r=$(ev "$WX"); echo "world $pl: $r"
        [ $pl = $FIRST ] && ev "(document.getElementById('exitBtn').click(), 'exit')" >/dev/null && pump 4
      done
      ev "import(new URL('src/playable.js', location.href).href).then(m => m.playAs('coyote', { animals: __we.animals, spirit: __we.spirit, x: __we.flight.pos.x, z: __we.flight.pos.z, timeout: 300000 })).then(String)" >/dev/null
      for i in $(seq 1 60); do r=$(ev "!!(window.__we && __we.ground && __we.ground.on)"); [ "$r" = true ] && break; pump 3; done
      WX="JSON.stringify({ tile: __we.tile.id, on: __we.ground.on, dropped: __weGpuState.dropped || null })"; r=$(ev "$WX"); echo "second world: $r"
    elif [ $V = eye ]; then $N "$C" nav "http://127.0.0.1:$PORT/$PAGE?skip=1&tile=$T&gpu=1&as=coyote$Q" >/dev/null
      for i in $(seq 1 60); do r=$(ev "!!(window.__we && __we.ground && __we.ground.on)"); [ "$r" = true ] && break; pump 3; done
    else $N "$C" nav "http://127.0.0.1:$PORT/$PAGE?skip=1&tile=$T&gpu=1$Q" >/dev/null
      for i in $(seq 1 60); do r=$(ev "!!(window.__we && __we.gpu && __we.gpu.stats().passes.main)"); [ "$r" = true ] && break; pump 3; done; fi
    $N "$C" evalf "$H/h.js" >/dev/null
    [ $side = entry ] && [ -n "$XPRE" ] && echo "entry pre: $($N "$C" evalf "$XPRE" | head -c 400)"
    [ "$X" = c ] && X="__we.tile.size / 2"; [ "$Z" = c ] && Z="-__we.tile.size / 2"
    if [ $V = eye ]; then ev "__h.eye($X,$Z,$Y)" >/dev/null; else ev "__we.setHour(10); __h.air($X,$Z,${ALT:-150},$Y); setInterval(() => { __we.flight.pitch = ${PITCH:--0.08}; }, 10)" >/dev/null; fi
    pump ${SETTLE:-$([ $V = eye ] && echo 10 || echo 20)}
    $N "$C" evalf "$HERE/state.js" >/dev/null
    # (state.js prep bakes the twig shrubs' pictures with the page's renderer: on the entry page the twigs' own bake
    # renderer, the WebGL one the entry gave them, as the game's own bakes there use)
    [ $side = entry ] && ev "(() => { const T = __we.grass.shrubs?.twigs; if (!T) return 'no twigs'; const b = T.bake.bind(T); T.bake = r => b(r?.isWebGPURenderer ? T.renderer : r); return 'twig bake'; })()" >/dev/null
    echo "$side prep: $(ev "__p.prep($PR)" | head -c 300)"; ev "__p.loadTreeMats()" >/dev/null
    if [ $side = game ]; then evo "$OUT/${NAME}_gstate.json" "__p.dump().then(JSON.stringify)"
      { printf '(__p.apply('; cat "$OUT/${NAME}_gstate.json"; printf '), __p.capture())'; } > "$OUT/${NAME}_gapply.js"
    else   # the entry's capture: the held scene through the entry's renderer, every port synced first (state.js's own reads GL state)
      ev "__p.capture = () => { const W = __we, R = W.renderer; if (__p.windT) { const U = W.terrain.uniforms; U.time.value = __p.windT[0]; U.windDir.value.copy(__p.windT[1]); U.windStrength.value = __p.windT[2]; } __weGpuState.dirty = true; R.setRenderTarget(null); if (__p.spirit) W.spirit.render(R, __p.scene, W.camera); else R.render(__p.scene, W.camera); return R.domElement.toDataURL('image/png'); }; 'entry capture'" >/dev/null
      LEFT="(() => { const n = {}; __p.scene.traverse(o => { for (const m of [o.material].flat()) if (m && !m.isNodeMaterial && (o.isMesh || o.isPoints || o.isSprite || o.isLine) && o.visible && m.colorWrite !== false) n[m.type + ' ' + (m.name || o.name)] = (n[m.type + ' ' + (m.name || o.name)] || 0) + 1; }); return JSON.stringify(n); })()"
      r=$(ev "$LEFT" | head -c 600); echo "entry left on a GLSL material in the held scene: $r"
      # the twig shrubs' skeletons as the game's dump built them (twighold.js: built for the first plant a load draws, they
      # differ between loads); HOLDTWIGS=0 leaves the page's own
      if [ "${HOLDTWIGS:-1}" != 0 ]; then $N "$C" evalf "$HERE/twighold.js" >/dev/null
        { printf '__p.holdTwigs('; cat "$OUT/${NAME}_gstate.json"; printf ')'; } > "$OUT/${NAME}_hold.js"
        echo "entry twigs held at the dump: $($N "$C" evalf "$OUT/${NAME}_hold.js" | head -c 400)"; fi; fi
    $N "$C" evalf "$OUT/${NAME}_gapply.js" > "$OUT/${NAME}_$side.txt"
    [ $side = entry ] && echo "entry device errors (validation, all load long): $(ev "JSON.stringify(__weGpuState.gpuErrors ? { n: __weGpuState.gpuErrors.n, first: __weGpuState.gpuErrors.first.slice(0, 2).map(e => e.msg.slice(0, 160)) } : 'none read')")"
    [ $side = entry ] && [ -n "$XPOST" ] && echo "entry post: $(ev "$XPOST" | head -c 3000)"
    # TIME='<suite>' (speed/xp.js): the held frame timed on each side after its capture, from the same applied state
    if [ -n "$TIME" ]; then $N "$C" evalf "$HERE/speed/count.js" >/dev/null; echo "$side xp: $($N "$C" evalf "$HERE/speed/xp.js")"
      echo "$side time: $(ev "__xp.suite($TIME, ${TIMEOPT:-{}}).then(JSON.stringify)" | head -c 2000) load $(sysctl -n vm.loadavg)"; fi
    # (a draw that throws is a fault, never drawn again: docs/webgpu-port.md, "The entry page: the texture asked for
    # after its bytes were dropped")
    if head -c 4 "$OUT/${NAME}_$side.txt" | grep -q EXC; then echo "$side: THE DRAW FAILED: $(head -c 300 "$OUT/${NAME}_$side.txt" | tr '\n' ' ')"; fi
  done
  echo "-- $NAME: the entry page (WebGPU) against the game (WebGL), one dumped state"
  $PY compare.py "$OUT/${NAME}_game.txt" "$OUT/${NAME}_entry.txt" "$OUT/${NAME}_cmp"
}
P_home_start="utm10n_680_4280 air c c 0 g_home_start"; P_lamar_start="utm12n_557_4964 air c c 0 g_lamar_start"
P_home_eye="utm10n_680_4280 eye 5736.3 -6156.6 0.805 g_home_eye"; P_lamar_eye="utm12n_557_4964 eye 2468 -7822 0 g_lamar_eye"
# the spirit's view 50 m south of the page's first listed animal, ALT=15 m up (souls, glows and the near bar's subjects close)
P_home_souls="utm10n_680_4280 air __we.animals.list[0].x __we.animals.list[0].z+50 0 g_home_souls"

case $1 in
  play) play "$2" ;;
  compare) shift; for k in ${@:-home_start lamar_start}; do v=P_$k; echo "== compare $k"; compare ${!v}; done ;;
  *) echo "game.sh play [tile] | compare [pose ...]"; exit 1 ;;
esac
