#!/bin/bash
# treelife.sh <module> [pose ...]: the trees' last pieces (docs/webgpu-port.md, "The trees' last pieces") against the WebGL
# client, in the pattern of games.sh: the game held with the module driven by its own code to a state at the pose (state.js
# prep({ closeLife | sqCut | dens })), the page (client/webgpu.html with the module's parameter) on WebGPU and on its WebGL2
# fallback (gl=1), each frame with and without the module; the page's check record is printed after each page, then
# compare.py on the frames and on the frames without it, treedelta.py on the module's change, sensedelta.py over the pixels
# it touches with it and without it, and own.py over the game's own changed pixels (the module's pixels).
# module:
#   closelife  the granaries' holes and acorns and the galls (closeLife.js): the game in the coyote (load.sh), the body put D m
#              (default 2.5) from the bole of the stash tree nearest the pose (the client's own veg.oaks and isStashTree: no
#              species in code), facing it (PITCH= its look pitch; LOOK=<m> the held camera moved that far from the bole); the trees all held with the close tier; record lifeCheck, and the trees' own.
#   cut        the squirrel's cut (squirrelControl.js 'sq-cut'): the game in the squirrel (?as=squirrel; playable.js playAs
#              again with a longer timeout if that gives up), put on a limb of the nearest tree with limbs (the AI squirrels'
#              own limb list, animals.sqWood; SP=<regex> keeps to species matching it, named in the pose, not in code) by its
#              own attachWood (its "moved from outside" mark set there, or its update puts it back on the ground), S along the limb (default 0.6 of it), facing the trunk (SIGN=1: the tip); its own update runs
#              the camera and eases the cut in (SETTLE s); the trees all held with the close tier (NEAR=1: the near tier
#              alone, the close tier out of both, the near cards at every distance; LEAVES=1: the game's leaf level settled
#              into the held scene as well, the page's &leaves=1); record cutCheck and the trees' own.
#   dens       the dens' silhouette and plans' outlines (digDen.js): the dig held as games.sh dig holds it, with the
#              underground view (games: { dig: { xray: true } }), a den planned off the tunnel by the client's own events,
#              the outlines and silhouette by its own update and aim; record densCheck and the dig's gameCheck.
# GLQ the game's query (closelife: &date=2026-10-15 by default; cut: none, 20 December), HOUR, SETTLE, OPT (the prep's
# module options, e.g. '{k:0.6}' for the den's progress). No frame times are taken.
# PORT 8797, CDP_PORT 9391 and OUT this lane's scratch folder by default.
# XQ='flipy=1': more page loads after the two, each its own query (files _flipy1; docs/webgpu-port.md, "The checking mode").
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"; H="$HERE/../quick-wins/harness"
M=$1; shift
case $M in closelife|cut|dens) ;; *) echo "treelife.sh: module closelife, cut or dens"; exit 1 ;; esac
export OUT=${OUT:-/private/tmp/claude-501/s/879391654986/scratchpad/lane-treelife/cmp} PORT=${PORT:-8797} CDP_PORT=${CDP_PORT:-9391} NOTIME=1
mkdir -p $OUT
N=~/.nvm/versions/node/v24.13.0/bin/node; PY="arch -arm64 $HERE/../../.venv/bin/python"
wait_s() { perl -e "select(undef,undef,undef,$1)"; }
ev() { (cd "$H" && $N cdp.mjs eval "$1"); }
evo() { (cd "$H" && $N cdp.mjs evalo "$1" "$2" >/dev/null); }
# the trees' records reduced: the species whose near or close set differs (an empty object: every one the same)
TREEREC="JSON.stringify(Object.fromEntries(Object.entries(__wg.treeCheck || {}).filter(([, c]) => typeof c === 'string' || c && (c.same === false || (c.close || []).some(v => typeof v === 'string')))))"
# the closest stash tree to the body (closeLife.js's granaries: the client's own data), the body D m from its bole, facing it
LIFEPOSE="import(new URL('src/animals.js', location.href).href).then(M => { const W = __we, b = W.flight.pos, d = o => Math.hypot(o.x - b.x, o.z - b.z);
  const o = W.veg.oaks.filter(o => M.isStashTree(o) && d(o) < 300).sort((p, q) => d(p) - d(q))[0]; if (!o) return 'no stash tree within 300 m';
  const a = Math.atan2(b.x - o.x, b.z - o.z), D = ${D:-2.5}; __h.eye(o.x + Math.sin(a) * D, o.z + Math.cos(a) * D, a); W.flight.pitch = ${PITCH:-0}; window.__lifeTree = { x: o.x, y: o.y, z: o.z, a }; return JSON.stringify({ from: +d(o).toFixed(0), metres: D, old: !!(o.old || o.snag) }); })"
# the squirrel onto a limb of the nearest tree with limbs, by the client's own attachWood (the AI squirrels' limbs: sqWood)
CUTPOSE="(() => { const W = __we, S = W.squirrel, b = W.flight.pos, rx = new RegExp('${SP:-.}'), d = p => Math.hypot(p.x - b.x, p.z - b.z);
  const T = W.veg.nearPlants.filter(p => rx.test(p.species) && d(p) < 200).sort((p, q) => d(p) - d(q));
  for (const t of T) { const rec = W.animals.sqWood(t); if (!rec) continue; const Q = S.Q, L = rec.sqLimbs.slice().sort((p, q) => Q.at(q.st, q.s, {}).y - Q.at(p.st, p.s, {}).y)[${LIMB:-0}] || rec.sqLimbs[0];
    const s = Q.baseS(L.st) + (L.s - Q.baseS(L.st)) * ${S:-0.6}, a = Q.at(L.st, s, {});
    S.attachWood(rec, L.st, s, 0, 1, 0, ${SIGN:--1}); S.last.copy(W.flight.pos); S.camSettled = false;
    return JSON.stringify({ tree: t.species, from: +d(t).toFixed(0), limbs: rec.sqLimbs.length, h: +(a.y - W.tile.heights.atXZ(a.x, a.z)).toFixed(1), r: +a.r.toFixed(3), mode: S.mode }); }
  return 'no tree with limbs within 200 m'; })()"
run_page() {   # tile x z yaw name WQ RECORD-expressions...
  local T=$1 X=$2 Z=$3 Y=$4 NAME=$5 Q0=$6 WGX=$7 R2=$8 R3=$9
  for Q in "" gl=1 $XQ; do local sfx=$( [ -n "$Q" ] && echo "_${Q//[=&]/}" )
    SKIPGL=1 GLQ="$GLQ" WQ="$Q0" WGX="$WGX" WGX2="$R2" WGX3="$R3" ./compare.sh $T eye $X $Z $Y $NAME $Q 2>&1 | grep -v '^applied\|"load"'
    echo "  page${Q:+ $Q} record: $(head -c 2500 $OUT/${NAME}_wgx2$sfx.txt)"
    [ -n "$R3" ] && echo "  page${Q:+ $Q} second record: $(head -c 1500 $OUT/${NAME}_wgx3$sfx.txt)"
  done
  for r in "" _gl1 $(for q in $XQ; do printf ' _%s' "${q//[=&]/}"; done); do echo "  page${r:- (WebGPU)}: the frame | without the module; its change; over its pixels with | without; over the game's own changed pixels"
    echo "    $($PY compare.py $OUT/${NAME}_gl.txt $OUT/${NAME}_wg$r.txt $OUT/${NAME}$r 2>&1 | tail -1)"
    echo "    $($PY compare.py $OUT/${NAME}_glx.txt $OUT/${NAME}_wgx$r.txt $OUT/${NAME}${r}_no 2>&1 | tail -1)"
    echo "    $($PY treedelta.py $OUT/${NAME}_gl.txt $OUT/${NAME}_glx.txt $OUT/${NAME}_wg$r.txt $OUT/${NAME}_wgx$r.txt)"
    echo "    $($PY sensedelta.py $OUT/${NAME}_gl.txt $OUT/${NAME}_glx.txt $OUT/${NAME}_wg$r.txt $OUT/${NAME}_wgx$r.txt)"
    echo "    $($PY own.py $OUT/${NAME}_gl.txt $OUT/${NAME}_glx.txt $OUT/${NAME}_wg$r.txt $OUT/${NAME}_wgx$r.txt)"; done
  echo "  load: $(uptime | sed 's/.*averages: //')"
}
run() {   # tile x z yaw name
  local T=$1 X=$2 Z=$3 Y=$4 NAME=${5}$SUF
  case $M in
  closelife)
    GLQ=${GLQ-&date=2026-10-15}
    (cd "$H" && ./load.sh $T "$GLQ" >/dev/null); ev "__h.eye($X, $Z, $Y); __we.anet && __we.anet.leave && __we.anet.leave(); 'eye'" >/dev/null; wait_s 6
    echo "  pose: $(ev "$LIFEPOSE")"
    PREP="{shadows:true,trees:'all',close:true,closeLife:${OPT:-true}}"; Q0="trees=all&close=1&closelife=1"; GX='__p.noLife()'; WX='__wg.noLife()'; R2='JSON.stringify(__wg.lifeCheck)' ;;
  cut)
    (cd "$H" && $N cdp.mjs nav "http://127.0.0.1:$PORT/client/?skip=1&tile=$T&gpu=1&as=squirrel$GLQ" >/dev/null)
    local r; for i in $(seq 1 90); do r=$(ev "!!(window.__we && __we.squirrel && __we.squirrel.on && __we.squirrel.mesh)"); [ "$r" = true ] && break; wait_s 2; done
    if [ "$r" != true ]; then echo "  ?as= gave up: playAs again, 5 min"
      ev "import(new URL('src/playable.js', location.href).href).then(m => m.playAs('squirrel', { animals: __we.animals, spirit: __we.spirit, x: __we.flight.pos.x, z: __we.flight.pos.z, timeout: 300000 })).then(String)" >/dev/null
      for i in $(seq 1 150); do r=$(ev "!!(__we.squirrel.on && __we.squirrel.mesh)"); [ "$r" = true ] && break; wait_s 2; done; fi
    [ "$r" = true ] || { echo "  no squirrel"; return; }
    (cd "$H" && $N cdp.mjs evalf h.js >/dev/null)
    ev "__we.anet && __we.anet.leave && __we.anet.leave(); __we.setHour(${HOUR:-10}); __we.squirrel.place($X, $Z); __we.flight.yaw = $Y; 'placed'" >/dev/null; wait_s 6
    echo "  pose: $(ev "$CUTPOSE")"
    local CL=true; [ -n "$NEAR" ] && CL=false
    PREP="{shadows:true,trees:'all',close:$CL,sqCut:true}"; Q0="trees=all$([ -z "$NEAR" ] && echo '&close=1')$([ -n "$LEAVES" ] && echo '&leaves=1')&sqcut=1"; GX='__p.noCut()'; WX='__wg.noCut()'; R2='JSON.stringify(__wg.cutCheck)' ;;
  dens)
    (cd "$H" && ./load.sh $T "$GLQ" >/dev/null); ev "__h.eye($X, $Z, $Y); 'eye'" >/dev/null
    PREP="{shadows:true,micro:true,games:{dig:{xray:true}},dens:${OPT:-true}}"; Q0="trees=0&dig=1&dens=1"; GX='__p.noDens()'; WX='__wg.noDens()'; R2='JSON.stringify(__wg.densCheck)'; R3='JSON.stringify(__wg.gameCheck)' ;;
  esac
  wait_s ${SETTLE:-8}
  [ -n "$HOUR" ] && ev "__we.setHour($HOUR)" >/dev/null
  (cd "$H" && $N cdp.mjs evalf "$HERE/state.js" >/dev/null)
  echo "  game: $(ev "__p.prep($PREP)")"
  if [ -n "$LEAVES" ]; then (cd "$H" && $N cdp.mjs evalf "$HERE/leaves_gl.js" >/dev/null); echo "  game leaves: $(ev '__p.leaves()')"; fi
  # closelife LOOK=<m>: the held camera moved that far from the stash tree's bole, 1.5 m up, looking at it (after the prep: the
  # close life and the trees stay as held about the body)
  [ $M = closelife ] && [ -n "$LOOK" ] && echo "  look: $(ev "(() => { const t = window.__lifeTree, c = __we.camera, L = $LOOK; c.position.set(t.x + Math.sin(t.a) * L, t.y + 1.5, t.z + Math.cos(t.a) * L); c.lookAt(t.x, t.y + 1.4, t.z); c.updateMatrixWorld(true); return 'moved'; })()")"
  [ $M = cut ] && echo "  camera to the squirrel: $(ev "(() => { const c = __we.camera.position, p = __we.flight.pos; return +c.distanceTo(p).toFixed(2) + ' m, mode ' + __we.squirrel.mode + ', cutS ' + __we.squirrel.cutS.toFixed(3); })()")"
  evo $OUT/${NAME}_state.json "__p.dump().then(JSON.stringify)"; evo $OUT/${NAME}_gl.txt "__p.capture()"; evo $OUT/${NAME}_glx.txt "$GX"
  [ -z "$R3" ] && R3=$TREEREC; [ $M = dens ] || R3=$TREEREC
  run_page $T $X $Z $Y $NAME "$Q0" "$WX" "$R2" "$R3"
  # cut: the shaders the page's WebGPU backend compiles for a near card, a close card and the close twigs, with the cut off
  # and on (renderer.debug.getShaderAsync), searched for the cut's dither constant and its uniforms: off, no trace
  if [ $M = cut ]; then
    local DQ=$(printf '%s' "$GLQ" | grep -o 'date=[^&]*') Q1
    for Q1 in "$Q0" "${Q0/&sqcut=1/}"; do
      (cd "$H" && $N cdp.mjs nav "http://127.0.0.1:$PORT/client/webgpu.html?tile=$T&$Q1${DQ:+&$DQ}" >/dev/null)
      for i in $(seq 1 90); do r=$(ev "window.__wgReady ? 'ready' : window.__wgError ? 'ERR' : 'no'"); [ "$r" != no ] && break; wait_s 2; done
      { printf '__wg.applyState('; cat $OUT/${NAME}_state.json; printf ')'; } > $OUT/apply.js; (cd "$H" && $N cdp.mjs evalf $OUT/apply.js >/dev/null)
      echo "  shaders ($Q1): $(ev "(async () => { const W = __wg, T = W.treeLife || {}, U = T.cutU, sw = T.cut, r = W.renderer, out = {}, id = Object.keys(W.port.mats).find(k => W.port.mats[k].close), e = W.veg.meshes[id][0];
        const pick = [['near', e.near.canopy], ['close', e.close.canopy], ['twigs', e.close.twigs]];
        const look = async (mesh) => { const c = await r.debug.getShaderAsync(W.scene, W.camera, mesh); const t = c.fragmentShader + c.vertexShader; return { dithers: (t.match(/52\\.98/g) || []).length, bytes: t.length, hash: [...t].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7), mat: mesh.material.name }; };
        const w0 = U ? U.a.value.w : 0;
        for (const [k, mesh] of pick) { if (U) { U.a.value.w = 0; sw.sync(); } const o = { off: await look(mesh) }; if (U) { U.a.value.w = 1; sw.sync(); o.on = await look(mesh); } out[k] = o; }
        if (U) { U.a.value.w = w0; sw.sync(); } return JSON.stringify(out); })()")"
    done
  fi
}
# Poses: tile, x, z, yaw, name. home: the oak woodland at the leaf level's home pose (whole.sh home_leaf); the dig's pose is
# games.sh's home_eye
P_home="utm10n_680_4280 5125 -5040 0 tl_home"
P_home_dig="utm10n_680_4280 4704 -5192 0 tl_home_dig"
P_lamar="utm12n_557_4964 4054 -4028 0 tl_lamar"
for k in ${@:-home}; do v=P_$k; [ $M = dens ] && [ $k = home ] && v=P_home_dig; set -- ${!v}; echo "== $M $k ${OPT} ${GLQ}"; run $1 $2 $3 $4 ${5}_$M; done
