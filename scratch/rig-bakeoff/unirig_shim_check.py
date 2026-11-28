#!/usr/bin/env python3
# Rig bake-off, UniRig lane: checks of the stand-ins used to run UniRig without CUDA.
#
#   1. unirig_shims/spconv SubMConv3d against torch.nn.Conv3d on a point set with one point per cell
#      (there a submanifold convolution is a dense cross-correlation read back at the occupied cells);
#   2. the same module on a point set with shared cells, against a literal loop-for-loop transcription of
#      spconv 2.3.8's C++ (SparseConvIndicesCPU::generate_subm_conv_inds + indice_conv for 'native',
#      calc_subm_conv_indices_mask + one-slot gather for 'mask');
#   3. PTv3Object's serialized attention with enable_flash=False against the flash path's arithmetic written out
#      (patches of patch_size, softmax(q k^T * scale) v) in float32: what flash_attn_varlen_qkvpacked_func computes
#      in half precision on CUDA.
#
#   work/unirig/venv/bin/python -I scratch/rig-bakeoff/unirig_shim_check.py --code work/unirig/code \
#       --flash-attn-src work/unirig/third_party/flash_attn_src/flash_attn-2.8.3/flash_attn
import argparse, os, sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent


def literal_native(ind, dims, feat, w, bias, k):
    """spconv CPU: unordered_map insert (first wins), pairs for f < centre and their mirrors, every pair adds."""
    kv, pad, n = k ** 3, k // 2, len(ind)
    table = {}
    for i in range(n):
        table.setdefault(tuple(ind[i]), i)
    W = w.reshape(w.shape[0], kv, w.shape[-1])
    out = feat @ W[:, kv // 2, :].T
    for f in range(kv // 2):
        r = (f // (k * k), (f // k) % k, f % k)
        for i in range(n):
            b, c0, c1, c2 = ind[i]
            q = (c0 + pad - r[0], c1 + pad - r[1], c2 + pad - r[2])
            if not all(0 <= q[d] < dims[d] for d in range(3)): continue
            j = table.get((b,) + q)
            if j is None: continue
            out[j] += W[:, f, :] @ feat[i]
            out[i] += W[:, kv - 1 - f, :] @ feat[j]
    return out + (0 if bias is None else bias)


def literal_mask(ind, dims, feat, w, bias, k):
    """spconv CUDA MaskImplicitGemm, run in index order: one input slot per (output, offset)."""
    kv, pad, n = k ** 3, k // 2, len(ind)
    table = {}
    for i in range(n):
        table.setdefault(tuple(ind[i]), i)
    slot = -np.ones((kv, n), dtype=np.int64)
    slot[kv // 2] = np.arange(n)
    for f in range(kv // 2):
        r = (f // (k * k), (f // k) % k, f % k)
        for o in range(n):
            b, c0, c1, c2 = ind[o]
            q = (c0 - pad + r[0], c1 - pad + r[1], c2 - pad + r[2])
            if not all(0 <= q[d] < dims[d] for d in range(3)): continue
            i = table.get((b,) + q)
            if i is None: continue
            slot[f, o] = i
            slot[kv - 1 - f, i] = o
    W = w.reshape(w.shape[0], kv, w.shape[-1])
    out = np.zeros((n, w.shape[0]), dtype=feat.dtype)
    for f in range(kv):
        for o in range(n):
            if slot[f, o] >= 0: out[o] += W[:, f, :] @ feat[slot[f, o]]
    return out + (0 if bias is None else bias)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--code', required=True)
    ap.add_argument('--flash-attn-src', required=True)
    a = ap.parse_args()
    os.environ['UNIRIG_FLASH_ATTN_SRC'] = str(Path(a.flash_attn_src).resolve())
    sys.path.insert(0, str(HERE / 'unirig_shims'))
    sys.path.append(str(Path(a.code).resolve()))
    import torch
    import spconv.pytorch as spconv
    torch.manual_seed(0); rng = np.random.default_rng(0)
    ok = True

    # 1. one point per cell: against torch.nn.Conv3d
    for k, cin, cout, use_bias in ((3, 8, 6, True), (5, 9, 7, False)):
        D = (14, 11, 9)
        cells = rng.permutation(D[0] * D[1] * D[2])[:400]
        c = np.stack(np.unravel_index(cells, D), 1)
        ind = np.concatenate([np.zeros((len(c), 1), dtype=np.int64), c], 1)
        feat = torch.randn(len(c), cin, dtype=torch.float64)
        for algo in ('native', 'mask'):
            m = spconv.SubMConv3d(cin, cout, k, bias=use_bias, indice_key='t', algo=algo).double()
            torch.nn.init.normal_(m.weight)
            if use_bias: torch.nn.init.normal_(m.bias)
            y = m(spconv.SparseConvTensor(feat, torch.from_numpy(ind).int(), D, 1)).features
            dense = torch.zeros(1, cin, *D, dtype=torch.float64)
            dense[0, :, c[:, 0], c[:, 1], c[:, 2]] = feat.T
            conv = torch.nn.Conv3d(cin, cout, k, padding=k // 2, bias=use_bias).double()
            with torch.no_grad():
                conv.weight.copy_(m.weight.permute(0, 4, 1, 2, 3))
                if use_bias: conv.bias.copy_(m.bias)
            ref = conv(dense)[0, :, c[:, 0], c[:, 1], c[:, 2]].T
            err = (y - ref).abs().max().item()
            print(f'1. k={k} algo={algo}: max |shim - Conv3d| = {err:.2e}')
            ok &= err < 1e-10

    # 2. shared cells: against the transcribed C++ loops
    for k in (3, 5):
        D = (9, 8, 7)
        c = rng.integers(0, [6, 5, 4], size=(260, 3))          # 120 cells, 260 points: most cells shared
        ind = np.concatenate([np.zeros((len(c), 1), dtype=np.int64), c], 1)
        feat = rng.standard_normal((len(c), 5))
        for algo, lit in (('native', literal_native), ('mask', literal_mask)):
            m = spconv.SubMConv3d(5, 4, k, bias=True, indice_key='t', algo=algo).double()
            torch.nn.init.normal_(m.weight); torch.nn.init.normal_(m.bias)
            y = m(spconv.SparseConvTensor(torch.from_numpy(feat), torch.from_numpy(ind).int(), D, 1)).features.detach().numpy()
            ref = lit(ind, D, feat, m.weight.detach().numpy(), m.bias.detach().numpy(), k)
            err = np.abs(y - ref).max()
            print(f'2. k={k} algo={algo}, {len(c) - len(np.unique(c, axis=0))} points share a cell: max |shim - transcription| = {err:.2e}')
            ok &= err < 1e-9
        yn = spconv.SubMConv3d(5, 4, k, algo='native').double()
        ym = spconv.SubMConv3d(5, 4, k, algo='mask').double()
        ym.load_state_dict(yn.state_dict()); torch.nn.init.normal_(yn.weight); ym.load_state_dict(yn.state_dict())
        x = spconv.SparseConvTensor(torch.from_numpy(feat), torch.from_numpy(ind).int(), D, 1)
        print(f'   k={k}: native and mask differ on shared cells by up to {(yn(x).features - ym(x).features).abs().max().item():.2f} (expected: they are different rules)')

    # 3. serialized attention without flash, against the patch arithmetic written out
    from src.model.pointcept.models.PTv3Object import SerializedAttention
    from src.model.pointcept.models.utils.structure import Point
    n, C, H, K = 5000, 48, 4, 1024
    att = SerializedAttention(channels=C, num_heads=H, patch_size=K, enable_flash=False, upcast_attention=False,
                              upcast_softmax=False, enable_qknorm=True).eval()
    coord = torch.rand(n, 3)
    feat = torch.randn(n, C)
    p = Point({'coord': coord, 'feat': feat, 'offset': torch.tensor([n]), 'grid_size': 0.01})
    p.serialization(order=('z', 'z-trans', 'hilbert', 'hilbert-trans'), shuffle_orders=False)
    with torch.no_grad():
        got = att(p).feat
        pad, unpad, cu = att.get_padding_and_inverse(p)
        order = p.serialized_order[0][pad]
        inverse = unpad[p.serialized_inverse[0]]
        qkv = att.qknorm(att.qkv(feat)[order]).reshape(-1, 3, H, C // H)        # what the flash call is handed
        outs = []
        for s, e in zip(cu[:-1].tolist(), cu[1:].tolist()):                      # one sequence per patch
            q, kk, v = qkv[s:e, 0].transpose(0, 1), qkv[s:e, 1].transpose(0, 1), qkv[s:e, 2].transpose(0, 1)
            w = torch.softmax((q @ kk.transpose(-2, -1)) * att.scale, dim=-1)
            outs.append((w @ v).transpose(0, 1).reshape(e - s, C))
        ref = att.proj(torch.cat(outs)[inverse])
    err = (got - ref).abs().max().item()
    print(f'3. serialized attention, enable_flash=False against varlen patches written out: max diff {err:.2e}')
    ok &= err < 1e-4

    # 4. unirig_run.low_memory(): the looped forwards against upstream's batched ones
    sys.path.insert(0, str(HERE))
    import unirig_run
    from src.model import unirig_skin as U
    n = 5000
    att = SerializedAttention(channels=C, num_heads=H, patch_size=K, enable_flash=False, upcast_attention=False,
                              upcast_softmax=False, enable_qknorm=True).eval()
    cross = U.ResidualCrossAttn(64, 4).eval()
    q, kv = torch.randn(1, 3000, 64), torch.randn(1, 90, 64)

    def run_att():
        p = Point({'coord': coord, 'feat': feat.clone(), 'offset': torch.tensor([n]), 'grid_size': 0.01})
        p.serialization(order=('z', 'z-trans', 'hilbert', 'hilbert-trans'), shuffle_orders=False)
        with torch.no_grad(): return att(p).feat
    from src.model.michelangelo.models.modules import transformer_blocks as TB
    mq, mk, mv = torch.randn(1, 700, 8, 16), torch.randn(1, 3000, 8, 16), torch.randn(1, 3000, 8, 16)
    m0 = TB.flash_attention(mq, mk, mv)
    with torch.no_grad(): a0, c0 = run_att(), cross(q, kv)
    unirig_run.low_memory(patches_at_once=2, queries_at_once=700)
    with torch.no_grad(): a1, c1 = run_att(), cross(q, kv)
    e1, e2 = (a0 - a1).abs().max().item(), (c0 - c1).abs().max().item()
    e3 = (m0 - TB.flash_attention(mq, mk, mv)).abs().max().item()
    print(f'4. low_memory(): serialized attention max diff {e1:.2e}, bone-point cross attention max diff {e2:.2e}, shape-encoder attention max diff {e3:.2e}')
    ok &= e1 < 1e-5 and e2 < 1e-5 and e3 < 1e-5
    print('ALL OK' if ok else 'FAILED')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
