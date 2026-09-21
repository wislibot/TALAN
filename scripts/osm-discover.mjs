/**
 * Step-1 discovery for the OSM trail dataset: profile the extract, apply the proposed
 * selection rules, cross-walk the 202 agency trails, estimate bundle size, and write a
 * report plus preview GeoJSON for review in QGIS or geojson.io.
 *
 * Run: node --max-old-space-size=8192 scripts/osm-discover.mjs [--pbf <path>]
 * Needs the Geofabrik extract in data/source/osm/ (see README → Data).
 * Writes: data/source/osm/discovery/{report.md,report.json}
 *         data/source/osm/preview.geojson, data/source/osm/preview-dropped.geojson
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildAdmin } from './osm/admin.mjs';
import { absorbIntoRelations, mergeFragments, namedWayGroups, relationCandidates } from './osm/assemble.mjs';
import { extract, lifecycleOf } from './osm/extract.mjs';
import { SegmentGrid, quantiles, simplifyLine } from './osm/geo.mjs';
import { diagnoseAgency } from './osm/diagnose.mjs';
import { matchAgency, parseWktLines } from './osm/match.mjs';
import { sectionOf } from './osm/names.mjs';
import { HARD, findDuplicates, genericNameKeys, groupReasons, relationReasons } from './osm/select.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(readFileSync(join(root, 'scripts/osm-trails.config.json'), 'utf8'));
const srcDir = join(root, cfg.source.dir);
const outDir = join(srcDir, 'discovery');
mkdirSync(outDir, { recursive: true });

const argPbf = process.argv.indexOf('--pbf');
const pbf =
  argPbf > 0
    ? process.argv[argPbf + 1]
    : join(srcDir, readdirSync(srcDir).filter((f) => f.endsWith('.osm.pbf')).sort().at(-1) ?? '');
const log = (...a) => console.log(...a);
const inc = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
const sorted = (m, n = 30) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
const km = (m) => (m / 1000).toFixed(1);

log(`extract: ${pbf}`);
const model = extract(pbf, cfg.extract, log);
const admin = buildAdmin(model);
log(`admin: ${admin.counties.length} TW counties, ${admin.towns.length} townships, ${admin.failed.length} partially assembled`);

// ── Tag usage (all candidate-highway ways, named or not) ──────────────────────
const tagUsage = { highway: new Map(), footway: new Map(), sac_scale: new Map(), access: new Map(), lifecycle: new Map(), trail_visibility: new Map() };
for (const w of model.ways.values()) {
  const h = w.tags.highway;
  if (!cfg.extract.wayHighways.includes(h)) continue;
  const named = w.tags.name ? 'named' : 'unnamed';
  inc(tagUsage.highway, `${h} (${named})`);
  if (h === 'footway') inc(tagUsage.footway, `${w.tags.footway ?? '(none)'} (${named})`);
  inc(tagUsage.sac_scale, w.tags.sac_scale ? `${w.tags.sac_scale}` : '(none)');
  if (w.tags.access) inc(tagUsage.access, w.tags.access);
  const lc = lifecycleOf(w.tags);
  if (lc) inc(tagUsage.lifecycle, lc);
  if (w.tags.trail_visibility) inc(tagUsage.trail_visibility, w.tags.trail_visibility);
}
const network = new Map();
const route = new Map();
for (const id of model.routeIds) {
  const t = model.relations.get(id).tags;
  inc(network, t.network ?? '(none)');
  inc(route, t.route);
}

// ── Candidates and rules ───────────────────────────────────────────────────────
const rels = relationCandidates(model);
for (const c of rels) c.reasons = relationReasons(c, cfg, admin.locate);
const covered = new Set();
for (const c of rels) if (c.reasons.length === 0) for (const w of c.ways) covered.add(w.id);
const grouped = namedWayGroups(model, cfg, covered);
const { excluded: excludedWays, covered: coveredWays } = grouped;
const frag = mergeFragments(grouped.groups, cfg.group.fragmentJoinM);
// Relations that only fail soft rules may absorb pieces too: a 150 m relation plus its
// own loose pieces can become a real trail.
const absorbers = rels.filter((c) => c.name && !c.reasons.some((r) => HARD.has(r)));
const abs = absorbIntoRelations(absorbers, frag.groups, cfg.group.fragmentJoinM);
for (const c of rels) c.reasons = relationReasons(c, cfg, admin.locate);
const groups = abs.groups;
const generic = genericNameKeys(groups, cfg, admin.locate);
for (const g of groups) g.reasons = groupReasons(g, cfg, admin.locate, generic);
const all = [...rels, ...groups];
log(`candidates: ${rels.length} relations, ${groups.length} named-way groups (${frag.merges} fragment merges, ${abs.absorbed.length} absorbed into relations, ${generic.size} generic names)`);

// ── Agency crosswalk ───────────────────────────────────────────────────────────
const agencyRaw = JSON.parse(readFileSync(join(root, 'data/source/TrailList.json'), 'utf8')).Trails;
const agency = agencyRaw.map((t) => ({ id: t.TrailID, name: t.TrailName, lengthM: t.TrailLength, heightM: t.TrailHeight, lines: parseWktLines(t.Geometry) }));
const pool = all.filter((c) => c.ways.length > 0 && !c.reasons.some((r) => r === 'outside-taiwan' || r === 'no-geometry'));
const poolInput = pool.map((c) => ({
  key: c.osmId,
  name: c.name,
  lengthM: c.kind === 'relation' && c.main.lengthM > 0 ? c.main.lengthM : c.own.lengthM,
  lines: c.ways.map((w) => w.coords),
}));
const t0 = Date.now();
const matches = matchAgency(agency, poolInput, cfg.match);
log(`crosswalk: ${Date.now() - t0} ms`);
const matchedByOsm = new Map();
for (const [aid, r] of matches) if (r.status === 'matched') matchedByOsm.set(pool[r.match.ci].osmId, { aid, ...r.match });

// Waive soft rules for matched candidates; hard rules still apply.
for (const c of all) {
  c.match = matchedByOsm.get(c.osmId) ?? null;
  c.waived = c.match ? c.reasons.filter((r) => !HARD.has(r)) : [];
  if (c.match) c.reasons = c.reasons.filter((r) => HARD.has(r));
}
let kept = all.filter((c) => c.reasons.length === 0);
const { dup, variants } = findDuplicates(kept, cfg);
const matchedDuplicates = [];
for (const c of kept) {
  if (!dup.has(c.osmId)) continue;
  if (c.match) matchedDuplicates.push([c.osmId, dup.get(c.osmId), c.match.aid]);
  else c.reasons.push('duplicate');
}
kept = kept.filter((c) => c.reasons.length === 0);
log(`kept: ${kept.length} (${kept.filter((c) => c.kind === 'relation').length} relations, ${kept.filter((c) => c.kind === 'wayGroup').length} way groups)`);

// ── Size estimate (unstitched WKT: slightly pessimistic) ────────────────────────
const MAIN_ROLES_OUT = new Set(['alternative', 'excursion', 'approach', 'connection']);
function wktBytes(ways, tol, dp) {
  const segs = ways.map((w) => simplifyLine(w.coords, tol));
  const body = segs.map((s) => `(${s.map(([x, y]) => `${x.toFixed(dp)} ${y.toFixed(dp)}`).join(',')})`).join(',');
  return { bytes: body.length + 20 + 160, verts: segs.reduce((n, s) => n + s.length, 0) }; // + WKT wrapper and the rest of the JSON record
}
const size = [];
for (const tol of cfg.size.tolerancesM) {
  for (const dp of [6, 5]) {
    let bytes = 0;
    let verts = 0;
    for (const c of kept) {
      const b = wktBytes(c.ways, tol, dp);
      bytes += b.bytes;
      verts += b.verts;
    }
    size.push({ tolM: tol, dp, trails: kept.length, vertices: verts, bytes });
  }
}
const scenarios = cfg.size.scenarios.map((sc) => {
  let bytes = 0;
  let trails = 0;
  for (const c of kept) {
    if (sc.minGroupM && c.kind === 'wayGroup' && !c.match && c.own.lengthM < sc.minGroupM) continue;
    const ways = sc.mainOnly && c.kind === 'relation' ? c.ways.filter((w) => !MAIN_ROLES_OUT.has(w.role)) : c.ways;
    if (ways.length === 0) continue;
    bytes += wktBytes(ways, sc.tolM, sc.dp).bytes;
    trails++;
  }
  return { ...sc, trails, bytes };
});

// ── Facilities estimate ─────────────────────────────────────────────────────────
const f = cfg.facilities;
const poiType = (t) => {
  if (t.highway === 'trailhead') return 'trailhead';
  if (t.amenity === 'shelter') return f.excludeShelterTypes.includes(t.shelter_type) ? null : 'shelter';
  if (t.amenity) return t.amenity;
  if (t.tourism === 'information') return f.informationTypes.includes(t.information) ? 'information' : null;
  return t.tourism;
};
const trailGrid = new SegmentGrid(0.01);
kept.forEach((c, i) => c.ways.forEach((w) => trailGrid.addLine(i, w.coords)));
const perTrail = new Map();
const poiTypes = new Map();
for (const p of model.pois) {
  const type = poiType(p.tags);
  if (!type || type === 'trailhead') continue;
  const near = trailGrid.nearest([p.lon, p.lat], f.radiusM);
  if (near.size === 0) continue;
  const [best] = [...near].sort((a, b) => a[1] - b[1]);
  inc(perTrail, best[0]);
  inc(poiTypes, type);
}
const facilityCount = [...perTrail.values()].reduce((s, n) => s + Math.min(n, f.capPerTrail), 0);
const facilityBytes = facilityCount * 95 + perTrail.size * 40;

// ── Tables for the report ───────────────────────────────────────────────────────
const reasonCounts = (list) => {
  const first = new Map();
  const anyR = new Map();
  for (const c of list) {
    if (c.reasons.length) inc(first, c.reasons[0]);
    for (const r of new Set(c.reasons)) inc(anyR, r);
  }
  return { first: sorted(first), any: sorted(anyR) };
};
const lengthQ = (list) => quantiles(list.map((c) => (c.kind === 'relation' && c.main.lengthM ? c.main.lengthM : c.own.lengthM)), [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99, 1]).map((v) => Math.round(v));
const lengthBins = (list) => {
  const edges = [0, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, Infinity];
  return edges.slice(1).map((e, i) => {
    const n = list.filter((c) => c.own.lengthM >= edges[i] && c.own.lengthM < e).length;
    return [`${edges[i] / 1000}–${e === Infinity ? '∞' : e / 1000} km`, n];
  });
};
const ex = (list, reason, n = 12) =>
  list
    .filter((c) => c.reasons[0] === reason)
    .sort((a, b) => b.own.lengthM - a.own.lengthM)
    .slice(0, n)
    .map((c) => `${c.name ?? '(unnamed)'} [${c.osmId}, ${km(c.own.lengthM)} km${c.kind === 'relation' ? `, foot ${c.own.footShare.toFixed(2)}` : `, ${c.highways.join('+')}`}]`);

const agencyRows = agency.map((a) => {
  const r = matches.get(a.id);
  const p = r.match ?? r.best;
  const c = p ? pool[p.ci] : null;
  return {
    agencyId: a.id,
    agencyName: a.name,
    agencyLengthM: a.lengthM,
    status: r.status,
    cls: p?.cls ?? null,
    osmId: c?.osmId ?? null,
    osmName: c?.name ?? null,
    covA: p ? p.covA.map((v) => +v.toFixed(2)) : null,
    covC: p ? p.covC.map((v) => +v.toFixed(2)) : null,
    nameSim: p ? +p.sim.toFixed(2) : null,
    lengthRatio: p ? +p.lengthRatio.toFixed(2) : null,
    conflict: !!r.conflict,
    tieWith: r.tie ? pool[r.tie.ci].osmId : null,
    alternatives: r.others.slice(0, 3).map((q) => ({ osmId: pool[q.ci].osmId, name: pool[q.ci].name, cls: q.cls, covA75: +q.covA[1].toFixed(2), covC75: +q.covC[1].toFixed(2), sim: +q.sim.toFixed(2) })),
  };
});
const statusCount = new Map();
const clsCount = new Map();
for (const r of agencyRows) {
  inc(statusCount, r.status);
  if (r.status === 'matched') inc(clsCount, r.cls);
}
// Explain every agency trail that did not inherit: is the path in OSM but unnamed, named
// differently, or not mapped at all? Different answers need different fixes.
const toExplain = agency.filter((a) => matches.get(a.id).status !== 'matched');
const t1 = Date.now();
const diagnosis = diagnoseAgency(pbf, toExplain);
log(`diagnosis of ${toExplain.length} unmatched/ambiguous agency trails: ${Date.now() - t1} ms`);
const diagClass = (d) =>
  d.coveredShare < 0.5 ? 'not-mapped' : d.coveredShare < 0.8 ? 'partly-mapped' : d.namedShare < 0.5 ? 'mapped-unnamed' : 'mapped-named-differently';
for (const r of agencyRows) {
  r.section = sectionOf(r.agencyName);
  const d = diagnosis.get(r.agencyId);
  if (d) r.diagnosis = { class: diagClass(d), ...d };
}
const vetoList = (cls) => agencyRows.filter((r) => r.status === 'matched' && r.cls === cls).map((r) => `${r.agencyId} ${r.agencyName} → ${r.osmId} ${r.osmName} (covA75 ${r.covA[1]}, covC75 ${r.covC[1]}, sim ${r.nameSim}, ratio ${r.lengthRatio})`);

const SEEDED = { 'Trail_345040000G_008100': '特富野古道 (seeded day hike)', 'Trail_345040000G_013900': '嘉明湖國家步道 (seeded overnight)' };
const FOCUS = ['嘉明湖', '特富野', '合歡(山)?東峰', '能高越嶺', '玉山'];
const focus = FOCUS.map((q) => ({
  query: q,
  agency: agencyRows.filter((r) => new RegExp(q).test(r.agencyName)).map((r) => `${r.agencyId} ${r.agencyName} → ${r.status}${r.osmId ? ` ${r.osmId} ${r.osmName} (${r.cls})` : ''}`),
  osmKept: kept.filter((c) => new RegExp(q).test(c.name ?? '')).map((c) => `${c.osmId} ${c.name} ${km(c.own.lengthM)} km${c.match ? ` ← ${c.match.aid}` : ''}`),
  osmDropped: all.filter((c) => c.reasons.length && new RegExp(q).test(c.name ?? '')).map((c) => `${c.osmId} ${c.name} ${km(c.own.lengthM)} km [${c.reasons.join(', ')}]`),
}));

// ── Preview GeoJSON ─────────────────────────────────────────────────────────────
const STROKE = { kept: '#2e7d32', dropped: '#9e9e9e', matched: '#1565c0', ambiguous: '#ef6c00', unmatched: '#c62828' };
function osmFeature(c, layer) {
  const lines = c.ways.map((w) => simplifyLine(w.coords, 5).map(([x, y]) => [+x.toFixed(6), +y.toFixed(6)]));
  return {
    type: 'Feature',
    properties: {
      layer,
      osmId: c.osmId,
      kind: c.kind,
      name: c.name,
      lengthM: Math.round(c.own.lengthM),
      mainLengthM: c.kind === 'relation' ? Math.round(c.main.lengthM) : undefined,
      footShare: +c.own.footShare.toFixed(2),
      components: c.own.componentCount,
      network: c.tags?.network,
      route: c.tags?.route,
      highways: c.highways?.join('+'),
      agencyId: c.match?.aid ?? null,
      matchClass: c.match?.cls ?? null,
      reasons: c.reasons.join(', ') || null,
      waived: c.waived?.join(', ') || null,
      stroke: layer === 'osm-kept' ? (c.match ? STROKE.matched : STROKE.kept) : STROKE.dropped,
      'stroke-width': layer === 'osm-kept' ? 3 : 1,
    },
    geometry: lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines },
  };
}
const agencyFeatures = agency.map((a) => {
  const r = agencyRows.find((x) => x.agencyId === a.id);
  return {
    type: 'Feature',
    properties: { layer: 'agency', agencyId: a.id, name: a.name, lengthM: a.lengthM, status: r.status, matchClass: r.cls, osmId: r.osmId, osmName: r.osmName, covA: r.covA?.join('/'), covC: r.covC?.join('/'), nameSim: r.nameSim, stroke: STROKE[r.status], 'stroke-width': 2, 'stroke-opacity': 0.8 },
    geometry: a.lines.length === 1 ? { type: 'LineString', coordinates: a.lines[0] } : { type: 'MultiLineString', coordinates: a.lines },
  };
});
const dropped = all.filter((c) => c.reasons.length && c.ways.length && c.own.lengthM >= 200 && !c.reasons.includes('outside-taiwan'));
writeFileSync(join(srcDir, 'preview.geojson'), JSON.stringify({ type: 'FeatureCollection', features: [...kept.map((c) => osmFeature(c, 'osm-kept')), ...agencyFeatures] }));
writeFileSync(join(srcDir, 'preview-dropped.geojson'), JSON.stringify({ type: 'FeatureCollection', features: dropped.map((c) => osmFeature(c, 'osm-dropped')) }));

// ── Report ──────────────────────────────────────────────────────────────────────
const report = {
  source: { pbf, ...model.header },
  admin: { counties: admin.counties.map((c) => c.name), townships: admin.towns.length, partial: admin.failed },
  tagUsage: Object.fromEntries(Object.entries(tagUsage).map(([k, v]) => [k, sorted(v, 40)])),
  routes: { total: model.routeIds.length, route: sorted(route), network: sorted(network) },
  relations: { total: rels.length, kept: kept.filter((c) => c.kind === 'relation').length, reasons: reasonCounts(rels), lengthQ: lengthQ(rels), bins: lengthBins(rels) },
  wayGroups: { total: groups.length, excludedWays: sorted(excludedWays), coveredWays, fragmentMerges: frag.merges, absorbed: abs.absorbed, generic: [...generic], kept: kept.filter((c) => c.kind === 'wayGroup').length, reasons: reasonCounts(groups), lengthQ: lengthQ(groups), bins: lengthBins(groups) },
  kept: { total: kept.length, lengthQ: lengthQ(kept), bins: lengthBins(kept), matched: kept.filter((c) => c.match).length },
  examples: {
    roadWalk: ex(rels, 'road-walk'), container: ex(rels, 'container'), relShort: ex(rels, 'short'), unnamed: ex(rels, 'unnamed'),
    groupShort: ex(groups, 'short'), nonTrailName: ex(groups, 'non-trail-name', 20), genericName: ex(groups, 'generic-name', 20), trackNoName: ex(groups, 'track-without-trail-name', 20),
    keptGroupsNoKeyword: kept.filter((c) => c.kind === 'wayGroup' && !cfg.select.wayGroups.trailKeywords.some((k) => c.name.includes(k))).sort((a, b) => b.own.lengthM - a.own.lengthM).slice(0, 25).map((c) => `${c.name} [${c.osmId}, ${km(c.own.lengthM)} km, ${c.highways.join('+')}]`),
    duplicates: [...dup].slice(0, 25), variants: variants.slice(0, 25), matchedDuplicates,
  },
  agency: { counts: sorted(statusCount), matchedByClass: sorted(clsCount), veto: { geometry: vetoList('geometry'), superset: vetoList('superset'), medium: vetoList('medium') }, rows: agencyRows },
  diagnosisCounts: sorted(agencyRows.filter((r) => r.diagnosis).reduce((m, r) => inc(m, `${r.status}/${r.diagnosis.class}`) && m, new Map())),
  seeded: Object.entries(SEEDED).map(([id, label]) => ({ id, label, ...agencyRows.find((r) => r.agencyId === id) })),
  focus,
  size,
  scenarios,
  facilities: { byType: sorted(poiTypes), trailsWithAny: perTrail.size, cappedCount: facilityCount, estBytes: facilityBytes },
};
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));

const md = [];
const table = (rows, head) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const pairs = (list) => table(list.map(([k, v]) => [k, v]), ['value', 'count']);
const mb = (b) => (b / 1e6).toFixed(2);
const wayList = (d) => (d?.ways ?? []).slice(0, 3).map((w) => `${w.highway}${w.name ? ` "${w.name}"` : ' (unnamed)'}${w.relations.length ? ` ∈ ${w.relations[0]}` : ''} ${Math.round(w.share * 100)}%`).join('; ');

md.push(`# OSM trail discovery (step 1)\n\nExtract \`${pbf.split(/[\\/]/).pop()}\` — replication timestamp **${model.header.timestamp}**, written by ${model.header.writingProgram}. Generated by \`scripts/osm-discover.mjs\` from \`scripts/osm-trails.config.json\`.\n`);

md.push(`## 1. Tag usage\n\nAll ways with highway=${cfg.extract.wayHighways.join('|')} in the extract, named and unnamed.\n`);
md.push(`### highway\n\n${pairs(report.tagUsage.highway)}\n`);
md.push(`### footway=* (on highway=footway)\n\n${pairs(report.tagUsage.footway.slice(0, 14))}\n`);
md.push(`### sac_scale\n\n${pairs(report.tagUsage.sac_scale.slice(0, 10))}\n`);
md.push(`### access, lifecycle, trail_visibility\n\n${pairs([...report.tagUsage.access.slice(0, 8).map(([k, v]) => [`access=${k}`, v]), ...report.tagUsage.lifecycle.map(([k, v]) => [`lifecycle: ${k}`, v]), ...report.tagUsage.trail_visibility.slice(0, 6).map(([k, v]) => [`trail_visibility=${k}`, v])])}\n`);
md.push(`### Route relations (type=route + route=${cfg.extract.routeValues.join('|')}): ${report.routes.total}\n\n${pairs([...report.routes.route.map(([k, v]) => [`route=${k}`, v]), ...report.routes.network.map(([k, v]) => [`network=${k}`, v])])}\n`);

md.push(`## 2. Candidates and selection rules\n\nEvery candidate records every rule it fails; the tables count the first. **Hard** rules (${[...HARD].join(', ')}) always apply. The rest are **soft** and are waived for a candidate that inherits an agency id, so a matched trail cannot drop out on a length or naming technicality.\n`);
md.push(`### Relations: ${rels.length} → kept ${report.relations.kept}\n\n${table(report.relations.reasons.first.map(([k, v]) => [k, v]), ['rule (first failing)', 'removed'])}\n\nLength (m), q0/10/25/50/75/90/99/100: ${report.relations.lengthQ.join(' / ')}\n`);
for (const [k, label] of [
  ['roadWalk', `road-walk (share of length on foot ways < ${cfg.select.relations.minFootShare})`],
  ['container', 'container (no ways of its own; its children are kept)'],
  ['relShort', `short (< ${cfg.select.relations.minLengthM} m)`],
  ['unnamed', 'unnamed'],
]) md.push(`- **${label}**: ${report.examples[k].slice(0, 8).join('; ') || '—'}`);
md.push(`\n### Named-way groups: ${groups.length} → kept ${report.wayGroups.kept}\n\nExcluded before grouping: ${report.wayGroups.excludedWays.map(([k, v]) => `${k} ${v}`).join(', ')}. Ways already in a kept relation: ${report.wayGroups.coveredWays}. Same-name fragments merged (≤ ${cfg.group.fragmentJoinM} m): ${report.wayGroups.fragmentMerges}. Same-name pieces absorbed into their own relation: ${report.wayGroups.absorbed.length}.\n\n${table(report.wayGroups.reasons.first.map(([k, v]) => [k, v]), ['rule (first failing)', 'removed'])}\n\nLength (m), q0/10/25/50/75/90/99/100: ${report.wayGroups.lengthQ.join(' / ')}\n`);
for (const [k, label] of [
  ['nonTrailName', 'non-trail-name (alleys, numbered roads, farm roads, urban structures, bracketed notes)'],
  ['genericName', `generic-name (same name in ≥ ${cfg.select.wayGroups.genericMinGroups} groups across ≥ ${cfg.select.wayGroups.genericMinCounties} counties)`],
  ['trackNoName', 'track-without-trail-name (highway=track only, no trail keyword)'],
  ['groupShort', `short (< ${cfg.select.wayGroups.minLengthM} m)`],
]) md.push(`- **${label}**: ${report.examples[k].slice(0, 10).join('; ') || '—'}`);
md.push(`\nGeneric names: ${report.wayGroups.generic.join('、')}\n`);
md.push(`Spot-check — kept way groups without a trail keyword: ${report.examples.keptGroupsNoKeyword.slice(0, 15).join('; ')}\n`);
md.push(`Duplicates removed: ${report.examples.duplicates.length} (${report.examples.duplicates.map(([a, b]) => `${a} → ${b}`).join(', ')})\n`);

md.push(`## 3. Expected catalogue: **${kept.length} trails** (${report.kept.matched} inherit an agency id)\n\n${table(report.kept.bins, ['length', 'trails'])}\n\nq0/10/25/50/75/90/99/100 (m): ${report.kept.lengthQ.join(' / ')}\n`);

md.push(`## 4. Agency crosswalk (202 trails)\n\n${pairs(report.agency.counts)}\n\nMatched by class: ${report.agency.matchedByClass.map(([k, v]) => `${k} ${v}`).join(', ')}.\n\nDiagnosis of the rest (every OSM highway within 50 m of the agency line): ${report.diagnosisCounts.map(([k, v]) => `${k} ${v}`).join(', ')}.\n`);
md.push(`### Matched\n\n${table(agencyRows.filter((r) => r.status === 'matched').map((r) => [r.agencyId, r.agencyName, r.cls, `${r.osmId} ${r.osmName}`, r.covA.join('/'), r.covC.join('/'), r.nameSim, r.lengthRatio]), ['agency id', 'agency name', 'class', 'OSM', 'covA 30/75/150', 'covC 30/75/150', 'name sim', 'len ratio'])}\n`);
md.push(`### Ambiguous — review, no id inherited\n\n${table(agencyRows.filter((r) => r.status === 'ambiguous').map((r) => [r.agencyId, r.agencyName, r.cls, `${r.osmId} ${r.osmName}`, r.covA.join('/'), r.covC.join('/'), r.nameSim, r.lengthRatio, r.diagnosis?.class ?? '', r.conflict ? 'conflict' : r.tieWith ? `tie ${r.tieWith}` : '']), ['agency id', 'agency name', 'best class', 'best OSM', 'covA', 'covC', 'name sim', 'len ratio', 'diagnosis', 'note'])}\n`);
md.push(`### Unmatched\n\n${table(agencyRows.filter((r) => r.status === 'unmatched').map((r) => [r.agencyId, r.agencyName, r.diagnosis?.class ?? '', r.diagnosis ? `${r.diagnosis.coveredShare} / ${r.diagnosis.namedShare}` : '', wayList(r.diagnosis)]), ['agency id', 'agency name', 'diagnosis', 'OSM covered / named share', 'OSM ways along it'])}\n`);

md.push(`## 5. Seeded trips and focus trails\n\n${report.seeded.map((x) => `- ${x.id} ${x.label}: **${x.status}** (${x.cls}) → ${x.osmId} ${x.osmName}; covA ${x.covA}, covC ${x.covC}, name ${x.nameSim}, ratio ${x.lengthRatio}`).join('\n')}\n`);
for (const x of focus) md.push(`- **${x.query}** — agency: ${x.agency.join('; ') || '—'} · kept: ${x.osmKept.join('; ') || '—'} · dropped: ${x.osmDropped.slice(0, 4).join('; ') || '—'}`);

md.push(`\n## 6. Size\n\nBudget ${mb(cfg.size.budgetBytes)} MB for trails.json + the facility file. Estimates use unstitched ways plus ~180 B per record, so they run slightly high.\n\n${table(scenarios.map((sc) => [sc.label, sc.trails, mb(sc.bytes), mb(facilityBytes), mb(sc.bytes + facilityBytes), sc.bytes + facilityBytes > cfg.size.budgetBytes ? 'over' : 'ok']), ['scenario', 'trails', 'trails MB', 'facilities MB', 'total MB', 'budget'])}\n\nFacilities within ${f.radiusM} m, ≤ ${f.capPerTrail} per trail: ${facilityCount} points. By type: ${report.facilities.byType.map(([k, v]) => `${k} ${v}`).join(', ')}.\n`);

md.push(`## 7. Preview files\n\n- \`data/source/osm/preview.geojson\` — kept trails (layer=osm-kept; blue inherits an agency id, green is new) and the 202 agency lines (layer=agency; blue matched, orange ambiguous, red unmatched). Simplified at 5 m for viewing.\n- \`data/source/osm/preview-dropped.geojson\` — dropped candidates ≥ 200 m, with \`reasons\`.\n`);
writeFileSync(join(outDir, 'report.md'), md.join('\n'));

// ── Console summary ─────────────────────────────────────────────────────────────
log('\n=== RELATIONS rules (first) ===', JSON.stringify(report.relations.reasons.first));
log('=== WAY GROUPS rules (first) ===', JSON.stringify(report.wayGroups.reasons.first), 'generic:', [...generic].join(' '));
log(`=== KEPT ${kept.length}; length q0/10/25/50/75/90/99/100:`, report.kept.lengthQ.join(' / '));
log('=== AGENCY ===', JSON.stringify(report.agency.counts), 'matched by class', JSON.stringify(report.agency.matchedByClass));
for (const [k, v] of Object.entries(report.agency.veto)) if (v.length) log(`  veto list [${k}]:\n    ${v.join('\n    ')}`);
log('=== SIZE ==='); for (const s of size) log(`  tol ${s.tolM} m, ${s.dp} dp: ${s.vertices} vertices, ${(s.bytes / 1e6).toFixed(2)} MB`);
log('=== SCENARIOS (trails + facilities) ==='); for (const sc of scenarios) log(`  ${sc.label}: ${sc.trails} trails, ${(sc.bytes / 1e6).toFixed(2)} MB + facilities ${(facilityBytes / 1e6).toFixed(2)} MB = ${((sc.bytes + facilityBytes) / 1e6).toFixed(2)} MB ${sc.bytes + facilityBytes > cfg.size.budgetBytes ? 'OVER' : 'ok'}`);
log(`=== FACILITIES === ${JSON.stringify(report.facilities.byType)} capped ${facilityCount} ≈ ${(facilityBytes / 1e6).toFixed(2)} MB`);
log('=== SEEDED ==='); for (const s of report.seeded) log(`  ${s.id} ${s.label}: ${s.status} ${s.cls ?? ''} ${s.osmId ?? ''} ${s.osmName ?? ''} covA=${s.covA} covC=${s.covC} sim=${s.nameSim} ratio=${s.lengthRatio}`);
log('=== FOCUS ==='); for (const x of focus) log(`  ${x.query}\n    agency: ${x.agency.join(' | ')}\n    kept:   ${x.osmKept.join(' | ')}\n    dropped:${x.osmDropped.slice(0, 6).join(' | ')}`);
log(`\nwrote ${join(outDir, 'report.md')}, report.json, preview.geojson, preview-dropped.geojson`);
