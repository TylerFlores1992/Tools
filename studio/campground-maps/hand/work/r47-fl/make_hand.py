# r47: the committed hand file hand/va-first-landing.json from the analysis (OSM points that agree with
# Virginia's map numbering and sit next to a lidar-visible lane).
#   python3 -I make_hand.py <cm> <analysis.json> <naip-ok codes, comma> <naip-no codes, comma>
import json, sys
cm, an = sys.argv[1:3]
naip_ok = set(filter(None, sys.argv[3].split(","))) if len(sys.argv) > 3 else set()
naip_no = set(filter(None, sys.argv[4].split(","))) if len(sys.argv) > 4 else set()
d = json.load(open(an)); S = d["sites"]
st = json.load(open(f"{cm}/hand/work/va-first-landing.staging.json"))
eye = json.load(open(an.rsplit("/", 1)[0] + "/labels.json"))["eye"]
LANE_M = 20
FLAG = set("104 114 116 117 67 73 77 80 87 91 93 95 97 98 143 155 161 64 171 175 177 180 191 196 3 4 5 28 31".split())
sites, left = [], []
for u in st["units"]:
    c = u["code"]; s = S.get(c)
    if s is None or "m" not in s:
        left.append({"code": c, "why": "OpenStreetMap has no point for it"}); continue
    if "numbering" not in s:
        left.append({"code": c, "why": "no number on Virginia's map for it"}); continue
    if not s["numbering"]["agree"]:
        F = {k: s[k] for k in ("fitLoop", "fitAll", "fitGlobal")}
        other = sorted({F[k]["nearest"] for k in F if F[k]["nearest"] != c})
        own = min(F[k]["own"] for k in F)
        why = (f"Virginia's map puts {c} nearer OpenStreetMap's {', '.join(other)} than its {c}" if other else
               f"Virginia's map puts {c} {own:.0f} m or more from OpenStreetMap's {c}" if own > 25 else
               f"Virginia's map puts {c} about as near a neighbouring OpenStreetMap point as its {c} (too close to call)") + " (numbering doesn't resolve)"
        left.append({"code": c, "why": why}); continue
    if s["laneD"] > LANE_M:
        left.append({"code": c, "why": f"OpenStreetMap's point is {s['laneD']:.1f} m from the nearest lane the lidar shows (over {LANE_M} m)"}); continue
    if not s.get("inLidar"):
        if c in naip_no or c not in naip_ok:
            left.append({"code": c, "why": "west of the lidar, and the NAIP photo shows neither the lane beside it nor a pad (under canopy)"}); continue
    ok = [k for k in ("fitLoop", "fitAll", "fitGlobal") if s[k]["nearest"] == c and s[k]["own"] <= 25]
    own = min(s[k]["own"] for k in ok)
    how = (f"OpenStreetMap's point {c}; Virginia's map numbering agrees ({len(ok)} of 3 fits put its label nearest this point, best {own:.0f} m"
           + (", label read by eye: not in the map's text layer" if c in eye else "") + f"); {s['laneD']:.0f} m from a lane the "
           + ("lidar shows" if s.get("inLidar") else "OSM draws, under canopy on the photo; west of the lidar, so checked over NAIP, which shows a sandy clearing at the point") + " (approximate)")
    rec = {"code": c, "facility": u["facility"], "at": [round(s["ll"][0], 7), round(s["ll"][1], 7)], "m": s["m"], "how": how,
           "labelPx": s["labelPx"], "osm": f"node/{s['osm']}"}
    sites.append(rec)
srcs = [x for x in st["sources"] if "OpenStreetMap" not in x["name"]]
srcs[1] = dict(srcs[1], use="which number is which: each OpenStreetMap point kept only where the map's label, carried through a fit, lands nearest it (an illustration, not to scale; labels for 3, 4, 7, 8, 16, 22, 29, 172, 181, 189, 194, 201, 202, 205 read by eye off the 300 dpi render, the rest from the text layer)")
srcs[3] = dict(srcs[3], use="the lanes: every OpenStreetMap lane carrying a kept site checked by eye over the relief (a smooth band); each kept site is within 20 m of one")
srcs.append({"name": "OpenStreetMap contributors' campsite points (ODbL)", "url": "https://api.openstreetmap.org/api/0.6/map?bbox=-76.066,36.910,-76.028,36.934",
             "read": "2026-12-08", "use": "positions: 198 tourism=camp_pitch points with ref numbers (node ids in each site's `osm`); the map shows OSM's points, not pads the photo or lidar shows"})
srcs.append({"name": "USDA NAIP via USGS The National Map (public domain)", "url": "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer",
             "read": "2026-12-08", "use": "the photo under the map; sites 9 and 10 (west of the lidar) checked over it: 9 kept (a clearing at its point), 10 left out"})
doc = {
    "version": 1, "key": "va-first-landing", "state": "VA", "name": st["name"], "place": st["place"],
    "facilities": st["facilities"], "placed": "2026-12-08", "by": "CampHawk (Claude session, round 47a)",
    "photo": "USDA NAIP via USGS The National Map (public domain)",
    "credit": "Sites: Virginia State Parks (reservevaparks.com); positions from OpenStreetMap contributors (ODbL), each checked against Virginia DCR's First Landing campground map and the lanes in USGS 3DEP lidar (approximate).",
    "sources": srcs,
    "method": "Owner approved (round 47a, 2026-12-08): First Landing drawn from OpenStreetMap's numbered campsite points instead of pads (under the pines the lidar doesn't show pads). A point is kept only when (1) Virginia's map agrees on its number: the map's label, carried to the ground through a fit of the map's labels onto OSM's points, lands nearest that point and within 25 m for at least 2 of 3 fits (the loop's one robust affine; a leave-one-out local affine from its 8 nearest labels in the loop; the same from any loop), and at least one of them unambiguously (the next point is 1.25x as far, or it is within 5 m); and (2) it is within 20 m of a lane: an OSM lane checked by eye over the lidar relief. Rules fixed before results. Every loop was then checked over the lidar and photo.",
    "fit": "Per loop the map's labels fit OSM's points with a median of 3.5-10 m in six loops, 17 m Collier and 29 m Kendall (an illustration, not to scale); local fits: median 5-13 m.",
    "frame": st["frame"],
    "units": st["units"],
    "sites": sites, "left": left,
}
json.dump(doc, open(f"{cm}/hand/va-first-landing.json", "w"), indent=1)
by = {}
for x in sites: by[x["facility"]] = by.get(x["facility"], 0) + 1
print("placed", len(sites), "of", len(st["units"]), by)
print("left", len(left)); [print(" ", x["code"], x["why"]) for x in left]
