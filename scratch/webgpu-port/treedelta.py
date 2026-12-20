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
def blk(d, m, B=8):   # |mean signed difference| per B x B block, over the blocks holding a pixel of m
  H, W = d.shape[0] // B * B, d.shape[1] // B * B
  sd = ((dw - dg).mean(axis=2))[:H, :W].reshape(H // B, B, W // B, B).mean(axis=(1, 3)); mm = m[:H, :W].reshape(H // B, B, W // B, B).any(axis=(1, 3))
  return np.abs(sd[mm]).mean()
print(json.dumps({'tree_px_gl': r(tg.mean()), 'tree_px_wg': r(tw.mean()), 'mean_change_gl': r(np.abs(dg).mean(), 3), 'mean_change_wg': r(np.abs(dw).mean(), 3),
  'diff_mad': r(np.abs(dg - dw).mean()), 'gt2': r((e > 2).mean(), 5), 'gt8': r((e > 8).mean(), 5), 'max': int(e.max()),
  'touched_mad': r(np.abs(dg - dw)[touched].mean(), 3) if touched.any() else None, 'touched_gt2': r((e[touched] > 2).mean(), 4) if touched.any() else None,
  'touched_gt8': r((e[touched] > 8).mean(), 4) if touched.any() else None,
  # the signed difference over the touched pixels (a colour shift shows here, the edge and alpha-to-coverage classes
  # average out), and the two changes compared over 8 x 8 blocks that hold a touched pixel
  'touched_signed': [r(v, 3) for v in (dw - dg)[touched].mean(axis=0)] if touched.any() else None,
  'block8_mad': r(blk(np.abs((dw - dg).mean(axis=2)), touched), 3) if touched.any() else None}))
