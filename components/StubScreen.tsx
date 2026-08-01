/**
 * StubScreen — placeholder for surfaces the prototype names but does not design
 * (Camera, Profile). Keeps the tab navigable without inventing UI.
 */
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { colors, radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

interface StubScreenProps {
  icon: IconName;
  title: string;
  body: string;
  badge: string;
}

export function StubScreen({ icon, title, body, badge }: StubScreenProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.center}>
        <View style={styles.iconWrap}>
          <Icon name={icon} size={30} color={colors.acc} />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: 12 },
  iconWrap: {
    width: 72, height: 72, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(63,163,90,0.14)', marginBottom: 6,
  },
  title: { fontFamily: fonts.bold, fontSize: 22, color: colors.tprim },
  body: { fontFamily: fonts.regular, fontSize: 14, color: colors.tsec, textAlign: 'center', lineHeight: 20 },
  badge: {
    marginTop: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999,
    borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card,
  },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.tmut },
});
