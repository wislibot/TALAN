/**
 * Bridges the map module's real Taiwan trail feed to the `Trail` shape the app's
 * cards, wizard and trip screens already speak.
 *
 * The feed is the spine — id, name, length, class, height, place all come from the
 * Forestry Agency. What it genuinely does not carry stays optional and simply does
 * not render: there is no ascent figure (only a highest point), no permit data worth
 * using (HasPermitStop is populated on 6 of 202 records and is empty or 0 in all of
 * them), and no usable photography (Images are Google Maps share links, not images).
 *
 * Nothing here invents a value it cannot source. On a safety app a confidently wrong
 * difficulty is worse than an absent one.
 */
import { TRAIL_INDEX, type TrailSummary } from '@/components/map';
import type { Difficulty, Trail } from '@/data/mock';

/**
 * Difficulty estimated from the two figures the feed publishes for every trail:
 * length and high point.
 *
 * `TrailClass` is NOT a difficulty scale, despite running 0–3. Its actual grouping,
 * across all 202 records:
 *
 * - class 0 (24) — 嘉明湖國家步道 3,603 m, 大霸尖山 3,380 m, 能高越嶺道 3,263 m
 * - class 1 (165) — everything from 780 m median to 合歡東峰 3,421 m
 * - class 2 (9) — 鼻頭角步道 240 m, 草嶺古道 350 m, 三貂角燈塔步道 100 m
 * - class 3 (4) — 北大武山 and the three 水社大山 entries only
 *
 * It groups by region and administering office. Reading it as an ascending scale put
 * "Easy" on Taiwan's most serious alpine routes and "Moderate" on seaside boardwalks,
 * which on a safety app is worse than showing nothing.
 *
 * So this computes instead. Altitude counts on its own — 合歡東峰步道 is 950 m long
 * and starts at 3,275 m, where the hazard is the air, not the distance — and length
 * counts on its own past the point where a day runs out. Every trail this touches is
 * flagged `diffEstimated`, and the screens say so.
 */
const HIGH_ALTITUDE_M = 3000;
const MID_ALTITUDE_M = 1500;

export function estimateDifficulty(lengthMeters: number, heightMeters: number | null): Difficulty {
  const high = heightMeters ?? 0;
  if (lengthMeters >= 15000 || (high >= HIGH_ALTITUDE_M && lengthMeters >= 3000)) return 'Hard';
  if (high >= HIGH_ALTITUDE_M || lengthMeters >= 8000) return 'Moderate';
  if (high >= MID_ALTITUDE_M && lengthMeters >= 3000) return 'Moderate';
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
    // The feed locates 83 of its 202 trails. Substituting "臺灣" for the rest filled
    // the row's location slot with something true of every trail in the app and
    // therefore useful for none — so an unlocated trail simply omits the line.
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
    peakM: s.heightMeters ?? undefined,
    description: s.description,
    // Deliberately absent: gainM (no ascent in the feed), permit (no usable data),
    // packMB and profile (both belong to the offline-pack layer, not the feed).
  };
}

/** Every real trail, in the app's own shape. */
export const REAL_TRAILS: Trail[] = TRAIL_INDEX.map(toTalanTrail);

/**
 * One trail by its Forestry Agency TrailID, or `undefined` if the feed is missing it.
 *
 * Callers must handle the miss: the feed is a snapshot, and a stored trip can outlive
 * the entry it was planned from.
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
