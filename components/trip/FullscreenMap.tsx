/**
 * FullscreenMap — the expanded route view behind the preview card's expand button.
 *
 * With a real trail this is a live, pannable MapLibre map: the route drawn from the
 * Forestry Agency's own geometry, that trail's published facilities as markers, and
 * the device's position when location is granted. This is the one map surface in the
 * app where gestures belong — the cards it expands from all sit inside scrollables.
 *
 * Trips built from mock rows have no `trailId`, so those keep the drawn backdrop.
 *
 * Attribution is not optional: OSM's licence requires the tile credit on the map, and
 * the trail feed's Open Government Data License requires crediting its source.
 */
import { Camera, Map as MapLibreMap, UserLocation } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { MapBackdrop } from '@/components/choosing/MapBackdrop';
import {
  Attribution,
  FacilityMarkers,
  RouteLayer,
  TerrainLayer,
  getTrailFacilities,
  getTrailTrack,
  useUserLocation,
  type BoundingBox,
} from '@/components/map';
import { useMapStyle } from '@/hooks/use-map-style';
import { useStrings } from '@/i18n';
import { makeStyles, useColors, useTheme } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const FULL_PATH = 'M74 660 C 150 520, 118 380, 214 336 S 322 176, 300 96';

interface FullscreenMapProps {
  visible: boolean;
  onClose: () => void;
  /** Forestry Agency TrailID. Absent on mock trails, which keep the drawn route. */
  trailId?: string;
}

export function FullscreenMap({ visible, onClose, trailId }: FullscreenMapProps) {
  const c = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const s = useStrings();

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={styles.screen}>
        {/* Only mounted while open: a MapLibre surface holds a GL context and a tile
            cache, and the preview cards already keep one alive per screen. */}
        {visible && trailId ? <RealMap trailId={trailId} /> : <DrawnMap />}

        <View style={[styles.titleWrap, { top: insets.top + 10 }]} pointerEvents="none">
          <Text style={styles.title}>{s.trip.routePreviewTitle}</Text>
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close map"
          style={[styles.close, { top: insets.top + 8 }]}>
          <Icon name="x" size={22} color={c.tprim} />
        </Pressable>

        {trailId ? (
          <View style={[styles.credit, { bottom: insets.bottom + 16 }]} pointerEvents="none">
            <Attribution />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function RealMap({ trailId }: { trailId: string }) {
  const track = useMemo(() => getTrailTrack(trailId), [trailId]);
  const facilities = useMemo(() => getTrailFacilities(trailId), [trailId]);
  // Show the dot if location is already granted, but never prompt from here — this
  // opens off a planning card, and the prompt has no visible reason at that moment.
  const { permission } = useUserLocation({ request: false });
  const mapStyle = useMapStyle();
  const { scheme } = useTheme();

  if (!track) return <DrawnMap />;

  // Frame the trail *and* its facilities — some sit off the trail's own box, and a
  // trailhead toilet or parking area you cannot see is no use for planning.
  const bounds: BoundingBox = [...track.bounds];
  for (const f of facilities) {
    if (f.lng < bounds[0]) bounds[0] = f.lng;
    if (f.lat < bounds[1]) bounds[1] = f.lat;
    if (f.lng > bounds[2]) bounds[2] = f.lng;
    if (f.lat > bounds[3]) bounds[3] = f.lat;
  }

  return (
    <MapLibreMap style={StyleSheet.absoluteFill} mapStyle={mapStyle} attribution={false} logo={false}>
      {/* Declarative, not a `fitBounds` call in an effect — the effect runs before
          the native map surface exists and the camera never receives it. */}
      <Camera
        initialViewState={{
          bounds,
          padding: { top: 96, right: 40, bottom: 120, left: 40 },
        }}
        maxZoom={16}
      />
      {/* Relief first, so it sits under the route and the markers. */}
      <TerrainLayer dark={scheme === 'dark'} />
      <RouteLayer track={track} />
      <FacilityMarkers facilities={facilities} />
      {permission?.granted ? <UserLocation animated /> : null}
    </MapLibreMap>
  );
}

/** The prototype's drawn route, kept for trails with no published geometry. */
function DrawnMap() {
  const colors = useColors();
  return (
    <>
      <MapBackdrop />
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 390 800" preserveAspectRatio="xMidYMid meet">
        <Path d={FULL_PATH} fill="none" stroke={colors.acc} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx={74} cy={660} r={9} fill={colors.acc} stroke={colors.bg} strokeWidth={3} />
        <Circle cx={300} cy={96} r={9} fill={colors.diffHard} stroke={colors.bg} strokeWidth={3} />
      </Svg>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  // Both the title and the close button sit over map tiles whose lightness now
  // follows the theme, so neither can hard-code a white foreground: `c.raised` is
  // #FFFFFF in the light palette, which made a white icon invisible on it.
  titleWrap: {
    position: 'absolute', left: 16, zIndex: 3, paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: radius.md, backgroundColor: tint(c.card, 0.92),
    borderWidth: 1, borderColor: c.line,
  },
  title: { fontFamily: fonts.bold, fontSize: 15, color: c.tprim },
  close: {
    position: 'absolute', right: 16, zIndex: 3, width: 40, height: 40, borderRadius: 20,
    backgroundColor: tint(c.raised, 0.92), borderWidth: 1, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
  },
  credit: { position: 'absolute', left: 16, zIndex: 3 },
}));
