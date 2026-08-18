/**
 * The numbers, at two levels of detail.
 *
 * `PrimaryStat` is what the `peek` sheet shows — one figure, large enough to read at
 * arm's length in bad light. `StatGrid` is the `half` sheet: everything, for a glance
 * at a junction.
 *
 * Distance leads rather than pace. Pace is the headline for running; for a Taiwanese
 * hike the questions are "how far in" and "how much climbing left", and pace on a
 * 3,000 m scramble is noise. Elevation is the second-class citizen everywhere else
 * and a primary concern here.
 *
 * Values use the mono type tokens. They change every second, and proportional digits
 * make a number jitter sideways as it counts — mono keeps the columns still.
 */
import { Text, View } from 'react-native';

import { useStrings } from '@/i18n';
import type { TrackSession } from '@/lib/tracking/db';
import { makeStyles } from '@/state/ThemeContext';
import { type } from '@/theme/typography';

/** `1.2 km` above a kilometre, `840 m` below it — never `0.84 km`. */
export function formatDistance(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(2)} km` : `${Math.round(metres)} m`;
}

/** `h:mm:ss` past an hour, `m:ss` below. Leading zeroes only where they help. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/**
 * `2026/08/18 14:32` — the timestamp a saved track is identified by.
 *
 * Deliberately numeric and year-first rather than `Intl`-formatted. Month names would
 * need translating, and locale-aware ordering makes `08/18` and `18/08` both plausible
 * readings of the same string. Year-first is unambiguous in every locale the app
 * supports, and it sorts.
 */
export function formatSessionDate(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface StatsProps {
  session: TrackSession | null;
  /** Wall-clock elapsed, which the session row does not store. */
  elapsedMs: number;
}

export function PrimaryStat({ session, elapsedMs }: StatsProps) {
  const styles = useStyles();
  const s = useStrings();
  return (
    <View style={styles.primaryWrap}>
      <Text style={styles.primaryValue}>{formatDistance(session?.distance_m ?? 0)}</Text>
      <Text style={styles.primaryLabel}>
        {s.record.distance} · {formatDuration(elapsedMs)}
      </Text>
    </View>
  );
}

export function StatGrid({ session, elapsedMs }: StatsProps) {
  const styles = useStyles();
  const s = useStrings();

  const cells: { label: string; value: string }[] = [
    { label: s.record.distance, value: formatDistance(session?.distance_m ?? 0) },
    { label: s.record.elapsed, value: formatDuration(elapsedMs) },
    { label: s.record.moving, value: formatDuration(session?.moving_ms ?? 0) },
    { label: s.record.ascent, value: `${Math.round(session?.ascent_m ?? 0)} m` },
    {
      label: s.record.altitude,
      // Omitted rather than guessed when there is no reading — the app's rule is that
      // a figure the source does not carry does not appear.
      value: session?.last_alt_m == null ? '—' : `${Math.round(session.last_alt_m)} m`,
    },
    { label: s.record.points, value: String(session?.point_count ?? 0) },
  ];

  return (
    <View style={styles.grid}>
      {cells.map((cell) => (
        <View key={cell.label} style={styles.cell}>
          <Text style={styles.cellValue}>{cell.value}</Text>
          <Text style={styles.cellLabel}>{cell.label}</Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  primaryWrap: { paddingHorizontal: 20, paddingTop: 2, gap: 2 },
  primaryValue: { ...type.monoDisplay, color: c.tprim },
  primaryLabel: { ...type.caption, color: c.tsec },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    paddingTop: 4,
    rowGap: 18,
  },
  // Thirds, so six cells make two tidy rows on every phone width.
  cell: { width: '33.33%', gap: 2 },
  cellValue: { ...type.monoLarge, color: c.tprim },
  cellLabel: { ...type.caption, color: c.tmut },
}));
