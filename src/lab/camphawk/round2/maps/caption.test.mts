import assert from "node:assert/strict";
import test from "node:test";
import { POSITIONS_CAVEAT, mapCaption } from "./caption.ts";

test("every map ends with the approximate-positions caveat, credits or not", () => {
  assert.equal(POSITIONS_CAVEAT, "Positions are approximate. Check the booking site before you go.");
  assert.equal(mapCaption(undefined), POSITIONS_CAVEAT);
  assert.equal(mapCaption(""), POSITIONS_CAVEAT);
});

test("kept license lines come first, then the caveat", () => {
  assert.equal(mapCaption("Data: California State Parks. © OpenStreetMap contributors."),
    "Data: California State Parks. © OpenStreetMap contributors. Positions are approximate. Check the booking site before you go.");
});

test("a unit map can carry its own caveat after the same credits", () => {
  assert.equal(mapCaption("© OpenStreetMap contributors.", "Check the access."), "© OpenStreetMap contributors. Check the access.");
});
