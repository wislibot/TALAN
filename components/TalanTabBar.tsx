/**
 * Floating pill tab bar — faithful to the prototype's `.nav` (raised surface, 1px line,
 * 28px radius, 4 column items, accent-green active). Rendered as a custom tabBar so the
 * look matches exactly rather than the platform default.
 */
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, Text, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon, type IconName } from '@/components/Icon';
import { useStrings } from '@/i18n';
import { useChrome } from '@/state/ChromeContext';
import { TAB_BAR_CLEARANCE, TAB_BAR_HEIGHT, radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const TAB_ICONS: Record<string, IconName> = {
  index: 'home',
  trips: 'clipboard',
  camera: 'camera',
  learn: 'book',
  profile: 'user',
};

export function TalanTabBar({ state, navigation }: BottomTabBarProps) {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const { hidden } = useChrome();

  // Slides fully out of frame (and stops taking touches) when the feed scrolls down.
  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(hidden.value, [0, 1], [1, 0]),
    transform: [{ translateY: interpolate(hidden.value, [0, 1], [0, 130]) }],
  }));

  const labels: Record<string, string> = {
    index: s.nav.home,
    trips: s.nav.trips,
    camera: s.nav.camera,
    learn: s.nav.learn,
    profile: s.nav.profile,
  };

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) + TAB_BAR_CLEARANCE }]}>
      <Animated.View style={[styles.pill, barStyle]}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const color = focused ? colors.acc : colors.tmut;
          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={focused ? { selected: true } : {}}
              accessibilityLabel={labels[route.name]}
              style={styles.item}>
              <Icon name={TAB_ICONS[route.name] ?? 'home'} size={22} color={color} />
              <Text
                numberOfLines={1}
                style={[styles.label, { color, fontFamily: focused ? fonts.semibold : fonts.medium }]}>
                {labels[route.name]}
              </Text>
            </Pressable>
          );
        })}
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    // The inset lives here, not on the pill. As `marginHorizontal` on a `width: '100%'`
    // child it did nothing: 100% is already the full screen, so the margins pushed the
    // pill wider than the screen and its rounded ends were cut off at both edges —
    // measured flush to x=3 and x=1076 on a 1080px device.
    paddingHorizontal: 16,
  },
  pill: {
    width: '100%',
    // Sized for five items: 340 with 22pt padding left ~59pt each, which clipped the
    // longer labels. Items also flex evenly now rather than relying on space-between,
    // so a long label shrinks its own column instead of shoving its neighbours.
    maxWidth: 380,
    height: TAB_BAR_HEIGHT,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    backgroundColor: c.raised,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.pill,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  label: {
    fontSize: 11,
  },
}));
