# Takes the CAR HEALTH card and the controls line out of run_fp's frames (the first capture, which
# can't be re-filmed past frame 1237: the game stops being deterministic there).
#
# The card is a frosted panel: 36% of the scene behind it (blurred) shows through, under its text.
# run_fp2 is the same run with the card hidden up to frame 1237, so a per-pixel fit there
# (fitcard.py -> v7/cardfit.npz) gives old = A * backdrop + B. Inverting it recovers the blurred
# scene under the card's plain parts; the text, the car icon and the bar are filled in from around
# them (the recovered scene is smooth). Two things cross the card and are modelled from the CSS:
#   - the BAC panel's gulp ring on each swig (an amber box-shadow growing 0 -> 18px over 0.7 s),
#     painted over the card's bottom rows late in its growth;
#   - the crash: the card shakes and flashes red (hpHit) under the full-screen white flash. Those
#     frames find the card's offset by matching its text, and its tint from the scene around it.
# The controls line is thin text over the road: inpainted from its own mask.
import json, os
import numpy as np, cv2

SC = 4 / 3  # device px per CSS px in the capture (1440x810 CSS at 1920x1080)
BAC = (32.0, 897.33, 232.0, 1045.33, 10 * SC)  # the BAC panel's border box and corner radius
AMBER = np.array([255, 170, 40], np.float32)


def ease_out(x):  # CSS ease-out, cubic-bezier(0, 0, 0.58, 1)
    x = float(np.clip(x, 0, 1))
    lo, hi = 0.0, 1.0
    for _ in range(40):
        u = (lo + hi) / 2
        if 3 * (1 - u) * u * u * 0.58 + u ** 3 < x:
            lo = u
        else:
            hi = u
    u = (lo + hi) / 2
    return 3 * (1 - u) * u * u + u ** 3


def rrect_cov(box, r, xs, ys, ss=4):
    """Coverage (0-1) of a rounded rectangle over the pixels at xs, ys (pixel corners)."""
    x0, y0, x1, y1 = box
    cov = np.zeros(np.broadcast(xs, ys).shape, np.float32)
    for oy in (np.arange(ss) + 0.5) / ss:
        for ox in (np.arange(ss) + 0.5) / ss:
            px, py = xs + ox, ys + oy
            ins = (px >= x0) & (px <= x1) & (py >= y0) & (py <= y1)
            cx, cy = np.clip(px, x0 + r, x1 - r), np.clip(py, y0 + r, y1 - r)
            cov += ins & ((px - cx) ** 2 + (py - cy) ** 2 <= r * r)
    return cov / ss ** 2


def nconv(V, M, s):
    w = cv2.GaussianBlur(M.astype(np.float32), (0, 0), s)
    n = cv2.GaussianBlur(np.where(M[..., None], V, 0).astype(np.float32), (0, 0), s)
    return n / np.maximum(w, 1e-5)[..., None], w


def fill(V, M):
    """Fill V where M is false from the M pixels around it (normalized convolution, finest first)."""
    out, done = V.copy(), M.copy()
    for s in (1.5, 3, 6, 12, 24, 48):
        est, w = nconv(V, M, s)
        take = ~done & (w > 0.06)
        out[take] = est[take]
        done |= take
    if not done.all():
        out[~done] = V[M].mean(0)
    return out


class HudFix:
    def __init__(self, root):
        d = np.load(os.path.join(root, 'v7/cardfit.npz'))
        self.A, self.B = d['A'].astype(np.float32), d['B'].astype(np.float32)
        self.X0, self.X1, self.Y0, self.Y1 = [int(v) for v in d['box']]
        am = self.A.mean(2)
        self.card = am < 0.9
        self.plain = (am > 0.30) & (am < 0.42)
        # the plain panel only, away from the text's shadows (for the crash frames, where the tint is fitted)
        bm = np.median(self.B[self.plain], axis=0)
        self.strict = self.plain & (np.abs(self.A.mean(2) - np.median(am[self.plain])) < 0.03) & (np.abs(self.B - bm).max(2) < 3)
        km = np.load(os.path.join(root, 'v7/keysmask.npy'))
        self.keys = np.zeros((1080, 1920), np.uint8)
        self.keys[1024:1064, 530:1390] = km
        self.keys = cv2.dilate(self.keys, np.ones((5, 5), np.uint8))
        rows = [json.loads(l) for l in open(os.path.join(root, 'v2/frames/run_fp/status.jsonl'))]
        self.swigs = [b['f'] for a, b in zip(rows, rows[1:]) if b['swig'] and not a['swig']]
        self.hit0 = 1877.5  # hpHit and the white flash start between frames 1877 and 1878
        self.hit = (1878, 1912)
        H, W = self.A.shape[:2]
        self.ys, self.xs = np.mgrid[self.Y0:self.Y1, self.X0:self.X1].astype(np.float32)
        tmpl = self.B.mean(2)
        self.tg = cv2.Sobel(tmpl, cv2.CV_32F, 1, 0) * self.card

    # --- the controls line ---
    def fix_keys(self, img):
        y0, y1, x0, x1 = 1012, 1076, 516, 1404
        sub = np.ascontiguousarray(img[y0:y1, x0:x1])
        img[y0:y1, x0:x1] = cv2.inpaint(sub, self.keys[y0:y1, x0:x1], 4, cv2.INPAINT_TELEA)
        return img

    # --- the gulp ring over the card's bottom rows ---
    def ring(self, f):
        g0 = max([s for s in self.swigs if s <= f], default=None)
        if g0 is None or (f - g0) / 60 > 0.7:
            return None
        p = ease_out((f - g0) / 60 / 0.7)
        e = 18 * SC * p
        x0, y0, x1, y1, r = BAC
        if e <= 0 or y0 - e >= self.Y1:
            return None
        ratio = r / e
        rr = r + e * (1 + (ratio - 1) ** 3 if ratio < 1 else 1)
        cov = rrect_cov((x0 - e, y0 - e, x1 + e, y1 + e), rr, self.xs, self.ys)
        cov -= rrect_cov((x0, y0, x1, y1), r, self.xs, self.ys)
        a = 0.9 * (1 - p) * np.clip(cov, 0, 1)
        return a if a.max() > 0.002 else None

    def find_dx(self, reg):
        lg = cv2.Sobel(reg.mean(2), cv2.CV_32F, 1, 0)
        best = (-2, 0.0)
        H, W = lg.shape
        for dx in np.arange(-8, 8.01, 0.25):
            t = cv2.warpAffine(self.tg, np.float32([[1, 0, dx], [0, 1, 0]]), (W, H), flags=cv2.INTER_LINEAR)
            sc = float((t * lg).sum() / (np.linalg.norm(t) * np.linalg.norm(lg) + 1e-6))
            if sc > best[0]:
                best = (sc, float(dx))
        return best[1]

    def fix_card(self, img, f):
        Y0, Y1, X0, X1 = self.Y0, self.Y1, self.X0, self.X1
        reg = img[Y0:Y1, X0:X1, ::-1].astype(np.float32)  # RGB
        A, B, card, plain = self.A, self.B, self.card, self.plain
        if self.hit[0] <= f <= self.hit[1]:
            dx = self.find_dx(reg)
            H, W = card.shape
            M = np.float32([[1, 0, dx], [0, 1, 0]])
            sh = lambda a, v: cv2.warpAffine(a, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=v)
            t = (f - self.hit0) / 60
            ah = 0.55 + 0.07 * ease_out(t / 0.55)  # the panel's alpha as hpHit fades from red back to normal
            A = sh(self.A, (1, 1, 1)) * (1 - ah) / 0.38
            card = sh(self.card.astype(np.float32), 0) > 0.5
            plain = sh(self.strict.astype(np.float32), 0) > 0.99
            # its tint: match the card's edge band to the scene just outside it
            inside = cv2.distanceTransform(card.astype(np.uint8), cv2.DIST_L2, 3)
            outside = cv2.distanceTransform((~card).astype(np.uint8), cv2.DIST_L2, 3)
            band_in = plain & (inside < 9)
            band_out = (~card) & (outside > 2) & (outside < 14) & (self.ys < BAC[1] - 2)
            est, _ = nconv(reg, band_out, 7)
            B = np.zeros_like(reg)
            B[:] = np.median((reg - A * est)[band_in], axis=0)
        ring = self.ring(f)
        X = reg
        if ring is not None:
            X = (reg - ring[..., None] * AMBER) / (1 - ring[..., None])
        R = (X - B) / np.maximum(A, 0.05)
        S, _ = nconv(R, plain, 3)
        bad = plain & ((np.abs(R - S).max(2) > 26) | (R.min(2) < -14) | (R.max(2) > 270))
        bad = cv2.dilate(bad.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
        # The card's edge and the few pixels outside it carry JPEG ringing from the card's hard edge:
        # fill that band from both sides (the recovered scene inside, the real scene a little further out).
        inside = cv2.distanceTransform(card.astype(np.uint8), cv2.DIST_L2, 3)
        outside = cv2.distanceTransform((~card).astype(np.uint8), cv2.DIST_L2, 3)
        far = (~card) & (outside > 4.5)
        V = np.where(far[..., None], cv2.GaussianBlur(reg, (0, 0), 1.5), R)
        F = fill(V, (plain & ~bad & (inside > 3.5)) | far)
        # The recovered scene is blurred anyway: smooth out the noise the inversion amplifies, the colour
        # more (JPEG's colour around the card's green text is coarse, and it shows on a pale scene).
        # The scene's colour changes slowly, so half of it (all of it in the crash, where the card's red and
        # the white flash leave the most error) comes from the real scene around the card.
        crash = self.hit[0] <= f <= self.hit[1]
        ycc = lambda v: cv2.cvtColor(np.clip(v, 0, 255).astype(np.float32) / 255, cv2.COLOR_RGB2YCrCb)
        F, O = ycc(F), ycc(fill(V, far))
        F[..., 0] = cv2.GaussianBlur(F[..., 0], (0, 0), 4.0 if crash else 2.0)
        F[..., 1:] = cv2.GaussianBlur(F[..., 1:], (0, 0), 6.0)
        if crash:
            F[..., 0] = 0.35 * F[..., 0] + 0.65 * O[..., 0]
            F[..., 1:] = O[..., 1:]
        else:
            F[..., 1:] = 0.5 * F[..., 1:] + 0.5 * O[..., 1:]
        F = cv2.cvtColor(F, cv2.COLOR_YCrCb2RGB) * 255
        if ring is not None:
            F = (1 - ring[..., None]) * F + ring[..., None] * AMBER
        m = cv2.GaussianBlur((outside < 4.5).astype(np.float32), (0, 0), 1.0)[..., None]
        out = reg * (1 - m) + np.clip(F, 0, 255) * m
        img[Y0:Y1, X0:X1] = np.clip(out + 0.5, 0, 255).astype(np.uint8)[..., ::-1]
        return img

    def __call__(self, img, f):
        return self.fix_keys(self.fix_card(img, f))
