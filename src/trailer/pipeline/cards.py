# Title cards, frame by frame, in the game's own type (Avenir Next Condensed Heavy Italic,
# white DRUNK with its double-vision ghost, amber NASCAR, red end title).
# python3 -I cards.py OUTDIR [END_FRAMES LOGO_FRAMES] [--h 1080] [--fps 60] [--slam]
#   --slam: the title lands on a beat (no fade in: it drops in from 116% in 0.22 s, the
#   double vision wide on impact), for the phonk cut.
#   -> OUTDIR/end/00001.jpg..., OUTDIR/logo/00001.jpg... (END_FRAMES 0 skips the end card)
import os, sys, math, argparse
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ap = argparse.ArgumentParser()
ap.add_argument('out')
ap.add_argument('end', type=int, nargs='?', default=93)
ap.add_argument('logo', type=int, nargs='?', default=150)
ap.add_argument('--h', type=int, default=816)
ap.add_argument('--fps', type=int, default=30)
ap.add_argument('--slam', action='store_true')
A = ap.parse_args()
OUT = A.out
W, H = 1920, A.h
FPS = A.fps
AVN = '/System/Library/Fonts/Avenir Next Condensed.ttc'
HEAVY_IT, DEMI, BOLD = 9, 2, 0
AMBER, RED, WHITE = (255, 182, 39), (255, 68, 56), (255, 255, 255)
font = lambda size, idx: ImageFont.truetype(AVN, size, index=idx)
smooth = lambda t: (lambda u: u * u * (3 - 2 * u))(max(0.0, min(1.0, t)))


def vignette():
    v = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(v)
    for i in range(60):
        k = i / 60
        d.ellipse([-W * 0.25 + k * W * 0.3, -H * 0.6 + k * H * 0.5, W * 1.25 - k * W * 0.3, H * 1.6 - k * H * 0.5], fill=int(26 * k))
    return v.filter(ImageFilter.GaussianBlur(40))


BG = vignette()


def base():
    im = Image.new('RGB', (W, H), (0, 0, 0))
    im.paste(Image.new('RGB', (W, H), (40, 30, 22)), (0, 0), BG)
    return im


def text_layer(txt, f, fill, tracking=0):
    # Text on its own RGBA layer, with optional letter spacing (px).
    if not tracking:
        b = f.getbbox(txt)
        L = Image.new('RGBA', (b[2] - b[0] + 40, b[3] - b[1] + 40), (0, 0, 0, 0))
        ImageDraw.Draw(L).text((20 - b[0], 20 - b[1]), txt, font=f, fill=fill)
        return L
    widths = [f.getlength(c) for c in txt]
    total = int(sum(widths) + tracking * (len(txt) - 1)) + 40
    b = f.getbbox(txt)
    L = Image.new('RGBA', (total, b[3] - b[1] + 40), (0, 0, 0, 0))
    d = ImageDraw.Draw(L)
    x = 20
    for c, w in zip(txt, widths):
        d.text((x, 20 - b[1]), c, font=f, fill=fill)
        x += w + tracking
    return L


def put(im, layer, cx, cy, alpha=1.0, scale=1.0, anchor='c'):
    if scale != 1.0:
        layer = layer.resize((max(1, int(layer.width * scale)), max(1, int(layer.height * scale))), Image.LANCZOS)
    if alpha < 1.0:
        a = layer.split()[3].point(lambda v: int(v * alpha))
        layer = layer.copy()
        layer.putalpha(a)
    x = int(cx - layer.width / 2) if anchor == 'c' else int(cx - 20)
    y = int(cy - layer.height / 2)
    im.paste(layer, (x, y), layer)


def card_end(n):
    # The game's own end-screen title for this ending.
    os.makedirs(os.path.join(OUT, 'end'), exist_ok=True)
    f1, f2 = font(118, HEAVY_IT), font(44, DEMI)
    l1 = text_layer('You crashed with the', f1, RED)
    l2 = text_layer('kids in the car.', f1, RED)
    l3 = text_layer('Mia and Leo were in the back seat.', f2, (235, 235, 235))
    for i in range(n):
        t = i / FPS
        im = base()
        s = 1.0 + 0.025 * (t / (n / FPS))
        a = smooth(t / 0.35) * (1 - smooth((t - (n / FPS - 0.3)) / 0.3))
        put(im, l1, W / 2, H / 2 - 120 * s, a, s)
        put(im, l2, W / 2, H / 2 - 18 * s, a, s)
        put(im, l3, W / 2, H / 2 + 110 * s, a * smooth((t - 0.6) / 0.4), s)
        im.save(os.path.join(OUT, 'end', f'{i + 1:05d}.jpg'), quality=95)


def card_logo(n):
    os.makedirs(os.path.join(OUT, 'logo'), exist_ok=True)
    fl, fe, fu = font(250, HEAVY_IT), font(30, BOLD), font(46, DEMI)
    drunk = text_layer('DRUNK', fl, WHITE)
    ghost = text_layer('DRUNK', fl, (255, 255, 255, 52)).filter(ImageFilter.GaussianBlur(3))
    nascar = text_layer('NASCAR', fl, AMBER)
    eyebrow = text_layer('THE SCHOOL RUN', fe, (255, 255, 255, 190), tracking=10)
    url = text_layer('drunknascar.org', fu, WHITE)
    for i in range(n):
        t = i / FPS
        im = base()
        T = n / FPS
        out = 1 - smooth((t - (T - 0.6)) / 0.6)
        s = 1.04 - 0.04 * smooth(t / 1.2)
        # Lockup: eyebrow, DRUNK over NASCAR, then the site.
        cx, top = W / 2, H / 2 - 175
        a1 = smooth(t / 0.25) * out
        e_a = smooth((t - 0.45) / 0.4) * out
        hit = 0.0
        if A.slam:
            hit = (1 - min(1.0, t / 0.22)) ** 3  # 1 on the beat, 0 by 0.22 s
            s = 1.0 + 0.16 * hit
            a1 = out
            e_a = smooth((t - 0.2) / 0.25) * out
        bx = cx - eyebrow.width / 2 - 34
        d = ImageDraw.Draw(im)
        if e_a > 0:
            bar = Image.new('RGBA', (60, 20), (0, 0, 0, 0))
            ImageDraw.Draw(bar).polygon([(10, 4), (52, 4), (48, 12), (6, 12)], fill=AMBER + (int(255 * e_a),))
            im.paste(bar, (int(bx - 30), int(top - 92)), bar)
            put(im, eyebrow, cx + 10, top - 85, e_a)
        ph = math.sin(t * 2 * math.pi / 3.5)
        gx, gy = (12 + 6 * ph) * (1 + 4 * hit), (4 - 6 * ph) * (1 + 4 * hit)
        put(im, ghost, cx + gx * s, top + 32 + gy * s, a1 * 0.9, s)
        put(im, drunk, cx, top + 32, a1, s)
        put(im, nascar, cx + 6, top + 32 + 196 * s, a1, s)
        put(im, url, cx, top + 32 + 196 * s + 175, smooth((t - (0.45 if A.slam else 0.9)) / (0.3 if A.slam else 0.5)) * out)
        im.save(os.path.join(OUT, 'logo', f'{i + 1:05d}.jpg'), quality=95)


if A.end:
    card_end(A.end)
card_logo(A.logo)
print('cards ok')
