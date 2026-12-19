# treedelta.py gl_t gl_nt wg_t wg_nt: what the trees (their near tier, shadows and contact AO) change in each renderer's
# frame, and how far the two changes differ: over the whole frame and over the pixels the trees touch in either
import sys, base64, io, json, numpy as np
from PIL import Image
L = lambda p: np.asarray(Image.open(io.BytesIO(base64.b64decode(open(p).read().split(',', 1)[1]))).convert('RGB')).astype(int)
gt, gn, wt, wn = [L(p) for p in sys.argv[1:5]]
dg, dw = gt - gn, wt - wn
tg, tw = np.abs(dg).max(axis=2) > 2, np.abs(dw).max(axis=2) > 2
touched = tg | tw
e = np.abs(dg - dw).max(axis=2)
r = lambda v, n=4: round(float(v), n)
print(json.dumps({'tree_px_gl': r(tg.mean()), 'tree_px_wg': r(tw.mean()), 'mean_change_gl': r(np.abs(dg).mean(), 3), 'mean_change_wg': r(np.abs(dw).mean(), 3),
  'diff_mad': r(np.abs(dg - dw).mean()), 'gt2': r((e > 2).mean(), 5), 'gt8': r((e > 8).mean(), 5), 'max': int(e.max()),
  'touched_mad': r(np.abs(dg - dw)[touched].mean(), 3) if touched.any() else None, 'touched_gt2': r((e[touched] > 2).mean(), 4) if touched.any() else None,
  'touched_gt8': r((e[touched] > 8).mean(), 4) if touched.any() else None}))
