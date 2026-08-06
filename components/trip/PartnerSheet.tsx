/**
 * PartnerSheet — the multi-select "Add a partner" picker. The selected area has three
 * states from the prototype: hidden when empty, a single detail card for one partner,
 * and a horizontal pill row for several. Invites (LINE / QR) are placeholders.
 */
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon } from '@/components/Icon';
import { useToast } from '@/components/ui/Toast';
import { PARTNERS, type Partner } from '@/data/mock';
import { useStrings } from '@/i18n';
import { radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

export function PartnerAvatar({ partner, small }: { partner: Partner; small?: boolean }) {
  const styles = useStyles();
  const size = small ? 26 : 44;
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: partner.color }]}>
      <Text style={[styles.avatarText, small && styles.avatarTextSm]}>{partner.initials}</Text>
    </View>
  );
}

interface PartnerSheetProps {
  visible: boolean;
  selectedIds: string[];
  onToggle: (id: string) => void;
  onClose: () => void;
  onShowQR: () => void;
}

export function PartnerSheet({ visible, selectedIds, onToggle, onClose, onShowQR }: PartnerSheetProps) {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const toast = useToast();
  const selected = PARTNERS.filter((p) => selectedIds.includes(p.id));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close partner picker" />
      <View style={[styles.panel, { paddingBottom: insets.bottom + 14 }]}>
        <View style={styles.grabber} />
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{s.contact.partnerTitle}</Text>

          {selected.length === 1 && (
            <View style={styles.selCard}>
              <PartnerAvatar partner={selected[0]} />
              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>{selected[0].name}</Text>
                <Text style={styles.sub} numberOfLines={1}>@{selected[0].uname} · {s.contact.inYourGroup}</Text>
              </View>
              <RemoveButton onPress={() => onToggle(selected[0].id)} label={selected[0].name} />
            </View>
          )}

          {selected.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
              {selected.map((p) => (
                <View key={p.id} style={styles.pill}>
                  <PartnerAvatar partner={p} small />
                  <Text style={styles.pillText}>{p.name.split(' ')[0]}</Text>
                  <RemoveButton onPress={() => onToggle(p.id)} label={p.name} bare />
                </View>
              ))}
            </ScrollView>
          )}

          <Text style={styles.secLabel}>{s.contact.yourPartners}</Text>
          {PARTNERS.map((p) => {
            const added = selectedIds.includes(p.id);
            return (
              <View key={p.id} style={styles.prow}>
                <PartnerAvatar partner={p} />
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.sub} numberOfLines={1}>@{p.uname} · {p.level}</Text>
                </View>
                <Pressable
                  onPress={() => onToggle(p.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${added ? 'Remove' : 'Add'} ${p.name}`}
                  accessibilityState={{ selected: added }}
                  style={[styles.toggle, added && styles.toggleOn]}>
                  <Icon name={added ? 'check' : 'plus'} size={18} color={added ? '#fff' : colors.tsec} />
                </Pressable>
              </View>
            );
          })}

          <View style={styles.or}>
            <View style={styles.orLine} />
            <Text style={styles.orText}>{s.contact.inviteOr}</Text>
            <View style={styles.orLine} />
          </View>

          <View style={styles.invite}>
            <Pressable onPress={() => toast(s.contact.lineToast)} accessibilityRole="button" style={styles.inviteBtn}>
              <Icon name="comment" size={18} color={colors.acc} />
              <Text style={styles.inviteText}>{s.contact.shareLine}</Text>
            </Pressable>
            <Pressable onPress={onShowQR} accessibilityRole="button" style={styles.inviteBtn}>
              <Icon name="qr" size={18} color={colors.acc} />
              <Text style={styles.inviteText}>{s.contact.showQR}</Text>
            </Pressable>
          </View>

          <View style={styles.privacy}>
            <Icon name="lock" size={16} color={colors.tmut} />
            <Text style={styles.privacyText}>{s.contact.privacy}</Text>
          </View>

          <Pressable onPress={onClose} accessibilityRole="button" style={styles.done}>
            <Text style={styles.doneText}>{s.common.done}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

function RemoveButton({ onPress, label, bare }: { onPress: () => void; label: string; bare?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Remove ${label}`}
      hitSlop={6}
      style={bare ? styles.removeBare : styles.remove}>
      <Icon name="x" size={12} color={colors.tmut} strokeWidth={2.6} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  panel: {
    position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '88%',
    backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 16,
  },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: c.line, alignSelf: 'center', marginVertical: 11 },
  title: { fontFamily: fonts.bold, fontSize: 18, color: c.tprim, paddingHorizontal: 2, paddingBottom: 6 },

  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, fontSize: 15, color: '#06130B' },
  avatarTextSm: { fontSize: 11 },

  selCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginVertical: 4,
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.md,
  },
  pills: { gap: 8, paddingVertical: 4 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 5, paddingRight: 8, paddingVertical: 5,
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: 22,
  },
  pillText: { fontFamily: fonts.semibold, fontSize: 13, color: c.tprim },

  info: { flex: 1 },
  name: { fontFamily: fonts.semibold, fontSize: 15, color: c.tprim },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: c.tmut },

  secLabel: {
    fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase',
    color: c.tmut, marginTop: 6, marginBottom: 2, marginHorizontal: 2,
  },
  prow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 2 },
  toggle: {
    width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
  },
  toggleOn: { backgroundColor: c.acc, borderColor: c.acc },
  remove: {
    width: 26, height: 26, borderRadius: 13, backgroundColor: c.raised,
    borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  removeBare: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },

  or: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 16 },
  orLine: { flex: 1, height: 1, backgroundColor: c.line },
  orText: { fontFamily: fonts.regular, fontSize: 12, color: c.tmut },

  invite: { flexDirection: 'row', gap: 10 },
  inviteBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46,
    borderRadius: 14, borderWidth: 1, borderColor: c.line,
  },
  inviteText: { fontFamily: fonts.semibold, fontSize: 13, color: c.tprim },

  privacy: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 16, marginHorizontal: 2 },
  privacyText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: c.tmut, lineHeight: 18 },

  done: {
    height: 54, marginTop: 16, borderRadius: 27, backgroundColor: c.acc,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: c.acc, shadowOpacity: 0.34, shadowRadius: 28, shadowOffset: { width: 0, height: 12 }, elevation: 12,
  },
  doneText: { fontFamily: fonts.bold, fontSize: 16, color: '#fff' },
}));
