/**
 * Trip setup — Step 4 "Confirm & share". Aggregates everything chosen in the previous
 * three steps into a review card, offers the live tracking link for the trusted contact,
 * and starts the trip.
 */
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Pressable, Share, Text, View } from 'react-native';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon, type IconName } from '@/components/Icon';
import { daysBetween } from '@/components/trip/DatePickerSheet';
import { SectionHead } from '@/components/trip/GroupCard';
import { StepLayout } from '@/components/trip/StepLayout';
import { useToast } from '@/components/ui/Toast';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { PARTNERS } from '@/data/mock';
import { useStrings } from '@/i18n';
import { useTrip } from '@/state/TripContext';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

export default function ConfirmStepScreen() {
  const colors = useColors();
  const styles = useStyles();
  const s = useStrings();
  const toast = useToast();
  const { trail, startDate, returnDate, trustedContact, alerts, partnerIds, graceHours, startTrip } = useTrip();
  const localize = useLocalizeTrail();

  // Everything below is derived from the earlier steps — nothing is stored twice.
  // Trip length comes from the date range now that Route has no separate "Days Out".
  const days = daysBetween(startDate, returnDate);
  const duration = days
    ? `${days} day${days > 1 ? 's' : ''} · ${s.confirm.backBy} ${returnDate || '—'}`
    : `${s.confirm.backBy} ${returnDate || '—'}`;

  const methods = [
    alerts.line && s.confirm.lineNotify,
    alerts.email && s.confirm.emailSms,
  ].filter(Boolean) as string[];
  const alertsVal = `${trustedContact || '—'} · ${methods.length ? methods.join(' + ') : s.confirm.checkInsOnly}`;

  const added = PARTNERS.filter((p) => partnerIds.includes(p.id));
  const groupVal =
    added.length === 0
      ? s.confirm.solo
      : `${added.length} partner${added.length > 1 ? 's' : ''} · ${added.map((p) => p.name).join(', ')}`;

  const rows: { icon: IconName; label: string; value: string }[] = [
    { icon: 'pin', label: s.confirm.destination, value: trail ? localize(trail).name : '—' },
    { icon: 'calendar', label: s.confirm.duration, value: duration },
    { icon: 'comment', label: s.confirm.alerts, value: alertsVal },
    { icon: 'users', label: s.confirm.group, value: groupVal },
    { icon: 'clock', label: s.confirm.gracePeriod, value: `${graceHours} hour${graceHours === 1 ? '' : 's'}` },
  ];

  const copyLink = async () => {
    await Clipboard.setStringAsync(s.confirm.trackUrl);
    toast(s.confirm.copied);
  };

  const shareLink = async () => {
    try {
      await Share.share({ message: `https://${s.confirm.trackUrl}`, title: 'Talan live tracking' });
    } catch {
      toast(s.confirm.shareFallback);
    }
  };

  return (
    <StepLayout
      active={3}
      headerTitle={s.confirm.title}
      headerSub={s.confirm.sub}
      ctaLabel={s.confirm.startTrip}
      onContinue={() => {
        // Starting the trip arms the dead-man's switch and records the first check-in.
        startTrip();
        // Into the Trips tab, not a standalone screen: the running trip needs the tab
        // bar with it, or the user lands on the trail with no way to reach the map.
        router.replace('/trips');
      }}
      ctaContent={
        <>
          <Icon name="shield" size={18} color="#fff" />
          <Text style={styles.ctaText}>{s.confirm.startTrip}</Text>
        </>
      }>
      <SectionHead icon="clipboard">{s.confirm.reviewHead}</SectionHead>

      <View style={styles.sumCard}>
        {rows.map((r, i) => (
          <View key={r.label} style={[styles.sumRow, i > 0 && styles.sumRowBorder]}>
            <View style={styles.sumIcon}>
              <Icon name={r.icon} size={18} color={colors.acc} />
            </View>
            <View style={styles.sumText}>
              <Text style={styles.sumLabel}>{r.label}</Text>
              <Text style={styles.sumVal}>{r.value}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.trackCard}>
        <View style={styles.trackHead}>
          <Icon name="broadcast" size={16} color={colors.acc} />
          <Text style={styles.trackHeadText}>{s.confirm.trackHead}</Text>
        </View>
        <View style={styles.trackField}>
          <Text style={styles.trackUrl} numberOfLines={1}>{s.confirm.trackUrl}</Text>
          <Pressable onPress={copyLink} accessibilityRole="button" accessibilityLabel="Copy link" style={styles.trackBtn}>
            <Icon name="copy" size={17} color={colors.tprim} />
          </Pressable>
          <Pressable onPress={shareLink} accessibilityRole="button" accessibilityLabel="Share link" style={styles.trackBtn}>
            <Icon name="share" size={17} color={colors.tprim} />
          </Pressable>
        </View>
        <View style={styles.trackTags}>
          <View style={styles.trackTag}>
            <View style={styles.ttDot} />
            <Text style={styles.trackTagText}>{s.confirm.statusOnly}</Text>
          </View>
          <View style={styles.trackTag}>
            <Icon name="clock" size={14} color={colors.tmut} />
            <Text style={styles.trackTagText}>{s.confirm.expires}</Text>
          </View>
        </View>
      </View>

      <View style={styles.ownNote}>
        <Icon name="fileText" size={16} color={colors.tmut} />
        <Text style={styles.ownNoteText}>{s.confirm.ownNote}</Text>
      </View>
    </StepLayout>
  );
}

const useStyles = makeStyles((c) => ({
  ctaText: { fontFamily: fonts.bold, fontSize: 16, color: '#fff' },

  sumCard: {
    marginTop: 2, backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
    borderRadius: radius.lg, overflow: 'hidden',
  },
  sumRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  sumRowBorder: { borderTopWidth: 1, borderTopColor: c.line },
  sumIcon: {
    width: 36, height: 36, borderRadius: 11, backgroundColor: c.raised,
    borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  sumText: { flex: 1 },
  sumLabel: {
    fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.7,
    textTransform: 'uppercase', color: c.tmut,
  },
  sumVal: { fontFamily: fonts.semibold, fontSize: 15, color: c.tprim, marginTop: 2, lineHeight: 20 },

  trackCard: {
    marginTop: 22, backgroundColor: tint(c.acc, 0.1), borderWidth: 1,
    borderColor: tint(c.acc, 0.32), borderRadius: radius.lg, padding: 16,
  },
  trackHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  trackHeadText: { flex: 1, fontFamily: fonts.bold, fontSize: 13, color: c.acc },
  trackField: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 46,
    paddingLeft: 14, paddingRight: 6, borderRadius: radius.sm,
    backgroundColor: c.bg, borderWidth: 1, borderColor: c.line,
  },
  trackUrl: { flex: 1, fontSize: 14, color: c.tprim, fontFamily: 'monospace' },
  trackBtn: {
    width: 34, height: 34, borderRadius: 9, backgroundColor: c.raised,
    borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  trackTags: { flexDirection: 'row', gap: 16, marginTop: 12, flexWrap: 'wrap' },
  trackTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ttDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.acc },
  trackTagText: { fontFamily: fonts.regular, fontSize: 12, color: c.tsec },

  ownNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 20, marginHorizontal: 2 },
  ownNoteText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: c.tmut, lineHeight: 19 },
}));
