/**
 * The build report: what shipped, what was dropped and why, how ids were assigned,
 * size against budget, agency-vs-OSM outliers for inherited ids, and sample trails.
 * Written to data/source/osm/build/ (gitignored); a short summary goes to the console.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { geodesicLength } from './geo.mjs';

const FOCUS = [/嘉明湖/, /特富野/, /合歡(山)?東峰/, /^能高越嶺道$/, /^玉山/];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function describe(t, fac) {
  const r = t.record;
  const f = fac.byTrail.get(r.id) ?? [];
  const verts = t.shipped.reduce((n, p) => n + p.length, 0);
  return {
    id: r.id,
    name: r.name,
    en: r.en,
    alt: r.alt ?? [],
    osm: t.c.osmId + (t.c.aliases?.length ? ` (+${t.c.aliases.join(',')})` : ''),
    lengthM: r.lengthM,
    heightM: r.heightM,
    place: r.place,
    trailhead: t.trailhead.map((v) => +v.toFixed(5)),
    trailheadRule: t.trailheadRule.rule,
    stitch: `${t.st.trunk.source}, ${t.shipped.length} part(s), ${verts} vertices`,
    facilities: `${f.length}${f.length ? `: ${f.slice(0, 5).map((x) => x.name).join('、')}${f.length > 5 ? '…' : ''}` : ''}`,
    agency: t.c.match ? `${t.c.match.aid} (${t.c.match.cls})` : '—',
    desc: r.desc ? `${r.desc.slice(0, 40)}${r.desc.length > 40 ? '…' : ''}` : '—',
  };
}

export function writeBuildReport(ctx) {
  const { cfg, root, pbf, model, cat, built, trails, dropped, thRules, demResult, idStats, idNotes, missingSeeded, fac, bytes, overBudget, agencyRaw, english } = ctx;
  const dir = join(root, cfg.output.reportDir);
  mkdirSync(dir, { recursive: true });
  const mb = (b) => (b / 1e6).toFixed(2);

  // Catalogue-stage drops (first failing rule), for context next to build-stage drops.
  const catDrops = new Map();
  for (const c of cat.all) if (c.reasons.length) catDrops.set(c.reasons[0], (catDrops.get(c.reasons[0]) ?? 0) + 1);

  // Inherited agency ids: compare our figures with the agency's.
  const agencyById = new Map(agencyRaw.map((a) => [a.TrailID, a]));
  const outliers = [];
  const inherited = trails.filter((t) => agencyById.has(t.record.id));
  for (const t of inherited) {
    const a = agencyById.get(t.record.id);
    const agencyGeomM = ctx.agency.find((x) => x.id === a.TrailID).lines.reduce((s, l) => s + geodesicLength(l), 0);
    const ratio = a.TrailLength ? t.record.lengthM / a.TrailLength : null;
    const ratioGeom = agencyGeomM ? t.record.lengthM / agencyGeomM : null;
    const dh = a.TrailHeight != null ? t.record.heightM - a.TrailHeight : null;
    const [lo, hi] = cfg.outliers.lengthRatio;
    const flags = [];
    if (ratio !== null && (ratio < lo || ratio > hi)) flags.push('length');
    if (dh !== null && Math.abs(dh) > cfg.outliers.heightDiffM) flags.push('height');
    if (flags.length) {
      outliers.push({ id: t.record.id, name: t.record.name, agencyName: a.TrailName, cls: t.c.match?.cls, lengthM: t.record.lengthM, agencyLengthM: a.TrailLength, ratio: ratio && +ratio.toFixed(2), agencyGeomM: Math.round(agencyGeomM), ratioGeom: ratioGeom && +ratioGeom.toFixed(2), heightM: t.record.heightM, agencyHeightM: a.TrailHeight, dh, flags: flags.join('+') });
    }
  }

  const rnd = mulberry32(20260920);
  const pool = [...trails];
  const random = [];
  while (random.length < 10 && pool.length) random.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  const focus = FOCUS.flatMap((re) => trails.filter((t) => re.test(t.record.name)));
  const samples = { random: random.map((t) => describe(t, fac)), focus: focus.map((t) => describe(t, fac)) };

  const multi = trails.filter((t) => t.shipped.length > 1).length;
  const fragKm = built.reduce((s, b) => s + b.st.droppedM, 0) / 1000;
  const report = {
    extract: basename(pbf),
    timestamp: model.header.timestamp,
    seconds: Math.round(ctx.seconds),
    counts: {
      candidates: cat.all.length,
      catalogueKept: cat.kept.length,
      stitched: built.length,
      shipped: trails.length,
      catalogueDrops: [...catDrops].sort((a, b) => b[1] - a[1]),
      buildDrops: dropped,
    },
    stitch: { memberOrder: built.filter((b) => b.st.trunk.source === 'member-order').length, graph: built.filter((b) => b.st.trunk.source === 'graph').length, multiPart: multi, fragmentsDroppedKm: +fragKm.toFixed(1) },
    trailheadRules: [...thRules].sort((a, b) => b[1] - a[1]),
    ids: { ...idStats, notes: idNotes, missingSeeded, seeded: cfg.seededTrailIds.map((id) => ({ id, name: trails.find((t) => t.record.id === id)?.record.name ?? null })) },
    size: { ...bytes, budget: cfg.size.budgetBytes, overBudget },
    facilities: fac.stats,
    english,
    dem: { ...demResult, failed: demResult.failed.slice(0, 50) },
    outliers,
    samples,
    trailheads: trails.map((t) => {
      const a = agencyById.get(t.record.id);
      let agencyStart = null;
      if (a) {
        const lines = ctx.agency.find((x) => x.id === a.TrailID).lines;
        const [s0, e0] = [lines[0][0], lines.at(-1).at(-1)];
        const d = (p, q) => Math.hypot((p[0] - q[0]) * 101000, (p[1] - q[1]) * 111000);
        agencyStart = d(t.trailhead, s0) < d(t.trailhead, e0) ? 'agrees' : 'opposite';
      }
      return { id: t.record.id, name: t.record.name, point: t.shipped[0][0], rule: t.trailheadRule.rule, reversed: t.trailheadRule.reverse, evidence: t.trailheadRule.evidence, agencyStart };
    }),
  };
  writeFileSync(join(dir, 'build-report.json'), JSON.stringify(report, null, 2));

  // For QGIS / geojson.io: shipped lines, plus each trailhead coloured by the rule that chose it.
  const RULE_COLOUR = { 'trailhead-node': '#1565c0', 'from-to': '#6a1b9a', road: '#2e7d32', dem: '#ef6c00', loop: '#00838f', manual: '#000000', unresolved: '#c62828' };
  const features = [];
  for (const t of trails) {
    const r = t.record;
    const props = { id: r.id, name: r.name, lengthM: r.lengthM, heightM: r.heightM, place: r.place, agency: t.c.match?.aid ?? null, trailheadRule: t.trailheadRule.rule };
    features.push({ type: 'Feature', properties: { ...props, layer: 'trail', stroke: t.c.match ? '#1565c0' : '#2e7d32', 'stroke-width': 2 }, geometry: t.shipped.length === 1 ? { type: 'LineString', coordinates: t.shipped[0] } : { type: 'MultiLineString', coordinates: t.shipped } });
    features.push({ type: 'Feature', properties: { ...props, layer: 'trailhead', evidence: JSON.stringify(t.trailheadRule.evidence), 'marker-color': RULE_COLOUR[t.trailheadRule.rule], 'marker-size': 'small' }, geometry: { type: 'Point', coordinates: t.shipped[0][0] } });
  }
  writeFileSync(join(dir, 'build-preview.geojson'), JSON.stringify({ type: 'FeatureCollection', features }));

  // Every English name beside its Chinese, for review; fix one in scripts/osm-english.json.
  const tsv = trails.map((t) => [t.record.id, t.record.name, t.record.en, t.enSource].join('\t'));
  writeFileSync(join(dir, 'english-names.tsv'), ['id\tname\ten\tsource', ...tsv].join('\n'));

  const table = (rows, head) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
  const sampleTable = (list) => table(list.map((s) => [s.id, s.name, s.lengthM, s.heightM, s.place, s.trailheadRule, s.stitch, s.facilities, s.agency]), ['id', 'name', 'length m', 'high m', 'place', 'trailhead rule', 'geometry', 'facilities', 'agency']);
  const md = [
    `# OSM trail build\n\n\`${report.extract}\` (${report.timestamp}), ${report.seconds} s.\n`,
    `## Counts\n\n${report.counts.candidates} candidates → ${report.counts.catalogueKept} after selection → ${report.counts.stitched} stitched → **${report.counts.shipped} shipped**.\n`,
    `Selection drops (first rule): ${report.counts.catalogueDrops.map(([k, v]) => `${k} ${v}`).join(', ')}.\n`,
    `Build-stage drops (${dropped.length}):\n\n${dropped.length ? table(dropped.map((d) => [d.osmId, d.name, d.reason]), ['OSM', 'name', 'reason']) : '_none_'}\n`,
    `## Geometry\n\nTrunk from relation member order: ${report.stitch.memberOrder}; from the way graph: ${report.stitch.graph}. Multi-part (branches or separate pieces): ${multi}. Tiny fragments dropped: ${report.stitch.fragmentsDroppedKm} km. Simplified at ${cfg.geometry.simplifyM} m, ${cfg.geometry.decimals} decimals.\n`,
    `Trailhead rule used: ${report.trailheadRules.map(([k, v]) => `${k} ${v}`).join(', ')}.\n`,
    `## Ids\n\nInherited agency ids: ${idStats.inherited}; reused from registry: ${idStats.reused}; new osm ids: ${idStats.minted}; retired rows: ${idStats.retired}.\n\nSeeded trips: ${report.ids.seeded.map((s) => `${s.id} → ${s.name ?? '**MISSING**'}`).join('; ')}.\n\n${idNotes.length ? idNotes.map((n) => `- ${n}`).join('\n') : ''}\n`,
    `## Size\n\ntrails.json ${mb(bytes.trails)} MB + facilities ${mb(bytes.facilities)} MB = **${mb(bytes.total)} MB** (budget ${mb(cfg.size.budgetBytes)} MB)${overBudget ? ' — **OVER**' : ''}.\n`,
    `## Facilities\n\n${fac.stats.afterDedupe} POIs after de-duplication; ${fac.stats.trailsWithAny} trails have at least one; ${fac.stats.dropped} dropped by the per-trail cap. Shipped by type: ${fac.stats.byType.map(([k, v]) => `${k} ${v}`).join(', ')}.\n`,
    `## English\n\nTrail names: ${english.names.osm} from OSM name:en, ${english.names.override} manual, ${english.names.generated} generated (every one is in english-names.tsv). Places: ${english.places}. Facility names: ${english.facilities.osm} from OSM, ${english.facilities.generated} generated. Descriptions: ${english.descriptions.osm} from OSM, ${english.descriptions.override} manual, ${english.untranslated.length} untranslated${english.stale.length ? `, **${english.stale.length} stale** (the Chinese changed since it was translated)` : ''}.${english.unusedOverrides.length ? ` Overrides for ids not shipped: ${english.unusedOverrides.join(', ')}.` : ''}\n\n${english.untranslated.length ? table(english.untranslated.map((u) => [u.id, u.name, u.desc]), ['id', 'name', 'description with no English']) : ''}\n`,
    `## DEM\n\n${demResult.tiles} tiles (z${cfg.dem.zoom}); fetched this run ${demResult.fetched} (${mb(demResult.bytes)} MB); failed ${demResult.failed.length}.\n`,
    `## Outliers against the agency (inherited ids): ${outliers.length} of ${inherited.length}\n\nLength ratio outside ${cfg.outliers.lengthRatio.join('–')} (vs published TrailLength; ratioGeom is vs the agency's own line) or height difference over ${cfg.outliers.heightDiffM} m.\n\n${table(outliers.map((o) => [o.id, o.name, o.agencyName, o.cls, o.lengthM, o.agencyLengthM, o.ratio, o.agencyGeomM, o.ratioGeom, o.heightM, o.agencyHeightM, o.dh, o.flags]), ['id', 'OSM name', 'agency name', 'class', 'len m', 'agency len', 'ratio', 'agency line m', 'ratio (line)', 'high m', 'agency high', 'Δ m', 'flag'])}\n`,
    `## Samples\n\n### 10 random\n\n${sampleTable(samples.random)}\n\n### Focus trails\n\n${sampleTable(samples.focus)}\n`,
  ];
  writeFileSync(join(dir, 'build-report.md'), md.join('\n'));

  const line = (s) => `  ${s.id}  ${s.name} (${s.en})  ${(s.lengthM / 1000).toFixed(2)} km  ↑${s.heightM} m  ${s.place}  [${s.trailheadRule}]  ${s.stitch}  fac ${s.facilities}  ${s.agency !== '—' ? `← ${s.agency}` : ''}${s.alt.length ? `  alt: ${s.alt.join(' / ')}` : ''}`;
  return [
    `\n=== BUILD ${report.extract} (${report.seconds} s) ===`,
    `shipped ${trails.length} (candidates ${report.counts.candidates} → selected ${report.counts.catalogueKept} → stitched ${built.length}); build-stage drops ${dropped.length}: ${[...new Set(dropped.map((d) => d.reason))].map((r) => `${r} ${dropped.filter((d) => d.reason === r).length}`).join(', ') || 'none'}`,
    `trailhead rules: ${report.trailheadRules.map(([k, v]) => `${k} ${v}`).join(', ')}`,
    `ids: inherited ${idStats.inherited}, reused ${idStats.reused}, minted ${idStats.minted}, retired ${idStats.retired}; seeded: ${report.ids.seeded.map((s) => `${s.id}=${s.name ?? 'MISSING'}`).join(', ')}`,
    `size: trails ${mb(bytes.trails)} MB + facilities ${mb(bytes.facilities)} MB = ${mb(bytes.total)} MB / ${mb(cfg.size.budgetBytes)} MB${overBudget ? '  OVER BUDGET' : ''}`,
    `english: names osm ${english.names.osm} / manual ${english.names.override} / generated ${english.names.generated}; descriptions untranslated ${english.untranslated.length}${english.stale.length ? `, STALE ${english.stale.length}` : ''}`,
    `facilities: ${JSON.stringify(fac.stats.byType)}; dem: ${demResult.tiles} tiles, ${demResult.failed.length} failed`,
    `outliers (inherited ids): ${outliers.length} of ${inherited.length} — see build-report.md`,
    `\n--- 10 random ---`,
    ...samples.random.map(line),
    `--- focus ---`,
    ...samples.focus.map(line),
    `\nreport: ${join(cfg.output.reportDir, 'build-report.md')}`,
  ].join('\n');
}
