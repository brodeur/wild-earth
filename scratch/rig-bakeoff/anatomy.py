#!/usr/bin/env python3
# Rig bake-off: where the mesh itself says a leg's joints are, with no rig in the loop, so two riggers can be judged by
# the same ruler (docs/rig-bakeoff.md "What a joint is judged by").
#
#   arch -arm64 .venv/bin/python scratch/rig-bakeoff/anatomy.py [code ...]
#
# A leg's column: cut the mesh below a height and the legs fall apart into separate pieces; a leg is the piece that
# holds its foot, up to the highest cut at which it is still alone (where it joins the body: the elbow's or the
# stifle's line). Its centreline: the middle of each 2 %-of-withers band of the column, with the band's radius.
# Landmarks read from the centreline:
#   - the hock (hind): the centreline's farthest point behind the straight line from the column's foot to its top. A
#     digitigrade or hoofed hind leg runs up and back from the toe to the point of the hock and forward again to the
#     stifle, whatever the leg's lean in a stepped stance. (A plantigrade heel is on the ground: no such point.)
#   - the sharpest bend of the centreline (fore and hind), kept only as a cross-check.
# And for any rig's joints: how far a leg joint stands from the centreline at its height, in band radii (0 is the
# middle of the leg, 1 its surface); how well left and right agree; whether a trunk joint is inside the body and how
# high in the trunk's section it sits (the vertebral column runs in the upper third).
import json, sys
import numpy as np
from scipy import sparse
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
import bake as B

LEGS = B.LEGS

def columns(P, T, H):
    E = B.edges_of(T)
    feet = np.where(P[:, 1] < 0.04 * H)[0]
    zmid = float(np.median(P[feet, 2])) if len(feet) else 0.0
    # the body's middle along z from the feet themselves: fore feet ahead of the middle of the feet's z range
    zmid = (P[feet, 2].min() + P[feet, 2].max()) / 2
    quad = lambda i: ('F' if P[i, 2] > zmid else 'H') + ('L' if P[i, 0] > 0 else 'R')
    seeds = {q: feet[[quad(i) == q for i in feet]] for q in LEGS}
    out = {q: None for q in LEGS}
    ys = np.arange(0.9 * H, 0.08 * H, -0.01 * H)
    for y in ys:
        m = P[:, 1] < y; idx = np.where(m)[0]; loc = -np.ones(len(P), int); loc[idx] = np.arange(len(idx))
        e = E[m[E[:, 0]] & m[E[:, 1]]]
        G = sparse.coo_matrix((np.ones(len(e)), (loc[e[:, 0]], loc[e[:, 1]])), shape=(len(idx),) * 2)
        n, lab = connected_components(G, directed=False)
        comp = {}
        for q in LEGS:
            if len(seeds[q]) == 0: continue
            c = np.bincount(lab[loc[seeds[q]]]).argmax(); comp[q] = c
        for q in LEGS:
            if out[q] is not None or q not in comp: continue
            if all(comp[q] != comp[o] for o in comp if o != q):
                out[q] = (float(y), idx[lab == comp[q]])
        if all(v is not None for v in out.values()): break
    return out

def centreline(P, verts, top, H):
    step = 0.02 * H; rows = []
    V = P[verts]
    for y in np.arange(step / 2, top, step):
        b = V[np.abs(V[:, 1] - y) < step / 2]
        if len(b) < 4: continue
        c = np.array([b[:, 0].mean(), y, b[:, 2].mean()]); r = float(np.hypot(b[:, 0] - c[0], b[:, 2] - c[2]).mean())
        rows.append((y, c[0], c[2], r))
    return np.array(rows)

def landmarks(C, top, hind):
    y, x, z, r = C.T
    zs = np.convolve(np.pad(z, 2, mode='edge'), np.ones(5) / 5, mode='valid')
    lo, hi = 0.0, 0.92 * top
    m = (y > lo) & (y < hi)
    out = {}
    if hind:   # the point of the hock: the centreline's farthest point behind the chord from the column's foot to its top
        m = (y > 0.1 * top) & (y < 0.8 * top)
        t = (y - y[0]) / max(y[-1] - y[0], 1e-9); dev = zs - (zs[0] + (zs[-1] - zs[0]) * t)
        k = np.where(m)[0][np.argmin(dev[m])]; out['rearmost_y'] = float(y[k]); out['rearmost_z'] = float(zs[k]); out['rearmost_dev'] = float(-dev[k])
    # the sharpest bend in the side view, between 15 % and 85 % of the column
    best = (0, None)
    for i in range(3, len(y) - 3):
        if not (0.15 * top < y[i] < 0.85 * top): continue
        a = np.array([zs[i] - zs[i - 3], y[i] - y[i - 3]]); b = np.array([zs[i + 3] - zs[i], y[i + 3] - y[i]])
        ang = abs(np.degrees(np.arctan2(a[0] * b[1] - a[1] * b[0], a @ b)))
        if ang > best[0]: best = (ang, i)
    if best[1] is not None: out['bend_y'] = float(y[best[1]]); out['bend_deg'] = float(best[0])
    return out

def read(P, T, H):
    cols = columns(P, T, H); out = {}
    for q, v in cols.items():
        if v is None: out[q] = None; continue
        top, verts = v; C = centreline(P, verts, top, H)
        out[q] = {'top': top, 'C': C, **landmarks(C, top, q[0] == 'H')}
    return out

def at_height(C, y):
    return np.array([np.interp(y, C[:, 0], C[:, 1]), y, np.interp(y, C[:, 0], C[:, 2])]), float(np.interp(y, C[:, 0], C[:, 3]))

def inside(P, N, tree, p):
    d, i = tree.query(p); return bool(((p - P[i]) * N[i]).sum() < 0), float(d)

def judge(P, T, H, legs, trunk, cols=None):
    """legs: {FL: [top, mid, low, toe]} (the shoulder or hip, the elbow or stifle, the wrist or hock, the toe); trunk:
    {name: point}. Returns numbers in units of the withers height unless said."""
    cols = cols or read(P, T, H); N = B.vertex_normals(P, T); tree = cKDTree(P); out = {'legs': {}, 'trunk': {}}
    for q in LEGS:
        c = cols.get(q); J = legs.get(q)
        if c is None or J is None: continue
        top, mid, low, toe = (np.asarray(v, float) for v in J); row = {}
        for nm, p in (('mid', mid), ('low', low)):
            if p[1] < c['top'] and p[1] > c['C'][0, 0]:
                cc, r = at_height(c['C'], p[1]); row[f'{nm}_off_radii'] = round(float(np.hypot(p[0] - cc[0], p[2] - cc[2]) / max(r, 1e-6)), 2)
            row[f'{nm}_inside'] = inside(P, N, tree, p)[0]
        row['top_inside'] = inside(P, N, tree, top)[0]
        row['mid_y_over_column_top'] = round(float(mid[1] / c['top']), 2)
        row['low_y_over_H'] = round(float(low[1] / H), 3)
        if 'rearmost_y' in c: row['hock_landmark_y_over_H'] = round(c['rearmost_y'] / H, 3); row['low_minus_landmark_over_H'] = round(float((low[1] - c['rearmost_y']) / H), 3)
        row['toe_off_foot_over_H'] = round(float(np.hypot(toe[0] - c['C'][0, 1], toe[2] - c['C'][0, 2]) / H), 3)
        row['length_over_H'] = round(float(sum(np.linalg.norm(b - a) for a, b in ((top, mid), (mid, low), (low, toe))) / H), 2)
        row['top_y_over_H'] = round(float(top[1] / H), 2)
        out['legs'][q] = row
    sym = []
    for a, b in (('FL', 'FR'), ('HL', 'HR')):
        if a in legs and b in legs and legs[a] is not None and legs[b] is not None:
            for pa, pb in zip(legs[a], legs[b]):
                pa, pb = np.asarray(pa, float), np.asarray(pb, float); sym.append(float(np.linalg.norm(pa - pb * np.array([-1, 1, 1])) / H))
    out['asymmetry_max_over_H'] = round(max(sym), 3) if sym else None
    legv = np.zeros(len(P), bool)
    for q in LEGS:
        if cols.get(q) is not None: pass
    for nm, p in trunk.items():
        p = np.asarray(p, float); ins, d = inside(P, N, tree, p)
        s = P[(np.abs(P[:, 2] - p[2]) < 0.03 * H) & (np.abs(P[:, 0]) < 0.12 * H)]
        row = {'inside': ins, 'off_midline_over_H': round(float(abs(p[0]) / H), 3)}
        if len(s) > 6:
            y0, y1 = float(s[:, 1].min()), float(s[:, 1].max()); row['height_in_section'] = round(float((p[1] - y0) / max(y1 - y0, 1e-6)), 2)
        out['trunk'][nm] = row
    return out

def ours_canonical(d):
    names = d['meta']['joints']; R = d['rest']; J = {n: i for i, n in enumerate(names)}
    legs = {q: [R[J[f'UpperLeg.{q}']], R[J[f'LowerLeg.{q}']], R[J[f'Foot.{q}']], np.array(d['meta']['legs'][q]['toe'])] for q in LEGS}
    trunk = {n: R[J[n]] for n in ('Hips', 'Spine', 'Chest', 'Neck', 'Head')}
    return legs, trunk

if __name__ == '__main__':
    for c in sys.argv[1:] or B.SKINNED:
        d = B.load(c); H = d['meta']['withers_m']; cols = read(d['P'], d['T'], H)
        print(f'== {c}: withers {H} m, posture {d["meta"].get("posture")}')
        for q in LEGS:
            v = cols[q]
            if v is None: print(f'  {q}: no column'); continue
            print(f'  {q}: column to {v["top"] / H:.2f} H; ' + (f'rearmost at {v["rearmost_y"] / H:.3f} H; ' if 'rearmost_y' in v else '') + f'sharpest bend {v.get("bend_deg", 0):.0f} deg at {v.get("bend_y", 0) / H:.3f} H')
        legs, trunk = ours_canonical(d); j = judge(d['P'], d['T'], H, legs, trunk, cols)
        print(json.dumps(j, indent=None)[:2400])
