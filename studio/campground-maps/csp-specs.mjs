// Specs for every ReserveCalifornia area, and the coverage figures, from public lists only:
// RC's own parks, areas and units (RDR, csp.mjs) and California State Parks' campsite points.
// (CampHawk's catalog of RC facilities is in campsite-finder's production database, which this
// repository doesn't read; RC's public area list is the same list CampHawk's catalog was built from.)
//
//   NODE_USE_ENV_PROXY=1 node studio/campground-maps/csp-specs.mjs      → specs/csp-areas.json
//
// How an RC area finds its State Parks campground (fixed before any map was built, 2026-12-08):
//   1. candidates: every State Parks campground name with a point within 3 km of the area's own
//      point (RC's), or of its park's point when the area has none;
//   2. the name whose points match the most of the area's units (match.mjs: same kind, same
//      number, RC's letter prefix allowed onto a plain number) is taken;
//   3. further names are added while each adds at least one match without adding a number State
//      Parks recorded twice (one campground is often several names: "Jedediah Smith CG",
//      "Jedediah Smith Campground", "Jedidiah Smith CG"), and only names within 1.5 km of the first;
//   4. areas of one park whose names overlap are one map (Jedediah Smith's Main Loop, Outer Loop
//      and cabins). An area with no match is listed under `noPoints`.
// Coverage classes, per map: "automatic" 90%+ of its drawable units matched; "review" 50-90%;
// "manual" under 50%. The thresholds are the earlier one-off's, kept as they were.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { matchUnits } from "./match.mjs";
import { cspAllSites, rcArea, rcFacilities, rcPlaces } from "./csp.mjs";

const OUT = join(import.meta.dirname, "specs/csp-areas.json");
/** Off-road-vehicle "units" (Oceano Dunes' 1,067) and day-use areas aren't campsites. */
const NOT_CAMPING = /day use|picnic|parking|tour\b|museum|ohv|off.?highway|vehicle area|riding area|hiking only|boat launch|mooring|slip/i;

const mPer = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180), (a[1] - b[1]) * 110540);
export const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** "Jedediah Smith CG" → "jedediah smith": the name without the words every campground has. */
const stem = (s) => String(s).replace(/\b(campgrounds?|cg|camps?|camping|area|sites?|sp|shp|sb|sra|state (park|beach|recreation area))\b/gi, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();

if (import.meta.url === `file://${process.argv[1]}`) {
  const [places, facilities, sites] = await Promise.all([rcPlaces(), rcFacilities(), cspAllSites()]);
  const placeOf = new Map(places.map((p) => [p.PlaceId, p]));
  // State Parks' points by campground name (several units can share a name; keyed by both).
  const byName = new Map();
  for (const f of sites) {
    const k = `${f.properties.UNIT_NBR}|${f.properties.CampgroundName ?? ""}`;
    (byName.get(k) ?? byName.set(k, []).get(k)).push(f);
  }
  const names = [...byName.entries()].map(([k, pts]) => {
    const [unit, name] = k.split("|");
    const c = [pts.reduce((a, f) => a + f.geometry.coordinates[0], 0) / pts.length, pts.reduce((a, f) => a + f.geometry.coordinates[1], 0) / pts.length];
    return { k, unit: Number(unit), name, pts, c };
  });

  const areas = [], noPoints = [], skipped = [];
  let i = 0;
  const todo = facilities.filter((f) => f.AllowWebBooking !== false);
  for (const fac of todo) {
    i++;
    const place = placeOf.get(fac.PlaceId);
    if (NOT_CAMPING.test(fac.Name)) { skipped.push({ id: fac.FacilityId, name: fac.Name, why: "not a campground by its name" }); continue; }
    let area;
    try { area = await rcArea(fac.FacilityId); } catch (e) { skipped.push({ id: fac.FacilityId, name: fac.Name, why: `RC grid failed: ${e.message}` }); continue; }
    const drawable = area.units.filter((u) => !/hike.?in|boat.?in/i.test(u.name));
    if (!drawable.length) { skipped.push({ id: fac.FacilityId, name: fac.Name, why: area.units.length ? "only hike-in or boat-in units" : "no units" }); continue; }
    // RC's own point for the area, unless it is missing or far from its park's (San Clemente's
    // tent area has its longitude's sign flipped, +117.6).
    const placeAt = place?.Latitude && place?.Longitude ? [place.Longitude, place.Latitude] : null;
    const own = area.at && (!placeAt || mPer(area.at, placeAt) < 30000) ? area.at : null;
    const at = own ?? placeAt;
    const base = { id: fac.FacilityId, name: fac.Name, park: place?.Name ?? "", placeId: fac.PlaceId, at, image: area.image, units: drawable.length, unitsAll: area.units.length };
    // With the area's own point, a point of its campground must lie within 1 km of it: San Onofre's
    // Bluff Camp "B002" otherwise reaches San Mateo's "2", 2.6 km inland, by the prefix rule.
    // When nothing is that close (RC's point for Folsom's Peninsula is 5 km off), names with a
    // point within 3 km are tried, exact numbers only (`exactOnly`, the build matches the same way).
    const within = (p, m) => (n) => n.pts.some((f) => mPer(f.geometry.coordinates, p) < m);
    let exactOnly = !own, near = at ? names.filter(own ? within(own, 1000) : within(at, 3000)) : [];
    const pick = () => {
      let b = null, bm = null;
      for (const n of near) { const m = score([n]); if (m.matched.length && (!bm || m.matched.length > bm.matched.length)) { b = n; bm = m; } }
      return [b, bm];
    };
    const score = (set) => matchUnits(drawable, set.flatMap((n) => n.pts), { prefix: !exactOnly });
    let [best, bestM] = pick();
    // Also when the close names match under half the units: Moro's RC point sits by the Lower Moro
    // primitive camp, whose 8 numbers coincide with Moro Campground's (50 of 50 at 1.2 km).
    if (own && (!best || bestM.matched.length < 0.5 * drawable.length)) {
      const keep = [best, bestM, near];
      exactOnly = true; near = names.filter(within(own, 3000)); [best, bestM] = pick();
      if (keep[0] && (!best || bestM.matched.length <= keep[1].matched.length)) { exactOnly = false; [best, bestM, near] = keep; }
    }
    if (!best) { noPoints.push(base); continue; }
    const chosen = [best];
    for (;;) {
      let add = null, addM = null;
      for (const n of near) {
        if (chosen.includes(n) || mPer(n.c, best.c) > 1500) continue;
        const m = score([...chosen, n]);
        if (m.matched.length > bestM.matched.length && m.dupes.length <= bestM.dupes.length && (!addM || m.matched.length > addM.matched.length)) { add = n; addM = m; }
      }
      if (!add) break;
      chosen.push(add); bestM = addM;
    }
    areas.push({ ...base, drawable, exactOnly, unit: best.unit, campgrounds: chosen.map((n) => n.name), matched: bestM.matched.length, notFound: bestM.notFound.length, dupes: bestM.dupes.length });
    if (i % 25 === 0) console.log(`${i}/${todo.length} areas read`);
  }

  // Areas of one park whose State Parks names overlap are one map.
  const groups = [];
  for (const a of areas) {
    // ...unless together two of their units would claim one point (match.mjs `shared`).
    const ptsOf = (cgs) => names.filter((n) => n.unit === a.unit && cgs.includes(n.name)).flatMap((n) => n.pts);
    const g = groups.find((x) => x.placeId === a.placeId && x.unit === a.unit && x.exactOnly === a.exactOnly && x.campgrounds.some((c) => a.campgrounds.includes(c))
      && !matchUnits([...x.areas.flatMap((y) => y.drawable), ...a.drawable], ptsOf([...new Set([...x.campgrounds, ...a.campgrounds])]), { prefix: !a.exactOnly }).shared.length);
    if (g) { g.areas.push(a); for (const c of a.campgrounds) if (!g.campgrounds.includes(c)) g.campgrounds.push(c); }
    else groups.push({ placeId: a.placeId, unit: a.unit, exactOnly: a.exactOnly, park: a.park, campgrounds: [...a.campgrounds], areas: [a] });
  }
  // The key and name: the park's (RC's ShortName without "SP", "SB" and the like) when the park
  // is one map; with several maps, the park's plus the first RC area's name ("carpinteria-anacapa").
  const used = new Set();
  const parkStem = (p) => String(p).replace(/\b(SP|SB|SRA|SHP|SVRA|SNR|State (Park|Beach|Recreation Area|Historic Park))\b.*$/i, "").trim();
  const areaStem = (n) => String(n).replace(/\(.*?\)/g, "").replace(/\b(campground|camp|area|sites?|cg)\b/gi, "").trim();
  const perPark = new Map();
  for (const g of groups) perPark.set(g.placeId, (perPark.get(g.placeId) ?? 0) + 1);
  const specs = groups.map((g) => {
    const units = g.areas.reduce((s, a) => s + a.units, 0), matched = matchUnits(g.areas.flatMap((a) => a.drawable), names.filter((n) => n.unit === g.unit && g.campgrounds.includes(n.name)).flatMap((n) => n.pts), { prefix: !g.exactOnly }).matched.length;
    const several = perPark.get(g.placeId) > 1;
    const first = g.areas.slice().sort((a, b) => b.units - a.units)[0];
    let key = slug(several ? `${parkStem(g.park)} ${areaStem(first.name)}` : parkStem(g.park));
    if (g.unit === 102 && g.campgrounds.some((c) => /jed/i.test(c))) key = "jedediah-smith";
    for (let n = 2; used.has(key); n++) key = `${key.replace(/-\d+$/, "")}-${n}`;
    used.add(key);
    const name = several ? `${parkStem(g.park)}: ${g.areas.map((a) => a.name).join("; ")}` : g.park;
    const share = units ? matched / units : 0;
    return {
      key, name, park: g.park, unit: g.unit, campgrounds: g.campgrounds,
      facilities: g.areas.map((a) => ({ id: a.id, loop: a.name })),
      sharedPoint: matchUnits(g.areas.flatMap((a) => a.drawable), names.filter((n) => n.unit === g.unit && g.campgrounds.includes(n.name)).flatMap((n) => n.pts), { prefix: !g.exactOnly }).shared.length,
      ...(g.exactOnly ? { exactOnly: true } : {}),
      units, matched, class: share >= 0.9 ? "automatic" : share >= 0.5 ? "review" : "manual",
    };
  }).sort((a, b) => b.units - a.units);
  const count = (c) => specs.filter((s) => s.class === c);
  const sum = (xs, k) => xs.reduce((s, x) => s + x[k], 0);
  const coverage = {
    measured: new Date().toISOString().slice(0, 10),
    rcAreasRead: todo.length,
    maps: specs.length,
    rcAreasWithPoints: areas.length,
    rcAreasNoPoints: noPoints.length,
    rcAreasSkipped: skipped.length,
    drawableUnits: sum(areas, "units") + sum(noPoints, "units"),
    matchedUnits: sum(specs, "matched"),
    ...Object.fromEntries(["automatic", "review", "manual"].map((c) => [c, { maps: count(c).length, units: sum(count(c), "units"), matched: sum(count(c), "matched") }])),
    noPoints: { areas: noPoints.length, units: sum(noPoints, "units") },
  };
  writeFileSync(OUT, JSON.stringify({ about: "Every ReserveCalifornia area, grouped into maps by the State Parks campground its units match (csp-specs.mjs). Read from RC's public lists and State Parks' campsite points.", coverage, specs, noPoints, skipped }, null, 1) + "\n");
  console.log(JSON.stringify(coverage, null, 1));
}
