/**
 * Trims the Forestry Agency trail feed down to what the app actually reads.
 *
 * Run: node scripts/prepare-trails.mjs
 *   in :  data/source/TrailList.json          (raw TDX export, ~1.8 MB)
 *   out:  assets/data/trails.json             (bundled with the app)
 *
 * Two levers, in order of payoff:
 *
 * 1. Coordinate precision. The feed carries ~17 significant digits per ordinate
 *    ("121.6914480800001"). Six decimals is roughly 0.1 m, which is finer than any
 *    trail centreline is surveyed to, and the elevation ordinate is dropped because
 *    the parser already ignores it and the values top out around 122 m — clearly not
 *    real elevation for mountains that go past 3,000 m.
 *
 * 2. Unused fields. TrafficInfo, ParkingInfo, Organizations, MapURLs, Images and the
 *    rest are never read. Images in particular are Google Maps share links, not image
 *    URLs, so they cannot be rendered as photos regardless.
 *
 * Kept deliberately: Description (real trail copy, worth showing) and the fields the
 * Talan card needs — TrailClass, TrailHeight, TrailLength, VisitDuration, LocatedCities.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
// The raw export lives outside assets/ on purpose: it is a build-time input, and
// anything under assets/ is a candidate for the app bundle. Only the trimmed output
// belongs there.
const sourceDir = join(here, '..', 'data', 'source');
const dataDir = join(here, '..', 'assets', 'data');

const COORD_DP = 6;

/**
 * Round every ordinate and drop the Z, preserving WKT structure.
 * The Z is often the bare integer `0`, so it must not be required to have a
 * decimal point — matching only `\d+\.\d+` leaves every " 0" in the file.
 */
function trimWkt(wkt) {
  if (!wkt) return wkt;
  return wkt.replace(
    /(-?\d+\.\d+)\s+(-?\d+\.\d+)(?:\s+-?\d+(?:\.\d+)?)?/g,
    (_m, lng, lat) => `${Number(lng).toFixed(COORD_DP)} ${Number(lat).toFixed(COORD_DP)}`
  );
}

/** "高雄市茂林區" from the structured city list, or null. */
function placeOf(cities) {
  const start = cities?.find((c) => c.Class === 2) ?? cities?.[0];
  if (!start) return null;
  return [start.City, start.Town].filter(Boolean).join('') || null;
}

const raw = JSON.parse(readFileSync(join(sourceDir, 'TrailList.json'), 'utf8'));

const trails = raw.Trails.filter((t) => t.Geometry).map((t) => ({
  id: t.TrailID,
  name: t.TrailName,
  alt: t.AlternateNames?.length ? t.AlternateNames : undefined,
  geom: trimWkt(t.Geometry),
  lengthM: t.TrailLength ?? null,
  // 0–3 in the feed; the app maps this onto its own difficulty scale.
  klass: t.TrailClass ?? null,
  heightM: t.TrailHeight ?? null,
  minutes: t.VisitDuration ?? null,
  place: placeOf(t.LocatedCities),
  desc: t.Description || undefined,
}));

const out = { updated: raw.UpdateTime, provider: raw.ProviderID, trails };
writeFileSync(join(dataDir, 'trails.json'), JSON.stringify(out));

const before = readFileSync(join(sourceDir, 'TrailList.json')).length;
const after = readFileSync(join(dataDir, 'trails.json')).length;
const pct = (100 * (1 - after / before)).toFixed(1);
console.log(`trails: ${trails.length}`);
console.log(`before: ${before.toLocaleString()} bytes`);
console.log(`after:  ${after.toLocaleString()} bytes  (-${pct}%)`);
