# shdelta.py gl_sh gl_ns wg_sh wg_ns: what the shadows change in each renderer's frame, and how far the two changes differ
import sys, base64, io, json, numpy as np
from PIL import Image
L=lambda p: np.asarray(Image.open(io.BytesIO(base64.b64decode(open(p).read().split(',',1)[1]))).convert('RGB')).astype(int)
gs,gn,ws,wn=[L(p) for p in sys.argv[1:5]]
dg, dw = gs-gn, ws-wn
sh = np.abs(dg).max(axis=2) > 2
e = np.abs(dg-dw).max(axis=2)
print(json.dumps({'shadowed_px_gl': round(float(sh.mean()),4), 'shadowed_px_wg': round(float((np.abs(dw).max(axis=2)>2).mean()),4),
  'mean_change_gl': round(float(np.abs(dg).mean()),3), 'mean_change_wg': round(float(np.abs(dw).mean()),3),
  'diff_of_changes_mad': round(float(np.abs(dg-dw).mean()),4), 'gt2': round(float((e>2).mean()),5), 'gt8': round(float((e>8).mean()),5), 'max': int(e.max()),
  'in_shadow_px_mad': round(float(np.abs(dg-dw)[sh].mean()),3) if sh.any() else None}))
