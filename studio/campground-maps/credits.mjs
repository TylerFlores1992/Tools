// What a camper sees as a map's credit line (owner, 2026-12-08: "Remove credits on all maps. They
// don't need them."). The builders still write the full source text, as `provenance` (for review
// and traceability; never shown), and `credits` keeps only what a license makes a condition of
// using the data, pending the owner's answer on those too:
//   - OpenStreetMap is ODbL: a map that uses any OSM layer says "© OpenStreetMap contributors".
//   - RIDB (Recreation.gov) is CC BY 4.0: a map whose site points come from it says so.
//   - California State Parks' GIS terms ask that its data be "attributed to CSP" (owner, 2026-12-09:
//     "Yes to all"): a map that uses its data (every csp-* map: its sites, or a site layout read
//     off its campground map) says "Data: California State Parks".
// To drop either line later, empty its constant here (one place), rerun the builders or
// no-credits.mjs over the maps, and update scripts/campground-maps-credits.test.mts.

/** ODbL's attribution, for a map that uses any OpenStreetMap layer. */
export const OSM_LINE = "© OpenStreetMap contributors";
/** CC BY 4.0's attribution, for a map whose site points come from RIDB. */
export const RIDB_LINE = "Sites: Recreation.gov (CC BY 4.0)";
/** State Parks' GIS terms ("attributed to CSP"), for a map that uses its data. */
export const CSP_LINE = "Data: California State Parks";

/** Whether the full text (or the map's own `sources.osm`) says an OpenStreetMap layer was used. */
export const usesOsm = (full, osm = false) => Boolean(osm) || /OpenStreetMap/.test(full ?? "");
/** Whether the full text says the site points came from RIDB (build.mjs's first sentence). */
export const usesRidbSites = (full) => /Sites: Recreation\.gov \(RIDB, CC BY 4\.0\)/.test(full ?? "");
/** Whether the full text names California State Parks as a source (build-csp.mjs: "Sites: California
 * State Parks", or positions "read off California State Parks' … map"). No other builder names it. */
export const usesCspData = (full) => /California State Parks/.test(full ?? "");

/**
 * The credit line shown on a map, from the full text the builders write: only the kept license
 * lines, or "" when none applies (the caller then leaves `credits` out).
 * @param {string} full the full credit text (now `provenance`)
 * @param {{ osm?: boolean }} [opts] the map's `sources.osm`, if known
 */
export function shownCredits(full, opts = {}) {
  const lines = [usesRidbSites(full) && RIDB_LINE, usesCspData(full) && CSP_LINE, usesOsm(full, opts.osm) && OSM_LINE].filter(Boolean);
  return lines.length ? `${lines.join(". ")}.` : "";
}

/** `{ credits?, provenance }` for a map object, from its full text: spread it where `credits` was. */
export function creditFields(full, opts = {}) {
  const shown = shownCredits(full, opts);
  return { ...(shown ? { credits: shown } : {}), provenance: full };
}
