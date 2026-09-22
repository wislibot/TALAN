/**
 * Build Talan's bundled trail dataset from OpenStreetMap (Taiwan only).
 *
 *   npm run trails                 build (downloads the Geofabrik extract on first run)
 *   npm run trails -- --refresh    fetch the latest extract first
 *   npm run trails -- --force      write assets even when over the size budget
 *
 * In:  Geofabrik Taiwan extract + AWS Terrain Tiles, cached in data/source/osm/ (gitignored)
 *      data/source/TrailList.json — the Forestry Agency feed, used only as the id crosswalk
 *      data/trail-id-registry.json — keeps app ids stable across rebuilds
 * Out: assets/data/trails.json, assets/data/TrailFacilityList.json (same shapes the app
 *      already reads), the updated registry, and a build report in data/source/osm/build/.
 *
 * Every threshold is in scripts/osm-trails.config.json. Selection rules and the agency
 * crosswalk are shared with scripts/osm-discover.mjs via scripts/osm/catalogue.mjs.
 */
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

import { buildAdmin, englishAreaName } from './osm/admin.mjs';
import { buildCatalogue } from './osm/catalogue.mjs';
import { createDem } from './osm/dem.mjs';
import { createEnglishNamer, isEnglish, placeTerms } from './osm/english.mjs';
import { extract } from './osm/extract.mjs';
import { buildFacilities } from './osm/facilities.mjs';
import { densify, haversine, simplifyLine } from './osm/geo.mjs';
import { parseWktLines } from './osm/match.mjs';
import { taiVariant } from './osm/names.mjs';
import { assignIds, loadRegistry, refsOf, saveRegistry } from './osm/registry.mjs';
import { writeBuildReport } from './osm/report.mjs';
import { loadRoadsNear } from './osm/roads.mjs';
import { orderParts, stitch } from './osm/stitch.mjs';
import { chooseTrailhead, pointIndex } from './osm/trailhead.mjs';
import { roundLine, toWkt } from './osm/wkt.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(readFileSync(join(root, 'scripts/osm-trails.config.json'), 'utf8'));
const englishCfg = JSON.parse(readFileSync(join(root, 'scripts/osm-english.json'), 'utf8'));
const args = new Set(process.argv.slice(2));
const log = (...a) => console.log(...a);
const at = (p) => join(root, p);

// ── Source extract ──────────────────────────────────────────────────────────────
async function md5Of(path) {
  const h = createHash('md5');
  await pipeline(createReadStream(path), h);
  return h.digest('hex');
}

/** The newest cached extract, or a fresh download (verified against Geofabrik's .md5). */
async function ensureExtract() {
  const dir = at(cfg.source.dir);
  mkdirSync(dir, { recursive: true });
  const cached = readdirSync(dir).filter((f) => /^taiwan-\d{6}\.osm\.pbf$/.test(f)).sort();
  if (cached.length && !args.has('--refresh')) return join(dir, cached.at(-1));

  const headers = { 'User-Agent': cfg.source.userAgent };
  // "taiwan-latest" redirects to a dated file; keep the dated name so a build is traceable.
  const head = await fetch(cfg.source.url, { method: 'HEAD', headers });
  const url = head.url;
  const name = basename(new URL(url).pathname);
  const dest = join(dir, name);
  if (existsSync(dest)) return dest;
  log(`downloading ${url} (${(Number(head.headers.get('content-length')) / 1e6).toFixed(0)} MB)`);
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const tmp = `${dest}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
  const expected = (await (await fetch(`${url}.md5`, { headers })).text()).split(/\s+/)[0];
  const actual = await md5Of(tmp);
  if (expected !== actual) throw new Error(`md5 mismatch for ${name}: expected ${expected}, got ${actual}`);
  renameSync(tmp, dest);
  return dest;
}

// ── Per-trail fields ────────────────────────────────────────────────────────────
/** Shipped name: the Traditional Chinese name tag when it is split out, else name. */
function shippedName(c) {
  const t = c.kind === 'relation' ? c.tags : c.ways[0].tags;
  return (t['name:zh-Hant'] ?? t['name:zh-TW'] ?? c.name).trim();
}

/** name:en, alt_name, official_name, old_name, other spellings, merged variants' names, and 台/臺 twins. */
function altNames(c, name) {
  const tagSets = c.kind === 'relation' ? [c.tags] : c.ways.map((w) => w.tags);
  const out = new Set();
  for (const t of tagSets) {
    for (const k of ['name:en', 'alt_name', 'official_name', 'old_name']) {
      for (const v of (t[k] ?? '').split(';')) if (v.trim()) out.add(v.trim());
    }
    if (t.name && t.name !== name) out.add(t.name);
  }
  if (c.name !== name) out.add(c.name);
  for (const n of c.aliasNames ?? []) out.add(n);
  for (const n of [name, ...out]) {
    const v = taiVariant(n);
    if (v) out.add(v);
  }
  out.delete(name);
  return out.size ? [...out] : undefined;
}

/** A real description only: not empty, not the name again, not a bare link or a FIXME. */
function descriptionOf(c, name) {
  const tagSets = c.kind === 'relation' ? [c.tags] : c.ways.map((w) => w.tags);
  for (const t of tagSets) {
    const d = (t['description:zh'] ?? t.description ?? '').trim();
    if (d.length >= 10 && d !== name && !/^https?:\/\//.test(d) && !/fixme/i.test(d)) return d;
  }
  return undefined;
}

/** OSM's own English name for a trail, when a mapper gave one. */
function osmEnglishName(c) {
  const tagSets = c.kind === 'relation' ? [c.tags] : c.ways.map((w) => w.tags);
  for (const t of tagSets) {
    const en = (t['name:en'] ?? '').trim();
    if (isEnglish(en)) return en;
  }
  return null;
}

/** OSM's own English description, held to the same bar as the Chinese one. */
function osmEnglishDescription(c) {
  const tagSets = c.kind === 'relation' ? [c.tags] : c.ways.map((w) => w.tags);
  for (const t of tagSets) {
    const d = (t['description:en'] ?? '').trim();
    if (d.length >= 10 && isEnglish(d) && !/^https?:\/\//.test(d) && !/fixme/i.test(d)) return d;
  }
  return undefined;
}

// ── Build ───────────────────────────────────────────────────────────────────────
const t0 = Date.now();
const pbf = await ensureExtract();
log(`extract: ${basename(pbf)}`);
const model = extract(pbf, cfg.extract, log);
const date = model.header.timestamp.slice(0, 10);
const admin = buildAdmin(model);
// County and township spellings from OSM (淡水 → Tamsui) feed the name generator, which
// in turn names any area whose name:en is missing, unusable or listed as a typo.
const areas = [...admin.counties, ...admin.towns];
const toEnglish = createEnglishNamer(englishCfg, placeTerms(areas, englishCfg.readings, englishCfg.placeIgnore));
for (const a of areas) {
  if (!a.nameEn || englishCfg.placeIgnore.includes(a.name.slice(0, -1))) a.nameEn = englishAreaName(a.name, toEnglish(a.name.slice(0, -1)));
}
const agencyRaw = JSON.parse(readFileSync(at('data/source/TrailList.json'), 'utf8')).Trails;
const agency = agencyRaw.map((t) => ({ id: t.TrailID, name: t.TrailName, lengthM: t.TrailLength, heightM: t.TrailHeight, lines: parseWktLines(t.Geometry) }));
const cat = buildCatalogue(model, admin, agency, cfg, log);

// Stitch every kept candidate into a trunk plus branches.
const G = cfg.geometry;
const dropped = [];
const built = [];
for (const c of cat.kept) {
  const main = c.kind === 'relation' ? c.ways.filter((w) => !G.mainRolesExclude.includes(w.role)) : c.ways;
  const ways = main.length ? main : c.ways;
  const order = c.kind === 'relation' ? model.relations.get(c.id).members.filter((m) => m.type === 'way').map((m) => m.ref) : null;
  const st = stitch(ways, { minFragmentM: G.minFragmentM, minBranchM: G.minBranchM, memberOrder: order });
  if (!st) {
    dropped.push({ osmId: c.osmId, name: c.name, reason: 'no-geometry-after-stitch' });
    continue;
  }
  built.push({ c, st });
}
log(`stitched: ${built.length} trails (${built.filter((b) => b.st.trunk.source === 'member-order').length} by member order)`);

// Evidence for trailheads: roads near trail ends, trailhead nodes, named POIs, car parks.
const ends = built.flatMap(({ st }) => [st.trunk.coords[0], st.trunk.coords.at(-1)]);
const roads = loadRoadsNear(pbf, ends, { radiusM: cfg.trailhead.roadM, highways: cfg.trailhead.roadHighways });
log(`roads: ${roads.ways} drivable ways near trail ends`);
const poiIndex = (pred) => pointIndex(model.pois.filter((p) => pred(p.tags)).map((p) => ({ lon: p.lon, lat: p.lat, name: p.tags.name ?? null })));
const trailheads = poiIndex((t) => t.highway === 'trailhead');
const named = poiIndex((t) => !!t.name);
const parking = poiIndex((t) => t.amenity === 'parking');

// Elevation for every trail (and both ends), sampled along the full-resolution line.
const dem = createDem({ ...cfg.dem, dir: at(cfg.dem.dir), userAgent: cfg.source.userAgent }, log);
const samplesOf = (st) => [st.trunk.coords, ...st.branches, ...st.others].flatMap((l) => densify(l, cfg.dem.sampleStepM));
const demResult = await dem.ensure([...built.flatMap(({ st }) => samplesOf(st)), ...ends]);

// Manual trailhead decisions (config trailhead.manual), keyed by app id and resolved to
// OSM refs through the registry so they apply before ids are (re)assigned.
const reg = loadRegistry(at(cfg.output.registry));
const manualTh = new Map();
for (const [appId, v] of Object.entries(cfg.trailhead.manual ?? {})) {
  if (appId.startsWith('$')) continue;
  const refs = reg.entries[appId]?.osm;
  if (!refs) log(`trailhead.manual: ${appId} is not in the registry yet — ignored this build`);
  for (const r of refs ?? []) manualTh.set(r, { appId, ...v });
}

const trails = [];
const thRules = new Map();
for (const { c, st } of built) {
  let th = chooseTrailhead(st.trunk.coords[0], st.trunk.coords.at(-1), {
    trailheads,
    named,
    parking,
    roads,
    elevation: dem.elevation,
    cfg: cfg.trailhead,
    tags: c.kind === 'relation' ? c.tags : null,
  });
  const manual = refsOf(c).map((r) => manualTh.get(r)).find(Boolean);
  if (manual) {
    const [s0, e0] = [st.trunk.coords[0], st.trunk.coords.at(-1)];
    th = { ...th, reverse: haversine(e0, manual.near) < haversine(s0, manual.near), rule: 'manual', why: manual.why };
  }
  const parts = orderParts(st, th.reverse);
  const trailhead = parts[0][0];
  const where = admin.locate(trailhead);
  if (!where.inTaiwan) {
    dropped.push({ osmId: c.osmId, name: c.name, reason: 'trailhead-outside-taiwan' });
    continue;
  }
  let heightM = -Infinity;
  for (const p of samplesOf(st)) {
    const h = dem.elevation(p);
    if (Number.isFinite(h) && h > heightM) heightM = h;
  }
  if (!Number.isFinite(heightM)) {
    dropped.push({ osmId: c.osmId, name: c.name, reason: 'no-height (DEM)' });
    continue;
  }
  const shipped = parts.map((p) => roundLine(simplifyLine(p, G.simplifyM), G.decimals)).filter((p) => p.length >= 2);
  const name = shippedName(c);
  thRules.set(th.rule, (thRules.get(th.rule) ?? 0) + 1);
  trails.push({
    c,
    st,
    name,
    trailhead,
    trailheadRule: th,
    parts,
    shipped,
    placeEn: where.placeEn,
    record: {
      id: null,
      name,
      // Filled once the id is known, because a manual English name is keyed by id.
      en: null,
      alt: altNames(c, name),
      geom: toWkt(shipped, G.decimals),
      lengthM: Math.round(st.lengthM),
      heightM: Math.round(heightM),
      minutes: null,
      place: where.place,
      desc: descriptionOf(c, name),
    },
  });
}

// Ids: registry continuity first, then agency inheritance, then new osm_* ids.
const { idOf, stats: idStats, notes: idNotes } = assignIds(trails.map((t) => ({ ...t.c, name: t.name })), reg, date);
for (const t of trails) t.record.id = idOf.get(t.c.osmId);
trails.sort((a, b) => a.record.id.localeCompare(b.record.id));

// English: a manual name by id first, then OSM's name:en, then the generated one.
// Descriptions: OSM's description:en, else a manual translation of the exact Chinese.
const english = { names: { override: 0, osm: 0, generated: 0 }, descriptions: { osm: 0, override: 0 }, untranslated: [], stale: [], unusedOverrides: [] };
const placesEn = {};
for (const t of trails) {
  const r = t.record;
  const manual = englishCfg.trails[r.id];
  const osmEn = osmEnglishName(t.c);
  r.en = manual ?? osmEn ?? toEnglish(r.name);
  t.enSource = manual ? 'override' : osmEn ? 'osm' : 'generated';
  english.names[t.enSource]++;
  // The English name is searched anyway; keep it out of `alt` so it ships once.
  if (r.alt) {
    r.alt = r.alt.filter((a) => a.toLowerCase() !== r.en.toLowerCase());
    if (!r.alt.length) r.alt = undefined;
  }
  placesEn[r.place] ??= t.placeEn ?? toEnglish(r.place);
  // A description a mapper wrote in English needs no translation; the app shows it as is.
  if (r.desc && !isEnglish(r.desc)) {
    const osmDesc = osmEnglishDescription(t.c);
    const tr = englishCfg.descriptions[r.id];
    if (osmDesc) {
      r.descEn = osmDesc;
      english.descriptions.osm++;
    } else if (tr && tr.zh === r.desc) {
      r.descEn = tr.en;
      english.descriptions.override++;
    } else {
      if (tr) english.stale.push({ id: r.id, name: r.name, was: tr.zh, now: r.desc });
      english.untranslated.push({ id: r.id, name: r.name, desc: r.desc });
    }
  }
}
const shippedIds = new Set(trails.map((t) => t.record.id));
for (const id of [...Object.keys(englishCfg.trails), ...Object.keys(englishCfg.descriptions)]) {
  if (!shippedIds.has(id)) english.unusedOverrides.push(id);
}

const missingSeeded = cfg.seededTrailIds.filter((id) => !trails.some((t) => t.record.id === id));

// Facilities along the shipped line (full resolution, so a POI beside a switchback counts).
const fac = buildFacilities(trails.map((t) => ({ id: t.record.id, lines: t.parts })), model.pois, cfg.facilities);

// ── Output ──────────────────────────────────────────────────────────────────────
const dp = G.decimals;
// English facility names are shipped once per distinct Chinese name (1,000-odd, most of
// them 廁所, 涼亭, 停車場…), not once per facility — OSM's name:en first, then generated.
const facilityNamesEn = {};
const facilityEnglish = { osm: 0, generated: 0 };
for (const list of fac.byTrail.values()) {
  for (const f of list) {
    if (f.name in facilityNamesEn) continue;
    facilityEnglish[f.nameEn ? 'osm' : 'generated']++;
    if (f.nameEn) {
      facilityNamesEn[f.name] = f.nameEn;
      continue;
    }
    // A name romanised end to end is often a description (看台北港夕陽, "watch the sunset
    // over Taipei Port"), so lead with what the thing is: "Viewpoint (Kantai …)".
    // A name already in English ("Toilets") stands as it is.
    const { text, translated } = toEnglish.describe(f.name);
    facilityNamesEn[f.name] = translated || isEnglish(f.name) ? text : `${englishCfg.facilityTypes[f.type]} (${text})`;
  }
}
english.facilities = facilityEnglish;
english.places = Object.keys(placesEn).length;

const trailsJson = JSON.stringify({ updated: model.header.timestamp, provider: 'OpenStreetMap', places: placesEn, trails: trails.map((t) => t.record) });
const facilityJson = JSON.stringify({
  updated: model.header.timestamp,
  provider: 'OpenStreetMap',
  FacilityNamesEn: facilityNamesEn,
  TrailFacilities: trails
    .filter((t) => fac.byTrail.has(t.record.id))
    .map((t) => ({
      TrailID: t.record.id,
      Facilities: fac.byTrail.get(t.record.id).map((f) => ({ TrailFacilityID: f.id, TrailFacilityName: f.name, PositionLat: +f.lat.toFixed(dp), PositionLon: +f.lng.toFixed(dp) })),
    })),
});
const bytes = { trails: Buffer.byteLength(trailsJson), facilities: Buffer.byteLength(facilityJson) };
bytes.total = bytes.trails + bytes.facilities;
const overBudget = bytes.total > cfg.size.budgetBytes;

const summary = writeBuildReport({
  cfg,
  root,
  pbf,
  model,
  cat,
  built,
  trails,
  dropped,
  thRules,
  demResult,
  idStats,
  idNotes,
  missingSeeded,
  fac,
  bytes,
  overBudget,
  agency,
  agencyRaw,
  english,
  seconds: (Date.now() - t0) / 1000,
});
log(summary);

if (missingSeeded.length) {
  console.error(`\nSTOP: seeded trip trail(s) ${missingSeeded.join(', ')} did not resolve in this build. Assets not written.`);
  process.exit(1);
}
if (overBudget && !args.has('--force')) {
  console.error(`\nSTOP: ${(bytes.total / 1e6).toFixed(2)} MB is over the ${(cfg.size.budgetBytes / 1e6).toFixed(1)} MB budget. Assets not written (see the report; --force overrides).`);
  process.exit(1);
}
writeFileSync(at(cfg.output.trails), trailsJson);
writeFileSync(at(cfg.output.facilities), facilityJson);
saveRegistry(at(cfg.output.registry), reg);
log(`wrote ${cfg.output.trails} (${(bytes.trails / 1e6).toFixed(2)} MB), ${cfg.output.facilities} (${(bytes.facilities / 1e6).toFixed(2)} MB), ${cfg.output.registry}`);
