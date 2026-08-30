import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import type { LngLat } from '../types';

export interface UserLocationOptions {
  /**
   * Prompt for permission on mount when it has not been decided yet.
   *
   * Leave this on where the position is the point of the screen — the active-trip
   * dashboard, the offline map. Turn it off on trip-planning surfaces: a system
   * prompt that appears while someone is reading a route preview at home arrives
   * with no visible reason, and a denial there is the one that costs, because the
   * screen that genuinely needs a fix is the one they open on the mountain.
   *
   * @defaultValue true
   */
  request?: boolean;
  /**
   * Run the foreground watch at all.
   *
   * Exists so a screen that has a BACKGROUND location task running can stand this
   * one down. The task already feeds both the stored track and the puck, so keeping
   * a foreground watch alive alongside it means two GNSS consumers drawing power for
   * the same fixes — which matters on a trip measured in days, not hours.
   *
   * Permission state is still reported when disabled; only the watch stops.
   *
   * @defaultValue true
   */
  enabled?: boolean;
}

/**
 * Why there is no position, when permission was granted and there still isn't one.
 *
 * `'servicesOff'` is the case worth naming: the app holds the permission but location
 * is switched off for the whole device, which is a different sentence to show someone
 * and a different thing for them to fix.
 */
export type LocationFailure = 'servicesOff' | 'unavailable';

export interface UserLocationState {
  /** Latest foreground-permission response, or `null` before the first check. */
  permission: Location.PermissionResponse | null;
  /**
   * Last known position as `[lng, lat]`, or `null` until the first fix.
   *
   * Cleared the moment the watch stops. Draw from this and nothing else — a puck or an
   * accuracy halo rendered from a stale fix sits frozen where the phone last was while
   * its owner walks away from it, looking authoritative the whole time.
   */
  position: LngLat | null;
  /**
   * Somewhere the phone has actually been, and NOT cleared when the watch stops.
   *
   * The weaker promise is the point. `position` answers "where is the user right now",
   * which is unanswerable with the watch off; this answers "where were they last seen",
   * which is all a *camera* needs and is exactly what every maps app flies you to.
   *
   * Conflating the two produced a real defect. `app/freeroam.tsx` stands the foreground
   * watch down while recording — correct, the background task is already drawing those
   * fixes — and the recenter button then had nothing to centre on, because the only
   * position it could see had just been nulled. Meanwhile the recorder's own last point
   * is null until a batch survives the jitter gate: `WARMUP_MS` is 15 s, `MIN_MOVE_M` is
   * 4 m, and the OS batches for another 15 s, so the button was dead for at least half a
   * minute after Start and forever if the user was standing still.
   */
  lastKnown: LngLat | null;
  /** Horizontal accuracy of the last fix in metres, if reported. */
  accuracyMeters: number | null;
  /**
   * Altitude of the last fix in metres above the WGS-84 ellipsoid, if reported.
   *
   * GNSS altitude is considerably less accurate than the horizontal fix — tens of
   * metres is normal — so treat it as a rough reading, not a barometric one.
   */
  altitudeMeters: number | null;
  /** Set when the watch could not start despite permission being granted. */
  failure: LocationFailure | null;
  /** Prompt for foreground location permission. */
  requestPermission: () => Promise<Location.PermissionResponse>;
}

/** expo-location's wording when the OS location toggle is off. */
const SERVICES_OFF = /unsatisfied device settings|location services|provider/i;

/**
 * Foreground GPS via expo-location: handles the permission prompt and a live
 * position watch. The blue dot itself is drawn by MapLibre's <UserLocation>;
 * this hook supplies the coordinate the "recenter" button flies to and the
 * data for the permission flow.
 */
export function useUserLocation({
  request = true,
  enabled = true,
}: UserLocationOptions = {}): UserLocationState {
  const [permission, requestPermission] = Location.useForegroundPermissions();
  const [position, setPosition] = useState<LngLat | null>(null);
  const [lastKnown, setLastKnown] = useState<LngLat | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [altitudeMeters, setAltitudeMeters] = useState<number | null>(null);
  const [failure, setFailure] = useState<LocationFailure | null>(null);

  // Ask once, automatically, the first time we can.
  useEffect(() => {
    if (request && permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [request, permission, requestPermission]);

  // Watch position only while permission is granted and the caller wants it.
  useEffect(() => {
    if (!permission?.granted || !enabled) {
      // Clear the live fix rather than leaving it behind. A stale position is worse
      // than none: the caller cannot tell it is stale, so anything drawn from it —
      // an accuracy halo, a puck — sits frozen at wherever the phone last was while
      // the user walks away from it, looking authoritative the whole time.
      //
      // `lastKnown` is deliberately NOT cleared here. It promises less, so it can
      // survive: a camera flying to where somebody was a minute ago is useful, where
      // a dot claiming they are still there is a lie.
      setPosition(null);
      setAccuracyMeters(null);
      setAltitudeMeters(null);
      return;
    }
    let active = true;
    let subscription: Location.LocationSubscription | undefined;

    Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        distanceInterval: 5,
        timeInterval: 2000,
      },
      (location) => {
        const at: LngLat = [location.coords.longitude, location.coords.latitude];
        setPosition(at);
        setLastKnown(at);
        setAccuracyMeters(location.coords.accuracy ?? null);
        setAltitudeMeters(location.coords.altitude ?? null);
        setFailure(null);
      },
    )
      .then((sub) => {
        if (active) {
          subscription = sub;
        } else {
          sub.remove();
        }
      })
      // Granted permission is not a fix. The watch still rejects when location is
      // off device-wide or no provider will serve us — routine on a phone in a
      // battery-saving mode, and previously an unhandled rejection that surfaced as
      // a red error overlay over the map instead of anything a hiker could act on.
      .catch((e: unknown) => {
        if (!active) return;
        const message = e instanceof Error ? e.message : String(e);
        setFailure(SERVICES_OFF.test(message) ? 'servicesOff' : 'unavailable');
      });

    return () => {
      active = false;
      subscription?.remove();
    };
  }, [permission?.granted, enabled]);

  return {
    permission,
    position,
    lastKnown,
    accuracyMeters,
    altitudeMeters,
    failure,
    requestPermission,
  };
}

/**
 * The OS's own cached fix, for when this app has none of its own.
 *
 * Covers the case `lastKnown` cannot: a recording started before the foreground watch
 * ever produced a fix, so there is nothing to remember. Android keeps a last-known
 * location from whatever last asked for one, and reading it powers up no hardware — it
 * works even while a background task owns the receiver.
 *
 * Cheap enough to call on a button press and worthless to call speculatively, so it is
 * a function rather than part of the hook's state. Never throws: no fix is the normal
 * answer on a phone that has been in a bag since yesterday.
 */
export async function getCachedFix(): Promise<LngLat | null> {
  try {
    const last = await Location.getLastKnownPositionAsync();
    return last ? [last.coords.longitude, last.coords.latitude] : null;
  } catch {
    return null;
  }
}
