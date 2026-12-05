# Frame-to-frame difference over ranges of a take: flags camera cuts and big moves.
# python3 -I diffscan.py FRAMES_DIR take:a-b [take:a-b ...] [--thr 14]
import os, sys
import numpy as np
from PIL import Image
root = sys.argv[1]
thr = 14.0
args = [a for a in sys.argv[2:]]
if '--thr' in args:
    i = args.index('--thr'); thr = float(args[i + 1]); del args[i:i + 2]
def load(take, f):
    return np.asarray(Image.open(os.path.join(root, take, f'{f:05d}.jpg')).convert('L').resize((192, 108)), dtype=np.float32)
for spec in args:
    take, r = spec.split(':')
    a, b = map(int, r.split('-'))
    prev, d = None, []
    for f in range(a, b + 1):
        p = os.path.join(root, take, f'{f:05d}.jpg')
        if not os.path.exists(p):
            print(take, 'missing', f); break
        cur = load(take, f)
        if prev is not None:
            d.append((f, float(np.abs(cur - prev).mean())))
        prev = cur
    big = [(f, round(v, 1)) for f, v in d if v > thr]
    vals = np.array([v for _, v in d])
    print(f'{spec:22s} median {np.median(vals):5.1f} max {vals.max():5.1f} at {d[int(vals.argmax())][0]}  over {thr}: {big[:12]}')
