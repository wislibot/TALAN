/**
 * Crosswalk from the 202 Forestry Agency trails to OSM candidates.
 *
 * Geometry first, name second. Two coverages per pair:
 *   covA(t) — share of the agency line within t metres of the candidate
 *   covC(t) — share of the candidate within t metres of the agency line
 * Both are needed: covA alone says "the candidate reaches everywhere the agency trail
 * goes", which a 90 km route relation also satisfies for every trail it passes.
 *
 * Agency geometry is coarse (median 75 vertices, some trails 3), so a straight agency
 * segment can sit 100 m+ off a switchbacking OSM path that is the same trail. Hence the
 * wider tolerances, which are only allowed to carry a match together with a strong name.
 *
 * Inheriting an agency id is a one-way door — it attaches people's saved trails and trip
 * reports to a route — so every rule prefers "no match" to "maybe".
 */
import { SegmentGrid, densify, geodesicLength, localFrame, pointSegDist2 } from './geo.mjs';
import { nameSimilarity, sectionOf } from './names.mjs';

/** Parse agency WKT (LINESTRING[ Z] / MULTILINESTRING[ Z]) into `[lon, lat]` lines. */
export function parseWktLines(wkt) {
  if (!wkt) return [];
  const groups = wkt.startsWith('MULTI') ? wkt.match(/\([^()]*\)/g) ?? [] : [wkt.slice(wkt.indexOf('('))];
  const lines = [];
  for (const g of groups) {
    const pts = [];
    for (const tok of g.replace(/[()]/g, '').split(',')) {
      const [x, y] = tok.trim().split(/\s+/).map(Number);
      if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
    }
    if (pts.length >= 2) lines.push(pts);
  }
  return lines;
}

/** Share of `samples` within each tolerance of `lines` (brute force; lines are small). */
function coverageAgainst(samples, lines, tolerances) {
  const frame = localFrame(samples[0]);
  const segs = [];
  for (const l of lines) {
    const p = l.map(frame.project);
    for (let i = 1; i < p.length; i++) segs.push([p[i - 1], p[i]]);
  }
  const hits = tolerances.map(() => 0);
  const tol2 = tolerances.map((t) => t * t);
  for (const s of samples) {
    const q = frame.project(s);
    let best = Infinity;
    for (const [a, b] of segs) {
      const d = pointSegDist2(q, a, b);
      if (d < best) best = d;
      if (best <= tol2[0]) break;
    }
    for (let i = 0; i < tol2.length; i++) if (best <= tol2[i]) hits[i]++;
  }
  return hits.map((h) => h / samples.length);
}

function boxOf(lines) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const l of lines) for (const [x, y] of l) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [w, s, e, n];
}

function samplesOf(lines, step) {
  return lines.flatMap((l) => densify(l, step));
}

/**
 * Classify one agency↔candidate pair. Returns a class and a sort score; classes are
 * ranked: high > medium > review-* > none.
 */
function classify(p, t) {
  const [, a75, a150] = p.covA;
  const [, c75, c150] = p.covC;
  // A whole route covering an agency *section* (能高越嶺道 vs 能高越嶺道：東段) can pass
  // both coverages; the length ratio is what separates "same trail" from "contains it".
  // The ratio uses the agency *geometry* length: its published TrailLength disagrees with
  // its own line often enough (南澳古道 1,500 m published, ~3.5 km drawn) to be useless.
  const sameSize = p.lengthRatio >= t.lengthRatio[0] && p.lengthRatio <= t.lengthRatio[1];
  // A section record (：東段, (支線), -1) may only match an OSM line that *is* that
  // section, which needs near-total overlap both ways. Name evidence cannot carry it:
  // the shared name is the whole trail's, so it points at the whole.
  if (p.agencySection && !p.osmSection) {
    if (sameSize && a75 >= t.geometry.covA && c75 >= t.geometry.covC) return 'geometry';
    if (a75 >= t.partial.covA && p.sim >= t.partial.sim) return 'review-partial';
    if (p.sim >= t.nameOnly.sim && p.nearM <= t.nameOnly.maxDistM) return 'review-name-only';
    return 'none';
  }
  if (sameSize && a75 >= t.high.covA && c75 >= t.high.covC && p.sim >= t.high.sim) return 'high';
  if (sameSize && a150 >= t.medium.covA && c150 >= t.medium.covC && p.sim >= t.medium.sim) return 'medium';
  // Same line, different naming convention (龜山島生態步道 is the path OSM calls
  // 401高地步道). Near-total overlap both ways and a like length, so geometry decides.
  if (sameSize && a75 >= t.geometry.covA && c75 >= t.geometry.covC) return 'geometry';
  // Same name, and OSM maps more of it than the agency drew (聖母登山步道). Only for a
  // whole-trail record: a section (：東段, (支線), -1) inheriting onto the whole is wrong.
  if (!p.agencySection && p.sim >= t.superset.sim && a75 >= t.superset.covA && p.lengthRatio > t.lengthRatio[1] && p.lengthRatio <= t.superset.maxRatio) return 'superset';
  if (a75 >= t.geometryOnly.covA && c75 >= t.geometryOnly.covC) return 'review-geometry-only';
  if (a75 >= t.partial.covA && p.sim >= t.partial.sim) return 'review-partial';
  if (p.sim >= t.nameOnly.sim && p.nearM <= t.nameOnly.maxDistM) return 'review-name-only';
  return 'none';
}

const RANK = { high: 5, geometry: 4.5, medium: 4, superset: 3.5, 'review-geometry-only': 2, 'review-partial': 2, 'review-name-only': 1, none: 0 };
export const CONFIDENT = new Set(['high', 'geometry', 'medium', 'superset']);

/**
 * @param agency     [{ id, name, lengthM, lines }]
 * @param candidates [{ key, name, lengthM, lines }]
 * @param cfg        the `match` config section
 */
export function matchAgency(agency, candidates, cfg) {
  const tol = cfg.tolerancesM; // [30, 75, 150]
  const grid = new SegmentGrid(0.01);
  candidates.forEach((c, i) => c.lines.forEach((l) => grid.addLine(i, l)));

  const pairs = [];
  for (const a of agency) {
    const samples = samplesOf(a.lines, cfg.sampleStepM);
    const agencyGeomM = a.lines.reduce((sum, l) => sum + geodesicLength(l), 0) || 1;
    const agencySection = sectionOf(a.name);
    const hits = new Map();
    const nearest = new Map();
    for (const s of samples) {
      for (const [ci, d] of grid.nearest(s, cfg.searchRadiusM)) {
        const h = hits.get(ci) ?? tol.map(() => 0);
        for (let k = 0; k < tol.length; k++) if (d <= tol[k]) h[k]++;
        hits.set(ci, h);
        if (d < (nearest.get(ci) ?? Infinity)) nearest.set(ci, d);
      }
    }
    // Candidates worth a full two-way comparison: geometrically close, or a strong name
    // match somewhere in the search radius (coarse agency lines can miss by 100 m+).
    for (const [ci, h] of hits) {
      const c = candidates[ci];
      const covA = h.map((n) => n / samples.length);
      const sim = nameSimilarity(a.name, c.name ?? '');
      if (covA[2] < cfg.considerCovA && sim < cfg.thresholds.nameOnly.sim) continue;
      const covC = coverageAgainst(samplesOf(c.lines, cfg.sampleStepM), a.lines, tol);
      const p = { agencyId: a.id, ci, covA, covC, sim, nearM: nearest.get(ci), lengthRatio: c.lengthM / agencyGeomM, agencySection, osmSection: sectionOf(c.name ?? '') };
      p.cls = classify(p, cfg.thresholds);
      p.score = RANK[p.cls] * 10 + covA[1] + covC[1] + p.sim;
      if (p.cls !== 'none') pairs.push(p);
    }
    // Nothing within the search radius: an agency line drawn far off can still name the
    // trail. Look wider on name alone — this can only ever produce a review, not a match.
    if (!pairs.some((q) => q.agencyId === a.id)) {
      const [aw, as, ae, an] = boxOf(a.lines);
      const pad = cfg.nameOnlyFarM / 111000;
      candidates.forEach((c, ci) => {
        const sim = nameSimilarity(a.name, c.name ?? '');
        if (sim < cfg.thresholds.nameOnly.sim) return;
        const [cw, cs, ce, cn] = boxOf(c.lines);
        if (cw > ae + pad || ce < aw - pad || cs > an + pad || cn < as - pad) return;
        pairs.push({ agencyId: a.id, ci, covA: [0, 0, 0], covC: [0, 0, 0], sim, nearM: null, lengthRatio: c.lengthM / agencyGeomM, agencySection, cls: 'review-name-only', score: 10 + sim });
      });
    }
  }

  // One-to-one: best pairs first; an agency id and a candidate are each used at most once.
  pairs.sort((x, y) => y.score - x.score);
  const takenA = new Set();
  const takenC = new Set();
  const result = new Map(agency.map((a) => [a.id, { status: 'unmatched', best: null, others: [] }]));
  for (const p of pairs) {
    const r = result.get(p.agencyId);
    if (r.best === null) r.best = p;
    else r.others.push(p);
    if (takenA.has(p.agencyId)) continue;
    if (!CONFIDENT.has(p.cls)) continue;
    if (takenC.has(p.ci)) {
      r.conflict = true;
      continue;
    }
    // A near-tie with a different candidate means we cannot tell them apart: review.
    const rival = pairs.find((q) => q !== p && q.agencyId === p.agencyId && q.ci !== p.ci && CONFIDENT.has(q.cls) && p.score - q.score < cfg.tieMargin);
    if (rival) {
      r.tie = rival;
      continue;
    }
    takenA.add(p.agencyId);
    takenC.add(p.ci);
    r.status = 'matched';
    r.match = p;
  }
  for (const r of result.values()) {
    if (r.status !== 'matched' && r.best) r.status = 'ambiguous';
  }
  return result;
}
