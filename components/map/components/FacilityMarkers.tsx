import type { FacilityPoint } from '../types';
import { FacilityMarker } from './FacilityMarker';

/**
 * Renders one {@link FacilityMarker} per facility on the selected trail. Meant
 * to be a child of `<MapLibreMap>`, alongside `<RouteLayer>` — kept separate
 * from it since `RouteLayer` is the pure GeoJSON-layer rendering path, while
 * this one mounts real interactive RN annotation views.
 */
export function FacilityMarkers({ facilities }: { facilities: FacilityPoint[] }) {
  return (
    <>
      {facilities.map((facility) => (
        <FacilityMarker key={facility.id} facility={facility} />
      ))}
    </>
  );
}
