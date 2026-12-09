import assert from "node:assert/strict";
import test from "node:test";
import looks from "./csp/first-look-01.json" with { type: "json" };
import decisions from "./csp/decisions-01.json" with { type: "json" };
import trace44 from "../../../../../studio/campground-maps/specs/trace-44.json" with { type: "json" };
import { RECORDED } from "./decisions.ts";

test("ReserveCalifornia wave 1 (owner, in chat, 2026-12-08): the 32 good or usable maps approved, nothing else decided", () => {
  const L = looks.looks as Record<string, { call: string }>;
  const ok = Object.keys(L).filter((k) => ["good", "usable"].includes(L[k].call)).sort();
  assert.equal(ok.length, 32);
  assert.deepEqual(decisions.decisions.map((d) => d.id).sort(), ok);
  for (const d of decisions.decisions) {
    assert.equal(d.decision, "approved", d.id);
    assert.equal(d.by, "Owner", d.id);
    assert.equal(d.on, "2026-12-08", d.id);
  }
});

test("trace round 44 (owner, in chat, 2026-12-08): the 11 approved by the owner; Curly Jack stays hidden", () => {
  assert.equal(trace44.approved.length, 11);
  for (const id of trace44.approved) {
    assert.equal(RECORDED[id]?.decision, "approved", id);
    assert.equal(RECORDED[id].by, "Owner", id);
    assert.equal(RECORDED[id].on, "2026-12-08", id);
  }
  for (const id of trace44.keptHidden) assert.equal(RECORDED[id]?.decision, "hidden", id);
});

import look02 from "./csp/first-look-02.json" with { type: "json" };
import look03 from "./csp/first-look-03.json" with { type: "json" };
import cspDecisions02 from "./csp/decisions-02.json" with { type: "json" };
import csp2 from "../../../../../studio/campground-maps/specs/csp-2.json" with { type: "json" };
import usdDecisions from "./usd/decisions-01.json" with { type: "json" };
import lookFl from "./usd/first-look-fl.json" with { type: "json" };
import lookIl from "./usd/first-look-il.json" with { type: "json" };
import lookMo from "./usd/first-look-mo.json" with { type: "json" };
import lookNv from "./usd/first-look-nv.json" with { type: "json" };
import lookWy from "./usd/first-look-wy.json" with { type: "json" };
import lookAz from "./first-look/usd-hand.json" with { type: "json" };

const okIds = (...files: { looks: Record<string, { call: string }> }[]) =>
  files.flatMap((f) => Object.entries(f.looks).filter(([, v]) => ["good", "usable"].includes(v.call)).map(([k]) => k)).sort();
const ownerApproved = (d: { decisions: { id: string; decision: string; by: string; on: string }[] }) => {
  for (const r of d.decisions) assert.deepEqual([r.decision, r.by, r.on], ["approved", "Owner", "2026-12-08"], r.id);
  return d.decisions.map((r) => r.id).sort();
};

test("state parks (owner, in chat, 2026-12-08): every good or usable map approved, 273 in all; Picacho Peak held", () => {
  const relooks = csp2.heldWave1.relooks as Record<string, { call: string }>;
  const csp = [...okIds(look02, look03), ...Object.keys(relooks).filter((k) => ["good", "usable"].includes(relooks[k].call))].sort();
  assert.deepEqual(ownerApproved(cspDecisions02), csp);
  const usd = okIds(lookFl, lookIl, lookMo, lookNv, lookWy, lookAz);
  assert.deepEqual(ownerApproved(usdDecisions), usd);
  assert.equal(csp.length + usd.length, 273);
  assert.ok(!usd.includes("usd-az-picacho-peak"));
});

import cspDecisions03 from "./csp/decisions-03.json" with { type: "json" };
import usdDecisions02 from "./usd/decisions-02.json" with { type: "json" };

/** A map's final call: the later file wins, as for Recreation.gov's decisions. */
const finalCalls = (...files: { decisions: { id: string; decision: string }[] }[]) =>
  Object.fromEntries(files.flatMap((f) => f.decisions).map((d) => [d.id, d.decision]));

test("round 45 (owner, in chat, 2026-12-08): 15 approved, improved maps kept, Rodman withdrawn", () => {
  const all = [...cspDecisions03.decisions, ...usdDecisions02.decisions];
  for (const d of all) assert.deepEqual([d.by, d.on], ["Owner", "2026-12-08"], d.id);
  const calls = finalCalls(decisions, cspDecisions02, cspDecisions03, usdDecisions, usdDecisions02);
  for (const id of ["csp-mcconnell", "csp-lake-oroville-lime-saddle", "usd-az-kartchner-caverns", "usd-fl-silver-springs", "usd-il-rock-cut", "usd-mo-trail-of-tears"]) assert.equal(calls[id], "approved", id);
  assert.equal(all.filter((d) => d.decision === "approved").length, 25);
  assert.equal(calls["usd-fl-rodman"], "hidden");
});

import usdDecisions03 from "./usd/decisions-03.json" with { type: "json" };
import usd3 from "../../../../../studio/campground-maps/specs/usd-3.json" with { type: "json" };
import { readFileSync as readR46 } from "node:fs";

test("round 46 (owner, in chat, 2026-12-08): Valley of Fire approved as rebuilt, without Atlatl Rock 20 and 21", () => {
  assert.deepEqual(usdDecisions03.decisions.map((d) => [d.id, d.decision, d.by, d.on]), [["usd-nv-valley-of-fire", "approved", "Owner", "2026-12-08"]]);
  assert.equal(finalCalls(usdDecisions, usdDecisions02, usdDecisions03)["usd-nv-valley-of-fire"], "approved");
  // The approval is for the map without them: the skip must still be in the spec and the built map.
  assert.match(JSON.stringify(usd3), /"60":\["20","21"\]/);
  const map = JSON.parse(readR46(new URL("../../../../../public/private/camphawk/maps/usd-nv-valley-of-fire.json", import.meta.url), "utf8"));
  const names = JSON.stringify(map.sites ?? map.units ?? map);
  assert.ok(!/Atlatl Rock 20"|Atlatl Rock 21"/.test(names), "Atlatl Rock 20/21 are back on the map");
});

import cspDecisions04 from "./csp/decisions-04.json" with { type: "json" };
import usdDecisions04 from "./usd/decisions-04.json" with { type: "json" };
import { RECORDED as RIDB_RECORDED } from "./decisions.ts";

test("park-map round (owner, in chat, 2026-12-08): First Landing, Gold Bluffs Beach, Shabbona, World Shooting and three Recreation.gov maps approved", () => {
  const calls = finalCalls(cspDecisions02, cspDecisions03, cspDecisions04, usdDecisions, usdDecisions02, usdDecisions03, usdDecisions04);
  const ids = ["csp-gold-bluffs-beach", "usd-va-first-landing", "usd-il-shabbona-lake", "usd-il-world-shooting-recreation-complex"];
  assert.deepEqual([...cspDecisions04.decisions, ...usdDecisions04.decisions].map((d) => d.id).sort(), [...ids].sort());
  for (const id of ids) assert.equal(calls[id], "approved", id);
  for (const id of ["232593", "231900", "232489"]) assert.deepEqual([RIDB_RECORDED[id].decision, RIDB_RECORDED[id].by, RIDB_RECORDED[id].on], ["approved", "Owner", "2026-12-08"], id);
});

import usdDecisions05 from "./usd/decisions-05.json" with { type: "json" };

test("round 48 (owner, in chat, 2026-12-08): 18 maps approved on agency-map agreement; Giant City kept as improved", () => {
  const ids = "233284 234548 251470 232863 233294 251583 233295 232854 251452 10132176 232562 10130532 10083831 232676 232150 232752 234542 232847".split(" ");
  for (const id of ids) assert.deepEqual([RIDB_RECORDED[id]?.decision, RIDB_RECORDED[id]?.by, RIDB_RECORDED[id]?.on], ["approved", "Owner", "2026-12-08"], id);
  assert.equal(finalCalls(usdDecisions, usdDecisions02, usdDecisions03, usdDecisions04, usdDecisions05)["usd-il-giant-city"], "approved");
  assert.deepEqual(usdDecisions05.decisions.map((d) => [d.id, d.by, d.on]), [["usd-il-giant-city", "Owner", "2026-12-08"]]);
});

import usdDecisions06 from "./usd/decisions-06.json" with { type: "json" };

test("round 49 (owner, in chat, 2026-12-08): 29 maps approved (agreement, picture maps, Linn County's maps, Gleasons Landing, South Fork); Giant City kept", () => {
  const ids = "232870 232872 234535 233769 231833 232102 232800 232850 232910 232264 233340 232008 233535 231997 251538 266142 234729 251713 266138 266140 267078 10048253 10047913 10377487 10377492 234620 234148 232403 233258".split(" ");
  assert.equal(ids.length, 29);
  for (const id of ids) assert.deepEqual([RIDB_RECORDED[id]?.decision, RIDB_RECORDED[id]?.by, RIDB_RECORDED[id]?.on], ["approved", "Owner", "2026-12-08"], id);
  assert.equal(finalCalls(usdDecisions, usdDecisions02, usdDecisions03, usdDecisions04, usdDecisions05, usdDecisions06)["usd-il-giant-city"], "approved");
});

test("round 50 (owner, in chat, 2026-12-09): 12 picture-map agreements and Poole Knobs approved", () => {
  const ids = "267073 233215 232386 233964 251008 233788 267077 232755 231998 234151 10165435 234751 232677".split(" ");
  for (const id of ids) assert.deepEqual([RIDB_RECORDED[id]?.decision, RIDB_RECORDED[id]?.by, RIDB_RECORDED[id]?.on], ["approved", "Owner", "2026-12-09"], id);
});

test("round 51 (owner, in chat, 2026-12-09): Big Creek Lakes and Goldledge approved", () => {
  for (const id of ["231864", "232891"]) assert.deepEqual([RIDB_RECORDED[id]?.decision, RIDB_RECORDED[id]?.by, RIDB_RECORDED[id]?.on], ["approved", "Owner", "2026-12-09"], id);
});
