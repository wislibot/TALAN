/**
 * Selection rules for the trail catalogue. Each candidate collects every rule it fails
 * (not just the first), so the discovery report can show what each rule removes and
 * what a threshold change would bring back.
 *
 * Rules are either hard (never overridden) or soft (waived for a candidate that
 * inherits an agency id, so a matched trail cannot fall out of the catalogue on a
 * length or naming technicality and strand the saved trails that point at it).
 */
import { SegmentGrid, densify } from './geo.mjs';
import { nameKey } from './names.mjs';

export const HARD = new Set(['no-geometry', 'outside-taiwan', 'road-walk', 'container', 'duplicate']);

function any(re, s) {
  return re.some((r) => r.test(s));
}

/** Point used for the Taiwan test during discovery: mid-vertex of the longest way. */
export function representativePoint(ways) {
  const longest = ways.reduce((a, b) => (b.lengthM > a.lengthM ? b : a));
  return longest.coords[longest.coords.length >> 1];
}

export function relationReasons(c, cfg, locate) {
  const r = [];
  const s = cfg.select.relations;
  if (c.ways.length === 0) r.push(c.childIds.length ? 'container' : 'no-geometry');
  else {
    if (!locate(representativePoint(c.ways)).inTaiwan) r.push('outside-taiwan');
    if (c.own.footShare < s.minFootShare) r.push('road-walk');
    if (c.own.lengthM < s.minLengthM) r.push('short');
  }
  if (s.requireName && !c.name) r.push('unnamed');
  return r;
}

export function groupReasons(g, cfg, locate, genericKeys) {
  const r = [];
  const s = cfg.select.wayGroups;
  const deny = s.denyNamePatterns.map((p) => new RegExp(p));
  const keywords = s.trailKeywords;
  if (!locate(representativePoint(g.ways)).inTaiwan) r.push('outside-taiwan');
  if (g.own.lengthM < s.minLengthM) r.push('short');
  if (any(deny, g.name)) r.push('non-trail-name');
  if (genericKeys.has(g.key)) r.push('generic-name');
  const trackOnly = g.highways.every((h) => h === 'track');
  if (trackOnly && !keywords.some((k) => g.name.includes(k))) r.push('track-without-trail-name');
  return r;
}

/**
 * Names that recur as many separate trails across several counties are labels, not
 * names (艱難路線, 無障礙坡道, 保線路): a picker full of identical rows helps nobody.
 */
export function genericNameKeys(groups, cfg, locate) {
  const s = cfg.select.wayGroups;
  const byKey = new Map();
  for (const g of groups) {
    if (!byKey.has(g.key)) byKey.set(g.key, { n: 0, counties: new Set() });
    const e = byKey.get(g.key);
    e.n++;
    const where = locate(representativePoint(g.ways));
    if (where.county) e.counties.add(where.county);
  }
  const out = new Set();
  for (const [k, e] of byKey) if (e.n >= s.genericMinGroups && e.counties.size >= s.genericMinCounties) out.add(k);
  return out;
}

/**
 * Overlap-based de-duplication among kept candidates. `a` duplicates `b` when at least
 * `minOverlap` of `a` lies within `toleranceM` of `b`. Mutual duplicates are variants of
 * one trail (keep the longer); a one-way duplicate that is a way group is dropped in
 * favour of the relation or longer group that already carries it.
 */
export function findDuplicates(kept, cfg) {
  const { toleranceM, minOverlap, sampleStepM } = cfg.select.dedupe;
  const grid = new SegmentGrid(0.01);
  kept.forEach((c, i) => c.ways.forEach((w) => grid.addLine(i, w.coords)));
  const overlap = kept.map((c) => {
    const pts = c.ways.flatMap((w) => densify(w.coords, sampleStepM));
    const hits = new Map();
    for (const p of pts) for (const [j, d] of grid.nearest(p, toleranceM)) if (d <= toleranceM) hits.set(j, (hits.get(j) ?? 0) + 1);
    const out = new Map();
    for (const [j, n] of hits) if (kept[j] !== c) out.set(j, n / pts.length);
    return out;
  });
  const dup = new Map();
  const variants = [];
  kept.forEach((c, i) => {
    for (const [j, f] of overlap[i]) {
      if (f < minOverlap) continue;
      const back = overlap[j].get(i) ?? 0;
      const other = kept[j];
      if (back >= minOverlap) {
        // Variants of one trail: keep the longer; on a tie a relation over a way group, then
        // the older (lower-id) object, so exactly one of an identical pair survives.
        const tie = c.own.lengthM === other.own.lengthM;
        const rank = (x) => (x.kind === 'relation' ? 1 : 0);
        const keepI = c.own.lengthM > other.own.lengthM || (tie && rank(c) > rank(other)) || (tie && rank(c) === rank(other) && c.id < other.id);
        if (!keepI && !dup.has(c.osmId)) {
          dup.set(c.osmId, other.osmId);
          variants.push([c.osmId, other.osmId, f, back]);
        }
      } else if (c.kind === 'wayGroup') {
        // Contained in a bigger trail that already carries it.
        if (!dup.has(c.osmId)) dup.set(c.osmId, other.osmId);
      }
    }
  });
  return { dup, variants };
}

export { nameKey };
