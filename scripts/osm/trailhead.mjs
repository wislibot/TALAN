/**
 * Which end of a trail is the trailhead. OSM does not promise way order or direction, and
 * the app reads coordinates[0] as the trailhead in three places (TRAIL_POINTS, directions,
 * RouteLayer's start marker), so the build decides and orients the line accordingly.
 *
 * Rules, first decisive one wins:
 *   1. trailhead-node — a highway=trailhead node near exactly one end
 *   2. from-to        — the relation's from/to names a place near one end
 *   3. road           — one end is clearly nearer a drivable road or car park
 *   4. dem            — the lower end (you usually start at the bottom)
 * A closed loop has one end; its start is kept ("loop").
 */
import { haversine } from './geo.mjs';
import { nameSimilarity } from './names.mjs';

/** Distance from `pt` to the nearest of `points` (plain array scan over a prefiltered list). */
function nearestDist(pt, points) {
  let best = Infinity;
  for (const p of points) {
    const d = haversine(pt, p);
    if (d < best) best = d;
  }
  return best;
}

/**
 * A lookup of POIs by coarse cell, so each trail end only compares against its
 * neighbourhood instead of every trailhead and car park in Taiwan.
 */
export function pointIndex(items, cellDeg = 0.02) {
  const cells = new Map();
  const k = (lon, lat) => `${Math.floor(lon / cellDeg)}:${Math.floor(lat / cellDeg)}`;
  for (const it of items) {
    const key = k(it.lon, it.lat);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(it);
  }
  return {
    around([lon, lat]) {
      const cx = Math.floor(lon / cellDeg);
      const cy = Math.floor(lat / cellDeg);
      const out = [];
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) out.push(...(cells.get(`${cx + dx}:${cy + dy}`) ?? []));
      return out;
    },
  };
}

function nameMatches(text, items, pt, radiusM) {
  if (!text) return false;
  return items.some((it) => it.name && haversine(pt, [it.lon, it.lat]) <= radiusM && nameSimilarity(text, it.name) >= 0.8);
}

/**
 * @param start, end  trunk ends `[lon, lat]`
 * @param ctx         { trailheads, named, parking: pointIndex, roads, elevation, cfg, tags }
 * @returns { reverse: boolean, rule: string, evidence: object }
 */
export function chooseTrailhead(start, end, ctx) {
  const c = ctx.cfg;
  // All the evidence for both ends, gathered up front so the report can show why a
  // rule fired — or why none did. Infinity (nothing within range) is reported as null.
  const at = (pt) => {
    const road = ctx.roads.distance(pt);
    return {
      th: nearestDist(pt, ctx.trailheads.around(pt).map((t) => [t.lon, t.lat])),
      road: road.any,
      major: road.major,
      park: nearestDist(pt, ctx.parking.around(pt).map((p) => [p.lon, p.lat])),
      h: ctx.elevation(pt),
    };
  };
  const S = at(start);
  const E = at(end);
  const r = (v) => (Number.isFinite(v) ? Math.round(v) : null);
  const evidence = { S: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, r(v)])), E: Object.fromEntries(Object.entries(E).map(([k, v]) => [k, r(v)])) };
  const decide = (reverse, rule) => ({ reverse, rule, evidence });

  if (haversine(start, end) <= c.loopM) return decide(false, 'loop');

  // 1. An explicit trailhead node.
  const nearS = S.th <= c.trailheadNodeM;
  const nearE = E.th <= c.trailheadNodeM;
  if (nearS !== nearE) return decide(nearE, 'trailhead-node');

  // 2. The relation's own from/to.
  const from = ctx.tags?.from;
  const to = ctx.tags?.to;
  if (from || to) {
    const namedS = ctx.named.around(start);
    const namedE = ctx.named.around(end);
    const fS = nameMatches(from, namedS, start, c.fromToM);
    const fE = nameMatches(from, namedE, end, c.fromToM);
    const tS = nameMatches(to, namedS, start, c.fromToM);
    const tE = nameMatches(to, namedE, end, c.fromToM);
    if (fS !== fE) return decide(fE, 'from-to');
    if (tS !== tE) return decide(tS, 'from-to');
  }

  // 3. The end you can drive to (a road or a car park).
  const rS = Math.min(S.road, S.park);
  const rE = Math.min(E.road, E.park);
  if (Math.min(rS, rE) <= c.roadM && Math.abs(Math.min(rS, c.roadM + 1) - Math.min(rE, c.roadM + 1)) >= c.roadMinDiffM) {
    return decide(rE < rS, 'road');
  }

  // 4. The lower end.
  if (Number.isFinite(S.h) && Number.isFinite(E.h) && Math.abs(S.h - E.h) >= c.demMinDiffM) return decide(E.h < S.h, 'dem');
  return decide(false, 'unresolved');
}
