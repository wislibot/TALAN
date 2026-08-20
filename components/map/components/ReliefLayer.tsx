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
 * **No geofence.** The relief is opaque on land and alpha 0 off it — the Taiwan Strait
 * as much as Tokyo — verified pixel by pixel, with a clean alpha edge at the coast.
 * Panning off the island stops painting relief on its own, so there is no bounding box to
 * keep in step with the data, and the sea keeps the basemap's own colour.
 *
 * **Above the park fill, under the landcover, and contours over both.** A national park
 * renders as a flat pale-green polygon at 0.7 that smothers the terrain, so relief goes
 * over it and the dashed boundary line stays visible above; the wood and grass fills at
 * 0.3–0.4 do tint forest onto real terrain, so relief stays under those. Contour labels
 * put through any of it lose most of their contrast, so they go on top.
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
  NLSC_PHOTO_MAX_ZOOM,
  NLSC_PHOTO_TILES,
  NLSC_RELIEF_TILES,
  NLSC_TILE_SIZE,
  RELIEF_BEFORE_ID,
  RELIEF_BEFORE_ID_DARK,
  RELIEF_OPACITY,
  RELIEF_OPACITY_DARK,
  SATELLITE_BEFORE_ID,
  SATELLITE_BEFORE_ID_DARK,
  SATELLITE_OPACITY,
  SATELLITE_OPACITY_DARK,
} from '../constants';

interface ReliefLayerProps {
  /** Which basemap style is loaded. Decides both the anchors and the opacities. */
  dark?: boolean;
  /**
   * Swap the hypsometric tint for aerial imagery.
   *
   * A different answer to the same question — what is the ground made of — and the right
   * one wherever elevation has nothing to say. Contours stay on in both, which is what
   * makes the imagery mode usable rather than pretty: a photograph tells you there is
   * forest, the contours tell you how steep it is.
   */
  satellite?: boolean;
  /**
   * Draw labelled contour lines over the relief.
   *
   * On everywhere, including the small cards, and that is a correction: the first pass
   * turned them off below full-screen on the assumption that the lines would be finer
   * than a 172pt card could resolve. Rendering the two side by side over 特富野古道
   * settled it — a hypsometric tint alone at hiking zoom is a soft brown field, because
   * one mountainside sits inside one elevation band and OSM has almost no landcover
   * there to break it up. The contours are what carry the shape, and their labels are
   * what turn "somewhere on a slope" into "the 2400 m contour". At z12 NLSC widens the
   * interval to 500 m on its own, so the lines never crowd.
   *
   * Kept as a prop for a surface that genuinely cannot afford them, not because any
   * current one wants them off.
   */
  contours?: boolean;
}

export function ReliefLayer({
  dark = false,
  contours = true,
  satellite = false,
}: ReliefLayerProps) {
  const groundBefore = satellite
    ? dark
      ? SATELLITE_BEFORE_ID_DARK
      : SATELLITE_BEFORE_ID
    : dark
      ? RELIEF_BEFORE_ID_DARK
      : RELIEF_BEFORE_ID;

  // In satellite mode the contours share the ground's anchor rather than their own. They
  // are added second, so they land directly above it — their usual anchor sits *below*
  // where opaque imagery goes, and would bury them under it.
  const contourBefore = satellite
    ? groundBefore
    : dark
      ? CONTOUR_BEFORE_ID_DARK
      : CONTOUR_BEFORE_ID;

  return (
    <>
      {/* Each layer is a *child* of its source rather than naming it through a prop —
          that is how the rest of this module wires layers up, and it is what actually
          associates the two.

          The two grounds are separate <RasterSource> elements with distinct ids rather
          than one source with a swapped `tiles` prop: `useFrozenId` freezes a source's id
          at mount, and MapLibre caches tiles per source, so reusing one would keep
          serving the old imagery from cache after the switch.

          The `key`s are load-bearing, not decoration. Distinct ids are not enough on
          their own: both branches render the same component type at the same position,
          so React reconciles them as one instance and simply updates the `id` prop —
          which is exactly what `useFrozenId` throws on. Toggling the basemap crashed the
          app outright until each branch got its own key. Nothing in the type checker or
          the linter can see this; only running it does. */}
      {satellite ? (
        <RasterSource
          key="ground-photo"
          id="talan-nlsc-photo"
          tiles={[NLSC_PHOTO_TILES]}
          tileSize={NLSC_TILE_SIZE}
          maxzoom={NLSC_PHOTO_MAX_ZOOM}>
          <Layer
            type="raster"
            id="talan-satellite"
            beforeId={groundBefore}
            paint={{ 'raster-opacity': dark ? SATELLITE_OPACITY_DARK : SATELLITE_OPACITY }}
          />
        </RasterSource>
      ) : (
        <RasterSource
          key="ground-relief"
          id="talan-nlsc-relief"
          tiles={[NLSC_RELIEF_TILES]}
          tileSize={NLSC_TILE_SIZE}
          maxzoom={NLSC_MAX_ZOOM}>
          <Layer
            type="raster"
            id="talan-relief"
            beforeId={groundBefore}
            paint={{ 'raster-opacity': dark ? RELIEF_OPACITY_DARK : RELIEF_OPACITY }}
          />
        </RasterSource>
      )}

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
