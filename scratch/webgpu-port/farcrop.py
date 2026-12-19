# farcrop.py gl gl_off wg wg_off out.png [size]: where the far tier changes the frame (either renderer), the window of
# SIZE px holding most of its pixels, as client | page | |client - page| x8, at 2x; prints the window and the share of the
# far tier's pixels whose difference is over 8 that sit on an edge (a neighbour in the client's frame more than 8 away)
import sys, base64, io, json, numpy as np
from PIL import Image
L = lambda p: np.asarray(Image.open(io.BytesIO(base64.b64decode(open(p).read().split(',', 1)[1]))).convert('RGB')).astype(int)
g, go, w, wo = [L(p) for p in sys.argv[1:5]]; S = int(sys.argv[6]) if len(sys.argv) > 6 else 200
m = (np.abs(g - go).max(axis=2) > 2) | (np.abs(w - wo).max(axis=2) > 2)
H, W = m.shape; best = (0, 0, 0)
ii = np.cumsum(np.cumsum(np.pad(m, ((1, 0), (1, 0))).astype(int), 0), 1)
for y in range(0, H - S, 16):
  for x in range(0, W - S, 16):
    c = ii[y + S, x + S] - ii[y, x + S] - ii[y + S, x] + ii[y, x]
    if c > best[0]: best = (c, y, x)
_, y, x = best
d = np.abs(g - w).max(axis=2)
nb = np.zeros_like(d, dtype=bool)
for dy in (-1, 0, 1):
  for dx in (-1, 0, 1):
    if dy or dx: nb |= np.abs(np.roll(np.roll(g, dy, 0), dx, 1) - g).max(axis=2) > 8
big = m & (d > 8)
print(json.dumps({'window': [x, y, S], 'far_px': int(m.sum()), 'over8': int(big.sum()), 'over8_on_edge': round(float((big & nb).sum() / max(1, big.sum())), 3), 'far_px_on_edge': round(float((m & nb).sum() / max(1, m.sum())), 3),
  'signed_mean_over_far': [round(float(v), 3) for v in (w - g)[m].mean(axis=0)]}))
cr = lambda a: a[y:y + S, x:x + S]
side = np.concatenate([cr(g), cr(w), np.clip(cr(np.abs(g - w)) * 8, 0, 255)], axis=1).astype(np.uint8)
Image.fromarray(side).resize((side.shape[1] * 2, side.shape[0] * 2), Image.NEAREST).save(sys.argv[5])
