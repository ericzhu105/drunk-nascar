# Storyboard sheet from real frames: python3 -I board.py SPEC.json OUT.jpg
# SPEC: {"title": str, "sub": str, "acts": {"1": [label, "#hex"], ...},
#        "shots": [{"img": path, "zoom": [cx, cy, w] (optional), "act": "1", "tc": "0:00-0:04",
#                   "head": str, "lines": [str, ...]}, ...]}
import sys, json
from PIL import Image, ImageDraw, ImageFont
spec = json.load(open(sys.argv[1])); out = sys.argv[2]
F = '/System/Library/Fonts/'
def font(name, size, idx=0):
    return ImageFont.truetype(F + name, size, index=idx)
H1 = font('Avenir Next Condensed.ttc', 64, 2)   # bold
H2 = font('Avenir Next Condensed.ttc', 30, 2)
H3 = font('Avenir Next Condensed.ttc', 27, 1)
B = font('Avenir Next.ttc', 19, 0)
BB = font('Avenir Next.ttc', 19, 2)
COLS, PW, IH, TH, GAP, TOP = 4, 456, 256, 150, 16, 150
shots = spec['shots']
rows = (len(shots) + COLS - 1) // COLS
W = COLS * PW + (COLS + 1) * GAP
Hh = TOP + rows * (IH + TH + GAP) + GAP
im = Image.new('RGB', (W, Hh), (14, 15, 18))
d = ImageDraw.Draw(im)
d.text((GAP, 22), spec['title'], font=H1, fill=(255, 255, 255))
d.text((GAP + 4, 98), spec['sub'], font=B, fill=(170, 174, 182))
def wrap(text, f, w):
    words, lines, cur = text.split(), [], ''
    for wd in words:
        t = (cur + ' ' + wd).strip()
        if d.textlength(t, font=f) <= w: cur = t
        else: lines.append(cur); cur = wd
    if cur: lines.append(cur)
    return lines
for k, s in enumerate(shots):
    x = GAP + (k % COLS) * (PW + GAP); y = TOP + (k // COLS) * (IH + TH + GAP)
    src = Image.open(s['img']).convert('RGB')
    if s.get('zoom'):
        cx, cy, w = s['zoom']; h = w * 9 / 16
        src = src.crop((int(cx - w / 2), int(cy - h / 2), int(cx + w / 2), int(cy + h / 2)))
    im.paste(src.resize((PW, IH), Image.LANCZOS), (x, y))
    label, col = spec['acts'][s['act']]
    col = tuple(int(col[i:i + 2], 16) for i in (1, 3, 5))
    d.rectangle([x, y + IH, x + PW, y + IH + 5], fill=col)
    tag = f"{k + 1}"
    d.rectangle([x, y, x + 44, y + 40], fill=(0, 0, 0))
    d.text((x + 22, y + 20), tag, font=H2, fill=(255, 214, 0), anchor='mm')
    tw = d.textlength(s['tc'], font=H3)
    d.rectangle([x + PW - tw - 16, y, x + PW, y + 36], fill=(0, 0, 0))
    d.text((x + PW - 8, y + 18), s['tc'], font=H3, fill=(255, 255, 255), anchor='rm')
    ty = y + IH + 12
    d.text((x, ty), s['head'], font=H3, fill=col)
    ty += 34
    for ln in s['lines']:
        f = BB if ln.startswith('"') or ln.startswith('“') else B
        for part in wrap(ln, f, PW):
            if ty > y + IH + TH - 8: break
            d.text((x, ty), part, font=f, fill=(225, 228, 233) if f is BB else (176, 181, 190))
            ty += 24
im.save(out, quality=90)
print(out, im.size)
