# whole.py OUT name suffix module ...: whole.sh's numbers in one pass. For the page's backend (suffix '' WebGPU, '_gl1'
# the fallback): the whole frame against the game's (compare.py's mad, gt8, max, and its side-by-side), and per module the
# frame without it against the game's without it, and the module's own change in each compared (treedelta.py's numbers:
# the share of the frame it touches, the difference over those pixels, signed, and over 8 x 8 blocks).
import sys, json, base64, io, os, subprocess
import numpy as np
from PIL import Image
OUT, name, suf = sys.argv[1], sys.argv[2], sys.argv[3]
mods = sys.argv[4:]
L = lambda p: np.asarray(Image.open(io.BytesIO(base64.b64decode(open(p).read().split(',', 1)[1]))).convert('RGB')).astype(int)
f = lambda tag: os.path.join(OUT, f'{name}_{tag}.txt')
r = lambda v, n=3: round(float(v), n)
def frame(a, b):
    d = np.abs(a - b); m = d.max(axis=2)
    return {'mad': r(d.mean()), 'gt8': r((m > 8).mean(), 4), 'max': int(m.max())}
def change(gt, gn, wt, wn):
    dg, dw = gt - gn, wt - wn
    tg, tw = np.abs(dg).max(axis=2) > 2, np.abs(dw).max(axis=2) > 2
    t = tg | tw
    if not t.any(): return {'px': 0.0}
    e = np.abs(dg - dw)
    H, W = t.shape[0] // 8 * 8, t.shape[1] // 8 * 8
    sd = ((dw - dg).mean(axis=2))[:H, :W].reshape(H // 8, 8, W // 8, 8).mean(axis=(1, 3)); mm = t[:H, :W].reshape(H // 8, 8, W // 8, 8).any(axis=(1, 3))
    return {'px': r(t.mean(), 4), 'px_gl': r(tg.mean(), 4), 'px_wg': r(tw.mean(), 4), 'mad': r(e[t].mean()), 'gt8': r((e.max(axis=2)[t] > 8).mean(), 4),
            'signed': [r(v) for v in (dw - dg)[t].mean(axis=0)], 'block8': r(np.abs(sd[mm]).mean())}
gl, wg = L(f('gl')), L(f('wg' + suf))
print(json.dumps({'frame': frame(gl, wg)}))
subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'compare.py'), f('gl'), f('wg' + suf), os.path.join(OUT, name + (suf or '_wg'))], stdout=subprocess.DEVNULL)
for m in mods:
    a, b = f('gl_no' + m), f('wg' + suf + '_no' + m)
    if not (os.path.exists(a) and os.path.exists(b)): print(json.dumps({m: 'not captured'})); continue
    gn, wn = L(a), L(b)
    print(json.dumps({m: {'without': frame(gn, wn), 'change': change(gl, gn, wg, wn)}}))
