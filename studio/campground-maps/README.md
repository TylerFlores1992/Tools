# Campground site maps

CampHawk's own campground maps, drawn from public data. Nothing is copied or traced from a
provider's map picture. Plan, research and the per-provider route: `docs/design/campground-maps.md`.

```sh
# 1. RIDB full export (no key, 248 MB zip, ~440 MB unzipped; don't commit it)
curl -LO https://ridb.recreation.gov/downloads/RIDBFullExport_V1_CSV.zip && unzip RIDBFullExport_V1_CSV.zip -d ridb
# 2. Build one campground (RIDB facility id; 232447 is Upper Pines)
node studio/campground-maps/build.mjs ridb 232447
# → src/lab/camphawk/round2/maps/ridb-232447.json (about 45 KB)
```

The script fetches the rest live. Add the campground to `MAPS` in
`src/lab/camphawk/round2/maps/index.ts`.

## The 50-campground sample (2026-10-07)

```sh
# 1. Draw the sample (no network; seeded, so it re-draws exactly) → specs/ridb-sample.json
node studio/campground-maps/sample.mjs ridb
# 2. Build all 50 and run the automatic check on each (NODE_USE_ENV_PROXY=1 in a session container)
NODE_USE_ENV_PROXY=1 node studio/campground-maps/build-sample.mjs ridb
#    → public/private/camphawk/maps/ridb-<id>.json (served to signed-in lab visitors only)
#    → src/lab/camphawk/round2/maps/sample-manifest.json (verdicts, checks, thumbnails)
# 3. Optional: each map over the aerial photo, as PNGs, for a person to judge
node studio/campground-maps/aerial-check.mjs /tmp/aerial public/private/camphawk/maps/ridb-*.json
# Rebuild only some (after adding a trace, say); the rest of the manifest is kept
NODE_USE_ENV_PROXY=1 node studio/campground-maps/build-sample.mjs ridb 233411 10243253
```

The lab's review page is `/private/camphawk/golden-hour/admin/site-maps`. What the sample found
is in `docs/design/campground-maps.md`.

## The rollout: waves (2026-10-08)

The whole procedure is `docs/design/campground-maps-playbook.md` §4-5. The commands:

```sh
# 1. OpenStreetMap extracts, once (and when they're a few weeks old): download, check the MD5,
#    trim to the tags the maps read, keep the region's boundary. ~13 GB raw for the US.
node studio/campground-maps/osm-extract.mjs us-west us-south us-midwest us-northeast
#    → .cache/osm/<region>.osm.pbf (trimmed) + .json (date, data box) + .poly (boundary)
# 2. Check the extracts against the API on a few built maps (cached API answers cost OSM nothing)
node studio/campground-maps/osm-compare.mjs public/private/camphawk/maps/ridb-<id>.json …
# 3. FY2025 reservations per facility, for ordering by demand (public RIDB data; counts only)
curl -O https://ridb.recreation.gov/downloads/reservations2025.zip
unzip -p reservations2025.zip | python3 -I studio/campground-maps/reservations-count.py counts-fy25.json
# 4. Re-read CampHawk's watch counts (read only; playbook §4.2 has the query) into watched.json,
#    which is NEVER committed. Then plan the next wave → specs/ridb-all.json + specs/wave-NN.json
node studio/campground-maps/population.mjs <ridb-dir> --export=YYYY-MM-DD --watched=watched.json --reservations=counts-fy25.json
# 5. Build it → public/private/camphawk/maps/ridb-<id>.json, waves/wave-NN.json, and the page's waves.json
NODE_USE_ENV_PROXY=1 node studio/campground-maps/build-wave.mjs <ridb-dir> studio/campground-maps/specs/wave-NN.json
#    Rebuild some after a trace or a failed source: add their ids. Alaska and Hawaii have no
#    extract; build those with OSM_FROM=auto (the API, for those few only).
```

- **OSM from extracts (`osm.mjs`):** a campground's box is cut out of every extract whose
  boundary it's in (two at a region border, merged). One cut reads the whole file (about 70 s
  for the 3 GB us-west), so a wave cuts all its boxes in one pass per extract first
  (`prefetchOsm`). Each map records `sources.osmFrom` (extract and date, or the API).
- **Checked against the API:** 13 sample maps across us-west, us-south and Colorado gave the same
  features as the API, 0 different (2026-10-08).
- **Download speed varies:** 0.6 to 30 MB/s from a session on 2026-10-08.

- **`build.mjs` is one function for both** (`buildRidbMap`). Each layer comes from one source,
  never merged:
  - **Roads: the source the sites sit along** (`roads.mjs`, tested). All four are fetched (Park
    Service, OpenStreetMap, Forest Service, Census TIGER), and the one with the shortest "9 in 10
    sites within" distance wins, unless the usual order's pick is within 5 m (or a quarter) of it.
    Each map records every source's fit and the reason in `sources.roadPick`.
  - Trails, parking and buildings: the Park Service's when its roads were picked, else OSM's.
  - Restrooms, water taps, dump stations and parking, under the names the map draws (`pois.mjs` maps each agency's types: the Park Service's "Potable Water" is a water tap, "Toilet" a restroom); lakes and rivers from USGS, or OpenStreetMap when USGS
    doesn't answer (recorded in the map's `sources.water`).
  - **Then the map's trace, if it has one** (below).
- **`qa.mjs` is the automatic check** (tested in `scripts/campground-maps-qa.test.mts`, 19 of 19
  mutants killed). Its thresholds were fixed before the sample was built. Its eighth check holds
  any map with traced roads or points for a person to approve.

## Traces: roads and points no source has (`traces/`, `trace.mjs`)

`traces/ridb-<id>.json` is what a person traced from the aerial photo (public domain: USDA NAIP, or the Forest Service's in Alaska;
so it's our own work). The review page's **Trace what's missing** tool downloads exactly this file.
To put one on the map, add it here and rebuild that campground (command above).

```json
{ "version": 1, "map": "ridb-233411", "traced": "2026-10-07", "by": "…", "photo": "USDA NAIP via USGS The National Map (public domain)",
  "roads": [{ "coords": [[lon, lat], …], "name": "optional", "through": false }],
  "points": [{ "type": "Restroom", "at": [lon, lat] }], "replace": false,
  "sites": [{ "name": "J15", "at": [lon, lat] }], "note": "what was left out and why" }
```

**A session traces from a gridded photo instead of clicking** (both write the same file):

```sh
# The photo with a metre grid, the map's roads (traced ones cyan) and sites; zoom with a box and a 5 m grid
node studio/campground-maps/aerial-grid.mjs public/private/camphawk/maps/ridb-<id>.json /tmp/g.png
node studio/campground-maps/aerial-grid.mjs public/private/camphawk/maps/ridb-<id>.json /tmp/z.png 100 40 260 160 5 1400
# Roads read off the grid in map metres → traces/ridb-<id>.json (spec format in the script's header)
node studio/campground-maps/trace-from-grid.mjs public/private/camphawk/maps/ridb-<id>.json spec.json
```

The whole procedure (when to trace, when to replace, naming, checking over the photo) is in
`docs/design/campground-maps-playbook.md` §5.

- **Roads add to the source's.** A traced road is a campground road (thin) unless `through`.
- **`replace: true` makes the trace the map's only roads**, for a source that has the roads but in
  the wrong places (Lost Creek). Trace every road then, and mark the through roads.
- **`sites` moves a listed site to where the photo shows it** (a cabin pin on the lake 100 m from
  the cabin, a stray point). By the listing's name for the site; the build moves it before framing
  the map, keeps where the listing had it (`movedFrom`, drawn as a dashed line on the review page
  and in aerial-check/aerial-grid), says so in the credits, and the check sends the map to a person.
  A name the listing doesn't have stops the build. The review page's tool has **Move a site**; the
  grid spec takes `"sites": [{ "name": "J15", "at": [x, y] }]` in map metres.
- **`sitesFrom` names the agency's campground map** the moved sites' numbers were read from
  (title, URL, date read; park maps allowed by the owner, 2026-12-08). The credits then say the
  sites were "placed by CampHawk by number from …, checked over aerial photos (approximate)".
- **`APPEND=1 trace-from-grid.mjs …` adds to the earlier trace** (roads, points, site moves, both
  credits and notes) instead of replacing it.
- **Park maps with a text layer: `parkmap_fit.py`** reads each site number's position off the PDF,
  fits it to RIDB's points (RANSAC similarity or affine) and prints each site's disagreement; with
  `--grid <aerial-grid.png> x0 y0 x1 y1` it lays the park map half over the photo or lidar. Pure
  parts: `python3 -I studio/campground-maps/test_parkmap_fit.py`. Results: `specs/pm-ridb.json`.
- **`agreesWith`** in a trace names the agency's campground map a map's roads and sites agree with
  (owner, 2026-12-08); the credits then add "Lanes and site order checked against … (approximate)".
- **`frameGrow`** in a trace (`{ "east": 200 }`, metres, sides north/south/east/west, each up to
  1,000) widens the map's frame past its sites, for a lane the photo shows beyond the outermost
  site; both builders honour it (round 51c). Rebuild the map after adding it.
- **`rebuild-aside.mjs <ridb-dir> <copy-dir> <id…>`** rebuilds maps after a trace without touching the
  committed `waves/wave-NN.json` manifests (it writes their refreshed copies to `<copy-dir>`).
- **The build stops on a bad file** (another map's, a road far outside the frame, an unknown point
  type): a trace that silently fails to apply is a map that silently keeps its gap.
- Trace only what you can see on the photo, and say in `note` what you left out.
- **A build waits mostly on remote services.** On 2026-10-07 USGS's hydrography service timed
  out for hours; each campground spent up to 90 s on it before falling back. Three build at once.
- **OpenStreetMap's API is for editing, not bulk reads.** Fifty small requests is within its
  usage policy; a rollout reads a state extract instead. Geofabrik resets the connection from
  session containers even when allowed (2026-10-08); OpenStreetMap France's extracts answer
  (playbook §4.1).
- **The network must reach every host these scripts use**; the list and a one-line probe are in
  playbook §3.4.

## Ground from lidar point clouds (`pointcloud/ground.py`, `ground.mjs`)

Where tree canopy hides a campground's lanes on the aerial photo, the lidar **point clouds** show the
ground under it: how brightly the ground returned the laser (asphalt dark, gravel and bare soil light)
and the bare earth's relief at 0.5 m. Paved and gravel lanes and their pull-in pads show plainly
under full canopy (Oak Ridge, Gulpha Gorge, Charbonneau, 2026-10-09). For tracing only, like the
photo: nothing from it is drawn on a camper's map.

```sh
# Once: the Python packages, into the git-ignored cache (ground.py puts it on its path)
python3 -m pip install --target studio/campground-maps/.cache/py -r studio/campground-maps/pointcloud/requirements.txt
# Each map: → .cache/pointcloud/ridb-<id>/intensity.png, relief.png (exactly the map's frame) + meta.json
python3 -I studio/campground-maps/pointcloud/ground.py public/private/camphawk/maps/ridb-<id>.json [...] [--force]
# Then look and trace over it, as over the photo (GROUND=relief for the bare earth)
GROUND=intensity node studio/campground-maps/aerial-check.mjs /tmp/ground public/private/camphawk/maps/ridb-<id>.json
GROUND=intensity node studio/campground-maps/aerial-grid.mjs public/private/camphawk/maps/ridb-<id>.json /tmp/z.png 100 40 260 160 5 1400
GROUND=intensity node studio/campground-maps/trace-from-grid.mjs public/private/camphawk/maps/ridb-<id>.json spec.json
# Its pure parts: python3 -I studio/campground-maps/pointcloud/test_frame.py; npx tsx --test scripts/campground-maps-ground.test.mts
```

- **Data: USGS 3D Elevation Program lidar point clouds, public domain.** Credit it as "USGS 3D
  Elevation Program lidar point cloud (public domain)": a trace made with `GROUND=…` records exactly
  that in its `photo`, and the map's credits then say "traced from … lidar (USGS 3DEP)" (`build.mjs`
  `tracedOver`). The surveys over a map come from USGS's lidar index (`index.nationalmap.gov`
  `3DEPElevationIndex/MapServer/8`: work unit, collection dates, quality level, CRS) and the tiles from
  TNM Access (`tnmaccess.nationalmap.gov/api/v1/products?datasets=Lidar Point Cloud (LPC)`).
- **Which survey:** the newest that covers the whole map with good density (QL0-QL2); an older or
  sparser one only when nothing better covers it. Under 1.5 ground points per m² the next good survey
  is tried once, and the output says "LANES MAY NOT SHOW" when the best is still under it.
  `meta.json` names the work unit, when it was flown, ground points per m², where the points came
  from, seconds and MB; aerial-grid and aerial-check print the layer and the year in their label.
- **Where the points come from:** when the work unit is in the Entwine Point Tiles bucket
  (`s3://usgs-lidar-public`, fast and spatially indexed) only the octree nodes over the frame are read
  (Oak Ridge: 120 MB in 137 s); otherwise its LAZ tiles come from `rockyweb.usgs.gov` in 16 parallel
  byte ranges (it serves ~0.25 MB/s a connection; Oak Ridge that way: 715 MB in 282 s). The bucket
  lags the newest surveys (Gulpha Gorge's 2025 and Charbonneau's 2019-20 aren't in it). The two
  routes give the same picture (Oak Ridge, correlation 0.99995, no shift). S3 sometimes answers 404
  for an EPT file that exists, for minutes, on one endpoint: ground.py tries the bucket's others.
- **Some legacy tiles carry no CRS record:** ground.py takes the work unit's CRS from USGS's index and
  checks it against the tile's footprint; failing that, the projected CRS that fits the footprint.
  Heights in feet are converted (USGS's EPT bucket is in metres).
- **Disk:** it refuses to start a map, or a tile download, that would leave under 3 GB free; each
  tile is deleted as soon as it is cropped; no point arrays are kept once the PNGs are written. The
  PNGs are ~0.2-1 MB a map.
- **A PNG belongs to one frame.** Rebuild a map and its frame may move: aerial-grid and aerial-check
  refuse a PNG made for another frame and print the `--force` command. A missing PNG prints the
  command too (exit 1).
- **What it shows:** paved lanes (dark in intensity), gravel lanes and pads (light), crowned lanes,
  pads and ditches (relief), trees as dark blobs where few pulses reached the ground. Water and gaps
  in coverage are flat mid grey, except in old surveys that classed water as ground (South Shore's
  2009-11 survey: the lake is noise).
- **What it doesn't:** faint dirt lanes (the same brightness as the forest floor; the relief may catch
  their edges, Fish Creek), and anything in a survey under about 1.5 ground points per m² (Colonial
  Creek, under old-growth conifer: ~0.4-0.95 even in a QL1 survey; Whitetail Ridge's 2017 QL2: 0.6). A drawn lane must still match the photo where the photo shows anything.
- **Never** Microsoft Planetary Computer's derived rasters (their licence says "proprietary"), and
  never Google, Esri or Bing.

## Sources and terms (checked 2026-10-07)

| Layer | Source | Terms |
|---|---|---|
| Site points, type, accessibility, max vehicle length, people, shade | RIDB full export, `Campsites_API_v1.csv` + `CampsiteAttributes_API_v1.csv` | CC BY 4.0 (data.gov record). Credit Recreation.gov; don't imply endorsement. |
| Campground roads, restrooms, kiosk, parking, shuttle stop, trails | NPS national datasets, `mapservices.nps.gov/arcgis/rest/services/NationalDatasets/NPS_Public_*_Geographic` | Federal government data. The service credits "National Park Service". |
| Lakes and rivers | USGS NHD, `hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer` (layers 6, 9, 12) | US government work (USGS). |
| Roads, paths, restrooms, water taps, parking, campground outlines, numbered pitches (where the Park Service has none) | OpenStreetMap: regional extracts from OpenStreetMap France (`download.openstreetmap.fr/extracts/north-america/`, trimmed with osmium) for waves; the API (`api.openstreetmap.org/api/0.6/map`) for a single rebuild and for Alaska and Hawaii | ODbL 1.0. Every map that uses it says "© OpenStreetMap contributors". The OSM-derived layers in the map JSON files are offered under ODbL. |
| Forest Service system roads (when they fit best) | `apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RoadBasic_01/MapServer/0` | US government work. |
| Census TIGER roads (when they fit best) | `tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer` (layers 2, 6, 8) | US government work (Census Bureau). |
| Roads and points traced by a person | `traces/`, from the map's aerial photo (below; the trace's `photo` names it) | Our own work, from a public-domain photo. |
| Ground under the canopy (review and tracing only, never drawn on a camper's map) | USGS 3DEP lidar point clouds: the EPT bucket `s3://usgs-lidar-public`, or LAZ tiles from `rockyweb.usgs.gov` found with TNM Access and USGS's lidar index (`pointcloud/ground.py`) | Public domain (USGS). Credit "USGS 3D Elevation Program lidar point cloud (public domain)". Cached in `.cache/pointcloud/`; nothing is committed. |
| Aerial photo (review and tracing only, never drawn on a camper's map), lower 48 | USDA NAIP via `imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer` | Public domain ("free downloads of public domain, NAIP … orthoimagery", the service's own description). Loaded live; nothing is committed. |
| Aerial photo, Hawaii | USDA NAIP 2021 (flown Jan 2022, 0.6 m) via the Interdepartmental Imagery Publication Platform, `imagery.geoplatform.gov/iipp/rest/services/NAIP/NAIP2021_Hawaii/ImageServer` | Public domain (NAIP, as above). USGS's NAIP mosaic has no Hawaii. |
| Aerial photo, Alaska | U.S. Forest Service Alaska Region orthophotos (2009-2024, mostly 0.3 m) via IIPP: `…/Aerial_Imagery/RGBI_post2000_USFS_R10_Alaska_multiRes_Public/ImageServer`, and `…/RGB_post2000_USFS_R10_Alaska_multiRes_Public` (2006-2018) for 11 maps only it covers and 7 where its leaf-off photo is clearer; the 2010 0.6 m photo answers only when asked at 0.6 m a pixel (aerial.ts asks so for the 2 maps that need it) | CC0: "the U.S. Forest Service waives copyright and related rights in the work worldwide through the CC0" (each service's licence info). Covers the Tongass, the Chugach and land around them; not interior Alaska, Lake Clark or Kenai Fjords' coast (15 maps have no photo). NAIP never flew Alaska. **Not** The National Map's `USGSImageryOnly`: its Alaska is licensed SPOT imagery "provided for viewing". |

Which map gets which photo is decided in one place, `src/lab/camphawk/round2/maps/aerial.ts` (by
place, and by a measured pick per map where the default service has nothing). Re-measure with
`NODE_USE_ENV_PROXY=1 node studio/campground-maps/aerial-sources.mjs <out.json> <map.json>…`: it
prints any map whose pick should change.

**Never used:** recreation.gov's own `/api/camps` endpoints (robots.txt disallows `/api/*`,
and its terms ban scraping), provider map images, and Google, Esri or Bing imagery for tracing
(their terms forbid it outside OSM).

## Known gaps in the data

- RIDB writes `0` for facts it doesn't have (driveway length, site size). The build drops
  zeros instead of showing "0 ft".
- RIDB points are the provider's own placement. Spot checks show sites along the NPS loop
  roads, but nobody has surveyed them. The map says "positions are approximate".
- 19% of Recreation.gov campsites have no point (measured on the 2026-10-06 export: 106,502 of
  130,763 have one). Those campgrounds get the "no map yet" state.

## ReserveCalifornia campgrounds: `build-csp.mjs`, `csp-specs.mjs` (State Parks' data allowed, 2026-12-08)

```sh
NODE_USE_ENV_PROXY=1 node studio/campground-maps/csp-specs.mjs                         # → specs/csp-areas.json
NODE_USE_ENV_PROXY=1 node studio/campground-maps/build-csp.mjs studio/campground-maps/specs/csp-1.json [key…]
# → public/private/camphawk/maps/csp-<key>.json, waves/csp-01.json, src/lab/camphawk/round2/maps/csp/waves.json
node studio/campground-maps/aerial-check.mjs <out-dir> public/private/camphawk/maps/csp-<key>.json
```

- **Allowed** by the owner on 2026-12-08 (state and federal agencies' data; verbal approval).
  Credited as State Parks' GIS terms ask, "California State Parks"
  (https://www.parks.ca.gov/?page_id=29682: "must be attributed to CSP"). The maps are committed and
  served to a signed-in lab visitor like the Recreation.gov ones.
- **Site points:** State Parks' `CampsiteSpur` layer (ArcGIS item `f0374d8702f14ad5962023c7a502da65`,
  service `InternalCampsiteSpur`; 11,554 points read 2026-12-08). URLs in `csp.mjs`.
- **Which units exist, and their loops:** RC's own public lists (`fd/places`, `fd/facilities`,
  `search/grid`; read one at a time with a pause). `csp-specs.mjs` groups RC's areas into maps by
  the State Parks campground their units match (rules in its header). CampHawk's own catalog is in
  campsite-finder's production database and isn't read from here.
- **Roads:** picked by fit as for Recreation.gov (`roads.mjs`), with State Parks' own
  `RecreationalRoutes` roads a candidate; restrooms and water per kind (Park Service, else
  OpenStreetMap); lakes and rivers from USGS; traces keyed `csp-<key>` in `traces/`.
- **Matching** (`match.mjs`, tested): kinds must agree (cabins, cottages and yurts only to roofed
  units); RC's letter prefix allowed onto a plain number; a number State Parks records twice, or not
  at all, or that two RC units would share, is left off and listed, never guessed; hike-in, boat-in
  and hike-and-bike units aren't drawn.
- **The check:** `qa.mjs` as for every map, plus the share of RC's units matched to a State Parks
  point (`qa.metrics.rcMatch`, with its 95% interval).
- **The review page** lists RC's waves after Recreation.gov's ("ReserveCalifornia 1"; `maps/csp.ts`).
- **`NODE_USE_ENV_PROXY=1` is required in a session container.** Without it Node bypasses the
  proxy and RC's firewall answers 403.
- Every source must answer 2xx or the build stops; answers are cached in `.cache/` (git-ignored).
