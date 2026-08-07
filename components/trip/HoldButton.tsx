/**
 * HoldButton — a press-and-hold confirm for actions that must not happen by accident.
 *
 * Why hold rather than a confirm dialog: this gets pressed outdoors with cold, wet or
 * gloved hands, where one large target beats two small dialog buttons. A dialog is also
 * the thing people learn to dismiss reflexively — holding cannot be muscle-memoried
 * away, because the commitment *is* the duration.
 *
 * (The same mechanic used to gate *starting* a trip, which was wrong: making someone
 * prove competence before they are allowed to leave is a toll booth. Guarding an
 * irreversible action with it is the honest use of it.)
 *
 * Feedback is layered so the state is knowable without looking: the fill shows progress,
 * haptics tick as it builds, and releasing early shakes the button — the standard
 * rejection gesture, meaning "not long enough" rather than "something broke".
 */
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef } from 'react';
import { Platform, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { makeStyles } from '@/state/ThemeContext';
import { radius } from '@/theme/tokens';
import { type } from '@/theme/typography';

const HOLD_MS = 1600;
/** Fractions of the hold at which a tick fires, building anticipation. */
const TICKS = [0.35, 0.7];

interface HoldButtonProps {
  label: string;
  /** Sits under the label — say what completing the hold will do. */
  hint: string;
  onComplete: () => void;
  /** Fill colour; defaults to the danger tone since that is what this guards. */
  tone?: 'danger' | 'accent';
  style?: StyleProp<ViewStyle>;
}

export function HoldButton({ label, hint, onComplete, tone = 'danger', style }: HoldButtonProps) {
  const styles = useStyles();
  const progress = useSharedValue(0);
  const shake = useSharedValue(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const buzz = (fn: () => void) => {
    // Haptics are a no-op on web and can reject if the device has none; never let
    // missing feedback take down the action it was decorating.
    if (Platform.OS === 'web') return;
    try {
      fn();
    } catch {
      /* ignore */
    }
  };

  const startHold = () => {
    clearTimers();
    buzz(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    progress.value = withTiming(1, { duration: HOLD_MS });

    TICKS.forEach((t) => {
      timers.current.push(
        setTimeout(() => buzz(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)), HOLD_MS * t)
      );
    });

    timers.current.push(
      setTimeout(() => {
        buzz(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
        progress.value = 0;
        onComplete();
      }, HOLD_MS)
    );
  };

  const cancelHold = () => {
    // Only a *partial* hold is a rejection; releasing after completion is not.
    const wasPartial = progress.value > 0.02 && progress.value < 1;
    clearTimers();
    cancelAnimation(progress);
    progress.value = withTiming(0, { duration: 220 });

    if (wasPartial) {
      buzz(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
      // One sequence, not two assignments — assigning twice would cancel the repeat
      // before it ever ran and the shake would never be seen.
      shake.value = withSequence(
        withRepeat(withSequence(withTiming(-6, { duration: 45 }), withTiming(6, { duration: 45 })), 3, true),
        withTiming(0, { duration: 60 })
      );
    }
  };

  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  return (
    <Animated.View style={[shakeStyle, style]}>
      <Pressable
        onPressIn={startHold}
        onPressOut={cancelHold}
        accessibilityRole="button"
        // Screen readers cannot hold, so the label has to carry the instruction.
        accessibilityLabel={`${label}. ${hint}`}
        accessibilityHint={hint}
        style={[styles.button, tone === 'accent' && styles.buttonAccent]}>
        <Animated.View
          style={[styles.fill, tone === 'accent' && styles.fillAccent, fillStyle]}
          pointerEvents="none"
        />
        <View style={styles.labels} pointerEvents="none">
          <Text style={[styles.label, tone === 'accent' && styles.labelAccent]}>{label}</Text>
          <Text style={[styles.hint, tone === 'accent' && styles.hintAccent]}>{hint}</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  button: {
    minHeight: 56, borderRadius: radius.md, overflow: 'hidden', justifyContent: 'center',
    paddingHorizontal: 16, backgroundColor: c.card, borderWidth: 1, borderColor: c.danger,
  },
  buttonAccent: { borderColor: c.acc },
  // Grows left-to-right beneath the label, so the label never moves while filling.
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: c.danger, opacity: 0.22 },
  fillAccent: { backgroundColor: c.acc },
  labels: { alignItems: 'center', gap: 2, paddingVertical: 9 },
  label: { ...type.bodySemibold, color: c.danger },
  labelAccent: { color: c.acc },
  hint: { ...type.caption, color: c.tsec },
  hintAccent: { color: c.tsec },
}));
