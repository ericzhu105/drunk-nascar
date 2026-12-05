# Cut the trailer, v3 with the film score: python3 -I edit4.py OUT.mp4
# The same cut as edit3.py (cut_v3.py); only the music is new. Sound: the game's own effects up
# front (re-rendered offline per take with the drink muffle open, peak-limited), sound design on
# top (sfxlib.py) and a score under it: felt piano, strings, a heartbeat, toms. All synthesized.
# REMUX=an earlier render of this cut keeps its picture and replaces only the sound (a minute,
# not four).
import os, sys, wave, shutil, subprocess
import numpy as np
from scipy.signal import fftconvolve
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sfxlib as S
from sfxlib import filt, sos, stereo, noise

SP = os.environ.get('TRAILER_ROOT', os.path.expanduser('~/.cache/drunk-nascar-trailer'))
FR = os.path.join(SP, 'v2', 'frames')
CARDS = os.path.join(SP, 'v2', 'cards')
ED = os.path.join(SP, 'v2', 'edit')
OUT = sys.argv[1]
REMUX = os.environ.get('REMUX')
FPS, SR = 60, S.SR
W, H = 1920, 1080

# (source, first frame, end frame (exclusive), options). Options:
#   g: game-sound gain; in: inside with the kids (duller); wh: whoosh into this cut;
#   cue: name this shot's start time; marks: [(name, frame)] name moments inside it;
#   ev: [(frame, sound, gain, pan)] placed in the shot;
#   zoom: ((cx, cy, w) at the start, (cx, cy, w) at the end): a digital push-in (px);
#   fin / fout: dip in from / out to black over that many frames (the game sound follows).
#   The mark 'headon' (if any) cuts the score out for a second at that moment.
from cut_v3 import EDL, GAME_GAIN

# ---------------------------------------------------------------- picture
if os.path.isdir(ED):
    shutil.rmtree(ED)
os.makedirs(os.path.join(ED, 'frames'))
black = os.path.join(ED, 'black.jpg')
blackim = Image.new('RGB', (W, H), (0, 0, 0))
blackim.save(black, quality=95)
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
        if REMUX:  # the picture comes from the earlier render
            continue
        dst = os.path.join(ED, 'frames', f'{n:05d}.jpg')
        dark = 0.0
        if o.get('fin') and f - a < o['fin']:
            dark = 1 - (f - a + 1) / (o['fin'] + 1)
        if o.get('fout') and b - f <= o['fout']:
            dark = max(dark, 1 - (b - f) / (o['fout'] + 1))
        if o.get('zoom') or dark > 0:
            im = Image.open(p).convert('RGB')
            if o.get('zoom'):
                (x0, y0, w0), (x1, y1, w1) = o['zoom']
                u = (f - a) / max(1, b - a - 1)
                u = u * u * (3 - 2 * u)
                cx, cy, cw = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, w0 + (w1 - w0) * u
                ch = cw * H / W
                im = im.crop((round(cx - cw / 2), round(cy - ch / 2), round(cx + cw / 2), round(cy + ch / 2))).resize((W, H), Image.LANCZOS)
            if dark > 0:
                im = Image.blend(im, blackim, dark)
            im.save(dst, quality=94)
        else:
            os.symlink(p, dst)
NF = n
N = int(round(NF / FPS * SR))
T = {}
for k, (src, a, b, o) in enumerate(EDL):
    if o.get('cue'):
        T[o['cue']] = starts[k] / FPS
    for name, f in o.get('marks', []):  # a named moment inside the shot
        T[name] = (starts[k] + f - a) / FPS
t_end = NF / FPS
print('frames', NF, 'seconds', round(t_end, 3))
print('cues', {k: round(v, 2) for k, v in T.items()})


# ---------------------------------------------------------------- helpers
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


def env_exp(n, tau, att=0.004):
    t = np.arange(n) / SR
    return np.minimum(1, t / att) * np.exp(-t / tau)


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

# ---------------------------------------------------------------- game sound
game = track()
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
    g = GAME_GAIN.get(src, 3.0) * o.get('g', 1.0)
    if o.get('in'):
        seg = filt(seg, 'low', 2200) * 1.15
    add(game, fade(seg, max(0.006, o.get('fin', 0) / FPS), max(0.006, o.get('fout', 0) / FPS)), starts[k] / FPS, g)

# ---------------------------------------------------------------- sound design
fx = track()
for k, (src, a, b, o) in enumerate(EDL):
    t0 = starts[k] / FPS
    if o.get('wh'):
        w_ = S.whoosh(0.5, 0.62, pan=(-0.6, 0.6) if k % 2 else (0.6, -0.6))
        add(fx, w_, t0 - 0.5 * 0.62, o['wh'])
    for f, kind, gain, pan in o.get('ev', []):
        at = t0 + (f - a) / FPS
        sig = {'hit': lambda: S.hit(), 'hitlo': lambda: S.hit(38, 3.2, 0.5), 'glass': S.glass, 'crunch': S.crunch,
               'horn': lambda: S.horn(0.6, bend=0.07), 'horn2': lambda: S.horn(0.35, (392, 494)), 'yelp': S.yelp,
               'screech': S.screech, 'blip': S.blip, 'whoosh': lambda: S.whoosh(0.45)}[kind]()
        add(fx, sig, at, gain, pan)
fx = reverb(fx, 1.4, 0.18, 77)

# ---------------------------------------------------------------- score
# A film score, not a beat, in A minor. The backstory: the theme on a felt piano over broken
# chords, strings coming in under it. The drive: a heartbeat that quickens, a reversed chord
# swelling into every bottle and a low note on it, the piano further out of tune with each shot.
# The head-on: the music cuts out and an ear rings. The school: strings a semitone higher at every
# cut over a cello ostinato and toms; everything stops when the car does. The title: a low boom
# and the theme once more, in tune.
mus = track()
t_run, t_school, t_black, t_logo = T['run'], T['school'], T['black'], T['logo']
t_head, t_stop = T['headon'], T['stop']
cuts = [s / FPS for s in starts]
a1 = [c for c in cuts if 0 < c < t_run]  # the opening's cuts: the car, the swig, the kids
shots = [c for c in cuts if t_run < c < t_school]  # the drive's cuts, each on a bottle
a3 = [c for c in cuts if t_school <= c < t_stop]  # the school's cuts
Q = 60 / 72  # a beat of the theme
R = np.random.default_rng(5)


def piano(m, vel=0.5, dur=4.0, cents=0.0, wob=0.0):
    """A felt piano note: stretched partials, two or three strings a cent apart, a quick then a
    slow decay, a soft hammer, darker when played softly. wob: the pitch drifts (cents)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f0 = mtof(m) * 2 ** (cents / 1200)
    drift = 2 ** (wob * np.sin(2 * np.pi * R.uniform(0.35, 0.7) * t + R.uniform(0, 6.3)) / 1200) if wob else None
    B = 0.0003 * 2 ** ((m - 60) / 18)
    ns = 3 if m >= 52 else 2
    x = np.zeros(n)
    for k in range(1, 16):
        fk = k * f0 * np.sqrt(1 + B * k * k)
        if fk > 7000:
            break
        a = vel ** (0.5 + 0.1 * k) / k ** 1.3
        slow = (1.2 + 5.0 * 2 ** (-(m - 40) / 24)) / (1 + 0.45 * (k - 1))
        env = 0.55 * np.exp(-t / (slow * 0.16)) + 0.45 * np.exp(-t / slow)
        for s in range(ns):
            fr = fk * 2 ** ((s - (ns - 1) / 2) * 1.1 / 1200)
            ph = np.cumsum(fr * drift) / SR if wob else fr * t
            x += a * env * np.sin(2 * np.pi * ph + R.uniform(0, 6.3))
    x /= ns
    h = int(0.025 * SR)
    x[:h] += filt(noise(h), 'low', 700 + 1200 * vel) * np.exp(-t[:h] / 0.005) * 0.04 * vel
    x = filt(x, 'low', 1600 + 4600 * vel) * np.minimum(1, t / 0.003)
    r = int(0.3 * SR)
    x[-r:] *= np.linspace(1, 0, r)
    return x


def strings(notes, dur, gain=1.0, att=0.8, rel=1.0, cut=2900):
    """A string section from detuned saws, each voice with its own vibrato; two takes, left and right."""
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


def heart(g=1.0):
    """Lub-dub: two low thumps, with a knock so it carries on small speakers."""
    n = int(0.6 * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for t0, a, f in ((0.0, 1.0, 50), (0.2, 0.7, 56)):
        u = np.clip(t - t0, 0, None)
        body = np.sin(2 * np.pi * (f * u + 0.8 * (1 - np.exp(-u / 0.02)))) * np.exp(-u / 0.09) * np.minimum(1, u / 0.004)
        knock = filt(noise(n), 'band', [70, 260]) * np.exp(-u / 0.025) * 0.5
        x += (t >= t0) * a * (body + knock)
    return filt(x, 'low', 400) * g


def spicc(m, g=1.0):
    """A short bowed cello note."""
    n = int(0.2 * SR)
    t = np.arange(n) / SR
    x = sum(saw(mtof(m) * 2 ** (d / 1200), n, o) for d, o in ((-7, 0.13), (0, 0.51), (6, 0.77)))
    return filt(x, 'low', 1500 + 600 * g) * np.minimum(1, t / 0.006) * np.exp(-t / 0.06) * g / 3


def tom(g=1.0, base=55):
    m = int(0.9 * SR)
    f = base * 1.7 * np.exp(-np.arange(m) / SR / 0.06) + base
    return (sine(f, m) * env_exp(m, 0.3, 0.002) + filt(noise(m), 'low', 900) * env_exp(m, 0.03, 0.001) * 0.4) * g


def boom(dur=3.0, g=1.0):
    """A low hit that falls away."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * S.osc(32 + 70 * np.exp(-t / 0.06), n)) * np.exp(-t / 0.9) * np.minimum(1, t / 0.003) * g


def swell(notes, dur=0.9):
    """A piano chord played backwards: it rises into the cut."""
    x = sum(piano(m, 0.55, dur + 0.4) for m in notes)[: int(dur * SR)][::-1]
    return x * np.linspace(0, 1, len(x)) ** 2


def braam(dur=3.2, gain=0.5, root=33):
    m = int(dur * SR)
    tt = np.arange(m) / SR
    x = sum(saw(mtof(root + iv) * (1 + d), m, o) for iv in (0, 7, 12, 15) for d, o in ((-0.004, 0.1), (0.0035, 0.6)))
    out = np.zeros(m)
    for c0 in range(0, m, 1024):
        c1 = min(m, c0 + 1024)
        tc = tt[c0]
        fc = 150 + 2600 * min(1, tc / 0.35) * np.exp(-max(0, tc - 0.35) / 0.9)
        out[c0:c1] = filt(x[max(0, c0 - 4096):c1], 'low', fc)[-(c1 - c0):]
    e = np.minimum(1, tt / 0.03) * np.exp(-tt / (dur * 0.42))
    sub = sine(mtof(root - 12), m) * np.exp(-tt / 1.6) * 0.8
    return stereo((out * 0.12 + sub) * e * gain)


def riser(t0, t1, gain=0.3, f0=300, f1=5000):
    m = int((t1 - t0) * SR)
    u = np.linspace(0, 1, m)
    out = S.band_sweep(noise(m), f0, f1, u, 1.6, 2048)
    tone = sine(np.linspace(110, 880, m), m) * 0.25 + sine(np.linspace(165, 1320, m), m) * 0.15
    return (out + tone) * u ** 2.2 * gain


def drunk(at):
    """How far out of tune the piano is (spread, drift; cents): true until the swig in the
    opening, a little off after it, then worse with every shot of the drive."""
    if at < a1[1] or at >= t_logo:
        return 0.0, 0.0
    if at < t_run:
        return 3.0, 4.0
    u = min(1.0, (at - t_run) / (t_head - t_run))
    return 4 + 14 * u, 5 + 20 * u


MIX_PNO, MIX_STR, MIX_SWL, MIX_HB, MIX_PERC, MIX_RING = 1.0, 1.0, 1.0, 1.0, 1.5, 0.032  # bus levels
MUS_LEVEL = 0.25
pno, strs, swl, hb, perc, hits = track(), track(), track(), track(), track(), track()


def play(m, at, vel, dur=4.0):
    sd, wob = drunk(at)
    add(pno, piano(m, vel, dur, R.normal(0, sd) if sd else 0.0, wob), at, 1.0, float(np.clip((m - 60) / 40, -0.5, 0.5)))


def beats(buf, t0, t1, bpm0, bpm1, g0, g1):
    at = t0
    while at < t1 - 0.05:
        u = (at - t0) / (t1 - t0)
        add(buf, heart(g0 + (g1 - g0) * u), at)
        at += 60 / (bpm0 + (bpm1 - bpm0) * u)


AM = (45, [45, 52, 57, 60], [52, 57, 60])  # (bass, the strings' chord, the broken chord)
FM = (41, [41, 48, 57, 60], [48, 53, 57])
DM = (38, [38, 50, 53, 57], [45, 50, 53])
EM = (40, [40, 47, 56, 59], [47, 52, 56])

# A. The backstory: the theme over broken chords, the chords changing on the cuts.
act1 = [(0.4, AM, [(0, 76), (1.5, 72), (2.5, 71)]), (a1[0], FM, [(0, 72), (1.5, 69), (2.5, 67)]),
        (a1[1], DM, [(0, 69), (1, 65)]), (a1[2], EM, [(0, 68), (1.5, 71), (2.5, 74)])]
for k, (at, (bass, pad, arp), mel) in enumerate(act1):
    end = act1[k + 1][0] if k + 1 < len(act1) else t_run
    play(bass - 12, at, 0.32, 5.0)
    play(bass, at, 0.38, 5.0)
    for j, m in enumerate(arp):
        play(m, at + (j + 1) * Q / 2, 0.3)
    for b, m in mel:
        play(m, at + b * Q, 0.5)
    add(strs, strings(pad, end - at + 1.0, 0.35 + 0.1 * k, att=1.4 if k == 0 else 0.6), at)

# B. The drive: on every bottle a chord swells in backwards and lands on a low note; the theme
# goes on, further out of tune; the heartbeat quickens. The E chord is cut by the head-on.
act2 = [(t_run, AM, [(0, 76), (1, 72), (2, 71)]), (shots[0], FM, [(0, 72), (1, 69)]),
        (shots[1], DM, [(0, 69), (1, 65)]), (shots[2], EM, [(0, 68), (1, 71), (2, 74)]),
        (shots[3], AM, [(0, 69), (1, 72)])]
for k, (at, (bass, pad, arp), mel) in enumerate(act2):
    crash = at < t_head < (act2[k + 1][0] if k + 1 < len(act2) else t_school)
    end = t_head if crash else (act2[k + 1][0] if k + 1 < len(act2) else t_school)
    play(bass - 12, at, 0.6, 5.0)
    play(bass, at, 0.6, 5.0)
    for b, m in mel:
        play(m, at + b * Q, 0.5)
    add(swl, swell([bass] + arp), at - 0.9)
    add(strs, strings(pad, end - at + (0.05 if crash else 0.8), 0.7 + 0.06 * k, att=0.3, rel=0.05 if crash else 0.8), at)
beats(hb, t_run, t_head, 66, 100, 1.1, 1.7)

# C. The school: a cello ostinato in sixteenths, the strings a semitone higher at every cut,
# toms on the cuts and a roll into the stop, a braam and a riser.
pat = [0, 0, 12, 0, 0, 0, 3, 0, 0, 0, 7, 0, 0, 0, 3, 0]
at, i = t_school, 0
while at < t_stop:
    k = max(j for j in range(len(a3)) if a3[j] <= at + 1e-6)
    add(perc, spicc(45 + k + pat[i % 16], 0.45 + 0.55 * (at - t_school) / (t_stop - t_school)), at, 1.0, -0.2)
    at += 60 / 120 / 4
    i += 1
for k, c in enumerate(a3):
    b = 45 + k
    end = a3[k + 1] if k + 1 < len(a3) else t_stop
    add(strs, strings([b + 12, b + 24, b + 27, b + 31], end - c + 0.4, 0.66 + 0.16 * k, att=0.12, rel=0.3, cut=3200), c)
    add(perc, tom(1.0, 52), c)
for j in range(8):
    add(perc, tom(0.4 + 0.08 * j, 60), t_stop - 0.75 + j * 0.75 / 8, 1.0, 0.15 * (-1) ** j)
beats(hb, t_school, t_stop, 118, 150, 0.75, 1.0)
add(hits, braam(3.0, 0.32), t_school)
add(hits, riser(t_school + 0.5, t_stop, 0.18, 400, 6000), t_school + 0.5)

mus += reverb(filt(pno, 'high', 40), 2.8, 0.36, 11) * MIX_PNO  # no rumble under the low notes
mus += reverb(filt(strs, 'high', 40), 3.0, 0.3, 12) * MIX_STR
mus += reverb(swl, 2.0, 0.3, 13) * MIX_SWL
mus += reverb(hb, 0.9, 0.12, 14) * MIX_HB
mus += reverb(perc, 1.4, 0.2, 9) * MIX_PERC
mus += reverb(hits, 3.0, 0.32, 21)

# The head-on: the music cuts out; an ear rings; the heartbeat comes back on its own.
tt = np.arange(N) / SR
mus *= np.clip(np.clip((t_head - tt) / 0.01, 0, 1) + np.clip((tt - t_head - 0.85) / 0.25, 0, 1), 0, 1)[:, None]
post = track()
nr = int(2.6 * SR)
tr = np.arange(nr) / SR
add(post, (np.sin(2 * np.pi * 3600 * tr) + 0.6 * np.sin(2 * np.pi * 3611 * tr)) * np.minimum(1, tr / 0.01) * np.exp(-tr / 0.8) * MIX_RING, t_head + 0.05)
beats(post, t_head + 0.9, t_school, 80, 90, 2.0 * MIX_HB, 1.4 * MIX_HB)
mus += reverb(post, 1.0, 0.15, 15)

# The car stops: so does the music.
i0, nf = int(round((t_stop + 0.02) * SR)), int(0.04 * SR)
mus[i0:i0 + nf] *= np.linspace(1, 0, nf)[:, None]
mus[i0 + nf:] = 0

# D. The title: a low boom under an A minor chord, then the theme's E, C, A, in tune.
endp = track()
add(endp, boom(3.0, 0.9), t_logo)
for m, v in ((33, 0.5), (45, 0.45), (52, 0.35), (57, 0.32), (60, 0.3)):
    add(endp, piano(m, v, 4.0), t_logo + 0.02, MIX_PNO, float(np.clip((m - 60) / 40, -0.5, 0.5)))
for j, m in enumerate((76, 72, 69)):
    add(endp, piano(m, 0.45, 3.2), t_logo + 0.75 + j * 0.75, MIX_PNO, 0.15)
add(endp, strings([57, 60, 64, 69], 3.7, 0.45 * MIX_STR, att=1.2), t_logo)
mus += reverb(endp, 3.2, 0.36, 41) * 1.5
mus *= MUS_LEVEL  # the score sits under the game: the gulps, the engine and the crash stay up front
if os.environ.get('STEMS'):
    acts = (('backstory', 0, t_run), ('drive', t_run, t_head), ('after the crash', t_head + 1, t_school), ('school', t_school, t_stop), ('title', t_logo, t_end))
    for name, b in (('piano', pno), ('strings', strs), ('swells', swl), ('heart', hb), ('perc', perc), ('hits', hits)):
        print(f'{name:8s}', '  '.join(f'{an} {20 * np.log10(np.sqrt((b[int(a * SR):int(z * SR)] ** 2).mean()) + 1e-9):6.1f}' for an, a, z in acts))

# ---------------------------------------------------------------- mix
tt = np.arange(N) / SR
fade_out = np.clip((t_end - tt) / 0.7, 0, 1)
# Music ducks under the game during the drive and the arrival so the effects stay up front.
mduck = np.ones(N)
mduck[int(t_run * SR):int(t_school * SR)] = 0.85
mduck[int(t_school * SR):int(t_black * SR)] = 0.9


def build(game_):
    m_ = (game_ + fx + mus * mduck[:, None]) * fade_out[:, None]
    return m_, 10 ** (-16 / 20) / np.sqrt((m_[: int(t_logo * SR)] ** 2).mean())


# The game's gulps are 30 dB over its room tone: limit the game sound to about -3 dBFS in the
# final mix, so the quiet bits can come up without the gulps clipping.
mix, gain = build(game)
for _ in range(2):
    game = limit(game, 10 ** (-3 / 20) / gain)
    mix, gain = build(game)
mix *= gain
if os.environ.get('STEMS'):
    db = lambda x: round(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9), 1)
    pk_ = lambda x: round(20 * np.log10(np.abs(x).max() + 1e-9), 1)
    for s0 in range(0, int(t_end) + 1):
        a, b = s0 * SR, min(N, (s0 + 1) * SR)
        gm, fm, mm = game[a:b] * gain, fx[a:b] * gain, mus[a:b] * mduck[a:b, None] * gain
        print(f'{s0:2d}s  game {db(gm):6.1f} pk {pk_(gm):5.1f}  fx {db(fm):6.1f} pk {pk_(fm):5.1f}  music {db(mm):6.1f} pk {pk_(mm):5.1f}  mix peak {pk_(mix[a:b])}')
if os.environ.get('STEMS'):  # the music on its own, for a look at it
    with wave.open(os.path.join(ED, 'music.wav'), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(mus * mduck[:, None] * gain, -1, 1) * 32767).astype(np.int16).tobytes())
mix = np.tanh(mix * 1.5) / np.tanh(1.5)  # soft clip: rounds the hits, lifts the quiet bits
pk = np.abs(mix).max()
if pk > 0.72:  # about -3 dBFS: the AAC encode overshoots by 1-2 dB on the hits
    mix *= 0.72 / pk
pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
wav = os.path.join(ED, 'mix.wav')
with wave.open(wav, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print('mix rms', round(20 * np.log10(np.sqrt((mix ** 2).mean()) + 1e-9), 1), 'dBFS, peak', round(20 * np.log10(np.abs(mix).max()), 1), 'dBFS')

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
           '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,fade=t=in:st=0:d=0.4,format=yuv420p',
           '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
           '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high', '-level:v', '4.2', '-maxrate', '30M', '-bufsize', '60M', '-r', str(FPS),
           '-c:a', 'aac', '-b:a', '256k', '-ar', str(SR), '-ac', '2', '-movflags', '+faststart', '-shortest', OUT]
subprocess.run(cmd, check=True)
print('wrote', OUT)
