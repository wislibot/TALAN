/**
 * Directions to a trailhead — handed to whatever maps app the phone already has.
 *
 * Deliberately not in-app turn-by-turn. Mapbox sells a Navigation SDK and it would be a
 * second renderer, a second billing meter and a second offline story, to solve a problem
 * every phone already solves: driving to the car park. The part Talan is for starts where
 * the road stops.
 *
 * `https://www.google.com/maps/dir/?api=1&destination=…` is the one URL that behaves on
 * both platforms — it opens the Google Maps app when installed and the browser when not,
 * with no per-platform branching and no `LSApplicationQueriesSchemes` entry. A `geo:` URI
 * would be more native on Android and would fail closed on iOS.
 */
import { Linking } from 'react-native';

/**
 * Open external directions to a coordinate.
 *
 * Resolves `false` when nothing on the device can handle the URL, so the caller can say
 * so rather than appearing to do nothing.
 */
export async function openDirectionsTo(lat: number, lng: number): Promise<boolean> {
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/** First coordinate of a route geometry — the trailhead, as the feed draws it. */
export function trailheadOf(
  geometry: GeoJSON.LineString | GeoJSON.MultiLineString,
): [number, number] | null {
  const first =
    geometry.type === 'LineString' ? geometry.coordinates[0] : geometry.coordinates[0]?.[0];
  if (!first || first.length < 2) return null;
  return [first[0], first[1]];
}
