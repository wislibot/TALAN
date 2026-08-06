import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon } from '@/components/Icon';
import { useLanguage, useStrings } from '@/i18n';
import type { Language } from '@/i18n/strings';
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
  const { lang, setLang } = useLanguage();

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.center}>
        <View style={styles.iconWrap}>
          <Icon name="user" size={30} color={colors.acc} />
        </View>
        <Text style={styles.title}>{s.stub.profileTitle}</Text>
        <Text style={styles.body}>{s.stub.profileBody}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{s.stub.comingSoon}</Text>
        </View>

        {/* Language switcher — the one real control here, so the zh dictionary is reachable. */}
        <View style={styles.langRow}>
          {LANGUAGES.map((l) => {
            const active = lang === l.id;
            return (
              <Pressable
                key={l.id}
                onPress={() => setLang(l.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.langBtn, active && styles.langBtnActive]}>
                <Text style={[styles.langText, active && styles.langTextActive]}>{l.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: 12 },
  iconWrap: {
    width: 72, height: 72, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tint(c.acc, 0.14), marginBottom: 6,
  },
  title: { fontFamily: fonts.bold, fontSize: 22, color: c.tprim },
  body: { fontFamily: fonts.regular, fontSize: 14, color: c.tsec, textAlign: 'center', lineHeight: 20 },
  badge: {
    marginTop: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.card,
  },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12, color: c.tmut },

  langRow: { flexDirection: 'row', gap: 10, marginTop: 28 },
  langBtn: {
    paddingHorizontal: 18, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
  },
  langBtnActive: { backgroundColor: tint(c.acc, 0.16), borderColor: c.acc },
  langText: { fontFamily: fonts.semibold, fontSize: 14, color: c.tsec },
  langTextActive: { color: c.acc },
}));
