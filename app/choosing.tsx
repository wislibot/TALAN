/**
 * Choosing — the trail-picking screen: a real map, a floating search/filter bar, and a
 * draggable 3-state bottom sheet (peek / half / full) holding the trail list. Tapping a
 * trail — on the map or in the list — starts the trip-setup wizard at the Route step.
 *
 * The map used to be `MapBackdrop`: a hand-drawn gradient with five hard-coded cluster
 * pills. It read convincingly in a screenshot and could not be panned, zoomed, located on
 * or tapped, and its counts were invented. Both real controls on it were lies — the
 * locate button raised a toast saying "Centering on your location…" and did nothing.
 *
 * Now the pills are real clusters over the 202 trails in the Forestry Agency feed, the
 * locate button locates, and picking a trail off the map and picking it out of the list
 * are the same action.
 */
import { Camera, MapView, UserLocation, UserTrackingMode } from '@rnmapbox/maps';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { DraggableSheet, PEEK_VISIBLE, type SheetState } from '@/components/ui/DraggableSheet';
import { FilterModal } from '@/components/choosing/FilterModal';
import { SearchOverlay } from '@/components/choosing/SearchOverlay';
import { TrailPointsLayer } from '@/components/choosing/TrailPointsLayer';
import { SortSheet } from '@/components/choosing/SortSheet';
import { TrailRow } from '@/components/choosing/TrailRow';
import { MapControls, nextFollowMode, type FollowMode } from '@/components/ui/MapControls';
import { useToast } from '@/components/ui/Toast';
import {
  getCachedFix,
  FLY_MS,
  FOLLOW_ZOOM,
  ReliefLayer,
  TERRAIN_PITCH,
  Terrain3D,
  useUserLocation,
} from '@/components/map';
import { SORTS, type Trail } from '@/data/mock';
import { searchTrails, trailByFeedId } from '@/data/trails';
import type { PlaceHit } from '@/lib/geocode';
import { useMapLabelLocale } from '@/hooks/use-map-label-locale';
import { useMapStyle } from '@/hooks/use-map-style';
import { useLanguage, useStrings } from '@/i18n';
import { makeStyles, useColors, useTheme } from '@/state/ThemeContext';
import { useTrip } from '@/state/TripContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

// The sheet itself now lives in components/ui/DraggableSheet, shared with the record
// screen. PEEK_VISIBLE is still needed here: the locate button is positioned against
// it and would sit under the sheet otherwise.

/**
 * Result density. 'photo' is for browsing ("where do I want to go?"); 'list' is for
 * comparing a shortlist ("which fits my weekend?") and roughly doubles the trails on
 * screen. It is a list-level, visible, persistent control rather than a per-row
 * gesture: a swipe on a row means "act on this item" everywhere else in mobile, and
 * this list already sits inside a pan-driven sheet, so a third recogniser would
 * misfire — badly, with cold or gloved hands.
 */
type Density = 'photo' | 'list';

/**
 * Zoom a picked place lands at.
 *
 * Wider than the locate button's, because a place is a destination you are looking at
 * rather than a spot you are standing on — you want the valley around it, not the car
 * park you are in.
 */
const PLACE_ZOOM = 12;

export default function ChoosingScreen() {
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const { lang } = useLanguage();
  const toast = useToast();
  const { setTrail } = useTrip();
  const c = useColors();
  const styles = useStyles();
  const [density, setDensity] = useState<Density>('photo');

  const [height, setHeight] = useState(0);
  const [sheetState, setSheetState] = useState<SheetState>('peek');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [sortIndex, setSortIndex] = useState(0);
  const [sortOpen, setSortOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeChips, setActiveChips] = useState<string[]>([]);

  // The OSM catalogue, in the order the list reads in this language; the query narrows
  // it (either language finds a trail), and the list is capped so the sheet never
  // tries to mount every row at once.
  const visibleTrails = useMemo(() => searchTrails(query, 60, lang), [query, lang]);

  const onLayout = (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height);

  const openTrail = useCallback(
    (trail: Trail) => {
      setTrail(trail);
      setSearching(false);
      setQuery('');
      router.push('/trip/route');
    },
    [setTrail],
  );

  const dismissSearch = useCallback(() => {
    setSearching(false);
    setQuery('');
  }, []);

  const handleBack = () => {
    if (searching) dismissSearch();
    else router.back();
  };

  const mapStyle = useMapStyle();
  const labelLocale = useMapLabelLocale();
  const { scheme, terrain, basemap, setBasemap, pitch3d } = useTheme();
  const { position, lastKnown, permission } = useUserLocation({ request: false });
  const cameraRef = useRef<Camera>(null);
  const [follow, setFollow] = useState<FollowMode>('off');

  /**
   * Same three-state cycle as the record screen, and the same rule: the map is the
   * authority on whether it is still locked on, so a pan drops it back to off.
   */
  const onFollowPress = useCallback(async () => {
    // Same fallback chain as the record screen. This screen never stands its watch down,
    // so `position` is only missing before the first fix — but that is precisely when
    // somebody opens the picker and reaches for the button, and the OS usually has a
    // cached fix from whatever asked for one last.
    const fix = position ?? lastKnown ?? (await getCachedFix());
    if (!fix) {
      toast(s.map.noFix);
      return;
    }
    const next = nextFollowMode(follow);
    if (follow === 'off') {
      cameraRef.current?.setCamera({
        centerCoordinate: fix,
        zoomLevel: FOLLOW_ZOOM,
        animationDuration: FLY_MS,
      });
      setTimeout(() => setFollow(next), FLY_MS + 60);
      return;
    }
    setFollow(next);
  }, [follow, position, lastKnown, toast, s.map.noFix]);

  /**
   * A geocoded place moves the camera; it does not start a trip.
   *
   * The wizard needs a route — length, high point, geometry — and a place has none of
   * those. Synthesising them to make the flow uniform would put invented figures in front
   * of someone deciding what to walk, which is the same reason a recorded track never
   * became a `SavedTrip`.
   */
  const onSelectPlace = useCallback(
    (place: PlaceHit) => {
      dismissSearch();
      setSheetState('peek');
      cameraRef.current?.setCamera({
        centerCoordinate: place.center,
        zoomLevel: PLACE_ZOOM,
        animationDuration: FLY_MS,
      });
    },
    [dismissSearch],
  );

  const onBasemapPress = useCallback(() => {
    const next = basemap === 'satellite' ? 'terrain' : 'satellite';
    setBasemap(next);
    toast(next === 'satellite' ? s.map.satelliteOn : s.map.terrainOn);
  }, [basemap, setBasemap, toast, s.map.satelliteOn, s.map.terrainOn]);

  /**
   * A tap on the map opens the same wizard a tap on a list row does.
   *
   * The map speaks feed ids and the wizard wants a `Trail`, so this is the one place
   * that bridges them — and it bails rather than guessing if the id is unknown, because
   * a half-populated Trail downstream is worse than nothing happening.
   */
  const onMapSelect = useCallback(
    (trailId: string) => {
      const trail = trailByFeedId(trailId);
      if (trail) openTrail(trail);
    },
    [openTrail],
  );

  /**
   * Tilt after the map exists, not as a prop.
   *
   * Two ways to get this wrong, and this screen hit both. A loose `pitch` prop is folded
   * into a CameraStop carrying *only* pitch — no centre, no zoom — and the native side
   * fills the gaps from nothing, which opened the map on the equator at the right
   * longitude. Keying the Camera to remount instead was worse: `defaultSettings` is the
   * camera for when the *map* first loads, so remounting after that applied neither the
   * pitch nor the position.
   *
   * So pitch ships twice: inside `defaultSettings`, which is a complete stop and is
   * correct at first load, and through the ref afterwards, where a partial stop updates
   * the live camera without disturbing where the user has panned to.
   */
  useEffect(() => {
    cameraRef.current?.setCamera({
      pitch: pitch3d === 'on' ? TERRAIN_PITCH : 0,
      animationDuration: 400,
    });
  }, [pitch3d]);

  const topBarTop = insets.top + (searching ? 0 : 6);
  const isPeek = sheetState === 'peek';

  return (
    <View style={styles.screen} onLayout={onLayout}>
      <MapView
        style={StyleSheet.absoluteFill}
        styleURL={mapStyle}
        localizeLabels={labelLocale}
        attributionEnabled={false}
        logoEnabled={false}
        compassEnabled={false}
        scaleBarEnabled={false}>
        <Camera
          ref={cameraRef}
          // props into a CameraStop, and a stop carrying only `pitch` has no centre or
          // zoom — the native side fills those from nothing and the map opens on the
          // equator. Turning 3D on sent the picker to Sulawesi at the right longitude.
          // `key` remounts the camera when the setting flips, which is what makes a
          // default-only value still respond to the toggle.
          // The whole island, because the question this screen answers is "where do I
          // want to go?" — which needs everywhere on screen, not wherever you happen to
          // be standing.
          defaultSettings={{
            centerCoordinate: [120.957, 23.47],
            zoomLevel: 7,
            pitch: pitch3d === 'on' ? TERRAIN_PITCH : 0,
          }}
          followUserLocation={follow !== 'off'}
          followUserMode={
            follow === 'off'
              ? undefined
              : follow === 'heading'
                ? UserTrackingMode.FollowWithHeading
                : UserTrackingMode.Follow
          }
          onUserTrackingModeChange={(e) => {
            if (!e.nativeEvent.payload.followUserLocation) setFollow('off');
          }}
        />
        {pitch3d === 'on' ? <Terrain3D /> : null}
        {terrain === 'on' ? (
          <ReliefLayer dark={scheme === 'dark'} satellite={basemap === 'satellite'} />
        ) : null}
        <TrailPointsLayer onSelect={onMapSelect} />
        {permission?.granted ? <UserLocation /> : null}
      </MapView>

      {/* Above the sheet's peek height, mirroring the record screen's stack. */}
      <View style={[styles.controls, { bottom: PEEK_VISIBLE + 24 }]} pointerEvents="box-none">
        <MapControls
          follow={follow}
          onFollowPress={onFollowPress}
          basemap={basemap}
          onBasemapPress={onBasemapPress}
          canLocate={!!permission?.granted}
        />
      </View>

      {/* Bottom sheet */}
      <DraggableSheet
        state={sheetState}
        onChange={setSheetState}
        height={height}
        grabberLabel="Expand or collapse the trail list">
        <>
          {isPeek ? (
            <Text style={styles.summary}>{s.choosing.summaryCount.replace('{n}', String(visibleTrails.length))}</Text>
          ) : (
            <>
              <View style={styles.sheetHead}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chips}>
                  {s.choosing.filterChips.map((label) => {
                    const active = activeChips.includes(label);
                    return (
                      <Pressable
                        key={label}
                        onPress={() =>
                          setActiveChips((cur) =>
                            cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label]
                          )
                        }
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        style={[styles.chip, active && styles.chipActive]}>
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
                        <Icon name="chevronRight" size={12} color={active ? c.acc : c.tsec} />
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* sort button, pinned right over a fade — mirrors `.sortwrap` */}
                <View style={styles.sortWrap} pointerEvents="box-none">
                  <LinearGradient
                    colors={[`${c.bg}00`, c.bg]}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 0.22, y: 0.5 }}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  />
                  <View
                    style={styles.density}
                    accessibilityRole="radiogroup"
                    accessibilityLabel={s.choosing.densityLabel}>
                    {(['photo', 'list'] as const).map((d) => {
                      const active = density === d;
                      return (
                        <Pressable
                          key={d}
                          onPress={() => setDensity(d)}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                          accessibilityLabel={d === 'photo' ? s.choosing.densityPhoto : s.choosing.densityList}
                          style={[styles.densityBtn, active && styles.densityBtnActive]}>
                          <Icon
                            name={d === 'photo' ? 'layers' : 'sort'}
                            size={15}
                            color={active ? c.accInk : c.tsec}
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                  <Pressable onPress={() => setSortOpen(true)} accessibilityRole="button" style={styles.sortBtn}>
                    <Icon name="sort" size={16} color={c.tprim} />
                    <Text style={styles.sortText}>{SORTS[sortIndex].replace('Most ', '')}</Text>
                  </Pressable>
                </View>
              </View>

              <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
                {visibleTrails.map((t) => (
                  <TrailRow key={t.trailId ?? t.name} trail={t} onPress={openTrail} dense={density === 'list'} />
                ))}
                <View style={{ height: insets.bottom + 24 }} />
              </ScrollView>
            </>
          )}
        </>
      </DraggableSheet>

      <SearchOverlay
        visible={searching}
        query={query}
        topOffset={topBarTop + 58}
        onDismiss={dismissSearch}
        onSelectTrail={openTrail}
        onSelectPlace={onSelectPlace}
      />

      {/* Top bar sits above the search scrim so it stays interactive */}
      <View style={[styles.topBar, { top: topBarTop }]} pointerEvents="box-none">
        <View style={[styles.searchBar, searching && styles.searchBarActive]}>
          <Pressable onPress={handleBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10}>
            <Icon name="back" size={22} color={c.tprim} />
          </Pressable>
          {searching ? (
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder={s.choosing.searchPlaceholder}
              placeholderTextColor={c.tmut}
              style={styles.searchInput}
              returnKeyType="search"
              accessibilityLabel="Search"
            />
          ) : (
            <Pressable style={styles.searchFake} onPress={() => setSearching(true)} accessibilityRole="search">
              <Text style={styles.searchFakeText} numberOfLines={1}>{s.choosing.searchPlaceholder}</Text>
            </Pressable>
          )}
          {!searching && (
            <Pressable onPress={() => setFiltersOpen(true)} accessibilityRole="button" accessibilityLabel="Open filters" hitSlop={8}>
              <Icon name="filter" size={20} color={c.tprim} />
            </Pressable>
          )}
        </View>

        {!searching && (
          <Pressable onPress={() => toast(s.choosing.weatherToast)} accessibilityRole="button" style={styles.weather}>
            <Text style={styles.weatherText}>{s.choosing.weather}</Text>
          </Pressable>
        )}
      </View>

      <SortSheet
        visible={sortOpen}
        selected={sortIndex}
        onSelect={(i) => { setSortIndex(i); setSortOpen(false); }}
        onClose={() => setSortOpen(false)}
      />
      <FilterModal visible={filtersOpen} onClose={() => setFiltersOpen(false)} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },

  topBar: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, zIndex: 7 },
  searchBar: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 12,
    borderRadius: 23, backgroundColor: tint(c.card, 0.97), borderWidth: 1, borderColor: c.line,
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  searchBarActive: { borderColor: c.acc, transform: [{ scale: 1.02 }] },
  searchFake: { flex: 1 },
  searchFakeText: { ...type.body, color: c.tmut },
  searchInput: { flex: 1, ...type.body, color: c.tprim, padding: 0 },
  weather: {
    height: 46, paddingHorizontal: 15, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tint(c.card, 0.97), borderWidth: 1, borderColor: c.line,
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  weatherText: { ...type.label, color: c.tprim },

  controls: { position: 'absolute', right: 16, zIndex: 2 },

  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 4,
    backgroundColor: c.bg, borderWidth: 1, borderColor: c.line, borderBottomWidth: 0,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 36, shadowOffset: { width: 0, height: -14 }, elevation: 24,
  },
  grabberHit: { height: 28, alignItems: 'center', justifyContent: 'center' },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: c.line },
  summary: { ...type.heading, color: c.tprim, paddingHorizontal: 18, paddingTop: 2, paddingBottom: 18 },

  sheetHead: { borderBottomWidth: 1, borderBottomColor: c.line, justifyContent: 'center' },
  // Right padding must clear the whole pinned cluster (density toggle + gap + sort
  // button + its padding), or the last chip sits underneath it at rest.
  chips: { gap: 8, paddingHorizontal: 14, paddingVertical: 12, paddingRight: 232 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12,
    borderRadius: 17, backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
  },
  chipActive: { backgroundColor: tint(c.acc, 0.16), borderColor: c.acc },
  chipText: { ...type.label, color: c.tsec },
  chipTextActive: { color: c.acc },
  // paddingLeft is the runway the gradient needs to fade the scrolling chips out
  // before they reach the opaque controls — without it a chip is simply guillotined.
  sortWrap: { position: 'absolute', right: 0, top: 0, bottom: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 72, paddingRight: 12 },
  sortBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 13,
    borderRadius: 17, backgroundColor: c.raised, borderWidth: 1, borderColor: c.line,
  },
  sortText: { ...type.labelSemibold, color: c.tprim },

  density: {
    flexDirection: 'row', alignItems: 'center', height: 34, borderRadius: 17, padding: 3,
    backgroundColor: c.raised, borderWidth: 1, borderColor: c.line,
  },
  densityBtn: { width: 32, height: 26, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  densityBtnActive: { backgroundColor: c.acc },

  list: { flex: 1 },
}));
