import sys
sys.path.insert(0, '.')
from pipeline import reference_photos as rp
for code in sys.argv[1:]:
    d = rp.find(code, tile='utm12n_557_4964', refresh=True, n=20)
    r = rp.ranked(code, skip=set(), n=3, use='texture')
    print(code, d.get('plan'), len(d['candidates']), 'candidates; texture picks', [(c['id'], c.get('licence'), c.get('file_crop')) for c in r], flush=True)
