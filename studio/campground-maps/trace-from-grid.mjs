// Writes a trace file (traces/ridb-<id>.json, the format trace.mjs checks) from roads and points
// given in a built map's local metres, as read off aerial-grid.mjs's grid. The review page's
// tracing tool writes the same file from clicks; this is the session's way.
//
//   node studio/campground-maps/trace-from-grid.mjs <map.json> <spec.json> [by]
//
// spec.json: { "roads": [ [[x, y], …] | { "c": [[x, y], …], "through": true, "name": "WY 70" } ],
//              "points": [{ "type": "Restroom" | "Water", "at": [x, y] }],
//              "sites": [{ "name": "A09", "at": [x, y] }],   (a site moved to where the photo shows it)
//              "replace": false, "note": "what was left out and why",
//              "sitesFrom": "the agency's campground map the site numbers came from (title, URL, date)" (RIDB);
//              (ReserveCalifornia: "sitesFrom": how the sites were placed,) "sitesMap": "the park map, as credited",
//              "sources": [{ "name", "url", "read" }],   (the last three: sites from a park's own map)
//              "agreesWith": "the agency's campground map the roads and sites agree with (title, URL, date)" }
// A map with no sites yet (a park-map placement): give it a blank frame (georef.mjs frame) whose
// facilityId is the map's key (csp-<key>) and whose `sites` list the names to place.
// Traced over the lidar relief (aerial-grid.mjs with LIDAR=1)? Run this with LIDAR=1 too, so the
// file credits it. Over the ground from the lidar point clouds (GROUND=intensity or relief)? Run it
// with that GROUND too.
// Then rebuild the map (build-sample.mjs <ridb-dir> <id>) and check it with aerial-grid.mjs.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TRACES, creditWith, traceProblems } from "./trace.mjs";
import { aerialSource } from "../../src/lab/camphawk/round2/maps/aerial.ts";
import { lidarSourcesFor } from "../../src/lab/camphawk/round2/maps/lidar.ts";
import { GROUND_CREDIT, groundLayer } from "./ground.mjs";

const mapKey = (m) => (String(m.facilityId).startsWith("csp-") ? m.facilityId : `ridb-${m.facilityId}`);
const [file, specFile, by = "Claude (CampHawk session)"] = process.argv.slice(2);
if (!file || !specFile) { console.error("usage: trace-from-grid.mjs <map.json> <spec.json> [by]"); process.exit(1); }
let ground;
try { ground = groundLayer(process.env.GROUND); } catch (e) { console.error(e.message); process.exit(1); }
const map = JSON.parse(readFileSync(file, "utf8"));
const t = JSON.parse(readFileSync(specFile, "utf8"));
const f = map.frame, [w, s, e, n] = map.bbox;
const deg = ([x, y]) => [Math.round((w + ((x - f.x) / f.w) * (e - w)) * 1e7) / 1e7, Math.round((n - ((y - f.y) / f.h) * (n - s)) * 1e7) / 1e7];
// Rewriting a trace keeps who traced it first (the lidar pilot replaced "rollout trace-b", 2026-10-09).
const before = (() => { try { return JSON.parse(readFileSync(join(TRACES, `${mapKey(map)}.json`), "utf8")); } catch { return null; } })();
const out = {
  version: 1, map: mapKey(map), traced: new Date().toISOString().slice(0, 10),
  by: creditWith(before?.by, by),
  // LIDAR=1: traced over the lidar relief (aerial-grid.mjs LIDAR=1) as well as, or instead of, the photo.
  // GROUND=…: over the ground from the lidar point clouds (aerial-grid.mjs GROUND=…; ground.mjs).
  photo: [aerialSource(map)?.credit, process.env.LIDAR && lidarSourcesFor(map.bbox)[0].credit, ground && GROUND_CREDIT].filter(Boolean).join("; ") || "none",
  roads: t.roads.map((r) => ({ coords: (Array.isArray(r) ? r : r.c).map(deg), ...(r.through ? { through: true } : {}), ...(r.name ? { name: r.name } : {}), ...(r.kept ? { kept: r.kept } : {}) })),
  points: (t.points ?? []).map((p) => ({ type: p.type, at: deg(p.at) })),
  ...(t.sites?.length ? { sites: t.sites.map((m) => ({ name: m.name, at: deg(m.at) })) } : {}),
  ...(t.replace ? { replace: true } : {}),
  // Sites placed from a park's own campground map (build-csp.mjs cspSitesCredit): which map, and how.
  ...(t.sitesFrom ? { sitesFrom: t.sitesFrom } : {}),
  ...(t.sitesMap ? { sitesMap: t.sitesMap } : {}),
  ...(t.sources ? { sources: t.sources } : {}),
  // The agency's campground map the roads and sites were checked against (trace.mjs agreesWith).
  ...(t.agreesWith ? { agreesWith: t.agreesWith } : {}),
  // A widened frame (trace.mjs frameGrow) the builders honour.
  ...(t.frameGrow ? { frameGrow: t.frameGrow } : {}),
  note: t.note ?? "",
};
// APPEND=1 keeps the earlier trace whole and adds this spec to it: its roads, points and site moves
// (a site moved again takes the new place), both photo credits and both notes. Without it the spec
// replaces the earlier trace, as it always has.
// The frame a trace widened stays widened when the trace is written again (it is the map's, not this spec's).
if (before?.frameGrow && !out.frameGrow) out.frameGrow = before.frameGrow;
if (process.env.APPEND && before) {
  out.roads = [...before.roads, ...out.roads];
  out.points = [...before.points, ...out.points];
  const moves = new Map([...(before.sites ?? []), ...(out.sites ?? [])].map((m) => [m.name, m]));
  if (moves.size) out.sites = [...moves.values()];
  out.photo = [...new Set([before.photo, out.photo].flatMap((p) => (p ?? "").split("; ")).filter((p) => p && p !== "none"))].join("; ") || "none";
  out.note = [before.note, out.note].filter(Boolean).join(" ");
  if (before.replace) out.replace = true;
  if (before.sitesFrom && !out.sitesFrom) out.sitesFrom = before.sitesFrom;
  if (before.agreesWith && !out.agreesWith) out.agreesWith = before.agreesWith;
}
const problems = traceProblems(out, out.map, map.bbox);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
const dest = join(TRACES, `${out.map}.json`);
writeFileSync(dest, JSON.stringify(out, null, 1) + "\n");
const names = new Set(map.sites.map((x) => x.name));
const unknown = (out.sites ?? []).filter((m) => !names.has(m.name)).map((m) => m.name);
if (unknown.length) { console.error(`no such site in ${out.map}: ${unknown.join(", ")}`); process.exit(1); }
console.log(dest, `${out.roads.length} roads, ${out.points.length} points${out.sites ? `, ${out.sites.length} sites moved` : ""}${out.replace ? " (replaces the source's roads)" : ""}`);
