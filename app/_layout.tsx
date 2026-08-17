import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from '@react-navigation/native';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/manrope';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import 'react-native-reanimated';

// Side-effect import: registers the background location task at module scope.
// It must be evaluated before the OS can deliver a batch, and a component is too
// late — see lib/tracking/task.ts.
import '@/lib/tracking/task';

import { ToastProvider } from '@/components/ui/Toast';
import { LanguageProvider } from '@/i18n';
import { ChromeProvider } from '@/state/ChromeContext';
import { ThemeProvider, useTheme } from '@/state/ThemeContext';
import { TripProvider } from '@/state/TripContext';

// CJK glyphs fall back to the OS face (PingFang TC / Noto CJK). Only Manrope (Latin)
// is bundled to keep startup light — see theme/typography.ts.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;

  return (
    <ThemeProvider>
      <RootShell />
    </ThemeProvider>
  );
}

/**
 * Split from RootLayout so it sits *inside* ThemeProvider and can read the active
 * palette — the navigation theme and every surface below follow it, which is what
 * stops a white flash between screens in either theme.
 */
function RootShell() {
  const { colors, scheme } = useTheme();

  const navTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: colors.bg,
        card: colors.bg,
        border: colors.line,
        text: colors.tprim,
        primary: colors.acc,
      },
    };
  }, [scheme, colors]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <LanguageProvider>
          <ChromeProvider>
            <TripProvider>
              <NavThemeProvider value={navTheme}>
                <ToastProvider>
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      contentStyle: { backgroundColor: colors.bg },
                      animation: 'slide_from_right',
                    }}>
                    <Stack.Screen name="(tabs)" />
                    {/* Choosing rises from the bottom, matching the prototype's slide-up. */}
                    <Stack.Screen name="choosing" options={{ animation: 'slide_from_bottom' }} />
                    {/* `gestureEnabled: false` is the important half: an edge swipe must
                        not be able to dismiss a running recording. Leaving is the
                        explicit button on the screen. */}
                    <Stack.Screen
                      name="freeroam"
                      options={{ animation: 'slide_from_bottom', gestureEnabled: false }}
                    />
                  </Stack>
                </ToastProvider>
                {/* 'auto' picks light text on dark backgrounds and vice versa. */}
                <StatusBar style="auto" />
              </NavThemeProvider>
            </TripProvider>
          </ChromeProvider>
        </LanguageProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
