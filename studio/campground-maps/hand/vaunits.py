# Virginia's site-specific list (PDF text, -layout) → units JSON shaped like dump.mjs output.
#   python3 -I vaunits.py <spec.txt> <facility-id> <out.json>
import sys, re, json
units = []
for l in open(sys.argv[1]):
    m = re.match(r"\s+([A-Z]?\d{1,3}[A-Z]?)\s+(\S.*)$", l)
    if not m or not re.search(r"(Gravel|Dirt|Paved|Asphalt|Grass|Sand)", l, re.I): continue
    code, rest = m.group(1), m.group(2)
    tent = "Tent Only" in rest
    elec = re.search(r"\d{2}(/\d{2})*\s*amp", rest)
    typ = "Tent" if tent else ("Electric & Water" if elec else "Standard")
    units.append({"code": code, "type": typ})
seen = set(); units = [u for u in units if not (u["code"] in seen or seen.add(u["code"]))]
json.dump({"facility": {"id": int(sys.argv[2])}, "units": units}, open(sys.argv[3], "w"))
print(len(units), "units;", sum(u["type"] == "Tent" for u in units), "tent")
