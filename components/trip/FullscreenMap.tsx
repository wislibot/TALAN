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
import { Camera, MapView, UserLocation } from '@rnmapbox/maps';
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
  ReliefLayer,
  getTrailFacilities,
  getTrailTrack,
  TERRAIN_PITCH,
  Terrain3D,
  toCameraBounds,
  useUserLocation,
  type BoundingBox,
  type RouteTrack,
} from '@/components/map';
import { RouteSketch } from '@/components/trip/RouteSketch';
import { useMapReady } from '@/hooks/use-map-ready';
import { useMapLabelLocale } from '@/hooks/use-map-label-locale';
import { useMapStyle } from '@/hooks/use-map-style';
import { useLanguage, useStrings } from '@/i18n';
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
  const { lang } = useLanguage();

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
            <Attribution lang={lang} />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function RealMap({ trailId }: { trailId: string }) {
  const track = useMemo(() => getTrailTrack(trailId), [trailId]);
  const { lang } = useLanguage();
  // Labelled in the app's language: 廁所 or Toilet, 排雲山莊 or Paiyun Lodge.
  const facilities = useMemo(
    () => getTrailFacilities(trailId).map((f) => (lang === 'en' ? { ...f, name: f.nameEn } : f)),
    [trailId, lang],
  );
  // Show the dot if location is already granted, but never prompt from here — this
  // opens off a planning card, and the prompt has no visible reason at that moment.
  const { permission } = useUserLocation({ request: false });
  const mapStyle = useMapStyle();
  const labelLocale = useMapLabelLocale();
  const { scheme, terrain, basemap, pitch3d } = useTheme();
  const { failed, attempt, retry, mapEvents } = useMapReady();

  if (!track) return <DrawnMap />;

  // The style could not be fetched, so MapLibre never attached a single child —
  // basemap, route, camera and all. Draw the real coordinates instead.
  if (failed) return <OfflineRoute track={track} onRetry={retry} />;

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
    <MapView
      // Remount on retry. A new native map is what re-requests the style; reusing
      // the old one just waits on a request the renderer has already abandoned.
      key={attempt}
      style={StyleSheet.absoluteFill}
      styleURL={mapStyle}
      localizeLabels={labelLocale}
      {...mapEvents}
      attributionEnabled={false}
      logoEnabled={false}
      scaleBarEnabled={false}>
      {/* Declarative, not a `fitBounds` call in an effect — the effect runs before
          the native map surface exists and the camera never receives it. */}
      <Camera
        // Pitch inside the stop, never as a loose prop — see choosing.tsx. No live
        // update needed here: this screen is entered fresh each time.
        defaultSettings={{
          pitch: pitch3d === 'on' ? TERRAIN_PITCH : 0,
          bounds: {
            ...toCameraBounds(bounds),
            paddingTop: 96,
            paddingRight: 40,
            paddingBottom: 120,
            paddingLeft: 40,
          },
        }}
        maxZoomLevel={16}
      />
      {pitch3d === 'on' ? <Terrain3D /> : null}
      {/* Relief first, so it sits under the route and the markers.
          Off entirely when the user has turned terrain off in Profile. */}
      {terrain === 'on' ? <ReliefLayer dark={scheme === 'dark'} satellite={basemap === 'satellite'} /> : null}
      <RouteLayer track={track} />
      <FacilityMarkers facilities={facilities} />
      {permission?.granted ? <UserLocation animated /> : null}
    </MapView>
  );
}

/**
 * The real route, with a line saying why there is no map under it.
 *
 * Distinct from `DrawnMap` below, and the difference matters: that one is an
 * invented squiggle for trails with no geometry at all, while this is the trail's
 * actual coordinates. Someone opening this with no signal wants to see *their*
 * route — a decorative stand-in at that moment would be worse than nothing.
 */
function OfflineRoute({ track, onRetry }: { track: RouteTrack; onRetry: () => void }) {
  const styles = useStyles();
  const s = useStrings();
  return (
    <View style={StyleSheet.absoluteFill}>
      {/* Top clears the title and close button, bottom clears the note and its
          retry button. */}
      <RouteSketch track={track} insets={{ top: 130, right: 32, bottom: 220, left: 32 }} />
      <View style={styles.offlineNote}>
        <Text style={styles.offlineText}>{s.trip.mapUnavailable}</Text>
        {/* Not decoration. MapLibre does not reliably re-request a style it has
            already failed, so signal coming back is not enough on its own —
            without this the only way out is relaunching the app. */}
        <Pressable onPress={onRetry} style={styles.retry} accessibilityRole="button">
          <Text style={styles.retryText}>{s.trip.mapRetry}</Text>
        </Pressable>
      </View>
    </View>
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

  offlineNote: {
    position: 'absolute', left: 20, right: 20, bottom: 40, zIndex: 3, gap: 10,
    paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius.md,
    backgroundColor: tint(c.card, 0.92), borderWidth: 1, borderColor: c.line,
  },
  offlineText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.tsec, textAlign: 'center' },
  retry: {
    alignSelf: 'center', height: 44, paddingHorizontal: 22, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: tint(c.acc, 0.16), borderWidth: 1, borderColor: c.acc,
  },
  retryText: { fontFamily: fonts.semibold, fontSize: 14, color: c.acc },
}));
