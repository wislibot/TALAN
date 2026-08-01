/**
 * Trip setup — Step 2 "Contact". Who gets alerted if a check-in is missed: the trusted
 * contact (留守人), the alert channels, optional group partners whose check-ins count
 * toward yours, and the grace period before an alert fires.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { GroupCard, GroupRow, SectionHead } from '@/components/trip/GroupCard';
import { PartnerAvatar, PartnerSheet } from '@/components/trip/PartnerSheet';
import { QRModal } from '@/components/trip/QRModal';
import { StepLayout } from '@/components/trip/StepLayout';
import { Slider } from '@/components/ui/Slider';
import { Switch } from '@/components/ui/Switch';
import { PARTNERS } from '@/data/mock';
import { useStrings } from '@/i18n';
import { useTrip } from '@/state/TripContext';
import { colors, radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

export default function ContactStepScreen() {
  const s = useStrings();
  const { trustedContact, alerts, partnerIds, graceHours, patch, setAlert, togglePartner } = useTrip();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const selected = PARTNERS.filter((p) => partnerIds.includes(p.id));

  return (
    <>
      <StepLayout active={1} ctaLabel={s.common.continue} onContinue={() => router.push('/trip/download')}>
        <SectionHead icon="bell">{s.contact.alertHead}</SectionHead>

        <View style={styles.field}>
          <Text style={styles.fieldLabel}>{s.contact.trustedContact}</Text>
          <TextInput
            value={trustedContact}
            onChangeText={(v) => patch({ trustedContact: v })}
            accessibilityLabel={s.contact.trustedContact}
            placeholderTextColor={colors.tmut}
            style={styles.input}
          />
        </View>

        <GroupCard>
          <GroupRow
            first
            icon="comment"
            title={s.contact.lineTitle}
            badge={s.contact.lineBadge}
            sub={s.contact.lineSub}
            trailing={<Switch value={alerts.line} onValueChange={(v) => setAlert('line', v)} accessibilityLabel={s.contact.lineTitle} />}
          />
          <GroupRow
            icon="mail"
            title={s.contact.emailTitle}
            sub={s.contact.emailSub}
            trailing={<Switch value={alerts.email} onValueChange={(v) => setAlert('email', v)} accessibilityLabel={s.contact.emailTitle} />}
          />
          <GroupRow
            icon="bell"
            title={s.contact.ackTitle}
            sub={s.contact.ackSub}
            trailing={<Switch value={alerts.weatherAck} onValueChange={(v) => setAlert('weatherAck', v)} accessibilityLabel={s.contact.ackTitle} />}
          />
        </GroupCard>

        <View style={styles.section}>
          <SectionHead icon="users">{s.contact.groupHead}</SectionHead>
          <Text style={styles.body}>{s.contact.groupBody}</Text>

          {selected.length > 0 && (
            <View style={styles.selectedList}>
              {selected.map((p) => (
                <View key={p.id} style={styles.gsRow}>
                  <PartnerAvatar partner={p} />
                  <View style={styles.gsInfo}>
                    <Text style={styles.gsName} numberOfLines={1}>{p.name}</Text>
                    <Text style={styles.gsSub} numberOfLines={1}>@{p.uname} · {s.contact.inYourGroup}</Text>
                  </View>
                  <Pressable
                    onPress={() => togglePartner(p.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${p.name}`}
                    hitSlop={6}
                    style={styles.remove}>
                    <Icon name="x" size={12} color={colors.tmut} strokeWidth={2.6} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          <Pressable onPress={() => setSheetOpen(true)} accessibilityRole="button" style={styles.addPartner}>
            <Icon name="userPlus" size={18} color={colors.acc} />
            <Text style={styles.addPartnerText}>
              {selected.length === 0 ? s.contact.addPartner : s.contact.addAnother}
            </Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <SectionHead icon="clock">{s.contact.graceHead}</SectionHead>
          <Text style={styles.body}>{s.contact.graceSub}</Text>
          <Text style={styles.graceVal}>{graceHours} hour{graceHours === 1 ? '' : 's'}</Text>
          <Slider
            min={1}
            max={12}
            value={graceHours}
            onChange={(v) => patch({ graceHours: v })}
            accessibilityLabel={s.contact.graceHead}
          />
          <Text style={styles.note}>{s.contact.graceNote}</Text>
        </View>
      </StepLayout>

      <PartnerSheet
        visible={sheetOpen}
        selectedIds={partnerIds}
        onToggle={togglePartner}
        onClose={() => setSheetOpen(false)}
        onShowQR={() => setQrOpen(true)}
      />
      <QRModal visible={qrOpen} onClose={() => setQrOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8, marginBottom: 20 },
  fieldLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.tsec },
  input: {
    height: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.card,
    borderWidth: 1, borderColor: colors.line, color: colors.tprim,
    fontFamily: fonts.regular, fontSize: 15,
  },

  section: { marginTop: 26 },
  body: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 20, color: colors.tmut },
  note: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 20, color: colors.tmut, marginTop: 14 },

  selectedList: { gap: 8, marginTop: 14 },
  gsRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 14,
  },
  gsInfo: { flex: 1 },
  gsName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.tprim },
  gsSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.tmut },
  remove: {
    width: 26, height: 26, borderRadius: 13, backgroundColor: colors.raised,
    borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center',
  },

  addPartner: {
    marginTop: 14, height: 50, borderRadius: 14, borderWidth: 1.5, borderColor: colors.line,
    borderStyle: 'dashed', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  addPartnerText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.tprim },

  graceVal: {
    fontFamily: fonts.extrabold, fontSize: 28, color: colors.tprim,
    marginTop: 8, marginBottom: 6,
  },
});
