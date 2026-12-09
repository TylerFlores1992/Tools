// Builds ReserveCalifornia campgrounds' site maps from California State Parks' own campsite points,
// into the same JSON the lab draws for Recreation.gov campgrounds, and runs the same automatic
// check (qa.mjs), plus its own: the share of RC's units matched to a State Parks point (match.mjs).
//
//   NODE_USE_ENV_PROXY=1 node studio/campground-maps/build-csp.mjs specs/csp-1.json [key…]   a wave
//   NODE_USE_ENV_PROXY=1 node studio/campground-maps/build-csp.mjs specs/jedediah-smith.json  one map
//
// A spec (specs/csp-areas.json has one for every RC area, from csp-specs.mjs):
//   { "key": "jedediah-smith", "unit": 102, "park": "Jedediah Smith Redwoods SP",
//     "campgrounds": ["Jedediah Smith CG", …]  (State Parks' CampgroundName values; or
//     "campgroundLike": "Jed%", an SQL LIKE pattern),
//     "facilities": [{ "id": 517, "loop": "Main Loop" }, …] }   (RC's areas, each a loop)
// A wave spec is { "drawn": { "wave": n, … }, "picked": [spec, …] }; its manifest goes to
// public/private/camphawk/maps/waves/csp-NN.json, which the review page reads (maps/csp.ts).
//
// Sources (the owner allowed state and federal agencies' data on 2026-12-08; csp.mjs has the
// URLs): site points, California State Parks; which unit numbers RC sells and in which area,
// ReserveCalifornia's own unit list (facts); nothing from RC's map pictures. Every other layer as
// build.mjs picks it, one source per layer: roads by fit (roads.mjs), with State Parks' own roads
// as a candidate; trails, parking and buildings from the Park Service when its roads were picked,
// else OpenStreetMap; restrooms and water per kind; lakes and rivers from USGS. Then what a person
// traced (trace.mjs, keyed csp-<key>) on top.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NHD, arcgis, kept, lines, makeGeo, rings } from "./geo.mjs";
import { matchUnits, typeOf } from "./match.mjs";
import { fetchOsm, fetchWaterRelation, osmLayers, osmSource, prefetchOsm } from "./osm.mjs";
import { checkMap } from "./qa.mjs";
import { pickRoadSource, roadFit } from "./roads.mjs";
import { applySiteMoves, readTrace } from "./trace.mjs";
import { poiKind } from "./pois.mjs";
import { outlineEvidence, tracedOver } from "./build.mjs";
import { entryOf } from "./build-wave.mjs";
import { indexRow } from "./lab-index.mjs";
import { CSP_CREDIT, CSP_ROADS, cspAllSites, cspRoadWhere, isCspRoad, rcArea } from "./csp.mjs";
import { wilson } from "../../src/lab/camphawk/round2/maps/sample.ts";
import { creditFields } from "./credits.mjs";

const ROOT = join(import.meta.dirname, "../..");
export const MAPS = join(ROOT, "public/private/camphawk/maps");
const NPS = "https://mapservices.nps.gov/arcgis/rest/services/NationalDatasets";
const USFS_ROADS = "https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RoadBasic_01/MapServer/0";
const TIGER = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer";
const TIGER_THROUGH = new Set(["S1100", "S1200"]);
const none = [];

const likeRe = (p) => new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, "i");
/** The spec's State Parks points: its park unit, and its campground names (or LIKE pattern). */
export function specPoints(spec, all) {
  const want = spec.campgrounds ? new Set(spec.campgrounds) : null, re = spec.campgroundLike ? likeRe(spec.campgroundLike) : null;
  return all.filter((f) => f.properties.UNIT_NBR === Number(spec.unit) && (want ? want.has(f.properties.CampgroundName ?? "") : re.test(f.properties.CampgroundName ?? "")));
}

/** RC's units for a spec, State Parks' points matched to them, and the sites as the map lists them
    (matched ones placed, the rest listed with no point), with any trace's moves applied. */
export async function cspSites(spec) {
  const units = [];
  for (const f of spec.facilities) {
    const area = await rcArea(f.id);
    if (!area.units.length) throw new Error(`RC area ${f.id} returned no units`);
    for (const u of area.units) units.push({ ...u, loop: f.loop });
  }
  const points = specPoints(spec, await cspAllSites());
  const m = matchUnits(units, points, { prefix: !spec.exactOnly });
  const pointOf = new Map(m.matched.map((x) => [x.unit, x.f]));
  const listed = units.filter((u) => !m.skipped.includes(u.name)).map((u) => {
    const f = pointOf.get(u), p = f?.properties ?? {};
    const ft = (v) => (Number(v) > 0 ? Number(v) : undefined);
    return { name: u.code, loop: u.loop, type: f ? typeOf(p.SITE_TYPE) : typeOf(u.name.split("#")[0].replace(/\(.*?\)/g, "")), lon: f ? f.geometry.coordinates[0] : 0, lat: f ? f.geometry.coordinates[1] : 0, spurFt: ft(p.PARKING_LENGTH_FT), spurWidthFt: ft(p.PARKING_WIDTH_FT), edited: p.last_edited_date ?? null };
  });
  const early = readTrace(`csp-${spec.key}`, null);
  const sites = applySiteMoves(listed, early?.sites);
  return { units, points, match: m, sites, frameGrow: early?.frameGrow };
}

/** The share of RC's drawable units matched to a State Parks point, with its 95% interval. */
export function rcMatch(match) {
  const shared = match.shared ?? [];
  const drawable = match.matched.length + match.notFound.length + match.dupes.length + shared.length;
  // wilson() answers in whole percent.
  const [lowPct, highPct] = wilson(match.matched.length, drawable);
  return { units: drawable, matched: match.matched.length, share: drawable ? Math.round((match.matched.length / drawable) * 1000) / 1000 : 0, lowPct, highPct, notFound: match.notFound, duplicateNumbers: match.dupes, sharedPoint: shared, notDrawnKinds: match.skipped };
}

/**
 * The credits' first line: whose sites. A trace with `sitesFrom` placed its sites from a map picture,
 * approximate, and says so: `sitesMap` names the park's own published campground map (California State
 * Parks' PDFs, the owner's rule of 2026-12-08: "use the park maps for all missing maps"), else it was
 * ReserveCalifornia's picture (csp-georef.mjs). Pure, tested.
 */
export function cspSitesCredit(trace, matched, moved) {
  if (trace?.sitesFrom && trace.sitesMap) {
    const placed = `site positions read off ${trace.sitesMap} and placed by hand by CampHawk over USDA aerial photos (approximate)`;
    return matched
      ? `Drawn by CampHawk. Sites: ${CSP_CREDIT}; site numbers and loops: ReserveCalifornia; ${moved === 1 ? "one site's position" : `${moved} sites' positions`} read off ${trace.sitesMap} and placed by hand by CampHawk over USDA aerial photos (approximate).`
      : `Drawn by CampHawk. Site numbers and loops: ReserveCalifornia; ${placed}.`;
  }
  if (trace?.sitesFrom && !matched)
    return `Drawn by CampHawk. Site numbers and loops: ReserveCalifornia; site positions read off ReserveCalifornia's campground map and fitted to aerial photos by CampHawk, approximate.`;
  return `Drawn by CampHawk. Sites: ${CSP_CREDIT}; site numbers and loops: ReserveCalifornia${moved ? `; ${moved === 1 ? "one" : moved} placed by CampHawk ${trace?.sitesFrom ? "from ReserveCalifornia's campground map, approximate" : `where aerial photos show ${moved === 1 ? "it" : "them"}`}` : ""}.`;
}

const segmentsOf = (features, xy) => features.flatMap((f) => lines(f.geometry).flatMap((p) => { const m = p.map(xy); return m.slice(1).map((b, i) => [m[i], b]); }));

/** The frame's box in degrees, for cutting the OpenStreetMap extract first. */
export async function cspBox(spec) {
  const { sites, frameGrow } = await cspSites(spec);
  const placed = sites.filter((s) => s.lat && s.lon);
  return placed.length ? makeGeo(placed.map((s) => [s.lon, s.lat]), undefined, frameGrow).bboxArr : null;
}

/** Build one map. Returns { map, qa }; throws if a source fails (never a silent gap). */
export async function buildCspMap(spec, meta = {}) {
  const { match, sites, frameGrow } = await cspSites(spec);
  const placed = sites.filter((s) => s.lat && s.lon);
  if (!placed.length) throw new Error("no RC unit matched a State Parks point");
  const moved = sites.filter((s) => s.movedFrom !== undefined).length;
  // A trace may widen the frame past the sites (trace.mjs frameGrow), as in cspBox.
  const geo = makeGeo(placed.map((s) => [s.lon, s.lat]), undefined, frameGrow);
  const { xy, frame, bbox, bboxArr, inFrame, pathOf, labelFor, spaced } = geo;

  const [npsRoads, npsPois, npsBuildings, npsLots, npsTrails, cspRoads, usfsRoads, tigerRoads] = await Promise.all([
    arcgis(`${NPS}/NPS_Public_Roads_Geographic/FeatureServer/0`, bbox, "RDNAME,RDCLASS,RDONEWAY,RDSTATUS,PUBLICDISPLAY"),
    arcgis(`${NPS}/NPS_Public_POIs_Geographic/FeatureServer/0`, bbox, "POINAME,POITYPE,PUBLICDISPLAY"),
    arcgis(`${NPS}/NPS_Public_Buildings_Geographic/FeatureServer/0`, bbox, "BLDGNAME,BLDGTYPE,PUBLICDISPLAY"),
    arcgis(`${NPS}/NPS_Public_ParkingLots_Geographic/FeatureServer/0`, bbox, "LOTNAME,PUBLICDISPLAY"),
    arcgis(`${NPS}/NPS_Public_Trails_Geographic/FeatureServer/0`, bbox, "TRLNAME,TRLCLASS,TRLUSE,PUBLICDISPLAY"),
    arcgis(CSP_ROADS, bbox, "ROUTENAME,ROUTECLASS,ROUTECAT", cspRoadWhere).then((fs) => fs.filter((f) => isCspRoad(f.properties))),
    arcgis(USFS_ROADS, bbox, "ID,NAME,OPER_MAINT_LEVEL"),
    Promise.all([2, 6, 8].map((l) => arcgis(`${TIGER}/${l}`, bbox, "NAME,MTFCC"))).then((ls) => ls.flat()),
  ]);
  const osmFrom = osmSource(bboxArr, meta.osm ?? process.env.OSM_FROM ?? "auto");
  const osm = osmLayers(await fetchOsm(bboxArr, osmFrom));

  let waterSource = "none", waterParts = [], flowlines = [];
  try {
    const [areas, bodies, lines6] = await Promise.all([
      arcgis(`${NHD}/9`, bbox, "FTYPE,FCODE", "1=1", {}, 2),
      arcgis(`${NHD}/12`, bbox, "FTYPE,FCODE,gnis_name", "1=1", { maxAllowableOffset: "0.00002" }, 2),
      arcgis(`${NHD}/6`, bbox, "gnis_name,fcode", "1=1", {}, 2),
    ]);
    waterSource = "usgs";
    waterParts = [...areas, ...bodies].map((f) => ({ fcode: f.properties.FCODE ?? f.properties.fcode, parts: rings(f.geometry) }));
    flowlines = lines6.map((f) => ({ name: f.properties.gnis_name ?? "", f }));
  } catch (e) {
    console.warn(`  USGS water didn't answer (${String(e.message).slice(0, 80)}); using OpenStreetMap's`);
    waterSource = "osm";
    const relRings = [];
    for (const id of osm.waterRelations) relRings.push(await fetchWaterRelation(id, osmFrom));
    waterParts = [...osm.water.map((r) => [r]), ...relRings.filter((r) => r.length)].map((parts) => ({ fcode: 0, parts }));
    flowlines = osm.waterways.map((f) => ({ name: f.properties.name ?? "", f }));
  }

  // Roads: every source's roads in the frame, then the one the sites sit along (roads.mjs).
  const candidates = {
    nps: npsRoads.map((f) => ({ f, name: f.properties.RDNAME ?? "", cls: f.properties.RDCLASS ?? "", oneWay: f.properties.RDONEWAY ?? "" })),
    csp: cspRoads.map((f) => ({ f, name: (f.properties.ROUTENAME ?? "").trim(), cls: f.properties.ROUTECLASS === "Local Road" ? "Local" : "Service", oneWay: "" })),
    osm: osm.roads.map((f) => ({ f, name: f.properties.name ?? f.properties.ref ?? "", cls: ["service", "track"].includes(f.properties.highway) ? "Service" : "Local", oneWay: f.properties.oneway ?? "" })),
    usfs: usfsRoads.map((f) => ({ f, name: f.properties.NAME ?? "", cls: "Service", oneWay: "" })),
    tiger: tigerRoads.map((f) => ({ f, name: f.properties.NAME ?? "", cls: TIGER_THROUGH.has(f.properties.MTFCC) || (f.properties.MTFCC === "S1400" && f.properties.NAME) ? "Local" : "Service", oneWay: "" })),
  };
  const sitePts = placed.map((s) => xy([s.lon, s.lat]));
  const roadFits = Object.fromEntries(Object.entries(candidates).map(([k, rs]) => [k, roadFit(sitePts, segmentsOf(rs.map((r) => r.f), xy))]));
  const picked = pickRoadSource(roadFits);
  const roadSource = picked.source;
  let roads = roadSource === "none" ? [] : candidates[roadSource], trails, lots, buildings;
  if (roadSource === "nps") {
    trails = npsTrails.map((f) => ({ f, name: f.properties.TRLNAME ?? "" }));
    lots = npsLots.map((f) => rings(f.geometry));
    buildings = npsBuildings.map((f) => ({ name: f.properties.BLDGNAME ?? "", type: f.properties.BLDGTYPE ?? "", parts: rings(f.geometry) }));
  } else {
    trails = osm.trails.map((f) => ({ f, name: f.properties.name ?? "" }));
    lots = osm.lots.map((ring) => [ring]);
    buildings = osm.buildings.map((b) => ({ name: b.name, type: b.type, parts: [b.ring] }));
  }

  const trace = readTrace(`csp-${spec.key}`, bboxArr);
  const traced = (trace?.roads ?? []).map((r) => ({ f: { geometry: { type: "LineString", coordinates: r.coords } }, name: r.name?.trim() ?? "", cls: r.through ? "Local" : "Service", oneWay: "", traced: true }));
  const replaced = trace?.replace === true;
  roads = replaced ? traced : [...roads, ...traced];

  const npsPoints = npsPois.filter((f) => f.geometry?.type === "Point" && poiKind(f.properties.POITYPE)).map((f) => ({ name: f.properties.POINAME ?? "", type: poiKind(f.properties.POITYPE), at: f.geometry.coordinates, src: "nps" }));
  const kinds = new Set(npsPoints.map((p) => p.type));
  const osmPoints = osm.pois.filter((p) => poiKind(p.type) && !kinds.has(poiKind(p.type))).map((p) => ({ ...p, type: poiKind(p.type), src: "osm" }));
  const tracedPoints = (trace?.points ?? []).map((p) => ({ name: "", type: p.type, at: p.at, src: "traced" }));
  const pois = [...npsPoints, ...osmPoints, ...tracedPoints].map((p) => ({ name: p.name, type: p.type, at: xy(p.at), src: p.src })).filter((p) => inFrame(p.at));

  const awayFromRoad = geo.awayFromRoad(roads.filter((r) => r.cls === "Service").map((r) => r.f).concat(roads.some((r) => r.cls === "Service") ? [] : roads.map((r) => r.f)));
  const outSites = [...sites].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })).map((s) => {
    const at = s.lat && s.lon ? xy([s.lon, s.lat]) : null;
    return {
      name: s.name, type: s.type, at,
      ...(s.movedFrom !== undefined ? { movedFrom: s.movedFrom ? xy(s.movedFrom) : null } : {}),
      out: at ? awayFromRoad(at) : undefined,
      accessible: false, loop: s.loop, spurFt: s.spurFt, spurWidthFt: s.spurWidthFt,
    };
  });

  const labels = spaced([
    ...[...new Set(roads.filter((r) => r.cls !== "Service").map((r) => r.name).filter(Boolean))].map((n) => labelFor(n, "road", roads.filter((r) => r.name === n).map((r) => r.f))),
    ...[...new Set(trails.map((t) => t.name).filter(Boolean))].filter((n) => !roads.some((r) => r.name === n)).map((n) => labelFor(n, "trail", trails.filter((t) => t.name === n).map((t) => t.f))),
    ...[...new Set(flowlines.map((l) => l.name).filter(Boolean))].map((n) => labelFor(n, "water", flowlines.filter((l) => l.name === n).map((l) => l.f))),
  ]);

  const toM = (ring) => ring.map(xy);
  const checkInput = {
    sites: outSites.map((s) => ({ name: s.name, at: s.at })),
    roadSegments: segmentsOf(roads.map((r) => r.f), xy),
    roadSource: (roadSource === "none" || replaced) && traced.length ? "traced" : roadSource,
    traced: { roads: traced.length, points: tracedPoints.length, sites: moved },
    outlineRings: osm.outlines.flatMap((o) => o.rings.map(toM)),
    pitches: osm.pitches.map((p) => ({ ref: p.ref, at: xy(p.at) })),
  };
  const qa = checkMap(checkInput);
  qa.metrics.rcMatch = rcMatch(match);

  const over = tracedOver(trace?.photo);
  const SRC = { nps: "National Park Service", csp: CSP_CREDIT, osm: "OpenStreetMap", usfs: "Forest Service", tiger: "US Census Bureau (TIGER)", usgs: "USGS", traced: `CampHawk, traced from ${over}` };
  const poiSrc = [...new Set(pois.map((p) => p.src))];
  const roadCredit = replaced ? SRC.traced
    : [roadSource !== "none" && SRC[roadSource], traced.length && (roadSource === "none" ? SRC.traced : `campground roads CampHawk traced from ${over}`)].filter(Boolean).join(", and ");
  const credit = [
    cspSitesCredit(trace, match.matched.length, moved),
    roadCredit && `Roads: ${roadCredit}.`,
    poiSrc.length && `Restrooms and water: ${poiSrc.map((k) => SRC[k]).join(" and ")}.`,
    (waterParts.length || flowlines.length) && `Lakes and rivers: ${SRC[waterSource]}.`,
  ].filter(Boolean);
  const usedOsm = (roadSource === "osm" && !replaced) || poiSrc.includes("osm") || (waterSource === "osm" && (waterParts.length || flowlines.length)) || (roadSource !== "nps" && (trails.length || lots.length || buildings.length));
  if (usedOsm) credit.push("Map data © OpenStreetMap contributors.");
  credit.push("Positions are approximate. Check the booking site before you go.");

  const edited = sites.map((s) => s.edited).filter(Boolean);
  const roadOut = (r) => ({ name: r.name, cls: r.cls, oneWay: r.oneWay, ...(r.traced ? { traced: true } : {}), d: pathOf(lines(r.f.geometry), false) });
  const map = {
    facilityId: `csp-${spec.key}`,
    name: meta.name ?? spec.name ?? spec.park ?? "",
    agency: "California State Parks",
    state: "CA",
    ...(spec.park ? { recArea: spec.park } : {}),
    source: { ridbExport: "", built: new Date().toISOString().slice(0, 10), stateParks: { layer: "CampsiteSpur (item f0374d8702f14ad5962023c7a502da65)", unit: Number(spec.unit), campgrounds: spec.campgrounds ?? [spec.campgroundLike], newestEdit: edited.length ? new Date(Math.max(...edited)).toISOString().slice(0, 10) : null }, rcAreas: spec.facilities.map((f) => f.id) },
    sources: {
      roads: roadSource,
      roadPick: { why: picked.why, fits: roadFits },
      water: waterSource,
      osm: Boolean(usedOsm),
      osmFrom: osmFrom.from === "extract" ? { from: "extract", regions: osmFrom.regions, asOf: osmFrom.asOf } : { from: "api", on: new Date().toISOString().slice(0, 10) },
      traced: { roads: traced.length, points: tracedPoints.length, ...(replaced ? { replace: true } : {}), ...(trace ? { by: trace.by ?? "", on: trace.traced ?? "", note: trace.note ?? "" } : {}) },
    },
    ...creditFields(credit.join(" "), { osm: usedOsm }),
    review: { duplicateNumbers: match.dupes, notInStateParksData: match.notFound, notDrawnKinds: match.skipped, sharedPoint: match.shared },
    frame,
    bbox: bboxArr.map((v) => Math.round(v * 1e6) / 1e6),
    labels,
    roads: kept(roads.map(roadOut)),
    ...(replaced && roadSource !== "none" ? { sourceRoads: kept(candidates[roadSource].map(roadOut)) } : {}),
    trails: kept(trails.map((t) => ({ name: t.name, d: pathOf(lines(t.f.geometry), false) }))),
    lots: kept(lots.map((parts) => ({ d: pathOf(parts, true) }))),
    water: kept(waterParts.map((w) => ({ fcode: w.fcode, d: pathOf(w.parts, true) }))),
    buildings: kept(buildings.map((b) => ({ name: b.name, type: b.type, d: pathOf(b.parts, true) }))),
    pois: pois.map((p) => ({ name: p.name, type: p.type, at: p.at, ...(p.src === "traced" ? { traced: true } : {}) })),
    sites: outSites,
    ...(trace ? { trace } : {}),
    evidence: { ...outlineEvidence(osm.outlines, pathOf), pitches: osm.pitches.map((p) => ({ ref: p.ref, at: xy(p.at) })).filter((p) => inFrame(p.at)) },
    qa,
  };
  return { map, qa };
}

/** Build a wave spec's maps and its manifest (the review page's list). Returns the manifest. */
export async function buildCspWave(specFile, only = [], log = console.log) {
  const wave = JSON.parse(readFileSync(specFile, "utf8"));
  const n = wave.drawn?.wave;
  const manifestFile = join(MAPS, "waves", `csp-${String(n).padStart(2, "0")}.json`);
  const keys = wave.picked.map((p) => p.key);
  const unknown = only.filter((k) => !keys.includes(k));
  if (unknown.length) throw new Error(`not in the wave: ${unknown.join(", ")}`);
  const before = only.length && existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")).entries : [];
  const todo = wave.picked.filter((p) => !only.length || only.includes(p.key));
  // Cut every box out of the extract first (one pass), so the builds read OSM from cache.
  const boxes = [];
  for (const p of todo) { try { const b = await cspBox(p); if (b) boxes.push(b); } catch { /* the build reports it */ } }
  const { cut } = prefetchOsm(boxes, "auto");
  log(`OpenStreetMap: ${cut} boxes cut`);
  const entries = [];
  for (const [i, p] of wave.picked.entries()) {
    const id = `csp-${p.key}`;
    if (only.length && !only.includes(p.key)) { entries.push(before.find((e) => e.id === id)); continue; }
    try {
      const { map, qa } = await buildCspMap(p);
      writeFileSync(join(MAPS, `${id}.json`), JSON.stringify(map) + "\n");
      entries.push({ ...entryOf({ id, state: "CA", recArea: p.park }, map, qa), rcMatch: qa.metrics.rcMatch });
      log(`${String(i + 1).padStart(2)}/${keys.length} ${id}: ${qa.verdict}; RC units matched ${qa.metrics.rcMatch.matched}/${qa.metrics.rcMatch.units}${qa.reasons.length ? " (" + qa.reasons.map((r) => r.text).join("; ") + ")" : ""}`);
    } catch (e) {
      entries.push({ id, name: p.name ?? p.park, agency: "California State Parks", state: "CA", recArea: p.park, error: String(e.message ?? e).slice(0, 300) });
      log(`${id}: FAILED ${e.message}`);
    }
  }
  if (entries.some((e) => !e)) throw new Error("a map is missing from the manifest; rebuild the whole wave");
  const count = (v) => entries.filter((e) => e.verdict === v).length;
  const ok = entries.filter((e) => e.rcMatch);
  const units = ok.reduce((s, e) => s + e.rcMatch.units, 0), matched = ok.reduce((s, e) => s + e.rcMatch.matched, 0);
  const manifest = {
    wave: n, provider: "reservecalifornia", built: new Date().toISOString().slice(0, 10), drawn: wave.drawn,
    population: wave.population ?? null,
    summary: { ready: count("ready"), review: count("review"), notDrawn: count("not-drawn"), failed: entries.filter((e) => e.error).length },
    rcMatch: { units, matched, share: units ? Math.round((matched / units) * 1000) / 1000 : 0 },
    entries,
  };
  mkdirSync(join(MAPS, "waves"), { recursive: true });
  writeFileSync(manifestFile, JSON.stringify(manifest) + "\n");
  // The review page's list of RC waves (src/lab/camphawk/round2/maps/csp.ts), one row a wave.
  const indexFile = join(ROOT, "src/lab/camphawk/round2/maps/csp/waves.json");
  const index = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) : { waves: [] };
  index.waves = [...index.waves.filter((w) => w.wave !== n), indexRow(manifest)].sort((a, b) => a.wave - b.wave);
  writeFileSync(indexFile, JSON.stringify(index, null, 1) + "\n");
  log(JSON.stringify({ ...manifest.summary, rcMatch: manifest.rcMatch }));
  return manifest;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [specArg, ...only] = process.argv.slice(2);
  if (!specArg) { console.error("usage: build-csp.mjs <spec.json | wave spec.json> [key…]"); process.exit(1); }
  const spec = JSON.parse(readFileSync(specArg, "utf8"));
  if (spec.picked) await buildCspWave(specArg, only);
  else {
    const { map, qa } = await buildCspMap(spec);
    mkdirSync(MAPS, { recursive: true });
    const file = join(MAPS, `csp-${spec.key}.json`);
    writeFileSync(file, JSON.stringify(map) + "\n");
    const m = qa.metrics.rcMatch;
    console.log(`${file}\n  ${m.matched} of ${m.units} RC units drawn; ${qa.verdict}${qa.reasons.length ? ": " + qa.reasons.map((r) => r.text).join("; ") : ""}`);
    console.log(`  no State Parks point: ${m.notFound.join(", ") || "none"}\n  two points (left off): ${m.duplicateNumbers.join(", ") || "none"}\n  kinds not drawn: ${m.notDrawnKinds.join(", ") || "none"}`);
    console.log(`  roads: ${map.sources.roads} (${map.roads.length} parts; ${map.sources.roadPick.why}), ${map.trails.length} trails, ${map.water.length} water, ${map.pois.length} points; frame ${map.frame.w} x ${map.frame.h} m`);
  }
}
