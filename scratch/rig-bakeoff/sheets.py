#!/usr/bin/env python3
# Rig bake-off: the sheets and the one joint comparison the stopped UniRig run left (docs/rig-bakeoff.md).
#
#   arch -arm64 .venv/bin/python scratch/rig-bakeoff/sheets.py
#
# Writes into scratch/rig-bakeoff/:
#   sheet_<code>_poses.jpg   our skeleton and bone-heat weights in the five poses (red: edges stretched, blue: shortened,
#                            purple-dark: faces turned inside out), and the graze again on a three-joint neck
#   sheet_six_rigs.jpg       the six meshes with our joints (skinned) or part pivots (rodent, birds)
#   sheet_wolf_joints.jpg    the wolf: our joints (red) against UniRig's one prediction (blue), with the leg columns'
#                            centrelines (green) and the hock landmark (yellow)
# and work/skeletons.json with the wolf's UniRig joints carried into our joint order, for gait_variants.mjs.
import json, sys
import numpy as np, cv2
import bake as B, anatomy as A, generic as Gn, variants as Vr
HERE = B.ROOT / 'scratch' / 'rig-bakeoff'
RED, BLUE, GREEN, YEL = (30, 30, 220), (220, 110, 20), (0, 160, 0), (0, 200, 255)
VIEWS = {'fore_reach40': (90, 4), 'hind_extend': (90, 4), 'graze': (90, 4), 'sit': (60, 12), 'tail_swing': (180, 55)}

def save(name, img, q=82):
    cv2.imwrite(str(HERE / name), img, [cv2.IMWRITE_JPEG_QUALITY, q]); print('wrote', name, img.shape)

def pose_sheet(code):
    d = B.load(code); meta = d['meta']; names = meta['joints']; P, T = d['P'], d['T']; E = B.edges_of(T); N = B.vertex_normals(P, T)
    c = (P.min(0) + P.max(0)) / 2; box = (c, float(np.ptp(P, axis=0).max()) * 0.62); cells = []
    for pn, pose in B.POSES.items():
        m, P2, r, _, pj = B.measure(P, T, d['W'], names, d['rest'], meta, pose, E, N); az, el = VIEWS[pn]
        lab = [f'{code} {pn}: ours (bone heat)', f'worst stretch x{m["stretch_worst"]}, p95 at joints {m["edge_change_p95_at_joints_pct"]}%', f'inverted {m["inverted_faces"]}, volume {m["volume_pct"]:+}%, joint volume {m["joint_volume_min"]} ({m["joint_volume_at"]})']
        cells.append(B.render(P2, T, az=az, el=el, size=(560, 430), box=box, tint=B.stretch_tint(len(P), E, r), bones=B.skeleton_bones(names, pj), label=lab))
    new, par2, R2, W2, chain = Vr.neck_chain(d, d['W'])
    rots = {new.index('Chest'): Gn.rot([('x', 12)]), chain[-1]: Gn.rot([('x', 25)])}
    for j in chain[:-1]: rots[j] = Gn.rot([('x', 50 / 3)])
    H = meta['withers_m']; radius = {j: 0.1 * H for j in rots}
    m, P2, r, _, pj = Gn.measure(P, T, W2, par2, R2, rots, radius, H, E, N)
    bones = [(pj[par2[j]], pj[j], RED) for j in range(len(new)) if par2[j] >= 0]
    cells.append(B.render(P2, T, az=90, el=4, size=(560, 430), box=box, tint=B.stretch_tint(len(P), E, r), bones=bones,
                          label=[f'{code} graze: the same weights on a neck of three joints', f'worst stretch x{m["stretch_worst"]}, inverted {m["inverted_faces"]}, volume {m["volume_pct"]:+}%']))
    save(f'sheet_{code}_poses.jpg', B.grid([cells[:3], cells[3:]]))

def six_sheet():
    cells = []
    for code in B.SKINNED:
        d = B.load(code); names = d['meta']['joints']; legs, _ = A.ours_canonical(d)
        bones = B.skeleton_bones(names, d['rest']) + [(legs[q][2], legs[q][3], RED) for q in B.LEGS]
        cells.append(B.render(d['P'], d['T'], az=90, el=4, size=(560, 400), bones=bones, joints=[(p, RED) for p in d['rest']], label=f'{code}: our 22 joints on the hero mesh'))
    for code in ['otospermophilus_beecheyi', 'cyanocitta_stelleri', 'aquila_chrysaetos']:
        d = B.load(code); names, parents, rest, W, Pg, Tg = Gn.part_skeleton(d)
        bones = [(rest[parents[j]], rest[j], RED) for j in range(1, len(names))]
        az, el = (90, 4) if code != 'aquila_chrysaetos' else (150, 35)
        cells.append(B.render(d['P'], d['T'], az=az, el=el, size=(560, 400), bones=bones, joints=[(p, RED) for p in rest[1:]],
                              label=[f'{code}: the generated mesh, the part rig\'s pivots', ', '.join(names[1:])[:86]]))
    save('sheet_six_rigs.jpg', B.grid([cells[:3], cells[3:]]))

# UniRig's one prediction for the wolf (seed and settings in its meta): which of its 30 joints stand for ours. Read off
# its tree by hand: the hind legs hang from bone_5, the fore legs from bone_7; a fore chain is scapula, shoulder, elbow,
# wrist, paw; a hind chain hip, stifle, hock, paw; the last bone's tail is the toe.
WOLF = {'Hips': 5, 'Spine': 6, 'Chest': 7, 'Neck': 8, 'Head': 10, 'Tail1': 2, 'Tail2': 3, 'Tail3': 4,
        'FL': (13, 14, 15, 16), 'FR': (18, 19, 20, 21), 'HL': (22, 23, 24, 25), 'HR': (26, 27, 28, 29)}

def wolf():
    f = B.WORK / 'unirig_saved' / 'out' / '_work' / 'canis_lupus' / 'skeleton_ours.npz'
    if not f.exists(): print('no UniRig skeleton saved'); return
    z = np.load(f, allow_pickle=False); UJ, UT, UP = z['joints'], z['tails'], z['parents']
    d = B.load('canis_lupus'); meta = d['meta']; H = meta['withers_m']; names = meta['joints']; P, T = d['P'], d['T']
    cols = A.read(P, T, H); legs_o, trunk_o = A.ours_canonical(d)
    legs_u = {q: [UJ[WOLF[q][0]], UJ[WOLF[q][1]], UJ[WOLF[q][2]], UT[WOLF[q][3]] * np.array([1, 0, 1])] for q in B.LEGS}
    trunk_u = {n: UJ[WOLF[n]] for n in ('Hips', 'Spine', 'Chest', 'Neck', 'Head')}
    jo, ju = A.judge(P, T, H, legs_o, trunk_o, cols), A.judge(P, T, H, legs_u, trunk_u, cols)
    out = {'ours': jo, 'unirig': ju, 'unirig_joint_count': int(len(UJ)), 'landmarks': {q: {k: round(v / H, 3) for k, v in cols[q].items() if k in ('top', 'rearmost_y', 'bend_y')} for q in B.LEGS},
           'distance_over_H': {}}
    for q in B.LEGS:
        for nm, a, b in zip(('top', 'mid', 'low', 'toe'), legs_o[q], legs_u[q]): out['distance_over_H'][f'{q}.{nm}'] = round(float(np.linalg.norm(np.asarray(a) - np.asarray(b)) / H), 3)
    for n in trunk_o: out['distance_over_H'][n] = round(float(np.linalg.norm(trunk_o[n] - trunk_u[n]) / H), 3)
    (B.WORK / 'wolf_joints.json').write_text(json.dumps(out, indent=1))
    print('wolf, our joints against UniRig\'s (distance over the withers height):', out['distance_over_H'])
    for q in B.LEGS: print(f'  {q} ours   {jo["legs"][q]}\n  {q} unirig {ju["legs"][q]}')
    print('  trunk ours  ', jo['trunk']); print('  trunk unirig', ju['trunk'])
    # the engine's variant: our skin block with the joints moved
    sk = json.load(open(B.WORK / 'skeletons_ours.json'))['canis_lupus']['ours']; su = json.loads(json.dumps(sk)); J = {n: i for i, n in enumerate(sk['joints'])}
    for n in ('Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Tail1', 'Tail2', 'Tail3'): su['joint_rest'][J[n]] = [round(float(x), 4) for x in UJ[WOLF[n]]]
    for q in B.LEGS:
        for bn, p in zip(('UpperLeg', 'LowerLeg', 'Foot'), legs_u[q][:3]): su['joint_rest'][J[f'{bn}.{q}']] = [round(float(x), 4) for x in p]
        su['legs'][q]['toe'] = [round(float(x), 4) for x in legs_u[q][3]]
    su['tail_tip'] = [round(float(x), 4) for x in UT[WOLF['Tail3']]]
    allsk = json.load(open(B.WORK / 'skeletons_ours.json')); allsk['canis_lupus']['unirig_joints'] = su
    json.dump(allsk, open(B.WORK / 'skeletons.json', 'w'))
    # the sheet
    cells = []
    for az, el, side, ttl in ((90, 0, 'L', 'left side'), (-90, 0, 'R', 'right side'), (0, 89, None, 'from above')):
        bones = B.skeleton_bones(names, d['rest']) + [(legs_o[q][2], legs_o[q][3], RED) for q in B.LEGS]
        bones += [(UJ[UP[j]], UJ[j], BLUE) for j in range(len(UJ)) if UP[j] >= 0] + [(UJ[j], UT[j], BLUE) for j in range(len(UJ)) if not (UP == j).any()]
        marks = [(p, RED) for p in d['rest']] + [(p, BLUE) for p in UJ]
        for q in B.LEGS:
            v = cols[q]
            if v is None or (side and q[1] != side): continue
            C = v['C']; bones += [((C[i, 1], C[i, 0], C[i, 2]), (C[i + 1, 1], C[i + 1, 0], C[i + 1, 2]), GREEN) for i in range(len(C) - 1)]
            if 'rearmost_y' in v: marks.append((A.at_height(C, v['rearmost_y'])[0], YEL))
        cells.append(B.render(P, T, az=az, el=el, size=(760, 560), bones=bones, joints=marks, bg=250,
                              label=[f'gray wolf, {ttl}: ours red (22 joints), UniRig blue (30 joints, one prediction)', 'green: the leg columns\' centrelines; yellow: the hock read from the mesh']))
    save('sheet_wolf_joints.jpg', B.grid([cells[:2], cells[2:]]))

if __name__ == '__main__':
    which = sys.argv[1:] or ['poses', 'six', 'wolf']
    if 'poses' in which:
        for c in B.SKINNED: pose_sheet(c)
    if 'six' in which: six_sheet()
    if 'wolf' in which: wolf()
