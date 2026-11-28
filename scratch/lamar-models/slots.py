"""Rewrite the Lamar tile's client/fauna.json from its research and the model registry (pipeline/fauna_slots.py), and say what changed."""
import json, sys
sys.path.insert(0, '.')
from pipeline.config import Tile
from pipeline.fauna_slots import fauna_slots
t = Tile(12, True, 557, 4964)
p = t.path('client/fauna.json')
old = json.loads(p.read_text())
fauna_slots(t)
new = json.loads(p.read_text())
o = {s['code']: s for s in old['slots']}; n = {s['code']: s for s in new['slots']}
for c in sorted(set(o) | set(n)):
    if c not in o or c not in n:
        print(c, 'added' if c in n else 'removed'); continue
    d = [k for k in sorted(set(o[c]) | set(n[c])) if o[c].get(k) != n[c].get(k)]
    if d:
        print(c, {k: (o[c].get(k), n[c].get(k)) for k in d})
for k in old:
    if k != 'slots' and old[k] != new.get(k): print('top', k, 'changed')
print('slots', len(old['slots']), '->', len(new['slots']), '; with a model', sum(1 for s in new['slots'] if s.get('model')))
