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
