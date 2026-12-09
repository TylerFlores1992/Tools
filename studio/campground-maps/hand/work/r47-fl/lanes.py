# Lane confirmation from the lidar relief: a lane is a band whose relief is smooth (low local spread).
# For each site: walk the nearest OSM lane +-10 m around its foot point every 1 m; at each step take the
# smoothest cell within +-2 m across; the lane shows where that is under the threshold. Also for every OSM
# lane way: share of its length that shows (for the road trace).
import json, sys, math
import numpy as np
from PIL import Image
from scipy.ndimage import uniform_filter
cm, an = sys.argv[1:3]
d = json.load(open(an))
st = json.load(open(f"{cm}/hand/work/va-first-landing.staging.json")); fr = st["frame"]["frame"]
R = np.asarray(Image.open(f"{cm}/.cache/pointcloud/ridb-usd-va-first-landing/relief.png"), dtype=float)
I = np.asarray(Image.open(f"{cm}/.cache/pointcloud/ridb-usd-va-first-landing/intensity.png"), dtype=float)
m1 = uniform_filter(R, 5); m2 = uniform_filter(R * R, 5)
SD = np.sqrt(np.maximum(m2 - m1 * m1, 0))  # 2.5 m window
H, W = R.shape
def sd_at(x, y):
    i, j = int((x - fr["x"]) / 0.5), int((y - fr["y"]) / 0.5)
    return SD[j, i] if 0 <= i < W and 0 <= j < H and I[j, i] != 128 else None
# calibrate: trunk road samples vs random
rng = np.random.default_rng(1)
rand = SD[rng.integers(0, H, 5000), rng.integers(0, W, 5000)]
print("random sd pct 10/25/50", np.percentile(rand, [10, 25, 50]).round(1))
def walk(pts, step=1.0):
    out = []
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        L = math.hypot(bx - ax, by - ay)
        for k in range(int(L / step) + 1):
            t = min(1, k * step / L) if L else 0
            out.append((ax + t * (bx - ax), ay + t * (by - ay), (bx - ax) / (L or 1), (by - ay) / (L or 1)))
    return out
def smooth_across(x, y, ux, uy):
    vals = [sd_at(x - uy * o, y + ux * o) for o in (-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2)]
    vals = [v for v in vals if v is not None]
    return min(vals) if vals else None
trunk = [w for w in d["ways"] if w["hw"] in ("tertiary",)]
tv = [smooth_across(*p) for w in trunk for p in walk(w["m"])]
tv = [v for v in tv if v is not None]
print("tertiary sd pct 50/75/90", np.percentile(tv, [50, 75, 90]).round(1))
TH = float(sys.argv[3]) if len(sys.argv) > 3 else float(np.percentile(tv, 90))
print("threshold", TH)
for wy in d["ways"]:
    s = [smooth_across(*p) for p in walk(wy["m"])]
    s = [v for v in s if v is not None]
    wy["shows"] = round(sum(v < TH for v in s) / len(s), 2) if s else None
    wy["len"] = round(sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(wy["m"], wy["m"][1:])), 1)
ways = d["ways"]
for c, s in d["sites"].items():
    if "m" not in s: continue
    best = None
    for wy in ways:
        for a, b in zip(wy["m"], wy["m"][1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dy * dy
            t = 0 if L2 == 0 else max(0, min(1, ((s["m"][0] - a[0]) * dx + (s["m"][1] - a[1]) * dy) / L2))
            q = (a[0] + t * dx, a[1] + t * dy); dd = math.hypot(s["m"][0] - q[0], s["m"][1] - q[1])
            if best is None or dd < best[0]: best = (dd, wy)
    # walk the way near the site
    pts = [p for p in walk(best[1]["m"]) if math.hypot(p[0] - s["m"][0], p[1] - s["m"][1]) <= best[0] + 10]
    v = [smooth_across(*p) for p in pts]; v = [x for x in v if x is not None]
    s["laneShows"] = round(sum(x < TH for x in v) / len(v), 2) if v else None
    s["laneD"] = round(best[0], 1); s["laneWay"] = best[1]["id"]
json.dump(d, open(an, "w"), indent=1)
print("ways shows:", sorted([(w["id"], w["hw"], w["len"], w["shows"]) for w in ways if w["shows"] is not None], key=lambda t: t[3])[:25])
