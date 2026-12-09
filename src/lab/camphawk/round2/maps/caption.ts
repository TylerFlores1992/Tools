// The line under every site map (owner, 2026-12-09: "Yes to all"): any kept license lines (the map's
// `credits`: OSM, RIDB, California State Parks; studio/campground-maps/credits.mjs), then the caveat.
// The caveat is a warning, not a credit: the builders keep it in `provenance` only, so the map shows
// it itself, on every map, whether or not `credits` is there. camphawk.app must do the same at the
// export (docs/design/camphawk-handoff.md, M0).

/** What a camper is told about where the dots are. */
export const POSITIONS_CAVEAT = "Positions are approximate. Check the booking site before you go.";

/** The caption under a map: its kept license lines, if any, then `caveat`. */
export function mapCaption(credits: string | undefined, caveat: string = POSITIONS_CAVEAT): string {
  const kept = credits?.trim();
  return kept ? `${kept} ${caveat}` : caveat;
}
