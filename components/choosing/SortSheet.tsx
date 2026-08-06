/**
 * SortSheet — port of the prototype's `.sort-sheet`: dimmed backdrop + bottom panel with
 * radio options. Rendered in a Modal so it sits above the map and sheet.
 */
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles } from '@/state/ThemeContext';
import { SORTS } from '@/data/mock';
import { radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

interface SortSheetProps {
  visible: boolean;
  selected: number;
  onSelect: (index: number) => void;
  onClose: () => void;
}

export function SortSheet({ visible, selected, onSelect, onClose }: SortSheetProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close sort" />
      <View style={[styles.panel, { paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.grabber} />
        <Text style={styles.title}>Sort</Text>
        {SORTS.map((label, i) => (
          <Pressable
            key={label}
            onPress={() => onSelect(i)}
            accessibilityRole="radio"
            accessibilityState={{ selected: i === selected }}
            style={styles.opt}>
            <Text style={styles.optText}>{label}</Text>
            <View style={[styles.radio, i === selected && styles.radioSel]}>
              {i === selected && <View style={styles.radioDot} />}
            </View>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  panel: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 6,
  },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: c.line, alignSelf: 'center', marginVertical: 11 },
  title: { fontFamily: fonts.bold, fontSize: 18, color: c.tprim, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 4 },
  opt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 15 },
  optText: { fontFamily: fonts.regular, fontSize: 15, color: c.tprim },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.tmut, alignItems: 'center', justifyContent: 'center' },
  radioSel: { borderColor: c.acc },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: c.acc },
}));
