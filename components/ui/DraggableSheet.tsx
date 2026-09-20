/**
 * A bottom sheet with three heights, dragged or tapped between them.
 *
 * Extracted verbatim from `app/choosing.tsx`, which had the only real sheet gesture
 * in the app. The record screen is the same chassis with live stats where the trail
 * list goes, and the reasoning below applies identically to both — which is the
 * argument for it living in one place rather than two.
 *
 * The grabber resolves pan and tap with `Gesture.Exclusive` rather than adding a
 * third recogniser. From `choosing.tsx`: a swipe on a row means "act on this item"
 * everywhere else in mobile, and this content already sits inside a pan-driven
 * sheet, so another recogniser would misfire — badly, with cold or gloved hands.
 * On a recording screen that misfire costs a track.
 */
import { useCallback, useEffect } from 'react';
import { View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { makeStyles } from '@/state/ThemeContext';
import { radius } from '@/theme/tokens';

export type SheetState = 'peek' | 'half' | 'full';

const ORDER: SheetState[] = ['peek', 'half', 'full'];

/** The grabber belongs to the sheet, so callers measure only their own children. */
const GRABBER_H = 28;

/** Fraction of the screen the sheet occupies when fully open. */
export const SHEET_RATIO = 0.92;

/**
 * How much of the sheet stays on screen at `peek`.
 *
 * Exported because callers position their own floating controls against it —
 * `choosing`'s locate button sits at `PEEK_VISIBLE + 24` and would overlap the sheet
 * if this changed and it did not.
 */
export const PEEK_VISIBLE = 112;

interface DraggableSheetProps {
  state: SheetState;
  onChange: (next: SheetState) => void;
  /** Measured height of the containing screen. Nothing renders until it is known. */
  height: number;
  /**
   * Measured height of the caller's own children, excluding the grabber.
   *
   * When given, the sheet opens to exactly that height and the third snap is dropped —
   * there is nothing to show at it. The record sheet needs this because `full` was a
   * fixed 97% of the screen reserved for settings that were never built, so expanding
   * traded the map for ~400dp of empty background.
   *
   * Omitted, the original three-ratio behaviour is untouched — `app/choosing.tsx` shares
   * this component and its trail list genuinely fills a third, taller snap.
   */
  contentHeight?: number;
  /** Overrides `PEEK_VISIBLE` for one instance — the record sheet is taller. */
  peekVisible?: number;
  /**
   * Content pinned just above the sheet's top edge, riding with it as it moves.
   *
   * For the things that must stay on the map but must never end up underneath the
   * sheet — data attribution above all, which a licence requires to be visible and
   * which a caller cannot place correctly on its own: the sheet's height depends on
   * `peekVisible` and on which snap it is resting at, and a caller that hard-codes the
   * peek height gets it wrong the moment the sheet is dragged up. That is exactly what
   * happened on the record screen — finishing a recording opens the sheet to half, and
   * the credit ended up printed across the summary's own figures.
   *
   * Laid out as a row with its ends pushed apart, so passing two children puts one at
   * each edge — credit left, map controls right.
   */
  aboveSheet?: React.ReactNode;
  /**
   * What the grabber announces. Required rather than defaulted: "sheet handle" tells
   * a screen-reader user nothing about what is inside, and each screen knows.
   */
  grabberLabel: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export function DraggableSheet({
  state,
  onChange,
  height,
  contentHeight,
  peekVisible = PEEK_VISIBLE,
  aboveSheet,
  grabberLabel,
  style,
  children,
}: DraggableSheetProps) {
  const styles = useStyles();
  const sheetH = height * SHEET_RATIO;

  /**
   * With a measured content height there are two snaps, not three, and the open one is as
   * tall as what is actually inside it.
   *
   * The ratios below are the original behaviour and stay for callers that do not measure.
   * Clamped at both ends: never past 97% of the sheet (the old `full`), and never so short
   * that the open state would sit below `peek` and read as a collapse.
   */
  const measured = contentHeight != null && contentHeight > 0;

  const snapFor = useCallback(
    (s: SheetState) => {
      if (!sheetH) return 0;
      if (s === 'peek') return sheetH - peekVisible;
      if (measured) {
        const wanted = sheetH - (contentHeight! + GRABBER_H);
        return Math.min(Math.max(wanted, sheetH * 0.03), sheetH - peekVisible);
      }
      if (s === 'half') return sheetH * 0.46;
      return sheetH * 0.03;
    },
    [sheetH, peekVisible, measured, contentHeight],
  );

  const ty = useSharedValue(0);
  const startTy = useSharedValue(0);

  useEffect(() => {
    if (sheetH) ty.value = withTiming(snapFor(state), { duration: 300 });
  }, [state, sheetH, snapFor, ty]);

  const cycle = useCallback(() => {
    // Two states when the content is measured: there is no third thing to show.
    const order = measured ? ORDER.slice(0, 2) : ORDER;
    const at = order.indexOf(state);
    onChange(order[(at === -1 ? 0 : at + 1) % order.length]);
  }, [state, onChange, measured]);

  /**
   * The snap positions, resolved to plain numbers BEFORE the gesture is built.
   *
   * The callbacks below are worklets: Reanimated runs them on the UI thread, which has no
   * access to ordinary React callbacks. Calling `snapFor` from inside one killed the app
   * outright — "TypeError: Object is not a function", a native crash mid-drag, not a
   * warning. It only ever fired on a measured sheet, because that is the only branch that
   * called it, and only after the sheet had been opened once so a height existed to
   * measure: pull the record sheet up, then drag it again, and the app was gone.
   *
   * Numbers are copied into the worklet's closure, so these are safe where the function
   * was not. `snapFor` stays for the JS-thread callers — the effect below and nothing else.
   */
  const peekSnap = snapFor('peek');
  const openSnap = snapFor('half');
  const dragMin = measured ? openSnap : sheetH * 0.03;
  const dragMax = sheetH - peekVisible;
  /** One midpoint between the only two snaps a measured sheet has. */
  const midSnap = (peekSnap + openSnap) / 2;

  const pan = Gesture.Pan()
    .onBegin(() => {
      startTy.value = ty.value;
    })
    .onUpdate((e) => {
      // Measured sheets cannot be dragged past their own content into empty background.
      ty.value = Math.min(Math.max(startTy.value + e.translationY, dragMin), dragMax);
    })
    .onEnd(() => {
      if (measured) {
        // The three-way thresholds below assume a `full` that does not exist here, and
        // would strand a drag at a snap with nothing in it.
        runOnJS(onChange)(ty.value < midSnap ? 'half' : 'peek');
        return;
      }
      // Match the prototype's snap thresholds, measured from the sheet's top edge.
      const topRel = height - sheetH + ty.value;
      const next: SheetState =
        topRel < height * 0.28 ? 'full' : topRel < height * 0.66 ? 'half' : 'peek';
      runOnJS(onChange)(next);
    });

  const tap = Gesture.Tap().onEnd(() => {
    runOnJS(cycle)();
  });

  const grabberGesture = Gesture.Exclusive(pan, tap);
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: ty.value }] }));

  if (!height) return null;

  return (
    <>
      {/* A sibling rather than a child: translated by the same value, so it tracks the
          sheet's top edge exactly, with none of the Android clipping that comes from
          drawing outside a parent's bounds. */}
      {aboveSheet ? (
        <Animated.View
          pointerEvents="box-none"
          style={[styles.aboveSheet, { bottom: sheetH + 12 }, sheetStyle]}>
          {aboveSheet}
        </Animated.View>
      ) : null}
      <Animated.View style={[styles.sheet, { height: sheetH }, sheetStyle, style]}>
      <GestureDetector gesture={grabberGesture}>
        <View
          // `button`, not `adjustable`, and deliberately. `adjustable` advertises
          // increment/decrement actions to a screen reader, and this handles neither
          // — it cycles on tap. Announcing a capability that is not there is worse
          // than the plainer role. (This is also what `choosing` shipped, and the
          // extraction should not quietly change its behaviour.)
          accessibilityRole="button"
          accessibilityLabel={grabberLabel}
          style={styles.grabberHit}>
          <View style={styles.grabber} />
        </View>
      </GestureDetector>
        {children}
      </Animated.View>
    </>
  );
}

/** Convenience for screens that only need to know the measured height. */
export function useSheetHeight(onHeight: (h: number) => void) {
  return (e: LayoutChangeEvent) => onHeight(e.nativeEvent.layout.height);
}

const useStyles = makeStyles((c) => ({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 4,
    backgroundColor: c.bg,
    borderWidth: 1,
    borderColor: c.line,
    borderBottomWidth: 0,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 36,
    shadowOffset: { width: 0, height: -14 },
    elevation: 24,
  },
  aboveSheet: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 5,
    // A row with the ends pushed apart: credit on the left, controls on the right, both
    // resting on the sheet's edge. `flex-end` so a three-line credit and a stack of
    // buttons of different heights still share one baseline.
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  grabberHit: { height: 28, alignItems: 'center', justifyContent: 'center' },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: c.line },
}));
