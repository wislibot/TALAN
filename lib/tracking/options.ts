/**
 * The recording profile handed to `startLocationUpdatesAsync`.
 *
 * Separate from `constants.ts` only because it needs `expo-location` at runtime for
 * the accuracy and activity-type enums, and constants must stay import-free so the
 * pure core can be tested in Node. See the note there.
 */
import * as Location from 'expo-location';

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
    // `Highest`, not `High`. They are the same request on Android (both map to
    // PRIORITY_HIGH_ACCURACY) but not on iOS, where `High` is
    // kCLLocationAccuracyNearestTenMeters — the receiver is told ten metres is good
    // enough, and it obliges. `Highest` is kCLLocationAccuracyBest, what a fitness
    // app asks for. `BestForNavigation` goes further still by fusing extra sensors
    // for turn-by-turn, which is not what a walker needs and costs more battery.
    accuracy: Location.Accuracy.Highest,
    timeInterval: 3_000,
    // Five metres, not ten: at ten a switchback is two fixes and a chord across it.
    // This is the shape of the line, not its accuracy — the trade is battery and
    // roughly twice as many rows for a walk, both of which the fold absorbs.
    distanceInterval: 5,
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
