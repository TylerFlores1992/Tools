import assert from "node:assert/strict";
import test from "node:test";
import { placedUnits } from "../studio/campground-maps/usd.mjs";
import { handCredits, handUnits, ridbRowsOf, skippedUnit, usdCredits } from "../studio/campground-maps/build-usd.mjs";
import { loopAwareNames as loopNames } from "../studio/campground-maps/usd-names.mjs";
import { clusterAreas, loopName, mergeWhileFits } from "../studio/campground-maps/usd-plan.mjs";
/** The names in order, for units given as { code, loop }. */
const loopAwareNames = (list: { code: string; loop: string }[]) => {
  const units = list.map((u, i) => ({ id: i, code: u.code }));
  const names = loopNames(units, new Map(list.map((u, i) => [i, u.loop])));
  return units.map((u) => names.get(u.id));
};
import { fitReport, fitTransform } from "../studio/campground-maps/georef.mjs";

// Unit shapes as usd.mjs reads them from a UseDirect portal's grid (Missouri, Arizona, 2026-12-08).
const u = (id: number, code: string, at: [number, number]) => ({ id, code, name: `Campsite #${code}`, type: "Campsite", ada: false, at, px: [0, 0] });

test("units with their own coordinates are placed", () => {
  const r = placedUnits([u(1, "1", [-90.86, 37.561]), u(2, "2", [-90.861, 37.5612])]);
  assert.deepEqual(r.placed.map((x: { code: string }) => x.code), ["1", "2"]);
  assert.equal(r.stackedOn, 0);
});

test("Arizona's 0.0 coordinates place nothing", () => {
  assert.equal(placedUnits([u(1, "1", [0, 0]), u(2, "2", [0, 0])]).placed.length, 0);
});

test("a spot several units share is no unit's own position", () => {
  const r = placedUnits([u(1, "1", [-90.86, 37.561]), u(2, "2", [-90.86, 37.561]), u(3, "3", [-90.861, 37.5612]), u(4, "4", [-90.862, 37.5614])]);
  assert.deepEqual(r.placed.map((x: { code: string }) => x.code), ["3", "4"]);
  assert.equal(r.stackedOn, 2);
});

test("every unit on the park's one point places nothing", () => {
  assert.equal(placedUnits([u(1, "1", [-114.55, 36.41]), u(2, "2", [-114.55, 36.41]), u(3, "3", [-114.55, 36.41])]).placed.length, 0);
});

test("a unit on the park's own point is a stamped default, left unplaced", () => {
  const park: [number, number] = [-114.5520867, 36.41851542];
  const r = placedUnits([u(1, "01", park), u(2, "02", [-114.553, 36.419]), u(3, "03", [-114.5531, 36.4192])], [park]);
  assert.deepEqual(r.placed.map((x: { code: string }) => x.code), ["02", "03"]);
  assert.deepEqual(r.onRef, ["01"]);
});

test("a single unit with its own point is placed", () => {
  assert.equal(placedUnits([u(1, "C1", [-90.86, 37.561])], [[-90.8, 37.5]]).placed.length, 1);
});

test("portal units become RIDB-shaped rows; an unplaced unit has no point", () => {
  const rows = ridbRowsOf("usd-x", [{ ...u(7, "007", [-90.86, 37.561]), ada: true }, { ...u(8, "008", [0, 0]), at: null }]);
  assert.equal(rows[0].CampsiteName, "007");
  assert.equal(rows[0].CampsiteAccessible, "true");
  assert.equal(rows[0].CampsiteLatitude, "37.561");
  assert.equal(rows[0].TypeOfUse, "Overnight");
  assert.equal(rows[1].CampsiteLatitude, "0");
});

test("the credits name the state's booking site for the sites, not Recreation.gov", () => {
  const c = usdCredits("Drawn by CampHawk. Sites: Recreation.gov (RIDB, CC BY 4.0). Roads: OpenStreetMap.", "Missouri State Parks", "icampmo1.usedirect.com");
  assert.equal(c, "Drawn by CampHawk. Sites: Missouri State Parks (icampmo1.usedirect.com). Roads: OpenStreetMap.");
  assert.doesNotMatch(c, /Recreation\.gov/);
});

// Hand-placed sites (Arizona, Virginia: hand/<key>.json), laid onto the units by number.
const hand = (sites: { code: string; at: number[] }[]) => ({ key: "az-x", sites, sources: [{ name: "Arizona State Parks' X State Park map (PDF)" }, { name: "Arizona State Parks booking site, unit list" }] });

test("skipUnits drops a number in one facility only; another facility selling it keeps it", () => {
  const cg = { skipUnits: { "60": ["20", "21"] } };
  assert.equal(skippedUnit(cg, 60, u(1, "20", [0, 0])), true);
  assert.equal(skippedUnit(cg, 60, u(2, "21", [0, 0])), true);
  assert.equal(skippedUnit(cg, 60, u(3, "22", [0, 0])), false);
  assert.equal(skippedUnit(cg, 61, u(4, "20", [0, 0])), false);
});

test("skip still drops by unit name in every facility", () => {
  const cg = { skip: "#9$" };
  assert.equal(skippedUnit(cg, 60, u(1, "9", [0, 0])), true);
  assert.equal(skippedUnit(cg, 61, u(2, "9", [0, 0])), true);
  assert.equal(skippedUnit({}, 61, u(3, "9", [0, 0])), false);
});

test("a hand-placed number gives its unit that point; the rest stay unplaced", () => {
  const r = handUnits([u(1, "01", [0, 0]), u(2, "02", [0, 0])], hand([{ code: "01", at: [-111.48, 33.45] }]));
  assert.deepEqual(r.map((x: { at: number[] }) => x.at), [[-111.48, 33.45], [0, 0]]);
  assert.deepEqual(placedUnits(r).placed.map((x: { code: string }) => x.code), ["01"]);
});

test("a hand-placed number no unit carries stops the build", () => {
  assert.throws(() => handUnits([u(1, "01", [0, 0])], hand([{ code: "1", at: [-111.48, 33.45] }])), /no unit carries: 1/);
});

test("a hand-placed map credits the state's map for the numbers and says approximate", () => {
  const c = handCredits("Drawn by CampHawk. Sites: Recreation.gov (RIDB, CC BY 4.0). Roads: OpenStreetMap.", "Arizona State Parks", "azstateparks.com", hand([]));
  assert.equal(c, "Drawn by CampHawk. Sites: Arizona State Parks (azstateparks.com); numbers from Arizona State Parks' X State Park map, placed by hand by CampHawk over USDA aerial photos (approximate). Roads: OpenStreetMap.");
});

test("a hand file with its own credit names its positions' source instead", () => {
  const c = handCredits("Drawn by CampHawk. Sites: Recreation.gov (RIDB, CC BY 4.0). Roads: OpenStreetMap.", "Virginia State Parks", "reservevaparks.com",
    { ...hand([]), credit: "Sites: Virginia State Parks (reservevaparks.com); positions from OpenStreetMap contributors (ODbL) (approximate)." });
  assert.equal(c, "Drawn by CampHawk. Sites: Virginia State Parks (reservevaparks.com); positions from OpenStreetMap contributors (ODbL) (approximate). Roads: OpenStreetMap.");
});

// A known transform: 0.5 m a pixel, rotated 10 degrees, shifted.
const th = (10 * Math.PI) / 180;
const truth = ([x, y]: number[]) => [0.5 * (Math.cos(th) * x - Math.sin(th) * y) + 30, 0.5 * (Math.sin(th) * x + Math.cos(th) * y) - 40];
const cps = [[0, 0], [600, 20], [580, 500], [30, 470], [300, 250]].map((px, i) => ({ name: `p${i}`, px, m: truth(px) }));

test("an affine fit recovers a known transform exactly", () => {
  const f = fitTransform(cps, "affine");
  for (const px of [[100, 100], [450, 380]] as [number, number][]) {
    const [a, b] = f(px), [c, d] = truth(px);
    assert.ok(Math.hypot(a - c, b - d) < 1e-6);
  }
});

test("a projective fit recovers it too", () => {
  const [a, b] = fitTransform(cps, "projective")([222, 333]), [c, d] = truth([222, 333]);
  assert.ok(Math.hypot(a - c, b - d) < 1e-4);
});

test("a misplaced control point shows in its residual, held-out error and the checks", () => {
  const bad = cps.map((p, i) => (i === 4 ? { ...p, m: [p.m[0] + 20, p.m[1]] } : p));
  const r = fitReport(bad, [{ name: "check", px: [500, 100], m: truth([500, 100]) }], "affine");
  const held = Object.fromEntries(r.heldOut.map((x: { name: string; m: number }) => [x.name, x.m]));
  assert.ok(held.p4 > 15, `held-out error at the bad point: ${held.p4}`);
  assert.ok(r.residuals.some((x: { m: number }) => x.m > 3));
  const clean = fitReport(cps, [{ name: "check", px: [500, 100], m: truth([500, 100]) }], "affine");
  assert.equal(clean.maxHeldOutM, 0);
  assert.equal(clean.medianCheckM, 0);
});

test("too few control points is an error, not a guess", () => {
  assert.throws(() => fitTransform(cps.slice(0, 2), "affine"));
  assert.throws(() => fitTransform(cps.slice(0, 3), "projective"));
});

test("a number two loops sell gets its loop in front; a unique number keeps its name", () => {
  const names = loopAwareNames([
    { code: "05", loop: "Arch Rock" }, { code: "05", loop: "Atlatl Rock" },
    { code: "30", loop: "Atlatl Rock" }, { code: "12", loop: "Arch Rock" },
  ]);
  assert.deepEqual(names, ["Arch Rock 05", "Atlatl Rock 05", "30", "12"]);
});

test("a number repeated inside one loop is not renamed (no loop to tell them apart)", () => {
  assert.deepEqual(loopAwareNames([{ code: "7", loop: "Campground 1" }, { code: "7", loop: "Campground 1" }]), ["7", "7"]);
});

test("a facility name becomes a loop name without its site range or 'Campground'", () => {
  assert.equal(loopName("Campground 1 (sites 1-6 and 42-77)"), "Campground 1");
  assert.equal(loopName("Hermitage Campground (Loops 100 and 300)"), "Hermitage");
  assert.equal(loopName("Atlatl Rock Campground"), "Atlatl Rock");
  assert.equal(loopName("Campground"), "Campground");
  assert.equal(loopName("Horsethief Gultch Campground- Lower Loop"), "Lower Loop");
});

// Two areas 1 km apart and one 4 km off: the near pair is one group, and merging stops at the box limit.
const area = (id: number, lon: number) => ({ id, pts: [[lon, 43], [lon + 0.0005, 43]] });
test("areas whose sites are near each other share a map; far ones don't", () => {
  const groups = clusterAreas([area(1, -105), area(2, -104.988), area(3, -104.94)]);
  assert.deepEqual(groups.map((g: { id: number }[]) => g.map((a) => a.id).sort()), [[1, 2], [3]]);
  assert.equal(mergeWhileFits(groups, 6000, 5000).length, 1);
  assert.equal(mergeWhileFits(groups, 4000, 5000).length, 2, "the box limit stops a merge");
  assert.equal(mergeWhileFits(groups, 6000).length, 2, "groups 3.9 km apart stay apart");
});
