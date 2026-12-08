// Builds a state park's campground map from its UseDirect booking portal's own unit positions
// (FL, IL, MO, NV, WY: each unit's latitude and longitude, in the portal's unit list), with the
// same layers, road pick, traces and automatic check as a Recreation.gov map (build.mjs
// buildRidbMap: the portal's units stand in for RIDB's campsite rows).
//
//   NODE_USE_ENV_PROXY=1 OSM_FROM=api node studio/campground-maps/build-usd.mjs <spec.json> [key…]
//   → public/private/camphawk/maps/usd-<key>.json, and the spec's results printed
//
// spec (studio/campground-maps/specs/usd-1.json):
//   { "night": "2027-01-07", "campgrounds": [{ "key": "fl-anastasia", "state": "FL", "name": "Anastasia State Park",
//       "facilities": [{ "id": 4, "loop": "Loop AWNG" }, …], "skip": "optional regex of unit names not drawn",
//       "skipUnits": { "60": ["20", "21"] } }] }   ← optional: numbers not drawn in one facility only
//   (Valley of Fire, owner 2026-12-08: Atlatl Rock 20 and 21 show no pad; Arch Rock sells 20 and 21 too)
//
// Source: the state's own data (the owner, 2026-12-08: state and federal agencies' data and maps
// may be used; credited by name on the map).
//
// Arizona and Virginia (route "hand", specs/usd-hand.json): the portal gives no positions (AZ 0.0) or
// no unit list from here (VA, 403), so each site is placed by hand over the NAIP photo where the
// state's own campground map says unambiguously which pad is which number (the owner, 2026-12-08),
// in a committed per-campground file, hand/<key>.json (format and tools: hand/README.md). A unit the
// file doesn't place stays unplaced; a placed number no unit carries stops the build.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildRidbMap } from "./build.mjs";
import { PORTALS, placedUnits, places, units } from "./usd.mjs";
import { loopAwareNames, loopLabel } from "./usd-names.mjs";
import { shownCredits } from "./credits.mjs";

/** Units that are not campsites a camper books for the night, or that sit away from the roads. */
const NOT_DRAWN = /shelter|pavilion|day.?use|parking|hike.?in|boat.?in|backpack|wedding|hunt|stall|banquet|meeting|amphithea/i;

/** Turn the portal's units into the rows buildRidbMap reads (RIDB's column names). Pure, tested. */
export function ridbRowsOf(id, list) {
  return list.map((u) => ({
    FacilityID: id,
    CampsiteID: `${id}:${u.id}`,
    CampsiteName: u.code,
    CampsiteType: u.type.toUpperCase(),
    TypeOfUse: "Overnight",
    CampsiteAccessible: u.ada ? "true" : "false",
    CampsiteLatitude: u.at ? String(u.at[1]) : "0",
    CampsiteLongitude: u.at ? String(u.at[0]) : "0",
  }));
}

/** The full credit text (provenance): the state's portal named for the sites, the rest as buildRidbMap wrote it. */
export function usdCredits(credits, portalName, site) {
  return credits.replace(/^Drawn by CampHawk\. Sites: Recreation\.gov \(RIDB, CC BY 4\.0\)/, `Drawn by CampHawk. Sites: ${portalName} (${site})`);
}

/**
 * Lay a hand-placed sites file onto the units by number: a unit it places gets that point, every
 * other unit none (0.0, unplaced). A number the file places that no unit carries is an error: a
 * placement that silently fails to apply is a map that silently keeps its gap. Pure, tested.
 */
export function handUnits(list, hand) {
  const codes = new Set(list.map((u) => u.code));
  const unknown = hand.sites.filter((s) => !codes.has(s.code)).map((s) => s.code);
  if (unknown.length) throw new Error(`${hand.key}: placed numbers no unit carries: ${unknown.join(", ")}`);
  const at = new Map(hand.sites.map((s) => [s.code, s.at]));
  return list.map((u) => ({ ...u, at: at.get(u.code) ?? [0, 0] }));
}

/**
 * The full credit text (provenance) for a hand-placed map: the state's map named for the numbers, positions approximate.
 * A file whose positions came from elsewhere says so in its own `credit` ("Sites: ...": First Landing's
 * OpenStreetMap points, round 47a), which then replaces the sites sentence whole. Pure, tested.
 */
export function handCredits(credits, portalName, site, hand) {
  const maps = hand.sources.filter((s) => /map/i.test(s.name)).map((s) => s.name.replace(/\s*\(.*\)$/, ""));
  const sites = hand.credit ?? `Sites: ${portalName} (${site}); numbers from ${maps.join(" and ") || "the state's campground map"}, placed by hand by CampHawk over USDA aerial photos (approximate).`;
  return credits.replace(/^Drawn by CampHawk\. Sites: Recreation\.gov \(RIDB, CC BY 4\.0\)[^.]*\./, `Drawn by CampHawk. ${sites}`);
}

/**
 * Is this unit one the spec leaves out? `skip` is a regex over unit names, across every facility;
 * `skipUnits` lists numbers per facility id, so one loop's number can go while another loop that
 * sells the same number keeps it. Pure, tested.
 */
export function skippedUnit(cg, facilityId, unit) {
  if (cg.skip && new RegExp(cg.skip, "i").test(unit.name)) return true;
  return (cg.skipUnits?.[String(facilityId)] ?? []).includes(unit.code);
}

const HAND = join(import.meta.dirname, "hand");

export async function buildUsdMap(cg, night) {
  const handFile = join(HAND, `${cg.key}.json`);
  if (cg.route === "hand" && !existsSync(handFile)) throw new Error(`no hand-placed sites file ${handFile}`);
  const hand = cg.route === "hand" ? JSON.parse(readFileSync(handFile, "utf8")) : null;
  const p = PORTALS[cg.state];
  const all = [], loops = new Map(), notDrawn = [], skippedSold = [];
  const place = (await places(cg.state)).find((x) => x.PlaceId === cg.place);
  // The park's own point only: a facility's point is sometimes its first unit's (Starved Rock East = #059).
  const refs = place ? [[place.Longitude, place.Latitude]] : [];
  for (const f of cg.facilities) {
    // Virginia's unit list doesn't answer from here: its hand file lists the units from the state's own map.
    const { units: got } = hand?.units
      ? { units: hand.units.filter((u) => u.facility === f.id).map((u) => ({ id: `${f.id}:${u.code}`, name: u.name ?? `Campsite #${u.code}`, code: u.code, type: u.type ?? "Campsite", ada: false, at: [0, 0], px: [0, 0] })) }
      : await units(cg.state, f.id, night);
    const list = hand ? handUnits(got, { ...hand, sites: hand.sites.filter((s) => (s.facility ?? f.id) === f.id) }) : got;

    if (!list.length) throw new Error(`${cg.state} facility ${f.id} has no units`);
    for (const u of list) {
      if (NOT_DRAWN.test(u.name)) { notDrawn.push(u.name); continue; }
      if (skippedUnit(cg, f.id, u)) {
        const byNumber = cg.skipUnits?.[String(f.id)]?.includes(u.code);
        notDrawn.push(byNumber ? `${loopLabel(f.loop)}: ${u.name}` : u.name);
        // Still sold on the portal: it keeps another loop's same number loop-named (Arch Rock 20, not 20).
        if (byNumber) { skippedSold.push(u); loops.set(u.id, loopLabel(f.loop)); }
        continue;
      }
      all.push(u);
      // A facility named after the park itself (its group camps, often) is labelled by the unit's type.
      loops.set(u.id, loopLabel(f.loop).toLowerCase() === cg.name.toLowerCase() ? u.type : loopLabel(f.loop));
    }
  }
  const { placed, stackedOn, onRef } = placedUnits(all, refs);
  const placedIds = new Set(placed.map((u) => u.id));
  const id = `usd-${cg.key}`;
  const own = all.map((u) => ({ ...u, at: placedIds.has(u.id) ? u.at : null }));
  // A number two loops sell is named "<loop> <number>" (owner, 2026-12-08), so each name is one site.
  const names = loopAwareNames([...all, ...skippedSold], loops);
  const loopNamed = all.filter((u) => names.get(u.id) !== u.code).length;
  // One loop selling the same number twice is still one name on the map: say so rather than guess.
  const seen = new Map();
  for (const u of own) seen.set(u.code, (seen.get(u.code) ?? 0) + 1);
  const repeated = [...seen].filter(([, n]) => n > 1).map(([c]) => c);
  const numberOf = new Map(own.map((u) => [names.get(u.id), u.code]));
  const list = own.map((u) => ({ ...u, code: names.get(u.id) }));
  const ridb = {
    facilities: new Map([[id, { FacilityName: cg.name, FacilityDescription: "", OrgFacilityID: "" }]]),
    sites: new Map([[id, ridbRowsOf(id, list)]]),
    attrs: new Map(list.filter((u) => u.vehicleFt).map((u) => [`${id}:${u.id}`, { "Max Vehicle Length": String(u.vehicleFt) }])),
  };
  const { map, qa } = await buildRidbMap(ridb, id, { name: cg.name, agency: p.name, state: cg.state, split: cg.split });
  const loopOf = new Map(list.map((u) => [u.code, loops.get(u.id)]));
  map.kind = "usedirect";
  map.agency = p.name;
  map.source = {
    ridbExport: "", portal: `${p.name} booking site (${p.site}), unit list read ${new Date().toISOString().slice(0, 10)}`, built: map.source.built,
    ...(hand ? { hand: { file: `studio/campground-maps/hand/${cg.key}.json`, placed: hand.placed, by: hand.by, sources: hand.sources.map((s) => ({ name: s.name, url: s.url, read: s.read })) } } : {}),
  };
  // The full text names the state's portal (provenance); the RIDB line goes from what is shown.
  map.provenance = hand ? handCredits(map.provenance, p.name, p.site, hand) : usdCredits(map.provenance, p.name, p.site);
  const shown = shownCredits(map.provenance, { osm: map.sources?.osm });
  if (shown) map.credits = shown;
  else delete map.credits;
  // A loop-aware name keeps the portal's own number beside it (`number`), for matching a booking.
  map.sites = map.sites.map((s) => ({ ...s, ...(numberOf.get(s.name) !== s.name ? { number: numberOf.get(s.name) } : {}), loop: loopOf.get(s.name) }));
  map.review = {
    notDrawnUnits: notDrawn, stackedUnits: stackedOn, onParkPoint: onRef, repeatedNumbers: repeated, loopNamed,
    ...(hand ? { hand: { placed: placed.length, of: list.length, left: hand.left ?? [] } } : {}),
  };
  return { map, qa };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [specFile, ...keys] = process.argv.slice(2);
  const spec = JSON.parse(readFileSync(specFile, "utf8"));
  const OUT = join(import.meta.dirname, "../../public/private/camphawk/maps");
  mkdirSync(OUT, { recursive: true });
  for (const cg of spec.campgrounds.filter((c) => (c.route === "portal" || c.route === "hand") && (!keys.length || keys.includes(c.key)))) {
    const t0 = Date.now();
    try {
      const { map, qa } = await buildUsdMap(cg, spec.night);
      writeFileSync(join(OUT, `usd-${cg.key}.json`), JSON.stringify(map) + "\n");
      const unplaced = map.sites.filter((s) => !s.at).length;
      console.log(`usd-${cg.key}: ${map.sites.length} units, ${unplaced} unplaced, ${map.review.notDrawnUnits.length} not drawn, repeated ${map.review.repeatedNumbers.join(",") || "none"}; roads ${map.sources.roads} (${map.sources.roadPick.why}); frame ${map.frame.w}x${map.frame.h} m; QA ${qa.verdict}${qa.reasons.length ? ": " + qa.reasons.map((r) => r.text).join("; ") : ""} (${Math.round((Date.now() - t0) / 1000)} s)`);
    } catch (e) {
      console.log(`usd-${cg.key}: FAILED ${e.message}`);
    }
  }
}
