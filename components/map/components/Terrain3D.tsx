/**
 * The map tilted into three dimensions, when the user asks for it.
 *
 * This is the one capability that could not be had on the old stack at any effort:
 * MapLibre Native still has not shipped 3D terrain, and NLSC publishes no encoded
 * elevation to drive it with — its `DDEM05` layers return a rendered picture, not a
 * Terrain-RGB tileset where the height lives in the channel values. Mapbox's global DEM
 * is what makes this possible, and it is the reason the app is on Mapbox at all.
 *
 * **Exaggeration is 1.0 and should stay there.** Every 3D map demo ships 1.5 because it
 * photographs well. On a map people use to judge whether a slope is walkable, inflating
 * the slope is not a style choice — it is telling them the mountain is steeper than it
 * is. The terrain is dramatic enough at true scale.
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
