"""DEM and WorldCover over candidate corners (read-only: nothing is written into tiles/)."""
import numpy as np, sys
from PIL import Image
from pipeline.config import Tile
from pipeline import fetch_global as fg
dems = {}
for x0, y0 in [(289, 497), (299, 497)]:   # two cells side by side: 289-309 km
    t = Tile.from_id(f"utm50n_{x0}_{y0}")
    dems[x0] = (fg.copernicus_dem(t, 30.0), fg.worldcover(t, 30.0))
dem = np.hstack([dems[289][0], dems[299][0]]); wc = np.hstack([dems[289][1], dems[299][1]])
np.save("scratch/brunei-tile/dl/dem_289_497_20x10.npy", dem); np.save("scratch/brunei-tile/dl/wc_289_497_20x10.npy", wc)
print(dem.shape, float(np.nanmin(dem)), float(np.nanmax(dem)))
print("worldcover classes", dict(zip(*[a.tolist() for a in np.unique(wc, return_counts=True)])))
iy, ix = np.unravel_index(np.nanargmax(dem), dem.shape)
print("highest", 289 + ix * .03, 507 - iy * .03, dem[iy, ix])
gy, gx = np.gradient(dem, 30.0)
hs = np.clip(0.5 + 0.5 * (-gx * 0.7 + gy * 0.7) / np.sqrt(1 + gx**2 + gy**2) * 2, 0, 1)
rgb = np.stack([hs * 255] * 3, -1).astype(np.uint8)
rgb[(wc != 10)] = (rgb[(wc != 10)] * 0.4 + np.array([255, 60, 0]) * 0.6).astype(np.uint8)
rgb[(wc == 80)] = (40, 80, 255)
Image.fromarray(rgb).resize((dem.shape[1] * 2, dem.shape[0] * 2)).save("scratch/brunei-tile/dem_pick.png")
# per candidate 10 km window: relief, non-forest share
for x0 in range(289, 300):
    c0 = int((x0 - 289) / .03); w = dem[:, c0:c0 + 333]; k = wc[:, c0:c0 + 333]
    print(x0, "min %.0f max %.0f mean %.0f  non-tree %.2f%%  water %.2f%%" % (np.nanmin(w), np.nanmax(w), np.nanmean(w), 100 * np.mean(k != 10), 100 * np.mean(k == 80)))
