# r47: First Landing from OSM camp_pitch points, checked against Virginia's map numbering (per-loop affine)
# and the lidar lanes. Writes r47/fl-analysis.json.
import json, sys, math, xml.etree.ElementTree as ET
import numpy as np
from PIL import Image

CM = sys.argv[1]  # studio/campground-maps
OUT = sys.argv[2]
st = json.load(open(f"{CM}/hand/work/va-first-landing.staging.json"))
fr = st["frame"]["frame"]; w, s, e, n = st["frame"]["bbox"]
X = lambda lon: fr["x"] + (lon - w) / (e - w) * fr["w"]
Y = lambda lat: fr["y"] + (n - lat) / (n - s) * fr["h"]

root = ET.parse(f"{CM}/.cache/osm-fl/map-r47.osm").getroot()
nodes = {}
pitches = {}
named = []
for nd in root.iter("node"):
    lon, lat = float(nd.get("lon")), float(nd.get("lat"))
    nodes[nd.get("id")] = (lon, lat)
    t = {x.get("k"): x.get("v") for x in nd.findall("tag")}
    if t.get("tourism") == "camp_pitch":
        if t.get("ref"):
            pitches.setdefault(t["ref"], []).append({"id": nd.get("id"), "ll": (lon, lat), "m": (X(lon), Y(lat))})
        else:
            named.append({"name": t.get("name"), "ll": (lon, lat), "m": (X(lon), Y(lat))})
LANE = {"residential", "service", "unclassified", "track", "tertiary"}
ways = []
for wy in root.iter("way"):
    t = {x.get("k"): x.get("v") for x in wy.findall("tag")}
    h = t.get("highway")
    if h in LANE and t.get("service") != "parking_aisle":
        pts = [nodes[x.get("ref")] for x in wy.findall("nd") if x.get("ref") in nodes]
        ways.append({"id": wy.get("id"), "hw": h, "name": t.get("name"), "ll": pts, "m": [(X(a), Y(b)) for a, b in pts]})

# lidar rasters (0.5 m, frame origin)
I = np.asarray(Image.open(f"{CM}/.cache/pointcloud/ridb-usd-va-first-landing/intensity.png"), dtype=float)
R = np.asarray(Image.open(f"{CM}/.cache/pointcloud/ridb-usd-va-first-landing/relief.png"), dtype=float)
H, W = I.shape
def px(m):
    return ((m[0] - fr["x"]) / 0.5, (m[1] - fr["y"]) / 0.5)
def inlidar(m):
    i, j = px(m); return 0 <= i < W and 0 <= j < H and I[int(j), int(i)] != 128 or False

def seg_dist(p, a, b):
    ax, ay = a; bx, by = b; dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L))
    q = (ax + t * dx, ay + t * dy)
    return math.hypot(p[0] - q[0], p[1] - q[1]), q, (dx, dy)

def lane_profile(q, d):
    """Across-lane intensity/relief contrast at q (metres) perpendicular to direction d: centre band vs shoulders."""
    L = math.hypot(*d) or 1; nx, ny = -d[1] / L, d[0] / L; ux, uy = d[0] / L, d[1] / L
    def samp(arr, off):
        vals = []
        for along in (-3, -1.5, 0, 1.5, 3):
            for o in off:
                x, y = q[0] + nx * o + ux * along, q[1] + ny * o + uy * along
                i, j = px((x, y))
                if 0 <= i < W and 0 <= j < H: vals.append(arr[int(j), int(i)])
        return np.array(vals)
    c = samp(I, (-1.0, 0, 1.0)); sh = samp(I, (-7, -6, 6, 7))
    rc = samp(R, (-1.0, 0, 1.0)); rs = samp(R, (-7, -6, 6, 7))
    if len(c) < 5 or len(sh) < 5: return None
    return {"int_c": float(np.median(c)), "int_sh": float(np.median(sh)), "relief_sd_c": float(rc.std()), "relief_sd_sh": float(rs.std())}

def nearest_lane(m):
    best = None
    for wy in ways:
        for a, b in zip(wy["m"], wy["m"][1:]):
            d, q, dv = seg_dist(m, a, b)
            if best is None or d < best[0]: best = (d, q, dv, wy)
    return best

# loops
units = st["units"]
fac_of = {u["code"]: u["facility"] for u in units}
loops = {}
for u in units: loops.setdefault(u["facility"], []).append(u["code"])
labels = json.load(open(OUT.rsplit("/", 1)[0] + "/labels.json"))["labels"]

def affine_fit(P, Q):
    A = np.hstack([P, np.ones((len(P), 1))])
    M, *_ = np.linalg.lstsq(A, Q, rcond=None)
    return M
def apply(M, P): return np.hstack([P, np.ones((len(P), 1))]) @ M

result = {"sites": {}, "loops": {}, "named": named}
for fac, codes in loops.items():
    pairs = []
    for c in codes:
        if c in labels and c in pitches:
            pairs.append((c, labels[c], pitches[c]))
    # first pass: first label / first point; then pick the label/point candidate nearest the fit
    P = np.array([p[1][0] for p in pairs]); Q = np.array([p[2][0]["m"] for p in pairs])
    M = affine_fit(P, Q)
    for it in range(3):
        chosen = []
        for c, labs, pts in pairs:
            bestc = min(((np.hypot(*(apply(M, np.array([l]))[0] - np.array(p["m"]))), l, p) for l in labs for p in pts), key=lambda t: t[0])
            chosen.append((c, bestc[1], bestc[2], bestc[0]))
        P = np.array([x[1] for x in chosen]); Q = np.array([x[2]["m"] for x in chosen])
        M = affine_fit(P, Q); r = np.hypot(*(apply(M, P) - Q).T)
        keep = r <= np.percentile(r, 80)
        M = affine_fit(P[keep], Q[keep])
    r = np.hypot(*(apply(M, P) - Q).T)
    result["loops"][fac] = {"n": len(chosen), "median": float(np.median(r)), "p80": float(np.percentile(r, 80))}
    for (c, lab, pt, _), rr in zip(chosen, r):
        fit = apply(M, np.array([lab]))[0]
        nl = nearest_lane(pt["m"])
        prof = lane_profile(nl[1], nl[2]) if nl else None
        # nearest-neighbour ordering check: map's 2 nearest labels among OSM's 4 nearest points (same loop)
        others = [x for x in chosen if x[0] != c]
        lab_nn = sorted(others, key=lambda x: np.hypot(*(np.array(x[1]) - np.array(lab))))[:2]
        osm_nn = sorted(others, key=lambda x: np.hypot(*(np.array(x[2]["m"]) - np.array(pt["m"]))))[:4]
        nb = all(x[0] in [y[0] for y in osm_nn] for x in lab_nn)
        result["sites"][c] = {"facility": fac, "osm": pt["id"], "ll": pt["ll"], "m": [round(v, 1) for v in pt["m"]],
                              "fit": [round(float(v), 1) for v in fit], "resid": round(float(rr), 1), "nb": nb,
                              "inLidar": bool(inlidar(pt["m"])),
                              "laneD": round(nl[0], 1) if nl else None, "lane": {"way": nl[3]["id"], "hw": nl[3]["hw"], "name": nl[3]["name"]} if nl else None,
                              "laneQ": [round(v, 1) for v in nl[1]] if nl else None, "prof": prof}
    for c in codes:
        if c not in result["sites"]:
            result["sites"][c] = {"facility": fac, "missing": ("no map label" if c not in labels else "") + (" no osm" if c not in pitches else ""),
                                  **({"osm": pitches[c][0]["id"], "ll": pitches[c][0]["ll"], "m": [round(v, 1) for v in pitches[c][0]["m"]], "inLidar": bool(inlidar(pitches[c][0]["m"]))} if c in pitches else {})}
            if c in pitches:
                nl = nearest_lane(pitches[c][0]["m"])
                result["sites"][c].update({"laneD": round(nl[0], 1), "laneQ": [round(v, 1) for v in nl[1]], "lane": {"way": nl[3]["id"], "hw": nl[3]["hw"]}, "prof": lane_profile(nl[1], nl[2])})
result["ways"] = [{"id": wy["id"], "hw": wy["hw"], "name": wy["name"], "m": [[round(a, 1), round(b, 1)] for a, b in wy["m"]], "ll": wy["ll"]} for wy in ways]
result["extraPitchRefs"] = sorted(set(pitches) - set(fac_of), key=lambda x: (len(x), x))
json.dump(result, open(OUT, "w"), indent=1)
print(json.dumps(result["loops"], indent=0))
print("named", [(x["name"], [round(v) for v in x["m"]]) for x in named])
print("extra refs", result["extraPitchRefs"])
