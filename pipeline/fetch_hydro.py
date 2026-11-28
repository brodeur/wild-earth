"""Hydrology: NHDPlus HR flowlines and waterbodies, with an OSM fallback.

The USGS MapServer times out on big pages, so queries are slim and paged at 200.
"""
from __future__ import annotations

from .config import SOURCES, Tile, write_json
from .http import get

PLUS = SOURCES["nhdplus_hr"]["url"]
FLOWLINE_LAYER, WATERBODY_LAYER = 3, 9  # NetworkNHDFlowline, NHDWaterbody

# A mapped river area (2026-11-27, Ulu Temburong: the Temburong's surface is OSM natural=water, water=river polygons,
# which the fallback files with the waterbodies; they were drawn as ponds, flat sheets at one level along reaches that
# fall 20 to 40 m, one of them 6 m over the ground where the Belalong comes in). A river's area is the river's own
# surface, not a waterbody: every reader of hydro/waterbodies.geojson leaves it out (is_river_area: no pond, no dry
# bed, no body to judge by season or as a reservoir, no flattening of the channel through it), and the channels step
# reads it as a measurement of what the drainage-area rule guesses, the water's width (pipeline/channels.py
# river_area_width). The file keeps them, so nothing fetched is thrown away.
RIVER_AREA_TYPES = {"river", "riverbank", "stream", "canal"}   # OSM's water= and waterway= values for a channel's area (NHD's ftype is a number)


def is_river_area(props: dict | None) -> bool:
    return str((props or {}).get("ftype") or "").lower() in RIVER_AREA_TYPES
FLOWLINE_FIELDS = "permanent_identifier,gnis_name,fcode,ftype,lengthkm,streamorde,totdasqkm"
WATERBODY_FIELDS = "permanent_identifier,gnis_name,fcode,ftype,areasqkm"
PAGE = 200


def _query(layer_id: int, tile: Tile, fields: str) -> list[dict]:
    w, s, e, n = tile.bounds_wgs84
    feats, offset = [], 0
    while True:
        r = get(f"{PLUS}/{layer_id}/query", {
            "geometry": f"{w},{s},{e},{n}", "geometryType": "esriGeometryEnvelope", "inSR": 4326,
            "spatialRel": "esriSpatialRelIntersects", "outFields": fields, "outSR": 4326,
            "geometryPrecision": 6, "resultOffset": offset, "resultRecordCount": PAGE, "f": "geojson",
        }, timeout=180, retries=4).json()
        if "error" in r:
            raise RuntimeError(f"NHD query error: {r['error']}")
        batch = r.get("features", [])
        for f in batch:
            f["properties"] = {k.lower(): v for k, v in f["properties"].items()}
        feats.extend(batch)
        if len(batch) < PAGE or not r.get("properties", {}).get("exceededTransferLimit", True):
            break
        offset += len(batch)
    return feats


def _osm_fallback(tile: Tile) -> tuple[list[dict], list[dict]]:
    from .fetch_osm import MIRRORS, _ring
    from .http import post
    w, s, e, n = tile.bounds_wgs84
    q = f"""[out:json][timeout:180][bbox:{s},{w},{n},{e}];
(way["waterway"~"^(river|stream)$"]; way["natural"="water"]; relation["natural"="water"];); out geom;"""
    # the osm step's reader: every mirror, then the system curl on a TLS failure, cached by the tile (2026-11-05: the
    # requests-only loop here hung on the probes, where Python's TLS could not reach overpass-api.de)
    from .fetch_osm import overpass
    data = overpass(q, tile.path("_cache/overpass_hydro.json"))
    flow, water = [], []
    for el in data.get("elements", []):
        tags = el.get("tags", {})
        props = {"gnis_name": tags.get("name"), "fcode": None, "ftype": tags.get("waterway") or tags.get("water"),
                 "source": "osm", "osm_id": f"{el['type']}/{el['id']}"}
        if el["type"] == "way" and el.get("geometry"):
            ring = _ring(el["geometry"])
            if "waterway" in tags:
                flow.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": ring}, "properties": props})
            elif len(ring) > 3:
                if ring[0] != ring[-1]:
                    ring.append(ring[0])
                water.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring]}, "properties": props})
        elif el["type"] == "relation":
            for m in el.get("members", []):
                if m.get("role") == "outer" and m.get("geometry"):
                    ring = _ring(m["geometry"])
                    if len(ring) > 3:
                        if ring[0] != ring[-1]:
                            ring.append(ring[0])
                        water.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring]}, "properties": props})
    return flow, water


def fetch_hydro(tile: Tile, force=False) -> dict:
    source = "nhdplus_hr"
    from . import regions
    if not regions.covers("nhdplus_hr", tile):   # outside NHD the service answers empty, not an error: go to OSM directly
        flow, water = _osm_fallback(tile)
        source = "osm"
    else:
        try:
            flow = _query(FLOWLINE_LAYER, tile, FLOWLINE_FIELDS)
            water = _query(WATERBODY_LAYER, tile, WATERBODY_FIELDS)
        except Exception as e:  # noqa: BLE001
            print(f"NHDPlus HR failed ({e}); falling back to OSM waterways")
            flow, water = _osm_fallback(tile)
            source = "osm"
    write_json(tile.path("hydro/flowlines.geojson"), {"type": "FeatureCollection", "features": flow})
    write_json(tile.path("hydro/waterbodies.geojson"), {"type": "FeatureCollection", "features": water})
    reservoirs = [f["properties"].get("gnis_name") for f in water
                  if str(f["properties"].get("fcode") or "").startswith("436")]
    return {
        "hydro.flowlines": {"path": "hydro/flowlines.geojson", "kind": "vector", "source": source,
                            "feature_count": len(flow)},
        "hydro.waterbodies": {"path": "hydro/waterbodies.geojson", "kind": "vector", "source": source,
                              "feature_count": len(water), "reservoirs": reservoirs},
    }
