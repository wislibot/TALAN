/**
 * FullscreenMap — the expanded route view (`.routemap-full`): the terrain backdrop with
 * a larger route line and Start/End badges, plus a close button.
 */
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { tint } from '@/theme/tokens';
import { Icon } from '@/components/Icon';
import { MapBackdrop } from '@/components/choosing/MapBackdrop';
import { useStrings } from '@/i18n';

import { fonts } from '@/theme/typography';

const FULL_PATH = 'M74 660 C 150 520, 118 380, 214 336 S 322 176, 300 96';

export function FullscreenMap({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const s = useStrings();

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={styles.screen}>
        <MapBackdrop />

        <Svg style={StyleSheet.absoluteFill} viewBox="0 0 390 800" preserveAspectRatio="xMidYMid meet">
          <Path d={FULL_PATH} fill="none" stroke={colors.acc} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={74} cy={660} r={9} fill={colors.acc} stroke={colors.bg} strokeWidth={3} />
          <Circle cx={300} cy={96} r={9} fill={colors.diffHard} stroke={colors.bg} strokeWidth={3} />
        </Svg>

        <Text style={[styles.title, { top: insets.top + 14 }]}>{s.trip.routePreviewTitle}</Text>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close map"
          style={[styles.close, { top: insets.top + 8 }]}>
          <Icon name="x" size={22} color="#fff" />
        </Pressable>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  title: { position: 'absolute', left: 20, zIndex: 3, fontFamily: fonts.bold, fontSize: 16, color: '#fff' },
  close: {
    position: 'absolute', right: 16, zIndex: 3, width: 40, height: 40, borderRadius: 20,
    backgroundColor: tint(c.raised, 0.92), borderWidth: 1, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
  },
}));
