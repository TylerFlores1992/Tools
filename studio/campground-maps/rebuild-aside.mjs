// Rebuilds some maps of a wave (after a trace) while leaving the wave's committed manifest alone: the
// manifest goes to a copy, so workers running in parallel never edit the same waves/wave-NN.json.
// The map files (public/private/camphawk/maps/ridb-<id>.json) are rewritten as usual; the copy's
// entries are what the orchestrator merges into the manifest.
//
//   NODE_USE_ENV_PROXY=1 node studio/campground-maps/rebuild-aside.mjs <ridb-dir> <manifest-copy-dir> <id…>
//
// Each id's wave is found from specs/wave-NN.json (the first spec that lists it).
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { buildWave } from "./build-wave.mjs";

const [ridbDir, outDir, ...ids] = process.argv.slice(2);
if (!ridbDir || !outDir || !ids.length) { console.error("usage: rebuild-aside.mjs <ridb-dir> <manifest-copy-dir> <id…>"); process.exit(1); }
const SPECS = join(import.meta.dirname, "specs");
const WAVES = join(import.meta.dirname, "../../public/private/camphawk/maps/waves");
const specs = readdirSync(SPECS).filter((f) => /^wave-\d+\.json$/.test(f)).sort();
const byWave = new Map();
for (const id of ids) {
  const f = specs.find((s) => JSON.parse(readFileSync(join(SPECS, s), "utf8")).campgrounds?.some((c) => String(c.id ?? c.facilityId ?? c) === id) || readFileSync(join(SPECS, s), "utf8").includes(`"${id}"`));
  if (!f) { console.error(`${id}: in no wave spec`); process.exit(1); }
  byWave.set(f, [...(byWave.get(f) ?? []), id]);
}
mkdirSync(outDir, { recursive: true });
for (const [f, only] of byWave) {
  const spec = JSON.parse(readFileSync(join(SPECS, f), "utf8")), n = spec.drawn.wave;
  const name = `wave-${String(n).padStart(2, "0")}.json`;
  const copy = join(outDir, name);
  if (!existsSync(copy)) copyFileSync(join(WAVES, name), copy);
  await buildWave({ ridbDir, specFile: join(SPECS, f), manifestFile: copy, only, osm: process.env.OSM_FROM ?? (spec.drawn?.osm === "api" ? "auto" : "extract") }); // as build-wave.mjs: Alaska and Hawaii waves read the API
}
