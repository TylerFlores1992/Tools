# First Landing from OpenStreetMap (round 47a) — the worksheet

Run from anywhere, in order (`A` = an analysis file in a scratch folder next to `labels.json`;
`CM` = `studio/campground-maps`; lanes.py needs scipy, from `.cache/py`):

1. `python3 -I fl.py CM A/fl-analysis.json` — reads OSM (`CM/.cache/osm-fl/map-r47.osm`, one API read
   of the bbox in the hand file's sources, 2026-12-08), each loop's robust affine of the map's labels onto
   OSM's points, nearest OSM lane per site.
2. `python3 -I loo.py A/fl-analysis.json` — the two leave-one-out local fits and the agreement test.
3. `python3 lanes.py CM A/fl-analysis.json` — lane distances (the lanes themselves were checked by eye
   over the relief, `render.py`; the smoothness share it prints was too strict for gravel lanes and is not used).
4. `python3 -I make_hand.py CM A/fl-analysis.json 9,10 ""` — writes `CM/hand/va-first-landing.json`
   (9 and 10, west of the lidar, checked over the NAIP photo).

`labels.json`: the map's label positions (PDF points, page 1): the text layer from the staging file,
plus 14 read by eye off a 300 dpi render (`eye`; 3 and 4 replace text-layer hits that were other numbers).
