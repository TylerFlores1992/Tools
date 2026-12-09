import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loopAwareNames, loopLabel } from "../studio/campground-maps/usd-names.mjs";

// Bahia Honda (FL, 2026-12-08): the cabins (Loop BAYC) and Buttonwood (Loop BTWC) both sell 001.
test("a number two loops sell is named with each unit's loop; a unique number stays plain", () => {
  const units = [{ id: 1, code: "001" }, { id: 2, code: "001" }, { id: 3, code: "040" }];
  const loops = new Map([[1, "BAYC"], [2, "BTWC"], [3, "BTWC"]]);
  const names = loopAwareNames(units, loops);
  assert.equal(names.get(1), "BAYC 001");
  assert.equal(names.get(2), "BTWC 001");
  assert.equal(names.get(3), "040");
});

test("one loop selling a number twice stays repeated (the portal's clash, reported, not renamed)", () => {
  const names = loopAwareNames([{ id: 1, code: "12" }, { id: 2, code: "12" }], new Map([[1, "East"], [2, "East"]]));
  assert.deepEqual([...names.values()], ["12", "12"]);
});

test("loop labels drop the portal's 'Loop'/'AREA' prefix and the no-alcohol note", () => {
  assert.equal(loopLabel("Loop BTWC"), "BTWC");
  assert.equal(loopLabel("AREA CURRY HAMMOCK SP              "), "CURRY HAMMOCK SP");
  assert.equal(loopLabel("Fox Den - No Alcohol"), "Fox Den");
  assert.equal(loopLabel("Arch Rock"), "Arch Rock");
  assert.equal(loopLabel("Twisted Oak Campground"), "Twisted Oak");
});

// The built maps (usd-2, FL and IL): no map shows one name on two sites from different loops.
test("built FL/IL state-park maps carry one name per site across loops", () => {
  const spec = JSON.parse(readFileSync(new URL("../studio/campground-maps/specs/usd-2.json", import.meta.url), "utf8"));
  let checked = 0;
  for (const cg of spec.campgrounds.filter((c: { built?: boolean }) => c.built)) {
    const map = JSON.parse(readFileSync(new URL(`../public/private/camphawk/maps/usd-${cg.key}.json`, import.meta.url), "utf8"));
    const loopsOf = new Map<string, Set<string>>();
    for (const s of map.sites as { name: string; loop?: string }[]) {
      if (!loopsOf.has(s.name)) loopsOf.set(s.name, new Set());
      loopsOf.get(s.name)!.add(s.loop ?? "");
    }
    for (const [name, loops] of loopsOf) assert.equal(loops.size, 1, `usd-${cg.key}: ${name} is on loops ${[...loops].join(", ")}`);
    checked++;
  }
  assert.ok(checked > 0);
});
