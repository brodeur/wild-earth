"""The lane's ledger: every Meshy job of this run (job.json files made since the lane's first job), by species."""
import json, glob, sys
sys.path.insert(0, '.')
START = '2026-11-28T00:00'   # UTC; the goose's preview was the first
rows = []
for p in glob.glob('library/animals/jobs/*/*/job.json'):
    d = json.load(open(p)); ts = d.get('timestamps') or {}
    t = sorted(str(v) for v in ts.values() if v)
    if not t or t[0] < START: continue
    rows.append((t[0], p.split('/')[3], d.get('mode'), d.get('credits_charged') or 0, p.split('/')[4][:8], d.get('status'), d.get('balance_after')))
rows.sort()
reg = json.load(open('library/animals/models.json'))['species']
by = {}
for t, sp, mode, c, job, st, bal in rows:
    by.setdefault(sp, []).append((mode, c, job, st))
tot = 0
for sp, js in sorted(by.items(), key=lambda kv: min(r[0] for r in rows if r[1] == kv[0])):
    c = sum(j[1] for j in js); tot += c
    a = (reg.get(sp) or {}).get('acceptance') or {}
    print(f"{sp:26s} {c:4d}  {' '.join(f'{m}:{cc}' for m, cc, _, _ in js):44s} served={a.get('served')} {'; '.join(a.get('rule', {}).get('why') or [])[:80]}")
print('total', tot, 'credits over', len(rows), 'jobs; last balance_after', rows[-1][-1] if rows else None)
