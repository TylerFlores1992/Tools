# Site numbers from a park map PDF's text layer → ground, through register.py's fit.
#   python3 -I place.py <job.json> <bbox.html> <page-dpi> <codes.json|-> [localR=40]
# Each label: its centre (PDF px) → the nearest grey road pixel of the picture (the spur or pull-through
# it labels) → global fit → a local shift (picture roads within localR m matched to the photo's
# pavement) → snapped to the photo's nearest pavement within 4 m. Writes <out>-sites.json and
# <out>-sites.png (numbers over the photo) for a person to check every one.
import sys, json, re, html
sys.path.insert(0, "/home/user/Tools/studio/campground-maps/.cache/py")
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

job = json.load(open(sys.argv[1])); fit = json.load(open(job["out"] + "-fit.json"))
words = re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]+)</word>', open(sys.argv[2]).read())
s = float(sys.argv[3]) / 72
codes = None if sys.argv[4] == "-" else set(json.load(open(sys.argv[4])))
localR = float(sys.argv[5]) if len(sys.argv) > 5 else 40
x0, y0, x1, y1 = job["crop"]
pic = np.asarray(Image.open(job["pic"]).convert("RGB")).astype(int)
sub = pic[y0:y1, x0:x1]
lo, hi = job.get("roadGrey", [100, 140])
road = (abs(sub[..., 0] - sub[..., 1]) < 6) & (abs(sub[..., 1] - sub[..., 2]) < 6) & (sub[..., 0] >= lo) & (sub[..., 0] < hi)
road = ndimage.binary_opening(road, iterations=1)
_, (iy, ix) = ndimage.distance_transform_edt(~road, return_indices=True)
ry, rx = np.nonzero(road); RP = np.stack([rx + x0, ry + y0], 1).astype(float)

p = np.array(fit["p"]); half = fit["half"]
def apply(P):
    P = np.atleast_2d(P)
    if len(p) == 6: return np.stack([p[0] * P[:, 0] + p[1] * P[:, 1] + p[2], p[3] * P[:, 0] + p[4] * P[:, 1] + p[5]], 1)
    w = p[6] * P[:, 0] + p[7] * P[:, 1] + 1
    return np.stack([(p[0] * P[:, 0] + p[1] * P[:, 1] + p[2]) / w, (p[3] * P[:, 0] + p[4] * P[:, 1] + p[5]) / w], 1)
RM = apply(RP)

nimg = Image.open(job["naip"]).convert("RGB"); n = np.asarray(nimg).astype(float)
N = n.shape[1]; k = N / (2 * half)
R, G, B = n[..., 0], n[..., 1], n[..., 2]
L = (R + G + B) / 3; mx, mn = n.max(-1), n.min(-1); sat = (mx - mn) / np.maximum(mx, 1)
m = (L > 70) & (L < 135) & (B / np.maximum(G, 1) > job.get("maskBG", 0.7)) & (sat < job.get("maskSat", 0.3))
m = ndimage.binary_opening(m, iterations=1); m[-30:, :] = False
dt, (niy, nix) = ndimage.distance_transform_edt(~m, return_indices=True)
dt = dt / k
def look(M):
    jx = np.clip(((M[:, 0] + half) * k).astype(int), 0, N - 1); jy = np.clip(((M[:, 1] + half) * k).astype(int), 0, N - 1)
    return dt[jy, jx]

def inside(x, y, poly):
    """Ray casting: is the point inside the polygon (picture px)?"""
    hit = False
    for i in range(len(poly)):
        (ax, ay), (bx, by) = poly[i], poly[i - 1]
        if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay): hit = not hit
    return hit

out = []
for a, b, c, d, t in words:
    t = html.unescape(t).strip()
    if not re.fullmatch(job.get("codeRe", r"[A-Z]?\d{1,3}[A-Z]?"), t): continue
    cx, cy = (float(a) + float(c)) / 2 * s, (float(b) + float(d)) / 2 * s
    if not (x0 <= cx < x1 and y0 <= cy < y1): continue
    # Labels that aren't campsites (circled cabin numbers): the job's "exclude" polygons drop them.
    if any(inside(cx, cy, poly) for poly in job.get("exclude", [])): continue
    # Two loops numbered from 1 on one inset (Catalina's A and B): the label's region names its loop.
    if job.get("regions"):
        reg = next((r for r in job["regions"] if inside(cx, cy, r["poly"])), None)
        if reg is None: continue
        t = reg["prefix"] + t.zfill(reg.get("pad", 0))
    if codes is not None and t not in codes: continue
    lx, ly = int(cx - x0), int(cy - y0)
    tip = np.array([ix[ly, lx] + x0, iy[ly, lx] + y0], float)
    gap_px = float(np.hypot(*(tip - [cx, cy])))
    g = apply(tip)[0]
    near = RM[np.hypot(*(RM - g).T) < localR]
    best = (np.minimum(look(near), 6).mean(), 0.0, 0.0)
    for dx in np.arange(-10, 10.5, 0.5):
        for dy in np.arange(-10, 10.5, 0.5):
            cst = np.minimum(look(near + [dx, dy]), 6).mean()
            if cst < best[0] - 1e-9: best = (cst, dx, dy)
    gl = g + [best[1], best[2]]
    jx, jy = int((gl[0] + half) * k), int((gl[1] + half) * k)
    snap = dt[jy, jx]
    if snap <= 4: gs = np.array([nix[jy, jx] / k - half, niy[jy, jx] / k - half])
    else: gs = gl
    out.append({"code": t, "labelPx": [round(cx, 1), round(cy, 1)], "tipPx": tip.tolist(), "labelToTipPx": round(gap_px, 1),
                "global": np.round(g, 1).tolist(), "shift": [best[1], best[2]], "localCost": round(best[0], 2),
                "snapM": round(float(snap), 1), "m": np.round(gs, 1).tolist()})
# A number printed more than once (a cabin marker, a symbol glyph): keep the label nearest its road.
best = {}
for o in out:
    if o["code"] not in best or o["labelToTipPx"] < best[o["code"]]["labelToTipPx"]: best[o["code"]] = o
dropped = [o for o in out if best[o["code"]] is not o]
out = sorted(best.values(), key=lambda o: (len(o["code"]), o["code"]))
json.dump(out, open(job["out"] + "-sites.json", "w"), indent=0)
seen = {o["code"]: 1 for o in out}
print(len(out), "sites;", len(dropped), "duplicate labels dropped:", [(o["code"], o["labelToTipPx"]) for o in dropped])
if codes: print("not found on the map:", sorted(codes - set(seen), key=lambda c: (len(c), c)))
img = nimg.copy(); dr = ImageDraw.Draw(img)
for o in out:
    X, Y = (o["m"][0] + half) * k, (o["m"][1] + half) * k
    dr.ellipse((X - 3, Y - 3, X + 3, Y + 3), outline=(255, 0, 255), width=2)
    dr.text((X + 4, Y - 6), o["code"], fill=(255, 255, 0), stroke_width=2, stroke_fill=(0, 0, 0))
img.save(job["out"] + "-sites.png")
