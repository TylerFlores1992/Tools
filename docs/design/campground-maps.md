# Campground site maps: research, plan and first mockup

*2026-10-07. Lab only: nothing here changes camphawk.app. Mockup:
`/private/camphawk/golden-hour/campground` (Upper Pines; lab switch `?map=none` shows the
"not drawn yet" state, `?booking=first-come` the map without availability). Build tooling:
`studio/campground-maps/`.*

**To finish the maps, follow `docs/design/campground-maps-playbook.md`** (the plan, rules, wave loop,
testing and doc updates). This file is the research and the record of what was found.

## The short answer (updated 2026-10-07, afternoon)

**Both providers can be drawn from real survey data. Recreation.gov's is open now, and
California State Parks' needs their permission first.**

- **Recreation.gov:** RIDB publishes campsite coordinates under CC BY 4.0. Ready now.
- **ReserveCalifornia:** RC itself publishes no coordinates, only spots on its map pictures.
  **But California State Parks publishes its own campsite points**: 11,334 of them, with
  site numbers and parking-spur sizes, updated weekly. They are on its public ArcGIS account
  (item `f0374d8702f14ad5962023c7a502da65`, layer `InternalCampsiteSpur`).
  - Its GIS terms ask for approval before commercial use. So it is used only on a local run, and
    it is never committed to this public repository or deployed. Both requests were **sent 2026-10-07**
    from the owner's Gmail: permission (geodata@parks.ca.gov) and a Public Records Act request
    (Parks.PRA@parks.ca.gov), whose 10-day answer is due by about 2026-10-17.
  - **It is more accurate than RC's own maps.** Its points sit a median 1-9 m from the real
    campground roads (checked against OpenStreetMap at 11 campgrounds). RC's drawings are partly
    schematic, 3-30 m off.

Full RC findings, the private check against RC's maps, and the time estimate are in
"ReserveCalifornia: the State Parks campsite layer" below.

**The Recreation.gov sample is done (2026-10-07, evening).** Of 50 random campgrounds with two or
more sites, the automatic check passed **32 (64%; 50–76% across all 2,196)**. Looking at all 50
over the aerial photo, none it passed was unusable, but 12 of those 32 are missing some
campground roads. 6 of the 18 it held were fine. **After one look, 38 of 50 (76%; 63–86%) can go
live.** RIDB's site points were right wherever the pads could be seen; **the gap is roads**.
Details: "The 50-campground sample" below. Review page: `/private/camphawk/golden-hour/admin/site-maps`.

**Then the roads were fixed (2026-10-07, night): 45 of 50 (90%; 79–96%) can go live after one
look.** Each map now draws its roads from the source the sites actually sit along (pick by fit,
four sources), and a tracing tool on the review page lets a person draw what no source has, over
the aerial photo. A session traced the missing roads on 13 sample maps. Traced roads always wait
for a person to approve them, so fewer maps are ready *on their own* (27); the five left are three
listings that aren't one campground, one under full canopy, and one where no lanes are visible.
Details: "Roads: picked by fit, then traced" below.

## What exists, per provider (measured 2026-10-07)

### Recreation.gov (RIDB): ready now
- **RIDB full export:** `ridb.recreation.gov/downloads/RIDBFullExport_V1_CSV.zip`, no key needed,
  dated 2026-10-06. License: **CC BY 4.0** (data.gov record). Credit Recreation.gov, and don't
  imply endorsement.
- **Coverage, campgrounds only, staff sites excluded:**
  - 120,274 bookable campsites in 4,928 campgrounds.
  - **101,087 (84.0%) have a latitude/longitude.**
  - **3,623 campgrounds** have a point for at least 90% of their sites.
  - Upper Pines: 235 of 235 bookable sites placed.
- **Per-site facts:** type, accessibility, max vehicle length, number of people, back-in or
  pull-through, shade, and more.
  - RIDB writes `0` for "not recorded", so a zero must never show as "0 ft".
- **No geometry in RIDB.** It has no roads, loops or restrooms. Those come from elsewhere:
  - **National Park Service:** national roads, buildings, POIs, parking and trails. At Upper
    Pines this was all of it: 21 campground road segments, 10 restrooms, the kiosk and the
    shuttle stop.
  - **Forest Service (EDW):** at Dimond O it gave one road, the campground's access road, and
    no loops. OpenStreetMap there had 3 service roads, 2 toilets and 3 pitches.
  - So most Forest Service and Army Corps campgrounds will have site points plus partial
    roads. The map must look right with only what exists, and never invent a loop.
- **Don't use recreation.gov's own `/api/camps` endpoints**, even though they answer without a
  key. Robots.txt disallows `/api/*`, and the terms ban scraping and claim the compilation.
  RIDB is the sanctioned source.
- **CampHawk already reads RIDB** (`src/lib/sources/ridb/client.ts` has `CampsiteLatitude` and
  `CampsiteLongitude`), but the `campsites` table has no columns for them, so they're dropped
  at sync.
  - `docs/CONTEXT.md` says "providers don't expose per-site coordinates". That's wrong for
    Rec.gov and belongs on the CampHawk issue list.
- **RIDB's facility pin can be far from the campground.** Dimond O's facility point is about
  4 km from its 26 campsites. Frame maps on the sites, never on the facility point.

### ReserveCalifornia (Tyler/UseDirect RDR): blocked on permission or survey
- **Units carry no real coordinates.** `search/grid` returns a `MapInfo` per unit with
  `Latitude/Longitude = 0.0`.
  - The agent found this in 13 sampled facilities, and I re-checked one myself: Huckleberry
    Campground, 30 of 30 units at 0.
  - Each unit has a pixel X/Y on RC's own JPG map. Those pixels are derived from their
    artwork, so **don't use them**.
- **RC's terms text couldn't be retrieved** (the page is rendered by the app). The parent
  site's terms (parks.ca.gov Conditions of Use) forbid "spider or other automatic device" and
  "copying, republishing or display of any content".
- **CA State Parks GIS** (`parks.ca.gov/?page_id=29682`):
  - The GIS data page has **no campsite layer**: 531 campground points (one per camp area),
    plus roads, trails and 3,246 buildings, including comfort stations. ~~So no campsite data
    exists.~~ **Wrong: a campsite layer is published separately on State Parks' ArcGIS account;
    see the section below.**
  - License: *"intended for free distribution for personal or public sector use. Commercial uses
    … must be approved by CSP in advance, contact geodata@parks.ca.gov."* CampHawk is
    commercial, so **ask first**.
- **OpenStreetMap** has almost no RC campsites: 1 pitch at Doheny (107 sites), and 0 at
  Jedediah Smith, Moro, Pfeiffer Big Sur and San Elijo. It does have restrooms and roads at
  some parks.
- **Facts vs artwork:** site numbers, which loop they're on, and the existence of a restroom are
  facts (*Feist*). Brochure and RC artwork, and positions measured off it, are not. *Not legal
  advice: if RC is the priority, a lawyer's hour is cheap insurance.*

### The other providers CampHawk watches
GoingToCamp, ReserveAmerica, TNSC and the other UseDirect states are untested. Each needs the
same check: does the API carry per-site coordinates, what do the terms say, and is there
open GIS? About an hour per provider.

## State and federal sources allowed (owner, 2026-12-08)
The owner, in chat, 2026-12-08: *"The state and federal sites are public and tax payer funded. I
have verbal approval from each. Let's build anything we can't build on our own using the state or
federal sites."*
- **What it allows:** California State Parks' campsite layer (`CampsiteSpur`), the other states'
  GIS layers, the state booking sites' campground map pictures and their unit positions, and
  federal agencies' published campground maps.
- **What it is:** the owner's report of verbal approvals. No written terms are on file (checked
  2026-12-08: no state's reply in the owner's Gmail or Yahoo; California's Public Records Act
  answer of 2026-10-16 only set a ~60-day date). If a state later asks for different terms, its
  maps come down.
- **How:** record each source's URL and date here and in the map's `provenance`; positions read
  off a map picture are labelled approximate until checked over the photo.
- **No credits on maps (owner, in chat, 2026-12-08: "Remove credits on all maps. They don't need
  them."):** map files keep only the license conditions in `credits` (shown on the private lab pages);
  camphawk.app shows no credit line: its "Map sources" link (/sources#maps) carries the licences (owner, 2026-12-09; campsite-finder #954). The lines: "© OpenStreetMap contributors" (ODbL) where any OSM layer is used, "Sites: Recreation.gov (CC BY
  4.0)" where the site points are RIDB's. The full source text the builders wrote is kept as
  `provenance` (not shown, not exported). Code: `studio/campground-maps/credits.mjs` (one constant
  per line); `no-credits.mjs` applied it to every built map without a rebuild (3,611 files,
  2026-12-08). State Parks' GIS terms ask that its data be "attributed to CSP" (below): the owner
  said yes (in chat, 2026-12-09, "Yes to all"), so a third kept line, "Data: California State
  Parks" (`CSP_LINE`), shows on every map that uses its data (all 166 csp-* maps, detected from
  `provenance` naming California State Parks); `no-credits.mjs` now re-derives `credits` from
  `provenance` on maps already split, and applied it to those 166 (round 51c).
- **The caveat is not a credit:** "Positions are approximate. Check the booking site before you
  go." is shown by the lab's SiteMap (and AreaMaps) itself, on every map, after any kept lines;
  it is in `provenance`, never in `credits`. camphawk.app's SiteMap must show it too (export note
  in `docs/design/camphawk-handoff.md`, M0).

### Park maps for every map (owner, 2026-12-08)
The owner, in chat, 2026-12-08, after round 46: *"Use the park maps for all missing maps. Use park
maps to improve existing ones. It is approved."*
- **Missing maps:** any campground not drawn or kept hidden may be built from its park's own
  published campground map (state or federal), placed by site number and checked over the photo
  and lidar. The usable bar still decides what is offered for approval.
- **Existing maps:** a park map may correct site numbers, loop names, missing sites and roads on
  a drawn map; a changed approved map goes back to the owner as "improved".
- **OpenStreetMap:** allowed for First Landing (VA) only (owner, "Sure", 2026-12-08): its numbered
  campsite points (ODbL: its license line stays), checked against Virginia's map and the lidar lanes, labelled
  approximate. Any other use of OpenStreetMap is still the owner's call.
- **Agreement with the agency's map counts (owner, "Yes", 2026-12-08):** where the photo or lidar
  can't confirm a lane or pad to 3 m (canopy), a map may be called usable when its roads and sites
  agree with the agency's own published campground map: same lanes and loops, every site on the
  lane the agency map puts it on, in the same order. Labelled approximate; the agency map is named in `provenance`. Sites that
  contradict the agency map, stacked sites, or a road the photo shows somewhere else still hold it.

## ReserveCalifornia: the State Parks campsite layer (2026-10-07, afternoon)

### What it is
- California State Parks publishes campsite points on its own ArcGIS account: item
  `f0374d8702f14ad5962023c7a502da65` ("03. Camping"), service `InternalCampsiteSpur`.
  - **11,334 points across 120 park units.** Each carries the site number, type, parking-spur
    length and width, and the campground name.
  - Its description says "Update Schedule: Weekly on Fridays". The newest edits were about a
    week before this reading.
  - It is public, with an empty license field. Its name says "Internal", so it may have been
    shared by mistake. **Ask before relying on it.**
- **Permission:** State Parks' GIS page asks for approval before commercial use. Two requests
  were **sent 2026-10-07** from the owner's Gmail:
  - **Permission**, to geodata@parks.ca.gov. It names the layer, how it would be used and
    credited, asks whether it is meant to be public, and asks who owns RC's map artwork.
  - **Public Records Act request**, to Parks.PRA@parks.ca.gov. It asks for the layer and any
    campsite GIS or site plans.
    - The agency must answer within 10 days, extendable by 14 (Gov. Code §7922.535).
    - Fees for electronic records are limited to direct cost (§7922.575).
    - Release can't be tied to a license (*County of Santa Clara*, 2009).
    - A GIS database is a public record, not exempt software (*Sierra Club*, 2013).
  - **Not legal advice.**
  - **Answer due:** by about 2026-10-17 for the records request; the permission email has no deadline.
- ~~Until State Parks approves, its data stays out of this public repository and every deploy.~~
  **Lifted 2026-12-08** (the owner allowed state and federal data; see "ReserveCalifornia wave 1"
  below). No written reply from State Parks is on file.

### How accurate it is (measured)
- **Against real roads:** at 11 campgrounds, State Parks' points sit a median 0.8-9.5 m from the
  nearest OpenStreetMap campground road. They hug the loops on both sides, where parking spurs
  are. At Jedediah Smith, under redwoods, the 1 m USGS elevation data shows the same loops
  faintly.
- **Against RC's own maps (option 6, private yardstick, never published):**
  - **Method:** for each RC area, fit the best scale, rotation and shift from RC's map-picture
    positions to State Parks' points, then measure what's left.
  - **Result:** typical gap 13 m across 197 RC areas. Where RC's drawing is near to scale the
    two agree closely: Hearst San Simeon/Washburn 3.4 m, Doheny 5.0 m, Carpinteria 7.3 m.
  - Elsewhere RC's drawings are partly schematic, 20-30 m off: Jedediah Smith 13-19 m,
    Pfeiffer Big Sur 27 m, Elk Prairie 30 m. The road check above shows it is RC's drawing that
    is off, not State Parks' points.
  - **So State Parks' data is more accurate than RC's own maps.**
- **What option 3 (aerial photos and elevation data) can and can't do:**
  - The aerial photo shows nothing under the Jedediah Smith canopy.
  - The 1 m elevation data shows the loop roads faintly. It does not show individual site pads.
  - It cannot say which numbers sit where without a fact source.
  - **So option 3 is the fallback for campgrounds State Parks hasn't mapped. It is not the plan.**

### Coverage across every RC area in CampHawk's catalog (measured)
Matching rules are in `match.mjs`: same kind (cabin to cabin), same number, and RC's letter
prefix allowed onto a plain number (Leo Carrillo "L006" is State Parks' "6"). Oceano Dunes' 1,067
off-road-vehicle "units" are left out, since they are not campsites.

| | RC areas | sites | share of sites |
|---|---|---|---|
| Drawable sites (hike-in and boat-in excluded) | 341 | 7,921 | |
| Matched to a State Parks point | | **6,926** | **87%** |
| **Automatic:** 90%+ matched and agrees with RC's layout (median under 35 m) | 150 | 5,033 | 64% |
| **Review:** mostly matched, or a larger gap to check | 48 | 1,659 | 21% |
| **Manual:** few matches or large gaps | 17 | 560 | 7% |
| **No State Parks points** | 126 | 669 | 8% |

- **No points**, mostly:
  - small cabin and group areas;
  - Big Basin, still rebuilding after the 2020 fire;
  - Mt. San Jacinto and Mount Diablo.
- **Unmatched although points exist:** Humboldt Redwoods' camps (Hidden Springs, Burlington,
  Albee Creek), where site numbers repeat across camps. A per-area spec, like Jedediah Smith's,
  fixes these.
- **Two numbering faults found in State Parks' data:** Jedediah Smith has two site 56s and no
  57. The build leaves such sites off and lists them, never guessing. They are worth reporting
  back to State Parks.

### The mockup
`?id=jedediah-smith` on a local run: 75 of RC's 82 units drawn. Site 56 is left off (recorded
twice) and so is 57 (no point), and the 5 hike-in pads are left off by design. Cabins J24, J26,
J30 and J105 sit on their real spots. Restrooms, water and the dump station come from
OpenStreetMap.

## ReserveCalifornia wave 1 (2026-12-08, branch `maps/csp-1`)

### Sources (URL, date read) and credit
- **California State Parks, campsite points:** `CampsiteSpur`, ArcGIS item
  `f0374d8702f14ad5962023c7a502da65`,
  `https://services2.arcgis.com/AhxrK3F6WM8ECvDi/arcgis/rest/services/InternalCampsiteSpur/FeatureServer/0`;
  11,554 points, last edit 2026-12-04, read 2026-12-08.
- **California State Parks, roads:** `RecreationalRoutes` (`ParkRoutes_OuterSpatial`, same account;
  last edit 2022-09-12), read 2026-12-08: a pick-by-fit candidate (service, day-use, campground and
  parking-lot roads only). It won 1 of the 40 maps; OpenStreetMap 34, TIGER 3, Park Service 2.
  (`Park_Roads_for_Public` has 21 features and the buildings layer 12: not used.)
- **ReserveCalifornia's public lists:** `fd/places` (299 parks), `fd/facilities` (514 areas) and
  `search/grid` per area at `https://california-rdr.prod.cali.rd12.recreation-management.tylerapp.com/rdr/`,
  read 2026-12-08, one request at a time with a 1.2 s pause. Facts used: unit numbers, kinds and
  areas. CampHawk's catalog (campsite-finder production) was not read.
- **Credit wording:** State Parks' GIS terms (`https://www.parks.ca.gov/?page_id=29682`, read
  2026-12-08): materials "must be attributed to CSP"; "DPR is also known as California State Parks
  ('CSP')". The maps' `provenance` says "Sites: California State Parks; site numbers and loops:
  ReserveCalifornia", then each layer's own source; since 2026-12-08 that is not shown (no credits
  on maps); since 2026-12-09 every csp-* map file carries "Data: California State Parks" and
  camphawk.app's /sources#maps page attributes CSP (owner). The same terms say materials "may not be sold
  or altered" and ask approval for commercial use; the owner's verbal approval (above) is what
  this rests on.

### Specs for every RC area (`csp-specs.mjs`, measured 2026-12-08)
Rules fixed before any map was built, written in the script's header. Two found while building
wave 1 and added (said here because they changed the grouping): two RC units on one State Parks
point are both left off (San Onofre's Bluff "B002" and San Mateo's "SM02" both reached "2"), and an
area's campground must have a point within 1 km of RC's own point for the area, else exact numbers
only within 3 km (Folsom's Peninsula, whose RC point is 5 km off; Moro, whose RC point is by the
Lower Moro primitive camp). Hike-and-bike units aren't drawn; cottages and yurts match only roofed
units (Crystal Cove's cottages matched Moro's campsites before).

| | maps | RC areas | drawable units | matched |
|---|---|---|---|---|
| All read | 165 | 395 (87 skipped: day use, only hike-in/boat-in, no units) | 8,448 | 6,827 (81%) |
| Automatic (90%+ matched) | 151 | | 6,554 | 6,522 |
| Review (50-90%) | 13 | | 384 | 304 |
| Manual (under 50%) | 1 | | 6 | 1 |
| No State Parks points | | 92 | 1,504 | |

The October one-off said 87% of 7,921; this count is stricter (the guards above) and over a
different area list (RC's public one, not CampHawk's catalog). No points: Oceano Dunes (499
off-road units), Humboldt Redwoods' camps, Big Basin, Mount Diablo, San Onofre's Bluff camp, Gold
Bluffs Beach, Medeiros.

### The wave (`specs/csp-1.json`; manifest `public/private/camphawk/maps/waves/csp-01.json`)
- **Order, fixed before building:** every map of the campgrounds named as most watched
  (Carpinteria's three, Jedediah Smith, Doheny, San Elijo, Moro at Crystal Cove, Pfeiffer Big Sur,
  Leo Carrillo: 10 maps), then the 30 largest by RC units. Watch counts aren't in this repository,
  so past the named ten it is size, not demand.
- **Automatic check:** 23 ready, 17 review, 0 not drawn. **RC units matched to a State Parks
  point: 3,598 of 3,654 (98.5%)**; 28 maps at 100%, the rest: Pfeiffer Big Sur 152/153, San Elijo
  144/145, Jedediah Smith 75/77, Carpinteria Santa Cruz 38/42 and Anacapa 22/25, Lake Perris Deer
  226/227, Cuyamaca 70/80, Borrego Palm Canyon 73/79, Morro Strand 54/73, Elk Prairie 57/61,
  Sue-meg 57/58, Plumas-Eureka 54/58 (per map with its 95% interval in `csp-1.json`).
- **First look over NAIP, every map** (`maps/csp/first-look-01.json`): **11 good, 21 usable, 8
  hold.** Good: Leo Carrillo, Carpinteria Santa Rosa/San Miguel, Crystal Cove (Moro), Lake Perris
  Deer and Coyote, Hearst San Simeon Creek and Washburn, New Brighton, Morro Bay, Bodega Dunes,
  Pismo Oceano. Hold, all for roads no source has (the points sit on pads): Silverwood Lake,
  Sugar Pine Point, Brannan Island (Willow), Lake Oroville Loafer Creek, San Clemente, Mill Creek
  southern loop, Sue-meg, Plumas-Eureka. Five of the eight are under canopy (lidar next).
- **Traced:** San Clemente's north lane (checked over NAIP after the rebuild, within about 5 m);
  its middle lanes show only in part between parked RVs and are left for a person.
- **Not checked:** not on a phone; the first look was at about 0.4-0.6 m a pixel overall, zoomed
  only at Carpinteria and San Clemente; canopy maps weren't checked over lidar.

### Placing sites from RC's map pictures (trial): blocked
`csp-georef.mjs` is written (similarity fit from 4+ control points, leave-one-out error at each,
an affine beside it; `--trace` writes the sites as a trace with `sitesFrom`, credited as
approximate). It wasn't run: **RC's map pictures don't load.** `cali-content.usedirect.com`
answers 404 for every facility picture and unit icon, including the URLs RC's own grid returns
(`FacilityImageVBT`), with browser headers and a referer (2026-12-08); RC's enterprise settings
name no other image host. Candidates when it works: San Onofre Bluff Camp (open bluff, 3 areas),
Gold Bluffs Beach, Mount Diablo's Juniper.

## How long all of Recreation.gov and ReserveCalifornia would take (estimate, 2026-10-07)

The work, in order. Times are focused working sessions, not calendar days.

1. **Bring it into CampHawk** (campsite-finder): about 1.5-2 weeks.
   - **Database:** a migration for site coordinates, spur sizes and loop. The RIDB sync keeps the
     coordinates it already reads.
   - **Builder as a weekly job,** for Recreation.gov and later State Parks:
     - OpenStreetMap from a Geofabrik extract, not the rate-limited API;
     - output stored in Supabase Storage or R2;
     - an automatic QA gate (match rate, distance to roads, duplicates);
     - a small admin review page.
   - **Port the site map** into CampHawk's campground page, wired to real per-site availability,
     with tests and a UI audit.
   - **Gated on the owner's go-ahead:** the lab's standing rule is not to start camphawk.app work
     before Apple accepts the current app build.
2. **Recreation.gov rollout:** about 2-3 days of batch runs plus review, and the road gap below.
   - 3,212 overnight campgrounds have points for 90%+ of their sites (the earlier "3,623" counted
     411 day-use facilities). 1,016 of them are one unit, a cabin or lookout, and need no site map.
   - **Measured on a 50-campground sample (section below):** about 64% of the 2,196 multi-site
     campgrounds pass the check on their own (1,100–1,670), about 12% more pass after a person's
     look, and about 24% (roughly 300–800) need roads added or the listing split before a map is
     usable.
   - Review time per map was not measured.
3. **ReserveCalifornia rollout,** once State Parks approves or the records request delivers:
   about 3-5 days.
   - The same pipeline: 150 areas are automatic, 48 need review, 17 need hand work. The 126 areas
     with no points stay "not drawn yet", or get option 3 later.
   - **Calendar time depends on State Parks.** The records request has a legal 10-day answer
     (plus up to 14); the permission email has no deadline.

**Total:** roughly 3-4 weeks of sessions for both, with RC's start set by State Parks' reply.

## Options for ReserveCalifornia (owner's call)

1. **Ask State Parks.** Email geodata@parks.ca.gov for (a) commercial-use approval for the GIS
   layers and (b) whether they hold campsite points or CAD site plans they'd share. Cost: one
   email and a wait. Best outcome: official data, no gray area.
2. **Draw from public-domain aerial photos.** USDA NAIP is public domain, 0.6–1 m. Loops, pads
   and parking spurs show in open campgrounds like San Elijo, Doheny and Moro. Under redwood or
   oak canopy (Jedediah Smith, Big Sur) individual sites **won't** be visible, so those maps
   would be loop-level only.
   - Site numbers come from RC's unit list (facts), and their placement along a loop would be
     our estimate, labeled as approximate.
   - Effort: about 30–90 minutes per campground in QGIS, for about 280 parks.
3. **Contribute to OpenStreetMap**, then draw from OSM. The same tracing work, shared with
   everyone. ODbL means our derived site database must also be offered under ODbL (the map
   images themselves can stay ours).
4. **Ship RC without maps** for now, as camphawk.app does today: "We haven't drawn a map of X
   yet", with a link to the provider's map (built in the lab).

Recommendation: **send option 1 now and build Rec.gov meanwhile**. If State Parks says no or
doesn't answer, do option 2 for the most-watched RC campgrounds first. CampHawk's watch counts
say which ones.

> **Superseded the same afternoon:** State Parks turned out to publish its own campsite layer
> (section above). Option 1 is now "permission for that layer", plus a records request in
> parallel. Option 2 (aerial photos and elevation data) is only the fallback for the 126 areas it
> doesn't cover.

## The pipeline (proven on one campground)

`studio/campground-maps/build.mjs` (works now):
1. Read RIDB sites and attributes for a facility.
2. Project to local metres (north up).
3. Fetch NPS roads, restrooms, parking and trails, and USGS water, for a frame around the sites.
4. Clip everything to the frame and place labels.
5. Write about 45 KB of JSON.

The lab draws it as SVG with HTML labels, so type stays readable at every size.

**At scale (about 3,600 campgrounds):**
- **Store points in CampHawk's database.**
  - Add `latitude`/`longitude` to `campsites`.
  - Fill them in the existing RIDB sync.
  - Background layers cached per campground, as a JSON or GeoJSON blob in R2 or Supabase
    Storage.
- **Don't bundle 3,600 × 45 KB into the app.** Load a campground's map JSON on its page.
- **Source order per layer:** NPS or USFS (federal) → OSM (ODbL, credited) → nothing. The map
  renders whatever exists.
- **Automated QA before a map goes live:**
  - % of sites placed.
  - Duplicate or stacked points (some RIDB campgrounds put every site on one spot).
  - Points far from any road.
  - Points outside the OSM campground outline.
  - A failing campground stays in the "not drawn yet" state. **A wrong map is worse than no
    map**: someone drives to the wrong loop.
- **Human review:** a lab page listing new maps with their QA numbers, approved in batches.
- **Hosting check:** Vercel's Hobby plan is non-commercial. Confirm which plan camphawk.app is on
  before adding traffic.

## Tools, skills and connectors (free)

| Need | Tool | Cost / terms |
|---|---|---|
| Data processing | Node (the build script), GDAL/`ogr2ogr`, `osmium` for Geofabrik OSM extracts | Free, open source |
| Editing / tracing geometry | QGIS (desktop), JOSM or iD (OSM), geojson.io | Free |
| Imagery to trace | USDA NAIP, USGS National Map | Public domain. **Not** Google (terms forbid tracing), and **not** Esri or Bing outside OSM |
| Terrain (hilly campgrounds) | USGS 3DEP elevation + `gdaldem hillshade` | Public domain. Upper Pines' tile showed a seam where 1 m lidar meets coarser data; needs smoothing before use |
| Rendering | SVG from JSON (what the lab does). MapLibre GL + PMTiles only if we want a zoomable map later | BSD/MIT, $0 |
| Tile/blob hosting | Cloudflare R2 (connected to this session) | 10 GB and egress free |
| Database | Supabase (connected) or CampHawk's existing Postgres | Free tier |
| Symbols | NPS map symbols | Public domain |
| Design | Our design skills; Inkscape for symbol drawing | Figma's free tier is 3 files; Felt's free plan bans business use |
| Skills | `design-direction`, `camphawk-design` (binds the look), `ui-audit`; the `campground-maps` skill (written 2026-10-08; loads the playbook) | — |
| MCP | OSM/Overpass MCP servers exist (MIT), but they hit the public Overpass servers, which discourage production use and were unreachable from this container. Use Geofabrik extracts | — |

## The mockup: what it shows

**Upper Pines.** Sites, roads, restrooms, kiosk, parking, shuttle stop, trails and the river all
come from public data.

**The calendar and the map work together:**
- Pick a night, and its open sites become green tick pins with their numbers.
- Tap one for its facts and the Book hand-off. A single open site opens on its own.
- The day panel's **Map** button jumps to the site on the map.

**The rules it follows:**
- **No state by colour alone.** Open is a pin, a tick and a number; everything else is a plain dot.
- **Water is never blue,** because blue means the hand-off to a provider in CampHawk.
- **Only open sites are buttons.** The day panel stays the list.
- **Distances are said to be straight lines.**
- **Site numbers are thinned** to what fits at the current width.

**Lab data changes:** the seven example sites now have RIDB's real types. The lab had invented
"Loop A, tent only"; Upper Pines has no named loops in RIDB.

## Review rounds (separate critic agent, against an NPS park map)
- **Round 1: 5.5/10.** No way to find a given site on a phone, service symbols too heavy, Book
  far from the pin, weak roads, text "▲N". All addressed: Find a site, zoom (the map drawn
  1600px wide in a pannable frame), numbers beside their dots away from the road, outline
  symbols, Book straight under the map, a real north arrow, a scale that follows the zoom.
- **Round 2: 7/10, "fix then ship".** It found numbers sitting between two dots, which can name
  the wrong site. Fixed after the round: a number is placed only where every other dot is at
  least 6px farther than its own (tested; mutation-checked). Also fixed: footprints showing
  under restroom symbols, symbols under pins, symbols cut off at the edge.
- **Still open (not done, on purpose or for time):**
  - The frame isn't fitted tightly. About 30% of the desktop map is river and trail with no
    sites.
  - The river is a stair-stepped USGS polygon, and roads show facets when zoomed. They need
    smoothing in the build.
  - Unzoomed on a phone only a few numbers fit. The zoom button says "Zoom in for site
    numbers".
  - About a quarter of sites have no number even zoomed. Find a site reaches all of them.
  - No hillshade or tree texture: the valley floor is flat, we have no canopy data, and the
    elevation tile has a seam.

## Open questions for the owner
1. Recreation.gov first, then RC? (Recommended; reasons above.)
2. May we email geodata@parks.ca.gov as CampHawk?
3. For RC without State Parks data: trace from aerial photos (our own, approximate), contribute
   to OSM, or wait?
4. Is a straight-line "restroom about 90 ft" helpful, or would you rather have nothing than an
   approximation?

## The 50-campground sample (Recreation.gov, 2026-10-07)

**The question:** how many Recreation.gov campground maps can go live without a person, and what
stops the rest? Build: `studio/campground-maps/` (README has the commands). Review page:
`/private/camphawk/golden-hour/admin/site-maps`.

### How it was drawn
- **Population** (RIDB export of 2026-10-06): campgrounds that are reservable and enabled,
  counting overnight sites that aren't staff sites, with a point for at least 90% of them. That
  is **3,212**. The earlier "3,623" counted day-use sites too, so 411 of those were picnic and
  shelter facilities with no overnight site.
- **1,016 of the 3,212 are a single unit** (a cabin, a fire lookout, a guard station, one group
  site). They hold 1% of the sites and need a location, not a site map. They are counted, not
  sampled.
- **The sample is 50 of the other 2,196**, stratified by agency (Forest Service 30, Army Corps 12,
  Park Service 6, BLM 2) and random within each (seed 20261007; `sample.mjs` re-draws it exactly).
- **Changed once, and said so:** the first draw took all 3,212, and 17 of its 50 were single
  units. The rule was changed to two or more sites before any map was built.

### How each map was checked
- **The automatic check (`qa.mjs`)** has seven checks: sites with a point, stacked points,
  outliers, spread, distance to the drawn roads, inside OpenStreetMap's campground outline, and
  agreement with OSM's numbered pitches.
  - **The thresholds were fixed before the sample was built**, from Upper Pines (measured: sites a
    median 14 m from the Park Service's roads, worst 19 m) and State Parks' 1-9 m.
  - Tested, 19 of 19 mutants killed (six only after the tests were fixed).
- **A first look:** every map over the USDA aerial photo (NAIP, public domain), drawn by
  `aerial-check.mjs` and judged by eye. It gives one of four calls: good, usable (sites right, some
  roads missing), not usable as drawn, or can't tell.
  - It is one look at 0.6-1 m imagery. Under trees a pad can't be seen, so "good" there means
    nothing looked wrong.
  - The calls are in `src/lab/camphawk/round2/maps/sample-review.ts`, and shown on the review page
    apart from the owner's own decisions.

### What it found
| The check said | Good | Usable, roads incomplete | Not usable as drawn | Can't tell |
|---|---|---|---|---|
| Ready (32) | 18 | 12 | 0 | 2 |
| Needs a look (18) | 6 | 0 | 12 | 0 |

- **Ready on its own: 32 of 50 (64%).** Across the 2,196, that is 50-76% (Wilson 95%), about
  1,100 to 1,670 maps.
- **No map the check passed looked unusable.** The check never let a map through that would send
  someone to the wrong loop.
  - **But 12 of the 32 it passed are missing some campground roads** (a spur, the inner lanes).
    Their sites are right, so they're usable, not polished.
  - The check measures how far sites are from the roads that ARE drawn. It can't see a road that
    is missing when another road passes close.
- **6 of the 18 it held were fine:**
  - three were held only for one site with no point;
  - Cottonwood Group and Antietam Creek are walk-in sites, legitimately far from a road;
  - White Rock's cabins sit outside OSM's campground outline, as cabins should.
- **After one look: 38 of 50 (76%; 63-86%) can go live.**
- **The 12 that can't, and why:**
  - **9 are missing campground roads:** Yellowbottom, Twin Peaks, Cave Creek, Dog Creek, Murrell,
    Covered Bridge, Salt Springs, Pringle Falls, Edna Creek.
  - **3 aren't one campground:** Rabbit Valley spreads over 8 km, Medicine Lake is several
    campgrounds under one listing, and Pioneer Trail's three group sites span 770 m.
- **RIDB's site points were right wherever the pads could be seen.** Not one point was seen off
  its pad. The weak layer is roads, not sites.
- **Where the layers came from:**
  - Roads: OpenStreetMap 43, Park Service 6, none 1 (Rabbit Valley, too spread to fetch). Forest
    Service system roads were never needed.
  - Water: USGS 11, OpenStreetMap 38, none 1. **USGS's hydrography service timed out for hours that
    day**, so most maps fell back to OSM's lakes and rivers. Each map records its source.
  - No build failed.

### The owner's review of the sample (2026-10-08)

The owner approved all 18 maps the first look found usable (12 with traced roads, 6 flagged by the
check but fine on the photo) and kept the other 5 hidden. So **45 of 50 maps are publishable** and
5 show "not drawn yet". This was one review of a session's first look, grouped and linked; review
time per map was not measured. Recorded in `src/lab/camphawk/round2/maps/decisions/wave-00.json`.

### What would raise it (owner's call)
1. ~~**Pick the road source by fit, not by agency.**~~ **Built the same night**, with two more
   sources than first measured (Forest Service and Census roads); it helped 4 maps on its own,
   not 1. See "Roads: picked by fit, then traced".
2. **Trace the missing loops from NAIP.** ~~Into OpenStreetMap~~ **Built as our own trace files
   instead** (same section): a person draws them on the review page and the build adds them.
   Putting them into OpenStreetMap as well would fix everyone's maps; that needs the owner's own
   OSM account (no automated edits), and is still open.
3. **Draw the camper's map over the aerial photo** instead of a road layer. This fills every road
   gap at once, but it changes the look, the photos can be a few years old, and pages get heavier. It is a
   design decision, not a fix.
4. **Split multi-campground listings** (Medicine Lake) into one map per cluster, and show
   dispersed areas (Rabbit Valley) as a list of areas, not one map.
5. **Single units** (1,016) get a pin on a small area map, not a site map.

### Not measured
- How long a person takes per map.
- Whether OSM is better or worse in the rest of the country than in this sample.
- Positions under dense canopy (the photo can't show them).
- The sample doesn't touch ReserveCalifornia, whose route is State Parks' layer, above.

## Roads: picked by fit, then traced (2026-10-07, night)

The sample showed the gap is roads, not sites. Two fixes, both built and tested.

### 1. Pick the road source by fit (`studio/campground-maps/roads.mjs`)
- **Four sources, one per map** (two sources' copies of one road would draw it twice):
  - the Park Service's GIS;
  - OpenStreetMap;
  - the Forest Service's system roads (`EDW_RoadBasic_01`);
  - the Census Bureau's TIGER roads (`tigerweb.geo.census.gov`, public domain), new.
- **The rule:** measure every site's distance to each source's roads and take the source with the
  shortest "9 in 10 sites within" (p90) distance. A missing loop is exactly what moves that number.
  The usual order (Park Service, OpenStreetMap, Forest Service, Census) still wins when its p90 is
  within 5 m or a quarter of the best, whichever is larger.
- **The margin was set after measuring the sample, not before** (unlike the QA thresholds), so it
  is fitted to these 50. Tested on the sample's own cases (`scripts/campground-maps-roads.test.mts`,
  8 of 8 mutants killed).
- **What it changed:** 10 of 50 maps took a different source. Twin Peaks went from the Park Service
  to OpenStreetMap. Three went to Census roads (Cave Creek, Dog Creek, Udall Park), and six to the
  Forest Service (Covered Bridge, Salt Springs, Colorado, Dennis Cove, Blue Lake Creek, Edna Creek).
  - **Ready on its own went from 32 to 36.** Twin Peaks, Dog Creek, Covered Bridge and Edna Creek
    now pass.
  - **Each change was checked over the photo:**
    - better and right: Twin Peaks, Dog Creek, Edna Creek, Colorado;
    - better, still missing lanes (then traced): Cave Creek, Salt Springs, Udall Park;
    - can't confirm under canopy: Covered Bridge, Blue Lake Creek, and Dennis Cove, whose Forest
      Service loop runs exactly through the site points, as if one was drawn from the other.
- The review page shows each map's fits for all four sources and why the one used won.

### 2. Trace what no source has (`studio/campground-maps/trace.mjs`, the review page)
- **The file:** `studio/campground-maps/traces/ridb-<id>.json`, roads and points in degrees, so it
  survives a rebuild. The build checks it and stops on a bad one.
  - A road can be named and marked a through road.
  - `replace: true` makes the trace the map's only roads. That's for a map whose source has the
    roads but draws them in the wrong places (Lost Creek: up to 20 m off).
  - Points are restrooms and water taps.
- **The photo is USDA NAIP (public domain)**, so what is traced from it is our own work, with
  nothing to license. Credits say "traced by CampHawk from USDA aerial photos".
- **A traced map always waits for a person:** the automatic check has an eighth check, "Traced from
  the aerial photo", which holds any map with traces for approval, however well its sites fit.
- **The tool** ("Trace what's missing", on each map's page):
  - draw roads, restrooms and water taps over the photo at 1×, 2× or 4×;
  - snaps to a nearby road, so a new lane joins the one it leaves (the join is ringed);
  - works by keyboard (arrows move a cross, Enter places a point, Escape finishes);
  - Finish road and Undo stay in reach at the bottom of the screen while a road is being drawn;
  - each road is numbered on the photo, matching the list, and a row you point at haloes its road;
  - a road can be named, marked a through road, or continued later (under Edit);
  - "Replace the source's roads" asks first, then says the source's roads are hidden;
  - a deleted road or point can be brought back until the next change;
  - saved in the browser. The camper's map preview shows the traces at once. The page and the
    queue say the traces aren't built yet, and Approve becomes "Approve without my traces";
  - "Download trace file" gives the exact file the build reads. It goes on the map when a session
    adds it to `traces/` and rebuilds (lab: there is no server to save to).
- **Review:**
  - a UI audit (Vercel's guidelines plus the house rules) found three must-fixes: taps on phones,
    an undo for deletes, and road numbers on the photo. All were fixed.
  - a separate critic agent scored it 6.5, then 8/10, with every must-fix and should-fix of
    both rounds made.
  - Not checked on a real phone: whether, at 2× and 4×, the sticky road bar covers points you
    want to place at the bottom of the visible photo. (Scrolling the page clears it.)
- **Tested:**
  - lab arithmetic and file round trip (`src/lab/camphawk/round2/maps/trace.test.mts`, cross-checked
    against the builder's own projection);
  - the build's file check (`scripts/campground-maps-trace.test.mts`, all mutants killed);
  - two browser checks. They cover: mouse, keyboard and point positions; reload, the preview and
    the queue tag; continue and undo; replace-confirm; download validated by the build's own
    check; delete and undo-delete; the phone zoom; and a built-in trace.
  - Mutation round on the browser checks: 8 of 8 killed. One was killed only after a
    point-position check was added, and one was the duplicated-badge bug, put back on purpose.

### What a session traced, and what it didn't
- **Traced, 13 maps:** Udall Park, Cave Creek, Salt Springs, Pringle Falls, Preston Bend,
  Trimmer, Six Mile, Lost Creek (whole road layer replaced), Murray Bay, Buck Hall, Lower Little
  Truckee, Rio de las Vacas and Murrell Park.
  - **Only what could be seen was traced.** Each was checked over the photo after rebuilding, and a
    trace that sat off the visible road was moved.
  - Every trace file has a note saying what was left out and why.
- **Left alone:**
  - Yellowbottom and Hearts Content are under full canopy.
  - Ward Mountain's and Dog Creek's missing pieces are short spurs that can't be made out.
  - Crystal Creek's drawn spur is within a few metres of its track.
- **No restrooms or water taps were traced by the session.** A building on the photo can't be
  told from a shed with confidence. The tool lets a person place them.

### The result
- **After one look: 45 of 50 (90%; 79–96% across all 2,196), up from 38.**
  - 32 good, 10 usable with some lanes still missing, 3 that passed but can't be confirmed under
    canopy.
  - Of the 23 the check holds, 18 are usable on the photo: 12 with roads traced from it, and 6 held
    for other reasons (one site with no point, walk-in sites).
- **Ready on its own: 27 (40–67%).** That is lower than before on purpose: 12 of the maps that would
  pass now wait only for someone to approve their traced roads.
- **The five left:**
  - Rabbit Valley, Medicine Lake and Pioneer Trail aren't one campground (option 4 above);
  - Yellowbottom is under full canopy, and only one short lane shows;
  - Murrell Park: no lanes to its sites are visible, though Recreation.gov allows a 20 ft vehicle
    at each.
- **Not measured:** how long a person takes with the tool. A session traced and checked the 13
  maps in about three hours, but that includes building the checking aids, and it was done from
  coordinates on a grid, not with the tool.

### Restrooms and water: what the agencies publish
- **The Forest Service publishes text only, not locations.** `EDW_RecInfraRecreationSites_02` has
  one point per site, with `restroom_availability` ("Vault toilet(s)") and `water_availability`
  ("drinking water is available from faucets").
- So locations come from the Park Service (its own parks), OpenStreetMap or a person's trace. In
  the sample, 20 of 50 maps have a restroom and 7 a water tap.
- **Not built:** saying "Vault toilets; water from faucets (locations not mapped)" from that text,
  where the map has none.

## The map review screen (lab mock of CampHawk's admin, 2026-10-07)

`/private/camphawk/golden-hour/admin/site-maps`. Built with `design-direction`, gates 1, 3, 5
and 6. Gate 2's references are CampHawk's own admin (AdminShell, Books), because the look is fixed
and this is one more section of it. There are no alternative directions to offer.

**Brief.**
1. *Subject and audience:* the owner (or, later, a helper) at a desk or on a phone, deciding
   whether a map CampHawk drew is right before a camper relies on it to find a site. Daylight
   work, so light. That is CampHawk's only theme anyway.
2. *Mode:* Operate. Clarity first; the brand lives in the admin shell, the type and the map.
3. *The one job:* say which maps can go live, and make the ones that need a person quick to judge.
   It works if a reviewer can clear a "Needs a look" map in under a minute with the aerial photo.
4. *Fixed:* CampHawk's admin language (forest sidebar, `PageHeader`, `Panel`, `StatusMark`:
   shape and word, never colour alone), its tokens and its copy rules (`camphawk-design`).
5. *Free:* the thumbnail drawing, the reasons summary, the detail layout, how the aerial check
   reads.

**Direction contract.**
- *Thesis:* the evidence is the interface. Every verdict carries its reason in words, and every
  map can be held up against the ground. It refuses the category default, a table of green and
  red dots.
- *World:* paper page, white panels, forest sidebar. Status uses the house marks: Ready is a round
  tick, Needs a look a triangle, Can't be drawn a round cross. Each mark carries its word, and its
  colour comes last. Thumbnails are drawn in ink on shell (roads as white strokes with a muted
  casing, sites as ink dots, water in `ch-map-water`), the same drawing as the camper's map.
- *First viewport (1440):*
  ```
  [forest sidebar | Site maps (title, 26px)                                   ]
  [  Overview     | 50 Recreation.gov campgrounds, drawn at random…            ]
  [  …            | [forest KPI: N of 50 ready on their own] [Needs a look] [Can't] ]
  [  Site maps ▌  | [Why maps need a look: reason bars]                        ]
  [               | [All · Ready · Needs a look · Can't be drawn]  filter pills ]
  [               | [card][card][card][card]  thumbnail, name, mark+word, reason ]
  ```
  At 390 the sidebar becomes the slim forest header with a tab row, and the cards stack one per row.
- *Signature moment:* the aerial check. In a map's detail the same frame is shown over the USDA
  aerial photo (NAIP, public domain), with sites and roads drawn on top, so "is site 42 on a real
  pad?" is answered by looking.
- *Assets:* none generated. The maps are code (real data); the photo is NAIP, loaded live from
  USGS, never committed.

**Critic rounds** (a separate agent, against CampHawk's admin and the best triage tools):
- **Round 1: 6/10, "fix then ship".** The findings:
  - Approve stayed the primary button even where the first look said "not usable".
  - The decision scrolled away behind the photo.
  - The photo was shrunk, with dead space around it.
  - The cards sat under two summary panels.
  - Thumbnail water had hard edges.
  - The checks hid their result on phones.
  - All fixed in one batch:
    - the firm button follows the evidence, with a third outcome, "Needs roads added";
    - a sticky rail holds the first look, the failing check and the decision;
    - the photo fills the column, with thin site rings and a strength slider;
    - cards come first, and quick approvals lead the queue;
    - water is clipped to the frame, and phones get a stacked checks list.
- **Round 2: 7/10, "ship after small fixes".** Its fixes were made after the round: failing checks
  sort first, one label style, the headline tile split into lines, thinner rings, the failing
  check in the rail, a visible slider value.
- **Still below Linear and Mapbox Studio, by its own account,** on keyboard flow and on zooming into
  the photo. Single-key shortcuts were left out on purpose: WCAG 2.1.4 needs a way to turn them off.
- **A UI audit (`ui-audit`) found three items, all fixed:** 40px controls raised to 44px, heading
  levels in the summary, and the photo's size attributes.

## Wave 1: the 100 most-wanted Recreation.gov campgrounds (2026-10-08)

**Wave 1 is 100 campgrounds chosen by demand, not at random,** so its shares describe these 100
and do not estimate the 2,045 still to draw. Built from the RIDB export of 2026-10-07 (the
population rule gave the same 3,212 / 1,016 / 2,196 as the 10-06 export). Review it at
`/private/camphawk/golden-hour/admin/site-maps?wave=1`.

### What went in
- **16 campgrounds a CampHawk user has watched.** That's all of them in the 2,196 that weren't
  already built. (An earlier count said 17; corrected.) **Which 16 is not recorded anywhere in
  this repository**: the wave's spec and manifest hold no reason per campground and aren't in
  the plan's order (`committedPicks`), because the repository is public and the watched list can
  point to a person (playbook §4.2).
- **84 most-reserved, by agency share of what's left:** Recreation.gov's FY2025 overnight
  camping reservations per facility (`reservations2025.zip`, 487 MB, from the RIDB downloads
  page; only `facilityid` was kept, never a customer column).
- By agency: Forest Service 59, Army Corps 23, Park Service 14, BLM 4.
- They are big, busy campgrounds: Mather (48,193 reservations a year), Watchman, Gros Ventre,
  Colter Bay, Jumbo Rocks.

### How it was built
- **OpenStreetMap came from regional extracts** (OpenStreetMap France, 2026-10-07), not the
  API. Measured:
  - 102 boxes were cut in one pass per extract in 363 s.
  - **On 13 maps compared, the extract and the API gave the same features.**
  - Downloads ran 0.25 to about 30 MB/s; `us-northeast` (2.0 GB) took about 40 minutes.
- **Roads by fit:** OpenStreetMap 80, Park Service 13, Forest Service 5, Census 1, none 1.
- **Water:** USGS 99, none 1. USGS answered all day this time.
- **No build failed.** Eight first waited for their region's extract, then built.

### The automatic check against the first look over the photo
Every map was looked at over the aerial photo; wide frames were zoomed on a gridded view
(`aerial-grid.mjs`).

| The check said | Good | Usable, roads incomplete | Not usable as drawn | Can't tell |
|---|---|---|---|---|
| Ready (48) | 34 | 10 | 2 | 2 |
| Needs a look (52) | 15 | 16 | 18 | 3 |

- **Usable after one look: 75 of 100 (95% interval 66-82%).** That counts the maps whose traces
  wait for approval. **That is below the sample's 79-96%, and outside it.** The playbook says to
  stop and ask the owner when that happens (§5).
- **By agency:**
  - Park Service: 14 of 14;
  - BLM: 4 of 4;
  - Forest Service: 46 of 59 (78%);
  - **Army Corps: 11 of 23 (48%; 29-67%).** Corps parks are large lake campgrounds spread over
    peninsulas, and OpenStreetMap often has only their entrance road.
- **The watched 16: all usable** (11 good, 5 usable).
- **The check passed 4 maps the photo doesn't support.** The sample had none. Two are held:
  - Cave Spring: two of its six loops have no road. The check reads the median distance to a
    road, and two thirds of the sites are near one.
  - Bloomington East: four areas over 1.4 km, numbers overlapping.
  - Wheeler Gorge and Cagle are "can't tell", because their sites sit off the drawn roads
    under canopy.
- **Why the 20 are held:**
  - **10 aren't one campground's map:** Diamond Lake, Lost Lake, Dinkey Creek, Au Sable River,
    North Bend, Holiday, Seven Points, Ives Run, Bloomington East, Dam Site. They wait for the
    split-listing design the owner approved for after wave 1.
  - **9 are missing roads the photo can't supply under canopy:** Cave Spring, Hume Lake,
    Rancheria, Twin Lakes (SC), Kendall, Canal, Gunter Hill, Baileys Point, Piney Grove.
  - **1 has repeated site numbers:** La Wis Wis (several loops each have a 005, 010, 015).
- **New failure shapes, not seen in the sample:**
  - repeated site numbers;
  - walk-in loops reached by footpaths (Watchman's F loop), which aren't roads to trace;
  - dispersed river sites over 35 km (Au Sable);
  - a facility with the wrong state in RIDB (Hardin Ridge, Indiana, listed under Maine; shown
    as published).
- **RIDB's points held up again.** No point was seen off its pad where the pads show. The gap is
  still roads, and now also split listings.

### Traced
- **9 maps were traced from the photo:** Moraine Park, Floating Mill, Sycamore Grove, Red Rock
  Canyon, Indian Boundary, Heaton Bay, Defeated Creek, Gunter Hill and Baileys Point.
- Every trace was checked over the photo after the rebuild, and each file's note says what was
  left out.
- Gunter Hill and Baileys Point stay held: only their open halves could be traced.
- **Looked for and not traced:**
  - Oh Be Joyful: the only track is across the river.
  - Watchman F: footpaths, not roads.
  - Juniper Springs: the track leads elsewhere.
  - Canal, Gun Creek and Dam West: the lanes don't show.
- **Still worth a person's trace on the review page:** White Oak (lane past 073 to 083), Hume
  Lake and Piney Grove (lanes show in places).

### Also found and fixed while building it
- **Service points were dropped by name.** The Park Service types its taps "Potable Water" and
  its toilets "Toilet". `pois.mjs` now maps every published type to the names the map draws.
  19 maps were rebuilt, including Upper Pines, where a stray "Campground" point became its
  water tap.
- **Tall frames had no photo.** USGS serves at most 4,000 px a side and answers a bigger ask
  with a JSON error under an image header. `naip.ts` scales the request.
- **The review page offered "Keep it hidden — not one campground" for maps held over missing
  roads.** The first offer now follows what held the map (`suggestedDecision`).

**The owner decided wave 1 the same day:** groups A and B approved (31), C and D hidden (25),
recorded in `maps/decisions/wave-01.json`.

## Wave 2: the next 100 by reservations (2026-10-08)

Built from the same export. **Nobody new is watched** (the 23 Recreation.gov campgrounds watched on
CampHawk are the same as for wave 1), so all 100 are the most-reserved of each agency: Forest Service
60, Army Corps 25, Park Service 12, BLM 3. Like wave 1, they were picked by demand, not at random.

- **Built:** 100, no failures. Russian River (Alaska) was read from the OSM API, since no extract
  covers Alaska.
- **Roads by fit:** OpenStreetMap 72, Forest Service 12, Park Service 8, Census 7, none 1.

| The check said | Good | Usable, roads incomplete | Not usable as drawn | Can't tell |
|---|---|---|---|---|
| Ready (51) | 20 | 18 | 12 | 1 |
| Needs a look (48) | 10 | 15 | 21 | 2 |
| Can't be drawn (1) | 0 | 0 | 1 | 0 |

- **Usable after one look: 61 of 100 (51–70%).** Lower than wave 1 (75) and the sample (90).
- **By agency:**
  - Forest Service: 40 of 60;
  - Park Service: 9 of 12;
  - BLM: 3 of 3;
  - **Army Corps: 9 of 25 (20–55%)**, again the weak group.
- **The check passed 13 maps the photo doesn't support** (wave 1: 4). Most are Army Corps lake
  campgrounds of 1.0–1.5 km whose areas sit on separate points of a lake. They fit the check's
  1.5 km spread limit, and the numbers still overlap.
- **Why 36 are held:**
  - **19 are split listings** (several areas apart). This is the biggest single reason, so the
    area design (below) matters most.
  - The rest are missing roads under canopy.
  - One, Clear Springs (TX), has a single site that RIDB places 2,300 km away, in California.
    The other 100 sites are in one place; a build rule to drop such a point is not written yet.
- **Traced:** Cochiti's west loop and Tule's north lanes, both checked over the photo.
  - Manzanita and John F Kennedy were zoomed: no lane shows.
  - Still worth a person's trace: Bakers Hole, Barton Flats, Seneca Shadows, French Camp,
    North Campground (UT), Eastbank, Axtel.
- **New:**
  - Russian River (AK) has no NAIP photo (NAIP doesn't cover Alaska), so the call is "can't tell".
  - Camp 4 (Yosemite) is walk-in, so it has no campground roads by design.

### Split listings and single units: designed (lab comps)
Contract, critique and measurements: `docs/design/campground-maps-areas.md`. Comps:
`/private/camphawk/golden-hour/admin/site-maps/layouts`.

**The owner's calls (2026-10-08):** pass A and B (23 approved: 2 traced, 21 flagged but fine on the
photo), hold C and D (39 hidden). Recorded in `maps/decisions/wave-02.json`.

## Areas built in: split listings and single units (2026-10-08)
**The owner picked split A (overview, then one area at a time) and single A (map and facts side by
side, with terrain).** Built into the build, the check and the review page (playbook §1, §5.1,
§5.2).

**Which listings are areas** (`build.mjs` `viewOf`, `splits.json`):
- **27 listings rebuilt as areas:**
  - 21 called split by the first look (waves 1 and 2);
  - 6 spread over 1.5 km, or called split and over it anyway;
  - 1 from the sample (Medicine Lake).
- 2 are dispersed and stay held: Au Sable (73 groups) and Rabbit Valley (14).
- 3 are kept as one map by a call:
  - Strawberry Bay and Gros Ventre, which the owner approved as one map;
  - Clear Springs, whose spread is a stray point 2,300 km away. The fix there is dropping the
    point, which is not written yet.
- Not added:
  - Axtel and Moutardier were called "partly" split, but their loops fit in one 1 km area, so a
    call would change nothing.
  - Clear Creek can't be drawn at all (26% of its sites share a spot), so it records no areas.

**The check, per area:** every split waits for a person (`areas`). In waves 1 and 2, wave 2's
summary went from 51 to 45 "ready": six maps that passed every check as one map now wait as areas.
The owner had held all six.

**The first look over the areas' overviews** (every listing, screenshotted):
- **Found and fixed:** an area at the listing's edge lost its outline and number to the frame
  (Medicine Lake, Hardin Ridge, Airport Park, Bolar Mountain, Ives Run). The overview now makes
  room for both.
- **Split fixes it (14):** the areas follow the real clusters, and the hold was the split alone (or
  an area check the photo already answered).
  - Medicine Lake 255303 (sample)
  - Dinkey Creek 232136
  - Ives Run 233523
  - North Bend Park 233563
  - Seven Points 233626
  - Wawona 232446
  - Indian Cove 232472
  - Airport Park 232511
  - Cedar Ridge 232546
  - Forrest W. Bo Wood 233496
  - South Marcum 233611
  - Shenango 233627
  - Outlet (Melvern) 233695
  - Bolar Mountain 234557
- **Split right, but an area still lacks roads or is flagged (6):**
  - Holiday 232607: the south-west cluster has no roads.
  - Bloomington East 233700: internal lanes.
  - Willow Bay 232127: the east cluster's lanes; its 052–102 area sits a median 47 m from roads.
  - Pine Valley 232244: the D loop's lane.
  - Ray Behrens 233597: the south area's lanes.
  - Assateague 232507: the oceanside area sits a median 33 m from roads, and none of its sites
    are inside OpenStreetMap's outline.
- **The split itself isn't right yet (7):**
  - **Coarse:** one area holds several clusters, because areas are cut at 1 km and these
    clusters sit closer than that. Dam Site 232567 (also lanes missing), Sweetwater 232715,
    Lithia Springs 233539, South Sandusky 233613, and Lost Lake 251434 (the F row and two H sites
    1 km apart in one area).
  - **Diamond Lake 231980:** five areas cut by position; the outlines still touch.
  - **Hardin Ridge 232056:** eight areas named by position because its site ranges interleave,
    one of them a 2-site area, and five areas sit far from roads.
- **Naming:** an area named by position says where along the listing's long axis it is ("West
  end", "Middle"). On a round lake that can read oddly (Bolar Mountain's "Middle" is south of its
  "West end").

**The owner's calls (2026-10-08):** approve the 14 the split fixes, keep the other 13 hidden.
Recorded in each wave's decisions file ("Approved as areas" / "Kept hidden as areas").

**Tighter areas (owner, same day):**
- **A loop now joins the area before it only when the two touch** (within the 200 m gap). Lost
  Lake's two H sites, 1 km down the lake, are their own area now; no other listing's areas changed
  (checked on all 250 maps).
- **A split call can set the cut,** read off the photo: `gap` (metres between clusters) or
  `maxSpan` (metres across one area):
  - Sweetwater: gap 150 m, so 3 areas;
  - Lithia Springs: gap 80 m, so 3;
  - South Sandusky: gap 120 m, so 4;
  - Dam Site: areas of at most 400 m, so 6 lettered areas.
- On the photo, each area now holds one cluster for Lost Lake, Sweetwater, Lithia Springs and
  South Sandusky. Dam Site's areas are right, but three of them still sit far from roads. All five
  stay hidden until the owner looks again.

**Single units:** the check and the location map are built. No wave has drawn one yet: the waves
by demand pick from the multi-site population. A unit wave is next (playbook §10).

## The parallel rollout (waves 3 to 39, from 2026-10-08)
Eleven child sessions, one batch of waves each (playbook §5.4); this session merges each batch,
makes the final check and records pass or hold (`decide-wave.mjs`). Each child's handoff is folded
in here.

| Batch | Waves | Maps | Passed | Held | Final check |
|---|---|---|---|---|---|
| northeast-api | 24, 39, 25, 33, 34 | 283 | 33 | 250 | 18 looked at over the photo (all 5 traces, all 3 splits, 10 sampled): agreed with all 18; `usable` re-read: 4 held |
| colorado | 22, 23, 35, 36 | 232 | 120 | 112 | 30 looked at (all 8 traces, all 5 splits, 17 sampled): agreed with all 30; `usable` re-read: 11 held |
| west-a | 3, 4, 5 | 283 | 169 | 114 | 31 looked at (all 13 traces, all 6 splits, 12 sampled): agreed with all 31; `usable` re-read: 7 held |
| west-units-b | 30, 31, 32 | 266 | 132 | 134 | 19 looked at (all 7 traces, 12 sampled): agreed with 17; held 2 the child passed (whole campgrounds booked as one "Standard" site) |
| west-b | 6, 7, 8 | 283 | 110 | 173 | 18 looked at (all 3 traces, both splits, 12 sampled, plus Packard Creek's stray point): agreed with all 18 at the time; `usable` re-read: 79 held, 6 of them maps I had agreed with |
| west-units-a | 26, 27, 28, 29 | 354 | 239 | 115 | 22 looked at (all 6 traces, 16 sampled): agreed with all 22 |
| south-b | 17, 18, 37 | 222 | 100 | 122 | 27 looked at over the photo (all 16 traces, both splits, 9 sampled), then every `usable` note re-read: 25 of 50 usable held (see below) |
| midwest | 19, 20, 21, 38 | 296 | 146 | 150 | 36 looked at (all 7 traces, all 17 splits, 12 sampled), then every `usable` note re-read: 47 of 112 usable held |
| south-a | 14, 15, 16 | 271 | 109 | 162 | 24 passing maps looked at over the photo (traced and split maps that pass, 9 sampled): agreed with all 24; the child called waves 15 and 16 under the corrected `usable` bar and re-called wave 14 |
| west-d | 12, 13 | 189 | 80 | 109 | 19 passing maps looked at over the photo (passing traces and splits, 10 sampled): agreed with all 19; the child called under the corrected `usable` bar |
| west-c | 9, 10, 11 | 282 | 148 | 134 | 21 passing maps looked at over the photo (passing traces, 15 sampled): agreed with 20, held Silver Creek (232187, an angular ring through the trees) |

**northeast-api (2026-10-08):**
- **Wave 24 (New England, New York, Pennsylvania):** 40 built. First look: 4 good, 20 usable,
  6 hold, 10 unsure (full summer canopy over many New England forest campgrounds).
  - Held: Tracy Ridge, Waterville (points around a treatment pond and a construction yard),
    Wildwood, East Branch, Bush, and Tompkins (lettered sites and Loop P with no lane).
  - 1 traced (Camp Gateway Sandy Hook). 3 split calls (Twin Lakes, Susquehannock with gap 150 m,
    Tompkins).
- **Wave 39 (northeast single units):** 23 built. First look: 10 good, 3 usable, 2 hold, 8 unsure.
  - The six Allegheny boat-in sites are under canopy (unsure). The "road within 700 m" check
    passes them on lakeside roads that don't reach them.
  - 4 drives traced.
- **Waves 25, 33, 34 (Alaska, Hawaii; OSM API): all 220 held.**
  - **USGS's NAIP service returns an all-black image for every Alaska frame and for both Hawaii
    listings** (measured on each pin: 87–88% black pixels).
  - So nothing there can be judged over a photo. These need another public-domain photo source,
    or the owner's call to pass on the map alone.
  - Four Alaska listings can't be drawn (every site on one spot). Joe T. Fallini (Nevada) spans
    4,974 km: its listing's points are wrong.

**colorado (2026-10-08):**
- **Waves 22 and 23 (Colorado, multi):** 126 built. First look: 59 good, 45 usable, 17 hold,
  5 unsure.
  - 6 traced. 5 split calls kept; 1 dropped because the area rules couldn't honour it.
  - **Census (TIGER) roads often come out as angular outlines that follow nothing**, as do a few
    OSM ones.
  - **A single RIDB point hundreds of km from the rest** (231864: 260 km; 232364: 870 km) makes the
    build show the listing as areas over a useless frame. Both held. The outlier rule should drop
    such a point; not built.
- **Waves 35 and 36 (Colorado, single units):** 106 built. First look: 23 good, 4 usable,
  77 hold, 2 unsure.
  - **New failure mode: 65 of the 106 "single units" are whole campgrounds booked as one
    "Standard" site** (Pike–San Isabel and San Juan). Their point is a placeholder on an entrance
    road or a junction, never on a pad.
  - The unit check passes them, so only the photo catches them. All held.
  - They need a population rule (one site named "Standard" is a campground, not a unit) and the
    campground's own map, or a "whole campground" design.

**west-a (2026-10-08, California, Nevada, Utah, Arizona, Oregon):** 283 built. First look: 82 good,
94 usable, 58 hold, 49 unsure.
- 13 traced, including Needles (Canyonlands), where every road was retraced because the source
  ran 10 to 20 m off. 6 split calls, each area holding one cluster on the photo.
- New: OSM's bubble-shaped loops (Lassen: Manzanita, Summit, Butte) are a recurring hold.
  Salmon Creek's site 033 sits 25 km away at a highway pull-off.
- Tall frames fail `aerial-grid.mjs` at the default 1,600 px width (USGS's 4,000 px limit); a
  1,200 px box works.

**west-units-b (2026-10-08, western single units):** 266 built. 7 traced (guard station drives,
group-site lanes).
- **Wave 32 is mostly not units:** 50 of its 89 listings are whole campgrounds with one
  "Standard" site.
- The child passed two of them. **The final check now holds every listing whose one site is named
  "Standard"** (`decide-wave.mjs`, tested), so the rule doesn't depend on each child's call.

**west-b (2026-10-08, us-west extract, multi-site):** 283 built. First
look: 61 good, 128 usable, 25 hold, 69 unsure (Pacific Northwest canopy).
- 3 traced (Lower Billy Creek, Chavez Crossing, Moose Creek Flat). 2 split calls: Swan Creek
  (two clusters 800 m apart) and Sand Flats Group C, which the build shows as dispersed groups of
  sites (the rule for clusters too spread to frame as areas). Big River's split failed the area
  test and was dropped.
- Packard Creek (232894): one site 4 km across the lake, shown as its own area; held, the same
  stray-point case as colorado's.
- USGS's water service failed for a few maps; the build fell back to OSM water as designed.

**west-units-a (2026-10-08, us-west extract, single units):** 354 built. First look: 195 good,
44 usable, 32 hold, 83 unsure.
- 6 traced, each the last stretch of road to a cabin or lookout, only where it was plain in the
  open.
- **Held units fall into two kinds.**
  - The unit's pin is off while the listing's own point sits on the building: Kentucky Camp,
    Fivemile Butte, Clear Lake, Whitetail, Deer Ridge, McCain and Trout Creek.
  - The pin is 60–130 m off a building that plainly shows: Grizzly Ridge, Fall River, Ludlum, La
    Barge and Gray Pine.
  - A rule that tries the listing's point when the pin sits on nothing could recover the first
    kind. It is not built.
- Wave 29 is a third group sites. Half of them are unsure, because a group site under trees shows
  nothing a photo can confirm.
- One full build exited without writing its manifest: a hung request left an unsettled top-level
  await. A re-run from the cache finished it.

**south-b and midwest (2026-10-08): some `usable` calls were maps that are wrong, not just incomplete.**
- The child's notes describe the photo accurately. But some maps it called `usable` have one of
  three faults:
  - a drawn road that doesn't follow the visible one;
  - misplaced or stacked sites;
  - a third or more of the sites with no drawn road at all (only the highway, or a whole row or
    loop missing).
- The owner's own wave 1 and 2 approvals set the bar. They pass maps whose sites and drawn roads
  are right with some spurs or lanes missing (232215, 232589, 233736), so missing spurs alone
  don't hold a map; the three faults above do.
- I read every `usable` note in waves 17 to 21 against that bar: 72 of 162 held (south-b 25 of
  50, midwest 47 of 112). Each held map carries the reason in its decision note.
- A stricter first pass (about 1 site in 7 with no road within 20 m) was dropped before merge,
- **The same re-read was applied to the batches already merged** (waves 3 to 8 and 22 to 24), so
  every batch is judged alike. It held 101 of their 287 `usable` maps:
  - west-a 7, colorado 11, northeast 4, and west-b 79;
  - west-b's waves 7 and 8 called nearly every forest campground with half its sites on undrawn
    spurs `usable`.
  - Six of the 101 are maps I had passed in west-b's final check (Camp Sherman, Crystal Springs,
    Eagle, College, Fawn Lakes, Rock Creek). I judged those against the looser reading, and they
    are corrected here.
  - The table's numbers are after the re-read.
  because it would have held maps the owner's own approvals pass.
- **The brief and the playbook now state the bar**, and the three children still running were
  told.
- **south-b (us-south):** 16 traced, 2 splits.
  - Pat Mayse East and Blue Ridge Park are now two areas each; Blue Ridge is still held, since
    neither area has a usable road.
  - **A relation crossing the extract's edge makes `osmium getid` exit 1** (Mill Run, 277 North).
    A retry built both from the cached answer; osm.mjs could accept the partial result.
  - Wave 37 (units): 27 pass, 14 unsure (canopy). The Cheoah Point cabins' listing point is 44 km
    from the unit's.
- **midwest (us-midwest):** 7 traced, 17 split calls.
  - Most splits follow the points of a lake, one area per point (Cottonwood Point 6, Mill Creek 6,
    Venango 5).
  - Held for the dispersed design: about 15 lake and island listings with sites 300 m to 50 km
    apart.
  - Two misplaced RIDB points: 233505 B19 is 33 km off, and 232720's A sites sit out in the lake.
  - River Run Park's photo was taken in a flood.
  - The child listed about 20 trace candidates (lanes plain on the photo) for the fix-after pass.

**south-a (2026-10-08, us-south extract, multi-site):** 271 built.
First look: 50 good, 59 usable, 127 hold, 35 unsure.
- 10 traced, 20 split calls.
- The highest hold share yet, and mostly not from canopy. In eastern Oklahoma, Arkansas and Texas,
  OSM often has the park road and area outlines but not the campground lanes, or draws the lanes
  beside the pavement.
  - Three listings draw area outlines as if they were roads: 233429, 233464, 234253.
  - About 25 holds have lanes plainly visible in the open and are trace candidates (several need a
    `replace` trace); they're listed in the handoff, kept in the branch history.
- New failure modes:
  - 10119481 has one site thousands of km away (a 6,000 km frame).
  - 273352 places its sites on an invented 10 m grid.
  - 232621 stacks sites two or three to a pad.
  - Three more listings have one site 14–28 km off (232655, 233703, 233658).
- The same OSM relation (r6265485) failed `osmium getid` in four builds across three batches.

**west-d (2026-10-08, us-west extract, multi-site):** 189 built. First look: 31 good, 49 usable,
67 hold, 42 unsure.
- 14 traced, 1 split call.
- **New, with a clear fix: "Extra Vehicle" twins.** BLM Salmon listings (10206584, 10206603,
  10206616, 10206646) list every site twice, "Site #N" and "Site #N Extra Vehicle" on one point,
  so they read as stacked and aren't drawn. Dropping the twins would likely make all four
  drawable.
- Forest Service roads were the commonest bad source in wave 13: rings drawn beside the visible
  loop (Lockaby, Bogus Creek, Clearwater Falls).
- One RIDB site is literally named "This site should be deleted" (233360).

**west-c (2026-10-08, us-west extract, multi-site):** 282 built. First look: 58 good, 91 usable,
97 hold, 36 unsure.
- 6 traced, no split calls.
- The child measured each site's distance to the nearest drawn road, so its notes give metres,
  not estimates.
- **Forest Service loops drawn as coarse polygons through the trees** are the commonest fault
  (234008, 234103, 234738, 234772, 267078, 267081 and more).
- New:
  - **Site points on the lane centrelines** rather than at the ramadas (Schoolhouse 249291).
  - **Group sites evenly spaced on the road line itself** (Bear River Group 234172).
  - **Paddock fence lines drawn as roads** (Black Rock 234723).
  - **One listing's points span four states** (Horse Campground 233729).
  - Three Utah frames are winter photos.
- **`osm-extract.mjs`'s download now aborts a stall** (`--speed-limit 20000 --speed-time 60`) so
  the retry takes over; west-c sat two hours on a stalled download without it. In a local test,
  curl dropped the stalled connection and the finished file matched byte for byte.

### Fix after: tracing the held maps whose lanes show (2026-10-08)
The rollout's children listed about 60 held maps whose missing lanes show plainly on the photo.
Two children traced them from NAIP (trace-a, trace-b), and each traced map had a fresh first look
and a final check over the photo.

**trace-a (28 maps in waves 14 to 18):** 13 now pass, 15 stay held.
- **Passed (13):**
  - wave 14: 232623, 234651;
  - wave 15: 232662, 233457, 233508, 234478, 233590, 233678;
  - wave 16: 233589, 233667, 251574, 233409;
  - wave 18: 232625.
- Several were `replace` traces: the source's road ran off the visible lane (233409's west lane
  sat 8 m off it).
- **Still held (15):** the lanes to a third or more of the sites run under full canopy, so no trace
  can place them (the usable bar). One exception, 233650: its traced lanes
  aren't joined to the access road yet.
- **Borderline, passed:** 232625 Littcarr, where several B sites sit about 30 m off the lane
  (under the 20 to 40 m spur rule), and 234478, with 28% of its sites roadless (under a third).

**trace-b (35 maps in the Midwest, West and Northeast):** 16 traced (4 of them `replace`
traces: 233468, 233547, 233438, 234115), 19 not traced. 10 now pass that were held, 25 are held.
- **Newly passed (10):** 233468 Cottonwood Point, 233547, 233427 Blanding Landing, 233438 Buck
  Creek, 233832, 234647, 234115 Boca Rest, 156340, 10159225 and 233835. 231842 and 254084 were
  already passed; their traces improve them.
  - 233427: the east lanes (past 25 to 37) are drawn but not joined to the rest (the joins are under
    trees). It's a minority of the sites, so it stays usable.
  - 234647: no trace. The A shore sites sit on the open gravel apron the drawn loop runs down, with
    no separate lane.
- **Still held: 4 the child called usable but couldn't trace** (251160, 10038827, 233895, 232311).
  The final check had held them on the usable re-read, and nothing on the map changed.
- **Still held (19):** the rest are under canopy, open ground with no lane, or broken into
  fragments.
  - 233441 and 234540 each have a stray point kilometres away.
  - 231907 Lucerne and 233425 Berry Bend are dense webs of pull-throughs, better done with the
    review page's tracing tool.

**Alaska and Hawaii: a public-domain photo for 204 of 219 (child akhi-imagery).** NAIP via USGS
has nothing there, so these maps had been held without a photo.
- **Alaska:** the U.S. Forest Service Alaska Region's orthophotos, served by IIPP
  (imagery.geoplatform.gov). Each service's own licence field dedicates them to the public domain
  under CC0. They cover 202 of the 217 Alaska maps, mostly at 0.3 m (2009 to 2024).
  - In the Chugach, the 2016 leaf-off photo shows loops the 2020 summer photo hides. 7 maps use it.
  - The 2010 0.6 m set only draws when asked at about 0.6 m a pixel, so `aerial.ts` asks for it
    at that scale.
- **Hawaii:** NAIP 2021 (flown January 2022, 0.6 m), via IIPP. Both maps are covered.
- **15 Alaska maps have no public-domain photo** from any federal source checked: interior Alaska,
  Kenai Fjords, Lake Clark, the Kenai Refuge, Yakutat's Esker Stream and two Tongass cabins. They
  stay held.
- **First look over the new photos (all 219):** 16 good, 17 usable, 69 hold, 117 unsure.
- **The final check passed 32.** I held Williwaw (232324): its drawn diagonal road doesn't follow
  the visible lane. Russian River (232213, wave 2) keeps the owner's decision.
- **Listing points off the cabin are common in Southeast Alaska.** Of the 183 units with a photo,
  51 pins sit on water, gravel, beach, meadow, muskeg or forest with no cabin, and 19 have the
  likely cabin 20 to 150 m away. That's the listing, not the map. A "move the pin to the visible
  cabin" trace would fix it; it isn't built.

**First-come campgrounds (130 "Standard" listings, design A built in, PR #42):** rebuilt as
first-come maps and given a first look as first-come maps by a separate reader (43 good, 45 usable,
34 hold, 8 unsure). The final check passed 86 and held 44. Findings are in
`docs/design/campground-maps-first-come.md`.

### Running totals (Recreation.gov)
| | Maps built | Usable after one look | Decided by the owner |
|---|---|---|---|
| Sample (wave 0, random) | 50 | 45 | 50 (45 approved, 5 hidden) |
| Wave 1 (demand) | 100 | 75 | 56 (31 approved, 25 hidden) |
| Wave 2 (demand) | 100 | 61 | 62 (23 approved, 39 hidden) |
| Waves 3 to 39 (the parallel rollout, multi-site and units) | 2,961 | 1,386 passed the final check | Delegated: Claude's final check (1,577 passed, 1,384 held to fix after; 23 passed after the trace fixes, 32 over the Alaska and Hawaii photos, 86 as first-come campgrounds, and on 2026-10-09 8 under the stray-point and parking rules, 40 by pin moves and 2 over the lidar relief) |
| **Total** | **3,211** | | |

Of the hidden, 27 are now shown as areas and wait on the owner again (above).

## Fix-up 41 and waves 41-42 (2026-12-08, owner: yes to a ~160-map wave and to trying hand-placed sites)

**Selection, fixed before any result** (`studio/campground-maps/specs/fixup-41.json`): every
hidden map in the seven auto-cart states (FL, AZ, IL, MO, NV, VA, WY: 68), then hidden maps
elsewhere by Recreation.gov FY2025 overnight reservations, to 150. Five dispersed listings
skipped (waiting on the dispersed design); no Alaska or Hawaii map without a photo came up.

**Wave 41: the 9 campgrounds no wave had built** (RIDB 2026-12-07; the population is 3,209):
Yellowstone's five concessioner campgrounds (Madison, Bridge Bay, Canyon, Fishing Bridge, Grant
Village; new on Recreation.gov for 2027), Log Cabin Resort, two Plumas first-come camps, and
Upper Pines (the lab's first hand-built map, never in a wave). Check: 4 ready, 5 review (5 to
14 sites with no point; one first-come with no outline). First look over NAIP, the Yellowstone
frames zoomed on a 20 m grid: **6 good, 3 usable.**

**Fix-up 41: the 150 rebuilt** with the RIDB export and OpenStreetMap extracts of 2026-12-07.
No verdict changed from the rebuild alone (4 site counts moved; Wheatland Park lists 41 sites,
not 61). The first looks of October still hold for almost all of them: they were already worked
over by trace-a/b, the lidar passes and the pin moves. What changed:
- **Christopher Creek (231896, AZ): usable.** A replace trace of both loops over the 2024 lidar
  intensity (5.1 ground points per m²), checked over it after the rebuild (within about 3 m).
- **Spruces (232103, UT): usable.** OpenStreetMap now draws the canyon lane; checked over the
  2020 lidar intensity because the photo is a winter one under snow.
- Both were hidden by the owner in wave 2, so they're `reopened` in `fixup-41.json` and wait on
  the owner (a test holds each reopened map to being owner-hidden and now good or usable).
- Looked at again and still held: Clear Springs (stray point now left off; D and E rows under
  forest), Hume Lake (west group on open ground with no lanes), Piney Grove (2016 lidar too sparse:
  1.66 points per m²), Cave Spring (a third of the sites roadless over the 2019 lidar), Wheatland
  Park and Highland Ridge.
- **Where the rest of the yield is:** 40 of the 150 are canopy maps from waves 1 and 2 that were
  decided before the lidar tools existed and were never checked over the point clouds
  (`GROUND=intensity`). Christopher Creek was one; the others are the next fix-up's list.

**Wave 42 and hand-placed sites (part 3).** The four watched campgrounds with no map:
- Willow Creek Horse Camp (8 of 9 sites with a point) and Kelty Meadow (7 of 15) are only under
  the population's 90% rule, so they were built as RIDB gives them (wave 42). Both held: Willow
  Creek's sites sit off the visible pull-outs; Kelty Meadow's seven points sit at a storage yard
  about 11 km from its own listed point.
- Gull Lake (10039845) has no site points at all, and Smith Springs (233106) is a day-use group
  shelter, not a campsite.
- **No site was hand-placed.** The pipeline can place one honestly (a trace's `sites` entry with
  `movedFrom: null`, "Positions are approximate" in the credits), but the photo shows pads, not
  numbers, so which pad is which site would be a guess. It needs a source for the numbers: the
  agency's own campground map (a federal work; the owner's call whether to read numbers from it),
  or a whole-campground map with no site pins.

### Site numbers from the agencies' own maps (owner, 2026-12-08: yes)
The owner allowed reading site numbers from an agency's own published campground map (a federal
work), placing a site only where the map's number matches a pad the photo or lidar shows,
crediting the map and labelling positions approximate. Checked 2026-12-08:
- **Kelty Meadow (232880):** the facility map RIDB links ("Print Facility Map",
  `https://cdn.recreation.gov/webphotos/facilitymaps/71668_KELT.pdf`, last modified 2019-02-19) is
  a hand-drawn sketch of sites 1 to 9 (6 and 9 marked double), the host and two toilets along
  Kelty Creek, north to the lower right; no author or agency is named on it. **Nothing placed:**
  RIDB lists two overlapping sets, tent sites 2-7, 9 and 11 (no points) and standard sites 004,
  006, 009, 010, 2-3, 7-8 and 11-12, whose points sit at a storage yard about 11 km from the
  campground. The sketch has no 10, 11, 2-3, 7-8 or 11-12, and a trace can move a listed site but
  not drop one, so placing the tent sites would leave a map with pins 11 km apart and numbers
  that don't match the sketch's. It needs RIDB's listing sorted out first.
- **Gull Lake (10039845):** no agency site map found. RIDB links none; the Inyo National Forest's
  campground page (`https://www.fs.usda.gov/r05/inyo/recreation/gull-lake-campground`) and its maps
  and guides (`https://www.fs.usda.gov/r05/inyo/maps-guides`: motor vehicle use maps and area
  camping guides, no June Lake campground plan) have no plan with site numbers. Nothing placed.

### Fix-up 41, lidar round (2026-12-08, owner: yes)
Selection, fixed before any result (`specs/fixup-41-lidar.json`): 33 canopy-held maps whose notes
show no check over the lidar point clouds; 7 skipped (3 done in fix-up 41, 4 whose problem isn't lanes).
Checked so far over USGS 3DEP point clouds (`GROUND=intensity`, then relief): 16.
- **Traced and now usable (4), reopened for the owner:** Berry Bend (233425, the C area, 2023
  lidar, 5.4 points/m²), Potwisha (249979, ring and middle lanes, 2022, 5.9), Campbell Creek
  (10299335, the lane past all six sites, 2021, 1.6 but unbroken) and, earlier, Christopher Creek.
  Each checked over the intensity after the rebuild (within about 3 m).
- **Lanes show plainly but not traced this round (6):** Seven Points, Kendall and Canal (pull-in
  spurs, straightforward), Cross Lake, Gunter Hill's east web and Twin Lakes (SC) (dense webs,
  better with the review page's tracing tool over the lidar), and Wheatland Park's north herringbone.
- **Nothing to place (6):** Manzanita, Rancheria, Dogwood (outside the survey), Hardin Ridge,
  Wheeler Gorge; Seawall's D sites are walk-ins (footpaths aren't drawn).
- **Not reached:** two downloads failed at USGS (Baileys Point 233420, John F Kennedy 232613;
  retry), and the rest weren't downloaded yet: 233420, 232613, 234004, 233467, 232821, 250032, 232271, 232669, 232802, 232513, 233830, 233911, 233910, 232088, 119140, 232528.

## The other auto-cart states' state parks: usd-1 pilot (2026-12-08)
FL, AZ, IL, MO, NV, VA and WY book on UseDirect portals, the same API family as
ReserveCalifornia. Pilot: two campgrounds a state, picked before any result from the brief's
examples (no CampHawk database read). Spec and per-campground results:
`studio/campground-maps/specs/usd-1.json`. Tools: `usd.mjs` (the portals' read-only facility and
unit lists, cached), `build-usd.mjs` (a portal's units into `buildRidbMap`, so roads by fit,
traces and the automatic check are the Recreation.gov ones; output
`public/private/camphawk/maps/usd-<key>.json`), `georef.mjs` (picture → ground fit with
residuals and held-out errors). Tested in `scripts/campground-maps-usd.test.mts`; the
stacked-point and park-point guards were mutation-tested (a guard that survived its mutant was
redundant and removed).

**Sources, per state (read 2026-12-08; owner's rule of 2026-12-08: state data allowed, credited):**

| State | Portal (unit list) | Per-unit coordinates | Best source |
|---|---|---|---|
| FL | `floridardr.usedirect.com/Floridardr/rdr` (reserve.floridastateparks.org) | yes | the portal's own unit coordinates |
| IL | `il-rdr.recreation-management.tylerapp.com/IllinoisRDR/rdr` (recreation.exploremoreil.com) | yes | the portal |
| MO | `msprdr.usedirect.com/MSPRDR/rdr` (icampmo1.usedirect.com) | yes (and pixel positions) | the portal |
| NV | `nevadardr.usedirect.com/nevadardr/rdr` (reservenevada.com) | yes | the portal |
| WY | `wyordr.usedirect.com/wyomingrdr/rdr` (reserve.wyoming.gov) | yes | the portal |
| AZ | `azrdr.usedirect.com/azrdr/rdr` (azstateparks.com) | no: 0.0, like RC; pixel positions on `arizona-content.usedirect.com/images/Arizona/Facilities/<id>.jpg` | the picture, but measured too loose (below) |
| VA | `prod-va-rdr.recreation-management.tylerapp.com/virginiardr/rdr` (reservevaparks.com) | unknown: `/search/grid` answered 403 to the session container (the facility list answered); not worked around | none from here |

- **Coverage:** beyond the pilots, 3 random campground facilities a state (seed 7): every one in
  FL, IL, MO, NV and WY carried its own unit coordinates; AZ none.
- **Open GIS:** ArcGIS Online searches found no state campsite layer for AZ or VA (only park
  outlines). Not searched further for the five states whose portal already places every unit.
- **Terms:** the portals' terms pages are app-rendered and weren't read; the owner's verbal
  approval covers state sites (section above). Credits name the state and its booking site
  ("Sites: Missouri State Parks (icampmo1.usedirect.com)").
- **OSM pitch coverage** is thin: of the 10 built maps, Bahia Honda (56), Starved Rock (133) and
  Valley of Fire (23) have numbered pitches; the others none. Overpass didn't answer from the
  container, so AZ and VA weren't counted.

**Measured position error (independent of the portal: OSM pitches with the same number):**
Bahia Honda 54 matches, median 2.9 m, p90 6.4 m; Starved Rock 118, median 9.8 m, p90 26.9 m;
Valley of Fire 23, median 8.4 m (its p90 is a numbering clash, below). Elsewhere: distance to the
picked roads, median 8-16 m (sites sit on spurs beside the lanes), and the first look.

**First look over NAIP (10 built, 2 a state for FL/IL/MO/NV/WY):** good: Johnson's Shut-Ins,
Bennett Spring, Washoe Lake; good sites but work left: Anastasia (one lane under canopy missing
in OSM), Starved Rock (no lanes in OSM; TIGER's are crude: trace), Bahia Honda (TIGER roads;
repeated numbers), Valley of Fire (repeated numbers); plausible, not zoomed: Pere Marquette,
Sinks Canyon, Curt Gowdy (8 areas). No map put a site visibly in the wrong place.
- **Repeated numbers:** Valley of Fire's two campgrounds both sell 01-29, Bahia Honda's loops
  repeat 001, 002, 005, 006. The maps carry each site's `loop`, but a camper's "find site 12"
  needs a loop-aware name: a design call before these go to review.
- **A stamped point:** one Valley of Fire 01 carries the park's own point exactly; the build
  leaves a unit on the park's point unplaced. (A facility's point can be its first unit's:
  Starved Rock East's is site 059's, so only the park point counts.)

**Arizona, the picture route (Lost Dutchman Main, facility 64):** units' picture position =
2 × pixel + 40 (read off five loop circles). Six control points (road junctions, the shower
building, a lot) against NAIP, affine fit: residuals 7-23 m, **held-out median 35.5 m (max 57.3),
an independent check point 55 m.** The picture is schematic (like RC's at Elk Prairie), so a
fitted picture can't place sites; Catalina wasn't attempted. What could: each number from the
picture snapped by hand to the pad the photo shows (the federal-map method above), roughly 30-60
minutes a campground and labelled approximate. Owner's call.

**Minutes per campground (this session):** a portal-route build takes seconds (cached grids,
OSM from the API); a whole-frame first look 3-5 minutes, a zoomed one 10; tracing missing lanes
15-30 more where OSM has none. AZ by hand: 30-60.

**Scale (estimate, from the portals' facility lists of 2026-12-08):** web-bookable parks / facilities:
FL 140 / 173, IL 70 / 283, MO 47 / 165, NV 25 / 85, WY 11 / 103 (portal route: ~290 parks,
facilities include shelters and day use), AZ 20 / 62 (by hand), VA 39 / 196 (blocked). At ~10
minutes a park plus tracing where OSM has no lanes (3 of 10 pilots), the five portal states are
roughly 60-80 hours of first looks and traces; the builds themselves are minutes. Not scaled up.

### usd-3: Missouri, Nevada and Wyoming, every overnight campground (2026-12-08, owner: yes)
**Sources (read 2026-12-08):** each portal's facility list (`<rdr>/fd/places`, `/fd/facilities`)
and each facility's unit list (`<rdr>/search/grid`, night 2027-01-07, in-season or not): Missouri
State Parks `https://msprdr.usedirect.com/MSPRDR/rdr` (icampmo1.usedirect.com), Nevada State Parks
`https://nevadardr.usedirect.com/nevadardr/rdr` (reservenevada.com), Wyoming State Parks
`https://wyordr.usedirect.com/wyomingrdr/rdr` (reserve.wyoming.gov). 230 grids read one at a time,
1.5 s apart, all cached; no 403 or 429. Every map credits the state and its booking site; roads,
water and the rest as a Recreation.gov map (OSM credited where used). Photo: NAIP.

**What was built** (`usd-plan.mjs` → `specs/usd-3.json`; `build-usd.mjs`; manifests
`public/private/camphawk/maps/waves/usd-{mo,nv,wy}.json`; first looks
`src/lab/camphawk/round2/maps/usd/first-look-{mo,nv,wy}.json`): every web-bookable facility not
flagged day use / wedding / rental (FacilityBehaviourType 2-4) and not named shelter, pavilion,
picnic, ramada, parking, backcountry or dispersed; one map a park, or a map a cluster of areas
(nearest sites within 1.5 km, the map's sites within 3 km) where a park spreads wider. Facilities
with no unit or no unit with its own point were left out (listed in the spec's `notBuilt`).
Loop-aware names (owner): a number two loops sell shows as "Arch Rock 05" (`number` keeps "05").

| State | Maps | Units | Automatic check | First look: good / usable / unsure / hold |
|---|---|---|---|---|
| MO | 44 | 3,607 | 31 ready, 13 review | 29 / 10 / 3 / 2 |
| NV | 24 | 674 | 9 ready, 15 review | 9 / 13 / 0 / 2 |
| WY | 26 | 1,514 | 8 ready, 18 review | 9 / 13 / 1 / 3 |

- **No map put a site visibly in the wrong place** except St. Francois's sites 200-338 (MO), which
  sit on an open field with no pad or lane on the photo (likely newer than it): split onto a map of
  their own and held, so the rest of the park's map stands.
- **Held:** Boysen's Sandy Hills and Freier Beach/Sand Mesa (dispersed shoreline, not campgrounds),
  Keyhole's Coulter Bay (CB01-CB17 on open grass), Spooner Lake's backcountry camps and cabins, Lake of
  the Ozarks' outpost cabins (in woods, uncheckable), St. Francois 200s.
- **Traced over NAIP and checked after the rebuild (3):** Buffalo Bill North Fork (herringbone
  lane, cabin loop), Glendo Elkhorn (shore track), Dayton (campground loop). One trace (Boysen
  Cottonwood Bay) was taken back: over the photo it crossed open sand.
- **Still to trace (lanes show):** Glendo Reno Cove's Red Hills / Soldier Rock / Custer Cove tracks,
  Glendo Bennett Hill (TIGER web), Rye Patch Lower, South Fork East's west row, Seminoe's south tracks.
- **Canopy, a lidar look would settle:** Battle of Athens, St. Joe equestrian, Trail of Tears'
  Lake Boutin, Roaring River, Graham Cave, Watkins Mill (MO).
- **Minutes:** builds about 1 s a map (cached grids, OSM from the API); first looks 2-4 minutes a
  map, 10 where zoomed; ~94 maps in one session.

## Arizona and Virginia by hand: usd-hand (2026-12-08, owner approved)
Arizona's portal gives every unit 0.0 and Virginia's unit list answers 403 from here (not worked
around), so each site is placed by hand over NAIP. A site is placed only where the photo shows a
pad and the state's own park map says unambiguously which number it is. Positions are labelled
approximate in the credits ("numbers from Arizona State Parks' … map, placed by hand by CampHawk
over USDA aerial photos (approximate)"). A map under about 70% placed stays held. Spec and results:
`studio/campground-maps/specs/usd-hand.json`. Placements, one committed file per campground, each
site checkable: `studio/campground-maps/hand/<key>.json`. Method and tools: `hand/README.md`. Build:
`build-usd.mjs` route `hand`, tested in `scripts/campground-maps-usd.test.mts` (the guard that stops
on a placed number no unit carries was mutation-tested).

**What made it fast:** Arizona's park maps are PDFs whose site numbers sit in the text layer, so
each label's exact position is read, not guessed. Where the map is drawn to scale, a chamfer fit
of its grey roads onto the photo's pavement carries every label to its pad. Each pin is then
checked over the photo, and a wrong pad is moved by hand.

**Sources (read 2026-12-08):**
- Arizona State Parks' Lost Dutchman State Park map (2024):
  `https://arizona-content.usedirect.com/storage/20241107094817lodu_park-map.pdf`
- Arizona State Parks' Catalina State Park map (2026):
  `https://arizona-content.usedirect.com/storage/20260807073250cata_parkmap_2026.pdf`
- Arizona State Parks' Dead Horse Ranch State Park map (spring 2024):
  `https://arizona-content.usedirect.com/storage/DEHO_ParkMap_Spring_2024.pdf`
- Arizona State Parks' Kartchner Caverns map (2024): `https://arizona-content.usedirect.com/storage/20241107101706kaca_park-map.pdf`
- Arizona State Parks' Picacho Peak map (2024): `https://arizona-content.usedirect.com/storage/20240129091436park-map-pipe-2024.pdf`
- Arizona State Parks' Homolovi map (August 2023): `https://arizona-content.usedirect.com/storage/HORU_Park%20Map_8-2023.pdf`
- Tried, not usable: Patagonia Lake (`…/20241107090533pala_park-map.pdf`), Lake Havasu (`…/20261014134940parkmap-laha.pdf`).
- Virginia: First Landing site-specific list `https://www.dcr.virginia.gov/state-parks/document/site-spec-fl.pdf` and
  campground map `https://www.dcr.virginia.gov/state-parks/document/fl-campground-map.pdf`.
- Which units exist and their type: the portal's unit list (`azrdr.usedirect.com/azrdr/rdr/search/grid`).

**Results (minutes include the first look):**

| Campground | Placed | Fit of the map's roads to the photo | Call | Minutes |
|---|---|---|---|---|
| Lost Dutchman | 126 of 126 | 63% of road pixels within 2 m (one affine) | good; 3 pins moved by hand | 75 (incl. building the tools) |
| Catalina | 123 of 153 (80%) | 89% within 2 m | good; Ringtail's 30 overflow stalls (one unmarked dirt lot) unplaced | 25 |
| Dead Horse Ranch | 34 of 121 (28%) | schematic insets, 10-30 m off per loop | hold | 40 |
| Kartchner Caverns | 58 of 58 | 78% within 2 m | hold: sites good, OSM has no lanes (trace) | 25 |
| Picacho Peak | 57 of 77 (74%) | schematic; per-loop fits 2-10 m at control points | unsure (order-matched) | 45 |
| Homolovi | 49 of 49 | 90% within 2 m | good | 25 |
| Patagonia Lake | 0 of 103 | schematic, 5-21 m | not built | 30 |
| Lake Havasu | 0 of 45 | schematic | not built | 20 |

- **Dead Horse Ranch is held.** Its insets are schematic. Cooper's Hawk's single diagonal spine
  doesn't match the photo's inner oval. Quail's spur count and spacing don't match. Red-Tailed
  Hawk's west spine has 7 spurs a side on the inset and 6 on the photo. Placed: Blackhawk (read off
  the photo by hand), and Red-Tailed Hawk's east spine plus 74.
- **Kartchner Caverns** has all 58 sites on their pads, but OpenStreetMap has none of its lanes (the check
  holds it: sites a median 102 m from the drawn roads). Its lanes are crisp asphalt on the photo, ready to trace.
- **Picacho Peak** is order-matched: its inset is schematic, so I fitted each loop on its own and read
  each site off the photo by its order around the ring. I left out 20 numbers where the order was
  ambiguous. First look "unsure": a person should confirm before review.
- **Could not be placed from the state's map:** Patagonia Lake (schematic, gravel pads under oak) and
  Lake Havasu (Windsor Beach inset doesn't match the photo's layout). Buckskin Mountain was started
  but its campground wasn't located on the photo with confidence.
- **Virginia, First Landing (started, nothing placed):** the unit list comes from Virginia's own
  site-specific PDF (202 sites) and the facility list's loop ranges, with no workaround for the 403.
  Its campground map is an illustrated cartoon, and the campground is under pine canopy and dune
  scrub, so it needs the lidar point cloud and site-by-site reading (estimate 1.5-2 hours).
- **Measured rate:** a map drawn to scale takes 20-30 minutes (Catalina, Kartchner, Homolovi). A
  schematic one takes 40+ minutes and often can't reach 70%. Of 9 Arizona maps tried, 4 were to scale.

## First Landing from OpenStreetMap: round 47a (2026-12-08, branch `maps/r47-fl`)

Owner approved ("Sure"). 153 of 201 placed (76%), first look **usable** (positions approximate); full
results, per-loop counts and every r46-flagged site in `studio/campground-maps/specs/r47-fl.json`,
worksheet in `studio/campground-maps/hand/work/r47-fl/`.
- **Rule (fixed before results):** keep an OSM numbered point only when Virginia's map agrees on its
  number (its label, carried through a fit, lands nearest that point within 25 m in 2 of 3 fits, one
  unambiguously) and it is within 20 m of a lane the lidar relief shows. 40 numbers didn't resolve,
  4 were too far from a lane, 3 OSM lacks, 1 (site 10) is west of the lidar with nothing on NAIP.
- **Roads:** OSM's lanes; each checked over the lidar relief and NAIP, none missing, no trace.
- **Sources:** OpenStreetMap contributors (ODbL), `https://api.openstreetmap.org/api/0.6/map?bbox=-76.066,36.910,-76.028,36.934`,
  read 2026-12-08; Virginia DCR's First Landing campground map, `https://www.dcr.virginia.gov/state-parks/document/fl-campground-map.pdf`
  (modified 2025-10-31), read 2026-12-08 (14 labels read by eye off the render); USGS 3DEP lidar
  VA_HamptonRoads_1_B23 (2024) via rockyweb, read 2026-12-08; USDA NAIP (The National Map), 2026-12-08.

## Park maps for Recreation.gov's hidden maps: pm-ridb pilot (2026-12-08, owner approved)
Pool: the 959 RIDB campgrounds recorded hidden. Results, per id, in `studio/campground-maps/specs/pm-ridb.json`;
first looks in `src/lab/camphawk/round2/maps/first-look/pm-ridb.json` (not yet wired into `first-look/index.ts`).
- **Found:** 376 of 959 (39%) have a map linked in the RIDB export (mostly "Print Facility Map" on
  `cdn.recreation.gov`); 331 fetched as a PDF or picture (one at a time, fixed 2.5 s pause, 2026-12-08); USACE
  district pages answered 403; some links are lake or river maps, not campground plans (Westwater, Fort Peck).
  74 have site numbers in the PDF's text layer for half or more of the sites (`parkmap_fit.py`). Agency pages
  for the 583 with no RIDB link were not searched.
- **What the park maps agree with:** of those 74, RIDB's points sit within 15 m of the fitted label for a median
  of about 60% of sites; the maps are mostly schematic (5-10 m median residual), so they give numbers and
  topology, not positions to 3 m.
- **Pilot (12 looked at):** 3 now proposed usable or good, 8 still held, 1 not a campground map: 25%, about
  11 minutes a look (Gunter Hill 40 with the tooling). Under the 40% bar set before the pilot, so the pool
  was not worked further. Most holds are lanes under canopy, which a schematic park map can't place.
  - **Gunter Hill (232593): usable.** Park map's topology, every lane traced off the 2021 lidar intensity.
    Map: USACE Mobile District, `https://cdn.recreation.gov/webphotos/facilitymaps/71187_GUNT.pdf` (read 2026-12-08).
  - **Deer Run (231900): good.** Ten stray sites placed by number at their spur ends. Map: Forest Service,
    `https://cdn.recreation.gov/webphotos/facilitymaps/70085_DEEN.pdf` (read 2026-12-08); credited on the map,
    positions approximate. The PDF's Google aerial was not used.
  - **North Rim (232489): usable, unchanged.** The park map shows the drawn ring is the lane between the outer and
    inner rows. Map: NPS, `https://cdn.recreation.gov/public/2023/12/14/22/56/232489_8e4ca9b5-5979-4ee7-92ad-d80f0853b79e.pdf`.
- **Tooling:** `sitesFrom` in a trace (credits), `APPEND=1` for trace-from-grid, `parkmap_fit.py` (README).

## Park maps for the state parks' missing maps: pm-state (2026-12-08, owner approved)
Results, sources (URL, date read) and every area tried: `studio/campground-maps/specs/pm-state.json`.
- **California, no State Parks point:** an area is built by `build-csp.mjs` from a trace whose `sites`
  place every unit, with `sitesFrom` and `sitesMap` (`trace-from-grid.mjs` writes them from a blank
  frame). Credits: "site positions read off <the park's map> and placed by hand by CampHawk over
  USDA aerial photos (approximate)" (`cspSitesCredit`, tested, mutation-checked). ReserveCalifornia
  wave 4 (`specs/pm-state-csp.json`, `csp/first-look-04.json`).
- **Placed: Gold Bluffs Beach** (24 of 24; the park's map is near to scale, affine at 6 control points,
  held-out 2-9 m; first look usable). 25 minutes.
- **Looked at, not placed:** Loafer Creek 1-43 (schematic inset; lidar shows a web of lanes that
  doesn't match it), Castle Crags Riverside and Calaveras North Grove 60-74 (schematic; order
  ambiguous), Albee Creek (redwoods; 2.3 ground points/m², no pads), Mount Diablo, Westport-Union
  Landing, San Luis and Salton Sea (no campground plan published). **San Onofre Bluffs (151 units) is the
  best next one:** a schematic strip of number ranges between numbered restrooms, and NAIP shows the
  sites as painted stalls along one road; a linear order-match would take about 2 hours (unsure until
  checked). Most of California's no-point areas are group camps or under canopy with schematic maps:
  the yield from park maps alone is low.
- **Illinois:** Shabbona Lake and World Shooting Complex usable on a zoomed look; Sam Dale Lake still
  unsure. **Giant City:** 2025 lidar fetched for the family campground (17 points/m², lanes crisp,
  cached); not traced (a dense web, best with the review page's tool); the DNR's map has no campground plan.

## Agency-map agreement sweep: round 48b (2026-12-08, branch `maps/r48-agree`, owner approved)
Results per id (call, one-line reason, map URL, date read): `studio/campground-maps/specs/r48-agree.json`;
first looks in `src/lab/camphawk/round2/maps/first-look/r48-agree.json` (not wired into `first-look/index.ts`).
Pool: the hidden RIDB maps whose park map pm-ridb fetched; Cataloochee and Schoolhouse first, then the
text-layer park maps (so `parkmap_fit.py --grid` lays the map over the photo), "unsure" before "hold".
- **Looked at: 30. Proposed usable: 11 (37%); held: 19.** Usable on agreement alone (no road traced):
  Cataloochee (233284), Indian Valley (234548), Whispering Falls (251470), Joe Graham (232863), House Rock
  (233294), Yukwah (251583), Trout Creek (233295), Kingfisher (232854), North Arm (251452). Traced: Ivan Oakes
  (10132176, every lane replaced off the Corps of Engineers' to-scale map, checked over the DOGAMI relief) and
  Cricket Creek (232562, the lanes north of the road, off the Corps map, checked over the 2025 USGS point-cloud
  intensity, within about 3 m).
- **Why the holds hold:** a drawn road where the agency map has none or elsewhere (Schoolhouse's north lane,
  Lost Creek, Buckeye Flat), lanes the agency map has that aren't drawn (Parksville, White Cloud, Camp Seven,
  Thunder Rock, Brevoort, Thielsen View), or RIDB points that contradict the map's numbers by 30 to 120 m
  (Ramshorn, Hampshire Rocks, Horseshoe Bend, Breitenbush, Packard Creek, Look Rock, Carp River).
- **Credit:** a map called usable on agreement carries a trace with `agreesWith` (trace.mjs; tested and
  mutation-checked), so its credits add "Lanes and site order checked against <the agency's map> (approximate)"
  (`build.mjs agreementCredit`). Map URLs and dates are in the spec, not on the camper's map.
- **Schematic maps:** several agreements are with schematic Forest Service maps; offsets of 10 to 20 m between a
  drawn lane and the map's were accepted where every site keeps its lane, side and order (said per map).
- **Rebuilds** went through `rebuild-aside.mjs`, which leaves the committed wave manifests alone; the refreshed
  entries are in `specs/r48-agree-manifest-entries.json` for the orchestrator to merge.
- **Not reached:** 40 text-layer maps (overlays made) and 249 picture-only park maps; trace candidates listed in the spec.

## Agency websites for the hidden maps with no linked park map: r48-search (2026-12-08, owner approved)
Pool: the 583 hidden RIDB maps with no park map linked in RIDB (`specs/pm-ridb.json`). Results per id, every
page tried with its answer, and the maps worked: `studio/campground-maps/specs/r48-search.json`; first looks in
`src/lab/camphawk/round2/maps/first-look/r48-search.json` (not yet wired into `first-look/index.ts`).
- **How it searched (no search engines):** Forest Service pages matched by name in each forest's own sitemap
  (`https://www.fs.usda.gov/<region>/<forest>/sitemap.xml`, 83 forests, read 2026-12-08); Park Service pages from each
  park's campgrounds, camping and maps pages and the campground's own page; the Corps' Fort Worth District lake map
  pages (`https://www.swf-wc.usace.army.mil/<lake>/Information/Maps.shtml`); Reclamation and Fish and Wildlife Service
  pages by hand. One request at a time, a fixed 2.5 s between requests to a host.
- **Blocked:** `usace.army.mil` and its district sites and `blm.gov` answered 403 on the first request (2026-12-08), so
  those hosts were stopped: most of the pool's 83 Corps and 21 BLM maps could not be searched.
- **Found: 29 of 583 (5%, 95% interval 3.5 to 7.1%)**, 28 of the 333 family campgrounds (8%), 1 of 76 group sites,
  none of the 174 cabins and lookouts (their pages show photos, not plans). By agency: Corps 14 of 83 (all 14 of the
  Fort Worth District lakes' campgrounds; the other 68 unsearchable), Forest Service 9 of 423 (a page was found for 378;
  most new-style forest pages carry photos and a forest-wide map link, rarely a campground plan), Park Service 6 of 47,
  Reclamation 0 of 4 (lake-wide maps only), Fish and Wildlife Service 0 of 4, BLM 0 of 21 (blocked). Of the 29, 6 are
  not workable as they stand (two split listings, a dispersed listing, two with walk-ins by footpath, one with its
  points on the wrong ground) and 2 are old Forest Service PDFs not opened.
- **Worked (15 looked at, best candidates first; about 10 minutes a look, Yegua Creek 45): 5 proposed usable, 9 still
  held, 1 unsure (33%).** Every call is proposed; the owner decides.
  - **Usable unchanged, the agency map agreeing with the drawn map (agency-map rule, positions approximate):**
    North Park (10130532; USACE `https://www.swf-wc.usace.army.mil/canyon/maps/CN_NORTH_PARK.pdf`: all 19 numbers fit
    RIDB's points, median 2.4 m; the shore sites have no lane on either), Porcupine Flat (10083831; NPS
    `https://www.nps.gov/yose/planyourvisit/images/yose_porcupine-map-2023.jpg`), Plowman Creek (232676; USACE
    `https://www.swf-wc.usace.army.mil/whitney/maps/plowman26.pdf`: the equestrian stalls in the same two rows and order;
    P44 isn't on the Corps' map) and Chippewa Loop (232150; Forest Service
    `https://www.fs.usda.gov/sites/nfs/files/r09/chippewa/image/ChippewaLoop_NWB.jpg`: every site on the same side of
    the same loop). All read 2026-12-08.
  - **Yegua Creek (232752): usable after a replace trace.** The west ring and the park road traced off the photo with the
    Corps' map (`https://www.swf-wc.usace.army.mil/somerville/maps/SO%20YEGUA%20CREEK%20PARK.pdf`, near to scale:
    70 of 77 numbers within 12 m) laid over it; the canopy middle loop agrees with the Corps' map. Checked after the
    rebuild by measuring the pavement's centre at 20 points (within about 2 to 3 m).
  - **Still held:** Tamarack Flat (4 to 6 contradict the Park Service's map), Tuolumne Meadows (about twenty lanes on the
    Park Service's map aren't drawn), Clear Springs (E01 to E09 30 to 60 m off the Corps' map), Doe Point (01, 02, 04,
    05 inside the drawn loop, outside it on the Forest Service's map), Cedron Creek (east loop agrees; the north-west
    loops need a replace trace off the photo), Red Bridge (the Forest Service's to-scale map shows the loops along the
    shore; needs control points read by hand), Big Rock (the diagram confirms a lane east to 21 to 28 but can't place
    it), Reynolds Creek and Murrell Park. **Unsure:** Norway Beach (only a road map without site numbers).
- **Next, by yield:** Cedron Creek (replace the north-west loops off the photo), Doe Point and Red Bridge (lanes from
  the Forest Service's maps under canopy), Rocky Point, San Augustine, Ebenezer and Rayburn (Corps' maps with a text
  layer; canopy lanes and some points that disagree), and Reynolds Creek's group-site and tent lanes.
- **Credits:** the four maps called usable unchanged keep their credits (the agency map was a check, not a source);
  Yegua Creek's replace trace makes the credits say "Roads: CampHawk, traced from aerial photos", though its middle and
  east lanes keep OpenStreetMap's lines (OpenStreetMap stays credited). The trace format can't credit a map used only
  as a check (`sitesFrom` needs moved sites): a gap for the owner or the next session.
- **Part 2 (branch `maps/r48-agree-2`; `specs/r48-agree-2.json`, first looks `first-look/r48-agree-2.json`):**
  11 more looked at, 2 proposed usable on agreement (Fiddle Creek 234542, Roaring River 232847), 9 held
  (lanes the agency map has that aren't drawn, or RIDB points 40 to 150 m from the map's numbers). A retrace of
  Roaring River onto the agency map's ring was tried and undone: the photo shows the gravel where the loop
  was already drawn. Credit fixes: North Park, Porcupine Flat, Plowman Creek and Chippewa Loop now name the
  agency map (`agreesWith`); Yegua Creek's replace trace marks the roads it kept from OpenStreetMap
  (`kept: "osm"` on a road, trace.mjs; `keptSources` in build.mjs), so its roads credit names both.
  Not reached: 29 text-layer maps and the 249 picture-only park maps.

## Agency-map agreement, round 49a: text-layer maps and Fort Worth District (2026-12-08, branch `maps/r49-text`, owner approved)
Results per id (call, reason, map URL, date read): `studio/campground-maps/specs/r49-text.json`; first looks in
`src/lab/camphawk/round2/maps/first-look/r49-text.json` (not wired into `first-look/index.ts`); refreshed manifest
entries in `specs/r49-text-manifest-entries.json`.
- **Looked at: 41. Proposed usable: 3 (7%); held: 38.** Usable on agreement (agreement trace, no road changed):
  Clackamas Lake (232870) and Little Crater Lake (232872), both Forest Service maps, schematic
  (`http://cdn.recreation.gov/webphotos/facilitymaps/71656_CLA1.pdf`, `.../71658_LIT1.pdf`), and Packsaddle (234535,
  near to scale, `https://cdn.recreation.gov/public/2024/12/03/17/44/234535_1d52e4f9-ef81-4c47-844a-f602c122594b.pdf`).
  All read 2026-12-08. Clackamas and Little Crater were first-look usable and held at the owner's final check for
  sites 20 to 40 m off the lanes; the agency maps put them on spurs off those lanes, same side and order.
- **The 29 text-layer maps:** 3 usable; 7 held for reasons outside agreement (split listings, walk-ins, stacked
  sites); the rest for lanes the agency map has that aren't drawn, or RIDB points 25 to 300 m from the map's numbers.
- **r48-search's candidates and the Fort Worth District maps (Corps, `https://www.swf-wc.usace.army.mil/<lake>/maps/…`,
  read 2026-12-08):** none usable. Cedron Creek's north-west lanes and Rayburn's lane show only in pieces between oaks
  and pines or as dirt among dirt; Steamboat Falls' ring doesn't show under the firs; Rocky Point and San Augustine
  have herringbone webs not drawn; Ebenezer's tent sites contradict the map. No road was traced this round.
- **Trace candidates** (listed in the spec): Poole Knobs first (ring shows plainly on the lidar relief), then John F
  Kennedy, Rayburn, Cedron Creek (add-only: north lane and the spur to 45), Eagle Rock, Rattin, Rocky Rest.

## Finishing traces and hand jobs: round 49d (2026-12-08, branch `maps/r49-hand`, owner approved)
Results per id: `studio/campground-maps/specs/r49-hand.json`; first looks `src/lab/camphawk/round2/maps/first-look/r49-hand.json`
(not wired into `first-look/index.ts`); refreshed manifest entries `specs/r49-hand-manifest-entries.json` (rebuild-aside).
- **South Fork (231833): proposed usable.** Tent sites 010-014 moved by number (owner: yes) to where the Forest Service's
  map (`https://cdn.recreation.gov/webphotos/facilitymaps/SouthFork-231833.pdf`, read 2026-12-08) puts them, across the
  trail bridge (it shows on the photo); walk-ins by footpath (RIDB: WALK TO), approximate to about 15 m (schematic map).
- **Winfield (232749): held, improved.** The road between the points along the causeway's bed, the lane north of 061-063
  and the north spur, from the cached 2025 lidar; sites over 40 m from a road 69 → 50 of 79. A first reading off 10 m grids
  put the causeway road 10-15 m off its bed: lanes on these relief grids are now checked by profiles across them.
- **Hawe Creek (232596): held.** The Corps' map (`https://cdn.recreation.gov/webphotos/facilitymaps/71195_HAWE.pdf`, read
  2026-12-08) shows 26 and 27 are drive-in sites (30-amp) on a lane west from the east road, not walk-ins; that lane can't be
  placed within 3 m on the relief.
- **Giant City (usd-il-giant-city): improved (approved map changed).** The campground road retraced on the centre of its
  pavement in the 2025 lidar intensity (TIGER's ran along its edge, 4-9 m off); a replace trace keeping every other TIGER
  line as drawn (`kept: "tiger"`), lane ends moved onto the new road.
- **San Onofre Bluffs (CA): not built.** The park map (`https://www.parks.ca.gov/pages/647/files/SanOnofreBluffs_CampMap_100625_FINAL.pdf`,
  read 2026-12-08) read: number ranges between restrooms #1-#16 in order (in the spec). Placing them is the next step.
- **Lucerne (231907): not reached.**

## Agency-map agreement, round 50a: the picture maps not reached (2026-12-08, branch `maps/r50-pic`, owner approved "keep going")
Results per id (call, one-line reason, map URL, date read 2026-12-08): `studio/campground-maps/specs/r50-pic.json`;
first looks in `src/lab/camphawk/round2/maps/first-look/r50-pic.json` (not wired into `first-look/index.ts`); refreshed manifest
entries in `specs/r50-pic-manifest-entries.json` (rebuild-aside.mjs, private manifest copies). Pool: the 108 ids r49-pic-a and
r49-pic-b left not reached, multi-site holds first. Same method and rule as r49-pic; every park map is the agency's own, linked in
the RIDB export (`cdn.recreation.gov`).
- **Looked at: 34. Proposed usable: 12 (35%); held: 22.** Usable on agreement alone (no road traced, no site moved; roads and
  points checked unchanged after each rebuild): Fall River (267073), Little Lava Lake (233215), Crab Flats (232386), Blackberry
  (233964), Crystal Springs group sites (251008, NPS), Quinn Meadow (233788), Reservoir (267077), Goose Meadows (232755),
  Onegume (231998), Friendship (234151), Lower Piedra (10165435), Split Mountain group (234751, NPS).
- **Why the holds hold:** lanes on the agency map that aren't drawn, with sites on them (11: Clear Lake OR, Blue Bluff, Stony Fork,
  Queen Lily, Mill Creek, Spring Cove, Fashoda, Pine Point, Oak, College, Summit Lake South); drawn lanes or sites that contradict the
  map (5: Kit Carson, Moon Lake, Sutton loop C, Tower Rock, Fish Creek); a map that can't settle it (6: no site numbers, unlettered
  group sites, or a whole-lake overview).
- **Accepted offsets:** sites 20 to 32 m off a drawn lane where the agency map puts them on short spurs off that lane, on the same
  side and in the same order (said per map); r49 accepted 15 to 20 m.
- **Not reached: 74** (22 single units; most multi-site ones have sites 40 to 400 m from any drawn lane, which need traces first).
  Next candidates by distance are listed in the spec.

## Tracing candidates: round 50b (2026-12-08, branch `maps/r50-trace`, owner approved "keep going")
Results per id: `studio/campground-maps/specs/r50-trace.json`; first looks `src/lab/camphawk/round2/maps/first-look/r50-trace.json`
(not wired into `first-look/index.ts`); refreshed manifest entries `specs/r50-trace-manifest-entries.json` (rebuild-aside).
- **Method:** lanes traced over the USGS 3DEP point-cloud ground (`pointcloud/ground.py`; intensity shows paved and gravel lanes
  as dark bands under canopy), a rough centreline snapped every 3-4 m to the band's centre, then checked over the layer at 4-6 px
  per m and again after the rebuild. Agency maps for layout only.
- **Poole Knobs (232677): proposed usable.** The ring, the inner lane to the group shelter circle and the park road, from the 2018
  intensity (TN_Middle_B2_2018, EPT), within about 3 m; agrees with the Corps of Engineers' map
  (`http://cdn.recreation.gov/webphotos/facilitymaps/71362_POOK.pdf`, read 2026-12-08). Roads median 19 m from sites (9 in 10 within 34 m).
- **Camp Sherman (233198): held, improved.** Replace trace from the 2011 intensity (OR_DESCHUTES_OLC_2009_2011): the lane past
  006-010 was 7-12 m off; FR 14 kept as the Forest Service draws it. 012-014 sit 40-60 m from the only south loop the lidar shows
  (Forest Service map `https://cdn.recreation.gov/public/2020/04/15/16/29/233198_16cc72ed-a6de-4d8c-b699-76c845aa6950.pdf`, read 2026-12-08).
- **Santiam Flats (251616): held, improved.** Three lanes from the 2022 intensity (OR_WWildfires_1_A22), checked over the photo:
  27 sites that had no road now sit by one (median 7 m). Held: the west end by 12-14 runs 5-7 m off the photo's gravel, and the
  lanes leave the frame's east edge (a trace can't widen the frame). Linn County's map (operator, not counted):
  `https://cdn.recreation.gov/public/2025/06/12/22/14/251616_bb926c36-ecec-427c-b2be-f2a1c8a2a6b5.pdf`, read 2026-12-08.
- **Cedron Creek (232547): held, improved.** The north gravel lane east of 36 traced off the photo (Corps map
  `https://www.swf-wc.usace.army.mil/whitney/maps/cedron26.pdf`, read 2026-12-08); the spur to 45 is dirt among dirt.
- **Checked, not traced:** Whispering Pines (spurs don't show on the 2013 lidar), White Cloud (branch and spurs only mottle on the
  2022 lidar), Hume Lake (dirt roads show but not their joins), South Umpqua Falls (no point cloud). Not reached: the other 11.
- **Found:** Oregon DOGAMI's DTM answers in feet; `lidar.ts` treats it as metres, so `LIDAR=1` relief in Oregon is ~3.3 times too
  contrasty and saturates (scaling by 0.3048 fixes it). Not fixed here.

## Agency-map agreement, round 51a: the last picture park maps (2026-12-09, branch `maps/r51-pic`, owner approved "keep going")
Results per id (call, one-line reason, map URL; maps fetched by pm-ridb 2026-12-08, looked at 2026-12-09):
`studio/campground-maps/specs/r51-pic.json`; first looks `src/lab/camphawk/round2/maps/first-look/r51-pic.json` (not wired into
`first-look/index.ts`); `specs/r51-pic-manifest-entries.json` is empty (nothing rebuilt). Pool: r50-pic's 74 not-reached ids, its next
candidates first. Same rule as r50-pic, with the owner's 20-32 m spur offset (2026-12-09). Every park map is the agency's own, linked in
the RIDB export (`cdn.recreation.gov`).
- **Pool finished. Looked at: 28. Proposed usable: 0; held: 28. Skipped on a distance check: 46** (sites beyond 40 m from any drawn
  lane, or no road drawn, measured from the map file; agreement alone can't make those usable).
- **Why the holds hold:** lanes on the agency map that aren't drawn, with sites on them (11, e.g. Lake Sherwood's Meadow Creek end,
  Boca's north tip, Goldledge's west loop, Hyatt Lake's C Loop); drawn lanes that contradict the map (3: Manzanita Lake's loops sit
  between the rows, Dogwood's 71 to 76 on the wrong side, Canyon Point's paired lanes); walk-ins whose paths aren't drawn (Robinson
  Creek South); lanes the photo shows plainly that aren't drawn (3); maps that can't settle it (10: overviews, or single group sites and
  cabins the map doesn't mark).
- **What's left in the picture-map pool is tracing work**, not side-by-sides. Best trace candidates (in the spec): Goldledge, Pettit
  Bay, Boca, Sherwin Creek, Priest River.

## Tracing candidates: round 51b (2026-12-09, branch `maps/r51-trace`, owner approved "keep going")

Results: `studio/campground-maps/specs/r51-trace.json`; first looks `first-look/r51-trace.json`; refreshed manifest
entries `specs/r51-trace-manifest-entries.json` (rebuild-aside). Proposed calls only; the owner decides.

- **Looked 4: usable 2, hold 2.** Usable: Big Creek Lakes 231864 (023 and 029 placed by number off the shared point,
  approximate; 051 kept, RIDB's point is 51's place on the map), Goldledge 232891 (west loop traced off the photo; agrees
  with the Forest Service's sketch). Held, improved: Watsadler 232735 (replace trace, every lane off the 2019-20 lidar
  intensity; sites still 20-55 m off on spurs that don't show), Santiam Flats 251616 (`frameGrow` east 200 m; the gravel
  lane east along OR 22 to the frame's south edge, the 12-14 lane moved onto the gravel; it joins OR 22 off the frame).
- **Method:** rough centrelines snapped every 3 m to the centre of the lane's band on the lidar intensity (a dark band
  lighter on both sides, so tree shadows aren't taken), checked with 1 m profiles across it. Reading positions off a
  rendered grid by eye was off by up to 10 px more than once; the profiles caught it.
- **Not traced:** Pettit Bay (lanes under oak crowns; blurred 1.28 pts/m² lidar), Boca (north-tip tracks don't join the
  drawn lane). Not reached (usage): Holiday, Buckeye Flat, Parksville, Clear Lake, Monty, Doe Point, Red Bridge, Winfield,
  Lucerne, Sherwin Creek, Priest River, and the ~25 r50-pic maps with far sites.
- **Sources (read 2026-12-08/09):** USGS 3DEP lidar GA_Central_1_2019 (rockyweb) and OR_WWildfires_1_A22 (EPT bucket,
  refetched for the widened frame); Forest Service, Big Creek Lakes map,
  https://cdn.recreation.gov/webphotos/facilitymaps/70040_BIGL.pdf; Linn County, Santiam Flats map,
  https://cdn.recreation.gov/public/2025/06/12/22/14/251616_bb926c36-ecec-427c-b2be-f2a1c8a2a6b5.pdf; NAIP via USGS.
- **Oddity:** `trace-from-grid.mjs` drops a trace's `frameGrow` on a rewrite (added back by hand).
