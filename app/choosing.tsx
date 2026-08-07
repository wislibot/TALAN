/**
 * Choosing — the trail-picking screen: faux terrain map, a floating search/filter bar,
 * and a draggable 3-state bottom sheet (peek / half / full) holding the trail list.
 * Tapping a trail starts the trip-setup wizard at the Route step.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { FilterModal } from '@/components/choosing/FilterModal';
import { MapBackdrop } from '@/components/choosing/MapBackdrop';
import { SearchOverlay } from '@/components/choosing/SearchOverlay';
import { SortSheet } from '@/components/choosing/SortSheet';
import { TrailRow } from '@/components/choosing/TrailRow';
import { useToast } from '@/components/ui/Toast';
import { SORTS, type Trail } from '@/data/mock';
import { searchTrails } from '@/data/trails';
import { useStrings } from '@/i18n';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip } from '@/state/TripContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

type SheetState = 'peek' | 'half' | 'full';
const ORDER: SheetState[] = ['peek', 'half', 'full'];
const SHEET_RATIO = 0.92;
const PEEK_VISIBLE = 112;

/**
 * Result density. 'photo' is for browsing ("where do I want to go?"); 'list' is for
 * comparing a shortlist ("which fits my weekend?") and roughly doubles the trails on
 * screen. It is a list-level, visible, persistent control rather than a per-row
 * gesture: a swipe on a row means "act on this item" everywhere else in mobile, and
 * this list already sits inside a pan-driven sheet, so a third recogniser would
 * misfire — badly, with cold or gloved hands.
 */
type Density = 'photo' | 'list';

export default function ChoosingScreen() {
  const insets = useSafeAreaInsets();
  const s = useStrings();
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

  // 202 real trails from the Forestry Agency feed; the query narrows them, and the
  // list is capped so the sheet never tries to mount every row at once.
  const visibleTrails = useMemo(() => searchTrails(query, 60), [query]);

  const sheetH = height * SHEET_RATIO;
  const snapFor = useCallback(
    (state: SheetState) => {
      if (!sheetH) return 0;
      if (state === 'peek') return sheetH - PEEK_VISIBLE;
      if (state === 'half') return sheetH * 0.46;
      return sheetH * 0.03;
    },
    [sheetH]
  );

  const ty = useSharedValue(0);
  const startTy = useSharedValue(0);

  useEffect(() => {
    if (sheetH) ty.value = withTiming(snapFor(sheetState), { duration: 300 });
  }, [sheetState, sheetH, snapFor, ty]);

  const cycle = useCallback(() => {
    setSheetState((cur) => ORDER[(ORDER.indexOf(cur) + 1) % ORDER.length]);
  }, []);

  const pan = Gesture.Pan()
    .onBegin(() => {
      startTy.value = ty.value;
    })
    .onUpdate((e) => {
      const min = sheetH * 0.03;
      const max = sheetH - PEEK_VISIBLE;
      ty.value = Math.min(Math.max(startTy.value + e.translationY, min), max);
    })
    .onEnd(() => {
      // Match the prototype's snap thresholds, measured from the sheet's top edge.
      const topRel = height - sheetH + ty.value;
      const next: SheetState = topRel < height * 0.28 ? 'full' : topRel < height * 0.66 ? 'half' : 'peek';
      runOnJS(setSheetState)(next);
    });

  const tap = Gesture.Tap().onEnd(() => {
    runOnJS(cycle)();
  });

  const grabberGesture = Gesture.Exclusive(pan, tap);

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: ty.value }] }));

  const onLayout = (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height);

  const openTrail = (trail: Trail) => {
    setTrail(trail);
    setSearching(false);
    setQuery('');
    router.push('/trip/route');
  };

  const dismissSearch = () => {
    setSearching(false);
    setQuery('');
  };

  const handleBack = () => {
    if (searching) dismissSearch();
    else router.back();
  };

  const topBarTop = insets.top + (searching ? 0 : 6);
  const isPeek = sheetState === 'peek';

  return (
    <View style={styles.screen} onLayout={onLayout}>
      <MapBackdrop />

      {/* locate button — sits above the sheet's peek height */}
      <Pressable
        onPress={() => toast(s.choosing.locateToast)}
        accessibilityRole="button"
        accessibilityLabel="Center on my location"
        style={[styles.locate, { bottom: PEEK_VISIBLE + 24 }]}>
        <Icon name="locate" size={20} color={c.tprim} />
      </Pressable>

      {/* Bottom sheet */}
      {height > 0 && (
        <Animated.View style={[styles.sheet, { height: sheetH }, sheetStyle]}>
          <GestureDetector gesture={grabberGesture}>
            <View
              accessibilityRole="button"
              accessibilityLabel="Expand or collapse the trail list"
              style={styles.grabberHit}>
              <View style={styles.grabber} />
            </View>
          </GestureDetector>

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
        </Animated.View>
      )}

      <SearchOverlay
        visible={searching}
        query={query}
        topOffset={topBarTop + 58}
        onDismiss={dismissSearch}
        onSelectTrail={openTrail}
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

  locate: {
    position: 'absolute', right: 16, width: 44, height: 44, borderRadius: 22, zIndex: 2,
    backgroundColor: c.raised, borderWidth: 1, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },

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
