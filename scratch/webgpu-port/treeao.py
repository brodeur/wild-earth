# treeao.py gl wg: the contact-AO maps read back by treeao_gl.js / treeao_wg.js (512 x 512, R and G), compared as stored and rows flipped
import sys, json, base64, numpy as np
def L(p):
    d = json.load(open(p)); a = np.frombuffer(base64.b64decode(d.pop('b64')), dtype=np.float32).reshape(512, 512, 2); return d, a
dg, g = L(sys.argv[1]); dw, w = L(sys.argv[2])
print({k: v for k, v in dg.items() if k != 'm'}, dw)
for name, ww in [('as is', w), ('rows flipped', w[::-1])]:
    e = np.abs(g - ww); on = (g[..., 0] > 1e-3) | (ww[..., 0] > 1e-3)
    print(name, 'covered texels gl/wg', round(float((g[..., 0] > 1e-3).mean()), 4), round(float((ww[..., 0] > 1e-3).mean()), 4),
          'max |d| R,G', e[..., 0].max(), e[..., 1].max(), 'mean |d| R on covered', float(e[..., 0][on].mean()) if on.any() else None,
          'texels |dR|>0.01', int((e[..., 0] > 0.01).sum()), 'mean R gl', float(g[..., 0].mean()))
