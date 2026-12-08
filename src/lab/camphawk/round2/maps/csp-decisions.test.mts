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
