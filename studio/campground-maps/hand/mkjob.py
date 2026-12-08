# Build a job from display-px coordinates (inset.py's crop): python3 -I mkjob.py <spec.json>
# spec: {"job": out path, "origin": [x, y], "k": scale, "base": {...job fields...},
#        "pts": [[dx, dy, mx, my]...], "regions": [{"prefix","pad","poly": [[dx,dy]...]}], "exclude": [[[dx,dy]...]], "crop": [dx0,dy0,dx1,dy1]}
import sys, json
s = json.load(open(sys.argv[1])); ox, oy = s["origin"]; k = s["k"]
f = lambda p: [round(ox + p[0] * k, 1), round(oy + p[1] * k, 1)]
j = dict(s["base"])
j["pts"] = [f(p[:2]) + p[2:] for p in s["pts"]]
if "regions" in s: j["regions"] = [dict(r, poly=[f(p) for p in r["poly"]]) for r in s["regions"]]
if "exclude" in s: j["exclude"] = [[f(p) for p in poly] for poly in s["exclude"]]
if "crop" in s: a = f(s["crop"][:2]); b = f(s["crop"][2:]); j["crop"] = [int(a[0]), int(a[1]), int(b[0]), int(b[1])]
json.dump(j, open(s["job"], "w"), indent=1)
print("wrote", s["job"])
