// Roads and service points a person traced from the aerial photo, where no public source has them.
// Pure checks, plus the read from disk. Tested in scripts/campground-maps-trace.test.mts.
//
// A trace file is studio/campground-maps/traces/<map>.json, the same file the lab's tracing tool
// (Site maps review page) downloads:
//
//   { "version": 1, "map": "ridb-274721", "traced": "2026-10-07", "by": "…",
//     "photo": "USDA NAIP via USGS The National Map (public domain)",   (aerial.ts's credit for the map)
//     "roads":  [{ "coords": [[lon, lat], …], "through": true?, "name": "…"?, "kept": "osm"? }],
//     "points": [{ "type": "Restroom" | "Water", "at": [lon, lat] }],
//     "sites":  [{ "name": "A09", "at": [lon, lat] }]?,
//     "replace": true?, "note": "…",
//     "sitesFrom": "…"?,   (the agency's own campground map the moved sites' numbers were read from)
//     "agreesWith": "…"? }  (the agency's own campground map the roads and sites were checked against)
//
// Coordinates are degrees (WGS84), so a trace survives a rebuild that moves the frame. The photo
// is public domain; tracing from it is our own work, with nothing to license.
//
// A traced road adds to the source's roads: it is a campground road (drawn thin) unless it says
// "through": true. With "replace": true the trace replaces the source's roads entirely, for a map
// whose roads a source has but draws in the wrong places (Lost Creek's are up to 20 m off the
// visible dirt roads); the person then traces every road the map should show, through roads too.
//
// A traced site moves one of the listing's sites (by its name) to where the photo shows it: a
// cabin whose pin sits on the lake 60 m from the cabin, or a stray point kilometres from its loop.
// The build moves it before framing the map, keeps where the listing had it (`movedFrom`), and
// the check sends the map to a person, as for any trace.
//
// `sitesFrom` names the agency's own published campground map (title, agency, URL, date read) when
// the moved sites were placed by their numbers on it and checked over the photo or lidar (owner,
// 2026-12-08: park maps allowed). The credits then say so and call those positions approximate.
//
// `agreesWith` names the agency's own published campground map (title, agency, URL, date read) that
// the map's roads and sites were compared with and agree with: same lanes and loops, every site on
// the lane the agency map puts it on, in the same order (owner, 2026-12-08: under canopy that may
// make a map usable, labelled approximate and credited). The credits then name that map.
//
// `frameGrow` ({ "north"?, "south"?, "east"?, "west"? }, metres, each up to FRAME_GROW_MAX_M) widens
// the map's frame on those sides past what its sites give it, for a lane or loop the photo shows
// beyond the outermost site (Santiam Flats needs ~200 m east; round 51c). Both builders honour it
// (geo.mjs makeGeo's `grow`); the traced roads are then checked against the widened frame.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const TRACE_VERSION = 1;
export const POINT_TYPES = ["Restroom", "Water"];
/** The road sources a replace trace may keep a line from as drawn (`kept` on a road; build.mjs SRC keys). */
export const KEPT_SOURCES = ["osm", "nps", "usfs", "tiger"];
export const TRACES = join(import.meta.dirname, "traces");
/** The sides `frameGrow` may widen, and the most it may add to one (a lane, not another campground). */
export const GROW_SIDES = ["north", "south", "east", "west"];
export const FRAME_GROW_MAX_M = 1000;

/** How far past the map's frame a traced point may sit, as a share of the frame's size: a lane
    may run a little off the edge to meet the road it joins, but not to another campground. */
const SLACK = 0.25;

const isPair = (c) => Array.isArray(c) && c.length === 2 && c.every((v) => typeof v === "number" && Number.isFinite(v));

/**
 * Every problem with a trace file, in words; empty when it's fine. `bbox` is the map's frame in
 * degrees [west, south, east, north].
 */
export function traceProblems(trace, mapKey, bbox) {
  const out = [];
  if (!trace || typeof trace !== "object") return ["not a trace file"];
  if (trace.version !== TRACE_VERSION) out.push(`version must be ${TRACE_VERSION}`);
  if (trace.map !== mapKey) out.push(`it is for ${JSON.stringify(trace.map)}, not ${mapKey}`);
  if (!Array.isArray(trace.roads)) out.push("roads must be a list");
  if (!Array.isArray(trace.points)) out.push("points must be a list");
  if (trace.replace !== undefined && typeof trace.replace !== "boolean") out.push("replace must be true or false");
  if (trace.sites !== undefined && !Array.isArray(trace.sites)) out.push("sites must be a list");
  if (out.length) return out;
  // With no bbox (read before the map is framed, to move its sites) nothing is checked for place.
  const [w, s, e, n] = bbox ?? [-180, -90, 180, 90];
  const dx = (e - w) * SLACK, dy = (n - s) * SLACK;
  const near = ([lon, lat]) => lon >= w - dx && lon <= e + dx && lat >= s - dy && lat <= n + dy;
  trace.roads.forEach((r, i) => {
    if (!Array.isArray(r?.coords) || r.coords.length < 2) out.push(`road ${i + 1} needs at least two points`);
    else if (!r.coords.every(isPair)) out.push(`road ${i + 1} has a point that isn't [lon, lat]`);
    else if (!r.coords.every(near)) out.push(`road ${i + 1} runs far outside the map`);
    if (r?.through !== undefined && typeof r.through !== "boolean") out.push(`road ${i + 1}: through must be true or false`);
    if (r?.name !== undefined && (typeof r.name !== "string" || r.name.length > 80)) out.push(`road ${i + 1}: name must be text, up to 80 characters`);
    // A road a replace trace kept as its source drew it (not traced): the credits then name that source too.
    if (r?.kept !== undefined && !KEPT_SOURCES.includes(r.kept)) out.push(`road ${i + 1}: kept must be one of ${KEPT_SOURCES.join(", ")}`);
  });
  trace.points.forEach((p, i) => {
    if (!POINT_TYPES.includes(p?.type)) out.push(`point ${i + 1} must be one of ${POINT_TYPES.join(", ")}`);
    if (!isPair(p?.at)) out.push(`point ${i + 1} isn't at [lon, lat]`);
    else if (!near(p.at)) out.push(`point ${i + 1} is far outside the map`);
  });
  const seen = new Set();
  (trace.sites ?? []).forEach((m, i) => {
    if (typeof m?.name !== "string" || !m.name.trim() || m.name.length > 80) out.push(`site ${i + 1} needs the listing's name for it`);
    else if (seen.has(m.name)) out.push(`site ${m.name} is moved twice`);
    else seen.add(m.name);
    if (!isPair(m?.at)) out.push(`site ${i + 1} isn't at [lon, lat]`);
    else if (!near(m.at)) out.push(`site ${i + 1} is far outside the map`);
  });
  if (trace.sitesFrom !== undefined) {
    if (typeof trace.sitesFrom !== "string" || !trace.sitesFrom.trim() || trace.sitesFrom.length > 300) out.push("sitesFrom must name the map the numbers came from, in up to 300 characters");
    else if (!trace.sites?.length) out.push("sitesFrom needs sites placed from that map");
  }
  if (trace.agreesWith !== undefined && (typeof trace.agreesWith !== "string" || !trace.agreesWith.trim() || trace.agreesWith.length > 300))
    out.push("agreesWith must name the agency map the roads and sites were checked against, in up to 300 characters");
  if (trace.replace === true && !trace.roads.length) out.push("a trace that replaces the roads needs at least one road");
  if (trace.frameGrow !== undefined) {
    const g = trace.frameGrow;
    if (!g || typeof g !== "object" || Array.isArray(g) || !Object.keys(g).length) out.push(`frameGrow must be { ${GROW_SIDES.join("?, ")}? } in metres`);
    else for (const [k, v] of Object.entries(g)) {
      if (!GROW_SIDES.includes(k)) out.push(`frameGrow: ${JSON.stringify(k)} isn't a side (${GROW_SIDES.join(", ")})`);
      else if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > FRAME_GROW_MAX_M) out.push(`frameGrow.${k} must be metres, more than 0 and at most ${FRAME_GROW_MAX_M}`);
    }
  }
  return out;
}

/**
 * The listing's sites with a trace's moves applied: each moved site gets the traced position and
 * keeps where the listing had it (`movedFrom`, [lon, lat], null when it had none). Throws when a
 * move names a site the listing doesn't have: a move that silently fails to apply is a pin that
 * silently stays on the lake.
 */
export function applySiteMoves(sites, moves = []) {
  const byName = new Map(moves.map((m) => [m.name.trim(), m.at]));
  for (const name of byName.keys()) {
    const n = sites.filter((s) => s.name === name).length;
    if (!n) throw new Error(`the trace moves site ${JSON.stringify(name)}, which the listing doesn't have`);
    if (n > 1) throw new Error(`the trace moves site ${JSON.stringify(name)}, but the listing has ${n} sites by that name`);
  }
  return sites.map((s) => {
    const to = byName.get(s.name);
    return to ? { ...s, lon: to[0], lat: to[1], movedFrom: s.lat && s.lon ? [s.lon, s.lat] : null } : s;
  });
}

/** The trace for a map, or null when nobody has traced it. Throws on a broken file: a trace that
    silently fails to apply is a map that silently keeps its gap. */
export function readTrace(mapKey, bbox, dir = TRACES) {
  const file = join(dir, `${mapKey}.json`);
  if (!existsSync(file)) return null;
  const trace = JSON.parse(readFileSync(file, "utf8"));
  const problems = traceProblems(trace, mapKey, bbox);
  if (problems.length) throw new Error(`${file}: ${problems.join("; ")}`);
  return trace;
}

/** A trace's credit after another run over it: the earlier credit kept whole, this tracer added once
    (a second run by the same tracer once dropped the first tracer's name; fix-12, 2026-10-09). */
export const creditWith = (earlier, by) => (!earlier ? by : earlier.split("; ").includes(by) ? earlier : `${earlier}; ${by}`);
