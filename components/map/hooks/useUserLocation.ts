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
  /** Last known position as `[lng, lat]`, or `null` until the first fix. */
  position: LngLat | null;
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
      // Clear the last fix rather than leaving it behind. A stale position is worse
      // than none: the caller cannot tell it is stale, so anything drawn from it —
      // an accuracy halo, a puck — sits frozen at wherever the phone last was while
      // the user walks away from it, looking authoritative the whole time.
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
        setPosition([location.coords.longitude, location.coords.latitude]);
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

  return { permission, position, accuracyMeters, altitudeMeters, failure, requestPermission };
}
