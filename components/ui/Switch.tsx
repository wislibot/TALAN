/**
 * Switch — port of the prototype's `.switch` (46x28 track, 22px white knob, accent when
 * on). Hand-built rather than RN's Switch so the dimensions/colors match exactly.
 */
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';import { makeStyles, useColors } from '@/state/ThemeContext';




interface SwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel?: string;
}

export function Switch({ value, onValueChange, accessibilityLabel }: SwitchProps) {
  const colors = useColors();
  const styles = useStyles();
  const anim = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(anim, { toValue: value ? 1 : 0, duration: 180, useNativeDriver: false }).start();
  }, [value, anim]);

  const trackColor = anim.interpolate({ inputRange: [0, 1], outputRange: [colors.line, colors.acc] });
  const knobX = anim.interpolate({ inputRange: [0, 1], outputRange: [3, 21] });

  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={6}
      style={styles.wrap}>
      <Animated.View style={[styles.track, { backgroundColor: trackColor }]} />
      <Animated.View style={[styles.knob, { transform: [{ translateX: knobX }] }]} />
      <View />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { width: 46, height: 28, justifyContent: 'center' },
  track: { ...StyleSheet.absoluteFillObject, borderRadius: 14 },
  knob: {
    position: 'absolute',
    top: 3,
    left: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
}));
