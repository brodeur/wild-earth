# Movement: how every animal moves, and how to say it once

Aaron, 2026-10-29: "did you do this for all animals, if not, can you - and pay special attention to pipeline steps -
how do we reproduce this effectively for every species on the planet, what are the principles of movement that can be
broadly applied, and what is species level or even at the genus, family, order, class, phylum or kingdom levels."

This page answers that: the principles, which rank of the tree each belongs to, how the client draws them today, and
the pipeline that carries them from a species record to a moving body. The code: `library/animals/locomotion.json`
(the tree of principles and numbers), `pipeline/locomotion.py` (the resolver and the allometry), `client/src/locomotion.js`
(the client's reader), the controls (`groundControl.js`, `squirrelControl.js`, `flierControl.js`, `flight.js`,
`woodpeckerControl.js`), the AI (`animals.js`) and the rigs (`animalModels.js`).

## The principle, stated once

An animal is drawn by a few floats a frame (the part rig: phase, amplitude, pose, flick, plus four extras; the deer's
skin path: a clip, a phase, a blend and a bend). Nothing about how a body moves is written per species if a wider
group shares it. A fact is stated once at the widest rank where it holds, and a narrower group states only what
differs. A species states its size, its mass, its measured speeds where known, and its displays. Everything else
derives: from the taxon above it and from its body by allometry (the laws that relate speed, cadence and stride to
mass and leg length across animals). So a new species on a new tile moves from its taxonomy and its body alone, and a
naturalist's sign-off adjusts numbers, not code.

## The ranks, and what each one owns

| rank | what it owns | examples in the tree |
|---|---|---|
| kingdom (Animalia) | muscle pulls, so motion is a pull toward a point; mass sets the tempo (small is quick, large is slow); the body is drawn a beat behind the thing that moved it (the lag); nothing moves by itself: a limb pushes against the world and the body follows (the stepping turn) | `lag`, `turn` defaults |
| phylum (Chordata) | an axial skeleton: the head leads, the spine bends toward the turn, the tail trails; bilateral, faces where it goes | `bend` (the spine's share of the lag, the head's lead) |
| class | the limb plan and the gait family. Mammalia: limbs under the body, walk / trot / gallop by the Froude number of the hip height, a flexing spine in the gallop, a level head, an aerobic sprint of seconds to a minute by size. Aves: a biped on the ground that walks or hops with the head bobbing to hold the eyes still, wings that flap, glide and stoop, the head leading a turn on the neck, and the dive: any bird that closes its wings falls as a body of its mass does ("The dive" below). Reptilia (Squamata): sprawling limbs, the body undulating with the stride, a turn as a C-bend, a sprint of a second or two then rest (ectotherm) | `posture`, `gaits`, `sprint` scaling, `dive` (the drag of the tucked body, the steepest angle) |
| order | the foot and the travelling gait. Artiodactyla: unguligrade on hooves, a stiff walk, a long trot, a bounding gallop, the frozen head-high alert. Carnivora: digitigrade or plantigrade, the flexible spine, the stalk, the rush, the pounce. Rodentia: the bound, the sit-up, the freeze. Lagomorpha: the half-bound hop, the pivot on the hind feet, the freeze then the zigzag burst. Galliformes: runners first, a burst flush. Passeriformes: the hop, flap-and-glide. Accipitriformes and Cathartiformes: the soar. Piciformes: undulating flight, the cling | `gaits`, `cruise_of_top`, `turn` (rate and step), `lag` for the small orders |
| family | the character of the gait and the signature moves. Cervidae: the stot, the rump flag, the file. Canidae: the trot as the travelling gait, the tail's mood. Felidae: the crouched stalk and the explosive short rush, a cat does not run far. Ursidae: the amble (a pace), the bounding burst. Sciuridae: the tail flag, head-first down a trunk. Cricetidae: the scurry in runways. Corvidae: walk as well as hop. Odontophoridae: the covey's file, the topknot. Falconidae: the stoop, with the falcon's own measured body drag and a near-vertical angle | `stot`, `stalk`, `tail_flag`, the sprint's length, the turn's amplitude, the falcons' `dive` |
| genus | rarely anything: a genus differs from its family in size more than in motion | (empty in the tree today) |
| species | its size and mass (the record), its own measured speeds where known (`top_mps`, `cruise_mps`, `stalk_mps`), its displays (the lizard's push-up, the turkey's strut, the quail's assembly call), its colours, its calls | the `species` block, the record |

Below the species: the individual (its seed: a per-animal phase, a herd rank, a size variance) and the moment (its
state: fleeing, grazing, bedded; its needs: hungry is slower). Those are the AI's, not the library's. On the leg engine
the individual's body is the engine's too (2026-11-11, "Strides that vary" below): its size's own Froude bands and
cadence, its tempo, its lead, its asymmetry, and strides that drift; the size of each is the tree's `vary`.

## The principles as the client draws them today

- **The legs move first and the body follows** (kingdom). A standing turn over 0.45 rad/s plays the walk at 0.4-0.6
  of its stride at a rate from the feet's travel round the turn; the drawn body lags the control yaw by 0.15 s, at most
  25 degrees, fully when standing and not at all at a walk; a planted foot travels round the turn, not straight back
  (the leg's swing turned about the vertical: the fore feet toward the turn, the hind feet away). Deer (the skin path,
  commits 41ca4f4 and fc7bfb0), fox, coyote, lion, bear (the part rig, f09af03); the rodents, the ground birds, the
  lizard and the squirrel the same day, each in its order's way (a rabbit pivots on its hind feet with hops of the
  fore feet; a bird steps in place with the head leading; a lizard C-bends).
- **The head leads and the spine bends** (phylum). The deer's forequarters swing toward the heading the hips lag
  behind (a fan about the hips, nothing at the hips, all of it from the neck base), the head a little ahead of that.
  The part rig has no spine bend yet (open: the chest and head parts could carry it).
- **Gaits by the Froude number** (class Mammalia). Walk to Fr 0.5, trot to 2.5, gallop beyond, of the hip height: the
  controls' `walk`, `trot` and `run` and the AI's gait amplitude follow these bands; the deer's clips change at them.
- **A cruise that is not the top, and a sprint sized to the body** (class, order, family). Every body holds a cruise
  on W and sprints on Shift at its true top for seconds that scale with mass to the quarter power from 10 s at
  50 kg, a cat's rush short, a canid's long (61a9b7d). The tree gives the shares and the exponents; the records'
  masses give the seconds.
- **The bound, the hop, the sprawl, the flush, the soar** (order). Each is a rig template: the rodent template's bound
  and sit-up, the reptile template's sprawl and lateral wave, the bird template's walk, flush and wings, the quadruped
  template's walk, trot and gallop. A species names its template through its body plan; the template's constants are
  per species only where the sign-off wanted them (`RIG` in animalModels.js).
- **The feet plant and the knees bend** (kingdom, class, order; 2026-10-30, "The legs" below). The drawn quadrupeds
  other than the deer are skinned to one skeleton and posed live by the gait engine from their locomotion row: the
  gait by the Froude bands, the footfalls of the gait diagrams, each foot held where it landed and swung to a plant
  point read from the terrain, the legs solved by IK, the body's height and pitch from the planted feet.

## The legs (2026-10-30): a skeleton and a gait engine for the quadrupeds

Aaron: "the leg rigging for quadrupeds still needs work - how do we get a good result". The part rig swung each leg as
one rigid box about the shoulder or hip from sin(phase): no knee, no foot, the feet sliding over the ground, a slope
met by pitching the whole body. Now every drawn quadruped (the gray fox, the coyote, the mountain lion, the black
bear) is skinned to one standard skeleton and posed by a gait engine, `client/src/gait.js`, that plants the feet on
the terrain and bends the knees; the deer keeps its hero clips. The code: `tools/rig_quadruped.py` (the skeleton and
the weights from a built GLB's geometry), `client/src/gait.js` (the engine), `tools/bake_gait.mjs` (the far tier's
cycles from the same engine), `animalModels.js` (the `SKIN_LIVE` shader branch and the pose texture).

**The skeleton** (`tools/rig_quadruped.py`, the same 20 joints for every quadruped): Hips (the root), Spine, Chest,
Neck, Head, a tail chain of three, and per leg three bones: the upper (the shoulder or hip joint to the elbow or
stifle), the lower (to the wrist or hock), the foot (the wrist or hock to the toe). Every joint's rest orientation is
the identity, so a bone's matrix in the pose texture is [R | p - R q] for its posed head p, rest head q and rotation
R. The joints come from the geometry alone (no source skeleton: the Meshy meshes never had one and the Quaternius
sources are not in the repo): the elbow and stifle are the part pivots the build scripts found at the belly line, the
wrist and hock sit at a fraction of that height (digitigrade 0.42 and 0.5, plantigrade 0.4 and 0.45 with the heel
behind the toe), each centred on the leg column's vertices at its height, the toe at the paw's print; the shoulder
joint above and ahead of the elbow in the chest (the humerus slopes down and back), the hip above and behind the
stifle (the femur down and forward); a vertex ring is cut at each joint so the low-poly leg has an edge to bend at.
Weights go by height along the leg with a short blend at each joint; the arm and thigh skin above the elbow and
stifle takes the upper bone fading toward the shoulder and hip; the trunk splits Hips / Spine / Chest by z; the head
part Neck / Head; the tail by its arc. The record's `rig` field names the joints and the posture.

**The engine**, by the rank of the tree each principle belongs to:
- *kingdom* a limb pushes against the world and the body follows: a foot that has landed is held at the world point
  where it landed while the body passes over it; it lifts at the duty factor's phase and swings on an arc to the next
  plant point, predicted half a stance ahead of where its shoulder or hip will be at touchdown (the body's speed and
  turn rate carried forward), the height read from the terrain there. A standing turn is the same cycle run at the
  turn's step rate: the feet step round the turn because their rest offsets turn with the body, and the body follows.
- *class* Mammalia: the gait by the Froude number of the hip height (the row's `walk_mps`, `trot_mps`, with
  hysteresis); Hildebrand's footfalls (the walk's lateral sequence LH 0, LF 0.25, RH 0.5, RF 0.75; the trot's diagonal
  pairs at 0 and 0.5; the transverse gallop LH 0, RH 0.15, LF 0.5, RF 0.65, a rotary one for the cats and dogs at
  speed, the lagomorphs' own set: "The rabbits" below); the duty factor from 0.72 at the slowest walk to 0.5 at the trot and 0.4
  in the gallop; the cadence rising as v^0.45 to `stride_hz` at the trot-gallop change and nearly flat beyond, where
  the stride stretches instead (Heglund & Taylor); the body vaulting at a walk, springing at a trot, rising once a
  cycle in the gallop; the spine arching as the hind feet come under and extending as the fore feet reach; the head
  counter-pitched level over the stride (and dipped by the flick, raised when alert); the shoulder sliding fore and aft
  with its foot (the scapula's swing, which gives a real leg its reach) and a leg out of reach straightening toward
  its toe.
- *order* the foot: digitigrade (Carnivora: up on the toes, the wrist and hock in the air, the foot bone standing on
  its toe and flexing in the swing), plantigrade (Ursidae: the sole flat, the ankle low behind the toe); the bear's
  amble is a pace (the lateral pairs together) where the others trot, from the tree's `gaits.walk: amble`.
- *phylum* the head leads a turn and the spine bends toward the heading the hips lag behind (the deer's `bendOf`):
  the fore segment of the spine yaws about the Spine joint, the shoulders go with it and the planted fore feet stay,
  the IK taking up the difference; the tail lags the turn and swings with the gallop.
- *species* only its row (the Froude bands, the cadence and stride at the trot-gallop change, the posture, the turn
  block) and its skeleton; nothing is written per species in the engine. A tile without a locomotion table gets the
  numbers from the body (the hip height and a mass from it).
- The body's height is the planted feet's: the hips sit over the ground under the hind feet and the chest over the
  fore feet (the back following 80 % of a slope, the legs bending for the rest), the body rolling onto the supporting
  side; the instance matrix no longer pitches a live body with the slope. Pose (the AI's `aAnim.z`) crouches the body
  to a half (the lion's stalk, the bear's dig) and past it lowers it onto the ground with the legs folded (a sphinx:
  the fore legs under the chest, the hind legs alongside, the tail along the ground); a body in the air (a jump, a
  pounce) tucks its feet and replants on landing.

**The output**: live rows in the species' clip texture (32 rows after the baked frames, the texture then RGBA32F;
`LIVE_ROWS` in animalModels.js, `model.live`), the engine writing a row per near instance per frame (`writeRow`) in
the frame `tools/bake_clips.py` writes, and the skin shader reading the instance's row with its existing `skinFrame`
when `aClip.x` is negative (`SKIN_LIVE`): no new vertex attribute (the Metal limit) and no second sampler (the GPU's
sixteen texture units were already full with the atmosphere's and the bone texture; a separate pose texture was the
seventeenth and three.js warned). The AI's instances take the first rows (`legs.js` LegsPool, within the species'
lod1 radius, a row sticking to an instance until it leaves), the player's body the last (LegsBody). Far instances
take cycles baked offline by the same engine (`tools/bake_gait.mjs`: Idle, Walk, Trot, Gallop, Bed as
`<name>_clips.bin` + `.json`), driven by distance over each clip's stride (`farDrive`), so the far tier is the same
shader with a clip, as the deer.

**In the world** (2026-10-30, the same day): `animals.js` builds a LegsPool per legged species and, per frame, poses a
live instance from its position, drawn yaw (turnFollow's), speed, turn rate, pose, flick, the spine's bend (the control
yaw against the drawn), the lion's tail twitch and whether it is in the air (a pounce, a tree), the terrain from the
tile's heights; a live body's matrix stays level (the slope is in the legs), the far tier keeps its pitch. A dead
animal is bedded by the engine and rolled onto its side by the matrix as before. `groundControl.js` does the same for
the player (the footing's surface for the feet, the signed speed so backing steps backward, the jump in the air),
with pose to a half as the crouch (the lion's stalk). `?feet=1` draws every live foot's plant point.

**Sign-off**: `client/lineup_animals.html` runs the engine on the legged rows at `walk`, `trot`, `run` and `turn`, the
body travelling along the row with the camera following so a planted foot can be seen staying put on the ground
beside the fixed pole while the body passes; `&feet=1` marks each foot's plant point (red the fore, blue the hind,
small while swinging), `&slope=<deg>` tilts the ground, `&speed=<m/s>` sets the speed, `&far=1` draws the baked cycles
instead. Checked 2026-10-30: the coyote's walk (the planted feet still beside the pole over three frames), trot
(diagonal pairs), gallop (gathered and stretched), standing turn, bed and sniff; the fox's walk, the lion's walk,
gallop and bed, the bear's amble; in the world the player's coyote walking (a side camera: `ground.camSide = 1.4`),
up an 18-degree slope (the back pitched 14 degrees, the feet on the ground, the hips 6 cm below the chest's ground),
stepping round a standing turn at 2.2 rad/s (1.5 steps a second), galloping; AI foxes live within 56 m and on the
Walk and Bed clips beyond; the AI update 0.8 ms a frame with the mammals on the engine. Not checked: the lion and
bear in the world (none near the start), the deer herd silhouette's rows, the Yosemite tile.

## The rabbits (2026-11-02): the half-bound on the leg engine

Aaron: "Can you run a rigging pass on the rabbit". The brush rabbit and the black-tailed jackrabbit left the part
rig's rigid bound for the leg engine, with a gait set of their own chosen by the order (the tree's Lagomorpha `hop`
block, resolved into the tile's row as `hop`), not by the Froude bands alone. The code: `tools/rig_quadruped.py`
(skeleton_lago, weights_lago), `client/src/gait.js` (hopStep; the far set in farTable / farDrive),
`tools/bake_gait.mjs` (the hop's clips), `animals.js` lagoInput and `groundControl.js` (the states into the engine).

**The skeleton**: the quadrupeds' twenty joints, the tail chain's three slots given to the two ears and the scut
(Hips Spine Chest Neck Head Ear.L Ear.R Scut, the legs in their places), read from the drawn crouch as it is: the
long hind foot is the foot bone from the heel (the hock, at the rear of the sole) to the toes, flat on the ground at
rest; the shank rises forward from the heel to the stifle at the front of the haunch, the femur back up to the hip
behind it; the short fore legs as the quadrupeds'. The legs are weighted by the nearest bone along the leg's polyline
(height bands fail where the sole and the shank overlap in height); the haunch and the upper arm take the upper bone
by distance, and the bottom of the haunch, which sits on the heel in the crouch, the shank. The ears are found above
the skull's crown (the first slab down from the top that crosses the midline: above it the two stand apart), each a
joint at its root carried by the head and turned by its own rotation, so it can swivel about its length; the scut is
the tail part on one joint carried by the hips.

**The gait set** (hopStep), the footfalls as the phase each foot lands, the hind pair at 0.55 in both gaits so the
change between them blends the tables:
- *the shuffle*, below `shuffle_froude` 1.0 of the hip height (1.29 m/s for the brush rabbit, 1.69 for the
  jackrabbit): the fore feet step one after the other (FL 0, FR 0.18), the hind pair hop up after them together
  (0.55, 0.57), duty 0.6 fore and 0.62 hind; the stride kept within 0.8 of the body's length (quick short hops, the
  feet under it); the body lurches (the hindquarters wait over the planted hind feet and hop up after the chest, the
  chest waits over the fore feet: they keep 0.6 and 0.7 of the speed while their feet stand), rises a little as the
  hind pair hop and arches as they land.
- *the half-bound* above it: the fore feet land one after the other (0, 0.11), the hind pair together at 0.55 (0.58
  the trailing one), ahead of where the fore feet landed; the duty falls from 0.32 / 0.34 with speed (to about 0.14 at
  full stretch: a hare is mostly in the air); after the push-off a flight with the body extended (the spine flexing to
  `flex_rad` 0.28 the other way, the body at its highest, nose-up at the push-off and down over the fore feet), then
  the back arching and the hips carried forward as the hind feet swing up under the chest; the long foot flat in the
  stance, the heel rising off it at the push-off, the leg folding at the hock in the swing (which starts quickly);
  stride length and rate from the row's cadence (`stride_hz`, `stride_m` at the trot-gallop change). On the move the
  crouch leans forward: the back flatter, the hindquarters up, the head lower.
- *the hares' lope and observation hop* (the tree's genus Lepus, `hop.observe`): above trot_mps every 4-7 bounds one
  is 1.4 times as long and raised by 0.6 of the hip height.
- *the standing turn* pivots on the hind feet (duty 0.88, replanted only when twisted out) while the fore pair hop
  round together (FL 0, FR 0.04, duty 0.5), the chest lifting with each hop.
- *the pose*, its sign the AI's and the player's: above 0 the sit-up (the trunk raised half a radian about the hips
  onto the hind feet, the hips up and back, the fore paws held up under the chest, the head kept level, the ears up);
  below 0 the crouch: at -0.6 the freeze (the chest down onto the belly, the haunch, already on its heels, hardly; the
  ears laid back), at -1 the form (the whole pose sunk into a shallow scrape).
- *the ears* (inp.ears, -1 laid back to 1 up and alert; by default from the pose and the speed): up and swivelling
  each on its own when alert (wider and quicker sitting up), relaxed while feeding, laid back along the neck and drawn
  together in a bound past 0.9 trot_mps, a freeze, the form and a bolt; they give a little to each bound. *The scut*
  (inp.twitch) cocks up over the rump: a bolting brush rabbit's white flash.

**In the world**: the AI's states map to the engine's (animals.js lagoInput): the form -1, the freeze -0.6 with the
ears back, the sit-up the AI's pose with the ears up, a bolt the ears back (and the brush rabbit's scut up); a dead
rabbit lies in its crouch at -1. The drawn body stays on the ground (the AI's bound lift and rock are the engine's
now); the zigzag of a bolt is still the AI's, the engine only poses it. Live within the species' lod1 radius (20 m for
the brush rabbit, 40 m for the jackrabbit), beyond it the baked set (Idle, Shuffle, Bound, Run at three quarters of
the cruise, Sit, Freeze, Form; the observation hop is the live tier's only). The player's rabbits keep their controls
(rig `rodent`: Shift still sits up, X is the brush rabbit's freeze and the jackrabbit's form) and are drawn on
LegsBody with the hop.

**Checked 2026-11-02** (the lineup with `&close=1&joints=1&weights=1` and `__animalLineup.film`, and the home tile):
both rabbits at the shuffle, the half-bound and the run (the jackrabbit's lope at 5.9 m/s), the sit-up, the freeze, the
form and the standing turn (from above); the baked Run on lod1; an AI brush rabbit foraging and bolting at 3-13 m
(live rows) at 9:12; an AI jackrabbit loping at 63 m on the baked cycles (lod2); the player's jackrabbit hopping at
2.8 and 6 m/s, turning and sitting up. The engine costs what the quadrupeds' does (9 us per live rabbit a frame in
node); in the world the AI update's median was 0.5 ms with 17 rabbits drawn and 4 live (their pool writes 0.08 ms),
the same as main's 0.5 ms at the same spot and hour (load average 15-28 from other work, 30 to 120 frames).
Weak: at full stretch the pale belly and inner thigh show where the skin stretches as the hind legs extend; the
crouch-to-run lean, the lurch, the flight and the ears' angles are first guesses; the far tier has no observation hop
and no ears' swivel; the player's freeze is X (the AI's freeze is its own).

## Strides that vary (2026-11-11): the individual, the stride, the gait, the ground, the soft parts

Aaron: "I also want the gaits to have organic variation - so the rigging has to be based on nature. Meaning, not every
stride or movement is the same." The first lane of [behaviour-rig.md](behaviour-rig.md) (its section 5). Variation comes
from causes, each a rule in the tree's `vary` block (Mammalia; the hoofed walkers' nod at Artiodactyla), never from noise
laid on the joints. The code: `client/src/gait.js` (the engine), `client/src/legs.js` (each instance's individual and
stride clock), `client/src/animalNet.js` (the stream's `sc`), `client/src/gaitMeasure.js` and `tools/gait_measure.mjs`
(the measures), `pipeline/locomotion.py` (a row carries what its taxon says differently from Mammalia's block, which is
the client's default `VARY`; `tests/test_locomotion_vary.py` holds the two equal).

**The stride clock.** Every legged animal counts its strides: `a.sc`, whose fraction is the phase and at whose zero the
left hind foot lands. Everything that varies is a function of the instance's seed (`seedOf(a.id)`) and this clock, so
it is the same on every page. The host streams the clock (one more field of the animals' stream, 3 decimals, only for
legged animals) and a mirror's engine locks to it, carried to the frame it is drawing between two samples
(`mirrorClock`): softly on the move, at once when standing. The far tier advances the same clock without an engine, so
a row newly taken goes on from it.

**The individual** (`individualParams`), from the seed and the drawn size:
- its size is its drawn size times the model's height over the species' row (an elk cow's model stands 0.87 of the
  row's hip height), so by dynamic similarity its Froude bands are sqrt(size) of the species' and its stride rate
  follows its own mass (Heglund & Taylor's mass^-0.15): a small body steps quicker with nothing set by age;
- its condition (mass at its size), its own tempo (some bodies take quicker, shorter strides at a speed), its lead in
  the gallop, a slight left-right asymmetry of its footfalls;
- a limp as an input (`{ leg, k }`: the stride a little quicker, the head nodding down onto the sound fore foot).
  Nothing sets it yet. Age is not an input: a young animal is its size and mass.

**The stride.** The tempo drifts with the stride clock (`drift`: a white part and octaves 1 to 256 strides long), so
consecutive strides are alike and distant ones are not; at each touchdown a foot draws its next landing's lateness,
reach and width from the same drift at its stride's index. A planted foot is never moved.

**The gait as a continuum.** Each foot's lag behind the left hind chases the gait's diagram the short way round at a
bounded rate, and only while the foot is in the air, so a change of gait or of lead takes about a stride and no stance
is stretched by it. The walk's fore lag slides with speed; the gallop's lag within a pair closes with speed. The lead is
the individual's own for most runs of strides and the other for the rest; through a turn it is the inside fore, kept
for some strides after. Standing, a foot left far from under its shoulder steps in after a moment, the worst first, one
at a time, and never quite square.

**The reach rule** (found by the slide measure, and the larger change to how the animals look). A stride longer than
the legs could cover left the drawn toe short of its plant point: main's elk skated 64 mm a stance at a walk and
290 mm at a gallop, its giraffe 513 mm. Now a foot is not planted further ahead than its leg will reach, a planted
foot lifts when the body has gone on past its leg's reach, the hips and the chest ride as low as the planted legs need
(at most 6 % of the leg, 12 % in the gallop: a straight-legged walker vaults over each leg), the joint gives the last
few hundredths, and the swing runs evenly over the time left to the foot's landing and leaves the ground at once. On
the move a pair of feet works about the middle of its two rest places (a mesh drawn in a walking pose keeps its stagger
only standing). So the duty factor at speed is what the legs allow, not only what the table says.

**The ground.** The stride rate answers the slope under the body (quicker, shorter steps on a climb). Past the middle of
a swing a foot looks once at where it will land and reaches a little further or shorter for flatter ground. The tile's
heights are smooth at that scale, so this shows on the player's footing (rocks, logs) more than on open ground.

**The soft parts.** The head follows the chest late and overshoots (a damped spring); the tail likewise behind the
turn and the hips' height, its far half later than its near; a hare's ears give to the bound late. The hoofed walkers'
nod at the walk is the measured range of a horse's.

**The far tier.** Each body starts at its own place in the baked cycle and plays it at its own cadence with the same
drift (`makeFar(P)`). The cycles were baked again from the new engine (30 clip sets). No baked variants.

**What each number is and where it was read** is in the tree's note (`library/animals/locomotion.json`, Mammalia
`vary`). Measured: the trot's stride interval spread (2 % within a horse, 2 to 3 times that between horses: Drevemo et
al. 1980), a coyote's mass spread (Way 2007), the share of right leads (Cully et al. 2018) and the strength of an
individual's preference (Hackert et al. 2008), the stride rate's answer to slope (Parsons et al. 2008; Hoyt et al.
2006), a horse's nod at the walk (Rhodin et al. 2022), a lame horse's stride (Serra Braganca et al. 2021), a mouse's
stance width spread (Amende et al. 2005, the only one found). Taken from people because no quadruped series was found:
the memory of stride intervals (DFA alpha 0.87 +- 0.15: Hausdorff et al. 1997). By eye, and said so in the note: the
walk's and the gallop's spread, the feet's lateness and the asymmetry (inside Hildebrand 1968's range for one dog), the
lags' slide with speed, how long a lead is kept and the inside lead on a turn, the springs, the standing step, the
foothold, the reach rule's three numbers.

**Measured** (`tools/gait_measure.mjs`, the same code as the lineup's `__animalLineup.strides(species)`; 400 strides a
gait at 480 steps a second; "before" is main's engine by the same code):

| | stride interval cv (tree) | lag-1 r | DFA alpha | stride length cv | foot slide a stance, before -> after | a frame, before -> after |
|---|---|---|---|---|---|---|
| elk cow walk | 3.0 % (3.0) | 0.57 | 0.88 | 2.9 % | 64.4 mm -> 0.0 | 9.2 -> 10.2 us |
| elk cow trot | 2.0 % (2.0) | 0.56 | 0.86 | 2.0 % | 124.2 -> 0.0 | 8.5 -> 10.9 |
| elk cow gallop | 2.0 % (2.0) | 0.56 | 0.88 | 2.0 % | 289.6 -> 0.0 | 9.1 -> 17.3 |
| coyote walk | 3.1 % (3.0) | 0.61 | 1.00 | 3.6 % | 0.4 -> 0.0 | 8.6 -> 11.4 |
| coyote trot | 2.1 % (2.0) | 0.58 | 0.99 | 2.7 % | 0.9 -> 0.0 | 9.6 -> 10.1 |
| coyote gallop | 2.1 % (2.0) | 0.60 | 0.98 | 2.6 % | 34.5 -> 0.0 | 12.9 -> 12.1 |
| mountain lion walk | 3.0 % (3.0) | 0.59 | 0.91 | 3.0 % | 27.3 -> 0.0 | 9.1 -> 9.9 |
| mountain lion trot | 2.0 % (2.0) | 0.59 | 0.92 | 2.0 % | 52.3 -> 0.0 | 8.5 -> 12.8 |
| mountain lion gallop | 2.0 % (2.0) | 0.58 | 0.91 | 2.0 % | 126.5 -> 0.0 | 9.7 -> 10.7 |
| snowshoe hare shuffle | 2.8 % (3.0) | 0.60 | 0.95 | 3.2 % | 0.0 -> 0.0 | 11.0 -> 12.1 |
| snowshoe hare bound | 1.8 % (2.0) | 0.59 | 0.96 | 2.2 % | 1.3 -> 0.0 | 10.9 -> 12.4 |
| snowshoe hare run | 1.9 % (2.0) | 0.57 | 0.93 | 1.9 % | 14.6 -> 0.0 | 10.6 -> 11.4 |

The bands: the interval's cv within 0.6 to 1.5 of the tree's, alpha in 0.6 to 1.1, slide no worse than before. All 30
legged models pass (the fauna step's too: moose, bison, wolf, zebra, giraffe, elephant and the rest). The frame costs
are single runs in node on a loaded machine (load 13): read them as about a tenth to a quarter more, 1 to 2 us an
animal; the pool holds at most 31 live animals a species. The hare is measured without its observation hop (now placed
by the stride count, so it too is the same on every page).
- *Two side by side, started in step* are a quarter stride apart after 2 to 7 s (the median of 40 pairs: 7 strides;
  the slowest pair a minute), of one size nearly the same: the individual's tempo does most of it.
- *A host and its mirror* (a minute of walk, trot, gallop with a turn, walk with a turn and a halt; the stream as
  animalNet.js sends it, 4 Hz, 80 ms late; the mirror at 50 frames a second, started elsewhere in the cycle): the
  mirror's footfalls land a median 37 mm (hare), 66 mm (lion), 71 mm (coyote), 102 mm (elk) from the host's, 90 %
  within 108 to 239 mm; with the clock unlocked 98, 432, 243 and 831 mm. The worst are at a change of gait, which the
  two pages make a few frames apart. A simulation in node, not two browsers.
- *The far tier*: forty elk on the baked cycles set walking together from one phase stayed exactly in step on main
  for as long as they walked (the in-step measure 1.00 at 60 s); now 0.92 at 1 s, 0.17 at 5 s, 0.09 at 60 s, and they
  spawn spread round the cycle (0.14).

**Seen** (the lineup's filmstrips, main on 8781 against this branch, side camera; the sheets are in the session notes'
`stride-variation-captures`): the elk's walk, trot and gallop, the coyote's three, the lion's walk and gallop, the
hare's bound. The elk and the lion changed most: main's legs splayed and stretched to cover the stride; now they stay
under the body and the gallop gathers and extends. The coyote and the hare read as before. In the world (Lamar): the
page loads, 17 leg pools build, a coyote body enters on the engine, no errors.

**Left, plainly:**
- A preferred travel speed per individual: the engine does not set speed, the AI does (`MAMMAL` walk, trot, run). The
  measured rule for that lane: the preferred trot is 1.09 x mass^0.222 m/s, the middle of the trotting range (Heglund
  & Taylor 1988); no spread between individuals was found.
- The first step from a stand as its own pattern; fatigue changing the lead.
- Baked variants for the far tier; a film of a far herd (no herd plan loaded at Lamar in this worktree; the far tier
  is shown by the measure above only).
- The mule deer plays its hero clips (`driveClips`): it already has its own place in the cycle per animal, and gets
  nothing else from this lane. A rate of its own would slide its feet at close range, because the clip's stride is
  fixed; the engine's variation needs it on the skeleton.
- The player's own body: an individual with every layer above, but its seed is not the one other pages draw it with,
  and its clock is not streamed (as before, a player's legs are each page's own).
- A herd's members are never streamed one by one (a mirror steers its own), so their strides agree only as individuals.
  The hares' ear swivels keep a clock of their own on each page (seeded by the individual, not by the stride clock).
- Attention and bouts (walk, pause, look), ears on a quadruped (no joints), the belly, breathing: the AI's, or a
  later rig's.
- Not checked: two real browsers as host and mirror; the cost in the world under a known load; the slope and the
  foothold by eye; a juvenile (foals change from trot to gallop at a lower Froude number than adults: Grossi & Canals
  2010; the engine keeps the adult's).

## The idle layer and the stance's bound (2026-11-12)

Aaron, 2026-11-11: "how do we design a pipeline that produces a beautiful model, and species-appropriate idle
behaviors". The whole account, with the model pipeline, is [avatar-realism.md](avatar-realism.md); what changed in how
a body moves:

- **A standing, feeding or bedded body keeps doing what its kind does** (`client/src/idle.js`, applied in `gait.js`;
  the tree's `idle` blocks by rank, each number with its source or "by eye" in the note; `tests/test_locomotion_idle.py`
  holds the client's default equal to Mammalia's). Always on: breathing by Stahl's rule with a debt after running, the
  weight drifting over a hind leg, the gaze in quick turns and holds (`inp.look` overrides it), the ears leading the
  gaze and flicking, the tail by family, bedded ruminants chewing. Acts by a director drawn from the seed and a clock
  (`inp.t`): shake, scratch, stretch, sit (`inp.sit`), sniff, stamp, groom, the hares' face wash; `inp.act` plays one.
  An act a skeleton cannot do by the engine's own reach is left out of that body's repertoire (`capsOf`).
- **Ears on a quadruped**: two joints after the usual twenty (the hero models carry them: wolf, grizzly), read by
  `skeletonOf` as the hares' are; a species' clip set is then 22 joints wide (`tools/bake_gait.mjs` bakes from the hero
  GLB).
- **The stance's bound**: the leg's line from the hip or shoulder to the toe stays within an angle each side of the
  vertical (Mammalia `vary`, by eye), on the ground and in the air; the duty factor at speed follows (a coyote's gallop
  0.33, an elk's 0.19 to 0.29) and the long, low gallop is gone. `tools/gait_measure.mjs` now prints each gait's duty
  factor and leg angles and checks a walk keeps over 0.5. The big ungulates walk with shorter, quicker strides until
  the rig's legs are the right length; the giraffe's walk fails the check.
- Measures: `tools/idle_measure.mjs` (rates against the tree, shares, feet, determinism, cost), `tools/idle_strip.mjs`
  (a posed skeleton as a strip of frames), the lineup's `motion=idle|graze|rest|sit`, `&act=`, `&t0=`.
- Left: the mirror's idle clock (its own page's), a neck of more than one joint and a jaw (groom, the cats' and the
  deer's scratch, the yawn, real chewing), attention (nothing calls `inp.look` yet), group size and vigilance.

## The pipeline

1. **The record** (`library/animals/<code>.json`): `taxonomy` (kingdom to genus), `mass_kg`, `size` (length, shoulder
   or wingspan), `body_plan`, the mesh and its rig template, the clips if any. A species' own measured speeds go in
   `locomotion.json`'s `species` block, with the source.
2. **The tree** (`library/animals/locomotion.json`): one node per taxon with a note (the principle in words) and the
   numbers that hold for every member: the turn's thresholds and step, the lag, the spine's share, the gaits, the
   cruise's share of the top, the sprint's length at 50 kg and its mass exponent, the posture, the flags (stot, stalk,
   sit_up, tail_flag, turn_bend, head_lead, cling), a bird's `dive` (the tucked body's drag coefficient, the steepest
   angle, the spread wings' drag in the pull-out).
3. **The resolver** (`pipeline/locomotion.py`): merges the chain kingdom -> phylum -> class -> order -> family ->
   genus -> species, deeper winning key by key, then derives the numbers nobody wrote from the body: the walk and
   trot tops from the Froude bands of the hip height (Alexander & Jayes 1983), the top speed from mass (Garland 1983,
   capped for the small and the birds), the cruise as the taxon's share, the stride rate at the trot-gallop change
   from mass (Heglund & Taylor 1988) and the stride length from it, the sprint and recovery from mass and the taxon's
   exponent, the on-the-spot turn rate and the lag from the body length, a bird's terminal speed in a dive from its
   mass and the tree's drag coefficient. `python -m pipeline.locomotion` prints the
   table for the library; the `species` step of a tile build writes `tiles/<id>/locomotion.json` for the species
   present (step 4 below).
4. **The tile** carries `locomotion.json` (a table layer like `perception.json`), fetched by `tilepackage.js` as
   `tile.locomotion`.
5. **The client** (`client/src/locomotion.js`): the hand-tuned tables (`GROUND`, `FLIERS`, the rig constants) win
   where they give a value, because a naturalist or Aaron tuned them by eye; the table fills what they leave out
   (today: cruise, sprint, recover for a species that has none) and gives a whole entry for a species with no
   hand-tuned one, so a new species moves at once. Where a derived number and a tuned one disagree by much, the table
   is the thing to question first (the deer's derived cruise is 9.2 m/s where the tuned one is 7: the tuned is a
   doe's trot, which is right for a herd on the move).
6. **Sign-off**: the lineup page shows each species idle, walking, running, turning and alert at true scale; the
   naturalist corrects the record's numbers or the tree's, never the code.

## For every species on the planet

What scales: the tree is small (a few dozen nodes for the vertebrate classes and the common orders and families) and
every species of an order inherits it; the records are a taxonomy, a mass and a size, which GBIF, Wikidata and the
field guides give for every described species; the allometry fills the numbers; the rig templates are per body plan,
not per species (quadruped, rodent, bird, flier, reptile today; a snake, a frog, a fish, a bat, an insect's tripod
gait and a spider's eight are the next templates, each one shader path on the same four floats). What does not
scale and is not meant to: a hero species' own clips (the deer), which stay rare.

What is missing, in order: the rodents' bound and the ground birds' walk on the leg engine (their templates still
swing rigid legs; the engine's footfall table has the bound ready); the deer on the engine where its clips run out (a
trot, a slope); the templates for Amphibia (the hop and the swim), Pisces
(the undulating swim), Serpentes (the lateral wave without limbs), Chiroptera (the flap on a membrane) and the
arthropods (the tripod gait at six legs, eight for the arachnids); the Froude bands driving the AI's gait choice
directly from the table instead of the per-species `trot` constants; an individual's variance (a limping old deer, a
fawn's higher cadence); and the turn's hoof planting measured against the ground rather than inferred from the clip.

## The catch

Aaron, 2026-10-30: a bit of reading on how each species catches its prey, then the rigging, so a kill reads as a bodily
act rather than a distance check. The reading, by family (the catch is a family-level principle: a cat's leap and neck
bite, a canid's mousing pounce, a hawk's talon strike, a corvid's bill stab), with its sources; then how the client
draws each, step by step as the branch lands them (docs/decisions.md "the catch rigged").

**The prey's death** (every family). A killed animal falls over 0.4 s (animals.js `CARRION.fall`, `lieStill`): the roll
onto its side and the drop follow the square of time (gravity: slow to start, hard at the ground), the gait's
amplitude slackens to nothing, the pose goes to the species' rest (the deer's bed clip blended in at a third of its
usual time; a lizard flat), the running pitch levels; where it died on a rock it stays on the rock. The lizard is prey
(solitary, nothing to unwind): the fox's pounce, the raven's and the jay's takes land on it. Then it is carrion for a
real day (Scavenge, 2026-11-02, `docs/game-scavenge.md`, `client/src/carrion.js`): the body lies in that pose and
decays through stages drawn on it (bloated, the upper flank opened as it is fed on, dried, then a few pale bones that
fade), smells of "dead animal" farther as it bloats, glows for the carrion eaters, and is shared through the game
server so every player sees the same carcass at the same stage; the ten-minute carrion and the bury step are gone.

**Felidae: the leap and the neck bite.** The mountain lion is a stalk-and-ambush cat with small lungs that cannot run
far; it closes in cover, then an explosive series of bounds, strikes from behind, launches onto the prey's back and
hangs on with its claws while it delivers the killing bite to the nape at the base of the skull or to the throat
(suffocation); over within seconds. Then it feeds at the kill, crouched over it, head low. Sources: WildSafeBC,
"Cougar" (https://wildsafebc.com/species/cougar/); ExplorersWeb, "Dealing with wildlife, part 1: cougars"
(https://explorersweb.com/dealing-with-wildlife-part-1-cougars/); Santa Cruz Puma Project
(https://www.santacruzpumas.org/?p=1478). In the client (animals.js M_LEAP and M_FEED, HUNT.leapD; groundControl.js
CATCH.leap): the rush's last bound within 3.2 m is a leap of 0.45 s that homes on the prey and lands with the
forequarters over its back, the fore pair reaching (the gallop's flight pose held, then gathered under it), the body
pitching from nose-up to nose-down, the head driven down into the neck; the kill is rolled at the landing; then
45 s crouched over the kill (poseMax, the head low and working), a miss a twist away. The player's lion does the same
from its rush (the leap takes the controls for 0.45 s), and crouches to feed until a key moves it (E beside a kill
crouches again).

**Canidae: the mousing pounce.** A coyote mousing fixes a rodent by ear, the head cocked to each side, freezes in a
tense braced stance, springs high and drops on the prey hitting it with the front feet, the forelegs held straight and
braced for the jar; the first pounce often misses and three or four quick paw strikes follow, then it digs it out with
nose and paws and takes it in the jaws with a head toss. On deer a pack works the hindquarters and grabs the neck or
muzzle to pull it down. The gray fox is an ambusher: it sits still to listen and watch, then leaps and pounces to pin
the prey with its forepaws, the same mousing pounce at a smaller scale; a cottontail specialist that also climbs.
Sources: NPS Fauna Series 4, "Coyote" (https://www.nps.gov/parkhistory/online_books/fauna4/fauna10.htm); KTVQ, "A
wilder view: the hunting behavior of coyotes" (https://ktvq.com/a-wilder-view-the-hunting-behavior-of-coyotes); Deer &
Deer Hunting, a buck pulled down by coyotes
(https://www.deeranddeerhunting.com/content/articles/deer-news/graphic-video-shows-buck-dying-after-coyote-attack);
NH Nature, "Gray fox" (https://nhnature.org/visit/animal_info_sheets/gray_fox.php); USFS PSW GTR-37, mammals M074
(https://fs.usda.gov/psw/publications/documents/psw_gtr037/mammals/m074.pdf); NPS Jewel Cave, "Gray fox"
(https://home.nps.gov/jeca/learn/nature/gray-fox-urucyon-cineoargenteus.htm). In the client (animals.js M_FIX,
M_POUNCE, M_PAW, M_TOSS; groundControl.js CATCH.pounce): within 2.4 m the hunter fixes its prey for 0.45-0.8 s, frozen
and braced with the head up and the body rocking as the head cock, then springs 0.5 m (the fox) or 0.75 m (the
coyote) high with no leg swing onto where the prey was, nose-up to nose-down, the head down at the forepaws; a kill is
taken with a head toss and the nose down at it; a miss gets 4 Hz paw strikes for 0.75 s and then the nose and paws at
the spot. The player's E within 2.6 m does the same; a run onto prey springs at once.

**Accipitridae: the talon strike and the mantle.** The red-tailed hawk hunts from a perch or a stoop; it folds the
wings and drops, extending the legs and feet forward at the last moment to grab, kills by the talons piercing, then
mantles over the kill, wings half spread and drooped around it, head down. Sources: Slater Museum of Natural History,
"Red-tailed hawk" (https://www.pugetsound.edu/slater-museum-natural-history-0/exhibits/terrestrial-panel/red-tailed-hawk);
All About Birds (https://www.allaboutbirds.org/news/?p=11342). In the client (animals.js hkStoop, HUNT.hawkBrake,
H_MANTLE; flierControl.js FLARE): a stoop at prey ends 0.35 m over it and in its last 0.4 s the body pitches up and
the wings and tail flare (the brake); the kill within reach puts the hawk on the ground over it for 18-35 s, mantling
(wings half spread and drooped round it, the tail fanned, the head down and tearing). The player's hawk flying at prey
flares in the last 0.4 s, takes it on contact, is set down on the kill and mantles until it hops or takes off. Not
drawn yet: the feet coming forward (the red-tail mesh has no legs: tools/build_redtail.py deletes the generated feet;
leg parts in the builder are the next step).

**Corvidae: the bill stab.** The common raven kills small prey (voles, lizards, young rabbits, nestlings) with a
stabbing strike of the bill, repeated jabs at the head and chest until the prey is still, often striking birds in
mid-air; then it plucks and opens it with the bill. The California scrub-jay dives down and grabs a lizard in the
bill, pecks at it repeatedly, and carries it off into cover (sometimes wedged for later). Sources: Strange Animals,
"Common raven" (https://strangeanimals.info/birds/corvids/common-raven); Oregon Birds 21(1), notes on raven predation
(https://sora.unm.edu/sites/default/files/31-37%20notes%20OB%20Vol%2021%231%20Apr%202003.pdf); Tweeters, a scrub-jay
taking a lizard (https://mailman1.u.washington.edu/pipermail/tweeters/2025-September/007669.html); Macaulay Library
asset 411845921 (https://macaulaylibrary.org/asset/411845921). In the client (flight.js peck and stabDone, raven.js;
animals.js RAVEN_STAB; flierControl.js): the player's raven on the ground within reach of the bill of a lizard or vole
gives three quick hard stabs on E, the kill on the last, and the same stabs beside a carcass to feed; the AI ravens at
carrion stab in bursts of three with pauses; the player's jay takes a lizard on contact in a dive, is set down on it
and pecks three times (carrying it off is not built; no AI corvid hunts yet).

**The principle in the tree.** The catch belongs to the family rank: it is the signature move of a family, not of a
species (every cat leaps and bites the neck, every canid mouses, every hawk strikes with the feet, every corvid
stabs), so `library/animals/locomotion.json` carries a `catch` block per family (Felidae, Canidae, Accipitridae,
Corvidae, Ursidae: the move's name, its reach, the distance it is launched from, its duration and height, the miss and
the feeding pose with its time), a species block overriding only a number (the fox's reach and height, the jay's
reach). `pipeline/locomotion.py` resolves it into `tiles/<id>/locomotion.json`; `client/src/locomotion.js catchOf`
and `animals.js buildHunts` read it, so the AI picks a hunter's catch by its family and a hunter new to a tile catches
as its family does; the hand-tuned reaches in `animals.js CARRION.reach` win where set, as the controls' tables do.
What is open: the hawk's feet (leg parts in the red-tail builder), the bear's swat and the AI corvid hunt (in the tree,
not drawn), the jay carrying its take off, and the prey's own part in the hold (a deer that kicks, a rabbit that
screams and twists).

## The snake (2026-11-06): the body along the head's path

Aaron, 2026-11-06: "Are there any tiles where we can be a snake". Snakes lived on Lamar and Teton (the western
terrestrial garter snake, `thamnophis_elegans`) as AI animals on the snake template (`animalModels.js SNAKE_BODY`,
`tools/build_snake.py`, `animals.js snUpdate`), but no control drove one. `client/src/snake.js` does, inside the walkers'
control (`groundControl.js` hands a body whose entry has rig `snake` to it; `playable.js` gives every stand-in slot
whose `fauna.json` `reptile` is `snake` and that has a model of its own a `snakeEntry`).

**Lateral undulation, as a path.** A snake does not turn its body; the body follows the head. `flight.pos` is the steered
point, moving along `flight.yaw`; the head (the snout's tip) swings to either side of it in a sine of the *distance*
crawled. The wavelength is the template's crawl (L / `waveN`), and the swing is the one whose heading reaches the
template's `waveA` at a full crawl (0.7 of it at a crawl, all of it at a dash, a quarter more swimming). Every 1/120 of
the body's length the head travels goes into a trail (a ring of 512 points). The body is drawn along that trail. The
shader's `SN_PATH` mode replaces the wave and the coil with a uniform of the 40 steps' headings and the 41 nodes'
heights (`uSnPath`), and does not re-centre the curve, so the snout stays on the instance where the control puts it.
So the wave stands on the ground and the body slides through it, a turn is a curve the body follows rather than a
rigid swing, and the body lies over whatever the head crossed: the slope, a rock, the water. The depth material
(the shadow) gets the same uniform.

**Speeds from the AI.** W is the AI's crawl (`SNK.crawl` 0.12 m/s for 0.4 kg, times (0.4 kg / mass)^0.1, as
`snUpdate`), building over 1.5 s to a cruise 0.4 of the way to the dash. Shift W is the dash (`SNK.dash` 0.9 m/s), which
lasts 4 s before the body tires (a snake's muscles are anaerobic at speed). S stops: a snake does not crawl backwards. A
or D alone creeps round at the crawl. The curve is never tighter than 0.45 of the body's length in radius under way,
or 0.2 creeping round. It cannot jump. A rise over a quarter of its length is a wall, and it slides down any drop.

**Water.** A snake swims unless its slot says otherwise (`fauna.json` `swims: false`): garter snakes are semi-aquatic and
the terciopelo swims well. It swims where the water is deeper than its body and its surface is over the drawn ground.
A creek's depth runs under its draped banks, so the depth alone put the first test's snake inside the bank. Swimming,
the head rides the surface and the body lies along it.

**Acts.** X coils. The step headings blend over 1.6 s onto the template's own coil (`snakeLine`, the shader's coil on
the CPU), turned so the snout keeps its heading, the loops on the ground under them. X again crawls out of the coil a
body length and lies there basking, stretched out. Any move gets up. Leaving a coil, the trail is first replaced by
the body as drawn, so a coiled snake crawls out of its coil. Shift held still raises the fore body (the AI's alert
pose). E flicks the forked tongue (a small line mesh at the snout, three flicks): that is the sniff (`scent.js` takes
`act.sniff` as the fox's sniff, so the scents and the sniff's wave run). E with prey in reach is the strike.

**The strike** (`strikes.js` `strike`, the snakes' one move, by family). The fore body is drawn back 0.12 of the length up
its path and raised (0.1 s), then the head is thrown straight out at the prey, up to 0.45 of the length (the body
sliding up its own path behind it). The hit lands at 0.15 s, the head is held a moment, then it comes back. The reach is
0.33 of the length plus half the prey's, measured from the head, where a snake's position is. A viper's or an elapid's
strike carries venom (see games.md "The snakes' prey").

**Where the AI snakes live** (2026-11-06): the habitat by the species' own CC0 and CC BY records on the tile, where it
has 5 or more (`fauna.json habitat_affinity`; else the fence lizard's table), and within a cell the better of open ground
with rocks or an edge and the shaded floor under the canopy. A garter snake keeps to its rocks and edges, and a forest
viper lies in the litter under the trees. The cover it flees to is the same site rule as before (`lzSites`: rocks,
trunks, the ground beside them).

**Entering.** Touching a snake, or Embody, seeds the trail with that animal's own centreline (`animalModels.js
snakeLine`: its wave phase, gait, turn and coil, on the CPU, line for line with the shader). The body taken is the one
seen, coiled if it was coiled, and the snake keeps its size. Leaving, the AI takes it back at the body's mean point
and heading, coiled or stretched out (`animals.js` release has a snake branch: it was getting the fence lizard's states).

**The camera** sits round the body's middle, not the head, behind and over the tail: 0.5 of the length back and 0.28 up
(times `CAM_RAISE`), plus its own 0.15 and 0.08 of the length in place of `CAM_PLUS`. It frames the body at 0.2 below the
middle of the view, looking down on it between the grass.

**For the group.** A member's page draws the player's snake as its AI snakes are drawn. `snake.js sample` sends the
body's mean point and mean heading (where the AI's draw centres a snake), the wave's phase advanced as `snUpdate`
advances it, the gait, the turn's C, the coil and the raised head (`bodySample.js`).

## The hood (2026-11-27): a display stated in the tree

Aaron, 2026-11-27: the king cobra's "hood flare thing". A cobra that cannot leave rears the front of its body, spreads
the ribs of its neck into a hood, turns it to the threat and holds. It is a principle of a few genera, not of snakes
and not of the cobras' family: the tree (`library/animals/locomotion.json`) has no hood at Elapidae and a `hood` block
at *Ophiophagus* and at *Naja*. `pipeline/locomotion.py hood_of` reads it for a taxonomy, both snake builds write it
into the model (`extras.rig.hood`), and the client draws and plays it for any snake whose model carries one
(`client/src/hood.js hoodOf`). Nothing in the client names a species.

| the tree's key | king cobra | Naja | what it is |
|---|---|---|---|
| `rear_of_length` | 0.33 | 0.33 | the share of the body raised |
| `column_pitch_deg` | 82 | 82 | the raised column's steepest pitch |
| `nape_of_rear` | 0.12 | 0.12 | the share of the raised part over which the neck bends from the level head into the column |
| `face_deg` | 115 | 115 | how far the raised part turns to face, either way |
| `from_of_length`, `to_of_length` | 0.015 to 0.11 | 0.02 to 0.12 | the hood along the body, from the snout |
| `widest_at`, `parallel_to` | 0.2, 0.55 | 0.38, 0.38 | where along the hood it is widest, and how far its sides stay near parallel (an oval has them equal) |
| `width_of_neck` | 2.0 | 2.4 | its width over the unspread neck's |
| `depth_kept` | 0.6 | 0.6 | how much of the neck's depth is left |

The tree's notes say where each was read and which are by eye. The head's height follows from them: 0.26 of the
length, 0.86 m on a 3.3 m king cobra.

**Drawn** by the snake template (`animalModels.js`, `SN_HOOD`). The display is one number, 0 to 1, on the template's
spare instance channel (`aAnim2.w`): the body rears over the first 0.7 of it (`snRearK`) and the hood spreads from 0.35
on (`snHoodK`). Each of the curve's 40 steps in the raised part is pitched (`snPitch`: flat at the ground, up to the
column's pitch over the lowest third, level again at the neck), so it covers less ground and rises: the snout is drawn
back to where the body leaves the ground, and the tail stays where it lay. Each section there is pitched with the body
and, in the hood, scaled wide and flat, thinner toward its edges. Reared, the flick's channel turns the raised part
to face (`snFace`, most of the twist low in the column) and no longer the head about the neck. On the player's path
mode the raised part stands on the ground where the body leaves it. `hood.js rear` is the same sum on the CPU, for the
tongue, the strike and the camera.

**Played** (`snake.js`): Q, or 1 while no prey is targeted, toggles it. Reared, the snake stops; A and D turn the raised
head, and held past the tree's `face_deg` the body creeps round under it; W creeps forward still reared at 0.6 of the
crawl; Shift W, a coil (X) or the key again lowers it; it does not rear in water. Up in 0.9 s, down in 1.2 s
(`hood.js ease`). The camera's point moves most of the way to the raised head and the camera comes in to 0.42 of its
distance.

**The AI's display** (`animals.js snUpdate` calls `hood.js aiStep` for a snake whose model has a hood; state 175). It
needs a reason: a threat the snake has noticed within 1.5 of its flight distance, or an animal at least four times its
mass (and 5 kg) that close, looked for twice a second. It rears, spreads and faces the threat (the body turning under
the raised part past what it can face) for 8 to 16 s. The threat gone for 2 s: down, watching. The threat within 0.45
of its length: a mock strike, then to its cover. Held to the end with the threat still there: it gives way and goes.
No display again for 20 s. A snake that is cold, in its cover or fleeing does not display.

**For the group**: the stream's `e3` is the display's target and `flick` the facing; each page eases its own drawn
value to the target, so a mirror's samples draw as smoothly as the host's.

## The dive (2026-11-11): a fall with the wings closed

Aaron, 2026-11-11: "Every bird should have a "dive" ability - when used, they angle downwards and tuck their wings and
"speed blurs" ripple across the edges of the viewport".

**What the player does.** In the air as any bird, 1 (or Q, or the dive slot on the bar): the nose goes down to the
species' steepest angle, the wings tuck, there is no wingbeat, and the bird gains speed as a falling body does. A and D
still turn it. With a prey animal selected and the stoop's conditions met (a hunting flier, the prey killable, in sight
and below: decisions, 2026-11-06) the same key is the stoop at that prey, as before; otherwise it is this free dive.
The birds that have it: every flier on the shared flight (`flierControl.js` `FLIERS`, and a tile's stand-ins on their
kin's entry, which read the kin's row at their own mass), the raven (`flight.js` alone), the acorn woodpecker on its
own flight (`woodpeckerControl.js`), and the
ground birds that fly only in a flush (the turkey, the quails, the grouse, the heron, the ducks: `groundControl.js`),
whose dive is a drop to the ground with the wings shut, as a quail drops into cover.

**The principle, at the class.** A bird that closes its wings is a falling body: its weight along the slope against the
drag of the tucked body. So the speed gains `g sin(angle) - g (v / terminal)^2` each second and tends to
`terminal x sqrt(sin(angle))`, where `terminal = sqrt(2 M g / (rho cd S_b))` is the speed of a vertical fall. `S_b` is
the body's frontal area, 0.00813 M^0.666 m^2 (Pennycuick 1989, the allometry the measured drag coefficients were worked
out with), `rho` sea-level air (1.23 kg/m^3), `cd` the tree's. The terminal speed rises with mass^(1/6), so nothing
per species is written: the tree gives `cd` and the steepest angle at the class (Aves) and overrides them only where a
group's own are measured (the falcons), and `pipeline/locomotion.py` (`dive_of`) derives each species' row from its
mass:

| species | mass | cd | terminal | steepest | top at that angle |
|---|---|---|---|---|---|
| golden-crowned kinglet | 6 g | 0.37 | 31 m/s | 64° | 29 m/s |
| California scrub-jay, acorn woodpecker | 80 g | 0.37 | 48 | 64° | 45 |
| California quail | 180 g | 0.37 | 55 | 64° | 52 |
| merlin | 190 g | 0.18 | 79 | 87° | 79 |
| American crow | 450 g | 0.37 | 64 | 64° | 60 |
| red-tailed hawk | 1.1 kg | 0.37 | 74 | 64° | 70 |
| common raven | 1.2 kg | 0.37 | 75 | 64° | 71 |
| turkey vulture | 1.5 kg | 0.37 | 78 | 64° | 74 |
| bald eagle | 4.5 kg | 0.37 | 94 | 64° | 89 |

These are ceilings, not what a bird does in a day: a 1 kg model falcon needs about 1200 m to come within 5% of its top
(Tucker 1998), and the radar tracks of real stoops are well under terminal (below). What keeps a jay's or a quail's
drop short is the height it has: from 27 m up a scrub-jay reached 17 m/s before the ground guard pulled it out, from
12 m 10 m/s; from the 2.3 m of its flush a quail fell for 0.65 s.

**The sources, and what has none.**
- `cd` 0.37 (Aves): the mean body drag coefficient worked out from the dives of small migrant passerines tracked by
  radar, range 0.17 to 0.77 (Hedenström and Liechti 2001, J Exp Biol 204:1167; the abstract was read, not the full
  text, so their dive speeds and angles are not quoted). It stands for every bird whose own is not measured, which is
  every group here but the falcons: a hawk's, a vulture's, an owl's or a gull's tucked drag was not found.
- `cd` 0.18 (Falconidae): the body drag measured on a peregrine at low speed, with which model falcons of 0.5 to 2 kg
  top out at 89 to 112 m/s in a vertical dive; the same paper gives the pull-out's drag (the spread wings at full lift
  slow a 1 kg falcon at 1.5 g at half its top speed), used here as `pull_g_at_half_top` for every bird (Tucker 1998,
  J Exp Biol 201:403).
- The steepest angle, 64° (Aves): the steepest dive track with a source here. A peregrine and a goshawk on tracking
  radar dived at 13 to 64°, their fastest 10 s at 31 to 39 m/s and about 30 m/s over height losses of 450 to 1080 m
  (Alerstam 1987, Ibis 129:267); a trained 1.02 kg gyrfalcon tracked optically dived at 17 to 62° from up to 500 m
  (Tucker, Cade and Tucker 1998, J Exp Biol 201:2061; its fastest is quoted second hand as about 58 m/s, the paper's
  own figure was not read). No group's own steepest angle was found measured, so the class's stands for all.
- 87° (Falconidae) has no tracked measurement behind it: the vertical stoop is Tucker's model's and the field
  descriptions'. It is the limit the stoop at prey has had here since 2026-11-06, kept for the falcons' free dive.
- Not used: a red-tail's "120 mph" (54 m/s) and a golden eagle's "150 to 200 mph" are repeated widely with no
  measurement behind them (the eagle's is a 1968 estimate, never verified).
- Not stated, for want of a source: an owl's drop with the wings held open, a vulture's or a gull's reluctance to
  stoop, a kingfisher's or an osprey's plunge. They take the class's rule until someone reads for them.

**How it ends** (decided here): the key again (a press starts it and a press ends it, as the stoop's; a held key
would take a hand from the steering); Escape, which then does not also leave the body; any key that asks for the wings
(the up arrow, Space, S, X, or H for the soar or the hover); a bump against wood; and the ground. Each frame the
pull-out is stepped ahead from where the bird is at its present speed, and where that path would come within 2 m plus
a tenth of a second of the fall of the ground, a rock's top or the water, the bird pulls out by itself. Over a wood the
crowns are the floor (the tile's canopy height), so a dive from above the trees ends over them; a bird already down
among the trunks is stopped by the ground alone. While it dives a contact skims the bird instead of landing it. The
pull-out is the stoop's (1.1 s, the nose up to 0.25 rad); the wings open, their drag sheds the speed back to the
flight's own top, and the bird flies on (a soarer circles again only after a stoop at prey).

**The tuck** is the wing rig's own, nothing new: a soarer's wings sweep back at the shoulder and the wrist (mode
`stoop`, pose 0.75), a percher's close against the body (mode `fold`, pose 1), the hawk's hands droop and its tail
closes (`flierControl.js draw`); the raven's flying model sweeps the same joints its landing fold uses 0.8 of the way,
the wing its full size and the body left along its fall (`raven.js` `tuck`); the woodpecker's wings shut as in the dip
of its undulation. A group member's diving bird shows it: the body's sample carries the pose (`bodySample.js`; the
raven's tuck goes out as its pose, which the mirror's raven folds its wings by).

**The streaks** (`client/src/speedBlur.js`): a 2D canvas over the world and under the panels, made at the first dive.
Soft pale lines point away from where the bird is heading on the screen, travel outward through a band at the frame's
edges, and come in gusts that run round the frame (the ripple); more, longer, wider and faster with speed (from the
species' cruise to its dive top), faded in at the dive's start and out through the pull-out, over a faint dark vignette.
The middle of the frame (an ellipse of the viewport's shape, 0.5 to 0.74 of the way out) is always clear, so the ground
ahead and the prey stay readable. It is not a pass of the renderer and adds no sampler, attribute or render target to
the world's shaders. With no dive on, its update returns on its first line and the canvas is not displayed. Under
`prefers-reduced-motion` there are no streaks and no ripple: only the vignette, which does not move.

![the view at a quarter, at 0.6 and at 0.9 of a red-tail's dive top](dive-streaks-strip.jpg)

![level flight and the tuck: red-tailed hawk, scrub-jay, raven, acorn woodpecker](dive-tuck-strip.jpg)

**Checked** (2026-11-11, the home tile, a headless Chrome 157 at 1280x713 on the branch's own server; the machine's
load average was 11, so the page ran at about 20 frames a second):
- Free dives from 1100 m (the hawk, the raven) and 600 m (the jay): the nose at 64°, the speed 69.7, 70.7 and 45.2 m/s
  at the pull-out against tops of 70.1, 71.2 and 45.3; the guard pulled each out 26 to 30 m over the ground of an oak
  wood (its crowns counted), and each flew on. The woodpecker from 72 m: 28.7 m/s, pulled out at 22 m, back to its
  undulation. A stand-in (the yellow-billed magpie, 158 g on the raven's row): terminal 53.6 m/s.
- The keys as the hawk: Q starts it and 1 ends it; Escape ends it and the body is kept; the up arrow, Space, S and X
  each end it; H ends it into the soar; A turns it while it dives; from a soar it starts, and after it the bird flies
  on; on the ground nothing starts and the slot is hidden.
- The stoop at prey: a brush rabbit 75 m off caught in 2.55 s, the hawk down on it and mantling, the wings tucked and
  the streaks on through it.
- The bar: all 48 flier entries of the tile (26 of the library, 22 stand-ins), the raven and the woodpecker have the
  dive first; the 15 ground birds that flush have it in the flush; no walker has it.
- A mirror's draw, without the hub: the diving bird's own sample (`bodySample`) fed to `animals.remoteSample` beside
  it; the copy's pose followed (the hawk 0.75, the raven 0.8) and its wings were tucked.
- The streaks' cost: the draw took 0.19 ms a frame on the main thread; the frame interval with them on and off,
  switched every 1.2 s through one dive, was 53.0 against 54.5 ms and 48.8 against 50.3 ms in two runs (medians 50 and
  50): no difference to be seen on a machine that loaded. With no dive on, the update returns in under 10 ns. With
  `prefers-reduced-motion` emulated the canvas held no pale pixel, only the vignette; the centre of the frame was
  clear in both.
- Not checked: a real screen's frame rate (the runs above were headless and under load); a touch device; two pages
  through the hub.

## Open

- The part rig's spine bend and head lead (the chest and head parts turning about the vertical by the lag): done for
  the quadrupeds on the leg engine (2026-10-30); open on the rodent, bird and reptile templates.
- The AI's gaits from the Froude bands of the table: the leg engine picks its gait so (2026-10-30); the AI's own
  speeds (`MAMMAL` walk / trot / run) are still hand-set, not the row's.
- An individual's variance: done on the leg engine (2026-11-11, "Strides that vary"); open: a limp and a young animal
  are inputs nothing sets, the preferred speed is the AI's, the deer is on its clips.
- The leg engine's numbers to tune by eye against footage: the duty factors, the cadence exponent (0.45), the swing
  clearance, the walk's reach, the reach rule's drop (6 % of the leg, 12 % in the gallop); the rotary gallop for Carnivora in the tree (`gaits.gallop`); a fore-aft asymmetry in
  the Meshy lion's forelegs that the rig follows.
- The rabbits on the engine (2026-11-02, "The rabbits" above): the numbers by eye against footage (the lean, the
  lurch, the flight, the duty at speed, the ears); the belly's stretch at full extension; the vole and the ground
  squirrel (Rodentia's bound) on the same hop set or their own.
- The tree's numbers for the birds' ground speeds (Garland's fit is for mammals; capped at 4 sqrt(g h) for now).
- The catch (above): the hawk's feet, the bear's swat, the AI corvid hunt, the jay's carry, the prey's struggle.
- The dive (above): no sound of the wind in it; the chase camera stays where it was (no pull back, no widening of the
  view); an owl's open-winged drop, a vulture's or a gull's shallow descent, the plunge of a kingfisher or an osprey
  into water and a merlin's level chase are not told apart from the class's fall (no source read for them); a stand-in
  falcon on a hawk's row dives as a hawk; the AI's birds do not dive but for the hawk's stoop; the drag of a hawk's or
  a raven's tucked body is the passerines' figure until one is measured.
- The snake (above): no climbing (into a shrub or up a trunk) and no hiding in cover. The coil is a flat spiral, not
  stacked loops, and basking does not flatten the body. Concertina and sidewinding are not done. A swallow after the
  kill is not drawn (the belly fills at once). The terciopelo has no model of its own: two text-to-3D previews failed the snake gate (decisions, 2026-11-06).
