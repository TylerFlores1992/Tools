// The trial for campgrounds State Parks has no points for (owner, 2026-12-08: booking sites' map
// pictures may be used): fit ReserveCalifornia's own map picture to the aerial photo with control
// points a person can see in both, carry RC's unit pixel positions across, and measure the error
// at control points held out of the fit. Positions made this way are approximate, and labelled so.
//
//   NODE_USE_ENV_PROXY=1 node studio/campground-maps/csp-georef.mjs georef/<key>.json [--trace]
//
// A georef file (studio/campground-maps/georef/<key>.json):
//   { "key": "…", "facility": 123, "image": "…jpg (RC's)", "photo": "USDA NAIP …",
//     "control": [{ "px": [x, y], "at": [lon, lat], "what": "road fork by the entrance" }, …] }
// px are pixels on RC's picture (as RC's unit MapInfo counts them), at is read off NAIP.
// The fit is a similarity (scale, rotation, shift: 4 numbers), the shape a drawn-to-scale map
// keeps; an affine (6) is reported beside it. The error is leave-one-out: each control point is
// predicted by the fit of all the others, and its distance from where the photo shows it counted.
// With --trace it writes traces/csp-<key>.json: every RC unit placed (`sites`), `sitesFrom` saying
// where the positions came from (the build credits them as approximate).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { rcArea } from "./csp.mjs";

const mPerDeg = (lat) => [111320 * Math.cos((lat * Math.PI) / 180), 110540];

/** Least squares: a similarity [a, b, tx, ty] with x' = a x - b y + tx, y' = b x + a y + ty. */
export function fitSimilarity(src, dst) {
  const n = src.length, mx = src.reduce((s, p) => s + p[0], 0) / n, my = src.reduce((s, p) => s + p[1], 0) / n;
  const ux = dst.reduce((s, p) => s + p[0], 0) / n, uy = dst.reduce((s, p) => s + p[1], 0) / n;
  let sxx = 0, sab = 0, sba = 0;
  for (let i = 0; i < n; i++) {
    const x = src[i][0] - mx, y = src[i][1] - my, X = dst[i][0] - ux, Y = dst[i][1] - uy;
    sxx += x * x + y * y; sab += x * X + y * Y; sba += x * Y - y * X;
  }
  const a = sab / sxx, b = sba / sxx;
  return (p) => [a * (p[0] - mx) - b * (p[1] - my) + ux, b * (p[0] - mx) + a * (p[1] - my) + uy];
}
/** Least squares affine (needs 3+ points). */
export function fitAffine(src, dst) {
  // Normal equations for [x y 1] · [p q r] = X (and Y).
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
  for (let i = 0; i < src.length; i++) {
    const v = [src[i][0], src[i][1], 1];
    for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) M[r][c] += v[r] * v[c]; bx[r] += v[r] * dst[i][0]; by[r] += v[r] * dst[i][1]; }
  }
  const solve = (A, b) => {
    const m = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < 3; c++) {
      const p = m.slice(c).reduce((best, row, i) => (Math.abs(row[c]) > Math.abs(m[best][c]) ? i + c : best), c);
      [m[c], m[p]] = [m[p], m[c]];
      for (let r = 0; r < 3; r++) if (r !== c) { const f = m[r][c] / m[c][c]; for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k]; }
    }
    return m.map((row, i) => row[3] / row[i][i]);
  };
  const [p, q, r] = solve(M, bx), [s, t, u] = solve(M, by);
  return (pt) => [p * pt[0] + q * pt[1] + r, s * pt[0] + t * pt[1] + u];
}

/** Leave-one-out errors (m) of a fit over control points in local metres. */
export function leaveOneOut(src, dst, fit) {
  return src.map((_, i) => {
    const f = fit(src.filter((_, j) => j !== i), dst.filter((_, j) => j !== i));
    const [x, y] = f(src[i]);
    return Math.hypot(x - dst[i][0], y - dst[i][1]);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2];
  const g = JSON.parse(readFileSync(file, "utf8"));
  if (g.control.length < 4) throw new Error("at least four control points");
  const lat0 = g.control.reduce((s, c) => s + c.at[1], 0) / g.control.length, lon0 = g.control.reduce((s, c) => s + c.at[0], 0) / g.control.length;
  const [kx, ky] = mPerDeg(lat0);
  const toM = ([lon, lat]) => [(lon - lon0) * kx, (lat0 - lat) * ky];
  const toDeg = ([x, y]) => [Math.round((lon0 + x / kx) * 1e7) / 1e7, Math.round((lat0 - y / ky) * 1e7) / 1e7];
  // Image y runs down, like the local y (south), so no flip.
  const src = g.control.map((c) => c.px), dst = g.control.map((c) => toM(c.at));
  const r1 = (v) => Math.round(v * 10) / 10;
  const stats = (e) => { const s = [...e].sort((a, b) => a - b); return { medianM: r1(s[s.length >> 1]), maxM: r1(s.at(-1)), eachM: e.map(r1) }; };
  const sim = stats(leaveOneOut(src, dst, fitSimilarity));
  const aff = g.control.length >= 5 ? stats(leaveOneOut(src, dst, fitAffine)) : null;
  console.log(JSON.stringify({ key: g.key, controlPoints: g.control.length, similarity: sim, affine: aff }, null, 1));
  if (process.argv.includes("--trace")) {
    const area = await rcArea(g.facility);
    const f = fitSimilarity(src, dst);
    const sites = area.pixels.filter((p) => !/hike|boat/i.test(area.units.find((u) => u.code === p.code)?.name ?? "")).map((p) => ({ name: p.code, at: toDeg(f([p.x + (p.w ?? 0) / 2, p.y + (p.h ?? 0) / 2])) }));
    const trace = { version: 1, map: `csp-${g.key}`, traced: new Date().toISOString().slice(0, 10), by: g.by ?? "CampHawk (session)", photo: g.photo, roads: [], points: [], sites,
      sitesFrom: `ReserveCalifornia's campground map, fitted to the aerial photo at ${g.control.length} control points (similarity; held-out error median ${sim.medianM} m, worst ${sim.maxM} m)`,
      note: `Every site placed from RC's map picture (${g.image}); approximate until checked over the photo. ${g.note ?? ""}`.trim() };
    const out = join(import.meta.dirname, "traces", `csp-${g.key}.json`);
    writeFileSync(out, JSON.stringify(trace, null, 1) + "\n");
    console.log(`wrote ${out} (${sites.length} sites)`);
  }
}
