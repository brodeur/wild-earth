# banddelta.py gl gl_faroff gl_midoff wg wg_faroff wg_midoff: the mid-to-far hand-over band, as the pixels that both the
# far tier and the mid canopies change (in either renderer): the two frames compared there (mean; share over 2, over 8;
# largest), with each tier's share of the band's change in the client's frame
import sys, base64, io, json, numpy as np
from PIL import Image
L = lambda p: np.asarray(Image.open(io.BytesIO(base64.b64decode(open(p).read().split(',', 1)[1]))).convert('RGB')).astype(int)
g, gf, gm, w, wf, wm = [L(p) for p in sys.argv[1:7]]
ch = lambda a, b: np.abs(a - b).max(axis=2) > 2
band = (ch(g, gf) | ch(w, wf)) & (ch(g, gm) | ch(w, wm))
e = np.abs(g - w).max(axis=2)[band]
r = lambda v, n=4: round(float(v), n)
print(json.dumps({'band_px': int(band.sum()), 'band_share': r(band.mean(), 5), 'mad': r(np.abs(g - w)[band].mean(), 3) if band.any() else None,
  'gt2': r((e > 2).mean()) if band.any() else None, 'gt8': r((e > 8).mean()) if band.any() else None, 'max': int(e.max()) if band.any() else 0,
  'signed': [r(v, 3) for v in (w - g)[band].mean(axis=0)] if band.any() else None}))
