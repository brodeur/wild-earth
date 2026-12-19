# The WebGPU port's harness (docs/webgpu-port.md)

Runs in the quick-wins harness's Chrome (`../quick-wins/harness/chrome.sh`, CDP on 9384) against a viewer on
127.0.0.1:8784. Captures and states go to the scratchpad (`OUT=`); `captures/` keeps the ones the docs cite.

- `fntest.sh [query]`: `client/webgpu_fn_test.html`, each TSL function against its GLSL on a grid (`?only=a,b`,
  `?n=`; diagnostics `?glmips=1` the GL's own cloud-noise mips, `?aniso=` the noise's anisotropy).
- `compare.sh <tile> <air|eye> x z yaw name [webgpu query]`: the same held terrain-and-sky frame from the WebGL client
  (`state.js`: `__p.prep`, `dump`, `capture`, `bench`, `wall`, `apply`) and from `client/webgpu.html` (`__wg.applyState`,
  `capture`, `bench`, `wall`), with times; `compare.py a.txt b.txt out` the numbers and a side-by-side. `SKIPGL=1`
  reuses the last WebGL state; `OVR='{"uniform":value}'` sets terrain uniforms in both (to find where a difference
  comes from); `PREP='{noFine:true}'` leaves the fine mesh out.
- `unchanged.sh <tile> <air|eye> x z yaw name`: the WebGL client before and after the branch's changes to shared modules
  (`BASE=`, default HEAD; `BASE=HEAD` after a commit is the load-to-load control), compared pixel by pixel.
- `cloudmap.sh` / `cloudmap.py`: the baked cloud shadow map from each renderer at one state.
- `tonemap.js`, `quant.js`, `srgbmip.js`, `glmips.js`: evaluated in the fn-test page (`cdp.mjs evalf`): the output
  transform, the 8-bit conversion, sRGB mip filtering and the GL's mip levels, renderer against renderer.
- `cdplog.mjs URL secs`: a page's console (shader compile errors land there), the cache off; `clearcache.mjs`.
