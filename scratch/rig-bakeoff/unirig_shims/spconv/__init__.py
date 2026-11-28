# Rig bake-off, UniRig lane: a stand-in for the `spconv` package on a machine with no CUDA and no spconv wheel
# (spconv publishes Linux wheels only). Only what UniRig's PTv3Object encoder touches is here:
# spconv.pytorch.SubMConv3d, spconv.pytorch.SparseConvTensor and spconv.pytorch.modules.is_spconv_module.
# See spconv/pytorch/__init__.py for what is reproduced and from which spconv source.
__version__ = '2.3.8-wild-earth-shim'
