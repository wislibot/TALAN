/**
 * Tuning for track recording. Every value here is from `BUILD_TRACK_RECORDING.md`
 * and is deliberate — do not adjust one without reading why it is what it is.
 *
 * Deliberately free of imports. The whole pure core (constants → stats → filter →
 * fold) has to be runnable in plain Node so the arithmetic can be tested against
 * 20,000 synthetic points on a laptop. Pulling `expo-location` in here for one enum
 * would drag a native module into that test and make it undebuggable off-device,
 * which is why `recordingOptions` lives in `options.ts` instead.
 */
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
/**
 * Above this an implied speed is physically impossible on the ground, so the fix is
 * a multipath teleport and must not be measured with.
 *
 * ~126 km/h, raised from 8 m/s (29 km/h) after a field test. The old value was chosen
 * for hiking and quietly deleted a real journey: a walk that included a bus ride
 * reported 1.23 km over 23:48, because every fix above 29 km/h was flagged invalid
 * and `fold.ts` excludes invalid pairs from `distance_m`. The bus was drawn — as a
 * thin amber dash nobody reads as part of their track.
 *
 * The gate exists to catch a receiver claiming you crossed a ridge in three seconds,
 * which is hundreds of m/s. It was never meant to adjudicate transport mode, and it
 * is not the place to do it: a hiker taking a bus to the trailhead is the normal
 * case, not an error.
 */
export const MAX_SPEED_MS = 35;
/**
 * How many accuracy radii a displacement must cover before a weak-signal stretch is
 * measured with.
 *
 * `ACC_DEGRADED_M` answers "is this fix precise?", which is the right question for
 * drawing and the wrong one for distance. A phone inside a car reports 50-100 m — a
 * metal roof and metallised windscreen cost it its view of the sky — so every fix on a
 * drive failed that gate and `fold.ts` added nothing for the whole journey. The trip
 * read as though recording had stopped, which is the same failure the MAX_SPEED_MS note
 * above describes, arriving by a different route.
 *
 * The question distance actually needs is whether the MOVEMENT is larger than the error
 * bars on it. One 50 m step inside a 60 m circle proves nothing; three of them in a row
 * do. So a weak stretch is measured from a held baseline rather than step by step, and
 * only once the displacement from it clears this many accuracy radii.
 *
 * Two, because the error is a 2D radius: a stationary phone's wander exceeds twice its
 * own reported accuracy only about one sample in eight, and `STILL_SPEED_MS` catches the
 * slow bias creep that does. One would let a parked phone drift kilometres overnight,
 * which is the exact failure `MIN_MOVE_M` exists to prevent.
 */
export const MEASURE_ACC_K = 2;
/** Below this the walker is standing still — `moving = 0`. */
export const STILL_SPEED_MS = 0.5;
/** Median window over altitude before summing ascent. GNSS altitude is tens of metres off. */
export const ALT_SMOOTH_N = 5;
/** Ignore climbs smaller than this, or a flat walk reports 200 m of ascent. */
export const ASCENT_HYST_M = 3;
/** The UI polls SQLite at this rate while focused. */
export const UI_POLL_MS = 1_000;
