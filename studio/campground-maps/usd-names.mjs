// Loop-aware site names for the state-park maps (owner, 2026-12-08: approved). Where one map sells
// the same number on two loops (Bahia Honda's 001 in the cabins and in Buttonwood), each of those
// sites is named "<loop> <number>" ("BTWC 001"); a number sold once keeps its plain name. Pure, tested
// (scripts/campground-maps-usd-names.test.mts).

/** A portal facility's name as a loop label: "Loop BTWC" → "BTWC", "Fox Den - No Alcohol" → "Fox Den",
 * "Twisted Oak Campground" → "Twisted Oak". */
export function loopLabel(name) {
  return String(name ?? "")
    .replace(/\s+-\s+no alcohol\s*$/i, "")
    .replace(/^(loop|area)\s+/i, "")
    .replace(/\s+campground$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Display names for a map's units: Map unit id → name. `units` are [{ id, code }], `loopOf` a Map
 * unit id → loop label. A number two loops share is prefixed with each unit's loop; if two units
 * of one loop share a number too, the name stays repeated (the portal's own clash, reported).
 */
export function loopAwareNames(units, loopOf) {
  const loopsByCode = new Map();
  for (const u of units) {
    if (!loopsByCode.has(u.code)) loopsByCode.set(u.code, new Set());
    loopsByCode.get(u.code).add(loopOf.get(u.id) ?? "");
  }
  return new Map(units.map((u) => {
    const loops = loopsByCode.get(u.code);
    const loop = loopOf.get(u.id) ?? "";
    return [u.id, loops.size > 1 && loop ? `${loop} ${u.code}` : u.code];
  }));
}
