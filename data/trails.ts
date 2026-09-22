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
import type { Language } from '@/i18n/strings';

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
    nameEn: s.nameEn,
    // The build locates every trailhead in its county and township. Were one ever
    // missing, "臺灣" would fill the slot with something true of every trail and
    // useful for none — so an unlocated trail simply omits the line.
    loc: s.place ?? '',
    locEn: s.placeEn ?? undefined,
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
    descriptionEn: s.descriptionEn,
    // Deliberately absent: gainM (no ascent in the catalogue), permit (no data),
    // packMB and profile (both belong to the offline-pack layer, not the catalogue).
  };
}

/** Every real trail, in the app's own shape, in Chinese name order. */
export const REAL_TRAILS: Trail[] = TRAIL_INDEX.map(toTalanTrail);

/**
 * The same trails in English name order, for the picker in English. English names are
 * plain Latin text, so a case-folded comparison sorts them correctly without paying for
 * locale collation (see the note on the Chinese sort in components/map/route/trails.ts).
 */
const englishKey = (t: Trail) => (t.nameEn ?? t.name).toLowerCase();
const REAL_TRAILS_EN: Trail[] = [...REAL_TRAILS].sort((a, b) => {
  const x = englishKey(a);
  const y = englishKey(b);
  return x < y ? -1 : x > y ? 1 : 0;
});

const BY_ID = new Map(REAL_TRAILS.map((t) => [t.trailId as string, t]));
const SEARCH_TEXT = new Map(TRAIL_INDEX.map((s) => [s.id, s.search]));

/**
 * One trail by its catalogue id — a Forestry Agency TrailID it inherited, or an
 * osm_r…/osm_w… id (data/trail-id-registry.json) — or `undefined` if it is missing.
 *
 * Callers must handle the miss: the catalogue is a snapshot, and a stored trip can
 * outlive the entry it was planned from.
 */
export function trailByFeedId(id: string): Trail | undefined {
  return BY_ID.get(id);
}

/**
 * How closely a trail's name matches a (lower-cased) query: 0 when a name starts with
 * it, 1 when a word of the English name does, 2 when the query only turns up somewhere
 * in the searchable text — so "jiaming" leads with Jiaming Lake National Trail rather
 * than whichever trail happens to contain those letters first in A–Z order.
 */
function matchRank(t: Trail, q: string): number {
  const en = (t.nameEn ?? '').toLowerCase();
  if (t.name.toLowerCase().startsWith(q) || en.startsWith(q)) return 0;
  if (en.split(/[\s(\-/]+/).some((w) => w.startsWith(q))) return 1;
  return 2;
}

/**
 * Search over both names and the alternate names. Closest matches come first (see
 * `matchRank`); within a rank, and with no query, trails keep the order the list reads
 * in `lang` — A–Z by English name in English, not by stroke order.
 */
export function searchTrails(query: string, limit = 30, lang: Language = 'zh'): Trail[] {
  const q = query.trim().toLowerCase();
  const ordered = lang === 'en' ? REAL_TRAILS_EN : REAL_TRAILS;
  if (!q) return ordered.slice(0, limit);
  const byRank: Trail[][] = [[], [], []];
  for (const t of ordered) {
    if (SEARCH_TEXT.get(t.trailId as string)?.includes(q)) byRank[matchRank(t, q)].push(t);
  }
  return byRank.flat().slice(0, limit);
}

/** A trail as a screen shows it: its text in one language. */
export type LocalizedTrail = Trail & {
  /**
   * The Chinese name, set only when `name` is the English one — for a small second
   * line, so a tourist can match the trail against a Chinese-only sign.
   */
  nameZh?: string;
};

/**
 * A trail's name, place and description in `lang`.
 *
 * Names are read from the catalogue by id rather than from the object handed in: a
 * trip keeps a copy of its trail, and a copy stored before the catalogue had English
 * (or before OSM renamed the trail) would otherwise show stale text. Mock rows have no
 * id and no English, so they pass through unchanged.
 */
export function localizeTrail(trail: Trail, lang: Language): LocalizedTrail {
  const current = (trail.trailId && BY_ID.get(trail.trailId)) || trail;
  if (lang !== 'en' || !current.nameEn) {
    return { ...trail, name: current.name, loc: current.loc, description: current.description };
  }
  return {
    ...trail,
    name: current.nameEn,
    loc: current.locEn ?? current.loc,
    description: current.descriptionEn ?? current.description,
    nameZh: current.name,
  };
}
