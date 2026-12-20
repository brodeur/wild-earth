# own.py gl gl_without wg wg_without: a part's change compared over the pixels the game's own change touches (the part's own pixels): their share of the frame, the mean absolute difference of the two changes, the share over 8 levels, the signed mean (a shift)
import sys, base64, io, json, numpy as np
from PIL import Image
L = lambda p: np.asarray(Image.open(io.BytesIO(base64.b64decode(open(p).read().split(',', 1)[1]))).convert('RGB')).astype(int)
gt, gn, wt, wn = [L(p) for p in sys.argv[1:5]]
dg, dw = gt - gn, wt - wn; tg = np.abs(dg).max(axis=2) > 2
e = np.abs(dg - dw)
print(json.dumps({'px': round(float(tg.mean()), 5), 'mad': round(float(e[tg].mean()), 3), 'gt8': round(float((e.max(axis=2)[tg] > 8).mean()), 4), 'signed': [round(float(v), 3) for v in (dw - dg)[tg].mean(axis=0)]}))
