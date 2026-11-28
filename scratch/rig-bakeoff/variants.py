#!/usr/bin/env python3
# Rig bake-off: two tests on our own rig that need no outside tool, to tell which of three things is weak: where the
# joints are, the weights, or the skeleton and the blend themselves.
#
#   arch -arm64 .venv/bin/python scratch/rig-bakeoff/variants.py
#
#  1. A neck of three joints. The same bone-heat weights, the share Neck and Head hold re-split along the neck over
#     Neck, Neck2, Neck3 and Head (as tools/hero_model.py trunk_and_neck splits it over two), and the graze's same total
#     turn spread along the chain. If the graze's numbers fall, the skeleton was the limit, not the weights.
#  2. Dual-quaternion blending in place of linear blending, same weights, same poses. If the sit's lost volume comes
#     back, the blend was the limit, and no rigger's weights would have returned it.
import json, sys
import numpy as np
import bake as B, generic as Gn
HM = B.HM

def quat_of(R):
    """(n,3,3) -> (n,4) w,x,y,z."""
    q = np.zeros((len(R), 4)); t = np.trace(R, axis1=1, axis2=2)
    for i in range(len(R)):
        m = R[i]
        if t[i] > 0: s = np.sqrt(t[i] + 1) * 2; q[i] = [0.25 * s, (m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s]
        elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]: s = np.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]) * 2; q[i] = [(m[2, 1] - m[1, 2]) / s, 0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s]
        elif m[1, 1] > m[2, 2]: s = np.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]) * 2; q[i] = [(m[0, 2] - m[2, 0]) / s, (m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s]
        else: s = np.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]) * 2; q[i] = [(m[1, 0] - m[0, 1]) / s, (m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s]
    return q

def qmul(a, b):
    w1, x1, y1, z1 = a[..., 0], a[..., 1], a[..., 2], a[..., 3]; w2, x2, y2, z2 = b[..., 0], b[..., 1], b[..., 2], b[..., 3]
    return np.stack([w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2, w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2], -1)

def dqs(P, ji, wf, M):
    """Dual-quaternion skinning (Kavan et al. 2008) by the same matrices: returns posed points and each vertex's rotation."""
    qr = quat_of(M[:, :, :3]); t = M[:, :, 3]; qd = 0.5 * qmul(np.concatenate([np.zeros((len(t), 1)), t], 1), qr)
    a = qr[ji]; b = qd[ji]                                   # (n,4,4)
    sgn = np.sign(np.einsum('nkc,nc->nk', a, a[:, 0]))[:, :, None]; sgn[sgn == 0] = 1
    br = (wf[:, :, None] * sgn * a).sum(1); bd = (wf[:, :, None] * sgn * b).sum(1)
    nrm = np.linalg.norm(br, axis=1, keepdims=True); br /= nrm; bd /= nrm
    w, x, y, z = br.T
    R = np.stack([np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], -1), np.stack([2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], -1),
                  np.stack([2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], -1)], 1)
    conj = br * np.array([1, -1, -1, -1]); tt = 2 * qmul(bd, conj)[:, 1:]
    return np.einsum('nij,nj->ni', R, P) + tt, R

def measure_dqs(d, W, pose):
    """bake.measure with the blend swapped: the numbers that depend on the blend."""
    P, T, meta = d['P'], d['T'], d['meta']; names = meta['joints']; rest = d['rest']; H = meta['withers_m']
    E = B.edges_of(T); ji, wf = B.top4(W); M, pj = B.pose_points(names, rest, pose)
    P2, R = dqs(P, ji, wf, M)
    l0 = np.linalg.norm(P[E[:, 0]] - P[E[:, 1]], axis=1); r = np.linalg.norm(P2[E[:, 0]] - P2[E[:, 1]], axis=1) / l0
    tails = B.bone_tails(names, rest, meta); near = np.zeros(len(P), bool); jv = {}
    for n in pose:
        if n not in names: continue
        j = names.index(n); Rj = float(np.clip(0.6 * np.linalg.norm(tails[j] - rest[j]), 0.06 * H, 0.25 * H))
        near |= np.linalg.norm(P - rest[j], axis=1) < Rj; v = B.joint_volume(P, P2, T, rest[j], pj[j], Rj)
        if v == v: jv[n] = v
    em = near[E[:, 0]] | near[E[:, 1]]
    n0 = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); n1 = np.cross(P2[T[:, 1]] - P2[T[:, 0]], P2[T[:, 2]] - P2[T[:, 0]])
    ref = np.einsum('nij,nj->ni', R[T].mean(1), n0); worst = min(jv, key=jv.get) if jv else None
    return {'stretch_worst': round(float(r.max()), 2), 'shrink_worst': round(float(r.min()), 2), 'edge_change_p95_at_joints_pct': round(100 * float(np.percentile(np.abs(r - 1)[em], 95)), 1),
            'inverted_faces': int((np.einsum('ij,ij->i', n1, ref) < 0).sum()), 'volume_pct': round(100 * (HM.volume(P2, T) / HM.volume(P, T) - 1), 1),
            'joint_volume_min': round(jv[worst], 2) if worst else None, 'joint_volume_at': worst}, P2, r, E, pj

def neck_chain(d, W, k=3):
    """Our skeleton with the neck as k joints. Returns names, parents, rest, W', and the graze's rotations and radii."""
    meta = d['meta']; names = list(meta['joints']); rest = d['rest']; J = {n: i for i, n in enumerate(names)}
    par = [(-1 if p is None else p) for p in HM.parents_of(names)]
    n0, h0 = rest[J['Neck']], rest[J['Head']]
    add = [f'Neck{i + 2}' for i in range(k - 1)]; new = names + add; R2 = np.concatenate([rest, [n0 + (h0 - n0) * (i + 1) / k for i in range(k - 1)]])
    par2 = par + [0] * (k - 1); chain = [J['Neck']] + [len(names) + i for i in range(k - 1)] + [J['Head']]
    for a, b in zip(chain[:-1], chain[1:]): par2[b] = a
    ax = h0 - n0; L = np.linalg.norm(ax); u = np.clip((d['P'] - n0) @ ax / L / L, 0, 1) * k   # 0..k along the neck
    m = W[:, J['Neck']] + W[:, J['Head']]; W2 = np.concatenate([W, np.zeros((len(W), k - 1))], 1); W2[:, J['Neck']] = 0; W2[:, J['Head']] = 0
    lo = np.minimum(np.floor(u).astype(int), k - 1); t = u - lo
    # where the old split had the vertex wholly on the Neck (behind the base) it stays there
    for i, (a, b) in enumerate(zip(chain[:-1], chain[1:])):
        s = lo == i; W2[s, a] += m[s] * (1 - t[s]); W2[s, b] += m[s] * t[s]
    return new, par2, R2, W2, chain

if __name__ == '__main__':
    res = {}
    for c in sys.argv[1:] or B.SKINNED:
        d = B.load(c); meta = d['meta']; H = meta['withers_m']; names = meta['joints']; W = d['W']; res[c] = {}
        E = B.edges_of(d['T']); N = B.vertex_normals(d['P'], d['T'])
        # 1. the neck
        base = B.measure(d['P'], d['T'], W, names, d['rest'], meta, B.POSES['graze'], E, N)[0]
        new, par2, R2, W2, chain = neck_chain(d, W)
        rots = {new.index('Chest'): Gn.rot([('x', 12)]), chain[-1]: Gn.rot([('x', 25)])}
        for j in chain[:-1]: rots[j] = Gn.rot([('x', 50 / 3)])
        seg = float(np.linalg.norm(R2[chain[1]] - R2[chain[0]]))
        radius = {j: float(np.clip(0.6 * (seg if j in chain[:-1] else np.linalg.norm(np.array(meta['nose']) - R2[chain[-1]])), 0.06 * H, 0.25 * H)) for j in rots}
        radius[new.index('Chest')] = float(np.clip(0.6 * 0.5 * np.linalg.norm(d['rest'][names.index('Chest')] - d['rest'][names.index('Spine')]), 0.06 * H, 0.25 * H))
        three = Gn.measure(d['P'], d['T'], W2, par2, R2, rots, radius, H, E, N)[0]
        res[c]['graze_one_neck_joint'] = base; res[c]['graze_three_neck_joints'] = three
        f = lambda v: f'stretch {v["stretch_worst"]:5.2f} shrink {v["shrink_worst"]:4.2f} p95@joints {v["edge_change_p95_at_joints_pct"]:5.1f}% inverted {v["inverted_faces"]:4d} vol {v["volume_pct"]:+5.1f}% joint vol min {v["joint_volume_min"]}'
        print(f'== {c}\n  graze, one neck joint    {f(base)}\n  graze, three neck joints {f(three)}')
        # 2. the blend
        for pn in ('sit', 'fore_reach40', 'hind_extend', 'graze'):
            a = B.measure(d['P'], d['T'], W, names, d['rest'], meta, B.POSES[pn], E, N)[0]; b = measure_dqs(d, W, B.POSES[pn])[0]
            res[c][f'{pn}_linear'] = a; res[c][f'{pn}_dual_quaternion'] = b
            print(f'  {pn:13s} linear {f(a)} at {a["joint_volume_at"]}\n  {"":13s} dualq  {f(b)} at {b["joint_volume_at"]}')
    (B.WORK / 'variants.json').write_text(json.dumps(res, indent=1))
