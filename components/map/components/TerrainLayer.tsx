/**
 * Hillshading — the layer that turns a flat green rectangle into terrain.
 *
 * The basemap style is a *street* map. In a forest it draws a landcover polygon
 * and stops, which is why a trail at altitude renders as a solid green field with
 * a line across it. Nothing is broken; the style simply has nothing to say about
 * ground that has no roads on it. For a hiking app that is the wrong half of the
 * world to be good at.
 *
 * This adds relief from a digital elevation model: where the ridge is, which way
 * the ground falls, how steep the next kilometre gets. It goes *under* the route
 * line and the labels, so it changes the ground without competing with either.
 *
 * OFFLINE — READ THIS BEFORE RELYING ON IT:
 *
 * These tiles are **not** included in downloaded offline packs yet. `createPack`
 * takes a style *URL* and fetches whatever sources that style declares; this
 * source is added at runtime as a child of the map, so the downloader never sees
 * it. Offline, the hillshade simply does not draw and the map falls back to the
 * flat colours it has today — the route line and the basemap are unaffected,
 * because those come from the style and are in the pack.
 *
 * Fixing it means serving our own style JSON containing this source and pointing
 * both the map and `createPack` at that URL. Until then this is an online
 * enhancement, and the app should not imply otherwise.
 */
import { Layer, RasterDEMSource } from '@maplibre/maplibre-react-native';

import {
  TERRAIN_DEM_ENCODING,
  TERRAIN_DEM_MAX_ZOOM,
  TERRAIN_DEM_TILES,
} from '../constants';

/**
 * `hillshade` is missing from the `Layer` component's TypeScript union, which
 * lists background/circle/fill/fill-extrusion/heatmap/line/raster/symbol. The
 * *native* layer accepts it — `LayerNativeComponent` enumerates "hillshade" and
 * "color-relief", and `HillshadeLayerStyle` is defined in the style types. So
 * this is a gap in the JS wrapper's typings, not a missing capability, and the
 * cast is narrowed to exactly that gap rather than applied to the whole element.
 */
const HillshadeLayer = Layer as unknown as React.ComponentType<{
  /** Forwarded to the native layer as `layerType`. Without it nothing is built. */
  type: 'hillshade';
  id: string;
  paint: Record<string, unknown>;
  /**
   * Insert below this style layer. The prop really is `beforeId` — the `Layer`
   * implementation destructures exactly `beforeId`/`afterId`/`layerIndex` and
   * forwards them; anything else it does not recognise falls into `...rest` and
   * is silently ignored, which is a quiet way to render nothing at all.
   */
  beforeId?: string;
}>;

interface TerrainLayerProps {
  /**
   * Which style layer to sit underneath. Relief belongs below labels and below
   * the route; above them it would be shading over the things being read.
   */
  beforeId?: string;
  /** Dark themes need a lighter touch — see the paint values below. */
  dark?: boolean;
}

export function TerrainLayer({ beforeId, dark = false }: TerrainLayerProps) {
  return (
    // The layer is a *child* of the source rather than naming it through a prop.
    // That is how the rest of this module wires layers up (see RouteLayer), and
    // it is what actually associates the two.
    <RasterDEMSource
      id="talan-terrain-dem"
      tiles={[TERRAIN_DEM_TILES]}
      encoding={TERRAIN_DEM_ENCODING}
      tileSize={256}
      maxzoom={TERRAIN_DEM_MAX_ZOOM}>
      <HillshadeLayer
        type="hillshade"
        id="talan-hillshade"
        beforeId={beforeId}
        paint={{
          // Well under the spec default of 0.43, and lowered again after a tester
          // reported the relief as uncomfortable to look at.
          //
          // Two things had made it harsh. This was set *above* the default at
          // 0.55/0.45; and the crash fix below had to drop the shadow and highlight
          // colours, which fell back to spec defaults of #000000 on #FFFFFF — the
          // maximum-contrast pairing available. Until the style is bundled and those
          // colours can be set again, exaggeration is the only lever for contrast,
          // so it carries the correction on its own.
          //
          // Hillshade is context, not subject. If it ever competes with the route
          // line for attention it is wrong, because the route is the one thing on
          // this map that must never be ambiguous.
          'hillshade-exaggeration': dark ? 0.22 : 0.28,
          //
          // hillshade-illumination-direction, hillshade-illumination-altitude,
          // hillshade-shadow-color and hillshade-highlight-color are deliberately
          // NOT set. The native SDK this wrapper pins (maplibre-native Android
          // 13.2.0) compiles all four of PropertyFactory's setters for these with
          // ONLY Array<Float>/Array<String> and Expression overloads — no scalar
          // overload exists for any of them, unlike hillshade-exaggeration
          // (Float), hillshade-accent-color (Int/String), hillshade-method
          // (String) and hillshade-illumination-anchor (String), which all still
          // compile with a normal scalar path. Worse, even the Expression
          // overload for these four enforces an array return type at the native
          // mbgl engine level, so there is no plain-value expression (e.g.
          // ['to-color', hex] for a color, or a bare number for direction) that
          // satisfies it either — every attempt throws "Expected array<...> but
          // found ... instead." This is an upstream maplibre-native codegen gap
          // (tied to multidirectional-hillshade support adding a light-per-entry
          // array to these four properties, without keeping the old scalar
          // overload the JS style-spec still documents), not something fixable
          // from paint values here. Omitting them falls back to the style spec's
          // own defaults: 335° illumination direction, 0 altitude, #000000
          // shadow, #FFFFFF highlight.
          //
          // That fallback is NOT harmless — an earlier version of this comment
          // called the loss minor, and testing on a phone disproved it. Black
          // against white is the harshest pairing the property allows, and it is
          // the main reason the relief read as uncomfortable. Bundling the style
          // (where MapLibre parses these itself and never crosses this bridge) is
          // what gets the colours back; until then the exaggeration above is
          // compensating for them.
          'hillshade-accent-color': dark ? '#12160F' : '#5A6B60',
        }}
      />
    </RasterDEMSource>
  );
}
