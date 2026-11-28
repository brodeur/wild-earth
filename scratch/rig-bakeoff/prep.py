#!/usr/bin/env python3
# Rig bake-off, step 1: the six meshes and our own rig on each, in one frame (the game's: metres, +y up, +z forward,
# +x the animal's left, feet on y = 0), written to scratch/rig-bakeoff/work/in/<code>.obj (welded, for an outside
# rigger) and <code>.npz (the mesh, and our rig: joints and weights for the skinned three, part pivots for the others).
#
#   arch -arm64 .venv/bin/python scratch/rig-bakeoff/prep.py
#
# The three skinned species are read from their hero models (client/assets/hero/<code>.glb, lod0: the mesh bone heat
# was solved on). The part-rigged three (the rodent and the two birds) are the generated source mesh the game model was
# built from, aligned to the game model by tools/hero_model.py's own alignment, with the game model's part pivots.
import json, sys
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import hero_model as HM   # noqa: E402

MAIN = HM.main_checkout()
OUT = ROOT / 'scratch' / 'rig-bakeoff' / 'work' / 'in'
SKINNED = ['canis_lupus', 'bison_bison', 'ursus_arctos']
PARTS = {   # code: (game model, job directory of the source it was built from)
    'otospermophilus_beecheyi': ('client/assets/ground_squirrel.glb', '01a179c2-9f55-776f-980c-940a3bd13203'),
    'cyanocitta_stelleri': ('client/assets/stellersjay.glb', '01a171a4-aca9-7784-b9ab-b6b6f71b0cc4'),
    'aquila_chrysaetos': ('client/assets/fauna/aquila_chrysaetos.glb', '01a1b13a-17a9-7623-a5c0-5c9d78386a29'),
}

def weld_mesh(P, T, tol=1e-6):
    Pw, idx, inv = HM.weld(P, tol)
    Tw = inv[T]; Tw = Tw[(Tw[:, 0] != Tw[:, 1]) & (Tw[:, 1] != Tw[:, 2]) & (Tw[:, 0] != Tw[:, 2])]
    return Pw, Tw, idx, inv

def write_obj(path, P, T):
    with open(path, 'w') as f:
        for p in P: f.write(f'v {p[0]:.6f} {p[1]:.6f} {p[2]:.6f}\n')
        for t in T: f.write(f'f {t[0] + 1} {t[1] + 1} {t[2] + 1}\n')

def node_world(js):
    """The world matrix of the first node that holds a mesh (a Meshy export has one, sometimes under a turned parent)."""
    nodes = js.get('nodes', [])
    def local(n):
        if 'matrix' in n: return np.array(n['matrix'], float).reshape(4, 4).T
        M = np.eye(4)
        if 'scale' in n: M = np.diag(list(n['scale']) + [1.0]) @ M
        if 'rotation' in n:
            x, y, z, w = n['rotation']
            R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
            R4 = np.eye(4); R4[:3, :3] = R; M = R4 @ M
        if 'translation' in n: Tm = np.eye(4); Tm[:3, 3] = n['translation']; M = Tm @ M
        return M
    par = {}
    for i, n in enumerate(nodes):
        for c in n.get('children', []): par[c] = i
    for i, n in enumerate(nodes):
        if 'mesh' in n:
            M = local(n); j = i
            while j in par: j = par[j]; M = local(nodes[j]) @ M
            return M, n['mesh']
    return np.eye(4), 0

def skinned(code):
    js, bn = HM.load_glb(ROOT / 'client' / 'assets' / 'hero' / f'{code}.glb')
    d = HM.prim(js, bn, 0); sk = js['extras']['skin']
    P, T = d['POSITION'], d['indices']
    Pw, Tw, idx, inv = weld_mesh(P, T)
    nj = len(sk['joints']); ji = d['JOINTS_0'].astype(int); wf = d['WEIGHTS_0'] / 255.0
    W = np.zeros((len(P), nj)); np.add.at(W, (np.arange(len(P))[:, None], ji), wf)
    Ww = np.zeros((len(Pw), nj)); cnt = np.zeros(len(Pw)); np.add.at(Ww, inv, W); np.add.at(cnt, inv, 1); Ww /= cnt[:, None]
    Ww /= np.maximum(Ww.sum(1, keepdims=True), 1e-9)
    # the game tier's own weights (tools/rig_quadruped.py, on the reduced mesh), for the record of where bone heat began
    gj, gb = HM.load_glb(ROOT / 'client' / 'assets' / 'fauna' / f'{code}.glb'); g = HM.prim(gj, gb, 0)
    meta = {'code': code, 'kind': 'skinned', 'joints': sk['joints'], 'legs': sk['legs'], 'nose': sk['nose'], 'tail_tip': sk['tail_tip'],
            'withers_m': sk['withers_m'], 'posture': sk.get('posture'), 'ears': sk.get('ears'), 'hero_weights': js['extras'].get('hero', {}).get('weights')}
    np.savez_compressed(OUT / f'{code}.npz', P=Pw, T=Tw, W=Ww, rest=np.array(sk['joint_rest'], float), meta=json.dumps(meta),
                        game_P=g['POSITION'], game_T=g['indices'], game_J=g['JOINTS_0'], game_W=g['WEIGHTS_0'])
    write_obj(OUT / f'{code}.obj', Pw, Tw)
    print(f'{code}: hero lod0 {len(Pw)} welded vertices, {len(Tw)} triangles, {nj} joints, withers {sk["withers_m"]} m')

def parts(code, game, task):
    gj, gb = HM.load_glb(ROOT / game); g = HM.prim(gj, gb, 0)
    src = MAIN / 'library' / 'animals' / 'jobs' / code / task / 'model.glb'
    sj, sb = HM.load_glb(src); M0, mi = node_world(sj); s = HM.prim(sj, sb, mi)
    S = s['POSITION'] @ M0[:3, :3].T + M0[:3, 3]
    Sw, Tw, idx, inv = weld_mesh(S, s['indices'], tol=1e-5 * float(np.ptp(S, axis=0).max()))
    n = np.zeros_like(Sw); fn = np.cross(Sw[Tw[:, 1]] - Sw[Tw[:, 0]], Sw[Tw[:, 2]] - Sw[Tw[:, 0]])
    for k in range(3): np.add.at(n, Tw[:, k], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    M, info = HM.align(Sw, n, g['POSITION'])
    Pw = Sw @ M[:3, :3].T + M[:3, 3]
    part = g['_PART'][:, 0].astype(int); pw = g['_PARTW'][:, 0]; piv = g['_PIVOT']
    pivots = {}
    for p in np.unique(part):
        m = (part == p) & (pw > 0.5)
        if m.any():
            u = np.unique(np.round(piv[m], 4), axis=0)
            pivots[int(p)] = u.tolist()
    meta = {'code': code, 'kind': 'parts', 'game': game, 'task': task, 'rig': gj['extras'].get('rig'), 'parts': gj['extras'].get('parts'),
            'pivots': pivots, 'align': info, 'length_m': gj['extras'].get('rig', {}).get('length_m')}
    np.savez_compressed(OUT / f'{code}.npz', P=Pw, T=Tw, meta=json.dumps(meta), game_P=g['POSITION'], game_T=g['indices'],
                        game_part=part, game_partw=pw, game_pivot=piv)
    write_obj(OUT / f'{code}.obj', Pw, Tw)
    print(f'{code}: source {len(Pw)} welded vertices, {len(Tw)} triangles; aligned to {game} (point to point median {info["point_to_point_mm"]["median"]} mm, p95 {info["point_to_point_mm"]["p95"]} mm, turn {info["rotation_deg"]} deg); parts {sorted(pivots)}')

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for c in SKINNED: skinned(c)
    for c, (g, t) in PARTS.items(): parts(c, g, t)
    # the skinned three's extras.skin blocks, for the leg engine's measures (gait_variants.mjs; sheets.py adds variants)
    sk = {c: {'ours': HM.load_glb(ROOT / 'client' / 'assets' / 'hero' / f'{c}.glb')[0]['extras']['skin']} for c in SKINNED}
    for f in ('skeletons_ours.json', 'skeletons.json'): json.dump(sk, open(OUT.parent / f, 'w'))
