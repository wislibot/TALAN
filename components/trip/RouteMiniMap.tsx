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
 * OFFLINE: tiles come from openfreemap over the network. Without signal and without a
 * downloaded region the basemap is blank — the route line still draws, because that is
 * local geometry. Downloading regions is the offline panel's job.
 */
import { Camera, Map as MapLibreMap } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { RouteLayer, TerrainLayer, getTrailTrack, type BoundingBox } from '@/components/map';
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
  const { scheme } = useTheme();

  if (!track) return null;

  return (
    <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <MapLibreMap
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        // Talan renders its own credit in the card corner; the built-in badge would
        // sit under the overlay chrome.
        attribution={false}
        logo={false}
        compass={false}>
        {/* Framed declaratively rather than through a `fitBounds` call in an effect:
            the effect runs before the native map surface exists, so the camera never
            receives it and the card opens on a whole-world view. `initialViewState`
            is applied by the map itself once it is ready. */}
        <Camera
          initialViewState={{
            bounds: padded(track.bounds),
            // Keeps the line clear of the card's rounded corners and the expand button.
            padding: { top: 22, right: 22, bottom: 22, left: 22 },
          }}
          // Many feed entries are 200 m boardwalks. Fitting one exactly puts the
          // camera past the tile source's detail, so the card fills with blank
          // landcover and the route reads as floating in nothing. Capping the zoom
          // trades a tight fit for the surrounding coastline or valley that tells
          // you where the trail actually is.
          maxZoom={15}
        />
        {/* Relief first, so it sits under the route rather than over it. */}
        <TerrainLayer dark={scheme === 'dark'} />
        <RouteLayer track={track} />
      </MapLibreMap>
    </View>
  );
}
