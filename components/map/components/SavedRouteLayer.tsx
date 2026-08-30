/**
 * Somebody else's line, drawn on the map.
 *
 * `components/record/LiveTrackLayer.tsx` cannot do this and should not be made to. It
 * reads points out of the device's own SQLite by `sessionId`, subscribes to a session
 * that is still growing, and splits its geometry into trusted and untrusted runs. A
 * shared route is none of those things: it arrives as a plain array of coordinates over
 * the network, it is finished, and whoever published it already decided which fixes were
 * good enough to keep. Two different jobs that happen to both draw a line.
 *
 * It is drawn deliberately unlike the live track — dashed, and in the muted colour rather
 * than the record colour. When both are on screen at once, which is the entire point of
 * following a route, the one that is *you right now* must never be mistaken for the one
 * that is somebody's memory of last Tuesday.
 *
 * The ends are hidden on purpose. A published route is trimmed at both ends before it
 * leaves its author's phone, so it genuinely does start part-way along a path; the caller
 * passes `trimmedM` so the map can say so instead of implying the walk began mid-slope.
 */
import { LineLayer, ShapeSource } from '@rnmapbox/maps';
import { useMemo } from 'react';

import { useColors } from '@/state/ThemeContext';

import type { LngLat } from '../types';

interface SavedRouteLayerProps {
  /** `[lng, lat]` pairs, already simplified and trimmed by whoever published them. */
  coords: LngLat[];
  /**
   * Distinct id per rendered route.
   *
   * rnmapbox freezes source ids — the same `useFrozenId` constraint that crashed the
   * basemap toggle. Two of these on one map with one id is the same bug in a new place.
   */
  id?: string;
  /** Dim it when it is background context rather than the subject. */
  faded?: boolean;
}

export function SavedRouteLayer({ coords, id = 'saved-route', faded = false }: SavedRouteLayerProps) {
  const c = useColors();

  // Rebuilt only when the coordinates actually change. A new object identity every render
  // makes rnmapbox re-upload the whole geometry to the native side each frame.
  const shape = useMemo(
    () => ({
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: coords },
    }),
    [coords],
  );

  // Two points is a straight line between them, which is not a route. Below that there is
  // nothing to draw at all.
  if (coords.length < 2) return null;

  return (
    <ShapeSource id={id} shape={shape}>
      {/* A casing under the line so it stays readable over both the hypsometric tint and
          aerial imagery, neither of which can be relied on for contrast. */}
      <LineLayer
        id={`${id}-casing`}
        style={{
          lineCap: 'round',
          lineJoin: 'round',
          lineColor: '#0B0D0C',
          lineOpacity: faded ? 0.3 : 0.55,
          lineWidth: 7,
        }}
      />
      <LineLayer
        id={`${id}-line`}
        style={{
          lineCap: 'round',
          lineJoin: 'round',
          lineColor: c.tsec,
          lineOpacity: faded ? 0.5 : 0.95,
          lineWidth: 3.5,
          // Dashed, so it never reads as the line you are drawing right now.
          lineDasharray: [2, 1.6],
        }}
      />
    </ShapeSource>
  );
}

/**
 * The corner coordinates of a route, for a camera that has to frame it.
 *
 * Lives beside the layer rather than in whichever screen needed it first: every caller
 * that draws one of these lines has the same problem of pointing a camera at it, and a
 * second hand-rolled bounding box would drift from this one the moment either changed.
 */
export function boundsOf(coords: LngLat[]) {
  if (coords.length === 0) return null;
  let [west, south] = coords[0];
  let [east, north] = coords[0];
  for (const [lng, lat] of coords) {
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  }
  return { ne: [east, north] as LngLat, sw: [west, south] as LngLat };
}
