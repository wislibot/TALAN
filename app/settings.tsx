/**
 * Settings — everything that used to be the Profile tab.
 *
 * The move was not a tidy-up. Profile is now a record of what someone has actually
 * walked, and a theme picker sitting above a person's climbing total is the wrong
 * hierarchy: one is a preference you set twice a year, the other is the reason to open
 * the tab at all. Every comparable app resolves this the same way — Strava, Peloton,
 * AllTrails all put the record on the tab and the preferences behind a gear.
 *
 * Nothing here changed in the move. These are the same six sections, with the same
 * behaviour and the same copy, reached from one button instead of five scrolls.
 *
 * Appearance is not decoration in this app. The light palette is the one that survives
 * direct sun, which is most of a day out; the dark one is for camp and for a pre-dawn
 * start, where a full-brightness white screen ruins night vision for everyone standing
 * near you. `Auto` follows the phone so the switch happens on its own, but the override
 * exists because a phone's own schedule knows nothing about where you are or what the
 * light is doing.
 *
 * Both preferences persist and are read back synchronously, so the app opens in the
 * chosen theme and language rather than correcting itself a frame later.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrackServiceProbe } from '@/components/dev/TrackServiceProbe';
import { Icon } from '@/components/Icon';
import { clearAmbientCache } from '@/components/map';
import { useToast } from '@/components/ui/Toast';
import { useLanguage, useStrings } from '@/i18n';
import type { Language } from '@/i18n/strings';
import { getDisplayName, setDisplayName } from '@/lib/feed';
import { getAuthState, signOutPermanent } from '@/lib/supabase';
import { makeStyles, useColors, useTheme, type ThemePreference } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

const LANGUAGES: { id: Language; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'zh', label: '繁體中文' },
];

export default function SettingsScreen() {
  const c = useColors();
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
  const [auth, setAuth] = useState<Awaited<ReturnType<typeof getAuthState>> | null>(null);
  /**
   * The name on this person's trip reports.
   *
   * `saved` is what the server holds; `name` is what the field shows. Keeping both is
   * what lets the Save button know whether there is anything to save — without it the
   * button is always live and always writes, including when nothing changed.
   */
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState('');

  // A Stack screen, pushed fresh each time, so mount is the right moment — unlike the
  // tabs, which stay mounted and have to re-read on focus.
  useEffect(() => {
    let alive = true;
    void getAuthState()
      .then((a) => {
        if (alive) setAuth(a);
      })
      .catch(() => {});
    void getDisplayName()
      .then((n) => {
        if (!alive) return;
        setName(n ?? '');
        setSavedName(n ?? '');
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const onSaveName = async () => {
    const next = name.trim();
    if (!next || next === savedName) return;
    if (await setDisplayName(next)) {
      setSavedName(next);
      toast(s.report.nameSaved);
    }
  };

  const onSignOut = async () => {
    // `signOutPermanent` refuses for an anonymous user and the button below is not
    // offered in that state either — two guards, because the consequence is a data
    // loss that cannot be undone by signing back in.
    const ok = await signOutPermanent();
    if (ok) setAuth(await getAuthState().catch(() => null));
  };

  const onClearCache = async () => {
    setClearing(true);
    // Swallowed on purpose: a cache that would not clear is not something the
    // user can act on, and the space either came back or it did not.
    await clearAmbientCache().catch(() => {});
    setClearing(false);
    toast(s.settings.cacheCleared);
  };

  const themes: { id: ThemePreference; label: string }[] = [
    { id: 'system', label: s.settings.themeSystem },
    { id: 'light', label: s.settings.themeLight },
    { id: 'dark', label: s.settings.themeDark },
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40 },
      ]}
      showsVerticalScrollIndicator={false}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={s.common.back}
          hitSlop={12}>
          <Icon name="back" size={22} color={c.tprim} />
        </Pressable>
        <Text style={styles.title}>{s.settings.title}</Text>
      </View>

      {/* Account first, because it is the only section here that is about the
          person rather than the picture. Rendered only once `auth` resolves: a
          "sign out" button that appears and then vanishes is worse than one that
          arrives a frame late. */}
      {auth ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{s.account.title}</Text>
          {auth.email ? (
            <>
              <Text style={styles.value}>
                {s.account.signedInAs.replace('{email}', auth.email)}
              </Text>
              <Text style={styles.fieldLabel}>{s.report.displayName}</Text>
              <View style={styles.nameRow}>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  onBlur={() => void onSaveName()}
                  placeholder={s.report.namePlaceholder}
                  placeholderTextColor={c.tmut}
                  accessibilityLabel={s.report.displayName}
                  maxLength={40}
                  style={styles.input}
                />
                {/* Committed on blur as well as by the button — the same pattern the
                    track title uses — so a name typed and then navigated away from is
                    not quietly lost. The button exists because on-blur alone gives no
                    sign that anything was saved. */}
                <Pressable
                  onPress={() => void onSaveName()}
                  disabled={!name.trim() || name.trim() === savedName}
                  accessibilityRole="button"
                  style={[
                    styles.save,
                    (!name.trim() || name.trim() === savedName) && styles.pillDisabled,
                  ]}>
                  <Text style={styles.saveText}>{s.report.save}</Text>
                </Pressable>
              </View>
              <Text style={styles.hint}>{s.report.displayNameHint}</Text>

              <Pressable onPress={onSignOut} accessibilityRole="button" style={styles.pill}>
                <Text style={styles.pillText}>{s.account.signOut}</Text>
              </Pressable>
              <Text style={styles.hint}>{s.account.signOutHint}</Text>
            </>
          ) : (
            <>
              <Pressable
                onPress={() => router.push('/account')}
                accessibilityRole="button"
                style={styles.pill}>
                <Text style={styles.pillText}>{s.account.anonCta}</Text>
              </Pressable>
              {/* Not a warning about a button that is missing — an explanation of why
                  it is missing. Signing out of a phone-only account ends it. */}
              <Text style={styles.hint}>{s.account.signOutBlocked}</Text>
            </>
          )}
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.settings.appearance}</Text>
        <View
          style={styles.pillRow}
          accessibilityRole="radiogroup"
          accessibilityLabel={s.settings.appearance}>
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
        <Text style={styles.hint}>{s.settings.themeHint}</Text>
      </View>

      {/* Terrain is a comfort setting, not a preference about detail. Relief is a
          high-contrast texture across the whole screen, and some people find that
          genuinely unpleasant to look at — so it gets a switch rather than a value
          chosen for everyone. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.settings.terrain}</Text>
        <View
          style={styles.pillRow}
          accessibilityRole="radiogroup"
          accessibilityLabel={s.settings.terrain}>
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
                  {t === 'on' ? s.settings.terrainOn : s.settings.terrainOff}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>{s.settings.terrainHint}</Text>
      </View>

      {/* Also reachable from a button on any map, and duplicated here on purpose: the
          map button is where you reach for it in the field, this is where you find out
          it exists at all. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.settings.basemap}</Text>
        <View
          style={styles.pillRow}
          accessibilityRole="radiogroup"
          accessibilityLabel={s.settings.basemap}>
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
        <Text style={styles.hint}>{s.settings.basemapHint}</Text>
      </View>

      {/* Full-screen maps only, and off by default — see Pitch3dSetting. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.settings.pitch3d}</Text>
        <View
          style={styles.pillRow}
          accessibilityRole="radiogroup"
          accessibilityLabel={s.settings.pitch3d}>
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
                  {p === 'on' ? s.settings.pitch3dOn : s.settings.pitch3dOff}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>{s.settings.pitch3dHint}</Text>
      </View>

      {/* Global, and labelled as global. This action used to be attached to a
          single trip's "delete offline map" button, where it quietly wiped the
          cached style, fonts and tiles for every other trail as well — one
          deletion, and nothing rendered anywhere. A whole-app operation needs a
          whole-app label. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.settings.storage}</Text>
        <Pressable
          onPress={onClearCache}
          disabled={clearing}
          accessibilityRole="button"
          style={[styles.pill, clearing && styles.pillDisabled]}>
          <Text style={styles.pillText}>{s.settings.clearCache}</Text>
        </Pressable>
        <Text style={styles.hint}>{s.settings.clearCacheHint}</Text>
      </View>

      {/* CHECKPOINT 0 only. __DEV__-gated inside the component; delete the file and
          this block once the recorder supersedes it. */}
      <TrackServiceProbe />

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{s.settings.language}</Text>
        <View
          style={styles.pillRow}
          accessibilityRole="radiogroup"
          accessibilityLabel={s.settings.language}>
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

  topBar: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 2 },
  title: { ...type.display, color: c.tprim },

  section: { gap: 10 },
  sectionLabel: { ...type.overline, color: c.tmut, marginLeft: 2 },
  hint: { ...type.caption, lineHeight: 17, color: c.tmut, marginLeft: 2 },
  value: { ...type.body, color: c.tprim, marginLeft: 2 },
  fieldLabel: { ...type.overline, color: c.tmut, marginLeft: 2, marginTop: 4 },
  nameRow: { flexDirection: 'row', gap: 10 },
  input: {
    flex: 1, height: 48, paddingHorizontal: 14, borderRadius: radius.md,
    backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, ...type.body, color: c.tprim,
  },
  save: {
    height: 48, paddingHorizontal: 18, borderRadius: radius.md,
    alignItems: 'center', justifyContent: 'center', backgroundColor: c.acc,
  },
  saveText: { ...type.labelSemibold, color: c.accInk },

  pillRow: { flexDirection: 'row', gap: 10 },
  // 48pt tall so the whole row clears the touch-target floor with gloves on.
  pill: {
    paddingHorizontal: 18,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
  },
  pillGrow: { flex: 1 },
  pillActive: { backgroundColor: tint(c.acc, 0.16), borderColor: c.acc },
  pillDisabled: { opacity: 0.5 },
  pillText: { ...type.labelSemibold, fontSize: 14, color: c.tsec },
  pillTextActive: { color: c.acc },
}));
