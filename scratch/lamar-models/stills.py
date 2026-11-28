"""The species chips' stills for this lane's models only (pipeline/stills.py stills_for on those slots), then the tile's
report from the plan of every slot (nothing else rendered: five older Lamar models' stills are older than their models,
which is another lane's to refresh)."""
import json, sys
sys.path.insert(0, '.')
from pipeline.config import Tile, write_json, now_iso
from pipeline import stills as st
LANE = set(sys.argv[1:])
t = Tile.from_id('utm12n_557_4964')
slots = st.tile_slots(t)
mine = [s for s in slots if s['code'] in LANE]
rep = st.stills_for(mine, log=print)
print('rendered', rep['rendered'], 'failed', rep['failed'])
full = st.stills_for(slots, dry_run=True, log=print)   # the plan of every slot: what each chip shows now
stale = [c for c, v in full['chips'].items() if v['how'] == 'model' and c not in LANE and c in [i for i in full['chips']]]
write_json(t.dir / 'fauna' / 'stills.json', {"format": 1, "generated": now_iso(), "generator": "pipeline/stills.py",
    "note": "Per fauna.json slot: the still its chip shows (client/assets/opening/<file>) and how it was made "
            "(model: its own model rendered; stand_in: its kin's still; tinted: its kin's body tinted; static: "
            "the client's own species; missing: none, the chip shows the kin's still or a glyph).", **full,
    "rendered": rep['rendered'], "failed": rep['failed']})
print(full['counts'])
