/**
 * Accuracy drawn as a ring around the puck, not as a number.
 *
 * "±38 m" means nothing to most people mid-hike. A circle that visibly covers half a
 * ridge does: a fix nobody should trust ought to *look* untrustworthy. Strava draws
 * GPS strength this way and it is the right call.
 *
 * `accuracyMeters` has been available from `useUserLocation` all along and was unused
 * in the UI — this is the first thing to actually show it.
 *
 * The radius is in real metres, not pixels, using `circle-radius` with a zoom
 * expression. A fixed pixel radius would be a lie at every zoom but one.
 */
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';

import { ACC_DEGRADED_M, ACC_WARN_M } from '@/lib/tracking/constants';
import { useColors } from '@/state/ThemeContext';
import type { LngLat } from '@/components/map';

interface GpsHaloProps {
  center: LngLat | null;
  accuracyMeters: number | null;
}

/**
 * Metres per pixel at zoom z and latitude φ, which is what converts an accuracy in
 * metres into the pixel radius MapLibre wants.
 */
function metresPerPixel(lat: number, zoom: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

export function GpsHalo({ center, accuracyMeters }: GpsHaloProps) {
  const c = useColors();
  if (!center || accuracyMeters === null || accuracyMeters <= 0) return null;
  const [lng, lat] = center;

  // Tinted by how much the fix can be trusted, using the same thresholds the
  // recorder itself uses — so the ring turning amber and points being excluded from
  // distance are the same event, not two unrelated behaviours.
  const tone =
    accuracyMeters > ACC_DEGRADED_M ? c.danger : accuracyMeters > ACC_WARN_M ? c.warning : c.acc;

  const data: GeoJSON.FeatureCollection<GeoJSON.Point> = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [lng, lat] },
      },
    ],
  };

  // Interpolated across the zooms a walker actually uses. Below z10 the halo is
  // sub-pixel and pointless; above z18 it stops growing to keep the puck visible.
  const radiusForZoom = (z: number) => Math.max(4, accuracyMeters / metresPerPixel(lat, z));

  return (
    <GeoJSONSource id="gps-halo" data={data}>
      <Layer
        type="circle"
        id="gps-halo-ring"
        paint={{
          'circle-radius': [
            'interpolate',
            ['exponential', 2],
            ['zoom'],
            10,
            radiusForZoom(10),
            14,
            radiusForZoom(14),
            18,
            radiusForZoom(18),
          ],
          'circle-color': tone,
          'circle-opacity': 0.14,
          'circle-stroke-width': 1,
          'circle-stroke-color': tone,
          'circle-stroke-opacity': 0.5,
        }}
      />
    </GeoJSONSource>
  );
}
