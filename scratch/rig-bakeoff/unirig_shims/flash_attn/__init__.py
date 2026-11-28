# Rig bake-off, UniRig lane: a stand-in for the `flash_attn` package's __init__ on a machine with no CUDA.
#
# UniRig's skin model imports flash_attn.modules.mha.MHA and uses it with cross_attn=True and the default
# use_flash_attn=False, which is flash-attn's own plain-PyTorch attention (CrossAttention: einsum, softmax, einsum).
# flash-attn's real __init__ imports its compiled CUDA extension and cannot be imported here, so this file replaces
# only that __init__: the submodules (modules/mha.py, utils/distributed.py, ...) are flash-attn's own unmodified
# files, read from the directory named by UNIRIG_FLASH_ATTN_SRC (the `flash_attn` folder of the flash-attn 2.8.3
# source distribution, BSD-3-Clause). mha.py's `from flash_attn import flash_attn_*_func` then fails with
# ImportError, which mha.py itself catches (it sets those functions to None); none is called on the path UniRig uses.
import os

__version__ = '2.8.3-wild-earth-stub'
_src = os.environ.get('UNIRIG_FLASH_ATTN_SRC')
if not _src or not os.path.isfile(os.path.join(_src, 'modules', 'mha.py')):
    raise ImportError('flash_attn stub: set UNIRIG_FLASH_ATTN_SRC to the flash_attn folder of the flash-attn source')
__path__.append(_src)
