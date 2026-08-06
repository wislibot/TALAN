/**
 * ConditionsRow — the side-by-side Elevation + Weather cards from the Route step.
 * Elevation is a filled SVG area chart; Weather shows the current reading plus a 3-day
 * mini-forecast. Values are the prototype's dummy data pending a real CWA feed.
 */
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { useStrings } from '@/i18n';
import { radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const ELEV_LINE = 'M0 44 L18 40 L36 30 L54 34 L74 18 L94 24 L116 10 L136 20 L160 8';
const ELEV_AREA = `${ELEV_LINE} L160 56 L0 56 Z`;

const FORECAST = [
  { d: 'Thu', e: '☀️', t: '25°' },
  { d: 'Fri', e: '⛅', t: '22°' },
  { d: 'Sat', e: '🌧️', t: '19°' },
];

export function ConditionsRow() {
  const colors = useColors();
  const styles = useStyles();
  const s = useStrings();
  return (
    <View style={styles.row}>
      <View style={styles.card}>
        <Text style={styles.title}>{s.trip.elevation}</Text>
        <Svg style={styles.chart} viewBox="0 0 160 56" preserveAspectRatio="none">
          <Path d={ELEV_AREA} fill={colors.acc} fillOpacity={0.16} />
          <Path d={ELEV_LINE} fill="none" stroke={colors.acc} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        </Svg>
        <View style={styles.stats}>
          <Stat label={s.trip.gain} value="620 m" />
          <Stat label={s.trip.high} value="1,120 m" />
          <Stat label={s.trip.low} value="480 m" />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>{s.trip.weather}</Text>
        <View style={styles.wxNow}>
          <Text style={styles.wxEmoji}>☀️</Text>
          <View>
            <Text style={styles.wxTemp}>24°</Text>
            <Text style={styles.wxCond}>{s.trip.sunny}</Text>
          </View>
        </View>
        <View style={styles.wxWeek}>
          {FORECAST.map((f) => (
            <View key={f.d} style={styles.wxDay}>
              <Text style={styles.wxD}>{f.d}</Text>
              <Text style={styles.wxE}>{f.e}</Text>
              <Text style={styles.wxT}>{f.t}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', gap: 12, marginBottom: 24, alignItems: 'stretch' },
  card: { flex: 1, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, padding: 14 },
  title: {
    fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase',
    color: c.tmut, marginBottom: 10,
  },
  chart: { width: '100%', height: 56, marginBottom: 12 },
  stats: { gap: 7 },
  stat: { flexDirection: 'row', justifyContent: 'space-between' },
  statLabel: { fontFamily: fonts.regular, fontSize: 12, color: c.tmut },
  statValue: { fontFamily: fonts.semibold, fontSize: 12, color: c.tprim },

  wxNow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  wxEmoji: { fontSize: 26 },
  wxTemp: { fontFamily: fonts.bold, fontSize: 24, color: c.tprim },
  wxCond: { fontFamily: fonts.regular, fontSize: 12, color: c.tsec },
  wxWeek: { flexDirection: 'row', gap: 6 },
  wxDay: { flex: 1, alignItems: 'center', backgroundColor: c.raised, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 2 },
  wxD: { fontFamily: fonts.regular, fontSize: 10, color: c.tmut },
  wxE: { fontSize: 15, lineHeight: 20 },
  wxT: { fontFamily: fonts.semibold, fontSize: 11, color: c.tsec },
}));
