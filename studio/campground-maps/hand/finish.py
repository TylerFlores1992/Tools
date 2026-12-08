# Worksheet + placed labels → the committed hand-placed sites file the build reads.
#   python3 -I finish.py <job.json> <frame.json> <units.json>[,<units.json>…] <out.json>
# job adds: "key", "state", "name", "place", "facilities": [{id, loop}], "sources": [{name, url, read, use}],
#   "moves": {"<code>": [x, y] (map metres, read off the photo)}, "leave": {"<code>": "why"}, "by", "placed", "codeOf": "pad2"|"same"
import sys, json
job = json.load(open(sys.argv[1])); frame = json.load(open(sys.argv[2]))
units = []
for f in sys.argv[3].split(","):
    if f:
        d = json.load(open(f)); units += [dict(u, facility=d["facility"]["id"]) for u in d["units"]]
sites = {s["code"]: s for o in job.get("outs", [job.get("out")]) for s in json.load(open(o + "-sites.json"))}
fr = frame["frame"]; w, s_, e, n = frame["bbox"]
lon = lambda x: w + (x - fr["x"]) / fr["w"] * (e - w)
lat = lambda y: n - (y - fr["y"]) / fr["h"] * (n - s_)
moves = job.get("moves", {}); leave = job.get("leave", {})
out, left = [], []
norm = lambda c: c.lstrip("0") or "0"
for u in units:
    c = u["code"]; k = norm(c)
    if c in leave or k in leave:
        left.append({"code": c, "why": leave.get(c) or leave[k]}); continue
    if k in moves or c in moves:
        m = moves.get(k) or moves[c]; how = "moved by hand to the pad the photo shows"
    elif k in sites or c in sites:
        k = k if k in sites else c
        m = sites[k]["m"]; how = "label" if sites[k]["snapM"] <= 4 else "label (not on pavement)"
    else:
        left.append({"code": c, "why": "no label for it was read on the park map"}); continue
    rec = {"code": c, "facility": u["facility"], "at": [round(lon(m[0]), 6), round(lat(m[1]), 6)], "m": m, "how": how}
    if k in sites: rec["labelPx"] = sites[k]["labelPx"]
    out.append(rec)
doc = {
    "version": 1, "key": job["key"], "state": job["state"], "name": job["name"], "place": job.get("place"),
    "facilities": job["facilities"], "placed": job["placed"], "by": job["by"],
    "photo": "USDA NAIP via USGS The National Map (public domain)",
    "sources": job["sources"],
    "method": job.get("method", "Each number's label on the park map (its PDF text layer) was carried to the ground through a fit of the map's drawn roads onto the photo's pavement (hand/register.py), set on the nearest pad, and every one was checked over the photo; a pad the check found wrong was moved by hand (`how`)."),
    "fit": job.get("fitNote", ""),
    "frame": {"bbox": frame["bbox"], "frame": fr},
    "sites": out, "left": left,
}
json.dump(doc, open(sys.argv[4], "w"), indent=1)
print(len(out), "placed of", len(units), "; left", len(left), [l["code"] for l in left])
