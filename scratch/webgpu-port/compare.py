# compare.py A.txt B.txt out_prefix [label]: two data-URL PNG captures of the same held frame; prints JSON numbers and
# writes out_prefix_side.jpg (A | B | |A-B| x8) at half size and the worst region at 1:1.
import sys, json, base64, io
import numpy as np
from PIL import Image
def load(p):
    s = open(p).read().strip()
    return np.asarray(Image.open(io.BytesIO(base64.b64decode(s.split(',', 1)[1]))).convert('RGB')).astype(np.int16)
a, b = load(sys.argv[1]), load(sys.argv[2])
if a.shape != b.shape: print(json.dumps({'error': f'sizes {a.shape} {b.shape}'})); sys.exit(1)
d = np.abs(a - b); m = d.max(axis=2)
H, W = m.shape; B = 64
blocks = d.mean(axis=2)[:H // B * B, :W // B * B].reshape(H // B, B, W // B, B).mean(axis=(1, 3))
by, bx = np.unravel_index(np.argmax(blocks), blocks.shape)
sky = None
out = {'mad': round(float(d.mean()), 3), 'gt2': round(float((m > 2).mean()), 4), 'gt8': round(float((m > 8).mean()), 4),
       'gt32': round(float((m > 32).mean()), 5), 'max': int(m.max()),
       'worst': {'x': int(bx * B), 'y': int(by * B), 'mad': round(float(blocks[by, bx]), 2)},
       'rows': [round(float(d[i * H // 8:(i + 1) * H // 8].mean()), 2) for i in range(8)]}
print(json.dumps(out))
pre = sys.argv[3]
heat = np.clip(d * 8, 0, 255).astype(np.uint8)
side = np.concatenate([a.astype(np.uint8), b.astype(np.uint8), heat], axis=1)
Image.fromarray(side).resize((side.shape[1] // 2, side.shape[0] // 2), Image.LANCZOS).save(pre + '_side.jpg', quality=82)
y0, x0 = max(0, by * B - 96), max(0, bx * B - 96)
crop = np.concatenate([a[y0:y0 + 256, x0:x0 + 256], b[y0:y0 + 256, x0:x0 + 256], heat[y0:y0 + 256, x0:x0 + 256]], axis=1).astype(np.uint8)
Image.fromarray(crop).save(pre + '_worst.png')
