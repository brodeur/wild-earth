#!/usr/bin/env python3
# Rig bake-off, the shared measures (docs/rig-bakeoff.md). Imported by the other scripts here; run alone it prints the
# baseline: our skeleton and bone-heat weights on the three hero meshes in the five test poses.
#
#   arch -arm64 .venv/bin/python scratch/rig-bakeoff/bake.py [code ...]
#
# Everything is in the game's frame (metres, +y up, +z forward, +x the animal's left). Poses are tools/hero_model.py's
# (bone_mats: degrees about the rest frame's axes, applied on the parent's), skinned by its linear blend (lbs), so the
# numbers are those the hero build's own pose tests would give for the same weights.
import json, math, sys
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import hero_model as HM   # noqa: E402
WORK = ROOT / 'scratch' / 'rig-bakeoff' / 'work'
SKINNED = ['canis_lupus', 'bison_bison', 'ursus_arctos']
LEGS = ['FL', 'FR', 'HL', 'HR']

# the five poses of the task: a fore leg reaching 40 degrees, a hind leg at full extension behind, the neck down to
# graze, a sit, a tail swing. The first, second and fourth are the hero build's own (fore_fwd, hind_back, sit).
POSES = {
    'fore_reach40': HM.POSES['fore_fwd'],
    'hind_extend': {'UpperLeg.HL': [('x', 40)], 'LowerLeg.HL': [('x', -10)], 'Foot.HL': [('x', -20)]},
    'graze': {'Chest': [('x', 12)], 'Neck': [('x', 50)], 'Head': [('x', 25)]},
    'sit': HM.POSES['sit'],
    'tail_swing': {'Tail1': [('y', 30)], 'Tail2': [('y', 25)], 'Tail3': [('y', 20)]},
}

def load(code):
    z = np.load(WORK / 'in' / f'{code}.npz', allow_pickle=False)
    d = {k: z[k] for k in z.files}; d['meta'] = json.loads(str(d['meta'])); return d

def edges_of(T):
    return np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0)

def vertex_normals(P, T):
    n = np.zeros_like(P); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3): np.add.at(n, T[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

def top4(W):
    o = np.argsort(-W, axis=1)[:, :4]; w = np.take_along_axis(W, o, axis=1); w = w / np.maximum(w.sum(1, keepdims=True), 1e-12)
    return o, w

def bone_tails(names, rest, meta):
    """Each joint's bone end (its child, the toe, the nose, the tail's tip, an ear's tip): for the region about a joint."""
    ears = {k: np.array(v['tip']) for k, v in (meta.get('ears') or {}).items()}
    return HM.heat_tails(names, rest, {'nose': meta['nose'], 'legs': meta['legs']}, np.array(meta['tail_tip']), ears)

def pose_points(names, rest, pose):
    """The posed joint positions and each joint's matrix."""
    M = HM.bone_mats(names, rest, pose)
    p = np.einsum('jab,jb->ja', M[:, :, :3], rest) + M[:, :, 3]
    return M, p

def joint_volume(P0, P1, T, q0, q1, R):
    """The solid between a joint and the skin within R of it (the signed tetrahedra from the joint to each triangle whose
    centre is within R at rest), posed over rest. Under 1: the skin has closed in on the joint (a collapsed elbow, a
    candy-wrapper twist); over 1: it has ballooned."""
    c = P0[T].mean(1); m = np.linalg.norm(c - q0, axis=1) < R
    if m.sum() < 8: return float('nan')
    t = T[m]
    v0 = np.einsum('ij,ij->i', P0[t[:, 0]] - q0, np.cross(P0[t[:, 1]] - q0, P0[t[:, 2]] - q0)).sum()
    v1 = np.einsum('ij,ij->i', P1[t[:, 0]] - q1, np.cross(P1[t[:, 1]] - q1, P1[t[:, 2]] - q1)).sum()
    return float(v1 / v0) if abs(v0) > 1e-12 else float('nan')

def measure(P, T, W, names, rest, meta, pose, E=None, N=None):
    """One pose of one weight set on one mesh. Returns (numbers, posed positions, per-edge length ratio, edges)."""
    H = meta['withers_m']; E = edges_of(T) if E is None else E; N = vertex_normals(P, T) if N is None else N
    ji, wf = top4(W)
    M, pj = pose_points(names, rest, pose)
    P2, N2, B = HM.lbs(P, N, ji, wf, M)
    l0 = np.linalg.norm(P[E[:, 0]] - P[E[:, 1]], axis=1); r = np.linalg.norm(P2[E[:, 0]] - P2[E[:, 1]], axis=1) / np.maximum(l0, 1e-12)
    tails = bone_tails(names, rest, meta)
    active = [names.index(n) for n in pose if n in names]
    near = np.zeros(len(P), bool); jv = {}
    for j in active:
        R = float(np.clip(0.6 * np.linalg.norm(tails[j] - rest[j]), 0.06 * H, 0.25 * H))
        near |= np.linalg.norm(P - rest[j], axis=1) < R
        jv[names[j]] = joint_volume(P, P2, T, rest[j], pj[j], R)
    em = near[E[:, 0]] | near[E[:, 1]]
    dev = np.abs(r - 1)
    n0 = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); n1 = np.cross(P2[T[:, 1]] - P2[T[:, 0]], P2[T[:, 2]] - P2[T[:, 0]])
    ref = np.einsum('nij,nj->ni', B[T].mean(1), n0)
    jvv = {k: v for k, v in jv.items() if v == v}
    worst = min(jvv, key=jvv.get) if jvv else None
    box = HM.between_legs(P, T, names, rest, H, True)
    a0, a1 = HM.tri_area(P, T), HM.tri_area(P2, T)
    out = {'stretch_worst': round(float(r.max()), 2), 'shrink_worst': round(float(r.min()), 2),
           'edge_change_p95_at_joints_pct': round(100 * float(np.percentile(dev[em], 95)), 1) if em.any() else 0.0,
           'edge_change_p95_all_pct': round(100 * float(np.percentile(dev, 95)), 1),
           'inverted_faces': int((np.einsum('ij,ij->i', n1, ref) < 0).sum()),
           'volume_pct': round(100 * (HM.volume(P2, T) / HM.volume(P, T) - 1), 1),
           'joint_volume_min': round(jvv[worst], 2) if worst else None, 'joint_volume_at': worst,
           'joint_volumes': {k: round(v, 2) for k, v in jvv.items()},
           'skin_between_fore_legs': round(float(a1[box].sum() / max(a0[box].sum(), 1e-12)), 2)}
    return out, P2, r, E, pj

def run_set(d, W, names=None, rest=None):
    meta = d['meta']; names = names or meta['joints']; rest = d['rest'] if rest is None else rest
    E = edges_of(d['T']); N = vertex_normals(d['P'], d['T']); out = {}
    for k, pose in POSES.items(): out[k] = measure(d['P'], d['T'], W, names, rest, meta, pose, E, N)[0]
    return out

# ---- a small painter's renderer (orthographic), for the sheets ------------------------------------------------------
def view_matrix(az, el):
    """World -> view: x right, y up, z toward the eye. az 90 looks at the animal's left side (it faces right)."""
    a, e = math.radians(az), math.radians(el)
    eye = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])
    up = np.array([0, 1, 0.0]); right = np.cross(up, eye); right /= np.linalg.norm(right); up2 = np.cross(eye, right)
    return np.stack([right, up2, eye])

def render(P, T, az=90, el=8, size=(520, 400), box=None, tint=None, bones=None, joints=None, extra=None, bg=244, label=None):
    """A lit grey picture of the mesh. tint: per-vertex -1..1 (blue: edges shortened, red: stretched). bones: list of
    (a, b) world points drawn over; joints: world points. box: (centre (3), half-extent) shared by a row of cells."""
    import cv2
    V = view_matrix(az, el); Q = P @ V.T
    if box is None: c = (P.min(0) + P.max(0)) / 2; h = float(np.ptp(P, axis=0).max()) * 0.6; box = (c, h)
    c = box[0] @ V.T; s = min(size) / (2 * box[1])
    def px(q): return np.stack([size[0] / 2 + (q[..., 0] - c[0]) * s, size[1] / 2 - (q[..., 1] - c[1]) * s], -1)
    img = np.full((size[1], size[0], 3), bg, np.uint8)
    fn = np.cross(Q[T[:, 1]] - Q[T[:, 0]], Q[T[:, 2]] - Q[T[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    L = np.array([0.35, 0.65, 0.68]); L /= np.linalg.norm(L)
    sh = 0.38 + 0.62 * np.clip(fn @ L, 0, 1); back = fn[:, 2] < 0
    col = np.repeat((sh * 205)[:, None], 3, 1)
    if tint is not None:
        t = tint[T].mean(1); hot = np.clip(t, 0, 1)[:, None]; cold = np.clip(-t, 0, 1)[:, None]
        col = col * (1 - hot) * (1 - cold) + hot * np.array([40, 40, 235]) * sh[:, None] + cold * (1 - hot) * np.array([235, 110, 40]) * sh[:, None]   # BGR
    col[back] = col[back] * 0.45 + np.array([150, 60, 150]) * 0.3   # a face seen from behind (turned inside out) shows purple-dark
    order = np.argsort(Q[T].mean(1)[:, 2]); pts = px(Q)[T].astype(np.int32)
    for i in order: cv2.fillConvexPoly(img, pts[i], tuple(int(x) for x in col[i]), lineType=cv2.LINE_AA)
    for a, b, colr in (bones or []):
        pa, pb = px(np.asarray(a) @ V.T), px(np.asarray(b) @ V.T)
        cv2.line(img, tuple(int(x) for x in pa), tuple(int(x) for x in pb), colr, 2, cv2.LINE_AA)
    for p, colr in (joints or []):
        q = px(np.asarray(p) @ V.T); cv2.circle(img, tuple(int(x) for x in q), 4, colr, -1, cv2.LINE_AA); cv2.circle(img, tuple(int(x) for x in q), 4, (255, 255, 255), 1, cv2.LINE_AA)
    if label:
        for i, ln in enumerate(label if isinstance(label, list) else [label]):
            cv2.putText(img, ln, (8, 18 + 17 * i), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (30, 30, 30), 1, cv2.LINE_AA)
    return img

def stretch_tint(nv, E, r):
    """Per vertex, the worst change of an edge at it: +1 at a doubling, -1 at a halving."""
    t = np.zeros(nv); lr = np.clip(np.log2(np.maximum(r, 1e-6)), -1, 1)
    for k in (0, 1):
        hi = np.zeros(nv); np.maximum.at(hi, E[:, k], lr); lo = np.zeros(nv); np.minimum.at(lo, E[:, k], lr)
        t = np.where(np.abs(hi) > np.abs(t), hi, t); t = np.where(np.abs(lo) > np.abs(t), lo, t)
    return t

def grid(rows, pad=6, bg=255):
    h = [max(c.shape[0] for c in r) for r in rows]; w = max(sum(c.shape[1] for c in r) + pad * (len(r) + 1) for r in rows)
    out = np.full((sum(h) + pad * (len(rows) + 1), w, 3), bg, np.uint8); y = pad
    for r, hh in zip(rows, h):
        x = pad
        for c in r: out[y:y + c.shape[0], x:x + c.shape[1]] = c; x += c.shape[1] + pad
        y += hh + pad
    return out

def skeleton_bones(names, pj, meta=None, colr=(30, 30, 220)):
    par = HM.parents_of(names)
    return [(pj[par[j]], pj[j], colr) for j in range(len(names)) if par[j] is not None]

if __name__ == '__main__':
    codes = sys.argv[1:] or SKINNED; res = {}
    for c in codes:
        d = load(c); res[c] = run_set(d, d['W'])
        print(f'== {c} (bone heat on the hero mesh, our skeleton)')
        for k, v in res[c].items():
            print(f'  {k:13s} stretch {v["stretch_worst"]:5.2f} shrink {v["shrink_worst"]:4.2f} p95@joints {v["edge_change_p95_at_joints_pct"]:5.1f}% inverted {v["inverted_faces"]:4d} vol {v["volume_pct"]:+5.1f}% joint vol min {v["joint_volume_min"]} at {v["joint_volume_at"]} fore gap {v["skin_between_fore_legs"]}')
    (WORK / 'baseline.json').write_text(json.dumps(res, indent=1))
