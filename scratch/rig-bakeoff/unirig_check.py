#!/usr/bin/env python3
# Rig bake-off, UniRig lane: check the files unirig_run.py wrote against the hand-back contract and print each
# skeleton's shape (root, chains from every branch point, where each chain ends), so a wrong rig is visible in text.
#
#   work/unirig/venv/bin/python -I scratch/rig-bakeoff/unirig_check.py --in scratch/rig-bakeoff/work/in \
#       --out scratch/rig-bakeoff/work/unirig/out [name ...]        (names: canis_lupus, canis_lupus_seed1, x_skeleton ...)
import argparse, json, sys
from pathlib import Path
import numpy as np


def chains(parents):
    """Maximal unbranched runs: from the root or a branch point's child down to a leaf or the next branch point."""
    J = len(parents); kids = [[] for _ in range(J)]
    for i, p in enumerate(parents):
        if p >= 0: kids[p].append(i)
    out = []
    starts = [i for i in range(J) if parents[i] < 0 or len(kids[parents[i]]) > 1]
    for s in starts:
        run = [s]
        while len(kids[run[-1]]) == 1: run.append(kids[run[-1]][0])
        out.append((run, len(kids[run[-1]])))
    return out, kids


def describe(name, d, P):
    joints, parents = d['joints'].astype(float), d['parents'].astype(int)
    J = len(joints); lo, hi = P.min(0), P.max(0); size = hi - lo
    ok = True
    roots = np.nonzero(parents < 0)[0]
    assert len(roots) == 1 and roots[0] == 0 and all(parents[i] < i for i in range(1, J)), 'parents are not a tree in order'
    out_box = np.nonzero(((joints < lo - 1e-6) | (joints > hi + 1e-6)).any(1))[0]
    # distance of each joint outside the mesh's bounding box, as a fraction of the box's largest side
    excess = np.maximum(np.maximum(lo - joints, joints - hi), 0).max(1) / size.max()
    ch, kids = chains(parents)
    print(f'\n== {name}: J={J}, V={len(P)}, box x[{lo[0]:.3f},{hi[0]:.3f}] y[{lo[1]:.3f},{hi[1]:.3f}] z[{lo[2]:.3f},{hi[2]:.3f}]')
    r = joints[0]
    print(f'   root joint 0 "{d["names"][0]}" at x={r[0]:+.3f} y={r[1]:.3f} z={r[2]:+.3f}  (z as a fraction of length from the back: {(r[2] - lo[2]) / size[2]:.2f}; height {r[1] / size[1]:.2f} of the box)')
    print(f'   joints outside the bounding box: {len(out_box)}' + (f' (worst {excess.max():.3f} of the largest side: joints {out_box.tolist()})' if len(out_box) else ''))
    same = [(i, j) for i in range(J) for j in range(i) if np.abs(joints[i] - joints[j]).max() < 1e-6]
    if same: print(f'   coincident joints: {same}')
    print(f'   left/right: {int((joints[:, 0] > 0.01 * size[0]).sum())} joints at x > 0, {int((joints[:, 0] < -0.01 * size[0]).sum())} at x < 0, {int((np.abs(joints[:, 0]) <= 0.01 * size[0]).sum())} on the midline; mean x of all joints {joints[:, 0].mean():+.4f}')
    for run, nk in ch:
        a, b = joints[run[0]], joints[run[-1]]
        start = 'root' if parents[run[0]] < 0 else f'from {parents[run[0]]}'
        end = 'leaf' if nk == 0 else f'splits in {nk}'
        length = float(np.linalg.norm(np.diff(joints[[parents[run[0]]] + run if parents[run[0]] >= 0 else run], axis=0), axis=1).sum())
        tag = ''
        if nk == 0:
            if b[1] < 0.12 * size[1]: tag = 'ENDS AT THE GROUND'
            elif b[2] > lo[2] + 0.80 * size[2]: tag = 'ends at the front'
            elif b[2] < lo[2] + 0.12 * size[2]: tag = 'ends at the back'
            elif abs(b[0]) > 0.30 * size[0]: tag = 'ends out to the side'
        print(f'   chain {start:>8} {len(run)} joint(s) {run[0]:>2}..{run[-1]:<2} {end:<11} length {length:.3f}  end x={b[0]:+.3f} y={b[1]:.3f} z={b[2]:+.3f}  {tag}')
    if 'skin' in d.files:
        W = d['skin']; V = len(P)
        assert W.shape == (V, J), f'skin shape {W.shape} != {(V, J)}'
        assert W.dtype == np.float32
        rs = W.sum(1)
        infl = (W > 0).sum(1)
        empty = np.nonzero((W > 0).sum(0) == 0)[0]
        own = W.argmax(1)
        d_own = np.linalg.norm(P - joints[own], axis=1)
        print(f'   skin {W.shape} {W.dtype}: rows sum to 1 within {np.abs(rs - 1).max():.1e}; min {W.min():.3f}; NaN {bool(np.isnan(W).any())}; influences per vertex mean {infl.mean():.2f}, max {infl.max()}; joints with no weight at all: {empty.tolist()}')
        print(f'   skin: mean distance from a vertex to the joint it weighs most {d_own.mean():.3f} ({d_own.mean() / size.max():.2f} of the largest side)')
        if 'skin_top4' in d.files:
            T4 = d['skin_top4']; print(f'   skin_top4: rows sum to 1 within {np.abs(T4.sum(1) - 1).max():.1e}; max |skin - skin_top4| = {np.abs(W - T4).max():.3f}; vertices with more than 4 influences in skin: {int((infl > 4).sum())}')
        ok &= bool(np.abs(rs - 1).max() < 1e-4) and not np.isnan(W).any()
    else:
        print('   (no skin in this file)')
    m = json.loads(str(d['meta']))
    print(f'   meta: seed {m.get("seed")}, class token {m.get("class_token", m.get("assign_cls"))}, device {m.get("device")}, skeleton {m.get("seconds_skeleton", m.get("seconds"))} s, skin {m.get("seconds_skin")} s, peak {m.get("peak_rss_gb")} GB, commit {str(m.get("unirig_commit"))[:10]}')
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--in', dest='inp', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('names', nargs='*')
    a = ap.parse_args()
    out = Path(a.out)
    names = a.names or sorted(p.stem for p in out.glob('*.npz'))
    ok = True
    for n in names:
        code = n.replace('_skeleton', '').split('_seed')[0]
        P = np.load(Path(a.inp) / f'{code}.npz', allow_pickle=False)['P'].astype(float)
        d = np.load(out / f'{n}.npz', allow_pickle=False)
        ok &= describe(n, d, P)
    print('\nALL CHECKS PASSED' if ok else '\nSOME CHECK FAILED')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
