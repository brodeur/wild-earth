# python rows.py <dir> ...: one line per play.mjs run (dark.py's figures in short): frames, dark (<8), darkest, animals in
# view (max), device errors, notes left, long tasks over 250 ms after ready, the deferral's lateness (skipped frames
# median / worst, ms median / worst of the draws asked for every frame), what was built late by minute
import sys, json
from PIL import Image, ImageStat
for d in sys.argv[1:]:
    R = json.load(open(d + '/result.json')); rows = R['rows']; e = R.get('end', {})
    ms = []
    for f, st in rows:
        try: ms.append(ImageStat.Stat(Image.open(f'{d}/{f}').convert('L')).mean[0])
        except Exception: pass
    ready = dict(e.get('marks', [])).get('ready')
    long = [x for x in e.get('long', []) if ready is None or x[0] >= ready]
    iv = [st.get('inView') for f, st in rows if isinstance(st.get('inView'), int)]
    L = json.loads(R['late']) if R.get('late') else None
    lat = None
    if L:
        c = L['contiguous']; lat = f"skip med {L['skippedFramesMedian']} worst {L['skippedFramesWorst']}; contiguous ms med {c['msMedian']} worst {c['msWorst']}; closed {L['closed']}; still {L['stillSkipped']}; byMin {json.dumps(L.get('byMinute'))}"
    print(d.split('/')[-1], f"frames {len(rows)} dark {sum(1 for m in ms if m < 8)} darkest {round(min(ms), 1) if ms else None} inView max {max(iv) if iv else None} gpuErr {(e.get('gpuErr') or {}).get('n')} notes {e.get('notes')} long>250 after ready {long} late: {lat}")
