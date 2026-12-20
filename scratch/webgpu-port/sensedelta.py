# sensedelta.py gl gl_off wg wg_off: over the pixels an overlay touches (either renderer's frame changed by it), how far
# the page's frame is from the game's with the overlay and without it. An overlay that covers the ground (the wisps'
# dimming, the bones) carries the ground's own difference into treedelta.py's figures; here the two are side by side, so
# what the overlay adds to the difference is the first less the second
import sys, base64, io, json, numpy as np
from PIL import Image
L = lambda p: np.asarray(Image.open(io.BytesIO(base64.b64decode(open(p).read().split(',', 1)[1]))).convert('RGB')).astype(int)
g, gn, w, wn = [L(p) for p in sys.argv[1:5]]
t = (np.abs(g - gn).max(axis=2) > 2) | (np.abs(w - wn).max(axis=2) > 2)
r = lambda v: round(float(v), 3)
if not t.any(): print(json.dumps({'touched': 0})); sys.exit(0)
on, off = np.abs(w - g).max(axis=2)[t], np.abs(wn - gn).max(axis=2)[t]
print(json.dumps({'touched': int(t.sum()), 'with_mad': r(np.abs(w - g)[t].mean()), 'without_mad': r(np.abs(wn - gn)[t].mean()),
  'with_gt8': r((on > 8).mean()), 'without_gt8': r((off > 8).mean())}))
