/**
 * The map tilted into three dimensions, when the user asks for it.
 *
 * This is the one capability that could not be had on the old stack at any effort:
 * MapLibre Native still has not shipped 3D terrain, and NLSC publishes no encoded
 * elevation to drive it with — its `DDEM05` layers return a rendered picture, not a
 * Terrain-RGB tileset where the height lives in the channel values. Mapbox's global DEM
 * is what makes this possible, and it is the reason the app is on Mapbox at all.
 *
 * **Exaggeration is ramped by zoom, not fixed** — 1.6 across the island, 1.0 at trail
 * zoom. A flat 1.0 was the first attempt and made the feature invisible: Taiwan's relief
 * is under 1% of a whole-island frame, so true scale there is indistinguishable from
 * flat. A flat 1.4 would have been worse in the other direction — Strava's stylised
 * prominence is a standing complaint among backcountry users precisely because it makes
 * slope angle harder to judge. The ramp keeps the exaggeration where nobody reads
 * gradient and drops it before the zoom where they do. See TERRAIN_EXAGGERATION.
 *
 * Full-screen surfaces only. On a 172pt trip card a pitched camera spends most of the
 * frame on sky and horizon, which is the opposite of what a thumbnail is for.
 */
import { RasterDemSource, Terrain } from '@rnmapbox/maps';

import { MAPBOX_DEM_SOURCE, MAPBOX_DEM_TILE_SIZE, TERRAIN_EXAGGERATION } from '../constants';

export function Terrain3D() {
  return (
    <RasterDemSource id="mapbox-dem" url={MAPBOX_DEM_SOURCE} tileSize={MAPBOX_DEM_TILE_SIZE}>
      <Terrain style={{ exaggeration: TERRAIN_EXAGGERATION }} />
    </RasterDemSource>
  );
}
