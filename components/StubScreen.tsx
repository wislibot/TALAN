/**
 * StubScreen — placeholder for surfaces the prototype names but does not design
 * (Camera, Profile). Keeps the tab navigable without inventing UI.
 */
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon, type IconName } from '@/components/Icon';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

interface StubScreenProps {
  icon: IconName;
  title: string;
  body: string;
  badge: string;
}

export function StubScreen({ icon, title, body, badge }: StubScreenProps) {
  const colors = useColors();
  const styles = useStyles();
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
}));
