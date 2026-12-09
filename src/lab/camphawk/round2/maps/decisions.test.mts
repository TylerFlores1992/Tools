import assert from "node:assert/strict";
import test from "node:test";
import { CATCH_UP, DECISION_FILES, RECORDED, decisionProblems, decisionsFileFor, suggestedDecision, type DecisionFile } from "./decisions.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SAMPLE } from "./sample.ts";
import { LOOK_FILES } from "./first-look/index.ts";
import first01 from "./first-look/wave-01.json" with { type: "json" };
import first02 from "./first-look/wave-02.json" with { type: "json" };
import fixup43 from "../../../../../studio/campground-maps/specs/fixup-43.json" with { type: "json" };
import fixup41 from "../../../../../studio/campground-maps/specs/fixup-41.json" with { type: "json" };

const sampleIds = new Set(SAMPLE.entries.map((e) => e.id));
type ManifestEntry = { id: string; verdict: string; reasons: { code: string }[] };
const manifest = (n: number): ManifestEntry[] =>
  JSON.parse(readFileSync(join(import.meta.dirname, `../../../../../public/private/camphawk/maps/waves/wave-${String(n).padStart(2, "0")}.json`), "utf8")).entries;
const idsOf = (wave: number) => wave === 0 ? sampleIds : new Set(manifest(wave).map((e) => e.id));
const ofWave = (wave: number) => DECISION_FILES.find((f) => f.wave === wave)!.decisions;
/** Held as one map, approved once shown as areas (owner, 2026-10-08): the split fixed them. */
/** Maps the owner hid that fix-up 41 (2026-12-08) made good or usable again: they wait on the owner,
    so their recorded "hidden" no longer follows their first look. Each must be owner-hidden, still in
    the batch, and now called good or usable (tested below), so the list can't excuse anything else. */
const REOPENED = new Set((fixup41 as { reopened?: string[] }).reopened ?? []);
/** Reopened maps the owner has since decided again (in chat, 2026-12-08). Like REOPENED, they are set
    aside from the 2026-10-08 review tests, and tested below as the owner's later calls. */
const DECIDED_LATER = (fixup41 as { decided?: { id: string; decision: string; on: string }[] }).decided ?? [];
const SET_ASIDE = new Set([...REOPENED, ...DECIDED_LATER.map((d) => d.id)]);
const APPROVED_AS_AREAS = new Set(["255303", "232136", "233523", "233563", "233626", "232446", "232472", "232511", "232546", "233496", "233611", "233627", "233695", "234557"]);

test("a delegated decision in the owner's waves only approves a map that was ready at their review and is usable now", () => {
  for (const [wave, first] of [[1, first01], [2, first02]] as const) {
    const looks = first.looks as Record<string, { call: string }>;
    for (const d of ofWave(wave).filter((x) => x.by !== "Owner")) {
      assert.equal(d.decision, "approved", d.id);
      assert.ok(["good", "usable"].includes(looks[d.id]?.call), d.id);
      assert.match(d.note, /^Ready \(no decision needed\) at the owner's review/, d.id);
    }
  }
});

test("every recorded decision is for a map in its wave and is well formed", () => {
  for (const f of DECISION_FILES) {
    const ids = CATCH_UP[f.wave] ? new Set(CATCH_UP[f.wave].flatMap((w) => [...idsOf(w)])) : idsOf(f.wave);
    assert.deepEqual(decisionProblems(f, ids), [], `wave ${f.wave}`);
  }
});

test("wave 40 (owner, in chat, 2026-12-07) approves exactly the wave 1-2 maps that were ready, looked good or usable, and had no other decision", () => {
  const w40 = ofWave(40);
  const elsewhere = new Set(DECISION_FILES.filter((f) => f.wave !== 40).flatMap((f) => f.decisions.map((d) => d.id)));
  const expected = ([[1, first01], [2, first02]] as const).flatMap(([wave, first]) => {
    const looks = first.looks as Record<string, { call: string }>;
    return manifest(wave).filter((e) => e.verdict === "ready" && ["good", "usable"].includes(looks[e.id]?.call) && !elsewhere.has(e.id)).map((e) => e.id);
  });
  assert.equal(expected.length, 74);
  assert.deepEqual(w40.map((d) => d.id).sort(), expected.sort());
  for (const d of w40) {
    assert.equal(d.decision, "approved", d.id);
    assert.match(d.by, /^Owner \(in chat, 2026-12-07\)$/, d.id);
  }
  // Silver Lake, Convict Lake, Twin Lakes, Oh Ridge, Lake Mary, New Shady Rest: the Inyo maps that went missing.
  for (const id of ["234330", "234311", "234329", "232269", "233404", "233860"]) assert.ok(w40.some((d) => d.id === id), id);
});

test("wave 0 decides every held sample map and nothing else (owner, 2026-10-08)", () => {
  const held = SAMPLE.entries.filter((e) => e.verdict !== "ready").map((e) => e.id).sort();
  const decided = DECISION_FILES.find((f) => f.wave === 0)!.decisions.map((d) => d.id).sort();
  assert.equal(held.length, 23);
  assert.deepEqual(decided, held);
});

test("the four maps that aren't usable stay hidden; the other 19 are approved (Medicine Lake as areas)", () => {
  const w0 = ofWave(0);
  const hidden = w0.filter((d) => d.decision === "hidden").map((d) => d.id).sort();
  assert.deepEqual(hidden, ["10227416", "232293", "234628", "274721"]);
  assert.equal(w0.filter((d) => d.decision === "approved").length, 19);
});

test("wave 1 (owner, 2026-10-08): every map that needs a decision has one; usable ones approved, the rest hidden", () => {
  const looks = first01.looks as Record<string, { call: string }>;
  // The owner's own decisions; a map that was ready at their review and rebuilt with a trace
  // later carries a delegated decision instead (fix-after campaign, 2026-10-09).
  const w1 = new Map(ofWave(1).filter((d) => d.by === "Owner" && !SET_ASIDE.has(d.id)).map((d) => [d.id, d.decision]));
  const delegated = new Set(ofWave(1).filter((d) => d.by !== "Owner").map((d) => d.id));
  const needs = manifest(1).filter((e) => !delegated.has(e.id) && !SET_ASIDE.has(e.id) && (e.verdict !== "ready" || ["hold", "unsure"].includes(looks[e.id].call)));
  assert.equal(needs.length, 56 - [...SET_ASIDE].filter((id) => ofWave(1).some((d) => d.id === id)).length);
  assert.deepEqual([...w1.keys()].sort(), needs.map((e) => e.id).sort());
  for (const e of needs) assert.equal(w1.get(e.id), ["good", "usable"].includes(looks[e.id].call) || APPROVED_AS_AREAS.has(e.id) ? "approved" : "hidden", e.id);
  assert.equal([...w1.values()].filter((d) => d === "approved").length, 31 + 4);
});

test("wave 2 (owner, 2026-10-08): every map that needs a decision has one; usable ones approved, the rest hidden", () => {
  const looks = first02.looks as Record<string, { call: string }>;
  // The owner's own decisions; a map that was ready at their review and rebuilt with a trace
  // later carries a delegated decision instead (fix-after campaign, 2026-10-09).
  const w2 = new Map(ofWave(2).filter((d) => d.by === "Owner" && !SET_ASIDE.has(d.id)).map((d) => [d.id, d.decision]));
  const delegated = new Set(ofWave(2).filter((d) => d.by !== "Owner").map((d) => d.id));
  const needs = manifest(2).filter((e) => !delegated.has(e.id) && !SET_ASIDE.has(e.id) && (e.verdict !== "ready" || ["hold", "unsure"].includes(looks[e.id].call)));
  assert.equal(needs.length, 62 - [...SET_ASIDE].filter((id) => ofWave(2).some((d) => d.id === id)).length);
  assert.deepEqual([...w2.keys()].sort(), needs.map((e) => e.id).sort());
  for (const e of needs) assert.equal(w2.get(e.id), ["good", "usable"].includes(looks[e.id].call) || APPROVED_AS_AREAS.has(e.id) ? "approved" : "hidden", e.id);
  assert.equal([...w2.values()].filter((d) => d === "approved").length, 23 + 9);
  // The two maps traced from the photo (Cochiti's west loop, Tule's north lanes) are approved.
  for (const id of ["233461", "233655"]) assert.equal(w2.get(id), "approved", id);
});

test("a reopened map the owner decided again carries that call, by the owner, on its date (2026-12-08: Christopher Creek, Spruces, Pine Valley, Berry Bend, Potwisha, Campbell Creek approved)", () => {
  assert.deepEqual(DECIDED_LATER.map((d) => d.id).sort(), ["10299335", "231896", "232103", "232244", "232593", "232702", "233425", "234004", "249979"]);
  for (const later of DECIDED_LATER) {
    const r = RECORDED[later.id];
    assert.ok(r, later.id);
    assert.equal(r.decision, later.decision, later.id);
    assert.equal(r.by, "Owner", later.id);
    assert.equal(r.on, later.on, later.id);
    assert.ok(!REOPENED.has(later.id), `${later.id} is both reopened and decided`);
  }
});

test("a map fix-up 41 reopened was hidden by the owner, is in the batch, and is now called good or usable", () => {
  const looks = Object.fromEntries(LOOK_FILES.flatMap((f) => Object.entries(f.looks)));
  const batch = new Set(fixup41.maps.map((m) => m.id));
  for (const id of REOPENED) {
    assert.equal(RECORDED[id]?.decision, "hidden", id);
    assert.ok(batch.has(id), id);
    assert.ok(["good", "usable"].includes(looks[id]?.call), id);
  }
});

test("RECORDED holds every wave's decisions, each map once", () => {
  assert.equal(Object.keys(RECORDED).length, DECISION_FILES.reduce((n, f) => n + f.decisions.length, 0));
});

test("decisionProblems names each fault", () => {
  const bad: DecisionFile = { version: 2 as 1, wave: 9, source: "", decisions: [
    { id: "nope", decision: "approved", by: "x", on: "2026-10-08", note: "" },
    { id: "232471", decision: "maybe" as never, by: "", on: "Oct 8", note: "" },
    { id: "232471", decision: "hidden", by: "x", on: "2026-10-08", note: "" },
  ] };
  assert.deepEqual(decisionProblems(bad, sampleIds), [
    "version 2 (expected 1)",
    "no source (who decided, and how)",
    "nope: not a map in this wave",
    "232471: unknown decision \"maybe\"",
    "232471: no \"by\"",
    "232471: \"on\" is not a date",
    "232471: decided twice",
  ]);
});

test("the downloaded file keeps a recorded decision's record, dates a new one, and drops other waves' maps", () => {
  const ids = ["233595", "274721", "232471"];
  const { file, problems } = decisionsFileFor(0, ids, { "233595": "approved", "274721": "approved", "232471": "approved", "999": "approved" }, "2026-10-09");
  assert.deepEqual(problems, []);
  assert.deepEqual(file.decisions.map((d) => d.id), ids);
  assert.equal(file.decisions[0].on, "2026-10-08");
  assert.equal(file.decisions[0].by, "Owner");
  // Changed on the page (recorded hidden, now approved): a new record, dated today.
  assert.deepEqual(file.decisions[1], { id: "274721", decision: "approved", by: "Owner (review page)", on: "2026-10-09", note: "" });
  assert.equal(file.decisions[2].on, "2026-10-08");
  assert.match(file.source, /3 decisions on wave 0/);
});

test("the first offer for a held map follows what held it: spread or stacked → hidden, anything else → roads", () => {
  // Wave 1, 2026-10-08: Cave Spring's E and F loops have no roads, though every check passed; the
  // page called it "not one campground's map". A hold with no spread-out or stacked reason is roads.
  assert.equal(suggestedDecision([], "hold"), "roads");
  assert.equal(suggestedDecision([{ code: "unplaced" }], "hold"), "roads");
  assert.equal(suggestedDecision([{ code: "far-from-roads" }, { code: "traced" }], "hold"), "roads");
  assert.equal(suggestedDecision([{ code: "unplaced" }, { code: "spread" }], "hold"), "hidden");
  assert.equal(suggestedDecision([{ code: "stacked" }], "hold"), "hidden");
  assert.equal(suggestedDecision([{ code: "dispersed" }, { code: "no-roads" }], "hold"), "hidden");
  assert.equal(suggestedDecision([{ code: "outlier" }, { code: "far-from-roads" }], "hold"), "hidden");
  for (const look of ["good", "usable", "unsure", undefined]) assert.equal(suggestedDecision([{ code: "spread" }], look), "approved");
});

test("every listing approved as areas is shown as areas", () => {
  for (const id of APPROVED_AS_AREAS) {
    assert.equal(RECORDED[id].decision, "approved", id);
    const map = JSON.parse(readFileSync(join(import.meta.dirname, `../../../../../public/private/camphawk/maps/ridb-${id}.json`), "utf8"));
    assert.equal(map.split?.kind, "areas", id);
  }
});

test("fix-up 43 (owner, in chat, 2026-12-08): group A approved by the owner; group C and Fish Lake stay hidden", () => {
  assert.equal(fixup43.approved.length, 29);
  for (const id of fixup43.approved) {
    assert.equal(RECORDED[id]?.decision, "approved", id);
    assert.equal(RECORDED[id].by, "Owner", id);
    assert.equal(RECORDED[id].on, "2026-12-08", id);
  }
  for (const id of [...fixup43.keptHidden, ...fixup43.heldForCloserLook]) assert.equal(RECORDED[id]?.decision, "hidden", id);
  // Kept hidden then, approved by the owner in a later round: approved now, and no longer in keptHidden.
  for (const { id } of (fixup43 as { approvedLater?: { id: string }[] }).approvedLater ?? []) {
    assert.equal(RECORDED[id]?.decision, "approved", id);
    assert.ok(!fixup43.keptHidden.includes(id), id);
  }
});
