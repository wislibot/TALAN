import {
  Camera,
  type CameraRef,
  Map as MapLibreMap,
  UserLocation,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, fontSize, fontWeight, radius, spacing } from '@/components/map/theme/tokens';
import {
  DEFAULT_ZOOM,
  HEHUANSHAN_CENTER,
  HEHUANSHAN_REGION,
  MAP_STYLE_URL,
} from '../constants';
import { useOfflineRegion } from '../hooks/useOfflineRegion';
import { useUserLocation } from '../hooks/useUserLocation';
import { getTrailFacilities, getTrailTrack, TRAIL_INDEX, trailRegion } from '../route/trails';
import { Attribution } from './Attribution';
import { FacilityMarkers } from './FacilityMarkers';
import { MapControls } from './MapControls';
import { OfflinePanel } from './OfflinePanel';
import { RouteChip } from './RouteChip';
import { RouteLayer } from './RouteLayer';
import { RouteList } from './RouteList';

const RECENTER_ZOOM = 15;
const ZOOM_STEP = 1;

/**
 * The offline-map screen: a full-screen MapLibre map centred on Hehuanshan with
 * the live GPS dot, a recenter button, persistent OSM attribution, and the
 * single-region offline download panel.
 */
export function MapScreen() {
  const cameraRef = useRef<CameraRef>(null);
  const didAutoCenter = useRef(false);
  const { permission, position, requestPermission } = useUserLocation();

  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [listOpen, setListOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedTrack = useMemo(() => (selectedId ? getTrailTrack(selectedId) : null), [selectedId]);
  const facilities = useMemo(() => (selectedId ? getTrailFacilities(selectedId) : []), [selectedId]);

  // The bottom offline panel follows the selection: a chosen trail's own area,
  // or the default Hehuanshan region when nothing is selected.
  const activeRegion = useMemo(
    () => (selectedTrack ? trailRegion(selectedTrack) : HEHUANSHAN_REGION),
    [selectedTrack],
  );
  const offline = useOfflineRegion(activeRegion);

  const selectRoute = (id: string) => {
    setSelectedId(id);
    setListOpen(false);
  };

  const recenter = () => {
    if (position) {
      cameraRef.current?.flyTo({ center: position, zoom: RECENTER_ZOOM, duration: 800 });
    }
  };

  const zoomIn = () => {
    cameraRef.current?.zoomTo(Math.min(zoom + ZOOM_STEP, activeRegion.maxZoom), { duration: 250 });
  };

  const zoomOut = () => {
    cameraRef.current?.zoomTo(Math.max(zoom - ZOOM_STEP, activeRegion.minZoom), { duration: 250 });
  };

  // When a route is picked, centre the map on it — framing the trail *and* its
  // facilities (some sit just off the trail's own bounding box). `padding` keeps
  // the content clear of the overlays at the top and the offline panel at the bottom.
  useEffect(() => {
    if (!selectedTrack) return;
    const bounds: [number, number, number, number] = [...selectedTrack.bounds];
    for (const f of facilities) {
      if (f.lng < bounds[0]) bounds[0] = f.lng;
      if (f.lat < bounds[1]) bounds[1] = f.lat;
      if (f.lng > bounds[2]) bounds[2] = f.lng;
      if (f.lat > bounds[3]) bounds[3] = f.lat;
    }
    cameraRef.current?.fitBounds(bounds, {
      padding: { top: 160, right: 48, bottom: 280, left: 48 },
      duration: 700,
    });
  }, [selectedTrack, facilities]);

  // On the first GPS fix — and only while no route is selected — recentre on the
  // user's real location so the blue dot sits under the map centre. Runs once, so
  // panning, route selection, and the recenter button stay under the user's
  // control afterwards.
  useEffect(() => {
    if (position && !selectedId && !didAutoCenter.current) {
      didAutoCenter.current = true;
      cameraRef.current?.flyTo({ center: position, zoom: DEFAULT_ZOOM, duration: 800 });
    }
  }, [position, selectedId]);

  const granted = permission?.granted ?? false;

  return (
    <View style={styles.root}>
      <MapLibreMap
        style={StyleSheet.absoluteFill}
        mapStyle={MAP_STYLE_URL}
        attribution={false}
        logo={false}
        onRegionDidChange={(e) => setZoom(e.nativeEvent.zoom)}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{ center: HEHUANSHAN_CENTER, zoom: DEFAULT_ZOOM }}
        />
        {selectedTrack ? <RouteLayer track={selectedTrack} /> : null}
        {selectedTrack ? <FacilityMarkers key={selectedTrack.id} facilities={facilities} /> : null}
        {granted ? <UserLocation animated /> : null}
      </MapLibreMap>

      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <View style={styles.topRow} pointerEvents="box-none">
          <Attribution />
          <RoutesButton open={listOpen} onPress={() => setListOpen((o) => !o)} />
          {selectedTrack ? (
            <RouteChip track={selectedTrack} onClear={() => setSelectedId(null)} />
          ) : null}
          {listOpen ? (
            <RouteList
              items={TRAIL_INDEX}
              selectedId={selectedId}
              onSelect={selectRoute}
              onClose={() => setListOpen(false)}
            />
          ) : null}
        </View>

        <View style={styles.bottom} pointerEvents="box-none">
          {!granted ? (
            <PermissionBanner
              canAskAgain={permission?.canAskAgain ?? true}
              onPress={() => void requestPermission()}
            />
          ) : null}

          <View style={styles.recenterRow} pointerEvents="box-none">
            <MapControls
              zoom={zoom}
              minZoom={activeRegion.minZoom}
              maxZoom={activeRegion.maxZoom}
              onZoomIn={zoomIn}
              onZoomOut={zoomOut}
              onRecenter={recenter}
              recenterDisabled={!position}
            />
          </View>

          {selectedTrack? <OfflinePanel region={activeRegion} controller={offline} /> : null}
        </View>
      </SafeAreaView>
    </View>
  );
}

function RoutesButton({ open, onPress }: { open: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Show trails"
      style={({ pressed }) => [styles.routesButton, pressed && styles.routesButtonPressed]}
    >
      <Text style={styles.routesButtonText}>{`🧭  Trails  ${open ? '▲' : '▾'}`}</Text>
    </Pressable>
  );
}

function PermissionBanner({
  canAskAgain,
  onPress,
}: {
  canAskAgain: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.banner} onPress={onPress} accessibilityRole="button">
      <Text style={styles.bannerText}>
        {canAskAgain
          ? 'Location is off — tap to show your position on the map.'
          : 'Location is blocked — enable it in Settings to see your position.'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
  },
  topRow: {
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  routesButton: {
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignSelf: 'flex-start',
  },
  routesButtonPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  routesButtonText: {
    color: colors.textPrimary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  bottom: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  recenterRow: {
    alignItems: 'flex-end',
  },
  banner: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  bannerText: {
    color: colors.textInverse,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
});
