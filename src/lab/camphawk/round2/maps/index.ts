// Campground site maps CampHawk draws itself, from public data (studio/campground-maps/).
// One JSON per campground, built by `node studio/campground-maps/build.mjs`. Coordinates are
// metres on a local north-up plane; `frame` is the box the map shows.
import upperPines from "./ridb-232447.json" with { type: "json" };
import type { TraceFile } from "./trace";
import type { FirstComeFacts } from "./first-come";

import type { Split } from "./areas";
export type MapSite = {
  name: string;
  /** RIDB's campsite type, upper case ("STANDARD NONELECTRIC"). */
  type: string;
  /** Null when the provider publishes no point for this site. */
  at: [number, number] | null;
  /** Where the provider put it, when a person moved it to what the aerial photo shows (a trace's
      `sites`, studio/campground-maps/trace.mjs). Null when the provider had no point. */
  movedFrom?: [number, number] | null;
  /** Left off the map: Recreation.gov's point for it is this far (m) from every other site's, a bad
      point (studio/campground-maps/build.mjs withoutStrays). `at` is null. */
  strayM?: number;
  /** Unit vector pointing away from the nearest campground road: where the number goes. */
  out?: [number, number];
  accessible: boolean;
  /** The loop it's on, where the source says (State Parks via RC's own area names). */
  loop?: string;
  /** Parking spur size, where State Parks records it. Not a vehicle limit. */
  spurFt?: number;
  spurWidthFt?: number;
  maxVehicleFt?: number;
  maxPeople?: number;
  backIn?: boolean;
  shade?: boolean;
};
/** A road on the map. `traced`: a person traced it from the aerial photo (no source had it). */
export type MapRoad = { name: string; cls: string; oneWay: string; traced?: boolean; d: string };
/** A restroom, water tap and the like. `traced`: placed by a person from the aerial photo. */
export type MapPoi = { name: string; type: string; at: [number, number]; traced?: boolean };
export type RoadSourceKey = "nps" | "csp" | "osm" | "usfs" | "tiger" | "none";
export type SiteMapData = {
  facilityId: string;
  source: { ridbExport: string; built: string };
  /** What a camper sees as credit: only the license lines (OSM ODbL, RIDB CC BY 4.0), or none
      (owner, 2026-12-08; studio/campground-maps/credits.mjs). */
  credits?: string;
  /** The full source text, for review and traceability; never shown. */
  provenance?: string;
  /** What the build left off on purpose, for a person to check. */
  review?: { duplicateNumbers: string[]; notInStateParksData: string[]; notDrawnKinds?: string[] };
  frame: { x: number; y: number; w: number; h: number };
  /** The frame in degrees [west, south, east, north] (maps built since 2026-10-07). */
  bbox?: [number, number, number, number];
  name?: string;
  /** Which source drew each layer (maps built since 2026-10-07). */
  sources?: {
    roads: RoadSourceKey;
    /** Why that road source (studio/campground-maps/roads.mjs), and how each source's roads fit. */
    roadPick?: { why: string; fits: Partial<Record<Exclude<RoadSourceKey, "none">, { medianM: number; p90M: number } | null>> };
    water: string;
    osm: boolean;
    /** Where the OpenStreetMap layers were read: a regional extract (its date) or the live API (studio/campground-maps/osm.mjs). */
    osmFrom?: { from: string; regions?: string[]; asOf?: string | null; on?: string };
    traced?: { roads: number; points: number; replace?: boolean; by?: string; on?: string; note?: string };
  };
  /** The trace built into this map (studio/campground-maps/traces/), for the tracing tool to edit. */
  trace?: TraceFile;
  /** What the automatic checks compared against (OpenStreetMap's outline and numbered pitches). */
  evidence?: { outline: string; /** OpenStreetMap's name for each ring of `outline`, in order ("" when it has none). */ outlineNames?: string[]; pitches: { ref: string; at: [number, number] }[] };
  labels: { text: string; kind: "road" | "trail" | "water"; at: [number, number]; angle: number }[];
  roads: MapRoad[];
  /** Only when a trace replaces the roads: the source's roads it replaced (the tracing tool shows them). */
  sourceRoads?: MapRoad[];
  trails: { name: string; d: string }[];
  lots: { d: string }[];
  water: { fcode: number; d: string }[];
  buildings: { name: string; type: string; d: string }[];
  pois: MapPoi[];
  sites: MapSite[];
  /** Several places under one listing: its areas, or "dispersed" (studio/campground-maps/build.mjs
      viewOf). Absent for one campground, one unit, or a map built before areas. Who called it split,
      when a person did. */
  split?: Exclude<Split, { kind: "one" }> & { by?: string; on?: string };
  /** A first-come campground booked as one "Standard" site: what RIDB says about it
      (studio/campground-maps/first-come.mjs). Maps built since 2026-10-08. */
  firstCome?: FirstComeFacts;
};

/** Lab campground id → its drawn map. A campground missing here has no map yet. */
const MAPS: Record<string, SiteMapData> = {
  // A JSON import widens tuples to number[] and unions to string, so TypeScript can't compare the
  // full build (bbox, labels) with the map type; the build writes this shape (studio/campground-maps/build.mjs).
  "upper-pines": upperPines as unknown as SiteMapData,
};

export const mapFor = (campgroundId: string): SiteMapData | null => MAPS[campgroundId] ?? null;

/** Lab campground id → its ReserveCalifornia map, built from California State Parks' campsite points
    (studio/campground-maps/build-csp.mjs; the owner allowed State Parks' data on 2026-12-08). Served
    from public/private/camphawk/maps/ to a signed-in lab visitor, so it is fetched, not bundled. */
export const FETCHED_MAPS: Record<string, string> = {
  "jedediah-smith": "/private/camphawk/maps/csp-jedediah-smith.json",
};

/** "STANDARD NONELECTRIC" → "standard nonelectric"; RV stays an initialism. Reads after a comma. */
export const siteTypeLabel = (type: string) => type.toLowerCase().replace(/\brv\b/g, "RV");

/** Where on the map, as a percentage of the frame (for HTML overlays on the SVG). */
export function pct(map: SiteMapData, [x, y]: [number, number]): { left: string; top: string } {
  const f = map.frame;
  return { left: `${(((x - f.x) / f.w) * 100).toFixed(2)}%`, top: `${(((y - f.y) / f.h) * 100).toFixed(2)}%` };
}

export const restrooms = (map: SiteMapData) => map.pois.filter((p) => p.type === "Restroom");

/** Straight-line distance to the nearest restroom, in feet rounded to 10 (never a walking route). */
export function nearestRestroomFt(map: SiteMapData, site: MapSite): number | null {
  if (!site.at) return null;
  const [sx, sy] = site.at;
  let best = Infinity;
  for (const r of restrooms(map)) best = Math.min(best, Math.hypot(r.at[0] - sx, r.at[1] - sy));
  return Number.isFinite(best) ? Math.round((best * 3.28084) / 10) * 10 : null;
}

/** A scale bar that is a round number of feet and about a fifth of the visible width (the whole
    frame, or a zoomed part of it: `zoom` is drawn width over visible width). */
export function scaleBar(map: SiteMapData, zoom = 1): { ft: number; metres: number } {
  const target = (map.frame.w / zoom / 5) * 3.28084;
  const ft = [25, 50, 100, 200, 250, 300, 500, 1000, 2000].reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
  return { ft, metres: ft / 3.28084 };
}

/** Every tenth site gets a small number on the map, so any site can be found from its neighbours. */
export const isWaymark = (name: string) => /^\d+$/.test(name) && Number(name) % 10 === 0;
