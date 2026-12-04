# Labelled contact sheet: python3 -I sheet.py DIR STEP OUT [FIRST LAST] [--w 300] [--cols 8]
import sys, os, argparse
from PIL import Image, ImageDraw, ImageFont
ap = argparse.ArgumentParser()
ap.add_argument('dir'); ap.add_argument('step', type=int); ap.add_argument('out')
ap.add_argument('first', type=int, nargs='?', default=1); ap.add_argument('last', type=int, nargs='?', default=99999)
ap.add_argument('--w', type=int, default=300); ap.add_argument('--cols', type=int, default=8)
a = ap.parse_args()
fs = sorted(f for f in os.listdir(a.dir) if f.endswith('.jpg'))
nums = [int(f[:5]) for f in fs]
pick = [n for n in nums if a.first <= n <= a.last and (n - a.first) % a.step == 0]
font = ImageFont.truetype('/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf', 30)
ims = []
for n in pick:
    im = Image.open(os.path.join(a.dir, f'{n:05d}.jpg'))
    im = im.resize((a.w, round(im.height * a.w / im.width)))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 70, 30], fill=(0, 0, 0))
    d.text((5, 1), str(n), font=font, fill=(255, 220, 0))
    ims.append(im)
cols = a.cols; rows = (len(ims) + cols - 1) // cols
W, H = ims[0].size
sheet = Image.new('RGB', (cols * (W + 3), rows * (H + 3)))
for i, im in enumerate(ims):
    sheet.paste(im, ((i % cols) * (W + 3), (i // cols) * (H + 3)))
sheet.save(a.out, quality=85)
print(a.out, len(ims))
