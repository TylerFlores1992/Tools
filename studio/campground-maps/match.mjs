// Matching ReserveCalifornia's bookable units to California State Parks' campsite points.
// Pure, so it's tested (scripts/campground-maps-match.test.mts).

/** "007" → "7", "L006" → "L6": leading zeros go, after a letter prefix too. */
const norm = (s) => String(s ?? "").trim().toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, "$1");
// A roofed unit (cabin, cottage, yurt) is never a campsite: Crystal Cove's beach cottages share
// numbers with Moro's campsites, and matched them until cottages counted as cabins (2026-12-08).
/** Units not drawn: hike-in and boat-in sites sit away from the roads; hike-and-bike sites are a
    shared area (Carpinteria's "HB12" reached Anacapa's point "12" by the prefix rule, 2026-12-08). */
export const NOT_DRAWN = /hike.?in|boat.?in|hike.{0,3}(and|&|\/).{0,3}bike/i;
const isCabin = (t) => /cabin|cottage|yurt/i.test(t ?? "");

/**
 * units: [{ name: "Cabin (6 People) #J24", code: "J24", loop }]
 * points: State Parks GeoJSON features (properties.SITE_NBR, SITE_TYPE, CampgroundName).
 * Returns the units drawn (with their point), and what was left off and why:
 * - a unit with no point, or with two (State Parks recorded the number twice): never guessed,
 *   because a wrong site is worse than a missing one;
 * - hike-in and boat-in units: they sit away from the campground's roads;
 * - units that would share one point with another unit (`shared`): one of them is wrong.
 * Kinds must agree: RC's cabin "J24" is State Parks' cabin "24", never campsite 24. Points in a
 * separate hike-and-bike area are not the campground's sites (both have an "A" at Jedediah Smith).
 */
export function matchUnits(units, points, { prefix = true } = {}) {
  const matched = [], notFound = [], dupes = [], skipped = [];
  for (const u of units) {
    if (NOT_DRAWN.test(u.name)) { skipped.push(u.name); continue; }
    const cabin = isCabin(u.name);
    const key = cabin ? norm(String(u.code).replace(/^[A-Z]+/i, "")) : norm(u.code);
    const ours = (f) => isCabin(f.properties.SITE_TYPE) === cabin && !/hike|bike/i.test(f.properties.CampgroundName ?? "");
    let cands = points.filter((f) => norm(f.properties.SITE_NBR) === key && ours(f));
    // RC often prefixes a campground letter State Parks doesn't (Leo Carrillo's "L006" is State
    // Parks' "6", Carpinteria's "R301" is "301"). Checked across all 341 RC areas against RC's own
    // layout, privately: the prefix matches agree as closely as exact ones (median 15 m vs 14 m).
    // Only when nothing matches exactly, and only onto a plain-number State Parks site (norm()
    // equal to bare digits implies one). Cabins already had their prefix stripped above.
    // `prefix: false` turns it off, for an area placed by distance alone (csp-specs.mjs).
    const m = prefix && !cands.length && String(u.code).match(/^[A-Z]{1,2}0*(\d+)$/i);
    if (m) cands = points.filter((f) => norm(f.properties.SITE_NBR) === m[1] && ours(f));
    if (cands.length === 1) matched.push({ unit: u, f: cands[0] });
    else (cands.length ? dupes : notFound).push(u.name);
  }
  // One point is one site. Two RC units on one point (San Onofre's Bluff Camp "B002" and San Mateo's
  // "SM02" both reach State Parks' plain "2" by the prefix rule) means at least one is wrong, and
  // nothing says which: both are left off and listed (2026-12-08, wave 1 found 4 maps like this).
  const claims = new Map();
  for (const x of matched) claims.set(x.f, (claims.get(x.f) ?? 0) + 1);
  const shared = matched.filter((x) => claims.get(x.f) > 1).map((x) => x.unit.name);
  return { matched: matched.filter((x) => claims.get(x.f) === 1), notFound, dupes, skipped, shared };
}

/** "Tent, Non-elect, std" → "TENT NONELECTRIC" (the shape the lab's type label reads). */
export const typeOf = (t) => String(t ?? "").replace(/non-?elect\w*/i, "nonelectric").replace(/\belect\w*/i, "electric").replace(/,?\s*std\b/i, "").replace(/,/g, "").replace(/\s+/g, " ").trim().toUpperCase();
