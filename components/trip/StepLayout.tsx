/**
 * StepLayout — the shared chrome for every trip-setup step: a fixed top row (back button
 * + stepper), the single scrolling body, and a pinned CTA that fades the content behind
 * it. Ports the prototype's `.route-top` / `.route-scroll` / `.route-cta`.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { tint } from '@/theme/tokens';
import { Icon } from '@/components/Icon';
import { Stepper } from '@/components/trip/Stepper';

import { fonts } from '@/theme/typography';

interface StepLayoutProps {
  active: 0 | 1 | 2 | 3;
  children: ReactNode;
  ctaLabel: string;
  onContinue: () => void;
  ctaDisabled?: boolean;
  /** red validation line shown above the CTA */
  warning?: string | null;
  /** replaces the plain label, e.g. the shield + "Start trip 開始" */
  ctaContent?: ReactNode;
  onBack?: () => void;
  /** Confirm step swaps the plain top row for a titled, green-tinted header panel. */
  headerTitle?: string;
  headerSub?: string;
}

export function StepLayout({
  active,
  children,
  ctaLabel,
  onContinue,
  ctaDisabled,
  warning,
  ctaContent,
  onBack,
  headerTitle,
  headerSub,
}: StepLayoutProps) {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const goBack = onBack ?? (() => router.back());

  return (
    <View style={styles.screen}>
      {headerTitle ? (
        <View style={[styles.headerPanel, { paddingTop: insets.top + 10 }]}>
          <LinearGradient
            colors={[tint(colors.acc, 0.12), `${colors.acc}00`]}
            locations={[0, 0.7]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <View style={styles.headerRow}>
            <Pressable
              onPress={goBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={8}
              style={styles.headerBack}>
              <Icon name="back" size={20} color={colors.acc} />
            </Pressable>
            <View style={styles.headerText}>
              <Text style={styles.headerTitle}>{headerTitle}</Text>
              {headerSub ? <Text style={styles.headerSub}>{headerSub}</Text> : null}
            </View>
          </View>
          <Stepper active={active} />
        </View>
      ) : (
        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <Pressable
            onPress={goBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
            style={styles.back}>
            <Icon name="back" size={22} color={colors.tprim} />
          </Pressable>
          <Stepper active={active} />
        </View>
      )}

      <ScrollView
        style={styles.scroll}
        // The CTA overlays the scroll, so reserve room for it — plus extra when the
        // validation warning is showing, otherwise it covers the last field.
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + (warning ? 196 : 130) }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>

      <View style={[styles.cta, { paddingBottom: insets.bottom + 16 }]} pointerEvents="box-none">
        <LinearGradient
          colors={[`${colors.bg}00`, colors.bg]}
          locations={[0, 0.36]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        {warning ? <Text style={styles.warn}>{warning}</Text> : null}
        <Pressable
          onPress={onContinue}
          disabled={ctaDisabled}
          accessibilityRole="button"
          accessibilityState={{ disabled: !!ctaDisabled }}
          style={[styles.continue, ctaDisabled && styles.continueDisabled]}>
          {ctaContent ?? <Text style={styles.continueText}>{ctaLabel}</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingBottom: 12 },
  back: { padding: 2 },

  headerPanel: {
    paddingHorizontal: 16, paddingBottom: 14,
    borderBottomWidth: 1, borderBottomColor: c.line, backgroundColor: c.card,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  headerBack: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: c.raised,
    borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  headerText: { flex: 1 },
  headerTitle: { fontFamily: fonts.bold, fontSize: 20, color: c.tprim },
  headerSub: { fontFamily: fonts.regular, fontSize: 13, color: c.tsec, marginTop: 2 },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 6 },

  cta: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 16 },
  warn: {
    marginBottom: 10, textAlign: 'center', color: c.danger,
    fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18,
  },
  continue: {
    width: '100%', height: 54, borderRadius: 27, backgroundColor: c.acc,
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9,
    shadowColor: c.acc, shadowOpacity: 0.34, shadowRadius: 28, shadowOffset: { width: 0, height: 12 }, elevation: 12,
  },
  continueDisabled: { opacity: 0.45, shadowOpacity: 0 },
  continueText: { fontFamily: fonts.bold, fontSize: 16, color: '#fff' },
}));
