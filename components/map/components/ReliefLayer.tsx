/**
 * Terrain, drawn by a cartographer instead of by the phone.
 *
 * The complaint this answers has come up twice: the map does not look like AllTrails or
 * Strava, and the relief it did have was harsh enough to be called dizzying. Both have
 * the same cause. A street style has nothing to say about ground with no roads on it, so
 * a 3,000 m ridge rendered as a flat green field; `TerrainLayer` filled that gap by
 * computing a hillshade on-device from a raw DEM, which — with the shadow and highlight
 * colours unreachable across the native bridge, see that file — falls back to black on
 * white, the harshest pairing the property allows.
 *
 * The competitors do not compute anything. Their ground is a pre-rendered hypsometric
 * tint with the shading already baked in and tuned by someone whose job it was. For
 * Taiwan that exists, free, at NLSC: MOI_SHADERMAP for the tint and MOI_HILLSHADE's
 * companion MOI_CONTOUR_2 for labelled contour lines.
 *
 * Three things make this simple rather than clever:
 *
 * **No geofence.** The relief is opaque inside Taiwan and alpha 0 outside it, verified
 * pixel by pixel. Panning off the island stops painting relief on its own, so there is no
 * bounding box to keep in step with the data.
 *
 * **Relief under the landcover, contours over it.** The style's park/wood/grass fills are
 * translucent, so forest tints real terrain instead of hiding it. Contour labels put
 * through the same fills lose most of their contrast, so they go above.
 *
 * **Per-theme anchors.** The light and dark styles do not share layer ids, and an unknown
 * `beforeId` makes MapLibre drop the layer in silence — see RELIEF_BEFORE_ID.
 *
 * OFFLINE: like the hillshade before it, these tiles are added at runtime rather than
 * declared in the style, so `createPack` never sees them and they are **not** in a
 * downloaded region. With no signal the map falls back to the style's flat colours. That
 * is the same bargain the app already made — OpenFreeMap is the offline guarantee, this
 * is the online enhancement — and it is also why NLSC's caching rights not being
 * confirmed does not block it.
 */
import { Layer, RasterSource } from '@maplibre/maplibre-react-native';

import {
  CONTOUR_BEFORE_ID,
  CONTOUR_BEFORE_ID_DARK,
  CONTOUR_OPACITY,
  CONTOUR_OPACITY_DARK,
  NLSC_CONTOUR_MIN_ZOOM,
  NLSC_CONTOUR_TILES,
  NLSC_MAX_ZOOM,
  NLSC_RELIEF_TILES,
  NLSC_TILE_SIZE,
  RELIEF_BEFORE_ID,
  RELIEF_BEFORE_ID_DARK,
  RELIEF_OPACITY,
  RELIEF_OPACITY_DARK,
} from '../constants';

interface ReliefLayerProps {
  /** Which basemap style is loaded. Decides both the anchors and the opacities. */
  dark?: boolean;
  /**
   * Draw labelled contour lines over the relief.
   *
   * On by default on full-screen maps and worth turning off on a small card, where the
   * lines are finer than the card can resolve and read as noise.
   */
  contours?: boolean;
}

export function ReliefLayer({ dark = false, contours = true }: ReliefLayerProps) {
  const reliefBefore = dark ? RELIEF_BEFORE_ID_DARK : RELIEF_BEFORE_ID;
  const contourBefore = dark ? CONTOUR_BEFORE_ID_DARK : CONTOUR_BEFORE_ID;

  return (
    <>
      {/* Each layer is a *child* of its source rather than naming it through a prop —
          that is how the rest of this module wires layers up, and it is what actually
          associates the two. */}
      <RasterSource
        id="talan-nlsc-relief"
        tiles={[NLSC_RELIEF_TILES]}
        tileSize={NLSC_TILE_SIZE}
        maxzoom={NLSC_MAX_ZOOM}>
        <Layer
          type="raster"
          id="talan-relief"
          beforeId={reliefBefore}
          paint={{ 'raster-opacity': dark ? RELIEF_OPACITY_DARK : RELIEF_OPACITY }}
        />
      </RasterSource>

      {contours ? (
        <RasterSource
          id="talan-nlsc-contour"
          tiles={[NLSC_CONTOUR_TILES]}
          tileSize={NLSC_TILE_SIZE}
          minzoom={NLSC_CONTOUR_MIN_ZOOM}
          maxzoom={NLSC_MAX_ZOOM}>
          <Layer
            type="raster"
            id="talan-contour"
            beforeId={contourBefore}
            // On the source too, so below this zoom no tile is even requested.
            minzoom={NLSC_CONTOUR_MIN_ZOOM}
            paint={{ 'raster-opacity': dark ? CONTOUR_OPACITY_DARK : CONTOUR_OPACITY }}
          />
        </RasterSource>
      ) : null}
    </>
  );
}
