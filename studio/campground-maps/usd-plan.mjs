// Plans a state's whole batch of UseDirect campground maps (usd-3: MO, NV, WY) from the portal's
// own facility list: every web-bookable overnight facility (not day use, shelters, picnic areas,
// weddings, rentals or backcountry), grouped into one map per park, or per cluster of areas when a
// park's sites spread too far for one frame. Reads the cached grids only (usd.mjs; fetch them first,
// one request at a time). Writes the campgrounds into a spec build-usd.mjs reads.
//
//   node studio/campground-maps/usd-plan.mjs <spec.json> MO NV WY
//
// Pilot maps (specs/usd-1.json) keep their key and loop names, with every overnight facility added.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { facilities, placedUnits, places, units } from "./usd.mjs";

/** Facilities that aren't campgrounds a camper books for the night (names; the type flag is below). */
export const NOT_OVERNIGHT = /shelter|pavilion|day.?use|picnic|ramada|wedding|parking|beach chair|back.?country|stockade/i;
/** FacilityBehaviourType: 2 weddings/rentals, 3 day use, 4 rentals (read off the lists, 2026-12-08). */
const NOT_OVERNIGHT_TYPE = new Set([2, 3, 4]);
const NOT_DRAWN = /shelter|pavilion|day.?use|parking|hike.?in|boat.?in|backpack|wedding|hunt|stall|banquet|meeting|amphithea/i;
/** One map's sites fit this box (m). The frame stops at 5 km (build.mjs), but a 3.6 km map of two
    corners and empty land between (Guernsey, first try) is no use to a camper: 3 km. */
export const ONE_MAP_M = 3000;
/** Facilities kept on a map of their own, by the first look: a part that can't be checked mustn't
    hold back the rest of the park's map. */
const APART = {
  MO: { 1021: { key: "200s", name: "sites 200-338", why: "St. Francois sites 200-338 sit in an open field with no pad or lane on the NAIP photo (newer than the photo?); sites 1-110 check out (usd-3 first look, 2026-12-08)" } },
};
/** Areas closer than this (nearest sites, m) stay on one map when the park is split. */
const LINK_M = 1500;

const slug = (s) => s.toLowerCase().replace(/state (park|recreation area|historic (site|park)|archaeological site)|memorial|sp and shs|\bsp\b/g, "").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 110540);
const boxM = (pts) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return Math.max(dist([Math.min(...xs), ys[0]], [Math.max(...xs), ys[0]]), dist([xs[0], Math.min(...ys)], [xs[0], Math.max(...ys)]));
};

/** A facility's name as a loop name: no "(sites 1-50)", no trailing "Campground". Pure, tested. */
export function loopName(name) {
  const s = name.replace(/\s*\((sites?|loops?)[^)]*\)/i, "").replace(/^.*\bcampground\s*-\s*/i, "").replace(/\s+campground$/i, "").replace(/\s+/g, " ").trim();
  return s || name.trim();
}

/** Single-linkage groups of areas whose nearest sites are within LINK_M. Pure, tested. */
export function clusterAreas(areas, link = LINK_M) {
  const parent = areas.map((_, i) => i);
  const root = (i) => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < areas.length; i++)
    for (let j = i + 1; j < areas.length; j++)
      if (areas[i].pts.some((a) => areas[j].pts.some((b) => dist(a, b) <= link))) parent[root(i)] = root(j);
  const groups = new Map();
  areas.forEach((a, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), a]));
  return [...groups.values()];
}

/** Merge the two nearest groups (nearest sites within `link`) while their sites still fit one
    map: an over-wide cluster cut into its areas is put back together in pieces. Pure, tested. */
export function mergeWhileFits(groups, max = ONE_MAP_M, link = LINK_M) {
  const gs = groups.map((g) => [...g]);
  const near = (a, b) => Math.min(...a.flatMap((x) => x.pts).flatMap((p) => b.flatMap((y) => y.pts).map((q) => dist(p, q))));
  for (;;) {
    let best = null;
    for (let i = 0; i < gs.length; i++)
      for (let j = i + 1; j < gs.length; j++) {
        if (boxM([...gs[i], ...gs[j]].flatMap((a) => a.pts)) > max) continue;
        const d = near(gs[i], gs[j]);
        if (d <= link && (!best || d < best.d)) best = { i, j, d };
      }
    if (!best) return gs;
    gs[best.i].push(...gs[best.j]);
    gs.splice(best.j, 1);
  }
}

export async function planState(st, night, pilots = []) {
  const P = new Map((await places(st)).map((p) => [p.PlaceId, p]));
  const F = (await facilities(st)).filter((f) => f.AllowWebBooking && P.get(f.PlaceId)?.AllowWebBooking);
  const out = [], notBuilt = [];
  for (const [placeId, park] of P) {
    const areas = [];
    for (const f of F.filter((x) => x.PlaceId === placeId)) {
      if (NOT_OVERNIGHT_TYPE.has(f.FacilityBehaviourType) || NOT_OVERNIGHT.test(f.Name)) { notBuilt.push({ id: f.FacilityId, park: park.Name, name: f.Name, why: "not overnight" }); continue; }
      if (/dispersed/i.test(f.Name)) { notBuilt.push({ id: f.FacilityId, park: park.Name, name: f.Name, why: "dispersed (waits on the dispersed design)" }); continue; }
      const { units: list } = await units(st, f.FacilityId, night);
      const drawn = list.filter((u) => !NOT_DRAWN.test(u.name));
      const { placed } = placedUnits(drawn, [[park.Longitude, park.Latitude]]);
      if (!placed.length) { notBuilt.push({ id: f.FacilityId, park: park.Name, name: f.Name, why: list.length ? `no unit with its own point (${list.length} units)` : "no units" }); continue; }
      areas.push({ id: f.FacilityId, name: f.Name, loop: loopName(f.Name), pts: placed.map((u) => u.at), units: drawn.length });
    }
    if (!areas.length) continue;
    const pilot = pilots.find((c) => c.state === st && c.place === placeId);
    const loopOf = (a) => pilot?.facilities.find((f) => f.id === a.id)?.loop ?? a.loop;
    const whole = boxM(areas.flatMap((a) => a.pts)) <= ONE_MAP_M;
    const apart = APART[st] ?? {};
    const kept = areas.filter((a) => !apart[a.id]);
    let groups = kept.length && boxM(kept.flatMap((a) => a.pts)) <= ONE_MAP_M ? [kept] : clusterAreas(kept);
    groups = mergeWhileFits(groups.flatMap((g) => (boxM(g.flatMap((a) => a.pts)) <= ONE_MAP_M ? [g] : g.map((a) => [a]))));
    groups.sort((a, b) => b.reduce((n, x) => n + x.units, 0) - a.reduce((n, x) => n + x.units, 0));
    groups = [...groups.filter((g) => g.length), ...areas.filter((a) => apart[a.id]).map((a) => [a])];
    const base = pilot?.key ?? `${st.toLowerCase()}-${slug(park.Name)}`;
    groups.forEach((g, i) => {
      const lead = [...g].sort((a, b) => b.units - a.units)[0];
      const own = apart[lead.id];
      const alone = groups.filter((x) => !apart[x[0].id]).length === 1;
      const key = own ? `${base}-${own.key}` : alone || (i === 0 && pilot) ? base : `${base}-${slug(lead.loop)}`;
      const name = own ? `${park.Name}: ${own.name}` : alone ? (pilot?.name ?? park.Name) : `${park.Name}: ${[...new Set(g.map((a) => loopOf(a)))].join(", ")}`;
      out.push({ key, state: st, route: "portal", name, place: placeId, facilities: g.map((a) => ({ id: a.id, loop: loopOf(a) })), units: g.reduce((n, a) => n + a.units, 0), spanM: Math.round(boxM(g.flatMap((a) => a.pts))) });
    });
  }
  const keys = out.map((c) => c.key);
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  if (dup.length) throw new Error(`${st}: two maps would share a key: ${dup.join(", ")}`);
  return { campgrounds: out, notBuilt };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [specFile, ...states] = process.argv.slice(2);
  const spec = existsSync(specFile) ? JSON.parse(readFileSync(specFile, "utf8")) : { version: 1, night: "2027-01-07", campgrounds: [] };
  const pilots = JSON.parse(readFileSync(join(import.meta.dirname, "specs/usd-1.json"), "utf8")).campgrounds;
  spec.notBuilt ??= {};
  for (const st of states) {
    const { campgrounds, notBuilt } = await planState(st, spec.night, pilots);
    const before = new Map(spec.campgrounds.map((c) => [c.key, c]));
    spec.campgrounds = [...spec.campgrounds.filter((c) => c.state !== st), ...campgrounds.map((c) => ({ ...c, ...(before.get(c.key)?.result ? { result: before.get(c.key).result } : {}) }))];
    spec.notBuilt[st] = notBuilt;
    console.log(`${st}: ${campgrounds.length} maps, ${campgrounds.reduce((n, c) => n + c.units, 0)} units; ${notBuilt.length} facilities not built`);
  }
  writeFileSync(specFile, JSON.stringify(spec, null, 1) + "\n");
}
