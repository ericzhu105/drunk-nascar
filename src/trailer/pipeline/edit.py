# Cut the trailer: python3 -I edit.py OUT.mp4
# Picture: frames from the captured takes (1920x816, letterboxed to 1080) and the cards.
# Sound: the game's own effects for each shot (re-rendered offline per take) under a
# score synthesized here.
import os, sys, json, wave, shutil, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SP = os.environ.get('TRAILER_ROOT', os.path.expanduser('~/.cache/drunk-nascar-trailer'))
FR = os.path.join(SP, 'frames')
CARDS = os.path.join(SP, 'cards')
ED = os.path.join(SP, 'edit')
OUT = sys.argv[1]
FPS, SR = 30, 48000

# (source, first frame, end frame (exclusive), options)
EDL = [
    ('intro', 8, 80, {}),            # "Dad's having a bad day."
    ('intro', 121, 163, {}),         # "He's been drinking since breakfast."
    ('intro', 166, 236, {}),         # "And he's driving Mia and Leo to preschool anyway."
    ('intro', 252, 290, {}),         # the first swig
    ('intro', 300, 336, {'in': 1}),  # Mia: "What are you drinking?"
    ('intro', 352, 392, {'in': 1}),  # Leo: "Is that juice?"
    ('drive', 318, 360, {'in': 1}),  # Leo: "Dad, stop! Drunk driving isn't safe!"
    ('drive', 384, 444, {}),         # the drone, the fact card, "every 44 minutes"
    ('drive', 780, 842, {}),         # SHOT #5 - VODKA, over the limit
    ('chase_ext', 64, 98, {}),       # the pass-by, lights on his tail
    ('chase_int', 96, 140, {'in': 1}),   # Leo: "Are those police?"
    ('chase_ext', 112, 170, {}),     # from the cruiser; he clips the kerb
    ('chase_int', 222, 258, {'in': 1}),  # Leo: "I want to go home."
    ('chase_ext', 240, 272, {}),     # the unit pulls in, red light on the street
    ('chase_ext', 356, 396, {}),     # he gets out: "Don't leave us in here!"
    ('chase_ext', 440, 503, {}),     # the standoff, wide
    ('chase_int', 528, 566, {'in': 1}),  # the kids under the lights
    ('chase_ext', 548, 596, {}),     # over his shoulder, gun up
    ('black', 0, 15, {}),
    ('crash_ext', 40, 118, {'g': 1.25}),  # 72 mph into the signal pole
    ('black', 0, 9, {}),
    ('card:end', 1, 94, {}),
    ('card:logo', 1, 141, {}),
]

# ---------------------------------------------------------------- picture
if os.path.isdir(ED):
    shutil.rmtree(ED)
os.makedirs(os.path.join(ED, 'frames'))
black = os.path.join(ED, 'black.jpg')
Image.new('RGB', (1920, 816), (0, 0, 0)).save(black, quality=95)
n = 0
starts = []
for src, a, b, o in EDL:
    starts.append(n)
    for f in range(a, b):
        if src == 'black':
            p = black
        elif src.startswith('card:'):
            p = os.path.join(CARDS, src[5:], f'{f:05d}.jpg')
        else:
            p = os.path.join(FR, src, f'{f:05d}.jpg')
        if not os.path.exists(p):
            raise SystemExit('missing ' + p)
        n += 1
        os.symlink(p, os.path.join(ED, 'frames', f'{n:05d}.jpg'))
NF = n
N = int(round(NF / FPS * SR))
T = lambda k: starts[k] / FPS  # output time where EDL entry k starts
print('frames', NF, 'seconds', round(NF / FPS, 3))

# ---------------------------------------------------------------- helpers
def sos(kind, f, order=2):
    return butter(order, f, kind, fs=SR, output='sos')


def filt(x, kind, f, order=2):
    return sosfilt(sos(kind, f, order), x, axis=0)


def st(x, pan=0.0):
    if x.ndim == 2:
        return x
    return np.stack([x * min(1, 1 - pan), x * min(1, 1 + pan)], 1)


def read_wav(p):
    with wave.open(p) as w:
        assert w.getframerate() == SR
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, 2) / 32768.0


def ph(f, n):
    return np.cumsum(np.broadcast_to(np.asarray(f, dtype=float), (n,)) / SR)


def sine(f, n):
    return np.sin(2 * np.pi * ph(f, n))


def saw(f, n, off=0.0):
    p = ph(f, n) + off
    return 2 * (p % 1.0) - 1


rng = np.random.default_rng(7)


def noise(n):
    return rng.standard_normal(n)


def env_exp(n, tau, att=0.004):
    t = np.arange(n) / SR
    return np.minimum(1, t / att) * np.exp(-t / tau)


def fade(x, a=0.005, b=0.005):
    x = x.copy()
    na, nb = int(a * SR), int(b * SR)
    if na:
        x[:na] *= np.linspace(0, 1, na)[:, None] if x.ndim == 2 else np.linspace(0, 1, na)
    if nb:
        x[-nb:] *= np.linspace(1, 0, nb)[:, None] if x.ndim == 2 else np.linspace(1, 0, nb)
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
    sig = st(sig, pan)
    i = int(round(at * SR))
    if i < 0:
        sig, i = sig[-i:], 0
    j = min(N, i + len(sig))
    if j > i:
        buf[i:j] += sig[: j - i] * gain


mtof = lambda m: 440.0 * 2 ** ((m - 69) / 12)

# ---------------------------------------------------------------- game sound
sfx = track()
cache = {}
for k, (src, a, b, o) in enumerate(EDL):
    if src == 'black' or src.startswith('card:'):
        continue
    if src not in cache:
        cache[src] = read_wav(os.path.join(FR, src, 'sfx.wav'))
    w = cache[src]
    i0, i1 = int(round((a - 1) / FPS * SR)), int(round((b - 1) / FPS * SR))
    seg = w[i0:i1].copy()
    if len(seg) < i1 - i0:
        seg = np.vstack([seg, np.zeros((i1 - i0 - len(seg), 2))])
    g = {'intro': 5.0, 'drive': 2.8, 'chase_ext': 3.2, 'chase_int': 3.2, 'crash_ext': 2.2}[src] * o.get('g', 1.0)
    if o.get('in'):  # inside the car with the kids: muffled
        seg = filt(seg, 'low', 1400) * 1.2
    add(sfx, fade(seg, 0.008, 0.008), T(k), g)

# ---------------------------------------------------------------- score
mus = track()
BEAT = 0.7
t_drink, t_chase = T(6), T(9)
t_stand, t_gun, t_black, t_crash = T(14), T(17), T(18), T(19)
t_hit = t_crash + (2.417 - (40 - 1) / FPS)
t_endcard, t_logo, t_end = T(21), T(22), NF / FPS
print('cues', [round(v, 2) for v in (t_drink, t_chase, t_stand, t_gun, t_black, t_crash, t_hit, t_endcard, t_logo, t_end)])


def musicbox(m, at, gain, detune=0.0, decay=1.3):
    f = mtof(m) * 2 ** (detune / 1200)
    n = int(2.6 * SR)
    wob = 1 + 0.003 * np.sin(2 * np.pi * 5.1 * np.arange(n) / SR) * (abs(detune) / 30)
    x = sine(f * wob, n) + 0.35 * sine(2 * f * wob, n) * env_exp(n, decay * 0.5) + 0.12 * sine(3.01 * f, n) * env_exp(n, 0.25) + 0.06 * sine(4.23 * f, n) * env_exp(n, 0.08)
    return x * env_exp(n, decay, 0.003) * gain


# A. The lullaby: a music box in A minor that drifts out of tune as he drinks.
lull = track()
phrase = [69, 72, 76, 74, 72, 71, 69, None, 64, 67, 71, 69, 67, 65, 64, None]
for i, m in enumerate(phrase + phrase[:6]):
    at = BEAT * (1 + i)
    if m is None or at > t_chase - 0.4:
        continue
    det = 34 * (at / t_chase) ** 1.6 * (1 if i % 2 else -1)
    add(lull, musicbox(m, at, 0.20, det), at, pan=0.25 if i % 2 else -0.25)
    if i % 4 == 0:
        add(lull, musicbox(m - 24, at, 0.10, det * 0.5, 2.2), at)
# Pad under it: Am, a slow seasick wobble that grows.
n = int(t_chase * SR) + SR
tt = np.arange(n) / SR
wob = 1 + (0.002 + 0.006 * (tt / t_chase)) * np.sin(2 * np.pi * 0.23 * tt)
pad = sum(saw(mtof(m) * wob * (1 + d), n, o) for m in (45, 52, 60, 64) for d, o in ((-0.0025, 0.0), (0.0025, 0.37)))
pad = filt(pad, 'low', 750) * np.minimum(1, tt / 3.0) * np.minimum(1, np.maximum(0, (t_chase + 0.6 - tt) / 1.0))
add(lull, pad * 0.022, 0)
mus += reverb(lull, 2.8, 0.38, 11) * 0.8

# B. The drinking: a clock ticking and a heartbeat, then a swell into the chase.
tick = track()
k = 0
at = t_drink
while at < t_chase - 0.05:
    m = int(0.05 * SR)
    clk = filt(noise(m), 'band', [1500, 5000]) * env_exp(m, 0.007, 0.0005) * 0.5 + sine(2100 if k % 2 else 1700, m) * env_exp(m, 0.012, 0.0005) * 0.25
    add(tick, clk, at, 0.55, pan=-0.3 if k % 2 else 0.3)
    k += 1
    at += BEAT / 2


def heartbeat(at, gain=1.0):
    m = int(0.35 * SR)
    f = 58 * np.exp(-np.arange(m) / SR / 0.25) + 38
    th = sine(f, m) * env_exp(m, 0.09, 0.006)
    add(tick, th * gain, at)
    add(tick, th * gain * 0.6, at + 0.27)


at = t_drink
while at < t_chase - 0.3:
    heartbeat(at, 0.55)
    at += BEAT * 1.2
mus += reverb(tick, 1.2, 0.2, 5)


def riser(t0, t1, gain=0.3, f0=300, f1=5000):
    m = int((t1 - t0) * SR)
    u = np.linspace(0, 1, m)
    x = noise(m)
    out = np.zeros(m)
    for c0 in range(0, m, 2048):  # stepped band-pass sweep
        c1 = min(m, c0 + 2048)
        fc = f0 * (f1 / f0) ** u[c0]
        out[c0:c1] = sosfilt(sos('band', [fc / 1.6, min(fc * 1.6, SR / 2 - 100)]), x[max(0, c0 - 4096):c1])[-(c1 - c0):]
    tone = sine(np.linspace(110, 880, m), m) * 0.25 + sine(np.linspace(165, 1320, m), m) * 0.15
    return (out + tone) * u ** 2.2 * gain


add(mus, riser(t_chase - 1.8, t_chase, 0.16), t_chase - 1.8)


# C. Chase: braams, drums on a 0.35 s beat, a bass pulse.
def braam(dur=3.2, gain=0.5, root=33):
    m = int(dur * SR)
    tt = np.arange(m) / SR
    x = sum(saw(mtof(root + iv) * (1 + d), m, o) for iv in (0, 7, 12, 15) for d, o in ((-0.004, 0.1), (0.0035, 0.6)))
    out = np.zeros(m)
    for c0 in range(0, m, 1024):  # filter opens in 0.35 s then closes slowly
        c1 = min(m, c0 + 1024)
        tc = tt[c0]
        fc = 150 + 2600 * min(1, tc / 0.35) * np.exp(-max(0, tc - 0.35) / 0.9)
        out[c0:c1] = sosfilt(sos('low', fc), x[max(0, c0 - 4096):c1])[-(c1 - c0):]
    e = np.minimum(1, tt / 0.03) * np.exp(-tt / (dur * 0.42))
    sub = sine(mtof(root - 12), m) * np.exp(-tt / 1.6) * 0.8
    return st((out * 0.12 + sub) * e * gain)


hits = track()
for at in (t_chase, t_stand, t_gun):
    add(hits, braam(3.0, 0.42), at)
mus += reverb(hits, 3.2, 0.35, 21)

drums = track()
S16 = 0.35 / 4


def kick(g=1.0):
    m = int(0.5 * SR)
    f = 150 * np.exp(-np.arange(m) / SR / 0.035) + 45
    return sine(f, m) * env_exp(m, 0.16, 0.002) * g


def tom(g=1.0, base=70):
    m = int(0.7 * SR)
    f = base * 1.7 * np.exp(-np.arange(m) / SR / 0.06) + base
    return (sine(f, m) * env_exp(m, 0.22, 0.002) + filt(noise(m), 'low', 900) * env_exp(m, 0.03, 0.001) * 0.4) * g


def hat(g=1.0, open_=False):
    m = int((0.25 if open_ else 0.06) * SR)
    return filt(noise(m), 'high', 7000) * env_exp(m, 0.08 if open_ else 0.015, 0.001) * g


def clap(g=1.0):
    m = int(0.3 * SR)
    x = filt(noise(m), 'band', [900, 3500]) * (env_exp(m, 0.012, 0.001) + 0.6 * np.roll(env_exp(m, 0.012, 0.001), int(0.011 * SR)) + 0.8 * np.roll(env_exp(m, 0.09, 0.001), int(0.022 * SR)))
    return x * g


def bar(t0, full=True, g=1.0):
    for i in range(16):
        at = t0 + i * S16
        if i in (0, 8):
            add(drums, kick(0.9 * g), at)
        if i in (0, 6, 10) and full:
            add(drums, tom(0.5 * g, 62 if i else 55), at, pan=-0.2 if i == 6 else 0.2)
        if i in (4, 12):
            add(drums, clap(0.32 * g), at, pan=0.1)
        if full and i % 2 == 0:
            add(drums, hat(0.10 * g * (1.3 if i % 4 == 2 else 0.8)), at, pan=0.35)
        if full and i == 14:
            add(drums, hat(0.12 * g, True), at, pan=0.35)


at, j = t_chase, 0
while at < t_stand - 0.01:
    bar(at, True, 0.85 + 0.15 * min(1, j / 4))
    at += 16 * S16
    j += 1
# Standoff: the pulse slows to the heartbeat, toms only; then everything at the gun.
at = t_stand
while at < t_gun - 0.05:
    add(drums, tom(0.55, 50), at)
    add(drums, kick(0.6), at)
    at += BEAT
at = t_gun
while at < t_black - 0.01:
    bar(at, True, 1.1)
    at += 16 * S16
dr = reverb(drums, 1.1, 0.15, 9)
dr[int(t_black * SR):] = 0
mus += dr * 0.75
# Bass pulse under the chase (ducked on the kick).
n0, n1 = int(t_chase * SR), int(t_black * SR)
m = n1 - n0
tt = np.arange(m) / SR
duck = 1 - 0.8 * np.exp(-((tt % 0.7) / 0.09))
bass = filt(saw(mtof(33), m) + saw(mtof(33) * 1.004, m, 0.3), 'low', 220) * duck * 0.07
bass *= np.where((tt + t_chase >= t_stand) & (tt + t_chase < t_gun), 0.5, 1.0)
mus[n0:n1] += st(bass)
add(mus, riser(t_gun - 0.2, t_black, 0.22, 400, 7000), t_gun - 0.2)
# Smash to black: nothing but one heartbeat.
mus[int(t_black * SR):int((t_black + 0.08) * SR)] *= np.linspace(1, 0, int(0.08 * SR))[:, None]
mus[int((t_black + 0.08) * SR):int(t_crash * SR)] = 0
hb = track()
tick = hb
heartbeat(t_black + 0.12, 0.9)
mus += hb

# D. The crash: a swell into the hit, a sub drop, then the ring in the ears.
crash = track()
m = int((t_hit - t_crash) * SR)
u = np.linspace(0, 1, m)
swell = filt(noise(m), 'high', 2500) * u ** 3 * 0.18 + sine(np.linspace(55, 110, m), m) * u ** 2 * 0.15
add(crash, st(swell), t_crash)
m = int(3.5 * SR)
tt = np.arange(m) / SR
drop = sine(72 * np.exp(-tt / 0.5) + 26, m) * np.exp(-tt / 1.2) * 0.85
burst = filt(noise(m), 'low', 4000) * np.exp(-tt / 0.35) * 0.45
add(crash, drop + burst, t_hit)
m = int(5.5 * SR)
tt = np.arange(m) / SR
ring = sine(3450, m) * np.minimum(1, tt / 0.15) * np.exp(-tt / 2.2) * 0.035
add(crash, ring, t_hit + 0.08, pan=0.1)
mus += reverb(crash, 2.8, 0.3, 31)

# E. The end line: a low pad and the lullaby's first notes, slow and out of tune.
endp = track()
m = int((t_logo - t_hit) * SR) + SR
tt = np.arange(m) / SR
dark = filt(sum(saw(mtof(mm) * (1 + d), m, o) for mm in (33, 40, 45) for d, o in ((-0.003, 0), (0.003, 0.5))), 'low', 400)
dark *= np.minimum(1, tt / 2.0) * np.minimum(1, np.maximum(0, (t_logo + 0.3 - t_hit - tt) / 0.8)) * 0.03
add(endp, dark, t_hit + 0.4)
for i, mm in enumerate((69, 72, 76)):
    add(endp, musicbox(mm, 0, 0.16, (-38, 31, -45)[i], 1.8), t_endcard + 0.35 + i * 0.85)
# F. The title: a last braam out of a reversed swell.
m = int(1.0 * SR)
u = np.linspace(0, 1, m)
add(endp, st(filt(noise(m), 'band', [1500, 9000]) * u ** 4 * 0.2), t_logo - 1.0)
add(endp, braam(4.4, 0.55), t_logo)
add(endp, musicbox(57, 0, 0.12, -20, 3.0), t_logo + 0.02)
mus += reverb(endp, 3.4, 0.35, 41)

# ---------------------------------------------------------------- mix
tt = np.arange(N) / SR
fade_out = np.clip((t_end - tt) / 0.9, 0, 1)
mix = sfx * 0.9 + mus * 1.0
mix *= fade_out[:, None]
rms = np.sqrt((mix[: int(t_logo * SR)] ** 2).mean())
gain = 10 ** (-17 / 20) / rms
mix *= gain
if os.environ.get('STEMS'):
    db = lambda x: round(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9), 1)
    for s0 in range(0, int(t_end)):
        a, b = s0 * SR, (s0 + 1) * SR
        print(f'{s0:2d}s  sfx {db(sfx[a:b] * 0.9 * gain):6.1f}  music {db(mus[a:b] * gain):6.1f}  peak {round(20 * np.log10(np.abs(mix[a:b]).max() + 1e-9), 1)}')
mix = np.tanh(mix * 1.15) / np.tanh(1.15)  # soft ceiling
pk = np.abs(mix).max()
if pk > 0.89:
    mix *= 0.89 / pk
pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
wav = os.path.join(ED, 'mix.wav')
with wave.open(wav, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print('mix rms', round(20 * np.log10(np.sqrt((mix ** 2).mean()) + 1e-9), 1), 'dBFS, peak', round(20 * np.log10(np.abs(mix).max()), 1), 'dBFS')

# ---------------------------------------------------------------- encode
cmd = ['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(ED, 'frames', '%05d.jpg'), '-i', wav,
       '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,pad=1920:1080:0:132:black,fade=t=in:st=0:d=0.5,format=yuv420p',
       '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
       '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-profile:v', 'high', '-tune', 'film', '-r', str(FPS),
       '-c:a', 'aac', '-b:a', '256k', '-ar', str(SR), '-movflags', '+faststart', '-shortest', OUT]
subprocess.run(cmd, check=True)
print('wrote', OUT)
