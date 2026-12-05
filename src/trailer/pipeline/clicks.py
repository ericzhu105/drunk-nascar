# Click scan: isolated spikes in the top octave that no drum hit explains.
# python3 -I clicks.py IN.(wav|mp4) [--grid T0,BPM]   (hits within 6 ms of a sixteenth are skipped)
import sys, subprocess, argparse
import numpy as np
from scipy.signal import butter, sosfilt
ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('--grid', default='')
A = ap.parse_args()
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', A.src, '-f', 'f32le', '-ac', '2', '-ar', '48000', '-'], capture_output=True).stdout
x = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(float)
SR = 48000
hp = sosfilt(butter(4, 9000, 'high', fs=SR, output='sos'), x, axis=0)
B = SR // 1000
nb = len(hp) // B
e = np.abs(hp[:nb * B]).reshape(nb, B, 2).max((1, 2))
edb = 20 * np.log10(e + 1e-9)
out = []
for i in range(25, nb - 25):
    ctx = np.concatenate([edb[i - 25:i - 2], edb[i + 3:i + 25]])
    if edb[i] > np.median(ctx) + 14 and edb[i] > -50 and edb[i] == edb[i - 2:i + 3].max():
        out.append((i / 1000, round(edb[i] - np.median(ctx), 1)))
if A.grid:
    T0, bpm = map(float, A.grid.split(','))
    s16 = 60 / bpm / 4
    out = [(t, d) for t, d in out if abs(((t - T0) / s16) - round((t - T0) / s16)) * s16 > 0.006]
print(len(out), 'candidates', out[:40])
