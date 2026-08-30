/**
 * Home — the community feed of trail-condition reports.
 *
 * This screen used to render five hardcoded posts from `data/mock.ts` with invented
 * authors and engagement counts stored as strings. Everything below the chrome is real
 * now, which mostly means it gained the states a constant array never needed: loading,
 * empty, failed, refreshing, and a page boundary.
 *
 * **It is the only screen in Talan that requires a connection.** Every other surface —
 * trips, tracks, maps, totals, bookmarks — reads local storage and treats the network as
 * a mirror behind it, so they are identical on a ridge with no signal. A feed of what
 * other people saw cannot be. That makes the failure state load-bearing rather than
 * decorative: it has to say *this screen* needs a connection and the rest of the app does
 * not, or somebody with one bar concludes Talan is broken and stops carrying it.
 *
 * The scroll chrome is untouched. The brand row collapsing and the Plan pill morphing
 * into a FAB were built against `useChrome()` and have nothing to do with where the posts
 * come from.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { PostCard } from '@/components/PostCard';
import { useStrings } from '@/i18n';
import { FEED_PAGE, getFeed, setUseful, type FeedReport, type FeedScope } from '@/lib/feed';
import { getAuthState } from '@/lib/supabase';
import { useChrome } from '@/state/ChromeContext';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { radius } from '@/theme/tokens';
import { fonts, type } from '@/theme/typography';

const AnimatedFlatList = Animated.createAnimatedComponent(FlatList<FeedReport>);
/** ignore sub-pixel jitter so the chrome doesn't flicker mid-scroll */
const DIR_THRESHOLD = 4;

const SCOPES: readonly FeedScope[] = ['recent', 'mine'];

export default function HomeScreen() {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const [tab, setTab] = useState(0);
  const { hidden } = useChrome();
  const lastY = useSharedValue(0);

  const [reports, setReports] = useState<FeedReport[]>([]);
  /** Null while the first read is in flight — distinct from "loaded, and it failed". */
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [end, setEnd] = useState(false);
  /** Whether this reader may publish or mark. The database enforces it either way. */
  const [canPost, setCanPost] = useState(false);
  /** Guards against a second page being requested while the first is still arriving. */
  const paging = useRef(false);

  const scope = SCOPES[tab] ?? 'recent';

  const load = useCallback(
    async (which: FeedScope, mode: 'first' | 'refresh') => {
      if (mode === 'first') setLoading(true);
      const page = await getFeed(which);
      // `null` is a failed request; `[]` is a genuinely empty feed. Collapsing the two is
      // how an app tells somebody their community is empty when their wifi is off.
      if (page === null) {
        setFailed(true);
      } else {
        setFailed(false);
        setReports(page);
        setEnd(page.length < FEED_PAGE);
      }
      setLoading(false);
      if (mode === 'refresh') setRefreshing(false);
    },
    [],
  );

  // Re-read on focus: a report published from the trip-completion screen should be here
  // when the user lands back on Home, and a tab is never unmounted.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void getFeed(scope).then((page) => {
        if (!alive) return;
        if (page === null) setFailed(true);
        else {
          setFailed(false);
          setReports(page);
          setEnd(page.length < FEED_PAGE);
        }
        setLoading(false);
      });
      void getAuthState().then((a) => {
        if (alive) setCanPost(a.signedIn && !a.isAnonymous);
      });
      return () => {
        alive = false;
        hidden.value = withTiming(0, { duration: 220 });
      };
    }, [scope, hidden]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load(scope, 'refresh');
  }, [load, scope]);

  /**
   * The next page, keyed on the oldest row already held.
   *
   * A `created_at` cursor rather than an offset: a feed grows while you are reading it,
   * and an offset would skip or repeat rows exactly when somebody publishes mid-scroll.
   */
  const onEnd = useCallback(() => {
    if (paging.current || end || failed || reports.length === 0) return;
    paging.current = true;
    const oldest = reports[reports.length - 1].createdAt;
    void getFeed(scope, oldest)
      .then((page) => {
        if (page && page.length > 0) setReports((prev) => [...prev, ...page]);
        if (!page || page.length < FEED_PAGE) setEnd(true);
      })
      .finally(() => {
        paging.current = false;
      });
  }, [end, failed, reports, scope]);

  /**
   * Toggle "found useful", optimistically.
   *
   * The count moves before the request lands and moves back if it fails. A tap that does
   * nothing visible for a round trip on hill signal reads as a broken button, and the
   * cost of being wrong here is one number briefly off by one.
   */
  const onUseful = useCallback((report: FeedReport) => {
    const next = !report.markedUseful;
    const apply = (on: boolean) =>
      setReports((prev) =>
        prev.map((r) =>
          r.id === report.id
            ? { ...r, markedUseful: on, usefulCount: Math.max(0, r.usefulCount + (on ? 1 : -1)) }
            : r,
        ),
      );

    apply(next);
    void setUseful(report.id, next).then((ok) => {
      if (!ok) apply(!next);
    });
  }, []);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      const dy = y - lastY.value;
      if (y <= 0) {
        hidden.value = withTiming(0, { duration: 220 });
      } else if (dy > DIR_THRESHOLD) {
        hidden.value = withTiming(1, { duration: 220 });
      } else if (dy < -DIR_THRESHOLD) {
        hidden.value = withTiming(0, { duration: 220 });
      }
      lastY.value = y;
    },
  });

  // Brand row collapses to nothing as the chrome hides.
  const brandStyle = useAnimatedStyle(() => ({
    height: interpolate(hidden.value, [0, 1], [36, 0]),
    marginBottom: interpolate(hidden.value, [0, 1], [14, 0]),
    opacity: interpolate(hidden.value, [0, 1], [1, 0]),
    transform: [{ translateY: interpolate(hidden.value, [0, 1], [0, -8]) }],
  }));

  // Plan morphs from a labelled pill into a circular FAB and drops toward the corner.
  const planWrapStyle = useAnimatedStyle(() => ({
    bottom: interpolate(hidden.value, [0, 1], [insets.bottom + 92, insets.bottom + 24]),
  }));
  const planStyle = useAnimatedStyle(() => ({
    width: interpolate(hidden.value, [0, 1], [116, 56]),
    height: interpolate(hidden.value, [0, 1], [52, 56]),
    borderRadius: interpolate(hidden.value, [0, 1], [26, 28]),
  }));
  const planLabelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(hidden.value, [0, 1], [1, 0]),
    maxWidth: interpolate(hidden.value, [0, 1], [60, 0]),
    marginLeft: interpolate(hidden.value, [0, 1], [8, 0]),
  }));

  const Header = (
    <View style={styles.header}>
      <Animated.View style={[styles.brandRow, brandStyle]}>
        <View style={styles.brand}>
          <Text style={styles.mark}>{s.home.brandMark}</Text>
          <Text style={styles.word}>{s.home.brandWord}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={s.home.notifications}
          hitSlop={8}
          style={styles.bell}>
          <Icon name="bell" size={24} color={colors.tprim} />
        </Pressable>
      </Animated.View>

      <Pressable
        accessibilityRole="search"
        accessibilityLabel={s.home.searchPlaceholder}
        onPress={() => router.push('/choosing')}
        style={styles.search}>
        <Icon name="search" size={20} color={colors.tmut} />
        <Text style={styles.searchText}>{s.home.searchPlaceholder}</Text>
      </Pressable>

      <View style={styles.tabs}>
        {s.home.tabs.map((label, i) => {
          const active = i === tab;
          return (
            <Pressable
              key={label}
              onPress={() => {
                setTab(i);
                setReports([]);
                setEnd(false);
                setLoading(true);
              }}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
              {active && <View style={styles.tabUnderline} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <AnimatedFlatList
        data={reports}
        keyExtractor={(r) => r.id}
        renderItem={({ item }) => (
          <PostCard
            report={item}
            onPress={() => router.push({ pathname: '/post/[id]', params: { id: item.id } })}
            onUseful={canPost ? () => onUseful(item) : undefined}
          />
        )}
        ListHeaderComponent={Header}
        ListEmptyComponent={
          loading ? (
            <View style={styles.state}>
              <ActivityIndicator color={colors.acc} />
            </View>
          ) : (
            <FeedState failed={failed} scope={scope} onRetry={() => void load(scope, 'first')} />
          )
        }
        ListFooterComponent={
          reports.length > 0 && !end ? (
            <View style={styles.more}>
              <ActivityIndicator color={colors.tmut} />
            </View>
          ) : null
        }
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.feed}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onEndReached={onEnd}
        onEndReachedThreshold={0.6}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.acc}
            colors={[colors.acc]}
          />
        }
      />

      <Animated.View style={[styles.planWrap, planWrapStyle]}>
        <Pressable accessibilityRole="button" accessibilityLabel={s.home.plan} onPress={() => router.push('/choosing')}>
          <Animated.View style={planStyle}>
            <LinearGradient
              colors={[colors.acc, colors.accDeep]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.plan}>
              <Icon name="compass" size={20} color={colors.white} />
              <Animated.Text numberOfLines={1} style={[styles.planLabel, planLabelStyle]}>
                {s.home.plan}
              </Animated.Text>
            </LinearGradient>
          </Animated.View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

/**
 * Nothing to show, and why.
 *
 * Three different sentences, because they call for three different responses: a failed
 * request wants a retry, an empty Recent wants patience, and an empty Mine wants a walk.
 */
function FeedState({
  failed,
  scope,
  onRetry,
}: {
  failed: boolean;
  scope: FeedScope;
  onRetry: () => void;
}) {
  const c = useColors();
  const s = useStrings();
  const styles = useStyles();

  const copy = failed
    ? { icon: 'cloud' as const, title: s.home.feedErrorTitle, body: s.home.feedErrorBody }
    : scope === 'mine'
      ? { icon: 'fileText' as const, title: s.home.feedMineEmptyTitle, body: s.home.feedMineEmptyBody }
      : { icon: 'users' as const, title: s.home.feedEmptyTitle, body: s.home.feedEmptyBody };

  return (
    <View style={styles.state}>
      <View style={styles.stateIcon}>
        <Icon name={copy.icon} size={28} color={c.acc} />
      </View>
      <Text style={styles.stateTitle}>{copy.title}</Text>
      <Text style={styles.stateBody}>{copy.body}</Text>
      {failed ? (
        <Pressable onPress={onRetry} accessibilityRole="button" style={styles.retry}>
          <Text style={styles.retryText}>{s.home.retry}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  feed: { paddingHorizontal: 16, paddingBottom: 150, gap: 16 },

  header: { paddingTop: 6, paddingBottom: 14, gap: 14, backgroundColor: c.bg },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', overflow: 'hidden' },
  brand: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  mark: { fontFamily: fonts.bold, fontSize: 22, color: c.tprim, letterSpacing: 0.4 },
  word: { fontFamily: fonts.semibold, fontSize: 17, color: c.tsec },
  bell: { padding: 6 },

  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, paddingHorizontal: 16,
    borderRadius: radius.xl, backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
  },
  searchText: { fontFamily: fonts.regular, fontSize: 15, color: c.tmut },

  tabs: { flexDirection: 'row', gap: 26, justifyContent: 'center' },
  tab: { alignItems: 'center', paddingBottom: 6, paddingHorizontal: 8, minHeight: 40, justifyContent: 'flex-end' },
  tabText: { fontFamily: fonts.medium, fontSize: 14, color: c.tmut },
  tabTextActive: { fontFamily: fonts.semibold, color: c.acc },
  tabUnderline: { position: 'absolute', bottom: 0, height: 3, width: 24, borderRadius: 2, backgroundColor: c.acc },

  state: { alignItems: 'center', paddingTop: 56, paddingHorizontal: 24, gap: 10 },
  stateIcon: {
    width: 68, height: 68, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line, marginBottom: 6,
  },
  stateTitle: { ...type.heading, color: c.tprim, textAlign: 'center' },
  stateBody: { ...type.body, color: c.tsec, textAlign: 'center' },
  retry: {
    marginTop: 8, minHeight: 48, paddingHorizontal: 22, borderRadius: radius.md,
    alignItems: 'center', justifyContent: 'center', backgroundColor: c.acc,
  },
  retryText: { ...type.bodySemibold, color: c.accInk },

  more: { paddingVertical: 20, alignItems: 'center' },

  planWrap: { position: 'absolute', alignSelf: 'center' },
  plan: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: 28, overflow: 'hidden',
    shadowColor: c.acc, shadowOpacity: 0.4, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 12,
  },
  planLabel: { fontFamily: fonts.semibold, fontSize: 15, color: c.white, overflow: 'hidden' },
}));
