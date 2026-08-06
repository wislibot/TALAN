/**
 * MapBackdrop — the faux terrain map behind the Choosing screen. Ports the prototype's
 * `.map` layered radial gradients, the `.mapnet` contour SVG, and the `.pin` count
 * markers. Placeholder art only — a real tile map replaces this later.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';


import { makeStyles, useColors } from '@/state/ThemeContext';
import { fonts } from '@/theme/typography';

/** count pins, positioned as % of the map area (from the prototype's inline styles) */
const PINS = [
  { left: '24%', top: '27%', label: '14' },
  { left: '67%', top: '22%', label: '37' },
  { left: '75%', top: '47%', label: '5' },
  { left: '33%', top: '45%', label: '130' },
  { left: '57%', top: '37%', label: '9' },
] as const;

const ACCENT_PATHS = [
  'M-10 130 C 80 170, 140 90, 220 155 S 360 215, 420 175',
  'M-10 320 C 90 300, 150 380, 240 345 S 380 315, 420 365',
  'M42 -10 C 72 120, 30 220, 120 305 S 220 470, 180 640',
  'M300 -10 C 282 140, 344 245, 300 365 S 250 545, 322 720',
];

const FAINT_PATHS = [
  'M-10 230 C 120 210, 220 270, 420 250',
  'M-10 500 C 120 520, 260 455, 420 515',
  'M165 -10 C 152 210, 205 430, 160 810',
];

export function MapBackdrop() {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={StyleSheet.absoluteFill}>
      {/* base terrain wash */}
      <LinearGradient
        colors={['#0E1512', '#131A16', '#0C120F']}
        locations={[0, 0.45, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* soft accent glows approximating the CSS radial-gradients */}
      <View style={[styles.glow, styles.glowA]} />
      <View style={[styles.glow, styles.glowB]} />
      <View style={[styles.glow, styles.glowC]} />

      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 390 800" preserveAspectRatio="xMidYMid slice">
        <G fill="none" stroke={colors.acc} strokeOpacity={0.3} strokeWidth={2} strokeLinecap="round">
          {ACCENT_PATHS.map((d) => <Path key={d} d={d} />)}
        </G>
        <G fill="none" stroke={colors.tsec} strokeOpacity={0.13} strokeWidth={1.2}>
          {FAINT_PATHS.map((d) => <Path key={d} d={d} />)}
        </G>
      </Svg>

      {/* "me" dot */}
      <View style={[styles.pin, styles.me, { left: '46%', top: '56%' }]} />

      {PINS.map((p) => (
        <View key={p.label} style={[styles.pin, { left: p.left, top: p.top }]}>
          <Text style={styles.pinText}>{p.label}</Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  glow: { position: 'absolute', borderRadius: 999, opacity: 0.9 },
  glowA: { left: '-16%', top: '4%', width: '76%', height: '32%', backgroundColor: 'rgba(63,163,90,0.10)' },
  glowB: { right: '-16%', top: '42%', width: '70%', height: '30%', backgroundColor: 'rgba(47,160,196,0.08)' },
  glowC: { left: '10%', bottom: '-6%', width: '84%', height: '34%', backgroundColor: 'rgba(63,163,90,0.08)' },

  pin: {
    position: 'absolute',
    minWidth: 34,
    height: 34,
    paddingHorizontal: 9,
    borderRadius: 17,
    backgroundColor: c.acc,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    // translate(-50%,-50%) equivalent
    marginLeft: -17,
    marginTop: -17,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  pinText: { fontFamily: fonts.bold, fontSize: 13, color: '#06130B' },
  me: { width: 20, minWidth: 20, height: 20, paddingHorizontal: 0, backgroundColor: '#2FA0C4', marginLeft: -10, marginTop: -10 },
}));
