"""pipeline/appearance.py: colour facts read from description sentences, and the model colour check (offline)."""
import json
import struct
import tempfile
import unittest
from pathlib import Path

import numpy as np

from pipeline import appearance as ap
from pipeline import fauna_models as fm


def facts(text, sci="Testus testus", names=("test animal",), male=False):
    f, _ = ap.facts_from(text, sci, list(names), male)
    return {(x["region"], x["colours"][0], x["pattern"]) for x in f}


class Facts(unittest.TestCase):
    def test_markings_on_a_ground_colour(self):
        f = facts("Juveniles and young adults are attractively marked with black blotches, spots, or even dashes and "
                  "stripes on a yellow background.")
        self.assertIn(("body", "black", "blotches"), f)
        self.assertIn(("body", "yellow", None), f)

    def test_age_change_and_young_dropped(self):
        self.assertEqual(facts("In mature adults, the markings tend to fade to a nondescript brown or grey."), set())
        self.assertEqual(facts("New chicks are fawn-coloured, with dark brown spots."), set())

    def test_subject_regions_take_the_colour(self):
        f = facts("The head and limbs are uniformly colored yellow, tan, or brown.")
        self.assertIn(("head", "tan", None), f)
        self.assertIn(("legs", "brown", None), f)
        self.assertNotIn(("body", "tan", None), f)

    def test_clauses_split_their_regions(self):
        f = facts("The male's head, neck, and shoulders are bright red or violet, while the body is dark blue.", male=True)
        self.assertIn(("head", "bright red", None), f)
        self.assertIn(("body", "dark blue", None), f)
        self.assertNotIn(("head", "dark blue", None), f)

    def test_female_clause_dropped_when_the_male_is_described(self):
        f = facts("The tarsus is covered in scales: red in the male, black in the female.", male=True)
        self.assertIn(("legs", "red", None), f)
        self.assertNotIn(("legs", "black", None), f)

    def test_the_name_is_not_a_colour(self):
        f = facts("The blue wildebeest has a long, black tail.", names=("blue wildebeest",))
        self.assertEqual(f, {("tail", "black", None)})

    def test_marking_placed_by_the_nearest_body_word(self):
        f = facts("They are greyish-brown above with greenish-yellow barring on the tail.")
        self.assertIn(("upperparts", "greyish-brown", None), f)
        self.assertIn(("tail", "greenish-yellow", "bars"), f)


class SmallParts(unittest.TestCase):   # the bobcat, 2026-11-12
    def test_the_eyes_and_the_nose_are_not_the_coat(self):
        f = facts("Its eyes are yellow with black slit pupils. The nose of the test animal is pinkish-red, and it has a base "
                  "color of gray on its face, sides, and back.")
        self.assertFalse({c for _, c, _ in f} & {"yellow", "black", "pinkish-red"})
        self.assertIn(("head", "gray", None), f)

    def test_a_goldeneye_is_no_eye(self):
        f = facts("The common goldeneye has a round white patch on the face.")
        self.assertIn(("head", "white", "patches"), f)

    def test_a_sentence_going_on_about_a_colour_form_is_dropped_with_it(self):
        f = facts("A few melanistic animals have been sighted. They appear black, but may still exhibit a spot pattern. "
                  "The coat is tan.")
        self.assertEqual({c for _, c, _ in f}, {"tan"})

    def test_ear_tufts_are_tufts(self):
        f = facts("The ears are pointed, with short, black tufts.")
        self.assertEqual({(c, p) for _, c, p in f}, {("black", "tuft")})


class Colour(unittest.TestCase):
    def test_named_colours_order(self):
        y, o, b = ap.colour_lab("yellow"), ap.colour_lab("orange"), ap.colour_lab("black")
        self.assertGreater(y[0], b[0] + 50)
        self.assertGreater(float(ap.de2000(y[None], o[None])[0, 0]), ap.MATCH_DE)
        self.assertLess(ap.colour_lab("pale yellow")[0], 100)
        self.assertGreater(ap.colour_lab("pale yellow")[0], y[0])

    def test_de2000_reference_pair(self):   # Sharma et al. 2005, pair 1: 2.0425 at kL 1
        d = ap.de2000(np.array([[50.0, 2.6772, -79.7751]]), np.array([[50.0, 0.0, -82.7485]]), kL=1.0)[0, 0]
        self.assertAlmostEqual(float(d), 2.0425, places=3)


def _glb(path, colours_by_part):
    """A tiny GLB of one triangle pair per part, each part one colour (linear), _PART per vertex."""
    P, C, R, I = [], [], [], []
    for k, (part, col) in enumerate(colours_by_part):
        o = len(P)
        P += [(k, 1, 0), (k + 1, 1, 0), (k, 1, 1), (k + 1, 1, 1)]   # a flat top: the upper side
        C += [col] * 4; R += [part] * 4; I += [(o, o + 2, o + 1), (o + 1, o + 2, o + 3)]
    arrs = [np.array(P, np.float32), np.array(C, np.float32), np.array(R, np.float32), np.ones(len(R), np.float32),
            np.array(I, np.uint16).ravel()]
    bin_, views, accs = b"", [], []
    for a, t in zip(arrs, ("VEC3", "VEC3", "SCALAR", "SCALAR", "SCALAR")):
        views.append({"buffer": 0, "byteOffset": len(bin_), "byteLength": a.nbytes})
        accs.append({"bufferView": len(views) - 1, "componentType": 5123 if a.dtype == np.uint16 else 5126,
                     "count": a.size // {"VEC3": 3, "SCALAR": 1}[t], "type": t})
        bin_ += a.tobytes() + b"\0" * (-a.nbytes % 4)
    j = {"asset": {"version": "2.0"}, "buffers": [{"byteLength": len(bin_)}], "bufferViews": views, "accessors": accs,
         "meshes": [{"name": "lod0", "primitives": [{"attributes": {"POSITION": 0, "COLOR_0": 1, "_PART": 2, "_PARTW": 3}, "indices": 4}]}]}
    js = json.dumps(j).encode(); js += b" " * (-len(js) % 4)
    Path(path).write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A)
                           + js + struct.pack("<II", len(bin_), 0x004E4942) + bin_)


def lin(hexs):
    return tuple(float(v) for v in ap._hex_lin(hexs))


class Check(unittest.TestCase):
    APP = {"regions": {"body": {"colours": ["yellow"], "markings": [{"pattern": "blotches", "colours": ["black"]}]},
                       "head": {"colours": ["tan"], "markings": []}}}

    def test_described_colours_pass(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "m.glb"
            _glb(p, [(0, lin("d8c048"))] * 9 + [(0, lin("1c1b1a")), (6, lin("c4a070"))])
            c = ap.check(p, self.APP)
            self.assertTrue(c["ok"], c)

    def test_orange_shell_fails(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "m.glb"
            _glb(p, [(0, lin("b86a30"))] * 10 + [(6, lin("c4a070"))])
            c = ap.check(p, self.APP)
            self.assertFalse(c["ok"])
            self.assertTrue(any("upperparts" in f for f in c["fails"]), c["fails"])

    def test_no_description_passes(self):
        self.assertTrue(ap.check(Path("/nonexistent.glb"), {"regions": {}})["ok"])



class StripedSnake(unittest.TestCase):
    def test_a_dorsal_stripe_colour_is_the_stripe_not_the_back(self):
        f = facts("Most have a yellow, light orange, or white dorsal stripe, accompanied by two stripes of the same color.")
        self.assertIn(("upperparts", "yellow", "stripes"), f)
        self.assertNotIn(("body", "yellow", None), f)
        self.assertNotIn(("upperparts", "yellow", None), f)

    def test_bellies(self):
        self.assertIn(("underparts", "yellow", None), facts("They generally have grayish-green backs and yellow bellies."))

    def test_markings_cannot_be_the_whole_region(self):
        app = {"regions": {"upperparts": {"colours": ["grayish-green"], "markings": [{"pattern": "stripes", "colours": ["yellow"]}]}}}
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "m.glb"
            _glb(p, [(0, lin("d8c048"))] * 10)   # yellow all over: the stripes' colour
            c = ap.check(p, app)
            self.assertFalse(c["ok"])
            self.assertTrue(any("ground colours" in f for f in c["fails"]), c["fails"])
            _glb(p, [(0, lin("6c7a5c"))] * 7 + [(0, lin("d8c048"))] * 3)   # greyish-green with yellow stripes
            self.assertTrue(ap.check(p, app)["ok"])


class Features(unittest.TestCase):
    def feats(self, text):
        return ap.features_from([{"sections": [("lead", text)]}], "Testus testus", ["test animal"])

    def test_horns_and_shoulder(self):
        f = self.feats("The pure black horns are about 200 to 300 mm long, rather thin. A male stands about 1 m (3.3 ft) "
                       "at the shoulder to the waist.")
        self.assertEqual(f["horns"]["length_m"], [0.2, 0.3])
        self.assertIn("black", f["horns"]["colours"][0])
        self.assertEqual(f["shoulder_m"], [1.0, 1.0])

    def test_tail_against_total(self):
        f = self.feats("Badgers measure 520 to 875 mm from head to tail, with the tail making up only 100 to 155 mm of this length.")
        self.assertEqual(f["total_m"], [0.52, 0.875])
        self.assertEqual(f["tail_m"] if "tail_m" in f else f["tail"]["length_m"], [0.1, 0.155])

    def test_a_horn_span_is_no_length_and_females_are_dropped(self):
        f = self.feats("The horn span is wide and can reach 130 cm. Female horns average about 120 mm.")
        self.assertIsNone(f["horns"]["length_m"])

    def test_conversions_in_brackets(self):
        f = self.feats("Adult males are 4.3–4.9 ft (1.3–1.5 m) long from nose to tail, stand 2.7–3.4 ft (82–104 cm) high at the shoulder.")
        self.assertAlmostEqual(f["shoulder_m"][0], 0.823, places=2)
        self.assertAlmostEqual(f["total_m"][1], 1.494, places=2)

    def test_a_tail_inside_a_longer_measure_is_not_the_subject(self):   # the bobcat, 2026-11-12
        f = self.feats("It reaches a total length, including the tail, of up to 125 cm. The adult is 47.5–125 cm (18.7–49.2 in) "
                       "long from the head to the base of its distinctive stubby tail, averaging 82.7 cm (32.6 in); the "
                       "tail is 9 to 20 cm (3.5 to 7.9 in) long.")
        self.assertEqual(f["tail"]["length_m"], [0.09, 0.2])
        self.assertEqual(f["tail"]["words"], ["short"])   # "stubby"; the "long" that closes the figure is no word for it
        self.assertEqual(f["total_m"], [1.25, 1.25])
        self.assertEqual(f["head_body_m"], [0.651, 1.0385])
        self.assertEqual(ap.feature_lead({"features": f}), "Tail short, about 15 cm.")

    def test_a_tail_a_length_includes_keeps_its_own_figure(self):
        f = self.feats("It is 1 m long, including a tail of 30 to 40 cm.")
        self.assertEqual(f["tail"]["length_m"], [0.3, 0.4])

    def test_feature_lead(self):
        app = {"features": {"horns": {"described": True, "words": ["long", "curved"], "colours": ["black"], "length_m": [0.15, 0.28]},
                            "tail": {"words": [], "length_m": [0.1, 0.2]}, "shoulder_m": [1.0, 1.0], "head_body_m": [1.2, 1.8]}}
        self.assertEqual(ap.feature_lead(app), "Horns short, curved, black, about 22 cm long. Tail short, about 15 cm.")

class Prompt(unittest.TestCase):
    def test_lead_inserted_and_kept_under_800(self):
        tex = "Natural coat colours of a wild adult x (X y) as seen in z; realistic, evenly lit albedo with no baked shadows."
        lead = "Coloured as the adult is described: " + "; ".join(f"region{i} pale yellowish with dark spots" for i in range(40)) + "."
        out = fm._with_lead(tex, lead)
        self.assertLessEqual(len(out), 800)
        self.assertTrue(out.startswith("Natural coat colours of a wild adult x (X y) as seen in z. Coloured as"))
        self.assertTrue(out.endswith("Realistic, evenly lit albedo with no baked shadows."))
        self.assertEqual(fm._with_lead(tex, ""), tex)


class Named(unittest.TestCase):   # a paid run for the species named (the home tile's bobcat, 2026-11-12)
    def test_a_tile_slot_or_a_four_legged_trait_card(self):
        said = []
        fauna = {"slots": [{"code": "sciurus_niger", "common": "Fox squirrel", "archetype": "tree squirrel"},
                           {"code": "branta_canadensis", "common": "Canada goose", "archetype": "waterbird", "bird": True, "kin": "mergus_merganser"},
                           {"code": "pica_hudsonia", "common": "Black-billed magpie", "archetype": "walking corvid", "bird": True},
                           {"code": "rana_luteiventris", "common": "Columbia spotted frog", "archetype": "amphibian"}]}
        got = fm.named_slots(fauna, ["lynx_rufus", "branta_canadensis", "sciurus_niger", "pica_hudsonia", "rana_luteiventris", "no_such_animal"], log=said.append)
        self.assertEqual([s["code"] for s in got], ["lynx_rufus", "branta_canadensis", "pica_hudsonia"])
        self.assertEqual(got[2]["build_archetype"], "perch")   # (a corvid on the raven's pair of models has a build: one model of its own)
        self.assertEqual(got[0]["scientific"], "Lynx rufus")
        self.assertTrue(fm.quadruped(got[0], fm._traits("lynx_rufus")))
        self.assertEqual(got[1]["kin"], "mergus_merganser")   # the tile's own slot, whole
        # (2026-11-27) and its build, as choose() gives it: a named bird is built as a bird, not as a four-legged animal
        self.assertEqual(got[1]["build_archetype"], "water")
        self.assertNotIn("build_archetype", got[0])
        self.assertTrue(all(s["why"] == "named" for s in got))
        # a slot no generic build takes (a rodent, a frog) is left out before any credits
        self.assertEqual([w.split(":")[0] for w in said], ["sciurus_niger", "rana_luteiventris", "no_such_animal"])


class SecondTry(unittest.TestCase):   # the bobcat named again after its refusal (2026-11-13)
    def test_a_named_species_refused_is_not_rebuilt_from_its_paid_jobs(self):
        refused = {"acceptance": {"served": False}}
        self.assertTrue(fm.already_refused(refused, named=True))
        self.assertFalse(fm.already_refused(refused, named=False))   # a tile's run keeps to the jobs it has
        self.assertFalse(fm.already_refused({"acceptance": {"served": True}}, named=True))
        self.assertFalse(fm.already_refused(None, named=True))       # never built: a paid job may build now

    def test_the_earlier_jobs_stay_on_the_record_and_the_runs_come_last(self):
        self.assertEqual(fm.jobs_with(["p1", "r1", "r2"], ["p2", "r3"]), ["p1", "r1", "r2", "p2", "r3"])
        self.assertEqual(fm.jobs_with(["p1", "r1", "r2"], ["r1"]), ["p1", "r2", "r1"])   # a rebuild: its job last
        self.assertEqual(fm.jobs_with(["p1"], []), ["p1"])

    def test_a_refused_preview_goes_on_the_record_and_not_among_the_models_jobs(self):
        import json, tempfile
        from pathlib import Path
        from unittest import mock
        row = {"credits": 20, "attempts": 1, "ok": False, "jobs": [{"mode": "preview", "dir": "jobs/x/p2"}],
               "pose": [{"preview": "jobs/x/p2", "ok": False, "why": ["3 separate piece(s) stand on the ground"]}]}
        with tempfile.TemporaryDirectory() as d:
            reg = Path(d) / "models.json"
            reg.write_text(json.dumps({"format": 1, "species": {"x": {"jobs": ["jobs/x/p1", "jobs/x/r1"], "credits": 50,
                                                                      "attempts": 2, "acceptance": {"served": False}}}}))
            with mock.patch.object(fm, "REGISTRY", reg):
                self.assertTrue(fm.note_unbuilt("x", row))
                self.assertFalse(fm.note_unbuilt("y", row))   # no record: the jobs' own files are the ledger
                e = json.loads(reg.read_text())["species"]["x"]
        self.assertEqual((e["credits"], e["attempts"]), (70, 3))
        self.assertEqual(e["jobs"], ["jobs/x/p1", "jobs/x/r1"])   # the last job is still the model's
        self.assertEqual(e["refused_previews"][0]["job"], "jobs/x/p2")
        self.assertIn("3 separate", e["refused_previews"][0]["why"][0])
        self.assertIs(e["acceptance"]["served"], False)


class ShortTailPrompt(unittest.TestCase):
    def test_a_short_tail_is_not_asked_to_hang(self):
        mesh, _ = fm.prompts(fm.named_slots({}, ["lynx_rufus"])[0], "El Dorado County, California")
        self.assertIn("Tail short, about 15 cm.", mesh)
        self.assertNotIn("hanging", mesh)
        self.assertIn("the short tail a stub", mesh)
        mesh, _ = fm.prompts(fm.named_slots({}, ["puma_concolor"])[0], "El Dorado County, California")
        self.assertIn("tail hanging free clear of the legs", mesh)


class ShapeGate(unittest.TestCase):   # the bobcat's long tail, found on the preview (2026-11-12)
    def gate(self, built, geometry):
        from unittest import mock
        from pathlib import Path
        with mock.patch.object(fm, "build", return_value=(built, "INFO legs\nno legs found")), \
                mock.patch.object(fm, "appearance", return_value={"features": {}}), \
                mock.patch.object(ap, "feature_check", return_value={"geometry": geometry, "texture": ["tail ringed"]}):
            return fm.shape_gate("lynx_rufus", Path("preview"), "utm10n_680_4280")

    def test_the_described_shape_passes_whatever_the_texture(self):
        self.assertEqual(self.gate(True, []), {"ok": True, "why": []})

    def test_a_long_tail_is_refused_before_the_refine(self):
        g = self.gate(True, ["tail too long: 0.43 of the head and body"])
        self.assertFalse(g["ok"]); self.assertIn("tail too long", g["why"][0])

    def test_a_mesh_the_build_cannot_use_is_refused(self):
        g = self.gate(False, [])
        self.assertFalse(g["ok"]); self.assertIn("no legs found", g["why"][0])


class Iteration8(unittest.TestCase):
    """The check's rules that let it agree with the judge (iteration 8)."""
    def test_grey_before_a_hue_is_a_low_chroma(self):
        g = ap.colour_lab("grayish-green")
        green = ap.colour_lab("green")
        self.assertLess(float(np.hypot(g[1], g[2])), 0.5 * float(np.hypot(green[1], green[2])))
        self.assertLess(g[1], 0)   # still a green
        self.assertGreater(float(np.hypot(*ap.colour_lab("yellowish-brown")[1:])), 20)   # a hue modifier stays a hue

    def test_a_pale_patch_in_a_described_coat_colour(self):
        cream = ap.colour_lab("cream")
        self.assertEqual(ap.described_pale(cream, {"upperparts": {"colours": ["whitish-cream"]}}, ap.MATCH_DE), "whitish-cream")
        # the pale end of a range of individuals is no pattern on one animal
        self.assertIsNone(ap.described_pale(cream, {"body": {"colours": ["dark brown", "almost white"]}}, ap.MATCH_DE))

    def test_one_marking_per_pattern_over_the_body(self):
        regs = {"body": {"colours": [], "markings": [{"pattern": "stripes", "colours": ["yellow"]}]},
                "upperparts": {"colours": ["black"], "markings": [{"pattern": "stripes", "colours": ["yellow", "white"]}]}}
        black, white = ap.colour_lab("black"), ap.colour_lab("white")
        mr = {"upperparts": (np.array([black] * 8 + [white] * 2), np.ones(10)), "flanks": (np.array([black] * 10), np.ones(10))}
        st = ap.colour_stats(mr, regs)
        self.assertEqual(list(st["body_marks"]), ["yellow/white stripes"])
        self.assertFalse(ap.colour_fails(st, ap.CHECK_PARAMS)["fails"])   # white stripes, as one source gives them

    def test_a_snakes_underside_is_not_judged(self):
        regs = {"upperparts": {"colours": ["black"], "markings": []}, "underparts": {"colours": ["yellow"], "markings": []}}
        grey = ap.colour_lab("grey")
        mr = {"upperparts": (np.array([ap.colour_lab("black")] * 10), np.ones(10)), "underparts": (np.array([grey] * 10), np.ones(10))}
        self.assertTrue(ap.colour_fails(ap.colour_stats(mr, regs), ap.CHECK_PARAMS)["fails"])
        st = ap.colour_stats(mr, regs, kind="snake")
        self.assertTrue(st["regions"]["underparts"].get("hidden"))
        self.assertFalse(ap.colour_fails(st, ap.CHECK_PARAMS)["fails"])

    def test_known_verdicts(self):
        k = ap.known_verdicts()
        self.assertTrue(any(x["verdict"] == "rejected" and x["model"] != "current" for x in k))
        self.assertTrue(all(x["verdict"] in ("accepted", "rejected") for x in k))


if __name__ == "__main__":
    unittest.main()


class LamarBirds(unittest.TestCase):
    """The reading rules of 2026-11-27 (the Lamar Valley birds' descriptions, before any credits)."""

    def test_a_bill_is_not_the_heads_colour(self):
        f = facts("Adults have a short, thick, white bill and white frontal shield, which usually has a reddish-brown spot "
                  "near the top of the bill between the eyes.")
        self.assertEqual({(r, p) for r, _, p in f}, {("head", "bill")})
        self.assertIn(("head", "orange", "bill"), facts("Adults have short yellowish legs and an orange bill with a dark tip."))

    def test_a_colour_before_two_body_words_is_both(self):
        f = facts("Canada geese can be identified by their long black head and neck, and their bill, which has a distinctive "
                  "white mark near their chin.")
        self.assertIn(("head", "black", None), f)
        self.assertIn(("neck", "black", None), f)
        self.assertNotIn(("neck", "white", None), f)
        self.assertIn(("head", "white", "marks"), f)

    def test_a_colour_lies_where_it_is_said_to(self):
        f = facts("Their plumage has varying shades of brown-grey feathers on their dorsal region, and typically a cream or "
                  "white color on their belly and rump.")
        self.assertIn(("upperparts", "brown-grey", None), f)
        self.assertIn(("underparts", "cream", None), f)
        self.assertIn(("upperparts", "white", "rump"), f)
        self.assertNotIn(("upperparts", "cream", None), f)
        f = facts("It is brown to olive gray on its crown, nape, back and wings, and bright white on its face, throat, chest and belly.")
        self.assertIn(("underparts", "bright white", None), f)
        self.assertNotIn(("wings", "bright white", None), f)

    def test_a_colour_in_another_animals_name(self):
        self.assertEqual(facts("However, it has a slightly longer wingspan, with more slender, elongated wings, than the red-tailed hawk."), set())
        self.assertIn(("tail", "black", "tip"), facts("It has a long black-tipped tail."))

    def test_the_female_holds_until_the_male_is_named(self):
        f = facts("The adult male is iridescent black with a brown head. The adult female is dull grey with a pale throat. "
                  "The shoulder spots appear mottled and are brown and yellow. Males have a black bill.", male=True)
        self.assertEqual(f, {("body", "black", None), ("head", "brown", None), ("head", "black", "bill")})

    def test_the_young_and_the_female_go_with_their_whole_part(self):
        f = facts("The legs and feet are both brown in adults while juveniles are pink with a slight cinnamon hue.")
        self.assertEqual(f, {("legs", "brown", None)})
        f = facts("Males are mostly grey and white with black wingtips, whereas females are predominantly brown with barred tails.", male=True)
        self.assertNotIn("brown", {c for _, c, _ in f})

    def test_a_plumage_of_one_season_is_not_the_adults(self):
        self.assertEqual(facts("Other sources describe the male's first winter plumage as follows: all plumage greenish-black with beige and rust edges."), set())
        self.assertEqual(facts("Non-breeding birds do not have the spotted underparts and have light yellow legs."), set())

    def test_plural_body_words_and_upper_parts(self):
        self.assertIn(("underparts", "white", None), facts("Their breasts are white or cream-colored."))
        self.assertIn(("upperparts", "brown", None), facts("Their upper parts are mostly brown, but also have black streaks."))
        self.assertIn(("head", "rich red", None), facts("They have a characteristic white forehead and rich red-coloured cheeks."))

    def test_a_named_form_is_not_the_animal(self):
        self.assertEqual(facts("Cross foxes have reddish brown fur with a black stripe down the back and another across the shoulders.",
                               names=("red fox",)), set())

    def test_the_manes_hairs_are_the_manes(self):
        f = facts("The mane is typically brownish and tinged with yellow, rust, and black hairs.")
        self.assertIn(("neck", "rust", None), f)


class Build(unittest.TestCase):   # the described build in the mesh prompt (the American badger, 2026-11-27)
    def test_the_build_is_read_and_led(self):
        src = [{"sections": [("Description", "The animal has a stocky and low-slung body with short, powerful legs. "
                                             "Its slender bill is black. The tail is 10 to 15 cm long.")]}]
        f = ap.features_from(src, "Testus testus", ["test animal"])
        self.assertEqual(f["build"], ["stocky", "low-slung", "short legs"])
        self.assertIn("Build stocky, low-slung, with short legs.", ap.feature_lead({"features": f}))

    def test_words_that_contradict_say_nothing(self):
        src = [{"sections": [("Description", "It has long legs. Elsewhere it is said to have short legs and a compact body.")]}]
        self.assertEqual(ap.features_from(src, "Testus testus", [])["build"], ["compact"])
        self.assertNotIn("build", ap.features_from([{"sections": [("Description", "The tail is 10 to 15 cm long.")]}], "Testus testus", []))


class Summary(unittest.TestCase):
    def test_a_bill_by_its_first_colour_and_every_region_said(self):   # (2026-11-27: the coot's bill read "white, reddish-brown, red")
        app = {"regions": {"body": {"colours": ["dark grey"], "markings": []},
                           "head": {"colours": [], "markings": [{"pattern": "bill", "colours": ["white", "reddish-brown", "red"]},
                                                                {"pattern": "patches", "colours": ["white"]}]}}}
        self.assertEqual(ap.summary_text(app), "body dark grey; head with a white bill with white patches")

    def test_a_marking_beside_the_bill_is_not_the_bills(self):   # the Barrow's goldeneye
        f = facts("Breeding males have a single white patch on each side of the face at the base of the bill.")
        self.assertEqual(f, {("head", "white", "patches")})


class WingBar(unittest.TestCase):
    def test_a_wing_bar_is_a_line_and_barred_wings_are_bars(self):   # the red-winged blackbird, 2026-11-27
        f = facts("The male is all black with a red shoulder and yellow wing bar.", male=True)
        self.assertIn("lines", {p for _, c, p in f if c == "yellow"})
        self.assertNotIn("bars", {p for _, _, p in f})
        self.assertIn(("wings", "black", "bars"), facts("Adults are brown with black bars on the back and wings."))

class Rodents(unittest.TestCase):   # the rodent build, 2026-11-27 (tools/build_rodent.py; the Lamar Valley models)
    def test_a_rodent_or_a_rabbit_on_its_own_machine_takes_the_rodent_build(self):
        gs = {"code": "urocitellus_armatus", "archetype": "ground colony", "scale": 1.0}
        self.assertEqual(fm.rodent_build(gs), "rodent")
        self.assertEqual(fm.rodent_build({"code": "tamias_minimus", "archetype": "small rodent", "scale": 1.5}), "rodent")
        self.assertEqual(fm.rodent_build({"code": "sylvilagus_nuttallii", "archetype": "hopper", "scale": 1.03}), "rodent")
        self.assertEqual(fm._kind_arch("zz_no_record", gs), ("rodent", None))   # (no registry entry: by its slot)
        self.assertIsNone(fm.rodent_build({"code": "bison_bison", "archetype": "grazer"}))   # a four-legged body plan
        self.assertIsNone(fm.reptile_build(gs))

    def test_a_stand_ins_machine_or_a_kin_far_smaller_leaves_it_a_stand_in(self):
        ok, why = fm.rodent_route({"code": "castor_canadensis", "archetype": "large rodent", "scale": 3.3})
        self.assertFalse(ok); self.assertIn("large rodent", why)
        ok, why = fm.rodent_route({"code": "ondatra_zibethicus", "archetype": "small rodent", "scale": 3.76})
        self.assertFalse(ok); self.assertIn("3.8 times its kin", why)
        said = []
        fauna = {"slots": [{"code": "castor_canadensis", "archetype": "large rodent", "scale": 3.3, "mass_kg": 21.8},
                           {"code": "marmota_flaviventris", "archetype": "ground colony", "scale": 1.77, "mass_kg": 3.35}]}
        got = fm.named_slots(fauna, ["castor_canadensis", "marmota_flaviventris"], log=said.append)
        self.assertEqual([(s["code"], s["build_archetype"]) for s in got], [("marmota_flaviventris", "rodent")])
        self.assertTrue(said and "castor_canadensis" in said[0] and "large rodent" in said[0])

    def test_the_prompt_asks_for_the_pose_the_build_needs(self):
        mesh, tex = fm._prompts({"code": "marmota_flaviventris", "archetype": "ground colony", "common": "yellow-bellied marmot"}, "Park County")
        for words in ("on all fours in profile", "the back one level line", "the belly just clear of the ground", "the tail straight out behind"):
            self.assertIn(words, mesh)
        self.assertNotIn("sitting", mesh)   # (a pose named, even to rule it out, is a pose given: the Uinta ground squirrel's previews)
        self.assertNotIn("ears upright", mesh)
        self.assertIn("coat colours", tex)
        rabbit, _ = fm._prompts({"code": "sylvilagus_nuttallii", "archetype": "hopper", "common": "mountain cottontail"}, "Park County")
        self.assertIn("the ears upright", rabbit)
        self.assertLessEqual(len(mesh), 800)

    def test_the_traced_tail_against_the_described_one(self):
        short = {"tail": {"words": ["short"], "length_m": [0.065, 0.065]}, "head_body_m": [0.23, 0.23]}   # 0.28 of head and body
        self.assertEqual(fm.rodent_shape(0.30, short), [])
        self.assertEqual(fm.rodent_shape(0.0, short), [])               # a tail the build could not trace is not judged
        self.assertIn("tail too long", fm.rodent_shape(0.60, short)[0])
        twice = {"tail": {"words": ["short"], "length_m": [0.065, 0.065]}, "head_body_m": [0.28, 0.303], "total_m": [0.28, 0.30]}
        self.assertEqual(fm.rodent_shape(0.43, twice), [])              # the total read as the head and body: 0.29, not 0.22
        self.assertIn("0.23 m (0.29)", fm.rodent_shape(0.60, twice)[0])
        words = {"tail": {"words": ["short"], "length_m": None}}
        self.assertEqual(fm.rodent_shape(0.2, words), [])
        self.assertIn("described short", fm.rodent_shape(0.4, words)[0])
        self.assertEqual(fm.rodent_shape(0.9, {"tail": {"words": ["long", "bushy"], "length_m": None}}), [])

    def test_a_rodent_is_recorded_and_built_as_one(self):
        self.assertEqual(fm._part_arch("rodent", None), "rodent")
        self.assertEqual(fm._part_arch("reptile", "sprawl"), "sprawl")
        self.assertIsNone(fm._part_arch("bird", "perch"))
        self.assertEqual(fm.BUILD_TOOL["rodent"], "build_rodent.py")
        self.assertTrue((fm.ROOT / "tools" / "build_rodent.py").exists())


class Amphibians(unittest.TestCase):   # the barred tiger salamander, 2026-11-27
    def test_larvae_are_the_young_and_a_described_mass_is_read(self):
        self.assertEqual(facts("As larvae they are dark yellow-green with light brown spots and black lateral stripes."), set())
        src = [{"sections": [("Description", "They grow to an average of 20.3 cm and weigh an average of 126 g. "
                                             "Hatchlings weigh 2 g.")]}]
        self.assertEqual(ap.features_from(src, "Testus testus", [])["mass_kg"], [0.126, 0.126])

    def test_a_sprawling_amphibian_takes_the_reptile_build_and_a_frog_does_not(self):
        self.assertEqual(fm.reptile_build({"code": "ambystoma_mavortium", "archetype": "amphibian"}), "sprawl")
        self.assertIsNone(fm.reptile_build({"code": "rana_luteiventris", "archetype": "amphibian"}))
        self.assertEqual(fm.reptile_build({"code": "x", "archetype": "tortoise", "reptile": "walk"}), "tortoise")

    def test_the_described_mass_only_where_the_cards_is_a_class_default(self):
        self.assertIsNone(fm.described_mass("bison_bison"))   # a measured mass on its card
