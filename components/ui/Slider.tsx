/**
 * Slider — port of the prototype's `input[type=range].rng`: a 4px track with an accent
 * fill and a 22px white thumb ringed in accent. Hand-built on PanResponder so the look
 * matches exactly and no extra native dependency is required.
 */
import { useCallback, useRef, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';import { makeStyles } from '@/state/ThemeContext';




const THUMB = 22;

interface SliderProps {
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  accessibilityLabel?: string;
}

export function Slider({ min, max, value, onChange, step = 1, accessibilityLabel }: SliderProps) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const startValue = useRef(value);

  const clampSnap = useCallback(
    (v: number) => {
      const stepped = Math.round(v / step) * step;
      return Math.min(Math.max(stepped, min), max);
    },
    [min, max, step]
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    widthRef.current = w;
    setWidth(w);
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        const w = widthRef.current - THUMB;
        if (w <= 0) return;
        const x = e.nativeEvent.locationX - THUMB / 2;
        const ratio = Math.min(Math.max(x / w, 0), 1);
        const next = clampSnap(min + ratio * (max - min));
        startValue.current = next;
        onChange(next);
      },
      onPanResponderMove: (_e, g) => {
        const w = widthRef.current - THUMB;
        if (w <= 0) return;
        const delta = (g.dx / w) * (max - min);
        onChange(clampSnap(startValue.current + delta));
      },
    })
  ).current;

  const ratio = max === min ? 0 : (value - min) / (max - min);
  const travel = Math.max(width - THUMB, 0);

  return (
    <View
      onLayout={onLayout}
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value }}
      style={styles.wrap}
      {...responder.panHandlers}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
      </View>
      <View style={[styles.thumb, { left: ratio * travel }]} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { height: THUMB + 10, justifyContent: 'center', marginTop: 12 },
  track: { height: 4, borderRadius: 2, backgroundColor: c.line, marginHorizontal: THUMB / 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: c.acc },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: c.acc,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
}));
