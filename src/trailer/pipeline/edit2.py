# Cut the trailer, v2: python3 -I edit2.py OUT.mp4
# 1920x1080 at 60 fps, full frame: the game as you play it on a computer (its HUD, first
# person, the chase cam) with a few outside angles. Sound: the game's own effects up front
# (re-rendered offline per take with the drink muffle open), sound design on top (whooshes,
# impacts, glass, metal, horn, sirens; sfxlib.py) and a score under it, all synthesized.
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
FPS, SR = 60, S.SR
W, H = 1920, 1080

# (source, first frame, end frame (exclusive), options). Options:
#   g: game-sound gain; in: inside with the kids (duller); wh: whoosh into this cut;
#   cue: name this shot's start time; marks: [(name, frame)] name moments inside it;
#   ev: [(frame, sound, gain, pan)] placed in the shot;
#   zoom: ((cx, cy, w) at the start, (cx, cy, w) at the end): a digital push-in (px);
#   fin / fout: dip in from / out to black over that many frames (the game sound follows).
#   The mark 'headon' (if any) cuts the score out for a second at that moment.
from cut_v2 import EDL, GAME_GAIN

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
mus = track()
BEAT = 0.5  # 120 bpm once the run starts
t_run, t_shot5, t_police = T['run'], T['shot5'], T['police']
t_stand, t_gun, t_black = T['stand'], T['gun'], T['black']
t_crash, t_hit, t_endc, t_logo = T['crash'], T['hit'], T['end'], T['logo']


def musicbox(m, gain, detune=0.0, decay=1.3):
    f = mtof(m) * 2 ** (detune / 1200)
    n = int(2.6 * SR)
    wob = 1 + 0.003 * np.sin(2 * np.pi * 5.1 * np.arange(n) / SR) * (abs(detune) / 30)
    x = sine(f * wob, n) + 0.35 * sine(2 * f * wob, n) * env_exp(n, decay * 0.5) + 0.12 * sine(3.01 * f, n) * env_exp(n, 0.25) + 0.06 * sine(4.23 * f, n) * env_exp(n, 0.08)
    return x * env_exp(n, decay, 0.003) * gain


# A. The lullaby: a music box in A minor, out of tune more and more as he drinks. Slow over
# the opening, then on the beat over the drive, gone when the police come.
lull = track()
phrase = [69, 72, 76, 74, 72, 71, 69, None, 64, 67, 71, 69, 67, 65, 64, None]
at, i = 0.35, 0
while at < t_police - 0.3:
    m = phrase[i % len(phrase)]
    step = 0.6 if at < t_run else BEAT
    if m is not None and not (t_shot5 - 0.1 < at < t_shot5 + 1.0):
        det = 36 * (at / t_police) ** 1.5 * (1 if i % 2 else -1)
        add(lull, musicbox(m, 0.17 if at < t_run else 0.11, det), at, pan=0.25 if i % 2 else -0.25)
        if i % 4 == 0 and at < t_run:
            add(lull, musicbox(m - 24, 0.09, det * 0.5, 2.2), at)
    at += step
    i += 1
nn = int(t_run * SR) + SR
tt = np.arange(nn) / SR
pad = sum(saw(mtof(m) * (1 + d), nn, o) for m in (45, 52, 60, 64) for d, o in ((-0.0025, 0.0), (0.0025, 0.37)))
pad = filt(pad, 'low', 700) * np.minimum(1, tt / 2.0) * np.clip((t_run + 0.3 - tt) / 0.6, 0, 1)
add(lull, pad * 0.02, 0)
mus += reverb(lull, 2.6, 0.34, 11) * 0.8


# B. Drums: 120 bpm from the start of the run; double time once the police come.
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


drums = track()


def bar(t0, s16, g=1.0, toms=True):
    for i in range(16):
        at = t0 + i * s16
        if i in (0, 8) or (i == 10 and toms):
            drums_add(kick(0.9 * g), at)
        if i in (0, 6, 10) and toms:
            drums_add(tom(0.45 * g, 62 if i else 55), at, -0.2 if i == 6 else 0.2)
        if i in (4, 12):
            drums_add(clap(0.3 * g), at, 0.1)
        if i % 2 == 0:
            drums_add(hat(0.09 * g * (1.3 if i % 4 == 2 else 0.8)), at, 0.35)
        if i == 14:
            drums_add(hat(0.11 * g, True), at, 0.35)


def drums_add(sig, at, pan=0.0):
    add(drums, sig, at, 1.0, pan)


at = t_run
while at < t_police - 0.01:
    if not (t_shot5 - 0.05 < at < t_shot5 + 1.4):
        bar(at, BEAT / 4, 0.8, toms=False)
    at += 4 * BEAT
at = t_police
while at < t_stand - 0.01:
    bar(at, BEAT / 8, 1.0)
    at += 2 * BEAT
at = t_stand
while at < t_gun - 0.05:
    drums_add(tom(0.5, 50), at)
    drums_add(kick(0.6), at)
    at += BEAT * 1.4
at = t_gun
while at < t_black - 0.01:
    bar(at, BEAT / 8, 1.1)
    at += 2 * BEAT
dr = reverb(drums, 1.1, 0.15, 9)
dr[int(t_black * SR):] = 0
mus += dr * 0.7
# Bass pulse from the run to the black, on the beat; ducked on the kick.
n0, n1 = int(t_run * SR), int(t_black * SR)
m = n1 - n0
tt = np.arange(m) / SR
duck = 1 - 0.8 * np.exp(-((tt % BEAT) / 0.08))
root = np.where(tt + t_run < t_police, mtof(33), mtof(31))
bass = filt(saw(root, m) + saw(root * 1.004, m, 0.3), 'low', 230) * duck * 0.06
bass *= np.where((tt + t_run >= t_shot5) & (tt + t_run < t_shot5 + 1.4), 0.0, 1.0)
bass *= np.where((tt + t_run >= t_stand) & (tt + t_run < t_gun), 0.45, 1.0)
mus[n0:n1] += stereo(bass)
if 'headon' in T:  # the head-on in the drive: the score cuts dead for a second, then comes back
    h = T['headon']
    tt = np.arange(N) / SR
    mus *= np.clip(np.clip((h - tt) / 0.01, 0, 1) + np.clip((tt - h - 1.0) / 0.4, 0, 1), 0, 1)[:, None]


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


hits = track()
for at_, g_ in ((t_police, 0.42), (t_stand, 0.36), (t_gun, 0.42)):
    add(hits, braam(3.0, g_), at_)
add(hits, riser(t_police - 1.6, t_police, 0.12), t_police - 1.6)
add(hits, riser(t_gun - 0.1, t_black, 0.2, 400, 7000), t_gun - 0.1)
mus += reverb(hits, 3.0, 0.32, 21)


def heartbeat(buf, at, gain=1.0):
    m = int(0.35 * SR)
    f = 58 * np.exp(-np.arange(m) / SR / 0.25) + 38
    th = sine(f, m) * env_exp(m, 0.09, 0.006)
    add(buf, th * gain, at)
    add(buf, th * gain * 0.6, at + 0.27)


# Smash to black: the music stops dead; one heartbeat.
i0, nf = int(round(t_black * SR)), int(0.06 * SR)
mus[i0:i0 + nf] *= np.linspace(1, 0, nf)[:, None]
mus[i0 + nf:] = 0
heartbeat(mus, t_black + 0.1, 0.9)

# C. The crash: a swell into the hit, a sub drop, then the ring in the ears.
crash = track()
m = int((t_hit - t_crash) * SR)
u = np.linspace(0, 1, m)
add(crash, stereo(filt(noise(m), 'high', 2500) * u ** 3 * 0.14 + sine(np.linspace(55, 110, m), m) * u ** 2 * 0.12), t_crash)
m = int(3.5 * SR)
tt = np.arange(m) / SR
add(crash, sine(72 * np.exp(-tt / 0.5) + 26, m) * np.exp(-tt / 1.2) * 0.4, t_hit)
m = int(5.0 * SR)
tt = np.arange(m) / SR
add(crash, sine(3450, m) * np.minimum(1, tt / 0.15) * np.exp(-tt / 2.0) * 0.03, t_hit + 0.08, pan=0.1)
mus += reverb(crash, 2.6, 0.28, 31)

# D. The end screen and the title: a low pad, the lullaby's first notes slow and out of tune,
# a last braam on the logo.
endp = track()
m = int((t_logo - t_hit) * SR) + SR
tt = np.arange(m) / SR
dark = filt(sum(saw(mtof(mm) * (1 + d), m, o) for mm in (33, 40, 45) for d, o in ((-0.003, 0), (0.003, 0.5))), 'low', 400)
dark *= np.minimum(1, tt / 1.5) * np.clip((t_logo + 0.3 - t_hit - tt) / 0.8, 0, 1) * 0.03
add(endp, dark, t_hit + 0.4)
for i, mm in enumerate((69, 72, 76)):
    add(endp, musicbox(mm, 0.15, (-38, 31, -45)[i], 1.8), t_endc + 0.3 + i * 0.7)
m = int(0.9 * SR)
u = np.linspace(0, 1, m)
add(endp, stereo(filt(noise(m), 'band', [1500, 9000]) * u ** 4 * 0.2), t_logo - 0.9)
add(endp, braam(4.0, 0.55), t_logo)
add(endp, musicbox(57, 0.12, -20, 3.0), t_logo + 0.02)
mus += reverb(endp, 3.2, 0.34, 41)

# ---------------------------------------------------------------- mix
tt = np.arange(N) / SR
fade_out = np.clip((t_end - tt) / 0.7, 0, 1)
# Music ducks under the game during the drive and chase so the effects stay up front.
mduck = np.ones(N)
mduck[int(t_run * SR):int(t_police * SR)] = 0.85
mduck[int(t_police * SR):int(t_black * SR)] = 0.72
mix = game * 1.0 + fx * 1.0 + mus * mduck[:, None]
mix *= fade_out[:, None]
rms = np.sqrt((mix[: int(t_logo * SR)] ** 2).mean())
gain = 10 ** (-16 / 20) / rms
mix *= gain
if os.environ.get('STEMS'):
    db = lambda x: round(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9), 1)
    pk_ = lambda x: round(20 * np.log10(np.abs(x).max() + 1e-9), 1)
    for s0 in range(0, int(t_end) + 1):
        a, b = s0 * SR, min(N, (s0 + 1) * SR)
        gm, fm, mm = game[a:b] * gain, fx[a:b] * gain, mus[a:b] * mduck[a:b, None] * gain
        print(f'{s0:2d}s  game {db(gm):6.1f} pk {pk_(gm):5.1f}  fx {db(fm):6.1f} pk {pk_(fm):5.1f}  music {db(mm):6.1f} pk {pk_(mm):5.1f}  mix peak {pk_(mix[a:b])}')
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
cmd = ['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(ED, 'frames', '%05d.jpg'), '-i', wav,
       '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,fade=t=in:st=0:d=0.4,format=yuv420p',
       '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
       '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high', '-level:v', '4.2', '-maxrate', '30M', '-bufsize', '60M', '-r', str(FPS),
       '-c:a', 'aac', '-b:a', '256k', '-ar', str(SR), '-ac', '2', '-movflags', '+faststart', '-shortest', OUT]
subprocess.run(cmd, check=True)
print('wrote', OUT)
