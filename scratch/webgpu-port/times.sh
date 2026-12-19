#!/bin/bash
# times.sh <pose> [label]: trees.sh's pose timed on the three renderers (compare.sh with SHT=1: wall, the GPU span, the CPU
# submit, every cascade re-rendered), one compact line each. PREP, WQ, HOUR, GLQ, OVR, OVRJS as for trees.sh.
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
eval "$(grep -o 'P_[a-z_]*="[^"]*"' trees.sh | tr '\n' ';')"
v=P_$1; set -- ${!v}; export OUT=${OUT:-/private/tmp/cmp} TREES= NT= NOTIME= SHT=1 AGL=$7 GLX= WGX=
pick() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const l of s.split("\n")){if(!l.startsWith("{\"r\""))continue;const j=JSON.parse(l);console.log([j.r,"calls",(j.info||j.bench).calls,"tris",(((j.info||j.bench).tris)/1e6).toFixed(2)+"M","wall",j.wall.ms,"span",j.span?j.span.span:"-","cpu",j.cpu.ms,"slope",j.cpu.slope,"all",j.wall_all.ms,"span_all",j.span_all?j.span_all.span:"-"].join(" "))}})'; }
./compare.sh $1 $2 $3 $4 $5 tm_$6 2>&1 | tee $OUT/tm_$6.raw | PATH=~/.nvm/versions/node/v24.13.0/bin:$PATH pick
SKIPGL=1 ./compare.sh $1 $2 $3 $4 $5 tm_$6 gl=1 2>&1 | tee $OUT/tm_$6_fb.raw | PATH=~/.nvm/versions/node/v24.13.0/bin:$PATH pick
uptime | sed 's/.*averages: /load /'
