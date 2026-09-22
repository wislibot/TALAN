/**
 * RouteMiniMap — a real map showing one trail's geometry, sized to sit inside a card.
 *
 * Used by RoutePreview wherever a trip has a `trailId` from the Forestry Agency feed.
 * Trips built from mock rows have no id, so RoutePreview keeps its drawn fallback for
 * those rather than showing an empty map.
 *
 * Gestures are deliberately off: this lives inside vertical ScrollViews and a
 * pan-driven sheet, and a map that swallows drags there would trap the scroll. Tapping
 * the card opens the fullscreen map, which is where panning belongs.
 *
 * OFFLINE: the style and tiles come from openfreemap over the network. With no signal
 * and no downloaded region the style itself cannot be fetched — and because MapLibre
 * queues every child until the style loads, that takes the route line down with it even
 * though the geometry is bundled locally. `RouteSketch` is the answer: when the style
 * fails, the real coordinates are drawn directly instead.
 *
 * (An earlier version of this comment claimed the route "still draws, because that is
 * local geometry". It does not, and did not — that was never tested, and field testing
 * on a phone found the card completely blank.)
 */
import { Camera, MapView } from '@rnmapbox/maps';
import { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ReliefLayer, RouteLayer, getTrailTrack, toCameraBounds, type BoundingBox } from '@/components/map';
import { RouteSketch } from '@/components/trip/RouteSketch';
import { useMapReady } from '@/hooks/use-map-ready';
import { useMapLabelLocale } from '@/hooks/use-map-label-locale';
import { useMapStyle } from '@/hooks/use-map-style';
import { useTheme } from '@/state/ThemeContext';

/**
 * Smallest bounding-box span we will hand the camera, in degrees (~55 m).
 *
 * A trail whose points all round to the same coordinate yields a zero-area box, and
 * fitting a zero-area box asks the camera for infinite zoom. Padding it out keeps the
 * framing finite for the short boardwalk trails the feed is full of.
 */
const MIN_SPAN = 0.0005;

function padded([w, s, e, n]: BoundingBox): BoundingBox {
  const dx = Math.max(0, MIN_SPAN - (e - w)) / 2;
  const dy = Math.max(0, MIN_SPAN - (n - s)) / 2;
  return [w - dx, s - dy, e + dx, n + dy];
}

interface RouteMiniMapProps {
  trailId: string;
  style?: StyleProp<ViewStyle>;
}

export function RouteMiniMap({ trailId, style }: RouteMiniMapProps) {
  // Geometry is parsed per trail on demand, so memoise across re-renders of the card.
  const track = useMemo(() => getTrailTrack(trailId), [trailId]);
  const mapStyle = useMapStyle();
  const labelLocale = useMapLabelLocale();
  const { scheme, terrain, basemap } = useTheme();
  const { failed, attempt, mapEvents } = useMapReady();

  if (!track) return null;

  // No style means no layers at all, so there is nothing to lay this over — the
  // sketch replaces the map rather than sitting on top of it. Same wrapper either
  // way, so the caller's layout applies to both.
  if (failed) {
    return (
      <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
        {/* Right and bottom clear the expand button; bottom also clears the
            attribution pill. Without them the end dot lands underneath. */}
        <RouteSketch track={track} insets={{ top: 16, right: 62, bottom: 46, left: 16 }} />
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <MapView
        key={attempt}
        style={StyleSheet.absoluteFill}
        styleURL={mapStyle}
        localizeLabels={labelLocale}
        {...mapEvents}
        // Talan renders its own credit in the card corner; the built-in badge would
        // sit under the overlay chrome.
        attributionEnabled={false}
        logoEnabled={false}
        compassEnabled={false}
        scaleBarEnabled={false}>
        {/* Framed declaratively rather than through a `fitBounds` call in an effect:
            the effect runs before the native map surface exists, so the camera never
            receives it and the card opens on a whole-world view. `initialViewState`
            is applied by the map itself once it is ready. */}
        <Camera
          defaultSettings={{
            bounds: {
              ...toCameraBounds(padded(track.bounds)),
              // Keeps the line clear of the card's rounded corners and the expand button.
              paddingTop: 22,
              paddingRight: 22,
              paddingBottom: 22,
              paddingLeft: 22,
            },
          }}
          // Many feed entries are 200 m boardwalks. Fitting one exactly puts the
          // camera past the tile source's detail, so the card fills with blank
          // landcover and the route reads as floating in nothing. Capping the zoom
          // trades a tight fit for the surrounding coastline or valley that tells
          // you where the trail actually is.
          maxZoomLevel={15}
        />
        {/* Relief first, so it sits under the route rather than over it. Off entirely
            when the user has turned terrain off in Profile. */}
        {terrain === 'on' ? <ReliefLayer dark={scheme === 'dark'} satellite={basemap === 'satellite'} /> : null}
        <RouteLayer track={track} />
      </MapView>
    </View>
  );
}
