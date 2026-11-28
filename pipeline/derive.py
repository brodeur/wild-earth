"""Derived products for viewers: hillshade, Terrain-RGB, rasterised mask, imagery PNG.

Analysis happens on the metric UTM grid (gradients, buffers); the PNGs are then warped
to a WGS84 grid covering `bounds_wgs84` so web viewers can drape them on a plain
lon/lat bounding box with no residual rotation.
"""
from __future__ import annotations

import json

import numpy as np
import rasterio
from PIL import Image
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject
from shapely.geometry import shape
from shapely.ops import transform as shp_transform

from .config import TILE_SIZE_M, Tile

Image.MAX_IMAGE_PIXELS = None


def _dem(tile: Tile):
    # The water step (pipeline/water.py) carves the channels' banks and the pond basins into terrain/dem_banked.tif;
    # the client's heights come from that copy when it exists, so a later derive keeps the banks.
    banked = tile.path("terrain/dem_banked.tif")
    with rasterio.open(banked if banked.exists() else tile.path("terrain/dem.tif")) as src:
        data = src.read(1)
        nodata = src.nodata
        res = src.res[0]
        transform = src.transform
    mask = data == nodata
    if mask.any():
        data = data.copy()
        data[mask] = data[~mask].mean()
    return data.astype("float64"), res, transform


def _to_wgs84(arr: np.ndarray, src_transform, tile: Tile, resampling, fill=0, size=None):
    """Warp a tile-CRS array (2D or bands-first 3D) onto a WGS84 grid over bounds_wgs84."""
    w, s, e, n = tile.bounds_wgs84
    bands = arr if arr.ndim == 3 else arr[None]
    size = size or bands.shape[-1]
    dst = np.full((bands.shape[0], size, size), fill, dtype=bands.dtype)
    dst_transform = from_bounds(w, s, e, n, size, size)
    for i in range(bands.shape[0]):
        reproject(bands[i], dst[i], src_transform=src_transform, src_crs=tile.crs,
                  dst_transform=dst_transform, dst_crs="EPSG:4326", resampling=resampling,
                  src_nodata=None, dst_nodata=fill)
    return dst if arr.ndim == 3 else dst[0]


def _coverage(tile: Tile, shape_, src_transform) -> np.ndarray:
    """Alpha mask: which WGS84 pixels fall inside the rotated UTM square."""
    ones = np.full(shape_, 255, "uint8")
    return _to_wgs84(ones, src_transform, tile, Resampling.nearest, fill=0)


def _meta(path, tile: Tile, size, extra) -> dict:
    return {"path": path, "kind": "raster", "crs": "EPSG:4326", "bounds": list(tile.bounds_wgs84),
            "pixels": size, **extra}


def hillshade(tile: Tile, azimuth=315.0, altitude=45.0) -> dict:
    z, res, tr = _dem(tile)
    dy, dx = np.gradient(z, res)
    slope = np.arctan(np.hypot(dx, dy))
    aspect = np.arctan2(-dx, dy)
    az, alt = np.radians(azimuth), np.radians(altitude)
    shade = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)
    img = (np.clip(shade, 0, 1) * 255).astype("uint8")
    warped = _to_wgs84(img, tr, tile, Resampling.bilinear, fill=0)
    alpha = _coverage(tile, img.shape, tr)
    Image.fromarray(np.dstack([warped, warped, warped, alpha]), "RGBA").save(
        tile.path("terrain/hillshade.png"), optimize=True)
    return _meta("terrain/hillshade.png", tile, warped.shape[0],
                 {"derived_from": "terrain.dem", "params": {"azimuth": azimuth, "altitude": altitude}})


def terrain_rgb(tile: Tile) -> dict:
    """Mapbox Terrain-RGB: height = -10000 + (R*65536 + G*256 + B) * 0.1."""
    z, res, tr = _dem(tile)
    zw = _to_wgs84(z.astype("float32"), tr, tile, Resampling.bilinear, fill=np.nan)
    cover = _coverage(tile, z.shape, tr) > 0
    # Outside the rotated square there is no data; hold the edge value so the mesh stays flat.
    zw = np.where(cover & np.isfinite(zw), zw, float(np.nanmin(zw[cover])) if cover.any() else 0)
    v = np.round((zw + 10000) / 0.1).astype("int64")
    rgb = np.stack([(v >> 16) & 255, (v >> 8) & 255, v & 255], axis=-1).astype("uint8")
    Image.fromarray(rgb, "RGB").save(tile.path("terrain/terrain_rgb.png"), optimize=True)
    return _meta("terrain/terrain_rgb.png", tile, rgb.shape[0],
                 {"derived_from": "terrain.dem", "encoding": "mapbox-terrain-rgb",
                  "elevation_range_m": [float(zw.min()), float(zw.max())]})


def mask_raster(tile: Tile) -> dict:
    z, res, tr = _dem(tile)
    with open(tile.path("footprint/mask.geojson")) as f:
        fc = json.load(f)
    to_tile = Transformer.from_crs("EPSG:4326", tile.crs, always_xy=True).transform
    shapes = []
    for feat in fc["features"]:
        g = shp_transform(to_tile, shape(feat["geometry"]))
        buf = feat["properties"].get("buffer_m") or 0
        if g.geom_type in ("LineString", "MultiLineString") or buf:
            g = g.buffer(max(buf, res / 2))
        if not g.is_empty:
            shapes.append((g, 255))
    arr = (rasterize(shapes, out_shape=z.shape, transform=tr, fill=0, dtype="uint8")
           if shapes else np.zeros(z.shape, "uint8"))
    warped = _to_wgs84(arr, tr, tile, Resampling.nearest, fill=0)
    Image.fromarray(warped).save(tile.path("footprint/mask.png"), optimize=True)
    return _meta("footprint/mask.png", tile, warped.shape[0],
                 {"derived_from": "footprint.mask", "masked_fraction": float((arr > 0).mean())})


def naip_png(tile: Tile, max_px=2500) -> dict:
    with rasterio.open(tile.path("imagery/naip.tif")) as src:
        data = src.read()
        tr = src.transform
    size = min(max_px, data.shape[-1])
    warped = _to_wgs84(data, tr, tile, Resampling.bilinear, fill=0, size=size)
    alpha = _to_wgs84(np.full(data.shape[1:], 255, "uint8"), tr, tile, Resampling.nearest, 0, size)
    img = np.dstack([np.moveaxis(warped, 0, -1), alpha])
    Image.fromarray(img, "RGBA").save(tile.path("imagery/naip.png"), optimize=True)
    return _meta("imagery/naip.png", tile, size, {"derived_from": "imagery.naip"})


def _habitat_rgba(tile: Tile, rel: str, size: int) -> np.ndarray:
    from .habitat import COLORS
    with rasterio.open(tile.path(rel)) as src:
        hab = src.read(1)
        tr = src.transform
    warped = _to_wgs84(hab, tr, tile, Resampling.nearest, fill=0, size=size)
    rgba = np.zeros((size, size, 4), "uint8")
    for code, rgb in COLORS.items():
        m = warped == code
        rgba[m, :3] = rgb
        rgba[m, 3] = 255
    return rgba


def habitat_png(tile: Tile, size=668) -> dict:
    out = {}
    for name, rel in (("habitat", "vegetation/habitat.tif"), ("habitat_present", "vegetation/habitat_present.tif")):
        rgba = _habitat_rgba(tile, rel, size)
        Image.fromarray(rgba, "RGBA").save(tile.path(f"vegetation/{name}.png"), optimize=True)
        out[f"vegetation.{name}_png"] = _meta(f"vegetation/{name}.png", tile, size, {"derived_from": f"vegetation.{name}"})
    return out


def rewilded_texture(tile: Tile) -> dict:
    """Hillshade modulated by rewilded habitat color: the 'no humans' map."""
    hs = np.asarray(Image.open(tile.path("terrain/hillshade.png")).convert("RGBA"))
    size = hs.shape[0]
    hab = _habitat_rgba(tile, "vegetation/habitat.tif", size).astype("float32")
    shade = hs[..., 0:1].astype("float32") / 255.0
    rgb = (hab[..., :3] * (0.35 + 0.75 * shade)).clip(0, 255).astype("uint8")
    alpha = np.minimum(hs[..., 3], hab[..., 3].astype("uint8"))
    Image.fromarray(np.dstack([rgb, alpha]), "RGBA").save(tile.path("terrain/rewilded.png"), optimize=True)
    return _meta("terrain/rewilded.png", tile, size, {"derived_from": ["terrain.hillshade", "vegetation.habitat"]})


# ---------------------------------------------------------------------------
# Client rasters: the same products on the metric tile grid (no WGS84 warp), so a
# game client can work in tile-local meters. Written under <tile>/client/.
# ---------------------------------------------------------------------------

def _hillshade_array(z: np.ndarray, res: float, azimuth=315.0, altitude=45.0) -> np.ndarray:
    dy, dx = np.gradient(z, res)
    slope = np.arctan(np.hypot(dx, dy))
    aspect = np.arctan2(-dx, dy)
    az, alt = np.radians(azimuth), np.radians(altitude)
    shade = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)
    return np.clip(shade, 0, 1)


# Roads are decayed, not erased: ten years on, a paved road is a linear clearing of cracked
# pavement with grass in the seams and shrubs creeping in from the verge.
ROAD_SKIP = ("path", "footway", "steps", "cycleway", "bridleway")
ROAD_RINGS = 6     # verge falloff steps beyond the pavement edge
# Half-widths (m) per OSM way for the decayed pavement. OSM's mapping widths in fetch_osm are
# generous (they size the erase mask); a decayed road only keeps its actual paved width.
DECAY_HALF_WIDTH = {"motorway": 8, "motorway_link": 4, "trunk": 7, "trunk_link": 4, "primary": 6, "primary_link": 3.5,
                    "secondary": 5, "secondary_link": 3, "tertiary": 4.5, "residential": 3.5, "unclassified": 3.5,
                    "living_street": 3, "service": 2.5, "track": 2}
ROAD_VERGE = 136   # weight at the verge's inner edge, just below the client's pavement threshold
# Inside the dense-urban mask (pipeline/urban.py) the street grid is gone: no pavement, no verge. Freeways
# (and their ramps) are graded and wide enough to stay clearings there too.
URBAN_KEPT_ROADS = ("motorway", "trunk")


def _rasterize_roads(geoms, bufs, scale, z_shape, tr) -> np.ndarray:
    import shapely
    if not len(geoms):
        return np.zeros(z_shape, "uint8")
    shapes = []
    for k in range(ROAD_RINGS, -1, -1):          # outermost ring first; later (higher) values overwrite
        frac = k / ROAD_RINGS
        rings = shapely.buffer(geoms, bufs * (1 + 2 * frac))
        vals = np.round((255 if k == 0 else ROAD_VERGE * (1 - (k - 1) / ROAD_RINGS)) * scale).astype(int)
        shapes += [(g, int(v)) for g, v in zip(rings, vals) if v > 0]
    shapes.sort(key=lambda gv: gv[1])            # rasterize draws in order: the highest weight wins
    return rasterize(shapes, out_shape=z_shape, transform=tr, fill=0, dtype="uint8")


def _road_weights(tile: Tile, z_shape, res: float, tr, urban: np.ndarray | None = None):
    """(weight 0..255, major mask) on the DEM grid, or None without a footprint mask.

    Pavement (buffer_m) is 255; the verge beyond it (another 2x buffer_m) starts just under the
    client's pavement threshold (140) and falls linearly to 0, so "> 140" means pavement exactly.
    Tracks count at half weight. Major = motorway..secondary and their links, for the pavement tone.
    `urban` (bool, the DEM grid): there every road but URBAN_KEPT_ROADS weighs 0, pavement and verge,
    including the verge of a street outside that reaches in. Freeways and all roads outside are drawn
    as before: the two sets are rasterised apart and the per-pixel maximum taken, which is what the
    single sorted pass gives."""
    import shapely
    p = tile.dir / "footprint/mask.geojson"
    if not p.exists():
        return None
    with open(p) as f:
        fc = json.load(f)
    to_tile = Transformer.from_crs("EPSG:4326", tile.crs, always_xy=True).transform
    geoms, bufs, scale, major, kept = [], [], [], [], []
    for feat in fc["features"]:
        pr = feat.get("properties") or {}
        hw = pr.get("highway")
        if pr.get("class") != "road" or hw in ROAD_SKIP:
            continue
        g = shp_transform(to_tile, shape(feat["geometry"]))
        if g.is_empty:
            continue
        geoms.append(g)
        bufs.append(max(DECAY_HALF_WIDTH.get(hw, pr.get("buffer_m") or 0), res / 2))
        scale.append(0.5 if hw == "track" else 1.0)
        major.append((hw or "").removesuffix("_link") in MAJOR_ROADS)
        kept.append((hw or "").removesuffix("_link") in URBAN_KEPT_ROADS)
    if not geoms:
        return np.zeros(z_shape, "uint8"), np.zeros(z_shape, bool)
    geoms, bufs, scale = np.array(geoms, dtype=object), np.array(bufs), np.array(scale)
    mj, kp = np.array(major), np.array(kept)

    def majors(sel):
        return (rasterize([(g, 1) for g in shapely.buffer(geoms[sel], bufs[sel] * 3)], out_shape=z_shape,
                          transform=tr, fill=0, dtype="uint8").astype(bool) if sel.any() else np.zeros(z_shape, bool))

    if urban is None or not urban.any():
        return _rasterize_roads(geoms, bufs, scale, z_shape, tr), majors(mj)
    w = np.maximum(_rasterize_roads(geoms[kp], bufs[kp], scale[kp], z_shape, tr),
                   np.where(urban, 0, _rasterize_roads(geoms[~kp], bufs[~kp], scale[~kp], z_shape, tr)).astype("uint8"))
    return w, majors(mj & kp) | (majors(mj & ~kp) & ~urban)


def _road_cells(tile: Tile, z_shape, res: float, tr, shape30) -> np.ndarray | None:
    """The 30 m cells (shape30) any road's pavement crosses (_road_weights over 140 anywhere in the cell)."""
    roads = _road_weights(tile, z_shape, res, tr, None)
    if roads is None:
        return None
    rw = roads[0] > 140
    n, m = rw.shape[0], shape30[0]
    r = (np.arange(n) * m // n)
    cells = np.zeros(shape30, bool)
    ys, xs = np.nonzero(rw)
    cells[r[ys], r[xs]] = True
    return cells


def _cover_over_roads(fill: np.ndarray, veg: np.ndarray, *layers: np.ndarray):
    """Each layer on the `fill` cells from the `veg` cells around them: a normalised Gaussian convolution, sigma 2 cells,
    then 4 and 8 where nothing vegetated is that close. Returns the layers (copies) and the count filled."""
    from scipy.ndimage import gaussian_filter
    if not fill.any():
        return (*layers, 0)
    out = [l.astype("float32").copy() for l in layers]
    todo = fill.copy()
    w = veg.astype("float32")
    for sg in (2.0, 4.0, 8.0):
        ws = gaussian_filter(w, sg)
        ok = todo & (ws > 0.05)
        for o, l in zip(out, layers):
            v = gaussian_filter(np.where(veg, l, 0).astype("float32"), sg) / np.maximum(ws, 1e-6)
            o[ok] = v[ok]
        todo &= ~ok
        if not todo.any():
            break
    res = [np.round(o).astype(l.dtype) for o, l in zip(out, layers)]
    return (*res, int((fill & ~todo).sum()))


def client_rasters(tile: Tile) -> dict:
    from .habitat import COLORS
    z, res, tr = _dem(tile)
    n = z.shape[0]
    out = {}

    # heights.png: Mapbox Terrain-RGB on the tile grid
    v = np.round((z + 10000) / 0.1).astype("int64")
    rgb = np.stack([(v >> 16) & 255, (v >> 8) & 255, v & 255], axis=-1).astype("uint8")
    Image.fromarray(rgb, "RGB").save(tile.path("client/heights.png"), optimize=True)
    out["client.heights"] = {"path": "client/heights.png", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
                             "pixels": n, "resolution_m": res, "encoding": "mapbox-terrain-rgb",
                             "elevation_range_m": [float(z.min()), float(z.max())]}

    # habitat.png (R = class code) and canopy.png (R tree %, G shrub %, B herb %) on the 30 m grid
    with rasterio.open(tile.path("vegetation/habitat.tif")) as src:
        hab = src.read(1)
        hres = src.res[0]
    with rasterio.open(tile.path("vegetation/evc.tif")) as src:
        evc = src.read(1)
    tree = np.where((evc >= 101) & (evc <= 199), evc - 100, 0)
    shrub = np.where((evc >= 201) & (evc <= 299), evc - 200, 0)
    herb = np.where((evc >= 301) & (evc <= 399), evc - 300, 0)
    if tile.path("vegetation/habitat_present.tif").exists():   # rewilded water beds: meadow and riparian cover
        from .habitat import rewilded_cover
        with rasterio.open(tile.path("vegetation/habitat_present.tif")) as src:
            tree, shrub, herb = rewilded_cover(tile, src.read(1), evc, tree, shrub, herb)
    # Roads rewilded (2026-11-07): a 30 m cell a road crosses whose LANDFIRE cover is not vegetation (Developed-Roads)
    # takes the cover of the vegetated cells around it (a normalised convolution over ~60 m, wider where a freeway's
    # cells run several wide), so a tile drawn from this layer has no treeless band where the road was
    road_cells, road_filled = _road_cells(tile, z.shape, res, tr, evc.shape), 0
    if road_cells is not None:
        tree, shrub, herb, road_filled = _cover_over_roads(road_cells & (evc < 100), evc >= 100, tree, shrub, herb)
    Image.fromarray(hab.astype("uint8"), "L").save(tile.path("client/habitat.png"), optimize=True)
    Image.fromarray(np.dstack([tree, shrub, herb]).astype("uint8"), "RGB").save(tile.path("client/canopy.png"), optimize=True)
    m = hab.shape[0]
    out["client.habitat"] = {"path": "client/habitat.png", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
                             "pixels": m, "resolution_m": hres, "encoding": "R = habitat class code"}
    out["client.canopy"] = {"path": "client/canopy.png", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
                            "pixels": m, "resolution_m": hres, "encoding": "R tree %, G shrub %, B herb %",
                            "road_cells_from_neighbours": int(road_filled)}

    # mast.png: fall acorn_mast score (0..100) in R on the resource's own metric 30 m grid, for the acorn game.
    mast_tif = tile.path("resources/acorn_mast.tif")
    if mast_tif.exists():
        with rasterio.open(mast_tif) as src:
            fall = list(src.descriptions).index("fall") + 1 if "fall" in (src.descriptions or ()) else 4
            mast = src.read(fall)
            mres = src.res[0]
        Image.fromarray(np.clip(mast, 0, 100).astype("uint8"), "L").save(tile.path("client/mast.png"), optimize=True)
        out["client.mast"] = {"path": "client/mast.png", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
                              "pixels": mast.shape[0], "resolution_m": mres, "derived_from": "resources.acorn_mast",
                              "encoding": "R = fall acorn_mast score 0..100"}

    # texture.png: hillshade modulated by habitat color, on the DEM grid.
    # Habitat colour is upsampled bilinearly (soft edges across 30 m cells), darkened by
    # canopy cover, and broken up with low-frequency value noise so a class is not one flat tone.
    shade = _hillshade_array(z, res)
    color_small = np.zeros((m, m, 3), "float32")
    for code, c in COLORS.items():
        color_small[hab == code] = c
    color = np.asarray(Image.fromarray(color_small.clip(0, 255).astype("uint8"), "RGB").resize((n, n), Image.BILINEAR)).astype("float32")
    cover = np.asarray(Image.fromarray(np.clip(tree + shrub * 0.6, 0, 100).astype("uint8"), "L").resize((n, n), Image.BILINEAR)).astype("float32") / 100
    rng = np.random.default_rng(int.from_bytes(tile.tile_id.encode(), "little") % (2**32))
    noise = np.zeros((n, n), "float32")
    for cells, amp in ((12, 0.10), (40, 0.07), (160, 0.05)):
        small = rng.random((cells, cells)).astype("float32")
        noise += (np.asarray(Image.fromarray((small * 255).astype("uint8"), "L").resize((n, n), Image.BICUBIC)).astype("float32") / 255 - 0.5) * 2 * amp
    canopy_dark = 1.0 - 0.35 * cover
    tex = color * (0.35 + 0.75 * shade[..., None]) * (canopy_dark * (1 + noise))[..., None]

    # Roads are rewilded, not kept (2026-11-07, Aaron: "Yes, remove road"; pipeline/unroad.py for their cut and fill):
    # client/roads.png is 0 everywhere (no pavement texture, no gap in the grass and herbs; the client's ground-data texture
    # takes its R from it), and the texture has no pavement. Where the roads were is the pipeline's own
    # footprint/roads.png (the old decayed-road weight: 255 pavement, the verge from 136 falling to 0 at 3x the paved
    # half-width; tracks half weight; every road, the dense-urban mask's streets included), which the imagery erase fills
    # and the inpaint step treats as ground.
    if tile.path("footprint/mask.geojson").exists():
        from .urban import build as build_urban
        out["footprint.urban"] = build_urban(tile)
    roads = _road_weights(tile, z.shape, res, tr, None)
    if roads is not None:
        rw, _major = roads
        Image.fromarray(rw, "L").save(tile.path("footprint/roads.png"), optimize=True)
        out["footprint.roads"] = {"path": "footprint/roads.png", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
                                  "pixels": n, "resolution_m": res, "derived_from": ["footprint.mask"], "for_clients": False,
                                  "encoding": "where the roads were: weight 0..255 (255 pavement, verge 136 falling to 0; tracks half "
                                              "weight), every road; pipeline only (the imagery erase), the client's roads are 0",
                                  "road_fraction": float((rw > 140).mean())}
        Image.fromarray(np.zeros(z.shape, "uint8"), "L").save(tile.path("client/roads.png"), optimize=True)
        out["client.roads"] = {"path": "client/roads.png", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
                               "pixels": n, "resolution_m": res, "derived_from": ["footprint.mask"],
                               "encoding": "road weight, 0 everywhere: roads are rewilded (footprint.roads holds where they were); "
                                           "kept as a file for the client's ground-data texture (R)",
                               "road_fraction": 0.0}
    tex = tex.clip(0, 255).astype("uint8")
    Image.fromarray(tex, "RGB").save(tile.path("client/texture.png"), optimize=True)
    out["client.texture"] = {"path": "client/texture.png", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
                             "pixels": n, "resolution_m": res, "derived_from": ["terrain.dem", "vegetation.habitat", "vegetation.evc", "footprint.mask"]}

    # masks.png: soft per-class weights for season recolouring in the client shader
    # (R grassland, G oak woodland, B chaparral), blurred across cell edges like the colour.
    masks = np.dstack([(hab == 5), (hab == 1), (hab == 4)]).astype("uint8") * 255
    masks = np.asarray(Image.fromarray(masks, "RGB").resize((n, n), Image.BILINEAR))
    Image.fromarray(masks, "RGB").save(tile.path("client/masks.png"), optimize=True)
    out["client.masks"] = {"path": "client/masks.png", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
                           "pixels": n, "resolution_m": res, "encoding": "R grassland, G oak woodland, B chaparral weights"}

    # Mini-map products: present-day imagery and features, deliberately the real world, not the rewilded one.
    imagery = client_imagery(tile)
    if imagery:
        out["client.imagery"] = imagery
    present = client_texture_present(tile)
    if present:
        out["client.texture_present"] = present
    features = client_features(tile)
    if features:
        out["client.features"] = features
    return out


def client_imagery(tile: Tile, size=1024) -> dict | None:
    """NAIP RGB downsampled onto the metric tile grid for the client mini-map."""
    src_path = tile.dir / "imagery/naip.tif"
    if not src_path.exists():
        return None
    with rasterio.open(src_path) as src:
        data = src.read(indexes=[1, 2, 3])
    img = Image.fromarray(np.moveaxis(data, 0, -1).astype("uint8"), "RGB").resize((size, size), Image.LANCZOS)
    img.save(tile.path("client/imagery.png"), optimize=True)
    return {"path": "client/imagery.png", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
            "pixels": size, "resolution_m": TILE_SIZE_M / size, "derived_from": "imagery.naip"}


def client_texture_present(tile: Tile, size=4000) -> dict | None:
    """Present-day NAIP, untouched, on the metric tile grid: the "present day peek" texture.

    Same grid and shape as client/texture_imagery.jpg (the erased imagery), so the client can swap
    or cross-fade the two with one set of UVs."""
    src_path = tile.dir / "imagery/naip.tif"
    if not src_path.exists():
        return None
    with rasterio.open(src_path) as src:
        data = src.read(indexes=[1, 2, 3])
        tags = src.tags()
    img = Image.fromarray(np.moveaxis(data, 0, -1).astype("uint8"), "RGB")
    if img.size != (size, size):
        img = img.resize((size, size), Image.LANCZOS)
    img.save(tile.path("client/texture_present.jpg"), quality=88)
    year = tags.get("WE_NAIP_YEAR")
    return {"path": "client/texture_present.jpg", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
            "pixels": size, "resolution_m": TILE_SIZE_M / size, "source": tags.get("WE_SOURCE", "pc_naip"),
            "derived_from": ["imagery.naip"],
            "encoding": f"NAIP {year + ' ' if year else ''}RGB as captured (present day, human footprint kept); JPEG q88"}


MINIMAP_ROADS = ("motorway", "motorway_link", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified")
MAJOR_ROADS = ("motorway", "trunk", "primary", "secondary")


def _lines(geom: dict) -> list:
    t, c = geom.get("type"), geom.get("coordinates")
    return [c] if t == "LineString" else list(c) if t == "MultiLineString" else []


def _rings(geom: dict) -> list:
    t, c = geom.get("type"), geom.get("coordinates")
    return [c[0]] if t == "Polygon" and c else [p[0] for p in c if p] if t == "MultiPolygon" else []


def client_features(tile: Tile) -> dict | None:
    """Present-day roads, streams and waterbodies in tile-local metres (x east, north from the south edge)."""
    to_tile = Transformer.from_crs("EPSG:4326", tile.crs, always_xy=True)
    x0, y0 = tile.bounds[0], tile.bounds[1]

    def local(coords):
        lon, lat = zip(*[(c[0], c[1]) for c in coords])
        xs, ys = to_tile.transform(lon, lat)
        return [[round(x - x0, 1), round(y - y0, 1)] for x, y in zip(xs, ys)]

    def load(rel):
        p = tile.dir / rel
        if not p.exists():
            return None
        with open(p) as f:
            return json.load(f)["features"]

    roads, streams, waterbodies, glaciers, found = [], [], [], [], False
    feats = load("footprint/mask.geojson")
    if feats is not None:
        found = True
        for ft in feats:
            pr = ft.get("properties") or {}
            kind = pr.get("highway")
            if pr.get("class") != "road" or kind not in MINIMAP_ROADS:
                continue
            for line in _lines(ft.get("geometry") or {}):
                if len(line) >= 2:
                    roads.append({"name": pr.get("name"), "kind": kind, "major": kind in MAJOR_ROADS, "path": local(line)})
    # Streams: the gravity-routed channels (hydro/channels.geojson, pipeline/channels.py) when built,
    # else the NHD flowlines as fetched.
    feats = load("hydro/channels.geojson")
    stream_source = "hydro.channels"
    if feats is not None:
        found = True
        for ft in feats:
            pr = ft.get("properties") or {}
            if pr.get("on_ice"):    # the routed line across a glacier: no open water (pipeline/water_seams.py)
                continue
            for line in _lines(ft.get("geometry") or {}):
                if len(line) >= 2:
                    streams.append({"name": pr.get("name"), "fcode": pr.get("fcode"), "order": pr.get("order"),
                                    "area_km2": pr.get("area_km2"), "width": pr.get("width"), "bed_width": pr.get("bed_width"),
                                    "source": pr.get("source"), "in_waterbody": bool(pr.get("in_waterbody")),
                                    "path": local(line)})
    else:
        feats = load("hydro/flowlines.geojson")
        stream_source = "hydro.flowlines"
    if stream_source == "hydro.flowlines" and feats is not None:
        found = True
        for ft in feats:
            pr = ft.get("properties") or {}
            for line in _lines(ft.get("geometry") or {}):
                if len(line) >= 2:
                    # fcode (NHD: 46006 perennial, 46003 intermittent, 46007 ephemeral, 55800 artificial path)
                    # and Strahler order drive the client's seasonal water (water.js)
                    streams.append({"name": pr.get("gnis_name") or pr.get("name"), "fcode": pr.get("fcode"),
                                    "order": pr.get("streamorde"), "source": "nhd", "path": local(line)})
    feats = load("hydro/waterbodies.geojson")
    # the imagery's verdict per waterbody (pipeline/water_seasons.py): `water` permanent | seasonal (water.js draws a
    # seasonal one as its intermittent ponds), the months it holds open water; the ones dry in every month are listed
    # apart under dry_waterbodies (no surface, no water mask, no pond on the mini-map), with their bed
    from .fetch_hydro import is_river_area
    from .water_seasons import body_id, load_classes
    classes = load_classes(tile) or {}
    dry_waterbodies = []
    if feats is not None:
        found = True
        for i, ft in enumerate(feats):
            pr = ft.get("properties") or {}
            if is_river_area(pr):   # a mapped river area: the river's own surface (its reach is drawn at the area's width), not a waterbody
                continue
            ice_mass = str(pr.get("ftype")) == "378"   # NHD Ice Mass: a glacier, listed apart (not water for the client)
            c = classes.get(body_id(pr, i))
            for ring in _rings(ft.get("geometry") or {}):
                if len(ring) >= 3 and ice_mass:
                    glaciers.append({"name": pr.get("gnis_name") or pr.get("name"), "ring": local(ring)})
                elif len(ring) >= 3 and c and c["class"] == "dry":
                    dry_waterbodies.append({"name": pr.get("gnis_name") or pr.get("name"), "fcode": pr.get("fcode"),
                                            "bed": c.get("bed"), "ring": local(ring)})
                elif len(ring) >= 3:
                    waterbodies.append({"name": pr.get("gnis_name") or pr.get("name"), "fcode": pr.get("fcode"),
                                        **({"water": c["class"], "wet_months": c["wet_months"]} if c else {}),
                                        "ring": local(ring)})
    if not found:
        return None
    # Named places (OSM place nodes: pipeline/fetch_places.py), for the opening screen's card title and the HUD's
    # place names; an Overpass outage leaves them out rather than failing the build.
    from .fetch_places import places_or_none
    places, places_note = places_or_none(tile)
    # the Indigenous territories are the territories step's (client/territories.json, pipeline/fetch_territories.py)
    path = tile.path("client/features.json")
    with open(path, "w") as f:
        json.dump({"roads": roads, "streams": streams, "waterbodies": waterbodies, "dry_waterbodies": dry_waterbodies,
                   "glaciers": glaciers, "places": places,
                   "places_source": places_note, "size_m": TILE_SIZE_M}, f, separators=(",", ":"))
    return {"path": "client/features.json", "kind": "vector", "crs": tile.crs, "bounds": list(tile.bounds),
            "encoding": "tile-local metres [x east, north from south edge]",
            "counts": {"roads": len(roads), "streams": len(streams), "waterbodies": len(waterbodies),
                       "dry_waterbodies": len(dry_waterbodies), "glaciers": len(glaciers), "places": len(places)},
            "streams_from": stream_source, **({"places_from": "osm"} if places_note else {}),
            "derived_from": ["footprint.mask", stream_source, "hydro.waterbodies"] + (["hydro.waterbody_seasons"] if classes else [])
                            + (["osm"] if places_note else [])}


# ---- species density prior for game clients -----------------------------------------------------
# Occurrence licences a game client may carry (tile-spec.md, Sources and attribution; decision log
# 2026-10-23 and its 2026-10-25 addendum). CC BY-NC, unknown and anything else stay pipeline-only.
CLIENT_LICENSES = {"cc0": "CC0 1.0", "cc_by": "CC BY 4.0"}
PRIOR_CELL_M = 100.0
PRIOR_BOX = 5          # box half-width in cells: an 11 x 11 sum, about a 500 m radius


def record_license_class(url: str | None) -> str:
    """'cc0', 'cc_by', 'cc_by_nc' or 'other' from a GBIF record's licence URL."""
    u = (url or "").lower()
    if "publicdomain/zero" in u:
        return "cc0"
    if "/licenses/by-nc" in u:
        return "cc_by_nc"
    if "/licenses/by/" in u:
        return "cc_by"
    return "other"


def species_prior(tile: Tile) -> dict:
    """client/species_prior.json: per species, records per 100 m cell summed over an 11 x 11 box
    (d), from CC0 and CC BY records only, shipped as w = d / (d + mean of the non-zero d) in a byte
    (0..255, base64, row 0 = north edge). The client's prior is 0.6 + 0.8 w / 255: 0.6 where nobody
    recorded the species, up to 1.4 where many did. A species with no usable record is left out
    (neutral, 1). The records themselves (species/occurrences.geojson) never reach a client."""
    import base64

    occ = json.loads(tile.path("species/occurrences.geojson").read_text())["features"]
    size = float(TILE_SIZE_M)
    n = int(np.ceil(size / PRIOR_CELL_M))
    x0, y0 = tile.bounds[0], tile.bounds[1]
    to_tile = Transformer.from_crs("EPSG:4326", tile.crs, always_xy=True)
    used, excluded, outside, datasets = {}, {}, 0, {}
    pts: dict[str, list] = {}
    recorded: set = set()   # species with any record in the file, usable or not
    for f in occ:
        p = f.get("properties") or {}
        code, c = p.get("species_code"), (f.get("geometry") or {}).get("coordinates")
        if not code or not c:
            continue
        lic = record_license_class(p.get("license"))
        recorded.add(code)
        if lic not in CLIENT_LICENSES:
            excluded[lic] = excluded.get(lic, 0) + 1
            continue
        e, nn = to_tile.transform(c[0], c[1])
        x, north = e - x0, nn - y0
        if not (0 <= x <= size and 0 <= north <= size):
            outside += 1
            continue
        pts.setdefault(code, []).append((x, north))
        used[lic] = used.get(lic, 0) + 1
        k = p.get("dataset") or "unknown"
        d = datasets.setdefault(k, {"key": k, "license": CLIENT_LICENSES[lic], "records": 0})
        d["records"] += 1
    species = {}
    # A species recorded here only under licences a client may not carry gets a flat grid (prior 0.6,
    # "recorded, nowhere in particular"): the tuned densities were set against those records, and a
    # neutral 1 would raise it by two thirds. A species with no record at all stays unlisted (1).
    for code in sorted(recorded):
        grid = np.zeros((n, n), np.float64)          # [j = cells from the south edge, i = from the west]
        for x, north in pts.get(code, []):
            i, j = min(n - 1, int(x // PRIOR_CELL_M)), min(n - 1, int(north // PRIOR_CELL_M))
            grid[j, i] += 1
        sat = np.zeros((n + 1, n + 1))
        sat[1:, 1:] = grid.cumsum(0).cumsum(1)
        idx = np.arange(n)
        lo, hi = np.clip(idx - PRIOR_BOX, 0, n), np.clip(idx + PRIOR_BOX + 1, 0, n)
        d = (sat[hi][:, hi] - sat[lo][:, hi] - sat[hi][:, lo] + sat[lo][:, lo])
        nz = d[d > 0]
        mean = float(nz.mean()) if nz.size else 1.0
        w = np.round(255 * d / (d + mean)).astype(np.uint8)[::-1]   # row 0 = north edge
        species[code] = {"records": len(pts.get(code, [])), "mean": round(mean, 4),
                         "w": base64.b64encode(w.tobytes()).decode("ascii")}
    out = {
        "tile_id": tile.tile_id, "cell_m": PRIOR_CELL_M, "cells": n, "rows": "row 0 = north edge, column 0 = west edge",
        "encoding": "w: base64 uint8, cells x cells; w / 255 = d / (d + mean), d = usable records per 100 m cell "
                    "summed over an 11 x 11 box (about 500 m radius), mean = mean of the non-zero d",
        "use": "prior = 0.6 + 0.8 * w / 255 (0.6 unrecorded .. 1.4 heavily recorded); a species recorded only under licences a client may not carry is listed with a flat 0 (0.6); species with no record at all: 1 (neutral)",
        "licenses_used": sorted(CLIENT_LICENSES[k] for k in used),
        "records_used": sum(used.values()), "records_excluded": excluded, "records_outside": outside,
        "datasets": sorted(datasets.values(), key=lambda r: -r["records"]),
        "species": species,
    }
    p = tile.path("client/species_prior.json")
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    return {
        "path": "client/species_prior.json", "kind": "raster", "crs": tile.crs, "bounds": list(tile.bounds),
        "pixels": n, "resolution_m": PRIOR_CELL_M, "source": "gbif", "derived_from": "species.occurrences",
        "encoding": out["encoding"], "use": out["use"],
        "licenses_used": out["licenses_used"],
        "records_used": out["records_used"],
        "records_used_by_license": {CLIENT_LICENSES[k]: v for k, v in sorted(used.items())},
        "records_excluded": {"CC BY-NC 4.0" if k == "cc_by_nc" else k: v for k, v in sorted(excluded.items())},
        "records_outside": outside,
        "species": {c: s["records"] for c, s in species.items()},
        "datasets": len(datasets),
    }
