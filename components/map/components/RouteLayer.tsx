import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';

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
 * and green start / red end markers. Meant to be a child of `<MapLibreMap>`.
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
      <GeoJSONSource id="route-source" data={track.geojson}>
        <Layer
          type="line"
          id="route-casing"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': ROUTE_CASING_COLOR, 'line-width': ROUTE_CASING_WIDTH }}
        />
        <Layer
          type="line"
          id="route-line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': ROUTE_LINE_COLOR, 'line-width': ROUTE_LINE_WIDTH }}
        />
      </GeoJSONSource>

      <GeoJSONSource id="route-points-source" data={pointFc}>
        <Layer
          type="circle"
          id="route-points"
          paint={{
            'circle-radius': 6,
            'circle-color': ['match', ['get', 'role'], 'start', colors.success, 'end', colors.danger, ROUTE_LINE_COLOR],
            'circle-stroke-width': 1.5,
            'circle-stroke-color': colors.surface,
          }}
        />
      </GeoJSONSource>
    </>
  );
}
