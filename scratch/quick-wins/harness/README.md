# The render quick wins' harness (docs/decisions.md, 2026-12-18)

A headless Chrome on the real GPU (`chrome.sh`: ANGLE/Metal, 1280x800 CSS at pixel ratio 1.5, CDP on 9384, or on `CDP_PORT` when lanes run side by side, each with its own port and `PROFILE`; keep its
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
- `film.js`: `__h.film(p, q, { ws, t0, dt, n, sway })` the wind pinned (windStrength `ws`: 0.52 a 4 m/s breeze, 1.58 a
  20 m/s gale), n frames dt s apart, the impostors' lean on or off; returns the motion by bands of rows and keeps
  `__h.motionMap` (each pixel's largest change, x6) and `__h.filmFrames` (data URLs: `dl.sh "<expr>" out.jpg`).
- `swaycost.js`: `__h.swayCost(p, q, ws)` the main pass and the far set alone with the impostors' lean on and off.
- `overdraw.js`: `__h.overdraw(p, q, orders)` fragments passing depth per pixel, as colours and a histogram.
