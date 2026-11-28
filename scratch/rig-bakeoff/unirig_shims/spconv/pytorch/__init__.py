# Rig bake-off, UniRig lane: submanifold sparse convolution in plain PyTorch, loading spconv's own weights.
#
# What spconv 2.3.8 does for SubMConv3d was read from its source (traveller59/spconv, tag v2.3.8, Apache-2.0):
#   spconv/pytorch/conv.py          weight layout [out, k0, k1, k2, in] ("KRSC"); bias added after
#   spconv/csrc/sparse/indices.py   which points are paired (generate_subm_conv_inds, calc_subm_conv_indices[_mask])
#   spconv/csrc/sparse/convops.py   how the pairs are used (indice_conv)
#
# The rule, for a kernel of side k (odd), pad = k // 2, kernel cell r = (r0, r1, r2), filter offset
# f = (r0 * k + r1) * k + r2, kv = k^3, centre f = kv // 2:
#     out[p] = bias + sum over r of  W[:, r, :] @ in[q]   with   q the point at coordinate  coord(p) - pad + r
# which is torch.nn.Conv3d's cross-correlation kept to the occupied cells (checked against Conv3d in
# unirig_shim_check.py). Points are found through a hash of their integer coordinate.
#
# Several points can share one cell (UniRig feeds 32768 surface samples into a 0.005 grid without merging them),
# and there spconv's two algorithms differ, so both are reproduced:
#
#   'native'  (spconv's only algorithm on CPU, and its choice on CUDA when kv > 32, i.e. the 5x5x5 stem)
#       for f < centre, for every point i: j = hash[coord(i) + pad - r(f)]; if found, the pair (i -> j) is listed
#       under f and the pair (j -> i) under kv - 1 - f. Every listed pair adds. The centre is in[p] itself.
#       So a point next to a doubly-occupied cell receives both occupants for half of the directions and only the
#       hash's occupant for the other half.
#   'mask'    (spconv's choice on CUDA when kv <= 32, "MaskImplicitGemm": the 3x3x3 convolutions)
#       one input slot per (output, f): for f < centre, for every output o: i = hash[coord(o) - pad + r(f)];
#       if found, slot[f][o] = i and slot[kv - 1 - f][i] = o (a later write replaces an earlier one).
#       The centre slot is o itself.
#
# The hash keeps one point per cell. On CPU spconv uses std::unordered_map::insert, so the first point inserted
# (the lowest index) wins; on CUDA the winner and the order of the slot writes are races. Here: the lowest index
# wins the cell, and slot writes happen in index order (the highest index stays), one of the outcomes CUDA can give.
#
# UNIRIG_SPCONV_ALGO picks the algorithm: 'cuda_default' (as upstream runs it on a GPU: 'mask' for kv <= 32, else
# 'native'; the default here) or 'native' (what a CPU-only spconv build would do for every kernel).
import os
import numpy as np
import torch
from torch import nn

from . import modules  # noqa: F401  (spconv.pytorch.modules.is_spconv_module)
from .modules import SparseModule


class SparseConvTensor:
    def __init__(self, features, indices, spatial_shape, batch_size, indice_dict=None):
        assert features.shape[0] == indices.shape[0]
        self.features = features
        self.indices = indices              # (N, 4) int: batch, then the three grid coordinates
        self.spatial_shape = [int(s) for s in spatial_shape]
        self.batch_size = int(batch_size)
        self.indice_dict = {} if indice_dict is None else indice_dict   # shared between tensors made by replace_feature

    def replace_feature(self, feature):
        return SparseConvTensor(feature, self.indices, self.spatial_shape, self.batch_size, self.indice_dict)

    @property
    def dtype(self):
        return self.features.dtype

    @property
    def device(self):
        return self.features.device


def _subm_structure(indices, spatial_shape, batch_size, k):
    """For every filter offset f below the centre: (i, j) with j the cell-winner at coord(i) + pad - r(f)."""
    ind = indices.detach().cpu().numpy().astype(np.int64)
    dims = np.array(spatial_shape, dtype=np.int64)
    pad = k // 2
    kv = k ** 3

    def key(b, c):
        return ((b * dims[0] + c[:, 0]) * dims[1] + c[:, 1]) * dims[2] + c[:, 2]

    keys = key(ind[:, 0], ind[:, 1:])
    uk, first = np.unique(keys, return_index=True)       # first occurrence = lowest index = unordered_map::insert
    n = ind.shape[0]
    idx = np.arange(n, dtype=np.int64)
    below = []
    for f in range(kv // 2):
        r = np.array([f // (k * k), (f // k) % k, f % k], dtype=np.int64)
        c = ind[:, 1:] + pad - r
        ok = np.all((c >= 0) & (c < dims), axis=1)
        q = key(ind[ok, 0], c[ok])
        pos = np.searchsorted(uk, q)
        pos[pos >= len(uk)] = 0
        hit = uk[pos] == q
        i = idx[ok][hit]
        j = first[pos[hit]]
        below.append((i, j))
    return {'kv': kv, 'k': k, 'n': n, 'below': below, 'duplicates': int(n - len(uk))}


class SubMConv3d(SparseModule):
    def __init__(self, in_channels, out_channels, kernel_size, stride=1, padding=0, dilation=1, groups=1,
                 bias=True, indice_key=None, algo=None, **kwargs):
        super().__init__()
        assert isinstance(kernel_size, int) and kernel_size % 2 == 1, 'subm only support odd ksize'
        assert stride == 1 and dilation == 1 and groups == 1
        self.in_channels, self.out_channels, self.kernel_size = in_channels, out_channels, kernel_size
        self.indice_key = indice_key
        self.padding = padding      # spconv ignores it for a submanifold convolution: pad = k // 2 always
        self.weight = nn.Parameter(torch.zeros(out_channels, kernel_size, kernel_size, kernel_size, in_channels))
        self.bias = nn.Parameter(torch.zeros(out_channels)) if bias else None
        kv = kernel_size ** 3
        mode = os.environ.get('UNIRIG_SPCONV_ALGO', 'cuda_default') if algo is None else algo
        assert mode in ('cuda_default', 'native', 'mask')
        self.algo = ('mask' if kv <= 32 else 'native') if mode == 'cuda_default' else mode

    def extra_repr(self):
        return f'{self.in_channels}, {self.out_channels}, kernel_size={self.kernel_size}, algo={self.algo}, indice_key={self.indice_key}'

    def _structure(self, x):
        key = ('subm', self.indice_key, self.kernel_size)
        if self.indice_key is not None and key in x.indice_dict:
            return x.indice_dict[key]
        s = _subm_structure(x.indices, x.spatial_shape, x.batch_size, self.kernel_size)
        dev = x.features.device
        s['below_t'] = [(torch.from_numpy(i).to(dev), torch.from_numpy(j).to(dev)) for i, j in s['below']]
        if self.indice_key is not None:
            x.indice_dict[key] = s
        return s

    def forward(self, x):
        assert isinstance(x, SparseConvTensor)
        s = self._structure(x)
        feat = x.features
        kv = s['kv']
        w = self.weight.reshape(self.out_channels, kv, self.in_channels)
        out = feat @ w[:, kv // 2, :].T
        if self.algo == 'native':
            for f, (i, j) in enumerate(s['below_t']):
                if i.numel() == 0:
                    continue
                out.index_add_(0, j, feat[i] @ w[:, f, :].T)                 # pair (in i -> out j) under f
                out.index_add_(0, i, feat[j] @ w[:, kv - 1 - f, :].T)        # pair (in j -> out i) under kv - 1 - f
        else:
            slot = _mask_slots(x, s, self.kernel_size)
            for f in range(kv):
                if f == kv // 2:
                    continue
                o, i = slot[f]
                if o.numel() == 0:
                    continue
                out.index_add_(0, o, feat[i] @ w[:, f, :].T)
        if self.bias is not None:
            out = out + self.bias
        return x.replace_feature(out)


def _mask_slots(x, s, k):
    """slot[f] = (outputs, their single input) for the 'mask' algorithm, cached beside the structure."""
    if 'mask_slots' in s:
        return s['mask_slots']
    ind = x.indices.detach().cpu().numpy().astype(np.int64)
    dims = np.array(x.spatial_shape, dtype=np.int64)
    pad, kv, n = k // 2, k ** 3, ind.shape[0]

    def key(b, c):
        return ((b * dims[0] + c[:, 0]) * dims[1] + c[:, 1]) * dims[2] + c[:, 2]

    keys = key(ind[:, 0], ind[:, 1:])
    uk, first = np.unique(keys, return_index=True)
    idx = np.arange(n, dtype=np.int64)
    table = np.full((kv, n), -1, dtype=np.int64)
    for f in range(kv // 2):
        r = np.array([f // (k * k), (f // k) % k, f % k], dtype=np.int64)
        c = ind[:, 1:] - pad + r                      # query_nhw: the input cell of output o through offset f
        ok = np.all((c >= 0) & (c < dims), axis=1)
        q = key(ind[ok, 0], c[ok])
        pos = np.searchsorted(uk, q)
        pos[pos >= len(uk)] = 0
        hit = uk[pos] == q
        o = idx[ok][hit]
        i = first[pos[hit]]
        table[f, o] = i                               # for this output, its input
        table[kv - 1 - f, i] = o                      # numpy keeps the last write for a repeated index: highest o
    dev = x.features.device
    slots = []
    for f in range(kv):
        o = np.nonzero(table[f] >= 0)[0]
        slots.append((torch.from_numpy(o).to(dev), torch.from_numpy(table[f, o]).to(dev)))
    s['mask_slots'] = slots
    return slots
