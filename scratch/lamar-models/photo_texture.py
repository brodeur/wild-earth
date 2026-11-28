"""One texture refine from the species' most typical photo (pipeline.fauna_models.photo_rung, 10 credits): kept by its rule."""
import json, sys
sys.path.insert(0, '.')
from pipeline import fauna_models as fm
code, tile = sys.argv[1], 'utm12n_557_4964'
slot = {s['code']: s for s in json.loads(open(f'tiles/{tile}/client/fauna.json').read())['slots']}.get(code)
bal = fm.balance()
assert bal is not None and bal - 10 >= 300
rec = fm.photo_rung(code, tile, 'texture', slot)
print(json.dumps({k: rec.get(k) for k in ('credits', 'job', 'kept', 'before', 'after', 'likeness', 'error', 'reference')}, indent=1)[:3000])
print('balance', fm.balance())
