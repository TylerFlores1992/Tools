import assert from "node:assert/strict";
import test from "node:test";
import { cspSitesCredit } from "../studio/campground-maps/build-csp.mjs";

// The credits' first line for a ReserveCalifornia map (build-csp.mjs): whose sites, and how sure.
const parkMap = { sitesFrom: "fitted at 6 control points", sitesMap: "California State Parks' Gold Bluffs Beach Campground map" };

test("sites placed from the park's own map name that map and say approximate", () => {
  const c = cspSitesCredit(parkMap, 0, 24);
  assert.match(c, /read off California State Parks' Gold Bluffs Beach Campground map/);
  assert.match(c, /approximate/);
  assert.doesNotMatch(c, /Sites: California State Parks/, "no State Parks campsite point was used");
  assert.doesNotMatch(c, /ReserveCalifornia's campground map/);
});

test("a few sites from the park map on a State Parks map keep the State Parks credit", () => {
  const c = cspSitesCredit(parkMap, 30, 3);
  assert.match(c, /^Drawn by CampHawk\. Sites: California State Parks/);
  assert.match(c, /3 sites' positions read off California State Parks' Gold Bluffs Beach Campground map/);
});

test("sites from ReserveCalifornia's own picture are still credited as before", () => {
  assert.match(cspSitesCredit({ sitesFrom: "RC picture" }, 0, 10), /ReserveCalifornia's campground map and fitted/);
});

test("moved pins with no map say the photo shows them", () => {
  assert.match(cspSitesCredit({}, 20, 1), /one placed by CampHawk where aerial photos show it/);
  assert.equal(cspSitesCredit(null, 20, 0), "Drawn by CampHawk. Sites: California State Parks; site numbers and loops: ReserveCalifornia.");
});
