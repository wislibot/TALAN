/**
 * Tuning for track recording. Every value here is from `BUILD_TRACK_RECORDING.md`
 * and is deliberate — do not adjust one without reading why it is what it is.
 */
import * as Location from 'expo-location';

/**
 * Task name registered with TaskManager. Versioned because a stale registration
 * survives an app update: if the payload shape ever changes, bump this rather than
 * silently feeding new data to old handling.
 */
export const TRACK_TASK = 'talan.track.v1';

/** Drop fixes from the first moments — a cold GNSS lock settles for ~15 s. */
export const WARMUP_MS = 15_000;
/** Below this, movement is jitter. A stationary phone otherwise walks kilometres overnight. */
export const MIN_MOVE_M = 4;
/** Widen and tint the accuracy halo. */
export const ACC_WARN_M = 30;
/** `valid = 0` beyond this: kept for the line, excluded from distance. */
export const ACC_DEGRADED_M = 50;
/** ~29 km/h. Faster than this on foot is a multipath teleport, not a sprint. */
export const MAX_SPEED_MS = 8;
/** Below this the walker is standing still — `moving = 0`. */
export const STILL_SPEED_MS = 0.5;
/** Median window over altitude before summing ascent. GNSS altitude is tens of metres off. */
export const ALT_SMOOTH_N = 5;
/** Ignore climbs smaller than this, or a flat walk reports 200 m of ascent. */
export const ASCENT_HYST_M = 3;
/** The UI polls SQLite at this rate while focused. */
export const UI_POLL_MS = 1_000;

/**
 * One recording profile, deliberately. Tiering by battery is out of scope for v1.
 *
 * `deferredUpdates*` is what lets the OS batch fixes and sleep between them, and is
 * the reason the task receives an ARRAY. It is also the single biggest lever on
 * battery over a multi-day trip.
 */
export function recordingOptions(
  notificationTitle: string,
  notificationBody: string,
): Location.LocationTaskOptions {
  return {
    accuracy: Location.Accuracy.High,
    timeInterval: 3_000,
    distanceInterval: 10,
    deferredUpdatesInterval: 15_000,
    deferredUpdatesDistance: 20,

    // iOS
    showsBackgroundLocationIndicator: true,
    activityType: Location.ActivityType.Fitness,
    // iOS's own auto-pause stops a slow ascent and never resumes it.
    pausesUpdatesAutomatically: false,

    // Android: the foreground service is what keeps this alive with the screen off.
    foregroundService: { notificationTitle, notificationBody },
  };
}
