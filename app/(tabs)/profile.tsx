/**
 * Profile — a stub, plus the two settings that are real.
 *
 * Appearance is not decoration in this app. The light palette is the one that
 * survives direct sun, which is most of a day out; the dark one is for camp and
 * for a pre-dawn start, where a full-brightness white screen ruins night vision
 * for everyone standing near you. `Auto` follows the phone so the switch happens
 * on its own, but the override exists because a phone's own schedule knows
 * nothing about where you are or what the light is doing.
 *
 * Both preferences persist and are read back synchronously, so the app opens in
 * the chosen theme and language rather than correcting itself a frame later.
 */
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrackServiceProbe } from '@/components/dev/TrackServiceProbe';
import { Icon } from '@/components/Icon';
import { clearAmbientCache } from '@/components/map';
import { useToast } from '@/components/ui/Toast';
import { useLanguage, useStrings } from '@/i18n';
import type { Language } from '@/i18n/strings';
import { makeStyles, useColors, useTheme, type ThemePreference } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const LANGUAGES: { id: Language; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'zh', label: '繁體中文' },
];

export default function ProfileScreen() {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const toast = useToast();
  const { lang, setLang } = useLanguage();
  const {
    preference,
    setPreference,
    terrain,
    setTerrain,
    basemap,
    setBasemap,
    pitch3d,
    setPitch3d,
  } = useTheme();
  const [clearing, setClearing] = useState(false);

  const onClearCache = async () => {
    setClearing(true);
    // Swallowed on purpose: a cache that would not clear is not something the
    // user can act on, and the space either came back or it did not.
    await clearAmbientCache().catch(() => {});
    setClearing(false);
    toast(s.stub.cacheCleared);
  };

  const themes: { id: ThemePreference; label: string }[] = [
    { id: 'system', label: s.stub.themeSystem },
    { id: 'light', label: s.stub.themeLight },
    { id: 'dark', label: s.stub.themeDark },
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 96 }]}
      showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View style={styles.iconWrap}>
          <Icon name="user" size={30} color={colors.acc} />
        </View>
        <Text style={styles.title}>{s.stub.profileTitle}</Text>
        <Text style={styles.body}>{s.stub.profileBody}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{s.stub.comingSoon}</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.stub.appearance}</Text>
        <View
          style={styles.pillRow}
          accessibilityRole="radiogroup"
          accessibilityLabel={s.stub.appearance}>
          {themes.map((t) => {
            const active = preference === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => setPreference(t.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[styles.pill, styles.pillGrow, active && styles.pillActive]}>
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>{s.stub.themeHint}</Text>
      </View>

      {/* Terrain is a comfort setting, not a preference about detail. Relief is a
          high-contrast texture across the whole screen, and some people find that
          genuinely unpleasant to look at — so it gets a switch rather than a value
          chosen for everyone. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.stub.terrain}</Text>
        <View style={styles.pillRow} accessibilityRole="radiogroup" accessibilityLabel={s.stub.terrain}>
          {(['on', 'off'] as const).map((t) => {
            const active = terrain === t;
            return (
              <Pressable
                key={t}
                onPress={() => setTerrain(t)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[styles.pill, styles.pillGrow, active && styles.pillActive]}>
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {t === 'on' ? s.stub.terrainOn : s.stub.terrainOff}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>{s.stub.terrainHint}</Text>
      </View>

      {/* Also reachable from a button on any map, and duplicated here on purpose: the
          map button is where you reach for it in the field, this is where you find out
          it exists at all. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.stub.basemap}</Text>
        <View style={styles.pillRow} accessibilityRole="radiogroup" accessibilityLabel={s.stub.basemap}>
          {(['terrain', 'satellite'] as const).map((b) => {
            const active = basemap === b;
            return (
              <Pressable
                key={b}
                onPress={() => setBasemap(b)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[styles.pill, styles.pillGrow, active && styles.pillActive]}>
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {b === 'terrain' ? s.map.terrainOn : s.map.satelliteOn}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>{s.stub.basemapHint}</Text>
      </View>

      {/* Full-screen maps only, and off by default — see Pitch3dSetting. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.stub.pitch3d}</Text>
        <View style={styles.pillRow} accessibilityRole="radiogroup" accessibilityLabel={s.stub.pitch3d}>
          {(['on', 'off'] as const).map((p) => {
            const active = pitch3d === p;
            return (
              <Pressable
                key={p}
                onPress={() => setPitch3d(p)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[styles.pill, styles.pillGrow, active && styles.pillActive]}>
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {p === 'on' ? s.stub.pitch3dOn : s.stub.pitch3dOff}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>{s.stub.pitch3dHint}</Text>
      </View>

      {/* Global, and labelled as global. This action used to be attached to a
          single trip's "delete offline map" button, where it quietly wiped the
          cached style, fonts and tiles for every other trail as well — one
          deletion, and nothing rendered anywhere. A whole-app operation needs a
          whole-app label. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.stub.storage}</Text>
        <Pressable
          onPress={onClearCache}
          disabled={clearing}
          accessibilityRole="button"
          style={[styles.pill, clearing && styles.pillDisabled]}>
          <Text style={styles.pillText}>{s.stub.clearCache}</Text>
        </Pressable>
        <Text style={styles.hint}>{s.stub.clearCacheHint}</Text>
      </View>

      {/* CHECKPOINT 0 only. __DEV__-gated inside the component; delete the file and
          this block once the recorder supersedes it. */}
      <TrackServiceProbe />

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.stub.language}</Text>
        <View style={styles.pillRow} accessibilityRole="radiogroup" accessibilityLabel={s.stub.language}>
          {LANGUAGES.map((l) => {
            const active = lang === l.id;
            return (
              <Pressable
                key={l.id}
                onPress={() => setLang(l.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[styles.pill, styles.pillGrow, active && styles.pillActive]}>
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{l.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 20, gap: 28 },

  header: { alignItems: 'center', gap: 10 },
  iconWrap: {
    width: 72, height: 72, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tint(c.acc, 0.14), marginBottom: 6,
  },
  title: { fontFamily: fonts.bold, fontSize: 22, color: c.tprim },
  body: { fontFamily: fonts.regular, fontSize: 14, color: c.tsec, textAlign: 'center', lineHeight: 20 },
  badge: {
    marginTop: 2, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.card,
  },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12, color: c.tmut },

  section: { gap: 10 },
  sectionLabel: {
    fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase',
    color: c.tmut, marginLeft: 2,
  },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.tmut, marginLeft: 2 },

  pillRow: { flexDirection: 'row', gap: 10 },
  // 48pt tall so the whole row clears the touch-target floor with gloves on.
  pill: {
    paddingHorizontal: 18, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
  },
  pillGrow: { flex: 1 },
  pillActive: { backgroundColor: tint(c.acc, 0.16), borderColor: c.acc },
  pillDisabled: { opacity: 0.5 },
  pillText: { fontFamily: fonts.semibold, fontSize: 14, color: c.tsec },
  pillTextActive: { color: c.acc },
}));
