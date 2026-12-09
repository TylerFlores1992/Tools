// A state's batch of UseDirect maps as a wave manifest the review page can read (the same entry
// shape as a Recreation.gov or ReserveCalifornia wave: build-wave.mjs entryOf), from the built maps.
//
//   node studio/campground-maps/usd-manifest.mjs <spec.json> MO [NV WY]
//   → public/private/camphawk/maps/waves/usd-<state>.json
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { entryOf } from "./build-wave.mjs";
import { PORTALS } from "./usd.mjs";

const MAPS = join(import.meta.dirname, "../../public/private/camphawk/maps");

export function manifestOf(spec, st, readMap) {
  const cgs = spec.campgrounds.filter((c) => c.state === st);
  const entries = cgs.map((c) => {
    const id = `usd-${c.key}`;
    const map = readMap(id);
    if (!map) return { id, name: c.name, agency: PORTALS[st].name, state: st, recArea: c.name.split(":")[0], error: "not built" };
    return { ...entryOf({ id, state: st, recArea: c.name.split(":")[0] }, map, map.qa), review: map.review };
  });
  const count = (v) => entries.filter((e) => e.verdict === v).length;
  return {
    wave: `usd-${st.toLowerCase()}`,
    provider: "usedirect",
    built: spec.built ?? new Date().toISOString().slice(0, 10),
    drawn: {
      count: entries.length,
      export: `${PORTALS[st].name} booking site (${PORTALS[st].site}): its facility list and each facility's unit list, read ${spec.read ?? "2026-12-08"}`,
      order: "Every web-bookable overnight facility in the state, one map a park, or a map a cluster of areas where a park's sites spread over more than 4 km (usd-plan.mjs). Day use, shelters, picnic areas, weddings, rentals, backcountry and dispersed areas left out.",
    },
    notBuilt: spec.notBuilt?.[st] ?? [],
    summary: { ready: count("ready"), review: count("review"), notDrawn: count("not-drawn"), failed: entries.filter((e) => e.error).length, units: entries.reduce((n, e) => n + (e.metrics?.sites ?? 0), 0) },
    entries,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [specFile, ...states] = process.argv.slice(2);
  const spec = JSON.parse(readFileSync(specFile, "utf8"));
  const readMap = (id) => (existsSync(join(MAPS, `${id}.json`)) ? JSON.parse(readFileSync(join(MAPS, `${id}.json`), "utf8")) : null);
  mkdirSync(join(MAPS, "waves"), { recursive: true });
  for (const st of states) {
    const m = manifestOf(spec, st, readMap);
    writeFileSync(join(MAPS, "waves", `usd-${st.toLowerCase()}.json`), JSON.stringify(m) + "\n");
    console.log(st, JSON.stringify(m.summary));
  }
}
