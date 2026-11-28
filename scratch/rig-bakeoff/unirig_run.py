#!/usr/bin/env python3
# Rig bake-off, UniRig lane: UniRig's skeleton and skinning prediction on our prepared meshes, on a Mac with no CUDA.
#
# UniRig (github.com/VAST-AI-Research/UniRig) is run through its own modules: its configs, model classes, data
# transforms (normalisation, sampling, voxel skin), tokenizer, generation settings and point-to-vertex transfer
# (src.system.skin.reskin). What is replaced, and why, is in the report and in unirig_shims/:
#   * launch/inference/*.sh, run.py, the Lightning Trainer and src/data/extract.py are not used: they need bpy
#     (Blender as a module, GPL) to read the mesh and to write FBX, and a GPU trainer. The mesh is put into the
#     frame Blender's importer would give (z up, the animal facing -y) and through extract.py's own trimesh step.
#   * spconv, flash_attn: stand-ins in unirig_shims/ (see the comments there); OPT-350m's config from a local file.
#   * precision: float32 on the CPU (upstream: bf16 autocast on CUDA).
# Nothing in UniRig's tree is edited and nothing is fetched from the network while this runs.
#
#   work/unirig/venv/bin/python -I scratch/rig-bakeoff/unirig_run.py \
#       --code scratch/rig-bakeoff/work/unirig/code --weights scratch/rig-bakeoff/work/unirig/weights \
#       --flash-attn-src scratch/rig-bakeoff/work/unirig/third_party/flash_attn_src/flash_attn-2.8.3/flash_attn \
#       --in scratch/rig-bakeoff/work/in --out scratch/rig-bakeoff/work/unirig/out \
#       --codes canis_lupus,bison_bison,... [--seed 12345] [--stage skeleton|skin|both] [--suffix _seed1]
import argparse, gc, hashlib, json, os, resource, subprocess, sys, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
SKELETON_TASK = 'configs/task/quick_inference_skeleton_articulationxl_ar_256.yaml'
SKIN_TASK = 'configs/task/quick_inference_unirig_skin.yaml'
CKPT = {   # task.resume_from_checkpoint -> file under --weights (src/inference/download.py's map)
    'experiments/skeleton/articulation-xl_quantization_256/model.ckpt': 'skeleton/articulation-xl_quantization_256/model.ckpt',
    'experiments/skin/articulation-xl/model.ckpt': 'skin/articulation-xl/model.ckpt',
}
FACES_TARGET = 50000    # launch/inference/generate_*.sh: above this extract.py decimates with fast_simplification


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 22), b''): h.update(b)
    return h.hexdigest()


def peak_rss_gb():
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2 ** 30   # bytes on macOS


# ---------------------------------------------------------------------------------------------- frames
def ours_to_blender(p):
    """glTF axes (+y up, +z forward) to what Blender's OBJ/glTF importers give (+z up, forward = -y): (x, -z, y)."""
    return np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=1)


def blender_to_ours(p):
    return np.stack([p[:, 0], p[:, 2], -p[:, 1]], axis=1)


def affine_between(src, dst):
    """The uniform scale s and offset t with dst = s * src + t (UniRig's normalisation), and the worst residual."""
    lo, hi = src.min(0), src.max(0); lo2, hi2 = dst.min(0), dst.max(0)
    ax = int(np.argmax(hi - lo))
    s = float((hi2[ax] - lo2[ax]) / (hi[ax] - lo[ax]))
    t = (lo2 + hi2) / 2 - s * (lo + hi) / 2
    return s, t, float(np.abs(src * s + t - dst).max())


# ---------------------------------------------------------------------------------------------- UniRig plumbing
def load_yaml(code, rel):
    import yaml
    from box import Box
    return Box(yaml.safe_load(open(code / rel, 'r')))


def absolutise(cfg, code):
    """UniRig's configs name ./configs/skeleton/*.yaml relative to its root; we never chdir there."""
    if isinstance(cfg, dict):
        for k, v in list(cfg.items()):
            if isinstance(v, str) and v.startswith('./configs/'): cfg[k] = str(code / v[2:])
            else: absolutise(v, code)
    elif isinstance(cfg, list):
        for v in cfg: absolutise(v, code)
    return cfg


def load_state(model, ckpt_path):
    """What Lightning's ckpt_path does for the system's `model` attribute, with the restricted unpickler."""
    import torch
    from box import Box
    with torch.serialization.safe_globals([Box]):      # the skin checkpoint keeps its hyper-parameters in python-box
        ck = torch.load(ckpt_path, map_location='cpu', weights_only=True, mmap=True)   # mapped: the optimiser state stays on disk
    sd = {k[len('model.'):]: v for k, v in ck['state_dict'].items() if k.startswith('model.')}
    assert len(sd) == len(ck['state_dict']), 'unexpected keys outside model.*'
    missing, unexpected = model.load_state_dict(sd, strict=True)
    assert not missing and not unexpected
    n = len(sd)
    del sd, ck
    gc.collect()
    return n


def low_memory(patches_at_once=4, queries_at_once=4096):
    """The same arithmetic in smaller pieces, for a machine short of memory. Two modules are given a forward that
    loops where upstream does one large batched product; nothing in UniRig's files is edited.
      * PTv3Object.SerializedAttention (non-flash branch): attention is per patch of 1024 points already; upstream
        holds all 32 patches x 24 heads x 1024 x 1024 at once (3.2 GB), here `patches_at_once` patches at a time.
      * unirig_skin.ResidualCrossAttn: each query row attends to the bone/shape tokens on its own; upstream holds
        16 heads x 32768 points x ~1100 tokens at once (2.3 GB), here `queries_at_once` points at a time.
      * michelangelo's flash_attention (both models' shape encoder): query rows in groups, see below."""
    import torch
    from src.model.pointcept.models import PTv3Object as P
    from src.model import unirig_skin as U

    def attention_forward(self, point):
        assert not self.enable_flash and not self.enable_rpe
        self.patch_size = min(P.offset2bincount(point.offset).min().tolist(), self.patch_size_max)
        H, K, C = self.num_heads, self.patch_size, self.channels
        pad, unpad, cu_seqlens = self.get_padding_and_inverse(point)
        order = point.serialized_order[self.order_index][pad]
        inverse = unpad[point.serialized_inverse[self.order_index]]
        qkv = self.qkv(point.feat)[order]
        if self.enable_qknorm:
            qkv = self.qknorm(qkv)
        qkv = qkv.reshape(-1, K, 3, H, C // H)
        outs = []
        for s in range(0, qkv.shape[0], patches_at_once):
            q, k, v = qkv[s:s + patches_at_once].permute(2, 0, 3, 1, 4).unbind(dim=0)
            if self.upcast_attention:
                q = q.float(); k = k.float()
            attn = (q * self.scale) @ k.transpose(-2, -1)
            if self.upcast_softmax:
                attn = attn.float()
            attn = self.softmax(attn)
            attn = self.attn_drop(attn).to(qkv.dtype)
            outs.append((attn @ v).transpose(1, 2).reshape(-1, C))
        feat = torch.cat(outs)[inverse]
        feat = self.proj(feat)
        feat = self.proj_drop(feat)
        point.feat = feat
        return point

    def cross_forward(self, q, kv):
        outs = []
        for s in range(0, q.shape[1], queries_at_once):
            residual = q[:, s:s + queries_at_once]
            x = self.norm1(residual + self.attention(residual, x_kv=kv))
            outs.append(self.norm2(x + self.ffn(x)))
        return torch.cat(outs, dim=1)

    from src.model.michelangelo.models.modules import transformer_blocks as TB

    def flash_attention(q, k, v, rows=128):
        # upstream: one F.scaled_dot_product_attention over all query rows (8 heads x 1024 x 65536 keys = 2.1 GB,
        # held more than once inside the kernel); here `rows` query rows at a time
        q = q.transpose(1, 2); k = k.transpose(1, 2); v = v.transpose(1, 2)
        outs = [torch.nn.functional.scaled_dot_product_attention(q[:, :, s:s + rows], k, v) for s in range(0, q.shape[2], rows)]
        return torch.cat(outs, dim=2).transpose(1, 2)

    P.SerializedAttention.forward = attention_forward
    U.ResidualCrossAttn.forward = cross_forward
    TB.flash_attention = flash_attention


def build_skeleton_model(code, weights):
    from src.tokenizer.spec import TokenizerConfig
    from src.tokenizer.parse import get_tokenizer
    from src.data.transform import TransformConfig
    from src.model.parse import get_model
    task = load_yaml(code, SKELETON_TASK)
    tok_cfg = TokenizerConfig.parse(config=absolutise(load_yaml(code, f'configs/tokenizer/{task.components.tokenizer}.yaml'), code))
    tr = absolutise(load_yaml(code, f'configs/transform/{task.components.transform}.yaml'), code)
    transform = TransformConfig.parse(config=tr.predict_transform_config)
    model_cfg = load_yaml(code, f'configs/model/{task.components.model}.yaml')
    assert model_cfg.llm.pretrained_model_name_or_path == 'facebook/opt-350m'
    model_cfg.llm.pretrained_model_name_or_path = str(HERE / 'unirig_opt350m_config')   # config only, written by hand
    model_cfg.llm._attn_implementation = 'eager'        # upstream: flash_attention_2 (CUDA); same attention
    system = load_yaml(code, f'configs/system/{task.components.system}.yaml')
    tokenizer = get_tokenizer(config=tok_cfg)
    model = get_model(tokenizer=tokenizer, **model_cfg)
    ckpt = weights / CKPT[task.resume_from_checkpoint]
    n = load_state(model, ckpt)
    model.eval()
    return dict(model=model, tokenizer=tokenizer, tok_cfg=tok_cfg, transform=transform, generate_kwargs=system.generate_kwargs.to_dict(),
                ckpt=ckpt, tensors=n, data_name=task.components.data_name, writer=task.writer)


def build_skin_model(code, weights):
    from src.data.transform import TransformConfig
    from src.model.parse import get_model
    task = load_yaml(code, SKIN_TASK)
    tr = absolutise(load_yaml(code, f'configs/transform/{task.components.transform}.yaml'), code)
    transform = TransformConfig.parse(config=tr.predict_transform_config)
    model_cfg = load_yaml(code, f'configs/model/{task.components.model}.yaml')
    model_cfg.mesh_encoder.enable_flash = False         # upstream default True: flash_attn's CUDA kernel, half precision
    model = get_model(tokenizer=None, **model_cfg)
    ckpt = weights / CKPT[task.resume_from_checkpoint]
    n = load_state(model, ckpt)
    model.eval()
    vg = tr.predict_transform_config.vertex_group_config.kwargs.voxel_skin.to_dict()
    return dict(model=model, transform=transform, ckpt=ckpt, tensors=n, data_name=task.components.data_name, voxel_skin=vg)


def one_batch(model, tokenizer, transform, folder, data_name):
    """UniRigDataset.__getitem__ + collate for one asset, as the predict dataloader would deliver it (batch of 1)."""
    from src.data.dataset import UniRigDataset
    ds = UniRigDataset(data=[('inference', str(folder))], name='predict-None', process_fn=model._process_fn,
                       tokenizer=tokenizer, transform_config=transform, debug=False, data_name=data_name)
    item = ds[0]
    return ds.collate_fn([item]), item.asset


def seed_everything(seed):
    import lightning as L
    L.seed_everything(seed, workers=True, verbose=False)


# ---------------------------------------------------------------------------------------------- stages
def prepare(code_name, in_dir, work):
    """Our mesh -> UniRig's raw_data.npz, by src/data/extract.py's save_raw_data without Blender."""
    import trimesh
    from src.data.raw_data import RawData
    d = np.load(in_dir / f'{code_name}.npz', allow_pickle=False)
    P = np.asarray(d['P'], dtype=np.float64); T = np.asarray(d['T'], dtype=np.int64)
    vb = ours_to_blender(P).astype(np.float32)          # Blender holds float32 coordinates
    mesh = trimesh.Trimesh(vertices=vb, faces=T)        # extract.py: trimesh's default processing (merges, drops)
    vertices = np.array(mesh.vertices, dtype=np.float32); faces = np.array(mesh.faces, dtype=np.int64)
    assert faces.shape[0] <= FACES_TARGET, 'extract.py would decimate this mesh; not reproduced here'
    mesh = trimesh.Trimesh(vertices=vertices, faces=faces)
    v = np.array(mesh.vertices, dtype=np.float32)
    same = v.shape == vb.shape and float(np.abs(v - vb).max()) == 0.0
    if same:
        back = np.arange(len(vb))
    else:                                               # trimesh merged or reordered: our vertex -> its vertex
        from scipy.spatial import cKDTree
        dist, back = cKDTree(v).query(vb)
        assert dist.max() < 1e-6, f'vertex mapping lost: {dist.max()}'
    raw = RawData(vertices=v, vertex_normals=np.array(mesh.vertex_normals, dtype=np.float32),
                  faces=np.array(mesh.faces, dtype=np.int64), face_normals=np.array(mesh.face_normals, dtype=np.float32),
                  joints=None, tails=None, skin=None, no_skin=None, parents=None, names=None, matrix_local=None)
    raw.check()
    folder = work / code_name
    raw.save(path=str(folder / 'raw_data.npz'))
    return dict(P=P, T=T, vb=vb, v=v, faces=np.array(mesh.faces), back=back, same_vertices=bool(same),
                faces_kept=int(len(mesh.faces)), folder=folder)


def run_skeleton(sk, prep, seed, cls_override=None):
    import torch
    from src.data.raw_data import RawData
    seed_everything(seed)
    t0 = time.time()
    batch, asset = one_batch(sk['model'], sk['tokenizer'], sk['transform'], prep['folder'], 'raw_data.npz')
    s, t, res = affine_between(prep['v'].astype(np.float64), asset.vertices.astype(np.float64))
    assert res < 1e-5, f'normalisation is not the affine map expected: {res}'
    gk = dict(sk['generate_kwargs'])
    if cls_override is not None: gk['assign_cls'] = cls_override
    batch['generate_kwargs'] = gk
    with torch.inference_mode():
        out = sk['model'].predict_step(batch)           # ARSystem._predict_step, without its catch-all except
    det = out[0]
    seconds = time.time() - t0
    N, F = int(batch['num_points'][0]), int(batch['num_faces'][0])
    raw = RawData(vertices=batch['origin_vertices'][0, :N].numpy(), vertex_normals=batch['origin_vertex_normals'][0, :N].numpy(),
                  faces=batch['origin_faces'][0, :F].numpy(), face_normals=batch['origin_face_normals'][0, :F].numpy(),
                  joints=det.joints, tails=det.tails, parents=det.parents, skin=None, no_skin=det.no_skin, names=det.names,
                  matrix_local=None, path=None, cls=det.cls)        # ARWriter.write_on_batch_end
    raw.save(path=str(prep['folder'] / f"{sk['writer'].export_npz}.npz"))
    joints_b = (np.asarray(det.joints, dtype=np.float64) - t) / s   # back out of the [-1, 1] cube, Blender frame
    tails_b = (np.asarray(det.tails, dtype=np.float64) - t) / s
    return dict(joints=blender_to_ours(joints_b), tails=blender_to_ours(tails_b),
                parents=np.array([-1 if p is None else int(p) for p in det.parents], dtype=np.int64),
                names=list(det.names), seconds=seconds, tokens=int(len(det.tokens)), cls=det.cls, parts=list(det.parts),
                norm_scale=s, norm_offset=t.tolist(), assign_cls=gk.get('assign_cls'), generate_kwargs=gk)


def run_skin(skn, prep, seed, J_expected):
    import torch
    from src.system.skin import reskin
    seed_everything(seed)
    t0 = time.time()
    batch, asset = one_batch(skn['model'], None, skn['transform'], prep['folder'], skn['data_name'])
    t_data = time.time() - t0
    # the stage normalises again, over mesh and joints together: recover that map against the raw Blender-frame mesh
    s, t, res = affine_between(prep['v'].astype(np.float64), asset.vertices.astype(np.float64))
    assert res < 1e-5, f'skin-stage normalisation is not the affine map expected: {res}'
    with torch.inference_mode():
        pred = skn['model'].predict_step(batch)         # SkinSystem.predict_step
    skin_pred = pred[0].type(torch.float32).detach().cpu().numpy()
    N, F, J = int(batch['num_points'][0]), int(batch['num_faces'][0]), int(batch['num_bones'][0])
    assert J == J_expected and skin_pred.shape[1] == J
    parents = [None if int(p) == -1 else int(p) for p in batch['parents'][0, :J].numpy()]
    sampled = batch['vertices'][0].type(torch.float32).numpy()
    skin = reskin(sampled_vertices=sampled, vertices=batch['origin_vertices'][0, :N].numpy(), parents=parents,
                  faces=batch['origin_faces'][0, :F].numpy(), sampled_skin=skin_pred,
                  sample_method='median', alpha=2.0, threshold=0.03)        # SkinWriter.write_on_batch_end
    seconds = time.time() - t0
    skin = np.asarray(skin, dtype=np.float64)[prep['back']]                  # their vertex order -> ours
    # what their FBX export and merge.py then keep: the four largest weights of each vertex, renormalised
    order = np.argsort(-skin, axis=1)[:, :4]
    top4 = np.zeros_like(skin); rows = np.arange(len(skin))[:, None]
    top4[rows, order] = skin[rows, order]; top4 /= top4.sum(1, keepdims=True)
    pts = blender_to_ours((sampled.astype(np.float64) - t) / s)
    vox = asset.sampled_vertex_groups['voxel_skin']
    return dict(skin=skin.astype(np.float32), skin_top4=top4.astype(np.float32), points=pts.astype(np.float32),
                point_skin=skin_pred.astype(np.float16), seconds=seconds, seconds_data=t_data,
                voxel_skin_nan=bool(np.isnan(vox).any()), norm_scale=s, norm_offset=t.tolist())


# ---------------------------------------------------------------------------------------------- picture
def picture(path, P, joints, parents, tails=None, title=''):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    fig, axes = plt.subplots(1, 3, figsize=(18, 6), dpi=110)
    views = [('side: z forward (right), y up', 2, 1), ('top: z forward (right), x left (up)', 2, 0), ('front: x left (right), y up', 0, 1)]
    for ax, (name, a, b) in zip(axes, views):
        ax.scatter(P[:, a], P[:, b], s=0.3, c='#b8b8b8', linewidths=0)
        for i, p in enumerate(parents):
            if p >= 0: ax.plot([joints[p, a], joints[i, a]], [joints[p, b], joints[i, b]], '-', c='#d62728', lw=1.2)
        if tails is not None:
            kids = np.bincount(parents[parents >= 0], minlength=len(parents))
            for i in np.nonzero(kids == 0)[0]:
                ax.plot([joints[i, a], tails[i, a]], [joints[i, b], tails[i, b]], '-', c='#ff9896', lw=0.8)
        ax.scatter(joints[:, a], joints[:, b], s=14, c='#d62728', zorder=3)
        ax.scatter(joints[:1, a], joints[:1, b], s=60, facecolors='none', edgecolors='k', zorder=4)
        ax.set_aspect('equal'); ax.set_title(name, fontsize=10); ax.grid(alpha=0.2)
    fig.suptitle(title, fontsize=11)
    fig.tight_layout(); fig.savefig(path); plt.close(fig)


# ---------------------------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--code', required=True); ap.add_argument('--weights', required=True)
    ap.add_argument('--flash-attn-src', required=True)
    ap.add_argument('--in', dest='inp', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--codes', required=True)
    ap.add_argument('--seed', type=int, default=12345, help='launch/inference/generate_*.sh default')
    ap.add_argument('--stage', default='both', choices=['skeleton', 'skin', 'both'])
    ap.add_argument('--suffix', default='', help='appended to the output name, e.g. _seed1')
    ap.add_argument('--cls', default=None, help='override the class token (default: the system config\'s assign_cls)')
    ap.add_argument('--threads', type=int, default=0)
    ap.add_argument('--full-memory', action='store_true', help='the large attention products as upstream batches them (several GB more at the peak) instead of in pieces')
    a = ap.parse_args()
    code, weights = Path(a.code).resolve(), Path(a.weights).resolve()
    in_dir, out = Path(a.inp).resolve(), Path(a.out).resolve()
    work = out / ('_work' + a.suffix)
    out.mkdir(parents=True, exist_ok=True)

    os.environ['HF_HUB_OFFLINE'] = '1'; os.environ['TRANSFORMERS_OFFLINE'] = '1'   # nothing is fetched while running
    os.environ['UNIRIG_FLASH_ATTN_SRC'] = str(Path(a.flash_attn_src).resolve())
    os.environ.setdefault('UNIRIG_SPCONV_ALGO', 'cuda_default')
    os.environ.setdefault('PYTORCH_ENABLE_MPS_FALLBACK', '0')
    sys.path.insert(0, str(HERE / 'unirig_shims'))      # our stand-ins for spconv and flash_attn's __init__
    sys.path.append(str(code))                          # UniRig's own package `src` (read before use), after the rest
    import warnings
    warnings.filterwarnings('ignore', category=FutureWarning)
    warnings.filterwarnings('ignore', message='.*CUDA is not available.*')
    warnings.filterwarnings('ignore', message='.*copy construct from a tensor.*')
    import torch
    if a.threads: torch.set_num_threads(a.threads)
    torch.set_float32_matmul_precision('high')          # run.py
    import transformers, lightning, trimesh, scipy
    commit = subprocess.run(['git', '-C', str(code), 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip()
    base_meta = {'unirig_commit': commit, 'device': 'cpu', 'dtype': 'float32', 'torch': torch.__version__,
                 'transformers': transformers.__version__, 'lightning': lightning.__version__, 'numpy': np.__version__,
                 'trimesh': trimesh.__version__, 'scipy': scipy.__version__, 'python': sys.version.split()[0],
                 'threads': torch.get_num_threads(), 'spconv_stand_in': os.environ['UNIRIG_SPCONV_ALGO'],
                 'frame': 'ours: metres, +y up, +z forward, +x left; fed to UniRig as (x, -z, y), Blender\'s import of it'}

    codes = [c for c in a.codes.split(',') if c]
    preps = {c: prepare(c, in_dir, work) for c in codes}
    results = {c: {} for c in codes}

    if not a.full_memory: low_memory()

    if a.stage in ('skeleton', 'both'):
        t0 = time.time(); sk = build_skeleton_model(code, weights)
        sk_sha = sha256(sk['ckpt'])
        print(f'skeleton model: {sk["tensors"]} tensors from {sk["ckpt"].name} in {time.time() - t0:.1f} s; generate {sk["generate_kwargs"]}', flush=True)
        for c in codes:
            r = run_skeleton(sk, preps[c], a.seed, a.cls)
            r['ckpt'] = {'file': str(sk['ckpt'].relative_to(weights)), 'sha256': sk_sha}
            r['peak_rss_gb'] = peak_rss_gb()
            results[c]['skeleton'] = r
            for dest in (work / c / 'skeleton_ours.npz', out / f'{c}{a.suffix}_skeleton.npz'):      # at once, before any skinning
                np.savez(dest, joints=r['joints'].astype(np.float32), tails=r['tails'].astype(np.float32), parents=r['parents'], names=np.array(r['names']),
                         meta=json.dumps({**base_meta, 'code': c, 'seed': a.seed, **{k: v for k, v in r.items() if k not in ('joints', 'tails', 'parents', 'names')}}))
            picture(out / f'{c}{a.suffix}_side.png', preps[c]['P'], r['joints'], np.asarray(r['parents']), r['tails'],
                    title=f'UniRig {commit[:7]} on {c}{a.suffix}: {len(r["joints"])} joints, seed {a.seed}, class token {r["assign_cls"]}')
            print(f'{c}{a.suffix}: skeleton J={len(r["joints"])} tokens={r["tokens"]} in {r["seconds"]:.1f} s, peak {r["peak_rss_gb"]:.1f} GB', flush=True)
        del sk
        gc.collect()
    else:
        for c in codes:
            d = np.load(work / c / 'skeleton_ours.npz', allow_pickle=False)
            r = json.loads(str(d['meta'])); r.update(joints=d['joints'], tails=d['tails'], parents=d['parents'], names=[str(n) for n in d['names']])
            results[c]['skeleton'] = r

    if a.stage in ('skin', 'both'):
        t0 = time.time(); skn = build_skin_model(code, weights)
        skn_sha = sha256(skn['ckpt'])
        print(f'skin model: {skn["tensors"]} tensors from {skn["ckpt"].name} in {time.time() - t0:.1f} s; voxel_skin {skn["voxel_skin"]}', flush=True)
        for c in codes:
            r = run_skin(skn, preps[c], a.seed, len(results[c]['skeleton']['joints']))
            r['ckpt'] = {'file': str(skn['ckpt'].relative_to(weights)), 'sha256': skn_sha}
            r['voxel_backend'] = skn['voxel_skin'].get('backend', 'pyrender')
            r['peak_rss_gb'] = peak_rss_gb()
            results[c]['skin'] = r
            print(f'{c}{a.suffix}: skin {r["skin"].shape} in {r["seconds"]:.1f} s (data {r["seconds_data"]:.1f} s), peak {r["peak_rss_gb"]:.1f} GB', flush=True)
        del skn

    for c in codes:
        p, sk = preps[c], results[c]['skeleton']
        skn = results[c].get('skin')
        if skn is None and not a.suffix: continue     # skeleton only: out/<code>_skeleton.npz is already written
        V = len(p['P'])
        meta = dict(base_meta)
        meta.update({
            'code': c, 'seed': a.seed, 'class_token': sk['assign_cls'], 'class_token_options': ['articulationxl (default)', 'vroid', 'mixamo (untrained)', 'none (--cls with no_cls)'],
            'skeleton_generate_kwargs': sk['generate_kwargs'], 'skeleton_tokens': sk['tokens'], 'skeleton_parts': sk['parts'],
            'seconds_skeleton': round(sk['seconds'], 2), 'seconds_skin': None if skn is None else round(skn['seconds'], 2),
            'peak_rss_gb': round(max(sk.get('peak_rss_gb', 0), 0 if skn is None else skn['peak_rss_gb']), 2),
            'checkpoints': [sk['ckpt']] + ([] if skn is None else [skn['ckpt']]),
            'vertices': V, 'vertices_unchanged_by_trimesh': p['same_vertices'], 'faces_in': int(len(p['T'])), 'faces_kept_by_trimesh': p['faces_kept'],
            'skeleton_norm': {'scale': sk['norm_scale'], 'offset': sk['norm_offset']},
            'skin_norm': None if skn is None else {'scale': skn['norm_scale'], 'offset': skn['norm_offset']},
            'voxel_backend': None if skn is None else skn['voxel_backend'], 'attention_in_pieces': not a.full_memory,
            'skin': None if skn is None else 'reskin() output on our vertices (median of 7 nearest samples, one diffusion step, weights under 0.03 dropped, renormalised); skin_top4 = the four largest per vertex renormalised, which is all UniRig\'s FBX export and merge.py keep',
        })
        arrays = dict(joints=sk['joints'].astype(np.float32), tails=sk['tails'].astype(np.float32),
                      parents=np.asarray(sk['parents'], dtype=np.int64), names=np.array(sk['names']))
        if skn is not None:
            assert skn['skin'].shape == (V, len(arrays['joints']))
            arrays.update(skin=skn['skin'], skin_top4=skn['skin_top4'], points=skn['points'], point_skin=skn['point_skin'])
        np.savez_compressed(out / f'{c}{a.suffix}.npz', meta=json.dumps(meta), **arrays)
        picture(out / f'{c}{a.suffix}_side.png', p['P'], sk['joints'], np.asarray(sk['parents']), sk['tails'],
                title=f'UniRig {commit[:7]} on {c}{a.suffix}: {len(sk["joints"])} joints, seed {a.seed}, class token {sk["assign_cls"]}')
        print(f'wrote {out / (c + a.suffix)}.npz', flush=True)


if __name__ == '__main__':
    main()
