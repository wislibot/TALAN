/**
 * Small settings that must survive a relaunch — theme and language.
 *
 * Reads are synchronous on purpose. These values decide what the very first frame
 * looks like and what language it is in, and an async read means rendering the
 * wrong one and then correcting it: a white flash before the night theme, or
 * English before 繁體中文. On a screen someone opens in the dark, at altitude, that
 * flash is the worst possible moment for it.
 *
 * `expo-sqlite/kv-store` is the same store the trips use, and its `getItemSync` is
 * what makes that possible.
 */
import Storage from 'expo-sqlite/kv-store';

/**
 * Read a persisted preference, falling back when it is absent or no longer valid.
 *
 * `allowed` is checked rather than trusted: a stored value can outlive the version
 * that wrote it, and a theme of "sepia" left over from some future build must not
 * be able to render the app in a palette that does not exist.
 */
export function readPreference<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const raw = Storage.getItemSync(key);
    return raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
  } catch {
    // An unreadable store must never stop the app booting.
    return fallback;
  }
}

/** Write a preference. Failures are silent — losing one is not worth an error. */
export function writePreference(key: string, value: string): void {
  Storage.setItem(key, value).catch(() => {});
}

/**
 * The bookmarked trails, and the account whose set this device has reconciled with.
 *
 * They live here rather than beside the trips in `TripContext` because `state/tripSync`
 * has to write both, and importing them from `TripContext` would close a cycle:
 * TripContext → useTripSync → tripSync → TripContext. This module imports nothing but
 * the store, so it can be the shared bottom for both sides.
 */
export const SAVED_TRAILS_KEY = 'talan.savedTrails.v1';
/** See `adoptRemoteSavedTrails` — this is a claim of ownership, not a sync cursor. */
export const SAVED_TRAILS_OWNER_KEY = 'talan.savedTrails.owner.v1';

export const THEME_KEY = 'talan.theme.v1';
export const LANG_KEY = 'talan.lang.v1';
/**
 * Whether to draw hillshading on the maps.
 *
 * A setting rather than a constant because a tester found the relief physically
 * uncomfortable to look at, and that varies genuinely between people — the right
 * answer to "this makes me dizzy" is a switch, not a number chosen on their behalf.
 */
export const TERRAIN_KEY = 'talan.terrain.v1';
/**
 * Which ground the maps draw: the elevation tint, or aerial imagery.
 *
 * Persisted rather than per-screen because it is a way of reading a map, not a
 * per-map choice — someone who wants to see the actual canopy wants it on the trip
 * preview and the recording screen alike, and wants it again tomorrow.
 */
export const BASEMAP_KEY = 'talan.basemap.v1';
/**
 * Draw the raw fixes beside the recorded line — a field-debugging aid, not a feature.
 *
 * The drawn line is smoothed where the receiver was unsure of itself, so "the track
 * does not follow my GPS" is a claim about two lines nobody can see at once. With
 * this on, the map draws the untouched fixes over the top in magenta, and the two can
 * be compared on the walk that provoked the question. Off by default, set from the
 * probe in Settings (dev and checkpoint builds only), and read when a map mounts.
 */
export const RAW_TRACK_KEY = 'talan.rawTrack.v1';
/**
 * Whether full-screen maps tilt into a 3D view of the terrain.
 *
 * Off by default, and for the same reason `TERRAIN_KEY` exists at all: a tester found
 * on-device relief physically uncomfortable to look at, and a tilted, exaggerated version
 * of the same stimulus is a stronger dose, not a weaker one. It also costs elevation
 * tiles and GPU on a phone that may be the only way home.
 */
export const PITCH3D_KEY = 'talan.pitch3d.v1';
/**
 * The activity chosen for the last recording, offered again as the default.
 *
 * Most people do the same thing most weeks, so remembering it turns a required tap into
 * an optional one. It lives here rather than in `ThemeContext` because it is not a theme
 * and only one screen reads it — the provider would be three more values threaded through
 * a memo for a string that changes once a fortnight.
 */
export const ACTIVITY_KEY = 'talan.activity.v1';
