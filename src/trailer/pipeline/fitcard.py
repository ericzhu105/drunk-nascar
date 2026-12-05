# Measures what hudfix.py needs to paint the CAR HEALTH card and the controls line out of run_fp:
#   python3 -I fitcard.py   (TRAILER_ROOT as for the rest; writes $TRAILER_ROOT/v7/cardfit.npz and keysmask.npy)
# run_fp2 is run_fp filmed again with the card and the controls line hidden ("nocar", "nokeys");
# the two are the same frame for frame up to 1237. The card is a frosted panel, so per pixel
#   run_fp = A * backdrop + B,
# backdrop being the scene blurred the way its backdrop-filter blurs it (6 CSS px = 8 device px;
# 7 fits best here, the blur mirrored at the card's edges). A is about 0.36 on the plain panel
# (its 62% dark tint) and near 0 on the text. Recovering the backdrop of frames the fit didn't
# see comes within about 3 levels of the truth.
import os, sys
import numpy as np, cv2

SP = os.environ.get('TRAILER_ROOT', os.path.expanduser('~/.cache/drunk-nascar-trailer'))
FR = os.path.join(SP, 'v2', 'frames')
OUT = os.path.join(SP, 'v7')
os.makedirs(OUT, exist_ok=True)
X0, X1, Y0, Y1 = 22, 246, 742, 894  # the card (x 32-232, y 752-884) with a margin
CX0, CX1, CY0, CY1 = 32, 236, 752, 884
SIG = 7


def load(take, f):
    return cv2.imread(os.path.join(FR, take, f'{f:05d}.jpg'))[:, :, ::-1].astype(np.float32)


def backdrop(new):
    g = cv2.GaussianBlur(new[Y0 - 40:Y1 + 40, 0:X1 + 40], (0, 0), SIG)[40:-40, X0:X1]
    g[CY0 - Y0:CY1 - Y0, CX0 - X0:CX1 - X0] = cv2.GaussianBlur(new[CY0:CY1, CX0:CX1], (0, 0), SIG, borderType=cv2.BORDER_REFLECT_101)
    return g


fit, test = range(830, 1130, 2), range(1151, 1236, 3)  # before SHOT #1's swig; and frames the fit doesn't see
old = np.stack([load('run_fp', f)[Y0:Y1, X0:X1] for f in fit])
G = np.stack([backdrop(load('run_fp2', f)) for f in fit])
gm, om = G.mean(0), old.mean(0)
A = ((G - gm) * (old - om)).sum(0) / np.maximum(((G - gm) ** 2).sum(0), 1e-3)
B = om - A * gm
plain = (A.mean(2) > 0.3) & (A.mean(2) < 0.42)
err = np.mean([np.abs((load('run_fp', f)[Y0:Y1, X0:X1] - B) / np.maximum(A, 0.05) - backdrop(load('run_fp2', f)))[plain].mean() for f in test])
print(f'plain panel px {plain.sum()}, A median {np.median(A[plain], 0).round(3)}, B median {np.median(B[plain], 0).round(1)}, '
      f'backdrop recovered within {err:.2f} levels on frames the fit did not see')
np.savez(os.path.join(OUT, 'cardfit.npz'), A=A, B=B, sig=SIG, box=np.array([X0, X1, Y0, Y1]))

# The controls line: where run_fp and run_fp2 differ along the bottom (the text and its shadow).
KX0, KX1, KY0, KY1 = 530, 1390, 1024, 1064
d = np.mean([np.abs(load('run_fp', f) - load('run_fp2', f))[KY0:KY1, KX0:KX1].max(2) for f in range(840, 1230, 30)], 0)
m = (d > 8).astype(np.uint8)
np.save(os.path.join(OUT, 'keysmask.npy'), m)
print('controls line mask', int(m.sum()), 'px')
