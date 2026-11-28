import json, sys
from pyproj import Transformer
from PIL import Image, ImageDraw
d = json.load(open(sys.argv[1]))
t = Transformer.from_crs(4326, 32650, always_xy=True)
X0, Y0, X1, Y1, S = 274, 482, 322, 526, 20   # km, px per km
im = Image.new("RGB", ((X1 - X0) * S, (Y1 - Y0) * S), "white"); dr = ImageDraw.Draw(im)
P = lambda x, y: ((x / 1000 - X0) * S, (Y1 - y / 1000) * S)
for k in range(X0, X1, 2):
    dr.line([((k - X0) * S, 0), ((k - X0) * S, im.height)], fill=(225, 225, 225)); dr.text(((k - X0) * S + 2, 2), str(k), fill=(120, 120, 120))
for k in range(Y0, Y1, 2):
    dr.line([(0, (Y1 - k) * S), (im.width, (Y1 - k) * S)], fill=(225, 225, 225)); dr.text((2, (Y1 - k) * S + 2), str(k), fill=(120, 120, 120))
kinds = {}
for e in d["elements"]:
    tg = e.get("tags", {})
    geoms = [e["geometry"]] if "geometry" in e else [m["geometry"] for m in e.get("members", []) if "geometry" in m]
    for g in geoms:
        pts = [P(*t.transform(p["lon"], p["lat"])) for p in g]
        if tg.get("boundary") == "administrative":
            c, lw, k = ("red", 3, "admin" + tg.get("admin_level", "?"))
        elif tg.get("boundary"):
            c, lw, k = ("green", 2, "park:" + tg.get("name", "?"))
        elif "highway" in tg:
            c, lw, k = ("black", 1, "highway")
        elif "waterway" in tg:
            c, lw, k = ("blue", 2, "river:" + tg.get("name", "?"))
        else:
            c, lw, k = ("orange", 1, "landuse:" + tg.get("landuse", "?"))
        kinds[k] = kinds.get(k, 0) + 1
        dr.line(pts, fill=c, width=lw)
print(sorted(kinds.items(), key=lambda kv: -kv[1])[:40])
for (x0, y0, col) in [(291, 498, "magenta"), (292, 496, "cyan"), (293, 497, "purple")]:
    a = P(x0 * 1000, (y0 + 10) * 1000); b = P((x0 + 10) * 1000, y0 * 1000)
    dr.rectangle([a, b], outline=col, width=3); dr.text((a[0] + 4, b[1] - 14), f"{x0}_{y0}", fill=col)
kx, ky = P(*t.transform(115.158, 4.547)); dr.ellipse([kx - 6, ky - 6, kx + 6, ky + 6], fill="red")
im.save(sys.argv[2])
