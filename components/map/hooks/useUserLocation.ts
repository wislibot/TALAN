import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import type { LngLat } from '../types';

export interface UserLocationState {
  /** Latest foreground-permission response, or `null` before the first check. */
  permission: Location.PermissionResponse | null;
  /** Last known position as `[lng, lat]`, or `null` until the first fix. */
  position: LngLat | null;
  /** Horizontal accuracy of the last fix in metres, if reported. */
  accuracyMeters: number | null;
  /** Prompt for foreground location permission. */
  requestPermission: () => Promise<Location.PermissionResponse>;
}

/**
 * Foreground GPS via expo-location: handles the permission prompt and a live
 * position watch. The blue dot itself is drawn by MapLibre's <UserLocation>;
 * this hook supplies the coordinate the "recenter" button flies to and the
 * data for the permission flow.
 */
export function useUserLocation(): UserLocationState {
  const [permission, requestPermission] = Location.useForegroundPermissions();
  const [position, setPosition] = useState<LngLat | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);

  // Ask once, automatically, the first time we can.
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [permission, requestPermission]);

  // Watch position only while permission is granted.
  useEffect(() => {
    if (!permission?.granted) {
      return;
    }
    let active = true;
    let subscription: Location.LocationSubscription | undefined;

    void Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        distanceInterval: 5,
        timeInterval: 2000,
      },
      (location) => {
        setPosition([location.coords.longitude, location.coords.latitude]);
        setAccuracyMeters(location.coords.accuracy ?? null);
      },
    ).then((sub) => {
      if (active) {
        subscription = sub;
      } else {
        sub.remove();
      }
    });

    return () => {
      active = false;
      subscription?.remove();
    };
  }, [permission?.granted]);

  return { permission, position, accuracyMeters, requestPermission };
}
