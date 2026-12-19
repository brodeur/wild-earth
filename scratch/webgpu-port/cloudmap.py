# cloudmap.py gl.txt wg.txt: the two baked cloud shadow maps (cloudmap.sh), compared
import sys, json, base64, numpy as np
a, b = [np.frombuffer(base64.b64decode(json.load(open(p))['data']), np.uint8).astype(int).reshape(768, 768) for p in sys.argv[1:3]]
d = b - a
print(json.dumps({'mean_gl': round(a.mean(), 2), 'mean_wg': round(b.mean(), 2), 'mad': round(np.abs(d).mean(), 3), 'max': int(np.abs(d).max()),
                  'gt2': round(float((np.abs(d) > 2).mean()), 4), 'flipY_mad': round(np.abs(b[::-1] - a).mean(), 3)}))
