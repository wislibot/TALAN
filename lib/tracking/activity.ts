/**
 * What a track is — picked by the walker, never guessed.
 *
 * The label exists so Talan is usable on a Tuesday and not only on a Saturday: a run
 * should read like a run. It changes exactly one stat cell and nothing else. The peek
 * sheet stays Distance, Sunset and Altitude stay where they are because they are safety
 * instruments, and the recorder's tuning is NOT keyed off this value — sampling is
 * `timeInterval: 3s` / `distanceInterval: 10m` for every activity, which is 10–27 m of
 * spacing whether somebody is scrambling or riding.
 *
 * WHY IT IS PICKED AND NOT DETECTED
 *
 * Detection would need Talan's first custom native module (`expo-sensors` ships Pedometer
 * only, and says outright it does not deliver in the background), a fourth runtime
 * permission on an app whose pitch is safety, and Google Play Services on an app that
 * markets itself offline-first. And after all that it still cannot separate a hike from a
 * walk — the one distinction Talan cares most about, and the one that shares a speed band.
 *
 * The codebase has already ruled on this shape of problem. `constants.ts` documents a walk
 * that included a bus ride and came out as 1.23 km, because an 8 m/s gate was adjudicating
 * transport mode, and concludes: "It was never meant to adjudicate transport mode, and it
 * is not the place to do it." A classifier is the same mistake one storey up, except the
 * wrong answer gets published to a feed instead of merely mis-measured.
 *
 * Skia- and expo-free so `scripts/track-check.ts` can run the formatters under node.
 */

export const ACTIVITIES = ['hike', 'walk', 'run', 'ride'] as const;

export type Activity = (typeof ACTIVITIES)[number];

/** A stored value can outlive the version that wrote it, and null is always legal. */
export function asActivity(raw: string | null | undefined): Activity | null {
  return raw != null && (ACTIVITIES as readonly string[]).includes(raw) ? (raw as Activity) : null;
}

/**
 * Below this there is not enough distance for a rate to mean anything.
 *
 * The first fifty metres of a run are one or two accepted fixes, and dividing them by a
 * few seconds of moving time gives a number that swings between 2:00 and 20:00 per km
 * while the walker watches. The app's rule elsewhere is that a figure the source does not
 * carry does not appear, so it shows an em dash until the figure is real.
 */
const MIN_RATE_DISTANCE_M = 50;

/** Distance over moving time, in metres per second, or null when neither is meaningful. */
function rateMs(distanceM: number | null, movingMs: number | null): number | null {
  if (distanceM == null || movingMs == null) return null;
  if (distanceM < MIN_RATE_DISTANCE_M || movingMs < 1000) return null;
  const ms = distanceM / (movingMs / 1000);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/**
 * `5:30 /km` — what a runner reads.
 *
 * Against MOVING time, not elapsed, which is the convention every running app uses and the
 * reason the moving-time fix in `fold.ts` had to land before this cell could exist: the
 * jitter gate used to credit a rest as motion, so a pace tile would have divided by a
 * number that counted standing at a light as running.
 *
 * Capped at 59:59. Past that the walker is not running, and `600:00 /km` would only be a
 * wider cell that says the same nothing as an em dash.
 */
export function formatPace(distanceM: number | null, movingMs: number | null): string {
  const ms = rateMs(distanceM, movingMs);
  if (ms == null) return '—';
  // Rounded to whole seconds BEFORE the split, or 5:59.6 renders as `5:60 /km`.
  const secPerKm = Math.round(1000 / ms);
  if (secPerKm >= 3600) return '—';
  return `${Math.floor(secPerKm / 60)}:${String(secPerKm % 60).padStart(2, '0')} /km`;
}

/** `18.4 km/h` — what a cyclist reads. Same moving-time basis as the pace. */
export function formatSpeed(distanceM: number | null, movingMs: number | null): string {
  const ms = rateMs(distanceM, movingMs);
  if (ms == null) return '—';
  return `${(ms * 3.6).toFixed(1)} km/h`;
}
