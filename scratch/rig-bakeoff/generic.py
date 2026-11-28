#!/usr/bin/env python3
# Rig bake-off: the pose measures for any skeleton (a parent list, rest positions, a weight matrix), and the game's part
# rig written as one, so the rodent and the birds are measured by the rule the skinned animals are (bake.py).
#
#   arch -arm64 .venv/bin/python scratch/rig-bakeoff/generic.py      # the part rig's baseline on the three
#
# The part rig (client/src/animalModels.js: `transformed = mix(animPos, transformed, aPartW)`): a vertex belongs to one
# part, turns about that part's pivot, and is blended back toward where its parent left it by 1 - aPartW. As a skin that
# is two influences: aPartW on the part's joint, the rest on the parent's (the body, or the arm for a bird's hand, the
# tail for its tip, the chest for a rodent's head and fore legs).
import json, sys
import numpy as np
import bake as B
HM = B.HM

def fk(parents, rest, rots):
    """rots: {joint: 3x3 local rotation}. Returns (J,3,4) matrices [R | p - R q] and the posed joint positions."""
    n = len(parents); R = [None] * n; p = np.array(rest, float).copy(); M = np.zeros((n, 3, 4))
    order = []; seen = set()
    def visit(j):
        if j in seen: return
        if parents[j] >= 0: visit(parents[j])
        seen.add(j); order.append(j)
    for j in range(n): visit(j)
    for j in order:
        Ri = rots.get(j, np.eye(3)); pa = parents[j]
        if pa < 0: R[j] = Ri
        else: R[j] = R[pa] @ Ri; p[j] = p[pa] + R[pa] @ (rest[j] - rest[pa])
        M[j, :, :3] = R[j]; M[j, :, 3] = p[j] - R[j] @ rest[j]
    return M, p

def rot(spec):
    R = np.eye(3)
    for ax, deg in spec: R = R @ HM.rotm(ax, deg)
    return R

def measure(P, T, W, parents, rest, rots, radius, size, E=None, N=None):
    """As bake.measure, for any skeleton. radius: {joint: the region's radius about it}; size: the animal's length
    scale (the between-legs box is left out)."""
    E = B.edges_of(T) if E is None else E; N = B.vertex_normals(P, T) if N is None else N
    ji, wf = B.top4(W); M, pj = fk(parents, rest, rots)
    P2, N2, Bm = HM.lbs(P, N, ji, wf, M)
    l0 = np.linalg.norm(P[E[:, 0]] - P[E[:, 1]], axis=1); r = np.linalg.norm(P2[E[:, 0]] - P2[E[:, 1]], axis=1) / np.maximum(l0, 1e-12)
    near = np.zeros(len(P), bool); jv = {}
    for j in rots:
        Rj = radius[j]; near |= np.linalg.norm(P - rest[j], axis=1) < Rj
        v = B.joint_volume(P, P2, T, np.asarray(rest[j], float), pj[j], Rj)
        if v == v: jv[j] = v
    em = near[E[:, 0]] | near[E[:, 1]]; dev = np.abs(r - 1)
    n0 = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); n1 = np.cross(P2[T[:, 1]] - P2[T[:, 0]], P2[T[:, 2]] - P2[T[:, 0]])
    ref = np.einsum('nij,nj->ni', Bm[T].mean(1), n0)
    worst = min(jv, key=jv.get) if jv else None
    out = {'stretch_worst': round(float(r.max()), 2), 'shrink_worst': round(float(r.min()), 2),
           'edge_change_p95_at_joints_pct': round(100 * float(np.percentile(dev[em], 95)), 1) if em.any() else 0.0,
           'inverted_faces': int((np.einsum('ij,ij->i', n1, ref) < 0).sum()), 'faces': int(len(T)),
           'volume_pct': round(100 * (HM.volume(P2, T) / HM.volume(P, T) - 1), 1),
           'joint_volume_min': round(jv[worst], 2) if worst is not None else None, 'joint_volume_at': worst}
    return out, P2, r, E, pj

# ---- the part rig as a skeleton ---------------------------------------------------------------------------------------
PART_NAMES = {0: 'BODY', 1: 'LEG_A', 2: 'LEG_B', 3: 'TAIL', 4: 'WING_L', 5: 'WING_R', 6: 'HEAD', 7: 'CHEST', 8: 'TAIL_TIP', 9: 'HAND_L', 10: 'HAND_R'}
PARENT_PART = {'rodent': {1: 7, 6: 7, 8: 3}, 'bird': {9: 4, 10: 5, 8: 3}}

def part_skeleton(d):
    """Joints: the body (root, at the mesh's middle), then one for each (part, pivot) pair. Returns names, parents, rest,
    W on the game model's welded lod0, and that mesh."""
    P0, T0 = d['game_P'], d['game_T']; part = d['game_part'].astype(int); pw = d['game_partw']; piv = d['game_pivot']
    kind = d['meta']['rig']['kind']
    names = ['BODY']; rest = [P0.mean(0)]; parents = [-1]; key = {}
    for p in sorted(set(part.tolist()) - {0}):
        m = (part == p) & (pw > 0)
        for u in np.unique(np.round(piv[m], 4), axis=0):
            side = '' if abs(u[0]) < 1e-4 or PART_NAMES.get(p, '')[-2:] in ('_L', '_R') else ('.L' if u[0] > 0 else '.R')
            key[(p, tuple(u))] = len(names); names.append(PART_NAMES.get(p, f'P{p}') + side); rest.append(u); parents.append(None)
    for (p, u), j in key.items():
        pp = PARENT_PART.get(kind, {}).get(p)
        if pp is None: parents[j] = 0; continue
        c = [(np.linalg.norm(np.array(u2) - np.array(u)), j2) for (p2, u2), j2 in key.items() if p2 == pp and (abs(u[0]) < 1e-4 or abs(u2[0]) < 1e-4 or (u2[0] > 0) == (u[0] > 0))]
        parents[j] = min(c)[1] if c else 0
    W = np.zeros((len(P0), len(names)))
    for i in range(len(P0)):
        p = part[i]; w = float(pw[i])
        if p == 0 or w <= 0: W[i, 0] = 1; continue
        j = key[(p, tuple(np.round(piv[i], 4)))]; W[i, j] = w; W[i, parents[j]] += 1 - w
    Pw, idx, inv = HM.weld(P0, 1e-5); Tw = inv[T0]; Tw = Tw[(Tw[:, 0] != Tw[:, 1]) & (Tw[:, 1] != Tw[:, 2]) & (Tw[:, 0] != Tw[:, 2])]
    Ww = np.zeros((len(Pw), len(names))); cnt = np.zeros(len(Pw)); np.add.at(Ww, inv, W); np.add.at(cnt, inv, 1); Ww /= cnt[:, None]
    return names, parents, np.array(rest, float), Ww, Pw, Tw

# the poses by part name; a pair's left member where there are two
PART_POSES = {
    'rodent': {'fore_reach40': {'LEG_A.L': [('x', -40)]}, 'hind_extend': {'LEG_B.L': [('x', 40)]}, 'graze': {'CHEST': [('x', 12)], 'HEAD': [('x', 40)]},
               'sit_up': {'CHEST': [('x', -45)], 'HEAD': [('x', 30)]}, 'tail_swing': {'TAIL': [('y', 30)], 'TAIL_TIP': [('y', 25)]}},
    'bird': {'wing_up40': {'WING_L': [('z', 40)], 'WING_R': [('z', -40)]}, 'hand_fold': {'HAND_L': [('y', 50)], 'HAND_R': [('y', -50)]},
             'head_turn': {'HEAD': [('y', 40)]}, 'head_down': {'HEAD': [('x', 40)]}, 'tail_pitch': {'TAIL': [('x', 30)]}, 'leg_swing': {'LEG_A': [('x', 35)]}},
}

def part_baseline(code):
    d = B.load(code); kind = d['meta']['rig']['kind']; names, parents, rest, W, P, T = part_skeleton(d)
    L = float(d['meta']['length_m']); out = {}
    for pname, pose in PART_POSES[kind].items():
        rots = {}
        for n, spec in pose.items():
            for j, nm in enumerate(names):
                if nm == n or (n in ('LEG_A', 'LEG_B') and nm.startswith(n)): rots[j] = rot(spec)
        if not rots: continue
        radius = {j: 0.12 * L for j in rots}
        out[pname] = measure(P, T, W, parents, rest, rots, radius, L)[0]
        out[pname]['joint_volume_at'] = names[out[pname]['joint_volume_at']] if out[pname]['joint_volume_at'] is not None else None
    return {'joints': {n: [round(float(x), 4) for x in r] for n, r in zip(names, rest)}, 'parents': [names[p] if p >= 0 else None for p in parents], 'poses': out,
            'mesh': {'vertices': int(len(P)), 'triangles': int(len(T))}}

if __name__ == '__main__':
    res = {}
    for c in ['otospermophilus_beecheyi', 'cyanocitta_stelleri', 'aquila_chrysaetos']:
        res[c] = part_baseline(c)
        print(f'== {c}: part rig, joints {list(res[c]["joints"])}')
        for k, v in res[c]['poses'].items():
            print(f'  {k:13s} stretch {v["stretch_worst"]:5.2f} shrink {v["shrink_worst"]:4.2f} p95@joints {v["edge_change_p95_at_joints_pct"]:5.1f}% inverted {v["inverted_faces"]:4d}/{v["faces"]} vol {v["volume_pct"]:+5.1f}% joint vol min {v["joint_volume_min"]} at {v["joint_volume_at"]}')
    (B.WORK / 'baseline_parts.json').write_text(json.dumps(res, indent=1))
