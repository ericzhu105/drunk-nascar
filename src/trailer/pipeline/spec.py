# A spectrogram of a WAV with marks: python3 -I spec.py IN.wav OUT.png [--from S --to S] [--marks t1,t2,...] [--beats T0,BPM]
# Log frequency 30 Hz-16 kHz bottom to top; the waveform's envelope under it.
import sys, wave, argparse
import numpy as np
from PIL import Image, ImageDraw
ap = argparse.ArgumentParser()
ap.add_argument('wav'); ap.add_argument('out')
ap.add_argument('--from', dest='t_a', type=float, default=0.0); ap.add_argument('--to', dest='t_b', type=float, default=None)
ap.add_argument('--marks', default=''); ap.add_argument('--beats', default='')
ap.add_argument('--w', type=int, default=1800); ap.add_argument('--h', type=int, default=520)
A = ap.parse_args()
with wave.open(A.wav) as w:
    sr = w.getframerate(); ch = w.getnchannels()
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, ch).mean(1) / 32768.0
t_b = A.t_b if A.t_b is not None else len(x) / sr
x = x[int(A.t_a * sr):int(t_b * sr)]
W, Hs, He = A.w, A.h, 120
nfft = 4096
hop = max(1, len(x) // W)
win = np.hanning(nfft)
xp = np.pad(x, (nfft // 2, nfft // 2))
cols = []
for i in range(W):
    seg = xp[i * hop:i * hop + nfft]
    if len(seg) < nfft:
        seg = np.pad(seg, (0, nfft - len(seg)))
    cols.append(np.abs(np.fft.rfft(seg * win)))
S = np.array(cols).T  # freq x time
freqs = np.fft.rfftfreq(nfft, 1 / sr)
fy = np.exp(np.linspace(np.log(16000), np.log(30), Hs))  # top row 16 kHz
img = np.zeros((Hs, W))
for r, f in enumerate(fy):
    img[r] = np.interp(f, freqs, np.arange(len(freqs))) and S[int(round(np.interp(f, freqs, np.arange(len(freqs)))))]
db = 20 * np.log10(img + 1e-9)
db = np.clip((db - (db.max() - 80)) / 80, 0, 1)
rgb = np.stack([np.clip(db * 3 - 1.2, 0, 1), np.clip(db * 2.2 - 0.6, 0, 1) * 0.9, np.clip(db * 1.6, 0, 1) * (1 - np.clip(db * 3 - 2, 0, 1)) * 0.9 + 0.08], -1)
im = Image.new('RGB', (W, Hs + He + 30), (12, 12, 14))
im.paste(Image.fromarray((rgb * 255).astype(np.uint8)), (0, 0))
d = ImageDraw.Draw(im)
for f in (50, 100, 200, 500, 1000, 2000, 5000, 10000):
    r = int(np.interp(np.log(f), np.log(fy[::-1]), np.arange(Hs)[::-1]))
    d.line([(0, r), (12, r)], fill=(200, 200, 200)); d.text((14, r - 6), f'{f}', fill=(200, 200, 200))
env = np.array([np.abs(x[i * hop:(i + 1) * hop]).max() if (i + 1) * hop <= len(x) else 0 for i in range(W)])
edb = np.clip((20 * np.log10(env + 1e-9) + 48) / 48, 0, 1)
for i, v in enumerate(edb):
    d.line([(i, Hs + He), (i, Hs + He - int(v * He))], fill=(120, 200, 255))
tx = lambda t: int((t - A.t_a) / (t_b - A.t_a) * W)
if A.beats:
    T0, bpm = map(float, A.beats.split(','))
    k = int(np.floor((A.t_a - T0) * bpm / 60)) - 1
    while True:
        t = T0 + k * 60 / bpm
        if t > t_b: break
        if t >= A.t_a:
            d.line([(tx(t), Hs + He), (tx(t), Hs + He + (12 if k % 4 == 0 else 5))], fill=(255, 210, 0) if k % 4 == 0 else (150, 150, 150))
            if k % 4 == 0: d.text((tx(t) + 2, Hs + He + 14), str(k // 4), fill=(255, 210, 0))
        k += 1
for m in filter(None, A.marks.split(',')):
    t = float(m); d.line([(tx(t), 0), (tx(t), Hs + He)], fill=(255, 80, 80))
for s in range(int(A.t_a), int(t_b) + 1):
    d.text((tx(s) + 2, Hs + 2), f'{s}s', fill=(255, 255, 255))
im.save(A.out)
print(A.out)
