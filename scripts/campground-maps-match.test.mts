import assert from "node:assert/strict";
import test from "node:test";
import { matchUnits, typeOf } from "../studio/campground-maps/match.mjs";

// Shapes copied from real Jedediah Smith rows (RC's unit list, State Parks' CampsiteSpur layer).
const pt = (SITE_NBR: string, SITE_TYPE = "Tent, Non-elect, std", CampgroundName = "Jedediah Smith CG", at = [0, 0]) =>
  ({ properties: { SITE_NBR, SITE_TYPE, CampgroundName }, geometry: { type: "Point", coordinates: at } });
const unit = (name: string) => ({ name, code: name.split("#").pop()!.trim(), loop: "Main Loop" });
const names = (r: { matched: { unit: { name: string } }[] }) => r.matched.map((m) => m.unit.name);

test("a campsite matches its State Parks point by number, leading zeros or not", () => {
  const r = matchUnits([unit("Campsite #7"), unit("Campsite #033")], [pt("7"), pt("33")]);
  assert.deepEqual(names(r), ["Campsite #7", "Campsite #033"]);
});

test("RC's cabin J24 is State Parks' cabin 24, and never campsite 24 (kinds must agree)", () => {
  const cabin = pt("24", "Cabin"), site = pt("24");
  const r = matchUnits([unit("Cabin (6 People) #J24")], [site, cabin]);
  assert.equal(r.matched.length, 1);
  assert.equal(r.matched[0].f, cabin);
  const r2 = matchUnits([unit("Campsite #24")], [cabin]);
  assert.deepEqual(r2.notFound, ["Campsite #24"], "a campsite never takes a cabin's point");
});

test("a number State Parks records twice is left off and reported, never guessed (Jedediah Smith's 56)", () => {
  const r = matchUnits([unit("Campsite #56"), unit("Campsite #57")], [pt("56", undefined, undefined, [1, 1]), pt("56", undefined, undefined, [2, 2])]);
  assert.equal(r.matched.length, 0);
  assert.deepEqual(r.dupes, ["Campsite #56"]);
  assert.deepEqual(r.notFound, ["Campsite #57"]);
});

test("the hike-and-bike area's 'A' is not the campground's walk-in site A", () => {
  const camp = pt("A"), hike = pt("A", undefined, "Jedediah Smith Redwoods Hike and Bike Camp Area");
  const r = matchUnits([unit("Tent Only - Walk-In #A")], [hike, camp]);
  assert.equal(r.matched[0].f, camp);
});

test("hike-in and boat-in units are not drawn, and say so", () => {
  const r = matchUnits([unit("Hike In Primitive Campsite #HBA"), unit("Boat In Campsite #3")], [pt("3")]);
  assert.equal(r.matched.length, 0);
  assert.deepEqual(r.skipped, ["Hike In Primitive Campsite #HBA", "Boat In Campsite #3"]);
});

test("RC's letter prefix matches State Parks' plain number (Leo Carrillo L006 = 6), but an exact match wins", () => {
  const six = pt("6"), l6 = pt("L6");
  assert.equal(matchUnits([unit("Campsite #L006")], [six]).matched[0].f, six);
  assert.equal(matchUnits([unit("Campsite #L006")], [six, l6]).matched[0].f, l6, "exact code first");
  assert.deepEqual(matchUnits([unit("Campsite #L006")], [pt("6A")]).notFound, ["Campsite #L006"], "only onto a plain number");
  assert.deepEqual(matchUnits([unit("Cabin (6 People) #J24")], [pt("24")]).notFound, ["Cabin (6 People) #J24"], "never a cabin onto a campsite");
});

test("State Parks' site types read as the lab's type labels", () => {
  assert.equal(typeOf("Tent, Non-elect, std"), "TENT NONELECTRIC");
  assert.equal(typeOf("RV, Elect, std"), "RV ELECTRIC");
  assert.equal(typeOf("Cabin"), "CABIN");
});

test("a cottage or yurt is a roofed unit, never matched to a campsite of the same number", () => {
  const pts = [{ properties: { SITE_NBR: "12", SITE_TYPE: "Tent, Non-elect, std", CampgroundName: "Moro Campground" } }];
  const r = matchUnits([{ name: "Cottage #12", code: "12", loop: "Beach Cottages" }, { name: "Yurt #12", code: "12", loop: "Y" }], pts as never);
  assert.equal(r.matched.length, 0);
  assert.deepEqual(r.notFound, ["Cottage #12", "Yurt #12"]);
});

test("two RC units that reach one State Parks point are both left off, never drawn on one spot", () => {
  const pts = [{ properties: { SITE_NBR: "2", SITE_TYPE: "Tent, Non-elect, std", CampgroundName: "San Mateo Campground" } }, { properties: { SITE_NBR: "3", SITE_TYPE: "Tent, Non-elect, std", CampgroundName: "San Mateo Campground" } }];
  const r = matchUnits([{ name: "Campsite #B002", code: "B002", loop: "Bluff" }, { name: "Campsite #SM02", code: "SM02", loop: "San Mateo" }, { name: "Campsite #SM03", code: "SM03", loop: "San Mateo" }], pts as never);
  assert.deepEqual(r.matched.map((m) => m.unit.code), ["SM03"]);
  assert.deepEqual(r.shared, ["Campsite #B002", "Campsite #SM02"]);
});

test("with the prefix rule off, only exact numbers match", () => {
  const pts = [{ properties: { SITE_NBR: "2", SITE_TYPE: "Tent, Non-elect, std", CampgroundName: "San Mateo Campground" } }];
  assert.equal(matchUnits([{ name: "Campsite #B002", code: "B002", loop: "Bluff" }], pts as never).matched.length, 1);
  assert.equal(matchUnits([{ name: "Campsite #B002", code: "B002", loop: "Bluff" }], pts as never, { prefix: false }).matched.length, 0);
});

test("hike-and-bike units are not drawn, so a prefix never carries one onto a campsite", () => {
  const pts = [{ properties: { SITE_NBR: "12", SITE_TYPE: "Tent, Non-elect, std", CampgroundName: "Anacapa" } }];
  const r = matchUnits([{ name: "Hike/Bike Campsite #HB12", code: "HB12", loop: "Anacapa" }], pts as never);
  assert.equal(r.matched.length, 0);
  assert.deepEqual(r.skipped, ["Hike/Bike Campsite #HB12"]);
});
