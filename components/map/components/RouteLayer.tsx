import { CircleLayer, LineLayer, ShapeSource } from '@rnmapbox/maps';

import { colors } from '@/components/map/theme/tokens';
import {
  ROUTE_CASING_COLOR,
  ROUTE_CASING_WIDTH,
  ROUTE_LINE_COLOR,
  ROUTE_LINE_WIDTH,
} from '../constants';
import type { RouteTrack } from '../types';

/** First and last `[lng, lat]` of a Line/MultiLine geometry. */
function endpoints(geom: RouteTrack['geojson']['geometry']): { start: number[]; end: number[] } {
  if (geom.type === 'LineString') {
    return { start: geom.coordinates[0], end: geom.coordinates[geom.coordinates.length - 1] };
  }
  const first = geom.coordinates[0];
  const last = geom.coordinates[geom.coordinates.length - 1];
  return { start: first[0], end: last[last.length - 1] };
}

/**
 * Renders a selected route on the map: a white-cased accent-blue trail line
 * and green start / red end markers. Meant to be a child of `<MapView>`.
 * Pure geometry — no network I/O — so it works offline. Facility points are
 * rendered separately by `<FacilityMarkers>` (interactive tap popups, not
 * static GeoJSON layers).
 */
export function RouteLayer({ track }: { track: RouteTrack }) {
  const { start, end } = endpoints(track.geojson.geometry);

  const pointFc: GeoJSON.FeatureCollection<GeoJSON.Point> = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { role: 'start' }, geometry: { type: 'Point', coordinates: start } },
      { type: 'Feature', properties: { role: 'end' }, geometry: { type: 'Point', coordinates: end } },
    ],
  };

  return (
    <>
      <ShapeSource id="route-source" shape={track.geojson}>
        <LineLayer
          id="route-casing"
          style={{
            lineCap: 'round',
            lineJoin: 'round',
            lineColor: ROUTE_CASING_COLOR,
            lineWidth: ROUTE_CASING_WIDTH,
          }}
        />
        <LineLayer
          id="route-line"
          style={{
            lineCap: 'round',
            lineJoin: 'round',
            lineColor: ROUTE_LINE_COLOR,
            lineWidth: ROUTE_LINE_WIDTH,
          }}
        />
      </ShapeSource>

      <ShapeSource id="route-points-source" shape={pointFc}>
        <CircleLayer
          id="route-points"
          style={{
            circleRadius: 6,
            circleColor: ['match', ['get', 'role'], 'start', colors.success, 'end', colors.danger, ROUTE_LINE_COLOR],
            circleStrokeWidth: 1.5,
            circleStrokeColor: colors.surface,
          }}
        />
      </ShapeSource>
    </>
  );
}
