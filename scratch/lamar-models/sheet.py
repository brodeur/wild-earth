"""A contact sheet of captures: sheet.py out.jpg name1 name2 ... (from scratch/lamar-models/captures/, 2 across)."""
import sys
from PIL import Image, ImageDraw
out, names = sys.argv[1], sys.argv[2:]
C = 'scratch/lamar-models/captures/'
ims = []
for n in names:
    try: ims.append((n, Image.open(C + n + '.jpg')))
    except OSError: pass
w = 800; cols = 2 if len(ims) > 1 else 1
tiles = [(n, im.resize((w, int(im.height * w / im.width)))) for n, im in ims]
h = tiles[0][1].height
sheet = Image.new('RGB', (w * cols, h * ((len(tiles) + cols - 1) // cols)), 'white')
for i, (n, im) in enumerate(tiles):
    sheet.paste(im, ((i % cols) * w, (i // cols) * h))
    ImageDraw.Draw(sheet).text(((i % cols) * w + 8, (i // cols) * h + 6), n.replace('world_', '').replace('_', ' '), fill='white')
sheet.save(out, quality=86)
