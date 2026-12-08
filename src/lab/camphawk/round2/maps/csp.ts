// ReserveCalifornia's waves in the review queue: maps drawn from California State Parks' campsite
// points (studio/campground-maps/build-csp.mjs). Listed in csp/waves.json (written by the build),
// their manifests fetched from /private/camphawk/maps/waves/csp-NN.json, their first looks over
// the aerial photo in csp/first-look-NN.json. Numbered from CSP_BASE so they never share a number
// with a Recreation.gov wave: ReserveCalifornia wave 1 is 1001.
import index from "./csp/waves.json" with { type: "json" };
import look01 from "./csp/first-look-01.json" with { type: "json" };
import look02 from "./csp/first-look-02.json" with { type: "json" };
import look03 from "./csp/first-look-03.json" with { type: "json" };
import look04 from "./csp/first-look-04.json" with { type: "json" };
import type { Looks, WaveInfo } from "./waves";

export const CSP_BASE = 1000;
export const isCspWave = (n: number) => n > CSP_BASE;
export const cspWaveLabel = (n: number) => `ReserveCalifornia ${n - CSP_BASE}`;
export const cspManifestPath = (n: number) => `/private/camphawk/maps/waves/csp-${String(n - CSP_BASE).padStart(2, "0")}.json`;
/** RC wave n's rows, renumbered past CSP_BASE. */
export const CSP_WAVES: WaveInfo[] = (index.waves as WaveInfo[]).map((w) => ({ ...w, wave: CSP_BASE + w.wave })).sort((a, b) => a.wave - b.wave);
export type CspLookFile = Looks & { version: 1; wave: number };
export const CSP_LOOK_FILES: CspLookFile[] = [look01 as CspLookFile, look02 as CspLookFile, look03 as CspLookFile, look04 as CspLookFile];
/** The first look for a (renumbered) RC wave. */
export const cspLooks = (n: number): Looks | null => {
  const f = CSP_LOOK_FILES.find((x) => CSP_BASE + x.wave === n);
  return f ? { by: f.by, on: f.on, looks: f.looks } : null;
};
/** Where a map's JSON is served: RC maps are csp-<key>, Recreation.gov maps ridb-<facility id>. */
export const mapPath = (id: string) => `/private/camphawk/maps/${id.startsWith("csp-") ? id : `ridb-${id}`}.json`;
export const mapKeyOf = (id: string) => (id.startsWith("csp-") ? id : `ridb-${id}`);
