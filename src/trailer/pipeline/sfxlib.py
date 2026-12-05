# Trailer sound design, synthesized here (no samples, nothing downloaded): whooshes for
# cuts, impacts, breaking glass, crunching metal, a car horn, police yelps, tyre screech
# and a HUD blip. Each returns a stereo float array (n, 2) at SR.
import numpy as np
from scipy.signal import butter, sosfilt

SR = 48000
rng = np.random.default_rng(11)


def sos(kind, f, order=2):
    return butter(order, f, kind, fs=SR, output='sos')


def filt(x, kind, f, order=2):
    return sosfilt(sos(kind, f, order), x, axis=0)


def tt(n):
    return np.arange(n) / SR


def noise(n):
    return rng.standard_normal(n)


def stereo(x, pan=0.0):
    if x.ndim == 2:
        return x
    return np.stack([x * min(1, 1 - pan), x * min(1, 1 + pan)], 1)


def osc(freq, n):
    return np.cumsum(np.broadcast_to(np.asarray(freq, dtype=float), (n,)) / SR)


def band_sweep(x, f0, f1, shape, q=1.7, block=1024):
    # Band-pass whose centre follows f0 * (f1/f0) ** shape, block by block.
    n = len(x)
    out = np.zeros(n)
    for c0 in range(0, n, block):
        c1 = min(n, c0 + block)
        fc = f0 * (f1 / f0) ** shape[c0]
        lo, hi = max(30, fc / q), min(fc * q, SR / 2 - 300)
        out[c0:c1] = sosfilt(sos('band', [lo, hi]), x[max(0, c0 - 4096):c1])[-(c1 - c0):]
    return out


def whoosh(dur=0.5, peak=0.62, f0=200, f1=3600, pan=(-0.7, 0.7)):
    """Air past the lens; loudest at `peak` of its length (put that on the cut)."""
    n = int(dur * SR)
    u = np.linspace(0, 1, n)
    shape = np.where(u < peak, u / peak, 1 - 0.45 * (u - peak) / (1 - peak))
    x = band_sweep(noise(n), f0, f1, shape)
    env = np.where(u < peak, (u / peak) ** 2.4, np.exp(-(u - peak) / (1 - peak) * 4.5))
    x = x * env
    x /= np.abs(x).max() + 1e-9
    p = np.linspace(pan[0], pan[1], n)
    return np.stack([x * np.clip(1 - p, 0, 1), x * np.clip(1 + p, 0, 1)], 1)


def hit(sub=46, dur=2.6, metal=1.0):
    """Trailer impact: a falling sub boom, a crack and a short metallic ring."""
    n = int(dur * SR)
    t = tt(n)
    boom = np.sin(2 * np.pi * osc(sub * 1.8 * np.exp(-t / 0.05) + sub, n)) * np.exp(-t / 0.75)
    crack = filt(noise(n), 'low', 3200) * np.exp(-t / 0.05)
    clang = sum(np.sin(2 * np.pi * f * t + p) * np.exp(-t / d) * a for f, d, a, p in ((171, 0.9, 0.3, 0.3), (283, 0.7, 0.22, 1.1), (427, 0.5, 0.15, 2.0), (611, 0.35, 0.1, 0.7), (997, 0.2, 0.06, 2.6)))
    return stereo(boom * 0.95 + crack * 0.55 + clang * 0.45 * metal)


def glass(dur=1.5, pings=110):
    """A windscreen going: a bright burst, then shards tinkling down, spread left-right."""
    n = int(dur * SR)
    t = tt(n)
    out = np.zeros((n, 2))
    b = filt(noise(n), 'high', 3500) * np.exp(-t / 0.045) * 0.9
    out += stereo(b)
    for _ in range(pings):
        at = rng.exponential(0.22)
        if at > dur - 0.08:
            continue
        f, d = rng.uniform(2600, 9500), rng.uniform(0.008, 0.05)
        a = rng.uniform(0.08, 0.35) * np.exp(-at / 0.45)
        m = int(min(dur - at, d * 7) * SR)
        i0 = int(at * SR)
        s = np.sin(2 * np.pi * f * tt(m)) * np.exp(-tt(m) / d) * a
        out[i0:i0 + m] += stereo(s, rng.uniform(-0.8, 0.8))
    return out


def crunch(dur=1.1):
    """Metal folding: a thud, a crackle of tearing sheet and a scrape."""
    n = int(dur * SR)
    t = tt(n)
    cr = (rng.random(n) < 0.005) * rng.uniform(0.3, 1.0, n)
    cr = filt(cr, 'band', [500, 4200]) * 7 * np.exp(-t / 0.35)
    body = filt(noise(n), 'band', [140, 1700]) * np.exp(-t / 0.22)
    thud = np.sin(2 * np.pi * osc(95 * np.exp(-t / 0.04) + 38, n)) * np.exp(-t / 0.2)
    scrape = filt(noise(n), 'band', [900, 2600]) * np.exp(-t / 0.5) * (0.55 + 0.45 * np.sin(2 * np.pi * 23 * t))
    return stereo(cr + body * 0.8 + thud * 1.1 + scrape * 0.22)


def horn(dur=0.55, f=(415, 523), bend=0.0, pan=0.0):
    """A car horn (a major third); `bend` drops it as it passes (Doppler)."""
    n = int(dur * SR)
    t = tt(n)
    fb = 1 - bend * np.clip((t - dur * 0.35) / (dur * 0.5), 0, 1)
    x = sum(np.sign(np.sin(2 * np.pi * osc(fi * fb, n))) * 0.5 + np.sin(4 * np.pi * osc(fi * fb, n)) * 0.2 for fi in f)
    x = filt(filt(x, 'low', 2300), 'high', 260)
    env = np.minimum(1, t / 0.012) * np.clip((dur - t) / 0.05, 0, 1)
    return stereo(x * env * 0.5, pan)


def yelp(chirps=2, gap=0.32):
    """A police car's whoop-whoop."""
    n = int((chirps * gap + 0.1) * SR)
    t = tt(n)
    k = np.minimum(chirps - 1, (t // gap)).astype(int)
    u = (t - k * gap) / gap
    f = 520 + 1250 * np.clip(u / 0.75, 0, 1) ** 0.8
    ph = osc(f, n)
    x = filt(2 * (ph % 1) - 1, 'low', 3000)
    env = np.clip(u / 0.04, 0, 1) * np.clip((0.95 - u) / 0.12, 0, 1)
    return stereo(x * env * 0.5)


def screech(dur=0.9):
    """Tyres letting go."""
    n = int(dur * SR)
    t = tt(n)
    x = noise(n)
    s = filt(x, 'band', [1550, 1750]) * 3 + filt(x, 'band', [2350, 2550]) * 2 + filt(x, 'band', [3350, 3550])
    trem = 0.7 + 0.3 * np.sin(2 * np.pi * 29 * t + 3 * np.sin(2 * np.pi * 2.7 * t))
    env = np.minimum(1, t / 0.04) * np.clip((dur - t) / 0.25, 0, 1)
    return stereo(s * trem * env * 0.6)


def blip(f=(1320, 1760), gap=0.07):
    """A short two-note HUD ping."""
    m = int(0.16 * SR)
    out = np.zeros(int((gap * len(f)) * SR) + m)
    for i, fi in enumerate(f):
        i0 = int(i * gap * SR)
        out[i0:i0 + m] += (np.sin(2 * np.pi * fi * tt(m)) + 0.3 * np.sin(4 * np.pi * fi * tt(m))) * np.exp(-tt(m) / 0.045)
    return stereo(out * 0.35)
