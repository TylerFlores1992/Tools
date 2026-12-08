# python3 -I addcg.py <repo> '<campground json>'  → appends (or replaces by key) in specs/usd-hand.json
import sys, json
p = f"{sys.argv[1]}/studio/campground-maps/specs/usd-hand.json"
j = json.load(open(p)); cg = json.loads(sys.argv[2])
j["campgrounds"] = [c for c in j["campgrounds"] if c["key"] != cg["key"]] + [cg]
j.get("notReached", {}).pop(cg["key"], None)
json.dump(j, open(p, "w"), indent=1); open(p, "a").write("\n")
