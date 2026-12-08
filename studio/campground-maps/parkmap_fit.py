"""(studio/campground-maps/parkmap_fit.py) Fit an agency park map's site labels (PDF text layer) to RIDB's site points.

python3 -I studio/campground-maps/parkmap_fit.py <map.json> <park.pdf> <page> [--model sim|affine] [--grid grid.png x0 y0 x1 y1] [--out fit.json]

Reads each number on the page (pdftotext -bbox), matches it to the listing's site names
(leading zeros and a loop letter allowed), and fits label points -> map metres robustly (RANSAC over
every candidate pair; a number printed twice gives two candidates, the fit keeps the consistent one).
Prints the fit, inliers, and every site's residual: a large residual is a RIDB point that disagrees
with the park map. With --grid it also warps the page render onto an aerial-grid.mjs image (same
x0 y0 x1 y1 box) and writes <grid>-pm.png, the park map half over the photo.
"""
import json, re, subprocess, sys, random
sys.path.insert(0, __import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)), ".cache", "py"))
import numpy as np

def words(pdf, page):
    out = subprocess.run(["pdftotext", "-f", str(page), "-l", str(page), "-bbox", pdf, "-"], capture_output=True, text=True).stdout
    for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]+)</word>', out):
        x0, y0, x1, y1 = map(float, m.groups()[:4])
        yield m.group(5).strip(), ((x0 + x1) / 2, (y0 + y1) / 2)

def norm(n):
    n = n.strip().upper().replace(" ", "")
    m = re.fullmatch(r"([A-Z]*)-?0*(\d+)([A-Z]?)", n)
    return (m.group(1), int(m.group(2)), m.group(3)) if m else None

def key_variants(name):
    k = norm(name)
    if not k: return []
    loop, num, suf = k
    v = {f"{loop}{num}{suf}", f"{num}{suf}"}
    return list(v)

def fit(P, Q, model):
    # P: n x 2 page pts, Q: n x 2 metres
    n = len(P)
    if model == "sim":
        A = []; b = []
        for (x, y), (u, v) in zip(P, Q):
            A.append([x, -y, 1, 0]); b.append(u)
            A.append([y, x, 0, 1]); b.append(v)
        p, *_ = np.linalg.lstsq(np.array(A), np.array(b), rcond=None)
        a, c, tx, ty = p
        M = np.array([[a, -c, tx], [c, a, ty]])
    else:
        A = np.c_[P, np.ones(n)]
        mu, *_ = np.linalg.lstsq(A, Q[:, 0], rcond=None)
        mv, *_ = np.linalg.lstsq(A, Q[:, 1], rcond=None)
        M = np.array([mu, mv])
    return M

def apply(M, P):
    P = np.asarray(P, float)
    return P @ M[:, :2].T + M[:, 2]

def main():
    a = sys.argv[1:]
    mapf, pdf, page = a[0], a[1], int(a[2])
    model = a[a.index("--model") + 1] if "--model" in a else "sim"
    tol = float(a[a.index("--tol") + 1]) if "--tol" in a else 12.0
    m = json.load(open(mapf))
    sites = {s["name"]: s["at"] for s in m["sites"] if s.get("at")}
    lookup = {}
    for name in sites:
        for k in key_variants(name):
            lookup.setdefault(k, []).append(name)
    cands = []  # (site name, page pt)
    for w, pt in words(pdf, page):
        k = norm(w)
        if not k: continue
        for kk in {f"{k[0]}{k[1]}{k[2]}", f"{k[1]}{k[2]}"}:
            for name in lookup.get(kk, []):
                cands.append((name, pt))
    cands = list(dict.fromkeys(cands))
    if len(cands) < 4: print("too few labels matched:", len(cands)); return
    P = np.array([c[1] for c in cands]); Q = np.array([sites[c[0]] for c in cands])
    best = None
    random.seed(1)
    idx = list(range(len(cands)))
    for _ in range(4000):
        s = random.sample(idx, 2 if model == "sim" else 3)
        if len({cands[i][0] for i in s}) < len(s): continue
        try: M = fit(P[s], Q[s], model)
        except Exception: continue
        r = np.linalg.norm(apply(M, P) - Q, axis=1)
        inl = [i for i in idx if r[i] < tol]
        # one label per site
        seen = {}
        for i in sorted(inl, key=lambda i: r[i]):
            seen.setdefault(cands[i][0], i)
        score = len(seen)
        if not best or score > best[0] or (score == best[0] and np.median(r[list(seen.values())]) < best[2]):
            best = (score, list(seen.values()), np.median(r[list(seen.values())]))
    inl = best[1]
    M = fit(P[inl], Q[inl], model)
    for _ in range(3):
        r = np.linalg.norm(apply(M, P) - Q, axis=1)
        seen = {}
        for i in sorted([i for i in idx if r[i] < tol], key=lambda i: r[i]): seen.setdefault(cands[i][0], i)
        inl = list(seen.values()); M = fit(P[inl], Q[inl], model)
    r = np.linalg.norm(apply(M, P) - Q, axis=1)
    scale = float(np.sqrt(abs(np.linalg.det(M[:, :2]))))
    print(f"{m['name']}: {len(sites)} sites with points, {len({c[0] for c in cands})} matched to a label, "
          f"{len(inl)} inliers (<{tol} m), median residual {np.median(r[inl]):.1f} m, {scale:.2f} m per pt")
    # per site: the label (closest to its fitted position) and where the park map puts it
    per = {}
    for i, (name, pt) in enumerate(cands):
        if name not in per or r[i] < per[name]["res"]:
            per[name] = {"res": float(r[i]), "pm": [round(v, 1) for v in apply(M, [pt])[0]], "ridb": sites[name], "pt": pt}
    rows = sorted(per.items(), key=lambda kv: -kv[1]["res"])
    print("worst:", ", ".join(f"{k} {v['res']:.0f}" for k, v in rows[:25]))
    nolabel = [s for s in sites if s not in per]
    print("no label on the page:", ", ".join(nolabel) if nolabel else "none")
    out = {"map": mapf, "pdf": pdf, "page": page, "model": model, "M": M.tolist(), "scale": scale,
           "inliers": [cands[i][0] for i in inl], "sites": per, "nolabel": nolabel}
    if "--out" in a: json.dump(out, open(a[a.index("--out") + 1], "w"), indent=1)
    if "--grid" in a:
        g = a.index("--grid"); grid = a[g + 1]; x0, y0, x1, y1 = map(float, a[g + 2:g + 6])
        overlay(pdf, page, M, grid, (x0, y0, x1, y1))

def overlay(pdf, page, M, grid, box, dpi=150):
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    base = grid.rsplit(".", 1)[0]
    subprocess.run(["pdftoppm", "-r", str(dpi), "-png", "-f", str(page), "-l", str(page), "-singlefile", pdf, base + "-page"], check=True)
    pg = Image.open(base + "-page.png").convert("RGB")
    im = Image.open(grid).convert("RGB")
    W, H = im.size; x0, y0, x1, y1 = box
    # grid px -> metres -> page pt -> page px
    sx, sy = (x1 - x0) / W, (y1 - y0) / H
    A = np.array(M)[:, :2]; t = np.array(M)[:, 2]
    Ai = np.linalg.inv(A)
    # metres (u,v) = A pt + t  => pt = Ai (m - t); m = (x0 + px*sx, y0 + py*sy)
    k = dpi / 72
    # page_px = k * Ai @ ([x0 + px sx, y0 + py sy] - t)
    C = k * Ai @ np.diag([sx, sy]); d = k * Ai @ (np.array([x0, y0]) - t)
    warped = pg.transform((W, H), Image.AFFINE, (C[0, 0], C[0, 1], d[0], C[1, 0], C[1, 1], d[1]), resample=Image.BILINEAR, fillcolor=(255, 255, 255))
    Image.blend(im, warped, 0.45).save(base + "-pm.png")
    print("overlay:", base + "-pm.png")

if __name__ == "__main__":
    main()
