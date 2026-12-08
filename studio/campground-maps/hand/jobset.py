# python3 -I jobset.py <job.json> '<json object merged into the job>'  (keys replaced; "facilities+" appends; "leaveRange": [prefix, from, to, pad, why])
import sys, json
j = json.load(open(sys.argv[1])); patch = json.loads(sys.argv[2])
for k, v in patch.items():
    if k == "facilities+": j["facilities"] += [f for f in v if f not in j["facilities"]]
    elif k == "leaveRange":
        p, a, b, pad, why = v
        j.setdefault("leave", {}).update({f"{p}{str(i).zfill(pad)}": why for i in range(a, b + 1)})
    elif k == "leave+": j.setdefault("leave", {}).update(v)
    elif k == "moves+": j.setdefault("moves", {}).update(v)
    else: j[k] = v
json.dump(j, open(sys.argv[1], "w"), indent=1)
print({k: (len(v) if isinstance(v, (dict, list)) else v) for k, v in j.items() if k in ("moves", "leave", "facilities")})
