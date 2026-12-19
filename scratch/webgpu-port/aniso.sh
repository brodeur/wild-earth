#!/bin/bash
# aniso.sh <n>: after ab.sh's two tabs: the detail arrays' anisotropy set to n in both renderers, then wall times in turn
cd "$(dirname "$0")/../quick-wins/harness"; N=~/.nvm/versions/node/v24.13.0/bin/node; an=$1
S="(()=>{const W=window.__wg||window.__we; for (const k of ['detailAlbedo','detailNormal']) { const t=W.terrain.uniforms[k].value; t.anisotropy=$an; t.needsUpdate=true; } return 1})()"
TAB_URL=as=coyote $N cdp.mjs eval "$S" >/dev/null; TAB_URL=webgpu.html $N cdp.mjs eval "$S" >/dev/null
TAB_URL=as=coyote $N cdp.mjs eval "__p.capture().length" >/dev/null; TAB_URL=webgpu.html $N cdp.mjs eval "__wg.capture().length" >/dev/null
a=""; b=""; for i in 1 2 3 4; do a="$a $(TAB_URL=as=coyote $N cdp.mjs eval '__p.wall().then(r=>r.ms)')"; b="$b $(TAB_URL=webgpu.html $N cdp.mjs eval '__wg.wall().then(r=>r.ms)')"; done
echo "aniso $an webgl$a | webgpu$b | load $(sysctl -n vm.loadavg)"
