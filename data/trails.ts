/**
 * Bridges the map module's trail catalogue (OpenStreetMap, built by
 * scripts/build-osm-trails.mjs) to the `Trail` shape the app's cards, wizard and trip
 * screens already speak.
 *
 * The catalogue is the spine — id, name, length, high point and place all come from it.
 * What it genuinely does not carry stays optional and simply does not render: there is
 * no ascent figure (only a highest point), no walking time, no permit data, and no
 * photography.
 *
 * Nothing here invents a value it cannot source. On a safety app a confidently wrong
 * difficulty is worse than an absent one.
 */
import { TRAIL_INDEX, type TrailSummary } from '@/components/map';
import type { Difficulty, Trail } from '@/data/mock';

/**
 * Difficulty estimated from the two figures every trail carries: length and high point.
 *
 * No source field is a usable difficulty scale — OSM's sac_scale is on under 2% of
 * Taiwan's trail ways, and the agency feed's 0–3 TrailClass grouped by administering
 * office, putting "Easy" on alpine routes. So this computes instead.
 *
 * The high point is never missing: the build refuses to ship a trail it cannot measure,
 * so an alpine route cannot fall through to "Easy" for want of a height (it used to,
 * through a `?? 0` here). Altitude counts on its own — 合歡東峰步道 is 950 m long
 * and starts at 3,275 m, where the hazard is the air, not the distance — and length
 * counts on its own past the point where a day runs out. Every trail this touches is
 * flagged `diffEstimated`, and the screens say so.
 */
const HIGH_ALTITUDE_M = 3000;
const MID_ALTITUDE_M = 1500;

export function estimateDifficulty(lengthMeters: number, heightMeters: number): Difficulty {
  if (lengthMeters >= 15000 || (heightMeters >= HIGH_ALTITUDE_M && lengthMeters >= 3000)) return 'Hard';
  if (heightMeters >= HIGH_ALTITUDE_M || lengthMeters >= 8000) return 'Moderate';
  if (heightMeters >= MID_ALTITUDE_M && lengthMeters >= 3000) return 'Moderate';
  return 'Easy';
}

/** "5.2 km" / "800 m" from metres. */
function formatLength(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

/** "3h 10m" / "45m" from minutes. */
function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}

/** Deterministic gradient per trail, so a card looks stable across launches. */
const GRADIENTS: [string, string][] = [
  ['#24413A', '#0E1A16'],
  ['#20323F', '#0A1116'],
  ['#2A2340', '#0D0B16'],
  ['#243C2C', '#0C1510'],
  ['#4A3B1E', '#171208'],
];

export function toTalanTrail(s: TrailSummary): Trail {
  let hash = 0;
  for (let i = 0; i < s.id.length; i++) hash = (hash * 31 + s.id.charCodeAt(i)) | 0;

  return {
    trailId: s.id,
    name: s.name,
    // The build locates every trailhead in its county and township. Were one ever
    // missing, "臺灣" would fill the slot with something true of every trail and
    // useful for none — so an unlocated trail simply omits the line.
    loc: s.place ?? '',
    // Ratings are a social signal we have no source for; the cards treat these as
    // optional and omit the row when absent rather than showing a fabricated score.
    rating: '',
    revs: '',
    diff: estimateDifficulty(s.lengthMeters, s.heightMeters),
    diffEstimated: true,
    len: s.lengthMeters ? formatLength(s.lengthMeters) : '—',
    time: s.minutes ? formatDuration(s.minutes) : '—',
    grad: GRADIENTS[Math.abs(hash) % GRADIENTS.length],
    peakM: s.heightMeters,
    description: s.description,
    // Deliberately absent: gainM (no ascent in the catalogue), permit (no data),
    // packMB and profile (both belong to the offline-pack layer, not the catalogue).
  };
}

/** Every real trail, in the app's own shape. */
export const REAL_TRAILS: Trail[] = TRAIL_INDEX.map(toTalanTrail);

/**
 * One trail by its catalogue id — a Forestry Agency TrailID it inherited, or an
 * osm_r…/osm_w… id (data/trail-id-registry.json) — or `undefined` if it is missing.
 *
 * Callers must handle the miss: the catalogue is a snapshot, and a stored trip can
 * outlive the entry it was planned from.
 */
export function trailByFeedId(id: string): Trail | undefined {
  return REAL_TRAILS.find((t) => t.trailId === id);
}

/** Substring search over name + alternate names. */
export function searchTrails(query: string, limit = 30): Trail[] {
  const q = query.trim().toLowerCase();
  if (!q) return REAL_TRAILS.slice(0, limit);
  const hits: Trail[] = [];
  for (const s of TRAIL_INDEX) {
    if (s.search.includes(q)) {
      hits.push(toTalanTrail(s));
      if (hits.length >= limit) break;
    }
  }
  return hits;
}
