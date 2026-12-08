import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { OSM_LINE, RIDB_LINE, creditFields, shownCredits } from "../studio/campground-maps/credits.mjs";
import { splitCredits } from "../studio/campground-maps/no-credits.mjs";

// No credits on maps (owner, 2026-12-08), except what a license makes a condition: OSM (ODbL) and
// RIDB site points (CC BY 4.0). The full text is kept as `provenance`, never shown.
const RIDB_OSM = "Drawn by CampHawk. Sites: Recreation.gov (RIDB, CC BY 4.0). Roads: OpenStreetMap. Lakes and rivers: USGS. Map data © OpenStreetMap contributors. Positions are approximate. Check the booking site before you go.";
const RIDB_NPS = "Drawn by CampHawk. Sites: Recreation.gov (RIDB, CC BY 4.0). Roads: National Park Service. Positions are approximate. Check the booking site before you go.";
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
  assert.equal(shownCredits(CSP_TRACED, { osm: true }), "© OpenStreetMap contributors.");
});

test("no OSM and no RIDB sites: nothing shown, and creditFields leaves credits out", () => {
  assert.equal(shownCredits(CSP_TRACED), "");
  assert.deepEqual(creditFields(CSP_TRACED), { provenance: CSP_TRACED });
  assert.deepEqual(creditFields(RIDB_NPS), { credits: "Sites: Recreation.gov (CC BY 4.0).", provenance: RIDB_NPS });
});

test("the one-off split keeps a compact file compact and a pretty one pretty", () => {
  const compact = JSON.stringify({ facilityId: "1", credits: RIDB_OSM, sources: { osm: true }, frame: [1, 2] });
  const out = splitCredits(compact)!;
  assert.equal(out.split("\n").length, 1);
  assert.deepEqual(JSON.parse(out), { facilityId: "1", credits: shownCredits(RIDB_OSM), provenance: RIDB_OSM, sources: { osm: true }, frame: [1, 2] });
  const pretty = JSON.stringify({ facilityId: "2", credits: CSP_TRACED, frame: [1] }, null, 2);
  const p = splitCredits(pretty)!;
  assert.match(p, /\n {2}"provenance": "Drawn by CampHawk/);
  assert.deepEqual(JSON.parse(p), { facilityId: "2", provenance: CSP_TRACED, frame: [1] });
  const pretty2 = JSON.stringify({ facilityId: "3", credits: RIDB_NPS, frame: [1] }, null, 2);
  assert.match(splitCredits(pretty2)!, /\n {2}"credits": "Sites: Recreation\.gov \(CC BY 4\.0\)\.",\n {2}"provenance": /);
  assert.equal(splitCredits(p), null, "already split: nothing to do");
});

// Every built map, as the lab and the exporter read them.
const DIRS = ["public/private/camphawk/maps", "src/lab/camphawk/round2/maps"];
const maps = DIRS.flatMap((d) => readdirSync(d).filter((f) => /^(ridb|csp|usd)-.*\.json$/.test(f)).map((f) => ({ f, m: JSON.parse(readFileSync(join(d, f), "utf8")) })));

test("every built map shows no credit but the license lines, and keeps its sources as provenance", () => {
  assert.ok(maps.length > 3000, `only ${maps.length} maps found`);
  const allowed = new Set([`${RIDB_LINE}.`, `${OSM_LINE}.`, `${RIDB_LINE}. ${OSM_LINE}.`]);
  const bad = maps.filter(({ m }) => (m.credits !== undefined && !allowed.has(m.credits)) || typeof m.provenance !== "string" || !m.provenance);
  assert.deepEqual(bad.map(({ f }) => f), []);
});

test("a map that uses OSM or RIDB site points keeps that license line", () => {
  const missing = maps.filter(({ m }) => {
    const osm = m.sources?.osm === true || /OpenStreetMap/.test(m.provenance);
    const ridb = /Sites: Recreation\.gov \(RIDB, CC BY 4\.0\)/.test(m.provenance);
    return (osm && !m.credits?.includes(OSM_LINE)) || (ridb && !m.credits?.includes(RIDB_LINE))
      || (!osm && m.credits?.includes(OSM_LINE)) || (!ridb && m.credits?.includes(RIDB_LINE));
  });
  assert.deepEqual(missing.map(({ f }) => f), []);
});
