# python dark.py <outdir> [sheets]: play.mjs's run read: each screenshot's mean (0-255, grey), the dark ones (under 8)
# with the row's counters, a summary of the counters over the run, and with `sheets` contact sheets of every frame
# (8 x 6 a sheet, 240 px wide, the frame's number and mean on each) into <outdir>/sheet_<n>.jpg to look at
import sys, json
from PIL import Image, ImageStat, ImageDraw
d = sys.argv[1]
R = json.load(open(d + '/result.json'))
rows = R['rows']
means = []
for f, st in rows:
    try:
        im = Image.open(f'{d}/{f}').convert('L'); m = ImageStat.Stat(im).mean[0]
    except Exception:
        m = None
    means.append(m)
dark = [(i, rows[i][0], round(m, 1), rows[i][1]) for i, m in enumerate(means) if m is not None and m < 8]
print('frames', len(rows), 'dark (<8)', len(dark))
for x in dark[:40]: print('  DARK', x)
lo = sorted([(m, i) for i, m in enumerate(means) if m is not None])[:5]
print('darkest', [(round(m, 1), rows[i][0], rows[i][1].get('step'), rows[i][1].get('form')) for m, i in lo])
def col(k): return [st.get(k) for f, st in rows if st.get(k) is not None]
for k in ('inView', 'n', 'calls', 'geo', 'tex', 'deferred', 'ap', 'gpuErr', 'notes', 'lateOpen', 'walked', 'midRebuilds'):
    v = col(k)
    if v and all(isinstance(x, (int, float)) for x in v): print(f'{k}: first {v[0]} last {v[-1]} min {min(v)} max {max(v)}')
forms = []
for f, st in rows:
    fm = (st.get('step'), st.get('form'), st.get('title'))
    if not forms or forms[-1][0] != fm: forms.append([fm, f])
print('forms', forms[:20])
ch = []
for f, st in rows:
    c = st.get('chunk')
    if c and (not ch or ch[-1][0] != c): ch.append([c, f, st.get('t'), st.get('walked'), st.get('step')])
print('chunks', ch)
print('steps', R.get('steps'))
print('late', R.get('late'))
e = R.get('end', {})
print('long>250', e.get('long')); print('gpuErr', e.get('gpuErr')); print('notes', e.get('notes')); print('lost', e.get('lost'))
print('logs', R.get('logs', [])[:8])
if len(sys.argv) > 2:
    W = 240; per = 48
    for s in range(0, len(rows), per):
        sel = list(range(s, min(s + per, len(rows))))
        ims = []
        for i in sel:
            try: ims.append(Image.open(f'{d}/{rows[i][0]}').convert('RGB'))
            except Exception: ims.append(Image.new('RGB', (W, 160)))
        h = int(W * ims[0].height / ims[0].width)
        S = Image.new('RGB', (W * 8, h * ((len(ims) + 7) // 8)))
        for k, im in enumerate(ims):
            t = im.resize((W, h)); i = sel[k]
            ImageDraw.Draw(t).text((4, 4), f"{i} {round(means[i] or 0)} {rows[i][1].get('form') or rows[i][1].get('title') or ''} v{rows[i][1].get('inView', '')}", fill=(255, 255, 0))
            S.paste(t, ((k % 8) * W, (k // 8) * h))
        S.save(f'{d}/sheet_{s // per:02d}.jpg', quality=70)
