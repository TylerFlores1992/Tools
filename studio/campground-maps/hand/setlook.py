# python3 -I setlook.py <repo> <key> <call> <note> [<firstLook for spec> [<note appended to spec result>]]
import sys, json
repo, key, call, note = sys.argv[1:5]
p = f"{repo}/src/lab/camphawk/round2/maps/first-look/usd-hand.json"
j = json.load(open(p)); j["looks"][f"usd-{key}"] = {"call": call, "note": note}
json.dump(j, open(p, "w"), indent=1); open(p, "a").write("\n")
if len(sys.argv) > 5:
    p = f"{repo}/studio/campground-maps/specs/usd-hand.json"
    j = json.load(open(p))
    for c in j["campgrounds"]:
        if c["key"] == key:
            c.setdefault("result", {})["firstLook"] = sys.argv[5]
            if len(sys.argv) > 6: c["result"]["note"] = (c["result"].get("note", "") + " " + sys.argv[6]).strip()
    for k in ("notReached",):
        j.get(k, {}).pop(key, None)
    json.dump(j, open(p, "w"), indent=1); open(p, "a").write("\n")
