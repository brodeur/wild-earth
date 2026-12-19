# The render quick wins' harness (docs/decisions.md, 2026-12-18)

A headless Chrome on the real GPU (`chrome.sh`: ANGLE/Metal, 1280x800 CSS at pixel ratio 1.5, CDP on 9384; keep its
profile out of the repo, `PROFILE=/some/tmp/dir`), driven by `cdp.mjs` (`nav`, `eval`, `evalf`, `shot`). A viewer on
127.0.0.1:8784 (`server.py --port 8784 --bind 127.0.0.1`).

- `load.sh <tile> [&query]`: the viewer as a coyote with `?gpu=1`, the page helpers loaded, hour 10.
- `h.js`: `__h.eye(x, z, yaw)`, `__h.air(x, z, agl, yaw)`, `__h.cam()`, `__h.setCam(p, q)`, `__h.bench(opts)` (the
  timer's `benchFrame`). `H.run` and `H.ab` are the target-path render scale's (commit ae9a100) and need that API.
- `scale.js`: `__h.scales(p, q, [1, 0.85, ...])` main-pass ms per pixel-ratio scale; `__h.frozen(p, q, s)` one frame at
  a held pose for a capture (`cdp.mjs shot`), then `strips.py raw out name region:x,y ...` crops at 1:1.
- `tiers.js`: `__h.tierSets()`, `__h.tiers(p, q, opts)` each vegetation tier's cost by leaving it out.
- `order.js`, `diff.js`: renderOrder variants and an image diff between two orders; `prepass.js`: the depth pre-pass
  twins (`__h.makePrepass`, `__h.ppTest`), measured and dropped.
- `measure.sh <tile> <air|eye> x z yaw|agl`: one pose's baseline, order and scale numbers.
