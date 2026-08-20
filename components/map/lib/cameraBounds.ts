import type { BoundingBox } from '../types';

/**
 * `[west, south, east, north]` to the corner pair a Mapbox camera wants.
 *
 * The app stores bounds the GeoJSON way — one flat array, west first. Mapbox cameras
 * want two corners, north-east first. Every screen that fits a camera to a trail needs
 * this conversion, and getting it backwards frames the antipode instead of the trail,
 * silently and with no error. One function so there is one place to be wrong.
 */
export function toCameraBounds(b: BoundingBox): { ne: [number, number]; sw: [number, number] } {
  const [west, south, east, north] = b;
  return { ne: [east, north], sw: [west, south] };
}
