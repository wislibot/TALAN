/**
 * Trip active — the "Camping 101" safety-course completion gate shown after Start trip.
 * Either take the course, or hold the button for ~2.5s to assert you already know it.
 * Releasing early resets the fill; completing it returns to the Homepage.
 */
import { router } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { useStrings } from '@/i18n';
import { colors, radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const HOLD_MS = 2500;

export default function TripActiveScreen() {
  const insets = useSafeAreaInsets();
  const s = useStrings();

  const progress = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const goHome = useCallback(() => {
    clearTimer();
    progress.value = 0;
    router.replace('/(tabs)');
  }, [clearTimer, progress]);

  const startHold = () => {
    clearTimer();
    progress.value = withTiming(1, { duration: HOLD_MS });
    timer.current = setTimeout(goHome, HOLD_MS);
  };

  const cancelHold = () => {
    clearTimer();
    cancelAnimation(progress);
    progress.value = withTiming(0, { duration: 280 });
  };

  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 64, paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.msg}>
          <Text style={styles.head}>{s.gate.head}</Text>
          <Text style={styles.learnNow}>{s.gate.learnNow}</Text>
          <View style={styles.badgeRow}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{s.gate.free}</Text>
            </View>
            <Text style={styles.badgeNote}>{s.gate.freeNote}</Text>
          </View>
        </View>

        <Pressable
          onPress={() => router.push('/(tabs)/learn')}
          accessibilityRole="button"
          accessibilityLabel={s.gate.course}
          style={styles.course}>
          <Text style={styles.courseText}>{s.gate.course}</Text>
          <Icon name="arrowRight" size={20} color={colors.acc} />
        </Pressable>

        <View style={styles.or}>
          <View style={styles.orLine} />
          <Text style={styles.orText}>{s.common.or}</Text>
          <View style={styles.orLine} />
        </View>

        <View style={styles.holdWrap}>
          <Pressable
            onPressIn={startHold}
            onPressOut={cancelHold}
            accessibilityRole="button"
            accessibilityLabel={`${s.gate.mastered} — ${s.gate.holdHint}`}
            style={styles.hold}>
            <Animated.View style={[styles.holdFill, fillStyle]} pointerEvents="none" />
            <Text style={styles.holdLabel}>{s.gate.mastered}</Text>
          </Pressable>
          <Text style={styles.holdHint}>{s.gate.holdHint}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { alignItems: 'center', paddingHorizontal: 22 },

  msg: { marginBottom: 22, maxWidth: 320, alignItems: 'center' },
  head: { fontFamily: fonts.semibold, fontSize: 16.5, lineHeight: 24, color: colors.tprim, textAlign: 'center' },
  learnNow: { fontFamily: fonts.extrabold, fontSize: 21, color: colors.tprim, marginTop: 16 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 11 },
  badge: { backgroundColor: colors.acc, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  badgeText: {
    fontFamily: fonts.extrabold, fontSize: 11, letterSpacing: 0.6,
    textTransform: 'uppercase', color: colors.accInk,
  },
  badgeNote: { fontFamily: fonts.regular, fontSize: 13, color: colors.tsec },

  course: {
    width: '100%', maxWidth: 330, height: 60, paddingHorizontal: 18, borderRadius: radius.md,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line,
  },
  courseText: { fontFamily: fonts.bold, fontSize: 16, color: colors.tprim },

  or: { flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%', maxWidth: 330, marginVertical: 18 },
  orLine: { flex: 1, height: 1, backgroundColor: colors.line },
  orText: { fontFamily: fonts.regular, fontSize: 13, color: colors.tmut },

  holdWrap: { width: '100%', maxWidth: 330 },
  hold: {
    position: 'relative', overflow: 'hidden', height: 56, borderRadius: 28,
    backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.line,
    alignItems: 'center', justifyContent: 'center',
  },
  holdFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.accDeep },
  holdLabel: { fontFamily: fonts.bold, fontSize: 15, color: colors.tprim },
  holdHint: { fontFamily: fonts.regular, fontSize: 12, color: colors.tmut, textAlign: 'center', marginTop: 9 },
});
