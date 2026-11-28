"""The hooded snakes' display as a rule (2026-11-27, the Brunei tile's king cobra): the tree states a hood at the taxon
that has one, the snake build writes it into the model, the client's twin of the shader puts the head where the tree's
numbers say; and an animal listed on its documented range (pipeline/fauna.py range_listed) is listed by a rule, kept
honest by the records near the tile, and takes its slot ahead of the ranking it has no records for."""
import json
import math
import pathlib
import re
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))


class TestHoodFromTheTree(unittest.TestCase):
    def test_a_hood_by_place_in_the_tree(self):
        from pipeline.locomotion import HOOD, hood_of
        king = hood_of({"class": "Squamata", "family": "Elapidae", "genus": "Ophiophagus"})
        naja = hood_of({"class": "Squamata", "family": "Elapidae", "genus": "Naja"})
        self.assertIsNotNone(king); self.assertIsNotNone(naja)
        self.assertEqual(set(king), {v[0] for v in HOOD.values()})
        # not the family's: a krait, a coral snake, a viper and a colubrid have none
        for tax in ({"family": "Elapidae", "genus": "Bungarus"}, {"family": "Elapidae", "genus": "Calliophis"},
                    {"family": "Viperidae", "genus": "Bothrops"}, {"family": "Colubridae", "genus": "Thamnophis"}):
            self.assertIsNone(hood_of({"class": "Squamata", **tax}), tax)

    def test_the_king_cobras_hood_is_narrow_and_long_beside_a_najas(self):
        from pipeline.locomotion import hood_of
        king = hood_of({"family": "Elapidae", "genus": "Ophiophagus"}); naja = hood_of({"family": "Elapidae", "genus": "Naja"})
        self.assertLess(king["width"], naja["width"])
        self.assertGreater(king["hold"], king["peak"])        # sides near parallel past its widest
        self.assertAlmostEqual(naja["hold"], naja["peak"])    # an oval
        self.assertAlmostEqual(king["rear"], 0.33, places=2)  # a third of the body raised
        for h in (king, naja):
            self.assertTrue(0 < h["from"] < h["to"] < h["rear"])   # the hood lies on the part that rears
            self.assertTrue(0 < h["pitch"] < math.pi / 2 and 0 < h["flat"] <= 1 and h["width"] > 1)

    def test_the_client_knows_every_key_the_tree_gives(self):
        from pipeline.locomotion import HOOD
        js = (ROOT / "client" / "src" / "animalModels.js").read_text()
        keys = re.search(r"export const HOOD_KEYS = \[([^\]]*)\]", js).group(1)
        client = {k.strip().strip("'") for k in keys.split(",")}
        self.assertEqual(client, {v[0] for v in HOOD.values()})
        for k in client:   # each is a constant the shader reads
            self.assertIn(f"hd_{k}", js)

    def test_resolve_passes_the_hood_through(self):
        from pipeline.locomotion import resolve
        rec = {"taxonomy": {"kingdom": "Animalia", "phylum": "Chordata", "class": "Squamata", "family": "Elapidae", "genus": "Ophiophagus"},
               "mass_kg": 8.0, "size": {"length_m": 3.3}, "body_plan": "snake"}
        self.assertIn("hood", resolve("ophiophagus_hannah", rec=rec))
        rec["taxonomy"]["genus"] = "Bungarus"
        self.assertNotIn("hood", resolve("bungarus_fasciatus", rec=rec))

    def test_the_head_height_from_the_trees_numbers(self):
        """The shader's rear, in Python (client/src/hood.js rear is the same sum): a king cobra's head comes up about a
        quarter of its length, 0.8 to 1 m on a 3.3 m animal (about 1 m: Animal Diversity Web; 1-1.2 m on large ones: Smithsonian)."""
        from pipeline.locomotion import hood_of
        H = hood_of({"family": "Elapidae", "genus": "Ophiophagus"})
        smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1.0, max(0.0, (x - a) / (b - a))))
        n, neck, rise, back = 40, 0.018, 0.0, 0.0
        hu = neck / H["rear"]
        for i in range(n):
            s = max((i + 0.5) / n, neck); u = s / H["rear"]
            if u >= 1: break
            ph = H["pitch"] * smooth(hu, hu + H["nape"], u) * (1 - smooth(0.65, 1, u))
            rise += math.sin(ph) / n; back += (1 - math.cos(ph)) / n
        self.assertTrue(0.22 < rise < 0.31, rise)
        self.assertTrue(0.8 < rise * 3.3 < 1.05, rise * 3.3)
        self.assertLess(rise + (H["rear"] - back), H["rear"] * 2)   # nothing stretched: the raised part is its own length


class TestSnakeBuildForAHood(unittest.TestCase):
    def test_rings_closer_on_the_part_that_rears(self):
        import numpy as np
        import build_snake_proc as b
        even = b.ring_us(80, None)
        self.assertTrue(np.allclose(np.diff(even), 1 / 80))
        us = b.ring_us(80, {"rear": 0.33})
        self.assertTrue(np.all(np.diff(us) > 0) and us[0] > 0 and us[-1] < 1)
        front, back = np.diff(us[us < 0.3]).mean(), np.diff(us[us > 0.5]).mean()
        self.assertAlmostEqual(back / front, b.HOOD_RINGS, places=1)

    def test_the_built_king_cobra_carries_its_hood_and_its_measured_size(self):
        p = ROOT / "client" / "assets" / "fauna" / "ophiophagus_hannah.glb"
        if not p.exists():
            self.skipTest("no king cobra model in this checkout")
        raw = p.read_bytes()
        x = json.loads(raw[20:20 + int.from_bytes(raw[12:16], "little")])["extras"]
        rig = x["rig"]
        self.assertEqual(rig["kind"], "snake")
        self.assertAlmostEqual(rig["length_m"], 3.3, places=2)             # the trait card's measured length, not the family's slenderness
        self.assertTrue(0.05 < 2 * rig["radius_m"] < 0.075, rig["radius_m"])   # Das et al. 2024: midbody diameter to 64.5 mm
        head = (rig["snout_z"] - rig["neck_z"]) / rig["length_m"]
        self.assertAlmostEqual(head * rig["length_m"], 0.06, places=2)     # the measured head
        self.assertGreaterEqual(rig["hood"]["from"], head)                 # the hood starts behind the model's own head
        self.assertTrue(x["reference"]["licence"].startswith(("CC BY", "CC0")) and "NC" not in x["reference"]["licence"])


class FakeTile:
    """A tile for the animals step's rules: a folder, a centre, bounds."""
    def __init__(self, d, lon, lat, efg="T1.1"):
        self.d = pathlib.Path(d); self.tile_id = "test_tile"; self.crs = "EPSG:4326"
        self.bounds = (lon - 0.05, lat - 0.05, lon + 0.05, lat + 0.05); self.bounds_wgs84 = self.bounds
        (self.d / "vegetation").mkdir(parents=True, exist_ok=True)
        (self.d / "vegetation" / "ecosystem.json").write_text(json.dumps({"groups": [{"code": efg}]}))
    def path(self, rel):
        p = self.d / rel; p.parent.mkdir(parents=True, exist_ok=True); return p


class TestRangeListed(unittest.TestCase):
    """pipeline/fauna.py range_listed, with GBIF answered from a table (no network)."""
    def run_rule(self, lon, lat, efg="T1.1", near=10, rows=()):
        from pipeline import fauna, fetch_species
        def q(tile, path, params, force=False):
            if path == "species/match":
                return {"usageKey": 2469850, "matchType": "EXACT", "kingdom": "Animalia", "phylum": "Chordata", "class": "Squamata",
                        "order": None, "family": "Elapidae", "genus": "Ophiophagus"}
            return {"count": near}
        old_q, old_bb = fetch_species._q, fetch_species._buffer_bbox
        fetch_species._q = q; fetch_species._buffer_bbox = lambda tile, m: (lon - 1.5, lat - 1.5, lon + 1.5, lat + 1.5)
        try:
            with tempfile.TemporaryDirectory() as d:
                return fauna.range_listed(FakeTile(d, lon, lat, efg), list(rows))
        finally:
            fetch_species._q, fetch_species._buffer_bbox = old_q, old_bb

    def test_listed_in_its_range_with_the_reason(self):
        out = self.run_rule(115.18, 4.54)
        self.assertEqual([r["id"] for r in out], ["ophiophagus_hannah"])
        r = out[0]
        self.assertEqual(r["rule"], "range"); self.assertTrue(r["listed"]); self.assertEqual(r["records"], 0)
        self.assertEqual(r["taxonomy"]["genus"], "Ophiophagus")
        self.assertIn("documented range", r["why"][0]); self.assertIn("Aaron", r["range_listed"]["asked_by"])
        self.assertTrue(r["size"]["length_m"] and r["size"]["source"])

    def test_not_outside_its_range_its_habitat_or_its_records(self):
        self.assertEqual(self.run_rule(-121.0, 38.7), [])               # California: outside the box
        self.assertEqual(self.run_rule(115.18, 4.54, efg="T5.1"), [])   # a desert: not its ecosystem
        self.assertEqual(self.run_rule(115.18, 4.54, near=0), [])       # GBIF holds none of it near: the range is not backed

    def test_not_when_the_tiles_own_records_list_it(self):
        rows = [{"scientific": "Ophiophagus hannah", "records": 5}]
        self.assertEqual(self.run_rule(115.18, 4.54, rows=rows), [])

    def test_it_takes_its_slot_ahead_of_the_ranking(self):
        """Six well-recorded lizards and frogs fill the reptiles' cap, a recorded snake holds the snakes' reserve: the
        range-listed snake, with no records, still gets a slot."""
        from pipeline import fauna_slots as fs
        lizard = {"class": "Squamata", "order": None, "family": "Agamidae"}
        animals = [{"id": f"test_lizard_{i}", "scientific": f"Test lizard {i}", "common": f"lizard {i}", "kind": "reptile",
                    "records": 200 - i, "mass_kg": 0.02, "taxonomy": lizard} for i in range(7)]
        animals += [{"id": "test_whipsnake", "scientific": "Test whipsnake", "common": "whipsnake", "kind": "reptile", "records": 30,
                     "mass_kg": 0.2, "taxonomy": {"class": "Squamata", "order": None, "family": "Colubridae"}},
                    {"id": "test_cobra", "scientific": "Test cobra", "common": "cobra", "kind": "reptile", "records": 0, "rule": "range",
                     "mass_kg": 8.0, "taxonomy": {"class": "Squamata", "order": None, "family": "Elapidae", "genus": "Ophiophagus"}}]
        with tempfile.TemporaryDirectory() as d:
            (pathlib.Path(d) / "species").mkdir(); (pathlib.Path(d) / "client").mkdir()
            (pathlib.Path(d) / "species" / "animals.json").write_text(json.dumps({"animals": animals}))
            t = FakeTile(d, 115.18, 4.54)
            fs.fauna_slots(t)
            out = json.loads((pathlib.Path(d) / "client" / "fauna.json").read_text())
        cobra = next((s for s in out["slots"] if s["code"] == "test_cobra"), None)
        self.assertIsNotNone(cobra)
        self.assertEqual(cobra["reptile"], "snake"); self.assertEqual(cobra["family"], "Elapidae")
        self.assertNotIn("reserved", cobra)


class TestGreyPhotoIsNoColourReference(unittest.TestCase):
    def test_a_grey_subject_scores_low_when_a_hue_is_described(self):
        import numpy as np
        from pipeline import reference_photos as rp
        from pipeline.appearance import colour_lab
        described = np.array([colour_lab("olive green"), colour_lab("white")])
        img = np.full((96, 160, 3), 70, np.uint8)
        prob = np.zeros((96, 160), np.uint8); prob[40:56, 20:140] = 255
        grey, brown = img.copy(), img.copy()
        grey[40:56, 20:140] = (235, 235, 235)      # a white wake on grey water: in reach of "white"
        brown[40:56, 20:140] = (118, 112, 60)      # an olive-brown body
        g = rp.score(grey, "snake", described, prob)["colour"]; b = rp.score(brown, "snake", described, prob)["colour"]
        self.assertLess(g, 0.3); self.assertGreater(b, 0.7)


if __name__ == "__main__":
    unittest.main()
