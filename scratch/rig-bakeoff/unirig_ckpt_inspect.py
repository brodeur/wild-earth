#!/usr/bin/env python3
# Rig bake-off, UniRig lane: look inside a downloaded PyTorch checkpoint without trusting it.
#   1. sha256 of the file
#   2. the pickle's imports (GLOBAL / STACK_GLOBAL), read with pickletools: nothing is unpickled
#   3. torch.load(weights_only=True) and a summary of what it holds
#
#   work/unirig/venv/bin/python -I scratch/rig-bakeoff/unirig_ckpt_inspect.py <ckpt> [--shapes PREFIX]
import hashlib, pickletools, sys, zipfile


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 22), b''):
            h.update(b)
    return h.hexdigest()


def pickle_globals(path):
    """Every (module, name) the pickle would import, without running it."""
    out = set()
    with zipfile.ZipFile(path) as z:
        names = [n for n in z.namelist() if n.endswith('.pkl')]
        for n in names:
            data = z.read(n)
            strings = []
            for op, arg, _pos in pickletools.genops(data):
                if op.name == 'GLOBAL':
                    out.add(tuple(arg.split(' ', 1)))
                elif op.name in ('SHORT_BINUNICODE', 'BINUNICODE', 'UNICODE', 'BINUNICODE8'):
                    strings.append(arg)
                elif op.name == 'STACK_GLOBAL':
                    out.add((strings[-2], strings[-1]) if len(strings) >= 2 else ('?', '?'))
                elif op.name in ('REDUCE', 'BUILD', 'INST', 'OBJ', 'NEWOBJ', 'NEWOBJ_EX'):
                    pass
        return names, sorted(out)


def main():
    path = sys.argv[1]
    prefix = sys.argv[sys.argv.index('--shapes') + 1] if '--shapes' in sys.argv else None
    print('file', path)
    print('sha256', sha256(path))
    names, globs = pickle_globals(path)
    print('pickles in archive:', names)
    print('imports the pickle asks for:')
    for m, n in globs:
        print('   ', m, n)
    import torch
    ck = torch.load(path, map_location='cpu', weights_only=True)
    print('weights_only=True load: ok; top-level keys:', list(ck.keys()) if isinstance(ck, dict) else type(ck))
    for k, v in ck.items():
        if k == 'state_dict':
            n = sum(t.numel() for t in v.values())
            dt = sorted({str(t.dtype) for t in v.values()})
            print(f'    state_dict: {len(v)} tensors, {n / 1e6:.1f} M values, dtypes {dt}')
            tops = {}
            for name, t in v.items():
                top = '.'.join(name.split('.')[:3]); tops[top] = tops.get(top, 0) + t.numel()
            for top, c in tops.items():
                print(f'        {top}: {c / 1e6:.2f} M')
            if prefix is not None:
                for name, t in v.items():
                    if name.startswith(prefix): print('        ', name, tuple(t.shape), t.dtype)
        elif isinstance(v, (int, float, str)) or v is None:
            print(f'    {k}: {v!r}')
        elif isinstance(v, dict):
            print(f'    {k}: dict with keys {list(v.keys())[:12]}')
        elif isinstance(v, (list, tuple)):
            print(f'    {k}: {type(v).__name__} of {len(v)}')
        else:
            print(f'    {k}: {type(v).__name__}')
    hp = ck.get('hyper_parameters')
    if hp is not None: print('hyper_parameters:', hp)


if __name__ == '__main__':
    main()
