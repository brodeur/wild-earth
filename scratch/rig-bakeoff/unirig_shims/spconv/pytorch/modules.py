# Rig bake-off, UniRig lane: the part of spconv.pytorch.modules that Pointcept's PointSequential asks for.
from torch import nn


class SparseModule(nn.Module):
    """Marker base class: a module that takes and returns a SparseConvTensor."""
    pass


def is_spconv_module(module):
    return isinstance(module, SparseModule)
