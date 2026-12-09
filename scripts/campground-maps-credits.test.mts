import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { CSP_LINE, OSM_LINE, RIDB_LINE, creditFields, shownCredits } from "../studio/campground-maps/credits.mjs";
import { reapplyCredits, splitCredits } from "../studio/campground-maps/no-credits.mjs";

// No credits on maps (owner, 2026-12-08), except what a license makes a condition: OSM (ODbL) and
// RIDB site points (CC BY 4.0); and California State Parks asks for "attributed to CSP" (owner, 2026-12-09). The full text is kept as `provenance`, never shown.
const RIDB_OSM = "Drawn by CampHawk. Sites: Recreation.gov (RIDB, CC BY 4.0). Roads: OpenStreetMap. Lakes and rivers: USGS. Map data © OpenStreetMap contributors. Positions are approximate. Check the booking site before you go.";
const RIDB_NPS = "Drawn by CampHawk. Sites: Recreation.gov (RIDB, CC BY 4.0). Roads: National Park Service. Positions are approximate. Check the booking site before you go.";
// Gold Bluffs Beach: positions read off State Parks' campground map, not its GIS points.
const CSP_PARKMAP = "Drawn by CampHawk. Site numbers and loops: ReserveCalifornia; site positions read off California State Parks' Gold Bluffs Beach Campground map and placed by hand by CampHawk over USDA aerial photos (approximate). Roads: OpenStreetMap. Map data © OpenStreetMap contributors. Positions are approximate. Check the booking site before you go.";
const CSP_TRACED = "Drawn by CampHawk. Sites: California State Parks; site numbers and loops: ReserveCalifornia. Roads: CampHawk, traced from aerial photos. Positions are approximate. Check the booking site before you go.";

test("a map with RIDB sites and OSM keeps both license lines and nothing else", () => {
  assert.equal(shownCredits(RIDB_OSM), `${RIDB_LINE}. ${OSM_LINE}.`);
  assert.equal(shownCredits(RIDB_OSM), "Sites: Recreation.gov (CC BY 4.0). © OpenStreetMap contributors.");
});

test("RIDB sites without OSM keep only the RIDB line", () => {
  assert.equal(shownCredits(RIDB_NPS), "Sites: Recreation.gov (CC BY 4.0).");
});

test("a state map that used OSM keeps only the OSM line; the state, CampHawk and the photos go", () => {
  const c = shownCredits("Drawn by CampHawk. Sites: Arizona State Parks (azstateparks.com). Roads: OpenStreetMap.");
  assert.equal(c, "© OpenStreetMap contributors.");
  assert.doesNotMatch(c, /CampHawk|Arizona|Recreation|approximate|booking/);
});

test("the map's own sources.osm keeps the OSM line even when the text doesn't name it", () => {
  assert.equal(shownCredits(CSP_TRACED, { osm: true }), `${CSP_LINE}. ${OSM_LINE}.`);
});

test("a map built from California State Parks' data says so, sites line first", () => {
  assert.equal(shownCredits(CSP_TRACED), "Data: California State Parks.");
  assert.deepEqual(creditFields(CSP_TRACED), { credits: "Data: California State Parks.", provenance: CSP_TRACED });
  assert.equal(shownCredits(CSP_PARKMAP), "Data: California State Parks. © OpenStreetMap contributors.");
});

test("no OSM, no RIDB sites, no State Parks data: nothing shown, and creditFields leaves credits out", () => {
  const nps = "Drawn by CampHawk. Sites: National Park Service. Roads: National Park Service.";
  assert.equal(shownCredits(nps), "");
  assert.deepEqual(creditFields(nps), { provenance: nps });
  assert.deepEqual(creditFields(RIDB_NPS), { credits: "Sites: Recreation.gov (CC BY 4.0).", provenance: RIDB_NPS });
});

test("the one-off split keeps a compact file compact and a pretty one pretty", () => {
  const compact = JSON.stringify({ facilityId: "1", credits: RIDB_OSM, sources: { osm: true }, frame: [1, 2] });
  const out = splitCredits(compact)!;
  assert.equal(out.split("\n").length, 1);
  assert.deepEqual(JSON.parse(out), { facilityId: "1", credits: shownCredits(RIDB_OSM), provenance: RIDB_OSM, sources: { osm: true }, frame: [1, 2] });
  const nps = "Drawn by CampHawk. Roads: National Park Service.";
  const pretty = JSON.stringify({ facilityId: "2", credits: nps, frame: [1] }, null, 2);
  const p = splitCredits(pretty)!;
  assert.match(p, /\n {2}"provenance": "Drawn by CampHawk/);
  assert.deepEqual(JSON.parse(p), { facilityId: "2", provenance: nps, frame: [1] });
  const pretty2 = JSON.stringify({ facilityId: "3", credits: RIDB_NPS, frame: [1] }, null, 2);
  assert.match(splitCredits(pretty2)!, /\n {2}"credits": "Sites: Recreation\.gov \(CC BY 4\.0\)\.",\n {2}"provenance": /);
  assert.equal(splitCredits(p), null, "already split: nothing to do");
});

test("re-applying a new line to split maps: adds, replaces or drops credits from provenance only", () => {
  // Split before the CSP line existed: OSM only, or no credits at all.
  const a = JSON.stringify({ facilityId: "csp-a", credits: `${OSM_LINE}.`, provenance: CSP_PARKMAP, sources: { osm: true }, frame: [1] });
  assert.deepEqual(JSON.parse(reapplyCredits(a)!), { ...JSON.parse(a), credits: `${CSP_LINE}. ${OSM_LINE}.` });
  const b = JSON.stringify({ facilityId: "csp-b", provenance: CSP_TRACED, frame: [1] }, null, 2);
  const rb = reapplyCredits(b)!;
  assert.match(rb, /\n {2}"credits": "Data: California State Parks\.",\n {2}"provenance": /);
  assert.deepEqual(JSON.parse(rb), { facilityId: "csp-b", credits: `${CSP_LINE}.`, provenance: CSP_TRACED, frame: [1] });
  const c = JSON.stringify({ facilityId: "c", credits: `${OSM_LINE}.`, provenance: "Roads: NPS.", frame: [1] });
  assert.deepEqual(JSON.parse(reapplyCredits(c)!), { facilityId: "c", provenance: "Roads: NPS.", frame: [1] });
  assert.equal(reapplyCredits(reapplyCredits(a)!), null, "already right: nothing to do");
  assert.equal(reapplyCredits(JSON.stringify({ credits: RIDB_OSM })), null, "not split yet: splitCredits's job");
});

// Every built map, as the lab and the exporter read them.
const DIRS = ["public/private/camphawk/maps", "src/lab/camphawk/round2/maps"];
const maps = DIRS.flatMap((d) => readdirSync(d).filter((f) => /^(ridb|csp|usd)-.*\.json$/.test(f)).map((f) => ({ f, m: JSON.parse(readFileSync(join(d, f), "utf8")) })));

test("every built map shows no credit but the license lines, and keeps its sources as provenance", () => {
  assert.ok(maps.length > 3000, `only ${maps.length} maps found`);
  const allowed = new Set([`${RIDB_LINE}.`, `${OSM_LINE}.`, `${RIDB_LINE}. ${OSM_LINE}.`, `${CSP_LINE}.`, `${CSP_LINE}. ${OSM_LINE}.`]);
  const bad = maps.filter(({ m }) => (m.credits !== undefined && !allowed.has(m.credits)) || typeof m.provenance !== "string" || !m.provenance);
  assert.deepEqual(bad.map(({ f }) => f), []);
});

test("a map that uses OSM, RIDB site points or State Parks' data keeps that license line", () => {
  const missing = maps.filter(({ m }) => {
    const osm = m.sources?.osm === true || /OpenStreetMap/.test(m.provenance);
    const ridb = /Sites: Recreation\.gov \(RIDB, CC BY 4\.0\)/.test(m.provenance);
    const csp = /California State Parks/.test(m.provenance);
    return (osm && !m.credits?.includes(OSM_LINE)) || (ridb && !m.credits?.includes(RIDB_LINE)) || (csp && !m.credits?.includes(CSP_LINE))
      || (!osm && m.credits?.includes(OSM_LINE)) || (!ridb && m.credits?.includes(RIDB_LINE)) || (!csp && m.credits?.includes(CSP_LINE));
  });
  assert.deepEqual(missing.map(({ f }) => f), []);
});

test("every csp-* map (166) carries the California State Parks line, and no other map does", () => {
  const csp = maps.filter(({ f }) => f.startsWith("csp-"));
  assert.ok(csp.length >= 166, `only ${csp.length} csp maps`);
  assert.deepEqual(csp.filter(({ m }) => !m.credits?.startsWith(`${CSP_LINE}.`)).map(({ f }) => f), []);
  assert.deepEqual(maps.filter(({ f, m }) => !f.startsWith("csp-") && m.credits?.includes(CSP_LINE)).map(({ f }) => f), []);
});
