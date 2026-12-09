# Fit a park map picture (PDF render) to the NAIP photo: rough control points, then a chamfer refine
# (picture's grey road pixels onto the photo's pavement mask). Writes the fit and an overlay to check.
#   python3 -I register.py <job.json>
# job: { "pic": png, "crop": [x0,y0,x1,y1] (picture px region with the campground roads),
#        "naip": png, "half": m (square frame, centre 0,0, naip px = (m+half)*k),
#        "pts": [[px,py,mx,my],...], "out": prefix, "roadGrey": [100,140], "maskBG": 0.7, "maskSat": 0.3,
#        "model": "affine"|"projective" }
import sys, json
sys.path.insert(0, "/home/user/Tools/studio/campground-maps/.cache/py")
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage, optimize

job = json.load(open(sys.argv[1]))
pic = np.asarray(Image.open(job["pic"]).convert("RGB")).astype(int)
x0, y0, x1, y1 = job["crop"]
sub = pic[y0:y1, x0:x1]
lo, hi = job.get("roadGrey", [100, 140])
road = (abs(sub[..., 0] - sub[..., 1]) < 6) & (abs(sub[..., 1] - sub[..., 2]) < 6) & (sub[..., 0] >= lo) & (sub[..., 0] < hi)
ys, xs = np.nonzero(road)
P = np.stack([xs + x0, ys + y0], 1).astype(float)
rng = np.random.default_rng(1)
if len(P) > 20000: P = P[rng.choice(len(P), 20000, replace=False)]

nimg = Image.open(job["naip"]).convert("RGB")
n = np.asarray(nimg).astype(float)
N = n.shape[1]; half = job["half"]; k = N / (2 * half)
R, G, B = n[..., 0], n[..., 1], n[..., 2]
L = (R + G + B) / 3; mx, mn = n.max(-1), n.min(-1); sat = (mx - mn) / np.maximum(mx, 1)
m = (L > 70) & (L < 135) & (B / np.maximum(G, 1) > job.get("maskBG", 0.7)) & (sat < job.get("maskSat", 0.3))
m = ndimage.binary_opening(m, iterations=1)
m[-30:, :] = False
dt = ndimage.distance_transform_edt(~m) / k  # metres to nearest pavement

def apply(p, P):
    if len(p) == 6:
        return np.stack([p[0] * P[:, 0] + p[1] * P[:, 1] + p[2], p[3] * P[:, 0] + p[4] * P[:, 1] + p[5]], 1)
    w = p[6] * P[:, 0] + p[7] * P[:, 1] + 1
    return np.stack([(p[0] * P[:, 0] + p[1] * P[:, 1] + p[2]) / w, (p[3] * P[:, 0] + p[4] * P[:, 1] + p[5]) / w], 1)

def cost(p, P, clip):
    M = apply(p, P)
    ix = np.clip(((M[:, 0] + half) * k).astype(int), 0, N - 1); iy = np.clip(((M[:, 1] + half) * k).astype(int), 0, N - 1)
    return np.minimum(dt[iy, ix], clip).mean()

pts = np.array(job["pts"], float)
A = np.c_[pts[:, :2], np.ones(len(pts))]
a = np.linalg.lstsq(A, pts[:, 2], rcond=None)[0]; b = np.linalg.lstsq(A, pts[:, 3], rcond=None)[0]
p = np.r_[a, b]
print("init cost", cost(p, P, 15), "ctrl resid", np.round(np.hypot(*(apply(p, pts[:, :2]) - pts[:, 2:]).T), 1).tolist())
# scale parameters so the optimiser steps are comparable
# "refine": false keeps the control-point fit alone (a photo whose roads are gravel under trees gives
# the chamfer no clean pavement to pull towards).
for clip in ((25, 12, 6) if job.get("refine", True) else ()):
    sc = np.array([1e-3, 1e-3, 1, 1e-3, 1e-3, 1])
    r = optimize.minimize(lambda q: cost(q * sc, P, clip), p / sc, method="Powell", options={"maxiter": 20000, "xtol": 1e-4, "ftol": 1e-6})
    p = r.x * sc
    print("clip", clip, "cost", round(cost(p, P, clip), 3), "share within 2 m", round(float((cost_d := np.minimum(dt[np.clip(((apply(p,P)[:,1]+half)*k).astype(int),0,N-1), np.clip(((apply(p,P)[:,0]+half)*k).astype(int),0,N-1)], 99)) .__lt__(2).mean()), 3))
if job.get("model") == "projective":
    q = np.r_[p, 0, 0]
    sc = np.array([1e-3, 1e-3, 1, 1e-3, 1e-3, 1, 1e-7, 1e-7])
    r = optimize.minimize(lambda z: cost(z * sc, P, 6), q / sc, method="Powell", options={"maxiter": 30000})
    p = r.x * sc
    print("projective cost", round(cost(p, P, 6), 3))
print("ctrl resid after", np.round(np.hypot(*(apply(p, pts[:, :2]) - pts[:, 2:]).T), 1).tolist())
json.dump({"p": p.tolist(), "half": half, "crop": job["crop"]}, open(job["out"] + "-fit.json", "w"))
# overlay: picture roads in magenta over the photo
img = nimg.copy(); d = ImageDraw.Draw(img)
M = apply(p, P)
for x, y in M:
    d.point(((x + half) * k, (y + half) * k), fill=(255, 0, 255))
img.save(job["out"] + "-overlay.png")
