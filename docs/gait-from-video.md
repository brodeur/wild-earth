# Gait from video: can stride timing measured from open footage replace the engine's estimates?

A probe, 2026-11-27. Nothing in the engine or the taxonomy tree was changed. The code, the keypoint tracks, the numbers
and the drawn frames are in [`scratch/gait-from-video/`](../scratch/gait-from-video/).

Aaron, 2026-11-27, asked whether we could "build our own motion extraction pipeline from source videos of species", so
that movement is "based on nature". The gait engine ([movement.md](movement.md), `client/src/gait.js`) takes every
number of a stride from the taxonomy tree and allometry; none is measured on the animal. The view under test: lifting
3D motion from video is the hard and licence-bound route, while 2D keypoints from side-on footage are enough to measure
what the engine is parameterised by, so video should feed or check the engine's numbers, not replace it with clips.

## The answer in short

- **The measuring works.** From a side-on clip, an openly licensed pose model and about 400 lines of Python give the
  stride period and stride length to a few per cent, the feet's phase lags to about 0.03 of a stride, and the duty
  factor to about 0.05 (a slow walk) or 0.1 (a trot). No 3D lift, no licence-bound animal shape model.
- **The footage is the limit, not the method.** About 120 candidate clips were looked at for elk, bison and wolf. Four
  were usable, three measured cleanly: one elk trot, one bison walk, one wolf walk. Three of the nine species-and-gait
  cells were filled. No open gallop was found for any of the three.
- **Against the engine** (one animal a species, 3 to 10 stride cycles each): the footfall order, the duty factor and
  the elk's nod are within the measured spread. The stride's length and period are not: the engine's walk takes shorter,
  quicker steps than the bison (18 %) and the wolf (about 26 %), and its trot longer, slower ones than the elk (16 %).
  The wolf paced (the two legs of a side together) where the engine walks a four-beat walk.
- **Recommendation:** do not build this as a stage of the tile pipeline. Build it as a small offline tool and a table of
  measured clips that **judges** the engine (as `tools/probes/held_out.py` judges a tile), and let what it shows change
  rules, at the widest rank where they hold, before any species' own number. Details under "The route, judged".

## 1. Sources

Rules: public domain, CC0 or CC BY(-SA) only, attribution recorded; no NC or ND material; each download into its own
empty directory and read only by ffprobe, ffmpeg and OpenCV. The clips are not kept (the disk): `clips.json` has each
URL and the cut, so they can be fetched again.

| id | animal, gait seen | source | licence | author | frames used |
|---|---|---|---|---|---|
| `elk_trot_1` | bull elk, trot | [Commons: Elk (Cervus canadensis).webm](https://commons.wikimedia.org/wiki/File:Elk_(Cervus_canadensis).webm), 720p transcode | public domain (PD-USGov-FWS) | U.S. Fish and Wildlife Service, National Conservation Training Center, 2014 | 75.42 to 82.60 s of the file: 174 frames at 23.976 fps, the bull about 480 px long, panned |
| `bison_walk_1` | bison cow (captive, with a calf), walk | [Commons: Juraparc 06-07-2013 - Buffalo walking with its calf.webm](https://commons.wikimedia.org/wiki/File:Juraparc_06-07-2013_-_Buffalo_walking_with_its_calf.webm), 480p transcode | CC BY-SA 3.0 | Clément Bucco-Lechat, 2013 | 2.0 to 7.67 s: 170 frames at 30 fps, about 390 px long, panned (after that she grazes and the calf covers her hind legs) |
| `wolf_walk_2` | wolf (captive; the file says eastern wolf, it looks like an arctic one), walk | [Commons: Eastern Wolves.webm](https://commons.wikimedia.org/wiki/File:Eastern_Wolves.webm), 720p transcode | CC BY-SA 3.0 | The Nature Box, 2013 | 130.9 to 135.07 s: 125 frames at 29.97 fps, about 470 px long, panned |
| `wolf_walk_1` | wild wolf, Soda Butte Creek, Yellowstone: a slow trot falling to a walk and a halt | [nps.gov video C7CB1B10...](https://www.nps.gov/media/video/view.htm?id=C7CB1B10-155D-451F-67D5E45F1EE41AE0) | a US federal work (NPS staff). The page adds that NPS multimedia "should not be presumed to be public domain"; no third party is credited | NPS / Neal Herbert, 2015 | 6.3 to 8.9 s: 78 frames at 29.97 fps, about 300 px long; **not used**: no steady gait |

The first clip was filed as a walk by the search and by its title's company; the measure showed diagonal pairs and a
0.67 s stride, and a frame-by-frame look agreed. A gait is decided by its footfalls, not by a caption.

**How much open footage there is** (three searches, each stopped at a wrap-up call when the disk ran short, so the counts
are of what was reached):

| species | candidates looked at | usable | why the rest failed |
|---|---|---|---|
| elk | about 45 (Commons, NPS on nps.gov and archive.org, red deer stand-ins) | 1 trot | grazing, bugling close-ups, rut fights, herds bunched, feet in grass, snow or water; the only side-on runs are 90 px elk in wolf-chase clips, a slow-motion road crossing with no stated factor, and two strides of a bull charging cars |
| bison | 36 (Commons, NPS Yellowstone library, European bison) | 1 walk | almost everything is grazing, standing, lying or wallowing; walks toward or away from the camera, or from a moving car; side-on herds 60 to 140 px; no open trot or run at all (stampedes are news and stock footage) |
| wolf | about 40 (Commons zoo clips, NPS Yellowstone) | 1 walk, 1 unsteady | resting zoo wolves, fences, deep snow; Yellowstone's public-domain wolves are far away (15 to 90 px); the gallops are in water or tall grass; one set under the Free Art Licence, not on the allowed list |

Nothing was rejected for its licence alone among clips that were otherwise usable. The shortage is of side-on, feet
visible, three strides, one gait.

Leads not followed (each would need more disk than the probe had, or was not reached):

- **Muybridge, Animal Locomotion (1887), public domain**, side-on against a ruled background: plates 692 (elk trotting),
  693 to 695 (elk galloping), on Commons from the USC Digital Library (for example
  [plate 692](https://commons.wikimedia.org/wiki/File:Elk_trotting_(rbm-QP301M8-1887-692).jpg)); dog gallops (plates 707
  to 710) in the Wellcome and National Gallery of Art catalogues. The frame interval is not in the Commons descriptions,
  so a plate gives phase lags and duty factor but a period only if Muybridge's own interval table is found. This is the
  only open elk gallop that turned up.
- USFWS National Conservation Training Center B-roll (fws.rev.vbrick.com): its shot logs list "Herd of bison - several
  running pan right to follow them" and "large herd of Buffalo moving quickly". Originals of 2 to 3 GB; no licence line
  on the page.
- archive.org mirrors of NPS video ("Minute Out In It: The Chase", "In Depth: The Northern Range", "Elk Herd in Valle
  Grande"), the YellowstoneNPS Flickr account, the USFWS digital library, Mexican and red wolf programme footage.

## 2. Keypoints

| model | licence | verdict |
|---|---|---|
| DeepLabCut SuperAnimal-Quadruped (weights on Hugging Face, `mwmathis/DeepLabCutModelZoo-SuperAnimal-Quadruped`) | "Modified MIT": "for academic, non-commercial purposes only"; a commercial licence by request. DeepLabCut's code is LGPL-3.0 | **not usable** under our rules; not downloaded, not run |
| ViTPose+ base (`usyd-community/vitpose-plus-base`), its animal head | weights and code Apache-2.0; the animal data it was trained on: AP-10K CC BY 4.0, APT-36K's repository MIT | **used** |
| RT-DETR r50vd (`PekingU/rtdetr_r50vd_coco_o365`), for the animal's box | Apache-2.0 | **used** |
| SMAL and its relatives (3D animal shape models) | non-commercial | not used, as the brief says |

Both models are safetensors files (no pickled code), loaded by Transformers 4.57 on torch 2.8 on this Mac's GPU, in a
venv of their own (1.4 GB with the weights; deleted after the tracks were saved). A 174-frame clip tracks in about a
minute.

What the model gives, as seen on these clips (the Transformers port names its 17 points as a person's; the layout on
an animal was read from drawn frames, not from documentation): nose, two eyes, two points at the ears' bases, and on
each side shoulder, "elbow" (it sits at the carpus), fore paw, hip (on the rump, near the tail's root), "knee" (at the
hock), hind paw. No point marks the withers or the tail. Things that had to be worked round:

- The detector knows no elk, bison or wolf. It calls them cow, horse or dog at a score near 0.3, so the floor is 0.15
  and boxes of different names for one animal are merged.
- **Left and right swap between frames.** The measure therefore does not trust the labels: it pools a pair's two paw
  points, finds footprints (a planted foot is a run of frames with a point at one place on the ground), deals them to
  two feet in turn along the travel, and uses the labels only as a vote on which foot is which.
- Dark animals lose points: the wild black wolf's hip points wandered (its "body length" came out at half the other
  wolf's).

## 3. The measure

`pose_track.py` (the box, the 17 points, and the camera's own motion from background features outside every animal's
box), then `measure.py`:

1. **The pan is taken out.** Every point is carried into the first frame's coordinates through the chain of background
   fits, so a planted foot stands still. The zoom over each clip stayed within 1.5 %.
2. **Half the stride period** from the autocorrelation of the paws' speeds against the body (in a walk or a trot the
   left and right feet of a pair are alike half a stride apart). This needs no footfall and no label.
3. **Footprints**: peaks of the pooled paw points' histogram along the travel; each footprint is the longest run of
   frames with a point within a tolerance (0.05 of a stride) of its place, its ends carried to the place at the speed
   the foot crossed with; the chain of footprints about half a stride apart that stands longest is kept.
4. **Per stride**: period (touchdown to touchdown), duty factor, the distance between a foot's footprints, each foot's
   lag behind a hind foot, the nose's height against the hip points.

Lengths are in **h**, the height of the model's hip points above the hind feet's ground line, read in the clip. On the
engine's side h is the Hips joint above the hind toes (on the elk bull the two agree within about 5 %). Only one number
is not read from the clip: the animal's real hip height in metres, which turns the speed into a relative speed
u = v / sqrt(g h) (the square root of the Froude number). It was taken as 1.10 m for the bull elk, 1.05 m for the bison
cow and 0.58 m for the wolf; 10 % off moves u by 5 %.

This is a walk-and-trot method. In a gallop the two feet of a pair land close together and the dealing in turn fails.

**How far to trust it**, from what was checked:

| quantity | stable to | how that is known |
|---|---|---|
| stride period | 1 to 3 % | the footprint value and the autocorrelation agree (0.671 against 0.672 s; 1.513 against 1.522 s; 1.098 against 1.124 s); it does not move with the tolerance (0.661 to 0.671 s; 1.513 to 1.520 s; 1.095 to 1.107 s over tolerances of 0.03 to 0.08) |
| stride length in h | about 5 % | footprints against speed times period: 1.76 against 1.80, 1.57 against 1.56, 2.10 against 2.05; an animal 20 degrees off side-on reads 6 % short |
| phase lags | 0.02 to 0.05 of a stride | the spread over strides; which fore foot is on the side of which hind foot rests on the model's vote and wants an eye on the drawn frames |
| duty factor | 0.05 (walk) to 0.1 (trot) | it moves with the tolerance: the elk's 0.27 to 0.51, the bison's 0.61 to 0.73, the wolf's 0.30 to 0.69 over tolerances of 0.03 to 0.08; one frame is 6 % of a trotting elk's stride at 24 fps |
| stride-to-stride variation | **not measurable** at 24 to 30 fps | the tree's `stride_cv` is 2 %; a frame is 4 to 6 % of these strides, so the spread measured (8 % for the elk) is the measure's own noise |

Checked by eye on raw frames: the elk's half stride of 8 frames; that the wolf's same-side legs swing together. Not
resolved by eye: which of the bison's dark legs is near. No ground truth (a force plate, hand-marked footfalls on every
stride) was available.

### Measurements

Mean, then the spread (standard deviation) across strides, then the number of strides. Feet are named as the model
voted; a clip seen from the other side would only mirror them.

| | elk bull, trot | bison cow, walk | wolf, walk (captive) |
|---|---|---|---|
| speed | 2.69 h/s, 1.76 body lengths/s; 2.96 m/s if h is 1.10 m; u 0.90 | 1.03 h/s, 0.50 body lengths/s; 1.08 m/s if h is 1.05 m; u 0.34 | 1.87 h/s, 0.92 body lengths/s; 1.08 m/s if h is 0.58 m; u 0.45 |
| stride period (all feet) | 0.671 ± 0.056 s (38) | 1.513 ± 0.074 s (10) | 1.098 ± 0.125 s (12) |
| stride length | 1.76 ± 0.18 h (38) | 1.57 ± 0.06 h (10) | 2.10 ± 0.21 h (12) |
| duty factor FL, FR | 0.42 ± 0.04 (10), 0.39 ± 0.07 (9) | 0.72 ± 0.04 (2), 0.70 ± 0.01 (3) | 0.56 ± 0.09 (3), 0.63 ± 0.06 (3) |
| duty factor HL, HR | 0.42 ± 0.07 (9), 0.38 ± 0.05 (10) | 0.68 ± 0.01 (2), 0.67 ± 0.04 (3) | 0.49 ± 0.15 (3), 0.47 ± 0.15 (3) |
| lags behind a hind foot | behind HR: FL 0.00 ± 0.05, HL 0.50 ± 0.04, FR 0.52 ± 0.10 | behind HR: FR 0.22 ± 0.01, HL 0.50 ± 0.02, FL 0.72 ± 0.02 | behind HL: FL 0.00 ± 0.13, HR 0.45 ± 0.15, FR 0.48 ± 0.12 |
| which gait that is | a trot: each hind foot with the fore foot across from it | a lateral-sequence walk: each fore foot 0.22 of a stride after the hind foot of its side | a pace at walking speed (an amble): each fore foot with the hind foot of its side |
| nose, up and down (against the hip points) | 0.066 ± 0.018 h a stride (10); lowest 0.56 ± 0.12 of a stride after FL lands, twice a stride | 0.30 ± 0.06 h (3): she carries her head low and lowers it to graze, so this is not a nod | 0.63 ± 0.14 h (3): it sniffs the ground as it goes; not a nod |
| body length (nose to hip points) | 1.53 h | 2.07 h | 2.03 h |

The wild Yellowstone wolf (`wolf_walk_1`) is left out: it slows from a trot through a walk to a halt in five seconds,
the camera re-centres in steps, and its dark coat loses the hip points. With the period set by hand over its first 2.6 s
it reads as 0.66 ± 0.09 s strides at about 1.0 m/s, which is offered as nothing more than that.

Frames with the keypoints drawn (a white paw: the measure calls it planted), and the footprints over time:

![The elk's keypoints](../scratch/gait-from-video/elk_trot_1_keypoints.jpg)
![The elk's footprints, standing bars and nose](../scratch/gait-from-video/elk_trot_1_plot.png)
![The bison's keypoints](../scratch/gait-from-video/bison_walk_1_keypoints.jpg)
![The bison's footprints](../scratch/gait-from-video/bison_walk_1_plot.png)
![The wolf's keypoints](../scratch/gait-from-video/wolf_walk_2_keypoints.jpg)
![The wolf's footprints](../scratch/gait-from-video/wolf_walk_2_plot.png)

## 4. Against the engine

`engine_at.mjs` runs `client/src/gait.js` on the model's own skeleton, as the pool does, at the clip's relative speed u
(with h the Hips joint's height), and reports the same quantities. The elk has a locomotion row on the Lamar tile. The
bison and the wolf have **none on any tile**, so the engine runs them from the body alone, and their models are small:
the wolf 0.59 m at the withers and 19 kg by the engine's rule, the bison 1.36 m and 209 kg. The column "at the animal's
size" scales the engine's period by the square root of the heights' ratio (dynamic similarity), with the real mass
given where there is no row (40 kg, 450 kg), so the rule is compared and not the model's size.

| | measured | the engine at the same u | within the spread? |
|---|---|---|---|
| **elk bull, trot, u 0.90** | | (row; model 1.50 m at the withers) | |
| stride period | 0.671 ± 0.056 s | 0.779 ± 0.016 s | **no**: 16 % slow |
| stride length | 1.76 ± 0.18 h | 2.09 ± 0.04 h | **no**: 19 % long (the same finding; length is speed times period) |
| duty factor | 0.38 to 0.42 (0.27 to 0.51 over the tolerances) | fore 0.33, hind 0.36 | yes, within the measure's 0.1 |
| lags | diagonal pairs 0.00 ± 0.05; the pairs 0.50 ± 0.04 and 0.52 ± 0.10 apart | 0.99 and 0.49; 0.48 | yes |
| nose range | 0.066 ± 0.018 h, twice a stride | 0.057 h, twice a stride | yes |
| nose lowest, of a half stride after a fore foot lands | 0.06 ± 0.12 | 0.12 ± 0.09 | yes |
| **bison cow, walk, u 0.34** | | (no row; model 1.36 m) | |
| stride period | 1.513 ± 0.074 s | 1.084 ± 0.028 s as run; 1.24 s at the animal's size | **no**: 18 % quick at her size |
| stride length | 1.57 ± 0.06 h | 1.28 ± 0.03 h | **no**: 18 % short |
| duty factor | 0.67 to 0.72 (0.61 to 0.73 over the tolerances) | 0.61 to 0.66 | yes, at the low edge |
| fore foot after the hind foot of its side | 0.22 ± 0.01 | 0.24 to 0.26 | yes, within the measure's 0.03 |
| left and right hind | 0.50 ± 0.02 | 0.50 | yes |
| **wolf, walk, u 0.45** | | (no row; model 0.59 m) | |
| stride period | 1.098 ± 0.125 s | 0.696 ± 0.019 s as run; 0.84 s at the animal's size and mass | **no**: 23 % quick at its size |
| stride length | 2.10 ± 0.21 h | 1.51 h as run; 1.57 h with its mass | **no**: 25 to 28 % short |
| duty factor | 0.47 to 0.63 (0.30 to 0.69 over the tolerances) | 0.63 | yes, but the measure is wide here |
| fore foot after the hind foot of its side | 0.00 ± 0.13 (a pace) | 0.26 (a four-beat walk) | **no** |

Reading it:

- **What the engine takes from the gait diagrams holds.** The trot's diagonal pairs, the walk's lateral sequence with
  the fore foot a quarter stride after its hind foot, duty factors near 0.65 walking and near 0.35 to 0.4 trotting, and
  the elk's nod (the tree's `soft.nod`, taken from horses) all sit inside what the clips show.
- **What the engine takes from allometry does not, in these three.** The cadence at a speed is off by 16 to 25 %, in
  opposite directions for walk and trot. The engine draws one curve through all gaits (stride rate as speed to the
  0.45 from the rate at the trot-gallop change). Fitting that one exponent to each clip gives 0.24 for the elk's trot,
  0.54 for the bison's walk and 0.69 for the wolf's walk (taking the cow as 450 kg and 1.5 m at the withers, the wolf
  as 40 kg and 0.8 m): the trot's rate changes less with speed than the curve, the
  walk's more. That points at a rule (a cadence curve per gait, at class rank), not at three species' numbers. For the
  bison part of the gap is the walk's stride cap (`sweepK`, the legs' reach at a duty of 0.66): without the cap the
  engine's curve gives 0.69 to 0.77 Hz at her relative speed (with her real mass, or the model's own) where it now
  steps at 0.92; she walked at 0.76 at the model's size.
- **The wolf paced.** Dogs are known to pace at slow speeds, and this wolf did throughout. The tree gives the
  pace only to bears (`gaits.walk: amble`). One captive animal sniffing its way across a lawn is not a rule for wolves.
- **Size.** The wolf's and the bison's models and missing rows matter more to how they step in the game today than
  anything measured here: a 0.59 m wolf of 19 kg steps at 1.44 strides a second where this wolf took 0.91.

These are single animals. "Within the spread" means within the spread of one animal's strides and the measure's own
uncertainty, not within a species' range.

## 5. The route, judged

**How many species have usable open footage.** For three of the best-filmed large mammals of the best-filmed park in
the world: one clean clip each, walks and a trot, no gallop. About one candidate in thirty was usable. The library had
61 animal records on 2026-11-11; most are smaller, shyer or less filmed, and for most of them there will be none. What open footage mostly
shows is animals standing, grazing and lying down. Where there is plenty of open side-on footage is domestic animals
(horses, dogs, cattle, sheep), and the public-domain Muybridge plates cover gallops of an elk, a bison, dogs, horses and
deer. The tree is built for exactly that: a value stated at the widest rank where it holds.

**What a measurement costs.** Finding a clip: about 20 minutes and 210 to 270 thousand tokens of an Opus agent a
species, for one clip. Measuring it: a minute of tracking, seconds of measuring, and a few minutes of a person's or a
model's eye on the drawn frames (is the gait steady, which legs are near). Disk: 1.4 GB for the environment and weights,
some tens of MB a clip, all of it transient. No money. Filming our own is the cheap way to raise the yield: a phone at
120 or 240 fps, side-on, at a wildlife park or a pasture, gives in an afternoon what the open web did not.

**Are the numbers stable enough to write into the tree as measured values with a source?**

- Stride period and stride length at a stated relative speed: stable enough as a measurement (a few per cent), but one
  animal at one speed is not a species' value. As a rule of thumb for writing one in: three animals or more, or one
  animal at three speeds, the source and the clip's frames recorded beside it, as `locomotion.json` records its
  papers.
- Phase lags and the choice of gait (walk, pace, trot; lateral or diagonal sequence): yes, with an eye on the sides.
- Duty factor: only as a check. The tree's values already sit inside what 30 fps can resolve.
- Stride-to-stride variation (`stride_cv`, the drift): no. It needs 120 fps or more and long bouts.
- Gallop: not with this method, and there was no footage.

**Should this be built as a pipeline stage?** Not as a stage of the tile pipeline: a stage must run for any species
without a person, and here the input does not exist for most species, the yield is one clip in thirty, and each clip
wants an eye. What is worth building, in this order:

1. **A judge.** A table of measured clips (`library/animals/gaits_measured.json`: source, licence, frames, relative
   speed, period, stride length, lags, with their spreads) and a check in `tools/gait_measure.mjs` that runs the engine
   at each clip's relative speed and prints where it is out, as section 4 does by hand. Three rows exist today.
2. **Change rules with it, not species.** The first rule to look at is the cadence curve per gait and the walk's
   stride cap, tested against more walks and trots (domestic stand-ins and our own filming first, since they are
   plentiful and can be shot at a high frame rate and at several speeds).
3. **Muybridge's plates for the gallop** (phase lags, the lead, duty factor), if his frame intervals can be found.
4. Species' own numbers only where three animals agree and differ from the rule.

**What the same footage could give for behaviours, without a 3D lift.** The idle layer's numbers are nearly all "by
eye" in the tree, they are rates and durations and plain angles, and the footage for them is the footage that is
plentiful (standing, grazing, resting animals; long, still, often close). Not tested here; what the same keypoints or
simple image measures would read:

- **Grazing head rhythm**: the nose's height against the feet's ground line over minutes gives how often the head
  comes up and for how long (`look.feed.every_s`, `up_s`, `rise_s`), and steps per bite while grazing. The bison clip
  already shows the shape: her nose drops 0.3 h and comes back over a few strides.
- **The shake**: its frequency is a count of oscillations of the head and shoulder points, or of the image itself,
  over a bout (the tree has a measured exponent but a set prefactor and by-eye bout length). 30 fps resolves up to
  about 10 Hz comfortably.
- **The sit**: the trunk's angle is the line from the shoulder points to the hip points in one still frame
  (`sit.trunk_deg`: 45, 47, 57, 65 by eye). Stills are far more plentiful than video and carry the same licences.
- **Tail switches, ear flicks, cud chewing, breathing at rest, scan rates**: counts a minute from the motion of a small
  region (the ear points exist; the jaw and flank need image motion, not keypoints).

So the abundant open footage suits the behaviour layer better than it suits gaits.

## What was not tested

- A gallop of anything; a walk of an elk; a trot of a bison or a wolf.
- More than one animal a species, or one animal at more than one speed.
- The measure against ground truth. The checks were its own consistency (two independent period estimates, the
  tolerance sweep) and an eye on two clips.
- Which of the bison's legs are near (the lateral sequence rests on the model's left-right vote, 0.57 and 0.79; the
  other reading would be a diagonal sequence, which hoofed walkers are not known for).
- The animals' real sizes. u carries an assumed hip height; the bison and wolf comparisons also carry the mismatch
  between the model's hip points and the engine's Hips joint on two models whose proportions are off, perhaps 15 %.
  The stride-length gaps there (18 to 28 %) are larger than that and grow, not shrink, with the other landmark.
- DeepLabCut SuperAnimal (excluded by licence, never run), ViTPose+'s other animal head (index 4, looked the same on one
  frame), a larger ViTPose+, full-resolution originals (720p and 480p transcodes were used).
- The Muybridge plates, the USFWS B-roll, the archive.org and Flickr leads, domestic stand-ins, our own filming.
- Slopes, turns, lens distortion, an animal not side-on.
- Any behaviour measure in section 5.

## Running it again

```
python3 -m venv VENV && VENV/bin/pip install torch torchvision transformers opencv-python-headless scipy matplotlib
# the two models: config.json, preprocessor_config.json, model.safetensors of usyd-community/vitpose-plus-base and
# PekingU/rtdetr_r50vd_coco_o365 from huggingface.co into MODELS/<name>/
arch -arm64 VENV/bin/python -I scratch/gait-from-video/pose_track.py CLIP.mp4 TRACK.npz --models MODELS
arch -arm64 .venv/bin/python -I scratch/gait-from-video/measure.py scratch/gait-from-video/tracks/elk_trot_1.npz OUT.json --croup-m 1.10
~/.nvm/versions/node/v24.13.0/bin/node scratch/gait-from-video/engine_at.mjs elk_bull --u 0.90
```

The saved tracks (`tracks/*.npz`) re-measure with the game's own venv; only tracking a new clip needs the models.
`run_probe.py` does all four clips and writes `results.json`.

## Seen in passing (not touched)

- `client/assets/fauna/canis_lupus.glb`: the skeleton's Tail1 joint rests 0.19 m above the ground (the hips are at
  0.43 m), and the model stands 0.59 m at the withers, a coyote's height.
- `bison_bison` and `canis_lupus` have no row in any tile's `locomotion.json`; the engine runs them from the body alone
  (19 kg and 209 kg by its rule).
- `tools/gait_measure.mjs elk_bull` reports its own walk out of band on this branch (fore duty 0.46).
- The tree gives no family a rotary gallop, though the engine has one and dogs and cats use it at speed.
