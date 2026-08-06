/**
 * QRModal — the dummy trip QR. The code is generated deterministically (seeded LCG +
 * three finder patterns) exactly like the prototype: it is decorative, not a real QR.
 */
import { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { useStrings } from '@/i18n';
import { radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const N = 23;
const CELL = 7;
const SIZE = N * CELL;

/** Seeded pseudo-random modules, skipping the three finder-pattern corners. */
function buildModules(): { x: number; y: number }[] {
  let s = 987654;
  const rnd = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if ((x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9)) continue;
      if (rnd() > 0.52) out.push({ x, y });
    }
  }
  return out;
}

function Finder({ fx, fy }: { fx: number; fy: number }) {
  const colors = useColors();
  return (
    <>
      <Rect x={fx * CELL} y={fy * CELL} width={7 * CELL} height={7 * CELL} fill={colors.bg} />
      <Rect x={(fx + 1) * CELL} y={(fy + 1) * CELL} width={5 * CELL} height={5 * CELL} fill="#fff" />
      <Rect x={(fx + 2) * CELL} y={(fy + 2) * CELL} width={3 * CELL} height={3 * CELL} fill={colors.bg} />
    </>
  );
}

export function QRModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const s = useStrings();
  const modules = useMemo(buildModules, []);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close QR code" />
      <View style={styles.center} pointerEvents="box-none">
        <View style={styles.card}>
          <View style={styles.codeWrap}>
            <Svg width={168} height={168} viewBox={`0 0 ${SIZE} ${SIZE}`}>
              <Rect width={SIZE} height={SIZE} fill="#fff" />
              {modules.map((m) => (
                <Rect key={`${m.x}-${m.y}`} x={m.x * CELL} y={m.y * CELL} width={CELL} height={CELL} fill={colors.bg} />
              ))}
              <Finder fx={0} fy={0} />
              <Finder fx={N - 7} fy={0} />
              <Finder fx={0} fy={N - 7} />
            </Svg>
          </View>
          <Text style={styles.caption}>{s.contact.qrCaption}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" style={styles.close}>
            <Text style={styles.closeText}>{s.common.close}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    width: 280, maxWidth: '80%', backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
    borderRadius: 20, padding: 22, alignItems: 'center',
  },
  codeWrap: { backgroundColor: '#fff', borderRadius: 12, padding: 12 },
  caption: { fontFamily: fonts.regular, fontSize: 13, color: c.tsec, textAlign: 'center', marginTop: 14, marginBottom: 16, lineHeight: 18 },
  close: {
    width: '100%', height: 44, borderRadius: radius.xl, backgroundColor: c.raised,
    borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  closeText: { fontFamily: fonts.semibold, fontSize: 14, color: c.tprim },
}));
