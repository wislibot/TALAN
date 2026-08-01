import { DarkTheme, ThemeProvider } from '@react-navigation/native';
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
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import 'react-native-reanimated';

import { ToastProvider } from '@/components/ui/Toast';
import { LanguageProvider } from '@/i18n';
import { ChromeProvider } from '@/state/ChromeContext';
import { TripProvider } from '@/state/TripContext';
import { colors } from '@/theme/tokens';

// Talan is dark-only for now; force the navigation theme's surfaces to our tokens so
// there's no white flash between screens.
const talanNavTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, border: colors.line, text: colors.tprim, primary: colors.acc },
};

// CJK glyphs fall back to the OS face (PingFang TC / Noto CJK) — same approach the
// prototype used. Only Manrope (Latin) is bundled to keep startup light.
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
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <LanguageProvider>
          <ChromeProvider>
          <TripProvider>
            <ThemeProvider value={talanNavTheme}>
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
                </Stack>
              </ToastProvider>
              <StatusBar style="light" />
            </ThemeProvider>
          </TripProvider>
          </ChromeProvider>
        </LanguageProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
