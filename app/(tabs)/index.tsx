import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon } from '@/components/Icon';
import { PostCard } from '@/components/PostCard';
import { POSTS } from '@/data/mock';
import { useStrings } from '@/i18n';
import { useChrome } from '@/state/ChromeContext';
import { radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const AnimatedFlatList = Animated.createAnimatedComponent(FlatList<(typeof POSTS)[number]>);
/** ignore sub-pixel jitter so the chrome doesn't flicker mid-scroll */
const DIR_THRESHOLD = 4;

export default function HomeScreen() {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const [tab, setTab] = useState(0);
  const { hidden } = useChrome();
  const lastY = useSharedValue(0);

  // Other tabs should always show their chrome, so reset when Home loses focus.
  useFocusEffect(
    useCallback(() => {
      return () => {
        hidden.value = withTiming(0, { duration: 220 });
      };
    }, [hidden])
  );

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
        <Pressable accessibilityRole="button" accessibilityLabel="Notifications" hitSlop={8} style={styles.bell}>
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
            <Pressable key={label} onPress={() => setTab(i)} style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: active }}>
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
        data={POSTS}
        keyExtractor={(p) => p.name + p.title}
        renderItem={({ item }) => <PostCard post={item} onPress={() => router.push('/choosing')} />}
        ListHeaderComponent={Header}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.feed}
        onScroll={onScroll}
        scrollEventThrottle={16}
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
  tab: { alignItems: 'center', paddingBottom: 6 },
  tabText: { fontFamily: fonts.medium, fontSize: 14, color: c.tmut },
  tabTextActive: { fontFamily: fonts.semibold, color: c.acc },
  tabUnderline: { position: 'absolute', bottom: 0, height: 3, width: 24, borderRadius: 2, backgroundColor: c.acc },

  planWrap: { position: 'absolute', alignSelf: 'center' },
  plan: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: 28, overflow: 'hidden',
    shadowColor: c.acc, shadowOpacity: 0.4, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 12,
  },
  planLabel: { fontFamily: fonts.semibold, fontSize: 15, color: c.white, overflow: 'hidden' },
}));
