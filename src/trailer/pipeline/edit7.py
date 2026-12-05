# Cut the trailer, v7: python3 -I edit7.py OUT.mp4
# v6 cleaner, smoother and shorter (cut_v7.py): no CAR HEALTH card and no controls line in the
# first-person shots (re-filmed takes, or painted out by hudfix.py); the flashback rewinds more
# slowly and dips to white, the morning fading up out of it under a swelling pad, with no boom;
# the backstory is 19 beats instead of 25 and SHOT #2 is gone (30.0 s, the drop at 12.0 s).
# v6: v5 (the phonk cut) with a cold open: three seconds in the car at the worst of the drive, a
# rewind, and a flash back to the morning. The rest is v5's.
# v5: v3's story re-cut to a 140 bpm drift-phonk beat, every cut on a beat: a muffled
# build under the backstory, the drop on SCHOOL RUN, a bar per shot of vodka, a tape stop into the
# head-on, the second drop on the next shot, harder into the school, dead silence when the car
# stops, the third drop on the title. All synthesized here: an 808 cowbell riff in F minor, a
# distorted 808 that slides, kick, clap, hats, crashes. No samples, nothing downloaded, no voices.
# The picture bumps on the claps, punches in on the cuts and flashes on the drops. The game's own
# sound stays on top (peak-limited) and the beat ducks under the gulps.
# REMUX=an earlier render of this cut keeps its picture and replaces only the sound (a minute).
# STEMS=1 prints levels per instrument and per second and writes v2/edit/music.wav.
import os, sys, wave, shutil, subprocess
import numpy as np
from scipy.signal import fftconvolve, lfilter
from PIL import Image, ImageEnhance, ImageFilter
import cv2

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sfxlib as S
from sfxlib import filt, stereo, noise

SP = os.environ.get('TRAILER_ROOT', os.path.expanduser('~/.cache/drunk-nascar-trailer'))
FR = os.path.join(SP, 'v2', 'frames')
CARDS = os.path.join(SP, 'v2', 'cards5')  # cards.py $TRAILER_ROOT/v2/cards5 0 260 --h 1080 --fps 60 --slam
ED = os.path.join(SP, 'v2', 'edit')
OUT = sys.argv[1]
REMUX = os.environ.get('REMUX')
STEMS = os.environ.get('STEMS')
FPS, SR = 60, S.SR
W, H = 1920, 1080
from cut_v7 import EDL, GAME_GAIN
from hudfix import HudFix

# ---------------------------------------------------------------- the grid
starts, n = [], 0
for src, a, b, o in EDL:
    starts.append(n)
    n += b - a
NF = n
N = int(round(NF / FPS * SR))
T = {}
for k, (src, a, b, o) in enumerate(EDL):
    if o.get('cue'):
        T[o['cue']] = starts[k] / FPS
    for name, f in o.get('marks', []):  # a named moment inside the shot
        T[name] = (starts[k] + f - a) / FPS
t_end = NF / FPS
BPM = 140.0
BEAT = 60 / BPM
STEP = BEAT / 4
t0 = T['run']  # the drop
bt = lambda k: t0 + k * BEAT  # beat k (negative before the drop)
st = lambda bar, step: t0 + (bar * 16 + step) * STEP  # a sixteenth of a bar; bar 0 starts on the drop
print('frames', NF, 'seconds', round(t_end, 3))
for name, k in {'cold': -28, 'open': -19, 'run': 0, 'headon': 14, 'drop2': 16, 'school': 20, 'stop': 30, 'logo': 32}.items():
    off = (T[name] - bt(k)) * 1000
    print(f'  {name:7s} {T[name]:6.3f} s  beat {k:3d}  {off:+5.1f} ms')
    assert abs(off) < 12, name
print('  cuts on beats', [round((s / FPS - t0) / BEAT, 2) for s in starts])

# ---------------------------------------------------------------- picture
# Bumps (a quick zoom that settles) on the claps of the drops, punches on the cuts, flashes on
# the drops. The backstory stays still.
CLAPS = [k for k in range(1, 40, 2) if k <= 13 or 17 <= k <= 27 or 33 <= k <= 39]
BUMP = [(bt(k), 0.022, 0.16) for k in CLAPS]  # (time, size, length)
BUMP += [(bt(k), 0.05, 0.22) for k in (4, 8, 14, 20, 24, 26, 28)]
BUMP += [(bt(k), 0.08, 0.3) for k in (0, 16)] + [(bt(40), 0.05, 0.25)]
BUMP += [(bt(k), 0.022, 0.16) for k in (-27, -25, -23)] + [(0.0, 0.08, 0.3)]  # the cold open
FLASH = [(bt(0), 0.55, 0.12), (bt(16), 0.5, 0.12), (bt(32), 0.7, 0.15), (bt(40), 0.3, 0.1)]


def speed(o, u):
    """A rewind's speed (x real time) at u (0-1) through it: v0 easing up to v1."""
    v0, v1 = o['speed']
    return v0 + (v1 - v0) * u ** o.get('ease', 1)


def rewind_pos(o, j, n_):
    """How far back (frames) a rewind is after j of its n_ frames."""
    return sum(speed(o, q / n_) for q in range(j))


def smooth(e0, e1, x):
    v = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return v * v * (3 - 2 * v)


def env_at(t, lst):
    v = 0.0
    for tp, amp, d in lst:
        tp = round(tp * FPS) / FPS  # on the frame nearest the beat, so a cut's first frame gets it
        if -1e-6 <= t - tp < d:
            v += amp * (1 - (t - tp) / d) ** 2
    return v


if os.path.isdir(ED):
    shutil.rmtree(ED)
os.makedirs(os.path.join(ED, 'frames'))
blackim = Image.new('RGB', (W, H), (0, 0, 0))
whiteim = Image.new('RGB', (W, H), (255, 255, 255))
black = os.path.join(ED, 'black.jpg')
blackim.save(black, quality=95)
FULL = (960, 540, 1920)
hudfix = HudFix(SP)
i = 0
for src, a, b, o in EDL:
    for f in range(a, b):
        fn = f  # the frame of the take it comes from
        if src == 'black':
            p = black
        elif src.startswith('card:'):
            p = os.path.join(CARDS, src[5:], f'{f:05d}.jpg')
        elif src == 'rewind':
            fn = int(round(o['from'] - rewind_pos(o, f - a, b - a)))
            p = os.path.join(FR, o['src'], f'{fn:05d}.jpg')
        else:
            p = os.path.join(FR, o.get('pic', src), f'{f:05d}.jpg')  # 'pic': the same run filmed without the card
        if not os.path.exists(p):
            raise SystemExit('missing ' + p)
        i += 1
        if REMUX or os.environ.get('AUDIO_ONLY'):  # no picture needed
            continue
        dst = os.path.join(ED, 'frames', f'{i:05d}.jpg')
        t = (i - 1) / FPS
        dark = 0.0
        if o.get('fin') and f - a < o['fin']:
            dark = 1 - (f - a + 1) / (o['fin'] + 1)
        if o.get('fout') and b - f <= o['fout']:
            dark = max(dark, 1 - (b - f) / (o['fout'] + 1))
        bump = 0.0 if src == 'black' else env_at(t, BUMP)
        flash = 0.0 if src == 'black' else min(0.9, env_at(t, FLASH))
        sat, haze, j = 1.0, 0.0, f - a
        if src == 'rewind':  # the colour drains, it hazes over and dips to white
            u = j / max(1, b - a - 1)
            flash = max(flash, smooth(0.3, 1.0, u))
            sat = 1 - 0.7 * smooth(0.0, 0.85, u)
            haze = 0.55 * smooth(0.05, 0.9, u)
        if o.get('win') and j < o['win']:  # ...and the morning fades up out of the white
            w_ = 0.5 * (1 + np.cos(np.pi * j / o['win']))
            flash, haze = max(flash, w_), 0.55 * w_
        if o.get('win') and j < 60:
            sat = 0.7 + 0.3 * smooth(0, 60, j)
        if o.get('zoom') or dark > 0 or bump > 1e-3 or flash > 4e-3 or o.get('hud') or sat < 0.999 or haze > 1e-3:
            if o.get('hud'):  # the card and the controls line painted out
                im = Image.fromarray(hudfix(cv2.imread(p), fn)[:, :, ::-1])
            else:
                im = Image.open(p).convert('RGB')
            (x0, y0, w0), (x1, y1, w1) = o.get('zoom', (FULL, FULL))
            u = (f - a) / max(1, b - a - 1)
            u = u * u * (3 - 2 * u)
            cx, cy, cw = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, (w0 + (w1 - w0) * u) / (1 + bump)
            if cw < W - 0.5:
                ch = cw * H / W
                cx = min(max(cx, cw / 2), W - cw / 2)
                cy = min(max(cy, ch / 2), H - ch / 2)
                im = im.crop((round(cx - cw / 2), round(cy - ch / 2), round(cx + cw / 2), round(cy + ch / 2))).resize((W, H), Image.LANCZOS)
            if sat < 0.999:
                im = ImageEnhance.Color(im).enhance(sat)
            if haze > 1e-3:
                im = Image.blend(im, ImageEnhance.Brightness(im.filter(ImageFilter.GaussianBlur(14))).enhance(1.3), haze)
            if dark > 0:
                im = Image.blend(im, blackim, dark)
            if flash > 4e-3:
                im = Image.blend(im, whiteim, flash)
            im.save(dst, quality=94)
        else:
            os.symlink(p, dst)
assert i == NF


# ---------------------------------------------------------------- helpers
def read_wav(p):
    with wave.open(p) as w:
        assert w.getframerate() == SR
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, 2) / 32768.0


def declick(x, thr=0.12, smooth=0.03):
    """The offline render of the game's sound drops the odd sample: in run_fp, -0.71 in a steady 0.05 at 19.60 s,
    just before a swig, and another at 19.86 s. Each is a tick. Put back any sample that jumps away from smooth
    neighbours and straight back; the swigs' own sharp starts are rough on both sides and stay as they are."""
    y = x.copy()
    for c in range(x.shape[1]):
        s = x[:, c]
        dev = np.abs(s[1:-1] - (s[:-2] + s[2:]) / 2)  # dev[n - 1]: sample n against its neighbours
        d2 = np.abs(s[:-2] - 2 * s[1:-1] + s[2:])  # d2[m - 1]: the second difference at m
        for n in np.where(dev > thr)[0] + 1:
            if 4 <= n < len(s) - 4 and max(d2[n - 4], d2[n - 3], d2[n + 1], d2[n + 2]) < smooth:
                y[n, c] = (s[n - 1] + s[n + 1]) / 2
    return y


def ph(f, n):
    return np.cumsum(np.broadcast_to(np.asarray(f, dtype=float), (n,)) / SR)


def sine(f, n):
    return np.sin(2 * np.pi * ph(f, n))


def saw(f, n, off=0.0):
    p = ph(f, n) + off
    return 2 * (p % 1.0) - 1


def fade(x, a=0.005, b=0.005):
    x = x.copy()
    na, nb = int(a * SR), int(b * SR)
    if na:
        x[:na] *= np.linspace(0, 1, na)[:, None]
    if nb:
        x[-nb:] *= np.linspace(1, 0, nb)[:, None]
    return x


def reverb(x, rt=2.4, mix=0.3, seed=3):
    m = int(rt * SR)
    r = np.random.default_rng(seed)
    e = np.exp(-6.9 * np.arange(m) / m)
    ir = filt(np.stack([r.standard_normal(m) * e, r.standard_normal(m) * e], 1), 'low', 5000)
    ir /= np.sqrt((ir ** 2).sum(0))
    wet = np.stack([fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], 1)
    return x * (1 - mix) + wet * mix * 1.3


def track():
    return np.zeros((N, 2))


def add(buf, sig, at, gain=1.0, pan=0.0):
    sig = stereo(sig, pan)
    i = int(round(at * SR))
    if i < 0:
        sig, i = sig[-i:], 0
    j = min(N, i + len(sig))
    if j > i:
        buf[i:j] += sig[: j - i] * gain


mtof = lambda m: 440.0 * 2 ** ((m - 69) / 12)


def limit(x, thr, look=0.003, rel=0.1):
    """Peak limiter on 1 ms blocks: looks 3 ms ahead, instant attack, exponential release."""
    B = SR // 1000
    nb = (len(x) + B - 1) // B
    a = np.pad(np.abs(x).max(1), (0, nb * B - len(x)))
    pk = a.reshape(nb, B).max(1)
    w = pk.copy()
    for s_ in range(1, max(1, int(look * 1000)) + 1):
        w[:-s_] = np.maximum(w[:-s_], pk[s_:])
    w[1:] = np.maximum(w[1:], pk[:-1])
    target = np.minimum(1.0, thr / np.maximum(w, 1e-9))
    g, cur, r = np.empty(nb), 1.0, 1 - np.exp(-1 / (rel * 1000))
    for i in range(nb):
        cur = target[i] if target[i] < cur else cur + (target[i] - cur) * r
        g[i] = cur
    gs = np.interp(np.arange(nb * B), np.arange(nb) * B + B / 2, g)[: len(x)]
    return x * gs[:, None]


def kw(x):
    """K-weighting (BS.1770, 48 kHz): roughly how loud each band sounds."""
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585], x, axis=0)
    return lfilter([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621], y, axis=0)


def lufs(x):
    """Integrated loudness (ITU-R BS.1770: K-weighting at 48 kHz, 400 ms blocks, gated)."""
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585], x, axis=0)
    y = lfilter([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621], y, axis=0)
    blk, hop = int(0.4 * SR), int(0.1 * SR)
    ms = np.array([(y[i:i + blk] ** 2).mean(0).sum() for i in range(0, len(y) - blk + 1, hop)])
    lk = -0.691 + 10 * np.log10(ms + 1e-12)
    g = ms[lk > -70]
    rel = -0.691 + 10 * np.log10(g.mean()) - 10
    return -0.691 + 10 * np.log10(ms[(lk > -70) & (lk > rel)].mean())


# ---------------------------------------------------------------- game sound
game = track()
cache = {}
for k, (src, a, b, o) in enumerate(EDL):
    if src in ('black', 'rewind') or src.startswith('card:'):
        continue
    if src not in cache:
        cache[src] = declick(read_wav(os.path.join(FR, src, 'sfx.wav')))
    w = cache[src]
    i0, i1 = int(round((a - 1) / FPS * SR)), int(round((b - 1) / FPS * SR))
    seg = w[i0:i1].copy()
    if len(seg) < i1 - i0:
        seg = np.vstack([seg, np.zeros((i1 - i0 - len(seg), 2))])
    g = GAME_GAIN.get(src, 3.0) * o.get('g', 1.0)
    if o.get('in'):
        seg = filt(seg, 'low', 2200) * 1.15
    add(game, fade(seg, max(0.006, o.get('fin', 0) / FPS, 0.8 * o.get('win', 0) / FPS), max(0.006, o.get('fout', 0) / FPS)), starts[k] / FPS, g)

# ---------------------------------------------------------------- sound design
FX_LEVEL = 2.5  # the crash, the screeches and the whoosh, up with the beat
fx = track()
for k, (src, a, b, o) in enumerate(EDL):
    t_ = starts[k] / FPS
    if o.get('wh'):
        w_ = S.whoosh(0.5, 0.62, pan=(-0.6, 0.6) if k % 2 else (0.6, -0.6))
        add(fx, w_, t_ - 0.5 * 0.62, o['wh'])
    for f, kind, gain, pan in o.get('ev', []):
        at = t_ + (f - a) / FPS
        sig = {'hit': lambda: S.hit(), 'hitlo': lambda: S.hit(38, 3.2, 0.5), 'glass': S.glass, 'crunch': S.crunch,
               'horn': lambda: S.horn(0.6, bend=0.07), 'horn2': lambda: S.horn(0.35, (392, 494)), 'yelp': S.yelp,
               'screech': S.screech, 'blip': S.blip, 'whoosh': lambda: S.whoosh(0.45)}[kind]()
        add(fx, sig, at, gain, pan)
fx = reverb(fx, 1.4, 0.18, 77) * FX_LEVEL

# ---------------------------------------------------------------- the beat
R = np.random.default_rng(5)
_memo = {}


def memo(key, fn):
    if key not in _memo:
        _memo[key] = fn()
    return _memo[key]


def bl_square(f, n, ph0=0.0, fmax=15000.0):
    """A square wave without aliasing: its odd harmonics up to fmax."""
    t = np.arange(n) / SR
    x = np.zeros(n)
    k = 1
    while k * f < fmax:
        x += np.sin(2 * np.pi * k * f * t + k * ph0) / k
        k += 2
    return x * (4 / np.pi)


def cowbell(m, vel=1.0, dur=0.3):
    """The 808 cowbell, played as a melody: two squares a sharp fifth apart (its 540/800 Hz),
    band-passed, a click then a ring, driven into a little grit."""
    def make():
        n = int(dur * SR)
        t = np.arange(n) / SR
        f = mtof(m)
        x = bl_square(f, n) + 0.75 * bl_square(f * 1.4815, n, 0.9)
        x = filt(x, 'band', [f * 0.75, 7000])
        env = (0.5 * np.exp(-t / 0.012) + 0.5 * np.exp(-t / 0.14)) * np.minimum(1, t / 0.0007)
        env *= np.clip((dur - t) / 0.02, 0, 1)
        return np.tanh(2.4 * x * env)
    return memo(('cow', m, dur), make) * vel


def b808(m, dur, vel=1.0, glide_from=None, gl=0.06, drive=3.0, tau=1.2):
    """A long 808: a knock on the attack, a slide from the note before, a clean sub under a
    saturated copy so it still reads on a phone speaker."""
    n = int((dur + 0.025) * SR)
    t = np.arange(n) / SR
    ft = mtof(m)
    if glide_from is not None:
        f0 = mtof(glide_from)
        u = np.clip(t / gl, 0, 1)
        f = f0 * (ft / f0) ** (u * u * (3 - 2 * u))
    else:
        f = np.full(n, ft)
    f = f * (1 + 1.0 * np.exp(-t / 0.01))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR)
    x *= np.minimum(1, t / 0.0015) * np.exp(-t / tau) * np.clip((dur + 0.025 - t) / 0.025, 0, 1)
    dirty = filt(np.tanh(drive * x) / np.tanh(drive), 'low', 2200)
    return (0.5 * x + 0.6 * dirty) * vel


def kick(vel=1.0):
    def make():
        n = int(0.28 * SR)
        t = np.arange(n) / SR
        f = 52 + 110 * np.exp(-t / 0.028) + 260 * np.exp(-t / 0.0035)
        body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.1) * np.minimum(1, t / 0.0004)
        click = filt(noise(n), 'band', [1800, 7500]) * np.exp(-t / 0.0022) * 0.4
        return np.tanh(2.0 * (body + click)) / np.tanh(2.0)
    return memo('kick', make) * vel


def clap(vel=1.0):
    """Four quick slaps and a tail over a snare body; the two sides from different noise."""
    def one():
        n = int(0.42 * SR)
        t = np.arange(n) / SR
        env = np.zeros(n)
        for d in (0.0, 0.007, 0.015, 0.024):
            u = t - d
            env += (u >= 0) * np.exp(-np.clip(u, 0, None) / 0.003)
        u = t - 0.024
        env += (u >= 0) * np.exp(-np.clip(u, 0, None) / 0.12) * 0.8
        x = filt(noise(n) * env, 'band', [800, 4500]) * 1.4
        body = np.sin(2 * np.pi * np.cumsum(190 + 70 * np.exp(-t / 0.008)) / SR) * np.exp(-t / 0.04) * 0.45
        sizzle = filt(noise(n), 'high', 4000) * np.exp(-t / 0.06) * 0.3
        return np.tanh(1.6 * (x + body + sizzle))
    return memo('clap', lambda: np.stack([one(), one()], 1)) * vel


def snare(vel=1.0, pitch=1.0):
    """A short snare for the rolls."""
    n = int(0.2 * SR)
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * np.cumsum((200 + 60 * np.exp(-t / 0.008)) * pitch) / SR) * np.exp(-t / 0.035) * 0.6
    nz = filt(noise(n), 'band', [1500, 8000]) * np.exp(-t / 0.05) * 0.8
    return np.tanh(1.5 * (body + nz)) * vel


HAT_F = (205.3, 304.4, 369.6, 522.7, 540.0, 800.0)  # the 808's six hat oscillators


def hat(tau=0.026, vel=1.0):
    def make():
        n = int(min(0.6, max(0.06, tau * 7)) * SR)
        t = np.arange(n) / SR
        metal = sum(np.sign(np.sin(2 * np.pi * f * 1.9 * t + j * 0.7)) for j, f in enumerate(HAT_F))
        x = filt(metal, 'band', [7000, 15000]) * 0.5 + filt(noise(n), 'high', 8500) * 0.6
        return x * np.exp(-t / tau) * np.minimum(1, t / 0.0004)
    return memo(('hat', tau), make) * vel


def crash(dur=2.4, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = (0.35 * np.exp(-t / 0.06) + 0.65 * np.exp(-t / 0.8)) * np.minimum(1, t / 0.0008)
    sides = []
    for _ in range(2):
        x = filt(noise(n), 'high', 2800)
        metal = sum(np.sin(2 * np.pi * f * t + R.uniform(0, 6.3)) for f in (3170, 4410, 5830, 7270, 8960, 10400)) * 0.12
        sides.append(filt((x + metal) * env, 'low', 13000))
    return np.stack(sides, 1) * 0.5 * vel


def rcrash(dur=1.0, vel=1.0, cut=None):
    """A crash played backwards: it swells into the beat it ends on."""
    x = crash(dur + 0.3, vel)[: int(dur * SR)][::-1].copy()
    x *= np.linspace(0, 1, len(x))[:, None] ** 1.5
    return filt(x, 'low', cut) if cut else x


def strings(notes, dur, gain=1.0, att=0.8, rel=1.0, cut=2900):
    """Detuned saws, each voice with its own vibrato; two takes, left and right (a dark pad here)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    vd = 7 * np.clip((t - 0.15) / 0.8, 0, 1)
    out = []
    for _side in range(2):
        x = np.zeros(n)
        for m in notes:
            for _v in range(5):
                f = mtof(m) * 2 ** ((R.uniform(-8, 8) + vd * np.sin(2 * np.pi * R.uniform(4.6, 5.8) * t + R.uniform(0, 6.3))) / 1200)
                x += 2 * ((np.cumsum(f) / SR + R.uniform(0, 1)) % 1) - 1
        x = filt(filt(filt(x, 'low', cut), 'low', cut * 1.4), 'high', 60)
        out.append(x / (len(notes) * 5) ** 0.5)
    u = np.clip(t / att, 0, 1)
    env = u * u * (3 - 2 * u) * np.clip((dur - t) / rel, 0, 1)
    return np.stack(out, 1) * env[:, None] * gain


def boom(dur=3.0, g=1.0):
    """A low hit that falls away."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * S.osc(32 + 70 * np.exp(-t / 0.06), n)) * np.exp(-t / 0.9) * np.minimum(1, t / 0.003) * g


def air(t_in, t_out, gain):
    """Air swelling into the white and fading out of it: high noise and a faint high F minor chord."""
    n_in, n_out = int(t_in * SR), int(t_out * SR)
    n = n_in + n_out
    t = np.arange(n) / SR
    x = np.stack([filt(noise(n), 'band', [2500, 9000]) for _ in range(2)], 1) * 0.5
    tone = sum(np.sin(2 * np.pi * mtof(m) * t * (1 + 0.002 * np.sin(2 * np.pi * 0.7 * t + j))) for j, m in enumerate((89, 92, 96))) / 3
    x += tone[:, None] * 0.2
    env = np.concatenate([np.linspace(0, 1, n_in) ** 2.5, np.exp(-np.arange(n_out) / SR / (t_out / 4))])
    env[-int(0.05 * SR):] *= np.linspace(1, 0, int(0.05 * SR))
    return x * env[:, None] * gain


def riser(dur, gain=0.3, f0=300, f1=5000):
    m = int(dur * SR)
    u = np.linspace(0, 1, m)
    out = S.band_sweep(noise(m), f0, f1, u, 1.6, 2048)
    tone = sine(np.linspace(110, 880, m), m) * 0.25 + sine(np.linspace(165, 1320, m), m) * 0.15
    x = (out + tone) * u ** 2.2 * gain
    x[-int(0.01 * SR):] *= np.linspace(1, 0, int(0.01 * SR))
    return x


def sweep_lp(x, t_a, t_b, pts, block=1024, order=4):
    """Low-pass x from t_a to t_b, the cutoff moving through pts [(time, Hz)] (log-linear)."""
    out = x.copy()
    tp = np.array([q[0] for q in pts])
    fp = np.log(np.array([q[1] for q in pts], dtype=float))
    i_a, i_b = int(t_a * SR), int(t_b * SR)
    for c0 in range(i_a, i_b, block):
        c1 = min(i_b, c0 + block)
        fc = min(float(np.exp(np.interp(c0 / SR, tp, fp))), SR * 0.45)
        out[c0:c1] = filt(x[max(0, c0 - 8192):c1], 'low', fc, order)[-(c1 - c0):]
    return out


def tape_stop(x, t_a, t_b):
    """The tape slows to a stop between t_a and t_b (pitch and speed fall to nothing)."""
    i0, i1 = int(round(t_a * SR)), int(round(t_b * SR))
    m = i1 - i0
    pos = i0 + np.cumsum(1 - np.arange(m) / m)
    idx = np.arange(len(x))
    for c in range(2):
        x[i0:i1, c] = np.interp(pos, idx, x[:, c])
    x[i0:i1] *= np.clip((i1 - np.arange(i0, i1)) / (0.03 * SR), 0, 1)[:, None]
    return x


# The riff and the bass go A, B, A, B; each section starts on A. Steps are sixteenths.
RIFF = {'A': [(0, 77), (3, 77), (6, 80), (8, 77), (11, 75), (14, 72)],  # F F Ab F Eb C
        'B': [(0, 73), (3, 73), (6, 77), (8, 73), (10, 72), (12, 70), (14, 72)]}  # Db Db F Db C Bb C
BASS = {'A': [(0, 29, 6), (6, 29, 4), (10, 32, 6)], 'B': [(0, 37, 6), (6, 37, 4), (10, 36, 6)]}  # F1 . Ab1 | Db2 . C2
KICK = {'A': [0, 6, 10], 'B': [0, 6, 10, 14]}
PAD = {'A': [53, 56, 60, 65], 'B': [49, 53, 56, 61]}  # F minor, D flat
LAYERS = {-7: 'cow kick clap hat b808 pad', -6: 'cow kick clap hat b808 pad',  # the cold open
          -5: 'cow pad', -4: 'cow pad kick2', -3: 'cow pad kick2 clap',
          -2: 'cow pad kick clap hat b808', -1: 'cow pad hat roll',  # no bass in the bar before the drop
          0: 'cow kick clap hat b808 pad', 1: 'cow kick clap hat b808 pad',
          2: 'cow kick clap hat b808 pad', 3: 'cow kick clap hat b808 pad',
          4: 'cow cow8 kick clap hat b808 pad', 5: 'cow cow8 kick clap hat16 b808 pad', 6: 'cow cow8 kick clap hat16 b808 pad',
          7: 'cow cow8 kick hat16 b808 roll2',
          8: 'cow cow8 kick clap hat b808 pad', 9: 'cow cow8 kick clap hat b808 pad'}
ROLL_INTO = {-2, 1, 2, 4, 6, 9}  # a hat roll at the end of these bars
CRASH = {-7: 1.0, 0: 1.0, 1: 0.8, 2: 0.8, 4: 1.0, 5: 0.9, 8: 1.0}  # on the drops and the cuts


def phrase(bar):
    s0 = -5 if bar < 0 else 0 if bar < 4 else 4 if bar < 8 else 8
    return 'AB'[(bar - s0) % 2]


def render(bars):
    """The dry instruments for these bars, and the kick times (for the pump)."""
    B = {k: track() for k in ('cow', 'cow8', 'kik', 'bas', 'snr', 'hat', 'cym', 'pad')}
    kicks, prev = [], None
    for bar in bars:
        lay, P = LAYERS[bar].split(), phrase(bar)
        end = 12 if bar == -1 else 8 if bar in (-6, 7) else 16  # a gap before the drop; the rewind; the car stops
        for s, m in RIFF[P]:
            if s < end and 'cow' in lay:
                add(B['cow'], cowbell(m, 0.9 if s in (0, 8) else 0.75), st(bar, s))
                if 'cow8' in lay:
                    add(B['cow8'], cowbell(m + 12, 0.7, 0.22), st(bar, s), 1.0, 0.3)
        ks = [0, 8] if 'kick2' in lay else [0, 6] if bar == 7 else KICK[P] if 'kick' in lay else []
        for s in ks:
            if s < end:
                add(B['kik'], kick(), st(bar, s))
                kicks.append(st(bar, s))
        if 'clap' in lay:
            for s in (4, 12):
                if s < end:
                    add(B['snr'], clap(), st(bar, s))
        if 'hat' in lay or 'hat16' in lay:
            for s in range(0, end, 1 if 'hat16' in lay else 2):
                v = (0.8 if s % 4 == 2 else 0.5) if 'hat' in lay else (0.7 if s % 2 == 0 else 0.42)
                add(B['hat'], hat(0.026, v), st(bar, s), 1.0, 0.18 if s % 4 == 2 else -0.12)
            if P == 'A' and end == 16:
                add(B['hat'], hat(0.13, 0.4), st(bar, 14), 1.0, 0.3)  # an open hat
            if bar in ROLL_INTO:
                for j in range(4):
                    add(B['hat'], hat(0.018, 0.35 + 0.15 * j), st(bar, 14 + j * 0.5), 1.0, 0.25 * (-1) ** j)
        if 'roll' in lay:  # into the drop: eighths, sixteenths, thirty-seconds; the last beat empty
            hits = [0, 2, 4, 5, 6, 7] + [8 + j * 0.5 for j in range(8)]
            for j, s in enumerate(hits):
                u = j / (len(hits) - 1)
                add(B['snr'], snare(0.3 + 0.7 * u, 1.0 + 0.5 * u), st(bar, s), 1.0, 0.2 * (-1) ** j)
        if 'roll2' in lay:  # into the stop
            hits = [0, 1, 2, 3] + [4 + j * 0.5 for j in range(8)]
            for j, s in enumerate(hits):
                u = j / (len(hits) - 1)
                add(B['snr'], snare(0.5 + 0.5 * u, 1.1 + 0.5 * u), st(bar, s), 1.0, 0.2 * (-1) ** j)
        if 'b808' in lay:
            for s, m, ln in BASS[P]:
                if s < end:
                    add(B['bas'], b808(m, min(ln, end - s) * STEP, 1.0, prev if prev not in (None, m) else None), st(bar, s))
                    prev = m
        if 'pad' in lay:
            p0 = bt(-22) if bar == -5 else st(bar, 0)  # the backstory's pad swells in under the rewind
            last = end < 16 or bar + 1 not in LAYERS or 'pad' not in LAYERS[bar + 1]
            add(B['pad'], strings(PAD[P], st(bar, end) - p0 + (0.03 if last else 0.25), 1.0,
                                  att=2.4 if bar == -5 else 0.06, rel=0.03 if last else 0.25, cut=1300), p0)
        if bar in CRASH:
            add(B['cym'], crash(2.4, CRASH[bar]), st(bar, 0))
    return B, kicks


def pumped(kicks, depth):
    """Sidechain from the kick: down by `depth` on each kick, back over about 0.3 s."""
    e = np.zeros(N)
    m = int(0.4 * SR)
    u = np.arange(m) / SR
    shape = np.exp(-u / 0.1) * np.minimum(1, u / 0.003)
    for tk in kicks:
        i = int(round(tk * SR))
        j = min(N, i + m)
        if j > i:
            e[i:j] = np.maximum(e[i:j], shape[: j - i])
    return (1 - depth * e)[:, None]


G = {'kik': 1.17, 'bas': 0.75, 'snr': 1.34, 'cow': 1.16, 'cow8': 0.5, 'hat': 1.12, 'cym': 1.0, 'pad': 0.3, 'post': 0.6}
VERB = {'cow': (1.8, 0.28, 31), 'cow8': (2.2, 0.35, 32), 'snr': (1.2, 0.22, 33), 'hat': (0.8, 0.1, 34), 'cym': (2.0, 0.2, 35), 'pad': (3.0, 0.4, 36)}
PUMP = {'cow': 0.3, 'cow8': 0.3, 'pad': 0.6, 'hat': 0.15, 'cym': 0.2}
LEVELS = {}


def mixdown(B, kicks, label):
    out, pad = track(), None
    for k, x in B.items():
        if k in PUMP:
            x = x * pumped(kicks, PUMP[k])
        if k in VERB:
            x = reverb(x, *VERB[k])
        x = x * G[k]
        if label == 'drive':  # its level in the first drop
            LEVELS[k] = -0.691 + 10 * np.log10((kw(x[int(bt(0) * SR):int(bt(16) * SR)]) ** 2).mean(0).sum() + 1e-12)
        if k == 'pad':
            pad = x
        else:
            out += x
    return out, pad


tt = np.arange(N) / SR
# 0. The cold open: the beat at full tilt for six beats; then it rewinds (rewind() below).
B0, kicks0 = render(range(-7, -5))
beat0, pad0 = mixdown(B0, kicks0, 'cold')
m0 = beat0 + pad0
i_r, nf = int(round(bt(-22) * SR)), int(0.01 * SR)
m0[i_r:i_r + nf] *= np.linspace(1, 0, nf)[:, None]
m0[i_r + nf:] = 0
# 1. From the backstory to the stop.
B1, kicks1 = render(range(-5, 8))
for at, v in ((bt(24), 0.55), (bt(26), 0.45), (bt(28), 0.6)):  # the school's other cuts
    add(B1['cym'], crash(2.0, v), at)
beat1, pad1 = mixdown(B1, kicks1, 'drive')
# Under the backstory the beat is heard as if through a wall, opening up into the drop.
beat1 = sweep_lp(beat1, bt(-20), t0, [(bt(-20), 380), (st(-4, 0), 600), (st(-2, 0), 1100), (st(-1, 0), 2000), (bt(-1), 5000), (t0, 14000)])
# ...quieter than the drop by 6 dB at first, 2 dB just before it, the pad 4 dB down until the drop;
# and it comes up out of the white over two beats.
ramp = 10 ** (np.interp(tt, [bt(-20), st(-4, 0), st(-2, 0), st(-1, 0), t0 - 0.001, t0], [-6, -5, -3, -2, -2, 0]) / 20)
u_ = np.clip((tt - bt(-20)) / (bt(-18) - bt(-20)), 0, 1)
ramp = (ramp * u_ * u_ * (3 - 2 * u_))[:, None]
m1 = beat1 * ramp + pad1 * np.where(tt < t0, 10 ** (-4 / 20), 1.0)[:, None]
m1 = tape_stop(m1, bt(13.25), bt(14))  # the head-on
m1[int(round(bt(14) * SR)):int(round(bt(16) * SR))] = 0
post = track()  # risers, reversed crashes and booms, over the gaps
add(post, air(bt(-19) - bt(-22), 1.6, 1.4), bt(-22))  # air swelling into the white, fading into the morning
for k in (-15, -10, -6):  # the backstory's cuts
    add(post, boom(1.4, 0.3), bt(k))
    add(post, rcrash(0.5, 0.35, 2500), bt(k) - 0.5)
add(post, riser(bt(0) - bt(-8), 0.22, 300, 6000), bt(-8))
add(post, rcrash(BEAT, 1.0), bt(-1))  # into the drop
add(post, boom(2.0, 0.7), bt(14))  # the head-on
add(post, riser(bt(16) - bt(14.4), 0.25, 500, 7000), bt(14.4))
add(post, rcrash(bt(16) - bt(14.6), 1.0), bt(14.6))  # into the second drop
add(post, riser(bt(30) - bt(24), 0.25, 400, 8000), bt(24))  # into the stop
m1 += reverb(post, 2.4, 0.3, 37) * G['post']
i_s, nf = int(round(bt(30) * SR)), int(0.012 * SR)  # the car stops: so does everything
m1[i_s:i_s + nf] *= np.linspace(1, 0, nf)[:, None]
m1[i_s + nf:] = 0
# 2. The title: two bars, then the last hit.
B2, kicks2 = render(range(8, 10))
beat2, pad2 = mixdown(B2, kicks2 + [bt(40)], 'title')
m2 = beat2 + pad2
m2[:int(round(bt(32) * SR))] = 0
post = track()
add(post, rcrash(0.45, 0.55), bt(32) - 0.45)  # a breath in before the title
fin = bt(40)  # the last hit: an 808 sliding down to F, the riff's F twice, a crash and a boom
add(post, kick(1.1) * G['kik'] / G['post'], fin)
add(post, b808(29, 2.3, 1.0, 36, gl=0.12, tau=0.9) * G['bas'] / G['post'], fin)
add(post, cowbell(77, 0.9, 0.6) * G['cow'] / G['post'], fin)
add(post, cowbell(89, 0.6, 0.5) * G['cow8'] / G['post'], fin, 1.0, 0.3)
add(post, crash(3.0, 1.2) * G['cym'] / G['post'], fin)
add(post, boom(2.5, 0.8), fin)
mus = m0 + m1 + m2 + reverb(post, 2.4, 0.3, 38) * G['post']
pk_m = np.abs(mus).max()
mus = np.tanh(1.3 * mus / pk_m) * pk_m / np.tanh(1.3)  # glue: round off the kick and 808 peaks

if STEMS:
    db = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
    ref = db(mus[int(bt(0) * SR):int(bt(16) * SR)])
    ref = -0.691 + 10 * np.log10((kw(mus[int(bt(0) * SR):int(bt(16) * SR)]) ** 2).mean(0).sum() + 1e-12)
    print(f'music in the first drop {ref:6.1f} LUFS (ungated); each instrument there relative to it (LU):')
    print('  ' + '  '.join(f'{k} {v - ref:5.1f}' for k, v in LEVELS.items()))

# ---------------------------------------------------------------- mix
# The beat ducks under the game's loudest moments (the gulps), up to 9 dB, in 2 ms, back in 120 ms.
def duck_under(g_):
    Bk = SR // 1000
    nb = (N + Bk - 1) // Bk
    pk = np.pad(np.abs(g_).max(1), (0, nb * Bk - N)).reshape(nb, Bk).max(1)
    env, cur = np.empty(nb), 0.0
    ra, rr = 1 - np.exp(-1 / 2.0), 1 - np.exp(-1 / 120.0)
    for j in range(nb):
        cur += (pk[j] - cur) * (ra if pk[j] > cur else rr)
        env[j] = cur
    edb = 20 * np.log10(env + 1e-9)
    red = np.clip((edb - (edb.max() - 14)) * 0.75, 0, 9)
    red = np.maximum(red, np.concatenate([red[5:], np.zeros(5)]))  # 5 ms ahead
    return np.interp(np.arange(N), np.arange(nb) * Bk + Bk / 2, 10 ** (-red / 20)), red


fade_out = np.clip((t_end - tt) / 0.7, 0, 1)
TARGET, CEIL = -12.5, 10 ** (-1.8 / 20)


RW = [(k, o) for k, (src, a, b, o) in enumerate(EDL) if src == 'rewind']


def rewind(m_, keep):
    """Over each rewind shot, the sound just before it played backwards at the picture's speed (1x
    easing up to 3.5x, so it pitches up), closing down and fading out into the white. What the music
    already plays there (the pad swelling in, the air, the morning's first beat) stays on top."""
    for k, o in RW:
        a, b = EDL[k][1], EDL[k][2]
        i0, n_ = int(round(starts[k] / FPS * SR)), int(round((b - a) / FPS * SR))
        u = np.arange(n_) / n_
        back = np.cumsum(speed(o, u))  # samples back from the start of the rewind
        src_ = i0 - back
        idx = np.arange(len(m_))
        out_ = np.stack([np.interp(src_, idx, m_[:, c]) for c in range(2)], 1)
        lp, blk = np.empty_like(out_), 512
        for c0 in range(0, n_, blk):  # the cutoff closes from 8 kHz to 600 Hz
            c1 = min(n_, c0 + blk)
            fc = float(np.exp(np.interp(c0 / n_, [0, 0.25, 1], np.log([8000, 6000, 600]))))
            lp[c0:c1] = filt(out_[max(0, c0 - 8192):c1], 'low', fc, 4)[-(c1 - c0):]
        v = np.clip((u - 0.4) / 0.6, 0, 1)
        g = np.cos(np.pi / 2 * v * v * (3 - 2 * v)) ** 2  # full for half a second, then down on a long curve
        m_[i0:i0 + n_] = lp * (0.75 * g)[:, None] + keep[i0:i0 + n_]
    return m_


def build(game_):
    d_, red_ = duck_under(game_ + 0.5 * fx)
    keep = mus * d_[:, None]
    return rewind(game_ + fx + keep, keep) * fade_out[:, None], d_, red_


mix, duck, red = build(game)
gain = 10 ** ((TARGET - lufs(mix)) / 20)
game = limit(game, 10 ** (-4 / 20) / gain)  # the gulps sit at about -4 dBFS, over the beat
mix, duck, red = build(game)
gain = 10 ** ((TARGET - lufs(mix)) / 20)
for _ in range(2):  # the limiter takes a little loudness off; put it back
    out = limit(mix * gain, CEIL)
    gain *= 10 ** ((TARGET - lufs(out)) / 20)
out = np.clip(limit(mix * gain, CEIL), -CEIL, CEIL)
if STEMS:
    db = lambda x: round(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9), 1)
    pk_ = lambda x: round(20 * np.log10(np.abs(x).max() + 1e-9), 1)
    for s0 in range(0, int(t_end) + 1):
        a, b = s0 * SR, min(N, (s0 + 1) * SR)
        gm, fm, mm = game[a:b] * gain, fx[a:b] * gain, mus[a:b] * duck[a:b, None] * gain
        lk = lambda x: round(-0.691 + 10 * np.log10((kw(x) ** 2).mean(0).sum() + 1e-12), 1)
        print(f'{s0:2d}s  game {lk(gm):6.1f} pk {pk_(gm):5.1f}  fx {lk(fm):6.1f}  music {lk(mm):6.1f} pk {pk_(mm):5.1f}'
              f'  duck {red[s0 * 1000:(s0 + 1) * 1000].max():4.1f} dB  mix {lk(out[a:b]):6.1f} LUFS pk {pk_(out[a:b])}')
    with wave.open(os.path.join(ED, 'music.wav'), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(mus * gain, -1, 1) * 32767).astype(np.int16).tobytes())
pcm = (out * 32767).astype(np.int16)
wav = os.path.join(ED, 'mix.wav')
with wave.open(wav, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print('mix', round(lufs(out), 1), 'LUFS, peak', round(20 * np.log10(np.abs(out).max()), 1), 'dBFS')

# ---------------------------------------------------------------- encode
if os.environ.get('AUDIO_ONLY'):
    sys.exit(0)
if REMUX:
    nb = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries',
                         'stream=nb_read_packets', '-of', 'csv=p=0', REMUX], capture_output=True, text=True).stdout.strip()
    if nb != str(NF):
        raise SystemExit(f'{REMUX} has {nb} frames; this cut has {NF}')
    cmd = ['ffmpeg', '-v', 'error', '-y', '-i', REMUX, '-i', wav, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
           '-c:a', 'aac', '-b:a', '256k', '-ar', str(SR), '-ac', '2', '-movflags', '+faststart', '-shortest', OUT]
else:
    cmd = ['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(ED, 'frames', '%05d.jpg'), '-i', wav,
           '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p',
           '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
           '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high', '-level:v', '4.2', '-maxrate', '30M', '-bufsize', '60M', '-r', str(FPS),
           '-c:a', 'aac', '-b:a', '256k', '-ar', str(SR), '-ac', '2', '-movflags', '+faststart', '-shortest', OUT]
subprocess.run(cmd, check=True)
print('wrote', OUT)
