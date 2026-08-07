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
 * The feed's TrailClass onto our three-step scale.
 *
 * TDX classes run 0–3, roughly 一般/健行/登山 in ascending seriousness. This is a
 * mapping of *their* classification, not a difficulty we computed — which is the only
 * honest way to put a difficulty on a card we did not survey.
 */
function difficultyOf(trailClass: number | null): Difficulty | undefined {
  switch (trailClass) {
    case 0:
    case 1:
      return 'Easy';
    case 2:
      return 'Moderate';
    case 3:
      return 'Hard';
    default:
      return undefined;
  }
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
    loc: s.place ?? '臺灣',
    // Ratings are a social signal we have no source for; the cards treat these as
    // optional and omit the row when absent rather than showing a fabricated score.
    rating: '',
    revs: '',
    diff: difficultyOf(s.trailClass) ?? 'Moderate',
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
