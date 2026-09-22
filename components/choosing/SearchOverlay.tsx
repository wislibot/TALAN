/**
 * SearchOverlay — port of the prototype's search-focus state: a blurred scrim over the
 * map plus a panel that reveals "Import a route" + Recent/Saved with a staggered fade,
 * swapping to results as soon as the user types: matching trails from the bundled
 * catalogue first (instant, offline, and the thing a trip is planned around), then
 * places from the geocoder. They stay two sections — see lib/geocode.ts for why.
 *
 * Closing mirrors the opening: the overlay stays mounted for ~440ms so its sections can
 * fade + slide out on their own staggered delays before unmounting.
 *
 * FLAGGED: the prototype used CSS `backdrop-filter: blur(12px)`. RN has no equivalent,
 * so this uses expo-blur's BlurView (native blur) with a dark tint to match.
 */
import { BlurView } from 'expo-blur';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip } from '@/state/TripContext';
import { Icon } from '@/components/Icon';
import { TrailRow } from '@/components/choosing/TrailRow';
import { useToast } from '@/components/ui/Toast';
import { RECENT, type Trail } from '@/data/mock';
import { searchTrails, trailByFeedId } from '@/data/trails';
import { searchPlaces, type PlaceHit } from '@/lib/geocode';
import { useLanguage, useStrings } from '@/i18n';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const IMPORT_FORMATS = ['GPX', 'KML', 'TCX'] as const;
const CLOSE_MS = 440;

/** Trail rows shown while typing: enough to find one, few enough that places still show. */
const TRAIL_RESULTS = 6;

interface SearchOverlayProps {
  visible: boolean;
  query: string;
  topOffset: number;
  onDismiss: () => void;
  onSelectTrail: (trail: Trail) => void;
  /** Move the map to a geocoded place. Places are looked at, not planned around. */
  onSelectPlace: (place: PlaceHit) => void;
}

/**
 * Wait this long after the last keystroke before asking Mapbox.
 *
 * Geocoding is billed per request, so firing on every character would bill a word eight
 * times to show the result of the eighth. Long enough to skip the middle of a word, short
 * enough that the list feels like it is keeping up.
 */
const DEBOUNCE_MS = 300;

/**
 * Fades + slides its children, with separate in/out delays so the sections cascade
 * both on open and on close (matching the prototype's transition-delay rules).
 */
function Staggered({
  open, inDelay, outDelay, children,
}: { open: boolean; inDelay: number; outDelay: number; children: ReactNode }) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: open ? 1 : 0,
      duration: 160,
      delay: open ? inDelay : outDelay,
      useNativeDriver: true,
    }).start();
  }, [open, inDelay, outDelay, anim]);

  return (
    <Animated.View
      style={{
        opacity: anim,
        transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
      }}>
      {children}
    </Animated.View>
  );
}

export function SearchOverlay({
  visible,
  query,
  topOffset,
  onDismiss,
  onSelectTrail,
  onSelectPlace,
}: SearchOverlayProps) {
  const colors = useColors();
  const styles = useStyles();
  const s = useStrings();
  const { lang } = useLanguage();
  const toast = useToast();
  const { savedTrailIds } = useTrip();

  // Resolved here rather than stored: bookmarks are ids, and the trail behind an id
  // comes from the bundled catalogue, which can change under them between releases.
  const saved = savedTrailIds
    .map(trailByFeedId)
    .filter((t): t is NonNullable<typeof t> => t != null);

  // Keep the tree mounted through the close so the exit cascade can play.
  const [mounted, setMounted] = useState(visible);
  const scrim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.timing(scrim, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      return;
    }
    if (!mounted) return;
    Animated.timing(scrim, { toValue: 0, duration: 260, delay: 120, useNativeDriver: true }).start();
    const t = setTimeout(() => setMounted(false), CLOSE_MS);
    return () => clearTimeout(t);
  }, [visible, mounted, scrim]);

  const typing = query.trim().length > 0;
  const [hits, setHits] = useState<PlaceHit[]>([]);

  // Local and synchronous, so trails appear on the first keystroke with or without a
  // connection; places follow once the debounced request answers.
  const trailHits = useMemo(
    () => (typing ? searchTrails(query, TRAIL_RESULTS, lang) : []),
    [query, typing, lang],
  );

  /**
   * Ask Mapbox for places, debounced and abortable.
   *
   * Above the `!mounted` early return because hooks cannot live below one. The abort is
   * what stops a slow request for "yu" landing after a fast one for "yushan" and
   * replacing the better list with the worse.
   */
  useEffect(() => {
    if (!visible || !typing) {
      setHits([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void searchPlaces(query, process.env.EXPO_PUBLIC_MAPBOX_TOKEN, controller.signal, lang).then(
        setHits,
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, visible, typing, lang]);

  if (!mounted) return null;

  return (
    <>
      <Animated.View style={[styles.scrim, { opacity: scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} accessibilityLabel={s.choosing.closeSearch}>
          {/* `experimentalBlurMethod` is required for a real blur on Android; without it
              expo-blur only dims, and the sheet behind stays legible. No-op on iOS. */}
          <BlurView
            intensity={60}
            tint="dark"
            experimentalBlurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}>
            <View style={styles.scrimTint} />
          </BlurView>
        </Pressable>
      </Animated.View>

      <View style={[styles.panel, { top: topOffset }]} pointerEvents={visible ? 'box-none' : 'none'}>
        <ScrollView
          contentContainerStyle={styles.panelContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {typing ? (
            trailHits.length === 0 && hits.length === 0 ? (
              <Staggered open={visible} inDelay={0} outDelay={0}>
                <Text style={styles.empty}>{s.choosing.searchNoMatch.replace('{q}', query.trim())}</Text>
              </Staggered>
            ) : (
              <>
                {trailHits.length > 0 ? (
                  <Staggered open={visible} inDelay={0} outDelay={0}>
                    <Text style={styles.secLabel}>{s.choosing.searchTrails}</Text>
                    {trailHits.map((t) => (
                      <TrailRow key={t.trailId ?? t.name} trail={t} onPress={onSelectTrail} compact />
                    ))}
                  </Staggered>
                ) : null}
                {hits.length > 0 ? (
                  <Text style={styles.secLabel}>{s.choosing.searchPlaces}</Text>
                ) : null}
                {hits.map((p, i) => (
                  <Staggered key={p.id} open={visible} inDelay={0} outDelay={i * 30}>
                    <Pressable
                      onPress={() => onSelectPlace(p)}
                      accessibilityRole="button"
                      style={styles.result}>
                      <View style={styles.resultIc}>
                        <Icon name="pin" size={16} color={colors.tsec} />
                      </View>
                      <View style={styles.resultTxt}>
                        <Text style={styles.resultName} numberOfLines={1}>{p.name}</Text>
                        <Text style={styles.resultSub} numberOfLines={1}>{p.sub}</Text>
                      </View>
                      <Icon name="chevronRight" size={18} color={colors.tmut} />
                    </Pressable>
                  </Staggered>
                ))}
              </>
            )
          ) : (
            <>
              <Staggered open={visible} inDelay={160} outDelay={0}>
                <View style={styles.or}>
                  <View style={styles.orLine} />
                  <Text style={styles.orText}>{s.common.or}</Text>
                  <View style={styles.orLine} />
                </View>
              </Staggered>

              <Staggered open={visible} inDelay={200} outDelay={40}>
                <Text style={styles.heading}>{s.choosing.importRoute}</Text>
                <View style={styles.importChips}>
                  {IMPORT_FORMATS.map((fmt) => (
                    <Pressable
                      key={fmt}
                      onPress={() => toast(`Import ${fmt} route — placeholder`)}
                      accessibilityRole="button"
                      style={styles.importChip}>
                      <Icon name="file" size={16} color={colors.acc} />
                      <Text style={styles.importChipText}>{fmt}</Text>
                    </Pressable>
                  ))}
                </View>
              </Staggered>

              <Staggered open={visible} inDelay={240} outDelay={80}>
                <View style={styles.list}>
                  <Text style={styles.secLabel}>{s.choosing.recent}</Text>
                  {RECENT.map((t) => <TrailRow key={t.name} trail={t} onPress={onSelectTrail} compact />)}
                  <Text style={styles.secLabel}>{s.choosing.saved}</Text>
                  {/* The real set now, not the hardcoded `SAVED` array this used to
                      render. Ids that no longer resolve are dropped rather than
                      shown as a broken row: the catalogue ships in the bundle, so a
                      trail can leave the feed while a bookmark for it survives. */}
                  {saved.length === 0 ? (
                    <Text style={styles.secEmpty}>{s.choosing.emptySaved}</Text>
                  ) : (
                    saved.map((t) => (
                      <TrailRow key={t.trailId ?? t.name} trail={t} onPress={onSelectTrail} compact />
                    ))
                  )}
                </View>
              </Staggered>
            </>
          )}
        </ScrollView>
      </View>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  // Scrim (z5) and panel (z6) must sit above the sheet (z4) — matches the prototype.
  scrim: { ...StyleSheet.absoluteFillObject, zIndex: 5 },
  scrimTint: { ...StyleSheet.absoluteFillObject, backgroundColor: tint(c.bg, 0.66) },
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 6 },
  secEmpty: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: c.tmut, marginLeft: 2 },
  panelContent: { paddingHorizontal: 16, paddingBottom: 40 },

  or: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6, marginBottom: 18 },
  orLine: { flex: 1, height: 1, backgroundColor: c.line },
  orText: { fontFamily: fonts.regular, fontSize: 13, color: c.tmut },

  heading: { fontFamily: fonts.semibold, fontSize: 13, color: c.tsec, marginBottom: 10 },
  importChips: { flexDirection: 'row', gap: 10 },
  importChip: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 46,
    borderRadius: radius.sm, borderWidth: 1.5, borderColor: c.line, borderStyle: 'dashed',
  },
  importChipText: { fontFamily: fonts.semibold, fontSize: 14, color: c.tprim },

  list: { marginTop: 24 },
  secLabel: {
    fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase',
    color: c.tmut, marginTop: 14, marginBottom: 2, marginHorizontal: 2,
  },

  result: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 2,
    borderBottomWidth: 1, borderBottomColor: c.line,
  },
  resultIc: {
    width: 34, height: 34, borderRadius: 10, backgroundColor: c.card,
    borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  resultTxt: { flex: 1, gap: 2 },
  resultName: { fontFamily: fonts.semibold, fontSize: 15, color: c.tprim },
  resultSub: { fontFamily: fonts.regular, fontSize: 12, color: c.tmut },
  empty: { paddingVertical: 28, paddingHorizontal: 4, color: c.tmut, fontFamily: fonts.regular, fontSize: 14, textAlign: 'center' },
}));
