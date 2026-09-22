/**
 * Validate the bundled OSM trail dataset: `npm run trails:check`.
 *
 * Checks the shipped files as the app will read them (WKT parsed the way trails.ts does),
 * not the build's intermediate state. Exits non-zero on any failure.
 *
 *   ids        unique, match the sync regex, agree with data/trail-id-registry.json
 *   geometry   valid LINESTRING/MULTILINESTRING, no Z, inside lon 118–122.5 / lat 21.5–26.5
 *   figures    lengthM > 0, heightM finite, minutes never estimated
 *   trailhead  coordinates[0] is the trailhead the build chose (against the build report);
 *              the split trunk's halves meet, so the last coordinate is the far end; and,
 *              when the extract is present, re-derived independently: a trail with a
 *              highway=trailhead node near exactly one end must start at that end
 *   duplicates no two entries that are the same line
 *   facilities each within reach of its own trail
 *   english    every trail, place and facility name has English (Latin script, no Han),
 *              and so does every description that is not already English
 *   seeded     both seeded trips' trail ids exist
 *   size       trails + facilities within the budget
 *
 *   --no-osm   skip the checks that need the Geofabrik extract
 */
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isEnglish } from './osm/english.mjs';
import { SegmentGrid, densify, haversine } from './osm/geo.mjs';
import { nameKey } from './osm/names.mjs';
import { openPbf } from './osm/pbf.mjs';
import { fromWkt } from './osm/wkt.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(readFileSync(join(root, 'scripts/osm-trails.config.json'), 'utf8'));
const args = new Set(process.argv.slice(2));
const ID_RE = /^[A-Za-z0-9_-]+$/;
const B = cfg.taiwanBounds;

const failures = [];
const notes = [];
const fail = (check, msg) => failures.push(`[${check}] ${msg}`);

const trailsText = readFileSync(join(root, cfg.output.trails), 'utf8');
const facText = readFileSync(join(root, cfg.output.facilities), 'utf8');
const data = JSON.parse(trailsText);
const facData = JSON.parse(facText);
const registry = JSON.parse(readFileSync(join(root, cfg.output.registry), 'utf8'));

// ── Top level ─────────────────────────────────────────────────────────────────
if (data.provider !== 'OpenStreetMap') fail('meta', `provider is ${data.provider}`);
if (!data.updated || Number.isNaN(Date.parse(data.updated))) fail('meta', `updated is not a timestamp: ${data.updated}`);
if (facData.provider !== 'OpenStreetMap') fail('meta', `facility provider is ${facData.provider}`);

// ── Per trail ─────────────────────────────────────────────────────────────────
const ids = new Set();
const parsed = new Map();
for (const t of data.trails) {
  const id = t.id;
  if (!ID_RE.test(id ?? '')) fail('ids', `bad id ${JSON.stringify(id)}`);
  if (ids.has(id)) fail('ids', `duplicate id ${id}`);
  ids.add(id);
  if (typeof t.name !== 'string' || !t.name.trim()) fail('fields', `${id}: empty name`);
  if (!(Number.isFinite(t.lengthM) && t.lengthM > 0)) fail('figures', `${id}: lengthM ${t.lengthM}`);
  if (!Number.isFinite(t.heightM)) fail('figures', `${id}: heightM ${t.heightM}`);
  if (t.minutes !== null) fail('figures', `${id}: minutes must never be estimated (got ${t.minutes})`);
  if (typeof t.place !== 'string' || !t.place) fail('fields', `${id}: no place`);
  if (t.alt !== undefined && !(Array.isArray(t.alt) && t.alt.every((a) => typeof a === 'string' && a))) fail('fields', `${id}: bad alt`);
  if (!isEnglish(t.en)) fail('english', `${id} ${t.name}: English name ${JSON.stringify(t.en)}`);
  if (!isEnglish(data.places?.[t.place])) fail('english', `${id}: place ${t.place} has no English`);
  if (t.descEn !== undefined && !isEnglish(t.descEn)) fail('english', `${id}: descEn is not English`);
  if (t.desc && !isEnglish(t.desc) && t.descEn === undefined) notes.push(`${id}: description has no English (the app shows the Chinese)`);

  if (!/^(LINESTRING|MULTILINESTRING)\(/.test(t.geom)) fail('geometry', `${id}: not LINESTRING/MULTILINESTRING`);
  // "lon lat" pairs only: a third ordinate would be Z, which the build must strip.
  if (t.geom.replace(/^[A-Z]+/, '').split(',').some((tok) => tok.replace(/[()]/g, '').trim().split(/\s+/).length !== 2)) fail('geometry', `${id}: coordinate with other than 2 ordinates`);
  const parts = fromWkt(t.geom);
  if (parts.length === 0) {
    fail('geometry', `${id}: no drawable part`);
    continue;
  }
  for (const p of parts) {
    for (const [x, y] of p) {
      if (!(x >= B.west && x <= B.east && y >= B.south && y <= B.north)) {
        fail('geometry', `${id}: coordinate ${x},${y} outside Taiwan bounds`);
        break;
      }
    }
  }
  parsed.set(id, { t, parts, first: parts[0][0], last: parts.at(-1).at(-1) });
}

// ── Trailhead structure ──────────────────────────────────────────────────────────
// A trail with branches ships as [trunk head, …branches…, trunk tail] so coordinates[0]
// is the trailhead and the last coordinate the trunk's far end; the two trunk halves
// must meet exactly, or the ordering (not just the drawing) is wrong.
for (const [id, { parts, first, last }] of parsed) {
  if (parts.length > 1) {
    const [hx, hy] = parts[0].at(-1);
    const [tx, ty] = parts.at(-1)[0];
    if (hx !== tx || hy !== ty) fail('trailhead', `${id}: trunk head and tail do not meet — part order is wrong`);
  }
  if (first[0] === last[0] && first[1] === last[1] && parts.length > 1) fail('trailhead', `${id}: starts and ends at the same point but is not a single-part loop`);
}

// ── Trailhead wiring: what the build decided is what shipped ─────────────────────
{
  const reportPath = join(root, cfg.output.reportDir, 'build-report.json');
  const report = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')) : null;
  if (!report || report.timestamp !== data.updated) {
    notes.push('trailhead wiring check SKIPPED (no build report for this dataset; run npm run trails)');
  } else {
    const decided = new Map(report.trailheads.map((t) => [t.id, t]));
    const rules = new Map();
    for (const [id, { first }] of parsed) {
      const d = decided.get(id);
      if (!d) {
        fail('trailhead', `${id}: no trailhead decision in the build report`);
        continue;
      }
      rules.set(d.rule, (rules.get(d.rule) ?? 0) + 1);
      if (haversine(first, d.point) > 1) fail('trailhead', `${id}: coordinates[0] is not the trailhead the build chose (${d.rule})`);
    }
    notes.push(`trailhead wiring: coordinates[0] is the chosen trailhead for all trails (rules: ${[...rules].map(([k, v]) => `${k} ${v}`).join(', ')})`);
  }
}

// ── Trailhead evidence, re-derived from the extract ─────────────────────────────
const srcDir = join(root, cfg.source.dir);
const pbfName = existsSync(srcDir) ? readdirSync(srcDir).filter((f) => /^taiwan-\d{6}\.osm\.pbf$/.test(f)).sort().at(-1) : null;
if (args.has('--no-osm') || !pbfName) {
  notes.push(`trailhead evidence check SKIPPED (${args.has('--no-osm') ? '--no-osm' : 'no extract in ' + cfg.source.dir}); run npm run trails first to enable it`);
} else {
  const osm = openPbf(join(srcDir, pbfName));
  const th = [];
  osm.scan({
    node(_id, lon, lat, tags) {
      if (tags?.highway === 'trailhead') th.push([lon, lat]);
    },
  });
  osm.close();
  const R = cfg.trailhead.trailheadNodeM;
  const near = (pt) => th.some((q) => Math.abs(q[1] - pt[1]) < 0.002 && haversine(pt, q) <= R);
  let decided = 0;
  for (const [id, { first, last }] of parsed) {
    if (haversine(first, last) <= cfg.trailhead.loopM) continue;
    const a = near(first);
    const b = near(last);
    if (a === b) continue;
    decided++;
    if (!a && b) fail('trailhead', `${id}: a highway=trailhead node is at the LAST coordinate, not coordinates[0]`);
  }
  notes.push(`trailhead evidence: ${decided} trails have a trailhead node at exactly one end; all start there unless listed`);
}

// ── Duplicates ─────────────────────────────────────────────────────────────────
const geoms = new Map();
for (const { t } of parsed.values()) {
  if (geoms.has(t.geom)) fail('duplicates', `${t.id} and ${geoms.get(t.geom)} have identical geometry`);
  geoms.set(t.geom, t.id);
}
{
  const { toleranceM, minOverlap, sampleStepM } = cfg.select.dedupe;
  const list = [...parsed.values()];
  const grid = new SegmentGrid(0.01);
  list.forEach((e, i) => e.parts.forEach((p) => grid.addLine(i, p)));
  const share = list.map((e) => {
    const pts = e.parts.flatMap((p) => densify(p, sampleStepM));
    const hits = new Map();
    // Same tolerance as the build. Two simplified copies of one path drift at most
    // simplifyM each and stay inside it; adding slack only makes parallel paths (terraces,
    // a ridge above a cliff-foot route) look identical.
    for (const q of pts) for (const [j, d] of grid.nearest(q, toleranceM)) if (d <= toleranceM) hits.set(j, (hits.get(j) ?? 0) + 1);
    return new Map([...hits].map(([j, n]) => [j, n / pts.length]));
  });
  list.forEach((e, i) => {
    for (const [j, f] of share[i]) {
      if (j <= i || f < minOverlap) continue;
      if ((share[j].get(i) ?? 0) >= minOverlap) fail('duplicates', `${e.t.id} ${e.t.name} and ${list[j].t.id} ${list[j].t.name} are the same line (${f.toFixed(2)} / ${share[j].get(i).toFixed(2)})`);
    }
  });
  const byName = new Map();
  for (const e of list) {
    const k = `${nameKey(e.t.name)}|${e.t.place}`;
    byName.set(k, (byName.get(k) ?? 0) + 1);
  }
  const sameNamePlace = [...byName].filter(([, n]) => n > 1).length;
  if (sameNamePlace) notes.push(`${sameNamePlace} name+place pairs occur more than once (distinct lines; allowed)`);
}

// ── Facilities ──────────────────────────────────────────────────────────────────
{
  const reach = cfg.facilities.radiusM + cfg.geometry.simplifyM + 5;
  let n = 0;
  for (const g of facData.TrailFacilities) {
    const e = parsed.get(g.TrailID);
    if (!e) {
      fail('facilities', `facilities for unknown trail ${g.TrailID}`);
      continue;
    }
    if (g.Facilities.length > cfg.facilities.capPerTrail) fail('facilities', `${g.TrailID}: ${g.Facilities.length} facilities over the cap`);
    const seen = new Set();
    const grid = new SegmentGrid(0.01);
    e.parts.forEach((p) => grid.addLine(0, p));
    for (const f of g.Facilities) {
      n++;
      if (seen.has(f.TrailFacilityID)) fail('facilities', `${g.TrailID}: duplicate facility ${f.TrailFacilityID}`);
      seen.add(f.TrailFacilityID);
      if (!f.TrailFacilityName) fail('facilities', `${f.TrailFacilityID}: no name`);
      else if (!isEnglish(facData.FacilityNamesEn?.[f.TrailFacilityName])) fail('english', `${f.TrailFacilityID}: facility ${f.TrailFacilityName} has no English`);
      const d = grid.nearest([f.PositionLon, f.PositionLat], reach).get(0);
      if (d === undefined) fail('facilities', `${g.TrailID}: ${f.TrailFacilityID} ${f.TrailFacilityName} is more than ${reach} m from the trail`);
    }
  }
  notes.push(`${n} facilities on ${facData.TrailFacilities.length} trails checked`);
}

// ── Registry agreement ───────────────────────────────────────────────────────────
{
  const date = data.updated.slice(0, 10);
  for (const id of ids) {
    const e = registry.entries[id];
    if (!e) fail('ids', `${id} is not in the registry`);
    else if (e.lastSeen !== date) fail('ids', `${id}: registry lastSeen ${e.lastSeen}, dataset ${date}`);
    else if (/^Trail_/.test(id) && e.agencyId !== id) fail('ids', `${id}: agency-shaped id without registry agencyId`);
  }
  // Rows not in this dataset are retired trails: kept on purpose so their ids are never
  // reused, not an error.
  const retired = Object.keys(registry.entries).filter((id) => !ids.has(id)).length;
  notes.push(`registry: ${ids.size} live ids, ${retired} retired rows`);
}

// ── Seeded trips ─────────────────────────────────────────────────────────────────
for (const id of cfg.seededTrailIds) if (!ids.has(id)) fail('seeded', `seeded trip trail ${id} does not resolve`);

// ── Size ──────────────────────────────────────────────────────────────────────────
const bytes = Buffer.byteLength(trailsText) + Buffer.byteLength(facText);
if (bytes > cfg.size.budgetBytes) fail('size', `${(bytes / 1e6).toFixed(2)} MB over the ${(cfg.size.budgetBytes / 1e6).toFixed(1)} MB budget`);

console.log(`checked ${data.trails.length} trails, ${(bytes / 1e6).toFixed(2)} MB`);
for (const n of notes) console.log(`  note: ${n}`);
if (failures.length) {
  console.error(`\nFAILED — ${failures.length} problem(s):`);
  for (const f of failures.slice(0, 60)) console.error(`  ${f}`);
  if (failures.length > 60) console.error(`  … and ${failures.length - 60} more`);
  process.exit(1);
}
console.log('trails:check passed');
