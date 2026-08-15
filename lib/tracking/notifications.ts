/**
 * The notification permission the foreground service needs to be *visible*.
 *
 * Android 13 (API 33) made notifications runtime-permitted. An app targeting 33+
 * that never asks cannot post anything — and the failure is silent in the worst
 * possible way: `startLocationUpdatesAsync` succeeds, the foreground service runs,
 * location keeps arriving, and the notification simply never appears. The app looks
 * like it is doing nothing while it tracks you in the background.
 *
 * That is a transparency problem, not a cosmetic one. The notification is the only
 * thing telling a hiker their phone is recording, and the OS treats it as the
 * price of running a background location service.
 *
 * `expo-location`'s config plugin does not declare POST_NOTIFICATIONS — it has no
 * reason to, since not every location app posts anything — so it is declared in
 * `app.json` under `android.permissions` and requested here.
 */
import { PermissionsAndroid, Platform } from 'react-native';

/** Android 13. Below this, notifications need no runtime grant. */
const ANDROID_TIRAMISU = 33;

export type NotificationPermission = 'granted' | 'denied' | 'blocked' | 'not-required';

/**
 * Ask for permission to show the recording notification.
 *
 * Never throws: a recording must not fail to start because the notification could
 * not be requested. The caller decides what to tell the user, and should say
 * something — recording invisibly is not a neutral outcome.
 */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  // iOS posts the background-location indicator itself and needs no grant for it.
  if (Platform.OS !== 'android') return 'not-required';
  if (typeof Platform.Version === 'number' && Platform.Version < ANDROID_TIRAMISU) {
    return 'not-required';
  }

  try {
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    if (result === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
    // NEVER_ASK_AGAIN is reported separately because it is the only one the user
    // cannot resolve from inside the app — it needs a trip to system settings.
    if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return 'blocked';
    return 'denied';
  } catch {
    return 'denied';
  }
}

/** Current state without prompting. */
export async function checkNotificationPermission(): Promise<NotificationPermission> {
  if (Platform.OS !== 'android') return 'not-required';
  if (typeof Platform.Version === 'number' && Platform.Version < ANDROID_TIRAMISU) {
    return 'not-required';
  }
  try {
    const has = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return has ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}
