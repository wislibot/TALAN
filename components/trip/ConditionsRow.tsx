/**
 * ConditionsRow — the side-by-side route-figures + weather cards on the Route step.
 *
 * Every figure in the left card is read off the trail. Nothing is invented: a row is
 * omitted when the source has no value for it, and the card falls back to a short
 * "no figures published" line rather than showing a plausible number. That matters
 * more here than anywhere else in the app — the Forestry Agency feed carries a high
 * point but no ascent, so a hardcoded "Gain 620 m" would have been shown against
 * 202 real trails it was never measured on, on the screen where people decide whether
 * a route is within them.
 *
 * The weather card is still prototype data pending a CWA feed, and says so.
 */
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Trail } from '@/data/mock';
import { useStrings } from '@/i18n';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const FORECAST = [
  { d: 'Thu', e: '☀️', t: '25°' },
  { d: 'Fri', e: '⛅', t: '22°' },
  { d: 'Sat', e: '🌧️', t: '19°' },
];

/** The feed writes an unknown length or time as an em dash; treat that as absent. */
function known(v: string | undefined): v is string {
  return !!v && v !== '—';
}

/** Turns a normalised 0..1 profile into the card's area chart. */
function profilePaths(profile: number[]): { line: string; area: string } {
  const W = 160;
  const H = 56;
  const step = profile.length > 1 ? W / (profile.length - 1) : W;
  const line = profile
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)} ${(H - p * (H - 6) - 3).toFixed(1)}`)
    .join(' ');
  return { line, area: `${line} L${W} ${H} L0 ${H} Z` };
}

export function ConditionsRow({ trail }: { trail?: Trail }) {
  const colors = useColors();
  const styles = useStyles();
  const s = useStrings();

  const paths = trail?.profile?.length ? profilePaths(trail.profile) : null;

  const facts: { label: string; value: string }[] = [];
  if (trail?.gainM) facts.push({ label: s.trip.gain, value: `${trail.gainM.toLocaleString()} m` });
  if (trail?.peakM) facts.push({ label: s.trip.high, value: `${trail.peakM.toLocaleString()} m` });
  if (known(trail?.len)) facts.push({ label: s.trip.length, value: trail.len });
  if (known(trail?.time)) facts.push({ label: s.trip.walk, value: trail.time });

  // "Elevation" is only an honest heading when there is elevation in the card.
  const hasElevation = !!paths || !!trail?.gainM || !!trail?.peakM;

  return (
    <View style={styles.row}>
      <View style={styles.card}>
        <Text style={styles.title}>{hasElevation ? s.trip.elevation : s.trip.trailFacts}</Text>

        {paths ? (
          <Svg style={styles.chart} viewBox="0 0 160 56" preserveAspectRatio="none">
            <Path d={paths.area} fill={colors.acc} fillOpacity={0.16} />
            <Path
              d={paths.line}
              fill="none"
              stroke={colors.acc}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </Svg>
        ) : null}

        {facts.length ? (
          <View style={styles.stats}>
            {facts.map((f) => (
              <View key={f.label} style={styles.stat}>
                <Text style={styles.statLabel}>{f.label}</Text>
                <Text style={styles.statValue}>{f.value}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.empty}>{s.trip.noFacts}</Text>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.wxHead}>
          <Text style={styles.title}>{s.trip.weather}</Text>
          {/* Until the CWA feed lands these numbers are illustrative. Labelling them
              is the difference between a placeholder and a forecast someone packs for. */}
          <View style={styles.sample}>
            <Text style={styles.sampleText}>{s.trip.sample}</Text>
          </View>
        </View>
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

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', gap: 12, marginBottom: 24, alignItems: 'stretch' },
  card: { flex: 1, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, padding: 14 },
  title: {
    fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase',
    color: c.tmut, marginBottom: 10,
  },
  chart: { width: '100%', height: 56, marginBottom: 12 },
  stats: { gap: 7 },
  stat: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  statLabel: { fontFamily: fonts.regular, fontSize: 12, color: c.tmut },
  statValue: { fontFamily: fonts.semibold, fontSize: 12, color: c.tprim, flexShrink: 1, textAlign: 'right' },
  empty: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.tmut },

  wxHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  sample: {
    marginBottom: 10, paddingHorizontal: 7, height: 18, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center', backgroundColor: tint(c.tmut, 0.14),
  },
  sampleText: { fontFamily: fonts.semibold, fontSize: 10, color: c.tsec },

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
