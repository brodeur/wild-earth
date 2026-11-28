# Build a rodent's or a rabbit's client GLB from any Meshy mesh (world pipeline: a tile's own animals, 2026-11-27). The one
# build for every pipeline-modelled animal of the rodent part rig, as tools/build_quadruped.py is for the four-legged
# mammals, tools/build_bird.py for the birds and tools/build_reptile.py for the reptiles: nothing in it is per species.
# The hand builds before it (tools/build_ground_squirrel.py, build_marmot.py, build_vole.py, build_chipmunk.py,
# build_rabbit.py) each carried their species' cut heights, landmarks, palette and a lofted tail; this one reads
# everything from the mesh, its texture and the species' body mass.
#
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/build_rodent.py -- \
#       <job dir or model.glb> <out.glb> --species <code> [--mass kg] [--rho kg/m3] [--flip] [--meshy-task <id>] [--debug]
#
# Source: a Meshy text-to-3D job directory (tools/meshy_generate.py: model.glb, and texture_base_color.png after a refine)
# or a GLB. Meshy's convention: the animal faces glTF +z (Blender -y), feet on the floor; --flip turns it round.
# The pose Meshy is asked for (pipeline/fauna_models.py): on all fours in profile, the back one level line, the belly
# just clear of the ground, the tail held out behind. A ground squirrel comes anyway with its fore body raised on
# straight fore legs, its own stance: the build sets such a mesh level (below).
#
# The rig is the client's rodent template (client/src/animalModels.js, "Rig templates" in docs/animal-library.md), which
# the ground squirrel's colony, the vole's runways and the rabbit's hop drive: BODY 0 the hindquarters (the root); CHEST 7
# everything ahead of the lumbar (pivot there: it flexes with the bound and rises to sit the animal up); HEAD 6 (pivot at
# the base of the neck) and LEG_A 1 (the fore pair, pivots at the elbows) children of the chest; LEG_B 2 (the hind pair,
# pivots at the stifles); TAIL 3 (inner half, pivot at its root) and TAIL_TIP 8 (outer half, pivot mid-tail, child of the
# tail). extras.rig: kind 'rodent', chest, head, fore, hind (the left pivots), tail and tail_tip where a tail is found,
# length_m.
#
# What it does:
#   - imports the mesh (one welded object, loose shards dropped), normalises it to 2.0 units nose to tail tip along y,
#     feet on z = 0, centred in x (so every threshold below is a fraction of the length), and voxel-remeshes it closed;
#   - the trunk's profile per slice of 1% of the length: the midline's belly and back heights and the half-width;
#   - the feet: the pieces on the floor either side of the midline (a gap of 1.2% of the length splits left from right:
#     a chipmunk's feet stand close under it), grouped by side and fore and hind (the largest gap in y); a piece with
#     the floor touched along the midline between its ends and nothing of the body standing over it is a tail lying on
#     the ground, not a foot; four quadrants or the build fails;
#   - the levelling: a back that slopes 12 to 40 degrees up from the hips to the shoulders is set level with the rig's
#     own parts run backwards: the fore body turned down about the lumbar, the head turned back to the pitch it was
#     modelled with (no more than 15 degrees above level), the fore legs (what joins the fore feet below the belly's
#     bottom there) carried down with their shoulders, upright as they were, and shortened to stand on the floor; the
#     hind legs (what joins the hind feet) stay; the texture's faces move with their nearest vertex. Everything is then
#     measured again on the level mesh (extras.levelled_deg);
#   - the legs: a rodent's belly hangs between its legs, almost to the ground, so a leg is no piece of its own. It is
#     what lies below the leg line (the belly's height between the feet plus 0.18 of the trunk's depth there, at least 3%
#     of the length), outside the belly's middle (beyond 0.45 of the trunk's half-width), from its foot toward the body's
#     middle by a fifth of the feet's spacing: the hand builds' rule, with their constants as proportions. Pivots at the
#     leg line (the elbows, the stifles), on the centroid of the leg's section there;
#   - the lumbar: a fifth of the way from the hips to the shoulders, at the middle of the body's depth there; CHEST is
#     everything ahead of it, ramping in over 8% of the length;
#   - the neck: 0.6 of the way from the nose to the shoulders (a rodent has no narrowing to find), at mid-depth; HEAD is
#     what lies ahead of the plane through it, 1-35% of the mesh or the build fails;
#   - the tail: behind the hips, where the body's depth first falls under 0.45 of the trunk's and its width under 0.6 of
#     the trunk's: the piece from there to the farthest point, traced along its axis (TAIL the inner half, TAIL_TIP the
#     outer). No such thinning (a vole's stub, a tail hanging down the rump): no tail part, it stays with the body;
#   - scales by the body mass at an envelope density (RHO: the fur, as the bird build's plumage; fitted on the hand
#     builds' meshes and their field-guide lengths), origin on the floor between the fore and hind pivots;
#   - colour, tiers: as the reptile build (the texture's palette voted per face; lod0 by mass and pattern); each
#     tier's vertices take the part, weight and pivot of the nearest vertex of the full mesh (a collapse averages vertex
#     groups, and a neck vertex left half chest, half head tears when the chest sits up).
# The gates (SystemExit, so pipeline/fauna_models.py counts a failed attempt and can run this on an untextured preview
# before the refine is paid): a mesh wider than long; not four feet in four quadrants; the belly on the floor between the
# feet (lying down); the back sloping more than 40 degrees from the hips to the shoulders (sitting up or rearing, the
# sentinel's pose, which the rig makes itself), or a fore body that cannot be set level (no room under it for legs); fore pivots not ahead of the hind, or a pair's pivots more than 12% of the length
# apart (a stride); a head part too large or too small.
import bpy, bmesh, sys, os, math, json
from mathutils import Vector
from mathutils.kdtree import KDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import animal_glb as A
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
SPECIES = opt('--species'); FLIP = '--flip' in argv
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JOB = SRC if os.path.isdir(SRC) else os.path.dirname(SRC)
GLB = os.path.join(SRC, 'model.glb') if os.path.isdir(SRC) else SRC
TEX = os.path.join(JOB, 'texture_base_color.png')
job = {}
try: job = json.load(open(os.path.join(JOB, 'job.json')))
except (OSError, ValueError): pass
TASK = opt('--meshy-task') or job.get('task_id') or job.get('id') or os.path.basename(JOB.rstrip('/'))
traits = {}
for d in (('traits',), ()):
    try: traits = json.load(open(os.path.join(ROOT, 'library', 'animals', *d, f'{SPECIES}.json'))); break
    except (OSError, ValueError, TypeError): pass
MASS = float(opt('--mass') or traits.get('mass_kg') or 0) or None
if not MASS: raise SystemExit(f'{SPECIES}: no body mass (trait card mass_kg, or --mass)')
# The envelope's density: a generated rodent is its fur's outline, not its flesh. Fitted on the meshes of the three
# hand-built rodents on disk and the head-and-body lengths their builds were scaled to (the California ground squirrel
# 0.26 m at 0.6 kg, the western gray squirrel 0.30 m at 0.6 kg, the California vole 0.12 m at 0.05 kg): see
# docs/animal-library.md "The rodent build".
RHO = float(opt('--rho') or 420.0)
BODY, LEG_A, LEG_B, TAIL, HEAD, CHEST, TAIL_TIP = 0, 1, 2, 3, 6, 7, 8
LEG_LINE, LEG_OUT, LEG_REACH = 0.18, 0.45, 0.2      # the leg line up the trunk's depth; outside the belly's middle; toward the middle from the foot
LUMBAR, NECK = 0.2, 0.6                              # from the hips to the shoulders; from the nose to the shoulders
TAIL_THIN, TAIL_NARROW, TAIL_MIN = 0.45, 0.6, 0.08   # the tail's depth and width against the trunk's; its least length (units of the 2.0 length)
BACK_MAX = 25.0                                      # degrees the back may slope from the hips to the shoulders
LEVEL_MIN, LEVEL_MAX, HEAD_UP = 12.0, 40.0, 15.0     # a back sloping this much is set level (degrees); past it the mesh is refused; the head's most pitch above level
smooth = A.smooth
def fail(msg): raise SystemExit(f'{SPECIES}: {msg}')

ob = A.import_glb_mesh(GLB)
me = ob.data; V = me.vertices
if FLIP:
    for v in V: v.co.x, v.co.y = -v.co.x, -v.co.y
y0, y1 = min(v.co.y for v in V), max(v.co.y for v in V)
x0, x1 = min(v.co.x for v in V), max(v.co.x for v in V)
if x1 - x0 > 1.2 * (y1 - y0): fail('the mesh is wider than long: not side-on along y (Meshy faces glTF +z)')
k0 = 2.0 / (y1 - y0); z0 = min(v.co.z for v in V); xc = (x0 + x1) / 2
for v in V: v.co = Vector(((v.co.x - xc) * k0, (v.co.y - y0) * k0 - 1.0, (v.co.z - z0) * k0))
me.update()

# ---- source colour per face (build_quadruped's sampling) ----
img = bpy.data.images.load(TEX) if os.path.exists(TEX) else next((im for im in bpy.data.images if im.size[0] > 0), None)
def srgb_to_lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
if img is not None and me.uv_layers:
    W_, H_ = img.size
    import array
    buf = array.array('f', [0.0]) * (W_ * H_ * 4); img.pixels.foreach_get(buf); px = buf
    uv = me.uv_layers.active.data
    def tex(u, v):
        i = min(W_ - 1, max(0, int((u % 1.0) * W_))); j = min(H_ - 1, max(0, int((v % 1.0) * H_))); o = (j * W_ + i) * 4
        return px[o], px[o + 1], px[o + 2]
    cols = []
    for p in me.polygons:
        us = [uv[l].uv for l in p.loop_indices]; cu = sum((Vector((a.x, a.y)) for a in us), Vector((0, 0))) / len(us)
        s = [tex(cu.x, cu.y)] + [tex(cu.x + (a.x - cu.x) * 0.6, cu.y + (a.y - cu.y) * 0.6) for a in us[:3]]
        cols.append(tuple(srgb_to_lin(sum(c[k] for c in s) / len(s)) for k in range(3)))
    COLOR_SRC = 'texture'
elif me.color_attributes:
    ca = me.color_attributes[0]; cols = []
    for p in me.polygons:
        cs = [ca.data[l].color for l in p.loop_indices] if ca.domain == 'CORNER' else [ca.data[i].color for i in p.vertices]
        cols.append(tuple(sum(c[k] for c in cs) / len(cs) for k in range(3)))
    COLOR_SRC = 'vertex colours'
else:
    cols = [A.srgb2lin(0x7a6a55)] * len(me.polygons); COLOR_SRC = 'none (neutral grey-brown)'
CENTRES = [p.center.copy() for p in me.polygons]
print('INFO colour from', COLOR_SRC, 'source faces', len(cols))

AREA = sum(p.area for p in me.polygons)
me.remesh_voxel_size = min(0.012, max(0.006, math.sqrt(AREA / 35000))); me.use_remesh_preserve_volume = True
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.voxel_remesh()
me = ob.data; V = me.vertices; NV = len(V)
print('INFO voxel %.4f' % me.remesh_voxel_size, 'remeshed', len(me.polygons), 'faces', NV, 'vertices')
adj = A.adjacency(me)
LEVELLED = None
while True:
    CO = np.array([v.co[:] for v in V])
    X, Y, Z = CO[:, 0], CO[:, 1], CO[:, 2]

    # ---- the profile along the body: per slice the half-width, the midline's belly and back ----
    BIN = 0.02
    NBIN = int(2.0 / BIN) + 1
    BI = np.clip(((Y + 1.0) / BIN).astype(int), 0, NBIN - 1)
    prof = {}
    for k in range(NBIN):
        m = BI == k
        if m.sum() < 4: continue
        mid = m & (np.abs(X) < 0.03)
        if mid.sum() < 2: continue
        zb, zt = float(Z[mid].min()), float(Z[mid].max())
        up = m & (Z > zb + 0.5 * (zt - zb))
        prof[k] = [float(np.abs(X[up]).max()) if up.any() else 0.01, zb, zt]
    KS = sorted(prof)
    if len(KS) < 20: fail('no body along the midline')
    if '--debug' in argv: print('DEBUG profile (y, w, zb, zt):', [(round(-1 + k * BIN, 2), *[round(x, 3) for x in prof[k]]) for k in KS])
    def key(y):
        k = int(min(NBIN - 1, max(0, (y + 1.0) / BIN)))
        return min(KS, key=lambda j: abs(j - k)) if k not in prof else k
    def W(y): return prof[key(y)][0]
    def ZB(y): return prof[key(y)][1]
    def ZT(y): return prof[key(y)][2]
    yk = lambda k: -1.0 + (k + 0.5) * BIN
    # the trunk: the middle half of the length, where a rodent is deepest and widest
    mids = [k for k in KS if -0.5 <= yk(k) <= 0.5] or KS
    W_TR = float(np.median([prof[k][0] for k in mids])); H_TR = float(np.median([prof[k][2] - prof[k][1] for k in mids]))

    # ---- feet: on the floor, off the midline ----
    FLOOR, LOW = 0.012, 0.03
    GAP = 0.012                                              # off the midline: what splits the left feet from the right
    off = np.abs(X) > GAP
    lowset = np.nonzero((Z < LOW) & off)[0].tolist()
    pieces = [c for c in A.components(adj, lowset) if any(Z[i] < FLOOR for i in c)]
    # a piece with the floor touched along the midline between its ends, and nothing of the body standing over it, is
    # no foot: a tail lying on the ground (feet set close together touch across the midline too, under the body)
    strip = (np.abs(X) <= GAP) & (Z < FLOOR)
    def lying(c):
        ys = [Y[i] for i in c if Z[i] < FLOOR]
        if int((strip & (Y >= min(ys)) & (Y <= max(ys))).sum()) <= 0.05 * len(ys): return False
        return float(Z[(Y >= min(ys)) & (Y <= max(ys))].max()) < 0.5 * H_TR
    if '--debug' in argv: print('DEBUG feet: gap %.3f, trunk w %.3f h %.3f; pieces (y, x, n floor, lying, top over it):' % (GAP, W_TR, H_TR), [(round(float(np.mean([Y[i] for i in c if Z[i] < FLOOR])), 2), round(float(np.mean([X[i] for i in c if Z[i] < FLOOR])), 2), sum(1 for i in c if Z[i] < FLOOR), lying(c), round(float(Z[(Y >= min(Y[i] for i in c)) & (Y <= max(Y[i] for i in c))].max()), 2)) for c in pieces], 'floor verts', int((Z < FLOOR).sum()), 'of them off the midline', int(((Z < FLOOR) & off).sum()))
    pieces = [c for c in pieces if not lying(c)]
    if not pieces: fail('no feet on the floor away from the midline')
    cy = sorted((float(np.mean([Y[i] for i in c if Z[i] < FLOOR])), j) for j, c in enumerate(pieces))
    ys = [c[0] for c in cy]
    gap, ymid = 0.0, None
    for a, b in zip(ys, ys[1:]):
        if b - a > gap: gap, ymid = b - a, (a + b) / 2
    if ymid is None: fail(f'one foot piece only ({len(pieces)}): not four feet on the floor')
    feet = {}
    for yv, j in cy:
        c = pieces[j]; fl = [i for i in c if Z[i] < FLOOR]
        left = float(np.mean([X[i] for i in fl])) > 0
        feet.setdefault((yv < ymid, left), []).extend(fl)
    print('INFO foot pieces (y, x, n):', [(round(float(np.mean([Y[i] for i in pieces[j] if Z[i] < FLOOR])), 3), round(float(np.mean([X[i] for i in pieces[j] if Z[i] < FLOOR])), 3), len(pieces[j])) for _, j in cy])
    if len(feet) < 4: fail(f'feet in {len(feet)} quadrants ({sorted(("F" if k[0] else "H") + ("L" if k[1] else "R") for k in feet)}), not 4 (not standing on four feet?)')
    FY = {q: float(np.mean(Y[vs])) for q, vs in feet.items()}          # each foot's place along the body
    y_ff = (FY[(True, True)] + FY[(True, False)]) / 2; y_fh = (FY[(False, True)] + FY[(False, False)]) / 2
    if not y_ff < y_fh: fail('the fore feet are not ahead of the hind')
    for fore in (True, False):
        d = abs(FY[(fore, True)] - FY[(fore, False)])
        if d > 0.24: fail(f'the {"fore" if fore else "hind"} feet are {d / 2:.0%} of the length apart along the body: a stride')
    SPACE = y_fh - y_ff
    print('INFO feet fore y %.3f hind y %.3f spacing %.3f; trunk half-width %.3f depth %.3f' % (y_ff, y_fh, SPACE, W_TR, H_TR))

    # ---- the stance: the belly clear of the floor, the back level ----
    between = [k for k in KS if y_ff + 0.25 * SPACE <= yk(k) <= y_fh - 0.25 * SPACE] or [key((y_ff + y_fh) / 2)]
    BELLY = float(np.median([prof[k][1] for k in between])); DEPTH = float(np.median([prof[k][2] - prof[k][1] for k in between]))
    if BELLY < 0.008: fail(f'the belly is on the floor between the feet ({BELLY / 2:.1%} of the length up): lying down, not standing')
    slope = math.degrees(math.atan2(ZT(y_ff) - ZT(y_fh), SPACE))
    if LEVELLED is None and LEVEL_MIN < slope <= LEVEL_MAX:
        # ---- levelling: a rodent standing with its fore body raised (a ground squirrel's own stance on all fours: the
        # hindquarters low, the fore legs straight, the back rising to the shoulders) is set level with the rig's own parts,
        # run backwards: the fore body turned down about the lumbar, the head turned back to the pitch it was modelled with
        # (no more than HEAD_UP above level), the fore legs carried down with their shoulders, upright as they were, and
        # shortened to stand on the floor. Then everything is measured again on the level mesh.
        th = math.radians(slope)
        lum = y_fh - LUMBAR * SPACE; cz = (ZB(lum) + ZT(lum)) / 2
        nose_y = float(Y.min()); neck = nose_y + NECK * (y_ff - nose_y)
        nm = (np.abs(Y - neck) < BIN) & (np.abs(X) < 0.03)
        nby, nbz = neck, ((float(Z[nm].min()) + float(Z[nm].max())) / 2 if nm.any() else (ZB(neck) + ZT(neck)) / 2)
        hm = Y < nose_y + 0.08
        hdy, hdz = float(Y[hm].mean()) - nby, float(Z[hm].mean()) - nbz
        hn = math.hypot(hdy, hdz); hdy, hdz = hdy / hn, hdz / hn
        phi = math.atan2(hdz, -hdy)                                   # the head's pitch above level, as modelled
        back = min(th, max(0.0, min(phi, math.radians(HEAD_UP)) - (phi - th)))
        sm = np.vectorize(smooth)
        def turn(y, z, py, pz, a): return py + (y - py) * np.cos(a) - (z - pz) * np.sin(a), pz + (y - py) * np.sin(a) + (z - pz) * np.cos(a)
        nby1, nbz1 = turn(nby, nbz, lum, cz, th)
        zlf = ZB(y_ff)                                                # the fore legs' own line: the belly's bottom at the fore feet
        hy1, hz1 = turn(y_ff, zlf, lum, cz, th)                       # the shoulders' hinge, carried down
        if zlf < 0.03 or hz1 < 0.02: fail(f'the back slopes {slope:.0f} degrees and the fore body cannot be set level (its shoulders would lie on the floor)')
        k = hz1 / zlf
        # the legs by what joins each foot below its own line (a long hind foot reaching forward under the belly is not
        # the chest's, a paw under the chin not the head's)
        def joined(fore, line):
            ok = (Z < line + 0.03) & ((Y > neck - 0.25) & (Y < y_ff + LEG_REACH * SPACE + 0.06) if fore else (Y > y_fh - LEG_REACH * SPACE - 0.5))
            seeds = set(feet[(fore, True)]) | set(feet[(fore, False)])
            m = np.zeros(NV, bool); m[[i for c in A.components(adj, np.nonzero(ok)[0].tolist()) if seeds & set(c) for i in c]] = True
            return m
        zlh = ZB(y_fh)
        FJ, HJ = joined(True, zlf), joined(False, zlh)
        cw = np.where(HJ, 0.0, sm(lum + 0.03, lum - 0.05, Y))            # 1 ahead of the lumbar (forward is -y)
        y1, z1 = turn(Y, Z, lum, cz, th * cw)
        wl = np.where(FJ, sm(zlf + 0.03, zlf - 0.03, Z), 0.0)
        wh = sm(0.0, 0.08, (Y - nby) * hdy + (Z - nbz) * hdz) * (1.0 - wl)
        y2, z2 = turn(y1, z1, nby1, nbz1, -back * wh)
        y1 = np.where(wh > 0, y2, y1); z1 = np.where(wh > 0, z2, z1)
        yl, zl = hy1 + (Y - y_ff), hz1 + (Z - zlf) * k                    # the leg upright under its shoulder, shortened to the floor
        y1, z1 = y1 + (yl - y1) * wl, z1 + (zl - z1) * wl
        z1 = np.maximum(z1, float(z1[FJ | HJ].min()))                     # the floor is the feet's (a stray fragment turned under it is brought up)
        zmin, lo, hi = float(z1.min()), float(y1.min()), float(y1.max()); f = 2.0 / (hi - lo)
        if '--debug' in argv: i_ = int(np.argmin(z1)); print('DEBUG level: zmin %.3f at x %.3f y %.3f (was z %.3f), hinge %.3f -> %.3f, lum %.3f cz %.3f, neck %.3f, hind line %.3f' % (zmin, X[i_], Y[i_], Z[i_], zlf, hz1, lum, cz, neck, zlh))
        vk0 = KDTree(NV)                                                  # the source's faces (the colours) go where their nearest vertex went
        for i in range(NV): vk0.insert(V[i].co, i)
        vk0.balance()
        NEW = [Vector((float(X[i]) * f, (float(y1[i]) - lo) * f - 1.0, (float(z1[i]) - zmin) * f)) for i in range(NV)]
        def moved(c):
            i = vk0.find(c)[1]; d = c - V[i].co
            return NEW[i] + d * f
        CENTRES = [moved(c) for c in CENTRES]
        for i in range(NV): V[i].co = NEW[i]
        me.update()
        LEVELLED = slope
        print('INFO levelled: the back sloped %.1f deg; the fore body turned down about the lumbar, the head turned back %.1f deg (modelled %.1f above level), the fore legs shortened to %.2f' % (slope, math.degrees(back), math.degrees(phi), k))
        continue

    if abs(slope) > BACK_MAX: fail(f'the back slopes {slope:.0f} degrees from the hips to the shoulders (limit {LEVEL_MAX if LEVELLED is None and slope > 0 else BACK_MAX:.0f}): sitting up or rearing, not standing level')
    ZL = max(0.06, BELLY + LEG_LINE * DEPTH)             # the leg line: the elbows' and the stifles' height
    LEG_X = LEG_OUT * W_TR
    print('INFO belly %.3f depth %.3f back slope %.1f deg; leg line z %.3f, legs outside x %.3f' % (BELLY, DEPTH, slope, ZL, LEG_X))
    break

# ---- the neck, the lumbar, the tail's root ----
nose = V[int(np.argmin(Y))].co.copy()
neck_y = nose.y + NECK * (y_ff - nose.y)
nm = (np.abs(Y - neck_y) < BIN) & (np.abs(X) < 0.03)
NB = Vector((0.0, float(neck_y), (float(Z[nm].min()) + float(Z[nm].max())) / 2 if nm.any() else (ZB(neck_y) + ZT(neck_y)) / 2))
headv = [V[i].co for i in np.nonzero(Y < nose.y + 0.08)[0].tolist()]
NDIR = (sum(headv, Vector()) / len(headv) - NB).normalized()
lum_y = y_fh - LUMBAR * SPACE
CP = Vector((0.0, lum_y, (ZB(lum_y) + ZT(lum_y)) / 2))
# the tail: behind the hind feet, where the body first thins to a tail's depth and width and stays so
tail_y = None
rear = [k for k in KS if yk(k) > y_fh + 0.02]
for a, k in enumerate(rear):
    thin = lambda j: (prof[j][2] - prof[j][1]) < TAIL_THIN * H_TR and prof[j][0] < TAIL_NARROW * W_TR
    if thin(k) and all(thin(j) for j in rear[a:a + 3]): tail_y = yk(k) - BIN / 2; break
far = int(np.argmax(Y))
tail, tailset, TA, tfrac = [], set(), [], {}
if tail_y is not None and 1.0 - tail_y >= TAIL_MIN:
    cand = np.nonzero(Y > tail_y)[0].tolist()
    tc = next((c for c in A.components(adj, cand) if far in c), [])
    roots = [i for i in tc if any(Y[u] <= tail_y for u in adj[i])]
    if tc and roots:
        TA, tfrac = A.tube_axis(me, adj, tc, roots)
        tail, tailset = tc, set(tc)
tl = sum((TA[i + 1] - TA[i]).length for i in range(len(TA) - 1)) if len(TA) > 1 else 0.0
if tl < TAIL_MIN: tail, tailset, TA, tfrac, tl = [], set(), [], {}, 0.0
RUMP_Y = tail_y if tail else 1.0
print('INFO neck y %.3f, lumbar y %.3f, tail %s' % (neck_y, lum_y, 'from y %.3f, %d vertices, %.3f long' % (tail_y, len(tail), tl) if tail else 'none found (it stays with the body)'))

# ---- the legs: below the leg line, outside the belly's middle, from the foot toward the middle ----
FORE_Y = (neck_y - 0.05, y_ff + LEG_REACH * SPACE + 0.06)       # the fore legs' span along the body
HIND_Y = (y_fh - LEG_REACH * SPACE - 0.08, RUMP_Y + 0.04)
# a leg reached forward (a paw under the chin) or back past its span is still the leg: what joins the foot below the leg line
def reach(fore):
    ok = (Z < ZL + 0.03) & (np.abs(X) > LEG_X - 0.05) & ((Y < y_ff + LEG_REACH * SPACE + 0.06) if fore else (Y > y_fh - LEG_REACH * SPACE - 0.08))
    seeds = set(feet[(fore, True)]) | set(feet[(fore, False)])
    return {i for c in A.components(adj, np.nonzero(ok)[0].tolist()) if seeds & set(c) for i in c} - tailset
REACH = {True: reach(True), False: reach(False)}
def leg_w(i, span):
    if i in tailset or not (span[0] < Y[i] < span[1] or i in REACH[span is FORE_Y]): return 0.0
    return smooth(ZL + 0.03, ZL - 0.03, Z[i]) * smooth(LEG_X - 0.05, LEG_X, abs(X[i]))
def leg_pivot(span, left):
    m = (Y > span[0]) & (Y < span[1]) & (Z > ZL - 0.04) & (Z < ZL) & ((X > LEG_X) if left else (X < -LEG_X))
    if m.sum() < 3: fail(f'no leg found at the leg line (z {ZL:.3f}) on the {"left" if left else "right"} {"fore" if span is FORE_Y else "hind"} side')
    return Vector((float(X[m].mean()), float(Y[m].mean()), ZL))
pivots = {(True, True): leg_pivot(FORE_Y, True), (True, False): leg_pivot(FORE_Y, False),
          (False, True): leg_pivot(HIND_Y, True), (False, False): leg_pivot(HIND_Y, False)}
P = pivots
if not (max(P[(True, True)].y, P[(True, False)].y) < min(P[(False, True)].y, P[(False, False)].y)): fail('the fore pivots are not ahead of the hind')
y_sh = (P[(True, True)].y + P[(True, False)].y) / 2; y_hip = (P[(False, True)].y + P[(False, False)].y) / 2
WF = np.array([leg_w(i, FORE_Y) for i in range(NV)]); WH = np.array([leg_w(i, HIND_Y) for i in range(NV)])
WHEAD = np.array([smooth(0.0, 0.08, (V[i].co - NB).dot(NDIR)) for i in range(NV)])
nhead = int((WHEAD > 0.5).sum())
if not (0.01 * NV <= nhead <= 0.35 * NV): fail(f'the head part is {nhead / NV:.0%} of the mesh (1-35%): no head ahead of the shoulders')
nleg = int(((WF > 0.5) | (WH > 0.5)).sum())
if not (0.005 * NV <= nleg <= 0.3 * NV): fail(f'the legs are {nleg / NV:.1%} of the mesh (0.5-30%): not four legs under a body')
print('INFO head %.1f%% of the mesh, legs %.1f%%, shoulders y %.3f, hips y %.3f' % (100 * nhead / NV, 100 * nleg / NV, y_sh, y_hip))

# ---- size by mass ----
_bm = bmesh.new(); _bm.from_mesh(me); VOL = abs(_bm.calc_volume()); _bm.free()
S = (MASS / RHO / VOL) ** (1 / 3)
yorg = (y_sh + y_hip) / 2
def sc(p): return Vector((p.x * S, (p.y - yorg) * S, p.z * S))
for v in V: v.co = sc(v.co)
me.update()
TA = [sc(p) for p in TA]; NB = sc(NB); CP = sc(CP); nose = sc(nose)
pivots = {q: sc(p) for q, p in pivots.items()}
tail_len = tl * S
TIP = None
if TA:
    acc, half = 0.0, tail_len / 2; TIP = TA[-1]
    for i in range(len(TA) - 1):
        L = (TA[i + 1] - TA[i]).length
        if acc + L >= half: TIP = TA[i] + (TA[i + 1] - TA[i]) * ((half - acc) / L); break
        acc += L
length = 2.0 * S
head_body = (RUMP_Y - (-1.0)) * S
top = max(v.co.z for v in V)
print('LANDMARKS length', round(length, 3), 'm, scale', round(S, 4), 'volume %.5f units' % VOL, 'mass', MASS, 'kg at', RHO, 'kg/m3; head-body', round(head_body, 3),
      'tail', round(tail_len, 3), 'belly', round(BELLY * S, 4), 'top', round(top, 4), 'neck', [round(x, 3) for x in NB], 'chest', [round(x, 3) for x in CP],
      'pivots', {('F' if q[0] else 'H') + ('L' if q[1] else 'R'): [round(x, 3) for x in p] for q, p in pivots.items()})

# ---- per-vertex part on the full mesh, in the hand builds' order; each tier's vertices take the nearest's ----
Y_L = (lum_y - yorg) * S
def rig_full(i):
    p = V[i].co
    if i in tailset:
        t = tfrac.get(i, 0.0)
        if t >= 0.5: return dict(part=TAIL_TIP, partw=smooth(0.5, 0.62, t), pivot=TIP)
        return dict(part=TAIL, partw=smooth(0.0, 0.12, t), pivot=TA[0])
    if WHEAD[i] > 0 and not (i in REACH[True] and WF[i] > 0): return dict(part=HEAD, partw=float(WHEAD[i]), pivot=NB)
    if WF[i] > 0: return dict(part=LEG_A, partw=float(WF[i]), pivot=pivots[(True, p.x > 0)])
    if WH[i] > 0: return dict(part=LEG_B, partw=float(WH[i]), pivot=pivots[(False, p.x > 0)])
    cw = smooth(Y_L + 0.03 * S, Y_L - 0.05 * S, p.y)                # ahead of the lumbar (forward is -y)
    if cw > 0: return dict(part=CHEST, partw=cw, pivot=CP)
    return dict(part=BODY, partw=0.0, pivot=Vector())
RIG = [rig_full(i) for i in range(NV)]
vk = KDTree(NV)
for i in range(NV): vk.insert(V[i].co, i)
vk.balance()

# ---- colour: the palette vote ----
kd = KDTree(len(CENTRES))
for i, c in enumerate(CENTRES): kd.insert(sc(c), i)
kd.balance()
K = 10
C = np.array(cols, dtype=np.float64) ** (1 / 2.2)
rng = np.random.default_rng(7)
cent = C[rng.choice(len(C), K, replace=False)]
for _ in range(25):
    lab = np.argmin(((C[:, None, :] - cent[None]) ** 2).sum(-1), axis=1)
    for k in range(K):
        m = lab == k
        cent[k] = C[m].mean(0) if m.any() else C[rng.integers(len(C))]
LAB = lab.tolist(); PAL = [tuple(float(x) for x in (c ** 2.2)) for c in cent]
LUM = (C @ np.array([0.2126, 0.7152, 0.0722]))
steps = []
for i in rng.choice(len(C), min(3000, len(C)), replace=False).tolist():
    for _, j, _d in kd.find_n(sc(CENTRES[i]), 7)[1:]: steps.append(abs(LUM[i] - LUM[j]))
PATTERN = float(np.mean(steps)); PT = min(1.0, max(0.0, (PATTERN - 0.05) / 0.04))
L0 = int(min(5000, max(1000, 1200 + 800 * math.log10(MASS / 0.1))) * (1 + 0.5 * PT))
TIERS = [('lod0', int(opt('--lod0') or L0)), ('lod1', max(120, int(0.36 * L0))), ('lod2', max(120, int(0.1 * L0)))]
print('INFO palette shares', [round(float((lab == k).mean()), 3) for k in range(K)], 'pattern %.4f -> tiers %s' % (PATTERN, TIERS))
def face_color(p):
    c = p.center; rad = max(0.006 * S, math.sqrt(max(p.area, 1e-12)) * 0.75)
    hits = kd.find_range(c, rad)
    if len(hits) < 3: hits = kd.find_n(c, 6)
    votes = {}
    for _, i, d in hits: votes[LAB[i]] = votes.get(LAB[i], 0.0) + 1.0 / (0.001 * S + d)
    return PAL[max(votes, key=votes.get)]

tiers = []
for name, target in TIERS:
    o, n0 = A.tier_copy(ob, target, symmetry=True)
    m = o.data
    R = {}
    for v in m.vertices:                       # the part of the nearest vertex of the full mesh (a collapse averages vertex
        r = RIG[vk.find(v.co)[1]]              # groups, and a neck vertex left half chest, half head tears when it sits up)
        if r['part'] in (LEG_A, LEG_B): r = dict(r, pivot=pivots[(r['part'] == LEG_A, v.co.x > 0)])
        R[v.index] = r
    t = A.emit(m, face_color, lambda i: R[i])
    print('INFO tier', name, 'from', n0, 'to', len(m.polygons))
    bpy.data.objects.remove(o)
    tiers.append((name, t))
r4 = lambda p: [round(x, 4) for x in A.to3(p)]
common = traits.get('common') or SPECIES
rig = {'kind': 'rodent', 'chest': r4(CP), 'head': r4(NB), 'fore': r4(pivots[(True, True)]), 'hind': r4(pivots[(False, True)]),
       'length_m': round(length, 3)}
if TA: rig['tail'] = r4(TA[0]); rig['tail_tip'] = r4(TIP)
A.write_glb(OUT, tiers, 'wild-earth tools/build_rodent.py (Blender)',
            f'{common} generated with Meshy (meshy.ai), task {TASK}, for Wild Earth; CC BY-SA 4.0; scaled, coloured from its texture, decimated',
            extras={'species': SPECIES, 'mass_kg': MASS, 'length_m': round(length, 3), 'head_body_m': round(head_body, 3), 'tail_m': round(tail_len, 3),
                    'size_by': f'mass at {RHO:g} kg/m3 (the fur\'s envelope)', 'meshy_task': TASK, 'colour': COLOR_SRC, 'build': 'tools/build_rodent.py', 'rig': rig,
                    **({'levelled_deg': round(LEVELLED, 1)} if LEVELLED is not None else {}),
                    'parts': 'rodent template: BODY 0 (hindquarters), CHEST 7 (pivot at the lumbar), HEAD 6 (neck) and LEG_A 1 (fore pair, elbows) children of the chest, LEG_B 2 (hind pair, stifles), TAIL 3 and TAIL_TIP 8 (child of the tail) where a tail is found'})
print('WROTE', OUT, os.path.getsize(OUT), 'bytes;', ', '.join(f'{n} {len(t["idx"]) // 3} tris' for n, t in tiers))
