# Leave-one-out local affine per site: fit from the K nearest (by map label) other sites, then predict
# this site's ground position from its own label. Variant "loop": neighbours from the same loop only;
# variant "all": neighbours from any loop (the map is one picture; for a site at a loop's edge).
# Agreement test (fixed before results): the site's own OSM point is the nearest OSM point to the
# prediction, within 25 m, and unambiguous (the next nearest is >= 1.25x as far, or own <= 5 m).
import json, sys, numpy as np
d = json.load(open(sys.argv[1]))
labels = json.load(open(sys.argv[1].rsplit("/", 1)[0] + "/labels.json"))["labels"]
K = 8
def fit(P, Q):
    A = np.hstack([P, np.ones((len(P), 1))]); M, *_ = np.linalg.lstsq(A, Q, rcond=None); return M
S = d["sites"]
by = {}
for c, s in S.items():
    if "resid" in s: by.setdefault(s["facility"], []).append(c)
lab = {}
for fac, cs in by.items():
    cen = np.mean([labels[x][0] for x in cs if len(labels[x]) == 1], axis=0)
    for c in cs:
        lab[c] = labels[c][0] if len(labels[c]) == 1 else min(labels[c], key=lambda l: np.hypot(*(np.array(l) - cen)))
allp = [c for c in S if "m" in S[c]]
def predict(c, pool):
    others = sorted((x for x in pool if x != c), key=lambda x: np.hypot(*(np.array(lab[x]) - np.array(lab[c]))))[:K]
    P = np.array([lab[x] for x in others]); Q = np.array([S[x]["m"] for x in others])
    M = fit(P, Q)
    r = np.hypot(*(np.hstack([P, np.ones((len(P), 1))]) @ M - Q).T)
    keep = np.argsort(r)[:K - 2]; M = fit(P[keep], Q[keep])
    pr = np.array([*lab[c], 1]) @ M
    dist = sorted((float(np.hypot(*(np.array(S[x]["m"]) - pr))), x) for x in allp)
    own = float(np.hypot(*(pr - np.array(S[c]["m"]))))
    second = next(dd for dd, x in dist if x != c)
    ok = dist[0][1] == c and own <= 25 and (second >= 1.25 * own or own <= 5)
    return {"pred": [round(float(v), 1) for v in pr], "own": round(own, 1), "nearest": dist[0][1], "second": round(second, 1), "ok": ok}
for fac, cs in by.items():
    for c in cs:
        S[c]["labelPx"] = lab[c]
        a = predict(c, cs); b = predict(c, list(lab))
        S[c]["fitLoop"] = a; S[c]["fitAll"] = b
        S[c]["loo"] = a["pred"]; S[c]["looR"] = a["own"]
        pr = np.array(S[c]["fit"])  # the loop's one robust affine (fl.py, r46's cross-check)
        dist = sorted((float(np.hypot(*(np.array(S[x]["m"]) - pr))), x) for x in allp)
        own = float(np.hypot(*(pr - np.array(S[c]["m"])))); second = next(dd for dd, x in dist if x != c)
        g = {"own": round(own, 1), "nearest": dist[0][1], "second": round(second, 1), "ok": dist[0][1] == c and own <= 25 and (second >= 1.25 * own or own <= 5)}
        S[c]["fitGlobal"] = g
        S[c]["agree"] = "loop" if a["ok"] else "all" if b["ok"] else "global" if g["ok"] else None
json.dump(d, open(sys.argv[1], "w"), indent=1)
for fac, cs in sorted(by.items()):
    print(fac, len(cs), "loop-ok", sum(S[c]["agree"] == "loop" for c in cs), "all-ok", sum(S[c]["agree"] == "all" for c in cs),
          "no:", sorted([c for c in cs if not S[c]["agree"]], key=int), "via all:", sorted([c for c in cs if S[c]["agree"] == "all"], key=int), "via global:", sorted([c for c in cs if S[c]["agree"] == "global"], key=int))
