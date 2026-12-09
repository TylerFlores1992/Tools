// What the ReserveCalifornia builders read, shared by build-csp.mjs and csp-specs.mjs:
//   - ReserveCalifornia's own public lists (RDR, the API its booking site reads): the parks
//     (`fd/places`), the bookable areas (`fd/facilities`) and each area's units (`search/grid`).
//     Facts only: which unit numbers are sold and in which area. Read gently (one request at a
//     time, a pause between uncached ones) and cached in .cache/.
//   - California State Parks' campsite points (`CampsiteSpur`, their ArcGIS account), and its
//     public recreational roads layer (`RecreationalRoutes`, the OuterSpatial roads).
// Sources, URLs and dates: docs/design/campground-maps.md, "ReserveCalifornia: the first wave".
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { getText } from "./geo.mjs";

export const CSP_ARCGIS = "https://services2.arcgis.com/AhxrK3F6WM8ECvDi/arcgis/rest/services";
export const CSP_SITES = `${CSP_ARCGIS}/InternalCampsiteSpur/FeatureServer/0`;
export const CSP_ROADS = `${CSP_ARCGIS}/ParkRoutes_OuterSpatial/FeatureServer/0`;
export const RDR = "https://california-rdr.prod.cali.rd12.recreation-management.tylerapp.com/rdr";
/** The credit State Parks' GIS terms ask for ("must be attributed to CSP"; DPR "is also known as
    California State Parks (CSP)"): https://www.parks.ca.gov/?page_id=29682, read 2026-12-08. */
export const CSP_CREDIT = "California State Parks";

// RC's firewall answers a bare Node fetch with an HTML page; these are the browser-style headers
// CampHawk's own RDR client sends (campsite-finder src/lib/sources/reservecalifornia/providers.ts).
// Run with NODE_USE_ENV_PROXY=1 in a session container, or Node bypasses the proxy and is refused.
export const RDR_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
};

const CACHE = new URL("./.cache/", import.meta.url);
const cached = (url, body) => existsSync(new URL(createHash("sha1").update(url + (body ?? "")).digest("hex") + ".txt", CACHE));
/** RDR, gently: a pause before any request that isn't already cached. */
async function rdr(path, body) {
  const url = `${RDR}/${path}`;
  if (!cached(url, body)) await new Promise((r) => setTimeout(r, 1200));
  const text = await getText(url, RDR_HEADERS, body);
  if (!/^\s*[[{]/.test(text)) throw new Error(`RC ${path} answered without JSON`);
  return JSON.parse(text);
}

/** RC's parks and bookable areas. */
export const rcPlaces = () => rdr("fd/places");
export const rcFacilities = () => rdr("fd/facilities");

/** One day a month ahead, fixed per month, so a month's grid reads share a cache. */
const gridDay = () => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() + 1, 1); return d.toISOString().slice(0, 10); };
/**
 * An RC area's units: [{ name: "Campsite #1", code: "1", category }], plus the area's own point
 * and map picture name (both RC's). Unit pixel positions (MapInfo) are kept apart in `pixels`, for
 * the georeferencing trial only (csp-georef.mjs).
 */
export async function rcArea(facilityId) {
  const day = gridDay();
  const body = JSON.stringify({ FacilityId: facilityId, StartDate: day, EndDate: day, MinDate: day, MaxDate: day, IsADA: false, MinVehicleLength: 0, UnitCategoryId: 0, UnitTypeId: 0, UnitTypesGroupIds: [], SleepingUnitId: 0, InSeasonOnly: false, WebOnly: true, UnitSort: "orderby" });
  const grid = await rdr("search/grid", body);
  const F = grid?.Facility ?? {};
  const list = Object.values(F.Units ?? {});
  return {
    id: facilityId,
    name: F.Name ?? "",
    at: F.Latitude && F.Longitude ? [F.Longitude, F.Latitude] : null,
    image: F.FacilityImage ?? "",
    units: list.map((u) => ({ name: String(u.Name), code: String(u.Name).split("#").pop().trim(), category: u.UnitCategoryId })),
    pixels: list.map((u) => ({ code: String(u.Name).split("#").pop().trim(), x: u.MapInfo?.ImageCoordinateX, y: u.MapInfo?.ImageCoordinateY, w: u.MapInfo?.ImageWidth, h: u.MapInfo?.ImageHeight })),
  };
}

/** Every State Parks campsite point, as GeoJSON features (paged: the service returns 2,000 at a time). */
export async function cspAllSites() {
  const out = [];
  for (let offset = 0; ; offset += 2000) {
    const q = new URLSearchParams({ where: "1=1", outFields: "OBJECTID,UNIT_NBR,SITE_NBR,SITE_TYPE,PARKING_LENGTH_FT,PARKING_WIDTH_FT,CampgroundName,last_edited_date", outSR: "4326", f: "geojson", orderByFields: "OBJECTID", resultOffset: String(offset), resultRecordCount: "2000" });
    const j = JSON.parse(await getText(`${CSP_SITES}/query?${q}`));
    if (!Array.isArray(j.features)) throw new Error(`State Parks campsites: ${JSON.stringify(j.error ?? j).slice(0, 200)}`);
    out.push(...j.features.filter((f) => f.geometry));
    if (j.features.length < 2000) return out;
  }
}

/** State Parks' road classes drawn as roads (RecreationalRoutes' ROUTECLASS / ROUTECAT): the paved
    and service roads; fire roads, primitive roads, old roadbeds and unbuilt routes are left out. */
export const CSP_ROAD_CATS = new Set(["Service Rd", "Day Use Rd", "Campgrnd Rd", "Parking Lot Rd", "Minor Road", "Secondary Connector Road"]);
export const cspRoadWhere = "ROUTECLASS IN ('State Park Road','Local Road')";
export const isCspRoad = (p) => CSP_ROAD_CATS.has(String(p.ROUTECAT ?? "").trim());
