// One-off (owner, 2026-12-08: "Remove credits on all maps. They don't need them."): splits every
// built map's `credits` into `provenance` (the full text, kept, not shown) and `credits` (only the
// license lines, credits.mjs; left out when none applies), as the builders now write them. Nothing
// is rebuilt: each file is edited as text, so its formatting stays (compact stays compact), and the
// result is checked to parse to exactly the old map plus that split. A file that already has
// `provenance` is not split again: its `credits` is re-derived from that `provenance` instead
// (reapplyCredits), so a line added to credits.mjs later reaches every built map (2026-12-09: the
// California State Parks line). Safe to run twice.
//   node studio/campground-maps/no-credits.mjs [file-or-dir …]   (default: the lab's map folders)
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { creditFields, shownCredits } from "./credits.mjs";

const ROOT = join(import.meta.dirname, "../..");
const DEFAULT = [join(ROOT, "public/private/camphawk/maps"), join(ROOT, "src/lab/camphawk/round2/maps")];
const KEY = /"credits"(\s*):(\s*)("(?:[^"\\]|\\.)*")/g;

/** The file's new text, or null when there is nothing to do. Throws when it can't be done safely. */
export function splitCredits(text) {
  const old = JSON.parse(text);
  if (typeof old?.credits !== "string" || "provenance" in old) return null;
  const hits = [...text.matchAll(KEY)].filter((m) => JSON.parse(m[3]) === old.credits);
  if (hits.length !== 1) throw new Error(`expected one top-level "credits", found ${hits.length}`);
  const [m] = hits;
  const { credits, provenance } = creditFields(old.credits, { osm: old.sources?.osm });
  // Pretty files put the next key on its own line, at the same indent; compact ones run on.
  const lineStart = text.lastIndexOf("\n", m.index) + 1;
  const indent = /^\s*$/.test(text.slice(lineStart, m.index)) && lineStart > 0 ? `\n${text.slice(lineStart, m.index)}` : "";
  const kv = (k, v) => `"${k}"${m[1]}:${m[2]}${JSON.stringify(v)}`;
  const swap = credits ? `${kv("credits", credits)},${indent || ""}${kv("provenance", provenance)}` : kv("provenance", provenance);
  const out = text.slice(0, m.index) + swap + text.slice(m.index + m[0].length);
  const want = { ...old, provenance };
  if (credits) want.credits = credits;
  else delete want.credits;
  if (!isDeepStrictEqual(JSON.parse(out), want)) throw new Error("the edited text doesn't parse to the expected map");
  return out;
}

const PROV = /"provenance"(\s*):(\s*)("(?:[^"\\]|\\.)*")/g;

/**
 * For a map already split: its `credits` re-derived from its `provenance` (credits.mjs), as new
 * text, or null when it is already right. Edited as text like splitCredits, and checked the same way.
 */
export function reapplyCredits(text) {
  const old = JSON.parse(text);
  if (typeof old?.provenance !== "string") return null;
  const want = shownCredits(old.provenance, { osm: old.sources?.osm });
  if ((old.credits ?? "") === want) return null;
  let out;
  if (typeof old.credits === "string") {
    const hits = [...text.matchAll(KEY)].filter((m) => JSON.parse(m[3]) === old.credits);
    if (hits.length !== 1) throw new Error(`expected one top-level "credits", found ${hits.length}`);
    const [m] = hits;
    // No line left (want ""): the key goes, with the comma and whitespace after it.
    out = want
      ? text.slice(0, m.index) + `"credits"${m[1]}:${m[2]}${JSON.stringify(want)}` + text.slice(m.index + m[0].length)
      : text.slice(0, m.index) + text.slice(m.index + m[0].length).replace(/^,\s*/, "");
  } else {
    const hits = [...text.matchAll(PROV)].filter((m) => JSON.parse(m[3]) === old.provenance);
    if (hits.length !== 1) throw new Error(`expected one top-level "provenance", found ${hits.length}`);
    const [m] = hits;
    const lineStart = text.lastIndexOf("\n", m.index) + 1;
    const indent = /^\s*$/.test(text.slice(lineStart, m.index)) && lineStart > 0 ? `\n${text.slice(lineStart, m.index)}` : "";
    out = text.slice(0, m.index) + `"credits"${m[1]}:${m[2]}${JSON.stringify(want)},${indent}` + text.slice(m.index);
  }
  const expect = { ...old };
  if (want) expect.credits = want;
  else delete expect.credits;
  if (!isDeepStrictEqual(JSON.parse(out), expect)) throw new Error("the edited text doesn't parse to the expected map");
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = (process.argv.length > 2 ? process.argv.slice(2) : DEFAULT).flatMap((p) =>
    statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith(".json")).map((f) => join(p, f)) : [p]);
  const n = { changed: 0, skipped: 0, failed: 0 };
  for (const f of files) {
    try {
      const text = readFileSync(f, "utf8");
      const out = splitCredits(text) ?? reapplyCredits(text);
      if (out === null) n.skipped++;
      else { writeFileSync(f, out); n.changed++; }
    } catch (e) {
      n.failed++;
      console.error(`${f}: ${e.message}`);
    }
  }
  console.log(n);
  if (n.failed) process.exitCode = 1;
}
