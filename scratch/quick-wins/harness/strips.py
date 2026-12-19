# strips.py <raw dir> <out dir> <name> region:x,y ... : per region a strip of 1:1 crops (480x320) at each scale
import sys
from PIL import Image, ImageDraw
raw, out, name = sys.argv[1:4]
scales = ['1', '0.85', '0.75', '0.67']
ims = {s: Image.open(f'{raw}/{name}_{s}.jpg').convert('RGB') for s in scales}
W, H = 480, 320
for arg in sys.argv[4:]:
    reg, xy = arg.split(':'); x, y = map(int, xy.split(','))
    strip = Image.new('RGB', (W * 4 + 30, H + 28), (20, 20, 20)); d = ImageDraw.Draw(strip)
    for i, s in enumerate(scales):
        strip.paste(ims[s].crop((x, y, x + W, y + H)), (i * (W + 10), 28))
        d.text((i * (W + 10) + 6, 8), f'scale {s}', fill=(235, 235, 235))
    strip.save(f'{out}/scale_{name}_{reg}.jpg', quality=90)
    print('wrote', reg)
