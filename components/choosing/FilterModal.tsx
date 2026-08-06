/**
 * FilterModal — port of the prototype's `.filter-modal`: full-screen sheet with a
 * distance slider, difficulty segments, length slider, kid/dog toggles, placeholder
 * row-links, and a Clear / "See N trails" footer.
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon } from '@/components/Icon';
import { Slider } from '@/components/ui/Slider';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const DIFFICULTIES = ['Easy', 'Moderate', 'Hard'] as const;
const ROW_LINKS = ['Elevation gain', 'Route type', 'Features', 'Rating'] as const;
const TRAIL_COUNT = 142;

interface FilterModalProps {
  visible: boolean;
  onClose: () => void;
}

export function FilterModal({ visible, onClose }: FilterModalProps) {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();

  const [distance, setDistance] = useState(100);
  const [length, setLength] = useState(20);
  const [diffs, setDiffs] = useState<string[]>([]);
  const [kidFriendly, setKidFriendly] = useState(false);
  const [dogFriendly, setDogFriendly] = useState(false);

  const toggleDiff = (d: string) =>
    setDiffs((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  const clearAll = () => {
    setDistance(100);
    setLength(20);
    setDiffs([]);
    setKidFriendly(false);
    setDogFriendly(false);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={[styles.screen, { paddingTop: insets.top + 10 }]}>
        <View style={styles.head}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters" hitSlop={8}>
            <Icon name="x" size={24} color={colors.tprim} />
          </Pressable>
          <Text style={styles.headTitle}>Filters</Text>
        </View>

        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <View style={styles.sec}>
            <View style={styles.secHeadRow}>
              <Text style={styles.secTitle}>Distance away</Text>
              <Text style={styles.secVal}>{distance >= 100 ? 'Any' : `${distance} km`}</Text>
            </View>
            <Text style={styles.desc}>See trails based on your current location</Text>
            <Slider min={0} max={100} value={distance} onChange={setDistance} accessibilityLabel="Distance away" />
          </View>

          <View style={styles.sec}>
            <Text style={styles.secTitle}>Difficulty</Text>
            <View style={styles.seg}>
              {DIFFICULTIES.map((d) => {
                const active = diffs.includes(d);
                return (
                  <Pressable
                    key={d}
                    onPress={() => toggleDiff(d)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.chip, styles.chipTall, active && styles.chipActive]}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{d}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.sec}>
            <View style={styles.secHeadRow}>
              <Text style={styles.secTitle}>Length</Text>
              <Text style={styles.secVal}>Up to {length} km</Text>
            </View>
            <Slider min={1} max={20} value={length} onChange={setLength} accessibilityLabel="Length" />
          </View>

          <View style={styles.sec}>
            <View style={styles.rowToggle}>
              <Text style={styles.rowToggleText}>Kid friendly</Text>
              <Switch value={kidFriendly} onValueChange={setKidFriendly} accessibilityLabel="Kid friendly" />
            </View>
            <View style={styles.rowToggle}>
              <Text style={styles.rowToggleText}>Dog friendly</Text>
              <Switch value={dogFriendly} onValueChange={setDogFriendly} accessibilityLabel="Dog friendly" />
            </View>
          </View>

          {ROW_LINKS.map((label) => (
            <Pressable
              key={label}
              onPress={() => toast(`${label} — coming soon`)}
              accessibilityRole="button"
              style={styles.rowLink}>
              <Text style={styles.rowLinkText}>{label}</Text>
              <Icon name="chevronRight" size={18} color={colors.tmut} />
            </Pressable>
          ))}
        </ScrollView>

        <View style={[styles.foot, { paddingBottom: insets.bottom + 16 }]}>
          <Pressable onPress={clearAll} accessibilityRole="button">
            <Text style={styles.clear}>Clear</Text>
          </Pressable>
          <Pressable onPress={onClose} accessibilityRole="button" style={styles.see}>
            <Text style={styles.seeText}>See {TRAIL_COUNT} trails</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingBottom: 6 },
  headTitle: { fontFamily: fonts.bold, fontSize: 26, color: c.tprim },
  body: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },

  sec: { paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: c.line },
  secHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  secTitle: { fontFamily: fonts.bold, fontSize: 17, color: c.tprim },
  secVal: { fontFamily: fonts.semibold, fontSize: 14, color: c.tsec },
  desc: { fontFamily: fonts.regular, fontSize: 13, color: c.tmut, marginTop: 4 },

  seg: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 14 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12,
    borderRadius: 17, backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
  },
  chipTall: { height: 38 },
  chipActive: { backgroundColor: tint(c.acc, 0.16), borderColor: c.acc },
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: c.tsec },
  chipTextActive: { color: c.acc },

  rowToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 },
  rowToggleText: { fontFamily: fonts.medium, fontSize: 15, color: c.tprim },

  rowLink: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 17, borderBottomWidth: 1, borderBottomColor: c.line,
  },
  rowLinkText: { fontFamily: fonts.semibold, fontSize: 16, color: c.tprim },

  foot: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16,
    paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.bg,
  },
  clear: { fontFamily: fonts.semibold, fontSize: 15, color: c.tprim, textDecorationLine: 'underline' },
  see: {
    flex: 1, maxWidth: 220, height: 52, borderRadius: 26, backgroundColor: c.acc,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: c.acc, shadowOpacity: 0.34, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 10,
  },
  seeText: { fontFamily: fonts.bold, fontSize: 15, color: '#fff' },
}));
