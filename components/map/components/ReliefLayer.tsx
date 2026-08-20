/**
 * Taiwan's terrain, layered over Mapbox's.
 *
 * Mapbox Outdoors already carries `hillshade` and `contour-line` worldwide, which is why
 * the app switched to it — outside Taiwan there was previously no relief and no contours
 * at all. This adds the better data on top, where better data exists.
 *
 * NLSC beats Mapbox over Taiwan on both counts that matter here. Its orthophoto is
 * 0.55 m/px to z19 across the whole island, where Mapbox Satellite is 1–2 m globally and
 * only reaches 0.3–0.6 m over selected regions — a list Taiwan is not on, and one aimed
 * at cities rather than the mountains this app is for. Its relief is a hypsometric tint
 * drawn by a cartographer rather than a hillshade computed on the phone.
 *
 * Three things make the composition simple:
 *
 * **No geofence.** The NLSC rasters are opaque on land and alpha 0 off it — the Taiwan
 * Strait as much as Tokyo — verified pixel by pixel, with a clean alpha edge at the
 * coast. Pan off the island and Mapbox's own hillshade and contours show through on
 * their own. There is no bounding box to keep in step with the data.
 *
 * **One anchor.** Everything slots below `tunnel-minor-case`, the first road layer in
 * both Mapbox styles. Ground goes under it; roads, paths and labels stay above. The
 * per-theme anchor pairs the MapLibre build needed are gone with the styles that made
 * them necessary.
 *
 * **Contours over ground.** The ground source is declared first and the contour source
 * second, so the contours land directly above whichever ground is showing rather than
 * buried under it.
 *
 * OFFLINE: these tiles are added at runtime rather than declared in the style, so
 * `createPack` never sees them and they are **not** in a downloaded region. With no
 * signal the map falls back to the packed Mapbox style, which still has its own
 * hillshade and contours — a better floor than the flat colours this used to fall back
 * to. It is also why NLSC's caching rights not being confirmed still does not block any
 * of this.
 */
import { RasterLayer, RasterSource } from '@rnmapbox/maps';

import {
  CONTOUR_OPACITY,
  CONTOUR_OPACITY_DARK,
  MAPBOX_GROUND_BEFORE_ID,
  NLSC_CONTOUR_MIN_ZOOM,
  NLSC_CONTOUR_TILES,
  NLSC_MAX_ZOOM,
  NLSC_PHOTO_MAX_ZOOM,
  NLSC_PHOTO_TILES,
  NLSC_RELIEF_TILES,
  NLSC_TILE_SIZE,
  RELIEF_OPACITY,
  RELIEF_OPACITY_DARK,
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
  return (
    <>
      {/* One anchor for everything now. `tunnel-minor-case` is the first road layer in
          both Mapbox styles, so ground goes under it and roads, paths and labels stay on
          top — the per-theme anchor pairs the MapLibre build needed are gone with the
          styles that made them necessary.

          Order still matters: the ground source is declared first and the contour source
          second, so the contours land directly above the ground rather than under it.

          The `key`s survive the port and are still load-bearing. Both branches render the
          same component type at the same position, so React reconciles them as one
          instance and mutates `id` — which crashed the app outright on MapLibre. rnmapbox
          freezes source ids the same way, so the fix stays. */}
      {satellite ? (
        <RasterSource
          key="ground-photo"
          id="talan-nlsc-photo"
          tileUrlTemplates={[NLSC_PHOTO_TILES]}
          tileSize={NLSC_TILE_SIZE}
          maxZoomLevel={NLSC_PHOTO_MAX_ZOOM}>
          <RasterLayer
            id="talan-satellite"
            belowLayerID={MAPBOX_GROUND_BEFORE_ID}
            style={{ rasterOpacity: dark ? SATELLITE_OPACITY_DARK : SATELLITE_OPACITY }}
          />
        </RasterSource>
      ) : (
        <RasterSource
          key="ground-relief"
          id="talan-nlsc-relief"
          tileUrlTemplates={[NLSC_RELIEF_TILES]}
          tileSize={NLSC_TILE_SIZE}
          maxZoomLevel={NLSC_MAX_ZOOM}>
          <RasterLayer
            id="talan-relief"
            belowLayerID={MAPBOX_GROUND_BEFORE_ID}
            style={{ rasterOpacity: dark ? RELIEF_OPACITY_DARK : RELIEF_OPACITY }}
          />
        </RasterSource>
      )}

      {contours ? (
        <RasterSource
          id="talan-nlsc-contour"
          tileUrlTemplates={[NLSC_CONTOUR_TILES]}
          tileSize={NLSC_TILE_SIZE}
          minZoomLevel={NLSC_CONTOUR_MIN_ZOOM}
          maxZoomLevel={NLSC_MAX_ZOOM}>
          <RasterLayer
            id="talan-contour"
            belowLayerID={MAPBOX_GROUND_BEFORE_ID}
            minZoomLevel={NLSC_CONTOUR_MIN_ZOOM}
            style={{ rasterOpacity: dark ? CONTOUR_OPACITY_DARK : CONTOUR_OPACITY }}
          />
        </RasterSource>
      ) : null}
    </>
  );
}
