/**
 * Toast — port of the prototype's `.toast` (raised pill, fades + slides up, auto-hides
 * after ~1.9s). Exposed as a provider so any screen can call `useToast()`.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Text } from 'react-native';

import { makeStyles } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const ToastContext = createContext<(message: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const [message, setMessage] = useState<string | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = useCallback(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 12, duration: 200, useNativeDriver: true }),
    ]).start(() => setMessage(null));
  }, [opacity, translateY]);

  const show = useCallback(
    (m: string) => {
      setMessage(m);
      opacity.setValue(0);
      translateY.setValue(12);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(hide, 1900);
    },
    [opacity, translateY, hide]
  );

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {message !== null && (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[styles.toast, { opacity, transform: [{ translateY }] }]}>
          <Text style={styles.text}>{message}</Text>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): (message: string) => void {
  return useContext(ToastContext);
}

const useStyles = makeStyles((c) => ({
  toast: {
    position: 'absolute',
    bottom: 100,
    alignSelf: 'center',
    zIndex: 50,
    backgroundColor: tint(c.raised, 0.98),
    borderWidth: 1,
    borderColor: c.line,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: radius.xl,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 10 },
    elevation: 20,
    maxWidth: '86%',
  },
  text: { fontFamily: fonts.semibold, fontSize: 13, color: c.tprim, textAlign: 'center' },
}));
