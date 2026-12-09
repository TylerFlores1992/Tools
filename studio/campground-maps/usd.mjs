// The seven UseDirect state-park portals CampHawk auto-carts (FL, AZ, IL, MO, NV, VA, WY): their
// read-only facility lists and unit lists, the same endpoints CampHawk's availability check reads
// (campsite-finder src/lib/sources/reservecalifornia/providers.ts, client.ts). Answers are cached in
// .cache/ (geo.mjs getText), so a rebuild asks each portal nothing.
//
// What each unit carries (measured 2026-12-08, usd-1 pilot): FL, IL, MO, NV and WY give every
// unit its own latitude and longitude (MapInfo.Latitude/Longitude); AZ gives 0.0 like
// ReserveCalifornia, with a pixel position on the portal's campground picture instead
// (MapInfo.ImageCoordinateX/Y on Facility.FacilityImageVBT); VA's unit list answered 403 to this
// container (its facility list answered).
//
// Run with NODE_USE_ENV_PROXY=1 in a session container.
import { getText } from "./geo.mjs";

export const PORTALS = {
  FL: { name: "Florida State Parks", site: "reserve.floridastateparks.org", rdr: "https://floridardr.usedirect.com/Floridardr/rdr" },
  AZ: { name: "Arizona State Parks", site: "azstateparks.com", rdr: "https://azrdr.usedirect.com/azrdr/rdr" },
  IL: { name: "Illinois Department of Natural Resources", site: "recreation.exploremoreil.com", rdr: "https://il-rdr.recreation-management.tylerapp.com/IllinoisRDR/rdr" },
  MO: { name: "Missouri State Parks", site: "icampmo1.usedirect.com", rdr: "https://msprdr.usedirect.com/MSPRDR/rdr" },
  NV: { name: "Nevada State Parks", site: "reservenevada.com", rdr: "https://nevadardr.usedirect.com/nevadardr/rdr" },
  VA: { name: "Virginia State Parks", site: "reservevaparks.com", rdr: "https://prod-va-rdr.recreation-management.tylerapp.com/virginiardr/rdr" },
  WY: { name: "Wyoming State Parks", site: "reserve.wyoming.gov", rdr: "https://wyordr.usedirect.com/wyomingrdr/rdr" },
};

// The same plain browser headers build-csp.mjs sends to ReserveCalifornia's RDR.
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
};

const portal = (st) => PORTALS[st] ?? (() => { throw new Error(`no UseDirect portal for ${st}`); })();

export const places = async (st) => JSON.parse(await getText(`${portal(st).rdr}/fd/places`, HEADERS));
export const facilities = async (st) => JSON.parse(await getText(`${portal(st).rdr}/fd/facilities`, HEADERS));

/** A facility's units (every unit, in season or not), from the portal's grid for one night. */
export async function units(st, facilityId, night) {
  const body = JSON.stringify({ FacilityId: Number(facilityId), StartDate: night, EndDate: night, MinDate: night, MaxDate: night, IsADA: false, MinVehicleLength: 0, UnitCategoryId: 0, UnitTypeId: 0, UnitTypesGroupIds: [], SleepingUnitId: 0, InSeasonOnly: false, WebOnly: true, UnitSort: "orderby" });
  const grid = JSON.parse(await getText(`${portal(st).rdr}/search/grid`, HEADERS, body));
  const fac = grid?.Facility;
  if (!fac) throw new Error(`${st} facility ${facilityId}: the grid answered without a facility`);
  return {
    facility: { id: fac.FacilityId, name: fac.Name, image: fac.FacilityImageVBT ?? null, at: [fac.Longitude, fac.Latitude] },
    units: Object.values(fac.Units ?? {}).map((u) => ({
      id: u.UnitId,
      name: String(u.Name ?? "").trim(),
      code: String(u.ShortName ?? String(u.Name).split("#").pop()).trim(),
      type: String(u.Name ?? "").split("#")[0].trim(),
      ada: Boolean(u.IsAda),
      vehicleFt: Number(u.VehicleLength) > 0 ? Number(u.VehicleLength) : undefined,
      at: [Number(u.MapInfo?.Longitude) || 0, Number(u.MapInfo?.Latitude) || 0],
      px: [Number(u.MapInfo?.ImageCoordinateX) || 0, Number(u.MapInfo?.ImageCoordinateY) || 0],
    })),
  };
}

/**
 * The units whose coordinates are their own position. Left unplaced: 0.0 (Arizona's), a spot
 * several units share, and a unit sitting on the park's or the facility's own point (`refs`,
 * [lon, lat]) within about a metre: a default the portal stamped, not a measured site (Valley of
 * Fire's Atlatl Rock #01 carries the park's point exactly, 2026-12-08).
 * Pure, tested (scripts/campground-maps-usd.test.mts).
 */
export function placedUnits(list, refs = []) {
  const key = (u) => `${u.at[0].toFixed(6)},${u.at[1].toFixed(6)}`;
  const ok = list.filter((u) => u.at[0] && u.at[1]);
  const stacked = new Map();
  for (const u of ok) stacked.set(key(u), (stacked.get(key(u)) ?? 0) + 1);
  const onRef = (u) => refs.some((r) => r && Math.abs(r[0] - u.at[0]) < 1e-5 && Math.abs(r[1] - u.at[1]) < 1e-5);
  const own = ok.filter((u) => stacked.get(key(u)) === 1 && !onRef(u));
  return { placed: own, stackedOn: [...stacked.values()].filter((n) => n > 1).reduce((a, n) => a + n, 0), onRef: ok.filter((u) => stacked.get(key(u)) === 1 && onRef(u)).map((u) => u.code) };
}
