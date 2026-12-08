# Hand-placed state-park sites (Arizona, Virginia)

Arizona's booking portal gives every unit 0.0 and Virginia's unit list answers 403 from a session
container, so these campgrounds' sites are placed by hand over the USDA NAIP photo, using the
state's own park map to tell which pad has which number (owner approved, 2026-12-08). A site goes on
the map only where the photo shows a pad and the state's map makes its number unambiguous. Every
other unit stays unplaced. A map with under about 70% of its sites placed stays held.

- `<key>.json`: what the build reads (`build-usd.mjs`, route `hand`, `specs/usd-hand.json`). Each
  site has its portal `code`, `facility`, `at` [lon, lat], `m` (metres in the worksheet frame, which
  is in `frame`), `how` it was placed, and `labelPx`, where its number sits on the PDF render. `left`
  lists every unit not placed, with the reason. `sources` names each map and list with its URL and
  read date. The map credits say "placed by hand ... (approximate)".
- `work/<key>*.job.json`: the worksheet each file came from: PDF render crop, control points, the
  fit's settings, moves made by hand (map metres) and units left out.

## How a campground is placed (about 20-60 minutes each, measured 2026-12-08)
1. Download the state's park map PDF (Arizona's are linked from `azstateparks.com/<park>/explore/maps`)
   and render the campground page at 300-400 dpi (`pdftoppm`). Its text layer (`pdftotext -bbox`)
   gives every site number's exact position.
2. Make a blank frame (`georef.mjs frame`) and get the NAIP photo under it with `aerial-grid.mjs`
   (step 100000 = no grid lines).
3. `python3 -I hand/register.py <job>`: 4-6 rough control points (picture px to map metres, read off
   a gridded photo), then a chamfer fit of the map's grey road pixels onto the photo's pavement.
   It writes an overlay. If under about 70% of road pixels land within 2 m, the inset is schematic:
   fit each loop on its own (one job per loop) or place by hand.
4. `python3 -I hand/place.py <job> <bbox.html> <dpi> <codes.json>`: each label goes to the
   nearest road pixel it labels (spur end or pull-through), then through the fit, a local shift, and
   a snap to pavement within 4 m. `regions` in the job separate two loops numbered from 1 on one
   inset (Catalina A and B).
5. `python3 -I hand/check.py`: the photo with every number on it. **Look at every site.** Move a
   wrong one by hand (job `moves`, map metres). Leave out any number you can't match to a pad (job
   `leave`, with the reason), and any loop whose inset doesn't match the photo.
6. `python3 -I hand/finish.py <job> <frame> <units…> hand/<key>.json`, add the campground to
   `specs/usd-hand.json`, build, and check the built map over the photo (`aerial-grid.mjs`).

The Python needs numpy, scipy and Pillow (the lidar cache `.cache/py` has them).
