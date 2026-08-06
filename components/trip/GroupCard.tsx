/**
 * GroupCard / GroupRow / SectionHead — the iOS-settings-style list used across the
 * Contact and Download steps (`.group-card`, `.grp-row`, `.sec-head`). Rows take a
 * leading icon tile, a title (+ optional badge), a subtitle, and a trailing control.
 */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon, type IconName } from '@/components/Icon';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

export function SectionHead({ icon, children }: { icon: IconName; children: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.secHead}>
      <Icon name={icon} size={16} color={colors.acc} />
      <Text style={styles.secHeadText}>{children}</Text>
    </View>
  );
}

export function GroupCard({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.card}>{children}</View>;
}

interface GroupRowProps {
  icon: IconName;
  title: string;
  sub: string;
  badge?: string;
  /** trailing control — a Switch, size label, etc. */
  trailing?: ReactNode;
  first?: boolean;
}

export function GroupRow({ icon, title, sub, badge, trailing, first }: GroupRowProps) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={[styles.row, !first && styles.rowBorder]}>
      <View style={styles.iconTile}>
        <Icon name={icon} size={20} color={colors.tsec} />
      </View>
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{title}</Text>
          {badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      {trailing}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  secHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  secHeadText: {
    fontFamily: fonts.bold, fontSize: 13, letterSpacing: 0.6,
    textTransform: 'uppercase', color: c.tsec, flex: 1,
  },

  card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: c.line },
  iconTile: {
    width: 38, height: 38, borderRadius: 11, backgroundColor: c.raised,
    borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  text: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  title: { fontFamily: fonts.semibold, fontSize: 15, color: c.tprim },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: c.tmut, marginTop: 2 },
  badge: {
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6,
    backgroundColor: tint(c.acc, 0.16), borderWidth: 1, borderColor: tint(c.acc, 0.4),
  },
  badgeText: { fontFamily: fonts.extrabold, fontSize: 9, letterSpacing: 0.5, color: c.acc },
}));
