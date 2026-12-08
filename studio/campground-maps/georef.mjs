// Georeferencing a booking portal's campground picture (Arizona State Parks' UseDirect pictures:
// each unit has a pixel position on Facility.FacilityImageVBT, and no coordinates). A person picks
// control points: the same feature (a road junction, a loop's end, a building corner) in the
// picture (pixels) and over the NAIP photo (map metres, read off aerial-grid.mjs's grid). The fit
// maps every unit's pixel to the ground; each control point's residual and a held-out
// (leave-one-out) error say how far to trust it. Positions from a picture are APPROXIMATE until
// checked over the photo, and the map says so (the owner, 2026-12-08).
//
//   node studio/campground-maps/georef.mjs frame <lon> <lat> <half-width-m> <out.json>
//     → a blank map (frame + bbox only) to render with aerial-grid.mjs and read control points off
//   node studio/campground-maps/georef.mjs fit <control.json>
//     → residuals, held-out errors, and the units placed (control.json format below)
//
// control.json: { "frameMap": "<blank map from `frame`>", "model": "affine" | "projective",
//   "points": [{ "name": "entrance junction", "px": [x, y], "m": [x, y] }, …],   (≥4, spread out)
//   "checks": [ …same shape, NOT used in the fit… ] }
import { readFileSync, writeFileSync } from "node:fs";
import { makeGeo } from "./geo.mjs";

/** Solve a small dense linear system (Gaussian elimination with partial pivoting). */
function solve(A, b) {
  const n = A.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) throw new Error("control points are degenerate (all in a line?)");
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
/** Least squares: the normal equations (fine for a handful of well-spread points). */
function lsq(rows, rhs) {
  const n = rows[0].length;
  const AtA = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => rows.reduce((a, r) => a + r[i] * r[j], 0)));
  const Atb = Array.from({ length: n }, (_, i) => rows.reduce((a, r, k) => a + r[i] * rhs[k], 0));
  return solve(AtA, Atb);
}

/**
 * Fit pixel → metres. affine: 6 parameters (≥3 points; scale, rotation, shear, shift);
 * projective: 8 (≥4 points; also a picture drawn in perspective). Returns a function.
 * Pure, tested (scripts/campground-maps-usd.test.mts).
 */
export function fitTransform(points, model = "affine") {
  if (model === "affine") {
    if (points.length < 3) throw new Error("an affine fit needs at least 3 control points");
    const rows = points.map(({ px: [x, y] }) => [x, y, 1]);
    const a = lsq(rows, points.map((p) => p.m[0])), b = lsq(rows, points.map((p) => p.m[1]));
    return ([x, y]) => [a[0] * x + a[1] * y + a[2], b[0] * x + b[1] * y + b[2]];
  }
  if (model === "projective") {
    if (points.length < 4) throw new Error("a projective fit needs at least 4 control points");
    const rows = [], rhs = [];
    for (const { px: [x, y], m: [u, v] } of points) {
      rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); rhs.push(u);
      rows.push([0, 0, 0, x, y, 1, -v * x, -v * y]); rhs.push(v);
    }
    const h = lsq(rows, rhs);
    return ([x, y]) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
  }
  throw new Error(`unknown model ${model}`);
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

/** Residual at every control point, each point's error when it is left out of the fit, and the
    error at independent check points (never in the fit). Metres. Pure, tested. */
export function fitReport(points, checks = [], model = "affine") {
  const f = fitTransform(points, model);
  const residuals = points.map((p) => ({ name: p.name, m: Math.round(dist(f(p.px), p.m) * 10) / 10 }));
  const min = model === "affine" ? 3 : 4;
  const heldOut = points.length > min ? points.map((p, i) => ({ name: p.name, m: Math.round(dist(fitTransform(points.filter((_, j) => j !== i), model)(p.px), p.m) * 10) / 10 })) : [];
  const checked = checks.map((p) => ({ name: p.name, m: Math.round(dist(f(p.px), p.m) * 10) / 10 }));
  return { f, residuals, heldOut, checks: checked, medianHeldOutM: median(heldOut.map((r) => r.m)), maxHeldOutM: heldOut.length ? Math.max(...heldOut.map((r) => r.m)) : null, medianCheckM: median(checked.map((r) => r.m)) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === "frame") {
    const [lon, lat, half, out] = [Number(args[0]), Number(args[1]), Number(args[2]), args[3]];
    const k = half / 111000;
    const g = makeGeo([[lon - k / Math.cos((lat * Math.PI) / 180), lat - k], [lon + k / Math.cos((lat * Math.PI) / 180), lat + k]], 0);
    writeFileSync(out, JSON.stringify({ facilityId: "georef-frame", name: `georef frame ${lat},${lon}`, frame: g.frame, bbox: g.bboxArr.map((v) => Math.round(v * 1e6) / 1e6), roads: [], sites: [], pois: [], lat0lon0: [lon, lat] }) + "\n");
    console.log(out, g.frame);
  } else if (cmd === "fit") {
    const spec = JSON.parse(readFileSync(args[0], "utf8"));
    const r = fitReport(spec.points, spec.checks ?? [], spec.model ?? "affine");
    console.log(JSON.stringify({ residuals: r.residuals, heldOut: r.heldOut, checks: r.checks, medianHeldOutM: r.medianHeldOutM, maxHeldOutM: r.maxHeldOutM, medianCheckM: r.medianCheckM }, null, 1));
  } else {
    console.error("usage: georef.mjs frame <lon> <lat> <half-m> <out.json> | fit <control.json>");
    process.exit(1);
  }
}
